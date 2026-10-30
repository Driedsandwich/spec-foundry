# M3 practice failure analysis

The three recorded outputs contain reproducible domain defects. New reusable prompt guidance addresses their causes, but its effect on newly generated outputs has not been measured. No recorded run was edited and no provider call was made for this analysis.

## Scope and results

The subjects are `runs/live3-03-haiku`, `runs/live3-04-haiku`, and `runs/live3-06-haiku`. Their specifications and independent suites are under `docs/prep/practice/specs` and `docs/prep/practice/tests`. Counts below are top-level Node test cases, not individual assertions.

On 2026-10-30, each run was copied into a temporary directory, linked to the repository's existing dependencies, and evaluated with `node scripts/score.mjs <03|04|06> <scratch-copy>`. The scorer builds the copy and writes its score and operator log there. It never scored the original directory during this analysis. All three copies compiled successfully without installing packages.

| Output | Independent suite | Passed / total | Failed | Interpretation |
|---|---|---:|---:|---|
| `live3-03-haiku` | Config Merge | 3 / 5 | 2 | Reproduced application failures |
| `live3-04-haiku` | Stock Ledger | 4 / 5 | 1 | Reproduced application failure |
| `live3-06-haiku` | Task Pages | 0 / 4 | 4 | All four stopped at `listen EPERM`; HTTP behavior was not exercised |

The recorded Task Pages score reports 3 / 4 passed. To investigate without socket access, a scratch copy of its independent test file retained every test body and expected result, replacing only the helper import with a direct `handle` adapter. Each test imported a fresh domain module to reset state. That run passed 3 / 4 cases and failed the invalid-create case. This is domain evidence, not an independent HTTP transport score: startup, binding, header serialization, and network handling were not tested by the adapter.

## Confirmed causes

### Config Merge: two independent cases fail

In [the generated domain](../runs/live3-03-haiku/src/domain.ts), both the merge result and sorted result use ordinary `{}` objects. Assignment to `__proto__` invokes inherited behavior instead of preserving an own data property. The independent prototype-key test expected `{"__proto__":{"safe":true},"toString":3}` and received `{"toString":3}`.

The implementation also rejects normalized `.` and any path containing `..`. The contract rejects overlapping resolved paths, not dot syntax generally. The independent I/O test passes a directory as the base path and expects exit 4 / `IO_ERROR`; the implementation returns exit 2 / `USAGE` before attempting the read. This grouped case stops at that assertion, so its later assertions are not evidence of success.

### Stock Ledger: one independent case fails

In [the generated domain](../runs/live3-04-haiku/src/domain.ts), the delta expression `/-?[1-9][0-9]*$/` lacks a start anchor. It accepts a matching suffix in `+2` and `01`; `parseInt` then converts those tokens. The independent case supplies invalid arguments together with corrupt storage to check precedence. Instead of rejecting `+2` as exit 2 / `USAGE`, the program reads the corrupt file and returns exit 3 / `CORRUPT_STORE`. Direct calls to `validateArgs` separately confirmed that both `+2` and `01` pass validation, while valid `2` and `-2` remain accepted.

### Task Pages: one domain case fails

In [the generated domain](../runs/live3-06-haiku/src/domain.ts), `parseTaskInput` correctly catches JSON syntax errors but also labels successfully parsed null, arrays, and primitives as `INVALID_JSON`. The specification assigns wrong shapes to 422 / `INVALID_INPUT`. The domain replay stops at null with actual 400 / `INVALID_JSON`; a separate direct probe confirmed the same defect for an array. The other three test bodies pass through the direct adapter.

## Additional checks and untested risks

These findings are separate from the independent-suite counts:

- Direct Task Pages probes accepted `application/jsonx` because content type uses `startsWith`. The specification allows the exact `application/json` token with optional parameters.
- Direct title probes retained surrounding U+FEFF and removed surrounding U+0000. The custom trimming expression differs from the specified JavaScript `trim()` behavior.
- A direct title probe rejected 80 lone high-surrogate code units. The custom length loop counts each lone high surrogate twice; JavaScript string length is the required UTF-16 unit count.
- A direct request with unknown query key `__proto__` threw `TypeError`: the query dictionary inherits that name and then attempts `.push` on it. The specification requires 400 / `INVALID_QUERY` for unknown keys. A malformed percent escape also threw `URIError`; the original HTTP wrapper maps thrown errors to 500, but that transport outcome was only inspected in source here.
- Stock Ledger writes directly to the live store with `writeFileSync`; it does not satisfy the specified atomic-publication requirement. Its storage checks validate only shallow container types. These are source findings; partial-write failure injection and a full corrupt-storage matrix were not run.
- Config Merge uses a fixed `out + '.tmp'` temporary name, which can collide with a source filename. Its cleanup calls CommonJS `require` in an ESM module and silently catches the resulting error. These are source findings, not additional scored cases.

## Reusable changes and verification limits

[`src/prompt-guidance.ts`](../src/prompt-guidance.ts) exports `plannerGuidance`, `builderGuidance`, and `testerGuidance` for factory prompt integration. The guidance separates syntax, type, range, and precedence; preserves arbitrary data keys; distinguishes path identity from spelling; uses native language semantics; and describes atomic state publication. The tester guidance asks for separate error cases so one failed assertion does not hide the remaining categories. Every instruction is conditional on the supplied specification, avoiding new blanket restrictions.

No template change was necessary for these observed causes: they are in generated domain code. The new guidance module passed an isolated TypeScript check with `tsc --noEmit --strict --target ES2022 --module NodeNext --moduleResolution NodeNext src/prompt-guidance.ts`; `git diff --check` also passed. This is static verification, not proof that a model follows the guidance. Fresh generation and independent scoring remain necessary to measure improvement. Recorded scores, copied-output replay, direct domain probes, and source inspection must not be combined into a single success rate.
