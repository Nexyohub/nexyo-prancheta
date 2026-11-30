# P0: desligar o pacote automático feito 100% por IA

Repo /Volumes/PortableSSD/nexyo-empresa. pt-BR. Leia antes: o bloco "27/11 20:55 · P0" e o "27/11 21:00" em ~/servicos/hub-orca/recados/para-atlas.md, ~/servicos/hub-orca/comum.md, o CLAUDE.md do repo e o agente `nexyo-prancheta` (.claude/agents/). Worktree própria a partir da main atual: `npm run sessao -- fix/p0-sem-pacote-ia --dash`.

O coordenador já apagou os 270 hub_pacotes e as crm_propostas deles (não é seu; não mexa em produção).

## Fazer
1. `app/crm/descobrir/actions.ts:81` para de chamar `dispararPacote`; o "refazer" de `app/crm/pacotes/actions.ts` também. Procure todo outro chamador de `dispararPacote`/orquestrador de `lib/pacotes` (cron, rota, agente) e desligue.
2. Proposta, demonstração e site proposto só nascem pelo caminho da Prancheta (agente nexyo-prancheta), nunca do orquestrador de lib/pacotes. Não apague o código de lib/pacotes: desligue as entradas (e deixe claro no relato o que ficou morto).
3. Tela Pacotes e o piloto não quebram com a tabela vazia (o piloto lê hub_pacotes nas migrações 20261224/20261226): teste.
- Se precisar SQL: migração nova, idempotente, NÃO aplicada; números ocupados até 20270310 (confira todas as branches). rerere desligado; gen.ts só pelo script.

## Testes
Vermelho antes e verde depois: qualificar um lead em Descobrir não cria linha em hub_pacotes (PGlite/banco local); refazer não dispara; tela Pacotes e piloto com tabela vazia. `nice -n 10`, `--maxWorkers=2`, `nice -n 10 npm run gates`; antes, `pgrep -fl "vitest|node --test"` e `uptime` (espere se 2 bots testando ou carga > 20).

## Limites e relato
Sem push, merge, integrar, deploy, SQL aplicado, ponte instalada ou envio; nunca mostrar .env. Relato no fim de ~/servicos/hub-orca/recados/atlas.md: date, SHA, base, arquivo:linha, testes, gates, não provado, modelo, `ENFILEIRAR p0-sem-pacote-ia|<worktree> sha=<sha> prova=<...> · pendente de revisão do Escudo Hub`. Depois worker_done.

## Atualização 27/11 21:45 (bloco do para-atlas.md)
- No banco há o gatilho `hub_pacotes_ia_desligado` (BEFORE INSERT, devolve NULL), ligado pelo coordenador. NÃO mexa nele, nem em migração que o remova: ele só sai com o caminho da Prancheta no ar e OK do dono. Se quiser, espelhe-o numa migração nova NÃO aplicada, só se o relato disser por quê.
- Com o gatilho, o insert em hub_pacotes "dá certo" e devolve nada: o código não pode criar `crm_propostas` órfã (proposta sem pacote) nem quebrar com retorno vazio. Teste isso (vermelho antes, verde depois).
- Item do coordenador: 201 (o meu é o 206). Um worker só.
