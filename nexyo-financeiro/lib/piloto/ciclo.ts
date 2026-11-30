import { comCabecalho } from "@/lib/atendimento/cabecalho";
import { MOTIVO_DO_PACOTE_DESLIGADO } from "@/lib/pacotes/desligado";
import { createHash } from "node:crypto";
import { modoDaFonte, validarParametros, type Necessidade } from "@/lib/descobrir/fila";
import { achadoDaMensagem } from "@/lib/fluxo/achado";
import type { AnaliseDoSite } from "@/lib/fluxo/analise-site";
import { analisarNegocio, citaPreco } from "@/lib/fluxo/negocio";
import { necessidadesOuDaAnalise } from "@/lib/fluxo/necessidades-da-analise";
import { demoTemConteudo } from "@/lib/pacotes/demo";
import { ehPecasSemSite, faixaDaMensagem, resumoDasPecasSemSite, type PecasSemSite } from "@/lib/pacotes/pecas-sem-site";
import { temDadoPessoal } from "@/lib/propostas/validar";
import type { CausaDaQueda, ContextoDaRevisao, PecasDaRevisao, Veredito } from "./revisao";
import { ROTULO_DA_FALTA_DO_PILOTO, elegibilidadeDoPiloto } from "./elegibilidade";
import { ehVarianteDeApresentacao, maiorSimilaridade, type Achado } from "./texto";
import {
  VARIANTE_DA_HELENA, VARIANTE_DO_SEGUIMENTO, comSaudacaoDaHora, escreverAbordagem, type AbordagemEscrita, type CanalDaRedatora, type ChamarRedatora, type EntradaDaRedatora,
} from "./redatora";
import {
  VARIANTE_DA_ABERTURA, VARIANTE_DO_SEGUIMENTO_CURTO, conferirAbertura, conferirSeguimento, ehVarianteDaAbertura, ehVarianteDoSeguimentoCurto,
  escreverAbertura, fichaDaAbertura, type FichaDaAbertura,
} from "./abertura";
import { PREFIXO_DO_ASSUNTO, escolherCanal, revisadoDoEmail, separarEmail, temOutroCanal, type Canal, type EstadoDoEmail } from "./canais";
import { familiaDoTexto, type FamiliaDoTexto } from "./cadencia";

// O ciclo do cron do piloto automático (spec §4, "Revisão do spec" 5, 8 e 9). Roda a cada 10 minutos para cada org com
// linha em `hub_piloto_config`: saúde → aquecimento → captação → qualificação → pacote → agendamento (+ seguimentos).
// Decisão do dono (23/11): a cadeia é lead encontrado → analisar → relatório → site novo (se elegível) → proposta →
// REVISAR → mensagem → andamento. Antes de agendar, uma IA diferente da que escreveu revisa as quatro peças; reprovado volta
// à Helena com as notas (25/11: nada vai ao dono; o lead que nunca recebe é pulado com o motivo). Cada passo marca a etapa do lead (`hub_piloto_leads`), que o painel mostra.
// Por que é assim: perder o número é o pior cenário, então o ciclo só AGENDA (quem envia é a ponte, pelo portão
// `hub_piloto_reservar`), cada passo vai em lote pequeno, e cada função de banco reconfere chave, pausa e cota.
// E a Cloudflare corta em 50 subrequisições por invocação: no Worker o ciclo conta as chamadas e para em 40.
// Decisão do dono (24/11, "sem limite"): todo lead novo anda até a abordagem, o máximo possível por dia. Nenhum lote fixo
// serializa mais o funil (qualificação e pacote usam todo o orçamento da rodada; o pacote roda em levas paralelas). O que
// sobra de teto é técnico: chamadas por rodada (40 no Worker; `TETO_NA_VPS` na VPS, onde não há corte de subrequisição) e
// o prazo da rodada (`PRAZO_DA_RODADA_MS`). O teto de ENVIO (aquecimento, teto do dia, intervalos) continua no banco.

/** O teto do Worker da Cloudflare (corta em 50 subrequisições por invocação). */
export const TETO_DE_CHAMADAS = 40;
/**
 * Na VPS (Node, `nexyo-hub-cron@piloto` pelo socket) não há corte de subrequisição: o que limita a rodada é o tempo (o
 * disparo aborta em 590 s, `vps/crons.json`) e a reivindicação da org (`ciclo_em`, 4 min). O teto de chamadas só segura
 * uma rodada que fugiu; quem para antes é o prazo.
 */
export const TETO_NA_VPS = 400;

/**
 * O teto da rodada pelo ambiente: o alto só com sinal explícito da VPS (`HUB_SOCKET`, que só o unit nexyo-hub.service
 * define). Na dúvida, o do Worker: lá a Cloudflare corta em 50 subrequisições no meio da rodada e marcas se perdem.
 */
export function tetoDaRodada(ambiente: string, hubSocket: string | undefined): number {
  return ambiente !== "worker" && (hubSocket ?? "").trim() !== "" ? TETO_NA_VPS : TETO_DE_CHAMADAS;
}
/**
 * Depois disto a rodada não começa trabalho novo (`cabe` devolve falso). Fica abaixo dos 4 min em que `hub_piloto_ciclo_abrir`
 * deixa outra rodada reivindicar a mesma org: o último pacote ou contato começado ainda termina antes disso.
 */
export const PRAZO_DA_RODADA_MS = 150_000;
/** Pacotes gerados ao mesmo tempo, por leva (medição do site + IA de cada peça; a VPS tem 1,5 CPU e 2 GB para o Hub). */
export const PACOTES_POR_LEVA = 4;
export const CUSTO_DAS_PECAS = 3;
const SEM_PECAS: PecasDoPacote = { relatorio: null, site: null, demo: null, proposta: null };
export const CUSTO_DE_PUBLICAR = 4;
/** O que uma geração de pacote gasta, por estimativa (lead, elegibilidade, abrir, 4 peças com gravação, fechar). */
export const CUSTO_DO_PACOTE = 20;
/**
 * A Helena reservada por contato: 1 chamada, que pede ou lê a resposta e traz o histórico do lead (as tentativas já
 * respondidas se refazem sem chamar de novo). Criar o pedido de correção custa mais 1, e só sai se couber na rodada
 * sem tirar o resto do contato; senão o lead espera a próxima rodada, sem gastar tentativa.
 */
export const CUSTO_DA_HELENA = 1;
/**
 * O que um primeiro contato aprovado gasta: peças (3), a Helena (1), fixar o token do relatório (1), revisão (1), gravar o veredito (1),
 * conferir a agenda antes de publicar (1), publicar o relatório (4), agendar (1). O caminho raro que pula o lead (+1) cai na vaga guardada pelo
 * teto; se não couber, o corte para a rodada e o veredito já gravado evita pagar a revisora de novo na próxima.
 */
export const CUSTO_DO_CONTATO = 12 + CUSTO_DA_HELENA;

/** O custo do contato deste lead: o pior caminho aprovado só quando o relatório ainda vai ser publicado. */
export function custoDoContato(p: Pick<PacotePronto, "relatorioId" | "relatorioPublicado" | "tokenDoRelatorio">): number {
  if (!p.relatorioId || p.relatorioPublicado === true) return CUSTO_DO_CONTATO - 1 - 1 - CUSTO_DE_PUBLICAR; // sem token, conferir e publicar
  return p.tokenDoRelatorio ? CUSTO_DO_CONTATO - 1 : CUSTO_DO_CONTATO;
}
/** O mesmo para o seguimento aprovado: relatório (1), revisão (1), gravar (1), agendar (1). */
export const CUSTO_DO_SEGUIMENTO = 4 + CUSTO_DA_HELENA;
/** Recusas do agendamento que passam sozinhas: o lead espera a próxima rodada com a marca do motivo. */
// `mesmo_minuto` e `lead_respondeu` (todos os canais, 24/11): o primeiro volta na rodada seguinte com outro horário; o
// segundo é o lead conversando, que é do time. `seguimento_desligado` é configuração e `ja_agendado` é corrida com
// outra rodada: nenhum dos dois é erro do lead (revisão Sonnet, P2)
const RECUSAS_PASSAGEIRAS = new Set(["desligado", "pausado", "teto_do_dia", "instancia_invalida", "email_desligado", "dominio_nao_verificado",
  "envio_desligado", "mesmo_minuto", "lead_respondeu", "seguimento_desligado", "ja_agendado"]);
/**
 * Recusas do agendamento que dizem que este lead nunca recebe (coordenação, 25/11: "número já contatado: o lead é pulado
 * sozinho, com o motivo gravado. Ele nunca recebe de novo"). O lead sai da cadeia (`descartado`), sem dono. O resto
 * (cadastro mudou, dado que falta, recusa desconhecida) fica `parado` e tenta de novo na rodada seguinte, pelo cadastro
 * que estiver no banco.
 */
export const RECUSAS_QUE_PULAM = new Set(["numero_ja_contatado", "destino_ja_contatado", "ja_contatado", "nao_contatar", "conversa_andou",
  "fora_de_novo", "backlog", "origem_fora", "lead_inexistente", "nao_qualificado"]);
/**
 * Lotes que ficam, e por quê. `captacao`: uma busca por rodada (até 144 por dia; cada busca traz dezenas de leads e o worker
 * de prospecção enche a fila depois, então disparar várias antes de a fila encher só gastaria buscas). `verificacao`:
 * quantos celulares entram na fila de conferência por rodada (1 RPC para o lote todo; 50 cobre os 30 da triagem + os 10
 * da janela). A proteção do número é o ritmo da ponte (20 a 60 s entre conferências, só de 9h a 19h), não o lote do pedido. `agendamento`:
 * contatos agendados por rodada com o envio ligado (o teto do dia do número manda; só preparar não usa este lote).
 * Qualificação e pacote não têm lote: vão até onde o orçamento da rodada deixa (decisão do dono, 24/11).
 */
export const LOTE = { captacao: 1, verificacao: 50, agendamento: 5, foraDaJanela: 3 } as const;
/**
 * Horas que a conferência do WhatsApp espera a ponte, contadas da 1ª vez que ela puxou o pedido (não do pedido: com o
 * piloto pausado a ponte não puxa). Vale só depois de `PUXADAS_SEM_RESPOSTA` puxadas: uma puxada seguida de pausa não
 * é a ponte falhando. Passou dos dois, o ciclo pede a conferência de novo e o banco recomeça o pedido (20270128).
 */
export const PRAZO_DA_VERIFICACAO_H = 48;
export const PUXADAS_SEM_RESPOSTA = 3;
const LIMITE_DA_TRIAGEM = 30;
const LIMITE_DE_RECENTES = 50;

export type EstadoDaOrg = {
  existe: boolean;
  /** Outra rodada desta org já reivindicou o ciclo (`ciclo_em` recente): esta não faz nada. */
  ocupado?: boolean;
  ligado: boolean;
  pausado: boolean;
  instancia: string | null;
  teto_hoje: number;
  candidatos: number;
  receitas: unknown[];
  capta_por_dia: number;
  captas_hoje: number;
  captas_total: number;
  aquecer: boolean;
  /** Revisões pagas que ainda cabem hoje (`revisoes_por_dia` menos as do dia). Ausente = sem teto conhecido. */
  revisoes_restantes?: number;
  /** Só preparar (20270102): `false` = a cadeia anda até a revisão e nada é agendado nem enviado. Ausente = ligado. */
  envio_ligado?: boolean;
};

/** O lead visto pelo ciclo antes de qualificar ou gerar pacote: só o que a elegibilidade e o "deve gerar" pedem. */
export type LeadAvaliavel = {
  leadId: string;
  sinais: unknown;
  siteUrl: string | null;
  instagram: string | null;
  whatsappConfirmado: boolean;
  temEmail: boolean;
  /** Celular público que a ponte aceita (`hub_ponte_telefone` não nulo). O número não sai do banco. */
  temCelular: boolean;
  /** A conferência do WhatsApp já foi pedida à ponte e ainda não voltou. */
  verificacaoPedida?: boolean;
  /** A 1ª vez que a ponte puxou o pedido (ISO). Sem ela, não há prazo. */
  verificacaoPuxadaEm?: string | null;
  /** Quantas vezes a ponte puxou sem responder (ela repuxa a cada 10 min). */
  verificacaoPuxadas?: number;
};

export type PacotePronto = {
  /** Nulo = só abordagem (dono, 25/11; 20270129): o lead vai sem pacote, e a Helena escreve só com o cadastro, sem peça nem link. */
  pacoteId: string | null;
  leadId: string;
  token: string;
  etapas: Record<string, { status?: string } | undefined>;
  relatorioId: string | null;
  nome: string;
  segmento: string;
  cidade: string | null;
  sinais: unknown;
  /** O site e o Instagram cadastrados: sem site próprio ou só link na bio também é necessidade (24/11). */
  siteUrl?: string | null;
  instagram?: string | null;
  /** Vereditos das últimas 24 h deste lead (o mesmo texto não paga a revisora duas vezes). */
  vereditos?: VereditoAnterior[];
  /** O token `/r` já fixado para o relatório ainda não publicado (o link do texto não muda de uma rodada para outra). */
  tokenDoRelatorio?: string | null;
  /** O relatório já está no ar (o contato não paga publicar nem fixar token). Ausente = não se sabe: conta o pior caso. */
  relatorioPublicado?: boolean;
};

/** O pacote recém-gerado: o id e o estado de cada peça (para dizer em que etapa parou). */
export type ResultadoDoPacote = {
  id: string | null; etapas?: Record<string, { status?: string; erro?: string | null; motivo?: string | null } | undefined>;
  /** Por que não abriu (`id` nulo). Permanente pula o lead; passageiro vira `falhou` e, na 3ª em 24 h, o banco o segura por 24 h. */
  naoAbriu?: { permanente: boolean; motivo: string };
};

/** As peças que a revisão lê. `tokenNovo`: o token com que o relatório em rascunho será publicado se a revisão aprovar. */
export type PecasDoPacote = {
  relatorio: { id: string; url: string | null; tokenNovo: string | null; doc: unknown; analise: AnaliseDoSite | null } | null;
  site: unknown | null;
  demo: unknown | null;
  proposta: unknown | null;
};

export type EtapaDoLead = "analise" | "relatorio" | "site" | "proposta" | "revisao" | "mensagem" | "atendimento";
export type SituacaoDoLead = "andando" | "parado" | "falhou" | "fila_do_dono" | "concluido";
export type MarcaDoLead = { lead: string; etapa: EtapaDoLead; situacao: SituacaoDoLead; motivo?: string };

export type VereditoGravado = {
  org: string; instancia: string; leadId: string; pacoteId: string | null; tipo: "primeiro" | "seguimento"; texto: string;
  aprovado: boolean; revisor: string; motivos: string[]; agora: Date;
  /** A variante do texto aprovado, guardada com ele para a rodada seguinte reusar (re-revisão 3). */
  variante?: string;
};

export type SeguimentoVencido = {
  leadId: string; pacoteId: string | null; relatorioId: string | null; nome: string; segmento: string; vereditos?: VereditoAnterior[];
  /** A cidade do cadastro: com o segmento, é o fato do seguimento curto de `so_abordagem`. */
  cidade?: string | null;
  /** Do pacote do primeiro contato (20270128): sem eles, o reuso não leva nenhuma página do pacote (`levaPecaQueNaoSai`). */
  token?: string | null; etapas?: Record<string, { status?: string } | undefined>;
};

