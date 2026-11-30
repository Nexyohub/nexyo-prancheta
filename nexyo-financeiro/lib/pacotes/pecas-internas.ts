import { urlComEsquema } from "@/lib/fluxo/elegibilidade";
import { medirSite } from "@/lib/fluxo/busca-site.servidor";
import type { AnaliseDoSite } from "@/lib/fluxo/analise-site";
import type { Necessidade } from "@/lib/descobrir/fila";
import { ehPecasDaProposta, type Achado, type PecasDaProposta } from "@/lib/hub/tipos";
import { analisePublica, criarRepoRelatorios } from "@/lib/propostas/relatorio-publico";
import { necessidadesDaAnalise } from "@/lib/fluxo/necessidades-da-analise";
import type { ClienteHub } from "@/lib/propostas/cliente";
import { criarRepoPropostas } from "@/lib/propostas/repo";
import { temDadoPessoal } from "@/lib/propostas/validar";
import type { GeradorDeEtapa, PecasDoPacote } from "./orquestrador";

/**
 * As duas peças INTERNAS do pacote: o relatório e a proposta do lead, pelos repositórios de `lib/propostas`.
 *
 * As duas nascem e ficam em RASCUNHO. Este arquivo só enxerga, dos repositórios, o que cria e atualiza rascunho (os
 * `Pick` abaixo): colocar no ar e mandar para revisão continuam sendo cliques de gente, na tela de Propostas e na do
 * relatório do lead. O pacote guarda só o id de cada uma; elas não entram no rascunho do WhatsApp.
 *
 * Nada inventado: o relatório é o retrato MEDIDO que `gerarRelatorio` monta do lead; a proposta é só o CONTÊINER v1 que
 * `criarDoLead` abre (diagnóstico = necessidades observadas), com a análise medida congelada. Título, diagnóstico e
 * escopo da proposta, e o texto do relatório, são ESCRITOS pela IA na Prancheta (Etapa 2, 24/11) e gravados pelo banco
 * (`hub_pacote_prancheta_salvar`) só em rascunho. Investimento e prazo ficam vazios: são decisão de gente.
 */

export const AUTOR_DO_PACOTE = "pacote automático";
type RepoDeRelatorios = Pick<ReturnType<typeof criarRepoRelatorios>, "gerarRelatorio">;
type RepoDePropostas = Pick<ReturnType<typeof criarRepoPropostas>, "criarDoLead" | "porId" | "atualizarRascunho">;

/** Necessidade com telefone ou e-mail não entra em proposta (a mesma régua do diagnóstico, em `lib/propostas/repo.ts`). */
const semDadoPessoal = (n: Necessidade) => ![n.titulo, n.evidencia, n.fonte].some(temDadoPessoal);

const achados = (necessidades: Necessidade[]): Achado[] =>
  necessidades.filter(semDadoPessoal).map((n) => ({ titulo: n.titulo, evidencia: n.evidencia, fonte: n.fonte }));

/**
 * `cliente` é chamado a cada geração, não na carga do módulo: em produção ele é `clienteDoHub`, que lança enquanto o
 * banco do Hub não está ligado, e esse erro tem de virar tentativa da peça (com o motivo escrito), não queda do import.
 */
