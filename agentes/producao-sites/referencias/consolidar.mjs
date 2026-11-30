#!/usr/bin/env node
// Junta sites + sinais + estudo visual em contagens e num índice consultável.
// Uso: node consolidar.mjs [--visual <pasta | arquivo | glob com *>]
// Saídas: contagens.json, INDICE.md, por-nicho.md, dados/indice.jsonl (e dados/visual.jsonl, se --visual).
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { consolidar, montarIndice, visualValido, nichoDe, NICHOS } from "./lib.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const DADOS = join(AQUI, "dados");

export const quebradas = { n: 0 };

export function lerJsonl(arquivo) {
  if (!existsSync(arquivo)) return [];
  const saida = [];
  for (const linha of readFileSync(arquivo, "utf8").split("\n")) {
    if (!linha.trim()) continue;
    try {
      saida.push(JSON.parse(linha));
    } catch {
      quebradas.n++; // linha quebrada (escrita em andamento)
    }
  }
  return saida;
}

/** Pasta, arquivo ou glob simples (`*` no nome) -> lista de arquivos .jsonl. */
export function resolverVisual(alvo) {
  if (!existsSync(alvo) && !alvo.includes("*")) return [];
  if (existsSync(alvo) && statSync(alvo).isDirectory())
    return readdirSync(alvo).filter((f) => f.endsWith(".jsonl")).sort().map((f) => join(alvo, f));
  if (existsSync(alvo)) return [alvo];
  const dir = dirname(alvo);
  if (!existsSync(dir)) return [];
  const re = new RegExp("^" + basename(alvo).replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");
  return readdirSync(dir).filter((f) => re.test(f)).sort().map((f) => join(dir, f));
}

const fmtPct = (n) => `${n.toFixed(1)}%`;
const tabela = (titulo, linhas, cab = ["item", "n", "%"]) =>
  `### ${titulo}\n\n| ${cab.join(" | ")} |\n|${cab.map(() => "---").join("|")}|\n${linhas.map((l) => `| ${l.join(" | ")} |`).join("\n")}\n`;
const deContagem = (mapa, total) => Object.entries(mapa).map(([k, n]) => [k, n, fmtPct(total ? (n / total) * 100 : 0)]);
const deNP = (mapa) => Object.entries(mapa).map(([k, v]) => [k, v.n, fmtPct(v.pct)]);

export function gerarIndiceMd(c) {
  return `# Índice das galerias (Framer e dark.design)

${c.total} sites (${c.dominiosUnicos} domínios únicos). Varridos sem erro: ${c.varridos}; com erro: ${c.comErro}. Amostra do estudo visual: ${c.amostraVisual}.

## Método

1. Metadados das duas galerias (Framer e dark.design) normalizados para um \`Site\`, deduplicados por fonte e id.
2. Sinais técnicos lidos do HTML público de cada domínio (plataforma, libs, movimentos, features), respeitando o robots.txt.
3. Estudo visual (conceitos, composição, tipografia, paleta) feito sobre uma amostra de capturas, ligado ao site por \`fonte-id\`.
4. Sinais e visual são ligados ao site por domínio e por chave; categoria fora do mapa de nichos vai para \`outros\`.
5. Percentuais de plataforma, lib, movimento e feature são sobre os varridos sem erro; os de conceito, sobre a amostra visual. Consulta: \`node buscar.mjs\`.

${[
    tabela("Por fonte", deContagem(c.porFonte, c.total)),
    tabela("Por categoria", deContagem(c.porCategoria, c.total)),
    tabela("Por nicho", deContagem(c.porNicho, c.total)),
    tabela("Por estilo", deContagem(c.porEstilo, c.total)),
    tabela("Por plataforma", deNP(c.porPlataforma)),
    tabela("Por biblioteca", deNP(c.porLib)),
    tabela("Por movimento", deNP(c.porMovimento)),
    tabela("Por feature", deNP(c.porFeature)),
    tabela("Por conceito (amostra visual)", deContagem(c.porConceito, c.amostraVisual)),
    tabela("Erros de varredura", deContagem(c.porErro, c.comErro)),
  ].join("\n")}`;
}

export function gerarPorNichoMd(indice, porNicho, n = 8) {
  const nichos = [...Object.keys(NICHOS), "outros"];
  const blocos = nichos.map((nicho) => {
    const todos = indice.filter((r) => r.nicho === nicho);
    const peso = (r) => (r.visual ? 2 : 0) + (r.sinais && !r.sinais.erro ? 1 : 0);
    const ex = [...todos].sort((a, b) => peso(b) - peso(a)).slice(0, n); // sort estável: mantém a ordem do arquivo
    const linhas = ex.map((r) => {
      const mov = r.sinais?.movimentos?.join(", ") || "-";
      return `| ${r.dominio} | ${(r.estilos || []).join(", ") || "-"} | ${mov} | ${r.visual?.conceitos?.join(", ") || "-"} |`;
    });
    return `## ${nicho} (${porNicho[nicho] ?? 0} sites)\n\n| domínio | estilo | movimentos | conceito |\n|---|---|---|---|\n${linhas.join("\n")}\n`;
  });
  return `# Sites-exemplo por nicho\n\nAté ${n} por nicho; quem tem estudo visual vem primeiro, depois quem tem sinais, depois a ordem do arquivo.\n\n${blocos.join("\n")}`;
}

/** Lê e valida o estudo visual. Sem arquivo ou sem linha válida lança (nada é sobrescrito). */
export function prepararVisual(alvo) {
  const arquivos = resolverVisual(alvo);
  if (!arquivos.length) throw new Error(`--visual: nenhum arquivo casa com ${alvo}; dados/visual.jsonl preservado`);
  const vistos = new Set();
  const validas = [];
  let descartadas = 0;
  for (const a of arquivos)
    for (const v of lerJsonl(a)) {
      if (!visualValido(v) || vistos.has(v.chave)) {
        descartadas++;
        continue;
      }
      vistos.add(v.chave);
      validas.push(v);
    }
  if (!validas.length) throw new Error(`--visual: nenhuma linha válida em ${arquivos.length} arquivo(s); dados/visual.jsonl preservado`);
  return { arquivos, validas, descartadas };
}

async function main(args) {
  const i = args.indexOf("--visual");
  if (i >= 0) {
    if (!args[i + 1]) throw new Error("--visual exige pasta, arquivo ou glob");
    const { arquivos, validas, descartadas } = prepararVisual(args[i + 1]);
    writeFileSync(join(DADOS, "visual.jsonl"), validas.map((v) => JSON.stringify(v)).join("\n") + (validas.length ? "\n" : ""));
    console.log(`visual: ${validas.length} linhas válidas de ${arquivos.length} arquivo(s), ${descartadas} descartadas -> dados/visual.jsonl`);
  }
  const sites = [...lerJsonl(join(DADOS, "framer.jsonl")), ...lerJsonl(join(DADOS, "dark.jsonl")), ...lerJsonl(join(DADOS, "designeer.jsonl"))];
  const sinais = lerJsonl(join(DADOS, "sinais.jsonl"));
  const visual = lerJsonl(join(DADOS, "visual.jsonl"));
  const c = consolidar(sites, sinais, visual);
  const indice = montarIndice(sites, sinais, visual);
  writeFileSync(join(AQUI, "contagens.json"), JSON.stringify(c, null, 2) + "\n");
  writeFileSync(join(AQUI, "INDICE.md"), gerarIndiceMd(c));
  writeFileSync(join(AQUI, "por-nicho.md"), gerarPorNichoMd(indice, c.porNicho));
  writeFileSync(join(DADOS, "indice.jsonl"), indice.map((r) => JSON.stringify(r)).join("\n") + "\n");
  console.log(`${c.total} sites, ${c.varridos} varridos (${c.comErro} com erro), ${c.amostraVisual} no visual -> contagens.json, INDICE.md, por-nicho.md, dados/indice.jsonl`);
  console.log(`${c.porNicho.outros ?? 0} sites em outros; ${quebradas.n} linhas quebradas descartadas`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
