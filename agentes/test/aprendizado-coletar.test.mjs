import { test } from "node:test";
import assert from "node:assert/strict";
import { mascarar } from "../aprendizado/mascarar.mjs";
import { criarLeitor, coletar } from "../aprendizado/coletar.mjs";

const CHAVE = "CHAVE-SECRETA-XYZ";
const ORG = "org-1";
const inicio = new Date("2026-11-09T00:00:00Z");
const fim = new Date("2026-11-16T00:00:00Z");
const dentro = "2026-11-10T12:00:00Z";
const fora = "2026-10-01T12:00:00Z";

function falso(tabelas, { status = {} } = {}) {
  const urls = [];
  const fetchFn = async (url, init) => {
    urls.push(url);
    const u = new URL(url);
    const nome = u.pathname.split("/rest/v1/")[1];
    if (status[nome]) return { status: status[nome], json: async () => ({ code: "XX", message: "boom" }) };
    if (!(nome in tabelas)) return { status: 404, json: async () => ({ code: "PGRST205" }) };
    const [a, b] = (init.headers.range ?? "0-999").split("-").map(Number);
    if (a > 0 && a >= tabelas[nome].length) return { status: 416, json: async () => ({ code: "PGRST103" }) };
    const parte = tabelas[nome].slice(a, b + 1);
    return { status: parte.length === tabelas[nome].length ? 200 : 206, json: async () => parte };
  };
  return { urls, fetchFn, leitor: criarLeitor({ url: "http://sb.invalid", chave: CHAVE, fetchFn }) };
}

const base = () => ({
  crm_stages: [{ org_id: ORG, key: "novo", final: false }, { org_id: ORG, key: "ganho", final: true }, { org_id: ORG, key: "perdido", final: true }, { org_id: ORG, key: "reuniao", final: false }],
  crm_leads: [
    { id: "a", org_id: ORG, segmento: "dentista", origem: "maps", stage_key: "reuniao", contatado_em: dentro, created_at: dentro },
    { id: "b", org_id: ORG, segmento: "dentista", origem: "maps", stage_key: "contatado", contatado_em: dentro, created_at: dentro },
    { id: "c", org_id: ORG, segmento: "advogado", origem: "social", stage_key: "novo", contatado_em: null, created_at: dentro },
  ],
  crm_events: [
    { id: "1", org_id: ORG, lead_id: "a", tipo: "whatsapp", texto: "Oi, fale comigo no 11 98888-7777 ou a@b.com", created_at: dentro },
    { id: "2", org_id: ORG, lead_id: "b", tipo: "email", texto: "Olá", created_at: dentro },
    { id: "3", org_id: ORG, lead_id: "c", tipo: "whatsapp", texto: "antigo", created_at: fora },
  ],
  crm_respostas: [],
  mensagens: [],
  conversas: [],
  crm_propostas: [],
});

test("taxa por segmento e canal; evento fora da janela não conta", async () => {
  const { leitor } = falso(base());
  const c = await coletar({ leitor, org: ORG, inicio, fim });
  assert.equal(c.contatos.total, 2);
  assert.equal(c.contatos.responderam, 1);
  const dent = c.porSegmento.find((t) => t.chave === "dentista");
  assert.deepEqual(dent, { chave: "dentista", contatados: 2, responderam: 1, taxa: 0.5 });
  assert.equal(c.porSegmento.find((t) => t.chave === "advogado"), undefined);
  assert.equal(c.porCanal.find((t) => t.chave === "whatsapp").responderam, 1);
  assert.equal(c.porCanal.find((t) => t.chave === "email").contatados, 1);
  assert.equal(c.vazio, false);
  assert.equal(c.descobertas.find((d) => d.origem === "maps").leads, 2);
});

test("texto com telefone e e-mail sai mascarado; sem ids nem nome", async () => {
  const { leitor } = falso(base());
  const c = await coletar({ leitor, org: ORG, inicio, fim });
  const json = JSON.stringify(c);
  assert.ok(!/98888|a@b\.com/.test(json));
  assert.ok(c.abordagens.some((x) => x.texto.includes("[telefone]") && x.texto.includes("[e-mail]")));
  assert.ok(!json.includes('"id"'));
  const textos = [];
  JSON.stringify(c, (k, v) => (typeof v === "string" && textos.push(v), v));
  for (const x of textos) assert.ok(!/[0-9]{10,}/.test(x.replace(/[\s().+-]/g, "")), x);
});

