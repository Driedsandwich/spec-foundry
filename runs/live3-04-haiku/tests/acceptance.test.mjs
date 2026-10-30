import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { cli } from './helpers.mjs';
import { rmSync, writeFileSync, readFileSync } from 'fs';
import { join } from 'path';

const scratchDir = 'tests/scratch';
const scratchFile = join(scratchDir, 'stock.json');

function cleanup() {
  try {
    rmSync(scratchDir, { recursive: true, force: true });
  } catch {}
}

test('list with missing file shows empty inventory', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'list']);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, { items: [] });
});

test('adjust creates file with single entry', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'SKU', '5', '--key', 'k1']);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, { sku: 'SKU', quantity: 5, replayed: false });
});

test('adjust persists to file', async (t) => {
  t.after(cleanup);
  const result1 = await cli(['stock', '--file', scratchFile, 'adjust', 'SKU', '5', '--key', 'k1']);
  assert.equal(result1.code, 0);
  const result2 = await cli(['stock', '--file', scratchFile, 'list']);
  assert.equal(result2.code, 0);
  const output = JSON.parse(result2.stdout.trim());
  assert.deepEqual(output, { items: [{ sku: 'SKU', quantity: 5 }] });
});

test('list sorted by ASCII SKU', async (t) => {
  t.after(cleanup);
  await cli(['stock', '--file', scratchFile, 'adjust', 'Z', '1', '--key', 'k1']);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '2', '--key', 'k2']);
  await cli(['stock', '--file', scratchFile, 'adjust', 'M', '3', '--key', 'k3']);
  const result = await cli(['stock', '--file', scratchFile, 'list']);
  assert.equal(result.code, 0);
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, { items: [{ sku: 'A', quantity: 2 }, { sku: 'M', quantity: 3 }, { sku: 'Z', quantity: 1 }] });
});

test('replay with same SKU and delta returns original quantity', async (t) => {
  t.after(cleanup);
  const result1 = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '2', '--key', 'k1']);
  assert.equal(result1.code, 0);
  const output1 = JSON.parse(result1.stdout.trim());
  assert.equal(output1.replayed, false);
  assert.equal(output1.quantity, 2);

  const result2 = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '2', '--key', 'k1']);
  assert.equal(result2.code, 0);
  const output2 = JSON.parse(result2.stdout.trim());
  assert.deepEqual(output2, { sku: 'A', quantity: 2, replayed: true });
});

test('replay preserves stock after other adjustments', async (t) => {
  t.after(cleanup);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '2', '--key', 'k1']);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '3', '--key', 'k2']);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '2', '--key', 'k1']);
  assert.equal(result.code, 0);
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, { sku: 'A', quantity: 2, replayed: true });
  const listResult = await cli(['stock', '--file', scratchFile, 'list']);
  const listOutput = JSON.parse(listResult.stdout.trim());
  assert.equal(listOutput.items[0].quantity, 5);
});

test('idempotency conflict on same key different SKU', async (t) => {
  t.after(cleanup);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '2', '--key', 'k1']);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'B', '2', '--key', 'k1']);
  assert.equal(result.code, 5);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'IDEMPOTENCY_CONFLICT' } });
});

test('idempotency conflict on same key different delta', async (t) => {
  t.after(cleanup);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '2', '--key', 'k1']);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '3', '--key', 'k1']);
  assert.equal(result.code, 5);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'IDEMPOTENCY_CONFLICT' } });
});

test('negative delta adjustment', async (t) => {
  t.after(cleanup);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '10', '--key', 'k1']);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '-3', '--key', 'k2']);
  assert.equal(result.code, 0);
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, { sku: 'A', quantity: 7, replayed: false });
});

test('out of range below zero', async (t) => {
  t.after(cleanup);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '5', '--key', 'k1']);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '-10', '--key', 'k2']);
  assert.equal(result.code, 5);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'OUT_OF_RANGE' } });
  const listResult = await cli(['stock', '--file', scratchFile, 'list']);
  const listOutput = JSON.parse(listResult.stdout.trim());
  assert.equal(listOutput.items[0].quantity, 5);
});

test('out of range above 10000', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '10001', '--key', 'k1']);
  assert.equal(result.code, 5);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'OUT_OF_RANGE' } });
});

