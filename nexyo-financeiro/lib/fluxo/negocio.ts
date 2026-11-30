import type { Necessidade, TipoDeNecessidade } from "@/lib/descobrir/fila";
import { temDadoPessoal } from "@/lib/propostas/validar";
import type { AnaliseDoSite, Gravidade } from "./analise-site";

export type TipoDeOportunidade = "site" | "plataforma" | "aplicativo" | "automacao" | "agente";

export type AnaliseDoNegocio = {
  problemas: { titulo: string; evidencia: string; fonte: string }[];
  oportunidades: { tipo: TipoDeOportunidade; porque: string }[];
  oferta: { tipo: TipoDeOportunidade; nome: string; porque: string } | null;
};

export const NOME_DA_OFERTA: Record<TipoDeOportunidade, string> = {
  site: "Site novo",
  plataforma: "Plataforma",
  aplicativo: "Aplicativo",
  automacao: "Automação do atendimento",
  agente: "Agente de atendimento",
};

const OFERTA_DA_NECESSIDADE: Record<TipoDeNecessidade, TipoDeOportunidade> = {
  site_falha: "site",
  plataforma: "plataforma",
  sistema: "automacao",
  agente: "agente",
};

const PESO_DO_ACHADO: Record<Gravidade, number> = { bloqueador: 3, alta: 2, media: 1 };
const CITA_APLICATIVO = /\b(app|apps|aplicativo|aplicativos)\b/i;

type Candidato = {
  tipo: TipoDeOportunidade;
  peso: number;
  daNecessidade: boolean;
  titulo: string;
  evidencia: string;
  fonte: string;
  citaApp: boolean;
};

const NUMERO_POR_EXTENSO =
  "(?:um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|duzent[oa]s|trezent[oa]s|quatrocent[oa]s|quinhent[oa]s|seiscent[oa]s|setecent[oa]s|oitocent[oa]s|novecent[oa]s)";
/**
 * Preço no texto: R$, "reais", número com mil/k, "a partir de 9", e o valor por extenso ("dois mil", "mil e quinhentos",
 * "trezentos por mês") — a revisão do Sonnet (23/11) pegou que o extenso passava.
 */
// ---- Régua de preço (24/11; estrutura nova depois de 8 rodadas de revisão) ----
// `citaPreco(texto)` é a ÚNICA porta: todo uso no código chama a função, nunca uma RegExp (uma RegExp exposta deixa
// `.exec`/`.match`/`toMatch` pularem a normalização). Duas camadas:
//  1) NORMALIZAÇÃO: NFKC (dígito de largura total, "R＄"), letras cirílicas/gregas parecidas com latinas e dígitos de outros
//     alfabetos viram ASCII, invisíveis (\p{Cf}, U+034F, seletores) tirados e também trocados por espaço, letras separadas por
//     ponto/hífen/espaço ("c.u.s.t.a", "cus-ta") juntadas numa variante, "900/mês" vira "900 por mês", e TODA pontuação/símbolo
//     vira espaço (exceto $ € £ % e "." "," entre dígitos). Não há lista de separadores.
//  2) RÉGUA sobre o texto normalizado, em pedaços de até 4 mil caracteres (o texto do site do lead entra aqui):
//     - moeda é preço sempre (R$, US$, $, €, £, USD/BRL/EUR, reais/dólares/euros, "um real", "900 contos/pila");
//     - GATILHO de preço (radical: cust*, cobr*, pag*, invest*, orç*, preç*, valor*...) com qualquer número que não seja tempo,
//       frequência, audiência ou contável de página, em até 20 palavras DEPOIS ou 6 palavras ANTES dele;
//     - "N mil/k" solto (menos audiência), parcelamento, "a partir de", "fica em";
//     - o número é lido INTEIRO (grupo atômico) antes de olhar unidade ou audiência.
// Sem gatilho ("900 por mês", "doze por mês") não é preço: a revisão da IA é a segunda camada (decisão do dono, 24/11).
let grupos = 0;
const inteiro = (p: string) => { const g = `n${grupos++}`; return `(?=(?<${g}>${p}))\\k<${g}>`; };

