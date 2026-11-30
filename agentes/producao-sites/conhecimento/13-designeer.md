# 13 — Designeer (designeer.xyz): catálogo de ofício de interface

**Fonte (25/11/2026):** designeer.xyz, catálogo curado à mão. Extraído inteiro pela API pública (`/api/catalog`) e pelas 927 páginas `.md`, as duas liberadas no `robots.txt` e no `ai.txt` do site. Foram 927 de 927 páginas, sem erro:
- 731 listagens: inspiração 148, recursos 209, ferramentas 183 e portfólios 191;
- 183 *finds*, que são vídeos e imagens curtos de interação;
- 13 páginas institucionais.

O estudo visual cobriu os 180 portfólios que têm captura. Desses, 169 deram leitura válida; 11 vieram em branco ou sem conteúdo. Os prints internos do próprio site são 36 JPGs, de 15 páginas em 1440 e em 390, e ficam fora do git.

**Dados** (`referencias/dados/`):
- `designeer.jsonl`: os 191 portfólios no formato `Site`, o mesmo de `framer.jsonl` e `dark.jsonl`, com o campo extra `paleta` (hex);
- `designeer-catalogo.jsonl`: as 914 listagens e *finds*, com coleção, categoria, paleta, preço e relacionados;
- `visual-designeer.jsonl`: as 169 leituras, no formato de `visual.jsonl`, com a chave `designeer-<id>`.

Para refazer: `node referencias/designeer.mjs`, que respeita o robots e espera 400 ms entre pedidos.

**Direitos:** a obra listada é de quem a fez (licença do site). Aqui fica o método: medida, padrão e combinação. Texto, imagem, logo e nome dos portfólios nunca entram em página de cliente. A régua (`designer.md`) e a conformidade vencem este doc. Isto é insumo para a sua decisão, não tabela que decide.

## 1. O que os 169 portfólios mostram (conceitos do `11`)

A % é sobre 169. Cada leitura tem de 1 a 3 conceitos, então a soma passa de 100%. A amostra é de portfólio de design e engenharia, e por isso pende para o sóbrio: tome os números como indício.

| conceito | n | % | lição medida (de `visual-designeer.jsonl`) |
|---|---|---|---|
| `minimal-suico` | 102 | 60,4 | Lista ou tabela tipográfica (ano × projeto) em mono pequena, sem imagem, já passa autoridade. |
| `produto-ui` | 46 | 27,2 | Card central arredondado, título serifado e 2 botões (primário e secundário) organizam o hero num gesto só. |
| `editorial` | 45 | 26,6 | Meia frase em cinza claro cria hierarquia sem trocar fonte nem tamanho. |
| `grade-modular` | 28 | 16,6 | Mostrar a própria grade como planta técnica conta o ofício. |
| `luxo-escuro` | 21 | 12,4 | Uma palavra em itálico, na cor de acento, dentro da manchete serifada dá ar premium sem foto. |
| `tipografia-gigante` | 18 | 10,7 | Nome enorme numa cor de marca, com um brilho difuso no canto, resolve o hero sozinho. |
| `foto-cheia` | 17 | 10,1 | Título partido em duas metades que emolduram o retrato dá profundidade. |
| `colagem` | 17 | 10,1 | Polaroids e cards inclinados em leque esquentam uma página técnica. |
| `ilustracao` | 15 | 8,9 | Uma ilustração de tela cheia, com 1 cartão pequeno e 1 chamado, dá clima sem precisar de texto. |
| `tech-neon` | 12 | 7,1 | Um objeto de pontos à direita equilibra o texto à esquerda e diz "tecnologia" sem poluir. |
| `brutalista` | 11 | 6,5 | Título bicolor extra-bold sobre preto e rótulos em mono pequena. |
| `retro` | 10 | 5,9 | Uma tela de carregamento com cara de sistema antigo vira identidade. |
| `bento` | 9 | 5,3 | Grade de widgets reais (mapa, música, clima) mostra uma pessoa viva sem texto longo. |
| `3d-objeto`, `gradiente-malha` | 6 cada | 3,6 | Texto gigante quase da cor do fundo, com o objeto em relevo na frente: profundidade sem cor. |
| `organico` | 5 | 3,0 | |
| `glass` | 4 | 2,4 | |

**Princípios de composição tirados daí:**
1. **Um gesto por hero.** O hero tem um único recurso dominante: a lista tipográfica, o nome gigante, a foto partida ou o card central. Os outros recursos somem. É a régua "1 conceito, até 2 movimentos e 1 efeito por seção" vista na prática.
2. **Hierarquia por valor antes de tamanho.** Dois tons de cinza na mesma frase, ou um único itálico, ordenam a leitura sem uma segunda fonte.
3. **O trabalho aparece no primeiro scroll.** Cards de captura com tags curtas, logo abaixo do hero, valem mais que um parágrafo de apresentação.
4. **O detalhe humano entra pontual.** Um objeto pequeno ao lado da manchete, um adesivo ou um widget vivo humanizam um layout sóbrio. Use um só.
5. **Vazio é material.** Coluna estreita e muito respiro aparecem nos 60% minimalistas.

