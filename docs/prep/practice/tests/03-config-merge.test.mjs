import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cli, ok, fail, temp } from './helpers.mjs';
async function fixture(t, base='{"z":0,"a":1,"b":{"x":1},"c":3}', patch='{"b":{"y":2},"c":null,"d":[1,2]}') {
  const dir = await temp(t);
  await writeFile(join(dir,'base file'),base); await writeFile(join(dir,'patch'),patch);
  await writeFile(join(dir,'out'),'SENTINEL\n');
  return { dir, args:['merge','--base','base file','--patch','patch','--out','out'], base, patch };
}
test('03 / shallow replace, delete, sorted output and immutable inputs', async t => {
  const f=await fixture(t); ok(await cli(f.args,'',f.dir),{written:true});
  assert.equal(await readFile(join(f.dir,'out'),'utf8'),'{"a":1,"b":{"y":2},"d":[1,2],"z":0}\n');
  assert.equal(await readFile(join(f.dir,'base file'),'utf8'),f.base);
  assert.equal(await readFile(join(f.dir,'patch'),'utf8'),f.patch);
});
test('03 / prototype-like keys are ordinary own properties', async t => {
  const f=await fixture(t,'{"__proto__":{"x":1},"constructor":2,"toString":3}', '{"__proto__":{"safe":true},"constructor":null,"missing":null}');
  ok(await cli(f.args,'',f.dir),{written:true});
  assert.equal(await readFile(join(f.dir,'out'),'utf8'),'{"__proto__":{"safe":true},"toString":3}\n');
});
test('03 / empty patch, new output, alternate flag order', async t => {
  const f=await fixture(t,'{}','{}');
  ok(await cli(['merge','--out','new out','--patch','patch','--base','base file'],'',f.dir),{written:true});
  assert.equal(await readFile(join(f.dir,'new out'),'utf8'),'{}\n');
});
test('03 / validation failures preserve output bytes', async t => {
  const f=await fixture(t);
  for (const [base,patch,code] of [['{','{}','INVALID_JSON'],['[]','{}','INVALID_INPUT'],['null','{','INVALID_INPUT'],['{}','{','INVALID_JSON'],['{}','false','INVALID_INPUT']]) {
    await writeFile(join(f.dir,'base file'),base); await writeFile(join(f.dir,'patch'),patch);
    fail(await cli(f.args,'',f.dir),3,code);
    assert.equal(await readFile(join(f.dir,'out'),'utf8'),'SENTINEL\n');
  }
});
test('03 / usage, path overlap, read and write errors', async t => {
  const f=await fixture(t);
  for (const args of [[],['merge'],[...f.args,'--wat'],[...f.args,'--out','x'], ['merge','--base','base file','--patch','./base file','--out','out'], ['merge','--base','base file','--patch','patch','--out','./base file'], ['merge','--base','base file','--patch','patch','--out','./patch'], ['merge','--base','','--patch','patch','--out','out']]) fail(await cli(args,'',f.dir),2,'USAGE');
  for (const args of [['merge','--base','absent','--patch','patch','--out','out'], ['merge','--base','.','--patch','patch','--out','out'],['merge','--base','base file','--patch','patch','--out','missing/out'],['merge','--base','base file','--patch','patch','--out','.']]) fail(await cli(args,'',f.dir),4,'IO_ERROR');
  assert.equal(await readFile(join(f.dir,'out'),'utf8'),'SENTINEL\n');
});
