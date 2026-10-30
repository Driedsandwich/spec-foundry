import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cli, api} from './helpers.mjs';

// Helper to parse JSON startup line and extract port
async function startServer(options = {}) {
  const result = await cli([], '', options);
  const lines = result.stdout.trim().split('\n');
  const portLine = lines.find(l => l.includes('port'));
  if (!portLine) throw new Error('No port line in stdout: ' + result.stdout);
  const parsed = JSON.parse(portLine);
  return { port: parsed.port, result };
}

// Helper to make HTTP requests via api helper
async function request(method, path, body = null, headers = {}) {
  const req = await api();
  return req(method, path, body, headers);
}

test('health check returns 200 ok', async () => {
  const env = { ...process.env, PORT: '0' };
  const proc = cli([], '', { cwd: process.cwd(), env });
  const result = await proc;
  // Parse startup line
  const lines = result.stdout.trim().split('\n');
  const portLine = lines.find(l => l.includes('port'));
  assert(portLine, 'should emit port line');
  const { port } = JSON.parse(portLine);
  assert(typeof port === 'number' && port > 0, 'port should be positive');
});

test('POST /tasks minimal creates task with ID 1', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: 'Buy milk' }, { 'content-type': 'application/json' });
  assert.equal(res.status, 201);
  const body = JSON.parse(res.body);
  assert.equal(body.id, 1);
  assert.equal(body.title, 'Buy milk');
});

test('POST /tasks increments ID on each success', async () => {
  const req = await api();
  const res1 = await req('POST', '/tasks', { title: 'Task 1' }, { 'content-type': 'application/json' });
  assert.equal(JSON.parse(res1.body).id, 1);
  const res2 = await req('POST', '/tasks', { title: 'Task 2' }, { 'content-type': 'application/json' });
  assert.equal(JSON.parse(res2.body).id, 2);
  const res3 = await req('POST', '/tasks', { title: 'Task 3' }, { 'content-type': 'application/json' });
  assert.equal(JSON.parse(res3.body).id, 3);
});

test('POST /tasks trims JavaScript whitespace', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: '  \t\nBuy milk\r\n  ' }, { 'content-type': 'application/json' });
  assert.equal(res.status, 201);
  assert.equal(JSON.parse(res.body).title, 'Buy milk');
});

test('POST /tasks accepts title with exactly 1 UTF-16 code unit', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: 'a' }, { 'content-type': 'application/json' });
  assert.equal(res.status, 201);
});

test('POST /tasks accepts title with exactly 80 UTF-16 code units', async () => {
  const req = await api();
  const title = 'a'.repeat(80);
  const res = await req('POST', '/tasks', { title }, { 'content-type': 'application/json' });
  assert.equal(res.status, 201);
});

test('POST /tasks rejects empty title', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: '' }, { 'content-type': 'application/json' });
  assert.equal(res.status, 422);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_INPUT');
});

test('POST /tasks rejects title over 80 UTF-16 code units', async () => {
  const req = await api();
  const title = 'a'.repeat(81);
  const res = await req('POST', '/tasks', { title }, { 'content-type': 'application/json' });
  assert.equal(res.status, 422);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_INPUT');
});

test('POST /tasks rejects whitespace-only title', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: '   \t\n  ' }, { 'content-type': 'application/json' });
  assert.equal(res.status, 422);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_INPUT');
});

test('POST /tasks rejects missing title field', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', {}, { 'content-type': 'application/json' });
  assert.equal(res.status, 422);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_INPUT');
});

test('POST /tasks rejects extra fields', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: 'Task', extra: 'field' }, { 'content-type': 'application/json' });
  assert.equal(res.status, 422);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_INPUT');
});

test('POST /tasks rejects non-string title', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: 123 }, { 'content-type': 'application/json' });
  assert.equal(res.status, 422);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_INPUT');
});

test('POST /tasks rejects null title', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: null }, { 'content-type': 'application/json' });
  assert.equal(res.status, 422);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_INPUT');
});

test('POST /tasks returns 415 for missing content-type', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: 'Task' }, {});
  assert.equal(res.status, 415);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'UNSUPPORTED_MEDIA_TYPE');
});

test('POST /tasks accepts content-type application/json with charset', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: 'Task' }, { 'content-type': 'application/json; charset=utf-8' });
  assert.equal(res.status, 201);
});

