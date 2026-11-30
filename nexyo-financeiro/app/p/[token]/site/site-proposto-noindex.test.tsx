import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { temContato } from "@/lib/pacotes/contato";
import type { SiteProposto } from "@/lib/pacotes/site-proposto";
import { CADASTRO_PUBLICO, EMAIL, LEAD, TELEFONE, TOKEN, bancoFalso, textoDe, type LinhaPublica } from "../_pacote/exemplos-de-teste";

const estado = vi.hoisted(() => ({ linhas: [] as unknown[] }));
vi.mock("@/lib/crm/data", () => ({ crmDb: () => ({ rpc: () => Promise.resolve({ data: estado.linhas, error: null }) }) }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));

import PaginaDoSite, { metadata } from "./page";

// o site como a Prancheta o grava: escrito pela IA a partir do material e conferido pelas travas antes de gravar
const site: SiteProposto = {
  versao: 1, nicho: "alimentacao", tom: "laranja", fontes: ["padaria-exemplo.com.br"], cta: { rotulo: "Fazer uma encomenda" },
  secoes: [
    { tipo: "hero", titulo: "Padaria Exemplo", local: `${LEAD.cidade}, ${LEAD.uf}`, chamada: "Pão fresco no seu bairro" },
    { tipo: "sobre", titulo: "Sobre a padaria", texto: "Uma padaria de bairro com fornada diária." },
    { tipo: "servicos", titulo: "O que fazemos", itens: ["Pães", "Bolos por encomenda"] },
  ],
};
const linha = (extra: Partial<LinhaPublica> = {}): LinhaPublica => ({ status: "pronto", ...CADASTRO_PUBLICO, demo: null, site, ...extra });
const abrir = async (token = TOKEN) => renderToStaticMarkup(await PaginaDoSite({ params: Promise.resolve({ token }) }));

beforeEach(() => { estado.linhas = [linha()]; });

