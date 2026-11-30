import { describe, expect, it } from "vitest";
import { haQuanto, montarAoVivo, tempoDaLinha, type BuscaDaFila, type FontesAoVivo, type PedidoDaFila } from "./aoVivo";
import { catalogoDaTela } from "./catalogo";

const AGORA = Date.parse("2026-11-21T12:00:00.000Z");
const ha = (s: number) => new Date(AGORA - s * 1000).toISOString();
const pedido = (p: Partial<PedidoDaFila> = {}): PedidoDaFila => ({
  id: "p1", papel: "redator", pergunta: "Escreva a proposta", status: "pendente", progresso: null, criado_em: ha(30), iniciado_em: null, respondido_em: null, ...p,
});
const busca = (b: Partial<BuscaDaFila> = {}): BuscaDaFila => ({
  id: "b1", resumo: "dentistas em Joinville", status: "pendente", achados: 0, erro: null, criado_em: ha(60), atualizado_em: ha(60), ...b,
});
const fontes = (f: Partial<FontesAoVivo> = {}): FontesAoVivo => ({
  agora: AGORA, papeis: catalogoDaTela().papeis, pedidos: [], buscas: [], pacotes: [], eventos: [], daemon: { vistoEm: ha(10), fora: false }, pontes: [], ...f,
});
const ambiente = (d: ReturnType<typeof montarAoVivo>, chave: string) => d.ambientes.find((a) => a.chave === chave);

describe("agentes de runtime", () => {
  it("sem pedido, todo papel declarado está parado (a Prancheta inclusive)", () => {
    const d = montarAoVivo(fontes());
    expect(d.agentes.map((a) => [a.papel, a.estado])).toEqual([
      ["prospector", "parado"], ["qualificador", "parado"], ["redator", "parado"], ["atendente", "parado"], ["geral", "parado"], ["aurora", "parado"], ["producao-sites", "parado"],
    ]);
  });

  it("pedido em andamento mostra o progresso; pendente mostra a pergunta na fila", () => {
    const d = montarAoVivo(fontes({ pedidos: [
      pedido({ id: "a", status: "em_andamento", progresso: "Lendo os fatos do lead", iniciado_em: ha(20) }),
      pedido({ id: "b", papel: "geral", pergunta: "Resuma o lead" }),
    ] }));
    expect(d.agentes.find((a) => a.papel === "redator")).toMatchObject({ estado: "rodando", fazendo: "Lendo os fatos do lead", desde: ha(20) });
    expect(d.agentes.find((a) => a.papel === "geral")).toMatchObject({ estado: "na_fila", fazendo: "Resuma o lead" });
  });
});

describe("linha do tempo", () => {
  it("junta pedidos, buscas e pacotes: rodando primeiro, depois fila, depois o que terminou por último", () => {
    const d = montarAoVivo(fontes({
      pedidos: [pedido({ id: "feito", status: "respondida", iniciado_em: ha(500), respondido_em: ha(400) }), pedido({ id: "fila" })],
      buscas: [busca({ id: "roda", status: "rodando", atualizado_em: ha(15) }), busca({ id: "falha", status: "falhou", erro: "tempo esgotado", atualizado_em: ha(100) })],
      pacotes: [{ id: "pac", lead: "Clínica Sorriso", status: "gerando", criado_em: ha(5) }],
    }));
    expect(d.linhas.map((l) => [l.id, l.estado])).toEqual([
      ["pacote:pac", "rodando"], ["busca:roda", "rodando"], ["pedido:fila", "na_fila"], ["busca:falha", "falhou"], ["pedido:feito", "concluida"],
    ]);
    expect(d.linhas.find((l) => l.id === "busca:falha")?.detalhe).toBe("tempo esgotado");
  });

  it("pedido expirado é falha, não conclusão", () => {
    const [l] = montarAoVivo(fontes({ pedidos: [pedido({ status: "expirada", respondido_em: ha(5) })] })).linhas;
    expect(l.estado).toBe("falhou");
    expect(l.detalhe).toContain("Expirou sem resposta");
  });

  it("frase de tempo acompanha o estado", () => {
    const [roda, fila] = montarAoVivo(fontes({ pedidos: [pedido({ id: "a", status: "em_andamento", iniciado_em: ha(125) }), pedido({ id: "b", criado_em: ha(40) })] })).linhas;
    expect(tempoDaLinha(roda, AGORA)).toBe("rodando há 2 min");
    expect(tempoDaLinha(fila, AGORA)).toBe("na fila há 40 s");
  });
});

