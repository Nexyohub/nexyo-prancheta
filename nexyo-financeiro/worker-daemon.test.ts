import { beforeEach, describe, expect, it, vi } from "vitest";
import { despacharFetch, type EnvDoDaemon } from "./worker-daemon";
import { ROTAS_DO_DAEMON, rotaDoDaemon, type DepsDoDaemon, type FilaDoDaemon } from "./lib/agentes/rotas-do-daemon";

/**
 * Produção, 23/11: o daemon (a cada 15 s) caía em "Worker exceeded CPU time limit" e, no mesmo isolate, em
 * "components.ComponentMod.handler is not a function". A frio, o pedido passava pelo OpenNext, que carrega middleware,
 * servidor do Next e ~470 KB de chunks da rota DENTRO da requisição; o corte de CPU no meio deixava o `__commonJS` do
 * bundle com `{ exports: {} }` em cache (o corte não passa pelo `catch` que limparia o cache). Agora as rotas do
 * daemon nunca tocam o handler do OpenNext.
 */

const TOKEN = "token-do-daemon";
const ID = "11111111-2222-4333-8444-555555555555";

const h = vi.hoisted(() => ({ rpcs: [] as string[], itens: [] as { id: string; org_id: string; papel: string }[], leituras: 0, falhaNotas: false, filas: 0 }));

function deps(): DepsDoDaemon {
  const fila: FilaDoDaemon = {
    bater: async () => { h.rpcs.push("bater"); },
    pendentes: async () => { h.rpcs.push("pendentes"); return h.itens as never; },
    assumir: async () => { h.rpcs.push("assumir"); return true; },
    progresso: async () => { h.rpcs.push("progresso"); return true; },
    responder: async () => { h.rpcs.push("responder"); return true; },
    uso: async () => { h.rpcs.push("uso"); return true; },
    transcricaoPegar: async () => { h.rpcs.push("transcricaoPegar"); return []; },
    transcricaoConcluir: async () => { h.rpcs.push("transcricaoConcluir"); return true; },
    pranchetaLer: async () => { h.rpcs.push("pranchetaLer"); return { pacote_id: ID, lead_nome: "Exemplo", segmento: "advocacia", cidade: null, uf: null, site_url: null, sinais: {}, site: { versao: 1 } }; },
    pranchetaSalvar: async () => { h.rpcs.push("pranchetaSalvar"); return "ok"; },
    semSiteLer: async () => { h.rpcs.push("semSiteLer"); return null; },
    semSiteSalvar: async () => { h.rpcs.push("semSiteSalvar"); return "ok"; },
    semSiteTentar: async () => { h.rpcs.push("semSiteTentar"); return { resultado: "ok", gastas: 1 }; },
    revisoraPegar: async () => { h.rpcs.push("revisoraPegar"); return []; },
    revisoraConcluir: async () => { h.rpcs.push("revisoraConcluir"); return true; },
    redatoraPegar: async () => { h.rpcs.push("redatoraPegar"); return []; },
    redatoraConcluir: async () => { h.rpcs.push("redatoraConcluir"); return true; },
  };
  return {
    token: TOKEN,
    fila: () => { h.filas++; return fila; },
    notas: async (orgs) => {
      h.leituras++;
      if (h.falhaNotas) throw new Error("banco fora");
      return new Map(orgs.map((o) => [o, [
        { papeis: ["redator"], texto: `redator ${o}` },
        { papeis: ["atendente"], texto: `helena ${o}` },
        { papeis: ["prospector"], texto: `busca ${o}` },
      ]]));
    },
  };
}

function next() {
  return { fetch: vi.fn(async () => new Response("do next", { status: 200 })) };
}

const ENV: EnvDoDaemon = {};
const pedir = (rota: string, init: RequestInit & { token?: string | null } = {}) => {
  const { token = TOKEN, ...resto } = init;
  const headers = new Headers(resto.headers);
  if (token) headers.set("authorization", `Bearer ${token}`);
  const metodo = resto.method ?? (rota.startsWith("pendentes") || rota.startsWith("transcricoes") || rota.startsWith("revisoes") || rota.startsWith("redacoes") ? "GET" : "POST");
  return new Request(`https://nexyo-crm.test/api/hub/agente/daemon/${rota}`, { ...resto, method: metodo, headers });
};

