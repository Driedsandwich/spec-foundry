# NTP Novi Sad AI Hackathon submission

> **Not submitted.** Draft form text prepared during the event. The team submitted Evidence to Pilot (EINSTEIN track) instead; this file is kept as a record.

Paste one version per field; copy only the text inside its block. Counts include spaces and internal newlines, but exclude headings and code fences. Short versions are at most 300 characters; full versions are at most 1,500. The track is selected at submission. Command fields are supporting text if the form has no separate command fields.

## Project name

### Short (12 characters)

```text
Spec Foundry
```

### Full (12 characters)

```text
Spec Foundry
```

## Repository

### Short (45 characters)

```text
https://github.com/Driedsandwich/spec-foundry
```

### Full (45 characters)

```text
https://github.com/Driedsandwich/spec-foundry
```

## Description

### Short (277 characters)

```text
Spec Foundry turns Markdown specs into small TypeScript CLIs or HTTP APIs using Mozaik agents, build/test checks and bounded repair. runs/live5-06-mixed scored 4/4 independent practice cases but remained partial after generated-test timeouts. No hidden-task success is claimed.
```

### Full (1301 characters)

```text
Spec Foundry is a Software Factory entry that turns one Markdown spec into a small TypeScript CLI or HTTP API. Mozaik 4.1.0 coordinates a planner, a spec-only test writer, two builders and a conditional arbiter. A deterministic integrator builds and tests artifacts, routes failures for bounded repair and preserves traces and partial results.

Recorded live evidence is mixed. Five Haiku outputs passed 18/22 independent practice cases: runs/live-sales-2-haiku (5/5), runs/live3-03-haiku (3/5), runs/live3-04-haiku (4/5), runs/live3-06-haiku (3/4) and runs/live3-07-haiku (3/3). All five factory results were partial. The earlier Gemini output, runs/live-1, scored 0/5 and was partial. Later mixed-model runs scored 0/5 in runs/live5-03-mixed and 4/4 in runs/live5-06-mixed; both were partial. The former exhausted malformed test-writer responses; the latter recorded live arbiter calls but generated-test commands timed out.

These are independent practice-suite scores, not hidden-task results or proof of general improvement. Each run folder preserves .factory/result.json, practice-score files and trace.jsonl. After npm ci, judges can run npm run demo without credentials: it uses the bundled Number Stats fixtures and prints an independent score. Mock results do not measure live model quality.
```

## How the agents run concurrently

### Short (258 characters)

```text
After planning, the test writer and two builders run separate Mozaik loops with shared state and distinct file ownership. runs/live5-06-mixed records all three overlapping for 4.180 seconds and peak request concurrency 3. The arbiter runs later, on failures.
```

### Full (1338 characters)

```text
After the planner validates a shared contract, the factory enqueues the test writer, domain builder and interface builder together using Promise.allSettled. Each agent synchronously claims its task from shared FactoryState on work.available, creates a fresh ModelContext and starts an independent Mozaik runLoop. Completion is tracked through model.answer events correlated by loopId. The test writer gets the original spec without builder source; builders share the contract and own src/domain.ts and src/main.ts separately. Shared state holds tasks, artifacts, diagnostics and revisions.

The default limiter admits three inference requests concurrently. The integrator then builds and tests the output. On generated-test failure, the conditional arbiter classifies evidence against the spec; repairs can enqueue both builders in parallel. Five roles exist, but they do not all run simultaneously.

In runs/live5-06-mixed/.factory/trace.jsonl, the initial test-writer loop starts at 12:22:20.457Z and both builders at 12:22:20.458Z on 2026-10-30. The first builder finishes at 12:22:24.638Z, establishing 4.180 seconds of three-way overlap. Its result.json records peakRequests: 3, and both later builder repair pairs overlap. This live run still ended partial. Inspect it with npm run trace -- runs/live5-06-mixed/.factory/trace.jsonl.
```

## Track (select at submission)

### Short (16 characters)

```text
Software Factory
```

### Full (16 characters)

```text
Software Factory
```

## First judge command (mock)

### Short (12 characters)

```text
npm run demo
```

### Full (458 characters)

```text
npm run demo

Prerequisites: Node.js 22+ and npm ci from the repository root. The command builds the factory, forces mock mode on docs/prep/practice/specs/01-number-stats.md, then runs the separate practice scorer. It prints the independent Number Stats score and keeps artifacts in a new out/demo-stats-* folder on each invocation. No provider credentials or network are needed after installation. The fixture-based score is not evidence of live generation.
```

## Live command

### Short (158 characters)

```text
FACTORY_MODE=live FACTORY_PROVIDER=anthropic FACTORY_MODEL=claude-haiku-4-5 npm run factory -- docs/prep/practice/specs/02-sales-report.md out/live-sales-demo
```

### Full (766 characters)

```text
FACTORY_MODE=live FACTORY_PROVIDER=anthropic FACTORY_MODEL=claude-haiku-4-5 npm run factory -- docs/prep/practice/specs/02-sales-report.md out/live-sales-demo

Requires Node.js 22+, installed dependencies, ANTHROPIC_API_KEY and explicit current FACTORY_INPUT_USD_PER_MILLION / FACTORY_OUTPUT_USD_PER_MILLION values in the environment. Use a new output folder. The factory does not load .env automatically; README.md documents configuration and optional role overrides. Provider requests can incur charges.

After generation, score with npm run score -- 02 out/live-sales-demo. The existing Haiku Sales Report recording is runs/live-sales-2-haiku (5/5 independent cases, partial factory result). This command is an invocation example, not a claim of another live run.
```

## Preparation notes (do not paste)

The repository URL matches the configured Git remote. Judge access has not been verified offline; confirm public readability or the required judge access before submission. The live command needs the credentials and prices listed in its full version. No new provider run was made while preparing this text.

Evidence: project identity and track are recorded in package.json and README.md; orchestration is implemented in src/factory.ts and src/team.ts; request limits are in src/config.ts and src/policy.ts. Live outcome claims above come from the named runs/ folders, not from mock replays. The independent suites are bundled in docs/prep/practice/tests/ and run by scripts/score.mjs.

