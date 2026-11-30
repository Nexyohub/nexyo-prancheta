# Projetos e agentes (plugin do Orca)

Painel lateral **só de leitura** de Reluz, NexyoHub, Nitro-Content e Syde. Telas: **Geral** (um cartão por projeto, com alerta de parado há mais de 2 h), **Agentes** (por grupo), **Hub** (processos além de código) e **Você** (o que espera o dono). Lê a cada 30 s, só com o painel visível. Não aciona bot, não altera arquivo e não chama modelo; a única escrita é o token no cofre do próprio plugin.

## Tela
Painel **HTML** do pacote (`panel/`, sem `"ui": "components"`), no desenho da referência do dono (direção da Prancheta, 29/11; cores em `panel/tokens.css`). O dado vem do worker por `plugin.request`. Tudo o que se decide antes de desenhar está em `src/resumo.ts` (testado); `panel/` só desenha. Texto de fora entra como nó de texto (`panel/dom.ts`), nunca como HTML. Link só por clique e só `https`. Nada vem de fora do pacote.

✓ só quando todas as fontes da conta respondem e o dado é fresco (menos de 2 min); sem fonte aparece escrito e não conta como zero. A ponte **nunca** sai ✓ aqui: o Mac só vê o processo, não a conexão do WhatsApp. Idade: horas até 48 h, depois dias; acima de 7 dias, "há +7 dias". Na fila, a idade é o tempo **no estado atual** (coluna `desde`), não a falta de atividade.

**Gráficos** (SVG próprio; contas em `src/graficos.ts`, desenho em `panel/desenho.ts`): linha nos cartões do resumo, rosca de estado dos agentes, anel de respondidas em 24 h, barras por projeto, mensagens por hora e funil do Atendimento. A linha de 7 dias usa só o que está aberto hoje e tem data; não é histórico do que já foi resolvido. Sem fonte não vira zero; sem dado fresco o anel some.

`orca plugin check` não desenha painel HTML: a conferência da tela é por `orca plugin shot`.

## Fontes
| Dado | De onde |
|---|---|
| Agentes, estado, tarefa, branch | `orca bot list`, `worktree ps`, `automations list`, `automations runs --limit 100` |
| Fila do Reluz | `~/estudo-wt/_coord/PRONTAS.md` (só estado, máquina, id e data); último relato = nome e hora do `.md` mais novo da pasta |
| Grupos do Hub | `~/servicos/hub-orca/equipe.json` (Nitro e Syde: o parêntese da descrição do bot) |
| Último relato, pedidos ao dono | `~/servicos/{hub,nitro,syde}-orca/recados/` (nome e hora do arquivo; do `para-coordenador.md`, só hora e código) |
| Atendimento | `GET /api/hub/helena/ao-vivo` (só números e horas: conversas, respondidas, alarme, as duas medianas, mensagens por hora e funil). Com o cofre do plugin vazio, copia o `HUB_PAINEL_TOKEN` de `~/.nexyo/hub-painel.env` (o mesmo do `local.helena-ao-vivo`); sem o arquivo, dá para colar no painel. Se o token for trocado e o Hub recusar, cole o novo no painel |
| Prospecção | `ferramentas/prospeccao/data/` (tamanho da lista, créditos do dia, datas) |
| Publicação | `ssh reluz-vps cat /opt/nexyo-hub/app/COMMIT` (a cada 5 min) e `git rev-parse main` |
| Ponte | `launchctl list br.com.nexyohub.wa-ponte` |

**Sem fonte** (aparece escrito "sem fonte", nunca zero): abordagem enviada hoje e teto por canal; `visto_em` da ponte no Hub; saldo de créditos e rodadas da VPS; tarefas bloqueadas de NexyoHub, Nitro-Content e Syde (não têm fila de estado).

## Dado de lead
O worker lê só campos de uma lista fechada; prompt, resposta, prévia, nota e corpo de recado não são lidos. **Título de tarefa, nome de automação, branch, id da fila e nome de arquivo nunca saem como texto**: sai o código (`S7`, `item 539`), a linha do arquivo ou o nome de um bot conhecido (`src/codigo.ts`). Como texto só saem o **nome do bot** e o **nome do grupo** (configuração do time), e os dois passam por `src/limpar.ts`. Limite: um nome de lead solto, usado como nome de bot ou de grupo, passaria. `src/worker.test.ts` prova cada campo e cada regra com isca fictícia que chega de verdade à saída.

```sh
orca plugin test .                      # testes
orca plugin check .                     # confere o manifesto
orca plugin install "$PWD"              # mostra a impressão digital; repetir com --approve <ap1-…>
orca plugin open local.painel-projetos
orca plugin uninstall local.painel-projetos   # desinstalar
```
