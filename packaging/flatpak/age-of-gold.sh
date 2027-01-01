#!/usr/bin/env bash
set -euo pipefail
export TMPDIR="${XDG_RUNTIME_DIR}/app/${FLATPAK_ID}" # so that a second copy can find the first
exec zypak-wrapper /app/age-of-gold/age-of-gold "$@"
