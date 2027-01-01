#!/usr/bin/env bash
# Shares one machine between several workers, first come first served, and starts a job only when there is memory for it.
#   scripts/gpu-job.sh <cmd>            draws: at most two at a time
#   ALONE=1 scripts/gpu-job.sh <cmd>    draws with nothing else running: use it for frame rates
# vitest and vite build are recognised and run one at a time, beside the drawing.
set -euo pipefail
dir="${XDG_RUNTIME_DIR:-/tmp}/golden-age"; mkdir -p "$dir"; need=3800 kind=draw
case " $* " in *vitest*|*"vite build"*) kind=plain need=2300;; esac
exec 5>"$dir/queue.lock" 6>"$dir/plain.lock" 8>"$dir/a.lock" 9>"$dir/b.lock"
if [ "$kind" = plain ]; then flock 6
else
  flock 5 # whoever is at the head of the line waits for a place; the rest wait behind
  if [ -n "${ALONE:-}" ]; then flock 8; flock 9; flock 6
  else until flock -n 8 || flock -n 9; do sleep 0.5; done; fi
  flock -u 5
fi
for _ in $(seq 60); do [ "$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo)" -gt "$need" ] && break; sleep 5; done
nice -n 5 "$@" 5>&- 6>&- 8>&- 9>&-
