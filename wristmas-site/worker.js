const json = (value,status=200,headers={})=>Response.json(value,{status,headers:{
  'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff', 'Cross-Origin-Resource-Policy':'same-origin',
  ...headers,
}});
const invalid = () => json({error:'Invalid request'},400);
const jobKey = /^[a-f0-9]{32}$/;
const isKey = value => typeof value === 'string' && jobKey.test(value);
const kinds = ['design','direct'];
const twists = ['gravity','storm','bounce','giant','wind','ice'];
const encoder = new TextEncoder();

// Short bursts are normal when a crowd scans the same screen. Use a broad
// network budget and smaller independent budgets for each socket and job.
// These counters are best-effort per isolate. The limiter adds no D1 operations.
const budgets = {
  sync: [900,1800], newChannel: [30,240], guests: [400,900],
  host: [40,90], phone: [40,90], audience: [10,24], legacy: [40,90],
  design: [2,40], fighter: [1/10,1], direct: [4,40], portrait: [20,60], image: [2,6],
  artist: [4,16], deniedArtist: [0.5,12],
}; // [tokens per second, maximum burst]
const buckets = new Map();
const network = request => request.headers.get('CF-Connecting-IP')?.slice(0,64) || 'shared';

function take(kind,id,cost=1) {
  const [rate,burst] = budgets[kind];
  const key = kind+':'+id;
  const now = Date.now();
  const prior = buckets.get(key);
  const available = prior ? Math.min(burst,prior.left+Math.max(0,now-prior.time)*rate/1000) : burst;
  if (available < cost) {
    const wait = Math.max(1,Math.ceil((cost-available)/rate));
    return json({error:'Too many requests'},429,{'Retry-After':String(wait)});
  }
  // Keep oldest entries first. Bound both memory and idle retention.
  buckets.delete(key);
  buckets.set(key,{left:available-cost,time:now});
  for (const [old,bucket] of buckets) {
    if (buckets.size <= 8192 && now-bucket.time < 120000) break;
    buckets.delete(old);
  }
  return null;
}

// Enforce limits while streaming, including when the request has no declared length.
async function readJSON(request, limit) {
  const tooLarge = () => json({error:'Request too large'},413);
  if (Number(request.headers.get('Content-Length')) > limit) return tooLarge();
  if (!request.body) return invalid();
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8',{fatal:true});
  let size = 0, text = '';
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(()=>{});
        return tooLarge();
      }
      text += decoder.decode(value,{stream:true});
    }
    const data = JSON.parse(text+decoder.decode());
    return data && typeof data === 'object' && !Array.isArray(data) ? data : invalid();
  } catch { return invalid(); }
  finally { reader.releaseLock(); }
}

function authorizedArtist(request,secret) {
  if (!secret) return false;
  const expected = encoder.encode('Bearer '+secret);
  const actual = encoder.encode(request.headers.get('Authorization') || '');
  return actual.length === expected.length && crypto.subtle.timingSafeEqual(actual,expected);
}

// A signed-in Codex process can claim short-lived work during the event. The
// game and phone pairing never wait for it to start or need its credentials.
async function artist(db,data,ctx) {
  const now = Date.now();
  if (data.op === 'poll') {
    const types = kinds.filter(k=>Array.isArray(data.types) && data.types.includes(k));
    if (!types.length) return json({job:null});
    const alive = db.prepare("INSERT OR REPLACE INTO artist(job,kind,created,args) VALUES('ready','ready',?,?)")
      .bind(now,JSON.stringify(types));
    const claim = db.prepare("UPDATE artist SET claimed=1 WHERE job=(SELECT job FROM artist WHERE claimed=0 AND created>? AND kind IN (?,?) ORDER BY created LIMIT 1) RETURNING job,kind,args")
      .bind(now-6500, types[0], types[1] || types[0]);
    const [,result] = await db.batch([alive,claim]);
    if (Math.random()<.10) ctx.waitUntil(db.prepare("DELETE FROM artist WHERE created < ?").bind(now-180000).run());
    const row = result.results[0];
    return json(row?{job:row.job,kind:row.kind,args:JSON.parse(row.args)}:{job:null});
  }
  if (!isKey(data.job)) return invalid();
  if (data.op==='result' && typeof data.result==='object') {
    await db.prepare("UPDATE artist SET result=?,args='{}' WHERE job=? AND claimed=1").bind(JSON.stringify(data.result),data.job).run();
  } else if (data.op==='portrait') {
    const image = typeof data.image==='string' && data.image.startsWith('data:image/png;base64,') ? data.image : '';
    await db.prepare("UPDATE artist SET portrait=? WHERE job=? AND kind='design'").bind(image,data.job).run();
  } else return invalid();
  return json({ok:true});
}

