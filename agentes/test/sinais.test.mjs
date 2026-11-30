import { test } from "node:test";
import assert from "node:assert/strict";
import { detectarSinais } from "../producao-sites/referencias/lib.mjs";
import { podeBuscar, varrerUm } from "../producao-sites/referencias/varrer.mjs";

const U = "https://exemplo.com/";
const d = (html) => detectarSinais(html, U);

test("HTML vazio: listas vazias, plataforma outros, domínio e erro nulo", () => {
  const s = d("");
  assert.equal(s.dominio, "exemplo.com");
  assert.equal(s.plataforma, "outros");
  for (const k of ["libs", "movimentos", "features", "fontes"]) assert.deepEqual(s[k], []);
  assert.equal(s.truncado, false);
  assert.equal(s.erro, null);
});

test("plataformas", () => {
  assert.equal(d('<meta name="generator" content="Framer 1a2b">').plataforma, "framer");
  assert.equal(d('<html data-wf-page="1" data-wf-site="2">').plataforma, "webflow");
  assert.equal(d('<script src="/_next/static/a.js"></script>').plataforma, "next");
  assert.equal(d('<link href="/wp-content/themes/x.css">').plataforma, "wordpress");
  assert.equal(d('<script src="https://cdn.shopify.com/s/x.js"></script>').plataforma, "shopify");
});

test("libs", () => {
  const s = d(`<script src="gsap.min.js"></script><script src="ScrollTrigger.min.js"></script>
    <script src="https://unpkg.com/lenis@1/dist/lenis.min.js"></script><script src="three.module.js"></script>
    <spline-viewer url="x"></spline-viewer><script src="lottie.min.js"></script><script src="swiper-bundle.min.js"></script>
    <div data-barba="wrapper"></div><script src="https://unicorn.studio/x.js"></script>`);
  for (const l of ["gsap", "scrolltrigger", "lenis", "three", "spline", "lottie", "swiper", "barba", "unicorn-studio"]) assert.ok(s.libs.includes(l), l);
  assert.ok(!s.libs.includes("rive"));
});

test("movimentos", () => {
  const s = d(`<div data-framer-appear-id="a"></div><div class="marquee"></div>
    <style>html{scroll-behavior:smooth}.a{position:sticky}body{cursor:none}
    @keyframes x{from{opacity:0}to{opacity:1}} .b{animation-timeline:view()} .c{transform-style:preserve-3d}</style>
    <div data-parallax></div><div class="split-text"></div>
    <video autoplay muted loop src="a.mp4"></video><canvas id="c"></canvas><script>document.startViewTransition()</script>`);
  for (const m of ["entrada-ao-aparecer", "parallax", "marquee/ticker", "scroll-suave", "sticky-scroll", "cursor-custom", "texto-dividido", "transicao-de-pagina", "hover-3d", "keyframes-css", "scroll-timeline-css", "video-de-fundo", "webgl-canvas"]) assert.ok(s.movimentos.includes(m), m);
});

test("features", () => {
  const s = d(`<form action="/x"></form><h2>Pricing</h2><section id="faq"></section><div class="testimonial"></div>
    <div class="logo-wall"></div><div class="swiper"></div><iframe src="https://www.google.com/maps/embed"></iframe>
    <a href="/blog/post">Blog</a><button>Add to cart</button><a href="https://calendly.com/x">Agendar</a>
    <style>@media (prefers-color-scheme: dark){body{color:#fff}}</style><link rel="alternate" hreflang="en" href="/en">`);
  for (const f of ["formulario", "preco", "faq", "depoimento", "logo-wall", "carrossel", "mapa", "blog/cms", "loja", "agendamento", "modo-escuro", "i18n"]) assert.ok(s.features.includes(f), f);
});

