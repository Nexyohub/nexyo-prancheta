// A Aurora vê e opera o Hub (pedido do dono, 24/11): uma prova por ferramenta nova, uma por trava e a de que nenhuma ação
// executa sem confirmação. Banco em memória (fixture), leads fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarBancoFixture } from "../src/banco.mjs";
import { criarFerramentas, NOMES_FERRAMENTAS } from "../src/ferramentas.mjs";
import { bloqueioDoLead, citaPreco, pedidoPedeContato, perguntaCitaLead, sanear, temTelefone } from "../src/travas.mjs";

const ORG = "org-a";
const L_NOVO = "aaaaaaaa-0000-4000-8000-000000000001";
const L_BACKLOG = "aaaaaaaa-0000-4000-8000-000000000002";
const L_OPTOUT = "aaaaaaaa-0000-4000-8000-000000000003";
const L_ANTIGO = "aaaaaaaa-0000-4000-8000-000000000004";
const L_OUTRA_ORG = "aaaaaaaa-0000-4000-8000-000000000005";
const C_AGENDADO = "cccccccc-0000-4000-8000-000000000001";
const C_BACKLOG = "cccccccc-0000-4000-8000-000000000002";
const C_INSTAGRAM = "cccccccc-0000-4000-8000-000000000003";
const AGORA = "2026-11-24T15:00:00.000Z";
const SEGREDO = "segredo-que-nao-pode-sair-123";

const lead = (id, p = {}) => ({
  id, org_id: ORG, nome: `Lead ${id.slice(-1)}`, segmento: "clínica", stage_key: "novo", score: 50, tags: [], created_at: "2026-11-23T12:00:00Z",
  telefone: "+55 62 99876-5432", email: "dono@clinica.invalid", whatsapp_optout: false, email_optout: false, ...p,
});

