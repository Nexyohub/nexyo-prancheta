import LIMITES from "./direcao-limites.json";
import DIRECAO_DA_PRANCHETA from "./direcao-prancheta.json";
import type { TipoDeSecao } from "./site-proposto";

/**
 * A direção por nicho da Prancheta (o agente de design, `agentes/producao-sites.md`) aplicada ao gerador do pacote.
 *
 * A Prancheta escolhe, para cada segmento, a ordem das seções do site, os títulos de "serviços" e "sobre", a família
 * de tom da página e o modelo da demonstração de plataforma. Ela NÃO escreve texto da página: cada escolha tem de
 * estar em `direcao-limites.json`. Entrada fora dos limites (ou ausente) = `null`, e o gerador usa a régua do código
 * (`REGUA`, `TOM_DO_NICHO`, `COM_CHECKOUT`). É o fallback: a peça sai mesmo se o agente falhar ou errar.
 *
 * O arquivo `direcao-prancheta.json` é escrito por `agentes/prancheta-direcao.mjs` (1 chamada do Claude, com teto)
 * e versionado: a direção muda por commit revisado, nunca em produção.
 */

export type Tom = "petroleo" | "pinho" | "ametista" | "laranja";
export type ModeloDePlataforma = "agendamento" | "checkout";
/**
 * O visual da peça, por nicho. Cada alavanca é uma escolha fechada que o CSS (`pacote.css`) resolve só com tokens:
 * - ritmo: `claro` (todo o miolo claro) ou `alternado` (faixas escuras alternadas entre as seções);
 * - acento: a cor dos botões e das marcas pequenas. `neutro` ou a família do tom; com tom petróleo (neutro), livre;
 * - heroi: `painel` (bloco escuro do tom), `dividido` (nome à esquerda, ficha observada à direita), `tipografico`;
 * - densidade: o respiro entre as seções; entrada: só o herói sobe (`heroi`) ou as seções também (`secoes`),
 *   sempre desligado com `prefers-reduced-motion`;
 * - prova: `lista`, `destaque` (o 1º depoimento grande), `numeros` (contagens do que foi observado) ou
 *   `antes_depois` (só com a falha do site observada). Sem o fato, a peça cai em `lista`.
 */
export type Ritmo = "claro" | "alternado";
export type Acento = "neutro" | "pinho" | "ametista" | "laranja";
export type Heroi = "painel" | "dividido" | "tipografico";
export type Densidade = "compacta" | "padrao" | "arejada";
export type Entrada = "heroi" | "secoes";
export type Prova = "lista" | "destaque" | "numeros" | "antes_depois";
export type EstiloDaPeca = { ritmo: Ritmo; acento: Acento; heroi: Heroi; densidade: Densidade; entrada: Entrada; prova: Prova };

export type DirecaoDoNicho = {
  /** As 4 seções depois do hero, numa ordem. O hero vem sempre primeiro. */
  ordem: Exclude<TipoDeSecao, "hero">[];
  servicos: string;
  sobre: string;
  tom: Tom;
  plataforma: ModeloDePlataforma;
  estilo: EstiloDaPeca;
};

type Limites = {
  nichos: string[]; secoes: string[]; titulosDeServicos: string[]; titulosDoSobre: string[];
  tons: string[]; modelosDePlataforma: string[]; motivoMax: number;
  estilo: Record<keyof EstiloDaPeca, string[]>; estiloPadrao: EstiloDaPeca;
};
export const LIMITES_DA_DIRECAO: Limites = LIMITES as Limites;
/** O visual de hoje (antes das alavancas): é o que vale sem direção ou sem `estilo` na entrada. */
export const ESTILO_PADRAO: EstiloDaPeca = LIMITES_DA_DIRECAO.estiloPadrao;
const CHAVES_DO_ESTILO = ["ritmo", "acento", "heroi", "densidade", "entrada", "prova"] as const;