/** Um veredito das últimas 24 h do lead, que vem junto dos pendentes (o banco guarda só o md5 do texto aparado). */
export type VereditoAnterior = {
  md5: string; aprovado: boolean; motivos: string[]; tipo?: "primeiro" | "seguimento"; pago?: boolean; fora?: boolean;
  /** Só no aprovado: o texto aparado e a variante, para a rodada seguinte reusar sem pagar a revisora (re-revisão 3). */
  texto?: string; variante?: string;
  /**
   * De que canal é o texto julgado (todos os canais, 24/11): o disjuntor de revisões pagas conta por família, senão o
   * WhatsApp e o e-mail aprovados do mesmo lead barrariam o Instagram. Sem a marca (reprovado sem texto), conta para todas.
   */
  familia?: FamiliaDoTexto;
};

/** O aprovado que ainda vale para reuso: o veredito mais recente do tipo (fora as quedas da revisora), se aprovado e com texto. */
export function aprovadoParaReusar(anteriores: VereditoAnterior[] | undefined, tipo: "primeiro" | "seguimento"): (VereditoAnterior & { texto: string }) | null {
  const ultimo = (anteriores ?? []).find((a) => !a.fora && (a.tipo ?? tipo) === tipo);
  return ultimo?.aprovado && ultimo.texto?.trim() ? (ultimo as VereditoAnterior & { texto: string }) : null;
}

/**
 * As notas da última revisão do lead, se ela foi reprovada (dono, 25/11: "revisor aprova e envia, acabou"): a Helena
 * reescreve com elas, sem o lead ir ao dono. A última aprovada, ou nenhuma, não traz nota.
 */
export function notasDaRevisora(anteriores: VereditoAnterior[] | undefined, tipo: "primeiro" | "seguimento"): { notasDaRevisora?: string[] } {
  const ultimo = (anteriores ?? []).find((a) => !a.fora && (a.tipo ?? tipo) === tipo);
  const notas = ultimo && !ultimo.aprovado ? ultimo.motivos.map((m) => m.trim()).filter(Boolean) : [];
  return notas.length ? { notasDaRevisora: notas } : {};
}

export { comSaudacaoDaHora };

/**
 * Disjuntor (re-revisão Sonnet, 23/11): revisões PAGAS por lead em 24 h, contadas no banco (`hub_piloto_revisoes`). Com 2
 * e a mensagem ainda sem sair, a 3ª tentativa não chama a revisora: o lead espera a janela. Cobre qualquer falha
 * persistente que mude o texto a cada rodada, inclusive as que o ciclo ainda não conhece.
 */
export const REVISOES_PAGAS_POR_DIA = 2;

/**
 * O mesmo md5 que o banco grava (`hub_piloto_md5`): texto sem espaço, tab ou quebra de linha nas pontas e com a saudação
 * neutra. A saudação muda com a hora; o texto aprovado não (re-revisão 3).
 */
export function md5DoTexto(texto: string): string {
  const neutro = texto.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "").replace(/(bom dia|boa tarde|boa noite)/gi, "{saudacao}");
  return createHash("md5").update(neutro, "utf8").digest("hex");
}

/**
 * `vagas`: quantos contatos ainda cabem hoje no teto do WhatsApp (que também é o do Instagram e do LinkedIn). Ausente = sem
 * corte. `vagasEmail`: as do teto próprio do e-mail (20270112); ausente = 0.
 */
export type Pendentes = {
  semPacote: LeadAvaliavel[]; prontos: PacotePronto[]; seguimentos: SeguimentoVencido[]; vagas?: number; vagasEmail?: number;
  /** Só abordagem (20270129): nenhum pacote é aberto; `semPacote` traz só quem espera a conferência do WhatsApp. */
  soAbordagem?: boolean;
};

/** O relatório do lead: a análise (de onde sai o achado) e o link público, só se publicado. */
export type RelatorioDoLead = { analise: AnaliseDoSite | null; url: string | null };

export type PedidoDeAgenda = {
  org: string;
  instancia: string;
  leadId: string;
  pacoteId: string | null;
  tipo: "primeiro" | "seguimento";
  texto: string;
  variante: string;
  similaridade: number;
  liberarEm: Date;
  agora: Date;
};

/** Pacote pronto de lead SEM celular: vai por e-mail, Instagram ou LinkedIn (lib/piloto/canais.ts). O e-mail não sai do banco. */
export type ProntoPorCanal = PacotePronto & { temEmail: boolean; instagram: string | null; siteUrl: string | null };
/** `email`: o estado do e-mail automático (config + chave + domínio verificado), calculado no servidor. */
export type PendentesDosCanais = { prontos: ProntoPorCanal[]; vagas: number; email: EstadoDoEmail };

/** O canal de um pedido que não é WhatsApp: e-mail (com assunto e domínio do remetente) ou DM (com o perfil). */
export type AberturaSegurada = {
  id: string; leadId: string; canal: "whatsapp" | "instagram" | "linkedin"; para: string; pacoteId: string | null;
  nome: string; segmento: string; cidade: string | null; vereditos?: VereditoAnterior[];
};

export type ViaDoPedido = { canal: Exclude<Canal, "whatsapp">; assunto: string | null; perfil: string | null; dominio: string | null };
export type PedidoDeAgendaCanal = Omit<PedidoDeAgenda, "instancia" | "tipo"> & ViaDoPedido & {
  /** Sem tipo é o primeiro contato; `seguimento` vai para `hub_piloto_agendar_seguimento_canal`. */
  tipo?: "primeiro" | "seguimento";
};

/**
 * O que falta na cadência de um lead que o piloto já está abordando (todos os canais, 24/11): o canal seguinte (primeiro
 * contato) ou o seguimento de e-mail, Instagram ou LinkedIn. `liberarEm` vem do banco (3 h depois do anterior, dentro
 * da janela). `textosDoLead` são os textos que o piloto já mandou a ESTE lead: a semelhança não os conta contra ele.
 */
export type ProximoCanal = ProntoPorCanal & {
  canal: Canal; tipo: "primeiro" | "seguimento"; liberarEm: Date; perfil: string | null; assuntoAnterior: string | null; textosDoLead: string[];
};
export type ProximosCanais = { itens: ProximoCanal[]; vagas: number; email: EstadoDoEmail };

/** Cada método é UMA chamada externa (banco ou Hub), menos `gerarPacote`, que custa `CUSTO_DO_PACOTE`. */
export type DepsDoCiclo = {
  /** As orgs com linha em `hub_piloto_config`, a de ciclo mais antigo primeiro (quem foi cortado roda antes na próxima). */
  orgs(): Promise<string[]>;
  abrir(org: string, agora: Date): Promise<EstadoDaOrg>;
  saude(org: string, instancia: string | null, agora: Date): Promise<string | null>;
  pausar(org: string, motivo: string, agora: Date): Promise<void>;
  aquecer(org: string, agora: Date): Promise<{ aquecido: boolean; motivo?: string }>;
  captar(org: string, modo: "mapa" | "busca", parametros: unknown, indice: number, agora: Date): Promise<{ captou: boolean; motivo?: string }>;
  paraTriar(org: string, limite: number): Promise<LeadAvaliavel[]>;
  qualificar(org: string, leadId: string, agora: Date): Promise<string>;
  pendentes(org: string, agora: Date): Promise<Pendentes>;
  gerarPacote(org: string, leadId: string): Promise<ResultadoDoPacote>;
  /**
   * P0 (27/11): `true` = o ciclo NÃO abre pacote (o pacote 100% IA está desligado; proposta e site só pela Prancheta).
   * O qualificado sem pacote fica marcado com o motivo; com `so_abordagem` o banco o manda aos prontos sem pacote.
   * Produção liga sempre (`depsDoCiclo`); ausente = o comportamento antigo, só nos testes do ciclo.
   */
  pacoteDesligado?: boolean;
  /** As peças do pacote para a revisão (lê pacote, relatório e proposta: `CUSTO_DAS_PECAS` chamadas). */
  pecas(org: string, p: PacotePronto): Promise<PecasDoPacote>;
  /**
   * O par sem site do pacote (`/presenca` e `/links`) e o token, para o seguimento do lead sem site (o seguimento não traz o
   * pacote). `null` = o pacote não é de lead sem site ou o demo não está pronto. Ausente = o seguimento segue sem as páginas.
   */
  semSiteDoPacote?(org: string, pacoteId: string): Promise<{ token: string; pecas: PecasSemSite } | null>;
  /** A IA revisora (diferente da que escreveu). Sem revisor configurado devolve `indisponivel`. */
  revisar(p: PecasDaRevisao, ctx?: ContextoDaRevisao): Promise<Veredito>;
  /**
   * Grava o veredito; reprovado deixa o lead andando para a Helena reescrever. No teto de reprovadas pagas do banco
   * (`c_teto_de_reprovadas`, 20270128: 6 sem aprovar, por lead, tipo e canal) ele pula o lead e devolve `pulado`.
   */
  gravarRevisao(v: VereditoGravado): Promise<{ pulado?: boolean } | void>;
  /** Registra que a revisora estava fora do ar para este lead (conta no disjuntor de 24 h). */
  /**
   * Registra que a revisora estava fora (chave, crédito ou serviço). Não é culpa do lead: ninguém vai ao dono; o banco
   * avisa o dono UMA vez por dia quando a causa é chave ou crédito.
   */
  revisaoFora(org: string, leadId: string, tipo: "primeiro" | "seguimento", causa: CausaDaQueda, agora: Date): Promise<void>;
  /** Avisa o dono de uma parada que não é do lead (o banco deduplica: um aviso por tipo por dia). */
  avisarDono(org: string, tipo: AvisoAoDono, agora: Date): Promise<void>;
  /** Fixa o token `/r` do relatório do lead (o primeiro pedido vale); devolve o token que vale. */
  fixarToken(org: string, leadId: string, token: string, agora: Date): Promise<string>;
  /** Pula o lead: sai da cadeia automática (`descartado`) com o motivo gravado, sem avisar ninguém (dono, 25/11). */
  pular(org: string, leadId: string, etapa: EtapaDoLead, motivo: string, agora: Date): Promise<void>;
  /** Publica o relatório em rascunho com o token da mensagem revisada (custa `CUSTO_DE_PUBLICAR`). */
  publicarRelatorio(org: string, relatorioId: string, token: string): Promise<void>;
  /** Grava a etapa de vários leads numa chamada só. */
  marcar(org: string, itens: MarcaDoLead[], agora: Date): Promise<void>;
  textosRecentes(org: string, limite: number): Promise<string[]>;
  relatorio(org: string, relatorioId: string): Promise<RelatorioDoLead | null>;
  agendar(p: PedidoDeAgenda): Promise<{ agendado: boolean; motivo?: string }>;
  /** Pede à ponte que confira o WhatsApp destes leads (re-revisão 3). Devolve quantos pedidos novos ficaram na fila. */
  pedirVerificacao(org: string, instancia: string, leadIds: string[], agora: Date): Promise<number>;
  /** As travas do agendar sem gravar nada: `conferido` = agendaria. Vem antes de pôr o relatório no ar (re-revisão 3). */
  conferirAgenda(p: PedidoDeAgenda): Promise<{ agendado: boolean; motivo?: string }>;
  /** Texto recusado (`sem_achado`, `regua`, `texto_parecido`): o lead vira contato `cancelado` e sai dos pendentes, senão volta toda rodada. */
  /** Devolve se gravou: não grava quando outro lead com o mesmo número já tem contato (aí o lead é pulado). */
  descartar(p: { org: string; instancia: string; leadId: string; pacoteId: string | null; tipo: "primeiro" | "seguimento"; motivo: string; agora: Date }): Promise<boolean>;
  registrarCorte(org: string, dados: Record<string, unknown>, agora: Date): Promise<void>;
  /** Origem pública do dash, para os links `/p/<token>/demo` e `/p/<token>/site`. */
  urlBase: string;
  /**
   * Os prontos sem celular (e-mail, Instagram, LinkedIn) e o estado do e-mail. Sem este método, o ciclo é só WhatsApp
   * (como antes da migração 20261227).
   */
  pendentesDosCanais?(org: string, agora: Date): Promise<PendentesDosCanais>;
  /**
   * A Helena, que escreve a primeira mensagem (decisão do dono, 24/11), pela assinatura no daemon do Mac e sem API de
   * reserva. Sem ela, nenhuma primeira mensagem é escrita: o lead espera (não há mais frase fixa por código, dono 24/11).
   */
  helena?(org: string, leadId: string, agora: Date, podeChamar: () => boolean): ChamarRedatora;
  /** O método da Helena publicado pela tela (20270460). Sem ele, ou sem versão publicada, vale a base do código. */
  metodoDaHelena?(org: string): Promise<string | null>;
  /** A abertura não saiu (sem fato na ficha ou sem texto aprovado pela régua): uma tarefa aberta por lead para a equipe. */
  /**
   * 20270424: cancela e trava o texto antigo de abertura que ainda não saiu. Devolve o limite de parecidos da saúde
   * (20270522). Sem este método não há limite, e nenhuma abertura é escrita.
   */
  segurarAberturasAntigas?(org: string, agora: Date): Promise<{ limiteDeParecidos: number }>;
  /** As linhas seguradas que podem ser reescritas agora (a DM manual só depois de a equipe confirmar que não saiu). */
  aberturasSeguradas?(org: string, agora: Date): Promise<AberturaSegurada[]>;
  /** Reescreve a MESMA linha, no mesmo canal; o banco confere de novo opt-out, resposta, teto e a revisão. */
  retomarAbertura?(p: { org: string; id: string; instancia: string; texto: string; variante: string; similaridade: number; agora: Date }, conferir: boolean): Promise<{ agendado: boolean; motivo?: string }>;
  /** Sem fato, ou a Helena parou: a linha fica com a equipe, e o lead segue travado. */
  encerrarAberturaSegurada?(org: string, id: string, motivo: string, agora: Date): Promise<void>;
  /** Tarefa da equipe quando o texto não sai; `tipo` ausente = a 1ª mensagem. */
  tarefaDaAbertura?(org: string, leadId: string, motivo: string, agora: Date, tipo?: "primeiro" | "seguimento"): Promise<void>;
  /**
   * A Helena esgotou as tentativas: o pacote sai de `pronto` para `revisar_humano` com o motivo (coordenação, 24/11), fora
   * da revisão e do envio até uma pessoa decidir. Devolve se moveu (o pacote já fora de `pronto` não se move).
   */
  pacoteParaHumano(org: string, pacoteId: string, motivo: string, agora: Date): Promise<boolean>;
  /** Agenda pelo canal (e-mail na fila de envio, DM na fila manual); `conferir` roda as travas sem gravar. */
  agendarCanal?(p: PedidoDeAgendaCanal, conferir: boolean): Promise<{ agendado: boolean; motivo?: string }>;
  /** Alarme do funil (20270102): nenhum lead andou em 60 min com o piloto ligado → aviso ao dono, no máximo 1 por hora. */
  alarmeFunil?(org: string, agora: Date): Promise<{ avisou: boolean; motivo?: string }>;
  /** Todos os canais (24/11): o canal seguinte e os seguimentos dos outros canais. Sem ele, um canal por lead (como antes). */
  proximosCanais?(org: string, agora: Date): Promise<ProximosCanais>;
  /** O texto do canal seguinte foi recusado: aquele canal sai da cadência do lead (os outros seguem), sem ir ao dono. */
  descartarCanal?(p: { org: string; leadId: string; pacoteId: string | null; canal: Canal; tipo: "primeiro" | "seguimento"; motivo: string; agora: Date }): Promise<boolean>;
};

