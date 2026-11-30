import { describe, expect, it, vi } from "vitest";
import { EXEMPLOS_SEM_SITE, pecasDoExemplo } from "./exemplos-sem-site";
import { citaveisDaLeitura, lerDirecaoSemSite, materialDaBio, validarDirecaoSemSite } from "./validar-direcao-sem-site.rota";
import { montarPedidoSemSite } from "./direcao-sem-site";
import { montarPromptSemSite } from "./revisao-sem-site";
import { pranchetaSemSite } from "./sem-site.daemon";
import type { FraseDoPerfil } from "./perfil-instagram";
import { renderizarPecasSemSite } from "./documentos-sem-site.daemon";

// 25/11, coordenação: a régua B conta a bio, a bio inteira do perfil e as legendas filtradas. Cada frase guarda a fonte;
// a apresentação só sai da bio (snippet ou inteira); o bloco pode citar legenda, e a página diz que veio de um post.
// Todo texto aqui é FICTÍCIO.

const [TATTOO] = EXEMPLOS_SEM_SITE;
const BIO = "Estúdio criativo de filmes em São Paulo ..."; // snippet cortado: 0 frases citáveis? (a última unidade acaba em reticências)
const PERFIL: FraseDoPerfil[] = [
  { texto: "Estúdio criativo de filmes publicitários em São Paulo.", fonte: "bio_inteira" },
  { texto: "Nosso novo filme para a marca de cosméticos já está no ar.", fonte: "legenda", post: "AAA111" },
  { texto: "Orgulho enorme de fazer parte dessa história.", fonte: "legenda", post: "AAA111" },
  { texto: "Filmamos tudo em película, do jeito antigo, com equipe pequena.", fonte: "legenda", post: "BBB222" },
  { texto: "Cada projeto nasce de uma conversa longa com quem vai aparecer na tela.", fonte: "legenda", post: "CCC333" },
];
const leitura = (perfil: FraseDoPerfil[] | null = PERFIL) => ({ nome: "Estúdio Fictício", bio: BIO, perfil });
const DIRECAO = {
  ...TATTOO.direcao,
  apresentacao: "Estúdio criativo de filmes publicitários em São Paulo.",
  citacoes: [PERFIL[1].texto, PERFIL[3].texto, PERFIL[4].texto],
};
const ctx = (l: ReturnType<typeof leitura> | null = leitura()) => ({ segmento: TATTOO.lead.segmento, leitura: l });
const motivos = (r: ReturnType<typeof validarDirecaoSemSite>) => (r.ok ? "" : r.motivos.join(" | "));

describe("citaveisDaLeitura: bio, bio inteira e legendas, cada uma com a fonte", () => {
  it("junta sem repetir, a bio do snippet primeiro", () => {
    const c = citaveisDaLeitura({ bio: "Filmes autorais com equipe pequena.", perfil: [{ texto: "Filmes autorais com equipe pequena!", fonte: "bio_inteira" }, PERFIL[2]] });
    expect(c).toEqual([{ texto: "Filmes autorais com equipe pequena.", fonte: "bio" }, { texto: PERFIL[2].texto, fonte: "legenda", post: "AAA111" }]);
  });
  it("frase do perfil que não é citável por si só não entra (defesa: o banco pode ter lixo)", () => {
    expect(citaveisDaLeitura({ bio: null, perfil: [{ texto: "DIRETOR: Fulano", fonte: "legenda", post: "A" }, { texto: "Ligue 11 99999-0000.", fonte: "legenda", post: "A" }] })).toEqual([]);
  });
});

describe("materialDaBio com o perfil (régua B)", () => {
  it("só a bio do snippet: insuficiente; com a bio inteira e as legendas: suficiente", () => {
    expect(materialDaBio(BIO).suficiente).toBe(false);
    expect(materialDaBio(BIO, PERFIL).suficiente).toBe(true);
  });
  it("a apresentação não sai de legenda: perfil só com legendas não tem apresentação, então é insuficiente", () => {
    expect(materialDaBio(null, PERFIL.slice(1)).suficiente).toBe(false);
  });
  it("o motivo continua começando por “material insuficiente” e diz que contou o perfil", () => {
    const m = materialDaBio(BIO, PERFIL.slice(0, 2));
    expect(m.suficiente).toBe(false);
    expect(m.motivo).toMatch(/^material insuficiente: a bio e o perfil têm /);
  });
});

describe("o validador com o perfil", () => {
  it("aprova citação de legenda e guarda a fonte de cada frase do bloco", () => {
    const r = validarDirecaoSemSite(DIRECAO, ctx());
    expect(motivos(r)).toBe("");
    expect(r.ok && r.direcao.fontes).toEqual(["post", "post", "post"]);
  });
  it("sem o perfil na leitura, a mesma direção reprova (a frase não está na bio)", () => {
    expect(motivos(validarDirecaoSemSite(DIRECAO, ctx(leitura(null))))).toContain("não é uma das frases citáveis");
  });
  it("apresentação tirada de legenda reprova", () => {
    const d = { ...DIRECAO, apresentacao: PERFIL[4].texto, citacoes: [PERFIL[0].texto, PERFIL[1].texto, PERFIL[3].texto] };
    expect(motivos(validarDirecaoSemSite(d, ctx()))).toContain("apresentação não é uma das frases citáveis da bio");
  });
  it("a fonte é calculada pela rota: a que veio da IA é ignorada", () => {
    const r = validarDirecaoSemSite({ ...DIRECAO, fontes: ["bio", "bio", "bio"] }, ctx());
    expect(r.ok && r.direcao.fontes).toEqual(["post", "post", "post"]);
  });
  it("bloco misto: frase da bio inteira vira “bio”", () => {
    const extra: FraseDoPerfil = { texto: "Direção e produção de filmes autorais.", fonte: "bio_inteira" };
    const d = { ...DIRECAO, citacoes: [extra.texto, PERFIL[1].texto, PERFIL[3].texto, PERFIL[4].texto] };
    const r = validarDirecaoSemSite(d, ctx(leitura([...PERFIL, extra])));
    expect(motivos(r)).toBe("");
    expect(r.ok && r.direcao.fontes).toEqual(["bio", "post", "post", "post"]);
  });
});

