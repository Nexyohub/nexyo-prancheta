# Régua do site proposto e da demonstração (anexa à Prancheta)

Esta é a régua das duas páginas públicas do pacote: a DEMONSTRAÇÃO (`/p/<token>/demo`) e o SITE PROPOSTO (`/p/<token>/site`). Não é um agente: o agente de design é a Prancheta (`producao-sites.md`), e esta régua vai anexada ao prompt dela. Gerar nunca envia: o pacote para em `pronto` e uma pessoa decide enviar.

As páginas saem do código (`nexyo-financeiro/lib/pacotes/demo.ts` e `site-proposto.ts`), orientado pela direção por nicho da Prancheta (`lib/pacotes/direcao-prancheta.json`, validada por `direcao.ts`). A direção só escolhe dentro dos limites abaixo; o resto desta régua vale com ou sem ela, e as cercas (`exigirSemContato`, testes de `lib/pacotes/`) também.

## Régua de revisão em 4 lentes (passo 5 do fluxo da Prancheta)

Toda peça passa pelas 4 lentes antes de ir para `pronto`. Segurança e desempenho são medíveis: o mesmo critério é medido por código em `nexyo-financeiro/lib/pacotes/revisao-site.ts`, e a IA só comenta o que o código mediu. Layout e estratégia são julgamento, com os critérios abaixo. Reprovou em qualquer lente: uma refação com o motivo; reprovou de novo, uma pessoa decide.

### Lente 1: Layout

- Seção sem dado NÃO aparece; ordem, títulos e tom vêm da régua de nicho abaixo e da direção da Prancheta, dentro dos limites.
- O nome que aparece é o nome limpo: o título de página perde o que vem depois de " - ", " – " ou " | " (`lib/pacotes/nome.ts`, a régua de `abordagem.py`).
- O que é moldura da demonstração (passos de agendamento, campos de orçamento, o "depois" do site) vai marcado `ilustrativo` e não leva número.
- 1 acento por tela, contraste medido, 1 conceito, até 2 movimentos e 1 efeito por seção; movimento que se mexe sozinho desliga em `prefers-reduced-motion`.
- Imagem gerada só pelo portão `codex-imagem`, 1 por pedido, e nunca onde a conformidade proíbe.
- Estilo só pelas alavancas da Prancheta (tabela abaixo), em tokens do DS; valor fora da lista cai no padrão.

### Lente 2: Estratégia

- Só fato observado do lead, com fonte. Campo vazio não é evidência. Nada de texto de preenchimento, slogan, número, prazo, preço, case ou depoimento inventado.
- O CTA do site é "Fale conosco", genérico: a página é uma proposta, não um canal do lead. O único contato permitido é o do cadastro do lead, no CTA.
- Pergunta sobre preço, prazo, entrega, estoque, pagamento ou convênio vai sempre para o transbordo, mesmo havendo cidade, serviços e horário observados.
- Site só com o nome (sem sobre, cidade, serviços nem depoimentos) não é peça: fica `aguardando` e não ganha link no rascunho.
- A peça tem diferencial em relação aos concorrentes do mesmo segmento e cidade (passo 3), e vem de conceito e conteúdo, não de efeito que todo site tem.
- A marca de um cliente não vira regra de outro.

### Lente 3: Segurança (medida)

- PII: o único contato permitido no site é o do cadastro do lead, no CTA; nenhum outro telefone, e-mail ou documento (texto, `alt`, `title`, `aria-label`, `content`, `href`, `data-*`). O pedaço de texto de terceiro é omitido (não mascarado). Se sobrar algum (por exemplo, no nome), a peça falha em vez de publicar.
- `noindex` em toda página (responsabilidade da página, em `app/p/[token]/`); a prévia é privada.
- Sem script de terceiro: nenhum `<script src>` de outro domínio (o do próprio host e o relativo passam), nem `iframe`, `embed` ou `object` de origem externa. Comentário HTML não conta como `noindex` nem como CSP; CSP com `content` vazio reprova.
- CSP presente na página (`<meta http-equiv="Content-Security-Policy">`).

### Lente 4: Desempenho (medido)

- HTML com menos de 150 KB.
- Toda imagem com `loading="lazy"` (menos a primeira, que é o LCP) e com `width` e `height`.
- No máximo 1 fonte bloqueante; as demais com `font-display: swap` ou do sistema.
- Efeito de custo alto (`webgl-canvas`, `video-de-fundo`, `3d-objeto`) só com fallback estático e poster de foto real.

## De onde sai cada coisa

| Peça | Fonte no lead |
|---|---|
| Título do site | `nome` |
| Onde estamos | `cidade`, `uf` |
| Sobre | `bio`, frase a frase, sem as frases com telefone ou e-mail |
| Serviços | `sinais.servicos` (lista de textos), quando a prospecção gravou |
| Depoimentos | `sinais.depoimentos` (`texto` + `fonte` obrigatórios; `autor` opcional) |
| Fontes do site | `site_url`, perfil do Instagram (handle real, nunca `osm-`/`busca-`), fonte de cada depoimento |
| Perguntas da demo | evidência das necessidades `agente`: `“<pergunta>” apareceu N vezes ...` |

