import { describe, expect, it } from "vitest";
import { atenderPrancheta, motivoFechado, notasDoCiclo, type FilaDaPrancheta } from "./rota-da-prancheta";
import type { LinhaDaPrancheta } from "./fila-nucleo";
import { ESCRITO_OK, MATERIAL } from "../pacotes/escrito.exemplos-de-teste";
import type { PecasEscritas } from "../pacotes/escrito";

/**
 * A rota da Prancheta na Etapa 2: o daemon LÊ o material do lead e GRAVA as quatro peças escritas pela IA. O Hub não
 * confia no daemon: confere de novo pelas travas (`validarEscrito`, contra o material GRAVADO), monta site e demo
 * (`pecasDoEscrito`) e só então manda ao banco, com proposta e texto do relatório.
 */

const VISUAL = { paleta: { fundo: "#f7f5f0", texto: "#1a1a1a", acento: "#1f3a5f", apoio: "#e8e4da" }, tipografia: { titulo: "Lora", corpo: "Inter" }, layout: "editorial" };
const LINHA: LinhaDaPrancheta = {
  pacote_id: "p1", lead_nome: "Marmoraria Exemplo", segmento: "construtoras", cidade: "Joinville", uf: "SC",
  site_url: "marmoraria-exemplo.com.br", site_tipo: "proprio", sinais: { estetica: ["sóbria"], telefone: "x" }, bio: null,
  material: MATERIAL, site: null, demo: null,
};

type Gravado = { aprovado: boolean; site: unknown; motivo: string | null; demo: unknown; proposta: unknown; relatorio: unknown; notas?: string[] | null };
function fila(linha: LinhaDaPrancheta | null = LINHA) {
  const gravados: Gravado[] = [];
  const f: FilaDaPrancheta = {
    pranchetaLer: async () => linha,
    pranchetaSalvar: async (_id, aprovado, site, motivo, demo = null, proposta = null, relatorio = null, notas = null) => {
      gravados.push({ aprovado, site, motivo, demo, proposta, relatorio, notas });
      return "ok";
    },
  };
  return { f, gravados };
}
const copia = (): PecasEscritas => JSON.parse(JSON.stringify(ESCRITO_OK));

describe("rota da Prancheta: ler", () => {
  it("entrega o material gravado e o cadastro pela régua, sem o resto dos sinais", async () => {
    const r = await atenderPrancheta(fila().f, "pedido", { acao: "ler" });
    expect(r.status).toBe(200);
    const entrada = r.corpo.entrada as Record<string, unknown>;
    expect(entrada.material).toEqual(MATERIAL);
    expect(entrada.empresa).toBe("Marmoraria Exemplo");
    expect(entrada.sinais).toEqual({ estetica: ["sóbria"] });
    expect(JSON.stringify(entrada)).not.toContain("telefone");
  });

  it("pacote antigo sem material: monta um só do cadastro e da bio, sem inventar", async () => {
    const r = await atenderPrancheta(fila({ ...LINHA, material: null, bio: "Bancadas sob medida." }).f, "pedido", { acao: "ler" });
    const material = (r.corpo.entrada as { material: { bio: string | null; siteDoLead: unknown; relatorio: { achados: unknown[] } } }).material;
    expect(material.bio).toBe("Bancadas sob medida.");
    expect(material.siteDoLead).toBeNull();
    expect(material.relatorio.achados).toEqual([]);
  });

  it("pedido que não aguarda: 409 com o código que encerra o pedido no daemon", async () => {
    const r = await atenderPrancheta(fila(null).f, "pedido", { acao: "ler" });
    expect(r).toMatchObject({ status: 409, corpo: { codigo: "nao_aguarda" } });
  });
});

