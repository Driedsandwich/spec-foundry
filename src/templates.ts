import type { Kind, Contract } from './types.js';

export const cliProtocol = `export interface CliResult { code: number; stdout: string; stderr: string }
`;
export const httpProtocol = `export interface ApiRequest {
  method: string; url: string; headers: Record<string, string | string[] | undefined>; body: string;
}
export interface ApiResult { status: number; body: unknown; headers?: Record<string, string> }
`;
export const cliMain = `import { validateArgs, execute } from './domain.js';
import type { CliResult } from './protocol.js';
function finish(result: CliResult): void {
  process.stdout.write(result.stdout); process.stderr.write(result.stderr); process.exitCode = result.code;
}
const args = process.argv.slice(2);
const invalid = validateArgs(args);
if (invalid) finish(invalid);
else {
  let input = ''; process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) input += chunk;
  finish(await execute(args, input));
}
`;
export const fileCliMain = cliMain.replace("let input = ''; process.stdin.setEncoding('utf8');\n  for await (const chunk of process.stdin) input += chunk;", "const input = ''; // File-only commands must not wait for stdin EOF.");
export const httpMain = `import { createServer } from 'node:http';
import { handle } from './domain.js';
const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid PORT');
const server = createServer(async (req, res) => {
  try {
    let body = ''; req.setEncoding('utf8');
    for await (const chunk of req) body += chunk;
    const result = await handle({ method: req.method ?? 'GET', url: req.url ?? '/', headers: req.headers, body });
    res.writeHead(result.status, { 'Content-Type': 'application/json', ...result.headers });
    res.end(JSON.stringify(result.body));
  } catch {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { code: 'INTERNAL_ERROR' } }));
  }
});
server.listen(port, '127.0.0.1', () => {
  const address = server.address();
  if (address && typeof address === 'object') console.log(JSON.stringify({ port: address.port }));
});
process.on('SIGTERM', () => { server.close(); });
`;

export function template(kind: Kind, inputMode: Contract['inputMode'] = 'stdin'): Record<string, string> {
  return {
    'package.json': JSON.stringify({ name: 'factory-output', version: '1.0.0', private: true, type: 'module',
      engines: { node: '>=22' }, scripts: { build: 'tsc -p tsconfig.json', start: 'node dist/main.js',
        test: 'npm run build && node --test tests/*.test.mjs' },
      devDependencies: { '@types/node': '22.20.5', typescript: '5.9.3' } }, null, 2) + '\n',
    'tsconfig.json': JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'NodeNext',
      moduleResolution: 'NodeNext', strict: true, skipLibCheck: false, noEmitOnError: true,
      outDir: 'dist', rootDir: 'src', types: ['node'] }, include: ['src/**/*.ts'] }, null, 2) + '\n',
    '.gitignore': 'node_modules/\ndist/\n',
    'src/protocol.ts': kind === 'cli' ? cliProtocol : httpProtocol,
    'src/main.ts': kind === 'cli' ? (inputMode === 'stdin' ? cliMain : fileCliMain) : httpMain,
    'src/domain.ts': kind === 'cli' ? `import type { CliResult } from './protocol.js';
export function validateArgs(_args: string[]): CliResult | null { return null; }
export async function execute(_args: string[], _input: string): Promise<CliResult> {
  return { code: 1, stdout: '', stderr: '{"error":{"code":"NOT_IMPLEMENTED"}}\\n' };
}
` : `import type { ApiRequest, ApiResult } from './protocol.js';
export async function handle(_req: ApiRequest): Promise<ApiResult> {
  return { status: 501, body: { error: { code: 'NOT_IMPLEMENTED' } } };
}
`,
  };
}

export function moduleBoundary(kind: Kind, inputMode: Contract['inputMode'] = 'stdin'): string {
  return kind === 'cli' ?
    `src/domain.ts exports validateArgs(args: string[]): CliResult | null and async execute(args: string[], input: string): Promise<CliResult>. args is process.argv.slice(2), INCLUDING the command token: count every command, flag and value. src/main.ts validates arguments first, ${inputMode === 'stdin' ? 'then collects UTF-8 stdin' : 'NEVER reads or waits for stdin; passes empty input'}, calls execute, writes result.stdout/stderr exactly and sets exit code. Domain may use node:fs for spec-required files. Do not reject values allowed by the spec or add restrictions (for example negative zero) not present in it.` :
    'src/domain.ts exports async handle(req: ApiRequest): Promise<ApiResult>. It owns routing, validation and state. src/main.ts owns node:http transport, PORT, bind address, ready line, body collection and JSON response serialization. Preserve headers and raw URL; domain handles routing precedence.';
}