function dados(pergunta = "como está o piloto hoje?") {
  return {
    crm_leads: [
      lead(L_NOVO), lead(L_BACKLOG, { tags: ["backlog-330"] }), lead(L_OPTOUT, { whatsapp_optout: true }), lead(L_ANTIGO, { created_at: "2026-10-01T12:00:00Z" }),
      lead(L_OUTRA_ORG, { org_id: "org-b" }),
    ],
    crm_stages: [{ org_id: ORG, key: "novo", nome: "Novo" }, { org_id: ORG, key: "em_contato", nome: "Em contato" }],
    hub_fila_agente: [{ id: "pedido-1", org_id: ORG, fio: "aurora:u1", papel: "aurora", pergunta, contexto: {}, status: "em_andamento" }],
    hub_piloto_config: [{ org_id: ORG, ligado: true, pausado: false, pausa_motivo: null, proximo_envio_em: "2026-11-24T15:10:00Z", ponte_vista_em: "2026-11-24T14:59:00Z", receitas: [{ preco: "R$ 1.500" }] }],
    hub_piloto_contatos: [
      { id: C_AGENDADO, org_id: ORG, lead_id: L_NOVO, tipo: "primeiro", para: "5562998765432", texto: "Oi", estado: "agendado", liberar_em: "2026-11-24T16:00:00Z", criado_em: "2026-11-24T10:00:00Z" },
      { id: C_BACKLOG, org_id: ORG, lead_id: L_BACKLOG, tipo: "primeiro", para: "5562911112222", texto: "Oi", estado: "agendado", liberar_em: "2026-11-24T16:00:00Z", criado_em: "2026-11-24T10:00:00Z" },
      { id: "cccccccc-0000-4000-8000-000000000009", org_id: ORG, lead_id: L_NOVO, tipo: "seguimento", para: "x", texto: "x", estado: "enviado", liberar_em: "2026-11-24T09:00:00Z", enviado_em: "2026-11-24T09:01:00Z", criado_em: "2026-11-24T09:00:00Z" },
    ],
    hub_piloto_contatos_canal: [{ id: C_INSTAGRAM, org_id: ORG, lead_id: L_NOVO, tipo: "primeiro", canal: "instagram", para: "@clinica", texto: "Oi", estado: "agendado", liberar_em: "2026-11-24T16:00:00Z", criado_em: "2026-11-24T10:00:00Z" }],
    hub_piloto_revisoes: [{ id: "r1", org_id: ORG, lead_id: L_NOVO, tipo: "primeiro", aprovado: true, revisor: "codex", autor: "sonnet", motivos: [], criado_em: "2026-11-24T10:00:00Z" }],
    hub_piloto_eventos: [{ id: "e1", org_id: ORG, tipo: "enviado", lead_id: L_NOVO, dados: { para: "5562998765432" }, criado_em: "2026-11-24T09:01:00Z" }],
    hub_pacotes: [{ id: "p1", org_id: ORG, lead_id: L_NOVO, status: "pronto", token: SEGREDO, criado_em: "2026-11-24T08:00:00Z" }],
    hub_piloto_leads: [{ org_id: ORG, lead_id: L_NOVO, etapa: "primeiro", situacao: "fila_do_dono", motivo: "revisora recusou 2x", atualizado_em: "2026-11-24T11:00:00Z" },
      { org_id: ORG, lead_id: L_BACKLOG, etapa: "primeiro", situacao: "fila_do_dono", motivo: "x", atualizado_em: "2026-11-24T11:00:00Z" }],
    conversas: [{ id: "cv1", org_id: ORG, contato_id: L_NOVO, canal: "whatsapp", estado: "aberta", ultima_msg_em: "2026-11-24T12:00:00Z" }],
    mensagens: [{ id: "m1", org_id: ORG, conversa_id: "cv1", direcao: "entrada", texto: "me liga no 62 99876-5432, quanto custa? R$ 2.000?", criado_em: "2026-11-24T12:00:00Z" }],
    crm_campanhas: [{ id: "c1", org_id: ORG, status: "pausada", tipo: "abordagem", total: 330, enviados: 0, falharam: 0, pulados: 0, criado_em: "2026-11-20T10:00:00Z" }],
    canais_fila: [{ id: "f1", org_id: ORG, instancia_id: "i1", para: "5562998765432", texto: "Oi", estado: "pendente", origem: "piloto", lead_id: L_NOVO, criado_em: "2026-11-24T14:00:00Z" }],
    crm_propostas: [{ id: "pr1", org_id: ORG, lead_id: L_NOVO, versao: 1, status: "rascunho", doc: { titulo: "Site", investimento: { itens: [{ nome: "Site", valor: 1500 }] } }, created_at: "2026-11-24T10:00:00Z" }],
    crm_relatorios: [{ id: "rel1", org_id: ORG, lead_id: L_NOVO, status: "pronto", created_at: "2026-11-24T10:00:00Z" }],
    canais_instancias: [{ id: "i1", org_id: ORG, nome: "Ponte Mac", provedor: "ponte", estado: "conectada", numero: "5562900000000", config: { chave: SEGREDO }, segredo: SEGREDO, segredo_webhook: SEGREDO, limite_diario: 200, enviados_hoje: 3, visto_em: "2026-11-24T14:59:00Z" }],
    crm_tasks: [{ id: "t1", org_id: ORG, lead_id: L_NOVO, titulo: "Ligar", prioridade: "normal", vence_em: "2026-11-23", feito: false, created_at: "2026-11-22T10:00:00Z" }],
    hub_notificacoes: [{ id: "n1", org_id: ORG, user_id: "u1", tipo: "resposta", titulo: "Lead respondeu", corpo: "escreva para dono@clinica.invalid", lead_id: L_NOVO, criada_em: "2026-11-24T12:00:00Z", lida_em: null },
      { id: "n2", org_id: ORG, user_id: "u2", tipo: "tarefa", titulo: "Aviso de outra pessoa", corpo: "", lead_id: null, criada_em: "2026-11-24T12:30:00Z", lida_em: null }],
    org_membros: [{ org_id: ORG, user_id: "u1", papel: "dono", estado: "ativo" }, { org_id: ORG, user_id: "u2", papel: "atendente", estado: "ativo" }],
    hub_aurora_acoes: [],
  };
}

function montar({ pergunta, papel = "aurora", fio = "aurora:u1" } = {}) {
  const d = dados(pergunta);
  d.hub_fila_agente[0].fio = fio;
  const banco = criarBancoFixture(d);
  const chamadas = [];
  const fetchFalso = async (url, init) => { chamadas.push({ url, body: JSON.parse(init.body) }); return { ok: true, status: 200 }; };
  const ctx = { pedidoId: "pedido-1", orgId: ORG, hubUrl: "https://hub.invalid", agenteToken: "t", papel, agora: () => new Date(AGORA) };
  const por = Object.fromEntries(criarFerramentas({ banco, ctx, fetch: fetchFalso, provas: [] }).map((f) => [f.nome, f]));
  return { banco, por, chamadas };
}

