/**
 * P0 (dono, 27/11: "não segue o caminho da Prancheta"): o pacote automático feito 100% por IA (o orquestrador desta
 * pasta) está DESLIGADO. Proposta, demonstração e site proposto só nascem pelo caminho da Prancheta (agente
 * `nexyo-prancheta`, `agentes/producao-sites.md`). O código de `lib/pacotes` fica, morto nas entradas:
 *   - Descobrir → qualificar não chama mais `dispararPacote` (app/crm/descobrir/actions.ts);
 *   - o "refazer" do quadro recusa a peça (app/crm/pacotes/actions.ts); a mensagem da Helena segue refazível;
 *   - o ciclo do piloto não abre pacote (`pacoteDesligado`, lib/piloto/ciclo.servidor.ts).
 * No banco, o gatilho `hub_pacotes_ia_desligado` (do coordenador) segura qualquer insert que escape.
 */
export const MOTIVO_DO_PACOTE_DESLIGADO = "o pacote automático por IA está desligado: proposta, demonstração e site só pela Prancheta";

export class PacoteAutomaticoDesligado extends Error {
  constructor() { super(MOTIVO_DO_PACOTE_DESLIGADO); }
}
