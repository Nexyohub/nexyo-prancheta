import { describe, expect, it } from "vitest";
import { lerMaterial, montarMaterial, unidadesDaBio, type Material } from "./material";
import { validarTravas, type PecasEscritas } from "./escrito";
import { lerEscrito, motivoDoFormato } from "./prancheta.daemon";

/**
 * Material real de produção (1ª rodada do piloto, 25/11 05h40): 6 de 10 pacotes foram a `revisar_humano`. As bios vêm
 * do scraper numa linha só, cortadas com "...", com emoji como marcador, "|" como separador e @handle. Os 6 cadastros
 * abaixo são os gravados em `hub_pacotes.material` (nome de pessoa e @ de marca anonimizados).
 *
 * Decisão (unidade da bio): na bio, quebra de linha, "|", "•", "·" e o emoji usado como marcador separam unidades, e cada
 * unidade é uma "frase" citável inteira. Unidade que termina em reticências é fragmento cortado (sai). Unidade com
 * @handle ou endereço é contato (sai). A mesma limpeza vale para o que a IA vê e para o que a trava confere.
 */

const lead = (nome: string, segmento: string, bio: string, site_url: string) => ({ nome, segmento, bio, site_url, site_tipo: "proprio", cidade: null, uf: null });
const sem = { siteDoLead: null, necessidades: [], concorrentes: [] };

export const REAIS = {
  d8457a0b: montarMaterial({ lead: lead("Advogado Trabalhista", "advocacia", "🛡️Direito do Trabalho para gestores e RH/DP ⚖️Mestre em Direito | OAB/PR ...", "querobolsa.com.br"), ...sem }),
  "047ed082": montarMaterial({ lead: lead("Mentoria", "infoprodutor", "⚫️ A maior ... CURSO ONLINE PRF De R$ 997,00 por R$ 598,20 Ou 12x de R$ 59,72 ...", "amentoriaonline.com"), ...sem }),
  "7099540f": montarMaterial({ lead: lead("Zöe Filmes", "produtoras", "Direção Criativa & Audiovisual Branded content, storytelling e conteúdo para TV, publicidade e lifestyle. Rio de Janeiro", "cnpjcheck.com.br"), ...sem }),
  "4361ee38": montarMaterial({ lead: lead("Produção De Video 🎥", "produtoras", "Produção de Vídeo e Foto Gerenciamento de Mídia Social Marketing & Comunicação", "threads.com"), ...sem }),
  "23bd79c0": montarMaterial({ lead: lead("Fulana Exemplo / curso de penteados", "infoprodutor", "Education. Especialista em penteados +10 anos | +7 mil alunos expert @marcaexemplo Curso Online + Presencial |VIP em Maceió ...", "threads.com"), ...sem }),
  b2cfbd46: montarMaterial({
    lead: lead("Operação Concursos", "infoprodutor", "Black ... Aproveite 40% DE DESCONTO POR TEMPO LIMITADO no Curso Online PRF ou na Mentoria em ...", "operacaoconcursos.com"),
    siteDoLead: { fonte: "https://operacaoconcursos.com/", secoes: [{ paragrafos: ["Uma assinatura. Todos os cursos.", "Tudo o que você precisa para estudar, do primeiro dia até a prova."] }] },
    necessidades: [{ tipo: "site_falha", titulo: "Não encontramos link de WhatsApp na página", evidencia: "não há nenhum link que abra o WhatsApp no código que o site nos entregou", fonte: "https://operacaoconcursos.com/", gravidade: 1 }],
    concorrentes: [],
  }),
} satisfies Record<string, Material>;

/** Um escrito mínimo (sem site do lead): herói com o nome, sobre e relatório com as frases dadas, demo de orçamento. */
function escrito(m: Material, frases: string[], titulo = m.empresa, proposta = `Proposta para ${m.empresa}`): PecasEscritas {
  const F = frases.map((f) => ({ frase: f, citacao: f }));
  return {
    proposta: { titulo: proposta, diagnostico: [], escopo: [{ nome: "Site novo", entregaveis: [{ frase: "Página inicial", citacao: null }] }] },
    relatorio: { resumo: F.slice(0, 1) },
    site: { secoes: [{ tipo: "hero", titulo }, { tipo: "sobre", titulo: "Sobre nós", texto: F }], cta: { rotulo: "Fale conosco" } },
    demo: { tipo: "sistema_orcamento", necessidade: { tipo: "sistema", titulo: "Orçamento online", evidencia: null, fonte: null, gravidade: 2 }, ilustrativo: true, campos: ["Nome"], andamento: ["Pedido recebido", "Em análise"] },
  } as PecasEscritas;
}
const motivos = (x: unknown, m: Material) => { const r = validarTravas(x, m); return r.ok ? "" : r.motivos.join(" | "); };