const LEITURAS = ["piloto_ler", "conversas_recentes_ler", "campanhas_ler", "propostas_ler", "ponte_ler", "tarefas_ler", "notificacoes_ler", "metricas_ler", "lead_contato_ler"];
const ACOES = ["piloto_pausar_propor", "piloto_retomar_propor", "contato_reagendar_propor", "lead_standby_propor", "fila_dono_decidir_propor"];

test("as ferramentas novas existem no servidor", () => {
  for (const n of [...LEITURAS, ...ACOES]) assert.ok(NOMES_FERRAMENTAS.includes(n), n);
});

// ---------- leitura: cada uma cita a fonte e a hora ----------

const temFonte = (r, tabela) => {
  assert.equal(r.fonte.medido_em, AGORA, "hora da medição");
  assert.ok(r.fonte.tabelas.includes(tabela), `fonte cita ${tabela}`);
};

test("piloto_ler: config, contatos, revisões, eventos, pacotes e fila do dono, com fonte e hora", async () => {
  const r = await montar().por.piloto_ler.executar({});
  temFonte(r, "hub_piloto_contatos");
  assert.equal(r.situacao.ligado, true);
  assert.equal(r.contatos.length, 4, "3 de WhatsApp e 1 de Instagram");
  assert.equal(r.contatos[0].lead_nome.startsWith("Lead"), true);
  assert.equal(r.revisoes.length, 1);
  assert.equal(r.eventos.length, 1);
  assert.equal(r.pacotes.length, 1);
  assert.equal(r.fila_do_dono.length, 2);
  assert.ok(!JSON.stringify(r).includes(SEGREDO), "token do pacote não sai");
  assert.ok(!JSON.stringify(r).includes("99876"), "telefone não sai");
});

test("conversas_recentes_ler: conversas da org com o nome do lead", async () => {
  const r = await montar().por.conversas_recentes_ler.executar({});
  temFonte(r, "conversas");
  assert.equal(r.conversas.length, 1);
  assert.equal(r.conversas[0].lead_nome, "Lead 1");
});

test("campanhas_ler: campanhas e a fila de canais por estado, sem destino", async () => {
  const r = await montar().por.campanhas_ler.executar({});
  temFonte(r, "canais_fila");
  assert.equal(r.campanhas[0].total, 330);
  assert.deepEqual(r.fila.por_estado, { pendente: 1 });
  assert.ok(!JSON.stringify(r).includes("5562998765432"));
});

test("propostas_ler: lista propostas e relatórios sem o investimento", async () => {
  const r = await montar().por.propostas_ler.executar({});
  temFonte(r, "crm_propostas");
  assert.equal(r.propostas[0].titulo, "Site");
  assert.equal(r.relatorios.length, 1);
  assert.ok(!JSON.stringify(r).includes("1500"), "valor da proposta não sai");
});

test("ponte_ler: estado da ponte e da instância, sem segredo, config nem número", async () => {
  const r = await montar().por.ponte_ler.executar({});
  temFonte(r, "canais_instancias");
  assert.equal(r.instancias[0].estado, "conectada");
  assert.equal(r.piloto.ponte_vista_em, "2026-11-24T14:59:00Z");
  const s = JSON.stringify(r);
  assert.ok(!s.includes(SEGREDO) && !s.includes("5562900000000"));
});

test("tarefas_ler: tarefas abertas com a vencida marcada", async () => {
  const r = await montar().por.tarefas_ler.executar({});
  temFonte(r, "crm_tasks");
  assert.equal(r.tarefas[0].vencida, true);
});

test("notificacoes_ler: notificações com o corpo mascarado", async () => {
  const r = await montar().por.notificacoes_ler.executar({});
  temFonte(r, "hub_notificacoes");
  assert.equal(r.notificacoes[0].titulo, "Lead respondeu");
  assert.ok(!JSON.stringify(r).includes("dono@clinica.invalid"));
});

test("metricas_ler: números do dia e da semana medidos agora", async () => {
  const r = await montar().por.metricas_ler.executar({});
  temFonte(r, "hub_piloto_contatos");
  assert.equal(r.leads.total, 4);
  assert.equal(r.piloto.agendados, 3, "WhatsApp e os outros canais");
  assert.equal(r.piloto.enviados_hoje, 1);
  assert.equal(r.tarefas.vencidas, 1);
  assert.equal(r.notificacoes.nao_lidas, 1);
});

test("leitura vazia diz onde procurou, nunca chuta", async () => {
  const { banco, por } = montar();
  banco.dump().crm_tasks.length = 0;
  const r = await por.tarefas_ler.executar({});
  assert.equal(r.nada_encontrado, true);
  assert.deepEqual(r.procurado_em, ["crm_tasks"]);
});

