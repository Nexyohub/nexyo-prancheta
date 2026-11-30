import { semCabecalho } from "@/lib/atendimento/cabecalho";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { abrirBancoDaPonte, semearLead as semearLeadDaPonte, semearOrg, type BancoDaPonte, type Mundo } from "@/lib/canais/ponte-banco-teste";
import { clienteSobPglite } from "@/lib/crm/supabase-pglite-teste";
import { analiseComErro, type AnaliseDoSite } from "@/lib/fluxo/analise-site";
import { lerElegibilidade, type BancoDeElegibilidade } from "@/lib/fluxo/elegibilidade.servidor";
import { geradoresPadrao, type DepsDoPacote } from "@/lib/pacotes/orquestrador";
import type { BancoDosPacotes } from "@/lib/pacotes/repositorio";
import { criarRepoRelatorios } from "@/lib/propostas/relatorio-publico";
import type { ClienteHub } from "@/lib/propostas/cliente";
import { rodarCiclo } from "./ciclo";
import { depsDoCiclo, type BancoDoCiclo } from "./ciclo.servidor";
import type { DepsDoCiclo } from "./ciclo";
import { helenaDeTeste, textoDaHelenaDeTeste } from "./helena-de-teste";
import { NaFila } from "./redatora";

/**
 * A Helena que responde na hora: a fila dela pelo daemon tem o teste próprio (helena-pela-fila.banco.test.ts). Guarda o que
 * escreveu para o WhatsApp: a DM (no limite de caracteres) e o e-mail (com assunto) ela escreve em pedidos próprios, com
 * revisão própria. Os testes de "não pagar de novo" contam só a do WhatsApp.
 */
const escritosPelaHelena = new Set<string>();
const comHelena = (d: DepsDoCiclo): DepsDoCiclo => ({ ...d, helena: (_org, _lead, _agora, podeChamar) => async (p) => {
  if (!podeChamar()) throw new NaFila();
  if (/Canal: WhatsApp\./.test(p.user)) escritosPelaHelena.add(textoDaHelenaDeTeste(p));
  return helenaDeTeste()(p);
} });
// o texto revisado leva o cabeçalho em negrito que o ciclo põe (dono, 28/11)
const doWhatsApp = (ctx?: { texto?: string }) => !!ctx?.texto && escritosPelaHelena.has(semCabecalho(ctx.texto));
import { MODELO_REVISOR, type ChamarRevisor } from "./revisao";

/** O lead do piloto vem da descoberta, com a marca de confiança que só a RPC do worker liga. */
const semearLead: typeof semearLeadDaPonte = async (banco, m, o) => {
  const lead = await semearLeadDaPonte(banco, m, o);
  await banco.query(`select set_config('request.jwt.claims', '{"role":"service_role"}', false)`);
  await banco.query("update crm_leads set origem = 'descobrir-mapa' where id = $1", [lead.id]);
  await banco.query("select public.hub_piloto_confiar_prospeccao(org_id, array[handle]) from crm_leads where id = $1", [lead.id]);
  await banco.query("update crm_leads set whatsapp_verificado_em = now() - interval '1 day' where id = $1", [lead.id]); // a ponte já conferiu
  return lead;
};

// A cadeia do piloto de ponta a ponta, com o banco falso (PGlite com TODAS as migrações reais) e o código de produção do
// ciclo (`rodarCiclo` + `depsDoCiclo`): o lead encontrado é analisado, ganha relatório, site (se elegível) e proposta,
// passa pela revisora e tem a mensagem agendada; a ponte a reserva e ela fica enfileirada. O lead que a revisora
// reprova fica em `revisao/andando` (20270127), sem contato agendado. Só o revisor (a chamada paga) e a medição do site (rede)
// são falsos. T0 = sexta 20/11/2026, 12h em São Paulo (dentro do horário de envio).
const T0 = new Date("2026-11-20T15:00:00Z");
const URL_BASE = "https://dash.exemplo.test";
const SEM_REDE = async (url: string): Promise<AnaliseDoSite> => analiseComErro(url, T0.toISOString(), "teste sem rede");

let db: BancoDaPonte;
beforeAll(async () => { db = await abrirBancoDaPonte(); }, 120_000);
afterAll(async () => { await db?.close(); });

/** O cliente "à PostgREST" do teste, com os parâmetros jsonb em lista (itens, motivos) serializados como o PostgREST faz. */
function clienteDoTeste(): ClienteHub & BancoDoCiclo {
  const base = clienteSobPglite(db) as unknown as ClienteHub & BancoDoCiclo;
  const rpc = base.rpc.bind(base);
  return Object.assign(Object.create(null), base, {
    from: base.from.bind(base),
    rpc: (fn: string, args: Record<string, unknown>) =>
      rpc(fn, Object.fromEntries(Object.entries(args).map(([k, v]) => [k, Array.isArray(v) ? JSON.stringify(v) : v]))),
  }) as ClienteHub & BancoDoCiclo;
}

const NECESSIDADES = [
  { tipo: "agente", titulo: "Perguntas repetidas nos comentários", evidencia: "“Vocês fazem bancada sob medida?” apareceu 3 vezes em 40 comentários lidos", fonte: "https://www.instagram.com/marmoraria.exemplo/", gravidade: 2 },
  { tipo: "site_falha", titulo: "Site lento no celular", evidencia: "a página levou mais de 8 segundos para abrir em 3 medições", fonte: "https://www.marmoraria-exemplo.com.br", gravidade: 2 },
];

