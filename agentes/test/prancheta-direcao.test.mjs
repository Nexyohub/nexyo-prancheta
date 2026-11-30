import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extrairJson, montarPedido, validarEntrada } from "../prancheta-direcao.mjs";

const L = JSON.parse(readFileSync(new URL("../../nexyo-financeiro/lib/pacotes/direcao-limites.json", import.meta.url), "utf8"));
const boa = { ordem: ["sobre", "depoimentos", "servicos", "cidade"], servicos: "Serviços", sobre: "Sobre", tom: "pinho", plataforma: "agendamento", motivo: "ok" };

test("prancheta: entrada dentro dos limites passa; qualquer campo fora reprova", () => {
  assert.equal(validarEntrada(boa, L), null);
  for (const ruim of [{ ...boa, ordem: ["hero", "sobre", "servicos", "cidade"] }, { ...boa, servicos: "Texto livre" }, { ...boa, tom: "rosa" }, { ...boa, plataforma: "x" }, { ...boa, motivo: "y".repeat(L.motivoMax + 1) }]) {
    assert.notEqual(validarEntrada(ruim, L), null, JSON.stringify(ruim));
  }
});

test("prancheta: lê o bloco ```json da resposta, com ou sem texto em volta", () => {
  assert.deepEqual(extrairJson('antes\n```json\n{"nichos":{}}\n```\ndepois'), { nichos: {} });
  assert.deepEqual(extrairJson('{"nichos":{"a":1}}'), { nichos: { a: 1 } });
  assert.throws(() => extrairJson("sem json"));
});

test("prancheta: o pedido não leva lead nem dado de cliente, e lista os limites", () => {
  const p = montarPedido(L);
  assert.match(p, /sem lead, sem dado de cliente/);
  for (const n of L.nichos) assert.ok(p.includes(`"${n}"`), n);
  assert.doesNotMatch(p, /@|\(\d{2}\)\s?\d{4,5}-\d{4}/);
});

test("prancheta: estilo dentro dos limites passa; alavanca ou valor fora, ou 2 cores, reprova", () => {
  const estilo = { ritmo: "alternado", acento: "pinho", heroi: "tipografico", densidade: "arejada", entrada: "secoes", prova: "numeros" };
  assert.equal(validarEntrada({ ...boa, estilo }, L), null);
  assert.equal(validarEntrada({ ...boa, tom: "petroleo", estilo: { ...estilo, acento: "laranja" } }, L), null);
  for (const ruim of [
    { ...boa, estilo: "escuro" },
    { ...boa, estilo: { ...estilo, heroi: "video" } },
    { ...boa, estilo: { ...estilo, fonte: "Comic Sans" } },
    { ...boa, estilo: { ...estilo, acento: "laranja" } },
    { ...boa, cor: "#ff0000" },
  ]) assert.notEqual(validarEntrada(ruim, L), null, JSON.stringify(ruim));
  assert.match(montarPedido(L), /"heroi"/);
});
