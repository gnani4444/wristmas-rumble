import { drawLogo, drawController, drawCity } from './winter.js';
import { artUrl, original, powers } from './roster.js';
import { createMatch } from './match.js';

const get = id => document.getElementById(id);
const message = get('instruction');
const retry = get('retry');
// Old links should open a fresh hosted room even after the event relay is gone.
if (location.hash.startsWith('#stage=') || location.hash === '#live') history.replaceState(null,'','#pair');
const local = location.protocol==='http:';
const hosted = location.hash === '#pair';
const standalone = !local && !hosted;
const touchScreen = matchMedia('(pointer:coarse)');
let room;
let socket;
let network;
let players = [];
let retryHandle;
let currentAudience;
const match = createMatch(send);
const portraits = new Map();
drawLogo(get('title'));
drawCity(get('city'),get('snow'));

const stations = Array.from(document.querySelectorAll('.duel [data-player]'), (element,index) => {
  const id = index + 1;
  element.append(get('station').content.cloneNode(true));
  const find = selector => element.querySelector(selector);
  find('h2 span').textContent = id;
  drawController(find('.controller'));
  find('.code').title = 'Open Player ' + id + ' controller';
  find('img').alt = 'Scan to join as Player ' + id;
  find('.release').onclick = () => send({type:'release',id});
  find('.release').setAttribute('aria-label','Disconnect Player ' + id);
  if (standalone) {
    const pick = find('.choose-kit');
    pick.hidden = false;
    pick.setAttribute('aria-label','Player '+id+' fighter and powers');
    find('.signal').hidden = true;
    pick.onclick = async () => {
      const {openLoadout} = await import('./loadout.js');
      openLoadout(index,players[index].fighter,fighter=>{
        players[index].fighter = fighter;
        showLobby({network:'solo',players});
      });
    };
  }
  return {
    id, element, field: find('.field'), portrait:find('.portrait'), reading:find('.reading'),
    status:find('.signal'), code:find('.code'), qr:find('img'), standby:find('.standby'),
    release:find('.release'), name:find('strong'), power:find('.bio span'),
  };
});

function send(data) {
  if (room) { room.send(data); return true; }
  if (socket?.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify(data));
  return true;
}

function paint(s,fighter) {
  const portrait = portraits.get(s.id);
  if (portrait && fighter.designId === portrait.designId) {
    fighter.image = portrait.image;
    fighter.rendering = false;
  }
  const url = artUrl(fighter);
  if (s.portrait.getAttribute('src') !== url) s.portrait.src = url;
  s.field.classList.toggle('regent',fighter.art==='volt');
  s.portrait.classList.toggle('pixel',fighter.art === 'custom' && !fighter.image);
  s.field.classList.toggle('drawing',!!fighter.rendering);
  s.reading.textContent = fighter.rendering ? 'Codex is drawing…' : '';
}

function receivePortrait(data) {
  const f = players[data.id-1]?.fighter;
  if (!f?.designId || f.designId !== data.designId) return;
  const s = stations[data.id-1];
  portraits.set(data.id,data);
  paint(s,f);
  match.receive(data);
  if (data.image && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    s.portrait.animate([{filter:'brightness(2.4)',transform:'scale(.6)'},{transform:'scale(1.12)'},{transform:'scale(1)'}],420);
  }
}

function showLobby(state) {
  network = state.network;
  players = state.players;
  const online = players.filter(p => p.online).length;
  const joined = players.filter(p => ['motion','touch'].includes(p.mode)).length;
  const labels = {setup:'Setting up', motion:'Motion active', touch:'Touch active', paused:'Paused'};
  const hints = {
    starting:'Connecting phones to the arena…',
    failed:'Phone relay unavailable. Retry or play on this keyboard.',
    stopped:'Phone access is off.',
    preview: online === 2 ? '' : 'Local preview · Click a code to test in a new tab.',
    offline:'Reconnecting to the arena…',
    solo:'60 seconds • Last fighter standing wins',
  };
  const hint = [
    'Scan a player code to fight or the audience code to vote',
    'Second player, scan to join the fight',
    joined === 2 ? 'Fighters ready! Start the rumble.' : 'Choose a fighter and enable motion on each phone',
  ];
  const waiting = players.some(p => p.reserved && !p.online);
  const paused = players.find(p=>p.mode==='paused');
  message.textContent = paused ? 'Player ' + paused.id + ', reopen your phone controller' :
    hints[network] || (waiting ? 'Reconnecting phone…' : hint[online]);
  get('count').textContent = standalone ? 'Wristmas Rumble' : online + '/2 connected';
  get('count').classList.toggle('live',online === 2);
  get('stop').hidden = network !== 'ready' || hosted;
  retry.hidden = !['failed','stopped'].includes(network);
  retry.textContent = network === 'failed' ? 'Retry connection' : 'Start phone access';
  get('fight').textContent = online === 2 ? 'Start fight' : 'Fight vs CPU';
  get('fight').disabled = (state.playing && !match.active()) || online > joined;
  if (state.playing && !match.active()) message.textContent = 'A match is running in another arena.';
  get('keys').hidden = online > 0;
  get('localDuel').hidden = online > 0 || touchScreen.matches;
  for (const p of players) {
    const s = stations[p.id - 1];
    const showCode = !p.reserved && !!p.qr;
    s.field.hidden = !(standalone || p.reserved);
    s.code.hidden = !showCode;
    s.release.hidden = !p.reserved;
    s.standby.hidden = showCode || p.reserved || standalone;
    s.standby.textContent = retry.hidden ? 'Connecting…' : 'Offline';
    s.status.classList.toggle('live',p.online);
    s.status.textContent = standalone ? (p.id===1 ? 'You' : 'Rival') :
      p.online ? labels[p.mode] : p.reserved ? 'Reconnecting…' : 'Waiting for phone';
    if (showCode && s.code.href !== p.url) {
      s.code.href = p.url;
      s.qr.src = p.qr;
    }
    const fighter = p.fighter || original(p.id);
    if (!p.reserved) portraits.delete(s.id);
    paint(s,fighter);
    s.name.textContent = fighter.name;
    s.power.textContent = (fighter.powers || [fighter.power]).map(p=>powers[p]).join(' · ');
  }
  match.connections(players);
}