test('POST /tasks accepts content-type APPLICATION/JSON case-insensitive', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: 'Task' }, { 'content-type': 'APPLICATION/JSON' });
  assert.equal(res.status, 201);
});

test('POST /tasks accepts content-type application/json with parameters', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: 'Task' }, { 'content-type': 'application/json; param=value' });
  assert.equal(res.status, 201);
});

test('POST /tasks returns 415 for text/plain content-type', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: 'Task' }, { 'content-type': 'text/plain' });
  assert.equal(res.status, 415);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'UNSUPPORTED_MEDIA_TYPE');
});

test('POST /tasks returns 400 for malformed JSON', async () => {
  const req = await api();
  // Send raw malformed JSON via different method
  const res = await req('POST', '/tasks', '{invalid json}', { 'content-type': 'application/json' });
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_JSON');
});

test('POST /tasks returns 400 for empty JSON body', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', '', { 'content-type': 'application/json' });
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_JSON');
});

test('POST /tasks returns 400 for JSON null', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', null, { 'content-type': 'application/json' });
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_JSON');
});

test('POST /tasks returns 400 for JSON array', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', [], { 'content-type': 'application/json' });
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_JSON');
});

test('POST /tasks returns 400 for JSON string primitive', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', '"string"', { 'content-type': 'application/json' });
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_JSON');
});

test('POST /tasks returns 400 for JSON number primitive', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', '123', { 'content-type': 'application/json' });
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_JSON');
});

test('GET /health returns 200 ok json', async () => {
  const req = await api();
  const res = await req('GET', '/health');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.ok, true);
});

test('GET /tasks/:id returns 404 for non-existent task', async () => {
  const req = await api();
  const res = await req('GET', '/tasks/1');
  assert.equal(res.status, 404);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'NOT_FOUND');
});

test('GET /tasks/:id returns created task', async () => {
  const req = await api();
  const createRes = await req('POST', '/tasks', { title: 'Buy milk' }, { 'content-type': 'application/json' });
  const id = JSON.parse(createRes.body).id;
  const getRes = await req('GET', `/tasks/${id}`);
  assert.equal(getRes.status, 200);
  const body = JSON.parse(getRes.body);
  assert.equal(body.id, id);
  assert.equal(body.title, 'Buy milk');
});

test('GET /tasks/:id returns 404 for malformed ID', async () => {
  const req = await api();
  const res = await req('GET', '/tasks/abc');
  assert.equal(res.status, 404);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'NOT_FOUND');
});

test('GET /tasks/:id returns 404 for ID with leading zero', async () => {
  const req = await api();
  const res = await req('GET', '/tasks/01');
  assert.equal(res.status, 404);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'NOT_FOUND');
});

test('GET /tasks/:id returns 404 for zero ID', async () => {
  const req = await api();
  const res = await req('GET', '/tasks/0');
  assert.equal(res.status, 404);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'NOT_FOUND');
});

test('GET /tasks/:id returns 404 for negative ID', async () => {
  const req = await api();
  const res = await req('GET', '/tasks/-1');
  assert.equal(res.status, 404);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'NOT_FOUND');
});

test('GET /tasks/:id accepts large safe integer ID', async () => {
  const req = await api();
  const res = await req('GET', '/tasks/9007199254740991');
  assert.equal(res.status, 404);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'NOT_FOUND');
});

test('GET /tasks default returns items and nextAfter', async () => {
  const req = await api();
  const c1 = await req('POST', '/tasks', { title: 'Task 1' }, { 'content-type': 'application/json' });
  const c2 = await req('POST', '/tasks', { title: 'Task 2' }, { 'content-type': 'application/json' });
  const c3 = await req('POST', '/tasks', { title: 'Task 3' }, { 'content-type': 'application/json' });
  const id1 = JSON.parse(c1.body).id;
  const id2 = JSON.parse(c2.body).id;
  const id3 = JSON.parse(c3.body).id;
  const res = await req('GET', '/tasks');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.items.length, 2);
  assert.equal(body.items[0].id, id1);
  assert.equal(body.items[1].id, id2);
  assert.equal(body.nextAfter, id2);
});

