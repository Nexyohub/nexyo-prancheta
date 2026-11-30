import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LinksPagina } from "@/app/p/[token]/links/LinksPagina";
import { PresencaPagina } from "@/app/p/[token]/presenca/PresencaPagina";
import { atenderSemSite, type FilaSemSite } from "@/lib/agentes/rota-sem-site";
import { EXEMPLOS_SEM_SITE, faixaDoExemplo, pecasDoExemplo } from "./exemplos-sem-site";
import { frasesDaLegenda } from "./perfil-instagram";
import { citaveisDaLeitura, lerDirecaoSemSite, materialDaBio, validarDirecaoSemSite, type DirecaoSemSite } from "./validar-direcao-sem-site.rota";

// 25/11, dono: "TUDO deve ser IA". Os textos das páginas sem site são escritos pela IA (`direcao.textos`); o código só confere
// e nunca escolhe nem completa. As páginas gravadas antes (com `rotulos` de lista fechada) seguem abrindo. Mais os 2 BAIXOs da
// revisão da régua B (8dfbcd58) e os achados da revisão do perfil (c5b5d43e). Tudo FICTÍCIO.

const [TATTOO] = EXEMPLOS_SEM_SITE;
const ctx = { segmento: TATTOO.lead.segmento, leitura: { nome: TATTOO.lead.nome, bio: TATTOO.lead.bio } };
const T = TATTOO.direcao.textos!;
const com = (textos: unknown) => ({ ...TATTOO.direcao, textos });
const motivos = (x: unknown, c: Parameters<typeof validarDirecaoSemSite>[1] = ctx) => {
  const r = validarDirecaoSemSite(x, c);
  return r.ok ? "" : r.motivos.join(" | ");
};
const ANTIGOS = { tituloPresenca: "Como o perfil se apresenta hoje", botaoInstagram: "Ver no Instagram", botaoContato: "Enviar mensagem", botaoServicos: "Saiba mais" };

