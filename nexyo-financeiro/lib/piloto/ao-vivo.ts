/**
 * Piloto ao vivo (/crm/piloto): o retorno da RPC `hub_piloto_ao_vivo` vira o modelo que a tela desenha. Puro de propósito
 * (sem banco, sem relógio global: o "agora" entra por parâmetro) para o teste fixar cada etapa e cada frase.
 *
 * POR QUE A ETAPA É DERIVADA AQUI. O banco guarda fatos soltos: a linha do piloto (`hub_piloto_leads`), o pacote, o
 * relatório, a revisão, o contato. A linha do piloto só nasce quando o ciclo marca o lead, e nunca diz "enviado" ou
 * "respondeu" (isso mora no contato e nas mensagens). Quem lê a tela quer UMA cadeia: captado, análise, relatório, site
 * novo, proposta, revisão, agendado, enviado, resposta. Esta função costura os fatos nessa cadeia, e o que não se sabe
 * fica como "pendente", nunca como "feito".
 *
 * NUNCA TELEFONE NEM E-MAIL: o modelo só tem o que a RPC devolve, e a RPC não devolve contato do lead.
 */

import { andamentoDoLead, avisoDoTopo, codigoDeDestrava, CONTEXTO_NORMAL, fraseDoDestrava, type AvisoDoTopo, type CodigoDestrava, type ContextoDoPiloto, type ItemDoAndamento } from "./progresso";
import { trilhaDoLead, type TrilhaDoLead } from "./trilha";

export type { AvisoDoTopo, CodigoDestrava, ContextoDoPiloto, ItemDoAndamento } from "./progresso";

export const CICLO_A_CADA_MIN = 10;
/** Lead "andando" sem mudar de etapa por mais que isto é tratado como parado na tela (o ciclo roda a cada 10 min). */
export const EMPERRADO_APOS_MIN = 90;

export const CADEIA = ["captado", "analise", "relatorio", "site", "proposta", "revisao", "agendado", "enviado", "resposta"] as const;
export type ChaveDaEtapa = (typeof CADEIA)[number];
export const ROTULO_DA_ETAPA: Record<ChaveDaEtapa, string> = {
  captado: "Captado", analise: "Análise", relatorio: "Relatório", site: "Site novo", proposta: "Proposta", revisao: "Revisão",
  agendado: "Agendado", enviado: "Enviado", resposta: "Resposta",
};

export type Tom = "ok" | "aviso" | "erro" | "neutro";
export type SituacaoDaTela = "andando" | "aguardando" | "parado" | "falhou" | "fila_do_dono" | "concluido" | "descartado" | "fora";
export const ROTULO_DA_SITUACAO: Record<SituacaoDaTela, { rotulo: string; tom: Tom }> = {
  andando: { rotulo: "Andando", tom: "neutro" },
  aguardando: { rotulo: "Na fila", tom: "neutro" },
  parado: { rotulo: "Parado", tom: "aviso" },
  falhou: { rotulo: "Falhou", tom: "erro" },
  fila_do_dono: { rotulo: "Na sua fila", tom: "erro" },
  concluido: { rotulo: "Respondeu", tom: "ok" },
  descartado: { rotulo: "Descartado", tom: "neutro" },
  fora: { rotulo: "Fora do piloto", tom: "neutro" },
};

// ---------- o que o RPC devolve (sem telefone nem e-mail) ----------

