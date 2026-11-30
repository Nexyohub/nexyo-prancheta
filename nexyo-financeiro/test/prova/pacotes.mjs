// Prova visual das páginas públicas do pacote (/p/<token>/demo e /p/<token>/site), SEM banco e SEM rota nova.
//
// Mesmo padrão de gerar.mjs (leia o README desta pasta): os componentes DE VERDADE renderizados com
// `renderToStaticMarkup` sobre dados fictícios (lib/pacotes/escrito.exemplos-de-teste.ts), gravados como HTML estático com o CSS real.
// Duas diferenças, e o porquê de cada uma:
//   1. O CSS do app é COMPILADO aqui (PostCSS + Tailwind, a mesma config do build), em vez de ligado folha a folha.
//      As páginas do pacote usam `vidro-forte` e `vidro-estatico`, que são @utility do Tailwind em
//      app/ui/noite-e-vidro.css: sem compilar, a prova mostraria a página sem o vidro que o produto tem.
//   2. Sai em test/prova/saida/pacotes/ e NÃO entra no prova.json: gerar.mjs e capturar.mjs são de outra sessão e
//      este arquivo não toca no que eles produzem (a faxina de gerar.mjs só olha arquivos da raiz de saida/).
// Cada página sai também como `<nome>-390.html`: a mesma página dentro de um iframe de 390 px. É o jeito de ver o
// celular de verdade sem CDP: o Chrome headless não abre janela menor que 500 px (README, "Capturar", item 2).
//
// Uso: node test/prova/pacotes.mjs     (saída em test/prova/saida/pacotes/, abra index.html)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { runnerImport } from "vite";

const raiz = resolve(fileURLToPath(new URL("../../", import.meta.url))); // nexyo-financeiro/
const aqui = join(raiz, "test/prova");
const saida = join(aqui, "saida/pacotes");
const require = createRequire(import.meta.url);

