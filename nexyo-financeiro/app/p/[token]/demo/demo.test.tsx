import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { temContato } from "@/lib/pacotes/contato";
import { RESPOSTA_DE_TRANSBORDO, type Demo, type DemoAgente } from "@/lib/pacotes/demo";
import { CADASTRO_PUBLICO, LEAD, TELEFONE, TOKEN, textoDe, type LinhaPublica } from "../_pacote/exemplos-de-teste";
import { DemoInterativa } from "./DemoInterativa";

const estado = vi.hoisted(() => ({ linhas: [] as unknown[] }));
vi.mock("@/lib/crm/data", () => ({ crmDb: () => ({ rpc: () => Promise.resolve({ data: estado.linhas, error: null }) }) }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));

import PaginaDaDemo, { metadata } from "./page";

const base = {
  versao: 1 as const, empresa: LEAD.nome,
  necessidade: { tipo: "agente" as const, titulo: "Perguntas sem resposta nos comentários", evidencia: "3 perguntas de clientes sem resposta em 30 dias", fonte: "https://www.instagram.com/padariaexemplo/", gravidade: 3 as const },
};
const AGENTE: DemoAgente = {
  ...base, tipo: "agente_whatsapp",
  perguntas: [
    { pergunta: "Vocês abrem no domingo?" },
    { pergunta: "onde fica a padaria" },
    { pergunta: "Quanto custa o pão de fermentação natural?" },
  ],
  respostas: [
    { pergunta: "Vocês abrem no domingo?", resposta: "A nossa página informa: “aberto de terça a domingo, das 7h às 19h”.", fonte: "https://padaria-exemplo.com.br", transbordo: false },
    { pergunta: "onde fica a padaria", resposta: "Estamos em Florianópolis, SC.", fonte: "cidade observada na prospecção", transbordo: false },
    { pergunta: "Quanto custa o pão de fermentação natural?", resposta: RESPOSTA_DE_TRANSBORDO, fonte: null, transbordo: true },
  ],
};
const linha = (extra: Partial<LinhaPublica> = {}): LinhaPublica => ({ status: "pronto", ...CADASTRO_PUBLICO, demo: AGENTE, site: null, ...extra });
const abrir = async () => renderToStaticMarkup(await PaginaDaDemo({ params: Promise.resolve({ token: TOKEN }) }));
const chips = (html: string) => [...html.matchAll(/<button[^>]*data-pergunta[^>]*>(.*?)<\/button>/g)].map((m) => textoDe(m[1]).trim());

beforeEach(() => { estado.linhas = [linha()]; });

