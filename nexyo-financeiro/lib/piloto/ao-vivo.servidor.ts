import type { Contexto } from "@/lib/crm/org";
import { can } from "@/lib/hub/permissoes";
import { modeloAoVivo, type AoVivoBruto, type CanalBruto, type LeadBruto, type ModeloAoVivo, type TopoBruto } from "./ao-vivo";

/**
 * Leitura do piloto ao vivo. A RPC `hub_piloto_ao_vivo` só aceita a service role (como as outras do piloto) e `ctx.supabase`
 * é esse cliente; por isso a cerca de papel e de organização mora AQUI, antes da chamada: a org vem da sessão, nunca do
 * navegador, e o papel precisa poder ver lead. A RPC devolve só fatos sem telefone nem e-mail.
 */

const FUNCAO_INEXISTENTE = "42883";
const RELACAO_INEXISTENTE = "42P01";
const MIGRACAO = "supabase/migrations/20261229_hub_piloto_ao_vivo.sql";

/** O que a pessoa lê quando a leitura falha. O detalhe do banco (nome de função, trecho de SQL) vai para o log do servidor, nunca para o navegador. */
export const MENSAGEM_GENERICA = "Não deu para ler o piloto agora. Tente de novo em instantes.";

export class ErroDoPiloto extends Error {
  constructor() { super(MENSAGEM_GENERICA); this.name = "ErroDoPiloto"; }
}

export class SemPermissaoDoPiloto extends Error {
  constructor() { super("Seu papel não vê o piloto."); this.name = "SemPermissaoDoPiloto"; }
}

/** A RPC omite o que é nulo em alguns campos de jsonb aninhado; a tela nunca pode quebrar por chave faltando. */
const BASE: LeadBruto = {
  lead_id: "", nome: null, segmento: null, cidade: null, uf: null, stage_key: null, captado_em: "", tem_celular: false, tem_site: false, tem_rede: false,
  prospeccao_confiavel: false, whatsapp: null, triagem: null, etapa: null, situacao: null, motivo: null, piloto_em: null, falhas: 0,
  pacote_id: null, pacote_status: null, pacote_token: null, pacote_em: null, relatorio_id: null, proposta_id: null, pecas: null,
  relatorio_token: null, relatorio_publicado: null, relatorio_em: null, proposta_status: null, revisao_aprovada: null, revisao_em: null,
  contato_canal: null, contato_tipo: null, contato_estado: null, contato_motivo: null, contato_criado_em: null, contato_enviado_em: null,
  agendado_para: null, primeiro_envio_em: null, optout: false, triagem_em: null, verificacao_em: null, verificacao_pedido_em: null, pacote_criado_em: null, relatorio_criado_em: null, proposta_criada_em: null, primeiro_contato_em: null, resposta_em: null, pecas_em: null, respondeu: false, conversa_id: null,
  prancheta: null, prancheta_em: null, site_erro: null, revisao_motivo: null, canais: [],
};

const CANAL_VAZIO: CanalBruto = { canal: "", tipo: null, estado: null, enviado_em: null, entregue_em: null, lido_em: null, respondeu: false };

export function normalizar(bruto: unknown): AoVivoBruto {
  const b = (bruto ?? {}) as { topo?: Partial<TopoBruto>; leads?: Partial<LeadBruto>[] };
  const leads = (Array.isArray(b.leads) ? b.leads : []).filter((l) => typeof l?.lead_id === "string" && l.lead_id).map((l) => ({ ...BASE, ...l, respondeu: l.respondeu === true, optout: l.optout === true, canais: Array.isArray(l.canais) ? l.canais.filter((c) => c && typeof c.canal === "string").map((c) => ({ ...CANAL_VAZIO, ...c, respondeu: c.respondeu === true })) : [],
    prancheta: l.prancheta === "pendente" || l.prancheta === "em_andamento" ? l.prancheta : null }));
  const t = b.topo ?? {};
  const topo: TopoBruto = {
    agora: t.agora ?? new Date().toISOString(), ligado: t.ligado === true, pausado: t.pausado === true, pausa_motivo: t.pausa_motivo ?? null,
    teto_hoje: t.teto_hoje ?? 0, vagas_hoje: t.vagas_hoje ?? 0, enviados_hoje: t.enviados_hoje ?? 0, proximo_envio_em: t.proximo_envio_em ?? null,
    ciclo_em: t.ciclo_em ?? null, ponte_vista_em: t.ponte_vista_em ?? null, janela_aberta: t.janela_aberta === true,
    envio_ligado: t.envio_ligado !== false,
    email_teto: t.email_teto && typeof t.email_teto === "object" ? t.email_teto : null,
  };
  return { topo, leads };
}

