import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { TETO_DE_TENTATIVAS, documentoDaDemo, documentoDoSite, lerEscrito, montarPedidoDoEscritor, pranchetaDoSite, type EntradaDaPrancheta } from "./prancheta.daemon";
import { temContato } from "./contato";
import { visualDaDemo } from "./demo";
import { visualDoSite } from "./site-proposto";
import { ESCRITO_OK, MATERIAL } from "./escrito.exemplos-de-teste";
import type { PecasEscritas } from "./escrito";

// A Prancheta da Etapa 2 com a IA falsa: direção (1) → escritor (1) → travas (código) → 4 lentes (1). Reprovou nas
// travas ou nas lentes: os motivos voltam ao escritor, até TETO_DE_TENTATIVAS escritas; esgotou, `aprovado: false`
// (o Hub põe o pacote em `revisar_humano`).

const CSS = readFileSync(resolve(__dirname, "../../app/p/[token]/_pacote/pacote.css"), "utf8");
const VISUAL = { paleta: { fundo: "#f7f5f0", texto: "#1a1a1a", acento: "#1f3a5f", apoio: "#e8e4da" }, tipografia: { titulo: "Lora", corpo: "Inter" }, layout: "editorial", tom: "sóbrio e direto", ritmo: "alternado", densidade: "arejada", entrada: "secoes", justificativa: "O site atual é sóbrio, em azul-marinho; a bio fala de sob medida. Serifa nos títulos e azul no acento." };
const ENTRADA: EntradaDaPrancheta = {
  empresa: "Marmoraria Exemplo", segmento: "construtoras", cidade: "Joinville", uf: "SC", site_url: "marmoraria-exemplo.com.br", site_tipo: "proprio",
  sinais: { estetica: [] }, material: MATERIAL,
};
const copia = (): PecasEscritas => JSON.parse(JSON.stringify(ESCRITO_OK));
const comPreco = (): PecasEscritas => { const e = copia(); e.relatorio.resumo = [{ frase: "Fazemos o site por R$ 99.", citacao: "Site lento no celular" }]; return e; };
/** A lente honesta: acha o que a empresa faz e cita o material (lista vazia reprova: falha fechada). */
const FIEL = { alegacoes: [{ trecho: "Atendemos obras residenciais e comerciais", citacao: "Atendemos obras residenciais e comerciais" }] };

type Lente = { ok: boolean; motivo: string };
const OK: Lente = { ok: true, motivo: "ok" };

/** A IA falsa: responde direção, escrita ou revisão conforme o pedido, na ordem das listas dadas. */
function iaFalsa(escritos: unknown[], revisoes: { layout?: Lente; estrategia?: Lente }[] = [{}], fidelidades: unknown[] = [FIEL]) {
  const pedidos = { direcao: [] as string[], escritor: [] as string[], revisao: [] as string[], fidelidade: [] as string[] };
  const ia = async (p: string) => {
    // a refação de direção devolve outra (repetir a reprovada é motivo: o código não gira o layout)
    if (/Defina a direção visual/.test(p)) { pedidos.direcao.push(p); return JSON.stringify(pedidos.direcao.length === 1 ? VISUAL : { ...VISUAL, layout: "cartoes" }); }
    if (/Confira a fidelidade/.test(p)) {
      const f = fidelidades[Math.min(pedidos.fidelidade.length, fidelidades.length - 1)];
      pedidos.fidelidade.push(p);
      return JSON.stringify(f);
    }
    if (/Escreva as quatro peças/.test(p)) {
      const e = escritos[Math.min(pedidos.escritor.length, escritos.length - 1)];
      pedidos.escritor.push(p);
      return typeof e === "string" ? e : JSON.stringify(e);
    }
    const r = revisoes[Math.min(pedidos.revisao.length, revisoes.length - 1)];
    pedidos.revisao.push(p);
    return JSON.stringify({ layout: r.layout ?? OK, estrategia: r.estrategia ?? OK, demo: { layout: OK, estrategia: OK } });
  };
  return { ia, pedidos };
}
const deps = (ia: (p: string) => Promise<string>) => ({ ia, css: CSS });

