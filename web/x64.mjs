// Intérprete de x86-64: el subconjunto de enteros que usa el juego.
// Una instrucción que no está implementada corta con un error que dice cuál es.

const RSP = 4;
const RAX = 0;
const RCX = 1;
const RDX = 2;
const RSI = 6;
const RDI = 7;
const MASK64 = 0xffffffffffffffffn;
const SIGN64 = 1n << 63n;

const [ADD, OR, ADC, SBB, AND, SUB, XOR, CMP] = [0, 1, 2, 3, 4, 5, 6, 7];

export class Cpu {
  // La memoria es un bloque único que empieza en la dirección `base`.
  constructor({ base, size, onSyscall }) {
    this.base = base;
    this.bytes = new Uint8Array(size);
    this.view = new DataView(this.bytes.buffer);
    this.onSyscall = onSyscall;
    this.r64 = new BigUint64Array(16);
    this.r32 = new Uint32Array(this.r64.buffer);
    this.r16 = new Uint16Array(this.r64.buffer);
    this.r8 = new Uint8Array(this.r64.buffer);
    this.rip = 0;
    this.cf = this.zf = this.sf = this.of = this.pf = false;
    this.stopped = false;
  }

  // --- memoria

  offset(address, size) {
    const offset = address - this.base;
    if (offset < 0 || offset + size > this.bytes.length) {
      throw new Error(`acceso fuera de memoria: 0x${address.toString(16)} (rip 0x${this.rip.toString(16)})`);
    }
    return offset;
  }

  slice(address, size) {
    const start = this.offset(address, size);
    return this.bytes.subarray(start, start + size);
  }

  load(address, size) {
    const at = this.offset(address, size);
    if (size === 4) return this.view.getUint32(at, true);
    if (size === 1) return this.bytes[at];
    if (size === 8) return this.view.getBigUint64(at, true);
    return this.view.getUint16(at, true);
  }

  store(address, size, value) {
    const at = this.offset(address, size);
    if (size === 4) this.view.setUint32(at, value, true);
    else if (size === 1) this.bytes[at] = value;
    else if (size === 8) this.view.setBigUint64(at, value, true);
    else this.view.setUint16(at, value, true);
  }

  // --- registros. Los valores de 64 bits son BigInt, los demás Number.

  // Sin prefijo REX, los registros de 8 bits 4 a 7 son ah, ch, dh y bh.
  byteIndex(reg) {
    return !this.rex && reg >= 4 ? (reg - 4) * 8 + 1 : reg * 8;
  }

  getReg(reg, size) {
    if (size === 4) return this.r32[reg * 2];
    if (size === 8) return this.r64[reg];
    if (size === 1) return this.r8[this.byteIndex(reg)];
    return this.r16[reg * 4];
  }

  setReg(reg, size, value) {
    if (size === 4) {
      this.r32[reg * 2] = value;
      this.r32[reg * 2 + 1] = 0; // escribir 32 bits limpia la mitad alta
    } else if (size === 8) this.r64[reg] = value;
    else if (size === 1) this.r8[this.byteIndex(reg)] = value;
    else this.r16[reg * 4] = value;
  }

  // --- lectura de la instrucción

  imm8() {
    return this.view.getInt8(this.offset(this.rip++, 1));
  }

  imm32() {
    const value = this.view.getInt32(this.offset(this.rip, 4), true);
    this.rip += 4;
    return value;
  }

  // Inmediato con signo, ajustado al tamaño del operando.
  imm(size) {
    if (size === 1) return this.imm8() & 0xff;
    if (size === 2) {
      const value = this.load(this.rip, 2);
      this.rip += 2;
      return value;
    }
    return this.fit(this.imm32(), size);
  }

  fit(value, size) {
    if (size === 8) return BigInt.asUintN(64, BigInt(value));
    if (size === 4) return value >>> 0;
    return size === 1 ? value & 0xff : value & 0xffff;
  }

  // Deja el operando en this.reg y en this.rm (registro) o this.address (memoria).
  // immSize: bytes de inmediato que siguen, porque rip apunta al final de la instrucción.
  modrm(immSize = 0) {
    const byte = this.imm8() & 0xff;
    const mod = byte >> 6;
    this.reg = ((byte >> 3) & 7) | (this.rex & 4 ? 8 : 0);
    let low = byte & 7;
    if (mod === 3) {
      this.rm = low | (this.rex & 1 ? 8 : 0);
      this.address = -1;
      return;
    }
    let address = 0;
    let hasBase = true;
    const baseHigh = this.rex & 1 ? 8 : 0;
    if (low === 4) {
      const sib = this.imm8() & 0xff;
      const index = ((sib >> 3) & 7) | (this.rex & 2 ? 8 : 0);
      if (index !== 4) address += this.r32[index * 2] * (1 << (sib >> 6));
      low = sib & 7;
      hasBase = !(low === 5 && mod === 0);
      if (!hasBase) address += this.imm32();
    } else if (low === 5 && mod === 0) {
      const disp = this.imm32();
      this.address = this.rip + immSize + disp;
      return;
    }
    if (hasBase) address += this.r32[(low | baseHigh) * 2];
    if (mod === 1) address += this.imm8();
    else if (mod === 2) address += this.imm32();
    // El programa vive entero debajo de los 4 GB, así que alcanza con 32 bits.
    this.address = address >>> 0;
  }

