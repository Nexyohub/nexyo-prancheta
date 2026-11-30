import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBancoDaPonte, semearLead, semearOrg, type BancoDaPonte, type Mundo } from "@/lib/canais/ponte-banco-teste";
import { modeloAoVivo, type AoVivoBruto } from "./ao-vivo";
import { normalizar } from "./ao-vivo.servidor";

// A RPC `hub_piloto_ao_vivo` (migração 20261229) provada em PGlite: quem entra na tela, o que sai (nunca telefone nem e-mail),
// a isolação por organização e a cerca de "só o servidor". T0 = terça 24/11/2026, 12h em São Paulo.
const T0 = new Date("2026-11-24T15:00:00Z");
const antes = (min: number) => new Date(T0.getTime() - min * 60_000).toISOString();
const DESDE = "2026-11-23T00:00:00-03:00";

let db: BancoDaPonte;
beforeAll(async () => { db = await abrirBancoDaPonte(); }, 120_000);
afterAll(async () => { await db?.close(); });

type Lead = { id: string; para: string };
const ler = async (org: string, limite = 300): Promise<AoVivoBruto> => {
  const r = await db.rpc("hub_piloto_ao_vivo", { p_org: org, p_desde: DESDE, p_limite: limite, p_agora: T0.toISOString() });
  if (r.error) throw new Error(r.error.message);
  return normalizar(r.data);
};
const achar = (b: AoVivoBruto, id: string) => b.leads.find((l) => l.lead_id === id);

/** Um lead captado pela busca, com data e tags à escolha (a semente da ponte já dá celular único e nome). */
async function captado(m: Mundo, o: { criadoMin?: number; origem?: string; tags?: string[]; email?: string } = {}): Promise<Lead> {
  const lead = await semearLead(db, m, { stage: "novo" });
  await db.query("update crm_leads set origem = $2, created_at = $3, tags = $4, email = $5, instagram = 'perfil_teste' where id = $1",
    [lead.id, o.origem ?? "busca", antes(o.criadoMin ?? 60), o.tags ?? [], o.email ?? "contato-secreto@exemplo.test"]);
  return lead;
}

describe("quem entra na tela", () => {
  it("lead novo da busca entra; antigo, de outra origem, backlog-330 e standby ficam de fora", async () => {
    const m = await semearOrg(db);
    const novo = await captado(m, { criadoMin: 30 });
    const antigo = await captado(m, { criadoMin: 60 * 24 * 3 }); // 21/11
    const doMapa = await captado(m, { origem: "importacao" });
    const backlog = await captado(m, { tags: ["backlog-330"] });
    const standby = await captado(m, { tags: ["standby"] });
    const r = await ler(m.org);
    expect(achar(r, novo.id)).toBeTruthy();
    for (const fora of [antigo, doMapa, backlog, standby]) expect(achar(r, fora.id), fora.id).toBeUndefined();
  });

  it("lead de outra origem entra quando tem linha em hub_piloto_leads, desde que seja de 23/11 em diante", async () => {
    const m = await semearOrg(db);
    const dono = await captado(m, { criadoMin: 90, origem: "indicacao" });
    await db.query("insert into hub_piloto_leads (org_id, lead_id, etapa, situacao, motivo, atualizado_em) values ($1, $2, 'revisao', 'fila_do_dono', 'revisora reprovou', $3)", [m.org, dono.id, antes(20)]);
    expect(achar(await ler(m.org), dono.id)).toMatchObject({ etapa: "revisao", situacao: "fila_do_dono", motivo: "revisora reprovou" });
  });

  it("P1: backlog-330 e standby ficam fora também quando o lead TEM linha em hub_piloto_leads", async () => {
    const m = await semearOrg(db);
    const backlog = await captado(m, { tags: ["backlog-330"] });
    const standby = await captado(m, { tags: ["standby"] });
    const normal = await captado(m);
    for (const l of [backlog, standby, normal]) {
      await db.query("insert into hub_piloto_leads (org_id, lead_id, etapa, situacao, motivo, atualizado_em) values ($1, $2, 'mensagem', 'parado', 'cancelado: backlog', $3)", [m.org, l.id, antes(5)]);
    }
    const r = await ler(m.org);
    expect(achar(r, backlog.id)).toBeUndefined();
    expect(achar(r, standby.id)).toBeUndefined();
    expect(achar(r, normal.id)).toBeTruthy();
  });

  it("P1: lead que ganhou a tag DEPOIS de entrar no piloto sai da tela na leitura seguinte", async () => {
    const m = await semearOrg(db);
    const l = await captado(m);
    await db.query("insert into hub_piloto_leads (org_id, lead_id, etapa, situacao, atualizado_em) values ($1, $2, 'relatorio', 'andando', $3)", [m.org, l.id, antes(5)]);
    expect(achar(await ler(m.org), l.id)).toBeTruthy();
    await db.query("update crm_leads set tags = array['backlog-330'] where id = $1", [l.id]);
    expect(achar(await ler(m.org), l.id)).toBeUndefined();
  });

  it("P1: lead de teste de antes de 23/11 sai da tela mesmo com linha em hub_piloto_leads", async () => {
    const m = await semearOrg(db);
    const velho = await captado(m, { criadoMin: 60 * 24 * 10, origem: "indicacao" });
    await db.query("insert into hub_piloto_leads (org_id, lead_id, etapa, situacao, atualizado_em) values ($1, $2, 'relatorio', 'andando', $3)", [m.org, velho.id, antes(5)]);
    expect(achar(await ler(m.org), velho.id)).toBeUndefined();
  });

  it("isola por organização: o lead de uma não aparece na outra", async () => {
    const a = await semearOrg(db);
    const b = await semearOrg(db);
    const deA = await captado(a);
    await captado(b);
    const r = await ler(b.org);
    expect(achar(r, deA.id)).toBeUndefined();
    expect(r.leads).toHaveLength(1);
  });

  it("respeita o limite e traz o mais recente primeiro", async () => {
    const m = await semearOrg(db);
    const velho = await captado(m, { criadoMin: 300 });
    const meio = await captado(m, { criadoMin: 100 });
    const novo = await captado(m, { criadoMin: 5 });
    const r = await ler(m.org, 2);
    expect(r.leads.map((l) => l.lead_id)).toEqual([novo.id, meio.id]);
    expect(achar(r, velho.id)).toBeUndefined();
  });
});

