#!/usr/bin/env node
// Varre o HTML público de cada site das galerias e anexa os sinais em dados/sinais.jsonl.
// Uso: node varrer.mjs [--limite N] [--conexoes 8]   (retoma: pula domínio já presente; não grava HTML)
import { readFileSync, writeFileSync, appendFileSync, renameSync, unlinkSync, existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { detectarSinais, dominioDe, podeBuscar } from "./lib.mjs";

export { podeBuscar };
import { UA } from "./coletar.mjs";

const TIMEOUT_MS = 20_000;
const MAX_CORPO = 3 * 1024 * 1024;
const MAX_ROBOTS = 512 * 1024;
const MAX_CONEXOES = 8;

/** Lê o corpo até `max` bytes; devolve { buf, truncado }. */
async function lerCorpo(resp, max, sinal) {
  if (!resp.body) return { buf: Buffer.from(await resp.arrayBuffer()), truncado: false };
  const leitor = resp.body.getReader();
  const pedacos = [];
  let total = 0;
  let truncado = false;
  while (true) {
    if (sinal.aborted) throw sinal.reason ?? new Error("abortado");
    const { done, value } = await leitor.read();
    if (done) break;
    if (total + value.length > max) {
      pedacos.push(value.slice(0, max - total));
      total = max;
      truncado = true;
      await leitor.cancel().catch(() => {});
      break;
    }
    pedacos.push(value);
    total += value.length;
  }
  return { buf: Buffer.concat(pedacos), truncado };
}

/** Decodifica pelo charset do content-type, senão do <meta charset> (primeiros 2 KB); padrão utf-8. */
export function decodificar(buf, contentType = "") {
  let cs = /charset\s*=\s*["']?([\w.:-]+)/i.exec(contentType || "")?.[1];
  if (!cs) {
    const cabeca = buf.subarray(0, 2048).toString("latin1");
    cs = /<meta[^>]+charset\s*=\s*["']?([\w.:-]+)/i.exec(cabeca)?.[1];
  }
  try {
    return new TextDecoder(cs || "utf-8").decode(buf);
  } catch {
    return new TextDecoder("utf-8").decode(buf);
  }
}

const semWww = (h) => h.toLowerCase().replace(/^www\./, "");

const vazio = (site, erro, status = null, extra = {}) => ({ ...detectarSinais("", site.url), dominio: site.dominio || dominioDe(site.url), status, erro, ...extra });
const ehTimeout = (e) => e?.name === "TimeoutError" || e?.name === "AbortError";

const MAX_SALTOS = 5;
const indisponivel = Symbol("robots-indisponivel");

/** Varre um site. Nunca lança: qualquer falha vira `erro` na linha. */
export async function varrerUm(site, { buscar = fetch } = {}) {
  const sinal = AbortSignal.timeout(TIMEOUT_MS);
  const pedir = (u, redirect) => buscar(u, { redirect, signal: sinal, headers: { "user-agent": UA, accept: "text/html,*/*" } });
  const cache = new Map();
  /** robots do origin: texto, "" se 4xx (sem restrição) ou `indisponivel` (rede/5xx: RFC 9309 = proibido). */
  const robotsDe = async (origin) => {
    if (cache.has(origin)) return cache.get(origin);
    let res;
    try {
      const rr = await pedir(`${origin}/robots.txt`, "follow");
      if (rr.ok) res = (await lerCorpo(rr, MAX_ROBOTS, sinal)).buf.toString("utf8");
      else {
        await rr.body?.cancel().catch(() => {});
        res = rr.status >= 500 ? indisponivel : "";
      }
    } catch (e) {
      if (ehTimeout(e) || sinal.aborted) throw e;
      res = indisponivel;
    }
    cache.set(origin, res);
    return res;
  };
  /** null se pode buscar; senão o código de erro. */
  const checar = async (u) => {
    const txt = await robotsDe(u.origin);
    if (txt === indisponivel) return "robots-indisponivel";
    return podeBuscar(txt, u.pathname + u.search) ? null : "robots";
  };
  try {
    const pedido = site.dominio || dominioDe(site.url);
    let u = new URL(site.url);
    let r;
    for (let salto = 0; ; salto++) {
      const bloqueio = await checar(u);
      if (bloqueio) return vazio(site, bloqueio);
      r = await pedir(u.href, "manual");
      const local = r.headers.get("location");
      if (r.status < 300 || r.status >= 400 || !local) break;
      await r.body?.cancel().catch(() => {});
      if (salto >= MAX_SALTOS) return vazio(site, "redirect-excesso", r.status);
      const prox = new URL(local, u);
      if (semWww(prox.hostname) !== semWww(pedido)) return vazio(site, "redirect-externo", r.status, { destino: prox.href });
      u = prox;
    }
    if (!r.ok) { await r.body?.cancel().catch(() => {}); return vazio(site, `http-${r.status}`, r.status); }
    const destino = r.url ? new URL(r.url).hostname : "";
    if (destino && semWww(destino) !== semWww(pedido)) {
      await r.body?.cancel().catch(() => {});
      return vazio(site, "redirect-externo", r.status, { destino: r.url });
    }
    const { buf, truncado } = await lerCorpo(r, MAX_CORPO, sinal);
    const texto = decodificar(buf, r.headers.get("content-type"));
    return { ...detectarSinais(texto, site.url), dominio: pedido, status: r.status, truncado };
  } catch (e) {
    return vazio(site, ehTimeout(e) || sinal.aborted ? "timeout" : "rede");
  }
}

function lerJsonl(arq) {
  if (!existsSync(arq)) return [];
  return readFileSync(arq, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

/**
 * Retomada: tira do arquivo as linhas repetidas por domínio e as que falharam por `timeout`/`rede`/`robots-indisponivel`
 * (serão tentadas de novo). Devolve o conjunto de domínios já resolvidos.
 */
export function prepararRetomada(arq) {
  const linhas = lerJsonl(arq);
  const vistos = new Set();
  const manter = [];
  for (const l of linhas) {
    if (!l.dominio || vistos.has(l.dominio)) continue;
    if (l.erro === "timeout" || l.erro === "rede" || l.erro === "robots-indisponivel") continue;
    vistos.add(l.dominio);
    manter.push(l);
  }
  if (existsSync(arq) && manter.length !== linhas.length) {
    const tmp = `${arq}.tmp-${process.pid}`;
    writeFileSync(tmp, manter.map((l) => JSON.stringify(l)).join("\n") + (manter.length ? "\n" : ""));
    renameSync(tmp, arq);
  }
  return vistos;
}

const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };

/** Cria o lockfile com o pid; falha se outro processo vivo já o tem. Devolve a função que o remove. */
export function travar(arq) {
  if (existsSync(arq)) {
    const pid = Number(readFileSync(arq, "utf8").trim());
    if (Number.isInteger(pid) && pid > 0 && vivo(pid)) throw new Error(`varredura já em andamento (pid ${pid}, ${arq})`);
  }
  writeFileSync(arq, String(process.pid));
  return () => { try { if (Number(readFileSync(arq, "utf8")) === process.pid) unlinkSync(arq); } catch { /* já removido */ } };
}

async function main(argv) {
  const num = (flag, padrao) => {
    const i = argv.indexOf(flag);
    if (i < 0) return padrao;
    const n = Number(argv[i + 1]);
    if (!Number.isInteger(n) || n < 1) { console.error(`${flag} pede um inteiro >= 1`); process.exit(2); }
    return n;
  };
  const limite = num("--limite", Infinity);
  const conexoes = Math.min(MAX_CONEXOES, num("--conexoes", MAX_CONEXOES));
  const dir = fileURLToPath(new URL("./dados/", import.meta.url));
  mkdirSync(dir, { recursive: true });
  const saida = `${dir}sinais.jsonl`;
  let liberar;
  try { liberar = travar(`${dir}.varrer.lock`); } catch (e) { console.error(e.message); process.exit(1); }
  process.on("exit", liberar);
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => process.exit(130));
  const feitos = prepararRetomada(saida);
  const fila = [];
  for (const fonte of ["framer", "dark"])
    for (const s of lerJsonl(`${dir}${fonte}.jsonl`)) {
      if (!s.dominio || !s.url || feitos.has(s.dominio)) continue;
      feitos.add(s.dominio);
      fila.push(s);
    }
  const alvo = fila.slice(0, limite);
  console.log(`${alvo.length} domínios a varrer (${conexoes} conexões)`);
  const gravados = new Set(feitos);
  gravados.clear();
  let i = 0, ok = 0, falhas = 0;
  await Promise.all(Array.from({ length: conexoes }, async () => {
    while (i < alvo.length) {
      const site = alvo[i++];
      const s = await varrerUm(site);
      if (gravados.has(s.dominio)) continue;
      gravados.add(s.dominio);
      appendFileSync(saida, JSON.stringify(s) + "\n");
      s.erro ? falhas++ : ok++;
      if ((ok + falhas) % 100 === 0) console.log(`${ok + falhas}/${alvo.length} (${falhas} com erro)`);
    }
  }));
  console.log(`fim: ${ok} ok, ${falhas} com erro -> dados/sinais.jsonl`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
