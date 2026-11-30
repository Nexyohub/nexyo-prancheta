import { modeloAoVivo, montarLead, resumoDoPiloto, type AoVivoBruto, type CanalBruto, type LeadBruto, type ModeloAoVivo, type ResumoDoPiloto } from "@/lib/piloto/ao-vivo";

/**
 * Dado FICTÍCIO do piloto ao vivo, para `?demo=1` (só fora de produção) e para as capturas: nomes inventados, nenhum telefone,
 * nenhum e-mail, nenhum lead real. Todo instante é relativo ao `agora`, então a tela sempre mostra "há 3 min", nunca uma data
 * velha. Cobre cada etapa da cadeia e cada situação (andando, parado, falhou, fila do dono, respondeu).
 */

const BASE: LeadBruto = {
  lead_id: "", nome: null, segmento: null, cidade: null, uf: null, stage_key: "novo", captado_em: "", tem_celular: true, tem_site: false, tem_rede: true,
  prospeccao_confiavel: true, whatsapp: null, triagem: null, etapa: null, situacao: null, motivo: null, piloto_em: null, falhas: 0,
  pacote_id: null, pacote_status: null, pacote_token: null, pacote_em: null, relatorio_id: null, proposta_id: null, pecas: null,
  relatorio_token: null, relatorio_publicado: null, relatorio_em: null, proposta_status: null, revisao_aprovada: null, revisao_em: null,
  contato_canal: null, contato_tipo: null, contato_estado: null, contato_motivo: null, contato_criado_em: null, contato_enviado_em: null,
  agendado_para: null, primeiro_envio_em: null, optout: false, triagem_em: null, verificacao_em: null, verificacao_pedido_em: null, pacote_criado_em: null, relatorio_criado_em: null, proposta_criada_em: null, primeiro_contato_em: null, resposta_em: null, pecas_em: null, respondeu: false, conversa_id: null,
  prancheta: null, prancheta_em: null, site_erro: null, revisao_motivo: null, canais: [],
};

const PRONTO = { relatorio: "pronto", proposta: "pronto", demo: "pronto", site: "pronto", site_motivo: null };
const SEM_SITE_NOVO = { relatorio: "pronto", proposta: "pronto", demo: "pronto", site: "aguardando", site_motivo: "O lead já tem um site bom" };

/** O topo do demo: `normal` (ligado), `pausado` (a ponte caiu) ou `sem_envio` (só prepara, não envia). */
export type VariacaoDoTopo = "normal" | "pausado" | "sem_envio";

/** Um canal de envio do demo, sem contato nenhum (só estado e horas). */
const canal = (agora: Date, c: string, estado: string, enviadoMin: number | null, o: { entregueMin?: number; lidoMin?: number; respondeu?: boolean } = {}): CanalBruto => {
  const antes = (min: number | null | undefined) => (min == null ? null : new Date(agora.getTime() - min * 60_000).toISOString());
  return { canal: c, tipo: "primeiro", estado, enviado_em: antes(enviadoMin), entregue_em: antes(o.entregueMin), lido_em: antes(o.lidoMin), respondeu: o.respondeu === true };
};

