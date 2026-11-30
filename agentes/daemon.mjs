#!/usr/bin/env node
// Daemon do Claude do Nexyo Hub. Escolha: laço em Node (não bash) porque o texto do usuário nunca pode
// passar por shell: o prompt vai por stdin do `claude -p` (spawn sem shell, argumentos em vetor) e o JSON
// do Hub é lido sem eval. `daemon.sh` só carrega o ambiente e chama este arquivo.
//
// Env: HUB_URL, HUB_AGENTE_TOKEN (obrigatórios); HUB_DAEMON_NOME; HUB_CLAUDE_BIN (padrão "claude");
//      HUB_WHISPER_PYTHON (padrão "python3", com faster-whisper e o modelo em cache) e HUB_WHISPER_MODELO (padrão "small");
//      HUB_MCP_BANCO/HUB_MCP_FIXTURE/SUPABASE_* (repassados só ao MCP); HUB_AGENTES_LOG (padrão ~/Library/Logs/nexyo-agentes.log).
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync, appendFileSync, mkdirSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { montarArgs, montarMcpConfig, montarPrompt, montarSistema, ambienteDoClaude, carregarPermissoes, escolhaDoItem, lerResultado } from "./lib.mjs";
import { conferirMcp } from "./conferir-mcp.mjs";
import { ehPedidoDaPrancheta, rodarPranchetaDoSite } from "./prancheta-site.mjs";
import { criarLacoDaRedatora } from "./redatora-piloto.mjs";
import { TIPO_SEM_SITE, ehPedidoSemSite, rodarSemSite, semSiteDisponivel } from "./sem-site.mjs";
import { criarControle, paraleloDoEnv, rodarEmParalelo } from "./paralelo.mjs";
import { criarLacoDaRevisora } from "./revisora-piloto.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const BATIMENTO_MS = 15_000;
const VOZ_MS = 3_000;
const VOZ_TETO_MS = 300_000;
const LIMITE_RESPOSTA = 19_000;
/** Tempo máximo de um `claude -p`. Única fonte do teto: o dash expira pedido em_andamento órfão depois disto + margem. */
export const TETO_PEDIDO_MS = 600_000;
/** Teto do órfão em minutos (10 min do claude + 2 de margem). Espelhado em nexyo-financeiro/lib/agentes/fila.ts
 *  (MINUTOS_PEDIDO_ORFAO) e na migração 20261123; o teste do daemon confere que os números batem. */
export const TETO_ORFAO_MIN = 12;
const TENTATIVAS_RESPOSTA = 4;
/** Espera antes da segunda (e última) conferência do MCP de um pedido. */
const ESPERA_CONFERIR_MS = 2_000;

export function criarLog(arquivo, token) {
  try { mkdirSync(dirname(arquivo), { recursive: true }); } catch {}
  return (msg) => {
    let linha = `${new Date().toISOString()} ${msg}`;
    if (token) linha = linha.split(token).join("[token]");
    try { appendFileSync(arquivo, linha.slice(0, 500) + "\n"); } catch {}
  };
}

