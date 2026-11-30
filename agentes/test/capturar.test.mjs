import { test } from "node:test";
import assert from "node:assert/strict";
import { TELAS, ESPERA_MS, ALTURA_MAXIMA, nomeDoPrint, alturaDoPrint, quaseUmaCor, faltando, dominiosPedidos, melhorTentativa } from "../producao-sites/referencias/capturar.mjs";

test("duas telas: desktop 1440 e celular 390", () => {
  assert.deepEqual(TELAS.map((t) => t.largura), [1440, 390]);
  assert.equal(TELAS.find((t) => t.largura === 390).celular, true);
});

test("o nome do print segue a largura e a espera não depende do load", () => {
  assert.equal(nomeDoPrint(1440), "print-1440.jpg");
  assert.equal(nomeDoPrint(390, true), "print-390-inteiro.jpg");
  assert.ok(ESPERA_MS >= 1000 && ESPERA_MS <= 15000);
});

test("a altura do print inteiro vai da dobra até o teto de 12.000", () => {
  assert.equal(ALTURA_MAXIMA, 12000);
  assert.equal(alturaDoPrint(5321.4, 900), 5322);
  assert.equal(alturaDoPrint(40000, 900), 12000);
  assert.equal(alturaDoPrint(0, 844), 844);
});

test("só acima de 80% de uma cor o print é refeito", () => {
  assert.equal(quaseUmaCor(0.8), false);
  assert.equal(quaseUmaCor(0.801), true);
});

test("retomada: os prints antigos da dobra não contam como print inteiro", () => {
  const temDobra = new Set(["print-1440.jpg", "print-390.jpg"]);
  assert.deepEqual(faltando((n) => temDobra.has(n)).map((f) => [f.tela.largura, f.dobra, f.inteiro]), [[1440, false, true], [390, false, true]]);
  const tudo = new Set([...temDobra, "print-1440-inteiro.jpg", "print-390-inteiro.jpg"]);
  assert.deepEqual(faltando((n) => tudo.has(n)), []);
});

test("retomada: --telas limita o que é cobrado, e site novo pede dobra e inteiro", () => {
  assert.deepEqual(faltando(() => false, [390]).map((f) => [f.tela.largura, f.dobra, f.inteiro]), [[390, true, true]]);
});

test("--so aceita vários domínios por vírgula", () => {
  assert.equal(dominiosPedidos(null), null);
  assert.deepEqual([...dominiosPedidos("a.com, b.com,")], ["a.com", "b.com"]);
});

test("fica a tentativa com menos cor única; empate fica com a mais alta", () => {
  const a = { umaCor: 0.99, altura: 900 }, b = { umaCor: 0.85, altura: 5000 };
  assert.equal(melhorTentativa(a, b), b);
  assert.equal(melhorTentativa(b, a), b);
  assert.equal(melhorTentativa({ umaCor: 0.9, altura: 900 }, b), b);
  assert.equal(melhorTentativa(a, null), a);
});

// --- L2-L4 (revisão do Prisma, 28/11): sandbox, status HTTP de erro e teto do site ---
import { opcoesDoChrome, abrirChrome, conferirStatus, comTeto, gravar } from "../producao-sites/referencias/capturar.mjs";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { execFile } from "node:child_process";

test("L2: o Chrome abre com sandbox ligado", () => {
  assert.equal(opcoesDoChrome("/x").chromiumSandbox, true);
  assert.ok(!opcoesDoChrome("/x").args.includes("--no-sandbox"));
});

test("L2: se o Chrome não sobe com sandbox, para com erro claro e não tenta sem sandbox", async () => {
  const chamadas = [];
  const falso = { launch: async (o) => { chamadas.push(o); throw new Error("Chromium sandboxing failed!"); } };
  await assert.rejects(abrirChrome(falso, "/x"), /não subiu com sandbox.*VM ou contêiner sem credenciais/);
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0].chromiumSandbox, true);
});

test("L3: status HTTP >= 400 vira erro; 2xx/3xx e resposta nula passam", () => {
  assert.throws(() => conferirStatus({ status: () => 404 }), /http-404/);
  assert.throws(() => conferirStatus({ status: () => 500 }), /http-500/);
  conferirStatus({ status: () => 200 });
  conferirStatus({ status: () => 304 });
  conferirStatus(null);
});

test("L4: captura abandonada no teto não grava depois do teto", async () => {
  const pasta = mkdtempSync(join(tmpdir(), "capturar-teto-"));
  try {
    const saida = join(pasta, "print-1440-inteiro.jpg");
    let erroDaAbandonada = null;
    const r = await comTeto(async (controle) => {
      await new Promise((ok) => setTimeout(ok, 80));
      try { gravar(saida, Buffer.from("x"), controle); } catch (e) { erroDaAbandonada = e; }
      return { ok: true };
    }, 10);
    assert.equal(r, null);
    await new Promise((ok) => setTimeout(ok, 150));
    assert.equal(existsSync(saida), false);
    assert.equal(existsSync(`${saida}.parcial`), false);
    assert.match(String(erroDaAbandonada?.message), /abandonado-no-teto/);
    // Dentro do prazo, grava normalmente.
    const r2 = await comTeto(async (controle) => { gravar(saida, Buffer.from("y"), controle); return { ok: true }; }, 1000);
    assert.deepEqual(r2, { ok: true });
    assert.equal(readFileSync(saida, "utf8"), "y");
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});

// Ponta a ponta com o Chrome de verdade e páginas locais (127.0.0.1, sem rede externa).
// Pula se não houver Chrome (CAPTURAR_CHROME) ou playwright-core instalado.
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "../producao-sites/referencias/capturar.mjs");
const CHROME_TESTE = [process.env.CAPTURAR_CHROME,
  `${process.env.HOME}/.hermes/tools/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`,
].find((c) => c && existsSync(c));
let chromium = null;
try { ({ chromium } = await import("playwright-core")); } catch {}
const semChrome = !CHROME_TESTE || !chromium ? "sem Chrome ou playwright-core nesta máquina" : false;

