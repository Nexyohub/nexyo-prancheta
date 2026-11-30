import { semContato } from "./contato";

/**
 * O nome do lead como ele aparece PARA o lead (hero do site, demo, cumprimento do rascunho).
 *
 * O `nome` gravado vem muitas vezes do título da página ("Marmoraria X | Bancadas em Joinville"). Esta é a régua da
 * prospecção (`ferramentas/prospeccao/prospeccao/abordagem.py#_classifica`), portada no que o pacote usa, por causa
 * dos erros já pagos: "Olá, Bella" (era uma construtora) e "equipe Arquiteto Tiago" (era uma pessoa).
 */

const SEPARADOR_DE_TITULO = /\s[-–|]\s/;

/** O nome sem o que vem depois de " - ", " – " ou " | ". Hífen colado ("Start-Geo") é parte do nome. */
export function nomeDeExibicao(nome: string): string {
  return nome.split(SEPARADOR_DE_TITULO)[0].trim() || nome.trim();
}

/** Segmentos em que o lead é sempre empresa. Espelha `_SEGMENTOS_EMPRESA` de `abordagem.py`. */
const SEGMENTOS_EMPRESA = new Set(["construtoras", "imoveis", "produtoras", "locais", "servicos", "comercio", "alimentacao", "industria"]);
const LIGACAO = new Set(["do", "da", "de", "dos", "das", "e", "em", "no", "na", "&"]);

/** Títulos de pessoa. Espelha `TITULOS` de `abordagem.py`: "Arquiteto Tiago Ferreira" é gente, não "equipe Arquiteto Tiago". */
const TITULOS = new Set([
  "dr.", "dra.", "dr", "dra", "prof.", "prof", "eng.", "arq.", "arquiteto", "arquiteta", "engenheiro", "engenheira", "advogado", "advogada",
  "doutor", "doutora", "professor", "professora", "psicologa", "psicóloga", "nutricionista",
]);

/**
 * Título em QUALQUER posição (menos a última) seguido de um nome: quem atende é uma pessoa ("Consultório Dr. Victor
 * Augusto"). Seguido de preposição é descrição de serviço ("Advogado de Família"), não gente.
 */
function temTituloDePessoa(toks: string[]): boolean {
  return toks.slice(0, -1).some((t, i) => TITULOS.has(t.toLowerCase()) && !LIGACAO.has(toks[i + 1].toLowerCase().replace(/^\.+|\.+$/g, "")));
}

/** Preposição de verdade, não sigla: em "EM Soluções", "EM" é o nome. */
function ehLigacao(t: string): boolean {
  return LIGACAO.has(t.toLowerCase().replace(/\.+$/, "")) && t !== t.toUpperCase();
}

/** As `n` primeiras palavras, estendendo enquanto o corte terminar em preposição ("Casa das" → "Casa das Tintas"). */
function corta(toks: string[], n: number): string {
  let corte = toks.slice(0, n);
  while (corte.length && ehLigacao(corte[corte.length - 1])) {
    corte = corte.length < toks.length ? toks.slice(0, corte.length + 1) : corte.slice(0, -1);
  }
  return (corte.length ? corte : toks.slice(0, n)).join(" ");
}

/**
 * O cumprimento do rascunho. Empresa (segmento da lista) é "equipe <nome curto>". Nos outros segmentos o lead pode
 * ser pessoa física, e distinguir pessoa de firma pelo nome é adivinhar: o cumprimento fica neutro, sem nome.
 * O título de pessoa vem ANTES do segmento, como na prospecção: em `servicos`, "Arquiteto Tiago" continua sendo gente.
 * A prospecção cumprimenta "Olá, Dr. Victor"; aqui fica neutro, porque escolher o nome depois do título já é adivinhar.
 */
export function cumprimentoDoRascunho(nome: string, segmento: string): string {
  const toks = nomeDeExibicao(nome).split(/\s+/).filter((t) => /[A-Za-zÀ-ÿ0-9]/.test(t));
  if (!toks.length || temTituloDePessoa(toks) || !SEGMENTOS_EMPRESA.has(segmento)) return "Olá!";
  const curto = semContato(corta(toks, 2));
  return curto ? `Olá, equipe ${curto}!` : "Olá!";
}
