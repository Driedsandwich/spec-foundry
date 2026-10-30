# Spec Foundry

One Markdown spec in; a small TypeScript CLI or HTTP API out. Four Mozaik agents plan, implement and test the project. A deterministic integrator builds it, runs tests and sends failures back for repair. One command runs the factory:

```sh
npm run factory -- <spec.md> <new-output-folder>
```

This is a minimal [Software Factory track](https://jigjoy.ai/tracks/software-factory) entry for developers turning a small, precise spec into an executable prototype. **Live generation has not been run or validated with a provider.** All results below are explicitly mock results.

## Quick start: no credentials

Use **Node 22+** and npm. Node 22 is the tested baseline for the pinned Mozaik dependency tree. The factory and generated projects use TypeScript; generated code uses Node built-ins and Node's built-in test runner.

```sh
npm ci
npm run build
npm test
npm run factory -- docs/prep/practice/specs/01-number-stats.md out/stats
printf '[3,-2,3,0]' | node out/stats/dist/main.js stats
npm run trace -- out/stats/.factory/trace.jsonl
npm run score -- 01 out/stats
```

`FACTORY_MODE` defaults to `mock`. After dependency installation, `npm test` works offline. Mock outputs install pinned build dependencies from npm's local cache using `npm ci --offline`. Tests use temporary folders and no API keys; allow roughly two minutes depending on the machine.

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
  F --> I[Deterministic integrator: build and frozen tests]
  I -->|Failure diagnostics, bounded repair| C
  I -->|Pass or buildable partial result| O[Output project]
  P -.-> R[Loop observer and JSONL trace]
  T -.-> R
  A -.-> R
  B -.-> R
```

The planner extracts commands, flags, routes, ports, exit codes, formats and requirements into a validated contract. Then the test writer and **both builders start independent `runLoop` calls without awaiting one another**. A `work.available` semantic event causes each participant's handler to claim its task synchronously from one shared `FactoryState`. Every loop gets a fresh `ModelContext`. Actual `model.answer` events, correlated by Mozaik's `loopId`, resolve tasks; `runLoop` returns `void` and is never mistaken for a completion promise.

Agents share the contract, task statuses, artifacts, diagnostics and revision counter. Builders receive the same module boundary and current source snapshot. File ownership is enforced when artifacts are accepted. A CLI domain exports `validateArgs` and `execute`; an API domain exports `handle`. The other builder owns transport/process behavior in `main.ts`. `protocol.ts`, build configuration, dependencies and the test harness are fixed template files.

The test writer receives only the original spec and general black-box harness instructions, with no planner interpretation or builder source. Its valid test artifact is frozen before integration and checked by hash after tests. Format/syntax recovery still uses only its own test and the spec. Builders receive observed build/test failures and updated source snapshots on repair rounds; both repair loops run concurrently again. The integrator is deterministic code represented by an observer participant, not an extra LLM. Default admission allows three simultaneous requests; a limit of one serializes requests even though loops overlap.

Offline tests require both overlapping actual Mozaik loops and multiple active mock requests. They exercise behavioral/compiler errors, malformed JSON, provider retries, timeouts and budget exhaustion. Persistent compiler failures restore the last buildable source snapshot, with failed features explicitly incomplete. Exit **0** means generated tests passed; **1** means partial/failed/refused output; **2** means invalid CLI invocation. Existing non-empty output folders are refused.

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

Set `FACTORY_MODEL` to override with a model registered for that provider in 4.1.0. To switch to Anthropic, change provider/key/prices, remove a Gemini model override, and source `.env` again. Registration does not prove account availability. No live results are claimed.

| Control | Default | Meaning |
| --- | --- | --- |
| `FACTORY_MAX_CONCURRENT` | 3 | In-flight inference requests |
| `FACTORY_RPM` | 30 | Starts per rolling 60 seconds, including wrapper retries |
| `FACTORY_MAX_CALLS` | 24 | Hard cap on wrapper-to-runner attempts |
| `FACTORY_PROVIDER_RETRIES` | 1 | Additional retries for 429/5xx only |
| `FACTORY_REPAIR_ROUNDS` | 2 | Additional builder rounds; also bounds planner/test-format retries |
| `FACTORY_MAX_USD` | 2 | Admission stop based on spend estimates and reservations |
| `FACTORY_INPUT_USD_PER_MILLION` | required live | Current input rate; no guessed prices |
| `FACTORY_OUTPUT_USD_PER_MILLION` | required live | Current output rate |
| `FACTORY_MAX_OUTPUT_TOKENS` | 12000 | Requested cap, explicitly forwarded by the Gemini mapper fix |
| `FACTORY_TASK_TIMEOUT_MS` | 180000 | Task/attempt deadline; task time includes queue wait |
| `FACTORY_COMMAND_TIMEOUT_MS` | 30000 | Build/test deadline; install has a 60-second deadline |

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

This injects an incorrect sum, which tests detect before a parallel repair. Other faults are `type`, `permanent`, `malformed` and `provider`. `permanent` intentionally ends with exit 1 and a buildable partial project. Mock repair answers are predetermined; detection, routing, builds and rollback are real.

Recorded evidence is included in [examples/mock-recovery.trace.jsonl](examples/mock-recovery.trace.jsonl). `npm run trace -- examples/mock-recovery.trace.jsonl` shows six tasks, four overlapping pairs and the failed-then-passing test commands. The recorded run repaired the defect in one round, with peak concurrency three.

## Traces, practice scores and human steps

Each accepted run writes `.factory/trace.jsonl`, `result.json`, the input spec, contract, shared-state summary and invocation log. Configuration/inference failures after folder creation still write a trace and result. Refusing an existing folder leaves it untouched. Tasks record run/task/agent/loop IDs, start/end time, model, usage and estimated cost. Provider attempts add retry/reservation data; local commands add bounded diagnostics and exit status.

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

For hidden tasks, run into a fresh `hidden/<spec-name>/` folder and push its generated files plus `.factory` evidence. Fix the factory between attempts, record the intervention and choose a fresh folder. Never hand-edit generated source. Generated outputs have their own lockfile and rebuild independently with `npm ci && npm test`.

## Limitations

The two-module split suits small programs. There is no arbitrary dependency installation, external-service provisioning, automatic submission or crash resume. Large specs may exceed context/output budgets. Self-written tests can miss requirements; independent organizer tests establish hidden-task success. Builder repair cannot weaken frozen tests. Live response quality, schema acceptance, rate behavior and cost accuracy remain unverified. Full instruction isolation and execution sandboxing are outside this minimal version.

## Scope of work

The application code, mock fixtures, scripts and tests were written during the NTP Novi Sad AI Hackathon on **30 October 2026**, after the event began. The repository's only pre-event content was **`docs/prep/`**, containing research notes and practice material prepared before the event. Those files were read and used without modification. Existing libraries and documented Mozaik APIs were used. See [NEXT_STEPS.md](NEXT_STEPS.md).
