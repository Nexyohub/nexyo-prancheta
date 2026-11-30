#!/bin/bash
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
ENV_ARQ="${HUB_AGENTES_ENV:-$HOME/.nexyo/hub-agentes.env}"
if [ -f "$ENV_ARQ" ]; then set -a; . "$ENV_ARQ"; set +a; fi
: "${CRM_SUPABASE_URL:?defina CRM_SUPABASE_URL em $ENV_ARQ}"
: "${CRM_SUPABASE_SERVICE_KEY:?defina CRM_SUPABASE_SERVICE_KEY em $ENV_ARQ}"
CHAVE="$(security find-generic-password -s anthropic-api-key -w 2>/dev/null || true)"
case "$CHAVE" in
  sk-ant-*) export ANTHROPIC_API_KEY="$CHAVE" ;;
  *) unset ANTHROPIC_API_KEY ;;
esac
unset CHAVE
exec node "$AQUI/ciclo.mjs" --gravar "$@"
