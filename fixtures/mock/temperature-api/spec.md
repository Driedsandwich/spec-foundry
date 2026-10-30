# Temperature Converter — HTTP API / Easy
Build a small TypeScript HTTP API that converts temperatures.

## Server interface
Bind to `127.0.0.1`; use integer environment variable PORT (default 3000).
PORT=0 requests an OS-assigned port. Once listening, write one compact JSON
line `{"port":ACTUAL_PORT}` to stdout; send any diagnostics to stderr.
`GET /health` returns 200 `{"ok":true}`. All responses, including errors, use
`Content-Type: application/json` (charset allowed), and have JSON bodies.
Object key order and JSON whitespace are irrelevant. No extra body fields.

## Conversion
`POST /convert` accepts a JSON object with exactly `value`, `from`, and `to`.
value must be a finite JSON number from -1,000,000 through 1,000,000 inclusive;
from and to must each be the case-sensitive string `C` or `F`. Booleans and
numeric strings are invalid. Same-unit conversion returns value unchanged.
C to F is value * 9 / 5 + 32; F to C is (value - 32) * 5 / 9.
Return 200 `{"value":RESULT,"unit":"F"}` using the requested target unit.
Do not round explicitly; tests allow absolute numeric error of 0.000000001.
Reject no temperatures on physical grounds. No persistence is needed.

## Validation and routing
For POST /convert, require media type application/json, case-insensitively,
allowing parameters; otherwise return 415 / `UNSUPPORTED_MEDIA_TYPE` before
reading JSON. Malformed or empty JSON: 400 / `INVALID_JSON`. Valid JSON of
wrong shape, missing/extra keys, wrong types, or out-of-range values:
422 / `INVALID_INPUT`. All errors are exactly `{"error":{"code":"CODE"}}`.
Known path with unsupported method: 405 / `METHOD_NOT_ALLOWED`. Unknown path:
404 / `NOT_FOUND`. Routing errors precede body validation. Trailing slashes
are different paths. Query strings are ignored on all routes. HEAD, OPTIONS,
chunked-transfer edge cases, and bodies larger than 64 KiB are out of scope.

## Example
POST /convert with `{"value":0,"from":"C","to":"F"}` returns
`{"value":32,"unit":"F"}`. An empty object returns 422, not 400.