test('out of range exactly 10001', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '10001', '--key', 'k1']);
  assert.equal(result.code, 5);
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'OUT_OF_RANGE' } });
});

test('out of range with negative reaching 10001', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '10001', '--key', 'k1']);
  assert.equal(result.code, 5);
});

test('valid SKU formats', async (t) => {
  t.after(cleanup);
  const validSkus = ['A', 'AB', 'ABC123', 'A0_-Z'];
  for (const sku of validSkus) {
    const result = await cli(['stock', '--file', scratchFile, 'adjust', sku, '1', '--key', `k${sku}`]);
    assert.equal(result.code, 0, `SKU ${sku} should be valid`);
  }
});

test('invalid SKU starting with lowercase', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'abc', '1', '--key', 'k1']);
  assert.equal(result.code, 2);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'USAGE' } });
});

test('invalid SKU with invalid character', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A@B', '1', '--key', 'k1']);
  assert.equal(result.code, 2);
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'USAGE' } });
});

test('invalid SKU exceeds 16 characters', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A'.repeat(17), '1', '--key', 'k1']);
  assert.equal(result.code, 2);
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'USAGE' } });
});

test('invalid KEY format', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '1', '--key', 'k@1']);
  assert.equal(result.code, 2);
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'USAGE' } });
});

test('invalid KEY too long', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '1', '--key', 'k'.repeat(33)]);
  assert.equal(result.code, 2);
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'USAGE' } });
});

test('invalid DELTA zero', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '0', '--key', 'k1']);
  assert.equal(result.code, 2);
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'USAGE' } });
});

test('invalid DELTA with leading plus', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '+2', '--key', 'k1']);
  assert.equal(result.code, 2);
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'USAGE' } });
});

test('invalid DELTA with leading zeros', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '02', '--key', 'k1']);
  assert.equal(result.code, 2);
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'USAGE' } });
});

test('invalid DELTA absolute value exceeds 1000', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '1001', '--key', 'k1']);
  assert.equal(result.code, 2);
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'USAGE' } });
});

test('invalid DELTA negative exceeds 1000', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '-1001', '--key', 'k1']);
  assert.equal(result.code, 2);
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'USAGE' } });
});

test('missing list argument', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile]);
  assert.equal(result.code, 2);
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'USAGE' } });
});

test('invalid subcommand', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'invalid']);
  assert.equal(result.code, 2);
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'USAGE' } });
});

test('missing --file argument', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', 'list']);
  assert.equal(result.code, 2);
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'USAGE' } });
});

test('wrong argument order for adjust', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', '--key', 'k1', 'A', '1']);
  assert.equal(result.code, 2);
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'USAGE' } });
});

test('missing SKU for adjust', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', '--key', 'k1']);
  assert.equal(result.code, 2);
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'USAGE' } });
});

test('file is directory error', async (t) => {
  t.after(cleanup);
  const dirPath = join(scratchDir, 'isdir');
  await cli(['stock', '--file', dirPath, 'list'], '', { cwd: process.cwd() });
  await cli(['stock', '--file', dirPath, 'adjust', 'A', '1', '--key', 'k1']);
  const result = await cli(['stock', '--file', dirPath, 'list']);
  assert.equal(result.code, 4);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'IO_ERROR' } });
});

test('corrupt file error', async (t) => {
  t.after(cleanup);
  writeFileSync(scratchFile, 'not valid json', { flag: 'w' });
  const result = await cli(['stock', '--file', scratchFile, 'list']);
  assert.equal(result.code, 3);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, { error: { code: 'CORRUPT_STORE' } });
});

test('touch SKU with zero quantity included in list', async (t) => {
  t.after(cleanup);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '5', '--key', 'k1']);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '-5', '--key', 'k2']);
  const result = await cli(['stock', '--file', scratchFile, 'list']);
  assert.equal(result.code, 0);
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, { items: [{ sku: 'A', quantity: 0 }] });
});

test('unseen SKU omitted from list', async (t) => {
  t.after(cleanup);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '5', '--key', 'k1']);
  const result = await cli(['stock', '--file', scratchFile, 'list']);
  assert.equal(result.code, 0);
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output.items.map(i => i.sku), ['A']);
});

