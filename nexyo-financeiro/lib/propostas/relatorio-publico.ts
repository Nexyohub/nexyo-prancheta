import type { AnaliseDoSite } from "@/lib/fluxo/analise-site";
import { ehAnaliseDoSite } from "@/lib/fluxo/analise-site.valida";
import { necessidadesDoLead } from "@/lib/descobrir/fila";
import { can, type Papel } from "@/lib/hub/permissoes";
import { ehPropostaDoc, ehRelatorioPublicoDoc, FORMATO_TOKEN, type AchadoPublico, type PropostaDoc, type RelatorioPublicoDoc, type StatusRelatorio } from "@/lib/hub/tipos";
import { nomeDaCapa } from "./relatorio";
import { dados, type ClienteHub } from "./cliente";
import { gerarToken, TAMANHO_TOKEN } from "./token";
import { caminhosComDadoPessoal, temDadoPessoal } from "./validar";

export type RelatorioRegistro = {
  id: string;
  leadId: string;
  versao: number;
  status: StatusRelatorio;
  doc: RelatorioPublicoDoc;
  token: string | null;
  publicadoEm: string | null;
  atualizadoEm: string;
};

type Linha = {
  id: string; lead_id: string; versao: number; status: StatusRelatorio; doc: RelatorioPublicoDoc;
  token: string | null; publicado_em: string | null; atualizado_em: string;
};

const COLUNAS = "id, lead_id, versao, status, doc, token, publicado_em, atualizado_em";
const TITULOS_NO_RESUMO = 3;

const paraRegistro = (l: Linha): RelatorioRegistro => ({
  id: l.id, leadId: l.lead_id, versao: l.versao, status: l.status, doc: l.doc, token: l.token,
  publicadoEm: l.publicado_em, atualizadoEm: l.atualizado_em,
});

/** Só achado com evidência e fonte, e nenhum com telefone ou e-mail em título, evidência OU fonte (um wa.me é telefone). */
function achadosPublicos(sinais: unknown): AchadoPublico[] {
  return necessidadesDoLead({ sinais })
    .filter((n) => ![n.titulo, n.evidencia, n.fonte].some(temDadoPessoal))
    .sort((a, b) => b.gravidade - a.gravidade)
    .map((n) => ({ titulo: n.titulo, evidencia: n.evidencia, fonte: n.fonte, ...(n.medidoEm ? { medidoEm: n.medidoEm } : {}) }));
}

/**
 * O resumo como ele era antes de contar a análise (só os achados). Rascunho gravado com ele continua publicável: a
 * publicação compara pela mesma frase que o gerou (ver `publicarRelatorio`).
 */
function resumoSoDosAchados(achados: AchadoPublico[]): string {
  if (achados.length === 0) return "Ainda não há achados com fonte para apresentar.";
  const titulos = achados.slice(0, TITULOS_NO_RESUMO).map((a) => a.titulo);
  const resto = achados.length - titulos.length;
  const lista = resto > 0 ? `${titulos.join("; ")} e mais ${resto}` : titulos.join("; ");
  const quantos = achados.length === 1 ? "1 achado" : `${achados.length} achados`;
  return `${quantos} com fonte: ${lista}.\nCada um traz a evidência observada e de onde ela veio.`;
}

const ORDEM_DA_GRAVIDADE = { bloqueador: 0, alta: 1, media: 2 } as const;

/**
 * Contagem e títulos dos achados e dos itens medidos na análise do site, nada além: nenhum adjetivo que a medição não
 * deu. Lead sem necessidades gravadas (qualquer nicho fora dos de software) tem só a análise, e o resumo fala dela em vez
 * de dizer "não há achados" em cima de uma análise cheia.
 */
function resumoDos(achados: AchadoPublico[], analise?: AnaliseDoSite): string {
  const itens = (analise?.eixos ?? []).flatMap((e) => e.itens).sort((a, b) => ORDEM_DA_GRAVIDADE[a.gravidade] - ORDEM_DA_GRAVIDADE[b.gravidade]);
  const todos = [...achados.map((a) => a.titulo), ...itens.map((i) => i.titulo)];
  if (todos.length === 0) return "Ainda não há achados com fonte para apresentar.";
  const titulos = todos.slice(0, TITULOS_NO_RESUMO);
  const resto = todos.length - titulos.length;
  const lista = resto > 0 ? `${titulos.join("; ")} e mais ${resto}` : titulos.join("; ");
  const quantos = todos.length === 1 ? "1 achado" : `${todos.length} achados`;
  return `${quantos} com fonte: ${lista}.\nCada um traz a evidência observada e de onde ela veio.`;
}

