import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PASTA_MIGRACOES, abrirBancoLocal } from "../../scripts/banco-local.mjs";

/**
 * A migração 20270116 (escrito pela IA) contra um Postgres de verdade (PGlite, as migrações reais): o material gravado
 * pelo Worker, a leitura do daemon sem site gravado, o salvar com as quatro peças (proposta e texto do relatório nos
 * rascunhos), o P2-3 (aprovar sem demo não apaga a demo) e o P2-4 (pedido sem progresso volta à fila no máximo 3 vezes).
 */

type Db = Awaited<ReturnType<typeof abrirBancoLocal>>;
const MIGRACAO = "20270116_hub_pacote_escrito_pela_ia.sql";
/** A 20270125 (sem humano) vem depois e troca o salvar de 7 args pelo de 8: reaplicada junto, como em produção. */
const MIGRACAO_SEM_HUMANO = "20270125_hub_pacote_prancheta_sem_humano.sql";
const ORG = "c0000000-0000-4000-8000-00000000000c";
const DONO = "c1000000-0000-4000-8000-0000000000c1";
let db: Db;

const linhas = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await db.query(sql, p)).rows as T[];
const um = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await linhas<T>(sql, p))[0];

let serie = 0;
/** Um pacote `aguardando_prancheta` com proposta e relatório em rascunho e o pedido da Prancheta na fila. */
async function pacoteAguardando(demo: unknown = null): Promise<{ pacote: string; proposta: string; relatorio: string; pedido: string }> {
  serie += 1;
  const { id: lead } = await um<{ id: string }>(
    "insert into crm_leads (org_id, user_id, handle, nome, segmento, bio) values ($1, $2, $3, $4, 'servicos', 'Bancadas em pedra.') returning id",
    [ORG, DONO, `lead-${serie}`, `Marmoraria ${serie}`]);
  const { pacote_id: pacote } = await um<{ pacote_id: string }>("select * from hub_pacote_abrir($1, $2)", [ORG, lead]);
  const { id: proposta } = await um<{ id: string }>(
    "insert into crm_propostas (org_id, lead_id, status, doc) values ($1, $2, 'rascunho', $3) returning id",
    [ORG, lead, JSON.stringify({ versao: 1, titulo: "Rascunho", para: { empresa: "Marmoraria" }, diagnostico: [], escopo: [], investimento: { itens: [], condicoes: "" }, prazo: "", provas: [], validadeDias: 15 })]);
  const { id: relatorio } = await um<{ id: string }>(
    "insert into crm_relatorios (org_id, lead_id, status, doc) values ($1, $2, 'rascunho', $3) returning id",
    [ORG, lead, JSON.stringify({ versao: 1, empresa: "Marmoraria", resumo: "resumo do código", achados: [] })]);
  const pronto = JSON.stringify({ status: "pronto", tentativas: 1 });
  await db.query("select hub_pacote_etapa($1, $2, 'relatorio', $3::jsonb, null, null, null, $4, null)", [ORG, pacote, pronto, relatorio]);
  await db.query("select hub_pacote_etapa($1, $2, 'proposta', $3::jsonb, null, null, null, null, $4)", [ORG, pacote, pronto, proposta]);
  const aguardando = JSON.stringify({ status: "aguardando", tentativas: 1, motivo: "a Prancheta escreve" });
  await db.query("select hub_pacote_etapa($1, $2, 'demo', $3::jsonb, null, $4::jsonb, null, null, null)", [ORG, pacote, aguardando, demo ? JSON.stringify(demo) : null]);
  await db.query("select hub_pacote_etapa($1, $2, 'site', $3::jsonb, null, null, null, null, null)", [ORG, pacote, aguardando]);
  expect((await um<{ ok: boolean }>("select hub_pacote_material_gravar($1, $2, $3::jsonb) as ok", [ORG, pacote, JSON.stringify({ versao: 1, empresa: "Marmoraria" })])).ok).toBe(true);
  await db.query("select * from hub_pacote_fechar($1, $2, 'aguardando_prancheta', 'Oi', null)", [ORG, pacote]);
  const { id: pedido } = await um<{ id: string }>("select id from hub_fila_agente where fio = $1 and status = 'pendente'", [`prancheta:${pacote}`]);
  return { pacote, proposta, relatorio, pedido };
}