test("fontes: font-family, Google Fonts e Fontshare, sem repetir, sem genéricas, máx 8", () => {
  const s = d(`<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;700&family=DM+Serif+Display&display=swap">
    <link href="https://api.fontshare.com/v2/css?f[]=satoshi@700&display=swap">
    <style>body{font-family:"Inter",sans-serif}h1{font-family:'Playfair Display', serif}p{font-family:system-ui}
    .x{--framer-font-family:"Inter Placeholder", sans-serif}</style>`);
  assert.equal(s.fontes.filter((f) => f === "Inter").length, 1);
  for (const f of ["Playfair Display", "DM Serif Display", "satoshi"]) assert.ok(s.fontes.map((x) => x.toLowerCase()).includes(f.toLowerCase()), f);
  assert.ok(!s.fontes.includes("sans-serif") && !s.fontes.includes("system-ui"));
  const muitas = d("<style>" + Array.from({ length: 12 }, (_, i) => `.a${i}{font-family:Fonte${i}}`).join("") + "</style>");
  assert.equal(muitas.fontes.length, 8);
});

test("podeBuscar: Disallow para * e Allow mais específico", () => {
  assert.equal(podeBuscar("User-agent: *\nDisallow: /", "/"), false);
  assert.equal(podeBuscar("User-agent: *\nDisallow:", "/"), true);
  assert.equal(podeBuscar("User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /admin", "/"), true);
  assert.equal(podeBuscar("User-agent: *\nDisallow: /admin", "/admin/x"), false);
  assert.equal(podeBuscar("User-agent: *\nDisallow: /\nAllow: /pub", "/pub/a"), true);
  assert.equal(podeBuscar("", "/"), true);
});

const resp = (corpo, init = {}) => new Response(corpo, { status: 200, ...init });
const site = { url: "https://a.com/", dominio: "a.com" };
const semRobots = (pagina) => async (u) => (u.endsWith("/robots.txt") ? resp("", { status: 404 }) : pagina());

test("varrerUm: robots Disallow / -> erro robots, sem pedir a página", async () => {
  const chamadas = [];
  const buscar = async (u) => { chamadas.push(u); return u.endsWith("/robots.txt") ? resp("User-agent: *\nDisallow: /") : resp("<html></html>"); };
  const s = await varrerUm(site, { buscar });
  assert.equal(s.erro, "robots");
  assert.deepEqual(chamadas, ["https://a.com/robots.txt"]);
});

test("varrerUm: ok, http-<código>, rede, truncado", async () => {
  const ok = await varrerUm(site, { buscar: semRobots(() => resp('<meta name="generator" content="Framer x">')) });
  assert.equal(ok.status, 200);
  assert.equal(ok.erro, null);
  assert.equal(ok.plataforma, "framer");
  assert.equal((await varrerUm(site, { buscar: semRobots(() => resp("x", { status: 403 })) })).erro, "http-403");
  assert.equal((await varrerUm(site, { buscar: async (u) => { if (u.endsWith("/robots.txt")) return resp("", { status: 404 }); throw new TypeError("fetch failed"); } })).erro, "rede");
  const t = await varrerUm(site, { buscar: semRobots(() => resp("a".repeat(3 * 1024 * 1024 + 500))) });
  assert.equal(t.truncado, true);
  assert.equal(t.erro, null);
});

// ---------- Fix round 1 ----------
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decodificar, prepararRetomada, travar } from "../producao-sites/referencias/varrer.mjs";

const comUrl = (corpo, url, init = {}) => { const r = resp(corpo, init); Object.defineProperty(r, "url", { value: url }); return r; };

test("redirect: outro host -> redirect-externo com destino e sem sinais; www e http->https valem", async () => {
  const ext = await varrerUm(site, { buscar: semRobots(() => comUrl('<div data-framer-appear-id="1"></div>', "https://outro.com/x")) });
  assert.equal(ext.erro, "redirect-externo");
  assert.equal(ext.destino, "https://outro.com/x");
  assert.deepEqual(ext.libs, []);
  assert.equal(ext.plataforma, "outros");
  const www = await varrerUm(site, { buscar: semRobots(() => comUrl("<html></html>", "https://www.a.com/")) });
  assert.equal(www.erro, null);
  const https = await varrerUm({ url: "http://a.com/", dominio: "a.com" }, { buscar: semRobots(() => comUrl("<html></html>", "https://a.com/")) });
  assert.equal(https.erro, null);
  const deWww = await varrerUm({ url: "https://www.a.com/", dominio: "a.com" }, { buscar: semRobots(() => comUrl("<html></html>", "https://a.com/")) });
  assert.equal(deWww.erro, null);
});

