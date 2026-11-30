# 09 — Galerias de referência (Framer e dark.design)

**Fontes (23/11/2026):** galeria do Framer, 8.073 sites; dark.design, 247. Total 8.320 (7.973 únicos). Varridos sem erro: 7.605; com erro: 368, cada um com motivo (redirect externo, 404, robots indisponível e outros). Estudo visual: amostra de 430 (dark.design inteiro + os 6 mais recentes de cada categoria do Framer). Dados em `referencias/` (`contagens.json` é a fonte de todo número e exemplo de `09`, `10`, `11`; `INDICE.md`, o método). **A coleta respeita o robots.txt** das galerias e dos sites varridos, inclusive sem `?sort=` no Framer; robots indisponível ou proibido não se contorna e vira erro.

**A referência inspira, não se copia.** Estrutura, ritmo, tipografia e efeito viajam como método; texto, imagem, logo e marca do exemplo nunca entram na peça. A conformidade e a régua do `designer.md` vencem a galeria. Marca de cliente não vira regra de outro (`00`, `08`).

## Como consultar

```
node referencias/buscar.mjs --nicho X --movimento Y --conceito Z --limite N
```
Flags: `--nicho --categoria --estilo --movimento --conceito --limite`. Nichos: advocacia, arquitetura, produtoras, creators, clinicas, alimentacao, imoveis, turismo, comercio, servicos, tech, outros. Movimento: slug do `10`; conceito: slug do `11` (só alcança a amostra de 430). Achar 3 a 5 referências do nicho e estudar a estrutura.

## Contagens (nicho sobre os 8.320; plataforma e feature sobre os 7.605 varridos)

- **Nicho:** serviços 3.563 · tech 1.634 · creators 1.028 · clínicas 636 · turismo 394 · comércio 359 · imóveis 186 · arquitetura 166 · outros 127 · alimentação 88 · produtoras 77 · advocacia 62.
- **Plataforma:** framer 7.239 (95,2%) · outros 215 (2,8%) · next 99 (1,3%) · webflow 35 (0,5%) · wordpress 14 · shopify 3.
- **Features:** faq 33,5% · depoimento 32,1% · formulário 29,9% · blog/cms 26,9% · preço 23,4% · agendamento 19,3% · modo-escuro 19,2% · carrossel 16,1% · i18n 14,7% · logo-wall 13,8% · mapa 8,0% · loja 1,7%. Feature comum não vira seção sem dado do lead.

## Atalho por nicho (tom e conceito de cada um em `producao-sites.md` e `por-nicho.md`)

- **advocacia**: aslegal.ae, ingram.legal, kanzleikoschel.de.
- **arquitetura**: studioarvia.com, hglandscapes.co.uk, stevewilliamslandscapes.com.
- **produtoras**: docontent.co, bildmarke.tv, chasingutopiafilm.org.
- **creators**: pixelwrld.co, contralabs.com, yugeisha.com.
- **clínicas**: splot-gabinet.pl, joannaskrok.pl, htherapie.ca.
- **alimentação** (rua; foto-cheia, retro, cor quente): lyssaigon.com, velawater.tosinpeter.dev, twogoodbowls.com.
- **imóveis**: chandrarang.com, putatangateway.com, discovercanaan.com.
- **turismo**: jerseyshoreremediation.com, zaventemateliers.com, robertssurveyors.com.
- **comércio**: eleveight.supply, lddlm.com, alicechosovich.com.
- **serviços**: framer.university, pionect.com, amrsandouka.com.
- **tech**: blitzit.app, framercursor.com, v7labs.com.

Ordem de seções e tom seguem a régua de nicho (`producao-sites.md`, `00`); a galeria só ajuda a escolher efeito e composição.

## Ferramentas avaliadas (LPZBOX+IA, 23/11/2026, só GET público)

**Usar (grátis):** Motion Prompts (GSAP/WebGL); Jiro (seção vira prompt); Unicorn Studio (shader; medir, `05`); ShaderGradient (= `mesh-gradient`); React Bits (MIT); 60fps Design; Godly (3ª galeria). **Parcial:** 5S Design, GetLayers (só referência). **Não:** MotionSites AI, Replit Gallery. **Manual, sem burlar desafio:** Figma Make Gallery, Landing Love, Design Spells.
