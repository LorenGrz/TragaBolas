# TragaBolas

Juego de terminal en assembler x86-64 (NASM) para Windows y Linux, con versión web. Estado: `.agents/CONTEXT.md`.
Mapa de archivos, comandos y diferencias con el original: `README.md`.

## Reglas

- `src/game.asm` no llama al sistema operativo: solo usa `plat_seed`, `plat_key`, `plat_sleep` y `plat_write`.
  Una función nueva de plataforma va en `linux.asm` y en `windows.asm`.
- Las funciones de plataforma conservan `rbx`, `rbp` y `r12`-`r15`. Todo lo demás se pierde. El detalle de Win64
  (alineación, shadow space) queda en `windows.asm`.
- Nunca borrar la pantalla entre frames (`ESC[2J`): trae de vuelta el parpadeo.
- El frame es de 80x24. Una celda que no es ASCII se agrega a `glyphs`.
- La web corre el ELF de Linux. Una instrucción nueva puede faltar en `web/x64.mjs` y una syscall nueva en
  `web/linux.mjs`: los tests lo muestran.
- `web/vendor/` es xterm.js 6.0.0 de npm sin la línea de `sourceMappingURL`. No se edita.
- Los comentarios de los `.asm` van sin acentos.

## Verificar

`scripts/build.sh site && node --test tests/game.test.mjs`. NASM compila con `-w+all -Werror`. Los tests no cubren
`windows.asm`: un cambio ahí se prueba en una consola de Windows.

## Git

Base `main`, una rama y un PR por cambio, merge commit con el CI en verde. Cada push a `main` publica en
GitHub Pages.