describe("o que sai e o que nunca sai", () => {
  it("nenhum telefone nem e-mail no retorno; só os indicadores", async () => {
    const m = await semearOrg(db);
    const lead = await captado(m, { email: "dono-do-negocio@exemplo.test" });
    const bruto = await db.rpc("hub_piloto_ao_vivo", { p_org: m.org, p_desde: DESDE, p_limite: 10, p_agora: T0.toISOString() });
    const texto = JSON.stringify(bruto.data);
    expect(texto).not.toContain("dono-do-negocio");
    expect(texto).not.toContain("exemplo.test");
    expect(texto).not.toContain(lead.para);
    expect(texto).not.toMatch(/\(41\)|99\d{3}-\d{4}/);
    expect(achar(normalizar(bruto.data), lead.id)).toMatchObject({ tem_celular: true, tem_rede: true, tem_site: false });
  });

  it("só o servidor executa (sem service role a função recusa)", async () => {
    const m = await semearOrg(db);
    await db.query(`select set_config('request.jwt.claims', '{"role":"authenticated"}', false)`);
    await expect(db.query("select public.hub_piloto_ao_vivo($1)", [m.org])).rejects.toThrow(/só o servidor/);
    await db.query(`select set_config('request.jwt.claims', '{"role":"service_role"}', false)`);
  });
});