export function brutoDemoAoVivo(agora: Date, passo = 0, variacao: VariacaoDoTopo = "normal"): AoVivoBruto {
  const antes = (min: number) => new Date(agora.getTime() - min * 60_000).toISOString();
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const L = (n: number, o: Partial<LeadBruto>): LeadBruto => ({ ...BASE, lead_id: id(n), captado_em: antes(180), ...o });
  const pad = { segmento: "padaria", cidade: "Recife", uf: "PE" };
  const bar = { segmento: "barbearia", cidade: "Olinda", uf: "PE" };
  const cli = { segmento: "clínica odontológica", cidade: "Recife", uf: "PE" };
  const aca = { segmento: "academia", cidade: "Jaboatão", uf: "PE" };

  const leads: LeadBruto[] = [
    L(1, { ...pad, nome: "Padaria Pão de Ontem", captado_em: antes(3) }),
    L(2, { ...bar, nome: "Barbearia Navalha Fina", captado_em: antes(7) }),
    L(3, { ...cli, nome: "Sorriso Imperial Odontologia", captado_em: antes(14), tem_celular: false, tem_site: true }),
    L(4, { ...aca, nome: "Academia Ritmo Forte", captado_em: antes(25), whatsapp: "conferindo" }),
    L(5, { ...pad, nome: "Doce Alvorada Confeitaria", captado_em: antes(95), whatsapp: "sem" }),
    L(6, { ...bar, nome: "Corte & Prosa", etapa: "relatorio", situacao: "andando", motivo: "qualificado; relatório na fila", piloto_em: antes(6), triagem: "qualificado", whatsapp: "ok" }),
    L(7, { ...cli, nome: "Clínica Dente de Leite", etapa: "relatorio", situacao: "falhou", motivo: "pacote: a análise do site demorou demais", piloto_em: antes(11), triagem: "qualificado", whatsapp: "ok", falhas: 2, tem_site: true }),
    L(8, { ...aca, nome: "Studio Pulso", etapa: "site", situacao: "andando", motivo: "site novo em geração", piloto_em: antes(9), triagem: "qualificado", whatsapp: "ok", pacote_id: "k8", pacote_em: antes(9), relatorio_id: "r8", relatorio_publicado: true, relatorio_token: "demo-relatorio-8", pacote_status: "aguardando_prancheta", prancheta: "em_andamento", prancheta_em: antes(9), pecas: { relatorio: "pronto", proposta: "pendente", demo: "gerando", site: "gerando", site_motivo: null } }),
    L(9, { ...pad, nome: "Casa do Pão de Queijo", etapa: "proposta", situacao: "andando", motivo: "proposta em geração", piloto_em: antes(18), triagem: "qualificado", whatsapp: "ok", pacote_id: "k9", pacote_em: antes(18), relatorio_id: "r9", relatorio_publicado: true, relatorio_token: "demo-relatorio-9", pacote_token: "demo-pacote-9", pacote_status: "gerando", pecas: { relatorio: "pronto", proposta: "gerando", demo: "pronto", site: "pronto", site_motivo: null } }),
    L(10, { ...bar, nome: "Seu Zé Barbearia Clássica", etapa: "revisao", situacao: "andando", motivo: "relatório, proposta prontos; na fila da revisão; sem site novo: o lead já tem um site bom", piloto_em: antes(22), triagem: "qualificado", whatsapp: "ok", pacote_id: "k10", pacote_em: antes(25), pacote_status: "pronto", pacote_token: "demo-pacote-10", relatorio_id: "r10", relatorio_publicado: true, relatorio_token: "demo-relatorio-10", proposta_id: id(910), pecas: SEM_SITE_NOVO }),
    L(11, { ...cli, nome: "OdontoVida Boa Viagem", etapa: "revisao", situacao: "fila_do_dono", motivo: "a revisora reprovou o texto 3 vezes: promete resultado que o relatório não mede", piloto_em: antes(48), triagem: "qualificado", whatsapp: "ok", pacote_id: "k11", pacote_status: "pronto", pacote_token: "demo-pacote-11", relatorio_id: "r11", relatorio_publicado: false, proposta_id: id(911), pecas: PRONTO, revisao_aprovada: false, revisao_em: antes(48), revisao_motivo: "cita_preco" }),
    L(12, { ...aca, nome: "Box Raiz Crossfit", etapa: "mensagem", situacao: "andando", motivo: "texto aprovado; agendando", piloto_em: antes(5), triagem: "qualificado", whatsapp: "ok", pacote_id: "k12", pacote_status: "pronto", pacote_token: "demo-pacote-12", relatorio_id: "r12", relatorio_publicado: true, relatorio_token: "demo-relatorio-12", proposta_id: id(912), pecas: PRONTO, revisao_aprovada: true, revisao_em: antes(6), contato_estado: "agendado", contato_canal: "whatsapp", contato_tipo: "primeiro", contato_criado_em: antes(5), agendado_para: antes(-12) }),
    L(13, { ...pad, nome: "Padaria Estrela do Sul", etapa: "mensagem", situacao: "andando", piloto_em: antes(33), triagem: "qualificado", whatsapp: "ok", pacote_id: "k13", pacote_status: "pronto", pacote_token: "demo-pacote-13", relatorio_id: "r13", relatorio_publicado: true, relatorio_token: "demo-relatorio-13", proposta_id: id(913), pecas: PRONTO, revisao_aprovada: true, revisao_em: antes(35), tem_celular: false, contato_estado: "aguardando_manual", contato_canal: "instagram", contato_tipo: "primeiro", contato_criado_em: antes(33), canais: [canal(agora, "instagram", "aguardando_manual", null)] }),
    L(14, { ...bar, nome: "Barba de Respeito", etapa: "atendimento", situacao: "andando", piloto_em: antes(70), triagem: "qualificado", whatsapp: "ok", pacote_id: "k14", pacote_status: "enviado", pacote_token: "demo-pacote-14", relatorio_id: "r14", relatorio_publicado: true, relatorio_token: "demo-relatorio-14", proposta_id: id(914), pecas: PRONTO, revisao_aprovada: true, contato_estado: "enviado", contato_canal: "whatsapp", contato_tipo: "primeiro", contato_criado_em: antes(80), contato_enviado_em: antes(70), conversa_id: id(814), canais: [canal(agora, "whatsapp", "enviado", 70, { entregueMin: 69 })] }),
    L(15, { ...cli, nome: "Sorrir Mais Clínica", etapa: "atendimento", situacao: "andando", piloto_em: antes(240), triagem: "qualificado", whatsapp: "ok", pacote_id: "k15", pacote_status: "enviado", pacote_token: "demo-pacote-15", relatorio_id: "r15", relatorio_publicado: true, relatorio_token: "demo-relatorio-15", proposta_id: id(915), pecas: PRONTO, revisao_aprovada: true, contato_estado: "enviado", contato_canal: "whatsapp", contato_tipo: "primeiro", contato_criado_em: antes(250), contato_enviado_em: antes(240), respondeu: true, conversa_id: id(815), canais: [canal(agora, "whatsapp", "enviado", 240, { entregueMin: 239, lidoMin: 230, respondeu: true })] }),
    L(17, { ...pad, nome: "Pão & Prosa Padaria Artesanal", etapa: "site", situacao: "andando", motivo: "site novo na Prancheta", piloto_em: antes(8), triagem: "qualificado", whatsapp: "ok", pacote_id: "k17", pacote_em: antes(8), pacote_status: "aguardando_prancheta", prancheta: "pendente", prancheta_em: antes(8), relatorio_id: "r17", relatorio_publicado: true, relatorio_token: "demo-relatorio-17", pecas: { relatorio: "pronto", proposta: "pronto", demo: "pronto", site: "pronto", site_motivo: null } }),
    L(18, { ...bar, nome: "Barbearia Fio de Navalha", etapa: "site", situacao: "fila_do_dono", motivo: "a Prancheta não aprovou o site duas vezes", piloto_em: antes(55), triagem: "qualificado", whatsapp: "ok", pacote_id: "k18", pacote_em: antes(80), pacote_status: "revisar_humano", relatorio_id: "r18", relatorio_publicado: true, relatorio_token: "demo-relatorio-18", site_erro: "outro", pecas: { relatorio: "pronto", proposta: "pronto", demo: "pronto", site: "falhou", site_motivo: null } }),
    L(19, { ...aca, nome: "Academia Corpo em Dia", etapa: "atendimento", situacao: "andando", piloto_em: antes(120), triagem: "qualificado", whatsapp: "ok", pacote_id: "k19", pacote_status: "enviado", pacote_token: "demo-pacote-19", relatorio_id: "r19", relatorio_publicado: true, relatorio_token: "demo-relatorio-19", proposta_id: id(919), pecas: PRONTO, revisao_aprovada: true, contato_estado: "enviado", contato_canal: "whatsapp", contato_tipo: "primeiro", contato_criado_em: antes(130), contato_enviado_em: antes(120), canais: [canal(agora, "whatsapp", "enviado", 120, { entregueMin: 119, lidoMin: 100 })] }),
    L(20, { ...cli, nome: "Clínica Sorriso de Gente", tem_celular: false, tem_site: true, etapa: "atendimento", situacao: "andando", piloto_em: antes(180), triagem: "qualificado", pacote_id: "k20", pacote_status: "enviado", pacote_token: "demo-pacote-20", relatorio_id: "r20", relatorio_publicado: true, relatorio_token: "demo-relatorio-20", proposta_id: id(920), pecas: PRONTO, revisao_aprovada: true, contato_estado: "enviado", contato_canal: "email", contato_tipo: "primeiro", contato_criado_em: antes(190), contato_enviado_em: antes(180), canais: [canal(agora, "email", "enviado", 180)] }),
    L(21, { ...pad, nome: "Padaria Trigo & Sal", etapa: "site", situacao: "parado", motivo: "site novo na Prancheta", piloto_em: antes(52), triagem: "qualificado", whatsapp: "ok", pacote_id: "k21", pacote_em: antes(52), pacote_status: "aguardando_prancheta", prancheta: "pendente", prancheta_em: antes(52), relatorio_id: "r21", relatorio_publicado: true, relatorio_token: "demo-relatorio-21", pecas: { relatorio: "pronto", proposta: "pronto", demo: "pronto", site: "pronto", site_motivo: null } }),
    L(16, { ...aca, nome: "Fit & Forma", etapa: "proposta", situacao: "andando", motivo: "proposta em geração", piloto_em: antes(140), triagem: "qualificado", whatsapp: "ok", pacote_id: "k16", pacote_em: antes(140), relatorio_id: "r16", relatorio_publicado: true, relatorio_token: "demo-relatorio-16", pecas: { relatorio: "pronto", proposta: "gerando", demo: "pronto", site: "pronto", site_motivo: null } }),
  ];

  // `?demo=vivo`: a cada leitura dois leads andam uma etapa, para ver a transição acontecer
  const andou = (n: number, o: Partial<LeadBruto>) => { const i = leads.findIndex((l) => l.lead_id === id(n)); if (i >= 0) leads[i] = { ...leads[i], ...o }; };
  if (passo >= 1) andou(2, { whatsapp: "conferindo" });
  if (passo >= 2) andou(2, { whatsapp: "ok", etapa: "relatorio", situacao: "andando", motivo: "qualificado; relatório na fila", piloto_em: antes(0), triagem: "qualificado" });
  if (passo >= 3) andou(2, { etapa: "site", motivo: "site novo em geração", piloto_em: antes(0), pacote_id: "k2" });
  if (passo >= 4) andou(2, { etapa: "proposta", motivo: "proposta em geração", piloto_em: antes(0) });
  if (passo >= 2) andou(12, { contato_estado: "enviado", etapa: "atendimento", contato_enviado_em: antes(0), pacote_status: "enviado" });
  if (passo >= 3) andou(4, { whatsapp: "ok", etapa: "relatorio", situacao: "andando", motivo: "qualificado; relatório na fila", piloto_em: antes(0), triagem: "qualificado" });

  const comTempos = leads.map((l) => comInstantes(l, agora));
  return {
    topo: {
      agora: agora.toISOString(), ligado: true, pausado: variacao === "pausado", pausa_motivo: variacao === "pausado" ? "ponte_caiu" : null,
      teto_hoje: 8, vagas_hoje: 3, enviados_hoje: 4,
      proximo_envio_em: antes(-6), ciclo_em: antes(4), ponte_vista_em: antes(1), janela_aberta: true, envio_ligado: variacao !== "sem_envio",
    },
    leads: comTempos,
  };
}

