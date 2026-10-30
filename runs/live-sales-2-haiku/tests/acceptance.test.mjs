import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cli} from './helpers.mjs';
import {writeFileSync, mkdirSync, rmSync, readFileSync} from 'node:fs';
import {join} from 'node:path';

const tmpdir = join(process.cwd(), '.test-scratch');

test('setup scratch directory', (t) => {
  try { rmSync(tmpdir, {recursive: true}); } catch {}
  mkdirSync(tmpdir, {recursive: true});
});

test('minimal invocation with valid single record', async (t) => {
  const inputPath = join(tmpdir, 'minimal.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":5}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, {rows: [{sku: 'A', total: 5}], records: 1});
});

test('with explicit min-total of 0', async (t) => {
  const inputPath = join(tmpdir, 'mintotal-0.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":3}\n');
  const result = await cli(['report', '--input', inputPath, '--min-total', '0']);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, {rows: [{sku: 'A', total: 3}], records: 1});
});

test('flags in reverse order', async (t) => {
  const inputPath = join(tmpdir, 'reverse-order.jsonl');
  writeFileSync(inputPath, '{"sku":"B","qty":2}\n');
  const result = await cli(['report', '--min-total', '1', '--input', inputPath]);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, {rows: [{sku: 'B', total: 2}], records: 1});
});

test('aggregates multiple records for same SKU', async (t) => {
  const inputPath = join(tmpdir, 'aggregate.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":3}\n{"sku":"A","qty":2}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, {rows: [{sku: 'A', total: 5}], records: 2});
});

test('handles negative quantities as returns', async (t) => {
  const inputPath = join(tmpdir, 'negative.jsonl');
  writeFileSync(inputPath, '{"sku":"B","qty":3}\n{"sku":"A","qty":3}\n{"sku":"B","qty":-1}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, {rows: [{sku: 'A', total: 3}, {sku: 'B', total: 2}], records: 3});
});

test('sorts by total descending then SKU ascending', async (t) => {
  const inputPath = join(tmpdir, 'sort.jsonl');
  writeFileSync(inputPath, '{"sku":"C","qty":1}\n{"sku":"A","qty":5}\n{"sku":"B","qty":5}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, {rows: [{sku: 'A', total: 5}, {sku: 'B', total: 5}, {sku: 'C', total: 1}], records: 3});
});

test('filters by min-total greater than 0', async (t) => {
  const inputPath = join(tmpdir, 'min-filter.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":10}\n{"sku":"B","qty":5}\n{"sku":"C","qty":2}\n');
  const result = await cli(['report', '--input', inputPath, '--min-total', '5']);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, {rows: [{sku: 'A', total: 10}, {sku: 'B', total: 5}], records: 3});
});

test('records count includes all nonblank lines before filtering', async (t) => {
  const inputPath = join(tmpdir, 'records-count.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":100}\n{"sku":"B","qty":1}\n{"sku":"C","qty":1}\n');
  const result = await cli(['report', '--input', inputPath, '--min-total', '50']);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, {rows: [{sku: 'A', total: 100}], records: 3});
});

test('ignores whitespace-only lines', async (t) => {
  const inputPath = join(tmpdir, 'whitespace.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":2}\n   \n\t\n{"sku":"B","qty":3}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, {rows: [{sku: 'B', total: 3}, {sku: 'A', total: 2}], records: 2});
});

test('empty file yields empty rows and 0 records', async (t) => {
  const inputPath = join(tmpdir, 'empty.jsonl');
  writeFileSync(inputPath, '');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, {rows: [], records: 0});
});

test('file with only blank lines yields empty rows and 0 records', async (t) => {
  const inputPath = join(tmpdir, 'only-blank.jsonl');
  writeFileSync(inputPath, '   \n\n  \t  \n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, {rows: [], records: 0});
});

test('handles CRLF line endings by removing terminal CR', async (t) => {
  const inputPath = join(tmpdir, 'crlf.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":7}\r\n{"sku":"B","qty":4}\r\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, {rows: [{sku: 'A', total: 7}, {sku: 'B', total: 4}], records: 2});
});

test('SKU matches [A-Z][A-Z0-9_-]{0,15} pattern', async (t) => {
  const inputPath = join(tmpdir, 'sku-valid.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":1}\n{"sku":"Z9_-A","qty":1}\n{"sku":"ABCDEFGHIJKLMNOP","qty":1}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout.trim());
  assert.equal(output.records, 3);
  assert.equal(output.rows.length, 3);
});

test('qty bounds: -1000 to 1000 inclusive', async (t) => {
  const inputPath = join(tmpdir, 'qty-bounds.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":-1000}\n{"sku":"B","qty":1000}\n{"sku":"C","qty":0}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, {rows: [{sku: 'B', total: 1000}, {sku: 'C', total: 0}, {sku: 'A', total: -1000}], records: 3});
});

test('min-total boundary: N=1000000000', async (t) => {
  const inputPath = join(tmpdir, 'max-min-total.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":1000000000}\n');
  const result = await cli(['report', '--input', inputPath, '--min-total', '1000000000']);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, {rows: [{sku: 'A', total: 1000000000}], records: 1});
});

test('USAGE error: missing --input flag', async (t) => {
  const result = await cli(['report', '--min-total', '5']);
  assert.equal(result.code, 2);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'USAGE'}});
});

test('USAGE error: duplicate --input flag', async (t) => {
  const inputPath = join(tmpdir, 'dup-input.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":1}\n');
  const result = await cli(['report', '--input', inputPath, '--input', inputPath]);
  assert.equal(result.code, 2);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'USAGE'}});
});