describe("rota da Prancheta: salvar", () => {
  it("aprovado: confere pelas travas, monta site e demo e grava as quatro peças", async () => {
    const { f, gravados } = fila();
    const r = await atenderPrancheta(f, "pedido", { acao: "salvar", aprovado: true, motivo: "ok", escrito: ESCRITO_OK, visual: VISUAL });
    expect(r.status).toBe(200);
    const [g] = gravados;
    expect(g.aprovado).toBe(true);
    expect(g.motivo).toBe("aprovado nas 4 lentes");
    expect((g.site as { visual: unknown; secoes: unknown[] }).visual).toEqual(VISUAL);
    expect((g.demo as { empresa: string }).empresa).toBe("Marmoraria Exemplo");
    // as frases citadas viram texto corrido; a citação não vai ao banco
    expect(g.proposta).toEqual({ titulo: ESCRITO_OK.proposta.titulo, diagnostico: ESCRITO_OK.proposta.diagnostico, escopo: [{ nome: "Site novo", entregaveis: ["Página leve no celular", "Bancadas de cozinha."] }] });
    expect(g.relatorio).toEqual({ resumo: "Site lento no celular. A página levou 8 segundos para abrir." });
  });

  it("o Hub não confia no daemon: escrito fora das travas (preço, número fora do material) é recusado e nada grava", async () => {
    for (const mexer of [
      (e: PecasEscritas) => { e.relatorio.resumo = [{ frase: "Fazemos por R$ 99.", citacao: "Site lento no celular" }]; },
      (e: PecasEscritas) => { e.relatorio.resumo = [{ frase: "Entregamos em todo o Brasil.", citacao: "Atendemos obras residenciais e comerciais" }]; },
      (e: PecasEscritas) => { e.proposta.titulo = "Proposta com 300 clientes atendidos"; },
    ]) {
      const { f, gravados } = fila();
      const e = copia();
      mexer(e);
      const r = await atenderPrancheta(f, "pedido", { acao: "salvar", aprovado: true, escrito: e, visual: VISUAL });
      expect(r.status).toBe(400);
      expect(gravados).toEqual([]);
    }
  });

  it("aprovado sem o escrito, ou com visual fora do formato: 400", async () => {
    const { f, gravados } = fila();
    expect((await atenderPrancheta(f, "pedido", { acao: "salvar", aprovado: true })).status).toBe(400);
    expect((await atenderPrancheta(f, "pedido", { acao: "salvar", aprovado: true, escrito: ESCRITO_OK, visual: { ...VISUAL, tom: "livre" } })).status).toBe(400);
    expect(gravados).toEqual([]);
  });

  it("reprovado (teto de tentativas): grava sem peça, com o motivo fechado", async () => {
    const { f, gravados } = fila();
    const r = await atenderPrancheta(f, "pedido", { acao: "salvar", aprovado: false, motivo: "travas: número fora do material; layout: hierarquia fraca" });
    expect(r.status).toBe(200);
    expect(gravados[0]).toMatchObject({ aprovado: false, site: null, demo: null, proposta: null, relatorio: null });
    expect(gravados[0].motivo).toBe("reprovado nas 3 tentativas: travas, layout");
  });
});

describe("motivoFechado", () => {
  it("só nomes da lista fechada, nunca o texto da IA", () => {
    expect(motivoFechado(true, "qualquer")).toBe("aprovado nas 4 lentes");
    expect(motivoFechado(false, "seguranca: x; demo layout: y")).toBe("reprovado nas 3 tentativas: seguranca, demo layout");
    expect(motivoFechado(false, "fidelidade: 2 motivos")).toBe("reprovado nas 3 tentativas: fidelidade");
    expect(motivoFechado(false, "texto livre com R$ 10")).toBe("reprovado na revisão da Prancheta");
  });
});

describe("rota da Prancheta: o laço sem humano (20270125)", () => {
  it("reprovado leva as notas do ciclo (sem contato e sem preço, até 12, 300 caracteres) para o próximo ciclo", async () => {
    const { f, gravados } = fila();
    const motivos = ["travas: o número “300” não está no material", "fidelidade: ligue (47) 99999-0000", "travas: cita R$ 99", 7, "x".repeat(400)];
    const r = await atenderPrancheta(f, "pedido", { acao: "salvar", aprovado: false, motivo: "travas: 2 motivos", motivos });
    expect(r.status).toBe(200);
    expect(gravados[0]).toMatchObject({ aprovado: false, motivo: "reprovado nas 3 tentativas: travas", site: null });
    expect(gravados[0].notas).toEqual(["travas: o número “300” não está no material", "x".repeat(300)]);
  });

  it("notas: só lista de texto, sem repetir, no máximo 12", () => {
    expect(notasDoCiclo("travas: x")).toEqual([]);
    expect(notasDoCiclo(["a", "a", " b  c "])).toEqual(["a", "b c"]);
    expect(notasDoCiclo(Array.from({ length: 30 }, (_, i) => `nota ${i}`))).toHaveLength(12);
  });

  it("notas (revisão 25/11): o mesmo filtro de preço da ferramenta e nenhum endereço citado; o caminho da peça não é endereço", () => {
    expect(notasDoCiclo([
      "fidelidade: “bancadas” cita “Rua das Flores, 123 - Centro”",
      "travas: site.cta.rotulo: “Orçamento grátis” não entra",
      "travas: site.cta.rotulo: “10x sem juros” não entra",
      "fidelidade: “obras” cita “veja em marmoraria.com.br”",
      "travas: site.secoes[3].titulo: promessa de resultado não entra no rótulo",
    ])).toEqual(["travas: site.secoes[3].titulo: promessa de resultado não entra no rótulo"]);
  });

  it("o porteiro e o erro técnico ficam reconhecíveis no motivo gravado", () => {
    expect(motivoFechado(false, "material insuficiente para página completa")).toBe("material insuficiente para página completa");
    expect(motivoFechado(false, "a Prancheta não rodou no daemon: bundle")).toBe("erro técnico no daemon da Prancheta");
  });

  it("ler entrega o histórico achatado por ciclo, sem contato", async () => {
    const historico = [
      { ciclo: 1, em: "x", motivo: "reprovado nas 3 tentativas: travas", notas: ["travas: o número “300” não está no material", "e-mail contato@x.test"] },
      { ciclo: 2, em: "y", motivo: "erro técnico: a Prancheta não respondeu", notas: [] },
    ];
    const r = await atenderPrancheta(fila({ ...LINHA, historico }).f, "pedido", { acao: "ler" });
    expect((r.corpo.entrada as { historico: string[] }).historico).toEqual([
      "ciclo 1: travas: o número “300” não está no material",
      "ciclo 2: erro técnico: a Prancheta não respondeu",
    ]);
  });
});
