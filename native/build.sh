#!/usr/bin/env bash
set -euo pipefail
# Shells started outside a login session may lack Homebrew / CMake.app on PATH.
export PATH="/opt/homebrew/bin:/usr/local/bin:/Applications/CMake.app/Contents/bin:$PATH"
cd "$(dirname "$0")"
JOBS="$( (sysctl -n hw.logicalcpu 2>/dev/null || nproc 2>/dev/null || echo 4) )"
ARGS=(-DCMAKE_BUILD_TYPE=Release)
if [ "$(uname -s)" = "Darwin" ]; then
  # Runs on macOS 13 and later, on Apple Silicon and Intel. MACOS_ARCHS=arm64 ./build.sh builds one architecture only (about twice as fast).
  ARGS+=(-DCMAKE_OSX_DEPLOYMENT_TARGET=13.0 "-DCMAKE_OSX_ARCHITECTURES=${MACOS_ARCHS:-arm64;x86_64}")
  # The cache of an earlier build keeps its old target and architectures.
  rm -f build/CMakeCache.txt
fi
cmake -S . -B build "${ARGS[@]}"
cmake --build build --config Release --parallel "$JOBS"
if [ "$(uname -s)" = "Darwin" ]; then
  APP="$PWD/dist/Aeroband Studio.app"
  BIN="$APP/Contents/MacOS/Aeroband Studio"
  if [ -f "$BIN" ]; then
    # Seal the whole bundle with a local (ad-hoc) signature; this is not an Apple Developer ID signature.
    codesign --force --deep --sign - "$APP" >/dev/null 2>&1 || echo "提示：本机签名未完成，不影响在本机运行。"
    printf '\n架构: %s\n' "$(lipo -archs "$BIN" 2>/dev/null || echo 未知)"
    printf '最低系统: macOS %s\n' "$(otool -l "$BIN" 2>/dev/null | awk '/LC_BUILD_VERSION/{f=1} f&&/minos/{print $2; exit}')"
    printf '\n拷到其他 Mac 后如提示“已损坏”或“无法验证开发者”，在那台 Mac 的终端执行一次：\n  xattr -cr "/Applications/Aeroband Studio.app"   （路径换成实际位置）\n'
  fi
fi
printf '\n输出目录: %s/dist\n' "$PWD"