/** Lead "encontrado": em `novo`, sem triagem, com os quatro fatos do fluxo e necessidade observada. Contato inventado. */
async function encontrado(m: Mundo, nome: string, n: number): Promise<string> {
  const { id } = await semearLead(db, m, { stage: "novo" });
  await db.query(
    `update crm_leads set nome = $2, segmento = 'marmoraria', cidade = 'Joinville', uf = 'SC', site_url = $3, instagram = $4, email = $5, email_status = 'ok', email_checado_em = now(),
       whatsapp_verificado_em = $6, sinais = $7 where id = $1`,
    [id, nome, `https://www.marmoraria-exemplo-${n}.com.br`, `marmoraria.exemplo.${n}`, `contato@marmoraria-exemplo-${n}.com.br`,
      new Date(T0.getTime() - 86_400_000).toISOString(), JSON.stringify({ necessidades: NECESSIDADES, perfil: "empresa_local" })],
  );
  return id;
}

/**
 * O daemon da Prancheta (Mac), simulado no banco: aprova o site (e a demo) de todo pacote que a aguarda nesta org. O site
 * pronto leva o pacote a `aguardando_prancheta`, então sem este passo o pacote com site não chega a `pronto`.
 */
async function pelaPrancheta(org: string): Promise<void> {
  const pedidos = (await db.query("select id, contexto->>'pacote_id' as pacote from hub_fila_agente where org_id = $1 and papel = 'producao-sites' and status = 'pendente'", [org])).rows as { id: string; pacote: string }[];
  for (const p of pedidos) {
    await db.query("select hub_agente_assumir($1)", [p.id]);
    await db.query(`select * from hub_pacote_prancheta_salvar($1, true, '{"versao":1,"nicho":"servicos","secoes":[{"tipo":"hero","titulo":"Empresa","local":null}],"cta":{"rotulo":"Fale com a gente"},"fontes":[]}'::jsonb, null, (select demo from hub_pacotes where id = $2::uuid))`, [p.id, p.pacote]);
    await db.query("select hub_agente_responder($1, 'aprovado')", [p.id]);
  }
}

const linha = async (sql: string, params: unknown[]) => (await db.query(sql, params)).rows[0] as Record<string, unknown> | undefined;