beforeEach(() => {
  h.rpcs = []; h.leituras = 0; h.falhaNotas = false; h.filas = 0;
  h.itens = [
    { id: "1", org_id: "a", papel: "redator" },
    { id: "2", org_id: "a", papel: "atendente" },
    { id: "3", org_id: "b", papel: "prospector" },
    { id: "4", org_id: "b", papel: "geral" },
  ];
});

describe("despacharFetch: as rotas do daemon não passam pelo OpenNext", () => {
  it.each(ROTAS_DO_DAEMON)("%s é atendida no Worker, sem chamar o handler do OpenNext", async (rota) => {
    const n = next();
    const corpo = rota === "pendentes" || rota === "transcricoes" || rota === "revisoes" || rota === "redacoes" ? undefined
      : rota === "redacao" ? JSON.stringify({ id: ID, resultado: "<mensagem>oi</mensagem>", modelo: "claude-opus-5-5", tokensEntrada: 10, tokensSaida: 2, custoUsd: 0 })
      : rota === "revisao" ? JSON.stringify({ id: ID, resultado: '{"aprovado": true, "motivos": []}', modelo: "claude-sonnet-5-5", tokensEntrada: 10, tokensSaida: 2, custoUsd: 0.01 })
      : rota === "uso" ? JSON.stringify({ id: ID, modelo: "claude-sonnet-5-5", esforco: "medium", tokensEntrada: 10, tokensSaida: 2, custoUsd: 0.01, duracaoMs: 900 })
      : rota === "prancheta" ? JSON.stringify({ id: ID, acao: "ler" })
      : rota === "sem-site" ? JSON.stringify({ id: ID, acao: "sondar" })
      : JSON.stringify({ id: ID, texto: "t", resposta: "r" });
    const res = await despacharFetch(pedir(rota, { body: corpo }), ENV, {}, n, deps);
    expect(n.fetch).not.toHaveBeenCalled();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it.each([
    "/api/hub/agente/estado",
    `/api/hub/agente/${ID}`,
    "/api/hub/agente",
    "/api/hub/agente/daemon",
    "/api/hub/agente/daemon/outra",
    "/api/hub/agente/daemon/pendentes/extra",
    "/crm/inicio",
  ])("%s segue no OpenNext", async (caminho) => {
    const n = next();
    const res = await despacharFetch(new Request(`https://nexyo-crm.test${caminho}`), ENV, {}, n, deps);
    expect(n.fetch).toHaveBeenCalledTimes(1);
    expect(await res.text()).toBe("do next");
  });

  it("barra no fim também é do daemon", () => {
    expect(rotaDoDaemon("/api/hub/agente/daemon/batimento/")).toBe("batimento");
  });

  it("erro do banco vira 500 com log só da mensagem, nunca do Bearer", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const quebrado = (): DepsDoDaemon => ({ ...deps(), fila: () => { throw new Error("CRM_SUPABASE_URL / CRM_SUPABASE_SERVICE_KEY não configurados"); } });
    const res = await despacharFetch(pedir("batimento"), ENV, {}, next(), quebrado);
    expect(res.status).toBe(500);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("daemon batimento"));
    for (const [msg] of log.mock.calls) expect(String(msg)).not.toContain(TOKEN);
    log.mockRestore();
  });
});

