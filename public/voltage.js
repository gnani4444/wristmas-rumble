const tau = 2 * Math.PI;
const cyan = '#71edff';
const core = '#f0ffff';
const violet = '#9266fa';
const gold = '#ffdc88';
const clamp = n => Math.max(0,Math.min(1,n));
const ease = n => 1 - (1-clamp(n))**3;

function stroke(ctx, colour, width) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke();
}

function circle(ctx,x,y,r,colour,width) {
  ctx.beginPath();
  ctx.arc(x,y,Math.max(.1,r),0,tau);
  stroke(ctx,colour,width);
}

function arc(ctx,x,y,r,start,end) {
  ctx.moveTo(x+Math.cos(start)*r,y+Math.sin(start)*r);
  ctx.arc(x,y,r,start,end);
}

function glow(ctx,x,y,r,centre,outer) {
  const gradient = ctx.createRadialGradient(x,y,0,x,y,r);
  gradient.addColorStop(0,centre);
  gradient.addColorStop(1,outer);
  ctx.fillStyle = gradient;
  ctx.fillRect(x-r,y-r,r*2,r*2);
}

function diamond(ctx,x,y,r,colour) {
  ctx.beginPath();
  ctx.moveTo(x,y-r);
  ctx.lineTo(x+r*.38,y);
  ctx.lineTo(x,y+r);
  ctx.lineTo(x-r*.38,y);
  ctx.closePath();
  ctx.fillStyle = colour;
  ctx.fill();
}

export function drawVoltAura(ctx,x,y,r,time,dir,reduced) {
  const phase = reduced ? 0 : time * 1.8;
  ctx.save();
  ctx.translate(x,y-r*.13);
  ctx.scale(dir < 0 ? -1 : 1,1);
  ctx.lineCap = 'round';
  ctx.globalAlpha *= .85 + .15*Math.sin(phase);
  ctx.beginPath();
  arc(ctx,-r*.12,0,r*1.28,3.48,4.15);
  arc(ctx,-r*.12,0,r*1.28,4.71,5.24);
  arc(ctx,-r*.1,-r*.15,r*1.21,.14,.46);
  stroke(ctx,'#7a50f049',r*.16);
  stroke(ctx,'#cda5ff79',r*.052);
  for (const [dx,dy,angle] of [[.2,-1.04,-.59],[.8,-.94,.52]]) {
    ctx.save();
    ctx.translate(dx*r,dy*r);
    ctx.rotate(angle);
    const swing = Math.sin(phase*1.4+dx)*r*.06;
    ctx.beginPath();
    ctx.moveTo(0,r*.07);
    ctx.lineTo(r*.09,-r*.04);
    ctx.lineTo(r*.011,-r*.1);
    ctx.lineTo(r*.12+swing,-r*.25);
    stroke(ctx,'#267cff68',r*.145);
    stroke(ctx,cyan,r*.042);
    diamond(ctx,r*.12+swing,-r*.25,r*.07,gold);
    ctx.restore();
  }
  ctx.restore();
}

function reticle(ctx,x,y,r,charge,locked,reduced) {
  ctx.save();
  ctx.lineCap = 'round';
  const ink = locked ? gold : cyan;
  ctx.beginPath();
  for (let i=0; i<4; i++) {
    const angle = i*tau/4+.31;
    arc(ctx,x,y,r,angle,angle+.92);
  }
  stroke(ctx,'#252553',8);
  stroke(ctx,ink,locked ? 3.5 : 2.4);
  if (charge > 0) {
    ctx.beginPath();
    arc(ctx,x,y,r+8,-Math.PI/2,-Math.PI/2+tau*Math.min(.99,charge));
    stroke(ctx,locked ? '#fff0ae' : '#84b9f4',reduced ? 2 : 3);
  }
  ctx.beginPath();
  for (let i=0; i<4; i++) {
    const angle = i*tau/4, c = Math.cos(angle), s = Math.sin(angle);
    ctx.moveTo(x+c*(r-4),y+s*(r-4));
    ctx.lineTo(x+c*(r-15),y+s*(r-15));
  }
  stroke(ctx,ink,2);
  diamond(ctx,x,y,locked ? 8 : 5,locked ? '#fff5c3' : '#9bdbff');
  ctx.restore();
}

