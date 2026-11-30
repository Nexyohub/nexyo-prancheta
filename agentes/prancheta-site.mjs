// A Prancheta do pacote, rodada pelo daemon do Mac. O daemon reconhece o pedido `site_do_pacote` do papel
// producao-sites e chama `rodarPranchetaDoSite` em vez do `claude -p` com MCP: o pipeline é código TS do dash, empacotado
// aqui com o esbuild do próprio dash e importado. Etapa 2 (24/11): direção (1 IA), o ESCRITOR (1 IA: proposta, demo,
// site e texto do relatório a partir do `material`), as travas (código) e as 4 lentes (1 IA), até 3 tentativas com os
// motivos. A IA é `iaPelaAssinatura` (claude -p na assinatura, sem ferramentas), passada pelo recuo do paralelo.
// O resultado (o escrito e o visual) sai pela ferramenta `site_pacote_salvar` do hub-mcp; o Hub confere tudo de novo.
import { readFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { criarFerramentas } from "../ferramentas/hub-mcp/src/ferramentas.mjs";
import { filtrarPorPapel } from "../ferramentas/hub-mcp/src/papel.mjs";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const AQUI = dirname(fileURLToPath(import.meta.url));
export const DASH = join(AQUI, "..", "nexyo-financeiro");
const ENTRADA_TS = join(DASH, "lib", "pacotes", "prancheta.daemon.tsx");
const CSS = join(DASH, "app", "p", "[token]", "_pacote", "pacote.css");

/**
 * A rota da Prancheta não existe no Hub que respondeu: 404, ou corpo que não é JSON (o HTML do Next). É infraestrutura
 * (deploy sem a rota), não problema do site: o runner não grava nem responde.
 */
export const rotaDaPranchetaFora = (r) => r?.status === 404 || r?.corpo == null;

/** O pedido que este runner atende (o resto segue no `claude -p`). */
export const ehPedidoDaPrancheta = (item) => item?.papel === "producao-sites" && item?.contexto?.tipo === "site_do_pacote";

let moduloEmCache = null;
/** Empacota `prancheta.daemon.tsx` (paths `@/`, JSX, JSON) num .mjs no cache do dash e importa. Uma vez por processo. */
export async function carregarPrancheta() {
  if (moduloEmCache) return moduloEmCache;
  const exigir = createRequire(join(DASH, "package.json"));
  const esbuild = exigir("esbuild");
  const saida = join(DASH, "node_modules", ".cache", "prancheta", `prancheta-${process.pid}.mjs`);
  mkdirSync(dirname(saida), { recursive: true });
  await esbuild.build({
    entryPoints: [ENTRADA_TS], outfile: saida, bundle: true, platform: "node", format: "esm", target: "node20",
    jsx: "automatic", tsconfig: join(DASH, "tsconfig.json"), packages: "external", logLevel: "silent",
  });
  moduloEmCache = await import(pathToFileURL(saida).href);
  return moduloEmCache;
}

const corta = (t, n) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/**
 * O motivo que vai ao Hub: só os NOMES do que reprovou (travas, lentes, "demo <lente>") e quantos motivos cada um, nunca
 * o texto (o das travas cita o trecho reprovado; o das lentes é da IA). Por extenso, os motivos ficam no log do daemon.
 */
export function motivoFechadoDoDaemon(motivos = []) {
  const contagem = new Map();
  for (const m of motivos) {
    const nome = /^((?:demo )?(?:travas|fidelidade|layout|estrategia|seguranca|desempenho|escritor)):/.exec(String(m))?.[1];
    if (nome) contagem.set(nome, (contagem.get(nome) ?? 0) + 1);
  }
  return [...contagem].map(([nome, n]) => `${nome}: ${n} motivo${n === 1 ? "" : "s"}`).join("; ");
}

/**
 * As linhas do log com os motivos de CADA tentativa reprovada (não só os da última), cada uma cortada em 300
 * caracteres. Os motivos dizem onde e o trecho do material (que já sai sem telefone nem e-mail), nunca contato.
 * Resultado antigo sem `porTentativa`: os da última, como antes.
 */
/** O mesmo texto de `MOTIVO_MATERIAL_INSUFICIENTE` (riqueza.ts): o Hub pula o lead em vez de refazer. */
export const MOTIVO_SEM_MATERIAL = "material insuficiente para página completa";

/**
 * As notas do ciclo reprovado (20270125): os motivos por extenso de TODAS as tentativas, sem repetir, os mais recentes
 * primeiro, até 12, cada um com até 300 caracteres. A ferramenta tira os com contato ou preço; o Hub confere de novo.
 */
export function notasDoResultado(r) {
  const por = Array.isArray(r?.porTentativa) && r.porTentativa.length ? r.porTentativa : [r?.motivos ?? []];
  const vistas = [];
  for (const ms of [...por].reverse()) for (const m of ms ?? []) {
    const t = corta(m, 300);
    if (t && !vistas.includes(t)) vistas.push(t);
  }
  return vistas.slice(0, 12);
}

export function linhasDasTentativas(r) {
  const por = Array.isArray(r?.porTentativa) && r.porTentativa.length ? r.porTentativa : r?.aprovado ? [] : [r?.motivos ?? []];
  return por.flatMap((ms, i) => (ms ?? []).map((m) => `tentativa ${i + 1}: ${corta(m, 300)}`));
}

/**
 * Um pedido da Prancheta: lê o site do pacote, roda o pipeline, grava pelo `site_pacote_salvar` e responde o pedido.
 * Rota da Prancheta fora do deploy (404 ou HTML na leitura): não grava nem responde, e não marca progresso. O pedido
 * fica em andamento até a fila expirá-lo como órfão (12 min); a expiração roda também no caminho do daemon (o próprio
 * poll de `pendentes` e o batimento, `hub_agente_expirar_orfaos_do_daemon`), sem depender de alguém abrir a interface.
 * Como não começou (progresso nulo), o banco o devolve a `pendente` (`hub_pacote_prancheta_nao_expira`).
 * Nada vai a humano (dono, 25/11; 20270125): reprovado nas 3 tentativas do ciclo leva os motivos por extenso (as notas)
 * e o Hub refaz no ciclo seguinte com elas; erro de infraestrutura (bundle, leitura com 5xx, exceção) grava reprovado
 * com o motivo técnico e refaz igual (nunca fica aprovado sem a IA); sem material, o lead é pulado sozinho.
 * Devolve o resumo (para o teste e o log).
 */
/** IP de rede interna, loopback, link-local, CGNAT, multicast ou reservado (v4, v6 e v4 mapeado em v6). */
export function ipInterno(ip) {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  if (v === 6) {
    const x = ip.toLowerCase();
    const mapeado = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapeado) return ipInterno(mapeado[1]);
    return x === "::" || x === "::1" || /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || /^ff/.test(x) || /^::ffff:/.test(x) || /^64:ff9b:/.test(x);
  }
  return true;
}