describe("os fatos de cada etapa", () => {
  it("conferência do WhatsApp: pedida (conferindo), sem WhatsApp e confirmada", async () => {
    const m = await semearOrg(db);
    const a = await captado(m);
    const b = await captado(m);
    const c = await captado(m);
    await db.query("insert into hub_piloto_verificacoes (org_id, lead_id, instancia_id, para, pedido_em) values ($1, $2, $3, $4, $5)", [m.org, a.id, m.inst, a.para, antes(5)]);
    await db.query("insert into hub_piloto_verificacoes (org_id, lead_id, instancia_id, para, pedido_em, respondido_em, existe) values ($1, $2, $3, $4, $5, $5, false)", [m.org, b.id, m.inst, b.para, antes(5)]);
    await db.query("update crm_leads set whatsapp_verificado_em = $2 where id = $1", [c.id, antes(5)]);
    const r = await ler(m.org);
    expect([achar(r, a.id)!.whatsapp, achar(r, b.id)!.whatsapp, achar(r, c.id)!.whatsapp]).toEqual(["conferindo", "sem", "ok"]);
    // e a tela já traduz: número sem WhatsApp = análise parada
    const modelo = modeloAoVivo(r, T0);
    expect(modelo.leads.find((l) => l.id === b.id)).toMatchObject({ etapa: "analise", situacao: "parado" });
  });

  it("triagem qualificada, pacote com peças e contato enviado que recebeu resposta = etapa 'resposta'", async () => {
    const m = await semearOrg(db);
    const lead = await captado(m);
    await db.query("insert into crm_events (org_id, user_id, lead_id, tipo, texto, dados, created_at) values ($1, $2, $3, 'triagem_prospeccao', '', $4, $5)",
      [m.org, m.dono, lead.id, JSON.stringify({ decisao: "qualificado" }), antes(50)]);
    await db.query("insert into hub_pacotes (org_id, lead_id, status, etapas) values ($1, $2, 'pronto', $3)", [m.org, lead.id,
      JSON.stringify({ relatorio: { status: "pronto" }, proposta: { status: "pronto" }, demo: { status: "pronto" }, site: { status: "aguardando", motivo: "já tem site bom" } })]);
    await db.query("insert into hub_piloto_leads (org_id, lead_id, etapa, situacao, atualizado_em) values ($1, $2, 'atendimento', 'andando', $3)", [m.org, lead.id, antes(10)]);
    await db.query(`select set_config('request.jwt.claims', '{"role":"service_role"}', false)`);
    await db.query("insert into hub_piloto_contatos (org_id, lead_id, tipo, instancia_id, para, texto, estado, liberar_em, enviado_em, criado_em, enfileirado_em) values ($1, $2, 'primeiro', $3, $4, 'oi', 'enviado', $5, $5, $5, $5)",
      [m.org, lead.id, m.inst, lead.para, antes(30)]);
    const conv = (await db.query("insert into conversas (org_id, contato_id, instancia_id, canal, estado, ultima_msg_em) values ($1, $2, $3, 'whatsapp', 'aberta', $4) returning id", [m.org, lead.id, m.inst, antes(5)])).rows[0].id as string;
    await db.query("insert into mensagens (conversa_id, org_id, direcao, texto, criado_em) values ($1, $2, 'entrada', 'oi, pode falar', $3)", [conv, m.org, antes(5)]);

    const r = await ler(m.org);
    const l = achar(r, lead.id)!;
    expect(l).toMatchObject({ triagem: "qualificado", contato_estado: "enviado", contato_canal: "whatsapp", respondeu: true, conversa_id: conv, pacote_status: "pronto" });
    expect(l.pecas).toMatchObject({ relatorio: "pronto", site: "aguardando", site_motivo: "já tem site bom" });
    const modelo = modeloAoVivo(r, T0).leads.find((x) => x.id === lead.id)!;
    expect(modelo).toMatchObject({ etapa: "resposta", situacao: "concluido" });
    expect(modelo.passos.find((p) => p.chave === "site")!.estado).toBe("pulado");
    expect(modelo.links.conversa).toBe(`/crm/conversas/${conv}`);
  });

  it("P2: respondeu ao primeiro; o seguimento foi cancelado depois: continua 'Resposta' e traz o primeiro envio", async () => {
    const m = await semearOrg(db);
    const lead = await captado(m);
    await db.query("insert into hub_piloto_leads (org_id, lead_id, etapa, situacao, atualizado_em) values ($1, $2, 'atendimento', 'andando', $3)", [m.org, lead.id, antes(10)]);
    await db.query(`select set_config('request.jwt.claims', '{"role":"service_role"}', false)`);
    await db.query("insert into hub_piloto_contatos (org_id, lead_id, tipo, instancia_id, para, texto, estado, liberar_em, enviado_em, criado_em, enfileirado_em) values ($1, $2, 'primeiro', $3, $4, 'oi', 'enviado', $5, $5, $5, $5)", [m.org, lead.id, m.inst, lead.para, antes(300)]);
    await db.query("insert into hub_piloto_contatos (org_id, lead_id, tipo, instancia_id, para, texto, estado, motivo, liberar_em, criado_em, resolvido_em) values ($1, $2, 'seguimento', $3, $4, 'e então?', 'cancelado', 'humano_respondeu', $5, $5, $5)", [m.org, lead.id, m.inst, lead.para, antes(10)]);
    const conv = (await db.query("insert into conversas (org_id, contato_id, instancia_id, canal, estado, ultima_msg_em) values ($1, $2, $3, 'whatsapp', 'aberta', $4) returning id", [m.org, lead.id, m.inst, antes(100)])).rows[0].id as string;
    await db.query("insert into mensagens (conversa_id, org_id, direcao, texto, criado_em) values ($1, $2, 'entrada', 'oi, pode falar', $3)", [conv, m.org, antes(100)]);
    const r = await ler(m.org);
    const l = achar(r, lead.id)!;
    expect(l).toMatchObject({ contato_tipo: "seguimento", contato_estado: "cancelado", respondeu: true });
    expect(l.primeiro_envio_em).toBeTruthy();
    expect(modeloAoVivo(r, T0).leads.find((x) => x.id === lead.id)).toMatchObject({ etapa: "resposta", situacao: "concluido" });
  });

  it("P2: o primeiro saiu, sem resposta, e o seguimento está na fila: continua 'Enviado' (não regride para 'Agendado')", async () => {
    const m = await semearOrg(db);
    const lead = await captado(m);
    await db.query("insert into hub_piloto_leads (org_id, lead_id, etapa, situacao, atualizado_em) values ($1, $2, 'atendimento', 'andando', $3)", [m.org, lead.id, antes(10)]);
    await db.query(`select set_config('request.jwt.claims', '{"role":"service_role"}', false)`);
    await db.query("insert into hub_piloto_contatos (org_id, lead_id, tipo, instancia_id, para, texto, estado, liberar_em, enviado_em, criado_em, enfileirado_em) values ($1, $2, 'primeiro', $3, $4, 'oi', 'enviado', $5, $5, $5, $5)", [m.org, lead.id, m.inst, lead.para, antes(60 * 30)]);
    await db.query("insert into hub_piloto_contatos (org_id, lead_id, tipo, instancia_id, para, texto, estado, liberar_em, criado_em) values ($1, $2, 'seguimento', $3, $4, 'e então?', 'enfileirado', $5, $5)", [m.org, lead.id, m.inst, lead.para, antes(1)]);
    const modelo = modeloAoVivo(await ler(m.org), T0).leads.find((x) => x.id === lead.id)!;
    expect(modelo).toMatchObject({ etapa: "enviado", situacao: "andando" });
    expect(modelo.motivo).toMatch(/seguimento/i);
  });

  it("opt-out do lead (ou de qualquer contato) chega à tela: 'Descartado'", async () => {
    const m = await semearOrg(db);
    const a = await captado(m);
    const b = await captado(m);
    await db.query("update crm_leads set whatsapp_optout = true where id = $1", [a.id]);
    await db.query("insert into hub_piloto_leads (org_id, lead_id, etapa, situacao, atualizado_em) values ($1, $2, 'atendimento', 'andando', $3)", [m.org, b.id, antes(10)]);
    await db.query(`select set_config('request.jwt.claims', '{"role":"service_role"}', false)`);
    await db.query("insert into hub_piloto_contatos (org_id, lead_id, tipo, instancia_id, para, texto, estado, liberar_em, enviado_em, criado_em, enfileirado_em, optout_em) values ($1, $2, 'primeiro', $3, $4, 'oi', 'enviado', $5, $5, $5, $5, $5)", [m.org, b.id, m.inst, b.para, antes(60)]);
    const r = await ler(m.org);
    expect([achar(r, a.id)!.optout, achar(r, b.id)!.optout]).toEqual([true, true]);
    expect(modeloAoVivo(r, T0).leads.find((x) => x.id === b.id)).toMatchObject({ situacao: "descartado", parado: false });
  });

  it("rodada 5: os instantes de cada etapa chegam da RPC (migração 20261230) e a trilha calcula o tempo de cada uma", async () => {
    const m = await semearOrg(db);
    const lead = await captado(m, { criadoMin: 300 });
    // conferência do WhatsApp pedida (299) e respondida; triagem qualificada (297)
    await db.query(`select set_config('request.jwt.claims', '{"role":"service_role"}', false)`);
    await db.query("insert into hub_piloto_verificacoes (org_id, lead_id, instancia_id, para, pedido_em, respondido_em, existe) values ($1, $2, $3, $4, $5, $6, true)", [m.org, lead.id, m.inst, lead.para, antes(299), antes(298)]);
    await db.query("insert into crm_events (org_id, user_id, lead_id, tipo, texto, dados, created_at) values ($1, $2, $3, 'triagem_prospeccao', '', $4, $5)", [m.org, m.dono, lead.id, JSON.stringify({ decisao: "qualificado" }), antes(297)]);
    // pacote com as peças e o `em` de cada uma
    await db.query("insert into hub_pacotes (org_id, lead_id, status, criado_em, etapas) values ($1, $2, 'pronto', $3, $4)", [m.org, lead.id, antes(296), JSON.stringify({
      relatorio: { status: "pronto", em: antes(285) }, site: { status: "pronto", em: antes(270) }, demo: { status: "pronto", em: antes(269) }, proposta: { status: "pronto", em: antes(260) } })]);
    await db.query("insert into hub_piloto_leads (org_id, lead_id, etapa, situacao, atualizado_em) values ($1, $2, 'atendimento', 'andando', $3)", [m.org, lead.id, antes(10)]);
    await db.query("insert into hub_piloto_contatos (org_id, lead_id, tipo, instancia_id, para, texto, estado, liberar_em, enviado_em, criado_em, enfileirado_em) values ($1, $2, 'primeiro', $3, $4, 'oi', 'enviado', $5, $6, $5, $6)", [m.org, lead.id, m.inst, lead.para, antes(249), antes(200)]);
    const conv = (await db.query("insert into conversas (org_id, contato_id, instancia_id, canal, estado, ultima_msg_em) values ($1, $2, $3, 'whatsapp', 'aberta', $4) returning id", [m.org, lead.id, m.inst, antes(150)])).rows[0].id as string;
    await db.query("insert into mensagens (conversa_id, org_id, direcao, texto, criado_em) values ($1, $2, 'entrada', 'oi', $3), ($1, $2, 'entrada', 'tudo bem?', $4)", [conv, m.org, antes(150), antes(140)]);

    const bruto = achar(await ler(m.org), lead.id)!;
    const dt = (iso: string | null) => (iso ? new Date(iso).getTime() : null);
    expect(dt(bruto.verificacao_pedido_em)).toBe(dt(antes(299)));
    expect(dt(bruto.triagem_em)).toBe(dt(antes(297)));
    expect(dt(bruto.pacote_criado_em)).toBe(dt(antes(296)));
    expect(dt(bruto.pecas_em!.relatorio)).toBe(dt(antes(285)));
    expect(dt(bruto.pecas_em!.site)).toBe(dt(antes(270)));
    expect(dt(bruto.pecas_em!.proposta)).toBe(dt(antes(260)));
    expect(dt(bruto.primeiro_contato_em)).toBe(dt(antes(249)));
    expect(dt(bruto.primeiro_envio_em)).toBe(dt(antes(200)));
    expect(dt(bruto.resposta_em)).toBe(dt(antes(150))); // a PRIMEIRA mensagem do lead depois do envio, não a última

    const trilha = modeloAoVivo(await ler(m.org), T0).leads.find((x) => x.id === lead.id)!.trilha;
    const min = (c: string) => trilha.passos.find((p) => p.chave === c)!.duracaoMs! / 60_000;
    expect([min("captado"), min("analise"), min("relatorio"), min("site"), min("proposta"), min("enviado")]).toEqual([1, 2, 12, 15, 10, 50]);
    expect(trilha).toMatchObject({ posicao: 9, fracao: 1, atualDesde: null });
  });

  it("rodada 5: lead sem nada além de captado traz os instantes nulos, sem estourar", async () => {
    const m = await semearOrg(db);
    const lead = await captado(m);
    const b = achar(await ler(m.org), lead.id)!;
    expect([b.triagem_em, b.verificacao_pedido_em, b.pacote_criado_em, b.primeiro_contato_em, b.resposta_em, b.pecas_em?.relatorio ?? null]).toEqual([null, null, null, null, null, null]);
  });

  it("topo: piloto ligado, teto e vagas do dia, janela da ponte e o ciclo", async () => {
    const m = await semearOrg(db);
    await db.query("insert into hub_piloto_config (org_id, ligado, ciclo_em, atualizado_em) values ($1, true, $2, $2)", [m.org, antes(4)]);
    const { topo } = await ler(m.org);
    expect(topo.ligado).toBe(true);
    expect(Number(topo.teto_hoje)).toBeGreaterThan(0);
    expect(Number(topo.vagas_hoje)).toBeLessThanOrEqual(Number(topo.teto_hoje));
    expect(Number(topo.enviados_hoje)).toBe(0);
    expect(topo.janela_aberta).toBe(true); // terça 12h em SP
    expect(topo.ciclo_em).toBeTruthy();
  });

  it("sem config do piloto: desligado, sem teto, e a função não estoura", async () => {
    const m = await semearOrg(db);
    const { topo, leads } = await ler(m.org);
    expect(topo).toMatchObject({ ligado: false, pausado: false });
    expect(Number(topo.teto_hoje)).toBe(0);
    expect(leads).toEqual([]);
  });
});

