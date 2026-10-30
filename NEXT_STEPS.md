# Next steps

## What works

One-command TypeScript factory; Mozaik 4.1.0; shared contract/task/artifact state; concurrent spec-only test writer and two builders; enforced file ownership; real loop IDs and overlap reporting; bounded build/test repairs; buildable rollback; unchanged practice-test scoring; human-step logging; concurrency/RPM/retry limits, call budget, estimated-dollar admission stop and timeouts.

Mock CLI and API outputs pass their generated tests and Number Stats (4/4) / Temperature Converter (3/3) prep suites. Offline tests cover concurrent loops, behavior/compiler repairs, malformed output, permanent failure, budgets, request limits and live request mapping. Strict TypeScript compilation includes library checking.

## What is mocked or unverified

All generation results produced so far are **mock**. Only two exact fixture specs are supported. Mock token counts and repair answers are synthetic; $0 reflects no provider calls. Runtime coordination, builds, assertions, failure detection and rollback are real. Unseen specs require live mode. No live calls or hidden-task results were produced. The six other practice specs have not been generated or scored successfully.

## Run live

Install Node 22+ and run `npm ci`. Copy `.env.example` to `.env`; set `FACTORY_MODE=live`, provider/key and both current USD-per-million token prices. Use `GEMINI_API_KEY` with `FACTORY_PROVIDER=gemini` or `ANTHROPIC_API_KEY` with `anthropic`. Source it with `set -a; . ./.env; set +a`, then:

```sh
npm run factory -- docs/prep/practice/specs/02-sales-report.md out/live-sales-1
npm run trace -- out/live-sales-1/.factory/trace.jsonl
npm run score -- 02 out/live-sales-1
```

Provider defaults are `gemini-3.5-flash-lite` and `claude-haiku-4-5`; omit `FACTORY_MODEL` to select the default. Start with the existing 24-call / $2 estimated admission limits. Preserve traces and log human changes using `npm run human -- HUMAN_STEPS.jsonl "description"`. Fix the factory between attempts, never generated source. Read the README's cost/cancellation limits.

## Next three improvements, by scoring impact

1. **Validate live generation against all eight practice suites (hidden task: 35).** Start with specs 02–04 and 06–08, retain independent scores and tune contract/builder prompts from observed failures. Validate both provider schema paths with small real requests before the hidden window. Mock success cannot answer this largest unknown.
2. **Target repairs and resolve interface disagreements (architecture: 25; autonomy: 15).** Add a reviewer to classify diagnostics into domain, transport or contract defects and route minimal tasks. Preserve spec-only tests and frozen assertions. Add coverage for persistence and stateful API transitions.
3. **Improve execution containment and evidence (transparency: 15; autonomy: 15; README: 10).** Persist failed candidates and resumable tasks, reconcile provider usage/prices including SDK retries, and execute generated code in a disposable sandbox. Add a compact timeline and submission bundle with source hashes and human-step ledger.
