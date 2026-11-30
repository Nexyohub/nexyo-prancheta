// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup as html } from "react-dom/server";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/crm/piloto", useSearchParams: () => new URLSearchParams() }));
const lerAcao = vi.hoisted(() => vi.fn());
vi.mock("@/app/crm/piloto/actions", () => ({ lerPilotoAoVivoAction: lerAcao }));

import PilotoAoVivo from "./PilotoAoVivo";
import { demoAoVivo } from "./demo-ao-vivo";

const AGORA = new Date("2026-11-24T15:00:00Z");
let raiz: Root | null = null;
let alvo: HTMLElement;

beforeEach(() => { alvo = document.createElement("div"); document.body.appendChild(alvo); });
afterEach(() => { act(() => raiz?.unmount()); raiz = null; alvo.remove(); vi.useRealTimers(); lerAcao.mockReset(); });

const montar = (modo: "real" | "demo" = "demo", inicial = demoAoVivo(AGORA)) => {
  raiz = createRoot(alvo);
  act(() => raiz!.render(<PilotoAoVivo inicial={inicial} modo={modo} />));
};
const linhas = () => [...alvo.querySelectorAll(".pv-lead")];
const clicar = (el: Element | null | undefined) => act(() => { (el as HTMLElement).dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const botao = (texto: RegExp) => [...alvo.querySelectorAll("button")].find((b) => texto.test(b.textContent ?? ""));

describe("tela do piloto ao vivo", () => {
  it("desenha os quatro cartões do topo e as nove etapas do funil", () => {
    montar();
    const t = alvo.textContent ?? "";
    expect(t).toContain("Piloto ligado");
    expect(t).toContain("5 de 8");
    expect(t).toContain("4 enviados · 1 na fila · 3 vagas");
    expect(t).toContain("Próxima rodada");
    expect(t).toContain("Janela da ponte");
    const funil = [...alvo.querySelectorAll(".pv-funil .pv-etapa-rotulo")].map((e) => e.textContent);
    expect(funil).toEqual(["Todos", "Captado", "Análise", "Relatório", "Site novo", "Proposta", "Revisão", "Agendado", "Enviado", "Resposta"]);
  });

  it("cada lead mostra os nove passos, a etapa atual marcada e a situação com o motivo", () => {
    montar();
    expect(linhas().length).toBe(21);
    for (const l of linhas()) expect(l.querySelectorAll(".pv-passo")).toHaveLength(9);
    const dono = linhas().find((l) => l.textContent?.includes("OdontoVida"))!;
    expect(dono.querySelector('.pv-passo[aria-current="step"] .pv-passo-rotulo')?.textContent).toBe("Revisão");
    expect(dono.textContent).toContain("Na sua fila");
    expect(dono.textContent).toContain("a revisora reprovou o texto 3 vezes");
    expect(dono.textContent).toMatch(/há 48 min/);
  });

  it("quem está na fila do dono vem primeiro", () => {
    montar();
    const nomes = linhas().slice(0, 2).map((l) => l.querySelector(".pv-lead-nome")?.textContent);
    expect(nomes.sort()).toEqual(["OdontoVida Boa Viagem", "Padaria Estrela do Sul"]);
  });

  it("links só do que existe: relatório abre /r, site e proposta, conversa quando respondeu", () => {
    montar();
    const resp = linhas().find((l) => l.textContent?.includes("Sorrir Mais"))!;
    const hrefs = [...resp.querySelectorAll(".pv-links a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/r/demo-relatorio-15", "/p/demo-pacote-15/site", expect.stringMatching(/^\/crm\/propostas\//), expect.stringMatching(/^\/crm\/conversas\//)]);
    const novo = linhas().find((l) => l.textContent?.includes("Pão de Ontem"))!;
    expect(novo.querySelectorAll(".pv-links a")).toHaveLength(0);
  });

  it("filtrar pela etapa do funil, e clicar de novo desfaz", () => {
    montar();
    clicar(botao(/^\d+\s*Revisão/));
    expect(linhas().length).toBe(2);
    expect(botao(/^\d+\s*Revisão/)?.getAttribute("aria-pressed")).toBe("true");
    clicar(botao(/^\d+\s*Revisão/));
    expect(linhas().length).toBe(21);
  });

  it("'Só os parados' mostra fila do dono, falhas e emperrados, e diz quantos são", () => {
    montar();
    const alterna = botao(/Só os parados/)!;
    expect(alterna.textContent).toContain("7");
    clicar(alterna);
    const nomes = linhas().map((l) => l.querySelector(".pv-lead-nome")?.textContent);
    expect(nomes).toHaveLength(7);
    expect(nomes).toEqual(expect.arrayContaining(["OdontoVida Boa Viagem", "Clínica Dente de Leite", "Doce Alvorada Confeitaria", "Fit & Forma"]));
  });

  it("filtro por situação e por busca (nicho e cidade); 'Limpar filtros' volta tudo", () => {
    montar();
    const [situacao, busca] = [...alvo.querySelectorAll<HTMLSelectElement>("select")];
    const escolher = (s: HTMLSelectElement, valor: string) => act(() => {
      const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
      set.call(s, valor); s.dispatchEvent(new Event("change", { bubbles: true }));
    });
    escolher(situacao, "falhou");
    expect(linhas()).toHaveLength(1);
    escolher(situacao, "todas");
    escolher(busca, "barbearia · Olinda/PE");
    expect(linhas().length).toBe(5);
    expect(alvo.querySelector(".pv-contagem")?.textContent).toContain("5 de 21");
    clicar(botao(/^Limpar filtros$/));
    expect(linhas().length).toBe(21);
  });

  it("filtro sem resultado explica e oferece limpar", () => {
    montar();
    clicar(botao(/^\d+\s*Resposta/));
    clicar(botao(/Só os parados/));
    expect(linhas()).toHaveLength(0);
    expect(alvo.textContent).toContain("Nenhum lead com esses filtros");
  });

  it("fora do funil: as etapas não contam 'fora do piloto' nem descartado; o contador à parte filtra pela situação", () => {
    const base = demoAoVivo(AGORA);
    const fora = (id: string, situacao: "fora" | "descartado") => ({ ...base.leads[0], id, nome: `X ${id}`, etapa: "analise" as const, situacao, parado: false });
    const leads = [...base.leads, fora("o1", "fora"), fora("o2", "fora"), fora("d1", "descartado")];
    const contadores = base.contadores;
    montar("demo", { ...base, leads, contadores, foraDoFunil: { fora: 2, descartado: 1 }, topo: { ...base.topo, total: leads.length } });
    expect(alvo.querySelector(".pv-fora")?.textContent).toContain("2 fora do piloto");
    expect(alvo.querySelector(".pv-fora")?.textContent).toContain("1 descartado");
    clicar(botao(/2 fora do piloto/));
    expect(linhas().map((l) => l.querySelector(".pv-lead-nome")?.textContent).sort()).toEqual(["X o1", "X o2"]);
    clicar(botao(/2 fora do piloto/));
    expect(linhas()).toHaveLength(leads.length);
  });

  it("nenhum telefone nem e-mail na tela", () => {
    montar();
    const t = (alvo.textContent ?? "") + alvo.innerHTML.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "");
    expect(t).not.toMatch(/@|\+55|\(\d{2}\)|\b9?\d{4}-\d{4}\b/);
  });

  it("acessível: cadeia como lista ordenada com a etapa dita em texto, e o aviso ao vivo é um status", () => {
    montar();
    const ol = linhas()[0].querySelector("ol")!;
    expect(ol.getAttribute("aria-label")).toMatch(/Cadeia de .+: etapa \d de 9, /);
    expect(alvo.querySelector('[role="status"]')?.textContent).toMatch(/atualizado/);
    expect(alvo.querySelector("h1")?.textContent).toBe("Piloto");
  });

  it("lista grande: mostra 40 e libera mais", () => {
    const base = demoAoVivo(AGORA);
    const muitos = { ...base, leads: Array.from({ length: 95 }, (_, i) => ({ ...base.leads[i % base.leads.length], id: `id-${i}` })) };
    montar("demo", muitos);
    expect(linhas()).toHaveLength(40);
    clicar(botao(/Mostrar mais 40/));
    expect(linhas()).toHaveLength(80);
    clicar(botao(/Mostrar mais 15/));
    expect(linhas()).toHaveLength(95);
  }, 20000);

  it("sem leads: estado vazio que explica o que vai acontecer", () => {
    const base = demoAoVivo(AGORA);
    const out = html(<PilotoAoVivo inicial={{ ...base, leads: [], contadores: base.contadores.map((c) => ({ ...c, n: 0 })), buscas: [], topo: { ...base.topo, total: 0 } }} modo="demo" />);
    expect(out).toContain("Nenhum lead novo no piloto ainda");
  });

  it("piloto desligado e pausado dizem isso, com o motivo", () => {
    const base = demoAoVivo(AGORA);
    const pausado = html(<PilotoAoVivo inicial={{ ...base, topo: { ...base.topo, estado: "pausado", estadoRotulo: "Piloto pausado", pausaFrase: "O envio falhou muitas vezes." } }} modo="demo" />);
    expect(pausado).toContain("Piloto pausado");
    expect(pausado).toContain("O envio falhou muitas vezes.");
  });
});

describe("atualização ao vivo na tela", () => {
  const leitura = (muda?: (m: ReturnType<typeof demoAoVivo>) => void) => { const m = demoAoVivo(new Date(AGORA.getTime() + 15_000)); muda?.(m); return { ok: true as const, modelo: m }; };

  beforeEach(() => { vi.useFakeTimers({ now: AGORA }); });

  it("lê de 15 em 15 s pela ação do servidor, sem recarregar, e anima quem mudou de etapa", async () => {
    lerAcao.mockImplementation(async () => leitura((m) => {
      const l = m.leads.find((x) => x.nome.includes("Navalha Fina"))!;
      l.etapa = "relatorio"; l.etapaRotulo = "Relatório"; l.situacao = "andando"; l.motivo = "qualificado; relatório na fila";
    }));
    montar("real");
    expect(lerAcao).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    expect(lerAcao).toHaveBeenCalledTimes(1);
    const navalha = linhas().find((l) => l.textContent?.includes("Navalha Fina"))!;
    expect(navalha.getAttribute("data-mudou")).toBe("1");
    expect(navalha.textContent).toContain("qualificado; relatório na fila");
    // o destaque some sozinho
    await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
    expect(linhas().find((l) => l.textContent?.includes("Navalha Fina"))!.getAttribute("data-mudou")).toBeNull();
  });

  it("aba oculta: não lê; ao voltar, lê de novo", async () => {
    lerAcao.mockImplementation(async () => leitura());
    montar("real");
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(lerAcao).not.toHaveBeenCalled();
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); await vi.advanceTimersByTimeAsync(0); });
    expect(lerAcao).toHaveBeenCalledTimes(1);
  });

  it("falha: segue com o dado anterior, avisa, e espera 30 s antes de tentar de novo", async () => {
    lerAcao.mockResolvedValue({ ok: false, erro: "O banco não respondeu." });
    montar("real");
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    expect(lerAcao).toHaveBeenCalledTimes(1);
    expect(linhas().length).toBe(21);
    expect(alvo.querySelector(".pv-vivo")?.textContent).toContain("O banco não respondeu.");
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    expect(lerAcao).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    expect(lerAcao).toHaveBeenCalledTimes(2);
  });

  it("ação que estoura (rede) também vira aviso, nunca tela quebrada", async () => {
    lerAcao.mockRejectedValue(new Error("Failed to fetch"));
    montar("real");
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    expect(alvo.querySelector(".pv-vivo")?.textContent).toContain("Failed to fetch");
    expect(linhas().length).toBe(21);
  });

  it("uma leitura por vez: nunca empilha", async () => {
    let solta: (v: unknown) => void = () => {};
    lerAcao.mockImplementation(() => new Promise((r) => { solta = r; }));
    montar("real");
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    expect(lerAcao).toHaveBeenCalledTimes(1);
    await act(async () => { solta(leitura()); });
  });

  it("modo demo parado não lê nada", async () => {
    montar("demo");
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(lerAcao).not.toHaveBeenCalled();
  });

  it("'Ver progresso' abre o detalhe sem repetir a trilha: os tempos entram na trilha da linha; fechar tira", () => {
    montar();
    const linha = linhas()[0];
    expect(linha.querySelector(".cl")).toBeNull();
    const abrir = linha.querySelector<HTMLButtonElement>(".pv-abrir")!;
    expect(abrir.getAttribute("aria-expanded")).toBe("false");
    clicar(abrir);
    const card = linha.querySelector(".cl")!;
    expect(card).not.toBeNull();
    expect(card.textContent).toMatch(/Etapa \d de 9/);
    expect(linha.querySelectorAll(".pv-passos").length).toBe(1);
    expect(linha.querySelector('.pv-passo[aria-current="step"] .pv-passo-tempo')?.textContent).toMatch(/\d/);
    expect(linha.textContent).not.toContain("—");
    expect(linha.querySelector(".pv-lead-motivo")).toBeNull();
    expect(card.querySelector(".cl-sub")?.textContent?.length).toBeGreaterThan(5);
    expect(card.querySelector(".cl-valor")?.textContent?.length).toBeGreaterThan(5);
    expect(abrir.getAttribute("aria-expanded")).toBe("true");
    clicar(abrir);
    expect(linha.querySelector(".cl")).toBeNull();
  });

  it("o card não escreve cor fixa: só tokens do tema", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(`${process.cwd()}/components/crm/piloto/piloto-ao-vivo.css`, "utf8").split("o card de progresso do lead")[1];
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
  });
});

