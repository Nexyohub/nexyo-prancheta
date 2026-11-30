import { test } from "node:test";
import assert from "node:assert/strict";
import { processarCiclo, criarHub } from "../daemon.mjs";
import { carregarPermissoes } from "../lib.mjs";
import { ehPedidoDaPrancheta, linhasDasTentativas, motivoFechadoDoDaemon, rodarPranchetaDoSite } from "../prancheta-site.mjs";
import { criarControle } from "../paralelo.mjs";

// O daemon roda o site do pacote em código (Task 5): reconhece o pedido, lê o site pela rota `prancheta`, roda o
// pipeline (aqui um módulo falso: o pipeline real é testado no dash) e grava pela ferramenta `site_pacote_salvar`.

const PEDIDO = { id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", org_id: "org-a", papel: "producao-sites", contexto: { tipo: "site_do_pacote", pacote_id: "p1" } };
const ENV = { HUB_URL: "http://hub.invalid", HUB_AGENTE_TOKEN: "TOK" };
const ENTRADA = { empresa: "Escritório Exemplo", segmento: "advocacia", cidade: null, uf: null, site_url: null, sinais: { estetica: [] }, material: { versao: 1 } };
/** O escrito que a IA devolveu e as travas aprovaram (o conteúdo real é conferido no dash; aqui só o transporte). */
const ESCRITO = { proposta: { titulo: "Proposta" }, relatorio: { resumo: "Resumo" }, site: { secoes: [] }, demo: { tipo: "agente_whatsapp" } };

function hubFalso({ ler = 200 } = {}) {
  const chamadas = [];
  const fetchFn = async (url, init) => {
    const caminho = new URL(url).pathname.split("/daemon/")[1];
    const corpo = init.body ? JSON.parse(init.body) : null;
    chamadas.push({ caminho, corpo, auth: init.headers.authorization ?? init.headers.Authorization });
    const r = (status, j) => ({ ok: status === 200, status, json: async () => j });
    if (caminho === "pendentes") return r(200, { ok: true, itens: [PEDIDO, { ...PEDIDO, id: "outro", papel: "geral", contexto: {} }] });
    if (caminho === "prancheta" && corpo.acao === "ler" && typeof ler === "string" && ler.startsWith("html")) {
      // a rota fora do deploy: o Next devolve a página dele (HTML), e o `json()` falha
      return { ok: ler === "html200", status: ler === "html200" ? 200 : 404, json: async () => { throw new SyntaxError("Unexpected token '<'"); } };
    }
    if (caminho === "prancheta" && corpo.acao === "ler") return ler === 200 ? r(200, { ok: true, entrada: ENTRADA }) : ler === "nao_aguarda" ? r(409, { ok: false, codigo: "nao_aguarda" }) : r(ler, { ok: false });
    return r(200, { ok: true });
  };
  return { chamadas, fetchFn, hub: criarHub({ url: ENV.HUB_URL, token: ENV.HUB_AGENTE_TOKEN, daemon: "t", fetchFn }) };
}

const VISUAL = { paleta: { fundo: "#ffffff", texto: "#111111", acento: "#123456", apoio: "#eeeeee" }, tipografia: { titulo: "Lora", corpo: "Inter" }, layout: "editorial", tom: "sóbrio" };
const moduloFalso = (resultado) => async () => ({
  iaPelaAssinatura: async () => { throw new Error("não deveria chamar a IA real"); },
  pranchetaDoSite: async (entrada, deps) => {
    assert.deepEqual(entrada, ENTRADA);
    assert.equal(typeof deps.ia, "function");
    assert.equal(deps.css, "/* css */");
    assert.equal(typeof deps.lerSite, "function");
    return { referencias: ["a", "b", "c"], concorrentes: 2, chamadasIa: 3, tentativas: 1, motivos: [], direcao: { ...VISUAL, origem: "prancheta" }, ...resultado };
  },
});

test("ehPedidoDaPrancheta: só producao-sites com contexto site_do_pacote", () => {
  assert.equal(ehPedidoDaPrancheta(PEDIDO), true);
  assert.equal(ehPedidoDaPrancheta({ ...PEDIDO, papel: "geral" }), false);
  assert.equal(ehPedidoDaPrancheta({ ...PEDIDO, contexto: {} }), false);
});

const { tom: _tom, ...VISUAL_SEM_TOM } = VISUAL;

test("aprovado: lê pela rota, grava o ESCRITO e o visual pelo site_pacote_salvar (id do pedido) e responde", async () => {
  const { hub, chamadas, fetchFn } = hubFalso();
  const r = await rodarPranchetaDoSite({
    item: PEDIDO, hub, env: ENV, permissoes: carregarPermissoes(), fetchFn, css: "/* css */", ia: async () => "{}",
    carregar: moduloFalso({ aprovado: true, escrito: ESCRITO, visual: VISUAL_SEM_TOM, motivo: "aprovado nas 4 lentes" }),
  });
  assert.equal(r.estado, "aprovado");
  assert.equal(r.chamadasIa, 3);
  const salvar = chamadas.find((c) => c.caminho === "prancheta" && c.corpo.acao === "salvar");
  assert.equal(salvar.corpo.id, PEDIDO.id);
  assert.equal(salvar.corpo.aprovado, true);
  assert.deepEqual(salvar.corpo.escrito, ESCRITO);
  assert.deepEqual(salvar.corpo.visual, VISUAL_SEM_TOM);
  assert.equal("site" in salvar.corpo, false, "site e demo são montados no Hub a partir do escrito");
  assert.equal(salvar.auth, "Bearer TOK");
  const resp = chamadas.find((c) => c.caminho === "responder");
  assert.match(resp.corpo.resposta, /aprovado pela Prancheta/);
});

test("teto de 3 tentativas: grava aprovado=false sem peça, com o motivo FECHADO (só os nomes, sem o texto da IA); os motivos por extenso vão ao log", async () => {
  const { hub, chamadas, fetchFn } = hubFalso();
  const logs = [];
  const motivos = ["travas: relatorio.resumo: menção a dinheiro “por r$ 99” não está no material", "travas: proposta.titulo: o número “300” não está no material", "layout: contraste baixo"];
  const r = await rodarPranchetaDoSite({
    item: PEDIDO, hub, env: ENV, permissoes: carregarPermissoes(), fetchFn, css: "/* css */", ia: async () => "{}", log: (m) => logs.push(m),
    carregar: moduloFalso({ aprovado: false, escrito: null, visual: null, tentativas: 3, motivos, motivo: motivos.join("; ") }),
  });
  assert.equal(r.estado, "reprovado");
  const salvar = chamadas.find((c) => c.caminho === "prancheta" && c.corpo.acao === "salvar");
  assert.equal(salvar.corpo.aprovado, false);
  assert.equal(salvar.corpo.escrito, null);
  assert.equal(salvar.corpo.motivo, "travas: 2 motivos; layout: 1 motivo");
  assert.ok(logs.some((l) => l.includes("contraste baixo")), "o motivo por extenso fica no log do daemon");
  // sem humano (20270125): as notas vão ao Hub para o próximo ciclo; a com preço sai antes de sair do Mac
  assert.deepEqual(salvar.corpo.motivos, ["travas: proposta.titulo: o número “300” não está no material", "layout: contraste baixo"]);
  const resposta = chamadas.find((c) => c.caminho === "responder").corpo.resposta;
  assert.doesNotMatch(resposta, /humana/);
  assert.match(resposta, /refaz no próximo ciclo/);
});

test("porteiro (material insuficiente): o motivo vai como está, e a resposta diz que o lead foi pulado", async () => {
  const { hub, chamadas, fetchFn } = hubFalso();
  const m = "material insuficiente para página completa";
  const r = await rodarPranchetaDoSite({
    item: PEDIDO, hub, env: ENV, permissoes: carregarPermissoes(), fetchFn, css: "/* css */", ia: async () => "{}",
    carregar: moduloFalso({ aprovado: false, escrito: null, visual: null, tentativas: 0, motivos: [m], motivo: m }),
  });
  assert.equal(r.estado, "pulado");
  assert.equal(chamadas.find((c) => c.caminho === "prancheta" && c.corpo.acao === "salvar").corpo.motivo, m);
  assert.match(chamadas.find((c) => c.caminho === "responder").corpo.resposta, /pulado/);
});

test("material real (25/11): o log grava os motivos de CADA tentativa, não só os da última", async () => {
  const { hub, fetchFn } = hubFalso();
  const logs = [];
  const porTentativa = [["travas: escrito: a resposta não trouxe JSON (80 caracteres de texto)"], ["travas: site.secoes[0].titulo: o título do herói é o nome da empresa"], ["travas: relatorio.resumo[0].citacao: a citação precisa de pelo menos 2 palavras"]];
  await rodarPranchetaDoSite({
    item: PEDIDO, hub, env: ENV, permissoes: carregarPermissoes(), fetchFn, css: "/* css */", ia: async () => "{}", log: (m) => logs.push(m),
    carregar: moduloFalso({ aprovado: false, escrito: null, visual: null, tentativas: 3, motivos: porTentativa[2], porTentativa, motivo: "" }),
  });
  for (const [i, ms] of porTentativa.entries()) assert.ok(logs.some((l) => l.includes(`tentativa ${i + 1}: ${ms[0]}`)), `tentativa ${i + 1} no log`);
  // aprovado na 2ª: a reprovação da 1ª também fica no log
  assert.deepEqual(linhasDasTentativas({ aprovado: true, porTentativa: [["layout: x"]] }), ["tentativa 1: layout: x"]);
  assert.deepEqual(linhasDasTentativas({ aprovado: true, motivos: [] }), []);
  assert.deepEqual(linhasDasTentativas({ aprovado: false, motivos: ["travas: y"] }), ["tentativa 1: travas: y"]);
});

test("erro no pipeline (bundle, IA, rede): grava reprovado com o motivo (o Hub refaz no próximo ciclo), nunca aprovado", async () => {
  const { hub, chamadas, fetchFn } = hubFalso();
  const r = await rodarPranchetaDoSite({
    item: PEDIDO, hub, env: ENV, permissoes: carregarPermissoes(), fetchFn, css: "/* css */",
    carregar: async () => { throw new Error("esbuild caiu"); },
  });
  assert.equal(r.estado, "erro_refaz");
  const salvar = chamadas.find((c) => c.caminho === "prancheta" && c.corpo.acao === "salvar");
  assert.equal(salvar.corpo.aprovado, false);
  assert.match(salvar.corpo.motivo, /esbuild caiu/);
  assert.deepEqual(salvar.corpo.motivos, [salvar.corpo.motivo]);
});

test("a IA da Prancheta passa pelo recuo do paralelo (envolverIa) quando o daemon o entrega", async () => {
  const { hub, fetchFn } = hubFalso();
  const envolvidas = [];
  let usada = null;
  await rodarPranchetaDoSite({
    item: PEDIDO, hub, env: ENV, permissoes: carregarPermissoes(), fetchFn, css: "/* css */", ia: async () => "base",
    envolverIa: (ia) => { envolvidas.push(ia); return async (p) => `envolvida:${await ia(p)}`; },
    carregar: async () => ({
      iaPelaAssinatura: async () => "real",
      pranchetaDoSite: async (_e, deps) => { usada = await deps.ia("x"); return { aprovado: false, escrito: null, visual: null, motivos: [], motivo: "", referencias: [], concorrentes: 0, chamadasIa: 1, direcao: null, tentativas: 3 }; },
    }),
  });
  assert.equal(envolvidas.length, 1);
  assert.equal(usada, "envolvida:base");
});

test("pacote que já não aguarda (409 com codigo nao_aguarda, explícito): não roda o pipeline nem grava", async () => {
  const { hub, chamadas, fetchFn } = hubFalso({ ler: "nao_aguarda" });
  let carregou = false;
  const r = await rodarPranchetaDoSite({ item: PEDIDO, hub, env: ENV, permissoes: carregarPermissoes(), fetchFn, carregar: async () => { carregou = true; } });
  assert.equal(r.estado, "nao_aguarda");
  assert.equal(carregou, false);
  assert.equal(chamadas.some((c) => c.corpo?.acao === "salvar"), false);
});

for (const ler of [500, 502, 409]) {
  test(`leitura com HTTP ${ler} sem o "não aguarda" explícito: é erro, grava reprovado (o Hub refaz), não encerra como nao_aguarda`, async () => {
    const { hub, chamadas, fetchFn } = hubFalso({ ler });
    let carregou = false;
    const r = await rodarPranchetaDoSite({ item: PEDIDO, hub, env: ENV, permissoes: carregarPermissoes(), fetchFn, carregar: async () => { carregou = true; } });
    assert.equal(r.estado, "erro_refaz");
    assert.equal(carregou, false);
    const salvar = chamadas.find((c) => c.caminho === "prancheta" && c.corpo.acao === "salvar");
    assert.equal(salvar.corpo.aprovado, false);
    assert.match(salvar.corpo.motivo, new RegExp(`HTTP ${ler}`));
  });
}

for (const ler of ["html404", "html200", 404]) {
  test(`rota da Prancheta fora do ar (${ler}): não grava reprovado nem responde; o pedido fica para a fila devolver`, async () => {
    const { hub, chamadas, fetchFn } = hubFalso({ ler });
    let carregou = false;
    const r = await rodarPranchetaDoSite({ item: PEDIDO, hub, env: ENV, permissoes: carregarPermissoes(), fetchFn, carregar: async () => { carregou = true; } });
    assert.equal(r.estado, "infra_fora");
    assert.equal(carregou, false);
    assert.equal(chamadas.some((c) => c.corpo?.acao === "salvar"), false);
    assert.equal(chamadas.some((c) => c.caminho === "responder"), false);
    assert.equal(chamadas.some((c) => c.caminho === "progresso"), false, "sem progresso: o banco só devolve à fila pedido que não começou");
  });
}

test("processarCiclo: o pedido da Prancheta vai ao runner, não ao claude -p; o resto segue no claude", async () => {
  const { hub } = hubFalso();
  const noRunner = [];
  let claudeRodou = 0;
  const feitos = await processarCiclo({
    hub, log: () => {}, env: ENV, claudeBin: "/caminho/que/nao/existe", permissoes: carregarPermissoes(),
    conferir: async () => { claudeRodou++; return { ok: false, erro: "sem mcp no teste" }; }, esperaConferirMs: 0,
    prancheta: async ({ item }) => { noRunner.push(item.id); },
  });
  assert.equal(feitos, 2);
  assert.deepEqual(noRunner, [PEDIDO.id]);
  assert.ok(claudeRodou >= 1, "o pedido geral passou pelo caminho do claude");
});

test("processarCiclo com PRANCHETA_PARALELO: roda até N Pranchetas juntas, entrega o envolverIa do controle e recupera o N no ciclo sem recuo", async () => {
  const itens = ["p-1", "p-2", "p-3", "p-4"].map((id) => ({ ...PEDIDO, id }));
  const hub = { pendentes: async (limite) => { hub.limite = limite; return itens; }, assumir: async () => true, responder: async () => {} };
  const controle = criarControle({ n: 2 });
  controle.n = 1; // um recuo de ciclo anterior
  let recuperou = 0;
  const recuperar = controle.recuperar;
  controle.recuperar = () => { recuperou++; recuperar(); };
  let ativos = 0, pico = 0;
  const envolvidas = [];
  const feitos = await processarCiclo({
    hub, log: () => {}, env: ENV, permissoes: carregarPermissoes(), controle,
    prancheta: async ({ envolverIa }) => {
      envolvidas.push(envolverIa);
      ativos++; pico = Math.max(pico, ativos);
      await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r));
      ativos--;
    },
  });
  assert.equal(feitos, 4);
  assert.equal(pico, 1, "o N reduzido vale no ciclo; só volta a subir depois");
  assert.ok(envolvidas.every((f) => f === controle.envolver));
  assert.equal(recuperou, 1);
  assert.equal(controle.n, 2);
  assert.ok(hub.limite >= 2);

  // ciclo seguinte, já com N=2
  ativos = 0; pico = 0;
  await processarCiclo({ hub, log: () => {}, env: ENV, permissoes: carregarPermissoes(), controle, prancheta: async () => { ativos++; pico = Math.max(pico, ativos); await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r)); ativos--; } });
  assert.equal(pico, 2);
});

