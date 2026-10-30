import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { runHidden } from '../scripts/hidden.mjs';

async function setup(t) {
  const cwd = await mkdtemp(join(tmpdir(), 'hidden test '));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await writeFile(join(cwd, 'new task.md'), '# Unseen task\n');
  const calls = [], errors = [], reports = [];
  const options = { cwd, env: { FACTORY_MODE: 'mock', FACTORY_ACTOR: 'test' },
    reportError: message => errors.push(message),
    report: message => reports.push(message),
    run: async (...args) => { calls.push(args); return { code: 0, signal: null }; } };
  const log = async () => (await readFile(join(cwd, 'HUMAN_STEPS.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
  return { cwd, calls, errors, reports, options, log };
}

test('hidden forwards paths as literal arguments and appends invocation and completion', async t => {
  const { cwd, calls, options, log } = await setup(t);
  await writeFile(join(cwd, 'HUMAN_STEPS.jsonl'), '{"action":"earlier"}\n');
  assert.equal(await runHidden(['new task.md'], options), 0);
  assert.deepEqual(calls, [['npm', ['run', 'factory', '--', join(cwd, 'new task.md'), join(cwd, 'hidden/new task')],
    { cwd, env: options.env }]]);
  const rows = await log();
  assert.deepEqual(rows.map(row => row.action), ['earlier', 'hidden.invoke', 'hidden.complete']);
  assert.equal(rows[1].actor, 'test');
  assert.equal(rows[1].invocationId, rows[2].invocationId);
});

test('hidden refuses all existing output directories without invoking or modifying them', async t => {
  const { cwd, calls, options, log } = await setup(t);
  const out = join(cwd, 'hidden/new task');
  await mkdir(out, { recursive: true });
  assert.equal(await runHidden(['new task.md'], options), 1);
  assert.deepEqual(await readdir(out), []);
  await writeFile(join(out, 'sentinel'), 'preserved');
  assert.equal(await runHidden(['new task.md'], options), 1);
  assert.equal(await readFile(join(out, 'sentinel'), 'utf8'), 'preserved');
  assert.equal(calls.length, 0);
  assert.match((await log()).at(-1).error, /Refusing existing/);
});

test('hidden preserves child failure status and logs spawn failures', async t => {
  const { options, log, cwd } = await setup(t);
  options.run = async () => ({ code: 7, signal: null });
  assert.equal(await runHidden(['new task.md'], options), 7);
  assert.equal((await log()).at(-1).exitCode, 7);
  await writeFile(join(cwd, 'second.md'), '# Another task\n');
  options.run = async () => { throw new Error('mock spawn failure'); };
  assert.equal(await runHidden(['second.md'], options), 1);
  assert.match((await log()).at(-1).error, /mock spawn failure/);
});

test('hidden rejects invalid invocations and missing input before running the factory', async t => {
  const { options, calls, log } = await setup(t);
  assert.equal(await runHidden([], options), 2);
  assert.equal(await runHidden(['a.md', 'b.md'], options), 2);
  assert.equal(await runHidden(['.md'], options), 1);
  assert.equal(await runHidden(['missing.md'], options), 1);
  assert.equal(calls.length, 0);
  assert.equal((await log()).at(-1).action, 'hidden.failed');
});

test('hidden rejects a symlinked output parent', async t => {
  const { cwd, calls, options } = await setup(t);
  const target = join(cwd, 'elsewhere');
  await mkdir(target);
  await symlink(target, join(cwd, 'hidden'));
  assert.equal(await runHidden(['new task.md'], options), 1);
  assert.equal(calls.length, 0);
  assert.deepEqual(await readdir(target), []);
});

test('hidden records a terminated factory as failure', async t => {
  const { options, log } = await setup(t);
  options.run = async () => ({ code: null, signal: 'SIGTERM' });
  assert.equal(await runHidden(['new task.md'], options), 143);
  assert.equal((await log()).at(-1).signal, 'SIGTERM');
});

test('hidden CLI reports usage with exit 2 without running a factory', async () => {
  await assert.rejects(promisify(execFile)(process.execPath,
    [fileURLToPath(new URL('../scripts/hidden.mjs', import.meta.url))]), error => {
    assert.equal(error.code, 2);
    assert.match(error.stderr, /Usage: npm run hidden/);
    return true;
  });
});

test('hidden prints and preserves a trace-backed summary with per-task time, cost and logged steps', async t => {
  const { cwd, options, reports } = await setup(t);
  options.run = async (_command, args) => {
    const directory = join(args.at(-1), '.factory');
    await mkdir(directory);
    const startTime = '2026-01-01T00:00:00.000Z', endTime = '2026-01-01T00:00:02.500Z';
    const rows = [
      { event: 'run.start', startTime, mock: false },
      { event: 'task.end', taskId: 'builder-0', agent: 'builder', startTime, endTime, status: 'done', estimatedCostUsd: 0.0123 },
      { event: 'task.end', taskId: 'tester-0', agent: 'tester', startTime, endTime, status: 'failed', estimatedCostUsd: null },
      { event: 'command.end', taskId: 'tests-0', startTime, endTime, ok: true },
      { event: 'run.end', startTime, endTime, status: 'passed', buildable: true, testsPassed: true },
    ];
    await writeFile(join(directory, 'trace.jsonl'), rows.map(row => JSON.stringify(row)).join('\n') + '\n');
    await writeFile(join(directory, 'human-steps.jsonl'), JSON.stringify({ time: startTime, actor: 'operator', action: 'intervention', note: 'Reviewed | retry' }) + '\n');
    return { code: 0, signal: null };
  };
  assert.equal(await runHidden(['new task.md'], options), 0);
  const summary = await readFile(join(cwd, 'hidden/new task/.factory/hidden-summary.md'), 'utf8');
  assert.equal(reports[0], summary);
  assert.match(summary, /Final build: passed\. Generated checks: passed/);
  assert.match(summary, /Organizer hidden tests: unknown/);
  assert.match(summary, /builder-0 \| builder \| unknown \| done \| 2\.500 \| \$0\.012300/);
  assert.match(summary, /tester-0 \| tester \| unknown \| failed \| 2\.500 \| unknown/);
  assert.match(summary, /intervention \| Reviewed \\\| retry/);
  assert.match(summary, /hidden\.complete/);
});

test('hidden summarizes incomplete and malformed traces after a failed process without inventing passes', async t => {
  const { cwd, options } = await setup(t);
  options.run = async (_command, args) => {
    const directory = join(args.at(-1), '.factory');
    await mkdir(directory);
    await writeFile(join(directory, 'trace.jsonl'), [
      JSON.stringify({ event: 'task.start', taskId: 'pending-0', agent: 'planner', startTime: '2026-01-01T00:00:00Z' }),
      '{"event":"run.end",',
    ].join('\n'));
    return { code: 7, signal: null };
  };
  assert.equal(await runHidden(['new task.md'], options), 7);
  const summary = await readFile(join(cwd, 'hidden/new task/.factory/hidden-summary.md'), 'utf8');
  assert.match(summary, /Factory process exit: 7\. Recorded outcome: unknown/);
  assert.match(summary, /Final build: unknown/);
  assert.match(summary, /pending-0 \| planner \| unknown \| incomplete \| unknown \| unknown/);
  assert.match(summary, /Trace: unreadable record/);
  assert.match(summary, /Factory human-step log: not recorded/);
  assert.match(summary, /hidden\.failed/);
});

test('hidden writes an unknown-evidence summary even when the factory fails to spawn', async t => {
  const { cwd, options } = await setup(t);
  options.run = async () => { throw new Error('mock spawn failure'); };
  assert.equal(await runHidden(['new task.md'], options), 1);
  const summary = await readFile(join(cwd, 'hidden/new task/.factory/hidden-summary.md'), 'utf8');
  assert.match(summary, /Final build: unknown/);
  assert.match(summary, /Trace: not recorded/);
  assert.match(summary, /No task records/);
  assert.match(summary, /hidden\.failed/);
});

test('hidden discloses excluded assertions and run cost without claiming an unconditional generated pass', async t => {
  const { cwd, options } = await setup(t);
  options.run = async (_command, args) => {
    const directory = join(args.at(-1), '.factory');
    await mkdir(directory);
    await writeFile(join(directory, 'trace.jsonl'), JSON.stringify({
      event: 'run.end', status: 'passed', buildable: true, testsPassed: true, estimatedSpentUsd: 0.125,
      excludedTests: [{ testName: 'wrong sum', verdict: 'test', reason: 'Expected value contradicts the spec',
        specQuote: 'The sum is 4.', repair: 'Expect 4 instead of 5' }],
    }) + '\n');
    return { code: 0, signal: null };
  };
  assert.equal(await runHidden(['new task.md'], options), 0);
  const summary = await readFile(join(cwd, 'hidden/new task/.factory/hidden-summary.md'), 'utf8');
  assert.match(summary, /Generated checks after exclusions: passed/);
  assert.doesNotMatch(summary, /Generated checks: passed/);
  assert.match(summary, /Excluded generated tests: 1\. A pass applies only to remaining checks, not all original assertions/);
  assert.match(summary, /wrong sum \| Expected value contradicts the spec \| The sum is 4\./);
  assert.match(summary, /\.factory\/adjudications\.json/);
  assert.match(summary, /Estimated run cost: \$0\.125000/);
  assert.match(summary, /Organizer hidden tests: unknown/);
});
