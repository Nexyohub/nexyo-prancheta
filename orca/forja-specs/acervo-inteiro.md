# Item 216 (parte da Forja): acervo.mjs --nicho devolve o print inteiro

Repo /Volumes/PortableSSD/nexyo-empresa. pt-BR. Leia o bloco "27/11 22:30 · Prancheta: acervo sem print do site inteiro" em ~/servicos/hub-orca/recados/para-atlas.md (item 4 é o seu), comum.md e o CLAUDE.md do repo. Worktree própria a partir da main atual: `npm run sessao -- fix/acervo-print-inteiro`.

## Fazer
- `acervo.mjs --nicho` devolve o print inteiro quando existir no site (`print-1440-inteiro.jpg` e `print-390-inteiro.jpg`, em /Volumes/PortableSSD/prancheta-acervo/sites/<site>/); sem ele, segue devolvendo `print-1440.jpg`/`print-390.jpg` como hoje. Diga no retorno qual veio (campo claro).
- Mexa só em `acervo.mjs` e `agentes/test/acervo.test.mjs` (e `juntar-acervo.mjs` com o teste dele, se precisar). NÃO edite `capturar.mjs` (é da Prancheta).
- Testes com pasta temporária (sites falsos com e sem o inteiro); não escrever no acervo real.

## Limites e relato
`nice -n 10`, 2 workers nos testes da área; antes, `python3 ~/servicos/orca-zelador/trava_carga.py`, `pgrep -fl "vitest|node --test"` e `uptime`. Sem push, merge, integrar, publicar ou SQL. Relato no fim de ~/servicos/hub-orca/recados/atlas.md: date, SHA, base, arquivo:linha, testes, não provado, modelo, `ENFILEIRAR acervo-print-inteiro|<worktree> sha=<sha> prova=<...> · revisão do Prisma (grupo 4)`. Depois worker_done.

## Base nova (28/11 01:32)
A main é 0a4ee7c1 (trava de standby no ar; 20270151_whatsapp_standby_antigo e 20270156 aplicadas em produção). Entregar sobre ela em linha reta, sem merge, gen.ts pelo script. Migração que mexa nas funções do piloto, ponte ou campanha ancora nos corpos de DEPOIS da 0156, com teste nessa ordem. Nunca reaplicar a 20270151_whatsapp_standby_antigo depois da 156.

## Base atual (28/11 02:47)
A main agora é f2dbd75a (fim de semana integrado; 20270360 aplicada). Use f2dbd75a onde diz 0a4ee7c1; migração nova ancora depois da 20270156 e da 20270360. O conserto do descadastro (fix/descadastro-falso) mexe em lib/crm/atendente.ts, decidir.ts e servico.ts: não reescrever essas linhas; se precisar, apoiar-se nele.
