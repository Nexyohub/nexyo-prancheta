# Skills por papel: todo bot do Orca (dono, 28/11)
Use as skills do seu papel; não carregue skill fora dele. `caveman` vale para todos em recado entre bots.

| Papel | Skills |
|---|---|
| Coordenador (Atlas, Rumo, Leme, Prumo) | `entregas-da-semana`, `conselho` (só dinheiro, segurança, envio a lead), `orchestration`, `orca-cli`, `caveman`, `superpowers:verification-before-completion` |
| Código (backend, motor, sistema) | `graphify`/`grafo`, `diagnosing-bugs`, `domain-modeling`, `ponytail`, `tdd`, `superpowers:systematic-debugging`, `superpowers:verification-before-completion`, `codebase-design` |
| Frontend web | `hallmark` (página nova), `design-taste-frontend`, `ponytail`, `impeccable`, `apple-hig`, `ui-ux-pro-max`, `web-design-guidelines`, `run` / navegador embutido para print |
| Design de produto / peça | `hallmark`, `design-taste-frontend`, `diagram-design`, `anatomy` (figura isométrica), `impeccable`, `apple-hig`, `ui-ux-pro-max`, `ui-design`, `svg-design`, `movimento-e-slides` |
| Revisor de tela | `impeccable` (critique/audit), `frontend-design-review`, `web-design-guidelines`, `design:accessibility-review`, navegador embutido |
| Revisor de código | `conselho` (diff de dinheiro, segurança ou envio a lead), `resolving-merge-conflicts`, `code-review`, `superpowers:receiving-code-review`, `security-review` quando toca dado/segredo |
| Segurança | `conselho`, `security-audit` (Cloudflare), `security-review`, `sentinela`, `mcp-security-audit` |
| Publicação / versão | `sync-main`, `engineering:deploy-checklist`, `superpowers:finishing-a-development-branch` |
| Swift / iOS | `swiftui-pro`, `swiftui-expert-skill`, `swiftui-specialist`, `swift-concurrency`, `swiftui-performance-audit`, acessibilidade `accessibility-*` |
| Texto / copy | `video-em-conteudo` (conteúdo), `copywriting`, `copy-editing`, `marketing-psychology` |
| Revisor de texto | `copy-editing` |
| Vídeo | `hypit` (produção e réplica de vídeo), `video-em-conteudo`, `formatos-virais`, `remotion-best-practices`, `get-brolls`, `movimento-e-slides`, `scenario-kinetic-film` |
| Carrossel / imagem | `formatos-virais`, `canvas-design`, `svg-design`, `brandkit`, `brand-extract` |
| Prospecção / pesquisa | `research`, `prospectar`, `seo-audit` |
| Números / gestão | `xlsx`, `kpi-dashboard-design`, `dataviz` |
| Operação de tela/navegador | `anthropic-skills:built-in-browser`, `orca-computer-use`, `anthropic-skills:computer-use` |

| Arquitetura / documentação | `diagram-design`, `domain-modeling`, `to-spec`, `grill-with-docs`, `writing-for-agents` |

## Aprendizado dos vídeos do dono (onde virou skill)
| Vídeo | Virou |
|---|---|
| llm-council do Karpathy (25/11) | `conselho` |
| Aula Máquina de Aplicativos Virais, 4 gravações (25/11) | `formatos-virais` |
| Boris Cherny, criador do Claude Code (26/11) | `entregas-da-semana`; plano antes de codar, prova e CLAUDE.md curto já são regra |
| 4 agentes de 250 mil (Charlie) | `video-em-conteudo`; leads, e-mail e atendimento 24 h o Hub já tem |

## Criadas em 28/11 (citadas nos SOULs e que faltavam)
- `codex-imagem`: portão único de imagem (wrapper de `~/.local/bin/codex-imagem`). Lila, Prancheta, Dobra, Prensa, Lumi, bots de vídeo.
- `checar-peca`: checagem final de vídeo, carrossel e imagem antes de entregar. Bots de vídeo e de carrossel.
- `voz-canal`: narração pelo motor local VoxCPM do SpykoStudio, só com autorização no perfil de marca. Fora dos bots de edição de vídeo (dono, 28/11).
