import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cli, api} from './helpers.mjs';

test('Health check returns 200 with ok:true', async (t) => {
  const proc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portLine = '';
  const server = await new Promise((resolve) => {
    const child = proc;
    child.stdout.on('data', (chunk) => {
      portLine += chunk.toString();
      try {
        const line = portLine.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const request = await api(() => Promise.resolve({port: server.port}));
  const result = await request('GET', '/health');
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, {ok: true});
  t.after(() => proc.kill());
});

test('POST /tasks with minimal valid input returns 201 with id and title', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('POST', '/tasks', {title: 'Buy milk'}, {'Content-Type': 'application/json'});
  assert.equal(result.status, 201);
  assert.equal(result.body.id, 1);
  assert.equal(result.body.title, 'Buy milk');
  t.after(() => cliProc.kill());
});

test('POST /tasks trims whitespace from title', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('POST', '/tasks', {title: '  Task  '}, {'Content-Type': 'application/json'});
  assert.equal(result.status, 201);
  assert.equal(result.body.title, 'Task');
  t.after(() => cliProc.kill());
});

test('POST /tasks rejects title shorter than 1 code unit with 422', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('POST', '/tasks', {title: ''}, {'Content-Type': 'application/json'});
  assert.equal(result.status, 422);
  assert.deepEqual(result.body, {error: {code: 'INVALID_INPUT'}});
  t.after(() => cliProc.kill());
});

test('POST /tasks rejects title longer than 80 code units with 422', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const longTitle = 'a'.repeat(81);
  const result = await request('POST', '/tasks', {title: longTitle}, {'Content-Type': 'application/json'});
  assert.equal(result.status, 422);
  assert.deepEqual(result.body, {error: {code: 'INVALID_INPUT'}});
  t.after(() => cliProc.kill());
});

test('POST /tasks increments IDs sequentially', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const res1 = await request('POST', '/tasks', {title: 'Task 1'}, {'Content-Type': 'application/json'});
  assert.equal(res1.body.id, 1);
  const res2 = await request('POST', '/tasks', {title: 'Task 2'}, {'Content-Type': 'application/json'});
  assert.equal(res2.body.id, 2);
  const res3 = await request('POST', '/tasks', {title: 'Task 3'}, {'Content-Type': 'application/json'});
  assert.equal(res3.body.id, 3);
  t.after(() => cliProc.kill());
});

test('POST /tasks with invalid JSON returns 400 INVALID_JSON', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('POST', '/tasks', 'not json', {'Content-Type': 'application/json'});
  assert.equal(result.status, 400);
  assert.deepEqual(result.body, {error: {code: 'INVALID_JSON'}});
  t.after(() => cliProc.kill());
});

test('POST /tasks without Content-Type returns 415 UNSUPPORTED_MEDIA_TYPE', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('POST', '/tasks', {title: 'Task'});
  assert.equal(result.status, 415);
  assert.deepEqual(result.body, {error: {code: 'UNSUPPORTED_MEDIA_TYPE'}});
  t.after(() => cliProc.kill());
});

test('POST /tasks with extra fields returns 422 INVALID_INPUT', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('POST', '/tasks', {title: 'Task', extra: 'field'}, {'Content-Type': 'application/json'});
  assert.equal(result.status, 422);
  assert.deepEqual(result.body, {error: {code: 'INVALID_INPUT'}});
  t.after(() => cliProc.kill());
});

test('GET /tasks/:id returns task by ID', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  await request('POST', '/tasks', {title: 'Buy milk'}, {'Content-Type': 'application/json'});
  const result = await request('GET', '/tasks/1');
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, {id: 1, title: 'Buy milk'});
  t.after(() => cliProc.kill());
});

test('GET /tasks/:id returns 404 NOT_FOUND for non-existent ID', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('GET', '/tasks/999');
  assert.equal(result.status, 404);
  assert.deepEqual(result.body, {error: {code: 'NOT_FOUND'}});
  t.after(() => cliProc.kill());
});

test('GET /tasks/:id returns 404 for malformed ID', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('GET', '/tasks/abc');
  assert.equal(result.status, 404);
  assert.deepEqual(result.body, {error: {code: 'NOT_FOUND'}});
  t.after(() => cliProc.kill());
});

test('GET /tasks/:id returns 404 for ID with leading zero', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('GET', '/tasks/01');
  assert.equal(result.status, 404);
  t.after(() => cliProc.kill());
});

