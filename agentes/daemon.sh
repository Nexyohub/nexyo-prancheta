#!/bin/bash
# Inicia o daemon do Claude do Nexyo Hub. Carrega o ambiente de ~/.nexyo/hub-agentes.env (HUB_URL, HUB_AGENTE_TOKEN,
# ...), arquivo local fora do git, e entrega o laço ao Node: o texto dos pedidos nunca passa por shell.
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
ENV_ARQ="${HUB_AGENTES_ENV:-$HOME/.nexyo/hub-agentes.env}"
if [ -f "$ENV_ARQ" ]; then set -a; . "$ENV_ARQ"; set +a; fi
: "${HUB_URL:?defina HUB_URL em $ENV_ARQ}"
: "${HUB_AGENTE_TOKEN:?defina HUB_AGENTE_TOKEN em $ENV_ARQ}"
exec node "$AQUI/daemon.mjs"
