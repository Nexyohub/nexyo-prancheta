#!/usr/bin/env node
// Consulta o índice: node buscar.mjs [--nicho X] [--categoria X] [--estilo X] [--movimento X] [--conceito X] [--limite 10]
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { filtrarIndice, NICHOS } from "./lib.mjs";

const VALIDAS = ["nicho", "categoria", "estilo", "movimento", "conceito", "limite"];

const ARQ = join(dirname(fileURLToPath(import.meta.url)), "dados", "indice.jsonl");

export function lerArgs(args) {
  const o = {};
  for (let i = 0; i < args.length; i += 2) {
    const k = args[i];
    if (!k.startsWith("--") || args[i + 1] === undefined) throw new Error(`argumento inválido: ${k}`);
    const nome = k.slice(2);
    if (!VALIDAS.includes(nome)) throw new Error(`flag desconhecida: ${k}. Válidas: ${VALIDAS.map((v) => "--" + v).join(", ")}`);
    o[nome] = args[i + 1];
  }
  return o;
}

function main(args) {
  let opcoes;
  try {
    opcoes = lerArgs(args);
    const nichos = [...Object.keys(NICHOS), "outros"];
    if (opcoes.nicho && !nichos.includes(opcoes.nicho.toLowerCase())) throw new Error(`nicho desconhecido: ${opcoes.nicho}. Válidos: ${nichos.join(", ")}`);
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
  const { limite = "10", ...criterios } = opcoes;
  if (!existsSync(ARQ)) {
    console.error("dados/indice.jsonl não existe: rode `node consolidar.mjs` antes.");
    process.exit(1);
  }
  let quebradas = 0;
  const indice = readFileSync(ARQ, "utf8").split("\n").filter(Boolean).flatMap((l) => {
    try {
      return [JSON.parse(l)];
    } catch {
      quebradas++;
      return [];
    }
  });
  const achados = filtrarIndice(indice, criterios);
  const n = Math.max(1, Number(limite) || 10);
  for (const r of achados.slice(0, n))
    console.log([r.dominio, r.url, r.categoria ?? "-", (r.estilos || []).join(",") || "-", (r.sinais?.movimentos || []).join(",") || "-", (r.visual?.conceitos || []).join(",") || "-"].join(" | "));
  console.error(`${Math.min(n, achados.length)} de ${achados.length} sites` + (quebradas ? ` (${quebradas} linhas quebradas puladas)` : ""));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
