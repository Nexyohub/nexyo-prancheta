import { test } from "node:test";
import assert from "node:assert/strict";
import { refsDoHtml, refsDoCss, refsDoJs, erroTransitorio } from "../producao-sites/referencias/espelhar.mjs";
import { fichaDoCodigo, normalizarCor } from "../producao-sites/referencias/ficha.mjs";

test("o HTML entrega folhas, scripts e modulepreload como código; imagem vira mídia", () => {
  const html = `<link rel="stylesheet" href="/a.css"><link rel="modulepreload" fetchpriority="low" href="https://cdn.x/s/b.mjs">
    <link rel="icon" href="/f.png"><script type="module" src="./c.mjs"></script><img src="/foto.webp">`;
  const r = refsDoHtml(html, "https://site.com/p/");
  assert.deepEqual(r.codigo.sort(), ["https://cdn.x/s/b.mjs", "https://site.com/a.css", "https://site.com/p/c.mjs"]);
  assert.ok(r.midia.includes("https://site.com/foto.webp"));
  assert.ok(r.midia.includes("https://site.com/f.png"));
});

test("CSS segue @import e lista url() como mídia; JS segue imports relativos e dinâmicos", () => {
  assert.deepEqual(refsDoCss(`@import url("b.css"); .x{background:url(i.png)}`, "https://s.com/a/").codigo, ["https://s.com/a/b.css"]);
  const js = `import{a as b}from"./react.X.mjs";const p=()=>import("./pagina.Y.mjs");import"./efeito.Z.mjs"`;
  assert.deepEqual(refsDoJs(js, "https://cdn.x/s/main.mjs").codigo.sort(), ["https://cdn.x/s/efeito.Z.mjs", "https://cdn.x/s/pagina.Y.mjs", "https://cdn.x/s/react.X.mjs"]);
});

test("a ficha mede estrutura, cor, fonte e movimento do código", () => {
  const html = `<html lang="pt"><title>Estúdio</title><nav><a>Início</a><style>.x{}</style><a>Contato</a></nav>
    <h1>Título</h1><h2>Serviços</h2><section></section><div style="font-family:&quot;Inter&quot;, sans-serif;color:#FFF"></div></html>`;
  const css = [".a{color:#ffffff;transition:opacity .3s cubic-bezier(.22,1,.36,1)}@keyframes sobe{}@media (max-width:809px){}"];
  const js = ['animate({opacity:1},{ease:[.22,1,.36,1],duration:.6});x={initial:{opacity:0,y:20}};s={stiffness:300,damping:30}'];
  const f = fichaDoCodigo({ html, css, js });
  assert.equal(f.titulo, "Estúdio");
  assert.deepEqual(f.estrutura.map((t) => t.texto), ["Título", "Serviços"]);
  assert.deepEqual(f.nav, ["Início", "Contato"]);
  assert.deepEqual(f.cores[0], { v: "#ffffff", q: 2 });
  assert.equal(f.fontes[0].v, "Inter");
  assert.equal(f.movimento.keyframes[0].v, "sobe");
  assert.equal(f.movimento.curvasMotion[0].v, "[.22,1,.36,1]");
  assert.equal(f.movimento.molas[0].v, "stiffness 300, damping 30");
  assert.equal(f.quebras[0].v, "809px");
  assert.equal(f.contagem.secoes, 1);
});

test("normalizarCor aceita hex curto, longo com alfa e rgb", () => {
  assert.equal(normalizarCor("#abc"), "#aabbcc");
  assert.equal(normalizarCor("#11223380"), "#112233");
  assert.equal(normalizarCor("rgba(255, 0, 16, .5)"), "#ff0010");
  assert.equal(normalizarCor("red"), null);
});

test("erroTransitorio separa falha passageira de erro definitivo", () => {
  for (const e of ["timeout", "rede", "corpo", "robots", "http-429", "http-503"]) assert.equal(erroTransitorio(e), true, e);
  for (const e of ["robots-proibe", "http-404", "redirect-externo", "redirect-em-excesso", null]) assert.equal(erroTransitorio(e), false, String(e));
});
