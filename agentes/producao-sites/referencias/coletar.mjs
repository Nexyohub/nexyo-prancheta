#!/usr/bin/env node
// Coleta as galerias e grava dados/<fonte>.jsonl (um Site por linha, ordenado por id).
// Uso: node coletar.mjs framer|dark [--de-arquivo <json|html>]
import { readFileSync, writeFileSync, mkdirSync, renameSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { normalizarFramer, normalizarDark, dedupe, extrairDarkDoHtml, podeBuscar } from "./lib.mjs";

export const UA = "Mozilla/5.0 (compatible; NexyoPrancheta/1.0; referencia de design)";
const FRAMER = "https://www.framer.com/creators/api/unified/resources/?limit=64&type=site";
const DARK = "https://www.dark.design/";
const ESPERAS = [5000, 10000, 20000];
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX_SALTOS = 5;

/** Robots.txt de uma origem: "" se 404; lança se 5xx ou rede (RFC 9309). */
async function robotsDe(origin, buscar) {
  try {
    const r = await buscar(`${origin}/robots.txt`, { headers: { "user-agent": UA, accept: "text/plain,*/*" } });
    if (r.ok) return await r.text();
    if (r.status >= 500) throw new Error(`HTTP ${r.status}`);
    return "";
  } catch (e) {
    throw new Error(`robots de ${origin} indisponível (${e.message}): coleta abortada`);
  }
}

/** Guarda: async (url) => true/false, com o robots.txt de cada origem lido uma vez. */
export function criarGuarda({ buscar = fetch } = {}) {
  const cache = new Map();
  return async (url) => {
    const u = new URL(url);
    if (!cache.has(u.origin)) cache.set(u.origin, robotsDe(u.origin, buscar));
    return podeBuscar(await cache.get(u.origin), u.pathname + u.search);
  };
}

/** Pede a URL com redirect manual: só segue salto no mesmo host e permitido pelo robots; senão aborta. */
export async function buscarComRobots(url, tipo, { pode, buscar = fetch } = {}) {
  let atual = url;
  for (let salto = 0; salto <= MAX_SALTOS; salto++) {
    if (pode && !(await pode(atual))) throw new Error(`robots proíbe ${atual}: coleta abortada`);
    const r = await buscar(atual, { redirect: "manual", headers: { "user-agent": UA, accept: tipo === "json" ? "application/json" : "text/html" } });
    if (r.status < 300 || r.status >= 400) return r;
    const loc = r.headers?.get?.("location");
    if (!loc) throw new Error(`redirect sem destino em ${atual}: coleta abortada`);
    const dest = new URL(loc, atual);
    if (dest.host !== new URL(atual).host) throw new Error(`redirect para outro host (${dest.host}): coleta abortada`);
    atual = dest.href;
  }
  throw new Error(`redirect em excesso a partir de ${url}: coleta abortada`);
}

/** 429/5xx: espera crescente (5, 10, 20 s), no máximo 3 retentativas; outros erros HTTP falham na hora. */
export async function pedirComRetentativa(fazer, { espera: esp = espera } = {}) {
  for (let t = 0; ; t++) {
    const r = await fazer();
    if (r.ok) return r;
    const repetivel = r.status === 429 || r.status >= 500;
    if (!repetivel || t >= ESPERAS.length) throw new Error(`HTTP ${r.status}`);
    await esp(ESPERAS[t]);
  }
}

async function pegar(url, tipo, pode) {
  const r = await pedirComRetentativa(() => buscarComRobots(url, tipo, { pode }));
  return tipo === "json" ? r.json() : r.text();
}

/** Formato conhecido: { data: [...], pagination: { next: string|null } }. Qualquer desvio aborta. */
export async function framerAoVivo({ pode, buscar = (u) => pedirComRetentativa(() => buscarComRobots(u, "json", { pode })), espera: esp = espera, maxPaginas = 500 } = {}) {
  const itens = [];
  const vistos = new Set();
  let url = FRAMER;
  for (let pagina = 1; url; pagina++) {
    if (pagina > maxPaginas) throw new Error(`teto de ${maxPaginas} páginas atingido sem fim da paginação`);
    if (pode && !(await pode(url))) throw new Error(`robots proíbe ${url}: coleta abortada na página ${pagina}`);
    const j = await (await buscar(url)).json();
    if (!Array.isArray(j?.data) || typeof j.pagination !== "object" || j.pagination === null) throw new Error(`formato inesperado na página ${pagina}`);
    const prox = j.pagination.next;
    if (prox !== null && typeof prox !== "string") throw new Error(`formato inesperado: pagination.next não é string na página ${pagina}`);
    const novos = j.data.filter((x) => !vistos.has(String(x.id)));
    if (j.data.length && !novos.length) throw new Error(`página ${pagina} só trouxe ids repetidos (paginação presa)`);
    for (const x of j.data) vistos.add(String(x.id));
    itens.push(...novos);
    url = prox && j.data.length ? `${FRAMER}&after=${encodeURIComponent(prox)}&page=${pagina + 1}` : null;
    if (url) await esp(1000);
  }
  return itens;
}

/** URLs que a coleta de cada galeria pode montar (a paginação acrescenta `after` e `page`). */
export function urlsDaColeta(fonte) {
  if (fonte === "framer") return [FRAMER, `${FRAMER}&after=x&page=2`];
  if (fonte === "dark") return [DARK];
  return [];
}

/** Consulta o robots.txt da galeria; lança se não puder buscar (proibido, 5xx ou rede: RFC 9309). */
export async function verificarRobots(fonte, { buscar = fetch } = {}) {
  const urls = urlsDaColeta(fonte).map((u) => new URL(u));
  for (const origin of new Set(urls.map((u) => u.origin))) {
    const txt = await robotsDe(origin, buscar);
    for (const u of urls.filter((x) => x.origin === origin))
      if (!podeBuscar(txt, u.pathname + u.search)) throw new Error(`robots de ${origin} proíbe ${u.pathname + u.search}: coleta abortada`);
  }
}

const fontes = {
  framer: {
    bruto: async (arq, pode) => (arq ? JSON.parse(readFileSync(arq, "utf8")) : framerAoVivo({ pode })),
    normalizar: normalizarFramer,
  },
  dark: {
    bruto: async (arq, pode) => {
      if (arq && arq.endsWith(".json")) return JSON.parse(readFileSync(arq, "utf8"));
      return extrairDarkDoHtml(arq ? readFileSync(arq, "utf8") : await pegar(DARK, "texto", pode));
    },
    normalizar: normalizarDark,
  },
};

/** Ordena por id: numericamente quando todos os ids são numéricos, senão como texto. */
export function ordenarPorId(sites) {
  const num = sites.every((s) => /^\d+$/.test(s.id));
  return [...sites].sort((a, b) => (num ? Number(a.id) - Number(b.id) : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Grava em arquivo temporário e renomeia; recusa 0 linhas ou menos de 90% do arquivo atual. */
export function gravarSeguro(arquivo, sites) {
  if (!sites.length) throw new Error("coleta vazia (0 linhas): arquivo atual preservado");
  if (existsSync(arquivo)) {
    const atual = readFileSync(arquivo, "utf8").split("\n").filter(Boolean).length;
    if (sites.length < atual * 0.9) throw new Error(`coleta com ${sites.length} linhas, menos de 90% das ${atual} atuais: arquivo preservado`);
  }
  const tmp = `${arquivo}.tmp-${process.pid}`;
  writeFileSync(tmp, sites.map((s) => JSON.stringify(s)).join("\n") + "\n");
  renameSync(tmp, arquivo);
}

async function main(argv) {
  const fonte = argv[0];
  if (!fontes[fonte]) { console.error("uso: node coletar.mjs framer|dark [--de-arquivo <arquivo>]"); process.exit(2); }
  const i = argv.indexOf("--de-arquivo");
  const arq = i >= 0 ? argv[i + 1] : null;
  if (i >= 0 && !arq) { console.error("--de-arquivo pede um caminho"); process.exit(2); }
  if (!arq) await verificarRobots(fonte);
  const bruto = await fontes[fonte].bruto(arq, criarGuarda());
  const sites = ordenarPorId(dedupe(bruto.map(fontes[fonte].normalizar)))
  const dir = fileURLToPath(new URL("./dados/", import.meta.url));
  mkdirSync(dir, { recursive: true });
  gravarSeguro(`${dir}${fonte}.jsonl`, sites);
  console.log(`${fonte}: ${bruto.length} brutos -> ${sites.length} únicos em dados/${fonte}.jsonl`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
