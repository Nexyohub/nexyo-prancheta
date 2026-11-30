# 14 — Acervo da Prancheta: o que 7.755 sites de referência ensinam, por nicho

Síntese das leituras por IA do acervo em `/Volumes/PortableSSD/prancheta-acervo/` (código copiado, ficha medida e leitura de cada site; estudo em `docs/estudos/2026-11-25-acervo-da-prancheta.md`). Cada nicho foi sintetizado por um agente a partir de uma amostra de até 220 leituras (todas, quando o nicho tem menos). Contagens "em X de M" são sobre a amostra.

**Como usar (P2 a P4):**
1. Leia a seção do nicho do lead.
2. Abra 3 a 5 domínios de "Para abrir primeiro" em `sites/<dominio>/leitura.md` e `ficha.md`.
3. Valor exato (curva, duração, fonte, raio) sai do `ficha.md`. Técnica sai do código em `arquivos/`.
4. Nada do site (texto, imagem, logo, marca) entra em página de cliente. Aprende-se a técnica, não se copia a peça.

**Não é escolha de design:** as curvas `[.25,.1,.35,1]` e `[.4,0,.1,1]`, as molas 100/10, 500/25 e 400/30 e as fontes Inter Placeholder e Fragment Mono vêm do runtime do Framer.

Ordem: primeiro os nichos de cliente da Nexyo, depois os demais.

## advocacia — 102 sites (amostra 102)

Conceitos marcados pela IA: editorial 24, luxo-escuro 13, minimal-suico 10, produto-ui 10, video-hero 2, organico 1, brutalista 1. Cerca de 15 sites são SaaS jurídico e cerca de 10 são consultorias ou serviços vizinhos; o resto é escritório. Contagens abaixo são aproximadas, feitas a mão sobre as leituras.

### Padrão do nicho
- Quase tudo é Framer. Página curta de escritório: hero, áreas de atuação em lista curta (4 a 9 itens), diferenciais ou números, equipe/sobre, prova, FAQ, notícias ou artigos, contato.
- Áreas de atuação logo após o hero, como lista e não como texto corrido: cerca de 30 de 102 (`anwaelte-as.de`, `farahslegal.com.au`, `raa.adv.br`, `talaw.co.kr`).
- Processo em 3 a 6 etapas numeradas para reduzir a incerteza de contratar: cerca de 14 de 102 (`advocaciababler.com`, `bouyrie-avocat.fr`, `ramsamy-avocat.fr`, `tedaldi-avocat.fr`).
- FAQ de objeções de leigo perto do fim: cerca de 15 de 102. Honorários visíveis (menu, página ou tabela de preço): `jezabel-lefevre.fr`, `reynouard-avocat.fr`, `cpsbk16.ru`, `usar.services`.
- CTA dominante é consulta ou primeira conversa gratuita, por telefone, agendamento ou formulário, repetido no menu (cerca de 10 de 102: `activelegal.co.nz`, `quillier-avocat.com`, `therudolphfirm.com`).
- Prova social por prêmio, número, depoimento, imprensa ou notícia de vitória (`33chambers.co.uk`, `raa.adv.br`, `rosecourtchambers.com`, `moritzlegal.com`). Poucas fotos; muitos sites vivem de tipografia e cor.
- Hero de vídeo é raro (2 de 102, `aotoenovak.com`, `moritzlegal.com`). SaaS jurídico segue outra ordem: dor, produto, segurança, prova, preço, FAQ (`reallaw.ai`, `billables.ai`).