// Repetições limitadas (até 6 números por extenso): sem teto, "mil e mil e ..." de 100 KB leva segundos (backtracking).
const EXT_COMPOSTO = `(?:${NUMERO_POR_EXTENSO}|mil)(?:\\s+(?:e\\s+)?(?:${NUMERO_POR_EXTENSO}|mil)){0,5}\\b`;
const MIL_POR_EXTENSO = `(?:${NUMERO_POR_EXTENSO}\\s+mil|mil\\s+e\\s+${NUMERO_POR_EXTENSO})(?:\\s+(?:e\\s+)?${NUMERO_POR_EXTENSO}){0,5}\\b`;
// "a partir de" + extenso: de dez para cima, ou unidade + "e" + dezena ("nove e noventa"); "a partir de uma análise" não é preço
const EXT_GRANDE = "(?:dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|duzent[oa]s|trezent[oa]s|quatrocent[oa]s|quinhent[oa]s|seiscent[oa]s|setecent[oa]s|oitocent[oa]s|novecent[oa]s|mil)\\b";
const UNIDADE = "(?:um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove)";
// Contáveis: o que se conta numa página ou num perfil nunca é o valor ("9 arquivos", "3 banners", "12 mil seguidores")
const CONTAVEIS = "(?:seguidores|inscritos|visualiza\\w*|views|curtidas|alunos|pessoas|clientes|acessos|leads|f[aã]s|membros|campos?|lugares|banners?|p[aá]ginas?|ctas?|itens|erros?|depoimentos?|an[uú]ncios?|avalia[cç][oõ]es|visitas?|impress[oõ]es|downloads?|d[ií]gitos|imagens?|arquivos?|links?|bot[oõ]es|formul[aá]rios|etapas?|passos?|se[cç][oõ]es|telas?|cliques?|usu[aá]rios|v[ií]deos?|posts?|publica[cç][oõ]es|conte[uú]dos?|alcance|problemas|falhas|avisos|alertas|requisi[cç][oõ]es|recursos|scripts|estilos|tags?|t[ií]tulos|fontes|redirecionamentos|dom[ií]nios|urls?|elementos|chamadas|colunas|linhas|vagas|pontos|cliente|visitantes?|vendas?|convers[oõ]es|ajustes?|testes?|coisas|pilares|formas|frases?|motivos|sinais|dicas|pr[eé]vias?|ideias?|exemplos?|op[cç][oõ]es|consultas|im[oó]veis|agendamentos|atendimentos|eventos|pacientes|produtos|vers[oõ]es|empresas?|neg[oó]cios|projetos?|sites?|contatos?|mensagens|pedidos|equipes?|lojas?|unidades|profissionais|funcion[aá]rios|colaboradores|e-?mails)";
const AUDIENCIA = `(?!\\s+(?:${CONTAVEIS}|vezes)\\b)`;
// Tempo: plural é sempre duração ("12 meses"); singular só é duração com o número 1 ("1 mês"): "900 mês" é preço.
const TEMPO_PLURAL = "(?:(?:horas|hrs|dias|semanas|minutos|segundos|meses|anos|ms|s|km|metros?|px|kb|mb)\\b|%|por\\s+cento)";
const TEMPO_SINGULAR = "(?:hora|h|dia|semana|min|segundo|seg|m[eê]s|ano)\\b";
// frequência não é preço: "cobra 3 vezes por dia", "3x por semana"
const FREQUENCIA = "(?:vezes?|x)\\s+(?:por|ao|na|no|a)\\s+(?:dia|semana|m[eê]s|ano)";
const PASSADO = "(?:no|nos|na|nas|em)\\s+(?:[uú]ltim[oa]s?|pr[oó]xim[oa]s?|passad[oa]s?)";
const NAO_E_VALOR = `(?!h\\b)(?!\\s*(?:${TEMPO_PLURAL}|${FREQUENCIA}|${PASSADO}|(?:mil\\s+)?${CONTAVEIS}\\b))(?!(?<=(?<![\\d.,])(?:1|um|uma))\\s*${TEMPO_SINGULAR})`;
const W = "[a-zà-ÿ]*";
// "dia 12", "às 15", "até dia 28": data e hora nunca são valor
const NAO_DATA = "(?<!(?<![a-z0-9à-ÿ])(?:dia|[aà]s|at[eé]\\s+dia)\\s+)";
const GATILHO_CURTO = `(?:gr[aá]tis|gratuit${W}|inclus[oa]s?|inclu[ií]d[oa]s?|fechad[oa]s?)`;
const RESOLUCAO = "(?:v[ií]deos?|resolu[a-zà-ÿ]*|filmage[a-zà-ÿ]*|imagens?|telas?)";
const GATILHO_DE_PRECO = `(?:cust(?!om)${W}|cobr[aoãe]${W}|pag(?:a|o|os|ue|uem|ou|am|ar|amos|ando|ament|ad|ari|ar[aãe]|are)${W}|invest(?!ig)${W}|or[cç][aoe]${W}|pre[cç](?:o|inh|if)${W}|valor${W}|mensalidade${W}|parcel${W}|taxas?|honor[aá]rios?|entrada|[aà]\\s+vista|pix|boleto|ticket|assinatura${W}|sem\\s+juros|vezes\\s+de|por\\s+(?:apenas|s[oó])|(?:sai|fica)\\s+por|fica(?:ria)?\\s+em\\s+torno\\s+de|plano\\s+(?:[eé]|sai|fica|custa)|desembols${W}|fee|barat${W}|de\\s+gra[cç]a|em\\s+conta|acess[ií]vel|come[cç]a(?:m)?\\s+em|partindo\\s+de|mensal\\s+(?:[eé]|fica|sai|custa|de)|(?:sai|fica)(?=\\s+(?:\\d{3,}|\\d{1,3}\\.\\d{3})))`;
const SIMBOLO_DE_MOEDA = "(?:R\\s*\\$|US\\s*\\$|\\$|€|£)";
const FORA_DA_PALAVRA = "(?<![a-z0-9à-ÿ])";
const DEPOIS_DA_PALAVRA = "(?![a-z0-9à-ÿ])";
const numeroLido = () => `${NAO_DATA}(?<![a-z0-9à-ÿ.,])(?:${inteiro("\\d[\\d.,]*")}|${inteiro(`(?!(?<=\\bpor\\s+)cento\\b)(?!(?:um|uma)\\b(?!\\s+(?:mil|e\\b)))\\b${EXT_COMPOSTO}`)})${NAO_E_VALOR}`;
// Valor de 3+ dígitos ("900", "1.900"): usado nas regras que NÃO exigem gatilho de lista (decisão do dono, 24/11: nenhuma mensagem cita preço)
const num3 = () => `${NAO_DATA}(?<![a-z0-9à-ÿ.,])(?=\\d{3}|\\d{1,3}\\.\\d{3})${inteiro("\\d[\\d.,]*")}${NAO_E_VALOR}`;
const PERIODO_DE_PRECO = "(?:mensal|mensais|por\\s+m[eê]s|ao\\s+m[eê]s|por\\s+ano|ao\\s+ano|[aà]\\s+vista)";
// 2+ dígitos ou decimal com vírgula ("97", "99,90"), lido inteiro, sem tempo/contável depois
const NUMV = `${NAO_DATA}(?<![a-z0-9à-ÿ.,])(?=\\d{2}|\\d,\\d|\\d{1,3}\\.\\d{3})${inteiro("\\d[\\d.,]*")}${NAO_E_VALOR}`;
const numeroExtenso = () => `${NAO_DATA}(?<![a-z0-9à-ÿ.,])${inteiro(`(?!(?<=\\bpor\\s+)cento\\b)(?!(?:um|uma)\\b(?!\\s+(?:mil|e\\b)))\\b${EXT_COMPOSTO}`)}${NAO_E_VALOR}`;
const REGUA = new RegExp(
  [
    SIMBOLO_DE_MOEDA, "\\b(?:usd|brl|eur|gbp)\\b", "\\b(?:reais|d[oó]lares|euros|libras|centavos?)\\b",
    `(?<![\\d.,a-z])(?:${inteiro(`(?:um|uma|\\d[\\d.,]*)`)})\\s+(?:real|d[oó]lar|euro|libra)\\b`,
    `(?<![\\d.,])\\d[\\d.,]*\\s*(?:contos?|pilas?|paus|bucks?)\\b`,
    `\\ba partir de\\s+(?:\\d|${EXT_GRANDE}|${UNIDADE}\\s+e\\s+${EXT_GRANDE})`,
    `(?<![\\d.,])\\d[\\d.,]*\\s?mil\\b${AUDIENCIA}`,
    // "4k" de resolução ("vídeos em 4K") não é preço; qualquer outro Nk ("Cada vídeo 5k") e o Nk com gatilho ("o pacote de vídeo custa 3k") são
    `(?<![\\d.,])(?![1248]\\s?k\\b)\\d[\\d.,]*\\s?k\\b${AUDIENCIA}`,
    `(?<!${RESOLUCAO}(?:\\s+\\S+){0,3}\\s+)(?<![\\d.,])[1248]\\s?k\\b${AUDIENCIA}(?!(?:\\s+\\S+){0,3}\\s+${RESOLUCAO})`,
    // verbo ou "por" colado ao valor em k ("fica 4k", "sai 3k", "por 8k"): é preço mesmo ao lado de vídeo/tela
    `\\b(?:sai|fica|por)\\s+(?<![\\d.,])\\d[\\d.,]*\\s?k\\b`,
    // sem gatilho de lista: valor com o período COLADO ("Só 97 por mês", "novecentos por mês"); com 3+ dígitos aceita até 2 palavras no meio
    // ("900 reais por mês"). 1 a 2 dígitos com substantivo no meio ("80 consultas por mês") é métrica, não preço.
    `${numeroLido()}\\s+${PERIODO_DE_PRECO}${DEPOIS_DA_PALAVRA}`,
    `${num3()}(?:\\s+\\S+){1,2}?\\s+${PERIODO_DE_PRECO}${DEPOIS_DA_PALAVRA}`,
    // "total" só com valor de 3+ dígitos logo depois ("Total: 900"); "3 no total" e "total de 12 erros" não são preço
    `${FORA_DA_PALAVRA}total${DEPOIS_DA_PALAVRA}(?:\\s+\\S+){0,3}?\\s+${num3()}`,
    // gatilho curto (fechado, gratuito, grátis, incluso/incluído): o valor tem de estar a até 3 palavras
    `${FORA_DA_PALAVRA}${GATILHO_CURTO}${DEPOIS_DA_PALAVRA}(?:\\s+\\S+){0,3}?\\s+${numeroLido()}`,
    // "grátis por 7 dias, depois 97": o que vem depois do período grátis é o preço (mesma frase, até 6 palavras até o "depois" e 3 até o valor)
    `${FORA_DA_PALAVRA}(?:gr[aá]tis|gratuit${W}|de\\s+gra[cç]a)${DEPOIS_DA_PALAVRA}(?:\\s+\\S+){0,6}?\\s+depois(?:\\s+\\S+){0,3}?\\s+${numeroLido()}`,
    // "por menos de/que ... 900" e "uns/umas 900" (3+ dígitos)
    `${FORA_DA_PALAVRA}por\\s+menos\\s+(?:de|que)(?:\\s+\\S+){0,3}?\\s+${num3()}`,
    `${FORA_DA_PALAVRA}(?:uns|umas)\\s+${num3()}\\s+(?:e|reais|pra|para|que|por|mais|fechado|fecha|no|na|o|a|com|sem)${DEPOIS_DA_PALAVRA}`,
    // faixa "entre 1.500 e 3.000" / "de 1.500 a 3.000" (valor de milhar ou 3+ dígitos nos dois lados; ano fora) e "Com 900 você tem"
    `${FORA_DA_PALAVRA}(?:entre|de)\\s+(?!(?:19|20)\\d\\d\\b)${num3()}\\s+(?:e|a|at[eé])\\s+(?!(?:19|20)\\d\\d\\b)${num3()}`,
    `${FORA_DA_PALAVRA}(?:com|por|s[oó])\\s+(?!(?:19|20)\\d\\d\\b)${num3()}\\s+voc[eê]\\s+(?:tem|leva|fecha|recebe|ganha|contrata)`,
    // "vale/por/só/apenas/somente/pacote/plano" + valor de 2+ dígitos, decimal ou por extenso ("Vale 99,90", "Por novecentos"); só o ano que vem
    // acompanhado de "inteiro/todo/em/de/até..." fica de fora ("por 2025 inteiro")
    `${FORA_DA_PALAVRA}(?:vale|por|s[oó]|apenas|somente|pacotes?|plano)\\s+(?!(?:19|20)\\d\\d(?![\\d.,])\\s+(?:inteiro|todo|em|de|at[eé]|a|e|na|no|para|anos?)\\b)(?:${NUMV}|${numeroExtenso()})`,
    // Nx ou N vezes ligado a parcelamento ("12x sem juros", "10 vezes no cartão"); "2x mais rápido" não é preço
    `(?<![\\d.,])\\d{1,2}\\s*(?:x|vezes)(?:\\s+\\S+){0,3}?\\s+(?:sem\\s+juros|no\\s+cart[aã]o|no\\s+boleto|parcelad\\w*|parcelas?)`,
    // gatilho + até 20 palavras (qualquer uma, inclusive número de tempo) + um número que não é tempo, frequência nem contável
    `${FORA_DA_PALAVRA}${GATILHO_DE_PRECO}${DEPOIS_DA_PALAVRA}(?:\\s+\\S+){0,20}?\\s+${numeroLido()}`,
    // número ANTES do gatilho, até 6 palavras: "900 é o investimento", "1.500 por mês é o que cobramos"
    `${numeroLido()}(?:\\s+\\S+){0,6}?\\s+${GATILHO_DE_PRECO}${DEPOIS_DA_PALAVRA}`,
    // "fica em"/"sai em" só com moeda, valor de 3+ dígitos, ou número com "por mês/mensais"
    `\\b(?:sai|fica)\\s+em\\s+(?:${SIMBOLO_DE_MOEDA}\\s*\\d|(?:\\d{3,}|\\d{1,3}(?:\\.\\d{3})+)(?![\\d.,]*\\s*(?:${TEMPO_PLURAL}|km|metros?|px|kb|mb|m\\b))|\\d[\\d.,]*(?=\\s+(?:por\\s+m[eê]s|mensais|ao\\s+m[eê]s)))`,
    // parcelamento: "2x de 450", "em 3 vezes de 300", "3x300" (1920x1080 fica de fora) e por extenso ("12x de noventa e sete")
    `(?<![\\d.,])\\d[\\d.,]*\\s*(?:x|vezes)\\s+(?:de\\s+)?\\d`,
    `\\b\\d{1,2}\\s*x\\s*(?:de\\s+)?\\d{2,}`,
    `\\b(?:\\d{1,2}|${EXT_COMPOSTO})\\s*(?:x|vezes)\\s+de\\s+${EXT_COMPOSTO}`,
    `\\b${inteiro(MIL_POR_EXTENSO)}${AUDIENCIA}`,
  ].join("|"),
  "i",
);

