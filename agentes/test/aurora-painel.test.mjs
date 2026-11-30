// Painel da Aurora (23/11): modelo e esforço escolhidos chegam ao `claude`, o uso volta ao Hub e a voz é transcrita no Mac.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, chmodSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { processarCiclo, processarVoz, criarHub } from "../daemon.mjs";
import { carregarPermissoes, escolhaDoItem, lerResultado, montarArgs, MODELOS, ESFORCOS } from "../lib.mjs";

const conferir = async () => ({ ok: true });
const permissoes = carregarPermissoes();

function hubFalso(itens, { voz = [] } = {}) {
  const chamadas = [];
  const fetchFn = async (url, init) => {
    const caminho = new URL(url).pathname.split("/daemon/")[1];
    chamadas.push({ caminho, corpo: init.body ? JSON.parse(init.body) : null });
    const r = (status, j) => ({ status, json: async () => j });
    if (caminho === "pendentes") return r(200, { ok: true, itens });
    if (caminho === "transcricoes") return r(200, { ok: true, itens: voz });
    return r(200, { ok: true });
  };
  return { chamadas, hub: criarHub({ url: "http://hub.invalid", token: "TOK", daemon: "t", fetchFn }) };
}

test("as listas do daemon batem com lib/agentes/modelos.ts do dash", () => {
  const ts = readFileSync(new URL("../../nexyo-financeiro/lib/agentes/modelos.ts", import.meta.url), "utf8");
  const lista = (nome) => JSON.parse(ts.match(new RegExp(`export const ${nome} = (\\[[^\\]]*\\])`))[1]);
  assert.deepEqual(lista("MODELOS"), MODELOS);
  assert.deepEqual(lista("ESFORCOS"), ESFORCOS);
});

test("escolhaDoItem: ausente = papel decide; válida passa; fora da lista é recusada", () => {
  assert.deepEqual(escolhaDoItem({ contexto: null }), { ok: true, escolha: null });
  assert.deepEqual(escolhaDoItem({ contexto: { rota: "/crm" } }), { ok: true, escolha: null });
  assert.deepEqual(escolhaDoItem({ contexto: { modelo: "claude-opus-5-5", esforco: "high" } }), { ok: true, escolha: { modelo: "claude-opus-5-5", esforco: "high" } });
  assert.equal(escolhaDoItem({ contexto: { modelo: "claude-opus-5-5", esforco: "max" } }).ok, false);
  assert.equal(escolhaDoItem({ contexto: { modelo: "--dangerously-skip-permissions", esforco: "low" } }).ok, false);
});

test("montarArgs: a escolha troca o modelo e passa --effort; a saída é JSON", () => {
  const base = { papel: "aurora", permissoes, mcpConfig: "m.json", systemPrompt: "s.md" };
  const sem = montarArgs(base);
  assert.equal(sem[sem.indexOf("--model") + 1], "sonnet");
  assert.ok(!sem.includes("--effort"));
  assert.equal(sem[sem.indexOf("--output-format") + 1], "json");
  const com = montarArgs({ ...base, escolha: { modelo: "claude-haiku-5-5", esforco: "low" } });
  assert.equal(com[com.indexOf("--model") + 1], "claude-haiku-5-5");
  assert.equal(com[com.indexOf("--effort") + 1], "low");
});

test("lerResultado: texto, tokens (com cache), custo e tempo; texto puro vira resposta sem uso", () => {
  const saida = JSON.stringify({
    type: "result", is_error: false, result: " Feito. ", duration_ms: 12345, total_cost_usd: 0.0421,
    usage: { input_tokens: 100, cache_creation_input_tokens: 2000, cache_read_input_tokens: 10000, output_tokens: 350 },
    modelUsage: { "claude-haiku-5-5": { costUSD: 0.001 }, "claude-sonnet-5-5": { costUSD: 0.04 } },
  });
  assert.deepEqual(lerResultado(saida), { texto: "Feito.", erro: false, uso: { modelo: "claude-sonnet-5-5", esforco: null, tokensEntrada: 12100, tokensSaida: 350, custoUsd: 0.0421, duracaoMs: 12345 } });
  assert.equal(lerResultado(saida, { escolha: { modelo: "claude-opus-5-5", esforco: "high" } }).uso.modelo, "claude-opus-5-5");
  assert.deepEqual(lerResultado("só texto"), { texto: "só texto", erro: false, uso: null });
  assert.equal(lerResultado(JSON.stringify({ is_error: true, result: "limite" })).erro, true);
  assert.equal(lerResultado(JSON.stringify({ result: "x", modelUsage: { "outro-modelo": { costUSD: 1 } } })).uso, null);
});

