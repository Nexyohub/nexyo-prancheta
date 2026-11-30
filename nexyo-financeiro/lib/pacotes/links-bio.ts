import { exigirSemContato } from "./contato";
import { nomeDeExibicao } from "./nome";
import { rotuloDoSegmento } from "./presenca";

/**
 * A peça "Página de links proposta" (`/p/<token>/links`): uma prévia, em modelo fechado, de como poderia ser a página de
 * links do perfil. Só nome do lead, @ do Instagram e segmento (se for da lista fechada). Botões com rótulos fixos.
 *
 * O ÚNICO link real é o perfil de Instagram do próprio lead. Os outros botões ficam inativos (sem href, `aria-disabled`)
 * e trazem o selo "na versão final": nunca apontam para um destino falso, e a prévia não publica telefone nem e-mail.
 */

export const SELO_DA_VERSAO_FINAL = "na versão final";

export const BOTOES_DA_PAGINA_DE_LINKS = [
  { id: "instagram", rotulo: "Ver no Instagram", real: true },
  { id: "contato", rotulo: "Fale conosco", real: false },
  { id: "servicos", rotulo: "Conheça os serviços", real: false },
] as const;

export type BotaoDaPagina = { id: string; rotulo: string; href: string | null; selo: typeof SELO_DA_VERSAO_FINAL | null };
export type PaginaDeLinks = { versao: 1; nome: string; handle: string; segmento: string | null; botoes: BotaoDaPagina[] };

const HANDLE = /^[A-Za-z0-9._]{1,30}$/;
export const enderecoDoInstagram = (handle: string): string => `https://www.instagram.com/${handle}/`;

export function montarPaginaDeLinks(f: { nome: string; handle: string; segmento: string | null }): PaginaDeLinks {
  const nome = nomeDeExibicao(f.nome);
  if (!nome) throw new Error("página de links: o lead não tem nome");
  if (!HANDLE.test(f.handle)) throw new Error("página de links: o lead não tem Instagram válido");
  const pagina: PaginaDeLinks = {
    versao: 1, nome, handle: f.handle, segmento: rotuloDoSegmento(f.segmento),
    botoes: BOTOES_DA_PAGINA_DE_LINKS.map((b) => ({
      id: b.id, rotulo: b.rotulo, href: b.real ? enderecoDoInstagram(f.handle) : null, selo: b.real ? null : SELO_DA_VERSAO_FINAL,
    })),
  };
  exigirSemContato(pagina, "página de links");
  return pagina;
}

/** Resumo determinístico para a revisora. */
export function resumoDaPaginaDeLinks(p: PaginaDeLinks): string {
  const botoes = p.botoes.map((b) => `${b.rotulo} (${b.href ? "link real: o perfil do próprio lead" : `inativo, ${SELO_DA_VERSAO_FINAL}`})`).join("; ");
  return `Página de links proposta de @${p.handle} (prévia em modelo fechado): botões ${botoes}. Nenhum destino falso, nenhum contato, nenhum texto livre.`;
}
