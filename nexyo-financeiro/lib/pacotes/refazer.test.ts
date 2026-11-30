import { describe, expect, it, vi } from "vitest";
import { PacoteMensagemJaReaberta, caminhoDoRefazer, refazerDoQuadro, rotuloDoStatusDoPacote } from "./refazer";

const pacote = (status: string, etapas: Record<string, unknown>) => ({ id: "p1", lead_id: "l1", status, etapas }) as never;
const deps = () => ({ lerPacote: vi.fn(), aguardarSemSite: vi.fn(async () => true), refazerEtapa: vi.fn(async () => ({ id: "p1" }) as never), refazerMensagem: vi.fn(async () => true) });

describe("o refazer do quadro reabre a etapa certa", () => {
  it("classifica: Helena, sem site e site", () => {
    expect(caminhoDoRefazer(pacote("revisar_humano", { mensagem: { status: "falhou" } }))).toBe("mensagem");
    expect(caminhoDoRefazer(pacote("revisar_humano", { demo: { status: "falhou", tipo: "pecas_sem_site" } }))).toBe("sem_site");
    expect(caminhoDoRefazer(pacote("revisar_humano", { site: { status: "falhou" } }))).toBe("site");
    expect(caminhoDoRefazer(pacote("falhou", { demo: { status: "falhou", tipo: "pecas_sem_site" } }))).toBe("site"); // peça que falhou ao gerar: caminho normal
    expect(caminhoDoRefazer(pacote("revisar_humano", {}))).toBe("site");
  });
  it("sem site: reenfileira pela função do banco (zera gastas e reaberturas) e não chama o refazer do site", async () => {
    const d = deps();
    d.lerPacote.mockResolvedValue(pacote("revisar_humano", { demo: { status: "falhou", tipo: "pecas_sem_site", gastas: 3 } }));
    await refazerDoQuadro(d, "org", "p1", "demo");
    expect(d.aguardarSemSite).toHaveBeenCalledWith("org", "p1");
    expect(d.refazerEtapa).not.toHaveBeenCalled();
  });
  it("Helena: reabre pela função da atendente (20270115) e devolve o pacote relido; não toca nas peças", async () => {
    const d = deps();
    const reaberto = pacote("pronto", {});
    d.lerPacote.mockResolvedValueOnce(pacote("revisar_humano", { mensagem: { status: "falhou" } })).mockResolvedValueOnce(reaberto);
    expect(await refazerDoQuadro(d, "org", "p1", "site")).toBe(reaberto);
    expect(d.refazerMensagem).toHaveBeenCalledWith("org", "p1");
    expect(d.aguardarSemSite).not.toHaveBeenCalled();
    expect(d.refazerEtapa).not.toHaveBeenCalled();
  });
  it("Helena já reaberta por outra pessoa: recusa dita, sem cair no refazer do site", async () => {
    const d = deps();
    d.refazerMensagem.mockResolvedValue(false);
    d.lerPacote.mockResolvedValue(pacote("revisar_humano", { mensagem: { status: "falhou" } }));
    await expect(refazerDoQuadro(d, "org", "p1", "site")).rejects.toBeInstanceOf(PacoteMensagemJaReaberta);
    expect(d.refazerEtapa).not.toHaveBeenCalled();
  });
  it("site: igual a hoje", async () => {
    const d = deps();
    d.lerPacote.mockResolvedValue(pacote("revisar_humano", { site: { status: "falhou" } }));
    await refazerDoQuadro(d, "org", "p1", "site");
    expect(d.refazerEtapa).toHaveBeenCalledWith("org", "p1", "site");
    expect(d.aguardarSemSite).not.toHaveBeenCalled();
  });
  it("pacote inexistente: null", async () => {
    const d = deps();
    d.lerPacote.mockResolvedValue(null);
    expect(await refazerDoQuadro(d, "org", "p1", "demo")).toBeNull();
  });
});

describe("rótulo do status do pacote (quadro e ficha)", () => {
  it("sem site e Helena não falam de 'site'; o site fica como sempre", () => {
    expect(rotuloDoStatusDoPacote(pacote("revisar_humano", { mensagem: { status: "falhou" } }))).toBe("Mensagem para revisar");
    expect(rotuloDoStatusDoPacote(pacote("revisar_humano", { demo: { status: "falhou", tipo: "pecas_sem_site" } }))).toBe("Páginas para revisar");
    expect(rotuloDoStatusDoPacote(pacote("revisar_humano", { site: { status: "falhou" } }))).toBe("Site para revisar");
    expect(rotuloDoStatusDoPacote(pacote("aguardando_prancheta", { demo: { status: "aguardando", tipo: "pecas_sem_site" } }))).toBe("Páginas na fila de direção");
    expect(rotuloDoStatusDoPacote(pacote("aguardando_prancheta", {}))).toBe("Site na Prancheta");
    expect(rotuloDoStatusDoPacote(pacote("pronto", {}))).toBe("Pronto");
  });
});
