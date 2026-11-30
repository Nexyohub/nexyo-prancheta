# MANIFESTO — inventário da exportação da Prancheta

Exportado em 30/11/2026 de `nexyo-empresa` (main `b7374374`) e das pastas da Prancheta fora do git.
Cada arquivo deste repositório aparece abaixo com a origem. Os caminhos do monorepo foram mantidos iguais
(`agentes/`, `nexyo-financeiro/`, `ferramentas/hub-mcp/`, `docs/`…) para os imports relativos continuarem valendo.

## Como a lista foi montada
1. `git grep -il -e prancheta -e producao-sites main` em todo o monorepo (docs, nexyo-financeiro, infra, ferramentas).
2. `agentes/` inteiro (o runtime: daemon, lib, permissões, prompts, testes; a Prancheta roda dentro dele) e `ferramentas/hub-mcp/` inteiro (importado por `agentes/prancheta-site.mjs`).
3. Fechamento de imports de `nexyo-financeiro/lib/pacotes/prancheta.daemon.tsx` e `sem-site.daemon.tsx`, medido pelo metafile do esbuild com o mesmo build que o runner faz (46 arquivos), mais `tsconfig.json` e `package.json` do dash.
4. Fora do git: bot Prancheta do Orca, a automação e o registro dele no banco do Orca, o histórico de memória, o plist instalado, o mascote (sem commit na árvore hub-coordenacao) e os índices do acervo.
5. Varredura feita em `~/.claude` (skills, agents, hooks, settings), `crontab -l` e `~/estado-vivo`: nada cita a Prancheta, nada a levar.

## O que está onde (pedido do dono, 30/11: "pode colocar tudo")
Tudo o que a Prancheta usa está neste repositório: no git ou nos assets do release `acervo-completo`.

| Item | Onde ficou | Por quê |
|---|---|---|
| `sites/` do acervo (8.162 pastas, 17 GB: HTML, CSS, JS e prints dos sites de referência) | Release `acervo-completo`, partes `acervo-sites.tar.zst.part-*` (< 2 GB cada) | O git do GitHub não aceita 17 GB; o release aceita arquivo de até 2 GB sem custo. Cópia crua, sem saneamento: é o código público dos sites, material de estudo, não de cliente. |
| `para-o-ronaldo-manifestos.tgz` (31 MB) | Release `acervo-completo` | Os manifestos crus (`sites/*/manifesto.json`) com o contato público dos sites; o git fica saneado. |
| `fichas.jsonl` (60 MB) | git: `acervo/fichas.jsonl` (saneado) | Acima de 50 MB o GitHub só avisa; limite é 100 MB. O original cru está dentro das partes de `sites/` (as fichas por site). |
| Logs do acervo (`espelhar.*`, `prints.saida.txt`, `leituras-invalidas.jsonl`) | git: `acervo/` | Entraram. |
| `settings.local.json` do bot | git: `orca/bot-prancheta/.claude/` | Entrou (só plugins, skills e 4 bloqueios de MCP; sem segredo). |
| SOUL de lumi, prisma, brasa, tinta, traco e `SKILLS.md` | git: `orca/outros-bots/` | Entraram como referência: delegam à Prancheta. |
| `agentes/producao-sites/mascote/gerar.log` | git: `agentes/producao-sites/mascote/gerar.log.txt` | Entrou. |

### Continua de fora (regra que não se negocia)
| Item | Motivo |
|---|---|
| `.env`, `~/.nexyo/hub-agentes.env`, chaves do Supabase, `PONTE_SEGREDO`, tokens | Segredo nunca é versionado. Os nomes estão em `.env.example`. |
| `ferramentas/prospeccao/data/`, `relatorios/`, leads do CRM | Dado pessoal de lead de terceiro nunca vai ao git. A Prancheta lê o lead pelo Hub em tempo de execução. |
| `nexyo-financeiro/_quarentena/…/cores-da-direcao.test.ts` | Teste em quarentena, fora da suíte. |

### Como remontar o acervo
```bash
gh release download acervo-completo -R Nexyohub/nexyo-prancheta -p 'acervo-sites.tar.zst.part-*'
```
```bash
cat acervo-sites.tar.zst.part-* | zstd -d | tar -x -C /Volumes/PortableSSD/prancheta-acervo
```

## Saneamento aplicado
- `acervo/acervo.json`: e-mails e telefones de terceiros que estavam no texto dos sites trocados por `[e-mail removido]` / `[telefone removido]` (24 trechos); `acervo/fichas.jsonl`: idem (1.192 trechos; o regex de telefone também pega sequência numérica do texto).
- `agentes/producao-sites/referencias/dados/{framer,indice}.jsonl`: 1 e-mail de terceiro na descrição pública de uma galeria, trocado por `[e-mail removido]`.
- Varredura de segredo (grep de padrões: `sk-ant-`, `sk-`, JWT `eyJ…`, `sb_secret_`, `sbp_`, `ghp_`, `github_pat_`, `AKIA`, `AIza`, `xox?-`, chave privada PEM, `PONTE_SEGREDO=`, `SERVICE_ROLE_KEY=`, `SERVICE_KEY=`, `AGENTE_TOKEN=`): limpa. Os únicos acertos são chaves falsas de teste em `agentes/test/aprendizado-analisar.test.mjs` (`sk-ant-api03-SEGREDO-XYZ…`).
- Telefones e e-mails restantes no código são de teste fictício (`.test`, `.invalid`, `example`, `(48) 99999-0000`…) ou o contato da própria Nexyo.

## Inventário por pasta (git)

### (raiz) (4 arquivos)

| Arquivo no repositório | Origem | Como entrou |
|---|---|---|
| `.env.example` | `(novo)` | escrito para este repositório |
| `.gitignore` | `(novo)` | escrito para este repositório |
| `MANIFESTO.md` | `(novo)` | escrito para este repositório |
| `README.md` | `(novo)` | escrito para este repositório |

### .claude/ (1 arquivos)

| Arquivo no repositório | Origem | Como entrou |
|---|---|---|
| `.claude/agents/nexyo-prancheta.md` | `main:.claude/agents/nexyo-prancheta.md` | git archive da main (nexyo-empresa @ b7374374) |

### acervo/ (130 arquivos)