const semPessoal = (...textos: (string | undefined)[]) => !textos.some((t) => t !== undefined && temDadoPessoal(t));

/** A análise que pode ir ao público: formato conhecido, sem telefone nem e-mail; item com dado pessoal em título, fato, fonte ou url sai. */
export function analisePublica(analise: unknown): AnaliseDoSite | undefined {
  if (!ehAnaliseDoSite(analise) || !semPessoal(analise.url, analise.erro)) return undefined;
  return {
    ...analise,
    eixos: analise.eixos.map((e) => ({ ...e, itens: e.itens.filter((i) => semPessoal(i.titulo, i.fato, i.fonte)) })),
  };
}

const temItemNaAnalise = (analise?: AnaliseDoSite) => (analise?.eixos ?? []).some((e) => e.itens.length > 0);

/**
 * O documento público a partir do lead. Pura: o mesmo lead e o mesmo token de proposta dão o mesmo documento, e é isso que
 * a publicação usa para recusar rascunho adulterado. Não há campo de custo medido nos dados de hoje: a seção não nasce.
 */
export function montarRelatorioPublico(lead: { nome: string; sinais: unknown }, propostaToken?: string | null, analise?: AnaliseDoSite): RelatorioPublicoDoc {
  const achados = achadosPublicos(lead.sinais);
  const analiseSegura = analise ? analisePublica(analise) : undefined;
  return {
    versao: 1,
    empresa: nomeDaCapa(lead.nome),
    resumo: resumoDos(achados, analiseSegura),
    achados,
    ...(analiseSegura ? { analise: analiseSegura } : {}),
    ...(propostaToken && FORMATO_TOKEN.test(propostaToken) ? { propostaToken } : {}),
  };
}

/** Documento que pode ir ao público: formato conhecido e nenhum texto com telefone ou e-mail (o token da proposta é conferido pelo formato). */
export function relatorioServivel(doc: unknown): doc is RelatorioPublicoDoc {
  if (!ehRelatorioPublicoDoc(doc)) return false;
  const { propostaToken: _token, ...textos } = doc;
  return caminhosComDadoPessoal(textos).length === 0;
}

/** O instante em microssegundos (o `Date` do JS para no milissegundo, e duas gravações cabem no mesmo). */
function microssegundos(iso: string): number | null {
  const m = /^(.*?)(?:\.(\d{1,6}))?(Z|[+-]\d{2}(?::?\d{2})?)$/.exec(iso.trim().replace(" ", "T"));
  const ms = m ? Date.parse(`${m[1]}${m[3].length === 3 ? `${m[3]}:00` : m[3]}`) : NaN;
  return Number.isNaN(ms) ? null : ms * 1000 + Number((m![2] ?? "").padEnd(6, "0"));
}

/**
 * Repositório do relatório público. O dash fala com o banco como service role (ignora a RLS): TODA consulta filtra
 * `org_id`, e relatório ou lead de outra organização se comporta como inexistente.
 */
