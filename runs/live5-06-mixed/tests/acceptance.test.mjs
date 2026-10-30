import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cli, api} from './helpers.mjs';

test('health check returns 200 ok', async () => {
  const req = await api();
  const res = await req('GET', '/health');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.ok, true);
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

test('POST /tasks trims JavaScript whitespace from title', async () => {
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

test('POST /tasks rejects empty title after trim', async () => {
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

test('POST /tasks returns 415 for missing content-type header', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: 'Task' }, {});
  assert.equal(res.status, 415);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'UNSUPPORTED_MEDIA_TYPE');
});

test('POST /tasks accepts application/json with charset parameter', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: 'Task' }, { 'content-type': 'application/json; charset=utf-8' });
  assert.equal(res.status, 201);
});

test('POST /tasks accepts APPLICATION/JSON case-insensitive', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: 'Task' }, { 'content-type': 'APPLICATION/JSON' });
  assert.equal(res.status, 201);
});

test('POST /tasks accepts application/json with custom parameters', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: 'Task' }, { 'content-type': 'application/json; param=value' });
  assert.equal(res.status, 201);
});

test('POST /tasks rejects text/plain content-type', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: 'Task' }, { 'content-type': 'text/plain' });
  assert.equal(res.status, 415);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'UNSUPPORTED_MEDIA_TYPE');
});

test('POST /tasks returns 400 for malformed JSON', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', '{invalid json}', { 'content-type': 'application/json' });
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_JSON');
});

test('POST /tasks returns 400 for empty body', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', '', { 'content-type': 'application/json' });
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_JSON');
});

test('POST /tasks returns 400 for JSON null value', async () => {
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

test('GET /health returns ok true', async () => {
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

test('GET /tasks/:id with malformed ID returns 404', async () => {
  const req = await api();
  const res = await req('GET', '/tasks/abc');
  assert.equal(res.status, 404);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'NOT_FOUND');
});

test('GET /tasks/:id with leading zero returns 404', async () => {
  const req = await api();
  const res = await req('GET', '/tasks/01');
  assert.equal(res.status, 404);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'NOT_FOUND');
});

test('GET /tasks/:id with zero returns 404', async () => {
  const req = await api();
  const res = await req('GET', '/tasks/0');
  assert.equal(res.status, 404);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'NOT_FOUND');
});

test('GET /tasks/:id with negative ID returns 404', async () => {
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

test('GET /tasks returns default limit 2 and nextAfter', async () => {
  const req = await api();
  const c1 = await req('POST', '/tasks', { title: 'Task 1' }, { 'content-type': 'application/json' });
  const c2 = await req('POST', '/tasks', { title: 'Task 2' }, { 'content-type': 'application/json' });
  const c3 = await req('POST', '/tasks', { title: 'Task 3' }, { 'content-type': 'application/json' });
  const id1 = JSON.parse(c1.body).id;
  const id2 = JSON.parse(c2.body).id;
  const res = await req('GET', '/tasks');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.items.length, 2);
  assert.equal(body.items[0].id, id1);
  assert.equal(body.items[1].id, id2);
  assert.equal(body.nextAfter, id2);
});

test('GET /tasks with after returns next page items', async () => {
  const req = await api();
  const c1 = await req('POST', '/tasks', { title: 'Task 1' }, { 'content-type': 'application/json' });
  const c2 = await req('POST', '/tasks', { title: 'Task 2' }, { 'content-type': 'application/json' });
  const c3 = await req('POST', '/tasks', { title: 'Task 3' }, { 'content-type': 'application/json' });
  const id3 = JSON.parse(c3.body).id;
  const id2 = JSON.parse(c2.body).id;
  const res = await req('GET', `/tasks?after=${id2}`);
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.items.length, 1);
  assert.equal(body.items[0].id, id3);
  assert.equal(body.nextAfter, null);
});

test('GET /tasks returns null nextAfter when no more tasks', async () => {
  const req = await api();
  await req('POST', '/tasks', { title: 'Task 1' }, { 'content-type': 'application/json' });
  const res = await req('GET', '/tasks');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.nextAfter, null);
});

