/**
 * O progresso de cada lead no /crm/piloto (spec 2026-11-24-hub-progresso-do-lead): o ANDAMENTO por peça e por canal, o
 * "o que destrava" do lead parado e o aviso do topo. Puro de propósito (sem banco, sem relógio global).
 *
 * REGRA DE PRIVACIDADE, o porquê de tudo ser enum. O que o banco devolve de "texto" aqui (o motivo da revisora, o erro do
 * site, o estado do contato, o motivo da pausa) pode, em tese, carregar um pedaço de dado do lead. Por isso NENHUMA frase
 * deste arquivo é montada com texto vindo do banco: cada valor é primeiro reduzido a um código de uma lista fechada
 * (o que não casa vira "outro") e só o código é traduzido, por um mapa de frases escritas aqui. Telefone, e-mail, preço e
 * texto livre do lead não têm por onde entrar no modelo.
 */

import type { ChaveDaEtapa, LeadBruto, SituacaoDaTela, Tom } from "./ao-vivo";
import { frasesDaPausa } from "./painel";

const ms = (v: string | null | undefined): number | null => { if (!v) return null; const t = Date.parse(v); return Number.isFinite(t) ? t : null; };

/** Pedido da Prancheta parado na fila há mais que isto: o programa dela no Mac não está pegando. */
export const PRANCHETA_PARADA_APOS_MIN = 30;

// ---------- motivo da revisora: lista fechada ----------

export const MOTIVOS_DA_REVISAO = [
  "mensagem_vazia", "dado_pessoal_na_mensagem", "cita_preco", "link_fora_do_hub", "dado_pessoal_na_peca", "proposta_com_valor", "sem_motivo", "outro",
] as const;
export type MotivoDaRevisao = (typeof MOTIVOS_DA_REVISAO)[number];

const FRASE_DO_MOTIVO: Record<MotivoDaRevisao, string> = {
  mensagem_vazia: "a mensagem veio vazia",
  dado_pessoal_na_mensagem: "a mensagem tem telefone ou e-mail",
  cita_preco: "a mensagem cita preço",
  link_fora_do_hub: "a mensagem tem um link de fora do Hub",
  dado_pessoal_na_peca: "uma peça do pacote tem telefone ou e-mail",
  proposta_com_valor: "a proposta veio com valor preenchido",
  sem_motivo: "a revisora não deu o motivo",
  outro: "a revisora apontou um problema no texto",
};

/**
 * O banco já classifica o motivo e devolve só o código (`hub_piloto_ao_vivo`, como o `site_erro`): aqui o código é conferido
 * contra a lista fechada e o que não for um deles vira "outro". Texto cru (URL, telefone, texto livre da revisora) nunca passa.
 */
export function motivoDaRevisao(codigo: string | null | undefined): MotivoDaRevisao {
  return (MOTIVOS_DA_REVISAO as readonly string[]).includes(codigo ?? "") ? (codigo as MotivoDaRevisao) : "outro";
}

// ---------- erro do site: classe fechada ----------

export const CLASSES_DO_ERRO_DO_SITE = ["robots", "tempo_esgotado", "indisponivel", "outro"] as const;
export type ClasseDoErroDoSite = (typeof CLASSES_DO_ERRO_DO_SITE)[number];
export const classeDoErroDoSite = (v: string | null | undefined): ClasseDoErroDoSite | null =>
  !v ? null : (CLASSES_DO_ERRO_DO_SITE as readonly string[]).includes(v) ? (v as ClasseDoErroDoSite) : "outro";

const FRASE_DO_ERRO_DO_SITE: Record<ClasseDoErroDoSite, string> = {
  robots: "O site do lead não deixa ser lido (robots.txt).",
  tempo_esgotado: "O site do lead demorou demais para responder.",
  indisponivel: "O site do lead estava fora do ar.",
  outro: "Deu erro ao montar o site novo.",
};

// ---------- andamento ----------