/** `estilo` ausente = o padrão; presente, cada chave tem de estar nos limites e o acento tem de casar com o tom. */
export function validarEstilo(x: unknown, tom: string, limites: Limites = LIMITES_DA_DIRECAO): EstiloDaPeca | null {
  if (x === undefined) return { ...limites.estiloPadrao };
  if (!ehObj(x) || Object.keys(x).some((k) => !(CHAVES_DO_ESTILO as readonly string[]).includes(k))) return null;
  const fora = { ...limites.estiloPadrao } as Record<string, string>;
  for (const k of CHAVES_DO_ESTILO) {
    if (x[k] === undefined) continue;
    if (!umDe(limites.estilo[k], x[k])) return null;
    fora[k] = x[k] as string;
  }
  // Uma cor de acento por peça: com tom colorido, o acento é ele mesmo ou neutro.
  if (fora.acento !== "neutro" && tom !== "petroleo" && fora.acento !== tom) return null;
  return fora as EstiloDaPeca;
}

const ehObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const umDe = (lista: string[], v: unknown): v is string => typeof v === "string" && lista.includes(v);

const CHAVES_DA_ENTRADA = ["ordem", "servicos", "sobre", "tom", "plataforma", "motivo", "estilo"];

/** Uma entrada da Prancheta, conferida campo a campo. Qualquer campo fora dos limites invalida a entrada inteira. */
export function validarDirecaoDoNicho(x: unknown, limites: Limites = LIMITES_DA_DIRECAO): DirecaoDoNicho | null {
  if (!ehObj(x)) return null;
  const { ordem, servicos, sobre, tom, plataforma, motivo } = x;
  if (Object.keys(x).some((k) => !CHAVES_DA_ENTRADA.includes(k))) return null;
  if (!Array.isArray(ordem) || ordem.length !== limites.secoes.length) return null;
  if (!ordem.every((s) => umDe(limites.secoes, s)) || new Set(ordem).size !== ordem.length) return null;
  if (!umDe(limites.titulosDeServicos, servicos) || !umDe(limites.titulosDoSobre, sobre)) return null;
  if (!umDe(limites.tons, tom) || !umDe(limites.modelosDePlataforma, plataforma)) return null;
  if (motivo !== undefined && (typeof motivo !== "string" || motivo.length > limites.motivoMax)) return null;
  const estilo = validarEstilo(x.estilo, tom, limites);
  if (!estilo) return null;
  return { ordem: ordem as DirecaoDoNicho["ordem"], servicos, sobre, tom: tom as Tom, plataforma: plataforma as ModeloDePlataforma, estilo };
}

/** A direção do segmento, ou `null` (sem direção válida: o gerador usa a régua do código). */
export function direcaoDoNicho(segmento: string, arquivo: unknown = DIRECAO_DA_PRANCHETA): DirecaoDoNicho | null {
  if (!ehObj(arquivo) || arquivo.versao !== 1 || !ehObj(arquivo.nichos)) return null;
  if (!LIMITES_DA_DIRECAO.nichos.includes(segmento) || !Object.hasOwn(arquivo.nichos, segmento)) return null;
  return validarDirecaoDoNicho(arquivo.nichos[segmento]);
}

// ---------- Direção visual por lead (Task 5) ----------
//
// A Prancheta, no daemon do Mac, devolve UMA direção visual por lead (`direcao-do-lead.ts`): paleta, tipografia (Google
// Fonts), layout e tom. Aqui só o que a página e o Worker também precisam: o formato, a validação (esquema fechado e
// contraste AA medido) e a URL da folha de fonte. Nada aqui chama IA nem importa o acervo.

export const LAYOUTS = ["editorial", "cartoes", "hero-imagem", "lista"] as const;
export type Layout = (typeof LAYOUTS)[number];
/**
 * O que cada layout faz no `pacote.css` (`.pk-site[data-visual=...]`), dito para a revisora: ela lê um resumo do HTML,
 * não o CSS, e sem isto confunde o herói do nicho com o layout aplicado. Mudou a regra no CSS, muda aqui.
 */