| Arquivo no repositório | Origem | Como entrou |
|---|---|---|
| `acervo/LEIA-ME.md` | `/Volumes/PortableSSD/prancheta-acervo/LEIA-ME.md` | cópia |
| `acervo/acervo.json` | `/Volumes/PortableSSD/prancheta-acervo/acervo.json` | cópia com e-mail e telefone de terceiros trocados por [removido] (original íntegro no release) |
| `acervo/espelhar.log.jsonl` | `/Volumes/PortableSSD/prancheta-acervo/espelhar.log.jsonl` | cópia |
| `acervo/espelhar.saida.txt` | `/Volumes/PortableSSD/prancheta-acervo/espelhar.saida.txt` | cópia |
| `acervo/fichas.jsonl` | `/Volumes/PortableSSD/prancheta-acervo/fichas.jsonl` | cópia com e-mail e telefone de terceiros trocados por [removido] (original íntegro no release) |
| `acervo/leituras-invalidas.jsonl` | `/Volumes/PortableSSD/prancheta-acervo/leituras-invalidas.jsonl` | cópia |
| `acervo/leituras.jsonl` | `/Volumes/PortableSSD/prancheta-acervo/leituras.jsonl` | cópia |
| `acervo/lotes/001.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/001.txt` | cópia |
| `acervo/lotes/002.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/002.txt` | cópia |
| `acervo/lotes/003.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/003.txt` | cópia |
| `acervo/lotes/004.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/004.txt` | cópia |
| `acervo/lotes/005.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/005.txt` | cópia |
| `acervo/lotes/006.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/006.txt` | cópia |
| `acervo/lotes/007.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/007.txt` | cópia |
| `acervo/lotes/008.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/008.txt` | cópia |
| `acervo/lotes/009.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/009.txt` | cópia |
| `acervo/lotes/010.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/010.txt` | cópia |
| `acervo/lotes/011.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/011.txt` | cópia |
| `acervo/lotes/012.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/012.txt` | cópia |
| `acervo/lotes/013.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/013.txt` | cópia |
| `acervo/lotes/014.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/014.txt` | cópia |
| `acervo/lotes/015.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/015.txt` | cópia |
| `acervo/lotes/016.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/016.txt` | cópia |
| `acervo/lotes/017.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/017.txt` | cópia |
| `acervo/lotes/018.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/018.txt` | cópia |
| `acervo/lotes/019.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/019.txt` | cópia |
| `acervo/lotes/020.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/020.txt` | cópia |
| `acervo/lotes/021.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/021.txt` | cópia |
| `acervo/lotes/022.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/022.txt` | cópia |
| `acervo/lotes/023.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/023.txt` | cópia |
| `acervo/lotes/024.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/024.txt` | cópia |
| `acervo/lotes/025.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/025.txt` | cópia |
| `acervo/lotes/026.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/026.txt` | cópia |
| `acervo/lotes/027.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/027.txt` | cópia |
| `acervo/lotes/028.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/028.txt` | cópia |
| `acervo/lotes/029.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/029.txt` | cópia |
| `acervo/lotes/030.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/030.txt` | cópia |
| `acervo/lotes/031.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/031.txt` | cópia |
| `acervo/lotes/032.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/032.txt` | cópia |
| `acervo/lotes/033.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/033.txt` | cópia |
| `acervo/lotes/034.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/034.txt` | cópia |
| `acervo/lotes/035.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/035.txt` | cópia |
| `acervo/lotes/036.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/036.txt` | cópia |
| `acervo/lotes/037.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/037.txt` | cópia |
| `acervo/lotes/038.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/038.txt` | cópia |
| `acervo/lotes/039.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/039.txt` | cópia |
| `acervo/lotes/040.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/040.txt` | cópia |
| `acervo/lotes/041.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/041.txt` | cópia |
| `acervo/lotes/042.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/042.txt` | cópia |
| `acervo/lotes/043.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/043.txt` | cópia |
| `acervo/lotes/044.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/044.txt` | cópia |
| `acervo/lotes/045.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/045.txt` | cópia |
| `acervo/lotes/046.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/046.txt` | cópia |
| `acervo/lotes/047.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/047.txt` | cópia |
| `acervo/lotes/048.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/048.txt` | cópia |
| `acervo/lotes/049.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/049.txt` | cópia |
| `acervo/lotes/050.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/050.txt` | cópia |
| `acervo/lotes/051.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/051.txt` | cópia |
| `acervo/lotes/052.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/052.txt` | cópia |
| `acervo/lotes/053.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/053.txt` | cópia |
| `acervo/lotes/054.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/054.txt` | cópia |
| `acervo/lotes/055.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/055.txt` | cópia |
| `acervo/lotes/056.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/056.txt` | cópia |
| `acervo/lotes/057.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/057.txt` | cópia |
| `acervo/lotes/058.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/058.txt` | cópia |
| `acervo/lotes/059.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/059.txt` | cópia |
| `acervo/lotes/060.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/060.txt` | cópia |
| `acervo/lotes/061.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/061.txt` | cópia |
| `acervo/lotes/062.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/062.txt` | cópia |
| `acervo/lotes/063.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/063.txt` | cópia |
| `acervo/lotes/064.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/064.txt` | cópia |
| `acervo/lotes/065.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/065.txt` | cópia |
| `acervo/lotes/066.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/066.txt` | cópia |
| `acervo/lotes/067.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/067.txt` | cópia |
| `acervo/lotes/068.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/068.txt` | cópia |
| `acervo/lotes/069.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/069.txt` | cópia |
| `acervo/lotes/070.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/070.txt` | cópia |
| `acervo/lotes/071.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/071.txt` | cópia |
| `acervo/lotes/072.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/072.txt` | cópia |
| `acervo/lotes/073.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/073.txt` | cópia |
| `acervo/lotes/074.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/074.txt` | cópia |
| `acervo/lotes/075.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/075.txt` | cópia |
| `acervo/lotes/076.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/076.txt` | cópia |
| `acervo/lotes/077.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/077.txt` | cópia |
| `acervo/lotes/078.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/078.txt` | cópia |
| `acervo/lotes/079.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/079.txt` | cópia |
| `acervo/lotes/080.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/080.txt` | cópia |
| `acervo/lotes/081.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/081.txt` | cópia |
| `acervo/lotes/082.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/082.txt` | cópia |
| `acervo/lotes/083.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/083.txt` | cópia |
| `acervo/lotes/084.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/084.txt` | cópia |
| `acervo/lotes/085.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/085.txt` | cópia |
| `acervo/lotes/086.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/086.txt` | cópia |
| `acervo/lotes/087.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/087.txt` | cópia |
| `acervo/lotes/088.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/088.txt` | cópia |
| `acervo/lotes/089.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/089.txt` | cópia |
| `acervo/lotes/090.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/090.txt` | cópia |
| `acervo/lotes/091.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/091.txt` | cópia |
| `acervo/lotes/092.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/092.txt` | cópia |
| `acervo/lotes/093.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/093.txt` | cópia |
| `acervo/lotes/094.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/094.txt` | cópia |
| `acervo/lotes/095.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/095.txt` | cópia |
| `acervo/lotes/096.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/096.txt` | cópia |
| `acervo/lotes/097.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/097.txt` | cópia |
| `acervo/lotes/098.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/098.txt` | cópia |
| `acervo/lotes/099.txt` | `/Volumes/PortableSSD/prancheta-acervo/lotes/099.txt` | cópia |
| `acervo/prints.log.jsonl` | `/Volumes/PortableSSD/prancheta-acervo/prints.log.jsonl` | cópia |
| `acervo/prints.saida.txt` | `/Volumes/PortableSSD/prancheta-acervo/prints.saida.txt` | cópia |
| `acervo/sintese/advocacia.jsonl` | `/Volumes/PortableSSD/prancheta-acervo/sintese/advocacia.jsonl` | cópia |
| `acervo/sintese/advocacia.md` | `/Volumes/PortableSSD/prancheta-acervo/sintese/advocacia.md` | cópia |
| `acervo/sintese/alimentacao.jsonl` | `/Volumes/PortableSSD/prancheta-acervo/sintese/alimentacao.jsonl` | cópia |
| `acervo/sintese/alimentacao.md` | `/Volumes/PortableSSD/prancheta-acervo/sintese/alimentacao.md` | cópia |
| `acervo/sintese/arquitetura.jsonl` | `/Volumes/PortableSSD/prancheta-acervo/sintese/arquitetura.jsonl` | cópia |
| `acervo/sintese/arquitetura.md` | `/Volumes/PortableSSD/prancheta-acervo/sintese/arquitetura.md` | cópia |
| `acervo/sintese/clinicas.jsonl` | `/Volumes/PortableSSD/prancheta-acervo/sintese/clinicas.jsonl` | cópia |
| `acervo/sintese/clinicas.md` | `/Volumes/PortableSSD/prancheta-acervo/sintese/clinicas.md` | cópia |
| `acervo/sintese/comercio.jsonl` | `/Volumes/PortableSSD/prancheta-acervo/sintese/comercio.jsonl` | cópia |
| `acervo/sintese/comercio.md` | `/Volumes/PortableSSD/prancheta-acervo/sintese/comercio.md` | cópia |
| `acervo/sintese/creators.jsonl` | `/Volumes/PortableSSD/prancheta-acervo/sintese/creators.jsonl` | cópia |
| `acervo/sintese/creators.md` | `/Volumes/PortableSSD/prancheta-acervo/sintese/creators.md` | cópia |
| `acervo/sintese/imoveis.jsonl` | `/Volumes/PortableSSD/prancheta-acervo/sintese/imoveis.jsonl` | cópia |
| `acervo/sintese/imoveis.md` | `/Volumes/PortableSSD/prancheta-acervo/sintese/imoveis.md` | cópia |
| `acervo/sintese/produtoras.jsonl` | `/Volumes/PortableSSD/prancheta-acervo/sintese/produtoras.jsonl` | cópia |
| `acervo/sintese/produtoras.md` | `/Volumes/PortableSSD/prancheta-acervo/sintese/produtoras.md` | cópia |
| `acervo/sintese/servicos.jsonl` | `/Volumes/PortableSSD/prancheta-acervo/sintese/servicos.jsonl` | cópia |
| `acervo/sintese/servicos.md` | `/Volumes/PortableSSD/prancheta-acervo/sintese/servicos.md` | cópia |
| `acervo/sintese/tech.jsonl` | `/Volumes/PortableSSD/prancheta-acervo/sintese/tech.jsonl` | cópia |
| `acervo/sintese/tech.md` | `/Volumes/PortableSSD/prancheta-acervo/sintese/tech.md` | cópia |
| `acervo/sintese/turismo.jsonl` | `/Volumes/PortableSSD/prancheta-acervo/sintese/turismo.jsonl` | cópia |
| `acervo/sintese/turismo.md` | `/Volumes/PortableSSD/prancheta-acervo/sintese/turismo.md` | cópia |

