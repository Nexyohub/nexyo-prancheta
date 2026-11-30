import { ehObjeto } from "./tipos";
import type { DirecaoSemSite } from "./validar-direcao-sem-site.rota";
import { montarPaginaDeLinks, resumoDaPaginaDeLinks, type PaginaDeLinks } from "./links-bio";
import {
  fatosDoLead, montarPresenca, resumoDaPresenca, type ContatosDosFatos, type LeadDosFatos, type Presenca,
} from "./presenca";

/**
 * A ligação do pacote para lead SEM SITE: no lugar da demonstração e do site proposto, as peças "Diagnóstico da presença"
 * (`/p/<token>/presenca`) e "Página de links proposta" (`/p/<token>/links`). Este módulo é puro: monta as peças e o que o
 * orquestrador grava; quem o chama (orquestrador, depois do rebase da F2) está descrito em LIGACAO.md.
 *
 * Guarda: as duas peças moram JUNTAS na coluna `demo` do pacote (jsonb, sem migração), com `tipo: "pecas_sem_site"`, e as
 * etapas `demo` e `site` ficam `aguardando` (nada de demonstração nem de site). `lerPacotePublico` separa essa linha de uma
 * demonstração de verdade, e a página `/demo` nunca a recebe.
 */

/**
 * `direcao` (opcional): o design próprio do lead (Prancheta, no daemon), conferido de novo por `lerDirecaoSemSite` antes de
 * as páginas aplicarem. Sem ela, ou inválida, as páginas saem no visual de hoje. O conteúdo observado (`presenca`, `links`)
 * nunca depende dela.
 */
export type PecasSemSite = { versao: 1; tipo: "pecas_sem_site"; presenca: Presenca; links: PaginaDeLinks; direcao?: DirecaoSemSite };

export const MOTIVO_SEM_SITE = "o lead não tem site: o pacote leva o diagnóstico da presença e a página de links proposta";

export const ehPecasSemSite = (x: unknown): x is PecasSemSite =>
  ehObjeto(x) && x.tipo === "pecas_sem_site" && ehObjeto(x.presenca) && ehObjeto(x.links);

/** O lead sem site próprio cadastrado (`site_url` vazio) e com Instagram válido: o caso das peças novas. */
export function leadSemSite(lead: Pick<LeadDosFatos, "site_url" | "instagram">): boolean {
  return (lead.site_url ?? "").trim() === "" && fatosDoLead({ nome: "x", segmento: "", bio: null, ...lead }, { seguidores: null, telefone: null, email: null }) !== null;
}

/** As duas peças. `null` = o lead tem site ou não tem Instagram válido (não é caso das peças). */
export function montarPecasSemSite(lead: LeadDosFatos, contatos: ContatosDosFatos): PecasSemSite | null {
  if ((lead.site_url ?? "").trim() !== "") return null;
  const fatos = fatosDoLead(lead, contatos);
  if (!fatos) return null;
  return { versao: 1, tipo: "pecas_sem_site", presenca: montarPresenca(fatos), links: montarPaginaDeLinks(fatos) };
}

/**
 * O resultado que o gerador da etapa `demo` devolve para lead sem site: `aguardando` (sem demonstração) levando as peças,
 * que o orquestrador grava na coluna `demo`. Lead com site ou sem Instagram: `null` (o gerador segue o caminho de sempre).
 */
export function resultadoSemSite(lead: LeadDosFatos, contatos: ContatosDosFatos): { status: "aguardando"; motivo: string; demo: PecasSemSite } | null {
  const pecas = montarPecasSemSite(lead, contatos);
  return pecas ? { status: "aguardando", motivo: MOTIVO_SEM_SITE, demo: pecas } : null;
}

/** O resumo das duas peças que a revisora recebe junto da mensagem: texto fechado, igual para os mesmos fatos. */
export const resumoDasPecasSemSite = (p: PecasSemSite): string => `${resumoDaPresenca(p.presenca)} ${resumoDaPaginaDeLinks(p.links)}`;

/** A faixa de seguidores como a mensagem a cita (o único número permitido), ou `null`. */
export const faixaDaMensagem = (p: PecasSemSite): string | null => p.presenca.faixa?.rotulo ?? null;
