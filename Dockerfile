# Toolchain de compilación: no hace falta instalar nada más que Docker.
FROM debian:trixie-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends make nasm binutils binutils-mingw-w64-x86-64 mingw-w64-x86-64-dev python3 \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
