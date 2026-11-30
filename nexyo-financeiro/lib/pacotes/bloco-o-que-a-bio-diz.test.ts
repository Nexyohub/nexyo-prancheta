import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { EXEMPLOS_SEM_SITE, faixaDoExemplo, pecasDoExemplo } from "./exemplos-sem-site";
import { LIMITES_SEM_SITE, unidadesCitaveisDaBio, validarDirecaoSemSite, type ConteudoDaDirecaoSemSite } from "./validar-direcao-sem-site.rota";
import { montarPedidoSemSite } from "./direcao-sem-site";
import { montarPromptSemSite, resumirPecaSemSite } from "./revisao-sem-site";
import { pranchetaSemSite } from "./sem-site.daemon";
import { PresencaPagina } from "../../app/p/[token]/presenca/PresencaPagina";

// 25/11, decisão (b) da coordenação: os itens mostram só o estado medido; as frases inteiras da bio (a unidade da F2:
// `citacaoNoMaterial`) vão para o bloco "O que a bio diz", escolhidas e ordenadas pela IA, conferidas por código. Sem texto da IA.

const [TATTOO] = EXEMPLOS_SEM_SITE;
const ctx = (e = TATTOO) => ({ segmento: e.lead.segmento, leitura: { nome: e.lead.nome, bio: e.lead.bio } });
const com = (mud: Partial<ConteudoDaDirecaoSemSite>) => ({ ...TATTOO.direcao, ...mud });
const motivos = (r: ReturnType<typeof validarDirecaoSemSite>) => (r.ok ? "" : r.motivos.join(" | "));

describe("unidades citáveis da bio (c3: frase inteira, nunca pedaço cortado)", () => {
  it("frase que fecha em pontuação e não tem ¦ dentro, ou a última unidade da bio sem corte; pelo menos 2 palavras", () => {
    expect(unidadesCitaveisDaBio("Film Producer. Brazilian Creative Studio based in SP 11 RJ. Audiovisual production, powered by @x")).toEqual(["Film Producer."]);
    expect(unidadesCitaveisDaBio("Clínica de fisioterapia. Atendimento individual")).toEqual(["Clínica de fisioterapia.", "Atendimento individual"]);
    // cortado pelo ¦ (número, @, emoji) ou pelo scraper ("...", "…"): não serve
    expect(unidadesCitaveisDaBio("Escola de 11 A formação aborda patrocínio, além @x")).toEqual([]);
    expect(unidadesCitaveisDaBio("Bolos decorados. Encomendas com antecedência e...")).toEqual(["Bolos decorados."]);
    expect(unidadesCitaveisDaBio("Bolos decorados. Doces finos e caixas…")).toEqual(["Bolos decorados."]);
    expect(unidadesCitaveisDaBio("Quer um bolo? Bolos decorados.")).toEqual(["Bolos decorados."]);
    expect(unidadesCitaveisDaBio(null)).toEqual([]);
    expect(unidadesCitaveisDaBio("Fotografia ¦ ¦")).toEqual([]);
  });
  it("separador (emoji, |, •, traço solto, quebra de linha) é fronteira de unidade: a unidade inteira entre separadores vale", () => {
    expect(unidadesCitaveisDaBio("Advogado Diretor Executivo ⚖️ Conselheiro da Ordem")).toEqual(["Advogado Diretor Executivo", "Conselheiro da Ordem"]);
    expect(unidadesCitaveisDaBio("🛡️Direito do Trabalho para gestores ⚖️Mestre em Direito | Curitiba ...")).toEqual(["Direito do Trabalho para gestores", "Mestre em Direito"]);
    expect(unidadesCitaveisDaBio("Bolos decorados • Doces finos\nEncomendas pelo direct")).toEqual(["Bolos decorados", "Doces finos", "Encomendas pelo direct"]);
    expect(unidadesCitaveisDaBio("Fotografia de casamento - Ensaios externos")).toEqual(["Fotografia de casamento", "Ensaios externos"]);
    // o ¦ continua sendo só pedaço removido: unidade com ¦ dentro ou com reticências fica fora
    expect(unidadesCitaveisDaBio("Presidente do Tribunal de 2019 a 2023 | Conselheiro da Ordem")).toEqual(["Conselheiro da Ordem"]);
    expect(unidadesCitaveisDaBio("Mestre em Direito | Curso online e...")).toEqual(["Mestre em Direito"]);
    expect(unidadesCitaveisDaBio("Fotos 📸 Vídeos")).toEqual([]); // 1 palavra por unidade
    // "&" liga, não separa: "SP & RJ" fica inteiro (no ensaio, cortar em "SP" fez a lente de fidelidade reprovar)
    expect(unidadesCitaveisDaBio("Film Producer. Creative Studio based in SP & RJ. Powered by 2x")).toEqual(["Film Producer.", "Creative Studio based in SP & RJ."]);
  });
  it("frase que a trava do texto reprova (promessa, numeral, outra escrita) não é citável: nada de gastar as 3 tentativas", () => {
    expect(unidadesCitaveisDaBio("Garantia de resultado e mais clientes. Bolos decorados.")).toEqual(["Bolos decorados."]);
    expect(unidadesCitaveisDaBio("Dez anos de estrada. Bolos decorados.")).toEqual(["Bolos decorados."]);
    expect(unidadesCitaveisDaBio("Бolos decorados. Doces finos.")).toEqual(["Doces finos."]);
  });
});

