# Next steps

## What works

M3 adds a separate Mozaik arbiter to the existing planner, spec-only test writer and two concurrent builders. On generated test failures, the arbiter classifies each failing case against the original spec, quoting exact evidence. Confirmed contradictions return to the test writer; real code defects and unresolved failures return to builders. Both builders still run concurrently and coordinate through shared state. Confirmed contradictory cases cannot veto the output: exact-name exclusions are recorded and the remaining checks are rerun, even at the repair limit. Original test source is retained. Unrelated tests cannot be changed by a test repair, nested suites cannot be waived wholesale, and an empty suite is not success.

Every role can select a model through configuration. Different live models require explicit input/output prices, and their task-specific prices apply to reservations and accounting under the shared limiter. The hidden command prints and saves `.factory/hidden-summary.md` with generated-check outcomes, exclusions, task models/time/cost, total estimated cost and logged steps. Organizer acceptance remains unknown until independently tested.

Mozaik stays pinned to 4.1.0 with the existing lockfile. Dependencies and recorded runs were not changed. Builds reuse installed dependencies. No provider calls, downloads, commits or submissions were made for M3.

## Live evidence and offline verification

The five recorded Haiku outputs passed **18/22 independent cases, or 2/5 complete practice suites**: Sales Report 5/5, Config Merge 3/5, Stock Ledger 4/5, Task Pages 3/4, Versioned KV 3/3. Their factory results were all partial because generated acceptance checks remained failing. Recorded per-spec costs range from $0.124435 to $0.284585. These results predate M3 and are not a measured improvement from arbitration. See the [README results table](README.md#recorded-haiku-practice-results-before-m3).

Scratch replays reproduced Config Merge 3/5 and Stock Ledger 4/5. The Task Pages HTTP replay could not bind a loopback socket (`listen EPERM`); a direct domain adapter running the unchanged test bodies reproduced 3/4, which does not verify HTTP transport. Prompt guidance now addresses prototype-key handling, path identity versus path syntax, full-token numeric validation, error precedence, JSON syntax versus shape, native string semantics and atomic persistence. [The analysis](docs/m3-practice-analysis.md) separates independent scores, domain probes and source findings.

Mock mode still supports only the unchanged Number Stats and Temperature Converter fixtures. Repairs and arbiter answers are predetermined, token usage is synthetic, and provider cost is zero. Mozaik coordination, builds, runtime tests, evidence validation, repair routing, exclusions and rollback are real. Offline SDK tests verify the five role schemas and multiple registered models; they do not establish live API behavior or coding quality.

M3 verification: `npm run build` passed. `npm test` ran **46 tests: 45 passed, 1 failed, 0 skipped**; the HTTP mock integration test was the sole failure because loopback binding was denied (`listen EPERM`). The HTTP integration check remains mandatory and is not skipped or weakened when socket access is unavailable. Independent review found and closed two test-handling defects: a repair replacing a test registration with a no-op, and a parent-test exclusion hiding a nested code regression.

## Run live

Use Node 22+ and the installed dependencies. Copy `.env.example` to `.env`, choose live mode and provider, set the provider credential and current token prices, then source it explicitly:

```sh
set -a
. ./.env
set +a
npm run factory -- docs/prep/practice/specs/03-config-merge.md out/config-merge-m3
npm run trace -- out/config-merge-m3/.factory/trace.jsonl
npm run score -- 03 out/config-merge-m3
npm run hidden -- path/to/unseen-spec.md
```

For Haiku builders with Sonnet planning/arbitration, set `FACTORY_PROVIDER=anthropic`, `FACTORY_MODEL=claude-haiku-4-5`, `FACTORY_PLANNER_MODEL=claude-sonnet-5-5`, and `FACTORY_ARBITER_MODEL=claude-sonnet-5-5`. Set base prices and both `FACTORY_PLANNER_*_USD_PER_MILLION` and `FACTORY_ARBITER_*_USD_PER_MILLION` prices. All roles use the same provider. Gemini remains the default provider with `gemini-3.5-flash-lite` and `GEMINI_API_KEY`; Anthropic uses `ANTHROPIC_API_KEY`. Credentials stay outside Git.

The default 24-call/$2 admission limits are shared across roles and retries. Budget estimates include conservative reservations; they are not invoice ceilings. Inspect arbitration decisions, active exclusions and unknown task costs before relying on a result. Exit 0 means active generated checks passed, not organizer acceptance.

Log human fixes, retry decisions and submission actions using `npm run human -- HUMAN_STEPS.jsonl "description"`. The hidden summary snapshots invocation-scoped wrapper records and the output's human-step log; unscoped later root notes remain in the root log. Fix the factory between attempts, never its generated source. Preserve and log prior hidden output before rerunning the same spec. The command does not commit, push or submit.

## Next three improvements, by scoring impact

1. **Measure fresh live generation and arbitration on all eight practice specs (hidden task: 35; autonomy: 15).** Start with 03, 04 and 06, compare independent scores and adjudicated exclusions, and retain every run. Compare all-Haiku with Sonnet planner/arbiter using explicit budgets. M3's improved pass rate is still unmeasured.
2. **Restore coverage lost to exclusions and close demonstrated semantic gaps (hidden task: 35; architecture: 25).** Use live evidence to refine test corrections, contract interpretation, persistence and error precedence. Audit arbiter quotations for semantic relevance; exact matching alone cannot prove a verdict correct.
3. **Rehearse the complete hidden-task workflow (transparency: 15; README: 10).** Run an unseen spec within the time window, inspect the final summary, log every human intervention and preserve output/evidence for manual submission. Test in an environment that permits the required loopback HTTP checks. Execution containment and SDK-internal retry accounting remain limitations.
