import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { SiteSocket } from '../client/site-transport.js';

const key = () => randomBytes(16).toString('hex');
function offlineHost(t, role) {
  const socket = new SiteSocket('host',key(),role);
  clearTimeout(socket.timer);
  socket.schedule = () => {};
  t.after(()=>socket.shutdown(1000));
  return socket;
}

test('only an accepted phone gets a direct link, and a new session must pair again', t=>{
  const host=offlineHost(t,'phone');
  let offers=0, departures=0;
  host.offer=async()=>{offers++};
  host.onleave=()=>departures++;
  const hello={kind:'hello',n:1,role:'phone',clientId:key(),sid:key()};
  host.receive({...hello,role:'audience'});
  assert.equal(host.clients.size,0);
  host.receive(hello);
  assert.equal(offers,0);
  host.select(hello.clientId);
  assert.equal(offers,1);
  host.receive({...hello,n:2});
  assert.equal(offers,2);
  host.receive({...hello,sid:key()});
  assert.equal(host.primary,undefined);
  assert.equal(offers,2);
  assert.equal(departures,1);
});

test('spectator refresh keeps the ballot and ignores messages from the old session', t=>{
  const host=offlineHost(t,'audience');
  let departures=0;
  host.onleave=()=>departures++;
  const hello={kind:'hello',n:1,role:'audience',clientId:key(),sid:key()};
  host.receive(hello);
  const sid=key();
  host.receive({...hello,sid});
  host.receive({...hello,kind:'bye',n:2,to:host.sid});
  assert.equal(departures,0);
  assert.equal(host.clients.get(hello.clientId).sid,sid);
});

test('controller retries honor Retry-After even when another control is queued',async t=>{
  const phone=new SiteSocket('phone',key());
  clearTimeout(phone.timer);
  t.after(()=>phone.shutdown(1000));
  const now=Date.now();
  t.mock.method(Date,'now',()=>now);
  t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:429,headers:{'Retry-After':'3'}}));
  const requests=[];
  t.mock.method(globalThis,'setTimeout',(_,delay)=>{requests.push(delay)});
  await phone.sync();
  phone.enqueue('data',key(),{data:JSON.stringify({type:'power'})});
  assert.equal(requests.length,2);
  assert.ok(requests.every(ms=>ms>=3000 && ms<3250));
  assert.ok(phone.outbox.some(item=>item.kind==='hello'));
});
