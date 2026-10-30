import test from 'node:test';
import assert from 'node:assert/strict';
import { api, equal, error } from './helpers.mjs';

test('07 / CRUD, null values, equal-value updates and recreation', async t => {
  const request=await api(t);
  error(await request('GET','/kv/theme'),404,'NOT_FOUND');
  equal(await request('PUT','/kv/theme',{value:null,expectedVersion:0}),201,{value:null,version:1});
  equal(await request('PUT','/kv/theme',{value:null,expectedVersion:1}),200,{value:null,version:2});
  equal(await request('PUT','/kv/theme',{value:{items:[1,false]},expectedVersion:2}),200,{value:{items:[1,false]},version:3});
  equal(await request('PUT','/kv/other',{value:'separate',expectedVersion:0}),201,{value:'separate',version:1});
  equal(await request('GET','/kv/theme?ignored=1'),200,{value:{items:[1,false]},version:3});
  error(await request('DELETE','/kv/theme',{expectedVersion:2}),409,'VERSION_CONFLICT');
  equal(await request('GET','/kv/theme'),200,{value:{items:[1,false]},version:3});
  equal(await request('DELETE','/kv/theme',{expectedVersion:3}),200,{deleted:true});
  error(await request('DELETE','/kv/theme',{expectedVersion:3}),404,'NOT_FOUND');
  equal(await request('PUT','/kv/theme',{value:false,expectedVersion:0}),201,{value:false,version:1});
  equal(await request('GET','/kv/other'),200,{value:'separate',version:1});
});
test('07 / failed and concurrent compare-and-set never overwrite winners', async t => {
  const request=await api(t);
  error(await request('PUT','/kv/a',{value:1,expectedVersion:1}),409,'VERSION_CONFLICT');
  const results=await Promise.all(['left','right'].map(value=>request('PUT','/kv/a',{value,expectedVersion:0})));
  assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
  error(results.find(r=>r.status===409),409,'VERSION_CONFLICT');
  const winner=results.find(r=>r.status===201).body;
  assert.ok(['left','right'].includes(winner.value)); assert.equal(winner.version,1);
  equal(await request('GET','/kv/a'),200,winner);
  error(await request('PUT','/kv/a',{value:'lost',expectedVersion:0}),409,'VERSION_CONFLICT');
  equal(await request('GET','/kv/a'),200,winner);
});
test('07 / validation precedence and routes', async t => {
  const request=await api(t);
  for(const method of ['PUT','DELETE']) {
    error(await request(method,'/kv/a',undefined,{raw:'{',headers:{'Content-Type':'text/plain'}}),415,'UNSUPPORTED_MEDIA_TYPE');
    for(const raw of ['', '{']) error(await request(method,'/kv/a',undefined,{raw}),400,'INVALID_JSON');
  }
  for(const body of [null,[],{}, {value:1},{expectedVersion:0},{value:1,expectedVersion:true},{value:1,expectedVersion:-1},{value:1,expectedVersion:1.5},{value:1,expectedVersion:1000001},{value:1,expectedVersion:0,extra:1}]) error(await request('PUT','/kv/a',body),422,'INVALID_INPUT');
  for(const body of [{},{expectedVersion:0},{expectedVersion:'1'},{expectedVersion:1,extra:1}]) error(await request('DELETE','/kv/missing',body),422,'INVALID_INPUT');
  for(const path of ['/kv/A','/kv/','/kv/a/','/kv/'+'a'.repeat(33),'/unknown']) error(await request('PUT',path,{}),404,'NOT_FOUND');
  error(await request('POST','/kv/a',{}),405,'METHOD_NOT_ALLOWED');
  equal(await request('PUT','/kv/'+'a'.repeat(32),{value:[],expectedVersion:0}),201,{value:[],version:1});
});
