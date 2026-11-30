# A citação é a frase inteira do material, não um trecho dele
Data: 2026-11-25 · Área: Hub / Prancheta (escritor IA do pacote: site, demo, proposta e relatório)
Continua: [[2026-11-25-texto-de-ia-trecho-literal-nao-lista-negra]]

## O problema
A F1 ensinou que o texto que pode ser literal tem de ser literal. A Prancheta seguiu essa regra: cada frase do escritor IA trazia uma citação literal do material, conferida com limite de palavra. Na revisão r3 do 2d9c3b65, a citação continuava literal e mesmo assim afirmava o contrário do material:
- "Frete e instalação: não incluídos." → frase "Frete e instalação.";
- "Deixamos de atender obras comerciais." → "Atender obras comerciais.";
- "Entregamos em Curitiba apenas mediante contrato." → "Entregamos em Curitiba.".

A trava olhava a negação só ANTES do trecho. O primeiro conserto pensado foi olhar também depois e aumentar a lista ("ninguém", "apenas", "mediante"). Isso é a lista negra da F1 de novo, e sempre falta uma forma: "salvo", "exceto", "sujeito a", "a partir de".

## A abordagem
1. A causa não era a lista de negações, era o tamanho da citação. Um trecho da frase pode inverter o sentido, e a frase inteira não pode.
2. Por construção: a citação tem de ser UMA FRASE INTEIRA do material. A frase termina em `.`, `!`, `?` ou quebra de linha, ou é um item. Dois-pontos e vírgula não cortam, e por isso "Frete e instalação: não incluídos." só se cita com o "não" junto.
3. A frase escrita traz todas as palavras da citação, na mesma ordem, e só pode tirar artigo. Fora da citação só entram artigo, preposição simples e "e". As conjunções "se", "quando", "mas", "ou", "que" e "até" saíram porque também trocam o sentido ("Se atendemos obras comerciais.").
4. A lista `NEGACOES` saiu do código. Nada procura "não" em volta da citação.
5. Junto: a mesma frase do material não entra duas vezes no site, o `ehCadastro` não apaga parêntese que tenha conteúdo além do cadastro, e a resposta da demo é uma frase do material com um rótulo fechado (para não ficar só colagem).

## Decisões de julgamento
- Herói e títulos: se a frase inteira é longa demais, o campo fica de fora ou usa rótulo ou nome. A citação nunca é cortada.
- Nada afrouxou para compensar. O pedido ao escritor foi ajustado para ele saber que cita frases inteiras.
- O custo é texto mais extrativo, com frases do lead em sequência. É o preço de não afirmar o contrário do que o lead diz.

## Regra reusável
Ao conferir texto de IA contra uma fonte, a unidade da citação é a frase inteira da fonte, não uma janela de palavras. Um recorte literal ainda pode mentir, e a frase inteira carrega a própria negação e a própria restrição.

## Ajustes da r4 (onde a "frase inteira" ainda vazava)
A revisão r4 do b50c3690 mostrou que a regra só vale se o segmentador acertar onde a frase acaba. Ele cortava cedo demais e criava "frases inteiras" que eram pedaços:
- **Reticências:** "Atendemos obras comerciais... somente com contrato assinado." virava duas frases, e a primeira afirmava sem a restrição. Agora "..." e "…" não cortam (`partirEmFrases`). O "…" ainda cai no alfabeto fechado da peça.
- **Pergunta:** "Atendemos obras comerciais?" (com o "Não." depois) virava a afirmação "Atendemos obras comerciais.". Agora frase que termina em "?" nunca é citável, nem como título do herói (`ehPergunta`, motivo `pergunta`).
- **Abreviação:** "ex." cortava "Não atendemos obras industriais, ex. obras comerciais e residenciais.". Agora há a lista fechada `ABREVIACOES` (ex, p, Dr, Dra, Sr, Sra, nº, etc, Ltda, Av, R e as da mesma família), com teste.
- **Título e corpo:** título sem pontuação final + o primeiro corpo viram uma unidade só ("Frete e instalação" + "Não incluídos." = "Frete e instalação Não incluídos."). Título com dois-pontos vai na frente de cada item ("Não atendemos: Obras comerciais"). Não se junta título de seção conhecida (sobre, serviços), o nome da empresa (ou a marca, parte dele: "Clínica Exemplo" colava em "Cuidado completo..." no herói do ensaio) nem depoimento. Coube em ~17 linhas em `material.ts`.
- O escritor e a régua usam o MESMO segmentador. Se fossem dois, a frase inteira citada pela régua seria "duas frases" para a trava de "uma frase por item".
- **Demo:** o texto do antes e depois diz onde o achado foi visto pela fonte da evidência ("no Instagram", "no site"), não "no site" fixo, porque o lead sem site tem o achado no Instagram. A resposta do agente precisa dividir uma palavra de conteúdo com a pergunta, e sem material que responda vira transbordo com só o rótulo fechado.

## Residual aceito e revisão humana (decisão da coordenação, 25/11)
- A classe **"unidade que depende da vizinha"** é residual aceito: o sentido de uma frase pode depender de outra (o item sob um título que não tem dois-pontos, a resposta "Não." depois de uma pergunta de FAQ, o parágrafo que nega o anterior). Não se caçam mais variações dela por código.
- Por isso a **revisão humana antes do envio passa a ser obrigatória**. A trava fecha o que é decidível por construção, e a pessoa fecha o que depende de ler o contexto.
- Também ficaram de fora, por estarem fora do escopo a–f: a remoção de artigo que muda o sentido em casos raros ("de segunda a sexta"; P2-3 da r4) e a lente que ainda aceita citação parcial sem efeito hoje (P2-4).
