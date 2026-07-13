#!/bin/sh
set -eu

ENV_FILE="${ENV_FILE:-/app/data/.env}"
export ENV_FILE

env_dir="$(dirname "$ENV_FILE")"
mkdir -p "$env_dir"

# The authentication module intentionally reads the toggle from the managed
# env file so it can be changed safely at runtime. Seed only a missing value;
# subsequent changes made in the Web UI remain authoritative.
if [ ! -f "$ENV_FILE" ]; then
    printf '%s\n' \
        '# Managed runtime settings for the Hugging Face Space.' \
        'ADMIN_AUTH_ENABLED=true' \
        > "$ENV_FILE"
elif ! grep -q '^ADMIN_AUTH_ENABLED=' "$ENV_FILE"; then
    printf '%s\n' 'ADMIN_AUTH_ENABLED=true' >> "$ENV_FILE"
fi

exec /usr/local/bin/docker-entrypoint.sh "$@"