describe("piloto de ponta a ponta (banco falso)", () => {
  it("um lead vai do encontrado à mensagem enfileirada; o reprovado pela revisão fica andando para a Helena reescrever (dono, 25/11)", async () => {
    const m = await semearOrg(db);
    await db.query("insert into hub_piloto_config (org_id, ligado, dias_aquecidos, atualizado_em) values ($1, true, 0, $2)", [m.org, T0.toISOString()]);
    const aprovado = await encontrado(m, "Marmoraria Pedra Viva", 1);
    const reprovado = await encontrado(m, "Marmoraria Granito Bravo", 2);

    // a revisora falsa: reprova o que fala da Granito Bravo, aprova o resto; responde como um modelo diferente da Helena
    const pedidos: string[] = [];
    const revisor: ChamarRevisor = async ({ user }) => {
      pedidos.push(user);
      return user.includes("Granito Bravo")
        ? { aprovado: false, motivos: ["site novo cita serviço que o lead não oferece"], modelo: MODELO_REVISOR }
        : { aprovado: true, motivos: [], modelo: MODELO_REVISOR };
    };

    const banco = clienteDoTeste();
    const hub = () => clienteDoTeste();
    const pacotes: DepsDoPacote = {
      banco: banco as unknown as BancoDosPacotes, agora: () => T0, urlBase: URL_BASE, geradores: geradoresPadrao(hub, SEM_REDE),
      elegibilidade: (o, l) => lerElegibilidade(banco as unknown as BancoDeElegibilidade, o, l),
      analiseDoRelatorio: async (o, id) => (await criarRepoRelatorios(hub()).porId(o, id))?.doc.analise ?? null,
    };
    const deps = comHelena(depsDoCiclo(banco, revisor, { hub, pacotes, urlBase: URL_BASE, pacoteAutomatico: true }));
    const soEstaOrg = { ...deps, orgs: async () => [m.org] };

    // o cron roda a cada 10 min; o teto de chamadas por rodada leva o pacote de cada lead para uma rodada. A ponte, ligada,
    // puxa a fila a cada minuto (sem ela o piloto se pausa sozinho: `ponte_sumiu`); aqui ela puxa logo depois de cada rodada.
    let agendado: Record<string, unknown> | undefined;
    let etapaAoAgendar: Record<string, unknown> | undefined;
    const reservas: Record<string, unknown>[] = [];
    for (let i = 0; i < 8; i++) {
      const quando = T0.getTime() + i * 10 * 60_000;
      const r = await rodarCiclo(soEstaOrg, new Date(quando));
      for (const o of r.orgs) expect(o.erro).toBeUndefined();
      await pelaPrancheta(m.org);
      const c = await linha("select estado, texto from hub_piloto_contatos where org_id = $1 and lead_id = $2 and tipo = 'primeiro'", [m.org, aprovado]);
      if (!agendado && c?.estado === "agendado") {
        agendado = c;
        etapaAoAgendar = await linha("select etapa, situacao from hub_piloto_leads where org_id = $1 and lead_id = $2", [m.org, aprovado]);
      }
      const res = await db.rpc("hub_piloto_reservar", { p_org: m.org, p_instancia: m.inst, p_agora: new Date(quando + 60_000).toISOString(), p_intervalo_s: 300 });
      expect(res.error).toBeNull();
      reservas.push(res.data as Record<string, unknown>);
    }
    expect(await linha("select pausado from hub_piloto_config where org_id = $1", [m.org])).toMatchObject({ pausado: false });

    // lead aprovado: contato agendado com o texto revisado (a abertura curta, sem link nem relatório), etapa da mensagem
    expect(agendado).toMatchObject({ estado: "agendado" });
    expect(etapaAoAgendar).toMatchObject({ etapa: "mensagem", situacao: "andando" });
    const texto = String(agendado!.texto);
    expect(texto).toContain("marmoraria");
    expect(texto).not.toContain(URL_BASE);
    expect(texto.length).toBeLessThanOrEqual(200);
    expect(await linha("select count(*)::int n from crm_relatorios where org_id = $1 and lead_id = $2 and status = 'publicado'", [m.org, aprovado]))
      .toMatchObject({ n: 0 });
    expect(await linha("select aprovado, revisor, autor from hub_piloto_revisoes where org_id = $1 and lead_id = $2 and texto_md5 = public.hub_piloto_md5($3)", [m.org, aprovado, texto]))
      .toMatchObject({ aprovado: true, revisor: MODELO_REVISOR, autor: "hub-deterministico" });
    // nada do contato do lead foi para a revisora nem para a mensagem
    for (const t of [texto, ...pedidos]) {
      expect(t).not.toMatch(/contato@marmoraria/);
      expect(t).not.toMatch(/\(41\) 99/);
    }

    // a ponte puxou: a mensagem aprovada foi para a fila de envio (uma só, a do lead aprovado)
    expect(reservas.filter((x) => x.enfileirado === true)).toHaveLength(1);
    expect(await linha("select estado from hub_piloto_contatos where org_id = $1 and lead_id = $2 and tipo = 'primeiro'", [m.org, aprovado]))
      .toMatchObject({ estado: "enfileirado" });
    expect(await linha("select count(*)::int n from canais_fila where org_id = $1 and texto = $2", [m.org, texto])).toMatchObject({ n: 1 });

    // lead reprovado: andando, sem dono, sem contato agendado e com o relatório ainda em rascunho; a Helena reescreve com as notas
    expect(await linha("select etapa, situacao, motivo from hub_piloto_leads where org_id = $1 and lead_id = $2", [m.org, reprovado]))
      .toMatchObject({ etapa: "revisao", situacao: "andando", motivo: "reprovada pela revisora; a Helena reescreve com as notas: site novo cita serviço que o lead não oferece" });
    expect(await linha("select count(*)::int n from hub_piloto_contatos where org_id = $1 and lead_id = $2 and estado in ('agendado', 'enfileirado', 'enviado')", [m.org, reprovado]))
      .toMatchObject({ n: 0 });
    expect(await linha("select count(*)::int n from crm_relatorios where org_id = $1 and lead_id = $2 and status = 'publicado'", [m.org, reprovado]))
      .toMatchObject({ n: 0 });
    // ninguém é chamado: o dono não recebe aviso de reprovação
    expect(await linha("select count(*)::int n from hub_notificacoes where org_id = $1 and tipo = 'piloto_revisao'", [m.org]))
      .toMatchObject({ n: 0 });
  }, 120_000);
  it("dois leads com o mesmo WhatsApp: no máximo uma chamada paga à revisora em 3 rodadas de contato (revisão Sonnet)", async () => {
    const m = await semearOrg(db);
    await db.query("insert into hub_piloto_config (org_id, ligado, dias_aquecidos, atualizado_em) values ($1, true, 0, $2)", [m.org, T0.toISOString()]);
    const a = await encontrado(m, "Marmoraria Mesmo Fone A", 3);
    const b = await encontrado(m, "Marmoraria Mesmo Fone B", 4);
    await db.query("update crm_leads set telefone = '(47) 98888-7777' where id = any($1::uuid[])", [[a, b]]);

    let pagas = 0;
    let todas = 0;
    const revisor: ChamarRevisor = async (_p, ctx) => { todas += 1; if (doWhatsApp(ctx)) pagas += 1; return { aprovado: true, motivos: [], modelo: MODELO_REVISOR }; };
    const banco = clienteDoTeste();
    const hub = () => clienteDoTeste();
    const pacotes: DepsDoPacote = {
      banco: banco as unknown as BancoDosPacotes, agora: () => T0, urlBase: URL_BASE, geradores: geradoresPadrao(hub, SEM_REDE),
      elegibilidade: (o, l) => lerElegibilidade(banco as unknown as BancoDeElegibilidade, o, l),
      analiseDoRelatorio: async (o, id) => (await criarRepoRelatorios(hub()).porId(o, id))?.doc.analise ?? null,
    };
    const soEstaOrg = { ...comHelena(depsDoCiclo(banco, revisor, { hub, pacotes, urlBase: URL_BASE, pacoteAutomatico: true })), orgs: async () => [m.org] };
    const prontos = async () =>
      (await linha("select count(*)::int n from hub_pacotes where org_id = $1 and status = 'pronto' and lead_id = any($2::uuid[])", [m.org, [a, b]]))?.n;

    // rodadas até os dois terem pacote pronto, e então mais 3; a ponte (sem enfileirar, número sem conversa) puxa depois de cada uma
    let quando = T0.getTime();
    let contato = 0;
    for (let i = 0; i < 12 && contato < 3; i++, quando += 10 * 60_000) {
      if ((await prontos()) === 2) contato += 1;
      const r = await rodarCiclo(soEstaOrg, new Date(quando));
      for (const o of r.orgs) expect(o.erro).toBeUndefined();
      await pelaPrancheta(m.org);
      expect((await db.rpc("hub_piloto_reservar", { p_org: m.org, p_instancia: m.inst, p_agora: new Date(quando + 60_000).toISOString(), p_intervalo_s: 300 })).error).toBeNull();
    }
    expect(contato).toBe(3);
    expect(pagas).toBe(1); // uma revisão (a do contato que saiu), nunca uma por rodada
    // um contato só para o número, e nenhum lead parado repetindo revisão
    expect(await linha("select count(*)::int n from hub_piloto_contatos where org_id = $1 and tipo = 'primeiro' and estado <> 'cancelado'", [m.org]))
      .toMatchObject({ n: 1 });
    // a DM do Instagram (texto curto, outra família) tem revisão própria: cada chamada paga fica gravada
    expect(todas - pagas).toBeLessThanOrEqual(1);
    expect(await linha("select count(*)::int n from hub_piloto_revisoes where org_id = $1", [m.org])).toMatchObject({ n: todas });
  }, 120_000);
  it("texto antigo agendado (WhatsApp e DM): o ciclo segura, a Helena reescreve a MESMA linha no mesmo canal e a ponte só leva o novo (20270424)", async () => {
    const m = await semearOrg(db);
    await db.query("insert into hub_piloto_config (org_id, ligado, dias_aquecidos, atualizado_em) values ($1, true, 0, $2)", [m.org, T0.toISOString()]);
    const wa = await encontrado(m, "Marmoraria Texto Velho", 6);
    const dm = await encontrado(m, "Marmoraria Dm Velha", 7);
    await db.query("update crm_leads set telefone = null where id = $1", [dm]);
    const velho = "Olá! Aqui é da Nexyo. Montamos um relatório completo do site de vocês, veja no link.";
    const perfil = "https://www.instagram.com/marmorariadmvelha/";
    // como está em produção: agendado antes desta mudança, sem os gatilhos de revisão de hoje
    await db.query("set session_replication_role = replica");
    const linhaWa = await linha(`insert into hub_piloto_contatos (org_id, lead_id, tipo, instancia_id, para, texto, variante, estado, liberar_em, criado_em)
      select $1, id, 'primeiro', $3, public.hub_ponte_telefone(telefone), $4, 'sa.helena.v1', 'agendado', $5, $5 from crm_leads where id = $2 returning id, para`,
      [m.org, wa, m.inst, velho, T0.toISOString()]);
    const linhaDm = await linha(`insert into hub_piloto_contatos_canal (org_id, lead_id, tipo, canal, para, texto, variante, estado, liberar_em, criado_em)
      values ($1, $2, 'primeiro', 'instagram', $3, $4, 'sa.helena.v1.dm', 'agendado', $5, $5) returning id`, [m.org, dm, perfil, velho, T0.toISOString()]);
    await db.query("set session_replication_role = origin");

    const banco = clienteDoTeste();
    const deps = { ...comHelena(depsDoCiclo(banco, async () => ({ aprovado: true, motivos: [], modelo: MODELO_REVISOR }), { hub: () => clienteDoTeste(), urlBase: URL_BASE, pacoteAutomatico: false })), orgs: async () => [m.org] };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (let i = 0; i < 4; i++) {
      const r = await rodarCiclo(deps, new Date(T0.getTime() + i * 10 * 60_000));
      for (const o of r.orgs) expect(o.erro).toBeUndefined();
    }
    log.mockRestore();

    const novaWa = await linha("select id, estado, texto, variante, para from hub_piloto_contatos where org_id = $1 and lead_id = $2", [m.org, wa]);
    expect(novaWa).toMatchObject({ id: linhaWa!.id, estado: "agendado", variante: "helena.ap.v4", para: linhaWa!.para });
    expect(String(novaWa!.texto)).toContain("Helena, da Nexyo");
    expect(String(novaWa!.texto)).not.toContain("relatório");
    const novaDm = await linha("select id, estado, texto, variante, para, canal from hub_piloto_contatos_canal where org_id = $1 and lead_id = $2", [m.org, dm]);
    expect(novaDm).toMatchObject({ id: linhaDm!.id, canal: "instagram", para: perfil, variante: "helena.ap.v4.dm" });
    expect(["agendado", "aguardando_manual"]).toContain(novaDm!.estado);
    expect(await linha("select count(*)::int n from hub_piloto_abertura_antiga where org_id = $1 and resultado = 'reescrita'", [m.org])).toMatchObject({ n: 2 });
    expect(await linha("select (select count(*) from hub_piloto_contatos where org_id = $1)::int wa, (select count(*) from hub_piloto_contatos_canal where org_id = $1)::int canal", [m.org]))
      .toMatchObject({ wa: 1, canal: 1 });
  }, 120_000);

  it("a abertura não depende do relatório: com a publicação sempre falhando, ela sai igual, paga 1 revisão e não publica nada (item 141)", async () => {
    const m = await semearOrg(db);
    await db.query("insert into hub_piloto_config (org_id, ligado, dias_aquecidos, atualizado_em) values ($1, true, 0, $2)", [m.org, T0.toISOString()]);
    const lead = await encontrado(m, "Marmoraria Sem Publicar", 5);

    let pagas = 0;
    let todas = 0;
    const revisor: ChamarRevisor = async (_p, ctx) => { todas += 1; if (doWhatsApp(ctx)) pagas += 1; return { aprovado: true, motivos: [], modelo: MODELO_REVISOR }; };
    const banco = clienteDoTeste();
    const hub = () => clienteDoTeste();
    // o Hub de produção, mas a publicação do relatório sempre falha (falha persistente: relatório desatualizado)
    const hubQueNaoPublica = () => {
      const c = clienteDoTeste();
      const rpc = c.rpc.bind(c);
      return Object.assign(c, {
        rpc: (fn: string, args: Record<string, unknown>) =>
          fn === "hub_relatorio_publicar" ? Promise.resolve({ data: null, error: { message: "relatório desatualizado: gere de novo" } }) : rpc(fn, args),
      }) as ClienteHub & BancoDoCiclo;
    };
    const pacotes: DepsDoPacote = {
      banco: banco as unknown as BancoDosPacotes, agora: () => T0, urlBase: URL_BASE, geradores: geradoresPadrao(hub, SEM_REDE),
      elegibilidade: (o, l) => lerElegibilidade(banco as unknown as BancoDeElegibilidade, o, l),
      analiseDoRelatorio: async (o, id) => (await criarRepoRelatorios(hub()).porId(o, id))?.doc.analise ?? null,
    };
    const soEstaOrg = { ...comHelena(depsDoCiclo(banco, revisor, { hub: hubQueNaoPublica, pacotes, urlBase: URL_BASE, pacoteAutomatico: true })), orgs: async () => [m.org] };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (let i = 0; i < 6; i++) {
      const quando = T0.getTime() + i * 10 * 60_000;
      const r = await rodarCiclo(soEstaOrg, new Date(quando));
      for (const o of r.orgs) expect(o.erro).toBeUndefined();
      await pelaPrancheta(m.org);
      expect((await db.rpc("hub_piloto_reservar", { p_org: m.org, p_instancia: m.inst, p_agora: new Date(quando + 60_000).toISOString(), p_intervalo_s: 300 })).error).toBeNull();
    }
    log.mockRestore();
    expect(pagas).toBe(1); // a abertura do WhatsApp é revista uma vez, e só uma
    expect(todas - pagas).toBeLessThanOrEqual(1); // a DM do Instagram, texto próprio, tem a revisão dela
    const contato = await linha("select estado, texto, variante from hub_piloto_contatos where org_id = $1 and lead_id = $2 and tipo = 'primeiro'", [m.org, lead]);
    expect(contato).toMatchObject({ estado: "enfileirado", variante: "helena.ap.v4" });
    expect(String(contato!.texto)).not.toContain(URL_BASE);
    expect(await linha("select count(*)::int n from crm_relatorios where org_id = $1 and lead_id = $2 and status = 'publicado'", [m.org, lead])).toMatchObject({ n: 0 });
    expect(await linha("select count(*)::int n from hub_notificacoes where org_id = $1 and tipo = 'piloto_revisao'", [m.org])).toMatchObject({ n: 0 });
  }, 120_000);

  it("só preparar (envio_ligado = false): pacote e revisão andam; nada agendado nem na fila de envio, e a saúde não pausa", async () => {
    const m = await semearOrg(db);
    await db.query("insert into hub_piloto_config (org_id, ligado, envio_ligado, dias_aquecidos, atualizado_em) values ($1, true, false, 0, $2)", [m.org, T0.toISOString()]);
    const lead = await encontrado(m, "Marmoraria Só Prepara", 7);
    let pagas = 0;
    let todas = 0;
    const revisor: ChamarRevisor = async (_p, ctx) => { todas += 1; if (doWhatsApp(ctx)) pagas += 1; return { aprovado: true, motivos: [], modelo: MODELO_REVISOR }; };
    const banco = clienteDoTeste();
    const hub = () => clienteDoTeste();
    const pacotes: DepsDoPacote = {
      banco: banco as unknown as BancoDosPacotes, agora: () => T0, urlBase: URL_BASE, geradores: geradoresPadrao(hub, SEM_REDE),
      elegibilidade: (o, l) => lerElegibilidade(banco as unknown as BancoDeElegibilidade, o, l),
      analiseDoRelatorio: async (o, id) => (await criarRepoRelatorios(hub()).porId(o, id))?.doc.analise ?? null,
    };
    const deps = comHelena(depsDoCiclo(banco, revisor, { hub, pacotes, urlBase: URL_BASE, pacoteAutomatico: true }));
    const chamadasDeEnvio: string[] = [];
    const soEstaOrg = {
      ...deps, orgs: async () => [m.org],
      saude: async () => "ponte_sumiu", // a ponte está fora: com o envio ligado, isso pausaria o piloto
      agendar: async (...a: Parameters<typeof deps.agendar>) => { chamadasDeEnvio.push("agendar"); return deps.agendar(...a); },
      conferirAgenda: async (...a: Parameters<typeof deps.conferirAgenda>) => { chamadasDeEnvio.push("conferirAgenda"); return deps.conferirAgenda(...a); },
      pausar: async (...a: Parameters<typeof deps.pausar>) => { chamadasDeEnvio.push("pausar"); return deps.pausar(...a); },
    };
    // a saúde está ruim (ponte fora) em toda rodada, e mesmo assim nada pausa: com o envio desligado ela não importa
    for (let i = 0; i < 8; i++) {
      const r = await rodarCiclo(soEstaOrg, new Date(T0.getTime() + i * 10 * 60_000));
      for (const o of r.orgs) expect(o.erro).toBeUndefined();
      await pelaPrancheta(m.org);
    }
    expect(chamadasDeEnvio).toEqual([]);
    expect(await linha("select pausado from hub_piloto_config where org_id = $1", [m.org])).toMatchObject({ pausado: false });
    expect(await linha("select count(*)::int n from hub_pacotes where org_id = $1 and lead_id = $2", [m.org, lead])).toMatchObject({ n: 1 });
    expect(await linha("select count(*)::int n from hub_piloto_revisoes where org_id = $1 and lead_id = $2 and aprovado", [m.org, lead])).toMatchObject({ n: 1 });
    expect(pagas).toBe(1); // o aprovado espera o envio: as rodadas seguintes não pagam a revisora de novo
    expect(await linha("select count(*)::int n from hub_piloto_contatos where org_id = $1", [m.org])).toMatchObject({ n: 0 });
    expect(await linha("select count(*)::int n from hub_piloto_contatos_canal where org_id = $1", [m.org])).toMatchObject({ n: 0 });
    expect(await linha("select count(*)::int n from canais_fila where org_id = $1", [m.org])).toMatchObject({ n: 0 });
    const pl = await linha("select etapa, situacao, motivo from hub_piloto_leads where org_id = $1 and lead_id = $2", [m.org, lead]);
    expect(pl).toMatchObject({ etapa: "mensagem", situacao: "andando" });
    expect(String(pl?.motivo)).toMatch(/pronto, aguardando envio/);
    // o preparado sai da lista dos prontos enquanto o envio está desligado: não ocupa a janela dos mais antigos
    const pend = (await db.rpc("hub_piloto_pendentes", { p_org: m.org, p_agora: T0.toISOString() })).data as { prontos: unknown[] };
    expect(pend.prontos).toHaveLength(0);
    // as travas do banco também recusam: nada sai pela reserva do WhatsApp nem do e-mail, e nada é agendado por fora
    expect((await db.rpc("hub_piloto_reservar", { p_org: m.org, p_instancia: m.inst, p_agora: T0.toISOString(), p_intervalo_s: 300 })).data)
      .toMatchObject({ enfileirado: false, motivo: "envio_desligado" });
    expect((await db.rpc("hub_piloto_email_reservar", { p_org: m.org, p_dominio_remetente: "exemplo.test", p_agora: T0.toISOString() })).data)
      .toMatchObject({ reservado: false, motivo: "envio_desligado" });
    expect((await db.rpc("hub_piloto_agendar", {
      p_org: m.org, p_instancia: m.inst, p_lead: lead, p_pacote: null, p_tipo: "primeiro", p_texto: "x", p_variante: "v",
      p_liberar_em: T0.toISOString(), p_agora: T0.toISOString(), p_similaridade: 0,
    })).data).toMatchObject({ agendado: false, motivo: "envio_desligado" });
    // envio religado: o aprovado sai pelo caminho de sempre, sem pagar a revisora de novo
    await db.query("update hub_piloto_config set envio_ligado = true where org_id = $1", [m.org]);
    for (let i = 8; i < 10; i++) {
      const quando = T0.getTime() + i * 10 * 60_000;
      await db.rpc("hub_piloto_reservar", { p_org: m.org, p_instancia: m.inst, p_agora: new Date(quando - 30_000).toISOString(), p_intervalo_s: 300 });
      await rodarCiclo({ ...deps, orgs: async () => [m.org] }, new Date(quando));
    }
    expect(["agendado", "enfileirado"]).toContain((await linha("select estado from hub_piloto_contatos where org_id = $1 and lead_id = $2 and tipo = 'primeiro'", [m.org, lead]))?.estado);
    expect(pagas).toBe(1);
  }, 120_000);
  it("envio desligado durante a revisão: o aprovado espera aguardando envio, não vai ao dono; religado, sai sem pagar de novo", async () => {
    const m = await semearOrg(db);
    await db.query("insert into hub_piloto_config (org_id, ligado, dias_aquecidos, atualizado_em) values ($1, true, 0, $2)", [m.org, T0.toISOString()]);
    const lead = await encontrado(m, "Marmoraria Desligou No Meio", 8);
    let pagas = 0;
    const revisor: ChamarRevisor = async (_p, ctx) => {
      if (doWhatsApp(ctx)) pagas += 1;
      await db.query("update hub_piloto_config set envio_ligado = false where org_id = $1", [m.org]);
      return { aprovado: true, motivos: [], modelo: MODELO_REVISOR };
    };
    const banco = clienteDoTeste();
    const hub = () => clienteDoTeste();
    const pacotes: DepsDoPacote = {
      banco: banco as unknown as BancoDosPacotes, agora: () => T0, urlBase: URL_BASE, geradores: geradoresPadrao(hub, SEM_REDE),
      elegibilidade: (o, l) => lerElegibilidade(banco as unknown as BancoDeElegibilidade, o, l),
      analiseDoRelatorio: async (o, id) => (await criarRepoRelatorios(hub()).porId(o, id))?.doc.analise ?? null,
    };
    const deps = { ...comHelena(depsDoCiclo(banco, revisor, { hub, pacotes, urlBase: URL_BASE, pacoteAutomatico: true })), orgs: async () => [m.org] };
    for (let i = 0; i < 8; i++) {
      const r = await rodarCiclo(deps, new Date(T0.getTime() + i * 10 * 60_000));
      for (const o of r.orgs) expect(o.erro).toBeUndefined();
      await pelaPrancheta(m.org);
    }
    expect(pagas).toBe(1);
    const pl = await linha("select etapa, situacao, motivo from hub_piloto_leads where org_id = $1 and lead_id = $2", [m.org, lead]);
    expect(pl).toMatchObject({ etapa: "mensagem", situacao: "andando" });
    expect(String(pl?.motivo)).toMatch(/aguardando envio/);
    expect(await linha("select count(*)::int n from hub_piloto_contatos where org_id = $1", [m.org])).toMatchObject({ n: 0 });

    await db.query("update hub_piloto_config set envio_ligado = true where org_id = $1", [m.org]);
    for (let i = 8; i < 10; i++) {
      const quando = T0.getTime() + i * 10 * 60_000;
      await db.rpc("hub_piloto_reservar", { p_org: m.org, p_instancia: m.inst, p_agora: new Date(quando - 30_000).toISOString(), p_intervalo_s: 300 });
      await rodarCiclo(deps, new Date(quando));
    }
    expect(["agendado", "enfileirado"]).toContain((await linha("select estado from hub_piloto_contatos where org_id = $1 and lead_id = $2 and tipo = 'primeiro'", [m.org, lead]))?.estado);
    expect(pagas).toBe(1);
  }, 120_000);
});

