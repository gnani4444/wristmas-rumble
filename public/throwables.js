const ink = '#17152b';
const gold = '#ffd57c';
const silver = '#d0f3ff';
const tau = Math.PI * 2;

function polygon(ctx, colour, points) {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.closePath();
  ctx.fillStyle = colour;
  ctx.fill();
}

function oval(ctx, x, y, rx, ry, colour) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, tau);
  ctx.fillStyle = colour;
  ctx.fill();
}

function shine(ctx, x, y, size, colour) {
  const short = size * .25;
  polygon(ctx, colour, [
    x-size,y, x-short,y-short, x,y-size, x+short,y-short,
    x+size,y, x+short,y+short, x,y+size, x-short,y+short,
  ]);
}

function potato(ctx) {
  const peel = ctx.createLinearGradient(-16, -25, 13, 26);
  peel.addColorStop(0, '#ffda88');
  peel.addColorStop(.42, '#d8944e');
  peel.addColorStop(1, '#80422e');
  ctx.beginPath();
  ctx.moveTo(-30, 0);
  ctx.bezierCurveTo(-32, -12, -17, -23, -5, -23);
  ctx.bezierCurveTo(8, -27, 28, -14, 30, -1);
  ctx.bezierCurveTo(34, 15, 23, 21, 10, 23);
  ctx.bezierCurveTo(-1, 27, -9, 19, -20, 19);
  ctx.bezierCurveTo(-29, 16, -34, 9, -30, 0);
  ctx.closePath();
  ctx.lineWidth = 4;
  ctx.strokeStyle = ink;
  ctx.stroke();
  ctx.fillStyle = peel;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-24, -4);
  ctx.quadraticCurveTo(-19, -19, 0, -18);
  ctx.quadraticCurveTo(-6, -15, -6, -12);
  ctx.quadraticCurveTo(-15, -10, -24, -4);
  ctx.fillStyle = '#ffe9ab';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(24, 3);
  ctx.bezierCurveTo(22, 14, 10, 20, -1, 18);
  ctx.quadraticCurveTo(9, 13, 14, 10);
  ctx.quadraticCurveTo(18, 9, 24, 3);
  ctx.fillStyle = '#a75934';
  ctx.fill();
  for (const [x, y, width] of [[-18,6,5],[3,-10,4],[15,0,5],[-5,10,4],[20,-9,2]]) {
    oval(ctx, x, y+1, width, 3, '#f0ab63');
    oval(ctx, x, y, width*.78, 2, '#80452e');
    oval(ctx, x-1, y-.7, width*.32, 1, '#512f29');
  }
  ctx.fillStyle = '#b86c3e';
  for (const [x, y] of [[-24,4],[-14,-5],[-11,13],[7,14],[13,-14],[24,6]]) ctx.fillRect(x,y,2,2);
}

function knife(ctx) {
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-34,-6);
  ctx.lineTo(-13,-7);
  ctx.lineTo(-10,-10);
  ctx.quadraticCurveTo(18,-15,37,-3);
  ctx.quadraticCurveTo(26,3,13,7);
  ctx.lineTo(-10,7);
  ctx.lineTo(-11,5);
  ctx.lineTo(-34,7);
  ctx.closePath();
  ctx.lineWidth = 4;
  ctx.strokeStyle = ink;
  ctx.stroke();
  ctx.fillStyle = '#597a9d';
  ctx.fill();
  polygon(ctx, '#f1fbff', [-11,-10, 10,-11, 27,-8, 37,-3, 8,-3, -10,0]);
  polygon(ctx, '#91badd', [-10,0, 8,-3, 37,-3, 20,5, 12,7, -10,6]);
  polygon(ctx, '#ffffff', [-9,4, 13,4, 32,-1, 22,4, 13,7, -10,7]);
  polygon(ctx, '#36243c', [-34,-6, -12,-7, -11,5, -34,7]);
  polygon(ctx, '#75464a', [-34,-5, -12,-6, -12,-2, -34,0]);
  polygon(ctx, '#dfac67', [-13,-8, -9,-9, -8,8, -13,7]);
  oval(ctx, -27, 0, 2.4, 2.4, '#f4be76');
  oval(ctx, -18, -.4, 2.1, 2.1, '#f4be76');
}

