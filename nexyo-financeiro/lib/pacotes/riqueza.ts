import { ENDERECO, temContato } from "./contato";
import { papelDaSecao } from "./conteudo-do-site";
import type { Material } from "./material";
import { foraDoAlfabeto, travasDoTexto, unidadesCitaveisDaBio } from "./validar-direcao-sem-site.rota";
import { CORTADA, ehPergunta, palavrasDe, palavrasDeConteudo, partirEmFrases } from "./vocabulario";

/**
 * "Sem versão magra" (dono, 25/11): o site proposto de quem TEM site usa o material lido. Régua aprovada pela coordenação:
 *   U  = as frases citáveis do site e da bio (a mesma regra de frase inteira da F1/c3), sem os itens de lista;
 *   R1 = a página cita pelo menos min(U, 4) frases distintas do material (herói, sobre e cidade);
 *   R2 = com U >= 4, pelo menos 2 seções de conteúdo além do herói;
 *   R3 = com itens de lista no material, a página mostra pelo menos min(n, 3) deles, iguais (destaques ou serviços);
 *   porteiro: U < 4 e nenhum item -> o pacote vai a `revisar_humano` sem chamar o escritor.
 */

export const MOTIVO_MATERIAL_INSUFICIENTE = "material insuficiente para página completa";
export const TETO_DE_ITENS = 12;
const N_FRASES = 4;
const N_ITENS = 3;

const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const forma = (t: string) => t.normalize("NFKC").normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim().replace(/^[\s.!?;:,]+|[\s.!?;:,]+$/gu, "");

// ─── itens de lista ────────────────────────────────────────────────────────

