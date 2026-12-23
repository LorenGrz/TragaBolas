# 0001. La web emula el ELF de Linux

Fecha: 2026-12-23. Estado: aceptada.

## Contexto

El juego tiene que poder jugarse en el navegador como si fuera una terminal, y el proyecto es de assembler.

## Decisión

La página baja el ejecutable de Linux y lo corre en un intérprete propio de x86-64 (`web/x64.mjs`), con las
pocas syscalls que usa (`web/linux.mjs`) y xterm.js como terminal.

## Alternativas

- **Reescribir el juego en JavaScript o WebAssembly**: dos juegos para mantener, y la web ya no sería assembler.
- **v86**: emula x86 de 32 bits y necesita bootear un sistema, con varios MB de descarga.
- **Blink compilado a WebAssembly**: emula x86-64 completo, pero suma una dependencia grande y una compilación
  con Emscripten para un binario de 11 KB.

## Consecuencias

- El intérprete solo cubre las instrucciones que el juego usa. Una nueva corta con un error que dice cuál es,
  y hay que agregarla en `web/x64.mjs`.
- Los tests corren el ELF real en Node sin una terminal, y prueban el juego y el emulador a la vez.
- Una syscall nueva en `src/linux.asm` también va en `web/linux.mjs`.
