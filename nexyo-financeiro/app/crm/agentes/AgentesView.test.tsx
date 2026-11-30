import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { lerAba, type Aba } from "@/lib/agentes/abas";
import { montarAoVivo, type FontesAoVivo } from "@/lib/agentes/aoVivo";
import { catalogoDaTela, recortarCatalogo } from "@/lib/agentes/catalogo";
import { AREAS, ROTULO_DO_MEMBRO } from "@/lib/agentes/equipe";
import { MASCOTES } from "@/lib/agentes/mascotes";
import { AgentesView } from "./AgentesView";
import { semCaminhos } from "./CatalogoInterno";
import { quandoNoRegistro } from "./ArvoreAoVivo";

const AGORA = Date.parse("2026-11-21T12:00:00.000Z");
const ha = (s: number) => new Date(AGORA - s * 1000).toISOString();
const catalogo = catalogoDaTela();
const fontes = (f: Partial<FontesAoVivo> = {}): FontesAoVivo => ({
  agora: AGORA, papeis: catalogo.papeis, pedidos: [], buscas: [], pacotes: [], eventos: [], daemon: null, pontes: null, ...f,
});
const view = (aba: Aba, f: Partial<FontesAoVivo> = {}, extra: { interno?: boolean; selecionado?: "atlas" | "pena" | "radar" | "escudo" } = {}) =>
  renderToStaticMarkup(
    <AgentesView
      catalogo={recortarCatalogo(catalogo, extra.interno ?? true)} aoVivo={montarAoVivo(fontes(f))} abaInicial={aba} agora={AGORA}
      pessoas={3} selecionadoInicial={extra.selecionado ?? null}
    />,
  );

describe("vistas", () => {
  it("interno vê quatro vistas; o cliente vê Árvore ao vivo, Equipe e Caminho da tarefa, e ?aba=catalogo cai na árvore", () => {
    const html = view("equipe");
    expect(html.match(/role="tab"/g)).toHaveLength(4);
    expect(html).toMatch(/aria-selected="true"[^>]*tabindex="0"[^>]*>Equipe/);
    const cliente = view("catalogo", {}, { interno: false });
    expect(cliente.match(/role="tab"/g)).toHaveLength(3);
    expect(cliente).toMatch(/aria-selected="true"[^>]*>Árvore ao vivo/);
    expect(cliente).not.toContain("agentes/_base.md");
  });

  it("?aba= antigo (arvore, lista) vira catálogo; desconhecido cai na árvore", () => {
    expect(lerAba("lista")).toBe("catalogo");
    expect(lerAba("arvore")).toBe("catalogo");
    expect(lerAba("equipe")).toBe("equipe");
    expect(lerAba("caminho")).toBe("caminho");
    expect(lerAba("x")).toBe("ao-vivo");
    expect(lerAba(["equipe"])).toBe("ao-vivo");
    expect(lerAba("constructor")).toBe("ao-vivo");
  });
});

