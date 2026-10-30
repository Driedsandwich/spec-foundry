import test from 'node:test';
import assert from 'node:assert/strict';
import { api, equal, error } from './helpers.mjs';
const header=key=>({headers:{'Idempotency-Key':key}});
const booking=(id,customer,seats,status='active')=>({id,customer,seats,status});

test('08 / capacity, exhausted inventory, failure does not reserve key or ID', async t => {
  const request=await api(t);
  equal(await request('GET','/availability'),200,{capacity:5,available:5});
  equal(await request('POST','/bookings',{customer:'ada',seats:5},header('full')),201,booking(1,'ada',5));
  error(await request('POST','/bookings',{customer:'bob',seats:1},header('retry')),409,'INSUFFICIENT_SEATS');
  equal(await request('DELETE','/bookings/1'),200,booking(1,'ada',5,'cancelled'));
  equal(await request('POST','/bookings',{customer:'bob',seats:2},header('retry')),201,booking(2,'bob',2));
  equal(await request('GET','/availability'),200,{capacity:5,available:3});
});
test('08 / replay compares parsed fields, precedes capacity and survives cancellation', async t => {
  const request=await api(t), original=booking(1,'ada',3);
  equal(await request('POST','/bookings',{customer:'ada',seats:3},header('k1')),201,original);
  equal(await request('POST','/bookings',undefined,{...header('k1'),raw:' { "seats": 3, "customer": "ada" } '}),201,original);
  for(const body of [{customer:'ada',seats:2},{customer:'bob',seats:3}]) error(await request('POST','/bookings',body,header('k1')),409,'IDEMPOTENCY_CONFLICT');
  equal(await request('GET','/availability'),200,{capacity:5,available:2});
  equal(await request('DELETE','/bookings/1'),200,booking(1,'ada',3,'cancelled'));
  equal(await request('DELETE','/bookings/1'),200,booking(1,'ada',3,'cancelled'));
  equal(await request('POST','/bookings',{customer:'ada',seats:3},header('k1')),201,original);
  equal(await request('GET','/bookings/1'),200,booking(1,'ada',3,'cancelled'));
  equal(await request('GET','/availability'),200,{capacity:5,available:5});
  error(await request('POST','/bookings',{customer:'ada',seats:1},header('k1')),409,'IDEMPOTENCY_CONFLICT');
});
test('08 / concurrent duplicate requests allocate exactly once', async t => {
  const request=await api(t);
  const results=await Promise.all(Array.from({length:6},()=>request('POST','/bookings',{customer:'ada',seats:2},header('same'))));
  for(const result of results) equal(result,201,booking(1,'ada',2));
  equal(await request('GET','/availability'),200,{capacity:5,available:3});
  equal(await request('POST','/bookings',{customer:'bob',seats:1},header('next')),201,booking(2,'bob',1));
});
test('08 / concurrent different keys cannot oversell', async t => {
  const request=await api(t);
  const results=await Promise.all(['a','b'].map(key=>request('POST','/bookings',{customer:key,seats:3},header(key))));
  assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
  const winner=results.find(r=>r.status===201);
  assert.ok(['a','b'].includes(winner.body.customer));
  equal(winner,201,booking(1,winner.body.customer,3));
  error(results.find(r=>r.status===409),409,'INSUFFICIENT_SEATS');
  equal(await request('GET','/availability'),200,{capacity:5,available:2});
});
test('08 / media type, JSON, schema, key validation and precedence', async t => {
  const request=await api(t);
  error(await request('POST','/bookings',undefined,{raw:'{',headers:{'Content-Type':'text/plain'}}),415,'UNSUPPORTED_MEDIA_TYPE');
  error(await request('POST','/bookings'),415,'UNSUPPORTED_MEDIA_TYPE');
  for(const raw of ['', '{']) error(await request('POST','/bookings',undefined,{raw}),400,'INVALID_JSON');
  for(const body of [null,[],{}, {customer:'ada',seats:0},{customer:'ada',seats:6},{customer:'ada',seats:1.5},{customer:'ada',seats:true},{customer:'ada',seats:'1'},{customer:' Ada ',seats:1},{customer:'a'.repeat(33),seats:1},{customer:'ada',seats:1,extra:true}]) error(await request('POST','/bookings',body,header('valid')),422,'INVALID_INPUT');
  for(const key of ['', 'bad key', 'x'.repeat(33)]) error(await request('POST','/bookings',{customer:'ada',seats:1},header(key)),422,'INVALID_INPUT');
  error(await request('POST','/bookings',{customer:'ada',seats:1}),422,'INVALID_INPUT');
  equal(await request('POST','/bookings',{customer:'a'.repeat(32),seats:1},{headers:{'Idempotency-Key':'K'.repeat(32),'Content-Type':'Application/JSON; charset=utf-8'}}),201,booking(1,'a'.repeat(32),1));
  error(await request('POST','/bookings',{customer:'a'.repeat(32),seats:1,extra:0},header('K'.repeat(32))),422,'INVALID_INPUT');
});
test('08 / routing, query handling and absent IDs', async t => {
  const request=await api(t);
  for(const path of ['/bookings/1','/bookings/01','/bookings/0','/bookings/x','/bookings/9007199254740992','/bookings/','/unknown']) error(await request('GET',path),404,'NOT_FOUND');
  error(await request('DELETE','/bookings/1'),404,'NOT_FOUND');
  error(await request('GET','/bookings'),405,'METHOD_NOT_ALLOWED');
  error(await request('POST','/availability',{}),405,'METHOD_NOT_ALLOWED');
  error(await request('POST','/bookings/1',{}),405,'METHOD_NOT_ALLOWED');
  error(await request('POST','/unknown',undefined,{raw:'{'}),404,'NOT_FOUND');
  equal(await request('GET','/availability?ignored=1'),200,{capacity:5,available:5});
});
