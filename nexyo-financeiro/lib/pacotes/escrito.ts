import { citaPreco, semMedicaoDoDiagnostico } from "@/lib/fluxo/negocio";
import type { Achado, ItemEscopo } from "@/lib/hub/tipos";
import { localDoCadastro } from "./cadastro";
import { ENDERECO, naoLogavel, semEsquemaDoMedidor, temContato } from "./contato";
import type { Demo, DemoAgente, DemoPlataforma, DemoSistema, DemoSiteFalha } from "./demo";
import { tomDoNicho, type Secao, type SiteProposto } from "./site-proposto";
import type { VisualDoSite } from "./direcao";
import { fontesDoMaterial, textosDoMaterial, UF_POR_EXTENSO, type Material } from "./material";
import { conferirRiqueza, pareceEndereco, TETO_DE_ITENS } from "./riqueza";
import { ehObjeto } from "./tipos";
import { citacaoNoMaterial, ehPergunta, fraseDaCitacao, palavrasDe, palavrasDeConteudo, partirEmFrases, type TipoDeRotulo } from "./vocabulario";

/**
 * O que o escritor IA devolve (proposta, demo, site e texto do relatório) num ESQUEMA FECHADO, e as TRAVAS, que são só
 * validação (nunca geração: não há molde nem texto de reserva por código). O MESMO código confere no daemon (antes de
 * gravar) e no Hub (`rota-da-prancheta.ts`, que não confia no daemon). Só imports sem IA nem React: o Worker o importa.
 *
 * VOCABULÁRIO FECHADO e falha fechada (conserto 3, 25/11, depois da revisão Sonnet do 26345607; mesma lição da F1):
 *   - TODA FRASE DE TEXTO CORRIDO (chamada e subtítulo do herói, sobre, cidade, texto do relatório, perguntas e respostas
 *     da demo, entregáveis da proposta, o "depois" da demo) é `{frase, citacao}`: uma frase só, e a citação é o trecho do
 *     material de onde saiu, conferido LITERAL com limite de palavra nas duas pontas (como a F1), com pelo menos 2
 *     palavras, dentro de uma frase do material e sem pular a negação de antes (`citacaoNoMaterial`). Sem citação, reprova.
 *   - UMA CITAÇÃO POR FRASE (conserto 4) e A CITAÇÃO É A FRASE INTEIRA DO MATERIAL (conserto 5, revisão Sonnet r3 do
 *     2d9c3b65): a citação é uma frase inteira do material, nunca um pedaço (o pedaço "Frete e instalação" de "Frete e
 *     instalação: não incluídos." inverte o sentido); a frase escrita traz todas as palavras da citação, na mesma ordem,
 *     e só pode tirar artigo; fora dela só artigo, preposição simples e "e" (`fraseDaCitacao`). Por construção, nunca
 *     por lista de negações. A mesma frase do material não aparece duas vezes no site.
 *   - RÓTULOS ESCRITOS PELA IA (TUDO IA, dono 25/11; sem lista fechada): títulos de seção, CTA, título da proposta,
 *     escopo, entregável sem citação, título da necessidade sem achado, passos, campos, andamento e o fecho da resposta
 *     da demo (junto de uma frase citada). A trava (`conferirRotulo`): tamanho, alfabeto, contato, sem aspas, sem autor
 *     de depoimento, sem preço, sem promessa e sem algarismo (número só entra por citação literal do material). O
 *     "depois" da demo não leva rótulo: só conteúdo do lead.
 *   - TÍTULO DO HERÓI: o nome do lead ou uma frase inteira das seções do site lido (nunca achado medido nem bio).
 *   - ALFABETO FECHADO: letras latinas com os acentos do português, dígitos 0-9 e pontuação básica.
 *   - FRASE COM ALGARISMO: é, inteira e sozinha, uma frase do material (a citação é ela mesma), com pelo menos 2
 *     palavras de conteúdo além do número: o ponto não cola um número solto do material a uma alegação nova.
 *   - PREÇO E GRÁTIS nunca, nem literal, em TODA folha (também serviço, depoimento e evidência).
 *   - MATERIAL TIPADO: depoimento (texto e autor) só de `material.depoimentos`, serviço só de `material.servicos`,
 *     destaque só de `material.itens`, evidência e título do diagnóstico só de um achado medido. Sem depoimento no
 *     material, não há seção de depoimentos.
 *   - CITAÇÃO (aspas, apóstrofo, travessão) e nome de autor de depoimento só na seção de depoimentos; o destaque é o item
 *     copiado igual (o travessão dele fica).
 *   - RIQUEZA (`conferirRiqueza`, sem versão magra): R1, R2 e R3 sobre o site.
 *   - nenhuma peça leva telefone, e-mail, @ ou endereço; `fonte` só uma fonte do material.
 * A lente de fidelidade (`fidelidade.ts`) fica como rede extra, também com falha fechada.
 * Cada reprovação diz ONDE e o trecho (nunca o contato achado), e volta ao escritor como motivo de correção.
 */

/** Uma frase de texto corrido e a citação LITERAL do trecho do material de onde saiu (conferida com limite de palavra). */
export type Frase = { frase: string; citacao: string };
/** Item de lista que é frase citada, ou rótulo escrito pela IA (`citacao: null`, passa pela trava do rótulo). */
export type ItemCitado = { frase: string; citacao: string | null };

export type SecaoEscrita =
  /** `composicao`: o que a IA põe em destaque ao lado do título (serviços ou itens do material, iguais). */
  | { tipo: "hero"; titulo: string; chamada?: Frase; subtitulo?: Frase; composicao?: string[]; monograma?: string }
  | { tipo: "sobre"; titulo: string; texto: Frase[] }
  | { tipo: "cidade"; titulo: string; texto: Frase[] }
  | { tipo: "servicos"; titulo: string; itens: string[] }
  | { tipo: "destaques"; titulo: string; itens: string[] }
  | { tipo: "depoimentos"; titulo: string; itens: { texto: string; autor: string }[] };
/**
 * `textos` (TUDO IA, 25/11): a nota da seção de contato e o título da lista de fontes do rodapé, escritos pela IA e
 * conferidos como rótulo (sem contato, preço, promessa nem número). Sem eles, a página usa o texto de antes.
 */
export type TextosDoSite = { notaDoContato: string; tituloDasFontes: string };
export type SiteEscrito = { secoes: SecaoEscrita[]; cta: { rotulo: string }; textos?: TextosDoSite };
type SemBase<T> = Omit<T, "versao" | "empresa" | "nicho" | "estilo" | "visual">;
export type DemoEscrita =
  | (Omit<SemBase<DemoAgente>, "perguntas" | "respostas"> & {
      perguntas: { pergunta: string; citacao: string }[];
      respostas: { pergunta: string; resposta: ItemCitado[]; fonte: string | null; transbordo: boolean }[];
    })
  | SemBase<DemoPlataforma>
  | SemBase<DemoSistema>
  | (Omit<SemBase<DemoSiteFalha>, "depois"> & { depois: { ilustrativo: true; itens: Frase[] } });
