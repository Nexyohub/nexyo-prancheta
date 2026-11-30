import type { Elegibilidade } from "@/lib/fluxo/elegibilidade";
import type { AnaliseDoSite } from "@/lib/fluxo/analise-site";
import { necessidadesDoLead, type Necessidade } from "@/lib/descobrir/fila";
import { ROTULO_DA_FALTA, urlComEsquema } from "@/lib/fluxo/elegibilidade";
import { necessidadesDaAnalise, necessidadesDaPresenca } from "@/lib/fluxo/necessidades-da-analise";
import { ContatoNoConteudo, exigirSemContato } from "./contato";
import { clienteDoHub } from "@/lib/propostas/banco";
import type { ClienteHub } from "@/lib/propostas/cliente";
import { ehPecasSemSite, resultadoSemSite, type PecasSemSite } from "./pecas-sem-site";
import type { ContatosDosFatos } from "./presenca";
import {
  abrirPacote, ehEtapa, fecharAposResposta, fecharPacote, gravarEtapa, gravarMaterial, lerLead, lerPacote, reabrirPacote,
  type BancoDosPacotes, type ProdutoDaEtapa,
} from "./repositorio";
import { geradoresDasPecasInternas } from "./pecas-internas";
import { montarMaterial, type Material } from "./material";
import { ETAPAS, type EstadoDaEtapa, type Etapa, type EtapasDoPacote, type LeadDoPacote, type Pacote, type PacoteId, type StatusDoPacote } from "./tipos";

/**
 * O orquestrador do pacote automático: relatório (medido) → proposta (rascunho) → material → Prancheta.
 *
 * GERAR NUNCA ENVIA NEM PUBLICA. Este módulo só conversa com as funções `hub_pacote_*`: não grava `enviado`, não cria
 * evento no lead, não chama canal nem fila. O pacote para em `pronto` com um rascunho; enviar é clique humano, em outra
 * ação. Relatório e proposta nascem em rascunho (`pecas-internas.ts`); colocar no ar também é clique humano.
 *
 * ESCRITO PELA IA (Etapa 2, decisão do dono 24/11): o Worker NÃO escreve demo, site, proposta nem o texto do relatório.
 * Ele mede o relatório, abre o contêiner da proposta, junta o `material` do lead (site lido, bio, cadastro, relatório
 * medido, concorrentes), grava no pacote e fecha `pronto` SÓ com o relatório (site depois da resposta, dono 25/11):
 * site, demo e proposta ficam `apos_resposta`. Quando o lead responde, o banco leva o pacote a `aguardando_prancheta` e
 * enfileira, na mesma transação, o pedido da Prancheta para o daemon do Mac (migração 20270144). Lá a IA escreve as peças a
 * partir do material, as travas conferem e as lentes revisam. Não há gerador por código: sem resposta, não há site.
 *
 * Relatório e proposta tentam até 3 vezes; cada falha fica em `erros` ("<etapa> tentativa n: <mensagem>"); na última a
 * peça e o pacote ficam `falhou`.
 */

export const MAX_TENTATIVAS = 3;
/** Tentativas por peça: as públicas (demonstração e site) são determinísticas e tentam 1 vez. */
export const tentativasDa = (etapa: Etapa): number => (PUBLICAS.includes(etapa) ? 1 : MAX_TENTATIVAS);
/** As peças sem as quais não há pacote pronto. */
export const OBRIGATORIAS: readonly Etapa[] = ["relatorio", "proposta"];
/** As peças com página pública (`/p/<token>/...`): as únicas que o rascunho do WhatsApp cita. A Prancheta as escreve. */
export const PUBLICAS: readonly Etapa[] = ["demo", "site"];
/** O motivo de demo e site no Worker: quem as escreve é a Prancheta, no daemon. */
export const ESCRITA_PELA_PRANCHETA = "a Prancheta escreve esta peça a partir do material do lead";

