# Number Stats — CLI / Easy
Build a small TypeScript CLI that summarizes a JSON array of integers.

## Invocation and transport
`<program> stats [--pretty]` reads all UTF-8 stdin. The runner supplies the
program prefix (for example `node dist/main.js`). No other commands, flags,
positionals, or duplicate flags are accepted. Validate arguments before stdin.
Success exits 0, writes one JSON document plus LF to stdout, and nothing to
stderr. Without `--pretty`, use compact JSON; with it, use two-space indentation.
Object key order is irrelevant. No banners or logs on stdout.

## Input and result
Input must be a JSON array of at most 1,000 integers, each between -1,000,000
and 1,000,000 inclusive. Booleans, strings, fractions, null, and nested values
are invalid. Whitespace around the JSON is permitted. Preserve duplicates.
Return exactly `{"count":N,"sum":S,"min":A,"max":B}`. For an empty array,
return count and sum 0 and min and max null. Zero is a number, not missing.

## Failures
Write exactly one compact JSON error document plus LF to stderr, with empty
stdout. All errors have exactly `{"error":{"code":"CODE"}}`.
Invalid invocation: exit 2 / `USAGE`. Unparseable JSON (including empty stdin):
exit 3 / `INVALID_JSON`. Valid JSON violating the input rules: exit 3 /
`INVALID_INPUT`. Do not emit partial results.

## Examples and scope
`printf '[3,-2,3,0]' | <program> stats` produces
`{"count":4,"sum":4,"min":-2,"max":3}`.
`[]` is valid; `[true]` is not. No files, network, or persistence are needed.
Only valid UTF-8 input is exercised; JSON formatting rules above are mandatory.