export const EFEITO_DO_LAYOUT: Record<Layout, string> = {
  editorial: "herói sem painel, com o nome grande na cor do texto sobre o fundo e borda fina embaixo; CTA no acento; títulos das seções na cor do texto",
  cartoes: "herói em painel no acento; os serviços viram uma grade de cartões na cor de apoio",
  "hero-imagem": "herói em painel no acento ocupando a primeira dobra (até 86% da altura da tela); sem foto, porque o lead não tem uma observada",
  lista: "herói curto, sem altura mínima; serviços em linhas discretas; o conteúdo sobe",
};
/** O herói do nicho (`data-heroi`), que vale quando não há layout da direção. */
export const EFEITO_DO_HEROI: Record<Heroi, string> = {
  painel: "bloco escuro do tom com o nome e o CTA",
  dividido: "nome à esquerda e a ficha com até 4 serviços observados à direita",
  tipografico: "sem painel, só o nome grande sobre o fundo claro",
};
export type Paleta = { fundo: string; texto: string; acento: string; apoio: string };
export type Tipografia = { titulo: string; corpo: string };
/** `tom` é a voz em poucas palavras (vai para a nota e para a revisão, nunca para a página). */
export type DirecaoVisual = { paleta: Paleta; tipografia: Tipografia; layout: Layout; tom: string };
/**
 * O ritmo da página escolhido pela IA (TUDO IA, 25/11): faixas claras ou alternadas, o respiro entre as seções e o que
 * sobe ao entrar. O código só confere que é uma das opções que o `pacote.css` resolve.
 */
export type EstiloDoVisual = { ritmo: Ritmo; densidade: Densidade; entrada: Entrada };
export const OPCOES_DO_ESTILO: { [K in keyof EstiloDoVisual]: readonly EstiloDoVisual[K][] } = {
  ritmo: LIMITES_DA_DIRECAO.estilo.ritmo as Ritmo[],
  densidade: LIMITES_DA_DIRECAO.estilo.densidade as Densidade[],
  entrada: LIMITES_DA_DIRECAO.estilo.entrada as Entrada[],
};
const CHAVES_DO_ESTILO_DO_VISUAL = ["ritmo", "densidade", "entrada"] as const;
/**
 * O visual que a página e o JSON público levam: a direção SEM o `tom` (frase livre da IA, que só a revisora lê).
 * Achado do Sonnet (24/11): o `tom` ia no site gravado e no pacote público. Desde 25/11 leva também o ritmo escolhido
 * pela IA (`EstiloDoVisual`); o visual gravado antes disso não o tem e a página usa o `ESTILO_PADRAO` só para ele.
 */
export type VisualDoSite = Omit<DirecaoVisual, "tom"> & Partial<EstiloDoVisual>;

/** As famílias do Google Fonts que a direção pode pedir (lista fechada: nome fora dela invalida a resposta). */
export const FONTES_GOOGLE: readonly string[] = [
  "Inter", "DM Sans", "Manrope", "Plus Jakarta Sans", "Work Sans", "IBM Plex Sans", "Source Sans 3", "Nunito Sans", "Lato",
  "Open Sans", "Montserrat", "Raleway", "Poppins", "Outfit", "Space Grotesk", "Sora", "Figtree", "Archivo", "Libre Franklin",
  "Karla", "Rubik", "Barlow", "Josefin Sans", "Syne", "Bricolage Grotesque", "Oswald",
  "Playfair Display", "Cormorant Garamond", "Libre Baskerville", "Lora", "Merriweather", "EB Garamond", "DM Serif Display",
  "Fraunces", "Crimson Pro", "Spectral", "Bodoni Moda", "Instrument Serif", "Newsreader", "Literata",
];

/** AA para texto normal (WCAG 2.x). */
export const CONTRASTE_AA = 4.5;
const HEX = /^#[0-9a-f]{6}$/i;

function luminancia(hex: string): number {
  const canal = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5);
}

