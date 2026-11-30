import { describe, expect, it, vi } from "vitest";
import { EXEMPLOS_SEM_SITE, faixaDoExemplo, pecasDoExemplo } from "@/lib/pacotes/exemplos-sem-site";
import type { FraseDoPerfil } from "@/lib/pacotes/perfil-instagram";
import { filaSemSite } from "./fila-sem-site";
import { atenderSemSite, type FilaSemSite, type LinhaSemSite } from "./rota-sem-site";

// A rota `sem-site` e o perfil do Instagram (25/11): `perfil_reservar` e `perfil_gravar` para o daemon, e a leitura do lead
// (`ler` e `salvar`) passa a levar as frases do perfil. A rota não confia no daemon: confere as frases antes de gravar.
// Tudo FICTÍCIO.

const [TATTOO] = EXEMPLOS_SEM_SITE;
const ID = "11111111-1111-4111-8111-111111111111";
const gerado = pecasDoExemplo(TATTOO, false);
const BIO = "Estúdio criativo de filmes em São Paulo ...";
const linha: LinhaSemSite = { pacote_id: "p", lead_nome: "Estúdio Fictício", segmento: "servicos", bio: BIO, faixa: faixaDoExemplo(TATTOO), demo: gerado as never, tentativa: 1 };
const PERFIL: FraseDoPerfil[] = [
  { texto: "Estúdio criativo de filmes publicitários em São Paulo.", fonte: "bio_inteira" },
  { texto: "Nosso novo filme para a marca de cosméticos já está no ar.", fonte: "legenda", post: "AAA111" },
  { texto: "Filmamos tudo em película, do jeito antigo, com equipe pequena.", fonte: "legenda", post: "BBB222" },
  { texto: "Cada projeto nasce de uma conversa longa com quem vai aparecer na tela.", fonte: "legenda", post: "CCC333" },
];
const DIRECAO = { origem: "prancheta", ...TATTOO.direcao, apresentacao: PERFIL[0].texto, citacoes: [PERFIL[1].texto, PERFIL[2].texto, PERFIL[3].texto] };

function fila(perfil: { status: string; frases: FraseDoPerfil[] } | null = { status: "ok", frases: PERFIL }) {
  const f: Required<FilaSemSite> = {
    semSiteLer: vi.fn(async () => linha),
    semSiteSalvar: vi.fn(async () => "ok"),
    semSiteTentar: vi.fn(async () => ({ resultado: "ok", gastas: 1 })),
    perfilLer: vi.fn(async () => perfil),
    perfilReservar: vi.fn(async () => ({ decisao: "buscar", handle: "estudio.ficticio" })),
    perfilGravar: vi.fn(async () => "ok"),
    semSiteHistorico: vi.fn(async () => []),
  };
  return f;
}

describe("ler leva as frases do perfil", () => {
  it("com o perfil gravado: entrada.perfil e o status", async () => {
    const r = await atenderSemSite(fila(), ID, { acao: "ler" });
    expect(r.status).toBe(200);
    expect(r.corpo.entrada).toMatchObject({ perfil: PERFIL, perfilStatus: "ok" });
  });
  it("sem linha do perfil: perfil null e status null (o daemon sabe que pode buscar)", async () => {
    const r = await atenderSemSite(fila(null), ID, { acao: "ler" });
    expect(r.corpo.entrada).toMatchObject({ perfil: null, perfilStatus: null });
  });
  it("fila sem suporte ao perfil (Worker antigo): perfil null e status `sem_suporte`", async () => {
    const f = fila(); const { perfilLer: _a, perfilReservar: _b, perfilGravar: _c, semSiteHistorico: _d, ...velha } = f;
    const r = await atenderSemSite(velha, ID, { acao: "ler" });
    expect(r.corpo.entrada).toMatchObject({ perfil: null, perfilStatus: "sem_suporte" });
  });
  it("frase gravada que não passa mais no filtro não sai (defesa)", async () => {
    const r = await atenderSemSite(fila({ status: "ok", frases: [...PERFIL, { texto: "DIRETOR: Fulano", fonte: "legenda", post: "X" }] }), ID, { acao: "ler" });
    expect((r.corpo.entrada as { perfil: FraseDoPerfil[] }).perfil).toEqual(PERFIL);
  });
});

describe("salvar confere a fidelidade contra a bio E o perfil", () => {
  it("direção que cita legenda: aprovada com o perfil, e a página grava a fonte", async () => {
    const f = fila();
    const r = await atenderSemSite(f, ID, { acao: "salvar", estado: "aprovado", pecas: { ...gerado, direcao: DIRECAO }, tentativas: 1 });
    expect(r).toMatchObject({ status: 200 });
    const gravadas = (f.semSiteSalvar as ReturnType<typeof vi.fn>).mock.calls[0][2] as { direcao: { fontes: string[] } };
    expect(gravadas.direcao.fontes).toEqual(["post", "post", "post"]);
  });
  it("a mesma direção sem o perfil gravado: 400", async () => {
    const r = await atenderSemSite(fila(null), ID, { acao: "salvar", estado: "aprovado", pecas: { ...gerado, direcao: DIRECAO }, tentativas: 1 });
    expect(r.status).toBe(400);
  });
});

