#!/usr/bin/env node
// Separa os sites copiados e com ficha, ainda sem leitura, em lotes de domínios para os agentes de leitura.
// Uso: node lotes.mjs [<destino>] [--tamanho 40]
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export function montarLotes(dominios, tamanho) {
  const lotes = [];
  for (let i = 0; i < dominios.length; i += tamanho) lotes.push(dominios.slice(i, i + tamanho));
  return lotes;
}

function principal() {
  const args = process.argv.slice(2);
  const i = args.indexOf("--tamanho");
  const tamanho = i >= 0 ? Number(args[i + 1]) : 40;
  if (!Number.isInteger(tamanho) || tamanho < 1) { console.error("--tamanho precisa ser um inteiro positivo"); process.exit(1); }
  const destino = args.find((a, j) => !a.startsWith("--") && args[j - 1] !== "--tamanho") ?? "/Volumes/PortableSSD/prancheta-acervo";
  const raiz = join(destino, "sites");
  const pendentes = readdirSync(raiz).sort().filter((d) => {
    const p = join(raiz, d);
    if (!existsSync(join(p, "manifesto.json")) || !existsSync(join(p, "ficha.md")) || existsSync(join(p, "leitura.json"))) return false;
    return JSON.parse(readFileSync(join(p, "manifesto.json"), "utf8")).estado === "ok";
  });
  const pasta = join(destino, "lotes");
  mkdirSync(pasta, { recursive: true });
  for (const f of readdirSync(pasta)) if (/^\d{3}\.txt$/.test(f)) unlinkSync(join(pasta, f));
  const lotes = montarLotes(pendentes, tamanho);
  lotes.forEach((l, n) => writeFileSync(join(pasta, `${String(n + 1).padStart(3, "0")}.txt`), l.join("\n") + "\n"));
  console.log(JSON.stringify({ sites: pendentes.length, lotes: lotes.length, tamanho }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) principal();
