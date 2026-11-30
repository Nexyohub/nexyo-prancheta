// Régua do conhecimento da Prancheta: regras fixas, iguais antes e depois.
// Uso: node medir.mjs [--raiz <pasta agentes>] [--json]
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const FERRAMENTAS_FIXAS = ['github.com', 'githubusercontent.com', 'npmjs.com', 'framer.com', 'dark.design', 'lpz.alefmiranda.com'];

// Lê o arquivo sem os blocos de código cercados por ``` (não contam em nada).
function ler(p) {
  if (!existsSync(p)) return null;
  let dentro = false;
  return readFileSync(p, 'utf8').split('\n').filter((l) => {
    if (/^\s*```/.test(l)) { dentro = !dentro; return false; }
    return !dentro;
  }).join('\n');
}

// Docs de regra contam bullets e tabelas; os catálogos 09-12 só pelo que a regra define (12 = ferramentas, não conceito).
const ehDocDeRegra = (f) => !/^(09|10|11|12)-/.test(basename(f));

function arquivosMd(raiz) {
  const pasta = join(raiz, 'producao-sites', 'conhecimento');
  const lista = existsSync(pasta)
    ? readdirSync(pasta).filter((f) => f.endsWith('.md')).sort().map((f) => join(pasta, f))
    : [];
  for (const f of [join(raiz, 'designer.md'), join(raiz, 'producao-sites.md')]) if (existsSync(f)) lista.push(f);
  return lista;
}

const dominioDe = (url) => {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return null; }
};
const ehOuSub = (d, base) => d === base || d.endsWith('.' + base);
const urlsDe = (linha) => (linha.match(/https?:\/\/[^\s)>`"'|\]]+/g) || []).map((u) => u.replace(/[.,;:]+$/, ''));

// Domínios citados em tabelas de ferramentas (cabeçalho com "Ferramenta" ou sob heading "Ferramentas").
function dominiosDeFerramenta(linhas) {
  const out = new Set();
  let heading = '';
  let secao = ''; // último heading ##
  let cabecalho = null; // primeira linha da tabela corrente
  for (const l of linhas) {
    if (/^#{1,6}\s/.test(l)) {
      heading = l;
      if (/^##\s/.test(l)) secao = l;
    }
    if (l.startsWith('|')) {
      if (cabecalho === null) cabecalho = l;
      if (/ferramenta/i.test(cabecalho) || /ferramentas/i.test(heading) || /ferramentas/i.test(secao)) {
        for (const u of urlsDe(l)) { const d = dominioDe(u); if (d) out.add(d); }
      }
    } else cabecalho = null;
  }
  return out;
}

function medirSites(raiz, arquivos) {
  const porMd = new Set();
  const todas = arquivos.map((f) => ler(f).split('\n'));
  const ferr = new Set();
  for (const linhas of todas) for (const d of dominiosDeFerramenta(linhas)) ferr.add(d);
  const excluido = (d) => FERRAMENTAS_FIXAS.some((b) => ehOuSub(d, b)) || ferr.has(d);
  for (const linhas of todas) for (const l of linhas) for (const u of urlsDe(l)) {
    const d = dominioDe(u);
    if (d && !excluido(d)) porMd.add(d);
  }
  const porJsonl = new Set();
  for (const nome of ['framer.jsonl', 'dark.jsonl']) {
    const txt = ler(join(raiz, 'producao-sites', 'referencias', 'dados', nome));
    if (!txt) continue;
    for (const l of txt.split('\n')) {
      if (!l.trim()) continue;
      try {
        const d = String(JSON.parse(l).dominio || '').toLowerCase().replace(/^www\./, '');
        if (d && !excluido(d)) porJsonl.add(d);
      } catch { /* linha inválida não conta */ }
    }
  }
  const total = new Set([...porMd, ...porJsonl]);
  return { total: total.size, docs: porMd.size, jsonl: porJsonl.size };
}

function medirAnimacoes(raiz) {
  const base = join(raiz, 'producao-sites', 'conhecimento');
  const efeitos = new Set();
  const t3 = ler(join(base, '03-efeitos-visuais.md'));
  if (t3) {
    let dentro = false;
    for (const l of t3.split('\n')) {
      if (/^## /.test(l)) dentro = /^## Famílias/.test(l);
      if (dentro) for (const m of l.matchAll(/`([a-z0-9-]+)`/g)) efeitos.add(m[1]);
    }
  }
  const movimentos = new Set();
  const t10 = ler(join(base, '10-movimento-e-animacao.md'));
  if (t10) for (const m of t10.matchAll(/^### `([^`\n]+)`/gm)) movimentos.add(m[1]);
  const total = new Set([...efeitos, ...movimentos]).size; // slug nos dois conta uma vez
  return { total, efeitos: efeitos.size, movimentos: movimentos.size };
}

function medirConceitos(raiz, arquivos) {
  let bullets = 0;
  let tabela = 0;
  for (const f of arquivos.filter(ehDocDeRegra)) {
    let primeira = true; // próxima linha de tabela é o cabeçalho
    for (const l of ler(f).split('\n')) {
      if (l.startsWith('|')) {
        if (primeira) { primeira = false; continue; }
        if (/^\|[\s:|-]+$/.test(l)) continue;
        tabela++;
      } else {
        primeira = true;
        if (/^\s*(?:[-*]|\d+\.)\s/.test(l)) bullets++;
      }
    }
  }
  const t11 = ler(join(raiz, 'producao-sites', 'conhecimento', '11-conceitos-visuais.md'));
  const catalogados = new Set();
  if (t11) for (const m of t11.matchAll(/^### `([^`\n]+)`/gm)) catalogados.add(m[1]);
  const itens = bullets + tabela;
  return { total: itens + catalogados.size, itens, bullets, tabela, catalogados: catalogados.size };
}

export function medir(raiz = dirname(fileURLToPath(import.meta.url))) {
  const arquivos = arquivosMd(raiz);
  const s = medirSites(raiz, arquivos);
  const a = medirAnimacoes(raiz);
  const c = medirConceitos(raiz, arquivos);
  return {
    sites: s.total,
    animacoes: a.total,
    conceitos: c.total,
    detalhe: {
      sites: { docs: s.docs, jsonl: s.jsonl },
      animacoes: { efeitos: a.efeitos, movimentos: a.movimentos },
      conceitos: { itens: c.itens, bullets: c.bullets, tabela: c.tabela, catalogados: c.catalogados },
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--raiz');
  const r = medir(i >= 0 ? resolve(args[i + 1]) : undefined);
  if (args.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else {
    const d = r.detalhe;
    console.log('métrica      total  detalhe');
    console.log(`sites        ${String(r.sites).padStart(5)}  docs ${d.sites.docs} + jsonl ${d.sites.jsonl} (união sem repetir)`);
    console.log(`animações    ${String(r.animacoes).padStart(5)}  efeitos ${d.animacoes.efeitos} + movimentos ${d.animacoes.movimentos}`);
    console.log(`conceitos    ${String(r.conceitos).padStart(5)}  itens ${d.conceitos.itens} (bullets ${d.conceitos.bullets} + tabela ${d.conceitos.tabela}) + catalogados ${d.conceitos.catalogados}`);
  }
}
