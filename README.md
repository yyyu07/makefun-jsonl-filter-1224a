# makefun-jsonl-filter-1224a

[![make.fun · u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7/yyyu07/makefun-jsonl-filter-1224a/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7/yyyu07/makefun-jsonl-filter-1224a/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7)

Byte-exact JSONL filter that keeps only lines parsing as RFC 8259 JSON objects, Node 22 stdlib only. Entry for the [bounty on make.fun](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7).

# JSONL Object Filter

A small Node 22 program that filters a JSON Lines file down to the lines
that are JSON objects.

## Usage

```sh
node main.ts file.jsonl
```

The program takes exactly one argument: the path to a JSON Lines file
(0 bytes to 20 MB). It writes to stdout, in input order, every line that
parses per RFC 8259 as a single JSON value whose top level is an object.
Passing lines are written byte for byte unchanged, each followed by `\n`;
they are never reformatted, so spacing, key order, duplicate keys, number
spellings, and CRLF endings are preserved exactly.

Everything else is dropped: arrays, strings, numbers, booleans, `null`,
malformed JSON, blank or whitespace-only lines, lines with trailing
garbage after the value, lines containing invalid UTF-8, and lines with a
byte order mark (a BOM is not valid JSON whitespace). A final line without
a trailing newline is still processed. The exit code is 0 on success.

## Implementation

Standard library only, no network, deterministic. The file is read as raw
bytes and split on `\n`; each candidate line is decoded as UTF-8 with
fatal error handling and checked by an iterative RFC 8259 validator that
uses an explicit stack, so deeply nested values cannot overflow the call
stack and running time stays linear in the input size.

## License

MIT — see `LICENSE`.