describe("a página lê a fonte gravada", () => {
  const gravada = (fontes: unknown) => ({ ...pecasDoExemplo(TATTOO), direcao: { origem: "prancheta", ...TATTOO.direcao, fontes } });
  it("fontes válidas (mesmo tamanho do bloco, “bio” ou “post”) passam; ausentes também (páginas antigas)", () => {
    expect(lerDirecaoSemSite(gravada(TATTOO.direcao.citacoes.map(() => "post")))?.fontes).toEqual(TATTOO.direcao.citacoes.map(() => "post"));
    expect(lerDirecaoSemSite(pecasDoExemplo(TATTOO))?.fontes).toBeUndefined();
  });
  it("fontes fora do formato: a página não serve (404)", () => {
    for (const f of [["post"], TATTOO.direcao.citacoes.map(() => "legenda"), "post", [1, 2, 3]]) expect(lerDirecaoSemSite(gravada(f)), JSON.stringify(f)).toBeNull();
  });
});

describe("os pedidos à IA levam a fonte", () => {
  const fatos = { nome: "Estúdio Fictício", segmento: "servicos", bio: BIO, faixa: null, linkNaBio: false, estadoDosItens: {}, perfil: PERFIL };
  it("direção: a apresentação só das frases da bio; o bloco de todas, com a fonte de cada uma", () => {
    const p = montarPedidoSemSite(fatos, []);
    expect(p).toContain(`Frases para a apresentação (só da bio): "${PERFIL[0].texto}"`);
    expect(p).toContain(`"${PERFIL[1].texto}" (legenda de um post)`);
    expect(p).toContain(`"${PERFIL[0].texto}" (bio)`);
  });
  it("revisão: a fidelidade julga se a frase de legenda é dita PELO lead sobre si ou sobre o trabalho dele", () => {
    const r = validarDirecaoSemSite(DIRECAO, ctx());
    if (!r.ok) throw new Error("direção do teste inválida");
    const p = montarPromptSemSite({ presenca: "<main></main>", links: "<main></main>" }, r.direcao, { nome: "Estúdio Fictício", segmento: "servicos", bio: BIO, faixa: null, perfil: PERFIL },
      { seguranca: { ok: true, motivo: "" }, contato: { ok: true, motivo: "" }, preco: { ok: true, motivo: "" }, contraste: { ok: true, motivo: "" } });
    expect(p).toContain(`"${PERFIL[1].texto}" (legenda de um post)`);
    expect(p).toMatch(/dita pelo próprio lead sobre si ou sobre o trabalho dele/);
    expect(p).toMatch(/elogio a outra pessoa|crédito de equipe/);
  });
});

describe("o daemon com o perfil", () => {
  it("bio magra + perfil rico: chama a IA (a régua conta o perfil)", async () => {
    const ia = vi.fn(async () => "{}");
    await pranchetaSemSite({ pecas: pecasDoExemplo(TATTOO, false), nome: "Estúdio Fictício", segmento: "servicos", bio: BIO, faixa: null, perfil: PERFIL }, { ia, css: "" });
    expect(ia).toHaveBeenCalled();
  });
  it("bio magra sem perfil: refazer sem IA, como antes", async () => {
    const ia = vi.fn(async () => "{}");
    const r = await pranchetaSemSite({ pecas: pecasDoExemplo(TATTOO, false), nome: "Estúdio Fictício", segmento: "servicos", bio: BIO, faixa: null }, { ia, css: "" });
    expect(ia).not.toHaveBeenCalled();
    expect(r.motivo).toMatch(/^material insuficiente/);
  });
});

describe("a página mostra de onde veio a frase", () => {
  it("bloco com frase de post: o título e a marca de post são os escritos pela IA", () => {
    const r = validarDirecaoSemSite(DIRECAO, ctx());
    if (!r.ok) throw new Error("direção do teste inválida");
    const { presenca } = renderizarPecasSemSite({ ...pecasDoExemplo(TATTOO, false), direcao: r.direcao }, "");
    expect(presenca).toContain(TATTOO.direcao.textos!.tituloBloco);
    expect(presenca.match(/pk-bio-diz-fonte/g)?.length).toBe(3);
    expect(presenca).toContain(TATTOO.direcao.textos!.marcaPost);
    expect(presenca).toContain("em posts públicos");
  });
  it("bloco só da bio: sem marca de post", () => {
    const { presenca } = renderizarPecasSemSite(pecasDoExemplo(TATTOO), "");
    expect(presenca).toContain(TATTOO.direcao.textos!.tituloBloco);
    expect(presenca).not.toContain("em posts públicos");
    expect(presenca).not.toContain("pk-bio-diz-fonte");
  });
});
