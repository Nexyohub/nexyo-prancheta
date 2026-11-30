import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PASTA_MIGRACOES, abrirBancoLocal } from "../../scripts/banco-local.mjs";

/**
 * A migração 20270125 contra um Postgres de verdade (PGlite, as migrações reais). Regra do dono (25/11): "tudo
 * automático, sem interação humana". O laço: reprovado → o pacote segue aguardando, o histórico entra, um pedido novo
 * nasce → o daemon lê o histórico → aprovado → pronto. Erro técnico refaz igual; sem material, pula sozinho.
 */

type Db = Awaited<ReturnType<typeof abrirBancoLocal>>;
const MIGRACAO = "20270125_hub_pacote_prancheta_sem_humano.sql";
const ORG = "d0000000-0000-4000-8000-00000000000d";
const DONO = "d1000000-0000-4000-8000-0000000000d1";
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
const salvar = (pedido: string, aprovado: boolean, extras: { site?: unknown; demo?: unknown; proposta?: unknown; relatorio?: unknown; motivo?: string; notas?: string[] } = {}) =>
  um<{ resultado: string }>("select * from hub_pacote_prancheta_salvar($1, $2, $3::jsonb, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8::jsonb)", [
    pedido, aprovado, extras.site === undefined ? null : JSON.stringify(extras.site), extras.motivo ?? null,
    extras.demo === undefined ? null : JSON.stringify(extras.demo), extras.proposta === undefined ? null : JSON.stringify(extras.proposta),
    extras.relatorio === undefined ? null : JSON.stringify(extras.relatorio), extras.notas === undefined ? null : JSON.stringify(extras.notas)]);

beforeAll(async () => {
  db = await abrirBancoLocal();
  await db.exec(`
    insert into orgs (id, nome, slug) values ('${ORG}', 'Org D', 'org-d');
    insert into auth.users (id, email) values ('${DONO}', 'dono@d.test');
    insert into org_membros (org_id, user_id, papel) values ('${ORG}', '${DONO}', 'dono');
    insert into crm_stages (org_id, user_id, key, nome, ordem, final) values ('${ORG}', '${DONO}', 'novo', 'Novo', 0, false);
  `);
}, 120_000);
afterAll(async () => { await db?.close(); });


type Etapas = Record<string, Record<string, unknown>>;
const pacoteDe = (id: string) => um<{ status: string; site: unknown; etapas: Etapas; erros: string[] }>("select status, site, etapas, erros from hub_pacotes where id = $1", [id]);
const pendente = (pacote: string) => um<{ id: string; contexto: Record<string, unknown> } | undefined>("select id, contexto from hub_fila_agente where fio = $1 and status = 'pendente'", [`prancheta:${pacote}`]);
const responder = (pedido: string) => db.query("select hub_agente_responder($1, 'feito')", [pedido]);

