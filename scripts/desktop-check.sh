#!/usr/bin/env bash
# Checks a desktop build away from the desk of whoever is at the machine.   scripts/desktop-check.sh x11|wayland <program> [outdir] [-- switches]
# x11: under Xvfb. wayland: in a GNOME shell without a screen, which draws with the real card as a player's desktop would.
set -euo pipefail
how=$1; shift; here=$(cd "$(dirname "$0")/.." && pwd); cd "$here"
if [ "$how" = x11 ]; then exec xvfb-run -a -s "-screen 0 1600x900x24" node scripts/desktop-check.mjs "$@"; fi
run=$(mktemp -d); chmod 700 "$run"
export XDG_RUNTIME_DIR=$run XDG_CONFIG_HOME=$run/config XDG_CACHE_HOME=$run/cache XDG_DATA_HOME=$run/data OWN_WAYLAND=aog-check; unset DISPLAY WAYLAND_DISPLAY
dbus-run-session -- bash -c 'gnome-shell --headless --wayland --no-x11 --wayland-display=aog-check --virtual-monitor 1600x900 > "$XDG_RUNTIME_DIR/shell.log" 2>&1 & s=$!
for _ in $(seq 60); do [ -S "$XDG_RUNTIME_DIR/aog-check" ] && break; sleep 0.5; done
[ -S "$XDG_RUNTIME_DIR/aog-check" ] || { echo "no compositor"; tail -5 "$XDG_RUNTIME_DIR/shell.log"; kill $s; exit 3; }
node scripts/desktop-check.mjs "$@"; r=$?; kill $s; wait $s 2>/dev/null; exit $r' _ "$@" || code=$?
rm -rf -- "$run"; exit "${code:-0}"
