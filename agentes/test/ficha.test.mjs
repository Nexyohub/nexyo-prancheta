import { test } from "node:test";
import assert from "node:assert/strict";
import { fichaDoCodigo, lerParte } from "../producao-sites/referencias/ficha.mjs";

const runtimeFramer = "function us({html:e}){let n=e.includes(`</spline-viewer>`);return n}";

test("ficha não marca spline pelo runtime do Framer, que só cita </spline-viewer>", () => {
  const f = fichaDoCodigo({ html: "<html><body><h1>Oi</h1></body></html>", js: [runtimeFramer] });
  assert.ok(!f.libs.includes("spline"));
});

test("ficha marca spline quando o HTML usa a tag <spline-viewer>", () => {
  const f = fichaDoCodigo({ html: '<html><body><spline-viewer url="https://prod.spline.design/x/scene.splinecode"></spline-viewer></body></html>' });
  assert.ok(f.libs.includes("spline"));
});

const libsDe = (o) => fichaDoCodigo({ html: "<html><body></body></html>", ...o }).libs;

test("jquery com versão e hash no nome, como o Webflow carrega", () => {
  assert.ok(libsDe({ urls: ["https://d3e54v103j8qbb.cloudfront.net/js/jquery-3.5.1.min.dc5e7f18c8.js"] }).includes("jquery"));
  assert.ok(libsDe({ js: ["/*! jQuery v3.6.0 | (c) OpenJS Foundation */"] }).includes("jquery"));
});

test("lottie: link de crédito ao lottiefiles não conta; widget do Webflow e chunk .mjs contam", () => {
  assert.ok(!libsDe({ html: '<a href="https://lottiefiles.com">animações</a>' }).includes("lottie"));
  assert.ok(libsDe({ html: '<div data-animation-type="lottie" data-src="x.json"></div>' }).includes("lottie"));
  assert.ok(libsDe({ urls: ["https://x.com/lottie.abc123.mjs"] }).includes("lottie"));
});

test("swiper por web component", () => {
  assert.ok(libsDe({ html: "<swiper-container><swiper-slide>1</swiper-slide></swiper-container>" }).includes("swiper"));
});

test("--parte inválida é recusada", () => {
  assert.deepEqual(lerParte("2/3"), [2, 3]);
  for (const s of ["2", "0/3", "4/3", "a/b"]) assert.throws(() => lerParte(s));
});
