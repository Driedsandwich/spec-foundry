import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ModelContext, ModelMessageItem, TokenUsage, InputTokenDetails, OutputTokenDetails } from '@mozaik-ai/core';
import { PolicyRunner, AdmissionGate } from '../dist/policy.js';
import { Trace } from '../dist/trace.js';
import { configFromEnv } from '../dist/config.js';
import { validateFiles } from '../dist/types.js';
import { liveModels } from '../dist/models.js';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const request = () => ({ model: 'mock-fixture', context: ModelContext.create() });
const answer = () => ({ items: [ModelMessageItem.rehydrate({text:'{}'})],
  tokenUsage: new TokenUsage(10, 5, 15, new InputTokenDetails(0), new OutputTokenDetails(0)), rowResponse: {} });
async function policy(t, run, overrides = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'factory policy ')); t.after(() => rm(dir, {recursive:true,force:true}));
  const trace = new Trace(join(dir, 'trace.jsonl'), 'test', true);
  return new PolicyRunner({run, async *stream() {}}, { ...configFromEnv({FACTORY_MODE:'mock'}), ...overrides }, trace, () => undefined);
}

test('concurrency limit, rolling request window and atomic call budget', async t => {
  let active = 0, peak = 0;
  const runner = await policy(t, async () => { peak = Math.max(peak, ++active); await sleep(30); active--; return answer(); }, {concurrency:2, maxCalls:3});
  const results = await Promise.allSettled(Array.from({length:5}, () => runner.run(request())));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 3);
  assert.equal(peak, 2); assert.equal(runner.calls, 3);
  const gate = new AdmissionGate(3, 2, 80), starts = [];
  await Promise.all(Array.from({length:3}, async () => { const release = await gate.acquire(() => {}); starts.push(Date.now()); release(); }));
  assert.ok(starts[2] - starts[0] >= 75);
});

test('429 retries are bounded, non-retryable errors are not retried', async t => {
  let calls = 0;
  const runner = await policy(t, async () => { if (++calls === 1) throw Object.assign(new Error('rate limit'), {status:429}); return answer(); });
  await runner.run(request()); assert.equal(calls, 2);
  const failing = await policy(t, async () => { throw Object.assign(new Error('unavailable'), {status:503}); });
  await assert.rejects(failing.run(request()), /unavailable/); assert.equal(failing.calls, 2);
  const bad = await policy(t, async () => { throw Object.assign(new Error('invalid'), {status:400}); });
  await assert.rejects(bad.run(request()), /invalid/); assert.equal(bad.calls, 1);
});

test('USD reservations stop admission, and timeouts retain slots and stop the runner', async t => {
  let calls = 0;
  const budget = await policy(t, async () => { calls++; return answer(); }, {mode:'live', inputRate:1, outputRate:5, maxUsd:0});
  await assert.rejects(budget.run(request()), /USD budget/); assert.equal(calls, 0);
  const slow = await policy(t, async () => { await sleep(100); return answer(); }, {taskTimeoutMs:10});
  await assert.rejects(slow.run(request()), /timeout/);
  assert.equal(slow.gate.active, 1);
  await assert.rejects(slow.run(request()), /timeout/);
  await sleep(110); assert.equal(slow.gate.active, 0);
});

test('live defaults, credentials, provider and rates are validated without making calls', () => {
  assert.equal(configFromEnv({}).mode, 'mock');
  assert.throws(() => configFromEnv({FACTORY_MODE:'live'}), /GEMINI_API_KEY/);
  const env = {FACTORY_MODE:'live', GEMINI_API_KEY:'test-only', FACTORY_INPUT_USD_PER_MILLION:'1', FACTORY_OUTPUT_USD_PER_MILLION:'5'};
  assert.equal(configFromEnv(env).model, 'gemini-3.5-flash-lite');
  assert.equal(configFromEnv({...env, FACTORY_PROVIDER:'anthropic', ANTHROPIC_API_KEY:'test-only'}).model, 'claude-haiku-4-5');
  assert.throws(() => configFromEnv({FACTORY_RPM:'0'}), /FACTORY_RPM/);
  assert.throws(() => configFromEnv({FACTORY_MAX_CALLS:'1.5'}), /FACTORY_MAX_CALLS/);
});

test('artifacts cannot escape their ownership or overwrite the frozen test suite', () => {
  for (const path of ['../escape.ts', '/tmp/escape.ts', 'tests/acceptance.test.mjs', 'package.json']) {
    assert.throws(() => validateFiles({files:[{path,content:'bad'}]}, ['src/domain.ts']), /unowned/);
  }
  assert.throws(() => validateFiles({files:[]}, ['src/main.ts']), /every owned/);
});

test('registered live adapters map output caps without making provider calls', () => {
  const base = { ...configFromEnv({}), mode:'live', provider:'gemini', model:'gemini-3.5-flash-lite' };
  const gemini = liveModels(base)[0];
  const mapped = gemini.endpoint.endpointMapper.toRequest({ ...request(), model:base.model, maxOutputTokens:1234 });
  assert.equal(mapped.config.maxOutputTokens, 1234);
  const anthropic = liveModels({...base, provider:'anthropic', model:'claude-haiku-4-5'})[0];
  assert.equal(anthropic.endpoint.endpointMapper.toRequest({ ...request(), model:'claude-haiku-4-5', maxOutputTokens:1234 }).max_tokens, 1234);
  assert.throws(() => liveModels({...base, model:'made-up-model'}), /not registered/);
});
