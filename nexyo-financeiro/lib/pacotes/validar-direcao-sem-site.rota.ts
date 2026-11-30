import type { FonteDaFrase, FraseDoPerfil } from "./perfil-instagram";
import LIMITES_JSON from "./direcao-sem-site-limites.json";
import { temContato } from "./contato";
import { LAYOUTS, parAbaixoDeAA, type DirecaoVisual } from "./direcao";
import { CORTADA, citacaoNoMaterial, ehPergunta, fraseDaCitacao, palavrasDe, partirEmFrases } from "./vocabulario";

/**
 * A validação da direção por lead SEM SITE, no formato que roda no Worker: a rota do Hub confere com ela o que volta do
 * daemon, e as páginas `/presenca` e `/links` conferem de novo o que leem do banco. Só imports relativos e nada de React,
 * de IA ou do acervo de referências: quem monta o pedido da IA é `direcao-sem-site.ts` (só daemon), que importa os tipos
 * e a validação daqui. Assim há UMA validação, não duas que se afastam.
 *
 * O que a IA escolhe e escreve (25/11, dono: "TUDO deve ser IA"; o código só valida, nunca completa): o visual (paleta com
 * contraste AA, qualquer família que carregue no Google Fonts, layout que o componente desenha, tom livre de 3 a 30 caracteres
 * com as travas), a ordem dos 5 itens e dos 3 botões, o estilo do botão e TODOS os textos (`textos`: título, subtítulo,
 * título do bloco, marca de post, itens, botões e avatar). Os `rotulos` de lista fechada só valem em página salva antes.
 * O que fala pelo lead não é escrito pela IA: `apresentacao` (20 a 160 caracteres)
 * e `citacoes` são frases citáveis da bio, inteiras e iguais (decisão (1), 25/11), e ainda passam pelas travas de código,
 * sobre o texto normalizado (NFKC): só letras latinas que se dobram em a-z, dígito ASCII, pontuação e espaço (qualquer outra
 * escrita, caractere invisível ou de formato reprova); nada de preço, número (dígito de qualquer escrita ou numeral por
 * extenso) fora da faixa de seguidores, contato, prova social, promessa, "site novo" ou "relatório".
 *
 * NÃO existe visual padrão: direção ausente ou inválida significa pacote sem página (as páginas dão 404 e o pacote vai a
 * `refazer`). Nada aqui devolve "origem padrão".
 */

type Limites = {
  itensDaPresenca: string[]; botoesDeLinks: string[]; estilosDeBotao: string[]; tons: string[]; apresentacaoMin: number; apresentacaoMax: number; explicacaoMax: number; citacoesMax: number;
  riquezaOutrasFrases: number; riquezaCaracteres: number;
  segmentos: Record<string, { nome?: string; tituloPresenca: string[]; botaoInstagram: string[]; botaoContato: string[]; botaoServicos: string[] }>;
};
export const LIMITES_SEM_SITE: Limites = LIMITES_JSON as Limites;

export type EstiloDeBotao = "cheio" | "contorno" | "pilula";
export type ItemDaOrdem = "site" | "link_na_bio" | "whatsapp" | "email" | "seguidores";
export type BotaoDaOrdem = "instagram" | "contato" | "servicos";
export const CHAVES_DOS_ROTULOS = ["tituloPresenca", "botaoInstagram", "botaoContato", "botaoServicos"] as const;
export type RotulosSemSite = Record<(typeof CHAVES_DOS_ROTULOS)[number], string>;

/**
 * Os textos das duas páginas, ESCRITOS pela IA a partir do material do lead (dono, 25/11: "TUDO deve ser IA"). O código só
 * confere (tamanho, alfabeto, travas, caixa alta e, nos itens e botões medidos, que o texto fala do item certo) e nunca
 * escolhe nem completa: campo ausente ou reprovado reprova a direção. Ficam fixos só os avisos de origem e de método da
 * página e o estado medido de cada item ("Identificado"…), que é dado.
 */
export type TextosSemSite = {
  /** O h1 da /presenca. */
  titulo: string;
  /** A linha abaixo do título da /presenca. */
  subtitulo: string;
  /** O título do bloco de frases do lead. */
  tituloBloco: string;
  /** A marca de uma frase tirada de legenda de post. */
  marcaPost: string;
  /** O nome de cada item do diagnóstico (o estado medido vem embaixo, por código). */
  itens: Record<ItemDaOrdem, string>;
  /** O rótulo de cada botão da /links. */
  botoes: Record<BotaoDaOrdem, string>;
  /** O que vai no círculo do avatar da /links: de 1 a 3 letras, escolhidas pela IA (as iniciais, um monograma). */
  avatar: string;
};
export const TAMANHO_DOS_TEXTOS = { titulo: [8, 70], subtitulo: [20, 160], tituloBloco: [4, 50], marcaPost: [3, 30], item: [3, 40], botao: [3, 32] } as const;
/** O texto de cada item e do botão ligado tem de falar do que foi medido (o código confere o assunto; a revisora, o resto). */
export const SENTIDO_DOS_ITENS: Record<ItemDaOrdem, RegExp> = {
  site: /(?<![\p{L}])site/iu, link_na_bio: /(?<![\p{L}])links?(?![\p{L}])/iu, whatsapp: /whats\s*app/iu, email: /(?<![\p{L}])e-?mails?(?![\p{L}])/iu,
  seguidores: /seguidor|perfil|alcance|p[úu]blico|audi[êe]ncia|tamanho/iu,
};
export const SENTIDO_DOS_BOTOES: Partial<Record<BotaoDaOrdem, RegExp>> = {
  instagram: /instagram|perfil/iu,
  contato: /contat|mensagem|convers|fal[ae]|whats\s*app|chame|escrev|direct/iu,
};

export type ConteudoDaDirecaoSemSite = {
  visual: DirecaoVisual; ordemPresenca: ItemDaOrdem[]; blocosLinks: BotaoDaOrdem[]; estiloBotao: EstiloDeBotao;
  /** Os textos escritos pela IA (formato atual). Toda direção nova tem; a rota recusa direção nova sem eles. */
  textos?: TextosSemSite;
  /** Formato ANTIGO (rótulos de lista fechada), só nas páginas gravadas antes de 25/11; nenhuma direção nova o usa. */
  rotulos?: RotulosSemSite;
  apresentacao: string;
  /**
   * O bloco "O que a bio diz" (decisão (b), 25/11): de 0 a `citacoesMax` unidades citáveis da bio limpa, que a IA escolhe e
   * ordena, sem escrever texto de ligação. Cada uma é conferida por código na rota. Os itens do diagnóstico mostram só o estado
   * medido; frase da bio não fica sob item. `[]` = o bloco some (bio sem unidade citável).
   */
  citacoes: string[];
  /**
   * De onde veio cada frase do bloco, na mesma ordem (`bio`: o snippet ou a bio inteira; `post`: a legenda de um post do próprio
   * lead). Calculada pela rota a partir do material, nunca pela IA. Ausente nas páginas gravadas antes do perfil (tudo era bio).
   */
  fontes?: FonteNaPagina[];
};
export type FonteNaPagina = "bio" | "post";
/** A direção aprovada. Só existe esta: sem ela a peça não tem página (nada de visual padrão). */
export type DirecaoSemSite = { origem: "prancheta" } & ConteudoDaDirecaoSemSite;

