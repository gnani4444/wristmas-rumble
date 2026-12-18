const OPEN = 1;
const CLOSED = 3;
const capability = /^[a-f0-9]{32}$/;
const isKey = value => typeof value === 'string' && capability.test(value);
const volatile = new Set(['move', 'vitals', 'tally']);
const realtime = new Set(['move', 'vitals', 'fire', 'power', 'select']);

function nonce() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}

function parse(value) {
  try { return JSON.parse(value); } catch { return null; }
}

function identity(role, key) {
  if (role === 'host') return nonce();
  const storage = `wristmas-peer:${role}:${key}`;
  const id = nonce();
  try {
    const saved = sessionStorage.getItem(storage);
    if (capability.test(saved)) return saved;
    sessionStorage.setItem(storage, id);
  } catch { /* This tab still has an anonymous identity. */ }
  return id;
}

export class SiteSocket {
  constructor(role, key, peerRole = 'host') {
    this.role = role;
    this.peerRole = peerRole;
    this.key = key;
    this.side = role === 'host' ? 0 : 1;
    this.readyState = 0;
    this.sid = nonce();
    this.clientId = identity(role, key);
    this.after = 0;
    this.lastWrite = 0;
    this.retryAt = 0;
    this.sequence = 0;
    this.startedAt = Date.now();
    this.outbox = [];
    this.latest = new Map();
    this.clients = new Map();
    this.retired = new Set();
    this.playing = false;
    if (!isKey(key)) queueMicrotask(() => this.shutdown(4002));
    else this.schedule(0);
  }

  get bufferedAmount() {
    return this.channel?.bufferedAmount || 0;
  }

  get direct() {
    return this.channel?.readyState === 'open' && this.pc?.connectionState === 'connected';
  }

  make(kind, to, fields) {
    return { kind, to, sid: this.sid, clientId: this.clientId, role: this.role, n: ++this.sequence, ...fields };
  }

  enqueue(kind, to, fields) {
    const envelope = this.make(kind, to, fields);
    this.outbox.push(envelope);
    this.schedule(0);
  }

  send(data, clientId) {
    if (this.readyState !== OPEN || typeof data !== 'string') return;
    const message = parse(data);
    if (!message) return;
    if (message.type === 'fight') this.playing = message.active === true;
    const peer = this.side ? this.peer : this.clients.get(clientId ?? this.primary);
    if (clientId && !peer) return;
    const type = message.type;
    if (peer?.sid === this.rtcSid && realtime.has(type) && this.direct) {
      if (volatile.has(type) && this.bufferedAmount > 2048) return;
      try { this.channel.send(data); return; } catch { /* Resume through the site. */ }
    }
    if (volatile.has(type)) {
      this.latest.set(`${peer?.sid ?? ''}:${type}`, this.make('data', peer?.sid, { data }));
    } else {
      this.enqueue('data', peer?.sid, { data });
    }
  }

