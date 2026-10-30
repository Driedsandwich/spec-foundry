# Sales Report — CLI / Medium
Build a small TypeScript CLI that aggregates sales from a JSON Lines file.

## Invocation and transport
`<program> report --input PATH [--min-total N]` accepts flags in either order,
once each. PATH is a nonempty argument, relative to the working directory or
absolute; spaces are allowed. N defaults to 0 and must match `0|[1-9][0-9]*`,
with value at most 1,000,000,000. Reject missing values, unknown flags, duplicate
flags, other commands, and extra positionals. Validate invocation before I/O.
Success: exit 0, empty stderr, one compact JSON document plus LF on stdout.

## File and result
Read UTF-8, split at LF, and remove one terminal CR from each line. Ignore
lines whose remaining text is whitespace-only. Each other line must parse as
JSON and be an object with exactly `sku` and `qty`. `sku` must match
`[A-Z][A-Z0-9_-]{0,15}`; `qty` is an integer from -1,000 to 1,000 inclusive.
Negative quantities are returns. Sum quantities per SKU, then retain totals
at least N. Sort by total descending, then SKU ascending using ASCII order.
Return exactly `{"rows":[{"sku":"A","total":4}],"records":2}`; records counts
all nonblank records before filtering. Empty files yield empty rows and 0.
Each file has at most 10,000 nonblank records (larger files are out of scope).
Never modify the input. Validate the entire file before returning any result.

## Failures
Empty stdout; one compact JSON error plus LF on stderr. Invocation errors:
exit 2, `{"error":{"code":"USAGE"}}`. Unreadable, missing, or directory input:
exit 4, `{"error":{"code":"IO_ERROR"}}`. First malformed JSON or invalid
record: exit 3, `{"error":{"code":"INVALID_RECORD","line":L}}`, where L is
its physical 1-based line number, counting blank lines. No other error fields.

## Example and scope
Lines `{"sku":"B","qty":3}`, `{"sku":"A","qty":3}`, and
`{"sku":"B","qty":-1}` produce A:3 then B:2, records 3. Filtering is applied
after aggregation. No stdin mode, output file, or network is required.
