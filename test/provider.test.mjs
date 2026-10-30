import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ModelContext, UserMessageItem } from '@mozaik-ai/core';
import { ApiError } from '@google/genai';
import { liveModels, liveRunner } from '../dist/models.js';
import { PolicyRunner } from '../dist/policy.js';
import { Trace, errorMessage, providerErrorDetails } from '../dist/trace.js';
import { configFromEnv } from '../dist/config.js';
import { taskSchema } from '../dist/team.js';

const base = { ...configFromEnv({}), mode: 'live', provider: 'anthropic', model: 'claude-haiku-4-5' };
const input = (model, role = 'builder-domain') => ({ model, context: ModelContext.create().addContextItem(UserMessageItem.create('Return the requested JSON.')),
  maxOutputTokens: 321, streaming: false,
  structuredOutput: taskSchema(role) });

test('registered Claude models preserve every task schema through the installed mapper', () => {
  const checkSchema = schema => {
    if (schema.type === 'object') {
      assert.equal(schema.additionalProperties, false);
      assert.deepEqual(schema.required.toSorted(), Object.keys(schema.properties).toSorted());
      for (const child of Object.values(schema.properties)) checkSchema(child);
    }
    if (schema.items) checkSchema(schema.items);
    for (const key of ['minimum', 'maximum', 'minItems', 'maxItems', 'minLength', 'maxLength', 'pattern']) assert.equal(schema[key], undefined);
  };
  for (const model of ['claude-haiku-4-5', 'claude-sonnet-5-5']) {
    const selected = liveModels({ ...base, model })[0];
    assert.equal(selected.specification.provider, 'anthropic');
    assert.equal(selected.specification.supportsStructuredOutput, true);
    for (const role of ['planner', 'test-writer', 'builder-domain', 'builder-interface', 'arbiter']) {
      const request = input(model, role);
      const mapped = selected.endpoint.endpointMapper.toRequest(request);
      assert.equal(mapped.max_tokens, 321);
      assert.deepEqual(mapped.output_config, { format: { type: 'json_schema', schema: request.structuredOutput.schema } });
      checkSchema(mapped.output_config.format.schema);
      assert.equal(mapped.tools, undefined);
      assert.equal(mapped.messages[0].role, 'user');
    }
  }
  assert.equal(taskSchema('planner').schema.properties.invocations.items.properties.code.type, 'integer');
});

test('Anthropic SDK and standard runner handle a 400 and both Claude success responses without network', async t => {
  // Registered endpoints cache their SDK client (and its fetch function), so
  // use one transport stub for both failure and success round trips.
  const seen = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const body = JSON.parse(options.body);
    seen.push(body.model);
    assert.equal(body.output_config.format.type, 'json_schema');
    assert.equal(body.output_config.format.schema.additionalProperties, false);
    assert.equal(body.max_tokens, 321);
    if (seen.length === 1) return new Response(JSON.stringify({ type: 'error',
      error: { type: 'invalid_request_error', message: 'Invalid schema at files.items' } }),
    { status: 400, headers: { 'content-type': 'application/json' } });
    return new Response(JSON.stringify({ id: 'msg_test', type: 'message', role: 'assistant', model: body.model,
      content: [{ type: 'text', text: '{"files":[{"path":"src/domain.ts","content":"export {};"}]}' }],
      stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 17, output_tokens: 11 } }),
      { status: 200, headers: { 'content-type': 'application/json' } });
  });
  // A fake credential exists only for this local transport stub.
  const prior = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = 'test-only-provider-key';
  t.after(() => { if (prior === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = prior; });
  await assert.rejects(liveRunner(base).run(input(base.model)), error => {
    const details = providerErrorDetails(error);
    assert.equal(details.httpStatus, 400);
    assert.match(details.errorBody, /Invalid schema at files.items/);
    assert.doesNotMatch(details.errorBody, /test-only-provider-key/);
    return true;
  });
  assert.equal(globalThis.fetch.mock.callCount(), 1);
  for (const model of ['claude-haiku-4-5', 'claude-sonnet-5-5']) {
    const output = await liveRunner({ ...base, model }).run(input(model));
    assert.equal(output.items.length, 1);
    assert.deepEqual(JSON.parse(output.items[0].content.text), { files: [{ path: 'src/domain.ts', content: 'export {};' }] });
    assert.equal(output.tokenUsage.inputTokens, 17);
    assert.equal(output.tokenUsage.outputTokens, 11);
    assert.equal(output.tokenUsage.totalTokens, 28);
    assert.equal(output.rowResponse.model, model);
  }
  assert.deepEqual(seen, ['claude-haiku-4-5', 'claude-haiku-4-5', 'claude-sonnet-5-5']);
  assert.equal(globalThis.fetch.mock.callCount(), 3);
});

