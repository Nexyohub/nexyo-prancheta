import { describe, expect, it } from "vitest";
import { CODIGOS_DE_DESTRAVA, FRASE_DO_DESTRAVA, MOTIVOS_DA_REVISAO, motivoDaRevisao, type CodigoDestrava } from "./progresso";
import {
  CADEIA, FILTROS_VAZIOS, filtrar, filtrosDaUrl, fraseDaJanela, haQuanto, modeloAoVivo, montarLead, proximaRodada, quemMudou, resumoDoPiloto,
  type AoVivoBruto, type LeadBruto, type TopoBruto,
} from "./ao-vivo";

const AGORA = new Date("2026-11-24T15:00:00Z"); // terça, 12h em São Paulo
const min = (m: number) => new Date(AGORA.getTime() - m * 60_000).toISOString();

const lead = (o: Partial<LeadBruto> = {}): LeadBruto => ({
  lead_id: "00000000-0000-4000-8000-000000000001", nome: "Padaria Aurora", segmento: "padaria", cidade: "Recife", uf: "PE", stage_key: "novo",
  captado_em: min(300), tem_celular: true, tem_site: false, tem_rede: true, prospeccao_confiavel: true, whatsapp: null, triagem: null,
  etapa: null, situacao: null, motivo: null, piloto_em: null, falhas: 0,
  pacote_id: null, pacote_status: null, pacote_token: null, pacote_em: null, relatorio_id: null, proposta_id: null, pecas: null,
  relatorio_token: null, relatorio_publicado: null, relatorio_em: null, proposta_status: null, revisao_aprovada: null, revisao_em: null,
  contato_canal: null, contato_tipo: null, contato_estado: null, contato_motivo: null, contato_criado_em: null, contato_enviado_em: null,
  agendado_para: null, primeiro_envio_em: null, optout: false, triagem_em: null, verificacao_em: null, verificacao_pedido_em: null, pacote_criado_em: null, relatorio_criado_em: null, proposta_criada_em: null, primeiro_contato_em: null, resposta_em: null, pecas_em: null, respondeu: false, conversa_id: null,
  prancheta: null, prancheta_em: null, site_erro: null, revisao_motivo: null, canais: [], ...o,
});
const topo = (o: Partial<TopoBruto> = {}): TopoBruto => ({
  agora: AGORA.toISOString(), ligado: true, pausado: false, pausa_motivo: null, teto_hoje: 5, vagas_hoje: 2, enviados_hoje: 3,
  proximo_envio_em: null, ciclo_em: min(4), ponte_vista_em: min(1), janela_aberta: true, envio_ligado: true, ...o,
});
const estados = (l: ReturnType<typeof montarLead>) => l.passos.map((p) => `${p.chave}:${p.estado}`).join(" ");

describe("etapa de cada lead", () => {
  it("lead recém-captado, sem nada: captado, na fila", () => {
    const l = montarLead(lead(), AGORA);
    expect(l.etapa).toBe("captado");
    expect(l.situacao).toBe("aguardando");
    expect(l.passos).toHaveLength(CADEIA.length);
    expect(l.passos[0]).toMatchObject({ chave: "captado", estado: "atual" });
    expect(l.passos.slice(1).every((p) => p.estado === "pendente")).toBe(true);
  });

  it("conferência do WhatsApp em andamento = análise andando; número sem WhatsApp = análise parada com o porquê", () => {
    expect(montarLead(lead({ whatsapp: "conferindo", captado_em: min(5) }), AGORA)).toMatchObject({ etapa: "analise", situacao: "andando", motivo: "Conferindo o WhatsApp pela ponte." });
    const sem = montarLead(lead({ whatsapp: "sem" }), AGORA);
    expect(sem).toMatchObject({ etapa: "analise", situacao: "parado", parado: true, motivo: "O número não tem WhatsApp." });
  });

  it("a linha do piloto manda: relatório andando, com o que veio antes marcado como feito", () => {
    const l = montarLead(lead({ etapa: "relatorio", situacao: "andando", motivo: "qualificado; relatório na fila", piloto_em: min(12), triagem: "qualificado" }), AGORA);
    expect(l).toMatchObject({ etapa: "relatorio", situacao: "andando", haQuanto: "há 12 min", motivo: "qualificado; relatório na fila" });
    expect(estados(l)).toBe("captado:feito analise:feito relatorio:atual site:pendente proposta:pendente revisao:pendente agendado:pendente enviado:pendente resposta:pendente");
  });

  it("site novo fora de elegibilidade é pulado, não pendente", () => {
    const l = montarLead(lead({ etapa: "revisao", situacao: "andando", piloto_em: min(5), pecas: { relatorio: "pronto", proposta: "pronto", demo: "pronto", site: "aguardando", site_motivo: "já tem site bom" } }), AGORA);
    const site = l.passos.find((p) => p.chave === "site")!;
    expect(site).toMatchObject({ estado: "pulado", nota: "já tem site bom" });
    expect(l.passos.find((p) => p.chave === "relatorio")!.estado).toBe("feito");
    expect(l.etapa).toBe("revisao");
  });

  it("lead que o ciclo deixou fora da regra do piloto não é 'parado': é 'fora do piloto' e não entra no filtro dos parados", () => {
    for (const motivo of ["sem necessidade observada de gravidade 2 ou mais", "fora do piloto automático: falta celular"]) {
      const l = montarLead(lead({ etapa: "analise", situacao: "parado", motivo, piloto_em: min(400) }), AGORA);
      expect(l).toMatchObject({ etapa: "analise", situacao: "fora", situacaoRotulo: "Fora do piloto", tom: "neutro", parado: false, emperrado: false, motivo });
    }
    // já a triagem que falhou espera a próxima rodada: continua parado
    expect(montarLead(lead({ etapa: "analise", situacao: "parado", motivo: "triagem: erro", piloto_em: min(4) }), AGORA)).toMatchObject({ situacao: "parado", parado: true });
  });

  it("lead na fila do dono aparece parado, em destaque, com o motivo", () => {
    const l = montarLead(lead({ etapa: "revisao", situacao: "fila_do_dono", motivo: "revisão reprovou 3 vezes", piloto_em: min(30) }), AGORA);
    expect(l).toMatchObject({ situacao: "fila_do_dono", situacaoRotulo: "Na sua fila", tom: "erro", parado: true, motivo: "revisão reprovou 3 vezes" });
  });

  it("falha do piloto: tom de erro e conta como parado", () => {
    const l = montarLead(lead({ etapa: "relatorio", situacao: "falhou", motivo: "pacote: timeout", piloto_em: min(3), falhas: 1 }), AGORA);
    expect(l).toMatchObject({ situacao: "falhou", tom: "erro", parado: true });
  });

  it("mensagem escrita e contato agendado: etapa agendada, andando", () => {
    const l = montarLead(lead({ etapa: "mensagem", situacao: "andando", piloto_em: min(8), contato_estado: "agendado", contato_canal: "whatsapp", contato_criado_em: min(8), revisao_aprovada: true }), AGORA);
    expect(l.etapa).toBe("agendado");
    expect(estados(l)).toContain("revisao:feito agendado:atual enviado:pendente");
  });

  it("DM de Instagram pronta para o dono enviar à mão fica na fila dele", () => {
    const l = montarLead(lead({ etapa: "mensagem", situacao: "andando", contato_estado: "aguardando_manual", contato_canal: "instagram", contato_criado_em: min(20) }), AGORA);
    expect(l).toMatchObject({ etapa: "agendado", situacao: "fila_do_dono", canal: "Instagram", parado: true });
    expect(l.motivo).toContain("Instagram");
  });

  it("contato falhou: agendado com falha e o motivo em português", () => {
    const l = montarLead(lead({ contato_estado: "falhou", contato_motivo: "sem_whatsapp", contato_criado_em: min(10), contato_canal: "whatsapp" }), AGORA);
    expect(l).toMatchObject({ etapa: "agendado", situacao: "falhou", motivo: "O número não tem WhatsApp." });
  });

  it("enviado espera a resposta e não é tratado como emperrado, mesmo depois de dias", () => {
    const l = montarLead(lead({ etapa: "atendimento", situacao: "andando", contato_estado: "enviado", contato_canal: "whatsapp", contato_enviado_em: min(60 * 50) }), AGORA);
    expect(l).toMatchObject({ etapa: "enviado", situacao: "andando", emperrado: false, parado: false, haQuanto: "há 2 dias" });
  });

  it("respondeu: resposta, concluído, passo final feito", () => {
    const l = montarLead(lead({ etapa: "atendimento", situacao: "andando", contato_estado: "enviado", contato_enviado_em: min(90), respondeu: true, conversa_id: "00000000-0000-4000-8000-0000000000c1" }), AGORA);
    expect(l).toMatchObject({ etapa: "resposta", situacao: "concluido", situacaoRotulo: "Respondeu", tom: "ok" });
    expect(l.passos.at(-1)).toMatchObject({ chave: "resposta", estado: "feito" });
    expect(l.links.conversa).toBe("/crm/conversas/00000000-0000-4000-8000-0000000000c1");
  });

  it("andando há mais de 90 min na mesma etapa vira 'sem andar' e entra no filtro de parados", () => {
    const l = montarLead(lead({ etapa: "proposta", situacao: "andando", piloto_em: min(200) }), AGORA);
    expect(l).toMatchObject({ emperrado: true, parado: true, situacaoRotulo: "Sem andar", tom: "aviso" });
    expect(l.motivo).toContain("há 3 h");
  });

  it("sem linha do piloto mas com pacote e revisão aprovada: ainda não há contato, então não é 'Agendado'", () => {
    const l = montarLead(lead({ pacote_id: "p1", pacote_em: min(40), revisao_aprovada: true, revisao_em: min(35), pecas: { relatorio: "pronto", proposta: "pronto", demo: "pronto", site: "pronto", site_motivo: null } }), AGORA);
    expect(l).toMatchObject({ etapa: "revisao", situacao: "andando", motivo: "Revisão aprovada; falta agendar a mensagem." });
  });
});

