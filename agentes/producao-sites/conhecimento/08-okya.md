# 08 — O que o projeto Okya ensinou (método, não marca)

**Procedência:** cliente Okya (out–nov/2026), pasta `/Volumes/PortableSSD/SpykoStudio/clientes/okya/`
(repo SpykoStudio, `main`). Fontes abaixo por caminho; leia a fonte quando precisar do detalhe. Este doc
NÃO cola os arquivos: guarda só as regras que valem para qualquer site de lead.

**Cerca:** cor, logo, fonte, orb, névoa, esfera de partículas e cases são da marca Okya e **não** viram regra
geral. Num lead, a paleta é a do nicho (`tom` da direção) e o conteúdo é o observado.

## Fontes (caminho → o que tem)

| Caminho (dentro de `clientes/okya/`) | O que tem |
|---|---|
| `04-design-system/REGRAS.md` | travas com valor (cor, tipo, espaço, interação, motion, efeitos), em tabelas faça/não faça |
| `04-design-system/DECISOES.md` | 33 decisões numeradas, cada uma com data e quem pediu; a mais nova substitui a antiga pelo número |
| `04-design-system/tokens.json` (+ `tokens.css`) | tokens: cor, fonte, tamanho, peso, espaço, largura, gutter, raio, motion |
| `03-referencias/padroes.md` | padrões destilados por seção (hero, serviços, cases, prova, CTA, nav, motion) com o nº da referência |
| `03-referencias/VOTOS-CHICO.md`, `PESQUISA.md`, `ELEMENTOS.md`, `estrutura-interativa.md` | votação do cliente (14 sim, 16 não), pesquisa de referências, 33 elementos com receita |
| `07-site/ROTEIRO-NARRATIVO.md`, `07-site/COPY.md`, `07-site/fichas/` | arco narrativo de 10 capítulos, copy por seção, ficha por seção e `_referencia-visual.md` |
| memórias `okya-site-segue-estrutura-nexyo`, `okya-briefing-tem-que-levar-as-referencias`, `referencia-e-fonte-nao-clima` | as três reprovações do dono e o que mudou no método |

## Regras que valem para qualquer site de lead

### 1. Referência é fonte, não clima
- O briefing de tela nomeia as referências **por caminho ou URL** e a régua de comparação. "Aplicar o DS" ou
  "no nível de X" sozinho gera site genérico (Okya reprovada em 03/11; LP reprovada em 10/11).
- Extrai a referência ao vivo (seções, CSS computado, efeitos, mídia) e escreve o mapa referência → página
  **antes** de construir.
- Pronto = folha lado a lado **captura nossa × captura da referência**, por seção, em 1440 e 390 px. Teste verde
  não mede fidelidade; revisão só de diff não serve.

### 2. Narrativa: a página conta, não empurra
- Sem arco dor → agitação → oferta, sem CTA em toda seção, sem urgência. O convite fica no **header e no fim**.
- A empresa diz quem é e como pensa antes do que vende. Serviço vira princípio ou retrato quando o nicho pede.
- Hero centralizada, pouco texto: título curto, 1 linha de apoio, no máximo 2 CTAs.
- Narrativa/ordem e visual podem vir de referências diferentes; o briefing diz qual vale para quê.

### 3. Fato com fonte (mesma régua do `designer.md`)
- Copy só do site real ou do briefing; nada de slogan, número, case ou depoimento inventado.
- Na peça de lead, falta de dado = a seção **não aparece** (nunca `[NEED]` nem placeholder em página pública).

### 4. Régua visual que viaja (valores como ponto de partida)
- **1 acento por tela**: a cor forte vai no CTA principal, foco e seleção; o resto é fantasma com borda. Nunca
  dois botões cheios na mesma dobra.
- **Contraste medido**: texto ≥ 4,5:1, texto grande ≥ 3:1; acento claro nunca como texto sobre fundo claro.
  Anote o par e a razão, como na tabela de contraste das REGRAS.
- **Hierarquia por tamanho e peso, nunca só por cor.** Corpo 16 px, altura 1,6, medida ≤ 68 caracteres.
- **Grade 4/8** (4, 8, 12, 16, 24, 32, 48, 64, 96, 128); seção com 96 px de respiro no desktop e 64 px no celular.
- **Borda de 1 px separa; sombra só em overlay.**
- **Interação**: alvo ≥ 44 × 44 px, foco visível em todo controle, hover de 150–200 ms só em borda/opacidade.
- **Motion**: entrada de seção uma vez (fade + 16–24 px, ~600 ms); **1 efeito por seção**, nunca atrás de
  texto corrido; tudo para com `prefers-reduced-motion`; nada rodando fora da tela.
- **Ritmo**: alternar seções escuras e claras ajuda a leitura; site escuro do começo ao fim cansou o cliente.
- O que perdeu na votação e vale evitar em lead: cena 3D imersiva, personagem/mascote 3D na página, serifa
  editorial de moda, objeto que só gira sem ideia, ondas genéricas.

### 5. Decisão registrada, não lembrada
- Toda escolha de design entra numerada, com data e quem pediu; a nova diz qual substitui. Conflito entre
  referência e DS vira pergunta ao coordenador, não escolha calada (ver `fichas/_referencia-visual.md`).

## Como a Prancheta usa isto no Hub
- **Direção por nicho** (`prancheta-direcao.mjs`): as seções 2 e 4 orientam a ordem (quem é antes do que vende,
  nos nichos de autoridade) e a família de tom (1 acento, contraste).
- **Reconstrução/peça de alta fidelidade** (`06`): a seção 1 é o método; a 3 é a cerca.
