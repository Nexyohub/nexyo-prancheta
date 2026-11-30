import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { argsDaRevisora, corpoDaRevisao, processarRevisora, criarLacoDaRevisora, rodarClaudeDaRevisora, MODELO_DA_REVISORA } from "../revisora-piloto.mjs";
import { ambienteDoClaude } from "../lib.mjs";

// A revisora do piloto no daemon do Mac, com o `claude -p` falso: nada aqui roda o Claude de verdade.
const SAIDA_OK = JSON.stringify({
  type: "result", is_error: false, result: '{"aprovado": true, "motivos": []}', total_cost_usd: 0.0213, duration_ms: 4100,
  usage: { input_tokens: 5000, cache_creation_input_tokens: 200, cache_read_input_tokens: 0, output_tokens: 90 },
});

test("args: Sonnet 5.5, JSON, sem ferramenta nem MCP; a instrução vai como system prompt", () => {
  const a = argsDaRevisora("instrução");
  assert.equal(a[a.indexOf("--model") + 1], "claude-sonnet-5-5");
  assert.equal(a[a.indexOf("--output-format") + 1], "json");
  assert.equal(a[a.indexOf("--tools") + 1], "");
  assert.ok(a.includes("--strict-mcp-config"));
  assert.equal(a[a.indexOf("--system-prompt") + 1], "instrução");
  assert.notEqual(MODELO_DA_REVISORA, "claude-opus-5-5"); // diferente da Helena
  assert.equal(a[a.indexOf("--setting-sources") + 1], ""); // sem settings nem hooks de usuário, projeto ou local
  assert.ok(!a.includes("--bare")); // --bare pula o Keychain, onde mora o login da assinatura
});

test("o claude roda numa pasta temporária vazia (sem CLAUDE.md nem .claude do projeto), apagada no fim", async () => {
  let visto;
  const spawnFn = (bin, args, opcoes) => {
    visto = { cwd: opcoes.cwd, vazia: readdirSync(opcoes.cwd).length === 0, env: opcoes.env };
    const f = new EventEmitter();
    f.stdout = new EventEmitter(); f.stderr = new EventEmitter();
    f.stdin = Object.assign(new EventEmitter(), { end: () => setImmediate(() => { f.stdout.emit("data", SAIDA_OK); f.emit("close", 0); }) });
    f.kill = () => {};
    return f;
  };
  const r = await rodarClaudeDaRevisora({ sistema: "s", pedido: "p", env: { PATH: "/bin", HOME: "/h", ANTHROPIC_API_KEY: "sk-falsa" }, spawnFn });
  assert.equal(r.codigo, 0);
  assert.ok(visto.cwd.startsWith(tmpdir()) || visto.cwd.includes("nexyo-revisora-"));
  assert.ok(visto.vazia);
  assert.equal(visto.env.ANTHROPIC_API_KEY, undefined);
  assert.ok(!existsSync(visto.cwd));
});

test("ambiente da assinatura: ANTHROPIC_API_KEY nunca chega ao claude", () => {
  const e = ambienteDoClaude({ PATH: "/bin", HOME: "/h", ANTHROPIC_API_KEY: "sk-falsa", HUB_AGENTE_TOKEN: "t" });
  assert.equal(e.ANTHROPIC_API_KEY, undefined);
  assert.equal(e.HUB_AGENTE_TOKEN, undefined);
});

test("saída boa: texto cru e consumo (tokens com cache e US$ do claude -p)", () => {
  assert.deepEqual(corpoDaRevisao({ codigo: 0, saida: SAIDA_OK, erro: "" }), {
    resultado: '{"aprovado": true, "motivos": []}', modelo: "claude-sonnet-5-5", tokensEntrada: 5200, tokensSaida: 90, custoUsd: 0.0213,
  });
});

test("limite da assinatura vira `esgotada`; outro erro vira `falhou`; o consumo vai junto quando existe", () => {
  const limite = JSON.stringify({ is_error: true, result: "Claude AI usage limit reached|1764000000", total_cost_usd: 0, usage: {} });
  assert.equal(corpoDaRevisao({ codigo: 1, saida: limite, erro: "" }).causa, "esgotada");
  assert.equal(corpoDaRevisao({ codigo: 1, saida: "", erro: "spawn claude ENOENT" }).causa, "falhou");
  assert.equal(corpoDaRevisao({ codigo: -1, saida: "", erro: "x" }).causa, "falhou");
});

test("processarRevisora: pega, roda e devolve; nada do pedido vai para o log", async () => {
  const devolvidos = [];
  const logs = [];
  const hub = {
    revisoes: async () => [{ id: "r1", sistema: "s", pedido: "<mensagem>\nOi, Lead Secreto\n</mensagem>" }],
    revisao: async (id, corpo) => { devolvidos.push({ id, corpo }); return { status: 200 }; },
  };
  let recebido;
  const rodar = async (p) => { recebido = p; return { codigo: 0, saida: SAIDA_OK, erro: "" }; };
  assert.equal(await processarRevisora({ hub, log: (m) => logs.push(m), env: {}, claudeBin: "claude", rodar }), 1);
  assert.equal(recebido.sistema, "s");
  assert.match(recebido.pedido, /Lead Secreto/);
  assert.equal(devolvidos[0].id, "r1");
  assert.equal(devolvidos[0].corpo.custoUsd, 0.0213);
  assert.ok(logs.every((l) => !l.includes("Lead Secreto")));
});

test("processarRevisora: claude que explode vira falha devolvida (o ciclo pode ir à reserva)", async () => {
  const devolvidos = [];
  const hub = { revisoes: async () => [{ id: "r2", sistema: "s", pedido: "p" }], revisao: async (id, corpo) => { devolvidos.push(corpo); return { status: 200 }; } };
  await processarRevisora({ hub, log: () => {}, env: {}, rodar: async () => { throw new Error("boom"); } });
  assert.equal(devolvidos[0].causa, "falhou");
});

test("laço: recua com o Hub fora e volta ao normal", async () => {
  let falhar = true;
  const hub = { revisoes: async () => { if (falhar) throw new Error("HTTP 501"); return []; }, revisao: async () => ({ status: 200 }) };
  const rodada = criarLacoDaRevisora({ hub, log: () => {}, env: {}, baseMs: 10, tetoMs: 1000 });
  assert.equal(await rodada(), 20);
  assert.equal(await rodada(), 40);
  falhar = false;
  assert.equal(await rodada(), 10);
});
