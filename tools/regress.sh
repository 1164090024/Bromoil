#!/usr/bin/env bash
# Regression baseline wrapper for Linux / WSL. See docs/REGRESSION.md.
set -euo pipefail
cd "$(dirname "$0")/.."
HOST="${1:-build/host-linux-x64/spektralab-host}"
RES="${2:-build/host-linux-x64/engine}"
shift $(( $# > 2 ? 2 : $# ))
exec python3 tools/regress.py --host "$HOST" --resources "$RES" "$@"