test("robots RFC 9309: grupo NexyoPrancheta substitui *, mais longa vence, Allow empata, 5xx bloqueia, 4xx libera", async () => {
  assert.equal(podeBuscar("User-agent: *\nDisallow: /\n\nUser-agent: NexyoPrancheta\nAllow: /", "/x"), true);
  assert.equal(podeBuscar("User-agent: *\nAllow: /\n\nUser-agent: NexyoPrancheta\nDisallow: /", "/x"), false);
  assert.equal(podeBuscar("User-agent: *\nDisallow: /a/b\nAllow: /a", "/a/b/c"), false);
  assert.equal(podeBuscar("User-agent: *\nDisallow: /a\nAllow: /a", "/a"), true);
  const b = (status) => async (u) => (u.endsWith("/robots.txt") ? resp("", { status }) : resp("<html></html>"));
  assert.equal((await varrerUm(site, { buscar: b(503) })).erro, "robots-indisponivel");
  assert.equal((await varrerUm(site, { buscar: b(404) })).erro, null);
});

test("retomada: dedupe por domínio, descarta timeout/rede e mantém o resto", () => {
  const dir = mkdtempSync(join(tmpdir(), "varrer-"));
  const arq = join(dir, "sinais.jsonl");
  const l = (dominio, erro = null) => JSON.stringify({ dominio, erro });
  writeFileSync(arq, [l("a.com"), l("a.com"), l("b.com", "timeout"), l("c.com", "rede"), l("d.com", "http-404"), l("e.com", "robots"), l("f.com", "robots-indisponivel")].join("\n") + "\n");
  const feitos = prepararRetomada(arq);
  assert.deepEqual([...feitos].sort(), ["a.com", "d.com", "e.com"]);
  const restantes = readFileSync(arq, "utf8").trim().split("\n").map((x) => JSON.parse(x).dominio);
  assert.deepEqual(restantes, ["a.com", "d.com", "e.com"]);
});

test("lockfile: recusa se o pid está vivo, ignora pid morto, libera ao fim", () => {
  const arq = join(mkdtempSync(join(tmpdir(), "varrer-")), ".varrer.lock");
  writeFileSync(arq, String(process.pid));
  assert.throws(() => travar(arq), /já em andamento/);
  writeFileSync(arq, "999999999");
  const liberar = travar(arq);
  assert.equal(readFileSync(arq, "utf8"), String(process.pid));
  liberar();
  assert.equal(existsSync(arq), false);
});

test("lib: THREE. só maiúsculo; framer só com generator/framerusercontent", () => {
  assert.ok(!d("<script>var x = three.value; threeDee.go()</script>").libs.includes("three"));
  assert.ok(d("<script>new THREE.Scene()</script>").libs.includes("three"));
  assert.equal(d('<div data-framer-appear-id="1"></div>').plataforma, "outros");
  assert.equal(d('<meta name="generator" content="Framer abc">').plataforma, "framer");
  assert.equal(d('<img src="https://framerusercontent.com/images/a.png">').plataforma, "framer");
});

test("minor: cal.com com fronteira, hover-3d sem appear, modo-escuro estrito", () => {
  assert.ok(!d('<a href="https://local.com/x">o</a> vascal.community').features.includes("agendamento"));
  assert.ok(d('<a href="https://cal.com/fulano">x</a>').features.includes("agendamento"));
  assert.ok(!d('<div data-framer-appear-id="1" style="transform:perspective(1200px) rotateX(10deg)"></div>').movimentos.includes("hover-3d"));
  assert.ok(d("<style>.a{transform-style:preserve-3d}</style>").movimentos.includes("hover-3d"));
  assert.ok(!d('<html data-theme="light"><script>darkMode</script>').features.includes("modo-escuro"));
  assert.ok(d('<html data-theme="dark">').features.includes("modo-escuro"));
  assert.ok(d("<style>@media (prefers-color-scheme: dark){a{color:#fff}}</style>").features.includes("modo-escuro"));
});

test("charset: content-type, meta charset e padrão utf-8", () => {
  const l1 = Buffer.from("caf\xe9", "latin1");
  assert.equal(decodificar(l1, "text/html; charset=iso-8859-1"), "café");
  assert.equal(decodificar(Buffer.concat([Buffer.from('<meta charset="windows-1252">'), l1]), "text/html"), '<meta charset="windows-1252">café');
  assert.equal(decodificar(Buffer.from("café", "utf8"), "text/html"), "café");
  assert.equal(decodificar(l1, "text/html; charset=bogus"), "caf�");
});

