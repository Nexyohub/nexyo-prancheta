export type Stage = {
  id: string;
  key: string;
  nome: string;
  cor: string;
  ordem: number;
  final: boolean;
  tipo?: "entrada" | "andamento" | "saida";
};

export type Lead = {
  id: string;
  handle: string;
  nome: string;
  segmento: string;
  origem: string;
  stage_key: string;
  posicao: number;
  score: number;
  tier: string;
  motivos: string[];
  sinais: Record<string, unknown>;
  seguidores: number | null;
  bio: string | null;
  instagram: string | null;
  site_url: string | null;
  site_tipo: string | null;
  telefone: string | null;
  email: string | null;
  cidade: string | null;
  uf: string | null;
  abordagem: string | null;
  observacao: string | null;
  tags: string[];
  fontes: string[];
  descoberto_em: string | null;
  contatado_em: string | null;
  updated_at: string;
  email_seq_status: string | null;
  email_seq_step: number;
  email_seq_next_at: string | null;
  email_optout: boolean;
  email_sent_count: number;
  email_last_at: string | null;
  whatsapp_optout?: boolean;
  whatsapp_verificado_em?: string | null;
  /**
   * Colunas da migração de tenancy (20260918_tenancy.sql): o funil e a etapa dizem ONDE o contato está, o valor diz
   * QUANTO ele vale e o responsável diz de QUEM ele é. Opcionais como as colunas novas de `Campanha`: enquanto a
   * migração não roda elas não vêm na consulta, e a tela mostra "Não informado" em vez de quebrar.
   * `numeric` do Postgres pode chegar como string pelo PostgREST — quem soma usa `moedaBR`/as funções de lib/crm/funis.ts.
   */
  funil_id?: string | null;
  responsavel_id?: string | null;
  valor_estimado?: number | null;
  valor_fechado?: number | null;
  fechado_em?: string | null;
  perdido_motivo?: string | null;
  /** true quando veio da consulta leve da lista (sem abordagem, observação, bio, motivos, sinais, fontes): o detalhe busca o resto. */
  leve?: boolean;
};

export type LeadEvent = {
  id: string;
  lead_id: string;
  tipo: string;
  texto: string;
  created_at: string;
};

/** Linha do JSON gerado por `python3 -m prospeccao export-crm`. */
export type ImportRow = {
  handle: string;
  nome: string;
  segmento: string;
  origem?: string;
  status?: string;
  score?: number;
  tier?: string;
  motivos?: string[];
  sinais?: Record<string, unknown>;
  seguidores?: number | null;
  bio?: string;
  instagram?: string | null;
  site_url?: string | null;
  site_tipo?: string | null;
  telefone?: string | null;
  email?: string | null;
  cidade?: string | null;
  uf?: string | null;
  abordagem?: string;
  observacao?: string;
  fontes?: string[];
  descoberto_em?: string | null;
};

export const DEFAULT_STAGES: Omit<Stage, "id">[] = [
  { key: "descoberto", nome: "Descoberto", cor: "#7D8897", ordem: 0, final: false, tipo: "entrada" },
  { key: "novo", nome: "Novo", cor: "#5FB3E8", ordem: 1, final: false, tipo: "entrada" },
  { key: "contatado", nome: "Contatado", cor: "#D6E2E8", ordem: 2, final: false, tipo: "andamento" },
  { key: "respondeu", nome: "Respondeu", cor: "#F2B84B", ordem: 3, final: false, tipo: "andamento" },
  { key: "reuniao", nome: "Reunião marcada", cor: "#8E86C4", ordem: 4, final: false, tipo: "andamento" },
  { key: "diagnostico", nome: "Diagnóstico", cor: "#A99FE0", ordem: 5, final: false, tipo: "andamento" },
  { key: "proposta", nome: "Proposta enviada", cor: "#C38BF0", ordem: 6, final: false, tipo: "andamento" },
  { key: "negociacao", nome: "Negociação", cor: "#F0A066", ordem: 7, final: false, tipo: "andamento" },
  { key: "cobrando", nome: "Cobrando retorno", cor: "#E8C07A", ordem: 8, final: false, tipo: "andamento" },
  { key: "fechado", nome: "Fechado", cor: "#6F9A86", ordem: 9, final: true, tipo: "andamento" },
  { key: "sem_retorno", nome: "Sem retorno", cor: "#6E7A89", ordem: 10, final: false, tipo: "saida" },
  { key: "proximo", nome: "Próximo ciclo", cor: "#5E8FA8", ordem: 11, final: false, tipo: "saida" },
  { key: "perdido", nome: "Perdido", cor: "#E5484D", ordem: 12, final: true, tipo: "saida" },
];

export const SEGMENTO_LABEL: Record<string, string> = {
  creators: "Creators / mentores",
  produtoras: "Produtoras / agências",
  advocacia: "Advocacia",
  clinicas: "Clínicas",
  construtoras: "Construtoras",
  arquitetura: "Arquitetura",
  imoveis: "Imóveis",
  locais: "Turismo / locais",
  servicos: "Serviços com agenda",
  comercio: "Comércio e varejo",
  alimentacao: "Alimentação",
  industria: "Indústria e construção",
  infoprodutor: "Infoprodutores",
  nutricao: "Nutrição",
  criacao_conteudo: "Criação de conteúdo",
  psicologia: "Psicologia",
  odontologia: "Odontologia",
};