// ---------- rodada 6 (migração 20270110): o progresso de cada lead ----------

describe("progresso: os campos novos da RPC", () => {
  const servico = () => db.query(`select set_config('request.jwt.claims', '{"role":"service_role"}', false)`);
  const pacoteDe = async (m: Mundo, lead: Lead, status: string, etapas: object) =>
    (await db.query("insert into hub_pacotes (org_id, lead_id, status, etapas) values ($1, $2, $3, $4) returning id", [m.org, lead.id, status, JSON.stringify(etapas)])).rows[0].id as string;

  it("Prancheta: pedido pendente ou em andamento no fio do pacote aparece com a hora; pedido encerrado não", async () => {
    const m = await semearOrg(db);
    const a = await captado(m);
    const b = await captado(m);
    const c = await captado(m);
    const pa = await pacoteDe(m, a, "aguardando_prancheta", { site: { status: "pronto" } });
    const pb = await pacoteDe(m, b, "aguardando_prancheta", { site: { status: "pronto" } });
    const pc = await pacoteDe(m, c, "pronto", { site: { status: "pronto" } });
    const pedido = (pacote: string, lead: Lead, status: string, em: string) => db.query(
      "insert into hub_fila_agente (org_id, fio, papel, lead_id, pergunta, status, criado_em) values ($1, $2, 'producao-sites', $3, 'site', $4, $5)", [m.org, `prancheta:${pacote}`, lead.id, status, em]);
    await pedido(pa, a, "pendente", antes(40));
    await pedido(pb, b, "em_andamento", antes(7));
    await pedido(pc, c, "respondida", antes(90));
    const r = await ler(m.org);
    expect(achar(r, a.id)).toMatchObject({ prancheta: "pendente" });
    expect(new Date(achar(r, a.id)!.prancheta_em!).getTime()).toBe(new Date(antes(40)).getTime());
    expect(achar(r, b.id)).toMatchObject({ prancheta: "em_andamento" });
    expect(achar(r, c.id)).toMatchObject({ prancheta: null, prancheta_em: null });
    const modelo = modeloAoVivo(r, T0).leads;
    expect(modelo.find((l) => l.id === a.id)!.andamento.find((i) => i.chave === "site")).toMatchObject({ estado: "prancheta_na_fila" });
    expect(modelo.find((l) => l.id === b.id)!.andamento.find((i) => i.chave === "site")).toMatchObject({ estado: "prancheta_trabalhando" });
  });

  it("site_erro: só a classe do erro (robots, tempo, fora do ar, outro); o texto do erro, com o endereço do lead, nunca sai", async () => {
    const m = await semearOrg(db);
    const ls = [await captado(m), await captado(m), await captado(m), await captado(m), await captado(m)];
    const erros = ["o robots.txt de https://padaria-secreta.example/ proíbe a medição", "timeout depois de 20 s em padaria-secreta.example", "HTTP 503 em padaria-secreta.example", "falha estranha para contato@padaria-secreta.example", null];
    for (const [i, l] of ls.entries()) await pacoteDe(m, l, "falhou", { site: erros[i] ? { status: "falhou", erro: erros[i] } : { status: "pronto" } });
    const bruto = await db.rpc("hub_piloto_ao_vivo", { p_org: m.org, p_desde: DESDE, p_limite: 10, p_agora: T0.toISOString() });
    expect(JSON.stringify(bruto.data)).not.toContain("padaria-secreta");
    const r = normalizar(bruto.data);
    expect(ls.map((l) => achar(r, l.id)!.site_erro)).toEqual(["robots", "tempo_esgotado", "indisponivel", "outro", null]);
  });

  it("revisao_motivo: o banco classifica o 1º motivo da última revisão e devolve só o código; texto com URL ou telefone nunca sai", async () => {
    const m = await semearOrg(db);
    const a = await captado(m);
    const b = await captado(m);
    const c = await captado(m);
    const d = await captado(m);
    const rev = (lead: Lead, motivos: string[], em: string) => db.query(
      "insert into hub_piloto_revisoes (org_id, lead_id, tipo, texto_md5, aprovado, revisor, autor, motivos, criado_em) values ($1, $2, 'primeiro', md5($3), false, 'revisor-a', 'autor-b', $4, $5)", [m.org, lead.id, lead.id, JSON.stringify(motivos), em]);
    await rev(a, ["mensagem vazia"], antes(90)); // a antiga não vale
    await rev(a, ["mensagem cita preço", "link fora do Hub: https://x.test"], antes(10));
    await rev(b, ["fale com o dono no 41 99999-0000"], antes(10)); // texto livre da revisora de IA, com telefone
    await rev(c, ["link fora do Hub: https://padaria-secreta.example/oferta?tel=41999990000"], antes(10)); // a URL sai da mensagem do lead
    await rev(d, [], antes(10));
    for (const l of [a, b, c, d]) await pacoteDe(m, l, "pronto", {});
    const bruto = await db.rpc("hub_piloto_ao_vivo", { p_org: m.org, p_desde: DESDE, p_limite: 10, p_agora: T0.toISOString() });
    const texto = JSON.stringify(bruto.data);
    for (const hostil of ["99999", "padaria-secreta", "x.test", "41999990000", "fale com o dono"]) expect(texto).not.toContain(hostil);
    const r = normalizar(bruto.data);
    expect(["a", "b", "c", "d"].map((k) => achar(r, { a, b, c, d }[k as "a"]!.id)!.revisao_motivo)).toEqual(["cita_preco", "outro", "link_fora_do_hub", "sem_motivo"]);
    const modelo = modeloAoVivo(r, T0).leads;
    expect(modelo.find((l) => l.id === a.id)!.andamento.find((i) => i.chave === "revisao")).toMatchObject({ estado: "revisao_reprovada", motivo: "cita_preco" });
    expect(modelo.find((l) => l.id === b.id)!.andamento.find((i) => i.chave === "revisao")).toMatchObject({ motivo: "outro" });
    expect(JSON.stringify(modelo.find((l) => l.id === b.id))).not.toContain("99999");
  });

  it("topo: envio_ligado vem da config (padrão ligado) e o aviso do modelo acompanha", async () => {
    const m = await semearOrg(db);
    expect((await ler(m.org)).topo.envio_ligado).toBe(true); // sem config: ligado
    await db.query("insert into hub_piloto_config (org_id, ligado, envio_ligado, ciclo_em, atualizado_em) values ($1, true, false, $2, $2)", [m.org, antes(3)]);
    const r = await ler(m.org);
    expect(r.topo.envio_ligado).toBe(false);
    expect(modeloAoVivo(r, T0).topo).toMatchObject({ envioLigado: false, aviso: { codigo: "envio_desligado" } });
  });

  it("canais: WhatsApp traz entregue e lido da fila da ponte; e-mail só o enviado; DM aguardando; resposta por canal", async () => {
    const m = await semearOrg(db);
    const lead = await captado(m);
    await servico();
    const fila = (await db.query("insert into canais_fila (org_id, instancia_id, para, texto, estado, provedor_msg_id, entregue_em, lido_em) values ($1, $2, $3, 'oi', 'enviado', 'wamid-1', $4, $5) returning id", [m.org, m.inst, lead.para, antes(28), antes(20)])).rows[0].id as string;
    await db.query("insert into hub_piloto_contatos (org_id, lead_id, tipo, instancia_id, para, texto, estado, liberar_em, enviado_em, criado_em, enfileirado_em, fila_item_id) values ($1, $2, 'primeiro', $3, $4, 'oi', 'enviado', $5, $5, $5, $5, $6)", [m.org, lead.id, m.inst, lead.para, antes(30), fila]);
    await db.query("insert into hub_piloto_revisoes (org_id, lead_id, tipo, texto_md5, aprovado, revisor, autor, criado_em) values ($1, $2, 'primeiro', md5('oi'), true, 'revisor-a', 'autor-b', $3)", [m.org, lead.id, antes(27)]);
    const canalIns = (canal: string, estado: string, enviado: string | null) => db.query(
      "insert into hub_piloto_contatos_canal (org_id, lead_id, tipo, canal, para, assunto, texto, estado, liberar_em, enviado_em, criado_em) values ($1, $2, 'primeiro', $3, $4, case when $3 = 'email' then 'assunto' end, 'oi', $5, $6, $7, $6)",
      [m.org, lead.id, canal, canal === "email" ? "alguem@example.test" : "perfil_teste", estado, antes(25), enviado]);
    await canalIns("email", "enviado", antes(25));
    // o índice único aceita um primeiro contato por lead nos canais de fora do WhatsApp: a DM mora em outro lead
    const dm = await captado(m);
    await db.query("insert into hub_piloto_revisoes (org_id, lead_id, tipo, texto_md5, aprovado, revisor, autor, criado_em) values ($1, $2, 'primeiro', md5('oi'), true, 'revisor-a', 'autor-b', $3)", [m.org, dm.id, antes(27)]);
    await db.query("insert into hub_piloto_contatos_canal (org_id, lead_id, tipo, canal, para, texto, estado, liberar_em, criado_em) values ($1, $2, 'primeiro', 'instagram', 'perfil_teste', 'oi', 'aguardando_manual', $3, $3)", [m.org, dm.id, antes(25)]);
    const conv = (await db.query("insert into conversas (org_id, contato_id, instancia_id, canal, estado, ultima_msg_em) values ($1, $2, $3, 'email', 'aberta', $4) returning id", [m.org, lead.id, m.inst, antes(5)])).rows[0].id as string;
    await db.query("insert into mensagens (conversa_id, org_id, direcao, texto, criado_em) values ($1, $2, 'entrada', 'oi', $3)", [conv, m.org, antes(5)]);

    const bruto = await db.rpc("hub_piloto_ao_vivo", { p_org: m.org, p_desde: DESDE, p_limite: 10, p_agora: T0.toISOString() });
    const texto = JSON.stringify(bruto.data);
    expect(texto).not.toContain("alguem@example.test");
    expect(texto).not.toContain("perfil_teste");
    expect(texto).not.toContain(lead.para);
    const b = achar(normalizar(bruto.data), lead.id)!;
    const por = Object.fromEntries(b.canais.map((c) => [c.canal, c]));
    expect(Object.keys(por).sort()).toEqual(["email", "whatsapp"]);
    expect(por.whatsapp).toMatchObject({ estado: "enviado", respondeu: false });
    expect(new Date(por.whatsapp.entregue_em!).getTime()).toBe(new Date(antes(28)).getTime());
    expect(new Date(por.whatsapp.lido_em!).getTime()).toBe(new Date(antes(20)).getTime());
    expect(por.email).toMatchObject({ estado: "enviado", entregue_em: null, lido_em: null, respondeu: true });
    const ig = achar(normalizar(bruto.data), dm.id)!.canais;
    expect(ig).toEqual([expect.objectContaining({ canal: "instagram", estado: "aguardando_manual", enviado_em: null, respondeu: false })]);
    const modelo = modeloAoVivo(await ler(m.org), T0).leads;
    const ands = Object.fromEntries(modelo.find((l) => l.id === lead.id)!.andamento.map((i) => [i.chave, i.estado]));
    expect(ands).toMatchObject({ envio_whatsapp: "lido", envio_email: "respondeu" });
    expect(modelo.find((l) => l.id === dm.id)!.andamento.find((i) => i.chave === "envio_instagram")).toMatchObject({ estado: "aguardando_envio_assistido" });
  });

  it("lead sem nenhum contato traz canais vazio, e a RPC nunca devolve telefone nem e-mail no JSON todo", async () => {
    const m = await semearOrg(db);
    const lead = await captado(m, { email: "dono-secreto@exemplo.test" });
    const bruto = await db.rpc("hub_piloto_ao_vivo", { p_org: m.org, p_desde: DESDE, p_limite: 10, p_agora: T0.toISOString() });
    expect(achar(normalizar(bruto.data), lead.id)!.canais).toEqual([]);
    const texto = JSON.stringify(bruto.data);
    expect(texto).not.toContain("dono-secreto");
    expect(texto).not.toMatch(/(?<![\w-])\(?\d{2}\)?[\s.-]?9?\d{4}[\s.-]\d{4}(?![\w-])/);
  });
});
