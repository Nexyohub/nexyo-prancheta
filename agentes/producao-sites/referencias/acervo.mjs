#!/usr/bin/env node
// Consulta o acervo copiado no SSD (7.755 leituras por IA e as fichas medidas do código), por nicho e conceito.
// É o passo 2 da Prancheta fora do daemon. O buscar.mjs lê o índice antigo das galerias; este lê a cópia.
//
// Cada site devolve o print da página inteira quando existir (linha `print: inteiro`); sem ele, a primeira dobra (`print: dobra`).
//
// Uso:
//   node agentes/producao-sites/referencias/acervo.mjs --nicho advocacia [--conceito editorial] [--limite 5]
//   node agentes/producao-sites/referencias/acervo.mjs --sintese advocacia     # o que o nicho ensina (sintese/<nicho>.md)
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const RAIZ_ACERVO = "/Volumes/PortableSSD/prancheta-acervo";

/** Uma leitura por linha; linha quebrada é pulada e contada (não derruba a busca). */
export function lerLeituras(texto) {
  let quebradas = 0;
  const leituras = texto.split("\n").filter(Boolean).flatMap((l) => {
    try {
      const x = JSON.parse(l);
      if (typeof x === "object" && x !== null && !Array.isArray(x)) return [x];
    } catch { /* conta abaixo */ }
    quebradas++;
    return [];
  });
  return { leituras, quebradas };
}

/** Filtra por nicho e conceito (os dois opcionais, exatos). Ordem: quem tem mais conceitos pedidos e mais o que aprender. */
export function buscarNoAcervo(leituras, { nicho, conceito, limite = 10 } = {}) {
  const tem = (xs, v) => Array.isArray(xs) && xs.includes(v);
  return leituras
    .filter((l) => (!nicho || tem(l.nichos, nicho)) && (!conceito || tem(l.conceitos, conceito)))
    .sort((a, b) => (b.aprender?.length ?? 0) - (a.aprender?.length ?? 0) || String(a.dominio).localeCompare(String(b.dominio)))
    .slice(0, Math.max(1, Number(limite) || 10));
}

/**
 * Os prints do site no acervo. Prefere o da página inteira (print-1440-inteiro.jpg / print-390-inteiro.jpg);
 * sem ele, a primeira dobra (print-1440.jpg / print-390.jpg). `tipo` diz qual veio por largura:
 * "inteiro", "dobra" ou null (nenhum). `print` resume: "inteiro" só se as duas larguras vieram inteiras.
 */
export function printsDoSite(dominio, raiz = RAIZ_ACERVO) {
  const d = String(dominio ?? "");
  if (!d || d.includes("/") || d.includes("\\") || d.startsWith(".")) return null;
  const pasta = join(raiz, "sites", d);
  const um = (largura) => {
    const inteiro = join(pasta, `print-${largura}-inteiro.jpg`);
    if (existsSync(inteiro)) return { caminho: inteiro, tipo: "inteiro" };
    const dobra = join(pasta, `print-${largura}.jpg`);
    if (existsSync(dobra)) return { caminho: dobra, tipo: "dobra" };
    return { caminho: null, tipo: null };
  };
  const p1440 = um(1440), p390 = um(390);
  const tipos = [p1440.tipo, p390.tipo];
  const print = tipos.every((t) => t === "inteiro") ? "inteiro" : tipos.some(Boolean) ? (tipos.includes("inteiro") ? "misto" : "dobra") : null;
  return { print, print1440: p1440.caminho, tipo1440: p1440.tipo, print390: p390.caminho, tipo390: p390.tipo };
}

/** O texto de sintese/<nicho>.md, ou null se o nicho não tem síntese ou o SSD não está montado. */
export function lerSintese(nicho, raiz = RAIZ_ACERVO) {
  if (!/^[a-z]+$/.test(String(nicho))) return null;
  const arq = join(raiz, "sintese", `${nicho}.md`);
  return existsSync(arq) ? readFileSync(arq, "utf8") : null;
}

function arg(nome) {
  const i = process.argv.indexOf(`--${nome}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

function principal() {
  const sintese = arg("sintese");
  if (sintese) {
    const t = lerSintese(sintese);
    if (!t) { console.error(`sem síntese para "${sintese}" (ou o SSD não está montado em ${RAIZ_ACERVO})`); process.exit(1); }
    process.stdout.write(t);
    return;
  }
  const arq = join(RAIZ_ACERVO, "leituras.jsonl");
  if (!existsSync(arq)) { console.error(`${arq} não existe: o SSD está montado?`); process.exit(1); }
  const { leituras, quebradas } = lerLeituras(readFileSync(arq, "utf8"));
  const achados = buscarNoAcervo(leituras, { nicho: arg("nicho"), conceito: arg("conceito"), limite: arg("limite") ?? 10 });
  for (const l of achados) {
    console.log(`${l.dominio} | ${(l.conceitos ?? []).join(",")} | ${l.resumo ?? ""}`);
    console.log(`  ${join(RAIZ_ACERVO, "sites", l.dominio)}/leitura.md e ficha.md`);
    const p = printsDoSite(l.dominio);
    if (p?.print) console.log(`  print: ${p.print} | 1440 (${p.tipo1440 ?? "sem"}): ${p.print1440 ?? "-"} | 390 (${p.tipo390 ?? "sem"}): ${p.print390 ?? "-"}`);
    else console.log(`  print: nenhum`);
  }
  console.error(`${achados.length} sites` + (quebradas ? ` (${quebradas} linhas quebradas puladas)` : ""));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) principal();
