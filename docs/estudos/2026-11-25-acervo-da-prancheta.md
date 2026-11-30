# Acervo da Prancheta: código, ficha e leitura de 7.756 sites de referência (25/11/2026)

**Pedido do dono:** "o correto seria extrair todas as peças por completo, todo o código e manter internamente documentado", "copiar todos direto e manter tudo organizado no SSD externo dentro de uma pasta exclusiva do agente Prancheta" e, depois, "finalize TODA a extração".

**Uso:** só estudo interno da Prancheta. Nada da pasta vai para página de cliente: nem imagem, nem logo, nem texto.

## O que foi extraído

| Camada | O que é | Quantos |
|---|---|---|
| Código | HTML da página inicial, mais todo CSS e JS que ela carrega (chunks `.mjs` inclusive), com manifesto de URL, hash e tamanho | **7.756** de 8.162 domínios das 3 galerias (17,9 GB) |
| Ficha | Medida do código, sem IA. Estrutura (títulos e menu), cores, fontes, `@font-face`, tokens CSS, quebras, raios, sombras, movimento (keyframes, durações, curvas CSS e do Framer Motion, molas, estado inicial das entradas) e libs | uma por site copiado |
| Leitura | Leitura por IA (Sonnet), com resumo, tipo de site, seções e função de cada uma, sistema (cor, tipografia, forma), movimento, técnica, o que aprender, nichos, conceitos e o que evitar. Esquema validado por `validar-leituras.mjs` | **7.755**, 0 inválidas (falta 1: `digitale-kmu.de`) |
| Print | 1440×900 e 390×844 (celular), JPG | 352 sites; o resto fica para depois (decisão do dono: o que importa é código, documentação e aprendizado) |
| Síntese | O que cada nicho ensina: padrão, sistema visual, técnica com exemplo, o que distingue os melhores, o que evitar e o que abrir primeiro | 11 nichos, em `agentes/producao-sites/conhecimento/14-acervo.md` |

Ficaram fora 406 domínios (8.162 − 7.756). A causa de cada um está no manifesto:

| Motivo | Sites |
|---|---|
| Redirect para outro domínio | 158 |
| Site fora do ar (robots.txt não responde, em 3 passadas) | 118 |
| 404 ou 410 | 108 |
| 403 ou 402 | 16 |
| robots.txt proíbe | 4 |
| 429 (limite de pedidos) | 2 |

## Onde está

```
/Volumes/PortableSSD/prancheta-acervo/
  LEIA-ME.md                 regras de uso
  sites/<dominio>/
    index.html, arquivos/    o código copiado
    manifesto.json           URL, hash, tamanho e erro de cada arquivo
    ficha.json, ficha.md     a medida do código
    leitura.json, leitura.md a leitura por IA
    print-1440.jpg, print-390.jpg
  fichas.jsonl, leituras.jsonl   tudo junto, uma linha por site
  espelhar.log.jsonl, prints.log.jsonl
  lotes/NNN.txt              lotes de 40 sites para os agentes de leitura
```

Os scripts ficam em `agentes/producao-sites/referencias/`:

| Script | Faz |
|---|---|
| `espelhar.mjs` | copia, retoma de onde parou e refaz erro transitório com `--refazer-erros` |
| `ficha.mjs` | mede o código |
| `capturar.mjs` | tira os prints |
| `lotes.mjs` + `LEITURA-PROMPT.md` | briefing dos agentes de leitura |
| `validar-leituras.mjs` | confere o esquema das leituras |
| `juntar-acervo.mjs` | junta tudo num JSON |
| `acervo.mjs` | consulta o acervo: `--sintese <nicho>` e `--nicho X --conceito Y` (sites com o caminho da leitura e da ficha) |

## Achados principais (7.755 leituras e fichas)

- **Conceitos mais frequentes:**

  | Conceito | Sites |
  |---|---|
  | `produto-ui` | 999 |
  | `editorial` | 966 |
  | `minimal-suico` | 835 |
  | `luxo-escuro` | 638 |
  | `video-hero` | 439 |
  | `foto-cheia` | 384 |
  | `tipografia-gigante` | 328 |
  | `organico` | 322 |
  | `tech-neon` | 241 |

  Raros: `glass` (32), `bento` (42), `gradiente-malha` (54), `3d-objeto` (65) e `retro` (69). Quem quiser fugir do lugar-comum de galeria tem espaço nesses.
- **Nichos:**
  - Dominam `servicos` (3.777) e `tech` (2.707); depois `creators` (1.362), `comercio` (715), `clinicas` (676) e `produtoras` (635). Um site pode estar em mais de um nicho.
  - Os nichos da Nexyo têm amostra pequena: `advocacia` (102), `arquitetura` (301), `imoveis` (344), `alimentacao` (326) e `turismo` (363). Para esses, cada referência vale mais.
  - Exemplo do que a síntese tira (advocacia): serifa no título com sans no corpo em cerca de 45 de 102; azul-marinho com dourado é o código esperado, e verde-escuro com creme é a alternativa que cresce; o CTA dominante é a primeira consulta.
