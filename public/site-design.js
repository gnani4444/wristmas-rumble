import { powers, twists } from './roster.js';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const colors = {black:1, white:2, silver:2, red:3, orange:4, gold:4, yellow:4, blue:5, cyan:5,
  brown:6, green:7, teal:7, purple:8, violet:8, pink:9};
const forms = {
  dragon: 'dragon croc crocodile dinosaur lizard snake',
  bird: 'bird pigeon duck crow eagle owl penguin parrot chicken',
  robot: 'robot cyborg toaster astronaut alien',
  beast: 'wolf fox cat dog bear tiger bunny rabbit hamster raccoon panda goat mouse lion unicorn shark frog reindeer',
  ghost: 'ghost witch wizard mage slime jellyfish squid octopus vampire specter',
  snack: 'potato avocado banana bread mushroom tomato pumpkin cookie cupcake cactus snowman',
};
const costumes = {
  armored:'Iron', crown:'Royal', frosty:'Frost', flaming:'Ember', fiery:'Ember',
  hat:'Captain', knight:'Sir', ninja:'Shadow', pirate:'Captain', royal:'Royal',
  scarf:'Snow', witch:'Hex', wizard:'Wand', spiky:'Spike',
};
const epithets = ['Pocket', 'Midnight', 'Merry', 'Turbo', 'Holly', 'Fable', 'Scrappy', 'Mighty'];
const variants = Object.entries(forms).flatMap(([form, subjects]) => subjects.split(' ').map(subject => [subject, form]));
const effectLines = {
  gravity: ['Your landing has been moved to the ceiling.', 'The floor just lost its biggest fan.'],
  storm: ['Tonight’s forecast calls for a high chance of rocks.', 'Take cover. The sky is throwing hands.'],
  bounce: ['Bank shots are now an extreme sport.', 'The walls would like a turn.'],
  giant: ['The ring just got two sizes smaller.', 'That’s a heavyweight bout now.'],
  wind: ['The arena left the windows open.', 'Looks like the wind joined the fight.'],
  ice: ['Every dodge comes with a free encore.', 'The floor has lost its grip on the situation.'],
};

