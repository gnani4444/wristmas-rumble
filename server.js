import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import QRCode from 'qrcode';
import { WebSocketServer, WebSocket } from 'ws';
import { openTunnel, closeTunnel } from './tunnel.js';
import * as show from './show.js';
import { original } from './public/roster.js';

const port = Number(process.env.PORT || 4173);
const local = 'http://127.0.0.1:' + port;
const preview = !process.argv.includes('--phones');
const sockets = new WebSocketServer({ noServer: true, maxPayload: 2048 });
const displays = new Set();
let matchHost = null;
const slots = [createSlot(1), createSlot(2)];
const controllerFiles = new Map([
  ['/vote', 'vote.html'],
  ['/vote.css', 'vote.css'],
  ['/vote.js', 'vote.js'],
  ['/roster.js', 'roster.js'],
  ['/site-transport.js', 'site-transport.js'],
  ['/powers.svg', 'powers.svg'],
  ['/pigeon.png', 'pigeon.png'],
  ['/potato.png', 'potato.png'],
  ['/dragon.png', 'dragon.png'],
  ['/volt.png', 'volt.png'],
  ['/picker.css', 'picker.css'],
  ['/play', 'controller.html'],
  ['/controller.js', 'controller.js'],
  ['/tilt.js', 'tilt.js'],
  ['/style.css', 'style.css'],
  ['/jersey.woff2', '../node_modules/@fontsource/jersey-10/files/jersey-10-latin-400-normal.woff2'],
]);
const arenaFiles = new Map([
  ['/', 'index.html'],
  ['/arena.js', 'arena.js'],
  ['/winter.js', 'winter.js'],
  ['/arena.css', 'arena.css'],
  ['/combat.js', 'combat.js'],
  ['/throwables.js', 'throwables.js'],
  ['/voltage.js', 'voltage.js'],
  ['/combat-art.js', 'combat-art.js'],
  ['/match.js', 'match.js'],
  ['/match.css', 'match.css'],
  ['/loadout.css','loadout.css'],
  ['/loadout.js','loadout.js'],
]);
const mime = { html: 'text/html', css: 'text/css', js: 'text/javascript', woff2: 'font/woff2', png:'image/png', svg:'image/svg+xml' };
let phoneOrigin = preview ? local : '';
let network = preview ? 'preview' : 'starting';

function createSlot(id) {
  return { id, key: randomBytes(16).toString('base64url'), owner: null, socket: null,
    releaseTimer: null, mode: 'waiting', qr: '', url: '', fighter: original(id), portrait:null, busy:false, lastDesign:0 };
}

function send(socket, data) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data));
}

function broadcast(data) {
  for (const host of displays) send(host, data);
}
show.setup({broadcast,playing:()=>Boolean(matchHost)});

function lobby() {
  return { type: 'lobby', network, playing:Boolean(matchHost), players: slots.map(({ id, socket, owner, mode, qr, url, fighter }) => ({
    id, online: Boolean(socket), reserved: Boolean(owner), mode, qr, url, fighter,
  })) };
}

async function makeCode(slot) {
  if (!phoneOrigin) return;
  const url = phoneOrigin + '/play#' + slot.id + '-' + slot.key;
  slot.url = url;
  const qr = await QRCode.toDataURL(url, { scale: 8, margin: 4, errorCorrectionLevel: 'M' });
  if (slot.url === url) slot.qr = qr;
}

async function release(slot) {
  clearTimeout(slot.releaseTimer);
  slot.socket?.close(4001, 'Released');
  Object.assign(slot, createSlot(slot.id));
  await makeCode(slot);
  broadcast(lobby());
}

function watch(socket) {
  displays.add(socket);
  send(socket, lobby());
  show.welcome(socket);
  for (const slot of slots) if (slot.portrait) send(socket, slot.portrait);
  socket.on('close', () => {
    displays.delete(socket);
    if (matchHost === socket) setMatch(socket, false);
  });
  socket.on('message', raw => {
    const message = parse(raw);
    if (message.type === 'match' && (!matchHost || matchHost === socket)) setMatch(socket,true);
    if (matchHost === socket) {
      if (message.type === 'end') setMatch(socket,false);
      if (message.type === 'direct') show.hostCommand(socket, message);
      if (message.type === 'vitals') {
        for (const slot of slots) {
          const i = slot.id-1;
          if (slot.socket) send(slot.socket, {type:'vitals', hp:message.hp?.[i], charge:message.charge?.[i]});
        }
      }
    }
    if (message.type === 'release') {
      const slot = slots.find(p => p.id === message.id);
      if (slot) release(slot);
    }
    if (message.type === 'retry' && network === 'failed') startPhones();
    if (message.type === 'stop' && !preview) {
      network = 'stopped';
      phoneOrigin = '';
      closeTunnel();
      show.links('');
      show.refreshLinks();
      for (const slot of slots) release(slot);
    }
    if (message.type === 'start' && network === 'stopped') startPhones();
  });
}

function setMatch(socket, active) {
  matchHost = active ? socket : null;
  show.hostCommand(socket,{type:active ? 'match' : 'end'});
  for (const slot of slots) {
    if (slot.socket) send(slot.socket, {type:'fight',active});
  }
  broadcast(lobby());
}

