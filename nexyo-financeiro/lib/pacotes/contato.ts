/**
 * Detector de telefone e e-mail no conteúdo que vai para página pública (demo e site proposto).
 *
 * Por que existe: a página `/p/<token>/…` é aberta por quem tiver o link, e o texto dela sai de campo livre do lead
 * (bio, comentário lido, evidência). Telefone ou e-mail de terceiro ali é dado pessoal publicado pela Nexyo.
 *
 * Duas réguas, porque o que é telefone num texto não é telefone numa URL:
 *   - texto corrido: sequência com cara de telefone brasileiro (com ou sem DDD e +55, em qualquer agrupamento). Na
 *     dúvida reprova: omitir uma frase com um intervalo de anos custa menos que publicar o número de alguém;
 *   - URL http(s): o caminho NÃO passa pela régua de dígitos (identificador do OpenStreetMap tem 11 dígitos e é a
 *     fonte mais comum daqui); o que reprova é o destino ser um canal de contato (wa.me, api.whatsapp, `phone=`).
 * `tel:` e `mailto:` reprovam sempre.
 */

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+/i;
const ESQUEMA_DE_CONTATO = /\b(tel|mailto|sms|whatsapp):/i;
const TELEFONE = /(?<!\d)(?:\+?55[\s.-]?)?\(?\d{2}\)?[\s.-]?(?:9[\s.-]?)?\d{4}[\s.-]?\d{4}(?!\d)/;
/** Sem DDD ("99999-8888", "3333-4444", "9 9999-8888"): o separador é obrigatório, para contagem e ano não virarem telefone. */
const TELEFONE_SEM_DDD = /(?<!\d)(?:9[\s.-]?)?\d{4}[\s.-]\d{4}(?!\d)/;
/** Agrupado em pares ("(47) 3333 44 55", "47 99999 88 88"): qualquer agrupamento que some de 10 a 13 dígitos. */
const DIGITOS_AGRUPADOS = /(?<!\d)\(?\d{2}\)?[\s.-]?\d{2,5}(?:[\s.-]?\d{2,5}){1,4}(?!\d)/g;
const URL_HTTP = /https?:\/\/[^\s"'<>“”]+/gi;
const URL_DE_CONTATO = /^https?:\/\/(?:[a-z0-9-]+\.)*(?:wa\.me|whatsapp\.com|wa\.link|t\.me)(?:[/:?#]|$)|[?&](?:phone|telefone|tel|email|e-mail)=/i;

/**
 * Endereço na peça ou no material: http, www, "://", domínio (".com", ".br"...), @handle, "arroba" e "ponto com". "RH/DP"
 * e "OAB/PR" não são endereço (a barra entre siglas fica). É a régua das peças (`escrito.ts`) e da bio (`material.ts`).
 */
export const ENDERECO = /https?:|www\.|:\/\/|\p{L}\.\p{L}{2,}|[\p{L}\p{N}-]\.(?:com|net|org|br|me|io|ly|bio|link|app|site|online|store|shop|info|co|ee|to|cc|page|dev|ai)(?![\p{L}])|@\s*[\p{L}\p{N}]|(?<![\p{L}])(?:arroba|ponto com|dot com)(?![\p{L}])/iu;

/**
 * SÓ a frase exata do medidor (`lib/fluxo/analise-site.ts`, regra "https"): "começa com http:// e não com https://".
 * Esquema sem domínio não é endereço, mas casa `ENDERECO` (25/11, pacote 7f42762d reprovado como contato). O resto do
 * texto segue conferido: URL com domínio, @ e e-mail na mesma frase continuam reprovando.
 */
const ESQUEMA_DO_MEDIDOR = /come[çc]a com http:\/\/ e n[ãa]o com https:\/\/(?![\p{L}\p{N}._~%-])/giu;
export function semEsquemaDoMedidor(texto: string): string {
  return texto.replace(ESQUEMA_DO_MEDIDOR, "começa com http e não com https");
}

export function temContato(texto: string): boolean {
  if (!texto) return false;
  if (EMAIL.test(texto) || ESQUEMA_DE_CONTATO.test(texto)) return true;
  for (const url of texto.match(URL_HTTP) ?? []) if (URL_DE_CONTATO.test(url)) return true;
  // intervalo de anos ("Temporada 2025-2026", "1998–2024") não é telefone
  const corrido = texto.replace(URL_HTTP, " ").replace(/(?<!\d)(?:19|20)\d{2} ?[-–/] ?(?:19|20)\d{2}(?!\d)/g, " ");
  if (TELEFONE.test(corrido) || TELEFONE_SEM_DDD.test(corrido)) return true;
  for (const grupo of corrido.match(DIGITOS_AGRUPADOS) ?? []) {
    const digitos = grupo.replace(/\D/g, "").length;
    if (digitos >= 10 && digitos <= 13) return true;
  }
  return false;
}

export class ContatoNoConteudo extends Error {
  readonly onde: string;
  constructor(onde: string) {
    // a mensagem vai para `hub_pacotes.erros`: diz ONDE está, nunca repete o telefone ou o e-mail achado
    super(`há telefone ou e-mail em ${onde}`);
    this.name = "ContatoNoConteudo";
    this.onde = onde;
  }
}

/** A última cerca: percorre todo texto do valor (objeto, lista, texto) e lança no primeiro que tiver contato. */
export function exigirSemContato(valor: unknown, onde: string): void {
  if (typeof valor === "string") {
    if (temContato(valor)) throw new ContatoNoConteudo(onde);
    return;
  }
  if (Array.isArray(valor)) {
    valor.forEach((v, i) => exigirSemContato(v, `${onde}[${i}]`));
    return;
  }
  if (typeof valor === "object" && valor !== null) {
    for (const [k, v] of Object.entries(valor)) exigirSemContato(v, `${onde}.${k}`);
  }
}

/** O texto, ou `null` quando ele carrega contato (ou está vazio): quem monta a página omite a peça em vez de publicá-la. */
export function semContato(v: unknown): string | null {
  const t = typeof v === "string" ? v.trim() : "";
  return t && !temContato(t) ? t : null;
}

/** Para o log do daemon: contato (telefone, e-mail) ou endereço (@handle, URL) no texto. O que casar não vai ao log por extenso. */
export function naoLogavel(texto: string): boolean {
  const n = texto.normalize("NFKC");
  return temContato(n) || ENDERECO.test(n);
}
