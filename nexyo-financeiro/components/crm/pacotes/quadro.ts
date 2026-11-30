import { SEGMENTO_LABEL } from "@/lib/crm/types";
import { TIPOS_DE_NECESSIDADE, type TipoDeNecessidade } from "@/lib/descobrir/fila";
import { ETAPAS, type EstadoDaEtapa, type Etapa, type StatusDoPacote } from "@/lib/pacotes/tipos";
import type { PacoteNoQuadro } from "@/lib/quadro-pacotes/leitura";

/**
 * As regras do quadro `/crm/pacotes`, sem DOM e sem servidor: colunas, filtros da URL, o que cada peça diz, por onde o
 * teclado anda. Os componentes só desenham o que sai daqui, e é aqui que os testes mordem.
 *
 * FALHOU NÃO É COLUNA (spec §5.8): pacote que falhou fica em Gerando, porque é ali que ele está parado, com o erro e o
 * "Gerar de novo" no cartão. O filtro "Falhou" do topo mostra só eles.
 */

export const ROTA = "/crm/pacotes";
export const INTERVALO_DO_POLLING_MS = 2000;
export const GUARDA_DO_ENVIO_MS = 400;
/** Espelha o `interval '10 minutes'` de `hub_pacote_reabrir` (um teste confere): depois disso o banco aceita gerar de novo. */
export const PARADO_APOS_MS = 10 * 60_000;
/** Espelha `MAX_TENTATIVAS` de `lib/pacotes/orquestrador.ts` (um teste confere os dois): importar de lá traria os geradores para o navegador. */
export const TENTATIVAS = 3;

export type ChaveDaColuna = "gerando" | "pronto" | "enviado";
export const COLUNAS: readonly { chave: ChaveDaColuna; titulo: string; vazio: string }[] = [
  { chave: "gerando", titulo: "Gerando", vazio: "Nada sendo gerado agora." },
  { chave: "pronto", titulo: "Pronto para enviar", vazio: "Nada esperando envio." },
  { chave: "enviado", titulo: "Enviado", vazio: "Nenhum pacote enviado ainda." },
];

export function colunaDe(status: StatusDoPacote): ChaveDaColuna {
  // site na Prancheta ou reprovado por ela ainda não está pronto para enviar: fica com o que está em andamento
  return status === "falhou" || status === "aguardando_prancheta" || status === "revisar_humano" ? "gerando" : status;
}

export const PECAS: readonly { etapa: Etapa; rotulo: string }[] = [
  { etapa: "relatorio", rotulo: "Relatório" },
  { etapa: "proposta", rotulo: "Proposta" },
  { etapa: "demo", rotulo: "Demonstração" },
  { etapa: "site", rotulo: "Site proposto" },
];
export const rotuloDaPeca = (etapa: Etapa) => PECAS.find((p) => p.etapa === etapa)!.rotulo;

export const ROTULO_DO_TIPO: Record<TipoDeNecessidade, string> = {
  site_falha: "Site com falha", plataforma: "Plataforma", sistema: "Sistema", agente: "Agente",
};
export const ROTULO_DA_GRAVIDADE = { 1: "Leve", 2: "Média", 3: "Alta" } as const;
const ROTULO_DO_PERFIL: Record<string, string> = { empresa_local: "Empresa local", infoprodutor_medio: "Infoprodutor médio" };

export const rotuloDoNicho = (segmento: string) => SEGMENTO_LABEL[segmento] ?? segmento;
export const rotuloDoPerfil = (perfil: string) => ROTULO_DO_PERFIL[perfil] ?? perfil.replace(/_/g, " ");

/** "Serviços com agenda · Empresa local · Joinville, SC": só o que foi observado; o que falta não aparece. */
export function linhaDoLead(lead: PacoteNoQuadro["lead"]): string {
  return [rotuloDoNicho(lead.segmento), lead.perfil ? rotuloDoPerfil(lead.perfil) : "", [lead.cidade, lead.uf].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
}

// ---------- filtros (na URL) ----------

/** `abordar` = a fila "Pronto para abordar": pacote pronto cuja última revisão do 1º contato aprovou o texto (`ehAbordavel`). */
export type Filtros = { nicho: string | null; perfil: string | null; tipo: TipoDeNecessidade | null; falhou: boolean; abordar?: boolean };
export const SEM_FILTROS: Filtros = { nicho: null, perfil: null, tipo: null, falhou: false };
type Busca = Record<string, string | string[] | undefined>;

const um = (v: string | string[] | undefined) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : null);

