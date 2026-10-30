import test from 'node:test';
import assert from 'node:assert/strict';
import { cli } from './helpers.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('usage error on missing command', () => {
  const res = cli([]);
  assert.equal(res.code, 2);
  assert.equal(res.stdout, '');
  assert.deepEqual(JSON.parse(res.stderr), { error: { code: 'USAGE' } });
});

test('usage error on unknown flag', () => {
  const res = cli(['report', '--input', 'foo.json', '--unknown', '1']);
  assert.equal(res.code, 2);
  assert.equal(res.stdout, '');
  assert.deepEqual(JSON.parse(res.stderr), { error: { code: 'USAGE' } });
});

test('usage error on duplicate flags', () => {
  const res = cli(['report', '--input', 'a.json', '--input', 'b.json']);
  assert.equal(res.code, 2);
  assert.equal(res.stdout, '');
  assert.deepEqual(JSON.parse(res.stderr), { error: { code: 'USAGE' } });
});

test('io error on missing file', () => {
  const res = cli(['report', '--input', 'nonexistent_file_xyz.json']);
  assert.equal(res.code, 4);
  assert.equal(res.stdout, '');
  assert.deepEqual(JSON.parse(res.stderr), { error: { code: 'IO_ERROR' } });
});

test('successful execution with valid jsonl', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sales-'));
  const filePath = path.join(tmpDir, 'sales.jsonl');
  const content = '{"sku":"B","qty":3}\n{"sku":"A","qty":3}\n{"sku":"B","qty":-1}\n';
  fs.writeFileSync(filePath, content, 'utf8');

  const res = cli(['report', '--input', filePath]);
  assert.equal(res.code, 0);
  assert.equal(res.stderr, '');
  assert.deepEqual(JSON.parse(res.stdout), {
    rows: [
      { sku: 'A', total: 3 },
      { sku: 'B', total: 2 }
    ],
    records: 3
  });

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
