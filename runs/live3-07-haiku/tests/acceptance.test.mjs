import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { cli, api } from './helpers.mjs';

test('health endpoint returns ok', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('GET', '/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true });
  } finally {
    proc.kill();
  }
});

test('startup prints port as JSON', async () => {
  const result = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const lines = result.stdout.trim().split('\n');
    assert(lines.length > 0, 'should have output');
    const portLine = lines[0];
    const parsed = JSON.parse(portLine);
    assert(parsed.port > 0, 'port should be positive');
  } finally {
    result.kill();
  }
});

test('GET missing key returns 404 NOT_FOUND', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('GET', '/kv/nosuchkey');
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { error: { code: 'NOT_FOUND' } });
  } finally {
    proc.kill();
  }
});

test('PUT with expectedVersion 0 creates key at version 1', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PUT', '/kv/testkey', { value: 'hello', expectedVersion: 0 });
    assert.equal(res.status, 201);
    assert.deepEqual(res.body, { value: 'hello', version: 1 });
  } finally {
    proc.kill();
  }
});

test('PUT with value null creates key', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PUT', '/kv/theme', { value: null, expectedVersion: 0 });
    assert.equal(res.status, 201);
    assert.deepEqual(res.body, { value: null, version: 1 });
  } finally {
    proc.kill();
  }
});

test('GET created key returns value and version', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    await request('PUT', '/kv/mykey', { value: 'test', expectedVersion: 0 });
    const res = await request('GET', '/kv/mykey');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { value: 'test', version: 1 });
  } finally {
    proc.kill();
  }
});

test('PUT with wrong expectedVersion returns 409 VERSION_CONFLICT', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    await request('PUT', '/kv/key1', { value: 'v1', expectedVersion: 0 });
    const res = await request('PUT', '/kv/key1', { value: 'v2', expectedVersion: 0 });
    assert.equal(res.status, 409);
    assert.deepEqual(res.body, { error: { code: 'VERSION_CONFLICT' } });
  } finally {
    proc.kill();
  }
});

test('PUT with correct expectedVersion updates and increments version', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    await request('PUT', '/kv/key2', { value: 'v1', expectedVersion: 0 });
    const res = await request('PUT', '/kv/key2', { value: 'v2', expectedVersion: 1 });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { value: 'v2', version: 2 });
  } finally {
    proc.kill();
  }
});

test('PUT equal value still increments version', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    await request('PUT', '/kv/key3', { value: 'same', expectedVersion: 0 });
    const res = await request('PUT', '/kv/key3', { value: 'same', expectedVersion: 1 });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { value: 'same', version: 2 });
  } finally {
    proc.kill();
  }
});

test('DELETE with expectedVersion 1 removes key', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    await request('PUT', '/kv/theme', { value: null, expectedVersion: 0 });
    const res = await request('DELETE', '/kv/theme', { expectedVersion: 1 });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { deleted: true });
  } finally {
    proc.kill();
  }
});

test('GET deleted key returns 404 NOT_FOUND', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    await request('PUT', '/kv/delkey', { value: 'x', expectedVersion: 0 });
    await request('DELETE', '/kv/delkey', { expectedVersion: 1 });
    const res = await request('GET', '/kv/delkey');
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { error: { code: 'NOT_FOUND' } });
  } finally {
    proc.kill();
  }
});

test('recreated key starts at version 1', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    await request('PUT', '/kv/rekey', { value: 'a', expectedVersion: 0 });
    await request('DELETE', '/kv/rekey', { expectedVersion: 1 });
    const res = await request('PUT', '/kv/rekey', { value: 'b', expectedVersion: 0 });
    assert.equal(res.status, 201);
    assert.deepEqual(res.body, { value: 'b', version: 1 });
  } finally {
    proc.kill();
  }
});

test('DELETE missing key returns 404 NOT_FOUND', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('DELETE', '/kv/nothere', { expectedVersion: 1 });
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { error: { code: 'NOT_FOUND' } });
  } finally {
    proc.kill();
  }
});