## 2. Paleta: medida em hex nas 914 peças

O Designeer extrai 5 cores de cada pôster ou captura. Classifiquei o fundo pela 1ª cor (luminosidade: claro acima de 80%, escuro abaixo de 35%) e contei os acentos saturados (saturação de 12% ou mais).

| coleção | com paleta | fundo claro | fundo escuro | só neutras | 1 acento | 2+ acentos | acentos mais comuns |
|---|---|---|---|---|---|---|---|
| portfólios | 180 | 121 (67%) | 52 (29%) | 72 (40%) | 70 (39%) | 38 (21%) | azul 49, laranja 36, vermelho 20 |
| inspiração | 145 | 111 (77%) | 34 (23%) | 61 (42%) | 51 (35%) | 33 (23%) | azul 44, laranja 26, vermelho 17 |
| recursos | 205 | 143 (70%) | 55 (27%) | 90 (44%) | 89 (43%) | 26 (13%) | azul 59, laranja 22, vermelho 20 |
| ferramentas | 181 | 111 (61%) | 63 (35%) | 60 (33%) | 82 (45%) | 39 (22%) | azul 68, laranja 30, vermelho 19 |
| *finds* | 183 | 123 (67%) | 45 (25%) | 53 (29%) | 71 (39%) | 59 (32%) | azul 56, laranja 41, vermelho 34 |

**O que isso ensina:**
- **Neutro + no máximo 1 acento** cobre de 74% a 87% das peças: em portfólios, 40% + 39%.
- **Fundo claro é o padrão.** O escuro fica entre 23% e 35% e se concentra em ferramenta e tech.
- **O acento é azul ou laranja.** Azul vale para confiança e técnica; laranja e vermelho, para calor e energia.
- **Mais cor aparece em interação**, não em página: os *finds* têm 32% com 2 ou mais acentos.

Para o lead, a cor vem da marca, porque o logo e o site atual mandam. Sem marca, um neutro com um acento coerente com o nicho é a aposta mais comprovada.

## 3. O próprio Designeer como sistema (medido no CSS computado, 25/11)

Vale como referência de **galeria, catálogo e portfólio com muitos itens** (cardápio, imóveis, obras, produtos):
- **Tokens:**
  - Escuro: fundo `#121212`, superfície `#1f1f22`, poço `#1b1b1e`; texto `#fafafa`, depois `#a8a8ad` e `#8b8b92`; linha `#ffffff14`; marca `#4d94ff`.
  - Claro: fundo `#ffffff`, texto `#18181b`, depois `#5d5d66`, linha `#00000012` e marca `#0066fa`.
  - O texto tem 3 níveis de tinta, sem cor nova.
- **Fontes:**
  - Funnel Sans no corpo: 13px/19,5, peso 400. Os rótulos usam 12px em peso 500.
  - Funnel Display no h1: 20 a 22px, peso 500, com tracking de -0,44px.
  - Geist Pixel aparece como detalhe mono.
  - São 3 famílias com papéis fixos.
- **Forma:**
  - Raios de 10 (controle), 14 (bandeja), 20 (tile) e 24 (folha), além da pílula de 999.
  - A borda é um anel de 1px (`inset 0 0 0 1px #ffffff14`), no lugar de sombra pesada.
  - A sombra só aparece no que flutua.
- **Layout:**
  - Barra lateral fixa de 208px (marca, frase de 1 linha, navegação com ícone, pastas e card de patrocínio rotativo).
  - Área principal até 100rem.
  - Herói curto e centrado: h1 de 1 linha e subtítulo de 2 linhas em cinza, com 36rem no máximo.
  - Depois vêm o filtro em pílulas ("Todos" ativo em azul cheio e "+N mais") e, à direita, a vista grade ou lista, o filtro por cor e a ordenação.
  - Abaixo, uma grade de 3 colunas em mosaico com 9,75px de espaço e tiles 16:10 de raio 20.
- **Detalhe:**
  - O item abre num painel lateral sobre a grade desfocada, sem trocar de página.
  - O painel traz categoria em pílula, descrição, números (visitas, saídas, data), a paleta em bolinhas e similares.
  - Embaixo ficam "Copiar" e "Visitar", sendo este o CTA azul cheio.
- **Movimento:**
  - `cubic-bezier(.215,.61,.355,1)` a 0,15s no hover.
  - Mola `(.3,1.12,.4,1)` e transformação de 0,38s na abertura.
  - A lista entra em 0,42s e sai em 0,3s, com 30ms de defasagem por item.
  - O pôster vira vídeo no hover do tile.
- **Celular (390):** a barra lateral vira dock inferior (reserva de 6rem) e a grade cai para 1 coluna.
- **Patrocínio rotulado:** "Sponsored" na linha do feed e no card lateral, nunca disfarçado.