// 141 r4 (item 141, pausa de 29/11 19:40): a saudação não é a da hora da geração, e texto que a saúde conta como parecido
// não é agendado. Ciclo de produção (`rodarCiclo` + `depsDoCiclo`) e filas de produção no PGlite; nenhum envio real.
describe("141 r4: a abertura no ciclo real", () => {
  const montar = (m: Mundo, quando: () => Date, helena: DepsDoCiclo["helena"]) => {
    const banco = clienteDoTeste();
    const hub = () => clienteDoTeste();
    const pacotes: DepsDoPacote = {
      banco: banco as unknown as BancoDosPacotes, agora: quando, urlBase: URL_BASE, geradores: geradoresPadrao(hub, SEM_REDE),
      elegibilidade: (o, l) => lerElegibilidade(banco as unknown as BancoDeElegibilidade, o, l),
      analiseDoRelatorio: async (o, id) => (await criarRepoRelatorios(hub()).porId(o, id))?.doc.analise ?? null,
    };
    const base = depsDoCiclo(banco, async () => ({ aprovado: true, motivos: [], modelo: MODELO_REVISOR }), { hub, pacotes, urlBase: URL_BASE, pacoteAutomatico: true });
    return { ...base, helena, orgs: async () => [m.org] };
  };

  // a aprovação da revisora vale 24 h (`hub_piloto_revisao_valida`): o caso medido é véspera à noite → manhã seguinte
  it("gerada às 19:40 e enviada às 9h do dia útil seguinte: o texto que sai não tem saudação de hora nenhuma", async () => {
    const m = await semearOrg(db);
    const geracao = new Date("2026-11-19T22:40:00Z"); // quinta 19:40 em São Paulo
    const envio = new Date("2026-11-20T12:00:00Z"); // sexta 9h
    await db.query("insert into hub_piloto_config (org_id, ligado, dias_aquecidos, atualizado_em) values ($1, true, 0, $2)", [m.org, geracao.toISOString()]);
    const lead = await encontrado(m, "Marmoraria Turno Noite", 8);
    let quando = geracao;
    const pedidos: string[] = [];
    const deps = montar(m, () => quando, (_o, _l, _a, podeChamar) => async (p) => {
      if (!podeChamar()) throw new NaFila();
      if (p.user.startsWith("ABERTURA")) pedidos.push(`${p.system}\n${p.user}`);
      return helenaDeTeste()(p);
    });
    let agendado: Record<string, unknown> | undefined;
    for (let i = 0; i < 8 && !agendado; i++) {
      quando = new Date(geracao.getTime() + i * 10 * 60_000);
      const r = await rodarCiclo(deps, quando);
      for (const o of r.orgs) expect(o.erro).toBeUndefined();
      await pelaPrancheta(m.org);
      agendado = await linha("select id, texto, criado_em from hub_piloto_contatos where org_id = $1 and lead_id = $2 and estado = 'agendado'", [m.org, lead]);
    }
    expect(agendado).toBeDefined();
    expect(pedidos.length).toBeGreaterThan(0);
    for (const p of pedidos) expect(p).not.toContain("saudação de agora");

    const res = await db.rpc("hub_piloto_reservar", { p_org: m.org, p_instancia: m.inst, p_agora: envio.toISOString(), p_intervalo_s: 300 });
    expect(res.error).toBeNull();
    expect(res.data).toMatchObject({ enfileirado: true });
    const saiu = await linha("select f.texto from canais_fila f where f.org_id = $1", [m.org]);
    expect(saiu!.texto).toBe(agendado!.texto);
    expect(String(saiu!.texto)).toContain("Helena, da Nexyo");
    expect(String(saiu!.texto)).not.toMatch(/\b(bom dia|boa tarde|boa noite)\b/i);
  }, 120_000);

  it("parecida com o que já está agendado: reescreve UMA vez pedindo outra estrutura; parecida de novo, não agenda e vira tarefa", async () => {
    const m = await semearOrg(db);
    await db.query("insert into hub_piloto_config (org_id, ligado, dias_aquecidos, atualizado_em) values ($1, true, 0, $2)", [m.org, T0.toISOString()]);
    const a = await encontrado(m, "Marmoraria Igual Um", 9);
    const b = await encontrado(m, "Marmoraria Igual Dois", 10);
    // a Helena que só sabe um molde (o defeito medido): o mesmo texto, válido para as duas fichas
    const MOLDE = "Oi, tudo bem? Aqui é a Helena, da Nexyo. Vi que vocês trabalham com marmoraria em Joinville. Como os clientes costumam chegar até vocês hoje?";
    const pedidos = new Map<string, string[]>();
    let quando = T0;
    const deps = montar(m, () => quando, (_o, leadId, _a, podeChamar) => async (p) => {
      if (!podeChamar()) throw new NaFila();
      if (p.user.startsWith("ABERTURA") && /Canal: WhatsApp/.test(p.user)) {
        pedidos.set(leadId, [...(pedidos.get(leadId) ?? []), p.user]);
        return `<mensagem>${MOLDE}</mensagem>`;
      }
      return helenaDeTeste()(p);
    });
    const parado = () => linha("select lead_id, motivo from hub_piloto_leads where org_id = $1 and lead_id = any($2::uuid[]) and motivo like 'abertura não saiu:%'", [m.org, [a, b]]);
    const agendados = async () => (await db.query("select lead_id, texto, similaridade from hub_piloto_contatos where org_id = $1 and estado in ('agendado', 'enfileirado', 'enviado')", [m.org])).rows;
    let marca: Record<string, unknown> | undefined;
    for (let i = 0; i < 8 && !marca; i++) {
      quando = new Date(T0.getTime() + i * 10 * 60_000);
      const r = await rodarCiclo(deps, quando);
      for (const o of r.orgs) expect(o.erro).toBeUndefined();
      await pelaPrancheta(m.org);
      // a ponte puxa depois de cada rodada (sem ela o piloto se pausa: `ponte_sumiu`)
      expect((await db.rpc("hub_piloto_reservar", { p_org: m.org, p_instancia: m.inst, p_agora: new Date(quando.getTime() + 60_000).toISOString(), p_intervalo_s: 300 })).error).toBeNull();
      marca = await parado();
    }
    expect(marca, "o segundo lead não foi parado").toBeDefined();
    const saiu = await agendados();
    expect(saiu).toHaveLength(1);
    const segundo = saiu[0].lead_id === a ? b : a;
    expect(marca!.lead_id).toBe(segundo);
    expect(String(marca!.motivo)).toContain("texto_parecido");
    expect(String(marca!.motivo)).toContain("depois de 2 tentativas");
    const doSegundo = pedidos.get(segundo)!;
    expect(doSegundo).toHaveLength(2);
    expect(doSegundo[0]).not.toContain("OUTRA estrutura");
    expect(doSegundo[1]).toContain("OUTRA estrutura");
    const formato = (p: string) => /<formato>\n([\s\S]*?)<\/formato>/.exec(p)?.[1];
    expect(formato(doSegundo[1])).not.toBe(formato(doSegundo[0]));
    expect(await linha("select count(*)::int n from crm_tasks where org_id = $1 and lead_id = $2", [m.org, segundo])).toMatchObject({ n: 1 });
  }, 120_000);
});