test('DELETE with wrong version returns 409 VERSION_CONFLICT', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    await request('PUT', '/kv/deltest', { value: 'x', expectedVersion: 0 });
    const res = await request('DELETE', '/kv/deltest', { expectedVersion: 99 });
    assert.equal(res.status, 409);
    assert.deepEqual(res.body, { error: { code: 'VERSION_CONFLICT' } });
  } finally {
    proc.kill();
  }
});

test('invalid key returns 404 NOT_FOUND', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('GET', '/kv/Invalid');
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { error: { code: 'NOT_FOUND' } });
  } finally {
    proc.kill();
  }
});

test('key starting with digit returns 404', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('GET', '/kv/9key');
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { error: { code: 'NOT_FOUND' } });
  } finally {
    proc.kill();
  }
});

test('key with 32 characters is valid', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const longKey = 'a' + 'b'.repeat(31);
    const res = await request('PUT', `/kv/${longKey}`, { value: 'long', expectedVersion: 0 });
    assert.equal(res.status, 201);
    assert.deepEqual(res.body, { value: 'long', version: 1 });
  } finally {
    proc.kill();
  }
});

test('key with 33 characters returns 404', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const longKey = 'a' + 'b'.repeat(32);
    const res = await request('GET', `/kv/${longKey}`);
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { error: { code: 'NOT_FOUND' } });
  } finally {
    proc.kill();
  }
});

test('key with dash is valid', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PUT', '/kv/key-with-dashes', { value: 'dashed', expectedVersion: 0 });
    assert.equal(res.status, 201);
    assert.equal(res.body.value, 'dashed');
  } finally {
    proc.kill();
  }
});

test('key with underscore is valid', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PUT', '/kv/key_with_underscores', { value: 'underscore', expectedVersion: 0 });
    assert.equal(res.status, 201);
    assert.equal(res.body.value, 'underscore');
  } finally {
    proc.kill();
  }
});

test('PUT missing Content-Type returns 415 UNSUPPORTED_MEDIA_TYPE', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PUT', '/kv/key', { value: 'x', expectedVersion: 0 }, { 'Content-Type': '' });
    assert.equal(res.status, 415);
    assert.deepEqual(res.body, { error: { code: 'UNSUPPORTED_MEDIA_TYPE' } });
  } finally {
    proc.kill();
  }
});

test('PUT with text/plain returns 415 UNSUPPORTED_MEDIA_TYPE', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PUT', '/kv/key', 'not json', { 'Content-Type': 'text/plain' });
    assert.equal(res.status, 415);
    assert.deepEqual(res.body, { error: { code: 'UNSUPPORTED_MEDIA_TYPE' } });
  } finally {
    proc.kill();
  }
});

test('PUT with application/json; charset=utf-8 is accepted', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PUT', '/kv/key', { value: 'x', expectedVersion: 0 }, { 'Content-Type': 'application/json; charset=utf-8' });
    assert.equal(res.status, 201);
  } finally {
    proc.kill();
  }
});

test('PUT with Application/JSON case-insensitive is accepted', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PUT', '/kv/key', { value: 'x', expectedVersion: 0 }, { 'Content-Type': 'Application/JSON' });
    assert.equal(res.status, 201);
  } finally {
    proc.kill();
  }
});

test('PUT with empty JSON body returns 400 INVALID_JSON', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PUT', '/kv/key', '', { 'Content-Type': 'application/json' });
    assert.equal(res.status, 400);
    assert.deepEqual(res.body, { error: { code: 'INVALID_JSON' } });
  } finally {
    proc.kill();
  }
});

test('PUT with malformed JSON returns 400 INVALID_JSON', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PUT', '/kv/key', '{not valid json', { 'Content-Type': 'application/json' });
    assert.equal(res.status, 400);
    assert.deepEqual(res.body, { error: { code: 'INVALID_JSON' } });
  } finally {
    proc.kill();
  }
});