test('GET /tasks returns empty items and null nextAfter when no tasks exist', async () => {
  const req = await api();
  const res = await req('GET', '/tasks');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(Array.isArray(body.items), true);
  assert.equal(body.items.length, 0);
  assert.equal(body.nextAfter, null);
});

test('GET /tasks with limit=1 returns 1 item', async () => {
  const req = await api();
  for (let i = 0; i < 5; i++) {
    await req('POST', '/tasks', { title: `Task ${i}` }, { 'content-type': 'application/json' });
  }
  const res = await req('GET', '/tasks?limit=1');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.items.length, 1);
});

test('GET /tasks with limit=5 respects maximum', async () => {
  const req = await api();
  for (let i = 0; i < 5; i++) {
    await req('POST', '/tasks', { title: `Task ${i}` }, { 'content-type': 'application/json' });
  }
  const res = await req('GET', '/tasks?limit=5');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.items.length, 5);
});

test('GET /tasks rejects limit=0 with 400 INVALID_QUERY', async () => {
  const req = await api();
  const res = await req('GET', '/tasks?limit=0');
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_QUERY');
});

test('GET /tasks rejects limit=6 with 400 INVALID_QUERY', async () => {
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

test('GET /tasks rejects non-numeric limit', async () => {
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

test('GET /tasks default after is 0', async () => {
  const req = await api();
  const c1 = await req('POST', '/tasks', { title: 'Task 1' }, { 'content-type': 'application/json' });
  const id1 = JSON.parse(c1.body).id;
  const res = await req('GET', '/tasks');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.items[0].id, id1);
});

test('GET /tasks after=0 explicitly returns tasks', async () => {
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

test('GET /tasks accepts after at max safe integer 9007199254740991', async () => {
  const req = await api();
  const res = await req('GET', '/tasks?after=9007199254740991');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.items.length, 0);
});

test('GET /tasks rejects non-numeric after', async () => {
  const req = await api();
  const res = await req('GET', '/tasks?after=abc');
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_QUERY');
});

test('GET /tasks after need not name existing task', async () => {
  const req = await api();
  await req('POST', '/tasks', { title: 'Task 1' }, { 'content-type': 'application/json' });
  await req('POST', '/tasks', { title: 'Task 2' }, { 'content-type': 'application/json' });
  const res = await req('GET', '/tasks?after=50');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.items.length, 0);
});

test('GET /health ignores query string', async () => {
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

test('POST /unknown returns 404 NOT_FOUND', async () => {
  const req = await api();
  const res = await req('POST', '/unknown', {}, { 'content-type': 'application/json' });
  assert.equal(res.status, 404);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'NOT_FOUND');
});

test('GET /unknown returns 404 NOT_FOUND', async () => {
  const req = await api();
  const res = await req('GET', '/unknown');
  assert.equal(res.status, 404);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'NOT_FOUND');
});

test('GET /tasks/ trailing slash returns 404', async () => {
  const req = await api();
  const res = await req('GET', '/tasks/');
  assert.equal(res.status, 404);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'NOT_FOUND');
});

test('DELETE /tasks returns 405 METHOD_NOT_ALLOWED', async () => {
  const req = await api();
  const res = await req('DELETE', '/tasks');
  assert.equal(res.status, 405);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'METHOD_NOT_ALLOWED');
});

test('PUT /tasks/:id returns 405 METHOD_NOT_ALLOWED', async () => {
  const req = await api();
  const res = await req('PUT', '/tasks/1', {});
  assert.equal(res.status, 405);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'METHOD_NOT_ALLOWED');
});

test('POST /health returns 405 METHOD_NOT_ALLOWED', async () => {
  const req = await api();
  const res = await req('POST', '/health', {}, { 'content-type': 'application/json' });
  assert.equal(res.status, 405);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'METHOD_NOT_ALLOWED');
});

test('response content-type includes application/json', async () => {
  const req = await api();
  const res = await req('GET', '/health');
  assert(res.contentType.includes('application/json'));
});

test('error response structure has error object with code', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: 'x'.repeat(81) }, { 'content-type': 'application/json' });
  const body = JSON.parse(res.body);
  assert(body.error !== undefined);
  assert(typeof body.error.code === 'string');
  assert.equal(body.error.code, 'INVALID_INPUT');
});

