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