/** Razão de contraste WCAG entre duas cores `#rrggbb` (1 a 21). */
export function contraste(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/**
 * Os três pares que a página usa com texto, medidos: texto no fundo, texto no apoio (faixa do "sobre") e o rótulo do
 * botão (cor do fundo sobre o acento). Devolve o primeiro par abaixo de AA, ou `null`.
 */
export function parAbaixoDeAA(p: Paleta): string | null {
  const pares: [string, string, string][] = [["texto/fundo", p.texto, p.fundo], ["texto/apoio", p.texto, p.apoio], ["botão (fundo/acento)", p.fundo, p.acento]];
  for (const [nome, a, b] of pares) if (contraste(a, b) < CONTRASTE_AA) return `${nome} ${contraste(a, b).toFixed(2)}:1`;
  return null;
}

const CHAVES_DA_VISUAL = ["paleta", "tipografia", "layout", "tom"];
const so = (x: Record<string, unknown>, chaves: string[]) => Object.keys(x).every((k) => chaves.includes(k)) && chaves.every((k) => k in x);

/**
 * A resposta da IA conferida pelo esquema fechado e pelo contraste, com o MOTIVO do primeiro desvio (volta à IA na
 * refação). O código só valida: nunca escolhe nem completa uma cor, fonte ou layout.
 */
export function lerDirecaoVisual(x: unknown, chaves: readonly string[] = CHAVES_DA_VISUAL): { ok: true; direcao: DirecaoVisual } | { ok: false; motivo: string } {
  const nao = (motivo: string) => ({ ok: false as const, motivo: `direção visual: ${motivo}` });
  if (!ehObj(x)) return nao("a resposta não é um objeto JSON");
  const extras = Object.keys(x).filter((k) => !chaves.includes(k));
  if (extras.length) return nao(`chave fora do esquema (extra): ${extras.slice(0, 4).map((k) => k.slice(0, 30)).join(", ")}`);
  const faltam = chaves.filter((k) => x[k] === undefined);
  if (faltam.length) return nao(`faltando: ${faltam.join(", ")}`);
  const { paleta, tipografia, layout, tom } = x;
  if (!ehObj(paleta) || !so(paleta, ["fundo", "texto", "acento", "apoio"])) return nao("paleta tem de ter fundo, texto, acento e apoio, e só elas");
  if (!Object.values(paleta).every((c) => typeof c === "string" && HEX.test(c))) return nao("as cores da paleta são #rrggbb");
  if (!ehObj(tipografia) || !so(tipografia, ["titulo", "corpo"])) return nao("tipografia tem de ter titulo e corpo, e só eles");
  for (const f of [tipografia.titulo, tipografia.corpo]) {
    if (!umDe(FONTES_GOOGLE as string[], f)) return nao(`a fonte ${typeof f === "string" ? `“${f.slice(0, 40)}”` : ""} não está na lista carregável do Google Fonts`);
  }
  if (!umDe(LAYOUTS as unknown as string[], layout)) return nao(`layout tem de ser um de ${LAYOUTS.join(", ")}`);
  if (typeof tom !== "string" || !tom.trim() || tom.length > 120) return nao("tom: texto de 1 a 120 caracteres");
  const p = { fundo: (paleta.fundo as string).toLowerCase(), texto: (paleta.texto as string).toLowerCase(), acento: (paleta.acento as string).toLowerCase(), apoio: (paleta.apoio as string).toLowerCase() };
  const abaixo = parAbaixoDeAA(p);
  if (abaixo) return nao(`contraste abaixo de AA (4,5:1) em ${abaixo}`);
  return { ok: true, direcao: { paleta: p, tipografia: { titulo: tipografia.titulo as string, corpo: tipografia.corpo as string }, layout: layout as Layout, tom: tom.trim() } };
}

/** O ritmo escolhido pela IA conferido contra as opções do CSS. `null` = algum fora (com o motivo). */
export function motivoDoEstilo(x: Record<string, unknown>): string | null {
  for (const k of CHAVES_DO_ESTILO_DO_VISUAL) {
    if (!(OPCOES_DO_ESTILO[k] as readonly string[]).includes(x[k] as string)) return `direção visual: ${k} tem de ser um de ${OPCOES_DO_ESTILO[k].join(", ")}`;
  }
  return null;
}

/** A resposta da IA conferida pelo esquema fechado e pelo contraste. Qualquer desvio = `null`. */
export function validarDirecaoVisual(x: unknown): DirecaoVisual | null {
  const r = lerDirecaoVisual(x);
  return r.ok ? r.direcao : null;
}

/**
 * O visual gravado conferido de novo (o JSON veio do banco ou do daemon): mesmo esquema fechado e contraste AA da direção,
 * e o `tom` sai sempre. Aceita o `tom` só para ler o site gravado antes desta regra; a rota exige o visual já sem ele.
 */
export function validarVisualDoSite(x: unknown): VisualDoSite | null {
  if (!ehObj(x)) return null;
  // o ritmo (25/11) é opcional só para ler o visual gravado antes dele; presente, é um por um das opções do CSS
  const estilo: Partial<EstiloDoVisual> = {};
  const base: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(x)) {
    if (!(CHAVES_DO_ESTILO_DO_VISUAL as readonly string[]).includes(k)) { base[k] = v; continue; }
    if (!(OPCOES_DO_ESTILO[k as keyof EstiloDoVisual] as readonly unknown[]).includes(v)) return null;
    (estilo as Record<string, unknown>)[k] = v;
  }
  const v = validarDirecaoVisual("tom" in base ? base : { ...base, tom: "-" });
  if (!v) return null;
  const { tom: _tom, ...visual } = v;
  return { ...visual, ...estilo };
}

