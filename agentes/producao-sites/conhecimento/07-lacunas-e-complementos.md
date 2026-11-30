# 07 — Lacunas do Toolcraft e o que complementa

**Procedência:** análise do Toolcraft (MIT, © 2026 Pixel Point) cruzada com o
que o projeto Nexyo/Spyko já tem.

## O que o Toolcraft NÃO cobre

O Toolcraft é forte em **runtime de canvas, efeitos e export**. Ele **não** traz,
como catálogo pronto para produção de marca:

- **Ícones** — não há biblioteca de ícones de marca/produto (só ícones de UI do
  editor). Precisa de catálogo externo.
- **Tipografia** — tem um `font-picker` (controle), mas **não** um pareamento de
  fontes curado nem licença de fonte para peça final.
- **Paletas de marca** — tem controle de `color`/`gradient`, mas **não** um
  catálogo de paletas por nicho/marca.
- **Copy e conteúdo** — não escreve texto; conteúdo vem do lead (fato observado)
  e das skills de texto.
- **Conformidade legal** (eleitoral, PII, direito de imagem) — zero. É toda do
  Nexyo/Spyko.
- **Identidade/marca** (logo, símbolo) — não gera marca.

## Onde complementar (o que o projeto já tem)

| Lacuna | Complemento no projeto |
|---|---|
| Régua de produção (vozes, edição, artes, LPs) | `producao/_base/*.md` do Spyko |
| Design system do Hub (tokens, componentes finais) | DS do Hub (`nexyo-financeiro`), skill `impeccable` / `DESIGN.md` |
| Paletas, tipografia, pareamento, 161 paletas / 57 pares | skill **`ui-ux-pro-max`** |
| Regra universal de interface (clareza, 44pt, feedback) | skill **`apple-hig`** |
| Ícones / vetor de marca | skills **`svg-design`**, **`criar-marca`** |
| Identidade, símbolo, board de marca | skills **`brandkit`**, **`criar-marca`**, **`design`** |
| Copy final para humano (post/roteiro/LP) | skills **`copywriting`**, **`humanizer`**; `producao/_base/lps.md` |
| Paleta Nexyo (grafite/prata/ametista, nada infantil) | memória do dono + mascotes v3 |
| Gerar imagem (1 por pedido) | portão **`codex-imagem`** (R$0, logado no terminal) |
| Checar peça pronta | skill **`checar-peca`** (régua §5 + conformidade) |

## Como aplica

- O Toolcraft entra na etapa de **ofício visual** (efeito, composição, export,
  método de reconstrução). **Antes** dele vêm identidade e conteúdo; **depois**
  dele vêm conformidade e verificação.
- Fluxo recomendado de uma peça: identidade/paleta (brandkit/ui-ux-pro-max) →
  conteúdo (fato do lead + copywriting) → composição + efeito (Toolcraft +
  impeccable/apple-hig) → export (04) → checar-peca → aprovação humana.
- Nunca preencher lacuna com invenção: sem fonte de ícone/fonte/paleta/cópia, o
  item fica de fora e a peça aponta o que falta, como manda a régua (ver 05).
