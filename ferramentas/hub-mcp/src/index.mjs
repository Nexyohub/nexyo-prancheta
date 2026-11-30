#!/usr/bin/env node
// Servidor MCP (stdio) do Nexyo Hub. Iniciado pelo daemon por pedido da fila, com o ambiente:
//   HUB_PEDIDO_ID, HUB_ORG_ID, HUB_URL, HUB_AGENTE_TOKEN  (identidade do pedido: vem da fila, nunca do modelo)
//   HUB_MCP_BANCO = supabase | fixture; SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY | HUB_MCP_FIXTURE=<arquivo.json>
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { criarBancoDoAmbiente, lerProvas } from "./banco.mjs";
import { readFileSync } from "node:fs";
import { criarFerramentas } from "./ferramentas.mjs";
import { filtrarPorPapel } from "./papel.mjs";

export function contextoDoAmbiente(env = process.env) {
  const faltando = ["HUB_PEDIDO_ID", "HUB_ORG_ID"].filter((k) => !env[k]);
  if (faltando.length) throw new Error(`ambiente incompleto: falta ${faltando.join(", ")}`);
  return { pedidoId: env.HUB_PEDIDO_ID, orgId: env.HUB_ORG_ID, hubUrl: env.HUB_URL, agenteToken: env.HUB_AGENTE_TOKEN, papel: env.HUB_PAPEL };
}

async function main() {
  const ctx = contextoDoAmbiente();
  const banco = await criarBancoDoAmbiente();
  const servidor = new McpServer({ name: "nexyo-hub", version: "0.1.0" });
  const permissoes = JSON.parse(readFileSync(new URL("../../../agentes/permissoes.json", import.meta.url), "utf8"));
  for (const f of filtrarPorPapel(criarFerramentas({ banco, ctx, provas: lerProvas() }), process.env.HUB_PAPEL, permissoes)) {
    servidor.registerTool(f.nome, { description: f.descricao, inputSchema: f.entrada }, async (args) => {
      try {
        const r = await f.executar(args);
        return { content: [{ type: "text", text: JSON.stringify(r) }] };
      } catch (e) {
        return { isError: true, content: [{ type: "text", text: JSON.stringify({ erro: "falha_na_ferramenta", detalhe: String(e?.message ?? e).slice(0, 300) }) }] };
      }
    });
  }
  await servidor.connect(new StdioServerTransport());
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(`[hub-mcp] ${e.message}`);
    process.exit(1);
  });
}