async function request(path, options, timeout) {
  const controller = new AbortController();
  let timer;
  const expire = new Promise(resolve => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(null);
    }, timeout);
  });
  try {
    const call = fetch(path, {cache:'no-store', redirect:'error', ...options, signal:controller.signal})
      .then(response => response.ok ? response.json() : null);
    return await Promise.race([call, expire]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function post(path, payload) {
  return request(path, {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(payload),
  }, 21000);
}

function validPixels(pixels) {
  return Array.isArray(pixels) && pixels.length === 16 &&
    pixels.every(row => typeof row === 'string' && /^[0-9]{16}$/.test(row)) &&
    pixels.some(row => /[1-9]/.test(row));
}

function cleanText(value, length) {
  return typeof value === 'string' ? value.replace(/\s+/g,' ').replace(/[\p{C}<>]/gu,'').trim().slice(0,length) : '';
}

function sprite(form, body, accent, costume) {
  const grid = Array.from({length:16}, () => Array(16).fill(0));
  function box(x,y,w,h,color) {
    for (let row=y; row<y+h; row++) {
      for (let col=x; col<x+w; col++) grid[row][col] = color;
    }
  }
  function oval(x,y,rx,ry,color) {
    for (let row=y-ry; row<=y+ry; row++) {
      const reach = Math.floor(rx * Math.sqrt(1 - ((row-y)/ry)**2));
      box(x-reach,row,reach*2+1,1,color);
    }
  }
  switch (form) {
    case 'bird':
      oval(7,10,4,3,body);
      oval(10,6,3,3,body);
      box(12,6,2,1,4); box(5,12,2,2,4); box(9,12,2,2,4);
      box(3,8,4,2,accent); oval(7,10,2,1,accent);
      break;
    case 'dragon':
      box(2,9,4,2,body); box(2,7,2,2,body);
      oval(7,10,4,3,body); box(4,6,3,3,accent); box(4,5,1,1,accent);
      oval(10,6,3,3,body); box(11,7,3,2,body);
      box(8,3,1,2,4); box(11,3,1,2,4);
      box(6,11,4,1,accent); box(5,12,3,2,body); box(9,12,3,2,body);
      break;
    case 'robot':
      box(5,8,7,5,body); box(5,12,2,2,accent); box(10,12,2,2,accent);
      box(3,9,2,3,accent); box(12,9,2,3,accent);
      box(6,4,7,5,body); box(8,5,5,2,accent); box(9,2,1,2,accent); box(8,2,3,1,4);
      box(7,10,3,1,2);
      break;
    case 'ghost':
      oval(8,8,5,5,body);
      box(4,9,9,3,body); box(4,12,2,1,accent); box(7,12,2,2,body); box(10,12,2,1,body);
      box(4,7,1,3,accent); box(11,8,2,1,accent); box(9,9,2,2,1);
      break;
    case 'snack':
      oval(8,9,5,4,body);
      box(5,12,2,2,accent); box(9,12,2,2,accent);
      box(6,4,3,2,accent); box(7,3,3,1,accent);
      box(5,8,1,1,accent); box(6,11,1,1,accent); box(10,10,1,1,accent);
      break;
    default:
      oval(7,10,4,3,body); box(2,8,3,2,accent); box(2,7,1,1,accent);
      oval(10,7,3,3,body); box(11,8,3,1,body); box(13,8,1,1,1);
      box(7,3,2,3,body); box(8,4,1,1,accent); box(11,3,2,3,body); box(11,4,1,1,accent);
      box(5,12,2,2,body); box(9,12,2,2,body);
  }
  if (costume === 'pirate' || costume === 'hat' || costume === 'witch' || costume === 'wizard') {
    box(7,4,6,1,accent); box(9,2,2,2,accent); box(10,1,1,1,4);
  } else if (costume === 'crown' || costume === 'royal' || costume === 'knight') {
    box(7,4,6,1,4); box(8,3,1,1,4); box(10,2,1,2,4); box(12,3,1,1,4);
  }
  if (costume === 'scarf' || costume === 'armored') {
    box(7,9,5,1,accent); box(5,10,4,1,accent);
  }
  const eye = form === 'snack' ? 8 : 6;
  box(10,eye,2,2,2); box(11,eye,1,2,1);
  const outlined = grid.map(row => [...row]);
  for (let y=1; y<15; y++) {
    for (let x=1; x<15; x++) {
      if (!grid[y][x]) continue;
      for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        if (!grid[y+dy][x+dx]) outlined[y+dy][x+dx] = 1;
      }
    }
  }
  return outlined.map(row => row.join(''));
}

export function localFighter(description, player) {
  const words = description.toLowerCase().match(/[a-z]+/g) || [];
  const seed = [...description.toLowerCase()].reduce((n,char) => Math.imul(n ^ char.charCodeAt(0), 16777619) >>> 0,
    2166136261 + player);
  const [subject, form] = variants.find(([subject]) => words.includes(subject)) || variants[seed % variants.length];
  const tone = words.find(word => Object.hasOwn(colors,word));
  const costume = words.find(word => Object.hasOwn(costumes,word));
  const palette = [3,4,5,6,7,8,9,2];
  const body = colors[tone] ?? palette[seed % palette.length];
  const accent = palette[(palette.indexOf(body)+3) % palette.length];
  const prefix = costumes[costume] || (tone ? tone[0].toUpperCase()+tone.slice(1) : epithets[(seed >>> 6) % epithets.length]);
  const name = (prefix + ' ' + subject[0].toUpperCase() + subject.slice(1)).slice(0,20);
  const tier = {
    dragon:['vortex','frost','nova'], bird:['spread','dash','shield'], robot:['nova','shield','dash'],
    beast:['dash','spread','shield'], ghost:['frost','vortex','nova'], snack:['spud','shield','dash'],
  }[form];
  const preferred = words.find(word => Object.hasOwn(powers,word));
  const loadout = [...new Set([preferred || tier[0], ...tier])].slice(0,3);
  const designId = Array.from(crypto.getRandomValues(new Uint8Array(12)),
    byte => byte.toString(16).padStart(2,'0')).join('');
  return {name, art:'custom', power:loadout[0], powers:loadout, pixels:sprite(form,body,accent,costume),
    designId, live:false, rendering:false};
}

function pngDataUrl(value) {
  return typeof value === 'string' && value.length < 1_500_000 &&
    /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(value);
}

async function portrait(job) {
  const deadline = Date.now() + 115000;
  const query = new URLSearchParams({job});
  await delay(5000);
  while (Date.now() < deadline) {
    const value = await request('/api/portrait?' + query, {}, Math.min(6000,deadline-Date.now()));
    if (pngDataUrl(value?.image)) return value.image;
    if (value && value.pending === false) return null;
    if (Date.now() < deadline) await delay(Math.min(3000,deadline-Date.now()));
  }
  return null;
}

export async function design({description, player, hostKey} = {}, onPortrait) {
  const idea = cleanText(description, 80);
  const seat = player === 2 ? 2 : 1;
  const result = idea ? await post('/api/design', {description:idea,player:seat,hostKey}) : null;
  const fighter = result?.fighter;
  const name = cleanText(fighter?.name,20);
  if (name && fighter.art === 'custom' && Object.hasOwn(powers,fighter.power) &&
      validPixels(fighter.pixels) && typeof fighter.designId === 'string' &&
      /^[a-z0-9_-]{8,80}$/i.test(fighter.designId)) {
    const job = result.job;
    const rendering = fighter.rendering === true && typeof onPortrait === 'function' &&
      typeof job === 'string' && /^[a-z0-9_.-]{1,180}$/i.test(job);
    if (rendering) void portrait(job).catch(() => null).then(onPortrait).catch(() => {});
    const loadout = Array.isArray(fighter.powers) ? fighter.powers.filter(power => Object.hasOwn(powers,power)) : [];
    return {name, art:'custom', power:fighter.power, powers:[...new Set([fighter.power,...loadout])].slice(0,3),
      pixels:fighter.pixels, designId:fighter.designId, live:fighter.live !== false, rendering};
  }
  return localFighter(idea,seat);
}

const bounded = (value,min,max) => Number.isFinite(value) ? Math.max(min,Math.min(max,value)) : min;

export async function direct({hp, votes, seconds, previous, round} = {}) {
  const ids = Object.keys(twists);
  const state = {
    hp:[bounded(hp?.[0],0,100),bounded(hp?.[1],0,100)],
    votes:Object.fromEntries(ids.map(id => [id,Math.floor(bounded(votes?.[id],0,10000))])),
    seconds:bounded(seconds,0,60),
    previous:ids.includes(previous) ? previous : '',
    round:Math.floor(bounded(round,1,60)),
  };
  const highest = Math.max(...Object.values(state.votes));
  const leaders = ids.filter(id => state.votes[id] === highest);
  const rotation = leaders.filter(id => id !== state.previous);
  const candidates = rotation.length ? rotation : leaders;
  const result = await post('/api/direct',state);
  const effect = result?.effect;
  const title = cleanText(effect?.title,24), comment = cleanText(effect?.comment,80);
  const allowed = leaders.length === 1 ? leaders : ids;
  if (allowed.includes(effect?.id) && title && comment && Number.isFinite(effect.strength) &&
      effect.strength >= .7 && effect.strength <= 1.5) {
    return {id:effect.id,strength:effect.strength,title,comment,live:effect.live !== false};
  }
  const id = candidates[Math.floor(Math.random()*candidates.length)];
  return {id, strength:.85 + Math.random()*.35, title:twists[id][0],
    comment:effectLines[id][Math.floor(Math.random()*effectLines[id].length)], live:false};
}