### agentes/ (38 arquivos)

| Arquivo no repositório | Origem | Como entrou |
|---|---|---|
| `agentes/INSTALAR.md` | `main:agentes/INSTALAR.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/_base.md` | `main:agentes/_base.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/aprendizado/analisar.mjs` | `main:agentes/aprendizado/analisar.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/aprendizado/ciclo.mjs` | `main:agentes/aprendizado/ciclo.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/aprendizado/ciclo.sh` | `main:agentes/aprendizado/ciclo.sh` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/aprendizado/coletar.mjs` | `main:agentes/aprendizado/coletar.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/aprendizado/mascarar.mjs` | `main:agentes/aprendizado/mascarar.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/atendente.md` | `main:agentes/atendente.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/aurora.md` | `main:agentes/aurora.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/conferir-mcp.mjs` | `main:agentes/conferir-mcp.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/daemon.mjs` | `main:agentes/daemon.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/daemon.sh` | `main:agentes/daemon.sh` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/designer.md` | `main:agentes/designer.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/etapa3-mcp.mjs` | `main:agentes/etapa3-mcp.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/etapa3.mjs` | `main:agentes/etapa3.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/geral.md` | `main:agentes/geral.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/hub-agentes.env.example` | `main:agentes/hub-agentes.env.example` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/launchd/br.com.nexyohub.agentes.plist` | `main:agentes/launchd/br.com.nexyohub.agentes.plist` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/launchd/br.com.nexyohub.aprendizado.plist` | `main:agentes/launchd/br.com.nexyohub.aprendizado.plist` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/launchd/instalar-daemon.sh` | `main:agentes/launchd/instalar-daemon.sh` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/lib.mjs` | `main:agentes/lib.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/medir-paralelo.mjs` | `main:agentes/medir-paralelo.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/medir.mjs` | `main:agentes/medir.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/package-lock.json` | `main:agentes/package-lock.json` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/package.json` | `main:agentes/package.json` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/paralelo.mjs` | `main:agentes/paralelo.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/perfil-instagram.mjs` | `main:agentes/perfil-instagram.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/permissoes.json` | `main:agentes/permissoes.json` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/prancheta-direcao.mjs` | `main:agentes/prancheta-direcao.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/prancheta-site.mjs` | `main:agentes/prancheta-site.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites.md` | `main:agentes/producao-sites.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/prospector.md` | `main:agentes/prospector.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/qualificador.md` | `main:agentes/qualificador.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/redator.md` | `main:agentes/redator.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/redatora-piloto.mjs` | `main:agentes/redatora-piloto.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/revisora-piloto.mjs` | `main:agentes/revisora-piloto.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/sem-site.mjs` | `main:agentes/sem-site.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/transcrever.py` | `main:agentes/transcrever.py` | git archive da main (nexyo-empresa @ b7374374) |

### agentes/producao-sites/ (43 arquivos)

| Arquivo no repositório | Origem | Como entrou |
|---|---|---|
| `agentes/producao-sites/conhecimento/00-README.md` | `main:agentes/producao-sites/conhecimento/00-README.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/conhecimento/01-stack-e-runtime.md` | `main:agentes/producao-sites/conhecimento/01-stack-e-runtime.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/conhecimento/02-controles-ui.md` | `main:agentes/producao-sites/conhecimento/02-controles-ui.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/conhecimento/03-efeitos-visuais.md` | `main:agentes/producao-sites/conhecimento/03-efeitos-visuais.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/conhecimento/04-export.md` | `main:agentes/producao-sites/conhecimento/04-export.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/conhecimento/05-qualidade-e-verificacao.md` | `main:agentes/producao-sites/conhecimento/05-qualidade-e-verificacao.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/conhecimento/06-metodo-de-reconstrucao.md` | `main:agentes/producao-sites/conhecimento/06-metodo-de-reconstrucao.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/conhecimento/07-lacunas-e-complementos.md` | `main:agentes/producao-sites/conhecimento/07-lacunas-e-complementos.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/conhecimento/08-okya.md` | `main:agentes/producao-sites/conhecimento/08-okya.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/conhecimento/09-galerias-referencia.md` | `main:agentes/producao-sites/conhecimento/09-galerias-referencia.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/conhecimento/10-movimento-e-animacao.md` | `main:agentes/producao-sites/conhecimento/10-movimento-e-animacao.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/conhecimento/11-conceitos-visuais.md` | `main:agentes/producao-sites/conhecimento/11-conceitos-visuais.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/conhecimento/12-ferramentas-lpzbox.md` | `main:agentes/producao-sites/conhecimento/12-ferramentas-lpzbox.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/conhecimento/13-designeer.md` | `main:agentes/producao-sites/conhecimento/13-designeer.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/conhecimento/14-acervo.md` | `main:agentes/producao-sites/conhecimento/14-acervo.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/conhecimento/15-mobbin.md` | `main:agentes/producao-sites/conhecimento/15-mobbin.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/mascote/gerar.log.txt` | `/Volumes/PortableSSD/nexyo-empresa/agentes/producao-sites/mascote/gerar.log` | cópia (ignorado no monorepo; renomeado .txt) |
| `agentes/producao-sites/referencias/INDICE.md` | `main:agentes/producao-sites/referencias/INDICE.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/LEITURA-PROMPT.md` | `main:agentes/producao-sites/referencias/LEITURA-PROMPT.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/acervo.mjs` | `main:agentes/producao-sites/referencias/acervo.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/buscar.mjs` | `main:agentes/producao-sites/referencias/buscar.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/capturar.mjs` | `main:agentes/producao-sites/referencias/capturar.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/coletar.mjs` | `main:agentes/producao-sites/referencias/coletar.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/consolidar.mjs` | `main:agentes/producao-sites/referencias/consolidar.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/contagens.json` | `main:agentes/producao-sites/referencias/contagens.json` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/dados/amostra.json` | `main:agentes/producao-sites/referencias/dados/amostra.json` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/dados/dark.jsonl` | `main:agentes/producao-sites/referencias/dados/dark.jsonl` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/dados/designeer-catalogo.jsonl` | `main:agentes/producao-sites/referencias/dados/designeer-catalogo.jsonl` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/dados/designeer.jsonl` | `main:agentes/producao-sites/referencias/dados/designeer.jsonl` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/dados/framer.jsonl` | `main:agentes/producao-sites/referencias/dados/framer.jsonl` | git archive da main b7374374; 1 e-mail de terceiro trocado por [e-mail removido] |
| `agentes/producao-sites/referencias/dados/indice.jsonl` | `main:agentes/producao-sites/referencias/dados/indice.jsonl` | git archive da main b7374374; 1 e-mail de terceiro trocado por [e-mail removido] |
| `agentes/producao-sites/referencias/dados/sinais.jsonl` | `main:agentes/producao-sites/referencias/dados/sinais.jsonl` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/dados/visual-designeer.jsonl` | `main:agentes/producao-sites/referencias/dados/visual-designeer.jsonl` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/dados/visual.jsonl` | `main:agentes/producao-sites/referencias/dados/visual.jsonl` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/designeer.mjs` | `main:agentes/producao-sites/referencias/designeer.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/espelhar.mjs` | `main:agentes/producao-sites/referencias/espelhar.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/ficha.mjs` | `main:agentes/producao-sites/referencias/ficha.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/juntar-acervo.mjs` | `main:agentes/producao-sites/referencias/juntar-acervo.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/lib.mjs` | `main:agentes/producao-sites/referencias/lib.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/lotes.mjs` | `main:agentes/producao-sites/referencias/lotes.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/por-nicho.md` | `main:agentes/producao-sites/referencias/por-nicho.md` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/validar-leituras.mjs` | `main:agentes/producao-sites/referencias/validar-leituras.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/producao-sites/referencias/varrer.mjs` | `main:agentes/producao-sites/referencias/varrer.mjs` | git archive da main (nexyo-empresa @ b7374374) |