/** As paradas da org que o dono precisa saber (rodada 5): sem revisora configurada, ou base dos links inválida. */
export type AvisoAoDono = "sem_revisor" | "base_dos_links";

/** A base dos links que vai ao lead: https (http só em localhost fora de produção), nunca `*.workers.dev`. */
export function baseDosLinksValida(base: string): boolean {
  try {
    const u = new URL(base.trim());
    if (u.hostname.endsWith(".workers.dev")) return false;
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
    return u.protocol === "https:" || (u.protocol === "http:" && local && process.env.NODE_ENV !== "production");
  } catch {
    return false;
  }
}

export type Recusa = { leadId: string; tipo: "primeiro" | "seguimento"; motivo: string };

export type RodadaDaOrg = {
  org: string;
  ligado: boolean;
  pausado: boolean;
  /** A org estava com outra rodada em curso: nada foi feito nem pago. */
  ocupada?: boolean;
  saude: string | null;
  pausou?: string;
  aquecido?: boolean;
  captou?: boolean;
  qualificados: string[];
  pulados: { leadId: string; resultado: string }[];
  pacotes: string[];
  agendados: { leadId: string; tipo: "primeiro" | "seguimento" }[];
  recusas: Recusa[];
  /** Leads reprovados pela revisão (a Helena reescreve na próxima rodada). */
  reprovados: { leadId: string; tipo: "primeiro" | "seguimento"; motivos: string[] }[];
  marcas: MarcaDoLead[];
  /** Só preparar: o envio está desligado e nada foi agendado; estes leads ficaram aprovados, aguardando o envio. */
  soPreparar?: boolean;
  preparados?: string[];
  /** O alarme do funil avisou o dono nesta rodada. */
  avisouFunil?: boolean;
  erro?: string;
};

export type ResultadoDoCiclo = { chamadas: number; cortado: boolean; orgs: RodadaDaOrg[] };

class Corte extends Error {}

const erroDe = (e: unknown) => (e instanceof Error ? e.message : String(e));
const limpo = (s: string) => !!s.trim() && !temDadoPessoal(s) && !citaPreco(s);

/** O lead tem por onde ser abordado além do WhatsApp (e-mail, Instagram ou LinkedIn). */
const temOutroCanalDoLead = (l: LeadAvaliavel) => temOutroCanal({ temEmail: l.temEmail, instagram: l.instagram, siteUrl: l.siteUrl });

/**
 * Na regra do piloto (um canal para abordar; necessidade e site não são exigidos). Sem chamada. WhatsApp não
 * confirmado não segura o lead que tem outro canal (regra do dono, 24/11: "não é motivo de barragem e exclusão do lead.
 * Prosseguir com a abordagem por e-mail"); só quem tem SÓ o celular espera a conferência da ponte.
 */
export function avaliavel(l: LeadAvaliavel): boolean {
  return porQueNaoAvalia(l) === null && (l.whatsappConfirmado || !l.temCelular || temOutroCanalDoLead(l));
}

/**
 * Passa na regra do piloto, tem celular, mas o WhatsApp ainda não foi conferido: a ponte confere antes de qualquer
 * pacote. Sem celular não há o que conferir: o lead segue por e-mail, Instagram ou LinkedIn.
 */
const aConferir = (l: LeadAvaliavel) => porQueNaoAvalia(l) === null && l.temCelular && !l.whatsappConfirmado;

/**
 * Os achados do lead para o texto: o principal é o mesmo da mensagem manual (`achadoDaMensagem`); o segundo, de apoio,
 * é outro problema medido com fonte. Sem principal, lista vazia (o texto recusa com `sem_achado` e nada é agendado). Com
 * achado mas nenhuma composição na régua, a recusa é `regua`.
 */
export function achadosDoLead(analise: AnaliseDoSite | null, necessidades: Necessidade[], segmento: string): Achado[] {
  const principal = achadoDaMensagem(analise, necessidades);
  if (!principal) return [];
  const apoio = analisarNegocio({ segmento, necessidades, analise }).problemas.find(
    (p) => p.fonte.trim() && p.titulo !== principal.titulo && limpo(p.titulo) && limpo(p.evidencia) && p.evidencia !== principal.fato,
  );
  return apoio ? [principal, { titulo: apoio.titulo, fato: apoio.evidencia }] : [principal];
}

/**
 * `demo`: a peça gravada; demo de site sem "depois" não entra na mensagem (`demoTemConteudo`). Lead sem site (F1): a coluna
 * `demo` guarda as duas páginas dele, que entram no lugar da demonstração: o diagnóstico (`/presenca`) e a página de links.
 */
/**
 * Peça RETIDA (dono, 25/11: "apenas enviando relatório, sem o site demo"): a etapa existe e saiu de `pronto`, a peça segue
 * gravada para o dono mandar depois. Etapa ausente não é retida (pacote antigo sem a etapa segue como sempre).
 */
const retida = (p: PacotePronto, etapa: "site" | "demo" | "proposta") => p.etapas[etapa] !== undefined && p.etapas[etapa]?.status !== "pronto";

/**
 * O texto aprovado leva página de pacote que não é deste pacote ou que não está mais pronta: `/site` (etapa `site`) e
 * `/demo`, `/presenca` e `/links` (as três vivem na etapa `demo`; as duas últimas são as páginas do lead sem site).
 * Sem token ou sem etapas (seguimento de banco antigo), qualquer página do pacote conta como que não sai: falha fechada.
 */
export function levaPecaQueNaoSai(texto: string, p: { token?: string | null; etapas?: Record<string, { status?: string } | undefined> }): boolean {
  for (const [, token, peca] of texto.matchAll(/\/p\/([A-Za-z0-9_-]+)\/(site|demo|presenca|links)\b/g)) {
    const etapa = peca === "site" ? "site" : "demo";
    if (!p.token || token !== p.token || p.etapas?.[etapa]?.status !== "pronto") return true;
  }
  return false;
}

function linksDoPacote(p: PacotePronto, base: string, relatorioUrl: string | null, demo: unknown = null): EntradaDaRedatora["links"] {
  const raiz = `${base.replace(/\/+$/, "")}/p/${p.token}`;
  if (p.etapas.demo?.status === "pronto" && ehPecasSemSite(demo)) return { presenca: `${raiz}/presenca`, paginaDeLinks: `${raiz}/links` };
  return {
    ...(relatorioUrl ? { relatorio: relatorioUrl } : {}),
    ...(p.etapas.demo?.status === "pronto" && demoTemConteudo(demo) ? { demo: `${raiz}/demo` } : {}),
    ...(p.etapas.site?.status === "pronto" ? { site: `${raiz}/site` } : {}),
  };
}

/**
 * Uma rodada para todas as orgs com config. Desligado ou pausado: só a saúde é medida. Saúde ruim com o piloto ligado:
 * pausa e para a org. Chegando a `TETO_DE_CHAMADAS` (com uma vaga guardada para o registro), para tudo e grava
 * `ciclo_cortado`. Erro numa org não derruba as seguintes.
 */
export type OpcoesDoCiclo = {
  /** Chamadas por rodada: `TETO_DE_CHAMADAS` no Worker (padrão), `TETO_NA_VPS` na VPS. */
  teto?: number;
  /** Depois deste tempo nada novo começa (padrão `PRAZO_DA_RODADA_MS`). */
  prazoMs?: number;
  /** Relógio em ms (testes). */
  relogio?: () => number;
};

export async function rodarCiclo(deps: DepsDoCiclo, agora: Date, opcoes: OpcoesDoCiclo = {}): Promise<ResultadoDoCiclo> {
  const teto = opcoes.teto ?? TETO_DE_CHAMADAS;
  const relogio = opcoes.relogio ?? Date.now;
  const fim = relogio() + (opcoes.prazoMs ?? PRAZO_DA_RODADA_MS);
  let chamadas = 0;
  // 1 vaga para marcar as etapas, 1 para o `ciclo_cortado`; passado o prazo, nada novo começa
  const cabe = (n: number) => chamadas + n <= teto - 2 && relogio() < fim;
  const gastar = (n = 1) => {
    if (!cabe(n)) throw new Corte();
    chamadas += n;
  };
  const resultado: ResultadoDoCiclo = { chamadas: 0, cortado: false, orgs: [] };

  gastar();
  const orgs = await deps.orgs();

  for (let i = 0; i < orgs.length; i++) {
    const org = orgs[i];
    const rodada: RodadaDaOrg = {
      org, ligado: false, pausado: false, saude: null, qualificados: [], pulados: [], pacotes: [], agendados: [], recusas: [], reprovados: [], marcas: [],
    };
    const marcar = async () => {
      if (rodada.marcas.length === 0 || chamadas >= teto - 1) return;
      chamadas += 1;
      try {
        await deps.marcar(org, rodada.marcas, agora);
      } catch (erro) {
        console.error(`[piloto] etapas da org ${org} não foram gravadas:`, erroDe(erro));
      }
    };
    try {
      await rodarOrg(deps, org, agora, rodada, gastar, cabe);
      await marcar();
      resultado.orgs.push(rodada);
    } catch (e) {
      await marcar();
      if (e instanceof Corte) {
        resultado.orgs.push(rodada);
        resultado.cortado = true;
        chamadas += 1;
        try {
          await deps.registrarCorte(org, { chamadas: chamadas - 1, teto, orgs_sem_rodada: orgs.length - i - 1 }, agora);
        } catch (erro) {
          console.error(`[piloto] ciclo cortado, e o registro falhou (org ${org}):`, erroDe(erro));
        }
        break;
      }
      rodada.erro = erroDe(e);
      console.error(`[piloto] ciclo da org ${org} falhou:`, rodada.erro);
      resultado.orgs.push(rodada);
    }
  }
  resultado.chamadas = chamadas;
  return resultado;
}

/**
 * O orçamento que a triagem deixa para o que está mais perto da saída: a conferência do WhatsApp (1), o pacote de um
 * qualificado (com a vaga do dono) e o contato de um pronto (os textos recentes + o contato; sem pronto do WhatsApp, a
 * leitura dos outros canais + um contato). Os pendentes já lidos (qualificados sem pacote, prontos, seguimentos) dizem o
 * que reservar.
 */
function reservaDoQueEstaPertoDaSaida(
  est: EstadoDaOrg, pend: Pendentes, outros: PendentesDosCanais | null, soPreparar: boolean, pacoteDesligado: boolean,
): number {
  // pacote desligado (P0, 27/11): nenhum pacote abre, então nada se guarda para ele (condição 4 do Escudo, 28/11)
  const pacote = !pacoteDesligado && !pend.soAbordagem && pend.semPacote.some(avaliavel) ? CUSTO_DO_PACOTE + 1 : 0;
  return 1 + pacote + reservaDoContatoPronto(est, pend, outros, soPreparar);
}

/** O maior dos dois tetos do dia (WhatsApp e e-mail): sem vaga nos dois, nada é agendado. */
function vagasDaRodada(pend: Pendentes): number {
  return Math.max(pend.vagas ?? LOTE.agendamento, pend.vagasEmail ?? 0);
}

/** Os textos recentes (1) + o contato do primeiro pronto (WhatsApp, seguimento ou outro canal). 0 sem pronto ou sem revisora. */
function reservaDoContatoPronto(est: EstadoDaOrg, pend: Pendentes, outros: PendentesDosCanais | null, soPreparar: boolean): number {
  if (!est.instancia || (est.revisoes_restantes ?? Infinity) <= 0) return 0; // revisora esgotada: o pronto não anda hoje
  if ((soPreparar ? Infinity : vagasDaRodada(pend)) <= 0) return 0;
  if (pend.prontos.length > 0) return 1 + custoDoContato(pend.prontos[0]);
  if (!soPreparar && pend.seguimentos.length > 0) return 1 + CUSTO_DO_SEGUIMENTO;
  if (outros && outros.prontos.length > 0) return 1 + custoDoContato(outros.prontos[0]);
  return 0;
}