describe("o bloco “O que a bio diz”: frases inteiras da bio, conferidas por código", () => {
  it("os 3 exemplos passam (citações são frases inteiras das bios)", () => {
    for (const e of EXEMPLOS_SEM_SITE) expect(validarDirecaoSemSite(e.direcao, ctx(e)).ok, e.chave).toBe(true);
  });
  it("pedaço de frase, frase que atravessa o ¦, duas frases juntas ou frase que não está na bio: reprova", () => {
    for (const c of ["tatuagem autoral", "Agenda no", "Traço fino, fineline e blackwork. Atendimento com hora marcada", "Estúdio premiado em Florianópolis."]) {
      const r = validarDirecaoSemSite(com({ citacoes: [c] }), ctx());
      expect(r.ok, c).toBe(false);
      expect(motivos(r), c).toContain("citacoes[0] não é uma das frases citáveis");
    }
  });
  it("2ª revisão: caixa, pontuação ou reticências diferentes da bio reprovam; repetida (mesmo com caixa diferente) reprova", () => {
    for (const c of ["TRAÇO FINO, FINELINE E BLACKWORK.", "Traço fino, fineline e blackwork!!!", "Traço fino, fineline e blackwork...", "Traço fino, fineline e blackwork?", "Traço fino, fineline e blackwork"]) {
      expect(motivos(validarDirecaoSemSite(com({ citacoes: [c] }), ctx())), c).toContain("citacoes[0] não é uma das frases citáveis");
    }
    expect(motivos(validarDirecaoSemSite(com({ citacoes: ["Traço fino, fineline e blackwork.", "traço fino, fineline e blackwork"] }), ctx()))).toContain("citacoes[1] repetida");
  });
  it("a IA escolhe e ordena (3 a 4, régua B); a ordem dela é a da direção devolvida", () => {
    const ordem = ["Cada projeto é desenhado junto com o cliente, do esboço à pele.", "Atendimento com hora marcada, ambiente reservado e material descartável.", "Traço fino, fineline e blackwork."];
    const r = validarDirecaoSemSite(com({ citacoes: ordem }), ctx());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.direcao.citacoes).toEqual(ordem);
  });
  it("bio com frase citável e lista vazia: reprova (o bloco é o que a página tem de mais fiel)", () => {
    expect(motivos(validarDirecaoSemSite(com({ citacoes: [] }), ctx()))).toContain("o bloco precisa de pelo menos 3");
  });
  it("bio sem frase citável: nenhuma apresentação vale (ela também só sai de frase citável); o daemon nem chega aqui", () => {
    const bio = "Escola de 11 A formação aborda estratégias de patrocínio, ativação de marca e branded content, além ...";
    expect(unidadesCitaveisDaBio(bio)).toEqual([]);
    const leitura = { nome: TATTOO.lead.nome, bio };
    expect(motivos(validarDirecaoSemSite(com({ citacoes: [], apresentacao: "A formação aborda estratégias de patrocínio" }), { segmento: "servicos", leitura }))).toContain("não é uma das frases citáveis da bio");
  });
  it("nenhum texto de ligação: a frase vai igual à bio; trava do texto vale na frase", () => {
    expect(validarDirecaoSemSite(com({ citacoes: ["O estúdio faz traço fino, fineline e blackwork."] }), ctx()).ok).toBe(false);
    expect(motivos(validarDirecaoSemSite(com({ citacoes: ["Sem site, o preço some do perfil."] }), ctx()))).toContain("cita preço");
  });
});

