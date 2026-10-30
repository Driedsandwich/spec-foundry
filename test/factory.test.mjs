import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { runFactory } from '../dist/factory.js';
import { configFromEnv } from '../dist/config.js';
import { analyzeTrace } from '../scripts/trace.mjs';

const exec = promisify(execFile);
const spec = resolve('docs/prep/practice/specs/01-number-stats.md');
const cfg = (fault = '', repairs = '2') => configFromEnv({ FACTORY_MODE: 'mock', FACTORY_MOCK_FAULT: fault,
  FACTORY_REPAIR_ROUNDS: repairs, FACTORY_RPM: '1000' });
async function output(t) {
  const path = await mkdtemp(join(tmpdir(), 'factory test '));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}
const readJson = async file => JSON.parse(await readFile(file, 'utf8'));
const readTrace = async out => (await readFile(join(out, '.factory/trace.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
const pair = (row, a, b) => [row.left, row.right].some(x => x.startsWith(a)) &&
  [row.left, row.right].some(x => x.startsWith(b));

test('offline mock: real Mozaik loops overlap, tasks share contract, output passes independent practice tests', async t => {
  const out = await output(t);
  const result = await runFactory(spec, out, cfg());
  assert.equal(result.status, 'passed'); assert.ok(result.peakRequests >= 2);
  assert.equal(result.providerCalls, 4); assert.equal(result.estimatedSpentUsd, 0);
  const rows = await readTrace(out);
  const { tasks, overlaps } = analyzeTrace(rows);
  assert.equal(tasks.length, 4); assert.equal(new Set(tasks.map(r => r.loopId)).size, 4);
  assert.ok(overlaps.some(r => pair(r, 'test-writer', 'builder-')));
  assert.ok(overlaps.some(r => pair(r, 'builder-domain', 'builder-interface')));
  assert.ok(rows.filter(r => r.event === 'provider.attempt').every(r => r.loopId && r.usage.totalTokens === 200));
  assert.equal((await readJson(join(out, '.factory/state.json'))).revision, 4);
  assert.equal((await readJson(join(out, '.factory/contract.json'))).kind, 'cli');
  const graded = await exec(process.execPath, ['scripts/score.mjs', '01', out], { cwd: process.cwd() });
  assert.match(graded.stdout, /"passed": 4/);
  await assert.rejects(runFactory(spec, out, cfg()), /new or empty/);
});

test('behavior regression triggers bounded parallel repair without changing tests', async t => {
  const out = await output(t);
  const result = await runFactory(spec, out, cfg('behavior'));
  assert.equal(result.status, 'passed'); assert.equal(result.repairRounds, 1);
  const rows = await readTrace(out);
  assert.ok(rows.some(r => r.event === 'command.end' && r.taskId === 'tests-0' && !r.ok));
  assert.ok(rows.some(r => r.event === 'repair.requested'));
  assert.equal(rows.filter(r => r.event === 'task.end' && r.agent === 'test-writer').length, 1);
  assert.equal(await readFile(join(out, 'tests/acceptance.test.mjs'), 'utf8'),
    await readFile('fixtures/mock/number-stats/acceptance.test.mjs', 'utf8'));
  assert.ok(analyzeTrace(rows).overlaps.some(r => pair(r, 'builder-domain-1', 'builder-interface-1')));
});

test('type error is detected and repaired', async t => {
  const out = await output(t);
  const result = await runFactory(spec, out, cfg('type'));
  assert.equal(result.status, 'passed'); assert.equal(result.repairRounds, 1);
  assert.ok((await readTrace(out)).some(r => r.taskId === 'build-0' && r.ok === false));
});

test('permanent compiler failure exhausts retries and restores a buildable partial output', async t => {
  const out = await output(t);
  const result = await runFactory(spec, out, cfg('permanent', '1'));
  assert.equal(result.status, 'partial'); assert.equal(result.buildable, true);
  assert.equal(result.testsPassed, false); assert.equal(result.repairRounds, 1);
  assert.match(await readFile(join(out, 'src/domain.ts'), 'utf8'), /NOT_IMPLEMENTED/);
  await exec('npm', ['run', 'build'], { cwd: out });
});

test('malformed planner JSON recovers; exhausted budget is a recorded task failure', async t => {
  const malformed = await output(t);
  assert.equal((await runFactory(spec, malformed, cfg('malformed'))).status, 'passed');
  const limited = await output(t);
  const result = await runFactory(spec, limited, { ...cfg('', '0'), maxCalls: 0 });
  assert.equal(result.status, 'partial'); assert.equal(result.providerCalls, 0);
  assert.equal(result.buildable, true); assert.match(result.error, /budget exhausted/);
  assert.ok((await readTrace(limited)).some(r => r.event === 'task.end' && r.status === 'failed'));
});

test('HTTP mock pipeline passes the independent temperature API practice suite', async t => {
  const out = await output(t);
  const result = await runFactory('docs/prep/practice/specs/05-temperature-api.md', out, cfg());
  assert.equal(result.status, 'passed');
  const graded = await exec(process.execPath, ['scripts/score.mjs', '05', out]);
  assert.match(graded.stdout, /"success": true/);
  assert.match(graded.stdout, /"passed": [1-9]/);
});

test('mock refuses an unseen spec instead of claiming fixture success', async t => {
  const out = await output(t);
  const result = await runFactory('docs/prep/practice/specs/02-sales-report.md', out, cfg('', '0'));
  assert.equal(result.status, 'partial'); assert.equal(result.buildable, true);
  assert.match(result.error, /Mock supports only/);
});
