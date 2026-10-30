import { runFactory } from './factory.js';

const [spec, outdir, ...rest] = process.argv.slice(2);
if (!spec || !outdir || rest.length) {
  console.error('Usage: npm run factory -- <spec.md> <new-outdir>');
  process.exitCode = 2;
} else {
  try {
    const result = await runFactory(spec, outdir);
    console.log(JSON.stringify(result, null, 2));
    // Also terminates a provider SDK still pending after a recorded task timeout.
    process.exitCode = result.status === 'passed' ? 0 : 1;
    process.stdout.write('', () => process.exit(process.exitCode));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
