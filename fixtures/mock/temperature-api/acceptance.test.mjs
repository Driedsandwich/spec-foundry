import test from 'node:test';
import assert from 'node:assert/strict';
import { api } from './helpers.mjs';
test('health, conversion and validation', async t => {
  const request = await api(t);
  const health = await request('GET', '/health');
  assert.equal(health.status, 200); assert.deepEqual(health.body, {ok:true});
  assert.match(health.contentType, /^application\/json/);
  for (const [value, from, to, expected] of [[0,'C','F',32], [212,'F','C',100], [-40,'F','C',-40], [0,'F','F',0]]) {
    const r = await request('POST', '/convert?x=1', {value,from,to});
    assert.equal(r.status, 200); assert.deepEqual(r.body, {value:expected, unit:to});
  }
  for (const [method, path, body, status, code, headers] of [
    ['POST','/unknown','{',404,'NOT_FOUND'], ['GET','/convert',undefined,405,'METHOD_NOT_ALLOWED'],
    ['POST','/convert','{',400,'INVALID_JSON'], ['POST','/convert',{},422,'INVALID_INPUT'],
    ['POST','/convert',{value:true,from:'C',to:'F'},422,'INVALID_INPUT'],
    ['POST','/convert','{',415,'UNSUPPORTED_MEDIA_TYPE',{'content-type':'text/plain'}],
  ]) {
    const r = await request(method, path, body, headers);
    assert.equal(r.status, status); assert.deepEqual(r.body, {error:{code}});
  }
});
