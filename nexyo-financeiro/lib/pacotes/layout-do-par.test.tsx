import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ALTURAS_MEDIDAS, LIMITE_PAGINA_ESTICADA, LIMITE_VAZIO_DO_HEROI_PX, VAZIO_DO_HEROI_NOS_PRINTS_REPROVADOS, medirLayoutDaDemo, medirLayoutDoSite, paginaEsticada } from "./layout-do-par";
import { documentoDaDemo, documentoDoSite } from "./prancheta.daemon";
import { revisarSiteEDemo } from "./revisao-site";
import type { Demo, DemoAgente, DemoSiteFalha } from "./demo";
import type { SiteProposto } from "./site-proposto";

/**
 * A lente de layout POR CÓDIGO (Etapa 2, conserto 3, parte B): o herói nunca é bloco de cor vazio e a demo mostra o
 * "depois" de verdade, sem repetir o achado. Os 6 documentos dos prints de 25/11 (os reprovados pelo dono, com o CSS
 * tirado) estão em `fixtures/prints-reprovados/`: todos reprovam; os documentos novos, feitos pelas mesmas funções que a
 * Prancheta usa, aprovam.
 */

const PASTA = join(__dirname, "fixtures", "prints-reprovados");
const antigo = (nome: string) => readFileSync(join(PASTA, nome), "utf8");
const EMPRESAS: Record<string, string> = { "com-depoimentos": "Clínica Exemplo Odontologia", "sem-site": "Escritório Exemplo Advocacia", "site-e-servicos": "Marmoraria Exemplo" };

const SITE: SiteProposto = {
  versao: 1, nicho: "construtoras", cta: { rotulo: "Pedir orçamento" }, fontes: ["https://www.marmoraria-exemplo.com.br"],
  secoes: [
    { tipo: "hero", titulo: "Pedras que duram uma vida", local: "Joinville, SC", chamada: "Bancadas de cozinha sob medida em granito." },
    { tipo: "servicos", titulo: "Serviços", itens: ["Bancadas de cozinha", "Pias de banheiro", "Escadas em granito"] },
    { tipo: "sobre", titulo: "Sobre nós", texto: "Atendemos obras residenciais e comerciais em Joinville." },
  ],
};
const SITE_SEM_SERVICOS: SiteProposto = { ...SITE, secoes: [{ tipo: "hero", titulo: "Marmoraria Exemplo", local: "Joinville, SC" }, SITE.secoes[2]] };
const base = { versao: 1 as const, empresa: "Marmoraria Exemplo" };
const ANTES_DEPOIS: DemoSiteFalha = {
  ...base, tipo: "site_antes_depois",
  necessidade: { tipo: "site_falha", titulo: "Site lento no celular", evidencia: "a página levou mais de 8 segundos para abrir em 3 medições", fonte: "https://www.marmoraria-exemplo.com.br", gravidade: 3 },
  antes: { titulo: "Site lento no celular", evidencia: "a página levou mais de 8 segundos para abrir em 3 medições", fonte: "https://www.marmoraria-exemplo.com.br" },
  depois: { ilustrativo: true, itens: ["Página leve no celular"] },
};
const AGENTE: DemoAgente = {
  ...base, tipo: "agente_whatsapp",
  necessidade: { tipo: "agente", titulo: "Perguntas repetidas nos comentários", evidencia: "a mesma pergunta apareceu 3 vezes", fonte: "https://www.instagram.com/marmoraria.exemplo", gravidade: 3 },
  perguntas: [{ pergunta: "Vocês fazem bancada de cozinha?" }],
  respostas: [{ pergunta: "Vocês fazem bancada de cozinha?", resposta: "Bancadas de cozinha sob medida em granito.", fonte: "https://www.marmoraria-exemplo.com.br", transbordo: false }],
};
const lead = { nome: "Marmoraria Exemplo", segmento: "construtoras" };
const siteNovo = (s: SiteProposto = SITE) => documentoDoSite(s, lead.nome, "");
const demoNova = (d: Demo, site: SiteProposto | null = SITE) => documentoDaDemo(d, lead.nome, "", null, site);

describe("o limite do herói vazio vem do que foi medido nos prints reprovados", () => {
  it("os 6 prints de 25/11 mediram de 124 a 373 px de herói sem conteúdo; o limite fica abaixo do menor", () => {
    const medidas = Object.values(VAZIO_DO_HEROI_NOS_PRINTS_REPROVADOS).flatMap((m) => [m[1440], m[375]]);
    expect(Math.min(...medidas)).toBe(124);
    expect(Math.max(...medidas)).toBe(373);
    expect(LIMITE_VAZIO_DO_HEROI_PX).toBeLessThan(Math.min(...medidas));
  });
});

