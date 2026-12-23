// Corre el ELF real dentro del emulador de la web: prueba el juego y el emulador a la vez.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LinuxProcess } from '../web/linux.mjs';

const elf = readFileSync(new URL('../build/tragabolas', import.meta.url));
const CROC_ROW = 21;
const CROC = '▀'.repeat(8);

function boot(options = {}) {
  let output = '';
  const decoder = new TextDecoder();
  const game = new LinuxProcess(elf, {
    onOutput: (bytes) => { output += decoder.decode(bytes, { stream: true }); },
    random: (bytes) => bytes.fill(7),
    ...options,
  });
  return {
    game,
    output: () => output,
    // Manda teclas y corre hasta el próximo sleep o la salida.
    tick(keys = '') {
      game.sendInput(keys);
      return game.run();
    },
    rows() {
      const frame = output.slice(output.lastIndexOf('\x1b[?2026h'), output.lastIndexOf('\x1b[?2026l'));
      return frame.split(/\x1b\[\d\d;1H/).slice(1);
    },
    screen() { return this.rows().join('\n'); },
    crocCol() { return this.rows()[CROC_ROW].indexOf(CROC); },
    ballCol() {
      return this.rows().slice(0, CROC_ROW).map((row) => row.search(/[▀▄]/)).find((col) => col >= 0);
    },
  };
}

function loseGame(app) {
  app.tick('a');
  for (let i = 0; i < 400 && !app.screen().includes('2: RETRY'); i++) app.tick('a');
}

test('el menú ocupa 24 filas de 80 columnas y 4 sale con la terminal restaurada', () => {
  const app = boot();
  const before = app.game.termios.slice();
  app.tick();
  assert.match(app.screen(), /PULSE 1 PARA JUGAR/);
  assert.deepEqual(app.rows().map((row) => row.length), Array(24).fill(80));
  assert.notDeepEqual(app.game.termios, before);
  assert.deepEqual(app.tick('x4'), { exitCode: 0 });
  assert.deepEqual(app.game.termios, before);
  assert.ok(app.output().endsWith('\x1b[?25h\x1b[?1049l'));
});

test('atrapar pelotas suma de a un punto y no borra la pantalla entre frames', () => {
  const app = boot();
  app.tick();
  app.tick('1');
  const scores = new Set();
  const spawns = new Set();
  let score = '000';
  for (let i = 0; i < 700; i++) {
    const offset = app.ballCol() - app.crocCol();
    app.tick(offset < 2 ? 'a' : offset > 5 ? 'd' : '');
    const now = app.screen().match(/SCORE: (\d{3})/)[1];
    if (now !== score) spawns.add(app.ballCol());
    scores.add((score = now));
  }
  assert.deepEqual([...scores].slice(0, 6), ['000', '001', '002', '003', '004', '005']);
  assert.ok(spawns.size > 1, 'la pelota sale de columnas distintas');
  assert.equal(app.output().split('\x1b[2J').length - 1, 1);
});

test('perder muestra GAME OVER y reintentar arranca de cero', () => {
  const app = boot();
  app.tick();
  app.tick('1');
  loseGame(app);
  assert.match(app.screen(), /2: RETRY/);
  assert.doesNotMatch(app.screen(), /1: RESUME/);
  app.tick('2');
  assert.match(app.screen(), /SCORE: 000/);
  assert.equal(app.crocCol(), 36);
});

test('la pausa conserva la partida', () => {
  const app = boot();
  app.tick();
  app.tick('1');
  app.tick('d');
  const col = app.crocCol();
  app.tick('p');
  assert.match(app.screen(), /1: RESUME/);
  app.tick('1');
  assert.equal(app.crocCol(), col);
});

test('el cocodrilo hace un paso por tick, frena en los bordes e ignora las flechas', () => {
  const app = boot();
  app.tick();
  app.tick('1');
  app.tick('dddddd');
  assert.equal(app.crocCol(), 40); // (144 + 18) / 4
  app.tick('\x1b[D\x1bOA');
  assert.equal(app.crocCol(), 40);
  for (let i = 0; i < 12; i++) app.tick('D');
  assert.equal(app.crocCol(), 70);
  for (let i = 0; i < 20; i++) app.tick('A');
  assert.equal(app.crocCol(), 1);
});

test('una terminal chica corta con un mensaje', () => {
  const app = boot({ cols: 79 });
  assert.deepEqual(app.tick(), { exitCode: 1 });
  assert.match(app.output(), /80x24/);
});
