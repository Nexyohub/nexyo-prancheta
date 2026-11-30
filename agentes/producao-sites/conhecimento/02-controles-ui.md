# 02 — Controles e componentes de UI (padrão de seção e editor)

**Procedência:** Toolcraft (MIT, © 2026 Pixel Point). Caminhos relativos a
`~/estudo-wt/toolcraft/starter/src/toolcraft/ui/components/`.

## O que é

Duas famílias de componentes prontos:

1. **Controles de editor** (`controls/`) — os botões de um painel que edita uma
   peça: `slider`, `range-slider`, `range-input`, `color`, `gradient`, `curves`,
   `channel-mixer`, `channel-tabs`, `font-picker`, `image-picker`, `file-drop`,
   `vector`, `anchor-grid`, `segmented`, `select`, `tabs`, `boolean`,
   `text-input`, `code-textarea`, `actions`, `collection-actions`.
2. **Componentes de interface** (`composites/` + `primitives/`) — kit tipo
   shadcn/Base UI: `card`, `dialog`, `sheet`, `table`, `tabs`, `accordion`,
   `badge`, `avatar`, `breadcrumb`, `navigation-menu`, `sidebar`, `combobox`,
   `command`, `pagination`, `progress`, `empty`, `tooltip`, `button`,
   `input`, `field`, `switch`, `checkbox`, `toggle`, `separator`, etc.

## Quando usar na produção de peça de lead

- **Montar o editor da prévia** (quando a peça é paramétrica — ver 01): os
  `controls/` são o painel que a equipe mexe para ajustar
  cor/fonte/intensidade sem tocar código.
- **Seções do site proposto**: os `composites/` são o vocabulário de blocos —
  `card` para serviço, `table` para itens (sem valor; preço nunca entra sem vir no pedido), `accordion` para FAQ,
  `navigation-menu`/`sidebar` para navegação, `empty` para estado sem dado.
- **Padronizar**: use o mesmo componente para a mesma função em todas as peças,
  para a prévia parecer um sistema só.

## Como aplica (regras do Toolcraft que valem a pena herdar)

De `docs/toolcraft/core/control-selection.md` e `component-rules.md`:

- **Built-in primeiro** (`control-selection.md#built-in-first`): só crie controle
  custom quando nenhum pronto serve. Menos superfície = menos bug.
- **Um dono por operação** (`#exact-owners`, `#interaction-surface-ownership`):
  cada ação tem UM controle; não espalhe a mesma decisão em dois lugares.
- **Controle composto é atômico** (`#compound-controls-are-atomic`): paleta,
  gradiente, curvas vêm inteiros — não desmonte.
- **Faixa de slider com sentido** (`core/slider-ranges.md`): mínimo/máximo que
  batem com o efeito real, não 0–100 genérico.
- **Seções coesas** (`core/layout.md`): agrupe controles por dependência; header,
  reset, divisórias e rótulos seguem a régua de layout.
- **Visual de controle custom** (`custom-control-visuals.md`): papéis de token
  neutro, estados, contraste — quando precisar desenhar um controle novo.

## Limites e complemento

- Esses componentes resolvem **estrutura e interação**, não **identidade**. Cor,
  tipografia e ícone de marca vêm do catálogo do projeto, não daqui (ver 07).
- Para site/LP de verdade, o **stack do projeto** (Next.js do Hub, DS do Hub)
  manda o componente final; o Toolcraft serve de **referência de API e de
  regra de seleção**, não como dependência a importar.
- Antes de desenhar qualquer UI, passe pelas skills do projeto: `apple-hig`
  (clareza, feedback, alvo 44pt, undo), `impeccable`, `ui-ux-pro-max`.