test('failed POST /tasks with empty title does not increment ID', async () => {
  const req = await api();
  const res1 = await req('POST', '/tasks', { title: '   ' }, { 'content-type': 'application/json' });
  assert.equal(res1.status, 422);
  const res2 = await req('GET', '/tasks');
  const body = JSON.parse(res2.body);
  assert.equal(body.items.length, 0);
});

test('query validation error prevents response with 400 before route processing', async () => {
  const req = await api();
  const res = await req('GET', '/tasks?invalid=param');
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_QUERY');
});

test('malformed JSON returns 400 before validation of title field', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', '{broken', { 'content-type': 'application/json' });
  assert.equal(res.status, 400);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_JSON');
});

test('task list grows with new successful posts', async () => {
  const req = await api();
  const r1 = await req('GET', '/tasks');
  const c1 = JSON.parse(r1.body).items.length;
  await req('POST', '/tasks', { title: 'New' }, { 'content-type': 'application/json' });
  const r2 = await req('GET', '/tasks');
  const c2 = JSON.parse(r2.body).items.length;
  assert(c2 > c1);
});

test('multiple tasks with pagination shows correct IDs and nextAfter', async () => {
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

test('task state persists across multiple GET requests', async () => {
  const req = await api();
  const c = await req('POST', '/tasks', { title: 'Persistent' }, { 'content-type': 'application/json' });
  const id = JSON.parse(c.body).id;
  const title = JSON.parse(c.body).title;
  const g = await req('GET', `/tasks/${id}`);
  const body = JSON.parse(g.body);
  assert.equal(body.id, id);
  assert.equal(body.title, title);
  const g2 = await req('GET', `/tasks/${id}`);
  const body2 = JSON.parse(g2.body);
  assert.equal(body2.id, id);
  assert.equal(body2.title, title);
});

test('POST /tasks with UTF-16 surrogate pairs counted correctly', async () => {
  const req = await api();
  const emoji = '\uD83D\uDE00';
  const title = emoji.repeat(40);
  assert.equal(title.length, 80);
  const res = await req('POST', '/tasks', { title }, { 'content-type': 'application/json' });
  assert.equal(res.status, 201);
});

test('POST /tasks with mixed ASCII and UTF-16 surrogates respect 80 unit limit', async () => {
  const req = await api();
  const emoji = '\uD83D\uDE00';
  const title = 'a'.repeat(40) + emoji.repeat(20);
  assert.equal(title.length, 80);
  const res = await req('POST', '/tasks', { title }, { 'content-type': 'application/json' });
  assert.equal(res.status, 201);
});

test('POST /tasks with tab and newline whitespace trim correctly', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: '\t\n\rTask\r\n\t' }, { 'content-type': 'application/json' });
  assert.equal(res.status, 201);
  const body = JSON.parse(res.body);
  assert.equal(body.title, 'Task');
});

test('POST /tasks with form feed and other control characters trim', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: '\u000b\u000cTask\u000b\u000c' }, { 'content-type': 'application/json' });
  assert.equal(res.status, 201);
  const body = JSON.parse(res.body);
  assert.equal(body.title, 'Task');
});

test('GET /tasks pagination with limit=3 and after parameter', async () => {
  const req = await api();
  const ids = [];
  for (let i = 0; i < 6; i++) {
    const res = await req('POST', '/tasks', { title: `Task ${i}` }, { 'content-type': 'application/json' });
    ids.push(JSON.parse(res.body).id);
  }
  const p1 = await req('GET', '/tasks?limit=3');
  const body1 = JSON.parse(p1.body);
  assert.equal(body1.items.length, 3);
  assert.equal(body1.nextAfter, ids[2]);
  const p2 = await req('GET', `/tasks?limit=3&after=${ids[2]}`);
  const body2 = JSON.parse(p2.body);
  assert.equal(body2.items.length, 3);
  assert.equal(body2.nextAfter, ids[5]);
});

test('GET /tasks/:id with numeric suffix but no prefix is 404', async () => {
  const req = await api();
  const res = await req('GET', '/tasks/+1');
  assert.equal(res.status, 404);
});

