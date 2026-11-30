# Prancheta — agente de design de site da Nexyo

A Prancheta é a designer da Nexyo. Ela decide a direção visual e o texto do **site proposto**, da **demonstração** e das
**prévias** de cada lead, usando um acervo de referência de 7.756 sites estudados por nicho. **Gerar nunca envia nem
publica:** a peça fica pronta e uma pessoa decide. Por decisão do dono, proposta, demo e site de cliente só saem pela
Prancheta.

Este repositório é a exportação completa dela a partir do monorepo `nexyo-empresa`. A origem de cada arquivo está no
[MANIFESTO.md](MANIFESTO.md), que lista também o que ficou de fora e por quê.

## Como ela funciona

```
Hub (nexyo-financeiro)  ──fila──▶  daemon do Mac (agentes/daemon.mjs)
   pede "site_do_pacote"              │ reconhece o pedido da Prancheta
                                      ▼
                         agentes/prancheta-site.mjs
                           empacota nexyo-financeiro/lib/pacotes/prancheta.daemon.tsx (esbuild)
                           direção (1 IA) → escritor (1 IA) → travas (código) → 4 lentes (1 IA), até 3 tentativas
                                      │
                                      ▼
                         ferramentas/hub-mcp  site_pacote_salvar  ──▶  Hub confere de novo e mostra em /p/[token]/site
```

- **Direção por nicho** (`agentes/prancheta-direcao.mjs`): escreve `nexyo-financeiro/lib/pacotes/direcao-prancheta.json`,
  sem lead e sem PII, no máximo 1 vez a cada 24 h.
- **Prompt do papel**: `agentes/_base.md` + `agentes/producao-sites.md` + os anexos de `agentes/permissoes.json`
  (régua `agentes/designer.md` e o conhecimento em `agentes/producao-sites/conhecimento/`).
- **Acervo**: código em `agentes/producao-sites/referencias/`, índices em `agentes/producao-sites/referencias/dados/`
  e em `acervo/` (índice consolidado, leituras de IA, síntese por nicho). As 8.162 pastas de sites (17 GB) ficam no
  release `acervo-completo` (partes zstd; remontar no MANIFESTO) e no SSD em `/Volumes/PortableSSD/prancheta-acervo/sites/`.
- **Especialista do Claude Code**: `.claude/agents/nexyo-prancheta.md`.
- **Bot do Orca**: `orca/bot-prancheta/` (SOUL, MEMORY, memória) e `orca/estado/` (registro e a automação, desligada).
- **Integração no Hub**: `nexyo-financeiro/` traz só as partes que chamam ou servem a Prancheta (pacotes, rotas do
  daemon, páginas `/p/[token]/site|demo|presenca`, migrações do Supabase). O dash completo continua no monorepo.
- **Mascote**: `mascote-prancheta/` (prompt e referências da família).

## Instalar

Requisitos: Node 20+, `claude` CLI logado na assinatura, e o dash `nexyo-financeiro` do monorepo (o runner usa o
esbuild e o `tsconfig.json` dele para empacotar o pipeline).

```bash
cd agentes && npm ci
```

```bash
cd ferramentas/hub-mcp && npm ci
```

```bash
mkdir -p ~/.nexyo && install -m 600 agentes/hub-agentes.env.example ~/.nexyo/hub-agentes.env
```

Preencha `~/.nexyo/hub-agentes.env` (nomes em [.env.example](.env.example); nunca commite valores). Para rodar o daemon
no Mac, siga [agentes/INSTALAR.md](agentes/INSTALAR.md) (`agentes/launchd/instalar-daemon.sh`). O plist que estava
instalado está em `launchd-instalado/` para referência.

## Rodar

Direção por nicho (1 chamada, teto de 24 h; `--forcar` ignora o teto):

```bash
node agentes/prancheta-direcao.mjs
```

Consultar o acervo:

```bash
node agentes/producao-sites/referencias/acervo.mjs --sintese clinica
```

```bash
node agentes/producao-sites/referencias/acervo.mjs --nicho clinica --conceito hero --limite 5
```

Capturar prints que faltam (poucos sites por vez):

```bash
cd agentes && nice -n 10 node producao-sites/referencias/capturar.mjs --so a.com,b.com --paralelos 2 --chrome <chrome>
```

Daemon (atende a fila do Hub, inclusive a Prancheta): `bash agentes/daemon.sh`.

Testes:

```bash
cd agentes && npm test
```

```bash
cd ferramentas/hub-mcp && npm test
```

Os testes do dash (`nexyo-financeiro/**/*.test.ts`) rodam com o vitest do monorepo.

## Regras que não se negociam

- Texto, imagem, logo e marca de site do acervo nunca entram em peça de cliente: aprende-se a técnica, a peça é escrita do zero.
- Fato observado com fonte; sem dado, a seção não aparece. Nada de número, preço, case ou depoimento inventado.
- PII: só o contato do cadastro do lead, no CTA. Prévia privada, `noindex`, nunca no domínio do lead.
- Custo R$0: imagem só pelo portão `codex-imagem`.
