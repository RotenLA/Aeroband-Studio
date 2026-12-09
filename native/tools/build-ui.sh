#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../web-source"
bun run electron:build
cp -R dist-electron/. ../ui/
