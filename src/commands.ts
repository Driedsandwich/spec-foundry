import { spawn } from 'node:child_process';
import { Trace } from './trace.js';

export interface CommandResult { ok: boolean; code: number | null; output: string; timedOut: boolean }
export function runCommand(executable: string, args: string[], cwd: string, timeoutMs: number,
  trace: Trace, taskId: string): Promise<CommandResult> {
  const startTime = new Date().toISOString();
  return new Promise(resolve => {
    const env: NodeJS.ProcessEnv = {};
    // Generated programs don't inherit API keys. This is credential hygiene, not a sandbox.
    for (const key of ['PATH', 'SystemRoot', 'TEMP', 'TMP', 'LANG', 'TZ']) {
      if (process.env[key]) env[key] = process.env[key];
    }
    const child = spawn(executable, args, { cwd, env, detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '', timedOut = false, finished = false;
    const kill = () => {
      try {
        if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL');
        else child.kill('SIGKILL');
      } catch { /* Already exited. */ }
    };
    const timer = setTimeout(() => { timedOut = true; kill(); }, timeoutMs);
    const collect = (chunk: string) => { output = (output + chunk).slice(-64_000); };
    child.stdout.setEncoding('utf8').on('data', collect);
    child.stderr.setEncoding('utf8').on('data', collect);
    const finish = (code: number | null) => {
      if (finished) return;
      finished = true; clearTimeout(timer); kill();
      const result = { ok: code === 0 && !timedOut, code, output, timedOut };
      trace.write('command.end', { taskId, agent: 'integrator', startTime,
        endTime: new Date().toISOString(), command: [executable, ...args], ...result });
      resolve(result);
    };
    child.once('error', error => { collect(error.message); finish(null); });
    child.once('close', finish);
  });
}
