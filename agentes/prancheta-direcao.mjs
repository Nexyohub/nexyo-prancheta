#!/usr/bin/env node
// A Prancheta escreve a direção por nicho que o gerador do pacote aplica (nexyo-financeiro/lib/pacotes/direcao.ts).
//
// Por que um script e não um pedido na fila: o pacote é gerado dentro do dash (Worker), de forma síncrona, e o daemon
// do Claude roda no Mac, assíncrono. A direção é por NICHO (sem lead, sem PII), então é escrita antes, versionada e
// revisada por commit; a peça de cada lead sai na hora, com a direção já pronta, e cai na régua do código se ela faltar.
//
// Mesmo prompt de sistema do daemon (_base.md + producao-sites.md + anexos de permissoes.json), mesmo modelo, sem
// ferramenta nenhuma. Teto de custo: 1 chamada, --max-turns 2, 5 minutos, e no máximo 1 rodada a cada 24 h sem
// --forcar. Roda na assinatura (ambienteDoClaude tira ANTHROPIC_API_KEY). Custo e tokens vão para provedores.log.
//
// Uso: node agentes/prancheta-direcao.mjs [--forcar] [--saida <arquivo.json>]
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ambienteDoClaude, carregarPermissoes, montarSistema } from "./lib.mjs";
import { lerSintese } from "./producao-sites/referencias/acervo.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const PACOTES = join(AQUI, "../nexyo-financeiro/lib/pacotes");
const PAPEL = "producao-sites";
const TETO_MS = 300_000;
const INTERVALO_MIN_MS = 24 * 3600_000;
const LOG_PROVEDORES = "/Volumes/PortableSSD/orquestra-ruama/logs/provedores.log";

const ehObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const umDe = (lista, v) => typeof v === "string" && lista.includes(v);

/** Espelho de validarDirecaoDoNicho (direcao.ts). O teste do dash confere o arquivo final com a versão TS. */
export function validarEntrada(x, L) {
  if (!ehObj(x)) return "não é objeto";
  if (!Array.isArray(x.ordem) || x.ordem.length !== L.secoes.length || !x.ordem.every((s) => umDe(L.secoes, s)) || new Set(x.ordem).size !== x.ordem.length) return "ordem fora dos limites";
  if (!umDe(L.titulosDeServicos, x.servicos)) return "título de serviços fora da lista";
  if (!umDe(L.titulosDoSobre, x.sobre)) return "título do sobre fora da lista";
  if (!umDe(L.tons, x.tom)) return "tom fora da lista";
  if (!umDe(L.modelosDePlataforma, x.plataforma)) return "modelo de plataforma fora da lista";
  if (x.motivo !== undefined && (typeof x.motivo !== "string" || x.motivo.length > L.motivoMax)) return "motivo longo demais";
  if (Object.keys(x).some((k) => !CHAVES_DA_ENTRADA.includes(k))) return "campo fora do formato";
  if (x.estilo !== undefined) {
    if (!ehObj(x.estilo)) return "estilo não é objeto";
    for (const [k, v] of Object.entries(x.estilo)) {
      if (!Object.hasOwn(L.estilo, k)) return `alavanca de estilo desconhecida: ${k}`;
      if (!umDe(L.estilo[k], v)) return `estilo.${k} fora da lista`;
    }
    const acento = x.estilo.acento ?? L.estiloPadrao.acento;
    if (acento !== "neutro" && x.tom !== "petroleo" && acento !== x.tom) return "acento diferente do tom (1 cor por peça)";
  }
  return null;
}
const CHAVES_DA_ENTRADA = ["ordem", "servicos", "sobre", "tom", "plataforma", "motivo", "estilo"];

/** O primeiro bloco ```json da resposta (ou o texto inteiro, se for só JSON). */
export function extrairJson(texto) {
  const bloco = /```json\s*([\s\S]*?)```/i.exec(texto)?.[1] ?? texto;
  return JSON.parse(bloco.trim());
}

/** Bloco do acervo: o que cada nicho ensina (sintese/<nicho>.md no SSD), como dado de estudo. Vazio sem síntese. */
export function blocoDoAcervo(sinteses) {
  const nichos = Object.keys(sinteses ?? {}).filter((n) => typeof sinteses[n] === "string" && sinteses[n].trim());
  if (nichos.length === 0) return [];
  return [
    "",
    "O QUE O ACERVO ENSINA POR NICHO (7.755 sites copiados e lidos; estudo, não regra). Use para decidir ordem, tom e estilo e cite no `motivo` quando pesar. Valores do runtime do Framer (curvas e molas padrão) não são escolha de design. Nunca copie texto, imagem ou marca de um site do acervo.",
    ...nichos.map((n) => `<!-- acervo: ${n} -->\n${sinteses[n].trim()}`),
  ];
}