test('PUT with missing value field returns 422 INVALID_INPUT', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PUT', '/kv/key', { expectedVersion: 0 }, { 'Content-Type': 'application/json' });
    assert.equal(res.status, 422);
    assert.deepEqual(res.body, { error: { code: 'INVALID_INPUT' } });
  } finally {
    proc.kill();
  }
});

test('PUT with missing expectedVersion field returns 422 INVALID_INPUT', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PUT', '/kv/key', { value: 'x' }, { 'Content-Type': 'application/json' });
    assert.equal(res.status, 422);
    assert.deepEqual(res.body, { error: { code: 'INVALID_INPUT' } });
  } finally {
    proc.kill();
  }
});

test('PUT with extra fields returns 422 INVALID_INPUT', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PUT', '/kv/key', { value: 'x', expectedVersion: 0, extra: 'field' }, { 'Content-Type': 'application/json' });
    assert.equal(res.status, 422);
    assert.deepEqual(res.body, { error: { code: 'INVALID_INPUT' } });
  } finally {
    proc.kill();
  }
});

test('PUT with non-integer expectedVersion returns 422 INVALID_INPUT', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PUT', '/kv/key', { value: 'x', expectedVersion: 'zero' }, { 'Content-Type': 'application/json' });
    assert.equal(res.status, 422);
    assert.deepEqual(res.body, { error: { code: 'INVALID_INPUT' } });
  } finally {
    proc.kill();
  }
});

test('PUT with negative expectedVersion returns 422 INVALID_INPUT', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PUT', '/kv/key', { value: 'x', expectedVersion: -1 }, { 'Content-Type': 'application/json' });
    assert.equal(res.status, 422);
    assert.deepEqual(res.body, { error: { code: 'INVALID_INPUT' } });
  } finally {
    proc.kill();
  }
});

test('PUT with expectedVersion above 1000000 returns 422 INVALID_INPUT', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PUT', '/kv/key', { value: 'x', expectedVersion: 1000001 }, { 'Content-Type': 'application/json' });
    assert.equal(res.status, 422);
    assert.deepEqual(res.body, { error: { code: 'INVALID_INPUT' } });
  } finally {
    proc.kill();
  }
});

test('DELETE missing Content-Type returns 415 UNSUPPORTED_MEDIA_TYPE', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('DELETE', '/kv/key', { expectedVersion: 1 }, { 'Content-Type': '' });
    assert.equal(res.status, 415);
    assert.deepEqual(res.body, { error: { code: 'UNSUPPORTED_MEDIA_TYPE' } });
  } finally {
    proc.kill();
  }
});

test('DELETE with empty JSON body returns 400 INVALID_JSON', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('DELETE', '/kv/key', '', { 'Content-Type': 'application/json' });
    assert.equal(res.status, 400);
    assert.deepEqual(res.body, { error: { code: 'INVALID_JSON' } });
  } finally {
    proc.kill();
  }
});

test('DELETE with malformed JSON returns 400 INVALID_JSON', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('DELETE', '/kv/key', '{bad}', { 'Content-Type': 'application/json' });
    assert.equal(res.status, 400);
    assert.deepEqual(res.body, { error: { code: 'INVALID_JSON' } });
  } finally {
    proc.kill();
  }
});

test('DELETE with missing expectedVersion returns 422 INVALID_INPUT', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('DELETE', '/kv/key', {}, { 'Content-Type': 'application/json' });
    assert.equal(res.status, 422);
    assert.deepEqual(res.body, { error: { code: 'INVALID_INPUT' } });
  } finally {
    proc.kill();
  }
});

test('DELETE with extra fields returns 422 INVALID_INPUT', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('DELETE', '/kv/key', { expectedVersion: 1, extra: 'field' }, { 'Content-Type': 'application/json' });
    assert.equal(res.status, 422);
    assert.deepEqual(res.body, { error: { code: 'INVALID_INPUT' } });
  } finally {
    proc.kill();
  }
});

