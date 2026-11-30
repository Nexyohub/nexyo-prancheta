import type { Lente } from "./revisao-site";

/**
 * A lente de layout POR CÓDIGO do par site + demo (Etapa 2, conserto 3, parte B). Soma-se à lente de layout da IA: o
 * que se mede não depende da revisora.
 *
 * Herói: o dono reprovou (25/11) o herói que era bloco de cor vazio. Medido por CDP nos 6 prints atuais (altura do
 * herói menos o padding e a caixa do conteúdo), o vazio foi de 124 a 373 px (`VAZIO_DO_HEROI_NOS_PRINTS_REPROVADOS`).
 * O limite fica em 100 px, abaixo do menor reprovado. O que gerava esse vazio é estrutural: herói só com o título,
 * sem foto e sem composição, esticado pelo `min-height` do layout. Então a lente lê a estrutura do documento: herói
 * sem `<img>` com `src` e sem `data-heroi-conteudo="composicao"` com texto reprova; com a composição, o `pacote.css`
 * tira o `min-height` e o vazio cai abaixo do limite (conferido nos prints novos por `prints/medir.mjs`).
 *
 * Demo: o "depois" não pode repetir o achado nem faltar, e nenhum lado da tela fica vazio.
 */

export const LIMITE_VAZIO_DO_HEROI_PX = 100;
/** Vazio do herói, em px, nos prints de 25/11 (largura 1440 e 375), medido por `prints/medir.mjs`. */
export const VAZIO_DO_HEROI_NOS_PRINTS_REPROVADOS = {
  "com-depoimentos": { 1440: 172, 375: 124 },
  "sem-site": { 1440: 172, 375: 124 },
  "site-e-servicos": { 1440: 373, 375: 284 },
} as const;

/**
 * Página esticada: a altura total (o que o visitante rola) passa de N× o conteúdo útil (a união vertical das caixas
 * com texto, mídia ou fundo/borda próprios; o vazio entre elas não conta). Medido por CDP em 25/11 nos 5 casos
 * aprovados do ensaio (d8457a0b, 7099540f, 4361ee38, b2cfbd46, 23bd79c0), `ALTURAS_MEDIDAS`:
 *   - viewport real (375×812 e 1440×900): de 1,18× a 1,88× (o maior é o site do d8457a0b em 1440: 1352/717);
 *   - prints antigos das demos (375 numa moldura de 7000 e 1440 numa janela de 4200, onde `100dvh` vale a janela e o
 *     corpo esticava): de 6,26× (b2cfbd46 em 1440: 4174/667) a 10,6× (7099540f em 375: 6974/657). Os sites antigos
 *     não esticavam (o rodapé já ficava logo depois do conteúdo): 1,6× a 1,9×.
 * O limite fica em 3×: 1,6× acima do maior bom e 2,1× abaixo do menor ruim.
 * A medida só existe com navegador (o HTML sozinho não tem altura): sem ela, a lente não julga a altura.
 */
export const LIMITE_PAGINA_ESTICADA = 3;
export type AlturaMedida = { total: number; conteudo: number };
export const ALTURAS_MEDIDAS = {
  "b2cfbd46-demo-375-print-antigo": { total: 6974, conteudo: 1084 },
  "b2cfbd46-demo-375-viewport-real": { total: 1284, conteudo: 1084 },
  "d8457a0b-site-1440-viewport-real": { total: 1352, conteudo: 717 },
  "b2cfbd46-demo-1440-print-antigo": { total: 4174, conteudo: 667 },
} as const satisfies Record<string, AlturaMedida>;

const ok = (motivo: string): Lente => ({ ok: true, motivo });
const reprova = (motivo: string): Lente => ({ ok: false, motivo });

/** O CSS e o JS embutidos saem antes de medir: seletor dentro do <style> não é conteúdo da página. */
const semBlocos = (html: string) => html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ");
const NOMADAS: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const texto = (html: string) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n: string) => NOMADAS[n.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .trim();
const dobrar = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** O elemento (da tag de abertura que casa `abertura` até o fechamento correspondente), contando o aninhamento da mesma tag. */
function elemento(html: string, abertura: RegExp): string | null {
  const m = abertura.exec(html);
  if (!m) return null;
  const tag = /^<([a-z0-9]+)/i.exec(m[0])?.[1]?.toLowerCase();
  if (!tag) return null;
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, "gi");
  re.lastIndex = m.index;
  let nivel = 0;
  for (let t = re.exec(html); t; t = re.exec(html)) {
    nivel += t[1] ? -1 : 1;
    if (nivel === 0) return html.slice(m.index, t.index + t[0].length);
  }
  return html.slice(m.index);
}

