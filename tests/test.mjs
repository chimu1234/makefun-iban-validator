// End-to-end tests for main.ts: known IBANs, corruptions, edge lines,
// double-run byte identity, read-only output. Run: node tests/test.mjs
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function run(lines, outDirOverride) {
  const base = mkdtempSync(join(tmpdir(), "iban-test-"));
  const inDir = join(base, "in");
  const outDir = outDirOverride || join(base, "out");
  mkdirSync(inDir, { recursive: true });
  if (!outDirOverride) mkdirSync(outDir, { recursive: true });
  writeFileSync(join(inDir, "case.in"), lines.join("\n") + "\n");
  const res = spawnSync(process.execPath, [join(root, "main.ts")], {
    env: { ...process.env, MAKEFUN_INPUT_DIR: inDir, MAKEFUN_OUTPUT_DIR: outDir },
    encoding: "utf8",
  });
  return { res, outDir };
}

const cases = [
  // Known valid IBANs from many countries (compact and spaced/lowercase).
  ["GB82WEST12345698765432", "GB VALID"],
  ["GB82 WEST 1234 5698 7654 32", "GB VALID"],
  ["de89 3704 0044 0532 0130 00", "DE VALID"],
  ["FR1420041010050500013M02606", "FR VALID"],
  ["CH9300762011623852957", "CH VALID"],
  ["NO9386011117947", "NO VALID"], // 15 chars, the minimum
  ["ES9121000418450200051332", "ES VALID"],
  ["IT60X0542811101000000123456", "IT VALID"],
  ["NL91ABNA0417164300", "NL VALID"],
  ["BE68539007547034", "BE VALID"],
  ["PL61109010140000071219812874", "PL VALID"],
  ["AT611904300234573201", "AT VALID"],
  ["DK5000400440116243", "DK VALID"],
  ["SE4550000000058398257466", "SE VALID"],
  ["FI2112345600000785", "FI VALID"],
  ["IE29AIBK93115212345678", "IE VALID"],
  ["PT50000201231234567890154", "PT VALID"],
  ["GR1601101250000000012300695", "GR VALID"],
  ["CZ6508000000192000145399", "CZ VALID"],
  ["HU42117730161111101800000000", "HU VALID"],
  ["MT84MALT011000012345MTLCAST001S", "MT VALID"],
  // Kit rule: no country list; XX and check digits 00/01/99 can pass.
  ["XX831234567890123456", "XX VALID"],
  ["VA005729125735O2340", "VA VALID"],
  ["RS01W904999B58R535IJ490L756", "RS VALID"],
  ["IL9997128536H0L0OD3097218XA133605", "IL VALID"],
  // Corrupted check digits / body.
  ["GB82WEST12345698765433", "GB INVALID"],
  ["DE89 3704 0044 0532 0130 01", "DE INVALID"],
  ["FR1420041010050500013M02607", "FR INVALID"],
  // Wrong length (14 and 35 chars that pass the checksum, from kit edges).
  ["AZ17206969X829", "AZ INVALID"],
  ["AL273010411261D26162815820287B11031", "AL INVALID"],
  // Structure breaks.
  ["GB8AWEST12345698765432", "GB INVALID"], // letter in check digits
  ["GB82-WEST-1234-5698-7654-32", "XX INVALID"], // dash: 3rd char not digit... CC kept below
  ["12345", "XX INVALID"],
  ["", "XX INVALID"],
  ["   ", "XX INVALID"],
  ["A", "XX INVALID"],
  ["AB", "AB INVALID"],
  ["G1", "XX INVALID"],
  ["ÉB363604407884533003", "XX INVALID"],
  ["GÉ82540050944221304033634906526", "XX INVALID"],
  ["GI811427ü393U9019L7W", "GI INVALID"],
  ["g{b82west12345698765432", "XX INVALID"],
];
// The dashed line: first two chars GB are letters, so CC is GB.
cases[31][1] = "GB INVALID";

const { res, outDir } = run(cases.map((c) => c[0]));
if (res.status !== 0) throw new Error("main.ts exited " + res.status + ": " + res.stderr);
const got = readFileSync(join(outDir, "case.out"), "utf8").trimEnd().split("\n");
let failures = 0;
cases.forEach(([input, expected], i) => {
  if (got[i] !== expected) {
    console.log(`FAIL ${JSON.stringify(input)}: got ${got[i]}, want ${expected}`);
    failures++;
  }
});
if (got.length !== cases.length) {
  console.log(`FAIL line count: got ${got.length}, want ${cases.length}`);
  failures++;
}

// Double run must be byte-identical.
const again = run(cases.map((c) => c[0]));
const bytes1 = readFileSync(join(outDir, "case.out"));
const bytes2 = readFileSync(join(again.outDir, "case.out"));
if (!bytes1.equals(bytes2)) { console.log("FAIL double-run bytes differ"); failures++; }

// Read-only output directory must exit 0 (skipped as root, where mode bits
// do not block writes).
if (process.getuid && process.getuid() !== 0) {
  const ro = mkdtempSync(join(tmpdir(), "iban-ro-"));
  chmodSync(ro, 0o500);
  const r = run(["GB82WEST12345698765432"], ro);
  chmodSync(ro, 0o700);
  if (r.res.status !== 0) { console.log("FAIL read-only output exit " + r.res.status); failures++; }
} else {
  console.log("note: read-only-output check skipped (running as root)");
}

if (failures) { console.log(failures + " failure(s)"); process.exit(1); }
console.log(`all ${cases.length} cases pass, double-run identical`);