async function rodarOrg(
  deps: DepsDoCiclo, org: string, agora: Date, r: RodadaDaOrg, gastar: (n?: number) => void, cabe: (n: number) => boolean,
): Promise<void> {
  gastar();
  const est = await deps.abrir(org, agora);
  if (!est.existe) return;
  if (est.ocupado) {
    r.ocupada = true; // outra rodada já tem o ciclo desta org: não paga nada em dobro
    return;
  }
  r.ligado = est.ligado;
  r.pausado = est.pausado;

  // 1. Saúde: sempre medida (o painel mostra). Ruim com o piloto ligado e solto: pausa e para. Com o envio desligado
  // (só preparar) nada sai pela ponte, então a saúde dela não pausa: a cadeia segue até a revisão.
  gastar();
  r.saude = await deps.saude(org, est.instancia, agora);
  if (!est.ligado || est.pausado) return;
  const soPreparar = est.envio_ligado === false;
  if (soPreparar) r.soPreparar = true;
  if (deps.alarmeFunil) {
    gastar();
    try {
      r.avisouFunil = (await deps.alarmeFunil(org, agora)).avisou || undefined;
    } catch (e) {
      if (e instanceof Corte) throw e;
      console.error(`[piloto] alarme do funil da org ${org} falhou:`, erroDe(e));
    }
  }
  if (r.saude && !soPreparar) {
    gastar();
    await deps.pausar(org, r.saude, agora);
    r.pausou = r.saude;
    return;
  }

  // 1b. O texto antigo de abertura ainda não enviado é segurado antes de qualquer fila (20270424). A DM manual não passa
  // pela ponte, então a trava não pode depender só da puxada dela. Falha aqui derruba a rodada: nada sai sem a trava.
  let limiteDeParecidos: number | undefined;
  if (deps.segurarAberturasAntigas) {
    gastar();
    ({ limiteDeParecidos } = await deps.segurarAberturasAntigas(org, agora));
  }

  // 2. Aquecimento: uma decisão por dia (o banco confere ontem e grava `aquecido_ate`).
  if (est.aquecer) {
    gastar();
    r.aquecido = (await deps.aquecer(org, agora)).aquecido;
  }

  // 3. Captação: fila do piloto curta (< 2 × teto de hoje) e cota do dia livre → a próxima receita válida do rodízio.
  if (est.candidatos < 2 * est.teto_hoje && est.captas_hoje < est.capta_por_dia && est.receitas.length > 0) {
    const n = est.receitas.length;
    const inicio = ((est.captas_total % n) + n) % n;
    for (let k = 0; k < n && !r.captou; k++) {
      const indice = (inicio + k) % n;
      const v = validarParametros(est.receitas[indice]);
      if (!v.ok) continue;
      gastar();
      r.captou = (await deps.captar(org, modoDaFonte(v.parametros.fonte), v.parametros, indice, agora)).captou;
      break; // LOTE.captacao = 1: uma tentativa por rodada
    }
  }

  // 4. Qualificação (= analisar): lead em `novo` sem decisão e com canal para abordar → triagem `qualificado`.
  // Quem não passa fica marcado em `analise` com o porquê, para o painel mostrar onde a cadeia parou.
  gastar();
  const triaveis: LeadAvaliavel[] = [];
  const conferir: LeadAvaliavel[] = [];
  for (const l of await deps.paraTriar(org, LIMITE_DA_TRIAGEM)) {
    const motivo = porQueNaoAvalia(l);
    if (motivo) r.marcas.push({ lead: l.leadId, etapa: "analise", situacao: "parado", motivo });
    else if (l.temCelular && !l.whatsappConfirmado) {
      conferir.push(l); // a ponte confere em paralelo; com outro canal, a conferência não segura a qualificação (24/11)
      if (temOutroCanalDoLead(l)) triaveis.push(l);
    } else triaveis.push(l); // sem celular: segue por e-mail, Instagram ou LinkedIn
  }
  // Prioridade da rodada (produção, 24/11: a triagem comia 30 de 40 chamadas e nenhum pacote nem revisão saía por 6 h):
  // o que está mais perto da saída vem primeiro. Os pendentes são lidos ANTES de triar, e a triagem só gasta o que sobra
  // depois de guardar o contato do pronto e o pacote do qualificado. Sem lote fixo (decisão do dono, 24/11), e nunca com
  // fome total: a 1ª tentativa de triagem da rodada sempre vai.
  const baseValida = baseDosLinksValida(deps.urlBase);
  let lidos: Pendentes | null = null;
  // os prontos dos outros canais (lead sem celular) também são lidos antes: sem saber deles, o pacote e a triagem comiam
  // o orçamento do contato por e-mail (produção, 24/11)
  let outrosLidos: PendentesDosCanais | null = null;
  if (baseValida) {
    gastar();
    lidos = await deps.pendentes(org, agora);
    if (est.instancia && deps.pendentesDosCanais && lidos.prontos.length === 0 && lidos.seguimentos.length === 0
      && (est.revisoes_restantes ?? Infinity) > 0) {
      gastar();
      outrosLidos = await deps.pendentesDosCanais(org, agora);
    }
  }
  const reservaDaSaida = lidos ? reservaDoQueEstaPertoDaSaida(est, lidos, outrosLidos, soPreparar, deps.pacoteDesligado === true) : 0;
  let tentou = false;
  for (const l of triaveis) {
    if (tentou ? !cabe(1 + reservaDaSaida) : !cabe(1)) break;
    tentou = true;
    gastar();
    const res = await deps.qualificar(org, l.leadId, agora);
    if (res === "ok") {
      r.qualificados.push(l.leadId);
      r.marcas.push({ lead: l.leadId, etapa: "relatorio", situacao: "andando", motivo: "qualificado; relatório na fila" });
    } else if (res === "desligado" || res === "pausado") return; // mudou no meio da rodada: nada mais nesta org
    else {
      r.pulados.push({ leadId: l.leadId, resultado: res });
      r.marcas.push({ lead: l.leadId, etapa: "analise", situacao: "parado", motivo: `triagem: ${res}` });
    }
  }

  // Base dos links inválida (vazia, sem https, `*.workers.dev`): nada que leva link é gerado nem agendado, e o dono é
  // avisado (uma vez por dia, pelo banco) em vez de a org parar em silêncio.
  if (!baseValida || !lidos) {
    r.erro = "base dos links inválida: nada gerado nem agendado";
    console.error(`[piloto] org ${org}: ${r.erro}`);
    gastar();
    try {
      await deps.avisarDono(org, "base_dos_links", agora);
    } catch (e) {
      if (e instanceof Corte) throw e;
      console.error(`[piloto] aviso da base dos links da org ${org} não gravado:`, erroDe(e));
    }
    return;
  }
  const pend = lidos;


  // 4b. Conferência do WhatsApp (re-revisão 3): quem passa na regra do piloto mas ainda não tem o WhatsApp conferido não
  // tria nem ganha pacote. A ponte confere (`onWhatsApp`) e grava `whatsapp_verificado_em`; número sem WhatsApp fica
  // parado. Uma chamada por rodada, lote pequeno; o já pedido espera a resposta sem chamada nova.
  // Lead que não sai sozinho da janela de `sem_pacote` (o banco devolve só os mais antigos): fora da regra do piloto. É
  // pulado com o porquê, senão ocupa a janela; o cadastro que mudar o traz de volta (trigger de 20270128).
  // A conferência parada na ponte além do prazo é falha de sistema (Mac desligado), não do lead: o pedido recomeça
  // (`hub_piloto_pedir_verificacao` reinicia o pedido velho), sem pular nem ir ao dono (revisão Sonnet, P1).
  const prazo = agora.getTime() - PRAZO_DA_VERIFICACAO_H * 3_600_000;
  const presos = new Map<string, string>();
  for (const l of pend.semPacote) {
    const motivo = porQueNaoAvalia(l);
    if (motivo) presos.set(l.leadId, motivo);
  }
  const pontePerdeu = (l: LeadAvaliavel) => !!(l.verificacaoPedida && l.verificacaoPuxadaEm && Date.parse(l.verificacaoPuxadaEm) < prazo
    && (l.verificacaoPuxadas ?? 0) >= PUXADAS_SEM_RESPOSTA);
  conferir.push(...pend.semPacote.filter((l) => aConferir(l) && !presos.has(l.leadId)));
  const pedir = conferir.filter((l) => !l.verificacaoPedida || pontePerdeu(l)).slice(0, LOTE.verificacao);
  if (est.instancia && pedir.length > 0) {
    gastar();
    await deps.pedirVerificacao(org, est.instancia, pedir.map((l) => l.leadId), agora);
  }
  const conferindo = new Set([...conferir.filter((l) => l.verificacaoPedida), ...(est.instancia ? pedir : [])].map((l) => l.leadId));
  // quem tem outro canal segue a cadeia enquanto a ponte confere: a marca é a da etapa dele, não "conferindo"
  const soCelular = new Set(conferir.filter((l) => !temOutroCanalDoLead(l)).map((l) => l.leadId));
  for (const id of conferindo) if (soCelular.has(id)) r.marcas.push({ lead: id, etapa: "analise", situacao: "andando", motivo: "conferindo o WhatsApp pela ponte" });

  // Pula o lead com o motivo, sem dono (dono, 25/11). Se o banco recusar ou cair, fica a marca `parado` e tenta de novo.
  const pularLead = async (lead: string, etapa: EtapaDoLead, motivo: string) => {
    gastar();
    try {
      await deps.pular(org, lead, etapa, `pulado: ${motivo}`.slice(0, 280), agora);
    } catch (e) {
      console.error(`[piloto] lead ${lead} não foi pulado:`, erroDe(e));
      r.marcas.push({ lead, etapa, situacao: "parado", motivo: `${motivo} (não foi pulado: ${erroDe(e)}; tenta de novo)`.slice(0, 300) });
    }
  };

  // 5. Pacote (= relatório → site novo, se elegível → proposta): sem lote fixo (decisão do dono, 24/11). Tantos quantos
  // couberem no orçamento da rodada (cada um com a vaga de pular o lead), em levas paralelas de `PACOTES_POR_LEVA`, cada
  // leva aguardada. Pacote que não abre por motivo permanente do lead (lead fora da organização ou do fluxo) pula o
  // lead; senão volta em `sem_pacote` na próxima rodada. Robots.txt, 403 e falta de necessidade não impedem o pacote
  // (decisão do dono, 24/11).
  // Passageiro (timeout, 5xx, DNS) fica `falhou`: na 3ª em 24 h o banco o tira dos pendentes por 24 h (20270128), sem dono.
  // Quem já tem pacote pronto e vaga no teto sai ANTES de abrir o pacote de outro lead: o pacote (20 chamadas) deixaria
  // sem orçamento o contato (12) em toda rodada e o texto pronto nunca chegaria à revisora (diagnóstico de 24/11).
  // revisora esgotada no dia: o pronto não anda, e a reserva não pode barrar o pacote até o reset
  const reservaDoContato = reservaDoContatoPronto(est, pend, outrosLidos, soPreparar);
  // Pacote desligado e fora do só abordagem: o qualificado não tem o que fazer nesta cadeia. Marcado `andando`, ele
  // ficava para sempre na janela de `sem_pacote` (o banco devolve só os 10 mais antigos), e o qualificado novo nunca
  // entrava nela para pedir a conferência do WhatsApp (ajuste do P0, 28/11). `falhou` com o porquê: na 3ª em 24 h o
  // banco o tira da janela por 24 h (`hub_piloto_em_espera`, 20270128), como antes do P0. Quem espera a resposta da
  // ponte fica: a janela é dele até a conferência voltar.
  if (deps.pacoteDesligado && !pend.soAbordagem) {
    for (const l of pend.semPacote) {
      if (avaliavel(l) && !presos.has(l.leadId) && !conferindo.has(l.leadId)) {
        r.marcas.push({ lead: l.leadId, etapa: "relatorio", situacao: "falhou", motivo: `qualificado; ${MOTIVO_DO_PACOTE_DESLIGADO}; sai da janela por 24 h` });
      } else if (avaliavel(l) && !presos.has(l.leadId) && !soCelular.has(l.leadId)) {
        r.marcas.push({ lead: l.leadId, etapa: "relatorio", situacao: "andando", motivo: `qualificado; ${MOTIVO_DO_PACOTE_DESLIGADO}; conferindo o WhatsApp pela ponte` });
      }
    }
  }
  const semPacote = pend.soAbordagem || deps.pacoteDesligado ? [] : pend.semPacote.filter((l) => avaliavel(l) && !presos.has(l.leadId));
  for (let i = 0; i < semPacote.length;) {
    let k = 0;
    while (k < PACOTES_POR_LEVA && i + k < semPacote.length && cabe((k + 1) * (CUSTO_DO_PACOTE + 1) + reservaDoContato)) k += 1;
    if (k === 0) {
      // adiado por causa do contato pronto desta rodada: o painel diz por que o pacote deste lead não abriu agora
      // (e adiado por falta de chamadas ou de tempo na rodada, sem contato esperando: também diz por quê, nunca some em silêncio)
      r.marcas.push({ lead: semPacote[i].leadId, etapa: "relatorio", situacao: "andando", motivo: reservaDoContato > 0 && cabe(CUSTO_DO_PACOTE + 1)
        ? "qualificado; o pacote espera o primeiro contato já pronto desta rodada" : "qualificado; o pacote espera chamadas livres, entra na próxima rodada" });
      break;
    }
    const leva = semPacote.slice(i, i + k);
    i += k;
    gastar(k * CUSTO_DO_PACOTE);
    const resultados = await Promise.allSettled(leva.map((l) => deps.gerarPacote(org, l.leadId)));
    for (let j = 0; j < leva.length; j++) {
      const l = leva[j], res = resultados[j];
      if (res.status === "rejected") {
        console.error(`[piloto] pacote do lead ${l.leadId} falhou:`, erroDe(res.reason));
        r.marcas.push({ lead: l.leadId, etapa: "relatorio", situacao: "falhou", motivo: `pacote: ${erroDe(res.reason)}`.slice(0, 300) });
        continue;
      }
      if (res.value.id) r.pacotes.push(res.value.id);
      const marca = marcaDoPacote(l.leadId, res.value);
      if (!res.value.id && marca.situacao === "parado") await pularLead(l.leadId, marca.etapa, marca.motivo ?? "pacote não foi aberto");
      else r.marcas.push(marca);
    }
  }

  // 5b. Os presos na janela são pulados (sem dono), poucos por rodada, e só se ainda sobrar a chamada dos textos recentes do
  // passo 6 quando ele vai rodar: o lote nunca corta a rodada nem tira o agendamento. O que não couber vai na próxima.
  const reservaDoPasso6 = est.instancia && (pend.prontos.length > 0 || pend.seguimentos.length > 0) ? 1 : 0;
  for (const [lead, motivo] of [...presos].slice(0, LOTE.foraDaJanela)) {
    if (!cabe(1 + Math.max(reservaDoPasso6, reservaDoContato))) break; // o 5b não come o que o passo 5 guardou para o contato
    await pularLead(lead, "analise", motivo);
  }

  // 6. Revisão e agendamento: texto composto por lead e medido contra os recentes; recusado (sem achado, régua, parecido) não
  // agenda. O texto e as peças passam pela revisora; só o aprovado é agendado (o banco exige a aprovação do MESMO texto).
  // Nada vai ao dono (25/11): o lead que nunca recebe é pulado; falha de sistema ou de dado fica parada e tenta de novo.
  // Só preparar: o teto do dia é de envio; o que só fica pronto não o ocupa.
  // só preparar não ocupa o teto de envio: o limite é o orçamento da rodada e a cota da revisora (decisão do dono, 24/11)
  // dois tetos (20270112): o do WhatsApp corta o WhatsApp; os outros canais cabem no maior dos dois (o banco confere o do canal)
  const vagasWa = soPreparar ? Infinity : Math.min(LOTE.agendamento, pend.vagas ?? LOTE.agendamento);
  const vagas = soPreparar ? Infinity : Math.min(LOTE.agendamento, vagasDaRodada(pend));
  const ocupadas = () => r.agendados.length + (r.preparados?.length ?? 0);
  if (!est.instancia || vagas <= 0) return;
  const instancia = est.instancia;
  const base = deps.urlBase.replace(/\/+$/, "");
  let ctx: Contexto | null = null;
  const contexto = async (): Promise<Contexto> => {
    if (!ctx) {
      gastar();
      const recentes = await deps.textosRecentes(org, LIMITE_DE_RECENTES);
      ctx = { deps, org, agora, r, gastar, cabe, instancia, base, recentes, limiteDeParecidos, revisoesRestantes: est.revisoes_restantes ?? Infinity, soPreparar,
        soAbordagem: pend.soAbordagem === true };
    }
    return ctx;
  };
  if ((await primeirosContatos()) === "sem_revisor") return;
  await proximosCanais();

  async function primeirosContatos(): Promise<Fim> {
  // 6a. As aberturas seguradas (20270424) vêm antes de tudo: a Helena reescreve a mesma linha, no mesmo canal.
  if (!soPreparar && deps.aberturasSeguradas && cabe(1 + CUSTO_DO_CONTATO)) {
    gastar();
    const seguradas = await deps.aberturasSeguradas(org, agora);
    for (const s of seguradas) {
      if (!cabe(CUSTO_DO_CONTATO)) break;
      const cs: Contexto = { ...(await contexto()), segurada: { id: s.id, canal: s.canal } };
      const via: ViaDoPedido | undefined = s.canal === "whatsapp" ? undefined : { canal: s.canal, assunto: null, perfil: s.para, dominio: null };
      const p: PacotePronto = {
        pacoteId: s.pacoteId, leadId: s.leadId, token: "", etapas: {}, relatorioId: null, nome: s.nome, segmento: s.segmento,
        cidade: s.cidade, sinais: null, vereditos: s.vereditos,
      };
      const fim = await isolado(cs, s.leadId, "primeiro", () => abrirConversa(cs, p, via));
      if (fim === "sem_revisor") return fim;
    }
  }
  // 6b. Os outros canais (lead sem celular): uma leitura a mais, só quando ainda cabe um contato depois dela.
  let outros: PendentesDosCanais | null = outrosLidos;
  if (pend.prontos.length === 0 && pend.seguimentos.length === 0) {
    if (!outros) {
      if (!deps.pendentesDosCanais || !cabe(2 + CUSTO_DO_CONTATO)) return "seguiu";
      gastar();
      outros = await deps.pendentesDosCanais(org, agora);
    }
    if (outros.prontos.length === 0) return "seguiu";
  }
  const ctx = await contexto();

  for (const p of pend.prontos) {
    if (ocupadas() >= vagasWa) break;
    if (!cabe(custoDoContato(p))) {
      // o corte por orçamento nunca fica em silêncio: o painel mostra por que o texto pronto não foi à revisora
      r.marcas.push({ lead: p.leadId, etapa: "revisao", situacao: "andando", motivo: "na fila da revisão; sem chamadas sobrando nesta rodada, entra na próxima" });
      break;
    }
    const fim = await isolado(ctx, p.leadId, "primeiro", () => primeiroContato(ctx, p));
    if (fim === "sem_revisor") return fim; // nenhum outro lead desta org passa nesta rodada
  }
  // seguimento só existe depois de um envio; com o envio desligado ele espera o envio voltar
  for (const s of soPreparar ? [] : pend.seguimentos) {
    if (ocupadas() >= vagasWa || !cabe(CUSTO_DO_SEGUIMENTO)) break;
    const fim = await isolado(ctx, s.leadId, "seguimento", () => seguimentoDoLead(ctx, s));
    if (fim === "sem_revisor") return fim;
  }

  // 6c. Sem celular: e-mail (automático, só com domínio verificado) > Instagram > LinkedIn (fila de envio manual).
  if (!outros && deps.pendentesDosCanais && ocupadas() < vagas && cabe(1 + CUSTO_DO_CONTATO)) {
    gastar();
    outros = await deps.pendentesDosCanais(org, agora);
  }
  for (const p of outros?.prontos ?? []) {
    if (ocupadas() >= vagas || !cabe(custoDoContato(p))) break;
    const esc = escolherCanal({ temCelular: false, temEmail: p.temEmail, instagram: p.instagram, siteUrl: p.siteUrl }, outros!.email);
    if (esc.canal === null || esc.canal === "whatsapp") {
      // e-mail desligado e nenhum perfil: espera (o domínio verificado liga o e-mail); não é culpa do lead
      r.marcas.push({ lead: p.leadId, etapa: "mensagem", situacao: "parado", motivo: esc.canal === null ? esc.motivo : "sem canal" });
      continue;
    }
    const via: ViaDoPedido = { canal: esc.canal, assunto: null, perfil: esc.perfil, dominio: outros!.email.ativo ? outros!.email.dominio : null };
    const fim = await isolado(ctx, p.leadId, "primeiro", () => primeiroContato(ctx, p, via));
    if (fim === "sem_revisor") return fim;
  }
  return "seguiu";
  }

  // 6d. Todos os canais (regra do dono, 24/11): o lead que o piloto já está abordando recebe o canal seguinte da ordem
  // (WhatsApp → e-mail → Instagram → LinkedIn), 3 h depois do anterior e dentro da janela, e o seguimento de cada canal.
  // O banco escolhe o item e o horário (`hub_piloto_pendentes_proximos_canais`); aqui o texto é composto, revisado e
  // agendado para aquele horário. Instagram e LinkedIn continuam na fila de envio assistido.
  // Só preparar: nada saiu, então não há canal seguinte (ele só vem depois de o anterior sair) nem seguimento.
  async function proximosCanais(): Promise<void> {
    if (soPreparar || !deps.proximosCanais || ocupadas() >= vagas || !cabe(2 + CUSTO_DO_SEGUIMENTO)) return;
    gastar();
    const prox = await deps.proximosCanais(org, agora);
    if (prox.itens.length === 0) return;
    const c = await contexto();
    for (const it of prox.itens) {
      if (ocupadas() >= vagas) break;
      if (!cabe(it.tipo === "primeiro" ? custoDoContato(it) : CUSTO_DO_SEGUIMENTO)) break;
      const doLead = new Set(it.textosDoLead.map((t) => t.trim()));
      const recentes = c.recentes.filter((t) => !doLead.has(t.trim()));
      const antes = recentes.length;
      const cl: Contexto = { ...c, recentes, liberarEm: it.liberarEm };
      const fim = await isolado(cl, it.leadId, it.tipo, () => canalSeguinte(cl, it, prox.email));
      c.revisoesRestantes = cl.revisoesRestantes;
      c.recentes.unshift(...cl.recentes.slice(0, cl.recentes.length - antes)); // o agendado agora conta para os próximos
      if (fim === "sem_revisor") return;
    }
  }
}