const assumir = (pedido: string) => db.query("select hub_agente_assumir($1)", [pedido]);
const SITE = { versao: 1, nicho: "servicos", secoes: [{ tipo: "hero", titulo: "Marmoraria", local: null }], cta: { rotulo: "Fale conosco" }, fontes: [] };
const DEMO = { versao: 1, tipo: "agente_whatsapp", empresa: "Marmoraria", necessidade: { tipo: "agente", titulo: "x", evidencia: null, fonte: null, gravidade: 2 }, perguntas: [], respostas: [] };
const PROPOSTA = { titulo: "Proposta escrita", diagnostico: [{ titulo: "Site lento", evidencia: "8 segundos", fonte: "https://x.test" }], escopo: [{ nome: "Site novo", entregaveis: ["Página inicial"] }] };
const salvar = (pedido: string, aprovado: boolean, extras: { site?: unknown; demo?: unknown; proposta?: unknown; relatorio?: unknown; motivo?: string } = {}) =>
  um<{ resultado: string }>("select * from hub_pacote_prancheta_salvar($1, $2, $3::jsonb, $4, $5::jsonb, $6::jsonb, $7::jsonb)", [
    pedido, aprovado, extras.site === undefined ? null : JSON.stringify(extras.site), extras.motivo ?? null,
    extras.demo === undefined ? null : JSON.stringify(extras.demo), extras.proposta === undefined ? null : JSON.stringify(extras.proposta),
    extras.relatorio === undefined ? null : JSON.stringify(extras.relatorio)]);

beforeAll(async () => {
  db = await abrirBancoLocal();
  await db.exec(`
    insert into orgs (id, nome, slug) values ('${ORG}', 'Org C', 'org-c');
    insert into auth.users (id, email) values ('${DONO}', 'dono@c.test');
    insert into org_membros (org_id, user_id, papel) values ('${ORG}', '${DONO}', 'dono');
    insert into crm_stages (org_id, user_id, key, nome, ordem, final) values ('${ORG}', '${DONO}', 'novo', 'Novo', 0, false);
  `);
}, 120_000);
afterAll(async () => { await db?.close(); });