// 141 r5: o teto de reprovadas é do banco (`c_teto_de_reprovadas`, 20270128: 6 pagas sem aprovar). Quando ele chega, o lead
// vira tarefa da equipe e ninguém paga outra revisão dele. Ciclo de produção sobre as migrações reais; nenhum envio real.
describe("141 r5: reprovação permanente no ciclo real", () => {
  // 3 rodadas por dia em 8 dias úteis: com o freio de 2 pagas por 24 h, sobra rodada depois da 6ª
  const DIAS = ["11-20", "11-23", "11-24", "11-25", "11-26", "11-27", "11-30", "12-01"];
  const rodadas = DIAS.flatMap((d) => [0, 10, 20].map((min) => new Date(Date.parse(`2026-${d}T15:00:00Z`) + min * 60_000)));

  async function sempreReprovado(m: Mundo) {
    let pagas = 0;
    const banco = clienteDoTeste();
    const hub = () => clienteDoTeste();
    let quando = T0;
    const pacotes: DepsDoPacote = {
      banco: banco as unknown as BancoDosPacotes, agora: () => quando, urlBase: URL_BASE, geradores: geradoresPadrao(hub, SEM_REDE),
      elegibilidade: (o, l) => lerElegibilidade(banco as unknown as BancoDeElegibilidade, o, l),
      analiseDoRelatorio: async (o, id) => (await criarRepoRelatorios(hub()).porId(o, id))?.doc.analise ?? null,
    };
    // a nota muda a cada vez, como a revisora de verdade: o pedido muda e a Helena escreve outro texto
    const deps = {
      ...comHelena(depsDoCiclo(banco, async () => ({ aprovado: false, motivos: [`pergunta genérica ${++pagas}`], modelo: MODELO_REVISOR }), { hub, pacotes, urlBase: URL_BASE, pacoteAutomatico: true })),
      orgs: async () => [m.org],
    };
    const porRodada: number[] = [];
    for (const r of rodadas) {
      quando = r;
      for (const o of (await rodarCiclo(deps, quando)).orgs) expect(o.erro).toBeUndefined();
      await pelaPrancheta(m.org);
      await db.rpc("hub_piloto_reservar", { p_org: m.org, p_instancia: m.inst, p_agora: new Date(r.getTime() + 60_000).toISOString(), p_intervalo_s: 300 });
      porRodada.push(pagas);
    }
    return { pagas, porRodada };
  }
  const tarefas = async (org: string, lead: string) =>
    (await db.query("select titulo, descricao, feito from crm_tasks where org_id = $1 and lead_id = $2", [org, lead])).rows;
  const configurar = (m: Mundo) => db.query(
    "insert into hub_piloto_config (org_id, ligado, envio_ligado, so_abordagem, dias_aquecidos, atualizado_em) values ($1, true, true, true, 0, $2)", [m.org, T0.toISOString()]);

  it("lead da fila: na 6ª reprovação paga vira UMA tarefa com o motivo, e nenhuma revisão é paga depois", async () => {
    const m = await semearOrg(db);
    await configurar(m);
    const id = await encontrado(m, "Marmoraria Sempre Reprovada", 21);
    const { pagas, porRodada } = await sempreReprovado(m);
    expect(pagas, porRodada.join(",")).toBe(6);
    expect(await tarefas(m.org, id)).toEqual([expect.objectContaining({
      titulo: "Abertura não saiu: escrever a 1ª mensagem para Marmoraria Sempre Reprovada",
      descricao: expect.stringMatching(/Nada foi enviado\. Motivo: a revisora reprovou até o limite.*pergunta genérica 6/),
    })]);
    expect(await linha("select situacao from hub_piloto_leads where org_id = $1 and lead_id = $2", [m.org, id])).toMatchObject({ situacao: "descartado" });
    expect(await linha("select count(*)::int n from hub_piloto_contatos where org_id = $1 and estado <> 'cancelado'", [m.org])).toMatchObject({ n: 0 });
  }, 240_000);

  // a linha segurada fica em `fila_do_dono`, que o `pular` do banco não mexe: sem encerrar, ela voltava para sempre
  it("abertura segurada: na 6ª reprovação paga sai da lista de reescrita, vira UMA tarefa e para de gastar", async () => {
    const m = await semearOrg(db);
    await configurar(m);
    const id = await encontrado(m, "Marmoraria Segurada Reprovada", 22);
    await db.query("set session_replication_role = replica"); // o texto antigo como está em produção, sem os gatilhos de agora
    try {
      await db.query(
        `insert into hub_piloto_contatos (org_id, lead_id, tipo, instancia_id, para, texto, variante, estado, liberar_em, criado_em)
         select $1, id, 'primeiro', $3, public.hub_ponte_telefone(telefone), 'Bom dia! Montamos um relatório do site de vocês.', 'sa.helena.v1', 'agendado', $4, $4
           from crm_leads where id = $2`, [m.org, id, m.inst, new Date(T0.getTime() - 3_600_000).toISOString()]);
    } finally { await db.query("set session_replication_role = origin"); }
    const { pagas, porRodada } = await sempreReprovado(m);
    expect(await linha("select count(*)::int n from hub_piloto_abertura_antiga where org_id = $1 and lead_id = $2", [m.org, id])).toMatchObject({ n: 1 });
    expect(pagas, porRodada.join(",")).toBe(6);
    expect(await tarefas(m.org, id)).toHaveLength(1);
    expect(await linha("select resultado from hub_piloto_abertura_antiga where org_id = $1 and lead_id = $2", [m.org, id])).toMatchObject({ resultado: "com_a_equipe" });
  }, 240_000);
});