/** O que foi lido do lead: a bio (a de verdade ou já limpa; `bioLimpa` é idempotente) é a fonte das frases citáveis (`apresentacao` e `citacoes`). */
export type LeituraDoLead = {
  nome: string; bio: string | null;
  /** As frases do perfil do Instagram (bio inteira e legendas filtradas), lidas uma vez por lead; `null`/ausente = só a bio. */
  perfil?: FraseDoPerfil[] | null;
};
/** Uma frase citável do material, com a fonte. */
export type FraseCitavel = { texto: string; fonte: FonteDaFrase; post?: string };
export type ContextoDaValidacao = {
  /** A chave do segmento do CRM (`servicos`, `clinicas`…), ou `null`: segmento fora da lista usa os rótulos de `padrao`. */
  segmento: string | null;
  /**
   * Obrigatório de propósito (sem `?`): quem valida esquece a fidelidade em silêncio quando o campo é opcional. Com a
   * leitura, confere que a `apresentacao` e as `citacoes` são frases citáveis da bio limpa. `null` só na página, que não tem a
   * bio (a fidelidade já foi conferida na rota, antes de gravar).
   */
  leitura: LeituraDoLead | null;
};
/** O contexto da rota: aqui a leitura do lead não pode faltar. */
export type ContextoDaRota = ContextoDaValidacao & { leitura: LeituraDoLead };
export type ResultadoDaValidacao = { ok: true; direcao: DirecaoSemSite } | { ok: false; motivos: string[] };

const ehObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

// ---------- segmento ----------

/** A chave de rótulos que vale para o segmento: a dele, se estiver na lista, senão `padrao`. */
export const chaveDeRotulos = (segmento: string | null | undefined): string =>
  segmento && segmento !== "padrao" && Object.hasOwn(LIMITES_SEM_SITE.segmentos, segmento) ? segmento : "padrao";
export const rotulosDoSegmento = (segmento: string | null | undefined) => LIMITES_SEM_SITE.segmentos[chaveDeRotulos(segmento)];
/** A página só tem o rótulo do segmento ("Serviços com agenda"); a chave sai dele. Sem rótulo conhecido: `null`. */
export const segmentoDoRotulo = (rotulo: string | null | undefined): string | null =>
  Object.entries(LIMITES_SEM_SITE.segmentos).find(([, s]) => s.nome !== undefined && s.nome === rotulo)?.[0] ?? null;

/**
 * O teto do laço: 3 tentativas = a 1ª mais 2 correções. A conta é por lead, na ASSINATURA do Mac (sem API paga): cada
 * tentativa gasta no máximo 2 chamadas (1 de direção e 1 de revisão), então o pior caso é 6 chamadas por lead. 3 e não 2
 * porque a 2ª tentativa já recebe o motivo EXATO da 1ª (validador ou revisão) e corrige a maioria; a 3ª pega o que a
 * correção deixou passar. 4 ou mais só repetiria o mesmo erro e queimaria o limite da assinatura sem ganho. Tempo: cada chamada
 * tem teto de 90 s (`iaPelaAssinatura`), então o pior caso são 6 x 90 s = 9 min, abaixo dos 12 min em que o pedido em andamento
 * vira órfão (`MINUTOS_PEDIDO_ORFAO`); um teste confere a conta.
 */
export const MAX_TENTATIVAS = 3;

// ---------- a bio limpa ----------

/** Marca onde havia um token removido: nenhum trecho da bio atravessa uma remoção, e o `¦` fica fora do alfabeto permitido. */
export const MARCA_REMOVIDO = "¦";
/** Fronteira entre unidades da bio (emoji, `|`, `•`, traço solto, quebra de linha): NÃO é pedaço removido (separador, 25/11). */
export const MARCA_SEPARADOR = "|";
/** Emoji e pictograma (os blocos que o SQL também conhece) e o seletor de variação: viram separador, mesmo colados à palavra. */
/** Os invisíveis que saem antes de tudo: a MESMA lista do SQL (outro caractere de formato fica no token e o derruba). */
const INVISIVEIS = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/gu;
/**
 * As classes da bio limpa, em faixas EXPLÍCITAS de código (iguais no SQL, sem depender da collation nem do que cada motor chama
 * de letra): letra latina (com acento) e a pontuação comum. Bio em outra escrita sai toda `¦`; as travas já reprovam outra escrita.
 */
const LETRA = "A-Za-zÀ-ÖØ-öø-ɏḀ-ỿ";
const PONTUACAO = ".,;:!?'\"(){}\\[\\]–—/&+%*#_’‘“”«»¿¡~|•·\\-";
const FORA_DA_CLASSE = new RegExp(`[^${LETRA}${PONTUACAO}]`, "u");
const TEM_LETRA = new RegExp(`[${LETRA}]`, "u");
const CARA_DE_DOMINIO = new RegExp(`(?:^|[${LETRA}])\\.[${LETRA}]`, "u"); // "letra.letra" e o TLD solto (".com")
/** Emoji e pictograma e o seletor de variação: viram separador, mesmo colados à palavra (as MESMAS faixas do SQL). */
const PICTOGRAMA = /[\u{2190}-\u{21FF}\u{2300}-\u{23FF}\u{2460}-\u{24FF}\u{25A0}-\u{27BF}\u{2900}-\u{297F}\u{2B00}-\u{2BFF}\u{3030}\u{303D}\u{3297}\u{3299}\u{FE0F}\u{1F000}-\u{1FAFF}]/gu;
/**
 * A bio como o daemon, a IA e a revisora a veem: NFKC, sem os invisíveis da lista; quebra de linha (\r, \n, U+0085, U+1680, U+2028,
 * U+2029) e emoji viram ` | `; e cada token (separado por espaço):
 *   - `¦` continua `¦` (aplicar duas vezes dá o mesmo resultado);
 *   - com qualquer caractere fora de letra latina e pontuação comum (dígito de qualquer escrita, `@`, símbolo, formato, marca,
 *     outra escrita), com cara de URL (`http`, `www.`) ou de domínio (`letra.letra`, ou `.letra` no começo: o TLD solto), ou só reticências (corte do scraper),
 *     vira `¦`: PEDAÇO REMOVIDO;
 *   - sem letra (`|`, `•`, `-`, `/`...) vira `|`: SEPARADOR de unidade; `&` sozinho fica (liga "SP & RJ", não separa);
 *   - o resto fica.
 * Separadores seguidos (`| | |`) viram um só. Não há máscara por regex de telefone: não existe telefone que sobreviva sem
 * dígito. É a MESMA regra do SQL de `hub_pacote_sem_site_ler` (20270121); um teste compara as duas. `null` = sem bio.
 */
export function bioLimpa(bio: string | null | undefined): string | null {
  if (bio === null || bio === undefined) return null;
  const tokens = bio.normalize("NFKC").replace(INVISIVEIS, "").replace(/[\r\n\u0085\u1680\u2028\u2029]/g, " | ").replace(PICTOGRAMA, " | ").split(/\s+/).filter(Boolean);
  return tokens.map((t) => {
    if (t === MARCA_REMOVIDO) return MARCA_REMOVIDO;
    if (FORA_DA_CLASSE.test(t) || /https?:|www\./i.test(t) || CARA_DE_DOMINIO.test(t) || /^(?:\.{2,}|…)+$/u.test(t)) return MARCA_REMOVIDO;
    return TEM_LETRA.test(t) || t === "&" ? t : MARCA_SEPARADOR;
  }).join(" ").replace(/\|(?: \|)+/g, MARCA_SEPARADOR);
}

