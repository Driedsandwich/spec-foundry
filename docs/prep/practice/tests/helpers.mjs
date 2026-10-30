import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// 共通部分はプロセス管理と通信だけ。業務ロジックや参照実装は読み込まない。
function command() {
  assert.ok(process.env.SUT_COMMAND, 'SUT_COMMAND に起動コマンドの JSON 配列を設定してください');
  const c = JSON.parse(process.env.SUT_COMMAND);
  assert.ok(Array.isArray(c) && c.length > 0 && c.every(x => typeof x === 'string'));
  return c;
}
export async function temp(t) {
  const path = await mkdtemp(join(tmpdir(), 'sf practice '));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}
export function cli(args, input = '', cwd = process.env.SUT_CWD) {
  const [exe, ...prefix] = command();
  return new Promise((resolve, reject) => {
    const child = spawn(exe, [...prefix, ...args], { cwd, stdio: ['pipe','pipe','pipe'] });
    let stdout = '', stderr = '', timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, 5000);
    child.stdout.setEncoding('utf8').on('data', x => stdout += x);
    child.stderr.setEncoding('utf8').on('data', x => stderr += x);
    child.stdin.on('error', e => { if (e.code !== 'EPIPE') reject(e); });
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (timedOut) reject(new Error(`CLI timeout: ${stderr}`));
      else resolve({ code, signal, stdout, stderr });
    });
    child.stdin.end(input);
  });
}
export function ok(r, expected, pretty = false) {
  assert.equal(r.signal, null);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stderr, '');
  const value = JSON.parse(r.stdout);
  assert.deepEqual(value, expected);
  assert.equal(r.stdout, JSON.stringify(value, null, pretty ? 2 : undefined) + '\n');
}
export function fail(r, code, error, extra = {}) {
  assert.equal(r.signal, null);
  assert.equal(r.code, code, r.stderr);
  assert.equal(r.stdout, '');
  const value = JSON.parse(r.stderr);
  assert.deepEqual(value, { error: { code: error, ...extra } });
  assert.equal(r.stderr, JSON.stringify(value) + '\n');
}
export async function api(t) {
  const [exe, ...args] = command();
  const child = spawn(exe, args, { cwd: process.env.SUT_CWD,
    env: { ...process.env, PORT: '0' }, stdio: ['ignore','pipe','pipe'] });
  let stdout = '', stderr = '';
  child.stderr.setEncoding('utf8').on('data', x => stderr += x);
  const closed = new Promise(resolve => child.once('close', resolve));
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    const timer = setTimeout(() => child.kill('SIGKILL'), 1000);
    await closed;
    clearTimeout(timer);
    assert.equal(stdout.trim().split('\n').length, 1, 'stdout は起動通知の1行だけ');
  });
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`API startup timeout: ${stderr}`)), 5000);
    child.once('error', e => { clearTimeout(timer); reject(e); });
    child.once('exit', code => { clearTimeout(timer); reject(new Error(`API exited ${code}: ${stderr}`)); });
    child.stdout.setEncoding('utf8').on('data', x => {
      stdout += x;
      if (!stdout.includes('\n')) return;
      clearTimeout(timer);
      try {
        const line = stdout.slice(0, stdout.indexOf('\n'));
        const ready = JSON.parse(line);
        assert.deepEqual(Object.keys(ready), ['port']);
        assert.equal(line, JSON.stringify(ready));
        assert.ok(Number.isInteger(ready.port) && ready.port > 0 && ready.port <= 65535);
        resolve(ready.port);
      } catch(e) { reject(e); }
    });
  });
  async function request(method, path, body, options = {}) {
    const headers = { ...options.headers };
    let data;
    if ('raw' in options) data = options.raw;
    else if (body !== undefined) data = JSON.stringify(body);
    if (data !== undefined && !Object.keys(headers).some(k => k.toLowerCase() === 'content-type')) {
      headers['Content-Type'] = 'application/json';
    }
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      method, headers, body: data, signal: AbortSignal.timeout(5000), redirect: 'manual'
    });
    assert.match(response.headers.get('content-type') ?? '', /^application\/json(?:\s*;|$)/i);
    return { status: response.status, body: await response.json() };
  }
  equal(await request('GET', '/health'), 200, { ok: true });
  return request;
}
export function equal(r, status, body) {
  assert.equal(r.status, status, JSON.stringify(r.body));
  assert.deepEqual(r.body, body);
}
export function error(r, status, code) { equal(r, status, { error: { code } }); }