export type PecasBruto = {
  relatorio: string | null; proposta: string | null; demo: string | null; site: string | null; site_motivo: string | null;
  /** Migração 20270113: o status da etapa `mensagem` (Helena) e o tipo da etapa `demo` (`pecas_sem_site`). Só estados, nunca texto. */
  mensagem?: string | null; demo_tipo?: string | null;
  /** Migração 20270122: a CLASSE do erro da etapa `demo` do sem site (`sem_material` ou null), nunca o texto. */
  demo_classe?: string | null;
};
export type LeadBruto = {
  lead_id: string; nome: string | null; segmento: string | null; cidade: string | null; uf: string | null; stage_key: string | null;
  captado_em: string; tem_celular: boolean; tem_site: boolean; tem_rede: boolean; prospeccao_confiavel: boolean;
  whatsapp: "ok" | "sem" | "conferindo" | null; triagem: string | null;
  etapa: string | null; situacao: string | null; motivo: string | null; piloto_em: string | null; falhas: number;
  pacote_id: string | null; pacote_status: string | null; pacote_token: string | null; pacote_em: string | null;
  relatorio_id: string | null; proposta_id: string | null; pecas: PecasBruto | null;
  relatorio_token: string | null; relatorio_publicado: boolean | null; relatorio_em: string | null; proposta_status: string | null;
  revisao_aprovada: boolean | null; revisao_em: string | null;
  contato_canal: string | null; contato_tipo: string | null; contato_estado: string | null; contato_motivo: string | null;
  contato_criado_em: string | null; contato_enviado_em: string | null; agendado_para: string | null;
  /** O primeiro envio de QUALQUER contato do lead e o opt-out do lead ou de qualquer contato: o contato mais recente pode ser um seguimento sem envio. */
  primeiro_envio_em: string | null; optout: boolean;
  /** Instantes de cada etapa (migração 20261230); todos podem faltar. Só horas: nenhum contato do lead. */
  triagem_em: string | null; verificacao_em: string | null; verificacao_pedido_em: string | null; pacote_criado_em: string | null; relatorio_criado_em: string | null;
  proposta_criada_em: string | null; primeiro_contato_em: string | null; resposta_em: string | null;
  pecas_em: { relatorio: string | null; proposta: string | null; demo: string | null; site: string | null } | null;
  respondeu: boolean; conversa_id: string | null;
  /** Progresso (migração 20270110). Só códigos, estados e horas: nada de contato do lead, preço ou texto livre. */
  prancheta: "pendente" | "em_andamento" | null; prancheta_em: string | null;
  /** A CLASSE do erro do site (robots, tempo_esgotado, indisponivel, outro); o texto do erro nunca sai do banco. */
  site_erro: string | null;
  /** O 1º motivo da última revisão; o modelo só aceita os que casam uma lista conhecida. */
  revisao_motivo: string | null;
  canais: CanalBruto[];
};
export type CanalBruto = {
  canal: string; tipo: string | null; estado: string | null; enviado_em: string | null; entregue_em: string | null; lido_em: string | null; respondeu: boolean;
};
export type TopoBruto = {
  agora: string; ligado: boolean; pausado: boolean; pausa_motivo: string | null; teto_hoje: number | string; vagas_hoje: number | string;
  enviados_hoje: number | string; proximo_envio_em: string | null; ciclo_em: string | null; ponte_vista_em: string | null; janela_aberta: boolean;
  /** `false` = "só prepara, não envia" (hub_piloto_config.envio_ligado). */
  envio_ligado: boolean;
  /** O teto próprio do e-mail (hub_piloto_email_teto, 20270112). Ausente = banco sem a migração. */
  email_teto?: EmailTetoBruto | null;
};
type N = number | string;
export type EmailTetoBruto = {
  teto: N; vagas: N; usados: N; na_fila: N; plano_dia: N; plano_mes: N; uso_externo_dia: N; sobra_mes: N; dia: N; aquecimento: N | null; por_hora: N | null;
};
export type AoVivoBruto = { topo: TopoBruto; leads: LeadBruto[] };

// ---------- o que a tela desenha ----------

export type EstadoDoPasso = "feito" | "atual" | "pendente" | "pulado";
export type PassoDaCadeia = { chave: ChaveDaEtapa; rotulo: string; estado: EstadoDoPasso; nota: string | null };
export type LinksDoLead = { lead: string; relatorio: string | null; site: string | null; proposta: string | null; conversa: string | null };
export type LeadNoPiloto = {
  id: string; nome: string; busca: string | null; captadoEm: string;
  passos: PassoDaCadeia[]; etapa: ChaveDaEtapa; etapaRotulo: string;
  situacao: SituacaoDaTela; situacaoRotulo: string; tom: Tom; motivo: string | null;
  /** Desde quando está na etapa atual (ISO) e a frase "há 12 min". */
  desde: string; haQuanto: string; minutosNaEtapa: number;
  /** Parado, falhou, na fila do dono ou andando sem mexer há tempo demais: o filtro "só os parados". */
  parado: boolean; emperrado: boolean;
  canal: string | null; respondeu: boolean; links: LinksDoLead;
  /** O card de progresso: anel, etapas com o tempo de cada uma, subetapa e linha de valor (lib/piloto/trilha.ts). */
  trilha: TrilhaDoLead;
  /** O detalhe de site, demo, revisão e envio por canal, abaixo da cadeia de 9 etapas. */
  andamento: ItemDoAndamento[];
  /** Por que o lead parado parou e o que destrava: o código (lista fechada) e a frase fixa dele. Nulo para quem anda. */
  destravaCodigo: CodigoDestrava | null; destrava: string | null;
};
export type Contador = { chave: ChaveDaEtapa; rotulo: string; n: number };
export type TopoDoPiloto = {
  estado: "desligado" | "pausado" | "ligado"; estadoRotulo: string; pausaFrase: string | null;
  /** `enviadosHoje` saiu; `naFila` = agendados, enfileirados e DMs manuais do dia; `ocupadoHoje` = teto menos as vagas (enviados + na fila). */
  enviadosHoje: number; naFila: number; ocupadoHoje: number; tetoHoje: number; vagasHoje: number; tetoFrase: string; usoDoTeto: number;
  /** "e-mail: X de Y hoje (plano Z/dia, aquecimento dia N)": X = saídos + agendados. Nulo sem o dado do banco. */
  emailFrase: string | null;
  proximaRodada: { frase: string; atrasada: boolean }; janela: { aberta: boolean; frase: string; abre: string | null };
  novosHoje: number; total: number;
  /** `false` = só prepara, não envia. E o aviso (pausa ou envio desligado) que a tela mostra acima dos cards. */
  envioLigado: boolean; aviso: AvisoDoTopo | null;
};
/** Quem não está no funil: o lead que o ciclo deixou fora da regra e o que o dono ou o próprio lead descartou. Contados à parte. */
export type ForaDoFunil = { fora: number; descartado: number };
export type ModeloAoVivo = { topo: TopoDoPiloto; contadores: Contador[]; foraDoFunil: ForaDoFunil; leads: LeadNoPiloto[]; buscas: string[]; naFilaDoDono: number };