test('HTTP diagnostics traverse cyclic causes and redact credential fields and values', t => {
  const prior = process.env.FACTORY_TEST_SECRET;
  process.env.FACTORY_TEST_SECRET = 'example-private-value';
  t.after(() => { if (prior === undefined) delete process.env.FACTORY_TEST_SECRET; else process.env.FACTORY_TEST_SECRET = prior; });
  const cause = Object.assign(new Error('failed'), { status: 429, error: {
    message: 'example-private-value; Authorization: Bearer another-private-value',
    api_key: 'not-in-environment', nested: { password: 'another-secret' },
  } });
  const error = new Error('wrapped example-private-value', { cause });
  cause.cause = error;
  const details = providerErrorDetails(error);
  assert.equal(details.httpStatus, 429);
  assert.match(details.errorBody, /\[redacted\]/);
  for (const secret of ['example-private-value', 'another-private-value', 'not-in-environment', 'another-secret']) {
    assert.ok(!details.errorBody.includes(secret));
  }
  assert.equal(errorMessage(error), 'wrapped [redacted]');
  assert.equal(providerErrorDetails({ status: '503', body: 'x'.repeat(10_000) }).errorBody.length, 4000);
  assert.deepEqual(providerErrorDetails(new Error('local failure')), { httpStatus: null, errorBody: null });
});

test('wrapped retryable HTTP errors stay bounded and write HTTP status and sanitized body per attempt', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'factory-provider-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const status of [400, 429, 503]) {
    const path = join(dir, `${status}.jsonl`);
    const runner = new PolicyRunner({ async run() {
      throw new Error('provider failed', { cause: { status, error: { type: 'provider_error', message: 'Request rejected', token: 'must-not-appear' } } });
    }, async *stream() {} }, { ...configFromEnv({}), retries: 1 }, new Trace(path, 'provider-test', true), () => undefined);
    await assert.rejects(runner.run(input('mock-fixture')), /provider failed/);
    assert.equal(runner.calls, status === 400 ? 1 : 2);
    const raw = await readFile(path, 'utf8');
    assert.ok(!raw.includes('must-not-appear'));
    const rows = raw.trim().split('\n').map(JSON.parse);
    assert.equal(rows.length, runner.calls);
    assert.ok(rows.every(row => row.httpStatus === status && row.errorBody.includes('Request rejected')));
    assert.equal(runner.gate.active, 0);
  }
});

test('wrapped Google ApiError retains its sanitized JSON message as the HTTP body', () => {
  const cause = new ApiError({ status: 429, message: JSON.stringify({ error: {
    code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded', api_key: 'private key with spaces',
  } }) });
  const details = providerErrorDetails(new Error('outer wrapper', { cause }));
  assert.equal(details.httpStatus, 429);
  assert.deepEqual(JSON.parse(details.errorBody), { error: {
    code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded', api_key: '[redacted]',
  } });
  assert.equal(providerErrorDetails({ status: 503, message: 'Service unavailable' }).errorBody, 'Service unavailable');
  assert.equal(providerErrorDetails({ status: 503, message: 'wrapper', cause: { status: 503, body: 'explicit body' } }).errorBody, 'explicit body');
  assert.deepEqual(providerErrorDetails(new Error('local message')), { httpStatus: null, errorBody: null });
});
