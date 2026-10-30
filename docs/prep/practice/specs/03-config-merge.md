# Config Merge — CLI / Hard
Build a small TypeScript CLI that shallow-merges two JSON configuration files.

## Invocation
`<program> merge --base PATH --patch PATH --out PATH` requires all three flags
exactly once in any order. Each path is a nonempty argument, may contain spaces,
and may be relative to cwd. Reject other arguments, missing values, and repeated
flags before touching files. The three resolved paths must be distinct; reject
aliases expressed with `.` or `..` as usage errors. Symlinks are out of scope.

## Merge and files
Read base then patch as UTF-8. Each must contain a JSON object (not an array or
null). For each own top-level patch key: null deletes that key; any other value
replaces the base value wholesale. Do not recursively merge. Keys including
`__proto__`, `constructor`, and `toString` are ordinary data, with no special
behavior. Preserve unpatched keys. Sort output top-level keys lexicographically
by JavaScript string comparison; nested key order is unconstrained.
Write compact JSON plus LF to out, replacing an existing file. The parent
directory must already exist; do not create it. Do not modify base or patch.
On success exit 0, empty stderr, and exactly `{"written":true}` plus LF on
stdout. An empty patch is valid; deleting a missing key is a no-op.

## Errors and failure safety
All errors have empty stdout and compact `{"error":{"code":"CODE"}}` plus LF
on stderr. Invalid invocation or overlapping paths: exit 2 / `USAGE`.
Read/write failures, including directory paths: exit 4 / `IO_ERROR`.
Unparseable JSON: exit 3 / `INVALID_JSON`. Parsed non-object: exit 3 /
`INVALID_INPUT`. Process base before patch; finish validation before replacing
out. Any specified failure must leave an existing output's bytes unchanged.
No partial output file may become visible; an atomic rename in the output
directory is an acceptable strategy. Crash recovery and concurrent writers
are out of scope.

## Example
Base `{"a":1,"b":{"x":1},"c":3}` and patch
`{"b":{"y":2},"c":null}` yield `{"a":1,"b":{"y":2}}` in out.
