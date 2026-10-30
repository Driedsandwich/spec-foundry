import test from 'node:test';
import assert from 'node:assert/strict';
import { api, equal, error } from './helpers.mjs';

test('05 / conversion directions, identity and fractional precision', async t => {
  const request=await api(t);
  for (const [value,from,to,result] of [[0,'C','F',32],[212,'F','C',100],[-40,'F','C',-40],[1,'F','C',-155/9],[12.25,'C','C',12.25],[-1000000,'F','F',-1000000],[1000000,'C','C',1000000]]) {
    const r=await request('POST','/convert',{value,from,to});
    assert.equal(r.status,200); assert.deepEqual(Object.keys(r.body).sort(),['unit','value']);
    assert.equal(r.body.unit,to); assert.equal(typeof r.body.value,'number');
    assert.ok(Math.abs(r.body.value-result)<=1e-9);
  }
  equal(await request('POST','/convert?ignored=1',{value:0,from:'C',to:'F'},{headers:{'Content-Type':'Application/JSON; charset=utf-8'}}),200,{value:32,unit:'F'});
});
test('05 / media type, syntax and semantic error separation', async t => {
  const request=await api(t);
  error(await request('POST','/convert',undefined,{raw:'{',headers:{'Content-Type':'text/plain'}}),415,'UNSUPPORTED_MEDIA_TYPE');
  error(await request('POST','/convert'),415,'UNSUPPORTED_MEDIA_TYPE');
  for (const raw of ['', '{']) error(await request('POST','/convert',undefined,{raw}),400,'INVALID_JSON');
  for (const body of [null,[],{}, {value:true,from:'C',to:'F'}, {value:'1',from:'C',to:'F'}, {value:0,from:'c',to:'F'}, {value:1000001,from:'C',to:'F'}, {value:-1000001,from:'C',to:'F'}, {value:1,from:'C',to:'K'}, {value:0,from:'C',to:'F',extra:1}]) error(await request('POST','/convert',body),422,'INVALID_INPUT');
});
test('05 / route precedence and method errors', async t => {
  const request=await api(t);
  error(await request('POST','/missing',undefined,{raw:'{'}),404,'NOT_FOUND');
  error(await request('GET','/convert'),405,'METHOD_NOT_ALLOWED');
  error(await request('POST','/health',{}),405,'METHOD_NOT_ALLOWED');
  error(await request('POST','/convert/',{}),404,'NOT_FOUND');
});
