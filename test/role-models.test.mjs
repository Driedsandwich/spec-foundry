import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ModelContext, ModelMessageItem, TokenUsage, InputTokenDetails, OutputTokenDetails } from '@mozaik-ai/core';
import { configFromEnv, modelRoles, roleConfig } from '../dist/config.js';
import { liveModels } from '../dist/models.js';
import { PolicyRunner } from '../dist/policy.js';
import { Trace } from '../dist/trace.js';

const env = {
  FACTORY_MODE: 'live', FACTORY_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'test-only',
  FACTORY_INPUT_USD_PER_MILLION: '1', FACTORY_OUTPUT_USD_PER_MILLION: '1',
};
const selectedEnv = {
  ...env, FACTORY_PLANNER_MODEL: 'claude-sonnet-5-5',
  FACTORY_PLANNER_INPUT_USD_PER_MILLION: '2', FACTORY_PLANNER_OUTPUT_USD_PER_MILLION: '4',
};

test('every role can select a model and explicit prices while other roles inherit the base', () => {
  for (const role of modelRoles) {
    const prefix = `FACTORY_${role.replaceAll('-', '_').toUpperCase()}`;
    const config = configFromEnv({ ...env, [`${prefix}_MODEL`]: 'claude-sonnet-5-5',
      [`${prefix}_INPUT_USD_PER_MILLION`]: '2', [`${prefix}_OUTPUT_USD_PER_MILLION`]: '4' });
    assert.deepEqual(roleConfig(config, role), { model: 'claude-sonnet-5-5', inputRate: 2, outputRate: 4 });
    for (const other of modelRoles.filter(value => value !== role)) {
      assert.deepEqual(roleConfig(config, other), { model: 'claude-haiku-4-5', inputRate: 1, outputRate: 1 });
    }
  }
  assert.deepEqual(roleConfig(configFromEnv({ ...env, FACTORY_ARBITER_MODEL: 'claude-haiku-4-5' }), 'arbiter'),
    { model: 'claude-haiku-4-5', inputRate: 1, outputRate: 1 });
});

test('different live models require both finite positive role prices, including programmatic config', () => {
  for (const missing of ['FACTORY_PLANNER_INPUT_USD_PER_MILLION', 'FACTORY_PLANNER_OUTPUT_USD_PER_MILLION']) {
    const incomplete = { ...selectedEnv };
    delete incomplete[missing];
    assert.throws(() => configFromEnv(incomplete), /explicit.*Rate.*planner/);
  }
  for (const value of ['', '0', '-1', 'NaN', 'Infinity']) {
    assert.throws(() => configFromEnv({ ...selectedEnv, FACTORY_PLANNER_INPUT_USD_PER_MILLION: value }), /FACTORY_PLANNER_INPUT/);
  }
  assert.throws(() => configFromEnv({ ...env, FACTORY_PLANNER_MODEL: '  ' }), /must not be empty/);
  const config = { ...configFromEnv(env), roleModels: { planner: { model: 'claude-sonnet-5-5' } } };
  assert.throws(() => roleConfig(config, 'planner'), /explicit inputRate/);
  assert.throws(() => liveModels(config), /explicit inputRate/);
});

test('mock role selection always stays offline and has zero cost', () => {
  const config = configFromEnv({ ...selectedEnv, FACTORY_MODE: 'mock' });
  assert.equal(config.model, 'mock-fixture');
  for (const role of modelRoles) {
    assert.deepEqual(roleConfig({ ...config, roleModels: { [role]: { model: 'live-model', inputRate: 2, outputRate: 4 } } }, role),
      { model: 'mock-fixture', inputRate: 0, outputRate: 0 });
  }
});

test('live registry includes unique role selections and rejects unavailable or cross-provider models offline', () => {
  const config = configFromEnv({ ...selectedEnv, FACTORY_ARBITER_MODEL: 'claude-sonnet-5-5',
    FACTORY_ARBITER_INPUT_USD_PER_MILLION: '2', FACTORY_ARBITER_OUTPUT_USD_PER_MILLION: '4' });
  const models = liveModels(config);
  assert.deepEqual(models.map(model => model.specification.name), ['claude-haiku-4-5', 'claude-sonnet-5-5']);
  assert.ok(models.every(model => model.specification.provider === 'anthropic'));
  for (const model of ['made-up-model', 'gemini-3.5-flash-lite']) {
    assert.throws(() => liveModels({ ...config, roleModels: { planner: { model, inputRate: 2, outputRate: 4 } } }), /not registered/);
  }
});

test('role prices control budget admission and actual usage accounting with the shared limiter', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'factory-role-models-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  let calls = 0;
  const inner = { async run() {
    calls++;
    return { items: [ModelMessageItem.rehydrate({ text: '{}' })], rowResponse: {},
      tokenUsage: new TokenUsage(10, 5, 15, new InputTokenDetails(0), new OutputTokenDetails(0)) };
  }, async *stream() {} };
  const config = { ...configFromEnv(selectedEnv), maxOutputTokens: 1000, maxUsd: 0.003 };
  const context = ModelContext.create();
  const task = { id: 'planner-1', role: 'planner', status: 'running', round: 0, prompt: '' };
  const input = { model: roleConfig(config, 'planner').model, context };
  const path = join(dir, 'trace.jsonl');
  const blocked = new PolicyRunner(inner, config, new Trace(path, 'blocked', true), () => task);
  await assert.rejects(blocked.run(input), /USD budget exhausted before admission/);
  assert.equal(calls, 0);
  assert.equal(blocked.gate.active, 0);
  const runner = new PolicyRunner(inner, { ...config, maxUsd: 1 }, new Trace(path, 'allowed', true), () => task);
  await runner.run(input);
  const expectedCost = (10 * 2 + 5 * 4) / 1e6;
  assert.equal(calls, 1);
  assert.equal(runner.calls, 1);
  assert.equal(runner.spentUsd, expectedCost);
  assert.equal(runner.costs.get(context.id).usd, expectedCost);
  assert.equal(runner.reservedUsd, 0);
  assert.equal(runner.gate.active, 0);
  const event = JSON.parse((await readFile(path, 'utf8')).trim());
  assert.equal(event.agent, 'planner');
  assert.equal(event.model, 'claude-sonnet-5-5');
  assert.equal(event.estimatedCostUsd, expectedCost);
  assert.equal(event.reservedCostUsd, (Buffer.byteLength(JSON.stringify(context.getItems())) * 2 + 1000 * 4) / 1e6);
});
