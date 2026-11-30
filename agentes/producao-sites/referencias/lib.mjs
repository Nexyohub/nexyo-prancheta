// Normalização das galerias Framer e dark.design para a interface comum `Site`. Puro, sem rede.

const minusculo = (s) => (typeof s === "string" && s.trim() ? s.trim().toLowerCase() : null);
const slugs = (lista) => (Array.isArray(lista) ? lista.map((x) => minusculo(x?.slug)).filter(Boolean) : []);
const unicos = (lista) => [...new Set(lista)];

export function dominioDe(url) {
  if (typeof url !== "string" || !url.trim()) return "";
  const u = url.trim();
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(u) ? u : `https://${u}`).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function normalizarFramer(item) {
  const a = item.attributes || {};
  const principal = minusculo(a.mainCategory?.slug);
  const m0 = Array.isArray(item.media) ? item.media[0] : null;
  const tint = m0?.metadata?.tint;
  return {
    fonte: "framer",
    id: String(item.id),
    titulo: item.title ?? "",
    url: a.url ?? "",
    dominio: dominioDe(a.url),
    descricao: item.introduction ?? "",
    categoria: principal,
    categorias: unicos([principal, ...slugs(a.categories)].filter(Boolean)),
    estilos: unicos(slugs(a.styles)),
    tags: unicos(slugs(a.tags)),
    midia: m0?.type === "video" || m0?.type === "image" ? m0.type : null,
    tint: [tint?.h, tint?.s, tint?.l].every((n) => typeof n === "number" && Number.isFinite(n)) ? { h: tint.h, s: tint.s, l: tint.l } : null,
    publicado: item.publishedAt ?? null,
    miniatura: m0?.url ?? null,
  };
}

export function normalizarDark(item) {
  const cat = minusculo(item.categories?.slug);
  return {
    fonte: "dark",
    id: String(item.id),
    titulo: item.title ?? "",
    url: item.url ?? "",
    dominio: dominioDe(item.url),
    descricao: item.description ?? "",
    categoria: cat,
    categorias: cat ? [cat] : [],
    estilos: [],
    tags: [],
    midia: item.screenshot_url ? "image" : null,
    tint: null,
    publicado: item.created_at ?? null,
    miniatura: item.screenshot_url ?? null,
  };
}

/** Mantém o primeiro Site de cada (fonte, id). */
export function dedupe(sites) {
  const visto = new Set();
  const saida = [];
  for (const s of sites) {
    const k = `${s.fonte}:${s.id}`;
    if (visto.has(k)) continue;
    visto.add(k);
    saida.push(s);
  }
  return saida;
}

/** Junta os pedaços `self.__next_f.push([1,"..."])` do HTML da home e devolve os objetos de site do RSC. */
export function extrairDarkDoHtml(html) {
  let rsc = "";
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    try { rsc += JSON.parse(m[1]); } catch { /* pedaço malformado: ignora */ }
  }
  const saida = [];
  const re = /\{"id":"[0-9a-f-]{36}","title":/g;
  let m;
  while ((m = re.exec(rsc))) {
    const fim = fimDoObjeto(rsc, m.index);
    if (fim < 0) continue;
    try {
      const o = JSON.parse(rsc.slice(m.index, fim + 1));
      if (o.url !== undefined) saida.push(o);
    } catch { /* não era objeto de site */ }
    re.lastIndex = fim + 1;
  }
  return saida;
}

function fimDoObjeto(s, ini) {
  let n = 0, str = false;
  for (let i = ini; i < s.length; i++) {
    const c = s[i];
    if (str) {
      if (c === "\\") i++;
      else if (c === '"') str = false;
    } else if (c === '"') str = true;
    else if (c === "{") n++;
    else if (c === "}" && --n === 0) return i;
  }
  return -1;
}

// ---------- Sinais de movimento e feature (puro, sem rede) ----------

