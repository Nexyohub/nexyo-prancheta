# 04 — Export (imagem, SVG, vídeo) e formatos

**Procedência:** Toolcraft (MIT, © 2026 Pixel Point). Caminhos relativos a
`~/estudo-wt/toolcraft/starter/src/toolcraft/runtime/export/` e
`docs/toolcraft/core/setup-export.md`.

## O que é

Pipeline de export da peça, em três saídas:

- **Imagem raster** (`image-artifact-export.ts`, `artifact-export-image.ts`) —
  PNG do frame atual, com **render scale** (backing = CSS × devicePixelRatio,
  alvo @2x; ver `setup-export.md` e 05).
- **SVG** (`svg-artifact-export.ts`, `svg-document.ts`, `product-svg-export-
  renderer.ts`, `svg-policy.ts`) — vetor, para peça que precisa escalar sem
  perda (selo, logo, ícone, texto vetorial).
- **Vídeo** (`video-artifact-export.ts`, `video-encoding-backend.ts`,
  `video-encoding-policy.ts`, `video-frame-schedule.ts`) — MP4/webm do loop da
  timeline; duração e cadência vêm da timeline (ver 01 e
  `core/timeline-animation.md`).

Infra comum: `artifact-export-owner.ts`, `export-sizing.ts` (tamanho de saída),
`artifact-download.ts` (download), `export-renderer-coverage.ts` (garante que o
que aparece é o que exporta).

## Quando usar na produção de peça de lead

| Saída | Use para | Formato típico |
|---|---|---|
| PNG @2x | hero, capa de post, card, mockup estático | 9:16, 4:5, 1:1, 16:9 conforme a rede |
| SVG | selo, logo, ícone, texto vetorial (zero erro de ortografia) | vetor puro |
| MP4 9:16 | reel, hero animado, número que anima | timeline em loop sem costura |

- **Site/prévia**: a página em si é HTML (stack do projeto), não um export; o
  export serve para as **peças** que entram nela (hero, capas, ícones) e para o
  **material de abordagem** (posts, reels, mockup).
- **Texto sempre vetorial** quando a conformidade pede zero erro de ortografia
  (régua Brasil Apurado / camada PIL no Spyko): SVG export casa com isso.

## Como aplica (regras herdadas)

- **O que vê é o que exporta** (`export-renderer-coverage.ts`,
  `setup-export.md`): valide que o frame exportado bate com o preview; sem
  clamp de qualidade escondido (ver 05, render scale @2x).
- **Tamanho explícito** (`export-sizing.ts`): declare a dimensão de saída pela
  rede/uso, não "o que der".
- **Ações de export fixas** (`setup-export.md`, "sticky export actions"): o
  botão de baixar não some ao rolar o painel.

## Limites e régua do projeto

- Entrega final de vídeo no Spyko passa pela **régua §5** (9:16, legenda
  sincronizada, footage real, trilha de `assets/trilhas/`) e pela skill
  `checar-peca`. O pipeline do Toolcraft é referência de **como exportar**, não
  substitui a régua de conteúdo.
- Nada publicado sem aprovação (ver 05 e o papel). Export gera arquivo local
  (R$0), não deploy.