describe("pranchetaDoSite (Etapa 2: a IA escreve, as travas conferem, as 4 lentes revisam)", () => {
  it("aprova na 1ª: direção, escrita, fidelidade e revisão (4 chamadas); site e demo saem do escrito com o visual, sem o `tom`", async () => {
    const { ia, pedidos } = iaFalsa([ESCRITO_OK]);
    const r = await pranchetaDoSite(ENTRADA, deps(ia));
    expect(r).toMatchObject({ aprovado: true, chamadasIa: 4, tentativas: 1, escrito: ESCRITO_OK });
    expect(r.site!.secoes.map((s) => s.tipo)).toEqual(ESCRITO_OK.site.secoes.map((s) => s.tipo));
    expect(r.visual).toEqual(visualDoSite(r.site!));
    expect(r.visual).not.toHaveProperty("tom");
    expect(visualDaDemo(r.demo!)).toEqual(r.visual);
    // o `tom` vai só à revisora
    expect(pedidos.revisao[0]).toMatch(/tom sóbrio e direto/);
  });

  it("a resposta da IA com cerca de código e texto em volta ainda é lida", async () => {
    const { ia } = iaFalsa([`Aqui está:\n\`\`\`json\n${JSON.stringify(ESCRITO_OK)}\n\`\`\``]);
    expect((await pranchetaDoSite(ENTRADA, deps(ia))).aprovado).toBe(true);
    expect(lerEscrito("sem json nenhum")).toBeNull();
  });

  it("RETRY: reprovou nas travas, os motivos voltam ao escritor na tentativa seguinte; a revisão só vê escrito que passou", async () => {
    const { ia, pedidos } = iaFalsa([comPreco(), ESCRITO_OK]);
    const r = await pranchetaDoSite(ENTRADA, deps(ia));
    expect(r).toMatchObject({ aprovado: true, tentativas: 2 });
    expect(pedidos.escritor).toHaveLength(2);
    expect(pedidos.escritor[0]).not.toMatch(/Corrija/);
    expect(pedidos.escritor[1]).toMatch(/Corrija[\s\S]*relatorio\.resumo\[0\]: preço/);
    expect(pedidos.revisao).toHaveLength(1);
  });

  it("RETRY: reprovou nas lentes, os motivos das lentes voltam ao escritor; layout reprovado pede direção nova", async () => {
    const { ia, pedidos } = iaFalsa([ESCRITO_OK], [{ layout: { ok: false, motivo: "CTA some abaixo da dobra" } }, {}]);
    const r = await pranchetaDoSite(ENTRADA, deps(ia));
    expect(r).toMatchObject({ aprovado: true, tentativas: 2 });
    expect(pedidos.escritor[1]).toMatch(/layout: CTA some abaixo da dobra/);
    expect(pedidos.direcao).toHaveLength(2);
    expect(pedidos.direcao[1]).toMatch(/CTA some abaixo da dobra/);
  });

  it(`TETO: ${TETO_DE_TENTATIVAS} escritas reprovadas → aprovado false com os motivos (o Hub manda a revisar_humano); nada além do teto`, async () => {
    const { ia, pedidos } = iaFalsa([comPreco()]);
    const r = await pranchetaDoSite(ENTRADA, deps(ia));
    expect(r).toMatchObject({ aprovado: false, tentativas: TETO_DE_TENTATIVAS, escrito: null, site: null, demo: null });
    expect(pedidos.escritor).toHaveLength(TETO_DE_TENTATIVAS);
    expect(pedidos.revisao).toHaveLength(0);
    expect(r.motivo).toMatch(/^travas: /);
    expect(r.motivo).toMatch(/travas: relatorio\.resumo\[0\]: preço/);
    expect(r.motivos.length).toBeGreaterThan(0);
  });

  it("TETO nas lentes: sempre reprovado na estratégia → aprovado false com o motivo da lente", async () => {
    const { ia, pedidos } = iaFalsa([ESCRITO_OK], [{ estrategia: { ok: false, motivo: "não leva ao contato" } }]);
    const r = await pranchetaDoSite(ENTRADA, deps(ia));
    expect(r).toMatchObject({ aprovado: false, tentativas: TETO_DE_TENTATIVAS });
    expect(pedidos.revisao).toHaveLength(TETO_DE_TENTATIVAS);
    expect(r.motivo).toMatch(/estrategia: não leva ao contato/);
  });

  it("FIDELIDADE: alegação sem lastro reprova antes da revisão e volta ao escritor com o trecho", async () => {
    const semLastro = { alegacoes: [{ trecho: "em uma quinzena", citacao: null }] };
    const { ia, pedidos } = iaFalsa([ESCRITO_OK], [{}], [semLastro, FIEL]);
    const r = await pranchetaDoSite(ENTRADA, deps(ia));
    expect(r).toMatchObject({ aprovado: true, tentativas: 2 });
    expect(pedidos.revisao).toHaveLength(1);
    expect(pedidos.escritor[1]).toMatch(/fidelidade: “em uma quinzena” é alegação sem lastro/);
  });

  it("FIDELIDADE: citação que não está no material reprova até o teto (o pacote vai a revisar_humano)", async () => {
    const inventada = { alegacoes: [{ trecho: "a segunda maior de Joinville", citacao: "a segunda maior de Joinville" }] };
    const { ia, pedidos } = iaFalsa([ESCRITO_OK], [{}], [inventada]);
    const r = await pranchetaDoSite(ENTRADA, deps(ia));
    expect(r).toMatchObject({ aprovado: false, tentativas: TETO_DE_TENTATIVAS });
    expect(pedidos.revisao).toHaveLength(0);
    expect(r.motivo).toMatch(/^fidelidade: /);
  });

  it("MOTIVOS ACUMULADOS: a 3ª escrita leva os motivos da 1ª (travas) E da 2ª (lente), sem repetir; a direção nova leva os acumulados", async () => {
    const { ia, pedidos } = iaFalsa([comPreco(), ESCRITO_OK, ESCRITO_OK], [{ layout: { ok: false, motivo: "CTA invisível" } }, {}]);
    const r = await pranchetaDoSite(ENTRADA, deps(ia));
    expect(r).toMatchObject({ aprovado: true, tentativas: 3 });
    expect(pedidos.escritor[2]).toMatch(/relatorio\.resumo\[0\]: preço[\s\S]*layout: CTA invisível/);
    expect(pedidos.escritor[2].match(/relatorio\.resumo\[0\]: preço/g)).toHaveLength(1);
    expect(pedidos.direcao[1]).toMatch(/relatorio\.resumo\[0\]: preço/);
  });

  it("material inválido: não chama IA nenhuma e não aprova", async () => {
    const { ia, pedidos } = iaFalsa([ESCRITO_OK]);
    const r = await pranchetaDoSite({ ...ENTRADA, material: { versao: 2 } }, deps(ia));
    expect(r).toMatchObject({ aprovado: false, chamadasIa: 0 });
    expect(pedidos.escritor).toHaveLength(0);
  });

  it("o pedido do escritor leva o material, a direção e o esquema fechado, sem contato nem preço como exemplo", () => {
    const p = montarPedidoDoEscritor(MATERIAL, { ...VISUAL, origem: "prancheta" } as never, []);
    expect(p).toMatch(/Escreva as quatro peças/);
    expect(p).toContain("Bancadas e pias sob medida em granito há 12 anos.");
    expect(p).toContain("Pedras do Vale");
    expect(p).toMatch(/"proposta"[\s\S]*"relatorio"[\s\S]*"site"[\s\S]*"demo"/);
    expect(p).toMatch(/editorial/);
    expect(temContato(p)).toBe(false);
    expect(p).not.toMatch(/R\$\s?\d/);
  });

  it("os documentos que a revisão mede são as páginas públicas, com a CSP e noindex", async () => {
    const { ia } = iaFalsa([ESCRITO_OK]);
    const r = await pranchetaDoSite(ENTRADA, deps(ia));
    const site = documentoDoSite(r.site!, MATERIAL.empresa, CSS);
    const demo = documentoDaDemo(r.demo!, MATERIAL.empresa, CSS, r.visual);
    for (const h of [site, demo]) {
      expect(h).toMatch(/<meta name="robots" content="noindex, nofollow">/);
      expect(h).toMatch(/Content-Security-Policy/);
    }
    expect(site).toContain("Serviço impecável, entregaram no prazo.");
  });
});

