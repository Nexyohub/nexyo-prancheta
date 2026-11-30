// A revisora do piloto pela ASSINATURA (decisão do dono, 24/11: gastar o limite semanal, não créditos da API). O ciclo do
// piloto roda fora do Mac (cron do Worker ou timer da VPS) e deixa o pedido no banco; aqui o daemon pega um por vez
// (/api/hub/agente/daemon/revisoes), roda `claude -p` sem ferramenta nenhuma e devolve o texto cru e o consumo
// (/api/hub/agente/daemon/revisao). O Hub lê o veredito com a régua do ciclo (lerVeredito) e grava tokens e US$ do pedido.
// Mesma via da revisão do site (nexyo-financeiro/lib/pacotes/revisao-site-assinatura.servidor.ts): sem ANTHROPIC_API_KEY
// no ambiente (ambienteDoClaude só deixa PATH, HOME e afins), então o `claude` usa o login da assinatura.
// Isolado como os agentes (daemon.mjs): cwd numa pasta temporária vazia (sem CLAUDE.md nem .claude/ do projeto) e
// `--setting-sources ""` (sem settings nem hooks de usuário, projeto ou local). Não usa `--bare`: ele pula a leitura do
// Keychain, e o login da assinatura mora lá.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ambienteDoClaude, lerResultado } from "./lib.mjs";

/** O revisor: Sonnet 5.5, diferente da Helena (Opus 5.5) e do autor das peças (código do Hub). */
export const MODELO_DA_REVISORA = "claude-sonnet-5-5";
export const TETO_REVISAO_MS = 120_000;
const REVISORA_MS = 15_000;
const REVISORA_TETO_MS = 300_000;
/** O limite da assinatura (semanal ou de janela) aparece no texto do erro do `claude -p`. */
const ESGOTADA = /usage limit|limit reached|rate limit|limite de uso|quota|out of (?:extra )?usage|weekly limit/i;

/** Argumentos do `claude -p` da revisora: sem ferramenta, sem MCP, sem sessão gravada. A instrução vai como system prompt. */
export function argsDaRevisora(sistema, modelo = MODELO_DA_REVISORA) {
  return [
    "-p", "--model", modelo, "--output-format", "json", "--tools", "", "--strict-mcp-config",
    "--no-session-persistence", "--disable-slash-commands", "--setting-sources", "", "--system-prompt", String(sistema),
  ];
}

/** Roda um `claude -p`. Prompt por stdin, sem shell. */
export function rodarClaudeDaRevisora({ sistema, pedido, env, claudeBin = "claude", timeoutMs = TETO_REVISAO_MS, spawnFn = spawn, modelo = MODELO_DA_REVISORA }) {
  const dir = mkdtempSync(join(tmpdir(), "nexyo-revisora-"));
  const limpar = () => rmSync(dir, { recursive: true, force: true });
  return new Promise((resolve) => {
    const filho = spawnFn(claudeBin, argsDaRevisora(sistema, modelo), { cwd: dir, env: ambienteDoClaude(env), stdio: ["pipe", "pipe", "pipe"] });
    let saida = "", erro = "", fim = false;
    const matar = setTimeout(() => { fim = true; filho.kill("SIGKILL"); }, timeoutMs);
    filho.stdout.on("data", (d) => { saida += d; if (saida.length > 200_000) saida = saida.slice(-200_000); });
    filho.stderr.on("data", (d) => { erro += d; if (erro.length > 20_000) erro = erro.slice(-20_000); });
    filho.on("error", (e) => { clearTimeout(matar); limpar(); resolve({ codigo: -1, saida, erro: String(e.message), estourou: false }); });
    filho.on("close", (codigo) => { clearTimeout(matar); limpar(); resolve({ codigo, saida, erro, estourou: fim }); });
    filho.stdin.on("error", () => {});
    filho.stdin.end(String(pedido));
  });
}

/**
 * O corpo que volta ao Hub a partir da saída do `claude -p`: o texto cru (o Hub lê o veredito) e o consumo; ou a falha,
 * `esgotada` quando a assinatura bateu o limite (o ciclo pode ir à reserva pela API, dentro do teto).
 */
export function corpoDaRevisao(r) {
  const res = r.codigo === -1 ? null : lerResultado(r.saida, { escolha: { modelo: MODELO_DA_REVISORA, esforco: null } });
  const uso = res?.uso ?? null;
  const consumo = { modelo: MODELO_DA_REVISORA, tokensEntrada: uso?.tokensEntrada ?? null, tokensSaida: uso?.tokensSaida ?? null, custoUsd: uso?.custoUsd ?? null };
  if (r.codigo === 0 && res && !res.erro && res.texto) return { resultado: res.texto.slice(0, 20_000), ...consumo, tokensEntrada: consumo.tokensEntrada ?? 0, tokensSaida: consumo.tokensSaida ?? 0, custoUsd: consumo.custoUsd ?? 0 };
  const texto = `${res?.texto ?? ""}\n${r.erro ?? ""}`;
  return { causa: ESGOTADA.test(texto) ? "esgotada" : "falhou", ...consumo };
}

/** Uma rodada: pega um pedido, roda a revisora, devolve. Nada do pedido (peças do lead) vai para o log. */
export async function processarRevisora({ hub, log, env, claudeBin, rodar = rodarClaudeDaRevisora }) {
  const itens = await hub.revisoes();
  for (const it of itens) {
    let corpo;
    try {
      const r = await rodar({ sistema: it.sistema, pedido: it.pedido, env, claudeBin });
      corpo = corpoDaRevisao(r);
      if ("causa" in corpo) log(`revisora ${it.id}: ${corpo.causa} codigo=${r.codigo}${r.estourou ? " (tempo esgotado)" : ""}`);
    } catch (e) {
      corpo = { causa: "falhou", modelo: MODELO_DA_REVISORA, tokensEntrada: null, tokensSaida: null, custoUsd: null };
      log(`revisora ${it.id}: erro ${String(e?.message ?? e).slice(0, 150)}`);
    }
    const g = await hub.revisao(it.id, corpo).catch(() => ({ status: 0 }));
    log(`revisora ${it.id}: ${"causa" in corpo ? corpo.causa : "veredito"} devolvido (HTTP ${g.status}${corpo.custoUsd != null ? `, US$ ${corpo.custoUsd}` : ""})`);
  }
  return itens.length;
}

/** O laço da revisora com recuo (mesma régua da voz): 15 s no normal, dobra até 5 min com o Hub fora ou a migração ausente. */
export function criarLacoDaRevisora({ hub, log, env, claudeBin, rodar, baseMs = REVISORA_MS, tetoMs = REVISORA_TETO_MS }) {
  let falhas = 0;
  return async function rodada() {
    try {
      const n = await processarRevisora({ hub, log, env, claudeBin, rodar });
      if (falhas > 0) log(`revisora voltou depois de ${falhas} falha(s) seguida(s)`);
      falhas = 0;
      return n > 0 ? 0 : baseMs; // fez uma: já procura a próxima
    } catch (e) {
      falhas++;
      if (falhas === 1) log(`revisora falhou, recuando até ${Math.round(tetoMs / 60_000)} min: ${String(e?.message ?? e).slice(0, 150)}`);
      return Math.min(tetoMs, baseMs * 2 ** falhas);
    }
  };
}
