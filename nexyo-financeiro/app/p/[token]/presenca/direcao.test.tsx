import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { temContato } from "@/lib/pacotes/contato";
import { urlDaFonte } from "@/lib/pacotes/direcao";
import { EXEMPLOS_SEM_SITE, pecasDoExemplo, type ExemploSemSite } from "@/lib/pacotes/exemplos-sem-site";
import { TOKEN, textoDe } from "../_pacote/exemplos-de-teste";

const estado = vi.hoisted(() => ({ linhas: [] as unknown[] }));
vi.mock("@/lib/crm/data", () => ({ crmDb: () => ({ rpc: () => Promise.resolve({ data: estado.linhas, error: null }) }) }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));

import PaginaDeLinks from "../links/page";
import PaginaDaPresenca from "./page";

const [TATTOO, CONFEITARIA, FISIO] = EXEMPLOS_SEM_SITE;
const linha = (demo: unknown) => ({ status: "pronto", lead_nome: "Lead Exemplo", demo, site: null });
const presenca = async () => renderToStaticMarkup(await PaginaDaPresenca({ params: Promise.resolve({ token: TOKEN }) }));
const links = async () => renderToStaticMarkup(await PaginaDeLinks({ params: Promise.resolve({ token: TOKEN }) }));
const com = (e: ExemploSemSite, direcao: unknown) => ({ ...pecasDoExemplo(e, false), ...(direcao === undefined ? {} : { direcao }) });
const posicoes = (html: string, trechos: string[]) => trechos.map((t) => html.indexOf(t));
const cresce = (v: number[]) => v.every((x, i) => x >= 0 && (i === 0 || x > v[i - 1]));

beforeEach(() => { estado.linhas = []; });

