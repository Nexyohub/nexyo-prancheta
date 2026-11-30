import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { temContato } from "@/lib/pacotes/contato";
import { EXEMPLOS_SEM_SITE } from "@/lib/pacotes/exemplos-sem-site";
import { montarPecasSemSite } from "@/lib/pacotes/pecas-sem-site";
import { TOKEN, textoDe } from "../_pacote/exemplos-de-teste";

const estado = vi.hoisted(() => ({ linhas: [] as unknown[] }));
vi.mock("@/lib/crm/data", () => ({ crmDb: () => ({ rpc: () => Promise.resolve({ data: estado.linhas, error: null }) }) }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));

import PaginaDaPresenca, { metadata } from "./page";
import PaginaDeLinks, { metadata as metaLinks } from "../links/page";

// Lead FICTÍCIO.
const BIO = "Fotografia de estúdio para marcas. Orçamentos pelo (48) 99999-0000 ou oi@estudio-exemplo.com.br. Veja https://estudio-exemplo.com.br/agenda";
const LEAD = { nome: "Estúdio Exemplo", segmento: "servicos", instagram: "estudio.exemplo", site_url: null, bio: BIO };
// as páginas só existem com a direção aprovada: o conteúdo observado é o do lead de teste, a direção é a do exemplo "servicos"
const DIRECAO = { origem: "prancheta" as const, ...EXEMPLOS_SEM_SITE[0].direcao };
const pecas = (c: Partial<{ seguidores: number | null; telefone: string | null; email: string | null }> = {}) =>
  ({ ...montarPecasSemSite(LEAD, { seguidores: 12_000, telefone: "(48) 99999-0000", email: "oi@estudio-exemplo.com.br", ...c })!, direcao: DIRECAO });
const linha = (extra: Record<string, unknown> = {}) => ({ status: "pronto", lead_nome: "Estúdio Exemplo", demo: pecas(), site: null, ...extra });
const abrirPresenca = async (token = TOKEN) => renderToStaticMarkup(await PaginaDaPresenca({ params: Promise.resolve({ token }) }));
const abrirLinks = async (token = TOKEN) => renderToStaticMarkup(await PaginaDeLinks({ params: Promise.resolve({ token }) }));

beforeEach(() => { estado.linhas = [linha()]; });

describe("/presenca", () => {
  it("fora de buscador e sem referrer", () => {
    expect(metadata.robots).toMatchObject({ index: false, follow: false });
    expect(metadata.referrer).toBe("no-referrer");
  });

  it("mostra o nome, o @, os 5 itens e a explicação da IA de cada um", async () => {
    const html = await abrirPresenca();
    const texto = textoDe(html);
    expect(texto).toContain("Estúdio Exemplo");
    expect(texto).toContain("@estudio.exemplo");
    for (const r of Object.values(DIRECAO.textos!.itens)) expect(texto, r).toContain(r);
    expect(texto).toContain("10 a 50 mil seguidores");
    expect((html.match(/class="pk-check"/g) ?? []).length).toBe(5);
    for (const c of DIRECAO.citacoes) expect(texto).toContain(c);
    expect(texto).toContain(DIRECAO.textos!.tituloBloco);
    expect(texto).not.toContain("Um endereço próprio reúne a apresentação da empresa");
  });

  it("nenhum texto da bio, telefone, e-mail ou número de seguidores chega ao HTML", async () => {
    const html = await abrirPresenca();
    for (const proibido of ["Fotografia de estúdio", "Orçamentos", "99999", "estudio-exemplo.com.br", "oi@", "12000", "12 mil", "12.000", "/agenda"]) expect(html, proibido).not.toContain(proibido);
    expect(html).not.toMatch(/mailto:|tel:|wa\.me|<img|<script/i);
    expect(temContato(textoDe(html))).toBe(false);
  });

  it("os estados refletem o checklist: bio com URL marca o link, telefone e e-mail marcam sim, sem eles marcam não", async () => {
    const com = await abrirPresenca();
    expect(com).toMatch(/data-tem="sim" data-item="link_na_bio"/);
    expect(com).toMatch(/data-tem="sim" data-item="whatsapp"/);
    expect(com).toMatch(/data-tem="sim" data-item="email"/);
    expect(com).toMatch(/data-tem="nao" data-item="site"/);
    estado.linhas = [linha({ demo: pecas({ telefone: null, email: null }) })];
    const sem = await abrirPresenca();
    expect(sem).toMatch(/data-tem="nao" data-item="whatsapp"/);
    expect(sem).toMatch(/data-tem="nao" data-item="email"/);
    // o "não" de WhatsApp e e-mail diz de onde veio o dado; o subtítulo também
    const t = textoDe(sem);
    expect((t.match(/Não encontrado na bio/g) ?? []).length).toBe(2);
    expect(t).toContain(DIRECAO.textos!.subtitulo);
    expect(t).toContain("os botões de contato do perfil não foram lidos");
    expect(sem).toMatch(/data-item="seguidores"[^>]*>\s*<span class="pk-check-marca" aria-hidden="true"><svg/);
  });

  it("pacote sem as peças (com demonstração, sem nada), token curto ou pacote em geração: 404", async () => {
    estado.linhas = [linha({ demo: null })];
    await expect(abrirPresenca()).rejects.toThrow("NEXT_NOT_FOUND");
    estado.linhas = [linha({ demo: { versao: 1, tipo: "plataforma", empresa: "Padaria Exemplo" } })];
    await expect(abrirPresenca()).rejects.toThrow("NEXT_NOT_FOUND");
    estado.linhas = [linha()];
    await expect(abrirPresenca("curto")).rejects.toThrow("NEXT_NOT_FOUND");
    estado.linhas = [linha({ status: "gerando" })];
    await expect(abrirPresenca()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("/links", () => {
  it("fora de buscador e sem referrer", () => {
    expect(metaLinks.robots).toMatchObject({ index: false, follow: false });
    expect(metaLinks.referrer).toBe("no-referrer");
  });

  it("os 3 botões fixos; o único link é o Instagram do lead; os outros são inativos, sem href, com o selo", async () => {
    const html = await abrirLinks();
    expect(textoDe(html)).toContain("Estúdio Exemplo");
    expect(textoDe(html)).toContain("@estudio.exemplo");
    const ancoras = [...html.matchAll(/<a [^>]*>/g)].map((m) => m[0]);
    expect(ancoras).toHaveLength(1);
    expect(ancoras[0]).toContain('href="https://www.instagram.com/estudio.exemplo/"');
    expect(textoDe(html)).toContain(DIRECAO.textos!.botoes.instagram);
    const inativos = [...html.matchAll(/<span class="pk-link-botao pk-link-botao--inativo"[^>]*>/g)].map((m) => m[0]);
    expect(inativos).toHaveLength(2);
    for (const i of inativos) { expect(i).toContain('aria-disabled="true"'); expect(i).not.toContain("href"); }
    expect((textoDe(html).match(/na versão final/g) ?? []).length).toBe(2);
    expect(html.match(/href="[^"]*"/g)?.filter((h) => !h.includes("fonts.googleapis"))).toEqual(['href="https://www.instagram.com/estudio.exemplo/"']);
  });

  it("nenhum dado da bio nem contato chega ao HTML", async () => {
    const html = await abrirLinks();
    for (const proibido of ["Fotografia", "99999", "estudio-exemplo.com.br", "oi@"]) expect(html, proibido).not.toContain(proibido);
    expect(temContato(textoDe(html))).toBe(false);
  });

  it("sem as peças: 404", async () => {
    estado.linhas = [linha({ demo: null })];
    await expect(abrirLinks()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
