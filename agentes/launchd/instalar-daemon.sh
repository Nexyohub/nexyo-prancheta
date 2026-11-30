#!/bin/bash
# Renderiza o plist do daemon do Claude com caminhos absolutos e copia para ~/Library/LaunchAgents. Não liga nada.
# Antes: ~/.nexyo/hub-agentes.env (0600) a partir de agentes/hub-agentes.env.example, e `npm ci` em ferramentas/hub-mcp.
# Uso: instalar-daemon.sh [--dry-run]    (CLAUDE_BIN e LAUNCH_AGENTS_DIR podem ser trocados por ambiente)
set -euo pipefail

AQUI="$(cd "$(dirname "$0")" && pwd)"
MODELO="$AQUI/br.com.nexyohub.agentes.plist"
NOME="br.com.nexyohub.agentes.plist"

# Sempre o checkout principal: worktree é apagada ao concluir a tarefa, e o daemon pararia junto.
COMUM="$(git -C "$AQUI" rev-parse --path-format=absolute --git-common-dir)"
RAIZ="$(dirname "$COMUM")"
CLAUDE="${CLAUDE_BIN:-$(command -v claude || echo "$HOME/.local/bin/claude")}"
CAMINHO="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$HOME/.local/bin"

render() {
  sed -e "s|__RAIZ__|$RAIZ|g" -e "s|__PATH__|$CAMINHO|g" -e "s|__CLAUDE__|$CLAUDE|g" "$MODELO"
}

if [ "${1:-}" = "--dry-run" ]; then
  render
  exit 0
fi

DESTINO="${LAUNCH_AGENTS_DIR:-$HOME/Library/LaunchAgents}"
mkdir -p "$DESTINO"
render > "$DESTINO/$NOME"
echo "Copiado para $DESTINO/$NOME"
echo "Para ligar: launchctl bootstrap gui/$(id -u) $DESTINO/$NOME"
echo "Para reler o ambiente depois: launchctl kickstart -k gui/$(id -u)/br.com.nexyohub.agentes"
