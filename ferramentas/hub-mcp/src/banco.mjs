// Porta de acesso a dados do servidor MCP. Dois adaptadores, escolhidos por HUB_MCP_BANCO:
//   supabase: service role; TODA consulta e TODA escrita levam o org do pedido (o org vem do env do daemon, nunca do modelo).
//   fixture:  JSON em memória (HUB_MCP_FIXTURE), para teste e ensaio com leads fictícios.
// A porta é pequena de propósito: listar(tabela, org, opções) e inserir(tabela, org, linha). O org é argumento
// obrigatório; sem ele a chamada falha, para que nenhuma ferramenta consiga esquecer o filtro.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

function exigirOrg(org) {
  if (typeof org !== "string" || org.trim() === "") throw new Error("org obrigatório no acesso ao banco");
}

/** opções: { eq: {col: valor}, texto: {campos: [], valor: ""}, ordem: [col, "asc"|"desc"], limite: n } */
export function criarBancoFixture(dados) {
  const tabelas = dados ?? {};
  const linhasDe = (t) => (tabelas[t] ??= []);
  return {
    tipo: "fixture",
    async listar(tabela, org, { eq = {}, texto, ordem, limite = 50 } = {}) {
      exigirOrg(org);
      let r = linhasDe(tabela).filter((l) => l.org_id === org);
      for (const [c, v] of Object.entries(eq)) r = r.filter((l) => l[c] === v);
      if (texto?.valor) {
        const t = texto.valor.toLowerCase();
        r = r.filter((l) => texto.campos.some((c) => String(l[c] ?? "").toLowerCase().includes(t)));
      }
      if (ordem) {
        const [c, dir] = ordem;
        r = [...r].sort((a, b) => (a[c] < b[c] ? -1 : a[c] > b[c] ? 1 : 0) * (dir === "desc" ? -1 : 1));
      }
      return structuredClone(r.slice(0, limite));
    },
    async inserir(tabela, org, linha) {
      exigirOrg(org);
      const nova = { id: randomUUID(), ...linha, org_id: org };
      linhasDe(tabela).push(nova);
      return structuredClone(nova);
    },
    dump() {
      return tabelas;
    },
  };
}

function limparBusca(s) {
  return String(s).replace(/[,()%*\\]/g, " ").trim();
}

export async function criarBancoSupabase({ url, chave, criarCliente } = {}) {
  if (!url || !chave) throw new Error("SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são obrigatórios no modo supabase");
  const criar = criarCliente ?? (await import("@supabase/supabase-js")).createClient;
  const cliente = criar(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });
  return {
    tipo: "supabase",
    async listar(tabela, org, { eq = {}, texto, ordem, limite = 50 } = {}) {
      exigirOrg(org);
      let q = cliente.from(tabela).select("*").eq("org_id", org);
      for (const [c, v] of Object.entries(eq)) q = q.eq(c, v);
      if (texto?.valor) {
        const t = limparBusca(texto.valor);
        if (t) q = q.or(texto.campos.map((c) => `${c}.ilike.%${t}%`).join(","));
      }
      if (ordem) q = q.order(ordem[0], { ascending: ordem[1] !== "desc" });
      const { data, error } = await q.limit(limite);
      if (error) throw new Error(`banco: ${error.message}`);
      return data ?? [];
    },
    async inserir(tabela, org, linha) {
      exigirOrg(org);
      const { data, error } = await cliente.from(tabela).insert({ ...linha, org_id: org }).select().single();
      if (error) throw new Error(`banco: ${error.message}`);
      return data;
    },
  };
}

export async function criarBancoDoAmbiente(env = process.env) {
  const modo = env.HUB_MCP_BANCO;
  if (!modo) throw new Error("HUB_MCP_BANCO obrigatório (supabase ou fixture)");
  const temCredencial = Boolean(env.SUPABASE_URL || env.SUPABASE_SERVICE_ROLE_KEY);
  if (modo === "fixture") {
    if (!env.HUB_MCP_FIXTURE) throw new Error("HUB_MCP_FIXTURE obrigatório no modo fixture");
    if (temCredencial) throw new Error("modo fixture com credenciais do Supabase no ambiente: recuso (credenciais não casam com o modo)");
    return criarBancoFixture(JSON.parse(readFileSync(env.HUB_MCP_FIXTURE, "utf8")));
  }
  if (modo === "supabase") {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("modo supabase exige SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY");
    return criarBancoSupabase({ url: env.SUPABASE_URL, chave: env.SUPABASE_SERVICE_ROLE_KEY });
  }
  throw new Error(`HUB_MCP_BANCO desconhecido: ${modo}`);
}

/**
 * Cases reais permitidos em proposta, lidos de HUB_PROVAS (JSON: [{"case", "fonte"}], ["Case", ...] ou {"cases": [...]}).
 * Sem arquivo, ilegível ou vazio devolve [] e o validador recusa (fail-closed).
 */
export function lerProvas(env = process.env) {
  if (!env.HUB_PROVAS) return [];
  try {
    const j = JSON.parse(readFileSync(env.HUB_PROVAS, "utf8"));
    const l = Array.isArray(j) ? j : Array.isArray(j?.cases) ? j.cases : [];
    // [{case, fonte}] é o formato que o dash lê do mesmo arquivo (nexyo-financeiro/lib/propostas/provas.ts).
    // Objeto sem fonte é descartado, como o dash faz: case sem fonte não vira prova permitida.
    const comFonte = (x) => typeof x.fonte === "string" && x.fonte.trim() !== "";
    return l.map((x) => (x && typeof x === "object" ? (comFonte(x) ? x.case : null) : x)).filter((x) => typeof x === "string" && x.trim() !== "");
  } catch {
    return [];
  }
}