describe("demo interativa", () => {
  it("os chips são as perguntas GRAVADAS (escritas pela IA e conferidas pelas travas): a página não regenera", async () => {
    const html = await abrir();
    expect(chips(html)).toEqual(AGENTE.perguntas.map((p) => p.pergunta));
  });

  it("demo sem pergunta observada não ganha chip inventado", () => {
    const html = renderToStaticMarkup(<DemoInterativa empresa={LEAD.nome} demo={{ ...AGENTE, perguntas: [], respostas: [] }} hrefDoSite={null} />);
    expect(chips(html)).toEqual([]);
    expect(html).not.toContain("<button");
    expect(textoDe(html)).toContain("Perguntas sem resposta nos comentários");
  });

  it("o topo diz para quem é e quem fez", async () => {
    expect(textoDe(await abrir())).toContain("Demonstração para Padaria Exemplo · feita pela Nexyo");
  });

  it("o rodapé não lista perguntas nem fontes de terceiros", async () => {
    const html = await abrir();
    const rodape = textoDe(html.slice(html.indexOf("<footer")));
    expect(rodape).not.toMatch(/De onde vieram|lida em|Vocês abrem no domingo/);
  });

  it("a conversa começa sem resposta nenhuma; pergunta feita mostra a resposta gravada, e o transbordo se identifica", () => {
    const vazio = renderToStaticMarkup(<DemoInterativa empresa={LEAD.nome} demo={AGENTE} hrefDoSite={null} />);
    expect(vazio).not.toContain("Estamos em Florianópolis");
    const feito = textoDe(renderToStaticMarkup(<DemoInterativa empresa={LEAD.nome} demo={AGENTE} hrefDoSite={null} perguntadas={[1, 2]} />));
    expect(feito).toContain("Estamos em Florianópolis, SC.");
    expect(feito).toContain(RESPOSTA_DE_TRANSBORDO);
    expect(feito).toContain("Sem informação pública para responder");
    expect(feito).not.toContain("aberto de terça a domingo");
  });

  it("fica fora de buscador e sem referrer", () => {
    expect(metadata.robots).toMatchObject({ index: false, follow: false });
    expect(metadata.referrer).toBe("no-referrer");
  });

  it("404 para pacote em `gerando`, para pacote sem demo e para demo com telefone", async () => {
    estado.linhas = [linha({ status: "gerando" })];
    await expect(abrir()).rejects.toThrow("NEXT_NOT_FOUND");
    estado.linhas = [linha({ demo: null })];
    await expect(abrir()).rejects.toThrow("NEXT_NOT_FOUND");
    const comTelefone: Demo = { ...AGENTE, respostas: [{ ...AGENTE.respostas[0], resposta: `Chame no ${TELEFONE}` }, ...AGENTE.respostas.slice(1)] };
    estado.linhas = [linha({ demo: comTelefone })];
    await expect(abrir()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("os outros três formatos renderizam o que a Task 1 gravou, marcados como ilustrativos", () => {
    const nec = { ...base.necessidade, tipo: "plataforma" as const, titulo: "Agendamento só por mensagem" };
    const plataforma: Demo = { ...base, necessidade: nec, tipo: "plataforma", modelo: "agendamento", ilustrativo: true, passos: ["Escolher o serviço", "Escolher dia e horário", "Confirmar o agendamento"], servicos: ["Corte", "Barba"] };
    const sistema: Demo = { ...base, necessidade: { ...nec, tipo: "sistema", titulo: "Orçamento pedido por comentário" }, tipo: "sistema_orcamento", ilustrativo: true, campos: ["O que você precisa", "Medidas ou quantidade", "Quando precisa"], andamento: ["Pedido recebido", "Em análise", "Orçamento enviado"] };
    const antes: Demo = { ...base, necessidade: { ...nec, tipo: "site_falha", titulo: "Site fora do ar" }, tipo: "site_antes_depois", antes: { titulo: "Site fora do ar", evidencia: "HTTP 503 em 20/11", fonte: "https://padaria-exemplo.com.br" }, depois: { ilustrativo: true, itens: ["Página que abre e responde no celular"] } };
    const de = (demo: Demo) => textoDe(renderToStaticMarkup(<DemoInterativa empresa={LEAD.nome} demo={demo} hrefDoSite="/p/x/site" />));
    const p = de(plataforma);
    for (const t of [...plataforma.passos, ...plataforma.servicos, "Ilustrativo", "Demonstração para Padaria Exemplo · feita pela Nexyo"]) expect(p).toContain(t);
    const s = de(sistema);
    for (const t of [...sistema.campos, ...sistema.andamento, "Ilustrativo"]) expect(s).toContain(t);
    const a = de(antes);
    for (const t of ["Site fora do ar", "HTTP 503 em 20/11", "Antes", "Depois"]) expect(a).toContain(t);
    for (const html of [p, s, a]) expect(temContato(html)).toBe(false);
    // sem achado medido que a página resolva, o lado "Depois" não aparece (revisora, 23/11)
    const vazio = de({ ...antes, depois: { ilustrativo: true, itens: [] } } as Demo);
    expect(vazio).toContain("Site fora do ar");
    expect(vazio).not.toContain("Depois");
    expect(vazio).not.toContain("O que a página proposta resolve");
  });
});

describe("a demo com a direção visual do lead (Prancheta, 24/11): as mesmas variáveis e fontes do site", () => {
  const VISUAL = { paleta: { fundo: "#f7f5f0", texto: "#1a1a1a", acento: "#1f3a5f", apoio: "#e8e4da" }, tipografia: { titulo: "Lora", corpo: "Inter" }, layout: "editorial" as const, tom: "sóbrio" };
  it("aplica as cores e as fontes como variáveis e o layout em data-visual", () => {
    const html = renderToStaticMarkup(<DemoInterativa empresa={LEAD.nome} demo={{ ...AGENTE, visual: VISUAL }} hrefDoSite={null} />);
    expect(html).toMatch(/class="pk pk-demo"[^>]*data-visual="editorial"/);
    expect(html).toContain("--pk-v-fundo:#f7f5f0");
    expect(html).toContain("--pk-v-acento:#1f3a5f");
    expect(html).toMatch(/--pk-v-fonte-titulo:&quot;Lora&quot;/);
  });
  it("visual inválido (fora do esquema ou sem contraste) não entra; sem visual, a demo de sempre", () => {
    const ruim = renderToStaticMarkup(<DemoInterativa empresa={LEAD.nome} demo={{ ...AGENTE, visual: { ...VISUAL, paleta: { ...VISUAL.paleta, texto: "#f7f5f0" } } }} hrefDoSite={null} />);
    expect(ruim).not.toContain("data-visual");
    expect(renderToStaticMarkup(<DemoInterativa empresa={LEAD.nome} demo={AGENTE} hrefDoSite={null} />)).not.toContain("--pk-v-");
  });
});

describe("o depois da demo não repete a prévia do site proposto", () => {
  it("item do depois igual à chamada da prévia não aparece de novo", async () => {
    const { DemoInterativa: D } = await import("./DemoInterativa");
    const demo = { versao: 1, empresa: LEAD.nome, nicho: "alimentacao", tipo: "site_antes_depois",
      necessidade: { tipo: "site_falha", titulo: "Site lento", evidencia: "8 segundos", fonte: null, gravidade: 2 },
      antes: { titulo: "Site lento", evidencia: "8 segundos", fonte: null },
      depois: { ilustrativo: true, itens: ["Pão fresco no seu bairro", "Fornada diária"] } } as unknown as Demo;
    const site = { versao: 1, nicho: "alimentacao", tom: "laranja", fontes: [], cta: { rotulo: "Fazer uma encomenda" },
      secoes: [{ tipo: "hero", titulo: "Padaria Exemplo", local: null, chamada: "Pão fresco no seu bairro." }] } as never;
    const t = textoDe(renderToStaticMarkup(<D empresa={LEAD.nome} demo={demo} hrefDoSite={null} site={site} />));
    expect(t.match(/Pão fresco no seu bairro/g)?.length).toBe(1);
    expect(t).toContain("Fornada diária");
  });
});
