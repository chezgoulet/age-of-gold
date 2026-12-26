#!/usr/bin/env bash
# Shares one machine between several workers, and starts a job only when there is memory for it.
#   scripts/gpu-job.sh <cmd>            draws: at most two at a time
#   ALONE=1 scripts/gpu-job.sh <cmd>    draws with nothing else running: use it for frame rates
# vitest and vite build are recognised and run one at a time, beside the drawing.
set -euo pipefail
dir="${XDG_RUNTIME_DIR:-/tmp}/golden-age"; mkdir -p "$dir"; need=3800 kind=draw
case " $* " in *vitest*|*"vite build"*) kind=plain need=2300;; esac
exec 7>"$dir/gate.lock" 8>"$dir/a.lock" 9>"$dir/b.lock" 6>"$dir/plain.lock"
if [ "$kind" = plain ]; then flock 6; if [ -n "${ALONE:-}" ]; then flock 7; else flock -s 7; fi
elif [ -n "${ALONE:-}" ]; then flock 7
else flock -s 7; until flock -n 8 || flock -n 9; do sleep 3; done; fi
for _ in $(seq 60); do [ "$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo)" -gt "$need" ] && break; sleep 5; done
nice -n 5 "$@" 6>&- 7>&- 8>&- 9>&-
