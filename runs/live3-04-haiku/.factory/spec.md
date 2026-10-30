# Stock Ledger — CLI / Tricky
Build a small TypeScript CLI with a persistent inventory file.

## Invocation and data
`<program> stock --file PATH list` or
`<program> stock --file PATH adjust SKU DELTA --key KEY` are the only forms;
argument order is fixed. PATH is nonempty. SKU matches `[A-Z][A-Z0-9_-]{0,15}`;
KEY matches `[A-Za-z0-9_-]{1,32}`. DELTA matches `-?[1-9][0-9]*`, with absolute
value at most 1,000. Invalid invocation exits 2 / `USAGE` before reading files.
A missing file means empty inventory and no remembered operations; `list`
does not create it. Storage format is implementation-defined. Parent directories
exist. A preexisting file must be valid storage produced by this program;
other content exits 3 / `CORRUPT_STORE`. Read/write failures (including a
directory path) exit 4 / `IO_ERROR`. No symlinks or concurrent processes.

## Behavior
Stock starts at 0 per SKU. An adjustment producing a quantity below 0 or above
10,000 fails with exit 5 / `OUT_OF_RANGE`, making no state change and not
reserving its key. Successful adjustment returns exactly
`{"sku":"A","quantity":2,"replayed":false}`. Persist its key, SKU, delta,
and resulting quantity together. Repeating a successful key with the same SKU
and delta returns its ORIGINAL result with replayed true, even after other
adjustments. Reusing that key with different SKU or delta exits 5 /
`IDEMPOTENCY_CONFLICT`, without mutation. Keys are global, not per SKU.
`list` returns `{"items":[{"sku":"A","quantity":2}]}`, sorted by ASCII SKU;
include touched SKUs whose quantity is zero. Unseen SKUs are omitted.

## Output and durability
All successes exit 0 with compact JSON plus LF on stdout and empty stderr.
Every failure writes only compact `{"error":{"code":"CODE"}}` plus LF to
stderr, with empty stdout. Successful changes survive a new process; failed
operations leave existing storage bytes unchanged. Publish a complete new
state atomically. No clock, network, or reset command is required.

## Example
Adjust A +2 using k1, then A +3 using k2: stock is 5. Replay k1 returns
quantity 2 and replayed true; stock remains 5. Literal `+2` is invalid syntax;
use `2` in the command line.