describe("os documentos dos prints atuais reprovam", () => {
  const arquivos = readdirSync(PASTA).filter((f) => f.endsWith(".html"));
  it("são os 6 (3 casos × site e demo)", () => expect(arquivos).toHaveLength(6));
  for (const caso of Object.keys(EMPRESAS)) {
    it(`${caso}: o site tem herói sem foto nem composição`, () => {
      const r = medirLayoutDoSite(antigo(`${caso}-site.html`), EMPRESAS[caso]);
      expect(r.ok).toBe(false);
      expect(r.motivo).toMatch(/herói sem foto nem composição/);
    });
    it(`${caso}: a demo tem palco vazio ou que só repete o achado`, () => {
      const r = medirLayoutDaDemo(antigo(`${caso}-demo.html`));
      expect(r.ok).toBe(false);
      expect(r.motivo).toMatch(/conversa vazia|só repete o achado|sem o depois/);
    });
  }
  it("o topo do site com o slogan no lugar do nome reprova", () => {
    const comSlogan = siteNovo().replace(/(<a class="pk-site-marca"[^>]*>)[^<]*/, "$1Pedras que duram uma vida");
    expect(medirLayoutDoSite(comSlogan, lead.nome).motivo).toMatch(/o topo mostra/);
  });
});

describe("os documentos novos aprovam", () => {
  it("site com serviços: herói com composição do que o lead faz, e o topo e o rodapé com o nome da empresa (não o slogan)", () => {
    const html = siteNovo();
    expect(medirLayoutDoSite(html, lead.nome)).toEqual({ ok: true, motivo: expect.any(String) });
    const heroi = html.slice(html.indexOf('data-secao="hero"'), html.indexOf("</section>", html.indexOf('data-secao="hero"')));
    expect(heroi).toContain('data-heroi-conteudo="composicao"');
    for (const s of ["Bancadas de cozinha", "Pias de banheiro", "Escadas em granito"]) expect(heroi).toContain(s);
    expect(html).toMatch(/<a class="pk-site-marca"[^>]*>Marmoraria Exemplo<\/a>/);
    expect(html).toMatch(/<p class="pk-site-marca">Marmoraria Exemplo<\/p>/);
  });

  it("site sem serviços: a composição é o nome (monograma) e a cidade, tirados do cadastro", () => {
    const html = siteNovo(SITE_SEM_SERVICOS);
    expect(medirLayoutDoSite(html, lead.nome).ok).toBe(true);
    expect(html).toMatch(/data-heroi-conteudo="composicao"[\s\S]*ME[\s\S]*Joinville, SC/);
  });

  it("demo antes e depois: os dois lados fixos lado a lado, o depois mostra o site novo de verdade e o contexto não repete a evidência", () => {
    const html = demoNova(ANTES_DEPOIS);
    expect(medirLayoutDaDemo(html).ok).toBe(true);
    expect(html).toContain('data-lado="antes"');
    const depois = html.slice(html.indexOf('data-lado="depois"'));
    for (const s of ["Marmoraria Exemplo", "Bancadas de cozinha sob medida em granito.", "Pedir orçamento", "Bancadas de cozinha", "Página leve no celular"]) expect(depois).toContain(s);
    const contexto = html.slice(html.indexOf("pk-demo-contexto"), html.indexOf("pk-demo-palco"));
    expect(contexto).not.toContain("8 segundos");
    expect(html).not.toContain("pk-segmento");
  });

  it("demo de agente: a conversa já abre com a primeira pergunta respondida (o palco não fica vazio)", () => {
    const html = demoNova(AGENTE);
    expect(medirLayoutDaDemo(html).ok).toBe(true);
    expect(html).toContain("pk-fala--agente");
  });
});

describe("a lente reprova o antes igual ao depois", () => {
  it("depois com o mesmo texto do antes reprova", () => {
    const html = '<div class="pk pk-demo" data-demo="site_antes_depois"><section class="pk-demo-contexto"><h1>Site lento</h1></section><section class="pk-demo-palco"><div data-lado="antes"><p>Site lento no celular</p></div><div data-lado="depois"><p>Site lento no celular</p></div></section></div>';
    expect(medirLayoutDaDemo(html)).toEqual({ ok: false, motivo: expect.stringMatching(/antes igual ao depois/) });
  });
  it("antes e depois sem o lado depois reprova (sem item e sem site, não há o que mostrar)", () => {
    const html = demoNova({ ...ANTES_DEPOIS, depois: { ilustrativo: true, itens: [] } }, null);
    expect(medirLayoutDaDemo(html).motivo).toMatch(/sem o depois/);
  });
});

