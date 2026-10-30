# Versioned KV — HTTP API / Hard
Build a small TypeScript in-memory key/value API with optimistic concurrency.

## Transport and values
Bind 127.0.0.1, use PORT (default 3000; 0 selects an OS-assigned port), and print
one startup JSON line `{"port":ACTUAL_PORT}` to stdout. GET /health returns
200 `{"ok":true}`. All responses use application/json (charset allowed).
Each process starts empty. Keys match `[a-z][a-z0-9_-]{0,31}`; invalid keys and
unknown paths give 404 / `NOT_FOUND`. No URL-encoded keys are exercised.

## Routes and versions
GET /kv/:key returns 200 `{"value":V,"version":N}` or 404 / `NOT_FOUND`.
PUT /kv/:key accepts exactly `{"value":V,"expectedVersion":N}`. V can be any
JSON value, including null; N is an integer 0–1,000,000. Missing keys have
version 0. If N equals current version, create/update the key, advance its
version by one, and return `{"value":V,"version":N+1}` (201 on create, 200
on update). Otherwise return 409 / `VERSION_CONFLICT`, without mutation.
Equal values still increment the version. Stored versions above 1,000,000
will not be exercised. Updating a key never changes another key.
DELETE /kv/:key requires exactly `{"expectedVersion":N}` with N an integer
1–1,000,000. Missing key: 404 / `NOT_FOUND`; wrong existing version:
409 / `VERSION_CONFLICT`; success: 200 `{"deleted":true}`. A recreated key
starts at version 1; no tombstones. Return independent JSON data, not aliases.
Two concurrent writes with the same expected version must yield exactly one
success and one conflict; a read never sees a partial update.

## Validation and errors
PUT and DELETE require application/json, case-insensitively with optional
parameters; otherwise 415 / `UNSUPPORTED_MEDIA_TYPE`. Empty/malformed JSON:
400 / `INVALID_JSON`; invalid shapes, extra keys, or invalid N: 422 /
`INVALID_INPUT`. Validate body before checking existence/version. Errors are
exactly `{"error":{"code":"CODE"}}`. Known routes with other methods give
405 / `METHOD_NOT_ALLOWED`; routing precedes body validation. Ignore query
strings. Trailing slashes are different paths. Diagnostics use stderr.
HEAD/OPTIONS, encoded keys, and bodies over 64 KiB are out of scope.

## Example
PUT /kv/theme with value null and expectedVersion 0 creates version 1.
Repeating that request conflicts. DELETE with expectedVersion 1 removes it.
