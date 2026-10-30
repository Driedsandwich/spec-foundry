import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cli, ok, fail, temp } from './helpers.mjs';

test('02 / aggregate, filter after aggregation, ties, CRLF and blank physical lines', async t => {
  const dir = await temp(t), file = join(dir, 'sales data.jsonl');
  const input = '\r\n{"sku":"B","qty":4}\r\n \t\r\n{"sku":"A","qty":3}\n{"sku":"B","qty":-1}\n{"sku":"C","qty":-2}\n{"sku":"Z","qty":0}\n';
  await writeFile(file, input);
  ok(await cli(['report','--input',file]), { rows:[{sku:'A',total:3},{sku:'B',total:3},{sku:'Z',total:0}], records:5 });
  ok(await cli(['report','--min-total','4','--input','sales data.jsonl'], '', dir), {rows:[],records:5});
  ok(await cli(['report','--input',file,'--min-total','3']), {rows:[{sku:'A',total:3},{sku:'B',total:3}],records:5});
  assert.equal(await readFile(file,'utf8'),input);
});
test('02 / empty input, SKU and quantity boundaries', async t => {
  const file = join(await temp(t), 'input');
  await writeFile(file, ' \n\r\n');
  ok(await cli(['report','--input',file]), {rows:[],records:0});
  await writeFile(file, '{"sku":"A123456789012345","qty":1000}\n{"sku":"A123456789012345","qty":-1000}');
  ok(await cli(['report','--input',file]), {rows:[{sku:'A123456789012345',total:0}],records:2});
});
test('02 / first invalid physical line, no partial results', async t => {
  const file = join(await temp(t), 'input');
  for (const bad of ['{','null','[]','{"sku":"a","qty":1}','{"sku":"A","qty":true}', '{"sku":"A","qty":1001}', '{"sku":"A","qty":-1001}', '{"sku":"A","qty":1.5}', '{"sku":"A"}', '{"sku":"A","qty":"1"}', '{"sku":"A","qty":1,"extra":0}', '{"sku":"A1234567890123456","qty":1}']) {
    await writeFile(file, '\n{"sku":"OK","qty":2}\n\n'+bad+'\n{');
    fail(await cli(['report','--input',file]),3,'INVALID_RECORD',{line:4});
  }
});
test('02 / usage before I/O; missing and directory inputs', async t => {
  const dir = await temp(t), missing = join(dir,'missing');
  for (const args of [[],['report'],['report','--input'],['report','--input',''],['report','--input',missing,'--input',missing],['report','--input',missing,'--min-total','01'], ['report','--input',missing,'--min-total','-1'], ['report','--input',missing,'--min-total','1.2'], ['report','--input',missing,'--min-total','1000000001'], ['report','--input',missing,'--min-total','0','--min-total','1'], ['report','--input',missing,'--wat']]) {
    fail(await cli(args),2,'USAGE');
  }
  fail(await cli(['report','--input',missing]),4,'IO_ERROR');
  fail(await cli(['report','--input',dir]),4,'IO_ERROR');
});

test('02 / ASCII tie order and maximum accepted filter', async t => {
  const file=join(await temp(t),'order');
  await writeFile(file,['A_','AA','A0','A-'].map(sku=>JSON.stringify({sku,qty:1})).join('\n'));
  ok(await cli(['report','--input',file]),{rows:[{sku:'A-',total:1},{sku:'A0',total:1},{sku:'AA',total:1},{sku:'A_',total:1}],records:4});
  ok(await cli(['report','--input',file,'--min-total','1000000000']),{rows:[],records:4});
});