export const ESTADOS_DO_ANDAMENTO = [
  "prancheta_na_fila", "prancheta_trabalhando", "site_gerando", "site_pronto", "site_revisar_a_mao", "sem_site_revisar_a_mao", "sem_site_sem_material", "site_sem_material", "sem_site_na_fila", "site_apos_resposta", "sem_site_apos_resposta", "mensagem_revisar_a_mao", "site_dispensado", "site_falhou",
  "demo_gerando", "demo_pronta", "demo_falhou", "demo_dispensada",
  "revisao_aprovada", "revisao_reprovada",
  "agendado", "na_fila", "enviado_sem_aviso", "enviado", "entregue", "lido", "respondeu", "aguardando_envio_assistido", "envio_falhou", "envio_cancelado",
] as const;
export type EstadoDoAndamento = (typeof ESTADOS_DO_ANDAMENTO)[number];
export type ChaveDoAndamento = "site" | "demo" | "mensagem" | "revisao" | "envio_whatsapp" | "envio_email" | "envio_instagram" | "envio_linkedin";
export type ItemDoAndamento = {
  chave: ChaveDoAndamento; rotulo: string; estado: EstadoDoAndamento; frase: string; tom: Tom;
  /** Só na revisão reprovada: o motivo reduzido à lista conhecida. */
  motivo: MotivoDaRevisao | null;
  /** Só nos itens de envio: os instantes (ISO) que o banco já tem. Nulo nos demais. Nada de contato, só hora. */
  horarios: { enviadoEm: string | null; entregueEm: string | null; lidoEm: string | null } | null;
};

const TEXTO_DO_ESTADO: Record<EstadoDoAndamento, { frase: string; tom: Tom }> = {
  prancheta_na_fila: { frase: "Na fila da Prancheta, esperando ela pegar o site.", tom: "aviso" },
  prancheta_trabalhando: { frase: "A Prancheta está montando o site agora.", tom: "aviso" },
  site_gerando: { frase: "O site novo está sendo montado.", tom: "aviso" },
  site_pronto: { frase: "Site novo pronto.", tom: "ok" },
  site_revisar_a_mao: { frase: "A Prancheta não aprovou o site: ele precisa ser refeito à mão.", tom: "erro" },
  sem_site_revisar_a_mao: { frase: "As páginas do lead sem site não foram aprovadas: refaça no quadro de pacotes.", tom: "erro" },
  site_sem_material: { frase: "O site atual não tem material público suficiente para uma página completa: o lead foi pulado e só conta no relatório.", tom: "neutro" },
  sem_site_sem_material: { frase: "A bio do lead sem site não tem material real suficiente para as páginas: fica para a abordagem manual do dono.", tom: "aviso" },
  sem_site_na_fila: { frase: "As páginas do lead sem site esperam a direção de design (na fila do Mac).", tom: "aviso" },
  site_apos_resposta: { frase: "Site depois da resposta: a primeira mensagem leva só o relatório, e a Prancheta faz o site quando o lead responder.", tom: "neutro" },
  sem_site_apos_resposta: { frase: "Páginas depois da resposta: a Prancheta faz as páginas do lead sem site quando ele responder.", tom: "neutro" },
  mensagem_revisar_a_mao: { frase: "A Helena não escreveu um texto aprovado para este lead: a mensagem precisa ser refeita pela atendente.", tom: "erro" },
  site_dispensado: { frase: "Este lead não recebe site novo.", tom: "neutro" },
  site_falhou: { frase: "O site novo falhou.", tom: "erro" },
  demo_gerando: { frase: "A demonstração está sendo gerada.", tom: "aviso" },
  demo_pronta: { frase: "Demonstração pronta.", tom: "ok" },
  demo_falhou: { frase: "A demonstração falhou.", tom: "erro" },
  demo_dispensada: { frase: "Este lead não recebe demonstração.", tom: "neutro" },
  revisao_aprovada: { frase: "A revisora aprovou a mensagem.", tom: "ok" },
  revisao_reprovada: { frase: "A revisora reprovou a mensagem.", tom: "erro" },
  agendado: { frase: "Agendado; espera a janela de envio.", tom: "aviso" },
  na_fila: { frase: "Na fila de envio; sai no próximo intervalo.", tom: "aviso" },
  enviado_sem_aviso: { frase: "Enviado; sem aviso de entrega.", tom: "aviso" },
  enviado: { frase: "Enviado.", tom: "ok" },
  entregue: { frase: "Entregue no aparelho do lead.", tom: "ok" },
  lido: { frase: "Lido pelo lead.", tom: "ok" },
  respondeu: { frase: "O lead respondeu.", tom: "ok" },
  aguardando_envio_assistido: { frase: "Aguardando envio assistido: você envia à mão.", tom: "aviso" },
  envio_falhou: { frase: "O envio falhou.", tom: "erro" },
  envio_cancelado: { frase: "O envio foi cancelado.", tom: "neutro" },
};

