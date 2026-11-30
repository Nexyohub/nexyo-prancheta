import { validarVisualDoSite, type EstiloDaPeca, type Tom, type VisualDoSite } from "./direcao";

/**
 * O site proposto do pacote, como a página pública o renderiza. Desde a Etapa 2 (24/11) o texto é ESCRITO pela IA no
 * daemon (`escrito.ts`) a partir do `material` do lead e conferido pelas travas; o código só põe o que é do cadastro ou
 * da direção (nome e cidade/UF no herói, host do domínio, nicho, tom e visual). Não há gerador de site por código.
 * Sites gravados antes disso continuam com o mesmo formato (sem serviços nem depoimentos) e renderizam igual.
 */

export type TipoDeSecao = "hero" | "servicos" | "sobre" | "cidade" | "depoimentos" | "destaques";
export type Secao =
  /**
   * `composicao` (25/11): o destaque ao lado do título, escolhido pela IA (serviços ou itens do material). Ausente só em
   * site gravado antes disso, que segue mostrando os serviços como antes.
   */
  | { tipo: "hero"; titulo: string; local: string | null; chamada?: string; subtitulo?: string; composicao?: string[]; monograma?: string }
  | { tipo: "sobre"; titulo: string; texto: string }
  | { tipo: "cidade"; titulo: string; texto: string }
  | { tipo: "servicos"; titulo: string; itens: string[] }
  /** Itens de lista do site do lead (projetos, trabalhos), iguais a `material.itens`; o travessão fica. */
  | { tipo: "destaques"; titulo: string; itens: string[] }
  | { tipo: "depoimentos"; titulo: string; itens: { texto: string; autor: string }[] };
/** Só sites gravados antes da Etapa 2: a falha medida do site e as seções da proposta. */
export type AntesDepoisDoSite = { antes: { titulo: string; evidencia: string; fonte: string }; depois: string[] };
/**
 * `tom`, `estilo` e `antesDepois` são opcionais (sites antigos). `fontes` é só o host do domínio cadastrado.
 * `visual`: a direção visual própria do lead (paleta, fontes, layout), feita pela Prancheta, SEM o `tom`; a página só a
 * aplica se ela passar de novo em `validarVisualDoSite`.
 */
export type SiteProposto = {
  versao: 1; nicho: string; secoes: Secao[]; cta: { rotulo: string }; fontes: string[];
  /** Escritos pela IA e conferidos (TUDO IA, 25/11): a nota da seção de contato e o título das fontes do rodapé. */
  textos?: { notaDoContato: string; tituloDasFontes: string };
  tom?: Tom; direcao?: "prancheta" | "codigo";
  estilo?: EstiloDaPeca; antesDepois?: AntesDepoisDoSite;
  visual?: VisualDoSite;
};

/** O tom de cada nicho: uma das quatro famílias da paleta Noite. Nicho fora da lista fica no petróleo. */
export const TOM_DO_NICHO: Record<string, Tom> = {
  advocacia: "petroleo", arquitetura: "petroleo", construtoras: "petroleo", industria: "petroleo", imoveis: "petroleo",
  clinicas: "pinho", servicos: "pinho", locais: "pinho",
  creators: "ametista", produtoras: "ametista",
  comercio: "laranja", alimentacao: "laranja",
};
export const tomDoNicho = (segmento: string): Tom => TOM_DO_NICHO[segmento] ?? "petroleo";

/** A direção visual que a página aplica: a gravada, conferida de novo na leitura (o JSON veio do banco). */
export const visualDoSite = (site: SiteProposto): VisualDoSite | null => (site.visual ? validarVisualDoSite(site.visual) : null);