export type PropostaEscrita = { titulo: string; diagnostico: Achado[]; escopo: { nome: string; entregaveis: ItemCitado[] }[] };
export type RelatorioEscrito = { resumo: Frase[] };
export type PecasEscritas = { proposta: PropostaEscrita; relatorio: RelatorioEscrito; site: SiteEscrito; demo: DemoEscrita };
export type ResultadoDoEscrito = { ok: true; pecas: PecasEscritas } | { ok: false; motivos: string[] };

// ─── alfabeto fechado ───────────────────────────────────────────────────────

/** Latim com os acentos do português, dígitos ASCII e uma pontuação básica fixa. Nada mais passa. */
const LETRA = "A-Za-záàâãéêíóôõúüçÁÀÂÃÉÊÍÓÔÕÚÜÇ";
const PONTUACAO = " \\n.,;:!?()\\-/%&+ºª°";
/** Marcas de citação e de fala: só entram na seção de depoimentos (fora dela, reprovam pela trava de citação). */
const CITACAO = `"'“”‘’«»„‹›—–`;
/** Símbolo de moeda: reprova como preço. */
const MOEDA = "$€£¥";
const ALFABETO = new RegExp(`^[${LETRA}0-9${PONTUACAO}${CITACAO}]$`, "u");
const TEM_CITACAO = new RegExp(`[${CITACAO}]`, "u");
const TEM_MOEDA = new RegExp(`[${MOEDA}]`, "u");
const PALAVRA = new RegExp(`[${LETRA}0-9]+(?:-[${LETRA}0-9]+)*`, "gu");

/**
 * O primeiro caractere fora do alfabeto (em NFC, sem mais nada), ou `null`. Nada é apagado para depois comparar.
 * `doNome`: as letras latinas do nome do lead que o alfabeto não tem ("ö" de "Zöe Filmes"); só elas entram, para o
 * título igual ao nome passar. Emoji e qualquer outra letra seguem fora.
 */
function foraDoAlfabeto(t: string, doNome: ReadonlySet<string> = SEM_LETRAS): string | null {
  for (const c of t.normalize("NFC")) if (!ALFABETO.test(c) && !doNome.has(c)) return c;
  return null;
}
const SEM_LETRAS: ReadonlySet<string> = new Set();
/** As letras latinas dos nomes do lead que ficam fora do alfabeto (NFC). */
const letrasDoNome = (nomes: (string | null)[]): Set<string> =>
  new Set(nomes.flatMap((n) => [...(n ?? "").normalize("NFC")]).filter((c) => /^\p{Script=Latin}$/u.test(c) && /^\p{L}$/u.test(c) && !ALFABETO.test(c)));
const codigo = (c: string) => `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`;

// ─── normalização (só NFKC, minúsculas e espaço) ────────────────────────────

/** A forma de comparar: NFKC, minúsculas e espaço único. Não tira acento nem caractere nenhum. */
export function normalizar(t: string): string {
  return t.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}
/** A chave de uma frase ou item: a forma normalizada sem a pontuação final. */
const chave = (t: string) => normalizar(t).replace(/[\s.!?;:,]+$/u, "").trim();
/** As frases de um texto: o MESMO segmentador do material (`partirEmFrases`: `:`, `;`, reticências e abreviação não cortam). */
const partirFrases = partirEmFrases;
/** As frases do material que valem de régua: sem as perguntas (item b da r4: pergunta do material nunca é citável). */
const frasesDe = (t: string) => partirFrases(t).filter((f) => !ehPergunta(f)).map(chave).filter((f) => f.length > 0);
/** Só para DETECTAR palavra (número por extenso, dinheiro): sem acento. Nunca para comparar com o material. */
const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// ─── frase com algarismo e preço (só o determinístico) ──────────────────────
// Número por extenso, prazo, ranking, tempo de mercado e outras alegações NÃO se reconhecem por lista de palavras (falha
// para os dois lados: derrubava "o primeiro contato" e deixava "em uma quinzena"): isso é a lente de fidelidade
// (`fidelidade.ts`, IA que cita o material + código que confere a citação). Aqui fica só o que o código decide sozinho.

/** Token que é número: tem algarismo, ou é só de `0-9`, `l`, `I` e `O` com pelo menos 2 caracteres ("lOO", "IOO"). */
const ehNumero = (t: string) => /\d/.test(t) || (t.length >= 2 && /^[0-9lIO]+$/.test(t));

/** Dinheiro sem ambiguidade: reprova sempre (preço nunca entra, nem literal do material). */
const DINHEIRO_SEMPRE = new Set([
  "preco", "precos", "custa", "custam", "reais", "centavo", "centavos", "dolar", "dolares", "euro", "euros", "parcela", "parcelas",
  "parcelado", "parcelamento", "desconto", "descontos", "mensalidade", "mensalidades", "pix", "boleto", "juros", "pila", "pilas",
  "grana", "pratas",
  // forma de pagamento e oferta (P1-1 da revisão Sonnet do 26345607): nem literal do material
  "pagamento", "pagamentos", "financiamento", "financiamentos", "financiamos", "financiado", "financiada", "parcelamos",
  "prestacao", "prestacoes", "credito", "debito", "brinde", "brindes",
]);
/** Palavra que é dinheiro só perto de número ("um real", "taxa de 5"): sozinha ("tempo real", "valor") passa. */
const DINHEIRO_PERTO = new Set(["real", "valor", "valores", "custo", "custos", "investimento", "taxa", "taxas", "barato", "barata", "cartao", "contos", "promocao", "cortesia", "brl", "usd"]);
/** Só para achar número PERTO de palavra de dinheiro (preço por extenso). Não é trava de frase. */
const NUMERO_POR_EXTENSO = /^(?:um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|\w+centos|\w+centas|mil|milhao|milhoes)$/;
/** Sempre reprova (dinheiro de graça é preço). */
const GRATIS = /(?<![\p{L}])(?:gratis|gratuit[oa]s?|de graca|sem custo)(?![\p{L}])/u;

/** Preço: `citaPreco`, dinheiro sem ambiguidade, ou dinheiro ambíguo a até 3 palavras de um número. */
function ehPreco(texto: string): boolean {
  // a régua de medição do diagnóstico ("contamos como problema a partir de 3") não é preço: sai antes, como na revisora
  const frase = semMedicaoDoDiagnostico(texto);
  if (citaPreco(frase)) return true;
  const toks = [...frase.matchAll(PALAVRA)].map(([b]) => ({ b, baixo: semAcento(b) }));
  const numero = (i: number) => ehNumero(toks[i].b) || NUMERO_POR_EXTENSO.test(toks[i].baixo);
  return toks.some((t, i) => DINHEIRO_SEMPRE.has(t.baixo)
    || (DINHEIRO_PERTO.has(t.baixo) && toks.some((_, j) => j !== i && Math.abs(i - j) <= 3 && numero(j))));
}

// ─── contato ────────────────────────────────────────────────────────────────

