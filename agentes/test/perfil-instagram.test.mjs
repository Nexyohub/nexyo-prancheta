import { test } from "node:test";
import assert from "node:assert/strict";
import { criarHub } from "../daemon.mjs";
import { chaveDoScrapeCreators, enriquecerPerfil, saldoDoScrapeCreators } from "../perfil-instagram.mjs";
import { rodarSemSite } from "../sem-site.mjs";

// O perfil do Instagram do lead sem site no daemon (25/11): chave só do ambiente ou do arquivo da last30days, saldo grátis
// antes, reserva pela rota (freios no banco), 1 nova tentativa depois de erro, aviso de saldo baixo. Nada de rede de verdade.

const CHAVE = "chave-de-teste-nao-real-123";
const ITEM = { id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", papel: "producao-sites", contexto: { tipo: "pecas_sem_site_do_pacote" } };
const PERFIL_OK = { success: true, credits_charged: 1, credits_remaining: 899, data: { user: { username: "estudio.ficticio", is_private: false, biography: "Estúdio de filmes." } } };
const frasesDoPerfil = (r, h) => (r.data.user.username === h ? [{ texto: "Estúdio de filmes.", fonte: "bio_inteira" }] : []);

/** Um Hub e um ScrapeCreators falsos no mesmo fetch. `sc` é a fila de respostas do perfil; `decisoes`, as do banco. */
function mundo({ saldo = 900, sc = [{ status: 200, corpo: PERFIL_OK }], decisoes = ["buscar", "buscar"], gravar = 200 } = {}) {
  const chamadas = [];
  const fila = [...sc];
  const dec = [...decisoes];
  const fetchFn = async (url, init = {}) => {
    const u = new URL(url);
    const r = (status, j) => ({ ok: status === 200, status, json: async () => j });
    if (u.host === "api.scrapecreators.com") {
      chamadas.push({ sc: u.pathname, chave: init.headers?.["x-api-key"], url: String(url) });
      if (u.pathname === "/v1/credit-balance") return saldo === null ? r(500, {}) : r(200, { creditCount: saldo });
      const prox = fila.shift() ?? { status: 500, corpo: {} };
      if (prox.lanca) throw new Error("rede caiu");
      return r(prox.status, prox.corpo);
    }
    const corpo = init.body ? JSON.parse(init.body) : null;
    chamadas.push({ hub: u.pathname.split("/daemon/")[1], corpo });
    if (corpo?.acao === "perfil_reservar") return r(200, { ok: true, decisao: dec.shift() ?? "ja_tem", handle: "estudio.ficticio" });
    if (corpo?.acao === "perfil_gravar") return r(gravar, { ok: gravar === 200 });
    return r(200, { ok: true });
  };
  const hub = criarHub({ url: "http://hub.invalid", token: "TOK", daemon: "t", fetchFn });
  return { chamadas, fetchFn, hub };
}
const ENV = { SCRAPECREATORS_API_KEY: CHAVE };

test("a chave: do ambiente; sem ela, do arquivo da last30days; sem os dois, null", () => {
  assert.equal(chaveDoScrapeCreators({ SCRAPECREATORS_API_KEY: ` ${CHAVE} ` }, () => { throw new Error("não lê"); }), CHAVE);
  assert.equal(chaveDoScrapeCreators({ SCRAPECREATORS_ENV_ARQ: "/x/.env" }, (p) => (p === "/x/.env" ? `OUTRA=1\nSCRAPECREATORS_API_KEY="${CHAVE}"\nSETUP_COMPLETE=true\n` : "")), CHAVE);
  assert.equal(chaveDoScrapeCreators({}, () => { throw new Error("sem arquivo"); }), null);
  assert.equal(chaveDoScrapeCreators({ SCRAPECREATORS_ENV_ARQ: "/x/.env" }, () => "SCRAPECREATORS_API_KEY=\n"), null);
});

test("saldo: lê creditCount; erro vira null", async () => {
  assert.equal(await saldoDoScrapeCreators(CHAVE, mundo({ saldo: 777 }).fetchFn), 777);
  assert.equal(await saldoDoScrapeCreators(CHAVE, mundo({ saldo: null }).fetchFn), null);
});

test("caminho feliz: saldo, reserva com o saldo, 1 chamada paga com a chave no cabeçalho, grava as frases", async () => {
  const { chamadas, fetchFn, hub } = mundo();
  const logs = [];
  const r = await enriquecerPerfil({ item: ITEM, hub, frasesDoPerfil, env: ENV, fetchFn, log: (t) => logs.push(t) });
  assert.deepEqual(r, { estado: "ok", frases: 1, creditos: 1, saldo: 899 });
  const pagas = chamadas.filter((c) => c.sc === "/v1/instagram/profile");
  assert.equal(pagas.length, 1);
  assert.equal(pagas[0].chave, CHAVE);
  assert.ok(!pagas[0].url.includes(CHAVE), "a chave nunca vai na URL");
  assert.deepEqual(chamadas.find((c) => c.corpo?.acao === "perfil_reservar").corpo, { id: ITEM.id, acao: "perfil_reservar", saldo: 900 });
  assert.deepEqual(chamadas.find((c) => c.corpo?.acao === "perfil_gravar").corpo, { id: ITEM.id, acao: "perfil_gravar", creditos: 1, saldo: 899, status: "ok", frases: [{ texto: "Estúdio de filmes.", fonte: "bio_inteira" }] });
  assert.ok(logs.every((t) => !t.includes(CHAVE)), "a chave nunca vai ao log");
});

test("erro: 1 nova tentativa, reservada de novo; o 2º erro para e grava erro", async () => {
  const { chamadas, fetchFn, hub } = mundo({ sc: [{ status: 500, corpo: {} }, { lanca: true }] });
  const r = await enriquecerPerfil({ item: ITEM, hub, frasesDoPerfil, env: ENV, fetchFn });
  assert.equal(r.estado, "falhou");
  assert.equal(chamadas.filter((c) => c.sc === "/v1/instagram/profile").length, 2);
  assert.equal(chamadas.filter((c) => c.corpo?.acao === "perfil_reservar").length, 2);
  assert.deepEqual(chamadas.filter((c) => c.corpo?.acao === "perfil_gravar").map((c) => c.corpo.status), ["erro", "erro"]);
});

test("erro e depois sucesso: 2 chamadas e grava ok", async () => {
  const { chamadas, fetchFn, hub } = mundo({ sc: [{ status: 502, corpo: {} }, { status: 200, corpo: PERFIL_OK }] });
  assert.equal((await enriquecerPerfil({ item: ITEM, hub, frasesDoPerfil, env: ENV, fetchFn })).estado, "ok");
  assert.equal(chamadas.filter((c) => c.sc === "/v1/instagram/profile").length, 2);
});

test("o banco decide: ja_tem, teto_dia ou sem_handle não chamam o perfil", async () => {
  for (const d of ["ja_tem", "teto_dia", "sem_handle", "nao_aguarda"]) {
    const { chamadas, fetchFn, hub } = mundo({ decisoes: [d] });
    assert.equal((await enriquecerPerfil({ item: ITEM, hub, frasesDoPerfil, env: ENV, fetchFn })).estado, d);
    assert.equal(chamadas.filter((c) => c.sc === "/v1/instagram/profile").length, 0, d);
  }
});

test("saldo baixo: não chama, devolve o aviso", async () => {
  const { chamadas, fetchFn, hub } = mundo({ saldo: 420, decisoes: ["saldo_baixo"] });
  const r = await enriquecerPerfil({ item: ITEM, hub, frasesDoPerfil, env: ENV, fetchFn });
  assert.equal(r.estado, "saldo_baixo");
  assert.match(r.aviso, /420 créditos \(abaixo de 500\)/);
  assert.equal(chamadas.filter((c) => c.sc === "/v1/instagram/profile").length, 0);
});

test("sem chave ou sem saldo medido: nem reserva", async () => {
  const a = mundo();
  assert.equal((await enriquecerPerfil({ item: ITEM, hub: a.hub, frasesDoPerfil, env: {}, ler: () => "", fetchFn: a.fetchFn })).estado, "sem_chave");
  assert.equal(a.chamadas.length, 0);
  const b = mundo({ saldo: null });
  assert.equal((await enriquecerPerfil({ item: ITEM, hub: b.hub, frasesDoPerfil, env: ENV, fetchFn: b.fetchFn })).estado, "sem_saldo");
  assert.equal(b.chamadas.filter((c) => c.corpo?.acao === "perfil_reservar").length, 0);
});

test("perfil privado ou inexistente: grava sem_perfil", async () => {
  const priv = mundo({ sc: [{ status: 200, corpo: { ...PERFIL_OK, data: { user: { ...PERFIL_OK.data.user, is_private: true } } } }] });
  assert.equal((await enriquecerPerfil({ item: ITEM, hub: priv.hub, frasesDoPerfil, env: ENV, fetchFn: priv.fetchFn })).estado, "sem_perfil");
  assert.equal(priv.chamadas.find((c) => c.corpo?.acao === "perfil_gravar").corpo.status, "sem_perfil");
  const nao = mundo({ sc: [{ status: 404, corpo: {} }] });
  assert.equal((await enriquecerPerfil({ item: ITEM, hub: nao.hub, frasesDoPerfil, env: ENV, fetchFn: nao.fetchFn })).estado, "sem_perfil");
});

// ---- o runner: só busca quando o lead nunca foi buscado, relê depois, e o aviso vai à resposta do pedido ----
const ENTRADA = { pecas: { versao: 1, tipo: "pecas_sem_site", presenca: {}, links: {} }, nome: "Estúdio", segmento: "servicos", bio: "Fotografia.", faixa: null, tentativa: 1 };
function hubDoRunner(perfilStatus) {
  const chamadas = [];
  const corpos = [];
  let leituras = 0;
  const hub = {
    semSite: async (id, corpo) => {
      chamadas.push(corpo.acao);
      corpos.push(corpo);
      if (corpo.acao === "ler") { leituras += 1; return { status: 200, corpo: { ok: true, entrada: { ...ENTRADA, perfilStatus: leituras > 1 ? "ok" : perfilStatus, perfil: leituras > 1 ? [{ texto: "Estúdio de filmes.", fonte: "bio_inteira" }] : null } } }; }
      if (corpo.acao === "tentar") return { status: 200, corpo: { ok: true, gastas: 1 } };
      return { status: 200, corpo: { ok: true } };
    },
    progresso: async (id, t) => { chamadas.push(`progresso:${t}`); }, responder: async (id, t) => { chamadas.push(`responder:${t}`); },
  };
  return { hub, chamadas, corpos };
}
const progressos = (chamadas) => chamadas.filter((c) => c.startsWith("progresso:")).map((c) => c.slice(10));
const modulo = (entradas) => async () => ({ frasesDoPerfil, iaPelaAssinatura: async () => "{}", pranchetaSemSite: async (e) => { entradas.push(e); return { estado: "refazer", motivo: "material insuficiente: x", tentativas: 1, chamadasIa: 0 }; } });

test("runner: lead nunca buscado (perfilStatus null) enriquece e relê; a entrada do laço leva o perfil", async () => {
  const { hub, chamadas } = hubDoRunner(null);
  const entradas = [];
  let enriqueceu = 0;
  await rodarSemSite({ item: ITEM, hub, esperaMs: 0, css: "", carregar: modulo(entradas), enriquecer: async () => { enriqueceu += 1; return { estado: "ok" }; } });
  assert.equal(enriqueceu, 1);
  assert.equal(chamadas.filter((c) => c === "ler").length, 2);
  assert.deepEqual(entradas[0].perfil, [{ texto: "Estúdio de filmes.", fonte: "bio_inteira" }]);
});

test("runner: já buscado (ok, sem_perfil, falhou) ou Hub sem a migração (undefined): não enriquece", async () => {
  for (const st of ["ok", "sem_perfil", "falhou", undefined, "sem_suporte"]) {
    const { hub } = hubDoRunner(st);
    let enriqueceu = 0;
    await rodarSemSite({ item: ITEM, hub, esperaMs: 0, css: "", carregar: modulo([]), enriquecer: async () => { enriqueceu += 1; return { estado: "ok" }; } });
    assert.equal(enriqueceu, 0, String(st));
  }
});

test("runner: o aviso de saldo baixo vai à resposta do pedido; falha do enriquecimento não derruba o laço", async () => {
  const a = hubDoRunner(null);
  await rodarSemSite({ item: ITEM, hub: a.hub, esperaMs: 0, css: "", carregar: modulo([]), enriquecer: async () => ({ estado: "saldo_baixo", aviso: "Aviso: saldo baixo." }) });
  assert.ok(a.chamadas.some((c) => c.startsWith("responder:") && c.endsWith("Aviso: saldo baixo.")));
  const b = hubDoRunner(null);
  const entradas = [];
  await rodarSemSite({ item: ITEM, hub: b.hub, esperaMs: 0, css: "", carregar: modulo(entradas), enriquecer: async () => { throw new Error("caiu"); } });
  assert.equal(entradas.length, 1);
});

// Revisão da Sonnet do c5b5d43e (M2): a 2ª chamada paga só sai quando pode dar certo (tempo/rede, 429, 5xx).
test("só repete tempo esgotado, rede, 429 e 5xx; 401/402/403 e 200 sem usuário não pagam a 2ª", async () => {
  const pagas = async (sc) => {
    const { chamadas, fetchFn, hub } = mundo({ sc });
    const r = await enriquecerPerfil({ item: ITEM, hub, frasesDoPerfil, env: ENV, fetchFn });
    return { r, n: chamadas.filter((c) => c.sc === "/v1/instagram/profile").length, gravados: chamadas.filter((c) => c.corpo?.acao === "perfil_gravar").map((c) => c.corpo.status) };
  };
  for (const status of [401, 402, 403]) {
    const { r, n, gravados } = await pagas([{ status, corpo: {} }, { status: 200, corpo: PERFIL_OK }]);
    assert.equal(n, 1, String(status));
    assert.deepEqual(gravados, ["erro"]);
    assert.equal(r.estado, "erro");
  }
  const semUsuario = await pagas([{ status: 200, corpo: { success: false, message: "not found" } }, { status: 200, corpo: PERFIL_OK }]);
  assert.equal(semUsuario.n, 1);
  assert.deepEqual(semUsuario.gravados, ["sem_perfil"]);
  for (const primeira of [{ status: 503, corpo: {} }, { status: 429, corpo: {} }, { lanca: true }]) {
    const { r, n } = await pagas([primeira, { status: 200, corpo: PERFIL_OK }]);
    assert.equal(n, 2, JSON.stringify(primeira));
    assert.equal(r.estado, "ok");
  }
});

test("em_andamento (outro pedido do mesmo lead buscando): nenhuma chamada paga", async () => {
  const { chamadas, fetchFn, hub } = mundo({ decisoes: ["em_andamento"] });
  const r = await enriquecerPerfil({ item: ITEM, hub, frasesDoPerfil, env: ENV, fetchFn });
  assert.equal(r.estado, "em_andamento");
  assert.equal(chamadas.filter((c) => c.sc === "/v1/instagram/profile").length, 0);
});

// ---- laço automático (20270124): o lead só é pulado como "sem material" depois que o perfil foi lido de verdade ----
test("runner: perfil `reservado` (busca anterior com erro, ou em voo) enriquece de novo: o banco decide se cabe a 2ª tentativa", async () => {
  const { hub } = hubDoRunner("reservado");
  let enriqueceu = 0;
  await rodarSemSite({ item: ITEM, hub, esperaMs: 0, css: "", carregar: modulo([]), enriquecer: async () => { enriqueceu += 1; return { estado: "erro" }; } });
  assert.equal(enriqueceu, 1);
});

test("runner: material insuficiente com o perfil AINDA não lido (sem chave, teto do dia, erro): o motivo não vira sem_material, o ciclo seguinte tenta de novo", async () => {
  for (const [st, estado] of [[null, "sem_chave"], [null, "teto_dia"], ["reservado", "erro"], ["reservado", "em_andamento"], [null, "saldo_baixo"]]) {
    const { hub, corpos } = hubDoRunner(st);
    await rodarSemSite({ item: ITEM, hub, esperaMs: 0, css: "", carregar: modulo([]), enriquecer: async () => ({ estado }) });
    const salvo = corpos.find((c) => c.acao === "salvar");
    assert.equal(salvo.estado, "refazer", `${st}/${estado}`);
    assert.match(salvo.motivo, /^aguardando o perfil do Instagram: material insuficiente/, `${st}/${estado}`);
  }
});

test("runner: material insuficiente com o perfil JÁ lido (ok, sem_perfil, falhou): motivo cru, o banco pula o lead como sem_material", async () => {
  for (const st of ["ok", "sem_perfil", "falhou"]) {
    const { hub, corpos } = hubDoRunner(st);
    await rodarSemSite({ item: ITEM, hub, esperaMs: 0, css: "", carregar: modulo([]), enriquecer: async () => ({ estado: "ok" }) });
    assert.match(corpos.find((c) => c.acao === "salvar").motivo, /^material insuficiente/, st);
  }
  // o enriquecimento desta rodada achou o perfil inexistente: também é definitivo
  const { hub, corpos } = hubDoRunner(null);
  await rodarSemSite({ item: ITEM, hub, esperaMs: 0, css: "", carregar: modulo([]), enriquecer: async () => ({ estado: "sem_perfil" }) });
  assert.match(corpos.find((c) => c.acao === "salvar").motivo, /^material insuficiente/);
});

test("runner: o aviso de saldo baixo também vai ao progresso do pedido (o refazer fecha o pedido no banco e a resposta dá 409)", async () => {
  const { hub, chamadas } = hubDoRunner(null);
  await rodarSemSite({ item: ITEM, hub, esperaMs: 0, css: "", carregar: modulo([]), enriquecer: async () => ({ estado: "saldo_baixo", aviso: "Aviso: saldo baixo." }) });
  assert.ok(progressos(chamadas).includes("Aviso: saldo baixo."));
});