/** `analise`: a medição do site que já foi feita para decidir o pacote (lead sem necessidades); o relatório a reusa em vez de medir de novo. */
/** `medicaoTentada`: o site já foi medido nesta geração e deu erro (robots, 403, fora do ar): o relatório não mede de novo. */
export type EntradaDaEtapa = { orgId: string; pacoteId: PacoteId; lead: LeadDoPacote; necessidades: Necessidade[]; analise?: AnaliseDoSite | null; medicaoTentada?: boolean; /** Só lead sem site: telefone, e-mail e seguidores do cadastro (viram só booleano e faixa nas peças). */ contatos?: ContatosDosFatos | null };
/** Os links das peças que a proposta mostra em "O que já preparamos". Só de peça pronta; relatório só depois de publicado. */
export type PecasDoPacote = { orgId: string; propostaId: string; relatorioId: string | null; links: { site?: string; demo?: string } };
export type ResultadoDaEtapa = ({ status: "pronto" } & ProdutoDaEtapa) | { status: "aguardando"; motivo: string; /** Lead sem site: as peças (diagnóstico e página de links), gravadas na coluna `demo`; a direção vem do daemon. */ demo?: PecasSemSite };
export type GeradorDeEtapa = (entrada: EntradaDaEtapa) => ResultadoDaEtapa | Promise<ResultadoDaEtapa>;
export type DepsDoPacote = {
  banco: BancoDosPacotes;
  agora: () => Date;
  geradores: Record<Etapa, GeradorDeEtapa>;
  /** Origem pública do dash (`APP_URL`), para o link do relatório publicado na revisão do fluxo. */
  urlBase?: string;
  /** A elegibilidade do lead para o fluxo automático, lida na hora de gerar. `null` = lead fora da organização. */
  elegibilidade: (orgId: string, leadId: string) => Promise<Elegibilidade | null>;
  analiseDoRelatorio?: (orgId: string, relatorioId: string) => Promise<AnaliseDoSite | null>;
  /**
   * Mede o site do lead. Só é chamada quando o lead não trouxe necessidades (a prospecção não as grava para todo nicho):
   * os itens medidos viram as necessidades do pacote (`necessidadesDaAnalise`). Sem ela, lead sem necessidade não gera.
   */
  medir?: (url: string) => Promise<AnaliseDoSite>;
  /** Grava na proposta (rascunho do pacote) os links das peças. Opcional: sem ela a proposta sai sem a seção. */
  anexarPecas?: (pecas: PecasDoPacote) => Promise<void>;
  /** Lead sem site: telefone, e-mail e seguidores do cadastro (service role). Sem ela, lead sem site não ganha as peças sem site. */
  contatosDoLead?: (orgId: string, leadId: string) => Promise<ContatosDosFatos | null>;
  /** Lê o texto da página inicial do site PRÓPRIO do lead para o material. `null` = não deu para ler (sem inventar). */
  lerSiteDoLead?: (url: string) => Promise<{ fonte: string; secoes: { titulo?: unknown; chamada?: unknown; paragrafos?: unknown; itens?: unknown }[] } | null>;
  /** Concorrentes do mesmo nicho e cidade, para o material. Falha = lista vazia. */
  concorrentes?: (lead: LeadDoPacote) => Promise<{ nome: string; url: string }[]>;
};

/** Demo e site no Worker: sempre `aguardando`. Quem as escreve é a Prancheta (IA no daemon), a partir do material. */
const pelaPrancheta: GeradorDeEtapa = () => ({ status: "aguardando", motivo: ESCRITA_PELA_PRANCHETA });

/**
 * Os geradores de produção: relatório (medido) e proposta (contêiner em rascunho) gravam no banco do Hub, que entra por
 * `cliente` (o teste passa o PGlite). Demo e site esperam a Prancheta.
 */
export const geradoresPadrao = (
  cliente: () => ClienteHub, medir?: (url: string) => Promise<AnaliseDoSite>,
): Record<Etapa, GeradorDeEtapa> => ({
  ...geradoresDasPecasInternas(cliente, medir),
  // lead sem site: no lugar da demonstração, as peças /presenca e /links (a direção de design vem do daemon, depois).
  // Os demais (e o sem site sem as peças) esperam a Prancheta, que escreve demo e site a partir do material.
  demo: (entrada) => {
    const sem = entrada.contatos ? resultadoSemSite(entrada.lead, entrada.contatos) : null;
    return sem ?? pelaPrancheta(entrada);
  },
  site: pelaPrancheta,
});

/** Com o banco do Hub de produção. Enquanto ele não está ligado (`clienteDoHub` lança), relatório e proposta falham com esse motivo. */
export const GERADORES_PADRAO: Record<Etapa, GeradorDeEtapa> = geradoresPadrao(clienteDoHub);