describe("perfil_reservar", () => {
  it("repassa o saldo e devolve a decisão do banco", async () => {
    const f = fila();
    expect(await atenderSemSite(f, ID, { acao: "perfil_reservar", saldo: 900 })).toEqual({ status: 200, corpo: { ok: true, decisao: "buscar", handle: "estudio.ficticio" } });
    expect(f.perfilReservar).toHaveBeenCalledWith(ID, 900);
  });
  it("saldo ausente ou fora do formato: 400 sem tocar no banco", async () => {
    for (const saldo of [undefined, null, "900", -1, 1.5]) {
      const f = fila();
      expect((await atenderSemSite(f, ID, { acao: "perfil_reservar", saldo })).status, String(saldo)).toBe(400);
      expect(f.perfilReservar).not.toHaveBeenCalled();
    }
  });
  it("fila sem suporte: 409 sem_suporte", async () => {
    const { perfilLer: _a, perfilReservar: _b, perfilGravar: _c, semSiteHistorico: _d, ...velha } = fila();
    expect(await atenderSemSite(velha, ID, { acao: "perfil_reservar", saldo: 900 })).toMatchObject({ status: 409, corpo: { codigo: "sem_suporte" } });
  });
});

describe("perfil_gravar: a rota confere antes de gravar", () => {
  const gravar = (f: FilaSemSite, b: Record<string, unknown>) => atenderSemSite(f, ID, { acao: "perfil_gravar", ...b });
  it("ok com frases válidas grava; sem_perfil e erro gravam sem frases", async () => {
    const f = fila();
    expect(await gravar(f, { status: "ok", frases: PERFIL, creditos: 1, saldo: 899 })).toEqual({ status: 200, corpo: { ok: true } });
    expect(f.perfilGravar).toHaveBeenCalledWith(ID, "ok", PERFIL, 1, 899);
    expect((await gravar(f, { status: "sem_perfil", creditos: 1, saldo: 898 })).status).toBe(200);
    expect(f.perfilGravar).toHaveBeenLastCalledWith(ID, "sem_perfil", [], 1, 898);
    expect((await gravar(f, { status: "erro", creditos: 0, saldo: null })).status).toBe(200);
    expect(f.perfilGravar).toHaveBeenLastCalledWith(ID, "erro", [], 0, null);
  });
  it("frase fora do filtro, status fora da lista, créditos ou saldo fora do formato: 400 sem gravar", async () => {
    for (const b of [
      { status: "ok", frases: [{ texto: "DIRETOR: Fulano", fonte: "legenda", post: "X" }], creditos: 1, saldo: 1 },
      { status: "ok", frases: [{ texto: "Ligue 11 99999-0000 agora mesmo.", fonte: "legenda", post: "X" }], creditos: 1, saldo: 1 },
      { status: "aprovado", frases: PERFIL, creditos: 1, saldo: 1 },
      { status: "ok", frases: PERFIL, creditos: 9, saldo: 1 },
      { status: "ok", frases: PERFIL, creditos: 1, saldo: "x" },
    ]) {
      const f = fila();
      expect((await gravar(f, b)).status, JSON.stringify(b).slice(0, 80)).toBe(400);
      expect(f.perfilGravar).not.toHaveBeenCalled();
    }
  });
  it("o banco recusa (não reservado): 409", async () => {
    const f = fila(); (f.perfilGravar as ReturnType<typeof vi.fn>).mockResolvedValueOnce("nao_reservado");
    expect((await gravar(f, { status: "ok", frases: PERFIL, creditos: 1, saldo: 1 })).status).toBe(409);
  });
});

describe("a fila chama as RPCs certas", () => {
  it("reservar, gravar e ler", async () => {
    const chamar = vi.fn(async (fn: string) => (fn === "hub_lead_perfil_reservar" ? [{ decisao: "buscar", handle: "h" }] : fn === "hub_lead_perfil_gravar" ? "ok" : [{ status: "ok", frases: PERFIL }]));
    const f = filaSemSite(chamar as never);
    expect(await f.perfilReservar!(ID, 900)).toEqual({ decisao: "buscar", handle: "h" });
    expect(chamar).toHaveBeenLastCalledWith("hub_lead_perfil_reservar", { p_pedido: ID, p_saldo: 900 });
    expect(await f.perfilGravar!(ID, "ok", PERFIL, 1, 899)).toBe("ok");
    expect(chamar).toHaveBeenLastCalledWith("hub_lead_perfil_gravar", { p_pedido: ID, p_status: "ok", p_frases: PERFIL, p_creditos: 1, p_saldo: 899 });
    expect(await f.perfilLer!(ID)).toEqual({ status: "ok", frases: PERFIL });
    expect(chamar).toHaveBeenLastCalledWith("hub_lead_perfil_ler", { p_pedido: ID });
  });
});
