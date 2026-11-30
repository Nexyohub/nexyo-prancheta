# Acervo da Prancheta (SSD)

Esta pasta é exclusiva da Prancheta, o agente de produção de sites do Nexyo Hub. Decisão do dono, 25/11/2026: copiar o
código de todos os sites das galerias de referência (Framer, dark.design e designeer) e manter tudo documentado aqui,
fora do git.

**Uso interno de estudo.** Nada desta pasta vai para página de cliente: nem código, nem texto, nem imagem, nem logo. A
referência inspira o método (estrutura, ritmo, tipo, movimento), e a peça do lead é escrita do zero.

## Estado (fechado em 26/11/2026)

| Camada | Quantos | Onde |
|---|---|---|
| Domínios da lista | 8.162 | uma pasta por domínio em `sites/` |
| Código copiado | **7.756** sites (17 GB) | `sites/<d>/index.html` e `arquivos/` |
| Fora (motivo no manifesto) | 406: redirect para outro domínio 158, fora do ar 118, 404/410 108, 403/402 16, robots proíbe 4, 429 2 | `sites/<d>/manifesto.json` |
| Ficha (medida do código, sem IA) | 7.756 | `sites/<d>/ficha.*`, `fichas.jsonl` |
| Leitura por IA (Sonnet) | **7.755** válidas, 0 inválidas; falta `digitale-kmu.de` | `sites/<d>/leitura.*`, `leituras.jsonl` |
| Síntese por nicho | 11 nichos | `sintese/<nicho>.md` |
| Print 1440 e 390 | 352 sites; o resto fica para a máquina do Ronaldo | `sites/<d>/print-*.jpg` |
| Tudo junto num JSON | 8.162 entradas (7.756 com ficha, 7.755 com leitura) | `acervo.json` (19 MB) |

## Estrutura
- `sites/<dominio>/index.html`: o HTML público, como o servidor entregou.
- `sites/<dominio>/arquivos/`: todo o CSS e JS que o HTML carrega, mais o que esses arquivos importam (os chunks `.mjs`).
- `sites/<dominio>/manifesto.json`: URL, data, hash e tamanho de cada arquivo, os erros e a lista de mídia. Imagens,
  vídeos e fontes ficam só listados pela URL, sem download.
- `sites/<dominio>/ficha.json` e `ficha.md`: o que se extraiu do código:
  - seções;
  - cores e fontes;
  - tokens CSS;
  - animações: keyframes, durações, curvas e molas;
  - libs (só com evidência de uso).
- `sites/<dominio>/leitura.json` e `leitura.md`: a leitura por IA:
  - resumo e seções;
  - sistema e movimento;
  - técnica e o que aprender;
  - nichos e conceitos;
  - o que evitar.
- `fichas.jsonl` e `leituras.jsonl`: uma linha por site.
- `acervo.json`: manifesto, ficha, leitura e print de cada site, resumidos (gerado por `juntar-acervo.mjs`).
- `sintese/<nicho>.md`: o que cada nicho ensina. É o mesmo texto de `agentes/producao-sites/conhecimento/14-acervo.md`, e
  `sintese/<nicho>.jsonl` é a amostra que se usou.
- `lotes/NNN.txt`: os 99 lotes da última rodada de leitura (as anteriores foram consumidas).
- `espelhar.log.jsonl` e `prints.log.jsonl`: uma linha por site copiado ou printado.
- `para-o-ronaldo-manifestos.tgz` (31 MB): os manifestos, para tirar os prints que faltam fora do Mac. A instrução está
  em `~/estudo-wt/_coord/resultados/para-o-ronaldo.md`.

## O que o acervo ensina (resumo; detalhe no estudo)
- **Construtor:** a maioria é Framer. Por isso `react` aparece em 7.427 sites e `framer-motion` em 6.910.
- **Libs fora do Framer** (com evidência de URL, tag ou chamada):
  - Lenis 2.456, Lottie 539, Webflow 329;
  - three.js 325, GSAP 317, Barba 221;
  - Unicorn Studio 136, Rive 111, jQuery 85;
  - Swiper 48, Spline 44, ShaderGradient 28.
- **Padrões do Framer, que não são escolha do autor:**
  - curvas `[.25,.1,.35,1]` e `[.4,0,.1,1]`;
  - molas 100/10, 500/25 e 400/30;
  - fontes `Inter Placeholder` e `Fragment Mono`.

  O que distingue um site é o que foge disso.
- **Conceitos mais comuns:**

  | Conceito | Sites |
  |---|---|
  | `produto-ui` | 999 |
  | `editorial` | 966 |
  | `minimal-suico` | 835 |
  | `luxo-escuro` | 638 |
  | `video-hero` | 439 |

  Os raros (`glass` 32, `bento` 42, `gradiente-malha` 54) são onde dá para fugir do lugar-comum.
- **Nichos da Nexyo com amostra pequena:**

  | Nicho | Sites |
  |---|---|
  | `advocacia` | 102 |
  | `arquitetura` | 301 |
  | `alimentacao` | 326 |
  | `imoveis` | 344 |
  | `turismo` | 363 |

  Nesses, cada referência vale mais.

## Como a Prancheta usa
1. **Escolher a referência:** filtre `leituras.jsonl` por `nichos` e `conceitos`, depois leia o `leitura.md` dos
   candidatos.
2. **Tirar o valor exato:** curva, duração, mola, escala e raio saem do `ficha.md`, ou do CSS e JS em `arquivos/`.
3. **Ver como foi feito:** abra o código do site em `sites/<d>/`.
4. **Começar por nicho:** leia `sintese/<nicho>.md` antes de escolher.

## Como refazer
No repo nexyo-empresa, pasta `agentes/producao-sites/referencias/`:
```
node espelhar.mjs                       # copia (retoma de onde parou; respeita robots.txt)
node ficha.mjs --refazer --parte 1/3    # e 2/3, 3/3 em paralelo; depois `node ficha.mjs` junta o fichas.jsonl
node lotes.mjs                          # monta os lotes; a leitura segue LEITURA-PROMPT.md
node validar-leituras.mjs               # confere as leituras e gera leituras.jsonl
node capturar.mjs --paralelos 3 [--telas 1440]   # prints (retoma de onde parou)
node juntar-acervo.mjs /Volumes/PortableSSD/prancheta-acervo /Volumes/PortableSSD/prancheta-acervo/acervo.json
```
No Mac, use `NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection"`.
A lista de origem é `dados/indice.jsonl`.

## Histórico
| Data | O que |
|---|---|
| 25/11 | cópia do código (`espelhar.mjs`) e ficha de cada site |
| 25/11 | leitura por IA em lotes de 40 sites; 55 leituras com defeito de forma, corrigidas sem IA |
| 25/11 | prints pelo headless shell do Playwright, parados em 352 por decisão do dono |
| 26/11 | síntese de 11 nichos e libs por evidência: antes, spline, jQuery e Swiper eram marcados pela palavra solta do runtime do Framer |
| 26/11 | revisão do conselho (aprova com ressalvas); ressalvas corrigidas e fichas refeitas nos 7.756 sites |
| 26/11 | integrado na main do nexyo-empresa (2082ddc3); prints restantes repassados ao Ronaldo |

Estudo completo: `docs/estudos/2026-11-25-acervo-da-prancheta.md`.
Armadilhas: `docs/learnings/2026-11-25-espelhar-acervo-da-prancheta.md`.
Ambos ficam no repo nexyo-empresa.