test("leitura só da org do pedido: lead de outra org não aparece", async () => {
  const r = await montar().por.lead_ler.executar({ lead_id: L_OUTRA_ORG });
  assert.equal(r.erro, "lead_nao_encontrado");
});

// ---------- travas ----------

test("trava telefone/e-mail: nenhuma leitura mostra contato de lead", async () => {
  const { por } = montar();
  const c = await por.conversa_ler.executar({ lead_id: L_NOVO });
  const s = JSON.stringify(c);
  assert.ok(!temTelefone(s), s);
  assert.ok(s.includes("[telefone omitido]"));
});

test("trava telefone/e-mail: lead_contato_ler só com pedido explícito do dono", async () => {
  const negado = await montar({ pergunta: "como está o lead 1?" }).por.lead_contato_ler.executar({ lead_id: L_NOVO });
  assert.equal(negado.erro, "contato_so_com_pedido_explicito");
  const { por } = montar({ pergunta: "me passa o telefone do Lead 1" });
  const ok = await por.lead_contato_ler.executar({ lead_id: L_NOVO });
  assert.equal(ok.telefone, "+55 62 99876-5432");
  // Liberado neste pedido, a resposta pode levar o número.
  assert.equal((await por.fila_responder.executar({ resposta: "O telefone é +55 62 99876-5432." })).ok, true);
});

test("trava telefone/e-mail: a resposta final recusa contato que o dono não pediu", async () => {
  const { por, chamadas } = montar();
  const r = await por.fila_responder.executar({ resposta: "Ligue para 62 99876-5432 ou dono@clinica.invalid" });
  assert.equal(r.ok, false);
  assert.equal(r.erro, "resposta_mostra_contato");
  assert.equal(chamadas.length, 0);
});

test("trava preço: a resposta final que cita preço é recusada e a leitura mascara valor", async () => {
  const { por, chamadas } = montar();
  const r = await por.fila_responder.executar({ resposta: "O site sai por R$ 1.500." });
  assert.equal(r.erro, "resposta_cita_preco");
  assert.equal(chamadas.length, 0);
  assert.ok(citaPreco("custa 2 mil reais"));
  const conversa = JSON.stringify(await por.conversa_ler.executar({ lead_id: L_NOVO }));
  assert.ok(!conversa.includes("2.000") && conversa.includes("[valor omitido]"));
  assert.ok(!JSON.stringify(await por.piloto_ler.executar({})).includes("1.500"), "receitas com preço não saem");
});

test("trava segredo: sanear tira chave secreta em qualquer nível", () => {
  const s = sanear({ a: { token: "x", segredo: "y", config: { k: 1 }, ok: 1 }, lista: [{ senha: "z", nome: "n" }] });
  assert.deepEqual(s, { a: { ok: 1 }, lista: [{ nome: "n" }] });
});

test("trava backlog-330, antigos e opt-out: reagendar e aprovar recusam", async () => {
  assert.equal(bloqueioDoLead({ tags: ["backlog-330"] }), "backlog-330");
  assert.equal(bloqueioDoLead({ tags: [], whatsapp_optout: true }), "opt-out");
  assert.equal(bloqueioDoLead({ tags: [], created_at: "2026-10-01T00:00:00Z" }), "lead_antigo");
  const { por, banco } = montar();
  const r1 = await por.contato_reagendar_propor.executar({ contato_id: C_BACKLOG, liberar_em: "2026-11-25T12:00:00Z" });
  assert.equal(r1.erro, "lead_bloqueado:backlog-330");
  const r2 = await por.fila_dono_decidir_propor.executar({ lead_id: L_BACKLOG, decisao: "aprovar" });
  assert.equal(r2.erro, "lead_bloqueado:backlog-330");
  for (const id of [L_OPTOUT, L_ANTIGO]) {
    banco.dump().hub_piloto_leads.push({ org_id: ORG, lead_id: id, etapa: "primeiro", situacao: "fila_do_dono" });
    const r = await por.fila_dono_decidir_propor.executar({ lead_id: id, decisao: "aprovar" });
    assert.match(r.erro, /^lead_bloqueado:(opt-out|lead_antigo)$/);
  }
  // Recusar (tirar do piloto) não leva contato: passa mesmo em lead travado.
  assert.equal((await por.fila_dono_decidir_propor.executar({ lead_id: L_BACKLOG, decisao: "recusar" })).ok, true);
  assert.equal(banco.dump().hub_aurora_acoes.length, 1);
});