  getRm(size) {
    return this.address < 0 ? this.getReg(this.rm, size) : this.load(this.address, size);
  }

  setRm(size, value) {
    if (this.address < 0) this.setReg(this.rm, size, value);
    else this.store(this.address, size, value);
  }

  // --- aritmética

  setResultFlags(result, size) {
    if (size === 8) {
      this.zf = result === 0n;
      this.sf = (result & SIGN64) !== 0n;
    } else {
      this.zf = result === 0;
      this.sf = result >>> (size * 8 - 1) !== 0;
    }
    let low = Number(size === 8 ? result & 0xffn : result & 0xff);
    low ^= low >> 4;
    low ^= low >> 2;
    low ^= low >> 1;
    this.pf = (low & 1) === 0;
  }

  alu(op, a, b, size) {
    let result;
    if (op === AND || op === OR || op === XOR) {
      result = op === AND ? a & b : op === OR ? a | b : a ^ b;
      if (size === 4) result >>>= 0;
      this.cf = this.of = false;
      this.setResultFlags(result, size);
      return result;
    }
    const subtract = op !== ADD && op !== ADC;
    const carry = (op === ADC || op === SBB) && this.cf ? 1 : 0;
    if (size === 8) {
      const full = subtract ? a - b - BigInt(carry) : a + b + BigInt(carry);
      result = full & MASK64;
      this.cf = full < 0n || full > MASK64;
      this.of = ((a ^ result) & (subtract ? a ^ b : b ^ result) & SIGN64) !== 0n;
    } else {
      const mask = size === 4 ? 0xffffffff : size === 1 ? 0xff : 0xffff;
      const full = subtract ? a - b - carry : a + b + carry;
      result = (full & mask) >>> 0;
      this.cf = full < 0 || full > mask;
      this.of = (((a ^ result) & (subtract ? a ^ b : b ^ result)) >>> (size * 8 - 1)) % 2 !== 0;
    }
    this.setResultFlags(result, size);
    return result;
  }

  shift(op, value, count, size) {
    count &= size === 8 ? 63 : 31;
    if (count === 0) return value;
    const bits = size * 8;
    const wide = BigInt(value);
    let result;
    if (op === 4 || op === 6) {
      this.cf = ((wide >> BigInt(bits - count)) & 1n) !== 0n;
      result = BigInt.asUintN(bits, wide << BigInt(count));
      this.of = result >> BigInt(bits - 1) !== (this.cf ? 1n : 0n);
    } else if (op === 5 || op === 7) {
      const source = op === 7 ? BigInt.asIntN(bits, wide) : wide;
      this.cf = ((source >> BigInt(count - 1)) & 1n) !== 0n;
      result = BigInt.asUintN(bits, source >> BigInt(count));
      this.of = op === 5 && wide >> BigInt(bits - 1) !== 0n;
    } else this.unknown(`rotación /${op}`);
    if (size !== 8) result = Number(result);
    this.setResultFlags(result, size);
    return result;
  }

  imul(a, b, size) {
    const bits = size * 8;
    const full = BigInt.asIntN(bits, BigInt(a)) * BigInt.asIntN(bits, BigInt(b));
    this.cf = this.of = BigInt.asIntN(bits, full) !== full;
    const result = BigInt.asUintN(bits, full);
    return size === 8 ? result : Number(result);
  }

  divide(divisor, size) {
    const bits = BigInt(size * 8);
    const dividend = (BigInt(this.getReg(RDX, size)) << bits) | BigInt(this.getReg(RAX, size));
    const by = BigInt(divisor);
    if (by === 0n || dividend / by >> bits !== 0n) throw new Error('error de división');
    this.setReg(RAX, size, size === 8 ? dividend / by : Number(dividend / by));
    this.setReg(RDX, size, size === 8 ? dividend % by : Number(dividend % by));
  }

  // --- pila

  push(value) {
    this.r64[RSP] -= 8n;
    this.store(this.r32[RSP * 2], 8, value);
  }

