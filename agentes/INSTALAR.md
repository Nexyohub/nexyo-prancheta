# Daemon do Claude do Hub — instalação no Mac

O daemon atende os pedidos da tela Claude: busca a fila no Hub, roda `claude -p` com o prompt do papel e liga o
servidor MCP do Hub (`ferramentas/hub-mcp`) com as ferramentas daquele papel (`permissoes.json`).

1. **Ambiente.** Copie o modelo e preencha (o comentário de cada variável diz de onde vem o valor):
   ```bash
   mkdir -p ~/.nexyo && install -m 600 agentes/hub-agentes.env.example ~/.nexyo/hub-agentes.env
   ```
   Modelo: [`hub-agentes.env.example`](hub-agentes.env.example). No Worker, `HUB_AGENTE_TOKEN` é o mesmo valor.
2. **Dependências do MCP**, no checkout principal (sem elas o MCP não sobe e o Claude responde sem ferramenta):
   ```bash
   (cd ferramentas/hub-mcp && npm ci)
   ```
3. **Plist com caminhos absolutos** (o launchd não expande `$HOME`), apontando sempre para o checkout principal, que
   precisa ter o `agentes/` já integrado (rodar de uma worktree não muda isso: o plist aponta para o principal):
   ```bash
   bash agentes/launchd/instalar-daemon.sh            # --dry-run mostra sem copiar
   launchctl bootout gui/$(id -u)/br.com.nexyohub.agentes 2>/dev/null   # só se já estava carregado
   launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/br.com.nexyohub.agentes.plist
   ```
4. **Conferir.** `~/Library/Logs/nexyo-agentes.log` diz "daemon … iniciado" e não mostra "ciclo falhou". Mudou o
   `~/.nexyo/hub-agentes.env`? `launchctl kickstart -k gui/$(id -u)/br.com.nexyohub.agentes` relê.

Sintoma → causa, já medidos em 21/11:

| Sintoma | Causa |
|---|---|
| Rotas do daemon respondem 401 | `HUB_AGENTE_TOKEN` diferente no Worker e no arquivo |
| Pedido volta com "as ferramentas do CRM não subiram" (antes: Claude dizia "não tenho acesso às ferramentas") | o daemon confere o MCP antes de rodar (`conferir-mcp.mjs`) e o log diz o motivo (`pedido … não rodou: mcp …`). Em geral: falta `npm ci` em `ferramentas/hub-mcp`, ou `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` no arquivo |
| launchd não acha `claude` | plist copiado à mão com `$HOME` no PATH; use o instalador |

## Ciclo do Aprendizado (todos os dias)

Todos os dias, às 08:00, 11:00, 14:00, 17:00 e 20:00 (hora do Mac, que está em America/Sao_Paulo), o `aprendizado/ciclo.sh` carrega o `~/.nexyo/hub-agentes.env` (ou `HUB_AGENTES_ENV`), confere por org se houve novidade desde o último ciclo e se o teto do dia (10 ciclos com Claude) não foi atingido, lê as últimas 72 horas com o acumulado de 4 semanas, pede ao Claude (Opus)
até 6 propostas sustentadas por número e grava pela RPC `hub_aprendizado_registrar`. Nada muda no Hub até o dono
aprovar a proposta no painel. Nenhuma mensagem sai para lead.

1. **Ambiente.** O mesmo `~/.nexyo/hub-agentes.env` do daemon, com `CRM_SUPABASE_URL` e `CRM_SUPABASE_SERVICE_KEY`
   (os do `nexyo-financeiro/.env.local`). Motor: se o Keychain `anthropic-api-key` guarda uma chave `sk-ant-…`, usa a
   API pelo SDK (`cd agentes && npm ci`); senão usa o `claude` CLI na assinatura, sem ferramenta e sem MCP.
2. **Ensaio sem gravar** (só lê o banco e chama o Claude; escreve o resultado em arquivo):
   ```bash
   node agentes/aprendizado/ciclo.mjs --org <uuid> --horas 72 --semanas 4 --saida /tmp/aprendizado.json
   ```
   Opções: `--horas N` (janela recente, padrão 72), `--semanas N` (acumulado, só agregados, padrão 4), `--teto N`
   (ou `APRENDIZADO_TETO_DIARIO`, padrão 10), `--desde AAAA-MM-DD` (rodada manual: não confere novidade), `--persona <arquivo>` (quando ainda não há `persona:helena` ativa no banco; exige
   `--org` e até 20.000 caracteres), `--gravar`. O log tem uma linha por org (`org`, `janela`, `vazio`, `propostas`,
   `descartadas`, `tokens`, `custo`), ou `sem_novidade`/`teto_atingido` quando o Claude não foi chamado. Proposta cuja chave já
   tem outra pendente na org só atualiza a evidência da pendente (`atualizadas`).
3. **Primeira versão da persona.** O agendamento não passa `--persona`, então sem `persona:helena` ativa ele nunca
   propõe persona. Para a primeira, rode uma vez à mão, org por org, e aprove no painel:
   ```bash
   node agentes/aprendizado/ciclo.mjs --org <uuid> --persona <arquivo-da-persona.md> --gravar
   ```
4. **Agenda** (plist com caminhos absolutos, a partir do checkout principal):
   ```bash
   RAIZ="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")"
   sed -e "s|__RAIZ__|$RAIZ|g" -e "s|__PATH__|/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$HOME/.local/bin|g" \
       -e "s|__CLAUDE__|$(command -v claude)|g" -e "s|__HOME__|$HOME|g" \
       agentes/launchd/br.com.nexyohub.aprendizado.plist > ~/Library/LaunchAgents/br.com.nexyohub.aprendizado.plist
   launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/br.com.nexyohub.aprendizado.plist
   ```
   Log em `~/Library/Logs/nexyo-aprendizado.log`. Rodar agora: `launchctl kickstart gui/$(id -u)/br.com.nexyohub.aprendizado`.
