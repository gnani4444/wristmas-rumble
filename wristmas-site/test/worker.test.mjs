// Build first with node build.mjs in the Site checkout. Tests use only in-memory SQLite.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../dist/server/index.js';

const nonce = () => randomBytes(16).toString('hex');
const origin = 'https://game.test';
const headers = {'Content-Type':'application/json','Sec-Fetch-Site':'same-origin',Origin:origin};

function setup(t) {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../drizzle/0000_rumble.sql',import.meta.url),'utf8'));
  t.after(()=>db.close());
  function prepare(sql, params=[]) {
    const statement=db.prepare(sql);
    return {
      bind: (...values)=>prepare(sql,values),
      first: async()=>statement.get(...params),
      run: async()=>({meta:statement.run(...params)}),
      all: async()=>({results:statement.all(...params)}),
    };
  }
  const env = { DB: {prepare,batch:statements=>Promise.all(statements.map(s=>s.all()))} };
  const handle = (path,init)=>worker.fetch(new Request(origin+path,init),env,{waitUntil:promise=>promise});
  const post = (path,data,extra={})=>handle(path,{method:'POST',headers:{...headers,...extra},body:JSON.stringify(data)});
  const sync = (key,side,items=[],presence=false)=>post('/api/sync',{key,side,after:0,items,presence});
  return {db,handle,post,sync,env};
}

test('only the host can receive guest traffic and publish arena messages',async t=>{
  const {db,sync}=setup(t);
  const secret=nonce();
  const {channel}=await (await sync(secret,0,[],true)).json();
  assert.match(channel,/^[a-f0-9]{32}$/);
  assert.notEqual(channel,secret);
  const sid=nonce();
  const hello=JSON.stringify({kind:'hello',role:'phone',sid,clientId:nonce(),n:1});
  assert.equal((await sync(channel,1,[hello])).status,200);
  const other=await (await sync(channel,0)).json();
  assert.notEqual(other.channel,channel);
  assert.deepEqual(other.items,[]);
  const ready=JSON.stringify({kind:'ready',role:'host',to:sid,sid:nonce(),clientId:nonce(),n:1});
  assert.equal((await sync(channel,1,[ready])).status,400);
  assert.deepEqual((await (await sync(secret,0,[ready])).json()).items,[hello]);
  assert.deepEqual((await (await sync(channel,1)).json()).items,[ready]);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM mail').all()).includes(secret));
  db.exec('UPDATE mail SET created=0');
  await sync(channel,1,[hello]);
  assert.equal(db.prepare('SELECT count(*) AS n FROM mail WHERE side=1 AND created>0').get().n,0);
});

test('validates envelope, request method, origin, type and actual streamed size',async t=>{
  const {db,sync,handle,post}=setup(t);
  assert.equal((await sync(nonce(),0,['{}'])).status,400);
  assert.equal((await sync(nonce(),0,['invalid'])).status,400);
  assert.equal((await handle('/api/sync')).status,405);
  assert.equal((await post('/api/sync',{}, {Origin:'https://other.test'})).status,403);
  assert.equal((await post('/api/design',{}, {'Sec-Fetch-Site':'cross-site'})).status,403);
  assert.equal((await post('/api/direct',{}, {'Content-Type':'text/plain'})).status,415);
  const body=new ReadableStream({start(controller){
    controller.enqueue(new Uint8Array(70000));
    controller.enqueue(new Uint8Array(70000));
    controller.close();
  }});
  assert.equal((await handle('/api/sync',{method:'POST',headers,body,duplex:'half'})).status,413);
  assert.equal(db.prepare('SELECT count(*) AS n FROM mail').get().n,0);
});

test('optional artist requires authentication and defaults to offline',async t=>{
  const {post,env}=setup(t);
  const poll={op:'poll',types:['design','direct']};
  assert.equal((await post('/api/artist',poll)).status,403);
  assert.deepEqual(await (await post('/api/design',{description:'Frost bird',player:1})).json(),{available:false});
  // This timing-safe extension is provided by the production Workers runtime.
  crypto.subtle.timingSafeEqual ??= timingSafeEqual;
  env.WRISTMAS_ARTIST=nonce();
  assert.equal((await post('/api/artist',poll,{Authorization:'Bearer '+nonce()})).status,403);
  const ok=await post('/api/artist',poll,{Authorization:'Bearer '+env.WRISTMAS_ARTIST});
  assert.deepEqual(await ok.json(),{job:null});
});

test('game pages restrict scripts and connections and allow motion controls',async t=>{
  const {handle}=setup(t);
  for (const path of ['/','/controller.html','/vote.html']) {
    const response=await handle(path);
    assert.equal(response.status,200);
    const policy=response.headers.get('content-security-policy');
    assert.match(policy,/script-src 'self' 'nonce-[a-zA-Z0-9+/]{22}==';/);
    assert.ok(!policy.includes("'unsafe-inline'"));
    assert.notEqual(policy,(await handle(path)).headers.get('content-security-policy'));
    assert.match(policy,/connect-src 'self';/);
    assert.match(response.headers.get('permissions-policy'),/gyroscope=\(self\)/);
    assert.equal(response.headers.get('referrer-policy'),'no-referrer');
  }
});

