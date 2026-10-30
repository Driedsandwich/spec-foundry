import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ModelMessageItem } from '@mozaik-ai/core';
import { runFactory } from '../dist/factory.js';
import { MockRunner } from '../dist/mock.js';
import { configFromEnv } from '../dist/config.js';
import { failedTests, validateArbitration, validateCoverage, passedAdjudicatedRun } from '../dist/arbitration.js';
import { validateTestRepair } from '../dist/validation.js';
const specFile = 'docs/prep/practice/specs/01-number-stats.md';
const spec = await readFile(specFile, 'utf8');
const quote = '{"count":4,"sum":4,"min":-2,"max":3}';
const cfg = (fault, repairs = 1) => configFromEnv({ FACTORY_MODE: 'mock', FACTORY_RPM: '1000',
  FACTORY_MOCK_FAULT: fault, FACTORY_REPAIR_ROUNDS: String(repairs) });
async function output(t) {
  const dir = await mkdtemp(join(tmpdir(), 'factory-arbitration-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
const rows = async dir => (await readFile(join(dir, '.factory/trace.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);

test('arbiter evidence and coverage reject fabricated quotes, missing and duplicate decisions', () => {
  const d = {testName:'one',verdict:'test',specQuote:quote,reason:'wrong sum',repair:'correct sum'};
  assert.deepEqual(validateArbitration({decisions:[d]},spec).decisions,[d]);
  assert.throws(() => validateArbitration({decisions:[{...d,specQuote:'invented evidence'}]},spec), /quote/);
  assert.throws(() => validateArbitration({decisions:[d,d]},spec), /duplicate/);
  assert.throws(() => validateCoverage({decisions:[d]},['one','two']), /each/);
  assert.deepEqual(failedTests('not ok 1 - one\n    not ok 2 - child\nnot ok 2 - two\n'), ['one','two']);
  const empty = '# tests 1\n# pass 0\n# fail 0\n# skipped 1\n';
  assert.equal(passedAdjudicatedRun(true,empty,['one']),false);
});

test('test repair cannot delete or weaken unrelated tests or change fixture setup', () => {
  const before = "import test from 'node:test';\ntest('wrong', () => assert.equal(1,2));\ntest('valid', () => assert.equal(1,1));";
  validateTestRepair(before,before.replace('equal(1,2)','equal(1,1)'),['wrong']);
  assert.throws(() => validateTestRepair(before,before.replace("test('valid', () => assert.equal(1,1));",''),['wrong']), /unadjudicated/);
  assert.throws(() => validateTestRepair(before,before.replace("'wrong'","'renamed'"),['wrong']), /retain/);
  assert.throws(() => validateTestRepair(before,before.replace("test('wrong'","(() => {})('wrong'"),['wrong']), /retain/);
});

test('test contradiction goes to test writer with spec evidence and leaves correct builders untouched', async t => {
  const dir = await output(t);
  const result = await runFactory(specFile,dir,cfg('test-contradiction'));
  assert.equal(result.status,'passed',result.error);
  assert.equal(result.testsPassed,true);
  assert.deepEqual(result.excludedTests,[]);
  const trace = await rows(dir);
  assert.equal(trace.filter(r => r.event === 'task.end' && r.agent.startsWith('builder')).length,2);
  assert.equal(trace.filter(r => r.event === 'task.end' && r.agent === 'arbiter').length,1);
  assert.ok(trace.some(r => r.event === 'arbitration.decision' && r.verdict === 'test' && spec.includes(r.specQuote)));
  assert.ok(trace.some(r => r.event === 'tests.refrozen'));
});

test('confirmed contradiction cannot block output at zero repair budget; npm test uses recorded exclusion', async t => {
  const dir = await output(t);
  const result = await runFactory(specFile,dir,cfg('test-permanent',0));
  assert.equal(result.status,'passed',result.error);
  assert.equal(result.excludedTests.length,1);
  const env = {...process.env}; delete env.NODE_TEST_CONTEXT;
  const done = await promisify(execFile)('npm',['test'],{cwd:dir,env});
  assert.match(done.stdout,/# fail 0/);
  assert.doesNotMatch(done.stdout,/not ok/);
  assert.match(done.stderr,/Spec-backed exclusions/);
  assert.match(await readFile(join(dir,'tests/acceptance.test.mjs'),'utf8'),/count:4,sum:5/);
});

function replay(transform) {
  return taskFor => {
    const base = new MockRunner(spec,'behavior',taskFor);
    return { async run(input) {
      const task = taskFor(input.context.id);
      const result = await base.run(input);
      const answer = JSON.parse(result.items[0].content.text);
      transform(task,answer);
      return {...result,items:[ModelMessageItem.rehydrate({text:JSON.stringify(answer)})]};
    }, async *stream() {} };
  };
}

test('mixed test and code failures exclude only contradicted case and keep real regression blocking', async t => {
  const dir = await output(t);
  const runner = replay((task,answer) => {
    if (task.role === 'test-writer') answer.files[0].content += "\ntest('wrong extra', async () => { const r = await cli(['stats'],'[3,-2,3,0]'); assert.equal(JSON.parse(r.stdout).count,99); });\n";
    if (task.role === 'arbiter') for (const d of answer.decisions) {
      if (d.testName === 'wrong extra') Object.assign(d,{verdict:'test',reason:'Spec count is 4, not 99',repair:'Expect count 4'});
    }
  });
  const result = await runFactory(specFile,dir,cfg('',0),runner);
  assert.equal(result.status,'partial'); assert.equal(result.testsPassed,false);
  assert.deepEqual(result.excludedTests.map(d => d.testName),['wrong extra']);
  assert.ok((await rows(dir)).some(r => r.event === 'arbitration.decision' && r.verdict === 'code'));
});

test('invalid arbitration never turns a real failure into success', async t => {
  const dir = await output(t);
  const result = await runFactory(specFile,dir,cfg('',0),replay((task,answer) => {
    if (task.role === 'arbiter') for (const d of answer.decisions) Object.assign(d,{verdict:'test',specQuote:'this requirement does not exist'});
  }));
  assert.equal(result.status,'partial'); assert.equal(result.testsPassed,false);
  assert.ok((await rows(dir)).some(r => r.event === 'arbitration.unresolved'));
});

test('contradictory planner invocation is excluded with evidence without rewriting correct code', async t => {
  const dir = await output(t);
  const makeRunner = taskFor => {
    const base = new MockRunner(spec,'',taskFor);
    return {async run(input) {
      const task = taskFor(input.context.id);
      const response = await base.run(input);
      let answer = JSON.parse(response.items[0].content.text);
      if (task.role === 'planner') answer.invocations.push({...answer.invocations[0],code:7});
      if (task.role === 'arbiter') answer = {decisions:failedTests(task.prompt.split('DIAGNOSTICS:\n')[1]).map(testName => ({
        testName,verdict:'test',specQuote:'Success exits 0',reason:'Planner expected exit 7 for valid input',repair:'Expect exit 0'
      }))};
      return {...response,items:[ModelMessageItem.rehydrate({text:JSON.stringify(answer)})]};
    },async *stream() {}};
  };
  const result = await runFactory(specFile,dir,cfg('',0),makeRunner);
  assert.equal(result.status,'passed',result.error);
  assert.equal(result.excludedTests[0].testName,'contract invocation 1: ["stats"]');
});

test('arbiter cannot exclude a nested parent and hide its real code regression', async t => {
  const dir = await output(t);
  const result = await runFactory(specFile,dir,cfg('',0),replay((task,answer) => {
    if (task.role === 'test-writer') answer.files[0].content = `import test from 'node:test';
import assert from 'node:assert/strict';
test('parent', async t => {
  await t.test('contradiction', () => assert.equal(4,5));
  await t.test('regression', () => assert.equal(2,3));
});
test('other', () => assert.equal(1,1));`;
    if (task.role === 'arbiter') for (const d of answer.decisions) d.verdict = 'test';
  }));
  assert.equal(result.status,'partial'); assert.equal(result.testsPassed,false);
  assert.ok((await rows(dir)).some(r => r.event === 'arbitration.rejected' && /Nested/.test(r.error)));
});