const config = { configFile: false, root: raiz, logLevel: "warn", resolve: { alias: [{ find: /^@\//, replacement: `${raiz}/` }] } };
const importar = async (caminho) => (await runnerImport(join(raiz, caminho), config)).module;

const { DemoInterativa } = await importar("app/p/[token]/demo/DemoInterativa.tsx");
const { SitePropostoPagina } = await importar("app/p/[token]/site/SitePropostoPagina.tsx");
const { pecasDoEscrito } = await importar("lib/pacotes/escrito.ts");
const { ESCRITO_OK, MATERIAL } = await importar("lib/pacotes/escrito.exemplos-de-teste.ts");
const { exigirSemContato } = await importar("lib/pacotes/contato.ts");

// Etapa 2 (24/11): não há gerador por código. As peças saem do ESCRITO de exemplo (o que a IA escreve, já aprovado pelas
// travas) montado por `pecasDoEscrito`, o mesmo caminho da rota da Prancheta. Os outros formatos de demo variam o tipo.
const { site: siteEscrito, demo: demoAgente } = pecasDoEscrito(ESCRITO_OK, MATERIAL, null);
const base = { versao: 1, empresa: MATERIAL.empresa, nicho: "construtoras" };
const necessidade = (tipo, titulo, evidencia, fonte) => ({ tipo, titulo, evidencia, fonte, gravidade: 3 });
const demo = (empresa, d, extra = {}) => createElement(DemoInterativa, { empresa, demo: d, hrefDoSite: "site-escrito.html", ...extra });

const PAGINAS = [
  { nome: "demo-agente", elemento: demo(MATERIAL.empresa, demoAgente) },
  { nome: "demo-agente-conversa", elemento: demo(MATERIAL.empresa, demoAgente, { perguntadas: demoAgente.perguntas.map((_, i) => i) }) },
  { nome: "demo-plataforma", elemento: demo(MATERIAL.empresa, { ...base, tipo: "plataforma", modelo: "agendamento", ilustrativo: true, necessidade: necessidade("plataforma", "Agendamento só por mensagem", null, null), passos: ["Escolher o serviço", "Escolher o dia", "Confirmar"], servicos: ["Bancadas de cozinha", "Pias de banheiro"] }) },
  { nome: "demo-sistema", elemento: demo(MATERIAL.empresa, { ...base, tipo: "sistema_orcamento", ilustrativo: true, necessidade: necessidade("sistema", "Orçamento pedido por mensagem", null, null), campos: ["O que você precisa", "Medidas", "Quando precisa"], andamento: ["Pedido recebido", "Em análise", "Orçamento enviado"] }) },
  { nome: "demo-antes-depois", elemento: demo(MATERIAL.empresa, { ...base, tipo: "site_antes_depois", necessidade: necessidade("site_falha", "Site lento no celular", "a página levou 8 segundos para abrir", MATERIAL.siteDoLead.fonte), antes: { titulo: "Site lento no celular", evidencia: "a página levou 8 segundos para abrir", fonte: MATERIAL.siteDoLead.fonte }, depois: { ilustrativo: true, itens: ["Página que abre rápido no celular"] } }) },
  { nome: "site-escrito", elemento: createElement(SitePropostoPagina, { empresa: MATERIAL.empresa, site: siteEscrito }) },
];

// O CSS do app, compilado como no build (globals.css puxa tokens, noite-e-vidro e o resto), mais a folha das páginas.
const postcss = require("postcss");
const tailwind = require("@tailwindcss/postcss");
const entrada = join(raiz, "app/globals.css");
const { css } = await postcss([tailwind()]).process(readFileSync(entrada, "utf8"), { from: entrada });
mkdirSync(saida, { recursive: true });
writeFileSync(join(saida, "app.css"), css);

const geist = relative(saida, join(raiz, "node_modules/geist/dist/fonts/geist-sans/Geist-Variable.woff2"));
const folha = relative(saida, join(raiz, "app/p/[token]/_pacote/pacote.css")).replaceAll("[", "%5B").replaceAll("]", "%5D");

function pagina(nome, corpo) {
  return `<!doctype html>
<!-- GERADO por test/prova/pacotes.mjs. Dados de EXEMPLO (lib/pacotes/escrito.exemplos-de-teste.ts): empresa, texto e fonte fictícios. -->
<html lang="pt-BR" data-densidade="painel" class="pele-noite" data-prova="exemplo">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex, nofollow">
    <title>Prova visual · pacote · ${nome}</title>
    <style>@font-face { font-family: "Geist Prova"; src: url("${geist}") format("woff2"); font-weight: 100 900; } :root { --font-geist-sans: "Geist Prova"; }</style>
    <link rel="stylesheet" href="app.css">
    <link rel="stylesheet" href="${folha}">
  </head>
  <body>
${corpo}
  </body>
</html>
`;
}

const celular = (nome) => `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Prova visual · pacote · ${nome} · 390</title>
<style>html, body { margin: 0; background: #888; } iframe { display: block; width: 390px; height: 2200px; border: 0; }</style></head>
<body><iframe src="${nome}.html" title="${nome} em 390 px"></iframe></body></html>
`;

for (const p of PAGINAS) {
  const corpo = renderToStaticMarkup(p.elemento);
  exigirSemContato(corpo.replace(/<[^>]+>/g, " "), `prova ${p.nome}`); // a prova obedece à mesma cerca da página
  writeFileSync(join(saida, `${p.nome}.html`), pagina(p.nome, corpo));
  writeFileSync(join(saida, `${p.nome}-390.html`), celular(p.nome));
}
writeFileSync(join(saida, "index.html"), `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Prova visual · pacote · índice</title></head>
<body><h1>Prova visual das páginas públicas do pacote</h1>
<p>Dados de exemplo, nenhum dado real. Gerado por <code>node test/prova/pacotes.mjs</code>. Sem JavaScript: a conversa andada é a página <code>demo-agente-conversa</code>.</p>
<ul>
${PAGINAS.map((p) => `  <li><a href="${p.nome}.html">${p.nome}</a> · <a href="${p.nome}-390.html">390 px</a></li>`).join("\n")}
</ul></body></html>
`);

console.log(`prova dos pacotes: ${PAGINAS.length} páginas (+ ${PAGINAS.length} em 390 px) em ${relative(raiz, saida)}/`);