export function criarHub({ url, token, daemon, fetchFn = fetch, esperaMs = 1000, log = () => {} }) {
  const base = `${url.replace(/\/$/, "")}/api/hub/agente/daemon`;
  const cab = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  async function chamar(caminho, { metodo = "POST", corpo, consulta = "" } = {}) {
    const r = await fetchFn(`${base}/${caminho}${consulta}`, { method: metodo, headers: cab, body: corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(10_000) });
    let j = null;
    try { j = await r.json(); } catch {}
    return { status: r.status, corpo: j };
  }
  return {
    /** `excluir`: tipos de pedido (`contexto.tipo`) que o Hub tira da CONSULTA antes do limite (nunca um filtro local sobre a janela). */
    pendentes: async (limite = 5, excluir = []) => {
      const fora = excluir.length ? `&excluir=${encodeURIComponent(excluir.join(","))}` : "";
      const r = await chamar("pendentes", { metodo: "GET", consulta: `?limite=${limite}&daemon=${encodeURIComponent(daemon)}${fora}` });
      if (r.status !== 200 || !r.corpo?.ok) throw new Error(`pendentes: HTTP ${r.status}`);
      return r.corpo.itens ?? [];
    },
    assumir: async (id) => (await chamar("assumir", { corpo: { id, daemon } })).status === 200,
    progresso: (id, texto) => chamar("progresso", { corpo: { id, texto } }),
    /** 200 e 409 terminam; qualquer outro status ou erro de rede repete com espera crescente (sem laço infinito). */
    async responder(id, resposta) {
      const corpo = { id, resposta: String(resposta).slice(0, LIMITE_RESPOSTA) };
      let ultimo = { status: 0, corpo: null };
      for (let t = 0; t < TENTATIVAS_RESPOSTA; t++) {
        if (t > 0) await new Promise((r) => setTimeout(r, esperaMs * 2 ** (t - 1)));
        try {
          ultimo = await chamar("responder", { corpo });
          if (ultimo.status === 200 || ultimo.status === 409) return ultimo;
          log(`responder ${id}: HTTP ${ultimo.status} (tentativa ${t + 1}/${TENTATIVAS_RESPOSTA})`);
        } catch (e) {
          ultimo = { status: 0, corpo: null };
          log(`responder ${id}: falha de rede ${e?.name ?? "erro"} (tentativa ${t + 1}/${TENTATIVAS_RESPOSTA})`);
        }
      }
      log(`responder ${id}: desisti; o Hub expira o pedido órfão`);
      return ultimo;
    },
    batimento: () => chamar("batimento", { corpo: { daemon } }),
    /** Tokens, custo e tempo do pedido. Uma tentativa: perder o uso não pode atrasar a resposta. */
    uso: (id, uso) => chamar("uso", { corpo: { id, ...uso } }),
    /** Áudios esperando transcrição (no máximo um por vez). Também vale como batimento. */
    transcricoes: async () => {
      const r = await chamar("transcricoes", { metodo: "GET", consulta: `?daemon=${encodeURIComponent(daemon)}` });
      if (r.status !== 200 || !r.corpo?.ok) throw new Error(`transcricoes: HTTP ${r.status}`);
      return r.corpo.itens ?? [];
    },
    /** Site do pacote na Prancheta: `{acao: "ler"}` devolve a entrada; `{acao: "salvar", ...}` grava (via site_pacote_salvar). */
    prancheta: (id, corpo) => chamar("prancheta", { corpo: { id, ...corpo } }),
    /** Páginas do lead sem site: `{acao: "ler"}` devolve as peças; `{acao: "salvar", estado, pecas, motivo, tentativas}` grava (a rota `sem-site` confere tudo). */
    semSite: (id, corpo) => chamar("sem-site", { corpo: { id, ...corpo } }),
    /** Pedidos da revisora do piloto (no máximo um por vez, já assumido). Também vale como batimento. */
    revisoes: async () => {
      const r = await chamar("revisoes", { metodo: "GET", consulta: `?daemon=${encodeURIComponent(daemon)}` });
      if (r.status !== 200 || !r.corpo?.ok) throw new Error(`revisoes: HTTP ${r.status}`);
      return r.corpo.itens ?? [];
    },
    /** O texto cru do `claude -p` e o consumo (ou a falha) de um pedido da revisora. */
    revisao: (id, corpo) => chamar("revisao", { corpo: { id, ...corpo } }),
    /** Pedidos da Helena (primeira mensagem do piloto; no máximo um por vez, já assumido). Também vale como batimento. */
    redacoes: async () => {
      const r = await chamar("redacoes", { metodo: "GET", consulta: `?daemon=${encodeURIComponent(daemon)}` });
      if (r.status !== 200 || !r.corpo?.ok) throw new Error(`redacoes: HTTP ${r.status}`);
      return r.corpo.itens ?? [];
    },
    /** O texto cru do `claude -p` da Helena e o consumo (ou a falha). */
    redacao: (id, corpo) => chamar("redacao", { corpo: { id, ...corpo } }),
    transcrito: (id, { texto = null, erro = null }) => chamar("transcrito", { corpo: { id, ...(texto !== null ? { texto } : { erro }) } }),
  };
}

