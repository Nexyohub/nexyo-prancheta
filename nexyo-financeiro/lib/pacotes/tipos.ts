import type { Necessidade } from "@/lib/descobrir/fila";
import type { Demo } from "./demo";
import type { SiteProposto } from "./site-proposto";

/**
 * Os tipos do pacote automático por lead. Espelham a migração 20261126_hub_pacotes.sql.
 * Sem import de servidor: a tela do quadro pode importar daqui.
 */

export const ETAPAS = ["relatorio", "proposta", "demo", "site"] as const;
export type Etapa = (typeof ETAPAS)[number];
/** `retido`: a peça existe e fica guardada para o dono mandar depois; nada automático a leva (dono, 25/11: só relatório). `refazendo` e `pulado`: o laço automático da Prancheta (20270125). `apos_resposta`: a Prancheta só escreve a peça depois que o lead responde (20270144). */
export type StatusDaEtapa = "pendente" | "gerando" | "pronto" | "falhou" | "aguardando" | "retido" | "refazendo" | "pulado" | "apos_resposta";
/** `em` é o relógio injetado no momento da gravação (ISO): a tela mostra há quanto tempo a peça está naquele estado. */
/** `tipo: "pecas_sem_site"`: a etapa `demo` guarda as peças do lead sem site (não é uma demonstração; `temDemo` não conta). */
export type EstadoDaEtapa = { status: StatusDaEtapa; tentativas: number; erro?: string; motivo?: string; em?: string; tipo?: "pecas_sem_site"; ciclo?: number; classe?: "sem_material" };
export type EtapasDoPacote = Record<Etapa, EstadoDaEtapa>;

/**
 * `aguardando_prancheta`: as peças estão prontas e o site espera a Prancheta (direção por IA e revisão em 4 lentes, no
 * daemon do Mac). `revisar_humano`: a Prancheta reprovou o site duas vezes; uma pessoa decide. Nenhum dos dois abre página
 * pública nem entra no piloto ou em "Pronto para abordar" (migração 20261231_hub_pacotes_prancheta.sql).
 */
export const STATUS_DO_PACOTE = ["gerando", "pronto", "falhou", "enviado", "aguardando_prancheta", "revisar_humano"] as const;
export type StatusDoPacote = (typeof STATUS_DO_PACOTE)[number];
export type PacoteId = string;

/** O que os geradores recebem do lead (`hub_pacote_lead`). Telefone e e-mail não estão aqui de propósito. */
export type LeadDoPacote = {
  id: string; nome: string; segmento: string; cidade: string | null; uf: string | null; bio: string | null;
  site_url: string | null; instagram: string | null; sinais: unknown; fontes: unknown; qualificado: boolean;
  /** `crm_leads.site_tipo`: só `'proprio'` faz do `site_url` uma fonte da página (`cadastroDoLead`). */
  site_tipo?: string | null;
};

/**
 * O texto do lead em cada canal, escrito pela Helena e aprovado pela revisora (decisão do dono, 25/11: nada sai de código).
 * Canal sem revisão aprovada da Helena fica nulo (a tela diz que não há texto para ele). A DM vale para Instagram e LinkedIn.
 */
export type RascunhosPorCanal = {
  whatsapp: string | null;
  email: { assunto: string; corpo: string } | null;
  instagram: string | null;
  linkedin: string | null;
};

export type Pacote = {
  id: PacoteId; org_id: string; lead_id: string; status: StatusDoPacote;
  relatorio_id: string | null; proposta_id: string | null; demo: Demo | null; site: SiteProposto | null;
  etapas: EtapasDoPacote; rascunho: string | null; token: string; erros: string[];
  /** Coluna antiga, não é mais escrita (25/11): o texto por canal vem das revisões da Helena (`hub_pacotes_revisoes`). */
  rascunhos?: RascunhosPorCanal | null;
  criado_em: string; atualizado_em: string; enviado_em: string | null; enviado_por: string | null;
};

/** A linha do quadro: o pacote sem o conteúdo das páginas, com o que a tela mostra do lead. */
export type PacoteDoQuadro = Omit<Pacote, "org_id" | "demo" | "site"> & {
  temDemo: boolean; temSite: boolean;
  /** A triagem que gerou o pacote foi desfeita: o lead não está mais qualificado, e o pacote não tem envio a registrar. */
  triagemDesfeita: boolean;
  lead: { nome: string; segmento: string; cidade: string | null; uf: string | null; perfil: string | null };
  necessidades: Necessidade["tipo"][];
};

export function ehObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function texto(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}
