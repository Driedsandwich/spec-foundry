import type { CliResult } from './protocol.js';
const fail = (code: string, exit: number): CliResult => ({
  code: exit, stdout: '', stderr: JSON.stringify({ error: { code } }) + '\n',
});
export function validateArgs(args: string[]): CliResult | null {
  return args[0] === 'stats' && (args.length === 1 || (args.length === 2 && args[1] === '--pretty'))
    ? null : fail('USAGE', 2);
}
export async function execute(args: string[], input: string): Promise<CliResult> {
  let values: unknown;
  try { values = JSON.parse(input); } catch { return fail('INVALID_JSON', 3); }
  if (!Array.isArray(values) || values.length > 1000 ||
    !values.every(x => typeof x === 'number' && Number.isInteger(x) && Math.abs(x) <= 1_000_000)) {
    return fail('INVALID_INPUT', 3);
  }
  const result = { count: values.length, sum: values.reduce((a: number, b: number) => a + b, 0),
    min: values.length ? Math.min(...values) : null, max: values.length ? Math.max(...values) : null };
  return { code: 0, stdout: JSON.stringify(result, null, args.includes('--pretty') ? 2 : undefined) + '\n', stderr: '' };
}
