// O perfil do Instagram do lead sem site, lido UMA vez pelo daemon do Mac (ScrapeCreators, 1 crédito; coordenação, 25/11) e
// guardado por lead (`hub_lead_perfil_instagram`). Daqui só saem FRASES (com a fonte), nunca a resposta bruta: ela é dado de
// terceiro e não é gravada. O filtro é por código e conservador; quem julga "dita pelo lead sobre si" é a lente de fidelidade.
// Fica no bundle do Worker (a rota confere o que o daemon manda): só imports relativos, sem IA.
import { MARCA_REMOVIDO, fraseDoPerfilCitavel, unidadesCitaveisDaBio } from "./validar-direcao-sem-site.rota";

/** De onde veio a frase: a bio do snippet da busca (`bio`), a bio inteira do perfil (`bio_inteira`) ou a legenda de um post. */
export type FonteDaFrase = "bio" | "bio_inteira" | "legenda";
export type FraseDoPerfil = { texto: string; fonte: FonteDaFrase; post?: string };

/** Teto de frases guardadas por lead (bio inteira + legendas), para o pedido à IA e o banco ficarem pequenos. */
export const FRASES_DO_PERFIL_MAX = 40;
const POSTS_MAX = 12;
const POST_ID = /^[A-Za-z0-9_-]{1,40}$/;

const ehObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const semArroba = (h: string) => h.trim().replace(/^@/, "").toLowerCase();

/** Ficha técnica: "CARGO: nome", "Direção (Externa): nome", "Cliente: X". Qualquer linha com rótulo curto e dois-pontos. */
const FICHA = /^[^:\n]{1,48}:\s*\S/u;
/** Crédito e chamada de link: não é o lead falando do trabalho, é rodapé de post. */
const RODAPE = /^(?:cr[ée]ditos?|credits?|ph)\b|\b(?:foto por|fotos por)\b|link (?:na|da) bio|link in bio|clique no link|acesse o link|saiba mais no link|toque no link/iu;
/**
 * Linha de crédito sem dois-pontos ("Direção Fulano", "Produção Estúdio X"): começa com uma função de equipe que não abre
 * frase ("Produção de eventos é…" fica). Revisão da Sonnet do c5b5d43e (M3).
 */