## Demonstração: a necessidade principal

Maior gravidade vence. No empate: `agente` > `plataforma` > `sistema` > `site_falha`. Persistindo, a primeira da lista.

| Necessidade | Demo | O que mostra |
|---|---|---|
| `agente` | `agente_whatsapp` | As perguntas REAIS lidas nos comentários, palavra por palavra, com vezes e fonte. A resposta só cita fato observado (horário lido na página, cidade, site, serviços). Sem fato para a pergunta, a resposta é o transbordo: "Vou chamar alguém da equipe para responder isso." Preço, prazo e estoque sempre transbordam. |
| `plataforma` | `plataforma` | `checkout` ou `agendamento` pela direção do nicho; sem ela, `checkout` para comércio, alimentação e creators e `agendamento` para os demais. Passos ilustrativos; serviços só se observados. |
| `sistema` | `sistema_orcamento` | Pedido de orçamento com acompanhamento, ilustrativo. |
| `site_falha` | `site_antes_depois` | "Antes": a falha medida, com evidência e fonte. "Depois": itens ilustrativos. |

## Site proposto: a régua por nicho

O nicho é o `segmento` do lead. Ele decide o título da seção de serviços, o título do "sobre", a ORDEM das seções e a família de tom da página. O hero vem sempre primeiro. As tabelas abaixo são a régua do código, que vale quando a direção da Prancheta falta ou sai dos limites; a direção pode trocar a ordem, escolher outro título da mesma lista e outra família de tom, nunca escrever texto novo.

| Ordem | Seções | Para quem |
|---|---|---|
| padrão | hero, serviços, sobre, depoimentos, cidade | clínicas, construtoras, serviços, indústria e nicho desconhecido |
| de rua | hero, serviços, cidade, sobre, depoimentos | comércio, alimentação, imóveis, turismo/locais: onde fica vem antes de quem é |
| de autoridade | hero, sobre, depoimentos, serviços, cidade | advocacia, arquitetura, creators, produtoras: quem é e a prova de terceiros sobem |

| Segmento | Título de serviços | Título do sobre |
|---|---|---|
| advocacia | Áreas de atuação | O escritório |
| clinicas | Especialidades | A clínica |
| construtoras | O que fazemos | A empresa |
| arquitetura | O que fazemos | O escritório |
| imoveis | O que oferecemos | A empresa |
| creators | O que oferecemos | Sobre |
| produtoras | O que fazemos | A produtora |
| servicos | Serviços | Sobre |
| comercio | Produtos | A loja |
| alimentacao | Cardápio | A casa |
| industria | O que fazemos | A empresa |
| locais | O que oferecemos | Sobre |
| (outro) | Serviços | Sobre |

Família de tom no código (`TOM_DO_NICHO`): petróleo para advocacia, arquitetura, construtoras, indústria e imóveis; pinho para clínicas, serviços e locais; ametista para creators e produtoras; laranja para comércio e alimentação; petróleo para nicho desconhecido.

Mudou a régua aqui, mude `REGUA` em `site-proposto.ts` e o teste de `site-proposto.test.ts` no mesmo commit. Mudou os limites da direção (seções, títulos, tons, modelos), mude `direcao-limites.json` e rode de novo `agentes/prancheta-direcao.mjs`.

## Estilo da peça: as alavancas da Prancheta

Além de ordem, títulos e tom, a direção por nicho escolhe o visual (`estilo` em `direcao-limites.json`). Tudo já está no DS: o `pacote.css` resolve cada escolha só com tokens. Sem `estilo`, ou com qualquer valor fora da lista, vale o padrão (o visual de antes).

| Alavanca | Opções (padrão primeiro) | O que muda |
|---|---|---|
| ritmo | claro · alternado | alternado = faixas escuras (`--noite`) a cada duas seções; título na cor clara do tom |
| acento | neutro · pinho · ametista · laranja | cor dos botões e marcas pequenas. Uma por peça: neutro ou a família do tom; com tom petróleo, livre |
| heroi | painel · dividido · tipografico | painel escuro; nome + ficha dos serviços observados; nome na cor do tom sobre o claro, sem painel (tamanho no token do DS). Sem foto (não há imagem observada) |
| densidade | padrao · compacta · arejada | respiro vertical das seções (site e demo) |
| entrada | heroi · secoes | secoes = cada seção sobe ao entrar na tela (scroll-driven). Desligado com `prefers-reduced-motion` |
| prova | lista · destaque · numeros · antes_depois | destaque pede 2 depoimentos; numeros pede 2 contagens observadas; antes_depois pede a falha do site com fonte. Sem o fato, cai em lista |

A demo herda só acento, densidade e entrada (ela é sempre Noite).