const DIGITO_POR_EXTENSO = ["zero", "um", "dois", "tres", "quatro", "cinco", "seis", "sete", "oito", "nove"];
function temContatoNaPeca(texto: string): boolean {
  const n = semEsquemaDoMedidor(texto.normalize("NFKC"));
  if (temContato(n) || ENDERECO.test(n)) return true;
  // telefone por extenso ou misturado: 8 ou mais dígitos seguidos, contando as palavras de 0 a 9
  let seguidos = 0;
  for (const tok of semAcento(n).split(/[^\p{L}\p{N}]+/u)) {
    const k = /^\d+$/.test(tok) ? tok.length : DIGITO_POR_EXTENSO.includes(tok) ? 1 : 0;
    seguidos = k ? seguidos + k : 0;
    if (seguidos >= 8) return true;
  }
  return false;
}

// ─── a régua tirada do material ─────────────────────────────────────────────

type Regua = {
  frases: Set<string>;
  /** As frases das seções do site lido: as únicas que podem ser o título do herói, além do nome. */
  frasesDoSite: Set<string>;
  /** O texto do material que vale de citação para o texto corrido (sem depoimento nem concorrente). */
  textos: string[];
  /** As palavras de conteúdo permitidas: as do material, do nome e da cidade/UF (por extenso), já dobradas. */
  vocabulario: Set<string>;
  servicos: Set<string>;
  /** Os itens de lista do site (`material.itens`): a única origem da seção destaques. */
  itens: Set<string>;
  depoimentos: Set<string>;
  autores: string[];
  achados: Set<string>;
  titulosDeAchado: Set<string>;
  fontes: Set<string>;
  lead: { cidade: string | null; empresa: string; nome: string | null };
  /** As letras do nome fora do alfabeto (`foraDoAlfabeto`). */
  doNome: ReadonlySet<string>;
};
const par = (a: string, b: string) => `${chave(a)}\u0000${chave(b)}`;
function reguaDo(m: Material): Regua {
  const textos = textosDoMaterial(m);
  return {
    frases: new Set(textos.flatMap(frasesDe)),
    frasesDoSite: new Set((m.siteDoLead?.trechos ?? []).flatMap(frasesDe)),
    textos,
    vocabulario: new Set(textos.flatMap(palavrasDe)),
    servicos: new Set(m.servicos.map((s) => chave(s.texto))),
    itens: new Set(m.itens.map((i) => chave(i.texto))),
    depoimentos: new Set(m.depoimentos.map((d) => par(d.texto, d.autor))),
    autores: m.depoimentos.map((d) => normalizar(d.autor)),
    achados: new Set(m.relatorio.achados.map((a) => par(a.evidencia, a.fonte))),
    titulosDeAchado: new Set(m.relatorio.achados.map((a) => chave(a.titulo))),
    fontes: fontesDoMaterial(m),
    lead: { cidade: m.cadastro.cidade, empresa: m.empresa, nome: m.cadastro.nome },
    doNome: letrasDoNome([m.empresa, m.cadastro.nome]),
  };
}
const curto = (t: string) => (t.length > 80 ? `${t.slice(0, 77)}...` : t);

/** O que vale para TODA folha de texto: contato e alfabeto. `false` = parar aqui (o resto não se confere). */
function conferirBase(onde: string, bruto: string, motivos: string[], doNome?: ReadonlySet<string>): boolean {
  if (temContatoNaPeca(bruto)) { motivos.push(`${onde}: contato (telefone, e-mail, @ ou endereço) não entra nas peças`); return false; }
  const c = foraDoAlfabeto(bruto, doNome);
  if (!c) return true;
  if (TEM_MOEDA.test(c)) motivos.push(`${onde}: preço, valor ou condição de pagamento não entra nas peças (símbolo de moeda)`);
  else if (!TEM_CITACAO.test(c)) motivos.push(`${onde}: caractere fora do alfabeto permitido (${codigo(c)}): só letras do português, dígitos 0-9 e pontuação básica`);
  else return true; // marca de citação: a trava de citação decide
  return false;
}

/** Preço e grátis: valem em TODA folha (texto corrido, serviço, depoimento e evidência), nem literal do material. */
/** Preço, valor, grátis ou condição de pagamento no texto (a mesma régua das peças; usada também nas notas do ciclo). */
export function falaDeDinheiro(bruto: string): boolean {
  const m: string[] = [];
  conferirDinheiro("", bruto, m);
  return m.length > 0;
}

function conferirDinheiro(onde: string, bruto: string, motivos: string[]): void {
  if (GRATIS.test(semAcento(bruto))) motivos.push(`${onde}: preço, valor ou condição de pagamento não entra nas peças (grátis)`);
  for (const frase of partirFrases(bruto)) {
    if (ehPreco(frase)) motivos.push(`${onde}: preço, valor ou condição de pagamento não entra nas peças (“${curto(chave(frase))}”)`);
  }
}

/** Texto (fora de depoimento, serviço e evidência): citação, nome de autor, preço, grátis e frase com algarismo literal. */
function conferirLivre(onde: string, bruto: string, r: Regua, motivos: string[]): boolean {
  if (!conferirBase(onde, bruto, motivos, r.doNome)) return false;
  if (TEM_CITACAO.test(bruto)) { motivos.push(`${onde}: citação (aspas, apóstrofo ou travessão) só entra na seção de depoimentos`); return false; }
  const soPalavras = (t: string) => ` ${t.replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
  const n = soPalavras(normalizar(bruto));
  for (const autor of r.autores) {
    if (autor.trim() && n.includes(soPalavras(autor))) motivos.push(`${onde}: o autor de um depoimento só aparece na seção de depoimentos`);
  }
  conferirDinheiro(onde, bruto, motivos);
  for (const frase of partirFrases(bruto)) {
    if (ehPreco(frase)) continue;
    const comAlgarismo = [...frase.matchAll(PALAVRA)].some(([t]) => ehNumero(t));
    if (comAlgarismo && !r.frases.has(chave(frase))) motivos.push(`${onde}: a frase com algarismo “${curto(chave(frase))}” não está literal no material`);
  }
  return true;
}

/** Cada palavra de conteúdo está no vocabulário do material; fora dele, só as funcionais (`FUNCIONAIS`). */
function conferirVocabulario(onde: string, bruto: string, r: Regua, motivos: string[]): void {
  const fora = [...new Set(palavrasDeConteudo(bruto).filter((p) => !r.vocabulario.has(p)))];
  if (fora.length) motivos.push(`${onde}: ${fora.length > 1 ? "as palavras" : "a palavra"} ${fora.slice(0, 8).map((p) => `“${p}”`).join(", ")} ${fora.length > 1 ? "estão" : "está"} fora do material (só palavras do material, do nome, da cidade e as de ligação)`);
}

/**
 * Promessa de resultado ou superlativo no rótulo escrito pela IA (o rótulo não cita o material, então não afirma nada
 * que só o material poderia sustentar). Detecção sem acento, com limite de palavra.
 */
const POR_EXTENSO = "(?:dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|quinze|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|mil|duzent[oa]s|trezent[oa]s|quinhent[oa]s)";
const ESTADOS = Object.values(UF_POR_EXTENSO).map((n) => semAcento(n.toLowerCase())).join("|");
const PROMESSA = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:garant\p{L}*|melhor(?:es)?|lider(?:es)?|lideranca|numero (?:1|um)|primeir[oa] lugar|cem por cento|100 por cento|imbative(?:l|is)|incompara(?:vel|veis)|insupera(?:vel|veis)|sem igual|resultados? (?:garantid\p{L}*|certos?|imediatos?)|aument\p{L}* (?:\p{L}+ )?(?:suas?|seus?|vendas|clientes|lucro\p{L}*)|mais barat\p{L}*|perfeit\p{L}*|(?:o|a) maior|(?:os|as) maiores|maior(?:es)? d[oa]s?|o mais \p{L}+|a mais \p{L}+|(?:em )?tod[oa]s? (?:o |a )?(?:brasil|pais|estado|regiao|mundo|${ESTADOS})|qualquer (?:lugar|cidade|regiao)|${POR_EXTENSO} (?:\p{L}+ )?(?:minutos?|horas?|dias?|semanas?|mes|meses|anos?|clientes?|obras?|projetos?)|promo\p{L}*|ofert\p{L}*|liquida\p{L}*|mais clientes|dobr(?:a|e|o|ar|ou|amos|ando|em)|tripl(?:ic|iqu)\p{L}*)(?![\p{L}\p{N}])`, "u");

