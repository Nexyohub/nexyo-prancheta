import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SemPermissao, type Papel } from "@/lib/crm/permissoes";
import { montarFila } from "@/lib/crm/sender";
import type { Lead } from "@/lib/crm/types";
import { desfazerTriagem, qualificar } from "@/lib/descobrir/fila.servidor";
import { geradoresPadrao, gerarPacote, type DepsDoPacote } from "@/lib/pacotes/orquestrador";
import { lerPacote, type BancoDosPacotes } from "@/lib/pacotes/repositorio";
import { clienteSobPglite } from "@/lib/crm/supabase-pglite-teste";
import { analiseComErro, type AnaliseDoSite } from "@/lib/fluxo/analise-site";
import { PASTA_MIGRACOES, abrirBancoLocal } from "../../scripts/banco-local.mjs";
import { ERRO_SEM_TEXTO, marcarEnviado, type EscopoDoEnvio } from "./envio";
import { listarQuadro } from "./leitura";

/**
 * A ÚNICA porta para `enviado`, contra um Postgres de verdade (PGlite, migrações reais lidas do disco). Mesmo adaptador
 * `rpc` de `lib/pacotes/orquestrador.test.ts`. Dados fictícios: domínios de exemplo.
 */

type Db = Awaited<ReturnType<typeof abrirBancoLocal>>;

const MIGRACAO = "20261127_hub_pacotes_envio.sql";
const SEM_RASCUNHO = "20270118_hub_pacote_enviado_sem_rascunho.sql";
// o texto da Helena que a pessoa mandou (fictício): sem ele não há envio para registrar (20270118)
const TEXTO = "Bom dia! Aqui é a Helena, da Nexyo. Deixei o relatório do que medimos no link.";
const ORG_A = "a0000000-0000-4000-8000-00000000000a";
const ORG_B = "b0000000-0000-4000-8000-00000000000b";
const DONO_A = "a1000000-0000-4000-8000-0000000000a1";
const ATENDENTE_A = "a2000000-0000-4000-8000-0000000000a2";
const LEITOR_A = "a3000000-0000-4000-8000-0000000000a3";
const INATIVO_A = "a4000000-0000-4000-8000-0000000000a4";
const DONO_B = "b1000000-0000-4000-8000-0000000000b1";
const AGORA = new Date("2026-11-27T15:00:00Z");
const SEM_REDE = async (url: string): Promise<AnaliseDoSite> => analiseComErro(url, AGORA.toISOString(), "teste sem rede");
const NECESSIDADES = [
  { tipo: "agente", titulo: "Perguntas repetidas nos comentários", evidencia: "“Vocês fazem bancada sob medida?” apareceu 3 vezes em 40 comentários lidos", fonte: "https://www.instagram.com/marmoraria.exemplo/", gravidade: 2 },
  { tipo: "site_falha", titulo: "Site lento no celular", evidencia: "a página levou mais de 8 segundos para abrir em 3 medições", fonte: "https://www.marmoraria-exemplo.com.br", gravidade: 3 },
];

let db: Db;
let banco: BancoDosPacotes;

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v);

function bancoDe(d: Db): BancoDosPacotes {
  return {
    async rpc(fn, args) {
      const chaves = Object.keys(args);
      try {
        const r = await d.query(`select * from public.${fn}(${chaves.map((k, i) => `${k} => $${i + 1}`).join(", ")})`, chaves.map((k) => args[k]));
        return { data: (r.rows as Record<string, unknown>[]).map((l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, iso(v)]))), error: null };
      } catch (e) {
        const erro = e as { message: string; code?: string };
        return { data: null, error: { message: erro.message, code: erro.code } };
      }
    },
  };
}

// relatório e proposta gravam rascunho no banco do Hub: aqui é o mesmo PGlite (em produção, `clienteDoHub`)
const deps = (): DepsDoPacote => ({ banco, agora: () => AGORA, urlBase: "https://dash.exemplo.test", geradores: geradoresPadrao(() => clienteSobPglite(db as never) as never, SEM_REDE), elegibilidade: async () => ({ elegivel: true, faltam: [] }) });
const ctx = (org: string, user: string, papel: Papel): EscopoDoEnvio => ({ supabase: banco, org: { id: org }, user: { id: user }, papel });
const linhas = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows as T[];