/** Valor fora da lista conhecida é ignorado: URL colada com filtro inválido mostra o quadro inteiro, não um vazio calado. */
export function filtrosDaUrl(sp: Busca | undefined): Filtros {
  const tipo = um(sp?.tipo);
  return {
    nicho: um(sp?.nicho), perfil: um(sp?.perfil),
    tipo: TIPOS_DE_NECESSIDADE.includes(tipo as TipoDeNecessidade) ? (tipo as TipoDeNecessidade) : null,
    falhou: sp?.falhou === "1",
    ...(sp?.abordar === "1" ? { abordar: true } : {}),
  };
}

export function hrefDosFiltros(f: Filtros): string {
  const q = new URLSearchParams();
  if (f.nicho) q.set("nicho", f.nicho);
  if (f.perfil) q.set("perfil", f.perfil);
  if (f.tipo) q.set("tipo", f.tipo);
  if (f.falhou) q.set("falhou", "1");
  if (f.abordar) q.set("abordar", "1");
  const s = q.toString();
  return s ? `${ROTA}?${s}` : ROTA;
}

export const temFiltro = (f: Filtros) => !!(f.nicho || f.perfil || f.tipo || f.falhou || f.abordar);

/** Pronto para abordar: o pacote está pronto, não foi enviado e a revisora aprovou o texto que o botão do WhatsApp leva. */
export const ehAbordavel = (p: Pick<PacoteNoQuadro, "status" | "triagemDesfeita" | "abordagem">) =>
  p.status === "pronto" && !p.triagemDesfeita && p.abordagem?.abordavel === true && !!p.abordagem.texto;

/**
 * O texto que abre na caixa e no link do WhatsApp: só o da Helena aprovado pela revisora. Sem ele a caixa fica vazia; o
 * rascunho antigo do pacote (montado por regra até 25/11) não volta (decisão do dono: "NADA produzido por codigo/regras").
 */
export const textoParaAbordar = (p: Pick<PacoteNoQuadro, "status" | "triagemDesfeita" | "abordagem">): string =>
  (ehAbordavel(p) && (p.abordagem?.canalDoTexto ?? "whatsapp") === "whatsapp" && p.abordagem?.texto) || "";

/** O lead tem WhatsApp? Sem a informação (banco antigo), sim: o quadro se comporta como antes. */
export const temWhatsapp = (p: Pick<PacoteNoQuadro, "meiosDeContato">) => !p.meiosDeContato || p.meiosDeContato.includes("whatsapp");

export type TextoDeCanal = { canal: "email" | "instagram" | "linkedin"; rotulo: string; texto: string };
const ROTULO_DO_CANAL = { email: "E-mail", instagram: "Instagram", linkedin: "LinkedIn" } as const;

/**
 * Os textos dos OUTROS meios de contato que o lead tem (regra do dono de 24/11), para copiar. O e-mail leva o assunto na primeira
 * linha; canal cujo texto não coube na régua não aparece (a tela diz quantos ficaram sem texto).
 */
export function textosDosOutrosMeios(p: Pick<PacoteNoQuadro, "meiosDeContato" | "textosPorCanal">): { textos: TextoDeCanal[]; semTexto: string[] } {
  const textos: TextoDeCanal[] = [];
  const semTexto: string[] = [];
  for (const canal of ["email", "instagram", "linkedin"] as const) {
    if (!p.meiosDeContato?.includes(canal)) continue;
    const r = p.textosPorCanal;
    const texto = canal === "email" ? (r?.email ? `Assunto: ${r.email.assunto}\n\n${r.email.corpo}` : null) : r?.[canal] ?? null;
    if (texto) textos.push({ canal, rotulo: ROTULO_DO_CANAL[canal], texto });
    else semTexto.push(ROTULO_DO_CANAL[canal]);
  }
  return { textos, semTexto };
}