const CANAIS_DO_ANDAMENTO: Record<string, { chave: ChaveDoAndamento; rotulo: string; manual: boolean }> = {
  whatsapp: { chave: "envio_whatsapp", rotulo: "WhatsApp", manual: false },
  email: { chave: "envio_email", rotulo: "E-mail", manual: false },
  instagram: { chave: "envio_instagram", rotulo: "Instagram", manual: true },
  linkedin: { chave: "envio_linkedin", rotulo: "LinkedIn", manual: true },
};

function umItem(chave: ChaveDoAndamento, rotulo: string, estado: EstadoDoAndamento, extra: { frase?: string; motivo?: MotivoDaRevisao | null; horarios?: ItemDoAndamento["horarios"] } = {}): ItemDoAndamento {
  const t = TEXTO_DO_ESTADO[estado];
  return { chave, rotulo, estado, frase: extra.frase ?? t.frase, tom: t.tom, motivo: extra.motivo ?? null, horarios: extra.horarios ?? null };
}

/**
 * De onde veio o `revisar_humano` do pacote, pela etapa que falhou (três caminhos mandam para lá): a mensagem da Helena
 * (`etapas.mensagem.status = falhou`), as páginas do lead sem site (`etapas.demo.tipo = pecas_sem_site`) ou o site da Prancheta
 * (o que sempre foi). Sem a informação (banco sem a migração 20270113, pacote sem marcador): o site, como antes.
 */
export type OrigemDoRevisarHumano = "mensagem" | "sem_site" | "site";
export function origemDoRevisarHumano(l: LeadBruto): OrigemDoRevisarHumano | null {
  if (l.pacote_status !== "revisar_humano") return null;
  if (l.pecas?.mensagem === "falhou") return "mensagem";
  if (l.pecas?.demo_tipo === "pecas_sem_site") return "sem_site";
  return "site";
}

function itemDoSite(l: LeadBruto): ItemDoAndamento | null {
  const site = l.pecas?.site ?? null;
  const dispensado = site === "aguardando";
  const R = "Site novo";
  if (site === "apos_resposta") return umItem("site", R, "site_apos_resposta");
  // a Prancheta manda: pedido vivo (ou pacote que a espera) é "na fila" ou "trabalhando", nunca "pronto"
  if (!dispensado) {
    if (l.prancheta === "em_andamento") return umItem("site", R, "prancheta_trabalhando");
    if (l.prancheta === "pendente" || l.pacote_status === "aguardando_prancheta") return umItem("site", R, "prancheta_na_fila");
  }
  const classe = classeDoErroDoSite(l.site_erro);
  const comErro = (estado: EstadoDoAndamento) => umItem("site", R, estado, classe ? { frase: `${TEXTO_DO_ESTADO[estado].frase} ${FRASE_DO_ERRO_DO_SITE[classe]}` } : {});
  if (origemDoRevisarHumano(l) === "site") return comErro("site_revisar_a_mao");
  if (!l.pecas) return null;
  if (dispensado) return umItem("site", R, "site_dispensado");
  if (site === "pronto") return umItem("site", R, "site_pronto");
  if (site === "falhou") return comErro("site_falhou");
  if (site === "gerando") return umItem("site", R, "site_gerando");
  if (site === "pulado") return umItem("site", R, "site_sem_material");
  return null;
}

function itemDaMensagem(l: LeadBruto): ItemDoAndamento | null {
  return origemDoRevisarHumano(l) === "mensagem" ? umItem("mensagem", "Mensagem", "mensagem_revisar_a_mao") : null;
}

/** Régua B (25/11): o banco classifica o erro da etapa demo e devolve só o código (`hub_pacote_sem_site_classe`, 20270122). */
const semMaterial = (l: LeadBruto): boolean => l.pecas?.demo_classe === "sem_material";

