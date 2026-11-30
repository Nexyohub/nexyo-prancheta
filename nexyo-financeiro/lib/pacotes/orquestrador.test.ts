import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { descartar, qualificar, type EscopoDaFila } from "@/lib/descobrir/fila.servidor";
import { PASTA_MIGRACOES, abrirBancoLocal } from "../../scripts/banco-local.mjs";
import { temContato } from "./contato";
import { lerMaterial } from "./material";
import { ESCRITO_OK, MATERIAL } from "./escrito.exemplos-de-teste";
import { pecasDoEscrito } from "./escrito";
import { validarProposta } from "@/lib/propostas/validar";
import { clienteSobPglite } from "@/lib/crm/supabase-pglite-teste";
import type { ClienteHub } from "@/lib/propostas/cliente";
import {
  ESCRITA_PELA_PRANCHETA, PacoteEmGeracao, PacoteJaEnviado, PacoteNaoRefazivel, deveGerarPacote, geradoresPadrao, gerarPacote, gerarPacoteComMotivo, pecasDoPacote, refazerEtapa, statusPelasEtapas,
  type DepsDoPacote, type EntradaDaEtapa, type GeradorDeEtapa,
} from "./orquestrador";
import { analisar, analiseComErro, type AnaliseDoSite, type Medidas } from "@/lib/fluxo/analise-site";
import { AUTOR_DO_PACOTE, anexarPecasNaProposta, geradoresDasPecasInternas } from "./pecas-internas";
import { depsDoPacote } from "./disparo";
import { ERRO_ROBOTS_TUDO } from "@/lib/fluxo/busca-site.servidor";
import { criarRepoRelatorios } from "@/lib/propostas/relatorio-publico";
import { lerPacote, lerPacotePublico, listarPacotes, type BancoDosPacotes } from "./repositorio";
import type { Etapa } from "./tipos";
import type { SiteProposto } from "./site-proposto";
import { atenderPrancheta } from "@/lib/agentes/rota-da-prancheta";
import { criarFila, type BancoRpc } from "@/lib/agentes/fila-nucleo";
import { ehAbordavel } from "@/components/crm/pacotes/quadro";
import { citaPreco } from "@/lib/fluxo/negocio";
import { revisar, type PecasDaRevisao } from "@/lib/piloto/revisao";

/**
 * O pacote contra um Postgres de verdade (PGlite, as migrações reais). O adaptador `rpc` é o mesmo de
 * `lib/descobrir/fila.servidor.test.ts`: chama a função SQL que o PostgREST chamaria. O PGlite roda como superusuário
 * (equivale à service role do dash); a RLS é provada à parte, com `set role authenticated`.
 */

type Db = Awaited<ReturnType<typeof abrirBancoLocal>>;

const MIGRACAO = "20261126_hub_pacotes.sql";
/** As mudanças de banco da Prancheta (site_tipo, demo, órfão pelo daemon, saneamentos), sobre as já aplicadas. */
const MIGRACAO_PRANCHETA = "20270111_hub_pacote_site_tipo.sql";
/** A Etapa 2 (material, as quatro peças escritas pela IA): reaplicada sempre DEPOIS da 20270111, como em produção. */
const MIGRACAO_ESCRITA = "20270116_hub_pacote_escrito_pela_ia.sql";
/** O laço sem humano (20270125) troca o salvar de 7 args pelo de 8: reaplicado DEPOIS da 20270116, como em produção. */
const MIGRACAO_SEM_HUMANO = "20270125_hub_pacote_prancheta_sem_humano.sql";
const ORG_A = "a0000000-0000-4000-8000-00000000000a";
const ORG_B = "b0000000-0000-4000-8000-00000000000b";
const DONO_A = "a1000000-0000-4000-8000-0000000000a1";
const DONO_B = "b1000000-0000-4000-8000-0000000000b1";
const AGORA = new Date("2026-11-26T15:00:00Z");
const FONTE = "https://www.instagram.com/marmoraria.exemplo/";
const PERGUNTA = "Vocês fazem bancada sob medida?";
const NECESSIDADES = [
  { tipo: "agente", titulo: "Perguntas repetidas nos comentários", evidencia: `“${PERGUNTA}” apareceu 3 vezes em 40 comentários lidos`, fonte: FONTE, gravidade: 2 },
  { tipo: "site_falha", titulo: "Site lento no celular", evidencia: "a página levou mais de 8 segundos para abrir em 3 medições", fonte: "https://www.marmoraria-exemplo.com.br", gravidade: 1 },
];

let db: Db;
let banco: BancoDosPacotes;
const chamadas: string[] = [];

function iso(v: unknown): unknown {
  return v instanceof Date ? v.toISOString() : v;
}

function bancoDe(d: Db): BancoDosPacotes {
  return {
    async rpc(fn, args) {
      chamadas.push(fn);
      const chaves = Object.keys(args);
      try {
        const r = await d.query(
          `select * from public.${fn}(${chaves.map((k, i) => `${k} => $${i + 1}`).join(", ")})`,
          chaves.map((k) => args[k]),
        );
        const linhas = (r.rows as Record<string, unknown>[]).map((l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, iso(v)])));
        return { data: linhas, error: null };
      } catch (e) {
        const erro = e as { message: string; code?: string };
        return { data: null, error: { message: erro.message, code: erro.code } };
      }
    },
  };
}

/** O SQL que as peças internas (relatório e proposta) mandam ao banco do Hub: é por aqui que se prova que nada é publicado. */
type Escrita = { tabela: string; op: "insert" | "update"; dados: Record<string, unknown> };
const escritasDasPecas: Escrita[] = [];
const rpcsDasPecas: string[] = [];
/** O cliente das peças sobre o PGlite, anotando o que escreve (tabela, operação e dados) e que função chama: é por aqui que se prova que nada é publicado. */
const clienteDasPecas = (): ClienteHub => {
  const base = clienteSobPglite(db as never);
  return {
    from: (tabela: string) => {
      const q = base.from(tabela) as Record<string, (...a: unknown[]) => unknown>;
      for (const op of ["insert", "update"] as const) {
        const orig = q[op];
        q[op] = (dados: unknown) => { escritasDasPecas.push({ tabela, op, dados: dados as Record<string, unknown> }); return orig(dados); };
      }
      return q;
    },
    rpc: (fn: string, args: Record<string, unknown>) => { rpcsDasPecas.push(fn); return base.rpc(fn, args); },
  } as unknown as ClienteHub;
};
/** Os geradores de produção, com o banco do Hub trocado pelo PGlite (em produção é `clienteDoHub`). */
const SEM_REDE = async (url: string): Promise<AnaliseDoSite> => analiseComErro(url, AGORA.toISOString(), "teste sem rede");
const GERADORES_PADRAO = geradoresPadrao(clienteDasPecas, SEM_REDE);

function deps(geradores: Partial<Record<Etapa, GeradorDeEtapa>> = {}): DepsDoPacote {
  return { banco, agora: () => AGORA, urlBase: "https://dash.exemplo.test", geradores: { ...GERADORES_PADRAO, ...geradores },
    elegibilidade: async () => ({ elegivel: true, faltam: [] }) };
}

let serie = 0;
/** Lead novo. Dados fictícios: domínio de exemplo; o telefone e o e-mail são inventados para provar que não vazam. */
async function lead(org: string, dono: string, campos: Record<string, unknown> = {}): Promise<string> {
  serie += 1;
  const l = {
    handle: `marmoraria-${serie}`, nome: `Marmoraria Exemplo ${serie}`, segmento: "servicos", cidade: "Joinville", uf: "SC",
    site_url: `https://www.marmoraria-exemplo-${serie}.com.br`, site_tipo: "proprio", instagram: `marmoraria.exemplo.${serie}`,
    telefone: "47999990000", email: `contato@marmoraria-exemplo-${serie}.com.br`, bio: "Bancadas em pedra.\nOrçamento: (47) 99999-0000",
    sinais: JSON.stringify({ necessidades: NECESSIDADES, perfil: "empresa_local" }), ...campos,
  };
  const colunas = Object.keys(l);
  const r = await db.query(
    `insert into crm_leads (org_id, user_id, ${colunas.join(", ")}) values ($1, $2, ${colunas.map((_, i) => `$${i + 3}`).join(", ")}) returning id`,
    [org, dono, ...Object.values(l)],
  );
  return (r.rows[0] as { id: string }).id;
}

function ctx(org: string, user: string): EscopoDaFila {
  return { supabase: banco, org: { id: org }, user: { id: user }, papel: "dono" };
}

async function leadQualificado(org = ORG_A, dono = DONO_A, campos: Record<string, unknown> = {}, respondeu = true): Promise<string> {
  const id = await lead(org, dono, campos);
  expect(await qualificar(ctx(org, dono), id)).toMatchObject({ ok: true });
  // a Prancheta só trabalha para quem respondeu (20270144): os testes do caminho da Prancheta partem de um lead que já respondeu
  if (respondeu) await db.query("update crm_leads set stage_key = 'respondeu' where id = $1", [id]);
  return id;
}

async function como<T>(usuario: string, fn: () => Promise<T>): Promise<T> {
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: usuario, role: "authenticated" })]);
  await db.exec("set role authenticated");
  try { return await fn(); }
  finally { await db.exec("reset role"); await db.exec("select set_config('request.jwt.claims', '', false)"); }
}

async function linhas<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query(sql, params)).rows as T[];
}

async function recusa(sql: string, params: unknown[] = []): Promise<boolean> {
  try { await db.query(sql, params); return false; } catch { return true; }
}

/** Site e demo como a Prancheta os grava (escritos pela IA e conferidos pela rota): o mínimo para a página abrir. */
const SITE_ESCRITO = { versao: 1, nicho: "servicos", secoes: [{ tipo: "hero", titulo: "Marmoraria Exemplo", local: "Joinville, SC" }, { tipo: "sobre", titulo: "Sobre", texto: "Bancadas em pedra." }], cta: { rotulo: "Pedir orçamento" }, fontes: [] };
const DEMO_ESCRITA = { versao: 1, empresa: "Marmoraria Exemplo", tipo: "agente_whatsapp", necessidade: { tipo: "agente", titulo: "Perguntas repetidas nos comentários", evidencia: null, fonte: null, gravidade: 2 }, perguntas: [], respostas: [] };

/** O daemon da Prancheta, simulado no banco: assume o pedido do pacote e grava o resultado (aprovado por padrão). */
async function pelaPrancheta(pacoteId: string, aprovado = true): Promise<void> {
  const [f] = await linhas<{ id: string }>("select id from hub_fila_agente where fio = $1 and status = 'pendente'", [`prancheta:${pacoteId}`]);
  expect(f, "pedido da Prancheta na fila").toBeTruthy();
  await db.query("select hub_agente_assumir($1)", [f.id]);
  const [{ resultado }] = await linhas<{ resultado: string }>(
    "select * from hub_pacote_prancheta_salvar($1, $2, case when $2 then $3::jsonb end, null, case when $2 then $4::jsonb end)", [f.id, aprovado, SITE_ESCRITO, DEMO_ESCRITA]);
  expect(resultado).toBe("ok");
}