/** O trecho "No e-mail e nas redes" do sheet: só para o lead abordável (bloqueado não tem texto a copiar). */
export function textosDoSheet(p: PacoteNoQuadro): { textos: TextoDeCanal[]; semTexto: string[] } {
  return ehAbordavel(p) ? textosDosOutrosMeios(p) : { textos: [], semTexto: [] };
}

export function filtrar(pacotes: PacoteNoQuadro[], f: Filtros): PacoteNoQuadro[] {
  return pacotes.filter((p) =>
    (!f.nicho || p.lead.segmento === f.nicho)
    && (!f.perfil || p.lead.perfil === f.perfil)
    && (!f.tipo || p.necessidades.includes(f.tipo))
    && (!f.falhou || p.status === "falhou")
    && (!f.abordar || ehAbordavel(p)));
}

export type Opcao = { valor: string; rotulo: string };
/** As opções saem do que EXISTE no quadro (sem filtro): não se oferece um nicho que não tem pacote. */
export function opcoesDosFiltros(pacotes: PacoteNoQuadro[]): { nichos: Opcao[]; perfis: Opcao[]; tipos: Opcao[] } {
  const ordenar = (o: Opcao[]) => o.sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR"));
  const nichos = [...new Set(pacotes.map((p) => p.lead.segmento).filter(Boolean))].map((v) => ({ valor: v, rotulo: rotuloDoNicho(v) }));
  const perfis = [...new Set(pacotes.map((p) => p.lead.perfil).filter((v): v is string => !!v))].map((v) => ({ valor: v, rotulo: rotuloDoPerfil(v) }));
  const presentes = new Set(pacotes.flatMap((p) => p.necessidades));
  return { nichos: ordenar(nichos), perfis: ordenar(perfis), tipos: TIPOS_DE_NECESSIDADE.filter((t) => presentes.has(t)).map((t) => ({ valor: t, rotulo: ROTULO_DO_TIPO[t] })) };
}

// ---------- o quadro ----------

export type Quadro = {
  colunas: { chave: ChaveDaColuna; titulo: string; vazio: string; itens: PacoteNoQuadro[] }[];
  /** Ids dos prontos, na ordem em que "Revisar o próximo" os abre (o que espera há mais tempo primeiro). */
  prontos: string[];
  falharam: number;
  total: number;
  filtrado: boolean;
};

export function montarQuadro(todos: PacoteNoQuadro[], f: Filtros): Quadro {
  const visiveis = filtrar(todos, f);
  const colunas = COLUNAS.map((c) => ({ ...c, itens: visiveis.filter((p) => colunaDe(p.status) === c.chave) }));
  // Em Pronto, quem espera há mais tempo sobe: é a fila de quem envia. As outras ficam do mais novo para o mais antigo.
  const pronto = colunas[1];
  pronto.itens = [...pronto.itens].sort((a, b) => a.atualizado_em.localeCompare(b.atualizado_em));
  const enviado = colunas[2];
  enviado.itens = [...enviado.itens].sort((a, b) => (b.enviado_em ?? "").localeCompare(a.enviado_em ?? ""));
  return {
    // Pacote de lead com a triagem desfeita fica à vista em Pronto, marcado, mas fora da fila de revisão: não há envio a marcar.
    colunas, prontos: pronto.itens.filter((p) => !p.triagemDesfeita).map((p) => p.id), filtrado: temFiltro(f), total: todos.length,
    // Sem contar o próprio filtro "Falhou": o número do chip é o que ele mostraria se ligado.
    falharam: filtrar(todos, { ...f, falhou: true }).length,
  };
}

export type Parada = { etapa: Etapa; frase: string };
type ParaParada = Pick<PacoteNoQuadro, "status" | "etapas" | "erros" | "atualizado_em">;
const inacabada = (e: EstadoDaEtapa | undefined) => !e || e.status === "pendente" || e.status === "gerando";

