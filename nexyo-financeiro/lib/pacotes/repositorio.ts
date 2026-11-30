import { TIPOS_DE_NECESSIDADE, necessidadesDoLead, type TipoDeNecessidade } from "@/lib/descobrir/fila";
import { necessidadesOuDaAnalise } from "@/lib/fluxo/necessidades-da-analise";
import type { AnaliseDoSite } from "@/lib/fluxo/analise-site";
import { exigirSemContato } from "./contato";
import type { Demo } from "./demo";
import { cadastroDoLead } from "./cadastro";
import type { Material } from "./material";
import type { SiteProposto } from "./site-proposto";
import { ehPecasSemSite, type PecasSemSite } from "./pecas-sem-site";
import { lerDirecaoSemSite } from "./validar-direcao-sem-site.rota";
import {
  ETAPAS, STATUS_DO_PACOTE, ehObjeto, texto,
  type EstadoDaEtapa, type Etapa, type LeadDoPacote, type Pacote, type PacoteDoQuadro, type StatusDoPacote,
} from "./tipos";

/**
 * A conversa do pacote com o banco. TODA ela é por `rpc` nas funções `hub_pacote_*` (migração
 * 20261126_hub_pacotes.sql), e toda chamada de organização leva `p_org`: é o mesmo desenho de
 * `lib/descobrir/fila.servidor.ts`, pelo mesmo motivo (o SQL de produção é o que o teste roda no banco local, e não
 * há `.from()` para alguém esquecer o filtro de organização). A única função sem `p_org` é a pública, que entra pelo token.
 */

export type RespostaDoBanco = { data: unknown; error: { message: string; code?: string } | null };
/** O pedaço do cliente Supabase (service role) que o pacote usa. O teste o substitui pelo PGlite. */
export type BancoDosPacotes = { rpc(fn: string, args: Record<string, unknown>): PromiseLike<RespostaDoBanco> };

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function chamar<T>(banco: BancoDosPacotes, fn: string, args: Record<string, unknown>, oQue: string): Promise<T[]> {
  const { data, error } = await banco.rpc(fn, args);
  if (error) throw new Error(`Não deu para ${oQue}: ${error.message}`);
  return (Array.isArray(data) ? data : data ? [data] : []) as T[];
}

export async function lerLead(banco: BancoDosPacotes, orgId: string, leadId: string): Promise<LeadDoPacote | null> {
  if (!UUID.test(orgId) || !UUID.test(leadId)) return null;
  const [l] = await chamar<LeadDoPacote>(banco, "hub_pacote_lead", { p_org: orgId, p_lead: leadId }, "ler o lead do pacote");
  return l ?? null;
}

export async function lerPacote(banco: BancoDosPacotes, orgId: string, pacoteId: string): Promise<Pacote | null> {
  if (!UUID.test(orgId) || !UUID.test(pacoteId)) return null;
  const [p] = await chamar<Pacote>(banco, "hub_pacote_ler", { p_org: orgId, p_id: pacoteId }, "ler o pacote");
  return p ?? null;
}

/** `retomar`: o pacote já existia, estava parado em `gerando` há mais de 10 minutos e esta chamada assumiu a geração. */
export async function abrirPacote(banco: BancoDosPacotes, orgId: string, leadId: string): Promise<{ id: string; criado: boolean; retomar: boolean } | null> {
  const [r] = await chamar<{ pacote_id: string; criado: boolean; retomar: boolean }>(banco, "hub_pacote_abrir", { p_org: orgId, p_lead: leadId }, "abrir o pacote");
  // id nulo = o insert não gravou (gatilho `hub_pacotes_ia_desligado`, 27/11): é "não abriu", nunca um pacote sem id
  return r?.pacote_id ? { id: r.pacote_id, criado: r.criado, retomar: r.retomar } : null;
}

export type ResultadoDeReabrir = "ok" | "nao_encontrado" | "enviado" | "em_geracao" | "nao_refazivel";