describe("/presenca e /links com a direção do lead", () => {
  it.each(EXEMPLOS_SEM_SITE)("$chave: aplica visual, fonte, título, apresentação, explicações e a ordem; o conteúdo observado segue o mesmo", async (e) => {
    estado.linhas = [linha(pecasDoExemplo(e))];
    const html = await presenca();
    const d = e.direcao;
    expect(html).toContain(`data-visual="${d.visual.layout}"`);
    expect(html).toContain(`data-botao="${d.estiloBotao}"`);
    for (const [k, v] of Object.entries({ fundo: d.visual.paleta.fundo, texto: d.visual.paleta.texto, acento: d.visual.paleta.acento, apoio: d.visual.paleta.apoio })) expect(html, k).toContain(`--pk-v-${k}:${v}`);
    expect(html).toContain(`--pk-v-fonte-titulo:&quot;${d.visual.tipografia.titulo}&quot;`);
    expect(html).toContain(`href="${urlDaFonte(d.visual.tipografia).replace(/&/g, "&amp;")}"`);
    const texto = textoDe(html);
    // os textos escritos pela IA (25/11): título, subtítulo e o nome de cada item
    const t = d.textos!;
    expect(texto).toContain(t.titulo);
    expect(texto).toContain(t.subtitulo);
    for (const v of Object.values(t.itens)) expect(texto, v).toContain(v);
    expect(texto).toContain(t.tituloBloco);
    expect(texto).toContain(d.apresentacao);
    expect(cresce(posicoes(html, d.ordemPresenca.map((i) => `data-item="${i}"`)))).toBe(true);
    // o conteúdo observado não muda: 5 itens, a frase fixa, o aviso de origem
    expect((html.match(/class="pk-check"/g) ?? []).length).toBe(5);
    expect(texto).toContain("os botões de contato do perfil não foram lidos");
    // as frases da bio ficam no bloco próprio (da direção), não sob os itens
    for (const c of d.citacoes) expect(texto, c).toContain(c);
    expect(html).not.toContain("pk-check-mudanca");
    expect(texto).not.toContain("Um endereço próprio reúne a apresentação da empresa");
  });

  it.each(EXEMPLOS_SEM_SITE)("$chave: /links aplica ordem, rótulos, estilo e apresentação; o único link é o Instagram do lead", async (e) => {
    estado.linhas = [linha(pecasDoExemplo(e))];
    const html = await links();
    const d = e.direcao;
    const texto = textoDe(html);
    expect(html).toContain(`data-visual="${d.visual.layout}"`);
    expect(html).toContain(`data-botao="${d.estiloBotao}"`);
    expect(texto).toContain(d.apresentacao);
    const rotulo = d.textos!.botoes;
    expect(cresce(posicoes(texto, d.blocosLinks.map((b) => rotulo[b])))).toBe(true);
    expect(html.match(/href="[^"]*"/g)?.filter((h) => !h.includes("fonts.googleapis"))).toEqual([`href="https://www.instagram.com/${e.lead.instagram}/"`]);
    expect((html.match(/pk-link-botao--inativo/g) ?? []).length).toBe(2);
    expect((texto.match(/na versão final/g) ?? []).length).toBe(2);
  });

  it("nada do perfil nem contato chega ao HTML: sem foto, post, bio, telefone ou e-mail", async () => {
    for (const e of EXEMPLOS_SEM_SITE) {
      estado.linhas = [linha(pecasDoExemplo(e))];
      for (const html of [await presenca(), await links()]) {
        expect(html, e.chave).not.toMatch(/<img|<picture|<video|mailto:|tel:|wa\.me|<script/i);
        expect(html, e.chave).not.toContain(e.lead.bio);
        expect(temContato(textoDe(html)), e.chave).toBe(false);
      }
    }
  });

  it("os 3 exemplos têm layouts e estilos diferentes entre si", () => {
    expect(new Set(EXEMPLOS_SEM_SITE.map((e) => e.direcao.visual.layout)).size).toBe(3);
    expect(new Set(EXEMPLOS_SEM_SITE.map((e) => e.direcao.estiloBotao)).size).toBe(3);
    expect(new Set(EXEMPLOS_SEM_SITE.map((e) => e.direcao.visual.paleta.acento)).size).toBe(3);
  });
});

describe("sem direção aprovada, ou com direção inválida: 404 (não existe visual de reserva)", () => {
  const v = TATTOO.direcao.visual;
  const invalidas: [string, unknown][] = [
    ["sem direção", undefined],
    ["`{origem:'padrao'}`", { origem: "padrao" }],
    ["estilo de botão fora da lista", { origem: "prancheta", ...TATTOO.direcao, estiloBotao: "neon" }],
    ["rótulo fora da lista", { origem: "prancheta", ...TATTOO.direcao, rotulos: { ...TATTOO.direcao.rotulos, botaoContato: "Compre já" } }],
    ["apresentação com preço", { origem: "prancheta", ...TATTOO.direcao, apresentacao: "Estúdio de tatuagem por R$ 90." }],
    ["apresentação com número", { origem: "prancheta", ...TATTOO.direcao, apresentacao: "Estúdio de tatuagem, 24 horas." }],
    ["apresentação com numeral por extenso", { origem: "prancheta", ...TATTOO.direcao, apresentacao: "Estúdio de tatuagem há dez anos." }],
    ["apresentação com letra cirílica", { origem: "prancheta", ...TATTOO.direcao, apresentacao: "Estúdio de tаtuagem autoral." }],
    ["tom fora da lista", { origem: "prancheta", ...TATTOO.direcao, visual: { ...v, tom: "liga 47 99999-8888" } }],
    ["chave extra", { origem: "prancheta", ...TATTOO.direcao, extra: 1 }],
    ["paleta sem contraste", { origem: "prancheta", ...TATTOO.direcao, visual: { ...v, paleta: { ...v.paleta, texto: "#2b2622" } } }],
    ["ordem incompleta", { origem: "prancheta", ...TATTOO.direcao, ordemPresenca: ["site"] }],
    ["texto no lugar do objeto", "texto"],
    ["nulo", null],
  ];

  it.each(invalidas)("%s: /presenca e /links dão 404", async (_nome, direcao) => {
    estado.linhas = [linha(com(TATTOO, direcao))];
    await expect(presenca()).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(links()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("direção com telefone na apresentação também dá 404 (cerca de contato)", async () => {
    estado.linhas = [linha(com(TATTOO, { origem: "prancheta", ...TATTOO.direcao, apresentacao: "Ligue (48) 99999-0000" }))];
    await expect(presenca()).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(links()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("rótulo fora da lista neutra (presume o que o lead faz): 404", async () => {
    estado.linhas = [linha({ ...pecasDoExemplo(FISIO, false), direcao: { origem: "prancheta", ...FISIO.direcao, rotulos: { ...FISIO.direcao.rotulos, botaoServicos: "Áreas de atuação" } } })];
    await expect(presenca()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("pacote sem peças sem site (demonstração de verdade) segue 404 nestas rotas", async () => {
    estado.linhas = [linha({ versao: 1, tipo: "plataforma", empresa: "Padaria Exemplo" })];
    await expect(presenca()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("nenhum CSS nem atributo do visual fixo antigo sobrou", () => {
  it("os componentes não têm rótulo, título nem ordem de reserva", async () => {
    const fonte = [
      readFileSync(resolve(__dirname, "PresencaPagina.tsx"), "utf8"),
      readFileSync(resolve(__dirname, "../links/LinksPagina.tsx"), "utf8"),
      readFileSync(resolve(__dirname, "../_pacote/direcao-das-pecas.ts"), "utf8"),
    ].join("\n");
    expect(fonte).not.toMatch(/Diagnóstico da presença no Instagram"\)|direcao\?\.|direcao \? |= null\b.*direcao|if \(!d\) return \{\}/);
    expect(fonte).not.toContain("direcao = null");
  });

  it("todo seletor .pk-peca do CSS está sob [data-visual] (nada vale sem direção)", () => {
    const css = readFileSync(resolve(__dirname, "../_pacote/pacote.css"), "utf8");
    const bloco = css.slice(css.indexOf("Peças do lead sem site"));
    const sempre = (sel: string) => sel.replace(/:is\([^)]*\)/g, "");
    const soltos = [...bloco.matchAll(/^([^\n{}@/][^{}]*)\{/gm)].map((m) => m[1]).flatMap((sel) => sempre(sel).split(",")).map((x) => x.trim())
      .filter((sel) => /pk-(?:peca|check|link|links|checklist)/.test(sel) && !/\[data-visual/.test(sel) && !/^\.pk-peca\[data-botao/.test(sel));
    expect(soltos).toEqual([]);
    expect(bloco).not.toMatch(/html:has\(\.pk-peca\)/);
  });
});
