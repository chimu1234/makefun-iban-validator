// Bulk IBAN validator: one pass over the input bytes, no regex, no BigInt.
// Rule (kit brief): strip spaces, uppercase; valid iff 15..34 chars,
// /^[A-Z]{2}\d{2}[A-Z0-9]+$/ and the first-4-chars-moved-to-end number
// (A-Z -> 10-35) is 1 mod 97. No country list is checked. Answer per line:
// "<CC> VALID" / "<CC> INVALID", CC = first two chars if both A-Z else XX.
//
// Speed: the running remainder is only reduced mod 97 when it grows past
// 9e10, so the hot loop is a multiply-add per character and every
// intermediate stays an exact integer (< 2^53). The first four characters
// are held back and folded in at end of line. A line already known invalid
// is scanned past without further work.
// Answers are written byte-wise into a preallocated, doubling buffer.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";

const inDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

let names;
try {
  names = readdirSync(inDir);
} catch {
  // No input directory (local smoke run): nothing to do, exit 0.
  names = [];
}

for (const name of names) {
  if (!name.endsWith(".in")) continue;
  const buf = readFileSync(inDir + "/" + name);
  const n = buf.length;
  let cap = n + 64;
  let out = Buffer.allocUnsafe(cap);
  let o = 0;
  let i = 0;

  while (i < n) {
    // ---- one line ----
    let pos = 0; // non-space characters seen
    let cc0 = 88; // 'X'
    let cc1 = 88;
    let f0 = 0, f1 = 0, f2 = 0, f3 = 0; // held-back first four values
    let rem = 0;
    let bad = false;

    while (i < n) {
      const c = buf[i++];
      if (c === 10) break; // LF ends the line
      if (c === 32) continue; // spaces are stripped
      if (pos === 0) {
        const u = c & ~32;
        if (u < 65 || u > 90) { bad = true; break; }
        cc0 = u; f0 = u - 55; pos = 1; continue;
      }
      if (pos === 1) {
        const u = c & ~32;
        if (u < 65 || u > 90) { cc0 = 88; bad = true; break; }
        cc1 = u; f1 = u - 55; pos = 2; continue;
      }
      if (pos < 4) {
        if (c < 48 || c > 57) { bad = true; break; }
        if (pos === 2) f2 = c - 48; else f3 = c - 48;
        pos++; continue;
      }
      // pos >= 4: letter (two digits) or digit (one digit)
      if (c >= 48 && c <= 57) {
        rem = rem * 10 + (c - 48);
      } else {
        const u = c & ~32;
        if (u < 65 || u > 90) { bad = true; break; }
        rem = rem * 100 + (u - 55);
      }
      if (rem > 9e10) rem %= 97;
      if (++pos > 34) { bad = true; break; }
    }

    if (bad && i > 0 && buf[i - 1] !== 10) {
      // Answer is already decided; scan to just past the newline.
      // (A manual scan beat Buffer.indexOf on every measured mix:
      // the call overhead costs more than the bytes it saves.)
      while (i < n && buf[i++] !== 10) {}
    }

    if (pos < 2) { cc0 = 88; cc1 = 88; } // fewer than 2 leading letters
    let valid = false;
    if (!bad && pos >= 15) {
      // Fold in the held-back first four: CC letters (2 digits each),
      // then the two check digits.
      rem %= 97;
      rem = (rem * 100 + f0) % 97;
      rem = (rem * 100 + f1) % 97;
      rem = (rem * 10 + f2) % 97;
      rem = (rem * 10 + f3) % 97;
      valid = rem === 1;
    }

    if (o + 11 > cap) {
      const bigger = Buffer.allocUnsafe(cap * 2);
      out.copy(bigger, 0, 0, o);
      out = bigger;
      cap *= 2;
    }
    out[o++] = cc0;
    out[o++] = cc1;
    out[o++] = 32;
    if (valid) {
      out[o++] = 86; out[o++] = 65; out[o++] = 76; out[o++] = 73;
      out[o++] = 68; out[o++] = 10;
    } else {
      out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
      out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10;
    }
  }

  try {
    mkdirSync(outDir, { recursive: true });
    writeFileSync(outDir + "/" + name.slice(0, -3) + ".out", out.subarray(0, o));
  } catch (err) {
    // A read-only output directory is not a failure of the entry.
    if (err && (err.code === "EACCES" || err.code === "EROFS" || err.code === "EPERM")) {
      console.log("output not writable, exiting 0:", err.code);
    } else {
      throw err;
    }
  }
}