async function creativeRequest(db,kind,data) {
  const stamp = Date.now();
  const cap = (value,max) => Number.isFinite(value) ? Math.max(0,Math.min(max,Math.round(value))) : 0;
  let args, channel = '';
  if (kind==='design') {
    if (![1,2].includes(data.player) || typeof data.description!=='string' || !data.description.trim()) return invalid();
    // Only the arena has this secret. Old clients keep the local pixel generator.
    if (!isKey(data.hostKey)) return json({available:false});
    channel = await joinKey(data.hostKey);
    const limited = take('fighter',channel);
    if (limited) return limited;
    args={player:data.player,description:data.description.slice(0,80).toLowerCase().replace(/[^a-z ]/g,' ')};
  } else {
    if (!Array.isArray(data.hp) || data.hp.length!==2 || !Number.isFinite(data.seconds)) return invalid();
    args={hp:data.hp.map(x=>cap(x,100)),seconds:cap(data.seconds,60),round:cap(data.round,4),
      previous:twists.includes(data.previous)?data.previous:'',
      votes:Object.fromEntries(twists.map(k=>[k,cap(data.votes?.[k],10000)]))};
  }
  const job = crypto.randomUUID().replaceAll('-','');
  // Atomically cap admissions across all isolates. Live designs additionally
  // require recent traffic from both sides of the same player channel.
  const inserted = await db.prepare(`INSERT INTO artist(job,kind,created,args)
    SELECT ?,?,?,?
    WHERE EXISTS (SELECT 1 FROM artist WHERE job='ready' AND created>? AND instr(args,?)>0)
      AND (SELECT COUNT(*) FROM artist WHERE kind=? AND created>?)<2
      AND (?='' OR (
        EXISTS (SELECT 1 FROM mail WHERE channel=? AND side=0 AND created>?) AND
        EXISTS (SELECT 1 FROM mail WHERE channel=? AND side=1 AND created>?)
      ))`)
    .bind(job,kind,stamp,JSON.stringify(args),stamp-7500,kind,kind,stamp-10000,
      channel,channel,stamp-40000,channel,stamp-40000).run();
  if (!inserted.meta.changes) return json({available:false});
  const deadline=stamp+(kind==='design'?18900:9700);
  while (Date.now()<deadline) {
    await new Promise(resolve=>setTimeout(resolve,600));
    const row = await db.prepare('SELECT result FROM artist WHERE job=?').bind(job).first();
    if (row?.result) return json({...JSON.parse(row.result),job});
  }
  return json({available:false});
}

// The host posts a private random key. Only its one-way derivative leaves
// the Worker in a response, appears in QR codes or identifies a mailbox.
async function joinKey(secret) {
  const hash = await crypto.subtle.digest('SHA-256',encoder.encode(secret));
  return Array.from(new Uint8Array(hash,0,16),byte=>byte.toString(16).padStart(2,'0')).join('');
}

function validEnvelope(raw,side,session,expectedRole) {
  if (typeof raw !== 'string' || raw.length > (side ? 16000 : 96000)) return false;
  let message;
  try { message = JSON.parse(raw); } catch { return false; }
  if (!message || !isKey(message.sid) || !isKey(message.clientId) ||
      !Number.isSafeInteger(message.n) || message.n < 1) return false;
  const {kind,role,to,sdp,candidate} = message;
  if (session !== undefined && (message.sid !== session || role !== expectedRole)) return false;
  if (side ? !['phone','audience'].includes(role) : role !== 'host') return false;
  if (kind === 'hello') return side === 1 && to === undefined && raw.length <= 512;
  // The host broadcasts a single tally to all spectators.
  if (!isKey(to) && !(side === 0 && kind === 'data' && to === undefined)) return false;
  switch (kind) {
    case 'data': return typeof message.data === 'string' && (!side || message.data.length <= 4096);
    case 'bye': return raw.length <= 512 && [1000,4001,4002,4003].includes(message.code);
    case 'ready': return !side && raw.length <= 512;
    case 'ice': return role !== 'audience' && typeof candidate?.candidate === 'string' && raw.length <= 4096;
    case 'offer':
    case 'answer': return role !== 'audience' && kind === (side ? 'answer' : 'offer') &&
      sdp?.type === kind && typeof sdp.sdp === 'string' && raw.length <= 16000;
    default: return false;
  }
}