/** A altura total contra o conteúdo útil; `null` quando não houve medida ou ela está dentro do limite. */
export function paginaEsticada(altura: AlturaMedida | null | undefined): Lente | null {
  if (!altura || !(altura.total > 0)) return null;
  if (!(altura.conteudo > 0)) return reprova(`página sem conteúdo medido (${Math.round(altura.total)} px de altura)`);
  const razao = altura.total / altura.conteudo;
  return razao > LIMITE_PAGINA_ESTICADA
    ? reprova(`página esticada: ${Math.round(altura.total)} px de altura para ${Math.round(altura.conteudo)} px de conteúdo (${razao.toFixed(1)}×, o limite é ${LIMITE_PAGINA_ESTICADA}×)`)
    : null;
}

/** Site: herói com foto ou composição, e o topo com o nome da empresa (não o slogan). */
export function medirLayoutDoSite(bruto: string, empresa: string, altura?: AlturaMedida | null): Lente {
  const esticada = paginaEsticada(altura);
  if (esticada) return esticada;
  const html = semBlocos(bruto);
  // só mede a página do pacote (`SitePropostoPagina`); o HTML vem sempre do código, nunca da IA
  if (!/class="pk pk-site"/.test(html)) return ok("não é a página do site do pacote");
  const heroi = elemento(html, /<section\b[^>]*data-secao="hero"[^>]*>/i);
  if (!heroi) return reprova("a página não tem herói");
  const foto = /<img\b[^>]*\ssrc\s*=\s*["'][^"']+["']/i.test(heroi);
  const composicao = elemento(heroi, /<[a-z]+\b[^>]*data-heroi-conteudo="composicao"[^>]*>/i);
  if (!foto && !(composicao && texto(composicao))) {
    return reprova(`herói sem foto nem composição, bloco de cor vazio (nos prints de 25/11, ${LIMITE_VAZIO_DO_HEROI_PX}+ px vazios: de 124 a 373 px)`);
  }
  const marca = /<a\b[^>]*class="pk-site-marca"[^>]*>([\s\S]*?)<\/a>/i.exec(html)?.[1];
  if (marca !== undefined && dobrar(texto(marca)) !== dobrar(empresa)) {
    return reprova(`o topo mostra “${texto(marca).slice(0, 60)}” em vez do nome da empresa`);
  }
  return ok(`herói com ${foto ? "foto" : "composição"}; topo com o nome da empresa`);
}

/** Demo: o palco mostra algo que o contexto não mostra; antes e depois lado a lado e diferentes; conversa não vazia. */
export function medirLayoutDaDemo(bruto: string, altura?: AlturaMedida | null): Lente {
  const esticada = paginaEsticada(altura);
  if (esticada) return esticada;
  const html = semBlocos(bruto);
  if (!/class="pk pk-demo"/.test(html)) return ok("não é a página da demo do pacote");
  const contexto = elemento(html, /<section\b[^>]*class="pk-demo-contexto"[^>]*>/i);
  const palco = elemento(html, /<section\b[^>]*class="pk-demo-palco"[^>]*>/i);
  if (!palco) return reprova("a demo não tem palco");
  const tipo = /<div\b[^>]*class="pk pk-demo"[^>]*\sdata-demo="([a-z_]+)"/.exec(html)?.[1] ?? (/pk-chat\b/.test(palco) ? "agente_whatsapp" : /pk-lado|pk-segmento/.test(palco) ? "site_antes_depois" : null);

  if (tipo === "agente_whatsapp" && !/pk-fala--agente/.test(palco)) {
    return reprova("conversa vazia, o palco abre sem nenhuma resposta do agente");
  }
  if (tipo === "site_antes_depois") {
    const antes = elemento(palco, /<[a-z]+\b[^>]*data-lado="antes"[^>]*>/i);
    const depois = elemento(palco, /<[a-z]+\b[^>]*data-lado="depois"[^>]*>/i);
    if (!depois) {
      // o antes/depois antigo alternava os dois no mesmo lugar: o palco abria só com o achado que o contexto já mostrava
      const repete = contexto && dobrar(texto(palco)).replace(/\b(antes|depois|observado em)\b/g, " ").split(/\s+/).filter(Boolean).every((p) => dobrar(texto(contexto)).split(" ").includes(p));
      return reprova(repete ? "o palco só repete o achado do contexto, sem o depois" : "antes e depois sem o depois");
    }
    const t = (x: string | null) => dobrar(texto(x ?? "")).replace(/^(antes|depois)\s+/, "");
    if (!t(depois)) return reprova("o depois está vazio");
    if (antes && t(antes) === t(depois)) return reprova("antes igual ao depois");
    if (contexto && dobrar(texto(contexto)).includes(t(depois))) return reprova("o depois só repete o achado do contexto");
  }
  if (!texto(palco)) return reprova("palco vazio");
  return ok("palco com conteúdo próprio");
}
