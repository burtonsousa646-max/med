#!/usr/bin/env bash
# Запускает один процесс с локальным окружением; секреты остаются в игнорируемом var/.
set -euo pipefail

repository_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
settings_dir="$repository_dir/var/local-services"
service="${1:-}"

case "$service" in
  gateway) package_dir="$repository_dir/server/apps/api-gateway" ;;
  auth) package_dir="$repository_dir/server/apps/auth-service" ;;
  notifications) package_dir="$repository_dir/server/apps/notifications-service" ;;
  host) package_dir="$repository_dir/web/apps/partners-app/host" ;;
  remote) package_dir="$repository_dir/web/apps/partners-app/modules/auth" ;;
  *) printf 'Использование: bash deploy/local/start.sh {gateway|auth|notifications|host|remote}\n' >&2; exit 1 ;;
esac

cd "$package_dir"
if [[ "$service" == remote ]]; then
  exec node node_modules/vite/bin/vite.js preview --host 127.0.0.1
fi

settings_file="$settings_dir/$service.env"
if [[ ! -f "$settings_file" ]]; then
  printf 'Нет локальных настроек %s. См. specs/guides/local-auth-runtime.md\n' "$settings_file" >&2
  exit 1
fi

if [[ "$service" == host ]]; then
  exec node --env-file="$settings_file" node_modules/vite/bin/vite.js --host 127.0.0.1
fi

exec node --env-file="$settings_file" dist/main.js
