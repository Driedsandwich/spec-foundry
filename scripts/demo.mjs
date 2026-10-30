import { spawn } from 'node:child_process';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
// Keep the demo deterministic and credential-free even in a live-configured shell.
const env = { FACTORY_MODE: 'mock' };
for (const key of ['PATH', 'SystemRoot', 'TEMP', 'TMP', 'LANG', 'TZ']) {
  if (process.env[key]) env[key] = process.env[key];
}
const run = args => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, args, { cwd: root, env, stdio: 'inherit' });
  child.once('error', reject);
  child.once('close', code => resolve(code ?? 1));
});

try {
  await mkdir(join(root, 'out'), { recursive: true });
  const output = await mkdtemp(join(root, 'out', 'demo-stats-'));
  console.log(`Mock Number Stats demo; output: ${output}`);
  const factoryCode = await run(['dist/cli.js', 'docs/prep/practice/specs/01-number-stats.md', output]);
  if (factoryCode !== 0) process.exitCode = factoryCode;
  else {
    console.log('\nIndependent practice-suite score (fixture-based, not a live or hidden-task result):');
    process.exitCode = await run(['scripts/score.mjs', '01', output]);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