/** "Fora do piloto" e "Descartado" não andam na cadeia: não entram na contagem das etapas. */
export const forasDoFunil = (l: Pick<LeadNoPiloto, "situacao">) => l.situacao === "fora" || l.situacao === "descartado";
export const pluralDe = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// ---------- frases ----------

const FUSO = "America/Sao_Paulo";
const num = (v: number | string | null | undefined) => { const n = typeof v === "string" ? Number(v) : v; return typeof n === "number" && Number.isFinite(n) ? n : 0; };
const MILHAR = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

function fraseDoEmail(e: EmailTetoBruto | null | undefined): string | null {
  if (!e || typeof e !== "object") return null;
  const ocupado = num(e.usados) + num(e.na_fila);
  return `e-mail: ${MILHAR.format(ocupado)} de ${MILHAR.format(num(e.teto))} hoje (plano ${MILHAR.format(num(e.plano_dia))}/dia, aquecimento dia ${MILHAR.format(Math.max(1, num(e.dia)))})`;
}
const ms = (v: string | null | undefined): number | null => { if (!v) return null; const t = Date.parse(v); return Number.isFinite(t) ? t : null; };

/** "agora", "há 12 min", "há 3 h", "há 2 dias". Futuro (relógio do banco adiantado) vira "agora". */
export function haQuanto(de: string | null | undefined, agora: Date): string {
  const t = ms(de);
  if (t === null) return "sem registro";
  const min = Math.floor((agora.getTime() - t) / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "há 1 dia" : `há ${d} dias`;
}

const humanizar = (c: string) => { const t = c.replace(/[_:]+/g, " ").trim(); return t ? t[0].toUpperCase() + t.slice(1) : t; };

/** Códigos que o piloto grava em `motivo` (contato, fila, pacote) traduzidos para quem não sabe o que é um batimento. */
const MOTIVOS: Record<string, string> = {
  sem_whatsapp: "O número não tem WhatsApp.", numero_invalido: "O número não é válido.",
  aguardando_resposta_48h: "Já houve contato nas últimas 48 h; espera a resposta.", janela_expirou: "A janela de envio fechou antes de sair.",
  cadastro_mudou: "O cadastro do lead mudou depois de agendado.", piloto_pausado: "O piloto estava pausado.",
  optout: "O lead pediu para não ser contatado.", humano_respondeu: "Uma pessoa já assumiu a conversa.", incerto: "A entrega ficou incerta.",
  nao_contatar: "O lead pediu para não ser contatado.", ja_contatado: "Esse número já foi contatado em outro cadastro.", backlog: "Está no backlog das campanhas antigas.",
};
const frase = (c: string | null | undefined): string | null => (c ? MOTIVOS[c] ?? (c.includes(" ") ? c : humanizar(c)) : null);

const CANAIS: Record<string, string> = { whatsapp: "WhatsApp", email: "E-mail", instagram: "Instagram", linkedin: "LinkedIn" };
const canalRotulo = (c: string | null) => (c ? CANAIS[c] ?? humanizar(c) : null);

// ---------- uma etapa por lead ----------

type Ponto = { chave: ChaveDaEtapa; situacao: SituacaoDaTela; motivo: string | null; desde: string | null };

/**
 * `mensagem` é "o texto está sendo escrito, revisado e agendado": ENQUANTO NÃO HÁ CONTATO ele é a revisão, e só vira
 * "agendado" quando o contato existe (isso vem do contato, não daqui). `atendimento` é o lead já abordado: "enviado".
 */
const ETAPA_DO_PILOTO: Record<string, ChaveDaEtapa> = {
  analise: "analise", relatorio: "relatorio", site: "site", proposta: "proposta", revisao: "revisao", mensagem: "revisao", atendimento: "enviado",
};
/**
 * O ciclo marca `analise/parado` tanto o lead que ESPERA algo (conferência do WhatsApp, triagem que falhou, volta na próxima
 * rodada) quanto o que NÃO SEGUE (sem celular, sem site ou rede, sem necessidade medida): o segundo não está emperrado, está
 * fora da regra do piloto. Misturar os dois enche o filtro "só os parados" de gente que nunca vai andar; aqui eles se separam
 * pela frase que o próprio ciclo grava (`porQueNaoAvalia`).
 */
const FORA_DA_REGRA = /^(fora do piloto|sem necessidade)/i;

const SITUACAO_DO_PILOTO: Record<string, SituacaoDaTela> = {
  andando: "andando", parado: "parado", falhou: "falhou", fila_do_dono: "fila_do_dono", concluido: "concluido", descartado: "descartado",
};

/** O site novo não se aplica quando o pacote disse `aguardando` (lead não elegível): o passo é pulado, não pendente. */
const siteDispensado = (l: LeadBruto) => l.pecas?.site === "aguardando";

/** A peça `site` do pacote ainda não terminou (nem foi dispensada): quem decide o rótulo é a etapa do pacote. */
const naoTerminou = (st: string | null | undefined) => st !== "pronto";

/**
 * Lead com pacote e SEM linha do piloto: a etapa sai das peças, na ordem do dono (relatório, site novo, proposta, revisão).
 * Peça que falhou vira "Falhou" na etapa dela; peça ainda em geração é "andando" na etapa dela, não na seguinte.
 */
function etapaDoPacote(l: LeadBruto): Ponto {
  const e = l.pecas;
  const desde = l.pacote_em;
  if (l.revisao_aprovada === true) return { chave: "revisao", situacao: "andando", motivo: "Revisão aprovada; falta agendar a mensagem.", desde: l.revisao_em ?? desde };
  if (e?.relatorio !== "pronto") {
    return e?.relatorio === "falhou"
      ? { chave: "relatorio", situacao: "falhou", motivo: "O relatório falhou.", desde }
      : { chave: "relatorio", situacao: "andando", motivo: "Relatório em geração.", desde };
  }
  if (!siteDispensado(l) && naoTerminou(e.site)) {
    if (e.site === "falhou" || (e.demo === "falhou" && e.site !== "gerando")) return { chave: "site", situacao: "falhou", motivo: "O site novo falhou.", desde };
    return { chave: "site", situacao: "andando", motivo: "Site novo em geração.", desde };
  }
  if (e.proposta === "falhou") return { chave: "proposta", situacao: "falhou", motivo: "A proposta falhou.", desde };
  if (e.proposta !== "pronto") return { chave: "proposta", situacao: "andando", motivo: "Proposta em geração.", desde };
  return { chave: "revisao", situacao: "andando", motivo: "Na fila da revisão.", desde };
}

/**
 * Onde o lead está na cadeia, com a situação e o motivo. Ordem de precedência (a mais avançada vence): resposta, envio,
 * agendamento, e só então a linha do piloto e o pacote. Lead sem linha do piloto e sem pacote ainda está no começo:
 * "captado" (esperando a análise) ou "análise" (conferindo o WhatsApp).
 *
 * O contato mais recente pode ser um SEGUIMENTO ainda sem envio, e por isso "já enviado" olha o primeiro envio de qualquer
 * contato (`primeiro_envio_em`), nunca só o mais recente; senão quem respondeu voltaria a "Agendado". E quem pediu para parar,
 * ou foi descartado pelo dono, fica "Descartado" em qualquer etapa, não "Enviado · Andando".
 */
function ondeEsta(l: LeadBruto): Ponto {
  const p = ondeEstaSemOptout(l);
  const descartado = l.optout || l.situacao === "descartado";
  const jaAbordado = l.respondeu || l.primeiro_envio_em !== null || l.contato_estado === "enviado";
  if (descartado && (jaAbordado || l.optout)) {
    return { ...p, situacao: "descartado", motivo: l.optout ? "O lead pediu para não ser contatado." : p.motivo ?? "Descartado pelo dono." };
  }
  // o passo "atual" nunca cai num site dispensado: a cadeia anda para a proposta
  if (p.chave === "site" && siteDispensado(l)) return { ...p, chave: "proposta" };
  return p;
}

function ondeEstaSemOptout(l: LeadBruto): Ponto {
  const estado = l.contato_estado;
  const doPiloto = l.situacao ? SITUACAO_DO_PILOTO[l.situacao] ?? "andando" : null;
  const motivoPiloto = l.motivo;
  const enviouAlgum = l.primeiro_envio_em !== null || estado === "enviado";
  const desdeEnvio = l.primeiro_envio_em ?? l.contato_enviado_em ?? l.contato_criado_em;
  const seguimento = l.contato_tipo === "seguimento" ? l.contato_estado : null;

  if (l.respondeu) return { chave: "resposta", situacao: "concluido", motivo: "O lead respondeu.", desde: desdeEnvio ?? l.piloto_em };
  if (enviouAlgum) {
    const base = `Enviado por ${canalRotulo(l.contato_canal) ?? "um canal"}; espera a resposta.`;
    const extra = seguimento === "agendado" || seguimento === "enfileirado" ? " Seguimento agendado."
      : seguimento === "falhou" ? ` O seguimento falhou: ${frase(l.contato_motivo) ?? "sem motivo informado"}`
      : "";
    return { chave: "enviado", situacao: "andando", motivo: `${base}${extra}`, desde: desdeEnvio };
  }
  if (estado === "aguardando_manual") {
    return { chave: "agendado", situacao: "fila_do_dono", motivo: `Pronto para você enviar à mão pelo ${canalRotulo(l.contato_canal) ?? "canal"}.`, desde: l.contato_criado_em };
  }
  if (estado === "agendado" || estado === "enfileirado") {
    return { chave: "agendado", situacao: doPiloto === "fila_do_dono" ? "fila_do_dono" : "andando",
      motivo: estado === "enfileirado" ? "Na fila da ponte; sai no próximo intervalo." : "Texto revisado e agendado; espera a janela e o intervalo.", desde: l.contato_criado_em };
  }
  if (estado === "falhou") {
    return { chave: "agendado", situacao: "falhou", motivo: frase(l.contato_motivo) ?? "O envio falhou.", desde: l.contato_criado_em };
  }

  // 20270125: sem material público, a Prancheta pula o lead sozinha (pacote `falhou`, site `pulado`); sai do funil e só
  // conta no relatório. Vem antes da linha do piloto, que ainda diria "site · andando".
  if (l.pacote_id && l.pacote_status === "falhou" && l.pecas?.site === "pulado") {
    return { chave: "site", situacao: "descartado", motivo: "Pulado: sem material público para uma página completa (só conta no relatório).", desde: l.pacote_em };
  }

  if (l.etapa) {
    const conhecida = ETAPA_DO_PILOTO[l.etapa];
    if (!conhecida) {
      return { chave: "analise", situacao: "parado", motivo: `O piloto está numa etapa que este painel não conhece (${l.etapa}).`, desde: l.piloto_em };
    }
    let situacao = doPiloto ?? "andando";
    if (conhecida === "analise" && situacao === "parado" && motivoPiloto && FORA_DA_REGRA.test(motivoPiloto)) situacao = "fora";
    // "atendimento" sem contato nem resposta no banco: o lead já foi abordado; segue como "enviado"
    return { chave: conhecida, situacao, motivo: motivoPiloto, desde: l.piloto_em };
  }

  // sem linha do piloto: lê o pacote e a triagem
  if (l.pacote_id) return etapaDoPacote(l);
  if (l.whatsapp === "sem") return { chave: "analise", situacao: "parado", motivo: "O número não tem WhatsApp.", desde: l.captado_em };
  if (l.whatsapp === "conferindo") return { chave: "analise", situacao: "andando", motivo: "Conferindo o WhatsApp pela ponte.", desde: l.captado_em };
  if (l.triagem === "qualificado") return { chave: "relatorio", situacao: "andando", motivo: "Qualificado; relatório na fila.", desde: l.captado_em };
  if (l.triagem) return { chave: "analise", situacao: "parado", motivo: `Triagem: ${humanizar(l.triagem).toLowerCase()}.`, desde: l.captado_em };
  return { chave: "captado", situacao: "aguardando", motivo: l.tem_celular ? "Espera a análise do ciclo." : "Sem celular público; a análise decide o caminho.", desde: l.captado_em };
}

/** Cada passo da cadeia: feito até a etapa atual, o site novo pulado quando o lead não é elegível, o resto pendente. */
function passosDe(l: LeadBruto, atual: ChaveDaEtapa, situacao: SituacaoDaTela): PassoDaCadeia[] {
  const i = CADEIA.indexOf(atual);
  return CADEIA.map((chave, k): PassoDaCadeia => {
    const rotulo = ROTULO_DA_ETAPA[chave];
    if (chave === "site" && siteDispensado(l) && k !== i) return { chave, rotulo, estado: "pulado", nota: l.pecas?.site_motivo ?? "Lead sem site novo a propor." };
    if (k < i) return { chave, rotulo, estado: "feito", nota: null };
    if (k === i) return { chave, rotulo, estado: situacao === "concluido" ? "feito" : "atual", nota: null };
    return { chave, rotulo, estado: "pendente", nota: null };
  });
}

function linksDe(l: LeadBruto): LinksDoLead {
  const token = (t: string | null) => (t ? encodeURIComponent(t) : null);
  const relatorio = l.relatorio_publicado && l.relatorio_token ? `/r/${token(l.relatorio_token)}` : l.relatorio_id ? `/crm/leads/${l.lead_id}/relatorio` : null;
  const site = l.pecas?.site === "pronto" && l.pacote_token && (l.pacote_status === "pronto" || l.pacote_status === "enviado") ? `/p/${token(l.pacote_token)}/site` : null;
  const proposta = l.proposta_id ? `/crm/propostas/${l.proposta_id}` : null;
  const conversa = l.conversa_id ? `/crm/conversas/${l.conversa_id}` : null;
  return { lead: `/crm/leads/${l.lead_id}`, relatorio, site, proposta, conversa };
}

const buscaDe = (l: LeadBruto): string | null => {
  const lugar = [l.cidade?.trim(), l.uf?.trim()].filter(Boolean).join("/");
  return [l.segmento?.trim(), lugar].filter(Boolean).join(" · ") || null;
};

export function montarLead(l: LeadBruto, agora: Date, contexto: ContextoDoPiloto = CONTEXTO_NORMAL): LeadNoPiloto {
  const p = ondeEsta(l);
  const desde = p.desde ?? l.captado_em;
  const minutos = Math.max(0, Math.floor((agora.getTime() - (ms(desde) ?? agora.getTime())) / 60_000));
  // "emperrado": diz que anda mas não mexe há tempo demais. Captado/na fila não conta: espera o ciclo, que é de 10 em 10 min
  // e tem teto de chamadas por rodada; já enviado espera a resposta do lead, o que pode levar dias.
  const emperrado = p.situacao === "andando" && p.chave !== "captado" && p.chave !== "enviado" && minutos > EMPERRADO_APOS_MIN;
  const info = ROTULO_DA_SITUACAO[p.situacao];
  const passos = passosDe(l, p.chave, p.situacao);
  const parado = p.situacao === "parado" || p.situacao === "falhou" || p.situacao === "fila_do_dono" || emperrado;
  const destravaCodigo = codigoDeDestrava(l, { etapa: p.chave, situacao: p.situacao, parado, emperrado }, contexto, agora);
  return {
    id: l.lead_id, nome: l.nome?.trim() || "Lead sem nome", busca: buscaDe(l), captadoEm: l.captado_em,
    passos, etapa: p.chave, etapaRotulo: ROTULO_DA_ETAPA[p.chave],
    situacao: p.situacao, situacaoRotulo: emperrado ? "Sem andar" : info.rotulo, tom: emperrado ? "aviso" : info.tom,
    motivo: emperrado ? `Sem mudar de etapa ${haQuanto(desde, agora)}.${p.motivo ? ` Última nota: ${p.motivo}.` : ""}` : p.motivo,
    desde, haQuanto: haQuanto(desde, agora), minutosNaEtapa: minutos,
    parado, emperrado,
    canal: canalRotulo(l.contato_canal), respondeu: l.respondeu, links: linksDe(l),
    trilha: trilhaDoLead(l, passos, p.chave, p.situacao, p.motivo),
    andamento: andamentoDoLead(l), destravaCodigo, destrava: destravaCodigo ? fraseDoDestrava(destravaCodigo, l) : null,
  };
}

// ---------- janela da ponte e próxima rodada ----------

const partes = (d: Date) => {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: FUSO, weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(d);
  const g = (t: string) => f.find((x) => x.type === t)?.value ?? "";
  return { dia: g("weekday"), h: Number(g("hour")), m: Number(g("minute")) };
};
/** A janela da ponte: todo dia, 9h às 19h (America/Sao_Paulo; sábado e domingo também, dono 28/11). Fechada, diz quando abre. */
export function fraseDaJanela(aberta: boolean, agora: Date): { aberta: boolean; frase: string; abre: string | null } {
  const JANELA = "todo dia, 9h às 19h";
  if (aberta) return { aberta: true, frase: `Aberta agora (${JANELA})`, abre: null };
  if (partes(agora).h < 9) return { aberta: false, frase: `Fechada. Abre hoje às 9h (${JANELA})`, abre: "Abre hoje às 9h" };
  // depois das 19h: amanhã, qualquer que seja o dia
  const abre = "Abre amanhã às 9h";
  return { aberta: false, frase: `Fechada. ${abre} (${JANELA})`, abre };
}

export function proximaRodada(cicloEm: string | null, agora: Date): { frase: string; atrasada: boolean } {
  const t = ms(cicloEm);
  if (t === null) return { frase: "Ainda não rodou", atrasada: false };
  const proxima = t + CICLO_A_CADA_MIN * 60_000;
  const falta = Math.ceil((proxima - agora.getTime()) / 60_000);
  if (falta > 0) return { frase: `em ${falta} min (última ${haQuanto(cicloEm, agora)})`, atrasada: false };
  // passou da hora: o cron pode estar só um pouco atrasado; com 15 min de folga, é atraso de verdade
  const atraso = Math.floor((agora.getTime() - proxima) / 60_000);
  return atraso > 15 ? { frase: `Atrasada: a última rodada foi ${haQuanto(cicloEm, agora)}`, atrasada: true } : { frase: "a qualquer momento", atrasada: false };
}

const diaSP = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: FUSO }).format(d);

