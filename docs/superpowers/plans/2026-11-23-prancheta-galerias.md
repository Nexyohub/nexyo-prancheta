# Prancheta aprende as galerias Framer e dark.design — Plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Passos com `- [ ]`.

**Goal:** a Prancheta passa a conhecer TODOS os sites das galerias https://www.framer.com/community/gallery/ e
https://www.dark.design/, separados por categoria, estilo, movimento/animação, feature e conceito, com o aprendizado
documentado e anexado ao papel `producao-sites`.

**Architecture:** quatro etapas por galeria. (1) Extração dos metadados pela mesma API pública que a página usa
(Framer: `/creators/api/unified/resources/`; dark.design: payload RSC da home) + varredura de 1 GET no HTML público
de cada site (sinais técnicos de animação/feature) + estudo visual de uma amostra estratificada das miniaturas.
(2) Consolidação em contagens por categoria. (3) Docs `09`–`11` em `agentes/producao-sites/conhecimento/`.
(4) Anexo no `permissoes.json` + índice consultável em `agentes/producao-sites/referencias/`.

**Tech Stack:** Node 20 (`.mjs`, `node --test`), sem dependência nova. Visão por subagente Claude (Sonnet).

**Spec:** pedido da sessão coordenadora (local_1b51c315), 23/11/2026; números de hoje medidos por `medir.mjs`.

## Global Constraints

- Só dado público: sem login, paywall, captcha; respeita `robots.txt` de cada domínio; ≤ 1 pedido/s na API de cada
  galeria; varredura com no máx. 8 conexões, 1 GET por domínio, timeout 20 s; nada executável baixado.
- Não guardar HTML nem imagem de terceiros no repo: só metadado, URL e sinais extraídos.
- Capturas para visão: JPG 1440 px de largura, ≤ 12 por chamada.
- Anexo do daemon é caro (vai em todo pedido): cada `.md` novo anexado ≤ 12 KB; o índice completo fica fora do prompt.
- Marca de cliente não vira regra de lead; conformidade e régua do `designer.md` vencem a referência.
- pt-BR; commit `tipo(escopo): descrição`; revisão por modelo diferente do autor; integração na main só com o
  coordenador.

## Review Focus

- Site da galeria fora do ar, com redirect, 403 ou robots que proíbe → entra no índice com `sinais: null` e motivo, nunca some.
- Paginação que repete item → dedupe por `id`; contagem final = itens únicos.
- HTML gigante (> 3 MB) → lê só os primeiros 3 MB, marca `truncado`.
- Categoria nova que não existe no mapa de nichos → cai em `outros`, não quebra a consolidação.
- Anexo que estoura 12 KB → teste falha antes do daemon pagar o prompt.

## Arquivos

```
agentes/producao-sites/referencias/
  lib.mjs            normalizarFramer, normalizarDark, detectarSinais, consolidar
  coletar.mjs        CLI: framer|dark → dados/<fonte>.jsonl
  varrer.mjs         CLI: dados/*.jsonl → dados/sinais.jsonl
  amostra.mjs        CLI: escolhe a amostra visual → dados/amostra.json
  consolidar.mjs     CLI: → contagens.json, INDICE.md, por-nicho.md
  dados/             framer.jsonl, dark.jsonl, sinais.jsonl, visual.jsonl
agentes/producao-sites/conhecimento/
  09-galerias-referencia.md   como usar o índice, contagens, atalho por nicho, ferramentas avaliadas
  10-movimento-e-animacao.md  catálogo de movimentos com frequência, quando usar, sites-exemplo
  11-conceitos-visuais.md     catálogo de conceitos com definição, nicho, sites-exemplo
agentes/medir.mjs              mede sites/animações/conceitos do conhecimento (antes × depois)
agentes/test/referencias.test.mjs
```

## Interface comum

`Site = { fonte:'framer'|'dark', id, titulo, url, dominio, descricao, categoria, categorias[], estilos[], tags[],
midia:'video'|'image'|null, tint:{h,s,l}|null, publicado }`

`Sinais = { dominio, status, plataforma, libs[], movimentos[], features[], fontes[], truncado, erro|null }`

---

### Task 1: Coleta e normalização (etapa 1a)

**Files:** Create `referencias/lib.mjs` (normalizar*), `referencias/coletar.mjs`, `test/referencias.test.mjs`.

- [ ] Teste `normalizarFramer` com o item real "Quartis" (legal, estilo Elegant, imagem): `categoria==='legal'`,
  `estilos` = `['elegant']`, `dominio==='quartis.fr'`.
- [ ] Teste `normalizarDark` com item real "Basement": `categoria==='agency'`, `fonte==='dark'`.
- [ ] Teste dedupe: lista com id repetido → 1 item.
- [ ] Implementar; `coletar.mjs framer` pagina `limit=64&sort=recent&type=site` seguindo `pagination.next`
  (`after`+`page`), 1 s entre pedidos; `coletar.mjs dark` lê o RSC da home.
- [ ] Rodar as duas; conferir contagem contra a página (dark ≈ 246 visíveis).
- [ ] Commit `feat(prancheta): coleta as galerias Framer e dark.design`.