### agentes/test/ (29 arquivos)

| Arquivo no repositório | Origem | Como entrou |
|---|---|---|
| `agentes/test/acervo.test.mjs` | `main:agentes/test/acervo.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/aprendizado-agenda.test.mjs` | `main:agentes/test/aprendizado-agenda.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/aprendizado-analisar.test.mjs` | `main:agentes/test/aprendizado-analisar.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/aprendizado-coletar.test.mjs` | `main:agentes/test/aprendizado-coletar.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/aurora-painel.test.mjs` | `main:agentes/test/aurora-painel.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/capturar.test.mjs` | `main:agentes/test/capturar.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/conferir-mcp.test.mjs` | `main:agentes/test/conferir-mcp.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/consolidar.test.mjs` | `main:agentes/test/consolidar.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/espelhar.test.mjs` | `main:agentes/test/espelhar.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/etapa3.test.mjs` | `main:agentes/test/etapa3.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/ficha.test.mjs` | `main:agentes/test/ficha.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/fixtures/dark-basement.json` | `main:agentes/test/fixtures/dark-basement.json` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/fixtures/framer-quartis.json` | `main:agentes/test/fixtures/framer-quartis.json` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/instalar.test.mjs` | `main:agentes/test/instalar.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/juntar-acervo.test.mjs` | `main:agentes/test/juntar-acervo.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/laco.test.mjs` | `main:agentes/test/laco.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/leituras.test.mjs` | `main:agentes/test/leituras.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/lib.test.mjs` | `main:agentes/test/lib.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/medir.test.mjs` | `main:agentes/test/medir.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/paralelo.test.mjs` | `main:agentes/test/paralelo.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/perfil-instagram.test.mjs` | `main:agentes/test/perfil-instagram.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/permissoes.test.mjs` | `main:agentes/test/permissoes.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/prancheta-direcao.test.mjs` | `main:agentes/test/prancheta-direcao.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/prancheta-site.test.mjs` | `main:agentes/test/prancheta-site.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/redatora-piloto.test.mjs` | `main:agentes/test/redatora-piloto.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/referencias.test.mjs` | `main:agentes/test/referencias.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/revisora-piloto.test.mjs` | `main:agentes/test/revisora-piloto.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/sem-site.test.mjs` | `main:agentes/test/sem-site.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `agentes/test/sinais.test.mjs` | `main:agentes/test/sinais.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |

### docs/ (10 arquivos)

