import { randomBytes } from 'node:crypto';
import QRCode from 'qrcode';
import { twists, original, powers, roster } from './public/roster.js';
import { localFighter } from './public/site-design.js';

const liveArtist = process.env.WRISTMAS_LOCAL_CODEX === '1';
const effects = Object.keys(twists);
const audience = new Map();
const audienceKey = randomBytes(12).toString('hex');
const site = 'https://wristmas-rumble-shipmas-ldn.nobleshrew65.chatgpt.site';
let room = {};
let stage;
let sequence = 0;
let round = 0;
let previous = '';
let closed = false;
let lastCall = 0;

export async function links(origin) {
  room = {};
  if (!origin) return;
  const voteUrl = origin + '/vote#' + audienceKey;
  const siteUrl = site + '/#pair';
  const qr = await QRCode.toDataURL(voteUrl, {scale: 6, margin: 4});
  room = {voteUrl, siteUrl, qr};
}

function tally() {
  const votes = Object.fromEntries(effects.map(id => [id,0]));
  for (const vote of audience.values()) if (vote) votes[vote]++;
  return {type:'tally', votes, viewers:audience.size, closed, round, previous};
}

function update() {
  const state = tally();
  for (const [client, vote] of audience) {
    if (client.readyState === 1) client.send(JSON.stringify({...state, vote}));
  }
  stage.broadcast(state);
}

function resetBallot() {
  for (const socket of audience.keys()) audience.set(socket, null);
  closed = false;
  update();
}

function message(data) {
  try { return JSON.parse(data) || {}; } catch { return {}; }
}

export function spectator(socket) {
  const limit = setTimeout(() => socket.close(4002), 10000);
  socket.once('message', data => {
    clearTimeout(limit);
    if (message(data).key !== audienceKey) return socket.close(4002);
    audience.set(socket,null);
    update();
    let lastVote = 0;
    socket.on('message', raw => {
      const {vote} = message(raw);
      if (closed || !effects.includes(vote) || Date.now()-lastVote < 180) return;
      lastVote = Date.now();
      audience.set(socket,vote);
      update();
    });
    socket.on('close', () => {
      audience.delete(socket);
      update();
    });
  });
}

export function setup(options) {
  stage = options;
}

export function welcome(socket) {
  socket.send(JSON.stringify({type:'links',...room}));
  socket.send(JSON.stringify(tally()));
}

export function refreshLinks() {
  stage.broadcast({type:'links',...room});
}

function localTwist(votes) {
  const most = Math.max(...Object.values(votes));
  const options = effects.filter(id => votes[id] === most && (most || previous !== id));
  const id = options[Math.floor(Math.random()*options.length)];
  return {id, title:twists[id][0], comment:twists[id][1], strength:1, live:false};
}

export async function hostCommand(socket, data) {
  if (data.type === 'match') {
    sequence++;
    round = 0;
    previous = '';
    // Keep the audience's opening votes from the lobby.
    closed = false;
    update();
  }
  if (data.type === 'end') {
    sequence++;
    round = 0;
    previous = '';
    resetBallot();
  }
  if (data.type !== 'direct' || closed || Date.now()-lastCall < 9500) return;
  if (!Number.isFinite(data.seconds) || !Array.isArray(data.hp) || data.hp.length !== 2 || !data.hp.every(Number.isFinite)) return;
  lastCall = Date.now();
  const token = sequence;
  closed = true;
  round++;
  const {votes} = tally();
  update();
  const state = {votes, hp:data.hp.map(Math.round), seconds:Math.ceil(data.seconds), previous, round};
  let effect;
  try {
    if (liveArtist) {
      const {direct} = await import('./director.js');
      effect = await direct(state);
    } else effect = localTwist(votes);
    if (!effects.includes(effect?.id)) throw Error('Unknown effect');
  } catch {
    effect = localTwist(votes);
  }
  if (token !== sequence) return;
  previous = effect.id;
  const total = Object.values(votes).reduce((a,b) => a+b, 0);
  if (socket.readyState === 1) socket.send(JSON.stringify({type:'twist',effect,total}));
  resetBallot();
}

function validFighter(f) {
  if (!f || typeof f.name !== 'string' || typeof f.art !== 'string' ||
      typeof f.power !== 'string' || !Object.hasOwn(powers, f.power)) return false;
  if (f.art !== 'custom') return Object.hasOwn(roster,f.art);
  return Array.isArray(f.pixels) && f.pixels.length === 16 &&
    f.pixels.every(row => typeof row === 'string' && /^[0-9]{16}$/.test(row));
}

