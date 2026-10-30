import test from 'node:test';
import assert from 'node:assert/strict';
import { cli } from './helpers.mjs';

test('statistics, duplicates, zero and empty input', async () => {
  for (const [input, expected] of [
    ['[3,-2,3,0]', {count:4,sum:4,min:-2,max:3}], ['[]', {count:0,sum:0,min:null,max:null}],
    ['[0]', {count:1,sum:0,min:0,max:0}], ['[-1000000,1000000]', {count:2,sum:0,min:-1000000,max:1000000}],
  ]) {
    const result = await cli(['stats'], input);
    assert.equal(result.code, 0); assert.equal(result.stderr, '');
    assert.deepEqual(JSON.parse(result.stdout), expected);
    assert.equal(result.stdout, JSON.stringify(JSON.parse(result.stdout)) + '\n');
  }
});
test('pretty output and validation precedence', async () => {
  const result = await cli(['stats', '--pretty'], '[0]');
  assert.equal(result.stdout, JSON.stringify({count:1,sum:0,min:0,max:0}, null, 2) + '\n');
  for (const [args, input, code, error] of [
    [[], '{', 2, 'USAGE'], [['stats','--pretty','--pretty'], '', 2, 'USAGE'],
    [['stats'], '', 3, 'INVALID_JSON'], [['stats'], '[true]', 3, 'INVALID_INPUT'],
    [['stats'], '[1000001]', 3, 'INVALID_INPUT'], [['stats'], '[1.5]', 3, 'INVALID_INPUT'],
    [['stats'], 'null', 3, 'INVALID_INPUT'],
  ]) {
    const r = await cli(args, input);
    assert.equal(r.code, code); assert.equal(r.stdout, '');
    assert.equal(r.stderr, JSON.stringify({error:{code:error}}) + '\n');
  }
});