export function demoAoVivo(agora: Date = new Date(), passo = 0, variacao: VariacaoDoTopo = "normal"): ModeloAoVivo {
  return modeloAoVivo(brutoDemoAoVivo(agora, passo, variacao), agora);
}

/** O "Piloto agora" do Hoje em `?demo=1`: o resumo do mesmo dado fictício. */
export function demoResumoAgora(agora: Date = new Date()): ResumoDoPiloto {
  return resumoDoPiloto(demoAoVivo(agora));
}

/**
 * Os instantes de entrada em cada etapa, fictícios mas coerentes, para o card de progresso do `?demo=1`. Contados PARA TRÁS a partir
 * de quando o lead entrou na etapa de agora (o `desde` que a tela já mostra), para a história de cada lead continuar a mesma: a etapa
 * de agora corre desde ali e as anteriores levaram os minutos de `MINUTOS_DA_ETAPA`. O lead nasce (captado_em) antes da primeira.
 */
const MINUTOS_DA_ETAPA = [1, 2, 12, 15, 10, 6, 22, 41]; // duração de: captado, análise, relatório, site, proposta, revisão, agendado, enviado
function comInstantes(l: LeadBruto, agora: Date): LeadBruto {
  const m = montarLead(l, agora);
  const idx = m.trilha.posicao - 1;
  if (idx < 1) return l;
  const em: number[] = []; // em[j] = entrada na etapa j (j >= 1)
  em[idx] = Date.parse(m.desde);
  for (let j = idx - 1; j >= 1; j--) em[j] = em[j + 1] - MINUTOS_DA_ETAPA[j] * 60_000;
  const iso = (j: number) => new Date(em[j]).toISOString();
  const tem = (j: number) => j <= idx;
  const siteDispensado = l.pecas?.site === "aguardando";
  const o: Partial<LeadBruto> = { captado_em: new Date(em[1] - MINUTOS_DA_ETAPA[0] * 60_000).toISOString() };
  if (tem(1)) o.verificacao_pedido_em = iso(1);
  if (tem(2)) o.triagem_em = iso(2);
  if (tem(3)) { o.relatorio_criado_em = iso(3); o.pecas_em = { relatorio: iso(3), site: null, demo: null, proposta: null }; }
  if (tem(4)) o.pecas_em = { ...(o.pecas_em ?? { relatorio: null, site: null, demo: null, proposta: null }), site: siteDispensado ? null : iso(4) };
  if (tem(5)) { o.proposta_criada_em = iso(5); o.pecas_em = { ...o.pecas_em!, proposta: iso(5), demo: iso(4) }; }
  if (tem(6)) { o.primeiro_contato_em = iso(6); o.contato_criado_em = l.contato_estado ? iso(6) : l.contato_criado_em; o.revisao_em = iso(6); }
  if (tem(7)) { o.primeiro_envio_em = iso(7); o.contato_enviado_em = iso(7); }
  if (tem(8)) o.resposta_em = iso(8);
  return { ...l, ...o };
}
