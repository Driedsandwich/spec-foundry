import type { CliResult } from './protocol.js';
export function validateArgs(_args: string[]): CliResult | null { return null; }
export async function execute(_args: string[], _input: string): Promise<CliResult> {
  return { code: 1, stdout: '', stderr: '{"error":{"code":"NOT_IMPLEMENTED"}}\n' };
}
