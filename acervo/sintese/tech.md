## tech — 2707 sites (amostra 209)

### Padrão do nicho
- Amostra dominada por landing de SaaS, consultoria/agência de IA e portfólio de designer. Rótulos de conceito no nicho: produto-ui 954, minimal-suico 244, tech-neon 198, luxo-escuro 170, editorial 161.
- Quase todos feitos em Framer (libs típicas: framer-motion, Lenis, Swiper, Spline). Páginas isoladas em Astro, Next, Svelte, Webflow e HTML próprio existem, mas são minoria.
- Ordem típica: menu enxuto com CTA fixo (Book a call, Demo, Log in) > hero com promessa curta > faixa de números ou logos > blocos de recurso/serviço > passos > depoimentos/casos > preço > FAQ > CTA final.
- Faixa de números ou prova logo após o hero: pelo menos 12 de 209 (gain.ai, lyrie.ai, sukrutitech.com, cirenew.com, hunar.ai, rhino.fi).
- Dor ou problema antes da solução: pelo menos 9 de 209 (bookpebble.co.uk, alaiso.ai, heyrosie.com, regreener.earth, salesledsites.com).
- Passos numerados de 3 a 5 para reduzir fricção: pelo menos 10 de 209 (banca.me, lumiinus.com, soundraw.io, xtrackr.app, wamo.io).
- Preço visível na página: pelo menos 8 de 209 (cabanaui.com, depth.website, wotnot.io, hey-steve.com, armanbusatlic.com).
- FAQ com perguntas de objeção (preço, contrato, migração) e comparativo contra alternativa (time interno, agência, ERP legado): recorrentes (closefuture.io, foundey.com, joindime.io, sfailabs.com).
- Prova social por logos de clientes, casos nomeados com métrica e depoimento com número antes/depois.

### Sistema visual recorrente
- Fundo quase preto (#0a0a0a a #1f1f1f, ou preto tingido: marrom #181715, verde #0d1d18, azul-noite #090d17) em cerca de metade da amostra; o restante é branco/off-white (#f4f4f0, #fafafa) ou creme (#f3eee3, #f6f1e3).
- Um único acento forte por site: laranja (#fb9826, #ff6200, #ff3c00), verde-limão (#ccff00, #d4fc5d, #bfdb39), roxo (#632bfc, #7522e8), azul (#0099ff, #2563eb), verde-água (#00c293, #06d6a0). Raramente mais de dois.
- Fontes: Inter quase universal como apoio; para títulos Satoshi, Switzer, General Sans, Geist, Manrope, Poppins, Instrument Sans. Mono para rótulos e números (Geist Mono, JetBrains Mono, Roboto Mono, Departure Mono).
- Par sans + serifa itálica de destaque aparece em pelo menos 10 sites (Instrument Serif, Redaction, PP Editorial New, Reckless, Season Serif).
- Forma: cartões de 8 a 24px (muito 12, 16, 20), botões e tags em pílula (999px), imagens e vídeos em cartão de 24 a 40px.
- Raio 0 com fundo escuro como variante sóbria: authenticinsurance.com, axem.dev, gain.ai, nxn.ai, com-wrks.com.
- Sombra: ou nenhuma (filete de 1px no lugar), ou camadas finas de baixa opacidade; brilho colorido difuso em tema escuro.

### Movimento e técnica que valem copiar
- Keyframes CSS nomeados e prefixados por seção (pv-, cmq-, si-), sem biblioteca: `rhino.fi`, `zenithia.pro`, `blok.so`.
- Marquee de logos ou stack em CSS puro (keyframe linear longo): `pentaclay.com`, `utkarshpandey.in`, `withfulcrum.com`.
- Entrada de assinatura em CSS: dithering Bayer (bayer-in/out), doodle-draw e write-on, troca de tema com revelação: `jhantorres.me`, `bimanshu.com`.
- Entrada curta com blur de 3px e deslocamento de 5px, ou fade-up com subida de 10px: `noxus.ai`, `banca.me`.
- Janela de app desenhada em HTML/CSS com sombra profunda no lugar de screenshot: `glyphsandgrids.com`.
- Produto demonstrado na própria página (construtor, calculadora, simulador, cursor): `allergeasy.com`, `getolympian.co`, `gramlab.io`, `framercursor.com`.
- Brilho por box-shadow colorido em camadas ou inset, em vez de imagem: `athar.sa`, `keepon.ai`, `healthelements.ai`.
- Tokens de raio, sombra e cor em variáveis CSS (tema claro/escuro por --bg/--fg): `coreframework.com`, `099.supply`, `ramx.in`.
- Transição entre páginas e brilho varrendo o texto por keyframe: `mohitsingh.cloud`, `craftvra.com`, `karolinahess.com`.

### O que distingue os melhores
- Paleta quente fora do azul/roxo de IA (marrom e oliva, creme e verde, verde-escuro e coral): `adaptapps.io`, `bestbyte.nl`, `closefuture.io`, `we-blimp.com`.
- Oferta com nome, prazo e porta de entrada barata (sprint de 2 semanas, piloto, scan): `koollab.agency`, `foundey.com`, `midu.design`.
- Prova própria em vez de afirmação: calculadora de resultado, simulador de preço, cursor que funciona: `getolympian.co`, `gramlab.io`, `framercursor.com`.
- Cor e forma da marca a serviço do tema: bege-oliva de película, texto cifrado como textura, cantos assimétricos: `moonvalley.com`, `tilt.technology`, `e-dostopen.si`.
- Fonte como argumento do produto, ou uma só curva de easing em todo o site: `github.com` (especimen), `patients.app`, `softwareintelligence.net`.

### Evitar
- Título com letras espaçadas caractere a caractere: sinalizado como ruim de ler e de acessibilidade em hey-steve.com, resolvehealthware.com, oxymotech.com, maistudio.ai.
- Páginas inchadas: 26 a 60 seções, centenas de imagens e animação contínua pesam (armanbusatlic.com, nexomic.com, rhino.fi).
- Mistura de seis ou sete famílias sem hierarquia (mason-wong.com, metasense.dev).
- Promessa numérica forte, emoji em título e texto de resultado financeiro sem lastro (gramlab.io, bulltradefinder.net).
- Acabamento solto: fonte demo, valor inválido de raio, título duplicado (quantumconsulting.ai, proximity.dev).

### Para abrir primeiro
- `heyrosie.com`: números, opções ruins, passos e preço numa venda curta e clara.
- `closefuture.io`: creme e verde-claro, comparativo e nove casos.
- `bestbyte.nl`: narrativa problema > diagnóstico > entregas, com verde-escuro e coral.
- `rhino.fi`: faixa de métricas e keyframes por seção.
- `jhantorres.me`: dithering Bayer, fontes pixel e títulos entre parênteses.
- `authenticinsurance.com`: preto quente, creme, serifa e raio 0 em cinco blocos.
- `moonvalley.com`: vídeo como corpo da página, bege-oliva e caixa alta condensada.
- `glyphsandgrids.com`: janela do app em CSS com sombra profunda.
- `foundey.com`: tabela comparativa e piloto de 2 semanas.
- `adaptapps.io`: marrom com oliva e métricas de horas poupadas.