describe("batimento: o trabalho é só o token e UMA RPC", () => {
  it("uma RPC (bater) e nada mais: nem pendentes, nem notas", async () => {
    const res = await despacharFetch(pedir("batimento", { body: JSON.stringify({ daemon: "mac" }) }), ENV, {}, next(), deps);
    expect(await res.json()).toEqual({ ok: true });
    expect(h.rpcs).toEqual(["bater"]);
    expect(h.leituras).toBe(0);
  });

  it("sem token ou token errado: 401 sem abrir a fila (nenhuma conversa com o banco)", async () => {
    for (const token of [null, "outro"]) {
      const res = await despacharFetch(pedir("batimento", { token }), ENV, {}, next(), deps);
      expect(res.status).toBe(401);
    }
    expect(h.filas).toBe(0);
    expect(h.rpcs).toEqual([]);
  });

  it("método errado: 405", async () => {
    expect((await despacharFetch(pedir("batimento", { method: "GET" }), ENV, {}, next(), deps)).status).toBe(405);
    expect((await despacharFetch(pedir("pendentes", { method: "POST" }), ENV, {}, next(), deps)).status).toBe(405);
  });
});

describe("pendentes (o comportamento de antes, agora fora do Next)", () => {
  it("cada item leva os aprendizados do seu papel e da sua org, com uma leitura só", async () => {
    const r = await (await despacharFetch(pedir("pendentes"), ENV, {}, next(), deps)).json();
    expect(r.itens.map((i: { aprendizados: string[] }) => i.aprendizados)).toEqual([["redator a"], ["helena a"], ["busca b"], ["redator b", "helena b", "busca b"]]);
    expect(h.leituras).toBe(1);
    expect(h.rpcs).toEqual(["bater", "pendentes"]);
  });

  it("leitura que falha não derruba a rota: aprendizados vazios e o pedido segue", async () => {
    h.falhaNotas = true;
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await despacharFetch(pedir("pendentes"), ENV, {}, next(), deps);
    expect(res.status).toBe(200);
    const r = await res.json();
    expect(r.itens).toHaveLength(4);
    expect(r.itens.every((i: { aprendizados: string[] }) => i.aprendizados.length === 0)).toBe(true);
    expect(erro).toHaveBeenCalledWith(expect.stringContaining("[aprendizado]"));
    erro.mockRestore();
  });

  it("sem pedidos não lê nada", async () => {
    h.itens = [];
    await despacharFetch(pedir("pendentes"), ENV, {}, next(), deps);
    expect(h.leituras).toBe(0);
  });
});

describe("assumir, progresso, responder", () => {
  it("id inválido: 400 depois do batimento", async () => {
    for (const rota of ["assumir", "progresso", "responder"]) {
      h.rpcs = [];
      const res = await despacharFetch(pedir(rota, { body: JSON.stringify({ id: "x" }) }), ENV, {}, next(), deps);
      expect(res.status).toBe(400);
      expect(h.rpcs).toEqual(["bater"]);
    }
  });

  it("texto e resposta validados como antes", async () => {
    expect((await despacharFetch(pedir("progresso", { body: JSON.stringify({ id: ID, texto: "x".repeat(4001) }) }), ENV, {}, next(), deps)).status).toBe(400);
    expect((await despacharFetch(pedir("responder", { body: JSON.stringify({ id: ID, resposta: "  " }) }), ENV, {}, next(), deps)).status).toBe(400);
  });
});

describe("HEAD em pendentes (revisão Sonnet, BAIXO)", () => {
  it("HEAD vale como GET: conta o batimento e responde 200", async () => {
    const res = await despacharFetch(pedir("pendentes", { method: "HEAD" }), ENV, {}, next(), deps);
    expect(res.status).toBe(200);
    expect(h.rpcs).toEqual(["bater", "pendentes"]);
  });
});