export function criarRepoRelatorios(db: ClienteHub) {
  async function leadDaOrg(orgId: string, leadId: string) {
    return dados<{ nome: string; sinais: unknown } | null>(await db.from("crm_leads").select("nome, sinais").eq("id", leadId).eq("org_id", orgId).maybeSingle());
  }

  /** Token da proposta PUBLICADA mais recente do lead (rascunho, revisão, aceita e recusada não viram link). */
  async function tokenDaProposta(orgId: string, leadId: string): Promise<string | null> {
    const linhas = dados<{ token: string }[]>(
      await db.from("crm_propostas").select("token").eq("org_id", orgId).eq("lead_id", leadId).eq("status", "publicada").not("token", "is", null).order("versao", { ascending: false }).limit(1),
    );
    return linhas[0]?.token ?? null;
  }

  async function docAtual(orgId: string, leadId: string, analise?: AnaliseDoSite): Promise<RelatorioPublicoDoc | null> {
    const lead = await leadDaOrg(orgId, leadId);
    return lead ? montarRelatorioPublico(lead, await tokenDaProposta(orgId, leadId), analise) : null;
  }

  async function porId(orgId: string, id: string): Promise<RelatorioRegistro | null> {
    const linha = dados<Linha | null>(await db.from("crm_relatorios").select(COLUNAS).eq("id", id).eq("org_id", orgId).maybeSingle());
    return linha ? paraRegistro(linha) : null;
  }

  async function listar(orgId: string): Promise<RelatorioRegistro[]> {
    const linhas = dados<Linha[]>(await db.from("crm_relatorios").select(COLUNAS).eq("org_id", orgId).order("atualizado_em", { ascending: false }).order("versao", { ascending: false }));
    return linhas.map(paraRegistro);
  }

  /** Versão mais recente do relatório do lead (rascunho ou publicado), ou null. */
  async function porLead(orgId: string, leadId: string): Promise<RelatorioRegistro | null> {
    const linhas = dados<Linha[]>(await db.from("crm_relatorios").select(COLUNAS).eq("org_id", orgId).eq("lead_id", leadId).order("versao", { ascending: false }).limit(1));
    return linhas[0] ? paraRegistro(linhas[0]) : null;
  }

  /** Último relatório PUBLICADO do lead (o link que a equipe copia), ou null. */
  async function publicadoDoLead(orgId: string, leadId: string): Promise<RelatorioRegistro | null> {
    const linhas = dados<Linha[]>(await db.from("crm_relatorios").select(COLUNAS).eq("org_id", orgId).eq("lead_id", leadId).eq("status", "publicado").order("versao", { ascending: false }).limit(1));
    return linhas[0] ? paraRegistro(linhas[0]) : null;
  }

  /**
   * Gera (ou regera) o RASCUNHO do relatório público do lead: snapshot do que foi medido agora. Se a última versão é
   * rascunho, atualiza; se é publicada, abre a seguinte. Nunca publica: publicar é clique humano.
   */
  async function gerarRelatorio(orgId: string, leadId: string, autor: string | null = null, analise?: AnaliseDoSite): Promise<{ id: string; versao: number }> {
    const ultima = await porLead(orgId, leadId);
    // regerar sem medição nova (o botão da ficha) mantém a análise que a versão anterior tinha: regerar não apaga medição
    const doc = await docAtual(orgId, leadId, analise ?? (ehAnaliseDoSite(ultima?.doc.analise) ? ultima!.doc.analise : undefined));
    if (!doc) throw new Error("lead não encontrado");
    if (!relatorioServivel(doc)) throw new Error("relatório com dado pessoal");
    if (ultima?.status === "rascunho") {
      const [r] = dados<{ id: string; versao: number }[]>(
        await db.from("crm_relatorios").update({ doc, criado_por: autor }).eq("id", ultima.id).eq("org_id", orgId).eq("status", "rascunho").select("id, versao"),
      );
      if (r) return r;
    }
    const [nova] = dados<{ id: string; versao: number }[]>(
      await db.from("crm_relatorios").insert({ org_id: orgId, lead_id: leadId, versao: (ultima?.versao ?? 0) + 1, status: "rascunho", doc, criado_por: autor }).select("id, versao"),
    );
    return nova;
  }

  /**
   * PONTO ÚNICO do link do relatório na proposta: publicou, a proposta em rascunho mais recente do lead (de qualquer autor)
   * ganha `pecas.relatorio = /r/<token>`. A publicação já aconteceu: falha aqui registra e segue, não a desfaz.
   */
  async function linkNaProposta(orgId: string, leadId: string, token: string): Promise<void> {
    try {
      const [p] = dados<{ id: string; status: string; doc: PropostaDoc }[]>(
        await db.from("crm_propostas").select("id, status, doc").eq("org_id", orgId).eq("lead_id", leadId).order("versao", { ascending: false }).limit(1),
      );
      if (!p || p.status !== "rascunho" || !ehPropostaDoc(p.doc)) return;
      const doc: PropostaDoc = { ...p.doc, pecas: { ...p.doc.pecas, relatorio: `/r/${token}` } };
      if (!ehPropostaDoc(doc)) return;
      dados(await db.from("crm_propostas").update({ doc }).eq("id", p.id).eq("org_id", orgId).eq("status", "rascunho").select("id"));
    } catch (e) {
      console.error("[relatorio] link do relatório na proposta:", e instanceof Error ? e.message : e);
    }
  }

  /** O resumo do rascunho é o que a Prancheta gravou e ninguém o tocou depois (`hub_pacotes` só o servidor grava). */
  async function resumoDaPrancheta(orgId: string, relatorioId: string, atualizadoEm: string): Promise<boolean> {
    const linhas = dados<{ etapas: { relatorio?: { escrito_em?: unknown } } | null }[]>(
      await db.from("hub_pacotes").select("etapas").eq("org_id", orgId).eq("relatorio_id", relatorioId),
    );
    const t = microssegundos(atualizadoEm);
    return t !== null && linhas.some((l) => typeof l.etapas?.relatorio?.escrito_em === "string" && microssegundos(l.etapas.relatorio.escrito_em) === t);
  }

  /**
   * Publica um rascunho: só papel que publica proposta. O documento gravado tem de ser IGUAL ao que o servidor gera agora do
   * lead (a comparação vai no próprio UPDATE): rascunho adulterado pela sessão, ou lead que mudou desde a geração, não sai.
   * `tokenDado`: o piloto publica com o token que já foi para a mensagem revisada (mesmas validações; o token é dele).
   */
  async function publicarRelatorio(orgId: string, relatorioId: string, papel: Papel, tokenDado?: string): Promise<{ token: string }> {
    if (!can(papel, "publicar", "proposta")) throw new Error("sem permissão para publicar relatório");
    const atual = await porId(orgId, relatorioId);
    if (!atual) throw new Error("relatório não encontrado");
    if (atual.status !== "rascunho") throw new Error("só relatório em rascunho pode ser publicado");
    const daAnalise = atual.doc.analise;
    if (daAnalise !== undefined && (!ehAnaliseDoSite(daAnalise) || caminhosComDadoPessoal(daAnalise).length > 0)) {
      throw new Error("análise do site inválida no rascunho: gere de novo");
    }
    const gerado = await docAtual(orgId, atual.leadId, daAnalise);
    // rascunho gravado antes do resumo contar a análise: mesmo documento, com a frase da função que o gerou. E o resumo
    // escrito pela Prancheta (20270116): só o resumo muda, e só se ninguém mexeu no rascunho depois (o `atualizado_em`
    // dele é o `escrito_em` do pacote, gravados na mesma transação). Sem isto nenhum pacote escrito publicava (25/11).
    const resumoAceito = gerado && atual.doc.resumo !== gerado.resumo && typeof atual.doc.resumo === "string"
      && (atual.doc.resumo === resumoSoDosAchados(gerado.achados) || await resumoDaPrancheta(orgId, relatorioId, atual.atualizadoEm));
    const esperado = gerado && resumoAceito ? { ...gerado, resumo: atual.doc.resumo } : gerado;
    if (!esperado || !relatorioServivel(esperado)) throw new Error("relatório desatualizado: gere de novo");
    if (esperado.achados.length === 0 && !temItemNaAnalise(esperado.analise)) throw new Error("relatório sem achado não se publica");
    if (tokenDado !== undefined && (typeof tokenDado !== "string" || tokenDado.length < TAMANHO_TOKEN || !/^[A-Za-z0-9_-]+$/.test(tokenDado))) {
      throw new Error("token do relatório inválido");
    }
    const token = tokenDado ?? gerarToken();
    const publicado = dados<string | null>(await db.rpc("hub_relatorio_publicar", { p_org: orgId, p_id: relatorioId, p_token: token, p_doc: esperado }));
    if (!publicado) throw new Error("relatório desatualizado: gere de novo");
    await linkNaProposta(orgId, atual.leadId, token);
    return { token };
  }

  /** A página pública lê só pela função security definer: o documento publicado e a data, nada da linha. */
  async function publicoPorToken(token: string): Promise<{ doc: RelatorioPublicoDoc; publicadoEm: string | null } | null> {
    if (typeof token !== "string" || token.length < TAMANHO_TOKEN) return null;
    const r = dados<{ doc?: unknown; publicado_em?: unknown } | null>(await db.rpc("hub_relatorio_publico", { p_token: token }));
    if (!r || !ehRelatorioPublicoDoc(r.doc)) return null;
    return { doc: r.doc, publicadoEm: typeof r.publicado_em === "string" ? r.publicado_em : null };
  }

  /** A análise guardada em cada relatório pedido, da org (uma consulta só, para o quadro). Id sem análise fica de fora. */
  async function analisesPorId(orgId: string, ids: string[]): Promise<Map<string, AnaliseDoSite>> {
    const mapa = new Map<string, AnaliseDoSite>();
    if (ids.length === 0) return mapa;
    const linhas = dados<{ id: string; doc: { analise?: unknown } | null }[]>(await db.from("crm_relatorios").select("id, doc").eq("org_id", orgId).in("id", ids));
    for (const l of linhas) if (ehAnaliseDoSite(l.doc?.analise)) mapa.set(l.id, l.doc!.analise as AnaliseDoSite);
    return mapa;
  }

  return { gerarRelatorio, publicarRelatorio, analisesPorId, publicoPorToken, porId, porLead, publicadoDoLead, listar };
}
