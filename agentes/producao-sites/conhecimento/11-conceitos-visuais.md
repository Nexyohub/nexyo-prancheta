# 11 — Conceitos visuais (amostra)

n e % da **amostra de 430 sites** (`contagens.json`; 1 a 3 conceitos por site (1 site tem 4), soma passa de 100%); pende para tech: indício. Rec. = receita típica de tipo, paleta e composição (`referencias/dados/visual.jsonl`); a final vem da marca e do nicho (`designer.md`). Efeitos: `03`; movimentos: `10`. **Custo** = performance (LCP, peso, GPU): baixo, médio ou alto; alto pede fallback leve e medição (`05`).

### `minimal-suico` — Minimalismo suíço
**159 (37,0%).** Cabe: serviços, tech, creators, clínicas, arquitetura. Não: comércio e alimentação. Custo: baixo. Ex.: st33p.com, oval.earth, tome.app. Rec.: grotesca grande + mono pequena; preto, branco, cinza; vazio generoso.

### `produto-ui` — Produto em tela
**134 (31,2%).** Cabe: tech e SaaS (plataforma do lead só `ilustrativo`). Não: advocacia, alimentação, imóveis. Custo: médio (mockup em WebP). Ex.: thisiswahba.com, tome.app, gopidge.com. Rec.: sans + mono; preto, branco, 1 cor de CTA; título e 2 botões centrados, mockup embaixo.

### `tipografia-gigante` — Tipografia gigante
**105 (24,4%).** Cabe: produtoras, creators, portfólio, comércio de marca forte. Não: advocacia, clínica, nome longo. Custo: baixo (fonte display em subconjunto). Ex.: davidanthonychenault.com, nextgennow.canopyplanet.org, st33p.com. Rec.: grotesca bold ou condensada em caixa-alta, 1 a 3 linhas; preto, branco + 1 acento.

### `foto-cheia` — Foto em tela cheia
**96 (22,3%).** Cabe: turismo, imóveis, arquitetura, alimentação, clínicas, advocacia (só foto real). Não: sem foto boa (nunca rosto por IA). Custo: médio a alto (a imagem é o LCP: AVIF/WebP, `srcset`). Ex.: thenetworkstate.company, jschachterle.com, arocksworld.com. Rec.: overlay escuro 30–50%, serifa condensada ou sans leve branca.

### `editorial` — Editorial (cara de revista)
**82 (19,1%).** Cabe: advocacia, arquitetura, produtoras, creators, clínicas, imóveis de alto padrão. Não: varejo popular, tech de produto. Custo: baixo. Ex.: thenetworkstate.company, alxmurashko.com, oda.services. Rec.: serifa de alto contraste no título, sans no texto; preto, off-white, bege.

### `3d-objeto` — Objeto 3D
**73 (17,0%).** Cabe: tech, produto físico, produtoras. Não: autoridade, R$0 sem render pronto, nicho de rua. Custo: **alto** (WebGL em tempo real pesa em GPU e bateria; render pré-pronto em imagem ou vídeo curto custa médio: prefira-o). Ex.: aimpie.design, st33p.com, komandin.com. Rec.: display gigante atrás do objeto; fundo escuro, 1 cor viva.

### `luxo-escuro` — Luxo escuro
**60 (14,0%).** Cabe: arquitetura, advocacia, alto padrão, turismo premium. Não: clínica, alimentação popular, varejo jovem. Custo: médio (foto escura comprime mal). Ex.: aimpie.design, tome.app, arocksworld.com. Rec.: sans ou serifa em caixa-alta espaçada; preto, cinza, branco, bege ou dourado discreto.

### `tech-neon` — Tech neon
**60 (14,0%).** Cabe: tech, IA, evento. Não: nicho sério, varejo. Custo: médio a alto (blur e partículas em canvas custam GPU: brilho estático em CSS). Ex.: thisiswahba.com, seda.xyz, elapse.ai. Rec.: sans grande + mono; preto, branco, lilás, azul ou verde fósforo; contraste medido.