/**
 * Quando o pacote dispara: lead QUALIFICADO. "Qualificado" é a decisão de triagem valendo (`hub_pacote_lead.qualificado`),
 * não uma etapa do funil: qualificar deixa o lead em `novo`. Necessidade NÃO é régua (decisão do dono, 24/11: "não
 * encontrar erro, crítico ou falha no site do lead não é régua de descarte, e o lead não precisa ter site"): lead sem
 * necessidade de gravidade 2+, com robots.txt ou 403 na medição, ou sem site, ganha o pacote com o que houver.
 */
export function deveGerarPacote(lead: { qualificado?: boolean }): boolean {
  return lead.qualificado === true;
}

/**
 * As necessidades com que o pacote trabalha. As do lead mandam; lead sem nenhuma (advocacia, infoprodutor: a prospecção
 * só as grava para alguns segmentos) usa os itens MEDIDOS no site, com fonte. A análise vem do relatório que o pacote já
 * gerou (refazer) ou de uma medição agora. Medição com erro, sem site ou sem `medir`: nenhuma necessidade (nunca inventa).
 */
async function necessidadesDoPacote(deps: DepsDoPacote, orgId: string, lead: LeadDoPacote, relatorioId?: string | null): Promise<{ necessidades: Necessidade[]; analise: AnaliseDoSite | null; medicaoTentada?: boolean }> {
  const doLead = necessidadesDoLead(lead);
  if (doLead.length > 0) return { necessidades: doLead, analise: null };
  let analise: AnaliseDoSite | null = null;
  let medicaoTentada = false;
  if (relatorioId && deps.analiseDoRelatorio) analise = await deps.analiseDoRelatorio(orgId, relatorioId).catch(() => null);
  if (!analise && lead.site_url && deps.medir) {
    medicaoTentada = true;
    analise = await deps.medir(urlComEsquema(lead.site_url)).catch(() => null);
  }
  const medida = analise && !analise.erro ? analise : null;
  // sem site próprio ou só link na bio também é necessidade (decisão do dono, 24/11), somada às medidas
  const necessidades = [...necessidadesDaPresenca(lead), ...necessidadesDaAnalise(medida)].sort((x, y) => y.gravidade - x.gravidade);
  return { necessidades, analise: medida, ...(medicaoTentada && !medida ? { medicaoTentada: true } : {}) };
}

export class PacoteNaoRefazivel extends Error {
  constructor() {
    super("Não há o que gerar de novo neste pacote: a peça não falhou e a geração não está parada.");
    this.name = "PacoteNaoRefazivel";
  }
}

export class PacoteEmGeracao extends Error {
  constructor() {
    super("Este pacote está sendo gerado agora. Espere terminar para refazer uma peça.");
    this.name = "PacoteEmGeracao";
  }
}

export class PacoteJaEnviado extends Error {
  constructor() {
    super("Este pacote já foi enviado: o que a pessoa recebeu não se refaz.");
    this.name = "PacoteJaEnviado";
  }
}

function mensagemDoErro(e: unknown): string {
  // ContatoNoConteudo já diz só onde está; nas demais, corta para o histórico não virar despejo de pilha
  const m = e instanceof Error ? e.message : String(e);
  return (e instanceof ContatoNoConteudo ? m : m.replace(/\s+/g, " ").trim()).slice(0, 300) || "erro sem mensagem";
}

/** Só lead SEM site precisa dos contatos do cadastro (telefone, e-mail e seguidores viram booleano e faixa nas peças). */
const contatosDoLeadSemSite = async (deps: DepsDoPacote, orgId: string, lead: LeadDoPacote) => ((lead.site_url ?? "").trim() ? null : (await deps.contatosDoLead?.(orgId, lead.id)) ?? null);

function naoEditavel(): never {
  throw new Error("O pacote deixou de ser editável durante a geração (enviado ou apagado).");
}

