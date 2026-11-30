# Ensinar um agente a partir de galerias de sites (Framer + dark.design)
Data: 2026-11-23 · Área: agentes / Prancheta (producao-sites)

## O problema
Fazer a Prancheta conhecer as galerias Framer (8.073 sites) e dark.design (247) por inteiro, sem burlar nada, e
provar o ganho com número medido, sem inflar o "depois".

## A abordagem
1. Abra a galeria no navegador e veja a aba de rede: a página carrega de uma API pública
   (Framer: `/creators/api/unified/resources/?limit=64&type=site`, paginando por `after`+`page`; dark.design:
   payload RSC da home). Colete dela, não raspe o HTML.
2. **Leia o robots.txt da galeria ANTES de montar a URL.** O do Framer proíbe `?sort=`/`&sort=`; a 1ª coleta usou
   `sort=recent` e teve de ser refeita. Cheque o robots em CADA URL pedida (cada página), não numa de exemplo.
3. Varredura dos sites: 1 GET por domínio, 8 conexões, UA honesto (`NexyoPrancheta/1.0`), timeout 20 s.
   Redirect em modo `manual`: host externo encerra sem buscar; mesmo host só segue se o robots deixa o novo caminho.
   Robots com falha de rede ou 5xx = proibido (RFC 9309); 4xx = liberado. Compare caminho e regra já normalizados
   (percent-encoding + UTF-8) e decida a prioridade pelo comprimento normalizado.
4. Sinais do HTML (libs, movimentos, features) por regex fixa; quem não pôde ser lido fica no índice com o motivo.
5. Conceito visual por visão numa amostra estratificada (galeria pequena inteira + 6 por categoria da grande), em
   lotes de até 12 JPG de 1440 px; o controlador confere amostras imagem × linha.
6. Consolide em `contagens.json` e escreva os docs anexados (≤ 12 KB cada) só com números e exemplos que saem
   dele; confira por script.
7. Meça antes e depois com a mesma régua (`agentes/medir.mjs`).

## Decisões de julgamento
- Não guardamos HTML nem imagem de terceiro no repo: só metadado, URL e sinal.
- A amostra "trending" foi descartada porque veio de URL proibida; a nova regra é "6 mais recentes por categoria".
- Régua: união por Set (um site em doc e em jsonl conta 1); bullets dos docs-catálogo (09–11) não contam como
  conceito, só os headings `### \`slug\``; blocos de código não contam; domínios de ferramenta saem também dos jsonl.
  Sem isso o "depois" subia sozinho.
- O teto do prompt foi defendido enxugando os docs (55 k → 50 k caracteres), não subindo o teto.
- Ficaram como heurística declarada: `sticky-scroll` e `webgl-canvas` superestimam.

## Regra reusável
Antes de coletar qualquer site, leia o robots.txt e cheque cada URL que vai pedir; e meça o ganho com uma régua
que não conte a mesma coisa duas vezes.
