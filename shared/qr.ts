// A QR code encoder, written for LOVELIT so share links can be turned into codes without a library.
// It encodes text as bytes (UTF-8) at error-correction level M, in versions 1 to 14 (up to 213 bytes at
// version 10, 331 at version 14), which is far more than a share link needs. The tests decode the
// output with an independent decoder (OpenCV) to prove it is a real, scannable code.
//
// Based on the structure of ISO/IEC 18004: data bits, Reed-Solomon error correction over GF(256),
// block interleaving, function patterns, zig-zag placement, eight masks scored by the standard's
// penalty rules, and the BCH-protected format and version fields.

export interface QrCode {
  version: number;
  size: number;
  mask: number;
  /** modules[y][x] is true for a dark module */
  modules: boolean[][];
}

const MAX_VERSION = 14;
// index = version. Level M: error-correction codewords per block, and number of blocks.
const ECC_PER_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24];
const NUM_BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9];
const FORMAT_BITS_M = 0;

const bit = (v: number, i: number) => ((v >>> i) & 1) !== 0;

function rawModules(ver: number): number {
  let r = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const n = Math.floor(ver / 7) + 2;
    r -= (25 * n - 10) * n - 55;
    if (ver >= 7) r -= 36;
  }
  return r;
}

const dataCodewords = (ver: number) => Math.floor(rawModules(ver) / 8) - (ECC_PER_BLOCK[ver] as number) * (NUM_BLOCKS[ver] as number);

function gfMul(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xff;
}

function rsDivisor(degree: number): number[] {
  const result = new Array<number>(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMul(result[j] as number, root);
      if (j + 1 < degree) result[j] = (result[j] as number) ^ (result[j + 1] as number);
    }
    root = gfMul(root, 0x02);
  }
  return result;
}

function rsRemainder(data: number[], divisor: number[]): number[] {
  const result = new Array<number>(divisor.length).fill(0);
  for (const b of data) {
    const factor = b ^ (result.shift() as number);
    result.push(0);
    divisor.forEach((coef, i) => {
      result[i] = (result[i] as number) ^ gfMul(coef, factor);
    });
  }
  return result;
}

function interleave(data: number[], ver: number): number[] {
  const numBlocks = NUM_BLOCKS[ver] as number;
  const eccLen = ECC_PER_BLOCK[ver] as number;
  const raw = Math.floor(rawModules(ver) / 8);
  const numShort = numBlocks - (raw % numBlocks);
  const shortLen = Math.floor(raw / numBlocks);
  const blocks: number[][] = [];
  const div = rsDivisor(eccLen);
  for (let i = 0, k = 0; i < numBlocks; i++) {
    const len = shortLen - eccLen + (i < numShort ? 0 : 1);
    const dat = data.slice(k, k + len);
    k += len;
    const ecc = rsRemainder(dat, div);
    if (i < numShort) dat.push(0);
    blocks.push(dat.concat(ecc));
  }
  const out: number[] = [];
  for (let i = 0; i < (blocks[0] as number[]).length; i++) {
    blocks.forEach((block, j) => {
      if (i !== shortLen - eccLen || j >= numShort) out.push(block[i] as number);
    });
  }
  return out;
}

function alignmentPositions(ver: number, size: number): number[] {
  if (ver === 1) return [];
  const n = Math.floor(ver / 7) + 2;
  const step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
  const result = [6];
  for (let pos = size - 7; result.length < n; pos -= step) result.splice(1, 0, pos);
  return result;
}