describe("uso e transcrição pelo daemon", () => {
  it("uso fora do formato (modelo fora da lista, token negativo) é 400 e não grava", async () => {
    for (const ruim of [
      { modelo: "gpt-5", esforco: "medium", tokensEntrada: 1, tokensSaida: 1, custoUsd: 0, duracaoMs: 1 },
      { modelo: "claude-opus-5-5", esforco: "max", tokensEntrada: 1, tokensSaida: 1, custoUsd: 0, duracaoMs: 1 },
      { modelo: "claude-opus-5-5", esforco: "high", tokensEntrada: -1, tokensSaida: 1, custoUsd: 0, duracaoMs: 1 },
    ]) {
      const res = await despacharFetch(pedir("uso", { body: JSON.stringify({ id: ID, ...ruim }) }), ENV, {}, next(), deps);
      expect(res.status).toBe(400);
    }
    expect(h.rpcs).not.toContain("uso");
  });

  it("transcrito exige texto OU erro, nunca os dois nem nenhum", async () => {
    for (const ruim of [{}, { texto: "a", erro: "b" }]) {
      const res = await despacharFetch(pedir("transcrito", { body: JSON.stringify({ id: ID, ...ruim }) }), ENV, {}, next(), deps);
      expect(res.status).toBe(400);
    }
    const ok = await despacharFetch(pedir("transcrito", { body: JSON.stringify({ id: ID, erro: "whisper ausente" }) }), ENV, {}, next(), deps);
    expect(ok.status).toBe(200);
  });

  it("redacoes é batimento e pega no máximo um pedido; redacao grava o texto cru ou a falha, nunca corpo fora do formato", async () => {
    h.rpcs = [];
    const res = await despacharFetch(pedir("redacoes?daemon=mac"), ENV, {}, next(), deps);
    expect(res.status).toBe(200);
    expect(h.rpcs).toEqual(["bater", "redatoraPegar"]);
    expect((await despacharFetch(pedir("redacoes?daemon=mac", { method: "HEAD" }), ENV, {}, next(), deps)).status).toBe(405);
    const ruim = await despacharFetch(pedir("redacao", { body: JSON.stringify({ id: ID }) }), ENV, {}, next(), deps);
    expect(ruim.status).toBe(400);
    const semUuid = await despacharFetch(pedir("redacao", { body: JSON.stringify({ id: "1; drop", resultado: "x", modelo: "claude-opus-5-5" }) }), ENV, {}, next(), deps);
    expect(semUuid.status).toBe(400);
    expect(h.rpcs).not.toContain("redatoraConcluir");
    const falha = await despacharFetch(pedir("redacao", { body: JSON.stringify({ id: ID, causa: "esgotada", modelo: "claude-opus-5-5" }) }), ENV, {}, next(), deps);
    expect(falha.status).toBe(200);
    expect(h.rpcs).toContain("redatoraConcluir");
  });

  it("revisoes é batimento e pega no máximo um pedido da revisora; revisao grava o veredito lido aqui", async () => {
    const res = await despacharFetch(pedir("revisoes?daemon=mac"), ENV, {}, next(), deps);
    expect(res.status).toBe(200);
    expect(h.rpcs).toEqual(["bater", "revisoraPegar"]);
    h.rpcs = [];
    const ruim = await despacharFetch(pedir("revisao", { body: JSON.stringify({ id: ID }) }), ENV, {}, next(), deps);
    expect(ruim.status).toBe(400);
    expect(h.rpcs).toEqual(["bater"]);
    h.rpcs = [];
    const semUuid = await despacharFetch(pedir("revisao", { body: JSON.stringify({ id: "1; drop", resultado: "{}", modelo: "claude-sonnet-5-5" }) }), ENV, {}, next(), deps);
    expect(semUuid.status).toBe(400);
    expect(h.rpcs).not.toContain("revisoraConcluir");
    // HEAD não pega: pegar assume o pedido, e um monitor com HEAD o seguraria sem rodar
    h.rpcs = [];
    expect((await despacharFetch(pedir("revisoes?daemon=mac", { method: "HEAD" }), ENV, {}, next(), deps)).status).toBe(405);
    expect(h.rpcs).not.toContain("revisoraPegar");
  });

  it("transcricoes é batimento e pega no máximo um áudio", async () => {
    const res = await despacharFetch(pedir("transcricoes?daemon=mac"), ENV, {}, next(), deps);
    expect(await res.json()).toEqual({ ok: true, itens: [] });
    expect(h.rpcs).toEqual(["bater", "transcricaoPegar"]);
  });
});