describe("Árvore ao vivo", () => {
  it("vazia: quinze mascotes agrupados por área, ninguém rodando, nenhuma barra e nenhum % inventado", () => {
    const html = view("ao-vivo");
    for (const m of MASCOTES.filter((x) => x !== "prancheta")) expect(html).toContain(`/agentes/${m}.webp`);
    for (const a of AREAS.filter((x) => x.id !== "coordenacao")) expect(html).toContain(`aria-label="${a.nome}"`);
    expect(html).toMatch(/data-fluxo="revisa"[^>]*><button[^>]*aria-label="Balança, Revisor comercial/);
    expect(html).toContain("15 agentes · 0 rodando");
    expect(html).toContain("3 pessoas");
    expect(html).not.toContain('role="meter"');
    expect(html).not.toMatch(/\d+%/);
    expect(html).toContain("Registro ao vivo");
    expect(html).toContain("Nenhum evento ainda.");
  });

  it("com dados: Pena rodando com o progresso, Radar em falha pela busca, cota do Escudo com barra medida", () => {
    const html = view("ao-vivo", {
      pedidos: [{ id: "p1", papel: "redator", pergunta: "Escreva a proposta", status: "em_andamento", progresso: "Lendo os fatos do lead", criado_em: ha(90), iniciado_em: ha(60), respondido_em: null }],
      buscas: [{ id: "b1", resumo: "dentistas em Joinville", status: "falhou", achados: 0, erro: "tempo esgotado", criado_em: ha(900), atualizado_em: ha(600) }],
      cota: { enviados: 12, teto: 60 },
    });
    expect(html).toContain("1 rodando");
    expect(html).toContain("1 com falha");
    expect(html).toMatch(/aria-label="Pena, Redator, rodando"/);
    expect(html).toContain("Lendo os fatos do lead");
    expect(html).toMatch(/aria-label="Radar, Prospecção, com falha"/);
    expect(html).toContain("· falhou");
    expect(html).toMatch(/role="meter"[^>]*aria-valuemax="60"[^>]*aria-valuenow="12"/);
    expect(html).toContain("12/60");
    expect(html).toMatch(/<b>Pena<\/b> começou o pedido/);
  });

  it("detalhe: Radar mostra o que travou, a regra, os subagentes e o histórico; volta ao registro", () => {
    const html = view("ao-vivo", {
      buscas: [{ id: "b1", resumo: "dentistas em Joinville", status: "falhou", achados: 0, erro: "tempo esgotado", criado_em: ha(900), atualizado_em: ha(600) }],
    }, { selecionado: "radar" });
    expect(html).toContain("O que travou");
    expect(html).toContain("Busca: tempo esgotado");
    expect(html).toContain("Faz · revisado por Balança");
    expect(html).toContain("Nunca envia mensagem");
    expect(html).toContain("Subagentes");
    expect(html).toContain("Qualificação");
    expect(html).toContain("Histórico");
    expect(html).toContain("Registro ao vivo");
    expect(html).toMatch(/aria-pressed="true"[^>]*aria-label="Radar/);
  });

  it("detalhe de papel do Claude lista as ferramentas de permissoes.json", () => {
    const html = view("ao-vivo", {}, { selecionado: "pena" });
    expect(html).toContain("Ferramentas");
    expect(html).toContain("Proposta rascunhar");
  });

  it("fonte que falhou vira aviso na tela", () => {
    expect(view("ao-vivo", { avisos: ["os pacotes"] })).toContain("Não deu para ler os pacotes nesta rodada.");
  });
});

describe("Registro ao vivo: quando", () => {
  const agora = Date.parse("2026-11-21T15:00:00.000Z");
  it("hoje (em São Paulo) mostra só a hora; outro dia mostra a data; outro ano, a data com o ano", () => {
    expect(quandoNoRegistro("2026-11-21T14:59:00.000Z", agora)).toBe("11:59");
    expect(quandoNoRegistro("2026-11-21T02:30:00.000Z", agora)).toBe("20/11 23:30");
    expect(quandoNoRegistro("2026-09-22T11:51:00.000Z", agora)).toBe("22/09 08:51");
    expect(quandoNoRegistro("2025-12-30T12:00:00.000Z", agora)).toBe("30/12/2025 09:00");
    expect(quandoNoRegistro("lixo", agora)).toBe("");
  });

  it("evento antigo no registro sai com a data, e o cabeçalho não promete 'há pouco'", () => {
    const html = view("ao-vivo", { eventos: [{ id: "e1", tipo: "mensagem_enviada", texto: "enviado 1/3", created_at: "2026-09-22T11:51:00.000Z", lead: "Lead" }] });
    expect(html).toMatch(/<time dateTime="2026-09-22T11:51:00.000Z"[^>]*>22\/09 08:51<\/time>/);
    expect(html).not.toContain("há pouco");
  });
});

describe("Equipe", () => {
  const buscas = [{ id: "b2", resumo: "clínicas", status: "concluida" as const, achados: 32, erro: null, criado_em: ha(3000), atualizado_em: ha(1200) }];
  it("um cartão enxuto por agente: mascote, nome, cargo e uma linha de estado; o detalhe fica no painel", () => {
    const html = view("equipe", { buscas, inicioDoDia: ha(6 * 3600) });
    expect(html.match(/<button type="button" class="[^"]*cartao[^"]*"/g)).toHaveLength(15);
    expect(html).not.toContain("Nunca move dinheiro");
    expect(html).not.toContain("32 empresas hoje");
    expect(html).toMatch(/cartaoEstado[^"]*" id="cartao-cofre" data-estado="sem_definicao"><i aria-hidden="true"><\/i>Sem definição</);
    const painel = view("equipe", { buscas, inicioDoDia: ha(6 * 3600) }, { selecionado: "radar" });
    expect(painel).toContain("32 empresas hoje");
    expect(painel).toContain("Nunca envia mensagem");
  });

  it("o leitor de tela ouve o estado uma vez: o rótulo diz quem é, a descrição diz o estado", () => {
    const html = view("equipe");
    const botao = html.match(/<button type="button" class="[^"]*cartao[^"]*"[^>]*aria-label="(Cofre[^"]*)" aria-describedby="(cartao-cofre)"/);
    expect(botao?.[1]).toBe("Cofre, Caixa e cobrança, revisado por Ábaco");
    expect(botao?.[1]).not.toMatch(/sem definição/i);
    expect(html.match(/id="cartao-cofre"/g)).toHaveLength(1);
    expect(html).toMatch(/id="cartao-cofre" data-estado="sem_definicao"><i aria-hidden="true"><\/i>Sem definição</);
  });

  it("o par faz → revisa fica na mesma linha; revisor de dois autores ocupa as duas linhas, uma vez só", () => {
    const html = view("equipe");
    expect(html).toContain('aria-label="Ábaco, Revisor de gestão, revisa Ritmo e Cofre"');
    expect(html).toContain('aria-label="Escudo, Segurança e cota, revisa Trilho e Farol"');
    expect(html).toContain('aria-label="Radar, Prospecção, revisado por Balança"');
    expect(html.match(/aria-label="Ábaco,/g)).toHaveLength(1);
    expect(html).toMatch(/grid-row:1 \/ span 2"><button[^>]*aria-label="Ábaco,/);
  });
});

describe("Caminho da tarefa", () => {
  it("sete passos, três portões, os pares com modelo diferente e o que só anda com aval", () => {
    const html = view("caminho");
    expect(html.match(/data-portao="\d"/g)).toHaveLength(3);
    for (const t of ["Faz", "Revisa, com outro modelo", "Atlas aprova", "Farol publica", "Trilho registra"]) expect(html).toContain(`<b>${t}</b>`);
    expect(html).toContain("Quem revisa quem");
    expect(html).toContain("Só com o aval de uma pessoa");
    expect(html).toContain("Enviar a um lead");
  });
});

describe("Catálogo (interno)", () => {
  it("prompt por papel, regras de base e a equipe de desenvolvimento, sem caminho interno do repositório na tela", () => {
    const html = view("catalogo");
    expect(html).toContain("Prompt do papel");
    expect(html).toContain("Regras de base, valem para todos os papéis");
    expect(html).toContain("Equipe de desenvolvimento");
    expect(html).toContain("nexyo-seguranca");
    const texto = html.replace(/<pre[\s\S]*?<\/pre>/g, "").replace(/<[^>]+>/g, " ");
    expect(texto).not.toMatch(/agentes\/|\.md\b|permissoes\.json|\.claude\/|nexyo-financeiro\/|app\/api|lib\//);
  });

  it("explica as duas listas: 15 agentes na Equipe, papéis do daemon aqui, e a qual agente cada papel serve", () => {
    const html = view("catalogo");
    expect(html).toMatch(/A Equipe mostra os 15 agentes do workflow/);
    expect(html).toMatch(/os 7 papéis que o daemon do Claude atende/);
    for (const [papel, agente] of [["Redator", "Pena"], ["Qualificador", "Radar"], ["Geral", "Atlas"], ["Atendente", "Farol"]]) {
      expect(html, papel).toMatch(new RegExp(`${papel}</h3>[\\s\\S]*?Na Equipe: <b>${agente}</b>`));
    }
  });

  it("a Prancheta (o antigo designer) aparece declarada, sem selo de previsto nem 'sem modelo'", () => {
    const html = view("catalogo");
    expect(html).not.toContain(">Designer</h3>");
    const prancheta = html.slice(html.indexOf(">Prancheta</h3>"), html.indexOf(">Prancheta</h3>") + 1200);
    expect(prancheta).not.toMatch(/Previsto|sem modelo|não existe|recusa/);
    expect(html).toMatch(/\/agentes\/prancheta\.webp[^<]*\/>[\s\S]{0,300}>Prancheta<\/h3>/);
    expect(prancheta).not.toContain("Na Equipe:");
  });
});

describe("semCaminhos", () => {
  it("tira só o caminho entre crases, com a preposição dele; texto corrido com barra fica inteiro", () => {
    expect(semCaminhos("Use quando a tarefa mexe em rotas de `nexyo-financeiro/app/api/**`, server actions ou contrato consumido pela extensão (`ponte-extensao`).")).toBe("Use quando a tarefa mexe em rotas, server actions ou contrato consumido pela extensão (ponte-extensao).");
    expect(semCaminhos("Consulta do Supabase (`nexyo-financeiro/supabase/`, `lib/crm/data.ts`).")).toBe("Consulta do Supabase.");
    expect(semCaminhos("isolamento entre orgs ou `proxy.ts`.")).toBe("isolamento entre orgs.");
    expect(semCaminhos("deploy: `npm run gates`, Vercel")).toBe("deploy: npm run gates, Vercel");
    for (const livre of ["Cobre entrada/saída e 24/7 sempre", "precisa de A e/ou B", "Veja https://exemplo.com/doc agora", "teste A/B do texto"]) expect(semCaminhos(livre)).toBe(livre);
  });
});

describe("CSS da tela", () => {
  const css = readFileSync(resolve(__dirname, "arvore.module.css"), "utf8");
  it("o nome do agente nunca trunca; o cargo e a linha de estado cedem antes", () => {
    const nome = css.match(/\.cartaoNome b \{([^}]*)\}/)?.[1] ?? "";
    expect(nome).toMatch(/white-space: nowrap/);
    expect(nome).not.toMatch(/ellipsis|overflow: hidden/);
    expect(css).toMatch(/\.cartaoNome small \{[^}]*text-overflow: ellipsis/);
  });

  it("estado discreto: sem selo no cartão, cor só no que roda, espera, guarda ou falha; não medido esmaecido", () => {
    const html = view("equipe");
    expect(html).not.toMatch(/class="[^"]*cartao[^"]*"[^>]*>[^]*?class="[^"]*\bchip\b/);
    expect(css).toMatch(/\.cartaoEstado \{[^}]*color: var\(--nevoa\)/);
    expect(css).toMatch(/\.cartaoEstado\[data-estado="falhou"\] \{ color: var\(--nx-sys-red\); \}/);
    expect(css).toMatch(/\.cartao \{[^}]*min-height: 64px/);
  });

  it("alvo de 44 px nas vistas, painel embaixo abaixo de 1100 px e movimento reduzido respeitado", () => {
    expect(css).toMatch(/\.aba \{[^}]*min-height: 44px/);
    expect(css).toMatch(/@media \(max-width: 1100px\) \{[\s\S]*\.grade \{ grid-template-columns: minmax\(0, 1fr\); \}/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*\.luz\[data-luz="on"\][^{]*\{ animation: none; \}/);
  });
});
