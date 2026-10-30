import { validateArgs, execute } from './domain.js';
import type { CliResult } from './protocol.js';

function finish(result: CliResult): void {
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  process.exitCode = result.code;
}

const args = process.argv.slice(2);
const invalid = validateArgs(args);

if (invalid) {
  finish(invalid);
} else {
  const input = '';
  await execute(args, input).then(finish);
}
