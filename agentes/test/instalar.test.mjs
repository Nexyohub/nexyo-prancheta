import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../launchd/instalar-daemon.sh", import.meta.url));
const principal = () => join(execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: fileURLToPath(new URL("..", import.meta.url)) }).toString().trim(), "..");
const render = (env = {}) => execFileSync("bash", [SCRIPT, "--dry-run"], { env: { ...process.env, ...env } }).toString();

test("plist renderizado não tem variável de shell nem marcador: launchd não expande $HOME", () => {
  const p = render({ CLAUDE_BIN: "/opt/x/claude" }).replace(/<!--[\s\S]*?-->/g, "");
  assert.doesNotMatch(p, /\$HOME|\$\{|__[A-Z]+__/);
  assert.ok(p.includes(`${process.env.HOME}/.local/bin`), "o PATH leva o caminho absoluto de ~/.local/bin");
  assert.ok(p.includes("<key>HUB_CLAUDE_BIN</key><string>/opt/x/claude</string>"));
  assert.ok(p.includes(`<string>${resolve(principal(), "agentes/daemon.sh")}</string>`), "roda o daemon.sh do checkout principal, não da worktree");
  assert.doesNotMatch(p, /TOKEN|SERVICE_ROLE|SUPABASE/, "credencial nunca vai no plist");
});

test("o plist passa no plutil", { skip: !existsSync("/usr/bin/plutil") }, () => {
  const r = spawnSync("plutil", ["-lint", "-"], { input: render({ CLAUDE_BIN: "/opt/x/claude" }) });
  assert.equal(r.status, 0, r.stdout.toString() + r.stderr.toString());
});

test("sem --dry-run copia só para o diretório indicado e não liga nada", () => {
  const dir = mkdtempSync(join(tmpdir(), "la-"));
  const saida = execFileSync("bash", [SCRIPT], { env: { ...process.env, LAUNCH_AGENTS_DIR: dir, CLAUDE_BIN: "/opt/x/claude" } }).toString();
  assert.ok(readFileSync(join(dir, "br.com.nexyohub.agentes.plist"), "utf8").includes("br.com.nexyohub.agentes"));
  assert.match(saida, /launchctl bootstrap/);
});

test("o exemplo de ambiente lista toda variável do daemon e do MCP, sem valor", () => {
  const ex = readFileSync(fileURLToPath(new URL("../hub-agentes.env.example", import.meta.url)), "utf8");
  const linhas = ex.split("\n").filter((l) => l && !l.startsWith("# "));
  for (const l of linhas) assert.match(l, /^#?[A-Z_]+=$/, `linha com valor: ${l}`);
  const nomes = linhas.map((l) => l.replace(/^#/, "").slice(0, -1));
  // Opcional vem comentada: `daemon.sh` faz `set -a; . arquivo`, e HUB_CLAUDE_BIN= vazio apagaria o caminho que o plist fixa.
  for (const k of ["HUB_CLAUDE_BIN", "HUB_DAEMON_NOME", "HUB_AGENTES_LOG", "HUB_MCP_FIXTURE", "HUB_PROVAS"]) assert.ok(linhas.includes(`#${k}=`), `${k} tem de vir comentada`);
  for (const n of ["HUB_URL", "HUB_AGENTE_TOKEN", "HUB_MCP_BANCO", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]) assert.ok(nomes.includes(n), `falta ${n}`);
  // Toda variável que o daemon e o MCP leem do ambiente aparece no exemplo (as do pedido vêm da fila, não do arquivo).
  const fontes = ["../daemon.mjs", "../lib.mjs", "../../ferramentas/hub-mcp/src/index.mjs", "../../ferramentas/hub-mcp/src/banco.mjs"]
    .map((f) => readFileSync(fileURLToPath(new URL(f, import.meta.url)), "utf8")).join("\n");
  const lidas = new Set([...fontes.matchAll(/env\.([A-Z][A-Z_]+)/g)].map((m) => m[1]));
  for (const k of ["PATH", "HOME", "HUB_PEDIDO_ID", "HUB_ORG_ID", "HUB_PAPEL"]) lidas.delete(k);
  for (const k of lidas) assert.ok(nomes.includes(k), `o daemon ou o MCP lê ${k}, e o exemplo não lista`);
});