export function drawLightning(ctx,effect,time,reduced) {
  const {x,y,fromX,fromY,age} = effect;
  if (age < 0 || age >= 1.06) return;
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  if (age < .68) {
    const locked = age >= .38;
    const charge = locked ? clamp((age-.38)/.3) : clamp(age/.38);
    const r = locked ? 58 - 18*ease(charge) : 62 + (reduced ? 0 : 4*Math.sin(time*5));
    const reach = .2 + .28*charge;
    ctx.globalAlpha *= locked ? 1 : .83;
    reticle(ctx,x,y,r,charge,locked,reduced);
    if (Number.isFinite(fromX) && Number.isFinite(fromY)) {
      ctx.beginPath();
      ctx.moveTo(fromX,fromY);
      ctx.quadraticCurveTo(fromX+(x-fromX)*reach*.6,fromY-28,fromX+(x-fromX)*reach,fromY+(y-fromY)*reach-17);
      stroke(ctx,'#8064e970',6);
      stroke(ctx,'#a4ddffb0',2);
    }
    ctx.restore();
    return;
  }
  const after = (age-.68)/.38;
  const snap = 1-clamp(after*2.25);
  const linger = 1-after;
  const phase = reduced ? 0 : after*4;
  const startY = Math.min(92,y-128);
  const pitch = (Math.sin(x*.019)*64 + 22);

  // Keep the main bolt's topology stable as the energy fades.
  ctx.globalAlpha *= .22+.78*linger;
  ctx.beginPath();
  ctx.moveTo(x+pitch,startY);
  for (let j=1; j<=8; j++) {
    const t = j/8;
    const offset = Math.sin(j*2.74+phase)*32*Math.sin(Math.PI*t);
    ctx.lineTo(x+pitch*(1-t)+offset,startY+(y-startY)*t);
  }
  stroke(ctx,'#6a42e450',reduced ? 14 : 27);
  stroke(ctx,'#4c8fffae',reduced ? 8 : 13);
  stroke(ctx,cyan,reduced ? 4 : 7);
  stroke(ctx,core,2+2*snap);
  if (!reduced && after < .66) {
    ctx.beginPath();
    for (const side of [-1,1]) {
      ctx.moveTo(x+pitch*.42,y-(y-startY)*.44);
      ctx.lineTo(x+side*41,y-84);
      ctx.lineTo(x+side*74,y-62);
      ctx.lineTo(x+side*99,y-14+side*6);
    }
    stroke(ctx,'#756fff7c',9);
    stroke(ctx,'#9fefff',2.5);
  }
  if (snap && !reduced) glow(ctx,x,y,82,'#e2ffff8f','#4d7eff00');
  const r = 17+(reduced ? 56 : 115)*ease(after);
  circle(ctx,x,y,r,'#a2f8ffd8',2+5*snap);
  circle(ctx,x,y,Math.max(1,r-12),'#9a65f29a',2);
  if (!reduced) {
    for (let j=0; j<8; j++) {
      const a = j*tau/8+.24, distance = r*(.75+.28*Math.sin(j*9));
      diamond(ctx,x+Math.cos(a)*distance,y+Math.sin(a)*distance,3+6*linger,j%3 ? cyan : gold);
    }
  }
  ctx.restore();
}

function gate(ctx,x,y,r,colour,width,phase) {
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(phase);
  ctx.scale(.68,1);
  ctx.beginPath();
  for (let j=0; j<3; j++) arc(ctx,0,0,r,j*tau/3,j*tau/3+1.55);
  stroke(ctx,'#624bf05a',width+9);
  stroke(ctx,colour,width);
  stroke(ctx,'#eeedffc8',1.6);
  ctx.restore();
}