test('GET /tasks with after returns next page', async () => {
  const req = await api();
  const c1 = await req('POST', '/tasks', { title: 'Task 1' }, { 'content-type': 'application/json' });
  const c2 = await req('POST', '/tasks', { title: 'Task 2' }, { 'content-type': 'application/json' });
  const c3 = await req('POST', '/tasks', { title: 'Task 3' }, { 'content-type': 'application/json' });
  const id3 = JSON.parse(c3.body).id;
  const res = await req('GET', `/tasks?after=${JSON.parse(c2.body).id}`);
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.items.length, 1);
  assert.equal(body.items[0].id, id3);
  assert.equal(body.nextAfter, null);
});

test('GET /tasks returns null nextAfter when no more tasks', async () => {
  const req = await api();
  const c1 = await req('POST', '/tasks', { title: 'Task 1' }, { 'content-type': 'application/json' });
  const res = await req('GET', '/tasks');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.nextAfter, null);
});

test('GET /tasks returns empty items and null nextAfter when no tasks', async () => {
  const req = await api();
  const res = await req('GET', '/tasks');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(Array.isArray(body.items), true);
  assert.equal(body.items.length, 0);
  assert.equal(body.nextAfter, null);
});

test('GET /tasks with limit parameter', async () => {
  const req = await api();
  for (let i = 0; i < 5; i++) {
    await req('POST', '/tasks', { title: `Task ${i}` }, { 'content-type': 'application/json' });
  }
  const res = await req('GET', '/tasks?limit=1');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.items.length, 1);
});

test('GET /tasks respects limit max 5', async () => {
  const req = await api();
  for (let i = 0; i < 5; i++) {
    await req('POST', '/tasks', { title: `Task ${i}` }, { 'content-type': 'application/json' });
  }
  const res = await req('GET', '/tasks?limit=5');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.items.length, 5);
});

test('GET /tasks rejects limit 0', async () => {
  const req = await api();
  const res = await req('GET', '/tasks?limit=0');
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_QUERY');
});

test('GET /tasks rejects limit 6', async () => {
  const req = await api();
  const res = await req('GET', '/tasks?limit=6');
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_QUERY');
});

test('GET /tasks rejects limit with leading zero', async () => {
  const req = await api();
  const res = await req('GET', '/tasks?limit=01');
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_QUERY');
});

test('GET /tasks rejects limit non-numeric', async () => {
  const req = await api();
  const res = await req('GET', '/tasks?limit=abc');
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_QUERY');
});

test('GET /tasks rejects duplicate limit parameter', async () => {
  const req = await api();
  const res = await req('GET', '/tasks?limit=2&limit=3');
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_QUERY');
});

test('GET /tasks rejects unknown query parameter', async () => {
  const req = await api();
  const res = await req('GET', '/tasks?unknown=value');
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_QUERY');
});

test('GET /tasks rejects duplicate after parameter', async () => {
  const req = await api();
  const res = await req('GET', '/tasks?after=0&after=1');
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_QUERY');
});

test('GET /tasks after 0 by default', async () => {
  const req = await api();
  const c1 = await req('POST', '/tasks', { title: 'Task 1' }, { 'content-type': 'application/json' });
  const id1 = JSON.parse(c1.body).id;
  const res = await req('GET', '/tasks');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.items[0].id, id1);
});

test('GET /tasks after can be 0 explicitly', async () => {
  const req = await api();
  const c1 = await req('POST', '/tasks', { title: 'Task 1' }, { 'content-type': 'application/json' });
  const res = await req('GET', '/tasks?after=0');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.items.length, 1);
});

test('GET /tasks rejects after with leading zero', async () => {
  const req = await api();
  const res = await req('GET', '/tasks?after=01');
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_QUERY');
});

test('GET /tasks rejects negative after', async () => {
  const req = await api();
  const res = await req('GET', '/tasks?after=-1');
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_QUERY');
});

test('GET /tasks rejects after exceeding max safe integer', async () => {
  const req = await api();
  const res = await req('GET', '/tasks?after=9007199254740992');
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_QUERY');
});

test('GET /tasks accepts after as max safe integer', async () => {
  const req = await api();
  const res = await req('GET', '/tasks?after=9007199254740991');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.items.length, 0);
});

test('GET /tasks rejects after non-numeric', async () => {
  const req = await api();
  const res = await req('GET', '/tasks?after=abc');
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_QUERY');
});

test('GET /tasks after need not name existing task', async () => {
  const req = await api();
  const c1 = await req('POST', '/tasks', { title: 'Task 1' }, { 'content-type': 'application/json' });
  const c2 = await req('POST', '/tasks', { title: 'Task 2' }, { 'content-type': 'application/json' });
  const res = await req('GET', '/tasks?after=50');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.items.length, 0);
});