/** Roda o claude -p de UM pedido. Prompt por stdin, sem shell; arquivos temporários 0600 apagados no fim. */
export async function rodarClaude({ item, env, claudeBin, permissoes, timeoutMs = TETO_PEDIDO_MS, conferir, esperaConferirMs = ESPERA_CONFERIR_MS, escolha = null }) {
  if (!Object.hasOwn(permissoes.papeis, item.papel)) throw new Error("papel desconhecido"); // antes de montar caminho de arquivo
  // Sem as ferramentas o Claude responderia "não tenho acesso ao CRM": o pedido não roda (ver conferir-mcp.mjs).
  const config = montarMcpConfig({ item, env });
  const esperadas = permissoes.papeis[item.papel].ferramentas;
  let mcp = await (conferir ?? conferirMcp)({ config, esperadas });
  // Uma nova tentativa, curta: disco lento ou node frio não descartam um pedido já assumido. Falha que se repete é real.
  if (!mcp.ok) {
    const primeira = mcp.erro;
    await new Promise((r) => setTimeout(r, esperaConferirMs));
    mcp = await (conferir ?? conferirMcp)({ config, esperadas });
    if (!mcp.ok && primeira !== mcp.erro) mcp = { ...mcp, erro: `${mcp.erro} (1ª tentativa: ${primeira})` };
  }
  if (!mcp.ok) return { codigo: -2, saida: "", erro: mcp.erro, estourou: false, semFerramentas: true };
  const dir = mkdtempSync(join(tmpdir(), "nexyo-agente-"));
  const limpar = () => rmSync(dir, { recursive: true, force: true });
  let args, entrada;
  try {
    const papel = item.papel;
    const mcpConfig = join(dir, "mcp.json");
    const sistema = join(dir, "sistema.md");
    writeFileSync(mcpConfig, JSON.stringify(config), { mode: 0o600 });
    writeFileSync(sistema, montarSistema({ papel, permissoes, ler: (rel) => readFileSync(join(AQUI, rel), "utf8") }), { mode: 0o600 });
    args = montarArgs({ papel, permissoes, mcpConfig, systemPrompt: sistema, escolha });
    entrada = montarPrompt({ item });
  } catch (e) {
    limpar();
    return Promise.reject(e);
  }
  return new Promise((resolve) => {
    const filho = spawn(claudeBin, args, { cwd: dir, env: ambienteDoClaude(env), stdio: ["pipe", "pipe", "pipe"] });
    let saida = "", erro = "", fim = false;
    const matar = setTimeout(() => { fim = true; filho.kill("SIGKILL"); }, timeoutMs);
    filho.stdout.on("data", (d) => { saida += d; if (saida.length > 200_000) saida = saida.slice(-200_000); });
    filho.stderr.on("data", (d) => { erro += d; if (erro.length > 20_000) erro = erro.slice(-20_000); });
    filho.on("error", (e) => { clearTimeout(matar); limpar(); resolve({ codigo: -1, saida, erro: String(e.message), estourou: false }); });
    filho.on("close", (codigo) => { clearTimeout(matar); limpar(); resolve({ codigo, saida, erro, estourou: fim }); });
    filho.stdin.on("error", () => {});
    filho.stdin.end(entrada);
  });
}

/**
 * Um ciclo: pega pendentes e atende. Os pedidos da Prancheta rodam em paralelo, até `controle.n` ao mesmo tempo
 * (PRANCHETA_PARALELO, com recuo no limite da assinatura: ver paralelo.mjs); os outros (sem site incluído) seguem um a um.
 * Retorna quantos atendeu. Batimento roda à parte (ver principal).
 */