let serie = 0;
async function pacotePronto(org = ORG_A, dono = DONO_A): Promise<{ pacote: string; lead: string }> {
  serie += 1;
  const r = await db.query(
    `insert into crm_leads (org_id, user_id, handle, nome, segmento, cidade, uf, site_url, site_tipo, instagram, sinais)
     values ($1, $2, $3, $4, 'servicos', 'Joinville', 'SC', $5, 'proprio', $6, $7) returning id`,
    [org, dono, `marmoraria-${serie}`, `Marmoraria Exemplo ${serie}`, `https://www.marmoraria-exemplo-${serie}.com.br`, `marmoraria.exemplo.${serie}`,
      JSON.stringify({ necessidades: NECESSIDADES, perfil: "empresa_local" })],
  );
  const lead = (r.rows[0] as { id: string }).id;
  expect(await qualificar({ supabase: banco, org: { id: org }, user: { id: dono }, papel: "dono" }, lead)).toMatchObject({ ok: true });
  const pacote = (await gerarPacote(deps(), org, lead))!;
  // lead que ainda não respondeu: o pacote fecha pronto só com o relatório, sem passar pela Prancheta (20270144)
  expect((await lerPacote(banco, org, pacote))?.status).toBe("pronto");
  return { pacote, lead };
}

/** A resposta põe o pacote na fila da Prancheta (20270144); o daemon, simulado no banco, aprova e o pacote volta a pronto. */
async function prancheta(org: string, pacote: string) {
  expect((await lerPacote(banco, org, pacote))?.status).toBe("aguardando_prancheta");
  const [pedido] = await linhas<{ id: string }>("select id from hub_fila_agente where fio = $1 and status = 'pendente'", [`prancheta:${pacote}`]);
  await db.query("select hub_agente_assumir($1)", [pedido.id]);
  await db.query(`select * from hub_pacote_prancheta_salvar($1, true, '{"versao":1,"nicho":"servicos","secoes":[{"tipo":"hero","titulo":"Empresa","local":null}],"cta":{"rotulo":"Fale com a gente"},"fontes":[]}'::jsonb, null, (select demo from hub_pacotes where id = $2))`, [pedido.id, pacote]);
  expect((await lerPacote(banco, org, pacote))?.status).toBe("pronto");
}

beforeAll(async () => {
  db = await abrirBancoLocal();
  banco = bancoDe(db);
  await db.exec(`
    insert into orgs (id, nome, slug) values ('${ORG_A}', 'Org A', 'org-a'), ('${ORG_B}', 'Org B', 'org-b');
    insert into auth.users (id, email) values ('${DONO_A}', 'dono@a.test'), ('${ATENDENTE_A}', 'atendente@a.test'),
      ('${LEITOR_A}', 'leitor@a.test'), ('${INATIVO_A}', 'inativo@a.test'), ('${DONO_B}', 'dono@b.test');
    insert into org_membros (org_id, user_id, papel, estado) values
      ('${ORG_A}', '${DONO_A}', 'dono', 'ativo'), ('${ORG_A}', '${ATENDENTE_A}', 'atendente', 'ativo'),
      ('${ORG_A}', '${LEITOR_A}', 'leitor', 'ativo'), ('${ORG_A}', '${INATIVO_A}', 'gestor', 'removido'),
      ('${ORG_B}', '${DONO_B}', 'dono', 'ativo');
    insert into crm_stages (org_id, user_id, key, nome, ordem, final) values
      ('${ORG_A}', '${DONO_A}', 'novo', 'Novo', 0, false), ('${ORG_A}', '${DONO_A}', 'contatado', 'Contatado', 1, false),
      ('${ORG_B}', '${DONO_B}', 'novo', 'Novo', 0, false);
  `);
}, 120_000);

afterAll(async () => { await db?.close(); });

