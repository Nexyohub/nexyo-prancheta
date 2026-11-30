import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, chmodSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { processarCiclo, criarHub, criarLog, TETO_PEDIDO_MS, TETO_ORFAO_MIN } from "../daemon.mjs";
import { carregarPermissoes } from "../lib.mjs";

// O laço confere o MCP antes de rodar o claude (conferir-mcp.test.mjs); aqui o foco é o laço, então a conferência passa.
const conferir = async () => ({ ok: true });

function hubFalso(itens, { recusaAssumir = [] } = {}) {
  const chamadas = [];
  const fetchFn = async (url, init) => {
    const caminho = new URL(url).pathname.split("/daemon/")[1];
    const corpo = init.body ? JSON.parse(init.body) : null;
    chamadas.push({ caminho, corpo, auth: init.headers.authorization });
    const r = (status, j) => ({ status, json: async () => j });
    if (caminho === "pendentes") return r(200, { ok: true, itens });
    if (caminho === "assumir") return recusaAssumir.includes(corpo.id) ? r(409, { ok: false }) : r(200, { ok: true });
    return r(200, { ok: true });
  };
  return { chamadas, hub: criarHub({ url: "http://hub.invalid", token: "TOK", daemon: "t", fetchFn }) };
}

function claudeFalso(dir, corpo) {
  const f = join(dir, "claude-falso.mjs");
  writeFileSync(f, `#!/usr/bin/env node\n${corpo}`);
  chmodSync(f, 0o755);
  return f;
}

test("laço: assume, roda o claude com o prompt por stdin e responde; pedido já tomado é pulado", async () => {
  const dir = mkdtempSync(join(tmpdir(), "t-"));
  const bin = claudeFalso(dir, `let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{console.log('eco:'+s.includes('Quanto custa')+':'+process.argv.includes('--strict-mcp-config'))})`);
  const itens = [
    { id: "a", org_id: "o1", papel: "geral", lead_id: null, pergunta: "Quanto custa", contexto: null },
    { id: "b", org_id: "o1", papel: "geral", lead_id: null, pergunta: "x", contexto: null },
  ];
  const { hub, chamadas } = hubFalso(itens, { recusaAssumir: ["b"] });
  const logArq = join(dir, "log.txt");
  const feitos = await processarCiclo({ hub, log: criarLog(logArq, "TOK"), env: { PATH: process.env.PATH }, claudeBin: bin, permissoes: carregarPermissoes(), conferir });
  assert.equal(feitos, 1);
  const resp = chamadas.filter((c) => c.caminho === "responder");
  assert.equal(resp.length, 1);
  assert.equal(resp[0].corpo.id, "a");
  assert.equal(resp[0].corpo.resposta, "eco:true:true");
  assert.ok(chamadas.every((c) => c.auth === "Bearer TOK"));
  assert.ok(!readFileSync(logArq, "utf8").includes("Quanto custa"), "log não guarda o texto do pedido");
});

test("laço: claude que falha devolve resposta de erro ao Hub (a UI não fica girando)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "t-"));
  const bin = claudeFalso(dir, `console.error('limite da conta');process.exit(3)`);
  const { hub, chamadas } = hubFalso([{ id: "a", org_id: "o1", papel: "geral", pergunta: "oi", contexto: null }]);
  await processarCiclo({ hub, log: () => {}, env: { PATH: process.env.PATH }, claudeBin: bin, permissoes: carregarPermissoes(), conferir });
  const resp = chamadas.find((c) => c.caminho === "responder");
  assert.match(resp.corpo.resposta, /Não consegui concluir/);
});

test("laço: papel desconhecido é respondido como erro, sem rodar o claude", async () => {
  const { hub, chamadas } = hubFalso([{ id: "a", org_id: "o1", papel: "root", pergunta: "oi", contexto: null }]);
  await processarCiclo({ hub, log: () => {}, env: {}, claudeBin: "/nao/existe", permissoes: carregarPermissoes() });
  assert.match(chamadas.find((c) => c.caminho === "responder").corpo.resposta, /papel inválido/);
});

test("responder confirma o status: 503, 503, 200 tenta de novo e termina", async () => {
  const status = [503, 503, 200];
  const chamadas = [];
  const fetchFn = async (url) => { chamadas.push(url); return { status: status.shift(), json: async () => ({}) }; };
  const hub = criarHub({ url: "http://hub.invalid", token: "TOK", daemon: "t", fetchFn, esperaMs: 0 });
  const r = await hub.responder("a", "oi");
  assert.equal(r.status, 200);
  assert.equal(chamadas.length, 3);
});

test("responder: 409 termina sem repetir; erro de rede repete; esgotado loga sem token e não gira", async () => {
  let n = 0;
  const hub409 = criarHub({ url: "http://h.invalid", token: "TOK", daemon: "t", esperaMs: 0, fetchFn: async () => { n++; return { status: 409, json: async () => ({}) }; } });
  assert.equal((await hub409.responder("a", "x")).status, 409);
  assert.equal(n, 1);
  n = 0;
  const linhas = [];
  const hubRede = criarHub({ url: "http://h.invalid", token: "TOK", daemon: "t", esperaMs: 0, log: (m) => linhas.push(m), fetchFn: async () => { n++; throw new Error("rede caiu TOK"); } });
  const r = await hubRede.responder("a", "x");
  assert.equal(r.status, 0);
  assert.equal(n, 4, "4 tentativas no total, sem laço infinito");
  assert.ok(linhas.length >= 1);
  assert.ok(linhas.every((l) => !l.includes("TOK")), "log sem token");
});

test("teto do órfão vem do timeout do daemon e bate com a constante do dash", () => {
  assert.equal(TETO_PEDIDO_MS, 600_000);
  assert.ok(TETO_ORFAO_MIN * 60_000 > TETO_PEDIDO_MS, "margem sobre o timeout do claude -p");
  const fila = readFileSync(join(import.meta.dirname, "../../nexyo-financeiro/lib/agentes/fila-nucleo.ts"), "utf8");
  assert.match(fila, new RegExp(`MINUTOS_PEDIDO_ORFAO = ${TETO_ORFAO_MIN}\\b`));
});