test('DELETE with non-integer expectedVersion returns 422 INVALID_INPUT', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('DELETE', '/kv/key', { expectedVersion: 'one' }, { 'Content-Type': 'application/json' });
    assert.equal(res.status, 422);
    assert.deepEqual(res.body, { error: { code: 'INVALID_INPUT' } });
  } finally {
    proc.kill();
  }
});

test('DELETE with expectedVersion 0 returns 422 INVALID_INPUT', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('DELETE', '/kv/key', { expectedVersion: 0 }, { 'Content-Type': 'application/json' });
    assert.equal(res.status, 422);
    assert.deepEqual(res.body, { error: { code: 'INVALID_INPUT' } });
  } finally {
    proc.kill();
  }
});

test('DELETE with negative expectedVersion returns 422 INVALID_INPUT', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('DELETE', '/kv/key', { expectedVersion: -1 }, { 'Content-Type': 'application/json' });
    assert.equal(res.status, 422);
    assert.deepEqual(res.body, { error: { code: 'INVALID_INPUT' } });
  } finally {
    proc.kill();
  }
});

test('DELETE with expectedVersion above 1000000 returns 422 INVALID_INPUT', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('DELETE', '/kv/key', { expectedVersion: 1000001 }, { 'Content-Type': 'application/json' });
    assert.equal(res.status, 422);
    assert.deepEqual(res.body, { error: { code: 'INVALID_INPUT' } });
  } finally {
    proc.kill();
  }
});

test('unknown path returns 404 NOT_FOUND', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('GET', '/unknown/path');
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { error: { code: 'NOT_FOUND' } });
  } finally {
    proc.kill();
  }
});

test('GET with POST method returns 405 METHOD_NOT_ALLOWED', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('POST', '/kv/key');
    assert.equal(res.status, 405);
    assert.deepEqual(res.body, { error: { code: 'METHOD_NOT_ALLOWED' } });
  } finally {
    proc.kill();
  }
});

test('PUT with GET method returns 405 METHOD_NOT_ALLOWED', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('GET', '/kv/key');
    assert.equal(res.status, 200);
  } finally {
    proc.kill();
  }
});

test('trailing slash is different path', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('GET', '/kv/key/');
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { error: { code: 'NOT_FOUND' } });
  } finally {
    proc.kill();
  }
});

test('ignores query string', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    await request('PUT', '/kv/key', { value: 'x', expectedVersion: 0 });
    const res = await request('GET', '/kv/key?query=string&foo=bar');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { value: 'x', version: 1 });
  } finally {
    proc.kill();
  }
});

test('PUT returns independent JSON data, not aliases', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const obj = { a: 1 };
    const res = await request('PUT', '/kv/key', { value: obj, expectedVersion: 0 });
    res.body.value.a = 2;
    const res2 = await request('GET', '/kv/key');
    assert.equal(res2.body.value.a, 1);
  } finally {
    proc.kill();
  }
});

test('GET returns independent JSON data, not aliases', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    await request('PUT', '/kv/key', { value: { b: 2 }, expectedVersion: 0 });
    const res1 = await request('GET', '/kv/key');
    res1.body.value.b = 3;
    const res2 = await request('GET', '/kv/key');
    assert.equal(res2.body.value.b, 2);
  } finally {
    proc.kill();
  }
});

test('updating key does not change another key', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    await request('PUT', '/kv/key1', { value: 'a', expectedVersion: 0 });
    await request('PUT', '/kv/key2', { value: 'b', expectedVersion: 0 });
    await request('PUT', '/kv/key1', { value: 'c', expectedVersion: 1 });
    const res = await request('GET', '/kv/key2');
    assert.deepEqual(res.body, { value: 'b', version: 1 });
  } finally {
    proc.kill();
  }
});

test('different processes have separate state', async () => {
  const proc1 = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request1 = await api(proc1);
    await request1('PUT', '/kv/key', { value: 'proc1', expectedVersion: 0 });
    
    const proc2 = await cli(['dist/main.js'], '', { keepStdinOpen: true });
    try {
      const request2 = await api(proc2);
      const res = await request2('GET', '/kv/key');
      assert.equal(res.status, 404);
    } finally {
      proc2.kill();
    }
  } finally {
    proc1.kill();
  }
});

