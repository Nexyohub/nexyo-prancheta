import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resumoDoSite, caberNoLimite } from "../producao-sites/referencias/juntar-acervo.mjs";

const man = { dominio: "ex.com", estado: "ok", erro: null, bytes: 100, arquivos: [{}, {}] };
const fichaCom = (n) => ({
  estrutura: Array.from({ length: n }, (_, i) => ({ nivel: "h2", texto: `t${i}` })),
  cores: Array.from({ length: 16 }, (_, i) => ({ v: `#00000${i}`, q: 1 })),
  fontes: Array.from({ length: 10 }, (_, i) => ({ v: `f${i}`, q: 1 })),
  quebras: Array.from({ length: 9 }, (_, i) => ({ v: `${i}px`, q: 1 })),
  libs: ["gsap"],
  movimento: { keyframes: Array.from({ length: 8 }, (_, i) => ({ v: `k${i}`, q: 1 })), elementosQueAparecem: 4 },
});

test("recorta estrutura, cores, fontes, quebras e movimento", () => {
  const r = resumoDoSite({ manifesto: man, ficha: fichaCom(30), leitura: null, temPrint: true });
  assert.equal(r.ficha.estrutura.length, 20);
  assert.equal(r.ficha.cores.length, 10);
  assert.equal(r.ficha.fontes.length, 6);
  assert.equal(r.quebras.length, 6);
  assert.equal(r.ficha.movimento.keyframes.length, 3);
  assert.equal(r.ficha.movimento.elementosQueAparecem, 4);
  assert.deepEqual(r.libs, ["gsap"]);
  assert.equal(r.arquivos, 2);
  assert.equal(r.temPrint, true);
});

test("sem leitura devolve leitura null", () => {
  assert.equal(resumoDoSite({ manifesto: man, ficha: fichaCom(3), leitura: null, temPrint: false }).leitura, null);
});

test("manifesto com erro devolve ficha null e o erro", () => {
  const r = resumoDoSite({ manifesto: { dominio: "x.com", estado: "erro", erro: "robots", bytes: 0, arquivos: [] }, ficha: null, leitura: null, temPrint: false });
  assert.equal(r.ficha, null);
  assert.equal(r.erro, "robots");
  assert.equal(r.estado, "erro");
});

test("a pasta aponta para o acervo no SSD", () => {
  const r = resumoDoSite({ manifesto: man, ficha: null, leitura: null, temPrint: false });
  assert.equal(r.pasta, "/Volumes/PortableSSD/prancheta-acervo/sites/ex.com");
});

test("acima do limite corta a estrutura e depois as seções da leitura", () => {
  const mk = () => Array.from({ length: 20 }, () => resumoDoSite({ manifesto: man, ficha: fichaCom(20), leitura: { dominio: "ex.com", secoes: [{ nome: "x".repeat(200), funcao: "y" }] }, temPrint: false }));
  const cheio = JSON.stringify(mk()).length;
  const a = JSON.parse(caberNoLimite(mk(), cheio - 1));
  assert.equal(a[0].ficha.estrutura.length, 8);
  assert.ok(a[0].leitura.secoes);
  const b = JSON.parse(caberNoLimite(mk(), 100));
  assert.equal(b[0].leitura.secoes, undefined);
});

test("o comando junta pastas reais e imprime os bytes", () => {
  const dest = mkdtempSync("/private/tmp/claude-501/juntar-");
  for (const [d, estado] of [["a.com", "ok"], ["b.com", "erro"]]) {
    const p = join(dest, "sites", d); mkdirSync(p, { recursive: true });
    writeFileSync(join(p, "manifesto.json"), JSON.stringify({ dominio: d, estado, erro: estado === "erro" ? "robots" : null, bytes: 1, arquivos: [] }));
    if (estado === "ok") writeFileSync(join(p, "ficha.json"), JSON.stringify(fichaCom(30)));
  }
  writeFileSync(join(dest, "prints.log.jsonl"), JSON.stringify({ dominio: "a.com" }) + "\n");
  const saida = join(dest, "out.json");
  const bin = fileURLToPath(new URL("../producao-sites/referencias/juntar-acervo.mjs", import.meta.url));
  const out = execFileSync("node", [bin, dest, saida]).toString().trim();
  const arr = JSON.parse(readFileSync(saida, "utf8"));
  assert.equal(arr.length, 2);
  assert.equal(arr[0].temPrint, true);
  assert.equal(arr[0].ficha.estrutura.length, 20);
  assert.equal(arr[1].ficha, null);
  assert.equal(Number(out), Buffer.byteLength(readFileSync(saida)));
});