export async function processarCiclo({ hub, log, env, claudeBin, permissoes, conferir, esperaConferirMs, prancheta = rodarPranchetaDoSite, semSite = rodarSemSite, controle = criarControle({ n: paraleloDoEnv(env), log }) }) {
  const limite = Math.max(5, controle.n);
  let itens = await hub.pendentes(limite);
  // Pedido sem site só é processado se a rota `sem-site` existir: sem ela fica pendente (não queima tentativa). E ele NÃO pode
  // ocupar a janela de pendentes: com a rota ausente, a janela é refeita pedindo ao Hub os pendentes SEM esse tipo (o filtro
  // vai na consulta, antes do limite: 60 pedidos sem site parados não escondem o de outro tipo que está atrás deles).
  if (itens.some(ehPedidoSemSite) && !(await semSiteDisponivel(hub, log))) {
    itens = await hub.pendentes(limite, [TIPO_SEM_SITE]);
  }
  const daPrancheta = [], outros = [];
  for (const item of itens) (ehPedidoDaPrancheta(item) ? daPrancheta : outros).push(item);
  const recuosAntes = controle.recuos;
  const [noPool, noClaude] = await Promise.all([
    rodarEmParalelo(daPrancheta, controle, async (item) => {
      if (!(await hub.assumir(item.id))) { log(`pedido ${item.id} já assumido por outro, pulando`); return 0; }
      log(`pedido ${item.id} papel=${item.papel} assumido (Prancheta, paralelo ${controle.n})`);
      try {
        // O pacote: pipeline em código com a IA escritora, não `claude -p` com MCP. Ver prancheta-site.mjs.
        await prancheta({ item, hub, log, env, permissoes, envolverIa: controle.envolver });
      } catch (e) {
        log(`pedido ${item.id} erro: ${String(e.message).slice(0, 200)}`);
      }
      return 1;
    }),
    processarUmAUm({ itens: outros, hub, log, env, claudeBin, permissoes, conferir, esperaConferirMs, semSite }),
  ]);
  if (daPrancheta.length > 0 && controle.recuos === recuosAntes) controle.recuperar();
  return noPool.reduce((t, r) => t + (r.ok ? r.valor : 0), 0) + noClaude;
}

async function processarUmAUm({ itens, hub, log, env, claudeBin, permissoes, conferir, esperaConferirMs, semSite }) {
  let feitos = 0;
  for (const item of itens) {
    if (!(await hub.assumir(item.id))) { log(`pedido ${item.id} já assumido por outro, pulando`); continue; }
    log(`pedido ${item.id} papel=${item.papel} assumido`);
    try {
      if (ehPedidoSemSite(item)) {
        // As páginas do lead sem site: laço de direção em código (até 3 tentativas), não `claude -p` com MCP. Ver sem-site.mjs.
        await semSite({ item, hub, log, env, permissoes });
        feitos++;
        continue;
      }
      const e = escolhaDoItem(item);
      if (!e.ok) {
        log(`pedido ${item.id} recusado: modelo ou esforço fora da lista`);
        await hub.responder(item.id, "Não rodei este pedido: o modelo ou o esforço escolhido não está na lista do Hub. Escolha de novo no painel e peça outra vez.");
        feitos++;
        continue;
      }
      const r = await rodarClaude({ item, env, claudeBin, permissoes, conferir, esperaConferirMs, escolha: e.escolha });
      const res = r.semFerramentas ? null : lerResultado(r.saida, { escolha: e.escolha });
      // O uso vai antes da resposta (o pedido ainda está em andamento) e vale mesmo em falha: o custo foi gasto.
      if (res?.uso) {
        const u = await hub.uso(item.id, res.uso).catch(() => ({ status: 0 }));
        if (u.status !== 200) log(`pedido ${item.id}: uso não gravado (HTTP ${u.status})`);
      }
      if (r.codigo === 0 && res && !res.erro && res.texto) {
        await hub.responder(item.id, res.texto); // 409 se o agente já respondeu pela ferramenta: ok
        log(`pedido ${item.id} concluído`);
      } else if (r.semFerramentas) {
        log(`pedido ${item.id} não rodou: mcp ${r.erro.slice(0, 200)}`);
        await hub.responder(item.id, "Não rodei este pedido: as ferramentas do CRM não subiram neste computador, e sem elas a resposta sairia sem dado. Quem cuida do Hub precisa olhar o log do daemon; depois, peça de novo.");
      } else {
        log(`pedido ${item.id} falhou codigo=${r.codigo}${r.estourou ? " (tempo esgotado)" : ""}: ${r.erro.trim().split("\n").pop()?.slice(0, 200) ?? ""}`);
        await hub.responder(item.id, r.estourou ? "O Claude demorou demais e foi interrompido. Peça de novo." : "Não consegui concluir este pedido por um erro no Claude. Peça de novo; se repetir, avise quem cuida do Hub.");
      }
    } catch (e) {
      log(`pedido ${item.id} erro: ${String(e.message).slice(0, 200)}`);
      await hub.responder(item.id, "Não consegui montar este pedido (papel inválido ou erro interno). A equipe foi avisada no log.").catch(() => {});
    }
    feitos++;
  }
  return feitos;
}

