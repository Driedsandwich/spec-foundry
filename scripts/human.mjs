import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const [file, ...note] = process.argv.slice(2);
if (!file || !note.length) {
  console.error('Usage: npm run human -- <log.jsonl> <description of human step>'); process.exitCode = 2;
} else {
  const path = resolve(file); mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, JSON.stringify({ time: new Date().toISOString(), actor: 'operator', action: 'intervention', note: note.join(' ') }) + '\n');
  console.log(`Logged human step in ${path}`);
}
