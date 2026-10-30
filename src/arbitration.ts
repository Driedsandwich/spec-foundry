export interface Decision {
  testName: string;
  verdict: 'test' | 'code' | 'uncertain';
  specQuote: string;
  reason: string;
  repair: string;
}
export interface Arbitration { decisions: Decision[] }

// Only top-level TAP cases can be individually excluded. Nested suite failures,
// process errors and incomplete output remain blocking unless repaired.
export function failedTests(output: string): string[] {
  return [...output.matchAll(/^not ok \d+ - (.+)$/gm)].map(m => m[1]!);
}

export function validateArbitration(value: unknown, spec: string): Arbitration {
  if (!value || typeof value !== 'object' || !('decisions' in value) || !Array.isArray(value.decisions) ||
      !value.decisions.length) throw new Error('Arbiter must return nonempty decisions');
  const names = new Set<string>();
  for (const d of value.decisions) {
    if (!d || !['test', 'code', 'uncertain'].includes(d.verdict) ||
        !['testName', 'specQuote', 'reason', 'repair'].every(k => typeof d[k] === 'string' && d[k].trim()) ||
        names.has(d.testName)) throw new Error('Invalid or duplicate arbiter decision');
    if (d.specQuote.trim().length < 8 || !spec.includes(d.specQuote)) {
      throw new Error('Arbiter evidence must quote the original spec exactly (at least 8 characters)');
    }
    names.add(d.testName);
  }
  return value as Arbitration;
}

export function validateCoverage(arbitration: Arbitration, failures: string[]): void {
  const names = arbitration.decisions.map(d => d.testName);
  if (new Set(failures).size !== failures.length || names.length !== failures.length ||
      names.some(name => !failures.includes(name))) {
    throw new Error('Arbiter must adjudicate each unique observed failing test exactly once');
  }
}

export function testNamePattern(excluded: string[]): string {
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return excluded.length ? `^(?:${excluded.map(escape).join('|')})$` : '(?!)';
}

export function passedAdjudicatedRun(ok: boolean, output: string, excluded: string[]): boolean {
  const count = (label: string) => Number(output.match(new RegExp(`^# ${label} (\\d+)$`, 'm'))?.[1] ?? 0);
  const skipped = [...output.matchAll(/^ok \d+ - (.*?) # SKIP test name matches skip pattern$/gm)].map(m => m[1]!);
  return ok && count('pass') > 0 && count('fail') === 0 && count('cancelled') === 0 && count('todo') === 0 &&
    count('tests') === count('pass') + count('skipped') && count('skipped') === skipped.length &&
    // Node 22 reports filtered cases as SKIP; newer Node releases omit them.
    (skipped.length === 0 || skipped.length === excluded.length) && skipped.every(name => excluded.includes(name));
}

// Stored alongside the original tests so npm test uses the same, explicit
// exclusions as integration. No shell interpolation of model-generated names.
export function adjudicatedRunner(excluded: string[], hasContract: boolean): string {
  return `import { spawnSync } from 'node:child_process';
const args = ${JSON.stringify(['--test', '--test-reporter=tap', `--test-skip-pattern=${testNamePattern(excluded)}`,
    'tests/acceptance.test.mjs', ...(hasContract ? ['tests/contract.test.mjs'] : [])])};
console.error('Spec-backed exclusions: ' + ${JSON.stringify(JSON.stringify(excluded))});
const result = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 4000000 });
process.stdout.write(result.stdout ?? ''); process.stderr.write(result.stderr ?? '');
const passed = ${passedAdjudicatedRun.toString()};
process.exitCode = passed(result.status === 0, result.stdout ?? '', ${JSON.stringify(excluded)}) ? 0 : 1;
`;
}
