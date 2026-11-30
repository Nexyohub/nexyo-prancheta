# 06 — Método de reconstrução do site do lead

**Procedência:** Toolcraft (MIT, © 2026 Pixel Point).
`~/estudo-wt/toolcraft/starter/docs/toolcraft/core/reference-study.md` e a área
"reference analysis / reference clone" do `decision-contract.md` (nível
*Invariante*). É o método mais direto para a tarefa central do agente: **refazer
o site atual do lead como prévia privada**.

## O que é

O Toolcraft tem um protocolo para **recriar uma referência com fidelidade** antes
de implementar. Traduzido para o nosso caso (a referência = o site atual do
lead, mais os fatos que a prospecção já levantou):

1. **Clone da referência** (`reference-study.md#reference-runtime-clone`): rode
   a referência de verdade (abra o site do lead) e observe o comportamento real,
   não a lembrança dele.
2. **Inventário de features** (`#feature-inventory`): liste cada seção, bloco,
   interação e conteúdo do original. O que existe, o que falha, o que falta.
3. **Registro de estudo** (`#reference-study-record`): anote o que viu com
   evidência (print, trecho). Vira a base da prévia e da abordagem.
4. **Mapa comportamento → aceitação** (`#behavior-and-acceptance-mapping`): cada
   feature do original vira um item que a prévia tem de cumprir (ou melhorar, se
   o redesign for explícito).
5. **Prova de paridade no navegador** antes de dar por pronto (ver 05).

## De onde vêm os dados do lead (não reinventar)

O Hub já analisa o site do lead. Use o que o fluxo gravou, em vez de olhar do
zero:

- `nexyo-financeiro/lib/fluxo/analise-site.ts`, `analise-ampliada.ts`,
  `riscos.ts`, `negocio.ts` — análise do site atual, riscos e negócio.
- `lead_ler` / `lead_fatos` — nome limpo, cidade/uf, bio, `sinais.servicos`,
  `sinais.depoimentos` (texto + fonte).
- Régua de seção por nicho e de "de onde sai cada coisa": já está no
  [`designer.md`](../../designer.md) e em
  [`../../producao-sites.md`](../../producao-sites.md). **Siga-a** — ela decide
  título de seção, ordem por nicho e o que transborda.

## Como aplica (fluxo da prévia)

1. **Ler os fatos do lead** (ferramentas + análise do Hub). Sem fato, a seção
   não entra.
2. **Inventariar o site atual** (método acima): o que o original faz bem, o que
   falha (a falha medida vira o "antes" da demonstração `site_antes_depois`).
3. **Mapear ao nicho**: ordem de seções e tom pela régua de `segmento`
   (padrão / de rua / de autoridade — ver `designer.md`).
4. **Escolher efeito** (03) coerente com o nicho; **compor** com os componentes
   (02); **gerar peças** e **exportar** (04).
5. **Reconstruir no stack certo**: a prévia é HTML/Next do projeto, com
   `noindex`; as peças visuais são exports.
6. **Verificar** (05): paridade, qualidade, conformidade, R$0. Aprovar 1 antes
   de escalar.

## Cercas

- Reconstruir **preserva o comportamento** do original, salvo pedido explícito
  de redesign (*Invariante* do Toolcraft) — mas **melhora** o que estava
  medido como falho.
- Prévia é **privada**: `noindex`, nunca no domínio do lead, sem PII, sem CTA
  com número do lead. Não deploya, não envia — para em `pronto` e uma pessoa
  decide (régua `_base.md` e `designer.md`).