function itemDaDemo(l: LeadBruto): ItemDoAndamento | null {
  if (origemDoRevisarHumano(l) === "sem_site") return umItem("demo", "Páginas sem site", semMaterial(l) ? "sem_site_sem_material" : "sem_site_revisar_a_mao");
  if (l.pecas?.demo === "apos_resposta") return l.pecas.demo_tipo === "pecas_sem_site" ? umItem("demo", "Páginas sem site", "sem_site_apos_resposta") : null;
  // sem site esperando a direção: a etapa `demo` fica `aguardando`, que NÃO é "dispensada": está na fila
  if (l.pecas?.demo_tipo === "pecas_sem_site" && l.pacote_status === "aguardando_prancheta") return umItem("demo", "Páginas sem site", "sem_site_na_fila");
  const d = l.pecas?.demo;
  const E: Record<string, EstadoDoAndamento> = { gerando: "demo_gerando", pronto: "demo_pronta", falhou: "demo_falhou", aguardando: "demo_dispensada" };
  return d && E[d] ? umItem("demo", "Demo", E[d]) : null;
}

function itemDaRevisao(l: LeadBruto): ItemDoAndamento | null {
  if (l.revisao_aprovada === true) return umItem("revisao", "Revisão", "revisao_aprovada");
  if (l.revisao_aprovada !== false) return null;
  const motivo = motivoDaRevisao(l.revisao_motivo);
  return umItem("revisao", "Revisão", "revisao_reprovada", { motivo, frase: `Reprovada: ${FRASE_DO_MOTIVO[motivo]}.` });
}

function itensDoEnvio(l: LeadBruto): ItemDoAndamento[] {
  const saida: ItemDoAndamento[] = [];
  for (const c of Array.isArray(l.canais) ? l.canais : []) {
    const info = CANAIS_DO_ANDAMENTO[c?.canal];
    if (!info) continue; // canal que o painel não conhece não aparece
    let estado: EstadoDoAndamento | null = null;
    if (c.respondeu === true) estado = "respondeu";
    else if (c.estado === "enviado") {
      estado = c.lido_em ? "lido" : c.entregue_em ? "entregue" : info.manual ? "enviado" : "enviado_sem_aviso";
    } else if (c.estado === "aguardando_manual") estado = "aguardando_envio_assistido";
    else if (c.estado === "agendado") estado = "agendado";
    else if (c.estado === "enfileirado" || c.estado === "enviando") estado = "na_fila";
    else if (c.estado === "falhou") estado = "envio_falhou";
    else if (c.estado === "cancelado") estado = "envio_cancelado";
    if (estado) saida.push(umItem(info.chave, info.rotulo, estado, { horarios: { enviadoEm: c.enviado_em ?? null, entregueEm: c.entregue_em ?? null, lidoEm: c.lido_em ?? null } }));
  }
  return saida;
}

/** Site, demo, revisão e o envio por canal: o detalhe das três etapas da cadeia (site, revisão e envio). Vazio quando ainda não há nada. */
export function andamentoDoLead(l: LeadBruto): ItemDoAndamento[] {
  return [itemDoSite(l), itemDaDemo(l), itemDaMensagem(l), itemDaRevisao(l), ...itensDoEnvio(l)].filter((i): i is ItemDoAndamento => i !== null);
}

// ---------- o que destrava ----------

export const CODIGOS_DE_DESTRAVA = [
  "piloto_pausado", "piloto_desligado", "envio_desligado", "teto_da_revisora", "revisora_indisponivel", "site_bloqueia_leitura", "prancheta_parada",
  "site_para_refazer", "sem_site_para_refazer", "sem_material", "mensagem_para_revisar", "revisao_reprovada", "sem_whatsapp", "envio_assistido", "falhou_tenta_de_novo", "peca_falhou", "envio_falhou", "emperrado", "outro",
] as const;
export type CodigoDestrava = (typeof CODIGOS_DE_DESTRAVA)[number];

