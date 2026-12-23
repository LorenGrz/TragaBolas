// Une el proceso emulado con xterm.js, el teclado y los botones táctiles.

import { LinuxProcess } from './linux.mjs';
import { Terminal } from './vendor/xterm.mjs';

const COLS = 80;
const ROWS = 24;
const KEY_REPEAT_MS = 55; // un paso por tick del juego
const MIN_FONT = 6;
const MAX_FONT = 24;

// Estos tres valores siguen a style.css.
const GAP = 12;
const SIDE_KEYS = matchMedia('(any-pointer: coarse) and (orientation: landscape) and (max-height: 480px)');
const SIDE_KEYS_WIDTH = 2 * (80 + 48) + 4 * 6;

const container = document.getElementById('terminal');
const fontFamily = getComputedStyle(document.body).fontFamily;
const term = new Terminal({
  cols: COLS,
  rows: ROWS,
  fontFamily,
  fontSize: MIN_FONT,
  scrollback: 0,
  theme: { background: '#000000', black: '#000000' },
});

let game = null;

// Busca la letra más grande con la que entran 80x24 sin agrandar la página.
function fit() {
  const context = document.createElement('canvas').getContext('2d');
  context.font = `100px ${fontFamily}`;
  const metrics = context.measureText('W');
  const cellWidth = metrics.width / 100;
  const cellHeight = (metrics.fontBoundingBoxAscent + metrics.fontBoundingBoxDescent) / 100;

  const frame = document.querySelector('.window');
  const screen = container.querySelector('.xterm-screen');
  const keys = document.querySelector('.keys');
  const footer = document.querySelector('footer');
  const style = getComputedStyle(document.body);
  // Lo que ocupa todo lo que no es la terminal: bordes, botones, pie y márgenes.
  let usedWidth = frame.offsetWidth - screen.offsetWidth
    + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
  let usedHeight = frame.offsetHeight - screen.offsetHeight
    + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
  if (SIDE_KEYS.matches) {
    usedWidth += SIDE_KEYS_WIDTH;
  } else {
    usedHeight += footer.offsetHeight + GAP;
    if (keys.offsetHeight) usedHeight += keys.offsetHeight + GAP;
  }

  const byWidth = (document.documentElement.clientWidth - usedWidth) / (COLS * cellWidth);
  const byHeight = (window.innerHeight - usedHeight) / (ROWS * cellHeight);
  // Un cuarto de punto de margen absorbe el redondeo de celdas de xterm.
  const size = Math.floor(Math.min(byWidth, byHeight) * 4 - 1) / 4;
  term.options.fontSize = Math.min(MAX_FONT, Math.max(MIN_FONT, size));
}

function runGame(elf) {
  const process = new LinuxProcess(elf, { cols: COLS, rows: ROWS, onOutput: (bytes) => term.write(bytes) });
  game = process;
  term.reset();
  term.write('$ ./tragabolas\r\n');

  const step = () => {
    const { sleepMs, exitCode } = process.run();
    if (exitCode === undefined) {
      setTimeout(step, sleepMs);
      return;
    }
    game = null;
    term.write('$ \r\n\r\nEl juego terminó. Apretá una tecla para volver a abrirlo.\r\n');
  };
  step();
}

function bindKeys(press) {
  term.onData(press);
  for (const button of document.querySelectorAll('.keys button')) {
    const { key, repeat } = button.dataset;
    let timer = 0;
    const release = () => clearInterval(timer);
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      release();
      press(key);
      if (repeat !== undefined) timer = setInterval(press, KEY_REPEAT_MS, key);
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture']) {
      button.addEventListener(type, release);
    }
    window.addEventListener('blur', release);
    button.addEventListener('contextmenu', (event) => event.preventDefault());
    // detail 0: activado con el teclado o un lector de pantalla, no con el dedo.
    button.addEventListener('click', (event) => { if (event.detail === 0) press(key); });
  }
}

async function main() {
  term.open(container);
  // Los botones reemplazan al teclado en pantalla, que taparía el juego.
  if (matchMedia('(pointer: coarse)').matches) term.textarea.inputMode = 'none';
  await document.fonts.ready;
  fit();
  window.addEventListener('resize', fit);

  const response = await fetch('tragabolas');
  if (!response.ok) throw new Error(`no se pudo bajar el binario (${response.status})`);
  const elf = new Uint8Array(await response.arrayBuffer());

  bindKeys((text) => {
    if (game) game.sendInput(text);
    else runGame(elf);
  });
  runGame(elf);
  term.focus();
}

main().catch((error) => {
  console.error(error);
  term.write(`\r\ntragabolas: ${error.message}\r\n`);
});
