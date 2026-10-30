import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFile, lstat, mkdir, stat } from 'node:fs/promises';
import { constants } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeHiddenSummary } from './hidden-summary.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const invoke = (command, args, options) => new Promise((resolveResult, reject) => {
  const child = spawn(command, args, { ...options, stdio: 'inherit' });
  child.once('error', reject);
  child.once('close', (code, signal) => resolveResult({ code, signal }));
});

export async function runHidden(args, { cwd = root, env = process.env, run = invoke,
  reportError = message => console.error(message), report = message => console.log(message) } = {}) {
  if (args.length !== 1 || !args[0]) {
    reportError('Usage: npm run hidden -- <spec.md>');
    return 2;
  }
  const spec = resolve(cwd, args[0]);
  const name = basename(spec).replace(/\.md$/i, '');
  const outdir = join(cwd, 'hidden', name);
  const invocationId = randomUUID();
  let reserved = false;
  let exitCode = 1;
  const log = (action, details = {}) => appendFile(join(cwd, 'HUMAN_STEPS.jsonl'), JSON.stringify({
    time: new Date().toISOString(), actor: env.FACTORY_ACTOR ?? 'operator', invocationId,
    action, spec, outdir, ...details,
  }) + '\n');
  try {
    await log('hidden.invoke', { command: ['npm', 'run', 'hidden', '--', ...args] });
    if (!/\.md$/i.test(spec) || !name || name === '.' || name === '..') {
      throw new Error('Hidden input must be a Markdown file with a non-empty basename');
    }
    if (!(await stat(spec)).isFile()) throw new Error('Hidden input must be a file');
    const parent = join(cwd, 'hidden');
    await mkdir(parent, { recursive: true });
    if ((await lstat(parent)).isSymbolicLink()) throw new Error('Hidden output parent must be a real directory');
    // Reserve the name atomically; even an empty existing output is preserved.
    try { await mkdir(outdir); reserved = true; }
    catch (error) {
      if (error.code === 'EEXIST') throw new Error(`Refusing existing hidden output: ${outdir}`);
      throw error;
    }
    const result = await run('npm', ['run', 'factory', '--', spec, outdir], { cwd, env });
    exitCode = result.code ?? (result.signal ? 128 + (constants.signals[result.signal] ?? 0) : 1);
    await log(exitCode === 0 ? 'hidden.complete' : 'hidden.failed', { exitCode, signal: result.signal ?? null });
    if (exitCode !== 0) reportError(`Hidden factory failed (exit ${exitCode}); output retained at ${outdir}`);
  } catch (error) {
    exitCode = 1;
    const message = error instanceof Error ? error.message : String(error);
    reportError(message);
    try { await log('hidden.failed', { exitCode: 1, error: message }); }
    catch (logError) { reportError(`Could not append human steps: ${logError.message}`); }
  }
  if (reserved) {
    try { report(await writeHiddenSummary({ cwd, spec, outdir, invocationId, exitCode })); }
    catch (error) {
      reportError(`Could not write hidden summary: ${error.message}`);
      if (exitCode === 0) exitCode = 1;
    }
  }
  return exitCode;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await runHidden(process.argv.slice(2));
}
