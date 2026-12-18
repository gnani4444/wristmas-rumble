import { fighterSprite } from './combat-art.js';
import { drawThrowable, drawThrowHit } from './throwables.js';
import { drawBlink, drawForceField, drawLightning, drawVoltAura } from './voltage.js';
export { fighterSprite };

const H = 720, TOP = 105, FLOOR = 644, TICK = 1 / 120;
const RED = '#ff505b', BLUE = '#3aa4ff', GOLD = '#ffdb61', WHITE = '#fffef4', INK = '#080e21';
const ICE = '#78f3ff', VIOLET = '#ba77ff';
const moves = new Set(['spread','shield','dash','frost','vortex','nova','spud','knives','lightning','teleport']);
const fan = [-.18,.15,-.085,.065,0];
const TAU = Math.PI * 2;
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const rand = (a,b) => a + Math.random() * (b-a);

function synth() {
  let ctx, master, muted = false;
  function unlock() {
    if (muted || !window.AudioContext) return;
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
  return {
    tone(from, to, duration, type = 'triangle', volume = .075) {
      if (muted) return;
      if (!ctx) unlock();
      if (ctx?.state !== 'running') return;
      const osc = ctx.createOscillator(), gain = ctx.createGain(), now = ctx.currentTime;
      osc.type = type;
      osc.frequency.setValueAtTime(from, now);
      osc.frequency.exponentialRampToValueAtTime(to, now + duration);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(volume, now + .004);
      gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
      osc.connect(gain).connect(master);
      osc.start(now);
      osc.stop(now + duration);
    },
    mute(value) {
      muted = value;
      if (!value) unlock();
      if (master) master.gain.value = value ? 0 : 1;
    },
    destroy() {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      ctx?.close();
    }
  };
}

const imageCache = new Map();
const flashFrames = new WeakMap();
const edges = new WeakMap();

// Bake the face and enamel cut line once. The rim moves independently on turns.
function sticker(image,pixel) {
  const sprite = document.createElement('canvas');
  const rim = document.createElement('canvas');
  const n = pixel ? 108 : 324;
  sprite.width = sprite.height = rim.width = rim.height = n;
  const c = sprite.getContext('2d');
  const pen = rim.getContext('2d');
  c.imageSmoothingEnabled = !pixel;
  c.imageSmoothingQuality = 'high';
  const ratio = image.naturalWidth / image.naturalHeight || 1;
  const w = n*8/9*Math.min(1,ratio), h = n*8/9*Math.min(1,1/ratio);
  c.drawImage(image,(n-w)/2,(n-h)/2,w,h);
  pen.drawImage(sprite,0,0);
  const shade = c.createLinearGradient(0,0,n*.33,n);
  shade.addColorStop(0,'#fffce877');
  shade.addColorStop(.42,'#ffffff00');
  shade.addColorStop(.62,'#17244000');
  shade.addColorStop(1,'#12183961');
  c.globalCompositeOperation = 'source-atop';
  c.fillStyle = shade;
  c.fillRect(0,0,n,n);
  c.globalCompositeOperation = 'destination-over';
  pen.globalCompositeOperation = 'source-in';
  for (const [radius,colour] of [[n/48,WHITE],[n/32,INK]]) {
    pen.fillStyle = colour;
    pen.fillRect(0,0,n,n);
    for (let i=0;i<16;i++) {
      const a = i*TAU/16;
      c.drawImage(rim,Math.round(Math.cos(a)*radius),Math.round(Math.sin(a)*radius));
    }
  }
  pen.globalCompositeOperation = 'copy';
  pen.drawImage(sprite,0,0);
  pen.globalCompositeOperation = 'source-in';
  pen.fillStyle = '#162148';
  pen.fillRect(0,0,n,n);
  edges.set(sprite,rim);
  return sprite;
}

function crownPortrait(volt) {
  const head = document.createElement('canvas');
  head.width = head.height = 192;
  const c = head.getContext('2d');
  c.lineWidth = 5;
  c.strokeStyle = INK;
  function shape(colour, ...points) {
    c.beginPath();
    for (let i=0;i<points.length;i+=2) c.lineTo(points[i],points[i+1]);
    c.closePath();
    c.fillStyle = colour;
    c.fill();
    c.stroke();
  }
  if (volt) {
    shape('#412989',50,87,24,8,91,56,133,42,127,100,163,178,30,178);
    shape(GOLD,68,78,5,28,67,52,48,8,108,65,150,19,137,82);
    shape('#201c45',41,78,89,48,140,62,142,90,184,109,167,133,122,128,110,149,61,123);
    shape('#6933cb',40,78,89,48,140,62,119,84,77,92,56,118);
    shape(ICE,82,82,130,93,117,105,98,100);
    shape(GOLD,74,129,114,150,136,132,113,164);
    shape(ICE,43,154,85,173,38,167);
    return head;
  }
  shape(GOLD,36,99,5,57,41,66,18,13,68,47,95,7,110,53,143,18,134,80);
  shape('#32937b',57,94,10,80,32,123,55,121,43,169,117,178,122,76);
  shape('#5ad799',42,76,68,45,111,42,144,70,148,100,179,106,171,144,146,162,81,159,52,130);
  shape('#ffdf7e',82,138,166,140,144,163,78,161,59,147);
  shape(WHITE,71,70,113,87,103,107,77,101);
  shape(INK,97,85,105,88,101,100,96,95);
  shape(WHITE,100,139,116,138,109,154);
  shape(WHITE,142,140,154,139,147,151);
  c.fillStyle=INK;
  c.fillRect(145,112,9,6);
  return head;
}

function spriteFrames(fighter) {
  const image = fighter.image;
  const key = fighter.art + (image?.naturalWidth && image.complete ? image.src : '/fallback');
  if (imageCache.has(key)) return imageCache.get(key);
  const frames = image?.naturalWidth && image.complete
    ? [sticker(image,fighter.art==='custom' && image.naturalWidth<=48)]
    : ['dragon','volt'].includes(fighter.art) ? [sticker(crownPortrait(fighter.art==='volt'),false)]
    : Array.from({length:8},(_,i)=>sticker(fighterSprite(fighter.art,i),true));
  for (const frame of frames) {
    const flash = document.createElement('canvas');
    flash.width = frame.width;
    flash.height = frame.height;
    const c = flash.getContext('2d');
    c.drawImage(frame,0,0);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = WHITE;
    c.fillRect(0,0,flash.width,flash.height);
    flashFrames.set(frame,flash);
  }
  if (imageCache.size >= 10) imageCache.delete(imageCache.keys().next().value);
  imageCache.set(key,frames);
  return frames;
}

export function createCombat(canvas, fighters) {
  const ctx = canvas.getContext('2d'), sound = synth();
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const shots = [], sparks = [], fields = [], effects = new Map();
  const players = fighters.map((fighter, id) => ({
    id, ability: fighter.power, colour: id ? BLUE : RED,
    custom: ['custom','dragon','volt'].includes(fighter.art), volt:fighter.art==='volt',
    blink:0, casting:0, punch:0, aim:0, stride:0, chill:0,
    scarf: new Float32Array(9), evolution:0, preview:null,
    frames: spriteFrames(fighter), flap: 0, thrust: 0, jet: 0, tilt: 0, compression: 0,
    angularSpeed: 0, springSpeed: 0, knives:0, throwDelay:0,
    x: 0, y: 340, vx: 0, vy: 0, dir: id ? -1 : 1, hp: 100,
    reload: 0, cooldown: 0, shield: 0, dash: 0, flash: 0, squash: 0, fire: 0, power: 0
  }));
  // Keep the previous artwork visible while the full-resolution fighter loads.
  const detachImages = fighters.map((fighter,id) => {
    const image = fighter.image;
    const p = players[id];
    p.loadedWidth = image?.complete ? image.naturalWidth : 0;
    const refresh = () => {
      if (!image.complete || !image.naturalWidth) return;
      p.loadedWidth = image.naturalWidth;
      const frames = spriteFrames(fighter);
      if (frames === p.frames) return;
      if (!reduced && elapsed>0 && fighter.art==='custom' && p.frames[0].width===108 && image.naturalWidth>48) {
        p.preview = p.frames[0];
        p.evolution = .6;
        sound.tone(392,1568,.58,'triangle',.13);
        sound.tone(587,1174,.45,'sine',.08);
      }
      p.frames = frames;
    };
    p.refresh = refresh;
    image?.addEventListener?.('load',refresh);
    return () => image?.removeEventListener?.('load',refresh);
  });
  let W = 0, r, speed, elapsed = 0, accumulator = 0, freeze = 0, shake = 0, rain = 0;
  let shakeX = 0, shakeY = 0;
  const created = performance.now();
  let countdown = 0;
  const strength = key => effects.get(key)?.strength || 0;
  let resizePending = true, lastDpr = 0;
  const observer = window.ResizeObserver && new ResizeObserver(() => { resizePending = true; });
  observer?.observe(canvas);

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (observer && !resizePending && lastDpr === dpr) return;
    resizePending = false;
    lastDpr = dpr;
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    const width = Math.round(w * dpr), height = Math.round(h * dpr);
    if (canvas.width === width && canvas.height === height && W) return;
    canvas.width = width;
    canvas.height = height;
    ctx.setTransform(height / H, 0, 0, height / H, 0, 0);
    ctx.imageSmoothingEnabled = false;
    const next = width * H / height;
    for (const p of players) p.oldX = p.x = W ? p.x * next / W : next * (p.id ? .75 : .25);
    for (const p of [...shots, ...sparks, ...fields]) p.oldX = p.x = p.x * next / W;
    for (const f of fields) if (f.fromX!=null) f.fromX *= next/W;
    W = next;
    r = Math.min(53, W * .096);
    speed = Math.max(700, Math.min(W, 2000));
  }

  function spark(x, y, vx, vy, life, size, colour, type = 'chip') {
    sparks.push({ x, y, vx, vy, life, max: life, size, colour, type });
  }
  function burst(x, y, colour, size) {
    spark(x, y, 0, 0, .26, size * 7, colour, 'ring');
    for (let i = 0; i < size; i++) {
      const angle = rand(0, TAU), v = rand(80, 430);
      spark(x, y, Math.cos(angle) * v, Math.sin(angle) * v, rand(.15,.55), rand(4,12),
        [colour, WHITE, GOLD][i%3], i%4 ? 'chip' : 'star');
    }
  }

  function hurt(p, dx, dy, damage) {
    if (p.shield || p.dash || p.blink) {
      burst(p.x - dx*p.r, p.y - dy*p.r, GOLD, 9);
      sound.tone(840, 1700, .23);
      return;
    }
    p.hp = Math.max(0, p.hp - damage);
    p.vx += dx * (196 + damage * 38);
    p.vy += dy * (196 + damage * 38) - 142;
    p.flash = .15;
    p.angularSpeed += dx*8;
    p.springSpeed += 3;
    p.squash = .23;
    burst(p.x - dx*p.r*.7, p.y - dy*p.r*.7, p.colour, p.hp ? 14 : 42);
    if (!reduced) spark(p.x-dx*p.r*.7,p.y-dy*p.r*.7,0,0,.16,45+damage*3,GOLD,'impact');
    const side = p.x > W/2 ? -1 : 1;
    spark(p.x + side*p.r*.9, p.y - p.r, side*85, -150, .62, 34, GOLD, '-' + damage);
    shake = reduced ? 0 : Math.min(9, 1.5 + damage);
    freeze = damage >= 6 ? .05 : .016;
    sound.tone(190, 32, .26, 'sawtooth', .11);
    sound.tone(95, 35, .36, 'sine', .22);
    return true;
  }

  function shatter(p) {
    for (let i=0;i<14;i++) {
      const a = i*TAU/14, nx = Math.cos(a), ny = Math.sin(a);
      spark(p.x+nx*p.r,p.y+ny*p.r,nx*310,ny*310-75,.47,rand(15,31),ICE,'shard');
    }
    sound.tone(1500,560,.32,'triangle',.12);
  }

  function attract(field, body, projectile) {
    const x = field.x-body.x, y = field.y-body.y;
    const dist = Math.hypot(x,y);
    if (dist > field.range) return;
    // Soft core prevents a singularity. A tangential force bends incoming shots.
    const force = (projectile ? 7400 : 2320)*(1-dist/field.range)*TICK/Math.max(82,dist);
    const spin = (projectile ? .85 : .24)*(field.owner ? -1 : 1);
    body.vx += (x-y*spin)*force;
    body.vy += (y+x*spin)*force;
  }

  function teleport(p,target) {
    const behind = Math.sign(target.x-p.x) || p.dir;
    const radius = target.r+p.r+34;
    const fromX = p.x, fromY = p.y;
    // Sweep an arc behind the opponent. Beside walls, take a clear diagonal
    // rather than clipping through the opponent or teleporting offstage.
    let best = -1;
    for (const turn of [0,1,-1,2,-2,3,-3,4,-4,5,-5,6]) {
      const a = turn*Math.PI/6;
      const x = clamp(target.x+behind*radius*Math.cos(a),1.25*p.r,W-1.25*p.r);
      const y = clamp(target.y+radius*Math.sin(a),TOP+p.r*1.32+43,FLOOR-p.r*1.16);
      const distance = Math.hypot(x-target.x,y-target.y);
      if (distance>best) {
        p.x = x;
        p.y = y;
        best = distance;
      }
      if (distance>=radius-4) break;
    }
    p.oldX = p.x;
    p.oldY = p.y;
    p.dir = Math.sign(target.x-p.x) || -behind;
    p.vx = p.vx*.4 + behind*180;
    p.vy = p.vy*.4-85;
    p.chill = 0;
    p.blink = .32;
    p.springSpeed = -3;
    p.angularSpeed = behind*4;
    fields.push({kind:'teleport',owner:p.id,age:0,duration:.55,fromX,fromY,x:p.x,y:p.y,colour:p.colour});
    sound.tone(1800,130,.32,'triangle',.16);
  }

  function updateFields() {
    for (let i=fields.length-1;i>=0;i--) {
      const f = fields[i], target = players[1-f.owner];
      f.age += TICK;
      if (f.kind==='lightning' && f.age<.38) {
        f.x = target.x;
        f.y = target.y;
      }
      const dx = target.x-f.x, dy = target.y-f.y;
      const distance = Math.hypot(dx,dy);
      const nx = distance ? dx/distance : -target.dir, ny = distance ? dy/distance : 0;
      if (f.kind==='lightning') {
        const caster = players[f.owner];
        // The charge starts at the moving glove. Only the strike point locks.
        if (!f.hit) {
          f.fromX = caster.x + caster.dir*caster.r;
          f.fromY = caster.y - caster.r*Math.min(1,f.age*7);
        }
        if (!f.locked && f.age>=.38) {
          f.locked = true;
          sound.tone(1380,900,.16,'square',.03);
        }
        if (!f.hit && f.age>=.68) {
          f.hit = true;
          const side = Math.sign(f.x-caster.x) || caster.dir;
          caster.angularSpeed -= side*5;
          burst(f.x,f.y,ICE,18);
          sound.tone(960,42,.2,'sawtooth',.14);
          sound.tone(152,27,.47,'triangle',.22);
          if (distance<=target.r+12 && hurt(target,side*.88,-.51,10)) {
            target.vx += side*195;
            for (let j=0;j<6;j++) {
              const a = j*TAU/6;
              spark(f.x,f.y,380*Math.cos(a),380*Math.sin(a),.38,30,ICE,'star');
            }
          }
        }
      } else if (f.kind==='teleport') {
        if (!f.hit && f.age<=.26 && distance<=195*f.age/.26+target.r) {
          f.hit = true;
          if (hurt(target,nx,ny,6)) {
            target.vx += nx*340;
            target.vy += ny*340;
          }
        }
      } else if (f.kind === 'vortex') {
        if (!target.dash && !target.shield && !target.blink) attract(f,target,false);
        for (const shot of shots) if (shot.age>=0) attract(f,shot,true);
        if (f.age >= f.duration) {
          burst(f.x,f.y,VIOLET,28);
          spark(f.x,f.y,0,0,.35,165,WHITE,'ring');
          sound.tone(255,35,.54,'sawtooth');
          if (distance < 150+target.r) hurt(target,nx,ny,7);
        }
      } else {
        f.radius = f.range*(1-(1-f.age/f.duration)**2);
        // Clear the wave's interior, but apply its impulse to the rival only once.
        for (let j=shots.length-1;j>=0;j--) {
          const b = shots[j];
          if (b.owner===f.owner || Math.hypot(b.x-f.x,b.y-f.y)>f.radius+b.r) continue;
          burst(b.x,b.y,GOLD,7);
          shots.splice(j,1);
        }
        if (!f.hit && distance < f.radius+target.r) {
          f.hit = true;
          if (hurt(target,nx,ny,distance<f.range*.55 ? 8 : 5)) {
            target.vx += nx*510;
            target.vy += ny*510;
          }
        }
      }
      if (f.age >= f.duration) fields.splice(i,1);
    }
  }

  function potatoGravity() {
    return strength('gravity') ? -2350*strength('gravity') : 2350;
  }

  function toss(p,target,kind) {
    const heavy = kind==='spud';
    const dx = target.x-p.x, dy = target.y-p.y;
    const distance = Math.hypot(dx,dy) || 1;
    const x = p.x + dx/distance*p.r*.78;
    const y = p.y + dy/distance*p.r*.78;
    let vx,vy;
    if (heavy) {
      // Solve the lob for a fixed flight time, including the gravity-flip modifier.
      const flight = clamp(.25 + distance/(speed*1.32),.3,.8);
      vx = (target.x + target.vx*.14 - x)/flight;
      vy = (target.y + target.vy*.14 - y)/flight - potatoGravity()*flight*.5;
    } else {
      const lead = Math.min(.14,distance/(speed*2.6));
      const angle = Math.atan2(dy+target.vy*lead,dx+target.vx*lead) + fan[fan.length-p.knives];
      vx = Math.cos(angle)*speed*1.45;
      vy = Math.sin(angle)*speed*1.45;
      p.knives--;
      p.throwDelay = .105;
    }
    shots.push({x,y,vx,vy,kind,owner:p.id,colour:p.colour,r:heavy?34:15,age:0,bounces:0});
    p.punch = .28;
    p.aim = Math.atan2(vy,vx);
    p.vx -= Math.cos(p.aim)*(heavy ? 295 : 48);
    p.vy -= Math.sin(p.aim)*(heavy ? 170 : 36);
    p.angularSpeed -= (heavy ? 7 : 2)*p.dir;
    p.springSpeed += heavy ? 4 : 1.4;
    p.squash = heavy ? .2 : .08;
    if (heavy) sound.tone(108,317,.28,'triangle',.18);
    else sound.tone(1280-p.knives*95,340,.12,'triangle',.11);
  }

  function throwImpact(b,victim) {
    sparks.push({x:b.x,y:b.y,vx:b.vx,vy:b.vy,kind:b.kind,colour:b.colour,
      type:'throw',max:.44,life:.44,size:b.r});
    if (b.kind==='spud') {
      const rival = players[1-b.owner];
      const dx = rival.x-b.x, dy = rival.y-b.y;
      const distance = Math.hypot(dx,dy);
      if (victim || distance<140+rival.r) {
        hurt(rival,distance ? dx/distance : -rival.dir, distance ? dy/distance : 0, victim ? 10 : 6);
      }
      sound.tone(170,31,.47,'sawtooth',.1);
      if (!reduced) shake = Math.max(shake,5);
    } else if (victim) {
      const speed = Math.hypot(b.vx,b.vy) || 1;
      hurt(victim,b.vx/speed,b.vy/speed,3);
    }
  }

  function attack(p, target, power) {
    const ability = power && p.ability;
    if (power) {
      p.cooldown = 7;
      burst(p.x, p.y, GOLD, 17);
      sound.tone(235, 1200, .5, 'square', .055);
      if (ability==='teleport') return teleport(p,target);
      if (ability==='lightning') {
        p.casting = .68;
        fields.push({kind:ability,owner:p.id,age:0,duration:1.06,colour:p.colour,
          x:target.x,y:target.y,fromX:p.x,fromY:p.y});
        sound.tone(110,1020,.61,'triangle',.11);
        return;
      }
      if (ability==='spud' || ability==='knives') {
        p.knives = ability==='knives' ? fan.length : 0;
        p.reload = p.knives ? .51 : .34;
        toss(p,target,ability);
        return;
      }
      if (ability === 'shield') {
        p.shield = 2;
        p.chill = 0;
        return;
      }
      if (ability === 'vortex' || ability === 'nova') {
        const vortex = ability==='vortex';
        const range = vortex ? clamp(W*.38,285,560) : clamp(W*.64,395,1200);
        fields.push({kind:ability, owner:p.id, age:0, radius:0, range, duration:vortex ? 1.45 : .58,
          x:vortex ? clamp(target.x+target.dir*36,p.r,W-p.r) : p.x,
          y:vortex ? clamp(target.y-36,TOP+88,FLOOR-88) : p.y});
        p.springSpeed -= 3.8;
        p.squash = .14;
        if (vortex) sound.tone(68,445,1.46,'sine',.23);
        else sound.tone(575,49,.66,'triangle',.23);
        return;
      }
    }
    // Lead a fraction of the opponent's current drift. Steering can evade.
    const frost = ability === 'frost', spread = ability === 'spread';
    const velocity = speed * (ability === 'dash' ? 1.68 : frost ? 1.39 : 1.06);
    const t = Math.hypot(target.x-p.x, target.y-p.y) / velocity;
    const dx = target.x - p.x + target.vx * Math.min(.16, t * .55);
    const dy = target.y - p.y + target.vy * Math.min(.16, t * .55) - 55*t*t;
    const angle = Math.atan2(dy, dx);
    p.punch = .28;
    p.aim = angle;
    if (ability === 'dash') {
      p.chill = 0;
      p.dash = .48;
      p.vx = Math.cos(angle)*velocity;
      p.vy = Math.sin(angle)*velocity;
      return;
    }
    for (const offset of spread ? [-.225,0,.225] : [0]) {
      const nx = Math.cos(angle + offset), ny = Math.sin(angle + offset);
      shots.push({ x:p.x + nx*p.r, y:p.y + ny*p.r, vx:nx*velocity, vy:ny*velocity,
        r:frost ? 25 : spread ? 22 : 12, colour:frost ? ICE : p.colour, owner:p.id, spread, frost, age:0 });
    }
    p.vx -= Math.cos(angle) * (power ? 220 : 93);
    p.vy -= Math.sin(angle) * (power ? 220 : 93);
    p.angularSpeed -= Math.cos(angle)*(power ? 5 : 2.5);
    p.springSpeed += power ? 3 : 1.4;
    p.squash = .1;
    burst(p.x + Math.cos(angle)*p.r, p.y + Math.sin(angle)*p.r, p.colour, 5);
    sound.tone(p.id ? 670 : 505, 105, .155, 'square', .035);
  }

  function constrain(p) {
    const margin = p.r * 1.25;
    const x = clamp(p.x, margin, W - margin);
    const y = clamp(p.y, TOP + p.r * 1.32 + 43, FLOOR - p.r*1.16);
    const bouncy = strength('bounce');
    const restitution = bouncy ? .99 : .7;
    if (p.x !== x && (p.x - x)*p.vx > 0) {
      if (Math.abs(p.vx)>320) {
        burst(x+Math.sign(p.vx)*p.r,y,p.colour,9);
        p.angularSpeed -= Math.sign(p.vx)*5;
        p.springSpeed += 4;
        sound.tone(265,89,.19);
      }
      p.vx *= -restitution;
      p.dash = 0;
      p.squash = .12;
    }
    if (p.y !== y && (p.y - y)*p.vy > 0) {
      if (Math.abs(p.vy) > 230) {
        burst(x, y + Math.sign(p.vy)*p.r, WHITE, 6);
        p.squash = .14;
        sound.tone(190, 65, .15);
      }
      p.dash = 0;
      p.vy *= -restitution;
    }
    p.x = x;
    p.y = y;
  }

  function collide(a, b) {
    const distance = Math.hypot(b.x-a.x, b.y-a.y);
    const overlap = a.r + b.r - distance;
    if (overlap <= 0) return;
    const dx = distance ? (b.x-a.x)/distance : 1, dy = distance ? (b.y-a.y)/distance : 0;
    a.x -= dx*overlap/2;
    a.y -= dy*overlap/2;
    b.x += dx*overlap/2;
    b.y += dy*overlap/2;
    const closing = (a.vx-b.vx)*dx + (a.vy-b.vy)*dy;
    if (closing > 0) {
      const impulse = closing * .88;
      a.vx -= dx*impulse;
      a.vy -= dy*impulse;
      b.vx += dx*impulse;
      b.vy += dy*impulse;
      if (a.dash) hurt(b, dx, dy, 10);
      if (b.dash) hurt(a, -dx, -dy, 10);
      if (closing > 340) {
        burst(a.x+dx*a.r, a.y+dy*a.r, WHITE, 11);
        sound.tone(305, 60, .23);
        a.squash = b.squash = .17;
      }
      a.dash = b.dash = 0;
    }
    constrain(a);
    constrain(b);
  }

  function simulate(inputs) {
    for (const p of players) {
      p.oldX = p.x;
      p.oldY = p.y;
      if (p.evolution>0) {
        p.evolution = Math.max(0,p.evolution-TICK);
        if (!p.evolution) p.preview = null;
      }
    }
    for (const b of shots) {
      b.oldX = b.x;
      b.oldY = b.y;
    }
    for (const [key, effect] of effects) {
      if ((effect.time -= TICK) <= 0) effects.delete(key);
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.life -= TICK;
      if (s.life <= 0) sparks.splice(i,1);
      else if (s.type!=='throw') {
        s.x += s.vx*TICK;
        s.y += s.vy*TICK;
        if (s.type === 'chip' || s.type === 'star' || s.type === 'shard') s.vy += 690*TICK;
      }
    }
    shake *= .85;
    shakeX = shakeX*.34 + rand(-shake,shake)*.66;
    shakeY = shakeY*.34 + rand(-shake,shake)*.66;
    if (freeze > 0) {
      freeze -= TICK;
      return;
    }
    elapsed += TICK;
    const wind = strength('wind')*Math.cos(elapsed*2.4)*1400;
    const gravity = strength('gravity') ? -850*strength('gravity') : 485;
    const friction = strength('ice') ? .39 / strength('ice') : 3.65;
    if (wind && Math.random() < .45) spark(rand(0,W), rand(TOP,FLOOR), wind, 0, .38, 50, WHITE, 'streak');
    if (strength('storm') && (rain -= TICK) <= 0) {
      rain = .29 / strength('storm');
      shots.push({x: rand(.1,.9)*W, y:TOP - 25, vx:rand(-130,130), vy:300,
        r:22, colour:GOLD, owner:-1, age:-.32 });
    }

    for (const p of players) {
      const wasFrozen = p.chill>0;
      for (const timer of ['cooldown','reload','dash','shield','squash','flash','chill','punch','blink','casting']) p[timer] = Math.max(0,p[timer]-TICK);
      if (wasFrozen && !p.chill) shatter(p);
      p.r += (r*(1 + strength('giant')*.66) - p.r)*.09;
      const target = players[1-p.id], input = inputs[p.id] || {};
      if (Math.abs(target.x-p.x) > 7) p.dir = Math.sign(target.x-p.x);
      if (p.knives && (p.throwDelay-=TICK)<=0) {
        toss(p,target,'knives');
      } else if (p.power && !p.cooldown) {
        attack(p,target,true);
        p.power = 0;
      } else if (p.fire && !p.reload && !p.dash) {
        attack(p,target,false);
        p.fire = 0;
        p.reload = .36;
      }
      p.fire = Math.max(0,p.fire-TICK);
      p.power = Math.max(0,p.power-TICK);
      const ax = clamp(input.x || 0,-1,1), ay = clamp(input.y || 0,-1,1);
      if (!p.dash) {
        const drag = Math.exp(-(p.chill>1 ? 68 : p.chill ? 10 : friction)*TICK);
        p.vx = clamp((p.vx + (ax*speed*1.62 + wind)*TICK)*drag, -speed*.79, speed*.79);
        p.vy = clamp((p.vy + (ay*2180 + gravity)*TICK)*drag, -780,780);
      }
      p.x += p.vx*TICK;
      p.y += p.vy*TICK;
      // Damped springs keep the body moving through a sharp stop or reversal.
      const lean = clamp(p.vy*.00041*p.dir + p.vx*.00026,-.38,.38);
      p.angularSpeed += (470*(lean-p.tilt)-23*p.angularSpeed)*TICK;
      p.tilt = clamp(p.tilt+p.angularSpeed*TICK,-.62,.62);
      p.springSpeed += (790*(p.squash-p.compression)-28*p.springSpeed)*TICK;
      p.compression = clamp(p.compression+p.springSpeed*TICK,-.11,.25);
      p.flap += (10 + Math.abs(p.vy)*.017)*TICK;
      p.thrust = p.dash ? 1 : Math.min(1,Math.hypot(ax,ay));
      p.jet = p.dash ? Math.atan2(p.vy,p.vx) : Math.atan2(ay,ax);
      if (p.custom) {
        p.stride += TICK*(5+Math.min(14,Math.abs(p.vx)*.023));
        // Delay vertical motion down the scarf so the tip follows changes of flight.
        let bend = clamp(-p.vy*.0013,-.82,.82);
        for (let j=0;j<p.scarf.length;j++) {
          p.scarf[j] += (bend-p.scarf[j])*.28;
          bend = p.scarf[j];
        }
      }
      if (!reduced && p.dash && Math.round(p.dash/TICK)%4 === 0) {
        spark(p.x,p.y,0,0,.18,p.r*2.68,p.colour,'trail');
        const trail = sparks[sparks.length-1];
        trail.dir = p.dir;
        trail.tilt = p.tilt;
        trail.frame = p.frames[Math.floor(p.flap)%p.frames.length];
      }
      if (!reduced && (p.dash || Math.random() < .32*p.thrust)) {
        const x = p.x - Math.cos(p.jet)*p.r, y = p.y - Math.sin(p.jet)*p.r;
        spark(x,y, rand(-50,50)-Math.cos(p.jet)*180, rand(-50,50)-Math.sin(p.jet)*180,
          .25,p.dash ? 28 : 14,p.colour,'star');
      }
      constrain(p);
    }
    collide(...players);
    updateFields();
    for (let i = shots.length-1; i >= 0; i--) {
      const b = shots[i], meteor = b.owner === -1;
      b.oldX ??= b.x;
      b.oldY ??= b.y;
      b.age += TICK;
      if (b.age < 0) continue;
      b.vy += (b.kind==='spud' ? potatoGravity() : meteor ? 550 : gravity*.22)*TICK;
      b.vx += wind*TICK*.6;
      b.x += b.vx*TICK;
      b.y += b.vy*TICK;
      if (Math.random() < (b.frost ? .7 : .3)) spark(b.x,b.y,rand(-60,60),rand(-60,60),.24,b.frost ? 17 : 8,b.colour,b.frost ? 'shard' : 'star');
      const victim = players.find(p => p.id !== b.owner && Math.hypot(p.x-b.x,p.y-b.y) < b.r + p.r*(p.shield ? 1.46 : 1));
      if (victim) {
        if (b.kind) {
          throwImpact(b,victim);
          shots.splice(i,1);
          continue;
        }
        const len = Math.hypot(b.vx,b.vy) || 1;
        const hit = hurt(victim, b.vx/len, b.vy/len, b.frost ? 6 : b.spread ? 5 : meteor ? 4 : 2);
        if (hit && b.frost) {
          victim.chill = 1.36;
          shatter(victim);
        }
        shots.splice(i,1);
        continue;
      }
      const wallX = b.x < b.r || b.x > W-b.r;
      const wallY = b.y > FLOOR-b.r || (!meteor && b.y < TOP+b.r);
      if (b.kind==='spud') {
        if (b.age>=1.55 || ((wallX || wallY) && b.bounces>=2)) {
          throwImpact(b,null);
          shots.splice(i,1);
        } else if (wallX || wallY) {
          b.bounces++;
          if (wallX) b.vx *= -.82;
          if (wallY) b.vy *= -.62;
          b.x = clamp(b.x,b.r,W-b.r);
          b.y = clamp(b.y,TOP+b.r,FLOOR-b.r);
          burst(b.x,b.y,GOLD,6);
          sound.tone(185,50,.2);
        }
        continue;
      }
      if (wallX || wallY || b.age > 2.4) {
        burst(b.x,b.y,b.colour,meteor ? 12 : 5);
        if (!meteor && strength('bounce') && b.age < 2.4) {
          if (wallX) b.vx *= -1;
          if (wallY) b.vy *= -1;
          b.x = clamp(b.x,b.r,W-b.r);
          b.y = clamp(b.y,TOP+b.r,FLOOR-b.r);
        } else {
          if (b.kind==='knives') throwImpact(b,null);
          shots.splice(i,1);
        }
      }
    }
  }

  function box(x,y,w,h,colour) {
    ctx.fillStyle = colour;
    ctx.fillRect(x,y,w,h);
  }
  function circle(x,y,r,colour,stroke = 0) {
    ctx.beginPath();
    ctx.arc(x,y,r,0,TAU);
    if (stroke) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = stroke;
      ctx.stroke();
    } else {
      ctx.fillStyle = colour;
      ctx.fill();
    }
  }
  const glows = new Map();
  function glow(x,y,r,colour) {
    if (!glows.has(colour)) {
      const layer = document.createElement('canvas');
      layer.width = layer.height = 160;
      const c = layer.getContext('2d');
      const gradient = c.createRadialGradient(80,80,0,80,80,80);
      gradient.addColorStop(0,colour + 'bb');
      gradient.addColorStop(1,colour + '00');
      c.fillStyle = gradient;
      c.fillRect(0,0,160,160);
      glows.set(colour,layer);
    }
    ctx.drawImage(glows.get(colour),x-r,y-r,r*2,r*2);
  }
  function star(x,y,s,colour) {
    box(x-s*.5,y-s*.12,s,s*.24,colour);
    box(x-s*.12,y-s*.5,s*.24,s,colour);
    box(x-s*.21,y-s*.21,s*.42,s*.42,WHITE);
  }
  function label(text,x,y,size,colour) {
    ctx.fillStyle = colour;
    ctx.strokeStyle = INK;
    ctx.font = size + 'px Jersey, monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.lineWidth = size*.2;
    ctx.strokeText(text,x,y);
    ctx.fillText(text,x,y);
  }

  // Render between the last two simulation poses on 60, 90 and 144 Hz displays.
  const mix = (prev, next) => prev == null ? next : prev + (next-prev)*accumulator/TICK;
  function link(x,y,u,v,width,colour) {
    ctx.lineWidth = width;
    ctx.strokeStyle = colour;
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.lineTo(u,v);
    ctx.stroke();
  }

  // Local coordinates measured in body radii. Scarf and boots sit behind the
  // drawing. The hinged punching arm is painted in front of its leading edge.
  function flightGear(p,front) {
    ctx.save();
    ctx.scale(p.r*p.dir,p.r);
    ctx.lineCap = 'round';
    const time = reduced ? 0 : elapsed+countdown;
    const step = reduced ? 0 : Math.sin(p.stride+countdown*5);
    const shade = p.volt ? '#4c2b83' : p.id ? '#1643a2' : '#9e243b';
    const trim = p.volt ? GOLD : WHITE;
    if (!front) {
      ctx.beginPath();
      ctx.moveTo(-.3,-.02);
      let tail = -.02;
      for (let i=0;i<p.scarf.length;i++) {
        tail += .19*((reduced ? 0 : p.scarf[i]) + .5*Math.sin(time*11-i*.9));
        ctx.lineTo(-.3-.19*(i+1),tail);
      }
      ctx.lineJoin = 'round';
      ctx.lineCap = 'butt';
      ctx.strokeStyle = INK;
      ctx.lineWidth = .34;
      ctx.stroke();
      ctx.strokeStyle = p.volt ? '#7c38de' : p.colour;
      ctx.lineWidth = .24;
      ctx.stroke();
      ctx.strokeStyle = trim;
      ctx.setLineDash([.115,.34]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineCap = 'round';
      for (let j=-1; j<=1; j++) {
        link(-2,tail+.085*j,-2.14,tail+.11*j+.04*Math.cos(time*13+j),.052,GOLD);
      }
      // The back glove guards the chin or braces against an incoming hit.
      const guard = .38 - p.flash*2 + step*.08 - Math.sin(Math.PI*p.evolution/.6)*.94;
      link(-.23,.44,-.85,guard,.34,INK);
      link(-.23,.44,-.85,guard,.20,GOLD);
      circle(-.9,guard,.31,INK);
      circle(-.9,guard,.26,shade);
      circle(-.95,guard-.05,.19,p.volt ? GOLD : p.colour);
      link(-1.01,guard-.14,-.9,guard-.14,.06,p.volt ? ICE : WHITE);
      for (const side of [-1,1]) {
        const swing = step*side;
        const lean = reduced ? 0 : clamp(p.vx*p.dir*.0008,-.55,.55);
        const knee = side*.40 + swing*.14;
        const toe = side*.45 + swing*.19 - lean*.5;
        const heel = 1.04 - Math.abs(swing)*.13 - p.compression*.65;
        link(side*.22,.45,knee,.81,.28,INK);
        link(knee,.81,toe,heel,.26,INK);
        link(knee,.81,toe,heel,.15,shade);
        ctx.save();
        ctx.translate(toe,heel);
        ctx.rotate(lean+swing*.16);
        if (!reduced && p.y < FLOOR-p.r*1.33) {
          const length = (.2+.45*p.thrust+.12*Math.cos(time*36+side))*(p.dash ? 1.65 : 1);
          link(0,.12,0,.12+length,.16,p.volt ? ICE : GOLD);
          link(0,.12,0,.12+length*.7,.085,WHITE);
          circle(0,.18+length,.038,p.colour);
        }
        link(-.09,0,.18,0,.34,INK);
        link(-.09,-.03,.18,-.03,.23,p.volt ? shade : p.colour);
        link(-.08,-.08,.06,-.08,.052,trim);
        if (p.volt) link(.09,.04,.26,.04,.058,ICE);
        ctx.restore();
      }
      link(-.32,.6,.32,.6,.51,INK);
      link(-.32,.6,.32,.6,.41,shade);
      link(-.3,.65,.3,.65,.12,p.colour);
      if (p.volt) {
        link(-.35,.53,0,.74,.09,GOLD);
        link(.35,.53,0,.74,.09,GOLD);
        circle(0,.65,.15,INK);
        star(0,.65,.32,ICE);
      } else star(0,.65,.34,GOLD);
    } else {
      const jab = p.dash ? 1 : Math.sin(Math.PI*(p.punch/.28)**2);
      const angle = jab ? Math.atan2(Math.sin(p.aim),Math.cos(p.aim)*p.dir) : 0;
      const charge = reduced || !p.casting ? 0 : Math.min(1,(.68-p.casting)*7);
      const lift = (p.shield ? -.38 : .08*step) - Math.sin(Math.PI*p.evolution/.6)*1.06 - charge;
      const x = 1.01 + jab*(Math.cos(angle)*1.69-1.01);
      const y = (.08+lift)*(1-jab) + jab*Math.sin(angle)*1.69;
      const elbowX = .81 + jab*.35, elbowY = .47 + lift + jab*(y*.45-.35);
      link(.57,.21,elbowX,elbowY,.29,INK);
      link(elbowX,elbowY,x,y,.32,INK);
      link(.57,.21,elbowX,elbowY,.18,shade);
      link(elbowX,elbowY,x,y,.21,GOLD);
      circle(x,y,.335,INK);
      circle(x,y,.28,shade);
      circle(x+.03,y-.04,.23,p.colour);
      link(x-.08,y-.16,x+.07,y-.16,.064,WHITE);
      circle(x-.16,y+.08,.106,p.colour);
      if (p.volt) {
        link(x-.19,y-.10,x+.19,y-.10,.17,shade);
        link(x-.19,y+.09,x+.19,y+.09,.17,shade);
        link(x-.16,y,x+.16,y,.07,ICE);
        link(x-.16,y-.20,x+.16,y-.20,.055,GOLD);
      }
      if (charge) star(x,y-.36,charge*(.4+.12*Math.sin(time*26)),ICE);
      if (jab>.82 && !reduced) star(x+.32*Math.cos(angle),y+.32*Math.sin(angle),.39,GOLD);
    }
    ctx.restore();
  }

  function crystal(x,y,angle,size) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(size,0);
    ctx.lineTo(-size*.12,-size*.38);
    ctx.lineTo(-size*.68,0);
    ctx.lineTo(-size*.12,size*.38);
    ctx.closePath();
    ctx.fillStyle = ICE;
    ctx.fill();
    ctx.lineWidth = Math.max(1,size*.09);
    ctx.strokeStyle = WHITE;
    ctx.stroke();
    link(-size*.56,0,size*.8,0,size*.12,'#3898ed');
    ctx.restore();
  }

  function drawField(f) {
    if (f.kind==='lightning') return;
    if (f.kind==='teleport') return drawBlink(ctx,f,elapsed+countdown,reduced);
    const progress = f.age/f.duration;
    const colour = players[f.owner].colour;
    ctx.save();
    ctx.translate(f.x,f.y);
    if (f.kind === 'vortex') {
      const radius = 155*Math.min(1,progress*6,(1-progress)*9);
      const turn = (f.owner ? -1 : 1)*(reduced ? 0 : progress*11);
      glow(0,0,radius*1.4,VIOLET);
      circle(0,0,radius,'#a27aff44',2);
      for (let i=0;i<3;i++) {
        const angle = turn+i*TAU/3;
        ctx.beginPath();
        for (let j=0;j<29;j++) {
          const a = angle+j*.13, d = radius*(1-j*.028);
          ctx.lineTo(Math.cos(a)*d,Math.sin(a)*d);
        }
        ctx.strokeStyle = i===0 ? colour : i===1 ? VIOLET : WHITE;
        ctx.lineWidth = 5;
        ctx.stroke();
        star(Math.cos(angle)*radius,Math.sin(angle)*radius,21,VIOLET);
      }
      const core = radius*(.27+.04*Math.sin(f.age*16));
      circle(0,0,core,INK);
      circle(0,0,core,WHITE,3);
      circle(0,0,core*.67,colour,4);
      star(0,0,core*.85,WHITE);
    } else {
      const radius = f.radius;
      ctx.globalAlpha = Math.min(1,(1-progress)*3);
      circle(0,0,radius,'#ffdb6111');
      circle(0,0,radius,GOLD,7);
      circle(0,0,Math.max(0,radius-5),WHITE,3);
      circle(0,0,radius*.88,colour,4);
      ctx.rotate(reduced ? 0 : progress*.62);
      for (let j=0;j<32;j++) {
        ctx.rotate(TAU/32);
        if (j%2) star(radius,0,19+progress*18,GOLD);
        else link(radius*.77,0,radius*.96,0,3,WHITE);
      }
    }
    ctx.restore();
  }

  // A rising seam replaces the old pixel rows with the new painted portrait.
  // Both layers share the current body transform, even during a dash or hit.
  function evolve(p,frame,size) {
    const progress = 1-p.evolution/.6;
    const reveal = Math.min(1,progress*1.6);
    const cut = size*(.5-reveal);
    const preview = p.preview, half = size*.5;
    ctx.save();
    ctx.beginPath();
    ctx.rect(-size,cut,size*2,size);
    ctx.clip();
    ctx.drawImage(edges.get(frame),-half-size*.02,-half+size*.032,size,size);
    ctx.drawImage(frame,-half,-half,size,size);
    ctx.restore();
    if (reveal<1) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(-size,cut-size,size*2,size);
      ctx.clip();
      ctx.drawImage(preview,-half,-half,size,size);
      ctx.restore();
      box(-half,cut-5,size,10,GOLD);
      box(-half,cut-2,size,4,WHITE);
      star(-half,cut,19,WHITE);
      star(half,cut,19,WHITE);
    }
    const pulse = Math.sin(progress*Math.PI);
    const orbit = size*(.45+.5*progress);
    ctx.save();
    ctx.globalAlpha = pulse;
    circle(0,0,orbit,GOLD,3*pulse);
    for (let i=0;i<16;i++) {
      const a = i*TAU/16+progress*.84;
      const radius = orbit+(i%2 ? 15 : -7);
      const x = Math.cos(a)*radius, y = Math.sin(a)*radius;
      if (i%2) star(x,y,26*pulse,i%4===1 ? GOLD : WHITE);
      else box(x-5,y-5,10*pulse,10*pulse,p.colour);
    }
    ctx.restore();
  }

  function drawPlayer(p) {
    const {dir,colour,frames} = p;
    const x = mix(p.oldX,p.x), y = mix(p.oldY,p.y);
    const time = elapsed+countdown;
    const phase = time*3.9 + p.id*2.2;
    const pace = Math.min(1,Math.hypot(p.vx,p.vy)/550);
    const bob = reduced ? 0 : Math.sin(phase)*(3.5+4*Math.max(0,1-elapsed*2)) + Math.sin(phase*4.6)*pace*1.65;
    const size = p.r * (p.custom ? 2.25 : 2.91);
    const frame = frames[Math.floor(p.flap+countdown*10) % frames.length];
    const stretch = reduced ? 0 : p.compression + bob*.005;
    const yaw = reduced ? 0 : Math.sin(phase*.53)*.09 + clamp(p.vx*.00045,-.28,.28);
    glow(x,y,size*.86,colour);
    if (p.volt) drawVoltAura(ctx,x,y+bob-6,p.r,time,dir,reduced);
    if (!reduced && p.thrust > .2 && (!p.custom || p.dash)) {
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(p.jet);
      const length = p.r * (.88 + p.thrust*(.8 + Math.sin(phase*6)*.14));
      for (let i = 0; i < 3; i++) {
        const width = p.r*(.48-i*.12);
        box(-length + i*p.r*.18,-width*.5,length,width,[colour,GOLD,WHITE][i]);
      }
      ctx.restore();
    }
    ctx.save();
    ctx.translate(x, y + bob - 6);
    if (p.blink && !reduced) ctx.globalAlpha = 1-.75*(p.blink/.32)**2;
    if (!reduced) ctx.rotate(p.tilt + .047*Math.sin(phase) + p.flash*Math.cos(51*elapsed));
    if (p.custom) flightGear(p,false);
    ctx.save();
    if (p.custom) ctx.translate(0,-p.r*.21);
    ctx.scale(dir * (1+stretch)*Math.cos(yaw),1-stretch*.75);
    ctx.imageSmoothingEnabled = frame.width > 64;
    if (p.evolution) evolve(p,frame,size);
    else {
      ctx.drawImage(edges.get(frame),-size/2-size*(.018+yaw*.08*dir),-size/2+size*.032,size,size);
      ctx.drawImage(frame,-size/2,-size/2,size,size);
    }
    if (p.volt && !reduced) {
      const pulse = Math.max(0,Math.sin(time*3.7))**6;
      star(size*.089,size*.276,3+9*pulse,ICE);
      if (p.casting || pulse>.55) {
        star(size*.151,-size*.027,10,ICE);
        star(size*.267,-size*.009,7,ICE);
      }
    }
    if (p.flash > 0) {
      ctx.globalAlpha = (p.flash/.15)**2 * (reduced ? .25 : .8);
      ctx.drawImage(flashFrames.get(frame),-size/2,-size/2,size,size);
    }
    ctx.restore();
    if (p.custom) flightGear(p,true);
    ctx.restore();
    if (!p.custom && p.punch && !reduced) {
      const jab = Math.sin(Math.PI*(p.punch/.28)**2);
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(p.aim);
      for (const side of [-1,1]) {
        const reach = p.r*(.7+jab*.78);
        link(p.r*.76,side*p.r*.46,reach,side*p.r*.29,4,colour);
        link(reach,side*p.r*.29,reach+9,side*p.r*.2,2,WHITE);
      }
      if (jab>.7) star(p.r*(1+jab*.4),0,34*jab,GOLD);
      ctx.restore();
    }
    if (p.chill>0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1,p.chill*4);
      const radius = p.r*1.31;
      ctx.beginPath();
      for (let j=0;j<8;j++) {
        const angle = (j+.5)*TAU/8;
        ctx.lineTo(x+Math.cos(angle)*radius,y+Math.sin(angle)*radius);
      }
      ctx.closePath();
      ctx.fillStyle = p.chill>1 ? '#76e9ff97' : '#76e9ff44';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = ICE;
      ctx.stroke();
      for (let j=0;j<8;j++) {
        const a = j*TAU/8;
        crystal(x+Math.cos(a)*radius,y+Math.sin(a)*radius,a,p.r*.34);
      }
      ctx.restore();
    }
    if (p.shield) {
      const radius = p.r * (1.49 + .035*Math.sin(phase*3));
      drawForceField(ctx,x,y,radius,time,p.shield,reduced);
    }
    const top = Math.max(TOP+14,y-p.r*1.32-26+bob);
    box(x-21,top-13,42,25,INK);
    box(x-18,top-10,36,19,colour);
    box(x-7,top+12,14,4,colour);
    box(x-4,top+16,8,4,colour);
    label('P' + (p.id+1), x, top, 21, WHITE);
  }

  function drawShot(b) {
    const meteor = b.owner === -1;
    const x = mix(b.oldX,b.x), y = mix(b.oldY,b.y);
    if (b.kind) {
      drawThrowable(ctx,{...b,x,y},elapsed);
      return;
    }
    if (b.age < 0) {
      box(b.x-12,TOP,24,25,RED);
      box(b.x-7,TOP+25,14,4,RED);
      label('!',b.x,TOP+13,24,WHITE);
      return;
    }
    glow(x,y,b.r*3.3,b.colour);
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(Math.atan2(b.vy,b.vx));
    ctx.scale(b.r/12,b.r/12);
    for (let i = 3; i > 0; i--) {
      ctx.globalAlpha = 1 - .23*i;
      box(-12-i*11,-9+i*2,22,18-i*4,meteor ? RED : b.colour);
    }
    ctx.globalAlpha = 1;
    box(-24,-2,16,4,meteor ? GOLD : WHITE);
    if (b.frost) {
      crystal(-6,0,0,24);
      crystal(-9,-7,-.41,11);
      crystal(-9,7,.41,11);
      star(5,-3,11,WHITE);
    } else if (meteor) {
      ctx.rotate(b.age*6);
      circle(0,0,13,'#ff532a');
      circle(0,0,11,GOLD);
      circle(0,0,9,'#693548');
      box(-4,-8,8,4,'#ce6d4b');
      box(2,-2,5,5,'#351d36');
      box(-6,2,4,4,'#351d36');
      box(-4,-5,3,3,'#ff9441');
    } else {
      box(-10,-8,20,16,INK);
      box(-8,-10,16,20,INK);
      box(-7,-12,14,24,b.colour);
      box(-12,-7,24,14,b.colour);
      box(-9,-9,18,18,b.colour);
      box(-7,-5,14,10,WHITE);
      box(-5,-7,10,14,WHITE);
      if (b.spread) star(0,0,20,GOLD);
    }
    ctx.restore();
  }

  function render() {
    ctx.clearRect(0,0,W,H);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0,TOP,W,FLOOR-TOP+5);
    ctx.clip();
    if (shake > .1) ctx.translate(shakeX,shakeY);
    const ice = strength('ice');
    if (ice || strength('gravity') || strength('bounce')) {
      const reverse = strength('gravity'), c = reverse ? '#da99ff' : '#82f4ff';
      const y = reverse ? TOP : FLOOR;
      const gradient = ctx.createLinearGradient(0,y,0,y+(reverse ? 100 : -100));
      gradient.addColorStop(0,c+'88');
      gradient.addColorStop(1,c+'00');
      box(0,TOP,W,FLOOR-TOP,gradient);
      box(0,y-2,W,4,c);
      if (strength('bounce')) {
        box(0,TOP,4,FLOOR-TOP,c);
        box(W-4,TOP,4,FLOOR-TOP,c);
      }
      if (ice) {
        for (let x=0; x<W; x+=36) {
          const h = 7 + Math.round(Math.sin(x)*5);
          box(x,FLOOR-h,14,h, '#88dcff');
          box(x+4,FLOOR-h-4,6,h+4,WHITE);
        }
      }
    }
    for (const p of players) {
      const height = Math.max(0,FLOOR - p.y - p.r*1.16);
      const radius = p.r*(.99 - height/H*.68);
      ctx.save();
      ctx.translate(mix(p.oldX,p.x),FLOOR-3);
      ctx.scale(1,.135);
      ctx.globalAlpha = .8/(1+height/155);
      circle(0,0,radius*1.22,INK);
      ctx.globalAlpha *= .9;
      circle(0,-6,radius*.83,p.colour);
      ctx.restore();
    }
    for (const s of sparks) {
      const t = s.life/s.max, size = s.size*t;
      ctx.globalAlpha = t;
      if (s.type === 'streak') box(s.x,s.y,size,2,s.colour);
      if (s.type === 'trail') {
        ctx.save();
        ctx.globalAlpha = t*.55;
        ctx.translate(s.x,s.y);
        ctx.rotate(s.tilt);
        ctx.scale(s.dir,1);
        ctx.drawImage(s.frame,-s.size/2,-s.size/2,s.size,s.size);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    fields.forEach(drawField);
    players.forEach(drawPlayer);
    for (const f of fields) if (f.kind==='lightning') drawLightning(ctx,f,elapsed+countdown,reduced);
    shots.forEach(drawShot);
    for (const s of sparks) {
      const t = s.life/s.max, size = s.size*Math.sqrt(t);
      ctx.globalAlpha = Math.min(1,t*2);
      if (s.type === 'throw') drawThrowHit(ctx,s,1-t);
      if (s.type === 'chip') box(s.x,s.y,size,size,s.colour);
      if (s.type === 'shard') crystal(s.x,s.y,s.vx*.04+t*4,size*.65);
      if (s.type === 'star') star(s.x,s.y,size*1.8,s.colour);
      if (s.type === 'ring') circle(s.x,s.y,s.size*(1-t*t),s.colour,6*t);
      if (s.type === 'impact') {
        ctx.save();
        ctx.translate(s.x,s.y);
        for (let i=0; i<8; i++) {
          ctx.rotate(TAU/8);
          const start = s.size*(1-t*t)*.68;
          const span = size*(i%2 ? .64 : 1);
          box(start,-4*t,span,8*t,GOLD);
          box(start,-2*t,span*.8,4*t,WHITE);
        }
        ctx.restore();
      }
      if (s.type.startsWith('-')) label(s.type,s.x,Math.max(TOP+20,s.y),s.size,s.colour);
    }
    ctx.restore();
  }

  resize();
  for (const p of players) p.r = r;
  return {
    positions() {
      return players.map(p => ({x:p.x/W, y:p.y/H, vx:p.vx/W, vy:p.vy/H}));
    },
    step(dt,inputs = []) {
      resize();
      if (dt===0 && elapsed===0 && !reduced) countdown = (performance.now()-created)/1000;
      // A decoded replacement may be drawable before the load event is dispatched.
      for (const p of players) {
        const image = fighters[p.id].image;
        if (image?.complete && image.naturalWidth && image.naturalWidth !== p.loadedWidth) p.refresh();
      }
      if (dt > 0) {
        for (const p of players) {
          if (inputs[p.id]?.fire) p.fire = .14;
          if (inputs[p.id]?.power) {
            p.power = .14;
          }
          const ability = inputs[p.id]?.ability;
          if (moves.has(ability)) p.ability = ability;
        }
        accumulator += Math.min(dt,.25);
        while (accumulator >= TICK) {
          simulate(inputs);
          accumulator -= TICK;
        }
      }
      render();
      return {hp:players.map(p=>p.hp), charge:players.map(p=>1-p.cooldown/7)};
    },
    chaos(id,durationSeconds = 6,amount = 1) {
      effects.set(id,{ time:durationSeconds, strength:clamp(amount,.7,1.5) });
      sound.tone(147,880,.65,'triangle',.15);
    },
    mute:sound.mute,
    destroy() {
      for (const detach of detachImages) detach();
      observer?.disconnect();
      sound.destroy();
      ctx.clearRect(0,0,W,H);
    }
  };
}