/** Volta o pacote para `gerando` para refazer uma peça. A conferência (enviado? já gerando? há o que refazer?) e a mudança são uma transação no banco. */
export async function reabrirPacote(banco: BancoDosPacotes, orgId: string, pacoteId: string, etapa: Etapa): Promise<ResultadoDeReabrir> {
  const [r] = await chamar<{ resultado: ResultadoDeReabrir }>(banco, "hub_pacote_reabrir", { p_org: orgId, p_id: pacoteId, p_etapa: etapa }, "reabrir o pacote");
  return r?.resultado ?? "nao_encontrado";
}

/** `demo` também leva as peças de lead sem site (coluna `demo`, `tipo: "pecas_sem_site"`; ver pecas-sem-site.ts). */
export type ProdutoDaEtapa = { demo?: Demo | PecasSemSite; site?: SiteProposto; relatorioId?: string; propostaId?: string };

/** Grava o estado de uma peça. `null` = o pacote não é mais editável (foi enviado ou apagado). */
export async function gravarEtapa(
  banco: BancoDosPacotes, orgId: string, pacoteId: string, etapa: Etapa, estado: EstadoDaEtapa, erro: string | null = null, produto: ProdutoDaEtapa = {},
): Promise<Pacote | null> {
  const [p] = await chamar<Pacote>(banco, "hub_pacote_etapa", {
    p_org: orgId, p_id: pacoteId, p_etapa: etapa, p_estado: estado, p_erro: erro,
    p_demo: produto.demo ?? null, p_site: produto.site ?? null, p_relatorio: produto.relatorioId ?? null, p_proposta: produto.propostaId ?? null,
  }, `gravar a etapa ${etapa} do pacote`);
  return p ?? null;
}

/** Grava o `material` do lead no pacote (só enquanto ele está `gerando`). `false` = o pacote não está mais gerando. */
export async function gravarMaterial(banco: BancoDosPacotes, orgId: string, pacoteId: string, material: Material): Promise<boolean> {
  const { data, error } = await banco.rpc("hub_pacote_material_gravar", { p_org: orgId, p_id: pacoteId, p_material: material });
  if (error) throw new Error(`Não deu para gravar o material do pacote: ${error.message}`);
  // o Supabase devolve o booleano; um cliente que devolve linhas (`select * from f()`) traz ele na 1ª coluna
  const v = Array.isArray(data) ? (ehObjeto(data[0]) ? Object.values(data[0])[0] : data[0]) : data;
  return v === true;
}

/** `enviado` não é um status que a geração grava: o tipo não deixa pedir e a função do banco recusa. */
export async function fecharPacote(
  banco: BancoDosPacotes, orgId: string, pacoteId: string, status: Exclude<StatusDoPacote, "enviado">, rascunho: string | null, erro: string | null = null,
): Promise<Pacote | null> {
  const [p] = await chamar<Pacote>(banco, "hub_pacote_fechar", { p_org: orgId, p_id: pacoteId, p_status: status, p_rascunho: rascunho, p_erro: erro }, "fechar o pacote");
  return p ?? null;
}

/**
 * Pacote de lead SEM SITE: sem a direção de design aprovada a página não existe, então ele NÃO fecha `pronto`. Esta chamada leva
 * o pacote a `aguardando_prancheta` e cria, na mesma transação, o pedido do daemon (`hub_pacote_sem_site_enfileirar`, migração
 * 20270113). `false` = o pacote não guarda peças sem site (ou já foi enviado): nada foi feito e o chamador fecha como sempre.
 */
export async function aguardarDirecaoSemSite(banco: BancoDosPacotes, orgId: string, pacoteId: string): Promise<boolean> {
  const { data, error } = await banco.rpc("hub_pacote_sem_site_enfileirar", { p_org: orgId, p_id: pacoteId });
  if (error) throw new Error(`Não deu para enfileirar a direção das páginas sem site: ${error.message}`);
  const v = Array.isArray(data) ? Object.values((data[0] ?? {}) as Record<string, unknown>)[0] : data;
  return v === true;
}

/**
 * Fecha o pacote `pronto` SÓ com o relatório: site, demo e proposta ficam `apos_resposta` e a Prancheta entra quando o lead
 * responde (`hub_pacote_fechar_apos_resposta`, migração 20270144). `false` = o pacote já não está `gerando`.
 */
