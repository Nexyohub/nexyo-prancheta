#!/usr/bin/env node
// Lê o código copiado por espelhar.mjs e escreve a ficha de cada site: estrutura, cores, fontes, tokens CSS,
// animações (keyframes, transições, curvas, molas do Framer Motion), quebras de layout e libs. Só mede: não julga.
// Uso: node ficha.mjs [--destino /Volumes/PortableSSD/prancheta-acervo] [--so dominio] [--refazer] [--parte k/n]
// --parte k/n mede só os sites de índice i com i % n == k-1 e não reescreve fichas.jsonl (rode depois sem --refazer para juntar).
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const DESTINO = arg("--destino", "/Volumes/PortableSSD/prancheta-acervo");
const SO = arg("--so", null);
const REFAZER = args.includes("--refazer");
/** "k/n" → [k, n], com 1 ≤ k ≤ n; qualquer outra coisa lança erro (parte vazia passaria calada). */
export function lerParte(s) {
  const m = /^(\d+)\/(\d+)$/.exec(String(s));
  if (!m || +m[1] < 1 || +m[1] > +m[2]) throw new Error(`--parte espera k/n com 1 ≤ k ≤ n, veio "${s}"`);
  return [+m[1], +m[2]];
}
const PARTE = arg("--parte", null) == null ? null : lerParte(arg("--parte"));