  pop() {
    const value = this.load(this.r32[RSP * 2], 8);
    this.r64[RSP] += 8n;
    return value;
  }

  condition(code) {
    let met;
    switch (code >> 1) {
      case 0: met = this.of; break;
      case 1: met = this.cf; break;
      case 2: met = this.zf; break;
      case 3: met = this.cf || this.zf; break;
      case 4: met = this.sf; break;
      case 5: met = this.pf; break;
      case 6: met = this.sf !== this.of; break;
      default: met = this.zf || this.sf !== this.of;
    }
    return code & 1 ? !met : met;
  }

  // movs y stos, con o sin rep. Siempre hacia adelante: el juego no usa std.
  string(copy, size, repeat) {
    const count = repeat ? this.r32[RCX * 2] : 1;
    const length = count * size;
    const to = this.offset(this.r32[RDI * 2], length);
    if (copy) {
      const from = this.offset(this.r32[RSI * 2], length);
      for (let i = 0; i < length; i++) this.bytes[to + i] = this.bytes[from + i];
      this.r64[RSI] += BigInt(length);
    } else {
      for (let i = 0; i < length; i++) this.bytes[to + i] = this.r8[RAX * 8 + (i % size)];
    }
    this.r64[RDI] += BigInt(length);
    if (repeat) this.r64[RCX] = 0n;
  }

  unknown(detail) {
    throw new Error(`instrucción no implementada en 0x${this.start.toString(16)}: ${detail}`);
  }

  // --- ejecución

  // Corre hasta que una syscall pide parar con `stopped`.
  run() {
    this.stopped = false;
    while (!this.stopped) this.step();
  }

  step() {
    this.start = this.rip;
    this.rex = 0;
    let operand16 = false;
    let repeat = false;
    let op = this.imm8() & 0xff;
    for (; op === 0x66 || op === 0xf3; op = this.imm8() & 0xff) {
      if (op === 0x66) operand16 = true;
      else repeat = true;
    }
    if (op >> 4 === 4) {
      this.rex = op;
      op = this.imm8() & 0xff;
    }
    const wide = this.rex & 8 ? 8 : operand16 ? 2 : 4;
    const size = op & 1 ? wide : 1;
    const high = this.rex & 1 ? 8 : 0;

    if (op < 0x40 && (op & 7) < 6) {
      const kind = op >> 3;
      if ((op & 7) >= 4) {
        const result = this.alu(kind, this.getReg(RAX, size), this.imm(size), size);
        if (kind !== CMP) this.setReg(RAX, size, result);
        return;
      }
      this.modrm();
      const toReg = (op & 2) !== 0;
      const reg = this.getReg(this.reg, size);
      const rm = this.getRm(size);
      const result = toReg ? this.alu(kind, reg, rm, size) : this.alu(kind, rm, reg, size);
      if (kind === CMP) return;
      if (toReg) this.setReg(this.reg, size, result);
      else this.setRm(size, result);
      return;
    }
    if (op >> 3 === 0x50 >> 3) return this.push(this.r64[(op & 7) | high]);
    if (op >> 3 === 0x58 >> 3) {
      this.r64[(op & 7) | high] = this.pop();
      return;
    }
    if (op >> 4 === 7) {
      const target = this.imm8();
      if (this.condition(op & 15)) this.rip += target;
      return;
    }
    if (op >> 3 === 0xb0 >> 3) return this.setReg((op & 7) | high, 1, this.imm(1));
    if (op >> 3 === 0xb8 >> 3) {
      if (wide === 8) {
        this.r64[(op & 7) | high] = this.load(this.rip, 8);
        this.rip += 8;
      } else this.setReg((op & 7) | high, wide, this.imm(wide));
      return;
    }

    switch (op) {
      case 0x0f: return this.twoByte(wide);
      case 0x63: // movsxd
        this.modrm();
        return this.setReg(this.reg, wide, this.fit(this.getRm(4) | 0, wide));
      case 0x69:
      case 0x6b: {
        this.modrm(op === 0x69 ? Math.min(wide, 4) : 1);
        const factor = op === 0x69 ? this.imm(wide) : this.fit(this.imm8(), wide);
        return this.setReg(this.reg, wide, this.imul(this.getRm(wide), factor, wide));
      }
      case 0x80:
      case 0x81:
      case 0x83: {
        this.modrm(op === 0x81 ? Math.min(wide, 4) : 1);
        const kind = this.reg & 7;
        const right = op === 0x83 ? this.fit(this.imm8(), size) : this.imm(size);
        const result = this.alu(kind, this.getRm(size), right, size);
        if (kind !== CMP) this.setRm(size, result);
        return;
      }
      case 0x84:
      case 0x85:
        this.modrm();
        this.alu(AND, this.getRm(size), this.getReg(this.reg, size), size);
        return;
      case 0x88:
      case 0x89:
        this.modrm();
        return this.setRm(size, this.getReg(this.reg, size));
      case 0x8a:
      case 0x8b:
        this.modrm();
        return this.setReg(this.reg, size, this.getRm(size));
      case 0x8d:
        this.modrm();
        return this.setReg(this.reg, wide, this.fit(this.address, wide));
      case 0x90: return;
      case 0x99: // cdq / cqo
        if (wide === 8) this.r64[RDX] = this.r64[RAX] & SIGN64 ? MASK64 : 0n;
        else this.setReg(RDX, wide, this.getReg(RAX, wide) >>> (wide * 8 - 1) ? 0xffffffff : 0);
        return;
      case 0xa4:
      case 0xa5: return this.string(true, size, repeat);
      case 0xaa:
      case 0xab: return this.string(false, size, repeat);
      case 0xa8:
      case 0xa9:
        this.alu(AND, this.getReg(RAX, size), this.imm(size), size);
        return;
      case 0xc0:
      case 0xc1: {
        this.modrm(1);
        const count = this.imm8();
        return this.setRm(size, this.shift(this.reg & 7, this.getRm(size), count, size));
      }
      case 0xd0:
      case 0xd1:
        this.modrm();
        return this.setRm(size, this.shift(this.reg & 7, this.getRm(size), 1, size));
      case 0xc3:
        this.rip = Number(this.pop());
        return;
      case 0xc6:
      case 0xc7:
        this.modrm(Math.min(size, 4));
        return this.setRm(size, this.imm(size));
      case 0xe8: {
        const target = this.imm32();
        this.push(BigInt(this.rip));
        this.rip += target;
        return;
      }
      case 0xe9: {
        const target = this.imm32();
        this.rip += target;
        return;
      }
      case 0xeb: {
        const target = this.imm8();
        this.rip += target;
        return;
      }
      case 0xf6:
      case 0xf7: return this.group3(size);
      case 0xfe:
      case 0xff: {
        this.modrm();
        const kind = this.reg & 7;
        if (kind > 1) this.unknown(`${op.toString(16)} /${kind}`);
        const carry = this.cf; // inc y dec no tocan el acarreo
        this.setRm(size, this.alu(kind === 0 ? ADD : SUB, this.getRm(size), size === 8 ? 1n : 1, size));
        this.cf = carry;
        return;
      }
      default: this.unknown(op.toString(16));
    }
  }