test("trava IG e LinkedIn: nunca saem sozinhos, a Aurora não reagenda nem libera", async () => {
  const r = await montar().por.contato_reagendar_propor.executar({ contato_id: C_INSTAGRAM, liberar_em: "2026-11-25T12:00:00Z" });
  assert.equal(r.erro, "canal_so_a_mao");
  for (const n of NOMES_FERRAMENTAS) assert.ok(!/envi|manual|instagram|linkedin/i.test(n), `ferramenta que poderia soltar DM: ${n}`);
});

// ---------- ações: só propõem; nada executa sem a confirmação ----------

test("ações: cada uma só grava a proposta, com o autor da ação, e não mexe no que diz respeito", async () => {
  const { por, banco } = montar();
  const antes = structuredClone({ c: banco.dump().hub_piloto_contatos, cfg: banco.dump().hub_piloto_config, l: banco.dump().crm_leads, pl: banco.dump().hub_piloto_leads });
  const rs = [
    await por.piloto_pausar_propor.executar({}),
    // Retomar só cabe com o piloto pausado: a pausa vem de fora (a tela), não da proposta acima.
    await (async () => { banco.dump().hub_piloto_config[0].pausado = true; antes.cfg[0].pausado = true; return por.piloto_retomar_propor.executar({}); })(),
    await por.contato_reagendar_propor.executar({ contato_id: C_AGENDADO, liberar_em: "2026-11-25T12:00:00Z" }),
    await por.lead_standby_propor.executar({ lead_id: L_NOVO }),
    await por.fila_dono_decidir_propor.executar({ lead_id: L_NOVO, decisao: "aprovar" }),
  ];
  for (const r of rs) assert.equal(r.ok, true, JSON.stringify(r));
  for (const r of rs) assert.equal(r.status, "proposta");
  const acoes = banco.dump().hub_aurora_acoes;
  assert.deepEqual(acoes.map((a) => a.tipo), ["pausar_piloto", "retomar_piloto", "reagendar", "standby", "fila_dono"]);
  for (const a of acoes) assert.equal(a.status, "proposta");
  assert.deepEqual({ c: banco.dump().hub_piloto_contatos, cfg: banco.dump().hub_piloto_config, l: banco.dump().crm_leads, pl: banco.dump().hub_piloto_leads }, antes, "nada mudou antes da confirmação");
});

test("reagendar: data no passado ou longe demais é recusada; só contato agendado", async () => {
  const { por } = montar();
  assert.equal((await por.contato_reagendar_propor.executar({ contato_id: C_AGENDADO, liberar_em: "2026-11-24T14:00:00Z" })).erro, "data_fora_da_janela");
  assert.equal((await por.contato_reagendar_propor.executar({ contato_id: C_AGENDADO, liberar_em: "2027-02-01T12:00:00Z" })).erro, "data_fora_da_janela");
  assert.equal((await por.contato_reagendar_propor.executar({ contato_id: "cccccccc-0000-4000-8000-000000000009", liberar_em: "2026-11-25T12:00:00Z" })).erro, "contato_nao_esta_agendado");
});

test("standby e fila do dono: recusam o que não cabe", async () => {
  const { por, banco } = montar();
  banco.dump().crm_leads[0].tags = ["standby"];
  assert.equal((await por.lead_standby_propor.executar({ lead_id: L_NOVO })).erro, "lead_ja_em_standby");
  assert.equal((await por.fila_dono_decidir_propor.executar({ lead_id: L_OPTOUT, decisao: "recusar" })).erro, "lead_fora_da_fila_do_dono");
});

test("papel sem aurora: a leitura não ganha fonte nem saneamento (os outros papéis seguem como estavam)", async () => {
  const r = await montar({ papel: "geral" }).por.lead_ler.executar({ lead_id: L_NOVO });
  assert.equal(r.fonte, undefined);
});

// ---------- achados da revisão Opus (24/11) ----------

test("trava telefone: formatos com parêntese, ponto, espaço e sem DDD são mascarados; data e uuid não", () => {
  for (const t of ["(21) 9 8765-4321", "21.98765.4321", "98765-4321", "+55 (62) 3212-4567", "5562998765432"]) assert.ok(temTelefone(t), t);
  for (const t of ["2026-11-24", "2026-11-24T15:00:00.000Z", L_NOVO, "330 leads", "enviados 12 de 200"]) assert.ok(!temTelefone(t), t);
  assert.equal(sanear("liga (21) 9 8765-4321 em 2026-11-24"), "liga [telefone omitido] em 2026-11-24");
});

