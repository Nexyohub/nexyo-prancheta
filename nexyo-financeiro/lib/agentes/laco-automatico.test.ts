import { describe, expect, it, vi } from "vitest";
import { EXEMPLOS_SEM_SITE, faixaDoExemplo, pecasDoExemplo } from "@/lib/pacotes/exemplos-sem-site";
import { pranchetaSemSite } from "@/lib/pacotes/sem-site.daemon";
import { filaSemSite } from "./fila-sem-site";
import { atenderSemSite, type FilaSemSite, type LinhaSemSite } from "./rota-sem-site";

// O laço automático (25/11, dono: "Nn tem oq falhar … preciso que tudo seja automatico sem interação humana"): o ciclo que
// reprova volta à fila pelo banco (20270124) e o ciclo seguinte começa sabendo o que reprovou antes. Aqui: a rota leva o
// histórico ao daemon e o laço da prancheta o entrega à IA JÁ na 1ª tentativa. Tudo FICTÍCIO.

const [TATTOO] = EXEMPLOS_SEM_SITE;
const ID = "11111111-1111-4111-8111-111111111111";
const linha: LinhaSemSite = { pacote_id: "p", lead_nome: "Estúdio Fictício", segmento: "servicos", bio: TATTOO.lead.bio, faixa: faixaDoExemplo(TATTOO), demo: pecasDoExemplo(TATTOO, false) as never, tentativa: 3 };
const HISTORICO = ["revisora: o título é genérico", "visual.tipografia: a família \"Xyz\" não carrega no Google Fonts"];

function fila(historico?: () => Promise<string[]>): FilaSemSite {
  return {
    semSiteLer: vi.fn(async () => linha),
    semSiteSalvar: vi.fn(async () => "ok"),
    semSiteTentar: vi.fn(async () => ({ resultado: "ok", gastas: 1 })),
    ...(historico ? { semSiteHistorico: vi.fn(historico) } : {}),
  };
}

describe("ler leva o histórico dos ciclos anteriores", () => {
  it("com o histórico gravado: entrada.historico", async () => {
    const r = await atenderSemSite(fila(async () => HISTORICO), ID, { acao: "ler" });
    expect(r.status).toBe(200);
    expect((r.corpo.entrada as { historico: string[] }).historico).toEqual(HISTORICO);
  });
  it("Worker sem a 20270124 (sem o método) ou RPC que falha: histórico vazio, nunca 500", async () => {
    expect(((await atenderSemSite(fila(), ID, { acao: "ler" })).corpo.entrada as { historico: string[] }).historico).toEqual([]);
    const r = await atenderSemSite(fila(async () => { throw new Error("function hub_pacote_sem_site_historico does not exist"); }), ID, { acao: "ler" });
    expect(r.status).toBe(200);
    expect((r.corpo.entrada as { historico: string[] }).historico).toEqual([]);
  });
  it("só sai texto: item que não é texto é descartado e cada motivo vai cortado em 300", async () => {
    const r = await atenderSemSite(fila(async () => ["ok", 7, null, "x".repeat(500)] as never), ID, { acao: "ler" });
    const h = (r.corpo.entrada as { historico: string[] }).historico;
    expect(h).toHaveLength(2);
    expect(h[0]).toBe("ok");
    expect(h[1]).toHaveLength(300);
  });
  it("a fila chama a RPC certa e devolve só o array", async () => {
    const chamar = vi.fn(async () => HISTORICO);
    expect(await filaSemSite(chamar as never).semSiteHistorico!(ID)).toEqual(HISTORICO);
    expect(chamar).toHaveBeenLastCalledWith("hub_pacote_sem_site_historico", { p_pedido: ID });
    expect(await filaSemSite((async () => null) as never).semSiteHistorico!(ID)).toEqual([]);
  });
});

describe("a prancheta entrega o histórico à IA na 1ª tentativa do ciclo", () => {
  it("o 1º pedido de direção já traz os motivos dos ciclos anteriores; sem histórico, nenhum", async () => {
    const prompts: string[] = [];
    const ia = vi.fn(async (p: string) => { prompts.push(p); return "não é JSON"; });
    await pranchetaSemSite({ pecas: pecasDoExemplo(TATTOO, false), nome: TATTOO.lead.nome, segmento: "servicos", bio: TATTOO.lead.bio, faixa: null, historico: HISTORICO }, { ia, css: "" });
    expect(prompts[0]).toContain("ciclo anterior: revisora: o título é genérico");
    expect(prompts[0]).toContain("não carrega no Google Fonts");
    prompts.length = 0;
    await pranchetaSemSite({ pecas: pecasDoExemplo(TATTOO, false), nome: TATTOO.lead.nome, segmento: "servicos", bio: TATTOO.lead.bio, faixa: null }, { ia, css: "" });
    expect(prompts[0]).not.toContain("ciclo anterior");
  });
});