test('GET /tasks returns paginated list with default limit 2', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  await request('POST', '/tasks', {title: 'Task 1'}, {'Content-Type': 'application/json'});
  await request('POST', '/tasks', {title: 'Task 2'}, {'Content-Type': 'application/json'});
  await request('POST', '/tasks', {title: 'Task 3'}, {'Content-Type': 'application/json'});
  
  const result = await request('GET', '/tasks');
  assert.equal(result.status, 200);
  assert.equal(result.body.items.length, 2);
  assert.equal(result.body.items[0].id, 1);
  assert.equal(result.body.items[1].id, 2);
  assert.equal(result.body.nextAfter, 2);
  t.after(() => cliProc.kill());
});

test('GET /tasks with after parameter returns next page', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  await request('POST', '/tasks', {title: 'Task 1'}, {'Content-Type': 'application/json'});
  await request('POST', '/tasks', {title: 'Task 2'}, {'Content-Type': 'application/json'});
  await request('POST', '/tasks', {title: 'Task 3'}, {'Content-Type': 'application/json'});
  
  const result = await request('GET', '/tasks?after=2');
  assert.equal(result.status, 200);
  assert.equal(result.body.items.length, 1);
  assert.equal(result.body.items[0].id, 3);
  assert.equal(result.body.nextAfter, null);
  t.after(() => cliProc.kill());
});

test('GET /tasks with limit parameter respects the limit', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  await request('POST', '/tasks', {title: 'Task 1'}, {'Content-Type': 'application/json'});
  await request('POST', '/tasks', {title: 'Task 2'}, {'Content-Type': 'application/json'});
  await request('POST', '/tasks', {title: 'Task 3'}, {'Content-Type': 'application/json'});
  
  const result = await request('GET', '/tasks?limit=1');
  assert.equal(result.status, 200);
  assert.equal(result.body.items.length, 1);
  assert.equal(result.body.items[0].id, 1);
  assert.equal(result.body.nextAfter, 1);
  t.after(() => cliProc.kill());
});

test('GET /tasks rejects limit < 1 with 400 INVALID_QUERY', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('GET', '/tasks?limit=0');
  assert.equal(result.status, 400);
  assert.deepEqual(result.body, {error: {code: 'INVALID_QUERY'}});
  t.after(() => cliProc.kill());
});

test('GET /tasks rejects limit > 5 with 400 INVALID_QUERY', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('GET', '/tasks?limit=6');
  assert.equal(result.status, 400);
  assert.deepEqual(result.body, {error: {code: 'INVALID_QUERY'}});
  t.after(() => cliProc.kill());
});

test('GET /tasks rejects duplicate parameters with 400 INVALID_QUERY', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('GET', '/tasks?limit=2&limit=3');
  assert.equal(result.status, 400);
  assert.deepEqual(result.body, {error: {code: 'INVALID_QUERY'}});
  t.after(() => cliProc.kill());
});

test('GET /tasks rejects unknown parameters with 400 INVALID_QUERY', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('GET', '/tasks?unknown=value');
  assert.equal(result.status, 400);
  assert.deepEqual(result.body, {error: {code: 'INVALID_QUERY'}});
  t.after(() => cliProc.kill());
});

test('GET /tasks with canonical leading zero after rejects with 400', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('GET', '/tasks?after=01');
  assert.equal(result.status, 400);
  assert.deepEqual(result.body, {error: {code: 'INVALID_QUERY'}});
  t.after(() => cliProc.kill());
});

test('GET /tasks/unknown_path returns 404 NOT_FOUND', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('GET', '/unknown');
  assert.equal(result.status, 404);
  assert.deepEqual(result.body, {error: {code: 'NOT_FOUND'}});
  t.after(() => cliProc.kill());
});

test('POST /tasks/ (with trailing slash) returns 404 NOT_FOUND', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('POST', '/tasks/', {title: 'Task'}, {'Content-Type': 'application/json'});
  assert.equal(result.status, 404);
  t.after(() => cliProc.kill());
});

test('POST /tasks with unsupported method returns 405 METHOD_NOT_ALLOWED', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('DELETE', '/tasks/1');
  assert.equal(result.status, 405);
  assert.deepEqual(result.body, {error: {code: 'METHOD_NOT_ALLOWED'}});
  t.after(() => cliProc.kill());
});

test('Empty task list returns items array and null nextAfter', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('GET', '/tasks');
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, {items: [], nextAfter: null});
  t.after(() => cliProc.kill());
});