async function rodarEtapa(deps: DepsDoPacote, entrada: EntradaDaEtapa, etapa: Etapa): Promise<Pacote> {
  const { banco } = deps;
  const { orgId, pacoteId } = entrada;
  const em = () => deps.agora().toISOString();
  for (let n = 1; ; n += 1) {
    if (!(await gravarEtapa(banco, orgId, pacoteId, etapa, { status: "gerando", tentativas: n, em: em() }))) naoEditavel();
    let resultado: ResultadoDaEtapa;
    try {
      resultado = await deps.geradores[etapa](entrada);
      // a última cerca vale para QUALQUER gerador, não só para os padrão
      if (resultado.status === "pronto") exigirSemContato([resultado.demo, resultado.site], etapa);
      else if (resultado.demo) exigirSemContato(resultado.demo, etapa);
      else if (OBRIGATORIAS.includes(etapa)) throw new Error(`a peça é obrigatória e não foi gerada: ${resultado.motivo}`);
    } catch (e) {
      const erro = mensagemDoErro(e);
      const acabou = n >= tentativasDa(etapa);
      const p = await gravarEtapa(banco, orgId, pacoteId, etapa, { status: acabou ? "falhou" : "gerando", tentativas: n, erro, em: em() }, `${etapa} tentativa ${n}: ${erro}`);
      if (!p) naoEditavel();
      if (acabou) return p;
      continue;
    }
    const estado: EstadoDaEtapa = resultado.status === "pronto"
      ? { status: "pronto", tentativas: n, em: em() }
      : { status: "aguardando", tentativas: n, motivo: resultado.motivo, em: em() };
    const { demo, site, relatorioId, propostaId } = resultado.status === "pronto" ? resultado : ({ demo: resultado.demo } as ProdutoDaEtapa);
    const p = await gravarEtapa(banco, orgId, pacoteId, etapa, estado, null, { demo, site, relatorioId, propostaId });
    if (!p) naoEditavel();
    return p;
  }
}

export const ERRO_SEM_OBRIGATORIA = "pacote: relatório e proposta são obrigatórios e um deles não foi gerado";

/** O status que as peças determinam. `erro` vem preenchido só no caso que nenhuma etapa registrou. */
export function statusPelasEtapas(etapas: EtapasDoPacote): { status: Exclude<StatusDoPacote, "enviado">; erro: string | null } {
  const estados = ETAPAS.map((e) => etapas[e]?.status ?? "pendente");
  if (estados.includes("falhou")) return { status: "falhou", erro: null };
  if (estados.some((s) => s === "pendente" || s === "gerando")) return { status: "gerando", erro: null };
  if (OBRIGATORIAS.some((e) => etapas[e]?.status !== "pronto" && etapas[e]?.status !== "apos_resposta")) return { status: "falhou", erro: ERRO_SEM_OBRIGATORIA };
  return { status: "pronto", erro: null };
}

/**
 * O que a proposta do pacote linka: as páginas públicas (site e demo, que a Prancheta escreve antes de o pacote ficar
 * pronto) e o relatório. `null` = pacote sem proposta.
 */
export function pecasDoPacote(pacote: Pick<Pacote, "org_id" | "proposta_id" | "relatorio_id" | "token" | "etapas">): PecasDoPacote | null {
  if (!pacote.proposta_id) return null;
  // caminho relativo: a proposta é servida no mesmo dash, e o formato (`ehPecasDaProposta`) só aceita caminho nosso
  const base = `/p/${pacote.token}`;
  return { orgId: pacote.org_id, propostaId: pacote.proposta_id, relatorioId: pacote.relatorio_id, links: { site: `${base}/site`, demo: `${base}/demo` } };
}

/**
 * Junta o `material` do lead: cadastro e bio (do lead), texto lido do site PRÓPRIO, os achados MEDIDOS (as necessidades
 * do pacote, com evidência e fonte) e os concorrentes. Leitura que falha não derruba: o material sai sem ela.
 */
export async function juntarMaterial(deps: Pick<DepsDoPacote, "lerSiteDoLead" | "concorrentes">, lead: LeadDoPacote, necessidades: Necessidade[]): Promise<Material> {
  const proprio = lead.site_url && lead.site_tipo === "proprio" && deps.lerSiteDoLead;
  const [siteDoLead, concorrentes] = await Promise.all([
    proprio ? deps.lerSiteDoLead!(urlComEsquema(lead.site_url!)).catch(() => null) : Promise.resolve(null),
    deps.concorrentes ? deps.concorrentes(lead).catch(() => []) : Promise.resolve([]),
  ]);
  return montarMaterial({ lead, siteDoLead, necessidades, concorrentes });
}

/**
 * Relê o pacote antes de decidir o status: o retrato da última gravação desta execução pode estar velho. Com relatório e
 * proposta prontos, grava o material e fecha `pronto` só com o relatório (site depois da resposta, 20270144). O
 * pacote fecha SEM texto: toda mensagem é escrita pela Helena no ciclo do piloto (decisão do dono, 25/11: "NADA produzido
 * por codigo/regras"), e o quadro mostra a revisão dela.
 */