/** Extensão do arquivo temporário pelo mime (o decodificador do whisper olha o conteúdo; a extensão só ajuda). */
const EXTENSAO = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/x-wav": "wav" };
export const TETO_TRANSCRICAO_MS = 120_000;

/** Roda o transcritor local num arquivo. Sem shell; o texto sai do stdout. */
export function rodarWhisper({ arquivo, env, timeoutMs = TETO_TRANSCRICAO_MS, python = env.HUB_WHISPER_PYTHON || "python3", script = join(AQUI, "transcrever.py") }) {
  return new Promise((resolve) => {
    const e = ambienteDoClaude(env);
    if (env.HUB_WHISPER_MODELO) e.HUB_WHISPER_MODELO = env.HUB_WHISPER_MODELO;
    const filho = spawn(python, [script, arquivo], { env: e, stdio: ["ignore", "pipe", "pipe"] });
    let saida = "", erro = "", fim = false;
    const matar = setTimeout(() => { fim = true; filho.kill("SIGKILL"); }, timeoutMs);
    filho.stdout.on("data", (d) => { saida += d; if (saida.length > 50_000) saida = saida.slice(-50_000); });
    filho.stderr.on("data", (d) => { erro += d; if (erro.length > 5_000) erro = erro.slice(-5_000); });
    filho.on("error", (x) => { clearTimeout(matar); resolve({ codigo: -1, saida: "", erro: String(x.message), estourou: false }); });
    filho.on("close", (codigo) => { clearTimeout(matar); resolve({ codigo, saida, erro, estourou: fim }); });
  });
}

/**
 * Uma rodada da voz: pega um áudio, grava num temporário 0600, transcreve e devolve o texto (ou o erro). O áudio nunca vai
 * para o log; o arquivo é apagado no fim. Retorna quantos transcreveu.
 */