/**
 * O pacote que parou sem ninguém gerando: em `gerando` há mais de 10 minutos (a execução morreu), ou `falhou` sem
 * peça que falhou (o erro foi fora das peças, e sobraram peças inacabadas). Devolve a peça por onde "Gerar de novo"
 * retoma (o servidor roda junto as outras inacabadas) e a frase do cartão. `agora` vem do servidor; sem ele (0)
 * ninguém é dado como parado.
 */
export function paradaDoPacote(p: ParaParada, agora: number): Parada | null {
  const etapa = ETAPAS.find((e) => inacabada(p.etapas[e])) ?? ETAPAS.find((e) => p.etapas[e]?.status !== "aguardando") ?? ETAPAS[0];
  if (p.status === "gerando") {
    const desde = Date.parse(p.atualizado_em);
    return agora > 0 && Number.isFinite(desde) && agora - desde > PARADO_APOS_MS ? { etapa, frase: "Nada avança há mais de 10 minutos." } : null;
  }
  if (p.status !== "falhou" || ETAPAS.some((e) => p.etapas[e]?.status === "falhou") || !ETAPAS.some((e) => inacabada(p.etapas[e]))) return null;
  return { etapa, frase: erroLegivel((p.erros.at(-1) ?? "").replace(/^\s*orquestrador\s*:\s*/i, "")) };
}

/** Consulta de novo só por quem ainda pode avançar sozinho: pacote parado não muda sem alguém pedir. */
export const devePolling = (pacotes: ParaParada[], agora: number) => pacotes.some((p) => p.status === "gerando" && !paradaDoPacote(p, agora));

// ---------- peças ----------

export type TomDaPeca = "fila" | "andando" | "pronto" | "falha" | "espera";
export type LeituraDaPeca = { palavra: string; tom: TomDaPeca; detalhe: string | null };

/** O que a miniatura diz. Sempre palavra + ícone (o tom escolhe o ícone); nunca só cor. */
export function leituraDaPeca(estado: EstadoDaEtapa | undefined): LeituraDaPeca {
  switch (estado?.status) {
    case "gerando": return { palavra: "escrevendo", tom: "andando", detalhe: (estado.tentativas ?? 0) > 1 ? tentativa(estado) : null };
    case "pronto": return { palavra: "pronto", tom: "pronto", detalhe: null };
    case "falhou": return { palavra: "falhou", tom: "falha", detalhe: erroLegivel(estado.erro) };
    case "aguardando": return { palavra: "aguardando", tom: "espera", detalhe: motivoLegivel(estado.motivo) };
    case "retido": return { palavra: "guardado", tom: "espera", detalhe: motivoLegivel(estado.motivo) };
    case "apos_resposta": return { palavra: "depois da resposta", tom: "espera", detalhe: "A Prancheta escreve quando o lead responder." };
    case "refazendo": return { palavra: "refazendo", tom: "andando", detalhe: `Ciclo ${estado.ciclo ?? 2}: ${motivoLegivel(estado.motivo)}` };
    case "pulado": return { palavra: "pulado", tom: "espera", detalhe: estado.classe === "sem_material" ? "Sem material público para uma página completa." : erroLegivel(estado.erro) };
    default: return { palavra: "na fila", tom: "fila", detalhe: null };
  }
}

export function tentativa(estado: Pick<EstadoDaEtapa, "tentativas">): string {
  return `Tentativa ${Math.min(Math.max(estado.tentativas ?? 1, 1), TENTATIVAS)} de ${TENTATIVAS}`;
}

export function motivoLegivel(motivo: string | undefined): string {
  if (!motivo?.trim()) return "ainda não há o que gerar para esta peça.";
  return motivo.trim();
}

/** O erro como o gerador gravou, sem o prefixo de classe e sem virar parágrafo. Vazio também é dito. */
export function erroLegivel(erro: string | undefined): string {
  const limpo = (erro ?? "").replace(/^\s*(?:[A-Za-z]*Error|pacote)\s*:\s*/i, "").replace(/\s+/g, " ").trim();
  if (!limpo) return "A geração parou sem dizer o motivo.";
  const frase = limpo.charAt(0).toUpperCase() + limpo.slice(1);
  return frase.length > 160 ? `${frase.slice(0, 157).trimEnd()}…` : frase;
}

