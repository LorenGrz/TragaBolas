#!/usr/bin/env bash
# Compila dentro de Docker. Uso: scripts/build.sh [objetivo de make]
set -euo pipefail
cd "$(dirname "$0")/.."

# Git Bash en Windows: Docker necesita la ruta C:/..., y sin conversiones automáticas.
root=$(pwd -W 2>/dev/null || pwd)
export MSYS_NO_PATHCONV=1

docker build -q -t tragabolas-build . >/dev/null
docker run --rm -v "$root:/src" tragabolas-build make "$@"
