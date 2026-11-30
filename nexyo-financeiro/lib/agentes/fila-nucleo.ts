// O núcleo da fila do agente, sem nada do Next: serve à rota do Next e ao atalho do daemon no Worker (worker-daemon.ts).
import type { PedidoAgente, StatusFilaAgente } from "../hub/tipos";
import type { UsoDoPedido } from "./modelos";
import { filaSemSite } from "./fila-sem-site";

/** Subconjunto do SupabaseClient que a fila usa; os testes injetam um adaptador sobre o PGlite. */
export type BancoRpc = {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

export type ItemFila = {
  id: string;
  org_id: string;
  fio: string;
  papel: string;
  lead_id: string | null;
  pergunta: string;
  contexto: Record<string, unknown>;
  status: StatusFilaAgente;
  resposta: string | null;
  progresso: string | null;
  criado_em: string;
  iniciado_em: string | null;
  respondido_em: string | null;
  /** Uso gravado pelo daemon (20261228). Ausentes antes da migração ou enquanto o pedido roda. */
  modelo?: string | null;
  esforco?: string | null;
  tokens_entrada?: number | null;
  tokens_saida?: number | null;
  custo_usd?: number | string | null;
  duracao_ms?: number | null;
};

/** O que `hub_pacote_prancheta_ler` devolve: sem telefone nem e-mail do lead. */
export type LinhaDaPrancheta = {
  pacote_id: string; lead_nome: string; segmento: string | null; cidade: string | null; uf: string | null;
  site_url: string | null; site_tipo?: string | null; sinais: unknown;
  /** A bio cadastrada (só para o material de pacote antigo, que não o gravou). */
  bio?: string | null;
  /** O material do lead que o Worker juntou (20270116); nulo em pacote fechado antes da Etapa 2. */
  material?: unknown;
  /** Site e demo gravados (nulos até a Prancheta escrever). */
  site?: Record<string, unknown> | null;
  demo?: Record<string, unknown> | null;
  /** Os ciclos reprovados antes deste (20270125): `[{ ciclo, em, motivo, notas }]`, os 5 últimos. */
  historico?: unknown;
};
export type UsoDoDia = { pedidos: number; tokensEntrada: number; tokensSaida: number; custoUsd: number };
export type TranscricaoPendente = { id: string; mime: string; audio: string };
export type EstadoDaTranscricao = { status: "pendente" | "em_andamento" | "feita" | "erro" | "expirada"; texto: string | null; erro: string | null };

/** Um pedido da revisora do piloto para o daemon do Mac (20270107): só a instrução e as peças, já desarmadas. */
export type RevisaoPendente = { id: string; sistema: string; pedido: string };
/** O que o daemon devolve: veredito com o consumo da assinatura, ou a falha (`esgotada` = limite da assinatura). */
export type RevisaoConcluida =
  | { aprovado: boolean; motivos: string[]; modelo: string; tokensEntrada: number; tokensSaida: number; custoUsd: number }
  | { causa: "esgotada" | "falhou"; modelo: string | null; tokensEntrada: number | null; tokensSaida: number | null; custoUsd: number | null };

/** Um pedido da Helena (primeira mensagem do piloto, 20270114) e o que o daemon devolve: o texto cru, ou a falha. */
export type RedacaoPendente = RevisaoPendente;
export type RedacaoConcluida = { modelo: string | null; tokensEntrada: number | null; tokensSaida: number | null; custoUsd: number | null } & (
  { resultado: string } | { causa: "esgotada" | "falhou" }
);

export type EstadoFila = { pendentes: number; daemonVistoEm: string | null; /** Decidido com o now() do Postgres (2 min sem batimento). */ fora: boolean };

/** Daemon sem batimento há mais que isto está fora do ar (o banco decide; ver hub_agente_estado). */
export const MINUTOS_DAEMON_FORA = 2;

/**
 * Pedido em_andamento há mais que isto é órfão (daemon reiniciado no meio, resposta perdida) e expira MESMO com o
 * daemon vivo. Vem do timeout do `claude -p` do daemon (10 min, `TETO_PEDIDO_MS` em agentes/daemon.mjs) + 2 min de
 * margem: `TETO_ORFAO_MIN` lá tem que ser igual a este número (o teste do daemon confere).
 */
export const MINUTOS_PEDIDO_ORFAO = 12;

export function criarFila(db: BancoRpc) {
  async function chamar<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await db.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data as T;
  }

  /** Só da organização informada: pendente velho e em_andamento parado viram `expirada`. */
  const expirar = async (minutos: number, orgId: string) => Number(await chamar<number>("hub_agente_expirar", { p_minutos: minutos, p_org: orgId }));

  /** Expira em_andamento além do teto do daemon, com ele vivo ou não (só desta org). */
  const expirarOrfaos = async (orgId: string) => Number(await chamar<number>("hub_agente_expirar_orfaos", { p_minutos: MINUTOS_PEDIDO_ORFAO, p_org: orgId }));

  return {
    /** `autor` entra no contexto (a tabela não tem coluna de autor) e sobrescreve qualquer `autor` vindo do cliente. */
    async pedir(orgId: string, pedido: PedidoAgente, autor: string): Promise<{ id: string }> {
      const id = await chamar<string>("hub_agente_pedir", {
        p_org: orgId, p_fio: pedido.fio, p_papel: pedido.papel, p_lead: pedido.leadId ?? null,
        p_pergunta: pedido.pergunta, p_contexto: { ...pedido.contexto, autor },
      });
      return { id };
    },
    /** `excluirTipos`: tipos de pedido (`contexto.tipo`) que ficam FORA da consulta, antes do limite (o daemon sem a rota `sem-site`). */
    async pendentes(limite = 5, excluirTipos: string[] = []): Promise<ItemFila[]> {
      if (excluirTipos.length === 0) return (await chamar<ItemFila[] | null>("hub_agente_pendentes", { p_limite: limite })) ?? [];
      return (await chamar<ItemFila[] | null>("hub_agente_pendentes_exceto", { p_limite: limite, p_tipos: excluirTipos })) ?? [];
    },
    async assumir(id: string): Promise<boolean> {
      return (await chamar<boolean>("hub_agente_assumir", { p_id: id })) === true;
    },
    async progresso(id: string, texto: string): Promise<boolean> {
      return (await chamar<boolean>("hub_agente_progresso", { p_id: id, p_texto: texto })) === true;
    },
    async responder(id: string, resposta: string): Promise<boolean> {
      return (await chamar<boolean>("hub_agente_responder", { p_id: id, p_resposta: resposta })) === true;
    },
    async cancelar(id: string, orgId: string): Promise<boolean> {
      return (await chamar<boolean>("hub_agente_cancelar", { p_id: id, p_org: orgId })) === true;
    },
    expirar,
    expirarOrfaos,
    ...filaSemSite(chamar), // semSiteLer, semSiteSalvar e semSiteTentar (rota `sem-site`: direção de design do lead sem site)
    /** Os órfãos de todas as orgs, pelo caminho do daemon (`pendentes` e batimento): a mesma expiração da interface, org a org. */
    async expirarOrfaosDoDaemon(): Promise<number> {
      return Number(await chamar<number>("hub_agente_expirar_orfaos_do_daemon", { p_minutos: MINUTOS_PEDIDO_ORFAO }));
    },
    async fio(orgId: string, fio: string): Promise<ItemFila[]> {
      return (await chamar<ItemFila[] | null>("hub_agente_fio", { p_org: orgId, p_fio: fio })) ?? [];
    },
    async item(id: string, orgId: string): Promise<ItemFila | null> {
      const r = (await chamar<ItemFila[] | null>("hub_agente_item", { p_id: id, p_org: orgId })) ?? [];
      return r[0] ?? null;
    },
    /** Grava tokens, custo e tempo de um pedido (uma vez só; repetir não soma). */
    async uso(id: string, u: UsoDoPedido): Promise<boolean> {
      return (await chamar<boolean>("hub_agente_uso", {
        p_id: id, p_modelo: u.modelo, p_esforco: u.esforco, p_tin: u.tokensEntrada, p_tout: u.tokensSaida, p_usd: u.custoUsd, p_ms: u.duracaoMs,
      })) === true;
    },
    /** Soma de hoje (meia-noite de São Paulo) do fio. */
    async usoDoDia(orgId: string, fio: string): Promise<UsoDoDia> {
      const r = await chamar<Record<string, unknown>[] | Record<string, unknown> | null>("hub_agente_uso_do_dia", { p_org: orgId, p_fio: fio });
      const l = (Array.isArray(r) ? r[0] : r) ?? {};
      return { pedidos: Number(l.pedidos ?? 0), tokensEntrada: Number(l.tokens_entrada ?? 0), tokensSaida: Number(l.tokens_saida ?? 0), custoUsd: Number(l.custo_usd ?? 0) };
    },
    async transcricaoPedir(orgId: string, userId: string, mime: string, audioBase64: string): Promise<{ id: string }> {
      return { id: await chamar<string>("hub_transcricao_pedir", { p_org: orgId, p_user: userId, p_mime: mime, p_audio: audioBase64 }) };
    },
    async transcricaoPegar(limite = 1): Promise<TranscricaoPendente[]> {
      return (await chamar<TranscricaoPendente[] | null>("hub_transcricao_pegar", { p_limite: limite })) ?? [];
    },
    async transcricaoConcluir(id: string, texto: string | null, erro: string | null): Promise<boolean> {
      return (await chamar<boolean>("hub_transcricao_concluir", { p_id: id, p_texto: texto, p_erro: erro })) === true;
    },
    async transcricaoLer(id: string, orgId: string, userId: string): Promise<EstadoDaTranscricao | null> {
      const r = (await chamar<EstadoDaTranscricao[] | null>("hub_transcricao_ler", { p_id: id, p_org: orgId, p_user: userId })) ?? [];
      return r[0] ?? null;
    },
    /** O site do pacote para a Prancheta (só pedido em andamento do papel producao-sites, pacote aguardando). */
    async pranchetaLer(id: string): Promise<LinhaDaPrancheta | null> {
      const r = (await chamar<LinhaDaPrancheta[] | null>("hub_pacote_prancheta_ler", { p_pedido: id })) ?? [];
      return r[0] ?? null;
    },
    /** Grava o resultado da Prancheta: `ok`, `pedido_invalido` ou `nao_aguarda`. */
    /** Site, demo, proposta (título, diagnóstico, escopo) e texto do relatório: escritos pela IA e conferidos pela rota. */
    async pranchetaSalvar(
      id: string, aprovado: boolean, site: Record<string, unknown> | null, motivo: string | null,
      demo: Record<string, unknown> | null = null, proposta: Record<string, unknown> | null = null, relatorio: Record<string, unknown> | null = null,
      notas: string[] | null = null,
    ): Promise<string> {
      // `p_notas` (20270125): os motivos por extenso do ciclo reprovado, que o próximo ciclo lê no histórico
      const r = await chamar<{ resultado: string }[] | { resultado: string } | null>("hub_pacote_prancheta_salvar", {
        p_pedido: id, p_aprovado: aprovado, p_site: site, p_motivo: motivo, p_demo: demo, p_proposta: proposta, p_relatorio: relatorio, p_notas: notas,
      });
      return (Array.isArray(r) ? r[0]?.resultado : r?.resultado) ?? "pedido_invalido";
    },
    /** Pedidos da revisora do piloto para o `claude -p` na assinatura (já assumidos para este daemon). */
    async revisoraPegar(daemon: string, limite = 1): Promise<RevisaoPendente[]> {
      return (await chamar<RevisaoPendente[] | null>("hub_piloto_revisora_pegar", { p_daemon: daemon, p_limite: limite })) ?? [];
    },
    async revisoraConcluir(id: string, r: RevisaoConcluida): Promise<boolean> {
      const falha = "causa" in r;
      return (await chamar<boolean>("hub_piloto_revisora_concluir", {
        p_id: id, p_aprovado: falha ? null : r.aprovado, p_motivos: falha ? null : r.motivos, p_modelo: r.modelo,
        p_tokens_entrada: r.tokensEntrada, p_tokens_saida: r.tokensSaida, p_usd: r.custoUsd, p_causa: falha ? r.causa : null,
      })) === true;
    },
    /** Pedidos da Helena para o `claude -p` na assinatura (já assumidos para este daemon). */
    async redatoraPegar(daemon: string, limite = 1): Promise<RedacaoPendente[]> {
      return (await chamar<RedacaoPendente[] | null>("hub_piloto_redatora_pegar", { p_daemon: daemon, p_limite: limite })) ?? [];
    },
    async redatoraConcluir(id: string, r: RedacaoConcluida): Promise<boolean> {
      return (await chamar<boolean>("hub_piloto_redatora_concluir", {
        p_id: id, p_resultado: "resultado" in r ? r.resultado : null, p_modelo: r.modelo, p_tokens_entrada: r.tokensEntrada,
        p_tokens_saida: r.tokensSaida, p_usd: r.custoUsd, p_causa: "causa" in r ? r.causa : null,
      })) === true;
    },
    async bater(daemon: string): Promise<void> {
      await chamar<void>("hub_agente_bater", { p_daemon: daemon });
    },
    /**
     * "Fora do ar" é decidido no banco (`fora`, com o now() do Postgres). Fora: expira os pedidos velhos DESTA org
     * (pendente e em andamento parado) e a UI mostra "Claude fora do ar". Vivo e ocupado: nada expira, o pedido espera.
     */
    async estado(orgId: string): Promise<EstadoFila> {
      const ler = async () => {
        const e = await chamar<{ pendentes: number; visto_em: string | null; fora: boolean }>("hub_agente_estado", { p_org: orgId });
        return { pendentes: Number(e.pendentes), daemonVistoEm: e.visto_em ? new Date(e.visto_em).toISOString() : null, fora: e.fora === true };
      };
      await expirarOrfaos(orgId); // órfão não espera o daemon cair: ele pode estar vivo e ocupado com outro pedido
      const antes = await ler();
      const lido = antes.fora ? (await expirar(MINUTOS_DAEMON_FORA, orgId), await ler()) : antes;
      return { pendentes: lido.pendentes, daemonVistoEm: lido.daemonVistoEm, fora: lido.fora };
    },
    /**
     * Só "o Claude está fora do ar?", para a CARGA de tela (ficha e conversa), que não usa a contagem de pendentes. Faz a mesma
     * limpeza de `estado` (órfãos sempre; pedidos velhos quando o daemon está fora), mas sem pôr quatro idas em série no caminho da
     * página: `fora` sai só do batimento do daemon (`hub_agente_estado`), então não depende de expirar nada antes, e a releitura
     * depois de expirar só serviria para a contagem. Daemon vivo: uma ida. Daemon fora: duas. Falha em qualquer chamada sobe.
     */
    async fora(orgId: string): Promise<boolean> {
      const [e] = await Promise.all([
        chamar<{ fora: boolean }>("hub_agente_estado", { p_org: orgId }),
        expirarOrfaos(orgId),
      ]);
      if (e.fora !== true) return false;
      await expirar(MINUTOS_DAEMON_FORA, orgId);
      return true;
    },
  };
}

