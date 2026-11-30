# 05 — Qualidade, performance e verificação visual (checklist do agente)

**Procedência:** Toolcraft (MIT, © 2026 Pixel Point). Baseado em
`~/estudo-wt/toolcraft/starter/docs/toolcraft/`: `decision-contract.md`,
`acceptance-testing.md`, `performance.md`, `component-rules.md`. É a parte **mais
aproveitável** do repo — virou checklist. Onde o Toolcraft fala do runtime dele,
traduzi para a produção de peça do Nexyo.

## O que é

O Toolcraft trata qualidade como **prova, não opinião**. Três ideias viajam bem:

1. **Níveis de regra** (`decision-contract.md#rule-levels`): *Invariante*
   (não viola), *Default* (use salvo motivo provado), *Heurística* (decide pelo
   caso e testa), *Escape hatch* (explica e cobre mais), *Recomendação* (estilo).
   Classifique cada decisão da peça assim antes de brigar por ela.
2. **Aceitação prova o observável** (`acceptance-testing.md`): toda coisa visível
   tem de provar que funciona de verdade — não basta "o código mudou". Para nós:
   **olhar a peça renderizada**, não confiar no script.
3. **Performance é medida** (`performance.md`): render scale @2x mantido em
   interação/steady/playback; slider responsivo; efeito pesado tem orçamento.

## Checklist antes de entregar a prévia / peça

### Fidelidade visual (do Toolcraft)
- [ ] **Render scale @2x** real: a peça exporta nítida (CSS × devicePixelRatio ×
      2), sem clamp de qualidade escondido (`performance.md#performance-quality`).
- [ ] **O que vê é o que exporta**: preview == arquivo final
      (`export-renderer-coverage.ts`).
- [ ] **1 efeito dominante**, contraste e legibilidade preservados (ver 03).
- [ ] **Controle responsivo**: mexer num slider responde na hora, sem travar
      (`component-rules.md#slider-responsiveness`).
- [ ] **Performance do efeito**: WebGL/partícula medido no navegador; em lote,
      um render por vez.
- [ ] **Verificação no navegador de verdade** (`acceptance-testing.md#browser-
      gate`): abrir a prévia, rolar, clicar, ver em claro/escuro e mobile.

### Fidelidade à referência (quando reconstrói o site do lead — ver 06)
- [ ] Estrutura e comportamento do original preservados, salvo redesign
      explícito (`decision-contract.md` área "reference clone": *Invariante*).
- [ ] Inventário de features do original coberto; comparação lado a lado.

### Régua e conformidade do Nexyo (vence o Toolcraft)
- [ ] **Prévia privada, `noindex`**; não publicada no domínio do lead; não
      deploya.
- [ ] **Zero PII** em peça pública (telefone, e-mail, documento omitidos, não
      mascarados — régua do `designer.md`).
- [ ] **Fato observado + fonte**; seção sem dado não aparece; nada de número,
      preço, prazo, case ou depoimento inventado.
- [ ] **CTA genérico** ("Fale conosco"), sem número do lead.
- [ ] **Imagem só pelo portão `codex-imagem`** (1 por pedido); sem arte por IA
      onde a conformidade do produto proíbe; pergunta de preço/prazo transborda.
- [ ] Passou na régua do `designer.md` e, para UI, em `apple-hig` + `impeccable`
      + `frontend-design-review`; com referência, na folha lado a lado (`08`).
- [ ] **Custo R$0** confirmado (tudo grátis/local).

## Como aplica

- Produza **1 peça, verifique quadro a quadro, aprove, depois escale**. Nunca despeje um lote sem conferir a primeira.
- Evidência é **o print/arquivo renderizado**, não a promessa. O juiz
  (coordenador/dono) vê a peça, não o log.
- Conflito de regra → precedência: conformidade do produto > régua do Nexyo
  (`_base.md`, `designer.md`) > Toolcraft. Na dúvida de conformidade, **não gera/não publica** e escala.
