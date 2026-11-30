import { SEGMENTO_LABEL } from "../crm/types";
import { temContato } from "./contato";
import { nomeDeExibicao } from "./nome";

/**
 * Os fatos do CADASTRO do lead pela régua (nome, nicho, cidade/UF, host do site próprio). É a fonte única desses fatos
 * para o orquestrador, o daemon, a rota da Prancheta e a leitura pública. Só imports relativos e sem IA: o Worker
 * também importa este arquivo.
 */

/** Caracteres invisíveis (zero-width, marcas de direção, hífen suave, BOM): saem antes de qualquer conferência. */
const INVISIVEIS = /[\u00AD\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;
/**
 * Emoji e símbolo pictográfico (com seletor de variação, modificador de pele, bandeira, keycap e ZWJ): no material real
 * vêm como marcador ("🛡️Direito do Trabalho", "Produção De Video 🎥"). Saem do texto antes da IA e da trava (1ª rodada
 * do piloto, 25/11: o emoji do nome ia ao título da proposta e ao herói e reprovava no alfabeto).
 */
export const PICTOGRAFICOS = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{1F1E6}-\u{1F1FF}\u20E3\uFE0E\uFE0F\u200D]+/gu;
/** O texto do cadastro normalizado: NFKC (fullwidth vira ASCII, NFD vira composto), sem invisível nem emoji, espaço único. */
export function textoDoCadastro(v: unknown): string {
  return typeof v === "string" ? v.normalize("NFKC").replace(PICTOGRAFICOS, " ").replace(INVISIVEIS, "").replace(/\s+/g, " ").trim() : "";
}

