import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { normalizarFramer, normalizarDark, dedupe, extrairDarkDoHtml } from "../producao-sites/referencias/lib.mjs";

const lerFx = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8"));

test("normalizarFramer: Quartis vira Site legal/elegant", () => {
  const s = normalizarFramer(lerFx("framer-quartis.json"));
  assert.equal(s.fonte, "framer");
  assert.equal(s.id, "8996");
  assert.equal(s.titulo, "Quartis");
  assert.equal(s.url, "https://quartis.fr/");
  assert.equal(s.dominio, "quartis.fr");
  assert.equal(s.categoria, "legal");
  assert.deepEqual(s.categorias, ["legal", "business"]);
  assert.deepEqual(s.estilos, ["elegant"]);
  assert.deepEqual(s.tags, ["business"]);
  assert.equal(s.midia, "image");
  assert.deepEqual(s.tint, { h: 214, s: 88, l: 13 });
  assert.match(s.miniatura, /thumbnail-nD2l/);
  assert.equal(s.publicado, "2025-10-17T06:37:40.455Z");
  assert.match(s.descricao, /law firm/);
});

test("normalizarFramer: categorias sem repetir, sem mídia nem categoria não quebra", () => {
  const s = normalizarFramer({
    id: 1, title: "X", attributes: { url: "https://www.Foo.com/a", mainCategory: { slug: "Legal" }, categories: [{ slug: "legal" }, { slug: "Biz" }] },
  });
  assert.equal(s.id, "1");
  assert.equal(s.dominio, "foo.com");
  assert.deepEqual(s.categorias, ["legal", "biz"]);
  assert.equal(s.midia, null);
  assert.equal(s.tint, null);
  assert.equal(s.miniatura, null);
  assert.deepEqual(s.estilos, []);
  const v = normalizarFramer({ id: 2, title: "Y", attributes: { url: "https://y.com" } });
  assert.equal(v.categoria, null);
  assert.deepEqual(v.categorias, []);
});

test("normalizarDark: Basement é agency, fonte dark", () => {
  const s = normalizarDark(lerFx("dark-basement.json"));
  assert.equal(s.fonte, "dark");
  assert.equal(s.categoria, "agency");
  assert.deepEqual(s.categorias, ["agency"]);
  assert.equal(s.dominio, "basement.studio");
  assert.deepEqual(s.estilos, []);
  assert.deepEqual(s.tags, []);
  assert.equal(s.midia, "image");
  assert.equal(s.tint, null);
  assert.match(s.miniatura, /\.webp$/);
  assert.equal(s.publicado, "2026-08-15T09:40:59.953658+00:00");
});

test("normalizarDark: sem categoria e URL sem esquema", () => {
  const s = normalizarDark({ id: "a", title: "T", url: "www.twingate.com", categories: null });
  assert.equal(s.categoria, null);
  assert.deepEqual(s.categorias, []);
  assert.equal(s.dominio, "twingate.com");
  assert.equal(s.midia, null);
});

test("dedupe: id repetido na mesma fonte vira 1; fontes diferentes ficam", () => {
  const a = { fonte: "framer", id: "1", titulo: "a" };
  const r = dedupe([a, { ...a, titulo: "b" }, { fonte: "dark", id: "1", titulo: "c" }]);
  assert.equal(r.length, 2);
  assert.equal(r[0].titulo, "a");
});

test("extrairDarkDoHtml: acha objetos de site no RSC", () => {
  const obj = { id: "11111111-1111-1111-1111-111111111111", title: "Foo", url: "https://foo.com/", description: "d", screenshot_url: "u", created_at: "2026-01-01", categories: { slug: "ai" } };
  const rsc = `5:[\"$\",\"x\",null,{\"sites\":[${JSON.stringify(obj)}]}]`;
  const html = `<script>self.__next_f.push([1,${JSON.stringify(rsc)}])</script>`;
  const r = extrairDarkDoHtml(html);
  assert.equal(r.length, 1);
  assert.equal(r[0].title, "Foo");
});