const PLATAFORMAS = [
  ["framer", /<meta\s+name="generator"\s+content="Framer|framerusercontent\.com/i],
  ["webflow", /data-wf-(?:page|site)|assets\.website-files\.com|webflow\.(?:com|io)/i],
  ["shopify", /cdn\.shopify\.com|Shopify\.theme/i],
  ["wordpress", /wp-content|wp-includes|name="generator"\s+content="WordPress/i],
  ["next", /__NEXT_DATA__|\/_next\/static|self\.__next_f/i],
];

const LIBS = [
  ["gsap", /gsap/i],
  ["scrolltrigger", /scroll-?trigger/i],
  ["lenis", /\blenis\b/i],
  ["locomotive", /locomotive-?scroll|data-scroll-container/i],
  ["three", /three(?:\.min|\.module)?\.js|\bthree@|from\s*["']three["']/i, /\bTHREE\./],
  ["spline", /spline\.design|splinetool|<spline-viewer/i],
  ["rive", /rive-app|rive\.wasm|\.riv["'?]/i],
  ["lottie", /lottie|bodymovin/i],
  ["unicorn-studio", /unicorn\.?studio|data-us-project/i],
  ["shadergradient", /shader-?gradient/i],
  ["framer-motion", /framer-motion/i],
  ["swiper", /swiper(?:-bundle|-container|\.min|-wrapper)|class="[^"]*\bswiper\b/i],
  ["barba", /barba(?:\.js|\.min)|data-barba|@barba\//i],
];

const MOVIMENTOS = [
  ["entrada-ao-aparecer", /data-framer-appear-id|data-aos\b|\bAOS\.init|wow\.js/i],
  ["parallax", /parallax|data-rellax|jarallax/i],
  ["marquee/ticker", /<marquee|\bmarquee\b|\bticker\b/i],
  ["scroll-suave", /\blenis\b|locomotive-?scroll|scroll-behavior:\s*smooth|smooth-?scroll/i],
  ["sticky-scroll", /position:\s*(?:-webkit-)?sticky/i],
  ["cursor-custom", /cursor:\s*none|(?<!framer-)custom-?cursor(?!s)|cursor-follower|data-cursor/i],
  ["texto-dividido", /splittext|split-text|splittype|splitting(?:\.js)?\b|data-splitting|\bsplit-(?:chars|words|lines)\b/i],
  ["transicao-de-pagina", /barba|view-transition|startViewTransition|page-transition|\bswup\b/i],
  ["hover-3d", /transform-style:\s*preserve-3d|rotate3d|vanilla-?tilt|data-tilt|tilt\.js/i],
  ["keyframes-css", /@keyframes/i],
  ["scroll-timeline-css", /animation-timeline|scroll-timeline|view-timeline/i],
  ["video-de-fundo", /<video\b[^>]*\bautoplay\b/i],
  ["webgl-canvas", /webgl|<canvas\b/i],
];

const FEATURES = [
  ["formulario", /<form\b/i],
  ["preco", /pricing|\bpre[çc]os?\b|per month|\/\s*month|\/\s*m[êe]s\b|\/mo\b/i],
  ["faq", /\bfaq\b|frequently asked|perguntas frequentes|<details\b/i],
  ["depoimento", /testimonial|depoimento|what (?:our )?(?:clients|customers) say/i],
  ["logo-wall", /logo-?wall|logo-?cloud|trusted by|clients?-logos|confiam em n[óo]s/i],
  ["carrossel", /swiper|carousel|\bslick\b|splide|embla|flickity|\bglide\b/i],
  ["mapa", /google\.com\/maps|maps\.googleapis|mapbox|leaflet/i],
  ["blog/cms", /href="[^"]*\/(?:blog|noticias|news|journal|articles?)\b|\bw-dyn-list\b|wp-json|data-wf-collection/i],
  ["loja", /add to cart|adicionar ao carrinho|woocommerce|snipcart|cdn\.shopify\.com|\/cart\b/i],
  ["agendamento", /calendly|(?<![\w.-])cal\.com\b|savvycal|\bagendar\b|(?:schedule|book) a (?:call|demo|meeting)/i],
  ["modo-escuro", /@media[^{]*prefers-color-scheme:\s*dark|data-theme=["']dark["']/i],
  ["i18n", /hreflang|language-switch|lang-switch|weglot/i],
];

const GENERICAS = new Set(["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-sans-serif", "ui-serif", "ui-monospace", "inherit", "initial", "unset", "revert", "-apple-system", "blinkmacsystemfont", "emoji", "math"]);

/** decodeURIComponent que mantém o valor cru quando o escape é inválido. */
const decodeSeguro = (v) => { try { return decodeURIComponent(v); } catch { return v; } };

const limparFamilia = (f) => f.trim().replace(/^["'\\]+|["'\\]+$/g, "").replace(/!important/i, "").trim();

function detectarFontes(html) {
  const cont = new Map();
  const somar = (nome) => {
    const n = limparFamilia(nome);
    if (!n || n.length > 60 || n.startsWith(".") || /^var\(|placeholder$/i.test(n) || GENERICAS.has(n.toLowerCase())) return;
    cont.set(n, (cont.get(n) || 0) + 1);
  };
  const h = html.replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  for (const m of h.matchAll(/font-family\s*:\s*([^;}{<>]+)/gi)) somar(m[1].split(",")[0]);
  for (const m of h.matchAll(/fonts\.googleapis\.com\/css2?\?([^"'\s>)]+)/gi))
    for (const f of m[1].matchAll(/family=([^&:;@]+)/g)) somar(decodeSeguro(f[1].replace(/\+/g, " ")));
  for (const m of h.matchAll(/api\.fontshare\.com\/[^"'\s>)]*/gi))
    for (const f of m[0].matchAll(/f(?:\[\]|%5B%5D)=([^&@:,]+)/gi)) somar(decodeSeguro(f[1]).replace(/\+/g, " "));
  return [...cont.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n]) => n);
}

const casar = (tabela, html) => tabela.filter(([, ...res]) => res.some((re) => re.test(html))).map(([nome]) => nome);
// Regras-padrão que todo site Framer carrega (não são sinal): `.framer-cursor-none{cursor:none}`.
const semBoilerplate = (h) => h.replace(/\.framer-cursor-none[^{]*\{[^}]*\}/g, "");

/** Sinais de plataforma, bibliotecas, movimentos, features e fontes no HTML (e CSS inline) de um site. */
export function detectarSinais(html, url) {
  const h = typeof html === "string" ? html : "";
  return {
    dominio: dominioDe(url),
    status: 200,
    plataforma: PLATAFORMAS.find(([, re]) => re.test(h))?.[0] ?? "outros",
    libs: casar(LIBS, h),
    movimentos: casar(MOVIMENTOS, semBoilerplate(h)),
    features: casar(FEATURES, h),
    fontes: detectarFontes(h),
    truncado: false,
    erro: null,
  };
}

// ---------- Consolidação (etapa 2): contagens e índice consultável ----------

/** Nicho da régua do Prancheta -> categorias das galerias que caem nele. */
export const NICHOS = {
  advocacia: ["legal"],
  arquitetura: ["architecture"],
  produtoras: ["film"],
  creators: ["portfolio", "portfolio-design", "art", "publishing", "personal", "culture"],
  clinicas: ["medical", "health", "beauty", "wellness", "fitness"],
  alimentacao: ["food"],
  imoveis: ["real-estate"],
  turismo: ["hospitality", "places"],
  comercio: ["ecommerce", "fashion"],
  servicos: ["consulting", "business", "marketing", "agency", "branding", "finance", "education", "organizations", "nonprofits"],
  tech: ["saas", "software", "ai", "apps", "web", "hardware", "web3"],
};
const NICHO_DA_CATEGORIA = new Map(Object.entries(NICHOS).flatMap(([nicho, cats]) => cats.map((c) => [c, nicho])));

export const nichoDe = (categoria) => NICHO_DA_CATEGORIA.get(String(categoria ?? "").toLowerCase()) ?? "outros";

/** Nicho do site: categoria principal; se não mapeada ou nula, a primeira de `categorias[]` mapeada; senão `outros`. */
export const nichoDoSite = (site) => {
  for (const c of [site?.categoria, ...(Array.isArray(site?.categorias) ? site.categorias : [])]) {
    const n = NICHO_DA_CATEGORIA.get(String(c ?? "").toLowerCase());
    if (n) return n;
  }
  return "outros";
};

export const chaveDe = (site) => `${site.fonte}-${site.id}`;
const lista = (v) => (Array.isArray(v) ? v : []);
const pct1 = (n, total) => (total ? Math.round((n / total) * 1000) / 10 : 0);
const somar = (mapa, k) => {
  if (k != null && k !== "") mapa[k] = (mapa[k] || 0) + 1;
};
const comPct = (mapa, total) => Object.fromEntries(Object.entries(mapa).map(([k, n]) => [k, { n, pct: pct1(n, total) }]));
const ordenar = (mapa) => Object.fromEntries(Object.entries(mapa).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));

/** Linha do estudo visual é utilizável? (`chave` e `conceitos[]`). */
export const visualValido = (v) => !!v && typeof v === "object" && typeof v.chave === "string" && v.chave.includes("-") && Array.isArray(v.conceitos);

const unicosPorChave = (itens, chave) => {
  const vistos = new Set();
  return itens.filter((x) => {
    const k = chave(x);
    if (!k || vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
};

/** Até `n` itens: quem está no conjunto `preferidos` primeiro, depois a ordem original. */
const prefere = (itens, preferidos, n) => [...itens.filter((x) => preferidos(x)), ...itens.filter((x) => !preferidos(x))].slice(0, n);

/** Um sinal por domínio: prefere a linha sem erro; havendo várias do mesmo tipo, a última. */
export function sinaisPorDominio(sinais) {
  const m = new Map();
  for (const s of lista(sinais)) {
    if (!s?.dominio) continue;
    const atual = m.get(s.dominio);
    if (!atual || !s.erro || atual.erro) m.set(s.dominio, s);
  }
  return [...m.values()];
}

/** Contagens de sites, sinais e estudo visual. Pura. `Contagens` é descrita no INDICE.md. */
export function consolidar(sites, sinais, visual, { exemplos: nEx = 5 } = {}) {
  const ss = unicosPorChave(lista(sites), chaveDe);
  const dominiosDosSites = new Set(ss.map((s) => s.dominio).filter(Boolean));
  const sn = sinaisPorDominio(sinais).filter((s) => dominiosDosSites.has(s.dominio));
  const vs = unicosPorChave(lista(visual).filter(visualValido), (v) => v.chave);

  const porFonte = {}, porCategoria = {}, porNicho = {}, porEstilo = {};
  for (const s of ss) {
    somar(porFonte, s.fonte);
    somar(porCategoria, s.categoria || "sem-categoria");
    somar(porNicho, nichoDoSite(s));
    for (const e of new Set(lista(s.estilos))) somar(porEstilo, e);
  }

  const ok = sn.filter((s) => !s.erro);
  const porErro = {};
  for (const s of sn) if (s.erro) somar(porErro, s.erro);
  const plat = {}, libs = {}, movs = {}, feats = {};
  for (const s of ok) {
    somar(plat, s.plataforma);
    for (const x of new Set(lista(s.libs))) somar(libs, x);
    for (const x of new Set(lista(s.movimentos))) somar(movs, x);
    for (const x of new Set(lista(s.features))) somar(feats, x);
  }

  const porConceito = {};
  for (const v of vs) for (const c of new Set(lista(v.conceitos))) somar(porConceito, c);

  // exemplos: domínios, preferindo quem está na amostra visual
  const dominioDaChave = new Map(ss.map((s) => [chaveDe(s), s.dominio]));
  const dominiosVisuais = new Set(vs.map((v) => dominioDaChave.get(v.chave)).filter(Boolean));
  const noVisual = (d) => dominiosVisuais.has(d);
  const dominios = (itens) => [...new Set(itens.filter(Boolean))];
  const exMov = {}, exConc = {}, exNicho = {};
  const movimentos = new Set(ok.flatMap((s) => lista(s.movimentos)));
  for (const m of movimentos) exMov[m] = prefere(dominios(ok.filter((s) => lista(s.movimentos).includes(m)).map((s) => s.dominio)), noVisual, nEx);
  for (const c of Object.keys(porConceito))
    exConc[c] = dominios(vs.filter((v) => lista(v.conceitos).includes(c)).map((v) => dominioDaChave.get(v.chave))).slice(0, nEx);
  for (const n of Object.keys(porNicho)) exNicho[n] = prefere(dominios(ss.filter((s) => nichoDoSite(s) === n).map((s) => s.dominio)), noVisual, nEx);

  return {
    total: ss.length,
    dominiosUnicos: new Set(ss.map((s) => s.dominio).filter(Boolean)).size,
    porFonte: ordenar(porFonte),
    porCategoria: ordenar(porCategoria),
    porNicho: ordenar(porNicho),
    porEstilo: ordenar(porEstilo),
    varridos: ok.length,
    comErro: sn.length - ok.length,
    porErro: ordenar(porErro),
    porPlataforma: comPct(ordenar(plat), ok.length),
    porLib: comPct(ordenar(libs), ok.length),
    porMovimento: comPct(ordenar(movs), ok.length),
    porFeature: comPct(ordenar(feats), ok.length),
    amostraVisual: vs.length,
    porConceito: ordenar(porConceito),
    exemplos: { movimento: exMov, conceito: exConc, nicho: exNicho },
  };
}

/** Um registro por site juntando Site + sinais (por domínio) + visual (por chave) + nicho. */
export function montarIndice(sites, sinais, visual) {
  const sn = new Map(sinaisPorDominio(sinais).map((s) => [s.dominio, s]));
  const vs = new Map(unicosPorChave(lista(visual).filter(visualValido), (v) => v.chave).map((v) => [v.chave, v]));
  return unicosPorChave(lista(sites), chaveDe).map((s) => ({
    ...s,
    nicho: nichoDoSite(s),
    sinais: sn.get(s.dominio) ?? null,
    visual: vs.get(chaveDe(s)) ?? null,
  }));
}

/** Filtra o índice por critérios combinados com E lógico (comparação sem caixa). Critério ausente não filtra. */
export function filtrarIndice(indice, { nicho, categoria, estilo, movimento, conceito } = {}) {
  const igual = (v) => (x) => String(x).toLowerCase() === String(v).toLowerCase();
  return lista(indice).filter(
    (r) =>
      (!nicho || igual(nicho)(r.nicho ?? nichoDoSite(r))) &&
      (!categoria || [r.categoria, ...lista(r.categorias)].some((c) => c != null && igual(categoria)(c))) &&
      (!estilo || lista(r.estilos).some(igual(estilo))) &&
      (!movimento || lista(r.sinais?.movimentos).some(igual(movimento))) &&
      (!conceito || lista(r.visual?.conceitos).some(igual(conceito))),
  );
}

const PRODUTO = "nexyoprancheta";

/** Forma canônica (RFC 9309): não-ASCII em UTF-8 %XX; %XX de não reservados decodificado; o resto em %XX maiúsculo (%2F fica). */
export function normalizarCaminho(c) {
  const ascii = String(c).replace(/[^\x00-\x7f]/gu, (ch) => { try { return encodeURIComponent(ch); } catch { return ch; } });
  return ascii.replace(/%([0-9a-f]{2})/gi, (_, h) => {
    const ch = String.fromCharCode(parseInt(h, 16));
    return /[A-Za-z0-9\-._~]/.test(ch) ? ch : `%${h.toUpperCase()}`;
  });
}

const regraParaRegex = (padrao) =>
  new RegExp("^" + normalizarCaminho(padrao).replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));

/**
 * robots.txt (RFC 9309): um grupo que case com o nosso produto (NexyoPrancheta) substitui o `*`;
 * vence a regra mais longa, e Allow ganha o empate.
 */
export function podeBuscar(robotsTxt, caminho) {
  const grupos = [];
  let atual = null;
  let lendoAgentes = false;
  for (const bruta of String(robotsTxt || "").split(/\r?\n/)) {
    const linha = bruta.replace(/#.*/, "").trim();
    const i = linha.indexOf(":");
    if (i < 0) continue;
    const campo = linha.slice(0, i).trim().toLowerCase();
    const valor = linha.slice(i + 1).trim();
    if (campo === "user-agent") {
      if (!lendoAgentes) { atual = { agentes: [], regras: [] }; grupos.push(atual); }
      atual.agentes.push(valor.toLowerCase());
      lendoAgentes = true;
    } else {
      lendoAgentes = false;
      if (atual && (campo === "disallow" || campo === "allow") && valor) atual.regras.push({ permite: campo === "allow", valor });
    }
  }
  const nosso = grupos.filter((g) => g.agentes.some((a) => a && a !== "*" && PRODUTO.includes(a)));
  const escolhidos = nosso.length ? nosso : grupos.filter((g) => g.agentes.includes("*"));
  const caminhoN = normalizarCaminho(caminho);
  let melhor = null;
  for (const r of escolhidos.flatMap((g) => g.regras)) {
    const n = normalizarCaminho(r.valor);
    if (!regraParaRegex(r.valor).test(caminhoN)) continue;
    if (!melhor || n.length > melhor.n.length || (n.length === melhor.n.length && r.permite)) melhor = { ...r, n };
  }
  return melhor ? melhor.permite : true;
}