function rodar(destino, extra = []) {
  return new Promise((ok, falha) => execFile(process.execPath, [SCRIPT, "--destino", destino, "--chrome", CHROME_TESTE, "--paralelos", "2", ...extra],
    { timeout: 240000 }, (e, stdout, stderr) => (e ? falha(Object.assign(e, { stdout, stderr })) : ok(stdout))));
}

test("L2 de verdade: o processo do Chrome sobe sem --no-sandbox", { skip: semChrome, timeout: 60000 }, async () => {
  const nav = await abrirChrome(chromium, CHROME_TESTE);
  try {
    const p = await (await nav.newContext()).newPage();
    await p.goto("chrome://version");
    const linha = await p.locator("#command_line").innerText();
    assert.ok(linha.length > 0);
    assert.ok(!linha.includes("--no-sandbox"), linha);
  } finally {
    await nav.close();
  }
});

test("L2+L3 de verdade: 3 sites com sandbox gravam; 404 e 500 não gravam e a 2ª rodada repete só eles", { skip: semChrome, timeout: 600000 }, async () => {
  const destino = mkdtempSync(join(tmpdir(), "capturar-e2e-"));
  const pagina = (cor) => `<!doctype html><html><body style="margin:0"><div style="height:1800px;background:linear-gradient(${cor},#fff)"><h1>site ${cor}</h1>${"<p>texto</p>".repeat(40)}</div></body></html>`;
  const servidor = createServer((req, res) => {
    const [, codigo] = req.url.match(/^\/(\d+)\//) ?? [];
    res.writeHead(Number(codigo ?? 200), { "content-type": "text/html" });
    res.end(pagina(codigo ? "#c00" : `#${req.url.slice(1, 4) || "08f"}`));
  });
  await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  const sites = { "a.test": `${base}/0a8/`, "b.test": `${base}/a80/`, "c.test": `${base}/80a/`, "e404.test": `${base}/404/`, "e500.test": `${base}/500/` };
  try {
    for (const [dominio, url] of Object.entries(sites)) {
      mkdirSync(join(destino, "sites", dominio), { recursive: true });
      writeFileSync(join(destino, "sites", dominio, "manifesto.json"), JSON.stringify({ dominio, estado: "ok", html: { url } }));
    }
    const saida1 = await rodar(destino);
    assert.match(saida1, /"agora":5/);
    assert.match(saida1, /"ok":3,"erro":2/);
    for (const d of ["a.test", "b.test", "c.test"]) {
      assert.deepEqual(readdirSync(join(destino, "sites", d)).filter((n) => n.endsWith(".jpg")).sort(),
        ["print-1440-inteiro.jpg", "print-1440.jpg", "print-390-inteiro.jpg", "print-390.jpg"], d);
    }
    for (const d of ["e404.test", "e500.test"]) {
      assert.deepEqual(readdirSync(join(destino, "sites", d)).filter((n) => /\.jpg|\.parcial/.test(n)), [], d);
    }
    const log = readFileSync(join(destino, "prints.log.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(log.find((l) => l.dominio === "e404.test").erro, "http-404");
    assert.equal(log.find((l) => l.dominio === "e500.test").erro, "http-500");
    assert.equal(log.find((l) => l.dominio === "a.test").ok, true);
    const saida2 = await rodar(destino);
    assert.match(saida2, /"agora":2/);
    assert.match(saida2, /"ok":0,"erro":2/);
  } finally {
    servidor.close();
    rmSync(destino, { recursive: true, force: true });
  }
});

test("L4 de verdade: no teto do site o log diz teto-do-site e nenhum JPG aparece depois", { skip: semChrome, timeout: 120000 }, async () => {
  const destino = mkdtempSync(join(tmpdir(), "capturar-teto-e2e-"));
  const servidor = createServer((req, res) => { res.writeHead(200, { "content-type": "text/html" }); res.end(`<!doctype html><body><h1>lento</h1>${"<p>x</p>".repeat(200)}</body>`); });
  await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
  try {
    mkdirSync(join(destino, "sites", "lento.test"), { recursive: true });
    writeFileSync(join(destino, "sites", "lento.test", "manifesto.json"), JSON.stringify({ dominio: "lento.test", estado: "ok", html: { url: `http://127.0.0.1:${servidor.address().port}/` } }));
    // 4 s: a 1ª dobra sai (~2,5 s), o inteiro fica no meio e é abandonado.
    const saida = await rodar(destino, ["--teto-site-ms", "4000", "--telas", "1440"]);
    assert.match(saida, /"ok":0,"erro":1/);
    const log = readFileSync(join(destino, "prints.log.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(log.at(-1).erro, "teto-do-site");
    await new Promise((ok) => setTimeout(ok, 3000));
    assert.equal(existsSync(join(destino, "sites", "lento.test", "print-1440-inteiro.jpg")), false);
  } finally {
    servidor.close();
    rmSync(destino, { recursive: true, force: true });
  }
});
