import { faixaDaMensagem, montarPecasSemSite, resumoDasPecasSemSite } from "@/lib/pacotes/pecas-sem-site";
import { helenaDeTeste } from "./helena-de-teste";
import { VARIANTE_DA_ABERTURA, VARIANTE_DO_SEGUIMENTO_CURTO, conferirSeguimento, fichaDaAbertura } from "./abertura";
import { maiorSimilaridade, similaridade } from "./texto";
import { semCabecalho } from "@/lib/atendimento/cabecalho";
import { NaFila, TENTATIVAS_DA_HELENA, VARIANTE_DA_HELENA, VARIANTE_DO_SEGUIMENTO, type ChamarRedatora, type PedidoDaRedatora } from "./redatora";
import { describe, expect, it, vi } from "vitest";
import { revisar, SYSTEM_DO_SEGUIMENTO_CURTO, type PecasDaRevisao, type Veredito } from "./revisao";
import {
  CUSTO_DO_PACOTE, PACOTES_POR_LEVA, TETO_DE_CHAMADAS, TETO_NA_VPS, avaliavel, levaPecaQueNaoSai, md5DoTexto, porQueNaoAvalia, reusoServe, rodarCiclo,
  type DepsDoCiclo, type MarcaDoLead, type PedidoDeAgendaCanal, type ProntoPorCanal, type ProximoCanal, type ResultadoDoPacote, type VereditoAnterior, type EstadoDaOrg, type LeadAvaliavel, type PacotePronto, type Pendentes, type PedidoDeAgenda, type SeguimentoVencido,
} from "./ciclo";
import { revisadoDoEmail, type EstadoDoEmail } from "./canais";

// O ciclo do cron com deps falsas: cada método é uma chamada externa, e o registro `chamadas` é a ordem em que vieram.
const AGORA = new Date("2026-11-20T15:00:00Z"); // sexta, 12h em São Paulo

const SINAIS = {
  necessidades: [
    { tipo: "site_falha", titulo: "Site fora do ar no celular", evidencia: "a página inicial levou 9 segundos para abrir no celular", fonte: "https://exemplo.test", gravidade: 3 },
    { tipo: "plataforma", titulo: "Agendamento só por telefone", evidencia: "não há agenda online no site", fonte: "https://exemplo.test/contato", gravidade: 2 },
  ],
};

const lead = (id: string, o: Partial<LeadAvaliavel> = {}): LeadAvaliavel => ({
  leadId: id, sinais: SINAIS, siteUrl: "https://pedraviva.test", instagram: "pedraviva", whatsappConfirmado: true, temEmail: true, temCelular: true, ...o,
});

const pronto = (id: string, o: Partial<PacotePronto> = {}): PacotePronto => ({
  pacoteId: `pac-${id}`, leadId: id, token: `tok-${id}`, etapas: { demo: { status: "pronto" }, site: { status: "pronto" } },
  relatorioId: `rel-${id}`, nome: `Marmoraria ${id}`, segmento: "marmorarias", cidade: "Campinas", sinais: SINAIS, ...o,
});

const seguimento = (id: string): SeguimentoVencido => ({ leadId: id, pacoteId: `pac-${id}`, relatorioId: `rel-${id}`, nome: `Marmoraria ${id}`, segmento: "marmorarias" });

const RECEITA = { nichos: ["marmorarias"], local: { cidade: "Campinas", uf: "SP" }, fonte: "osm" };

type Mundo = {
  orgs?: string[];
  estado?: Partial<EstadoDaOrg> | ((org: string) => Partial<EstadoDaOrg>);
  saude?: string | null;
  triagem?: LeadAvaliavel[];
  qualificar?: (lead: string) => string;
  pendentes?: Partial<Pendentes>;
  agendar?: (p: PedidoDeAgenda) => { agendado: boolean; motivo?: string };
  recentes?: string[];
  relatorioPublicado?: boolean;
  revisar?: (p: PecasDaRevisao, lead: string) => Veredito;
  /** Veredito já gravado para o mesmo texto nas últimas 24 h. */
  gravarFalha?: string;
  descarteGrava?: boolean;
  /** A conferência do agendamento antes de publicar o relatório (re-revisão 3): padrão = passaria. */
  conferir?: (p: PedidoDeAgenda) => { agendado: boolean; motivo?: string };
  /** A demo que `pecas` devolve (padrão: nula). */
  demo?: unknown;
  /** A Helena (padrão: a falsa, que responde na hora com um texto que passa na régua); `null` = sem Helena. */
  helena?: ChamarRedatora | null;
  /** O par sem site que `semSiteDoPacote` devolve, por pacote (padrão: nenhum). */
  semSite?: Record<string, unknown>;
  /**
   * Os prontos vão pela rota de E-MAIL. É nela que o 1º contato leva peças, links e relatório: no WhatsApp e na DM ele é a
   * abertura curta, sem peça (item 141).
   */
  porEmail?: boolean;
  /** Cenas que fazem a conta exata do orçamento sem a chamada da trava das aberturas (20270424/20270522). */
  semTrava?: boolean;
};

function montar(m: Mundo = {}) {
  const chamadas: string[] = [];
  const agendas: PedidoDeAgenda[] = [];
  const marcas: MarcaDoLead[] = [];
  const revisadas: PecasDaRevisao[] = [];
  const reg = (nome: string) => chamadas.push(nome);
  let tokens = 0;
  const fixos = new Map<string, string>();
  const deps: DepsDoCiclo = {
    urlBase: "https://dash.test/",
    orgs: vi.fn(async () => { reg("orgs"); return m.orgs ?? ["org-1"]; }),
    // a trava devolve o limite de parecidos da saúde (20270522): todo texto do piloto é medido por ele (141, ressalva B)
    ...(m.semTrava ? {} : { segurarAberturasAntigas: vi.fn(async () => ({ limiteDeParecidos: 0.45 })) }),
    abrir: vi.fn(async (org: string) => {
      reg(`abrir:${org}`);
      const extra = typeof m.estado === "function" ? m.estado(org) : m.estado;
      return {
        existe: true, ligado: true, pausado: false, instancia: "inst-1", teto_hoje: 5, candidatos: 0, receitas: [RECEITA],
        capta_por_dia: 1, captas_hoje: 0, captas_total: 0, aquecer: true, ...extra,
      };
    }),
    saude: vi.fn(async (org: string) => { reg(`saude:${org}`); return m.saude ?? null; }),
    pausar: vi.fn(async (org: string) => { reg(`pausar:${org}`); }),
    aquecer: vi.fn(async () => { reg("aquecer"); return { aquecido: true }; }),
    captar: vi.fn(async () => { reg("captar"); return { captou: true }; }),
    paraTriar: vi.fn(async () => { reg("paraTriar"); return m.triagem ?? []; }),
    qualificar: vi.fn(async (_org: string, id: string) => { reg(`qualificar:${id}`); return m.qualificar ? m.qualificar(id) : "ok"; }),
    pendentes: vi.fn(async () => {
      reg("pendentes");
      const base = { semPacote: [], prontos: [], seguimentos: [], ...m.pendentes };
      // como o banco: diz se o relatório do pacote já está no ar (o mesmo que `pecas` vai devolver)
      return { ...base, prontos: m.porEmail ? [] : base.prontos.map((p) => ({ relatorioPublicado: m.relatorioPublicado !== false, ...p })) };
    }),
    ...(m.porEmail ? {
      pendentesDosCanais: vi.fn(async () => {
        reg("canais");
        return {
          vagas: 5, email: { ativo: true as const, dominio: "nexyo.test" },
          prontos: (m.pendentes?.prontos ?? []).map((p) => ({ temEmail: true, instagram: null, siteUrl: null, relatorioPublicado: m.relatorioPublicado !== false, ...p })),
        };
      }),
      agendarCanal: vi.fn(async (p: PedidoDeAgendaCanal, conferir: boolean) => {
        const pedido = { ...p, instancia: "inst-1", tipo: p.tipo ?? "primeiro" } as PedidoDeAgenda;
        if (conferir) { reg(`conferir:${p.leadId}`); return m.conferir ? m.conferir(pedido) : { agendado: false, motivo: "conferido" }; }
        reg(`agendar:${pedido.tipo}:${p.leadId}`);
        agendas.push(pedido);
        return m.agendar ? m.agendar(pedido) : { agendado: true };
      }),
    } : {}),
    gerarPacote: vi.fn(async (_org: string, id: string) => {
      reg(`pacote:${id}`);
      return { id: `pac-${id}`, etapas: { relatorio: { status: "pronto" }, proposta: { status: "pronto" }, demo: { status: "pronto" }, site: { status: "pronto" } } };
    }),
    pecas: vi.fn(async (_org: string, p: PacotePronto) => {
      reg(`pecas:${p.leadId}`);
      const rascunho = m.relatorioPublicado === false;
      // como o servidor: o token fixo do lead (vindo dos pendentes) ou um novo
      const tokenNovo = rascunho ? (p.tokenDoRelatorio ?? `novo-${p.relatorioId}-${++tokens}`) : null;
      return {
        relatorio: p.relatorioId
          ? { id: p.relatorioId, url: rascunho ? null : `https://dash.test/r/token-${p.relatorioId}`, tokenNovo, doc: { achados: [] }, analise: null }
          : null,
        site: { secoes: [] }, demo: m.demo ?? null, proposta: { escopo: [] },
      };
    }),
    revisar: vi.fn(async (p: PecasDaRevisao, ctx?: { leadId: string }) => {
      reg(`revisar:${p.tipo}`);
      revisadas.push(p);
      const lead = ctx?.leadId ?? /tok-(\w+)/.exec(p.mensagem)?.[1] ?? "";
      return m.revisar ? m.revisar(p, lead) : { aprovado: true as const, revisor: "claude-sonnet-5-5", motivos: [] };
    }),
    gravarRevisao: vi.fn(async (v: { aprovado: boolean; leadId: string }) => {
      reg(`veredito:${v.aprovado ? "ok" : "nao"}:${v.leadId}`);
      if (m.gravarFalha === v.leadId) throw new Error("lead apagado no meio");
    }),
    fixarToken: vi.fn(async (_org: string, lead: string, token: string) => {
      reg(`token:${lead}`);
      if (!fixos.has(lead)) fixos.set(lead, token); // o banco guarda o primeiro
      return fixos.get(lead)!;
    }),
    revisaoFora: vi.fn(async (_org: string, lead: string) => { reg(`fora:${lead}`); }),
    avisarDono: vi.fn(async (_org: string, tipo: string) => { reg(`aviso:${tipo}`); }),
    pular: vi.fn(async (_org: string, lead: string, etapa: string, motivo: string) => { reg(`pular:${lead}:${etapa}:${motivo}`); }),
    pacoteParaHumano: vi.fn(async (_org: string, pacote: string, motivo: string) => { reg(`humano:${pacote}:${motivo}`); return true; }),
    publicarRelatorio: vi.fn(async (_org: string, id: string) => { reg(`publicar:${id}`); }),
    marcar: vi.fn(async (_org: string, itens: MarcaDoLead[]) => { reg("marcar"); marcas.push(...itens); }),
    textosRecentes: vi.fn(async () => { reg("recentes"); return [...(m.recentes ?? [])]; }),
    semSiteDoPacote: vi.fn(async (_org: string, id: string) => {
      reg(`semsite:${id}`);
      const pecas = m.semSite?.[id];
      return pecas ? { token: `tok-${id}`, pecas: pecas as never } : null;
    }),
    relatorio: vi.fn(async (_org: string, id: string) => {
      reg(`relatorio:${id}`);
      return { analise: null, url: m.relatorioPublicado === false ? null : `https://dash.test/r/token-${id}` };
    }),
    conferirAgenda: vi.fn(async (p: PedidoDeAgenda) => {
      reg(`conferir:${p.leadId}`);
      return m.conferir ? m.conferir(p) : { agendado: false, motivo: "conferido" };
    }),
    pedirVerificacao: vi.fn(async (_org: string, _inst: string, ids: string[]) => { reg(`verificar:${ids.join(",")}`); return ids.length; }),
    agendar: vi.fn(async (p: PedidoDeAgenda) => { reg(`agendar:${p.tipo}:${p.leadId}`); agendas.push(p); return m.agendar ? m.agendar(p) : { agendado: true }; }),
    descartar: vi.fn(async (p: { tipo: string; leadId: string; motivo: string }) => { reg(`descartar:${p.tipo}:${p.leadId}:${p.motivo}`); return m.descarteGrava ?? true; }),
    registrarCorte: vi.fn(async () => { reg("corte"); }),
    tarefaDaAbertura: vi.fn(async (_org: string, lead: string, motivo: string, _agora: Date, tipo?: string) => { reg(`tarefa:${tipo ?? "primeiro"}:${lead}:${motivo}`); }),
    // cada tentativa da Helena é uma chamada ao banco: registra por chamada, não por lead
    ...(m.helena === null ? {} : {
      helena: vi.fn((_org: string, lead: string, _agora: Date, podeChamar: () => boolean): ChamarRedatora => {
        const h = m.helena ?? helenaDeTeste();
        return async (p) => {
          if (!podeChamar()) throw new NaFila();
          reg(`helena:${lead}`);
          return h(p);
        };
      }),
    }),
  };
  return { deps, chamadas, agendas, marcas, revisadas };
}

describe("rodarCiclo: a ordem do spec §4", () => {
  it("saúde → aquecimento → captação → qualificação → pacote → agendamento, uma rodada inteira", async () => {
    const { deps, chamadas, agendas } = montar({
      triagem: [lead("t1")],
      pendentes: { prontos: [pronto("p1")], seguimentos: [seguimento("s1")] },
    });
    const r = await rodarCiclo(deps, AGORA);
    expect(chamadas).toEqual([
      // os pendentes são lidos antes de triar: a triagem só gasta o que sobra depois do contato e do pacote (24/11)
      "orgs", "abrir:org-1", "saude:org-1", "aquecer", "captar", "paraTriar", "pendentes", "qualificar:t1",
      "recentes", "helena:p1", "revisar:primeiro", "veredito:ok:p1", "agendar:primeiro:p1",
      "relatorio:rel-s1", "helena:s1", "revisar:seguimento", "veredito:ok:s1", "agendar:seguimento:s1", "marcar",
    ]);
    expect(r.cortado).toBe(false);
    expect(r.orgs[0]).toMatchObject({ aquecido: true, captou: true, qualificados: ["t1"], recusas: [], reprovados: [] });
    expect(r.orgs[0].agendados).toEqual([{ leadId: "p1", tipo: "primeiro" }, { leadId: "s1", tipo: "seguimento" }]);

    // primeiro contato: a abertura curta, com o fato do cadastro, sem link, sem peça e sem relatório (item 141)
    const [p1, s1] = agendas;
    expect(p1).toMatchObject({ org: "org-1", instancia: "inst-1", pacoteId: "pac-p1", liberarEm: AGORA, agora: AGORA });
    expect(p1.texto).toContain("marmoraria");
    expect(p1.texto).not.toMatch(/https?:|9 segundos/);
    expect(p1.texto.length).toBeLessThanOrEqual(200);
    expect(p1.variante).toBe(VARIANTE_DA_ABERTURA);
    expect(p1.similaridade).toBe(0);
    // o seguimento é medido contra o primeiro contato que acabou de ser agendado na mesma rodada
    expect(s1.texto).toContain("https://dash.test/r/token-rel-s1");
    expect(s1.similaridade).toBeGreaterThanOrEqual(0);
    expect(s1.variante).toBe(VARIANTE_DO_SEGUIMENTO); // o seguimento também é da Helena
  });

  it("pacote pronto esperando: o contato vai primeiro e o pacote de outro lead espera a próxima rodada (sem corte)", async () => {
    // relatório ainda em rascunho: o contato custa o pior caminho; o pacote (20) não pode tomar o orçamento dele
    const { deps, chamadas, marcas } = montar({ relatorioPublicado: false, triagem: [lead("t1")], pendentes: { semPacote: [lead("q1")], prontos: [pronto("p1")] } });
    const r = await rodarCiclo(deps, AGORA);
    expect(chamadas).not.toContain("pacote:q1");
    expect(chamadas).toContain("helena:p1");
    expect(r.cortado).toBe(false);
    expect(marcas).toContainEqual({ lead: "t1", etapa: "relatorio", situacao: "andando", motivo: "qualificado; relatório na fila" });
    expect(marcas.find((x) => x.lead === "q1")).toMatchObject({ etapa: "relatorio", situacao: "andando", motivo: expect.stringContaining("espera o primeiro contato") });
  });

  it("captação: só com a fila curta (< 2 × teto), cota do dia livre e receita válida; rodízio pelo total de captações", async () => {
    const cheia = montar({ estado: { candidatos: 10, teto_hoje: 5 } });
    await rodarCiclo(cheia.deps, AGORA);
    expect(cheia.chamadas).not.toContain("captar");

    const feita = montar({ estado: { captas_hoje: 1, capta_por_dia: 1 } });
    await rodarCiclo(feita.deps, AGORA);
    expect(feita.chamadas).not.toContain("captar");

    const semTeto = montar({ estado: { teto_hoje: 0, candidatos: 0 } });
    await rodarCiclo(semTeto.deps, AGORA);
    expect(semTeto.chamadas).not.toContain("captar");

    const outra = { nichos: ["clinicas"], fonte: "busca" };
    const rodizio = montar({ estado: { receitas: [RECEITA, { nichos: [] }, outra], captas_total: 4 } });
    await rodarCiclo(rodizio.deps, AGORA);
    // 4 % 3 = 1 (receita inválida, pulada) → 2
    expect(rodizio.deps.captar).toHaveBeenCalledTimes(1);
    expect(rodizio.deps.captar).toHaveBeenCalledWith("org-1", "busca", expect.objectContaining({ nichos: ["clinicas"], fonte: "busca" }), 2, AGORA);
  });

  it("aquecimento só quando o dia de ontem ainda não foi decidido", async () => {
    const { deps, chamadas } = montar({ estado: { aquecer: false } });
    await rodarCiclo(deps, AGORA);
    expect(chamadas).not.toContain("aquecer");
  });
});

