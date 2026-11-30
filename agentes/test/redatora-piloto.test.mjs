import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { corpoDaRedacao, criarLacoDaRedatora, processarRedatora, MODELO_DA_HELENA } from "../redatora-piloto.mjs";
import { MODELO_DA_REVISORA, rodarClaudeDaRevisora } from "../revisora-piloto.mjs";

// A Helena no daemon do Mac, com o `claude -p` falso: nada aqui roda o Claude de verdade.
const SAIDA_OK = JSON.stringify({
  type: "result", is_error: false, result: "<mensagem>Oi, aqui é a Helena.</mensagem>", total_cost_usd: 0.05, duration_ms: 4100,
  usage: { input_tokens: 3000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 200 },
});

test("a Helena roda no Opus 5.5, diferente da revisora que julga o mesmo texto", async () => {
  assert.equal(MODELO_DA_HELENA, "claude-opus-5-5");
  assert.notEqual(MODELO_DA_HELENA, MODELO_DA_REVISORA);
  let args;
  const spawnFn = (_bin, a) => {
    args = a;
    const f = new EventEmitter();
    f.stdout = new EventEmitter(); f.stderr = new EventEmitter();
    f.stdin = Object.assign(new EventEmitter(), { end: () => setImmediate(() => { f.stdout.emit("data", SAIDA_OK); f.emit("close", 0); }) });
    f.kill = () => {};
    return f;
  };
  await rodarClaudeDaRevisora({ sistema: "s", pedido: "p", env: { PATH: "/bin", HOME: "/h" }, spawnFn, modelo: MODELO_DA_HELENA });
  assert.equal(args[args.indexOf("--model") + 1], "claude-opus-5-5");
  assert.equal(args[args.indexOf("--tools") + 1], "");
});

test("corpo: texto cru com consumo; limite da assinatura vira esgotada; resto vira falhou", () => {
  const ok = corpoDaRedacao({ codigo: 0, saida: SAIDA_OK, erro: "" });
  assert.equal(ok.resultado, "<mensagem>Oi, aqui é a Helena.</mensagem>");
  assert.equal(ok.modelo, "claude-opus-5-5");
  assert.equal(corpoDaRedacao({ codigo: 1, saida: "", erro: "Claude AI usage limit reached" }).causa, "esgotada");
  assert.equal(corpoDaRedacao({ codigo: 1, saida: "", erro: "boom" }).causa, "falhou");
  assert.equal(corpoDaRedacao({ codigo: -1, saida: "", erro: "spawn" }).causa, "falhou");
  const vazio = JSON.stringify({ type: "result", is_error: false, result: "   " });
  assert.equal(corpoDaRedacao({ codigo: 0, saida: vazio, erro: "" }).causa, "falhou");
});

test("rodada: pega, roda com o modelo da Helena e devolve; o pedido não vai para o log", async () => {
  const devolvidos = [], logs = [];
  const hub = { redacoes: async () => [{ id: "a", sistema: "s", pedido: "dados do lead 9999" }], redacao: async (id, c) => { devolvidos.push({ id, c }); return { status: 200 }; } };
  const rodar = async (o) => { assert.equal(o.modelo, MODELO_DA_HELENA); return { codigo: 0, saida: SAIDA_OK, erro: "" }; };
  assert.equal(await processarRedatora({ hub, log: (l) => logs.push(l), env: {}, rodar }), 1);
  assert.equal(devolvidos[0].c.resultado, "<mensagem>Oi, aqui é a Helena.</mensagem>");
  assert.ok(!logs.join("\n").includes("9999"));
});

test("erro no claude vira falhou devolvido; Hub fora recua até 5 min", async () => {
  const devolvidos = [];
  const hub = { redacoes: async () => [{ id: "a", sistema: "s", pedido: "p" }], redacao: async (id, c) => { devolvidos.push(c); return { status: 200 }; } };
  await processarRedatora({ hub, log: () => {}, env: {}, rodar: async () => { throw new Error("x"); } });
  assert.equal(devolvidos[0].causa, "falhou");
  const laco = criarLacoDaRedatora({ hub: { redacoes: async () => { throw new Error("fora"); } }, log: () => {}, env: {}, baseMs: 15_000, tetoMs: 300_000 });
  const esperas = [];
  for (let i = 0; i < 6; i++) esperas.push(await laco());
  assert.deepEqual(esperas, [30_000, 60_000, 120_000, 240_000, 300_000, 300_000]);
});
