import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

const exec = promisify(execFile);
test('npm run demo stays mock, prints the independent score, and preserves prior outputs', async t => {
  const outputs = [];
  t.after(async () => {
    for (const output of outputs) await rm(output, { recursive: true, force: true });
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    const { stdout } = await exec('npm', ['run', 'demo'], {
      env: { ...process.env, FACTORY_MODE: 'live', FACTORY_PROVIDER: 'invalid',
        FACTORY_MAX_CALLS: '0', FACTORY_MOCK_FAULT: 'permanent' },
      timeout: 60_000,
    });
    const output = stdout.match(/^Mock Number Stats demo; output: (.+)$/m)?.[1];
    assert.ok(output);
    outputs.push(output);
    assert.match(stdout, /Independent practice-suite score/);
    assert.match(stdout, /"passed": 4/);
    const result = JSON.parse(await readFile(join(output, '.factory/result.json'), 'utf8'));
    assert.equal(result.mode, 'mock');
    assert.equal(result.status, 'passed');
    assert.equal(result.estimatedSpentUsd, 0);
    const score = JSON.parse(await readFile(join(output, '.factory/practice-score-01.json'), 'utf8'));
    assert.equal(score.tests, 4);
    assert.equal(score.passed, 4);
    assert.equal(score.success, true);
  }
  assert.notEqual(outputs[0], outputs[1]);
  assert.equal(JSON.parse(await readFile(join(outputs[0], '.factory/result.json'), 'utf8')).status, 'passed');
});
