import test from 'node:test';
import assert from 'node:assert/strict';
import { testArtifactIssues, passedTestRun } from '../dist/validation.js';
import { validateContract } from '../dist/types.js';
import { fileCliMain, moduleBoundary } from '../dist/templates.js';

test('test artifacts reject unawaited helpers, empty suites and skipped assertions before freezing', () => {
  const prefix = "import test from 'node:test'; import {cli as run, api} from './helpers.mjs';";
  assert.match(testArtifactIssues(prefix + "test('bad', () => { const r = run([]); });").join('\n'), /returns a Promise/);
  assert.match(testArtifactIssues("import * as h from './helpers.mjs';" +
    "import {test} from 'node:test'; test('bad', () => h.cli([]));").join('\n'), /returns a Promise/);
  assert.deepEqual(testArtifactIssues(prefix + "test('valid', async () => { const r = await run([]); });"), []);
  assert.match(testArtifactIssues('// no tests').join('\n'), /No executable/);
  assert.match(testArtifactIssues(prefix + "test.skip('skip', () => {});").join('\n'), /not allowed/);
  assert.match(testArtifactIssues(prefix + "test('skip', {skip:true}, () => {});").join('\n'), /not allowed/);
  assert.match(testArtifactIssues(prefix + "test('bad', () => { const r = api({}); });").join('\n'), /returns a Promise/);
});

test('passing integration needs actual passing, non-skipped and non-cancelled TAP totals', () => {
  const counts = '# tests 2\n# pass 2\n# fail 0\n# skipped 0\n# todo 0\n# cancelled 0\n';
  assert.equal(passedTestRun(true, counts), true);
  assert.equal(passedTestRun(false, counts), false);
  assert.equal(passedTestRun(true, ''), false);
  for (const label of ['skipped', 'todo', 'cancelled', 'fail']) {
    assert.equal(passedTestRun(true, counts.replace(`# ${label} 0`, `# ${label} 1`)), false);
  }
});

test('CLI contracts need real argv examples and safe scratch paths; file-only transport never consumes stdin', () => {
  const contract = { kind:'cli', name:'example', commands:[], flags:[], routes:[], ports:[], exitCodes:[],
    formats:[], requirements:[], inputMode:'files',
    invocations:[{args:['read','--file','data'],input:'',files:[{path:'data',content:'1'}],code:0}] };
  assert.deepEqual(validateContract(contract), contract);
  assert.throws(() => validateContract({...contract, invocations:[]}), /successful invocation/);
  assert.throws(() => validateContract({...contract, inputMode:'auto'}), /inputMode/);
  for (const path of ['../escape', '/absolute', 'dir/../escape', '.']) {
    assert.throws(() => validateContract({...contract,
      invocations:[{...contract.invocations[0],files:[{path,content:''}]}]}), /Invalid contract invocation/);
  }
  assert.doesNotMatch(fileCliMain, /process\.stdin/);
  assert.match(moduleBoundary('cli','files'), /NEVER reads or waits for stdin/);
  assert.match(moduleBoundary('cli','stdin'), /collects UTF-8 stdin/);
});
