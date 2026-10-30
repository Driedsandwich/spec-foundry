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
  const calls = [], errors = [];
  const options = { cwd, env: { FACTORY_MODE: 'mock', FACTORY_ACTOR: 'test' },
    reportError: message => errors.push(message),
    run: async (...args) => { calls.push(args); return { code: 0, signal: null }; } };
  const log = async () => (await readFile(join(cwd, 'HUMAN_STEPS.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
  return { cwd, calls, errors, options, log };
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