// ---- normalização ----
const INVISIVEL = /[\p{Cf}͏︀-️]/gu;
const PONTUACAO_E_SIMBOLO = /[\p{P}\p{S}]/gu;
// letras de outros alfabetos que se parecem com latinas (cirílico e grego), depois de NFKC e minúsculas
const PARECIDAS: Record<string, string> = {
  "а": "a", "в": "b", "с": "c", "ԁ": "d", "е": "e", "һ": "h", "і": "i", "ј": "j", "к": "k", "м": "m", "н": "h", "о": "o", "р": "p", "ԛ": "q",
  "ѕ": "s", "т": "t", "у": "y", "х": "x", "ѵ": "v", "ԝ": "w", "ӏ": "l", "ҫ": "ç",
  "α": "a", "β": "b", "ε": "e", "ι": "i", "κ": "k", "ν": "v", "ο": "o", "ρ": "p", "τ": "t", "υ": "u", "χ": "x", "γ": "y", "η": "n", "μ": "u", "ω": "w",
};
const PARECIDAS_RE = new RegExp(`[${Object.keys(PARECIDAS).join("")}]`, "g");
// início de cada bloco Unicode de 10 dígitos (arábico-índico, persa, devanágari, bengali, tailandês...)
const BLOCOS_DE_DIGITOS = [0x0660, 0x06f0, 0x07c0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0e50, 0x0ed0, 0x0f20, 0x1040, 0x17e0, 0x1810];
function digitoAscii(c: string): string {
  const cod = c.codePointAt(0) ?? 0;
  const bloco = BLOCOS_DE_DIGITOS.find((b) => cod >= b && cod < b + 10);
  return bloco === undefined ? c : String(cod - bloco);
}
// Letras soltas ou pedaços curtos que, juntos, formam um gatilho ("o v a l o r é 900", "pre ço 900", "c\nu\ns\nt\na 900"). O artigo "o"
// gruda no começo da corrida, por isso também se tenta sem a primeira, sem a última e sem as duas.
const FRAGMENTO_DE_GATILHO = /cust|cobr|pag|invest|or[cç]|pre[cç]|valor|taxa|honor|vista|pix|boleto|ticket|assin|juros|plano|desembols|fee|mensal|parcel|entrada|reais|d[oó]lar|euro|libra|centavo/;
const CORRIDA_CURTA = /(?<![\p{L}])\p{L}{1,3}(?:\s+\p{L}{1,3})+(?![\p{L}])/gu;
function variantesDeFragmentos(t: string): string[] {
  const corridas = t.match(CORRIDA_CURTA)?.filter((c) => FRAGMENTO_DE_GATILHO.test(c.replace(/\s+/g, ""))) ?? [];
  if (corridas.length === 0) return [];
  const modos: ((tk: string[]) => string)[] = [
    (tk) => tk.join(""),
    (tk) => `${tk[0]} ${tk.slice(1).join("")}`,
    (tk) => `${tk.slice(0, -1).join("")} ${tk[tk.length - 1]}`,
    (tk) => (tk.length > 2 ? `${tk[0]} ${tk.slice(1, -1).join("")} ${tk[tk.length - 1]}` : tk.join(" ")),
  ];
  return modos.map((m) => t.replace(CORRIDA_CURTA, (c) => (FRAGMENTO_DE_GATILHO.test(c.replace(/\s+/g, "")) ? m(c.split(/\s+/)) : c)));
}
export function preparar(texto: string, invisivelVira: string): string {
  return String(texto).normalize("NFKC").toLowerCase().replace(INVISIVEL, invisivelVira)
    .replace(PARECIDAS_RE, (c) => PARECIDAS[c] ?? c).replace(/\p{Nd}/gu, digitoAscii);
}
export function juntarPontuacao(t: string): string {
  return t.replace(/(?<![\p{L}\p{N}])(?:\p{L}[ .\-_·]){2,}\p{L}(?![\p{L}\p{N}])/gu, (m) => m.replace(/[ .\-_·]/g, ""))
    .replace(/(?<=\p{L})[.\-_·](?=\p{L})/gu, "");
}
// "sem custo nenhum" e "custa caro/clientes/tempo" falam de custo sem dizer valor: não são gatilho
const CUSTO_SEM_VALOR = /\bsem cust\w*|\bcusta(?:m)?\s+(?:caro|tempo|dinheiro|clientes|vendas|visitas|visitantes)\b/g;
const PALAVRAS_DE_NUMERO = new Set("um uma dois duas tres três quatro cinco seis sete oito nove dez onze doze treze quatorze catorze quinze dezesseis dezessete dezoito dezenove vinte trinta quarenta cinquenta sessenta setenta oitenta noventa cem cento duzentos duzentas trezentos trezentas quatrocentos quatrocentas quinhentos quinhentas seiscentos seiscentas setecentos setecentas oitocentos oitocentas novecentos novecentas mil".split(" "));
const TEM_DIGITO = /\d/;
/** Tira o gatilho "sem custo"/"custa caro" SÓ quando não vem número nas próximas 9 palavras: "Sem custos extras: 1.900" continua preço. */
function semCustoSemValor(t: string): string {
  return t.replace(CUSTO_SEM_VALOR, (m, off: number) => {
    const adiante = t.slice(off + m.length, off + m.length + 120).split(" ", 9);
    return adiante.some((w) => PALAVRAS_DE_NUMERO.has(w) || TEM_DIGITO.test(w)) ? m : " ";
  });
}
function acabar(t: string): string {
  return semCustoSemValor(t
    .replace(/(\d)\s*\/\s*(?=(?:h|horas?|dias?|semanas?|m[eê]s|meses|anos?)(?![\p{L}]))/gu, "$1 por ")
    .replace(/(?<=\d)\.(?=\d)/g, "\u0001")
    .replace(/(?<=\d),(?=\d)/g, "\u0002")
    .replace(PONTUACAO_E_SIMBOLO, (c) => ("$€£%".includes(c) ? c : " "))
    .replace(/\u0001/g, ".")
    .replace(/\u0002/g, ",")
    .replace(/(?<!\p{L})(\p{L}{3,})(?=\d)/gu, "$1 ")
    .replace(/(\d)(?=\p{L}{2,})/gu, "$1 ")
    .replace(/\s+/g, " ")).replace(/\s+/g, " ");
}