/** As cores de hoje (tokens Noite e Vidro de `app/ui/tokens.css`) por família de tom: é a direção do nicho. */
const ACENTO_DO_TOM: Record<Tom, string> = { petroleo: "#12202f", pinho: "#4c7563", ametista: "#5e56a0", laranja: "#9c5730" };
const LAYOUT_DO_HEROI: Record<Heroi, Layout> = { painel: "hero-imagem", dividido: "cartoes", tipografico: "editorial" };

/** A direção visual do nicho (tom e herói), com a fonte do DS. Não é mais reserva do pacote com site (TUDO IA, 25/11): só o caminho sem site e os testes a usam. */
export function direcaoVisualDoNicho(tom: Tom, estilo: EstiloDaPeca = ESTILO_PADRAO): DirecaoVisual {
  return {
    paleta: { fundo: "#f7f7f4", texto: "#0a111c", acento: ACENTO_DO_TOM[tom], apoio: "#ebf0f2" },
    tipografia: { titulo: "Inter", corpo: "Inter" },
    layout: LAYOUT_DO_HEROI[estilo.heroi],
    tom: `o do nicho (${tom})`,
  };
}

/** UMA folha do Google Fonts com `display=swap` para as duas famílias (uma só quando são iguais). */
export function urlDaFonte(t: Tipografia): string {
  const familias = [...new Set([t.titulo, t.corpo])].map((f) => `family=${encodeURIComponent(f).replace(/%20/g, "+")}`);
  return `https://fonts.googleapis.com/css2?${familias.join("&")}&display=swap`;
}

/** As variáveis CSS da direção visual (site e demo usam as mesmas): 4 cores e 2 fontes; o layout vai em `data-visual`. */
export function varsDoVisual(visual: VisualDoSite): Record<string, string> {
  return {
    "--pk-v-fundo": visual.paleta.fundo, "--pk-v-texto": visual.paleta.texto, "--pk-v-acento": visual.paleta.acento, "--pk-v-apoio": visual.paleta.apoio,
    "--pk-v-fonte-titulo": `"${visual.tipografia.titulo}", var(--nx-font)`, "--pk-v-fonte-corpo": `"${visual.tipografia.corpo}", var(--nx-font)`,
  };
}