/**
 * O rótulo que a IA escreve (título, CTA, passo, campo, nome do escopo, fecho da resposta): livre, mas travado. Sem
 * contato e no alfabeto (`conferirBase`), sem aspas, sem o nome do autor de depoimento, sem preço, sem promessa e sem
 * algarismo fora do nome da empresa (número medido só entra por citação literal do material, nunca reescrito).
 */
function conferirRotulo(onde: string, bruto: string, r: Regua, motivos: string[]): void {
  if (!conferirBase(onde, bruto, motivos, r.doNome)) return;
  if (TEM_CITACAO.test(bruto)) { motivos.push(`${onde}: citação (aspas, apóstrofo ou travessão) só entra na seção de depoimentos`); return; }
  const soPalavras = (t: string) => ` ${t.replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
  const n = soPalavras(normalizar(bruto));
  for (const autor of r.autores) {
    if (autor.trim() && n.includes(soPalavras(autor))) motivos.push(`${onde}: o autor de um depoimento só aparece na seção de depoimentos`);
  }
  conferirDinheiro(onde, bruto, motivos);
  // o nome da empresa sai antes (revisão 25/11: "Líder Marmoraria", "Perfeita Estética" não são promessa)
  let semNome = n;
  for (const nome of [r.lead.empresa, r.lead.nome]) if (nome?.trim()) semNome = semNome.split(soPalavras(normalizar(nome))).join(" ");
  if (PROMESSA.test(semAcento(semNome)) || /100\s?%/.test(bruto)) motivos.push(`${onde}: promessa de resultado ou superlativo não entra no rótulo (“${curto(bruto)}”); descreva sem prometer`);
  if (/\d/.test(semNome)) motivos.push(`${onde}: algarismo no rótulo (“${curto(bruto)}”); número só entra numa frase citada do material, igual`);
}

/** Palavras de conteúdo que não são número (para a frase com algarismo ficar de pé sozinha). */
const conteudoSemNumero = (t: string) => palavrasDeConteudo(t).filter((p) => !/\d/.test(p));

/**
 * Uma frase de texto corrido: uma frase só, com UMA citação que é uma FRASE INTEIRA do material (igual, com acento; não
 * um pedaço dela, não duas), e a frase escrita é essa citação: todas as palavras dela, na mesma ordem, podendo só tirar
 * artigo; fora dela só artigo, preposição simples e "e". Se tiver algarismo, a frase fica de pé sozinha (pelo menos 2
 * palavras de conteúdo além do número) e é igual à citação.
 */
function conferirFrase(onde: string, frase: string, citacao: string, r: Regua, motivos: string[]): void {
  if (!conferirLivre(onde, frase, r, motivos)) return;
  const partes = partirFrases(frase).map(chave).filter(Boolean);
  if (partes.length !== 1) { motivos.push(`${onde}: uma frase por item (cada frase traz a sua citação)`); return; }
  conferirVocabulario(onde, frase, r, motivos);
  if (!citacao.trim()) { motivos.push(`${onde}: frase sem a citação do material de onde saiu`); return; }
  if (!conferirBase(`${onde}.citacao`, citacao, motivos, r.doNome)) return;
  if (palavrasDe(citacao).length < 2) { motivos.push(`${onde}.citacao: a citação precisa de pelo menos 2 palavras`); return; }
  const achada = citacaoNoMaterial(citacao, r.textos);
  if (achada === "nao_literal") { motivos.push(`${onde}.citacao: “${curto(normalizar(citacao))}” não está literal no material`); return; }
  if (achada === "pergunta") { motivos.push(`${onde}.citacao: “${curto(normalizar(citacao))}” é uma pergunta do material; pergunta nunca é citada (cite uma frase que afirma)`); return; }
  if (achada === "duas_frases") { motivos.push(`${onde}.citacao: a citação é a frase inteira de UMA frase do material (não atravessa o ponto)`); return; }
  if (achada === "trecho") { motivos.push(`${onde}.citacao: “${curto(normalizar(citacao))}” é um pedaço de uma frase do material; a citação é a frase inteira, até o ponto (com o “não”, o “apenas” e o resto dela), ou outra frase`); return; }
  const conf = fraseDaCitacao(frase, citacao);
  if (!conf.ok) {
    const det = [conf.fora.length ? `fora: ${conf.fora.slice(0, 6).map((p) => `“${p}”`).join(", ")}` : "", conf.faltando.length ? `faltando: ${conf.faltando.slice(0, 6).map((p) => `“${p}”`).join(", ")}` : ""].filter(Boolean).join("; ");
    motivos.push(`${onde}: a frase é a citação inteira, na mesma ordem (só pode tirar artigo); fora da citação só entram artigo, preposição e “e” (${det})`);
  }
  const comAlgarismo = [...frase.matchAll(PALAVRA)].some(([t]) => ehNumero(t));
  if (comAlgarismo && (chave(citacao) !== chave(frase) || conteudoSemNumero(frase).length < 2)) {
    motivos.push(`${onde}: a frase com algarismo “${curto(chave(frase))}” tem de ser, sozinha e inteira, uma frase do material com contexto (e a citação é ela mesma)`);
  }
}

// ─── esquema ────────────────────────────────────────────────────────────────

class Esquema {
  motivos: string[] = [];
  objeto(x: unknown, onde: string, chaves: string[], opcionais: string[] = []): Record<string, unknown> | null {
    if (!ehObjeto(x)) { this.motivos.push(`${onde}: tem de ser um objeto`); return null; }
    // o nome da chave extra vem da IA: com telefone ou e-mail, o log leva só o motivo
    for (const k of Object.keys(x)) if (!chaves.includes(k) && !opcionais.includes(k)) this.motivos.push(naoLogavel(k) ? `${onde}: chave fora do esquema (extra; nome omitido, tem contato)` : `${onde}.${k}: chave fora do esquema (extra)`);
    for (const k of chaves) if (x[k] === undefined) this.motivos.push(`${onde}.${k}: faltando`);
    return x;
  }
  texto(x: unknown, onde: string, max: number, min = 1): x is string {
    if (typeof x !== "string" || x.trim().length < min || x.length > max) { this.motivos.push(`${onde}: texto de ${min} a ${max} caracteres`); return false; }
    return true;
  }
  lista(x: unknown, onde: string, min: number, max: number): x is unknown[] {
    if (!Array.isArray(x) || x.length < min || x.length > max) { this.motivos.push(`${onde}: lista de ${min} a ${max} itens`); return false; }
    return true;
  }
  um<T extends string>(x: unknown, onde: string, opcoes: readonly T[]): x is T {
    if (!opcoes.includes(x as T)) { this.motivos.push(`${onde}: um de ${opcoes.join(", ")}`); return false; }
    return true;
  }
}

const TIPOS_DE_SECAO = ["hero", "sobre", "cidade", "servicos", "destaques", "depoimentos"] as const;
const TIPOS_DE_DEMO = ["agente_whatsapp", "plataforma", "sistema_orcamento", "site_antes_depois"] as const;
const TIPOS_DE_NECESSIDADE = ["horario", "agente", "plataforma", "sistema", "site_falha"] as const;
const TITULO_DA_SECAO: Record<"sobre" | "cidade" | "servicos" | "destaques" | "depoimentos", TipoDeRotulo> = {
  sobre: "titulo_sobre", cidade: "titulo_cidade", servicos: "titulo_servicos", destaques: "titulo_destaques", depoimentos: "titulo_depoimentos",
};

/**
 * As folhas de texto a passar pelas travas, com o papel de cada uma. `par`: o autor do depoimento, ou a fonte da
 * evidência (o par tem de casar INTEIRO com um campo do material); a citação da frase; o tipo do rótulo.
 */
type Folha =
  | { onde: string; texto: string; papel: "servico" | "destaque" | "composicao" | "monograma" | "fonte" | "heroi" | "achado" | "achadoOuNecessidade" }
  | { onde: string; texto: string; papel: "depoimento" | "evidencia"; par: string | null }
  | { onde: string; texto: string; papel: "frase"; citacao: string }
  | { onde: string; texto: string; papel: "rotulo"; tipo: TipoDeRotulo };
/* `tipo` do rótulo só diz o papel dele no esquema (título, CTA, passo...): não há lista fechada por tipo. */

/** Evidência com fonte (o par casa com um achado medido), ou só a fonte (da lista do material), ou nenhuma das duas. */
function evidenciaOuFonte(e: Esquema, folhas: Folha[], o: string, evidencia: unknown, fonte: unknown): void {
  if (evidencia !== null) {
    if (e.texto(evidencia, `${o}.evidencia`, 400) && (fonte === null || e.texto(fonte, `${o}.fonte`, 300))) folhas.push({ onde: `${o}.evidencia`, texto: evidencia, papel: "evidencia", par: fonte as string | null });
  } else if (fonte !== null && e.texto(fonte, `${o}.fonte`, 300)) folhas.push({ onde: `${o}.fonte`, texto: fonte, papel: "fonte" });
}

/**
 * A frase da resposta RESPONDE à pergunta (item f da r4): divide com ela pelo menos uma palavra de conteúdo que não é do
 * nome da empresa nem da cidade. Frase do material que fala de outra coisa não é resposta.
 */
function respondeA(pergunta: string, frase: string, nomes: string[]): boolean {
  const fora = new Set(nomes.flatMap(palavrasDeConteudo));
  const daPergunta = new Set(palavrasDeConteudo(pergunta).filter((p) => !fora.has(p)));
  return palavrasDeConteudo(frase).some((p) => daPergunta.has(p));
}

function conferirEsquema(x: unknown, e: Esquema, nomes: string[]): Folha[] {
  const folhas: Folha[] = [];
  const rotulo = (v: unknown, onde: string, tipo: TipoDeRotulo, max = 120) => { if (e.texto(v, onde, max)) folhas.push({ onde, texto: v, papel: "rotulo", tipo }); };
  /** `{frase, citacao}`; com `rotuloSemCitacao`, `citacao: null` vale e a frase passa pela trava do rótulo. */
  const frase = (v: unknown, onde: string, max: number, rotuloSemCitacao?: TipoDeRotulo) => {
    const f = e.objeto(v, onde, ["frase", "citacao"]);
    if (!f || !e.texto(f.frase, `${onde}.frase`, max)) return;
    if (f.citacao === null && rotuloSemCitacao) { folhas.push({ onde, texto: f.frase, papel: "rotulo", tipo: rotuloSemCitacao }); return; }
    if (typeof f.citacao !== "string") { e.motivos.push(`${onde}: frase sem a citação do material de onde saiu (citacao: texto)`); return; }
    if (f.citacao.length > 400) { e.motivos.push(`${onde}.citacao: texto de até 400 caracteres`); return; }
    folhas.push({ onde, texto: f.frase, papel: "frase", citacao: f.citacao });
  };
  const frases = (v: unknown, onde: string, min: number, max: number, teto: number, rotuloSemCitacao?: TipoDeRotulo) => {
    if (e.lista(v, onde, min, max)) v.forEach((f, j) => frase(f, `${onde}[${j}]`, teto, rotuloSemCitacao));
  };
  const raiz = e.objeto(x, "escrito", ["proposta", "relatorio", "site", "demo"]);
  if (!raiz) return folhas;

  const p = e.objeto(raiz.proposta, "proposta", ["titulo", "diagnostico", "escopo"]);
  if (p) {
    rotulo(p.titulo, "proposta.titulo", "proposta");
    if (e.lista(p.diagnostico, "proposta.diagnostico", 0, 8)) p.diagnostico.forEach((a, i) => {
      const o = `proposta.diagnostico[${i}]`;
      const ach = e.objeto(a, o, ["titulo", "evidencia", "fonte"]);
      if (!ach) return;
      if (e.texto(ach.titulo, `${o}.titulo`, 200)) folhas.push({ onde: `${o}.titulo`, texto: ach.titulo, papel: "achado" });
      if (e.texto(ach.evidencia, `${o}.evidencia`, 400) && e.texto(ach.fonte, `${o}.fonte`, 300)) folhas.push({ onde: `${o}.evidencia`, texto: ach.evidencia, papel: "evidencia", par: ach.fonte });
    });
    if (e.lista(p.escopo, "proposta.escopo", 1, 8)) p.escopo.forEach((it, i) => {
      const o = `proposta.escopo[${i}]`;
      const item = e.objeto(it, o, ["nome", "entregaveis"]);
      if (!item) return;
      rotulo(item.nome, `${o}.nome`, "escopo");
      frases(item.entregaveis, `${o}.entregaveis`, 1, 6, 200, "entregaveis");
    });
  }

  const r = e.objeto(raiz.relatorio, "relatorio", ["resumo"]);
  if (r) frases(r.resumo, "relatorio.resumo", 1, 10, 300);

  const s = e.objeto(raiz.site, "site", ["secoes", "cta"], ["textos"]);
  if (s) {
    if (e.lista(s.secoes, "site.secoes", 2, 7)) {
      const vistos = new Set<string>();
      s.secoes.forEach((sec, i) => {
        const o = `site.secoes[${i}]`;
        if (!ehObjeto(sec) || !e.um(sec.tipo, `${o}.tipo`, TIPOS_DE_SECAO)) return;
        if (vistos.has(sec.tipo)) e.motivos.push(`${o}: a seção ${sec.tipo} aparece duas vezes`);
        vistos.add(sec.tipo);
        if ((sec.tipo === "hero") !== (i === 0)) e.motivos.push(`${o}: a seção hero é a primeira e só ela`);
        if (sec.tipo === "hero") {
          const h = e.objeto(sec, o, ["tipo", "titulo"], ["chamada", "subtitulo", "composicao", "monograma"]);
          if (!h) return;
          if (e.texto(h.titulo, `${o}.titulo`, 120)) folhas.push({ onde: `${o}.titulo`, texto: h.titulo, papel: "heroi" });
          if (h.chamada !== undefined) frase(h.chamada, `${o}.chamada`, 140);
          if (h.subtitulo !== undefined) frase(h.subtitulo, `${o}.subtitulo`, 200);
          if (h.composicao !== undefined && e.lista(h.composicao, `${o}.composicao`, 0, 4)) h.composicao.forEach((v, j) => {
            if (e.texto(v, `${o}.composicao[${j}]`, 120)) folhas.push({ onde: `${o}.composicao[${j}]`, texto: v, papel: "composicao" });
          });
          // o monograma é decisão da IA (usar ou não, e quais letras); o código confere que são iniciais do nome
          if (h.monograma !== undefined && e.texto(h.monograma, `${o}.monograma`, 3)) folhas.push({ onde: `${o}.monograma`, texto: h.monograma, papel: "monograma" });
          return;
        }
        const t = e.objeto(sec, o, ["tipo", "titulo", sec.tipo === "sobre" || sec.tipo === "cidade" ? "texto" : "itens"]);
        if (!t) return;
        rotulo(t.titulo, `${o}.titulo`, TITULO_DA_SECAO[sec.tipo], 60);
        if (sec.tipo === "sobre" || sec.tipo === "cidade") {
          frases(t.texto, `${o}.texto`, 1, 6, 300);
        } else if (sec.tipo === "servicos") {
          if (e.lista(t.itens, `${o}.itens`, 1, 8)) t.itens.forEach((v, j) => {
            if (e.texto(v, `${o}.itens[${j}]`, 120)) folhas.push({ onde: `${o}.itens[${j}]`, texto: v, papel: "servico" });
          });
        } else if (sec.tipo === "destaques") {
          if (e.lista(t.itens, `${o}.itens`, 1, TETO_DE_ITENS)) t.itens.forEach((v, j) => {
            if (e.texto(v, `${o}.itens[${j}]`, 120)) folhas.push({ onde: `${o}.itens[${j}]`, texto: v, papel: "destaque" });
          });
        } else if (e.lista(t.itens, `${o}.itens`, 1, 4)) t.itens.forEach((d, j) => {
          const oo = `${o}.itens[${j}]`;
          const dep = e.objeto(d, oo, ["texto", "autor"]);
          if (!dep) return;
          if (e.texto(dep.texto, `${oo}.texto`, 400) && e.texto(dep.autor, `${oo}.autor`, 80)) folhas.push({ onde: oo, texto: dep.texto, papel: "depoimento", par: dep.autor });
        });
      });
      if (!vistos.has("hero")) e.motivos.push("site.secoes: falta a seção hero");
    }
    const cta = e.objeto(s.cta, "site.cta", ["rotulo"]);
    if (cta) rotulo(cta.rotulo, "site.cta.rotulo", "cta", 32);
    if (s.textos !== undefined) {
      const t = e.objeto(s.textos, "site.textos", ["notaDoContato", "tituloDasFontes"]);
      if (t) {
        rotulo(t.notaDoContato, "site.textos.notaDoContato", "cta", 220);
        rotulo(t.tituloDasFontes, "site.textos.tituloDasFontes", "cta", 40);
      }
    }
  }

  const d = raiz.demo;
  if (!ehObjeto(d) || !e.um(d.tipo, "demo.tipo", TIPOS_DE_DEMO)) {
    if (!ehObjeto(d)) e.motivos.push("demo: tem de ser um objeto");
    return folhas;
  }
  const extras: Record<(typeof TIPOS_DE_DEMO)[number], string[]> = {
    agente_whatsapp: ["perguntas", "respostas"], plataforma: ["modelo", "ilustrativo", "passos", "servicos"],
    sistema_orcamento: ["ilustrativo", "campos", "andamento"], site_antes_depois: ["antes", "depois"],
  };
  const demo = e.objeto(d, "demo", ["tipo", "necessidade", ...extras[d.tipo]]);
  if (!demo) return folhas;
  const nec = e.objeto(demo.necessidade, "demo.necessidade", ["tipo", "titulo", "evidencia", "fonte", "gravidade"]);
  if (nec) {
    e.um(nec.tipo, "demo.necessidade.tipo", TIPOS_DE_NECESSIDADE);
    if (e.texto(nec.titulo, "demo.necessidade.titulo", 200)) folhas.push({ onde: "demo.necessidade.titulo", texto: nec.titulo, papel: "achadoOuNecessidade" });
    evidenciaOuFonte(e, folhas, "demo.necessidade", nec.evidencia, nec.fonte);
    if (![1, 2, 3].includes(nec.gravidade as number)) e.motivos.push("demo.necessidade.gravidade: 1, 2 ou 3");
  }
  const rotulos = (v: unknown, o: string, min: number, max: number, tipo: TipoDeRotulo) => {
    if (e.lista(v, o, min, max)) v.forEach((t, j) => rotulo(t, `${o}[${j}]`, tipo, 80));
  };
  if (demo.tipo === "agente_whatsapp") {
    // a pergunta também é frase citada (P2-5 da revisão Sonnet do 1daedac6); a da resposta é uma das perguntas citadas
    const citadas = new Set<string>();
    if (e.lista(demo.perguntas, "demo.perguntas", 1, 6)) demo.perguntas.forEach((q, j) => {
      const o = `demo.perguntas[${j}]`;
      const pq = e.objeto(q, o, ["pergunta", "citacao"]);
      if (!pq) return;
      frase({ frase: pq.pergunta, citacao: pq.citacao }, o, 140);
      if (typeof pq.pergunta === "string") citadas.add(chave(pq.pergunta));
    });
    if (e.lista(demo.respostas, "demo.respostas", 1, 6)) demo.respostas.forEach((q, j) => {
      const o = `demo.respostas[${j}]`;
      const rq = e.objeto(q, o, ["pergunta", "resposta", "fonte", "transbordo"]);
      if (!rq) return;
      if (e.texto(rq.pergunta, `${o}.pergunta`, 140) && !citadas.has(chave(rq.pergunta))) e.motivos.push(`${o}.pergunta: tem de ser uma das perguntas de demo.perguntas, igual`);
      // a resposta é frase do material junto com um rótulo escrito pela IA (conserto 5): pelo menos uma frase citada, no máximo um rótulo.
      // Sem material que responda (item f da r4), o transbordo: só um rótulo de resposta, sem frase citada.
      frases(rq.resposta, `${o}.resposta`, 1, 3, 300, "resposta");
      if (Array.isArray(rq.resposta)) {
        const citadasNaResposta = rq.resposta.filter((i) => ehObjeto(i) && typeof i.citacao === "string");
        if (rq.transbordo === true) {
          if (citadasNaResposta.length || rq.resposta.length !== 1 || rq.fonte !== null) e.motivos.push(`${o}.resposta: no transbordo (o material não responde), a resposta é só UM rótulo de resposta (escrito por você), sem frase citada, e a fonte é null`);
        } else if (citadasNaResposta.length === 0 || rq.resposta.length - citadasNaResposta.length > 1) {
          e.motivos.push(`${o}.resposta: uma frase do material (com citação) e, se quiser, um rótulo de resposta junto; nunca só rótulo (sem material que responda, use transbordo true e só o rótulo, ou tire a pergunta)`);
        } else if (typeof rq.pergunta === "string" && !citadasNaResposta.some((i) => respondeA(rq.pergunta as string, String(i.frase ?? ""), nomes))) {
          e.motivos.push(`${o}.resposta: a frase não responde à pergunta (nenhuma palavra de conteúdo em comum com ela); use uma frase do material que responda, ou transbordo true com só o rótulo, ou tire a pergunta`);
        }
      }
      if (rq.fonte !== null && e.texto(rq.fonte, `${o}.fonte`, 300)) folhas.push({ onde: `${o}.fonte`, texto: rq.fonte, papel: "fonte" });
      if (typeof rq.transbordo !== "boolean") e.motivos.push(`${o}.transbordo: verdadeiro ou falso`);
    });
  } else if (demo.tipo === "plataforma") {
    e.um(demo.modelo, "demo.modelo", ["agendamento", "checkout"] as const);
    if (demo.ilustrativo !== true) e.motivos.push("demo.ilustrativo: tem de ser true");
    rotulos(demo.passos, "demo.passos", 2, 6, "passos");
    if (e.lista(demo.servicos, "demo.servicos", 0, 8)) demo.servicos.forEach((t, j) => {
      if (e.texto(t, `demo.servicos[${j}]`, 120)) folhas.push({ onde: `demo.servicos[${j}]`, texto: t, papel: "servico" });
    });
  } else if (demo.tipo === "sistema_orcamento") {
    if (demo.ilustrativo !== true) e.motivos.push("demo.ilustrativo: tem de ser true");
    rotulos(demo.campos, "demo.campos", 1, 8, "campos");
    rotulos(demo.andamento, "demo.andamento", 2, 6, "andamento");
  } else {
    const antes = e.objeto(demo.antes, "demo.antes", ["titulo", "evidencia", "fonte"]);
    if (antes) {
      if (e.texto(antes.titulo, "demo.antes.titulo", 200)) folhas.push({ onde: "demo.antes.titulo", texto: antes.titulo, papel: "achadoOuNecessidade" });
      evidenciaOuFonte(e, folhas, "demo.antes", antes.evidencia, antes.fonte);
    }
    const depois = e.objeto(demo.depois, "demo.depois", ["ilustrativo", "itens"]);
    if (depois) {
      if (depois.ilustrativo !== true) e.motivos.push("demo.depois.ilustrativo: tem de ser true");
      // só conteúdo do lead, citado (dono, 25/11: nada de "Página leve no celular" genérico); a prévia do site já mostra o resto
      frases(depois.itens, "demo.depois.itens", 0, 6, 200);
    }
  }
  return folhas;
}

/**
 * Confere o escrito contra o material: esquema fechado e as travas. `ok` devolve as peças como vieram (nada é
 * reescrito nem completado por código); reprovado devolve TODOS os motivos (até 30), para o escritor corrigir de uma vez.
 */
export function validarEscrito(x: unknown, material: Material): ResultadoDoEscrito {
  const travas = validarTravas(x, material);
  // a régua de riqueza (sem versão magra, 25/11) volta junto com os motivos das travas, para o escritor corrigir de uma vez
  const secoes = ehObjeto(x) && ehObjeto(x.site) && Array.isArray(x.site.secoes) ? x.site.secoes : null;
  // R3 conta só os itens que a trava de destaque aceita (senão a régua pede o que a trava reprova)
  const riqueza = secoes ? conferirRiqueza({ secoes }, { ...material, itens: itensUsaveis(material) }) : [];
  if (!riqueza.length) return travas;
  return { ok: false, motivos: [...(travas.ok ? [] : travas.motivos), ...riqueza].slice(0, 30) };
}

/** Os itens do material que passam na trava de destaque (alfabeto, contato, endereço, preço): os que o escritor pode usar. */
export function itensUsaveis(m: Material): Material["itens"] {
  const doNome = letrasDoNome([m.empresa, m.cadastro.nome]);
  return m.itens.filter((i) => {
    const ms: string[] = [];
    if (!conferirBase("item", i.texto, ms, doNome) || pareceEndereco(i.texto)) return false;
    conferirDinheiro("item", i.texto, ms);
    return ms.length === 0;
  });
}

/** Só as travas (esquema, alfabeto, citação, preço, contato, material tipado), sem a régua de riqueza. */
export function validarTravas(x: unknown, material: Material): ResultadoDoEscrito {
  const e = new Esquema();
  const folhas = conferirEsquema(x, e, [material.empresa, material.cadastro.nome, material.cadastro.cidade].filter((t): t is string => !!t));
  const motivos = [...e.motivos];
  const r = reguaDo(material);
  for (const f of folhas) {
    switch (f.papel) {
      case "fonte":
        if (!r.fontes.has(f.texto.trim())) motivos.push(`${f.onde}: a fonte não está no material`);
        break;
      case "frase":
        conferirFrase(f.onde, f.texto, f.citacao, r, motivos);
        break;
      case "rotulo":
        conferirRotulo(f.onde, f.texto, r, motivos);
        break;
      case "heroi":
        if (conferirBase(f.onde, f.texto, motivos, r.doNome) && chave(f.texto) !== chave(r.lead.empresa) && chave(f.texto) !== chave(r.lead.nome ?? "") && !r.frasesDoSite.has(chave(f.texto))) {
          motivos.push(`${f.onde}: o título do herói é o nome da empresa${naoLogavel(r.lead.empresa) ? "" : ` (${r.lead.empresa})`} ou uma frase inteira das seções do site do lead, igual (nunca achado medido nem bio)`);
        }
        else conferirDinheiro(f.onde, f.texto, motivos);
        break;
      case "achado":
        if (conferirBase(f.onde, f.texto, motivos, r.doNome) && !r.titulosDeAchado.has(chave(f.texto))) motivos.push(`${f.onde}: o título é o de um achado medido do material, igual`);
        break;
      case "achadoOuNecessidade":
        // o título de um achado medido, igual, ou um rótulo escrito pela IA (com a trava do rótulo)
        if (!r.titulosDeAchado.has(chave(f.texto))) conferirRotulo(f.onde, f.texto, r, motivos);
        break;
      case "servico":
        if (conferirBase(f.onde, f.texto, motivos, r.doNome)) {
          conferirDinheiro(f.onde, f.texto, motivos);
          if (!r.servicos.has(chave(f.texto))) motivos.push(`${f.onde}: o serviço “${curto(chave(f.texto))}” não está nos serviços do material`);
        }
        break;
      case "destaque":
        // copiado igual de material.itens: o travessão e as aspas do item ficam (como no depoimento); preço nunca
        if (conferirBase(f.onde, f.texto, motivos, r.doNome)) {
          conferirDinheiro(f.onde, f.texto, motivos);
          // endereço: um motivo só, sem o trecho (re-revisão Sonnet, P3-c: o motivo não repete endereço)
          if (pareceEndereco(f.texto)) motivos.push(`${f.onde}: endereço ou telefone não entra nas peças`);
          else if (!r.itens.has(chave(f.texto))) motivos.push(`${f.onde}: o destaque “${curto(chave(f.texto))}” não está nos itens do material (material.itens), igual`);
        }
        break;
      case "monograma": {
        // 1 a 3 maiúsculas, cada uma inicial de uma palavra do nome, na ordem (a IA escolhe quais; nunca letra inventada)
        const iniciais = (r.lead.empresa.normalize("NFD").replace(/\p{M}/gu, "").match(/\p{L}+/gu) ?? []).map((p) => p.charAt(0).toUpperCase());
        let i = 0;
        const casa = /^\p{Lu}{1,3}$/u.test(f.texto) && [...f.texto.normalize("NFD").replace(/\p{M}/gu, "")].every((l) => { while (i < iniciais.length && iniciais[i] !== l) i += 1; return i++ < iniciais.length; });
        if (!casa) motivos.push(`${f.onde}: o monograma é de 1 a 3 maiúsculas, cada uma a inicial de uma palavra do nome da empresa, na ordem`);
        break;
      }
      case "composicao":
        // o destaque do herói é um serviço ou um item do material, igual (a IA escolhe quais; o código só confere)
        if (conferirBase(f.onde, f.texto, motivos, r.doNome)) {
          conferirDinheiro(f.onde, f.texto, motivos);
          if (pareceEndereco(f.texto)) motivos.push(`${f.onde}: endereço ou telefone não entra nas peças`);
          if (!r.servicos.has(chave(f.texto)) && !r.itens.has(chave(f.texto))) motivos.push(`${f.onde}: “${curto(chave(f.texto))}” não é um serviço nem um item do material, igual`);
        }
        break;
      case "depoimento": {
        if (r.depoimentos.size === 0) { motivos.push(`${f.onde}: o material não tem depoimento; a seção de depoimentos não entra`); break; }
        const ok = conferirBase(f.onde, f.texto, motivos, r.doNome) && conferirBase(f.onde, f.par ?? "", motivos, r.doNome);
        if (!ok) break;
        conferirDinheiro(f.onde, f.texto, motivos);
        if (!r.depoimentos.has(par(f.texto, f.par ?? ""))) motivos.push(`${f.onde}: o depoimento (texto e autor) não é um dos depoimentos do material`);
        break;
      }
      case "evidencia":
        if (conferirBase(f.onde, f.texto, motivos, r.doNome)) {
          conferirDinheiro(f.onde, f.texto, motivos);
          if (!(f.par && r.achados.has(par(f.texto, f.par)))) motivos.push(`${f.onde}: a evidência e a fonte não são as de um achado medido do material`);
        }
        break;
    }
  }
  // a mesma frase do material não aparece duas vezes no site (conserto 5): a chave é a citação, não o jeito de escrever
  const noSite = new Map<string, string>();
  for (const f of folhas) {
    if (f.papel !== "frase" || !f.onde.startsWith("site.")) continue;
    const k = chave(f.citacao);
    const antes = noSite.get(k);
    if (antes) motivos.push(`${f.onde}: frase repetida no site (a mesma de ${antes}); cada frase do material entra uma vez só`);
    else noSite.set(k, f.onde);
  }
  const unicos = [...new Set(motivos)];
  return unicos.length ? { ok: false, motivos: unicos.slice(0, 30) } : { ok: true, pecas: x as PecasEscritas };
}

/** O texto corrido como a página o mostra: as frases em sequência; a que vem sem pontuação final ganha o ponto (só pontuação, nenhuma palavra). */
export const textoDasFrases = (fs: readonly { frase: string }[]): string =>
  fs.map((f) => f.frase.trim()).filter(Boolean).map((f) => (/[.!?]$/u.test(f) ? f : `${f}.`)).join(" ");

/**
 * As peças que a página pública renderiza e as que o banco grava, a partir do escrito JÁ VALIDADO: as frases viram o
 * texto corrido (a citação fica só no escrito); o que vem do código é só o que é do cadastro ou da direção (nome,
 * cidade/UF no herói, host do domínio, nicho, tom e visual). Nenhum texto é inventado.
 */
export function pecasDoEscrito(escrito: PecasEscritas, material: Material, visual: VisualDoSite | null): {
  site: SiteProposto; demo: Demo; proposta: { titulo: string; diagnostico: Achado[]; escopo: ItemEscopo[] }; relatorio: { resumo: string };
} {
  const c = material.cadastro;
  const local = localDoCadastro(c.cidade, c.uf);
  const secoes: Secao[] = escrito.site.secoes.map((s) => {
    if (s.tipo === "hero") {
      return {
        tipo: "hero", titulo: s.titulo, local, ...(s.chamada ? { chamada: s.chamada.frase } : {}), ...(s.subtitulo ? { subtitulo: s.subtitulo.frase } : {}),
        composicao: s.composicao ?? [], ...(s.monograma ? { monograma: s.monograma } : {}),
      };
    }
    if (s.tipo === "sobre" || s.tipo === "cidade") return { tipo: s.tipo, titulo: s.titulo, texto: textoDasFrases(s.texto) };
    return s;
  });
  const site: SiteProposto = {
    // com o visual da IA, o tom do nicho não entra (a cor é a do visual); sem visual é só o formato antigo (sites antigos)
    versao: 1, nicho: c.segmento, ...(visual ? {} : { tom: tomDoNicho(c.segmento) }),
    secoes,
    cta: { rotulo: escrito.site.cta.rotulo },
    ...(escrito.site.textos ? { textos: { notaDoContato: escrito.site.textos.notaDoContato, tituloDasFontes: escrito.site.textos.tituloDasFontes } } : {}),
    fontes: c.site_url ? [c.site_url] : [],
    ...(visual ? { visual } : {}),
  };
  const d = escrito.demo;
  const corpo = d.tipo === "agente_whatsapp"
    ? { ...d, perguntas: d.perguntas.map((q) => ({ pergunta: q.pergunta })), respostas: d.respostas.map((r) => ({ ...r, resposta: textoDasFrases(r.resposta) })) }
    : d.tipo === "site_antes_depois"
      ? { ...d, depois: { ilustrativo: true as const, itens: d.depois.itens.map((i) => i.frase.trim()) } }
      : d;
  const demo = { ...corpo, versao: 1, empresa: material.empresa, nicho: c.segmento, ...(visual ? { visual } : {}) } as Demo;
  const proposta = {
    titulo: escrito.proposta.titulo,
    diagnostico: escrito.proposta.diagnostico,
    escopo: escrito.proposta.escopo.map((it) => ({ nome: it.nome, entregaveis: it.entregaveis.map((x) => x.frase.trim()) })),
  };
  return { site, demo, proposta, relatorio: { resumo: textoDasFrases(escrito.relatorio.resumo) } };
}