  schedule(delay) {
    if (this.readyState === CLOSED || this.running) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.sync(), Math.max(delay,this.retryAt-Date.now()));
  }

  async request(items, keepalive = false) {
    // Keep an idle lobby joinable. Normal game updates already signal presence.
    const presence = !this.side && Date.now() - this.lastWrite > 15000;
    const response = await fetch('/api/sync', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store', keepalive,
      redirect: 'error',
      signal: keepalive ? undefined : AbortSignal.timeout?.(7000),
      body: JSON.stringify({ key: this.key, side: this.side, sid:this.sid, role:this.role,
        after: this.after, items, presence }),
    });
    if (response.status === 429) {
      const seconds = Math.min(60,Math.max(1,Number(response.headers.get('Retry-After')) || 1));
      this.retryAt = Date.now()+seconds*1000+Math.floor(Math.random()*250);
      await response.body?.cancel();
      throw new Error('Site sync temporarily limited');
    }
    if (!response.ok) throw new Error('Site sync failed');
    const result = await response.json();
    if (!this.side && !isKey(result.channel)) throw new Error('Missing room key');
    if (items.length || presence) this.lastWrite = Date.now();
    return result;
  }

  async sync() {
    if (this.readyState === CLOSED || this.running) return;
    this.running = true;
    const now = Date.now();
    if (this.side && (!this.helloAt || now - this.helloAt > (this.peer ? 14000 : 4200)) &&
        !this.outbox.some(item => item.kind === 'hello')) {
      this.helloAt = now;
      this.outbox.push(this.make('hello'));
    }
    const pending = [...this.outbox, ...this.latest.values()].sort((a, b) => a.n - b.n);
    const batch = [];
    const sent = new Set();
    for (const item of pending.slice(0, 12)) {
      const raw = JSON.stringify(item);
      if (raw.length > 16000 && batch.length) break;
      batch.push(raw);
      sent.add(item.n);
      if (raw.length > 16000) break;
    }
    let successful = false;
    try {
      const result = await this.request(batch);
      if (this.readyState === CLOSED) return;
      successful = true;
      this.outbox = this.outbox.filter(item => !sent.has(item.n));
      for (const [key, item] of this.latest) if (sent.has(item.n)) this.latest.delete(key);
      if (Number.isSafeInteger(result.after) && result.after >= this.after) this.after = result.after;
      if (!this.side && this.readyState !== OPEN) this.open(result.channel);
      if (Array.isArray(result.items)) {
        for (const raw of result.items) this.receive(parse(raw));
      }
      this.expire(now);
    } catch { /* Request can be retried with the same envelope ids. */ }
    finally {
      this.running = false;
      // Direct links already carry controls and health updates. Check the
      // mailbox less often during those fights. Keep HTTP fallback responsive.
      const interval = this.playing && this.role !== 'audience' ? (this.direct ? 1000 : 55) : 400;
      this.schedule(successful ? (this.outbox.length ? 0 : interval) : 1000);
    }
  }

  open(channel) {
    this.readyState = OPEN;
    this.onopen?.({channel});
  }

  receive(message) {
    if (this.readyState === CLOSED || !message || message.role !== this.peerRole ||
        !isKey(message.sid) || !isKey(message.clientId) || !Number.isSafeInteger(message.n) ||
        message.n < 1 || (message.to !== undefined && message.to !== this.sid)) return;
    const { kind, sid, clientId, role, n } = message;
    if (!this.side && kind === 'hello') {
      if (this.retired.has(sid)) return;
      const previous = this.clients.get(clientId);
      if (previous?.sid !== sid) {
        if (!previous && this.clients.size >= (role === 'phone' ? 8 : 512)) return;
        // A phone must pair again. A spectator refreshing their tab keeps their vote.
        if (previous && role === 'phone') this.removeClient(clientId);
        else if (previous) this.retire(previous.sid);
        this.clients.set(clientId, { sid, clientId, role, seen: Date.now(), last: 0 });
      } else previous.seen = Date.now();
      this.enqueue('ready', sid);
      // Only a verified phone becomes primary. Retry a dropped direct link on heartbeat.
      if (role === 'phone' && this.primary === clientId && !this.pc) this.select(clientId);
      return;
    }
    if (this.side && kind === 'ready' && role === 'host' && message.to === this.sid) {
      if (this.peer?.sid === sid) {
        this.peer.seen = Date.now();
        return;
      }
      this.resetRTC();
      this.peer = { sid, clientId, role, seen: Date.now(), last: 0 };
      this.open();
      return;
    }
    const peer = this.side ? this.peer : this.clients.get(clientId);
    if (peer?.sid !== sid || peer.clientId !== clientId || n <= peer.last ||
        (!message.to && !(this.role === 'audience' && kind === 'data'))) return;
    peer.seen = Date.now();
    peer.last = n;
    if (kind === 'bye') {
      if (this.side) this.shutdown(message.code || 1000);
      else this.removeClient(clientId);
    } else if (kind === 'data') {
      this.deliver(message.data, clientId);
    } else if (this.role !== 'audience') {
      this.signalRTC(message, peer).catch(() => this.resetRTC());
    }
  }

  deliver(data, clientId) {
    if (typeof data !== 'string') return;
    const message = parse(data);
    if (!message) return;
    if (this.side && message.type === 'fight' && typeof message.active === 'boolean') this.playing = message.active;
    this.onmessage?.({ data, clientId });
  }

  expire(now) {
    if (this.side) {
      if (this.peer && now - this.peer.seen > 38000) this.shutdown(1006);
      else if (!this.peer && now - this.startedAt > 18000) this.shutdown(4002);
    } else {
      for (const [clientId, { seen }] of this.clients) {
        if (now - seen > 38000) this.removeClient(clientId);
      }
    }
  }

  removeClient(clientId) {
    const peer = this.clients.get(clientId);
    if (!this.clients.delete(clientId)) return;
    this.retire(peer.sid);
    if (this.primary === clientId) {
      this.primary = undefined;
      this.resetRTC();
    }
    this.onleave?.({ clientId });
  }

  retire(sid) {
    this.retired.add(sid);
    if (this.retired.size > 128) this.retired.delete(this.retired.values().next().value);
  }

  reject(clientId, code = 4003) {
    const peer = this.clients.get(clientId);
    if (peer) this.enqueue('bye', peer.sid, { code });
    this.removeClient(clientId);
  }

  select(clientId) {
    const peer = this.clients.get(clientId);
    if (this.side || peer?.role !== 'phone') return;
    this.primary = clientId;
    if (!this.pc || this.rtcSid !== peer.sid) this.offer(peer).catch(() => this.resetRTC());
  }

  resetRTC() {
    this.channel?.close();
    this.pc?.close();
    this.channel = this.pc = this.rtcSid = undefined;
  }

  makeRTC(peer) {
    this.resetRTC();
    if (typeof RTCPeerConnection !== 'function') return;
    const pc = this.pc = new RTCPeerConnection({ iceServers: [] });
    this.rtcSid = peer.sid;
    this.ice = [];
    this.localIce = [];
    this.announced = false;
    pc.onconnectionstatechange = () => {
      if (this.pc === pc && !this.direct) this.schedule(0);
    };
    pc.onicecandidate = ({ candidate }) => {
      if (!candidate || this.pc !== pc) return;
      if (this.announced) this.enqueue('ice', peer.sid, { candidate: candidate.toJSON() });
      else this.localIce.push(candidate.toJSON());
    };
    pc.ondatachannel = ({ channel }) => this.useChannel(pc, channel, peer);
    return pc;
  }

  useChannel(pc, channel, peer) {
    if (this.pc !== pc) return channel.close();
    this.channel = channel;
    channel.onclose = () => { if (this.channel === channel) this.schedule(0); };
    channel.onmessage = ({ data }) => {
      if (this.pc === pc && typeof data === 'string' && data.length <= 4096 && realtime.has(parse(data)?.type)) {
        peer.seen = Date.now();
        this.deliver(data, peer.clientId);
      }
    };
  }

  async offer(peer) {
    const pc = this.makeRTC(peer);
    if (!pc) return;
    this.useChannel(pc, pc.createDataChannel('wristmas'), peer);
    await pc.setLocalDescription(await pc.createOffer());
    this.announceRTC('offer', pc, peer);
  }

  announceRTC(kind, pc, peer) {
    if (this.pc !== pc) return;
    this.enqueue(kind, peer.sid, { sdp: pc.localDescription.toJSON() });
    this.announced = true;
    for (const candidate of this.localIce.splice(0)) this.enqueue('ice', peer.sid, { candidate });
  }

  async signalRTC({ kind, sdp, candidate }, peer) {
    let pc = this.pc;
    if (kind === 'offer' && this.role === 'phone') pc = this.makeRTC(peer);
    if (!pc || this.rtcSid !== peer.sid) return;
    if (kind === 'ice') {
      if (pc.remoteDescription) await pc.addIceCandidate(candidate);
      else if (this.ice.length < 64) this.ice.push(candidate);
      return;
    }
    if (kind !== 'offer' && kind !== 'answer') return;
    await pc.setRemoteDescription(sdp);
    if (this.pc !== pc) return;
    for (const ice of this.ice.splice(0)) await pc.addIceCandidate(ice);
    if (kind === 'offer') {
      await pc.setLocalDescription(await pc.createAnswer());
      this.announceRTC('answer', pc, peer);
    }
  }

  close(code = 1000) {
    const peers = this.side ? [this.peer] : [...this.clients.values()];
    const items = peers.filter(Boolean).slice(0, 12).map(peer => JSON.stringify(this.make('bye', peer.sid, { code })));
    if (items.length) this.request(items, true).catch(() => {});
    this.shutdown(code);
  }

  shutdown(code) {
    if (this.readyState === CLOSED) return;
    this.readyState = CLOSED;
    clearTimeout(this.timer);
    this.resetRTC();
    this.onclose?.({ code });
  }
}