| Arquivo no repositório | Origem | Como entrou |
|---|---|---|
| `docs/DECISOES.md` | `main:docs/DECISOES.md` | git archive da main (nexyo-empresa @ b7374374) |
| `docs/estudos/2026-11-25-acervo-da-prancheta.md` | `main:docs/estudos/2026-11-25-acervo-da-prancheta.md` | git archive da main (nexyo-empresa @ b7374374) |
| `docs/historico-regras/roteamento-de-especialistas.md` | `main:docs/historico-regras/roteamento-de-especialistas.md` | git archive da main (nexyo-empresa @ b7374374) |
| `docs/learnings/2026-11-23-prancheta-aprende-galerias.md` | `main:docs/learnings/2026-11-23-prancheta-aprende-galerias.md` | git archive da main (nexyo-empresa @ b7374374) |
| `docs/learnings/2026-11-25-citacao-e-a-frase-inteira-nao-um-trecho.md` | `main:docs/learnings/2026-11-25-citacao-e-a-frase-inteira-nao-um-trecho.md` | git archive da main (nexyo-empresa @ b7374374) |
| `docs/learnings/2026-11-25-espelhar-acervo-da-prancheta.md` | `main:docs/learnings/2026-11-25-espelhar-acervo-da-prancheta.md` | git archive da main (nexyo-empresa @ b7374374) |
| `docs/learnings/2026-11-25-extrair-galeria-pela-porta-da-frente.md` | `main:docs/learnings/2026-11-25-extrair-galeria-pela-porta-da-frente.md` | git archive da main (nexyo-empresa @ b7374374) |
| `docs/superpowers/plans/2026-11-23-prancheta-galerias.md` | `main:docs/superpowers/plans/2026-11-23-prancheta-galerias.md` | git archive da main (nexyo-empresa @ b7374374) |
| `docs/superpowers/plans/2026-11-25-acervo-prancheta-extracao-completa.md` | `main:docs/superpowers/plans/2026-11-25-acervo-prancheta-extracao-completa.md` | git archive da main (nexyo-empresa @ b7374374) |
| `docs/superpowers/specs/2026-11-24-hub-progresso-do-lead.md` | `main:docs/superpowers/specs/2026-11-24-hub-progresso-do-lead.md` | git archive da main (nexyo-empresa @ b7374374) |

### ferramentas/ (4 arquivos)

| Arquivo no repositório | Origem | Como entrou |
|---|---|---|
| `ferramentas/orca-helena-painel/panel/icones.ts` | `main:ferramentas/orca-helena-painel/panel/icones.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `ferramentas/orca-helena-painel/panel/operacao.ts` | `main:ferramentas/orca-helena-painel/panel/operacao.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `ferramentas/orca-painel-projetos/README.md` | `main:ferramentas/orca-painel-projetos/README.md` | git archive da main (nexyo-empresa @ b7374374) |
| `ferramentas/orca-painel-projetos/panel/tokens.css` | `main:ferramentas/orca-painel-projetos/panel/tokens.css` | git archive da main (nexyo-empresa @ b7374374) |

### ferramentas/hub-mcp/ (13 arquivos)

