#!/bin/sh
set -eu

ENV_FILE="${ENV_FILE:-/app/data/.env}"
export ENV_FILE

# Render's free filesystem is ephemeral, so a fresh instance might not have
# the managed settings file yet. Keep the public service protected by default
# while preserving any choice already written by the authenticated Web UI.
env_dir="$(dirname "$ENV_FILE")"
mkdir -p "$env_dir"

if [ ! -f "$ENV_FILE" ]; then
    printf '%s\n' \
        '# Managed runtime settings for Render.' \
        'ADMIN_AUTH_ENABLED=true' \
        > "$ENV_FILE"
elif ! grep -q '^ADMIN_AUTH_ENABLED=' "$ENV_FILE"; then
    printf '%s\n' 'ADMIN_AUTH_ENABLED=true' >> "$ENV_FILE"
fi

exec /usr/local/bin/docker-entrypoint.sh "$@"