export function drawBlink(ctx,effect,time,reduced) {
  const {x,y,fromX,fromY,age} = effect;
  if (age < 0 || age >= .55) return;
  const progress = age/.55;
  const savedAlpha = ctx.globalAlpha;
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  if (Number.isFinite(fromX) && Number.isFinite(fromY)) {
    ctx.globalAlpha = savedAlpha * (1-progress)**2;
    gate(ctx,fromX,fromY,35 + 56*ease(progress),violet,4,reduced ? 0 : -.3-progress);
    if (!reduced && progress < .53) {
      for (let j=0; j<5; j++) {
        const distance = (j+.5)/5;
        const drift = progress*.75;
        ctx.globalAlpha = savedAlpha * (1-progress*1.7)*(.24+distance*.38);
        const gx = fromX + (x-fromX)*(distance+drift*.16), gy = fromY + (y-fromY)*distance;
        const angle = Math.atan2(y-fromY,x-fromX);
        ctx.save();
        ctx.translate(gx,gy);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(-62,6);
        ctx.lineTo(-13,4);
        ctx.lineTo(12,-16);
        ctx.lineTo(43,-11);
        ctx.lineTo(25,-4);
        ctx.lineTo(6,15);
        ctx.lineTo(-34,17);
        ctx.closePath();
        ctx.fillStyle = j%2 ? '#8365f4a2' : '#93e9ffc2';
        ctx.fill();
        stroke(ctx,j%2 ? violet : cyan,2);
        ctx.restore();
      }
    }
  }
  ctx.globalAlpha = savedAlpha*(1-progress)**1.25;
  const shock = 29+(reduced ? 67 : 166)*ease(age/.29);
  gate(ctx,x,y,39+42*ease(progress),cyan,5,reduced ? 0 : progress);
  circle(ctx,x,y,shock,'#a9e9ffc9',3);
  circle(ctx,x,y,Math.max(1,shock-11),'#a881f185',2);
  if (!reduced) {
    glow(ctx,x,y,76,'#b1edff76','#6a61ff00');
    for (let j=0; j<8; j++) {
      const angle = j*tau/8+progress*.4;
      diamond(ctx,x+Math.cos(angle)*shock,y+Math.sin(angle)*shock,4+7*(1-progress),j%3 ? cyan : gold);
    }
  }
  ctx.restore();
}

export function drawForceField(ctx,x,y,r,time,remaining,reduced) {
  if (r <= 0 || remaining <= 0) return;
  const phase = reduced ? 0 : time*1.4;
  const radius = r*(1+.015*Math.sin(phase));
  ctx.save();
  ctx.translate(x,y);
  ctx.globalAlpha *= Math.min(1,remaining*4);
  ctx.save();
  ctx.beginPath();
  ctx.arc(0,0,radius,0,tau);
  ctx.clip();
  const shell = ctx.createRadialGradient(0,0,radius*.42,0,0,radius);
  shell.addColorStop(0,'#342d7200');
  shell.addColorStop(.76,'#714ff538');
  shell.addColorStop(1,'#5cdfff80');
  ctx.fillStyle = shell;
  ctx.fillRect(-radius,-radius,2*radius,2*radius);

  const cell = radius*.235;
  ctx.beginPath();
  for (let q=-3; q<=3; q++) {
    for (let row=-3; row<=3; row++) {
      if (Math.abs(q+row)>3) continue;
      const cx = 1.5*q*cell, cy = Math.sqrt(3)*(row+q/2)*cell;
      for (let vertex=0; vertex<6; vertex++) {
        const a = vertex*tau/6, px = cx+Math.cos(a)*cell, py = cy+Math.sin(a)*cell;
        if (vertex === 0) ctx.moveTo(px,py);
        else ctx.lineTo(px,py);
      }
      ctx.closePath();
    }
  }
  const sweep = ctx.createLinearGradient(-radius,-radius,radius,radius);
  const middle = .5+.22*Math.sin(phase);
  sweep.addColorStop(0,'#7957dc42');
  sweep.addColorStop(middle,'#c0f6ff8f');
  sweep.addColorStop(1,'#56e2f749');
  stroke(ctx,sweep,1.2);
  ctx.restore();
  circle(ctx,0,0,radius+3,'#5265f073',8);
  circle(ctx,0,0,radius,'#abf7ffd9',3);
  circle(ctx,0,0,radius-5,'#aa8cfa8c',1.8);
  ctx.beginPath();
  for (let j=0; j<3; j++) arc(ctx,0,0,radius+3,phase*.36+j*tau/3,phase*.36+j*tau/3+.54);
  stroke(ctx,gold,2.2);
  ctx.restore();
}
