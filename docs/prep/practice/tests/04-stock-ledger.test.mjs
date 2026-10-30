import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import { cli, ok, fail, temp } from './helpers.mjs';
async function fixture(t) { const dir=await temp(t), file=join(dir,'stock store'); return {dir,file,run:(...args)=>cli(['stock','--file',file,...args])}; }
test('04 / missing list is read-only; persistence, ASCII sort, zero entries', async t => {
  const {file,run}=await fixture(t);
  ok(await run('list'),{items:[]}); await assert.rejects(access(file));
  ok(await run('adjust','Z','2','--key','z'),{sku:'Z',quantity:2,replayed:false});
  ok(await run('adjust','A','1','--key','a'),{sku:'A',quantity:1,replayed:false});
  ok(await run('adjust','Z','-2','--key','z0'),{sku:'Z',quantity:0,replayed:false});
  ok(await run('list'),{items:[{sku:'A',quantity:1},{sku:'Z',quantity:0}]});
});
test('04 / original replay survives processes; global conflicts preserve bytes', async t => {
  const {file,run}=await fixture(t);
  ok(await run('adjust','A','2','--key','k1'),{sku:'A',quantity:2,replayed:false});
  ok(await run('adjust','A','3','--key','k2'),{sku:'A',quantity:5,replayed:false});
  ok(await run('adjust','A','2','--key','k1'),{sku:'A',quantity:2,replayed:true});
  const bytes=await readFile(file);
  for (const args of [['adjust','A','3','--key','k1'],['adjust','B','2','--key','k1']]) {
    fail(await run(...args),5,'IDEMPOTENCY_CONFLICT'); assert.deepEqual(await readFile(file),bytes);
  }
  ok(await run('list'),{items:[{sku:'A',quantity:5}]});
});
test('04 / failed range checks consume no key and change no bytes', async t => {
  const {file,run}=await fixture(t);
  fail(await run('adjust','A','-1','--key','retry'),5,'OUT_OF_RANGE');
  ok(await run('adjust','A','1','--key','retry'),{sku:'A',quantity:1,replayed:false});
  const bytes=await readFile(file);
  fail(await run('adjust','A','-2','--key','bad'),5,'OUT_OF_RANGE');
  assert.deepEqual(await readFile(file),bytes);
});
test('04 / invocation, corrupt store and I/O errors', async t => {
  const {dir,file,run}=await fixture(t);
  await writeFile(file,'not a store');
  for (const args of [['adjust','A','0','--key','k'],['adjust','A','+2','--key','k'],['adjust','A','01','--key','k'],['adjust','A','1001','--key','k'],['adjust','a','1','--key','k'],['adjust','A','1','--key',''],['list','--x'],[]]) fail(await run(...args),2,'USAGE');
  fail(await run('list'),3,'CORRUPT_STORE');
  assert.equal(await readFile(file,'utf8'),'not a store');
  fail(await cli(['stock','--file',dir,'list']),4,'IO_ERROR');
});

test('04 / upper stock boundary rejects overflow without reserving a key', async t => {
  const {file,run}=await fixture(t);
  for(let n=1;n<=10;n++) ok(await run('adjust','A','1000','--key',`fill${n}`),{sku:'A',quantity:n*1000,replayed:false});
  const bytes=await readFile(file);
  fail(await run('adjust','A','1','--key','overflow'),5,'OUT_OF_RANGE');
  assert.deepEqual(await readFile(file),bytes);
  ok(await run('adjust','A','-1','--key','overflow'),{sku:'A',quantity:9999,replayed:false});
});
