// O "refazer" do quadro reabre a etapa CERTA. Três caminhos mandam o pacote para `revisar_humano`: a mensagem da Helena
// (`etapas.mensagem.status = falhou`), as páginas do lead sem site (`etapas.demo.tipo = pecas_sem_site`) e o site da Prancheta.
import type { Pacote, Etapa } from "./tipos";

export type CaminhoDoRefazer = "mensagem" | "sem_site" | "site";

type EtapasSoltas = Record<string, { status?: string; tipo?: string } | undefined>;
export function caminhoDoRefazer(p: Pick<Pacote, "status" | "etapas">): CaminhoDoRefazer {
  if (p.status !== "revisar_humano") return "site"; // peça que falhou ao gerar: o caminho normal de sempre
  const e = p.etapas as unknown as EtapasSoltas;
  if (e.mensagem?.status === "falhou") return "mensagem";
  if (e.demo?.tipo === "pecas_sem_site") return "sem_site";
  return "site";
}

/** A mensagem da Helena já foi reaberta por outra pessoa (ou o pacote saiu de `revisar_humano`): nada a refazer. */
export class PacoteMensagemJaReaberta extends Error {
  constructor() { super("A mensagem deste pacote já foi reaberta: a Helena escreve de novo na próxima rodada."); }
}

export type DepsDoRefazer = {
  lerPacote(orgId: string, pacoteId: string): Promise<Pacote | null>;
  /** `hub_pacote_sem_site_enfileirar`: novo pedido da direção, zera `gastas` e as reaberturas. `false` = não há o que enfileirar. */
  aguardarSemSite(orgId: string, pacoteId: string): Promise<boolean>;
  refazerEtapa(orgId: string, pacoteId: string, etapa: Etapa): Promise<Pacote | null>;
  /**
   * `hub_piloto_redatora_refazer` (20270115): o pacote volta a `pronto` sem a marca da parada, os rascunhos já respondidos
   * do lead saem e o lead volta à cadeia; a Helena escreve de novo na próxima rodada. `false` = não estava parado nela.
   */
  refazerMensagem(orgId: string, pacoteId: string): Promise<boolean>;
};

export async function refazerDoQuadro(d: DepsDoRefazer, orgId: string, pacoteId: string, etapa: Etapa): Promise<Pacote | null> {
  const atual = await d.lerPacote(orgId, pacoteId);
  if (!atual) return null;
  const caminho = caminhoDoRefazer(atual);
  if (caminho === "mensagem") {
    if (!(await d.refazerMensagem(orgId, pacoteId))) throw new PacoteMensagemJaReaberta();
    return d.lerPacote(orgId, pacoteId);
  }
  if (caminho === "sem_site") {
    if (!(await d.aguardarSemSite(orgId, pacoteId))) return d.refazerEtapa(orgId, pacoteId, etapa);
    return d.lerPacote(orgId, pacoteId);
  }
  return d.refazerEtapa(orgId, pacoteId, etapa);
}

const ETAPAS_DO_ROTULO = ["site", "demo"] as const;

/** O rótulo do status no quadro e na ficha: pacote sem site e mensagem da Helena não falam de "site". */
export function rotuloDoStatusDoPacote(p: Pick<Pacote, "status" | "etapas">): string {
  const e = p.etapas as unknown as EtapasSoltas;
  const semSite = e.demo?.tipo === "pecas_sem_site";
  switch (p.status) {
    case "pronto": return ETAPAS_DO_ROTULO.some((k) => e[k]?.status === "apos_resposta") ? (semSite ? "Pronto · páginas depois da resposta" : "Pronto · site depois da resposta") : "Pronto";
    case "gerando": return "Gerando";
    case "falhou": return "Falhou";
    case "enviado": return "Enviado";
    case "aguardando_prancheta": return semSite ? "Páginas na fila de direção" : "Site na Prancheta";
    case "revisar_humano": {
      const c = caminhoDoRefazer(p);
      return c === "mensagem" ? "Mensagem para revisar" : c === "sem_site" ? "Páginas para revisar" : "Site para revisar";
    }
  }
}
