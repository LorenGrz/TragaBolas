// Lo mínimo de Linux para correr el ELF del juego: cargarlo y atender sus syscalls.

import { Cpu } from './x64.mjs';

const BASE = 0x400000;
const MEMORY = 0x100000;
const PT_LOAD = 1;

const SYS = { read: 0, write: 1, ioctl: 16, nanosleep: 35, exit: 60, getrandom: 318 };
const IOCTL = { TCGETS: 0x5401, TCSETS: 0x5402, TIOCGWINSZ: 0x5413 };
const ENOTTY = -25;
const TERMIOS_SIZE = 36;
const TERMIOS_LFLAG = 12;
const COOKED_LFLAG = 0x8a3b;

export class LinuxProcess {
  constructor(elf, { onOutput, cols = 80, rows = 24, random = (bytes) => crypto.getRandomValues(bytes) }) {
    this.onOutput = onOutput;
    this.cols = cols;
    this.rows = rows;
    this.random = random;
    this.input = [];
    this.termios = new Uint8Array(TERMIOS_SIZE);
    new DataView(this.termios.buffer).setUint32(TERMIOS_LFLAG, COOKED_LFLAG, true);
    this.result = null;
    this.cpu = new Cpu({ base: BASE, size: MEMORY, onSyscall: () => this.syscall() });
    this.load(elf);
  }

  load(elf) {
    const view = new DataView(elf.buffer, elf.byteOffset, elf.byteLength);
    const isElf64 = view.getUint32(0) === 0x7f454c46 && view.getUint8(4) === 2;
    if (!isElf64 || view.getUint16(18, true) !== 0x3e) throw new Error('no es un ELF x86-64');
    const table = Number(view.getBigUint64(32, true));
    const entrySize = view.getUint16(54, true);
    const count = view.getUint16(56, true);
    for (let i = 0; i < count; i++) {
      const header = table + i * entrySize;
      if (view.getUint32(header, true) !== PT_LOAD) continue;
      const from = Number(view.getBigUint64(header + 8, true));
      const address = Number(view.getBigUint64(header + 16, true));
      const fileSize = Number(view.getBigUint64(header + 32, true));
      this.cpu.slice(address, fileSize).set(elf.subarray(from, from + fileSize));
    }
    this.cpu.rip = Number(view.getBigUint64(24, true));
    this.cpu.r64[4] = BigInt(BASE + MEMORY - 64); // pila al final de la memoria, con argc = 0
  }

  sendInput(text) {
    for (const byte of new TextEncoder().encode(text)) this.input.push(byte);
  }

  // Corre hasta que el programa duerme o termina.
  // -> { sleepMs } o { exitCode }
  run() {
    this.cpu.run();
    return this.result;
  }

  stop(result) {
    this.result = result;
    this.cpu.stopped = true;
  }

  syscall() {
    const { cpu } = this;
    const [number, first, second, third] = [0, 7, 6, 2].map((reg) => cpu.r32[reg * 2]);
    cpu.r64[0] = BigInt.asUintN(64, BigInt(this.dispatch(number, first, second, third)));
  }

  dispatch(number, first, second, third) {
    const { cpu } = this;
    switch (number) {
      case SYS.read: {
        const bytes = this.input.splice(0, third);
        cpu.slice(second, bytes.length).set(bytes);
        return bytes.length;
      }
      case SYS.write:
        this.onOutput(cpu.slice(second, third).slice());
        return third;
      case SYS.ioctl:
        return this.ioctl(second, third);
      case SYS.nanosleep:
        this.stop({ sleepMs: Number(cpu.load(first, 8)) * 1000 + Number(cpu.load(first + 8, 8)) / 1e6 });
        return 0;
      case SYS.getrandom:
        this.random(cpu.slice(first, second));
        return second;
      case SYS.exit:
        this.stop({ exitCode: first });
        return 0;
      default:
        throw new Error(`syscall no implementada: ${number}`);
    }
  }

  ioctl(request, address) {
    const { cpu } = this;
    switch (request) {
      case IOCTL.TCGETS:
        cpu.slice(address, TERMIOS_SIZE).set(this.termios);
        return 0;
      case IOCTL.TCSETS:
        this.termios.set(cpu.slice(address, TERMIOS_SIZE));
        return 0;
      case IOCTL.TIOCGWINSZ:
        cpu.store(address, 2, this.rows);
        cpu.store(address + 2, 2, this.cols);
        return 0;
      default:
        return ENOTTY;
    }
  }
}
