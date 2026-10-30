import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { cli } from './helpers.mjs';
const examples = [{"args":["stock","--file","inventory.json","list"],"input":"","code":0,"files":[{"path":"inventory.json","content":"{}"}]},{"args":["stock","--file","inventory.json","adjust","SKU1","2","--key","k1"],"input":"","code":0,"files":[{"path":"inventory.json","content":"{}"}]},{"args":["stock","--file","inventory.json","adjust","SKU1","2","--key","k1"],"input":"","code":0,"files":[{"path":"inventory.json","content":"{\"operations\":{\"k1\":{\"sku\":\"SKU1\",\"delta\":2,\"quantity\":2}},\"items\":{\"SKU1\":2}}"}]},{"args":["stock","--file","inventory.json","list"],"input":"","code":0,"files":[{"path":"inventory.json","content":"{\"operations\":{\"k1\":{\"sku\":\"SKU1\",\"delta\":2,\"quantity\":2}},\"items\":{\"SKU1\":2}}"}]},{"args":["stock","--file","inventory.json","adjust","A","-5","--key","k2"],"input":"","code":5,"files":[{"path":"inventory.json","content":"{}"}]},{"args":["stock","--file","inventory.json","adjust","A","10001","--key","k3"],"input":"","code":5,"files":[{"path":"inventory.json","content":"{}"}]},{"args":["stock","--file","inventory.json","adjust","A","2","--key","k1"],"input":"","code":5,"files":[{"path":"inventory.json","content":"{\"operations\":{\"k1\":{\"sku\":\"B\",\"delta\":2,\"quantity\":2}},\"items\":{\"B\":2}}"}]},{"args":["stock","--file","nonexistent.json","list"],"input":"","code":0,"files":[]},{"args":["stock","--file","bad.json","list"],"input":"","code":3,"files":[{"path":"bad.json","content":"not json"}]},{"args":["stock","--file"],"input":"","code":2,"files":[]},{"args":["stock","--file","f.json","adjust","a1B","2","--key","k1"],"input":"","code":2,"files":[]},{"args":["stock","--file","f.json","adjust","SKU1","0","--key","k1"],"input":"","code":2,"files":[]}];
for (const [index, example] of examples.entries()) {
  test('contract invocation ' + index + ': ' + JSON.stringify(example.args), async t => {
    const cwd = await mkdtemp(join(tmpdir(), 'factory invocation '));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    for (const file of example.files) {
      await mkdir(dirname(join(cwd, file.path)), { recursive: true });
      await writeFile(join(cwd, file.path), file.content);
    }
    const result = await cli(example.args, example.input, { cwd, keepStdinOpen: true });
    assert.equal(result.signal, null);
    assert.equal(result.code, example.code, result.stderr);
  });
}