export function montarPedido(L, sinteses = {}) {
  return [
    "Pedido do coordenador (sem lead, sem dado de cliente): escreva a direção por nicho do site proposto e da demonstração do pacote do Hub.",
    "Não há fila nem ferramenta neste pedido. Responda só com o bloco JSON abaixo, sem texto antes ou depois.",
    "",
    "Para cada nicho, escolha DENTRO destes limites (qualquer valor fora da lista é descartado e o nicho cai na régua do código):",
    "```json",
    JSON.stringify({ nichos: L.nichos, secoes: L.secoes, titulosDeServicos: L.titulosDeServicos, titulosDoSobre: L.titulosDoSobre, tons: L.tons, modelosDePlataforma: L.modelosDePlataforma, estilo: L.estilo }, null, 2),
    "```",
    "As tabelas de nicho do designer.md são a régua do CÓDIGO (o fallback), não a resposta esperada. Decida pelo seu conhecimento (00, 03, 05, 06, 08) e desvie da régua quando houver razão de design que caiba no motivo; concordar com ela também vale, se for a melhor escolha.",
    "- `ordem`: as 4 seções depois do hero, todas, sem repetir. Lembre que o site do lead só mostra o que foi observado: seção sem dado some, então a ordem decide o que o visitante lê primeiro quando tudo existe.",
    "- `servicos` e `sobre`: o título que o público daquele nicho espera ler.",
    "- `tom`: a família de cor da página (petroleo sóbrio, pinho cuidado, ametista autoral, laranja quente). 1 acento por tela vale em qualquer uma.",
    "- `plataforma`: o que a demonstração de plataforma mostra para o nicho (agendamento de serviço ou checkout de produto).",
    "- `estilo`: o visual da peça, escolhido por nicho (Toolcraft e 08-okya: ritmo claro/escuro, 1 acento, respiro, 1 movimento). Todas as opções já estão no DS; o padrão do código é " + JSON.stringify(L.estiloPadrao) + ".",
    "  - `ritmo`: claro (miolo todo claro) ou alternado (faixas escuras alternadas entre as seções).",
    "  - `acento`: a cor dos botões e marcas pequenas. Uma por peça: neutro, ou a mesma família do tom; com tom petroleo, qualquer uma.",
    "  - `heroi`: painel (bloco escuro na cor do tom), dividido (nome à esquerda, ficha dos serviços observados à direita) ou tipografico (sem painel, nome na cor do tom sobre o claro, faixa de abertura mais curta). Não há foto: o lead não tem imagem observada.",
    "  - `densidade`: compacta, padrao ou arejada (o respiro entre as seções).",
    "  - `entrada`: heroi (só o herói sobe ao abrir) ou secoes (cada seção sobe ao entrar na tela). Sempre desligado com movimento reduzido.",
    "  - `prova`: lista, destaque (o 1º depoimento grande), numeros (contagens do que foi observado, numa linha) ou antes_depois (a falha do site medida × a proposta). Prova sem o fato observado cai em lista: escolha a que o nicho costuma ter.",
    "  Escolha o que serve ao público do nicho; o padrão é só o fallback, não a resposta esperada.",
    `- \`motivo\`: uma frase, até ${L.motivoMax} caracteres, com a razão de design (não vai para a página).`,
    "",
    "Formato:",
    "```json",
    '{ "nichos": { "<nicho>": { "ordem": ["..."], "servicos": "...", "sobre": "...", "tom": "...", "plataforma": "...", "estilo": { "ritmo": "...", "acento": "...", "heroi": "...", "densidade": "...", "entrada": "...", "prova": "..." }, "motivo": "..." } } }',
    "```",
    ...blocoDoAcervo(sinteses),
  ].join("\n");
}

function rodarClaude({ sistema, pedido, modelo }) {
  const dir = mkdtempSync(join(tmpdir(), "prancheta-"));
  const arqSistema = join(dir, "sistema.md"), arqMcp = join(dir, "mcp.json");
  writeFileSync(arqSistema, sistema, { mode: 0o600 });
  writeFileSync(arqMcp, JSON.stringify({ mcpServers: {} }), { mode: 0o600 });
  const args = ["-p", "--model", modelo, "--system-prompt-file", arqSistema, "--strict-mcp-config", "--mcp-config", arqMcp, "--tools", "",
    "--permission-mode", "dontAsk", "--no-session-persistence", "--disable-slash-commands", "--setting-sources", "", "--max-turns", "2", "--output-format", "json"];
  return new Promise((resolve) => {
    const filho = spawn(process.env.HUB_CLAUDE_BIN || "claude", args, { cwd: dir, env: ambienteDoClaude(process.env), stdio: ["pipe", "pipe", "pipe"] });
    let saida = "", erro = "", estourou = false;
    const relogio = setTimeout(() => { estourou = true; filho.kill("SIGKILL"); }, TETO_MS);
    filho.stdout.on("data", (d) => { saida += d; });
    filho.stderr.on("data", (d) => { erro = (erro + d).slice(-4000); });
    const fim = (codigo) => { clearTimeout(relogio); rmSync(dir, { recursive: true, force: true }); resolve({ codigo, saida, erro, estourou }); };
    filho.on("error", (e) => { erro = e.message; fim(-1); });
    filho.on("close", fim);
    filho.stdin.end(pedido);
  });
}