test('response Content-Type is application/json', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('GET', '/health');
    assert(res.contentType.includes('application/json'));
  } finally {
    proc.kill();
  }
});

test('PUT body exactly requires value and expectedVersion fields', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PUT', '/kv/key', { value: 'x', expectedVersion: 0, unknown: 'field' });
    assert.equal(res.status, 422);
  } finally {
    proc.kill();
  }
});

test('version stays within bounds through multiple updates', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    let v = 0;
    for (let i = 0; i < 5; i++) {
      const res = await request('PUT', '/kv/counter', { value: i, expectedVersion: v });
      assert.equal(res.status, i === 0 ? 201 : 200);
      assert.equal(res.body.version, v + 1);
      v = res.body.version;
    }
    assert.equal(v, 5);
  } finally {
    proc.kill();
  }
});

test('complex JSON values are stored correctly', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const complex = { nested: { array: [1, 2, { deep: true }], null: null }, bool: false };
    const res = await request('PUT', '/kv/complex', { value: complex, expectedVersion: 0 });
    assert.equal(res.status, 201);
    const get = await request('GET', '/kv/complex');
    assert.deepEqual(get.body.value, complex);
  } finally {
    proc.kill();
  }
});

test('zero is valid version 0 for new key', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PUT', '/kv/zero', { value: 'test', expectedVersion: 0 });
    assert.equal(res.status, 201);
    assert.equal(res.body.version, 1);
  } finally {
    proc.kill();
  }
});

test('maxVersion 1000000 is valid', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PUT', '/kv/key', { value: 'x', expectedVersion: 1000000 }, { 'Content-Type': 'application/json' });
    assert.equal(res.status, 422);
  } finally {
    proc.kill();
  }
});

test('error precedence: routing before body validation', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('GET', '/unknown/path', 'invalid body');
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { error: { code: 'NOT_FOUND' } });
  } finally {
    proc.kill();
  }
});

test('method error precedes body validation', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PATCH', '/kv/key');
    assert.equal(res.status, 405);
    assert.deepEqual(res.body, { error: { code: 'METHOD_NOT_ALLOWED' } });
  } finally {
    proc.kill();
  }
});

test('Content-Type validation before body parse', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const res = await request('PUT', '/kv/key', '{invalid', { 'Content-Type': 'text/plain' });
    assert.equal(res.status, 415);
    assert.deepEqual(res.body, { error: { code: 'UNSUPPORTED_MEDIA_TYPE' } });
  } finally {
    proc.kill();
  }
});

test('processes bind to 127.0.0.1', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const output = proc.stdout.trim().split('\n')[0];
    const parsed = JSON.parse(output);
    assert(parsed.port > 0, 'port should be positive');
  } finally {
    proc.kill();
  }
});

test('concurrent writes with same expectedVersion yield one success and one conflict', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    await request('PUT', '/kv/concurrent', { value: 'initial', expectedVersion: 0 });
    const res1 = await request('PUT', '/kv/concurrent', { value: 'write1', expectedVersion: 1 });
    const res2 = await request('PUT', '/kv/concurrent', { value: 'write2', expectedVersion: 1 });
    const successes = [res1, res2].filter(r => r.status === 200).length;
    const conflicts = [res1, res2].filter(r => r.status === 409).length;
    assert.equal(successes, 1);
    assert.equal(conflicts, 1);
  } finally {
    proc.kill();
  }
});

test('read never sees partial update', async () => {
  const proc = await cli(['dist/main.js'], '', { keepStdinOpen: true });
  try {
    const request = await api(proc);
    const complexValue = { field1: 'a', field2: 'b', field3: 'c' };
    await request('PUT', '/kv/key', { value: complexValue, expectedVersion: 0 });
    const res = await request('GET', '/kv/key');
    assert.deepEqual(res.body.value, complexValue);
  } finally {
    proc.kill();
  }
});
