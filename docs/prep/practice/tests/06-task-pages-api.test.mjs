import test from 'node:test';
import { api, equal, error } from './helpers.mjs';

test('06 / empty list, trimmed titles, exact pages and beyond-end cursor', async t => {
  const request=await api(t);
  equal(await request('GET','/tasks'),200,{items:[],nextAfter:null});
  for(let id=1;id<=5;id++) equal(await request('POST','/tasks',{title:`  Task ${id}\n`}),201,{id,title:`Task ${id}`});
  const task=id=>({id,title:`Task ${id}`});
  equal(await request('GET','/tasks'),200,{items:[task(1),task(2)],nextAfter:2});
  equal(await request('GET','/tasks?after=2&limit=2'),200,{items:[task(3),task(4)],nextAfter:4});
  equal(await request('GET','/tasks?after=4'),200,{items:[task(5)],nextAfter:null});
  equal(await request('GET','/tasks?after=3'),200,{items:[task(4),task(5)],nextAfter:null});
  equal(await request('GET','/tasks?limit=5&after=0'),200,{items:[1,2,3,4,5].map(task),nextAfter:null});
  equal(await request('GET','/tasks?after=9007199254740991'),200,{items:[],nextAfter:null});
  equal(await request('GET','/tasks/3'),200,task(3));
  equal(await request('GET','/tasks?limit=1'),200,{items:[task(1)],nextAfter:1});
  equal(await request('POST','/tasks',{title:'Task 6'}),201,task(6));
  equal(await request('GET','/tasks?after=5'),200,{items:[task(6)],nextAfter:null});
});
test('06 / strict query grammar', async t => {
  const request=await api(t);
  for(const q of ['limit=0','limit=6','limit=01','limit=1.5','limit=','after=-1','after=01','after=9007199254740992','after=1e2','limit=2&limit=2','after=0&after=0','other=1']) error(await request('GET','/tasks?'+q),400,'INVALID_QUERY');
});
test('06 / invalid creates consume no IDs; UTF-16 length boundary', async t => {
  const request=await api(t);
  error(await request('POST','/tasks',undefined,{raw:'{',headers:{'Content-Type':'text/plain'}}),415,'UNSUPPORTED_MEDIA_TYPE');
  for(const raw of ['', '{']) error(await request('POST','/tasks',undefined,{raw}),400,'INVALID_JSON');
  for(const body of [null,[],{}, {title:''},{title:' \t\n'}, {title:1},{title:'x',id:1},{title:'x'.repeat(81)},{title:'😀'.repeat(41)}]) error(await request('POST','/tasks',body),422,'INVALID_INPUT');
  equal(await request('POST','/tasks',{title:'😀'.repeat(40)}),201,{id:1,title:'😀'.repeat(40)});
  equal(await request('POST','/tasks',{title:'x'.repeat(80)}),201,{id:2,title:'x'.repeat(80)});
});
test('06 / unknown IDs, paths and methods', async t => {
  const request=await api(t);
  for(const p of ['/tasks/1','/tasks/0','/tasks/01','/tasks/x','/tasks/9007199254740992','/tasks/','/unknown']) error(await request('GET',p),404,'NOT_FOUND');
  error(await request('DELETE','/tasks'),405,'METHOD_NOT_ALLOWED');
  error(await request('POST','/tasks/1',{}),405,'METHOD_NOT_ALLOWED');
});