/** As unidades da bio limpa: o que fica entre separadores (`|`, `•`, `·`, mesmo colados à palavra), sem espaço nas pontas. */
export function unidadesDaBioLimpa(limpa: string): string[] {
  return limpa.split(/[|•·]+/u).map((u) => u.replace(/\s+/g, " ").trim()).filter(Boolean);
}

/**
 * As unidades citáveis da bio (decisões c3 e do separador, 25/11): só FRASE INTEIRA. A bio limpa é partida nas unidades entre
 * separadores e cada unidade em frases pelo MESMO segmentador da F2 (`partirEmFrases`); vale a frase que fecha em ponto,
 * exclamação ou interrogação (pergunta não), ou a última frase da UNIDADE (unidade inteira, como a regra da F2 para a bio).
 * Fica de fora a que tem ¦ dentro (pedaço removido: número, @, endereço ou corte), a que acaba em reticências (`CORTADA`), a de
 * menos de 2 palavras e a que as travas do texto reprovariam (o texto é paráfrase da citação e herdaria a trava).
 */
export function unidadesCitaveisDaBio(bio: string | null | undefined): string[] {
  const limpa = bioLimpa(bio);
  if (!limpa) return [];
  return unidadesDaBioLimpa(limpa).flatMap((unidade) => {
    const frases = partirEmFrases(unidade);
    return frases.filter((f, i) =>
      !f.includes(MARCA_REMOVIDO) && !CORTADA.test(f) && !ehPergunta(f) && palavrasDe(f).length >= 2 && (/[.!?]$/u.test(f) || i === frases.length - 1)
      && f.length <= LIMITES_SEM_SITE.explicacaoMax && !foraDoAlfabeto(f) && travasDoTexto(f).length === 0);
  });
}

/**
 * Régua de riqueza B (25/11, dono: "Sem versão magra"): a bio só rende página pronta se tiver a apresentação (1 frase citável
 * de `apresentacaoMin` a `apresentacaoMax`) e mais `riquezaOutrasFrases` frases citáveis, somando `riquezaCaracteres`
 * caracteres. Abaixo disso, o daemon grava `refazer` sem chamar a IA, com o motivo começando em "material insuficiente"
 * (a vigia o conta como `sem_material`, `hub_pacote_sem_site_classe`).
 */
/** A chave com que o validador acusa frase repetida: sem caixa e sem pontuação final. */
const chaveDaFrase = (t: string) => t.toLowerCase().replace(/[\s.!?;:,…]+$/u, "");

/**
 * As frases citáveis de toda a leitura: as da bio do snippet (fonte `bio`) e as do perfil (bio inteira e legendas), cada uma
 * conferida de novo pela regra c3 (o texto tem de ser, sozinho, UMA frase citável), sem repetir pela chave do validador.
 */
export function citaveisDaLeitura(l: { bio?: string | null; perfil?: FraseDoPerfil[] | null } | null | undefined): FraseCitavel[] {
  if (!l) return [];
  // Variantes da mesma frase (caixa ou pontuação final) contam uma vez, e fica a MAIOR (revisão da régua B, 25/11: a fronteira
  // de 199 contra 200 caracteres dependia de qual variante vinha por último). Frase da bio nunca é trocada por legenda: só a
  // da bio serve de apresentação.
  const saida: FraseCitavel[] = [];
  const indice = new Map<string, number>();
  const por = (f: FraseCitavel) => {
    const k = chaveDaFrase(f.texto);
    const i = indice.get(k);
    if (i === undefined) { indice.set(k, saida.length); saida.push(f); return; }
    const atual = saida[i];
    if (f.texto.length > atual.texto.length && (f.fonte !== "legenda" || atual.fonte === "legenda")) saida[i] = f;
  };
  for (const t of unidadesCitaveisDaBio(l.bio)) por({ texto: t, fonte: "bio" });
  for (const f of Array.isArray(l.perfil) ? l.perfil : []) {
    if (!f || typeof f.texto !== "string" || (f.fonte !== "bio_inteira" && f.fonte !== "legenda")) continue;
    if (!fraseDoPerfilCitavel(f.texto)) continue;
    por(f.fonte === "legenda" ? { texto: f.texto, fonte: "legenda", post: f.post } : { texto: f.texto, fonte: "bio_inteira" });
  }
  return saida;
}
/** Mais de 60% das letras em maiúscula: cara de ficha técnica ou de título, não de frase. */
function caixaAlta(f: string): boolean {
  const letras = [...f].filter((c) => /\p{L}/u.test(c));
  return letras.length > 0 && letras.filter((c) => c === c.toUpperCase() && c !== c.toLowerCase()).length / letras.length > 0.6;
}
/**
 * Um texto do perfil vale como frase citável se, SOZINHO, for exatamente UMA frase citável (regra c3) e não tiver cara de ficha
 * técnica (dois-pontos, caixa alta). A mesma régua no daemon (`frasesDaLegenda`), na rota (`validarFrasesDoPerfil`) e aqui.
 */
export function fraseDoPerfilCitavel(texto: string): boolean {
  if (typeof texto !== "string") return false;
  const u = unidadesCitaveisDaBio(texto);
  return u.length === 1 && u[0] === texto && !texto.includes(":") && !caixaAlta(texto);
}
/** A apresentação apresenta o lead: só sai da bio (o snippet ou a bio inteira), nunca de legenda de post. */
const serveDeApresentacao = (f: FraseCitavel) => f.fonte !== "legenda";

export function materialDaBio(bio: string | null | undefined, perfil?: FraseDoPerfil[] | null): { suficiente: boolean; frases: number; caracteres: number; motivo: string } {
  const { apresentacaoMin: min, apresentacaoMax: max, riquezaOutrasFrases: outras, riquezaCaracteres: car, citacoesMax } = LIMITES_SEM_SITE;
  // Sem repetir pela mesma chave do validador (caixa e pontuação final), e pelo MELHOR caso que ele aceita: a apresentação
  // mais as `citacoesMax` maiores outras frases. Somar a bio inteira deixaria passar bio que nenhuma direção alcança.
  const todas = citaveisDaLeitura({ bio, perfil });
  const u = todas.map((f) => f.texto);
  // `caracteres` é o MELHOR caso (a melhor apresentação mais as maiores outras), o mesmo número que a régua mede; 0 sem
  // apresentação possível. O motivo mostra esse número, não a soma do material inteiro (revisão da régua B, 25/11).
  let caracteres = 0;
  let suficiente = false;
  for (const a of todas) {
    if (!serveDeApresentacao(a) || a.texto.length < min || a.texto.length > max) continue;
    const resto = u.filter((f) => f !== a.texto).sort((x, y) => y.length - x.length).slice(0, citacoesMax);
    const soma = a.texto.length + resto.reduce((s, f) => s + f.length, 0);
    caracteres = Math.max(caracteres, soma);
    if (resto.length >= outras && soma >= car) suficiente = true;
  }
  const quem = perfil?.length ? "a bio e o perfil têm" : "a bio tem";
  const motivo = `material insuficiente: ${quem} ${u.length} frases citáveis e o melhor caso soma ${caracteres} caracteres; a régua pede a apresentação e mais ${outras} frases, com ${car} caracteres no total`;
  return { suficiente, frases: u.length, caracteres, motivo };
}

