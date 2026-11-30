#!/usr/bin/env node
// Junta manifesto, ficha, leitura e print de cada site do acervo num JSON só, para a página da Prancheta.
// Uso: node juntar-acervo.mjs <destino> <saida.json>
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ_ACERVO = "/Volumes/PortableSSD/prancheta-acervo";
const LIMITE_BYTES = 15 * 1024 * 1024;

const cortar = (xs, n) => (Array.isArray(xs) ? xs.slice(0, n) : []);

export function resumoDoSite({ manifesto, ficha, leitura, temPrint }) {
  const base = {
    dominio: manifesto.dominio,
    estado: manifesto.estado,
    erro: manifesto.erro ?? null,
    bytes: manifesto.bytes ?? 0,
    arquivos: manifesto.arquivos?.length ?? 0,
    pasta: `${RAIZ_ACERVO}/sites/${manifesto.dominio}`,
  };
  const semFicha = manifesto.estado === "erro" || !ficha;
  const mov = ficha?.movimento ?? {};
  return {
    ...base,
    ficha: semFicha ? null : {
      estrutura: cortar(ficha.estrutura, 20),
      cores: cortar(ficha.cores, 10),
      fontes: cortar(ficha.fontes, 6),
      movimento: Object.fromEntries(Object.entries(mov).map(([k, v]) => [k, Array.isArray(v) ? v.slice(0, 3) : v])),
    },
    quebras: semFicha ? [] : cortar(ficha.quebras, 6),
    libs: semFicha ? [] : ficha.libs ?? [],
    leitura: leitura ?? null,
    temPrint: Boolean(temPrint),
  };
}

const lerJson = (arq) => { try { return JSON.parse(readFileSync(arq, "utf8")); } catch { return null; } };

function dominiosComPrint(destino) {
  const set = new Set();
  const arq = join(destino, "prints.log.jsonl");
  if (!existsSync(arq)) return set;
  for (const linha of readFileSync(arq, "utf8").split("\n")) {
    if (!linha.trim()) continue;
    try { const o = JSON.parse(linha); if (o.dominio && !o.erro && o.ok !== false) set.add(o.dominio); } catch {}
  }
  return set;
}

export function juntar(destino) {
  const raiz = join(destino, "sites");
  const comPrint = dominiosComPrint(destino);
  const saida = [];
  for (const d of readdirSync(raiz).sort()) {
    const pasta = join(raiz, d);
    const manifesto = lerJson(join(pasta, "manifesto.json"));
    if (!manifesto) continue;
    saida.push(resumoDoSite({
      manifesto,
      ficha: lerJson(join(pasta, "ficha.json")),
      leitura: lerJson(join(pasta, "leitura.json")),
      temPrint: comPrint.has(d) || existsSync(join(pasta, "print-1440.jpg")),
    }));
  }
  return saida;
}

export function caberNoLimite(resumos, limite = LIMITE_BYTES) {
  let json = JSON.stringify(resumos);
  if (Buffer.byteLength(json) <= limite) return json;
  for (const r of resumos) if (r.ficha) r.ficha.estrutura = r.ficha.estrutura.slice(0, 8);
  json = JSON.stringify(resumos);
  if (Buffer.byteLength(json) <= limite) return json;
  for (const r of resumos) if (r.leitura) { const { secoes, ...resto } = r.leitura; r.leitura = resto; }
  return JSON.stringify(resumos);
}

function principal() {
  const [destino, saida] = process.argv.slice(2);
  if (!destino || !saida) { console.error("uso: node juntar-acervo.mjs <destino> <saida.json>"); process.exit(1); }
  const json = caberNoLimite(juntar(destino));
  writeFileSync(saida, json);
  console.log(Buffer.byteLength(json));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) principal();