### Sistema visual recorrente
- Serifa nos títulos com sans no corpo: cerca de 45 de 102. Nomeadas mais de uma vez: EB Garamond, Cormorant Garamond, Marcellus, Libre Caslon, Frank Ruhl Libre, Playfair Display, DM Serif Display, Source Serif 4, Libre Baskerville. Corpo quase sempre Inter ou Satoshi, às vezes Manrope e DM Sans.
- Azul-marinho (#0b2538 a #132030, #0d1c29) com dourado (#b99e5a, #c5a788, #c7ac65): cerca de 22 de 102. É o código esperado do nicho.
- Alternativa que cresce: verde-escuro (#153e35, #18211b, #16231b, #132415, #004a35) com creme ou bege (#f4f1ee a #f9f5eb), cerca de 14 de 102. Também aparecem bordô `kyriakoulaw.gr`, vinho `muronilex.it`, roxo-escuro `cytlaw.com`, marrom `brunellifalcao.com.br`.
- Fundo claro e quente (creme, bege, off-white) é mais comum que branco puro. Escuro quando é luxo (azul-noite #010a15 a #0e2c35, quase preto #1c1c1c).
- Um único acento: dourado, laranja (#ff551a), âmbar (#eaa700), vermelho (#cf413c), amarelo (#ffc400).
- Forma: cantos retos ou raio mínimo em escritórios tradicionais (0 a 10px); raios de 12 a 40px e pílula 999px nos mais modernos e nos SaaS. Sombras ausentes ou muito suaves.
- Tracking largo em caixa-alta nos títulos de seção, como assinatura sóbria: `lexpolitica.com`, `hills-group.cz`, `wishnowlegal.com`, `guillardarbitration.com`.

### Movimento e técnica que valem copiar
- Uma só curva de easing repetida no site inteiro, que dá identidade ao movimento: `kanzleikoschel.de` ([.16,1,.3,1], 46 usos), `lexpolitica.com` ([.075,.82,.165,1], 67 usos), `theshark.law`.
- Wipe e entradas por keyframes CSS próprios, com mola alta: `bclegal.com.au`.
- Marquee de depoimentos em duas faixas opostas, em CSS keyframes (60s): `opensphere.ai`, `avvoka.com`.
- Demonstrar o produto com grafo animado em keyframes (aparecer, desenhar, fluir), sem vídeo: `zeno.law`; sequência de animação para um método em três passos: `lexmindia.com.br`.
- Título em linhas partidas com pesos diferentes, hierarquia sem imagem: `braxtonlegal.com`; serifa só nas palavras de ênfase de um título sans: `aotoenovak.com`, `bclegal.com.au`.
- Sombra dura deslocada na cor de acento ou do fundo, em cartões e botões: `energendigital.com`, `reynouard-avocat.fr`.
- Contadores e métricas grandes logo após o hero: `contraktor.com.br`, `oasislegalservices.org`, `cpsbk16.ru`.
- Paleta de uma cor em escala completa de tokens (12 degraus) e linha SVG que se desenha (keyframes dash): `hermineia.fr`, `lexpolitica.com`.

### O que distingue os melhores
- Sair do azul com dourado: serifa editorial sobre roxo-escuro e lilás em `cytlaw.com`; creme, verde-floresta e vinho com mistura de serifas em `muronilex.it`; bordô e creme em `kyriakoulaw.gr`.
- Cor viva contida num layout sóbrio: pontos rosa, laranja, amarelo e turquesa sobre creme em `ingram.legal`; verde-limão em `parley.so`.
- Preço e transparência como argumento: tabela de preços, mensalidade ou divisão IA/advogado que explica o preço em `moritzlegal.com`, `usar.services`, `cpsbk16.ru`.
- Ferramenta como isca de lead: calculadora em `nassehlaw.com` e em `zwrot.sankcjakredytowa.pl`; bot gratuito em `cpsbk16.ru`.
- Quadro com e sem assessoria em duas colunas (`souzaribeirohub.com`) e menu por público ou por etapa do trabalho em vez de por serviço (`brunellifalcao.com.br`, `glade.ai`, `kadmoeferreira.com`).

### Evitar
- Azul-marinho, dourado e serifa por reflexo: cerca de um quinto da amostra, indistinguíveis entre si.
- Mais de quatro famílias de fonte na mesma página: `cpsbk16.ru`, `opensphere.ai`, `danielchunglegal.com`, `rosecourtchambers.com`, `valoryz.ca`.
- Página longa demais (18 a 22 seções, centenas de ícones SVG ou links) que dilui o CTA: `injuredcases.com`, `reallaw.ai`.
- Resíduo de template: variável de texto não resolvida visível em `anwaelte-as.de`; fonte em versão trial em `mavenadvocacy.com`.
- Pouco conteúdo e poucas imagens num escritório de várias áreas, sem prova nem equipe: `ravishahlawnj.com`.

### Para abrir primeiro
- `kanzleikoschel.de`: azul-marinho e bege com uma única curva de entrada em todo o site.
- `lexpolitica.com`: verde-floresta e creme, tracking largo, curva forte repetida, linha SVG animada.
- `bclegal.com.au`: serifa Gambetta sobre sans geométrica, wipes em keyframes.
- `zeno.law`: bege sobre quase preto, grafo animado em CSS para mostrar o produto.
- `cytlaw.com`: roxo-escuro, lilás e serifa editorial, fora do código do nicho.
- `muronilex.it`: creme, verde e vinho, mistura de serifas.
- `theshark.law`: landing de advogado único, Marcellus com dourado sobre azul-petróleo, entregas em lista curta.
- `ingram.legal`: serifa Fraunces e pontos de cor viva sobre creme.
- `braxtonlegal.com`: títulos em linhas partidas, bege e vermelho, poucas fotos.
- `reallaw.ai`: SaaS longo organizado por objeção, planos e comparativo (para ver o que cortar).

## arquitetura — 301 sites (amostra 151)

Conceitos no nicho (301): minimal-suico 104, editorial 63, foto-cheia 55, luxo-escuro 27, video-hero 14, grade-modular 13, organico 11, tipografia-gigante 8. Quase tudo é feito em Framer.

### Padrão do nicho
- Home curta e orientada a imagem: hero com foto ou vídeo grande, projetos em destaque, serviços, processo, prova, contato. Vários sites são só lista de projetos com nome e local (`birdseyevt.com`, `microclimat.ca`).
- Menu de 3 a 5 itens (Projetos, Estúdio/Sobre, Contato) em cerca de 20 leituras; menus longos aparecem só em empresas de obra.
- Projeto vem antes de serviço nos escritórios de arquitetura e interiores (`homeluxmonaco.mc`, `andresafellarquitetura.com.br`).
- Processo numerado em 4 ou 5 etapas, em cerca de 17 de 151 (`estudiotramar.com`, `quantumbuildconstruction.com.au`, `lmrivegauche.com`).
- Prova social: depoimentos em cerca de 21 de 151, FAQ em 16, faixa de 3 a 4 números logo após o hero em 11 (`bootcivil.com`, `rpmasiello.com`, `sterlinglegacyhomes.com`).
- Construtoras e reformas são mais longas e vendem com FAQ, garantia, antes e depois e certificações; portfólios de estúdio são quase sem texto.
- CTA único e discreto: "falar com a gente", orçamento ou consulta grátis, geralmente no menu e no rodapé (`aldoconsulting.com`, `dtec.eng.br`).

### Sistema visual recorrente
- Duas famílias dominam: preto e branco puros com cinzas (`kogaa.eu`, `regaliris.com`, `kananmodi.in`) e terrosos quentes, creme/bege/areia com marrom, vinho ou verde-petróleo (`d-k.studio`, `hidden-gallery.co.uk`, `dollandco.co`).
- Bege ou creme em cerca de 55 leituras. Fundos recorrentes: #f5f2dc, #f1ede4, #efeadd, #e8e3df; texto quase preto (#181818 a #202020).
- Um único acento por site, usado em um ponto: verde-limão (`martinez-architects.com`, `joaopaulopaisagismo.com.br`), laranja (`p8studio.de`), vermelho (`gc-architects.com`, `schiffersams.at`), bronze/cobre (`kydanbuilt.ca`, `porfanmetalwork.co.uk`), amarelo (`piramitmuhendislik.com.tr`).
- Tipografia: Inter/Inter Display como base de apoio quase universal (131 de 151 fichas citam Inter); a identidade vem de um título serifado fino (Newsreader, Baskervville, Instrument Serif, Crimson Text, Playfair, EB Garamond, Bodoni Moda) ou de uma grotesca de estúdio (Switzer, General Sans, Neue Montreal, Monument Grotesk, Suisse).
- Rótulos pequenos em mono, às vezes entre parênteses ou em caixa alta (`103-studio.com`, `proyecto-raiz.com`).
- Forma: cantos retos (raio 0) em escritórios; raio de 40px em cartões e imagens e pílulas 999px em botões onde há mistura (`fabelarkitektur.se`, `d-k.studio`). Sombra quase ausente.

### Movimento e técnica que valem copiar
- Rolagem suave com Lenis, em cerca de 60 de 151: `dollandco.co`, `proyecto-raiz.com`, `studiohands.co`.
- Transição de página por máscara ou Barba, com 1050ms e curva (0.76,0,0.24,1): `rpmasiello.com`, `parenzohomes.com`, `casa-luce.fr`.
- Sublinhado de link que sai e entra no hover, 800ms, keyframes próprios: `einsgesamtleistungen.ch`.
- Uma só curva repetida no site inteiro para dar coerência ([.12,.23,.5,1] ou (.26,1,.48,1)): `sweet-tech.ca`, `jessicamillearchitecte.com`, `xn--zauberflte-pfffikon-swb68a.ch`.
- Marquise de projetos em loop com direção invertida entre linhas: `jessicamillearchitecte.com`.
- Linhas finas que se desenham na entrada como moldura, sem imagem: `subdivision.work`.
- Hotspots pulsantes sobre foto de ambiente mostrando onde o material entra: `lightfield.com.tw`.
- Lista de projetos com vídeo no lugar de grade estática: `belmontmelbourne.au`, `teonak.com`.
- Entrada em cascata com opacity 0 e deslize curto, aplicada em muitos elementos: `sancts.co`, `severingrp.com`, `corelinestudio.com`.

### O que distingue os melhores
- Menu escrito como frase corrida, com links no meio do texto: `impey.studio`.
- Página só de tipografia, sem imagem, que comunica sobriedade: `weareparea.com`, `studiohands.co`.
- Cor forte onde o nicho é neutro: verde-limão sobre preto em interiores (`limedesignco.com`), verde néon em construtora (`hxdbuilt.com.au`), verde-floresta em IA para arquitetura (`meetdavis.com`).
- Menu que separa públicos (donos de casa e arquitetos) ou prova dirigida ao profissional, com depoimento por nome de arquiteto: `hxdbuilt.com.au`, `madanaworks.com`.
- Especialidade estreita como posicionamento do hero (quartéis, adegas, patrimônio): `martinez-architects.com`, `theprestigecellars.com`, `atelierxoarchitecture.fr`.

### Evitar
- Títulos com letras separadas por espaço no texto (B u i l d e r s): prejudica leitura por tela e busca, e aparece em cerca de 8 sites; use letter-spacing no CSS (`hxdbuilt.com.au`, `barn-arch.com`).
- Muitas cores vivas competindo (azul, vermelho, laranja, amarelo): `renovamax.fr`.
- Cinza médio (#666) em texto corrido sobre branco, com contraste baixo: `mmestudiointerior.com`.
- Página quase vazia ou sem estrutura legível, sem onde ver as obras: `hawthorne-studio.online`, `interdecng.com`.
- Texto sem imagem em portfólio de obra: sem foto não há prova do trabalho.

### Para abrir primeiro
- `d-k.studio` — areia, grotesca de estúdio e raio de 40px, resumo do estilo editorial calmo.
- `dollandco.co` — serifa clássica sobre creme com um ponto de lima, luxo sem exagero.
- `103-studio.com` — areia e vinho, rótulos entre parênteses, Lenis e vídeo no hero.
- `rpmasiello.com` — números de escala após o hero e transição de página por máscara.
- `impey.studio` — navegação em frase corrida e fonte própria.
- `kogaa.eu` — preto e branco, grotesca suíça, imagem como protagonista.
- `fabelarkitektur.se` — portfólio quase sem texto com mais de 200 imagens e uma só família.
- `hxdbuilt.com.au` — verde néon e menu por público em construtora.
- `einsgesamtleistungen.ch` — creme com amarelo único e acabamento de hover.
- `lightfield.com.tw` — hotspots sobre foto de ambiente e serifa local.

## imoveis — 344 sites (amostra 172)

### Padrão do nicho
- A amostra mistura construtoras e incorporadoras, corretores, aluguel de temporada, plataformas de investimento, serviços de obra e SaaS imobiliário. A ordem típica se repete entre eles: hero, faixa de números ou selos, serviços ou projetos, passos numerados, depoimentos, FAQ, contato.
- Conceitos medidos na amostra: editorial em 62 de 172, luxo-escuro em 58, foto-cheia em 50, minimal-suico em 27, produto-ui em 22, video-hero em 12. Sobra pouco para tech-neon (3), organico (5) e tipografia-gigante (2).
- Hero: foto cheia do imóvel ou obra, ou vídeo. Foto grande com pouco texto domina em temporada, incorporadora e construtora de alto padrão (`patriothomes.ca`, `1237prospect.com`).
- Prova social aparece como bloco de números logo após o hero (`billyjamesrealestate.com`, `kinkinnisvara.ee`, `mikatalo.fi`), como selos de avaliação (`alltopqualityroofing.com`), lista de imóveis vendidos (`nunobragaconsultorimobiliario.pt`) ou lista de imprensa (`gc-architects.com`).
- O processo em 3 a 7 passos numerados é muito recorrente (`casanirauluwatu.com` usa 7, `kohsamuivillas.cz` 4, `hglandscapes.co.uk` 5). FAQ de objeções (preço, prazo, crédito) fecha muitas páginas.
- CTA: botão fixo no menu (Book, Request Estimate, Cotizar) e telefone ou WhatsApp visível no topo, em vários sites (`clarionestates.com`, `indiasunrealty.com`, `nayanre.com`). Menus de 3 a 5 itens.
- Quando há dois públicos, a home os separa: comprador e vendedor, hóspede e proprietário, morador e interessado (`mcmillangroup.ca`, `tampabaystaysfl.com`, `ljungfast.se`).

### Sistema visual recorrente
- Cor: dois caminhos. Escuro (preto, marrom-escuro, azul-marinho) com um único acento dourado, areia ou bronze (`aureliusandvance.com`, `croccocapital.com`, `chbhomebuilders.com`). Ou claro quente (creme, bege, off-white) com verde-escuro ou marrom.
- Verde-escuro com creme, laranja ou lima é a combinação mais repetida fora do azul (`airnest-reim.com`, `iccumbre.cl`, `kinkinnisvara.ee`, `threelakescapital.com`). Azul-marinho com dourado vem em seguida (`clarionestates.com`, `diamondsre.com`, `divineinfrastructure.com`).
- Quase todo site tem uma só cor de acento saturada: amarelo, laranja, vermelho, lima ou azul. Exemplos: `athenacd.com` (amarelo), `apexlm.co.uk` (laranja), `projectassembly.com` (vermelho).
- Tipografia: Inter como base em quase tudo. A personalidade vem da serifa de título: Cormorant Garamond, Instrument Serif, Playfair Display, Bodoni Moda, Erode, Lora, Newsreader. Condensadas (Bebas Neue, Teko, Swiss 721 Condensed) marcam construtora e obra. Mono (Fragment Mono, DM Mono, Geist Mono) aparece em rótulos técnicos.
- Título em letras espaçadas ou caixa alta como rótulo de luxo (`bluerockhospitality.com`, `softbeytepe.com`, `supernova-land.com`).
- Forma: dois extremos. Cantos retos (0) em sites de luxo e construtora (`athenacd.com`, `deserthousetucson.com`). Raios de 40px e pílulas de 999px em temporada, SaaS e reforma (`dunsboroughvista.au`, `hbcdecks.com`). Sombras quase ausentes; contorno por box-shadow de 1px aparece em SaaS.
- Lenis para rolagem suave está presente em dezenas de sites. Swiper é o carrossel padrão para galerias.

### Movimento e técnica que valem copiar
- Mockup de produto animado só com keyframes CSS, sem vídeo: `askvinny.com`, `hausing.co`, `toptick.com`.
- Uma única curva repetida em todo o site dá coerência. `olven.promopark.studio` usa (.2,.7,.2,1) em 71 usos; `xn--zauberflte-pfffikon-swb68a.ch` usa [.12,.23,.5,1] em 18.
- Revelação por clipPath ou altura, sem efeito pesado: `base.living` (clipPath inset), `malkovska.sk` (height de 0).
- Sublinhado de link que sai e entra no hover, em keyframes de 800ms: `einsgesamtleistungen.ch`.
- Entradas lentas de 1.2 a 1.5s com curva suave para ritmo de marca premium: `livechloe.com`, `costapalmas.com`.
- Ferramenta como isca de lead: configurador de preço, calculadora de orçamento, estimador de receita: `adcmbouwenrenovatiebv.nl`, `alltopqualityroofing.com`, `horizonproperties.ca`.
- Interação própria do imóvel: seletor de andar e calendário de disponibilidade com células animadas: `olven.promopark.studio`, `leontynka.es`.
- Brilho de sombra na cor da marca em cartões e botões, em baixa opacidade: `infirma.ae`, `yourrestoration.ca`. Curva ease-out expo [.22,1,.36,1] também recorre (`adcmbouwenrenovatiebv.nl`, `geoship.is`).

### O que distingue os melhores
- Verde-escuro com lima no lugar do azul corporativo de SaaS e incorporadora: `askvinny.com`, `kinkinnisvara.ee`.
- Paleta fora do padrão do nicho, com uma cor única: bordô sobre rosa claro em `haslehaven.atlaseiendom.no`; vermelho saturado sobre preto em `reangle.com`.
- Transparência como argumento: custos e margem abertos, casos por bairro e metragem em `yeseol.co.kr`; faixas de preço por tamanho de obra em `spartangroupus.com`.
- Posicionamento que filtra o lead: seção sobre o que não se oferece em `kubahosek.cz`; "não é para todo mundo" em `lexlayer.com`.
- Página mínima que confia na foto: fonte única, menu de três itens, nada além de galeria e reserva em `arrangements.nyc`.

### Evitar
- Fontes em versão trial em produção: `emersonhospitality.com`, `propi.app`.
- Muitas famílias tipográficas sem relação (mais de dez em `flaviojimenez.com` e `pfeiffer-immobilien.de`; quatro em `skanda-developers.in`).
- Modelo reaproveitado entre endereços, sem identidade própria: `1237prospect.com`, `7927girard.com`, `415broadway.com` repetem o mesmo preto, grafite e azul.
- Título com letras separadas por caractere, ruim para leitura assistiva e busca: `blackshiprealty.com`.
- Banner de cookies grande sobre a base do hero: `aespire.eu`. Página sem títulos de seção ou menu, difícil de ler: `lajollafoodhall.com`.

### Para abrir primeiro
- `livechloe.com`: serifa de display sobre preto, transições lentas, seções por atributo.
- `olven.promopark.studio`: curva única, seletor de andar, tudo em CSS.
- `croccocapital.com`: marinho com um dourado só, serifa de contraste, convite à conversa.
- `clarionestates.com`: marinho e dourado, telefone no menu, processo em quatro passos.
- `base.living`: índice numerado em Helvetica e revelação por clipPath.
- `einsgesamtleistungen.ch`: creme com amarelo único, sublinhado animado.
- `adcmbouwenrenovatiebv.nl`: configurador de preço como entrada.
- `askvinny.com`: mockups animados em CSS, verde com lima.
- `yeseol.co.kr`: prova e transparência de custo em reforma.
- `haslehaven.atlaseiendom.no`: bordô e rosa, fora do padrão de lançamento.

## alimentacao — 326 sites (amostra 163)

### Padrão do nicho
- Quase tudo é Framer, página única ou curta (3 a 17 seções), com menu de 3 a 8 itens. Conceitos mais frequentes na amostra: organico 45, editorial 44, luxo-escuro 37, foto-cheia 28, video-hero 17, tipografia-gigante 17, minimal-suico 12, produto-ui 10 (de 163).
- Ordem típica de restaurante, bar e catering: hero com foto ou vídeo, cardápio ou oferta, história/dono, eventos ou catering, depoimentos, FAQ, reserva e contato.
- O CTA vive no menu e repete no fim: Reservar, Order Now, Book Catering, Bestel nu, Commander, vale-presente. Aparece fixo em cerca de 15 sites (`boneheaduk.com`, `decorandgraze.co.nz`, `zeelust.nl`, `mumbai28.com`).
- Negócio com vários braços ganha um item de menu ou bloco por casa ou público: `bulbiza.com`, `grupohiromi.com`, `diegos.com.au` (food service, varejo, marca própria), `jirsainternacional.com` (hotéis e restaurantes).
- Prova social varia: depoimentos (`thehubmurrayhill.com`, `kypseli1960.gr`), números e contadores (`lanali.com.br`, `ginpark.sk`, `fsoctopus.com`), imprensa e produtores (`laserrepaimpol.fr`, `paindavignon.com`), logos de clientes (`cerve.com`).
- Processo numerado em 3 a 4 passos aparece em catering e serviço (`lydiacatering.com`, `thecharcuterieco.org`, `111cocktails.com`, `street2seat.gr`).
- Informação prática vira bloco: horários por dia, "fechado hoje", como chegar, endereço, widget de reserva (OpenTable, Resy, tebi).

### Sistema visual recorrente
- Fundo creme ou bege quente no lugar de branco (#f5f2ee, #f8f6f2, #faf5e9, #f0e9dd) em dezenas de sites, com preto ou marrom no texto e UMA cor de acento: vermelho, laranja, terracota, azul, verde-escuro.
- Escuro com dourado fosco é o segundo grande bloco (luxo-escuro, 37): #c59d3e, #c19a5b, #bba184, #d5b270 sobre preto ou #141414. Variantes: vinho-escuro com dourado (`tensei.com.sg`), marrom com dourado (`lydiacatering.com`).
- Terrosos orgânicos: marrom, terracota, verde-oliva ou sálvia, bege (`bamtol.cafe`, `kalpaky.com`, `panchosparadise.net`).
- Serifas de contraste em títulos de restaurante e vinho: Cormorant Garamond, Playfair Display, Bodoni (Libre Bodoni, Bodoni Moda), Lora, Merriweather, Instrument Serif, Marcellus. Costumam vir com sans neutra no texto (Inter, Satoshi, Jost).
- Condensada pesada em caixa alta para comida de rua e bowls: Anton, Tanker, Teko, Barlow Condensed, OT Neue Montreal Squeezed.
- Script manuscrito pontual como assinatura sobre sans ou serifa: Mrs Saint Delafield, Arizonia, Yellowtail.
- Raios: 8 a 24px em cartões, 40px a 999px em botões e pílulas; cantos retos (0 a 2px) nos sites escuros de luxo.

### Movimento e técnica que valem copiar
- Faixa rolante de texto repetido (marquee) como separador ou selo: `dougspotsofgoodness.co.uk`, `hibachiguru.com`, `rivalssocial.com`.
- Sombra dura deslocada em preto, estilo adesivo, para tom lúdico em bar, café e bowls: `missmatcafe.com.au`, `uncle.inc`, `twogoodbowls.com`.
- Easing com overshoot customizado em entradas de botão e título ([.15,.45,.15,1.35], [.7,-.35,.3,1.35]): `miapasta.com`, `sushiro-usa.com`, `nomsapp.com`.
- Keyframes próprios que contam uma ideia: logotipo que se preenche (`botaniqbrew.gr`), estrelas de avaliação que rolam e estouram (`beeyumi.com`), demo de IA com anel de varredura e onda (`vavoom.io`), neve sazonal (`peterssportteam.de`).
- Modal de entrada com backdrop animado e calendário ilustrado dos dias abertos: `aidacucinacontemporanea.it`.
- Demonstração interativa na própria página (construtor de cartão com etiquetas que entram e saem): `allergeasy.com`.
- Moldura em arco no topo das imagens via border-radius de quatro valores (500px 500px 32px 32px) ou canto assimétrico: `laserrepaimpol.fr`, `allergeasy.com`.
- Cor por produto ou sabor organizando seção e embalagem: `localallnaturalsoda.com`, `labraghina.it`, `cervejariaalquimistas.com.br`.
- Rolagem suave com Lenis em muitos sites do nicho, quase sempre sem efeito extra: use só se a página for longa.

### O que distingue os melhores
- Uma fonte de título forte faz o papel de identidade, sem ilustração: DM Mono em minúsculas num asador (`cavabaja.juliandetolosa.com`), Guildhall Extended em caixa alta (`boneheaduk.com`), Tanker (`laretasca.com`).
- Cor de fundo única e ousada em vez de foto: azul saturado `pitadust.com`, rosa-pêssego `tempo.restaurant`, vermelho sobre creme `hito.nl`.
- Conceito que nomeia tudo: "dois de tudo" em pratos, passos e título (`twogoodbowls.com`); vinhos como personagens (`labraghina.it`); metáfora do polvo vira estrutura (`fsoctopus.com`).
- Serifa fina itálica com script manuscrito dá calor de família a um negócio B2B (`diegos.com.au`).
- Pouco conteúdo bem escolhido: poucas imagens e muito vazio para sustentar luxo (`endoatrotunda.com`, `malieincantesimi.it`).

### Evitar
- Letras separadas por espaço nos títulos: quebra leitor de tela, busca e tela pequena (`boneheaduk.com`, `oilyoil.co.uk`, `pilipepper.be`).
- Página com mais de mil imagens ou carga excessiva (`hanifsfoods.com`, `accoutrementtours.com.au`).
- Mais de oito famílias tipográficas (`vintagehimmel.de`) dispersam a identidade.
- Emoji em títulos de cartões num site premium (`empresacatering.sk`); muitas seções em sequência alongando a rolagem (`peterssportteam.de`).
- Preto com dourado sem ideia própria, repetido em dezenas de restaurantes, e azul #0099ff padrão do Framer deixado como acento por acidente (`altodosventos.com.br`).

### Para abrir primeiro
- `laserrepaimpol.fr` arco no topo das imagens, produtores locais como prova.
- `aidacucinacontemporanea.it` modal com calendário, serifa de alto contraste e assinatura.
- `cavabaja.juliandetolosa.com` mono em minúsculas e vídeo num asador escuro.
- `boneheaduk.com` tipografia extensa em caixa alta, um acento, pedido fixo no menu.
- `missmatcafe.com.au` título gigante e sombra dura em café.
- `pitadust.com` azul cheio e cardápio em lista mono.
- `lydiacatering.com` pacotes nomeados e passo a passo numerado em catering.
- `labraghina.it` vinhos como personagens, cor por rótulo.
- `diegos.com.au` serifa fina com script em fornecedor B2B, menu por público.
- `vavoom.io` keyframes próprios para demo de produto sobre quase preto e verde-limão.

## clinicas — 676 sites (amostra 169)

### Padrão do nicho
- Conceitos dominantes no nicho (676): orgânico 128, editorial 86, produto-ui 66, luxo-escuro 31, minimal-suíço 26, vídeo-hero 15, foto-cheia 10. O resto é raridade (tech-neon 4, bento 2, retro 1, brutalista 1).
- Quase toda a amostra está em Framer. A página típica é de consultório ou clínica local: hero curto, lista de serviços ou tratamentos, equipe ou "sobre mim", depoimentos, FAQ e contato.
- Etapas numeradas (3 a 5 passos: da consulta ao acompanhamento) aparecem em dezenas de fichas (kinconcierge, physio-yvonne, renewhealthsd, zeina.health, santelle).
- FAQ longo no fim é recorrente, e as fichas o tratam como redutor de objeção e ajuda para busca local (healingminds.pl, eventhydrationtx.com, wapfy.pro).
- CTA fixo no menu: botão de agendar/reservar, telefone ou portal do paciente (emberdentalarts, thriveneurology, maisonatlaya, nagarchasmaghar).
- Prova social: depoimentos quase universais. Números de alcance ou uso aparecem em SaaS e institucionais (heyberries, dina-hitex, glycox, smhp.fr). Casos clínicos/antes e depois só em estética e odonto (pitta.ch, arkesia.pl, symphonyorthodonticsva).
- Subnichos com cara própria: terapia e yoga (creme, terra, serifa), odontologia (azul-petróleo/teal), academia e treino (preto com um acento forte), biotech e SaaS de saúde (escuro ou branco com azul, produto-ui).
- Hero costuma ser texto sobre fundo liso; vídeo no hero é exceção (labxmd.com, cradle.bio, ironfistmma.co.za).

### Sistema visual recorrente
- Fundo creme/bege (#f9f5eb, #faf6f0, #fcfbf7, #f0eae4) com texto marrom-escuro ou grafite: a base de terapia, spa, yoga e estética (haelenmentalhealth, sichselbstbewusstsein, lapractica, yam.lu).
- Verde profundo (#0d331e, #1d2926, #2b4735, #1f2722) com creme, e dourado, âmbar ou lima como acento; verde-sálvia (#7fa69b, #3f513c) para calma.
- Teal/azul-petróleo (#067d8c, #0a828f, #003b5c, #1c3c5a) em odonto, veterinária e clínicas; terracota (#cc7d51, #cd5f37, #b04437) como acento quente.
- Escuro com um único acento: lima/amarelo (#f3ff54, #edfd3a, #cdff58, #e6ff00), laranja-vermelho (#ff6041, #fc682d) ou menta (#b6f2c1) em academias e saúde digital.
- Tipografia: serifa nos títulos com sans no corpo é o par mais repetido. Serifas citadas: Cormorant Garamond, Playfair Display, EB Garamond, Instrument Serif, Fraunces, Marcellus, Canela, Crimson, DM Serif Display. Sans de corpo quase sempre Inter, Manrope ou Satoshi.
- Academias e produto usam condensada ou grotesca pesada (Anton, Saira Condensed, Barlow, Clash Display, Helvetica Punk).
- Formas: raios grandes de 20 a 40px em cartões e pílulas 999px em botões (lapractica, allaytherapy, mindfulpathmhc); raio 0 só nos minimalistas e editoriais (drdongah, pitta.ch, ibex.fitness).
- Sombras em duas ou mais camadas de baixa opacidade, ou tingidas com a cor da marca (youareaccountable, letters.app, looprobots).
- Títulos com letras espaçadas aparecem como assinatura (abclesalon.fr, kinconcierge, bellahora).

### Movimento e técnica que valem copiar
- Rolagem suave com Lenis, junto de entradas discretas (opacity 0, y de 8 a 24px, 0.4 a 1s): `thehouseofka.com`, `yam.lu`, `physio-yvonne.at`.
- Revelação de título palavra por palavra, frase longa quebrada em palavras que entram em sequência: `melth.care`.
- Saída longa e suave (curva [.075,.82,.165,1] com 1.5s) para entrada elegante em preto e branco: `pitta.ch`.
- Marquee em CSS puro, lento (34s, ou faixa de 96s), como movimento ambiente sem peso: `scalpcouple-smpakademie.de`, `splot-gabinet.pl`, `youareaccountable.com`.
- Pré-carregador autoral em keyframes CSS e logo girando: `splot-gabinet.pl`.
- Entrada com blur e deslize (slideInUpBlur) em vez de animar a página inteira: `neonhealth.com`.
- Entradas com rotação e deslocamento lateral para estúdio de movimento: `sohotpilates.pl`.
- Keyframes SVG de 8 a 12s para ilustrar um processo sem vídeo, e brilho orbital em cartão: `gray-os.com`, `wedge.health`.
- Transição entre páginas com Barba: `yam.lu`, `lockeroomgym.com`.

### O que distingue os melhores
- Paleta fora do azul hospitalar com função clara: vinho e creme em autoteste (`santelle.com`), laranja e creme em estética (`arkesia.pl`), magenta escuro em ensaios clínicos (`indivi.io`), roxo-noite com coral (`momentum.health`).
- Texto como design: poucas imagens, condensada leve empilhada e raio zero (`drdongah.com`, 2 imagens; `physio-yvonne.at`, 2 imagens e 29 SVGs).
- Argumento em degraus em vez de lista de serviços: problema, limitação dos métodos atuais, produto, prova (`amitclinics.com`, `momentum.health`, `cradle.bio` com números concretos por caso).
- Prova com credencial: especialistas com nome e crédito antes dos depoimentos (`santelle.com`), patentes (`immuvera.com`), listas de livros e pessoas (`lapractica.com`).
- Ferramentas interativas como isca (calculadora de VO2 Max, teste de magnésio em `modernathlete.pro`) e seção "para quem não é indicado" (`wapfy.pro`).
- Serviços nomeados como marcas internas (Kids, Neuro, Sênior, Care em `institutogrosse.com.br`).

### Evitar
- Muitas famílias tipográficas (7 em `allaytherapy.com`, 10 em `bellahora.es`, 6 em `mindville.in`, 5 em `willowwestdental.com`): quebram a voz única.
- Hero com grande área vazia acima do texto (`agent525.com`).
- Texto com letras separadas por espaço no código: atrapalha leitor de tela e busca (`ibex.fitness`, `pitta.ch`, `originwellness.co.za`).
- Fontes de demonstração no código (Personal Use Only, DEMO, TRIAL em `maisonatlaya.fr`, `melth.care`).
- Página gigante e menu enorme (12 seções em `entregersetciel.fr`, 194 links em `eventhydrationtx.com`) e cor forte com animação em excesso sem cuidar do contraste (`drkeeper.com`).

### Para abrir primeiro
- `drdongah.com`: minimalismo editorial, título empilhado, raio zero.
- `santelle.com`: vinho e creme, especialistas antes dos depoimentos, passos em 4 etapas.
- `yam.lu`: bordô e bege, entradas em quase tudo, professoras com perfil, Barba.
- `splot-gabinet.pl`: terra e sálvia, pré-carregador autoral, marquee.
- `physio-yvonne.at`: verde e bege com quase nenhuma foto, FAQ prático.
- `pitta.ch`: preto e branco sóbrio, curva longa, casos clínicos.
- `momentum.health`: roxo-noite com coral, argumento por limitação.
- `cradle.bio`: números concretos como prova, serifa numa página técnica.
- `lockeroomgym.com`: preto e amarelo com serifa, comparação com academia comum.
- `institutogrosse.com.br`: serviços como marcas, pastéis por linha, clínica brasileira.

## turismo — 363 sites (amostra 182)

Nota: o nicho é largo (hotel boutique, villa e aluguel de temporada, agência, transfer de luxo, festival, atração local, SaaS de viagem). Contagens abaixo são sobre as leituras da amostra e aproximadas.

### Padrão do nicho
- Conceitos marcados na amostra: foto-cheia em 90 de 182, editorial em 68, luxo-escuro em 52, orgânico em 30, produto-ui em 18, video-hero em 17. A fotografia conduz a página; o texto é curto.
- Ordem típica em hospedagem e resort: hero com foto ou vídeo, quartos ou unidades com nome próprio, restaurante/spa/experiências, galeria, depoimentos, FAQ, reserva. Hospedagem pequena costuma ter 3 a 4 blocos e menu de 3 a 5 itens.
- CTA único e fixo no menu ("Reserve", "Reservar", "Get a free quote") em cerca de 25 leituras; costuma repetir no fim da página. Reserva por WhatsApp aparece em casas rurais e serviços locais.
- Prova social: depoimentos e FAQ fecham a página (dezenas de sites); anos de operação ou número de edições ("25 anos", "21 edições desde 2019"), faixa de imprensa ("As Seen In") e pedido de avaliação no Google/Tripadvisor.
- Preço e informação prática visíveis na própria página (pacotes, tarifa fixa, horário, como chegar, distâncias) reduzem dúvida; aparecem em transfer, festival, museu e hospedagem.
- Serviços de motorista/locadora de luxo repetem a fórmula: preto + dourado, frota em cartões, passos de reserva, serviços por ocasião.
- Sites de dois públicos separam no menu hóspede e proprietário/agente (adlermarlow, bookafrica, mybelohost, scubalo).
- Em 71 de 182 leituras nenhum conceito foi marcado: são sites funcionais, sem partido visual forte.

### Sistema visual recorrente
- Paletas: creme/bege (#f6f0e4 a #fcf9f1) com marrom, terracota ou verde-musgo para hospedagem rural e boutique (creme citado em cerca de 48 leituras); preto + dourado fosco (#c9a84c, #d4aa37, #c5a880, #d0aa6d) para luxo, transfer e locadora (dourado em cerca de 30); azul-marinho profundo (#00093e, #021d38, #14285a) com branco ou bege para água, resort e agência.
- Acento único sobre base neutra é a regra: laranja, amarelo, verde-limão ou vermelho sobre preto/escuro (hirooka, slapjaragana, watergolf, yomoko, vandringsupplevelser).
- Serifas de título: Playfair Display (13), Cormorant Garamond (10), Baskerville/Bodoni (10), Fraunces, Instrument Serif, EB Garamond. Corpo quase sempre Inter, Manrope, Satoshi, DM Sans ou Montserrat.
- Condensadas e expandidas aparecem em festival, esporte e festa (Anton, Staatliches, Sofia Sans Extra Condensed, Akira Expanded, DIN Condensed).
- Mono pequeno em rótulos (Fragment Mono, Founders Grotesk Mono, Space Grotesk) para tom editorial.
- Forma: raio 40px em botões e cartões (47 leituras) ou pílula 999px; luxo escuro e hotelaria clássica usam cantos retos (0px) e sem sombra; sombras, quando há, são suaves em camadas.
- Rótulos de seção em caixa-alta com barra ("/ PRESENTATION", "/ WHO WE ARE") e numeração 01-09 dão ritmo editorial.

### Movimento e técnica que valem copiar
1. Rolagem suave com Lenis (45 leituras) junto de transições curtas de 0.3 a 0.4s: `inresidencetravel.com`, `lintrovabile.com`, `kyvos.me`.
2. Uma única curva de easing em token CSS reaproveitada em toda a página: `lyvon.us` (cubic-bezier(.22,1,.36,1) e keyframes de entrada/saída de página), `ladoradacampoypolo.com.ar`, `yomoko.app`.
3. Transição de página com Barba e vídeo de fundo: `free-blue-project.com`, `theprincehouses.com`.
4. Calendário de disponibilidade e widget de clima animados na própria página de hospedagem: `leontynka.es`.
5. Construtor ou demonstração interativa do produto na página de venda, com chips que entram e saem: `allergeasy.com`, `sailia.com` (Rive).
6. Revelação de texto e persianas (blinds) na entrada: `aegeanluxe.com`, `thewesleyaz.com`.
7. Fundo em gradiente de shader (three.js) para atmosfera premium: `indulge.global`, `unitedcarsrent.com`.
8. Respeito a prefers-reduced-motion em CSS e animação de SVG por strokeDashoffset: `ladoradacampoypolo.com.ar`, `jurmalaairport.com`.

### O que distingue os melhores
- Fonte própria ou display de marca em página curta, em vez de mais uma serifa padrão: `hopehaus.co`, `balbinwater.com`, `dmluxurytravel.com`.
- Máscara de arco nas fotos de hospedagem rural como identidade: `theprincehouses.com`.
- Abrir a página pelo medo do cliente e pelo primeiro passo antes de vender: `soulintercambio.com.br`.
- Cartaz tipográfico para festival, com nomes de artistas em barras e menu de duas entradas: `festivaalifestivaali.fi`, `jardinsdomarques.com`.
- Paleta fora do óbvio: verde-limão sobre verde-floresta para trilha, verde-oliva sobre creme, vinho e creme para teatro, em vez de azul para mar e preto para luxo: `vandringsupplevelser.se`, `idleandwonder.com`, `theateramsterdam.nl`.
- Hub de guias locais que ancora o hotel na cidade: `exeterhotel.is`, `leontynka.es`.

### Evitar
- Título com letras separadas por espaço no HTML (N o r e q u e s t): prejudica leitura, busca e tecnologia assistiva; use letter-spacing no CSS (`indulge.global`, `hera.travel`, `omah-group.com`).
- Quatro a dez famílias tipográficas na mesma página, comum em Framer (`flyvelair.com`, `amazingeventsparis.com`, `datesfordiz.com`, `wystw.com`).
- Misturar várias fontes display sem hierarquia (`gamefishafrica.com`).
- Página que depende de poucos elementos e aparece vazia ou em carregamento no print, sem hero legível (`aegeanluxe.com`, `bluehighway.ai`).
- Listas longas de pessoas com cargos longos que pesam a página (`trans-mea.com`).

### Para abrir primeiro
- `lyvon.us` — luxo escuro com seções claras de papel, tokens de easing e transição de página.
- `inresidencetravel.com` — agência de luxo: dourado e verde-petróleo, faixa de imprensa, Lenis.
- `thewesleyaz.com` — hotel boutique em creme e terracota, serifa com mono, FAQ e revelação em persianas.
- `lintrovabile.com` — B&B em verde-musgo e creme, Playfair, menu curto com reserva.
- `theprincehouses.com` — hospedagem rural com fotos em arco e reserva por WhatsApp.
- `companion-hotels.com` — hotel de design: serifa leve itálica, paleta sem preto puro.
- `festivaalifestivaali.fi` — festival minimalista com tipografia de cartaz.
- `exeterhotel.is` — hotel com hub de conteúdo e paleta creme, amarelo e verde.
- `leontynka.es` — aluguel de temporada com calendário e guia do entorno animados.
- `soulintercambio.com.br` — narrativa de objeções e primeiro passo, em pt-BR.

## comercio — 715 sites (amostra 179)

Nota: a amostra é quase toda Framer; curvas e molas padrão do Framer aparecem em dezenas de fichas e não contam como escolha de design. Contagens de conceito da 1ª linha são do nicho (715): editorial 69, luxo-escuro 65, foto-cheia 59, produto-ui 58, organico 52, minimal-suico 47, video-hero 32.

### Padrão do nicho
- O nicho é heterogêneo (loja, marca de moda, fabricante B2B, distribuidor, oficina local, SaaS de e-commerce, agência). O que se repete é a lógica de catálogo: uma seção por produto, categoria ou serviço (cervejariaalquimistas.com.br, vault-fmcg.com, crosswaterbuildingmaterials.com, farmomat.cz).
- Ordem típica B2B/serviço: hero curto, faixa de números ou logos de prova, serviços/produtos em blocos, processo em 3 a 5 passos, depoimentos, FAQ, formulário de contato/orçamento no fim. Passos numerados ou processo explícito aparecem em cerca de 20 fichas (garten-gaderer.at, jldbodybuilding.com.au, lmrivegauche.com, swapfiets.nl).
- Prova social por números grandes em fileira é a mais citada (allenolsonauction.com, empiretriclub.com, dina-hitex.com, mainwestequipment.com); depois logos de clientes/marcas parceiras (hlvmexico.com, crasman.fi) e avaliações com nome (carpetcastleinc.com, im-fokus-wasser.ch).
- Loja de moda e produto: preto e branco, foto de produto como único destaque, menu de 3 a 4 itens (communion.id, madebynaia.com, plagabyo.com, next.futureformapparel.com).
- CTA: orçamento, cotação, consulta/análise gratuita ou pedido de demo; WhatsApp/telefone no menu em negócio local (jtkautos.com, carpetcastleinc.com, stirlingmotors.co.uk, heins-etiketten.de com chamada de orçamento fixa).
- Preço ou pacote declarado na página reduz fricção em serviço (ppfaustria.com, productinframe.com, interstellarinteriors.com, suhibcustoms.co.za).
- Menu que separa públicos ou portas de entrada (hotel/restaurante, arquiteto, vender/comprar) em 10 ou mais fichas (jirsainternacional.com, kaspercz.cz, megatrener.sk, mainwestequipment.com).

### Sistema visual recorrente
- Um único acento saturado sobre base neutra (preto/branco/creme) é o padrão mais repetido: vermelho (tajirbantrading.com, ultrasafe.com.br, swpanelpaint.com.au, thewatchvalet.ae), laranja (automobiles-andreu.fr, vertexpremium.pl, buildmart.ae), amarelo (capitalindustrial.mx, vault-fmcg.com, kaspercz.cz), verde-limão (reflektorstudio.cz, usyksklo.ua), rosa (pinkeeers.com).
- Escuro profundo em vez de preto puro, com tom quente: marrom/verde muito escuros (ooakclub.com, tavolini.com), azul-noite (itfgroup.com, epicrafting.ro). Creme/bege como fundo claro: #f3f1ea a #fdf4ed (botaniqbrew.gr, drzewko-szczescia.pl, swpanelpaint.com.au, caiyawen.art).
- Paletas terrosas e de material para artesanal/indústria: marrom + bege + dourado (hanifsfoods.com, carpetcastleinc.com, rivenwoodnj.com), verde-sálvia/oliva (mattyjewellery.sk, garten-gaderer.at, green-market.at).
- Tipografia: Inter é base em quase tudo; o diferencial vem do título. Serifa fina de display em luxo/moda/artesanal: Cormorant (tavolini.com, timonluxury.com, gaiatheagency.com), Fraunces (blumen-gerarts.de, rivenwoodnj.com, dailymale.app), Instrument Serif (ooakclub.com, guzelsocial.com). Condensada ou extended em caixa alta para indústria/produto: Barlow Condensed, Bebas Neue, Anton, League Gothic (heins-etiketten.de, kaspercz.cz, sizzlinghotfood.com, houseoflayigbade.com).
- Títulos com letras separadas por espaço aparecem em cerca de 15 fichas e várias fichas apontam o dano a leitor de tela e busca.
- Forma: dois regimes. Cantos retos (raio 0) para indústria, moda e luxo (reflektorstudio.cz, usyksklo.ua, anam-cara.co, carpetcastleinc.com); raios grandes de 20 a 40px e pílulas de 100px+ em cartões e botões para e-commerce, SaaS e serviço (vertexpremium.pl, swapfiets.nl, dffipl.com). Sombras quase ausentes, ou longas e difusas e coloridas (asylab.com, wigsuite.io).

### Movimento e técnica que valem copiar
- Biblioteca própria de keyframes de entrada com tamanhos padronizados (rise em quatro tamanhos, fade, pop) e respeito a prefers-reduced-motion: `temper.studio`.
- Movimento temático no lugar de fade genérico: balões flutuando com trajetórias diferentes (`beboldballoons.com`), cena de ilustração animada só em CSS/SVG (`epicrafting.ro`).
- Widget de WhatsApp em CSS puro com pulso, ondulação, badge e popup de mensagem: `stirlingmotors.co.uk`.
- Logotipo que se preenche na entrada (keyframe logoFill, 2.5s): `botaniqbrew.gr`, `liabeautyclub.it`.
- Uma única curva easing aplicada em todo o site (89 usos) para dar coesão: `glara.ai`, `giftapoem.lv`.
- Transição de página com Barba e rolagem suave com Lenis em loja de luxo/artesanal: `tavolini.com`, `torsoelectronics.com`.
- Sombra colorida longa e difusa sob cartão no escuro, e moldura com sombra inset larga: `wigsuite.io`, `krishnaconiq.com`.
- Carrinho em painel lateral e keyframes de cobrir/revelar painel: `temper.studio`; vídeos curtos por seção para mostrar o produto em uso: `thetinypod.com`, `forsunfreaks.com`.

### O que distingue os melhores
- Paleta quente e de material no lugar do azul/preto de nicho industrial: bege e azul-marinho em tubos HDPE (`dosuju.com`), terracota em limpeza profissional (`colleony.com.br`), creme e verde em e-bike de entregador (`ridecycly.com`).
- Serifa de display em setor que não a usa: serifa em indústria (`dosuju.com`, `anjufabrics.com`), serifa fina sobre verde-escuro em móveis (`tavolini.com`).
- Prova verificável em vez de adjetivo: antes e depois em oficina (`swpanelpaint.com.au`), avaliações com nome e link ao Google (`carpetcastleinc.com`), 280.000 membros e FAQ com as dúvidas de maior risco (`swapfiets.nl`).
- Estrutura que entrega a decisão: comparativo de três modelos (`sizzlinghotfood.com`), fluxo em três verbos (`lookatlas.com`), seletor de material e cor na página (`epicrafting.ro`).
- Nome da marca em escala gigante ou par tipográfico de caráter (serifa + mono) como identidade: `ledtechnology.at`, `peakandvale.co`, `giftapoem.lv`.

### Evitar
- Título com letras separadas por espaço no HTML: quebra leitor de tela, busca e extração (`dffipl.com`, `mainwestequipment.com`, `mariflex.com.br`, `af1.analogueshop.com`).
- Mistura de cinco ou seis famílias tipográficas sem hierarquia (`aarretuote.fi`, `ppfaustria.com`, `allenolsonauction.com`).
- Página sem títulos de seção ou com restos de template (`1237prospect.com`, `barwoddercustom.com`; menu com resto de template imobiliário em `mainwestequipment.com`).
- Excesso de peso: 1143 imagens (`hanifsfoods.com`), 379 SVGs e 137 imagens (`puppetvendors.com`).
- Fonte de uso pessoal sem licença comercial (`velawater.tosinpeter.dev`) e claim de saúde sem fonte (`sleepseal.co.uk`).

### Para abrir primeiro
- `temper.studio`: biblioteca de entradas padronizada, acentos por produto, carrinho lateral.
- `tavolini.com`: luxo sem ouro, verde-escuro com rosa pálido, serifa fina, Barba.
- `swapfiets.nl`: três passos, FAQ de risco, prova de escala em serviço de assinatura.
- `swpanelpaint.com.au`: oficina local com antes e depois, vermelho único sobre creme.
- `epicrafting.ro`: e-commerce com seletor na página e interface elástica.
- `stirlingmotors.co.uk`: revenda local com estoque na primeira dobra e WhatsApp animado.
- `dosuju.com`: catálogo industrial que foge do cinza com serifa e bege.
- `carpetcastleinc.com`: serviço local numerado, telefone no menu, avaliações verificáveis.
- `ooakclub.com`: luxo escuro quente com serifa fina e catálogo curto.
- `reflektorstudio.cz`: preto e branco com cantos retos e um acento raro, serviços em ordem de uso.

## produtoras — 635 sites (amostra 212)

### Padrão do nicho
- Quase todo site é um portfólio em que o material audiovisual é a prova: vídeo ou foto cheia no lugar de texto. Conceitos marcados no acervo: video-hero 167, minimal-suico 118, editorial 105, luxo-escuro 103, tipografia-gigante 74.
- Hero típico: vídeo de fundo ou showreel logo no início, às vezes só uma frase de posicionamento e o vídeo (`sensusproduction.com`, `ozon.studio`). Também aparece o hero tipográfico: palavras soltas gigantes ou manifesto em linhas sucessivas.
- Menu enxuto: três itens (work, about, contact) em ao menos 9 sites; alguns ainda menores ou com categorias (commercial, film).
- Ordem recorrente: hero com vídeo, grade ou lista de projetos, serviços, processo em 3 ou 4 etapas, equipe, depoimentos e/ou logos de clientes, FAQ, contato. Agências acrescentam planos com preço (cerca de 16 sites citam preço) e comparativo com concorrente.
- Prova social: logos de clientes ou varejistas, números (criadores, campanhas, produções), lista de produções em texto, prêmios, depoimentos com cargo e empresa.
- CTA: reunião, orçamento ou chamada de contato no menu e no rodapé; poucos casos com duas trilhas de público já no menu (`kucreatives.com`).
- Em 176 de 212 as fichas citam Framer; é o padrão do nicho, com muitos sites mínimos de 2 a 5 seções.

### Sistema visual recorrente
- Fundo preto ou quase preto (#000, #050505, #0a0a0a, #121212) em 190 de 212 fichas, com branco e cinzas (#666 a #e3e3e3); cantos retos (0px) ou raios mínimos em cerca de 143.
- Um único acento saturado sobre o preto: verde-limão (#bfff00, #c8ff00, #cad41b, #d9fc59) em 22 sites, laranja (#ff4d00, #ff5700, #eb5702), vermelho (#ff0000, #ed1c24), amarelo (#fdd816, #ffea00), azul elétrico (#0099ff, #0055ff, #0000ff).
- Alternativa ao preto: creme/bege com preto (31 fichas citam creme: #f6f5ef, #faf5ea, #f4efe6), marrom e creme (`visarikala.com`, `thealexanderfilm.com`).
- Tipografia: Inter em 149 de 212, quase sempre como apoio; Geist em 32; mono em 74 (Fragment Mono, Geist Mono, Azeret Mono) para rótulos e índices.
- Títulos: grotescas como Switzer, Satoshi, PP Neue Montreal, Neue Haas Grotesk; condensadas em caixa alta (Anton, Bebas Neue, Big Shoulders, Antonio) em tipografia-gigante; serifa fina de contraste (Instrument Serif em 14, Cormorant, Playfair, Canela) em palavras de ênfase.
- Forma: sem sombras; quando há raio, 8 a 24px em cartões e 999px em pílulas de botão.

### Movimento e técnica que valem copiar
- Rolagem suave com Lenis (87 de 212), muitas vezes com GSAP ou framer-motion: `blinkdesignlab.co`, `ander.agency`, `faded.works`.
- Transição entre páginas com Barba (9 sites): `blinkdesignlab.co`, `whalestud.io`, `sageeast.com`.
- Entradas lentas de 1 a 1,5s com curva longa tipo [.68,0,.05,.99], dão ritmo de cinema: `faded.works`, `javierramirezdir.com`.
- Curva com overshoot em botões e entradas (15 fichas): `effectusmedia.in` (cubic-bezier(0.34,1.56,0.64,1)), `been.design`, `iyrnbranding.com`.
- Título quebrado em letras separadas ou animado por letra e por dígito: `6g-studio.com`, `joshuakuffoh.com`.
- Keyframes CSS nomeados e reaproveitáveis (marquee, accordion, sheen, gradiente animado), sem biblioteca: `basement.studio`, `lucidproduction.eu`, `potrero.com.uy`.
- Cortina de saída como transição de entrada e ticker de ritmo: `potrero.com.uy`; linhas finas que se desenham: `subdivision.work`.
- Projetos numerados (001, 01 a 08) e lista de nomes com vídeo no hover: `keyuri.com`, `benjamincreative.me`, `paulinakowol.com`.

### O que distingue os melhores
- Fugir do preto de cinema: marrom e creme (`visarikala.com`), verde-escuro dominante (`motionlabs.agency`), bege com rosa-choque (`spacestudiosmanchester.co.uk`).
- Metáfora única conduzindo a navegação: jornal em `loov.mx`; sushi em `sushistudio.co`.
- Preço e escopo fixos expostos, raros no nicho: `rrgraphdesign.com`, `duties.xyz`, `raftcontent.com`.
- Fonte própria ou variável como identidade: `visarikala.com`, `studio-revere.com`, `cesare-cncm.com`.
- Página mínima só com vídeo e uma frase, que prova mais que texto: `sensusproduction.com`, `faviovinson.com`.

### Evitar
- Muitas famílias tipográficas no mesmo site (seis ou mais dispersam a identidade): `archibalcreative.co.uk`, `panzigo.com`, `smallcliffs.com`.
- Dezenas de vídeos e centenas de imagens na mesma página: pesam no carregamento (`heretherestudios.com` com 98 vídeos, `handsomegwl.top` com 85, `justinbettman.com` com 808 imagens).
- Fontes de teste sem licença em produção: `baholdzincolor.com`, `apresentforce.com`.
- Letras espaçadas por espaço no DOM, que prejudicam leitura e SEO se copiadas sem cuidado: `empi.re`, `inlightagency.de`.
- Sobras de template (e-mail e telefone de exemplo no menu): `loveradiationstudio.com`.

### Para abrir primeiro
- `sensusproduction.com`: frase e vídeo bastam como página de produtora.
- `faded.works`: 100% vídeo, cantos retos, entradas cinematográficas longas.
- `keyuri.com`: obras numeradas como catálogo, creme e preto de cinema.
- `visarikala.com`: marrom e creme com fonte própria, foge do padrão.
- `blinkdesignlab.co`: Lenis, Barba e acento amarelo-limão pontual.
- `loov.mx`: metáfora de jornal organizando toda a navegação.
- `potrero.com.uy`: keyframes CSS, cortina e ticker com um laranja.
- `rrgraphdesign.com`: tabela de preços aberta e números de credibilidade.
- `braciaprodutora.com.br`: amarelo sobre preto, processo antes da equipe, referência em pt-BR.
- `tapecassette.in`: condensada em caixa alta com serifa fina e amarelo sobre azul-noite.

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

## servicos — 3777 sites (amostra 210)

### Padrão do nicho
- Quase todos são feitos em Framer, em página longa de captação. Ordem típica: hero com promessa curta e CTA, faixa de números ou prova, serviços em 3 a 6 blocos, processo numerado, depoimentos, FAQ, chamada final.
- Processo em 3 a 6 passos numerados aparece em bem mais de 15 sites da amostra (`dnb-design.de`, `designapports.com`, `kyndacreative.com`, `nnadira.com`, `kariera.plastika.cz`).
- FAQ longo para tirar objeção é praticamente regra: passa de 30 sites (`goldenassistedtransportation.com`, `ruqiconsulting.com`, `mainandmap.com`).
- Números logo depois do hero (anos, clientes, resultado): `sukrutitech.com`, `side-kick.se`, `vana.gt`, `tuisu.ee`, `gain.ai`. Contadores animados subindo do zero: `purra.at`, `weisztransz.hu`, `veneziaprossima.it`.
- Preço publicado na página em mais de 12 de 210 (`damircosic.com`, `toutdroitstudio.fr`, `orbitdesign.io`, `openpixelstudios.com`, `tilabs.co`), sobretudo estúdios e SaaS; serviço local tende a mostrar passos de reserva e telefone.
- Menu curto de 3 a 5 itens com um botão de ação separado (Book now, Doe agora, Talk to Us, Chiamaci ora). Quando há dois públicos, dois botões ou seções separadas (`powermatch.dk`, `savari.io`).
- Prova social: depoimentos, nomes de clientes, selos de avaliação, logos de parceiros, certificações no título (`gaynestesting.com`).

### Sistema visual recorrente
- Duas famílias de fundo dominam: escuro (preto, grafite, azul-marinho ou verde profundo) com um único acento, e claro (branco, creme ou bege quente). Creme/bege como alternativa ao branco aparece em dezenas de sites: `#f6f2e9`, `#f7f4ed`, `#f3ece1`, `#fffcf5`.
- Regra do acento único: laranja (`#ff4d00`, `#f9652f`, `#fe6731`), dourado/âmbar (`#c5a880`, `#e7ad63`), verde-limão (`#dfff45`, `#ccff00`, `#d5ff45`) ou vermelho sobre preto e branco.
- Paletas quentes fora do azul padrão: vinho com creme (`mrng.com`), verde-escuro com creme (`morrowandmosscleaning.online`), azul-petróleo com laranja (`acbn.nl`).
- Tipografia: Inter em quase todos, como base ou apoio. Display de personalidade por cima: Instrument Serif em itálico dentro de títulos sans (`apollofinvest.com`, `lurnmedia.com`, `kenziefrakerdesign.com`), Fraunces, Cormorant Garamond, Playfair, Satoshi, Geist, Bricolage Grotesque.
- Fonte condensada em caixa alta para tom de ofício, urgência ou competição: Anton, Teko, Compacta, Bebas Neue (`alltopqualityroofing.com`, `fadebarbershops.co.uk`, `evacoaching.gg`).
- Mono em rótulos pequenos (Geist Mono, IBM Plex Mono, Space Mono, DM Mono) para dar tom técnico ou editorial.
- Raios: pílula 999px nos botões com cartões de 12 a 40px é o mais comum; estúdios e institucionais usam cantos retos ou 2 a 6px (`103-studio.com`, `bespokelabs.ai`, `brashinc.com`).
- Sombra tingida na cor da marca no lugar de cinza (`cleaningbusinessbuilder.com`, `apollofinvest.com`); contorno por inset box-shadow de 1px no lugar de border (`nadol.studio`, `bespokelabs.ai`).

### Movimento e técnica que valem copiar
- Uma única curva de saída suave em todo o site, como `cubic-bezier(.22,1,.36,1)` ou `(.16,1,.3,1)`: dá coerência de movimento. Exemplos: `axiongroup-usa.com`, `copperaccounting.com`, `iwonagansiniec.pl`.
- Entradas curtas: opacity 0 com deslocamento de 10 a 16px, ease out forte, 0.8 a 1s (`gwatsin.com`, `igortrafalski.com.pl`).
- Rolagem suave com Lenis, presente em dezenas de sites (`103-studio.com`, `heykuba.com`, `ostholm.design`).
- Contador numérico que sobe do zero para números de prova (`purra.at`, `weisztransz.hu`, `veneziaprossima.it`).
- Keyframes CSS nomeados com prefixo próprio, como conjunto reaproveitável de efeitos: `langsync.ai` (orbit, scan, twinkle, marquee), `bimmerstock.eu`, `axiongroup-usa.com`.
- Botão com sombra em camadas e realce interno de 1px para dar relevo em fundo escuro (`designapports.com`, `beecer.com`, `igortrafalski.com.pl`).
- Botão flutuante de WhatsApp com pulso e quique, bom para serviço local (`360.escalab.es`); telefone fixo no menu (`goldenassistedtransportation.com`, `energwise.co.uk`).
- Demo ou calculadora interativa como isca de captação: orçamento por material (`alltopqualityroofing.com`), financiamento (`baronfinance.com.au`), seletor do que o cliente quer (`monaswitch.com`), laboratório de demos (`ramictechstudio.com`).

### O que distingue os melhores
- Prova concreta no lugar de adjetivo: resultado antes e depois com métrica (`360.escalab.es`, `forma24.com`, `nadol.studio`).
- Qualificar o cliente de propósito: seção "para quem é" ou "quem não é bom perfil" (`brycethomason.com`, `scribecartel.com`, `nadol.studio`).
- Explicar o serviço pelo objeto, não pelo texto: anatomia da caixa passo a passo (`capitlogistics.com`), núcleo com sinais chegando (`axiongroup-usa.com`).
- Paleta fora do clichê do setor: bordô num laboratório (`gaynestesting.com`), bronze e azul em construtora (`roeschco.com`), verde e creme em limpeza (`morrowandmosscleaning.online`).
- Metáfora narrativa para o serviço: consultório com agenda de exame (`minddanismanlik.com`), jornada "de X para Y" (`mrng.com`).

### Evitar
- Título com letras separadas por espaço no HTML: prejudica leitor de tela e busca (`beecer.com`, `brashinc.com`, `orbitdesign.io`, `boridesigns.me`).
- Excesso de famílias tipográficas sem papel claro: 8 a 9 fontes pesam e dispersam (`cleaningbusinessbuilder.com`, `whiteboxstudios.in`).
- Hero com grande área vazia acima do texto (`agent525.com`) e página muito pesada em imagens (`heykuba.com` com 288, `thetorchlight.in` com 356).
- Promessa de ganho sem prova na página (`lifechangersteam.fr`).
- Página que depende só de tipografia, sem prova nem imagem (`bespokelabs.ai`); capturas vazias não servem de referência de estrutura (`framer.studio`, `evolvecapabilities.com`).

### Para abrir primeiro
- `capitlogistics.com`: serviço explicado pelo objeto, âmbar sobre marrom-escuro, 3D.
- `axiongroup-usa.com`: motion coerente com uma curva só e keyframes próprios.
- `nadol.studio`: casos com métrica, comparação com alternativas, preço e FAQ honesto.
- `bespokelabs.ai`: sistema de tokens, serifa leve + sans + mono, contorno por inset shadow.
- `360.escalab.es`: prova numérica, seção que filtra o cliente, botão de WhatsApp animado.
- `morrowandmosscleaning.online`: serviço local acolhedor, checklist por cômodo, etapas e FAQ.
- `alltopqualityroofing.com`: campo de endereço no hero, selos de avaliação, calculadora.
- `103-studio.com`: editorial quente, rótulos entre parênteses, vídeo no hero.
- `gaynestesting.com`: nicho técnico com identidade bordô e certificações em destaque.
- `igortrafalski.com.pl`: tom técnico só com mono, sombra em camadas e poucas imagens.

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

