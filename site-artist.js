import { setTimeout as delay } from 'node:timers/promises';
import sharp from 'sharp';
import { design, direct } from './director.js';
import { portrait } from './portrait.js';
import { powers, twists } from './public/roster.js';

// A fork must explicitly choose its own server before entering an artist secret.
const target = process.env.WRISTMAS_SITE_URL;
if (!target || !URL.canParse(target) || new URL(target).protocol !== 'https:' ||
    new URL(target).origin !== target.replace(/\/$/,'')) {
  console.error('Set WRISTMAS_SITE_URL to the HTTPS origin of the Site you control.');
  process.exit(1);
}
const endpoint = new URL('/api/artist', target);
const limits = {design:20, direct:60};
const modes = Object.keys(twists);
const traits = new Set(('alien astronaut avocado badger banana bear bird bunny cactus cat clown crab crocodile cupcake cyborg ' +
  'deer dinosaur dog dragon duck eagle elf fish fox frog ghost hedgehog jellyfish knight lizard mage monkey moon moth ' +
  'mushroom ninja octopus owl panda penguin pigeon pirate planet potato pumpkin rabbit raccoon reindeer robot samurai santa ' +
  'shark skeleton slime snail snake snowman spider squid star tiger toaster turtle unicorn vampire witch wizard wolf yeti ' +
  'armored crown flame fluffy frosty glasses glowing goggles hat horns icy little neon round scarf spiky striped tiny wings ' +
  'black blue brown gold gray green orange pink purple rainbow red silver teal white yellow').split(' '));

function readSecret() {
  return new Promise(resolve => {
    const input = process.stdin;
    const terminal = input.isTTY;
    if (terminal) {
      process.stderr.write('Paste the Site artist token and press Enter (hidden).\n');
      input.setRawMode(true);
    }
    let secret = '';
    function finish(value) {
      input.off('data', receive);
      input.off('end', end);
      input.off('error', fail);
      if (terminal) input.setRawMode(false);
      input.pause();
      resolve(value);
    }
    function receive(chunk) {
      for (const char of chunk) {
        if (char === '\u0003' || char === '\u0004') return finish('');
        if (char === '\r' || char === '\n') return finish(secret);
        if (terminal && (char === '\u007f' || char === '\b')) secret = secret.slice(0,-1);
        else secret += char;
        if (secret.length > 512) return finish('');
      }
    }
    function end() { finish(secret); }
    function fail() { finish(''); }
    input.setEncoding('utf8');
    input.on('data', receive);
    input.once('end', end);
    input.once('error', fail);
    input.resume();
  });
}

