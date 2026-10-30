# Next steps

## What works

The factory uses Mozaik 4.1.0 with a pinned lockfile, shared state, a planner, a spec-only test writer and two concurrent builders. It writes traces, enforces artifact ownership, runs builds/tests, bounds retries and cost admission, and retains a buildable snapshot on failed repairs. Outputs reuse the installed toolchain without reinstalling dependencies. `npm run hidden -- <spec.md>` writes `hidden/<spec name>/` and appends human-step records; existing output is preserved.

The recorded live failure is now an offline regression. The planner supplies input mode and concrete CLI argument examples. Test helper misuse is returned to the test writer before freezing assertions. Builders receive implementation failures afterwards. File-only smoke tests keep stdin open. Provider failures record HTTP status and sanitized error bodies. Offline transport tests cover both registered Claude models, all task schemas, successful responses and errors.

## What failed live and what is mocked

**`runs/live-1` is a real live run that failed.** Gemini generated the Sales Report project in about 23 seconds at an estimated $0.0260918. It built but passed 0/5 practice tests and exhausted two repair rounds. The argument parser omitted the command from its length check; all valid calls returned `USAGE`. Generated tests also omitted `await`, and the integrator sent those test defects only to builders. The original recording remains unchanged. See the per-test diagnosis in [README.md](README.md#real-live-run-1-failed-preserved-as-evidence).

The regression reproduces 0/5 from the saved output and then reaches 5/5 using **predetermined mock repair answers**. This is not evidence of live recovery. Normal mock mode still supports only the unchanged Number Stats and Temperature Converter fixture specs. Mock token counts and repairs are synthetic; runtime coordination, compilation, assertions and rollback are real. The existing API integration suite requires loopback sockets; its prior fixture result is not a new verification result for this revision.

No provider calls were made for this revision. Anthropic request serialization and response parsing passed offline SDK transport tests; live API acceptance and coding quality remain unverified. Gemini HTTP 429 was reported for the rerun attempt. No hidden-task results or successful live reruns are claimed.

Verification for this revision: `npm run build` passed. `npm test` reported **28 passed, 1 failed, 0 skipped**; the HTTP integration failure was `listen EPERM` on loopback, so a complete green run is still pending. That test was not weakened or skipped. The recorded-output regression reproduced 0/5 and then passed 5/5 after mock repair. A real `npm run hidden -- <fixture-spec.md>` in a temporary checkout passed and logged both invocation and outcome; a duplicate invocation was refused without changing its output.

## Run live

Use Node 22+ and the installed dependencies. Copy `.env.example` to `.env`; set `FACTORY_MODE=live`, `FACTORY_PROVIDER=anthropic`, `ANTHROPIC_API_KEY`, and both current USD-per-million token rates for the selected model. Keep credentials out of Git. Source the file explicitly:

```sh
set -a
. ./.env
set +a
FACTORY_MODEL=claude-haiku-4-5 npm run factory -- docs/prep/practice/specs/02-sales-report.md out/live-sales-2
npm run trace -- out/live-sales-2/.factory/trace.jsonl
npm run score -- 02 out/live-sales-2
# Alternative: FACTORY_MODEL=claude-sonnet-5-5 (update rates accordingly).
# For an unseen spec, once live mode is configured:
npm run hidden -- path/to/unseen-spec.md
```

Anthropic defaults to `claude-haiku-4-5` when `FACTORY_MODEL` is unset. Gemini remains the default provider with `gemini-3.5-flash-lite` and `GEMINI_API_KEY`. Start with the existing 24-call / $2 estimated admission limits. SDK-internal retries are outside wrapper counters; the budget is not an invoice ceiling. Inspect `provider.attempt` rows for `httpStatus` and `errorBody` when a call fails.

Log human fixes, retry decisions and submission actions using `npm run human -- HUMAN_STEPS.jsonl "description"`. Fix the factory between attempts, never the generated source. Hidden output names cannot be overwritten; preserve and log any prior attempt before rerunning the same spec. No commit or push is performed by the hidden command.

## Next three improvements, by scoring impact

1. **Run Anthropic on Sales Report, then the remaining practice specs (hidden task: 35).** Keep real traces and independent scores. Validate schema acceptance and whether the model actually repairs the reproduced defects. Successful offline replay cannot establish unseen-task performance.
2. **Expand spec-derived behavioral coverage and repair diagnosis (architecture: 25; autonomy: 15).** Exercise persistence, precedence and stateful API transitions. Detect additional test-runtime defects without letting builders weaken assertions, and resolve contract disagreements against the original spec.
3. **Strengthen containment and submission evidence (transparency: 15; autonomy: 15; README: 10).** Run generated code in a disposable sandbox, account for SDK-internal retries, and retain failed source candidates with a compact task timeline. Keep the hidden-command and human-step workflow small enough for the submission window.