async function fechar(deps: DepsDoPacote, orgId: string, pacoteId: PacoteId, lead: LeadDoPacote, necessidades: Necessidade[]): Promise<Pacote> {
  const pacote = (await lerPacote(deps.banco, orgId, pacoteId)) ?? naoEditavel();
  const { status, erro } = statusPelasEtapas(pacote.etapas);
  const pecas = pecasDoPacote(pacote);
  // os links na proposta são complemento: falhar aqui registra e segue, não derruba um pacote cujas peças estão prontas
  if (pecas && deps.anexarPecas && status === "pronto") {
    await deps.anexarPecas(pecas).catch((e) => console.error(`[pacotes] links das peças na proposta do pacote ${pacote.id}:`, mensagemDoErro(e)));
  }
  if (status !== "pronto") return (await fecharPacote(deps.banco, orgId, pacote.id, status, null, erro)) ?? naoEditavel();
  // o material do lead (com site) fica gravado para quando a Prancheta entrar; o lead sem site já tem as peças na coluna demo
  if (!ehPecasSemSite(pacote.demo) && !(await gravarMaterial(deps.banco, orgId, pacote.id, await juntarMaterial(deps, lead, necessidades)))) naoEditavel();
  // site depois da resposta (dono, 25/11): o pacote fecha `pronto` só com o relatório; site, demo e proposta esperam o lead
  // responder, e aí o banco enfileira a Prancheta (migração 20270144)
  if (!(await fecharAposResposta(deps.banco, orgId, pacote.id))) naoEditavel();
  return (await lerPacote(deps.banco, orgId, pacote.id)) ?? naoEditavel();
}

function inacabada(estado: EstadoDaEtapa | undefined): boolean {
  return !estado || estado.status === "pendente" || estado.status === "gerando";
}

/**
 * Roda as peças e fecha. Falha FORA do gerador (banco, rede) não tem tentativa nem linha em `erros` pelo caminho normal:
 * aqui ela vira `falhou` com "orquestrador: <mensagem>", para o quadro não mostrar "gerando" para sempre, e sobe para
 * quem chamou. As peças que ficaram para trás rodam no próximo refazer.
 */
async function rodarEFechar(deps: DepsDoPacote, entrada: EntradaDaEtapa, etapas: readonly Etapa[]): Promise<Pacote> {
  try {
    for (const etapa of etapas) await rodarEtapa(deps, entrada, etapa);
    return await fechar(deps, entrada.orgId, entrada.pacoteId, entrada.lead, entrada.necessidades);
  } catch (e) {
    try {
      await fecharPacote(deps.banco, entrada.orgId, entrada.pacoteId, "falhou", null, `orquestrador: ${mensagemDoErro(e)}`);
    } catch {
      // melhor esforço: se o banco está fora, o erro que importa é o original, que sobe abaixo; o pacote fica em
      // `gerando` e é retomado depois de 10 minutos (`hub_pacote_abrir`) ou refeito pelo quadro
    }
    throw e;
  }
}

/**
 * Gera o pacote do lead e devolve o id. `null` = não é caso de pacote (lead inexistente, de outra organização, não
 * qualificado ou fora do fluxo do piloto: sem canal para abordar).
 *
 * Idempotente: se o lead já tem pacote (em qualquer status, inclusive enviado), devolve o id dele e NÃO gera de novo.
 * Duas chamadas ao mesmo tempo: o banco abre um só, e só quem abriu roda as etapas. A exceção é o pacote parado em
 * `gerando` há mais de 10 minutos (a execução morreu): a chamada seguinte o assume e roda as peças inacabadas.
 */
export async function gerarPacote(deps: DepsDoPacote, orgId: string, leadId: string): Promise<PacoteId | null> {
  return (await gerarPacoteComMotivo(deps, orgId, leadId)).id;
}

/**
 * Por que o pacote não abriu. `permanente`: o mesmo lead daria o mesmo resultado na próxima rodada (lead fora da
 * organização, não qualificado ou fora do fluxo). Passageiro: o banco não abriu; vale tentar de novo. A medição do site
 * não fecha o pacote: com erro, ele abre sem a análise.
 */
