# Bulk IBAN Validator: One Byte Pass at 3.3M Lines/s, Deferred Mod-97

[![Bounty](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![Rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/chimu1234/makefun-iban-validator/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![Reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/chimu1234/makefun-iban-validator/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

Entry for the make.fun bounty [Fastest Bulk IBAN Checksum Validator in Node](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9): validate one candidate IBAN per line by ISO 13616 mod-97 in pure Node, least CPU wins. Free entry ($0 fee, verified in the official kit), $2 across 3 places ($1.00 / $0.60 / $0.40), deadline December 21, 2026, 12:00 Beijing time.

## How it works

`main.ts` makes one pass over the input bytes — no regex, no BigInt, no per-line string allocation:

- Spaces are skipped and `a-z` upper-cased as bytes arrive (`c & ~32`).
- The first two characters must be ASCII letters (else `XX INVALID`), the next two digits; those four are held back and folded into the remainder at end of line, which is exactly the brief's move-first-four-to-the-end rule.
- Body characters feed a running remainder (`rem*10+digit`, `rem*100+letter-value`) that is reduced mod 97 only when it passes 9e10, so the hot loop is a multiply-add per character and every intermediate stays an exact integer.
- Length 15..34 and the character pattern are enforced in the same pass; a line already known invalid is scanned past without further work. No country list is checked, per the brief — `XX` and check digits `00`/`01`/`99` can be VALID.
- Answers (`<CC> VALID` / `<CC> INVALID`, one per input line, empty lines included) are written byte-wise into a preallocated, doubling buffer.

Measured on a generated 120,000-line bulk set (`tests/bench.mjs`): 3,372,187 lines/s, about 6.8x a BigInt-per-line version and 7.7x the textbook chunked version, all three verified against the same oracle. All three kit public examples, including the 95,189-line practice set, match the reference outputs byte for byte. Approach scoring and the two measured revisions are in [candidates.md](candidates.md).

## Run

```sh
node main.ts            # reads /input/<id>.in, writes /output/<id>.out
node tests/test.mjs     # 42 cases + double-run byte identity
node tests/bench.mjs    # three-approach benchmark on 120,000 lines
```

`MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` override the input/output directories for local runs. A read-only output directory exits 0. Node standard library only, no network, no dependencies.

## License

MIT — see [LICENSE](LICENSE).