describe("textos da IA: o código confere, nunca completa", () => {
  it("cada campo que falta reprova a direção (nenhum texto de reserva)", () => {
    for (const k of Object.keys(T)) {
      const { [k as keyof typeof T]: _fora, ...sem } = T;
      expect(motivos(com(sem)), k).toContain("textos");
    }
    for (const k of Object.keys(T.itens)) {
      const { [k as keyof typeof T.itens]: _f, ...sem } = T.itens;
      expect(motivos(com({ ...T, itens: sem })), k).toContain("textos.itens precisa");
    }
    expect(motivos(com(undefined))).toContain("textos ausente");
  });

  it("tamanho, caixa alta, separador da bio, alfabeto e travas reprovam", () => {
    const casos: [Partial<typeof T>, string][] = [
      [{ titulo: "Oi" }, "textos.titulo com 2 caracteres"],
      [{ titulo: "x".repeat(71) }, "textos.titulo com 71"],
      [{ subtitulo: "O PERFIL DO ESTÚDIO, ITEM POR ITEM, SEM ENTRAR NO NEGÓCIO" }, "caixa alta"],
      [{ tituloBloco: "Nas palavras ¦ do estúdio" }, "separador"],
      [{ marcaPost: "дe um post" }, "alfabeto"],
      [{ titulo: "O melhor estúdio da cidade" }, "depoimento"],
      [{ subtitulo: "Três motivos para o estúdio crescer no Instagram este ano." }, "número"],
      [{ subtitulo: "Fale com o estúdio em tracovivo.link e veja a agenda." }, "endereço"],
      [{ titulo: "O site novo do estúdio, pronto" }, "site novo"],
    ];
    for (const [mudanca, parte] of casos) expect(motivos(com({ ...T, ...mudanca })), JSON.stringify(mudanca)).toContain(parte);
  });

  it("o nome de cada item e o botão ligado falam do que foi medido", () => {
    const itens: [keyof typeof T.itens, string][] = [["site", "Endereço próprio"], ["link_na_bio", "Atalho na bio"], ["whatsapp", "Contato direto"], ["email", "Correio"], ["seguidores", "Comunidade"]];
    for (const [k, v] of itens) expect(motivos(com({ ...T, itens: { ...T.itens, [k]: v } })), k).toContain(`textos.itens.${k} não fala do item medido`);
    expect(motivos(com({ ...T, botoes: { ...T.botoes, instagram: "Ver os trabalhos" } }))).toContain("textos.botoes.instagram não fala");
    expect(motivos(com({ ...T, botoes: { ...T.botoes, contato: "Ver a agenda" } }))).toContain("textos.botoes.contato não fala");
    // o botão de serviços é livre (a revisora julga se presume o que o lead faz)
    expect(motivos(com({ ...T, botoes: { ...T.botoes, servicos: "Ver os desenhos do estúdio" } }))).toBe("");
  });

  it("direção nova com `rotulos` (formato antigo) reprova; na página, a antiga abre e a sem textos nem rótulos não", () => {
    const { textos: _t, ...semTextos } = TATTOO.direcao;
    expect(motivos({ ...TATTOO.direcao, rotulos: ANTIGOS })).toContain("rotulos é o formato antigo");
    expect(motivos({ ...semTextos, rotulos: ANTIGOS })).toContain("textos ausente");
    const pagina = { segmento: null, leitura: null };
    expect(motivos({ ...semTextos, rotulos: ANTIGOS }, pagina)).toBe("");
    expect(motivos(semTextos, pagina)).toContain("não tem textos");
    expect(motivos({ ...TATTOO.direcao, rotulos: ANTIGOS }, pagina)).toContain("ao mesmo tempo");
  });

  it("a página usa os textos da IA; a gravada antes de 25/11 mostra os textos de então", () => {
    const p = pecasDoExemplo(TATTOO);
    const nova = lerDirecaoSemSite(p)!;
    const html = renderToStaticMarkup(PresencaPagina({ presenca: p.presenca, direcao: nova }));
    for (const v of [T.titulo, T.subtitulo, T.tituloBloco, ...Object.values(T.itens)]) expect(html, v).toContain(v.replace(/&/g, "&amp;"));
    expect(html).not.toContain("O que encontramos na bio");
    const links = renderToStaticMarkup(LinksPagina({ pagina: p.links, direcao: nova }));
    for (const v of Object.values(T.botoes)) expect(links, v).toContain(v);

    const { textos: _t, ...semTextos } = TATTOO.direcao;
    const antiga = lerDirecaoSemSite({ ...p, direcao: { origem: "prancheta", ...semTextos, rotulos: ANTIGOS } }) as DirecaoSemSite;
    expect(antiga).not.toBeNull();
    const h2 = renderToStaticMarkup(PresencaPagina({ presenca: p.presenca, direcao: antiga }));
    for (const v of [ANTIGOS.tituloPresenca, "O que encontramos na bio", "Site próprio", "O que a bio diz"]) expect(h2, v).toContain(v);
    const l2 = renderToStaticMarkup(LinksPagina({ pagina: p.links, direcao: antiga }));
    for (const v of [ANTIGOS.botaoInstagram, ANTIGOS.botaoContato, ANTIGOS.botaoServicos]) expect(l2, v).toContain(v);
  });

  it("a faixa de seguidores e o estado medido continuam do código", () => {
    const p = pecasDoExemplo(TATTOO);
    const html = renderToStaticMarkup(PresencaPagina({ presenca: p.presenca, direcao: lerDirecaoSemSite(p)! }));
    expect(html).toContain(faixaDoExemplo(TATTOO)!);
    expect(html).toMatch(/Identificado|Não identificado/);
  });
});