describe("site-proposto-noindex", () => {
  it("herói com slogan do material: o topo, o rodapé e a faixa levam o NOME do cadastro, não o slogan (dono, 25/11)", async () => {
    const comSlogan: SiteProposto = { ...site, secoes: site.secoes.map((s) => (s.tipo === "hero" ? { ...s, titulo: "Pão fresco no seu bairro" } : s)) };
    estado.linhas = [linha({ site: comSlogan })];
    const html = await abrir();
    expect(html).toMatch(/<a class="pk-site-marca"[^>]*>Padaria Exemplo<\/a>/);
    expect(html).toMatch(/<p class="pk-site-marca">Padaria Exemplo<\/p>/);
    expect(html).toContain('data-heroi-conteudo="composicao"');
  });

  it("o herói não repete a mesma frase: chamada ou subtítulo igual ao título não aparece de novo", async () => {
    const repetido: SiteProposto = { ...site, secoes: site.secoes.map((s) => (s.tipo === "hero" ? { ...s, titulo: "Pão fresco no seu bairro", chamada: "Pão fresco no seu bairro.", subtitulo: "Pão fresco no seu bairro" } : s)) };
    estado.linhas = [linha({ site: repetido })];
    const html = await abrir();
    expect(html.match(/Pão fresco no seu bairro/g)?.length).toBe(1);
  });

  it("a página pede para ficar fora de buscador e não manda referrer", () => {
    expect(metadata.robots).toMatchObject({ index: false, follow: false });
    expect(metadata.referrer).toBe("no-referrer");
  });

  it("lead com telefone e e-mail: nenhum dos dois chega ao markup", async () => {
    expect(temContato(LEAD.bio ?? "")).toBe(true);
    const html = await abrir();
    expect(html).not.toContain(TELEFONE);
    expect(html).not.toContain("99999-0000");
    expect(html).not.toContain(EMAIL);
    expect(html).not.toMatch(/mailto:|tel:|wa\.me/i);
    expect(temContato(textoDe(html))).toBe(false);
    // a página não ficou vazia para passar: o texto gravado está lá
    expect(html).toContain("Padaria Exemplo");
    expect(html).toContain(LEAD.cidade!);
    expect(html).toContain("Bolos por encomenda");
  });

  it("pacote em `gerando` ou `falhou` devolve 404, mesmo se o banco entregar a linha", async () => {
    for (const status of ["gerando", "falhou"]) {
      estado.linhas = [linha({ status })];
      await expect(abrir()).rejects.toThrow("NEXT_NOT_FOUND");
    }
  });

  it("`pronto` e `enviado` abrem", async () => {
    for (const status of ["pronto", "enviado"]) {
      estado.linhas = [linha({ status })];
      await expect(abrir()).resolves.toContain("Padaria Exemplo");
    }
  });

  it("token inexistente, token curto e pacote sem site devolvem 404", async () => {
    estado.linhas = [];
    await expect(abrir()).rejects.toThrow("NEXT_NOT_FOUND");
    estado.linhas = [linha()];
    await expect(abrir("curto")).rejects.toThrow("NEXT_NOT_FOUND");
    estado.linhas = [linha({ site: null })];
    await expect(abrir()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("site gravado com telefone ou e-mail é recusado com 404, em vez de publicado", async () => {
    const comTelefone: SiteProposto = { ...site, secoes: [...site.secoes, { tipo: "sobre", titulo: "Sobre", texto: `Ligue ${TELEFONE}` }] };
    estado.linhas = [linha({ site: comTelefone })];
    await expect(abrir()).rejects.toThrow("NEXT_NOT_FOUND");
    estado.linhas = [linha({ site: { ...site, fontes: [`mailto:${EMAIL}`] } })];
    await expect(abrir()).rejects.toThrow("NEXT_NOT_FOUND");
    const heroComTelefone: SiteProposto = { ...site, secoes: site.secoes.map((s) => (s.tipo === "hero" ? { ...s, titulo: `Padaria ${TELEFONE}` } : s)) };
    estado.linhas = [linha({ site: heroComTelefone })];
    await expect(abrir()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("nome do lead editado para um com telefone depois de pronto: o telefone não chega à página", async () => {
    estado.linhas = [linha({ lead_nome: `Padaria ${TELEFONE}` })];
    const html = await abrir();
    expect(html).not.toContain(TELEFONE);
  });

  it("renderiza o JSON GRAVADO sem regenerar: serviços e depoimentos escritos aparecem", async () => {
    const comDepoimento: SiteProposto = { ...site, secoes: [...site.secoes, { tipo: "depoimentos", titulo: "Quem já provou", itens: [{ texto: "O melhor pão da rua.", autor: "Ana" }] }] };
    estado.linhas = [linha({ site: comDepoimento })];
    const texto = textoDe(await abrir());
    for (const t of ["Pão fresco no seu bairro", "Pães", "Bolos por encomenda", "Quem já provou", "O melhor pão da rua.", "Ana"]) expect(texto).toContain(t);
  });

  it("diz de quem é a proposta e que não está publicada", async () => {
    const texto = textoDe(await abrir());
    expect(texto).toContain("Proposta de site feita pela Nexyo para Padaria Exemplo");
    expect(texto).toContain("não publicado");
  });

  it("renderiza as seções na ordem recebida e só as que existem", async () => {
    const html = await abrir();
    const ordem = site.secoes.map((s) => html.indexOf(`data-secao="${s.tipo}"`));
    expect(ordem.every((i) => i >= 0)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    expect(html).not.toContain('data-secao="depoimentos"');
  });

  it("o botão de contato não leva a canal nenhum: aponta para a seção da própria página", async () => {
    const html = await abrir();
    const destinos = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(destinos).toContain("#contato");
    expect(destinos.filter((d) => !d.startsWith("#") && !d.startsWith("https://"))).toEqual([]);
  });

  it("não usa bancoFalso à toa: a leitura é pela função pública, com o token", async () => {
    const banco = bancoFalso([linha()]);
    const { abrirPacotePublico } = await import("../_pacote/leitura");
    await abrirPacotePublico(TOKEN, banco);
    expect(banco.chamadas).toEqual([{ fn: "hub_pacote_publico", args: { p_token: TOKEN } }]);
  });
});