test('Startup outputs exactly one JSON line with port', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let output = '';
  let jsonLines = [];
  
  await new Promise((resolve) => {
    const timeout = setTimeout(() => resolve(), 500);
    cliProc.stdout.on('data', (chunk) => {
      output += chunk.toString();
      const lines = output.split('\n');
      lines.forEach(line => {
        if (line.startsWith('{')) {
          try {
            const parsed = JSON.parse(line);
            if (parsed.port) {
              jsonLines.push(parsed);
            }
          } catch {}
        }
      });
      if (jsonLines.length >= 1) {
        clearTimeout(timeout);
        resolve();
      }
    });
  });
  
  assert.equal(jsonLines.length, 1);
  assert(jsonLines[0].port > 0);
  t.after(() => cliProc.kill());
});

test('POST /tasks with mismatched Content-Type returns 415', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('POST', '/tasks', {title: 'Task'}, {'Content-Type': 'text/plain'});
  assert.equal(result.status, 415);
  assert.deepEqual(result.body, {error: {code: 'UNSUPPORTED_MEDIA_TYPE'}});
  t.after(() => cliProc.kill());
});

test('POST /tasks with missing title field returns 422', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('POST', '/tasks', {}, {'Content-Type': 'application/json'});
  assert.equal(result.status, 422);
  assert.deepEqual(result.body, {error: {code: 'INVALID_INPUT'}});
  t.after(() => cliProc.kill());
});

test('Fresh process starts with ID 1', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('POST', '/tasks', {title: 'First Task'}, {'Content-Type': 'application/json'});
  assert.equal(result.body.id, 1);
  t.after(() => cliProc.kill());
});

test('GET /tasks returns items in ascending ID order', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  await request('POST', '/tasks', {title: 'Task A'}, {'Content-Type': 'application/json'});
  await request('POST', '/tasks', {title: 'Task B'}, {'Content-Type': 'application/json'});
  await request('POST', '/tasks', {title: 'Task C'}, {'Content-Type': 'application/json'});
  
  const result = await request('GET', '/tasks?limit=5');
  assert.equal(result.body.items[0].id, 1);
  assert.equal(result.body.items[1].id, 2);
  assert.equal(result.body.items[2].id, 3);
  t.after(() => cliProc.kill());
});

test('POST /tasks rejects null title with 422', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('POST', '/tasks', {title: null}, {'Content-Type': 'application/json'});
  assert.equal(result.status, 422);
  t.after(() => cliProc.kill());
});

test('POST /tasks rejects non-string title with 422', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('POST', '/tasks', {title: 123}, {'Content-Type': 'application/json'});
  assert.equal(result.status, 422);
  t.after(() => cliProc.kill());
});

test('GET /tasks after parameter can be 0', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  await request('POST', '/tasks', {title: 'Task 1'}, {'Content-Type': 'application/json'});
  const result = await request('GET', '/tasks?after=0');
  assert.equal(result.status, 200);
  assert.equal(result.body.items.length, 1);
  assert.equal(result.body.items[0].id, 1);
  t.after(() => cliProc.kill());
});

test('GET /tasks respects limit=5 boundary', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  for (let i = 1; i <= 5; i++) {
    await request('POST', '/tasks', {title: `Task ${i}`}, {'Content-Type': 'application/json'});
  }
  const result = await request('GET', '/tasks?limit=5');
  assert.equal(result.body.items.length, 5);
  t.after(() => cliProc.kill());
});

test('Empty JSON body returns 400 INVALID_JSON', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('POST', '/tasks', '', {'Content-Type': 'application/json'});
  assert.equal(result.status, 400);
  assert.deepEqual(result.body, {error: {code: 'INVALID_JSON'}});
  t.after(() => cliProc.kill());
});

test('Content-Type with charset is accepted', async (t) => {
  const cliProc = cli(['dist/main.js'], '', {keepStdinOpen: true});
  let portData = '';
  const portPromise = new Promise((resolve) => {
    cliProc.stdout.on('data', (chunk) => {
      portData += chunk.toString();
      try {
        const line = portData.trim().split('\n').find(l => l.startsWith('{'));
        if (line) {
          resolve(JSON.parse(line));
        }
      } catch {}
    });
  });
  const portInfo = await portPromise;
  const request = await api(() => Promise.resolve({port: portInfo.port}));
  
  const result = await request('POST', '/tasks', {title: 'Task'}, {'Content-Type': 'application/json; charset=utf-8'});
  assert.equal(result.status, 201);
  t.after(() => cliProc.kill());
});
