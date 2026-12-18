import { SiteSocket } from './site-transport.js';
import { original, powers, roster, twists } from './roster.js';

const key = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
  n => n.toString(16).padStart(2,'0')).join('');
const member = (table, id) => typeof id === 'string' && Object.hasOwn(table,id);
const effectIds = Object.keys(twists);
const equipped = list => Array.isArray(list)
  ? [...new Set(list.filter(id => member(powers,id)))].slice(0,3) : [];

function fighterChoice(value) {
  if (!value || typeof value.name !== 'string' || !member(powers,value.power)) return;
  const {art, pixels, power} = value;
  if (art === 'custom') {
    if (!Array.isArray(pixels) || pixels.length !== 16 ||
        !pixels.every(row=>typeof row==='string' && /^[0-9]{16}$/.test(row))) return;
  } else if (!member(roster,art)) return;
  const choices = equipped([power,...equipped(value.powers)]);
  if (choices.length === 1) choices.push(power==='spread'?'shield':'spread');
  return {name:value.name.trim().slice(0,20) || 'Fighter', art, power, powers:choices,
    pixels:art==='custom' ? pixels.slice() : undefined};
}

// The full-size cutout stays on the arena. Keep room messages below 80 kB.
async function thumbnail(image) {
  if (!image || image.length<76000) return image;
  try {
    const source = new Image();
    source.src = image;
    await source.decode();
    const canvas = document.createElement('canvas');
    for (const size of [160,112,80]) {
      const scale = size/Math.max(source.naturalWidth,source.naturalHeight);
      canvas.width = Math.max(1,Math.round(source.naturalWidth*scale));
      canvas.height = Math.max(1,Math.round(source.naturalHeight*scale));
      canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);
      const data = canvas.toDataURL('image/png');
      if (data.length<76000) return data;
    }
  } catch { /* The pixel fighter still works if decoding fails. */ }
  return null;
}