const CREDITO_SEM_ROTULO = /^(?:dire[çc][ãa]o|edi[çc][ãa]o|produ[çc][ãa]o|fotografia|foto|roteiro|figurino|styling|make|maquiagem|beleza|c[âa]mera|som|trilha|cliente|ag[êe]ncia|realiza[çc][ãa]o|elenco|modelos?|loca[çc][ãa]o|arte|still|assist[êe]ncia|colora[çc][ãa]o|montagem|motion)(?!\s+(?:de|do|da|dos|das|é|e|foi|que|com|para)\b)\s+\S/iu;
/** Frase de legenda só vale com pontuação final: nome solto de crédito ("📸 Maria Souza") não tem. */
const TERMINA_FRASE = /[.!?…]["'”’»)]*$/u;
const HASHTAG_NO_FIM = /(?:\s*#[\p{L}\p{N}_]+)+\s*$/u;

/**
 * As frases citáveis de UMA legenda. Linha de ficha técnica, de crédito ou de chamada de link sai inteira; hashtag no fim da
 * linha sai e a frase fica; hashtag ou @ no meio viram pedaço removido (¦) e a frase cai na regra c3 (`unidadesCitaveisDaBio`:
 * frase inteira, sem número, @, URL ou corte). Por fim, sai frase em caixa alta, frase com dois-pontos, frase sem pontuação
 * final e linha de crédito sem rótulo.
 */
export function frasesDaLegenda(legenda: string): string[] {
  if (typeof legenda !== "string" || !legenda.trim()) return [];
  const linhas = legenda.normalize("NFKC").split(/[\r\n\u2028\u2029]+/).map((l) => l.trim()).filter(Boolean);
  const boas = linhas
    .filter((l) => !FICHA.test(l) && !RODAPE.test(l) && !CREDITO_SEM_ROTULO.test(l.replace(/^[^\p{L}]+/u, "")) && !/^[#@]/.test(l))
    .map((l) => l.replace(HASHTAG_NO_FIM, "").replace(/#[\p{L}\p{N}_]+/gu, ` ${MARCA_REMOVIDO} `).trim())
    .filter(Boolean);
  return boas.flatMap((l) => unidadesCitaveisDaBio(l)).filter((f) => fraseDoPerfilCitavel(f) && TERMINA_FRASE.test(f));
}

/**
 * As frases do perfil a partir da resposta do ScrapeCreators (`/v1/instagram/profile`): a bio inteira (`bio_inteira`) e as
 * legendas dos posts do PRÓPRIO lead (dono do post = o @ do lead; post de outra conta não entra), cada uma com o post. Sem
 * repetir (a primeira fonte vence), até `FRASES_DO_PERFIL_MAX`. Perfil privado ou resposta fora do formato: nada.
 */
export function frasesDoPerfil(resposta: unknown, handle: string): FraseDoPerfil[] {
  if (!ehObj(resposta) || resposta.success === false || !ehObj(resposta.data) || !ehObj(resposta.data.user)) return [];
  const u = resposta.data.user;
  if (u.is_private === true) return [];
  const dono = semArroba(handle);
  const saida: FraseDoPerfil[] = [];
  const vistas = new Set<string>();
  const por = (f: FraseDoPerfil) => {
    const k = f.texto.toLowerCase().replace(/[\s.!?;:,…]+$/u, "");
    if (vistas.has(k) || saida.length >= FRASES_DO_PERFIL_MAX) return;
    vistas.add(k);
    saida.push(f);
  };
  if (typeof u.biography === "string") for (const t of unidadesCitaveisDaBio(u.biography).filter(fraseDoPerfilCitavel)) por({ texto: t, fonte: "bio_inteira" });
  const midia = ehObj(u.edge_owner_to_timeline_media) && Array.isArray(u.edge_owner_to_timeline_media.edges) ? u.edge_owner_to_timeline_media.edges : [];
  for (const e of midia.slice(0, POSTS_MAX)) {
    const n = ehObj(e) && ehObj(e.node) ? e.node : null;
    if (!n || typeof n.shortcode !== "string" || !POST_ID.test(n.shortcode)) continue;
    const donoDoPost = ehObj(n.owner) && typeof n.owner.username === "string" ? semArroba(n.owner.username) : "";
    if (donoDoPost !== dono) continue;
    const cap = ehObj(n.edge_media_to_caption) && Array.isArray(n.edge_media_to_caption.edges) ? n.edge_media_to_caption.edges[0] : null;
    const texto = ehObj(cap) && ehObj(cap.node) && typeof cap.node.text === "string" ? cap.node.text : "";
    for (const t of frasesDaLegenda(texto)) por({ texto: t, fonte: "legenda", post: n.shortcode });
  }
  return saida;
}

/**
 * A rota confere o que o daemon manda antes de gravar: lista de até `FRASES_DO_PERFIL_MAX`, fonte `bio_inteira` (sem post) ou
 * `legenda` (com o post no formato do shortcode), e cada texto é UMA frase citável inteira por si só (a mesma regra c3, que já
 * tira número, @, URL e e-mail). `bio` não vem do daemon: é a do snippet, que o Hub já tem.
 */
export function validarFrasesDoPerfil(x: unknown): { ok: true; frases: FraseDoPerfil[] } | { ok: false; motivo: string } {
  if (!Array.isArray(x) || x.length > FRASES_DO_PERFIL_MAX) return { ok: false, motivo: `frases deve ser uma lista de até ${FRASES_DO_PERFIL_MAX}` };
  const frases: FraseDoPerfil[] = [];
  for (const [i, f] of x.entries()) {
    if (!ehObj(f) || typeof f.texto !== "string") return { ok: false, motivo: `frases[${i}] fora do formato` };
    if (f.fonte === "bio_inteira") {
      if (f.post !== undefined) return { ok: false, motivo: `frases[${i}] da bio inteira não tem post` };
    } else if (f.fonte === "legenda") {
      if (typeof f.post !== "string" || !POST_ID.test(f.post)) return { ok: false, motivo: `frases[${i}] da legenda sem o post` };
    } else return { ok: false, motivo: `frases[${i}] com fonte fora da lista` };
    if (!fraseDoPerfilCitavel(f.texto)) return { ok: false, motivo: `frases[${i}] não é uma frase citável inteira` };
    frases.push(f.fonte === "legenda" ? { texto: f.texto, fonte: "legenda", post: f.post as string } : { texto: f.texto, fonte: "bio_inteira" });
  }
  return { ok: true, frases };
}