/** Letras latinas, dígitos, a pontuação simples e as marcas de citação (o travessão de "Projeto – Onde passa" fica). */
const ALFABETO_DO_ITEM = /^[\p{Script=Latin}\p{M}0-9 .,;:!?()\-/%&+ºª°"'“”‘’«»—–]+$/u;
/** Primeira palavra que é chamada para ação (botão, link), não item. */
const CTA = new Set(lista("acesse acessar fale falar pedir peca solicite solicitar agende agendar clique saiba veja ver confira entre ligue chame baixe compre comprar assine inscreva cadastre conheca envie enviar mande contrate garanta reserve orcamento leia voltar role trabalhe"));
/** Primeira palavra de título de seção ("Nossos serviços", "Quem somos", "Áreas em que atuamos"), não item. */
const TITULO = new Set(lista("nossos nossas nosso nossa sobre quem como porque areas conheca marcas somos"));
/** Fala com o visitante (frase de venda, não item). */
const PESSOA = new Set(lista("voce voces seu sua seus suas vamos eu meu minha te comigo conosco"));
/** Menu em outra língua (inglês, espanhol): fora. */
const ESTRANGEIRA = new Set(lista("the our and for more about with your from learn visit explore featured state la los las el del y hoy go to"));
const REDE = /(?<![\p{L}])(?:instagram|facebook|linkedin|youtube|tiktok|twitter|whatsapp|vimeo|pinterest|spotify|behance)(?![\p{L}])/iu;
const DINHEIRO = /R\$|(?<![\p{L}])(?:reais|gratis|preco|precos|desconto|promocao|parcela\w*|parcelamento|pagamento|cartao|juros|frete|\d+x)(?![\p{L}])|\d+\s*%/u;
/** Rodapé, aviso legal, menu, loja e horário (sem acento): não é conteúdo do lead. */
const RODAPE = /(?<![\p{L}])(?:politica de privacidade|termos de uso|direitos reservados|copyright|home ?page|menu|cookies?|carrinho|segunda a sexta|entrega em|horario|\d{1,2} ?h(?:\d{2})?)(?![\p{L}])|©/u;
/** Endereço (logradouro), telefone (7+ dígitos seguidos, com espaço, ponto ou hífen) e contato. */
const LOGRADOURO = /^(?:rua|r|avenida|av|travessa|tv|alameda|al|rodovia|rod|estrada|praca|largo|quadra|qd)(?![\p{L}])/u;
export const pareceEndereco = (t: string): boolean => LOGRADOURO.test(semAcento(t.trim())) || /\d(?:[\s.-]?\d){6,}/u.test(t) || temContato(t) || ENDERECO.test(t);
/** Ruído de site (CTA, título de seção curto, rede social, rodapé, endereço): nem item, nem frase de U. */
function ehRuido(x: string): boolean {
  const toks = semAcento(x).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const titulo = !/[.!?]$/u.test(x.trim()); // título de seção não fecha em ponto
  return CTA.has(toks[0]) || (titulo && TITULO.has(toks[0])) || (titulo && palavrasDe(x).length <= 4 && !!papelDaSecao(x)) || REDE.test(x) || RODAPE.test(semAcento(x)) || pareceEndereco(x);
}
function lista(t: string): string[] { return t.split(/\s+/).map(semAcento); }

/**
 * Um trecho do site que é ITEM de lista (projeto, trabalho, serviço, área): curto, sem ponto final, começa com maiúscula ou
 * dígito, sem pergunta nem vírgula, e não é menu, botão, rede social, título de seção, frase de venda, entidade HTML,
 * nota com estrelas, nome colado ("BMBruna MartinsAvaliação"), outra língua, preço ou o nome da empresa.
 */
export function ehItemDeLista(trecho: string, empresa: string): boolean {
  const x = trecho.trim();
  if (x.length < 3 || x.length > 120 || palavrasDe(x).length > 14) return false;
  if (!/^[\p{Lu}\p{N}]/u.test(x) || /[.?:;,–—-]$/u.test(x) || CORTADA.test(x) || /[,?]/u.test(x)) return false;
  if (x.endsWith("!") && !/[–—]/u.test(x)) return false;
  if (!ALFABETO_DO_ITEM.test(x.normalize("NFC")) || /&[#\w]+;/u.test(x)) return false;
  if (/\d\p{L}{3,}/u.test(x) || /\p{Ll}\p{Lu}/u.test(x) || /\p{Lu}\p{Lu}\p{Ll}/u.test(x)) return false;
  if (palavrasDeConteudo(x).length < 2) return false;
  const letras = x.replace(/[^\p{L}]/gu, "");
  if (letras.length > 3 && letras === letras.toUpperCase()) return false;
  if (x.split(/\s+/).some((w) => { const l = w.replace(/[^\p{L}]/gu, ""); return l.length >= 4 && l === l.toUpperCase(); })) return false;
  const toks = semAcento(x).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (ehRuido(x)) return false;
  if (toks.some((w) => ESTRANGEIRA.has(w) || PESSOA.has(w))) return false;
  if (DINHEIRO.test(semAcento(x))) return false;
  if (empresa.trim() && semAcento(x).includes(semAcento(empresa.trim()))) return false;
  return true;
}

/** Os itens de lista dos trechos do site, na ordem, sem repetir, até `TETO_DE_ITENS`. */
export function itensDoSite(trechos: readonly string[], empresa: string): string[] {
  const out: string[] = [];
  for (const t of trechos) {
    const x = t.trim();
    if (ehItemDeLista(x, empresa) && !out.includes(x)) out.push(x);
    if (out.length >= TETO_DE_ITENS) break;
  }
  return out;
}

// ─── U e o porteiro ────────────────────────────────────────────────────────

const MARCA_DE_CITACAO = /["'“”‘’«»„‹›—–]/u;
/** Frase inteira do site que o escritor pode citar no texto corrido: a mesma régua da bio (F1/c3). */
const fraseCitavel = (f: string) => !ehPergunta(f) && !CORTADA.test(f) && palavrasDeConteudo(f).length >= 2 && f.length <= 300 && !ehRuido(f)
  && !MARCA_DE_CITACAO.test(f) && !foraDoAlfabeto(f) && travasDoTexto(f).length === 0;

/** U: as frases citáveis do material (site e bio), distintas, na forma de comparar; os itens de lista não contam. */
export function frasesCitaveisDoMaterial(m: Material): string[] {
  const itens = new Set(m.itens.map((i) => forma(i.texto)));
  const site = (m.siteDoLead?.trechos ?? []).filter((t) => !itens.has(forma(t))).flatMap(partirEmFrases).filter(fraseCitavel);
  const bio = unidadesCitaveisDaBio(m.bio).filter((f) => !ehRuido(f));
  return [...new Set([...site, ...bio].map(forma).filter((f) => f && !itens.has(f)))];
}

/** O porteiro: com U < 4 e nenhum item, não há página completa a escrever. */
export function materialSuficiente(m: Material): boolean {
  return m.itens.length > 0 || frasesCitaveisDoMaterial(m).length >= N_FRASES;
}

// ─── a régua sobre o escrito ───────────────────────────────────────────────

type FraseEscrita = { frase: string; citacao: string };
type SecaoEscritaMinima =
  | { tipo: "hero"; chamada?: FraseEscrita; subtitulo?: FraseEscrita }
  | { tipo: "sobre" | "cidade"; texto: FraseEscrita[] }
  | { tipo: "servicos" | "destaques"; itens: string[] }
  | { tipo: "depoimentos" };

/**
 * R1, R2 e R3 sobre o site escrito (já no esquema). Devolve os motivos, em português, para o escritor corrigir.
 * As citações já passaram pelas travas (cada uma é uma frase inteira do material); aqui só se conta.
 */
export function conferirRiqueza(site: { secoes: readonly unknown[] }, m: Material): string[] {
  const secoes = site.secoes as readonly SecaoEscritaMinima[];
  const motivos: string[] = [];
  const U = frasesCitaveisDoMaterial(m).length;
  // conta toda frase inteira do site ou da bio (a com número também, se as travas a aceitaram); item, achado, menu,
  // CTA e rodapé não (re-revisão Sonnet do c27e8551, P2: "Acesse agora!" citado contava no R1)
  const itensDoMaterial = new Set(m.itens.map((i) => forma(i.texto)));
  const frasesDeU = new Set([...(m.siteDoLead?.trechos ?? []), ...(m.bio ?? "").split("\n")].flatMap(partirEmFrases).filter((f) => !ehRuido(f)).map(forma).filter((f) => f && !itensDoMaterial.has(f)));
  const citadas = new Set<string>();
  // o escrito pode vir fora do esquema (as travas já dizem onde): aqui só se conta o que está de pé
  const lista = <T,>(v: unknown): T[] => (Array.isArray(v) ? v : []);
  for (const s of secoes) {
    if (!s || typeof s !== "object") continue;
    const fs = s.tipo === "hero" ? [s.chamada, s.subtitulo] : s.tipo === "sobre" || s.tipo === "cidade" ? lista<FraseEscrita>(s.texto) : [];
    for (const f of fs) if (f && typeof f === "object" && typeof f.citacao === "string" && f.citacao.trim()) { const k = forma(f.citacao); if (frasesDeU.has(k)) citadas.add(k); }
  }
  const r1 = Math.min(U, N_FRASES);
  // só conta frase do site ou da bio: citar um item ou o título de um achado não vale
  if (citadas.size < r1) {
    motivos.push(`site: R1 — o material tem ${U} frases citáveis e a página cita ${citadas.size}; cite pelo menos ${r1} frases distintas do material (em "sobre", "cidade" e no herói), cada uma inteira`);
  }
  const conteudo = secoes.filter((s) => s && typeof s === "object" && s.tipo !== "hero").length;
  if (U >= N_FRASES && conteudo < 2) {
    motivos.push(`site: R2 — com ${U} frases citáveis no material, a página tem de ter pelo menos 2 seções além do herói (tem ${conteudo}); reparta as frases entre "sobre" e "cidade" ou use os itens em "destaques"`);
  }
  const itens = new Set(m.itens.map((i) => forma(i.texto)));
  const r3 = Math.min(itens.size, N_ITENS);
  if (r3 > 0) {
    const mostrados = new Set(secoes.flatMap((s) => (s && (s.tipo === "destaques" || s.tipo === "servicos") ? lista<unknown>(s.itens) : [])).filter((t): t is string => typeof t === "string").map(forma).filter((t) => itens.has(t)));
    if (mostrados.size < r3) {
      motivos.push(`site: R3 — o material tem ${itens.size} itens de lista (material.itens) e a página mostra ${mostrados.size}; ponha a seção "destaques" com pelo menos ${r3} deles, iguais`);
    }
  }
  return motivos;
}