export function geradoresDasPecasInternas(
  cliente: () => ClienteHub,
  medir: (url: string) => Promise<AnaliseDoSite> = medirSite,
): { relatorio: GeradorDeEtapa; proposta: GeradorDeEtapa } {
  const relatorios = (): RepoDeRelatorios => criarRepoRelatorios(cliente());
  const propostas = (): RepoDePropostas => criarRepoPropostas(cliente());

  /**
   * Idempotente pelo caminho da main: se a última versão do lead é rascunho, `gerarRelatorio` a regrava; não empilha.
   * Com site cadastrado, mede uma vez; medição com erro não derruba o relatório, que sai sem a análise.
   */
  const relatorio: GeradorDeEtapa = async ({ orgId, lead, analise: jaMedida, medicaoTentada }) => {
    const repo = relatorios();
    // a medição que decidiu o pacote (lead sem necessidades) é a mesma do relatório: não mede duas vezes, nem quando ela
    // deu erro (robots, 403, fora do ar)
    const medida = jaMedida ?? (lead.site_url && !medicaoTentada ? await medir(urlComEsquema(lead.site_url)).catch(() => null) : null);
    const analise = medida && !medida.erro ? medida : undefined;
    const r = await repo.gerarRelatorio(orgId, lead.id, AUTOR_DO_PACOTE, analise);
    return { status: "pronto", relatorioId: r.id };
  };

  /**
   * Lead que já tem proposta (qualquer versão, de qualquer autor) fica com ela, intocada: o pacote aponta para a mais
   * recente. Proposta nova é o contêiner em rascunho; a análise medida fica CONGELADA nela (`doc.analise`) para a
   * publicação conferir contra ela, e o diagnóstico vazio sai dos itens medidos. O texto é da Prancheta.
   */
  const proposta: GeradorDeEtapa = async ({ orgId, lead, analise }) => {
    const repo = propostas();
    const criada = await repo.criarDoLead(orgId, lead.id, AUTOR_DO_PACOTE);
    if (!criada.ok) throw new Error("lead não encontrado no banco do Hub");
    const atual = await repo.porId(orgId, criada.id);
    if (!atual) throw new Error("a proposta sumiu logo depois de criada");
    if (criada.existente || atual.status !== "rascunho") return { status: "pronto", propostaId: atual.id };
    const daAnalise = atual.doc.diagnostico.length === 0 && analise ? analisePublica(analise) : undefined;
    if (!daAnalise) return { status: "pronto", propostaId: atual.id };
    const doc = { ...atual.doc, diagnostico: achados(necessidadesDaAnalise(daAnalise)), analise: daAnalise };
    const gravada = await repo.atualizarRascunho(orgId, atual.id, doc, AUTOR_DO_PACOTE, { camposDoServidor: true });
    if (!gravada.ok) throw new Error("a proposta deixou de ser rascunho durante a geração");
    return { status: "pronto", propostaId: gravada.id };
  };

  return { relatorio, proposta };
}

/**
 * Grava na proposta do pacote (pelo id que o pacote guarda, de qualquer autor) os links do que ele preparou, para a
 * proposta mostrar em "O que já preparamos". Só em RASCUNHO: proposta que já foi para revisão ou publicação não muda.
 * O autor da proposta fica o mesmo. O link do relatório só entra depois de publicado (antes não existe `/r/<token>`);
 * quem o põe na hora da publicação é `publicarRelatorio`.
 */
export function anexarPecasNaProposta(cliente: () => ClienteHub): (pecas: PecasDoPacote) => Promise<void> {
  return async ({ orgId, propostaId, relatorioId, links }) => {
    const db = cliente();
    const repo: RepoDePropostas = criarRepoPropostas(db);
    const atual = await repo.porId(orgId, propostaId);
    if (!atual || atual.status !== "rascunho") return;
    const relatorios: Pick<ReturnType<typeof criarRepoRelatorios>, "porId"> = criarRepoRelatorios(db);
    const relatorio = relatorioId ? await relatorios.porId(orgId, relatorioId) : null;
    const pecas: PecasDaProposta = {
      ...(relatorio?.status === "publicado" && relatorio.token ? { relatorio: `/r/${relatorio.token}` } : {}),
      ...links,
    };
    if (!ehPecasDaProposta(pecas)) throw new Error("links das peças fora do formato esperado");
    if (JSON.stringify(atual.doc.pecas ?? {}) === JSON.stringify(pecas)) return;
    const { pecas: _antigas, ...resto } = atual.doc;
    const doc = Object.keys(pecas).length > 0 ? { ...resto, pecas } : resto;
    const gravada = await repo.atualizarRascunho(orgId, propostaId, doc, atual.autor ?? AUTOR_DO_PACOTE, { camposDoServidor: true });
    if (!gravada.ok && gravada.motivo === "inexistente") throw new Error("a proposta do pacote sumiu");
  };
}
