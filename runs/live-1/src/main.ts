import { validateArgs, execute } from './domain.js';
import type { CliResult } from './protocol.js';

function finish(result: CliResult): void {
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  process.exitCode = result.code;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const invalid = validateArgs(args);
  if (invalid) {
    finish(invalid);
    return;
  }

  let input = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    input += chunk;
  }

  const result = await execute(args, input);
  finish(result);
}

main().catch((err) => {
  process.stderr.write(JSON.stringify({ error: { code: 'IO_ERROR' } }) + '\n');
  process.exitCode = 4;
});