export const FRASE_DO_DESTRAVA: Record<CodigoDestrava, string> = {
  piloto_pausado: "O piloto está pausado e nada novo anda. Veja o aviso no topo da tela, resolva o que ele pede e retome por lá.",
  piloto_desligado: "O piloto está desligado, e só o dono liga. Ligue em Ajustes, Piloto automático, e este lead volta a andar.",
  envio_desligado: "O envio está desligado: o piloto só prepara, e este lead espera com a mensagem pronta. Quando as mensagens puderem sair, peça à coordenação para religar o envio.",
  teto_da_revisora: "A revisora já usou o limite de hoje. Volta sozinho amanhã, sem você fazer nada.",
  revisora_indisponivel: "A revisora está fora do ar. O lead espera com a mensagem pronta e anda sozinho quando ela voltar.",
  site_bloqueia_leitura: "O site do lead não deixa ser lido (robots.txt), então o piloto não consegue medi-lo. O lead está na sua fila: decida se segue sem a análise do site ou se descarta.",
  prancheta_parada: "O pedido do site está há mais de 30 minutos na fila da Prancheta. Ligue o programa da Prancheta no Mac para ela pegar o pedido.",
  site_para_refazer: "A Prancheta não aprovou o site. Refaça o site no quadro de pacotes e o lead volta a andar.",
  sem_site_para_refazer: "As páginas do lead sem site não foram aprovadas pela direção de design. Refaça no quadro de pacotes (Gerar de novo) e o lead volta a andar.",
  sem_material: "A bio do lead sem site não tem material real suficiente para uma página rica (régua de riqueza). Refazer não muda nada: fica para a abordagem manual do dono.",
  mensagem_para_revisar: "A Helena não conseguiu escrever um texto aprovado para este lead. O quadro não refaz esta etapa: peça à atendente para refazer a mensagem.",
  revisao_reprovada: "A revisora reprovou e a Helena reescreve com as notas dela na próxima rodada, até 2 revisões por dia. Depois de 6 reprovadas sem aprovar, o lead é pulado sozinho.",
  sem_whatsapp: "O número deste lead não tem WhatsApp. Ele só anda se houver outro canal (e-mail, Instagram ou LinkedIn): abra o lead e confira os contatos.",
  envio_assistido: "A mensagem está pronta e espera você enviar à mão pelo perfil do lead.",
  falhou_tenta_de_novo: "Deu erro neste lead e o piloto tenta de novo sozinho. Depois de 3 erros em 24 horas, ele espera um dia e volta.",
  peca_falhou: "A peça falhou ao ser gerada; refaça o pacote no quadro de pacotes.",
  envio_falhou: "O envio falhou: veja o motivo e confira o canal.",
  emperrado: "Este lead não anda há mais de 90 minutos. Confira se o ciclo do piloto está rodando: a última rodada aparece no topo da tela.",
  outro: "Está parado por um motivo que o painel ainda não traduz. Abra o lead para ver o que aconteceu.",
};

export type ContextoDoPiloto = { estado: "ligado" | "pausado" | "desligado"; envioLigado: boolean };
export const CONTEXTO_NORMAL: ContextoDoPiloto = { estado: "ligado", envioLigado: true };

export type PontoDoLead = { etapa: ChaveDaEtapa; situacao: SituacaoDaTela; parado: boolean; emperrado: boolean };

/**
 * A CAUSA PRÓPRIA do lead vem primeiro (envio assistido, site para refazer, revisão reprovada, sem WhatsApp, Prancheta parada,
 * robots na fila do dono): ela vale com o piloto pausado, desligado ou com o envio desligado, e a pausa já aparece na faixa do
 * topo. Pausa, piloto desligado e envio desligado só explicam o lead que, sem causa própria, rodaria se o piloto rodasse
 * (parado sem causa, falhou, emperrado, esperando a revisora), ou o lead cujo motivo gravado é o da própria pausa.
 * Vence a primeira regra que bate. Lead andando, na fila ou concluído não recebe destrava.
 */