test("trava preço: k, por mês, R $ separado e valor por extenso são preço", () => {
  for (const t of ["fica 5k", "1.500 por mês", "R $ 2000", "dois mil reais", "uns 800/mês"]) assert.ok(citaPreco(t), t);
  for (const t of ["3 contatos hoje", "330 leads no backlog", "piloto medido às 14:32"]) assert.ok(!citaPreco(t), t);
});

test("trava contato: 'reagenda o contato' não é pedido de telefone", () => {
  assert.equal(pedidoPedeContato("reagenda o contato do Lead 1 para amanhã"), false);
  assert.equal(pedidoPedeContato("qual o telefone do Lead 1?"), true);
});

test("trava contato: liberado vale só para o lead pedido; outro número na resposta é recusado", async () => {
  const { por } = montar({ pergunta: "me passa o telefone do Lead 1" });
  assert.equal((await por.lead_contato_ler.executar({ lead_id: L_BACKLOG })).erro, "contato_de_lead_nao_citado");
  assert.equal((await por.lead_contato_ler.executar({ lead_id: L_NOVO })).telefone, "+55 62 99876-5432");
  const r = await por.fila_responder.executar({ resposta: "O do Lead 1 é +55 62 99876-5432 e o outro é (21) 9 1111-2222." });
  assert.equal(r.erro, "resposta_mostra_contato");
});

test("papel de quem pergunta: contato só para o dono; notificações só as da própria pessoa", async () => {
  const atendente = montar({ pergunta: "me passa o telefone do Lead 1", fio: "aurora:u2" });
  assert.equal((await atendente.por.lead_contato_ler.executar({ lead_id: L_NOVO })).erro, "contato_so_para_o_dono");
  const n = await atendente.por.notificacoes_ler.executar({});
  assert.deepEqual(n.notificacoes.map((x) => x.id), ["n2"]);
  const dono = await montar().por.notificacoes_ler.executar({});
  assert.deepEqual(dono.notificacoes.map((x) => x.id), ["n1"]);
});

// ---------- achados da revisão Sonnet (24/11) ----------

test("máscara de telefone não estraga data/hora e pega travessão e NBSP", () => {
  for (const t of ["2026-11-24 10:30:00.123456+00:00", "24-11-2026", "2026.11.24", "24/11/2026", "12345678901234"]) assert.ok(!temTelefone(t), t);
  for (const t of ["62 99876–5432", "62\u00a099876\u00a05432"]) assert.ok(temTelefone(t), t);
  assert.equal(sanear("visto 2026-11-24 10:30:00.123456+00:00"), "visto 2026-11-24 10:30:00.123456+00:00");
});

test("preço: dólar, mil, por extenso, real e parcelado", () => {
  for (const t of ["US$ 500", "$500", "15 mil", "1,5 mil", "sete mil", "cinquenta reais", "1 real", "12x de 97"]) assert.ok(citaPreco(t), t);
  assert.ok(!sanear("custa sete mil reais").includes("sete mil"));
});

test("contato: nome do lead precisa estar inteiro na pergunta", () => {
  assert.equal(perguntaCitaLead("telefone da Joana", "Ana"), false);
  assert.equal(perguntaCitaLead("telefone da Ana, por favor", "Ana"), true);
});

test("contato: homônimo na org não libera (ambíguo)", async () => {
  const { banco, por } = montar({ pergunta: "me passa o telefone do Lead 1" });
  banco.dump().crm_leads.push({ ...banco.dump().crm_leads[0], id: "aaaaaaaa-0000-4000-8000-000000000099" });
  assert.equal((await por.lead_contato_ler.executar({ lead_id: L_NOVO })).erro, "contato_ambiguo");
});

test("contato liberado sem o 55 também passa; nota e progresso não levam contato nem preço", async () => {
  const { por } = montar({ pergunta: "me passa o telefone do Lead 1" });
  await por.lead_contato_ler.executar({ lead_id: L_NOVO });
  assert.equal((await por.fila_responder.executar({ resposta: "É (62) 99876-5432." })).ok, true);
  assert.equal((await por.lead_nota_adicionar.executar({ lead_id: L_NOVO, texto: "ligar 62 99876-5432" })).erro, "texto_mostra_contato");
  assert.equal((await por.fila_progresso.executar({ texto: "proposta de R$ 900" })).erro, "texto_cita_preco");
});
