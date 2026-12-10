#!/usr/bin/env bash
set -euo pipefail
# Shells started outside a login session may lack Homebrew / CMake.app on PATH.
export PATH="/opt/homebrew/bin:/usr/local/bin:/Applications/CMake.app/Contents/bin:$PATH"
cd "$(dirname "$0")"
JOBS="$( (sysctl -n hw.logicalcpu 2>/dev/null || nproc 2>/dev/null || echo 4) )"
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release --parallel "$JOBS"
printf '\n输出目录: %s/dist\n' "$PWD"
