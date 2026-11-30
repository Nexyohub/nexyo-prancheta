import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * P0 (27/11): o "refazer" do quadro Pacotes não dispara mais o orquestrador de lib/pacotes (pacote 100% IA). Proposta,
 * demonstração e site proposto só nascem pela Prancheta. A mensagem da Helena (texto, não pacote) segue refazível.
 */
const h = vi.hoisted(() => ({ ctx: null as unknown, refazerEtapa: vi.fn(), refazerMensagem: vi.fn(), pacote: null as unknown }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/crm/data", () => ({ invalidarCache: vi.fn() }));
vi.mock("@/lib/crm/org", async (orig) => ({ ...(await orig<typeof import("@/lib/crm/org")>()), contextoDaOrg: async () => h.ctx }));
vi.mock("@/lib/pacotes/orquestrador", async (orig) => ({ ...(await orig<typeof import("@/lib/pacotes/orquestrador")>()), refazerEtapa: h.refazerEtapa }));
vi.mock("@/lib/pacotes/repositorio", async (orig) => ({
  ...(await orig<typeof import("@/lib/pacotes/repositorio")>()),
  lerPacote: async () => h.pacote, aguardarDirecaoSemSite: async () => false,
}));
vi.mock("@/lib/propostas/banco", () => ({ clienteDoHub: () => ({ rpc: async () => { h.refazerMensagem(); return { data: true, error: null }; } }) }));

import { refazerPeca } from "./actions";

const PACOTE = "f0000000-0000-4000-8000-00000000000f";
beforeEach(() => {
  h.refazerEtapa.mockReset(); h.refazerMensagem.mockReset();
  h.ctx = { supabase: { rpc: vi.fn() }, org: { id: "o1" }, user: { id: "u1" }, papel: "dono" };
});

describe("refazerPeca com o pacote automático desligado", () => {
  it("peça que falhou: recusa com o motivo e não chama o orquestrador", async () => {
    h.pacote = { id: PACOTE, status: "falhou", etapas: { site: { status: "falhou" } } };
    const r = await refazerPeca(PACOTE, "site");
    expect(r).toMatchObject({ ok: false, erro: expect.stringMatching(/Prancheta/) });
    expect(h.refazerEtapa).not.toHaveBeenCalled();
  });

  it("páginas sem site que não reenfileiram também não caem no orquestrador", async () => {
    h.pacote = { id: PACOTE, status: "revisar_humano", etapas: { demo: { status: "falhou", tipo: "pecas_sem_site" } } };
    expect(await refazerPeca(PACOTE, "demo")).toMatchObject({ ok: false });
    expect(h.refazerEtapa).not.toHaveBeenCalled();
  });

  it("a mensagem da Helena parada continua refazível (não é pacote de IA)", async () => {
    h.pacote = { id: PACOTE, status: "revisar_humano", etapas: { mensagem: { status: "falhou" } } };
    expect(await refazerPeca(PACOTE, "site")).toMatchObject({ ok: true });
    expect(h.refazerMensagem).toHaveBeenCalledTimes(1);
    expect(h.refazerEtapa).not.toHaveBeenCalled();
  });
});
