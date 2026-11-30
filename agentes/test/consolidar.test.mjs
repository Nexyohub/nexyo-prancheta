import { test } from "node:test";
import assert from "node:assert/strict";
import { consolidar, montarIndice, filtrarIndice, nichoDe, nichoDoSite, sinaisPorDominio } from "../producao-sites/referencias/lib.mjs";

const site = (fonte, id, dominio, categoria, estilos = []) => ({ fonte, id, titulo: dominio, url: `https://${dominio}/`, dominio, categoria, categorias: [categoria], estilos });
const sites = [
  site("framer", "1", "a.com", "legal", ["minimal", "dark"]),
  site("framer", "2", "b.com", "medical", ["minimal"]),
  site("dark", "3", "c.com", "astrologia", ["dark"]),
];
const sinais = [
  { dominio: "a.com", status: 200, plataforma: "framer", libs: ["gsap"], movimentos: ["parallax", "marquee/ticker"], features: ["faq"], erro: null },
  { dominio: "b.com", status: 200, plataforma: "wordpress", libs: [], movimentos: ["parallax"], features: [], erro: null },
  { dominio: "c.com", status: 0, plataforma: "outros", libs: [], movimentos: ["parallax"], features: ["faq"], erro: "rede" },
];
const visual = [
  { chave: "framer-2", conceitos: ["editorial"], composicao: "", tipografia: "", paleta: "", efeito_dominante: "", nota: "" },
  { chave: "dark-3", conceitos: ["editorial", "brutalista"] },
  { chave: "lixo" },
];

test("conta categoria, nicho, estilo, movimento, feature e conceito", () => {
  const c = consolidar(sites, sinais, visual);
  assert.equal(c.total, 3);
  assert.equal(c.dominiosUnicos, 3);
  assert.deepEqual(c.porFonte, { framer: 2, dark: 1 });
  assert.equal(c.porCategoria.legal, 1);
  assert.equal(c.porNicho.advocacia, 1);
  assert.equal(c.porNicho.clinicas, 1);
  assert.deepEqual(c.porEstilo, { dark: 2, minimal: 2 });
  assert.equal(c.porMovimento.parallax.n, 2);
  assert.equal(c.porFeature.faq.n, 1);
  assert.equal(c.porLib.gsap.n, 1);
  assert.equal(c.porPlataforma.framer.n, 1);
  assert.equal(c.amostraVisual, 2);
  assert.deepEqual(c.porConceito, { editorial: 2, brutalista: 1 });
});

test("categoria fora do mapa vai para outros", () => {
  assert.equal(nichoDe("astrologia"), "outros");
  assert.equal(nichoDe(null), "outros");
  assert.equal(consolidar(sites, sinais, visual).porNicho.outros, 1);
});

test("site com erro conta em comErro e fica fora do % de movimentos", () => {
  const c = consolidar(sites, sinais, visual);
  assert.equal(c.varridos, 2);
  assert.equal(c.comErro, 1);
  assert.deepEqual(c.porErro, { rede: 1 });
  assert.equal(c.porMovimento.parallax.n, 2); // a.com e b.com; c.com (erro) não entra
  assert.equal(c.porMovimento.parallax.pct, 100);
  assert.equal(c.porFeature.faq.pct, 50);
});

test("pct arredondada a 1 casa", () => {
  const ss = [1, 2, 3].map((i) => site("framer", String(i), `s${i}.com`, "legal"));
  const sn = [1, 2, 3].map((i) => ({ dominio: `s${i}.com`, plataforma: "framer", libs: [], movimentos: i === 1 ? ["parallax"] : [], features: [], erro: null }));
  assert.equal(consolidar(ss, sn, []).porMovimento.parallax.pct, 33.3);
});

test("exemplos: até 5, prefere quem está na amostra visual", () => {
  const ss = Array.from({ length: 8 }, (_, i) => site("framer", String(i), `s${i}.com`, "legal"));
  const sn = ss.map((s) => ({ dominio: s.dominio, plataforma: "framer", libs: [], movimentos: ["parallax"], features: [], erro: null }));
  const c = consolidar(ss, sn, [{ chave: "framer-7", conceitos: ["x"] }]);
  assert.equal(c.exemplos.movimento.parallax.length, 5);
  assert.deepEqual(c.exemplos.movimento.parallax.slice(0, 3), ["s7.com", "s0.com", "s1.com"]);
  assert.deepEqual(c.exemplos.conceito.x, ["s7.com"]);
  assert.equal(c.exemplos.nicho.advocacia[0], "s7.com");
});

