import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buscarNoAcervo, lerLeituras, lerSintese, printsDoSite } from "../producao-sites/referencias/acervo.mjs";
import { blocoDoAcervo, montarPedido } from "../prancheta-direcao.mjs";

const L = { nichos: ["advocacia"], secoes: [], titulosDeServicos: [], titulosDoSobre: [], tons: [], modelosDePlataforma: [], estilo: {}, estiloPadrao: {}, motivoMax: 160 };

test("lerLeituras pula linha quebrada e conta", () => {
  const { leituras, quebradas } = lerLeituras('{"dominio":"a.com"}\n{quebrada\nnull\n[1]\n\n{"dominio":"b.com"}\n');
  assert.deepEqual(leituras.map((l) => l.dominio), ["a.com", "b.com"]);
  assert.equal(quebradas, 3);
});

test("buscarNoAcervo filtra por nicho e conceito exatos, quem ensina mais vem antes, e respeita o limite", () => {
  const ls = [
    { dominio: "x.com", nichos: ["advocacia"], conceitos: ["editorial"], aprender: ["a"] },
    { dominio: "y.com", nichos: ["advocacia"], conceitos: ["editorial"], aprender: ["a", "b"] },
    { dominio: "z.com", nichos: ["tech"], conceitos: ["editorial"], aprender: ["a", "b", "c"] },
    { dominio: "w.com", nichos: ["advocacia"], conceitos: ["luxo-escuro"] },
  ];
  assert.deepEqual(buscarNoAcervo(ls, { nicho: "advocacia", conceito: "editorial" }).map((l) => l.dominio), ["y.com", "x.com"]);
  assert.equal(buscarNoAcervo(ls, { nicho: "advocacia", limite: 1 }).length, 1);
  assert.equal(buscarNoAcervo(ls, { nicho: "adv" }).length, 0);
});

test("lerSintese lê sintese/<nicho>.md, recusa caminho e devolve null sem arquivo", () => {
  const raiz = mkdtempSync(join(tmpdir(), "acervo-"));
  mkdirSync(join(raiz, "sintese"));
  writeFileSync(join(raiz, "sintese", "advocacia.md"), "## advocacia\nserifa no título");
  assert.match(lerSintese("advocacia", raiz), /serifa/);
  assert.equal(lerSintese("../advocacia", raiz), null);
  assert.equal(lerSintese("turismo", raiz), null);
});

test("o pedido da direção leva a síntese do nicho como estudo, e nada sem síntese", () => {
  assert.equal(montarPedido(L).includes("O QUE O ACERVO ENSINA"), false);
  const p = montarPedido(L, { advocacia: "## advocacia\nserifa no título", turismo: "  " });
  assert.match(p, /O QUE O ACERVO ENSINA POR NICHO/);
  assert.match(p, /<!-- acervo: advocacia -->\n## advocacia/);
  assert.match(p, /Nunca copie texto, imagem ou marca/);
  assert.equal(p.includes("acervo: turismo"), false);
  assert.deepEqual(blocoDoAcervo({}), []);
});

test("printsDoSite prefere o print inteiro, cai na dobra sem ele e diz qual veio", () => {
  const raiz = mkdtempSync(join(tmpdir(), "acervo-prints-"));
  const site = (d, arqs) => { mkdirSync(join(raiz, "sites", d), { recursive: true }); for (const a of arqs) writeFileSync(join(raiz, "sites", d, a), "jpg"); };
  site("inteiro.com", ["print-1440.jpg", "print-390.jpg", "print-1440-inteiro.jpg", "print-390-inteiro.jpg"]);
  site("dobra.com", ["print-1440.jpg", "print-390.jpg"]);
  site("misto.com", ["print-1440.jpg", "print-390.jpg", "print-1440-inteiro.jpg"]);
  site("vazio.com", ["leitura.md"]);

  const i = printsDoSite("inteiro.com", raiz);
  assert.equal(i.print, "inteiro");
  assert.equal(i.print1440, join(raiz, "sites", "inteiro.com", "print-1440-inteiro.jpg"));
  assert.equal(i.print390, join(raiz, "sites", "inteiro.com", "print-390-inteiro.jpg"));
  assert.deepEqual([i.tipo1440, i.tipo390], ["inteiro", "inteiro"]);

  const d = printsDoSite("dobra.com", raiz);
  assert.equal(d.print, "dobra");
  assert.equal(d.print1440, join(raiz, "sites", "dobra.com", "print-1440.jpg"));
  assert.equal(d.print390, join(raiz, "sites", "dobra.com", "print-390.jpg"));

  const m = printsDoSite("misto.com", raiz);
  assert.equal(m.print, "misto");
  assert.deepEqual([m.tipo1440, m.tipo390], ["inteiro", "dobra"]);
  assert.equal(m.print390, join(raiz, "sites", "misto.com", "print-390.jpg"));

  assert.deepEqual(printsDoSite("vazio.com", raiz), { print: null, print1440: null, tipo1440: null, print390: null, tipo390: null });
  assert.equal(printsDoSite("nao-existe.com", raiz).print, null);
  for (const ruim of ["../x", "a/b", ".", "..", "", undefined]) assert.equal(printsDoSite(ruim, raiz), null);
});
