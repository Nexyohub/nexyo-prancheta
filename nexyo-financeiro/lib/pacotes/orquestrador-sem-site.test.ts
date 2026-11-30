// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { qualificar, type EscopoDaFila } from "@/lib/descobrir/fila.servidor";
import { abrirBancoLocal } from "../../scripts/banco-local.mjs";
import { EXEMPLOS_SEM_SITE } from "./exemplos-sem-site";
import { geradoresPadrao, gerarPacote, refazerEtapa, type DepsDoPacote } from "./orquestrador";
import { ehPecasSemSite } from "./pecas-sem-site";
import { lerContatosDoLead, lerPacote, lerPacotePublico, type BancoDosPacotes } from "./repositorio";
import type { ClienteHub } from "@/lib/propostas/cliente";

/**
 * A ligação do orquestrador com o pacote do lead SEM SITE, contra o Postgres de verdade (PGlite, migrações reais): o gerador
 * `demo` devolve as peças, o pacote NÃO fecha `pronto` (nem passa por "pronto para abordar") e o banco cria o pedido do daemon.
 */
type Db = Awaited<ReturnType<typeof abrirBancoLocal>>;
const ORG = "a0000000-0000-4000-8000-00000000000a";
const DONO = "a1000000-0000-4000-8000-0000000000a1";
const [TATTOO] = EXEMPLOS_SEM_SITE;
let db: Db;
let banco: BancoDosPacotes;
const linhas = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []): Promise<T[]> => (await db.query(sql, p)).rows as T[];

function bancoDe(d: Db): BancoDosPacotes {
  return {
    async rpc(fn, args) {
      const chaves = Object.keys(args);
      try {
        const r = await d.query(`select * from public.${fn}(${chaves.map((k, i) => `${k} => $${i + 1}`).join(", ")})`, chaves.map((k) => args[k]));
        return { data: (r.rows as Record<string, unknown>[]).map((l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v]))), error: null };
      } catch (e) { return { data: null, error: { message: (e as Error).message } }; }
    },
  };
}
const NUNCA = (() => { throw new Error("sem banco de peças internas no teste"); }) as unknown as () => ClienteHub;
/** Relatório, proposta e site entram prontos/aguardando sem tocar em nada: o que se prova aqui é a demo (peças sem site) e o fechamento. */
const geradores = () => ({
  ...geradoresPadrao(NUNCA, undefined),
  relatorio: () => ({ status: "pronto" as const }),
  proposta: () => ({ status: "pronto" as const }),
  site: () => ({ status: "aguardando" as const, motivo: "lead sem site" }),
});
const deps = (extra: Partial<DepsDoPacote> = {}): DepsDoPacote => ({
  banco, agora: () => new Date("2026-11-26T15:00:00Z"), urlBase: "https://dash.exemplo.test", geradores: geradores(),
  elegibilidade: async () => ({ elegivel: true, faltam: [] }),
  contatosDoLead: (o, l) => lerContatosDoLead(banco, o, l),
  ...extra,
});
let serie = 0;
async function leadSemSite(campos: Record<string, unknown> = {}, respondeu = true): Promise<string> {
  serie += 1;
  const l = { handle: `tracovivo.${serie}`, nome: `Traço Vivo ${serie}`, segmento: "servicos", cidade: "Florianópolis", uf: "SC", site_url: null, instagram: `tracovivo.${serie}`,
    telefone: "47999990000", whatsapp_verificado_em: new Date().toISOString(), email: `contato-${serie}@estudio-exemplo.test`, seguidores: 8400, bio: TATTOO.lead.bio, ...campos };
  const colunas = Object.keys(l);
  const [{ id }] = await linhas<{ id: string }>(`insert into crm_leads (org_id, user_id, ${colunas.join(", ")}) values ($1, $2, ${colunas.map((_, i) => `$${i + 3}`).join(", ")}) returning id`, [ORG, DONO, ...Object.values(l)]);
  const ctx: EscopoDaFila = { supabase: banco, org: { id: ORG }, user: { id: DONO }, papel: "dono" };
  const q = await qualificar(ctx, id); expect(q, JSON.stringify(q)).toMatchObject({ ok: true });
  // a Prancheta só trabalha para quem respondeu (20270144): os testes do caminho da direção partem de um lead que já respondeu
  if (respondeu) await linhas("update crm_leads set stage_key = 'respondeu' where id = $1", [id]);
  return id;
}
const pacoteDe = async (lead: string) => (await linhas<{ id: string; token: string; status: string; demo: unknown }>("select id, token, status, demo from hub_pacotes where lead_id = $1", [lead]))[0];