// O texto do site do lead entra aqui: pedaços de até 4 mil caracteres (cortados em espaço, com sobra de 600) mantêm o custo linear.
// Num pedaço que não é o último só valem os casamentos que terminam 200+ caracteres antes do fim: o resto é decidido no pedaço
// seguinte, que o enxerga inteiro (senão "custa 1" cortado antes de "mês" virava preço).
const PEDACO = 4000;
const SOBRA = 600;
const MARGEM = 200;
const REGUA_G = new RegExp(REGUA.source, "gi");
function pedacoCitaPreco(t: string, ultimo: boolean): boolean {
  if (ultimo) return REGUA.test(t);
  REGUA_G.lastIndex = 0;
  for (let m = REGUA_G.exec(t); m; m = REGUA_G.exec(t)) {
    if (m.index + m[0].length <= t.length - MARGEM) return true;
    if (m[0].length === 0) REGUA_G.lastIndex += 1;
  }
  return false;
}
function citaEmPedacos(t: string): boolean {
  if (t.length <= PEDACO) return REGUA.test(t);
  let ini = 0;
  while (ini < t.length) {
    let fim = Math.min(ini + PEDACO, t.length);
    if (fim < t.length) { const e = t.lastIndexOf(" ", fim); if (e > ini + SOBRA) fim = e; }
    if (pedacoCitaPreco(t.slice(ini, fim), fim >= t.length)) return true;
    if (fim >= t.length) return false;
    const prox = Math.max(fim - SOBRA, ini + 1);
    const e2 = t.indexOf(" ", prox);
    ini = e2 >= 0 && e2 < fim ? e2 + 1 : prox;
  }
  return false;
}