const top = (mapa, n) => [...mapa].sort((a, b) => b[1] - a[1]).slice(0, n).map(([v, q]) => ({ v, q }));
const contar = (itens) => { const m = new Map(); for (const x of itens) if (x) m.set(x, (m.get(x) ?? 0) + 1); return m; };
const limpar = (t) => t.replace(/<(style|script|svg)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

/** Cor CSS → #rrggbb (alfa ignorado) ou null. */
export function normalizarCor(c) {
  const s = c.trim().toLowerCase();
  let m = /^#([0-9a-f]{3})$/.exec(s);
  if (m) return "#" + [...m[1]].map((x) => x + x).join("");
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(s);
  if (m) return "#" + m[1];
  m = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/.exec(s);
  if (m) return "#" + [m[1], m[2], m[3]].map((x) => Math.min(255, +x).toString(16).padStart(2, "0")).join("");
  return null;
}

const LIBS = {
  gsap: /\bgsap\b|ScrollTrigger/, lenis: /\blenis\b/i, three: /\bTHREE\b|three(\.module)?\.js|WebGLRenderer/, lottie: /lottie(-web|\.min)?\.js|\blottie\.[\w-]+\.mjs|lottie-player|@lottiefiles\/|data-animation-type="lottie"|bodymovin/i,
  "framer-motion": /framer-motion|\bmotion\.[A-Za-z0-9_-]+\.mjs/, swiper: /swiper-bundle|swiper\.min|new Swiper\(|swiper-wrapper|<swiper-container[\s>]/, spline: /@splinetool|prod\.spline\.design|<spline-viewer[\s>]|\.splinecode/, rive: /@rive-app|\brive\b/,
  barba: /barba/i, locomotive: /locomotive-scroll/i, "unicorn-studio": /unicorn\.studio|unicornstudio/i, shadergradient: /shadergradient/i,
  webflow: /webflow/i, react: /react-dom|\breact\.[A-Za-z0-9_-]+\.mjs/, vue: /vue(\.runtime)?(\.global)?(\.prod)?\.js/, jquery: /jquery[-.\d]*(\.min)?[.\w]*\.js|jQuery v\d|jQuery\.fn\b|code\.jquery\.com/,
};

/** A ficha de um site a partir do HTML e do texto dos arquivos CSS e JS. Pura. */
export function fichaDoCodigo({ html, css = [], js = [], urls = [] }) {
  const estilosInline = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]);
  const todoCss = [...estilosInline, ...css].join("\n");
  const atributosStyle = [...html.matchAll(/\bstyle\s*=\s*"([^"]*)"/gi)].map((m) => m[1].replace(/&quot;|&#34;/g, '"').replace(/&#39;/g, "'")).join(";");
  const todoJs = js.join("\n");
  const meta = (n) => new RegExp(`<meta[^>]+(?:name|property)\\s*=\\s*["']${n}["'][^>]*content\\s*=\\s*["']([^"']*)["']`, "i").exec(html)?.[1] ?? null;

  const titulos = [...html.matchAll(/<(h[1-3])\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => ({ nivel: m[1].toLowerCase(), texto: limpar(m[2]).slice(0, 140) })).filter((t) => t.texto);
  const vistos = new Set();
  const estrutura = titulos.filter((t) => !vistos.has(t.texto) && vistos.add(t.texto)).slice(0, 60);
  const nav = [...(/<nav\b[\s\S]*?<\/nav>/i.exec(html)?.[0] ?? "").matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)].map((m) => limpar(m[1])).filter(Boolean);

  const coresBrutas = [...(todoCss + ";" + atributosStyle).matchAll(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g)].map((m) => normalizarCor(m[0]));
  const fontes = [...(todoCss + ";" + atributosStyle).matchAll(/font-family\s*:\s*([^;}]+)/gi)].map((m) => m[1].split(",")[0].replace(/&quot;?|["']/g, "").trim()).filter((f) => f && !/^var\(|^&/.test(f));
  const fontFace = [...todoCss.matchAll(/@font-face\s*{[^}]*font-family\s*:\s*["']?([^;"'}]+)/gi)].map((m) => m[1].trim());
  const tokens = [...todoCss.matchAll(/(--[\w-]+)\s*:\s*([^;}]{1,80})/g)].map((m) => `${m[1]}: ${m[2].trim()}`);
  const keyframes = [...todoCss.matchAll(/@(?:-webkit-)?keyframes\s+([\w-]+)/g)].map((m) => m[1]);
  const duracoes = [...todoCss.matchAll(/(?:transition|animation)(?:-duration)?\s*:[^;}]*?(\d*\.?\d+m?s)/gi)].map((m) => m[1]);
  const curvasCss = [...todoCss.matchAll(/cubic-bezier\([^)]*\)|\b(?:ease-in-out|ease-out|ease-in|linear)\b/g)].map((m) => m[0].replace(/\s+/g, ""));
  const quebras = [...todoCss.matchAll(/@media[^{]*?\((?:min|max)-width\s*:\s*(\d+(?:\.\d+)?)px/gi)].map((m) => `${Math.round(+m[1])}px`);
  const raios = [...(todoCss + ";" + atributosStyle).matchAll(/border-radius\s*:\s*([^;}"]+)/gi)].map((m) => m[1].trim()).filter((r) => r.length < 30);
  const sombras = [...todoCss.matchAll(/box-shadow\s*:\s*([^;}]+)/gi)].map((m) => m[1].trim().slice(0, 80));

  const fonteMovimento = html + "\n" + todoJs;
  const easesMotion = [...fonteMovimento.matchAll(/ease\s*:\s*\[\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]/g)].map((m) => `[${m.slice(1, 5).join(",")}]`);
  const duracoesMotion = [...fonteMovimento.matchAll(/\bduration\s*:\s*(\d*\.?\d+)\b/g)].map((m) => m[1]);
  const molas = [...fonteMovimento.matchAll(/stiffness\s*:\s*(\d+)[^}]{0,60}?damping\s*:\s*(\d+)/g)].map((m) => `stiffness ${m[1]}, damping ${m[2]}`);
  const aparece = (html.match(/data-framer-appear-id/g) ?? []).length;
  const iniciais = [...fonteMovimento.matchAll(/initial\s*:\s*{([^{}]{1,120})}/g)].map((m) => m[1].replace(/\s+/g, ""));

  const libs = Object.entries(LIBS).filter(([, re]) => re.test(urls.join(" ")) || re.test(html.slice(0, 400000)) || re.test(todoJs.slice(0, 3000000))).map(([n]) => n);
  const gerador = meta("generator");

  return {
    titulo: limpar(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "") || null,
    descricao: meta("description") ?? meta("og:description"),
    idioma: /<html[^>]*\blang\s*=\s*["']([^"']+)/i.exec(html)?.[1] ?? null,
    gerador,
    estrutura,
    nav: [...new Set(nav)].slice(0, 20),
    contagem: {
      secoes: (html.match(/<section\b/gi) ?? []).length, imagens: (html.match(/<img\b/gi) ?? []).length, videos: (html.match(/<video\b/gi) ?? []).length,
      formularios: (html.match(/<form\b/gi) ?? []).length, svgs: (html.match(/<svg\b/gi) ?? []).length, links: (html.match(/<a\b/gi) ?? []).length,
    },
    cores: top(contar(coresBrutas), 16),
    fontes: top(contar(fontes), 10),
    fontFace: [...new Set(fontFace)].slice(0, 20),
    tokens: [...new Set(tokens)].slice(0, 80),
    movimento: {
      keyframes: top(contar(keyframes), 20),
      duracoesCss: top(contar(duracoes), 8),
      curvasCss: top(contar(curvasCss), 8),
      curvasMotion: top(contar(easesMotion), 8),
      duracoesMotion: top(contar(duracoesMotion), 8),
      molas: top(contar(molas), 6),
      estadoInicial: top(contar(iniciais), 8),
      elementosQueAparecem: aparece,
    },
    quebras: top(contar(quebras), 10),
    raios: top(contar(raios), 8),
    sombras: top(contar(sombras), 5),
    libs,
  };
}

const lista = (xs, f = (x) => `${x.v} (${x.q})`) => (xs?.length ? xs.map(f).join(", ") : "—");

/** A ficha em markdown, para ler sem ferramenta. */
export function fichaEmMd(man, f) {
  const l = [];
  l.push(`# ${f.titulo || man.titulo || man.dominio}`, "");
  l.push(`- **Site:** ${man.url}`, `- **Fonte da galeria:** ${man.fonte} (id ${man.id})`, `- **Copiado em:** ${man.quando}`);
  l.push(`- **Código guardado:** HTML ${Math.round((man.html?.bytes ?? 0) / 1024)} KB + ${man.arquivos.filter((a) => !a.erro).length} arquivos (${Math.round(man.bytes / 1024)} KB no total)`);
  if (f.gerador) l.push(`- **Gerador:** ${f.gerador}`);
  if (f.idioma) l.push(`- **Idioma:** ${f.idioma}`);
  if (f.descricao) l.push(`- **Descrição:** ${f.descricao}`);
  l.push("", "## Estrutura (títulos na ordem)", ...(f.estrutura.length ? f.estrutura.map((t) => `${t.nivel === "h1" ? "-" : t.nivel === "h2" ? "  -" : "    -"} ${t.texto}`) : ["—"]));
  l.push("", `**Menu:** ${f.nav.join(" · ") || "—"}`);
  const c = f.contagem;
  l.push("", `**Contagem:** ${c.secoes} seções, ${c.imagens} imagens, ${c.videos} vídeos, ${c.svgs} SVGs, ${c.formularios} formulários, ${c.links} links`);
  l.push("", "## Cor", lista(f.cores, (x) => `\`${x.v}\` (${x.q})`));
  l.push("", "## Tipografia", `- **font-family:** ${lista(f.fontes)}`, `- **@font-face:** ${f.fontFace.join(", ") || "—"}`);
  l.push("", "## Movimento");
  const m = f.movimento;
  l.push(`- **Keyframes:** ${lista(m.keyframes)}`, `- **Duração (CSS):** ${lista(m.duracoesCss)}`, `- **Curvas (CSS):** ${lista(m.curvasCss)}`);
  l.push(`- **Curvas (Framer Motion/JS):** ${lista(m.curvasMotion)}`, `- **Duração (JS, s):** ${lista(m.duracoesMotion)}`, `- **Molas:** ${lista(m.molas)}`);
  l.push(`- **Estado inicial das entradas:** ${lista(m.estadoInicial, (x) => `\`{${x.v}}\` (${x.q})`)}`, `- **Elementos com animação de entrada (Framer):** ${m.elementosQueAparecem}`);
  l.push("", "## Layout", `- **Quebras:** ${lista(f.quebras)}`, `- **Raios:** ${lista(f.raios)}`, `- **Sombras:** ${lista(f.sombras)}`);
  l.push("", `## Libs`, f.libs.join(", ") || "—");
  l.push("", "## Tokens CSS (até 80)", ...(f.tokens.length ? f.tokens.map((t) => `- \`${t}\``) : ["—"]));
  l.push("", "## Arquivos", ...man.arquivos.map((a) => a.erro ? `- ✗ ${a.url} (${a.erro})` : `- \`arquivos/${a.arquivo}\` ← ${a.url} (${Math.round(a.bytes / 1024)} KB)`));
  l.push("", `## Mídia listada (não baixada): ${man.midia.length} URLs`, "", "_Uso interno de estudo. Nada daqui vai para página de cliente._", "");
  return l.join("\n");
}

function principal() {
  const raiz = join(DESTINO, "sites");
  const todos = SO ? [SO] : readdirSync(raiz).sort();
  const dominios = PARTE ? todos.filter((_, i) => i % PARTE[1] === PARTE[0] - 1) : todos;
  const saida = [];
  let feitas = 0, puladas = 0;
  for (const d of dominios) {
    const pasta = join(raiz, d);
    const arqMan = join(pasta, "manifesto.json");
    if (!existsSync(arqMan)) continue;
    const man = JSON.parse(readFileSync(arqMan, "utf8"));
    if (man.estado !== "ok") continue;
    let ficha;
    if (!REFAZER && existsSync(join(pasta, "ficha.json"))) { ficha = JSON.parse(readFileSync(join(pasta, "ficha.json"), "utf8")); puladas++; }
    else {
      const html = readFileSync(join(pasta, "index.html"), "utf8");
      const ler = (tipo) => man.arquivos.filter((a) => a.tipo === tipo && a.arquivo).map((a) => readFileSync(join(pasta, "arquivos", a.arquivo), "utf8"));
      ficha = fichaDoCodigo({ html, css: ler("css"), js: ler("js"), urls: man.arquivos.map((a) => a.url) });
      writeFileSync(join(pasta, "ficha.json"), JSON.stringify(ficha, null, 1));
      writeFileSync(join(pasta, "ficha.md"), fichaEmMd(man, ficha));
      feitas++;
    }
    saida.push(JSON.stringify({ dominio: man.dominio, fonte: man.fonte, id: man.id, url: man.url, bytes: man.bytes, arquivos: man.arquivos.length, ...ficha }));
  }
  if (!PARTE) writeFileSync(join(DESTINO, "fichas.jsonl"), saida.join("\n") + "\n");
  console.log(JSON.stringify({ fichas: saida.length, feitas, puladas }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) principal();