describe("sem versão magra (25/11): porteiro do material e a seção destaques", () => {
  it("material insuficiente (U < 4 e nenhum item): não chama IA nenhuma e vai a revisar_humano com o motivo fixo", async () => {
    const { montarMaterial } = await import("./material");
    const pobre = montarMaterial({ lead: { nome: "Marmoraria Exemplo", segmento: "construtoras", cidade: "Joinville", uf: "SC", bio: "Fazemos bancadas.", site_url: "marmoraria-exemplo.com.br", site_tipo: "proprio" }, necessidades: [], concorrentes: [] });
    const { ia, pedidos } = iaFalsa([ESCRITO_OK]);
    const r = await pranchetaDoSite({ ...ENTRADA, material: pobre }, deps(ia));
    expect(r).toMatchObject({ aprovado: false, chamadasIa: 0, tentativas: 0, motivo: "material insuficiente para página completa" });
    expect(pedidos.escritor).toHaveLength(0);
    expect(pedidos.direcao).toHaveLength(0);
  });

  it("o pedido do escritor manda usar o material: frases, seções e destaques com os itens", () => {
    const p = montarPedidoDoEscritor(MATERIAL, { ...VISUAL, origem: "prancheta" } as never, []);
    expect(p).toMatch(/"tipo": "destaques"/);
    expect(p).toMatch(/USE O MATERIAL/);
    expect(p).not.toMatch(/Rótulos fechados|titulo_destaques: Destaques/);
  });

  it("a página renderiza os destaques, iguais, com o título", () => {
    const site = { versao: 1 as const, nicho: "construtoras", tom: "pinho" as never, cta: { rotulo: "Pedir orçamento" }, fontes: [], secoes: [
      { tipo: "hero" as const, titulo: "Marmoraria Exemplo", local: "Joinville, SC" },
      { tipo: "destaques" as const, titulo: "Trabalhos", itens: ["Cozinha Vila Nova – Joinville", "Lavabo Jardim América – Joinville"] },
    ] };
    const html = documentoDoSite(site, "Marmoraria Exemplo", CSS);
    expect(html).toMatch(/data-secao="destaques"/);
    expect(html).toContain("Trabalhos");
    expect(html).toContain("Cozinha Vila Nova – Joinville");
    expect(html).toContain("Lavabo Jardim América – Joinville");
  });
});

