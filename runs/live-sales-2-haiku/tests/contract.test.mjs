import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { cli } from './helpers.mjs';
const examples = [{"args":["report","--input","sales.jsonl"],"input":"","code":0,"files":[{"path":"sales.jsonl","content":"{\"sku\":\"B\",\"qty\":3}\n{\"sku\":\"A\",\"qty\":3}\n{\"sku\":\"B\",\"qty\":-1}\n"}]},{"args":["report","--input","sales.jsonl","--min-total","2"],"input":"","code":0,"files":[{"path":"sales.jsonl","content":"{\"sku\":\"B\",\"qty\":3}\n{\"sku\":\"A\",\"qty\":3}\n{\"sku\":\"B\",\"qty\":-1}\n"}]},{"args":["report","--min-total","1","--input","empty.jsonl"],"input":"","code":0,"files":[{"path":"empty.jsonl","content":""}]},{"args":["report","--input","whitespace.jsonl"],"input":"","code":0,"files":[{"path":"whitespace.jsonl","content":"   \n\t\n{\"sku\":\"A\",\"qty\":5}\n"}]},{"args":["report","--input","crlf.jsonl"],"input":"","code":0,"files":[{"path":"crlf.jsonl","content":"{\"sku\":\"X\",\"qty\":1}\r\n{\"sku\":\"Y\",\"qty\":2}\r\n"}]},{"args":["report","--input","nonexistent.jsonl"],"input":"","code":4,"files":[]},{"args":["report","--input"],"input":"","code":2,"files":[]},{"args":["report","--unknown","file.jsonl"],"input":"","code":2,"files":[]},{"args":["report","--input","file.jsonl","--input","other.jsonl"],"input":"","code":2,"files":[]},{"args":["report"],"input":"","code":2,"files":[]},{"args":["report","--input","bad.jsonl"],"input":"","code":3,"files":[{"path":"bad.jsonl","content":"{\"sku\":\"A\",\"qty\":1}\ninvalid json\n"}]},{"args":["report","--input","bad.jsonl"],"input":"","code":3,"files":[{"path":"bad.jsonl","content":"{\"sku\":\"A\",\"qty\":1}\n{\"sku\":\"B\"}\n"}]},{"args":["report","--input","bad.jsonl"],"input":"","code":3,"files":[{"path":"bad.jsonl","content":"{\"sku\":123,\"qty\":1}\n"}]},{"args":["report","--input","bad.jsonl"],"input":"","code":3,"files":[{"path":"bad.jsonl","content":"{\"sku\":\"invalid!\",\"qty\":1}\n"}]},{"args":["report","--input","bad.jsonl"],"input":"","code":3,"files":[{"path":"bad.jsonl","content":"{\"sku\":\"A\",\"qty\":2000}\n"}]},{"args":["report","--input","sales.jsonl","--min-total","0"],"input":"","code":0,"files":[{"path":"sales.jsonl","content":"{\"sku\":\"SKU_01\",\"qty\":100}\n{\"sku\":\"SKU_01\",\"qty\":50}\n"}]},{"args":["report","--input","sales.jsonl","--min-total","1000000000"],"input":"","code":0,"files":[{"path":"sales.jsonl","content":"{\"sku\":\"A\",\"qty\":1}\n"}]},{"args":["report","--input","case.jsonl"],"input":"","code":0,"files":[{"path":"case.jsonl","content":"{\"sku\":\"Z\",\"qty\":1}\n{\"sku\":\"A\",\"qty\":1}\n{\"sku\":\"B\",\"qty\":1}\n"}]},{"args":["report","--input","negative.jsonl"],"input":"","code":0,"files":[{"path":"negative.jsonl","content":"{\"sku\":\"A\",\"qty\":-500}\n{\"sku\":\"A\",\"qty\":600}\n"}]},{"args":["report","--input","bad.jsonl"],"input":"","code":3,"files":[{"path":"bad.jsonl","content":"{\"sku\":\"A\",\"qty\":1}\n{\"sku\":\"A\",\"qty\":1,\"extra\":\"field\"}\n"}]}];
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