export async function processarVoz({ hub, log, env, whisper = rodarWhisper }) {
  const itens = await hub.transcricoes();
  for (const t of itens) {
    const dir = mkdtempSync(join(tmpdir(), "nexyo-voz-"));
    try {
      const base = String(t.mime).split(";")[0].trim().toLowerCase();
      const arquivo = join(dir, `audio.${EXTENSAO[base] ?? "bin"}`);
      writeFileSync(arquivo, Buffer.from(String(t.audio), "base64"), { mode: 0o600 });
      const r = await whisper({ arquivo, env });
      const texto = r.saida.trim().slice(0, 8000);
      if (r.codigo === 0) {
        await hub.transcrito(t.id, texto ? { texto } : { erro: "sem fala" });
        log(`voz ${t.id} transcrita (${texto.length} caracteres)`);
      } else {
        log(`voz ${t.id} falhou codigo=${r.codigo}${r.estourou ? " (tempo esgotado)" : ""}: ${r.erro.trim().split("\n").pop()?.slice(0, 200) ?? ""}`);
        await hub.transcrito(t.id, { erro: r.estourou ? "tempo esgotado" : "falha no whisper" });
      }
    } catch (e) {
      log(`voz ${t.id} erro: ${String(e.message).slice(0, 200)}`);
      await hub.transcrito(t.id, { erro: "erro interno" }).catch(() => {});
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  return itens.length;
}

/**
 * O laço da voz com recuo: 3 s no normal; a cada falha seguida dobra até 5 min (Hub fora, migração ainda não aplicada) e volta a
 * 3 s no primeiro sucesso. O log é por mudança de estado (começou a falhar, voltou), nunca por tentativa: falha de horas não
 * enche o log de uma linha a cada 3 s. Devolve a função de uma rodada, que diz quanto esperar até a próxima.
 */
export function criarLacoDaVoz({ hub, log, env, whisper, baseMs = VOZ_MS, tetoMs = VOZ_TETO_MS }) {
  let falhas = 0;
  return async function rodada() {
    try {
      await processarVoz({ hub, log, env, whisper });
      if (falhas > 0) log(`voz voltou depois de ${falhas} falha(s) seguida(s)`);
      falhas = 0;
      return baseMs;
    } catch (e) {
      falhas++;
      if (falhas === 1) log(`voz falhou, recuando até ${Math.round(tetoMs / 60_000)} min: ${String(e.message).slice(0, 150)}`);
      return Math.min(tetoMs, baseMs * 2 ** falhas);
    }
  };
}

async function principal() {
  const env = process.env;
  if (!env.HUB_URL || !env.HUB_AGENTE_TOKEN) {
    console.error("[agentes] falta HUB_URL ou HUB_AGENTE_TOKEN");
    process.exit(1);
  }
  const daemon = env.HUB_DAEMON_NOME || "mac-local";
  const log = criarLog(env.HUB_AGENTES_LOG || join(homedir(), "Library", "Logs", "nexyo-agentes.log"), env.HUB_AGENTE_TOKEN);
  const hub = criarHub({ url: env.HUB_URL, token: env.HUB_AGENTE_TOKEN, daemon, log });
  const permissoes = carregarPermissoes();
  const claudeBin = env.HUB_CLAUDE_BIN || "claude";
  // O controle do paralelo da Prancheta vive entre ciclos: um recuo no limite vale para os ciclos seguintes.
  const controle = criarControle({ n: paraleloDoEnv(env), log });
  log(`daemon ${daemon} iniciado (Prancheta em paralelo: ${controle.n})`);
  // Batimento próprio, independente do laço: continua enquanto um claude -p roda, senão o Hub expira o pedido.
  const bater = () => hub.batimento().catch((e) => log(`batimento falhou: ${String(e.message).slice(0, 100)}`));
  setInterval(bater, BATIMENTO_MS).unref();
  // A voz roda num laço próprio, curto (3 s): a pessoa espera o texto com o painel aberto, mesmo enquanto um claude -p roda.
  const rodadaDaVoz = criarLacoDaVoz({ hub, log, env });
  (async () => {
    for (;;) {
      const espera = await rodadaDaVoz();
      await new Promise((r) => setTimeout(r, espera));
    }
  })();
  // A revisora do piloto (assinatura) num laço próprio: um `claude -p` longo de outro pedido não segura o lead.
  const rodadaDaRevisora = criarLacoDaRevisora({ hub, log, env, claudeBin });
  (async () => {
    for (;;) {
      const espera = await rodadaDaRevisora();
      await new Promise((r) => setTimeout(r, espera));
    }
  })();
  // A Helena (primeira mensagem do piloto) num laço próprio, pelo mesmo motivo.
  const rodadaDaRedatora = criarLacoDaRedatora({ hub, log, env, claudeBin });
  (async () => {
    for (;;) {
      const espera = await rodadaDaRedatora();
      await new Promise((r) => setTimeout(r, espera));
    }
  })();
  for (;;) {
    try { await processarCiclo({ hub, log, env, claudeBin, permissoes, controle }); }
    catch (e) { log(`ciclo falhou: ${String(e.message).slice(0, 150)}`); }
    await new Promise((r) => setTimeout(r, BATIMENTO_MS));
  }
}

if (import.meta.url === `file://${process.argv[1]}`) principal();
