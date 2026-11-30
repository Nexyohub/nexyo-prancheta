import { test } from "node:test";
import assert from "node:assert/strict";
import { processarCiclo, criarHub } from "../daemon.mjs";
import { carregarPermissoes } from "../lib.mjs";
import { ehPedidoSemSite, rodarSemSite } from "../sem-site.mjs";

// O daemon roda as páginas do lead sem site em código (laço de até 3 tentativas): reconhece o pedido, lê as peças pela rota
// `sem-site`, roda o laço (aqui um módulo falso: o laço real é testado no dash) e grava pela mesma rota.

const PEDIDO = { id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", org_id: "org-a", papel: "producao-sites", contexto: { tipo: "pecas_sem_site_do_pacote", pacote_id: "p1" } };
const ENV = { HUB_URL: "http://hub.invalid", HUB_AGENTE_TOKEN: "TOK" };
const ENTRADA = { pecas: { versao: 1, tipo: "pecas_sem_site", presenca: {}, links: {} }, nome: "Estúdio Exemplo", segmento: "servicos", bio: "Fotografia.", faixa: "1 a 10 mil", tentativa: 1 };
const PECAS = { ...ENTRADA.pecas, direcao: { origem: "prancheta" } };

const chamadasPendentes = [];
const OUTRO = { ...PEDIDO, id: "outro", papel: "geral", contexto: {} };
function hubFalso({ ler = 200, salvar = 200, rota = 200, tentar = 200, gastasDoBanco = 1, fila = [PEDIDO, OUTRO], erroSalvar } = {}) {
  const sequencia = Array.isArray(salvar) ? [...salvar] : null;
  const chamadas = [];
  const fetchFn = async (url, init) => {
    const caminho = new URL(url).pathname.split("/daemon/")[1];
    const corpo = init.body ? JSON.parse(init.body) : null;
    chamadas.push({ caminho, corpo, auth: init.headers.authorization ?? init.headers.Authorization });
    const r = (status, j) => ({ ok: status === 200, status, json: async () => j });
    if (caminho === "pendentes") {
      // o servidor aplica `excluir` ANTES do limite (como a RPC hub_agente_pendentes_exceto)
      const q = new URL(url).searchParams;
      const fora = (q.get("excluir") ?? "").split(",").filter(Boolean);
      chamadasPendentes.push({ limite: Number(q.get("limite") ?? 5), excluir: fora });
      return r(200, { ok: true, itens: fila.filter((i) => !fora.includes(i.contexto?.tipo)).slice(0, Number(q.get("limite") ?? 5)) });
    }
    if (caminho === "sem-site" && rota === 404) return r(404, { ok: false });
    if (caminho === "sem-site" && corpo.acao === "tentar") return r(tentar, { ok: tentar === 200, codigo: tentar === 409 ? "teto" : undefined, gastas: gastasDoBanco });
    if (caminho === "sem-site" && corpo.acao === "ler") return ler === 200 ? r(200, { ok: true, entrada: ENTRADA }) : ler === "nao_aguarda" ? r(409, { ok: false, codigo: "nao_aguarda" }) : r(ler, { ok: false });
    if (caminho === "sem-site" && corpo.acao === "salvar") { const st = sequencia ? (sequencia.length > 1 ? sequencia.shift() : sequencia[0]) : salvar; return r(st, erroSalvar && st === 400 ? { ok: false, erro: erroSalvar } : { ok: st === 200, motivos: st === 400 ? ["apresentação cita número"] : undefined }); }
    return r(200, { ok: true });
  };
  return { chamadas, fetchFn, hub: criarHub({ url: ENV.HUB_URL, token: ENV.HUB_AGENTE_TOKEN, daemon: "t", fetchFn }) };
}
const moduloFalso = (resultado, conferir = () => {}) => async () => ({
  iaPelaAssinatura: async () => { throw new Error("não deveria chamar a IA real"); },
  pranchetaSemSite: async (entrada, deps) => {
    assert.deepEqual(entrada, ENTRADA);
    assert.equal(typeof deps.ia, "function");
    assert.equal(deps.css, "/* css */");
    conferir();
    return { chamadasIa: 2, ...resultado };
  },
});
const salvou = (chamadas) => chamadas.filter((c) => c.caminho === "sem-site" && c.corpo.acao === "salvar");

test("ehPedidoSemSite: só producao-sites com contexto pecas_sem_site_do_pacote (o do site fica com a Prancheta)", () => {
  assert.equal(ehPedidoSemSite(PEDIDO), true);
  assert.equal(ehPedidoSemSite({ ...PEDIDO, papel: "geral" }), false);
  assert.equal(ehPedidoSemSite({ ...PEDIDO, contexto: { tipo: "site_do_pacote" } }), false);
  assert.equal(ehPedidoSemSite({ ...PEDIDO, contexto: {} }), false);
});

test("aprovado: lê pela rota sem-site, grava as peças com a direção (id do pedido, Bearer) e responde", async () => {
  const { hub, chamadas, fetchFn } = hubFalso();
  const r = await rodarSemSite({ item: PEDIDO, hub, fetchFn, esperaMs: 0, css: "/* css */", ia: async () => "{}", carregar: moduloFalso({ estado: "aprovado", pecas: PECAS, motivo: "aprovado nas 6 lentes", tentativas: 1 }) });
  assert.equal(r.estado, "aprovado");
  const [s] = salvou(chamadas);
  assert.equal(s.corpo.id, PEDIDO.id);
  assert.equal(s.corpo.estado, "aprovado");
  assert.deepEqual(s.corpo.pecas, PECAS);
  assert.equal(s.corpo.tentativas, 1);
  assert.equal(s.auth, "Bearer TOK");
  assert.match(chamadas.find((c) => c.caminho === "responder").corpo.resposta, /aprovadas nas 6 lentes/);
});

test("esgotou as 3 tentativas: grava `refazer` com o motivo, SEM peças, e responde", async () => {
  const { hub, chamadas, fetchFn } = hubFalso();
  const r = await rodarSemSite({ item: PEDIDO, hub, fetchFn, esperaMs: 0, css: "/* css */", ia: async () => "{}", carregar: moduloFalso({ estado: "refazer", motivo: "layout: título some", tentativas: 3, chamadasIa: 6 }) });
  assert.equal(r.estado, "refazer");
  assert.equal(r.chamadasIa, 6);
  const [s] = salvou(chamadas);
  assert.equal(s.corpo.estado, "refazer");
  assert.equal(s.corpo.tentativas, 3);
  assert.match(s.corpo.motivo, /título some/);
  assert.equal("pecas" in s.corpo, false);
  assert.match(chamadas.find((c) => c.caminho === "responder").corpo.resposta, /reprovadas neste ciclo .*próximo ciclo sozinho/);
});

test("erro no laço (bundle, exceção): grava `refazer` com o motivo, nunca aprovado", async () => {
  const { hub, chamadas, fetchFn } = hubFalso();
  const r = await rodarSemSite({ item: PEDIDO, hub, fetchFn, esperaMs: 0, carregar: async () => { throw new Error("esbuild caiu"); } });
  assert.equal(r.estado, "erro_refazer");
  const [s] = salvou(chamadas);
  assert.equal(s.corpo.estado, "refazer");
  assert.match(s.corpo.motivo, /esbuild caiu/);
  assert.equal("pecas" in s.corpo, false);
});

test("a rota recusou a direção (400): vira `refazer` com o motivo da rota, não fica preso", async () => {
  const { hub, chamadas, fetchFn } = hubFalso({ salvar: 400 });
  const r = await rodarSemSite({ item: PEDIDO, hub, fetchFn, esperaMs: 0, css: "/* css */", ia: async () => "{}", carregar: moduloFalso({ estado: "aprovado", pecas: PECAS, motivo: "ok", tentativas: 1 }) });
  assert.equal(r.estado, "erro");
  const salvos = salvou(chamadas);
  assert.equal(salvos.length, 2);
  assert.equal(salvos[0].corpo.estado, "aprovado");
  assert.equal(salvos[1].corpo.estado, "refazer");
  assert.match(salvos[1].corpo.motivo, /HTTP 400.*apresentação cita número/);
});

test("400 da rota sem `motivos` (trava de contato, campo inválido): o motivo gravado diz o estado tentado e o erro da rota", async () => {
  // 25/11, pacote 0fbfc45c: o log só dizia "HTTP 400", sem dizer qual trava da rota recusou
  const { hub, chamadas, fetchFn } = hubFalso({ salvar: [400, 200], erroSalvar: "peças com telefone ou e-mail." });
  await rodarSemSite({ item: PEDIDO, hub, fetchFn, esperaMs: 0, css: "/* css */", ia: async () => "{}", carregar: moduloFalso({ estado: "aprovado", pecas: PECAS, motivo: "ok", tentativas: 1 }) });
  const salvos = salvou(chamadas);
  assert.equal(salvos[1].corpo.estado, "refazer");
  assert.match(salvos[1].corpo.motivo, /salvar \(aprovado\): HTTP 400: peças com telefone ou e-mail\./);
});

test("pacote que já não aguarda (409 com codigo nao_aguarda): não roda o laço nem grava", async () => {
  const { hub, chamadas, fetchFn } = hubFalso({ ler: "nao_aguarda" });
  let carregou = false;
  const r = await rodarSemSite({ item: PEDIDO, hub, fetchFn, esperaMs: 0, carregar: async () => { carregou = true; } });
  assert.equal(r.estado, "nao_aguarda");
  assert.equal(carregou, false);
  assert.equal(salvou(chamadas).length, 0);
});

for (const ler of [500, 502, 409]) {
  test(`leitura com HTTP ${ler} sem o "não aguarda" explícito: erro, grava refazer (o banco abre um ciclo novo)`, async () => {
    const { hub, chamadas, fetchFn } = hubFalso({ ler });
    let carregou = false;
    const r = await rodarSemSite({ item: PEDIDO, hub, fetchFn, esperaMs: 0, carregar: async () => { carregou = true; } });
    assert.equal(r.estado, "erro_refazer");
    assert.equal(carregou, false);
    assert.match(salvou(chamadas)[0].corpo.motivo, new RegExp(`HTTP ${ler}`));
  });
}

test("processarCiclo: o pedido sem site vai ao runner dele; o da Prancheta e o resto não", async () => {
  const { hub } = hubFalso();
  const noRunner = [];
  const feitos = await processarCiclo({
    hub, log: () => {}, env: ENV, claudeBin: "/caminho/que/nao/existe", permissoes: carregarPermissoes(),
    conferir: async () => ({ ok: false, erro: "sem mcp no teste" }), esperaConferirMs: 0,
    prancheta: async () => { throw new Error("o pedido sem site não é da Prancheta do site"); },
    semSite: async ({ item }) => { noRunner.push(item.id); },
  });
  assert.equal(feitos, 2);
  assert.deepEqual(noRunner, [PEDIDO.id]);
});

test("rota sem-site ainda não registrada (404): o daemon NÃO assume o pedido, NÃO grava refazer e loga uma vez só", async () => {
  const { hub, chamadas } = hubFalso({ rota: 404 });
  const logs = [];
  let rodou = 0;
  for (let i = 0; i < 3; i++) {
    await processarCiclo({
      hub, log: (m) => logs.push(m), env: ENV, claudeBin: "/caminho/que/nao/existe", permissoes: carregarPermissoes(),
      conferir: async () => ({ ok: false, erro: "sem mcp no teste" }), esperaConferirMs: 0,
      prancheta: async () => {}, semSite: async () => { rodou++; },
    });
  }
  assert.equal(rodou, 0);
  assert.equal(chamadas.some((c) => c.caminho === "assumir" && c.corpo.id === PEDIDO.id), false, "não assumiu o pedido sem site");
  assert.equal(chamadas.some((c) => c.caminho === "sem-site" && c.corpo.acao === "salvar"), false, "não gravou refazer");
  assert.equal(chamadas.some((c) => c.caminho === "responder" && c.corpo.id === PEDIDO.id), false, "não respondeu o pedido");
  assert.equal(logs.filter((m) => /sem-site.*(rota|404)/i.test(m)).length, 1, "loga uma vez");
});

test("rodarSemSite: 404 na leitura (a rota sumiu depois da sondagem) não grava refazer nem responde: não queima tentativa", async () => {
  const { hub, chamadas, fetchFn } = hubFalso({ rota: 404 });
  const r = await rodarSemSite({ item: PEDIDO, hub, fetchFn, esperaMs: 0, carregar: async () => { throw new Error("não deveria carregar"); } });
  assert.equal(r.estado, "rota_ausente");
  assert.equal(chamadas.some((c) => c.corpo?.acao === "salvar"), false);
  assert.equal(chamadas.some((c) => c.caminho === "responder"), false);
});

test("rota registrada (sondagem 200): o ciclo segue e assume o pedido", async () => {
  const { hub, chamadas } = hubFalso();
  const noRunner = [];
  await processarCiclo({
    hub, log: () => {}, env: ENV, claudeBin: "/x", permissoes: carregarPermissoes(),
    conferir: async () => ({ ok: false, erro: "x" }), esperaConferirMs: 0, prancheta: async () => {}, semSite: async ({ item }) => { noRunner.push(item.id); },
  });
  assert.deepEqual(noRunner, [PEDIDO.id]);
  assert.ok(chamadas.some((c) => c.caminho === "sem-site" && c.corpo.acao === "sondar"));
});

test("fila: 60 pedidos sem site pendentes com a rota em 404 NÃO ocupam a janela: o filtro vai na consulta, ANTES do limite, e o de outro tipo é assumido", async () => {
  const semSites = Array.from({ length: 60 }, (_, i) => ({ ...PEDIDO, id: `ss-${i}` }));
  chamadasPendentes.length = 0;
  const { hub, chamadas } = hubFalso({ rota: 404, fila: [...semSites, OUTRO] });
  const logs = [];
  await processarCiclo({
    hub, log: (m) => logs.push(m), env: ENV, claudeBin: "/x", permissoes: carregarPermissoes(),
    conferir: async () => ({ ok: false, erro: "sem mcp no teste" }), esperaConferirMs: 0,
    prancheta: async () => {}, semSite: async () => { throw new Error("não deveria rodar"); },
  });
  assert.deepEqual(chamadas.filter((c) => c.caminho === "assumir").map((c) => c.corpo.id), ["outro"], "só o de outro tipo foi assumido");
  assert.equal(logs.filter((m) => /sem-site.*(rota|404)/i.test(m)).length, 1);
  assert.ok(chamadasPendentes.every((c) => c.limite <= 5), "nunca busca mais que a janela normal (nada de 50 + filtro local)");
  assert.deepEqual(chamadasPendentes.at(-1).excluir, ["pecas_sem_site_do_pacote"]);
});

test("gravação: 503 (deadlock) é repetida SÓ na gravação, sem queimar tentativa do laço nem virar refazer", async () => {
  const { hub, chamadas, fetchFn } = hubFalso({ salvar: [503, 503, 200] });
  let rodouLaco = 0;
  const r = await rodarSemSite({ item: PEDIDO, hub, fetchFn, css: "/* css */", ia: async () => "{}", esperaMs: 0,
    carregar: moduloFalso({ estado: "aprovado", pecas: PECAS, motivo: "ok", tentativas: 2 }, () => { rodouLaco++; }) });
  assert.equal(r.estado, "aprovado");
  assert.equal(rodouLaco, 1, "o laço de IA rodou uma vez só");
  const salvos = salvou(chamadas);
  assert.equal(salvos.length, 3);
  assert.ok(salvos.every((c) => c.corpo.estado === "aprovado" && c.corpo.tentativas === 2), "mesma gravação, mesmas tentativas");
});

test("gravação: erro de rede também repete; 409 depois de uma repetição conta como já gravado; 400 não repete", async () => {
  const a = hubFalso({ salvar: [503, 409] });
  const r1 = await rodarSemSite({ item: PEDIDO, hub: a.hub, fetchFn: a.fetchFn, css: "/* css */", ia: async () => "{}", esperaMs: 0, carregar: moduloFalso({ estado: "refazer", motivo: "m", tentativas: 3 }) });
  assert.equal(r1.estado, "refazer");
  assert.equal(salvou(a.chamadas).length, 2);
  const b = hubFalso({ salvar: 400 });
  const r2 = await rodarSemSite({ item: PEDIDO, hub: b.hub, fetchFn: b.fetchFn, css: "/* css */", ia: async () => "{}", esperaMs: 0, carregar: moduloFalso({ estado: "aprovado", pecas: PECAS, motivo: "ok", tentativas: 1 }) });
  assert.equal(r2.estado, "erro");
  assert.equal(salvou(b.chamadas).filter((c) => c.corpo.estado === "aprovado").length, 1, "400 não é repetido");
});

test("registro da tentativa: o daemon manda `tentar` ANTES de cada chamada de IA; se o registro falha, a IA NÃO é chamada e nada é gravado", async () => {
  const chamadasIa = [];
  const modulo = (falhaNoRegistro) => async () => ({
    iaPelaAssinatura: async () => "{}",
    pranchetaSemSite: async (entrada, deps) => {
      assert.equal(typeof deps.antes, "function", "o runner entrega o gancho de registro");
      for (const n of [1, 2]) { await deps.antes(n); chamadasIa.push(n); }
      return { estado: "refazer", motivo: "m", tentativas: 3, chamadasIa: 4 };
    },
  });
  const ok = hubFalso();
  const r = await rodarSemSite({ item: PEDIDO, hub: ok.hub, fetchFn: ok.fetchFn, css: "/* css */", ia: async () => "{}", esperaMs: 0, carregar: modulo() });
  assert.equal(r.estado, "refazer");
  assert.equal(ok.chamadas.filter((c) => c.caminho === "sem-site" && c.corpo.acao === "tentar").length, 2);
  assert.deepEqual(chamadasIa, [1, 2]);
  // o registro falha (HTTP 500): a IA não roda, nada é gravado nem respondido (o pedido volta à fila pelo gatilho)
  chamadasIa.length = 0;
  const ruim = hubFalso({ tentar: 500 });
  const r2 = await rodarSemSite({ item: PEDIDO, hub: ruim.hub, fetchFn: ruim.fetchFn, css: "/* css */", ia: async () => "{}", esperaMs: 0, carregar: modulo() });
  assert.equal(r2.estado, "sem_registro");
  assert.deepEqual(chamadasIa, []);
  assert.equal(salvou(ruim.chamadas).length, 0);
  assert.equal(ruim.chamadas.some((c) => c.caminho === "responder"), false);
});

test("teto de tentativas no banco (409 teto): grava `refazer` com o motivo, sem rodar a IA", async () => {
  const teto = hubFalso({ tentar: 409 });
  const r = await rodarSemSite({ item: PEDIDO, hub: teto.hub, fetchFn: teto.fetchFn, css: "/* css */", ia: async () => "{}", esperaMs: 0,
    carregar: async () => ({ iaPelaAssinatura: async () => "{}", pranchetaSemSite: async (e, deps) => { await deps.antes(1); throw new Error("não chega aqui"); } }) });
  assert.equal(r.estado, "refazer");
  assert.match(salvou(teto.chamadas)[0].corpo.motivo, /teto de 3 tentativas/);
});

test("tentativas gravadas vêm do contador do banco (gastas), não do laço local", async () => {
  const h = hubFalso({ gastasDoBanco: 3 });
  const carregar = async () => ({ iaPelaAssinatura: async () => "{}", pranchetaSemSite: async (e, deps) => {
    await deps.antes(1); // o laço local acha que é a 1ª, mas o banco diz que é a 3ª (retomada depois de queda)
    return { estado: "aprovado", pecas: PECAS, motivo: "ok", tentativas: 1, chamadasIa: 2 };
  } });
  await rodarSemSite({ item: PEDIDO, hub: h.hub, css: "/* css */", ia: async () => "{}", esperaMs: 0, carregar });
  assert.equal(salvou(h.chamadas)[0].corpo.tentativas, 3);
});