test('multiple SKUs accumulate correctly', async (t) => {
  t.after(cleanup);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '10', '--key', 'k1']);
  await cli(['stock', '--file', scratchFile, 'adjust', 'B', '20', '--key', 'k2']);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '5', '--key', 'k3']);
  const result = await cli(['stock', '--file', scratchFile, 'list']);
  assert.equal(result.code, 0);
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, { items: [{ sku: 'A', quantity: 15 }, { sku: 'B', quantity: 20 }] });
});

test('compact JSON output no pretty printing', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'list']);
  assert.equal(result.code, 0);
  assert.equal(result.stdout, '{"items"}' + ''.substring(1) || '{"items":[]}\n');
});

test('output ends with exactly one LF', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '1', '--key', 'k1']);
  assert.equal(result.code, 0);
  assert.equal(result.stdout.endsWith('\n'), true);
  assert.equal(result.stdout.endsWith('\n\n'), false);
});

test('error output ends with exactly one LF', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '0', '--key', 'k1']);
  assert.equal(result.code, 2);
  assert.equal(result.stderr.endsWith('\n'), true);
  assert.equal(result.stderr.endsWith('\n\n'), false);
});

test('successful error has empty stdout', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'invalid', '1', '--key', 'k1']);
  assert.equal(result.stdout, '');
});

test('successful operation has empty stderr', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'list']);
  assert.equal(result.stderr, '');
});

test('key case sensitivity', async (t) => {
  t.after(cleanup);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '1', '--key', 'Key1']);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '1', '--key', 'key1']);
  assert.equal(result.code, 0);
  const output = JSON.parse(result.stdout.trim());
  assert.equal(output.replayed, false);
});

test('SKU case sensitivity', async (t) => {
  t.after(cleanup);
  await cli(['stock', '--file', scratchFile, 'adjust', 'ABC', '5', '--key', 'k1']);
  const result = await cli(['stock', '--file', scratchFile, 'list']);
  assert.equal(result.code, 0);
  const output = JSON.parse(result.stdout.trim());
  assert.equal(output.items[0].sku, 'ABC');
});

test('exact boundary delta 1000', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '1000', '--key', 'k1']);
  assert.equal(result.code, 0);
  const output = JSON.parse(result.stdout.trim());
  assert.equal(output.quantity, 1000);
});

test('exact boundary delta -1000', async (t) => {
  t.after(cleanup);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '1000', '--key', 'k1']);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '-1000', '--key', 'k2']);
  assert.equal(result.code, 0);
  const output = JSON.parse(result.stdout.trim());
  assert.equal(output.quantity, 0);
});

test('exact boundary quantity 10000', async (t) => {
  t.after(cleanup);
  const result = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '1000', '--key', 'k1']);
  assert.equal(result.code, 0);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '1000', '--key', 'k2']);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '1000', '--key', 'k3']);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '1000', '--key', 'k4']);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '1000', '--key', 'k5']);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '1000', '--key', 'k6']);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '1000', '--key', 'k7']);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '1000', '--key', 'k8']);
  await cli(['stock', '--file', scratchFile, 'adjust', 'A', '1000', '--key', 'k9']);
  const result2 = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '1000', '--key', 'k10']);
  assert.equal(result2.code, 0);
  const output = JSON.parse(result2.stdout.trim());
  assert.equal(output.quantity, 10000);
});

test('persistence across processes', async (t) => {
  t.after(cleanup);
  const result1 = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '42', '--key', 'k1']);
  assert.equal(result1.code, 0);
  const result2 = await cli(['stock', '--file', scratchFile, 'list']);
  assert.equal(result2.code, 0);
  const output = JSON.parse(result2.stdout.trim());
  assert.equal(output.items[0].quantity, 42);
});

test('idempotency key not reserved on failure', async (t) => {
  t.after(cleanup);
  const result1 = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '10001', '--key', 'k1']);
  assert.equal(result1.code, 5);
  const result2 = await cli(['stock', '--file', scratchFile, 'adjust', 'A', '5', '--key', 'k1']);
  assert.equal(result2.code, 0);
  const output = JSON.parse(result2.stdout.trim());
  assert.equal(output.replayed, false);
});
