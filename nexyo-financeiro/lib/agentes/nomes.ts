import { NOME_DO_AGENTE, PAPEL_DO_AGENTE } from "@/lib/hub/agente-do-hub";

/** Fora de catalogo.ts de propósito: quem importa daqui (a view, no cliente) não arrasta o catálogo gerado para o bundle. */
const NOMES: Record<string, string> = {
  prospector: "Prospector", qualificador: "Qualificador", redator: "Redator", atendente: "Atendente", "producao-sites": "Prancheta", geral: "Geral", [PAPEL_DO_AGENTE]: NOME_DO_AGENTE,
};
export const nomeDoPapel = (id: string) => NOMES[id] ?? id;