describe("a revisão do par usa a lente de código junto da IA", () => {
  const tudoOk = JSON.stringify({ layout: { ok: true, motivo: "ok" }, estrategia: { ok: true, motivo: "ok" }, demo: { layout: { ok: true, motivo: "ok" }, estrategia: { ok: true, motivo: "ok" } } });
  const direcao = { ordem: [], servicos: "", sobre: "", tom: "petroleo", plataforma: "agendamento" } as never;
  it("a IA aprovando, o site e a demo antigos reprovam no layout por código", async () => {
    const r = await revisarSiteEDemo({ site: antigo("site-e-servicos-site.html"), demo: antigo("site-e-servicos-demo.html") }, direcao, lead, { ia: async () => tudoOk });
    expect(r.aprovado).toBe(false);
    expect(r.lentes.layout.motivo).toMatch(/herói sem foto nem composição/);
    expect(r.demo?.layout.motivo).toMatch(/só repete o achado|sem o depois/);
  });
});

describe("página esticada: altura total contra o conteúdo útil (medida por CDP, 25/11)", () => {
  it(`o documento do b2cfbd46 antes da correção (print antigo, 100dvh = moldura) reprova; o corrigido, em viewport real, aprova`, () => {
    const demo = demoNova(ANTES_DEPOIS);
    const antes = medirLayoutDaDemo(demo, ALTURAS_MEDIDAS["b2cfbd46-demo-375-print-antigo"]);
    expect(antes.ok).toBe(false);
    expect(antes.motivo).toMatch(/página esticada: 6974 px de altura para 1084 px de conteúdo \(6\.4×/);
    expect(medirLayoutDaDemo(demo, ALTURAS_MEDIDAS["b2cfbd46-demo-1440-print-antigo"]).ok).toBe(false);
    expect(medirLayoutDaDemo(demo, ALTURAS_MEDIDAS["b2cfbd46-demo-375-viewport-real"]).ok).toBe(true);
    // o maior bom medido (site do d8457a0b em 1440) fica abaixo do limite
    const site = siteNovo();
    expect(medirLayoutDoSite(site, "Marmoraria Exemplo", ALTURAS_MEDIDAS["d8457a0b-site-1440-viewport-real"]).ok).toBe(true);
    expect(medirLayoutDoSite(site, "Marmoraria Exemplo", { total: 3 * 700 + 1, conteudo: 700 }).ok).toBe(false);
    expect(LIMITE_PAGINA_ESTICADA).toBe(3);
  });

  it("sem medida a lente não julga a altura; conteúdo zero reprova", () => {
    expect(paginaEsticada(null)).toBeNull();
    expect(paginaEsticada({ total: 900, conteudo: 0 })?.ok).toBe(false);
  });

  it("a revisão do par leva a altura medida para a lente de código", async () => {
    const tudoOk = JSON.stringify({ layout: { ok: true, motivo: "ok" }, estrategia: { ok: true, motivo: "ok" }, demo: { layout: { ok: true, motivo: "ok" }, estrategia: { ok: true, motivo: "ok" } } });
    const direcao = { ordem: [], servicos: "", sobre: "", tom: "petroleo", plataforma: "agendamento" } as never;
    const r = await revisarSiteEDemo({ site: siteNovo(), demo: demoNova(ANTES_DEPOIS) }, direcao, lead, { ia: async () => tudoOk, alturas: { demo: ALTURAS_MEDIDAS["b2cfbd46-demo-375-print-antigo"] } });
    expect(r.demo?.layout.motivo).toMatch(/página esticada/);
  });
});

describe("pacote.css: nenhuma altura em vh estica o conteúdo", () => {
  const css = readFileSync(join(__dirname, "..", "..", "app", "p", "[token]", "_pacote", "pacote.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  it("o corpo da demo e o miolo das peças não crescem com a janela (sem flex: 1 sob a raiz de 100dvh)", () => {
    for (const sel of [".pk-demo-corpo", ".pk-peca[data-visual] .pk-peca-miolo"]) {
      const regras = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, s]) => s.split(",").some((x) => x.trim() === sel));
      expect(regras.length).toBeGreaterThan(0);
      for (const [, , corpo] of regras) expect(corpo).not.toMatch(/(^|;)\s*flex(-grow)?\s*:\s*1\b/);
    }
  });
  it("todo vh/dvh é a raiz da página (fundo) ou tem teto em px (min/clamp)", () => {
    for (const [, sel, corpo] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      for (const decl of corpo.split(";").filter((d) => /\d(s|l|d)?vh\b/.test(d))) {
        const raiz = /^\s*min-height\s*:\s*100dvh\s*$/.test(decl) && /^\s*(\.pk|\.pk-peca\[data-visual\])\s*$/.test(sel.trim());
        const comTeto = /(min|clamp)\([^)]*\d+px/.test(decl);
        expect(raiz || comTeto, `${sel.trim()} { ${decl.trim()} }`).toBe(true);
      }
    }
  });
});
