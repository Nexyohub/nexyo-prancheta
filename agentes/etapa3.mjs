// Etapa 3 pela IA, modo AGENTE (arquitetura "Prancheta 100% IA", passo 4): um `claude -p` pela assinatura, com o MCP da
// etapa 3 (etapa3-mcp.mjs: ler_material, medir, conferir_travas), escolhe o material e escreve relatório e proposta. O
// código aqui só monta o processo e, no fim, passa a resposta pela MESMA trava do salvar (conferirEtapa3); reprovou, o
// motivo volta por extenso à próxima tentativa (até 3). Nada é completado por código.
//
// Ainda atrás de flag: nenhum pedido da fila chama este runner. O construtor único (F2, passo 2) pluga isto no laço.
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { ambienteDoClaude } from "./lib.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
export const DASH = join(AQUI, "..", "nexyo-financeiro");
const ENTRADA_TS = join(DASH, "lib", "pacotes", "etapa3-ia.ts");
export const FERRAMENTAS = ["ler_material", "medir", "conferir_travas"];
export const MAX_TURNOS = 25;

let moduloEmCache = null; // a promise: duas chamadas ao mesmo tempo esperam o mesmo bundle
/** Empacota `etapa3-ia.ts` num .mjs no cache do dash e importa. Uma vez por processo. */
export function carregarEtapa3() {
  moduloEmCache ??= empacotar().catch((e) => { moduloEmCache = null; throw e; });
  return moduloEmCache;
}
async function empacotar() {
  const esbuild = createRequire(join(DASH, "package.json"))("esbuild");
  const saida = join(DASH, "node_modules", ".cache", "etapa3", `etapa3-${process.pid}.mjs`);
  mkdirSync(dirname(saida), { recursive: true });
  await esbuild.build({
    entryPoints: [ENTRADA_TS], outfile: saida, bundle: true, platform: "node", format: "esm", target: "node20",
    tsconfig: join(DASH, "tsconfig.json"), packages: "external", logLevel: "silent", loader: { ".css": "empty" },
  });
  try { return await import(pathToFileURL(saida).href); } finally { rmSync(saida, { force: true }); }
}

/** Argumentos do `claude -p`: sem ferramenta nativa, só as 3 do MCP da etapa 3, sem sessão salva, saída JSON. */
export function argsDaEtapa3({ mcpConfig, modelo = "opus", maxTurnos = MAX_TURNOS }) {
  return [
    "-p", "--model", modelo,
    "--strict-mcp-config", "--mcp-config", mcpConfig,
    "--tools", "",
    "--allowedTools", FERRAMENTAS.map((f) => `mcp__etapa3__${f}`).join(","),
    "--permission-mode", "dontAsk", "--no-session-persistence", "--disable-slash-commands", "--setting-sources", "",
    "--max-turns", String(maxTurnos), "--output-format", "json",
  ];
}

/** Config do MCP para UM pacote: o arquivo do material vem daqui (do runner), nunca do modelo. */
export function mcpConfigDaEtapa3({ arquivoMaterial, node = process.execPath, env = process.env }) {
  const e = { ETAPA3_MATERIAL: arquivoMaterial };
  for (const k of ["PATH", "HOME"]) if (env[k] !== undefined) e[k] = env[k];
  return { mcpServers: { etapa3: { command: node, args: [join(AQUI, "etapa3-mcp.mjs")], env: e } } };
}

/** O JSON final da resposta (com ou sem cerca ```json). `null` = não é JSON. */
export function jsonDaResposta(t) {
  const s = String(t ?? "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { return JSON.parse(s); } catch { return null; }
}

function rodarClaude({ claudeBin, args, entrada, env, cwd, timeoutMs }) {
  return new Promise((resolve) => {
    const filho = spawn(claudeBin, args, { cwd, env: ambienteDoClaude(env), stdio: ["pipe", "pipe", "pipe"] });
    let saida = "", erro = "";
    const matar = setTimeout(() => filho.kill("SIGKILL"), timeoutMs);
    filho.stdout.on("data", (d) => { saida += d; if (saida.length > 400_000) saida = saida.slice(-400_000); });
    filho.stderr.on("data", (d) => { erro += d; if (erro.length > 20_000) erro = erro.slice(-20_000); });
    filho.on("error", (e) => { clearTimeout(matar); resolve({ codigo: -1, saida, erro: String(e.message) }); });
    filho.on("close", (codigo) => { clearTimeout(matar); resolve({ codigo, saida, erro }); });
    filho.stdin.on("error", () => {});
    filho.stdin.end(entrada);
  });
}

/**
 * Um pacote: até 3 tentativas do agente. Devolve o resultado da etapa (o mesmo formato de `etapa3PelaIa`) e a medição
 * (turnos e tempo de cada tentativa), que substitui a estimativa do item 6 da arquitetura.
 */
export async function rodarEtapa3Agente({ material, historico = [], env = process.env, claudeBin = "claude", modelo = "opus", timeoutMs = 15 * 60_000, carregar = carregarEtapa3, rodar = rodarClaude, log = () => {} }) {
  const mod = await carregar();
  const dir = mkdtempSync(join(tmpdir(), "nexyo-etapa3-"));
  const hist = [...historico];
  const medicao = [];
  try {
    const arquivoMaterial = join(dir, "material.json");
    const mcpConfig = join(dir, "mcp.json");
    writeFileSync(arquivoMaterial, JSON.stringify(material), { mode: 0o600 });
    writeFileSync(mcpConfig, JSON.stringify(mcpConfigDaEtapa3({ arquivoMaterial, env })), { mode: 0o600 });
    let ultimo = "";
    for (let n = 1; n <= mod.TENTATIVAS_ETAPA3; n++) {
      const t0 = Date.now();
      const r = await rodar({ claudeBin, args: argsDaEtapa3({ mcpConfig, modelo }), entrada: mod.pedidoEtapa3(material, { ferramentas: true, historico: hist }), env, cwd: dir, timeoutMs });
      let j = null; try { j = JSON.parse(String(r.saida).trim()); } catch { j = null; }
      const turnos = Number.isInteger(j?.num_turns) ? j.num_turns : null;
      medicao.push({ tentativa: n, turnos, ms: Date.now() - t0, codigo: r.codigo });
      const x = j && typeof j.result === "string" ? jsonDaResposta(j.result) : null;
      const motivos = r.codigo !== 0 && !x ? [`o agente parou (código ${r.codigo})`] : x === null ? ["a resposta não é JSON"] : mod.conferirEtapa3(x, material);
      log(`etapa3: tentativa ${n}: ${motivos.length ? motivos.slice(0, 2).join("; ").slice(0, 200) : "travas ok"} (${turnos ?? "?"} turnos, ${Math.round((Date.now() - t0) / 1000)} s)`);
      if (!motivos.length) {
        // o mesmo caminho da versão sem ferramentas: uma IA que devolve a resposta já conferida
        const res = await mod.etapa3PelaIa(material, { ia: async () => JSON.stringify(x) });
        return { resultado: { ...res, tentativas: n }, medicao };
      }
      ultimo = motivos.slice(0, 6).join("; ");
      hist.push(`tentativa ${n}: ${ultimo}`.slice(0, 600));
    }
    return { resultado: { estado: "refazer", motivo: ultimo, tentativas: mod.TENTATIVAS_ETAPA3 }, medicao };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