describe("o pedido e a lente", () => {
  it("o pedido não traz segmento nem item: lista as frases citáveis e pede a lista, sem texto da IA", () => {
    const p = montarPedidoSemSite({ nome: TATTOO.lead.nome, segmento: "servicos", bio: TATTOO.lead.bio, faixa: faixaDoExemplo(TATTOO), linkNaBio: true, estadoDosItens: {} }, []);
    expect(p).not.toMatch(/- segmento:/);
    expect(p).not.toMatch(/este segmento/i);
    expect(p).not.toMatch(/explicac/i);
    expect(p).toContain('"citacoes":[]');
    expect(p).toContain("O que a bio diz");
    expect(p).toContain("Traço fino, fineline e blackwork.");
    expect(p.split("\n").find((l) => l.includes("Frases citáveis"))).not.toContain("Agenda no");
  });
  it("a lente recebe o bloco, julga só se a frase está na bio e é dita do lead; nada de relação com item", () => {
    const pecas = pecasDoExemplo(TATTOO);
    const p = montarPromptSemSite({ presenca: "", links: "" }, pecas.direcao as never, { nome: TATTOO.lead.nome, segmento: "servicos", bio: TATTOO.lead.bio, faixa: null }, { seguranca: { ok: true, motivo: "" }, contato: { ok: true, motivo: "" }, preco: { ok: true, motivo: "" }, contraste: { ok: true, motivo: "" } });
    expect(p).toContain(`"${TATTOO.direcao.citacoes[0]}"`);
    expect(p).toMatch(/dita do próprio lead/);
    expect(p).not.toMatch(/paráfrase|Explicação do item|explicação de cada item/);
    expect(p).not.toMatch(/Segmento:/);
  });
});

// As bios LIMPAS (sem nome, @, número ou contato) dos pacotes do lote de 25/11, lidas por SELECT da função do banco.
const BIOS_DO_LOTE = {
  "3d2c3f3d": "¦ we produced our ¦ (Branded Content) FYS: o refri que não é ¦ | FYS & AlmapBBDO: ¦ ¦",
  "d0aedca4": "Escola de ¦ A formação aborda estratégias de patrocínio, ativação de marca e branded content, além ¦",
  "f5d005c3": "Education. Especialista em penteados ¦ anos | ¦ mil alunos expert ¦ Curso Online | Presencial |VIP em Maceió ¦",
  "5a4d4d19": "Advogado Diretor Executivo | OAB/SP Presidente do Tribunal de Ética e Disciplina da OAB-SP | ¦ | ¦ Conselheiro OAB-SP ¦",
  "0fbfc45c": "Film Producer. Brazilian Creative Studio based in SP & RJ. Audiovisual narrative development and production, powered by ¦",
};

