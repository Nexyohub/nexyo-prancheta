import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { medir } from '../medir.mjs';

function montar() {
  const raiz = mkdtempSync(join(tmpdir(), 'medir-'));
  const con = join(raiz, 'producao-sites', 'conhecimento');
  const dados = join(raiz, 'producao-sites', 'referencias', 'dados');
  mkdirSync(con, { recursive: true });
  mkdirSync(dados, { recursive: true });
  writeFileSync(join(con, '03-efeitos-visuais.md'), [
    '# Efeitos', '', 'fora `nao-conta` aqui', '',
    '## Famílias → quando cada uma cabe', '### Fundos', '- `aurora` e `grain`', '- `aurora` de novo',
    '## Como aplica', '- usar `slug-fora` com parcimônia', '',
  ].join('\n'));
  writeFileSync(join(con, '00-README.md'), [
    '# Doc', 'Veja https://github.com/x/y.git e https://www.Exemplo.com/a e https://exemplo.com/b',
    '| Coluna | Outra |', '|---|---|', '| a | b |', '| c | d |', '', '- um', '1. dois',
  ].join('\n'));
  writeFileSync(join(raiz, 'designer.md'), 'sem nada\n');
  writeFileSync(join(raiz, 'producao-sites.md'), 'ref https://outro.com/\n');
  writeFileSync(join(dados, 'framer.jsonl'),
    '{"dominio":"jsonl-um.com"}\n{"dominio":"www.exemplo.com"}\n');
  return raiz;
}

test('sites: exclui github, deduplica www e soma jsonl', () => {
  const raiz = montar();
  try {
    const r = medir(raiz);
    // docs: exemplo.com, outro.com ; jsonl: jsonl-um.com, exemplo.com ; união = 3
    assert.equal(r.detalhe.sites.docs, 2);
    assert.equal(r.detalhe.sites.jsonl, 2);
    assert.equal(r.sites, 3);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('animações: só slugs dentro de ## Famílias; 10 ausente não quebra', () => {
  const raiz = montar();
  try {
    const r = medir(raiz);
    assert.equal(r.animacoes, 2);
    assert.equal(r.detalhe.animacoes.efeitos, 2);
    assert.equal(r.detalhe.animacoes.movimentos, 0);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('conceitos: primeira linha e separador da tabela não contam; 11 ausente não quebra', () => {
  const raiz = montar();
  try {
    const r = medir(raiz);
    assert.equal(r.detalhe.conceitos.tabela, 2);
    // bullets: 2 (03 Famílias) + 1 (03 Como aplica) + 2 (README) = 5
    assert.equal(r.detalhe.conceitos.bullets, 5);
    assert.equal(r.detalhe.conceitos.catalogados, 0);
    assert.equal(r.conceitos, 7);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test('10 e 11 presentes entram nas contas', () => {
  const raiz = montar();
  try {
    const con = join(raiz, 'producao-sites', 'conhecimento');
    writeFileSync(join(con, '10-movimento-e-animacao.md'), '### `fade-up`\n### `stagger`\n');
    writeFileSync(join(con, '11-conceitos-visuais.md'), '### `editorial`\n');
    const r = medir(raiz);
    assert.equal(r.detalhe.animacoes.movimentos, 2);
    assert.equal(r.detalhe.conceitos.catalogados, 1);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

function comRaiz(fn) {
  const raiz = montar();
  try { return fn(raiz, join(raiz, 'producao-sites', 'conhecimento'), join(raiz, 'producao-sites', 'referencias', 'dados')); }
  finally { rmSync(raiz, { recursive: true, force: true }); }
}

test('conceitos: bullets e tabelas de 09, 10, 11 e 12 ficam fora; headings de 10 e 11 contam', () => {
  comRaiz((raiz, con) => {
    const antes = medir(raiz).detalhe.conceitos;
    const corpo = '### `slug-a`\n- bullet\n1. numerado\n| H | I |\n|---|---|\n| x | y |\n';
    writeFileSync(join(con, '09-galerias.md'), corpo);
    writeFileSync(join(con, '10-movimento-e-animacao.md'), corpo);
    writeFileSync(join(con, '11-conceitos-visuais.md'), corpo);
    writeFileSync(join(con, '12-ferramentas-lpzbox.md'), corpo);
    const r = medir(raiz).detalhe.conceitos;
    assert.equal(r.bullets, antes.bullets);
    assert.equal(r.tabela, antes.tabela);
    assert.equal(r.catalogados, 1);
  });
});

test('animações: slug presente no 03 e no 10 conta uma vez só', () => {
  comRaiz((raiz, con) => {
    writeFileSync(join(con, '10-movimento-e-animacao.md'), '### `aurora`\n### `novo`\n');
    const r = medir(raiz);
    assert.equal(r.animacoes, 3); // aurora, grain, novo
    assert.equal(r.detalhe.animacoes.efeitos, 2);
    assert.equal(r.detalhe.animacoes.movimentos, 2);
  });
});

test('sites: filtro de ferramenta vale para o dominio do jsonl', () => {
  comRaiz((raiz, con, dados) => {
    writeFileSync(join(con, '01-stack-e-runtime.md'), '| Ferramenta | Link |\n|---|---|\n| Foo | https://foo-tool.io/x |\n');
    writeFileSync(join(dados, 'dark.jsonl'),
      ['github.com', 'www.npmjs.com', 'x.framer.com', 'lpz.alefmiranda.com', 'dark.design', 'foo-tool.io', 'real.com']
        .map((d) => JSON.stringify({ dominio: d })).join('\n') + '\n');
    const r = medir(raiz);
    assert.equal(r.detalhe.sites.jsonl, 3); // jsonl-um.com, exemplo.com, real.com
    assert.equal(r.sites, 4); // + outro.com
  });
});

test('blocos de código cercados não contam em nada', () => {
  comRaiz((raiz, con) => {
    const antes = medir(raiz);
    writeFileSync(join(con, '03-efeitos-visuais.md'), [
      '## Famílias', '- `aurora` `grain`', '```', '- `dentro-cerca`', '| a | b |', '| c | d |', '| e | f |', 'https://cercado.com/x', '```', '',
    ].join('\n'));
    writeFileSync(join(con, '10-movimento-e-animacao.md'), '```\n### `fantasma`\n```\n');
    const r = medir(raiz);
    assert.equal(r.detalhe.animacoes.efeitos, 2);
    assert.equal(r.detalhe.animacoes.movimentos, 0);
    assert.equal(r.detalhe.sites.docs, antes.detalhe.sites.docs);
    assert.equal(r.detalhe.conceitos.tabela, antes.detalhe.conceitos.tabela);
    assert.equal(r.detalhe.conceitos.bullets, 3); // 1 do 03 + 2 do README
  });
});

test('tabela de ferramentas: pelo cabeçalho, pelo heading ou pela seção ## com ### no meio', () => {
  comRaiz((raiz, con) => {
    writeFileSync(join(con, '02-controles-ui.md'), [
      '| Ferramenta | Url |', '|---|---|', '| A | https://por-cabecalho.com/ |', '',
      '### Ferramentas', '| Nome | Url |', '|---|---|', '| B | https://por-heading.com/ |', '',
      '## Ferramentas de apoio', '### Subseção', '| Nome | Url |', '|---|---|', '| C | https://por-secao.com/ |', '',
      '## Outra seção', '| Nome | Url |', '|---|---|', '| D | https://site-real.com/ |', '',
    ].join('\n'));
    const r = medir(raiz);
    // docs: exemplo.com, outro.com, site-real.com
    assert.equal(r.detalhe.sites.docs, 3);
  });
});