async function principal() {
  const forcar = process.argv.includes("--forcar");
  const iSaida = process.argv.indexOf("--saida");
  const destino = iSaida > 0 ? process.argv[iSaida + 1] : join(PACOTES, "direcao-prancheta.json");
  const L = JSON.parse(readFileSync(join(PACOTES, "direcao-limites.json"), "utf8"));
  const atual = existsSync(destino) ? JSON.parse(readFileSync(destino, "utf8")) : null;
  if (!forcar && atual?.gerado_em && Date.now() - Date.parse(atual.gerado_em) < INTERVALO_MIN_MS) {
    console.error(`[prancheta] direção gerada em ${atual.gerado_em}; teto de 1 rodada por 24 h. Use --forcar se for de propósito.`);
    process.exit(3);
  }
  const permissoes = carregarPermissoes();
  const modelo = permissoes.papeis[PAPEL].modelo;
  const sistema = montarSistema({ papel: PAPEL, permissoes });
  const inicio = Date.now();
  const sinteses = Object.fromEntries(L.nichos.map((n) => [n, lerSintese(n)]).filter(([, t]) => t));
  console.error(`[prancheta] acervo: síntese de ${Object.keys(sinteses).length}/${L.nichos.length} nichos (${Object.keys(sinteses).join(", ") || "SSD ausente"}).`);
  const r = await rodarClaude({ sistema, pedido: montarPedido(L, sinteses), modelo });
  const dur = Math.round((Date.now() - inicio) / 1000);
  let envelope = null;
  try { envelope = JSON.parse(r.saida); } catch {}
  const u = envelope?.usage ?? {};
  const tin = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
  const usd = typeof envelope?.total_cost_usd === "number" ? envelope.total_cost_usd.toFixed(4) : "?";
  const ok = r.codigo === 0 && typeof envelope?.result === "string" && !envelope.is_error;
  try {
    if (existsSync(dirname(LOG_PROVEDORES))) appendFileSync(LOG_PROVEDORES, `${new Date().toISOString().replace(/\.\d+Z$/, "Z")} prancheta-direcao ${ok ? "ok" : "falhou"} dur=${dur}s modelo=${modelo} tin=${tin || "?"} tout=${u.output_tokens ?? "?"} usd=${usd} (assinatura)\n`);
  } catch {}
  if (!ok) {
    console.error(`[prancheta] o Claude falhou${r.estourou ? " (tempo esgotado)" : ""} (código ${r.codigo}): ${(envelope?.result ?? r.erro).toString().trim().split("\n").pop()?.slice(0, 300)}`);
    console.error("[prancheta] nada escrito: o gerador segue na direção atual ou na régua do código.");
    process.exit(1);
  }
  let proposta;
  try { proposta = extrairJson(envelope.result); } catch (e) {
    console.error(`[prancheta] resposta sem JSON válido: ${e.message}. Nada escrito.`);
    process.exit(1);
  }
  const nichos = {}, descartados = [];
  for (const n of L.nichos) {
    const e = ehObj(proposta?.nichos) && Object.hasOwn(proposta.nichos, n) ? proposta.nichos[n] : undefined;
    const motivo = e === undefined ? "ausente" : validarEntrada(e, L);
    if (motivo) { descartados.push(`${n}: ${motivo}`); continue; }
    nichos[n] = { ordem: e.ordem, servicos: e.servicos, sobre: e.sobre, tom: e.tom, plataforma: e.plataforma, ...(e.estilo ? { estilo: e.estilo } : {}), ...(e.motivo ? { motivo: e.motivo } : {}) };
  }
  if (Object.keys(nichos).length === 0) {
    console.error(`[prancheta] nenhum nicho dentro dos limites (${descartados.join("; ")}). Nada escrito.`);
    process.exit(1);
  }
  const arquivo = {
    $doc: "GERADO por agentes/prancheta-direcao.mjs (Prancheta, papel producao-sites). Validado por lib/pacotes/direcao.ts; nicho ausente usa a régua do código.",
    versao: 1, autor: "prancheta", modelo, gerado_em: new Date().toISOString(),
    custo: { tin: tin || null, tout: u.output_tokens ?? null, usd: usd === "?" ? null : Number(usd), cobranca: "assinatura" },
    nichos,
  };
  writeFileSync(destino, JSON.stringify(arquivo, null, 2) + "\n");
  console.log(`[prancheta] ${Object.keys(nichos).length}/${L.nichos.length} nichos escritos em ${destino} (${dur}s, ${tin} tokens de entrada, US$ ${usd} nominal na assinatura).`);
  if (descartados.length) console.log(`[prancheta] descartados (ficam na régua do código): ${descartados.join("; ")}`);
}

if (import.meta.url === `file://${process.argv[1]}`) principal();
