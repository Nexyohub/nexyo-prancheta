# 10 — Movimento e animação (catálogo medido)

n e % sobre os **7.605 sites varridos** (`contagens.json`). `sticky-scroll` e `webgl-canvas` vêm de heurística de HTML e **superestimam**: "aparece no código", não "o usuário vê". Viés: 7.239 (95,2%) são Framer, que já traz entrada e scroll prontos. Regras: 1 efeito dominante por seção (`03`, `08`); `prefers-reduced-motion` desliga o que se mexe sozinho; medir (`05`). 

### `entrada-ao-aparecer` — Entrada ao aparecer
**64,2% (4.884).** Cabe em todo nicho, o mais seguro em autoridade. Não: em tudo ou acima da dobra (atrasa o LCP). Custo: baixo (opacity/transform). Ex.: framer.university, eleveight.supply, blitzit.app. Rec.: 12–24 px, 400–600 ms, ease-out, uma vez só; hero já visível.

### `sticky-scroll` — Seção que gruda
**48,9% (3.720).** Cabe: tech, serviços, portfólio. Não: turismo e comércio de rua, mobile curto. Custo: médio (layout em scroll). Ex.: blitzit.app, pionect.com, kitro.ch. Rec.: `position: sticky` + 3 a 5 painéis; no celular, lista empilhada.

### `marquee/ticker` — Faixa em loop
**34,9% (2.657).** Cabe: tech, serviços, alimentação, comércio. Não: advocacia, arquitetura, clínicas. Custo: baixo (transform CSS). Ex.: blitzit.app, kitro.ch, twingate.com. Rec.: lista duplicada, `translateX(-50%)` linear, 30–60 s, pausa no hover e em reduced-motion.

### `scroll-suave` — Scroll suave (inércia)
**30,4% (2.309).** Cabe: arquitetura, advocacia, imóveis, produtoras. Não: âncora, formulário, leitura rápida, página curta. Custo: médio (pode quebrar âncora, teclado e `sticky`). Ex.: pionect.com, twingate.com, contralabs.com. Rec.: lenis moderado, desligado em reduced-motion e no toque.

### `webgl-canvas` — Canvas WebGL
Cena ou shader em `<canvas>`. **14,8% (1.124).** Cabe: tech, creators, produtoras, hero abstrato (`mesh-gradient`, `neon-globe`, `03`). Não: arquitetura, imóveis, turismo, clínica (foto real vende mais). Custo: **alto**. Ex.: eleveight.supply, edgegenconsultancy.com, madebyeightsix.com. Rec.: 1 canvas, `devicePixelRatio` limitado, pausa fora da tela, fallback estático.

### `keyframes-css` — Loop em CSS
**13,7% (1.043).** Cabe: comércio, tech, alimentação, playful. Não: advocacia, arquitetura (movimento sem função). Custo: baixo se só transform/opacity. Ex.: contralabs.com, framer.com, edgegenconsultancy.com. Rec.: loop de 6–12 s, elemento decorativo.

### `hover-3d` — Inclinação 3D no hover
**8,7% (658).** Cabe: creators, produtoras, portfólio, produto. Não: advocacia, clínica, toque. Custo: baixo a médio. Ex.: contralabs.com, madebyeightsix.com, yugeisha.com. Rec.: `perspective` + `rotateX/Y` de poucos graus; sem informação só no hover.

### `video-de-fundo` — Vídeo de fundo
**5,5% (418).** Cabe: produtoras, turismo, imóveis de alto padrão, hospitalidade (`video-hero` do `11`). Não: sem vídeo real do lead (não gerar), clínica, advocacia. Custo: **alto** (peso, dados). Ex.: framer.university, cuewake.app, costapalmas.com. Rec.: `muted playsinline loop`, poster de foto real, vídeo curto comprimido; off em reduced-motion e economia de dados.

### `transicao-de-pagina` — Transição entre páginas
**2,6% (196).** Cabe: portfólio, creators, marca forte. Não: poucas páginas. Custo: médio; exige app de página única. Ex.: theprincehouses.com, secondstargames.co.uk, epicrafting.ro. Rec.: 300–500 ms, sem bloquear o clique.

### `parallax` — Paralaxe
**2,4% (179).** Cabe: foto-cheia de turismo, imóveis, advocacia discreta. Não: tipografia pequena ou texto sobre a camada que se mexe. Custo: médio. Ex.: yugeisha.com, prajnahealing.com, lyssaigon.com. Rec.: uma camada de fundo, ≤10–15% da altura, nunca no texto.

### `cursor-custom` — Cursor personalizado
**1,8% (139).** Cabe: produtoras e portfólio criativo. Não: clínica, comércio, alimentação, toque. Custo: baixo. Ex.: zaventemateliers.com, bildmarke.tv, marketingplatforma.ba. Rec.: só realce em links, `pointer: fine`; nunca esconder o cursor nativo em formulário.

### `texto-dividido` — Texto dividido (linha/palavra/letra)
**0,6% (49).** Cabe: título de hero em comércio de marca, tech, produtora. Não: parágrafo longo. Custo: baixo. Ex.: framer.com, corabperformance.com.br, fey.com. Rec.: por linha, `aria-label` com o texto inteiro, só no título principal.

### `scroll-timeline-css` — Animação ligada ao scroll em CSS
**0,3% (25).** Cabe: revelar, progresso e paralaxe leves. Não: sem fallback estático. Custo: **baixo** (compositor). Ex.: kestrel.gua.studio, loops.so, byfugu.com. Rec.: `@supports (animation-timeline: view())`, estado final como base.

## Libs de movimento

**lenis** (2.047, 26,9%): scroll suave. **lottie** (206, 2,7%): vetor animado para ícone; pesa com JSON grande. **gsap** (118, 1,6%) e **scrolltrigger** (133, 1,7%): sequência e cena presa ao scroll. **rive** (55): animação por estado. **three** (36), **spline** (35), **unicorn-studio** (32): 3D e shader, custo alto, só em hero único com fallback. Na prévia estática: CSS e `scroll-timeline-css`; lib só se justificar o peso.
