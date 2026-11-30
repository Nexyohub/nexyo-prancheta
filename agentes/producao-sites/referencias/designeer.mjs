#!/usr/bin/env node
// Coleta o designeer.xyz pela API pública (/api/catalog) e pelas versões .md (liberadas no robots.txt e no ai.txt).
// Saídas: dados/designeer.jsonl (portfólios no formato Site, a 3ª galeria) e dados/designeer-catalogo.jsonl (tudo).
// Uso: node designeer.mjs [--de <pasta com api-<coleção>.json e md/<caminho com __>.md>]
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dominioDe } from "./lib.mjs";
import { criarGuarda, UA } from "./coletar.mjs";

const BASE = "https://designeer.xyz";
const COLECOES = ["inspiration", "resources", "tools", "portfolios"];
const PAUSA_MS = 400;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/** Categoria do portfólio no Designeer -> categoria das galerias (a que `NICHOS` entende). */
export const CATEGORIA_DO_PORTFOLIO = {
  "portfolio-design": "portfolio-design",
  "portfolio-design-engineering": "portfolio-design",
  "portfolio-creative-development": "portfolio-design",
  "portfolio-founders-makers": "portfolio",
  "portfolio-development": "portfolio",
  "portfolio-studios": "agency",
};

export function hexParaHsl(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? "").trim());
  if (!m) return null;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  return { h: Math.round(((h * 60) + 360) % 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

/** Página .md do Designeer -> { titulo, resumo, tagline, campos, relacionados }. */
export function lerMd(md) {
  const linhas = String(md ?? "").split("\n");
  const titulo = (linhas.find((l) => l.startsWith("# ")) ?? "").slice(2).trim();
  const resumo = (linhas.find((l) => l.startsWith("> ")) ?? "").slice(2).trim();
  const iTabela = linhas.findIndex((l) => l.startsWith("| Field"));
  const antes = linhas.slice(0, iTabela < 0 ? linhas.length : iTabela);
  const tagline = antes.filter((l) => l.trim() && !/^(#|>|Canonical:|Last updated:)/.test(l)).join(" ").trim();
  const campos = {};
  for (const l of linhas) {
    const m = /^\| ([^|]+?) \| (.+?) \|$/.exec(l);
    if (m && m[1] !== "Field" && !/^-+$/.test(m[1])) campos[m[1]] = m[2];
  }
  const iRel = linhas.findIndex((l) => l.startsWith("## Related"));
  const relacionados = iRel < 0 ? [] : linhas.slice(iRel + 1).map((l) => /\]\(https:\/\/designeer\.xyz\/([^)]+)\)/.exec(l)?.[1]).filter(Boolean);
  return { titulo, resumo, tagline, campos, relacionados };
}

const link = (v) => /\]\(([^)]+)\)/.exec(v ?? "")?.[1] ?? null;
const textoDoLink = (v) => /\[([^\]]+)\]/.exec(v ?? "")?.[1] ?? v ?? null;
const paletaDe = (v) => (v ?? "").split(",").map((h) => h.trim().toLowerCase()).filter((h) => /^#[0-9a-f]{6}$/.test(h));

export function itemDoCatalogo(colecao, api, md) {
  const p = lerMd(md);
  return {
    fonte: "designeer",
    tipo: "listagem",
    colecao,
    id: api.id,
    slug: api.slug,
    titulo: api.name,
    url: api.url,
    dominio: dominioDe(api.url),
    categoria: api.category?.slug ?? null,
    categoriaNome: api.category?.name ?? null,
    tagline: api.tagline ?? p.tagline,
    resumo: p.resumo,
    paleta: paletaDe(p.campos.Colours),
    preco: p.campos.Pricing ?? api.pricing ?? null,
    adicionado: p.campos.Added ?? null,
    relacionados: p.relacionados,
    miniatura: api.poster?.url ?? null,
    video: api.videoUrl ?? null,
    pagina: `${BASE}/${colecao}/${api.slug}`,
  };
}

export function findDoCatalogo(caminho, md) {
  const p = lerMd(md);
  const c = p.campos;
  return {
    fonte: "designeer",
    tipo: "find",
    colecao: "finds",
    id: caminho.split("/").pop(),
    titulo: p.titulo,
    legenda: p.resumo,
    tipos: (c.Types ?? "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean),
    midia: c.Media ?? null,
    paleta: paletaDe(c.Colours),
    credito: c.Handle ?? textoDoLink(c.Creator),
    post: link(c["Original post"]),
    postado: c.Posted ?? null,
    adicionado: c.Added ?? null,
    relacionados: p.relacionados,
    pagina: `${BASE}/${caminho}`,
  };
}

/** Portfólio do catálogo -> `Site` (mesma interface de framer.jsonl e dark.jsonl). */
export function siteDoPortfolio(item) {
  const categoria = CATEGORIA_DO_PORTFOLIO[item.categoria] ?? "portfolio";
  return {
    fonte: "designeer",
    id: item.id,
    titulo: item.titulo,
    url: item.url,
    dominio: item.dominio,
    descricao: [...new Set([item.tagline, item.resumo].filter(Boolean))].join(" "),
    categoria,
    categorias: [categoria],
    estilos: [],
    tags: item.categoriaNome ? [item.categoriaNome.toLowerCase()] : [],
    midia: item.video ? "video" : item.miniatura ? "image" : null,
    tint: hexParaHsl(item.paleta[0]),
    publicado: item.adicionado,
    miniatura: item.miniatura,
    paleta: item.paleta,
  };
}

function fonteLocal(pasta) {
  return {
    api: async (col) => JSON.parse(readFileSync(`${pasta}/api-${col}.json`, "utf8")),
    md: async (caminho) => {
      const f = `${pasta}/md/${caminho.replace(/\//g, "__")}.md`;
      return existsSync(f) ? readFileSync(f, "utf8") : null;
    },
    catalogoMd: async () => readFileSync(`${pasta}/md-catalog.txt`, "utf8"),
  };
}

function fonteRede() {
  const pode = criarGuarda();
  const texto = async (url) => {
    if (!(await pode(url))) throw new Error(`robots.txt proíbe ${url}`);
    await espera(PAUSA_MS);
    const r = await fetch(url, { headers: { "user-agent": UA } });
    if (!r.ok) throw new Error(`HTTP ${r.status} em ${url}`);
    return r.text();
  };
  return {
    api: async (col) => {
      const itens = [];
      let cursor = null;
      do {
        const d = JSON.parse(await texto(`${BASE}/api/catalog?collection=${col}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`));
        itens.push(...d.items);
        cursor = d.nextCursor;
      } while (cursor);
      return itens;
    },
    md: async (caminho) => texto(`${BASE}/${caminho}.md`).catch(() => null),
    catalogoMd: async () => texto(`${BASE}/api/md/_catalog`),
  };
}

async function principal() {
  const i = process.argv.indexOf("--de");
  const fonte = i > 0 ? fonteLocal(process.argv[i + 1]) : fonteRede();
  const dados = fileURLToPath(new URL("./dados/", import.meta.url));
  const catalogo = [];
  let semMd = 0;
  for (const col of COLECOES) {
    for (const api of await fonte.api(col)) {
      const md = await fonte.md(`${col}/${api.slug}`);
      if (!md) semMd++;
      catalogo.push(itemDoCatalogo(col, api, md));
    }
  }
  const finds = [...(await fonte.catalogoMd()).matchAll(/\(https:\/\/designeer\.xyz\/(finds\/[^)]+)\.md\)/g)].map((m) => m[1]);
  for (const caminho of [...new Set(finds)]) {
    const md = await fonte.md(caminho);
    if (!md) { semMd++; continue; }
    catalogo.push(findDoCatalogo(caminho, md));
  }
  const ordem = (a, b) => (a.colecao + a.id < b.colecao + b.id ? -1 : 1);
  catalogo.sort(ordem);
  const sites = catalogo.filter((c) => c.colecao === "portfolios").map(siteDoPortfolio).sort((a, b) => (a.id < b.id ? -1 : 1));
  writeFileSync(`${dados}designeer-catalogo.jsonl`, catalogo.map((c) => JSON.stringify(c)).join("\n") + "\n");
  writeFileSync(`${dados}designeer.jsonl`, sites.map((s) => JSON.stringify(s)).join("\n") + "\n");
  const porColecao = catalogo.reduce((m, c) => ({ ...m, [c.colecao]: (m[c.colecao] ?? 0) + 1 }), {});
  console.log(JSON.stringify({ catalogo: catalogo.length, porColecao, portfolios: sites.length, semMd }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) principal();