describe("rodarCiclo: lotes por rodada", () => {
  it("sem lote fixo (dono, 24/11): 1 captação, e no Worker (teto 40) tria todos e gera o pacote que o orçamento deixa", async () => {
    const { deps, chamadas } = montar({
      estado: { receitas: [RECEITA, RECEITA] },
      triagem: ["t1", "t2", "t3", "t4"].map((id) => lead(id)),
      pendentes: { semPacote: [lead("q1"), lead("q2")] },
    });
    const r = await rodarCiclo(deps, AGORA);
    expect(chamadas.filter((c) => c === "captar")).toHaveLength(1);
    expect(r.orgs[0].qualificados).toEqual(["t1", "t2", "t3", "t4"]);
    // 2 pacotes (2 × 21) não cabem em 40: o teto técnico do Worker continua valendo
    expect(chamadas.filter((c) => c.startsWith("pacote:"))).toEqual(["pacote:q1"]);
    expect(r.chamadas).toBeLessThanOrEqual(TETO_DE_CHAMADAS);
  });

  it("com orçamento (VPS), uma rodada gera vários pacotes, em levas paralelas de PACOTES_POR_LEVA", async () => {
    const ids = ["q1", "q2", "q3", "q4", "q5", "q6"];
    const { deps, chamadas } = montar({ pendentes: { semPacote: ids.map((id) => lead(id)) } });
    let emVoo = 0, pico = 0;
    vi.mocked(deps.gerarPacote).mockImplementation(async (_org, id) => {
      chamadas.push(`pacote:${id}`);
      emVoo += 1; pico = Math.max(pico, emVoo);
      await new Promise((ok) => setTimeout(ok, 5));
      emVoo -= 1;
      return { id: `pac-${id}`, etapas: { relatorio: { status: "pronto" }, proposta: { status: "pronto" } } };
    });
    const r = await rodarCiclo(deps, AGORA, { teto: TETO_NA_VPS });
    expect(r.orgs[0].pacotes).toEqual(ids.map((id) => `pac-${id}`));
    expect(pico).toBe(PACOTES_POR_LEVA);
    expect(r.cortado).toBe(false);
  });

  it("com orçamento (VPS), a triagem passa de 2 por rodada: todos os 30 lidos são qualificados", async () => {
    const ids = Array.from({ length: 30 }, (_, i) => `t${i}`);
    const { deps } = montar({ triagem: ids.map((id) => lead(id)) });
    const r = await rodarCiclo(deps, AGORA, { teto: TETO_NA_VPS });
    expect(r.orgs[0].qualificados).toEqual(ids);
  });

  it("passado o prazo da rodada, nenhum pacote novo começa (e o lead diz por quê)", async () => {
    const { deps, chamadas, marcas } = montar({ triagem: [lead("t1")], pendentes: { semPacote: [lead("q1")] } });
    let t = 0;
    vi.mocked(deps.qualificar).mockImplementation(async () => { t = 10_000; return "ok"; });
    const r = await rodarCiclo(deps, AGORA, { teto: TETO_NA_VPS, prazoMs: 5_000, relogio: () => t });
    expect(chamadas.filter((c) => c.startsWith("pacote:"))).toEqual([]);
    expect(r.orgs[0].pacotes).toEqual([]);
    expect(marcas.some((x) => x.lead === "q1" && /próxima rodada/.test(x.motivo ?? "")) || r.cortado).toBe(true);
  });

  it("no máximo 5 agendamentos por rodada, cada um revisado antes", async () => {
    const { deps, chamadas } = montar({
      triagem: ["t1", "t2", "t3", "t4"].map((id) => lead(id)),
      pendentes: {
        prontos: ["p1", "p2", "p3", "p4"].map((id) => pronto(id, { relatorioId: null })),
        seguimentos: ["s1", "s2", "s3"].map((id) => ({ ...seguimento(id), relatorioId: null })),
      },
    });
    // teto da VPS: a triagem sem lote não tira orçamento dos contatos; o lote de 5 agendamentos (envio ligado) é o que limita
    const r = await rodarCiclo(deps, AGORA, { teto: TETO_NA_VPS });
    expect(chamadas.filter((c) => c.startsWith("veredito:ok:"))).toHaveLength(5);
    expect(r.orgs[0].agendados).toHaveLength(5);
    expect(r.orgs[0].agendados.map((a) => a.leadId)).toEqual(["p1", "p2", "p3", "p4", "s1"]);
    expect(r.chamadas).toBeLessThanOrEqual(TETO_NA_VPS);
  });

  it("triagem: só lead com canal; sem site e sem necessidade 2+ seguem (24/11); nao_encontrado é pulado sem contar no lote", async () => {
    const { deps, chamadas } = montar({
      triagem: [
        lead("sem-celular", { temCelular: false, temEmail: false, instagram: null }),
        lead("sumiu"),
        lead("sem-site", { siteUrl: null, instagram: null }),
        lead("leve", { sinais: { necessidades: [{ ...SINAIS.necessidades[0], gravidade: 1 }] } }),
        lead("t1"),
      ],
      qualificar: (id) => (id === "sumiu" ? "nao_encontrado" : "ok"),
    });
    const r = await rodarCiclo(deps, AGORA);
    // sem lote fixo de qualificação (frente B, 24/11): a triagem usa a sobra da rodada, então os quatro com canal são triados
    expect(chamadas.filter((c) => c.startsWith("qualificar:"))).toEqual(["qualificar:sumiu", "qualificar:sem-site", "qualificar:leve", "qualificar:t1"]);
    expect(r.orgs[0].qualificados).toEqual(["sem-site", "leve", "t1"]);
    expect(r.orgs[0].pulados).toEqual([{ leadId: "sumiu", resultado: "nao_encontrado" }]);
  });

  it("pacote: lead que não passa na elegibilidade não gasta o pacote; erro na geração não derruba o agendamento", async () => {
    const { deps, chamadas } = montar({ pendentes: { semPacote: [lead("x", { whatsappConfirmado: false }), lead("q1")], prontos: [pronto("p1")] } });
    vi.mocked(deps.gerarPacote).mockRejectedValueOnce(new Error("hub fora"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await rodarCiclo(deps, AGORA);
    log.mockRestore();
    expect(chamadas).not.toContain("pacote:x");
    expect(deps.gerarPacote).toHaveBeenCalledTimes(1);
    expect(r.orgs[0].pacotes).toEqual([]);
    expect(r.orgs[0].agendados).toEqual([{ leadId: "p1", tipo: "primeiro" }]);
  });

  // como o banco: `pular` tira o lead de `sem_pacote`; o que segue lá volta em toda rodada
  const comFila = (fila: LeadAvaliavel[], abre: (id: string) => ResultadoDoPacote) => {
    const t = montar();
    vi.mocked(t.deps.pendentes).mockImplementation(async () => ({ semPacote: [...fila], prontos: [], seguimentos: [] }));
    vi.mocked(t.deps.pular).mockImplementation(async (_org, id, etapa, motivo) => {
      t.chamadas.push(`pular:${id}:${etapa}:${motivo}`);
      fila.splice(fila.findIndex((l) => l.leadId === id), 1);
    });
    vi.mocked(t.deps.gerarPacote).mockImplementation(async (_org, id) => { t.chamadas.push(`pacote:${id}`); return abre(id); });
    return t;
  };
  const abreSoOSegundo = (naoAbriu: ResultadoDoPacote["naoAbriu"]) => (id: string): ResultadoDoPacote =>
    id === "barrado" ? { id: null, naoAbriu } : { id: `pac-${id}`, etapas: { relatorio: { status: "pronto" }, proposta: { status: "pronto" } } };
  // robots.txt, 403 e "sem necessidade" não são mais motivo de não abrir (24/11): os permanentes que sobram são estes
  const FORA = "fora do fluxo automático: falta WhatsApp";

  for (const [caso, motivo] of [["lead fora do fluxo", FORA], ["lead fora da organização", "lead fora da organização"]]) {
    it(`pacote que não abre por motivo permanente (${caso}): o lead é pulado com o motivo real, sem dono, e o 2º ganha o pacote`, async () => {
      const fila = [lead("barrado"), lead("segundo")];
      const { deps, chamadas, marcas } = comFila(fila, abreSoOSegundo({ permanente: true, motivo }));
      await rodarCiclo(deps, AGORA);
      expect(chamadas).toContain(`pular:barrado:relatorio:pulado: ${motivo}`);
      expect(marcas.filter((m) => m.lead === "barrado")).toEqual([]); // o banco grava o pulado; sem marca por cima
      const r2 = await rodarCiclo(deps, AGORA);
      expect(chamadas.filter((c) => c === "pacote:barrado")).toHaveLength(1);
      expect(r2.orgs[0].pacotes).toEqual(["pac-segundo"]);
    });
  }

  it("pacote que não abre por erro passageiro (o banco não abriu): marca `falhou` com o motivo e não vai para o dono", async () => {
    const motivo = "o banco não abriu o pacote";
    const { deps, chamadas, marcas } = comFila([lead("barrado"), lead("segundo")], abreSoOSegundo({ permanente: false, motivo }));
    await rodarCiclo(deps, AGORA);
    expect(chamadas.some((c) => c.startsWith("pular:"))).toBe(false);
    // o banco conta as falhas (3 em 24 h e o lead espera 24 h, sem dono: `hub_piloto_marcar`, 20270128)
    expect(marcas).toContainEqual({ lead: "barrado", etapa: "relatorio", situacao: "falhou", motivo });
  });

  it("pacote que não abre e o pular recusa ou falha: fica a marca de parado com o motivo e a rodada segue", async () => {
    const { deps } = montar({ pendentes: { semPacote: [lead("barrado")], prontos: [pronto("p1")] } });
    vi.mocked(deps.gerarPacote).mockResolvedValueOnce({ id: null, naoAbriu: { permanente: true, motivo: FORA } });
    vi.mocked(deps.pular).mockRejectedValueOnce(new Error("hub_piloto_pular: lead_nao_encontrado"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await rodarCiclo(deps, AGORA);
    log.mockRestore();
    const m = r.orgs[0].marcas.find((x) => x.lead === "barrado");
    expect(m).toMatchObject({ etapa: "relatorio", situacao: "parado" });
    expect(m!.motivo).toContain(FORA);
    expect(m!.motivo).toContain("lead_nao_encontrado");
    expect(r.orgs[0].agendados).toEqual([{ leadId: "p1", tipo: "primeiro" }]);
  });

  it("lead fora da regra do piloto na janela de `sem_pacote`: é pulado com o porquê, sem dono, e deixa a janela", async () => {
    const fora = lead("fora", { temCelular: false, temEmail: false, instagram: null });
    const fila = [fora, lead("segundo")];
    const { deps, chamadas } = comFila(fila, abreSoOSegundo(undefined));
    await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain(`pular:fora:analise:pulado: ${porQueNaoAvalia(fora)}`);
    expect(porQueNaoAvalia(fora)).toBe("fora do piloto automático: falta celular público, e-mail ou perfil no Instagram ou no LinkedIn");
    expect(fila.map((l) => l.leadId)).toEqual(["segundo"]);
    expect(chamadas).toContain("pacote:segundo");
  });

  it("conferência do WhatsApp parada na ponte há 48 h (3 puxadas): o pedido recomeça, sem pular o lead (falha de sistema)", async () => {
    const h = (horas: number) => new Date(AGORA.getTime() - horas * 3_600_000).toISOString();
    // só celular (sem e-mail nem Instagram): é o único caso em que a conferência ainda segura o lead (24/11)
    const pedido = { whatsappConfirmado: false, verificacaoPedida: true, temEmail: false, instagram: null };
    const fila = [
      lead("travado", { ...pedido, verificacaoPuxadaEm: h(49), verificacaoPuxadas: 3 }),
      // o piloto ficou pausado 63 h: a ponte não puxou (só puxa com o piloto ligado e solto), então não há prazo
      lead("pausado", { ...pedido, verificacaoPuxadaEm: null, verificacaoPuxadas: 0 }),
      // puxou uma vez e o piloto pausou: a ponte não teve as tentativas dela
      lead("uma", { ...pedido, verificacaoPuxadaEm: h(63), verificacaoPuxadas: 1 }),
      lead("recente", { ...pedido, verificacaoPuxadaEm: h(2), verificacaoPuxadas: 5 }),
    ];
    const { deps, chamadas, marcas } = comFila(fila, abreSoOSegundo(undefined));
    await rodarCiclo(deps, AGORA);
    expect(chamadas.filter((c) => c.startsWith("pular:"))).toEqual([]);
    // só o travado é pedido de novo (o banco reinicia o pedido velho); os outros esperam a ponte sem chamada nova
    expect(chamadas).toContain("verificar:travado");
    for (const id of ["travado", "pausado", "uma", "recente"]) expect(marcas).toContainEqual(expect.objectContaining({ lead: id, situacao: "andando" }));
  });

  it("o lote dos presos na janela não tira a chamada dos textos recentes do passo 6 (sem corte na borda do teto)", async () => {
    const orgs = [...Array.from({ length: 8 }, (_, i) => `vazia-${i}`), "alvo"];
    const { deps, chamadas } = montar({ semTrava: true, orgs, estado: { aquecer: false, receitas: [] } });
    const presos = Array.from({ length: 3 }, (_, i) => lead(`fora${i}`, { temCelular: false }));
    vi.mocked(deps.pendentes).mockImplementation(async (org) => {
      chamadas.push("pendentes");
      return org === "alvo" ? { semPacote: presos, prontos: [pronto("p1")], seguimentos: [] } : { semPacote: [], prontos: [], seguimentos: [] };
    });
    // 1 (orgs) + 8 × 4 + 4 (abrir, saúde, triagem, pendentes) = 37: sobra 1 útil, e ela é dos textos recentes
    const r = await rodarCiclo(deps, AGORA);
    expect(r.cortado).toBe(false);
    expect(chamadas).toContain("recentes");
    expect(chamadas.some((c) => c.startsWith("pular:"))).toBe(false);
  });
});

describe("rodarCiclo: travas", () => {
  it("desligado: só mede a saúde (nada de aquecer, captar, qualificar, gerar ou agendar)", async () => {
    const { deps, chamadas } = montar({ estado: { ligado: false }, saude: "ponte_caiu", triagem: [lead("t1")], pendentes: { prontos: [pronto("p1")] } });
    const r = await rodarCiclo(deps, AGORA);
    expect(chamadas).toEqual(["orgs", "abrir:org-1", "saude:org-1"]);
    expect(r.orgs[0]).toMatchObject({ ligado: false, saude: "ponte_caiu" });
    expect(r.orgs[0].pausou).toBeUndefined();
  });

  it("pausado: só mede a saúde, mesmo saudável", async () => {
    const { deps, chamadas } = montar({ estado: { pausado: true } });
    await rodarCiclo(deps, AGORA);
    expect(chamadas).toEqual(["orgs", "abrir:org-1", "saude:org-1"]);
  });

  it("saúde ruim com o piloto ligado: pausa com o motivo e para a org; a org seguinte roda normal", async () => {
    const { deps, chamadas } = montar({ orgs: ["org-1", "org-2"], estado: (org) => (org === "org-1" ? {} : { aquecer: false, receitas: [] }) });
    vi.mocked(deps.saude).mockImplementation(async (org) => { chamadas.push(`saude:${org}`); return org === "org-1" ? "entrega_falhando" : null; });
    const r = await rodarCiclo(deps, AGORA);
    expect(deps.pausar).toHaveBeenCalledWith("org-1", "entrega_falhando", AGORA);
    expect(chamadas.slice(0, 4)).toEqual(["orgs", "abrir:org-1", "saude:org-1", "pausar:org-1"]);
    expect(chamadas.slice(4)).toEqual(["abrir:org-2", "saude:org-2", "paraTriar", "pendentes"]);
    expect(r.orgs[0].pausou).toBe("entrega_falhando");
  });

  it("org sem config (existe = false) não faz nada além de abrir", async () => {
    const { deps, chamadas } = montar({ estado: { existe: false } });
    await rodarCiclo(deps, AGORA);
    expect(chamadas).toEqual(["orgs", "abrir:org-1"]);
  });

  it("sem achado (sem necessidade nem análise) agenda o texto honesto, sem relatório; texto parecido com os recentes não agenda", async () => {
    // decisão do dono (24/11): o lead sem necessidade segue; o texto só se apresenta e não linka nem publica o relatório
    const semAchado = montar({ relatorioPublicado: false, pendentes: { prontos: [pronto("p1", { sinais: {}, siteUrl: null, instagram: null })] } });
    const r1 = await rodarCiclo(semAchado.deps, AGORA);
    expect(r1.orgs[0].recusas).toEqual([]);
    expect(r1.orgs[0].agendados).toEqual([{ leadId: "p1", tipo: "primeiro" }]);
    const texto = semAchado.agendas[0].texto;
    expect(semAchado.agendas[0].variante).toBe(VARIANTE_DA_ABERTURA);
    expect(texto).not.toMatch(/medimos|medi |reparei|chamou atenção|\/r\//i);
    expect(semAchado.chamadas.filter((c) => c.startsWith("publicar:") || c.startsWith("token:"))).toEqual([]);
    // a revisora recebe a apresentação como tal: sem relatório e com a régua de "sem achado"
    expect(semAchado.revisadas[0]).toMatchObject({ abertura: { segmento: "marmoraria" }, relatorio: null });

    // a Helena que só sabe repetir um texto já enviado: corrige até o teto e, sem saída, nada sai; o lead vai ao dono
    const p = pronto("p2", { relatorioId: null });
    const primeiro = montar({ pendentes: { prontos: [p] } });
    await rodarCiclo(primeiro.deps, AGORA);
    const repetido = primeiro.agendas[0].texto;
    const parecido = montar({ recentes: [repetido], pendentes: { prontos: [p] }, helena: async () => `<mensagem>${repetido}</mensagem>` });
    const r2 = await rodarCiclo(parecido.deps, AGORA);
    expect(parecido.deps.agendar).not.toHaveBeenCalled();
    expect(parecido.deps.revisar).not.toHaveBeenCalled();
    expect(r2.orgs[0].recusas).toEqual([{ leadId: "p2", tipo: "primeiro", motivo: "helena_texto_parecido" }]);
    // abertura parecida tem UMA reescrita (item 141 r4); parecida de novo, para
    expect(parecido.chamadas.filter((c) => c === "helena:p2")).toHaveLength(2);
    expect(parecido.chamadas.some((c) => c.startsWith("pular:"))).toBe(false); // dono, 25/11: sem humano; tenta amanhã
    expect(parecido.chamadas.some((c) => c.startsWith("descartar:"))).toBe(false);
  });

  it("só abordagem (dono, 25/11): lead sem pacote vai só com o cadastro (sem peça, link nem achado) e nenhum pacote é aberto", async () => {
    const m = montar({
      pendentes: {
        soAbordagem: true,
        semPacote: [lead("c1", { whatsappConfirmado: false })], // espera a conferência: não ganha pacote
        prontos: [pronto("s1", { pacoteId: null, token: "", relatorioId: null, etapas: {} })],
      },
    });
    const r = await rodarCiclo(m.deps, AGORA);
    expect(r.orgs[0].agendados).toEqual([{ leadId: "s1", tipo: "primeiro" }]);
    expect(m.chamadas.filter((c) => /^(pacote|pecas|token|publicar):/.test(c))).toEqual([]);
    expect(m.agendas[0]).toMatchObject({ pacoteId: null });
    expect(m.agendas[0].variante).toBe(VARIANTE_DA_ABERTURA);
    expect(m.agendas[0].texto).not.toMatch(/https?:|\/r\//);
    expect(m.revisadas[0]).toMatchObject({ abertura: { segmento: "marmoraria" }, relatorio: null, site: null, demo: null, proposta: null });
    expect(m.chamadas).toContain("verificar:c1");
  });

  it("só abordagem: texto aprovado antes, com link de relatório, não é reusado; a Helena reescreve sem link (revisão Sonnet)", async () => {
    const antigo = "Bom dia! Sou a Helena, da Nexyo. Olhamos o site de vocês: https://dash.test/r/tok-velho\n\nFaz sentido conversar?";
    const v: VereditoAnterior = { md5: md5DoTexto(antigo), aprovado: true, motivos: [], tipo: "primeiro", texto: antigo, variante: "helena.v1" };
    const m = montar({ pendentes: { soAbordagem: true, prontos: [pronto("s2", { pacoteId: null, token: "", relatorioId: null, etapas: {}, vereditos: [v] })] } });
    await rodarCiclo(m.deps, AGORA);
    expect(m.chamadas).toContain("helena:s2");
    expect(m.agendas).toHaveLength(1);
    expect(m.agendas[0].texto).not.toMatch(/https?:|\/r\//);
  });

  it("recusa do banco (ex.: número já contatado) entra nas recusas e o próximo lead segue", async () => {
    const { deps } = montar({
      pendentes: { prontos: [pronto("p1"), pronto("p2")] },
      agendar: (p) => (p.leadId === "p1" ? { agendado: false, motivo: "numero_ja_contatado" } : { agendado: true }),
    });
    const r = await rodarCiclo(deps, AGORA);
    expect(r.orgs[0].recusas).toEqual([{ leadId: "p1", tipo: "primeiro", motivo: "numero_ja_contatado" }]);
    expect(r.orgs[0].agendados).toEqual([{ leadId: "p2", tipo: "primeiro" }]);
  });

  it("relatório em rascunho: a mensagem leva o link com o token novo, e o relatório só é publicado DEPOIS da aprovação", async () => {
    const { deps, agendas, chamadas } = montar({ porEmail: true, relatorioPublicado: false, pendentes: { prontos: [pronto("p1", { etapas: { demo: { status: "pronto" }, site: { status: "aguardando" } } })] } });
    await rodarCiclo(deps, AGORA);
    expect(agendas[0].texto).toContain("/p/tok-p1/demo");
    expect(agendas[0].texto).not.toContain("/p/tok-p1/site"); // lead sem site novo (não elegível): sem link de site
    expect(agendas[0].texto).toContain("https://dash.test/r/novo-rel-p1-1");
    const i = (c: string) => chamadas.indexOf(c);
    expect(i("token:p1")).toBeLessThan(i("revisar:primeiro")); // o token é fixado ANTES de a revisora ler o texto
    expect(i("veredito:ok:p1")).toBeLessThan(i("publicar:rel-p1"));
    expect(i("publicar:rel-p1")).toBeLessThan(i("agendar:primeiro:p1"));
  });

  it("relatório que não publica: não agenda (o link estaria morto) e o lead tenta de novo na próxima rodada, sem dono", async () => {
    const { deps, chamadas, marcas } = montar({ porEmail: true, relatorioPublicado: false, pendentes: { prontos: [pronto("p1")] } });
    vi.mocked(deps.publicarRelatorio).mockRejectedValueOnce(new Error("relatório desatualizado: gere de novo"));
    const r = await rodarCiclo(deps, AGORA);
    expect(deps.agendar).not.toHaveBeenCalled();
    expect(r.orgs[0].recusas).toEqual([{ leadId: "p1", tipo: "primeiro", motivo: "relatorio_nao_publicado" }]);
    expect(chamadas.some((c) => c.startsWith("pular:"))).toBe(false);
    expect(marcas).toContainEqual({ lead: "p1", etapa: "relatorio", situacao: "falhou",
      motivo: "relatório não publicado: relatório desatualizado: gere de novo; tenta de novo na próxima rodada" });
  });

  it("token já fixado para o lead (vem dos pendentes): reaproveita, sem chamada nova, e o texto não muda entre rodadas", async () => {
    const p1 = pronto("p1", { tokenDoRelatorio: "fixo-do-lead-p1" });
    const a = montar({ porEmail: true, relatorioPublicado: false, pendentes: { prontos: [p1] } });
    await rodarCiclo(a.deps, AGORA);
    const b = montar({ porEmail: true, relatorioPublicado: false, pendentes: { prontos: [p1] } });
    await rodarCiclo(b.deps, new Date(AGORA.getTime() + 10 * 60_000));
    expect(a.chamadas).not.toContain("token:p1");
    expect(a.agendas[0].texto).toContain("https://dash.test/r/fixo-do-lead-p1");
    expect(b.agendas[0].texto).toBe(a.agendas[0].texto);
  });

  it("sem instância da ponte: não agenda nada", async () => {
    const { deps, chamadas } = montar({ estado: { instancia: null }, pendentes: { prontos: [pronto("p1")] } });
    await rodarCiclo(deps, AGORA);
    expect(chamadas).not.toContain("recentes");
    expect(deps.agendar).not.toHaveBeenCalled();
  });
});

describe("rodarCiclo: teto de 40 chamadas por invocação", () => {
  it("muitas orgs: para ao chegar no teto, registra ciclo_cortado e não passa de 40", async () => {
    const orgs = Array.from({ length: 30 }, (_, i) => `org-${i}`);
    const { deps, chamadas } = montar({ semTrava: true, orgs, estado: { aquecer: false, receitas: [] } });
    const r = await rodarCiclo(deps, AGORA);
    expect(r.cortado).toBe(true);
    // uma vaga fica para gravar as etapas; aqui nenhuma org tinha etapa a gravar
    expect(r.chamadas).toBe(TETO_DE_CHAMADAS - 1);
    expect(chamadas).toHaveLength(TETO_DE_CHAMADAS - 1);
    expect(chamadas.at(-1)).toBe("corte");
    expect(deps.registrarCorte).toHaveBeenCalledTimes(1);
    expect(vi.mocked(deps.registrarCorte).mock.calls[0][1]).toMatchObject({ teto: TETO_DE_CHAMADAS });
    // cada org ligada e sem trabalho gasta 4 (abrir, saúde, triagem, pendentes): 1 + 4 × 9 = 37; a 10ª é cortada
    expect(chamadas.filter((c) => c.startsWith("abrir:"))).toHaveLength(10);
  });

  it("pacote só roda se o custo dele cabe no que sobra; senão fica para a próxima rodada sem cortar", async () => {
    const orgs = ["org-a", "org-b"];
    const { deps, chamadas } = montar({ semTrava: true,
      orgs, estado: { aquecer: false, receitas: [] },
      pendentes: { semPacote: [lead("q1")] },
    });
    const r = await rodarCiclo(deps, AGORA);
    // org-a: 1 + 4 + 20 + 1 (etapa do pacote) = 26; org-b: +4 = 30, e o pacote de org-b (20) não cabe em 38
    expect(chamadas.filter((c) => c.startsWith("pacote:"))).toHaveLength(1);
    expect(r.cortado).toBe(false);
    // + 1: o pacote adiado de org-b agora deixa marca, e gravar as marcas é uma chamada
    expect(r.chamadas).toBe(1 + 4 + CUSTO_DO_PACOTE + 1 + 4 + 1);
  });

  it("teto exato: com 20 chamadas livres o pacote não começa (custa 20 + 1 de pular o lead); com 21, começa", async () => {
    const rodar = async (comConferencia: boolean) => {
      const { deps, chamadas } = montar({ semTrava: true, orgs: ["o1", "o2", "o3", "alvo"], estado: { aquecer: false, receitas: [] } });
      const semPacote = [...(comConferencia ? [lead("v", { whatsappConfirmado: false })] : []), lead("q")];
      vi.mocked(deps.pendentes).mockImplementation(async (org) => {
        chamadas.push("pendentes");
        return { semPacote: org === "alvo" ? semPacote : [], prontos: [], seguimentos: [] };
      });
      await rodarCiclo(deps, AGORA);
      return chamadas;
    };
    // 1 (orgs) + 3 × 4 (orgs sem trabalho) + 4 (abrir, saúde, triagem, pendentes) + 1 (verificar) = 18: sobram 38 − 18 = 20
    const cheio = await rodar(true);
    expect(cheio.filter((c) => c.startsWith("verificar:"))).toHaveLength(1);
    expect(cheio).not.toContain("pacote:q");
    // sem a conferência, 17: sobram 21
    expect(await rodar(false)).toContain("pacote:q");
  });

  it("uma org só, com tudo para fazer, nunca passa de 40", async () => {
    const { deps } = montar({
      triagem: ["t1", "t2"].map((id) => lead(id)),
      pendentes: { semPacote: [lead("q1")], prontos: ["p1", "p2", "p3", "p4", "p5"].map((id) => pronto(id)), seguimentos: [seguimento("s1")] },
    });
    const r = await rodarCiclo(deps, AGORA);
    expect(r.chamadas).toBeLessThanOrEqual(TETO_DE_CHAMADAS);
  });
});

describe("rodarCiclo: erros", () => {
  it("erro numa org não derruba as seguintes", async () => {
    const { deps, chamadas } = montar({ orgs: ["org-1", "org-2"], estado: { aquecer: false, receitas: [] } });
    vi.mocked(deps.abrir).mockImplementationOnce(async () => { throw new Error("banco fora"); });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await rodarCiclo(deps, AGORA);
    log.mockRestore();
    expect(r.orgs[0].erro).toBe("banco fora");
    expect(chamadas).toContain("abrir:org-2");
  });
});

describe("rodarCiclo: a abertura de WhatsApp (item 141)", () => {
  const comTarefa = (m: Mundo) => {
    const mundo = montar(m);
    const tarefas: string[] = [];
    mundo.deps.tarefaDaAbertura = vi.fn(async (_org: string, lead: string, motivo: string) => { tarefas.push(`${lead}: ${motivo}`); });
    return { ...mundo, tarefas };
  };

  it.each(["creators", "produtoras", "agencias"])("grupo misto (%s): nada sai, a Helena não é chamada e o lead vira tarefa", async (segmento) => {
    const { deps, chamadas, agendas, revisadas, marcas, tarefas } = comTarefa({ pendentes: { prontos: [pronto("p1", { segmento })] } });
    await rodarCiclo(deps, AGORA);
    expect(agendas).toEqual([]);
    expect(revisadas).toEqual([]);
    expect(chamadas.filter((c) => c.startsWith("helena:") || c.startsWith("publicar:"))).toEqual([]);
    expect(tarefas).toEqual([expect.stringContaining("p1: o cadastro não tem um segmento")]);
    expect(marcas).toContainEqual(expect.objectContaining({ lead: "p1", situacao: "parado", motivo: expect.stringContaining("tarefa da equipe") }));
  });

  it("sem fato no cadastro: não chama a Helena nem a revisora, não agenda nada e cria a tarefa", async () => {
    const { deps, chamadas, agendas, revisadas, marcas, tarefas } = comTarefa({ pendentes: { prontos: [pronto("p1", { segmento: "outros" })] } });
    await rodarCiclo(deps, AGORA);
    expect(agendas).toEqual([]);
    expect(revisadas).toEqual([]);
    expect(chamadas.filter((c) => c.startsWith("helena:") || c.startsWith("publicar:"))).toEqual([]);
    expect(tarefas).toEqual([expect.stringContaining("p1: o cadastro não tem um segmento")]);
    expect(marcas).toContainEqual(expect.objectContaining({ lead: "p1", situacao: "parado", motivo: expect.stringContaining("tarefa da equipe") }));
  });

  it("a Helena só inventa: nada sai, a revisora não é paga e vira tarefa", async () => {
    const inventa: ChamarRedatora = async () => "<mensagem>Oi, tudo bem? Sou a Helena, da Nexyo. O site de vocês está fora do ar. Como chegam os clientes hoje?</mensagem>";
    const { deps, agendas, revisadas, tarefas } = comTarefa({ helena: inventa, pendentes: { prontos: [pronto("p1")] } });
    await rodarCiclo(deps, AGORA);
    expect(agendas).toEqual([]);
    expect(revisadas).toEqual([]);
    expect(tarefas).toEqual([expect.stringContaining("a Helena parou")]);
  });

  // 141 r4: o ciclo agendou 0,548 porque media contra 0,6, e a saúde pausa a partir de 0,45. O limite é o que o banco devolve
  it("parecida entre 0,45 e 0,6: o ciclo não agenda, reescreve uma vez e cria a tarefa", async () => {
    const texto = "Oi, tudo bem? Sou a Helena, da Nexyo. Vi que vocês trabalham com marmoraria em Campinas. Como chegam os clientes hoje?";
    const recente = "Oi, tudo bem? Sou a Helena, da Nexyo. Vi que vocês trabalham com marmoraria em Sorocaba. Quem atende os pedidos de orçamento?";
    const similaridade = maiorSimilaridade(texto, [recente]);
    expect(similaridade).toBeGreaterThanOrEqual(0.45);
    expect(similaridade).toBeLessThan(0.6);
    const { deps, chamadas, agendas, revisadas, tarefas } = comTarefa({ recentes: [recente], pendentes: { prontos: [pronto("p1")] }, helena: async () => `<mensagem>${texto}</mensagem>` });
    await rodarCiclo(deps, AGORA);
    expect(agendas).toEqual([]);
    expect(revisadas).toEqual([]);
    expect(chamadas.filter((c) => c === "helena:p1")).toHaveLength(2);
    expect(tarefas).toEqual([expect.stringContaining("texto_parecido")]);
  });

  it("passou no código e a revisora reprovou: não agenda (o revisor-modelo continua mandando)", async () => {
    const { deps, chamadas, agendas, revisadas } = comTarefa({
      pendentes: { prontos: [pronto("p1")] },
      revisar: () => ({ aprovado: false, revisor: "claude-sonnet-5-5", motivos: ["frase sem sentido"] }),
    });
    await rodarCiclo(deps, AGORA);
    expect(revisadas).toHaveLength(1);
    expect(revisadas[0].abertura).toMatchObject({ segmento: "marmoraria" });
    expect(chamadas).toContain("veredito:nao:p1");
    expect(agendas).toEqual([]);
  });
});

describe("rodarCiclo: a linha segurada (20270424)", () => {
  const segurada = (canal: "whatsapp" | "instagram", o: Record<string, unknown> = {}) => ({
    id: `seg-${canal}`, leadId: "s1", canal, para: canal === "instagram" ? "https://www.instagram.com/marmos1/" : "5519999990000", pacoteId: null,
    nome: "Marmoraria s1", segmento: "marmorarias", cidade: "Campinas", ...o,
  });
  const comSegurada = (m: Mundo, s: ReturnType<typeof segurada>, resposta: { agendado: boolean; motivo?: string } = { agendado: true }) => {
    const mundo = montar(m);
    const retomadas: { id: string; texto: string; variante: string }[] = [];
    const encerradas: string[] = [];
    const tarefas: string[] = [];
    mundo.deps.segurarAberturasAntigas = vi.fn(async () => ({ limiteDeParecidos: 0.45 }));
    mundo.deps.aberturasSeguradas = vi.fn(async () => [s]);
    mundo.deps.retomarAbertura = vi.fn(async (p) => { retomadas.push(p); return resposta; });
    mundo.deps.encerrarAberturaSegurada = vi.fn(async (_o: string, id: string) => { encerradas.push(id); });
    mundo.deps.tarefaDaAbertura = vi.fn(async (_o: string, lead: string) => { tarefas.push(lead); });
    return { ...mundo, retomadas, encerradas, tarefas };
  };

  it.each([["whatsapp", VARIANTE_DA_ABERTURA], ["instagram", `${VARIANTE_DA_ABERTURA}.dm`]] as const)("%s: reescreve pela retomada, nunca por um agendamento novo", async (canal, variante) => {
    const x = comSegurada({}, segurada(canal));
    await rodarCiclo(x.deps, AGORA);
    expect(x.retomadas).toEqual([expect.objectContaining({ id: `seg-${canal}`, variante })]);
    expect(x.agendas).toEqual([]);
    expect(x.revisadas).toHaveLength(1);
  });

  it("a trava roda antes de ler qualquer fila, e se ela falha a rodada não agenda nada", async () => {
    const x = comSegurada({ pendentes: { prontos: [pronto("p1")] } }, segurada("whatsapp"));
    x.deps.segurarAberturasAntigas = vi.fn(async () => { throw new Error("sem a migração"); });
    const r = await rodarCiclo(x.deps, AGORA);
    expect(r.orgs[0].erro).toContain("sem a migração");
    expect(x.agendas).toEqual([]);
    expect(x.chamadas).not.toContain("pendentes");
  });

  it("sem fato: encerra para a equipe e cria a tarefa, sem retomar, pular nem descartar", async () => {
    const x = comSegurada({}, segurada("whatsapp", { segmento: "outros" }));
    await rodarCiclo(x.deps, AGORA);
    expect(x.encerradas).toEqual(["seg-whatsapp"]);
    expect(x.tarefas).toEqual(["s1"]);
    expect(x.retomadas).toEqual([]);
    expect(x.chamadas.filter((c) => /^(pular|descartar|helena):/.test(c))).toEqual([]);
  });

  it("o banco recusa a retomada: o lead não é pulado nem descartado e não ganha agendamento em outro caminho", async () => {
    const x = comSegurada({}, segurada("instagram"), { agendado: false, motivo: "nao_contatar" });
    const r = await rodarCiclo(x.deps, AGORA);
    expect(r.orgs[0].recusas).toContainEqual(expect.objectContaining({ leadId: "s1", motivo: "nao_contatar" }));
    expect(x.chamadas.filter((c) => /^(pular|descartar|agendar):/.test(c))).toEqual([]);
    expect(x.agendas).toEqual([]);
  });

  it("revisora reprovou: nada é retomado", async () => {
    const x = comSegurada({ revisar: () => ({ aprovado: false, revisor: "claude-sonnet-5-5", motivos: ["x"] }) }, segurada("whatsapp"));
    await rodarCiclo(x.deps, AGORA);
    expect(x.retomadas).toEqual([]);
  });
});

// 141 r5: o banco avisa que pulou o lead no teto de reprovadas; o ciclo entrega à equipe e para
describe("rodarCiclo: o teto de reprovadas vira tarefa (141 r5)", () => {
  const reprovando = (m: Mundo, pulado: boolean) => {
    const w = montar({ ...m, revisar: () => ({ aprovado: false, revisor: "claude-sonnet-5-5", motivos: ["pergunta genérica"] }) });
    vi.mocked(w.deps.gravarRevisao).mockImplementation(async () => (pulado ? { pulado: true } : {}));
    return w;
  };
  const doTeto = /a revisora reprovou até o limite.*pergunta genérica/;

  const FILAS: ["primeiro" | "seguimento", Partial<Pendentes>][] = [
    ["primeiro", { prontos: [pronto("p1")] }], ["seguimento", { soAbordagem: true, seguimentos: [{ ...seguimento("p1"), cidade: "Campinas" }] }],
  ];
  it.each(FILAS)(
    "%s: cria a tarefa do tipo, com o motivo, sem agendar, descartar nem pular de novo", async (tipo, pendentes) => {
      const { deps, chamadas, agendas } = reprovando({ pendentes }, true);
      await rodarCiclo(deps, AGORA);
      expect(deps.tarefaDaAbertura).toHaveBeenCalledTimes(1);
      expect(deps.tarefaDaAbertura).toHaveBeenCalledWith("org-1", "p1", expect.stringMatching(doTeto), AGORA, tipo);
      expect(agendas).toEqual([]);
      expect(chamadas.filter((c) => /^(pular|descartar):/.test(c))).toEqual([]);
    });

  it("reprovada antes do teto: sem tarefa, a Helena reescreve na rodada seguinte", async () => {
    const { deps } = reprovando({ pendentes: { prontos: [pronto("p1")] } }, false);
    await rodarCiclo(deps, AGORA);
    expect(deps.revisar).toHaveBeenCalledTimes(1);
    expect(deps.tarefaDaAbertura).not.toHaveBeenCalled();
  });

  // o lead já saiu da fila quando o banco responde: não há próxima rodada para recriar a tarefa
  it("a tarefa falhou uma vez: tenta de novo na mesma rodada", async () => {
    const { deps } = reprovando({ pendentes: { prontos: [pronto("p1")] } }, true);
    vi.mocked(deps.tarefaDaAbertura!).mockRejectedValueOnce(new Error("rede"));
    const r = await rodarCiclo(deps, AGORA);
    expect(deps.tarefaDaAbertura).toHaveBeenCalledTimes(2);
    expect(r.orgs[0].erro).toBeUndefined();
  });

  it("a tarefa falhou duas vezes: o erro vai para o log com o lead, e a rodada segue para o próximo", async () => {
    const { deps } = reprovando({ pendentes: { prontos: [pronto("p1"), pronto("p2")] } }, true);
    vi.mocked(deps.tarefaDaAbertura!).mockRejectedValue(new Error("rede"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await rodarCiclo(deps, AGORA);
    expect(log.mock.calls.flat().join(" ")).toMatch(/p1.*tarefa/);
    expect(deps.revisar).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });
});

describe("rodarCiclo: revisão antes do envio (decisão do dono, 23/11)", () => {
  it("a revisora recebe as quatro peças: mensagem, relatório, site novo e proposta", async () => {
    const { deps, revisadas } = montar({ porEmail: true, pendentes: { prontos: [pronto("p1")] } });
    await rodarCiclo(deps, AGORA);
    expect(revisadas).toHaveLength(1);
    expect(revisadas[0]).toMatchObject({
      tipo: "primeiro", urlBase: "https://dash.test", lead: { nome: "Marmoraria p1", segmento: "marmorarias", cidade: "Campinas" },
      relatorio: { achados: [] }, site: { secoes: [] }, proposta: { escopo: [] },
    });
    expect(revisadas[0].mensagem).toContain("/p/tok-p1/site");
  });

  it("reprovado: grava o veredito (a Helena reescreve na próxima rodada), não publica o relatório e não agenda", async () => {
    const { deps, chamadas } = montar({ porEmail: true,
      relatorioPublicado: false,
      pendentes: { prontos: [pronto("p1"), pronto("p2")] },
      revisar: (_p, lead) => (lead === "p1" ? { aprovado: false, revisor: "claude-sonnet-5-5", motivos: ["promete resultado"] } : { aprovado: true, revisor: "claude-sonnet-5-5", motivos: [] }),
    });
    const r = await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain("veredito:nao:p1");
    expect(chamadas).not.toContain("publicar:rel-p1");
    expect(chamadas).not.toContain("agendar:primeiro:p1");
    expect(r.orgs[0].reprovados).toEqual([{ leadId: "p1", tipo: "primeiro", motivos: ["promete resultado"] }]);
    expect(r.orgs[0].agendados).toEqual([{ leadId: "p2", tipo: "primeiro" }]);
    expect(vi.mocked(deps.gravarRevisao).mock.calls[0][0]).toMatchObject({ leadId: "p1", aprovado: false, motivos: ["promete resultado"], tipo: "primeiro" });
  });

  it("sem revisor configurado: nada é agendado nem gravado; o lead fica esperando em revisao/parado", async () => {
    const { deps, marcas } = montar({ pendentes: { prontos: [pronto("p1"), pronto("p2")], seguimentos: [seguimento("s1")] }, revisar: () => ({ indisponivel: "sem_revisor" }) });
    const r = await rodarCiclo(deps, AGORA);
    expect(deps.agendar).not.toHaveBeenCalled();
    expect(deps.gravarRevisao).not.toHaveBeenCalled();
    expect(deps.descartar).not.toHaveBeenCalled();
    expect(deps.revisar).toHaveBeenCalledTimes(1); // parou no primeiro: sem revisor ninguém passa
    expect(marcas).toContainEqual({ lead: "p1", etapa: "revisao", situacao: "parado", motivo: "revisor indisponível: sem_revisor" });
    expect(r.orgs[0].recusas).toContainEqual({ leadId: "p1", tipo: "primeiro", motivo: "revisao_sem_revisor" });
    expect(deps.avisarDono).toHaveBeenCalledWith("org-1", "sem_revisor", AGORA); // rodada 5: o dono sabe (o banco deduplica no dia)
  });

  it("revisor fora do ar num lead: aquele espera, a queda é registrada e a org para nesta rodada", async () => {
    let n = 0;
    const { deps } = montar({
      pendentes: { prontos: [pronto("p1"), pronto("p2")] },
      revisar: () => (n++ === 0 ? { indisponivel: "revisor_fora", causa: "fora" } : { aprovado: true, revisor: "claude-sonnet-5-5", motivos: [] }),
    });
    const r = await rodarCiclo(deps, AGORA);
    expect(r.orgs[0].agendados).toEqual([]);
    expect(deps.revisaoFora).toHaveBeenCalledWith("org-1", "p1", "primeiro", "fora", AGORA);
  });

  it("revisão na fila da assinatura (Mac): aquele lead espera sem ir ao dono, os outros seguem, e o pedido leva org, lead e tipo", async () => {
    const { deps, marcas } = montar({
      pendentes: { prontos: [pronto("p1"), pronto("p2")] },
      revisar: (_p, lead) => (lead === "p1" ? { indisponivel: "aguardando_assinatura" } : { aprovado: true, revisor: "claude-sonnet-5-5", motivos: [] }),
    });
    const r = await rodarCiclo(deps, AGORA);
    expect(r.orgs[0].agendados).toEqual([{ leadId: "p2", tipo: "primeiro" }]);
    expect(r.orgs[0].recusas).toContainEqual({ leadId: "p1", tipo: "primeiro", motivo: "revisao_aguardando_assinatura" });
    expect(marcas).toContainEqual(expect.objectContaining({ lead: "p1", etapa: "revisao", situacao: "andando" }));
    expect(deps.pular).not.toHaveBeenCalled();
    expect(deps.revisaoFora).not.toHaveBeenCalled();
    expect(deps.avisarDono).not.toHaveBeenCalled();
    expect(vi.mocked(deps.gravarRevisao).mock.calls.map((c) => c[0].leadId)).toEqual(["p2"]);
    expect(vi.mocked(deps.revisar).mock.calls[0][1]).toMatchObject({ org: "org-1", leadId: "p1", tipo: "primeiro", agora: AGORA, texto: expect.any(String) });
  });

  it("o seguimento também passa pela revisora antes de agendar", async () => {
    const { deps, chamadas } = montar({ pendentes: { seguimentos: [seguimento("s1")] } });
    await rodarCiclo(deps, AGORA);
    expect(chamadas.indexOf("revisar:seguimento")).toBeLessThan(chamadas.indexOf("agendar:seguimento:s1"));
    expect(chamadas).toContain("veredito:ok:s1");
  });
});

describe("rodarCiclo: a etapa de cada lead", () => {
  it("lead fora do fluxo fica em analise/parado com o que falta; uma chamada só grava tudo no fim", async () => {
    const { deps, chamadas, marcas } = montar({ triagem: [lead("sem-celular", { temCelular: false, temEmail: false, instagram: null }), lead("t1")] });
    await rodarCiclo(deps, AGORA);
    expect(chamadas.filter((c) => c === "marcar")).toHaveLength(1);
    expect(chamadas.at(-1)).toBe("marcar");
    expect(marcas).toContainEqual({ lead: "sem-celular", etapa: "analise", situacao: "parado", motivo: "fora do piloto automático: falta celular público, e-mail ou perfil no Instagram ou no LinkedIn" });
    expect(marcas).toContainEqual({ lead: "t1", etapa: "relatorio", situacao: "andando", motivo: "qualificado; relatório na fila" });
  });

  it("erro na org ainda grava as etapas que já tinha", async () => {
    const { deps, marcas } = montar({ triagem: [lead("sem-celular", { temCelular: false, temEmail: false, instagram: null })] });
    vi.mocked(deps.pendentes).mockRejectedValueOnce(new Error("banco fora"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await rodarCiclo(deps, AGORA);
    log.mockRestore();
    expect(r.orgs[0].erro).toBe("banco fora");
    expect(marcas.map((x) => x.lead)).toEqual(["sem-celular"]);
  });
});

describe("marcaDoPacote", () => {
  it("peça que falhou diz a etapa, na ordem do dono (relatório → site → proposta)", async () => {
    const { marcaDoPacote } = await import("./ciclo");
    expect(marcaDoPacote("l", { id: "p", etapas: { relatorio: { status: "falhou", erro: "hub fora" }, proposta: { status: "falhou" } } }))
      .toEqual({ lead: "l", etapa: "relatorio", situacao: "falhou", motivo: "hub fora" });
    expect(marcaDoPacote("l", { id: "p", etapas: { relatorio: { status: "pronto" }, proposta: { status: "falhou", erro: "x" } } }))
      .toMatchObject({ etapa: "proposta", situacao: "falhou" });
  });
  it("site aguardando (lead não elegível a site novo) segue para a revisão, dizendo por quê", async () => {
    const { marcaDoPacote } = await import("./ciclo");
    const m = marcaDoPacote("l", { id: "p", etapas: { relatorio: { status: "pronto" }, proposta: { status: "pronto" }, demo: { status: "pronto" }, site: { status: "aguardando", motivo: "só o nome" } } });
    expect(m).toMatchObject({ etapa: "revisao", situacao: "andando" });
    expect(m.motivo).toContain("sem site novo: só o nome");
  });
  it("pacote não aberto: permanente = parado com o motivo real; passageiro ou sem motivo = falhou (o banco conta 3 em 24 h)", async () => {
    const { marcaDoPacote } = await import("./ciclo");
    expect(marcaDoPacote("l", { id: null, naoAbriu: { permanente: true, motivo: "robots" } })).toEqual({ lead: "l", etapa: "relatorio", situacao: "parado", motivo: "robots" });
    expect(marcaDoPacote("l", { id: null, naoAbriu: { permanente: false, motivo: "medição do site: 503" } }))
      .toEqual({ lead: "l", etapa: "relatorio", situacao: "falhou", motivo: "medição do site: 503" });
    expect(marcaDoPacote("l", { id: null })).toMatchObject({ etapa: "relatorio", situacao: "falhou" });
  });
});

describe("lead encalhado não volta a gastar (revisão Sonnet, 23/11)", () => {
  it("número já contatado: o lead é pulado com o motivo, sem dono; motivo passageiro espera; cadastro mudado tenta de novo", async () => {
    const { deps, chamadas } = montar({
      pendentes: { prontos: [pronto("p1"), pronto("p2"), pronto("p3")] },
      agendar: (p) => ({ agendado: false, motivo: p.leadId === "p1" ? "numero_ja_contatado" : p.leadId === "p2" ? "teto_do_dia" : "cadastro_mudou" }),
    });
    const r = await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain("pular:p1:mensagem:pulado: agendamento recusado: numero_ja_contatado");
    expect(chamadas.some((c) => c.startsWith("pular:p2") || c.startsWith("pular:p3"))).toBe(false);
    expect(r.orgs[0].marcas).toContainEqual({ lead: "p3", etapa: "mensagem", situacao: "falhou", motivo: "agendamento recusado: cadastro_mudou; tenta de novo na próxima rodada" });
    expect(r.orgs[0].recusas).toEqual(expect.arrayContaining([{ leadId: "p2", tipo: "primeiro", motivo: "teto_do_dia" }]));
  });

  it("a Helena parada não vai ao dono (dono, 25/11): o lead fica parado com o motivo e tenta de novo quando o pedido mudar, sem descarte", async () => {
    const { deps, chamadas, marcas } = montar({ pendentes: { prontos: [pronto("p1")] }, helena: async () => null });
    await rodarCiclo(deps, AGORA);
    expect(chamadas.some((c) => c.startsWith("pular:") || c.startsWith("humano:") || c.startsWith("descartar:"))).toBe(false);
    expect(marcas.filter((x) => x.lead === "p1")).toEqual([
      { lead: "p1", etapa: "mensagem", situacao: "parado", motivo: `abertura não saiu: a Helena parou depois de ${TENTATIVAS_DA_HELENA} tentativas (sem_texto); virou tarefa da equipe` },
    ]);
  });

  it("pacote pronto sem texto aprovado da Helena fica fora da revisão e do envio; esgotado o teto, o pacote segue pronto (dono, 25/11: sem revisar_humano)", async () => {
    const parada = montar({ pendentes: { prontos: [pronto("p1")] }, helena: async () => null });
    await rodarCiclo(parada.deps, AGORA);
    expect(parada.chamadas.some((c) => c.startsWith("humano:") || c.startsWith("pular:"))).toBe(false);
    expect(parada.deps.revisar).not.toHaveBeenCalled();
    expect(parada.deps.agendar).not.toHaveBeenCalled();
    // ainda escrevendo (na fila) ou sem Helena: nem revisão, nem envio, nem revisar_humano
    for (const helena of [async () => { throw new NaFila(); }, null] as const) {
      const w = montar({ pendentes: { prontos: [pronto("p1")] }, helena });
      await rodarCiclo(w.deps, AGORA);
      expect(w.deps.revisar).not.toHaveBeenCalled();
      expect(w.deps.agendar).not.toHaveBeenCalled();
      expect(w.chamadas.some((c) => c.startsWith("humano:"))).toBe(false);
    }
    // o texto aprovado da Helena segue o caminho de sempre, sem revisar_humano
    const ok = montar({ pendentes: { prontos: [pronto("p1")] } });
    await rodarCiclo(ok.deps, AGORA);
    expect(ok.chamadas).toContain("agendar:primeiro:p1");
    expect(ok.chamadas.some((c) => c.startsWith("humano:"))).toBe(false);
  });

  it("na fila da Helena: o lead espera marcado, sem revisora, sem agenda e sem dono", async () => {
    const { deps, chamadas, marcas } = montar({ pendentes: { prontos: [pronto("p1")] }, helena: async () => { throw new NaFila(); } });
    await rodarCiclo(deps, AGORA);
    expect(marcas).toContainEqual({ lead: "p1", etapa: "mensagem", situacao: "andando", motivo: "na fila da Helena (tentativa 1); o texto entra na próxima rodada" });
    expect(deps.revisar).not.toHaveBeenCalled();
    expect(deps.agendar).not.toHaveBeenCalled();
    expect(chamadas.some((c) => c.startsWith("pular:"))).toBe(false);
  });

  it("sem a Helena configurada nenhuma mensagem é escrita: não existe mais frase fixa por código", async () => {
    const { deps, marcas } = montar({ pendentes: { prontos: [pronto("p1")] }, helena: null });
    await rodarCiclo(deps, AGORA);
    expect(marcas).toContainEqual({ lead: "p1", etapa: "mensagem", situacao: "parado", motivo: "sem a Helena configurada: nenhuma mensagem é escrita" });
    expect(deps.revisar).not.toHaveBeenCalled();
    expect(deps.agendar).not.toHaveBeenCalled();
  });

  it("resposta inválida da revisora tenta de novo, sem dono; revisora fora do ar espera a próxima rodada", async () => {
    const { deps, chamadas, marcas } = montar({
      pendentes: { prontos: [pronto("p1"), pronto("p2")] },
      revisar: (_p, lead) => (lead === "p1" ? { indisponivel: "resposta_invalida" } : { indisponivel: "revisor_fora", causa: "fora" }),
    });
    await rodarCiclo(deps, AGORA);
    expect(chamadas.some((c) => c.startsWith("pular:"))).toBe(false);
    expect(marcas).toContainEqual({ lead: "p1", etapa: "revisao", situacao: "falhou", motivo: "revisora sem veredito: resposta_invalida; tenta de novo na próxima rodada" });
    expect(chamadas.some((c) => c.startsWith("pular:p2"))).toBe(false);
    expect(chamadas).toContain("fora:p2"); // a falha da revisora fica registrada por lead (conta no disjuntor)
  });

  it("revisora fora do ar: registra com a causa e para a rodada da org (não martela a API)", async () => {
    const a = montar({ pendentes: { prontos: [pronto("p1"), pronto("p2")] }, revisar: () => ({ indisponivel: "revisor_fora", causa: "fora" }) });
    await rodarCiclo(a.deps, AGORA);
    expect(a.chamadas.filter((c) => c.startsWith("revisar:"))).toHaveLength(1);
    expect(a.chamadas).toContain("fora:p1");
    expect(a.chamadas).not.toContain("pecas:p2");
  });

  it.each(["chave", "credito", "fora"] as const)("re-revisão 3: revisora sem %s nunca manda lead ao dono, nem depois de muitas quedas", async (causa) => {
    const fora: VereditoAnterior = { md5: "", tipo: "primeiro", aprovado: false, motivos: ["revisor_fora"], pago: false, fora: true };
    const { deps, chamadas } = montar({
      pendentes: { prontos: [pronto("p1", { vereditos: [fora, fora, fora, fora, fora] }), pronto("p2")] },
      revisar: () => ({ indisponivel: "revisor_fora", causa }),
    });
    const r = await rodarCiclo(deps, AGORA);
    expect(chamadas.some((c) => c.startsWith("pular:"))).toBe(false);
    expect(deps.revisaoFora).toHaveBeenCalledWith("org-1", "p1", "primeiro", causa, AGORA);
    expect(r.orgs[0].agendados).toEqual([]);
  });

  it("org com a rodada já reivindicada por outra invocação: nada roda nela, as outras seguem", async () => {
    const { deps, chamadas } = montar({
      orgs: ["org-1", "org-2"], estado: (org) => (org === "org-1" ? { ocupado: true } : {}), pendentes: { prontos: [pronto("p1")] },
    });
    const r = await rodarCiclo(deps, AGORA);
    expect(chamadas).not.toContain("saude:org-1");
    expect(chamadas).toContain("saude:org-2");
    expect(r.orgs.find((o) => o.org === "org-1")?.ocupada).toBe(true);
  });

  it("nunca paga a revisora sem ter como gravar: a reserva da revisão inclui gravar o veredito", { timeout: 30_000 }, async () => {
    // pendentes diz relatório no ar, mas as peças voltam em rascunho (corrida): o contato custa mais que o reservado
    const casos: [number, number, number][] = [];
    for (let semRel = 0; semRel <= 4; semRel++) for (let extra = 0; extra <= 2; extra++) for (let pacotes = 0; pacotes <= 1; pacotes++) casos.push([semRel, extra, pacotes]);
    for (const [semRel, extra, pacotes] of casos) {
      const prontos = ["p1", "p2", "p3", "p4", "p5"].map((id, i) => pronto(id, i < semRel ? { relatorioId: null } : { relatorioPublicado: true }));
      const { deps, chamadas } = montar({
        relatorioPublicado: false, triagem: Array.from({ length: extra }, (_, i) => lead(`t${i}`)),
        pendentes: { prontos, semPacote: pacotes ? [lead("q1")] : [] },
      });
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      await rodarCiclo(deps, AGORA);
      log.mockRestore();
      const pagas = chamadas.filter((c) => c.startsWith("revisar:")).length;
      const gravadas = chamadas.filter((c) => c.startsWith("veredito:")).length;
      expect(pagas).toBe(gravadas);
    }
  });

  // o texto é determinístico para o mesmo lead e hora: uma rodada sem veredito revela o texto que o ciclo compõe
  async function textoDe(p: PacotePronto): Promise<string> {
    const { deps, agendas } = montar({ pendentes: { prontos: [p] } });
    await rodarCiclo(deps, AGORA);
    return agendas[0].texto;
  }

  it("o mesmo texto já aprovado nas últimas 24 h não paga a revisora de novo", async () => {
    const md5 = md5DoTexto(await textoDe(pronto("p1")));
    const outro = { md5: md5DoTexto("outro texto"), aprovado: false, motivos: ["velho"] };
    const p1 = pronto("p1", { vereditos: [{ md5, aprovado: true, motivos: [] }, outro] });
    const { deps, chamadas } = montar({ pendentes: { prontos: [p1] } });
    const r = await rodarCiclo(deps, AGORA);
    expect(chamadas).not.toContain("revisar:primeiro");
    expect(chamadas.some((c) => c.startsWith("veredito:"))).toBe(false);
    expect(chamadas).toContain("agendar:primeiro:p1");
    expect(r.orgs[0].agendados).toEqual([{ leadId: "p1", tipo: "primeiro" }]);
  });

  it("o mesmo texto já reprovado não paga a revisora nem agenda; veredito de outro texto não vale", async () => {
    const texto = await textoDe(pronto("p1"));
    const md5 = md5DoTexto(`\n  ${texto}  \n`);
    const p1 = pronto("p1", { vereditos: [{ md5, aprovado: false, motivos: ["genérico"] }] });
    // a Helena devolve o MESMO texto mesmo com as notas da revisora no pedido
    const { deps, chamadas } = montar({ pendentes: { prontos: [p1] }, helena: async () => `<mensagem>${texto}</mensagem>` });
    const r = await rodarCiclo(deps, AGORA);
    expect(chamadas).not.toContain("revisar:primeiro");
    expect(chamadas).not.toContain("agendar:primeiro:p1");
    expect(r.orgs[0].reprovados).toEqual([{ leadId: "p1", tipo: "primeiro", motivos: ["genérico"] }]);
  });

  it("erro ao gravar o veredito: o lead fica `falhou` e tenta de novo, sem dono; os outros seguem e a org não cai", async () => {
    const { deps, chamadas } = montar({ pendentes: { prontos: [pronto("p1"), pronto("p2")] }, gravarFalha: "p1" });
    const r = await rodarCiclo(deps, AGORA);
    expect(r.orgs[0].erro).toBeUndefined();
    expect(chamadas).toContain("agendar:primeiro:p2");
    expect(chamadas).not.toContain("agendar:primeiro:p1");
    expect(chamadas.some((c) => c.startsWith("pular:"))).toBe(false);
    expect(r.orgs[0].marcas).toContainEqual({ lead: "p1", etapa: "revisao", situacao: "falhou", motivo: "veredito não gravado: lead apagado no meio; tenta de novo na próxima rodada" });
  });

  // Uma falha persistente qualquer que o ciclo não reconhece (aqui: o texto muda a cada rodada e a agenda recusa por um
  // motivo passageiro). O banco é simulado: o que `gravarRevisao` grava volta nos pendentes; o lead na fila do dono some.
  function mundoPersistente(o: { gravaFalha?: boolean } = {}) {
    const vereditos: VereditoAnterior[] = [];
    const naFila = new Set<string>();
    let n = 0;
    const w = montar({ relatorioPublicado: true, agendar: () => ({ agendado: false, motivo: "pausado" }) });
    vi.mocked(w.deps.pendentes).mockImplementation(async () => ({
      semPacote: [], seguimentos: [], prontos: naFila.has("p1") ? [] : [pronto("p1", { vereditos: [...vereditos] })],
    }));
    vi.mocked(w.deps.gravarRevisao).mockImplementation(async (v) => {
      if (o.gravaFalha) throw new Error("banco recusou");
      vereditos.unshift({ md5: `texto-que-mudou-${++n}`, tipo: v.tipo, aprovado: v.aprovado, motivos: v.motivos, pago: true });
    });
    vi.mocked(w.deps.pular).mockImplementation(async (_o, lead) => { naFila.add(lead); });
    return w;
  }

  it("disjuntor: falha persistente = no máximo 2 revisões pagas por lead em 24 h, em 6 rodadas; depois o lead espera, sem ir ao dono (dono, 25/11)", async () => {
    const w = mundoPersistente();
    const marcas: MarcaDoLead[] = [];
    vi.mocked(w.deps.marcar).mockImplementation(async (_o, itens) => { marcas.push(...itens); });
    for (let i = 0; i < 6; i++) await rodarCiclo(w.deps, new Date(AGORA.getTime() + i * 10 * 60_000));
    expect(w.deps.revisar).toHaveBeenCalledTimes(2);
    expect(w.deps.pular).not.toHaveBeenCalled();
    expect(marcas).toContainEqual({ lead: "p1", etapa: "revisao", situacao: "parado", motivo: "2 revisões pagas em 24 h; volta quando a janela abrir" });
  });

  it("revisora reprovou: na rodada seguinte a Helena recebe as notas dela no pedido e escreve de novo (dono, 25/11)", async () => {
    const pedidos: string[] = [];
    const p1 = pronto("p1", { vereditos: [{ md5: md5DoTexto("texto velho"), aprovado: false, motivos: ["cita prazo de entrega", "duas perguntas"] }] });
    const { deps, chamadas } = montar({ pendentes: { prontos: [p1] }, helena: async (p) => { pedidos.push(p.user); return helenaDeTeste()(p); } });
    await rodarCiclo(deps, AGORA);
    expect(pedidos[0]).toMatch(/<revisora>[\s\S]*- cita prazo de entrega\n- duas perguntas\n<\/revisora>/);
    expect(chamadas).toContain("revisar:primeiro");
    expect(chamadas.some((c) => c.startsWith("pular:"))).toBe(false);
    // última revisão aprovada (ou nenhuma): sem bloco da revisora
    const limpos: string[] = [];
    const ok = montar({ pendentes: { prontos: [pronto("p2")] }, helena: async (p) => { limpos.push(p.user); return helenaDeTeste()(p); } });
    await rodarCiclo(ok.deps, AGORA);
    expect(limpos[0]).not.toContain("<revisora>");
  });

  it("disjuntor: gravar o veredito falhando sempre para em 3 chamadas pagas por 24 h (o banco segura o 3º erro), sem dono", async () => {
    const w = mundoPersistente({ gravaFalha: true });
    // como `hub_piloto_marcar` + `hub_piloto_em_espera` (20270128): o 3º `falhou` em 24 h tira o lead dos pendentes
    let falhas = 0;
    vi.mocked(w.deps.marcar).mockImplementation(async (_o, itens) => {
      for (const m of itens) if (m.lead === "p1" && m.situacao === "falhou" && ++falhas >= 3) await w.deps.pular("org-1", "p1", "revisao", "em espera", AGORA);
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (let i = 0; i < 6; i++) await rodarCiclo(w.deps, new Date(AGORA.getTime() + i * 10 * 60_000));
    log.mockRestore();
    expect(w.deps.revisar).toHaveBeenCalledTimes(3);
  });

  it("disjuntor: veredito da régua determinística (não pago) não conta", async () => {
    const regras = (k: number): VereditoAnterior => ({ md5: `r${k}`, tipo: "primeiro", aprovado: false, motivos: ["preço"], pago: false });
    const { deps } = montar({ pendentes: { prontos: [pronto("p1", { vereditos: [regras(1), regras(2), regras(3)] })] } });
    await rodarCiclo(deps, AGORA);
    expect(deps.revisar).toHaveBeenCalledTimes(1);
  });
});

describe("agenda dentro das vagas do dia", () => {
  it("não agenda mais do que as vagas de hoje", async () => {
    const { deps, chamadas } = montar({ pendentes: { prontos: [pronto("p1"), pronto("p2"), pronto("p3")], vagas: 1 } });
    const r = await rodarCiclo(deps, AGORA);
    expect(r.orgs[0].agendados).toEqual([{ leadId: "p1", tipo: "primeiro" }]);
    expect(chamadas).not.toContain("pecas:p2");
  });

  it("sem vaga, nem as peças são lidas", async () => {
    const { deps, chamadas } = montar({ pendentes: { prontos: [pronto("p1")], seguimentos: [seguimento("s1")], vagas: 0 } });
    await rodarCiclo(deps, AGORA);
    expect(chamadas.some((c) => c.startsWith("pecas:") || c.startsWith("relatorio:") || c === "recentes")).toBe(false);
  });
});

describe("re-revisão 3: teto diário da revisora por org", () => {
  it("com as revisões do dia esgotadas, não paga a revisora: o lead espera e a org para na rodada", async () => {
    const { deps, chamadas, marcas } = montar({ estado: { revisoes_restantes: 0 }, pendentes: { prontos: [pronto("p1"), pronto("p2")] } });
    const r = await rodarCiclo(deps, AGORA);
    expect(deps.revisar).not.toHaveBeenCalled();
    expect(chamadas.some((c) => c.startsWith("pular:"))).toBe(false);
    expect(r.orgs[0].recusas).toContainEqual({ leadId: "p1", tipo: "primeiro", motivo: "teto_da_revisora" });
    expect(marcas).toContainEqual(expect.objectContaining({ lead: "p1", situacao: "parado", motivo: expect.stringMatching(/teto diário da revisora/) }));
    expect(chamadas).not.toContain("pecas:p2");
  });
  it("com 1 revisão restante, paga só uma na rodada", async () => {
    const { deps } = montar({ estado: { revisoes_restantes: 1 }, pendentes: { prontos: [pronto("p1"), pronto("p2")] } });
    const r = await rodarCiclo(deps, AGORA);
    expect(deps.revisar).toHaveBeenCalledTimes(1);
    expect(r.orgs[0].agendados).toEqual([{ leadId: "p1", tipo: "primeiro" }]);
  });
});

describe("re-revisão 3: sem APP_URL não há link", () => {
  it("urlBase vazia: a org falha alto antes de pacote e agendamento (link morto nunca sai)", async () => {
    const { deps, chamadas } = montar({ triagem: [lead("t1")], pendentes: { semPacote: [lead("n1")], prontos: [pronto("p1")] } });
    deps.urlBase = "";
    const r = await rodarCiclo(deps, AGORA);
    expect(r.orgs[0].erro).toMatch(/base dos links/);
    expect(chamadas.some((c) => c.startsWith("pacote:") || c.startsWith("agendar:") || c.startsWith("pecas:") || c === "pendentes")).toBe(false);
  });
  it.each(["", "não é url", "ftp://hub.test", "https://nexyo-crm.conta.workers.dev"])(
    "rodada 5: base inválida (%s) para a org e avisa o dono", async (base) => {
      const { deps, chamadas } = montar({ triagem: [lead("t1")], pendentes: { semPacote: [lead("n1")], prontos: [pronto("p1")] } });
      deps.urlBase = base;
      const r = await rodarCiclo(deps, AGORA);
      expect(r.orgs[0].erro).toMatch(/base dos links/);
      expect(deps.avisarDono).toHaveBeenCalledWith("org-1", "base_dos_links", AGORA);
      expect(chamadas.some((c) => c.startsWith("pacote:") || c.startsWith("agendar:") || c === "pendentes")).toBe(false);
    });
});

describe("re-revisão 3: o texto aprovado é reusado sem pagar a revisora de novo", () => {
  const APROVADO = "*Helena | Nexyo:* Oi, tudo bem? Sou a Helena, da Nexyo. Vi que vocês trabalham com marmoraria em Campinas. Como chegam os clientes hoje?";
  const APROVADO_DE_EMAIL = revisadoDoEmail("Uma pergunta", "Bom dia, Marmoraria p1! Vi o site de vocês e medi duas coisas. https://dash.test/r/token-rel-p1");
  const aprovado = (texto: string, tipo: "primeiro" | "seguimento" = "primeiro"): VereditoAnterior =>
    ({ md5: md5DoTexto(texto), aprovado: true, motivos: [], tipo, pago: true, texto, variante: tipo === "seguimento" ? "helena.seg.v1" : texto.startsWith("Assunto: ") ? "helena.v1" : VARIANTE_DA_ABERTURA });

  it("aprovado do código antigo (dentro das 24 h) não se reusa: a Helena escreve e a revisora julga o texto dela (revisão Sonnet)", async () => {
    const antigo = { ...aprovado(APROVADO), variante: "s2" };
    const { deps, chamadas, agendas } = montar({ pendentes: { prontos: [pronto("p1", { vereditos: [antigo] })] } });
    await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain("helena:p1");
    expect(chamadas).toContain("revisar:primeiro");
    expect(agendas).toHaveLength(1);
    expect(agendas[0].texto).not.toBe(APROVADO.replace("Bom dia", "Boa tarde"));
    expect(agendas[0].variante).toBe(VARIANTE_DA_ABERTURA);
  });

  it("a saudação não muda o md5", () => {
    expect(md5DoTexto("Bom dia, Ana! Oi, bom dia.")).toBe(md5DoTexto("  Boa noite, Ana! Oi, boa noite.\n"));
    expect(md5DoTexto("Bom dia, Ana!")).not.toBe(md5DoTexto("Bom dia, Bia!"));
  });

  it("pronto com abertura aprovada: sem peças nem revisão; agenda o MESMO texto", async () => {
    const { deps, chamadas, agendas } = montar({ pendentes: { prontos: [pronto("p1", { vereditos: [aprovado(APROVADO)] })] } });
    await rodarCiclo(deps, AGORA); // 12h em SP: boa tarde
    expect(chamadas.some((c) => c.startsWith("pecas:") || c.startsWith("revisar:") || c.startsWith("veredito:"))).toBe(false);
    expect(agendas).toHaveLength(1);
    expect(agendas[0].texto).toBe(APROVADO);
    expect(agendas[0].variante).toBe(VARIANTE_DA_ABERTURA);
    expect(md5DoTexto(agendas[0].texto)).toBe(md5DoTexto(APROVADO));
  });

  it("relatório ainda em rascunho: publica com o token fixo antes de agendar, sem refazer peças", async () => {
    const { deps, chamadas, agendas } = montar({ porEmail: true,
      relatorioPublicado: false,
      pendentes: { prontos: [pronto("p1", { vereditos: [aprovado(APROVADO_DE_EMAIL)], tokenDoRelatorio: "token-rel-p1" })] },
    });
    await rodarCiclo(deps, AGORA);
    expect(chamadas.some((c) => c.startsWith("pecas:") || c.startsWith("revisar:"))).toBe(false);
    expect(chamadas.indexOf("publicar:rel-p1")).toBeGreaterThan(-1);
    expect(chamadas.indexOf("publicar:rel-p1")).toBeLessThan(chamadas.indexOf("agendar:primeiro:p1"));
    expect(agendas).toHaveLength(1);
  });

  it("a abertura aprovada ficou parecida com um texto que saiu depois: não é reusada, a Helena escreve outra", async () => {
    const { deps, chamadas, agendas } = montar({
      recentes: [APROVADO],
      pendentes: { prontos: [pronto("p1", { vereditos: [aprovado(APROVADO)] })] },
    });
    await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain("helena:p1");
    expect(chamadas).toContain("revisar:primeiro");
    expect(agendas).toHaveLength(1);
    expect(agendas[0].texto).not.toBe(APROVADO);
    expect(maiorSimilaridade(agendas[0].texto, [APROVADO])).toBeLessThan(0.45);
    expect(chamadas.some((c) => c.startsWith("descartar:"))).toBe(false);
  });

  it("seguimento com texto aprovado: agenda sem revisão nova", async () => {
    const texto = "Bom dia, Marmoraria s1. É o Mateus, da Nexyo, voltando rapidinho.";
    const s = { ...seguimento("s1"), vereditos: [aprovado(texto, "seguimento")] };
    const { deps, chamadas, agendas } = montar({ pendentes: { seguimentos: [s] } });
    await rodarCiclo(deps, AGORA);
    expect(chamadas.some((c) => c.startsWith("revisar:"))).toBe(false);
    expect(agendas.map((a) => [a.tipo, a.texto])).toEqual([["seguimento", texto.replace("Bom dia", "Boa tarde")]]);
  });

  it("o mais recente do tipo foi reprovado: nada é reusado", async () => {
    const reprovado: VereditoAnterior = { md5: "x".repeat(32), aprovado: false, motivos: ["genérico"], tipo: "primeiro", pago: true };
    const { deps, chamadas } = montar({ pendentes: { prontos: [pronto("p1", { vereditos: [reprovado, aprovado(APROVADO)] })] } });
    await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain("helena:p1");
  });

  it("a revisão nova grava a variante para a próxima rodada", async () => {
    const { deps } = montar({ pendentes: { prontos: [pronto("p1")] } });
    await rodarCiclo(deps, AGORA);
    expect(vi.mocked(deps.gravarRevisao).mock.calls[0][0]).toMatchObject({ variante: expect.any(String) });
  });
});

describe("re-revisão 3: relatório público só para quem vai ser contatado", () => {
  it("antes de publicar, confere a agenda; passou, publica e agenda nessa ordem", async () => {
    const { deps, chamadas, agendas } = montar({ porEmail: true, relatorioPublicado: false, pendentes: { prontos: [pronto("p1")] } });
    await rodarCiclo(deps, AGORA);
    const i = (c: string) => chamadas.indexOf(c);
    expect(i("conferir:p1")).toBeGreaterThan(i("revisar:primeiro"));
    expect(i("publicar:rel-p1")).toBeGreaterThan(i("conferir:p1"));
    expect(i("agendar:primeiro:p1")).toBeGreaterThan(i("publicar:rel-p1"));
    expect(agendas).toHaveLength(1);
  });

  it("a agenda seria recusada porque o número já foi contatado: não publica, o lead é pulado sem dono", async () => {
    const { deps, chamadas } = montar({ porEmail: true,
      relatorioPublicado: false, pendentes: { prontos: [pronto("p1")] }, conferir: () => ({ agendado: false, motivo: "numero_ja_contatado" }),
    });
    await rodarCiclo(deps, AGORA);
    expect(chamadas.some((c) => c.startsWith("publicar:") || c.startsWith("agendar:"))).toBe(false);
    expect(chamadas).toContain("pular:p1:mensagem:pulado: agendamento recusado: numero_ja_contatado");
  });

  it("recusa passageira (teto do dia): não publica, o lead fica parado e volta na próxima rodada", async () => {
    const { deps, chamadas, marcas } = montar({ porEmail: true,
      relatorioPublicado: false, pendentes: { prontos: [pronto("p1")] }, conferir: () => ({ agendado: false, motivo: "teto_do_dia" }),
    });
    await rodarCiclo(deps, AGORA);
    expect(chamadas.some((c) => c.startsWith("publicar:") || c.startsWith("agendar:") || c.startsWith("pular:"))).toBe(false);
    expect(marcas).toContainEqual(expect.objectContaining({ lead: "p1", situacao: "parado", motivo: "agendamento recusado: teto_do_dia" }));
  });

  it("relatório já no ar: não confere à toa (o agendar confere sozinho)", async () => {
    const { deps, chamadas } = montar({ pendentes: { prontos: [pronto("p1")] } });
    await rodarCiclo(deps, AGORA);
    expect(chamadas.some((c) => c.startsWith("conferir:"))).toBe(false);
  });

  it("reuso do aprovado com relatório em rascunho também confere antes de publicar", async () => {
    const t = "Bom dia, Marmoraria p1! Vi o site. https://dash.test/r/token-rel-p1";
    const v: VereditoAnterior = { md5: md5DoTexto(t), aprovado: true, motivos: [], tipo: "primeiro", texto: t, variante: "helena.v1" };
    const { deps, chamadas } = montar({ porEmail: true,
      relatorioPublicado: false, conferir: () => ({ agendado: false, motivo: "nao_contatar" }),
      pendentes: { prontos: [pronto("p1", { vereditos: [v], tokenDoRelatorio: "token-rel-p1" })] },
    });
    await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain("conferir:p1");
    expect(chamadas.some((c) => c.startsWith("publicar:"))).toBe(false);
  });
});

describe("re-revisão 3: a regra do piloto (um canal; site e rede não são exigidos) e o WhatsApp conferido no ciclo", () => {
  it("e-mail é opcional: lead sem e-mail, com celular, site e WhatsApp confirmado, é triado e ganha pacote", async () => {
    const { deps, chamadas } = montar({ triagem: [lead("t1", { temEmail: false })], pendentes: { semPacote: [lead("n1", { temEmail: false })] } });
    await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain("qualificar:t1");
    expect(chamadas).toContain("pacote:n1");
  });

  it("sem site e sem rede segue (dono, 24/11: o lead não precisa ter site); só rede também passa", async () => {
    const { deps, chamadas, marcas } = montar({
      triagem: [lead("nada", { siteUrl: null, instagram: null }), lead("so-rede", { siteUrl: null, instagram: "marmorariasolida" })],
    });
    await rodarCiclo(deps, AGORA);
    expect(marcas.filter((m) => m.lead === "nada" && m.situacao === "parado")).toEqual([]);
    expect(chamadas).toContain("qualificar:nada");
    expect(chamadas).toContain("qualificar:so-rede");
  });

  it("WhatsApp não confirmado COM e-mail: tria e gera pacote enquanto a ponte confere em paralelo (dono, 24/11)", async () => {
    const naoConf = (id: string) => lead(id, { whatsappConfirmado: false });
    const { deps, chamadas, marcas } = montar({ triagem: [naoConf("t1")], pendentes: { semPacote: [naoConf("n1")] } });
    await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain("qualificar:t1");
    expect(chamadas).toContain("pacote:n1");
    expect(chamadas.filter((c) => c.startsWith("verificar:"))).toEqual(["verificar:t1,n1"]);
    expect(marcas).toContainEqual({ lead: "t1", etapa: "relatorio", situacao: "andando", motivo: "qualificado; relatório na fila" });
    expect(marcas.some((m) => m.lead === "t1" && m.motivo === "conferindo o WhatsApp pela ponte")).toBe(false);
  });

  it("conferência do WhatsApp: os 25 celulares sem pedido entram na fila da ponte numa chamada só (o ritmo é da ponte, 24/11)", async () => {
    const naoConf = (id: string) => lead(id, { whatsappConfirmado: false, temEmail: false, instagram: null });
    const ids = Array.from({ length: 25 }, (_, i) => `c${i}`);
    const { deps, chamadas } = montar({ triagem: ids.map(naoConf) });
    await rodarCiclo(deps, AGORA);
    expect(chamadas.filter((c) => c.startsWith("verificar:"))).toEqual([`verificar:${ids.join(",")}`]);
  });

  it("WhatsApp não confirmado e SÓ celular: não tria nem gera pacote; pede a conferência pela ponte numa chamada só", async () => {
    const naoConf = (id: string) => lead(id, { whatsappConfirmado: false, temEmail: false, instagram: null });
    const { deps, chamadas, marcas } = montar({
      triagem: [naoConf("t1"), naoConf("t2")],
      pendentes: { semPacote: [naoConf("n1"), naoConf("n2"), lead("ok")] },
    });
    await rodarCiclo(deps, AGORA);
    expect(chamadas.filter((c) => c.startsWith("qualificar:"))).toEqual([]);
    expect(chamadas.filter((c) => c.startsWith("pacote:"))).toEqual(["pacote:ok"]);
    expect(chamadas.filter((c) => c.startsWith("verificar:"))).toEqual(["verificar:t1,t2,n1,n2"]);
    expect(chamadas.indexOf("verificar:t1,t2,n1,n2")).toBeLessThan(chamadas.indexOf("pacote:ok")); // antes do pacote
    expect(marcas).toContainEqual({ lead: "t1", etapa: "analise", situacao: "andando", motivo: "conferindo o WhatsApp pela ponte" });
  });

  it("conferência já pedida: não pede de novo (sem chamada), o lead segue marcado como conferindo", async () => {
    const { deps, chamadas, marcas } = montar({ triagem: [lead("t1", { whatsappConfirmado: false, verificacaoPedida: true, temEmail: false, instagram: null })] });
    await rodarCiclo(deps, AGORA);
    expect(chamadas.some((c) => c.startsWith("verificar:"))).toBe(false);
    expect(marcas).toContainEqual({ lead: "t1", etapa: "analise", situacao: "andando", motivo: "conferindo o WhatsApp pela ponte" });
  });

  it("sem ponte, não há a quem pedir a conferência", async () => {
    const { deps, chamadas } = montar({ estado: { instancia: null }, triagem: [lead("t1", { whatsappConfirmado: false })] });
    await rodarCiclo(deps, AGORA);
    expect(chamadas.some((c) => c.startsWith("verificar:"))).toBe(false);
  });
});

describe("rodada 5: necessidades derivadas da análise do site (pacote real)", () => {
  it("lead sem necessidade gravada mas com site passa (o pacote mede); sem site e só com Instagram também passa (24/11)", () => {
    expect(porQueNaoAvalia(lead("adv", { sinais: {} }))).toBeNull();
    // decisão do dono, 24/11: não ter site próprio é necessidade de gravidade alta para o ICP (infoprodutor, creator)
    expect(porQueNaoAvalia(lead("adv", { sinais: {}, siteUrl: null }))).toBeNull();
    expect(porQueNaoAvalia(lead("adv", { sinais: {}, siteUrl: "https://linktr.ee/pedraviva" }))).toBeNull();
  });
  it("necessidade não é régua (dono, 24/11): sem necessidade 2+, só gravidade 1 ou sem site nem rede, o lead segue", () => {
    const leve = { necessidades: [{ tipo: "plataforma", titulo: "x", evidencia: "y", fonte: "https://z.test", gravidade: 1 }] };
    expect(porQueNaoAvalia(lead("leve", { sinais: leve }))).toBeNull();
    expect(porQueNaoAvalia(lead("nada", { sinais: {}, siteUrl: null, instagram: null }))).toBeNull();
    expect(avaliavel(lead("leve", { sinais: leve }))).toBe(true);
    expect(avaliavel(lead("nada", { sinais: {}, siteUrl: null, instagram: null }))).toBe(true);
  });

  it("robots.txt ou 403 (pacote sem análise) e lead sem necessidade: entram na janela do pacote, não vão para o dono", async () => {
    const leve = { necessidades: [{ tipo: "plataforma", titulo: "x", evidencia: "y", fonte: "https://z.test", gravidade: 1 }] };
    const { deps, chamadas } = montar({ pendentes: { semPacote: [lead("leve", { sinais: leve })] } });
    const r = await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain("pacote:leve");
    expect(chamadas.some((c) => c.startsWith("pular:leve"))).toBe(false);
    expect(r.orgs[0].pacotes).toEqual(["pac-leve"]);
  });
});


// 23/11 (Fable): demo de site sem "depois" (nenhum achado medido que a página proposta resolva) não vai no texto.
describe("link da demo só com demo que tem o que mostrar", () => {
  const vazia = { versao: 1, tipo: "site_antes_depois", empresa: "x", necessidade: {}, antes: { titulo: "x", evidencia: null, fonte: null }, depois: { ilustrativo: true, itens: [] } };
  const cheia = { ...vazia, depois: { ilustrativo: true, itens: ["Certificado de segurança válido (HTTPS)"] } };

  it("depois vazio: a mensagem sai sem o link da demo", async () => {
    const { deps, agendas } = montar({ porEmail: true, pendentes: { prontos: [pronto("p1")] }, demo: vazia });
    await rodarCiclo(deps, AGORA);
    expect(agendas[0]?.texto).toBeTruthy();
    expect(agendas[0].texto).not.toContain("/p/tok-p1/demo");
  });

  it("depois com item: o link da demo continua", async () => {
    const { deps, agendas } = montar({ porEmail: true, pendentes: { prontos: [pronto("p1")] }, demo: cheia });
    await rodarCiclo(deps, AGORA);
    expect(agendas[0].texto).toContain("/p/tok-p1/demo");
  });
});

describe("recusa pela régua vai até o descarte", () => {
  it("primeiro contato: a Helena que insiste num texto fora da régua é corrigida até o teto; nada vai à revisora nem à agenda", async () => {
    const p = pronto("p1", { nome: "Garantia Total Consultoria" });
    const pedidos: PedidoDaRedatora[] = [];
    const comPreco = async (q: PedidoDaRedatora) => {
      pedidos.push(q);
      return `<mensagem>${(await helenaDeTeste()(q))!.replace(/<\/?mensagem>/g, "")}\n\nFica por R$ 990 por mês.</mensagem>`;
    };
    const { deps, chamadas } = montar({ porEmail: true, pendentes: { prontos: [p] }, helena: comPreco });
    const r = await rodarCiclo(deps, AGORA);
    expect(r.orgs[0].recusas).toEqual([{ leadId: "p1", tipo: "primeiro", motivo: "helena_regua" }]);
    expect(pedidos).toHaveLength(TENTATIVAS_DA_HELENA);
    expect(pedidos[1].user).toContain("<correcao>"); // corrigida, não trocada por frase fixa
    expect(chamadas.some((c) => c.startsWith("pular:"))).toBe(false); // dono, 25/11: tenta de novo amanhã, sem humano
    expect(deps.revisar).not.toHaveBeenCalled();
    expect(deps.agendar).not.toHaveBeenCalled();
  });

  it("orçamento da Helena: a 1ª chamada já vem na reserva do contato; a correção custa 1 e, sem vaga, o lead espera sem gastar tentativa", async () => {
    // a 1ª resposta traz preço (vai para correção); a 2ª, pedida com <correcao>, passa na régua
    const corrigida = async (q: PedidoDaRedatora) =>
      q.user.includes("<correcao>") ? helenaDeTeste()(q) : `<mensagem>${(await helenaDeTeste()(q))!.replace(/<\/?mensagem>/g, "")}\n\nFica por R$ 990 por mês.</mensagem>`;
    let contatos = 0, esperas = 0, corrigidas = 0;
    for (let teto = 5; teto <= 40; teto++) {
      for (const helena of [undefined, corrigida]) {
        const { deps, chamadas, marcas } = montar({ porEmail: true, pendentes: { prontos: [pronto("p1")] }, helena });
        const r = await rodarCiclo(deps, AGORA, { teto });
        const tag = `teto ${teto}, ${helena ? "com correção" : "de primeira"}`;
        const pedidos = chamadas.filter((c) => c === "helena:p1").length;
        // o contador da rodada conta cada pedido da Helena (nenhuma chamada sai de graça)
        expect(r.chamadas, tag).toBeGreaterThanOrEqual(custoReal(chamadas));
        expect(r.chamadas, tag).toBeLessThanOrEqual(teto);
        if (!chamadas.includes("pecas:p1")) continue;
        contatos += 1;
        const naFila = marcas.find((m) => m.lead === "p1" && /na fila da Helena/.test(m.motivo ?? ""));
        // contato começado nunca espera pela 1ª chamada: ela foi reservada junto com as peças
        expect(naFila?.motivo ?? "", tag).not.toMatch(/tentativa 1\b/);
        // falta de vaga nunca vira falha da Helena nem vai ao dono
        expect(chamadas.some((c) => c.startsWith("pular:p1:")), tag).toBe(false);
        expect(r.orgs[0].recusas.filter((x) => x.leadId === "p1"), tag).toEqual([]);
        if (!helena) { expect(pedidos, tag).toBe(1); continue; }
        if (naFila) { esperas += 1; expect(naFila.motivo, tag).toMatch(/tentativa 2\b/); expect(pedidos, tag).toBe(1); }
        else { corrigidas += 1; expect(pedidos, tag).toBe(2); }
      }
    }
    // a varredura passou pelos dois lados: teto que só cabe a 1ª chamada e teto que cabe a correção
    expect(contatos).toBeGreaterThan(20);
    expect(esperas).toBeGreaterThan(0);
    expect(corrigidas).toBeGreaterThan(0);
  });

  it("pacote de lead sem site (F1): pronto sem mensagem entra na fila da Helena como qualquer outro; o pedido não promete site", async () => {
    const registro: PedidoDaRedatora[] = [];
    const semSite = pronto("ns1", { siteUrl: null, relatorioId: null, etapas: { demo: { status: "pronto", tipo: "pecas_sem_site" }, site: { status: "aguardando", motivo: "lead sem site" } } as PacotePronto["etapas"] });
    const demo = montarPecasSemSite({ nome: "Marmoraria ns1", segmento: "marmorarias", instagram: "marmoraria.ns1", site_url: null, bio: "Pedras." }, { seguidores: 12_000, telefone: null, email: null })!;
    const { deps, chamadas, agendas, revisadas } = montar({ porEmail: true, pendentes: { prontos: [semSite] }, helena: helenaDeTeste(registro), demo });
    await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain("helena:ns1");
    // o pedido leva as duas páginas do lead sem site, a faixa de seguidores e a regra; nada de demonstração nem relatório
    expect(registro[0].user).toContain("- Diagnóstico da presença no Instagram: https://dash.test/p/tok-ns1/presenca");
    expect(registro[0].user).toContain("- Modelo de página de links: https://dash.test/p/tok-ns1/links");
    expect(registro[0].user).toContain(`seguidores no Instagram: ${faixaDaMensagem(demo)}`);
    expect(registro[0].user).toMatch(/Lead SEM SITE/);
    expect(registro[0].user).not.toMatch(/\/demo\b/);
    // os sinais do lead (os mesmos que dão achado ao lead com site) não viram achado no lead sem site
    expect(registro[0].user).toContain("<achados>\n</achados>");
    // a revisora julga com a régua sem site (o resumo das duas páginas), sem demonstração
    expect(revisadas[0]).toMatchObject({ semSite: { resumo: resumoDasPecasSemSite(demo), faixa: faixaDaMensagem(demo) }, demo: null });
    expect(agendas.map((a) => [a.leadId, a.variante])).toEqual([["ns1", `ss.${VARIANTE_DA_HELENA}`]]);
    expect(agendas[0].texto).toContain("/p/tok-ns1/presenca");
  });

  it("orçamento do seguimento: a chamada da Helena está no custo; nenhum teto estoura a rodada nem deixa a 1ª chamada esperando", async () => {
    const corrigida = async (q: PedidoDaRedatora) =>
      q.user.includes("<correcao>") ? helenaDeTeste()(q) : `<mensagem>${(await helenaDeTeste()(q))!.replace(/<\/?mensagem>/g, "")}\n\nFica por R$ 990 por mês.</mensagem>`;
    let comecados = 0, agendados = 0;
    for (let teto = 3; teto <= 40; teto++) {
      for (const helena of [undefined, corrigida]) {
        const { deps, chamadas, marcas } = montar({ pendentes: { seguimentos: [seguimento("s1")] }, helena });
        const r = await rodarCiclo(deps, AGORA, { teto });
        const tag = `teto ${teto}, ${helena ? "com correção" : "de primeira"}`;
        expect(r.orgs[0].erro, tag).toBeUndefined();
        expect(r.chamadas, tag).toBeLessThanOrEqual(teto);
        expect(r.chamadas, tag).toBeGreaterThanOrEqual(custoReal(chamadas));
        if (!chamadas.includes("helena:s1")) continue;
        comecados += 1;
        // seguimento começado pagou a 1ª chamada da Helena e a revisora junto: chegou à revisão ou esperou a correção
        const naFila = marcas.find((m) => m.lead === "s1" && /na fila da Helena/.test(m.motivo ?? ""));
        expect(naFila?.motivo ?? "", tag).not.toMatch(/tentativa 1\b/);
        if (!naFila) { expect(chamadas, tag).toContain("agendar:seguimento:s1"); agendados += 1; }
      }
    }
    expect(comecados).toBeGreaterThan(20);
    expect(agendados).toBeGreaterThan(20);
  });

  it("seguimento: a Helena não acerta a régua nas 3 tentativas → helena_regua e descartado, sem frase fixa", async () => {
    const comPreco = async () => "<mensagem>Boa tarde! Aqui é a Helena, da Nexyo. O site sai grátis para vocês.</mensagem>";
    const { deps, chamadas } = montar({ pendentes: { seguimentos: [seguimento("s1")] }, helena: comPreco });
    const r = await rodarCiclo(deps, AGORA);
    expect(chamadas.filter((c) => c === "helena:s1")).toHaveLength(TENTATIVAS_DA_HELENA);
    expect(r.orgs[0].recusas).toEqual([{ leadId: "s1", tipo: "seguimento", motivo: "helena_regua" }]);
    expect(chamadas).toContain("descartar:seguimento:s1:helena_regua");
    expect(chamadas.some((c) => c.startsWith("revisar:"))).toBe(false);
    expect(deps.agendar).not.toHaveBeenCalled();
  });

  it("seguimento do lead sem site: as duas páginas, a faixa e a régua sem site; variante ss. (revisão Sonnet)", async () => {
    const registro: PedidoDaRedatora[] = [];
    const demo = montarPecasSemSite({ nome: "Marmoraria s9", segmento: "marmorarias", instagram: "marmoraria.s9", site_url: null, bio: "Pedras." }, { seguidores: 12_000, telefone: null, email: null })!;
    const s9 = { ...seguimento("s9"), relatorioId: null };
    const { deps, chamadas, agendas, revisadas } = montar({ pendentes: { seguimentos: [s9] }, helena: helenaDeTeste(registro), semSite: { "pac-s9": demo } });
    await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain("semsite:pac-s9");
    expect(registro[0].user).toMatch(/SEGUIMENTO/);
    expect(registro[0].user).toContain("- Diagnóstico da presença no Instagram: https://dash.test/p/tok-pac-s9/presenca");
    expect(registro[0].user).toContain(`seguidores no Instagram: ${faixaDaMensagem(demo)}`);
    expect(registro[0].user).toMatch(/Lead SEM SITE/);
    expect(revisadas[0]).toMatchObject({ tipo: "seguimento", semSite: { resumo: resumoDasPecasSemSite(demo), faixa: faixaDaMensagem(demo) } });
    expect(agendas.map((a) => [a.leadId, a.variante])).toEqual([["s9", `ss.${VARIANTE_DO_SEGUIMENTO}`]]);
    // seguimento com relatório não lê o pacote (a chamada é a do relatório)
    const outro = montar({ pendentes: { seguimentos: [seguimento("s1")] }, semSite: { "pac-s1": demo } });
    await rodarCiclo(outro.deps, AGORA);
    expect(outro.chamadas).not.toContain("semsite:pac-s1");
    expect(outro.agendas[0].variante).toBe(VARIANTE_DO_SEGUIMENTO);
  });

  it("seguimento antigo do código (variante fora da Helena) não se reusa: a Helena escreve de novo", async () => {
    const texto = "Bom dia, Marmoraria s1. É o Mateus, da Nexyo, voltando rapidinho.";
    const s = { ...seguimento("s1"), vereditos: [{ md5: md5DoTexto(texto), aprovado: true, motivos: [], tipo: "seguimento" as const, pago: true, texto, variante: "seg.v3" }] };
    const { deps, chamadas, agendas } = montar({ pendentes: { seguimentos: [s] } });
    await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain("helena:s1");
    expect(agendas.map((a) => a.variante)).toEqual([VARIANTE_DO_SEGUIMENTO]);
    expect(agendas[0].texto).not.toBe(texto.replace("Bom dia", "Boa tarde"));
  });

  it("seguimento do WhatsApp não reusa o aprovado do seguimento de e-mail ou de DM, que também são da Helena (revisão Sonnet)", async () => {
    for (const [texto, variante] of [["Assunto: Re: oi\n\nBom dia! Aqui é a Helena, da Nexyo.", "helena.seg.v1"], ["Bom dia! Aqui é a Helena, da Nexyo. DM.", "helena.seg.v1.dm"]] as const) {
      const s = { ...seguimento("s1"), vereditos: [{ md5: md5DoTexto(texto), aprovado: true, motivos: [], tipo: "seguimento" as const, pago: true, texto, variante }] };
      const { deps, chamadas, agendas } = montar({ pendentes: { seguimentos: [s] } });
      await rodarCiclo(deps, AGORA);
      expect(chamadas, variante).toContain("helena:s1");
      expect(agendas.map((a) => a.variante), variante).toEqual([VARIANTE_DO_SEGUIMENTO]);
    }
  });

  it("seguimento na fila da Helena: espera a próxima rodada, sem descartar nem ir ao dono", async () => {
    const { deps, chamadas, marcas } = montar({ pendentes: { seguimentos: [seguimento("s1")] }, helena: async () => { throw new NaFila(); } });
    await rodarCiclo(deps, AGORA);
    expect(marcas.find((m) => m.lead === "s1")).toMatchObject({ etapa: "atendimento", situacao: "andando" });
    expect(chamadas.some((c) => c.startsWith("descartar:") || c.startsWith("pular:"))).toBe(false);
    expect(deps.agendar).not.toHaveBeenCalled();
  });
});

// ---------- multicanal (decisão do dono, 23/11): sem celular → e-mail > Instagram > LinkedIn ----------

const EMAIL_ATIVO: EstadoDoEmail = { ativo: true, dominio: "nexyohub.com.br" };
const EMAIL_DESLIGADO: EstadoDoEmail = { ativo: false, motivo: "dominio_nao_verificado", dominio: "nexyohub.com.br", aviso: "E-mail desligado: domínio não verificado." };
const semCelular = (id: string, o: Partial<ProntoPorCanal> = {}): ProntoPorCanal =>
  ({ ...pronto(id), relatorioPublicado: true, temEmail: true, instagram: "pedraviva", siteUrl: "https://pedraviva.test", ...o });

function comCanais(m: Mundo, prontos: ProntoPorCanal[], email: EstadoDoEmail, agendar?: (p: PedidoDeAgendaCanal) => { agendado: boolean; motivo?: string }) {
  const base = montar(m);
  const pedidos: { p: PedidoDeAgendaCanal; conferir: boolean }[] = [];
  base.deps.pendentesDosCanais = vi.fn(async () => { base.chamadas.push("canais"); return { prontos, vagas: 5, email }; });
  base.deps.agendarCanal = vi.fn(async (p: PedidoDeAgendaCanal, conferir: boolean) => {
    base.chamadas.push(`${conferir ? "conferir" : "agendar"}:${p.canal}:${p.leadId}`);
    pedidos.push({ p, conferir });
    return conferir ? { agendado: false, motivo: "conferido" } : agendar ? agendar(p) : { agendado: true };
  });
  return { ...base, pedidos };
}

describe("rodarCiclo: lead sem celular vai por outro canal", () => {
  it("a triagem e o pacote aceitam lead sem celular com e-mail ou perfil, sem pedir conferência do WhatsApp", async () => {
    const n1 = lead("n1", { temCelular: false, whatsappConfirmado: false });
    const { deps, chamadas } = montar({ triagem: [lead("t1", { temCelular: false, whatsappConfirmado: false })], pendentes: { semPacote: [n1] } });
    await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain("qualificar:t1");
    expect(chamadas).toContain("pacote:n1");
    expect(chamadas.some((c) => c.startsWith("verificar:"))).toBe(false);
  });

  it("e-mail ativo: texto com assunto, revisado junto com o corpo, agendado pelo canal; nada vai à ponte", async () => {
    const { deps, chamadas, pedidos, revisadas } = comCanais({}, [semCelular("e1")], EMAIL_ATIVO);
    const r = await rodarCiclo(deps, AGORA);
    expect(chamadas).toEqual(expect.arrayContaining(["pendentes", "canais", "recentes", "pecas:e1", "revisar:primeiro", "veredito:ok:e1", "agendar:email:e1"]));
    expect(chamadas.some((c) => c.startsWith("agendar:primeiro"))).toBe(false);
    const { p } = pedidos.find((x) => !x.conferir)!;
    expect(p).toMatchObject({ canal: "email", dominio: "nexyohub.com.br", perfil: null, leadId: "e1" });
    // o assunto é o que a Helena escreveu, não um modelo do código
    expect(p.assunto).toBe("Uma observação sobre Marmoraria e1");
    expect(revisadas[0].mensagem).toBe(revisadoDoEmail(p.assunto!, p.texto));
    expect(r.orgs[0].agendados).toEqual([{ leadId: "e1", tipo: "primeiro" }]);
  });

  it("e-mail desligado (domínio não verificado): o lead com Instagram vai para a fila manual com DM curta", async () => {
    const { deps, pedidos } = comCanais({}, [semCelular("i1", { instagram: "@pedra.viva" })], EMAIL_DESLIGADO);
    await rodarCiclo(deps, AGORA);
    const { p } = pedidos.find((x) => !x.conferir)!;
    expect(p).toMatchObject({ canal: "instagram", perfil: "https://www.instagram.com/pedra.viva/", assunto: null, dominio: null });
    expect(p.texto.length).toBeLessThanOrEqual(700);
    expect(p.texto).not.toMatch(/R\$|\p{Extended_Pictographic}/u);
  });

  it("sem Instagram, o LinkedIn da empresa vem do site_url", async () => {
    const { deps, pedidos } = comCanais({}, [semCelular("l1", { temEmail: false, instagram: null, siteUrl: "https://br.linkedin.com/company/pedra-viva" })], EMAIL_ATIVO);
    await rodarCiclo(deps, AGORA);
    expect(pedidos.find((x) => !x.conferir)!.p).toMatchObject({ canal: "linkedin", perfil: "https://www.linkedin.com/company/pedra-viva" });
  });

  it("e-mail desligado e nenhum perfil: o lead espera parado com o aviso, sem revisão paga nem dono", async () => {
    const { deps, chamadas, marcas } = comCanais({}, [semCelular("x1", { instagram: null })], EMAIL_DESLIGADO);
    await rodarCiclo(deps, AGORA);
    expect(chamadas.some((c) => c.startsWith("revisar") || c.startsWith("pular:"))).toBe(false);
    expect(marcas).toContainEqual({ lead: "x1", etapa: "mensagem", situacao: "parado", motivo: EMAIL_DESLIGADO.ativo ? "" : EMAIL_DESLIGADO.aviso });
  });

  it("recusa passageira do canal (e-mail desligado no banco) não manda o lead ao dono", async () => {
    const { deps, chamadas, marcas } = comCanais({}, [semCelular("e2")], EMAIL_ATIVO, () => ({ agendado: false, motivo: "email_desligado" }));
    await rodarCiclo(deps, AGORA);
    expect(chamadas.some((c) => c.startsWith("pular:"))).toBe(false);
    expect(marcas).toContainEqual({ lead: "e2", etapa: "mensagem", situacao: "parado", motivo: "agendamento recusado: email_desligado" });
  });

  it("sem prontos em nenhum canal: uma leitura a mais e para, sem pagar os textos recentes", async () => {
    const { deps, chamadas } = comCanais({}, [], EMAIL_ATIVO);
    await rodarCiclo(deps, AGORA);
    expect(chamadas.slice(-2)).toEqual(["pendentes", "canais"]);
    expect(chamadas).not.toContain("recentes");
  });

  it("o WhatsApp vem antes: prontos com celular saem pela ponte e os outros canais só usam as vagas que sobram", async () => {
    const { deps, chamadas } = comCanais({ pendentes: { prontos: [pronto("w1")], vagas: 1 } }, [semCelular("e3")], EMAIL_ATIVO);
    await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain("agendar:primeiro:w1");
    expect(chamadas).not.toContain("canais");
  });
});

describe("teto próprio do e-mail (20270112): WhatsApp cheio não para o e-mail", () => {
  it("sem vaga no WhatsApp e com vaga no e-mail, o lead sem celular ainda é agendado por e-mail", async () => {
    const { deps, chamadas } = comCanais({ pendentes: { prontos: [], seguimentos: [seguimento("s1")], vagas: 0, vagasEmail: 3 } }, [semCelular("e1")], EMAIL_ATIVO);
    const r = await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain("agendar:email:e1");
    expect(chamadas.some((c) => c.startsWith("agendar:seguimento"))).toBe(false); // o seguimento do WhatsApp segue no teto dele
    expect(r.orgs[0].agendados).toEqual([{ leadId: "e1", tipo: "primeiro" }]);
  });

  it("sem vaga em nenhum dos dois, nada é lido", async () => {
    const { deps, chamadas } = comCanais({ pendentes: { prontos: [], vagas: 0, vagasEmail: 0 } }, [semCelular("e1")], EMAIL_ATIVO);
    await rodarCiclo(deps, AGORA);
    expect(chamadas.some((c) => c.startsWith("pecas:") || c.startsWith("agendar:"))).toBe(false);
  });
});

describe("revisão Fable: 12. texto aprovado de um canal não sai por outro", () => {
  const via = (canal: "email" | "instagram" | "linkedin") => ({ canal, assunto: null, perfil: null, dominio: null });
  it("WhatsApp não vira DM, DM não vira WhatsApp, e-mail só no e-mail", () => {
    expect(reusoServe("Bom dia.\n\nTexto longo do WhatsApp", "s0.a1.t0", via("instagram"))).toBe(false);
    expect(reusoServe("Bom dia.\n\nDM curta", "s0.a1.t0.dm", via("instagram"))).toBe(true);
    expect(reusoServe("Bom dia.\n\nDM curta", "s0.a1.t0.dm", via("linkedin"))).toBe(true);
    expect(reusoServe("Bom dia.\n\nDM curta", "s0.a1.t0.dm", undefined)).toBe(false);
    expect(reusoServe("Bom dia.\n\nTexto do WhatsApp", "s0.a1.t0", undefined)).toBe(true);
    expect(reusoServe("Assunto: X\n\ncorpo", "s0", via("email"))).toBe(true);
    expect(reusoServe("Assunto: X\n\ncorpo", "s0", via("instagram"))).toBe(false);
  });
});

describe("rodarCiclo: o pacote não come o orçamento do contato pronto (diagnóstico de 24/11)", () => {
  it("com um pacote pronto esperando e outro lead sem pacote, a rodada revisa o pronto em vez de abrir mais um pacote", async () => {
    const { deps, chamadas } = montar({ relatorioPublicado: false, pendentes: { semPacote: [lead("q1")], prontos: [pronto("p1")] } });
    await rodarCiclo(deps, AGORA);
    expect(chamadas).not.toContain("pacote:q1");
    expect(vi.mocked(deps.revisar)).toHaveBeenCalledTimes(1);
  });

  it("sem pronto esperando, o pacote abre como antes", async () => {
    const { deps, chamadas } = montar({ pendentes: { semPacote: [lead("q1")] } });
    await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain("pacote:q1");
  });
});

describe("rodarCiclo: a reserva do contato respeita a revisora esgotada", () => {
  it("revisoes_restantes 0: a reserva não barra o pacote até o reset do dia", async () => {
    const { deps, chamadas } = montar({ relatorioPublicado: false, estado: { revisoes_restantes: 0 }, pendentes: { semPacote: [lead("q1")], prontos: [pronto("p1")] } });
    await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain("pacote:q1");
  });
});

// ---------- invariantes do orçamento, em mundos aleatórios (semente fixa: o que falhar, falha igual de novo) ----------

function aleatorio(semente: number) {
  let a = semente >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// fora da regra do piloto: sem nenhum canal para abordar (sem site e sem necessidade não prendem mais, 24/11)
const PRESO = (id: string) => lead(id, { sinais: { necessidades: [] }, siteUrl: null, instagram: null, temEmail: false, temCelular: false, whatsappConfirmado: false });

/** O texto aprovado que o ciclo reusa para este lead (a mesma forma que o ciclo compõe: o md5 ignora a saudação). */
const textoAprovadoDe = (id: string) => `Bom dia, Marmoraria ${id}! Vi o site de vocês e medi duas coisas. https://dash.test/r/token-rel-${id}`;
const aberturaAprovadaDe = () => "*Helena | Nexyo:* Oi! Sou a Helena, da Nexyo. Vi que vocês trabalham com marmoraria. Como chegam os clientes hoje?";
const aprovadoAntes = (id: string, tipo: "primeiro" | "seguimento" = "primeiro"): VereditoAnterior => {
  // o primeiro contato reusável do WhatsApp é uma abertura; o seguimento segue como antes
  const texto = tipo === "primeiro" ? aberturaAprovadaDe() : textoAprovadoDe(id);
  return { md5: md5DoTexto(texto), aprovado: true, motivos: [], tipo, pago: true, texto, variante: tipo === "primeiro" ? VARIANTE_DA_ABERTURA : "s2" };
};
const reprovadoAntes = (id: string): VereditoAnterior => ({ md5: md5DoTexto(`reprovado ${id}`), aprovado: false, motivos: ["x"], tipo: "primeiro", pago: true });
const quedaAntes = (): VereditoAnterior => ({ md5: "queda", aprovado: false, motivos: [], tipo: "primeiro", pago: false, fora: true });

/** O custo REAL de cada chamada externa, e não 1 por registro: pacote vale `CUSTO_DO_PACOTE`, peças 3, publicar 4. */
const PESO_REAL = (c: string) => (c.startsWith("pacote:") ? CUSTO_DO_PACOTE : c.startsWith("pecas:") ? 3 : c.startsWith("publicar:") ? 4 : 1);
const custoReal = (chamadas: string[]) => chamadas.reduce((t, c) => t + PESO_REAL(c), 0);

type ListasDaOrg = { semPacote: LeadAvaliavel[]; prontos: PacotePronto[]; seguimentos: SeguimentoVencido[]; triagem: LeadAvaliavel[] };

function mundoAleatorio(seed: number) {
  const rnd = aleatorio(seed);
  const n = (max: number) => Math.floor(rnd() * (max + 1));
  // ids ÚNICOS por org (`o0_q1`): um lead de uma org nunca "atende" o de outra no teste de marcas
  const orgs = Array.from({ length: 1 + n(3) }, (_, i) => `o${i}`);
  const revisoes = [undefined, 0, 1, 2, 5][n(4)];
  const vagas = [undefined, 0, 1, 3, 6][n(4)];
  const listas = new Map<string, ListasDaOrg>();
  for (const org of orgs) {
    listas.set(org, {
      semPacote: Array.from({ length: n(4) }, (_, i) => { const k = rnd(); return k < 0.3 ? PRESO(`${org}_x${i}`) : k < 0.5 ? lead(`${org}_v${i}`, { whatsappConfirmado: false }) : lead(`${org}_q${i}`); }),
      // vereditos anteriores: nenhum, aprovado (reusável), reprovado, queda da revisora, ou aprovado + reprovado
      prontos: Array.from({ length: n(4) }, (_, i) => {
        const id = `${org}_p${i}`;
        const k = rnd();
        const vereditos = k < 0.4 ? undefined : k < 0.65 ? [aprovadoAntes(id)] : k < 0.8 ? [reprovadoAntes(id)] : k < 0.9 ? [quedaAntes()] : [reprovadoAntes(id), aprovadoAntes(id)];
        return pronto(id, vereditos ? { vereditos } : {});
      }),
      seguimentos: Array.from({ length: n(2) }, (_, i) => ({ ...seguimento(`${org}_s${i}`), ...(rnd() < 0.4 ? { vereditos: [aprovadoAntes(`${org}_s${i}`, "seguimento")] } : {}) })),
      triagem: Array.from({ length: n(3) }, (_, i) => lead(`${org}_t${i}`)),
    });
  }
  const revisorFora = rnd() < 0.2;
  const aprova = rnd() < 0.7;
  const publicado = rnd() < 0.5;
  const mundo = montar({
    orgs, relatorioPublicado: publicado,
    estado: { revisoes_restantes: revisoes, instancia: rnd() < 0.9 ? "inst-1" : null, teto_hoje: 5, aquecer: rnd() < 0.3 } as Partial<EstadoDaOrg>,
    revisar: () => (revisorFora ? { indisponivel: "revisor_fora", causa: "credito" } as unknown as Veredito : { aprovado: aprova, revisor: "claude-sonnet-5-5", motivos: aprova ? [] : ["x"] }),
  });
  const { deps, chamadas } = mundo;
  vi.mocked(deps.pendentes).mockImplementation(async (org) => {
    chamadas.push("pendentes");
    const l = listas.get(org)!;
    return { semPacote: l.semPacote, prontos: l.prontos.map((p) => ({ relatorioPublicado: publicado, ...p })), seguimentos: l.seguimentos, ...(vagas === undefined ? {} : { vagas }) };
  });
  vi.mocked(deps.paraTriar).mockImplementation(async (org) => { chamadas.push("paraTriar"); return listas.get(org)!.triagem; });
  return { ...mundo, revisoes, listas, orgs, seed };
}

describe("rodarCiclo: invariantes do orçamento (250 mundos aleatórios)", () => {
  const SEMENTES = Array.from({ length: 250 }, (_, i) => 1000 + i);

  it("1. a rodada nunca passa do teto de chamadas: o contador interno E o custo real de cada operação", { timeout: 60_000 }, async () => {
    let comPacote = 0, comRevisao = 0;
    for (const seed of SEMENTES) {
      const w = mundoAleatorio(seed);
      const r = await rodarCiclo(w.deps, AGORA);
      if (w.chamadas.some((c) => c.startsWith("pacote:"))) comPacote += 1;
      if (w.chamadas.some((c) => c.startsWith("revisar:"))) comRevisao += 1;
      expect(r.chamadas, `semente ${seed}`).toBeLessThanOrEqual(TETO_DE_CHAMADAS);
      expect(custoReal(w.chamadas), `semente ${seed}: custo real das chamadas`).toBeLessThanOrEqual(TETO_DE_CHAMADAS);
    }
    expect(comPacote).toBeGreaterThan(20);
    expect(comRevisao).toBeGreaterThan(20);
  });

  it("2. todo pacote adiado deixa marca (ou é pulado), por org: nunca some em silêncio", { timeout: 60_000 }, async () => {
    let adiados = 0;
    for (const seed of SEMENTES) {
      const w = mundoAleatorio(seed);
      const r = await rodarCiclo(w.deps, AGORA);
      if (r.cortado) continue; // corte total: o registro do corte diz isso, as marcas da rodada não chegam a ser gravadas
      for (const org of r.orgs.filter((o) => !o.erro && !o.pausou && o.ligado !== false && !o.pausado).map((o) => o.org)) {
        const primeiro = w.listas.get(org)!.semPacote.find((l) => avaliavel(l));
        if (!primeiro) continue;
        if (w.chamadas.some((c) => c === `pacote:${primeiro.leadId}` || c.startsWith(`pular:${primeiro.leadId}:`))) continue;
        adiados += 1;
        expect(w.marcas.some((m) => m.lead === primeiro.leadId), `semente ${seed}: ${primeiro.leadId} (${org}) adiado sem marca`).toBe(true);
      }
    }
    expect(adiados).toBeGreaterThan(5);
  });

  it("3. revisora esgotada: nenhuma revisão NOVA; todo agendado tem aprovação (nova ou reusada); sem aprovação nunca agenda", { timeout: 60_000 }, async () => {
    let esgotados = 0, reusados = 0, semAprovacaoBarrados = 0;
    for (const seed of SEMENTES) {
      const w = mundoAleatorio(seed);
      const r = await rodarCiclo(w.deps, AGORA);
      const aprovadosNaRodada = new Set(w.chamadas.filter((c) => c.startsWith("veredito:ok:")).map((c) => c.split(":")[2]));
      const reusaveis = new Set<string>();
      const semAprovacao = new Set<string>();
      for (const l of w.listas.values()) {
        for (const p of l.prontos) (p.vereditos?.some((v) => v.aprovado && !v.fora && v.texto) ? reusaveis : semAprovacao).add(p.leadId);
        for (const sg of l.seguimentos) (sg.vereditos?.some((v) => v.aprovado && v.texto) ? reusaveis : semAprovacao).add(sg.leadId);
      }
      // (b) todo agendado tem aprovação: nova (veredito gravado na rodada) ou reusada (veredito aprovado anterior com o mesmo texto)
      for (const a of w.agendas) {
        const ok = aprovadosNaRodada.has(a.leadId) || reusaveis.has(a.leadId);
        expect(ok, `semente ${seed}: ${a.leadId} agendado sem veredito aprovado`).toBe(true);
        if (!aprovadosNaRodada.has(a.leadId) && reusaveis.has(a.leadId)) reusados += 1;
      }
      if (w.revisoes !== 0) continue;
      esgotados += 1;
      // (a) com a revisora esgotada, nenhuma chamada NOVA à revisora
      expect(w.chamadas.filter((c) => c.startsWith("revisar:")), `semente ${seed}`).toEqual([]);
      // (c) sem aprovação anterior, nunca agenda
      for (const a of w.agendas) expect(semAprovacao.has(a.leadId) && !reusaveis.has(a.leadId), `semente ${seed}: ${a.leadId} agendado sem aprovação com a revisora esgotada`).toBe(false);
      semAprovacaoBarrados += [...semAprovacao].filter((id) => !w.agendas.some((a) => a.leadId === id)).length;
      expect(r.orgs.flatMap((o) => o.agendados).length, `semente ${seed}`).toBe(w.agendas.length);
    }
    expect(esgotados).toBeGreaterThan(40);
    expect(reusados).toBeGreaterThan(5); // o reuso de aprovação é exercitado (e é permitido)
    expect(semAprovacaoBarrados).toBeGreaterThan(5);
  });
});

describe("rodarCiclo: o 5b (presos na janela) respeita o orçamento", () => {
  /** n orgs de enchimento (4 chamadas cada) e uma org `alvo` com presos e um pronto esperando. */
  function mundoDoCinco(enchimento: number) {
    const orgs = [...Array.from({ length: enchimento }, (_, i) => `f${i}`), "alvo"];
    const w = montar({ semTrava: true, orgs, relatorioPublicado: false, estado: { aquecer: false, receitas: [] } });
    vi.mocked(w.deps.pendentes).mockImplementation(async (org) => {
      w.chamadas.push("pendentes");
      return org === "alvo"
        ? { semPacote: [PRESO("x1"), PRESO("x2"), PRESO("x3")], prontos: [{ relatorioPublicado: false, ...pronto("p1") }], seguimentos: [] }
        : { semPacote: [], prontos: [], seguimentos: [] };
    });
    return w;
  }

  it("com o orçamento ESGOTADO (restam menos que o contato pronto reservou), os presos NÃO vão para o dono", async () => {
    const { deps, chamadas } = mundoDoCinco(7);
    const r = await rodarCiclo(deps, AGORA);
    // esgotado de verdade: as 7 orgs de enchimento e a abertura da alvo já gastaram mais que (38 − reserva do contato pronto)
    expect(r.chamadas).toBeGreaterThanOrEqual(30);
    expect(chamadas.filter((c) => c.startsWith("pular:")), "presos foram ao dono sem orçamento").toEqual([]);
    expect(r.cortado).toBe(false);
    expect(r.chamadas).toBeLessThanOrEqual(TETO_DE_CHAMADAS);
  });

  it("com orçamento sobrando, os presos são pulados (até 3 por rodada)", async () => {
    const { deps, chamadas } = mundoDoCinco(0);
    await rodarCiclo(deps, AGORA);
    expect(chamadas.filter((c) => c.startsWith("pular:"))).toHaveLength(3);
  });
});

describe("rodarCiclo: pacote adiado por falta de chamadas (sem pronto esperando) também deixa marca", () => {
  it("com a conferência do WhatsApp gastando a vez, o pacote do lead qualificado espera COM marca", async () => {
    const { deps, chamadas, marcas } = montar({ orgs: ["o1", "o2", "o3", "alvo"], estado: { aquecer: false, receitas: [] } });
    vi.mocked(deps.pendentes).mockImplementation(async (org) => ({
      semPacote: org === "alvo" ? [lead("v", { whatsappConfirmado: false }), lead("q")] : [], prontos: [], seguimentos: [],
    }));
    await rodarCiclo(deps, AGORA);
    // o 1º lead avaliável (v) é o candidato do pacote da rodada; não coube e foi adiado
    expect(chamadas.filter((c) => c.startsWith("pacote:"))).toEqual([]);
    expect(marcas.find((m) => m.lead === "v"), "o lead adiado precisa de marca").toMatchObject({ situacao: "andando" });
  });
});

// ---------- todos os canais (regra do dono, 24/11): o canal seguinte e o seguimento de cada canal ----------

const LIBERAR = new Date("2026-11-20T18:00:00Z"); // 3 h depois, dentro da janela
const proximo = (id: string, canal: ProximoCanal["canal"], tipo: ProximoCanal["tipo"], o: Partial<ProximoCanal> = {}): ProximoCanal => ({
  ...semCelular(id), canal, tipo, liberarEm: LIBERAR,
  perfil: canal === "instagram" ? "https://www.instagram.com/pedraviva/" : canal === "linkedin" ? "https://www.linkedin.com/company/pedra-viva" : null,
  assuntoAnterior: null, textosDoLead: [], ...o,
});

function comProximos(m: Mundo, itens: ProximoCanal[], agendar?: (p: PedidoDeAgendaCanal) => { agendado: boolean; motivo?: string }) {
  const base = comCanais(m, [], EMAIL_ATIVO, agendar);
  const descartados: unknown[] = [];
  base.deps.proximosCanais = vi.fn(async () => { base.chamadas.push("proximos"); return { itens, vagas: 5, email: EMAIL_ATIVO }; });
  base.deps.descartarCanal = vi.fn(async (p) => { base.chamadas.push(`descartarCanal:${p.canal}:${p.tipo}:${p.leadId}:${p.motivo}`); descartados.push(p); return true; });
  return { ...base, descartados };
}

/** O texto do WhatsApp que o piloto mandaria ao lead (o mesmo gerador, deterministico por lead). */
async function textoDoWhatsapp(id: string): Promise<string> {
  const { deps, agendas } = montar({ pendentes: { prontos: [pronto(id)] } });
  await rodarCiclo(deps, AGORA);
  return agendas[0].texto;
}

describe("rodarCiclo: todos os canais do lead (24/11)", () => {
  it("o canal seguinte sai no horário da cadência, e o texto que o próprio lead já recebeu não conta como parecido", async () => {
    const wa = await textoDoWhatsapp("c1");
    const { deps, chamadas, pedidos } = comProximos({ recentes: [wa] }, [proximo("c1", "email", "primeiro", { textosDoLead: [wa] })]);
    const r = await rodarCiclo(deps, AGORA);
    expect(chamadas).toEqual(expect.arrayContaining(["proximos", "revisar:primeiro", "agendar:email:c1"]));
    const { p } = pedidos.find((x) => !x.conferir)!;
    expect(p).toMatchObject({ canal: "email", liberarEm: LIBERAR, leadId: "c1" });
    expect(p.tipo ?? "primeiro").toBe("primeiro");
    expect(p.assunto).toBeTruthy();
    expect(r.orgs[0].agendados).toEqual([{ leadId: "c1", tipo: "primeiro" }]);
  });

  it("Instagram e LinkedIn: DM curta, sem preço, com o perfil e o horário; nunca à ponte", async () => {
    const { deps, chamadas, pedidos } = comProximos({}, [proximo("c3", "instagram", "primeiro"), proximo("c4", "linkedin", "primeiro")]);
    await rodarCiclo(deps, AGORA);
    const feitos = pedidos.filter((x) => !x.conferir).map((x) => x.p);
    expect(feitos.map((p) => p.canal)).toEqual(["instagram", "linkedin"]);
    for (const p of feitos) {
      expect(p.liberarEm).toEqual(LIBERAR);
      expect(p.texto.length).toBeLessThanOrEqual(700);
      expect(p.texto).not.toMatch(/R\$|reais|\d+[.,]\d{2}\b/i);
      expect(p.variante).toMatch(/\.dm$/);
    }
    expect(chamadas.some((c) => c.startsWith("agendar:primeiro"))).toBe(false);
  });

  it("seguimento por e-mail: tipo seguimento, assunto Re: do primeiro, revisado com o assunto, sem preço", async () => {
    const { deps, pedidos, revisadas } = comProximos({}, [proximo("c5", "email", "seguimento", { assuntoAnterior: "Marmoraria c5: site fora do ar no celular" })]);
    await rodarCiclo(deps, AGORA);
    const { p } = pedidos.find((x) => !x.conferir)!;
    expect(p).toMatchObject({ tipo: "seguimento", canal: "email", assunto: "Re: Marmoraria c5: site fora do ar no celular", liberarEm: LIBERAR });
    expect(revisadas[0]).toMatchObject({ tipo: "seguimento", mensagem: revisadoDoEmail(p.assunto!, p.texto) });
    expect(p.texto).not.toMatch(/R\$|reais/i);
  });

  it("seguimento de Instagram: DM do seguimento (assistida), variante .dm", async () => {
    const { deps, pedidos } = comProximos({}, [proximo("c6", "instagram", "seguimento")]);
    await rodarCiclo(deps, AGORA);
    expect(pedidos.find((x) => !x.conferir)!.p).toMatchObject({ tipo: "seguimento", canal: "instagram", perfil: "https://www.instagram.com/pedraviva/", assunto: null });
  });

  it("seguimento de canal com aprovado antigo do código (fora da Helena): não se reusa, a Helena escreve de novo", async () => {
    const antigo = "Boa tarde! Aqui é o Mateus, da Nexyo, voltando rapidinho.";
    const vereditos: VereditoAnterior[] = [{ md5: md5DoTexto(antigo), aprovado: true, motivos: [], tipo: "seguimento", pago: true, texto: antigo, variante: "seg.v3.dm", familia: "dm" }];
    const { deps, chamadas, pedidos } = comProximos({}, [proximo("c5", "instagram", "seguimento", { vereditos })]);
    await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain("helena:c5");
    const { p } = pedidos.find((x) => !x.conferir)!;
    expect(p.variante).toBe(`${VARIANTE_DO_SEGUIMENTO}.dm`);
    expect(p.texto).not.toBe(antigo);
  });

  it("disjuntor por canal: WhatsApp e e-mail aprovados no dia não barram a revisão do Instagram; duas DMs pagas barram", async () => {
    const pagos = (familia: VereditoAnterior["familia"]): VereditoAnterior[] => [
      { md5: "a", aprovado: true, motivos: [], tipo: "primeiro", pago: true, texto: "x", variante: "s0", familia },
      { md5: "b", aprovado: false, motivos: ["achado"], tipo: "primeiro", pago: true, familia },
    ];
    const outros = [...pagos("whatsapp").slice(0, 1), { ...pagos("email")[0], md5: "c", texto: "Assunto: y\n\nz" }];
    const ok = comProximos({}, [proximo("c7", "instagram", "primeiro", { vereditos: outros })]);
    await rodarCiclo(ok.deps, AGORA);
    expect(ok.chamadas).toContain("revisar:primeiro");
    const barra = comProximos({}, [proximo("c8", "instagram", "primeiro", { vereditos: pagos("dm") })]);
    await rodarCiclo(barra.deps, AGORA);
    expect(barra.chamadas).not.toContain("revisar:primeiro");
    expect(barra.chamadas.some((c) => c.startsWith("pular:"))).toBe(false); // o freio espera a janela, sem dono (25/11)
    expect(barra.marcas).toContainEqual(expect.objectContaining({ lead: "c8", etapa: "revisao", situacao: "parado" }));
  });

  it("texto do canal seguinte recusado: só aquele canal sai da cadência, sem dono", async () => {
    // todas as variantes do seguimento já saíram para outros leads: não sobra texto diferente o bastante
    const recentes: string[] = [];
    let ultima: ReturnType<typeof comProximos> | null = null;
    for (let i = 0; i < 30; i += 1) {
      ultima = comProximos({ recentes }, [proximo("c9", "instagram", "seguimento")]);
      await rodarCiclo(ultima.deps, AGORA);
      const feito = ultima.pedidos.find((x) => !x.conferir);
      if (!feito) break;
      recentes.push(feito.p.texto);
    }
    const { chamadas } = ultima!;
    expect(chamadas.some((c) => c.startsWith("descartarCanal:instagram:seguimento:c9:"))).toBe(true);
    expect(chamadas.some((c) => c.startsWith("pular:") || c.startsWith("agendar:"))).toBe(false);
  });

  it("Helena parada num canal seguinte: sai só aquele canal; o pacote não vai a revisar_humano nem o lead ao dono", async () => {
    for (const canal of ["email", "instagram", "whatsapp"] as const) {
      const w = comProximos({ helena: async () => null }, [proximo("h1", canal, "primeiro")]);
      await rodarCiclo(w.deps, AGORA);
      expect(w.chamadas.some((c) => c.startsWith(`descartarCanal:${canal}:primeiro:h1:helena_sem_texto`)), canal).toBe(true);
      expect(w.chamadas.some((c) => c.startsWith("humano:") || c.startsWith("pular:") || c.startsWith("agendar:")), canal).toBe(false);
    }
  });

  it("WhatsApp como canal seguinte com o texto recusado: sai só o WhatsApp, sem dono e sem descarte do lead", async () => {
    const recentes: string[] = [];
    let ultima: ReturnType<typeof comProximos> | null = null;
    for (let i = 0; i < 40; i += 1) {
      ultima = comProximos({ recentes }, [proximo("w1", "whatsapp", "primeiro")]);
      await rodarCiclo(ultima.deps, AGORA);
      const feito = ultima.agendas[0];
      if (!feito) break;
      recentes.push(feito.texto);
    }
    const { chamadas } = ultima!;
    expect(chamadas.some((c) => c.startsWith("descartarCanal:whatsapp:primeiro:w1:"))).toBe(true);
    expect(chamadas.some((c) => c.startsWith("pular:") || c.startsWith("descartar:") || c.startsWith("agendar:"))).toBe(false);
  });

  it("recusas da cadência (mesmo minuto, lead respondeu) são passageiras: não vão ao dono", async () => {
    for (const motivo of ["mesmo_minuto", "lead_respondeu"]) {
      const { deps, chamadas } = comProximos({}, [proximo("d1", "linkedin", "primeiro")], () => ({ agendado: false, motivo }));
      await rodarCiclo(deps, AGORA);
      expect(chamadas.some((c) => c.startsWith("pular:"))).toBe(false);
    }
  });

  it("sem itens na cadência: uma leitura a mais e nada de textos recentes", async () => {
    const { deps, chamadas } = comProximos({}, []);
    await rodarCiclo(deps, AGORA);
    expect(chamadas.slice(-3)).toEqual(["pendentes", "canais", "proximos"]);
    expect(chamadas).not.toContain("recentes");
  });
});

// ---------- prioridade da rodada (produção, 24/11: a triagem comia o orçamento e nada saía por 6 h) ----------

describe("rodarCiclo: o que está mais perto da saída vem primeiro", () => {
  const cenaDaProducao = () => comCanais({
    triagem: Array.from({ length: 20 }, (_, i) => lead(`t${i}`)),
    pendentes: { semPacote: ["q1", "q2", "q3", "q4"].map((id) => lead(id)) },
  }, [semCelular("e1")], EMAIL_ATIVO);

  it("no Worker (teto 40): 20 a triar, 4 sem pacote e 1 pronto por e-mail → sai 1 pacote E 1 revisão na mesma rodada", async () => {
    const { deps, chamadas } = cenaDaProducao();
    // +1: a chamada da trava das aberturas, que devolve o limite de parecidos (sem ele nenhum texto é escrito)
    const r = await rodarCiclo(deps, AGORA, { teto: TETO_DE_CHAMADAS + 1 });
    expect(chamadas.filter((c) => c.startsWith("pacote:"))).toEqual(["pacote:q1"]);
    expect(chamadas.filter((c) => c.startsWith("revisar:"))).toHaveLength(1);
    expect(chamadas).toContain("veredito:ok:e1");
    // a triagem não passa fome: pelo menos uma tentativa
    expect(chamadas.filter((c) => c.startsWith("qualificar:")).length).toBeGreaterThanOrEqual(1);
    expect(r.cortado).toBe(false);
    expect(r.chamadas).toBeLessThanOrEqual(TETO_DE_CHAMADAS + 1);
  });

  it("na VPS: os 4 pacotes, a revisão do pronto e a triagem dos 20 cabem na mesma rodada", async () => {
    const { deps, chamadas } = cenaDaProducao();
    const r = await rodarCiclo(deps, AGORA, { teto: TETO_NA_VPS });
    expect(chamadas.filter((c) => c.startsWith("pacote:"))).toHaveLength(4);
    expect(chamadas).toContain("veredito:ok:e1");
    expect(r.orgs[0].qualificados).toHaveLength(20);
  });

  it("sem nada pronto nem para empacotar, a triagem usa a sobra toda", async () => {
    const { deps } = montar({ triagem: Array.from({ length: 30 }, (_, i) => lead(`t${i}`)) });
    const r = await rodarCiclo(deps, AGORA);
    // 6 chamadas fixas + pendentes + verificação guardada: o resto (até 38) é da triagem
    expect(r.orgs[0].qualificados.length).toBeGreaterThanOrEqual(28);
  });
});

describe("teto da rodada pelo ambiente (revisão Sonnet de B, médio 1)", () => {
  it("só usa o teto da VPS com HUB_SOCKET e fora do Worker; na dúvida, o do Worker", async () => {
    const { tetoDaRodada, TETO_DE_CHAMADAS, TETO_NA_VPS } = await import("./ciclo");
    expect(tetoDaRodada("node", "/run/nexyo-hub/hub.sock")).toBe(TETO_NA_VPS);
    expect(tetoDaRodada("node", undefined)).toBe(TETO_DE_CHAMADAS);
    expect(tetoDaRodada("node", "  ")).toBe(TETO_DE_CHAMADAS);
    expect(tetoDaRodada("worker", "/run/nexyo-hub/hub.sock")).toBe(TETO_DE_CHAMADAS);
  });
});

// ---------- BAIXO 7 (coordenação, 25/11): sem a Helena, nenhum texto sai de regra ----------
// "NADA produzido por codigo/regras": com a Helena devolvendo nada em todo pedido, nenhum caminho do ciclo (1º contato e
// seguimento, com e sem site, WhatsApp, e-mail e DM, canal seguinte) agenda, revisa ou grava um texto montado por código.
describe("rodarCiclo: a Helena sem texto, nada sai", () => {
  it("todos os caminhos: nada agendado, revisado ou gravado como texto", async () => {
    const demoNs = montarPecasSemSite({ nome: "Marmoraria ns1", segmento: "marmorarias", instagram: "marmoraria.ns1", site_url: null, bio: "Pedras." }, { seguidores: 12_000, telefone: null, email: null })!;
    const demoS9 = montarPecasSemSite({ nome: "Marmoraria s9", segmento: "marmorarias", instagram: "marmoraria.s9", site_url: null, bio: "Pedras." }, { seguidores: 12_000, telefone: null, email: null })!;
    const semSite = pronto("ns1", { siteUrl: null, relatorioId: null, etapas: { demo: { status: "pronto", tipo: "pecas_sem_site" }, site: { status: "aguardando", motivo: "lead sem site" } } as PacotePronto["etapas"] });
    const helena: ChamarRedatora = vi.fn(async () => null);
    const w = comCanais(
      { pendentes: { prontos: [pronto("p1"), semSite], seguimentos: [seguimento("s1"), { ...seguimento("s9"), relatorioId: null }] }, helena: async (q) => helena(q), demo: demoNs, semSite: { "pac-s9": demoS9 } },
      [semCelular("e1"), semCelular("i1", { temEmail: false })], EMAIL_ATIVO,
    );
    w.deps.proximosCanais = vi.fn(async () => ({
      itens: [proximo("c5", "email", "seguimento", { assuntoAnterior: "Marmoraria c5: site lento" }), proximo("c6", "instagram", "primeiro")], vagas: 5, email: EMAIL_ATIVO,
    }));
    w.deps.descartarCanal = vi.fn(async () => true);
    await rodarCiclo(w.deps, AGORA, { teto: 400 });
    // a Helena foi chamada em cada caminho (o teste não passa por nenhum caminho ter ficado de fora)
    const pedidos = vi.mocked(helena).mock.calls.map(([q]) => q.user);
    for (const lead of ["p1", "ns1", "s1", "s9", "e1", "i1", "c5", "c6"]) expect(pedidos.some((u) => u.includes(`Marmoraria ${lead}`)), lead).toBe(true);
    expect(w.deps.agendar).not.toHaveBeenCalled();
    expect(w.pedidos.filter((x) => !x.conferir)).toEqual([]);
    expect(w.deps.revisar).not.toHaveBeenCalled();
    expect(w.deps.gravarRevisao).not.toHaveBeenCalled();
    expect(w.revisadas).toEqual([]);
  });
});

describe("rodarCiclo: seguimento por canal do lead sem site (MÉDIO 4)", () => {
  it("o e-mail de seguimento leva as duas páginas e a faixa, passa pela régua sem site e sai com a variante ss.", async () => {
    const registro: PedidoDaRedatora[] = [];
    const demo = montarPecasSemSite({ nome: "Marmoraria c7", segmento: "marmorarias", instagram: "marmoraria.c7", site_url: null, bio: "Pedras." }, { seguidores: 12_000, telefone: null, email: null })!;
    const { deps, chamadas, pedidos, revisadas } = comProximos(
      { helena: helenaDeTeste(registro), semSite: { "pac-c7": demo } },
      [proximo("c7", "email", "seguimento", { relatorioId: null, siteUrl: null, assuntoAnterior: "Uma observação sobre Marmoraria c7" })],
    );
    await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain("semsite:pac-c7");
    expect(registro[0].user).toContain("- Diagnóstico da presença no Instagram: https://dash.test/p/tok-pac-c7/presenca");
    expect(registro[0].user).toMatch(/Lead SEM SITE/);
    expect(revisadas[0]).toMatchObject({ tipo: "seguimento", semSite: { resumo: resumoDasPecasSemSite(demo), faixa: faixaDaMensagem(demo) } });
    const { p } = pedidos.find((x) => !x.conferir)!;
    expect(p).toMatchObject({ canal: "email", tipo: "seguimento", leadId: "c7", variante: `ss.${VARIANTE_DO_SEGUIMENTO}` });
  });
});

// Dono, 25/11: "Aborde os 39 apenas enviando relatório, sem o site demo". O pacote fica com site, demo e proposta
// RETIDOS (a etapa sai de `pronto`, a peça continua gravada para depois): nada do que sai automático leva essas peças.
describe("pacote só relatório: site, demo e proposta retidos não saem em mensagem automática", () => {
  const RETIDO = { relatorio: { status: "pronto" }, site: { status: "retido" }, demo: { status: "retido" }, proposta: { status: "retido" } };

  it("a Helena não recebe site, demo nem proposta; o texto agendado não tem link de site nem de demo", async () => {
    const pedidos: PedidoDaRedatora[] = [];
    const h = helenaDeTeste();
    const { deps, agendas, revisadas } = montar({ porEmail: true, pendentes: { prontos: [pronto("p1", { etapas: RETIDO })] }, helena: async (q) => { pedidos.push(q); return h(q); } });
    await rodarCiclo(deps, AGORA);
    expect(pedidos.length).toBeGreaterThan(0);
    for (const q of pedidos) {
      expect(q.user).not.toMatch(/\/p\/tok-p1\/(site|demo)/);
      expect(q.user).toContain("Sem proposta");
    }
    expect(agendas).toHaveLength(1);
    expect(agendas[0].texto).not.toMatch(/\/p\/[^\s]+\/(site|demo)/);
    expect(revisadas[0]).toMatchObject({ proposta: null });
  });

  it("texto aprovado antes, com link do site agora retido, não é reusado: a Helena escreve de novo e a revisora julga", async () => {
    const antigo = "Bom dia, Marmoraria p1! Vi o site de vocês. https://dash.test/r/token-rel-p1 e a prévia https://dash.test/p/tok-p1/site";
    const aprovado: VereditoAnterior = { md5: md5DoTexto(antigo), aprovado: true, motivos: [], tipo: "primeiro", pago: true, texto: antigo, variante: VARIANTE_DA_HELENA };
    const { deps, chamadas, agendas } = montar({ pendentes: { prontos: [pronto("p1", { etapas: RETIDO, vereditos: [aprovado] })] } });
    await rodarCiclo(deps, AGORA);
    expect(chamadas).toContain("helena:p1");
    expect(chamadas).toContain("revisar:primeiro");
    expect(agendas).toHaveLength(1);
    expect(agendas[0].texto).not.toContain("/p/tok-p1/site");
  });

  it("texto aprovado com link de peça que continua pronta segue reusado (o reuso de sempre não muda)", async () => {
    const corpo = "Bom dia, Marmoraria p1! https://dash.test/r/token-rel-p1 e https://dash.test/p/tok-p1/site";
    const texto = revisadoDoEmail("Uma pergunta", corpo);
    const aprovado: VereditoAnterior = { md5: md5DoTexto(texto), aprovado: true, motivos: [], tipo: "primeiro", pago: true, texto, variante: VARIANTE_DA_HELENA };
    const { deps, chamadas, agendas } = montar({ porEmail: true, pendentes: { prontos: [pronto("p1", { vereditos: [aprovado] })] } });
    await rodarCiclo(deps, AGORA);
    expect(chamadas.some((c) => c.startsWith("revisar:"))).toBe(false);
    expect(agendas.map((a) => a.texto)).toEqual([corpo.replace("Bom dia", "Boa tarde")]);
  });
});

describe("re-revisão de 9189c32c: reuso do seguimento e páginas do lead sem site passam pela guarda", () => {
  const RETIDO = { relatorio: { status: "pronto" }, site: { status: "retido" }, demo: { status: "retido" }, proposta: { status: "retido" } };
  const PRONTO = { relatorio: { status: "pronto" }, demo: { status: "pronto" } };

  it("`/presenca` e `/links` (etapa demo) contam como peça; sem token ou sem etapas, qualquer página do pacote barra", () => {
    const pac = (etapas: Record<string, { status: string }>) => ({ token: "tok", etapas });
    for (const pg of ["presenca", "links", "demo"]) {
      expect(levaPecaQueNaoSai(`veja https://d.test/p/tok/${pg}`, pac(RETIDO)), pg).toBe(true);
      expect(levaPecaQueNaoSai(`veja https://d.test/p/tok/${pg}`, pac(PRONTO)), pg).toBe(false);
      expect(levaPecaQueNaoSai(`veja https://d.test/p/outro/${pg}`, pac(PRONTO)), pg).toBe(true);
    }
    expect(levaPecaQueNaoSai("veja https://d.test/p/tok/presenca", {})).toBe(true);
    expect(levaPecaQueNaoSai("só o relatório https://d.test/r/abc", {})).toBe(false);
  });

  it("seguimento do WhatsApp com aprovado que leva página retida (ou sem as etapas do pacote) não reusa: a Helena escreve de novo", async () => {
    const texto = "Bom dia, Marmoraria s1! Aqui é a Helena, da Nexyo. https://dash.test/p/tok-s1/presenca";
    const aprovado: VereditoAnterior = { md5: md5DoTexto(texto), aprovado: true, motivos: [], tipo: "seguimento", pago: true, texto, variante: VARIANTE_DO_SEGUIMENTO };
    for (const [caso, extra] of [["retida", { token: "tok-s1", etapas: RETIDO }], ["sem etapas", {}]] as const) {
      const s: SeguimentoVencido = { ...seguimento("s1"), ...extra, vereditos: [aprovado] };
      const { deps, chamadas } = montar({ pendentes: { seguimentos: [s] } });
      await rodarCiclo(deps, AGORA);
      expect(chamadas, caso).toContain("helena:s1");
    }
    const ok: SeguimentoVencido = { ...seguimento("s1"), token: "tok-s1", etapas: PRONTO, vereditos: [aprovado] };
    const w = montar({ pendentes: { seguimentos: [ok] } });
    await rodarCiclo(w.deps, AGORA);
    expect(w.chamadas).not.toContain("helena:s1"); // peça pronta: o reuso de sempre
  });
});

describe("P0 (27/11): pacote automático desligado no piloto", () => {
  it("com `pacoteDesligado`, o qualificado sem pacote não abre pacote: fica marcado com o motivo e o contato pronto segue", async () => {
    const { deps, chamadas, marcas } = montar({ pendentes: { semPacote: [lead("q1"), lead("q2")], prontos: [pronto("p1")] } });
    const r = await rodarCiclo({ ...deps, pacoteDesligado: true }, AGORA);
    expect(deps.gerarPacote).not.toHaveBeenCalled();
    expect(chamadas.filter((c) => c.startsWith("pacote:"))).toEqual([]);
    expect(r.orgs[0].pacotes).toEqual([]);
    expect(r.orgs[0].agendados).toEqual([{ leadId: "p1", tipo: "primeiro" }]);
    for (const id of ["q1", "q2"]) {
      // ajuste de 28/11: `falhou` com o porquê, para sair da janela de sem_pacote (3ª em 24 h → espera de 24 h)
      expect(marcas).toContainEqual(expect.objectContaining({ lead: id, etapa: "relatorio", situacao: "falhou", motivo: expect.stringMatching(/Prancheta/) }));
    }
  });
});

describe("ajuste do P0 (28/11): pacote desligado não reserva orçamento nem prende a janela de sem_pacote", () => {
  it("a) a triagem não perde orçamento: com o pacote desligado, nada é reservado para pacote", async () => {
    const triagem = Array.from({ length: 60 }, (_, i) => lead(`t${i}`));
    const vazio = montar({ triagem });
    await rodarCiclo({ ...vazio.deps, pacoteDesligado: true }, AGORA);
    const semReserva = vi.mocked(vazio.deps.qualificar).mock.calls.length;
    const comQualificados = montar({ triagem, pendentes: { semPacote: [lead("q1"), lead("q2")] } });
    await rodarCiclo({ ...comQualificados.deps, pacoteDesligado: true }, AGORA);
    expect(vi.mocked(comQualificados.deps.qualificar).mock.calls.length).toBe(semReserva);
    // sanidade: com o pacote ligado, a reserva do pacote (CUSTO_DO_PACOTE + 1) corta a triagem
    const ligado = montar({ triagem, pendentes: { semPacote: [lead("q1"), lead("q2")] } });
    await rodarCiclo(ligado.deps, AGORA);
    expect(vi.mocked(ligado.deps.qualificar).mock.calls.length).toBeLessThan(semReserva);
  });

  it("b) com mais de 10 qualificados antigos já conferidos, um qualificado NOVO sem WhatsApp conferido ainda recebe o pedido de conferência", async () => {
    // banco falso: a janela é a de hub_piloto_pendentes (os 10 mais antigos, fora quem está em espera:
    // `falhou` 3 vezes em 24 h, hub_piloto_em_espera de 20270128)
    const antigos = Array.from({ length: 14 }, (_, i) => lead(`a${String(i).padStart(2, "0")}`));
    const novo = lead("novo", { whatsappConfirmado: false, verificacaoPedida: false, instagram: null, siteUrl: null, temEmail: false });
    const fila = [...antigos, novo];
    const falhas = new Map<string, number>();
    const pedidos = new Set<string>();
    const w = montar();
    w.deps.pendentes = vi.fn(async () => ({
      semPacote: fila.filter((l) => (falhas.get(l.leadId) ?? 0) < 3).slice(0, 10)
        .map((l) => (pedidos.has(l.leadId) ? { ...l, verificacaoPedida: true } : l)),
      prontos: [], seguimentos: [],
    }));
    w.deps.marcar = vi.fn(async (_org: string, itens: MarcaDoLead[]) => {
      for (const m of itens) if (m.situacao === "falhou") falhas.set(m.lead, (falhas.get(m.lead) ?? 0) + 1);
      w.marcas.push(...itens);
    });
    w.deps.pedirVerificacao = vi.fn(async (_org: string, _inst: string, ids: string[]) => { ids.forEach((id) => pedidos.add(id)); return ids.length; });
    for (let rodada = 0; rodada < 12 && !pedidos.has("novo"); rodada++) {
      await rodarCiclo({ ...w.deps, pacoteDesligado: true }, new Date(AGORA.getTime() + rodada * 5 * 60_000));
    }
    expect(pedidos.has("novo")).toBe(true);
    expect(w.deps.gerarPacote).not.toHaveBeenCalled();
    // quem sai da janela sai com o porquê (o pacote desligado), não some em silêncio
    expect(w.marcas).toContainEqual(expect.objectContaining({ lead: "a00", etapa: "relatorio", situacao: "falhou", motivo: expect.stringMatching(/Prancheta/) }));
  });
});

// ---------- 141, ressalva B: seguimento, redatora e reuso medem com o MESMO limite da saúde ----------

/** Um texto que saiu antes e fica entre 0.45 (o limite da saúde) e 0.6 (o número fixo antigo) do que a Helena escreve. */
function quaseIgual(texto: string): string {
  const palavras = semCabecalho(texto).split(/\s+/).filter((w) => !w.startsWith("http"));
  for (let k = 1; k < palavras.length; k += 1) {
    const outro = [...palavras.slice(0, palavras.length - k), ...Array.from({ length: k }, (_, i) => `zz${i}`)].join(" ");
    const s = similaridade(texto, outro);
    if (s < 0.6) {
      expect(s).toBeGreaterThanOrEqual(0.45);
      return outro;
    }
  }
  throw new Error("sem variante na faixa");
}

describe("141: seguimento, 1º por e-mail e reuso usam o limite de parecidos da saúde", () => {
  const semRelatorio = { relatorioId: null };
  const CENAS = [
    { nome: "seguimento do WhatsApp", tipo: "seguimento", lead: "s1", descarte: "descartar:seguimento:s1:helena_texto_parecido",
      montar: (m: Mundo, vereditos?: VereditoAnterior[]) => ({ ...montar({ ...m, pendentes: { seguimentos: [{ ...seguimento("s1"), ...semRelatorio, vereditos }] } }), pedidos: null }) },
    { nome: "seguimento por e-mail", tipo: "seguimento", lead: "c5", descarte: "descartarCanal:email:seguimento:c5:helena_texto_parecido",
      montar: (m: Mundo, vereditos?: VereditoAnterior[]) => comProximos(m, [proximo("c5", "email", "seguimento", { ...semRelatorio, vereditos })]) },
    { nome: "seguimento por DM", tipo: "seguimento", lead: "c6", descarte: "descartarCanal:instagram:seguimento:c6:helena_texto_parecido",
      montar: (m: Mundo, vereditos?: VereditoAnterior[]) => comProximos(m, [proximo("c6", "instagram", "seguimento", { ...semRelatorio, vereditos })]) },
    { nome: "1º contato por e-mail (redatora)", tipo: "primeiro", lead: "e1", descarte: null,
      montar: (m: Mundo, vereditos?: VereditoAnterior[]) => comCanais(m, [semCelular("e1", { vereditos })], EMAIL_ATIVO) },
  ] as const;
  type Montado = ReturnType<(typeof CENAS)[number]["montar"]>;
  const sairam = (w: Montado) => [...w.agendas.map((a) => a), ...(w.pedidos ?? []).filter((x) => !x.conferir).map((x) => x.p)];

  /** A primeira rodada, sem nada parecido: o que a Helena respondeu e o texto que saiu. */
  async function base(cena: (typeof CENAS)[number]) {
    let saida = "";
    const w = cena.montar({ helena: async (p) => (saida = (await helenaDeTeste()(p))!) });
    await rodarCiclo(w.deps, AGORA);
    expect(sairam(w)).toHaveLength(1);
    return { saida, texto: sairam(w)[0].texto };
  }
  const OUTRA = "Olá! Helena, da Nexyo, por aqui. Ficou alguma dúvida sobre o que escrevi antes?";
  const outraSaida = (p: PedidoDaRedatora) => {
    const link = /https?:\/\/\S+/.exec(p.user)?.[0] ?? "";
    return `<assunto>Sobre o recado anterior</assunto>\n<mensagem>${OUTRA}\n\n${link}\n\nQuer que eu explique melhor?</mensagem>`;
  };

  for (const cena of CENAS) {
    it(`${cena.nome}: parecido nas duas (0.45 a 0.6) → 1 reescrita com outra estrutura, depois tarefa e nada agendado`, async () => {
      const { saida, texto } = await base(cena);
      const pedidos: PedidoDaRedatora[] = [];
      const w = cena.montar({ recentes: [quaseIgual(texto)], helena: async (p) => { pedidos.push(p); return saida; } });
      await rodarCiclo(w.deps, AGORA);
      expect(pedidos).toHaveLength(2);
      const estrutura = (p: PedidoDaRedatora) => /^estrutura pedida: (.+)$/m.exec(p.user)?.[1];
      expect(estrutura(pedidos[1])).toBeTruthy();
      expect(estrutura(pedidos[1])).not.toBe(estrutura(pedidos[0]));
      expect(sairam(w)).toHaveLength(0);
      expect(w.deps.revisar).not.toHaveBeenCalled();
      const tarefa = w.chamadas.findIndex((c) => c.startsWith(`tarefa:${cena.tipo}:${cena.lead}:`));
      expect(tarefa).toBeGreaterThan(-1);
      if (cena.descarte) expect(w.chamadas.indexOf(cena.descarte)).toBeGreaterThan(tarefa); // a tarefa nasce antes de o lead sair da fila
    });

    it(`${cena.nome}: a reescrita saiu diferente → agenda, abaixo do limite, sem tarefa`, async () => {
      const { saida, texto } = await base(cena);
      const recente = quaseIgual(texto);
      let n = 0;
      const w = cena.montar({ recentes: [recente], helena: async (p) => (n++ === 0 ? saida : outraSaida(p)) });
      await rodarCiclo(w.deps, AGORA);
      expect(sairam(w)).toHaveLength(1);
      expect(sairam(w)[0].texto).toContain(OUTRA);
      expect(sairam(w)[0].similaridade).toBeLessThan(0.45);
      expect(w.chamadas.some((c) => c.startsWith("tarefa:"))).toBe(false);
    });

    it(`${cena.nome}: o aprovado antes ficou parecido → não é reusado nem descarta o lead, a Helena escreve outro`, async () => {
      const { saida, texto } = await base(cena);
      const recente = quaseIgual(texto);
      const probe = cena.montar({});
      await rodarCiclo(probe.deps, AGORA);
      const g = vi.mocked(probe.deps.gravarRevisao).mock.calls[0][0];
      const antigo: VereditoAnterior = { md5: md5DoTexto(g.texto), aprovado: true, motivos: [], tipo: cena.tipo, pago: true, texto: g.texto, variante: g.variante };
      // sem nada parecido, o aprovado volta sem chamar a Helena (a cena reusa de verdade)
      const reusa = cena.montar({}, [antigo]);
      await rodarCiclo(reusa.deps, AGORA);
      expect(reusa.chamadas.some((c) => c.startsWith("helena:"))).toBe(false);
      expect(sairam(reusa)).toHaveLength(1);
      let n = 0;
      const w = cena.montar({ recentes: [quaseIgual(sairam(reusa)[0].texto), recente], helena: async (p) => (n++ === 0 ? saida : outraSaida(p)) }, [antigo]);
      await rodarCiclo(w.deps, AGORA);
      expect(w.chamadas.some((c) => c.startsWith("helena:"))).toBe(true);
      expect(sairam(w)).toHaveLength(1);
      expect(sairam(w)[0].texto).toContain(OUTRA);
      expect(w.chamadas.some((c) => c.startsWith("descartar"))).toBe(false);
    });

    it(`${cena.nome}: o limite é o do banco, não um número do código`, async () => {
      const { saida, texto } = await base(cena);
      const w = cena.montar({ recentes: [quaseIgual(texto)], helena: async () => saida });
      w.deps.segurarAberturasAntigas = vi.fn(async () => ({ limiteDeParecidos: 0.9 }));
      await rodarCiclo(w.deps, AGORA);
      expect(sairam(w)).toHaveLength(1);
    });

    it(`${cena.nome}: sem o limite do banco, nada é escrito nem agendado`, async () => {
      const w = cena.montar({});
      delete w.deps.segurarAberturasAntigas;
      await rodarCiclo(w.deps, AGORA);
      expect(sairam(w)).toHaveLength(0);
      expect(w.chamadas.some((c) => c.startsWith("helena:") || c.startsWith("descartar") || c.startsWith("tarefa:"))).toBe(false);
    });
  }
});

// 141: em `so_abordagem` não há relatório, e a revisora reprovava todo seguimento por falta de achado
describe("so_abordagem: o seguimento segue o desenho da abertura", () => {
  const curto = (id: string, o: Partial<SeguimentoVencido> = {}): SeguimentoVencido =>
    ({ leadId: id, pacoteId: `pac-${id}`, relatorioId: `rel-${id}`, nome: `Marmoraria ${id}`, segmento: "marmorarias", cidade: "Campinas", ...o });
  // a revisora REAL (régua dura e pedido de produção), só o modelo é falso: guarda o que ele recebeu
  function rodar(m: Mundo, aprova = true) {
    const mundo = montar(m);
    const tarefas: string[] = [];
    const pedidos: { system: string; user: string }[] = [];
    mundo.deps.tarefaDaAbertura = vi.fn(async (_o: string, lead: string, motivo: string, _a: Date, tipo?: string) => {
      mundo.chamadas.push(`tarefa:${lead}`);
      tarefas.push(`${tipo} ${lead}: ${motivo}`);
    });
    mundo.deps.revisar = vi.fn(async (p: PecasDaRevisao) => {
      mundo.chamadas.push(`revisar:${p.tipo}`);
      mundo.revisadas.push(p);
      return revisar(p, async (pedido) => {
        pedidos.push(pedido);
        return { aprovado: aprova, motivos: aprova ? [] : ["português errado"], modelo: "claude-sonnet-5-5" };
      });
    });
    return { ...mundo, tarefas, pedidos };
  }
  const soAbordagem = (...seguimentos: SeguimentoVencido[]) => ({ soAbordagem: true, seguimentos });

  it("sai curto, com o fato da ficha, sem relatório; a revisora mede contra a ficha e continua obrigatória", async () => {
    const t = rodar({ pendentes: soAbordagem(curto("s1")) });
    await rodarCiclo(t.deps, AGORA);
    expect(t.agendas).toHaveLength(1);
    const [a] = t.agendas;
    expect(a).toMatchObject({ tipo: "seguimento", variante: VARIANTE_DO_SEGUIMENTO_CURTO });
    const corpo = semCabecalho(a.texto);
    expect(conferirSeguimento(a.texto, fichaDaAbertura(curto("s1"))!)).toEqual({ ok: true });
    expect(corpo).toMatch(/marmoraria em Campinas/i);
    expect(corpo).toMatch(/\?$/);
    expect(corpo.split(/(?<=[.!?])\s+/).length).toBeLessThanOrEqual(2);
    expect(corpo).not.toMatch(/https?:|relat[oó]rio|bom dia|boa tarde|boa noite/i);
    expect(t.chamadas.filter((c) => /^(relatorio|semsite|pecas|publicar):/.test(c))).toEqual([]);
    expect(t.revisadas[0]).toMatchObject({ tipo: "seguimento", relatorio: null, abertura: { segmento: "marmoraria", cidade: "Campinas" } });
    expect(t.pedidos[0].system).toBe(SYSTEM_DO_SEGUIMENTO_CURTO);
    expect(t.pedidos[0].user).toContain("<ficha>");
    expect(t.pedidos[0].user).not.toContain("<relatorio>");
    expect(t.chamadas.indexOf("veredito:ok:s1")).toBeLessThan(t.chamadas.indexOf("agendar:seguimento:s1"));
    expect(t.tarefas).toEqual([]);
  });

  it("revisora reprovou: nada é agendado", async () => {
    const t = rodar({ pendentes: soAbordagem(curto("s1")) }, false);
    await rodarCiclo(t.deps, AGORA);
    expect(t.pedidos).toHaveLength(1);
    expect(t.chamadas).toContain("veredito:nao:s1");
    expect(t.agendas).toEqual([]);
  });

  it("sem fato na ficha: tarefa antes de sair da fila; a Helena e a revisora não são chamadas", async () => {
    const t = rodar({ pendentes: soAbordagem(curto("s1", { segmento: "creators" })) });
    await rodarCiclo(t.deps, AGORA);
    expect(t.agendas).toEqual([]);
    expect(t.chamadas.filter((c) => /^(helena|revisar):/.test(c))).toEqual([]);
    expect(t.tarefas).toEqual([expect.stringContaining("seguimento s1: o cadastro não tem um segmento")]);
    expect(t.chamadas.indexOf("tarefa:s1")).toBeLessThan(t.chamadas.indexOf("descartar:seguimento:s1:seguimento_sem_fato"));
  });

  it.each([
    ["rotina do ramo afirmada", "Aqui é a Helena, da Nexyo, voltando a escrever. Em marmorarias o orçamento sempre demora. Quem cuida do atendimento aí?"],
    ["leitura suposta", "Aqui é a Helena, da Nexyo, voltando a escrever: vi que vocês leram minha mensagem. Quem cuida do atendimento aí?"],
    ["problema inventado", "Aqui é a Helena, da Nexyo, voltando a escrever: vi que vocês trabalham com marmoraria em Campinas. Como está o site fora do ar?"],
    ["o seguimento longo de antes", "Aqui é a Helena, da Nexyo, retomando a mensagem. A gente monta automação de atendimento. É um bom momento?"],
  ])("%s: a régua recusa, a revisora não é paga e vira tarefa", async (_n, texto) => {
    const t = rodar({ pendentes: soAbordagem(curto("s1")), helena: async () => `<mensagem>${texto}</mensagem>` });
    await rodarCiclo(t.deps, AGORA);
    expect(t.agendas).toEqual([]);
    expect(t.pedidos).toEqual([]);
    expect(t.tarefas).toEqual([expect.stringContaining("seguimento s1: a Helena parou depois de 3 tentativas (regua)")]);
    expect(t.chamadas).toContain("descartar:seguimento:s1:helena_regua");
  });

  const TEXTO = "Aqui é a Helena, da Nexyo, voltando a escrever: vi que vocês trabalham com marmoraria em Campinas. Quem cuida do atendimento aí?";
  const PARECIDO = TEXTO.replace("do atendimento aí", "do atendimento no dia a dia");

  it("parecido com o que saiu: uma reescrita pedindo outra estrutura; parecido de novo, tarefa e nada agendado", async () => {
    const registro: PedidoDaRedatora[] = [];
    const t = rodar({ recentes: [PARECIDO], pendentes: soAbordagem(curto("s1")), helena: async (p) => { registro.push(p); return `<mensagem>${TEXTO}</mensagem>`; } });
    await rodarCiclo(t.deps, AGORA);
    expect(registro).toHaveLength(2);
    expect(registro[1].user).toContain("OUTRA estrutura");
    const formato = (p: PedidoDaRedatora) => /^estrutura: .*$/m.exec(p.user)![0];
    expect(formato(registro[1])).not.toBe(formato(registro[0]));
    expect(t.pedidos).toEqual([]);
    expect(t.agendas).toEqual([]);
    expect(t.tarefas).toEqual([expect.stringContaining("texto_parecido")]);
  });

  it("o segundo da mesma rodada é medido contra o primeiro agendado", async () => {
    const t = rodar({ pendentes: soAbordagem(curto("s1", { nome: "Pedras Um" }), curto("s2", { nome: "Pedras Dois" })), helena: async () => `<mensagem>${TEXTO}</mensagem>` });
    await rodarCiclo(t.deps, AGORA);
    expect(t.agendas.map((a) => a.leadId)).toEqual(["s1"]);
    expect(t.tarefas).toEqual([expect.stringContaining("seguimento s2:")]);
  });

  const aprovado = (texto: string, variante: string): VereditoAnterior => ({ md5: md5DoTexto(texto), aprovado: true, motivos: [], tipo: "seguimento", pago: true, texto, variante });

  it("o aprovado do desenho antigo não volta; o curto aprovado volta sem nova revisão", async () => {
    const antigo = "Aqui é a Helena, da Nexyo, retomando a mensagem. A gente monta automação de atendimento. É um bom momento?";
    const velho = rodar({ pendentes: soAbordagem(curto("s1", { vereditos: [aprovado(antigo, VARIANTE_DO_SEGUIMENTO)] })) });
    await rodarCiclo(velho.deps, AGORA);
    expect(velho.agendas.map((a) => a.variante)).toEqual([VARIANTE_DO_SEGUIMENTO_CURTO]);
    expect(velho.agendas[0].texto).not.toBe(antigo);
    expect(velho.pedidos).toHaveLength(1);

    const novo = rodar({ pendentes: soAbordagem(curto("s1", { vereditos: [aprovado(TEXTO, VARIANTE_DO_SEGUIMENTO_CURTO)] })) });
    await rodarCiclo(novo.deps, AGORA);
    expect(novo.agendas.map((a) => a.texto)).toEqual([TEXTO]);
    expect(novo.chamadas.filter((c) => /^(helena|revisar):/.test(c))).toEqual([]);

    // a régua em código aceita o texto, mas a aprovação foi dada pela régua antiga da revisora: não vale
    const deOutroDesenho = rodar({ pendentes: soAbordagem(curto("s1", { vereditos: [aprovado(TEXTO, VARIANTE_DO_SEGUIMENTO)] })) });
    await rodarCiclo(deOutroDesenho.deps, AGORA);
    expect(deOutroDesenho.pedidos).toHaveLength(1);
  });

  const canais = (item: ProximoCanal) => {
    const t = rodar({ pendentes: { soAbordagem: true } });
    const doCanal: PedidoDeAgendaCanal[] = [];
    t.deps.proximosCanais = vi.fn(async () => ({ itens: [item], vagas: 5, email: EMAIL_ATIVO }));
    t.deps.agendarCanal = vi.fn(async (p: PedidoDeAgendaCanal) => { doCanal.push(p); return { agendado: true }; });
    t.deps.descartarCanal = vi.fn(async (p: { motivo: string }) => { t.chamadas.push(`descartarCanal:${p.motivo}`); return true; });
    return { ...t, doCanal };
  };

  it("e-mail: mesmo desenho, no mesmo fio (Re:), sem cabeçalho; a régua da revisora confere o corpo", async () => {
    const t = canais(proximo("e1", "email", "seguimento", { assuntoAnterior: "Re: Uma conversa", segmento: "marmorarias", cidade: "Campinas", nome: "Pedras Um" }));
    await rodarCiclo(t.deps, AGORA);
    expect(t.pedidos[0].system).toBe(SYSTEM_DO_SEGUIMENTO_CURTO);
    expect(t.doCanal).toHaveLength(1);
    expect(t.doCanal[0]).toMatchObject({ canal: "email", tipo: "seguimento", assunto: "Re: Uma conversa", variante: VARIANTE_DO_SEGUIMENTO_CURTO });
    expect(t.doCanal[0].texto).not.toMatch(/Nexyo:\*|Assunto:/);
  });

  it("DM: variante .dm; e-mail sem assunto anterior vira tarefa e sai só o canal", async () => {
    const dm = canais(proximo("i1", "instagram", "seguimento", { segmento: "marmorarias", cidade: "Campinas", nome: "Pedras Um" }));
    await rodarCiclo(dm.deps, AGORA);
    expect(dm.doCanal.map((p) => p.variante)).toEqual([`${VARIANTE_DO_SEGUIMENTO_CURTO}.dm`]);

    const sem = canais(proximo("e1", "email", "seguimento", { assuntoAnterior: null, segmento: "marmorarias" }));
    await rodarCiclo(sem.deps, AGORA);
    expect(sem.doCanal).toEqual([]);
    expect(sem.pedidos).toEqual([]);
    expect(sem.tarefas).toEqual([expect.stringContaining("assunto do primeiro e-mail")]);
    expect(sem.chamadas).toContain("descartarCanal:seguimento_sem_assunto");
  });

  it("parecido uma vez e depois outra falha: a tarefa diz a causa certa (ressalva b)", async () => {
    let n = 0;
    const t = rodar({ recentes: [PARECIDO], pendentes: soAbordagem(curto("s1")), helena: async () => (++n === 1 ? `<mensagem>${TEXTO}</mensagem>` : "sem marca") });
    await rodarCiclo(t.deps, AGORA);
    expect(t.tarefas).toEqual([expect.stringContaining("(fora_do_formato)")]);
  });

  // ressalva b da revisão do 8471d610: no laço longo (com relatório) o rótulo da tarefa saía "continuou parecido"
  it("com relatório, parecido uma vez e depois outra falha: a tarefa não diz que continuou parecido", async () => {
    let n = 0;
    let primeiro = "";
    const base = montar({ pendentes: { seguimentos: [curto("s1")] } });
    await rodarCiclo(base.deps, AGORA);
    primeiro = base.agendas[0].texto;
    const t = rodar({ recentes: [primeiro], pendentes: { seguimentos: [curto("s1")] }, helena: async (p) => (++n === 1 ? `<mensagem>${primeiro}</mensagem>` : "sem marca") });
    await rodarCiclo(t.deps, AGORA);
    expect(t.agendas).toEqual([]);
    expect(t.tarefas).toEqual([expect.stringContaining("a reescrita não serviu (último motivo: fora_do_formato)")]);
    expect(t.tarefas[0]).not.toContain("continuou parecido");
  });
});