/** Uma ida ao banco. Estoura com a causa: o vazio não esconde falha ("0 leads" seria mentira se o banco não respondeu). */
export async function lerAoVivo(ctx: Pick<Contexto, "org" | "papel" | "supabase">, agora: Date = new Date(), medir?: (fase: "rpc" | "modelo", ms: number) => void): Promise<ModeloAoVivo> {
  if (!can(ctx.papel, "ver", "lead")) throw new SemPermissaoDoPiloto();
  const inicio = performance.now();
  const { data, error } = await ctx.supabase.rpc("hub_piloto_ao_vivo", { p_org: ctx.org.id, p_agora: agora.toISOString() });
  medir?.("rpc", performance.now() - inicio);
  if (error) {
    const faltaMigracao = error.code === FUNCAO_INEXISTENTE || error.code === RELACAO_INEXISTENTE;
    console.error("[piloto ao vivo] a leitura falhou:", faltaMigracao ? `o banco não tem a RPC; aplique ${MIGRACAO}` : error.message);
    throw new ErroDoPiloto();
  }
  const modelando = performance.now();
  const modelo = modeloAoVivo(normalizar(data), agora);
  medir?.("modelo", performance.now() - modelando);
  return modelo;
}


/**
 * O resumo do Hoje, guardado por 10 s POR ORGANIZAÇÃO. O Hoje é a tela mais aberta: sem isto, cada aba de cada pessoa rodaria a
 * RPC inteira (até 300 leads) a cada 15 s. Três cuidados: (1) a permissão é conferida a CADA chamada, antes de olhar o cache, então
 * o papel de uma pessoa nunca herda o dado que outra pediu; (2) a chave é a organização da SESSÃO e o valor é só o dado dela;
 * (3) guarda a promessa, então duas abas que chegam juntas esperam a mesma leitura, e leitura que falha sai do cache na hora
 * (erro nunca fica guardado). O tamanho é limitado: a org mais antiga sai primeiro.
 */
export const CACHE_DO_RESUMO_MS = 10_000;
const LIMITE_DO_CACHE = 200;
const guardado = new Map<string, { em: number; leitura: Promise<ModeloAoVivo> }>();

export async function lerAoVivoGuardado(ctx: Contexto, agora: () => number = Date.now): Promise<ModeloAoVivo> {
  if (!can(ctx.papel, "ver", "lead")) throw new SemPermissaoDoPiloto();
  const chave = ctx.org.id;
  const t = agora();
  const achado = guardado.get(chave);
  if (achado && t - achado.em < CACHE_DO_RESUMO_MS) return achado.leitura;
  const leitura = lerAoVivo(ctx, new Date(t));
  guardado.delete(chave);
  guardado.set(chave, { em: t, leitura });
  if (guardado.size > LIMITE_DO_CACHE) guardado.delete(guardado.keys().next().value as string);
  // falhou: não fica guardado (a próxima chamada tenta de novo); só apaga se a entrada ainda é esta
  leitura.catch(() => { if (guardado.get(chave)?.leitura === leitura) guardado.delete(chave); });
  return leitura;
}

/** Só para teste: esvazia o cache entre casos. */
export const esvaziarCacheDoResumo = () => guardado.clear();
