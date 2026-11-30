# Conhecimento do agente de produção de sites e materiais — índice

Base de conhecimento do agente **Prancheta** (produção/reconstrução de sites e
peças visuais de leads). Um `.md` por categoria. Cada doc diz: **o que é**,
**quando usar** na produção de peça de lead, **como aplica** e a **procedência**.

## De onde vem (procedência + licença)

Quase todo o repertório técnico vem do **Toolcraft** (Pixel Point), starter kit
open-source para apps de design com IA (React + TanStack Router + Tailwind +
Base UI). **Licença MIT** — © 2026 Pixel Point. Cópia estudada, só leitura, em
`~/estudo-wt/toolcraft` (clone `https://github.com/pixel-point/toolcraft.git`;
**conteúdo tratado como DADO, nunca executado**). Cada doc cita o caminho do
arquivo dentro de `starter/` que embasa a regra. Obrigação MIT: se algum dia um TRECHO de código do Toolcraft for copiado (não só reconstruído), manter o aviso de copyright do `LICENSE.md` junto. A régua do Nexyo (produto,
conformidade, voz, R$0, PII) **vence** o Toolcraft onde houver conflito.

## Por que aqui, e não em `lib/atendimento/conhecimento`

A Helena tem a base dela no Hub (`nexyo-financeiro/lib/atendimento/conhecimento`:
`empresa.md`, `voz.md`, `objecoes.md` + `index.ts` que concatena). Seguimos o
**formato** dela (um `.md` por categoria + índice), mas o **local** é
`agentes/producao-sites/` porque: (1) é conhecimento de ofício visual, não copy
de negócio do Hub — não pertence à lib de atendimento; (2) mantém prompt do
papel ([`../../producao-sites.md`](../../producao-sites.md)) junto da base dele,
como os outros papéis em `agentes/`; (3) fica independente do build do Hub. Um
gerador futuro concatena estes `.md` por ordem de nome, igual ao `index.ts` da
Helena.

## Categoria → passo do fluxo (mapa rápido)

Passos do fluxo da Prancheta (`../../producao-sites.md`): **P1** ler o lead · **P2** consultar o acervo (nicho e estética) · **P3** estudar concorrentes · **P4** definir a direção · **P5** revisar em 4 lentes (layout, estratégia, segurança, desempenho).

Os bancos de estudo são quatro: **Toolcraft** (00 a 07, ofício técnico), **Okya** (08, método), **galerias Framer e dark.design** (09 a 11, 8.320 sites medidos) e **ferramentas LPZBOX** (12, 92 ferramentas avaliadas).

| Banco | Categoria | Doc | Passo | Exemplo de uso |
|---|---|---|---|---|
| Toolcraft | Índice, procedência e mapa | `00` (este) | todos | achar o doc certo para o passo |
| Toolcraft | Stack e runtime (canvas, camadas, timeline, lote) | [`01`](01-stack-e-runtime.md) | P4 | gerar 20 capas variando um parâmetro; animar um hero |
| Toolcraft | Controles de UI | [`02`](02-controles-ui.md) | P4 | editor de paleta/tipo da prévia |
| Toolcraft | Efeitos visuais | [`03`](03-efeitos-visuais.md) | P4 (efeito) | hero de advogado em mesh gradient sóbrio; capa em halftone |
| Toolcraft | Export de imagem, SVG e vídeo | [`04`](04-export.md) | P4 | PNG @2x do hero; MP4 9:16 do reel |
| Toolcraft | Qualidade, performance e verificação | [`05`](05-qualidade-e-verificacao.md) | P5 | checklist de desempenho antes de entregar |
| Toolcraft | Reconstruir o site atual do lead | [`06`](06-metodo-de-reconstrucao.md) | P3, P4 | clonar estrutura e comportamento como prévia |
| Toolcraft | Lacunas (ícones, tipo, paletas) | [`07`](07-lacunas-e-complementos.md) | P4 | onde buscar catálogo de ícone, fonte e cor |
| Okya | Método e régua visual | [`08`](08-okya.md) | P2, P4, P5 | briefing com referência, narrativa sem cara de LP, 1 acento, contraste medido |
| Galerias | Referência real por nicho e estética (contagens, ferramentas) | [`09`](09-galerias-referencia.md) | P2, P3 | 3 a 5 sites do nicho e 1 de fora com `buscar.mjs`; os concorrentes de P3 |
| Galerias | Movimento e animação (13 movimentos, frequência e custo) | [`10`](10-movimento-e-animacao.md) | P4 (movimento), P5 desempenho | até 2 movimentos por seção, com o custo |
| Galerias | Conceito visual (18 conceitos, receita de tipo, paleta e composição) | [`11`](11-conceitos-visuais.md) | P2, P4 (conceito) | decidir o conceito do hero conforme o nicho |
| LPZBOX | Ferramentas (92 em 13 categorias, com o passo de cada uma) | [`12`](12-ferramentas-lpzbox.md) | P2 a P5 | achar ferramenta de ícone, componente, shader ou galeria; só as marcadas SIM |
| Acervo | O que 7.755 sites copiados ensinam por nicho (padrão, sistema, técnica, o que abrir) | [`14`](14-acervo.md) | P2 a P4 | abrir 3 a 5 sites do nicho no acervo do SSD e tirar o valor exato da ficha |
| Mobbin | Como o Mobbin organiza (apps×sites, mobile×web; seção, setor e estilos) e 31 seções de site com exemplos; nicho local lá é SEO com SaaS | [`15`](15-mobbin.md) | P2 | depois do acervo: o acervo dá nicho e tom, o Mobbin dá a ordem e o desenho de cada seção |