describe("TUDO IA (dono, 25/11): direção e rótulos são da IA; o código só valida", () => {
  it("a direção falha até o teto: o pacote não sai (revisar_humano), o escritor nem é chamado, e nada do nicho entra", async () => {
    const pedidos: string[] = [];
    const ia = async (p: string) => { pedidos.push(p); return "não sei"; };
    const r = await pranchetaDoSite(ENTRADA, deps(ia));
    expect(r).toMatchObject({ aprovado: false, site: null, tentativas: 0 });
    expect(r.motivo).toMatch(/^direção visual/);
    expect(pedidos.some((p) => /Escreva as quatro peças/.test(p))).toBe(false);
  });

  it("a estética do site atual (lida do HTML do lead) vai ao pedido da direção; o visual gravado leva ritmo, densidade e entrada", async () => {
    const { ia, pedidos } = iaFalsa([ESCRITO_OK]);
    const lerSite = async (url: string) => (url === "https://marmoraria-exemplo.com.br" ? `<meta name="theme-color" content="#7A4E2D"><style>h1{font-family:'Lora'}</style>` : null);
    const r = await pranchetaDoSite(ENTRADA, { ...deps(ia), lerSite });
    expect(pedidos.direcao[0]).toContain("#7a4e2d");
    expect(pedidos.direcao[0]).toMatch(/fontes do site atual: Lora/);
    expect(r.visual).toMatchObject({ ritmo: "alternado", densidade: "arejada", entrada: "secoes" });
    expect(r.visual).not.toHaveProperty("justificativa");
    expect(r.motivo).toMatch(/direção própria do lead/);
  });

  it("o pedido do escritor não traz lista fechada de rótulos: pede rótulo escrito, com as travas", () => {
    const p = montarPedidoDoEscritor(MATERIAL, { ...VISUAL, origem: "prancheta" } as never, []);
    expect(p).not.toMatch(/Rótulos fechados/);
    expect(p).toMatch(/R = rótulo que você escreve/);
    expect(p).toMatch(/sem promessa/);
  });

  it("a página aplica o ritmo e a densidade do visual da IA, sem o tom, o acento nem o herói do nicho", async () => {
    const { ia } = iaFalsa([ESCRITO_OK]);
    const r = await pranchetaDoSite(ENTRADA, deps(ia));
    const raiz = /<div class="pk pk-site"[^>]*>/.exec(documentoDoSite(r.site!, MATERIAL.empresa, CSS))![0];
    expect(raiz).toMatch(/data-ritmo="alternado"/);
    expect(raiz).toMatch(/data-densidade="arejada"/);
    expect(raiz).toMatch(/data-entrada="secoes"/);
    expect(raiz).not.toMatch(/data-tom=|data-acento=|data-heroi=|data-prova=/);
  });
});