function links(data) {
  currentAudience = data.voteUrl;
  const link = get('voteLink');
  link.hidden = get('smallVote').hidden = !data.voteUrl;
  document.querySelector('.versus').hidden = !!data.voteUrl;
  if (data.voteUrl) {
    link.href = get('smallVote').href = data.voteUrl;
    link.querySelector('img').src = get('smallVote').querySelector('img').src = data.qr;
  }
  get('site').hidden = hosted || !data.siteUrl || network !== 'ready';
  if (data.siteUrl) get('site').href = data.siteUrl;
}

function empty(network) {
  showLobby({network,players:stations.map(s => ({id:s.id,fighter:original(s.id)}))});
}

function receive(data) {
    if (data.type === 'lobby') return showLobby(data);
    if (data.type === 'portrait') return receivePortrait(data);
    if (data.type === 'links') return links(data);
    if (data.type === 'select') {
      const f=players[data.id-1]?.fighter;
      if (f?.powers?.includes(data.ability)) f.power=data.ability;
    }
    if (data.type === 'tally') {
      get('viewers').textContent = currentAudience && data.viewers ? data.viewers + ' watching' : '';
    }
    match.receive(data);
    if (match.active() || !data.id) return;
    const s = stations[data.id-1];
    if (data.type === 'move') {
      s.portrait.style.translate = data.x * 14 + '% ' + data.y * 12 + '%';
    } else if (data.type === 'fire' || data.type === 'power') {
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const facing = data.id===2 ? -1 : 1;
        const amount = data.type==='power' ? 1.22 : 1.1;
        s.portrait.animate([{scale:facing+' 1'},{scale:facing*amount+' '+amount},{scale:facing+' 1'}],280);
      }
    }
}

async function pairOnSite() {
  get('solo').hidden=false;
  empty('starting');
  try {
    const [{createRoom}, {default:QR}, {design,direct}] = await Promise.all([
      import('./site-room.js'),import('./qr.js'),import('./site-design.js'),
    ]);
    room = createRoom({receive,qr:url=>QR.toDataURL(url,{scale:7,margin:4}),design,direct});
  } catch (error) {
    console.error(error);
    empty('failed');
    retry.onclick=()=>location.reload();
  }
}

function connect() {
  socket = new WebSocket('ws://' + location.host + '/arena');
  socket.onmessage = event => receive(JSON.parse(event.data));
  socket.onclose = () => {
    empty('offline');
    links({});
    clearTimeout(retryHandle);
    retryHandle = setTimeout(connect,2200);
  };
}

let lastLocal = false;
function start(keyboardDuel) {
  if (get('fight').disabled || match.active()) return;
  lastLocal = keyboardDuel;
  match.start(players, keyboardDuel);
}
get('fight').onclick = () => start(false);
get('localDuel').onclick = () => start(true);
get('again').onclick = () => {
  match.lobby();
  start(lastLocal);
};
retry.onclick = () => send({type:network === 'failed' ? 'retry' : 'start'});
get('about').onclick = () => get('aboutGame').showModal();
get('guide').onclick = () => get('help').showModal();
get('done').onclick = () => get('help').close();
get('stop').onclick = () => {
  send({type:'stop'});
  get('help').close();
};
const fullscreen = get('fullscreen');
fullscreen.hidden = !document.fullscreenEnabled;
fullscreen.onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen();
};
document.onfullscreenchange = () => {
  fullscreen.setAttribute('aria-label',document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen');
};
if (touchScreen.matches) get('keys').textContent = 'Drag to move · Tap Fire or Power';
if (standalone) {
  document.body.classList.add('standalone');
  get('joinMac').hidden=false;
  get('pairStep').hidden=false;
  get('phoneHelp').textContent = 'Dodge, fire and unleash your power. Play against the CPU or use two sets of keyboard controls.';
  empty('solo');
} else if (hosted) pairOnSite();
else connect();
window.addEventListener('pagehide',()=>room?.close());
window.addEventListener('pageshow',event=>{ if (hosted && event.persisted) location.reload(); });
window.addEventListener('hashchange',()=>location.reload());