**Para o site de cliente:** o padrão grade, filtro em pílula e detalhe em painel serve a quem tem inventário: cardápio, imóveis, portfólio de obra, catálogo. A densidade de 13px é de ferramenta. Site de cliente leigo pede corpo de 16px ou mais, alvo de toque de 44px e contraste medido (`designer.md`).

## 4. Movimento e microinteração (183 *finds*)

Tipos (um *find* pode ter vários):

| tipo | n |
|---|---|
| motion | 169 |
| interface | 21 |
| landing page | 16 |
| logo | 6 |
| ilustração | 6 |
| app | 4 |
| ícones, tipografia, branding | 3 cada |

Por mídia: 170 em vídeo e 13 em imagem.

Os temas recorrentes nas legendas, que viram vocabulário de movimento (`10`):
- carrossel com gesto;
- dispensar com graça (*dismiss*);
- carta holográfica ou em relevo ao mover o mouse;
- vidro líquido, inclusive feito só com CSS e filtro SVG;
- ASCII, *dither* e pixel art;
- botão com vida (carregar, adicionar à sacola);
- 404 ilustrada;
- *slider* tátil;
- rodapé com personagem;
- banner de cookie divertido;
- gráfico interativo.

Para lead, use **1 microinteração** que sirva à ação principal: o botão de WhatsApp com resposta tátil, o card de serviço que levanta no hover ou um contador que anima ao aparecer. Efeito de vitrine (holo, ASCII, shader) só entra em creator, produtora ou tech, com custo medido (`05`), e sempre desligado em `prefers-reduced-motion`.

## 5. Padrões por tipo de negócio (insumo, a decisão é sua)

- **Autoridade (advocacia, contabilidade, consultoria):**
  - `minimal-suico` ou `editorial`;
  - serifa no título, uma palavra em itálico e sans no texto;
  - neutros + 1 acento sóbrio (azul-petróleo ou vinho);
  - lista de áreas em tabela tipográfica no lugar de ícones.
- **Saúde e bem-estar:**
  - fundo claro, 1 acento suave;
  - card central com 2 botões (agendar e WhatsApp);
  - `organico` só se a marca for acolhedora.
- **Com inventário (imóveis, cardápio, loja, obra):**
  - o sistema do §3: grade de tiles com foto real, filtro em pílula e detalhe em painel;
  - a paleta sai da foto.
- **Creator, estúdio, produtora:**
  - `tipografia-gigante`, `colagem` ou `foto-cheia` partida;
  - 1 detalhe humano;
  - aqui cabe 1 microinteração de vitrine.
- **Tech e serviço digital:**
  - `produto-ui` ou `bento` de widgets reais;
  - fundo escuro só se a marca pedir;
  - acento azul.
- **Comércio local e alimentação:**
  - fundo claro, 1 acento quente (laranja ou vermelho) e foto real cheia;
  - nada de neon nem de vidro.

## 6. Recursos sem custo para a peça (só os marcados Free no catálogo)

- **Fontes:**
  - Fontshare (uso comercial grátis);
  - Fontsource (auto-hospedar);
  - Velvetyne (livre, experimental);
  - Departure Mono (pixel mono, só em detalhe).
- **Cor e contraste:** APCA, OKLCH, Huetone e Color.review.
- **Tipo fluido:** Utopia (`clamp`).
- **Movimento:**
  - GSAP e Lottie (grátis);
  - Motion e Three.js (custo alto, ver `05`);
  - Devouring Details e Easing Wizard para estudar.

A lista completa, com preço, está em `designeer-catalogo.jsonl` (`colecao: "resources"`). Nada pago sem aprovação.

## 7. Como entra no agente

Fica fora do anexo: o prompt está no teto de `agentes/lib.mjs`, com pouco mais de 1,8 mil caracteres livres. A Prancheta consulta este doc quando o passo pedir, como faz com o `12`.

Há três formas de plugar, todas a cargo de quem integra:
1. **Referências no sorteio da Prancheta:**
   - acrescente `...lerJsonl(join(DADOS, "designeer.jsonl"))` à lista de `sites` em `referencias/consolidar.mjs` (linha 117);
   - de dentro de `referencias/`, rode `node consolidar.mjs --visual 'dados/visual*.jsonl'`, que junta as leituras da F2 e estas;
   - depois, na raiz do repo, `node scripts/empacotar-referencias.mjs`.

   Testado numa cópia em 25/11: deu 8.511 sites e 599 leituras visuais (430 + 169), sem nenhuma descartada. Os portfólios se dividem em 186 no nicho `creators` e 5 estúdios em `servicos`. Com isso, `escolherReferencias` passa a vê-los sem mudar código.
2. **Este doc no prompt:**
   - incluir `producao-sites/conhecimento/13-designeer.md` em `anexos` de `permissoes.json` só cabe se o teto subir ou se outro anexo encolher;
   - até lá, citar o `13` na lista "consulta quando o passo pedir" de `producao-sites.md`.
3. **Consulta direta:**
   ```
   grep '"colecao":"portfolios"' referencias/dados/designeer-catalogo.jsonl
   ```
   Ou filtre `visual-designeer.jsonl` por conceito.