export async function fecharAposResposta(banco: BancoDosPacotes, orgId: string, pacoteId: string): Promise<boolean> {
  const { data, error } = await banco.rpc("hub_pacote_fechar_apos_resposta", { p_org: orgId, p_id: pacoteId });
  if (error) throw new Error(`Não deu para fechar o pacote só com o relatório: ${error.message}`);
  const v = Array.isArray(data) ? Object.values((data[0] ?? {}) as Record<string, unknown>)[0] : data;
  return v === true;
}

/** Telefone, e-mail e seguidores do lead (só service role, `hub_pacote_sem_site_contatos`): viram booleano e faixa nas peças e nunca são gravados. */
export async function lerContatosDoLead(banco: BancoDosPacotes, orgId: string, leadId: string): Promise<{ seguidores: number | null; telefone: string | null; email: string | null } | null> {
  const [c] = await chamar<{ seguidores: number | null; telefone: string | null; email: string | null }>(banco, "hub_pacote_sem_site_contatos", { p_org: orgId, p_lead: leadId }, "ler os contatos do lead");
  return c ?? null;
}

export type FiltrosDoQuadro = { status?: StatusDoPacote; segmento?: string; perfil?: string; necessidade?: TipoDeNecessidade; limite?: number };

type LinhaDoQuadro = Omit<PacoteDoQuadro, "temDemo" | "temSite" | "triagemDesfeita" | "lead" | "necessidades"> & {
  tem_demo: boolean; tem_site: boolean; lead_nome: string; lead_segmento: string; lead_cidade: string | null; lead_uf: string | null; lead_sinais: unknown;
  lead_qualificado: boolean;
};

/** Carrega a análise dos relatórios pedidos (por id). Falha dela não derruba o quadro: o lead fica só com as necessidades gravadas. */
export type AnalisesDosRelatorios = (orgId: string, relatorioIds: string[]) => Promise<Map<string, AnaliseDoSite>>;

/** Os ids de relatório dos pacotes cujo lead não trouxe necessidade gravada: só esses precisam da análise. */
export async function analisesQueFaltam(linhas: { relatorio_id: string | null; lead_sinais: unknown }[], orgId: string, analises?: AnalisesDosRelatorios): Promise<Map<string, AnaliseDoSite>> {
  const ids = [...new Set(linhas.filter((l) => l.relatorio_id && necessidadesDoLead({ sinais: l.lead_sinais }).length === 0).map((l) => l.relatorio_id!))];
  if (!analises || ids.length === 0) return new Map();
  try { return await analises(orgId, ids); } catch (e) {
    console.error("[pacotes] análise dos relatórios para o quadro:", e instanceof Error ? e.message : e);
    return new Map();
  }
}

/**
 * Os pacotes da organização para o quadro, do mais novo para o mais antigo. Os quatro filtros valem no banco, antes do
 * limite. O tipo de necessidade é conferido de novo aqui com a validação da triagem (`necessidadesDoLead`): o banco
 * olha só o `tipo`, e necessidade sem evidência ou sem fonte não conta.
 * Filtro com valor fora da lista conhecida é ignorado, não vira consulta vazia calada.
 */
export async function listarPacotes(banco: BancoDosPacotes, orgId: string, filtros: FiltrosDoQuadro = {}, analises?: AnalisesDosRelatorios): Promise<PacoteDoQuadro[]> {
  if (!UUID.test(orgId)) return [];
  const status = STATUS_DO_PACOTE.includes(filtros.status as StatusDoPacote) ? filtros.status : null;
  const necessidade = TIPOS_DE_NECESSIDADE.includes(filtros.necessidade as TipoDeNecessidade) ? filtros.necessidade : null;
  const linhas = await chamar<LinhaDoQuadro>(banco, "hub_pacotes_listar", {
    p_org: orgId, p_status: status ?? null, p_segmento: texto(filtros.segmento) || null, p_limite: filtros.limite ?? 200,
    p_necessidade: necessidade ?? null, p_perfil: texto(filtros.perfil) || null,
  }, "listar os pacotes");
  const medidas = await analisesQueFaltam(linhas, orgId, analises);
  const fora: PacoteDoQuadro[] = [];
  for (const { tem_demo, tem_site, lead_nome, lead_segmento, lead_cidade, lead_uf, lead_sinais, lead_qualificado, ...p } of linhas) {
    const tipos = [...new Set(necessidadesOuDaAnalise({ sinais: lead_sinais }, p.relatorio_id ? medidas.get(p.relatorio_id) : null).map((n) => n.tipo))];
    const perfilDoLead = (ehObjeto(lead_sinais) && texto(lead_sinais.perfil)) || null;
    if (necessidade && !tipos.includes(necessidade)) continue;
    fora.push({
      ...p, temDemo: tem_demo && p.etapas?.demo?.status === "pronto" && p.etapas.demo.tipo !== "pecas_sem_site", temSite: tem_site, triagemDesfeita: lead_qualificado === false, necessidades: tipos,
      lead: { nome: lead_nome, segmento: lead_segmento, cidade: lead_cidade, uf: lead_uf, perfil: perfilDoLead },
    });
  }
  return fora;
}