// ---------- Fix round 2: robots ----------
const redir = (para, status = 302) => new Response(null, { status, headers: { location: para } });

test("podeBuscar: percent-encoding do caminho é normalizado antes de comparar", () => {
  assert.equal(podeBuscar("User-agent: *\nDisallow: /private", "/%70rivate"), false);
  assert.equal(podeBuscar("User-agent: *\nDisallow: /%70rivate", "/private/x"), false);
  assert.equal(podeBuscar("User-agent: *\nDisallow: /a/b", "/a%2Fb"), true); // %2F não é "/"
  assert.equal(podeBuscar("User-agent: *\nDisallow: /a%2fb", "/a%2Fb"), false);
  assert.equal(podeBuscar("User-agent: *\nDisallow: /private", "/%ZZprivate"), true); // escape inválido não quebra
});

test("varrerUm: redirect é manual; host externo encerra sem buscar o destino", async () => {
  const chamadas = [];
  const buscar = async (u, init) => {
    chamadas.push([u, init?.redirect]);
    if (u.endsWith("/robots.txt")) return resp("", { status: 404 });
    return redir("https://outro.com/x");
  };
  const s = await varrerUm(site, { buscar });
  assert.equal(s.erro, "redirect-externo");
  assert.equal(s.destino, "https://outro.com/x");
  assert.ok(!chamadas.some(([u]) => u.includes("outro.com")));
  assert.equal(chamadas.find(([u]) => u === "https://a.com/")[1], "manual");
});

test("varrerUm: redirect no mesmo host respeita o robots antes do GET", async () => {
  const chamadas = [];
  const buscar = async (u) => {
    chamadas.push(u);
    if (u.endsWith("/robots.txt")) return resp("User-agent: *\nDisallow: /privado");
    return redir("/privado/home");
  };
  const s = await varrerUm(site, { buscar });
  assert.equal(s.erro, "robots");
  assert.ok(!chamadas.includes("https://a.com/privado/home"));
});

test("varrerUm: redirect permitido no mesmo host (e www) é seguido; mais de 5 saltos vira erro", async () => {
  const buscar = async (u) => {
    if (u.endsWith("/robots.txt")) return resp("", { status: 404 });
    if (u === "https://a.com/") return redir("https://www.a.com/home", 301);
    return resp('<meta name="generator" content="Framer x">');
  };
  const ok = await varrerUm(site, { buscar });
  assert.equal(ok.erro, null);
  assert.equal(ok.plataforma, "framer");
  const laco = async (u) => (u.endsWith("/robots.txt") ? resp("", { status: 404 }) : redir("/outra"));
  assert.equal((await varrerUm(site, { buscar: laco })).erro, "redirect-excesso");
});

test("varrerUm: robots por rede ou 5xx -> robots-indisponivel, sem buscar a página; 4xx libera", async () => {
  const chamadas = [];
  const rede = async (u) => { chamadas.push(u); if (u.endsWith("/robots.txt")) throw new TypeError("fetch failed"); return resp("<html></html>"); };
  assert.equal((await varrerUm(site, { buscar: rede })).erro, "robots-indisponivel");
  assert.deepEqual(chamadas, ["https://a.com/robots.txt"]);
  const b = (status) => async (u) => (u.endsWith("/robots.txt") ? resp("", { status }) : resp("<html></html>"));
  assert.equal((await varrerUm(site, { buscar: b(500) })).erro, "robots-indisponivel");
  assert.equal((await varrerUm(site, { buscar: b(403) })).erro, null);
});

test("detectarSinais: escape %-inválido em fonte não lança", () => {
  const s = detectarSinais('<link href="https://fonts.googleapis.com/css2?family=Foo%ZZBar:wght@400">', "https://a.com/");
  assert.ok(Array.isArray(s.fontes));
  const f = detectarSinais('<link href="https://api.fontshare.com/v2/css?f[]=Bad%E0%A4%A">', "https://a.com/");
  assert.ok(Array.isArray(f.fontes));
});