type Contexto = {
  deps: DepsDoCiclo; org: string; agora: Date; r: RodadaDaOrg; gastar: (n?: number) => void; cabe: (n: number) => boolean;
  instancia: string; base: string; recentes: string[];
  /** O limite de textos parecidos da saúde do piloto, lido do banco nesta rodada (20270522). */
  limiteDeParecidos?: number;
  /** Teto diário da revisora (re-revisão 3): cada revisão paga desconta; zerado, a org espera o dia seguinte. */
  revisoesRestantes: number;
  /** Envio desligado: o aprovado fica pronto, aguardando envio; nada é conferido na agenda, publicado nem agendado. */
  soPreparar: boolean;
  /** O horário do contato na cadência de todos os canais (6d). Sem ele, agora. */
  liberarEm?: Date;
  /** O canal seguinte de um lead já em abordagem (6d): texto recusado tira só aquele canal, não o lead. */
  emCadencia?: boolean;
  /** `so_abordagem`: não há relatório, e o seguimento é o curto, medido contra a ficha. */
  soAbordagem: boolean;
  /** A linha segurada (20270424) que este contato reescreve: o agendamento volta para ela, no mesmo canal. */
  segurada?: { id: string; canal: Canal };
};
type Fim = "seguiu" | "sem_revisor";

/** Um lead não derruba a org: erro de banco no meio do caminho marca o lead como falho e a rodada segue. O corte, não. */
async function isolado(c: Contexto, leadId: string, tipo: "primeiro" | "seguimento", fn: () => Promise<Fim>): Promise<Fim> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Corte) throw e;
    console.error(`[piloto] ${tipo} do lead ${leadId} falhou:`, erroDe(e));
    c.r.recusas.push({ leadId, tipo, motivo: "erro" });
    c.r.marcas.push({ lead: leadId, etapa: "revisao", situacao: "falhou", motivo: `erro: ${erroDe(e)}`.slice(0, 300) });
    return "seguiu";
  }
}

/**
 * Falha de sistema ou de dado (coordenação, 25/11): nada vai ao dono. O lead fica `falhou` com o motivo e tenta de novo na
 * rodada seguinte; no 3º erro em 24 h o banco o segura até 24 h depois do 1º (20270128). Sem esse freio, o veredito que não
 * grava pagaria a revisora em toda rodada (o disjuntor só conta o que foi gravado).
 */
function tentaDeNovo(c: Contexto, leadId: string, etapa: EtapaDoLead, motivo: string): void {
  c.r.marcas.push({ lead: leadId, etapa, situacao: "falhou", motivo: `${motivo}; tenta de novo na próxima rodada`.slice(0, 300) });
}

/** O lead que nunca recebe (número já contatado e afins): sai da cadeia com o motivo gravado, sem dono. */
async function pular(c: Contexto, leadId: string, etapa: EtapaDoLead, motivo: string): Promise<void> {
  c.gastar();
  try {
    await c.deps.pular(c.org, leadId, etapa, `pulado: ${motivo}`.slice(0, 280), c.agora);
  } catch (e) {
    if (e instanceof Corte) throw e;
    console.error(`[piloto] lead ${leadId} não foi pulado:`, erroDe(e));
    tentaDeNovo(c, leadId, etapa, `${motivo} (não foi pulado: ${erroDe(e)})`);
  }
}

/**
 * O aprovado anterior serve para este canal? O texto de e-mail traz o assunto; a DM é a versão curta (variante `.dm`);
 * o do WhatsApp, nenhum dos dois. Texto de um canal nunca sai por outro (revisão Fable).
 */
export const reusoServe = (texto: string, variante: string | undefined, via?: ViaDoPedido) => {
  const deEmail = texto.startsWith(PREFIXO_DO_ASSUNTO);
  const deDm = !deEmail && (variante ?? "").endsWith(".dm");
  if (via?.canal === "email") return deEmail;
  if (via?.canal === "instagram" || via?.canal === "linkedin") return deDm;
  return !deEmail && !deDm;
};

/** Só preparar: o aprovado para aqui, sem custo, até o envio ser religado (aí segue pelo reuso, sem pagar a revisora). */
function prontoSemEnvio(c: Contexto, leadId: string): Fim {
  (c.r.preparados ??= []).push(leadId);
  c.r.marcas.push({ lead: leadId, etapa: "mensagem", situacao: "andando", motivo: "pronto, aguardando envio (envio desligado)" });
  return "seguiu";
}

/**
 * O aprovado do primeiro contato só se reusa se foi a Helena quem escreveu (revisão Sonnet, 24/11): o veredito de um texto
 * do código antigo, ainda dentro das 24 h, sairia sem passar por ela. O dono excluiu esse caminho por completo.
 */
export const escritoPelaHelena = (variante: string | undefined) => /^(s[as]\.)?helena\./.test(variante ?? "");

/** O canal do texto que a Helena escreve: o WhatsApp (sem via), o e-mail (com assunto) ou a DM (no limite de caracteres). */
const canalDaHelena = (via?: ViaDoPedido): CanalDaRedatora => (!via ? "whatsapp" : via.canal === "email" ? "email" : "dm");

type Escrita = Exclude<AbordagemEscrita, { naFila: true }>;

/**
 * O passo da Helena, o mesmo no primeiro contato e no seguimento (dono, 24/11: "NADA produzido por código/regras"). A 1ª
 * chamada já vem reservada no custo do contato; cada outra (o pedido de correção) só sai se couber junto com `resto`, senão
 * o lead espera a próxima rodada sem gastar tentativa. Devolve `null` quando não há texto nesta rodada (na fila ou sem a
 * Helena), com a marca do porquê.
 */
async function pelaHelena(
  c: Contexto, leadId: string, etapa: EtapaDoLead, entrada: Omit<EntradaDaRedatora, "agora" | "recentes" | "limiteDeParecidos">, resto: number,
  /** Quem monta o laço: a abordagem de sempre ou a abertura curta (`abertura.ts`). */
  escritor?: (chamar: ChamarRedatora, metodo: string | null) => Promise<AbordagemEscrita>,
): Promise<Escrita | null> {
  const { deps, org, agora, r } = c;
  if (!deps.helena) {
    r.marcas.push({ lead: leadId, etapa, situacao: "parado", motivo: "sem a Helena configurada: nenhuma mensagem é escrita" });
    return null;
  }
  const limiteDeParecidos = c.limiteDeParecidos;
  if (limiteDeParecidos === undefined) {
    // sem o limite da saúde não há como saber se o texto derruba o número: nada é escrito nem agendado
    r.marcas.push({ lead: leadId, etapa, situacao: "parado", motivo: "sem o limite de textos parecidos do banco: nenhuma mensagem é escrita" });
    return null;
  }
  c.gastar(CUSTO_DA_HELENA);
  let pagas = 0;
  const podeChamar = () => {
    if (pagas++ === 0) return true;
    if (!c.cabe(1 + resto)) return false;
    c.gastar();
    return true;
  };
  const metodo = (await deps.metodoDaHelena?.(org)) ?? null;
  const chamar = deps.helena(org, leadId, agora, podeChamar);
  const escrita = escritor ? await escritor(chamar, metodo) : await escreverAbordagem({ ...entrada, agora, recentes: c.recentes, limiteDeParecidos, metodo }, chamar);
  if ("naFila" in escrita) {
    r.marcas.push({ lead: leadId, etapa, situacao: "andando", motivo: `na fila da Helena (tentativa ${escrita.tentativas}); o texto entra na próxima rodada` });
    return null;
  }
  return escrita;
}

/**
 * O texto da Helena pronto para julgar: a saudação de agora (o pedido respondido numa hora pode ser lido na seguinte: a
 * chave ignora a saudação), a variante do canal (`.dm` na DM) e, no e-mail, o assunto dela junto do corpo, que é o que a
 * revisora julga e o banco confere (`revisadoDoEmail`, só formatação).
 */
function textoDaHelena(e: Extract<Escrita, { autora: "helena" }>, base: string, canal: CanalDaRedatora, agora: Date) {
  // cabeçalho em negrito (dono, 28/11) no texto novo, antes da revisora: o md5 aprovado já o leva e o reuso volta igual.
  // E-mail não leva; a DM leva sem asteriscos (o Instagram não renderiza).
  const texto = comCabecalho(comSaudacaoDaHora(e.texto, agora), canal === "email" ? "email" : canal === "dm" ? "instagram" : "whatsapp");
  const assunto = canal === "email" ? (e.assunto ?? null) : null;
  return {
    texto, assunto, similaridade: e.similaridade,
    variante: canal === "dm" ? `${base}.dm` : base,
    revisado: assunto ? revisadoDoEmail(assunto, texto) : texto,
  };
}

/** Abaixo do limite da saúde contra o que já saiu. Sem o limite do banco, nada está longe o bastante. */
const longeDoQueSaiu = (c: Contexto, texto: string) =>
  c.limiteDeParecidos !== undefined && maiorSimilaridade(texto, c.recentes) < c.limiteDeParecidos;

/**
 * O aprovado de antes só volta se, como sairia agora, continua longe do que saiu desde então; parecido, a Helena escreve
 * outro. No e-mail mede o corpo; o que não separa assunto e corpo segue para a recusa pela régua.
 */
function reusoContinuaLonge(c: Contexto, texto: string, via?: ViaDoPedido): boolean {
  const revisado = comSaudacaoDaHora(texto, c.agora);
  const corpo = via?.canal === "email" ? separarEmail(revisado)?.corpo : revisado;
  return corpo === undefined || longeDoQueSaiu(c, corpo);
}

/** O texto saiu parecido e a reescrita também: nada é agendado e a equipe ganha uma tarefa (uma por lead). */
async function tarefaDoParecido(c: Contexto, leadId: string, tipo: "primeiro" | "seguimento", p: Extract<Escrita, { parada: true }>): Promise<void> {
  if (!c.deps.tarefaDaAbertura) return;
  c.gastar();
  const motivo = (p.ultimoMotivo ?? p.motivo) === "texto_parecido"
    ? `o texto da Helena continuou parecido com mensagens já enviadas depois de ${p.tentativas} tentativas`
    : `o texto da Helena saiu parecido com mensagens já enviadas e a reescrita não serviu (último motivo: ${p.ultimoMotivo}) depois de ${p.tentativas} tentativas`;
  await c.deps.tarefaDaAbertura(c.org, leadId, motivo, c.agora, tipo);
}

/**
 * Sem fato verificado, ou sem texto que passe: nada genérico sai e o lead vira tarefa da equipe (dono, item 141). Canal
 * seguinte da cadência: sai também só aquele canal (os outros seguem), como toda recusa de texto.
 */