export type NaoAbriu = { permanente: boolean; motivo: string };

/**
 * O mesmo que `gerarPacote`, dizendo por que não abriu (o piloto decide se o lead vai para o dono ou tenta de novo).
 */
export async function gerarPacoteComMotivo(deps: DepsDoPacote, orgId: string, leadId: string): Promise<{ id: PacoteId | null; naoAbriu?: NaoAbriu }> {
  const nao = (permanente: boolean, motivo: string) => ({ id: null, naoAbriu: { permanente, motivo: motivo.slice(0, 280) } });
  const lead = await lerLead(deps.banco, orgId, leadId);
  if (!lead) return nao(true, "lead não encontrado nesta organização");
  if (!deveGerarPacote(lead)) return nao(true, "lead não qualificado");
  // elegibilidade ANTES de medir: lead fora do fluxo não custa uma visita ao site dele
  const elegibilidade = await deps.elegibilidade(orgId, leadId);
  if (!elegibilidade?.elegivel) {
    const faltam = elegibilidade?.faltam.map((f) => ROTULO_DA_FALTA[f]).join(", ");
    return nao(true, elegibilidade ? `fora do fluxo automático: falta ${faltam}` : "lead fora da organização");
  }
  // a medição fica ANTES de abrir o pacote: o relatório reusa a mesma análise. Medição com erro (robots.txt, 403, fora
  // do ar) ou lead sem site: o pacote abre sem a análise, com o que houver (nunca inventa necessidade)
  const { necessidades, analise, medicaoTentada } = await necessidadesDoPacote(deps, orgId, lead);
  const aberto = await abrirPacote(deps.banco, orgId, leadId);
  if (!aberto) return nao(false, "o banco não abriu o pacote");
  if (!aberto.criado && !aberto.retomar) return { id: aberto.id };
  const entrada: EntradaDaEtapa = { orgId, pacoteId: aberto.id, lead, necessidades, analise, medicaoTentada, contatos: await contatosDoLeadSemSite(deps, orgId, lead) };
  const parado = aberto.criado ? null : await lerPacote(deps.banco, orgId, aberto.id);
  await rodarEFechar(deps, entrada, parado ? ETAPAS.filter((e) => inacabada(parado.etapas[e])) : ETAPAS);
  return { id: aberto.id };
}

/**
 * "Refazer por peça": zera as tentativas da peça, roda de novo (até 3 vezes) e recalcula o status do pacote. Roda
 * junto as peças que uma execução interrompida deixou inacabadas: sem isso o pacote nunca sairia de `gerando`.
 * `null` = pacote não encontrado nesta organização. Pacote enviado não se refaz (`PacoteJaEnviado`); pacote gerando
 * agora também não (`PacoteEmGeracao`: outra execução, ou o segundo clique). E só há o que refazer em peça que falhou
 * ou em pacote parado (`PacoteNaoRefazivel` no resto: pacote pronto não é reaberto por pedido direto).
 * Não confere de novo se o lead "deve gerar": quem pede para refazer é uma pessoa olhando o pacote que já existe.
 */
export async function refazerEtapa(deps: DepsDoPacote, orgId: string, pacoteId: PacoteId, etapa: Etapa): Promise<Pacote | null> {
  if (!ehEtapa(etapa)) throw new Error(`refazerEtapa: etapa desconhecida (${String(etapa)})`);
  const atual = await lerPacote(deps.banco, orgId, pacoteId);
  if (!atual) return null;
  const lead = await lerLead(deps.banco, orgId, atual.lead_id);
  if (!lead) return null;
  const reaberto = await reabrirPacote(deps.banco, orgId, pacoteId, etapa);
  if (reaberto === "nao_encontrado") return null;
  if (reaberto === "enviado") throw new PacoteJaEnviado();
  if (reaberto === "em_geracao") throw new PacoteEmGeracao();
  if (reaberto === "nao_refazivel") throw new PacoteNaoRefazivel();
  const { necessidades, analise, medicaoTentada } = await necessidadesDoPacote(deps, orgId, lead, atual.relatorio_id);
  const entrada: EntradaDaEtapa = { orgId, pacoteId, lead, necessidades, analise, medicaoTentada, contatos: await contatosDoLeadSemSite(deps, orgId, lead) };
  return rodarEFechar(deps, entrada, ETAPAS.filter((e) => e === etapa || inacabada(atual.etapas[e])));
}