/** O texto cita preço? Única porta da régua (ver o comentário acima). Sempre recebe o texto CRU: nada pode apagar número antes. */
// SÓ a frase exata de medição de `analise-site.ts`: número pequeno (1 a 2 dígitos), sem moeda nem unidade, e o parêntese
// fecha logo depois. `[^)]*` apagava o parêntese inteiro e deixava preço dentro dele passar (P1 do Codex, 24/11).
// Só os valores que o medidor usa (3 e 10): "(contamos como problema a partir de 99)" segue sendo preço.
const MEDICAO_DO_DIAGNOSTICO = /\s*\(contamos como problema a partir de (?:3|10)\)/g;

/**
 * O texto sem a régua de medição do diagnóstico ("(contamos como problema a partir de 3)"), que `citaPreco` leria como
 * "a partir de 9". Usada pela revisora e pelas travas da Prancheta antes de conferir preço; o resto do texto é conferido.
 */
export function semMedicaoDoDiagnostico(texto: string): string {
  return texto.replace(MEDICAO_DO_DIAGNOSTICO, "");
}

export function citaPreco(texto: string): boolean {
  for (const vira of ["", " "]) {
    const base = preparar(texto, vira);
    if (citaEmPedacos(acabar(base))) return true;
    if (vira === "") {
      if (citaEmPedacos(acabar(juntarPontuacao(base)))) return true;
      for (const v of variantesDeFragmentos(base)) if (citaEmPedacos(acabar(v))) return true;
    }
  }
  return false;
}

