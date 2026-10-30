# Seat Booking — HTTP API / Tricky
Build a small TypeScript in-memory reservation API with idempotent creation.

## Transport and initial state
Bind 127.0.0.1; honor PORT (default 3000, 0 selects an OS-assigned port). Emit
one startup JSON line `{"port":ACTUAL_PORT}` on stdout. GET /health returns
200 `{"ok":true}`. All responses are application/json (charset allowed), with
exact body fields below; key order/whitespace are irrelevant. Start each process
with 5 available seats, next ID 1, no bookings or keys. No disk persistence.

## Routes
GET /availability returns 200 `{"capacity":5,"available":5}` with current
availability. POST /bookings requires header `Idempotency-Key` matching
`[A-Za-z0-9_-]{1,32}`, and exactly `{"customer":"...","seats":N}`. Customer
must match `[a-z][a-z0-9_-]{0,31}` without trimming; N is an integer 1–5.
On sufficient availability, deduct seats, allocate a consecutive integer ID,
and return 201 `{"id":1,"customer":"ada","seats":2,"status":"active"}`.
Remember the key and parsed field values. A repeated key with equal values
returns the ORIGINAL 201 body, even if JSON field order changes or the booking
was cancelled. Different values for that key: 409 / `IDEMPOTENCY_CONFLICT`.
Only successful creates reserve keys or consume IDs. Insufficient seats:
409 / `INSUFFICIENT_SEATS`. Check remembered keys before availability.
GET /bookings/:id returns the current booking or 404 / `NOT_FOUND`.
DELETE /bookings/:id cancels an active booking and restores its seats, returning
200 with status `cancelled`; repeated deletion returns the same body without
restoring seats again. Missing or malformed ID: 404 / `NOT_FOUND`. IDs must
match `[1-9][0-9]*` and be safe integers. Concurrent requests must not oversell
or create duplicates for one key. Cancellation never releases an idempotency key.

## Errors and precedence
Route first: unknown path 404 / `NOT_FOUND`; unsupported method on known path
405 / `METHOD_NOT_ALLOWED`. On POST /bookings check, in order: application/json
media type (case-insensitive, parameters allowed; else 415 /
`UNSUPPORTED_MEDIA_TYPE`), JSON syntax (400 / `INVALID_JSON`), header and body
validation (422 / `INVALID_INPUT`), remembered key, capacity. Errors are exactly
`{"error":{"code":"CODE"}}`. Ignore all query strings. Trailing slashes are
different paths. Diagnostics use stderr. HEAD/OPTIONS, repeated headers, and
bodies over 64 KiB are out of scope. Deletion requires no body or key.