describe("progresso do lead: aviso, andamento e o que destrava", () => {
  const textoDe = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ");
  const linhaDe = (nome: string) => linhas().find((l) => l.textContent?.includes(nome))!;

  it("sem aviso nenhuma faixa aparece", () => {
    montar();
    expect(alvo.querySelector(".pv-aviso")).toBeNull();
  });

  it("piloto pausado: faixa com título, explicação e o que fazer, em role=status, acima dos cards", () => {
    montar("demo", demoAoVivo(AGORA, 0, "pausado"));
    const f = alvo.querySelector(".pv-aviso")!;
    expect(f.getAttribute("role")).toBe("status");
    expect(f.getAttribute("data-codigo")).toBe("ponte_caiu");
    expect(f.querySelector(".pv-aviso-titulo")?.textContent).toBeTruthy();
    expect(f.querySelector(".pv-aviso-explica")?.textContent).toBeTruthy();
    expect(f.querySelector(".pv-aviso-fazer")?.textContent).toMatch(/^O que fazer:/);
    expect(f.compareDocumentPosition(alvo.querySelector(".pv-topo")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("envio desligado: a faixa diz que o piloto só prepara", () => {
    montar("demo", demoAoVivo(AGORA, 0, "sem_envio"));
    const f = alvo.querySelector(".pv-aviso")!;
    expect(f.getAttribute("data-codigo")).toBe("envio_desligado");
    expect(textoDe(f)).toContain("O envio está desligado");
    expect(textoDe(f)).toContain("só prepara");
  });

  it("cada lead com andamento mostra chips com texto (rótulo e estado), e o tom também em palavra para leitor de tela", () => {
    montar();
    const dono = linhaDe("OdontoVida");
    expect(textoDe(dono.querySelector(".pv-andamento"))).toContain("Revisão · reprovada");
    expect(dono.querySelector(".pv-andamento .pv-and[data-tom='erro'] .nx-sr")?.textContent).toBe("Problema: ");
    const ritmo = linhaDe("Pão & Prosa");
    expect(textoDe(ritmo)).toContain("Site novo · na fila da Prancheta");
    const todos = [...alvo.querySelectorAll(".pv-and")].map((c) => textoDe(c));
    expect(todos.some((c) => /WhatsApp · lido/.test(c))).toBe(true);
    expect(todos.some((c) => /E-mail · enviado, sem aviso de entrega/.test(c))).toBe(true);
    expect(todos.some((c) => /Instagram · aguardando envio assistido/.test(c))).toBe(true);
    // o chip fica depois da cadeia de 9 passos, que continua com nove
    for (const l of linhas()) expect(l.querySelectorAll(".pv-passo")).toHaveLength(9);
    expect(dono.querySelector(".pv-passos")!.compareDocumentPosition(dono.querySelector(".pv-andamento")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("lead sem andamento não ganha linha vazia", () => {
    montar();
    for (const l of linhas()) {
      const n = l.querySelectorAll(".pv-and").length;
      expect(!!l.querySelector(".pv-andamento")).toBe(n > 0);
    }
  });

  it("lead parado mostra 'O que destrava' em parágrafo próprio; quem anda não mostra", () => {
    montar();
    const parados = linhas().filter((l) => l.getAttribute("data-parado") === "1");
    expect(parados).toHaveLength(7);
    for (const l of parados) {
      const d = l.querySelector(".pv-lead-destrava")!;
      expect(d.querySelector(".pv-lead-destrava-rotulo")?.textContent).toBe("O que destrava");
      expect(textoDe(d).length).toBeGreaterThan(40);
    }
    for (const l of linhas().filter((x) => x.getAttribute("data-parado") !== "1")) expect(l.querySelector(".pv-lead-destrava")).toBeNull();
  });

  it("card aberto: seção Andamento com um item por linha e os horários de enviado, entregue e lido", () => {
    montar();
    const lido = linhas().find((l) => [...l.querySelectorAll(".pv-and")].some((c) => /WhatsApp · lido/.test(textoDe(c))))!;
    const chips = lido.querySelectorAll(".pv-and").length;
    clicar(lido.querySelector(".pv-abrir"));
    expect(lido.querySelectorAll(".pv-and").length).toBe(0);
    const sec = lido.querySelector(".cl-and")!;
    expect(sec.querySelector("h4")?.textContent).toBe("Andamento");
    const itens = [...sec.querySelectorAll(".cl-and-item")];
    expect(itens.length).toBe(chips);
    const wa = itens.find((i) => i.textContent?.includes("WhatsApp"))!;
    expect(textoDe(wa.querySelector(".cl-and-horas"))).toMatch(/enviado \d\d\/\d\d \d\d:\d\d · entregue \d\d\/\d\d \d\d:\d\d · lido \d\d\/\d\d \d\d:\d\d/);
  });

  it("card aberto de lead parado repete o que destrava", () => {
    montar();
    const dono = linhaDe("OdontoVida");
    clicar(dono.querySelector(".pv-abrir"));
    expect(dono.querySelector(".cl-destrava")?.textContent).toContain("O que destrava");
  });

  it("botões da linha têm alvo de 44 px (CSS) e a lista inteira não leva telefone, e-mail nem R$", () => {
    montar();
    const css = readFileSync(resolve(__dirname, "piloto-ao-vivo.css"), "utf8");
    expect(css).toMatch(/\.pv-abrir \{[^}]*min-height: var\(--nx-target, 44px\)/);
    expect(css).toMatch(/\.pv-links a \{[^}]*min-height: var\(--nx-target, 44px\)/);
    for (const l of linhas()) clicar(l.querySelector(".pv-abrir"));
    // privacidade: o modelo serializado de cada variação (barato) e o HTML de uma só (renderizar a lista inteira é caro)
    for (const v of ["normal", "pausado", "sem_envio"] as const) {
      const json = JSON.stringify(demoAoVivo(AGORA, 0, v));
      expect(json).not.toMatch(/R\$/);
      expect(json).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.-]+/);
      const semIdsEDatas = json.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "").replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "").replace(/\d+\.\d+/g, "");
      expect(semIdsEDatas).not.toMatch(/\(?\d{2}\)?[\s-]?9?\d{4}[-\s]?\d{4}/);
      expect(json).not.toMatch(/\+55/);
    }
    const m = html(<PilotoAoVivo inicial={demoAoVivo(AGORA, 0, "normal")} modo="demo" />);
    expect(m).not.toMatch(/R\$/);
    expect(m).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.-]+/);
    const texto = m.replace(/<[^>]+>/g, " ");
    expect(texto).not.toMatch(/\(?\d{2}\)?[\s-]?9?\d{4}[-\s]?\d{4}/);
    expect(texto).not.toMatch(/\+55/);
    expect(m).not.toMatch(/href="(tel|mailto|https:\/\/wa\.me)/);
    const aberto = alvo.innerHTML;
    expect(aberto).not.toMatch(/R\$/);
    expect(aberto).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.-]+/);
    expect(alvo.textContent ?? "").not.toMatch(/\(?\d{2}\)?[\s-]?9?\d{4}[-\s]?\d{4}/);
  }, 20000);
});