describe("limpeza do material real antes da IA", () => {
  it("a bio vira unidades: emoji, | e reticências separam; fragmento cortado e @handle saem", () => {
    expect(REAIS.d8457a0b.bio).toBe("Direito do Trabalho para gestores e RH/DP\nMestre em Direito");
    expect(REAIS["23bd79c0"].bio).toBe("Education. Especialista em penteados +10 anos");
    expect(REAIS["7099540f"].bio).toBe("Direção Criativa & Audiovisual Branded content, storytelling e conteúdo para TV, publicidade e lifestyle. Rio de Janeiro");
    expect(REAIS["4361ee38"].bio).toBe("Produção de Vídeo e Foto Gerenciamento de Mídia Social Marketing & Comunicação");
  });
  it("bio só de preço cortado e de oferta cortada não deixa nada citável (vai certo para revisar_humano)", () => {
    expect(REAIS["047ed082"].bio).toBeNull();
    expect(REAIS.b2cfbd46.bio).toBeNull();
  });
  it("o nome exibido é o do cadastro sem emoji; o ö fica", () => {
    expect(REAIS["4361ee38"].empresa).toBe("Produção De Video");
    expect(REAIS["4361ee38"].cadastro.nome).toBe("Produção De Video");
    expect(REAIS["7099540f"].empresa).toBe("Zöe Filmes");
  });
  it("URL também é contato e sai; separadores · e • também cortam", () => {
    expect(unidadesDaBio("Fotografia de casamento • Ensaios externos · agenda em site.com.br/agenda")).toEqual(["Fotografia de casamento", "Ensaios externos"]);
    expect(unidadesDaBio("Obras comerciais... somente com contrato")).toEqual(["Obras comerciais... somente com contrato"]);
  });
  it("telefone partido entre unidades: a bio sai inteira (como antes)", () => {
    expect(unidadesDaBio("Orçamentos (47) 99999 | 0000 pelo WhatsApp")).toEqual([]);
    expect(unidadesDaBio("Bancadas em pedra.\nOrçamento: (47) 99999-0000")).toEqual([]);
  });
  it("é idempotente: o material gravado, relido, dá a mesma bio e o mesmo nome", () => {
    for (const m of Object.values(REAIS)) {
      const de = lerMaterial(JSON.parse(JSON.stringify(m)))!;
      expect(de.bio).toBe(m.bio);
      expect(de.empresa).toBe(m.empresa);
    }
  });
});

describe("os motivos do log reproduzidos: agora passam pelo jeito certo, e as travas seguem fechadas", () => {
  it("d8457a0b: cada unidade da bio é citável inteira; a bio colada sem o | continua reprovando", () => {
    const m = REAIS.d8457a0b;
    expect(motivos(escrito(m, ["Direito do Trabalho para gestores e RH/DP.", "Mestre em Direito."]), m)).toBe("");
    expect(motivos(escrito(m, ["Direito do Trabalho para gestores e RH/DP Mestre em Direito OAB/PR."]), m)).toMatch(/não está literal/);
    expect(motivos(escrito(m, ["OAB/PR."]), m)).toMatch(/pelo menos 2 palavras|não está literal/);
  });
  it("23bd79c0: a unidade com algarismo passa inteira; a de @ e a cortada não", () => {
    const m = REAIS["23bd79c0"];
    expect(motivos(escrito(m, ["Especialista em penteados +10 anos."]), m)).toBe("");
    expect(motivos(escrito(m, ["Curso Online + Presencial."]), m)).toMatch(/não está literal/);
    expect(motivos(escrito(m, ["VIP em Maceió."]), m)).toMatch(/não está literal/);
    expect(motivos(escrito(m, ["Education."]), m)).toMatch(/pelo menos 2 palavras/);
  });
  it("7099540f: o título do herói igual ao nome (com ö) passa; outro nome não", () => {
    const m = REAIS["7099540f"];
    const f = ["Direção Criativa & Audiovisual Branded content, storytelling e conteúdo para TV, publicidade e lifestyle."];
    expect(motivos(escrito(m, f), m)).toBe("");
    expect(motivos(escrito(m, f, "Zoe Filmes"), m)).toMatch(/título do herói/);
    expect(motivos(escrito(m, f, "Zöe Produções"), m)).toMatch(/título do herói/);
    // só as letras do nome entram no alfabeto: outra letra estrangeira segue fora
    expect(motivos(escrito(m, f, m.empresa, "Proposta para Zöe Filmes ñ"), m)).toMatch(/U\+00F1/);
  });
  it("4361ee38: o nome limpo vai à proposta e ao herói; emoji escrito pela IA segue reprovando", () => {
    const m = REAIS["4361ee38"];
    const f = ["Produção de Vídeo e Foto Gerenciamento de Mídia Social Marketing & Comunicação."];
    expect(motivos(escrito(m, f), m)).toBe("");
    expect(motivos(escrito(m, f, "Produção De Video 🎥", "Proposta para Produção De Video 🎥"), m)).toMatch(/U\+1F3A5/);
  });
  it("047ed082: sem nada citável, nenhuma frase passa (o certo é revisar_humano)", () => {
    const m = REAIS["047ed082"];
    expect(motivos(escrito(m, ["A maior."]), m)).toMatch(/não está literal|pelo menos 2/);
    expect(motivos(escrito(m, ["Curso online PRF."]), m)).toMatch(/não está literal/);
  });
});

describe("formato do escrito: JSON em cerca, texto em volta, ou não-objeto", () => {
  const json = JSON.stringify({ a: 1 });
  it("lê o JSON de dentro da cerca mesmo com chave em texto fora dela", () => {
    expect(lerEscrito("Segue o {escrito}:\n```json\n" + json + "\n```\nObs.: {nada}")).toEqual({ a: 1 });
    expect(lerEscrito("Aqui está:\n" + json)).toEqual({ a: 1 });
  });
  it("sem objeto JSON, o motivo diz o que veio, sem citar a resposta", () => {
    expect(motivoDoFormato("Não consigo escrever: o material não tem frase citável.")).toMatch(/não trouxe JSON/);
    expect(motivoDoFormato("[1,2]")).toMatch(/não é um objeto/);
    expect(motivoDoFormato('{"proposta": ')).toMatch(/JSON inválido|não trouxe JSON/);
  });
});