function parse(raw) {
  try { return JSON.parse(raw) ?? {}; }
  catch { return {}; }
}

function pair(socket) {
  const timeout = setTimeout(() => socket.close(4002), 5000);
  socket.once('message', raw => {
    clearTimeout(timeout);
    const { ticket, owner } = parse(raw);
    const slot = slots.find(p => ticket === p.id + '-' + p.key);
    if (!slot || typeof owner !== 'string' || !/^[a-f0-9]{32}$/.test(owner)) {
      return socket.close(4002, 'Scan the current code');
    }
    if (slot.owner && slot.owner !== owner) return socket.close(4003, 'Already paired');

    clearTimeout(slot.releaseTimer);
    slot.socket?.close(4001, 'Reconnected');
    slot.socket = socket;
    slot.owner = owner;
    slot.mode = 'setup';
    send(socket, { type: 'paired', id: slot.id });
    if (slot.portrait) send(socket, slot.portrait);
    send(socket, {type:'fight',active:Boolean(matchHost)});
    broadcast(lobby());

    socket.on('message', data => {
      if (slot.socket !== socket) return;
      const message = parse(data);
      const { type, x, y, mode } = message;
      if (!matchHost && (type === 'choose' || type === 'design')) {
        show.choose(slot,message,() => broadcast(lobby()));
      }
      if (type === 'leave') return release(slot);
      if (type === 'mode' && ['motion', 'touch', 'setup', 'paused'].includes(mode)) {
        slot.mode = mode;
        broadcast(lobby());
      }
      if (type === 'move' && Number.isFinite(x) && Number.isFinite(y)
          && Math.abs(x) <= 1 && Math.abs(y) <= 1) {
        broadcast({ type, id: slot.id, x, y });
      }
      if (type === 'fire' || type === 'power' || type === 'select') {
        const ability = slot.fighter.powers?.includes(message.power) ? message.power : slot.fighter.power;
        if (type === 'select') slot.fighter = {...slot.fighter, power:ability};
        broadcast({ type, id: slot.id, ability });
      }
    });
    socket.on('close', () => {
      if (slot.socket !== socket) return;
      slot.socket = null;
      slot.mode = 'waiting';
      slot.releaseTimer = setTimeout(() => release(slot), 20000);
      broadcast(lobby());
    });
  });
}

// The optional local server keeps the arena on loopback. The Site hosts its own rooms.
function listener(isHost) {
  const server = createServer(async (req, res) => {
    const path = req.url.split('?')[0];
    const file = controllerFiles.get(path) || (isHost && arenaFiles.get(path));
    if (!file || req.method !== 'GET') return res.writeHead(404).end();
    try {
      const body = await readFile(new URL('./public/' + file, import.meta.url));
      res.writeHead(200, {
        'Content-Type': mime[file.split('.').pop()],
        'Cache-Control': /\.(png|woff2)$/.test(file) ? 'private, max-age=3600' : 'no-store',
        'Referrer-Policy': 'no-referrer',
        'Permissions-Policy': 'gyroscope=(self), accelerometer=(self)',
        'Content-Security-Policy': "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
      });
      res.end(body);
    } catch {
      res.writeHead(500).end('Could not load this resource.');
    }
  });
  server.on('upgrade', (req, socket, head) => {
    const origin = req.headers.origin;
    const localBrowser = origin === local || origin === 'http://localhost:' + port;
    const isArena = req.url === '/arena' && isHost && localBrowser;
    const fromPhone = isHost ? localBrowser : phoneOrigin && origin === phoneOrigin;
    const isPhone = req.url === '/input' && fromPhone;
    const isVoter = req.url === '/audience' && fromPhone;
    if (!isArena && !isPhone && !isVoter) return socket.destroy();
    sockets.handleUpgrade(req, socket, head, ws => {
      ws.alive = true;
      ws.on('error', () => ws.terminate());
      ws.on('pong', () => { ws.alive = true; });
      if (isArena) watch(ws);
      else if (isVoter) show.spectator(ws);
      else pair(ws);
    });
  });
  return server;
}

setInterval(() => {
  for (const ws of sockets.clients) {
    if (!ws.alive) ws.terminate();
    else {
      ws.alive = false;
      ws.ping();
    }
  }
}, 7000).unref();

const controllers = listener(false);
async function startPhones() {
  network = 'starting';
  broadcast(lobby());
  try {
    phoneOrigin = await openTunnel(controllers.address().port, () => {
      phoneOrigin = '';
      network = 'starting';
      show.links('');
      show.refreshLinks();
      for (const slot of slots) release(slot);
      setTimeout(() => {
        if (network === 'starting') startPhones();
      }, 1000);
    });
    network = 'ready';
    await Promise.all([...slots.map(makeCode),show.links(phoneOrigin)]);
    show.refreshLinks();
    broadcast(lobby());
    console.log('Phone pairing ready.');
  } catch (error) {
    console.error(error.message);
    network = 'failed';
    broadcast(lobby());
  }
}

if (preview) await Promise.all([...slots.map(makeCode),show.links(local)]);
else controllers.listen(0, '127.0.0.1', startPhones);
listener(true).listen(port, '127.0.0.1', () => console.log('Arena ' + local));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    closeTunnel();
    process.exit(0);
  });
}