describe("última chamada de ferramenta", () => {
  it("vazia quando a fila não registrou nada", () => {
    expect(montarAoVivo(fontes({ pedidos: [pedido()] })).ultimaChamada).toBeNull();
  });

  it("progresso em curso vence, e a hora dele fica sem medir", () => {
    const d = montarAoVivo(fontes({ pedidos: [
      pedido({ id: "a", status: "em_andamento", progresso: "Buscando leads", iniciado_em: ha(50) }),
      pedido({ id: "b", status: "respondida", respondido_em: ha(10) }),
    ] }));
    expect(d.ultimaChamada).toMatchObject({ ferramenta: "fila_progresso", texto: "Buscando leads", quando: null, pedidoIniciadoEm: ha(50) });
  });

  it("sem progresso em curso, vale a resposta mais recente", () => {
    const d = montarAoVivo(fontes({ pedidos: [pedido({ id: "a", status: "respondida", respondido_em: ha(300) }), pedido({ id: "b", papel: "geral", status: "respondida", respondido_em: ha(20) })] }));
    expect(d.ultimaChamada).toMatchObject({ ferramenta: "fila_responder", papel: "geral", quando: ha(20) });
  });
});

describe("registro de eventos", () => {
  it("mistura a fila e o CRM, do mais novo para o mais antigo", () => {
    const d = montarAoVivo(fontes({
      pedidos: [pedido({ status: "respondida", criado_em: ha(300), iniciado_em: ha(290), respondido_em: ha(200) })],
      eventos: [{ id: "e1", tipo: "nota", texto: "Ligou pedindo orçamento", created_at: ha(250), lead: "Clínica Sorriso" }],
    }));
    expect(d.eventos.map((e) => `${e.quem} ${e.texto}`)).toEqual([
      "Redator respondeu o pedido", "Clínica Sorriso Ligou pedindo orçamento", "Redator começou o pedido", "Redator recebeu um pedido: Escreva a proposta",
    ]);
  });
});

describe("ambientes", () => {
  it("o que não tem medição é não medido, nunca ok", () => {
    const d = montarAoVivo(fontes({ daemon: null, pontes: null }));
    expect(d.ambientes.map((a) => a.estado)).toEqual(["nao_medido", "nao_medido", "nao_medido"]);
  });

  it("daemon: nunca bateu é desligado, batimento velho é fora, recente é ok", () => {
    expect(ambiente(montarAoVivo(fontes({ daemon: { vistoEm: null, fora: true } })), "claude")?.estado).toBe("desligado");
    expect(ambiente(montarAoVivo(fontes({ daemon: { vistoEm: ha(600), fora: true } })), "claude")).toMatchObject({ estado: "fora", vistoEm: ha(600) });
    expect(ambiente(montarAoVivo(fontes()), "claude")?.estado).toBe("ok");
  });

  it("ponte: sem instância é não medido; uma funcionando basta, e a nota diz quantas (dono, 23/11)", () => {
    expect(ambiente(montarAoVivo(fontes({ pontes: [] })), "whatsapp")?.estado).toBe("nao_medido");
    const d = montarAoVivo(fontes({ pontes: [{ estado: "conectada", visto_em: ha(30) }, { estado: "erro", visto_em: ha(900) }] }));
    expect(ambiente(d, "whatsapp")).toMatchObject({ estado: "ok", vistoEm: ha(30), nota: "1 de 2 instâncias funcionando." });
  });

  it("ponte: conectada sem sinal recente não é online", () => {
    expect(ambiente(montarAoVivo(fontes({ pontes: [{ estado: "conectada", visto_em: ha(60) }] })), "whatsapp")?.estado).toBe("ok");
    expect(ambiente(montarAoVivo(fontes({ pontes: [{ estado: "conectada", visto_em: ha(301) }] })), "whatsapp")?.estado).toBe("fora");
    expect(ambiente(montarAoVivo(fontes({ pontes: [{ estado: "conectada", visto_em: null }] })), "whatsapp")?.estado).toBe("fora");
  });

  it("worker: só é ok com busca rodando e sinal recente; pendente além de 5 min é fora", () => {
    expect(ambiente(montarAoVivo(fontes({ buscas: [busca({ status: "concluida" })] })), "worker")?.estado).toBe("nao_medido");
    expect(ambiente(montarAoVivo(fontes({ buscas: [busca({ status: "rodando", atualizado_em: ha(30) })] })), "worker")?.estado).toBe("ok");
    expect(ambiente(montarAoVivo(fontes({ buscas: [busca({ status: "rodando", atualizado_em: ha(900) })] })), "worker")?.estado).toBe("nao_medido");
    expect(ambiente(montarAoVivo(fontes({ buscas: [busca({ criado_em: ha(301) })] })), "worker")?.estado).toBe("fora");
  });
});

describe("haQuanto", () => {
  it("vai de segundos a dias e não inventa hora para data inválida", () => {
    expect([2, 12, 180, 7200, 4 * 86_400].map((s) => haQuanto(ha(s), AGORA))).toEqual(["agora", "há 12 s", "há 3 min", "há 2 h", "há 4 d"]);
    expect(haQuanto(null, AGORA)).toBe("");
    expect(haQuanto("ontem", AGORA)).toBe("");
  });
});