test('GET /tasks/:id with space in number is 404', async () => {
  const req = await api();
  const res = await req('GET', '/tasks/1 2');
  assert.equal(res.status, 404);
});

test('POST /tasks with title containing only Unicode spaces trims to empty', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: '\u00A0\u2000\u2001' }, { 'content-type': 'application/json' });
  assert.equal(res.status, 422);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_INPUT');
});

test('GET /tasks with valid queries in any order', async () => {
  const req = await api();
  const c1 = await req('POST', '/tasks', { title: 'T1' }, { 'content-type': 'application/json' });
  const res = await req('GET', '/tasks?limit=1&after=0');
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.items.length, 1);
});

test('POST /tasks missing title in object returns 422', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { name: 'Task' }, { 'content-type': 'application/json' });
  assert.equal(res.status, 422);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_INPUT');
});

test('POST /tasks with boolean title returns 422', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: true }, { 'content-type': 'application/json' });
  assert.equal(res.status, 422);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_INPUT');
});

test('POST /tasks with object title returns 422', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: {} }, { 'content-type': 'application/json' });
  assert.equal(res.status, 422);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_INPUT');
});

test('POST /tasks with array title returns 422', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: ['a'] }, { 'content-type': 'application/json' });
  assert.equal(res.status, 422);
  const body = JSON.parse(res.body);
  assert.equal(body.error.code, 'INVALID_INPUT');
});

test('GET /tasks returns items in ascending ID order', async () => {
  const req = await api();
  const c1 = await req('POST', '/tasks', { title: 'A' }, { 'content-type': 'application/json' });
  const c2 = await req('POST', '/tasks', { title: 'B' }, { 'content-type': 'application/json' });
  const c3 = await req('POST', '/tasks', { title: 'C' }, { 'content-type': 'application/json' });
  const res = await req('GET', '/tasks?limit=3');
  const body = JSON.parse(res.body);
  const ids = body.items.map(i => i.id);
  assert.equal(ids[0] < ids[1], true);
  assert.equal(ids[1] < ids[2], true);
});

test('GET /tasks with after returns only items with ID greater than after value', async () => {
  const req = await api();
  const ids = [];
  for (let i = 0; i < 4; i++) {
    const res = await req('POST', '/tasks', { title: `T${i}` }, { 'content-type': 'application/json' });
    ids.push(JSON.parse(res.body).id);
  }
  const res = await req('GET', `/tasks?after=${ids[1]}`);
  const body = JSON.parse(res.body);
  const returnedIds = body.items.map(i => i.id);
  for (const id of returnedIds) {
    assert(id > ids[1]);
  }
});

test('POST /tasks preserves exact title text without mutation', async () => {
  const req = await api();
  const title = 'Test  With   Spaces';
  const res = await req('POST', '/tasks', { title }, { 'content-type': 'application/json' });
  const body = JSON.parse(res.body);
  assert.equal(body.title, title);
});

test('POST /tasks returns 201 status code on success', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: 'T' }, { 'content-type': 'application/json' });
  assert.equal(res.status, 201);
});

test('GET /tasks returns 200 status code', async () => {
  const req = await api();
  const res = await req('GET', '/tasks');
  assert.equal(res.status, 200);
});

test('GET /tasks/:id returns 200 status code for existing task', async () => {
  const req = await api();
  const c = await req('POST', '/tasks', { title: 'T' }, { 'content-type': 'application/json' });
  const id = JSON.parse(c.body).id;
  const res = await req('GET', `/tasks/${id}`);
  assert.equal(res.status, 200);
});

test('POST /tasks with exact limit boundary returns complete response', async () => {
  const req = await api();
  const res = await req('POST', '/tasks', { title: 'a'.repeat(80) }, { 'content-type': 'application/json' });
  assert.equal(res.status, 201);
  const body = JSON.parse(res.body);
  assert.equal(body.title.length, 80);
});

test('POST /tasks rejects title 81 UTF-16 code units', async () => {
  const req = await api();
  const title = 'a'.repeat(81);
  assert.equal(title.length, 81);
  const res = await req('POST', '/tasks', { title }, { 'content-type': 'application/json' });
  assert.equal(res.status, 422);
});