describe("links e privacidade", () => {
  it("monta os links só do que existe; relatório publicado usa /r", () => {
    const l = montarLead(lead({
      relatorio_id: "r1", relatorio_publicado: true, relatorio_token: "tok/relatorio", proposta_id: "pr-1", pacote_token: "pacote-token", pacote_status: "pronto",
      pecas: { relatorio: "pronto", proposta: "pronto", demo: "pronto", site: "pronto", site_motivo: null }, etapa: "revisao", situacao: "andando", piloto_em: min(2),
    }), AGORA);
    expect(l.links).toEqual({ lead: "/crm/leads/00000000-0000-4000-8000-000000000001", relatorio: "/r/tok%2Frelatorio", site: "/p/pacote-token/site", proposta: "/crm/propostas/pr-1", conversa: null });
  });
  it("relatório ainda rascunho aponta para a tela interna; sem relatório, sem link", () => {
    expect(montarLead(lead({ relatorio_id: "r1", relatorio_publicado: false, relatorio_token: "x" }), AGORA).links.relatorio).toBe("/crm/leads/00000000-0000-4000-8000-000000000001/relatorio");
    expect(montarLead(lead(), AGORA).links).toMatchObject({ relatorio: null, site: null, proposta: null, conversa: null });
  });
  it("o modelo não carrega telefone nem e-mail (a entrada também não tem)", () => {
    const m = modeloAoVivo({ topo: topo(), leads: [lead({ etapa: "relatorio", situacao: "andando", piloto_em: min(1) })] }, AGORA);
    const semIds = JSON.stringify(m).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "ID");
    expect(semIds).not.toMatch(/telefone|\bemail\b|@|\+55|\(\d{2}\)|\b9?\d{4}-\d{4}\b/i);
  });
});

describe("topo e contadores", () => {
  const bruto: AoVivoBruto = {
    topo: topo(),
    leads: [
      lead({ lead_id: "a1", captado_em: min(10) }),
      lead({ lead_id: "a2", captado_em: min(20) }),
      lead({ lead_id: "a3", whatsapp: "conferindo" }),
      lead({ lead_id: "a4", etapa: "revisao", situacao: "fila_do_dono", piloto_em: min(30), captado_em: "2026-11-23T10:00:00Z" }),
      lead({ lead_id: "a5", etapa: "atendimento", situacao: "andando", contato_estado: "enviado", contato_enviado_em: min(30) }),
    ],
  };
  it("conta por etapa atual, na ordem da cadeia", () => {
    const m = modeloAoVivo(bruto, AGORA);
    expect(m.contadores.map((c) => `${c.chave}:${c.n}`)).toEqual(["captado:2", "analise:1", "relatorio:0", "site:0", "proposta:0", "revisao:1", "agendado:0", "enviado:1", "resposta:0"]);
    expect(m.naFilaDoDono).toBe(1);
    expect(m.topo.total).toBe(5);
    expect(m.topo.novosHoje).toBe(4);
  });
  it("teto do dia: enviados, na fila e vagas, e a barra é o teto menos as vagas", () => {
    const t = modeloAoVivo(bruto, AGORA).topo;
    expect(t).toMatchObject({ enviadosHoje: 3, naFila: 0, ocupadoHoje: 3, tetoHoje: 5, vagasHoje: 2, tetoFrase: "3 enviados · 0 na fila · 2 vagas", usoDoTeto: 0.6 });
  });
  it("teto 10, 3 enviados e 7 agendados: '3 enviados · 7 na fila · 0 vagas' e a barra cheia (antes dizia 30% ao lado de 'teto cheio')", () => {
    const t = modeloAoVivo({ topo: topo({ teto_hoje: 10, enviados_hoje: 3, vagas_hoje: 0 }), leads: [] }, AGORA).topo;
    expect(t).toMatchObject({ enviadosHoje: 3, naFila: 7, ocupadoHoje: 10, vagasHoje: 0, usoDoTeto: 1, tetoFrase: "3 enviados · 7 na fila · 0 vagas" });
  });
  it("singular: 1 enviado, 1 vaga; vagas maiores que o teto (dado torto) não passam de 100% nem dão fila negativa", () => {
    expect(modeloAoVivo({ topo: topo({ teto_hoje: 5, enviados_hoje: 1, vagas_hoje: 1 }), leads: [] }, AGORA).topo.tetoFrase).toBe("1 enviado · 3 na fila · 1 vaga");
    const t = modeloAoVivo({ topo: topo({ teto_hoje: 5, enviados_hoje: 0, vagas_hoje: 9 }), leads: [] }, AGORA).topo;
    expect(t).toMatchObject({ naFila: 0, ocupadoHoje: 0, usoDoTeto: 0 });
  });
  it("enviado a mais que o teto-vagas (já saiu e a vaga voltou): a barra nunca fica abaixo do que já saiu", () => {
    const t = modeloAoVivo({ topo: topo({ teto_hoje: 5, enviados_hoje: 4, vagas_hoje: 3 }), leads: [] }, AGORA).topo;
    expect(t).toMatchObject({ ocupadoHoje: 4, naFila: 0, usoDoTeto: 0.8 });
  });
  it("teto do e-mail (20270112): 'e-mail: X de Y hoje (plano Z/dia, aquecimento dia N)'; sem o dado, nada", () => {
    const email_teto = { teto: 100, vagas: 97, usados: 2, na_fila: 1, plano_dia: 100, plano_mes: 3000, uso_externo_dia: 0, sobra_mes: 3000, dia: 1, aquecimento: 150, por_hora: null };
    expect(modeloAoVivo({ topo: topo({ email_teto }), leads: [] }, AGORA).topo.emailFrase).toBe("e-mail: 3 de 100 hoje (plano 100/dia, aquecimento dia 1)");
    expect(modeloAoVivo({ topo: topo({ email_teto: { ...email_teto, teto: "250", usados: "0", na_fila: "0", plano_dia: "50000", dia: "2" } }), leads: [] }, AGORA).topo.emailFrase)
      .toBe("e-mail: 0 de 250 hoje (plano 50.000/dia, aquecimento dia 2)");
    expect(modeloAoVivo({ topo: topo(), leads: [] }, AGORA).topo.emailFrase).toBeNull();
  });
  it("aceita número em texto (numeric do PostgREST) e teto zero sem dividir por zero", () => {
    const t = modeloAoVivo({ topo: topo({ teto_hoje: "0", enviados_hoje: "0", vagas_hoje: "0" }), leads: [] }, AGORA).topo;
    expect(t).toMatchObject({ tetoHoje: 0, usoDoTeto: 0 });
    expect(t.tetoFrase).toContain("Sem teto");
  });
  it("estado do piloto: ligado, pausado (com o motivo) e desligado", () => {
    expect(modeloAoVivo({ topo: topo(), leads: [] }, AGORA).topo.estado).toBe("ligado");
    const p = modeloAoVivo({ topo: topo({ pausado: true, pausa_motivo: "optout_alto" }), leads: [] }, AGORA).topo;
    expect(p).toMatchObject({ estado: "pausado", estadoRotulo: "Piloto pausado" });
    expect(p.pausaFrase).toBeTruthy();
    expect(modeloAoVivo({ topo: topo({ ligado: false }), leads: [] }, AGORA).topo).toMatchObject({ estado: "desligado", proximaRodada: { frase: "Piloto desligado" } });
  });
  it("lista as buscas (nicho e cidade) sem repetir", () => {
    const m = modeloAoVivo({ topo: topo(), leads: [lead({ lead_id: "b1" }), lead({ lead_id: "b2" }), lead({ lead_id: "b3", segmento: "barbearia", cidade: "Olinda" })] }, AGORA);
    expect(m.buscas).toEqual(["barbearia · Olinda/PE", "padaria · Recife/PE"]);
  });
});