test("mascarar", () => {
  assert.equal(mascarar("x@y.com"), "[e-mail]");
  assert.equal(mascarar("+55 (11) 98888-7777"), "[telefone]");
  assert.equal(mascarar("são 3 e 12 pessoas"), "são 3 e 12 pessoas");
  assert.equal(mascarar("a".repeat(700)).length, 600);
  assert.equal(mascarar("(48) 9 9999-1234"), "[telefone]");
  assert.equal(mascarar("ligue 48 9999-1234."), "ligue [telefone].");
  assert.equal(mascarar("x (total 12345678)"), "x (total [telefone])");
  assert.equal(mascarar("(11 98888-7777"), "([telefone]");
});

test("toda URL leva org_id=eq.", async () => {
  const f = falso(base());
  await coletar({ leitor: f.leitor, org: ORG, inicio, fim });
  assert.ok(f.urls.length >= 8);
  for (const u of f.urls) assert.ok(u.includes(`org_id=eq.${ORG}`), u);
});

test("tabela ausente (PGRST205) vira passagens []", async () => {
  const { leitor } = falso(base());
  const c = await coletar({ leitor, org: ORG, inicio, fim });
  assert.deepEqual(c.passagens, []);
  assert.deepEqual(c.notasAtivas, []);
});

test("passagens agrupa por motivo", async () => {
  const t = base();
  t.hub_auto_tarefas = [
    { org_id: ORG, estado: "humano", motivo: "preco", criado_em: dentro },
    { org_id: ORG, estado: "humano", motivo: "preco", criado_em: dentro },
    { org_id: ORG, estado: "feito", motivo: "x", criado_em: dentro },
  ];
  const { leitor } = falso(t);
  const c = await coletar({ leitor, org: ORG, inicio, fim });
  assert.deepEqual(c.passagens, [{ motivo: "preco", n: 2 }]);
});

test("HTTP 500 lança sem a chave", async () => {
  const { leitor } = falso({}, { status: { crm_leads: 500 } });
  await assert.rejects(leitor.ler("crm_leads", `org_id=eq.${ORG}`), (e) => {
    assert.match(e.message, /leitura crm_leads: HTTP 500/);
    assert.ok(!e.message.includes(CHAVE));
    return true;
  });
});

test("paginação de 2 páginas junta tudo", async () => {
  const linhas = Array.from({ length: 1500 }, (_, i) => ({ n: i }));
  const { leitor, urls } = falso({ t: linhas });
  const r = await leitor.ler("t", `org_id=eq.${ORG}`);
  assert.equal(r.length, 1500);
  assert.equal(urls.length, 2);
});

test("1000 linhas exatas: 416 na página seguinte é o fim", async () => {
  const { leitor } = falso({ t: Array.from({ length: 1000 }, (_, i) => ({ n: i })) });
  assert.equal((await leitor.ler("t", `org_id=eq.${ORG}`)).length, 1000);
});

test("passar do teto de páginas lança em vez de cortar", async () => {
  const cheia = Array.from({ length: 1000 }, () => ({}));
  const leitor = criarLeitor({ url: "http://sb.invalid", chave: CHAVE, fetchFn: async () => ({ status: 206, json: async () => cheia }) });
  await assert.rejects(leitor.ler("t", `org_id=eq.${ORG}`), /leitura t: limite de páginas/);
});

test("toda leitura paginada ordena por chave", async () => {
  const f = falso(base());
  await coletar({ leitor: f.leitor, org: ORG, inicio, fim });
  for (const u of f.urls) assert.match(u, /[?&]order=/, u);
});

test("config ativa sai íntegra, igual ao banco", async () => {
  const t = base();
  const conteudo = "fale em contato@x.com ou 11 98888-7777 " + "a".repeat(900);
  t.hub_config_versoes = [{ org_id: ORG, chave: "persona:helena", conteudo, ativa: true }];
  const { leitor } = falso(t);
  const c = await coletar({ leitor, org: ORG, inicio, fim });
  assert.deepEqual(c.configAtiva, [{ chave: "persona:helena", conteudo }]);
});

