import { describe, expect, it, vi } from "vitest";
import { EXEMPLOS_SEM_SITE, pecasDoExemplo } from "./exemplos-sem-site";
import { LIMITES_SEM_SITE, materialDaBio, unidadesCitaveisDaBio, validarDirecaoSemSite, type ConteudoDaDirecaoSemSite } from "./validar-direcao-sem-site.rota";
import { montarPedidoSemSite } from "./direcao-sem-site";
import { pranchetaSemSite } from "./sem-site.daemon";

// 25/11, decisão do dono ("Sem versão magra") e régua B da coordenação: a página sem site só fica pronta com a apresentação
// (1 frase citável de 20 a 160) + pelo menos 3 OUTRAS frases citáveis no bloco, somando pelo menos 200 caracteres.
// Abaixo disso: `refazer` sem chamar a IA, motivo "material insuficiente"; com o perfil já lido, o banco pula o lead (sem_material, 0124).

const [TATTOO] = EXEMPLOS_SEM_SITE;
const ctx = (e = TATTOO, leitura = true) => ({ segmento: e.lead.segmento, leitura: leitura ? { nome: e.lead.nome, bio: e.lead.bio } : null });
const com = (mud: Partial<ConteudoDaDirecaoSemSite>) => ({ ...TATTOO.direcao, ...mud });
const motivos = (r: ReturnType<typeof validarDirecaoSemSite>) => (r.ok ? "" : r.motivos.join(" | "));

// Bios LIMPAS reais do lote de 25/11 (sem nome, @, número ou contato): a mais pobre e a que mais se aproxima da régua.
const ABAIXO = "Escola de ¦ A formação aborda estratégias de patrocínio, ativação de marca e branded content, além ¦"; // d0aedca4
const PERTO = "Reel creator. A vida passa por nossas lentes. | Vídeo institucional | Campanhas Políticas | Ensaios Fotográficos ¦"; // 69b2255a

describe("a régua B vem do arquivo de limites", () => {
  it("3 outras frases e 200 caracteres", () => {
    expect(LIMITES_SEM_SITE.riquezaOutrasFrases).toBe(3);
    expect(LIMITES_SEM_SITE.riquezaCaracteres).toBe(200);
  });
});

describe("materialDaBio: a bio tem material para uma página rica?", () => {
  it("os 3 exemplos passam (4 frases citáveis, 200 ou mais caracteres)", () => {
    for (const e of EXEMPLOS_SEM_SITE) expect(materialDaBio(e.lead.bio).suficiente, e.chave).toBe(true);
  });
  it("as bios reais do lote ficam abaixo: a mais pobre (0 frases) e a mais perto (4 frases curtas, 82 caracteres)", () => {
    expect(materialDaBio(ABAIXO)).toMatchObject({ suficiente: false, frases: 0, caracteres: 0 });
    expect(unidadesCitaveisDaBio(PERTO)).toHaveLength(4);
    expect(materialDaBio(PERTO)).toMatchObject({ suficiente: false, frases: 4, caracteres: 82 });
  });
  it("4 frases, mas nenhuma de 20+ para a apresentação: insuficiente", () => {
    const b = "Bolos decorados. Doces finos. Caixas de presente. Tortas geladas.";
    expect(unidadesCitaveisDaBio(b)).toHaveLength(4);
    expect(materialDaBio(b).suficiente).toBe(false);
  });
  it("o motivo diz o que falta, com números, e começa por “material insuficiente”", () => {
    const m = materialDaBio(PERTO);
    expect(m.motivo).toMatch(/^material insuficiente: /);
    expect(m.motivo).toContain("4 frases citáveis");
    expect(m.motivo).toContain("82 caracteres");
    expect(m.motivo).toContain("200");
  });
});

describe("materialDaBio mede o MELHOR caso que o validador aceita (revisão Sonnet 9b2a1882)", () => {
  it("10 frases curtas somam 250, mas a melhor direção (apresentação + 4) não chega a 200: insuficiente", () => {
    const b = ["Bolos decorados para festas.", "Doces finos de chocolate belga.", "Caixas de presente sob encomenda.", "Tortas geladas de frutas vermelhas.", "Brigadeiros gourmet em vários sabores.", "Bem-casados para casamentos.", "Cupcakes coloridos e recheados.", "Biscoitos amanteigados da vovó.", "Pães de mel com doce de leite.", "Pudins cremosos de leite condensado."].join(" ");
    const u = unidadesCitaveisDaBio(b);
    expect(u.length).toBe(10);
    expect(u.reduce((s, f) => s + f.length, 0)).toBeGreaterThanOrEqual(200);
    expect([...u].sort((x, y) => y.length - x.length).slice(0, 5).reduce((s, f) => s + f.length, 0)).toBeLessThan(200);
    expect(materialDaBio(b).suficiente).toBe(false);
  });
  it("frases iguais a menos de pontuação e caixa contam uma vez (o validador as acusa de repetidas)", () => {
    const base = "Estúdio de tatuagem autoral em Florianópolis, com hora marcada.";
    const b = [base, "Traço fino e blackwork com desenho exclusivo.", "Traço fino e blackwork com desenho exclusivo!", "TRAÇO FINO E BLACKWORK COM DESENHO EXCLUSIVO.", "Cada projeto é desenhado junto com o cliente, do esboço à pele."].join(" ");
    expect(materialDaBio(b)).toMatchObject({ suficiente: false, frases: 3 });
  });
});