describe("próxima rodada e janela da ponte", () => {
  it("o ciclo roda de 10 em 10 min: mostra quanto falta, e avisa quando atrasou de verdade", () => {
    expect(proximaRodada(min(4), AGORA)).toEqual({ frase: "em 6 min (última há 4 min)", atrasada: false });
    expect(proximaRodada(min(12), AGORA)).toEqual({ frase: "a qualquer momento", atrasada: false });
    expect(proximaRodada(min(40), AGORA)).toMatchObject({ atrasada: true });
    expect(proximaRodada(null, AGORA).frase).toBe("Ainda não rodou");
  });
  it("janela todo dia 9h–19h: aberta, antes das 9h, à noite, fim de semana", () => {
    expect(fraseDaJanela(true, AGORA)).toMatchObject({ aberta: true });
    expect(fraseDaJanela(false, new Date("2026-11-24T10:30:00Z")).frase).toContain("Abre hoje às 9h"); // terça 7h30
    expect(fraseDaJanela(false, new Date("2026-11-24T23:00:00Z")).frase).toContain("Abre amanhã às 9h"); // terça 20h
    expect(fraseDaJanela(false, new Date("2026-11-27T23:00:00Z")).frase).toContain("Abre amanhã às 9h"); // sexta 20h → sábado
    expect(fraseDaJanela(false, new Date("2026-11-28T10:00:00Z")).frase).toContain("Abre hoje às 9h"); // sábado 7h
    expect(fraseDaJanela(false, new Date("2026-11-28T23:00:00Z")).frase).toContain("Abre amanhã às 9h"); // sábado 20h → domingo
    expect(fraseDaJanela(false, new Date("2026-11-28T23:00:00Z")).frase).toContain("todo dia, 9h às 19h");
  });
  it("haQuanto cobre agora, minutos, horas, dias e sem registro", () => {
    expect(haQuanto(min(0), AGORA)).toBe("agora");
    expect(haQuanto(min(59), AGORA)).toBe("há 59 min");
    expect(haQuanto(min(61), AGORA)).toBe("há 1 h");
    expect(haQuanto(min(60 * 24), AGORA)).toBe("há 1 dia");
    expect(haQuanto(null, AGORA)).toBe("sem registro");
  });
});

describe("filtros e mudança de etapa", () => {
  const leads = [
    montarLead(lead({ lead_id: "f1" }), AGORA),
    montarLead(lead({ lead_id: "f2", etapa: "relatorio", situacao: "falhou", piloto_em: min(3), segmento: "barbearia", cidade: "Olinda" }), AGORA),
    montarLead(lead({ lead_id: "f3", etapa: "relatorio", situacao: "andando", piloto_em: min(3) }), AGORA),
  ];
  it("filtra por etapa, situação, busca e só os parados, e combina", () => {
    expect(filtrar(leads, FILTROS_VAZIOS)).toHaveLength(3);
    expect(filtrar(leads, { ...FILTROS_VAZIOS, etapa: "relatorio" }).map((l) => l.id)).toEqual(["f2", "f3"]);
    expect(filtrar(leads, { ...FILTROS_VAZIOS, situacao: "falhou" }).map((l) => l.id)).toEqual(["f2"]);
    expect(filtrar(leads, { ...FILTROS_VAZIOS, busca: "barbearia · Olinda/PE" }).map((l) => l.id)).toEqual(["f2"]);
    expect(filtrar(leads, { ...FILTROS_VAZIOS, soParados: true }).map((l) => l.id)).toEqual(["f2"]);
    expect(filtrar(leads, { ...FILTROS_VAZIOS, etapa: "relatorio", soParados: true })).toHaveLength(1);
  });
  it("quemMudou: só quem já estava na tela e trocou de etapa", () => {
    const antes = new Map([["f1", "captado" as const], ["f2", "analise" as const]]);
    expect([...quemMudou(antes, leads)]).toEqual(["f2"]);
  });
});

// ---------- revisão Opus (24/11): P2 e P3 ----------
const PECAS = (o: Partial<NonNullable<LeadBruto["pecas"]>> = {}) => ({ relatorio: "pronto", proposta: "pronto", demo: "pronto", site: "pronto", site_motivo: null, ...o });

describe("quem respondeu não regride (P2)", () => {
  it("respondeu ao primeiro; o seguimento foi cancelado: continua em 'Resposta', não volta para 'Agendado'", () => {
    const l = montarLead(lead({
      etapa: "atendimento", situacao: "andando", respondeu: true, primeiro_envio_em: min(120),
      contato_tipo: "seguimento", contato_estado: "cancelado", contato_motivo: "humano_respondeu", contato_criado_em: min(10), contato_enviado_em: null,
    }), AGORA);
    expect(l).toMatchObject({ etapa: "resposta", situacao: "concluido" });
  });
  it("o primeiro saiu e o seguimento está agendado: segue em 'Enviado', esperando, com o seguimento dito", () => {
    const l = montarLead(lead({
      etapa: "atendimento", situacao: "andando", primeiro_envio_em: min(60 * 30), contato_tipo: "seguimento", contato_estado: "agendado", contato_canal: "whatsapp", contato_criado_em: min(20),
    }), AGORA);
    expect(l).toMatchObject({ etapa: "enviado", situacao: "andando", emperrado: false });
    expect(l.motivo).toMatch(/seguimento/i);
  });
  it("o primeiro saiu e o seguimento falhou: continua 'Enviado' (o lead já foi abordado), com o aviso da falha do seguimento", () => {
    const l = montarLead(lead({ primeiro_envio_em: min(500), contato_tipo: "seguimento", contato_estado: "falhou", contato_motivo: "sem_whatsapp", contato_criado_em: min(5) }), AGORA);
    expect(l.etapa).toBe("enviado");
    expect(l.motivo).toMatch(/seguimento/i);
  });
});