| Arquivo no repositório | Origem | Como entrou |
|---|---|---|
| `ferramentas/hub-mcp/.gitignore` | `main:ferramentas/hub-mcp/.gitignore` | git archive da main (nexyo-empresa @ b7374374) |
| `ferramentas/hub-mcp/package-lock.json` | `main:ferramentas/hub-mcp/package-lock.json` | git archive da main (nexyo-empresa @ b7374374) |
| `ferramentas/hub-mcp/package.json` | `main:ferramentas/hub-mcp/package.json` | git archive da main (nexyo-empresa @ b7374374) |
| `ferramentas/hub-mcp/src/aurora.mjs` | `main:ferramentas/hub-mcp/src/aurora.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `ferramentas/hub-mcp/src/banco.mjs` | `main:ferramentas/hub-mcp/src/banco.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `ferramentas/hub-mcp/src/ferramentas.mjs` | `main:ferramentas/hub-mcp/src/ferramentas.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `ferramentas/hub-mcp/src/index.mjs` | `main:ferramentas/hub-mcp/src/index.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `ferramentas/hub-mcp/src/papel.mjs` | `main:ferramentas/hub-mcp/src/papel.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `ferramentas/hub-mcp/src/proposta.mjs` | `main:ferramentas/hub-mcp/src/proposta.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `ferramentas/hub-mcp/src/travas.mjs` | `main:ferramentas/hub-mcp/src/travas.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `ferramentas/hub-mcp/test/aurora-opera.test.mjs` | `main:ferramentas/hub-mcp/test/aurora-opera.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `ferramentas/hub-mcp/test/ferramentas.test.mjs` | `main:ferramentas/hub-mcp/test/ferramentas.test.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `ferramentas/hub-mcp/test/fixture.json` | `main:ferramentas/hub-mcp/test/fixture.json` | git archive da main (nexyo-empresa @ b7374374) |

### infra/ (2 arquivos)

| Arquivo no repositório | Origem | Como entrou |
|---|---|---|
| `infra/vps/whatsapp/RODADA-VPS.md` | `main:infra/vps/whatsapp/RODADA-VPS.md` | git archive da main (nexyo-empresa @ b7374374) |
| `infra/vps/whatsapp/nexyo-wa-agentes.service` | `main:infra/vps/whatsapp/nexyo-wa-agentes.service` | git archive da main (nexyo-empresa @ b7374374) |

### launchd-instalado/ (1 arquivos)

| Arquivo no repositório | Origem | Como entrou |
|---|---|---|
| `launchd-instalado/br.com.nexyohub.agentes.plist` | `~/Library/LaunchAgents/br.com.nexyohub.agentes.plist` | cópia do plist instalado |

### mascote-prancheta/ (6 arquivos)

| Arquivo no repositório | Origem | Como entrou |
|---|---|---|
| `mascote-prancheta/atlas.png` | `/Volumes/PortableSSD/nexyo-empresa/.claude/worktrees/hub-coordenacao-f19ecb/mascote-prancheta/atlas.png` | cópia (sem commit na origem) |
| `mascote-prancheta/farol.png` | `/Volumes/PortableSSD/nexyo-empresa/.claude/worktrees/hub-coordenacao-f19ecb/mascote-prancheta/farol.png` | cópia (sem commit na origem) |
| `mascote-prancheta/lumi.png` | `/Volumes/PortableSSD/nexyo-empresa/.claude/worktrees/hub-coordenacao-f19ecb/mascote-prancheta/lumi.png` | cópia (sem commit na origem) |
| `mascote-prancheta/pena.png` | `/Volumes/PortableSSD/nexyo-empresa/.claude/worktrees/hub-coordenacao-f19ecb/mascote-prancheta/pena.png` | cópia (sem commit na origem) |
| `mascote-prancheta/prompt-codex.md` | `/Volumes/PortableSSD/nexyo-empresa/.claude/worktrees/hub-coordenacao-f19ecb/mascote-prancheta/prompt-codex.md` | cópia (sem commit na origem) |
| `mascote-prancheta/referencia-familia.png` | `/Volumes/PortableSSD/nexyo-empresa/.claude/worktrees/hub-coordenacao-f19ecb/mascote-prancheta/referencia-familia.png` | cópia (sem commit na origem) |

### nexyo-financeiro/ (136 arquivos)

| Arquivo no repositório | Origem | Como entrou |
|---|---|---|
| `nexyo-financeiro/app/crm/agentes/AgentesView.test.tsx` | `main:nexyo-financeiro/app/crm/agentes/AgentesView.test.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/app/crm/descobrir/actions.pacote.test.ts` | `main:nexyo-financeiro/app/crm/descobrir/actions.pacote.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/app/crm/descobrir/actions.ts` | `main:nexyo-financeiro/app/crm/descobrir/actions.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/app/crm/pacotes/actions.refazer.test.ts` | `main:nexyo-financeiro/app/crm/pacotes/actions.refazer.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/app/crm/pacotes/actions.ts` | `main:nexyo-financeiro/app/crm/pacotes/actions.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/app/p/[token]/_pacote/direcao-das-pecas.ts` | `main:nexyo-financeiro/app/p/[token]/_pacote/direcao-das-pecas.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/app/p/[token]/_pacote/pacote.css` | `main:nexyo-financeiro/app/p/[token]/_pacote/pacote.css` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/app/p/[token]/_pacote/rotulos.ts` | `main:nexyo-financeiro/app/p/[token]/_pacote/rotulos.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/app/p/[token]/demo/DemoInterativa.tsx` | `main:nexyo-financeiro/app/p/[token]/demo/DemoInterativa.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/app/p/[token]/demo/demo.test.tsx` | `main:nexyo-financeiro/app/p/[token]/demo/demo.test.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/app/p/[token]/demo/page.tsx` | `main:nexyo-financeiro/app/p/[token]/demo/page.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/app/p/[token]/links/LinksPagina.tsx` | `main:nexyo-financeiro/app/p/[token]/links/LinksPagina.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/app/p/[token]/links/page.tsx` | `main:nexyo-financeiro/app/p/[token]/links/page.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/app/p/[token]/presenca/PresencaPagina.tsx` | `main:nexyo-financeiro/app/p/[token]/presenca/PresencaPagina.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/app/p/[token]/presenca/direcao.test.tsx` | `main:nexyo-financeiro/app/p/[token]/presenca/direcao.test.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/app/p/[token]/presenca/page.tsx` | `main:nexyo-financeiro/app/p/[token]/presenca/page.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/app/p/[token]/presenca/presenca.test.tsx` | `main:nexyo-financeiro/app/p/[token]/presenca/presenca.test.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/app/p/[token]/site/SitePropostoPagina.tsx` | `main:nexyo-financeiro/app/p/[token]/site/SitePropostoPagina.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/app/p/[token]/site/page.tsx` | `main:nexyo-financeiro/app/p/[token]/site/page.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/app/p/[token]/site/site-proposto-noindex.test.tsx` | `main:nexyo-financeiro/app/p/[token]/site/site-proposto-noindex.test.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/components/crm/ficha/AbaPacote.tsx` | `main:nexyo-financeiro/components/crm/ficha/AbaPacote.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/components/crm/pacotes/CartaoPacote.tsx` | `main:nexyo-financeiro/components/crm/pacotes/CartaoPacote.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/components/crm/pacotes/pacotes.test.tsx` | `main:nexyo-financeiro/components/crm/pacotes/pacotes.test.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/components/crm/pacotes/quadro.ts` | `main:nexyo-financeiro/components/crm/pacotes/quadro.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/components/crm/piloto/PilotoAoVivo.test.tsx` | `main:nexyo-financeiro/components/crm/piloto/PilotoAoVivo.test.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/components/crm/piloto/PilotoAoVivo.tsx` | `main:nexyo-financeiro/components/crm/piloto/PilotoAoVivo.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/components/crm/piloto/demo-ao-vivo.ts` | `main:nexyo-financeiro/components/crm/piloto/demo-ao-vivo.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/components/ds/icons.tsx` | `main:nexyo-financeiro/components/ds/icons.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/agentes/aoVivo.test.ts` | `main:nexyo-financeiro/lib/agentes/aoVivo.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/agentes/catalogo.gen.ts` | `main:nexyo-financeiro/lib/agentes/catalogo.gen.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/agentes/catalogo.test.ts` | `main:nexyo-financeiro/lib/agentes/catalogo.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/agentes/catalogo.ts` | `main:nexyo-financeiro/lib/agentes/catalogo.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/agentes/equipe.ts` | `main:nexyo-financeiro/lib/agentes/equipe.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/agentes/fila-nucleo.ts` | `main:nexyo-financeiro/lib/agentes/fila-nucleo.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/agentes/laco-automatico.test.ts` | `main:nexyo-financeiro/lib/agentes/laco-automatico.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/agentes/mascotes.ts` | `main:nexyo-financeiro/lib/agentes/mascotes.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/agentes/nomes.ts` | `main:nexyo-financeiro/lib/agentes/nomes.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/agentes/rota-da-prancheta.test.ts` | `main:nexyo-financeiro/lib/agentes/rota-da-prancheta.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/agentes/rota-da-prancheta.ts` | `main:nexyo-financeiro/lib/agentes/rota-da-prancheta.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/agentes/rota-sem-site-perfil.test.ts` | `main:nexyo-financeiro/lib/agentes/rota-sem-site-perfil.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/agentes/rota-sem-site.test.ts` | `main:nexyo-financeiro/lib/agentes/rota-sem-site.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/agentes/rota-sem-site.ts` | `main:nexyo-financeiro/lib/agentes/rota-sem-site.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/agentes/rotas-do-daemon.ts` | `main:nexyo-financeiro/lib/agentes/rotas-do-daemon.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/crm/migracoes.gen.ts` | `main:nexyo-financeiro/lib/crm/migracoes.gen.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/crm/types.ts` | `main:nexyo-financeiro/lib/crm/types.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/descobrir/redes.ts` | `main:nexyo-financeiro/lib/descobrir/redes.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/fluxo/negocio.ts` | `main:nexyo-financeiro/lib/fluxo/negocio.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/bloco-o-que-a-bio-diz.test.ts` | `main:nexyo-financeiro/lib/pacotes/bloco-o-que-a-bio-diz.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/cadastro.ts` | `main:nexyo-financeiro/lib/pacotes/cadastro.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/contato.ts` | `main:nexyo-financeiro/lib/pacotes/contato.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/conteudo-do-site.ts` | `main:nexyo-financeiro/lib/pacotes/conteudo-do-site.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/csp-do-site.ts` | `main:nexyo-financeiro/lib/pacotes/csp-do-site.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/demo.ts` | `main:nexyo-financeiro/lib/pacotes/demo.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/desligado.ts` | `main:nexyo-financeiro/lib/pacotes/desligado.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/direcao-do-lead.test.ts` | `main:nexyo-financeiro/lib/pacotes/direcao-do-lead.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/direcao-do-lead.ts` | `main:nexyo-financeiro/lib/pacotes/direcao-do-lead.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/direcao-limites.json` | `main:nexyo-financeiro/lib/pacotes/direcao-limites.json` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/direcao-prancheta.json` | `main:nexyo-financeiro/lib/pacotes/direcao-prancheta.json` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/direcao-sem-site-fora-do-worker.test.ts` | `main:nexyo-financeiro/lib/pacotes/direcao-sem-site-fora-do-worker.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/direcao-sem-site-limites.json` | `main:nexyo-financeiro/lib/pacotes/direcao-sem-site-limites.json` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/direcao-sem-site.test.ts` | `main:nexyo-financeiro/lib/pacotes/direcao-sem-site.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/direcao-sem-site.ts` | `main:nexyo-financeiro/lib/pacotes/direcao-sem-site.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/direcao.test.ts` | `main:nexyo-financeiro/lib/pacotes/direcao.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/direcao.ts` | `main:nexyo-financeiro/lib/pacotes/direcao.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/disparo.ts` | `main:nexyo-financeiro/lib/pacotes/disparo.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/documentos-sem-site.daemon.tsx` | `main:nexyo-financeiro/lib/pacotes/documentos-sem-site.daemon.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/escrito-contato-medicao.test.ts` | `main:nexyo-financeiro/lib/pacotes/escrito-contato-medicao.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/escrito-preco-medicao.test.ts` | `main:nexyo-financeiro/lib/pacotes/escrito-preco-medicao.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/escrito.ts` | `main:nexyo-financeiro/lib/pacotes/escrito.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/estetica-do-site.ts` | `main:nexyo-financeiro/lib/pacotes/estetica-do-site.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/etapa3-ia.ts` | `main:nexyo-financeiro/lib/pacotes/etapa3-ia.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/exemplos-sem-site.ts` | `main:nexyo-financeiro/lib/pacotes/exemplos-sem-site.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/fidelidade.ts` | `main:nexyo-financeiro/lib/pacotes/fidelidade.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/layout-do-par.test.tsx` | `main:nexyo-financeiro/lib/pacotes/layout-do-par.test.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/layout-do-par.ts` | `main:nexyo-financeiro/lib/pacotes/layout-do-par.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/links-bio.ts` | `main:nexyo-financeiro/lib/pacotes/links-bio.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/material-real.test.ts` | `main:nexyo-financeiro/lib/pacotes/material-real.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/material.ts` | `main:nexyo-financeiro/lib/pacotes/material.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/nome.ts` | `main:nexyo-financeiro/lib/pacotes/nome.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/orquestrador-sem-site.test.ts` | `main:nexyo-financeiro/lib/pacotes/orquestrador-sem-site.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/orquestrador.test.ts` | `main:nexyo-financeiro/lib/pacotes/orquestrador.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/orquestrador.ts` | `main:nexyo-financeiro/lib/pacotes/orquestrador.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/pecas-internas.ts` | `main:nexyo-financeiro/lib/pacotes/pecas-internas.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/pecas-sem-site.test.ts` | `main:nexyo-financeiro/lib/pacotes/pecas-sem-site.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/pecas-sem-site.ts` | `main:nexyo-financeiro/lib/pacotes/pecas-sem-site.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/perfil-instagram.ts` | `main:nexyo-financeiro/lib/pacotes/perfil-instagram.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/prancheta-escrita.banco.test.ts` | `main:nexyo-financeiro/lib/pacotes/prancheta-escrita.banco.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/prancheta-fora-do-worker.test.ts` | `main:nexyo-financeiro/lib/pacotes/prancheta-fora-do-worker.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/prancheta-sem-humano.banco.test.ts` | `main:nexyo-financeiro/lib/pacotes/prancheta-sem-humano.banco.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/prancheta.daemon.test.ts` | `main:nexyo-financeiro/lib/pacotes/prancheta.daemon.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/prancheta.daemon.tsx` | `main:nexyo-financeiro/lib/pacotes/prancheta.daemon.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/presenca.ts` | `main:nexyo-financeiro/lib/pacotes/presenca.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/refazer.test.ts` | `main:nexyo-financeiro/lib/pacotes/refazer.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/refazer.ts` | `main:nexyo-financeiro/lib/pacotes/refazer.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/referencias.gen.json` | `main:nexyo-financeiro/lib/pacotes/referencias.gen.json` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/referencias.test.ts` | `main:nexyo-financeiro/lib/pacotes/referencias.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/referencias.ts` | `main:nexyo-financeiro/lib/pacotes/referencias.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/regua-perfil.test.ts` | `main:nexyo-financeiro/lib/pacotes/regua-perfil.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/regua-riqueza.test.ts` | `main:nexyo-financeiro/lib/pacotes/regua-riqueza.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/repositorio.ts` | `main:nexyo-financeiro/lib/pacotes/repositorio.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/revisao-sem-site.test.ts` | `main:nexyo-financeiro/lib/pacotes/revisao-sem-site.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/revisao-sem-site.ts` | `main:nexyo-financeiro/lib/pacotes/revisao-sem-site.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/revisao-site-assinatura.servidor.ts` | `main:nexyo-financeiro/lib/pacotes/revisao-site-assinatura.servidor.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/revisao-site.test.ts` | `main:nexyo-financeiro/lib/pacotes/revisao-site.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/revisao-site.ts` | `main:nexyo-financeiro/lib/pacotes/revisao-site.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/riqueza.ts` | `main:nexyo-financeiro/lib/pacotes/riqueza.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/sem-site-banco.test.ts` | `main:nexyo-financeiro/lib/pacotes/sem-site-banco.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/sem-site.daemon.test.tsx` | `main:nexyo-financeiro/lib/pacotes/sem-site.daemon.test.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/sem-site.daemon.tsx` | `main:nexyo-financeiro/lib/pacotes/sem-site.daemon.tsx` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/site-proposto.ts` | `main:nexyo-financeiro/lib/pacotes/site-proposto.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/textos-da-ia.test.ts` | `main:nexyo-financeiro/lib/pacotes/textos-da-ia.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/tipos.ts` | `main:nexyo-financeiro/lib/pacotes/tipos.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/validar-direcao-sem-site.rota.test.ts` | `main:nexyo-financeiro/lib/pacotes/validar-direcao-sem-site.rota.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/validar-direcao-sem-site.rota.ts` | `main:nexyo-financeiro/lib/pacotes/validar-direcao-sem-site.rota.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/pacotes/vocabulario.ts` | `main:nexyo-financeiro/lib/pacotes/vocabulario.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/piloto/ao-vivo.banco.test.ts` | `main:nexyo-financeiro/lib/piloto/ao-vivo.banco.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/piloto/ao-vivo.servidor.ts` | `main:nexyo-financeiro/lib/piloto/ao-vivo.servidor.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/piloto/ao-vivo.test.ts` | `main:nexyo-financeiro/lib/piloto/ao-vivo.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/piloto/ao-vivo.ts` | `main:nexyo-financeiro/lib/piloto/ao-vivo.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/piloto/cadeia.e2e.test.ts` | `main:nexyo-financeiro/lib/piloto/cadeia.e2e.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/piloto/ciclo.test.ts` | `main:nexyo-financeiro/lib/piloto/ciclo.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/piloto/ciclo.ts` | `main:nexyo-financeiro/lib/piloto/ciclo.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/piloto/elegibilidade.ts` | `main:nexyo-financeiro/lib/piloto/elegibilidade.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/piloto/progresso.ts` | `main:nexyo-financeiro/lib/piloto/progresso.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/piloto/revisao.test.ts` | `main:nexyo-financeiro/lib/piloto/revisao.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/piloto/revisao.ts` | `main:nexyo-financeiro/lib/piloto/revisao.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/propostas/relatorio-publico.test.ts` | `main:nexyo-financeiro/lib/propostas/relatorio-publico.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/propostas/relatorio-publico.ts` | `main:nexyo-financeiro/lib/propostas/relatorio-publico.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/propostas/validar.ts` | `main:nexyo-financeiro/lib/propostas/validar.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/lib/quadro-pacotes/envio.test.ts` | `main:nexyo-financeiro/lib/quadro-pacotes/envio.test.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/next.config.ts` | `main:nexyo-financeiro/next.config.ts` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/package.json` | `main:nexyo-financeiro/package.json` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/scripts/empacotar-referencias.mjs` | `main:nexyo-financeiro/scripts/empacotar-referencias.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/test/prova/pacotes.mjs` | `main:nexyo-financeiro/test/prova/pacotes.mjs` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/tsconfig.json` | `main:nexyo-financeiro/tsconfig.json` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/worker-daemon.test.ts` | `main:nexyo-financeiro/worker-daemon.test.ts` | git archive da main (nexyo-empresa @ b7374374) |

### nexyo-financeiro/supabase/ (12 arquivos)

| Arquivo no repositório | Origem | Como entrou |
|---|---|---|
| `nexyo-financeiro/supabase/migrations/20261231_hub_pacotes_prancheta.sql` | `main:nexyo-financeiro/supabase/migrations/20261231_hub_pacotes_prancheta.sql` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/supabase/migrations/20270104_hub_piloto_todos_os_canais.sql` | `main:nexyo-financeiro/supabase/migrations/20270104_hub_piloto_todos_os_canais.sql` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/supabase/migrations/20270110_hub_piloto_ao_vivo_progresso.sql` | `main:nexyo-financeiro/supabase/migrations/20270110_hub_piloto_ao_vivo_progresso.sql` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/supabase/migrations/20270111_hub_pacote_site_tipo.sql` | `main:nexyo-financeiro/supabase/migrations/20270111_hub_pacote_site_tipo.sql` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/supabase/migrations/20270113_hub_pacote_sem_site.sql` | `main:nexyo-financeiro/supabase/migrations/20270113_hub_pacote_sem_site.sql` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/supabase/migrations/20270116_hub_pacote_escrito_pela_ia.sql` | `main:nexyo-financeiro/supabase/migrations/20270116_hub_pacote_escrito_pela_ia.sql` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/supabase/migrations/20270120_hub_pacote_sem_site_ajustes.sql` | `main:nexyo-financeiro/supabase/migrations/20270120_hub_pacote_sem_site_ajustes.sql` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/supabase/migrations/20270121_hub_pacote_sem_site_separador.sql` | `main:nexyo-financeiro/supabase/migrations/20270121_hub_pacote_sem_site_separador.sql` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/supabase/migrations/20270123_hub_lead_perfil_instagram.sql` | `main:nexyo-financeiro/supabase/migrations/20270123_hub_lead_perfil_instagram.sql` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/supabase/migrations/20270124_hub_pacote_sem_site_automatico.sql` | `main:nexyo-financeiro/supabase/migrations/20270124_hub_pacote_sem_site_automatico.sql` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/supabase/migrations/20270125_hub_pacote_prancheta_sem_humano.sql` | `main:nexyo-financeiro/supabase/migrations/20270125_hub_pacote_prancheta_sem_humano.sql` | git archive da main (nexyo-empresa @ b7374374) |
| `nexyo-financeiro/supabase/migrations/20270144_hub_pacote_site_apos_resposta.sql` | `main:nexyo-financeiro/supabase/migrations/20270144_hub_pacote_site_apos_resposta.sql` | git archive da main (nexyo-empresa @ b7374374) |

### orca/ (28 arquivos)

| Arquivo no repositório | Origem | Como entrou |
|---|---|---|
| `orca/bot-prancheta/.claude/settings.json` | `~/.orca/bots/prancheta/.claude/settings.json` | cópia |
| `orca/bot-prancheta/.claude/settings.local.json` | `~/.orca/bots/prancheta/.claude/settings.local.json` | cópia |
| `orca/bot-prancheta/AGENTS.md` | `~/.orca/bots/prancheta/AGENTS.md` | cópia |
| `orca/bot-prancheta/CLAUDE.md` | `~/.orca/bots/prancheta/CLAUDE.md` | cópia |
| `orca/bot-prancheta/MEMORY.md` | `~/.orca/bots/prancheta/MEMORY.md` | cópia |
| `orca/bot-prancheta/SOUL.md` | `~/.orca/bots/prancheta/SOUL.md` | cópia |
| `orca/bot-prancheta/SOUL.md.antes-20261127` | `~/.orca/bots/prancheta/SOUL.md.antes-20261127` | cópia |
| `orca/bot-prancheta/SOUL.md.antes-20261127-212241` | `~/.orca/bots/prancheta/SOUL.md.antes-20261127-212241` | cópia |
| `orca/bot-prancheta/SOUL.md.antes-20261129-100449` | `~/.orca/bots/prancheta/SOUL.md.antes-20261129-100449` | cópia |
| `orca/bot-prancheta/SOUL.md.antes-aprender-20261127` | `~/.orca/bots/prancheta/SOUL.md.antes-aprender-20261127` | cópia |
| `orca/bot-prancheta/avatar.png` | `~/.orca/bots/prancheta/avatar.png` | cópia |
| `orca/bot-prancheta/bot.json` | `~/.orca/bots/prancheta/bot.json` | cópia |
| `orca/bot-prancheta/memory/journal/2026-11.md` | `~/.orca/bots/prancheta/memory/journal/2026-11.md` | cópia |
| `orca/bot-prancheta/memory/mobbin-repertorio.md` | `~/.orca/bots/prancheta/memory/mobbin-repertorio.md` | cópia |
| `orca/estado/automations-prancheta.json` | `~/Library/Application Support/Orca/profiles/local-default/profile-state.db (automations, id 2cfc7f2c…)` | extraído (só a linha da Prancheta; desligada) |
| `orca/estado/bot-memory-history.json` | `~/Library/Application Support/Orca/bot-memory-history/10bccfe4-….json` | cópia |
| `orca/estado/bots-prancheta.json` | `~/Library/Application Support/Orca/profiles/local-default/profile-state.db (bots, folder prancheta)` | extraído |
| `orca/forja-specs/acervo-inteiro.md` | `~/.orca/bots/forja/memory/specs/acervo-inteiro.md` | cópia |
| `orca/forja-specs/capturar-l2-l4.md` | `~/.orca/bots/forja/memory/specs/capturar-l2-l4.md` | cópia |
| `orca/forja-specs/forja-journal-2026-11.md` | `~/.orca/bots/forja/memory/journal/2026-11.md` | cópia |
| `orca/forja-specs/gates.md` | `~/.orca/bots/forja/memory/specs/gates.md` | cópia |
| `orca/forja-specs/p0-pacote-ia.md` | `~/.orca/bots/forja/memory/specs/p0-pacote-ia.md` | cópia |
| `orca/outros-bots/SKILLS.md` | `~/.orca/bots/SKILLS.md` | cópia (cita a Prancheta) |
| `orca/outros-bots/brasa-SOUL.md` | `~/.orca/bots/brasa/SOUL.md` | cópia (bot que delega à Prancheta) |
| `orca/outros-bots/lumi-SOUL.md` | `~/.orca/bots/lumi/SOUL.md` | cópia (bot que delega à Prancheta) |
| `orca/outros-bots/prisma-SOUL.md` | `~/.orca/bots/prisma/SOUL.md` | cópia (bot que delega à Prancheta) |
| `orca/outros-bots/tinta-SOUL.md` | `~/.orca/bots/tinta/SOUL.md` | cópia (bot que delega à Prancheta) |
| `orca/outros-bots/traco-SOUL.md` | `~/.orca/bots/traco/SOUL.md` | cópia (bot que delega à Prancheta) |
