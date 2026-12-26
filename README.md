# Spec Foundry

> **Status:** built during the NTP Novi Sad AI Hackathon by JigJoy (30–31 October 2026) for the Software Factory track, but **not submitted**. Each team could enter one project; this team entered [Evidence to Pilot](https://github.com/Driedsandwich/evidence-to-pilot) (EINSTEIN track). The live runs recorded in `runs/` are real and kept as evidence.

One Markdown spec in; a small TypeScript CLI or HTTP API out. Five Mozaik agent roles plan, implement, test and arbitrate the project. A deterministic integrator builds it, runs tests and sends failures back for repair. One command runs the factory:

```sh
npm run factory -- <spec.md> <new-output-folder>
```

This is a minimal [Software Factory track](https://jigjoy.ai/tracks/software-factory) entry for developers turning a small, precise spec into an executable prototype. Five recorded Haiku practice outputs passed **18/22 independent test cases**, but all five factory runs reported partial failure because generated acceptance tests remained failing. Two later mixed-model recordings scored **0/5 and 4/4**, both with partial factory results; see the evidence below. M3 adds spec-backed arbitration and targeted prompt guidance. No hidden-task result is claimed. [Submission text](SUBMISSION.md) includes short and full form fields.

## Quick start: no credentials

Use **Node 22+** and npm. Node 22 is the tested baseline for the pinned Mozaik dependency tree. The factory and generated projects use TypeScript; generated code uses Node built-ins and Node's built-in test runner.

```sh
npm ci
npm run demo
```

**Judges: run `npm run demo` first after installation.** It builds the factory, forces mock mode on the bundled Number Stats practice spec, and prints the independent practice-suite score (**4/4** expected). Each invocation retains a fresh `out/demo-stats-*` folder with source, trace, factory result and `.factory/practice-score-01.json`. The demo ignores inherited provider credentials and `FACTORY_*` settings. It needs no credentials or network after installation and never reinstalls dependencies. This is fixture-based validation, not a live or hidden-task score.

For individual build, test, generation and inspection commands:

```sh
npm run build
npm test
npm run factory -- docs/prep/practice/specs/01-number-stats.md out/stats
printf '[3,-2,3,0]' | node out/stats/dist/main.js stats
npm run trace -- out/stats/.factory/trace.jsonl
npm run score -- 01 out/stats
```

`FACTORY_MODE` defaults to `mock`. After dependency installation, tests and mock generation need no provider or internet access. Outputs reuse the factory's installed, pinned build toolchain through an ignored `node_modules` link; the factory does not reinstall packages. The output lockfile supports a standalone `npm ci` after copying or checking out the generated project. Tests use temporary folders and no API keys; the HTTP integration tests require local loopback sockets.

```sh
npm run factory -- docs/prep/practice/specs/05-temperature-api.md out/temperature
npm run score -- 05 out/temperature
PORT=3000 node out/temperature/dist/main.js
```

Mock mode uses fixture responses through the real Mozaik runtime and the [official custom inference runner approach](https://github.com/jigjoy-ai/mozaik-examples/blob/8e063bdf198de830567721a12bb1581c95a5ae78/custom-inference-runner/src/runner.ts): `InferenceRunner`, `ModelMessageItem.rehydrate`, and a terminal `inference.output` event for streaming. It supports only the unchanged Number Stats and Temperature Converter demo specs, matched by normalized content hash. Other specs are deliberately rejected. Fixture success does not establish LLM coding ability or unseen-task performance.

## Architecture and concurrency

```mermaid
flowchart TD
  S[Markdown spec] --> P[Planner agent]
  P --> C[(Shared Mozaik RuntimeState: contract and task queue)]
  S --> T[Test writer agent: spec only]
  C --> A[Domain builder agent: src/domain.ts]
  C --> B[Interface builder agent: src/main.ts]
  T --> F[(Shared artifacts and task status)]
  A --> F
  B --> F
  F --> I[Deterministic integrator: build and tests]
  I -->|Generated test failure| J[Arbiter agent: original spec and evidence]
  J -->|Test contradicts spec| T
  J -->|Code defect or unresolved failure| C
  J -->|Record exact-name exclusions| I
  I -->|Build failure: bounded parallel repair| C
  I -->|Pass or buildable partial result| O[Output project]
  P -.-> R[Loop observer and JSONL trace]
  T -.-> R
  A -.-> R
  B -.-> R
  J -.-> R
```

The planner extracts commands, flags, routes, ports, exit codes, formats and requirements into a validated contract. It also specifies whether a CLI reads stdin, files or neither, and supplies concrete argument vectors with scratch files and expected exit codes. CLI contracts require a successful example. Then the test writer and **both builders start independent `runLoop` calls without awaiting one another**. A `work.available` semantic event causes each participant's handler to claim its task synchronously from one shared `FactoryState`. Every loop gets a fresh `ModelContext`. Actual `model.answer` events, correlated by Mozaik's `loopId`, resolve tasks; `runLoop` returns `void` and is never mistaken for a completion promise.

Agents share the contract, task statuses, artifacts, diagnostics and revision counter. Builders receive the same module boundary and current source snapshot. File ownership is enforced when artifacts are accepted. A CLI domain exports `validateArgs` and `execute`; an API domain exports `handle`. The other builder owns transport/process behavior in `main.ts`. `protocol.ts`, build configuration, dependencies and the test harness are fixed template files.

The test writer initially receives only the original spec and general black-box harness instructions, with no planner interpretation or builder source. Syntax and AST checks reject missing registrations, skipped tests and unawaited helpers. Tests use unique literal names in top-level registrations so decisions can identify individual cases. Mechanics failures return to the test writer before integration; rejected artifacts are preserved. Accepted tests are protected by a hash during execution. A separate smoke suite exercises the planner's CLI invocations, leaving stdin open for file-only commands.

When generated checks fail, a separate **arbiter agent** sees the original spec, tests, source and diagnostics. It must classify every observed failing case as `test`, `code` or `uncertain`, with an exact spec quotation, reason and repair instruction. Missing, duplicate or fabricated evidence is rejected with bounded retries. A confirmed contradiction goes to the test writer; code defects and unresolved failures go to the two builders in parallel. The test writer receives its previous tests and spec-backed correction only, never builder source. Repairs can edit only the named top-level registrations; other tests, imports and fixtures must remain unchanged. Build failures go directly to builders.

Confirmed contradictory cases are excluded by exact name immediately, including after the repair budget is exhausted. The integrator reruns all remaining checks; real code failures still block success. The original tests stay available, and `.factory/trace.jsonl` records each decision with agent/task/loop/model identity. `.factory/adjudications.json` and `result.json` list active exclusions. Generated `npm test` uses the same recorded exclusions. A successful test-writer correction removes its exclusion and runs the corrected case again. Contradictory planner examples can also be excluded with evidence. Nested suites and ambiguous names cannot be waived wholesale. An empty or entirely excluded suite is not proof of success.

The integrator is deterministic code represented by an observer participant, not another LLM. Default admission allows three simultaneous requests; a limit of one serializes requests even though loops overlap. The arbiter is conditional, so successful first-pass runs still use four inference tasks.

Offline tests require both overlapping actual Mozaik loops and multiple active mock requests. They exercise behavioral/compiler errors, malformed JSON, provider retries, timeouts and budget exhaustion. Persistent compiler failures restore the last buildable source snapshot, with failed features explicitly incomplete. Exit **0** means all active generated checks passed, possibly after explicit spec-backed exclusions; **1** means partial/failed/refused output; **2** means invalid CLI invocation. Existing non-empty output folders are refused.

## Live mode

`@mozaik-ai/core` is pinned to **4.1.0** with a committed lockfile. API names were checked against `node_modules/@mozaik-ai/core/dist/index.d.ts`; version differences are described in [the prep reference](docs/prep/mozaik_reference.md). Live mode wraps Mozaik's registered models and standard inference runner with the same limiter/trace path used by mocks.

```sh
cp .env.example .env
# Edit .env: FACTORY_MODE=live, your provider key, and both current token prices.
set -a
. ./.env
set +a
npm run factory -- path/to/new-spec.md hidden/spec-name
```

The factory does not automatically read `.env`; source it explicitly and keep it out of Git. [Mozaik's credential names](https://docs.jigjoy.ai/docs/installation) are:

| Provider setting | Default model | Credential variable |
| --- | --- | --- |
| `FACTORY_PROVIDER=gemini` (default) | `gemini-3.5-flash-lite` | `GEMINI_API_KEY` |
| `FACTORY_PROVIDER=anthropic` | `claude-haiku-4-5` | `ANTHROPIC_API_KEY` |

Set `FACTORY_MODEL` to override with a model registered for that provider in 4.1.0. Both `claude-haiku-4-5` and `claude-sonnet-5-5` are registered. To switch to Anthropic, change provider/key/prices, remove a Gemini model override, and source `.env` again:

```sh
FACTORY_MODE=live FACTORY_PROVIDER=anthropic FACTORY_MODEL=claude-haiku-4-5 \
  npm run factory -- docs/prep/practice/specs/02-sales-report.md out/live-sales-2
npm run score -- 02 out/live-sales-2
# Alternative model: FACTORY_MODEL=claude-sonnet-5-5
```

Use a model per role with the same provider, for example Haiku builders and Sonnet planning/arbitration:

```sh
export FACTORY_PROVIDER=anthropic FACTORY_MODEL=claude-haiku-4-5
export FACTORY_PLANNER_MODEL=claude-sonnet-5-5
export FACTORY_ARBITER_MODEL=claude-sonnet-5-5
# Set current numeric prices for both selected models before running:
# FACTORY_INPUT_USD_PER_MILLION / FACTORY_OUTPUT_USD_PER_MILLION (base)
# FACTORY_PLANNER_INPUT_USD_PER_MILLION / FACTORY_PLANNER_OUTPUT_USD_PER_MILLION
# FACTORY_ARBITER_INPUT_USD_PER_MILLION / FACTORY_ARBITER_OUTPUT_USD_PER_MILLION
```

Role prefixes are `PLANNER`, `ARBITER`, `TEST_WRITER`, `BUILDER_DOMAIN`, and `BUILDER_INTERFACE`. Each supports `_MODEL`, `_INPUT_USD_PER_MILLION`, and `_OUTPUT_USD_PER_MILLION`. A changed model requires both explicit role prices; otherwise the base settings are inherited. Every role shares the call/concurrency/RPM/USD limits. Admission reservations, usage accounting and trace rows use that task's model and rates. Mock mode ignores role overrides and stays offline.

The existing installed Anthropic mapper is used unchanged. Offline tests exercise all five task schemas and the SDK's request/response/error path with a local transport stub for both models. Schemas use basic object/array/string/integer types, required fields, enums and `additionalProperties: false`; numeric/string constraints are validated locally rather than sent as unsupported schema keywords. This checks serialization and parsing, not live API acceptance or model quality. Gemini HTTP 429 was reported for the rerun attempt; no successful Gemini rerun is claimed. Use Anthropic for the next live attempt and supply that model's current token rates.

| Control | Default | Meaning |
| --- | --- | --- |
| `FACTORY_MAX_CONCURRENT` | 3 | In-flight inference requests |
| `FACTORY_RPM` | 30 | Starts per rolling 60 seconds, including wrapper retries |
| `FACTORY_MAX_CALLS` | 24 | Hard cap on wrapper-to-runner attempts |
| `FACTORY_PROVIDER_RETRIES` | 1 | Additional retries for 429/5xx only |
| `FACTORY_REPAIR_ROUNDS` | 2 | Additional repair rounds; also bounds planner/test-writer/arbiter retries |
| `FACTORY_MAX_USD` | 2 | Admission stop based on spend estimates and reservations |
| `FACTORY_INPUT_USD_PER_MILLION` | required live | Current input rate; no guessed prices |
| `FACTORY_OUTPUT_USD_PER_MILLION` | required live | Current output rate |
| `FACTORY_MAX_OUTPUT_TOKENS` | 12000 | Requested cap, explicitly forwarded by the Gemini mapper fix |
| `FACTORY_TASK_TIMEOUT_MS` | 180000 | Task/attempt deadline; task time includes queue wait |
| `FACTORY_COMMAND_TIMEOUT_MS` | 30000 | Per build/test command deadline |

Admission reserves an input allowance based on UTF-8 prompt bytes plus the output-token cap before a call starts. Returned usage reconciles it; failed/unknown-usage attempts retain their allowance and show **unknown** task cost. Gemini thought tokens count toward estimated cost; cache discounts are not modeled. SDK-internal HTTP retries sit outside wrapper counters. This is a budget stop, not a guarantee of an invoice ceiling. A timeout stops further admission; unresolved requests retain their slots until they settle. Mozaik has no public cancellation signal. The CLI saves its result and exits, ending pending local SDK work; provider-side work or charges may continue.

Cloud telemetry is disabled; traces stay local. The “telemetry disabled” warning is expected. Build/test subprocesses receive a small environment without provider keys. Generated code still runs with normal filesystem permissions: this is not a sandbox.

## Mock sample output and recovery

**Recorded mock run on 30 October 2026; synthetic usage, $0 provider cost:**

```json
{
  "mode": "mock",
  "status": "passed",
  "buildable": true,
  "testsPassed": true,
  "repairRounds": 0,
  "providerCalls": 4,
  "peakRequests": 3,
  "estimatedSpentUsd": 0
}
```

For `[3,-2,3,0]`, the CLI prints `{"count":4,"sum":4,"min":-2,"max":3}`. Separate prep suites passed **4/4** for Number Stats and **3/3** for Temperature Converter. These fixture-based results are neither live nor hidden-task scores. `providerCalls` counts runner attempts; in mock mode none reach a provider.

```sh
FACTORY_MOCK_FAULT=behavior npm run factory -- docs/prep/practice/specs/01-number-stats.md out/recovery
npm run trace -- out/recovery/.factory/trace.jsonl
```

This injects an incorrect sum, which tests detect before a parallel repair. Other faults are `type`, `permanent`, `malformed`, `provider`, `test-contradiction` and `test-permanent`. The last two demonstrate test-writer repair and persistent spec-backed exclusions. `permanent` intentionally ends with exit 1 and a buildable partial project. Mock repair answers are predetermined; detection, routing, builds and rollback are real.

Historical pre-M3 mock evidence is included in [examples/mock-recovery.trace.jsonl](examples/mock-recovery.trace.jsonl). `npm run trace -- examples/mock-recovery.trace.jsonl` shows six tasks, four overlapping pairs and the failed-then-passing test commands. That older recording repaired the defect in one round, with peak concurrency three; current behavioral repair also adds an arbiter task.

## Recorded Haiku practice results before M3

These are existing live recordings using `claude-haiku-4-5`, not runs performed by M3. Cost is the trace estimate at the recorded rates; elapsed time is factory wall time. Independent practice counts are test cases, not complete-spec pass rates.

| Spec | Recording | Independent passed / total | Factory result | Estimated USD | Seconds |
| --- | --- | ---: | --- | ---: | ---: |
| 02 Sales Report | [live-sales-2-haiku](runs/live-sales-2-haiku) | 5 / 5 | partial | 0.124435 | 119.603 |
| 03 Config Merge | [live3-03-haiku](runs/live3-03-haiku) | 3 / 5 | partial | 0.284585 | 248.628 |
| 04 Stock Ledger | [live3-04-haiku](runs/live3-04-haiku) | 4 / 5 | partial | 0.140914 | 96.423 |
| 06 Task Pages | [live3-06-haiku](runs/live3-06-haiku) | 3 / 4 | partial | 0.190770 | 241.794 |
| 07 Versioned KV | [live3-07-haiku](runs/live3-07-haiku) | 3 / 3 | partial | 0.126087 | 176.331 |

Total: **18/22 cases; 2/5 complete practice suites**. All five generated acceptance suites remained failing after the old builder-only repair loop. This is not a hidden-task score. Original outputs and evidence remain unchanged.

M3 replayed 03 and 04 in temporary copies, reproducing 3/5 and 4/5. The defects were prototype-key loss, an invented path restriction, and partial numeric-regexp matching that broke error precedence. The 06 HTTP replay was blocked by `listen EPERM`; running the same test bodies through a direct domain adapter reproduced 3/4, including wrong classification of valid JSON null/arrays. That adapter result does **not** validate HTTP transport. Reusable planner/builder/test-writer guidance now covers those distinctions, native whitespace/length semantics and atomic persistence. See [the practice analysis](docs/m3-practice-analysis.md) for evidence and additional probes. New-generation improvement remains unmeasured.

## Recorded mixed-model practice results

These existing live recordings use `claude-sonnet-5-5` for planning and `claude-haiku-4-5` for test writing and both builders. They were inspected for the submission text, not regenerated.

| Spec | Recording | Independent passed / total | Factory result | Recorded limitation |
| --- | --- | ---: | --- | --- |
| 03 Config Merge | [live5-03-mixed](runs/live5-03-mixed) | 0 / 5 | partial | Test writer returned malformed JSON on all three attempts; no valid test artifact was accepted. |
| 06 Task Pages | [live5-06-mixed](runs/live5-06-mixed) | 4 / 4 | partial | Generated test commands timed out in all three rounds. Three Sonnet arbiter tasks completed, but generated acceptance did not pass. |

Each folder contains `.factory/result.json`, `.factory/practice-score-*.json` and `.factory/trace.jsonl`. Both results record peak request concurrency **3**. In `live5-06-mixed`, the initial test-writer and both builder loops overlap for **4.180 seconds**; subsequent builder repair loops also overlap. The independent 4/4 score does not turn the factory's partial result into a pass. These two observations do not establish a general improvement from mixed models or arbitration.

## Real live run 1: failed, preserved as evidence

[runs/live-1](runs/live-1) is the real `gemini-3.5-flash-lite` Sales Report output, not a mock. Its recorded trace spans **22.134 seconds** (about 23 seconds), with eight runner attempts, two exhausted builder repair rounds and an estimated **$0.0260918** at the recorded rates. The build passed, generated acceptance failed, and the independent practice score was **0/5**. The original sources, contract, state, trace, human-step log and score are unchanged.

All five independent failures reproduce in a temporary copy:

| Practice case | Observed failure |
| --- | --- |
| Aggregation, filtering, ties and physical lines | Exit 2 `USAGE`; expected successful output |
| Empty input and value boundaries | Exit 2 `USAGE`; expected successful output |
| Invalid physical line and no partial results | Exit 2 `USAGE`; expected exit 3 `INVALID_RECORD` |
| Usage precedence, missing and directory inputs | Invalid-invocation checks pass; missing-file check returns 2 instead of 4 `IO_ERROR` |
| ASCII tie order and maximum filter | Exit 2 `USAGE`; expected successful output |

The parser checked argument counts of 2 or 4, omitting the command token: valid calls have 3 or 5 tokens. Separately, every generated test read properties from an unawaited Promise, so all five failed with `undefined` assertions. The old integrator froze those invalid tests and spent both repair rounds on builders. File-only transport also waited for stdin, and the domain added an unsupported rejection of negative zero; the main argument bug masked those defects.

`test/live-recording.test.mjs` replays the saved artifacts through the factory with predetermined mock repair answers. It verifies test-writer recovery before freezing, meaningful subsequent builder diagnostics, preserved assertions, file-only execution with stdin open, negative zero, and **5/5 practice tests after replay repair**. That 5/5 result is an offline regression result, **not a second live run**. It proves failure detection and routing, not that a model will produce the same repairs.

## Traces, practice scores and human steps

Each accepted run writes `.factory/trace.jsonl`, `result.json`, the input spec, contract, shared-state summary and invocation log. Configuration/inference failures after folder creation still write a trace and result. Refusing an existing folder leaves it untouched. Tasks record run/task/agent/loop IDs, start/end time, model, usage and estimated cost. Provider attempts add retry/reservation data and failed-call `httpStatus` plus a bounded, sanitized `errorBody` when the SDK supplies one, including wrapped causes. Credentials and authorization fields are redacted. Local commands add bounded diagnostics and exit status.

```sh
npm run trace -- out/stats/.factory/trace.jsonl
npm run score -- docs/prep/practice/specs/01-number-stats.md out/stats
# score accepts all eight spec paths, names, or IDs 01..08
```

The trace script prints task tables and pairwise loop overlap. The scorer builds the output and supplies `SUT_COMMAND`/`SUT_CWD` to the **unchanged** prep tests, writing `.factory/practice-score-XX.json`. Empty, skipped or partially passing suites cannot count as success. The factory itself never reads prep acceptance tests.

Invocations and scores are logged in each output's `.factory/human-steps.jsonl`; `FACTORY_ACTOR` identifies automation. The trace conservatively counts each invocation as one external step. Log every human fix, retry decision, nudge or submission too:

```sh
npm run human -- HUMAN_STEPS.jsonl "Fixed factory prompt after run X; did not edit generated source"
```

For hidden tasks:

```sh
npm run hidden -- path/to/unseen-spec.md
```

This writes `hidden/unseen-spec/`, prints and saves a README-ready `.factory/hidden-summary.md`, appends the invocation and outcome to root `HUMAN_STEPS.jsonl`, and retains the factory's per-output human-step log. The summary includes the final build and active generated checks, exclusions, task models/time/cost, total cost estimate and logged human/automation steps. Organizer test results remain explicitly unknown. Failure summaries retain missing/unknown evidence rather than inventing success. It uses the same mode/provider environment variables; unseen specs need live mode. Existing output folders are refused, including empty ones. To rerun the same hidden spec, preserve the prior folder under a distinct archive name and log that human action before invoking again. The command does not push or submit. Review and push the generated files and `.factory` evidence yourself. Fix the factory between attempts and never hand-edit generated source. Generated outputs have their own lockfile and rebuild independently with `npm ci && npm test`.

## Limitations

The two-module split suits small programs. There is no arbitrary dependency installation, external-service provisioning, automatic submission or crash resume. Large specs may exceed context/output budgets. Self-written tests, planner examples and the arbiter can misinterpret requirements; exact quotation checks establish provenance, not semantic correctness. Independent organizer tests establish hidden-task success. Excluding a contradictory case reduces coverage until corrected; exclusions are never counted as passed original assertions. Artifact checks catch specific harness mistakes, not every possible test defect. Builders cannot edit tests. Live arbiter calls are recorded in `runs/live5-06-mixed`, but successful live arbitration recovery, general mixed-model improvement, rate behavior and billing accuracy remain unverified. Full instruction isolation and execution sandboxing are outside this minimal version.

## M3 offline validation

`npm run build` passed. `npm test` ran **46 tests: 45 passed, 1 failed, 0 skipped**. The required HTTP mock integration test could not complete because loopback binding was denied (`listen EPERM`); it was not weakened or skipped. The eight arbitration regressions, role pricing/model tests, hidden-summary tests and saved CLI recording replay passed. No fresh live generation was performed.

## Submission and demo verification

The submission/demo changes were checked on Node **22.22.3**, consistent with `engines.node: ">=22"` in both package manifests. An isolated local clone, with the uncommitted demo changes applied and no `node_modules` or `dist`, passed `npm ci --offline --no-audit --no-fund` using cached packages, then the documented `npm run demo`. The build and independent Number Stats suite passed **4/4**. This verifies installation from the lockfile and the demo; remote repository access and an uncached network install were not tested.

`npm test` ran **47 tests: 46 passed, 1 failed, 0 skipped**. The new demo regression passed, including repeated invocations and inherited live/fault settings. The HTTP mock integration test remains blocked by denied loopback binding (`listen EPERM`), also confirmed by a direct bind check. Its assertions remain unchanged; the complete suite is not claimed to pass. No provider calls were made for this verification.

## Scope of work

The application code, mock fixtures, scripts and tests were written during the NTP Novi Sad AI Hackathon on **30 October 2026**, after the event began. The repository's only pre-event content was **`docs/prep/`**, containing research notes and practice material prepared before the event. Those files were read and used without modification. Existing libraries and documented Mozaik APIs were used. See [NEXT_STEPS.md](NEXT_STEPS.md).

## License

[MIT License](LICENSE). The short passages quoted from other projects in `docs/prep/mozaik_reference.md` remain their authors’ work and are not covered.