describe("mapeamento das etapas (P3 4 a 8)", () => {
  it("4. pacote sem linha do piloto: relatório ainda gerando fica em 'Relatório'; pronto com site gerando é 'Site novo'", () => {
    expect(montarLead(lead({ pacote_id: "p", pacote_em: min(5), pecas: PECAS({ relatorio: "gerando", site: "pendente", proposta: "pendente" }) }), AGORA)).toMatchObject({ etapa: "relatorio", situacao: "andando" });
    expect(montarLead(lead({ pacote_id: "p", pacote_em: min(5), pecas: PECAS({ site: "gerando", proposta: "pendente" }) }), AGORA)).toMatchObject({ etapa: "site", situacao: "andando" });
  });
  it("4. relatório que falhou, site que falhou e proposta que falhou aparecem na etapa certa, como 'Falhou'", () => {
    expect(montarLead(lead({ pacote_id: "p", pacote_em: min(5), pecas: PECAS({ relatorio: "falhou" }) }), AGORA)).toMatchObject({ etapa: "relatorio", situacao: "falhou", parado: true });
    expect(montarLead(lead({ pacote_id: "p", pacote_em: min(5), pecas: PECAS({ site: "falhou", proposta: "pendente" }) }), AGORA)).toMatchObject({ etapa: "site", situacao: "falhou", parado: true });
    expect(montarLead(lead({ pacote_id: "p", pacote_em: min(5), pecas: PECAS({ demo: "falhou", site: "pendente", proposta: "pendente" }) }), AGORA)).toMatchObject({ etapa: "site", situacao: "falhou" });
    expect(montarLead(lead({ pacote_id: "p", pacote_em: min(5), pecas: PECAS({ proposta: "falhou" }) }), AGORA)).toMatchObject({ etapa: "proposta", situacao: "falhou" });
  });
  it("4. relatório pronto, site dispensado e proposta em geração: 'Proposta'", () => {
    expect(montarLead(lead({ pacote_id: "p", pacote_em: min(5), pecas: PECAS({ site: "aguardando", proposta: "gerando" }) }), AGORA)).toMatchObject({ etapa: "proposta", situacao: "andando" });
  });
  it("5. a linha do piloto manda 'site' mas o site foi dispensado: o passo atual vai para a proposta, e a cadeia nunca fica sem passo atual", () => {
    const l = montarLead(lead({ etapa: "site", situacao: "andando", piloto_em: min(3), pecas: PECAS({ site: "aguardando", site_motivo: "já tem site bom", proposta: "gerando" }) }), AGORA);
    expect(l.etapa).toBe("proposta");
    expect(l.passos.filter((p) => p.estado === "atual")).toHaveLength(1);
    expect(l.passos.find((p) => p.chave === "site")).toMatchObject({ estado: "pulado" });
  });
  it("toda cadeia tem exatamente um passo atual, salvo a que terminou em resposta", () => {
    for (const o of [{}, { etapa: "revisao", situacao: "andando" }, { contato_estado: "enviado", primeiro_envio_em: min(9) }, { whatsapp: "sem" as const }, { pacote_id: "p", pecas: PECAS({ site: "aguardando" }) }]) {
      expect(montarLead(lead(o as Partial<LeadBruto>), AGORA).passos.filter((p) => p.estado === "atual")).toHaveLength(1);
    }
  });
  it("6. pediu para parar depois do envio: 'Descartado', sem 'Enviado · Andando'", () => {
    const l = montarLead(lead({ etapa: "atendimento", situacao: "andando", contato_estado: "enviado", primeiro_envio_em: min(90), contato_enviado_em: min(90), optout: true }), AGORA);
    expect(l).toMatchObject({ situacao: "descartado", parado: false, motivo: "O lead pediu para não ser contatado." });
    expect(l.etapa).toBe("enviado");
  });
  it("6. o dono descartou o lead depois do envio: 'Descartado'", () => {
    const l = montarLead(lead({ etapa: "atendimento", situacao: "descartado", motivo: "descartado pelo dono", contato_estado: "enviado", primeiro_envio_em: min(90), contato_enviado_em: min(90) }), AGORA);
    expect(l).toMatchObject({ situacao: "descartado", parado: false });
  });
  it("6. quem respondeu e depois pediu para parar também fica 'Descartado'", () => {
    expect(montarLead(lead({ respondeu: true, primeiro_envio_em: min(90), optout: true }), AGORA).situacao).toBe("descartado");
  });
  it("7. etapa 'mensagem' sem contato ainda: o texto está sendo escrito ou revisado, não 'Agendado'", () => {
    const l = montarLead(lead({ etapa: "mensagem", situacao: "andando", motivo: "texto em revisão", piloto_em: min(2) }), AGORA);
    expect(l).toMatchObject({ etapa: "revisao", situacao: "andando", motivo: "texto em revisão" });
  });
  it("7. etapa que o painel não conhece não some em silêncio: fica parada em Análise, dizendo qual é", () => {
    const l = montarLead(lead({ etapa: "etapa_nova", situacao: "andando", piloto_em: min(2) }), AGORA);
    expect(l).toMatchObject({ etapa: "analise", situacao: "parado", parado: true });
    expect(l.motivo).toContain("etapa_nova");
  });
});

describe("resumo do Hoje (Piloto agora)", () => {
  const bruto: AoVivoBruto = {
    topo: topo(),
    leads: [
      lead({ lead_id: "r1" }),
      lead({ lead_id: "r2", whatsapp: "conferindo", captado_em: min(5) }),
      lead({ lead_id: "r3", etapa: "relatorio", situacao: "falhou", motivo: "pacote: a análise do site demorou demais", piloto_em: min(5) }),
      lead({ lead_id: "r4", etapa: "relatorio", situacao: "falhou", motivo: "pacote: a análise do site demorou demais.", piloto_em: min(9) }),
      lead({ lead_id: "r5", etapa: "revisao", situacao: "fila_do_dono", motivo: "revisora reprovou 3 vezes", piloto_em: min(30) }),
      lead({ lead_id: "r6", etapa: "proposta", situacao: "andando", piloto_em: min(200) }),
      lead({ lead_id: "r7", etapa: "proposta", situacao: "andando", piloto_em: min(300) }),
      lead({ lead_id: "r8", etapa: "analise", situacao: "parado", motivo: "sem necessidade observada de gravidade 2 ou mais", piloto_em: min(300) }),
      lead({ lead_id: "r9", etapa: "atendimento", situacao: "andando", contato_estado: "enviado", primeiro_envio_em: min(60) }),
    ],
  };
  const r = resumoDoPiloto(modeloAoVivo(bruto, AGORA));

  it("conta por etapa, na ordem da cadeia, e cada etapa leva o link da tela já filtrada nela", () => {
    // "Análise" sem o r8, que o ciclo deixou fora da regra: ele não anda e vai para o contador à parte
    expect(r.etapas.map((e) => `${e.chave}:${e.n}`)).toEqual(["captado:1", "analise:1", "relatorio:2", "site:0", "proposta:2", "revisao:1", "agendado:0", "enviado:1", "resposta:0"]);
    expect(r.foraDoFunil).toEqual({ fora: 1, descartado: 0, hrefFora: "/crm/piloto?situacao=fora", hrefDescartado: "/crm/piloto?situacao=descartado" });
    expect(r.etapas.find((e) => e.chave === "relatorio")!.href).toBe("/crm/piloto?etapa=relatorio");
    expect(r.total).toBe(9);
  });
  it("parados: quantos e o motivo que mais se repete (texto igual com ou sem ponto final é o mesmo)", () => {
    expect(r.parados.n).toBe(5); // 2 falhas + fila do dono + 2 que envelheceram na proposta; 'fora do piloto' não conta
    expect(r.parados.principal).toEqual({ frase: "Pacote: a análise do site demorou demais", n: 2 });
    expect(r.parados.naFilaDoDono).toBe(1);
    expect(r.parados.href).toBe("/crm/piloto?parados=1");
  });
  it("quem só envelheceu na etapa é agrupado pela etapa, não pelo tempo que muda a cada leitura", () => {
    const so = resumoDoPiloto(modeloAoVivo({ topo: topo(), leads: [
      lead({ lead_id: "e1", etapa: "proposta", situacao: "andando", piloto_em: min(200) }),
      lead({ lead_id: "e2", etapa: "proposta", situacao: "andando", piloto_em: min(400) }),
    ] }, AGORA));
    expect(so.parados.principal).toEqual({ frase: "Sem andar na etapa Proposta há mais de 90 min", n: 2 });
  });
  it("sem parados: zero e sem motivo principal; o topo (teto, rodada, janela) vem junto", () => {
    const vazio = resumoDoPiloto(modeloAoVivo({ topo: topo(), leads: [lead()] }, AGORA));
    expect(vazio.parados).toMatchObject({ n: 0, principal: null, naFilaDoDono: 0 });
    expect(vazio.topo).toMatchObject({ enviadosHoje: 3, tetoHoje: 5, janela: { aberta: true } });
  });
  it("motivo comprido é cortado com reticências", () => {
    const longo = resumoDoPiloto(modeloAoVivo({ topo: topo(), leads: [lead({ etapa: "relatorio", situacao: "falhou", motivo: "x".repeat(200), piloto_em: min(2) })] }, AGORA));
    expect(longo.parados.principal!.frase.length).toBeLessThanOrEqual(90);
    expect(longo.parados.principal!.frase.endsWith("…")).toBe(true);
  });
  it("o resumo não carrega a lista de leads nem telefone ou e-mail", () => {
    const j = JSON.stringify(r).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "ID");
    expect(j).not.toMatch(/Padaria|@|\+55|\(\d{2}\)|\b9?\d{4}-\d{4}\b/);
    expect(r).not.toHaveProperty("leads");
  });
});

