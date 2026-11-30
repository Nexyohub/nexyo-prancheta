#!/usr/bin/env node
// Tira os prints (1440 e 390 de largura) de cada site espelhado no acervo da Prancheta, com o Chrome local via Playwright:
// a primeira dobra (print-<largura>.jpg) e o site inteiro (print-<largura>-inteiro.jpg, até 12.000 px de altura).
// Uso interno de estudo: as imagens não vão para git nem para página de cliente.
// Uso: node capturar.mjs [--destino /Volumes/PortableSSD/prancheta-acervo] [--paralelos 4] [--limite N] [--so a.com,b.com] [--telas 1440,390] [--chrome <caminho>] [--teto-site-ms 420000]
// Retoma por arquivo: cada JPG que falta é tirado; o que já existe (inclusive os antigos da dobra) não é tocado.
// Segurança: o Chrome abre COM sandbox (roda o JS de sites de terceiros). Se não subir assim, o script para com erro:
// rode numa VM ou contêiner sem credenciais, nunca desligando o sandbox.
// Página com status HTTP >= 400 é erro e não grava JPG; a rodada seguinte tenta de novo.
// A dobra sai ESPERA_MS depois do load (ou de 20 s), sem depender dele: sob carga, o JS de site Framer leva 10-20 s
// até o DOMContentLoaded e o `--screenshot` da linha de comando do Chrome nunca termina.
// O inteiro rola a página devagar (lazy-load e animação de entrada), espera a rede parar, volta ao topo e captura.
// Se mais de 80% dele for de uma cor só, é refeito com espera maior e marcado em prints.log.jsonl.
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync, appendFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const TELAS = [
  { largura: 1440, altura: 900, celular: false },
  { largura: 390, altura: 844, celular: true },
];
export const ESPERA_MS = 2500;
export const QUASE_VAZIO = 12000;
export const TETO_SITE_MS = 420000;
export const TEMPO_MS = 30000;
export const ALTURA_MAXIMA = 12000;
export const LIMITE_UMA_COR = 0.8;
// Ritmo da rolagem: a segunda é a de quem saiu quase de uma cor só.
export const RITMOS = [
  { pausaMs: 250, assentarMs: 2500, redeMs: 10000 },
  { pausaMs: 800, assentarMs: 8000, redeMs: 20000 },
];

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const DESTINO = arg("--destino", "/Volumes/PortableSSD/prancheta-acervo");
const PARALELOS = Number(arg("--paralelos", 4));
const LIMITE = Number(arg("--limite", Infinity));
const SO = dominiosPedidos(arg("--so", null));
const SO_LARGURAS = arg("--telas", null)?.split(",").map(Number) ?? null;
if (SO_LARGURAS && !SO_LARGURAS.every((l) => TELAS.some((t) => t.largura === l))) { console.error(`--telas aceita 1440 e/ou 390 separados por vírgula, veio "${arg("--telas")}"`); process.exit(2); }
const TETO_SITE = Number(arg("--teto-site-ms", TETO_SITE_MS));
const CHROME = arg("--chrome", `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`);

const pastaDo = (dominio) => join(DESTINO, "sites", dominio.replace(/[^a-z0-9.-]/gi, "_"));
export const nomeDoPrint = (largura, inteiro = false) => `print-${largura}${inteiro ? "-inteiro" : ""}.jpg`;
export const alturaDoPrint = (alturaPagina, alturaTela) => Math.min(ALTURA_MAXIMA, Math.max(alturaTela, Math.ceil(alturaPagina)));
export const quaseUmaCor = (fracao) => fracao > LIMITE_UMA_COR;
export function dominiosPedidos(texto) { return texto ? new Set(texto.split(",").map((d) => d.trim()).filter(Boolean)) : null; }

/** O que falta tirar, por tela. O print inteiro tem critério próprio: ter a dobra não dispensa o inteiro. */
export function faltando(existe, larguras = null) {
  return TELAS.filter((t) => !larguras || larguras.includes(t.largura))
    .map((tela) => ({ tela, dobra: !existe(nomeDoPrint(tela.largura)), inteiro: !existe(nomeDoPrint(tela.largura, true)) }))
    .filter((f) => f.dobra || f.inteiro);
}

export function melhorTentativa(a, b) {
  if (!a || !b) return a ?? b;
  if (Math.abs(a.umaCor - b.umaCor) > 0.01) return a.umaCor < b.umaCor ? a : b;
  return b.altura > a.altura ? b : a;
}

/** Opções do Chrome: sandbox sempre ligado (o padrão do Playwright é desligado, com --no-sandbox). */
export const opcoesDoChrome = (executablePath) => ({ executablePath, headless: true, chromiumSandbox: true, args: ["--disable-gpu", "--hide-scrollbars", "--mute-audio"] });