/** "3 de 4 prontos": progresso real, sem porcentagem. */
export function resumoDasPecas(etapas: PacoteNoQuadro["etapas"]): string {
  const prontas = ETAPAS.filter((e) => etapas[e]?.status === "pronto").length;
  return `${prontas} de ${ETAPAS.length} ${prontas === 1 ? "pronto" : "prontos"}`;
}

export type FalhaDaPeca = { etapa: Etapa; rotulo: string; erro: string; tentativa: string };
export function falhasDoPacote(p: Pick<PacoteNoQuadro, "etapas">): FalhaDaPeca[] {
  return ETAPAS.filter((e) => p.etapas[e]?.status === "falhou")
    .map((e) => ({ etapa: e, rotulo: rotuloDaPeca(e), erro: erroLegivel(p.etapas[e].erro), tentativa: tentativa(p.etapas[e]) }));
}

/** As peças que esperam, agrupadas pelo motivo: "Site proposto: o lead não tem conteúdo público suficiente…". O motivo fica escrito no cartão, não em dica de mouse. */
export function esperasDoPacote(p: Pick<PacoteNoQuadro, "etapas">): { rotulos: string; motivo: string }[] {
  const grupos = new Map<string, string[]>();
  for (const e of ETAPAS) {
    if (p.etapas[e]?.status !== "aguardando") continue;
    const motivo = motivoLegivel(p.etapas[e].motivo);
    grupos.set(motivo, [...(grupos.get(motivo) ?? []), rotuloDaPeca(e)]);
  }
  return [...grupos].map(([motivo, r]) => ({ rotulos: r.length > 1 ? `${r.slice(0, -1).join(", ")} e ${r[r.length - 1]}` : r[0], motivo }));
}

/** As peças com página pública do pacote. Relatório e proposta são internas: rascunho no dash até alguém publicar. */
export const ehPecaPublica = (etapa: Etapa) => etapa === "demo" || etapa === "site";
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Para onde a miniatura leva. Demonstração e site abrem a página pública em nova aba, e só quando a página existe
 * (`hub_pacote_publico` só responde por pacote pronto ou enviado). Relatório e proposta abrem a peça INTERNA, na tela
 * do dash onde ela é editada e publicada por gente (`/crm/leads/<lead>/relatorio`, `/crm/propostas/<id>`): o quadro
 * não tem, e não monta, endereço público dessas duas.
 */
export function linkDaPeca(p: Pick<PacoteNoQuadro, "status" | "token" | "etapas" | "lead_id" | "relatorio_id" | "proposta_id">, etapa: Etapa): string | null {
  if (p.etapas[etapa]?.status !== "pronto") return null;
  if (etapa === "relatorio") return p.relatorio_id && ID.test(p.lead_id) ? `/crm/leads/${p.lead_id}/relatorio` : null;
  if (etapa === "proposta") return p.proposta_id && ID.test(p.proposta_id) ? `/crm/propostas/${p.proposta_id}` : null;
  if (p.status !== "pronto" && p.status !== "enviado") return null;
  return `/p/${encodeURIComponent(p.token)}/${etapa}`;
}

// ---------- teclado ----------

export type TeclaDeFoco = "j" | "k" | "ArrowDown" | "ArrowUp" | "ArrowLeft" | "ArrowRight";

/**
 * `j`/seta para baixo e `k`/seta para cima andam pelos cartões na ordem de leitura (coluna a coluna); as setas dos
 * lados pulam de coluna, para a mesma altura ou o último cartão. Sem foco, a primeira tecla foca o primeiro cartão.
 */