describe("os 2 BAIXOs da revisão da régua B (8dfbcd58)", () => {
  it("variantes da mesma frase contam uma vez e fica a MAIOR; frase da bio nunca vira legenda", () => {
    const c = citaveisDaLeitura({ bio: "Estúdio de filmes em São Paulo", perfil: [{ texto: "Estúdio de filmes em São Paulo.", fonte: "bio_inteira" }] });
    expect(c).toEqual([{ texto: "Estúdio de filmes em São Paulo.", fonte: "bio_inteira" }]);
    const d = citaveisDaLeitura({ bio: "Estúdio de filmes em São Paulo", perfil: [{ texto: "Estúdio de filmes em São Paulo!", fonte: "legenda", post: "AAA" }] });
    expect(d).toEqual([{ texto: "Estúdio de filmes em São Paulo", fonte: "bio" }]);
  });
  it("a fronteira de 199 contra 200 caracteres: a variante com ponto (a maior) é a que conta, venha antes ou depois", () => {
    const outras = ["Cada projeto nasce de uma conversa longa com quem aparece.", "Filmamos com equipe pequena e muito cuidado.", "Trabalhamos com marcas que gostam de calma."];
    const apres = "Estúdio de filmes publicitários em São Paulo e Niterói";
    expect([apres, ...outras].reduce((s, f) => s + f.length, 0)).toBe(199);
    const legendas = outras.map((t, i) => ({ texto: t, fonte: "legenda" as const, post: `P${i}` }));
    // a bio (sem ponto) vem antes da bio inteira (com ponto): antes guardava a 1ª e dava 199, abaixo da régua
    const m = materialDaBio(apres, [{ texto: `${apres}.`, fonte: "bio_inteira" }, ...legendas]);
    expect(m).toMatchObject({ suficiente: true, caracteres: 200 });
    expect(materialDaBio(`${apres}.`, [{ texto: apres, fonte: "bio_inteira" }, ...legendas])).toMatchObject({ suficiente: true, caracteres: 200 });
  });
  it("o motivo mostra o melhor caso, não a soma do material inteiro", () => {
    const frases = Array.from({ length: 8 }, (_, i) => ({ texto: `Uma frase curta do estúdio sobre o trabalho ${"abcdefgh"[i]}.`, fonte: "legenda" as const, post: `P${i}` }));
    const m = materialDaBio(null, frases);
    expect(m.suficiente).toBe(false);
    expect(m.caracteres).toBe(0); // sem apresentação possível (legenda não serve), o melhor caso é zero
    expect(m.motivo).toContain("o melhor caso soma 0 caracteres");
    expect(m.motivo).not.toContain(String(frases.reduce((s, f) => s + f.texto.length, 0)));
  });
});

describe("revisão da Sonnet do c5b5d43e", () => {
  it("M3: crédito sem rótulo e frase sem pontuação final saem; frase que começa com função mas é frase fica", () => {
    expect(frasesDaLegenda("📸 Maria Souza\nDireção Fulano de Tal\nProdução Estúdio X\nProdução de eventos é a nossa paixão.\nFeito com calma e cuidado")).toEqual(["Produção de eventos é a nossa paixão."]);
    expect(frasesDaLegenda("Créditos Fulano.\nph Fulano.\nO sabonete tem pH balanceado e cheiro suave.")).toEqual(["O sabonete tem pH balanceado e cheiro suave."]);
  });
  it("A1: banco sem a migração (a RPC do perfil lança): `ler` responde 200 sem o perfil, como Worker antigo", async () => {
    const linha = { pacote_id: "p", lead_nome: "Estúdio Fictício", segmento: "servicos", bio: TATTOO.lead.bio, faixa: null, demo: pecasDoExemplo(TATTOO, false) as never, tentativa: 1 };
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const f: FilaSemSite = {
      semSiteLer: async () => linha, semSiteSalvar: async () => "ok", semSiteTentar: async () => ({ resultado: "ok", gastas: 1 }),
      perfilLer: async () => { throw new Error("Could not find the function public.hub_lead_perfil_ler (PGRST202)"); },
    };
    const r = await atenderSemSite(f, "11111111-1111-4111-8111-111111111111", { acao: "ler" });
    expect(r.status).toBe(200);
    expect(r.corpo.entrada).toMatchObject({ perfil: null, perfilStatus: "sem_suporte" });
    erro.mockRestore();
  });
});