const resolverPadrao = async (host) => (await lookup(host, { all: true, verbatim: true })).map((r) => r.address);

/** O alvo pode ser lido? Só https, e todo IP do host é público (o host que resolve para um IP interno é recusado). */
async function alvoPublico(alvo, resolver) {
  if (alvo.protocol !== "https:" || alvo.username || alvo.password) return false;
  const host = alvo.hostname.replace(/^\[|\]$/g, "");
  if (!host || /^localhost$|\.localhost$|\.local$|\.internal$/i.test(host)) return false;
  const ips = isIP(host) ? [host] : await resolver(host).catch(() => []);
  return ips.length > 0 && ips.every((ip) => !ipInterno(ip));
}

/** O corpo em fluxo, até `teto` caracteres; o resto não é baixado. */
async function lerAteTeto(res, teto) {
  if (!res.body) return "";
  const leitor = res.body.getReader();
  const dec = new TextDecoder();
  let texto = "";
  try {
    while (texto.length < teto) {
      const { done, value } = await leitor.read();
      if (done) break;
      texto += dec.decode(value, { stream: true });
    }
  } finally {
    await leitor.cancel().catch(() => {});
  }
  return texto.slice(0, teto);
}

/**
 * O HTML do site atual do lead, para a IA da direção ler as cores e fontes (TUDO IA, 25/11). Só https, 8 s e 2 MB de
 * teto, só resposta HTML; qualquer falha devolve `null` (a direção segue sem a estética, nunca derruba o pacote).
 * SSRF: o host (e cada salto de redirecionamento, seguido à mão, até 3) precisa resolver só para IP público; o corpo
 * é lido em fluxo e cortado no teto.
 */