describe("so-a-acao-humana-marca-enviado", () => {
  it("a migração aplica sobre as anteriores e roda duas vezes sem estragar", async () => {
    expect((db as Db & { migracoesAplicadas: string[] }).migracoesAplicadas).toContain(MIGRACAO);
    expect((db as Db & { migracoesAplicadas: string[] }).migracoesAplicadas).toContain(SEM_RASCUNHO);
    await db.exec(readFileSync(resolve(PASTA_MIGRACOES, MIGRACAO), "utf8"));
    // a 20261127 de novo devolve a versão antiga da função: a 20270118 volta por cima, e roda duas vezes também
    await db.exec(readFileSync(resolve(PASTA_MIGRACOES, SEM_RASCUNHO), "utf8"));
    await db.exec(readFileSync(resolve(PASTA_MIGRACOES, SEM_RASCUNHO), "utf8"));
  });

  it("atendente marca: status, quem, quando e o evento com autor, na mesma gravação", async () => {
    const { pacote, lead } = await pacotePronto();
    const r = await marcarEnviado(ctx(ORG_A, ATENDENTE_A, "atendente"), pacote, TEXTO);
    expect(r).toMatchObject({ ok: true });
    const p = await lerPacote(banco, ORG_A, pacote);
    expect(p).toMatchObject({ status: "enviado", enviado_por: ATENDENTE_A });
    expect(p!.enviado_em).toBeTruthy();
    const eventos = await linhas<{ user_id: string; org_id: string; dados: { pacote: string } }>("select user_id, org_id, dados from crm_events where lead_id = $1 and tipo = 'enviado'", [lead]);
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({ user_id: ATENDENTE_A, org_id: ORG_A, dados: { pacote } });
  });

  it("marcar duas vezes não grava dois eventos", async () => {
    const { pacote, lead } = await pacotePronto();
    expect((await marcarEnviado(ctx(ORG_A, DONO_A, "dono"), pacote, TEXTO)).ok).toBe(true);
    const de_novo = await marcarEnviado(ctx(ORG_A, DONO_A, "dono"), pacote, TEXTO);
    expect(de_novo).toMatchObject({ ok: false, motivo: "nao_pronto" });
    expect(await linhas("select 1 from crm_events where lead_id = $1 and tipo = 'enviado'", [lead])).toHaveLength(1);
  });

  it("marcar tira o lead da fila de primeiro contato: vai para contatado, com data e evento de etapa, na mesma gravação", async () => {
    const { pacote, lead } = await pacotePronto();
    // número fictício (faixa 9 9999-xxxx, DDD de exemplo) e o texto aprovado da Helena: é o que põe o lead na fila do dia
    await db.query("update crm_leads set telefone = '(47) 99999-0101' where id = $1", [lead]);
    const doLead = async () => (await linhas<Lead>("select * from crm_leads where id = $1", [lead]));
    expect(montarFila(await doLead(), new Map([[lead, TEXTO]])).map((l) => l.id)).toEqual([lead]);

    expect((await marcarEnviado(ctx(ORG_A, ATENDENTE_A, "atendente"), pacote, TEXTO)).ok).toBe(true);
    const [depois] = await doLead();
    expect(depois.stage_key).toBe("contatado");
    expect(depois.contatado_em).toBeTruthy();
    expect(montarFila([depois], new Map([[lead, TEXTO]]))).toEqual([]);
    const etapa = await linhas<{ user_id: string; texto: string }>("select user_id, texto from crm_events where lead_id = $1 and tipo = 'stage'", [lead]);
    expect(etapa).toEqual([{ user_id: ATENDENTE_A, texto: "→ Contatado" }]);
  });

  it("lead que já saiu de `novo` não volta de etapa, e a data do primeiro contato não é reescrita", async () => {
    const { pacote, lead } = await pacotePronto();
    await db.query("update crm_leads set stage_key = 'respondeu', contatado_em = '2026-11-01T12:00:00Z' where id = $1", [lead]);
    await prancheta(ORG_A, pacote);
    expect((await marcarEnviado(ctx(ORG_A, DONO_A, "dono"), pacote, TEXTO)).ok).toBe(true);
    const [l] = await linhas<{ stage_key: string; contatado_em: unknown }>("select stage_key, contatado_em from crm_leads where id = $1", [lead]);
    expect(l.stage_key).toBe("respondeu");
    expect(iso(l.contatado_em)).toBe("2026-11-01T12:00:00.000Z");
    expect(await linhas("select 1 from crm_events where lead_id = $1 and tipo = 'stage'", [lead])).toHaveLength(0);
  });

  it("o texto que a pessoa mandou fica no evento, abaixo do rótulo, com o teto de 4000", async () => {
    const a = await pacotePronto();
    expect((await marcarEnviado(ctx(ORG_A, DONO_A, "dono"), a.pacote, "  Oi! Ajustei a mensagem antes de mandar.  ")).ok).toBe(true);
    const [comTexto] = await linhas<{ texto: string }>("select texto from crm_events where lead_id = $1 and tipo = 'enviado'", [a.lead]);
    expect(comTexto.texto).toBe("Pacote marcado como enviado\nOi! Ajustei a mensagem antes de mandar.");

    const c = await pacotePronto();
    expect((await marcarEnviado(ctx(ORG_A, DONO_A, "dono"), c.pacote, "x".repeat(9000))).ok).toBe(true);
    const [longo] = await linhas<{ texto: string }>("select texto from crm_events where lead_id = $1 and tipo = 'enviado'", [c.lead]);
    expect(longo.texto).toHaveLength("Pacote marcado como enviado\n".length + 4000);
  });

  it("sem texto, falha: nem a lib nem o banco põem o rascunho antigo (montado por regra) no lugar", async () => {
    const b = await pacotePronto();
    // o rascunho que um pacote antigo guardou por regra: não pode virar o registro do que o lead recebeu
    await db.query("update hub_pacotes set rascunho = 'Olá, equipe Marmoraria! Texto antigo por regra.' where id = $1", [b.pacote]);
    for (const vazio of [null, "", "   \n  "]) {
      expect(await marcarEnviado(ctx(ORG_A, DONO_A, "dono"), b.pacote, vazio), String(vazio)).toMatchObject({ ok: false, motivo: "sem_texto" });
    }
    // quem chama o banco por fora do dash também não passa: 22023, e nada muda
    for (const vazio of [null, "", "  ", "\n\n", "\t \r\n"]) {
      const r = await banco.rpc("hub_pacote_marcar_enviado", { p_org: ORG_A, p_pacote: b.pacote, p_autor: DONO_A, p_texto: vazio });
      expect(r.error?.code, String(vazio)).toBe("22023");
    }
    const r = await banco.rpc("hub_pacote_marcar_enviado", { p_org: ORG_A, p_pacote: b.pacote, p_autor: DONO_A });
    expect(r.error?.code).toBe("22023");
    expect((await lerPacote(banco, ORG_A, b.pacote))?.status).toBe("pronto");
    expect(await linhas("select 1 from crm_events where lead_id = $1 and tipo in ('enviado', 'stage')", [b.lead])).toHaveLength(0);
    const [l] = await linhas<{ stage_key: string; contatado_em: unknown }>("select stage_key, contatado_em from crm_leads where id = $1", [b.lead]);
    expect(l).toMatchObject({ stage_key: "novo", contatado_em: null });
  });

  it("sem texto, a lib recusa sem falar com o banco", async () => {
    const chamadas: string[] = [];
    const espiao: BancoDosPacotes = { rpc: async (fn) => { chamadas.push(fn); return { data: [], error: null }; } };
    for (const vazio of [null, "", "  \n "]) {
      expect(await marcarEnviado({ ...ctx(ORG_A, DONO_A, "dono"), supabase: espiao }, "a0000000-0000-4000-8000-0000000000ff", vazio))
        .toMatchObject({ ok: false, motivo: "sem_texto", erro: ERRO_SEM_TEXTO });
    }
    expect(chamadas).toEqual([]);
  });

  it("o banco devolve 22023 sem texto e a lib traduz para a frase da tela", async () => {
    const falso: BancoDosPacotes = { rpc: async () => ({ data: null, error: { message: "sem texto", code: "22023" } }) };
    expect(await marcarEnviado({ ...ctx(ORG_A, DONO_A, "dono"), supabase: falso }, "a0000000-0000-4000-8000-0000000000ff", TEXTO))
      .toMatchObject({ ok: false, motivo: "sem_texto", erro: ERRO_SEM_TEXTO });
  });

  it("triagem desfeita: o pacote não pode mais ser marcado como enviado, e o quadro diz que a triagem foi desfeita", async () => {
    const { pacote, lead } = await pacotePronto();
    expect((await listarQuadro(banco, ORG_A)).find((x) => x.id === pacote)!.triagemDesfeita).toBe(false);
    expect(await desfazerTriagem({ supabase: banco, org: { id: ORG_A }, user: { id: DONO_A }, papel: "dono" }, lead)).toMatchObject({ ok: true });
    expect(await marcarEnviado(ctx(ORG_A, DONO_A, "dono"), pacote, TEXTO)).toMatchObject({ ok: false, motivo: "nao_pronto" });
    expect((await lerPacote(banco, ORG_A, pacote))?.status).toBe("pronto");
    expect(await linhas("select 1 from crm_events where lead_id = $1 and tipo = 'enviado'", [lead])).toHaveLength(0);
    expect((await listarQuadro(banco, ORG_A)).find((x) => x.id === pacote)!.triagemDesfeita).toBe(true);
  });

  it("leitor não marca: a lib recusa antes de falar com o banco", async () => {
    const { pacote } = await pacotePronto();
    await expect(marcarEnviado(ctx(ORG_A, LEITOR_A, "leitor"), pacote, TEXTO)).rejects.toBeInstanceOf(SemPermissao);
    expect((await lerPacote(banco, ORG_A, pacote))?.status).toBe("pronto");
  });

  it("o banco confere o papel por conta própria: leitor, membro removido e estranho são recusados mesmo com o servidor mentindo", async () => {
    const { pacote, lead } = await pacotePronto();
    for (const autor of [LEITOR_A, INATIVO_A, DONO_B]) {
      const r = await marcarEnviado(ctx(ORG_A, autor, "dono"), pacote, TEXTO);
      expect(r, autor).toMatchObject({ ok: false, motivo: "sem_permissao" });
    }
    expect((await lerPacote(banco, ORG_A, pacote))?.status).toBe("pronto");
    expect(await linhas("select 1 from crm_events where lead_id = $1 and tipo = 'enviado'", [lead])).toHaveLength(0);
  });

  it("a organização B não marca pacote da A", async () => {
    const { pacote } = await pacotePronto();
    expect(await marcarEnviado(ctx(ORG_B, DONO_B, "dono"), pacote, TEXTO)).toMatchObject({ ok: false, motivo: "nao_pronto" });
    expect((await lerPacote(banco, ORG_A, pacote))?.status).toBe("pronto");
  });

  it("pacote gerando ou que falhou não vira enviado", async () => {
    for (const status of ["gerando", "falhou"]) {
      const { pacote } = await pacotePronto();
      await db.query("update hub_pacotes set status = $2, rascunho = null where id = $1", [pacote, status]);
      expect(await marcarEnviado(ctx(ORG_A, DONO_A, "dono"), pacote, TEXTO), status).toMatchObject({ ok: false, motivo: "nao_pronto" });
      expect((await lerPacote(banco, ORG_A, pacote))?.status).toBe(status);
    }
  });

  it("id que não é uuid não chega ao banco", async () => {
    expect(await marcarEnviado(ctx(ORG_A, DONO_A, "dono"), "x' or 1=1")).toMatchObject({ ok: false, motivo: "nao_pronto" });
  });

  it("a função é só do servidor e nenhuma outra função do pacote grava enviado", async () => {
    for (const sql of [MIGRACAO, SEM_RASCUNHO].map((m) => readFileSync(resolve(PASTA_MIGRACOES, m), "utf8"))) {
      expect(sql).toMatch(/revoke all on function public\.hub_pacote_marcar_enviado\(uuid, uuid, uuid, text\) from public, anon, authenticated/);
      expect(sql).toMatch(/grant execute on function public\.hub_pacote_marcar_enviado\(uuid, uuid, uuid, text\) to service_role/);
    }
    const quem = await linhas<{ proname: string }>("select proname from pg_proc where prosrc ~ 'set\\s+status\\s*=\\s*''enviado''' and pronamespace = 'public'::regnamespace");
    expect(quem.map((q) => q.proname)).toEqual(["hub_pacote_marcar_enviado"]);
  });
});

describe("o quadro lê a necessidade principal com a gravidade", () => {
  it("a principal é a mais grave, e o pacote da outra organização não aparece", async () => {
    const { pacote } = await pacotePronto();
    await pacotePronto(ORG_B, DONO_B);
    const quadro = await listarQuadro(banco, ORG_A);
    const p = quadro.find((x) => x.id === pacote)!;
    expect(p.principal).toEqual({ tipo: "site_falha", titulo: "Site lento no celular", gravidade: 3 });
    expect(p.lead).toMatchObject({ segmento: "servicos", perfil: "empresa_local" });
    expect(p).not.toHaveProperty("lead_sinais");
    const deB = await listarQuadro(banco, ORG_B);
    expect(deB).toHaveLength(1);
    expect(deB.some((x) => x.id === pacote)).toBe(false);
  });
});