describe("filtros que vêm do link do Hoje", () => {
  it("lê etapa, situação e parados; valor desconhecido é ignorado", () => {
    expect(filtrosDaUrl({ etapa: "relatorio" })).toEqual({ ...FILTROS_VAZIOS, etapa: "relatorio" });
    expect(filtrosDaUrl({ parados: "1" })).toEqual({ ...FILTROS_VAZIOS, soParados: true });
    expect(filtrosDaUrl({ situacao: "falhou", etapa: ["site", "x"] })).toEqual({ ...FILTROS_VAZIOS, situacao: "falhou", etapa: "site" });
    expect(filtrosDaUrl({ etapa: "inventada", situacao: "xyz", parados: "0" })).toEqual(FILTROS_VAZIOS);
    expect(filtrosDaUrl({})).toEqual(FILTROS_VAZIOS);
  });
});

describe("fora do funil (rodada 4)", () => {
  const bruto: AoVivoBruto = {
    topo: topo(),
    leads: [
      lead({ lead_id: "f1", etapa: "analise", situacao: "parado", motivo: "sem necessidade observada de gravidade 2 ou mais", piloto_em: min(5) }),
      lead({ lead_id: "f2", etapa: "analise", situacao: "parado", motivo: "fora do piloto automático: falta celular", piloto_em: min(5) }),
      lead({ lead_id: "f3", etapa: "analise", situacao: "andando", piloto_em: min(5) }),
      lead({ lead_id: "f4", etapa: "atendimento", situacao: "andando", contato_estado: "enviado", primeiro_envio_em: min(60), optout: true }),
      lead({ lead_id: "f5", etapa: "revisao", situacao: "descartado", motivo: "descartado pelo dono", piloto_em: min(5) }),
    ],
  };
  const m = modeloAoVivo(bruto, AGORA);
  it("as etapas só contam quem anda; fora do piloto e descartados vão para o contador à parte", () => {
    expect(m.contadores.filter((c) => c.n > 0).map((c) => `${c.chave}:${c.n}`)).toEqual(["analise:1"]);
    expect(m.foraDoFunil).toEqual({ fora: 2, descartado: 2 });
    expect(m.topo.total).toBe(5);
  });
  it("o número de uma etapa é o tamanho da lista dela: filtrar por etapa deixa os de fora, a situação própria os traz", () => {
    const leads = m.leads;
    expect(filtrar(leads, { ...FILTROS_VAZIOS, etapa: "analise" }).map((l) => l.id)).toEqual(["f3"]);
    expect(filtrar(leads, { ...FILTROS_VAZIOS, situacao: "fora" }).map((l) => l.id).sort()).toEqual(["f1", "f2"]);
    expect(filtrar(leads, { ...FILTROS_VAZIOS, situacao: "descartado" }).map((l) => l.id).sort()).toEqual(["f4", "f5"]);
    expect(filtrar(leads, { ...FILTROS_VAZIOS, etapa: "analise", situacao: "fora" }).map((l) => l.id).sort()).toEqual(["f1", "f2"]);
    expect(filtrar(leads, FILTROS_VAZIOS)).toHaveLength(5);
  });
  it("o resumo do Hoje repete a regra: etapas sem os de fora, e os parados não incluem 'fora do piloto'", () => {
    const r = resumoDoPiloto(m);
    expect(r.etapas.find((e) => e.chave === "analise")!.n).toBe(1);
    expect(r.parados.n).toBe(0);
  });
});

describe("resumo: o mais antigo de cada etapa", () => {
  it("diz há quantos minutos o mais antigo da etapa está nela e nulo na etapa vazia", async () => {
    const { demoResumoAgora } = await import("@/components/crm/piloto/demo-ao-vivo");
    const r = demoResumoAgora(new Date("2026-11-24T15:00:00Z"));
    for (const e of r.etapas) expect(e.maisAntigoMin === null).toBe(e.n === 0 || e.maisAntigoMin === null);
    const comLead = r.etapas.filter((e) => e.n > 0 && e.maisAntigoMin !== null);
    expect(comLead.length).toBeGreaterThan(3);
    for (const e of comLead) expect(e.maisAntigoMin).toBeGreaterThanOrEqual(0);
  });
});

// ---------- rodada 6: o progresso de cada lead ----------

const PACOTE = (o: Partial<LeadBruto> = {}) => lead({ pacote_id: "p1", pacote_em: min(40), pacote_status: "pronto", pecas: PECAS(), etapa: "site", situacao: "andando", piloto_em: min(10), ...o });
const item = (l: ReturnType<typeof montarLead>, chave: string) => l.andamento.find((i) => i.chave === chave);
const canal = (o: Partial<NonNullable<LeadBruto["canais"]>[number]> = {}) => ({ canal: "whatsapp", tipo: "primeiro", estado: "enviado", enviado_em: min(30), entregue_em: null, lido_em: null, respondeu: false, ...o });

describe("revisar_humano: três caminhos, cada um com o seu rótulo (mensagem da Helena, páginas sem site, site da Prancheta)", () => {
  const humano = (pecas: Partial<NonNullable<LeadBruto["pecas"]>>, o: Partial<LeadBruto> = {}) =>
    montarLead(PACOTE({ pacote_status: "revisar_humano", situacao: "fila_do_dono", pecas: PECAS(pecas), ...o }), AGORA);
  it("Helena: etapas.mensagem falhou -> mensagem_revisar_a_mao, e NÃO é problema do site", () => {
    const l = humano({ mensagem: "falhou", site: "pronto" });
    expect(item(l, "mensagem")).toMatchObject({ estado: "mensagem_revisar_a_mao", tom: "erro" });
    expect(item(l, "site")?.estado).not.toBe("site_revisar_a_mao");
    expect(l.destravaCodigo).toBe("mensagem_para_revisar");
    expect(item(l, "mensagem")?.frase).toMatch(/Helena/);
  });
  it("sem site: demo do tipo pecas_sem_site -> sem_site_revisar_a_mao", () => {
    const l = humano({ demo: "falhou", demo_tipo: "pecas_sem_site", site: "aguardando" });
    expect(item(l, "demo")).toMatchObject({ estado: "sem_site_revisar_a_mao", tom: "erro", rotulo: "Páginas sem site" });
    expect(item(l, "site")?.estado).not.toBe("site_revisar_a_mao");
    expect(l.destravaCodigo).toBe("sem_site_para_refazer");
  });
  it("sem site com material insuficiente (demo_classe sem_material): não é erro de refazer, é abordagem manual do dono", () => {
    const l = humano({ demo: "falhou", demo_tipo: "pecas_sem_site", demo_classe: "sem_material", site: "aguardando" });
    expect(item(l, "demo")).toMatchObject({ estado: "sem_site_sem_material", tom: "aviso", rotulo: "Páginas sem site" });
    expect(l.destravaCodigo).toBe("sem_material");
    expect(l.destrava).toMatch(/abordagem manual/);
    expect(l.destrava).not.toMatch(/Refaça/);
  });
  it("com site pulado (20270125, sem material): sai do funil e só conta no relatório; não é 'em geração' nem emperrado", () => {
    const l = montarLead(PACOTE({ pacote_status: "falhou", pacote_em: "2026-11-25T08:00:00Z", pecas: PECAS({ relatorio: "pronto", proposta: "pronto", site: "pulado", demo: "aguardando" }) }), AGORA);
    expect(item(l, "site")).toMatchObject({ estado: "site_sem_material", rotulo: "Site novo" });
    expect(item(l, "site")?.frase).toMatch(/material/);
    expect(l.situacao).toBe("descartado");
    expect(l.motivo).toMatch(/sem material/i);
    expect(l.destravaCodigo).toBeNull();
  });
  it("demo_classe desconhecida cai no caminho de sempre (refazer)", () => {
    const l = humano({ demo: "falhou", demo_tipo: "pecas_sem_site", demo_classe: "texto qualquer", site: "aguardando" });
    expect(l.destravaCodigo).toBe("sem_site_para_refazer");
  });
  it("sem site aguardando a direção: o item é 'Páginas sem site' na fila, nunca 'demo dispensada'", () => {
    const l = montarLead(PACOTE({ pacote_status: "aguardando_prancheta", prancheta: "pendente", prancheta_em: min(5), pecas: PECAS({ demo: "aguardando", demo_tipo: "pecas_sem_site", site: "aguardando" }) }), AGORA);
    expect(item(l, "demo")).toMatchObject({ estado: "sem_site_na_fila", tom: "aviso", rotulo: "Páginas sem site" });
    expect(item(l, "site")?.estado).not.toBe("prancheta_na_fila");
  });
  it("site: como hoje", () => {
    const l = humano({ site: "falhou" }, { site_erro: "outro" });
    expect(item(l, "site")).toMatchObject({ estado: "site_revisar_a_mao", tom: "erro" });
    expect(l.destravaCodigo).toBe("site_para_refazer");
  });
  it("sem a etapa (banco sem a migração ou pacote sem marcador): cai no caminho do site, sem quebrar", () => {
    const l = humano({}, { pecas: null });
    expect(item(l, "site")?.estado).toBe("site_revisar_a_mao");
    expect(l.destravaCodigo).toBe("site_para_refazer");
  });
});