describe("o validador cobra a régua só na geração (com a leitura da bio)", () => {
  it("os 3 exemplos passam nas duas formas", () => {
    for (const e of EXEMPLOS_SEM_SITE) {
      expect(validarDirecaoSemSite(e.direcao, ctx(e)).ok, e.chave).toBe(true);
      expect(validarDirecaoSemSite(e.direcao, ctx(e, false)).ok, e.chave).toBe(true);
    }
  });
  it("apresentação vazia reprova (a página rica tem apresentação)", () => {
    expect(motivos(validarDirecaoSemSite(com({ apresentacao: "" }), ctx()))).toContain("apresentação vazia");
  });
  it("menos de 3 frases no bloco reprova", () => {
    expect(motivos(validarDirecaoSemSite(com({ citacoes: TATTOO.direcao.citacoes.slice(0, 2) }), ctx()))).toContain("pelo menos 3 frases");
  });
  it("a página (sem a leitura) NÃO cobra a régua: link já enviado e /links continuam no ar (revisão Sonnet 9b2a1882)", () => {
    for (const d of [com({ apresentacao: "" }), com({ citacoes: TATTOO.direcao.citacoes.slice(0, 1) }), com({ citacoes: [] })]) {
      expect(validarDirecaoSemSite(d, ctx(TATTOO, false)).ok).toBe(true);
    }
  });
  it("a apresentação repetida no bloco não conta: reprova", () => {
    const c = [TATTOO.direcao.apresentacao, ...TATTOO.direcao.citacoes.slice(0, 2)];
    expect(motivos(validarDirecaoSemSite(com({ citacoes: c }), ctx()))).toContain("repete a apresentação");
  });
  it("menos de 200 caracteres somados reprova", () => {
    const b = "Estúdio de tatuagem autoral. Traço fino em preto. Blackwork de linha. Hora marcada sempre.";
    const curta = { ...TATTOO.direcao, apresentacao: "Estúdio de tatuagem autoral.", citacoes: ["Traço fino em preto.", "Blackwork de linha.", "Hora marcada sempre."] };
    expect(motivos(validarDirecaoSemSite(curta, { segmento: TATTOO.lead.segmento, leitura: { nome: "x", bio: b } }))).toContain("a régua de riqueza pede 200");
  });
  it("com a leitura, bio abaixo da régua reprova por material insuficiente", () => {
    const r = validarDirecaoSemSite(com({}), { segmento: "servicos", leitura: { nome: "x", bio: PERTO } });
    expect(motivos(r)).toContain("material insuficiente");
  });
});

describe("o daemon: abaixo da régua não chama a IA (o lead é pulado como sem_material)", () => {
  const rodar = async (bio: string) => {
    const ia = vi.fn(async () => "{}");
    const r = await pranchetaSemSite({ pecas: pecasDoExemplo(TATTOO, false), nome: TATTOO.lead.nome, segmento: "servicos", bio, faixa: null }, { ia, css: "" });
    return { r, ia };
  };
  it("a mais pobre e a mais perto: refazer, 0 chamadas, motivo “material insuficiente”", async () => {
    for (const bio of [ABAIXO, PERTO]) {
      const { r, ia } = await rodar(bio);
      expect(r.estado).toBe("refazer");
      expect(r.chamadasIa).toBe(0);
      expect(ia).not.toHaveBeenCalled();
      expect(r.motivo).toMatch(/^material insuficiente: /);
    }
  });
  it("bio que passa a régua chama a IA", async () => {
    const { ia } = await rodar(TATTOO.lead.bio);
    expect(ia).toHaveBeenCalled();
  });
});

describe("o pedido à IA", () => {
  it("pede a apresentação obrigatória e 3 a 4 frases no bloco, sem repetir a apresentação", () => {
    const p = montarPedidoSemSite({ nome: TATTOO.lead.nome, segmento: "servicos", bio: TATTOO.lead.bio, faixa: null, linkNaBio: true, estadoDosItens: {} }, []);
    expect(p).toContain("de 3 a 4 frases");
    expect(p).toMatch(/diferentes da apresentação/);
    expect(p).toMatch(/apresentacao: .*obrigatória/);
  });
});