beforeAll(async () => {
  db = await abrirBancoLocal();
  banco = bancoDe(db);
  await db.exec(`
    insert into orgs (id, nome, slug) values ('${ORG}', 'Org A', 'org-a');
    insert into auth.users (id, email) values ('${DONO}', 'dono@a.test');
    insert into org_membros (org_id, user_id, papel) values ('${ORG}', '${DONO}', 'dono');
    insert into crm_stages (org_id, user_id, key, nome, ordem, final) values ('${ORG}', '${DONO}', 'novo', 'Novo', 0, false);
  `);
}, 120_000);
afterAll(async () => { await db?.close(); });

describe("o orquestrador e o lead sem site", () => {
  it("gera as peças na coluna demo, NÃO fecha pronto: aguardando_prancheta e um pedido do daemon, sem pedido de site", async () => {
    const lead = await leadSemSite();
    await gerarPacote(deps(), ORG, lead);
    const p = (await lerPacote(banco, ORG, (await pacoteDe(lead)).id))!;
    expect(p.status).toBe("aguardando_prancheta");
    expect(ehPecasSemSite(p.demo)).toBe(true);
    expect(JSON.stringify(p.demo)).not.toMatch(/direcao|47999990000|estudio-exemplo\.test/);
    expect(p.etapas.demo).toMatchObject({ status: "aguardando", tipo: "pecas_sem_site" });
    const pedidos = await linhas<{ fio: string; status: string; tipo: string }>("select fio, status, contexto->>'tipo' as tipo from hub_fila_agente where fio like $1", [`%${p.id}`]);
    expect(pedidos).toEqual([{ fio: `sem-site:${p.id}`, status: "pendente", tipo: "pecas_sem_site_do_pacote" }]);
    // a faixa e os booleanos vieram do cadastro; o contato em si não ficou em lugar nenhum
    const pres = (p.demo as unknown as { presenca: { faixa: { rotulo: string }; itens: { id: string; tem: boolean }[] } }).presenca;
    expect(pres.faixa.rotulo).toBe("1 a 10 mil");
    expect(pres.itens.find((i) => i.id === "whatsapp")?.tem).toBe(true);
  });

  it("lead sem site que não respondeu: fecha pronto só com o relatório, sem pedido do daemon; a resposta enfileira UM pedido (20270144)", async () => {
    const lead = await leadSemSite({}, false);
    await gerarPacote(deps(), ORG, lead);
    const { id } = await pacoteDe(lead);
    const p = (await lerPacote(banco, ORG, id))!;
    expect(p.status).toBe("pronto");
    expect(ehPecasSemSite(p.demo)).toBe(true);
    expect(p.etapas.demo).toMatchObject({ status: "apos_resposta" });
    const daFila = async () => linhas<{ fio: string; status: string }>("select fio, status from hub_fila_agente where fio like $1", [`%${id}`]);
    expect(await daFila()).toEqual([]);
    await linhas("update crm_leads set stage_key = 'respondeu' where id = $1", [lead]);
    expect((await lerPacote(banco, ORG, id))!.status).toBe("aguardando_prancheta");
    expect(await daFila()).toEqual([{ fio: `sem-site:${id}`, status: "pendente" }]);
  });

  it("sem a direção aprovada a página pública não existe (o pacote não está pronto)", async () => {
    const lead = await leadSemSite();
    await gerarPacote(deps(), ORG, lead);
    expect(await lerPacotePublico(banco, (await pacoteDe(lead)).token)).toBeNull();
  });

  it("depois da direção aprovada o pacote fica pronto e a leitura pública traz as peças com a direção", async () => {
    const lead = await leadSemSite();
    await gerarPacote(deps(), ORG, lead);
    const { id, token, demo } = await pacoteDe(lead);
    const [{ id: pedido }] = await linhas<{ id: string }>("select id from hub_fila_agente where fio = $1", [`sem-site:${id}`]);
    await db.query("select hub_agente_assumir($1)", [pedido]);
    const [{ resultado }] = await linhas<{ resultado: string }>("select * from hub_pacote_sem_site_salvar($1, 'aprovado', $2, 'ok', 1)", [pedido, JSON.stringify({ ...(demo as object), direcao: { origem: "prancheta", ...TATTOO.direcao } })]);
    expect(resultado).toBe("ok");
    const publico = await lerPacotePublico(banco, token);
    expect(publico?.semSite?.direcao).toMatchObject({ origem: "prancheta" });
    expect(publico?.demo).toBeNull();
  });

  it("0124: `refazer` já volta à fila sozinho; o refazer da demo pelo quadro regera as peças sem direção e mantém UM pedido pendente", async () => {
    const lead = await leadSemSite();
    await gerarPacote(deps(), ORG, lead);
    const { id } = await pacoteDe(lead);
    const [{ id: pedido }] = await linhas<{ id: string }>("select id from hub_fila_agente where fio = $1", [`sem-site:${id}`]);
    await db.query("select hub_agente_assumir($1)", [pedido]);
    await db.query("select * from hub_pacote_sem_site_salvar($1, 'refazer', null, 'esgotou as 3 tentativas', 3)", [pedido]);
    expect((await lerPacote(banco, ORG, id))?.status).toBe("aguardando_prancheta");
    const pendentes = async () => Number((await linhas<{ n: string }>("select count(*) as n from hub_fila_agente where fio = $1 and status = 'pendente'", [`sem-site:${id}`]))[0].n);
    expect(await pendentes()).toBe(1);
    // com o laço já rodando, o refazer manual não tem o que reabrir
    await expect(refazerEtapa(deps(), ORG, id, "demo")).rejects.toThrow(/Não há o que gerar de novo/);
    // o lead PULADO (sem material, perfil já lido) ainda pode ser refeito pelo quadro: regera as peças e enfileira de novo
    const [{ id: segundo }] = await linhas<{ id: string }>("select id from hub_fila_agente where fio = $1 and status = 'pendente'", [`sem-site:${id}`]);
    await db.query("select hub_agente_assumir($1)", [segundo]);
    await db.query("select * from hub_pacote_sem_site_salvar($1, 'refazer', null, 'material insuficiente: a bio tem 0 frases citáveis', 1)", [segundo]);
    expect((await lerPacote(banco, ORG, id))?.status).toBe("falhou");
    expect(await pendentes()).toBe(0);
    await refazerEtapa(deps(), ORG, id, "demo");
    expect((await lerPacote(banco, ORG, id))?.status).toBe("aguardando_prancheta");
    expect(await pendentes()).toBe(1);
  });

  it("lead com site segue o caminho de sempre e lead sem a dep de contatos não ganha peças sem site", async () => {
    const comSite = await leadSemSite({ site_url: "https://www.estudio-exemplo.com.br", site_tipo: "proprio" });
    await gerarPacote(deps(), ORG, comSite);
    expect(ehPecasSemSite((await pacoteDe(comSite)).demo)).toBe(false);
    const semDep = await leadSemSite();
    await gerarPacote(deps({ contatosDoLead: undefined }), ORG, semDep);
    expect(ehPecasSemSite((await pacoteDe(semDep)).demo)).toBe(false);
  });

  it("hub_pacote_sem_site_contatos devolve seguidores, telefone e e-mail só para a service role", async () => {
    const lead = await leadSemSite();
    expect(await lerContatosDoLead(banco, ORG, lead)).toEqual({ seguidores: 8400, telefone: "47999990000", email: expect.stringContaining("@") });
    await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ role: "authenticated" })]);
    try { await expect(lerContatosDoLead(banco, ORG, lead)).rejects.toThrow(/só a service role/); }
    finally { await db.query("select set_config('request.jwt.claims', '', false)"); }
  });
});