export function codigoDeDestrava(l: LeadBruto, p: PontoDoLead, ctx: ContextoDoPiloto, agora: Date): CodigoDestrava | null {
  if (!p.parado) return null;
  const nota = l.motivo ?? "";
  // o motivo gravado É o da pausa: o lead parou por ela
  if (ctx.estado === "pausado" && (l.contato_motivo === "piloto_pausado" || /piloto pausado/i.test(nota))) return "piloto_pausado";
  // causa própria do lead
  if (/robots/i.test(nota) || l.site_erro === "robots") {
    if (p.situacao === "fila_do_dono") return "site_bloqueia_leitura"; // a frase diz "está na sua fila": só vale quando está
  }
  const pedido = ms(l.prancheta_em);
  if (l.prancheta === "pendente" && pedido !== null && agora.getTime() - pedido > PRANCHETA_PARADA_APOS_MIN * 60_000) return "prancheta_parada";
  const origem = origemDoRevisarHumano(l);
  if (origem === "mensagem") return "mensagem_para_revisar";
  if (origem === "sem_site") return semMaterial(l) ? "sem_material" : "sem_site_para_refazer";
  if (origem === "site") return "site_para_refazer";
  if (l.revisao_aprovada === false) return "revisao_reprovada";
  if (l.whatsapp === "sem" || l.contato_motivo === "sem_whatsapp" || l.contato_motivo === "numero_invalido") return "sem_whatsapp";
  if (l.contato_estado === "aguardando_manual") return "envio_assistido";
  // sem causa própria: o que seguraria o lead é o estado do piloto
  if (ctx.estado === "pausado") return "piloto_pausado";
  if (ctx.estado === "desligado") return "piloto_desligado";
  if (!ctx.envioLigado && (p.etapa === "agendado" || /envio desligado/i.test(nota))) return "envio_desligado";
  if (/teto di[aá]rio da revisora/i.test(nota)) return "teto_da_revisora";
  if (/revisor indispon/i.test(nota)) return "revisora_indisponivel";
  if (p.situacao === "falhou") {
    // só a falha gravada pelo ciclo é contada pelo banco (3 erros em 24 h → fila do dono); a derivada na tela tem frase própria
    if (l.situacao === "falhou") return "falhou_tenta_de_novo";
    return p.etapa === "agendado" ? "envio_falhou" : "peca_falhou";
  }
  if (p.emperrado) return "emperrado";
  return "outro";
}

/** A frase do código. A da revisão reprovada leva o motivo (da lista fechada) na frente. */
export function fraseDoDestrava(codigo: CodigoDestrava, l: LeadBruto): string {
  if (codigo === "revisao_reprovada") return `A revisora reprovou: ${FRASE_DO_MOTIVO[motivoDaRevisao(l.revisao_motivo)]}. ${FRASE_DO_DESTRAVA[codigo]}`;
  return FRASE_DO_DESTRAVA[codigo];
}

// ---------- aviso do topo ----------

export type CodigoDoAviso = "ponte_caiu" | "ponte_sumiu" | "entrega_falhando" | "numeros_invalidos" | "optout_alto" | "textos_parecidos" | "manual" | "pausa_outro" | "envio_desligado";
export type AvisoDoTopo = { codigo: CodigoDoAviso; titulo: string; explicacao: string; oQueFazer: string };

const PAUSAS_CONHECIDAS = new Set(["ponte_caiu", "ponte_sumiu", "entrega_falhando", "numeros_invalidos", "optout_alto", "textos_parecidos", "manual"]);

/**
 * Pausado (com a frase de `frasesDaPausa`) ou com o envio desligado ("só prepara, não envia"). A pausa vence: com as duas, o que
 * trava tudo é ela. Piloto desligado não tem aviso: o próprio estado do topo já diz. Motivo de pausa que o painel não conhece
 * vira uma frase fixa, e o código do banco não aparece.
 */
export function avisoDoTopo(t: { ligado: boolean; pausado: boolean; pausa_motivo: string | null; envio_ligado: boolean }): AvisoDoTopo | null {
  if (!t.ligado) return null;
  if (t.pausado) {
    const m = t.pausa_motivo ?? "manual";
    if (PAUSAS_CONHECIDAS.has(m)) {
      const f = frasesDaPausa(m);
      return { codigo: m as CodigoDoAviso, titulo: f.titulo, explicacao: f.explicacao, oQueFazer: f.conferir };
    }
    return { codigo: "pausa_outro", titulo: "O piloto está pausado", explicacao: "O piloto parou sozinho por um motivo que o painel não conhece.", oQueFazer: "Confira a ponte e os últimos contatos antes de retomar." };
  }
  if (!t.envio_ligado) {
    return {
      codigo: "envio_desligado", titulo: "O envio está desligado",
      explicacao: "O piloto só prepara: capta, analisa, monta o pacote e revisa, mas não envia nenhuma mensagem.",
      oQueFazer: "Quando as mensagens puderem sair, peça à coordenação para religar o envio.",
    };
  }
  return null;
}