export function createRoom({receive,qr,design,direct}) {
  const voters = new Map();
  let channels = [], playing = false, enabled = false, disposed = false;
  let locked = false, previous = '', round = 0, sequence = 0;
  const current = c => enabled && channels[c.id] === c;
  const ready = c => c.socket?.readyState === 1;
  const playerSlots = () => channels.slice(1);

  function sendTo(c,data) {
    if (ready(c) && (!c.id || c.client)) c.socket.send(JSON.stringify(data),c.client);
  }

  function lobby() {
    if (disposed) return;
    const network = !enabled ? 'stopped' : channels.some(c=>c.failed) ? 'failed'
      : channels.every(c=>ready(c) && c.qr) ? 'ready' : 'starting';
    const players = playerSlots().map(c=>({
      id:c.id, online:!!c.client, reserved:!!c.owner, mode:c.mode,
      url:c.url, qr:enabled && ready(c) ? c.qr : '',
      fighter:{...c.fighter,powers:[...c.fighter.powers]},
    }));
    receive({type:'lobby',network,playing,players});
  }

  function tally() {
    const votes = Object.fromEntries(effectIds.map(id=>[id,0]));
    for (const vote of voters.values()) if (vote) votes[vote]++;
    const state = {type:'tally',votes,viewers:voters.size,closed:locked,round,previous};
    receive(state);
    sendTo(channels[0],{...state,ballots:Object.fromEntries(voters)});
    return votes;
  }

  function resetVotes() {
    for (const client of voters.keys()) voters.set(client,null);
    locked = false;
    tally();
  }

  function vote(c,client,data) {
    if (data.key === c.key) {
      if (!voters.has(client)) voters.set(client,null);
    } else {
      if (!voters.has(client) || locked || !member(twists,data.vote) || voters.get(client)===data.vote) return;
      voters.set(client,data.vote);
    }
    tally();
  }

  async function directRound({hp,seconds}) {
    if (locked || !playing || !Number.isFinite(seconds) || !Array.isArray(hp) ||
        hp.length!==2 || !hp.every(Number.isFinite)) return;
    const token = sequence;
    locked = true;
    round++;
    const votes = tally();
    let effect, timer;
    try {
      const timeout = new Promise(resolve=>{ timer = setTimeout(resolve,11000); });
      effect = await Promise.race([direct({votes,hp:hp.map(Math.round),seconds:Math.ceil(seconds),previous,round}),timeout]);
    } catch { /* Honour the vote locally if the director is unavailable. */ }
    finally { clearTimeout(timer); }
    if (token !== sequence || !playing || disposed) return;
    if (!member(twists,effect?.id)) {
      const top = Math.max(...Object.values(votes));
      const candidates = effectIds.filter(id=>votes[id]===top && (top || id!==previous));
      const id = candidates[Math.floor(Math.random()*candidates.length)];
      effect = {id,title:twists[id][0],comment:twists[id][1],strength:1,live:false};
    }
    previous = effect.id;
    receive({type:'twist',effect,total:Object.values(votes).reduce((a,b)=>a+b,0)});
    resetVotes();
  }

  function choose(c,value) {
    const next = fighterChoice(value);
    if (!next) return;
    const prior = c.fighter;
    if (next.art==='custom' && prior.designId && value.designId===prior.designId &&
        next.pixels.every((row,i)=>row===prior.pixels[i])) {
      next.designId = prior.designId;
      next.rendering = prior.rendering;
    } else {
      c.portrait = null;
    }
    c.fighter = next;
    lobby();
  }

  async function generate(c,data) {
    if (typeof data.description!=='string' || !data.description.trim()) return;
    const requestId = typeof data.requestId==='string' ? data.requestId.slice(0,32) : undefined;
    const fail = note=>sendTo(c,{type:'designError',requestId,note});
    if (c.busy || Date.now()<c.nextDesign) return fail('Please wait a few seconds, then try again.');
    c.busy = true;
    c.nextDesign = Date.now()+12000;
    const token = sequence;
    let selection, pending;
    async function portrait(url) {
      if (!selection) {
        pending = url || null;
        return;
      }
      const selected = () => current(c) && c.fighter.designId===selection;
      if (!selected()) return;
      const image = typeof url==='string' && url.startsWith('data:image/png;base64,') ? url : null;
      const update = {type:'portrait',id:c.id,designId:selection,image};
      c.fighter.rendering = false;
      receive(update);
      const small = await thumbnail(image);
      if (!selected()) return;
      c.portrait = {...update,image:small};
      sendTo(c,c.portrait);
    }
    try {
      const result = await design({description:data.description.trim().slice(0,80),player:c.id,hostKey:c.hostKey},portrait);
      if (!current(c)) return;
      if (playing || token!==sequence) return fail('Generate again when the fight ends.');
      const fighter = fighterChoice(result);
      if (!fighter || fighter.art!=='custom') throw Error('Invalid fighter');
      const choices = equipped(data.powers);
      if (choices.length>=2) fighter.powers = choices;
      fighter.power = fighter.powers[0];
      selection = typeof result.designId==='string' && result.designId ? result.designId.slice(0,64) : key();
      fighter.designId = selection;
      fighter.live = result.live === true;
      fighter.rendering = !!result.rendering;
      c.portrait = null;
      c.fighter = fighter;
      sendTo(c,{type:'designed',requestId,fighter});
      lobby();
      if (pending!==undefined) portrait(pending);
    } catch {
      if (current(c)) fail('Codex is busy. Choose a fighter or try again.');
    } finally { c.busy = false; }
  }

  function phone(c,client,data) {
    const {id,socket} = c;
    if (data.ticket!==undefined) {
      if (data.ticket!==id+'-'+c.key || typeof data.owner!=='string' || !/^[a-f0-9]{32}$/.test(data.owner)) {
        return socket.reject(client,4002);
      }
      if (c.owner && c.owner!==data.owner) return socket.reject(client,4003);
      clearTimeout(c.release);
      const old = c.client;
      c.client = client;
      c.owner = data.owner;
      c.mode = 'setup';
      socket.select(client);
      if (old && old!==client) socket.reject(old,4001);
      sendTo(c,{type:'paired',id});
      if (c.portrait) sendTo(c,c.portrait);
      sendTo(c,{type:'fight',active:playing});
      lobby();
      return;
    }
    if (c.client!==client) return;
    const {type,x,y,mode} = data;
    if (type==='leave') return release(c);
    if (!playing && type==='choose') return choose(c,data.fighter);
    if (!playing && type==='design') return generate(c,data);
    if (type==='mode' && ['motion','touch','setup','paused'].includes(mode)) {
      c.mode = mode;
      lobby();
    }
    if (type==='move' && Number.isFinite(x) && Number.isFinite(y) &&
        Math.abs(x)<=1 && Math.abs(y)<=1) receive({type,id,x,y});
    if (type==='fire' || type==='power' || type==='select') {
      const ability = c.fighter.powers.includes(data.power) ? data.power : c.fighter.power;
      if (type==='select') c.fighter.power = ability;
      receive({type,id,ability});
    }
  }

  function disconnect(c,client) {
    if (!c.id) {
      if (voters.delete(client)) tally();
    } else if (client && client===c.client) {
      c.client = undefined;
      c.mode = 'waiting';
      c.release = setTimeout(()=>release(c),20000);
      lobby();
    }
  }

  function connect(c) {
    if (!current(c)) return;
    const socket = c.socket = new SiteSocket('host',c.hostKey,c.id ? 'phone' : 'audience');
    const active = () => current(c) && socket===c.socket;
    c.timeout = setTimeout(()=>{
      if (active() && !ready(c)) {
        c.failed = true;
        lobby();
      }
    },12000);
    socket.onopen = ({channel}) => {
      if (!active()) return;
      clearTimeout(c.timeout);
      c.key = channel;
      if (!c.qr) makeCode(c);
      c.failed = !!c.qrFailed;
      c.attempt = 0;
      lobby();
      if (!c.id) tally();
    };
    socket.onmessage = ({data,clientId}) => {
      if (!active() || typeof data!=='string' || data.length>4096 ||
          typeof clientId!=='string' || !clientId.length || clientId.length>128) return;
      let message;
      try { message = JSON.parse(data); } catch { return; }
      if (!message || typeof message!=='object' || Array.isArray(message)) return;
      if (c.id) phone(c,clientId,message);
      else vote(c,clientId,message);
    };
    socket.onleave = ({clientId})=>{ if (active()) disconnect(c,clientId); };
    socket.onclose = () => {
      if (!active()) return;
      clearTimeout(c.timeout);
      if (c.id) disconnect(c,c.client);
      c.failed = true;
      lobby();
      c.retry = setTimeout(()=>connect(c),Math.min(8000,800*2**c.attempt++));
    };
  }

  function makeChannel(id) {
    // Only the derived join key is ever placed in a link or sent to a peer.
    return {id,hostKey:key(),url:'',qr:'',mode:'waiting',attempt:0,
      fighter:id ? original(id) : null, nextDesign:0};
  }

  async function makeCode(c) {
    const path = c.id ? '/controller.html?room=1#'+c.id+'-' : '/vote.html?room=1#';
    c.url = location.origin+path+c.key;
    try {
      const code = await qr(c.url);
      if (!current(c)) return;
      c.qr = code;
      c.qrFailed = false;
      if (ready(c)) c.failed = false;
      if (!c.id) receive({type:'links',voteUrl:c.url,qr:code});
    } catch { c.qrFailed = c.failed = true; }
    if (current(c)) lobby();
  }

  function retire(c) {
    clearTimeout(c.release);
    clearTimeout(c.retry);
    clearTimeout(c.timeout);
    // close flushes the final bye directly to all connected peers.
    c.socket?.close(c.id ? 4001 : 4002);
  }

  function release(c) {
    if (!current(c) || !c.id) return;
    const replacement = channels[c.id] = makeChannel(c.id);
    retire(c);
    connect(replacement);
    lobby();
  }

  function start() {
    if (enabled || disposed) return;
    enabled = true;
    channels = [0,1,2].map(makeChannel);
    channels.forEach(connect);
    lobby();
  }

  function stop() {
    enabled = false;
    sequence++;
    channels.forEach(retire);
    voters.clear();
    channels = [0,1,2].map(makeChannel);
    if (!disposed) {
      receive({type:'links'});
      lobby();
    }
  }

  function send(data) {
    if (disposed) return false;
    switch (data.type) {
      case 'start': start(); break;
      case 'stop': stop(); break;
      case 'retry':
        for (const c of channels) if (c.failed) {
          clearTimeout(c.retry);
          clearTimeout(c.timeout);
          c.failed = false;
          if (!ready(c)) {
            const old = c.socket;
            c.socket = null;
            old?.close();
            connect(c);
          } else if (!c.qr) makeCode(c);
        }
        lobby();
        break;
      case 'release': {
        const slot = channels[data.id];
        if (slot?.id===data.id) release(slot);
        break;
      }
      case 'match':
      case 'end':
        playing = data.type==='match';
        sequence++;
        round = 0;
        previous = '';
        locked = false;
        if (playing) tally();
        else resetVotes();
        for (const c of playerSlots()) sendTo(c,{type:'fight',active:playing});
        lobby();
        break;
      case 'direct': directRound(data); break;
      case 'vitals':
        for (const c of playerSlots()) {
          const i = c.id-1;
          sendTo(c,{type:'vitals',hp:data.hp[i],charge:data.charge[i]});
        }
        break;
    }
    return true;
  }

  start();
  return {send,close() { if (!disposed) { disposed = true; stop(); } }};
}
