import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

// Always await cli(), including invocations expected to fail.
export function cli(args, input = '', options = {}) {
  return new Promise((resolveResult, reject) => {
    const child = spawn(process.execPath, [resolve('dist/main.js'), ...args], { cwd: options.cwd,
      stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('CLI timeout')); }, 3000);
    child.stdout.setEncoding('utf8').on('data', x => stdout += x);
    child.stderr.setEncoding('utf8').on('data', x => stderr += x);
    child.stdin.on('error', e => { if (e.code !== 'EPIPE') reject(e); });
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', (code, signal) => { clearTimeout(timer); resolveResult({ code, signal, stdout, stderr }); });
    if (options.keepStdinOpen) { if (input) child.stdin.write(input); }
    else child.stdin.end(input);
  });
}

export async function api(t) {
  const child = spawn(process.execPath, [resolve('dist/main.js')], {
    env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const closed = new Promise(resolve => child.once('close', resolve));
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    const timer = setTimeout(() => child.kill('SIGKILL'), 500);
    await closed; clearTimeout(timer);
  });
  let stdout = '', stderr = '';
  child.stderr.setEncoding('utf8').on('data', x => stderr += x);
  const port = await new Promise((resolvePort, reject) => {
    const timer = setTimeout(() => reject(new Error(`API startup timeout: ${stderr}`)), 3000);
    child.once('error', e => { clearTimeout(timer); reject(e); });
    child.once('exit', code => { clearTimeout(timer); reject(new Error(`API exited ${code}: ${stderr}`)); });
    child.stdout.setEncoding('utf8').on('data', x => {
      stdout += x;
      if (!stdout.includes('\n')) return;
      clearTimeout(timer);
      try { resolvePort(JSON.parse(stdout.split('\n')[0]).port); } catch (e) { reject(e); }
    });
  });
  return async (method, path, body, headers = { 'content-type': 'application/json' }) => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      method, headers, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(3000), redirect: 'manual',
    });
    return { status: response.status, body: await response.json(), contentType: response.headers.get('content-type') };
  };
}