test("laço: o claude recebe --model e --effort escolhidos, o uso vai ao Hub antes da resposta", async () => {
  const dir = mkdtempSync(join(tmpdir(), "t-"));
  const bin = join(dir, "claude-falso.mjs");
  writeFileSync(bin, `#!/usr/bin/env node
const a=process.argv; const v=(f)=>a[a.indexOf(f)+1];
process.stdin.resume(); process.stdin.on('end',()=>console.log(JSON.stringify({is_error:false,result:'ok '+v('--model')+' '+v('--effort'),duration_ms:900,total_cost_usd:0.002,usage:{input_tokens:10,output_tokens:5}})));`);
  chmodSync(bin, 0o755);
  const { hub, chamadas } = hubFalso([{ id: "a", org_id: "o1", papel: "aurora", pergunta: "oi", contexto: { modelo: "claude-opus-5-5", esforco: "high" } }]);
  await processarCiclo({ hub, log: () => {}, env: { PATH: process.env.PATH }, claudeBin: bin, permissoes, conferir });
  const nomes = chamadas.map((c) => c.caminho);
  assert.ok(nomes.indexOf("uso") < nomes.indexOf("responder"));
  assert.deepEqual(chamadas.find((c) => c.caminho === "uso").corpo, { id: "a", modelo: "claude-opus-5-5", esforco: "high", tokensEntrada: 10, tokensSaida: 5, custoUsd: 0.002, duracaoMs: 900 });
  assert.equal(chamadas.find((c) => c.caminho === "responder").corpo.resposta, "ok claude-opus-5-5 high");
});

test("laço: escolha adulterada não roda o claude e responde o motivo", async () => {
  const { hub, chamadas } = hubFalso([{ id: "a", org_id: "o1", papel: "aurora", pergunta: "oi", contexto: { modelo: "gpt", esforco: "low" } }]);
  await processarCiclo({ hub, log: () => {}, env: {}, claudeBin: "/nao/existe", permissoes, conferir });
  assert.match(chamadas.find((c) => c.caminho === "responder").corpo.resposta, /modelo ou o esforço/);
  assert.ok(!chamadas.some((c) => c.caminho === "uso"));
});

test("voz: o áudio vira arquivo temporário, o texto volta ao Hub e o arquivo some; falha vira erro", async () => {
  const audio = Buffer.from("áudio de mentira").toString("base64");
  const { hub, chamadas } = hubFalso([], { voz: [{ id: "v1", mime: "audio/webm;codecs=opus", audio }] });
  let visto = null;
  const feitos = await processarVoz({ hub, log: () => {}, env: {}, whisper: async ({ arquivo }) => {
    visto = arquivo;
    assert.equal(readFileSync(arquivo, "utf8"), "áudio de mentira");
    return { codigo: 0, saida: " Leva a Clínica Ipê para Proposta. \n", erro: "", estourou: false };
  } });
  assert.equal(feitos, 1);
  assert.ok(visto.endsWith(".webm"));
  assert.ok(!existsSync(visto), "o áudio não fica no disco");
  assert.deepEqual(chamadas.find((c) => c.caminho === "transcrito").corpo, { id: "v1", texto: "Leva a Clínica Ipê para Proposta." });

  const falha = hubFalso([], { voz: [{ id: "v2", mime: "audio/mp4", audio }] });
  await processarVoz({ hub: falha.hub, log: () => {}, env: {}, whisper: async () => ({ codigo: 1, saida: "", erro: "x", estourou: true }) });
  assert.deepEqual(falha.chamadas.find((c) => c.caminho === "transcrito").corpo, { id: "v2", erro: "tempo esgotado" });
});

test("voz com recuo: falha dobra a espera até o teto e loga uma vez; o primeiro sucesso volta a 3 s e loga a volta", async () => {
  const { criarLacoDaVoz } = await import("../daemon.mjs");
  let falhar = true;
  const hub = { transcricoes: async () => { if (falhar) throw new Error("HTTP 503"); return []; }, transcrito: async () => ({}) };
  const linhas = [];
  const rodada = criarLacoDaVoz({ hub, log: (m) => linhas.push(m), env: {}, baseMs: 3000, tetoMs: 300_000 });
  const esperas = [];
  for (let i = 0; i < 10; i++) esperas.push(await rodada());
  assert.deepEqual(esperas, [6000, 12000, 24000, 48000, 96000, 192000, 300000, 300000, 300000, 300000]);
  assert.equal(linhas.length, 1);
  assert.match(linhas[0], /voz falhou, recuando até 5 min: HTTP 503/);
  falhar = false;
  assert.equal(await rodada(), 3000);
  assert.equal(await rodada(), 3000);
  assert.equal(linhas.length, 2);
  assert.match(linhas[1], /voltou depois de 10 falha/);
});
