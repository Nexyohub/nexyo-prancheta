#!/usr/bin/env node
// Copia o código público de cada site do índice (HTML, CSS e JS) para o acervo da Prancheta no SSD, com manifesto.
// Uso interno de estudo: nada daqui vai para página de cliente. Respeita o robots.txt de cada origem.
// Uso: node espelhar.mjs [--destino /Volumes/PortableSSD/prancheta-acervo] [--conexoes 8] [--limite N] [--so dominio] [--refazer-erros]
// Retoma: site com manifesto `ok` ou `erro` definitivo é pulado. Imagens, vídeos e fontes ficam só listados (URL).
import { readFileSync, writeFileSync, mkdirSync, existsSync, appendFileSync, renameSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { criarGuarda, UA } from "./coletar.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const MAX_HTML = 20 * 1024 * 1024;
const MAX_ARQUIVO = 25 * 1024 * 1024;
const MAX_SITE = 150 * 1024 * 1024;
const MAX_ARQUIVOS = 400;
const TEMPO_MS = 90000;
const MAX_SALTOS = 5;
const POR_SITE = 8;

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const DESTINO = arg("--destino", "/Volumes/PortableSSD/prancheta-acervo");
const CONEXOES = Number(arg("--conexoes", 8));
const LIMITE = Number(arg("--limite", Infinity));
const SO = arg("--so", null);
const REFAZER_ERROS = args.includes("--refazer-erros");

const sha = (b) => createHash("sha256").update(b).digest("hex");
const pastaDo = (dominio) => join(DESTINO, "sites", dominio.replace(/[^a-z0-9.-]/gi, "_"));

/** URLs de código (CSS/JS) e de mídia citadas no HTML. */
export function refsDoHtml(html, base) {
  const codigo = new Set(), midia = new Set();
  const abs = (u) => { try { const x = new URL(u.replace(/&amp;/g, "&"), base); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0], href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href) continue;
    const rel = (/\brel\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1] ?? "").toLowerCase();
    const u = abs(href); if (!u) continue;
    const ehCodigo = /\.(css|m?js)(\?|#|$)/i.test(new URL(u).pathname + "") || /\bas\s*=\s*["'](script|style)["']/i.test(tag);
    if (/stylesheet|modulepreload/.test(rel) || (/preload|prefetch/.test(rel) && ehCodigo)) codigo.add(u);
    else if (/icon|preload/.test(rel)) midia.add(u);
  }
  for (const m of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) { const u = abs(m[1]); if (u) codigo.add(u); }
  for (const m of html.matchAll(/\b(?:src|data-src|poster)\s*=\s*["']([^"']+\.(?:png|jpe?g|webp|avif|gif|svg|mp4|webm|mov)(?:\?[^"']*)?)["']/gi)) { const u = abs(m[1]); if (u) midia.add(u); }
  for (const m of html.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) { const u = abs(m[1]); if (u) midia.add(u); }
  return { codigo: [...codigo], midia: [...midia] };
}

/** `@import` e `url()` de uma folha CSS. */
export function refsDoCss(css, base) {
  const codigo = new Set(), midia = new Set();
  const abs = (u) => { try { const x = new URL(u, base); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };
  for (const m of css.matchAll(/@import\s+(?:url\()?\s*["']?([^"')\s;]+)/gi)) { const u = abs(m[1]); if (u) codigo.add(u); }
  for (const m of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) { if (!m[1].startsWith("data:")) { const u = abs(m[1]); if (u) midia.add(u); } }
  return { codigo: [...codigo], midia: [...midia] };
}

/** Imports estáticos e dinâmicos relativos de um módulo JS (os chunks do Framer se chamam assim). */
export function refsDoJs(js, base) {
  const codigo = new Set();
  for (const m of js.matchAll(/(?:\bimport\s*(?:[\w*{}\s,$]+from\s*)?|\bimport\s*\()\s*["'](\.{1,2}\/[^"']+\.m?js|https?:\/\/[^"']+\.m?js)["']/g)) {
    try { codigo.add(new URL(m[1], base).href); } catch { /* ignora */ }
  }
  return { codigo: [...codigo], midia: [] };
}

async function lerAte(resp, max) {
  const partes = []; let total = 0, truncado = false;
  const leitor = resp.body?.getReader();
  if (!leitor) return { buf: Buffer.alloc(0), truncado };
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    if (total + value.length > max) { partes.push(value.slice(0, max - total)); truncado = true; await leitor.cancel().catch(() => {}); break; }
    partes.push(value); total += value.length;
  }
  return { buf: Buffer.concat(partes), truncado };
}

const descartar = (r) => r.body?.cancel().catch(() => {});

export const erroTransitorio = (erro) => typeof erro === "string" && (["timeout", "rede", "corpo", "robots", "http-429"].includes(erro) || /^http-5\d\d$/.test(erro));

async function pedir(url, pode, aceitar) {
  let atual = url;
  for (let salto = 0; salto <= MAX_SALTOS; salto++) {
    const liberado = await pode(atual);
    if (liberado === "falha") return { erro: "robots" };
    if (!liberado) return { erro: "robots-proibe" };
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), TEMPO_MS);
    let r;
    try { r = await fetch(atual, { redirect: "manual", signal: ctl.signal, headers: { "user-agent": UA, accept: aceitar } }); }
    catch (e) { clearTimeout(t); return { erro: e.name === "AbortError" ? "timeout" : "rede" }; }
    if (r.status >= 300 && r.status < 400) {
      clearTimeout(t);
      await descartar(r);
      const loc = r.headers.get("location");
      if (!loc) return { erro: "redirect-sem-destino" };
      const dest = new URL(loc, atual);
      const raiz = (h) => h.replace(/^www\./, "");
      if (raiz(dest.host) !== raiz(new URL(atual).host) && salto === 0 && aceitar.startsWith("text/html")) return { erro: "redirect-externo", destino: dest.href };
      atual = dest.href; continue;
    }
    if (!r.ok) { clearTimeout(t); await descartar(r); return { erro: `http-${r.status}` }; }
    try { const { buf, truncado } = await lerAte(r, aceitar.startsWith("text/html") ? MAX_HTML : MAX_ARQUIVO); clearTimeout(t); return { buf, truncado, final: atual, tipo: r.headers.get("content-type") ?? "" }; }
    catch { clearTimeout(t); await descartar(r); return { erro: "corpo" }; }
  }
  return { erro: "redirect-em-excesso" };
}

const nomeDoArquivo = (url, buf) => {
  const p = new URL(url).pathname.split("/").pop() || "index";
  const ext = /\.(css|m?js)$/i.exec(p)?.[0] ?? "";
  return `${sha(buf).slice(0, 10)}-${p.replace(/[^a-z0-9._-]/gi, "_").slice(0, 80)}${ext && !p.endsWith(ext) ? ext : ""}`;
};

async function espelharSite(site, pode) {
  const pasta = pastaDo(site.dominio);
  const man = { dominio: site.dominio, url: site.url, fonte: site.fonte, id: site.id, titulo: site.titulo, quando: new Date().toISOString(), estado: "ok", erro: null, html: null, arquivos: [], midia: [], bytes: 0 };
  const h = await pedir(site.url, pode, "text/html,application/xhtml+xml");
  if (h.erro) return { ...man, estado: "erro", erro: h.erro, destino: h.destino ?? null };
  mkdirSync(join(pasta, "arquivos"), { recursive: true });
  const html = h.buf.toString("utf8");
  writeFileSync(join(pasta, "index.html"), h.buf);
  man.html = { url: h.final, bytes: h.buf.length, sha256: sha(h.buf), truncado: h.truncado };
  man.bytes = h.buf.length;
  const midia = new Set();
  const fila = [];
  const vistos = new Set();
  const enfileirar = (refs) => { for (const u of refs.codigo) if (!vistos.has(u)) { vistos.add(u); fila.push(u); } for (const u of refs.midia) midia.add(u); };
  enfileirar(refsDoHtml(html, h.final));
  let pedidos = 0;
  const cabe = () => pedidos < MAX_ARQUIVOS && man.bytes < MAX_SITE;
  async function baixador() {
    while (fila.length && cabe()) {
      const url = fila.shift();
      pedidos++;
      const r = await pedir(url, pode, "*/*");
      if (r.erro) { man.arquivos.push({ url, erro: r.erro }); continue; }
      const ehCss = /css/.test(r.tipo) || /\.css(\?|$)/i.test(url);
      const ehJs = /javascript|ecmascript/.test(r.tipo) || /\.m?js(\?|$)/i.test(url);
      if (!ehCss && !ehJs) { midia.add(url); continue; }
      const arquivo = nomeDoArquivo(url, r.buf);
      writeFileSync(join(pasta, "arquivos", arquivo), r.buf);
      man.arquivos.push({ url, tipo: ehCss ? "css" : "js", bytes: r.buf.length, sha256: sha(r.buf), arquivo, truncado: r.truncado });
      man.bytes += r.buf.length;
      const texto = r.buf.toString("utf8");
      enfileirar(ehCss ? refsDoCss(texto, r.final) : refsDoJs(texto, r.final));
    }
  }
  // Ondas: os 8 baixadores esvaziam a fila; o que eles acharam entra na próxima onda.
  while (fila.length && cabe()) await Promise.all(Array.from({ length: POR_SITE }, baixador));
  man.pendentes = fila.length;
  man.midia = [...midia];
  return man;
}

function sitesDoIndice() {
  const vistos = new Set();
  return readFileSync(join(AQUI, "dados", "indice.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l))
    .filter((s) => s.dominio && s.url && !vistos.has(s.dominio) && vistos.add(s.dominio))
    .map((s) => ({ dominio: s.dominio, url: s.url, fonte: s.fonte, id: s.id, titulo: s.titulo }));
}

async function principal() {
  mkdirSync(join(DESTINO, "sites"), { recursive: true });
  let sites = sitesDoIndice();
  if (SO) sites = sites.filter((s) => s.dominio === SO);
  const manifestoDe = (s) => { try { return JSON.parse(readFileSync(join(pastaDo(s.dominio), "manifesto.json"), "utf8")); } catch { return null; } };
  const feitos = (s) => {
    if (!existsSync(join(pastaDo(s.dominio), "manifesto.json"))) return false;
    if (!REFAZER_ERROS) return true;
    const m = manifestoDe(s);
    return !(m && m.estado === "erro" && erroTransitorio(m.erro));
  };
  const pendentes = sites.filter((s) => !feitos(s)).slice(0, LIMITE);
  const log = join(DESTINO, "espelhar.log.jsonl");
  console.log(JSON.stringify({ total: sites.length, jaFeitos: sites.length - sites.filter((s) => !feitos(s)).length, agora: pendentes.length }));
  const pode = criarGuardaTolerante();
  let i = 0, ok = 0, erro = 0;
  async function trabalhador() {
    while (i < pendentes.length) {
      const s = pendentes[i++];
      let man;
      try { man = await espelharSite(s, pode); } catch (e) { man = { dominio: s.dominio, url: s.url, estado: "erro", erro: `excecao: ${String(e?.message).slice(0, 120)}` }; }
      const pasta = pastaDo(s.dominio);
      mkdirSync(pasta, { recursive: true });
      writeFileSync(join(pasta, "manifesto.json.tmp"), JSON.stringify(man, null, 1));
      renameSync(join(pasta, "manifesto.json.tmp"), join(pasta, "manifesto.json"));
      appendFileSync(log, JSON.stringify({ dominio: s.dominio, estado: man.estado, erro: man.erro, bytes: man.bytes ?? 0, arquivos: man.arquivos?.length ?? 0 }) + "\n");
      man.estado === "ok" ? ok++ : erro++;
      if ((ok + erro) % 50 === 0) console.log(`${ok + erro}/${pendentes.length} ok=${ok} erro=${erro}`);
    }
  }
  await Promise.all(Array.from({ length: CONEXOES }, trabalhador));
  console.log(JSON.stringify({ fim: true, ok, erro }));
}

/** Robots indisponível numa CDN de arquivo não derruba o site inteiro: vira erro só daquele arquivo ("falha", transitório); `false` é proibição de fato. */
function criarGuardaTolerante() {
  const buscar = (url, opcoes = {}) => fetch(url, { ...opcoes, signal: AbortSignal.timeout(45000) });
  const guarda = criarGuarda({ buscar });
  return async (url) => { try { return await guarda(url); } catch { return "falha"; } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) principal();