// ---------- normalização ----------

/** NFKC (largura total, ordinais, ligaduras viram o caractere comum) e fora os caracteres de formato (\p{Cf}: ZWSP, hífen condicional, RLO). */
export const normalizarTexto = (t: string): string => t.normalize("NFKC").replace(/\p{Cf}/gu, "");
/** Sem acento, em minúsculas: a forma em que as travas e a fidelidade comparam. */
const dobrar = (t: string): string => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Um erro como motivo curto para a próxima tentativa: nome e SÓ a primeira linha da mensagem (nada de pilha, caminho ou cabeçalho). */
export const resumoDoErro = (e: unknown): string =>
  `${(e as { name?: string })?.name ?? "Erro"}: ${String((e as { message?: string })?.message ?? "sem mensagem").split("\n")[0].trim().slice(0, 120)}`;

// ---------- travas do texto ----------

const L = "(?<![\\p{L}\\p{N}])", R = "(?![\\p{L}\\p{N}])";
const re = (corpo: string) => new RegExp(corpo, "iu");
/** Preço em qualquer forma curta: R$, %, "reais", "preço", "valor", desconto, promoção… (a revisão das páginas usa a mesma, depois da mesma normalização; "orçamento" fica só na trava da apresentação, porque a frase fixa do e-mail público o cita). */
/**
 * Formas verbais e nominais de cobrar, pagar, custar e investir, GERADAS por código a partir do radical e das terminações regulares
 * (indicativo em todos os tempos, subjuntivo, imperativo, particípio, gerúndio, infinitivo pessoal), em vez de digitadas à mão.
 * Lista fechada, não radical solto: "pagode", "investigação", "customizadas", "cobre" (metal ou cobrir) não entram.
 */
const TERMINACOES_AR = ["o", "as", "a", "amos", "ais", "am", "ei", "aste", "ou", "astes", "aram", "ava", "avas", "ávamos", "áveis", "avam", "ara", "aras", "áramos", "áreis",
  "arei", "arás", "ará", "aremos", "areis", "arão", "aria", "arias", "aríamos", "aríeis", "ariam", "e", "es", "emos", "eis", "em", "asse", "asses", "ássemos", "ásseis", "assem",
  "ar", "ares", "armos", "ardes", "arem", "ai", "ado", "ada", "ados", "adas", "ando"];
const TERMINACOES_IR = ["o", "es", "e", "imos", "is", "em", "i", "iste", "iu", "istes", "iram", "ia", "ias", "íamos", "íeis", "iam", "ira", "iras", "íramos", "íreis",
  "irei", "irás", "irá", "iremos", "ireis", "irão", "iria", "irias", "iríamos", "iríeis", "iriam", "a", "as", "amos", "ais", "am", "isse", "isses", "íssemos", "ísseis", "issem",
  "ir", "ires", "irmos", "irdes", "irem", "ido", "ida", "idos", "idas", "indo"];
const FORA_DA_LISTA = new Set(["cobre", "cobres", "cobrem"]); // cobrir e o metal
function formasDeCobranca(): string[] {
  const f = new Set<string>();
  const ar = (r: string, subj: string) => { for (const t of TERMINACOES_AR) { const forma = t.startsWith("e") && subj ? subj + t : r + t; f.add(forma); } };
  ar("cobr", ""); ar("cust", ""); ar("custe", ""); for (const x of ["custeio", "custeias", "custeia", "custeiam", "custeie", "custeies", "custeiem"]) f.add(x); ar("pag", "pagu"); f.add("pago"); f.add("pagos"); f.add("pagas");
  for (const t of TERMINACOES_IR) f.add("invest" + t);
  for (const t of ["o", "a", "as", "amos", "ais", "am"]) f.add("invist" + t); // invisto, invista… (presente irregular)
  for (const x of ["investimento", "investimentos", "investidor", "investidores", "cobrança", "cobranças", "pagamento", "pagamentos", "pagante", "pagantes", "pagável", "pagáveis", "custeio", "custo", "custos", "custa", "custas"]) f.add(x);
  for (const x of [...f]) f.add(x.normalize("NFD").replace(/\p{M}/gu, ""));
  for (const x of FORA_DA_LISTA) f.delete(x);
  return [...f].filter((x) => x.length >= 4 || x === "pago").sort((a, b) => b.length - a.length);
}
const FORMAS_DE_COBRANCA = formasDeCobranca().join("|");
export const CITA_PRECO = re(`R\\$|%|${L}(?:reais|moedas?|pesos?|d[oó]lar(?:es)?|euros?|centavos?|pix|ofertas?|caros?|caras?|pre[çc]os?|precinhos?|valor(?:es)?|valorzinhos?|desconto\\p{L}*|promo[çc](?:[ãa]o|[õo]es)|barat\\p{L}*|gr[aá]tis|gratuit\\p{L}*|gratuidade|parcel\\p{L}*|libras?|ienes?|francos?|rublos?|bitcoins?|cripto\\p{L}*|${FORMAS_DE_COBRANCA}|de\\s+gra[çc]a|cupo(?:m|ns)|brindes?(?!\\s+(?:personalizad|corporativ|empresaria|promocionai))|fretes?(?!\\s+(?:de|e)\\s+mudan)|fretamentos?|mensalidades?|taxas?|tarifas?)${R}|${L}(?:(?:por|partir\\s+de)\\s+(?:(?:um|uma)\\s+)?real|(?:um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|cem|mil)\\s+real)${R}`);
const TRAVAS: { motivo: string; regra: RegExp }[] = [
  { motivo: "cita preço, desconto ou valor", regra: CITA_PRECO },
  { motivo: "cita preço, desconto ou valor", regra: re(`${L}or[çc]amentos?${R}`) },
  { motivo: "cita depoimento, avaliação, nota, prêmio ou tempo de experiência", regra: re(`${L}(?:depoiment\\p{L}*|avalia[çc]\\p{L}*|notas?(?!\\s+(?:musica|fisca))|pr[eê]mi\\p{L}*|estrelas?|l[ií]der|certificad\\p{L}*)${R}|clientes?\\s+(?:satisfeit\\p{L}*|feliz\\p{L}*|felizes)|anos?\\s+de\\s+(?:experi[eê]ncia|mercado|tradi[çc][aã]o)|refer[eê]ncia\\s+(?:em|no|na)|${L}(?:o|a)\\s+melhor${R}`) },
  { motivo: "promete resultado", regra: re(`${L}(?:garant\\p{L}*|resultados?|aument\\p{L}*|dobr\\p{L}*|tripl\\p{L}*|faturament\\p{L}*|lucr\\p{L}*|sucesso|transform\\p{L}*|conquist\\p{L}*|cresc\\p{L}*|multiplic\\p{L}*|decol\\p{L}*)${R}|mais\\s+(?:clientes|vendas|alcance|seguidores)|vend\\p{L}*\\s+mais`) },
  { motivo: "cita site novo ou relatório", regra: re(`${L}(?:site\\s+(?:novo|pronto|proposto)|novo\\s+site|relat[óo]rios?|pr[eé]via\\s+d[oe]\\s+site)${R}`) },
];
// Qualquer token com ponto entre letras/dígitos (x.y) é domínio ou endereço, de qualquer TLD; ponto seguido de espaço é fim de frase.
const ENDERECO = /https?:|www\.|@|[\p{L}\p{N}]\.\p{L}|\p{L}\s+\.\s*\p{L}|\p{L}\s*\.\s+(?:com|br|dev|net|org|io|app|store|shop)(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])ponto\s+(?:com|br|dev|net|org|io|app|site|online|store|shop)(?![\p{L}\p{N}])/iu;
// Algarismo romano: token de 2+ maiúsculas I/V/X/L/C/D/M que seja romano VÁLIDO inteiro e (a) venha colado a palavra de quantidade ou tempo
// (anos, século, edição, vezes…) ou (b) seja isolado, só de I/V/X, com valor 10 ou mais (XX, XXI, XIV). XL, MIX, MC, CD, VIP e PNG soltos passam.
const ROMANO_VALIDO = /^M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/;
const VALOR_ROMANO: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
const valorRomano = (r: string) => [...r].reduce((t, c, i, a) => t + (i + 1 < a.length && VALOR_ROMANO[c] < VALOR_ROMANO[a[i + 1]] ? -VALOR_ROMANO[c] : VALOR_ROMANO[c]), 0);
// "Geração X" e "Fase X" (uma letra só) são termos comuns: ao lado destas, só romano de 2+ letras conta.
const PALAVRA_SO_COM_2_LETRAS = /^(?:fases?|geracoes|geracao)$/;
const PALAVRA_DE_QUANTIDADE = /^(?:anos?|seculos?|edicoes?|edicao|vezes|vez|capitulos?|volumes?|dias|meses|horas|semanas|decadas?|partes?|atos?|turmas?|lotes?|nivel|niveis|modulos?|desde|etapas?)$/;
function temRomano(texto: string): boolean {
  const t = normalizarTexto(texto);
  for (const m of t.matchAll(/(?<![\p{L}\p{N}])[IVXLCDM]{1,}(?![\p{L}\p{N}])/gu)) {
    if (!ROMANO_VALIDO.test(m[0])) continue;
    if (m[0].length === 1 && !/[IVX]/.test(m[0])) continue; // uma letra só conta (I, V, X) ao lado de palavra de quantidade
    const antes = dobrar(t.slice(0, m.index)).match(/([a-z]+)[^a-z]*$/)?.[1] ?? "";
    const depois = dobrar(t.slice((m.index ?? 0) + m[0].length)).match(/^[^a-z]*([a-z]+)/)?.[1] ?? "";
    if (PALAVRA_DE_QUANTIDADE.test(antes) || PALAVRA_DE_QUANTIDADE.test(depois)) return true;
    if (m[0].length >= 2 && (PALAVRA_SO_COM_2_LETRAS.test(antes) || PALAVRA_SO_COM_2_LETRAS.test(depois))) return true;
    if (m[0].length < 2) continue;
    if (/^[IVX]+$/.test(m[0]) && valorRomano(m[0]) >= 10) return true;
    if (m[0].length >= 4 && valorRomano(m[0]) >= 10) return true; // MMXX, MCMXC: com M, C, D ou L só a partir de 4 letras (XL, MC e MIX soltos passam)
  }
  return false;
}
// As travas são lista negra: a DEFESA FINAL da fidelidade ao que a bio diz é a revisão por outro modelo (6 lentes), não esta lista.