test("processarCiclo: ciclo com recuo não recupera o N", async () => {
  const hub = { pendentes: async () => [PEDIDO], assumir: async () => true, responder: async () => {} };
  const controle = criarControle({ n: 3, esperar: async () => {} });
  await processarCiclo({ hub, log: () => {}, env: ENV, permissoes: carregarPermissoes(), controle, prancheta: async () => { await controle.recuar("429"); } });
  assert.equal(controle.n, 2);
});

test("motivo fechado: a fidelidade entra pelo nome, com a contagem, sem o trecho", () => {
  assert.equal(motivoFechadoDoDaemon(["fidelidade: “em uma quinzena” é alegação sem lastro no material", "fidelidade: x", "demo layout: y"]), "fidelidade: 2 motivos; demo layout: 1 motivo");
});

test("lerHtmlDoSite: só https e HTML; falha, tempo ou outro tipo devolvem null (TUDO IA: a estética do site atual vai à direção)", async () => {
  const { lerHtmlDoSite } = await import("../prancheta-site.mjs");
  const resolver = async () => ["93.184.216.34"];
  const html = async () => new Response("<style>h1{color:#123456}</style>", { headers: { "content-type": "text/html; charset=utf-8" } });
  assert.equal(await lerHtmlDoSite("https://lead.exemplo.test", html, { resolver }), "<style>h1{color:#123456}</style>");
  assert.equal(await lerHtmlDoSite("http://lead.exemplo.test", html, { resolver }), null);
  assert.equal(await lerHtmlDoSite("https://lead.exemplo.test", async () => new Response("{}", { headers: { "content-type": "application/json" } }), { resolver }), null);
  assert.equal(await lerHtmlDoSite("https://lead.exemplo.test", async () => { throw new Error("fora"); }, { resolver }), null);
  assert.equal(await lerHtmlDoSite("https://lead.exemplo.test", (_u, { signal }) => new Promise((_, rej) => signal.addEventListener("abort", () => rej(new Error("abort")))), { tetoMs: 20, resolver }), null);
});

