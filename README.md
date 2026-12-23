# TragaBolas

Un cocodrilo que atrapa pelotitas, escrito en assembler x86-64 para la terminal. Corre en Windows y en
Linux sin libc ni runtime, y se puede jugar en el navegador: **https://lorengrz.github.io/TragaBolas/**

Es una reescritura para terminal de [AssemblyPlay](https://github.com/MarSiscovich/AssemblyPlay), un juego
de 8086 para DOS hecho por Martina Siscovich, Santiago Rodriguez, Lorenzo Graizzaro, Damian Cabral, Agustin
Lopez y Julian Barberis. Los textos y el arte ASCII de las pantallas son los del original.

## Jugar

- **Web**: el link de arriba. En el celular aparecen botones.
- **Windows**: [tragabolas.exe](https://lorengrz.github.io/TragaBolas/tragabolas.exe), en Windows Terminal.
  No está firmado, así que SmartScreen puede avisar.
- **Linux**: [tragabolas](https://lorengrz.github.io/TragaBolas/tragabolas), después
  `chmod +x tragabolas && ./tragabolas`.

La terminal tiene que ser de 80x24 o más grande. `A` y `D` mueven, `P` pausa y `Ctrl+C` sale.

## Compilar

Solo hace falta Docker:

```
scripts/build.sh         # build/tragabolas y build/tragabolas.exe
scripts/build.sh site    # lo anterior y el sitio en build/site
node --test tests/game.test.mjs    # tests (Node 20 o más nuevo), después de compilar
```

Con `nasm`, `ld` y `x86_64-w64-mingw32-ld` instalados alcanza con `make`.

## Cómo está hecho

| Archivo | Qué hace |
|---|---|
| `src/game.asm` | Todo el juego: menús, física y dibujo. No conoce el sistema operativo |
| `src/linux.asm` | Terminal, teclado y espera con syscalls directas |
| `src/windows.asm` | Lo mismo con la API de consola de `kernel32` |
| `src/screens.inc` | Las pantallas de texto |
| `web/x64.mjs` | Intérprete de x86-64 en JavaScript, con las instrucciones que usa el juego |
| `web/linux.mjs` | Carga el ELF de Linux y atiende sus syscalls |
| `web/app.mjs` | Conecta ese proceso con [xterm.js](https://xtermjs.org) |

**Sin parpadeo.** El original reseteaba el modo de video en cada frame. Acá el frame se arma en memoria y
sale en una sola escritura que pisa cada celda, sin borrar la pantalla. Además usa salida sincronizada
(`ESC[?2026h`) en las terminales que la soportan.

**La web ejecuta el binario.** No hay una versión en JavaScript del juego: la página baja el mismo ELF que
corre en Linux y lo interpreta. El porqué está en
[ADR 0001](docs/decisions/0001-emular-el-elf-en-la-web.md).

**Misma física.** Las cuentas siguen en las coordenadas de 320x200 del original, a un tick cada 55 ms como el
reloj del DOS. Recién al dibujar se pasa a celdas.

## Diferencias con el original

Bugs corregidos:

- La pelota nueva sale de una columna al azar. La rutina existía, pero su resultado no se usaba.
- El puntaje suma de a uno. Antes se acumulaban los dígitos (1, 3, 6...) y no volvía a cero al reintentar.
- Cada punto acelera la pelota siempre. Antes la frenaba si iba para la izquierda.
- La pelota usa todo el ancho. El límite era `115h` (277), aunque el comentario decía 320.
- Una tecla inválida en el menú se ignora. Antes un número cualquiera cerraba el juego.
- El corazón de las vidas se ve. Antes el `1` se dibujaba encima.
- Reanudar y reintentar ya no dejan llamadas sin retorno en la pila.

Cambios por ser de terminal:

- Mantener una tecla da un paso por tick y no deja movimientos en cola.
- El cocodrilo es ASCII y la pelota es medio bloque.
- Las vidas van debajo del puntaje, donde el cocodrilo no las tapa.
- `Ctrl+C` sale siempre.

## Lecciones

- Separar el juego de la plataforma con cuatro funciones alcanzó para tener tres versiones con un solo código.
- Con la misma entrada, la salida del ELF en Linux y en el emulador tiene que ser idéntica byte a byte. Esa
  comparación prueba el intérprete mejor que testear instrucciones sueltas.
- Las flechas llegan como `ESC [ D`: leer byte a byte sin filtrarlas mueve al cocodrilo para el otro lado.

## Próximos pasos

- Más de una vida, récord y flechas: quedaron afuera para respetar el original.