### `gradiente-malha` — Gradiente de malha
**55 (12,8%).** Cabe: tech, serviços, creators; fundo seguro de hero sóbrio (`mesh-gradient`, `03`). Não: foto como prova, cor infantil. Custo: baixo se estático (CSS ou imagem); **alto** se animado em shader (repinta a tela): estático por padrão. Ex.: seda.xyz, elapse.ai, onmi.io. Rec.: sans grande leve ou serifa; 2 cores próximas e grão.

### `grade-modular` — Grade modular
**52 (12,1%).** Cabe: creators, tech, serviços técnicos, arquitetura. Não: clínica, alimentação. Custo: baixo. Ex.: oval.earth, jschachterle.com, shawnlukas.com. Rec.: sans pequena + mono; grafite e branco, linhas finas.

### `brutalista` — Brutalista
**49 (11,4%).** Cabe: creators, produtoras, portfólio. Não: advocacia, clínica, imóveis. Custo: baixo. Ex.: davidanthonychenault.com, halodhimas.com, dokument.studio. Rec.: mono e grotesca em caixa-alta; preto, branco, 1 cor crua; sem sombra.

### `glass` — Vidro
**36 (8,4%).** Cabe: tech, creators, card de destaque. Não: texto longo, nicho sério. Custo: **alto** (`backdrop-filter` reprocessa o fundo a cada quadro e pesa no celular: 1 a 2 painéis pequenos, sem empilhar, fundo sólido de fallback). Ex.: gopidge.com, wope.com, framer.com. Rec.: sans bold; roxo/azul escuro ou branco; halo de cor; medir contraste.

### `video-hero` — Vídeo no hero
**36 (8,4%).** Cabe: produtoras, turismo, imóveis, hospitalidade (`video-de-fundo` do `10`). Não: sem vídeo real do lead, clínica, advocacia. Custo: **alto** (peso e decodificação disputam LCP e banda: poster de foto real, poucos MB, off em reduced-motion e economia de dados). Ex.: nextgennow.canopyplanet.org, timetorefokus.com, procreate.com. Rec.: sans leve ou condensada, título em canto; preto + 1 acento.

### `colagem` — Colagem
**33 (7,7%).** Cabe: creators, produtoras, comércio descolado. Não: advocacia, clínica, imóveis premium. Custo: médio (recortes com transparência: WebP, poucas camadas). Ex.: davidanthonychenault.com, nextgennow.canopyplanet.org, jschachterle.com. Rec.: bold e serifa itálica + mono; bege, preto, 1 cor forte.

### `retro` — Retrô
**31 (7,2%).** Cabe: alimentação, comércio, creators, evento. Não: autoridade, clínica. Custo: baixo (grão animado em canvas sobe a médio: ruído em PNG). Ex.: joinmita.com, kaisermann.me, rectangles.fm. Rec.: pixel font ou condensada bold; creme, preto, laranja, vermelho.

### `ilustracao` — Ilustração
**18 (4,2%).** Cabe: creators, serviços, educação, alimentação. Não: advocacia, imóveis premium; onde a conformidade proíbe arte gerada, só ilustração própria ou vetor. Custo: baixo em SVG; médio com Lottie ou raster grande. Ex.: aimpie.design, railway.com, heyvalentin.club. Rec.: serifa bold arredondada; azul-noite, rosa, amarelo, verde.

### `organico` — Orgânico
**17 (4,0%).** Cabe: clínicas (bem-estar), alimentação, turismo, imóveis acolhedores. Não: tech frio, autoridade jurídica. Custo: médio (texturas e fotos grandes: comprimir, lazy). Ex.: storytime.xyzal.com, theprincehouses.com, sewiapp.com. Rec.: serifa + sans arredondada; creme, sálvia, madeira, salmão.

### `bento` — Bento (grade de cards)
**16 (3,7%).** Cabe: tech, serviços com vários benefícios, produto. Não: história linear (autoridade). Custo: baixo a médio (cards com imagem somam: lazy, animar só 1). Ex.: vanderlanth.io, bonsai.fyi, 099.supply. Rec.: sans geométrica + mono; preto, grafite, branco + cores saturadas; 1 card maior.
