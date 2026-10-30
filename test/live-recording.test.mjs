import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { ModelMessageItem, SemanticEvent, TokenUsage, InputTokenDetails, OutputTokenDetails } from '@mozaik-ai/core';
import { configFromEnv } from '../dist/config.js';
import { failedTests } from '../dist/arbitration.js';
import { runFactory } from '../dist/factory.js';
import { fileCliMain } from '../dist/templates.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const recorded = join(root, 'runs/live-1');
const exec = promisify(execFile);
const json = async path => JSON.parse(await readFile(path, 'utf8'));

// All compilation/scoring takes place in copies. Include the original evidence
// in this fingerprint so a regression cannot quietly rewrite its own baseline.
async function fingerprint(dir) {
  const files = {};
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (['node_modules', 'dist'].includes(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      for (const [name, digest] of Object.entries(await fingerprint(path))) files[`${entry.name}/${name}`] = digest;
    } else files[entry.name] = createHash('sha256').update(await readFile(path)).digest('hex');
  }
  return files;
}

async function command(exe, args, cwd, scratch) {
  const env = Object.fromEntries(['PATH', 'SystemRoot', 'TEMP', 'TMP', 'LANG', 'TZ']
    .filter(key => process.env[key]).map(key => [key, process.env[key]]));
  // Do not inherit NODE_TEST_CONTEXT: it would suppress nested test execution.
  env.TMPDIR = scratch;
  try {
    const result = await exec(exe, args, { cwd, env, timeout: 30_000, maxBuffer: 1_000_000 });
    return { code: 0, ...result };
  } catch (error) {
    if (typeof error.code !== 'number') throw error;
    return { code: error.code, stdout: error.stdout, stderr: error.stderr };
  }
}