export async function lerHtmlDoSite(url, fetchFn = fetch, { tetoMs = 8000, tetoBytes = 2_000_000, resolver = resolverPadrao, saltos = 3 } = {}) {
  if (typeof url !== "string" || !/^https:\/\//i.test(url)) return null;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), tetoMs);
  try {
    let alvo = new URL(url);
    for (let salto = 0; ; salto++) {
      if (!(await alvoPublico(alvo, resolver))) return null;
      const r = await fetchFn(alvo.href, { signal: ctl.signal, redirect: "manual", headers: { "user-agent": "Mozilla/5.0 (Nexyo proposta)" } });
      const destino = r.headers.get("location");
      if (r.status >= 300 && r.status < 400 && destino) {
        await r.body?.cancel().catch(() => {});
        if (salto >= saltos) return null;
        alvo = new URL(destino, alvo);
        continue;
      }
      if (!r.ok || !/html/i.test(r.headers.get("content-type") ?? "")) {
        await r.body?.cancel().catch(() => {});
        return null;
      }
      return await lerAteTeto(r, tetoBytes);
    }
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

export async function rodarPranchetaDoSite({ item, hub, log = () => {}, env = process.env, permissoes, carregar = carregarPrancheta, ia, envolverIa, fetchFn = fetch, css, lerSite = (url) => lerHtmlDoSite(url) }) {
  const ferramentas = filtrarPorPapel(
    criarFerramentas({ banco: null, ctx: { pedidoId: item.id, orgId: item.org_id, papel: "producao-sites", hubUrl: env.HUB_URL, agenteToken: env.HUB_AGENTE_TOKEN }, fetch: fetchFn, provas: [] }),
    "producao-sites", permissoes,
  );
  const salvar = ferramentas.find((f) => f.nome === "site_pacote_salvar");
  if (!salvar) throw new Error("site_pacote_salvar fora das permissões da Prancheta");

  let resumo;
  try {
    const lido = await hub.prancheta(item.id, { acao: "ler" });
    if (rotaDaPranchetaFora(lido)) {
      log(`prancheta ${item.id}: a rota da Prancheta não está no Hub (HTTP ${lido.status}); o pedido volta à fila quando expirar (pelo poll do daemon)`);
      return { estado: "infra_fora" };
    }
    // Só o "não aguarda" explícito da rota encerra o pedido sem gravar. Qualquer outra resposta (500, 502, proxy, 409
    // sem o código) é erro: cai no catch, que grava reprovado e o Hub refaz no próximo ciclo (nunca fica preso).
    if (lido.status === 409 && lido.corpo?.codigo === "nao_aguarda") {
      log(`prancheta ${item.id}: pacote não aguarda`);
      await hub.responder(item.id, "A Prancheta não rodou: o pacote já não aguardava a revisão do site.");
      return { estado: "nao_aguarda" };
    }
    if (lido.status !== 200 || !lido.corpo?.entrada) throw new Error(`leitura do site falhou (HTTP ${lido.status})`);
    const m = await carregar();
    await hub.progresso(item.id, "Prancheta: direção visual, escrita das quatro peças, travas e revisão").catch(() => {});
    const iaBase = ia ?? m.iaPelaAssinatura;
    const r = await m.pranchetaDoSite(lido.corpo.entrada, { ia: envolverIa ? envolverIa(iaBase) : iaBase, css: css ?? readFileSync(CSS, "utf8"), lerSite });
    for (const linha of linhasDasTentativas(r)) log(`prancheta ${item.id}: ${linha}`);
    const motivo = r.aprovado ? "aprovado nas 4 lentes" : motivoFechadoDoDaemon(r.motivos) || corta(r.motivo, 300);
    const motivos = r.aprovado ? [] : notasDoResultado(r);
    const gravado = await salvar.executar({ aprovado: r.aprovado, escrito: r.aprovado ? r.escrito : null, visual: r.aprovado ? r.visual ?? null : null, motivo, motivos });
    if (!gravado.ok) throw new Error(`site_pacote_salvar: ${gravado.erro ?? "falhou"}`);
    const pulado = !r.aprovado && motivo.startsWith(MOTIVO_SEM_MATERIAL);
    resumo = { estado: r.aprovado ? "aprovado" : pulado ? "pulado" : "reprovado", chamadasIa: r.chamadasIa, tentativas: r.tentativas, origem: r.direcao?.origem ?? null, referencias: r.referencias.length, concorrentes: r.concorrentes, motivo };
  } catch (e) {
    const motivo = `a Prancheta não rodou no daemon: ${corta(e?.message, 160)}`;
    log(`prancheta ${item.id}: ${motivo}`);
    const g = await salvar.executar({ aprovado: false, escrito: null, motivo, motivos: [motivo] }).catch(() => ({ ok: false }));
    resumo = { estado: g.ok ? "erro_refaz" : "erro", chamadasIa: null, motivo };
  }
  const texto = resumo.estado === "aprovado"
    ? `Proposta, relatório, site e demonstração escritos pela IA; pacote aprovado pela Prancheta nas travas e nas 4 lentes (tentativa ${resumo.tentativas}; direção própria do lead; ${resumo.referencias} referências, ${resumo.concorrentes} concorrentes; ${resumo.chamadasIa} chamadas de IA). O pacote está pronto.`
    : resumo.estado === "pulado"
      ? "Lead pulado: não há material público para uma página completa (só conta no relatório; nada é inventado)."
      : `Reprovado neste ciclo; o Hub refaz no próximo ciclo com os motivos: ${resumo.motivo}`;
  await hub.responder(item.id, texto);
  log(`prancheta ${item.id}: ${resumo.estado}${resumo.chamadasIa != null ? ` (${resumo.chamadasIa} IA)` : ""}`);
  return resumo;
}