test("buscar: dois critérios combinados com E lógico", () => {
  const idx = montarIndice(sites, sinais, visual);
  assert.equal(filtrarIndice(idx, { movimento: "parallax" }).length, 3);
  const r = filtrarIndice(idx, { estilo: "minimal", conceito: "editorial" });
  assert.deepEqual(r.map((x) => x.dominio), ["b.com"]);
  assert.deepEqual(filtrarIndice(idx, { nicho: "advocacia", conceito: "editorial" }), []);
  assert.equal(filtrarIndice(idx, {}).length, 3);
});

test("nichos usam os nomes da régua", () => {
  const casos = { legal: "advocacia", architecture: "arquitetura", film: "produtoras", personal: "creators", fitness: "clinicas", finance: "servicos", web3: "tech", places: "turismo", fashion: "comercio", food: "alimentacao", "real-estate": "imoveis" };
  for (const [c, n] of Object.entries(casos)) assert.equal(nichoDe(c), n, c);
});

test("nicho cai para a primeira categoria mapeada de categorias[]", () => {
  assert.equal(nichoDoSite({ categoria: "xyz", categorias: ["abc", "food"] }), "alimentacao");
  assert.equal(nichoDoSite({ categoria: null, categorias: ["legal"] }), "advocacia");
  assert.equal(nichoDoSite({ categoria: "xyz", categorias: ["abc"] }), "outros");
  const c = consolidar([{ fonte: "framer", id: "1", dominio: "a.com", categoria: "", categorias: ["food"], estilos: [] }], [], []);
  assert.equal(c.porCategoria["sem-categoria"], 1);
  assert.equal(c.porNicho.alimentacao, 1);
});

test("sinal duplicado: prefere sem erro; várias, a última", () => {
  const r = sinaisPorDominio([
    { dominio: "a.com", erro: null, plataforma: "um" },
    { dominio: "a.com", erro: "rede" },
    { dominio: "b.com", erro: "rede" },
    { dominio: "b.com", erro: "http-404" },
    { dominio: "c.com", erro: null, plataforma: "primeiro" },
    { dominio: "c.com", erro: null, plataforma: "ultimo" },
  ]);
  const por = Object.fromEntries(r.map((s) => [s.dominio, s]));
  assert.equal(por["a.com"].plataforma, "um");
  assert.equal(por["b.com"].erro, "http-404");
  assert.equal(por["c.com"].plataforma, "ultimo");
});

test("sinais de domínio sem site não entram nos %", () => {
  const c = consolidar([site("framer", "1", "a.com", "legal")], [{ dominio: "a.com", plataforma: "framer", movimentos: [], erro: null }, { dominio: "fantasma.com", plataforma: "framer", movimentos: ["parallax"], erro: null }], []);
  assert.equal(c.varridos, 1);
  assert.equal(c.porMovimento.parallax, undefined);
});

test("lerJsonl pula linha quebrada e conta", async () => {
  const { lerJsonl, quebradas } = await import("../producao-sites/referencias/consolidar.mjs");
  const { writeFileSync, mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const f = mkdtempSync(tmpdir() + "/jl-") + "/x.jsonl";
  writeFileSync(f, '{"a":1}\n{quebrada\n{"a":2}\n');
  assert.deepEqual(lerJsonl(f), [{ a: 1 }, { a: 2 }]);
  assert.equal(quebradas.n, 1);
});

test("buscar rejeita flag e nicho desconhecidos", async () => {
  const { lerArgs } = await import("../producao-sites/referencias/buscar.mjs");
  assert.throws(() => lerArgs(["--nichoo", "x"]), /flag desconhecida.*Válidas/);
  assert.deepEqual(lerArgs(["--nicho", "tech", "--limite", "3"]), { nicho: "tech", limite: "3" });
});

test("prepararVisual: glob sem arquivo ou sem linha válida aborta; válido devolve só linhas válidas", async () => {
  const { prepararVisual } = await import("../producao-sites/referencias/consolidar.mjs");
  const { writeFileSync, mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(tmpdir() + "/vis-");
  assert.throws(() => prepararVisual(`${dir}/nada-*.jsonl`), /nenhum arquivo/);
  writeFileSync(`${dir}/ruim.jsonl`, '{"x":1}\n{quebrada\n');
  assert.throws(() => prepararVisual(`${dir}/ruim.jsonl`), /nenhuma linha válida/);
  writeFileSync(`${dir}/bom.jsonl`, '{"chave":"framer-1","conceitos":["a"]}\n{"chave":"framer-1","conceitos":["a"]}\n{"x":1}\n');
  const r = prepararVisual(`${dir}/*.jsonl`);
  assert.equal(r.validas.length, 1);
  assert.equal(r.arquivos.length, 2);
});