export async function abrirChrome(chromium, executablePath) {
  try {
    return await chromium.launch(opcoesDoChrome(executablePath));
  } catch (e) {
    throw new Error(`O Chrome não subiu com sandbox (${primeiraLinha(e)}). Não desligue o sandbox: rode em VM ou contêiner sem credenciais.`);
  }
}

/** Status HTTP de erro (>= 400) não conta como página: vira erro e nenhum JPG é gravado. */
export function conferirStatus(resposta) {
  const status = resposta?.status?.();
  if (status >= 400) throw new Error(`http-${status}`);
}

/**
 * Roda a captura com teto. No teto, o controle fica abandonado ANTES de a promessa resolver (e antes do log),
 * então a captura que seguir rodando não grava mais nada (gravar() confere o controle).
 */
export function comTeto(captura, ms) {
  const controle = { abandonado: false };
  let relogio;
  const teto = new Promise((ok) => { relogio = setTimeout(() => { controle.abandonado = true; ok(null); }, ms); });
  const trabalho = captura(controle);
  trabalho.catch(() => {});
  return Promise.race([trabalho, teto]).finally(() => clearTimeout(relogio));
}

// Grava por arquivo temporário: rodada interrompida não deixa JPG pela metade contando como feito.
// Captura abandonada no teto do site não grava (o log já disse teto-do-site).
export function gravar(saida, buf, controle = null) {
  if (controle?.abandonado) throw new Error("abandonado-no-teto");
  writeFileSync(`${saida}.parcial`, buf);
  renameSync(`${saida}.parcial`, saida);
}

const comPrazo = (promessa, ms, motivo) => {
  let relogio;
  return Promise.race([promessa, new Promise((_, rej) => { relogio = setTimeout(() => rej(new Error(motivo)), ms); })]).finally(() => clearTimeout(relogio));
};

async function tirar(cdp, extra = {}) {
  const { data } = await comPrazo(cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 70, captureBeyondViewport: false, ...extra }), TEMPO_MS, "print-timeout");
  return Buffer.from(data, "base64");
}

/** Parte do print ocupada pela cor mais comum (amostra de pixels, 16 níveis por canal). Roda numa página em branco, fora do site. */
async function fracaoDeUmaCor(navegador, buf) {
  const ctx = await navegador.newContext();
  try {
    const p = await ctx.newPage();
    return await comPrazo(p.evaluate(async (b64) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const img = await createImageBitmap(new Blob([bytes], { type: "image/jpeg" }));
      const largura = Math.min(img.width, 360), altura = Math.max(1, Math.round((img.height * largura) / img.width));
      const tela = new OffscreenCanvas(largura, altura).getContext("2d");
      tela.imageSmoothingEnabled = false;
      tela.drawImage(img, 0, 0, largura, altura);
      const px = tela.getImageData(0, 0, largura, altura).data;
      const cores = new Map();
      for (let i = 0; i < px.length; i += 4) {
        const k = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4);
        cores.set(k, (cores.get(k) ?? 0) + 1);
      }
      return Math.max(...cores.values()) / (px.length / 4);
    }, buf.toString("base64")), TEMPO_MS, "analise-timeout");
  } finally {
    await ctx.close().catch(() => {});
  }
}

const alturaDaPagina = (p) => p.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0));

async function rolarAteOFim(p, tela, ritmo) {
  const passo = Math.round(tela.altura / 2);
  // A altura é relida a cada passo porque o carregamento preguiçoso faz a página crescer.
  for (let y = 0; y <= ALTURA_MAXIMA && y <= (await alturaDaPagina(p)); y += passo) {
    await p.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), y);
    await p.waitForTimeout(ritmo.pausaMs);
  }
  await p.waitForLoadState("networkidle", { timeout: ritmo.redeMs }).catch(() => {});
  await p.evaluate(async (ms) => {
    const imagens = [...document.images].filter((i) => i.currentSrc || i.src).map((i) => i.decode().catch(() => {}));
    await Promise.race([Promise.all(imagens), new Promise((ok) => setTimeout(ok, ms))]);
  }, ritmo.redeMs);
  await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await p.waitForTimeout(ritmo.assentarMs);
}

async function tirarInteiro(navegador, p, cdp, tela, ritmo) {
  await rolarAteOFim(p, tela, ritmo);
  const alturaPagina = await alturaDaPagina(p);
  const altura = alturaDoPrint(alturaPagina, tela.altura);
  const buf = await tirar(cdp, { captureBeyondViewport: true, clip: { x: 0, y: 0, width: tela.largura, height: altura, scale: 1 } });
  return { buf, altura, alturaPagina, umaCor: await fracaoDeUmaCor(navegador, buf) };
}

