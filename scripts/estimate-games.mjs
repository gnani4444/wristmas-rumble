// Offline traffic model. Uses the shipped transport and Worker with in-memory
// SQLite and simulated data channels. No requests leave this process.
// Usage after npm run build:site: node scripts/estimate-games.mjs 20 rtc 2 80
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { createRoom } from '../public/site-room.js';
import { SiteSocket } from '../public/site-transport.js';
import { direct } from '../public/site-design.js';
import worker from '../wristmas-site/dist/server/index.js';

const rooms = Number(process.argv[2] || 10);
const mode = process.argv[3] || 'rtc';
const viewers = Number(process.argv[4] ?? 2);
const rtt = Number(process.argv[5] ?? 80);
if (!['rtc','http'].includes(mode) || !Number.isInteger(rooms) || rooms<1 || rooms>50 ||
    !Number.isInteger(viewers) || viewers<0 || viewers>12 || !Number.isFinite(rtt) || rtt<0 || rtt>500)
  throw Error('Expected 1–50 games, rtc or http, 0–12 spectators per game and an RTT of 0–500 ms.');

const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../wristmas-site/drizzle/0000_rumble.sql',import.meta.url),'utf8'));
const statements = new Map();
const counts = {requests:0, reads:0, writes:0, limited:0, errors:0, casts:0, twists:0, moves:0};
const prepare=(sql,params=[])=>{
  if (!statements.has(sql)) statements.set(sql,db.prepare(sql));
  const q=statements.get(sql);
  const count=()=>{ if (sql.startsWith('SELECT')) counts.reads++; else counts.writes++; };
  return {
    bind:(...values)=>prepare(sql,values),
    all:()=>{count(); return {results:q.all(...params)}},
    first:()=>{count(); return q.get(...params)},
    run:()=>{count(); return {meta:q.run(...params)}},
  };
};
const env = {DB:{prepare,batch:qs=>qs.map(q=>q.all())}};
globalThis.location={origin:'https://simulation.invalid'};
globalThis.fetch = async(path, init)=>{
  if (!path.startsWith('/api/')) throw Error('Only local API calls are simulated');
  counts.requests++;
  try {
    if (rtt) await sleep(rtt/2);
    const response=await worker.fetch(new Request(location.origin+path,{
      ...init,headers:{...init.headers,'CF-Connecting-IP':'192.0.2.1'},
    }),env,{waitUntil(){}});
    if (rtt) await sleep(rtt/2);
    if (response.status===429) counts.limited++;
    else if (!response.ok) counts.errors++;
    return response;
  } catch(error) { counts.errors++; throw error; }
};

// Model an established WebRTC link only after the real pairing handshake.
const phones=new Map();
if (mode==='rtc') SiteSocket.prototype.offer=async function(peer){
  const phone=phones.get(peer.clientId);
  for (const [here,there] of [[this,phone],[phone,this]]) {
    here.rtcSid=there.sid;
    here.pc={connectionState:'connected',close(){}};
    here.channel={readyState:'open',bufferedAmount:0,close(){},send:raw=>there.deliver(raw,here.clientId)};
  }
};
const send=(peer,msg)=>peer.send(JSON.stringify(msg));
function game(){
  const state={phones:[],spectators:[],ready:0,watching:0};
  state.arena=createRoom({qr:async()=> 'ready',direct,receive(event){
    if (event.type==='links') state.vote=event.voteUrl;
    if (event.type==='lobby' && event.network==='ready') state.players=event.players;
    if (event.type==='tally') state.watching=event.viewers;
    if (event.type==='move') counts.moves++;
    if (event.type==='power') counts.casts++;
    if (event.type==='twist') counts.twists++;
  }});
  return state;
}
const games=Array.from({length:rooms},game);
async function until(check) {
  const deadline=Date.now()+15000;
  while (!games.every(check)) {
    if(Date.now()>deadline) throw Error('Pairing timeout '+JSON.stringify(counts));
    await sleep(50);
  }
}
await until(g=>g.players && g.vote);
for (const g of games) {
  for (const player of g.players) {
    const ticket=new URL(player.url).hash.slice(1);
    const p=new SiteSocket('phone',ticket.slice(2));
    phones.set(p.clientId,p);
    g.phones.push(p);
    p.onopen=()=>send(p,{ticket,owner:randomBytes(16).toString('hex')});
    p.onmessage=({data})=>{
      if(JSON.parse(data).type==='paired'){ g.ready++; send(p,{type:'mode',mode:'motion'}); }
    };
  }
  for(let i=0;i<viewers;i++){
    const key=new URL(g.vote).hash.slice(1);
    const p=new SiteSocket('audience',key);
    g.spectators.push(p);
    p.onopen=()=>send(p,{key});
  }
}
await until(g=>g.ready===2 && g.watching===viewers);
await sleep(500);
console.log('Paired',rooms,'games on one simulated network',mode,'spectators/game',viewers,'RTT',rtt,'ms',counts);
for(const key in counts) counts[key]=0;
for(const g of games) g.arena.send({type:'match'});
const timed=[];
const repeat=(ms,task)=>timed.push(setInterval(()=>games.forEach(task),ms));
repeat(1000/30,g=>g.phones.forEach(p=>send(p,{type:'move',x:0.3,y:-0.5})));
repeat(250,g=>{
  g.phones.forEach(p=>send(p,{type:'fire'}));
  g.arena.send({type:'vitals',hp:[80,80],charge:[0.6,0.4]});
});
repeat(8000,g=>g.phones.forEach(p=>send(p,{type:'power'})));
for(const seconds of [6,23,41]){
  setTimeout(()=>games.forEach(g=>g.spectators.forEach(p=>send(p,{vote:'storm'}))),(seconds-3)*1000);
  setTimeout(()=>games.forEach(g=>g.arena.send({type:'direct',hp:[80,80],seconds:60-seconds})),seconds*1000);
}
await sleep(60000);
timed.forEach(clearInterval);
const perSec=k=>+(counts[k]/60).toFixed(1);
const paired=games.filter(g=>g.players.every(p=>p.online) && g.watching===viewers).length;
console.log(JSON.stringify({rooms,mode,viewers,rtt,paired,requestsPerSec:perSec('requests'),
  readsPerSec:perSec('reads'),writeStatementsPerSec:perSec('writes'),counts}));
process.exit(counts.errors || counts.limited || paired!==rooms || counts.twists!==3*rooms || counts.casts!==14*rooms ? 1:0);
