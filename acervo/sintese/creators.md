## creators — 1362 sites (amostra 195)

### Padrão do nicho
- Predomina o portfólio pessoal ou de estúdio (designer, diretor de arte, fotógrafo, cineasta, design engineer); o resto é agência de creators/UGC, coach, curso, loja de templates e artista (comediante, banda, autor).
- Conceitos na amostra: minimal-suico 38 de 195, editorial 34, video-hero 19, luxo-escuro 19, tipografia-gigante 14, produto-ui 12. No nicho inteiro: minimal-suico 302, editorial 225, video-hero 110, tipografia-gigante 102.
- Portfólio típico: nome ou frase curta no topo, lista de 3 a 8 trabalhos (muitas vezes numerados), serviços em 3 ou 4 itens, depoimentos, FAQ, contato. Menu de 2 a 5 itens, às vezes com o botão de contato já no menu ("Book me", "Let's Talk", "Inquire").
- Hero: título tipográfico sobre fundo liso ou vídeo de trabalho. Cerca de 61 de 195 citam vídeo como mídia dos projetos; vários portfólios são só vídeo ou foto sobre preto (`linuslovbacka.se`, `thsmedia.agency`).
- Prova social: lista de marcas/empregadores, depoimentos, números grandes logo abaixo do hero (`krolikowski-digital.com`, `creatorsdream.in`), nota do Google (`marioink.com`).
- Oferta/CTA: preço aberto aparece em cerca de 18 sites; FAQ em cerca de 24; processo em 3 a 6 passos nomeados em cerca de 14. Quem vende (freelancer, agência, curso) fecha com chamada para reunião ou formulário.
- A maioria dos sites foi feita em Framer (a ficha cita Framer em cerca de 156 de 195); Astro, Webflow e React/Next são minoria.

### Sistema visual recorrente
- Base escura: preto puro ou quase preto (#000, #050505, #0a0a0a, #121212, #141414) em cerca de 160 de 195. Segunda família: creme/bege/off-white (#f5f4f2, #faf5ea, #f7f6f2, #f2f2e9), em cerca de 49.
- Um único acento por site, forte e pontual: laranja (#fe5200, #ff4b1f, #f46c38), verde-limão (#82ff1f, #c7f02b, #ddff76, #eaffb3), vermelho (#ff0000, #ed1c24, #d52d29), azul elétrico (#0728c4, #1f5bff, #0066ff), roxo (#7c3aed, #aa00ff).
- Tipografia: Inter como apoio em cerca de 140 de 195; Geist e Geist Mono em cerca de 50; mono em rótulos em cerca de 77. Títulos em três famílias: serifa fina/itálica (EB Garamond, Cormorant, Instrument Serif, Romie), condensada em caixa-alta (Anton, Bebas Neue, Dharma Gothic) ou grotesca larga (DaxWide, Kiona, Rhode).
- Texto de título com letras espaçadas ou uma palavra por linha aparece em cerca de 19 sites.
- Forma: cantos retos (0px) em portfólio de vídeo e foto; raios de 8 a 24px em cartões; pílulas de 999px em botões; sombras quase ausentes ou em camadas muito suaves.
- Rótulos pequenos em caixa-alta com tracking largo (12px, .08em) contra título de 72px (`sannagranqvist.xyz`).

### Movimento e técnica que valem copiar
- Curva de saída forte e pouso suave, usada como padrão único do site: cubic-bezier(.16,1,.3,1) ou (.22,1,.36,1). Exemplos: `creatorsdream.in`, `cv.rocorgi.wang`, `tusaro.studio`.
- Curva com overshoot em CSS para efeito de carimbo ou borracha: (.3,1.5,.5,1), (.3,1.6,.5,1), (.34,1.56,.64,1). Exemplos: `seifrinat.com`, `chloeschumacher.com`, `omerusman.com`.
- Keyframes nomeados por função (draw, write, stampIn, shimmer, click-flash) para microinteração sem biblioteca. Exemplos: `nexvyn.dev`, `pukha.world`, `bikashh.in`.
- Dithering Bayer de entrada/saída como assinatura, com fontes pixel (Silkscreen, Departure Mono). Exemplo: `jhantorres.me`.
- View Transitions nativas (vt-in/vt-out) para abrir estudo de caso. Exemplos: `guruduttperi.com`, `harshshah.design`.
- Entrada com opacity 0, deslocamento curto (y 10 a 60) e blur(5 a 8px); três distâncias de y criam escala. Exemplos: `heygautam.com`, `karenhappuch.com`.
- Virada de página e metáfora de objeto em CSS puro (livro, folha de marcação). Exemplos: `danielwhite.uk`, `seifrinat.com`.
- Demonstração em vídeo curto de cada componente ou projeto no lugar de captura estática. Exemplos: `nav.supply`, `blankit.supply`, `brandthetics.com`.

### O que distingue os melhores
- Uma metáfora única que organiza o site inteiro: livro em sete capítulos (`danielwhite.uk`), folha de marcação com carimbos (`seifrinat.com`), terminal com janelas de editor (`chloeschumacher.com`).
- Cor própria por caso dentro de base neutra, em vez de uma paleta só: pastéis por projeto (`sujithsunny.com`), acento muda por projeto (`seifrinat.com`), cartão colorido por cliente (`annabhughes.com`).
- Fonte e paleta de cada case como assinatura do projeto (`guruduttperi.com`).
- A oferta explicada pela própria página: o título repete a frase trocando a palavra (`gentype.io`), a página de ferramenta de animação é a demonstração (`motion.page`).
- Qualificar o contato dentro da página: simulador de preço (`gramlab.io`), calculadora de estimativa (`regular.se`), frases reais de clientes na primeira pessoa (`theuncommonfounder.com`).

### Evitar
- De seis a mais de dez famílias tipográficas na mesma página (`andrewsbodega.com`, `ismailszn.com`, `vijayparthasarathy.com`, `nowandabout.com`).
- Volume pesado de mídia: 903 imagens (`dariusdan.com`), 548 (`hanielylima.com`), 51 vídeos (`brandthetics.com`).
- Título com letras separadas por espaço no HTML, que atrapalha leitor de tela e busca (`mind-pattern.com`, `beecer.com`).
- Tema padrão de biblioteca vazando (azul e vermelho do Bootstrap em `creatorsdream.in`) e portfólio que quase não mostra trabalho (`madebylalit.com`).
- Promessa numérica forte ou emoji em título (`gramlab.io`, `buzzinga.studio`).

### Para abrir primeiro
- `danielwhite.uk` portfólio como livro, virada de página em CSS puro.
- `seifrinat.com` folha de marcação, carimbo com overshoot, acento por projeto.
- `chloeschumacher.com` terminal e pixel contra grotesca limpa.
- `guruduttperi.com` view transitions, lightbox e fonte por case.
- `jhantorres.me` dithering Bayer e títulos entre parênteses.
- `nexvyn.dev` keyframes de desenho e escrita à mão.
- `regular.se` calculadora de estimativa e raios por variável.
- `sujithsunny.com` pastel por projeto sobre off-white.
- `thsmedia.agency` vídeo em grade, preto e cantos retos.
- `kerago.co` constelação 3D como navegação e chat embutido.