// A player can redesign while the artist works. Keep at most one active
// render per station and only start a queued design if it is still selected.
const artists = new Map();
function drawPortrait(slot, description, fighter) {
  const {id, owner} = slot;
  const {pixels, designId} = fighter;
  const selected = () => slot.owner === owner && slot.fighter.designId === designId;
  async function render() {
    if (!selected()) return;
    let image = null;
    try {
      const {portrait} = await import('./portrait.js');
      const result = await portrait({description,pixels});
      if (result && selected()) {
        const {default:sharp} = await import('sharp');
        const thumbnail = await sharp(result).resize(320,320,{fit:'inside',withoutEnlargement:true})
          .png({palette:true,effort:3}).toBuffer();
        image = 'data:image/png;base64,' + thumbnail.toString('base64');
      }
    } catch {
      // The first sprite stays available even if the image service is down.
    }
    if (!selected()) return;
    slot.fighter.rendering = false;
    const update = {type:'portrait',id,designId,image};
    slot.portrait = update;
    if (slot.socket?.readyState === 1) slot.socket.send(JSON.stringify(update));
    stage.broadcast(update);
  }
  const job = (artists.get(id) || Promise.resolve()).then(render,render);
  artists.set(id,job);
  const clear = () => { if (artists.get(id) === job) artists.delete(id); };
  job.then(clear,clear);
}

export async function choose(slot, data, changed) {
  const socket = slot.socket;
  const current = slot.fighter || original(slot.id);
  if (data.type === 'choose' && validFighter(data.fighter)) {
    const {name, power, art, pixels} = data.fighter;
    const choices = Array.isArray(data.fighter.powers) ? data.fighter.powers.filter(p=>typeof p === 'string' && Object.hasOwn(powers,p)) : [];
    const selected = [...new Set([power,...choices])].slice(0,3);
    if (selected.length < 2) selected.push(power==='spread'?'shield':'spread');
    slot.fighter = {name:name.trim().slice(0,20) || current.name, power, powers:selected, art, pixels:art === 'custom' ? pixels : undefined};
    if (art === 'custom' && current.designId && data.fighter.designId === current.designId &&
        pixels.every((row,i) => row === current.pixels[i])) {
      slot.fighter.designId = current.designId;
      slot.fighter.rendering = current.rendering;
    } else {
      slot.portrait = null;
    }
    changed();
  }
  if (data.type !== 'design' || typeof data.description !== 'string' || !data.description.trim()) return;
  const requestId = typeof data.requestId === 'string' ? data.requestId.slice(0,32) : undefined;
  if (slot.busy || Date.now() - (slot.lastDesign || 0) < 12000) {
    socket.send(JSON.stringify({type:'designError',requestId,note:'Please wait a few seconds, then try again.'}));
    return;
  }
  slot.busy = true;
  slot.lastDesign = Date.now();
  const owner = slot.owner;
  try {
    const description = data.description.trim().slice(0,80);
    let fighter;
    if (liveArtist) {
      const {design} = await import('./director.js');
      fighter = await design({player:slot.id,description});
    }
    if (!fighter?.live) fighter = localFighter(description,slot.id);
    if (slot.owner !== owner || !slot.socket) return;
    if (stage.playing()) {
      slot.socket.send(JSON.stringify({type:'designError',requestId,note:'The fight started. Generate again in the lobby.'}));
      return;
    }
    if (!validFighter(fighter)) throw Error('Try again');
    const choices = Array.isArray(data.powers) ? [...new Set(data.powers.filter(p=>typeof p === 'string' && Object.hasOwn(powers,p)))].slice(0,3) : [];
    fighter.powers = choices.length >= 2 ? choices : [fighter.power, fighter.power==='spread'?'shield':'spread'];
    fighter.power = fighter.powers[0];
    fighter.designId = randomBytes(12).toString('hex');
    fighter.rendering = fighter.live === true;
    slot.fighter = fighter;
    slot.portrait = null;
    slot.socket.send(JSON.stringify({type:'designed',requestId,fighter}));
    changed();
    if (fighter.rendering) drawPortrait(slot,description,fighter);
  } catch {
    if (slot.owner === owner) slot.socket?.send(JSON.stringify({type:'designError',requestId,note:'Codex is busy. Choose a fighter or try again.'}));
  } finally {
    if (slot.owner === owner) slot.busy = false;
  }
}