export function drawThrowable(ctx, b, time) {
  if (b.kind !== 'spud' && b.kind !== 'knives') return;
  const spud = b.kind === 'spud';
  const age = Math.max(0, b.age);
  const direction = Math.atan2(b.vy, b.vx);
  const speed = Math.hypot(b.vx, b.vy);
  const colour = b.colour || (spud ? gold : silver);
  const size = b.r / (spud ? 30 : 16);
  const length = Math.min(118, speed * .055) * Math.min(1, age * 21);
  const spin = (b.vx < 0 ? -1 : 1) * age * (spud ? 13 : 35);
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(direction);
  ctx.scale(size, size);
  if (spud) {
    ctx.globalAlpha *= .32;
    polygon(ctx, colour, [-16,-11, -length-20,1, -27,14, -6,6]);
    ctx.globalAlpha *= .65;
    for (let i=0; i<6; i++) {
      const progress = (age * 3.1 + i / 6) % 1;
      const x = -16 - (length + 20) * progress;
      const y = Math.sin(progress * 7 + i*2) * 6 - 13*progress;
      oval(ctx,x,y,3+progress*6,2+progress*3,'#fff3d1');
    }
  } else {
    ctx.globalAlpha *= .54;
    polygon(ctx, colour, [-13,-7, -length-22,-3, -36,4, -7,3]);
    polygon(ctx, silver, [-8,2, -length*.83-12,14, -22,11, 5,5]);
    ctx.rotate(spin-.63);
    ctx.globalAlpha *= .33;
    polygon(ctx, silver, [-24,1, 35,-9, 31,5, 4,11]);
    ctx.rotate(.63-spin);
  }
  ctx.restore();

  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(direction + spin);
  ctx.scale(size, size);
  if (spud) {
    const squash = Math.sin(age * 18) * .085;
    ctx.scale(1+squash, 1-squash);
    potato(ctx);
    const pulse = Math.max(0,Math.sin((time || age)*11 + b.x*.04));
    if (pulse > .64) shine(ctx,-14,-12,4*pulse,'#fff3bb');
  } else {
    knife(ctx);
    const pulse = Math.max(0, Math.cos((direction + spin)*2.4));
    if (pulse > .62) shine(ctx,22,-6,8*pulse,'#ffffff');
  }
  ctx.restore();
}

function mash(ctx, t) {
  const spread = 1 - (1-t)**3;
  for (let i=0; i<9; i++) {
    const angle = i * tau / 9 + .12*Math.sin(i*4);
    const reach = (24 + (i*31)%23)*spread;
    const x = Math.cos(angle)*reach, y = Math.sin(angle)*reach + 18*t*t;
    const size = (9+i%4*2)*(1-.54*t);
    oval(ctx,x+2,y+3,size,size*.72,'#d39563');
    oval(ctx,x,y,size,size*.68,i%3 ? '#fff1c0' : '#ffe09b');
  }
  for (let i=0; i<8; i++) {
    const angle = (i + .5) * tau / 8;
    ctx.save();
    ctx.translate(Math.cos(angle) * (22 + 77*t), Math.sin(angle) * (18 + 75*t) + 43*t*t);
    ctx.rotate(angle + t*7);
    polygon(ctx,i%2 ? '#9b4c33' : '#c17a49',[-7,0, 7,-4, 3,4, -5,5]);
    polygon(ctx,'#edb367',[-7,0, 7,-4, 3,-1, -3,2]);
    ctx.restore();
  }
}

function slash(ctx, t, colour) {
  const length = 43 + 39*(1-(1-t)**3);
  const width = 11 * (1-t) + 1;
  polygon(ctx, colour, [-length,15, -length*.32,-width, length,-20, length*.4,1, -length*.48,19]);
  polygon(ctx, silver, [-length,12, -length*.23,-width*.54, length,-17, length*.29,3, -length*.5,16]);
  polygon(ctx, '#fffeff', [-length,12, -length*.21,1, length,-17, length*.26,4, -length*.54,14]);
  for (let i=0; i<10; i++) {
    const angle = i * tau / 10 + .22;
    const reach = 13 + (35+i%3*15)*t;
    const x = Math.cos(angle)*reach, y = Math.sin(angle)*reach;
    const size = (i%3 ? 5 : 10)*(1-t);
    if (i%3 === 0) shine(ctx,x,y,size,i%2 ? gold : '#ffffff');
    else polygon(ctx,silver,[x,y, x+size*Math.cos(angle),y+size*Math.sin(angle), x+2,y+2]);
  }
}

export function drawThrowHit(ctx, effect, progress) {
  if (progress < 0 || progress >= 1 || (effect.kind !== 'spud' && effect.kind !== 'knives')) return;
  const t = progress;
  ctx.save();
  ctx.translate(effect.x,effect.y);
  ctx.globalAlpha *= (1-t)**.64;
  if (effect.kind === 'spud') {
    mash(ctx,t);
    if (t < .48) shine(ctx,0,-4,23*(1-t/.48),'#fffbcf');
  } else {
    const direction = Number.isFinite(effect.vx) && Number.isFinite(effect.vy)
      ? Math.atan2(effect.vy,effect.vx)
      : Math.sin(effect.x*.076+effect.y*.034)*.55;
    ctx.rotate(direction);
    slash(ctx,t,effect.colour || '#7eb5fe');
  }
  ctx.restore();
}