test('USAGE error: duplicate --min-total flag', async (t) => {
  const inputPath = join(tmpdir, 'dup-mintotal.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":1}\n');
  const result = await cli(['report', '--input', inputPath, '--min-total', '1', '--min-total', '2']);
  assert.equal(result.code, 2);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'USAGE'}});
});

test('USAGE error: unknown flag', async (t) => {
  const inputPath = join(tmpdir, 'unknown-flag.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":1}\n');
  const result = await cli(['report', '--input', inputPath, '--unknown']);
  assert.equal(result.code, 2);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'USAGE'}});
});

test('USAGE error: missing value for --input', async (t) => {
  const result = await cli(['report', '--input']);
  assert.equal(result.code, 2);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'USAGE'}});
});

test('USAGE error: missing value for --min-total', async (t) => {
  const inputPath = join(tmpdir, 'missing-value.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":1}\n');
  const result = await cli(['report', '--input', inputPath, '--min-total']);
  assert.equal(result.code, 2);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'USAGE'}});
});

test('USAGE error: invalid --min-total format (leading zero)', async (t) => {
  const inputPath = join(tmpdir, 'invalid-min.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":1}\n');
  const result = await cli(['report', '--input', inputPath, '--min-total', '01']);
  assert.equal(result.code, 2);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'USAGE'}});
});

test('USAGE error: --min-total exceeds 1000000000', async (t) => {
  const inputPath = join(tmpdir, 'exceed-max.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":1}\n');
  const result = await cli(['report', '--input', inputPath, '--min-total', '1000000001']);
  assert.equal(result.code, 2);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'USAGE'}});
});

test('USAGE error: --min-total negative', async (t) => {
  const inputPath = join(tmpdir, 'neg-min.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":1}\n');
  const result = await cli(['report', '--input', inputPath, '--min-total', '-5']);
  assert.equal(result.code, 2);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'USAGE'}});
});

test('USAGE error: extra positional argument', async (t) => {
  const inputPath = join(tmpdir, 'extra-pos.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":1}\n');
  const result = await cli(['report', '--input', inputPath, 'extra']);
  assert.equal(result.code, 2);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'USAGE'}});
});

test('USAGE error: wrong command', async (t) => {
  const inputPath = join(tmpdir, 'wrong-cmd.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":1}\n');
  const result = await cli(['summary', '--input', inputPath]);
  assert.equal(result.code, 2);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'USAGE'}});
});

test('IO_ERROR: file does not exist', async (t) => {
  const result = await cli(['report', '--input', join(tmpdir, 'nonexistent.jsonl')]);
  assert.equal(result.code, 4);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'IO_ERROR'}});
});

test('IO_ERROR: input is a directory', async (t) => {
  const dirPath = join(tmpdir, 'isdir');
  mkdirSync(dirPath, {recursive: true});
  const result = await cli(['report', '--input', dirPath]);
  assert.equal(result.code, 4);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'IO_ERROR'}});
});