/** `semSite`: as peças do lead sem site (diagnóstico e página de links); a chave só existe quando há peças COM DIREÇÃO APROVADA (lida de novo, válida), e nunca junto de uma demonstração de verdade. */
export type PacotePublico = { status: "pronto" | "enviado"; leadNome: string; demo: Demo | null; site: SiteProposto | null; semSite?: PecasSemSite };

/** A linha de `hub_pacote_publico`: as peças gravadas e os campos do CADASTRO do lead (nunca telefone nem e-mail). */
type LinhaPublica = {
  status: "pronto" | "enviado"; lead_nome: string; lead_segmento: string | null; lead_cidade: string | null; lead_uf: string | null;
  lead_site_url: string | null; lead_site_tipo: string | null; demo: Demo | PecasSemSite | null; site: SiteProposto | null;
};

/**
 * O que as páginas `/p/<token>/demo` e `/p/<token>/site` podem mostrar. `null` = token errado ou pacote sem página.
 *
 * Desde a Etapa 2 (24/11) as páginas renderizam o JSON GRAVADO, sem regenerar: ele foi escrito pela IA e só foi gravado
 * depois de passar pelas travas (`validarEscrito`, na rota da Prancheta) e pelas 4 lentes. A última cerca continua aqui:
 * peça gravada com telefone ou e-mail não vira página. O nome no topo vem do cadastro VIVO do lead (`cadastroDoLead`).
 */
export async function lerPacotePublico(banco: BancoDosPacotes, token: string): Promise<PacotePublico | null> {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43,}$/.test(token)) return null;
  const [p] = await chamar<LinhaPublica>(banco, "hub_pacote_publico", { p_token: token }, "abrir a página do pacote");
  if (!p) return null;
  try {
    exigirSemContato({ demo: p.demo, site: p.site }, "pacote gravado");
  } catch {
    return null;
  }
  // a coluna `demo` também guarda as peças do lead sem site: não são uma demonstração (nada a regenerar) e a página /demo nunca as
  // recebe. Só valem como prontas com a direção aprovada e válida (lida de novo): sem ela a chave `semSite` não existe e as páginas
  // dão 404. Não há visual padrão para cair.
  if (ehPecasSemSite(p.demo)) {
    return { status: p.status, leadNome: p.demo.presenca.nome, demo: null, site: null, ...(lerDirecaoSemSite(p.demo) ? { semSite: p.demo } : {}) };
  }
  const cadastro = cadastroDoLead({ nome: p.lead_nome, segmento: p.lead_segmento, cidade: p.lead_cidade, uf: p.lead_uf, site_url: p.lead_site_url, site_tipo: p.lead_site_tipo });
  const site = ehObjeto(p.site) && Array.isArray((p.site as { secoes?: unknown }).secoes) ? p.site : null;
  const demo = ehObjeto(p.demo) && typeof (p.demo as { tipo?: unknown }).tipo === "string" ? p.demo : null;
  // o NOME da empresa (demo ou cadastro), nunca o título do herói, que pode ser o slogan do material (dono, 25/11)
  const leadNome = demo?.empresa || cadastro.nome || site?.secoes.find((s) => s.tipo === "hero")?.titulo || "";
  return { status: p.status, leadNome, demo, site };
}

export function ehEtapa(v: unknown): v is Etapa {
  return ETAPAS.includes(v as Etapa);
}