- **Construtor:** a maioria é Framer. Isso puxa `react` para 7.427 e `framer-motion` para 6.910 de 7.756 sites.
- **Valores que todo site Framer traz e que não são escolha de design** (não copie como se fossem decisão do autor):
  - as curvas `[.25,.1,.35,1]` e `[.4,0,.1,1]`;
  - as molas `stiffness 100/damping 10`, `500/25` e `400/30`;
  - as fontes `Inter Placeholder` e `Fragment Mono`.

  O que distingue um site é o que foge disso. A leitura tenta separar, mas a ficha guarda tudo.
- **Fontes que aparecem além do Inter:** DM Sans, Geist, Satoshi, Manrope e Poppins.
- **Libs fora do Framer:**

  | Lib | Sites |
  |---|---|
  | Lenis (scroll suave) | 2.456 |
  | Lottie | 539 |
  | Webflow | 329 |
  | three.js | 325 |
  | GSAP | 317 |
  | Barba | 221 |
  | Unicorn Studio | 136 |
  | Rive | 111 |
  | jQuery | 85 |
  | Swiper | 48 |
  | Spline | 44 |
  | ShaderGradient | 28 |

- **Libs exigem evidência de uso, não a palavra solta.** A primeira versão da ficha marcava spline em 3.534 sites, jQuery em 1.634 e Swiper em 1.314, tudo por strings do runtime do Framer (`</spline-viewer>` num embed, por exemplo). Com as regex presas a URL, tag ou chamada (inclusive o nome com versão e hash, `jquery-3.5.1.min.<hash>.js`), os números caíram para 44, 85 e 48. Dos 329 sites Webflow, 46 carregam jQuery; nos outros 283 a palavra não aparece nem no HTML nem no manifesto. Teste em `agentes/test/ficha.test.mjs`.

## Como a Prancheta usa isso agora

1. **Escolher referência por nicho e conceito:**
   - Filtre `leituras.jsonl` por `nichos` e `conceitos`.
   - Leia o `leitura.md` dos candidatos e abra o `print-1440.jpg`.
   - Isso substitui "ver o link". O link pode sair do ar, e a cópia fica.
2. **Tirar o valor exato:**
   - A curva, a duração, a mola, a escala tipográfica e o raio saem do `ficha.md` do site.
   - Se precisar de mais, saem do CSS e JS em `arquivos/`.
   - É assim que a leitura cita `cubic-bezier(...)` e `600ms` sem inventar.
3. **Ver como foi feito:**
   - O código do site está inteiro em `sites/<d>/`.
   - Para entender uma técnica (scroll com Lenis, entrada com estado inicial, `@font-face` variável), abra o arquivo.
4. **Como chega à Prancheta (26/11):**
   - a direção por nicho do pacote (`prancheta-direcao.mjs`) leva no pedido a síntese do acervo de 9 dos 12 nichos (`construtoras`, `industria` e `locais` não têm síntese);
   - o prompt do papel manda usar `acervo.mjs` no passo 2;
   - o subagente `nexyo-prancheta` e o bot Prancheta do Orca trabalham com o mesmo papel.
5. **O que não entra:** texto, imagem, logo e marca do site em página de cliente. A Prancheta aprende a técnica, não copia a peça.

## Estado

Fechado em 26/11/2026:

- **Cópia:** 7.756 sites (17,9 GB).
- **Fichas:** 7.756, refeitas com as regex de libs corrigidas. Para paralelizar, use `node ficha.mjs --refazer --parte k/n` e depois `node ficha.mjs` para juntar.
- **Leituras:** 7.755 válidas; falta `digitale-kmu.de`. 55 vieram com defeito de forma (`base` ausente, seções fora do esquema) e foram corrigidas sem IA. Em 18 delas, as seções foram refeitas a partir dos títulos h1 e h2 da ficha.
- **Síntese:** 11 nichos em `conhecimento/14-acervo.md`, com cópia em `sintese/` no SSD.
- **Prints:** 352 sites, parados por decisão do dono. Para retomar: `node capturar.mjs --paralelos 3`.

## Armadilhas desta extração

Detalhe em `docs/learnings/2026-11-25-espelhar-acervo-da-prancheta.md`.

1. **O Node no Mac tenta IPv6 e estoura o tempo.** Use `NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection"`. O sintoma é todo `robots.txt` dar timeout enquanto o `curl` responde em 1 s.
2. **Corpo de resposta não lido prende o socket.** Todo `Response` descartado leva `body.cancel()`.
3. **O parse de JS grande bloqueia o processo.** Sob load 30, timer de 30 s não basta, então o tempo limite subiu para 90 s.
4. **O `--screenshot` da linha de comando do Chrome nunca termina em site Framer sob carga.** Ele espera o load. Use o `chrome-headless-shell` do Playwright e `Page.captureScreenshot` via CDP, 2,5 s depois do load ou no máximo 20 s.