test('a busy spectator gets Retry-After before touching D1, without blocking other participants',async t=>{
  const {post,env}=setup(t);
  const clock=t.mock.method(Date,'now',()=>2_000_000_000_000);
  const ip={'CF-Connecting-IP':'192.0.2.10'};
  const data={key:nonce(),side:1,role:'audience',sid:nonce(),after:0,items:[]};
  const poll=(overrides={})=>post('/api/sync',{...data,...overrides},ip);
  for(let i=0;i<24;i++) assert.equal((await poll()).status,200);
  const prepare=t.mock.method(env.DB,'prepare');
  const limited=await poll();
  assert.equal(limited.status,429);
  assert.equal(limited.headers.get('Retry-After'),'1');
  assert.equal(limited.headers.get('Cache-Control'),'no-store');
  assert.equal(prepare.mock.callCount(),0);
  assert.equal((await poll({sid:nonce()})).status,200);
  assert.equal((await poll({role:'phone',sid:nonce()})).status,200);
  clock.mock.mockImplementation(()=>2_000_000_000_100);
  assert.equal((await poll()).status,200);
  assert.equal((await poll()).status,429);
});

test('independent phone and arena bursts, including when lots of people share Wi-Fi',async t=>{
  const {post,handle}=setup(t);
  t.mock.method(Date,'now',()=>2_000_000_001_000);
  const ip={'CF-Connecting-IP':'192.0.2.11'};
  const run=data=>post('/api/sync',{after:0,items:[],...data},ip);
  for(const [side,role] of [[0,'host'],[1,'phone']]){
    const packet={side,role,key:nonce(),sid:nonce()};
    for(let i=0;i<90;i++) assert.equal((await run(packet)).status,200);
    assert.equal((await run(packet)).status,429);
  }
  for(let i=0;i<20;i++){
    for(const role of ['host','host','host','phone','phone','audience','audience']){
      assert.equal((await run({role,sid:nonce(),key:nonce(),side:role==='host'?0:1})).status,200);
    }
  }
  assert.equal((await handle('/')).status,200);
});

test('creative API budgets are independent and shared within each network',async t=>{
  const {post,handle}=setup(t);
  t.mock.method(Date,'now',()=>2_000_000_002_000);
  const ip={'CF-Connecting-IP':'192.0.2.12'};
  const make=(addr=ip)=>post('/api/design',{player:1,description:'blue owl'},addr);
  for(let i=0;i<40;i++) assert.equal((await make()).status,200);
  assert.equal((await make()).status,429);
  assert.equal((await make({'CF-Connecting-IP':'192.0.2.13'})).status,200);
  assert.equal((await post('/api/direct',{hp:[80,80],seconds:20},ip)).status,200);
  const photo='/api/portrait?job='+nonce();
  for(let i=0;i<6;i++) assert.equal((await handle(photo,{headers:ip})).status,200);
  assert.equal((await handle(photo,{headers:ip})).status,429);
  assert.equal((await handle('/api/portrait?job='+nonce(),{headers:ip})).status,200);
  for(let i=0;i<12;i++) assert.equal((await post('/api/artist',{},ip)).status,403);
  assert.equal((await post('/api/artist',{},ip)).status,429);
});

test('live fighter jobs need active pairing and respect per-slot and shared limits',async t=>{
  const {db,env,post,sync}=setup(t);
  const time=Date.now();
  t.mock.method(Date,'now',()=>time);
  crypto.subtle.timingSafeEqual ??= timingSafeEqual;
  env.WRISTMAS_ARTIST=nonce();
  const service={Authorization:'Bearer '+env.WRISTMAS_ARTIST,'CF-Connecting-IP':'192.0.2.88'};
  const artist=body=>post('/api/artist',body,service);
  const poll=()=>artist({op:'poll',types:['design']});
  const request=hostKey=>post('/api/design',{player:1,description:'snow bird',hostKey},
    {'CF-Connecting-IP':'192.0.2.35'});
  const slot=async paired=>{
    const host=nonce();
    const {channel}=await (await sync(host,0,[],true)).json();
    if (paired) await sync(channel,1,[JSON.stringify({kind:'hello',role:'phone',sid:nonce(),clientId:nonce(),n:1})]);
    return host;
  };
  await poll();
  assert.deepEqual(await (await request(undefined)).json(),{available:false});
  assert.deepEqual(await (await request(await slot(false))).json(),{available:false});
  const host=await slot(true);
  const pending=request(host);
  let job;
  for(let n=0;n<25 && !job;n++){
    await new Promise(resolve=>setTimeout(resolve,5));
    const queued=await (await poll()).json();
    if(queued.job){
      assert.deepEqual(queued.args,{player:1,description:'snow bird'});
      job=queued.job;
    }
  }
  assert.ok(job);
  await artist({op:'result',job,result:{ok:true}});
  assert.equal((await (await pending).json()).ok,true);
  const limited=await request(host);
  assert.equal(limited.status,429);
  assert.equal(limited.headers.get('Retry-After'),'10');
  db.prepare("INSERT INTO artist(job,kind,created,args) VALUES (?,'design',?,'{}')").run(nonce(),time);
  assert.deepEqual(await (await request(await slot(true))).json(),{available:false});
  assert.equal(db.prepare("SELECT COUNT(*) n FROM artist WHERE kind='design'").get().n,2);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM artist').all()).includes(host));
});
