import { test } from "node:test";
import assert from "node:assert/strict";
import { criarControle, ehLimite, paraleloDoEnv, rodarEmParalelo } from "../paralelo.mjs";

// N Pranchetas em paralelo (PRANCHETA_PARALELO, padrão 1), com recuo quando a assinatura bate no limite: o N cai, o
// daemon espera e tenta de novo, e o recuo fica no log. Tudo com IA falsa e espera falsa (sem relógio de verdade).

const semEspera = () => {
  const esperas = [];
  return { esperas, esperar: async (ms) => { esperas.push(ms); } };
};

test("PRANCHETA_PARALELO: padrão 1; valor inválido cai em 1; teto 4", () => {
  assert.equal(paraleloDoEnv({}), 1);
  assert.equal(paraleloDoEnv({ PRANCHETA_PARALELO: "3" }), 3);
  assert.equal(paraleloDoEnv({ PRANCHETA_PARALELO: "0" }), 1);
  assert.equal(paraleloDoEnv({ PRANCHETA_PARALELO: "abc" }), 1);
  assert.equal(paraleloDoEnv({ PRANCHETA_PARALELO: "9" }), 4);
});

test("ehLimite: 429, rate limit e usage limit; erro comum não", () => {
  for (const m of ["HTTP 429 Too Many Requests", "rate limit exceeded", "Rate_limit_error", "Claude AI usage limit reached|1764000000", "a IA respondeu com erro: usage limit"]) assert.equal(ehLimite(new Error(m)), true, m);
  for (const m of ["resposta sem texto", "timeout", "ENOENT"]) assert.equal(ehLimite(new Error(m)), false, m);
});

test("o pool respeita N: nunca passa de N tarefas ao mesmo tempo e roda todas", async () => {
  for (const n of [1, 2, 3]) {
    const controle = criarControle({ n });
    let ativos = 0, pico = 0;
    const feitos = [];
    await rodarEmParalelo([1, 2, 3, 4, 5, 6, 7], controle, async (x) => {
      ativos += 1; pico = Math.max(pico, ativos);
      await new Promise((r) => setImmediate(r));
      await new Promise((r) => setImmediate(r));
      ativos -= 1; feitos.push(x);
    });
    assert.equal(pico, n, `N=${n}`);
    assert.deepEqual(feitos.sort(), [1, 2, 3, 4, 5, 6, 7]);
  }
});

test("limite da assinatura: a IA envolvida recua (N cai, espera, loga) e tenta de novo; o pool passa a respeitar o N novo", async () => {
  const { esperas, esperar } = semEspera();
  const logs = [];
  const controle = criarControle({ n: 3, log: (m) => logs.push(m), esperar, esperaBaseMs: 1000 });
  let chamadas = 0;
  const iaFalsa = async () => { chamadas += 1; if (chamadas <= 2) throw new Error("Claude AI usage limit reached"); return "ok"; };
  const ia = controle.envolver(iaFalsa);
  assert.equal(await ia("p"), "ok");
  assert.equal(chamadas, 3);
  assert.equal(controle.n, 1);
  assert.deepEqual(esperas, [1000, 2000]);
  assert.equal(logs.length, 2);
  assert.match(logs[0], /limite da assinatura.*paralelo 3 → 2.*espera 1 s/);

  let ativos = 0, pico = 0;
  await rodarEmParalelo([1, 2, 3, 4], controle, async () => { ativos += 1; pico = Math.max(pico, ativos); await new Promise((r) => setImmediate(r)); ativos -= 1; });
  assert.equal(pico, 1);
});

test("recuo no meio do pool: tarefas novas só começam quando os ativos cabem no N reduzido", async () => {
  const { esperar } = semEspera();
  const controle = criarControle({ n: 3, esperar, esperaBaseMs: 1 });
  let ativos = 0;
  const picosDepois = [];
  let recuou = false;
  await rodarEmParalelo([1, 2, 3, 4, 5, 6, 7, 8], controle, async (x) => {
    ativos += 1;
    if (recuou) picosDepois.push(ativos);
    if (x === 1) { await controle.recuar("teste"); await controle.recuar("teste"); recuou = true; }
    await new Promise((r) => setImmediate(r));
    ativos -= 1;
  });
  // as tarefas que começaram depois do recuo (N=1) rodaram sozinhas, depois que as antigas terminaram
  assert.ok(picosDepois.slice(-3).every((a) => a === 1), JSON.stringify(picosDepois));
});

test("erro que não é limite não recua nem repete; limite que persiste desiste depois das tentativas", async () => {
  const { esperas, esperar } = semEspera();
  const controle = criarControle({ n: 2, esperar, esperaBaseMs: 1, tentativas: 3 });
  await assert.rejects(controle.envolver(async () => { throw new Error("timeout"); })("p"), /timeout/);
  assert.equal(controle.n, 2);
  assert.equal(esperas.length, 0);
  let n = 0;
  await assert.rejects(controle.envolver(async () => { n += 1; throw new Error("429"); })("p"), /429/);
  assert.equal(n, 3);
  assert.equal(controle.n, 1);
});

test("recuperar devolve o N aos poucos, até o configurado", () => {
  const controle = criarControle({ n: 3 });
  controle.n = 1;
  controle.recuperar();
  assert.equal(controle.n, 2);
  controle.recuperar(); controle.recuperar();
  assert.equal(controle.n, 3);
});

test("medir-paralelo (com IA falsa, sem cota): conta ok, limites e outros erros por N", async () => {
  const { medirUmN } = await import("../medir-paralelo.mjs");
  let i = 0;
  const r = await medirUmN({ n: 2, k: 4, chamar: async () => { i += 1; if (i === 2) throw new Error("usage limit"); if (i === 3) throw new Error("timeout"); return "ok"; } });
  assert.deepEqual({ n: r.n, k: r.k, ok: r.ok, limites: r.limites, outrosErros: r.outrosErros }, { n: 2, k: 4, ok: 2, limites: 1, outrosErros: 1 });
});