test('saved live-1 failure is reproduced and predetermined mock replay repairs test mechanics before builders', async t => {
  const before = await fingerprint(recorded);
  const scratch = await mkdtemp(join(tmpdir(), 'factory live recording '));
  t.after(async () => {
    try { assert.deepEqual(await fingerprint(recorded), before, 'Recorded sources and evidence must remain untouched'); }
    finally { await rm(scratch, { recursive: true, force: true }); }
  });
  const copy = join(scratch, 'original-copy');
  await cp(recorded, copy, { recursive: true, filter: path => !['node_modules', 'dist'].includes(basename(path)) });
  await symlink(join(root, 'node_modules'), join(copy, 'node_modules'), 'junction');

  const scoreCommand = [join(root, 'scripts/score.mjs'), '02', copy];
  const originalScore = await command(process.execPath, scoreCommand, root, scratch);
  assert.equal(originalScore.code, 1, originalScore.stdout + originalScore.stderr);
  const failedScore = await json(join(copy, '.factory/practice-score-02.json'));
  assert.equal(failedScore.buildPassed, true);
  assert.equal(failedScore.tests, 5);
  assert.equal(failedScore.passed, 0);
  assert.equal(failedScore.failed, 5);
  assert.equal(failedScore.success, false);

  const originalTests = await command(process.execPath,
    ['--test', '--test-reporter=tap', 'tests/acceptance.test.mjs'], copy, scratch);
  assert.equal(originalTests.code, 1);
  assert.match(originalTests.stdout, /undefined !== [024]/);
  assert.match(originalTests.stdout, /# fail 5/);

  const contract = await json(join(recorded, '.factory/contract.json'));
  contract.inputMode = 'files';
  const files = [{ path: 'data.jsonl', content: '{"sku":"A","qty":1}\n' }];
  contract.invocations = [
    { args: ['report', '--input', 'data.jsonl'], input: '', files, code: 0 },
    { args: ['report', '--input', 'data.jsonl', '--min-total', '1'], input: '', files, code: 0 },
    { args: ['report', '--min-total', '1', '--input', 'data.jsonl'], input: '', files, code: 0 },
    { args: ['report', '--input'], input: '', files: [], code: 2 },
  ];
  const originalDomain = await readFile(join(recorded, 'src/domain.ts'), 'utf8');
  const originalMain = await readFile(join(recorded, 'src/main.ts'), 'utf8');
  const originalAcceptance = await readFile(join(recorded, 'tests/acceptance.test.mjs'), 'utf8');
  const repairedDomain = originalDomain
    .replace('args.length !== 2 && args.length !== 4', 'args.length !== 3 && args.length !== 5')
    .replace(' || Object.is(qty, -0)', '');
  const repairedAcceptance = originalAcceptance
    .replaceAll(', () => {', ', async () => {')
    .replaceAll('const res = cli(', 'const res = await cli(')
    .replace("test('successful execution with valid jsonl', async () => {", "test('successful execution with valid jsonl', async t => {")
    .replace("  const filePath = path.join(tmpDir, 'sales.jsonl');",
      "  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));\n  const filePath = path.join(tmpDir, 'sales.jsonl');")
    .replace('  fs.rmSync(tmpDir, { recursive: true, force: true });\n', '');
  const assertions = source => source.split('\n').filter(line => line.trim().startsWith('assert.'));
  assert.deepEqual(assertions(repairedAcceptance), assertions(originalAcceptance));

  const tasks = [];
  // These are predetermined fixture answers, not another live attempt and not
  // evidence that a provider will make the same repairs.
  const makeRunner = taskFor => ({
    async run(input) {
      const task = taskFor(input.context.id);
      assert.ok(task);
      tasks.push({ role: task.role, round: task.round, prompt: task.prompt });
      let answer = contract;
      if (task.role === 'arbiter') {
        answer = { decisions: failedTests(task.prompt.split('DIAGNOSTICS:\n')[1] ?? '').map(testName => ({
          testName, verdict: 'code', specQuote: 'report --input PATH [--min-total N]',
          reason: 'The parser rejects valid command token counts.', repair: 'Count the command token and repair domain argument validation.'
        })) };
      } else if (task.role !== 'planner') {
        const path = task.role === 'test-writer' ? 'tests/acceptance.test.mjs' :
          task.role === 'builder-domain' ? 'src/domain.ts' : 'src/main.ts';
        const content = task.role === 'test-writer' ? (task.round ? repairedAcceptance : originalAcceptance) :
          task.role === 'builder-domain' ? (task.round ? repairedDomain : originalDomain) :
            (task.round ? fileCliMain : originalMain);
        answer = { files: [{ path, content }] };
      }
      return { items: [ModelMessageItem.rehydrate({ text: JSON.stringify(answer) })],
        tokenUsage: new TokenUsage(100, 100, 200, new InputTokenDetails(0), new OutputTokenDetails(0)),
        rowResponse: { mock: true, recording: 'live-1', predeterminedRepair: true } };
    },
    async *stream(input) { yield SemanticEvent.create('inference.output', input.model, await this.run(input)); },
  });
  const out = join(scratch, 'mock-replay');
  const config = configFromEnv({ FACTORY_MODE: 'mock', FACTORY_RPM: '1000', FACTORY_REPAIR_ROUNDS: '1' });
  const result = await runFactory(join(recorded, '.factory/spec.md'), out, config, makeRunner);
  assert.equal(result.status, 'passed', result.error);
  assert.equal(result.mode, 'mock');
  assert.equal(result.estimatedSpentUsd, 0);
  assert.equal(result.repairRounds, 1);
  assert.deepEqual(tasks.filter(task => task.role === 'test-writer').map(task => task.round), [0, 1]);
  const testRepair = tasks.find(task => task.role === 'test-writer' && task.round === 1);
  assert.match(testRepair.prompt, /returns a Promise/);
  assert.ok(!testRepair.prompt.includes(originalDomain), 'Test writer must not receive implementation code');

  const trace = (await readFile(join(out, '.factory/trace.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
  const rejected = trace.findIndex(row => row.event === 'tests.rejected');
  const testRepaired = trace.findIndex(row => row.event === 'task.end' && row.taskId.startsWith('test-writer-1'));
  const frozen = trace.findIndex(row => row.event === 'tests.frozen');
  const builderRepair = trace.findIndex(row => row.event === 'repair.requested');
  assert.ok(rejected >= 0 && rejected < testRepaired && testRepaired < frozen && frozen < builderRepair);
  const diagnostics = trace[builderRepair].diagnostics;
  assert.match(diagnostics, /USAGE/);
  assert.doesNotMatch(diagnostics, /undefined !==/);
  assert.equal(await readFile(join(out, '.factory/rejected-test-0.mjs'), 'utf8'), originalAcceptance);
  assert.equal(await readFile(join(out, 'tests/acceptance.test.mjs'), 'utf8'), repairedAcceptance);

  const replayScore = await command(process.execPath,
    [join(root, 'scripts/score.mjs'), '02', out], root, scratch);
  assert.equal(replayScore.code, 0, replayScore.stdout + replayScore.stderr);
  const passedScore = await json(join(out, '.factory/practice-score-02.json'));
  assert.equal(passedScore.mode, 'mock');
  assert.equal(passedScore.tests, 5);
  assert.equal(passedScore.passed, 5);
  assert.equal(passedScore.success, true);
  await writeFile(join(out, 'negative-zero.jsonl'), '{"sku":"ZERO","qty":-0}\n');
  const zero = await command(process.execPath, ['dist/main.js', 'report', '--input', 'negative-zero.jsonl'], out, scratch);
  assert.equal(zero.code, 0);
  assert.deepEqual(JSON.parse(zero.stdout), { rows: [{ sku: 'ZERO', total: 0 }], records: 1 });
});