test('INVALID_RECORD: malformed JSON', async (t) => {
  const inputPath = join(tmpdir, 'bad-json.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":1}\n{invalid json}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 3);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'INVALID_RECORD', line: 2}});
});

test('INVALID_RECORD: line number counts blank lines', async (t) => {
  const inputPath = join(tmpdir, 'blank-line-count.jsonl');
  writeFileSync(inputPath, '   \n\n{invalid}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 3);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'INVALID_RECORD', line: 3}});
});

test('INVALID_RECORD: missing sku field', async (t) => {
  const inputPath = join(tmpdir, 'missing-sku.jsonl');
  writeFileSync(inputPath, '{"qty":5}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 3);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'INVALID_RECORD', line: 1}});
});

test('INVALID_RECORD: missing qty field', async (t) => {
  const inputPath = join(tmpdir, 'missing-qty.jsonl');
  writeFileSync(inputPath, '{"sku":"A"}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 3);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'INVALID_RECORD', line: 1}});
});

test('INVALID_RECORD: extra field in object', async (t) => {
  const inputPath = join(tmpdir, 'extra-field.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":5,"extra":"field"}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 3);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'INVALID_RECORD', line: 1}});
});

test('INVALID_RECORD: sku is not a string', async (t) => {
  const inputPath = join(tmpdir, 'sku-not-string.jsonl');
  writeFileSync(inputPath, '{"sku":123,"qty":5}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 3);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'INVALID_RECORD', line: 1}});
});

test('INVALID_RECORD: qty is not an integer', async (t) => {
  const inputPath = join(tmpdir, 'qty-not-int.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":5.5}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 3);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'INVALID_RECORD', line: 1}});
});

test('INVALID_RECORD: qty string instead of number', async (t) => {
  const inputPath = join(tmpdir, 'qty-string.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":"5"}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 3);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'INVALID_RECORD', line: 1}});
});

test('INVALID_RECORD: qty exceeds 1000', async (t) => {
  const inputPath = join(tmpdir, 'qty-exceed.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":1001}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 3);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'INVALID_RECORD', line: 1}});
});

test('INVALID_RECORD: qty below -1000', async (t) => {
  const inputPath = join(tmpdir, 'qty-below.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":-1001}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 3);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'INVALID_RECORD', line: 1}});
});

test('INVALID_RECORD: sku empty string', async (t) => {
  const inputPath = join(tmpdir, 'sku-empty.jsonl');
  writeFileSync(inputPath, '{"sku":"","qty":5}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 3);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'INVALID_RECORD', line: 1}});
});

test('INVALID_RECORD: sku starts with lowercase', async (t) => {
  const inputPath = join(tmpdir, 'sku-lowercase.jsonl');
  writeFileSync(inputPath, '{"sku":"a","qty":5}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 3);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'INVALID_RECORD', line: 1}});
});

test('INVALID_RECORD: sku exceeds 16 characters', async (t) => {
  const inputPath = join(tmpdir, 'sku-toolong.jsonl');
  writeFileSync(inputPath, '{"sku":"ABCDEFGHIJKLMNOPQ","qty":5}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 3);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'INVALID_RECORD', line: 1}});
});

test('INVALID_RECORD: sku contains invalid character', async (t) => {
  const inputPath = join(tmpdir, 'sku-invalid-char.jsonl');
  writeFileSync(inputPath, '{"sku":"A@B","qty":5}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 3);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'INVALID_RECORD', line: 1}});
});

test('INVALID_RECORD: JSON is array instead of object', async (t) => {
  const inputPath = join(tmpdir, 'json-array.jsonl');
  writeFileSync(inputPath, '["sku","qty"]\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 3);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'INVALID_RECORD', line: 1}});
});

test('error precedence: invocation errors before file I/O', async (t) => {
  const result = await cli(['report', '--input', join(tmpdir, 'nonexistent.jsonl'), '--unknown']);
  assert.equal(result.code, 2);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'USAGE'}});
});

test('file with multiple records, complex aggregation and filtering', async (t) => {
  const inputPath = join(tmpdir, 'complex.jsonl');
  const lines = [
    '{"sku":"SKU1","qty":100}',
    '{"sku":"SKU2","qty":50}',
    '{"sku":"SKU1","qty":25}',
    '   ',
    '{"sku":"SKU3","qty":30}',
    '{"sku":"SKU2","qty":-10}',
    '{"sku":"SKU3","qty":-5}',
  ];
  writeFileSync(inputPath, lines.join('\n') + '\n');
  const result = await cli(['report', '--input', inputPath, '--min-total', '50']);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout.trim());
  assert.deepEqual(output, {
    rows: [{sku: 'SKU1', total: 125}, {sku: 'SKU2', total: 40}],
    records: 6
  });
});

test('validate entire file before returning result', async (t) => {
  const inputPath = join(tmpdir, 'validate-all.jsonl');
  writeFileSync(inputPath, '{"sku":"A","qty":5}\n{invalid}\n{"sku":"B","qty":3}\n');
  const result = await cli(['report', '--input', inputPath]);
  assert.equal(result.code, 3);
  assert.equal(result.stdout, '');
  const error = JSON.parse(result.stderr.trim());
  assert.deepEqual(error, {error: {code: 'INVALID_RECORD', line: 2}});
});

test('cleanup scratch directory', (t) => {
  rmSync(tmpdir, {recursive: true});
});
