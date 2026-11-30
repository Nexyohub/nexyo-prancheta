// Confere o MCP de um pedido ANTES de o `claude -p` rodar. Motivo: se o servidor morre ao subir (dependência ausente,
// SUPABASE_* faltando), o Claude segue sem ferramenta nenhuma e responde "não tenho acesso às ferramentas do CRM"
// (pedido de2587ce, 21/11). Aqui o mesmo comando e o mesmo ambiente do mcp.json sobem, respondem `initialize` e
// `tools/list`, e a lista tem que conter todas as ferramentas do papel. Falhou: o pedido não roda.
import { spawn } from "node:child_process";

const VERSAO_PROTOCOLO = "2025-06-18";

/** @returns {Promise<{ok: true} | {ok: false, erro: string, faltando?: string[]}>} */
export function conferirMcp({ config, esperadas, timeoutMs = 15_000 }) {
  const [servidor] = Object.values(config.mcpServers ?? {});
  if (!servidor) return Promise.resolve({ ok: false, erro: "mcp.json sem servidor" });
  return new Promise((resolve) => {
    let fim = false, buffer = "", stderr = "";
    const filho = spawn(servidor.command, servidor.args ?? [], { env: servidor.env ?? {}, stdio: ["pipe", "pipe", "pipe"] });
    const acabar = (r) => {
      if (fim) return;
      fim = true;
      clearTimeout(relogio);
      filho.kill("SIGKILL");
      resolve(r);
    };
    const motivo = () => stderr.trim().split("\n").pop()?.slice(0, 200) || "sem mensagem";
    const relogio = setTimeout(() => acabar({ ok: false, erro: `MCP não respondeu no tempo (${timeoutMs} ms): ${motivo()}` }), timeoutMs);
    const enviar = (m) => filho.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
    filho.stdin.on("error", () => {});
    filho.stderr.on("data", (d) => { stderr = (stderr + d).slice(-4000); });
    filho.on("error", (e) => acabar({ ok: false, erro: `MCP não subiu: ${e.message}` }));
    filho.on("close", (codigo) => acabar({ ok: false, erro: `MCP saiu (código ${codigo}): ${motivo()}` }));
    const ferramentas = new Set();
    filho.stdout.setEncoding("utf8");
    filho.stdout.on("data", (d) => {
      buffer += d;
      let i;
      while ((i = buffer.indexOf("\n")) >= 0) {
        const linha = buffer.slice(0, i).trim();
        buffer = buffer.slice(i + 1);
        if (!linha) continue;
        let m;
        try { m = JSON.parse(linha); } catch { continue; }
        if (m.method) continue; // pedido ou aviso do servidor, não resposta nossa
        if (m.id === 1) {
          if (m.error) return acabar({ ok: false, erro: `MCP recusou initialize: ${m.error.message}` });
          enviar({ method: "notifications/initialized" });
          enviar({ id: 2, method: "tools/list", params: {} });
        } else if (typeof m.id === "number" && m.id >= 2) {
          if (m.error) return acabar({ ok: false, erro: `MCP recusou tools/list: ${m.error.message}` });
          for (const t of m.result?.tools ?? []) ferramentas.add(t.name);
          // Paginação do MCP: segue o cursor até o fim (com teto, para um servidor com defeito não girar para sempre).
          if (m.result?.nextCursor && m.id < 20) { enviar({ id: m.id + 1, method: "tools/list", params: { cursor: m.result.nextCursor } }); continue; }
          const faltando = esperadas.filter((f) => !ferramentas.has(f));
          return acabar(faltando.length ? { ok: false, erro: `MCP sem ${faltando.join(", ")}`, faltando } : { ok: true });
        }
      }
    });
    enviar({ id: 1, method: "initialize", params: { protocolVersion: VERSAO_PROTOCOLO, capabilities: {}, clientInfo: { name: "nexyo-daemon", version: "1" } } });
  });
}