beforeAll(async () => {
  db = await abrirBancoLocal();
  banco = bancoDe(db);
  await db.exec(`
    insert into orgs (id, nome, slug) values ('${ORG_A}', 'Org A', 'org-a'), ('${ORG_B}', 'Org B', 'org-b');
    insert into auth.users (id, email) values ('${DONO_A}', 'dono@a.test'), ('${DONO_B}', 'dono@b.test');
    insert into org_membros (org_id, user_id, papel) values ('${ORG_A}', '${DONO_A}', 'dono'), ('${ORG_B}', '${DONO_B}', 'dono');
    insert into crm_stages (org_id, user_id, key, nome, ordem, final) values
      ('${ORG_A}', '${DONO_A}', 'novo', 'Novo', 0, false), ('${ORG_B}', '${DONO_B}', 'novo', 'Novo', 0, false);
  `);
}, 120_000);

afterAll(async () => { await db?.close(); });

describe("a migração", () => {
  it("aplica sobre as anteriores e roda duas vezes sem estragar", async () => {
    expect((db as Db & { migracoesAplicadas: string[] }).migracoesAplicadas).toContain(MIGRACAO);
    const id = await gerarPacote(deps(), ORG_A, await leadQualificado());
    expect((await lerPacote(banco, ORG_A, id!))?.status).toBe("aguardando_prancheta");
    await pelaPrancheta(id!);
    // 20261126 e 20261231 já estão em produção e não são reaplicadas: as mudanças de banco da Prancheta vêm na 20270111
    // e na 20270116 (nessa ordem), que rodam duas vezes sem estragar
    for (let i = 0; i < 2; i += 1) for (const m of [MIGRACAO_PRANCHETA, MIGRACAO_ESCRITA, MIGRACAO_SEM_HUMANO]) await db.exec(readFileSync(resolve(PASTA_MIGRACOES, m), "utf8"));
    expect((await lerPacote(banco, ORG_A, id!))?.status).toBe("pronto");
    expect((await lerPacotePublico(banco, (await lerPacote(banco, ORG_A, id!))!.token))?.site).not.toBeNull();
  });

  it("o token nasce aleatório, em base64url, com 32 bytes", async () => {
    const tokens = (await linhas<{ token: string }>("select token from hub_pacotes")).map((l) => l.token);
    expect(tokens.length).toBeGreaterThan(0);
    for (const t of tokens) expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(new Set(tokens).size).toBe(tokens.length);
  });
});