describe("andamento: site pela Prancheta", () => {
  it("pedido pendente: na fila da Prancheta; em andamento: a Prancheta trabalhando", () => {
    const fila = montarLead(PACOTE({ pacote_status: "aguardando_prancheta", prancheta: "pendente", prancheta_em: min(5) }), AGORA);
    expect(item(fila, "site")).toMatchObject({ estado: "prancheta_na_fila", tom: "aviso", rotulo: "Site novo" });
    const obra = montarLead(PACOTE({ pacote_status: "aguardando_prancheta", prancheta: "em_andamento", prancheta_em: min(5) }), AGORA);
    expect(item(obra, "site")).toMatchObject({ estado: "prancheta_trabalhando", tom: "aviso" });
  });
  it("pacote esperando a Prancheta sem pedido visível continua 'na fila', nunca 'pronto'", () => {
    expect(item(montarLead(PACOTE({ pacote_status: "aguardando_prancheta" }), AGORA), "site")?.estado).toBe("prancheta_na_fila");
  });
  it("pronto, para revisar à mão, dispensado, falhou e gerando", () => {
    expect(item(montarLead(PACOTE(), AGORA), "site")).toMatchObject({ estado: "site_pronto", tom: "ok" });
    expect(item(montarLead(PACOTE({ pacote_status: "revisar_humano", pecas: PECAS({ site: "falhou" }), site_erro: "outro" }), AGORA), "site")).toMatchObject({ estado: "site_revisar_a_mao", tom: "erro" });
    expect(item(montarLead(PACOTE({ pecas: PECAS({ site: "aguardando" }) }), AGORA), "site")).toMatchObject({ estado: "site_dispensado", tom: "neutro" });
    expect(item(montarLead(PACOTE({ pecas: PECAS({ site: "falhou" }), site_erro: "tempo_esgotado" }), AGORA), "site")).toMatchObject({ estado: "site_falhou", tom: "erro" });
    expect(item(montarLead(PACOTE({ pecas: PECAS({ site: "gerando" }) }), AGORA), "site")).toMatchObject({ estado: "site_gerando", tom: "aviso" });
  });
  it("erro do site vira frase da classe conhecida; classe desconhecida vira 'outro' e o texto do banco nunca entra", () => {
    const robots = montarLead(PACOTE({ pecas: PECAS({ site: "falhou" }), site_erro: "robots" }), AGORA);
    expect(item(robots, "site")!.frase).toMatch(/robots/i);
    const hostil = montarLead(PACOTE({ pecas: PECAS({ site: "falhou" }), site_erro: "https://padaria.example/erro?x=1" }), AGORA);
    expect(item(hostil, "site")!.frase).not.toContain("padaria");
  });
  it("sem pacote nem pedido, não há item de site, de demo nem de revisão", () => {
    expect(montarLead(lead(), AGORA).andamento).toEqual([]);
  });
});

describe("andamento: demo, revisão e envio por canal", () => {
  it("demo: gerando, pronta, falhou e dispensada", () => {
    const d = (demo: string) => item(montarLead(PACOTE({ pecas: PECAS({ demo }) }), AGORA), "demo");
    expect([d("gerando")?.estado, d("pronto")?.estado, d("falhou")?.estado, d("aguardando")?.estado]).toEqual(["demo_gerando", "demo_pronta", "demo_falhou", "demo_dispensada"]);
    expect(d("falhou")?.tom).toBe("erro");
    expect(d("aguardando")?.tom).toBe("neutro");
  });
  it("revisão aprovada; reprovada traz o motivo conhecido em palavras simples", () => {
    expect(item(montarLead(PACOTE({ revisao_aprovada: true }), AGORA), "revisao")).toMatchObject({ estado: "revisao_aprovada", tom: "ok", motivo: null });
    const r = item(montarLead(PACOTE({ revisao_aprovada: false, revisao_motivo: "cita_preco" }), AGORA), "revisao")!;
    expect(r).toMatchObject({ estado: "revisao_reprovada", tom: "erro", motivo: "cita_preco" });
    expect(r.frase).toContain("cita preço");
  });
  it("motivo da revisão: o banco já devolve um código da lista fechada; o que não é código vira 'outro' e não entra na frase", () => {
    for (const c of MOTIVOS_DA_REVISAO) expect(motivoDaRevisao(c)).toBe(c);
    expect(motivoDaRevisao("mensagem cita preço")).toBe("outro"); // texto cru nunca é aceito
    expect(motivoDaRevisao("link fora do Hub: https://x.test")).toBe("outro");
    expect(motivoDaRevisao("Ligue (41) 99999-0000 e peça R$ 500")).toBe("outro");
    expect(motivoDaRevisao(null)).toBe("outro");
    const r = item(montarLead(PACOTE({ revisao_aprovada: false, revisao_motivo: "Ligue (41) 99999-0000" }), AGORA), "revisao")!;
    expect(r).toMatchObject({ motivo: "outro" });
    expect(r.frase).not.toMatch(/99999/);
    expect(item(montarLead(PACOTE({ revisao_aprovada: false, revisao_motivo: "cita_preco" }), AGORA), "revisao")).toMatchObject({ motivo: "cita_preco" });
  });
  it("WhatsApp: enviado sem aviso, entregue, lido e respondeu (o mais avançado vence)", () => {
    const w = (o: object) => item(montarLead(PACOTE({ canais: [canal(o)], contato_canal: "whatsapp", contato_estado: "enviado" }), AGORA), "envio_whatsapp")!;
    expect(w({})).toMatchObject({ estado: "enviado_sem_aviso", tom: "aviso", rotulo: "WhatsApp" });
    expect(w({ entregue_em: min(29) })).toMatchObject({ estado: "entregue", tom: "ok" });
    expect(w({ entregue_em: min(29), lido_em: min(20) })).toMatchObject({ estado: "lido", tom: "ok" });
    expect(w({ entregue_em: min(29), lido_em: min(20), respondeu: true })).toMatchObject({ estado: "respondeu", tom: "ok" });
  });
  it("e-mail sem notícia de entrega diz 'sem aviso de entrega' e nunca inventa 'entregue'", () => {
    const e = item(montarLead(PACOTE({ canais: [canal({ canal: "email" })] }), AGORA), "envio_email")!;
    expect(e).toMatchObject({ estado: "enviado_sem_aviso", rotulo: "E-mail" });
    expect(e.frase).toMatch(/sem aviso de entrega/i);
    expect(e.frase).not.toMatch(/entregue/i);
  });
  it("Instagram e LinkedIn: aguardando envio assistido ou enviado; canal sem contato não aparece; canal desconhecido é ignorado", () => {
    const m = montarLead(PACOTE({ canais: [canal({ canal: "instagram", estado: "aguardando_manual", enviado_em: null }), canal({ canal: "linkedin", estado: "enviado" }), canal({ canal: "sms" })] }), AGORA);
    expect(item(m, "envio_instagram")).toMatchObject({ estado: "aguardando_envio_assistido", tom: "aviso" });
    expect(item(m, "envio_linkedin")).toMatchObject({ estado: "enviado", tom: "ok" });
    expect(m.andamento.map((i) => i.chave)).not.toContain("envio_whatsapp");
    expect(m.andamento.some((i) => i.chave.includes("sms"))).toBe(false);
  });
  it("estados do contato: agendado, na fila, falhou, cancelado; estado desconhecido não vira texto", () => {
    const e = (estado: string) => item(montarLead(PACOTE({ canais: [canal({ estado, enviado_em: null })] }), AGORA), "envio_whatsapp");
    expect([e("agendado")?.estado, e("enfileirado")?.estado, e("falhou")?.estado, e("cancelado")?.estado]).toEqual(["agendado", "na_fila", "envio_falhou", "envio_cancelado"]);
    expect(e("falhou")?.tom).toBe("erro");
    expect(e("R$ 99 grátis")).toBeUndefined();
  });
});