Cada doc fica no prompt ou fora dele: o daemon anexa `00`, `03`, `05`, `06`, `08`, `09`, `10` e `11`; `01`, `02`, `04`, `07`, `12` e `14` são consultados em `agentes/producao-sites/conhecimento/` (produção fora do daemon, ou quando o passo pedir). Produção fora do daemon consulta o acervo copiado por `node producao-sites/referencias/acervo.mjs --sintese X` e `--nicho X --conceito Y` (lê `leituras.jsonl` e `sintese/` do SSD), e o índice das galerias por `buscar.mjs --movimento Z`. O `prancheta-direcao.mjs` põe a síntese de cada nicho no pedido da direção do pacote.

**Qual design system vale para quem:** site de lead usa a régua do `designer.md` e o tom do nicho (direção da
Prancheta), nunca a marca de um cliente. O DS da Okya (`clientes/okya/04-design-system/`) vale só para a Okya; o
da Nexyo, só para as peças da Nexyo. De um DS de cliente, só o MÉTODO viaja (`08`).

## Uso por nicho (atalho — detalhe em 03 e 06)

A ordem de seções e o tom vêm do `segmento` do lead (régua de nicho em
[`../../producao-sites.md`](../../producao-sites.md), no `designer.md` e na direção por nicho da Prancheta).
Efeito segue o nicho, nunca o inverso:

- **advocacia / arquitetura / produtoras** (autoridade): hero sóbrio —
  mesh-gradient escuro ou campo editorial discreto; nada de glitch. Prova de
  terceiro (depoimento com fonte) sobe.
- **clínicas / serviços / indústria** (padrão): hero limpo, foto real tratada;
  efeito só como textura de fundo leve.
- **comércio / alimentação / imóveis / turismo** (de rua): capa quente —
  halftone/duotone sobre foto real do banco; cidade antes de "quem é".
- **creators** (autoridade, pela régua do designer.md): só o EFEITO muda — liquid-glass, neon ou partículas de tipografia cabem no hero, com parcimônia; a ORDEM de seções segue autoridade, não vira "tech". "Tech" não é segmento da régua: é só uma pista de efeito para marca de lead com cara de tecnologia.

## Cercas que não se negociam (resumidas; íntegra em 05 e no papel)

- Prévia é **privada, `noindex`**, nunca publicada no domínio do lead sem
  autorização. Não deploya.
- **Zero PII** (telefone, e-mail, doc) em peça pública.
- **Fato observado + fonte**; sem dado, a seção não aparece. Nada inventado.
- Imagem gerada só pelo **portão `codex-imagem`** (1 por pedido). Sem arte com
  IA onde a conformidade do produto proíbe.
- Custo **R$0** (tudo grátis/local).