describe("o laço sem humano (20270125): o ciclo novo parte do histórico", () => {
  const HIST = ["ciclo 1: travas: proposta.titulo: o número “300” não está no material", "ciclo 1: layout: o herói repete o nome da empresa"];

  it("a 1ª escrita do ciclo já leva as notas dos ciclos anteriores; a direção leva só as de layout/direção", async () => {
    const { ia, pedidos } = iaFalsa([ESCRITO_OK]);
    const r = await pranchetaDoSite({ ...ENTRADA, historico: HIST }, deps(ia));
    expect(r.aprovado).toBe(true);
    for (const h of HIST) expect(pedidos.escritor[0]).toContain(h);
    expect(pedidos.direcao[0]).toContain(HIST[1]);
    expect(pedidos.direcao[0]).not.toContain(HIST[0]);
  });

  it("sem histórico (1º ciclo), o pedido do escritor não tem bloco de correção", async () => {
    const { ia, pedidos } = iaFalsa([ESCRITO_OK]);
    await pranchetaDoSite(ENTRADA, deps(ia));
    expect(pedidos.escritor[0]).not.toMatch(/Corrija estes problemas/);
  });

  it("histórico fora do formato (não lista, item não texto) é ignorado", async () => {
    const { ia, pedidos } = iaFalsa([ESCRITO_OK]);
    await pranchetaDoSite({ ...ENTRADA, historico: [7, null, "ciclo 2: travas: x"] as unknown as string[] }, deps(ia));
    expect(pedidos.escritor[0]).toContain("ciclo 2: travas: x");
    await pranchetaDoSite({ ...ENTRADA, historico: "travas" as unknown as string[] }, deps(iaFalsa([ESCRITO_OK]).ia));
  });
});

describe("TUDO IA: a revisora não recebe escolha do código", () => {
  it("o pedido da revisão não traz a plataforma fixa nem o tom do nicho; traz o tom da direção da IA", async () => {
    const { ia, pedidos } = iaFalsa([ESCRITO_OK]);
    await pranchetaDoSite(ENTRADA, deps(ia));
    expect(pedidos.revisao[0]).not.toMatch(/plataforma da demonstração/);
    expect(pedidos.revisao[0]).toMatch(/Segmento do lead: construtoras\./);
    expect(pedidos.revisao[0]).toMatch(/tom sóbrio e direto/);
  });
});

describe("TUDO IA: o escritor sabe que decide o monograma e os textos do contato e do rodapé", () => {
  it("o esquema do pedido descreve `monograma` e `textos` (nota do contato e título das fontes)", () => {
    const p = montarPedidoDoEscritor(MATERIAL, { ...VISUAL, layout: "editorial", tom: "sóbrio", ritmo: "claro", densidade: "padrao", entrada: "heroi", justificativa: "x".repeat(50), origem: "prancheta" }, []);
    expect(p).toMatch(/"monograma"\?/);
    expect(p).toMatch(/"textos"\?: \{ "notaDoContato"/);
    expect(p).not.toMatch(/vazio, o herói mostra as iniciais do nome/);
  });
});