class Builder {
  version: number;
  size: number;
  modules: boolean[][];
  fn: boolean[][];
  constructor(version: number) {
    this.version = version;
    this.size = version * 4 + 17;
    this.modules = Array.from({ length: this.size }, () => new Array<boolean>(this.size).fill(false));
    this.fn = Array.from({ length: this.size }, () => new Array<boolean>(this.size).fill(false));
  }
  setFn(x: number, y: number, dark: boolean) {
    (this.modules[y] as boolean[])[x] = dark;
    (this.fn[y] as boolean[])[x] = true;
  }
  drawFunctionPatterns() {
    const s = this.size;
    for (let i = 0; i < s; i++) {
      this.setFn(6, i, i % 2 === 0);
      this.setFn(i, 6, i % 2 === 0);
    }
    this.finder(3, 3);
    this.finder(s - 4, 3);
    this.finder(3, s - 4);
    const pos = alignmentPositions(this.version, s);
    const n = pos.length;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
        this.alignment(pos[i] as number, pos[j] as number);
      }
    }
    this.formatBits(0);
    this.versionBits();
  }
  finder(cx: number, cy: number) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx;
        const y = cy + dy;
        if (x >= 0 && x < this.size && y >= 0 && y < this.size) this.setFn(x, y, d !== 2 && d !== 4);
      }
    }
  }
  alignment(cx: number, cy: number) {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) this.setFn(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  formatBits(mask: number) {
    const data = (FORMAT_BITS_M << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    const s = this.size;
    for (let i = 0; i <= 5; i++) this.setFn(8, i, bit(bits, i));
    this.setFn(8, 7, bit(bits, 6));
    this.setFn(8, 8, bit(bits, 7));
    this.setFn(7, 8, bit(bits, 8));
    for (let i = 9; i < 15; i++) this.setFn(14 - i, 8, bit(bits, i));
    for (let i = 0; i < 8; i++) this.setFn(s - 1 - i, 8, bit(bits, i));
    for (let i = 8; i < 15; i++) this.setFn(8, s - 15 + i, bit(bits, i));
    this.setFn(8, s - 8, true);
  }
  versionBits() {
    if (this.version < 7) return;
    let rem = this.version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (this.version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const b = bit(bits, i);
      const a = this.size - 11 + (i % 3);
      const c = Math.floor(i / 3);
      this.setFn(a, c, b);
      this.setFn(c, a, b);
    }
  }
  drawCodewords(data: number[]) {
    const s = this.size;
    let i = 0;
    for (let right = s - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < s; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? s - 1 - vert : vert;
          if (!(this.fn[y] as boolean[])[x] && i < data.length * 8) {
            (this.modules[y] as boolean[])[x] = bit(data[i >>> 3] as number, 7 - (i & 7));
            i++;
          }
        }
      }
    }
  }
  applyMask(mask: number) {
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        let invert: boolean;
        switch (mask) {
          case 0: invert = (x + y) % 2 === 0; break;
          case 1: invert = y % 2 === 0; break;
          case 2: invert = x % 3 === 0; break;
          case 3: invert = (x + y) % 3 === 0; break;
          case 4: invert = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
          case 5: invert = ((x * y) % 2) + ((x * y) % 3) === 0; break;
          case 6: invert = (((x * y) % 2) + ((x * y) % 3)) % 2 === 0; break;
          default: invert = (((x + y) % 2) + ((x * y) % 3)) % 2 === 0; break;
        }
        if (!(this.fn[y] as boolean[])[x] && invert) (this.modules[y] as boolean[])[x] = !(this.modules[y] as boolean[])[x];
      }
    }
  }
  penalty(): number {
    const s = this.size;
    const m = this.modules;
    let score = 0;
    const lineScore = (get: (i: number) => boolean) => {
      let run = 1;
      let total = 0;
      for (let i = 1; i < s; i++) {
        if (get(i) === get(i - 1)) {
          run++;
          if (run === 5) total += 3;
          else if (run > 5) total += 1;
        } else run = 1;
      }
      return total;
    };
    const finderLike = (get: (i: number) => boolean) => {
      let total = 0;
      const a = [true, false, true, true, true, false, true, false, false, false, false];
      const b = [false, false, false, false, true, false, true, true, true, false, true];
      for (let i = 0; i + 11 <= s; i++) {
        let ma = true;
        let mb = true;
        for (let k = 0; k < 11; k++) {
          const v = get(i + k);
          if (v !== a[k]) ma = false;
          if (v !== b[k]) mb = false;
        }
        if (ma) total += 40;
        if (mb) total += 40;
      }
      return total;
    };
    for (let y = 0; y < s; y++) {
      score += lineScore((i) => (m[y] as boolean[])[i] as boolean);
      score += finderLike((i) => (m[y] as boolean[])[i] as boolean);
    }
    for (let x = 0; x < s; x++) {
      score += lineScore((i) => (m[i] as boolean[])[x] as boolean);
      score += finderLike((i) => (m[i] as boolean[])[x] as boolean);
    }
    let dark = 0;
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const v = (m[y] as boolean[])[x] as boolean;
        if (v) dark++;
        if (x + 1 < s && y + 1 < s) {
          const r1 = m[y + 1] as boolean[];
          if (v === (m[y] as boolean[])[x + 1] && v === r1[x] && v === r1[x + 1]) score += 3;
        }
      }
    }
    const k = Math.ceil(Math.abs(dark * 20 - s * s * 10) / (s * s)) - 1;
    return score + Math.max(0, k) * 10;
  }
}