describe("site depois da resposta (20270144)", () => {
  const MIGRACAO_APOS_RESPOSTA = "20270144_hub_pacote_site_apos_resposta.sql";
  const pedidos = async (pacote: string) => linhas<{ status: string; contexto: Record<string, unknown> }>("select status, contexto from hub_fila_agente where fio = $1 order by criado_em", [`prancheta:${pacote}`]);
  const respondeu = async (org: string, leadId: string) => {
    const [aberta] = await linhas<{ id: string }>("select id from conversas where org_id = $1 and contato_id = $2 and estado = 'aberta'", [org, leadId]);
    const [c] = aberta ? [aberta] : await linhas<{ id: string }>("insert into conversas (org_id, contato_id, estado, ultima_msg_em) values ($1, $2, 'aberta', now()) returning id", [org, leadId]);
    await db.query("insert into mensagens (conversa_id, org_id, direcao, texto, criado_em) values ($1, $2, 'entrada', 'Oi, quero saber mais', now())", [c.id, org]);
  };

  it("lead que não respondeu: o pacote fecha pronto SÓ com o relatório, sem pedido da Prancheta, e o material fica gravado", async () => {
    const leadId = await leadQualificado(ORG_A, DONO_A, {}, false);
    const id = (await gerarPacote(deps(), ORG_A, leadId))!;
    const p = (await lerPacote(banco, ORG_A, id))!;
    expect(p).toMatchObject({ status: "pronto", site: null, demo: null });
    expect(p.etapas).toMatchObject({
      relatorio: { status: "pronto" }, proposta: { status: "apos_resposta", motivo: "site depois da resposta" },
      site: { status: "apos_resposta" }, demo: { status: "apos_resposta" },
    });
    expect(await pedidos(id)).toEqual([]);
    expect((await linhas<{ material: unknown }>("select material from hub_pacotes where id = $1", [id]))[0].material).not.toBeNull();
  });

  it("a mensagem de entrada do lead enfileira a Prancheta UMA vez; a Prancheta aprova e o pacote volta a pronto com o site", async () => {
    const leadId = await leadQualificado(ORG_A, DONO_A, {}, false);
    const id = (await gerarPacote(deps(), ORG_A, leadId))!;
    await respondeu(ORG_A, leadId);
    await respondeu(ORG_A, leadId);
    const p = (await lerPacote(banco, ORG_A, id))!;
    expect(p.status).toBe("aguardando_prancheta");
    expect(p.etapas).toMatchObject({ proposta: { status: "pronto" }, site: { status: "aguardando" }, demo: { status: "aguardando" } });
    expect(p.etapas.proposta).not.toHaveProperty("motivo");
    expect((await pedidos(id)).map((f) => f.status)).toEqual(["pendente"]);
    await pelaPrancheta(id);
    expect((await lerPacote(banco, ORG_A, id))!).toMatchObject({ status: "pronto", etapas: { site: { status: "pronto" } } });
  });

  it("a etapa que passa a `respondeu` (botão ou à mão) também enfileira; lead de outra organização não mexe no pacote", async () => {
    const leadId = await leadQualificado(ORG_A, DONO_A, {}, false);
    const id = (await gerarPacote(deps(), ORG_A, leadId))!;
    expect(await linhas("select public.hub_pacote_apos_resposta_enfileirar($1, $2) as n", [ORG_B, leadId])).toEqual([{ n: 0 }]);
    expect((await lerPacote(banco, ORG_A, id))!.status).toBe("pronto");
    await db.query("update crm_leads set stage_key = 'respondeu' where id = $1", [leadId]);
    expect((await lerPacote(banco, ORG_A, id))!.status).toBe("aguardando_prancheta");
    expect((await pedidos(id)).map((f) => f.status)).toEqual(["pendente"]);
  });

  it("a migração tira da fila quem não respondeu (motivo, nada apagado, sem pedido novo) e mantém quem respondeu", async () => {
    const calado = await leadQualificado(ORG_A, DONO_A, {}, false);
    const falou = await leadQualificado(ORG_A, DONO_A, {}, false);
    const [a, b] = [(await gerarPacote(deps(), ORG_A, calado))!, (await gerarPacote(deps(), ORG_A, falou))!];
    // o estado de antes da 20270144: os dois pacotes na fila da Prancheta, com o pedido pendente
    for (const id of [a, b]) {
      await db.query("update hub_pacotes set status = 'aguardando_prancheta', etapas = etapas || jsonb_build_object('site', jsonb_build_object('status', 'aguardando', 'tentativas', 1), 'demo', jsonb_build_object('status', 'aguardando', 'tentativas', 1), 'proposta', jsonb_build_object('status', 'pronto', 'tentativas', 1)) where id = $1", [id]);
      await db.query("select public.hub_pacote_prancheta_enfileirar($1, $2, lead_id) from hub_pacotes where id = $2", [ORG_A, id]);
    }
    await respondeu(ORG_A, falou);
    for (let i = 0; i < 2; i += 1) await db.exec(readFileSync(resolve(PASTA_MIGRACOES, MIGRACAO_APOS_RESPOSTA), "utf8"));
    const pa = (await lerPacote(banco, ORG_A, a))!;
    expect(pa.status).toBe("pronto");
    expect(pa.etapas).toMatchObject({ site: { status: "apos_resposta" }, demo: { status: "apos_resposta" }, proposta: { status: "apos_resposta" } });
    expect(pa.etapas.site.motivo).toMatch(/ainda não respondeu/);
    const fa = await pedidos(a);
    expect(fa.map((f) => f.status)).toEqual(["cancelada"]);
    expect(String(fa[0].contexto.motivo_fim)).toMatch(/ainda não respondeu/);
    expect((await lerPacote(banco, ORG_A, b))!.status).toBe("aguardando_prancheta");
    expect((await pedidos(b)).map((f) => f.status)).toEqual(["pendente"]);
    // a resposta que chega depois devolve o pacote à fila
    await respondeu(ORG_A, calado);
    expect((await lerPacote(banco, ORG_A, a))!.status).toBe("aguardando_prancheta");
    expect((await pedidos(a)).map((f) => f.status)).toEqual(["cancelada", "pendente"]);
  });

  it("as funções novas só executam pela service role", async () => {
    const r = await linhas<{ proname: string; acl: string }>(
      "select p.proname, coalesce(p.proacl::text, '') as acl from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'hub_pacote_%apos_resposta%' or p.proname = 'hub_pacote_lead_respondeu'");
    expect(r.length).toBe(6);
    for (const f of r) expect(f.acl, f.proname).not.toMatch(/(^|[{,])(authenticated|anon)?=X/);
  });
});

describe("pacote-dispara-so-qualificado", () => {
  it("a regra pura: basta estar qualificado; necessidade não é régua (decisão do dono, 24/11)", () => {
    expect(deveGerarPacote({ qualificado: true })).toBe(true);
    expect(deveGerarPacote({ qualificado: false })).toBe(false);
    expect(deveGerarPacote({})).toBe(false);
  });

  it("lead não qualificado, de outra organização ou inexistente não ganha pacote", async () => {
    const naoTriado = await lead(ORG_A, DONO_A);
    const deB = await leadQualificado(ORG_B, DONO_B);
    expect(await gerarPacote(deps(), ORG_A, naoTriado)).toBeNull();
    // descartado também tem decisão de triagem valendo: o que conta é a decisão ser `qualificado`
    const descartado = await lead(ORG_A, DONO_A);
    expect(await descartar(ctx(ORG_A, DONO_A), descartado, null)).toMatchObject({ ok: true });
    expect(await gerarPacote(deps(), ORG_A, descartado)).toBeNull();
    expect(await gerarPacote(deps(), ORG_A, deB)).toBeNull();
    expect(await gerarPacote(deps(), ORG_A, "a9000000-0000-4000-8000-0000000000a9")).toBeNull();
    expect(await gerarPacote(deps(), ORG_A, "não é uuid")).toBeNull();
    expect(await linhas("select 1 from hub_pacotes where lead_id = any($1)", [[naoTriado, deB]])).toHaveLength(0);
  });

  it("triagem desfeita deixa de valer como qualificado", async () => {
    const id = await leadQualificado();
    await db.query(
      `insert into crm_events (org_id, user_id, lead_id, tipo, texto, dados)
       select org_id, user_id, lead_id, 'triagem_desfeita', '', jsonb_build_object('desfaz', id::text) from crm_events where lead_id = $1 and tipo = 'triagem_prospeccao'`, [id]);
    expect(await gerarPacote(deps(), ORG_A, id)).toBeNull();
  });

  it("evento `triagem_desfeita` de outro lead ou de outra organização não desfaz a qualificação", async () => {
    // um caso por lead: o banco aceita um só `triagem_desfeita` por decisão (crm_events_triagem_desfeita_uidx)
    const casos: [string, string, string][] = [[ORG_A, DONO_A, await lead(ORG_A, DONO_A)], [ORG_B, DONO_B, await lead(ORG_B, DONO_B)]];
    for (const [org, user, alvo] of casos) {
      const id = await leadQualificado();
      await db.query(
        `insert into crm_events (org_id, user_id, lead_id, tipo, texto, dados)
         select $2, $3, $4, 'triagem_desfeita', '', jsonb_build_object('desfaz', id::text) from crm_events where lead_id = $1 and tipo = 'triagem_prospeccao'`, [id, org, user, alvo]);
      expect(await gerarPacote(deps(), ORG_A, id), org).not.toBeNull();
    }
  });

  it("pacote-so-nasce-para-lead-elegivel", async () => {
    const id = await leadQualificado();
    const lidos: string[] = [];
    const com = (e: { elegivel: boolean; faltam: ("whatsapp" | "email" | "site" | "rede")[] } | null): DepsDoPacote => ({
      ...deps(), elegibilidade: async (org, lead) => { lidos.push(`${org}:${lead}`); return e; },
    });
    const antes = chamadas.filter((f) => f === "hub_pacote_abrir").length;
    expect(await gerarPacote(com({ elegivel: false, faltam: ["email"] }), ORG_A, id)).toBeNull();
    expect(await gerarPacote(com(null), ORG_A, id)).toBeNull();
    expect(chamadas.filter((f) => f === "hub_pacote_abrir").length).toBe(antes);
    expect(await linhas("select 1 from hub_pacotes where lead_id = $1", [id])).toHaveLength(0);
    expect(lidos).toEqual([`${ORG_A}:${id}`, `${ORG_A}:${id}`]);
    expect(await gerarPacote(com({ elegivel: true, faltam: [] }), ORG_A, id)).not.toBeNull();
    expect(await gerarPacote(deps(), ORG_A, await leadQualificado())).not.toBeNull();
  });

  it("Etapa 2: o Worker não escreve demo nem site; junta o material do lead, grava no pacote e espera a Prancheta", async () => {
    const leadId = await leadQualificado();
    const id = await gerarPacote(deps(), ORG_A, leadId);
    const p = await lerPacote(banco, ORG_A, id!);
    expect(p).toMatchObject({ status: "aguardando_prancheta", site: null, demo: null });
    expect(p!.etapas.site).toMatchObject({ status: "aguardando", motivo: ESCRITA_PELA_PRANCHETA });
    expect(p!.etapas.demo).toMatchObject({ status: "aguardando", motivo: ESCRITA_PELA_PRANCHETA });
    const [{ material }] = await linhas<{ material: Record<string, unknown> }>("select material from hub_pacotes where id = $1", [id]);
    expect(lerMaterial(material)).not.toBeNull();
    // cadastro e os achados MEDIDOS/observados, com fonte; a bio deste lead tem telefone, então fica de fora inteira
    expect(material).toMatchObject({ empresa: expect.stringContaining("Marmoraria Exemplo"), bio: null });
    expect((material.relatorio as { achados: { titulo: string }[] }).achados.map((a) => a.titulo)).toEqual(NECESSIDADES.map((n) => n.titulo));
    expect(temContato(JSON.stringify(material))).toBe(false);
    // o pedido da Prancheta está na fila do daemon
    expect(await linhas("select 1 from hub_fila_agente where fio = $1 and status = 'pendente'", [`prancheta:${id}`])).toHaveLength(1);
  });

  it("o material junta o site PRÓPRIO lido e os concorrentes; leitura que falha não derruba o pacote", async () => {
    const lidos: string[] = [];
    const comLeitura: DepsDoPacote = { ...deps(),
      lerSiteDoLead: async (url) => { lidos.push(url); return { fonte: url, secoes: [{ titulo: "Serviços", itens: ["Bancadas de cozinha"], paragrafos: ["Ligue (47) 99999-0000"] }] }; },
      concorrentes: async () => [{ nome: "Pedras do Vale", url: "https://pedrasdovale.com.br" }] };
    const id = await gerarPacote(comLeitura, ORG_A, await leadQualificado());
    const [{ material }] = await linhas<{ material: { siteDoLead: { trechos: string[] }; concorrentes: unknown[] } }>("select material from hub_pacotes where id = $1", [id]);
    expect(lidos).toHaveLength(1);
    expect(material.siteDoLead.trechos).toEqual(["Serviços", "Bancadas de cozinha"]);
    expect(material.concorrentes).toEqual([{ nome: "Pedras do Vale", url: "https://pedrasdovale.com.br" }]);
    const caiu: DepsDoPacote = { ...deps(), lerSiteDoLead: async () => { throw new Error("fora do ar"); }, concorrentes: async () => { throw new Error("overpass"); } };
    const p = await lerPacote(banco, ORG_A, (await gerarPacote(caiu, ORG_A, await leadQualificado()))!);
    expect(p!.status).toBe("aguardando_prancheta");
  });

  it("site cadastrado que não é próprio (link na bio) não é lido para o material", async () => {
    const lidos: string[] = [];
    const comLeitura: DepsDoPacote = { ...deps(), lerSiteDoLead: async (url) => { lidos.push(url); return null; } };
    await gerarPacote(comLeitura, ORG_A, await leadQualificado(ORG_A, DONO_A, { site_tipo: "link_bio" }));
    expect(lidos).toEqual([]);
  });

  it("qualificado com necessidade grave gera o pacote: as quatro peças prontas, relatório e proposta em rascunho, sem texto nenhum (a Helena escreve)", async () => {
    const leadId = await leadQualificado();
    const id = await gerarPacote(deps(), ORG_A, leadId);
    const p = await lerPacote(banco, ORG_A, id!);
    expect(p).toMatchObject({ status: "aguardando_prancheta", lead_id: leadId, erros: [] });
    expect(p!.etapas).toMatchObject({
      relatorio: { status: "pronto", tentativas: 1 },
      proposta: { status: "pronto", tentativas: 1 },
      demo: { status: "aguardando", tentativas: 1, em: AGORA.toISOString() },
      site: { status: "aguardando", tentativas: 1 },
    });
    // as duas peças internas existem no banco do Hub, em RASCUNHO e sem token: o pacote guarda só o id
    const [rel] = await linhas<{ id: string; status: string; token: string | null; criado_por: string }>("select id, status, token, criado_por from crm_relatorios where org_id = $1 and lead_id = $2", [ORG_A, leadId]);
    const [prop] = await linhas<{ id: string; status: string; token: string | null; autor: string }>("select id, status, token, autor from crm_propostas where org_id = $1 and lead_id = $2", [ORG_A, leadId]);
    expect(rel).toEqual({ id: p!.relatorio_id, status: "rascunho", token: null, criado_por: AUTOR_DO_PACOTE });
    expect(prop).toEqual({ id: p!.proposta_id, status: "rascunho", token: null, autor: AUTOR_DO_PACOTE });
    // demo e site: a Prancheta os escreve; o pacote só fica pronto depois que ela aprova
    expect(p!.demo).toBeNull();
    expect(p!.site).toBeNull();
    // NADA produzido por código (decisão do dono, 25/11): o pacote fecha sem texto, nem no WhatsApp nem nos outros canais;
    // quem escreve é a Helena, no ciclo do piloto
    expect(p!.rascunho).toBeNull();
    expect(await linhas("select rascunho, rascunhos from hub_pacotes where id = $1", [id])).toEqual([{ rascunho: null, rascunhos: null }]);
    // o telefone e o e-mail do lead (coluna e bio) não chegam a nenhuma peça
    expect(temContato(JSON.stringify([p!.demo, p!.site]))).toBe(false);
    expect(JSON.stringify(p)).not.toContain("99999");
    expect(JSON.stringify(p)).not.toContain("contato@");
  });
});

describe("as peças internas do pacote (proposta e relatório)", () => {
  type DocProposta = { diagnostico: { titulo: string; evidencia: string; fonte: string }[]; escopo: { nome: string; entregaveis: string[] }[]; investimento: { itens: unknown[]; condicoes: string }; prazo: string; provas: unknown[] };
  const proposta = async (leadId: string) =>
    linhas<{ id: string; versao: number; status: string; autor: string; doc: DocProposta }>("select id, versao, status, autor, doc from crm_propostas where lead_id = $1 order by versao", [leadId]);
  const GRAVE = NECESSIDADES[0];

  it("a proposta do pacote é o CONTÊINER em rascunho: diagnóstico observado, escopo vazio (a IA o escreve na Prancheta), nada de preço", async () => {
    const leadId = await leadQualificado();
    await gerarPacote(deps(), ORG_A, leadId);
    const [p, ...outras] = await proposta(leadId);
    expect(outras).toEqual([]);
    expect(p).toMatchObject({ versao: 1, status: "rascunho" });
    expect(p.doc.diagnostico.map((a) => a.titulo)).toEqual([GRAVE.titulo, NECESSIDADES[1].titulo]);
    expect(p.doc.escopo).toEqual([]);
    expect(p.doc.investimento).toEqual({ itens: [], condicoes: "" });
    expect(p.doc.provas).toEqual([]);
    expect(p.doc.prazo).toBe("A definir");
  });

  it("necessidade grave com telefone não entra no escopo: a proposta sai sem escopo (pendência de gente) e o pacote segue (24/11)", async () => {
    // antes: proposta sem escopo era recusada 3 vezes e o pacote falhava; o dono decidiu que falta de necessidade não descarta
    const comTelefone = [{ ...GRAVE, evidencia: "o perfil manda ligar para (47) 99999-0000 em todo comentário" }, NECESSIDADES[1]];
    const leadId = await leadQualificado(ORG_A, DONO_A, { sinais: JSON.stringify({ necessidades: comTelefone, perfil: "empresa_local" }) });
    const p = await lerPacote(banco, ORG_A, (await gerarPacote(deps(), ORG_A, leadId))!);
    expect(p!.etapas.proposta).toMatchObject({ status: "pronto", tentativas: 1 });
    expect(p!.erros.filter((e) => e.startsWith("proposta tentativa"))).toEqual([]);
    const [doc] = await proposta(leadId);
    expect(doc.doc.escopo).toEqual([]);
    expect(JSON.stringify(doc.doc)).not.toMatch(/99999/);
    expect(await proposta(leadId)).toHaveLength(1);
  });

  it("refazer não duplica: a proposta e o relatório do pacote são reusados", async () => {
    let n = 0;
    const caiDepois: GeradorDeEtapa = async (e) => { const r = await GERADORES_PADRAO.proposta(e); n += 1; if (n === 1) throw new Error("caiu depois de gravar"); return r; };
    const leadId = await leadQualificado();
    const id = (await gerarPacote(deps({ proposta: caiDepois, relatorio: () => { throw new Error("fora do ar"); } }), ORG_A, leadId))!;
    const refeito = await refazerEtapa(deps(), ORG_A, id, "relatorio");
    expect(refeito).toMatchObject({ status: "aguardando_prancheta" });
    expect(await proposta(leadId)).toHaveLength(1);
    expect(await linhas("select 1 from crm_relatorios where lead_id = $1", [leadId])).toHaveLength(1);
  });

  it("proposta que já existe para o lead (feita por gente) é reusada sem ser tocada", async () => {
    const leadId = await leadQualificado();
    const doc = { versao: 1, titulo: "Proposta escrita à mão", para: { empresa: "Marmoraria Exemplo" }, diagnostico: [], escopo: [], investimento: { itens: [], condicoes: "" }, prazo: "A definir", provas: [], validadeDias: 15 };
    const [{ id: feita }] = await linhas<{ id: string }>("insert into crm_propostas (org_id, lead_id, versao, status, doc, autor) values ($1, $2, 1, 'rascunho', $3::jsonb, 'gente@a.test') returning id", [ORG_A, leadId, JSON.stringify(doc)]);
    const p = await lerPacote(banco, ORG_A, (await gerarPacote(deps(), ORG_A, leadId))!);
    expect(p).toMatchObject({ status: "aguardando_prancheta", proposta_id: feita });
    expect(await proposta(leadId)).toMatchObject([{ id: feita, autor: "gente@a.test", doc: { titulo: "Proposta escrita à mão", escopo: [] } }]);
  });

  it("banco do Hub desligado (produção de hoje): a peça falha com o motivo escrito, não finge pronto nem espera calada", async () => {
    const desligado = geradoresPadrao(() => { throw new Error("banco do Hub não configurado"); }, SEM_REDE);
    const p = await lerPacote(banco, ORG_A, (await gerarPacote(deps({ relatorio: desligado.relatorio, proposta: desligado.proposta }), ORG_A, await leadQualificado()))!);
    expect(p).toMatchObject({ status: "falhou", relatorio_id: null, proposta_id: null });
    expect(p!.erros).toContain("relatorio tentativa 3: banco do Hub não configurado");
    expect(p!.etapas.demo.status).toBe("aguardando");
  });

  it("pronto exige relatório e proposta prontos: `aguardando` nessas duas é falha da peça", async () => {
    const aguarda: GeradorDeEtapa = () => ({ status: "aguardando", motivo: "teste" });
    const p = await lerPacote(banco, ORG_A, (await gerarPacote(deps({ relatorio: aguarda }), ORG_A, await leadQualificado()))!);
    expect(p).toMatchObject({ status: "falhou", rascunho: null });
    expect(p!.etapas.relatorio).toMatchObject({ status: "falhou", tentativas: 3 });
    expect(p!.erros.at(-1)).toMatch(/^relatorio tentativa 3: .*obrigatória.*teste/);
    const e = (status: string) => ({ status, tentativas: 1 }) as never;
    expect(statusPelasEtapas({ relatorio: e("aguardando"), proposta: e("pronto"), demo: e("pronto"), site: e("pronto") }).status).toBe("falhou");
    expect(statusPelasEtapas({ relatorio: e("pronto"), proposta: e("pronto"), demo: e("pronto"), site: e("aguardando") }).status).toBe("pronto");
    expect(statusPelasEtapas({ relatorio: e("pronto"), proposta: e("pronto"), demo: e("aguardando"), site: e("pronto") }).status).toBe("pronto");
  });
});

describe("as deps do pacote", () => {
  it("sem APP_URL a origem do dash cai na de produção, nunca em caminho relativo", () => {
    const antes = process.env.APP_URL;
    try {
      delete process.env.APP_URL;
      expect(depsDoPacote(banco).urlBase).toMatch(/^https:\/\//);
      process.env.APP_URL = "";
      expect(depsDoPacote(banco).urlBase).toMatch(/^https:\/\//);
      process.env.APP_URL = "https://dash.exemplo.test/";
      expect(depsDoPacote(banco).urlBase).toBe("https://dash.exemplo.test");
    } finally {
      if (antes === undefined) delete process.env.APP_URL; else process.env.APP_URL = antes;
    }
  });
  it("depsDoPacote liga a elegibilidade à leitura real do lead", async () => {
    const consultas: [string, string][] = [];
    const filtros: Record<string, string> = {};
    const consulta = {
      eq(coluna: string, valor: string) { filtros[coluna] = valor; return consulta; },
      maybeSingle: async () => ({ data: { whatsapp_verificado_em: "2026-11-20T10:00:00Z", email: "a@b.co", site_url: "https://loja.com.br", instagram: "@loja" }, error: null }),
    };
    const fake = {
      rpc: banco.rpc.bind(banco),
      from(tabela: string) { consultas.push([tabela, ""]); return { select(colunas: string) { consultas[consultas.length - 1][1] = colunas; return consulta; } }; },
    };
    const deps = depsDoPacote(fake);
    const ORG = "a0000000-0000-4000-8000-00000000000a";
    const LEAD = "c0000000-0000-4000-8000-0000000000c1";
    expect(await deps.elegibilidade!(ORG, LEAD)).toEqual({ elegivel: true, faltam: [] });
    expect(consultas[0][0]).toBe("crm_leads");
    expect(filtros).toEqual({ org_id: ORG, id: LEAD });
  });
});

describe("pacote-falha-registra-erros-e-refaz-3x", () => {
  it("demonstração e site (da Prancheta) tentam 1 vez no Worker: a falha anexa o erro, a etapa e o pacote falham; as outras peças seguem", async () => {
    let tentativas = 0;
    const demo: GeradorDeEtapa = () => { tentativas += 1; throw new Error(`gerador da demo caiu (${tentativas})`); };
    const id = await gerarPacote(deps({ demo }), ORG_A, await leadQualificado());
    const p = await lerPacote(banco, ORG_A, id!);
    expect(tentativas).toBe(1);
    expect(p).toMatchObject({ status: "falhou", rascunho: null, demo: null });
    expect(p!.erros).toEqual(["demo tentativa 1: gerador da demo caiu (1)"]);
    expect(p!.etapas.demo).toMatchObject({ status: "falhou", tentativas: 1, erro: "gerador da demo caiu (1)" });
    expect(p!.etapas.site.status).toBe("aguardando");
    // pacote que falhou não tem página pública
    expect(await lerPacotePublico(banco, p!.token)).toBeNull();
  });

  it("peça interna que passa na segunda tentativa fica pronta, com o erro registrado", async () => {
    let n = 0;
    const relatorio: GeradorDeEtapa = (e) => { n += 1; if (n === 1) throw new Error("tropeço"); return GERADORES_PADRAO.relatorio(e); };
    const p = await lerPacote(banco, ORG_A, (await gerarPacote(deps({ relatorio }), ORG_A, await leadQualificado()))!);
    expect(p).toMatchObject({ status: "aguardando_prancheta", erros: ["relatorio tentativa 1: tropeço"] });
    expect(p!.etapas.relatorio).toMatchObject({ status: "pronto", tentativas: 2 });
  });

  it("refazer a peça zera as tentativas, roda de novo e recalcula o status", async () => {
    const quebrado: GeradorDeEtapa = () => { throw new Error("fora do ar"); };
    const id = (await gerarPacote(deps({ demo: quebrado }), ORG_A, await leadQualificado()))!;
    expect((await lerPacote(banco, ORG_A, id))!.status).toBe("falhou");

    // refazer com o gerador ainda quebrado: mais 1 tentativa (a demo tenta 1 vez), mais 1 erro, continua falhou
    const ainda = await refazerEtapa(deps({ demo: quebrado }), ORG_A, id, "demo");
    expect(ainda).toMatchObject({ status: "falhou" });
    expect(ainda!.erros).toHaveLength(2);
    expect(ainda!.etapas.demo).toMatchObject({ status: "falhou", tentativas: 1 });

    const refeito = await refazerEtapa(deps(), ORG_A, id, "demo");
    expect(refeito).toMatchObject({ status: "aguardando_prancheta" });
    expect(refeito!.etapas.demo).toMatchObject({ status: "aguardando", tentativas: 1, motivo: ESCRITA_PELA_PRANCHETA });
    expect(refeito!.etapas.demo.erro).toBeUndefined();
    expect(refeito!.demo).toBeNull();
    expect(refeito!.rascunho).toBeNull();
    expect(refeito!.erros).toHaveLength(2); // o histórico fica
  });

  it("refazer não atravessa organização nem aceita etapa desconhecida", async () => {
    const id = (await gerarPacote(deps(), ORG_A, await leadQualificado()))!;
    expect(await refazerEtapa(deps(), ORG_B, id, "demo")).toBeNull();
    await expect(refazerEtapa(deps(), ORG_A, id, "enviar" as Etapa)).rejects.toThrow(/etapa/);
  });

  it("com relatório e proposta prontos o pacote SEMPRE vai à Prancheta: ela escreve demo e site", async () => {
    const p = await lerPacote(banco, ORG_A, (await gerarPacote(deps(), ORG_A, await leadQualificado()))!);
    expect(p).toMatchObject({ status: "aguardando_prancheta", demo: null, site: null });
    expect(p!.etapas).toMatchObject({ relatorio: { status: "pronto" }, proposta: { status: "pronto" }, demo: { status: "aguardando" }, site: { status: "aguardando" } });
  });
});

describe("falha fora do gerador", () => {
  /** Banco que devolve erro na n-ésima chamada de `fn` (o resto passa direto). */
  function bancoQueCai(fn: string, naChamada: number): BancoDosPacotes {
    let n = 0;
    return { rpc: (f, args) => (f === fn && (n += 1) === naChamada ? Promise.resolve({ data: null, error: { message: "tempo esgotado" } }) : banco.rpc(f, args)) };
  }
  async function envelhecer(id: string) {
    await db.exec("alter table hub_pacotes disable trigger hub_pacotes_atualizado_em");
    await db.query("update hub_pacotes set atualizado_em = now() - interval '11 minutes' where id = $1", [id]);
    await db.exec("alter table hub_pacotes enable trigger hub_pacotes_atualizado_em");
  }

  it("banco que cai no meio: o pacote fica `falhou` com o erro registrado, e refazer uma peça roda também as que ficaram para trás", async () => {
    const leadId = await leadQualificado();
    await expect(gerarPacote({ ...deps(), banco: bancoQueCai("hub_pacote_etapa", 2) }, ORG_A, leadId)).rejects.toThrow(/tempo esgotado/);
    const [{ id }] = await linhas<{ id: string }>("select id from hub_pacotes where lead_id = $1", [leadId]);
    const p = await lerPacote(banco, ORG_A, id);
    expect(p!.status).toBe("falhou");
    expect(p!.erros.at(-1)).toMatch(/^orquestrador: .*tempo esgotado/);
    const refeito = await refazerEtapa(deps(), ORG_A, id, "relatorio");
    expect(refeito).toMatchObject({ status: "aguardando_prancheta" });
    expect(refeito!.etapas).toMatchObject({ relatorio: { status: "pronto" }, proposta: { status: "pronto" }, demo: { status: "aguardando" }, site: { status: "aguardando" } });
  });

  it("pacote parado em `gerando` (instância morreu) é retomado na chamada seguinte, só depois de 10 minutos", async () => {
    const leadId = await leadQualificado();
    // simula a morte: o banco cai em toda gravação a partir da demo, inclusive no fechamento de melhor esforço
    let n = 0;
    const morre: BancoDosPacotes = { rpc: (f, a) => (f !== "hub_pacote_lead" && f !== "hub_pacote_abrir" && (n += 1) > 4 ? Promise.resolve({ data: null, error: { message: "sem rede" } }) : banco.rpc(f, a)) };
    await expect(gerarPacote({ ...deps(), banco: morre }, ORG_A, leadId)).rejects.toThrow(/sem rede/);
    const [{ id }] = await linhas<{ id: string }>("select id from hub_pacotes where lead_id = $1", [leadId]);
    expect((await lerPacote(banco, ORG_A, id))!.status).toBe("gerando");

    // recente: outra execução pode estar viva, então não retoma nem deixa refazer
    expect(await gerarPacote(deps(), ORG_A, leadId)).toBe(id);
    expect((await lerPacote(banco, ORG_A, id))!.status).toBe("gerando");
    await expect(refazerEtapa(deps(), ORG_A, id, "demo")).rejects.toThrow(PacoteEmGeracao);

    await envelhecer(id);
    expect(await gerarPacote(deps(), ORG_A, leadId)).toBe(id);
    const p = await lerPacote(banco, ORG_A, id);
    expect(p).toMatchObject({ status: "aguardando_prancheta" });
    expect(p!.etapas).toMatchObject({ demo: { status: "aguardando" }, site: { status: "aguardando" } });
    expect(p!.rascunho).toBeNull();
  });

  it("refazer enquanto o pacote gera (duplo clique) é recusado; parado há mais de 10 minutos, aceita", async () => {
    const id = (await gerarPacote(deps(), ORG_A, await leadQualificado()))!;
    await banco.rpc("hub_pacote_fechar", { p_org: ORG_A, p_id: id, p_status: "gerando", p_rascunho: null });
    await expect(refazerEtapa(deps(), ORG_A, id, "site")).rejects.toThrow(PacoteEmGeracao);
    await envelhecer(id);
    expect(await refazerEtapa(deps(), ORG_A, id, "site")).toMatchObject({ status: "aguardando_prancheta" });
  });

  it("refazer só existe para peça que falhou ou pacote parado: pacote pronto não é reaberto nem perde o rascunho", async () => {
    const id = (await gerarPacote(deps(), ORG_A, await leadQualificado()))!;
    await pelaPrancheta(id);
    const antes = await lerPacote(banco, ORG_A, id);
    expect(antes).toMatchObject({ status: "pronto" });
    await expect(refazerEtapa(deps(), ORG_A, id, "demo")).rejects.toThrow(PacoteNaoRefazivel);
    expect(await lerPacote(banco, ORG_A, id)).toMatchObject({ status: "pronto", rascunho: antes!.rascunho });

    // num pacote que falhou, a peça que está pronta também não se refaz: só a que falhou
    const falho = (await gerarPacote(deps({ demo: () => { throw new Error("fora do ar"); } }), ORG_A, await leadQualificado()))!;
    await expect(refazerEtapa(deps(), ORG_A, falho, "site")).rejects.toThrow(PacoteNaoRefazivel);
    expect(await refazerEtapa(deps(), ORG_A, falho, "demo")).toMatchObject({ status: "aguardando_prancheta" });
  });

  it("o histórico de erros guarda só os 30 mais recentes", async () => {
    const id = (await gerarPacote(deps(), ORG_A, await leadQualificado()))!;
    for (let i = 1; i <= 35; i += 1) {
      await banco.rpc("hub_pacote_etapa", { p_org: ORG_A, p_id: id, p_etapa: "demo", p_estado: { status: "gerando", tentativas: 1 }, p_erro: `erro ${i}` });
    }
    await banco.rpc("hub_pacote_fechar", { p_org: ORG_A, p_id: id, p_status: "falhou", p_rascunho: null, p_erro: "erro 36" });
    const p = await lerPacote(banco, ORG_A, id);
    expect(p!.erros).toHaveLength(30);
    expect([p!.erros[0], p!.erros.at(-1)]).toEqual(["erro 7", "erro 36"]);
  });
});

describe("idempotência", () => {
  it("chamar duas vezes para o mesmo lead devolve o mesmo pacote e não gera de novo", async () => {
    const leadId = await leadQualificado();
    let vezes = 0;
    const site: GeradorDeEtapa = (e) => { vezes += 1; return GERADORES_PADRAO.site(e); };
    const a = await gerarPacote(deps({ site }), ORG_A, leadId);
    const b = await gerarPacote(deps({ site }), ORG_A, leadId);
    expect(b).toBe(a);
    expect(vezes).toBe(1);
    expect(await linhas("select 1 from hub_pacotes where lead_id = $1", [leadId])).toHaveLength(1);
  });

  // Não prova a trava do banco: o PGlite tem uma conexão só e serializa as duas. A trava (`for update` + índice único
  // parcial) é conferida pelo teste seguinte; este mede que a segunda chamada não roda as etapas de novo.
  it("duas chamadas disparadas juntas devolvem o mesmo pacote e geram uma vez", async () => {
    const leadId = await leadQualificado();
    const [a, b] = await Promise.all([gerarPacote(deps(), ORG_A, leadId), gerarPacote(deps(), ORG_A, leadId)]);
    expect(a).toBe(b);
    expect(await linhas("select 1 from hub_pacotes where lead_id = $1", [leadId])).toHaveLength(1);
  });

  it("o banco recusa o segundo pacote vivo do mesmo lead", async () => {
    const leadId = await leadQualificado();
    await gerarPacote(deps(), ORG_A, leadId);
    expect(await recusa("insert into hub_pacotes (org_id, lead_id) values ($1, $2)", [ORG_A, leadId])).toBe(true);
  });
});

describe("pacote-nunca-envia", () => {
  it("gerar e refazer não gravam `enviado`, não criam evento de envio, não tocam em canal nem fila, e não publicam proposta nem relatório", async () => {
    escritasDasPecas.length = 0;
    rpcsDasPecas.length = 0;
    const antes = await linhas<{ fila: number; mensagens: number }>(
      "select (select count(*)::int from canais_fila) as fila, (select count(*)::int from crm_events where tipo not in ('triagem_prospeccao')) as mensagens");
    chamadas.length = 0;
    const leadId = await leadQualificado(ORG_A, DONO_A, {}, false);
    const id = (await gerarPacote(deps({ site: () => { throw new Error("fora do ar"); } }), ORG_A, leadId))!;
    await refazerEtapa(deps(), ORG_A, id, "site");
    const p = await lerPacote(banco, ORG_A, id);
    expect(p).toMatchObject({ status: "pronto", enviado_em: null, enviado_por: null });
    expect(await linhas("select 1 from hub_pacotes where status = 'enviado'")).toHaveLength(0);
    expect(await linhas("select tipo from crm_events where lead_id = $1 and tipo <> 'triagem_prospeccao'", [leadId])).toEqual([]);
    expect(await linhas("select 1 from crm_events where tipo = 'enviado'")).toHaveLength(0);
    const lido = await linhas<{ contatado_em: unknown; stage_key: string }>("select contatado_em, stage_key from crm_leads where id = $1", [leadId]);
    expect(lido[0]).toEqual({ contatado_em: null, stage_key: "novo" });
    const depois = await linhas("select (select count(*)::int from canais_fila) as fila, (select count(*)::int from crm_events where tipo not in ('triagem_prospeccao')) as mensagens");
    expect(depois).toEqual(antes);
    // a geração só conversa com as funções do pacote (e a triagem do preparo do teste)
    expect([...new Set(chamadas)].filter((f) => !f.startsWith("hub_pacote") && f !== "hub_descobrir_triar")).toEqual([]);
    // NUNCA PUBLICA: as peças internas nascem e ficam em rascunho, sem token, e nenhum SQL das peças escreve status de publicação
    expect(await linhas("select status, token, publicada_em from crm_propostas where lead_id = $1", [leadId])).toEqual([{ status: "rascunho", token: null, publicada_em: null }]);
    expect(await linhas("select status, token, publicado_em from crm_relatorios where lead_id = $1", [leadId])).toEqual([{ status: "rascunho", token: null, publicado_em: null }]);
    expect(escritasDasPecas.length).toBeGreaterThan(0);
    // nenhuma função de publicar ou pedir revisão é chamada, e toda escrita é em proposta ou relatório, sem status de publicação nem token
    expect(rpcsDasPecas.filter((f) => /publicar|pedir_revisao/.test(f))).toEqual([]);
    expect(escritasDasPecas.every((e) => ["crm_propostas", "crm_relatorios"].includes(e.tabela))).toBe(true);
    expect(escritasDasPecas.filter((e) => e.dados.token !== undefined || e.dados.publicada_em !== undefined || e.dados.publicado_em !== undefined || (e.dados.status !== undefined && e.dados.status !== "rascunho"))).toEqual([]);
  });

  it("o código das peças internas só enxerga o que cria e atualiza rascunho: `publicar` não está ao alcance", () => {
    const fonte = readFileSync(resolve(__dirname, "pecas-internas.ts"), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    // acesso a método (`.publicar`) ou chave de `Pick` ("publicar"); a frase "antes de publicar." da validação não conta
    expect(fonte).not.toMatch(/[.'"`](publicar\w*|pedirRevisao|salvarRascunho)\b/);
    expect(fonte).toMatch(/"criarDoLead" \| "porId" \| "atualizarRascunho"/);
  });

  it("as funções de geração recusam o status `enviado`", async () => {
    const id = (await gerarPacote(deps(), ORG_A, await leadQualificado()))!;
    const r = await banco.rpc("hub_pacote_fechar", { p_org: ORG_A, p_id: id, p_status: "enviado", p_rascunho: null });
    expect(r.error?.message).toMatch(/ação humana/);
    const e = await banco.rpc("hub_pacote_etapa", { p_org: ORG_A, p_id: id, p_etapa: "demo", p_estado: { status: "enviado", tentativas: 1 } });
    expect(e.error?.message).toMatch(/estado desconhecido/);
    expect((await lerPacote(banco, ORG_A, id))!.status).toBe("aguardando_prancheta");
  });

  it("no banco, `enviado` exige quem enviou; e pacote enviado não é mais alterado pela geração", async () => {
    const id = (await gerarPacote(deps(), ORG_A, await leadQualificado()))!;
    expect(await recusa("update hub_pacotes set status = 'enviado' where id = $1", [id])).toBe(true);
    expect(await recusa("update hub_pacotes set status = 'enviado', enviado_em = now() where id = $1", [id])).toBe(true);
    // a ação humana (outra tarefa) grava os três juntos
    await db.query("update hub_pacotes set status = 'enviado', enviado_em = now(), enviado_por = $2 where id = $1", [id, DONO_A]);
    await expect(refazerEtapa(deps(), ORG_A, id, "demo")).rejects.toThrow(PacoteJaEnviado);
    const fechar = await banco.rpc("hub_pacote_fechar", { p_org: ORG_A, p_id: id, p_status: "falhou", p_rascunho: null });
    expect(fechar.data).toEqual([]);
    expect((await lerPacote(banco, ORG_A, id))!.status).toBe("enviado");
  });

  it("lead que já recebeu um pacote não ganha outro automático", async () => {
    const leadId = await leadQualificado();
    const id = (await gerarPacote(deps(), ORG_A, leadId))!;
    await db.query("update hub_pacotes set status = 'enviado', enviado_em = now(), enviado_por = $2 where id = $1", [id, DONO_A]);
    expect(await gerarPacote(deps(), ORG_A, leadId)).toBe(id);
    expect(await linhas("select 1 from hub_pacotes where lead_id = $1", [leadId])).toHaveLength(1);
  });
});

describe("isolamento entre organizações", () => {
  let pacoteA: string;
  let tokenA: string;
  beforeAll(async () => {
    pacoteA = (await gerarPacote(deps(), ORG_A, await leadQualificado()))!;
    tokenA = (await lerPacote(banco, ORG_A, pacoteA))!.token;
    // sem a Prancheta a página pública não abre (o site ainda não passou pela IA)
    expect(await lerPacotePublico(banco, tokenA)).toBeNull();
    await pelaPrancheta(pacoteA);
    await gerarPacote(deps(), ORG_B, await leadQualificado(ORG_B, DONO_B, { segmento: "clinicas" }));
  });

  it("o servidor só lê e lista pacotes da organização pedida", async () => {
    expect(await lerPacote(banco, ORG_B, pacoteA)).toBeNull();
    const deB = await listarPacotes(banco, ORG_B);
    expect(deB).toHaveLength(1);
    expect(deB[0].lead.segmento).toBe("clinicas");
    expect((await listarPacotes(banco, ORG_A)).some((p) => p.id === pacoteA)).toBe(true);
    expect((await listarPacotes(banco, ORG_A)).every((p) => p.lead.segmento === "servicos")).toBe(true);
  });

  it("RLS: membro da org B não lê pacote da A; membro da A lê (controle positivo); ninguém escreve pelo navegador", async () => {
    expect(await como(DONO_B, () => linhas("select id from hub_pacotes where id = $1", [pacoteA]))).toHaveLength(0);
    expect(await como(DONO_A, () => linhas("select id from hub_pacotes where id = $1", [pacoteA]))).toHaveLength(1);
    const leadLivre = await lead(ORG_A, DONO_A);
    expect(await como(DONO_A, () => recusa("insert into hub_pacotes (org_id, lead_id) values ($1, $2)", [ORG_A, leadLivre]))).toBe(true);
    expect(await como(DONO_A, () => recusa("update hub_pacotes set rascunho = 'x' where id = $1", [pacoteA]))).toBe(true);
    expect(await como(DONO_A, () => recusa("delete from hub_pacotes where id = $1", [pacoteA]))).toBe(true);
    for (const fn of ["hub_pacote_ler($1, $2)", "hub_pacote_abrir($1, $2)", "hub_pacote_lead($1, $2)"]) {
      expect(await como(DONO_B, () => recusa(`select * from ${fn}`, [ORG_A, pacoteA])), fn).toBe(true);
    }
    expect(await como(DONO_B, () => recusa("select * from hub_pacote_publico($1)", [tokenA]))).toBe(true);
  });

  it("pacote não aponta para lead nem proposta de outra organização", async () => {
    const leadB = await lead(ORG_B, DONO_B);
    expect(await recusa("insert into hub_pacotes (org_id, lead_id) values ($1, $2)", [ORG_A, leadB])).toBe(true);
    const proposta = await linhas<{ id: string }>("insert into crm_propostas (org_id, lead_id) values ($1, $2) returning id", [ORG_B, leadB]);
    expect(await recusa("update hub_pacotes set proposta_id = $2 where id = $1", [pacoteA, proposta[0].id])).toBe(true);
  });

  it("a função pública devolve só demo, site, nome e status, e só de pacote pronto ou enviado", async () => {
    const pub = await lerPacotePublico(banco, tokenA);
    expect(Object.keys(pub!).sort()).toEqual(["demo", "leadNome", "site", "status"]);
    expect(pub).toMatchObject({ status: "pronto", demo: { tipo: "agente_whatsapp" } });
    expect(await lerPacotePublico(banco, "token-que-nao-existe")).toBeNull();
    expect(await lerPacotePublico(banco, "")).toBeNull();
    for (const status of ["gerando", "falhou", "aguardando_prancheta", "revisar_humano"]) {
      await db.query("update hub_pacotes set status = $2 where id = $1", [pacoteA, status]);
      expect(await lerPacotePublico(banco, tokenA), status).toBeNull();
    }
    await db.query("update hub_pacotes set status = 'enviado', enviado_em = now(), enviado_por = $2 where id = $1", [pacoteA, DONO_A]);
    expect((await lerPacotePublico(banco, tokenA))?.status).toBe("enviado");
    // nome editado DEPOIS de pronto, com telefone: o número nunca chega à página (o nome vem do site gravado)
    await db.query("update crm_leads set nome = 'Marmoraria 47 99999-0000' where id = (select lead_id from hub_pacotes where id = $1)", [pacoteA]);
    expect((await lerPacotePublico(banco, tokenA))!.leadNome).not.toContain("99999");
  });
});

describe("o quadro", () => {
  it("lista com o lead, o perfil e os tipos de necessidade, e filtra por status, nicho, perfil e tipo", async () => {
    const todos = await listarPacotes(banco, ORG_A);
    expect(todos.length).toBeGreaterThan(3);
    expect(todos[0]).toMatchObject({ lead: { segmento: "servicos", cidade: "Joinville", uf: "SC", perfil: "empresa_local" }, necessidades: ["agente", "site_falha"] });
    expect(todos[0]).not.toHaveProperty("demo");
    expect(todos[0]).not.toHaveProperty("lead_sinais");
    const prontos = await listarPacotes(banco, ORG_A, { status: "pronto" });
    expect(prontos.length).toBeGreaterThan(0);
    expect(prontos.every((p) => p.status === "pronto")).toBe(true);
    // pronto: com o site que a Prancheta escreveu (Etapa 2) ou só com o relatório, site depois da resposta (20270144)
    expect(prontos.every((p) => p.temSite || p.etapas.site?.status === "apos_resposta")).toBe(true);
    expect(await listarPacotes(banco, ORG_A, { segmento: "clinicas" })).toEqual([]);
    expect(await listarPacotes(banco, ORG_A, { necessidade: "plataforma" })).toEqual([]);
    expect((await listarPacotes(banco, ORG_A, { necessidade: "agente" })).length).toBe(todos.length);
    expect(await listarPacotes(banco, ORG_A, { perfil: "infoprodutor_medio" })).toEqual([]);
    await expect(listarPacotes(banco, "não é uuid")).resolves.toEqual([]);
  });
});

describe("relatorio-mede-o-site", () => {
  const MEDIDAS: Medidas = {
    https: true, viewport: false, ttfb_ms: 100, compressao: true, titulo: "Loja", scripts_bloqueantes: 0, kb_rede: 20,
    cache_control: true, meta_description: true, og_image: true, imagens_sem_dimensao: 0, formulario: true, whatsapp: true,
  };
  const docDoRelatorio = async (id: string) => (await linhas<{ doc: Record<string, unknown> }>("select doc from crm_relatorios where id = $1", [id]))[0].doc;

  it("com site cadastrado, o rascunho do relatório leva a análise medida", async () => {
    const urls: string[] = [];
    const medir = async (url: string) => { urls.push(url); return analisar(MEDIDAS, url, AGORA.toISOString()); };
    const leadId = await leadQualificado();
    const id = await gerarPacote(deps({ relatorio: geradoresDasPecasInternas(clienteDasPecas, medir).relatorio }), ORG_A, leadId);
    const p = await lerPacote(banco, ORG_A, id!);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toMatch(/^https:\/\/www\.marmoraria-exemplo-\d+\.com\.br$/);
    expect((await docDoRelatorio(p!.relatorio_id!)).analise).toMatchObject({ versao: 1, url: urls[0] });
  });

  it("site_url sem esquema chega a medir com https://", async () => {
    const urls: string[] = [];
    const medir = async (url: string) => { urls.push(url); return analisar(MEDIDAS, url, AGORA.toISOString()); };
    const leadId = await leadQualificado(ORG_A, DONO_A, { site_url: "loja.example.com.br" });
    await gerarPacote(deps({ relatorio: geradoresDasPecasInternas(clienteDasPecas, medir).relatorio }), ORG_A, leadId);
    expect(urls).toEqual(["https://loja.example.com.br"]);
  });

  it("medição com erro: o relatório sai sem análise e a etapa fica pronta", async () => {
    const leadId = await leadQualificado();
    const id = await gerarPacote(deps({ relatorio: geradoresDasPecasInternas(clienteDasPecas, SEM_REDE).relatorio }), ORG_A, leadId);
    const p = await lerPacote(banco, ORG_A, id!);
    expect(p!.etapas.relatorio.status).toBe("pronto");
    expect("analise" in (await docDoRelatorio(p!.relatorio_id!))).toBe(false);
  });

  it("lead sem site não chama a medição", async () => {
    let chamadas = 0;
    const medir = async (url: string) => { chamadas += 1; return analisar(MEDIDAS, url, AGORA.toISOString()); };
    const leadId = await leadQualificado();
    await db.query("update crm_leads set site_url = null where id = $1", [leadId]);
    const id = await gerarPacote(deps({ relatorio: geradoresDasPecasInternas(clienteDasPecas, medir).relatorio }), ORG_A, leadId);
    expect((await lerPacote(banco, ORG_A, id!))!.etapas.relatorio.status).toBe("pronto");
    expect(chamadas).toBe(0);
  });
});

describe("pacote-para-qualquer-nicho (necessidades da análise medida)", () => {
  // o lead da prova de 23/11: advocacia, sem `sinais.necessidades` (a prospecção só as grava para os segmentos de software)
  const RUINS: Medidas = {
    https: true, viewport: true, ttfb_ms: 3300, compressao: false, titulo: "Escritório", scripts_bloqueantes: 0, kb_rede: 20,
    cache_control: true, meta_description: true, og_image: false, imagens_sem_dimensao: 0, formulario: true, whatsapp: false,
  };
  type Doc = { diagnostico: { titulo: string; evidencia: string; fonte: string }[]; escopo: { nome: string }[]; investimento: { itens: unknown[] }; pecas?: Record<string, string> };
  const advocacia = () => leadQualificado(ORG_A, DONO_A, { segmento: "advocacia", sinais: JSON.stringify({ perfil: "empresa_local" }) });
  const medidor = (medidas: Medidas = RUINS) => {
    const urls: string[] = [];
    return { urls, medir: async (url: string) => { urls.push(url); return analisar(medidas, url, AGORA.toISOString()); } };
  };
  const depsComMedicao = (medir: (url: string) => Promise<AnaliseDoSite>, extra: Partial<DepsDoPacote> = {}): DepsDoPacote => ({
    ...deps({ relatorio: geradoresDasPecasInternas(clienteDasPecas, medir).relatorio }), medir,
    analiseDoRelatorio: async (o, rid) => (await criarRepoRelatorios(clienteDasPecas()).porId(o, rid))?.doc.analise ?? null, ...extra,
  });

  it("lead sem necessidades e com site: os itens medidos viram as necessidades e o pacote sai, medindo o site uma vez só", async () => {
    const { urls, medir } = medidor();
    const leadId = await advocacia();
    const id = await gerarPacote(depsComMedicao(medir), ORG_A, leadId);
    const p = await lerPacote(banco, ORG_A, id!);
    expect(p!.etapas.relatorio.status).toBe("pronto");
    expect(p!.etapas.proposta.status).toBe("pronto");
    expect(urls).toHaveLength(1);
    expect(p!.status).toBe("aguardando_prancheta");
    expect(p!.rascunho).toBeNull();
  });

  it("a proposta sai com diagnóstico = itens medidos (fonte = o site) e escopo dos graves; passa na validação, só falta o que é do humano", async () => {
    const { medir } = medidor();
    const leadId = await advocacia();
    await gerarPacote(depsComMedicao(medir), ORG_A, leadId);
    const [prop] = await linhas<{ doc: Doc }>("select doc from crm_propostas where lead_id = $1", [leadId]);
    expect(prop.doc.diagnostico.length).toBeGreaterThanOrEqual(3);
    expect(prop.doc.diagnostico.every((a) => /^https:\/\/www\.marmoraria-exemplo-\d+\.com\.br$/.test(a.fonte))).toBe(true);
    expect(prop.doc.diagnostico.map((a) => a.evidencia).join(" ")).toContain("3,3 s");
    // o escopo é escrito pela IA na Prancheta: o contêiner nasce sem ele
    expect(prop.doc.escopo).toEqual([]);
    expect(prop.doc.investimento.itens).toEqual([]);
  });

  it("a publicação humana confere o diagnóstico contra a análise CONGELADA na proposta: relatório regerado depois não a invalida", async () => {
    const { medir } = medidor();
    const leadId = await advocacia();
    const id = await gerarPacote(depsComMedicao(medir), ORG_A, leadId);
    const pac = (await lerPacote(banco, ORG_A, id!))!;
    const { criarRepoPropostas } = await import("@/lib/propostas/repo");
    const [prop] = await linhas<{ id: string; doc: Doc & { analise?: { url: string } } }>("select id, doc from crm_propostas where lead_id = $1", [leadId]);
    expect(prop.doc.analise?.url).toMatch(/^https:\/\/www\.marmoraria-exemplo-\d+\.com\.br$/);
    // nova medição: o rascunho do relatório passa a dizer outra coisa (site sem problema nenhum)
    const bom = analisar({ ...RUINS, ttfb_ms: 100, compressao: true, og_image: true, whatsapp: true }, "https://x.example", AGORA.toISOString());
    await criarRepoRelatorios(clienteDasPecas()).gerarRelatorio(ORG_A, leadId, "maria", bom);
    expect((await linhas<{ doc: { analise: unknown } }>("select doc from crm_relatorios where id = $1", [pac.relatorio_id]))[0].doc.analise).toMatchObject({ url: "https://x.example" });
    // escopo: o que a Prancheta escreve; valor e prazo: o que só gente preenche
    const doc = { ...prop.doc, escopo: [{ nome: "Site novo", entregaveis: ["Página inicial"] }], investimento: { itens: [{ nome: "Site", valor: 1 }], condicoes: "" }, prazo: "30 dias" };
    await db.query("update crm_propostas set doc = $1, status = 'revisao' where id = $2", [JSON.stringify(doc), prop.id]);
    const [{ atualizado_em }] = await linhas<{ atualizado_em: Date }>("select atualizado_em from crm_propostas where id = $1", [prop.id]);
    await expect(criarRepoPropostas(clienteDasPecas()).publicar(ORG_A, prop.id, "dono", atualizado_em)).resolves.toMatchObject({ token: expect.any(String) });
  });

  it("achado que não está na análise congelada nem nas necessidades do lead continua reprovando a publicação", async () => {
    const { medir } = medidor();
    const leadId = await advocacia();
    await gerarPacote(depsComMedicao(medir), ORG_A, leadId);
    const { criarRepoPropostas } = await import("@/lib/propostas/repo");
    const [prop] = await linhas<{ id: string; doc: Doc }>("select id, doc from crm_propostas where lead_id = $1", [leadId]);
    const doc = { ...prop.doc, diagnostico: [{ ...prop.doc.diagnostico[0], evidencia: "o site levou 9,9 s" }], investimento: { itens: [{ nome: "Site", valor: 1 }], condicoes: "" }, prazo: "30 dias" };
    await db.query("update crm_propostas set doc = $1, status = 'revisao' where id = $2", [JSON.stringify(doc), prop.id]);
    const [{ atualizado_em }] = await linhas<{ atualizado_em: Date }>("select atualizado_em from crm_propostas where id = $1", [prop.id]);
    await expect(criarRepoPropostas(clienteDasPecas()).publicar(ORG_A, prop.id, "dono", atualizado_em)).rejects.toThrow(/não confere/);
  });

  it("sem site próprio e com Instagram: a falta do site é a necessidade e o pacote abre sem medir nada (dono, 24/11)", async () => {
    const semSite = await advocacia();
    await db.query("update crm_leads set site_url = null, instagram = 'perfil.exemplo' where id = $1", [semSite]);
    const m = medidor();
    expect(await gerarPacote(depsComMedicao(m.medir), ORG_A, semSite)).not.toBeNull();
    expect(m.urls).toEqual([]);
  });

  // Decisão do dono (24/11): "não encontrar erro, crítico ou falha no site do lead NÃO é régua de descarte, e o lead não
  // precisa ter site". Estes três provam que o pacote abre; desfazer a mudança em `gerarPacoteComMotivo` os deixa vermelhos.
  it("sem necessidade de gravidade 2+ (sem medição, site sem problema): o pacote abre e a proposta sai sem escopo, nada inventado", async () => {
    for (const d of [deps(), depsComMedicao(medidor({ ...RUINS, ttfb_ms: 100, compressao: true, og_image: true, whatsapp: true }).medir)]) {
      const leadId = await advocacia();
      const r = await gerarPacoteComMotivo(d, ORG_A, leadId);
      expect(r.naoAbriu).toBeUndefined();
      const p = (await lerPacote(banco, ORG_A, r.id!))!;
      expect(p.etapas).toMatchObject({ relatorio: { status: "pronto" }, proposta: { status: "pronto" } });
      const [prop] = await linhas<{ doc: Doc }>("select doc from crm_propostas where lead_id = $1", [leadId]);
      expect(prop.doc.escopo).toEqual([]);
      expect(prop.doc.diagnostico.filter((a) => /demorou|compactar/i.test(a.titulo))).toEqual([]);
    }
  });

  it("robots.txt, 403 e erro de rede na medição não fecham o pacote: ele abre sem a análise", async () => {
    const erros = [
      async (url: string) => analiseComErro(url, AGORA.toISOString(), ERRO_ROBOTS_TUDO),
      async (url: string) => analiseComErro(url, AGORA.toISOString(), "o endereço respondeu com o código 403, e não com a página"),
      async (url: string) => analiseComErro(url, AGORA.toISOString(), "o site não respondeu dentro dos 15 segundos que esperamos"),
      async () => { throw new Error("503"); },
    ];
    for (const erro of erros) {
      let visitas = 0;
      const medir = async (url: string) => { visitas += 1; return erro(url); };
      const r = await gerarPacoteComMotivo(depsComMedicao(medir), ORG_A, await advocacia());
      expect(visitas, "o relatório não mede de novo o site que já deu erro").toBe(1);
      expect(r.naoAbriu).toBeUndefined();
      expect(r.id).toBeTruthy();
      const p = (await lerPacote(banco, ORG_A, r.id!))!;
      const [rel] = await linhas<{ doc: { analise?: unknown } }>("select doc from crm_relatorios where id = $1", [p.relatorio_id]);
      expect(rel.doc.analise ?? null).toBeNull();
    }
  });

  it("lead sem site nem rede segue: o pacote abre sem medir nada", async () => {
    const semNada = await advocacia();
    await db.query("update crm_leads set site_url = null, instagram = null where id = $1", [semNada]);
    const m = medidor();
    const r = await gerarPacoteComMotivo(depsComMedicao(m.medir), ORG_A, semNada);
    expect(r.naoAbriu).toBeUndefined();
    expect(r.id).toBeTruthy();
    expect(m.urls).toEqual([]);
  });

  it("lead não qualificado não chega a medir o site", async () => {
    const { urls, medir } = medidor();
    const naoTriado = await lead(ORG_A, DONO_A, { sinais: "{}" });
    expect(await gerarPacote(depsComMedicao(medir), ORG_A, naoTriado)).toBeNull();
    expect(urls).toEqual([]);
  });

  it("as necessidades do lead continuam mandando: com elas, o site não é medido para decidir", async () => {
    const { urls, medir } = medidor();
    const leadId = await leadQualificado();
    await gerarPacote({ ...deps(), medir }, ORG_A, leadId);
    expect(urls).toEqual([]);
  });

  it("refazer a proposta de lead sem necessidades usa a análise do relatório já gerado, sem medir de novo", async () => {
    const { urls, medir } = medidor();
    const leadId = await advocacia();
    let falhas = 0;
    const proposta = geradoresDasPecasInternas(clienteDasPecas, medir).proposta;
    const id = (await gerarPacote(depsComMedicao(medir, { geradores: { ...deps().geradores, relatorio: geradoresDasPecasInternas(clienteDasPecas, medir).relatorio, proposta: async () => { falhas += 1; throw new Error("fora"); } } }), ORG_A, leadId))!;
    expect(falhas).toBe(3);
    expect(urls).toHaveLength(1);
    const p = await refazerEtapa(depsComMedicao(medir, { geradores: { ...deps().geradores, proposta } }), ORG_A, id, "proposta");
    expect(p!.etapas.proposta.status).toBe("pronto");
    expect(urls).toHaveLength(1);
  });

  it("a proposta do pacote ganha os links (caminho relativo) das peças prontas; o do relatório entra na publicação dele", async () => {
    const { medir } = medidor();
    const leadId = await leadQualificado();
    const id = await gerarPacote(depsComMedicao(medir, { anexarPecas: anexarPecasNaProposta(clienteDasPecas) }), ORG_A, leadId);
    const p = (await lerPacote(banco, ORG_A, id!))!;
    const doc = async () => (await linhas<{ doc: Doc }>("select doc from crm_propostas where id = $1", [p.proposta_id]))[0].doc;
    expect((await doc()).pecas).toEqual({ site: `/p/${p.token}/site`, demo: `/p/${p.token}/demo` });
    // publicar o relatório (ponto único) põe o link dele na proposta em rascunho, sem perder os outros
    await db.query("update crm_leads set sinais = sinais where id = $1", [leadId]);
    const { token } = await criarRepoRelatorios(clienteDasPecas()).publicarRelatorio(ORG_A, p.relatorio_id!, "dono");
    expect((await doc()).pecas).toEqual({ site: `/p/${p.token}/site`, demo: `/p/${p.token}/demo`, relatorio: `/r/${token}` });
  });

  it("anexar vale para proposta de qualquer autor, mantém o autor, e não toca a que saiu de rascunho", async () => {
    const leadId = await leadQualificado();
    const id = await gerarPacote(deps(), ORG_A, leadId);
    const p = (await lerPacote(banco, ORG_A, id!))!;
    await db.query("update crm_propostas set autor = 'maria@nexyo' where id = $1", [p.proposta_id]);
    await anexarPecasNaProposta(clienteDasPecas)(pecasDoPacote(p)!);
    const [l] = await linhas<{ autor: string; doc: Doc }>("select autor, doc from crm_propostas where id = $1", [p.proposta_id]);
    expect(l.autor).toBe("maria@nexyo");
    expect(l.doc.pecas?.site).toBe(`/p/${p.token}/site`);
    await db.query("update crm_propostas set status = 'revisao', doc = doc - 'pecas' where id = $1", [p.proposta_id]);
    await anexarPecasNaProposta(clienteDasPecas)(pecasDoPacote(p)!);
    expect((await linhas<{ doc: Doc }>("select doc from crm_propostas where id = $1", [p.proposta_id]))[0].doc.pecas).toBeUndefined();
  });

  it("falha ao anexar os links registra e segue: o pacote fecha (aguardando a Prancheta)", async () => {
    const leadId = await leadQualificado();
    const id = await gerarPacote({ ...deps(), anexarPecas: async () => { throw new Error("banco caiu"); } }, ORG_A, leadId);
    expect((await lerPacote(banco, ORG_A, id!))!.status).toBe("aguardando_prancheta");
  });

  it("o autossalvamento do editor não grava pecas nem analise: ficam as do servidor", async () => {
    const { medir } = medidor();
    const leadId = await advocacia();
    const id = await gerarPacote(depsComMedicao(medir, { anexarPecas: anexarPecasNaProposta(clienteDasPecas) }), ORG_A, leadId);
    const p = (await lerPacote(banco, ORG_A, id!))!;
    const { criarRepoPropostas } = await import("@/lib/propostas/repo");
    const repo = criarRepoPropostas(clienteDasPecas());
    const atual = (await repo.porId(ORG_A, p.proposta_id!))!;
    const { pecas, analise, ...doEditor } = atual.doc;
    expect(pecas && analise).toBeTruthy();
    // o editor manda o doc sem os campos do servidor (e um cliente malicioso, com outros): os guardados ficam
    await repo.atualizarRascunho(ORG_A, atual.id, { ...doEditor, titulo: "Novo título" }, "maria");
    await repo.atualizarRascunho(ORG_A, atual.id, { ...doEditor, pecas: { site: "/p/AAAAAAAAAAAAAAAAAAAA/site" } }, "maria");
    const depois = (await repo.porId(ORG_A, atual.id))!.doc;
    expect(depois.pecas).toEqual(pecas);
    expect(depois.analise).toEqual(analise);
  });

  it("elegibilidade vem antes da medição: lead fora do fluxo não tem o site visitado", async () => {
    const { urls, medir } = medidor();
    const leadId = await advocacia();
    expect(await gerarPacote({ ...depsComMedicao(medir), elegibilidade: async () => ({ elegivel: false, faltam: ["whatsapp"] }) }, ORG_A, leadId)).toBeNull();
    expect(urls).toEqual([]);
  });

  it("o quadro e o filtro usam as necessidades derivadas da análise do relatório", async () => {
    const { medir } = medidor();
    const leadId = await advocacia();
    const id = await gerarPacote(depsComMedicao(medir), ORG_A, leadId);
    const analises = (o: string, ids: string[]) => criarRepoRelatorios(clienteDasPecas()).analisesPorId(o, ids);
    const doQuadro = (await listarPacotes(banco, ORG_A, {}, analises)).find((x) => x.id === id)!;
    expect(doQuadro.necessidades).toEqual(["site_falha"]);
    expect((await listarPacotes(banco, ORG_A)).find((x) => x.id === id)!.necessidades).toEqual([]);
    const { listarQuadro } = await import("@/lib/quadro-pacotes/leitura");
    expect((await listarQuadro(banco, ORG_A, analises)).find((x) => x.id === id)!.principal).toMatchObject({ tipo: "site_falha", gravidade: 2 });
  });
});


describe("Etapa 2: do orquestrador ao `pronto` pela rota da Prancheta, com as quatro peças escritas pela IA", () => {
  const VISUAL = { paleta: { fundo: "#f7f5f0", texto: "#1a1a1a", acento: "#1f3a5f", apoio: "#e8e4da" }, tipografia: { titulo: "Lora", corpo: "Inter" }, layout: "editorial" };
  const fila = () => criarFila(banco as unknown as BancoRpc);
  /** Gera o pacote e põe nele o material de exemplo (o escrito de exemplo foi escrito contra ele). */
  async function pacoteComMaterial(): Promise<{ id: string; pedido: string; leadId: string }> {
    const leadId = await leadQualificado();
    const id = (await gerarPacote(deps(), ORG_A, leadId))!;
    await db.query("update hub_pacotes set material = $2::jsonb where id = $1", [id, JSON.stringify(MATERIAL)]);
    const [pedido] = await linhas<{ id: string }>("select id from hub_fila_agente where fio = $1 and status = 'pendente'", [`prancheta:${id}`]);
    expect((await linhas<{ ok: boolean }>("select hub_agente_assumir($1) as ok", [pedido.id]))[0].ok).toBe(true);
    return { id, pedido: pedido.id, leadId };
  }

  it("aprovado: site, demo, proposta e texto do relatório gravados; o pacote fica pronto e as páginas abrem com o texto escrito", async () => {
    const { id, pedido, leadId } = await pacoteComMaterial();
    const lido = await atenderPrancheta(fila(), pedido, { acao: "ler" });
    expect((lido.corpo.entrada as { material: unknown }).material).toEqual(MATERIAL);
    const salvo = await atenderPrancheta(fila(), pedido, { acao: "salvar", aprovado: true, motivo: "ok", escrito: ESCRITO_OK, visual: VISUAL });
    expect(salvo.status).toBe(200);
    const p = (await lerPacote(banco, ORG_A, id))!;
    expect(p.status).toBe("pronto");
    expect(p.etapas).toMatchObject({ site: { status: "pronto" }, demo: { status: "pronto" } });
    const [prop] = await linhas<{ status: string; doc: { titulo: string; escopo: unknown[] } }>("select status, doc from crm_propostas where lead_id = $1", [leadId]);
    expect(prop).toMatchObject({ status: "rascunho", doc: { titulo: ESCRITO_OK.proposta.titulo, escopo: pecasDoEscrito(ESCRITO_OK, MATERIAL, null).proposta.escopo } });
    const [rel] = await linhas<{ doc: { resumo: string } }>("select doc from crm_relatorios where lead_id = $1", [leadId]);
    expect(rel.doc.resumo).toBe("Site lento no celular. A página levou 8 segundos para abrir.");
    const pub = (await lerPacotePublico(banco, p.token))!;
    expect(pub.site?.secoes.map((s) => s.tipo)).toEqual(ESCRITO_OK.site.secoes.map((s) => s.tipo));
    expect(pub.demo?.empresa).toBe(MATERIAL.empresa);
    expect(temContato(JSON.stringify(pub))).toBe(false);
  });

  it("escrito fora das travas não grava: o pacote segue aguardando a Prancheta", async () => {
    const { id, pedido } = await pacoteComMaterial();
    const ruim = JSON.parse(JSON.stringify(ESCRITO_OK));
    ruim.relatorio.resumo = [{ frase: "Fazemos por noventa e nove reais.", citacao: "Site lento no celular" }];
    expect((await atenderPrancheta(fila(), pedido, { acao: "salvar", aprovado: true, escrito: ruim, visual: VISUAL })).status).toBe(400);
    expect((await lerPacote(banco, ORG_A, id))!.status).toBe("aguardando_prancheta");
  });

  it("teto do ciclo: reprovado refaz no ciclo seguinte (20270125), sem peça e sem `revisar_humano`", async () => {
    const { id, pedido } = await pacoteComMaterial();
    expect((await atenderPrancheta(fila(), pedido, { acao: "salvar", aprovado: false, motivo: "travas: número fora do material", motivos: ["travas: o número “300” não está no material"] })).status).toBe(200);
    const p = (await lerPacote(banco, ORG_A, id))!;
    expect(p).toMatchObject({ status: "aguardando_prancheta", site: null });
    const site = (p.etapas as Record<string, { historico?: Array<{ motivo: string; notas: string[] }> }>).site;
    expect(site.historico!.at(-1)).toMatchObject({ motivo: "reprovado nas 3 tentativas: travas", notas: ["travas: o número “300” não está no material"] });
  });
});
