import { spawn } from 'node:child_process';
import { readdir, mkdir, readFile, writeFile, appendFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [specArg, output, ...rest] = process.argv.slice(2);
if (!specArg || !output || rest.length) {
  console.error('Usage: npm run score -- <practice-spec.md | 01..08> <output-folder>'); process.exitCode = 2;
} else {
  const outdir = resolve(output);
  const testDir = fileURLToPath(new URL('../docs/prep/practice/tests/', import.meta.url));
  const key = basename(specArg).replace(/\.md$/, '');
  const matches = (await readdir(testDir)).filter(name => name === `${key}.test.mjs` ||
    (/^0[1-8]$/.test(key) && name.startsWith(`${key}-`) && name.endsWith('.test.mjs')));
  if (matches.length !== 1) throw new Error('Choose one practice spec, 01 through 08');
  await mkdir(join(outdir, '.factory'), { recursive: true });
  await appendFile(join(outdir, '.factory/human-steps.jsonl'), JSON.stringify({ time: new Date().toISOString(),
    actor: process.env.FACTORY_ACTOR ?? 'operator', action: 'practice.score', spec: key }) + '\n');
  const run = (exe, args, env = process.env) => new Promise(resolveResult => {
    const childEnv = {};
    for (const key of ['PATH', 'SystemRoot', 'TEMP', 'TMP', 'LANG', 'TZ', 'SUT_COMMAND', 'SUT_CWD']) {
      if (env[key]) childEnv[key] = env[key];
    }
    // Inherited NODE_TEST_CONTEXT would silently skip a nested Node test run.
    const child = spawn(exe, args, { cwd: outdir, env: childEnv, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '', timedOut = false;
    const kill = () => { try { if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL'); else child.kill('SIGKILL'); } catch {} };
    const timer = setTimeout(() => { timedOut = true; kill(); }, 120_000);
    const collect = x => { text += x; process.stdout.write(x); };
    child.stdout.setEncoding('utf8').on('data', collect); child.stderr.setEncoding('utf8').on('data', collect);
    child.on('error', e => { text += e.message; });
    child.on('close', code => { clearTimeout(timer); kill(); resolveResult({ code, text, timedOut }); });
  });
  const build = await run('npm', ['run', 'build']);
  const tests = build.code === 0 ? await run(process.execPath, ['--test', '--test-reporter=tap', join(testDir, matches[0])], {
    ...process.env, SUT_COMMAND: JSON.stringify([process.execPath, join(outdir, 'dist/main.js')]), SUT_CWD: outdir,
  }) : null;
  const count = label => Number(tests?.text.match(new RegExp(`^# ${label} (\\d+)$`, 'm'))?.[1] ?? 0);
  let mode = 'unknown';
  try { mode = JSON.parse(await readFile(join(outdir, '.factory/result.json'), 'utf8')).mode; } catch {}
  const summary = { spec: matches[0], mode, buildPassed: build.code === 0, tests: count('tests'),
    passed: count('pass'), failed: count('fail'), skipped: count('skipped'),
    success: build.code === 0 && tests?.code === 0 && !tests.timedOut && count('tests') > 0 &&
      count('pass') === count('tests') && count('skipped') === 0 && count('todo') === 0,
    time: new Date().toISOString() };
  await writeFile(join(outdir, `.factory/practice-score-${matches[0].slice(0, 2)}.json`), JSON.stringify(summary, null, 2) + '\n');
  console.log(JSON.stringify(summary, null, 2));
  process.exitCode = summary.success ? 0 : 1;
}
