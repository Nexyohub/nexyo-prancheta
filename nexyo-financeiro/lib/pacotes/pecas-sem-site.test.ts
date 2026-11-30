import { describe, expect, it } from "vitest";
import { MOTIVO_SEM_SITE, ehPecasSemSite, faixaDaMensagem, leadSemSite, montarPecasSemSite, resultadoSemSite, resumoDasPecasSemSite } from "./pecas-sem-site";
import { EXEMPLOS_SEM_SITE } from "./exemplos-sem-site";
import { lerPacotePublico } from "./repositorio";

const TOKEN = "exemploDeTokenPublicoDoPacote_0123456789-abcdefg";
const LEAD = { nome: "Estúdio Exemplo", segmento: "servicos", instagram: "estudio.exemplo", site_url: null as string | null, bio: "Fotos de estúdio." };
const CONTATOS = { seguidores: 12_000, telefone: null as string | null, email: null as string | null };

describe("pecas-sem-site: a ligação do orquestrador", () => {
  it("lead sem site e com Instagram gera as duas peças, e o resultado da etapa é `aguardando` levando as peças", () => {
    const r = resultadoSemSite(LEAD, CONTATOS)!;
    expect(r.status).toBe("aguardando");
    expect(r.motivo).toBe(MOTIVO_SEM_SITE);
    expect(ehPecasSemSite(r.demo)).toBe(true);
    expect(r.demo.presenca.handle).toBe("estudio.exemplo");
    expect(r.demo.links.botoes).toHaveLength(3);
    expect(faixaDaMensagem(r.demo)).toBe("10 a 50 mil");
  });

  it("lead com site, ou sem Instagram válido, não é caso das peças (o gerador segue o caminho de sempre)", () => {
    expect(montarPecasSemSite({ ...LEAD, site_url: "https://estudio-exemplo.com.br" }, CONTATOS)).toBeNull();
    expect(montarPecasSemSite({ ...LEAD, instagram: null }, CONTATOS)).toBeNull();
    expect(resultadoSemSite({ ...LEAD, instagram: "osm-1234" }, CONTATOS)).toBeNull();
    expect(leadSemSite({ site_url: "  ", instagram: "estudio.exemplo" })).toBe(true);
    expect(leadSemSite({ site_url: "https://x.com.br", instagram: "estudio.exemplo" })).toBe(false);
    expect(leadSemSite({ site_url: null, instagram: null })).toBe(false);
  });

  it("o resumo das duas peças é determinístico, curto e sem texto da bio", () => {
    const p = montarPecasSemSite({ ...LEAD, bio: "Segredo da bio: veja https://estudio.com.br" }, CONTATOS)!;
    const r = resumoDasPecasSemSite(p);
    expect(r).toBe(resumoDasPecasSemSite(montarPecasSemSite({ ...LEAD, bio: "Segredo da bio: veja https://estudio.com.br" }, CONTATOS)!));
    expect(r).toContain("Diagnóstico da presença de @estudio.exemplo");
    expect(r).toContain("Página de links proposta de @estudio.exemplo");
    expect(r).not.toMatch(/Segredo da bio|estudio\.com\.br/);
    expect(r.length).toBeLessThan(1200);
  });

  it("a peça é gravada e lida: a página pública recebe `semSite` e a demonstração fica nula", async () => {
    const pecas = { ...montarPecasSemSite(LEAD, CONTATOS)!, direcao: { origem: "prancheta" as const, ...EXEMPLOS_SEM_SITE[0].direcao } };
    const banco = { rpc: () => Promise.resolve({ data: [{ status: "pronto", lead_nome: "Estúdio Exemplo", demo: pecas, site: null }], error: null }) };
    const lido = await lerPacotePublico(banco, TOKEN);
    expect(lido?.semSite).toEqual(pecas);
    expect(lido?.demo).toBeNull();
    expect(lido?.leadNome).toBe("Estúdio Exemplo");
    // sem direção aprovada (ou inválida) a peça NÃO conta como pronta: a chave `semSite` não existe e a demonstração fica nula
    for (const direcao of [undefined, { origem: "padrao" }, { ...pecas.direcao, estiloBotao: "neon" }]) {
      const crua = { ...montarPecasSemSite(LEAD, CONTATOS)!, ...(direcao === undefined ? {} : { direcao }) };
      const sem = await lerPacotePublico({ rpc: () => Promise.resolve({ data: [{ status: "pronto", lead_nome: "Estúdio Exemplo", demo: crua, site: null }], error: null }) }, TOKEN);
      expect(sem, JSON.stringify(direcao)).not.toHaveProperty("semSite");
      expect(sem?.demo).toBeNull();
    }
    // demonstração de verdade segue o caminho da main (regenerada do cadastro): nunca vira `semSite`
    const demo = { versao: 1, tipo: "plataforma", empresa: "Padaria Exemplo" };
    const outro = await lerPacotePublico({ rpc: () => Promise.resolve({ data: [{ status: "pronto", lead_nome: "x", demo, site: null }], error: null }) }, TOKEN);
    expect(outro).not.toHaveProperty("semSite");
  });
});