const DIGITO_POR_EXTENSO = new Set(["zero", "um", "uma", "dois", "duas", "tres", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze"]);
/**
 * Endereço pela ESTRUTURA, não por lista de TLDs (achado do Sonnet, 24/11: "fale-comigo.bio" passava): `.` ou `/` entre
 * letras ou dígitos, `@` antes de letra ou dígito, ou a palavra "dot". Cobre "bit.ly/abc", "fale-comigo.bio",
 * "fluxa dot com" e "(@fulano)". Roda depois de NFKC (o ponto e a barra de largura cheia já viraram ASCII); o ponto
 * ideográfico entra à parte.
 */
const URL_NO_TEXTO = /[\p{L}\p{N}][.\/\u3002][\p{L}\p{N}]|@\s*[\p{L}\p{N}]|(?<![\p{L}])dot(?![\p{L}])|:\/\//iu;
const EMAIL_POR_EXTENSO = /(?<![\p{L}])(?:arroba|ponto\s+com)(?![\p{L}])/iu;

/** Telefone por extenso ou misturado ("onze nove nove…", "9 nove 9…"): 8 ou mais dígitos seguidos, contando as palavras. */
function telefonePorExtenso(t: string): boolean {
  let seguidos = 0;
  for (const tok of t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/)) {
    if (!tok) continue;
    const n = /^\d+$/.test(tok) ? tok.length : DIGITO_POR_EXTENSO.has(tok) ? 1 : 0;
    seguidos = n ? seguidos + n : 0;
    if (seguidos >= 8) return true;
  }
  return false;
}

/** O rótulo fixo do nicho (`SEGMENTO_LABEL`): vai no lugar do nome que a régua do cadastro recusa. */
export const rotuloDoNicho = (segmento: string): string => SEGMENTO_LABEL[segmento] ?? "Proposta de site";

/**
 * O nome que a página mostra (herói, marca, faixa e demo): o nome de exibição do cadastro, se passar na régua do
 * cadastro (`fatoDoCadastro`); recusado, o rótulo fixo do nicho. Nunca o texto cru.
 */
export function nomeDaPagina(nome: unknown, segmento: string): string {
  return fatoDoCadastro(nomeDeExibicao(textoDoCadastro(nome))) ?? rotuloDoNicho(segmento);
}

/**
 * Só o host do domínio CADASTRADO (`site_url`), minúsculo e sem `www.`: nada de caminho, consulta nem porta. Fora do
 * formato de host (letras, dígitos, hífen e pontos, com ao menos um ponto), `null`. Achado do Sonnet (24/11): a fonte
 * levava o endereço inteiro, e o caminho é texto livre.
 */
export function hostDoCadastro(url: unknown): string | null {
  const t = textoDoCadastro(url);
  if (!t) return null;
  let host: string;
  try {
    host = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
  if (HOST_DE_TERCEIRO.test(host)) return null;
  return host.length <= 80 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(host) ? host : null;
}

/**
 * TRAVA ADICIONAL, não a decisão: "site próprio" é só `crm_leads.site_tipo = 'proprio'` (`cadastroDoLead`). Lista de
 * proibição nunca fecha (Doctoralia, `loja.wixsite.com`, iFood e `linkedin.com.br` escapavam, achado P2 de 24/11). Ela
 * fica porque em produção há `site_url` marcado `proprio` que é uma ficha de diretório (Serasa): esse não vira fonte.
 */
export const HOST_DE_TERCEIRO = /^(?:[a-z0-9-]+\.)*(linktr\.ee|beacons\.ai|bio\.link|linkin\.bio|lnk\.bio|taplink\.(?:cc|at|ws)|campsite\.bio|linkbio\.co|linkme\.bio|linkr\.bio|msha\.ke|allmylinks\.com|solo\.to|heylink\.me|linkfly\.to|instabio\.cc|wa\.me|wa\.link|whatsapp\.com|instagram\.com|facebook\.com|fb\.com|fb\.me|tiktok\.com|linkedin\.com|t\.me|youtube\.com|youtu\.be|x\.com|twitter\.com|kiwify\.com\.br|hotmart\.com|serasaexperian\.com\.br|cnpj\.biz|econodata\.com\.br|google\.com|goo\.gl|g\.page|business\.site)$/i;

/**
 * A régua dos dois espaços (achado do Sonnet, 24/11). `{nome}` e `{cidade}` são campos ESTRUTURADOS do cadastro: aqui só
 * se barra o que os tornaria inseguros na página, nunca o filtro de promessa (que recusava "Academia 360", "Clínica
 * Melhor Idade" e "Café Único"): contato (telefone ou e-mail, em dígitos ou por extenso), `<>{}`, URL e mais de 60
 * caracteres, conferidos DEPOIS de NFKC e da remoção de invisíveis. Recusado, o modelo que o pede é descartado.
 */
export function fatoDoCadastro(v: unknown): string | null {
  const t = textoDoCadastro(v);
  if (t.length < 2 || t.length > 60) return null;
  if (/[<>{}]/.test(t) || URL_NO_TEXTO.test(t) || EMAIL_POR_EXTENSO.test(t) || temContato(t) || telefonePorExtenso(t)) return null;
  return t;
}

/** O lugar do cadastro: "Cidade, UF" (UF só com 2 letras maiúsculas), só a cidade, ou `null` se a régua a recusar. */
export function localDoCadastro(cidade: unknown, uf: unknown): string | null {
  const c = fatoDoCadastro(cidade);
  const u = textoDoCadastro(uf);
  return c && /^[A-Z]{2}$/.test(u) ? `${c}, ${u}` : c;
}

/** Os fatos do cadastro já pela régua (`cadastroDoLead`): é a única forma em que o cadastro chega às peças públicas. */
export type CadastroDoLead = {
  nome: string | null; segmento: string; cidade: string | null; uf: string | null; site_url: string | null;
  /** `"proprio"` só quando há `site_url` (é o que deixa a função idempotente sobre a própria saída). */
  site_tipo: "proprio" | null;
};

/**
 * A FONTE ÚNICA dos fatos do cadastro (revisão Opus do fc9c4448: a leitura pública tomava o herói, o nicho e a 1ª fonte
 * do pacote gravado como se fossem cadastro). Orquestrador, daemon, rota da Prancheta e leitura pública passam a linha
 * do lead por aqui, e a função é idempotente:
 *   - `nome`: o nome de exibição pela régua (`fatoDoCadastro`); recusado ou vazio, `null` (a página usa o rótulo do nicho);
 *   - `segmento`: só um dos nichos de `SEGMENTO_LABEL`; outro valor vira "" (a régua padrão);
 *   - `cidade` e `uf`: só se houver cidade pela régua (UF sozinha não entra; UF fora de 2 maiúsculas, `null`);
 *   - `site_url`: só se `site_tipo` for `'proprio'` (o cadastro decide, sem lista de hosts), e então o host
 *     (`hostDoCadastro`, que ainda barra diretório como o Serasa); qualquer outro `site_tipo`, ou nenhum, `null`.
 */
export function cadastroDoLead(l: { nome?: unknown; segmento?: unknown; cidade?: unknown; uf?: unknown; site_url?: unknown; site_tipo?: unknown }): CadastroDoLead {
  const cidade = fatoDoCadastro(l.cidade);
  const site_url = textoDoCadastro(l.site_tipo) === "proprio" ? hostDoCadastro(l.site_url) : null;
  const uf = textoDoCadastro(l.uf);
  const segmento = textoDoCadastro(l.segmento);
  return {
    nome: fatoDoCadastro(nomeDeExibicao(textoDoCadastro(l.nome))),
    segmento: Object.hasOwn(SEGMENTO_LABEL, segmento) ? segmento : "",
    cidade,
    uf: cidade && /^[A-Z]{2}$/.test(uf) ? uf : null,
    site_url,
    site_tipo: site_url ? "proprio" : null,
  };
}