describe("migração 20270125: a Prancheta não manda ninguém ao humano", () => {
  it("roda duas vezes sem estragar; uma assinatura só do salvar, e só service_role executa", async () => {
    await db.exec(readFileSync(resolve(PASTA_MIGRACOES, MIGRACAO), "utf8"));
    const assinaturas = await linhas<{ s: string }>("select oid::regprocedure::text as s from pg_proc where proname = 'hub_pacote_prancheta_salvar'");
    expect(assinaturas).toEqual([{ s: "hub_pacote_prancheta_salvar(uuid,boolean,jsonb,text,jsonb,jsonb,jsonb,jsonb)" }]);
    const publicas = await linhas<{ fn: string }>(`
      select p.proname as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname in ('hub_pacote_prancheta_salvar', 'hub_pacote_prancheta_ler', 'hub_pacote_prancheta_refazer')
         and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`);
    expect(publicas).toEqual([]);
  });

  it("o laço: reprovado → refaz com o histórico → aprovado → pronto", async () => {
    const { pacote, pedido } = await pacoteAguardando();
    await assumir(pedido);
    expect((await salvar(pedido, false, { motivo: "reprovado nas 3 tentativas: travas", notas: ["travas: o número “300” não está no material", "fidelidade: o rótulo promete resultado"] })).resultado).toBe("ok");
    await responder(pedido);

    // 1) reprovação: o pacote segue aguardando, com o histórico e um pedido novo (nunca revisar_humano)
    let p = await pacoteDe(pacote);
    expect(p.status).toBe("aguardando_prancheta");
    expect(p.etapas.site).toMatchObject({ status: "refazendo", ciclo: 2 });
    expect(p.etapas.site.historico).toEqual([expect.objectContaining({ ciclo: 1, motivo: "reprovado nas 3 tentativas: travas", notas: ["travas: o número “300” não está no material", "fidelidade: o rótulo promete resultado"] })]);
    const novo = await pendente(pacote);
    expect(novo).toBeTruthy();
    expect(novo!.id).not.toBe(pedido);
    expect(novo!.contexto).toMatchObject({ tipo: "site_do_pacote", pacote_id: pacote, ciclo: 2 });

    // 2) refação: o daemon lê o histórico no pedido novo
    await assumir(novo!.id);
    const l = await um<{ historico: Array<{ notas: string[] }> }>("select historico from hub_pacote_prancheta_ler($1)", [novo!.id]);
    expect(l.historico[0].notas).toContain("fidelidade: o rótulo promete resultado");

    // 3) aprovação: pronto, sem pedido sobrando
    expect((await salvar(novo!.id, true, { site: SITE, demo: DEMO })).resultado).toBe("ok");
    await responder(novo!.id);
    p = await pacoteDe(pacote);
    expect(p.status).toBe("pronto");
    expect(p.site).toEqual(SITE);
    expect(await pendente(pacote)).toBeUndefined();
  });

  it("não desiste: cada ciclo reprovado gera outro, e o histórico guarda só os 5 últimos", async () => {
    const { pacote, pedido } = await pacoteAguardando();
    let atual = pedido;
    for (let ciclo = 1; ciclo <= 7; ciclo++) {
      await assumir(atual);
      expect((await salvar(atual, false, { motivo: `reprovado no ciclo ${ciclo}`, notas: [`nota ${ciclo}`] })).resultado).toBe("ok");
      await responder(atual);
      atual = (await pendente(pacote))!.id;
    }
    const p = await pacoteDe(pacote);
    expect(p.status).toBe("aguardando_prancheta");
    expect(p.etapas.site.ciclo).toBe(8);
    expect((p.etapas.site.historico as Array<{ ciclo: number }>).map((h) => h.ciclo)).toEqual([3, 4, 5, 6, 7]);
  });

  it("sem laço quente: o pedido do ciclo seguinte espera (2 min dobrando, teto 6 h) e só entra nos pendentes na hora", async () => {
    const { pacote, pedido } = await pacoteAguardando();
    const visivel = async (id: string) => ({
      todos: (await linhas<{ id: string }>("select id from hub_agente_pendentes(50)")).some((r) => r.id === id),
      exceto: (await linhas<{ id: string }>("select id from hub_agente_pendentes_exceto(50, array['pecas_sem_site_do_pacote'])")).some((r) => r.id === id),
    });
    await assumir(pedido);
    await salvar(pedido, false, { motivo: "reprovado", notas: ["nota"] });
    await responder(pedido);
    const novo = (await pendente(pacote))!.id;
    const { min } = await um<{ min: number }>("select round(extract(epoch from criado_em - now()) / 60) as min from hub_fila_agente where id = $1", [novo]);
    expect(Number(min)).toBe(2);
    expect(await visivel(novo)).toEqual({ todos: false, exceto: false });
    // o daemon caído não mata o pedido que ainda espera: a expiração conta a partir da hora de entrar
    await db.query("select hub_agente_expirar(2, $1)", [ORG]);
    expect((await um<{ status: string }>("select status from hub_fila_agente where id = $1", [novo])).status).toBe("pendente");
    await db.query("update hub_fila_agente set criado_em = now() - interval '1 second' where id = $1", [novo]);
    expect(await visivel(novo)).toEqual({ todos: true, exceto: true });
    // a espera dobra a cada ciclo e para em 6 h
    const esperas: number[] = [];
    let atual = novo;
    for (let i = 0; i < 9; i++) {
      await assumir(atual);
      await salvar(atual, false, { motivo: "reprovado de novo" });
      await responder(atual);
      atual = (await pendente(pacote))!.id;
      esperas.push(Number((await um<{ min: number }>("select round(extract(epoch from criado_em - now()) / 60) as min from hub_fila_agente where id = $1", [atual])).min));
    }
    expect(esperas).toEqual([4, 8, 16, 32, 64, 128, 256, 360, 360]);
  });

  it("notas: até 12, cada uma com até 300 caracteres; nota fora de lista é pedido inválido", async () => {
    const { pacote, pedido } = await pacoteAguardando();
    await assumir(pedido);
    expect((await um<{ resultado: string }>("select * from hub_pacote_prancheta_salvar($1, false, null, 'x', null, null, null, '{\"a\":1}'::jsonb)", [pedido])).resultado).toBe("pedido_invalido");
    expect((await salvar(pedido, false, { motivo: "x", notas: Array.from({ length: 20 }, (_, i) => `${i}`.padEnd(400, "a")) })).resultado).toBe("ok");
    const notas = ((await pacoteDe(pacote)).etapas.site.historico as Array<{ notas: string[] }>)[0].notas;
    expect(notas).toHaveLength(12);
    expect(notas.every((n) => n.length === 300)).toBe(true);
  });

  it("erro técnico (a 4ª volta sem progresso): refaz com o motivo técnico, nunca revisar_humano", async () => {
    const { pacote, pedido } = await pacoteAguardando();
    for (let volta = 1; volta <= 4; volta++) {
      await assumir(pedido);
      await db.query("update hub_fila_agente set iniciado_em = now() - interval '1 hour' where id = $1", [pedido]);
      await db.query("select hub_agente_expirar_orfaos(12, $1)", [ORG]);
    }
    expect((await um<{ status: string }>("select status from hub_fila_agente where id = $1", [pedido])).status).toBe("expirada");
    const p = await pacoteDe(pacote);
    expect(p.status).toBe("aguardando_prancheta");
    expect(p.etapas.site).toMatchObject({ status: "refazendo", ciclo: 2, motivo: "erro técnico: a Prancheta não respondeu" });
    // erro técnico não ocupa o histórico: ele guarda só o que a IA precisa saber (as reprovações de verdade)
    expect(p.etapas.site.historico ?? []).toEqual([]);
    expect(await pendente(pacote)).toBeTruthy();
  });

  it("IA fora por horas (revisão r2, P3-1): os erros técnicos não expulsam do histórico a reprovação real", async () => {
    const { pacote, pedido } = await pacoteAguardando();
    await assumir(pedido);
    await salvar(pedido, false, { motivo: "reprovado nas 3 tentativas: travas", notas: ["nota real"] });
    await responder(pedido);
    for (let i = 0; i < 7; i++) {
      const atual = (await pendente(pacote))!.id;
      await db.query("update hub_fila_agente set status = 'cancelada' where id = $1", [atual]);
    }
    const p = await pacoteDe(pacote);
    expect(p.etapas.site.ciclo).toBe(9);
    expect(p.etapas.site.historico).toEqual([expect.objectContaining({ ciclo: 1, motivo: "reprovado nas 3 tentativas: travas", notas: ["nota real"] })]);
  });

  it("pedido respondido sem gravar (o daemon caiu entre o pipeline e o salvar): refaz", async () => {
    const { pacote, pedido } = await pacoteAguardando();
    await assumir(pedido);
    await responder(pedido);
    const p = await pacoteDe(pacote);
    expect(p.status).toBe("aguardando_prancheta");
    expect(p.etapas.site.motivo).toMatch(/^erro técnico: /);
    expect(await pendente(pacote)).toBeTruthy();
  });

  it("porteiro (material insuficiente): pulado sozinho, `falhou` com a classe sem_material; sem pedido novo e sem humano", async () => {
    const { pacote, pedido } = await pacoteAguardando();
    await assumir(pedido);
    expect((await salvar(pedido, false, { motivo: "material insuficiente para página completa" })).resultado).toBe("ok");
    await responder(pedido);
    const p = await pacoteDe(pacote);
    expect(p.status).toBe("falhou");
    expect(p.etapas.site).toMatchObject({ status: "pulado", classe: "sem_material" });
    expect(await pendente(pacote)).toBeUndefined();
  });
});