describe("destrava: o que fazer para o lead parado andar", () => {
  const parado = (o: Partial<LeadBruto>) => montarLead(lead({ etapa: "revisao", situacao: "parado", piloto_em: min(20), ...o }), AGORA);
  const ctx = (o: Partial<{ estado: "ligado" | "pausado" | "desligado"; envioLigado: boolean }> = {}) => ({ estado: "ligado" as const, envioLigado: true, ...o });
  const cod = (l: ReturnType<typeof montarLead>) => l.destravaCodigo;

  it("cada regra, na ordem fixa", () => {
    expect(cod(montarLead(lead({ etapa: "revisao", situacao: "parado", piloto_em: min(20) }), AGORA, ctx({ estado: "pausado" })))).toBe("piloto_pausado");
    expect(cod(montarLead(lead({ etapa: "revisao", situacao: "parado", piloto_em: min(20) }), AGORA, ctx({ estado: "desligado" })))).toBe("piloto_desligado");
    expect(cod(montarLead(lead({ etapa: "mensagem", situacao: "andando", motivo: "pronto, aguardando envio (envio desligado)", piloto_em: min(200) }), AGORA, ctx({ envioLigado: false })))).toBe("envio_desligado");
    expect(cod(parado({ motivo: "teto diário da revisora atingido; volta amanhã" }))).toBe("teto_da_revisora");
    expect(cod(parado({ motivo: "revisor indisponível: revisor_fora: 529" }))).toBe("revisora_indisponivel");
    expect(cod(parado({ etapa: "relatorio", situacao: "fila_do_dono", motivo: "o robots.txt do site barra a medição" }))).toBe("site_bloqueia_leitura");
    expect(cod(montarLead(PACOTE({ situacao: "parado", pacote_status: "aguardando_prancheta", prancheta: "pendente", prancheta_em: min(45) }), AGORA))).toBe("prancheta_parada");
    expect(cod(montarLead(PACOTE({ situacao: "fila_do_dono", pacote_status: "revisar_humano", pecas: PECAS({ site: "falhou" }) }), AGORA))).toBe("site_para_refazer");
    expect(cod(parado({ situacao: "fila_do_dono", revisao_aprovada: false, revisao_motivo: "cita_preco" }))).toBe("revisao_reprovada");
    expect(cod(parado({ etapa: "analise", whatsapp: "sem" }))).toBe("sem_whatsapp");
    expect(cod(parado({ etapa: "mensagem", situacao: "andando", contato_estado: "aguardando_manual", contato_canal: "instagram", contato_criado_em: min(20) }))).toBe("envio_assistido");
    expect(cod(parado({ etapa: "relatorio", situacao: "falhou", motivo: "pacote: timeout" }))).toBe("falhou_tenta_de_novo");
    expect(cod(montarLead(lead({ etapa: "proposta", situacao: "andando", piloto_em: min(200) }), AGORA))).toBe("emperrado");
    expect(cod(parado({ etapa: "analise", motivo: "triagem: erro" }))).toBe("outro");
  });
  it("pedido da Prancheta com menos de 30 min ainda não é 'parada'", () => {
    expect(cod(montarLead(PACOTE({ situacao: "parado", pacote_status: "aguardando_prancheta", prancheta: "pendente", prancheta_em: min(10) }), AGORA))).toBe("outro");
  });
  it("com o piloto pausado, a causa própria do lead vem primeiro (a pausa já está na faixa do topo)", () => {
    const pausado = ctx({ estado: "pausado" });
    const m = (l: LeadBruto) => cod(montarLead(l, AGORA, pausado));
    expect(m(lead({ etapa: "mensagem", situacao: "andando", contato_estado: "aguardando_manual", contato_canal: "instagram", contato_criado_em: min(20), piloto_em: min(20) }))).toBe("envio_assistido");
    expect(m(PACOTE({ situacao: "fila_do_dono", pacote_status: "revisar_humano", pecas: PECAS({ site: "falhou" }) }))).toBe("site_para_refazer");
    expect(m(lead({ etapa: "revisao", situacao: "fila_do_dono", revisao_aprovada: false, revisao_motivo: "cita_preco", piloto_em: min(20) }))).toBe("revisao_reprovada");
    expect(m(lead({ etapa: "analise", situacao: "parado", whatsapp: "sem", piloto_em: min(20) }))).toBe("sem_whatsapp");
    expect(m(PACOTE({ situacao: "parado", pacote_status: "aguardando_prancheta", prancheta: "pendente", prancheta_em: min(45) }))).toBe("prancheta_parada");
    expect(m(lead({ etapa: "relatorio", situacao: "fila_do_dono", motivo: "o robots.txt do site barra a medição", piloto_em: min(20) }))).toBe("site_bloqueia_leitura");
  });
  it("com o piloto pausado, quem rodaria se ele voltasse (parado sem causa, falhou, emperrado, teto da revisora) mostra a pausa", () => {
    const pausado = ctx({ estado: "pausado" });
    const m = (l: LeadBruto) => cod(montarLead(l, AGORA, pausado));
    expect(m(lead({ etapa: "revisao", situacao: "parado", piloto_em: min(20) }))).toBe("piloto_pausado");
    expect(m(lead({ etapa: "relatorio", situacao: "falhou", motivo: "pacote: timeout", piloto_em: min(20) }))).toBe("piloto_pausado");
    expect(m(lead({ etapa: "proposta", situacao: "andando", piloto_em: min(200) }))).toBe("piloto_pausado");
    expect(m(lead({ etapa: "revisao", situacao: "parado", motivo: "teto diário da revisora atingido; volta amanhã", piloto_em: min(20) }))).toBe("piloto_pausado");
  });
  it("o motivo gravado da pausa vale mesmo com outra causa por perto; sem pausa ele não vale", () => {
    const l = lead({ etapa: "mensagem", situacao: "parado", contato_estado: "agendado", contato_motivo: "piloto_pausado", revisao_aprovada: false, piloto_em: min(20) });
    expect(cod(montarLead(l, AGORA, ctx({ estado: "pausado" })))).toBe("piloto_pausado");
    expect(cod(montarLead(l, AGORA, ctx()))).toBe("revisao_reprovada");
  });
  it("piloto desligado e envio desligado também cedem à causa própria do lead", () => {
    const assistido = lead({ etapa: "mensagem", situacao: "andando", contato_estado: "aguardando_manual", contato_canal: "instagram", contato_criado_em: min(20), piloto_em: min(20) });
    expect(cod(montarLead(assistido, AGORA, ctx({ estado: "desligado" })))).toBe("envio_assistido");
    expect(cod(montarLead(assistido, AGORA, ctx({ envioLigado: false })))).toBe("envio_assistido");
    const reprovado = lead({ etapa: "mensagem", situacao: "parado", motivo: "pronto, aguardando envio (envio desligado)", piloto_em: min(20), revisao_aprovada: false });
    expect(cod(montarLead(reprovado, AGORA, ctx({ envioLigado: false })))).toBe("revisao_reprovada");
    expect(cod(montarLead(lead({ etapa: "revisao", situacao: "parado", piloto_em: min(20) }), AGORA, ctx({ estado: "desligado" })))).toBe("piloto_desligado");
  });
  it("robots: a frase 'foi para a sua fila' só vale para o lead que está na fila do dono", () => {
    const aberto = PACOTE({ situacao: "falhou", pecas: PECAS({ site: "falhou" }), site_erro: "robots" });
    expect(cod(montarLead(aberto, AGORA))).not.toBe("site_bloqueia_leitura");
    expect(cod(montarLead(PACOTE({ situacao: "fila_do_dono", pecas: PECAS({ site: "falhou" }), site_erro: "robots" }), AGORA))).toBe("site_bloqueia_leitura");
  });
  it("falha derivada na tela (peça do pacote, envio que falhou) não promete a fila do dono dos 3 erros; só a do ciclo promete", () => {
    const peca = montarLead(lead({ pacote_id: "p", pacote_em: min(5), pecas: PECAS({ relatorio: "falhou" }) }), AGORA);
    expect(peca).toMatchObject({ situacao: "falhou", destravaCodigo: "peca_falhou" });
    expect(peca.destrava).toBe("A peça falhou ao ser gerada; refaça o pacote no quadro de pacotes.");
    const envio = montarLead(lead({ contato_estado: "falhou", contato_motivo: "ponte_caiu", contato_criado_em: min(10), contato_canal: "whatsapp" }), AGORA);
    expect(envio).toMatchObject({ situacao: "falhou", destravaCodigo: "envio_falhou" });
    expect(envio.destrava).toBe("O envio falhou: veja o motivo e confira o canal.");
    for (const l of [peca, envio]) expect(l.destrava).not.toMatch(/3 erros/);
  });
  it("a frase do 'falhou' conta 3 erros em 24 horas, como o banco, e diz que ele espera um dia e volta sozinho, sem dono (20270128)", () => {
    const f = FRASE_DO_DESTRAVA.falhou_tenta_de_novo;
    expect(f).toMatch(/3 erros em 24 horas/);
    expect(f).toMatch(/espera um dia e volta/);
    expect(f).not.toMatch(/sua fila|dono/i);
  });
  it("revisão reprovada: a frase diz o que o ciclo faz de verdade (a Helena reescreve, 2 por dia, pula depois de 6) e traz o motivo", () => {
    const l = parado({ situacao: "fila_do_dono", revisao_aprovada: false, revisao_motivo: "cita_preco" });
    expect(l.destrava).toMatch(/cita preço/);
    expect(l.destrava).toMatch(/Helena reescreve/);
    expect(l.destrava).toMatch(/6 reprovadas/);
    expect(l.destrava).not.toMatch(/sua fila/);
  });
  it("lead andando, na fila, aguardando ou concluído não recebe destrava", () => {
    for (const l of [montarLead(lead(), AGORA), montarLead(lead({ etapa: "relatorio", situacao: "andando", piloto_em: min(5) }), AGORA),
      montarLead(lead({ etapa: "atendimento", situacao: "andando", contato_estado: "enviado", contato_enviado_em: min(30), respondeu: true }), AGORA)]) {
      expect(l.destrava).toBeNull();
      expect(l.destravaCodigo).toBeNull();
    }
  });
  it("todo código tem uma frase fixa, que se lê sozinha, sem número solto nem texto do banco", () => {
    expect(CODIGOS_DE_DESTRAVA.length).toBe(19);
    for (const c of CODIGOS_DE_DESTRAVA as readonly CodigoDestrava[]) {
      const f = FRASE_DO_DESTRAVA[c];
      expect(f.length, c).toBeGreaterThan(30);
      expect(f, c).not.toMatch(/[_{}<>@]|R\$/);
    }
  });
  it("o texto do motivo vindo do banco não entra na frase do destrava", () => {
    const l = parado({ etapa: "analise", motivo: "ligue 11 98888-7777 ou fale com a@b.com" });
    expect(l.destrava).not.toMatch(/98888|a@b/);
  });
});

