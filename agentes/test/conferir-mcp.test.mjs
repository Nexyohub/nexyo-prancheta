import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, chmodSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { conferirMcp } from "../conferir-mcp.mjs";
import { montarMcpConfig, carregarPermissoes } from "../lib.mjs";
import { processarCiclo, criarHub } from "../daemon.mjs";

const FIXTURE = fileURLToPath(new URL("../../ferramentas/hub-mcp/test/fixture.json", import.meta.url));
const permissoes = carregarPermissoes();
const item = (papel = "geral") => ({ id: "p1", org_id: "org-a", papel, lead_id: null, pergunta: "Quantos leads em Novo?", contexto: null });
const envFixture = { PATH: process.env.PATH, HOME: process.env.HOME, HUB_MCP_BANCO: "fixture", HUB_MCP_FIXTURE: FIXTURE };

test("conferirMcp: servidor de verdade (fixture) sobe e lista todas as ferramentas do papel", async () => {
  for (const papel of Object.keys(permissoes.papeis)) {
    const r = await conferirMcp({ config: montarMcpConfig({ item: item(papel), env: envFixture }), esperadas: permissoes.papeis[papel].ferramentas });
    assert.deepEqual(r, { ok: true }, papel);
  }
});

// O defeito de 21/11 (pedido de2587ce): modo supabase sem SUPABASE_*, o MCP morre ao subir e o `claude -p` responde
// "não tenho acesso às ferramentas". A conferência tem que pegar exatamente isto antes de o Claude rodar.
test("conferirMcp: MCP que morre ao subir (supabase sem credencial) é recusado com o motivo", async () => {
  const r = await conferirMcp({ config: montarMcpConfig({ item: item(), env: { PATH: process.env.PATH } }), esperadas: permissoes.papeis.geral.ferramentas });
  assert.equal(r.ok, false);
  assert.match(r.erro, /SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY|exige SUPABASE/);
});

test("conferirMcp: servidor que sobe sem uma ferramenta esperada é recusado e diz qual falta", async () => {
  const r = await conferirMcp({ config: montarMcpConfig({ item: item(), env: envFixture }), esperadas: [...permissoes.papeis.geral.ferramentas, "ferramenta_que_nao_existe"] });
  assert.equal(r.ok, false);
  assert.deepEqual(r.faltando, ["ferramenta_que_nao_existe"]);
});

test("conferirMcp: servidor mudo estoura o tempo e é recusado, sem pendurar o daemon", async () => {
  const dir = mkdtempSync(join(tmpdir(), "t-"));
  const mudo = join(dir, "mudo.mjs");
  writeFileSync(mudo, "setInterval(() => {}, 1000);");
  const config = { mcpServers: { x: { command: process.execPath, args: [mudo], env: {} } } };
  const inicio = Date.now();
  const r = await conferirMcp({ config, esperadas: ["a"], timeoutMs: 300 });
  assert.equal(r.ok, false);
  assert.match(r.erro, /tempo/);
  assert.ok(Date.now() - inicio < 3000);
});

test("laço: MCP sem ferramentas não roda o claude e responde ao Hub que as ferramentas não subiram", async () => {
  const dir = mkdtempSync(join(tmpdir(), "t-"));
  const marca = join(dir, "rodou");
  const bin = join(dir, "claude.cjs");
  writeFileSync(bin, `#!/usr/bin/env node\nrequire("node:fs").writeFileSync(${JSON.stringify(marca)}, "1"); console.log("respondi sem ferramentas");`);
  chmodSync(bin, 0o755);
  const chamadas = [];
  const fetchFn = async (url, init) => {
    const caminho = new URL(url).pathname.split("/daemon/")[1];
    chamadas.push({ caminho, corpo: init.body ? JSON.parse(init.body) : null });
    return { status: 200, json: async () => (caminho === "pendentes" ? { ok: true, itens: [item()] } : { ok: true }) };
  };
  const hub = criarHub({ url: "http://hub.invalid", token: "TOK", daemon: "t", fetchFn });
  const linhas = [];
  await processarCiclo({ hub, log: (l) => linhas.push(l), env: { PATH: process.env.PATH }, claudeBin: bin, permissoes, esperaConferirMs: 0 });
  const resp = chamadas.find((c) => c.caminho === "responder");
  assert.match(resp.corpo.resposta, /ferramentas do CRM não subiram/);
  assert.equal(existsSync(marca), false, "o claude não pode rodar sem as ferramentas");
  assert.ok(linhas.some((l) => /mcp/i.test(l) && /SUPABASE/.test(l)), "o log diz por que o MCP não subiu");
});

test("laço: falha passageira da conferência tenta de novo uma vez; na segunda, o claude roda", async () => {
  const dir = mkdtempSync(join(tmpdir(), "t-"));
  const bin = join(dir, "claude.cjs");
  writeFileSync(bin, `#!/usr/bin/env node\nconsole.log("respondi com ferramentas");`);
  chmodSync(bin, 0o755);
  let tentativas = 0;
  const conferir = async () => (++tentativas === 1 ? { ok: false, erro: "MCP não respondeu no tempo" } : { ok: true });
  const chamadas = [];
  const fetchFn = async (url, init) => {
    const caminho = new URL(url).pathname.split("/daemon/")[1];
    chamadas.push({ caminho, corpo: init.body ? JSON.parse(init.body) : null });
    return { status: 200, json: async () => (caminho === "pendentes" ? { ok: true, itens: [item()] } : { ok: true }) };
  };
  const hub = criarHub({ url: "http://hub.invalid", token: "TOK", daemon: "t", fetchFn });
  await processarCiclo({ hub, log: () => {}, env: { PATH: process.env.PATH }, claudeBin: bin, permissoes, conferir, esperaConferirMs: 0 });
  assert.equal(tentativas, 2);
  assert.equal(chamadas.find((c) => c.caminho === "responder").corpo.resposta, "respondi com ferramentas");
});

test("laço: falha que se repete na nova tentativa devolve 'as ferramentas não subiram' (2 tentativas, não mais)", async () => {
  let tentativas = 0;
  const conferir = async () => { tentativas++; return { ok: false, erro: "MCP saiu (código 1): sem SUPABASE" }; };
  const chamadas = [];
  const fetchFn = async (url, init) => {
    const caminho = new URL(url).pathname.split("/daemon/")[1];
    chamadas.push({ caminho, corpo: init.body ? JSON.parse(init.body) : null });
    return { status: 200, json: async () => (caminho === "pendentes" ? { ok: true, itens: [item()] } : { ok: true }) };
  };
  const hub = criarHub({ url: "http://hub.invalid", token: "TOK", daemon: "t", fetchFn });
  await processarCiclo({ hub, log: () => {}, env: {}, claudeBin: "/nao/existe", permissoes, conferir, esperaConferirMs: 0 });
  assert.equal(tentativas, 2);
  assert.match(chamadas.find((c) => c.caminho === "responder").corpo.resposta, /ferramentas do CRM não subiram/);
});