export type Task = {
  id: string;
  lead_id: string;
  titulo: string;
  descricao: string;
  prioridade: "baixa" | "normal" | "alta";
  vence_em: string | null;
  feito: boolean;
  created_at: string;
};

// ---------- Telas novas do dash (Caixa, Campanhas, Tarefas, Métricas) ----------

/** Chave de cor das tags (`--tag-<chave>` em app/ui/tokens.css). `stage.cor` em hex vira uma destas por `chaveDeCor` (lib/crm/metricas.ts). */
export type ChaveCor = "red" | "orange" | "yellow" | "green" | "mint" | "teal" | "blue" | "indigo" | "purple" | "pink" | "gray";

/** Resumo de uma campanha em `crm_campanhas` (POST /api/crm/sender/campanha). */
export const CAMPANHA_STATUS = ["agendada", "rodando", "pausada", "concluida", "cancelada"] as const;
export type CampanhaStatus = (typeof CAMPANHA_STATUS)[number];
export const CAMPANHA_TIPO = ["abordagem", "toque", "resposta"] as const;
export type CampanhaTipo = (typeof CAMPANHA_TIPO)[number];

/** Quem criou a campanha: `dash` (o Hub) ou `extensao` (valor histórico, das campanhas antigas). */
export const CAMPANHA_ORIGEM = ["extensao", "dash"] as const;
export type CampanhaOrigem = (typeof CAMPANHA_ORIGEM)[number];
/** `na_fila`: o despacho da campanha pôs o item na fila da ponte (migração 20261224); o desfecho da ponte o fecha. */
export const CAMPANHA_ITEM_STATUS = ["pendente", "na_fila", "enviado", "falhou", "pulado"] as const;
export type CampanhaItemStatus = (typeof CAMPANHA_ITEM_STATUS)[number];

/** O que a campanha manda: abordagem (texto do lead), toque 2/3 (texto do nicho) ou resposta (texto livre com {variáveis}). */
export type CampanhaMensagem = { tipo: CampanhaTipo; passo?: number; texto?: string };

/**
 * Um item por lead, o formato histórico das campanhas (as antigas continuam legíveis). abordagem/toque levam `texto` pronto; resposta leva `template`
 * + `lead` (snapshot) e `texto` só como prévia (o runner resolve {saudacao} na hora do envio). `stageEsperada` = etapa em que o
 * lead precisa estar pra ainda fazer sentido (null = qualquer).
 */
export type CampanhaItem = {
  leadId: string;
  nome: string;
  numero: string;
  texto: string;
  template?: string;
  lead?: { nome: string; empresa: string; cidade: string };
  tipo: CampanhaTipo;
  passo: number;
  stageEsperada: string | null;
  status: CampanhaItemStatus;
  erro?: string;
  eventoId?: string;
  quando?: number;
  wid?: string;
  filaId?: string | null;
};

export type Campanha = {
  id: string;
  status: CampanhaStatus;
  inicio_em: string | null;
  fim_em: string | null;
  total: number;
  enviados: number;
  falharam: number;
  pulados: number;
  tipo: CampanhaTipo;
  criado_em: string;
  atualizado_em: string;
  /** Colunas da migration 20260917_crm_campanha_itens.sql (ausentes enquanto ela não roda). */
  origem?: CampanhaOrigem;
  mensagem?: CampanhaMensagem | null;
  itens?: CampanhaItem[] | null;
  /** Liberada para sair pela instância (migração 20261224_hub_campanha_pela_instancia.sql); null = parada. */
  liberada_em?: string | null;
};

/** Linha de `crm_respostas` com o lead resolvido, como a Caixa mostra. Mesmos campos de `RespostaLinha` (lib/crm/atendente.ts). */
export type RespostaCaixa = {
  id: string;
  lead_id: string;
  numero: string;
  mensagem: string;
  classe: string;
  /** Derivada dos sinais (lib/crm/atendente.ts): fica na coluna por compatibilidade, não é nota de ninguém sobre si mesmo. */
  confianca: number;
  /** Por que esta classe saiu, em frases prontas ("a mensagem diz \"quanto\""). Recalculado no servidor, nunca no cliente. */
  porque?: string[];
  resumo: string;
  rascunho: string;
  status: string;
  origem: string;
  evento_id: string | null;
  criado_em: string;
  enviado_em: string | null;
  msg_id: string | null;
  lead_nome: string;
  stage_key: string;
  segmento: string;
};

export type TarefaComLead = Task & { lead_nome: string; lead_segmento: string };

/** Evento mínimo que as métricas leem de `crm_events`. */
export type EventoMetrica = { lead_id: string; tipo: string; texto: string; created_at: string };
export type LeadMetrica = { id: string; segmento: string; stage_key: string };