// ---------- o modelo inteiro ----------

export function modeloAoVivo(bruto: AoVivoBruto, agora: Date): ModeloAoVivo {
  const t = bruto.topo;
  const ligado = t.ligado === true;
  const estado: TopoDoPiloto["estado"] = !ligado ? "desligado" : t.pausado ? "pausado" : "ligado";
  const envioLigado = t.envio_ligado !== false;
  const leads = bruto.leads.map((l) => montarLead(l, agora, { estado, envioLigado }));
  const aviso = avisoDoTopo({ ligado, pausado: t.pausado === true, pausa_motivo: t.pausa_motivo, envio_ligado: envioLigado });
  const teto = num(t.teto_hoje);
  const enviados = num(t.enviados_hoje);
  const vagas = num(t.vagas_hoje);
  const hoje = diaSP(agora);
  const noFunil = leads.filter((l) => !forasDoFunil(l));
  const contadores: Contador[] = CADEIA.map((chave) => ({ chave, rotulo: ROTULO_DA_ETAPA[chave], n: noFunil.filter((l) => l.etapa === chave).length }));
  const foraDoFunil: ForaDoFunil = { fora: leads.filter((l) => l.situacao === "fora").length, descartado: leads.filter((l) => l.situacao === "descartado").length };
  // o teto tem duas réguas: o que já SAIU hoje e o que está reservado (agendado, na fila da ponte, DM manual). As vagas descontam as duas.
  const ocupado = teto > 0 ? Math.min(teto, Math.max(enviados, teto - vagas)) : 0;
  const naFila = Math.max(0, ocupado - enviados);
  const buscas = [...new Set(leads.map((l) => l.busca).filter((b): b is string => !!b))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return {
    topo: {
      estado, estadoRotulo: estado === "ligado" ? "Piloto ligado" : estado === "pausado" ? "Piloto pausado" : "Piloto desligado",
      pausaFrase: estado === "pausado" ? aviso?.titulo ?? "Pausado." : null, // o título vem da lista fechada de pausas: o código do banco nunca vira texto
      enviadosHoje: enviados, naFila, ocupadoHoje: ocupado, tetoHoje: teto, vagasHoje: vagas,
      tetoFrase: teto > 0 ? `${pluralDe(enviados, "enviado", "enviados")} · ${naFila} na fila · ${pluralDe(vagas, "vaga", "vagas")}` : "Sem teto hoje (ponte fora ou piloto sem configuração)",
      usoDoTeto: teto > 0 ? Math.min(1, ocupado / teto) : 0,
      emailFrase: fraseDoEmail(t.email_teto),
      proximaRodada: ligado ? proximaRodada(t.ciclo_em, agora) : { frase: "Piloto desligado", atrasada: false },
      janela: fraseDaJanela(t.janela_aberta === true, agora),
      novosHoje: leads.filter((l) => diaSP(new Date(l.captadoEm)) === hoje).length, total: leads.length,
      envioLigado, aviso,
    },
    contadores, foraDoFunil, leads, buscas, naFilaDoDono: leads.filter((l) => l.situacao === "fila_do_dono").length,
  };
}

// ---------- filtros ----------

export type FiltroSituacao = "todas" | SituacaoDaTela;
export type FiltrosAoVivo = { etapa: ChaveDaEtapa | "todas"; situacao: FiltroSituacao; busca: string | "todas"; soParados: boolean };
export const FILTROS_VAZIOS: FiltrosAoVivo = { etapa: "todas", situacao: "todas", busca: "todas", soParados: false };

export function filtrar(leads: LeadNoPiloto[], f: FiltrosAoVivo): LeadNoPiloto[] {
  // o número de uma etapa no funil é o tamanho da lista dela: quem está fora do funil só aparece por "todas" ou pela situação própria
  const pedeEtapa = f.etapa !== "todas";
  return leads.filter((l) =>
    (!pedeEtapa || f.situacao !== "todas" || !forasDoFunil(l)) &&
    (f.etapa === "todas" || l.etapa === f.etapa) &&
    (f.situacao === "todas" || l.situacao === f.situacao) &&
    (f.busca === "todas" || l.busca === f.busca) &&
    (!f.soParados || l.parado));
}

/** Quais leads mudaram de etapa entre duas leituras (para a animação da transição). Lead novo na lista não conta. */
export function quemMudou(antes: Map<string, ChaveDaEtapa>, leads: LeadNoPiloto[]): Set<string> {
  const r = new Set<string>();
  for (const l of leads) { const a = antes.get(l.id); if (a && a !== l.etapa) r.add(l.id); }
  return r;
}

/** Na sua fila primeiro (é onde só o dono destrava), depois o que falhou ou parou, depois o resto pelo movimento mais recente. */
export function ordenar(leads: LeadNoPiloto[]): LeadNoPiloto[] {
  const peso = (l: LeadNoPiloto) => (l.situacao === "fila_do_dono" ? 0 : l.situacao === "falhou" ? 1 : l.parado ? 2 : 3);
  return [...leads].sort((a, b) => peso(a) - peso(b) || (ms(b.desde) ?? 0) - (ms(a.desde) ?? 0) || a.id.localeCompare(b.id));
}

// ---------- o resumo do Hoje ("Piloto agora") ----------

/** `maisAntigoMin`: há quantos minutos o lead que está há mais tempo nesta etapa entrou nela (nulo se a etapa está vazia). */
export type EtapaDoResumo = { chave: ChaveDaEtapa; rotulo: string; n: number; href: string; maisAntigoMin: number | null };
export type ResumoDoPiloto = {
  topo: TopoDoPiloto;
  etapas: EtapaDoResumo[];
  total: number;
  /** Fora do funil (não entram em `etapas`), contados à parte, cada um com o link da tela filtrada pela situação. */
  foraDoFunil: { fora: number; descartado: number; hrefFora: string; hrefDescartado: string };
  parados: { n: number; naFilaDoDono: number; principal: { frase: string; n: number } | null; href: string };
};

/** A frase que agrupa os parados: o motivo escrito, ou, para quem só envelheceu na etapa, "sem andar na etapa X" (o tempo muda a cada leitura e não agruparia). */
const motivoDoParado = (l: LeadNoPiloto): string => {
  const base = l.emperrado ? `Sem andar na etapa ${l.etapaRotulo} há mais de ${EMPERRADO_APOS_MIN} min` : l.motivo?.trim() || `${l.situacaoRotulo} na etapa ${l.etapaRotulo}`;
  const limpa = base.replace(/[.\s]+$/, "");
  return limpa.length > 90 ? `${limpa.slice(0, 87).trimEnd()}…` : limpa;
};

/**
 * O que o Hoje mostra do piloto, tirado do MESMO modelo da tela /crm/piloto (uma leitura só, a RPC que já existe): a contagem por
 * etapa, onde está parado e o motivo que mais se repete, o teto do dia, a próxima rodada e a janela. É pequeno de propósito: vai
 * ao navegador de 15 em 15 s, e a lista inteira de leads não precisa ir. Cada etapa traz o link da tela já filtrada nela.
 */
/** Os minutos na etapa pela mesma régua do card (a entrada derivada da trilha), para o Hoje e o card não divergirem. */
const minutosDaEntrada = (l: LeadNoPiloto): number => {
  const a = l.trilha.atualDesde ? ms(l.trilha.atualDesde) : null;
  const d = ms(l.desde);
  return a !== null && d !== null ? Math.max(0, l.minutosNaEtapa + Math.round((d - a) / 60_000)) : l.minutosNaEtapa;
};
export function resumoDoPiloto(m: ModeloAoVivo): ResumoDoPiloto {
  const parados = m.leads.filter((l) => l.parado);
  const porMotivo = new Map<string, number>();
  for (const l of parados) { const k = motivoDoParado(l); porMotivo.set(k, (porMotivo.get(k) ?? 0) + 1); }
  const [frase, n] = [...porMotivo.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"))[0] ?? [null, 0];
  return {
    topo: m.topo,
    total: m.topo.total,
    foraDoFunil: { ...m.foraDoFunil, hrefFora: "/crm/piloto?situacao=fora", hrefDescartado: "/crm/piloto?situacao=descartado" },
    etapas: m.contadores.map((c) => {
      const minutos = m.leads.filter((l) => l.etapa === c.chave && !forasDoFunil(l) && l.situacao !== "concluido").map(minutosDaEntrada);
      return { chave: c.chave, rotulo: c.rotulo, n: c.n, href: `/crm/piloto?etapa=${c.chave}`, maisAntigoMin: minutos.length ? Math.max(...minutos) : null };
    }),
    parados: {
      n: parados.length, naFilaDoDono: m.naFilaDoDono,
      principal: frase ? { frase: frase[0].toUpperCase() + frase.slice(1), n } : null,
      href: "/crm/piloto?parados=1",
    },
  };
}

/** Os filtros que o link do Hoje leva (`?etapa=`, `?situacao=`, `?parados=1`); valor que não existe é ignorado, nunca estoura. */
export function filtrosDaUrl(sp: Record<string, string | string[] | undefined>): FiltrosAoVivo {
  const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const etapa = um(sp.etapa);
  const situacao = um(sp.situacao);
  return {
    etapa: (CADEIA as readonly string[]).includes(etapa ?? "") ? (etapa as ChaveDaEtapa) : "todas",
    situacao: Object.keys(ROTULO_DA_SITUACAO).includes(situacao ?? "") ? (situacao as SituacaoDaTela) : "todas",
    busca: "todas",
    soParados: um(sp.parados) === "1",
  };
}