/** Encodes text as a QR code. Throws if the text is too long for version 14 at level M. */
export function encodeQr(text: string): QrCode {
  const bytes = Array.from(new TextEncoder().encode(text));
  for (let ver = 1; ver <= MAX_VERSION; ver++) {
    const capBits = dataCodewords(ver) * 8;
    const countBits = ver < 10 ? 8 : 16;
    if (4 + countBits + bytes.length * 8 > capBits) continue;

    const bits: number[] = [];
    const push = (v: number, len: number) => {
      for (let i = len - 1; i >= 0; i--) bits.push((v >>> i) & 1);
    };
    push(0b0100, 4);
    push(bytes.length, countBits);
    for (const b of bytes) push(b, 8);
    push(0, Math.min(4, capBits - bits.length));
    push(0, (8 - (bits.length % 8)) % 8);
    for (let pad = 0xec; bits.length < capBits; pad ^= 0xec ^ 0x11) push(pad, 8);
    const data: number[] = [];
    for (let i = 0; i < bits.length; i += 8) {
      let v = 0;
      for (let k = 0; k < 8; k++) v = (v << 1) | (bits[i + k] as number);
      data.push(v);
    }

    const b = new Builder(ver);
    b.drawFunctionPatterns();
    b.drawCodewords(interleave(data, ver));
    let best = 0;
    let bestScore = Infinity;
    for (let mask = 0; mask < 8; mask++) {
      b.applyMask(mask);
      b.formatBits(mask);
      const p = b.penalty();
      if (p < bestScore) {
        bestScore = p;
        best = mask;
      }
      b.applyMask(mask);
    }
    b.applyMask(best);
    b.formatBits(best);
    return { version: ver, size: b.size, mask: best, modules: b.modules };
  }
  throw new Error('That link is too long to fit in a QR code.');
}

export interface QrSvgOptions {
  /** quiet zone in modules; the standard asks for 4 */
  margin?: number;
  dark?: string;
  light?: string;
  title?: string;
}

/** The code as a standalone SVG string (dark modules merged into one path). */
export function qrSvg(qr: QrCode, opts: QrSvgOptions = {}): string {
  const margin = opts.margin ?? 4;
  const dark = opts.dark ?? '#30262C';
  const light = opts.light ?? '#FFFFFF';
  const total = qr.size + margin * 2;
  let d = '';
  for (let y = 0; y < qr.size; y++) {
    const row = qr.modules[y] as boolean[];
    let x = 0;
    while (x < qr.size) {
      if (!row[x]) {
        x++;
        continue;
      }
      let end = x;
      while (end < qr.size && row[end]) end++;
      d += `M${x + margin} ${y + margin}h${end - x}v1h-${end - x}z`;
      x = end;
    }
  }
  const title = opts.title ? `<title>${opts.title.replace(/[<>&"]/g, '')}</title>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${total * 8}" height="${total * 8}" shape-rendering="crispEdges" role="img">${title}<rect width="${total}" height="${total}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
}