// ---- Fix round 1 ----
import { writeFileSync, readFileSync as ler, mkdtempSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { framerAoVivo, gravarSeguro, pedirComRetentativa, ordenarPorId, verificarRobots, urlsDaColeta } from "../producao-sites/referencias/coletar.mjs";

const pag = (ids, next) => ({ data: ids.map((id) => ({ id: String(id), title: "t", attributes: { url: "https://a.com" } })), pagination: { next } });
const resp = (corpo, status = 200) => ({ ok: status < 400, status, json: async () => corpo });
const semEspera = async () => {};

test("normalizar: midia só video/image/null; tint só com números", () => {
  const base = { id: 1, attributes: { url: "https://a.com" } };
  assert.equal(normalizarFramer({ ...base, media: [{ type: "gif", url: "u" }] }).midia, null);
  assert.equal(normalizarFramer({ ...base, media: [{ type: "video", url: "u" }] }).midia, "video");
  assert.equal(normalizarFramer({ ...base, media: [{ type: "image", url: "u", metadata: { tint: { h: "1", s: 2, l: 3 } } }] }).tint, null);
  assert.deepEqual(normalizarFramer({ ...base, media: [{ type: "image", url: "u", metadata: { tint: { h: 1, s: 2, l: 3 } } }] }).tint, { h: 1, s: 2, l: 3 });
});

test("ordenarPorId: numérico quando todos são numéricos, senão texto", () => {
  assert.deepEqual(ordenarPorId([{ id: "10" }, { id: "9" }, { id: "100" }]).map((s) => s.id), ["9", "10", "100"]);
  assert.deepEqual(ordenarPorId([{ id: "b" }, { id: "10" }, { id: "9" }]).map((s) => s.id), ["10", "9", "b"]);
});

test("framerAoVivo: pagina por data/pagination.next até next null", async () => {
  const fila = [pag([1, 2], "n1"), pag([3], null)];
  const urls = [];
  const r = await framerAoVivo({ buscar: async (u) => { urls.push(u); return resp(fila.shift()); }, espera: semEspera });
  assert.equal(r.length, 3);
  assert.match(urls[1], /after=n1&page=2/);
});

test("framerAoVivo: formato diferente, next não-string, página repetida e teto abortam", async () => {
  await assert.rejects(framerAoVivo({ buscar: async () => resp({ items: [] }), espera: semEspera }), /formato/);
  await assert.rejects(framerAoVivo({ buscar: async () => resp({ data: [{ id: "1" }], pagination: { next: 5 } }), espera: semEspera }), /formato/);
  const fila = [pag([1, 2], "n1"), pag([1, 2], "n2")];
  await assert.rejects(framerAoVivo({ buscar: async () => resp(fila.shift()), espera: semEspera }), /repetid/);
  let n = 0;
  await assert.rejects(framerAoVivo({ buscar: async () => resp(pag([++n], "x")), espera: semEspera, maxPaginas: 5 }), /teto/);
  assert.equal(n, 5);
});

test("pedirComRetentativa: 429/5xx esperam 5, 10 e 20 s; depois erro; 404 não repete", async () => {
  const esperas = [];
  const espera = async (ms) => esperas.push(ms);
  const seq = [429, 503, 500, 200];
  assert.equal((await pedirComRetentativa(async () => resp({}, seq.shift()), { espera })).status, 200);
  assert.deepEqual(esperas, [5000, 10000, 20000]);
  await assert.rejects(pedirComRetentativa(async () => resp({}, 503), { espera: semEspera }), /503/);
  let chamadas = 0;
  await assert.rejects(pedirComRetentativa(async () => { chamadas++; return resp({}, 404); }, { espera: semEspera }), /404/);
  assert.equal(chamadas, 1);
});

test("gravarSeguro: 0 ou <90% do arquivo atual aborta sem sobrescrever; ok grava por rename", () => {
  const dir = mkdtempSync(join(tmpdir(), "ref-"));
  const arq = join(dir, "x.jsonl");
  const sites = (n) => Array.from({ length: n }, (_, i) => ({ id: String(i) }));
  gravarSeguro(arq, sites(100));
  assert.equal(ler(arq, "utf8").trim().split("\n").length, 100);
  assert.throws(() => gravarSeguro(arq, []), /0|vazi/);
  assert.throws(() => gravarSeguro(arq, sites(89)), /90/);
  assert.equal(ler(arq, "utf8").trim().split("\n").length, 100);
  gravarSeguro(arq, sites(95));
  assert.equal(ler(arq, "utf8").trim().split("\n").length, 95);
  assert.deepEqual(readdirSync(dir), ["x.jsonl"]);
});

// ---- Fix round 2: robots na coleta ----
test("framerAoVivo: nenhuma URL montada leva sort", async () => {
  const fila = [pag([1], "n1"), pag([2], null)];
  const urls = [];
  await framerAoVivo({ buscar: async (u) => { urls.push(u); return resp(fila.shift()); }, espera: semEspera });
  assert.equal(urls.length, 2);
  for (const u of [...urls, ...urlsDaColeta("framer"), ...urlsDaColeta("dark")]) assert.doesNotMatch(u, /sort/);
});

const txt = (corpo, status = 200) => new Response(corpo, { status });

test("verificarRobots: libera com 404, bloqueia com Disallow, 5xx e rede; consulta o robots da galeria", async () => {
  const vistos = [];
  const ok = async (u) => { vistos.push(u); return txt("", 404); };
  await verificarRobots("framer", { buscar: ok });
  assert.deepEqual([...new Set(vistos)], ["https://www.framer.com/robots.txt"]);
  await assert.rejects(verificarRobots("framer", { buscar: async () => txt("User-agent: *\nDisallow: /creators/api") }), /robots/);
  await assert.rejects(verificarRobots("dark", { buscar: async () => txt("User-agent: *\nDisallow: /") }), /robots/);
  await assert.rejects(verificarRobots("dark", { buscar: async () => txt("", 503) }), /robots/);
  await assert.rejects(verificarRobots("dark", { buscar: async () => { throw new TypeError("fetch failed"); } }), /robots/);
  await verificarRobots("framer", { buscar: async () => txt("User-agent: *\nDisallow: /*?sort=\nDisallow: /*&sort=") }); // sem sort, passa
});

// ---- Fix round 3: robots canônico e checado em toda página ----
import { podeBuscar } from "../producao-sites/referencias/lib.mjs";
import { buscarComRobots } from "../producao-sites/referencias/coletar.mjs";

test("podeBuscar: UTF-8 percent-encoded equivale ao caractere (nos dois sentidos); %2F fica", () => {
  assert.equal(podeBuscar("User-agent: *\nDisallow: /público", "/p%C3%BAblico"), false);
  assert.equal(podeBuscar("User-agent: *\nDisallow: /p%C3%BAblico", "/público"), false);
  assert.equal(podeBuscar("User-agent: *\nDisallow: /p%c3%bablico", "/p%C3%BAblico/x"), false);
  assert.equal(podeBuscar("User-agent: *\nDisallow: /a%2Fb", "/a/b"), true);
  assert.equal(podeBuscar("User-agent: *\nDisallow: /a%2Fb", "/a%2fb"), false);
});

test("podeBuscar: prioridade usa o comprimento do padrão normalizado", () => {
  assert.equal(podeBuscar("User-agent: *\nDisallow: /private/x\nAllow: /%70rivate", "/private/x"), false);
  assert.equal(podeBuscar("User-agent: *\nDisallow: /private\nAllow: /%70rivate/x", "/private/x"), true);
});

test("framerAoVivo: robots proíbe &page=3 -> para antes de pedir a página 3", async () => {
  const fila = [pag([1], "n1"), pag([2], "n2"), pag([3], null)];
  const urls = [];
  const robots = "User-agent: *\nDisallow: /*&page=3";
  const pode = async (u) => { const x = new URL(u); return podeBuscar(robots, x.pathname + x.search); };
  await assert.rejects(framerAoVivo({ buscar: async (u) => { urls.push(u); return resp(fila.shift()); }, espera: semEspera, pode }), /robots/);
  assert.equal(urls.length, 2);
  assert.ok(urls.every((u) => !/page=3/.test(u)));
});

test("buscarComRobots: segue salto no mesmo host se permitido; outro host ou proibido aborta", async () => {
  const mk = (loc, status = 302) => new Response("", { status, headers: loc ? { location: loc } : {} });
  const pode = async (u) => !new URL(u).pathname.startsWith("/proibido");
  const chamadas = [];
  const seq = (...rs) => async (u, o) => { chamadas.push([u, o.redirect]); return rs.shift(); };
  const r = await buscarComRobots("https://a.com/x", "json", { pode, buscar: seq(mk("/y"), new Response("ok")) });
  assert.equal(await r.text(), "ok");
  assert.deepEqual(chamadas, [["https://a.com/x", "manual"], ["https://a.com/y", "manual"]]);
  await assert.rejects(buscarComRobots("https://a.com/x", "json", { pode, buscar: seq(mk("https://b.com/y")) }), /redirect/);
  await assert.rejects(buscarComRobots("https://a.com/x", "json", { pode, buscar: seq(mk("/proibido/z")) }), /robots/);
  await assert.rejects(buscarComRobots("https://a.com/x", "json", { pode, buscar: async () => mk("/x") }), /redirect/); // laço
});