describe("visual livre (25/11): a IA escolhe, o código confere só se renderiza", () => {
  it("avatar: de 1 a 3 letras, escolhido pela IA; a /links mostra o da IA", () => {
    for (const avatar of ["", "ABCD", "T1", "T V", "@", "дa"]) expect(motivos(com({ ...T, avatar })), avatar).toContain("textos.avatar");
    for (const avatar of ["T", "TV", "Bia"]) expect(motivos(com({ ...T, avatar })), avatar).toBe("");
    const p = pecasDoExemplo(TATTOO);
    expect(renderToStaticMarkup(LinksPagina({ pagina: p.links, direcao: lerDirecaoSemSite(p)! }))).toContain(`aria-hidden="true">${T.avatar}<`);
  });
  it("fonte fora da lista do Hub: o daemon pergunta UMA vez ao Google Fonts; da lista, sem rede", async () => {
    const { fonteNoGoogle } = await import("./direcao-sem-site");
    const fetchFn = vi.fn(async (url: string) => ({ status: url.includes("Familia+Que+Existe") ? 200 : 400 }) as Response);
    expect(await fonteNoGoogle("Syne", fetchFn as never)).toBe(true);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(await fonteNoGoogle("Familia Que Existe", fetchFn as never)).toBe(true);
    expect(await fonteNoGoogle("Familia Que Existe", fetchFn as never)).toBe(true);
    expect(await fonteNoGoogle("Familia Inventada", fetchFn as never)).toBe(false);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(await fonteNoGoogle("Rede Caiu", (async () => { throw new Error("x"); }) as never)).toBe(false);
  });
  it("a direção com fonte que não carrega volta à IA com o motivo (nada de fonte de reserva)", async () => {
    const { direcaoSemSite } = await import("./direcao-sem-site");
    const resposta = JSON.stringify({ ...TATTOO.direcao, visual: { ...TATTOO.direcao.visual, tipografia: { titulo: "Familia Inventada", corpo: "Work Sans" } } });
    const fatos = { nome: TATTOO.lead.nome, segmento: TATTOO.lead.segmento, bio: TATTOO.lead.bio, faixa: faixaDoExemplo(TATTOO), linkNaBio: true };
    const r = await direcaoSemSite(fatos, { ia: async () => resposta, referencias: [], fonteCarrega: async (f) => f !== "Familia Inventada" });
    expect(r).toEqual({ ok: false, motivos: ['visual.tipografia: a família "Familia Inventada" não carrega no Google Fonts (escolha uma família que existe lá)'] });
    const ok = await direcaoSemSite(fatos, { ia: async () => resposta, referencias: [], fonteCarrega: async () => true });
    expect(ok.ok).toBe(true);
  });
});

describe("revisão da Sonnet do 4aa0793b, M3: só o resultado DEFINITIVO da fonte vai ao cache", () => {
  it("rede caída, 429 ou 5xx: não carrega AGORA, mas a próxima conferência pergunta de novo; 400/404 ficam em cache", async () => {
    const { fonteNoGoogle } = await import("./direcao-sem-site");
    for (const [i, falha] of [() => { throw new Error("ECONNRESET"); }, () => ({ status: 429 }), () => ({ status: 503 })].entries()) {
      const familia = `Fonte Instavel ${i}`;
      const fetchFn = vi.fn(async () => falha() as never).mockImplementationOnce(async () => falha() as never);
      expect(await fonteNoGoogle(familia, fetchFn as never)).toBe(false);
      const depois = vi.fn(async () => ({ status: 200 }) as never);
      expect(await fonteNoGoogle(familia, depois as never)).toBe(true);
      expect(depois).toHaveBeenCalledTimes(1);
    }
    const inexistente = vi.fn(async () => ({ status: 400 }) as never);
    expect(await fonteNoGoogle("Fonte Que Nao Existe", inexistente as never)).toBe(false);
    expect(await fonteNoGoogle("Fonte Que Nao Existe", inexistente as never)).toBe(false);
    expect(inexistente).toHaveBeenCalledTimes(1);
  });
});

describe("ensaio de 25/11: o pedido avisa as palavras que a trava de preço pega sem contexto", () => {
  it("cita valor, cara/caro e orçamento, e cada uma dessas palavras de fato reprova o título", async () => {
    const { montarPedidoSemSite } = await import("./direcao-sem-site");
    const { CITA_PRECO } = await import("./validar-direcao-sem-site.rota");
    const p = montarPedidoSemSite({ nome: "Estúdio", segmento: "servicos", bio: "Estúdio de tatuagem.", faixa: null, linkNaBio: false, estadoDosItens: {} }, []);
    for (const w of ["valor", "cara", "caro", "oferta", "orçamento"]) expect(p).toContain(`"${w}"`);
    expect(CITA_PRECO.test("Tatuagem com a cara do estúdio")).toBe(true);
    expect(CITA_PRECO.test("O valor de cada traço")).toBe(true);
  });
});