const limpo = (s: string) => !temDadoPessoal(s) && !citaPreco(s);

function candidatosDasNecessidades(necessidades: Necessidade[]): Candidato[] {
  return necessidades
    .filter((n) => n.fonte.trim() && [n.titulo, n.evidencia, n.fonte].every(limpo))
    .map((n) => ({
      tipo: OFERTA_DA_NECESSIDADE[n.tipo],
      peso: n.gravidade,
      daNecessidade: true,
      titulo: n.titulo,
      evidencia: n.evidencia,
      fonte: n.fonte,
      citaApp: n.tipo === "plataforma" && CITA_APLICATIVO.test(n.evidencia),
    }));
}

function candidatosDaAnalise(analise: AnaliseDoSite | null): { candidatos: Candidato[]; problemas: AnaliseDoNegocio["problemas"] } {
  const candidatos: Candidato[] = [];
  const problemas: AnaliseDoNegocio["problemas"] = [];
  for (const eixo of analise?.eixos ?? []) {
    for (const i of eixo.itens) {
      if (!i.fonte.trim() || ![i.titulo, i.fato, i.fonte].every(limpo)) continue;
      problemas.push({ titulo: i.titulo, evidencia: i.fato, fonte: i.fonte });
      if (i.gravidade === "media") continue;
      candidatos.push({ tipo: "site", peso: PESO_DO_ACHADO[i.gravidade], daNecessidade: false, titulo: i.titulo, evidencia: i.fato, fonte: i.fonte, citaApp: false });
    }
  }
  return { candidatos, problemas };
}