async function smallJson(response) {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      size += value.byteLength;
      if (size > 8192) return null;
      text += decoder.decode(value,{stream:true});
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function request(secret, payload, stopping) {
  try {
    const timeout = AbortSignal.timeout(7000);
    const response = await fetch(endpoint, {
      method:'POST',
      redirect:'error',
      cache:'no-store',
      headers:{Authorization:'Bearer ' + secret,'Content-Type':'application/json'},
      body:JSON.stringify(payload),
      signal:stopping ? AbortSignal.any([stopping,timeout]) : timeout,
    });
    if (payload.op === 'poll' && response.ok) {
      return {status:response.status, body:await smallJson(response)};
    }
    await response.body?.cancel();
    return {status:response.status};
  } catch {
    return {status:0};
  }
}

async function publish(secret, payload) {
  for (const backoff of [0,350,1000]) {
    if (backoff) await delay(backoff);
    const {status} = await request(secret,payload);
    if (status >= 200 && status < 300) return true;
    if (status >= 400 && status < 500 && status !== 408 && status !== 429) break;
  }
  return false;
}

function designArgs(args) {
  if (typeof args?.description !== 'string' || !args.description.trim() ||
      args.description.length > 160 || (args.player !== 1 && args.player !== 2)) return null;
  const words = args.description.toLowerCase().match(/\b[a-z]+\b/g) || [];
  const concept = [...new Set(words.filter(word => traits.has(word)))].slice(0,8);
  return {description:concept.join(' ') || 'festive creature',player:args.player};
}

function directionArgs(args) {
  const cap = (value, min, max) => Number.isFinite(value) ? Math.max(min,Math.min(max,value)) : min;
  if (!Array.isArray(args?.hp) || args.hp.length !== 2 || !args.hp.every(Number.isFinite) ||
      !Number.isFinite(args.seconds)) return null;
  return {
    hp:args.hp.map(hp => cap(hp,0,100)),
    seconds:cap(args.seconds,0,60),
    votes:Object.fromEntries(modes.map(mode => [mode,Math.floor(cap(args.votes?.[mode],0,10000))])),
    previous:modes.includes(args.previous) ? args.previous : '',
    round:Math.floor(cap(args.round,1,60)),
  };
}

function validFighter(value) {
  return value?.live === true && value.art === 'custom' && typeof value.name === 'string' &&
    value.name.length > 0 && value.name.length <= 20 && Object.hasOwn(powers,value.power) &&
    Array.isArray(value.pixels) && value.pixels.length === 16 &&
    value.pixels.every(row => typeof row === 'string' && /^[0-9]{16}$/.test(row)) &&
    value.pixels.some(row => /[1-9]/.test(row));
}

async function designJob(secret, job, args) {
  let fighter;
  try {
    const value = args && await design(args);
    if (validFighter(value)) fighter = {...value,designId:job,rendering:true};
  } catch {}
  const sent = await publish(secret,{op:'result',job,result:fighter ? {fighter} : {}});
  if (!sent || !fighter) return;

  let image = null;
  try {
    const original = await portrait({...args,pixels:fighter.pixels});
    if (original) {
      const thumbnail = await sharp(original,{limitInputPixels:2048*2048})
        .resize(300,300,{fit:'inside',withoutEnlargement:true})
        .png({palette:true,effort:3})
        .toBuffer();
      if (thumbnail.length <= 300000) image = 'data:image/png;base64,' + thumbnail.toString('base64');
    }
  } catch {}
  await publish(secret,{op:'portrait',job,image});
}

async function directJob(secret, job, args) {
  let effect;
  try {
    const value = args && await direct(args);
    if (modes.includes(value?.id) && Number.isFinite(value.strength) && value.strength >= .7 && value.strength <= 1.5 &&
        typeof value.title === 'string' && value.title.length <= 24 && typeof value.comment === 'string' &&
        value.comment.length <= 80) effect = value;
  } catch {}
  await publish(secret,{op:'result',job,result:effect ? {effect} : {}});
}

async function run(secret) {
  const stop = new AbortController();
  const duration = setTimeout(() => stop.abort(),75*60*1000);
  const spent = {design:0,direct:0};
  const running = {design:0,direct:0};
  const jobs = new Set();
  const handled = new Set();
  const shutdown = () => {
    if (stop.signal.aborted) return;
    console.log('Artist stopped polling. Finishing active jobs.');
    stop.abort();
  };
  process.on('SIGINT',shutdown);
  process.on('SIGTERM',shutdown);
  console.log('Site artist is ready for fighter and match jobs.');
  let failures = 0;
  try {
    while (!stop.signal.aborted) {
      const remaining = ['design','direct'].filter(kind => spent[kind] < limits[kind]);
      if (!remaining.length) break;
      const types = remaining.filter(kind => running[kind] < 2);
      if (types.length) {
        const {status,body} = await request(secret,{op:'poll',types},stop.signal);
        if (stop.signal.aborted) break;
        if (status === 401 || status === 403) {
          console.error('The Site did not accept the artist token.');
          process.exitCode = 1;
          break;
        }
        failures = status >= 200 && status < 300 && body ? 0 : failures + 1;
        const {job,kind,args} = body || {};
        if (types.includes(kind) && typeof job === 'string' && /^[a-f0-9]{32}$/.test(job) && !handled.has(job)) {
          const designTask = kind === 'design';
          handled.add(job);
          spent[kind]++;
          running[kind]++;
          const work = designTask ? designJob(secret,job,designArgs(args)) : directJob(secret,job,directionArgs(args));
          jobs.add(work);
          void work.catch(() => {}).finally(() => {
            running[kind]--;
            jobs.delete(work);
          });
        }
      }
      await delay(Math.min(1500 * 2**Math.min(failures,3),12000),undefined,{signal:stop.signal}).catch(() => {});
    }
    await Promise.allSettled(jobs);
  } finally {
    clearTimeout(duration);
    process.off('SIGINT',shutdown);
    process.off('SIGTERM',shutdown);
  }
}

const secret = await readSecret();
if (/^[\x21-\x7e]{16,512}$/.test(secret)) await run(secret);
else {
  console.error('No valid artist token was entered.');
  process.exitCode = 1;
}