async function sync(db, data,ctx,visitor) {
  const {key,side,after,items,sid,role} = data;
  if (!isKey(key) || ![0,1].includes(side) ||
      (sid !== undefined && (!isKey(sid) || (side ? !['phone','audience'].includes(role) : role !== 'host'))) ||
      !Number.isSafeInteger(after) || after<0 || !Array.isArray(items) || items.length>12 ||
      !items.every(item=>validEnvelope(item,side,sid,role))) return invalid();
  const channel = side ? key : await joinKey(key);
  // Never retain the private arena key. Old guest tabs without a session
  // field share one budget per network and channel.
  const scope = side ? 'guests' : 'host';
  const cost = Math.max(1,Math.ceil(items.reduce((size,item)=>size+item.length,0)/16384));
  if (!buckets.has(scope+':'+channel)) {
    const opening = take('newChannel',visitor);
    if (opening) return opening;
  }
  if (side) {
    const guest = sid
      ? take(role,channel+':'+sid,role==='audience' ? Math.max(1,items.length,cost) : cost)
      : take('legacy',channel+':'+visitor,cost);
    if (guest) return guest;
  }
  const limited = take(scope,channel,cost);
  if (limited) return limited;
  const now = Date.now();
  const read = db.prepare('SELECT seq,body FROM mail WHERE channel=? AND side=? AND seq>? AND created>? ORDER BY seq LIMIT 40')
    .bind(channel,1-side,after,now-30000);
  // Store guest traffic only while the corresponding arena is present.
  let result;
  if (items.length || (!side && data.presence === true)) {
    const write = side
      ? db.prepare('INSERT INTO mail(channel,side,created,body) SELECT ?,1,?,? WHERE EXISTS (SELECT 1 FROM mail WHERE channel=? AND side=0 AND created>?)')
        .bind(channel,now,JSON.stringify(items),channel,now-40000)
      : db.prepare('INSERT INTO mail(channel,side,created,body) VALUES(?,0,?,?)')
        .bind(channel,now,JSON.stringify(items));
    [,result] = await db.batch([write,read]);
  } else result = await read.all();
  if (Math.random() < 0.009) ctx.waitUntil(db.batch([
    db.prepare('DELETE FROM mail WHERE seq IN (SELECT seq FROM mail WHERE created<? LIMIT 600)').bind(now-45000),
    db.prepare('DELETE FROM artist WHERE created<?').bind(now-180000),
  ]));
  const rows = result.results;
  return json({channel,after:rows.at(-1)?.seq ?? after,items:rows.flatMap(r=>JSON.parse(r.body))});
}

export default {
  async fetch(request,env,ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path.startsWith('/api/')) {
      const origin = request.headers.get('Origin');
      const from = request.headers.get('Sec-Fetch-Site');
      if ((from && from!=='same-origin' && from!=='none') ||
          (origin && origin!==url.origin && origin!=='https://wristmas-rumble-shipmas-ldn.nobleshrew65.chatgpt.site')) return json({},403);
      const visitor = network(request);
      if (path==='/api/portrait') {
        if (request.method!=='GET') return json({},405);
        const limited = take('portrait',visitor);
        if (limited) return limited;
        const job=url.searchParams.get('job');
        if (!isKey(job)) return invalid();
        const busy = take('image',job);
        if (busy) return busy;
        const row = await env.DB.prepare("SELECT portrait FROM artist WHERE job=? AND kind='design' AND created>?").bind(job,Date.now()-165000).first();
        return json({pending:!!row && row.portrait===null,image:row?.portrait||null});
      }
      if (path!=='/api/sync' && path!=='/api/artist' && !kinds.includes(path.slice(5))) return json({},404);
      if (request.method!=='POST') return json({},405);
      if (path==='/api/artist' && !authorizedArtist(request,env.WRISTMAS_ARTIST)) {
        return take('deniedArtist',visitor) || json({},403);
      }
      const limited = take(path.slice(5),visitor);
      if (limited) return limited;
      if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return json({},415);
      const data = await readJSON(request,path==='/api/artist'?425000:path==='/api/sync'?135000:4096);
      if (data instanceof Response) return data;
      if (path==='/api/sync') return sync(env.DB,data,ctx,visitor);
      if (path==='/api/artist') return artist(env.DB,data,ctx);
      return creativeRequest(env.DB,path.slice(5),data);
    }
    if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405});
    const name = path==='/' ? 'index.html' : path.slice(1);
    if (!Object.hasOwn(ASSETS,name)) return new Response('Not found',{status:404});
    const [type,payload] = ASSETS[name];
    const binary = type.startsWith('font/') || type==='image/png';
    const body = binary ? Uint8Array.from(atob(payload),c=>c.charCodeAt(0)) : payload;
    // Cloudflare copies the response nonce onto its own browser check.
    const nonce = type.startsWith('text/html')
      ? " 'nonce-"+btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))+"'"
      : '';
    return new Response(request.method==='HEAD' ? null : body, {headers:{
      'Content-Type':type,
      'Cache-Control':binary?'public, max-age=1800':'no-store',
      'Content-Security-Policy':type==='image/svg+xml'
        ? "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"
        : "default-src 'self'; script-src 'self'"+nonce+"; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self' https://chatgpt.com",
      'Permissions-Policy':'gyroscope=(self),accelerometer=(self),microphone=(self),camera=(),geolocation=()',
      'Referrer-Policy':'no-referrer',
      'X-Content-Type-Options':'nosniff'
    }});
  }
};