describe("topo: aviso de pausa e de envio desligado", () => {
  const aviso = (o: Partial<TopoBruto>) => modeloAoVivo({ topo: topo(o), leads: [] }, AGORA).topo.aviso;
  it("pausado: título, explicação e o que fazer, da frase da pausa", () => {
    expect(aviso({ pausado: true, pausa_motivo: "ponte_caiu" })).toMatchObject({ codigo: "ponte_caiu", titulo: "A ponte do WhatsApp caiu" });
    expect(aviso({ pausado: true, pausa_motivo: "ponte_caiu" })!.oQueFazer).toMatch(/Reconecte/);
    expect(aviso({ pausado: true, pausa_motivo: null })).toMatchObject({ codigo: "manual" });
  });
  it("motivo de pausa desconhecido vira frase fixa; o código do banco não aparece", () => {
    const a = aviso({ pausado: true, pausa_motivo: "xpto <b>R$ 1</b>" })!;
    expect(a.codigo).toBe("pausa_outro");
    expect(JSON.stringify(a)).not.toMatch(/xpto|R\$/);
  });
  it("envio desligado: 'só prepara, não envia'", () => {
    expect(aviso({ envio_ligado: false })).toMatchObject({ codigo: "envio_desligado", titulo: "O envio está desligado" });
    expect(aviso({ envio_ligado: false })!.explicacao).toMatch(/não envia/i);
  });
  it("pausa vence o envio desligado; ligado e normal, ou piloto desligado, não têm aviso", () => {
    expect(aviso({ pausado: true, pausa_motivo: "manual", envio_ligado: false })!.codigo).toBe("manual");
    expect(aviso({})).toBeNull();
    expect(aviso({ ligado: false, pausado: true, envio_ligado: false })).toBeNull();
  });
  it("o modelo leva o envio_ligado e os leads recebem o destrava do contexto do topo", () => {
    const m = modeloAoVivo({ topo: topo({ pausado: true, pausa_motivo: "manual" }), leads: [lead({ etapa: "relatorio", situacao: "falhou", piloto_em: min(3) })] }, AGORA);
    expect(m.topo.envioLigado).toBe(true);
    expect(m.leads[0].destravaCodigo).toBe("piloto_pausado");
    const sem = modeloAoVivo({ topo: topo({ envio_ligado: false }), leads: [] }, AGORA);
    expect(sem.topo.envioLigado).toBe(false);
  });
});

describe("privacidade do progresso", () => {
  const TELEFONE = /(?<![\w-])(\+?55[\s.-]?)?\(?\d{2}\)?[\s.-]?9?\d{4}[\s.-]\d{4}(?![\w-])/;
  const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
  it("o modelo inteiro, com entrada hostil em todo campo de texto novo, não casa telefone, e-mail nem R$", () => {
    const hostil = "ligue (41) 99999-0000, a@b.com, R$ 500";
    const leads = [
      lead({ lead_id: "h1", ...{ pacote_id: "p", pacote_em: min(40), pacote_status: "revisar_humano" }, pecas: PECAS({ site: "falhou" }), site_erro: hostil, revisao_aprovada: false, revisao_motivo: hostil, etapa: "revisao", situacao: "fila_do_dono", piloto_em: min(9),
        canais: [canal({ canal: "whatsapp", estado: hostil }), canal({ canal: "email" }), canal({ canal: "instagram", estado: "aguardando_manual" })] }),
      lead({ lead_id: "h2", pacote_id: "p", pacote_em: min(40), pacote_status: "aguardando_prancheta", prancheta: "pendente", prancheta_em: min(50), pecas: PECAS(), etapa: "site", situacao: "parado", piloto_em: min(50), motivo: "teto diário da revisora atingido; volta amanhã" }),
    ];
    const m = modeloAoVivo({ topo: topo({ pausado: true, pausa_motivo: hostil, envio_ligado: false }), leads }, AGORA);
    const texto = JSON.stringify(m).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "ID");
    expect(texto).not.toMatch(TELEFONE);
    expect(texto).not.toMatch(EMAIL);
    expect(texto).not.toContain("R$");
    expect(texto).not.toContain("99999");
  });
  it("o demo (?demo=1) com cada estado novo também passa pela mesma régua", async () => {
    const { demoAoVivo } = await import("@/components/crm/piloto/demo-ao-vivo");
    for (const variacao of ["normal", "pausado", "sem_envio"] as const) {
      const texto = JSON.stringify(demoAoVivo(AGORA, 0, variacao)).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "ID");
      expect(texto).not.toMatch(TELEFONE);
      expect(texto).not.toMatch(EMAIL);
      expect(texto).not.toContain("R$");
    }
  });
  it("o demo mostra cada estado novo do andamento e os dois avisos do topo", async () => {
    const { demoAoVivo } = await import("@/components/crm/piloto/demo-ao-vivo");
    const m = demoAoVivo(AGORA);
    const estados = new Set(m.leads.flatMap((l) => l.andamento.map((i) => i.estado)));
    for (const e of ["prancheta_na_fila", "prancheta_trabalhando", "site_revisar_a_mao", "revisao_reprovada", "entregue", "lido", "enviado_sem_aviso", "aguardando_envio_assistido"]) expect(estados.has(e as never), e).toBe(true);
    expect(m.topo.aviso).toBeNull();
    expect(demoAoVivo(AGORA, 0, "pausado").topo.aviso).toMatchObject({ codigo: expect.any(String) });
    expect(demoAoVivo(AGORA, 0, "sem_envio").topo.aviso).toMatchObject({ codigo: "envio_desligado" });
    expect(m.leads.some((l) => l.destrava)).toBe(true);
  });
});