async function aberturaParaAEquipe(c: Contexto, p: PacotePronto, codigo: string, motivo: string, via?: ViaDoPedido): Promise<Fim> {
  if (c.segurada) {
    // a linha segurada sai da lista de reescrita e o lead continua travado, com a equipe
    c.r.recusas.push({ leadId: p.leadId, tipo: "primeiro", motivo: codigo });
    c.gastar();
    await c.deps.encerrarAberturaSegurada?.(c.org, c.segurada.id, motivo, c.agora);
  } else if (c.emCadencia) await recusarCanal(c, p.leadId, p.pacoteId, via?.canal ?? "whatsapp", "primeiro", codigo);
  else {
    c.r.recusas.push({ leadId: p.leadId, tipo: "primeiro", motivo: codigo });
    c.r.marcas.push({ lead: p.leadId, etapa: "mensagem", situacao: "parado", motivo: `abertura não saiu: ${motivo}; virou tarefa da equipe`.slice(0, 300) });
  }
  if (!c.deps.tarefaDaAbertura) return "seguiu";
  c.gastar();
  await c.deps.tarefaDaAbertura(c.org, p.leadId, motivo, c.agora);
  return "seguiu";
}

/**
 * O primeiro contato do WhatsApp e da DM (item 141): a abertura curta da Helena, com um fato do cadastro. Sem peças, sem
 * link e sem relatório. Passa pela régua em código E pela revisora (outro modelo). Texto antigo aprovado não é reusado.
 */
async function abrirConversa(c: Contexto, p: PacotePronto, via?: ViaDoPedido): Promise<Fim> {
  const ficha = fichaDaAbertura({ nome: p.nome, segmento: p.segmento, cidade: p.cidade });
  if (!ficha) return aberturaParaAEquipe(c, p, "abertura_sem_fato", "o cadastro não tem um segmento que sirva de fato", via);
  const canal = via ? "dm" as const : "whatsapp" as const;
  const familia = familiaDaVia(via);
  const limite = c.limiteDeParecidos;
  if (limite === undefined) {
    // sem o limite da saúde não há como saber se o texto derruba o número: nada é escrito nem agendado
    c.r.marcas.push({ lead: p.leadId, etapa: "mensagem", situacao: "parado", motivo: "sem o limite de textos parecidos do banco: nenhuma abertura é escrita" });
    return "seguiu";
  }
  const reuso = aprovadoParaReusar(daFamilia(p.vereditos, familia), "primeiro");
  // o aprovado de antes só volta se continua longe do que saiu desde então; parecido, a Helena escreve outro
  if (reuso && ehVarianteDaAbertura(reuso.variante) && reusoServe(reuso.texto, reuso.variante, via)
    && conferirAbertura(reuso.texto, ficha).ok && reusoContinuaLonge(c, reuso.texto)) {
    return c.soPreparar ? prontoSemEnvio(c, p.leadId) : reusarPrimeiro(c, p, reuso, via);
  }
  const escrita = await pelaHelena(c, p.leadId, "mensagem",
    { leadId: p.leadId, nome: p.nome, segmento: p.segmento, achados: [], oferta: null, links: {} },
    Math.max(0, custoDoContato(p) - CUSTO_DAS_PECAS - CUSTO_DA_HELENA),
    (chamar, metodo) => escreverAbertura({ ficha, canal, recentes: c.recentes, limiteDeParecidos: limite, metodo, ...notasDaRevisora(daFamilia(p.vereditos, familia), "primeiro") }, chamar));
  if (!escrita) return "seguiu";
  if ("parada" in escrita) return aberturaParaAEquipe(c, p, `helena_${escrita.motivo}`, `a Helena parou depois de ${escrita.tentativas} tentativas (${escrita.motivo})`, via);
  const t = textoDaHelena(escrita, VARIANTE_DA_ABERTURA, canal, c.agora);
  // o cabeçalho entra depois do laço: a régua confere de novo o texto exato que vai à revisora e à fila
  const regua = conferirAbertura(t.texto, ficha);
  if (!regua.ok) return aberturaParaAEquipe(c, p, "abertura_fora_da_regua", regua.motivo, via);
  const v = await julgar(c, p.leadId, p.pacoteId, "primeiro", t.texto, t.variante, p.vereditos, {
    tipo: "primeiro", urlBase: c.base, lead: { nome: p.nome, segmento: p.segmento, cidade: p.cidade },
    mensagem: t.texto, relatorio: null, site: null, demo: null, proposta: null, abertura: ficha,
  });
  if (v !== "aprovado") return v === "sem_revisor" ? "sem_revisor" : "seguiu";
  if (c.soPreparar) return prontoSemEnvio(c, p.leadId);
  await agendarOuEspera(c, {
    leadId: p.leadId, pacoteId: p.pacoteId, tipo: "primeiro", texto: t.texto, variante: t.variante, similaridade: t.similaridade,
    ...(via ? { via: { ...via, assunto: null } } : {}),
  });
  return "seguiu";
}