describe("migração 20270116: escrito pela IA", () => {
  it("roda duas vezes sem estragar, e as funções novas só executam com service_role", async () => {
    await db.exec(readFileSync(resolve(PASTA_MIGRACOES, MIGRACAO), "utf8"));
    await db.exec(readFileSync(resolve(PASTA_MIGRACOES, MIGRACAO_SEM_HUMANO), "utf8"));
    const publicas = await linhas<{ fn: string }>(`
      select p.proname as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname in ('hub_pacote_material_gravar', 'hub_pacote_prancheta_salvar', 'hub_pacote_prancheta_ler')
         and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`);
    expect(publicas).toEqual([]);
    const assinaturas = await linhas<{ s: string }>("select oid::regprocedure::text as s from pg_proc where proname = 'hub_pacote_prancheta_salvar'");
    expect(assinaturas).toEqual([{ s: "hub_pacote_prancheta_salvar(uuid,boolean,jsonb,text,jsonb,jsonb,jsonb,jsonb)" }]);
  });

  it("o material fica gravado e o daemon o lê com a bio, sem exigir site gravado", async () => {
    const { pedido } = await pacoteAguardando();
    await assumir(pedido);
    const l = await um<{ material: unknown; site: unknown; bio: string }>("select * from hub_pacote_prancheta_ler($1)", [pedido]);
    expect(l).toMatchObject({ material: { versao: 1, empresa: "Marmoraria" }, site: null, bio: "Bancadas em pedra." });
  });

  it("material só se grava durante a geração", async () => {
    const { pacote } = await pacoteAguardando();
    expect((await um<{ ok: boolean }>("select hub_pacote_material_gravar($1, $2, '{\"versao\":1}'::jsonb) as ok", [ORG, pacote])).ok).toBe(false);
  });

  it("aprovado grava site e demo no pacote, e a proposta e o texto do relatório nos rascunhos; o pacote fica pronto", async () => {
    const { pacote, pedido, proposta, relatorio } = await pacoteAguardando();
    await assumir(pedido);
    expect((await salvar(pedido, true, { site: SITE, demo: DEMO, proposta: PROPOSTA, relatorio: { resumo: "Texto escrito pela IA." } })).resultado).toBe("ok");
    const p = await um<{ status: string; site: unknown; demo: unknown; etapas: Record<string, Record<string, unknown>> }>("select status, site, demo, etapas from hub_pacotes where id = $1", [pacote]);
    expect(p.status).toBe("pronto");
    expect(p.site).toEqual(SITE);
    expect(p.demo).toEqual(DEMO);
    expect(p.etapas.site).toMatchObject({ status: "pronto" });
    expect(p.etapas.demo).toMatchObject({ status: "pronto" });
    expect(p.etapas.demo.prancheta_em).toBeTruthy();
    expect(p.etapas.proposta.escrito_em).toBeTruthy();
    const doc = (await um<{ doc: Record<string, unknown> }>("select doc from crm_propostas where id = $1", [proposta])).doc;
    expect(doc).toMatchObject({ titulo: "Proposta escrita", diagnostico: PROPOSTA.diagnostico, escopo: PROPOSTA.escopo, investimento: { itens: [], condicoes: "" } });
    expect((await um<{ doc: { resumo: string } }>("select doc from crm_relatorios where id = $1", [relatorio])).doc.resumo).toBe("Texto escrito pela IA.");
  });

  it("proposta e relatório que já saíram de rascunho não são tocados", async () => {
    const { pedido, proposta } = await pacoteAguardando();
    await db.query("update crm_propostas set status = 'revisao' where id = $1", [proposta]);
    await assumir(pedido);
    expect((await salvar(pedido, true, { site: SITE, demo: DEMO, proposta: PROPOSTA })).resultado).toBe("ok");
    expect((await um<{ doc: { titulo: string } }>("select doc from crm_propostas where id = $1", [proposta])).doc.titulo).toBe("Rascunho");
  });

  it("P2-3: aprovar sem `p_demo` não apaga a demo gravada nem marca a etapa demo", async () => {
    const { pacote, pedido } = await pacoteAguardando(DEMO);
    await assumir(pedido);
    expect((await salvar(pedido, true, { site: SITE })).resultado).toBe("ok");
    const p = await um<{ demo: unknown; etapas: Record<string, Record<string, unknown>> }>("select demo, etapas from hub_pacotes where id = $1", [pacote]);
    expect(p.demo).toEqual(DEMO);
    expect(p.etapas.demo.prancheta_em).toBeUndefined();
    expect(p.etapas.demo.status).toBe("aguardando");
  });

  it("reprovado (teto do ciclo esgotado): desde a 20270125 refaz no ciclo seguinte, nunca `revisar_humano`", async () => {
    const { pacote, pedido } = await pacoteAguardando();
    await assumir(pedido);
    expect((await salvar(pedido, false, { motivo: "site.secoes[1]: o número “300” não está no material" })).resultado).toBe("ok");
    const p = await um<{ status: string; etapas: { site: { historico: Array<{ motivo: string }> } } }>("select status, etapas from hub_pacotes where id = $1", [pacote]);
    expect(p.status).toBe("aguardando_prancheta");
    expect(p.etapas.site.historico.at(-1)!.motivo).toMatch(/300/);
  });

  it("aprovado sem site é pedido inválido", async () => {
    const { pedido } = await pacoteAguardando();
    await assumir(pedido);
    expect((await salvar(pedido, true, {})).resultado).toBe("pedido_invalido");
  });

  it("P2-4: pedido sem progresso volta à fila contando as voltas; na 4ª, expira e o pacote refaz com \"a Prancheta não respondeu\" (20270125)", async () => {
    const { pacote, pedido } = await pacoteAguardando();
    for (let volta = 1; volta <= 4; volta++) {
      await assumir(pedido);
      await db.query("update hub_fila_agente set iniciado_em = now() - interval '1 hour' where id = $1", [pedido]);
      await db.query("select hub_agente_expirar_orfaos(12, $1)", [ORG]);
      const f = await um<{ status: string; contexto: { voltas?: number } }>("select status, contexto from hub_fila_agente where id = $1", [pedido]);
      const p = await um<{ status: string; erros: string[] }>("select status, erros from hub_pacotes where id = $1", [pacote]);
      if (volta <= 3) {
        expect(f).toMatchObject({ status: "pendente", contexto: { voltas: volta } });
        expect(p.status).toBe("aguardando_prancheta");
      } else {
        expect(f.status).toBe("expirada");
        expect(p.status).toBe("aguardando_prancheta");
        const e = await um<{ etapas: { site: { motivo: string } } }>("select etapas from hub_pacotes where id = $1", [pacote]);
        expect(e.etapas.site.motivo).toMatch(/a Prancheta não respondeu/);
      }
    }
  });
});
