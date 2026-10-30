import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { cli } from './helpers.mjs';
const examples = [{"args":["merge","--base","base.json","--patch","patch.json","--out","out.json"],"input":"","code":0,"files":[{"path":"base.json","content":"{\"a\":1,\"b\":{\"x\":1},\"c\":3}"},{"path":"patch.json","content":"{\"b\":{\"y\":2},\"c\":null}"}]},{"args":["merge","--patch","patch.json","--base","base.json","--out","out.json"],"input":"","code":0,"files":[{"path":"base.json","content":"{\"x\":10}"},{"path":"patch.json","content":"{\"y\":20}"}]},{"args":["merge","--out","out.json","--base","base.json","--patch","patch.json"],"input":"","code":0,"files":[{"path":"base.json","content":"{}"},{"path":"patch.json","content":"{}"}]},{"args":["merge","--base","base.json","--patch","patch.json","--out","out.json","--base","base.json"],"input":"","code":2,"files":[{"path":"base.json","content":"{}"},{"path":"patch.json","content":"{}"}]},{"args":["merge","--base","base.json"],"input":"","code":2,"files":[{"path":"base.json","content":"{}"}]},{"args":["merge","--base","base.json","--patch","patch.json","--out","out.json","extra"],"input":"","code":2,"files":[{"path":"base.json","content":"{}"},{"path":"patch.json","content":"{}"}]},{"args":["merge","--base","base.json","--patch","patch.json","--out","out.json"],"input":"","code":3,"files":[{"path":"base.json","content":"{invalid json}"},{"path":"patch.json","content":"{}"}]},{"args":["merge","--base","base.json","--patch","patch.json","--out","out.json"],"input":"","code":3,"files":[{"path":"base.json","content":"[1,2,3]"},{"path":"patch.json","content":"{}"}]},{"args":["merge","--base","base.json","--patch","patch.json","--out","out.json"],"input":"","code":4,"files":[{"path":"base.json","content":"{}"}]},{"args":["merge","--base",".","--patch","patch.json","--out","out.json"],"input":"","code":2,"files":[{"path":"patch.json","content":"{}"}]},{"args":["merge","--base","base.json","--patch","base.json","--out","out.json"],"input":"","code":2,"files":[{"path":"base.json","content":"{}"}]},{"args":["merge","--base","base.json","--patch","patch.json","--out","base.json"],"input":"","code":2,"files":[{"path":"base.json","content":"{}"},{"path":"patch.json","content":"{}"}]}];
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
