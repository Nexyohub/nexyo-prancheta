# 01 — Stack e runtime (canvas, camadas, timeline, geração em lote)

**Procedência:** Toolcraft (MIT, © 2026 Pixel Point). Caminhos relativos a
`~/estudo-wt/toolcraft/starter/`.

## O que é

O Toolcraft é um starter de **app de design com IA**: um canvas com pan/zoom, um
runtime que descreve a peça por **schema** e a desenha, com **camadas**,
**timeline/keyframes** e export. Stack:

- **TanStack Router + React + TypeScript + Tailwind + Base UI** (README do repo).
- App definido por schema em `src/app/app-schema.ts` (ver
  `docs/toolcraft/schema-reference.md`); o host assina o shell e o produto só
  entra pelos pontos de extensão (`docs/toolcraft/core/runtime-boundary.md`).
- Runtime em `src/toolcraft/runtime/`: `composition/`, `scene/`, `modules/`,
  `rendering/` (pipeline GPU WebGL/WebGPU), `export/`, `performance/`, `react/`.

## Quando usar na produção de peça de lead

Use o **modelo mental** do Toolcraft (não necessariamente o app inteiro) quando
a peça é **paramétrica e repetível**:

- **Gerar em lote** variando 1–2 parâmetros: 10 capas de post com o mesmo
  layout e cor/texto diferentes; kit de peças de uma campanha.
- **Hero animado** do site/prévia: timeline com loop para frente sem costura
  (`docs/toolcraft/core/timeline-animation.md`).
- **Linguagem visual procedural** de uma marca (gradiente/padrão que responde a
  controles), mantida consistente entre peças.

Quando a peça é **única e estática** (um banner só), não monte app: desenhe
direto (HTML/SVG/PIL/ffmpeg do próprio Spyko). O Toolcraft **se paga** só quando
há repetição ou exploração de muitas iterações (ideia do FAQ do README: só compensa quando um app custom resolve mais rápido que o Figma).

## Como aplica (conceitos reaproveitáveis)

- **Peça como schema, não como pixels soltos**: descreva seções/controles e
  deixe o runtime desenhar — facilita variação e export consistente.
- **Camadas** (`runtime/` + `docs/.../component-rules.md#layers`): só ligue
  camadas quando o fluxo pede edição por camada; senão, mantém simples.
- **Timeline** (`runtime/` + `core/timeline-animation.md`): escolha pela
  "Animation Intent Inventory"; loop sem costura; a duração do vídeo sai daqui.
- **Scene/composition** (`runtime/scene`, `runtime/composition`): compõem a cena
  final que vira frame de export.

## Limites

- O runtime assinado do Toolcraft é opinativo e acoplado ao app deles; **não**
  arraste o pacote inteiro para o Hub. Aproveite o **método e os componentes**
  (ver 02) e o **repertório de efeitos** (ver 03), reconstruídos no stack do
  projeto, não um fork do starter.
- Máquina = Mac M4 sem CUDA: efeito 3D/WebGL pesado roda, mas vídeo IA pesado
  não. Em lote, um render por vez (o SSD externo cai sob carga).
