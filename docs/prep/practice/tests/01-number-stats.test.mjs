import test from 'node:test';
import { cli, ok, fail } from './helpers.mjs';

test('01 / signed integers, duplicates, empty and boundaries', async () => {
  ok(await cli(['stats'], ' [3,-2,3,0]\n'), { count:4, sum:4, min:-2, max:3 });
  ok(await cli(['stats'], '[]'), { count:0, sum:0, min:null, max:null });
  ok(await cli(['stats'], '[-1000000,1000000]'), { count:2, sum:0, min:-1000000, max:1000000 });
  ok(await cli(['stats'], JSON.stringify(Array(1000).fill(1000000))), { count:1000, sum:1000000000, min:1000000, max:1000000 });
});
test('01 / explicit pretty output', async () => {
  ok(await cli(['stats','--pretty'], '[0]'), { count:1, sum:0, min:0, max:0 }, true);
});
test('01 / malformed and semantically invalid JSON', async () => {
  for (const input of ['', '[1,]', '{']) fail(await cli(['stats'], input), 3, 'INVALID_JSON');
  for (const input of ['null','{}','[true]','["1"]','[1.5]','[null]','[[1]]','[1000001]','[-1000001]', JSON.stringify(Array(1001).fill(0))]) {
    fail(await cli(['stats'], input), 3, 'INVALID_INPUT');
  }
});
test('01 / invocation validation precedes JSON parsing', async () => {
  for (const args of [[], ['other'], ['stats','--x'], ['stats','x'], ['stats','--pretty','--pretty']]) {
    fail(await cli(args, '{'), 2, 'USAGE');
  }
});