### Task 2: Varredura de sinais (etapa 1b)

**Files:** `lib.mjs` (`detectarSinais(html, url) -> Sinais`), `varrer.mjs`.

Dicionário fixo (regex sobre o HTML/CSS inline): plataforma (framer, webflow, next, wordpress, shopify, outros);
libs (gsap, scrolltrigger, lenis, locomotive, three, spline, rive, lottie, unicorn-studio, shadergradient,
framer-motion, swiper, barba); movimentos (entrada-ao-aparecer `data-framer-appear-id`, parallax, marquee/ticker,
scroll-suave, sticky-scroll, cursor-custom, texto-dividido, transicao-de-pagina, hover-3d, keyframes-css,
scroll-timeline-css, video-de-fundo, webgl-canvas); features (formulario, preco, faq, depoimento, logo-wall,
carrossel, mapa, blog/cms, loja, agendamento, modo-escuro, i18n).

- [ ] Teste com HTML sintético por sinal (um `it` por família) e um HTML sem nada → listas vazias.
- [ ] Teste robots: `Disallow: /` para `*` → não busca, `erro:'robots'`.
- [ ] Implementar e rodar em segundo plano (8 conexões); retoma do ponto onde parou (pula domínio já em `sinais.jsonl`).
- [ ] Commit `feat(prancheta): varre sinais de movimento e feature dos sites das galerias`.

### Task 3: Estudo visual da amostra (etapa 1c)

**Files:** `amostra.mjs`, `dados/visual.jsonl`.

- [ ] `amostra.mjs`: dark.design inteiro + Framer 6 por categoria (os primeiros do `sort=trending` da categoria),
  sem repetir domínio. Baixa a miniatura pública para a scratchpad (fora do repo) em JPG 1440 px.
- [ ] Subagentes Sonnet (≤ 6, lotes de 12 imagens) devolvem por site:
  `{id, conceitos[], composicao, tipografia, paleta, efeito_dominante, nota}` com vocabulário-base
  (editorial, bento, brutalista, minimal-suico, luxo-escuro, tech-neon, glass, gradiente-malha, 3d-objeto,
  foto-cheia, tipografia-gigante, grade-modular, colagem, retro, organico) e termo livre quando nada servir.
- [ ] Teste de schema do `visual.jsonl` (todo id existe no índice, `conceitos` não vazio).
- [ ] Commit `feat(prancheta): estudo visual da amostra das galerias`.

### Task 4: Consolidação e índice (etapa 2)

**Files:** `lib.mjs` (`consolidar(sites, sinais, visual) -> Contagens`), `consolidar.mjs`.

- [ ] Teste: 3 sites sintéticos → contagem por categoria, estilo, movimento, feature, conceito; categoria fora do
  mapa vai para `outros`.
- [ ] Mapa categoria da galeria → nicho da régua (advocacia=legal, arquitetura=architecture, clinicas=medical/
  health/beauty/wellness, alimentacao=food, imoveis=real-estate, turismo=hospitality/places, comercio=ecommerce/
  fashion, creators=portfolio/film/art, servicos=consulting/business/marketing/agency, tech=saas/software/ai/apps).
- [ ] Gerar `contagens.json`, `INDICE.md` (contagem por categoria e por estilo, sem listar 7 mil linhas) e
  `por-nicho.md` (por nicho: 8 sites-exemplo com estilo, movimento e conceito).
- [ ] Commit `feat(prancheta): índice e contagens das galerias`.

### Task 5: Documentação do aprendizado e ligação ao Prancheta (etapas 3 e 4)

**Files:** Create `conhecimento/09`, `10`, `11`; Modify `conhecimento/00-README.md`, `producao-sites.md`,
`permissoes.json` (anexos + 09, 10, 11), `test/permissoes.test.mjs`.

- [ ] Teste: os três anexos novos existem e cada um tem ≤ 12 KB; `producao-sites.md` cita `09`, `10`, `11`.
- [ ] `10`: um verbete por movimento = o que é, frequência medida (n e %), nicho onde cabe/não cabe, custo de
  performance, 3 sites-exemplo, receita curta. `11`: mesmo formato por conceito. `09`: fontes, contagens, atalho
  por nicho (de `por-nicho.md`, resumido), ferramentas da LPZBOX avaliadas (cat. 02 e as de motion/shader).
- [ ] `npm test` verde em `agentes/`.
- [ ] Commit `feat(prancheta): aprendizado das galerias anexado ao papel`.

### Task 6: Medição antes × depois

**Files:** `agentes/medir.mjs`.

Regras fixas (as mesmas nos dois momentos): **sites** = domínios distintos de site de referência no conhecimento
da Prancheta (docs + `referencias/dados`); **animações** = slugs distintos de efeito (`03`) + movimento (`10`);
**conceitos** = itens de regra/conceito (bullets e linhas de catálogo nos docs) + conceitos distintos do catálogo `11`.

- [ ] Rodar em `main` (antes) e na branch (depois); colar os dois resultados no relato.
- [ ] Revisão por Codex (`codex exec -s read-only`) ou Opus; aplicar; `extract-approach`.