function melhor(lista: Candidato[]): Candidato | null {
  let topo: Candidato | null = null;
  for (const c of lista) {
    if (!topo || c.peso > topo.peso || (c.peso === topo.peso && c.daNecessidade && !topo.daNecessidade)) topo = c;
  }
  return topo;
}

export function analisarNegocio(e: { segmento: string; necessidades: Necessidade[]; analise: AnaliseDoSite | null }): AnaliseDoNegocio {
  const dasNecessidades = candidatosDasNecessidades(e.necessidades);
  const { candidatos: daAnalise, problemas: problemasDaAnalise } = candidatosDaAnalise(e.analise);
  const todos = [...dasNecessidades, ...daAnalise];

  const problemas = [
    ...dasNecessidades.map((c) => ({ titulo: c.titulo, evidencia: c.evidencia, fonte: c.fonte })),
    ...problemasDaAnalise,
  ];

  const oportunidades: AnaliseDoNegocio["oportunidades"] = [];
  for (const tipo of ["site", "plataforma", "automacao", "agente"] as const) {
    const topo = melhor(todos.filter((c) => c.tipo === tipo));
    if (topo) oportunidades.push({ tipo, porque: topo.titulo });
  }
  const comApp = dasNecessidades.find((c) => c.citaApp);
  if (comApp) oportunidades.push({ tipo: "aplicativo", porque: comApp.titulo });

  const ordem: TipoDeOportunidade[] = ["site", "plataforma", "aplicativo", "automacao", "agente"];
  oportunidades.sort((a, b) => {
    const pa = melhor(todos.filter((c) => c.tipo === a.tipo))?.peso ?? 0;
    const pb = melhor(todos.filter((c) => c.tipo === b.tipo))?.peso ?? 0;
    return pb - pa || ordem.indexOf(a.tipo) - ordem.indexOf(b.tipo);
  });

  const escolhido = melhor(todos);
  const oferta = escolhido ? { tipo: escolhido.tipo, nome: NOME_DA_OFERTA[escolhido.tipo], porque: escolhido.titulo } : null;
  return { problemas, oportunidades, oferta };
}
