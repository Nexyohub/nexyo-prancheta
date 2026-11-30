#!/usr/bin/env node
// Valida as leituras escritas pela IA (sites/<d>/leitura.json) contra o esquema. Só confere forma e limites: não julga o conteúdo.
// Uso: node validar-leituras.mjs [<destino>]   (padrão /Volumes/PortableSSD/prancheta-acervo)
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { NICHOS } from "./lib.mjs";

export const CONCEITOS = [
  "minimal-suico", "produto-ui", "editorial", "tipografia-gigante", "foto-cheia", "luxo-escuro",
  "grade-modular", "3d-objeto", "tech-neon", "gradiente-malha", "brutalista", "colagem",
  "retro", "glass", "video-hero", "ilustracao", "bento", "organico",
];

const objeto = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const texto = (v, max, min = 0) => typeof v === "string" && v.length >= min && v.length <= max;

function listaDeTextos(motivos, campo, v, { min = 0, max, tam }) {
  if (!Array.isArray(v) || v.length < min || v.length > max) { motivos.push(`${campo}: precisa de ${min} a ${max} itens`); return; }
  if (!v.every((x) => texto(x, tam))) motivos.push(`${campo}: cada item é texto de até ${tam} caracteres`);
}

function listaDeSlugs(motivos, campo, v, { min, max, validos }) {
  if (!Array.isArray(v) || v.length < min || v.length > max) { motivos.push(`${campo}: precisa de ${min} a ${max} itens`); return; }
  const fora = v.filter((x) => !validos.includes(x));
  if (fora.length) motivos.push(`${campo}: slug fora da lista (${fora.map(String).join(", ")})`);
}

export function validarLeitura(obj, dominio) {
  if (!objeto(obj)) return { ok: false, motivos: ["leitura não é um objeto"] };
  const m = [];
  if (obj.dominio !== dominio) m.push(`dominio: esperado ${dominio}`);
  if (!texto(obj.resumo, 400, 40)) m.push("resumo: texto de 40 a 400 caracteres");
  if (!texto(obj.tipo_de_site, 60, 1)) m.push("tipo_de_site: texto de até 60 caracteres");
  if (!Array.isArray(obj.secoes) || obj.secoes.length < 1 || obj.secoes.length > 15) m.push("secoes: de 1 a 15 itens");
  else if (!obj.secoes.every((s) => objeto(s) && texto(s.nome, 80, 1) && texto(s.funcao, 80, 1))) m.push("secoes: cada item é {nome, funcao} com até 80 caracteres");
  if (!objeto(obj.sistema)) m.push("sistema: objeto {cores, tipografia, forma}");
  else for (const k of ["cores", "tipografia", "forma"]) if (!texto(obj.sistema[k], 200)) m.push(`sistema.${k}: texto de até 200 caracteres`);
  listaDeTextos(m, "movimento", obj.movimento, { max: 8, tam: 160 });
  listaDeTextos(m, "tecnica", obj.tecnica, { max: 8, tam: 160 });
  listaDeTextos(m, "aprender", obj.aprender, { min: 2, max: 6, tam: 200 });
  listaDeSlugs(m, "nichos", obj.nichos, { min: 1, max: 4, validos: Object.keys(NICHOS).concat("outros") });
  listaDeSlugs(m, "conceitos", obj.conceitos, { min: 0, max: 3, validos: CONCEITOS });
  if (obj.evitar !== null && !texto(obj.evitar, 200)) m.push("evitar: texto de até 200 caracteres ou null");
  if (obj.base !== "ficha" && obj.base !== "ficha+print") m.push('base: "ficha" ou "ficha+print"');
  if (m.length) return { ok: false, motivos: m };
  const { dominio: d, resumo, tipo_de_site, secoes, sistema, movimento, tecnica, aprender, nichos, conceitos, evitar, base } = obj;
  return {
    ok: true,
    leitura: {
      dominio: d, resumo, tipo_de_site,
      secoes: secoes.map(({ nome, funcao }) => ({ nome, funcao })),
      sistema: { cores: sistema.cores, tipografia: sistema.tipografia, forma: sistema.forma },
      movimento, tecnica, aprender, nichos, conceitos, evitar, base,
    },
  };
}

function principal() {
  const destino = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "/Volumes/PortableSSD/prancheta-acervo";
  const raiz = join(destino, "sites");
  const validas = [], invalidas = [];
  for (const d of readdirSync(raiz).sort()) {
    const arq = join(raiz, d, "leitura.json");
    if (!existsSync(arq)) continue;
    let r;
    try { r = validarLeitura(JSON.parse(readFileSync(arq, "utf8")), d); }
    catch (e) { r = { ok: false, motivos: [`JSON ilegível: ${e.message}`] }; }
    if (r.ok) validas.push(JSON.stringify(r.leitura));
    else invalidas.push(JSON.stringify({ dominio: d, motivos: r.motivos }));
  }
  writeFileSync(join(destino, "leituras.jsonl"), validas.length ? validas.join("\n") + "\n" : "");
  writeFileSync(join(destino, "leituras-invalidas.jsonl"), invalidas.length ? invalidas.join("\n") + "\n" : "");
  console.log(JSON.stringify({ validas: validas.length, invalidas: invalidas.length }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) principal();