test("chaves de ordenação estáveis em crm_stages e hub_auto_tarefas", async () => {
  const f = falso(base());
  await coletar({ leitor: f.leitor, org: ORG, inicio, fim });
  assert.ok(f.urls.some((u) => u.includes("crm_stages?") && u.includes("order=key,id")));
  assert.ok(f.urls.some((u) => u.includes("hub_auto_tarefas?") && u.includes("order=criado_em,id")));
});

test("janela sem nada é vazia", async () => {
  const { leitor } = falso({});
  const c = await coletar({ leitor, org: ORG, inicio, fim });
  assert.equal(c.vazio, true);
  assert.equal(c.contatos.total, 0);
});

test("resposta por crm_respostas e por mensagem de entrada ligada pelo contato_id", async () => {
  const t = base();
  t.crm_respostas = [{ org_id: ORG, lead_id: "b", mensagem: "Está caro, ligue 11 97777-6666", classe: "preco", status: "novo", criado_em: dentro }];
  t.conversas = [{ id: "cv", org_id: ORG, contato_id: "a" }];
  t.mensagens = [{ org_id: ORG, conversa_id: "cv", direcao: "entrada", texto: "não tenho interesse", criado_em: dentro }];
  const { leitor } = falso(t);
  const c = await coletar({ leitor, org: ORG, inicio, fim });
  assert.equal(c.contatos.responderam, 2);
  assert.equal(c.objecoes.length, 2);
  assert.ok(c.objecoes.some((o) => o.classe === "preco" && o.texto.includes("[telefone]")));
});

test("lead que só respondeu na inbox conta como respondeu", async () => {
  const t = base();
  t.conversas = [{ id: "cv", org_id: ORG, contato_id: "b" }];
  t.mensagens = [{ org_id: ORG, conversa_id: "cv", direcao: "entrada", texto: "ok", criado_em: dentro }];
  const { leitor } = falso(t);
  const c = await coletar({ leitor, org: ORG, inicio, fim });
  assert.equal(c.contatos.responderam, 2);
  assert.equal(c.porSegmento.find((x) => x.chave === "dentista").responderam, 2);
});

test("etapas sem sinal de resposta não contam como resposta; respondeu e posteriores contam", async () => {
  const t = base();
  const parados = ["descoberto", "novo", "contatado", "backlog", "sem_retorno", "proximo", "perdido"];
  const avanco = ["respondeu", "proposta", "fechado"];
  t.crm_leads = [...parados, ...avanco].map((k, n) => ({ id: `l${n}`, org_id: ORG, segmento: "dentista", origem: "maps", stage_key: k, contatado_em: dentro, created_at: dentro }));
  t.crm_events = [];
  const { leitor } = falso(t);
  const c = await coletar({ leitor, org: ORG, inicio, fim });
  assert.equal(c.contatos.total, parados.length + avanco.length);
  assert.equal(c.contatos.responderam, avanco.length);
});

test("lead em sem_retorno só conta como resposta com sinal observado", async () => {
  const t = base();
  t.crm_leads[1].stage_key = "sem_retorno";
  const sem = await coletar({ leitor: falso(t).leitor, org: ORG, inicio, fim });
  assert.equal(sem.contatos.responderam, 1);
  t.crm_respostas = [{ org_id: ORG, lead_id: "b", mensagem: "não", classe: "sem_interesse", criado_em: dentro }];
  const com = await coletar({ leitor: falso(t).leitor, org: ORG, inicio, fim });
  assert.equal(com.contatos.responderam, 2);
});

test("acumulado traz só contatos, porSegmento e porCanal da janela longa; a recente não muda", async () => {
  const { leitor, urls } = falso(base());
  const acumulado = new Date("2026-09-15T00:00:00Z");
  const c = await coletar({ leitor, org: ORG, inicio, fim, acumulado });
  assert.equal(c.contatos.total, 2);
  assert.deepEqual(Object.keys(c.acumulado).sort(), ["contatos", "janela", "porCanal", "porSegmento"]);
  assert.deepEqual(c.acumulado.janela, { inicio: acumulado.toISOString(), fim: fim.toISOString() });
  assert.equal(c.acumulado.contatos.total, 3);
  assert.equal(c.acumulado.porSegmento.find((t) => t.chave === "advogado").contatados, 1);
  assert.ok(urls.filter((u) => u.includes("/crm_events?")).every((u) => u.includes(`created_at=gte.${acumulado.toISOString()}`)));
  const sem = await coletar({ leitor, org: ORG, inicio, fim });
  assert.equal(sem.acumulado, undefined);
});