/**
 * Numeral por extenso (sem acento, minúsculo): zero a dezenove, dezenas, centenas, mil, milhão, dúzia/dezena/centena, metade,
 * dobro, ordinais ("primeiro", "segundo", "décimo"…) e "único". "um" e "uma" sozinhos são artigo (ficam fora); só contam
 * quando vêm antes de um substantivo de contagem ("um ano", "uma década").
 */
const B0 = "(?<![a-z0-9])", B1 = "(?![a-z0-9])";
const NUMERAIS = new RegExp(`${B0}(?:zero|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezasseis|dezessete|dezassete|dezoito|dezenove|dezanove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|(?:duzent|trezent|quatrocent|quinhent|seiscent|setecent|oitocent|novecent)[oa]s?|mil|milh(?:ao|oes)|bilh(?:ao|oes)|duzias?|dezenas?|centenas?|milhar(?:es)?|meia|mei[oa]\\s+(?:duzia|dezena|centena|milhar|hora|dia|ano|mes|porcao|parte|quilo|litro)|tercos?|terc[oa]\\s+partes?|trilh(?:ao|oes)|metade|dobro|triplo|[a-z]*esim[oa]s?|primeir[oa]s?|segund[oa]s?|terceir[oa]s?|quart[oa]s?|quint[oa]s?|sext[oa]s?|setim[oa]s?|oitav[oa]s?|non[oa]s?|decim[oa]s?|unic[oa]s?)${B1}|${B0}(?:um|uma)\\s+(?:centavos?|reais|real|moedas?|pesos?|d[oó]lar(?:es)?|euros?|pix|parcelas?|conto|anos?|mes|meses|dias?|decadas?|seculos?|vezes|vez|semanas?|horas?|minutos?|segundos?)${B1}`);

/** "segunda a sexta", "terça-feira", "sexta e sábado" são dias da semana, não ordinais: saem do texto antes da trava de numeral por extenso. */
const DIA = "(?:segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:[- ]feira)?";
function semDiasDaSemana(d: string): string {
  return d.replace(new RegExp(`(?<![a-z])${DIA}\\s+(?:a|e|ate|as)\\s+${DIA}(?![a-z])`, "g"), " ").replace(/(?<![a-z])(?:segunda|terca|quarta|quinta|sexta)[- ]feira(?![a-z])/g, " ");
}

/** Os motivos pelos quais um texto não pode ir ao ar (vazio = passou nas travas). Roda sobre o texto normalizado (NFKC, sem caracteres de formato), no original e dobrado (sem acento). Não há exceção para número: nem a faixa de seguidores entra em texto livre. */
export function travasDoTexto(texto: string): string[] {
  const t = normalizarTexto(texto);
  const d = dobrar(t);
  const motivos = new Set<string>();
  if (/[\p{Nd}\p{No}\p{Nl}]/u.test(d) || /[ºª°]/.test(texto) || NUMERAIS.test(semDiasDaSemana(d)) || temRomano(t)) motivos.add("cita número, em dígito ou por extenso");
  if (temContato(t) || ENDERECO.test(t) || ENDERECO.test(d)) motivos.add("cita telefone, e-mail ou endereço de internet");
  for (const tr of TRAVAS) if (tr.regra.test(t) || tr.regra.test(d)) motivos.add(tr.motivo);
  return [...motivos];
}

// ---------- alfabeto permitido ----------