async function abrirPagina(navegador, url, t) {
  const ctx = await navegador.newContext({ viewport: { width: t.largura, height: t.altura }, isMobile: t.celular, hasTouch: t.celular, deviceScaleFactor: 1 });
  const fechar = () => Promise.race([ctx.close().catch(() => {}), new Promise((r) => setTimeout(r, 10000))]);
  try {
    const p = await ctx.newPage();
    conferirStatus(await p.goto(url, { waitUntil: "commit", timeout: TEMPO_MS }));
    await p.waitForLoadState("load", { timeout: 20000 }).catch(() => {});
    await p.waitForTimeout(ESPERA_MS);
    return { p, cdp: await ctx.newCDPSession(p), fechar };
  } catch (e) {
    await fechar();
    throw e;
  }
}

async function capturarSite(navegador, dominio, url, controle) {
  const pasta = pastaDo(dominio);
  const inteiros = {};
  try {
    for (const f of faltando((n) => existsSync(join(pasta, n)), SO_LARGURAS)) {
      const t = f.tela;
      let melhor = null, tentativas = 0, falha = null;
      for (const ritmo of RITMOS) {
        let pagina;
        try {
          pagina = await abrirPagina(navegador, url, t);
          if (f.dobra && tentativas === 0) {
            let buf = await tirar(pagina.cdp);
            if (buf.length < QUASE_VAZIO) { await pagina.p.waitForTimeout(6000); buf = await tirar(pagina.cdp); }
            gravar(join(pasta, nomeDoPrint(t.largura)), buf, controle);
          }
          if (!f.inteiro) break;
          tentativas++;
          melhor = melhorTentativa(melhor, await tirarInteiro(navegador, pagina.p, pagina.cdp, t, ritmo));
          if (!quaseUmaCor(melhor.umaCor)) break;
        } catch (e) {
          if (!melhor) throw e;
          falha = e;
        } finally {
          await pagina?.fechar();
        }
      }
      if (!f.inteiro) continue;
      gravar(join(pasta, nomeDoPrint(t.largura, true)), melhor.buf, controle);
      inteiros[t.largura] = {
        altura: melhor.altura,
        cortado: melhor.alturaPagina > ALTURA_MAXIMA,
        // Página que não passa de uma tela pode rolar dentro de um elemento: conferir o print.
        soUmaTela: melhor.alturaPagina <= t.altura,
        umaCor: Number(melhor.umaCor.toFixed(3)),
        refeito: tentativas > 1,
        marcado: quaseUmaCor(melhor.umaCor),
        ...(falha ? { falhaNaSegunda: primeiraLinha(falha) } : {}),
      };
    }
    return { dominio, ok: true, erro: null, inteiros };
  } catch (e) {
    return { dominio, ok: false, erro: primeiraLinha(e), inteiros };
  }
}

const primeiraLinha = (e) => String(e?.message ?? e).split("\n")[0].slice(0, 160);

async function principal() {
  if (!existsSync(CHROME)) { console.error(`Chrome não encontrado em ${CHROME}. Passe --chrome <caminho>.`); process.exit(2); }
  const { chromium } = await import("playwright-core");
  const raiz = join(DESTINO, "sites");
  mkdirSync(raiz, { recursive: true });
  const fila = [];
  for (const nome of readdirSync(raiz)) {
    const pasta = join(raiz, nome);
    let man;
    try { man = JSON.parse(readFileSync(join(pasta, "manifesto.json"), "utf8")); } catch { continue; }
    if (man.estado !== "ok" || !man.html?.url) continue;
    if (SO && !SO.has(man.dominio)) continue;
    if (!faltando((n) => existsSync(join(pasta, n)), SO_LARGURAS).length) continue;
    fila.push({ dominio: man.dominio, url: man.html.url });
  }
  const pendentes = fila.slice(0, LIMITE);
  const log = join(DESTINO, "prints.log.jsonl");
  console.log(JSON.stringify({ agora: pendentes.length }));
  const abrir = () => abrirChrome(chromium, CHROME);
  try { await (await abrir()).close(); } catch (e) { console.error(e.message); process.exit(2); }
  let i = 0, ok = 0, erro = 0;
  async function trabalhador() {
    let nav = await abrir(), feitos = 0;
    while (i < pendentes.length) {
      const s = pendentes[i++];
      if (!nav.isConnected() || ++feitos % 50 === 0) { await nav.close().catch(() => {}); nav = await abrir(); }
      let r = await comTeto((controle) => capturarSite(nav, s.dominio, s.url, controle), TETO_SITE);
      if (!r) { r = { dominio: s.dominio, ok: false, erro: "teto-do-site" }; await Promise.race([nav.close().catch(() => {}), new Promise((ok) => setTimeout(ok, 10000))]); nav = await abrir(); }
      appendFileSync(log, JSON.stringify(r) + "\n");
      r.ok ? ok++ : erro++;
      if ((ok + erro) % 50 === 0) console.log(`${ok + erro}/${pendentes.length} ok=${ok} erro=${erro}`);
    }
    await nav.close().catch(() => {});
  }
  await Promise.all(Array.from({ length: PARALELOS }, trabalhador));
  console.log(JSON.stringify({ fim: true, ok, erro }));
  process.exit(0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) principal();
