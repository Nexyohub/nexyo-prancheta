// Gera lib/pacotes/referencias.gen.json a partir do acervo da Prancheta (agentes/producao-sites/referencias/dados/*.jsonl).
// A Vercel sobe só nexyo-financeiro/: sem esta cópia o gerador de sites não teria as referências em produção.
// Uso: node scripts/empacotar-referencias.mjs   (rode depois de mexer em dados/*.jsonl; o teste acusa a divergência).
//
// Escolha de tamanho (teto de 2 MB, medido no teste): cada item leva só url, dominio, categorias, nicho, estilos,
// movimentos e, quando há estudo visual, conceitos. Ficam de fora título, descrição, miniatura, tint, tags, fontes e
// o texto livre do visual (composição, paleta, nota), que são caros e não entram na pontuação. Campos vazios são omitidos.
// Se mesmo assim estourar o ORCAMENTO, descartam-se primeiro os itens sem sinais e sem visual (só têm categoria e
// estilo), depois os sem visual, e nunca os que têm visual: o estudo visual é o dado mais raro e mais útil para
// "estética parecida". A ordem de saída é fixa (visual primeiro, depois url), para o arquivo ser reprodutível.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { montarIndice } from "../../agentes/producao-sites/referencias/lib.mjs";

const DASH = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const DESTINO = join(DASH, "lib/pacotes/referencias.gen.json");
export const ORCAMENTO_BYTES = 1_900_000;

const jsonl = (arquivo) =>
  existsSync(arquivo)
    ? readFileSync(arquivo, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l))
    : [];

const enxuto = (r) => {
  const item = { url: r.url, dominio: r.dominio, categorias: r.categorias ?? [], nicho: r.nicho, estilos: r.estilos ?? [] };
  const movimentos = r.sinais?.movimentos ?? [];
  if (movimentos.length) item.movimentos = movimentos;
  if (r.visual?.conceitos?.length) item.conceitos = r.visual.conceitos;
  return item;
};

export function montarReferencias(raiz = resolve(DASH, "..")) {
  const dados = join(raiz, "agentes/producao-sites/referencias/dados");
  const sites = jsonl(join(dados, "indice.jsonl"));
  const completo = montarIndice(sites, jsonl(join(dados, "sinais.jsonl")), jsonl(join(dados, "visual.jsonl")))
    .filter((r) => r.url && r.dominio)
    .map((r) => ({ item: enxuto(r), peso: r.visual ? 2 : r.sinais?.movimentos?.length ? 1 : 0 }));
  completo.sort((a, b) => b.peso - a.peso || (a.item.url < b.item.url ? -1 : a.item.url > b.item.url ? 1 : 0));
  let itens = completo;
  for (const minimo of [0, 1, 2]) {
    itens = completo.filter((x) => x.peso >= minimo);
    if (JSON.stringify(itens.map((x) => x.item)).length <= ORCAMENTO_BYTES) break;
  }
  return JSON.stringify({ itens: itens.map((x) => x.item) }) + "\n";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const texto = montarReferencias();
  writeFileSync(DESTINO, texto);
  console.log(`referencias.gen.json gerado (${Buffer.byteLength(texto)} bytes)`);
}
