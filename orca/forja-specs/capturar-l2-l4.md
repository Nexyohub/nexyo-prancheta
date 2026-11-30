# capturar.mjs L2-L4 (Prisma 03:07) — lote do Ronaldo NÃO liberado

Repo /Volumes/PortableSSD/nexyo-empresa, worktree nova a partir da main ATUAL (hoje e6c47571, com c3d05d03 e 970ff973; confira `git log -1 main`). Commit NOVO, linha reta, sem merge. Arquivo: agentes/producao-sites/referencias/capturar.mjs (é da Prancheta: se houver sessão dela viva nele, PARE e relate). Leia INTEIRO o bloco "2026-11-28 03:07 Prisma · revisão item 216" em ~/servicos/hub-orca/recados/atlas.md.

## Fazer (só L2-L4)
- L2: `chromium.launch` (capturar.mjs:208) com `chromiumSandbox: true`; nunca desligar calado (se não subir, erro claro dizendo para rodar em VM/contêiner sem credenciais). Teste com 3 sites (páginas locais em pasta temporária).
- L3: status HTTP >= 400 (capturar.mjs:132) vira erro e NÃO grava JPG; 2ª rodada repete. Teste com 404 e 500 locais.
- L4: no teto do site (:215-216), a captura abandonada não pode gravar (:170) depois de o log dizer teto-do-site. Teste.
- L1 e L5 (a .proposta do Ronaldo) ficam para depois: NÃO mexer. NÃO rodar o lote do Ronaldo e NÃO editar resultados/para-o-ronaldo.md nem a .proposta.
- Testes: node --test de capturar, acervo, juntar-acervo, prancheta-direcao e prancheta-site; vitest lib/agentes; antes `python3 ~/servicos/orca-zelador/trava_carga.py` em 0, pgrep, uptime, `nice -n 10`. Nada de rede externa nos testes.

## Proibições
Sem push, merge, integrar, deploy, lote; não commitar package-lock.json fora do git; nunca .env.

## Relato
Fim de atlas.md: date, SHA, arquivo:linha de L2-L4, testes antes/depois, não provado, modelo, `ENFILEIRAR capturar-l2-l4|<worktree> sha=<sha> prova=<...> · revisão curta do Prisma (modelo diferente do autor); lote NÃO liberado (L1, L5)`. Depois worker_done.