  group3(size) {
    const modrm = this.load(this.rip, 1);
    const kind = (modrm >> 3) & 7;
    this.modrm(kind < 2 ? Math.min(size, 4) : 0);
    const value = this.getRm(size);
    const zero = size === 8 ? 0n : 0;
    if (kind < 2) this.alu(AND, value, this.imm(size), size);
    else if (kind === 2) this.setRm(size, this.fit(~value, size));
    else if (kind === 3) this.setRm(size, this.alu(SUB, zero, value, size));
    else if (kind === 6 && size > 1) this.divide(value, size);
    else this.unknown(`f6/f7 /${kind}`);
  }

  twoByte(wide) {
    const op = this.imm8() & 0xff;
    if (op === 0x05) {
      this.r64[RCX] = BigInt(this.rip); // la syscall pisa rcx y r11
      this.r64[11] = 0x202n;
      return this.onSyscall(this);
    }
    if (op >> 4 === 8) {
      const target = this.imm32();
      if (this.condition(op & 15)) this.rip += target;
      return;
    }
    this.modrm();
    if (op >> 4 === 4) {
      // Con la condición en falso igual se limpia la mitad alta del destino.
      const value = this.condition(op & 15) ? this.getRm(wide) : this.getReg(this.reg, wide);
      return this.setReg(this.reg, wide, value);
    }
    if (op >> 4 === 9) return this.setRm(1, this.condition(op & 15) ? 1 : 0);
    switch (op) {
      case 0x1f: return; // nop largo
      case 0xaf:
        return this.setReg(this.reg, wide, this.imul(this.getReg(this.reg, wide), this.getRm(wide), wide));
      case 0xb6:
      case 0xb7: return this.setReg(this.reg, wide, this.fit(this.getRm(op & 1 ? 2 : 1), wide));
      case 0xbe: return this.setReg(this.reg, wide, this.fit((this.getRm(1) << 24) >> 24, wide));
      case 0xbf: return this.setReg(this.reg, wide, this.fit((this.getRm(2) << 16) >> 16, wide));
      default: this.unknown(`0f ${op.toString(16)}`);
    }
  }
}
