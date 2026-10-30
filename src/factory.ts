import { mkdir, readFile, readdir, writeFile, lstat, symlink } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { configFromEnv, type Config } from './config.js';
import { runCommand } from './commands.js';
import { Team } from './team.js';
import { template, moduleBoundary } from './templates.js';
import { Trace, errorMessage } from './trace.js';
import type { Kind, Role } from './types.js';
import { contractTests, passedTestRun, testArtifactIssues } from './validation.js';

export interface Result {
  runId: string; mode: string; status: 'passed' | 'partial' | 'failed'; buildable: boolean;
  testsPassed: boolean; repairRounds: number; providerCalls: number; peakRequests: number;
  estimatedSpentUsd: number; costBasis: string; outdir: string; error?: string;
}
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const root = new URL('../', import.meta.url);
const builderRoles: Role[] = ['builder-domain', 'builder-interface'];

export async function runFactory(specFile: string, outputFolder: string, suppliedConfig?: Config,
  makeRunner?: ConstructorParameters<typeof Team>[3]): Promise<Result> {
  const outdir = resolve(outputFolder);
  await mkdir(outdir, { recursive: true });
  if ((await lstat(outdir)).isSymbolicLink() || (await readdir(outdir)).length) {
    throw new Error('Output must be a new or empty real directory; use a new folder for every run');
  }
  await mkdir(join(outdir, '.factory'));
  const runId = randomUUID();
  const trace = new Trace(join(outdir, '.factory/trace.jsonl'), runId,
    (suppliedConfig?.mode ?? process.env.FACTORY_MODE ?? 'mock') === 'mock');
  const result: Result = { runId, mode: trace.mock ? 'mock' : 'live', status: 'failed', buildable: false,
    testsPassed: false, repairRounds: 0, providerCalls: 0, peakRequests: 0, estimatedSpentUsd: 0,
    costBasis: trace.mock ? 'mock: synthetic token usage, zero provider cost' : 'configured rates; unknown attempts retain a reservation; not a billing total', outdir };
  const startTime = new Date().toISOString();
  trace.write('run.start', { startTime, specFile: resolve(specFile), outdir, humanSteps: 1 });
  await writeFile(join(outdir, '.factory/human-steps.jsonl'), JSON.stringify({ runId, time: startTime,
    actor: process.env.FACTORY_ACTOR ?? 'operator', action: 'factory.invoke',
    command: ['npm', 'run', 'factory', '--', specFile, outputFolder], note: 'No mid-run human edits or nudges are supported.' }) + '\n');
  let team: Team | undefined;
  let config: Config | undefined;
  let lastBuildable: Record<string, string> = {};
  let frozenTest: string | undefined;
  const writeFiles = async (files: Record<string, string>) => {
    for (const [path, content] of Object.entries(files)) {
      await mkdir(dirname(join(outdir, path)), { recursive: true });
      await writeFile(join(outdir, path), content);
    }
  };
  const command = (id: string, exe: string, args: string[], timeout = config?.commandTimeoutMs ?? 30_000) =>
    runCommand(exe, args, outdir, timeout, trace, id);
  const snapshotSources = () => Object.fromEntries(Object.entries(team!.state.files).filter(([path]) => path.startsWith('src/')));
  const restore = async () => {
    if (!Object.keys(lastBuildable).length) return;
    await writeFiles(lastBuildable);
    if (team) Object.assign(team.state.files, lastBuildable);
    trace.write('sources.restored', { reason: 'Retained last successfully compiled source snapshot' });
    result.buildable = (await command('final-build', 'npm', ['run', 'build'])).ok;
  };
  try {
    config = suppliedConfig ?? configFromEnv();
    const spec = await readFile(resolve(specFile), 'utf8');
    if (!spec.trim() || Buffer.byteLength(spec) > 64_000) throw new Error('Spec must contain 1–64000 bytes of Markdown');
    await writeFile(join(outdir, '.factory/spec.md'), spec);
    trace.write('configuration', { specSha256: hash(spec), ...config });
    let kind: Kind = /HTTP API|server interface/i.test(spec) ? 'http' : 'cli';
    const base = template(kind);
    base['tests/helpers.mjs'] = await readFile(new URL('fixtures/harness.mjs', root), 'utf8');
    base['package-lock.json'] = await readFile(new URL('templates/project/package-lock.json', root), 'utf8');
    await writeFiles(base);
    // Every output uses the same pinned build toolchain. Reuse the installed
    // factory dependencies; no downloads or repeated installs during a run.
    await symlink(fileURLToPath(new URL('node_modules/', root)), join(outdir, 'node_modules'), 'junction');
    trace.write('dependencies.reused', { source: 'factory node_modules', network: false });
    const baseline = await command('baseline-build', 'npm', ['run', 'build']);
    if (!baseline.ok) throw new Error(`Template build failed: ${baseline.output}`);
    result.buildable = true;
    lastBuildable = Object.fromEntries(Object.entries(base).filter(([path]) => path.startsWith('src/')));
    team = new Team(config, trace, spec, makeRunner);
    team.state.files = { ...base };
    const planner = `Extract the complete external contract from the Markdown spec. Return kind (cli or http), name, inputMode (stdin, files, or none), invocations, and string arrays commands, flags, routes, ports, exitCodes, formats, requirements. Include every boundary, error, precedence, persistence rule and exact output shape. Use empty arrays for inapplicable fields. For CLI invocations return concrete examples {args:[exact tokens including command],input:"stdin text or empty",files:[{path:"relative scratch filename",content:"literal file text"}],code:expected exit code}. Include a successful minimal call, optional flag variants/order, and invalid invocation. Set up small valid files where needed; each example gets a fresh scratch working directory. Do not use placeholders or absolute paths. Count command + flags + values explicitly in requirements: report --input file has THREE argv tokens; adding --min-total 1 makes FIVE. Derive actual examples from this spec, not that illustration. File-only CLI must use inputMode files and never wait for stdin; HTTP uses none and empty invocations. Do not invent restrictions absent from the spec. Do not implement code.\nSPEC:\n${spec}`;
    let plannerIssue = '';
    for (let round = 0; ; round++) {
      try { await team.enqueue('planner', round, planner + (plannerIssue ? `\nCONTRACT VALIDATION FAILURE:\n${plannerIssue}` : '')); break; }
      catch (error) { plannerIssue = errorMessage(error); if (round >= config.repairs) throw error; }
    }
    kind = team.state.contract!.kind;
    Object.assign(team.state.files, template(kind, team.state.contract!.inputMode));
    await writeFiles(team.state.files);
    // Both kind templates use the same package and immutable test harness.
    lastBuildable = snapshotSources();
    await writeFile(join(outdir, '.factory/contract.json'), JSON.stringify(team.state.contract, null, 2) + '\n');
    const tester = `Write executable black-box acceptance tests from ONLY the spec below. Return {files:[{path:"tests/acceptance.test.mjs",content:"..."}]}. Use node:test and node:assert/strict. No third party packages. The working directory is the output project. Run process.execPath with dist/main.js; tests may import {cli,api} from './helpers.mjs'. Both helpers are ASYNCHRONOUS: cli(args,input='',options={cwd?,keepStdinOpen?}) returns Promise<{code,signal,stdout,stderr}>. ALWAYS await each cli() and api() call directly in an async test callback, even when expecting an error. Example: test('case', async () => { const result = await cli(['command'], 'input'); assert.equal(result.code, 0); }); Never inspect a Promise's code/stdout/stderr. await api(t) returns async request(method,path,body?,headers?) => {status,body,contentType}; await every request too. API helper expects PORT=0 and a JSON port ready line. You may spawn your own processes for another protocol, with timeouts and cleanup. Cover every spec section: valid minimal and all optional invocations, ordering/duplicates, boundaries, exact formatting, record/line counting, full validation before filtering, error precedence, persistence and state changes where applicable. For file-only CLI add a successful keepStdinOpen:true case. Assert complete error objects and stdout/stderr. Use t.after for scratch cleanup even on failure. Never import implementation modules, edit files outside test scratch data, skip tests or mark todo. You have no implementation or planner output.\nSPEC:\n${spec}`;
    const builderPrompt = (role: Role, feedback = '') => {
      const file = role === 'builder-domain' ? 'src/domain.ts' : 'src/main.ts';
      return `Implement ${file} completely. Return {files:[{path:"${file}",content:"..."}]}. You own ONLY this file. Use TypeScript strict mode, ESM .js import extensions, and Node built-ins only. No dependencies, subprocesses, external network, eval, or changes to tests, build config, protocol or package scripts. Filesystem access only if the spec requires it. Implement all features; no TODO stubs. Mentally execute every contract invocation against your argument parser, counting the command token. Preserve every spec boundary; never add extra validation such as rejecting -0 when integers including zero are allowed.\nMODULE BOUNDARY:\n${moduleBoundary(kind, team!.state.contract!.inputMode)}\nREADONLY src/protocol.ts:\n${team!.state.files['src/protocol.ts']}\nSHARED CONTRACT:\n${JSON.stringify(team!.state.contract)}\nSPEC:\n${spec}\nCURRENT SOURCE SNAPSHOT (revision ${team!.state.revision}):\n${JSON.stringify(snapshotSources())}\n${feedback}`;
    };
    const outcomes = await Promise.allSettled([
      team.enqueue('test-writer', 0, tester),
      ...builderRoles.map(role => team!.enqueue(role, 0, builderPrompt(role))),
    ]);
    let taskFailures = outcomes.filter(r => r.status === 'rejected').map(r => errorMessage(r.reason));
    // Test-writer recovery still sees only spec + its own format/syntax diagnostics.
    for (let attempt = 0; ; attempt++) {
      const source = team.state.files['tests/acceptance.test.mjs'];
      let issue = 'No valid test artifact was returned';
      if (source) {
        await writeFiles({ 'tests/acceptance.test.mjs': source });
        const checked = await command(`test-syntax-${attempt}`, process.execPath, ['--check', 'tests/acceptance.test.mjs']);
        const issues = testArtifactIssues(source);
        if (checked.ok && issues.length === 0) { frozenTest = source; break; }
        issue = checked.ok ? issues.join('\n') : checked.output;
        await writeFile(join(outdir, `.factory/rejected-test-${attempt}.mjs`), source);
      }
      trace.write('tests.rejected', { attempt, agent: 'test-writer', diagnostics: issue });
      if (attempt >= config.repairs) throw new Error(`Test writer failed: ${issue}`);
      try { await team.enqueue('test-writer', attempt + 1, `${tester}\nYOUR PREVIOUS TEST:\n${source ?? ''}\nTEST HARNESS/SYNTAX FAILURE (fix mechanics; preserve every assertion and test case):\n${issue}`); }
      catch (error) { taskFailures.push(errorMessage(error)); }
    }
    const frozenHash = hash(frozenTest);
    trace.write('tests.frozen', { sha256: frozenHash });
    const smoke = contractTests(team.state.contract!);
    if (smoke) team.state.files['tests/contract.test.mjs'] = smoke;
    for (let round = 0; round <= config.repairs; round++) {
      result.repairRounds = round;
      await writeFiles(team.state.files);
      const build = await command(`build-${round}`, 'npm', ['run', 'build']);
      result.buildable = build.ok;
      if (build.ok) lastBuildable = snapshotSources();
      const tests = build.ok ? await command(`tests-${round}`, process.execPath,
        ['--test', '--test-reporter=tap', 'tests/acceptance.test.mjs', ...(smoke ? ['tests/contract.test.mjs'] : [])]) : undefined;
      const testUnchanged = hash(await readFile(join(outdir, 'tests/acceptance.test.mjs'), 'utf8')) === frozenHash;
      if (!testUnchanged) throw new Error('Frozen tests were modified during integration');
      if (smoke && await readFile(join(outdir, 'tests/contract.test.mjs'), 'utf8') !== smoke) {
        throw new Error('Contract invocation tests were modified during integration');
      }
      result.testsPassed = !!tests && passedTestRun(tests.ok, tests.output);
      if (build.ok && result.testsPassed) { result.status = 'passed'; break; }
      const diagnostics = `ROUND ${round}\nTASK FAILURES:\n${taskFailures.join('\n')}\nBUILD:\n${build.output}\nTESTS:\n${tests?.output ?? 'not run: build failed'}`;
      team.state.diagnostics.push(diagnostics);
      // A diagnostic in main.ts can be caused by an incorrect domain export.
      // Keep both owners in the repair loop; artifact mechanics went to the
      // test writer before freezing, never to these builders.
      const repairRoles = builderRoles;
      trace.write('repair.requested', { round, diagnostics, targets: repairRoles, remainingRounds: config.repairs - round });
      if (round === config.repairs) break;
      const repairResults = await Promise.allSettled(repairRoles.map(role => team!.enqueue(role, round + 1,
        builderPrompt(role, `Repair your owned file using these observed failures. Keep the spec as authority; tests are frozen.\n${diagnostics}`))));
      taskFailures = repairResults.filter(r => r.status === 'rejected').map(r => errorMessage(r.reason));
    }
    if (result.status !== 'passed') {
      if (!result.buildable) await restore();
      result.status = result.buildable ? 'partial' : 'failed';
      result.error = 'Repair limit reached; see diagnostics. Output has not passed its generated acceptance tests.';
    }
  } catch (error) {
    result.error = errorMessage(error);
    trace.write('run.error', { error: result.error });
    await restore();
    result.status = result.buildable ? 'partial' : 'failed';
  } finally {
    team?.stop();
    if (team) {
      result.providerCalls = team.policy.calls;
      result.peakRequests = team.policy.gate.peak;
      result.estimatedSpentUsd = team.policy.spentUsd;
      await writeFile(join(outdir, '.factory/state.json'), JSON.stringify({
        contract: team.state.contract, revision: team.state.revision,
        tasks: [...team.state.tasks.values()].map(({ prompt, answer, ...task }) => task),
        diagnostics: team.state.diagnostics, testSha256: frozenTest ? hash(frozenTest) : null,
      }, null, 2) + '\n');
    }
    await writeFile(join(outdir, '.factory/result.json'), JSON.stringify(result, null, 2) + '\n');
    trace.write('run.end', { startTime, endTime: new Date().toISOString(), ...result });
  }
  return result;
}