async function primeiroContato(c: Contexto, p: PacotePronto, via?: ViaDoPedido): Promise<Fim> {
  if (canalDaHelena(via) !== "email") return abrirConversa(c, p, via);
  const aprovado = aprovadoParaReusar(daFamilia(p.vereditos, familiaDaVia(via)), "primeiro");
  // sem pacote (só abordagem) o texto não leva link nenhum: o aprovado antes, com link de relatório, é reescrito (revisão Sonnet)
  const reuso = aprovado && escritoPelaHelena(aprovado.variante) && !levaPecaQueNaoSai(aprovado.texto, p)
    && (p.pacoteId !== null || !/https?:\/\/|\/[rp]\//i.test(aprovado.texto)) && reusoContinuaLonge(c, aprovado.texto, via) ? aprovado : null;
  if (c.soPreparar && reuso && reusoServe(reuso.texto, reuso.variante, via)) return prontoSemEnvio(c, p.leadId);
  if (reuso && reusoServe(reuso.texto, reuso.variante, via) && (p.relatorioPublicado || !p.relatorioId || p.tokenDoRelatorio)) return reusarPrimeiro(c, p, reuso, via);
  const { deps, org, agora, r } = c;
  const soAbordagem = p.pacoteId === null;
  if (!soAbordagem) c.gastar(CUSTO_DAS_PECAS);
  const pecas = soAbordagem ? SEM_PECAS : await deps.pecas(org, p);
  const analise = pecas.relatorio?.analise ?? null;
  // lead sem necessidades gravadas: as do pacote saíram da análise medida no relatório (a régua do pacote real)
  const necessidades = necessidadesOuDaAnalise({ sinais: p.sinais, site_url: p.siteUrl ?? null, instagram: p.instagram ?? null }, analise);
  // lead sem site (F1): a mensagem apresenta as duas páginas dele, sem achado, sem relatório e sem medição
  const semSite = ehPecasSemSite(pecas.demo) && p.etapas.demo?.status === "pronto" ? pecas.demo : null;
  const achados = semSite || soAbordagem ? [] : achadosDoLead(analise, necessidades, p.segmento);
  // sem achado (decisão do dono, 24/11: segue mesmo assim) o texto só se apresenta: o relatório "do que medimos" não é
  // linkado nem publicado, e a abordagem vai com as prévias públicas que houver
  const rel = achados.length > 0 ? pecas.relatorio : null;
  if (rel && !rel.url && rel.tokenNovo && rel.tokenNovo !== p.tokenDoRelatorio) {
    // o link entra no texto que a revisora julga: token fixo por lead, senão o md5 muda a cada rodada e ela é paga de novo
    c.gastar();
    rel.tokenNovo = await deps.fixarToken(org, p.leadId, rel.tokenNovo, agora);
  }
  const linkDoRelatorio = rel ? (rel.url ?? (rel.tokenNovo ? `${c.base}/r/${rel.tokenNovo}` : null)) : null;
  // a Helena escreve (dono, 24/11: "Se a IA falhar, corrige e prossegue"; nada de frase fixa por código), já no canal: o
  // e-mail com o assunto dela, a DM dentro do limite. Cada tentativa é um pedido na fila do daemon (redatora.ts)
  const canal = canalDaHelena(via);
  const escrita = await pelaHelena(c, p.leadId, "mensagem", {
    leadId: p.leadId, nome: p.nome, segmento: p.segmento, cidade: p.cidade ?? undefined,
    achados,
    oferta: analisarNegocio({ segmento: p.segmento, necessidades, analise }).oferta,
    links: soAbordagem ? {} : linksDoPacote(p, deps.urlBase, linkDoRelatorio, pecas.demo),
    temProposta: pecas.proposta != null && !retida(p, "proposta"),
    canal,
    ...notasDaRevisora(daFamilia(p.vereditos, familiaDaVia(via)), "primeiro"),
    ...(semSite ? { semSite: { faixa: faixaDaMensagem(semSite) } } : {}),
  }, Math.max(0, custoDoContato(p) - CUSTO_DAS_PECAS - CUSTO_DA_HELENA));
  if (!escrita) return "seguiu";
  if ("parada" in escrita) {
    if (escrita.motivo === "texto_parecido") await tarefaDoParecido(c, p.leadId, "primeiro", escrita);
    // esgotado o teto, nada sai. Canal seguinte da cadência: sai só aquele canal, como qualquer recusa do texto (os outros
    // seguem, sem dono)
    if (c.emCadencia) return recusarCanal(c, p.leadId, p.pacoteId, via?.canal ?? "whatsapp", "primeiro", `helena_${escrita.motivo}`);
    // sem dono (dono, 25/11: "tudo automático sem interação humana"): o lead espera e a Helena tenta de novo no dia
    // seguinte, quando a chave dos pedidos muda (helena-pela-fila.ts). O pacote segue `pronto`
    r.recusas.push({ leadId: p.leadId, tipo: "primeiro", motivo: `helena_${escrita.motivo}` });
    r.marcas.push({ lead: p.leadId, etapa: "mensagem", situacao: "parado",
      motivo: `a Helena parou depois de ${escrita.tentativas} tentativas (${escrita.motivo}); tenta de novo quando o pedido mudar (notas novas ou cadastro novo)` });
    return "seguiu";
  }
  // "sa." marca o texto sem achado e "ss." o de lead sem site: nos dois, o relatório não é publicado
  const t = textoDaHelena(escrita, semSite ? `ss.${VARIANTE_DA_HELENA}` : achados.length ? VARIANTE_DA_HELENA : `sa.${VARIANTE_DA_HELENA}`, canal, agora);

  const v = await julgar(c, p.leadId, p.pacoteId, "primeiro", t.revisado, t.variante, p.vereditos, {
    tipo: "primeiro", urlBase: c.base, lead: { nome: p.nome, segmento: p.segmento, cidade: p.cidade },
    mensagem: t.revisado, relatorio: rel?.doc ?? null, site: retida(p, "site") ? null : pecas.site, demo: semSite || retida(p, "demo") ? null : pecas.demo, proposta: retida(p, "proposta") ? null : pecas.proposta,
    semAchado: achados.length === 0,
    ...(semSite ? { semSite: { resumo: resumoDasPecasSemSite(semSite), faixa: faixaDaMensagem(semSite) } } : {}),
  });
  if (v !== "aprovado") return v === "sem_revisor" ? "sem_revisor" : "seguiu";
  if (c.soPreparar) return prontoSemEnvio(c, p.leadId);

  const pedido: Pedido = {
    leadId: p.leadId, pacoteId: p.pacoteId, tipo: "primeiro" as const, texto: t.texto, variante: t.variante, similaridade: t.similaridade,
    ...(via ? { via: { ...via, assunto: t.assunto ?? null } } : {}),
  };
  if (rel && !rel.url && rel.tokenNovo) {
    if (!(await conferiuOuParou(c, pedido)) || !(await publicouOuEspera(c, p.leadId, rel.id, rel.tokenNovo))) return "seguiu";
  }
  await agendarOuEspera(c, pedido);
  return "seguiu";
}

async function recusarPrimeiro(c: Contexto, p: PacotePronto, motivo: string, via?: ViaDoPedido): Promise<Fim> {
  const { deps, org, agora, r } = c;
  // canal seguinte (inclusive o WhatsApp de quem já recebeu o e-mail): sai só aquele canal, o lead segue nos outros
  if (c.emCadencia) return recusarCanal(c, p.leadId, p.pacoteId, via?.canal ?? "whatsapp", "primeiro", motivo);
  r.recusas.push({ leadId: p.leadId, tipo: "primeiro", motivo });
  c.gastar();
  const gravou = await deps.descartar({ org, instancia: c.instancia, leadId: p.leadId, pacoteId: p.pacoteId ?? null, tipo: "primeiro", motivo, agora });
  if (gravou) r.marcas.push({ lead: p.leadId, etapa: "mensagem", situacao: "parado", motivo: `texto recusado: ${motivo}` });
  // o descarte só não grava quando o número já tem contato (ou o lead sumiu): é o "número já contatado", que pula (25/11)
  else await pular(c, p.leadId, "mensagem", `texto recusado e o número já tem contato: ${motivo}`);
  return "seguiu";
}

/** Põe o relatório no ar com o token do texto. Falhou: não agenda (o link estaria morto) e tenta de novo na próxima rodada. */
async function publicouOuEspera(c: Contexto, leadId: string, relatorioId: string, token: string): Promise<boolean> {
  c.gastar(CUSTO_DE_PUBLICAR);
  try {
    await c.deps.publicarRelatorio(c.org, relatorioId, token);
    return true;
  } catch (e) {
    if (e instanceof Corte) throw e;
    // sem dono (coordenação, 25/11): o texto aprovado é reusado na próxima rodada, sem nova revisão paga
    c.r.recusas.push({ leadId, tipo: "primeiro", motivo: "relatorio_nao_publicado" });
    tentaDeNovo(c, leadId, "relatorio", `relatório não publicado: ${erroDe(e)}`);
    return false;
  }
}

/**
 * Re-revisão 3: o texto já aprovado (24 h, sem reprovação mais nova) volta igual, só com a saudação da hora (o md5 não
 * muda). Sem peças e sem revisora; quem chama mede de novo a similaridade contra o que saiu desde então.
 */
async function reusarPrimeiro(c: Contexto, p: PacotePronto, reuso: VereditoAnterior & { texto: string }, via?: ViaDoPedido): Promise<Fim> {
  const revisado = comSaudacaoDaHora(reuso.texto, c.agora);
  const email = via?.canal === "email" ? separarEmail(revisado) : null;
  if (via?.canal === "email" && !email) return recusarPrimeiro(c, p, "regua", via);
  const texto = email ? email.corpo : revisado;
  // quem chama já mediu contra o limite (`reusoContinuaLonge`)
  const similaridade = maiorSimilaridade(texto, c.recentes);
  const pedido: Pedido = {
    leadId: p.leadId, pacoteId: p.pacoteId, tipo: "primeiro" as const, texto, variante: reuso.variante ?? "reuso", similaridade,
    ...(via ? { via: { ...via, assunto: email?.assunto ?? null } } : {}),
  };
  // texto "sem achado" (variante `sa.`) e a abertura curta não levam o relatório: não há o que publicar
  if (p.relatorioId && !p.relatorioPublicado && p.tokenDoRelatorio && !ehVarianteDeApresentacao(reuso.variante) && !ehVarianteDaAbertura(reuso.variante)) {
    c.gastar();
    const url = (await c.deps.relatorio(c.org, p.relatorioId))?.url ?? null;
    if (!url && (!(await conferiuOuParou(c, pedido)) || !(await publicouOuEspera(c, p.leadId, p.relatorioId, p.tokenDoRelatorio)))) return "seguiu";
  }
  await agendarOuEspera(c, pedido);
  return "seguiu";
}

/** O que sobra do custo do seguimento depois da 1ª chamada da Helena: a revisora e o agendamento. */
const RESTO_DO_SEGUIMENTO = CUSTO_DO_SEGUIMENTO - 1 - CUSTO_DA_HELENA;

/** O pedido do seguimento: sem achado nem oferta (a 1ª mensagem já disse), só o relatório, se houver. */
const entradaDoSeguimento = (
  leadId: string, nome: string, segmento: string, cidade: string | null | undefined, relatorio: string | null,
  canal: CanalDaRedatora, assuntoAnterior: string | null | undefined, ss: SemSiteDoSeguimento | null = null,
): Omit<EntradaDaRedatora, "agora" | "recentes" | "limiteDeParecidos"> => ({
  leadId, nome, segmento, cidade: cidade ?? undefined, achados: [], oferta: null,
  links: ss ? ss.links : relatorio ? { relatorio } : {}, tipo: "seguimento", canal, assuntoAnterior: assuntoAnterior ?? null,
  ...(ss ? { semSite: { faixa: ss.faixa } } : {}),
});

type SemSiteDoSeguimento = { links: { presenca: string; paginaDeLinks: string }; faixa: string | null; resumo: string };

/**
 * O seguimento do lead sem site leva as duas páginas dele e a régua sem site, como o primeiro contato (revisão Sonnet).
 * Lead sem site não tem relatório: a leitura do pacote usa a chamada que o relatório usaria (`CUSTO_DO_SEGUIMENTO` igual).
 */
async function semSiteDoSeguimento(c: Contexto, pacoteId: string | null, relatorioId: string | null): Promise<SemSiteDoSeguimento | null> {
  if (relatorioId || !pacoteId || !c.deps.semSiteDoPacote) return null;
  c.gastar();
  const p = await c.deps.semSiteDoPacote(c.org, pacoteId);
  if (!p) return null;
  const raiz = `${c.base.replace(/\/+$/, "")}/p/${p.token}`;
  return { links: { presenca: `${raiz}/presenca`, paginaDeLinks: `${raiz}/links` }, faixa: faixaDaMensagem(p.pecas), resumo: resumoDasPecasSemSite(p.pecas) };
}

type LeadDoSeguimento = Pick<SeguimentoVencido, "leadId" | "pacoteId" | "nome" | "segmento" | "cidade" | "vereditos">;

/**
 * O seguimento em `so_abordagem` (item 141): não há relatório, e a revisora reprovava todo seguimento por falta de achado.
 * Segue o desenho da abertura: UM fato da ficha, uma ou duas frases, pergunta no fim, régua em código E revisora contra a
 * ficha. Sem fato, ou sem texto que passe, nada sai e o lead vira tarefa da equipe.
 */
async function seguimentoCurto(c: Contexto, s: LeadDoSeguimento, via?: ViaDoPedido, assuntoAnterior?: string | null): Promise<Fim> {
  const familia = familiaDaVia(via);
  const canal = canalDaHelena(via);
  // a tarefa nasce antes de o lead sair da fila: se ela falhar, a próxima rodada tenta de novo
  const paraAEquipe = async (codigo: string, motivo: string): Promise<Fim> => {
    if (c.deps.tarefaDaAbertura) {
      c.gastar();
      await c.deps.tarefaDaAbertura(c.org, s.leadId, motivo, c.agora, "seguimento");
    }
    return via ? recusarCanal(c, s.leadId, s.pacoteId, via.canal, "seguimento", codigo) : recusarSeguimento(c, s, codigo);
  };
  const ficha = fichaDaAbertura({ nome: s.nome, segmento: s.segmento, cidade: s.cidade });
  if (!ficha) return paraAEquipe("seguimento_sem_fato", "o cadastro não tem um segmento que sirva de fato");
  // o e-mail vai no mesmo fio: o assunto é o "Re:" do que já foi, nunca um assunto novo
  const anterior = (assuntoAnterior ?? "").trim().replace(/^(?:re:\s*)+/i, "");
  if (via?.canal === "email" && !anterior) return paraAEquipe("seguimento_sem_assunto", "o assunto do primeiro e-mail não foi encontrado");
  const assunto = via?.canal === "email" ? `Re: ${anterior}` : null;
  const limite = c.limiteDeParecidos;
  if (limite === undefined) {
    c.r.marcas.push({ lead: s.leadId, etapa: "atendimento", situacao: "parado", motivo: "sem o limite de textos parecidos do banco: nenhuma mensagem é escrita" });
    return "seguiu";
  }
  const corpoDe = (texto: string) => (via?.canal === "email" ? separarEmail(texto)?.corpo : texto);
  const reuso = aprovadoParaReusar(daFamilia(s.vereditos, familia), "seguimento");
  const corpoDoReuso = reuso ? corpoDe(reuso.texto) : undefined;
  if (reuso && corpoDoReuso && ehVarianteDoSeguimentoCurto(reuso.variante) && reusoServe(reuso.texto, reuso.variante, via)
    && conferirSeguimento(corpoDoReuso, ficha).ok && reusoContinuaLonge(c, reuso.texto, via)) {
    const email = via?.canal === "email" ? separarEmail(reuso.texto) : null;
    await agendarOuEspera(c, { leadId: s.leadId, pacoteId: s.pacoteId, tipo: "seguimento", texto: corpoDoReuso, variante: reuso.variante!,
      similaridade: maiorSimilaridade(corpoDoReuso, c.recentes), ...(via ? { via: { ...via, assunto: email?.assunto ?? null } } : {}) });
    return "seguiu";
  }
  const escrita = await pelaHelena(c, s.leadId, "atendimento",
    { leadId: s.leadId, nome: s.nome, segmento: s.segmento, achados: [], oferta: null, links: {}, tipo: "seguimento" }, RESTO_DO_SEGUIMENTO,
    (chamar, metodo) => escreverAbertura({ tipo: "seguimento", ficha, canal: canal === "whatsapp" ? "whatsapp" : "dm", recentes: c.recentes, limiteDeParecidos: limite, metodo,
      ...notasDaRevisora(daFamilia(s.vereditos, familia), "seguimento") }, chamar));
  if (!escrita) return "seguiu";
  if ("parada" in escrita) return paraAEquipe(`helena_${escrita.motivo}`, `a Helena parou depois de ${escrita.tentativas} tentativas (${escrita.motivo})`);
  // o e-mail sai sem o cabeçalho de conversa
  const t = textoDaHelena({ ...escrita, ...(assunto ? { assunto } : {}) }, VARIANTE_DO_SEGUIMENTO_CURTO, canal, c.agora);
  // o cabeçalho entra depois do laço: a régua confere de novo o texto exato que vai à revisora e à fila
  const regua = conferirSeguimento(t.texto, ficha);
  if (!regua.ok) return paraAEquipe("seguimento_fora_da_regua", regua.motivo);
  const v = await julgar(c, s.leadId, s.pacoteId, "seguimento", t.revisado, t.variante, s.vereditos, {
    tipo: "seguimento", urlBase: c.base, lead: { nome: s.nome, segmento: s.segmento, cidade: s.cidade ?? null },
    mensagem: t.revisado, relatorio: null, site: null, demo: null, proposta: null, abertura: ficha,
  });
  if (v !== "aprovado") return v === "sem_revisor" ? "sem_revisor" : "seguiu";
  await agendarOuEspera(c, { leadId: s.leadId, pacoteId: s.pacoteId, tipo: "seguimento", texto: t.texto, variante: t.variante, similaridade: t.similaridade,
    ...(via ? { via: { ...via, assunto: t.assunto } } : {}) });
  return "seguiu";
}

async function seguimentoDoLead(c: Contexto, s: SeguimentoVencido): Promise<Fim> {
  if (c.soAbordagem) return seguimentoCurto(c, s);
  const { deps, org, agora } = c;
  // só o aprovado do WhatsApp: a Helena também escreve o seguimento de e-mail e de DM (revisão Sonnet)
  const reuso = aprovadoParaReusar(daFamilia(s.vereditos, "whatsapp"), "seguimento");
  if (reuso && escritoPelaHelena(reuso.variante) && reusoServe(reuso.texto, reuso.variante) && !levaPecaQueNaoSai(reuso.texto, s)
    && reusoContinuaLonge(c, reuso.texto)) {
    const texto = comSaudacaoDaHora(reuso.texto, agora);
    await agendarOuEspera(c, { leadId: s.leadId, pacoteId: s.pacoteId, tipo: "seguimento", texto, variante: reuso.variante ?? "reuso", similaridade: maiorSimilaridade(texto, c.recentes) });
    return "seguiu";
  }
  let url: string | null = null;
  if (s.relatorioId) {
    c.gastar();
    url = (await deps.relatorio(org, s.relatorioId))?.url ?? null;
  }
  const ss = await semSiteDoSeguimento(c, s.pacoteId, s.relatorioId);
  // a Helena escreve o seguimento também, com o mesmo laço (dono, 24/11: "NADA produzido por código/regras")
  const escrita = await pelaHelena(c, s.leadId, "atendimento",
    { ...entradaDoSeguimento(s.leadId, s.nome, s.segmento, null, url, "whatsapp", null, ss), ...notasDaRevisora(daFamilia(s.vereditos, "whatsapp"), "seguimento") },
    RESTO_DO_SEGUIMENTO);
  if (!escrita) return "seguiu";
  if ("parada" in escrita) {
    // a tarefa nasce antes de o lead sair da fila: se ela falhar, a próxima rodada tenta de novo
    if (escrita.motivo === "texto_parecido") await tarefaDoParecido(c, s.leadId, "seguimento", escrita);
    return recusarSeguimento(c, s, `helena_${escrita.motivo}`);
  }
  const t = textoDaHelena(escrita, ss ? `ss.${VARIANTE_DO_SEGUIMENTO}` : VARIANTE_DO_SEGUIMENTO, "whatsapp", agora);
  const v = await julgar(c, s.leadId, s.pacoteId, "seguimento", t.texto, t.variante, s.vereditos, {
    tipo: "seguimento", urlBase: c.base, lead: { nome: s.nome, segmento: s.segmento, cidade: null },
    mensagem: t.texto, relatorio: null, site: null, demo: null, proposta: null,
    ...(ss ? { semSite: { resumo: ss.resumo, faixa: ss.faixa } } : {}),
  });
  if (v !== "aprovado") return v === "sem_revisor" ? "sem_revisor" : "seguiu";
  await agendarOuEspera(c, { leadId: s.leadId, pacoteId: s.pacoteId, tipo: "seguimento", texto: t.texto, variante: t.variante, similaridade: t.similaridade });
  return "seguiu";
}

async function recusarSeguimento(c: Contexto, s: Pick<SeguimentoVencido, "leadId" | "pacoteId">, motivo: string): Promise<Fim> {
  c.r.recusas.push({ leadId: s.leadId, tipo: "seguimento", motivo });
  c.gastar();
  const gravou = await c.deps.descartar({ org: c.org, instancia: c.instancia, leadId: s.leadId, pacoteId: s.pacoteId ?? null, tipo: "seguimento", motivo, agora: c.agora });
  if (!gravou) await pular(c, s.leadId, "atendimento", `seguimento recusado e o número já tem contato: ${motivo}`);
  return "seguiu";
}

/**
 * O veredito do texto: o já dado nas últimas 24 h para o MESMO texto (sem pagar de novo) ou o da revisora, gravado.
 * Revisora sem veredito válido (resposta inválida, modelo errado): o lead fica parado e tenta de novo na próxima rodada,
 * dentro do freio de revisões pagas (sem dono, coordenação 25/11).
 */
async function julgar(
  c: Contexto, leadId: string, pacoteId: string | null, tipo: "primeiro" | "seguimento", texto: string, variante: string,
  anteriores: VereditoAnterior[] | undefined, pecas: PecasDaRevisao,
): Promise<"aprovado" | "parou" | "sem_revisor"> {
  const { deps, org, agora, r } = c;
  const md5 = md5DoTexto(texto);
  const recente = (anteriores ?? []).find((a) => a.md5 === md5 && (a.tipo ?? tipo) === tipo); // o mais recente primeiro
  if (recente) {
    if (recente.aprovado) return "aprovado";
    r.reprovados.push({ leadId, tipo, motivos: recente.motivos });
    return "parou";
  }
  if (daFamilia(anteriores, familiaDoTexto(texto, variante)).filter((a) => a.pago !== false && !a.fora).length >= REVISOES_PAGAS_POR_DIA) {
    // o freio segura o gasto, não manda ao dono (dono, 25/11): o lead espera a janela de 24 h abrir e segue sozinho
    r.recusas.push({ leadId, tipo, motivo: "disjuntor_da_revisao" });
    r.marcas.push({ lead: leadId, etapa: "revisao", situacao: "parado", motivo: `${REVISOES_PAGAS_POR_DIA} revisões pagas em 24 h; volta quando a janela abrir` });
    return "parou";
  }
  if (c.revisoesRestantes <= 0) {
    r.recusas.push({ leadId, tipo, motivo: "teto_da_revisora" });
    r.marcas.push({ lead: leadId, etapa: "revisao", situacao: "parado", motivo: "teto diário da revisora atingido; volta amanhã" });
    return "sem_revisor";
  }
  // reserva a revisora E a gravação antes de pagar: nunca se paga uma revisão sem orçamento para registrá-la
  c.gastar(2);
  const v = await deps.revisar(pecas, { org, leadId, tipo, agora, texto });
  if (!("indisponivel" in v) && v.revisor !== "regras") c.revisoesRestantes -= 1;
  if ("indisponivel" in v && v.indisponivel === "aguardando_assinatura") {
    // a revisão foi para a fila do daemon do Mac (assinatura): o lead espera a próxima rodada, os outros seguem
    r.recusas.push({ leadId, tipo, motivo: "revisao_aguardando_assinatura" });
    r.marcas.push({ lead: leadId, etapa: "revisao", situacao: "andando", motivo: "na fila da revisora (assinatura no Mac); o veredito entra na próxima rodada" });
    return "parou";
  }
  if ("indisponivel" in v) {
    r.recusas.push({ leadId, tipo, motivo: `revisao_${v.indisponivel}` });
    if (v.indisponivel === "sem_revisor" || v.indisponivel === "revisor_fora") {
      // sem revisão não sai nada; o lead fica pronto e volta quando a revisora voltar. A queda é da conta ou do serviço,
      // nunca do lead: ninguém vai ao dono por ela (re-revisão 3), e a org para nesta rodada (não se martela a revisora)
      const causa = v.indisponivel === "revisor_fora" ? `: ${v.causa}` : "";
      r.marcas.push({ lead: leadId, etapa: "revisao", situacao: "parado", motivo: `revisor indisponível: ${v.indisponivel}${causa}` });
      // usa a gravação já reservada: a queda fica registrada (o banco avisa o dono por causa) ou, sem revisor, o dono é avisado
      try {
        if (v.indisponivel === "revisor_fora") await deps.revisaoFora(org, leadId, tipo, v.causa, agora);
        else await deps.avisarDono(org, "sem_revisor", agora);
      } catch (e) {
        if (e instanceof Corte) throw e;
        console.error(`[piloto] queda da revisora no lead ${leadId} não registrada:`, erroDe(e));
      }
      return "sem_revisor";
    }
    tentaDeNovo(c, leadId, "revisao", `revisora sem veredito: ${v.indisponivel}`);
    return "parou";
  }
  let gravado: { pulado?: boolean } | void;
  try {
    gravado = await deps.gravarRevisao({ org, instancia: c.instancia, leadId, pacoteId, tipo, texto, variante, aprovado: v.aprovado, revisor: v.revisor, motivos: v.motivos, agora });
  } catch (e) {
    if (e instanceof Corte) throw e;
    // a revisora já foi paga e o disjuntor conta só o que foi gravado; sem dono (coordenação, 25/11): tenta de novo
    console.error(`[piloto] veredito do lead ${leadId} não gravado:`, erroDe(e));
    r.recusas.push({ leadId, tipo, motivo: "veredito_nao_gravado" });
    tentaDeNovo(c, leadId, "revisao", `veredito não gravado: ${erroDe(e)}`);
    return "parou";
  }
  if (!v.aprovado) {
    r.reprovados.push({ leadId, tipo, motivos: v.motivos });
    if (gravado?.pulado) await reprovacaoSemVolta(c, leadId, tipo, v.motivos);
    return "parou"; // o banco marca o lead andando; na próxima rodada a Helena reescreve com as notas (20270127)
  }
  return "aprovado";
}

/**
 * O teto de reprovadas chegou (141 r5): nada mais é escrito e o lead vira tarefa da equipe. A linha segurada é encerrada
 * porque fica em `fila_do_dono`, que o `pular` do banco não mexe: sem isso ela voltava à reescrita para sempre. Quando o
 * banco responde, o lead já saiu das filas e nenhuma rodada futura recria a tarefa: por isso a segunda tentativa aqui.
 */
async function reprovacaoSemVolta(c: Contexto, leadId: string, tipo: "primeiro" | "seguimento", motivos: string[]): Promise<void> {
  const motivo = `a revisora reprovou até o limite de revisões do banco, sem aprovar; última: ${motivos.join("; ") || "sem motivo"}`;
  if (c.segurada) {
    c.gastar();
    await c.deps.encerrarAberturaSegurada?.(c.org, c.segurada.id, motivo, c.agora);
  }
  if (!c.deps.tarefaDaAbertura) return;
  c.gastar();
  const criar = () => c.deps.tarefaDaAbertura!(c.org, leadId, motivo, c.agora, tipo);
  await criar().catch(criar).catch((e) => console.error(`[piloto] lead ${leadId} saiu por reprovação e a tarefa não foi criada:`, erroDe(e)));
}

/** `via`: o pedido sai por outro canal (e-mail ou DM) e não pela ponte. */
type Pedido = { leadId: string; pacoteId: string | null; tipo: "primeiro" | "seguimento"; texto: string; variante: string; similaridade: number; via?: ViaDoPedido };

/** O agendar do pedido: o do WhatsApp (ponte) ou o dos outros canais. */
function agendarPedido(c: Contexto, a: Pedido, conferir: boolean): Promise<{ agendado: boolean; motivo?: string }> {
  // última porta: primeiro contato de WhatsApp ou DM só entra na fila como abertura curta
  if (a.tipo === "primeiro" && a.via?.canal !== "email" && !ehVarianteDaAbertura(a.variante)) return Promise.resolve({ agendado: false, motivo: "abertura_antiga" });
  if (c.segurada) {
    // outro canal que não o da linha segurada nunca é agendado por aqui
    if (!c.deps.retomarAbertura || (a.via?.canal ?? "whatsapp") !== c.segurada.canal) return Promise.resolve({ agendado: false, motivo: "canal_diferente" });
    return c.deps.retomarAbertura({ org: c.org, id: c.segurada.id, instancia: c.instancia, texto: a.texto, variante: a.variante, similaridade: a.similaridade, agora: c.agora }, conferir);
  }
  if (a.via) {
    if (!c.deps.agendarCanal) return Promise.resolve({ agendado: false, motivo: "canal_indisponivel" });
    const { via, ...resto } = a;
    return c.deps.agendarCanal({ org: c.org, ...resto, ...via, liberarEm: c.liberarEm ?? c.agora, agora: c.agora }, conferir);
  }
  const { via: _via, ...pedido } = a;
  const p = { org: c.org, instancia: c.instancia, ...pedido, liberarEm: c.liberarEm ?? c.agora, agora: c.agora };
  return conferir ? c.deps.conferirAgenda(p) : c.deps.agendar(p);
}

/**
 * Re-revisão 3: antes de pôr o relatório no ar, as travas do agendar rodam sem gravar. Lead que não seria contatado
 * (opt-out, número já contatado, teto...) não deixa relatório público; a recusa segue a mesma régua do agendar.
 */
async function conferiuOuParou(c: Contexto, a: Pedido): Promise<boolean> {
  c.gastar();
  const res = await agendarPedido(c, a, true);
  if (res.motivo === "conferido") return true;
  await recusaDaAgenda(c, a, res.motivo ?? "recusado");
  return false;
}

/** Passageira: espera com a marca. Lead que nunca recebe: pulado. O resto (cadastro mudou, dado que falta): tenta de novo. */
async function recusaDaAgenda(c: Contexto, a: Pedido, motivo: string): Promise<void> {
  if (motivo === "envio_desligado") {
    prontoSemEnvio(c, a.leadId);
    return;
  }
  c.r.recusas.push({ leadId: a.leadId, tipo: a.tipo, motivo });
  if (c.segurada) return; // segue travada no mesmo canal: não pula nem descarta o lead, e tenta na próxima rodada
  const etapa: EtapaDoLead = a.tipo === "primeiro" ? "mensagem" : "atendimento";
  if (RECUSAS_PASSAGEIRAS.has(motivo)) c.r.marcas.push({ lead: a.leadId, etapa: "mensagem", situacao: "parado", motivo: `agendamento recusado: ${motivo}` });
  else if (RECUSAS_QUE_PULAM.has(motivo)) await pular(c, a.leadId, etapa, `agendamento recusado: ${motivo}`);
  else tentaDeNovo(c, a.leadId, etapa, `agendamento recusado: ${motivo}`);
}

async function agendarOuEspera(
  c: Contexto, a: Pedido,
): Promise<void> {
  const { r } = c;
  c.gastar();
  const res = await agendarPedido(c, a, false);
  if (res.agendado) {
    r.agendados.push({ leadId: a.leadId, tipo: a.tipo });
    c.recentes.unshift(a.texto); // o próximo da rodada é medido contra este também
    return;
  }
  await recusaDaAgenda(c, a, res.motivo ?? "recusado");
}

/** A família do texto do canal: WhatsApp (sem via), e-mail ou DM. */
const familiaDaVia = (via?: ViaDoPedido): FamiliaDoTexto => (!via ? "whatsapp" : via.canal === "email" ? "email" : "dm");

/** Os vereditos que contam para a família (os sem marca contam para todas: na dúvida, o disjuntor desarma antes). */
const daFamilia = (anteriores: VereditoAnterior[] | undefined, familia: FamiliaDoTexto) =>
  (anteriores ?? []).filter((a) => !a.familia || a.familia === familia);

/** 6d: o canal seguinte do lead (primeiro contato por mais um canal) ou o seguimento de e-mail, Instagram ou LinkedIn. */
async function canalSeguinte(c: Contexto, it: ProximoCanal, email: EstadoDoEmail): Promise<Fim> {
  const cl: Contexto = { ...c, emCadencia: true };
  try {
    if (it.canal === "whatsapp") return it.tipo === "primeiro" ? await primeiroContato(cl, it) : "seguiu"; // o do WhatsApp sai pelo passo 6
    const via: ViaDoPedido = { canal: it.canal, assunto: null, perfil: it.perfil, dominio: email.ativo ? email.dominio : null };
    if (it.canal === "email" && !via.dominio) return "seguiu"; // sem chave ou domínio: espera, não é culpa do lead
    return it.tipo === "primeiro" ? await primeiroContato(cl, it, via) : await seguimentoDoCanal(cl, it, via);
  } finally {
    c.revisoesRestantes = cl.revisoesRestantes;
  }
}

/**
 * O seguimento por e-mail, Instagram ou LinkedIn, depois de `follow_up_dias` dias corridos (fim de semana conta, 20270360) do envio daquele canal, escrito pela
 * Helena para o canal: no e-mail com o assunto dela (pode ser o "Re:" do primeiro), na DM dentro do limite de caracteres.
 * Revisado como todo texto; a DM do seguimento também é assistida.
 */
async function seguimentoDoCanal(c: Contexto, it: ProximoCanal, via: ViaDoPedido): Promise<Fim> {
  if (c.soAbordagem) return seguimentoCurto(c, it, via, it.assuntoAnterior);
  const familia = familiaDaVia(via);
  const reuso = aprovadoParaReusar(daFamilia(it.vereditos, familia), "seguimento");
  if (reuso && escritoPelaHelena(reuso.variante) && reusoServe(reuso.texto, reuso.variante, via) && !levaPecaQueNaoSai(reuso.texto, it)
    && reusoContinuaLonge(c, reuso.texto, via)) {
    const revisado = comSaudacaoDaHora(reuso.texto, c.agora);
    const email = via.canal === "email" ? separarEmail(revisado) : null;
    if (via.canal === "email" && !email) return recusarCanal(c, it.leadId, it.pacoteId, via.canal, "seguimento", "regua");
    const texto = email ? email.corpo : revisado;
    await agendarOuEspera(c, { leadId: it.leadId, pacoteId: it.pacoteId, tipo: "seguimento", texto, variante: reuso.variante ?? "reuso", similaridade: maiorSimilaridade(texto, c.recentes),
      via: { ...via, assunto: email?.assunto ?? null } });
    return "seguiu";
  }
  let url: string | null = null;
  if (it.relatorioId) {
    c.gastar();
    url = (await c.deps.relatorio(c.org, it.relatorioId))?.url ?? null;
  }
  const ss = await semSiteDoSeguimento(c, it.pacoteId, it.relatorioId);
  const canal = canalDaHelena(via);
  const escrita = await pelaHelena(c, it.leadId, "atendimento",
    { ...entradaDoSeguimento(it.leadId, it.nome, it.segmento, it.cidade, url, canal, it.assuntoAnterior, ss), ...notasDaRevisora(daFamilia(it.vereditos, familiaDaVia(via)), "seguimento") },
    RESTO_DO_SEGUIMENTO);
  if (!escrita) return "seguiu";
  if ("parada" in escrita) {
    if (escrita.motivo === "texto_parecido") await tarefaDoParecido(c, it.leadId, "seguimento", escrita);
    return recusarCanal(c, it.leadId, it.pacoteId, via.canal, "seguimento", `helena_${escrita.motivo}`);
  }
  const t = textoDaHelena(escrita, ss ? `ss.${VARIANTE_DO_SEGUIMENTO}` : VARIANTE_DO_SEGUIMENTO, canal, c.agora);
  const v = await julgar(c, it.leadId, it.pacoteId, "seguimento", t.revisado, t.variante, it.vereditos, {
    tipo: "seguimento", urlBase: c.base, lead: { nome: it.nome, segmento: it.segmento, cidade: it.cidade },
    mensagem: t.revisado, relatorio: null, site: null, demo: null, proposta: null,
    ...(ss ? { semSite: { resumo: ss.resumo, faixa: ss.faixa } } : {}),
  });
  if (v !== "aprovado") return v === "sem_revisor" ? "sem_revisor" : "seguiu";
  await agendarOuEspera(c, { leadId: it.leadId, pacoteId: it.pacoteId, tipo: "seguimento", texto: t.texto, variante: t.variante, similaridade: t.similaridade,
    via: { ...via, assunto: t.assunto } });
  return "seguiu";
}

/** Texto do canal seguinte recusado: só aquele canal sai da cadência do lead; os outros seguem e ninguém vai ao dono. */
async function recusarCanal(c: Contexto, leadId: string, pacoteId: string | null, canal: Canal, tipo: "primeiro" | "seguimento", motivo: string): Promise<Fim> {
  // sem marca: o lead segue andando pelos outros canais, e a etapa dele no painel não pode virar "parado" por um canal só
  c.r.recusas.push({ leadId, tipo, motivo: `${canal}:${motivo}` });
  if (!c.deps.descartarCanal) return "seguiu";
  c.gastar();
  await c.deps.descartarCanal({ org: c.org, leadId, pacoteId, canal, tipo, motivo, agora: c.agora });
  return "seguiu";
}

/**
 * Por que o lead não segue no piloto (nulo = segue). A regra é só a do canal (celular, e-mail, Instagram ou LinkedIn);
 * o WhatsApp não entra aqui: quem falta só a conferência vai para a ponte conferir. O texto vai para o painel.
 * Necessidade NÃO é régua (decisão do dono, 24/11: "não encontrar erro, crítico ou falha no site do lead não é régua de
 * descarte, e o lead não precisa ter site"): lead sem necessidade de gravidade 2+, com robots.txt ou 403 na medição, ou
 * sem site, segue para o pacote e a abordagem com o que houver.
 */
export function porQueNaoAvalia(l: LeadAvaliavel): string | null {
  const eleg = elegibilidadeDoPiloto(
    { temCelular: l.temCelular, whatsappConfirmado: l.whatsappConfirmado, siteUrl: l.siteUrl, instagram: l.instagram,
      temOutroCanal: temOutroCanal({ temEmail: l.temEmail, instagram: l.instagram, siteUrl: l.siteUrl }) },
    { exigirWhatsapp: false });
  if (!eleg.elegivel) return `fora do piloto automático: falta ${eleg.faltam.map((f) => ROTULO_DA_FALTA_DO_PILOTO[f]).join(", ")}`;
  return null;
}

/**
 * Em que etapa o pacote deixou o lead, na ordem do dono (relatório → site novo → proposta). Site `aguardando` não é
 * falha: o lead não é elegível a site novo (só o nome público), e a cadeia segue sem ele.
 */
export function marcaDoPacote(lead: string, res: ResultadoDoPacote): MarcaDoLead {
  const e = res.etapas ?? {};
  for (const etapa of ["relatorio", "site", "proposta"] as const) {
    const x = e[etapa];
    if (x?.status === "falhou") return { lead, etapa, situacao: "falhou", motivo: (x.erro ?? "falhou").slice(0, 300) };
  }
  if (e.demo?.status === "falhou" && e.site?.status !== "pronto") return { lead, etapa: "site", situacao: "falhou", motivo: (e.demo.erro ?? "falhou").slice(0, 300) };
  if (!res.id) {
    const n = res.naoAbriu;
    return { lead, etapa: "relatorio", situacao: n?.permanente ? "parado" : "falhou", motivo: (n?.motivo ?? "pacote não foi aberto, sem motivo informado").slice(0, 300) };
  }
  if (e.site?.status === "apos_resposta" || e.demo?.status === "apos_resposta") return { lead, etapa: "revisao", situacao: "andando", motivo: "relatório pronto; site depois da resposta; na fila da revisão" };
  const semSite = e.site?.status === "aguardando" ? `; sem site novo: ${e.site.motivo ?? "lead não elegível"}` : "";
  return { lead, etapa: "revisao", situacao: "andando", motivo: `relatório, ${e.site?.status === "pronto" ? "site novo, " : ""}proposta prontos; na fila da revisão${semSite}`.slice(0, 300) };
}