test('GET /tasks ignores query on /health', async () => {
  const req = await api();
  const res = await req('GET', '/health?foo=bar');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.ok, true);
});

test('GET /tasks/:id ignores query parameters', async () => {
  const req = await api();
  const c = await req('POST', '/tasks', { title: 'Task' }, { 'content-type': 'application/json' });
  const id = JSON.parse(c.body).id;
  const res = await req('GET', `/tasks/${id}?foo=bar`);
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.id, id);
});

test('POST /unknown returns 404', async () => {
  const req = await api();
  const res = await req('POST', '/unknown', {}, { 'content-type': 'application/json' });
  assert.equal(res.status, 404);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'NOT_FOUND');
});

test('GET /unknown returns 404', async () => {
  const req = await api();
  const res = await req('GET', '/unknown');
  assert.equal(res.status, 404);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'NOT_FOUND');
});

test('/tasks/ is unknown', async () => {
  const req = await api();
  const res = await req('GET', '/tasks/');
  assert.equal(res.status, 404);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'NOT_FOUND');
});

test('DELETE /tasks returns 405 method not allowed', async () => {
  const req = await api();
  const res = await req('DELETE', '/tasks');
  assert.equal(res.status, 405);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'METHOD_NOT_ALLOWED');
});

test('PUT /tasks/:id returns 405 method not allowed', async () => {
  const req = await api();
  const res = await req('PUT', '/tasks/1', {});
  assert.equal(res.status, 405);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'METHOD_NOT_ALLOWED');
});

test('POST /health returns 405 method not allowed', async () => {
  const req = await api();
  const res = await req('POST', '/health', {}, { 'content-type': 'application/json' });
  assert.equal(res.status, 405);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'METHOD_NOT_ALLOWED');
});

test('response content-type is application/json', async () => {
  const req = await api();
  const res = await req('GET', '/health');
  assert(res.contentType.includes('application/json'));
});

test('JSON responses parse correctly', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: 'Test' }, { 'content-type': 'application/json' });
  assert.doesNotThrow(() => JSON.parse(res.body));
});

test('error object structure is correct', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: 'x'.repeat(81) }, { 'content-type': 'application/json' });
  const body = JSON.parse(res.body);
  assert(body.error !== undefined);
  assert(typeof body.error.code === 'string');
});

test('empty title after trim fails validation', async () => {
  const req = await api();
  const res1 = await req('POST', '/tasks', { title: '   ' }, { 'content-type': 'application/json' });
  assert.equal(res1.status, 422);
  const res2 = await req('GET', '/tasks');
  const body = JSON.parse(res2.body);
  assert.equal(body.items.length, 0);
});

test('body validation precedes route selection for error precedence', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', 'not json', { 'content-type': 'application/json' });
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_JSON');
});

test('task list grows with new posts', async () => {
  const req = await api();
  const r1 = await req('GET', '/tasks');
  const c1 = JSON.parse(r1.body).items.length;
  await req('POST', '/tasks', { title: 'New' }, { 'content-type': 'application/json' });
  const r2 = await req('GET', '/tasks');
  const c2 = JSON.parse(r2.body).items.length;
  assert(c2 > c1);
});

test('multiple tasks with pagination', async () => {
  const req = await api();
  const ids = [];
  for (let i = 0; i < 4; i++) {
    const res = await req('POST', '/tasks', { title: `Task ${i}` }, { 'content-type': 'application/json' });
    ids.push(JSON.parse(res.body).id);
  }
  const p1 = await req('GET', '/tasks?limit=2');
  const body1 = JSON.parse(p1.body);
  assert.equal(body1.items.length, 2);
  assert.equal(body1.items[0].id, ids[0]);
  assert.equal(body1.items[1].id, ids[1]);
  assert.equal(body1.nextAfter, ids[1]);
});

test('task state persists across requests', async () => {
  const req = await api();
  const c = await req('POST', '/tasks', { title: 'Persistent' }, { 'content-type': 'application/json' });
  const id = JSON.parse(c.body).id;
  const title = JSON.parse(c.body).title;
  const g = await req('GET', `/tasks/${id}`);
  const body = JSON.parse(g.body);
  assert.equal(body.id, id);
  assert.equal(body.title, title);
});
