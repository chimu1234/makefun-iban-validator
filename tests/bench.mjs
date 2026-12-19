// Benchmark of the three candidate approaches on a generated bulk set
// (120,000 lines: valid IBANs with spaces/lowercase variants, one-error
// corruptions, junk, empty lines, over-long lines, punctuation, non-ASCII).
// Every approach must reproduce the BigInt oracle's answers exactly.
// Run: node tests/bench.mjs
import { performance } from "node:perf_hooks";

// ---------- seeded generator ----------
let seed = 20261219;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const pick = (s) => s[Math.floor(rnd() * s.length)];
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const ALNUM = LETTERS + "0123456789";

function checkDigits(cc, body) {
  // digits of body+cc+"00", check = 98 - (n mod 97)
  let digits = "";
  for (const ch of body + cc + "00")
    digits += ch >= "A" ? String(ch.charCodeAt(0) - 55) : ch;
  return String(98 - Number(BigInt(digits) % 97n)).padStart(2, "0");
}
function validIban() {
  const cc = pick(LETTERS) + pick(LETTERS);
  const len = 15 + Math.floor(rnd() * 20); // 15..34
  let body = "";
  for (let i = 0; i < len - 4; i++) body += pick(ALNUM);
  return cc + checkDigits(cc, body) + body;
}
function decorate(s) {
  const r = rnd();
  if (r < 0.35) return s.replace(/(.{4})/g, "$1 ").trim();
  if (r < 0.55) return s.toLowerCase();
  if (r < 0.65) return " " + s.split("").join(rnd() < 0.5 ? " " : "") + " ";
  return s;
}
const lines = [];
for (let i = 0; i < 120000; i++) {
  const r = rnd();
  if (r < 0.5) lines.push(decorate(validIban()));
  else if (r < 0.7) {
    const s = validIban().split("");
    s[Math.floor(rnd() * s.length)] = pick(ALNUM);
    lines.push(decorate(s.join("")));
  } else if (r < 0.78) lines.push(validIban() + pick(ALNUM) + pick(ALNUM)); // maybe too long
  else if (r < 0.84) lines.push("");
  else if (r < 0.88) lines.push("   ");
  else if (r < 0.93) lines.push(pick("0123456789-@#[`") + validIban().slice(1));
  else if (r < 0.97) lines.push(validIban().slice(0, 8) + pick("ÉüΩ-@") + validIban().slice(9));
  else lines.push(pick(LETTERS) + pick("0123456789") + validIban().slice(2));
}
const input = Buffer.from(lines.join("\n") + "\n", "utf8");

// ---------- oracle + candidate A: BigInt per line (string steps) ----------
function solveBigInt(text) {
  const out = [];
  for (const raw of text.split("\n").slice(0, -1)) {
    const s = raw.replaceAll(" ", "").toUpperCase();
    const cc = /^[A-Z]{2}/.test(s) ? s.slice(0, 2) : "XX";
    let valid = false;
    if (/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(s) && s.length >= 15 && s.length <= 34) {
      let digits = "";
      for (const ch of s.slice(4) + s.slice(0, 4))
        digits += ch >= "A" ? String(ch.charCodeAt(0) - 55) : ch;
      valid = BigInt(digits) % 97n === 1n;
    }
    out.push(cc + (valid ? " VALID" : " INVALID"));
  }
  return out.join("\n") + "\n";
}

// ---------- candidate B: textbook 9-digit pieces (string steps) ----------
function solveChunked(text) {
  const out = [];
  for (const raw of text.split("\n").slice(0, -1)) {
    const s = raw.replaceAll(" ", "").toUpperCase();
    const cc = /^[A-Z]{2}/.test(s) ? s.slice(0, 2) : "XX";
    let valid = false;
    if (/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(s) && s.length >= 15 && s.length <= 34) {
      let digits = "";
      for (const ch of s.slice(4) + s.slice(0, 4))
        digits += ch >= "A" ? String(ch.charCodeAt(0) - 55) : ch;
      let rem = 0;
      for (let i = 0; i < digits.length; i += 7)
        rem = Number(String(rem) + digits.slice(i, i + 7)) % 97;
      valid = rem === 1;
    }
    out.push(cc + (valid ? " VALID" : " INVALID"));
  }
  return out.join("\n") + "\n";
}

// ---------- candidate C: byte loop, deferred reduction (the entry) ----------
function solveByteLoop(buf) {
  const n = buf.length;
  let cap = n + 64;
  let out = Buffer.allocUnsafe(cap);
  let o = 0, i = 0;
  while (i < n) {
    let pos = 0, cc0 = 88, cc1 = 88;
    let f0 = 0, f1 = 0, f2 = 0, f3 = 0, rem = 0, bad = false;
    while (i < n) {
      const c = buf[i++];
      if (c === 10) break;
      if (c === 32) continue;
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
      if (c >= 48 && c <= 57) rem = rem * 10 + (c - 48);
      else {
        const u = c & ~32;
        if (u < 65 || u > 90) { bad = true; break; }
        rem = rem * 100 + (u - 55);
      }
      if (rem > 9e10) rem %= 97;
      if (++pos > 34) { bad = true; break; }
    }
    if (bad && i > 0 && buf[i - 1] !== 10) {
      while (i < n && buf[i++] !== 10) {}
    }
    if (pos < 2) { cc0 = 88; cc1 = 88; }
    let valid = false;
    if (!bad && pos >= 15) {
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
      out = bigger; cap *= 2;
    }
    out[o++] = cc0; out[o++] = cc1; out[o++] = 32;
    if (valid) {
      out[o++] = 86; out[o++] = 65; out[o++] = 76; out[o++] = 73;
      out[o++] = 68; out[o++] = 10;
    } else {
      out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
      out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10;
    }
  }
  return out.subarray(0, o).toString("utf8");
}

const text = input.toString("utf8");
const oracle = solveBigInt(text);
const candidates = [
  ["A BigInt per line", () => solveBigInt(text)],
  ["B chunked 9-digit pieces", () => solveChunked(text)],
  ["C byte loop, deferred mod", () => solveByteLoop(input)],
];
console.log(`bulk set: ${lines.length} lines, ${input.length} bytes`);
for (const [name, fn] of candidates) {
  const got = fn();
  if (got !== oracle) throw new Error(name + " disagrees with oracle");
  let best = Infinity;
  for (let r = 0; r < 7; r++) {
    const t0 = performance.now();
    fn();
    best = Math.min(best, performance.now() - t0);
  }
  console.log(
    `${name}: correct, best ${best.toFixed(1)} ms, ` +
    `${Math.round(lines.length / (best / 1000)).toLocaleString("en-US")} lines/s`
  );
}