/** Letras latinas (com até 2 marcas), dígito ASCII, espaço e pontuação comum. Tudo o mais (outra escrita, invisível, símbolo) reprova. */
const ALFABETO = /^(?:\p{Script=Latin}\p{M}{0,2}|[0-9 .,;:!?'"()\-–—·&/‘’“”])+$/u;
/** O mesmo, já dobrado: toda letra tem de virar a-z (ı sem ponto, ø, ł, ß não viram, então reprovam como homóglifo). */
const DOBRADO = /^[a-z0-9 .,;:!?'"()\-–—·&/‘’“”]+$/;
/** `null` = passou; senão o motivo. */
export function foraDoAlfabeto(texto: string): string | null {
  const t = texto.normalize("NFKC");
  return ALFABETO.test(t) && DOBRADO.test(dobrar(t)) ? null : "com caractere fora do alfabeto latino permitido (outra escrita, invisível ou símbolo)";
}

// ---------- o esquema ----------

const permutacao = (v: unknown, lista: string[]): v is string[] =>
  Array.isArray(v) && v.length === lista.length && new Set(v).size === v.length && v.every((x) => typeof x === "string" && lista.includes(x));
const CHAVES_DA_DIRECAO = ["origem", "visual", "ordemPresenca", "blocosLinks", "estiloBotao", "textos", "rotulos", "apresentacao", "citacoes", "fontes"];

/**
 * O nome de uma família do Google Fonts: letras, dígitos e espaço, começando por maiúscula (é o que a URL `css2?family=` e a
 * variável CSS aceitam sem escapar nada). Que a família EXISTE e carrega, o daemon confere no Google Fonts antes de mandar
 * (`fonteCarrega`); aqui só o formato, que é o que o Worker e a página podem conferir sem rede.
 */
export const NOME_DE_FONTE = /^[A-Z][A-Za-z0-9]*(?: [A-Za-z0-9]+){0,4}$/;
export const TOM_MAX = 30;

/**
 * O visual da direção sem site (25/11, dono: "TUDO deve ser IA"): a IA escolhe paleta, fontes e tom livremente; o código só
 * confere se é RENDERIZÁVEL. Paleta: hex e contraste AA nos 3 pares. Fontes: nome no formato do Google Fonts (sem tabela).
 * Layout: um dos que o `pacote.css` desenha (fora deles a página ficaria sem layout). Tom: texto livre curto com as travas
 * (ele sobe ao prompt da revisora e ao banco). Nunca completa: campo ruim reprova com o motivo.
 */
function validarVisualSemSite(x: unknown, motivos: string[]): DirecaoVisual | null {
  if (!ehObj(x)) { motivos.push("visual ausente"); return null; }
  const antes = motivos.length;
  const fora = Object.keys(x).filter((k) => !["paleta", "tipografia", "layout", "tom"].includes(k));
  if (fora.length) motivos.push(`visual com chave fora do esquema: ${fora.slice(0, 3).join(", ")}`);
  const { paleta, tipografia, layout, tom } = x;
  const HEX = /^#[0-9a-f]{6}$/i;
  let p: DirecaoVisual["paleta"] | null = null;
  if (!ehObj(paleta) || Object.keys(paleta).length !== 4 || !["fundo", "texto", "acento", "apoio"].every((k) => typeof paleta[k] === "string" && HEX.test(paleta[k] as string))) {
    motivos.push("visual.paleta: fundo, texto, acento e apoio em #rrggbb");
  } else {
    p = { fundo: (paleta.fundo as string).toLowerCase(), texto: (paleta.texto as string).toLowerCase(), acento: (paleta.acento as string).toLowerCase(), apoio: (paleta.apoio as string).toLowerCase() };
    const par = parAbaixoDeAA(p);
    if (par) motivos.push(`visual sem contraste AA: ${par} (texto/fundo, texto/apoio ou fundo/acento)`);
  }
  if (!ehObj(tipografia) || Object.keys(tipografia).length !== 2 || !["titulo", "corpo"].every((k) => typeof tipografia[k] === "string" && NOME_DE_FONTE.test(tipografia[k] as string))) {
    motivos.push("visual.tipografia: titulo e corpo com o nome de uma família do Google Fonts");
  }
  if (typeof layout !== "string" || !(LAYOUTS as readonly string[]).includes(layout)) motivos.push(`visual.layout: o componente só desenha ${LAYOUTS.join(", ")}`);
  let t = "";
  if (typeof tom !== "string") motivos.push(`visual.tom: texto de 3 a ${TOM_MAX} caracteres`);
  else {
    t = tom.normalize("NFKC").replace(/\s+/g, " ").trim();
    if (t.length < 3 || t.length > TOM_MAX) motivos.push(`visual.tom com ${t.length} caracteres (precisa de 3 a ${TOM_MAX})`);
    const alfabeto = foraDoAlfabeto(t);
    if (alfabeto) motivos.push(`visual.tom ${alfabeto}`);
    motivos.push(...travasDoTexto(tom).map((m) => `visual.tom ${m}`));
  }
  if (motivos.length > antes || !p || !ehObj(tipografia)) return null;
  return { paleta: p, tipografia: { titulo: tipografia.titulo as string, corpo: tipografia.corpo as string }, layout: layout as DirecaoVisual["layout"], tom: t };
}

/** Um texto livre da IA: tamanho, alfabeto latino, travas e sem caixa alta. Devolve o texto normalizado (ou "" com motivos). */
function textoLivre(nome: string, v: unknown, [min, max]: readonly [number, number], motivos: string[]): string {
  if (typeof v !== "string") { motivos.push(`textos.${nome} deve ser texto de ${min} a ${max} caracteres`); return ""; }
  const t = v.normalize("NFKC").replace(/\s+/g, " ").trim();
  if (t.length < min || t.length > max) motivos.push(`textos.${nome} com ${t.length} caracteres (precisa de ${min} a ${max})`);
  const alfabeto = foraDoAlfabeto(t);
  if (alfabeto) motivos.push(`textos.${nome} ${alfabeto}`);
  if (/[¦|]/.test(t)) motivos.push(`textos.${nome} com separador da bio (¦ ou |)`);
  if (caixaAlta(t)) motivos.push(`textos.${nome} em caixa alta`);
  motivos.push(...travasDoTexto(v).map((m) => `textos.${nome} ${m}`));
  return t;
}

/** Os textos da IA, conferidos campo a campo; `null` com motivos se faltar algo. O código nunca completa um campo. */
function validarTextos(x: unknown, motivos: string[]): TextosSemSite | null {
  if (!ehObj(x)) { motivos.push("textos ausente: a IA escreve título, subtítulo, título do bloco, marca de post, os 5 itens, os 3 botões e o avatar"); return null; }
  const antes = motivos.length;
  const CHAVES = ["titulo", "subtitulo", "tituloBloco", "marcaPost", "itens", "botoes", "avatar"];
  const fora = Object.keys(x).filter((k) => !CHAVES.includes(k));
  if (fora.length) motivos.push(`textos com chave fora do esquema: ${fora.slice(0, 3).join(", ")}`);
  const T = TAMANHO_DOS_TEXTOS;
  const titulo = textoLivre("titulo", x.titulo, T.titulo, motivos);
  const subtitulo = textoLivre("subtitulo", x.subtitulo, T.subtitulo, motivos);
  const tituloBloco = textoLivre("tituloBloco", x.tituloBloco, T.tituloBloco, motivos);
  const marcaPost = textoLivre("marcaPost", x.marcaPost, T.marcaPost, motivos);
  const grupo = <K extends string>(nome: string, v: unknown, chaves: readonly K[], tam: readonly [number, number], sentido: Partial<Record<K, RegExp>>): Record<K, string> => {
    const out = {} as Record<K, string>;
    if (!ehObj(v) || Object.keys(v).length !== chaves.length || !chaves.every((k) => Object.hasOwn(v, k))) {
      motivos.push(`textos.${nome} precisa de exatamente: ${chaves.join(", ")}`);
      return out;
    }
    for (const k of chaves) {
      const t = textoLivre(`${nome}.${k}`, v[k], tam, motivos);
      if (t && sentido[k] && !sentido[k]!.test(t)) motivos.push(`textos.${nome}.${k} não fala do item medido (${k})`);
      out[k] = t;
    }
    return out;
  };
  const itens = grupo("itens", x.itens, LIMITES_SEM_SITE.itensDaPresenca as ItemDaOrdem[], T.item, SENTIDO_DOS_ITENS);
  const botoes = grupo("botoes", x.botoes, LIMITES_SEM_SITE.botoesDeLinks as BotaoDaOrdem[], T.botao, SENTIDO_DOS_BOTOES);
  const avatar = typeof x.avatar === "string" ? x.avatar.normalize("NFKC").trim() : "";
  if (!/^\p{L}{1,3}$/u.test(avatar) || foraDoAlfabeto(avatar)) motivos.push("textos.avatar: de 1 a 3 letras latinas, sem espaço, número ou símbolo");
  return motivos.length > antes ? null : { titulo, subtitulo, tituloBloco, marcaPost, itens, botoes, avatar };
}

/**
 * Confere uma direção (a resposta da IA, sem `origem`, ou a gravada, com `origem: "prancheta"`) pelo esquema fechado, pelo
 * contraste AA, pelas listas de rótulos do segmento e pelas travas do texto. Qualquer desvio reprova, com os motivos.
 */
export function validarDirecaoSemSite(x: unknown, ctx: ContextoDaValidacao): ResultadoDaValidacao {
  if (!ehObj(x)) return { ok: false, motivos: ["a direção não é um objeto"] };
  const motivos: string[] = [];
  const fora = Object.keys(x).filter((k) => !CHAVES_DA_DIRECAO.includes(k));
  if (fora.length) motivos.push(`chave fora do esquema: ${fora.slice(0, 3).join(", ")}`);
  if (x.origem !== undefined && x.origem !== "prancheta") motivos.push("origem inválida");
  const visual = validarVisualSemSite(x.visual, motivos);
  if (!permutacao(x.ordemPresenca, LIMITES_SEM_SITE.itensDaPresenca)) motivos.push("ordemPresenca não é uma ordem dos 5 itens do diagnóstico");
  if (!permutacao(x.blocosLinks, LIMITES_SEM_SITE.botoesDeLinks)) motivos.push("blocosLinks não é uma ordem dos 3 botões");
  if (typeof x.estiloBotao !== "string" || !LIMITES_SEM_SITE.estilosDeBotao.includes(x.estiloBotao)) motivos.push(`estiloBotao: o componente só desenha ${LIMITES_SEM_SITE.estilosDeBotao.join(", ")}`);
  // Os textos: direção NOVA (com a leitura) tem de trazer `textos`, escritos pela IA, e nunca `rotulos`. Na página, a gravada
  // traz `textos` ou, se é de antes de 25/11, `rotulos` de lista fechada (o link já enviado não pode dar 404).
  let textos: TextosSemSite | null = null;
  let rotulos: RotulosSemSite | null = null;
  const r = x.rotulos;
  const rotulosAntigos = () => {
    const lista = rotulosDoSegmento(ctx.segmento);
    if (!ehObj(r) || Object.keys(r).length !== CHAVES_DOS_ROTULOS.length || !CHAVES_DOS_ROTULOS.every((k) => typeof r[k] === "string" && lista[k].includes(r[k] as string))) {
      motivos.push("rótulos fora da lista fechada do segmento");
    } else rotulos = { ...(r as RotulosSemSite) };
  };
  if (ctx.leitura) {
    if (r !== undefined) motivos.push("rotulos é o formato antigo: escreva os textos em `textos`");
    textos = validarTextos(x.textos, motivos);
  } else if (x.textos !== undefined && r === undefined) textos = validarTextos(x.textos, motivos);
  else if (x.textos === undefined && r !== undefined) rotulosAntigos();
  else motivos.push(x.textos === undefined ? "a direção não tem textos" : "a direção tem textos e rótulos antigos ao mesmo tempo");
  // `apresentacao` NÃO é texto livre (decisão (1), 25/11): é uma das frases citáveis da bio (a mesma regra do bloco, c3), inteira,
  // igual letra por letra, de `apresentacaoMin` a `apresentacaoMax` caracteres. É obrigatória (régua B, abaixo).
  // Bio abaixo da régua nem chega aqui: o daemon grava `refazer` sem chamar a IA (o lead é pulado como sem_material).
  const citaveis = ctx.leitura ? citaveisDaLeitura(ctx.leitura) : null;
  let apresentacao = "";
  if (typeof x.apresentacao !== "string") motivos.push('apresentacao deve ser texto: uma das frases citáveis da bio, de 20 a 160 caracteres');
  else if (x.apresentacao.trim()) {
    const texto = x.apresentacao.normalize("NFKC").replace(/\s+/g, " ").trim();
    const { apresentacaoMin: min, apresentacaoMax: max } = LIMITES_SEM_SITE;
    if (texto.length < min || texto.length > max) motivos.push(`apresentação com ${texto.length} caracteres (precisa de ${min} a ${max})`);
    const alfabeto = foraDoAlfabeto(texto);
    if (alfabeto) motivos.push(`apresentação ${alfabeto}`);
    motivos.push(...travasDoTexto(x.apresentacao).map((m) => `apresentação ${m}`));
    if (citaveis && !citaveis.some((f) => serveDeApresentacao(f) && f.texto === texto)) {
      motivos.push("apresentação não é uma das frases citáveis da bio (frase inteira, igual, letra por letra; nunca pedaço)");
    }
    apresentacao = texto;
  }
  // O bloco "O que a bio diz" (decisão (b), 25/11): só unidades citáveis da bio limpa (`citacaoNoMaterial` da F2 sobre
  // `unidadesCitaveisDaBio`), sem repetir, até `citacoesMax`, na ordem da IA. Nenhum texto da IA. Na página (`leitura: null`)
  // só o formato e as travas são conferidos.
  const citacoes: string[] = [];
  const cs = x.citacoes;
  const { citacoesMax } = LIMITES_SEM_SITE;
  if (!Array.isArray(cs) || cs.length > citacoesMax || !cs.every((c) => typeof c === "string")) {
    motivos.push(`citacoes tem de ser uma lista de até ${citacoesMax} frases da bio`);
  } else {
    const unidades = citaveis ? citaveis.map((f) => f.texto) : null;
    cs.forEach((cru, i) => {
      const c = (cru as string).normalize("NFKC").replace(/\s+/g, " ").trim();
      if (!c) { motivos.push(`citacoes[${i}] vazia`); return; }
      const chave = chaveDaFrase;
      if (citacoes.some((j) => chave(j) === chave(c))) { motivos.push(`citacoes[${i}] repetida`); return; }
      if (c.length > LIMITES_SEM_SITE.explicacaoMax) motivos.push(`citacoes[${i}] com ${c.length} caracteres (máximo ${LIMITES_SEM_SITE.explicacaoMax})`);
      const alfabeto = foraDoAlfabeto(c);
      if (alfabeto) motivos.push(`citacoes[${i}] ${alfabeto}`);
      motivos.push(...travasDoTexto(cru as string).map((m) => `citacoes[${i}] ${m}`)); // o cru: o NFKC tiraria o "º" de "nº"
      // IGUAL à unidade da bio, letra por letra (caixa e pontuação também): o que a página mostra entre aspas é o que a bio diz.
      if (unidades && (palavrasDe(c).length < 2 || !unidades.includes(c) || citacaoNoMaterial(c, unidades) !== "ok")) {
        motivos.push(`citacoes[${i}] não é uma das frases citáveis da bio (frase inteira, igual, letra por letra; nunca pedaço cortado)`);
      }
      citacoes.push(c);
    });
    // Régua B (25/11): apresentação + pelo menos `riquezaOutrasFrases` frases no bloco, diferentes dela, somando
    // `riquezaCaracteres`. Só na GERAÇÃO (com a leitura): a página não a cobra, senão link já enviado e /links (que nem usa a
    // bio) dariam 404. Os prontos magros de antes da régua foram rebaixados por SQL (REBAIXAR, 25/11).
  }
  if (ctx.leitura && Array.isArray(cs)) {
    const { riquezaOutrasFrases: outras, riquezaCaracteres: car } = LIMITES_SEM_SITE;
    const chave = chaveDaFrase;
    if (typeof x.apresentacao === "string" && !apresentacao) motivos.push("apresentação vazia: a régua de riqueza pede a apresentação (uma frase citável de 20 a 160 caracteres)");
    if (apresentacao && citacoes.some((c) => chave(c) === chave(apresentacao))) motivos.push("o bloco repete a apresentação: escolha outras frases");
    const distintas = citacoes.filter((c) => !apresentacao || chave(c) !== chave(apresentacao));
    if (distintas.length < outras) motivos.push(`o bloco precisa de pelo menos ${outras} frases da bio, diferentes da apresentação (tem ${distintas.length})`);
    const soma = [apresentacao, ...distintas].reduce((s, f) => s + f.length, 0);
    if (soma < car) motivos.push(`apresentação e bloco somam ${soma} caracteres; a régua de riqueza pede ${car}`);
    const m = materialDaBio(ctx.leitura.bio, ctx.leitura.perfil);
    if (!m.suficiente) motivos.push(m.motivo);
  }
  // A fonte de cada frase do bloco: com a leitura, a rota a CALCULA pelo material (o que a IA mandou é ignorado); na página,
  // confere o formato da gravada (ausente = página de antes do perfil, tudo da bio).
  let fontes: FonteNaPagina[] | undefined;
  if (citaveis) {
    const calculadas: FonteNaPagina[] = citacoes.map((c) => (citaveis.find((f) => f.texto === c)?.fonte === "legenda" ? "post" : "bio"));
    // só grava quando há frase de post: bloco todo da bio fica igual ao de antes do perfil
    if (calculadas.includes("post")) fontes = calculadas;
  } else if (x.fontes !== undefined) {
    const f = x.fontes;
    if (!Array.isArray(f) || f.length !== citacoes.length || !f.every((v) => v === "bio" || v === "post")) motivos.push("fontes fora do formato (uma por frase do bloco: bio ou post)");
    else fontes = f as FonteNaPagina[];
  }
  if (motivos.length || !visual) return { ok: false, motivos };
  return {
    ok: true,
    direcao: {
      origem: "prancheta", visual, ordemPresenca: x.ordemPresenca as ItemDaOrdem[], blocosLinks: x.blocosLinks as BotaoDaOrdem[],
      estiloBotao: x.estiloBotao as EstiloDeBotao, ...(textos ? { textos } : {}), ...(rotulos ? { rotulos } : {}), apresentacao, citacoes,
      ...(fontes ? { fontes } : {}),
    },
  };
}

// ---------- a página: lê a direção gravada ----------

/** O que a página sabe da peça gravada (sem a bio). */
export type PecasParaLerDirecao = { presenca?: { segmento?: unknown }; direcao?: unknown };

/**
 * A direção que a página aplica: a gravada, conferida de novo (o JSON veio do banco). Sem direção ou com direção inválida:
 * `null`, e a página dá 404 (não existe visual padrão). A fidelidade à bio já foi conferida na rota, antes de gravar.
 */
export function lerDirecaoSemSite(pecas: PecasParaLerDirecao): DirecaoSemSite | null {
  const d = pecas.direcao;
  if (!ehObj(d) || d.origem !== "prancheta") return null;
  const p = pecas.presenca;
  const rotuloDoSegmento = typeof p?.segmento === "string" ? p.segmento : null;
  const r = validarDirecaoSemSite(d, { segmento: segmentoDoRotulo(rotuloDoSegmento), leitura: null });
  return r.ok ? r.direcao : null;
}

// ---------- a rota: o que volta do daemon ----------

/** JSON com chaves ordenadas: o jsonb do Postgres reordena chaves, então a comparação é pelo conteúdo (igual a `canonico` de `rota-da-prancheta.ts`). */
export function canonico(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(canonico).join(",")}]`;
  if (ehObj(x)) return `{${Object.keys(x).filter((k) => x[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonico(x[k])}`).join(",")}}`;
  return JSON.stringify(x ?? null);
}
const semDirecao = (p: Record<string, unknown>) => canonico({ ...p, direcao: undefined });

export type RetornoValidado = { ok: true; pecas: Record<string, unknown> } | { ok: false; motivos: string[] };

/**
 * O que a rota do Hub faz com o que o daemon devolve: o conteúdo OBSERVADO (`PecasSemSite` sem `direcao`) tem de ser
 * idêntico ao que o Hub gerou (a IA só acrescenta a direção), e a direção passa por `validarDirecaoSemSite` com a
 * fidelidade (`ctx.leitura` obrigatória, no tipo e na execução). O resultado é montado a partir do que o Hub gerou mais a
 * direção validada: nada do que voltou além da direção é gravado. Direção ausente ou `{origem:"padrao"}` reprova: o
 * caminho sem direção não existe, e quem não a tem devolve `refazer` (não peças).
 */
export function validarRetornoSemSite(gerado: unknown, retornado: unknown, ctx: ContextoDaRota): RetornoValidado {
  if (!ehObj(gerado) || !ehObj(retornado)) return { ok: false, motivos: ["peças ausentes ou fora do formato"] };
  const l: unknown = ctx.leitura;
  if (!ehObj(l) || typeof l.nome !== "string" || !l.nome.trim() || (l.bio !== null && l.bio !== undefined && typeof l.bio !== "string")) {
    return { ok: false, motivos: ["a leitura do lead (nome e bio) é obrigatória para conferir a fidelidade"] };
  }
  if (semDirecao(gerado) !== semDirecao(retornado)) return { ok: false, motivos: ["o conteúdo observado das peças foi alterado pelo daemon"] };
  const base = { ...gerado };
  delete base.direcao;
  const d = retornado.direcao;
  if (!ehObj(d) || d.origem !== "prancheta") return { ok: false, motivos: ["sem direção aprovada: o retorno precisa de uma direção `prancheta` válida"] };
  const v = validarDirecaoSemSite(d, ctx);
  return v.ok ? { ok: true, pecas: { ...base, direcao: v.direcao } } : { ok: false, motivos: v.motivos };
}
