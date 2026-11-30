# 03 — Efeitos visuais (hero, cards, capas)

**Procedência:** Toolcraft (MIT, © 2026 Pixel Point). Cada efeito é um app de
exemplo em `~/estudo-wt/toolcraft/examples/<nome>/` (cada um com seu
`LICENSE.md` MIT). São **referências de técnica** — reconstruídas no stack do
projeto, não importadas.

## O que é

Repertório de ~30 apps de efeito prontos (inclui `ascii` e `hero`; o "uso" de cada um é sugerido pelo nome, não testado no código), do raster leve ao WebGL/Three.js 3D. Agrupei
por família e por **onde cabe** numa peça de lead. Regra de ouro:
**o efeito segue o nicho e a mensagem, nunca o contrário.** Autoridade pede
sobriedade; varejo aceita calor; tech aceita ousadia. Na dúvida, menos efeito.

## Famílias → quando cada uma cabe

### Fundos e gradientes (hero, seção) — o mais seguro
- `mesh-gradient`, `mesh-fx` — gradiente de malha suave. **Hero de qualquer
  nicho sóbrio** (advocacia, clínica, consultoria). Primeira escolha.
- `editorial-pattern-studio` — padrão editorial geométrico. Fundo de seção,
  capa de blog, divisórias. Discreto, "de revista".
- `aura-carousel` — brilho/aura atrás de itens. Realce de card ou depoimento.

### Tratamento de foto (capa, card) — dá marca sem IA
- `micrographics` — retícula/halftone (pontos). **Capa de varejo/alimentação**
  sobre foto real do banco; dá cara de impresso/cartaz.
- `dither-lab` — dithering (textura de pixel). Capa retrô, tech, "lo-fi".
- `work-with-masks`, `fine-details` — máscara e textura fina. Recorte e
  acabamento de foto; combinar foto real com fundo gerado.

### Vidro, metal, prisma — premium, usar com parcimônia
- `glass`, `liquid-glass` — glassmorphism / liquid glass (estética Apple).
  Card de destaque, overlay de hero **tech/creator**. Cuidado com contraste.
- `liquid-metal` — cromado líquido. Logo-reveal, selo premium.
- `prism-flow` — refração de prisma (arco-íris frio). Detalhe de hero tech.
  Combina com a paleta ametista da Nexyo.

### Neon e luz — tech, evento, lançamento
- `neon-globe`, `neon-iceberg` — brilho neon sobre forma. Hero de **tech /
  SaaS / evento**. Não usar em nicho sério.
- `polar-signals` — sinais radiais/polares. Visual de dado, "pulso", radar.

### 3D e cena (Three.js) — quando a marca justifica
- `studio-room`, `spatial-gallery` — sala/galeria 3D. Portfólio de
  arquitetura/produtora, mostruário de produto.
- `logo-sphere`, `donut-studio`, `dot-ring-studio`, `kinetic-circle` — formas
  geométricas 3D animadas. Hero abstrato, loop de fundo.
- `grass-world`, `frozen`, `frozen-matter` — mundos procedurais (grama, gelo).
  Temáticos; raramente cabem em site de lead comum.

### Tipografia e mecânica — título com personalidade
- `particle-typography` — texto feito de partículas. Título de hero
  impactante (tech/creator). Pesado: medir performance.
- `vesta-split-flap` — painel split-flap (letreiro de aeroporto). Contagem,
  número animado, "placar". Bom para contador rotulado `ilustrativo`, nunca número inventado (régua designer.md).
- `draw-tool` — traço/desenho à mão. Assinatura, marcação, destaque manual.

### Mosaico
- `brick-mosaic`, `bricks`, `suminagashi-studio` — mosaico de blocos e
  marmorização de tinta. Fundo artístico, capa de conteúdo editorial.

## Como aplica (disciplina)

- **1 efeito dominante por peça.** Dois efeitos brigam. Resto é suporte.
- **Contraste e legibilidade vencem o efeito**: texto sempre legível sobre o
  fundo (ver régua em 05 e a skill `apple-hig`).
- **Performance**: efeito WebGL/partícula entra no checklist de performance
  (ver 05). Em lote, um render por vez.
- **Conformidade**: efeito é textura/forma abstrata — **não** gera rosto, não
  fabrica cena realista de pessoa. Onde a conformidade do produto proíbe arte
  por IA, o efeito procedural (shader/WebGL) é permitido porque é geométrico,
  mas confirme na régua do produto antes.
- **Paleta da peça = marca do LEAD**, não a da Nexyo. A paleta Nexyo (grafite/prata + ametista #8E86C4) vale só para material da própria Nexyo (mascote, deck). Onde a marca do lead for fria/tech, Prisma,
  aura e neon frio casam; evitar pastel infantil (memória do dono).
