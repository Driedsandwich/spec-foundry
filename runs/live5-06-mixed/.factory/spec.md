# Task Pages — HTTP API / Medium
Build a small TypeScript API with an in-memory, paginated task list.

## Transport
Bind 127.0.0.1, honor PORT (default 3000; 0 means an OS-assigned port), and emit
exactly one startup JSON line `{"port":ACTUAL_PORT}` on stdout. GET /health:
200 `{"ok":true}`. JSON responses use application/json (charset allowed).
Body fields below are exact; key order/whitespace do not matter. Fresh process
means empty state and next numeric ID 1; no persistence is required.

## Routes
POST /tasks takes exactly `{"title":"..."}`. Trim JavaScript whitespace;
the resulting title must have 1–80 UTF-16 code units. Return 201
`{"id":1,"title":"Buy milk"}`. IDs increase only on successful creation.
GET /tasks/:id returns the task or 404 / `NOT_FOUND`. IDs match `[1-9][0-9]*`
and are safe integers; malformed IDs also return 404.
GET /tasks accepts only `limit` (default 2, range 1–5) and `after` (default 0,
range 0–9007199254740991). Values must use canonical unsigned decimal syntax
(`0` or no leading zeros); reject duplicate/unknown parameters or invalid
values with 400 / `INVALID_QUERY`. Return tasks with ID > after, ascending,
at most limit: `{"items":[...],"nextAfter":N}`. N is the last returned ID only
if MORE eligible tasks exist; otherwise null. An empty page has null. after
need not name an existing task. New tasks appear on subsequent requests;
pagination is not a snapshot. Query strings on other routes are ignored.

## Errors
For POST /tasks require application/json (case-insensitive; parameters allowed),
else 415 / `UNSUPPORTED_MEDIA_TYPE`; malformed/empty JSON gives 400 /
`INVALID_JSON`; invalid shape, extra fields, or title gives 422 / `INVALID_INPUT`.
All errors are `{"error":{"code":"CODE"}}`. Known routes with unsupported
methods: 405 / `METHOD_NOT_ALLOWED`; other paths: 404 / `NOT_FOUND`. Route
selection precedes body validation. `/tasks/` is unknown. Diagnostics use
stderr. HEAD/OPTIONS and bodies over 64 KiB are out of scope.

## Example
With IDs 1,2,3, GET /tasks returns items 1,2 and nextAfter 2. GET
/tasks?after=2 returns item 3 and nextAfter null. An empty title consumes no ID.
