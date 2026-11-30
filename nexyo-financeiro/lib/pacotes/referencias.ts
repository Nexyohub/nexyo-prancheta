import PACOTE from "./referencias.gen.json";

/**
 * Referências do acervo da Prancheta (galerias Framer e dark.design) para o site de cada lead.
 * O acervo é empacotado por `scripts/empacotar-referencias.mjs` em `referencias.gen.json` (a Vercel sobe só este app).
 *
 * Pontuação, peso 1:1: 1 ponto se o item é do nicho do lead (nicho ou categoria do mapa abaixo) e até 1 ponto de
 * afinidade estética (fração dos sinais do site atual do lead que batem com estilos, conceitos ou movimentos do item).
 * O nicho dá o "conecta com o segmento"; a afinidade deixa entrar referência de fora do nicho que conversa com a estética.
 * Pelo menos 1 das referências vem de fora do nicho (quando há afinidade, com afinidade). Determinístico: empate
 * desfaz por ter estudo visual e depois por URL.
 */

export type ItemDoAcervo = {
  url: string;
  dominio: string;
  categorias: string[];
  nicho: string;
  estilos: string[];
  movimentos?: string[];
  conceitos?: string[];
};
export type Referencia = ItemDoAcervo & { foraDoNicho: boolean; pontos: number };
export type LeadParaReferencias = { segmento: string; sinaisDoSiteAtual?: string[] };

/** Cópia de `NICHOS` em `agentes/producao-sites/referencias/lib.mjs` (o teste confere que seguem iguais). */
export const NICHOS: Record<string, string[]> = {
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
/** Segmentos da captação que não são nicho do acervo. */
const APELIDOS: Record<string, string> = { construtoras: "arquitetura", industria: "servicos", infoprodutor: "creators" };

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function nichoDoSegmento(segmento: string): string {
  const s = semAcento(segmento ?? "");
  if (NICHOS[s]) return s;
  if (APELIDOS[s]) return APELIDOS[s];
  for (const [nicho, cats] of Object.entries(NICHOS)) if (cats.includes(s)) return nicho;
  const sem = s.replace(/s$/, "");
  return NICHOS[sem] ? sem : "outros";
}

/** Sinal do site atual (texto livre do diagnóstico) -> etiquetas do acervo. Sinal que já é etiqueta casa direto. */
const SINAIS: Record<string, string[]> = {
  sobrio: ["corporate", "calm", "elegant", "minimal", "editorial", "minimal-suico"],
  classico: ["corporate", "elegant", "editorial"],
  formal: ["corporate", "elegant"],
  elegante: ["elegant", "editorial", "luxo-escuro"],
  limpo: ["minimal", "calm", "minimal-suico"],
  moderno: ["bold", "futuristic", "grade-modular", "bento"],
  ousado: ["bold", "brutalista", "tipografia-gigante"],
  escuro: ["luxo-escuro", "tech-neon", "futuristic"],
  colorido: ["playful", "gradiente-malha", "colagem"],
  fotografico: ["foto-cheia", "video-hero", "immersive"],
  animado: ["entrada-ao-aparecer", "parallax", "scroll-suave", "sticky-scroll", "hover-3d"],
};
const alvosDoSinal = (sinal: string): string[] => {
  const s = semAcento(sinal).replace(/\s+/g, "-");
  return [s, ...(SINAIS[s] ?? [])];
};

const etiquetas = (i: ItemDoAcervo) => new Set([...i.estilos, ...(i.conceitos ?? []), ...(i.movimentos ?? [])]);

function afinidade(sinais: string[][], item: ItemDoAcervo): number {
  if (!sinais.length) return 0;
  const tem = etiquetas(item);
  return sinais.filter((alvos) => alvos.some((a) => tem.has(a))).length / sinais.length;
}

const INDICE_EMPACOTADO = (PACOTE as { itens: ItemDoAcervo[] }).itens;
const porUrl = (a: Referencia, b: Referencia) => (a.url < b.url ? -1 : a.url > b.url ? 1 : 0);
const temVisual = (i: ItemDoAcervo) => (i.conceitos?.length ? 1 : 0);

export function escolherReferencias(lead: LeadParaReferencias, n = 3, indice: ItemDoAcervo[] = INDICE_EMPACOTADO): Referencia[] {
  if (!indice.length || n < 1) return [];
  const nicho = nichoDoSegmento(lead.segmento);
  const categoriasDoNicho = new Set(NICHOS[nicho] ?? []);
  const sinais = (lead.sinaisDoSiteAtual ?? []).map(alvosDoSinal).filter((a) => a[0]);
  const vistos = new Set<string>();
  const candidatos: Referencia[] = [];
  for (const item of indice) {
    const chave = item.dominio || item.url;
    if (!item.url || vistos.has(chave)) continue;
    vistos.add(chave);
    const doNicho = item.nicho === nicho || item.categorias.some((c) => categoriasDoNicho.has(c));
    candidatos.push({ ...item, foraDoNicho: !doNicho, pontos: (doNicho ? 1 : 0) + afinidade(sinais, item) });
  }
  const melhor = (a: Referencia, b: Referencia) => b.pontos - a.pontos || temVisual(b) - temVisual(a) || porUrl(a, b);
  candidatos.sort(melhor);

  const escolhidas: Referencia[] = [];
  if (n >= 2) {
    const fora = candidatos.filter((c) => c.foraDoNicho && (sinais.length === 0 || afinidade(sinais, c) > 0));
    const sobra = fora.sort((a, b) => afinidade(sinais, b) - afinidade(sinais, a) || melhor(a, b));
    if (sobra[0]) escolhidas.push(sobra[0]);
  }
  for (const c of candidatos) {
    if (escolhidas.length >= n) break;
    if (!escolhidas.includes(c)) escolhidas.push(c);
  }
  return escolhidas.sort(melhor);
}
