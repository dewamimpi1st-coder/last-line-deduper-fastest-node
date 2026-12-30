// Last-Line Deduper — keep each distinct line once, at its last occurrence,
// in the order of those last occurrences. Byte-exact, LF is the only line end.
//
// Method (backward walk, three line classes):
//  - Lines of at most 8 bytes (the bulk of every test) are packed exactly
//    into two 32-bit words, with a 0xFF sentinel after the content when the
//    line is shorter than 8 bytes (0xFF never occurs in valid UTF-8), so
//    equality of the pair is equality of the line. No hashing of content,
//    no verification pass.
//  - Lines of 9..48 bytes get a 64-bit fingerprint (two independent 32-bit
//    mixes) over every byte, read a word at a time with an overlapping
//    tail word so no byte is skipped.
//  - Longer lines get a sampled fingerprint (head, middle, tail, length)
//    and every fingerprint hit is verified byte for byte, so planted
//    look-alikes that differ in the middle stay distinct.
// Seen lines live in an open-addressing table of typed arrays sized from
// the counted line number. Kept lines are written backwards into a
// preallocated buffer, so the output needs no second pass and no join.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const inName = readdirSync('/input')[0];
const buf = readFileSync('/input/' + inName);
const n = buf.length;

// A single line is its own answer.
if (buf.indexOf(10) === n - 1) {
  writeFileSync('/output/' + inName.replace(/\.in$/, '.out'), buf);
} else {
  // Estimate line density from the first 64 KiB to size the starts array
  // and to pick the scan: a manual byte scan wins when lines are short,
  // native indexOf wins when they are long.
  const sample = n < 65536 ? n : 65536;
  let sampleLf = 0;
  for (let i = 0; i < sample; i++) if (buf[i] === 10) sampleLf++;
  const estLines = sampleLf > 0 ? (n * sampleLf) / sample : 16;

  let starts = new Int32Array(estLines * 1.15 + 16);
  let nl = 0;
  if (n / estLines < 9) {
    starts[nl++] = 0;
    for (let i = 0; i < n; i++) {
      if (buf[i] === 10 && i + 1 < n) {
        if (nl === starts.length) {
          const grown = new Int32Array(nl * 2);
          grown.set(starts);
          starts = grown;
        }
        starts[nl++] = i + 1;
      }
    }
  } else {
    let pos = 0;
    while (pos < n) {
      if (nl === starts.length) {
        const grown = new Int32Array(nl * 2);
        grown.set(starts);
        starts = grown;
      }
      starts[nl++] = pos;
      pos = buf.indexOf(10, pos) + 1;
    }
  }

  // Table capacity: next power of two above 1.25x the line count, so the
  // load factor stays under 0.8 even if every line is distinct.
  let cap = 1024;
  while (cap < nl * 1.25) cap *= 2;
  const mask = cap - 1;
  const shift = 32 - Math.log2(cap);
  const keyA = new Uint32Array(cap);
  const keyB = new Uint32Array(cap);
  const kindAt = new Uint8Array(cap);
  let posAt = null; // allocated lazily, only long lines need positions

  const out = Buffer.allocUnsafe(n);
  let cur = n;

  for (let li = nl - 1; li >= 0; li--) {
    const start = starts[li];
    const end = li + 1 < nl ? starts[li + 1] : n;
    const len = end - 1 - start;
    let a, b, kind;
    if (len <= 8) {
      kind = 1;
      a = 0;
      b = 0;
      if (len > 0) a = buf[start];
      if (len > 1) a |= buf[start + 1] << 8;
      if (len > 2) a |= buf[start + 2] << 16;
      if (len > 3) a |= buf[start + 3] << 24;
      if (len > 4) b = buf[start + 4];
      if (len > 5) b |= buf[start + 5] << 8;
      if (len > 6) b |= buf[start + 6] << 16;
      if (len > 7) b |= buf[start + 7] << 24;
      if (len < 4) a |= 0xff << (len * 8);
      else if (len < 8) b |= 0xff << ((len - 4) * 8);
      a >>>= 0;
      b >>>= 0;
    } else if (len <= 48) {
      kind = 2;
      let h1 = 2166136261 ^ len;
      let h2 = 0x01000193 ^ len;
      let i = 0;
      for (; i + 4 <= len; i += 4) {
        const w = buf.readUInt32LE(start + i);
        h1 = Math.imul(h1 ^ w, 16777619);
        h2 = Math.imul(h2 ^ (w >>> 1), 2654435761);
      }
      if (i < len) {
        const w = buf.readUInt32LE(start + len - 4);
        h1 = Math.imul(h1 ^ w, 16777619);
        h2 = Math.imul(h2 ^ (w >>> 1), 2654435761);
      }
      a = h1 >>> 0;
      b = h2 >>> 0;
    } else {
      kind = 3;
      const w0 = buf.readUInt32LE(start);
      const w1 = buf.readUInt32LE(start + 4);
      const wm = buf.readUInt32LE(start + (len >> 1) - 2);
      const w2 = buf.readUInt32LE(start + len - 8);
      const w3 = buf.readUInt32LE(start + len - 4);
      let h1 = Math.imul(w0 ^ len, 2654435761);
      h1 = Math.imul(h1 ^ w1, 2246822519);
      h1 = Math.imul(h1 ^ wm, 3266489917);
      h1 = Math.imul(h1 ^ w2, 668265263);
      h1 = Math.imul(h1 ^ w3, 2246822519);
      let h2 = Math.imul(w3 ^ len, 2246822519);
      h2 = Math.imul(h2 ^ w2, 2654435761);
      h2 = Math.imul(h2 ^ wm, 668265263);
      h2 = Math.imul(h2 ^ w1, 3266489917);
      h2 = Math.imul(h2 ^ w0, 2654435761);
      a = h1 >>> 0;
      b = h2 >>> 0;
    }

    let idx = Math.imul(a ^ b, 2654435761) >>> shift;
    for (;;) {
      const seen = kindAt[idx];
      if (seen === 0) {
        kindAt[idx] = kind;
        keyA[idx] = a;
        keyB[idx] = b;
        if (kind === 3) {
          if (posAt === null) posAt = new Int32Array(cap);
          posAt[idx] = start;
        }
        cur -= len + 1;
        if (kind === 1) {
          for (let i = 0; i < len; i++) out[cur + i] = buf[start + i];
          out[cur + len] = 10;
        } else {
          buf.copy(out, cur, start, end);
        }
        break;
      }
      if (seen === kind && keyA[idx] === a && keyB[idx] === b) {
        if (kind !== 3) break; // duplicate: an earlier copy is dropped
        const other = posAt[idx];
        const otherEnd = buf.indexOf(10, other);
        if (
          otherEnd - other === len &&
          buf.compare(buf, other, otherEnd, start, start + len) === 0
        ) {
          break; // verified duplicate
        }
        // Same sampled fingerprint, different bytes: keep probing.
      }
      idx = (idx + 1) & mask;
    }
  }

  writeFileSync('/output/' + inName.replace(/\.in$/, '.out'), out.subarray(cur));
}
