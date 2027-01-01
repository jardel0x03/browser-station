#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
export PATH="$HOME/.kiri/bin:$PATH"
for tool in docker docker-credential-osxkeychain; do
  if [ ! -x "$HOME/.kiri/bin/$tool" ]; then
    echo "Kiri tool not found: $tool. Check your Kiri installation." >&2
    exit 1
  fi
done
if [ ! -S "$HOME/.kiri/run/docker.sock" ]; then
  echo "Start Kiri first." >&2
  exit 1
fi
# Scope the Kiri helper and endpoint to this invocation only.
umask 077
config=$(mktemp -d "${TMPDIR:-/tmp}/station-kiri.XXXXXXXX")
trap 'rm -rf "$config"' EXIT
trap 'exit 1' HUP INT TERM
printf '%s\n' '{"credsStore":"osxkeychain"}' > "$config/config.json"
ln -s "$HOME/.docker/cli-plugins" "$config/cli-plugins"
unset DOCKER_CONTEXT DOCKER_TLS_VERIFY DOCKER_CERT_PATH
export DOCKER_CONFIG="$config"
export DOCKER_HOST="unix://$HOME/.kiri/run/docker.sock"
case "${1:-}" in
  "") docker compose up -d ;;
  dev) docker compose -f docker-compose.dev.yaml up -d --build ;;
  *) echo "Usage: $0 [dev]" >&2; exit 2 ;;
esac
