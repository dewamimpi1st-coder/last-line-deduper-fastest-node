# last-line-deduper-fastest-node

[![make.fun · u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133/dewamimpi1st-coder/last-line-deduper-fastest-node/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133/dewamimpi1st-coder/last-line-deduper-fastest-node/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133)

Entry for the make.fun bounty [Last-Line Deduper: fastest Node 22 dedup](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133): keep each distinct line of a UTF-8 file once, at its last occurrence, in the order of those last occurrences, byte-exactly, with as little CPU time as possible in Node 22.

## How it works

`main.ts` walks the lines backwards, so the first time a line is met is its
last occurrence; kept lines are written backwards into a preallocated buffer,
so the output needs no second pass and no join. Seen lines live in an
open-addressing table of typed arrays sized from the counted line number.

Three line classes keep the common case cheap:

- **At most 8 bytes** (the bulk of every test): the line is packed exactly
  into two 32-bit words, with a `0xFF` sentinel after the content when the
  line is shorter than 8 bytes (`0xFF` never occurs in valid UTF-8), so
  equality of the pair is equality of the line. No content hashing, no
  verification pass.
- **9 to 48 bytes**: a 64-bit fingerprint (two independent 32-bit mixes)
  over every byte, read a word at a time with an overlapping tail word so
  no byte is skipped.
- **Longer lines**: a sampled fingerprint (head, middle, tail, length),
  and every fingerprint hit is verified byte for byte, so look-alikes that
  differ in the middle stay distinct.

Line starts are found with a manual byte scan when lines are short and with
native `indexOf` when they are long, picked from a 64 KiB sample. A single
line is copied straight through. LF is the only line end; BOM, U+2028 and
friends are ordinary bytes.

## Run

Node 22, no dependencies: `node main.ts` reads the one file in `/input` and
writes the answer to `/output` with the same id and a `.out` suffix.

MIT licensed; see `LICENSE`.