describe("o daemon (decisão (1)): bio sem frase citável vai a refazer sem IA", () => {
  const rodar = async (bio: string) => {
    const ia = vi.fn(async () => "{}");
    const r = await pranchetaSemSite({ pecas: pecasDoExemplo(TATTOO, false), nome: TATTOO.lead.nome, segmento: "servicos", bio, faixa: null }, { ia, css: "" });
    return { r, ia };
  };
  it("as 3 bios reais sem frase citável (3d2c3f3d, d0aedca4, f5d005c3): refazer, 0 chamadas", async () => {
    for (const id of ["3d2c3f3d", "d0aedca4", "f5d005c3"] as const) {
      expect(unidadesCitaveisDaBio(BIOS_DO_LOTE[id]), id).toEqual([]);
      const { r, ia } = await rodar(BIOS_DO_LOTE[id]);
      expect(r.estado, id).toBe("refazer");
      expect(r.chamadasIa, id).toBe(0);
      expect(ia, id).not.toHaveBeenCalled();
      expect(r.motivo, id).toMatch(/^material insuficiente: a bio tem 0 frases citáveis/);
    }
  });
  it("trecho longo sem frase citável (o caso do d0aedca4) não salva mais: refazer, 0 chamadas", async () => {
    const { r, ia } = await rodar("Escola de 11 A formação aborda estratégias de patrocínio, além ...");
    expect(r.estado).toBe("refazer");
    expect(ia).not.toHaveBeenCalled();
  });
  it("bio com frase citável mas abaixo da régua B (0fbfc45c): também não chama a IA", async () => {
    const { r, ia } = await rodar(BIOS_DO_LOTE["0fbfc45c"]);
    expect(ia).not.toHaveBeenCalled();
    expect(r.motivo).toMatch(/^material insuficiente: a bio tem 2 frases citáveis/);
  });
  it("os 2 aprovados no ensaio (5a4d4d19, 0fbfc45c): têm frase citável de 20+ para a apresentação, mas a apresentação que a IA deu no ensaio era PEDAÇO e agora reprova", () => {
    const leitura = (id: keyof typeof BIOS_DO_LOTE) => ({ segmento: "servicos", leitura: { nome: "x", bio: BIOS_DO_LOTE[id] } });
    const casos = [
      { id: "5a4d4d19" as const, antiga: "Presidente do Tribunal de Ética e Disciplina da OAB-SP", nova: "OAB/SP Presidente do Tribunal de Ética e Disciplina da OAB-SP", citacoes: ["Advogado Diretor Executivo", "OAB/SP Presidente do Tribunal de Ética e Disciplina da OAB-SP"] },
      { id: "0fbfc45c" as const, antiga: "Audiovisual narrative development and production", nova: "Brazilian Creative Studio based in SP & RJ.", citacoes: ["Film Producer.", "Brazilian Creative Studio based in SP & RJ."] },
    ];
    for (const c of casos) {
      expect(unidadesCitaveisDaBio(BIOS_DO_LOTE[c.id]), c.id).toEqual(expect.arrayContaining(c.citacoes));
      expect(unidadesCitaveisDaBio(BIOS_DO_LOTE[c.id]), c.id).not.toContain(c.antiga);
      expect(motivos(validarDirecaoSemSite(com({ apresentacao: c.antiga, citacoes: c.citacoes }), leitura(c.id))), c.id).toContain("apresentação não é uma das frases citáveis");
      // a nova é frase citável (a regra (1) passa); o que barra agora é só a régua B: material insuficiente
      const r = validarDirecaoSemSite(com({ apresentacao: c.nova, citacoes: c.citacoes }), leitura(c.id));
      expect(motivos(r), c.id).not.toContain("apresentação não é uma das frases citáveis");
      expect(motivos(r), c.id).toContain("material insuficiente");
    }
  });
});

describe("a página", () => {
  it("itens só com o estado; as frases no bloco próprio, na ordem da direção", () => {
    const html = renderToStaticMarkup((() => { const p = pecasDoExemplo(TATTOO); return PresencaPagina({ presenca: p.presenca, direcao: p.direcao as never }); })());
    expect(html).not.toContain("pk-check-mudanca");
    const titulo = TATTOO.direcao.textos!.tituloBloco;
    expect(html).toContain(titulo);
    const [a, b] = TATTOO.direcao.citacoes;
    expect(html.indexOf(a)).toBeGreaterThan(html.indexOf(titulo));
    expect(html.indexOf(b)).toBeGreaterThan(html.indexOf(a));
  });
  it("sem citações, o bloco some e a página fica de pé (itens, apresentação, nota)", () => {
    const p = pecasDoExemplo(TATTOO);
    const html = renderToStaticMarkup(PresencaPagina({ presenca: p.presenca, direcao: { ...(p.direcao as never as object), citacoes: [] } as never }));
    expect(html).not.toContain(TATTOO.direcao.textos!.tituloBloco);
    expect((html.match(/class="pk-check"/g) ?? []).length).toBe(5);
    expect(html).toContain(TATTOO.direcao.apresentacao);
    expect(html).toContain("pk-peca-nota");
  });
  it("controles e formato Unicode (RLO, zero-width) saem do resumo da lente", () => {
    const r = resumirPecaSemSite('<div data-peca="links"><h1>Lu&#x202E;na&#8203;r</h1></div>');
    expect(r).toContain("Título: Lunar");
  });
  it("rótulo de contato não presume equipe", () => {
    expect(JSON.stringify(LIMITES_SEM_SITE.segmentos)).not.toContain("conosco");
  });
});
