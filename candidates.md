# Candidates: Fastest Bulk IBAN Checksum Validator in Node

Kit gate verified first: official kit `competition.yaml` carries no
`entry_fee` and no `handed_over` field; the summary states "Free entry
($0 fee)". Deadline 2026-12-21T04:00:00Z (Dec 21, 12:00 Beijing).
Program contract: `main.ts` at repo root, run as `node main.ts`, reads the
one `/input/<id>.in`, writes `/output/<id>.out`, one answer per input line
(empty lines included), 1.9 s cap per test, repo at most 1 MiB, both runs
byte-identical. Validity is exactly the brief's rule — strip spaces,
uppercase, 15..34 chars, `/^[A-Z]{2}\d{2}[A-Z0-9]+$/`, first four chars
moved to the end with A-Z as 10-35 giving 1 mod 97. No country list or
country lengths are checked (XX and check digits 00/01/99 can be VALID),
so no country table is shipped: it would only slow the loop and break
the gate. Least CPU time among entries passing every hidden test wins.

## Three approaches, benchmarked

Generated bulk set (`tests/bench.mjs`, seeded): 120,000 lines,
2,994,354 bytes — valid IBANs (compact, grouped, spaced anywhere, lower
and mixed case), one-error corruptions, over-long lines, empty and
spaces-only lines, punctuation-first and non-ASCII lines. Every approach
must reproduce the BigInt oracle's answers exactly before it is timed.
Best of 7 runs, this machine:

| Approach | Correct | Best | Throughput |
|---|---|---|---|
| A. BigInt per line (string steps: replaceAll, toUpperCase, regex, digit string, `BigInt % 97n`) | yes | 243.1 ms | 493,541 lines/s |
| B. Chunked mod-97 (string steps, digit string reduced in 7-digit pieces with parseInt-style Number) | yes | 273.1 ms | 439,467 lines/s |
| C. Byte loop, deferred mod (one pass over the Buffer, remainder reduced only past 9e10, first four chars held back, answers written byte-wise into a preallocated buffer) | yes | 35.6 ms | 3,372,187 lines/s |

Scoring: correctness is pass/fail against the oracle (all three pass);
throughput decides. C is about 6.8x A and 7.7x B. Winner: C.
Chris was unavailable to pick, so the measured winner was taken
(judge fallback).

## Two revisions to the winner

1. Hot-loop tightening: dropped a redundant letter-range check
   (`c > 90 && c < 97` — clearing bit 5 already maps only A-Z/a-z into
   65..90), and tuned the deferred-reduction threshold on the kit's
   95,189-line practice set: reduce-every-character 64.0 ms,
   threshold 1e7 34.5-35.0 ms, 9e12 34.8-35.5 ms, 9e10 33.1-33.5 ms.
   Kept 9e10; every intermediate stays an exact integer (< 2^53).
2. Invalid-line skip: `Buffer.indexOf` to the newline lost to a plain
   manual scan on every measured mix (practice 32.7-33.5 ms manual vs
   34.8-35.5 ms indexOf; long 35-70-char lines 27.0 vs 28.3 ms;
   short junk 2.1 vs 4.2 ms; mid-line bad char 8.7 vs 9.2 ms), so the
   entry scans manually. Output buffer starts at input size + 64 and
   doubles (cap factor 0.5/1/2 measured identical; digit-first branch
   order kept, letter-first was within noise).

## Verification

- All three kit public examples byte-identical to the reference outputs,
  including the 95,189-line practice set.
- `tests/test.mjs`: 42 cases — known valid IBANs from 20 countries,
  XX/check-digit-00/01/99 kit-rule cases, corrupted check digits,
  14/35-char checksum-passing lines, structure breaks, empty lines,
  non-ASCII — plus double-run byte identity. All pass.
- Whole-program run on the practice set: about 0.20 s wall including
  Node start on this machine, against the 1.9 s cap.

Title: "Bulk IBAN Validator: One Byte Pass at 3.3M Lines/s, Deferred
Mod-97" — anchor words IBAN and Bulk verbatim, throughput is the
measured 3,372,187 lines/s rounded down, no invented numbers.