test("lerHtmlDoSite (SSRF): recusa host interno, confere cada salto do redirecionamento e corta o corpo no teto", async () => {
  const { lerHtmlDoSite } = await import("../prancheta-site.mjs");
  const ips = { "lead.exemplo.test": ["93.184.216.34"], "interno.exemplo.test": ["10.0.0.5"], "meta.exemplo.test": ["169.254.169.254"], "v6.exemplo.test": ["::1"], "misto.exemplo.test": ["93.184.216.34", "192.168.0.10"] };
  const resolver = async (host) => ips[host] ?? [];
  const chamadas = [];
  const html = async (u, init) => { chamadas.push([u, init.redirect]); return new Response("<p>ok</p>", { headers: { "content-type": "text/html" } }); };
  for (const host of ["interno.exemplo.test", "meta.exemplo.test", "v6.exemplo.test", "misto.exemplo.test", "nada.exemplo.test"]) {
    assert.equal(await lerHtmlDoSite(`https://${host}/`, html, { resolver }), null, host);
  }
  for (const literal of ["https://127.0.0.1/", "https://[::1]/", "https://169.254.169.254/latest", "https://localhost/"]) {
    assert.equal(await lerHtmlDoSite(literal, html, { resolver }), null, literal);
  }
  assert.equal(chamadas.length, 0);
  // redirecionamento: manual, e o destino passa pela mesma conferência
  const para = (destino) => async (u, init) => { chamadas.push([u, init.redirect]); return u.includes("lead") ? new Response(null, { status: 302, headers: { location: destino } }) : new Response("<p>destino</p>", { headers: { "content-type": "text/html" } }); };
  assert.equal(await lerHtmlDoSite("https://lead.exemplo.test/", para("https://interno.exemplo.test/admin"), { resolver }), null);
  assert.equal(await lerHtmlDoSite("https://lead.exemplo.test/", para("http://outro.exemplo.test/"), { resolver }), null);
  ips["outro.exemplo.test"] = ["93.184.216.35"];
  assert.equal(await lerHtmlDoSite("https://lead.exemplo.test/", para("https://outro.exemplo.test/"), { resolver }), "<p>destino</p>");
  assert.ok(chamadas.every(([, r]) => r === "manual"));
  // laço de redirecionamento: para no teto de saltos
  assert.equal(await lerHtmlDoSite("https://lead.exemplo.test/", para("https://lead.exemplo.test/de-novo"), { resolver }), null);
  // corpo: lido em fluxo e cortado no teto, sem baixar o resto
  let puxados = 0;
  const grande = async () => new Response(new ReadableStream({ pull(c) { puxados += 1; if (puxados > 1000) { c.close(); return; } c.enqueue(new TextEncoder().encode("a".repeat(1000))); } }), { headers: { "content-type": "text/html" } });
  const lido = await lerHtmlDoSite("https://lead.exemplo.test/", grande, { resolver, tetoBytes: 5000 });
  assert.equal(lido.length, 5000);
  assert.ok(puxados < 20, `puxou ${puxados} pedaços`);
});