export function mover(colunas: string[][], foco: string | null, tecla: TeclaDeFoco): string | null {
  const ordem = colunas.flat();
  if (ordem.length === 0) return null;
  const c = colunas.findIndex((col) => foco !== null && col.includes(foco));
  if (c < 0) return ordem[0];
  const i = colunas[c].indexOf(foco!);
  if (tecla === "ArrowLeft" || tecla === "ArrowRight") {
    const passo = tecla === "ArrowRight" ? 1 : -1;
    for (let d = c + passo; d >= 0 && d < colunas.length; d += passo) {
      if (colunas[d].length) return colunas[d][Math.min(i, colunas[d].length - 1)];
    }
    return foco;
  }
  const n = ordem.indexOf(foco!) + (tecla === "j" || tecla === "ArrowDown" ? 1 : -1);
  return ordem[Math.min(Math.max(n, 0), ordem.length - 1)];
}

/** O pronto seguinte na fila de revisão; depois do último, não há próximo (a sequência termina, não dá a volta). */
export function proximoPronto(prontos: string[], atual: string | null): string | null {
  if (atual === null) return prontos[0] ?? null;
  const i = prontos.indexOf(atual);
  return i < 0 ? prontos[0] ?? null : prontos[i + 1] ?? null;
}

const dataHora = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
/** "27/11, 12:00", no fuso de São Paulo (o mesmo do resto do dash). */
export function quando(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : dataHora.format(d);
}

// ---------- prancha v27: resumo, chips de status, "há quanto tempo" ----------

export type ChipDeStatus = "todos" | StatusDoPacote;
export const CHIPS_DE_STATUS: readonly { id: ChipDeStatus; rotulo: string }[] = [
  { id: "todos", rotulo: "Todos" }, { id: "gerando", rotulo: "Gerando" }, { id: "pronto", rotulo: "Pronto" }, { id: "falhou", rotulo: "Falhou" }, { id: "enviado", rotulo: "Enviado" },
];
const SEMANA_MS = 7 * 86_400_000;

/** Os quatro números do alto: gerando, prontos para revisar, falharam e enviados nos últimos 7 dias. `agora` vem do servidor. */
export function resumoDoQuadro(pacotes: Pick<PacoteNoQuadro, "status" | "enviado_em" | "triagemDesfeita">[], agora: number) {
  return {
    gerando: pacotes.filter((p) => p.status === "gerando").length,
    prontos: pacotes.filter((p) => p.status === "pronto" && !p.triagemDesfeita).length,
    falharam: pacotes.filter((p) => p.status === "falhou").length,
    enviados: pacotes.filter((p) => p.status === "enviado" && !!p.enviado_em && agora - Date.parse(p.enviado_em) <= SEMANA_MS).length,
  };
}

/** "40 min", "3 h", "2 dias": há quanto tempo, sem o "há". */
export function haQuanto(iso: string, agora: number): string {
  const min = Math.max(0, Math.floor((agora - Date.parse(iso)) / 60_000));
  if (!Number.isFinite(min)) return "";
  if (min < 1) return "agora";
  if (min < 60) return `${min} min`;
  if (min < 1440) return `${Math.floor(min / 60)} h`;
  const d = Math.floor(min / 1440);
  return d === 1 ? "1 dia" : `${d} dias`;
}

const diaMes = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", timeZone: "America/Sao_Paulo" });
/** "20 de nov", no fuso de São Paulo. */
export function dataCurta(iso: string | null): string | null {
  if (!iso || Number.isNaN(Date.parse(iso))) return null;
  return diaMes.format(new Date(iso)).replace(/\./g, "");
}

/** A grade na ordem da prancha: prontos (quem espera há mais tempo primeiro), gerando, falhou e enviados (o mais novo primeiro). */
export function ordemDaGrade(quadro: Quadro): PacoteNoQuadro[] {
  const todos = quadro.colunas.flatMap((c) => c.itens);
  const prioridade: Record<StatusDoPacote, number> = { pronto: 0, aguardando_prancheta: 1, gerando: 1, revisar_humano: 2, falhou: 2, enviado: 3 };
  return todos.map((p, i) => ({ p, i })).sort((a, b) => prioridade[a.p.status] - prioridade[b.p.status] || a.i - b.i).map((x) => x.p);
}
