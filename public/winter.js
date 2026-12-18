// A small pixel alphabet for the iced lettering on the arena marquee.
const glyphs = {
  W: [17,17,17,21,21,31,10], R: [30,17,17,30,20,18,17],
  I: [31,4,4,4,4,4,31], S: [15,16,16,14,1,1,30], T: [31,4,4,4,4,4,4],
  M: [17,27,31,21,17,17,17], A: [14,17,17,31,17,17,17], U: [17,17,17,17,17,17,14],
  B: [30,17,17,30,17,17,30], L: [16,16,16,16,16,16,31], E: [31,16,16,30,16,16,31],
};

export function drawLogo(canvas) {
  canvas.width = 160;
  canvas.height = 45;
  const ctx = canvas.getContext('2d');
  function word(text, top, scale, colours) {
    const origin = (canvas.width - (text.length * 6 - 1) * scale) / 2;
    for (const [padding, offset, ink] of [[2,2,'#060d23'],[2,0,'#060d23'],[0,2,colours[2]],[0,0,null]]) {
      [...text].forEach((letter, i) => {
        glyphs[letter].forEach((bits, row) => {
          ctx.fillStyle = ink || colours[row >= 5 ? 1 : 0];
          for (let x = 0; x < 5; x++) {
            if (!(bits & (16 >> x))) continue;
            const left = Math.floor(origin + (i * 6 + x) * scale) + 1 - Math.floor(row / 3);
            ctx.fillRect(left - padding, top + row * 2 - padding + offset,
              scale + 2 * padding, 2 + 2 * padding);
          }
        });
      });
    }
  }
  word('WRISTMAS', 3, 3, ['#ffffff','#c8f1ff','#5798d4']);
  word('RUMBLE', 22, 4, ['#ff6067','#ff394e','#a1183e']);
  ctx.fillStyle = 'white';
  for (const [x, w] of [[11,7],[38,5],[62,10],[83,7],[118,6],[133,5]]) {
    ctx.fillRect(x, 21, w, 2);
    ctx.fillRect(x + 1, 20, w - 2, 1);
    ctx.fillRect(x + 2, 23, 1, 1);
  }
}

export function drawController(canvas) {
  const ctx = canvas.getContext('2d');
  const rows = [
    '..####......####..','.################.','##################',
    '####.#############','###...#######..###','####.######..#####',
    '##################','######......######','#####........#####',
    '####..........####','.##............##.',
  ];
  ctx.fillStyle = 'white';
  rows.forEach((row, y) => [...row].forEach((dot, x) => {
    if (dot === '#') ctx.fillRect(x, y + 1, 1, 1);
  }));
}

function sleighFrames() {
  const strides = [
    [[56,27,3,7],[67,26,3,6],[54,33,5,2],[67,31,5,2]],
    [[58,27,3,5],[68,26,3,7],[57,31,5,2],[70,32,4,2]],
    [[60,27,3,5],[67,26,3,5],[62,31,4,2],[65,30,5,2]],
    [[57,27,3,6],[67,26,3,8],[55,32,5,2],[68,33,5,2]],
  ];
  return strides.map((legs, frame) => {
    const canvas = document.createElement('canvas');
    canvas.width = 86;
    canvas.height = 38;
    const ctx = canvas.getContext('2d');
    function paint(colour, boxes) {
      ctx.fillStyle = colour;
      for (const box of boxes) ctx.fillRect(...box);
    }
    paint('#0a1532', [
      [2,22,40,9],[8,29,30,4],[3,33,36,3],[7,32,3,3],[33,31,4,4],
      [10,16,9,8],[22,12,11,12],[30,18,7,7],[38,17,5,12],
      [53,19,20,10],[68,14,8,10],[71,10,9,12],[79,15,6,5],
    ]);
    paint('#d79c57', [[5,34,31,1],[36,32,4,2],[9,30,2,4],[32,30,2,3],
      [40,20,7,1],[46,19,6,1],[51,18,8,1],[58,18,12,1]]);
    paint('#d63550', [[4,23,36,6],[9,29,27,2],[38,19,3,10],[2,21,4,4]]);
    paint('#ff7c75', [[5,23,31,2],[40,18,2,7]]);
    paint('#ffd477', [[6,26,2,1],[13,26,2,1],[20,26,2,1],[27,26,2,1],[34,26,2,1],[39,24,2,2]]);
    paint('#42b7a7', [[12,16,7,7],[11,15,9,2]]);
    paint('#7955c5', [[23,12,10,11],[22,11,12,2]]);
    paint('#ffbf65', [[15,15,2,8],[27,10,2,13],[23,9,4,2],[29,9,3,2]]);
    paint('#6e433e', legs);
    paint('#ab694d', [[53,21,18,6],[56,26,13,2],[68,16,7,8],[72,12,7,7],[76,16,6,3]]);
    paint('#e49b64', [[55,20,14,2],[70,14,7,2],[72,11,5,2],[77,16,5,2]]);
    paint('#fff0c2', [[62,24,7,2],[70,20,3,4],[76,18,5,1]]);
    paint('#ffd182', [[69,5,2,8],[66,7,4,1],[65,4,2,4],[74,3,2,9],[75,7,4,1],[78,4,2,4]]);
    paint('#112039', [[77,14,2,2],[54,21,2,2]]);
    paint('#ff514f', [[81,15,3,3],[70,17,2,9],[67,23,5,2],[62,24+(frame % 2),6,2]]);
    paint('#fff4b7', [[82,15,1,1],[68,23,1,1]]);
    return canvas;
  });
}

export function drawCity(canvas, snow) {
  const ctx = canvas.getContext('2d');
  const sky = snow.getContext('2d');
  const box = (x, y, w, h, colour) => {
    ctx.fillStyle = colour;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  function line(x, y, a, b, colour) {
    const length = Math.max(Math.abs(a-x), Math.abs(b-y));
    for (let j = 0; j <= length; j++) box(x + (a-x)*j/length, y + (b-y)*j/length, 1, 1, colour);
  }
  function disk(x, y, r, colour) {
    for (let j = -r; j <= r; j++) {
      const d = Math.floor(Math.sqrt(r*r - j*j));
      box(x-d, y+j, 2*d+1, 1, colour);
    }
  }
  const light = '#ffcf78';
  const ink = '#08142e';
  const white = '#d2edff';
  function tower(x, y) {
    box(x-12,y-86,25,86,'#17203c');
    box(x-10,y-82,14,82,'#825247');
    for (let i = -9; i < 11; i+=4) {
      box(x+i,y-80,2,79,'#bb7854');
      for (let j = 0; j < 4; j++) box(x+i,y-53+j*14,1,8,light);
    }
    for (let i = 0; i < 5; i++) {
      box(x-12,y-84+i*14,25,3,ink);
      box(x-11,y-84+i*14,22,1,'#e39a54');
    }
    box(x-13,y-84,27,26,ink);
    box(x-11,y-82,23,22,'#d98b44');
    disk(x,y-72,10,ink);
    disk(x,y-72,8,'#ffecb1');
    for(let i=0;i<12;i++) box(x+7*Math.cos(i*Math.PI/6),y-72+7*Math.sin(i*Math.PI/6),1,1,'#aa553e');
    line(x,y-72,x,y-78,ink);
    line(x,y-72,x+4,y-70,ink);
    for(let i=0;i<14;i++) box(x-12+i/2,y-85-i,25-i,1,i%3===0?'#426394':'#203258');
    box(x-6,y-105,13,7,ink);
    for(let i=-4;i<=4;i+=2) box(x+i,y-104,1,5,light);
    for(let i=0;i<18;i++) box(x-7+i*.4,y-106-i,15-i*.8,1,'#101a36');
    box(x,y-128,1,10,'#d89958');
    box(x-1,y-125,3,1,light);
    for(const i of [-12,12]) box(x+i,y-92,1,11,'#ffbf64');
    box(x-13,y-85,26,1,white);
  }
  function wheel(x, y, radius) {
    for(let i=0; i<720; i++) {
      const a=i*Math.PI/360;
      for (const d of [0,3]) box(x+Math.cos(a)*(radius-d),y+Math.sin(a)*(radius-d),1,1,'#89c1ef');
    }
    for(let i=-1;i<=1;i++) {
      line(x+i,y,x+18+i,y+radius+9,'#8aadda');
      line(x+i,y,x-18+i,y+radius+9,'#8aadda');
    }
    disk(x,y,3,white);
  }
  function pine(x, y, size) {
    box(x-2,y-size,4,size,ink);
    for(let i=0;i<3;i++) {
      const start=y-size+i*size*.21;
      for(let j=0;j<size*.41;j++) {
        const w = Math.floor(j*.49+i*2);
        box(x-w,start+j,2*w+1,1,'#0a2436');
        box(x-w,start+j,Math.max(1,w*.6),1,'#145060');
        if(j<4+i*2) box(x-w,start+j,w*2+1,1,white);
      }
      for(let k=-2;k<=2;k++) {
        box(x+k*size*.052,start+size*.32-k*k*.8,2,2,[light,'#ff6477','#70e5ff'][Math.abs(k+i)%3]);
      }
    }
    box(x-3,y-size,7,1,light);
    box(x,y-size-3,1,7,light);
    box(x-1,y-size-1,3,3,'#fff3b5');
  }

  const cloud = document.createElement('canvas');
  cloud.width = 124;
  cloud.height = 18;
  const mist = cloud.getContext('2d');
  for (const [x,y,w,h] of [[0,11,124,2],[8,9,107,3],[33,6,66,3],[47,4,27,3],[55,2,12,2]]) {
    mist.fillStyle = '#706ba2';
    mist.fillRect(x,y,w,h);
  }
  const sleigh = sleighFrames();
  let flakes, eye, lamps, stars, windows, chimneys;
  function paint() {
    const scale = Math.max(1.65, Math.min(innerWidth/420, innerHeight/260));
    const w = canvas.width = snow.width = Math.floor(innerWidth/scale);
    const h = canvas.height = snow.height = Math.floor(innerHeight/scale);
    const ground = h - 21;
    let seed = 1345;
    function random() {
      seed = (seed*16807)%2147483647;
      return seed/2147483647;
    }
    stars = [];
    lamps = [];
    windows = [];
    chimneys = [];
    for (let i=0; i<h; i++) {
      const t = i/h;
      const horizon = Math.exp(-((t-.72)**2)*17);
      box(0,i,w,1,'rgb(' + [6+47*t+37*horizon,12+36*t+9*horizon,36+80*t+24*horizon].join(',') + ')');
    }
    for(let i=0;i<w*.5;i++) {
      const x = Math.floor(random()*w);
      const y = Math.floor(random()*ground);
      box(x,y,1,1,random()>.6?white:'#6291c6');
      if(i%12===0 && y<h*.49 && Math.hypot(x-w*.83,y-h*.2)>18) stars.push({x,y,phase:random()*6.28});
    }
    const glow = ctx.createRadialGradient(w*.83,h*.20,4,w*.83,h*.20,48);
    glow.addColorStop(0,'#ffc6a475');
    glow.addColorStop(1,'#ffc6a400');
    ctx.fillStyle = glow;
    ctx.fillRect(w*.83-48,h*.2-48,96,96);
    disk(w*.83,h*.2,14,'#fff0c2');
    disk(w*.83-4,h*.2+4,2,'#efccaa');
    disk(w*.83+5,h*.2-4,3,'#f3d6b3');
    for(let i=0;i<w;i+=8) {
      const height = Math.floor(30+random()*38);
      box(i,ground-height,9,height,'#243f74');
      box(i+4,ground-height-5,1,6,'#243f74');
      for(let j=2;j<height;j+=4) if(random()>.5) box(i+2,ground-height+j,2,2,'#6193cb');
    }
    const margin = Math.min(w*.13,75);
    eye = {x:w-margin,y:ground-62,r:Math.min(47, Math.floor(w*.13)),ground};
    wheel(eye.x,eye.y,eye.r);
    tower(margin,ground);
    for(let i=0;i<w;) {
      const width=12+Math.floor(random()*19);
      const height=16+Math.floor(random()*24);
      const top=ground-height;
      box(i,top,width,height,random()>.5?'#101d3c':'#192c50');
      box(i+3,top-5,3,6,ink);
      if (i % 4 === 0) chimneys.push({x:i+4, y:top-5});
      box(i,top,width,2,'#9fbadb');
      for(let x=3;x<width-2;x+=5) {
        for(let j=4;j<height-2;j+=7) {
          const lit = random() <= .4;
          box(i+x,top+j,2,4,lit?light:'#344672');
          if (!lit && (i*13+x*5+j*17)%9 === 0) windows.push({x:i+x,y:top+j,phase:(i+j)*.37});
        }
      }
      i+=width;
    }
    box(0,ground,w,21,'#809fcf');
    box(0,ground,w,5,white);
    box(0,ground+9,w,12,'#233058');
    for(let i=0;i<w;i+=18) box(i,ground+15,8,1,'#617da7');
    for (let i=0;i<w;i++) {
      const top=ground-8+Math.sin(i*.085)*2;
      box(i,top,1,1,ink);
      if (i%4===0) lamps.push({x:i,y:Math.round(top+1),color:[light,'#fc5368','#63ffc8'][i%3]});
    }
    for(const x of [12,w-13]) pine(x,ground+5,69);
    for(const x of [34,w-34]) pine(x,ground+6,40);
    flakes = Array.from({length: Math.min(240, Math.round(w*.38))},()=>({x:random()*w,y:random()*h,depth:random()}));
  }
  paint();
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  function traffic(x, y) {
    sky.fillStyle = '#fff0a731';
    sky.fillRect(x+34,y+11,18,2);
    sky.fillStyle = '#08142e';
    sky.fillRect(x+1,y+12,36,4);
    sky.fillStyle = '#8f244d';
    sky.fillRect(x,y+2,36,12);
    sky.fillStyle = '#fb4759';
    sky.fillRect(x+1,y+1,34,11);
    sky.fillStyle = '#bfd7f6';
    sky.fillRect(x+3,y,29,1);
    sky.fillStyle = '#ffca7b';
    for (let i=4;i<=28;i+=6) {
      sky.fillRect(x+i,y+3,5,3);
      sky.fillRect(x+i,y+8,5,2);
    }
    sky.fillStyle = '#fff0b2';
    sky.fillRect(x+34,y+10,2,2);
    sky.fillRect(x+2,y+6,32,1);
    sky.fillStyle = '#101a35';
    sky.fillRect(x+6,y+12,5,4);
    sky.fillRect(x+25,y+12,5,4);
    sky.fillStyle = '#8192b2';
    sky.fillRect(x+7,y+13,3,2);
    sky.fillRect(x+26,y+13,3,2);
  }

  function fly(t, w, h) {
    const elapsed = (t + .9) % 23;
    if (t === 0 || elapsed > 9.4) return;
    const size = Math.min(1, w / 205);
    const speed = (w + 150 * size) / 9.4;
    const left = (time) => time * speed - 92 * size;
    const altitude = (time) => Math.max(12, h * .12) + Math.sin(time * 1.35) * 4 + time * 1.4;
    const alpha = document.body.classList.contains('in-game') ? .52 : .88;

    for (let i = 0; i < 19; i++) {
      const age = (elapsed * .77 + i / 19) % 1;
      if (elapsed < age * 1.5) continue;
      const trailTime = elapsed - age * 1.5;
      const x = Math.round(left(trailTime) + 5 * size + Math.sin(i * 13) * 3);
      const y = Math.round(altitude(trailTime) + 33 * size + age * 10 + Math.cos(i * 17) * 6);
      sky.globalAlpha = alpha * (1 - age) * .62;
      sky.fillStyle = i % 3 === 0 ? '#fff4bd' : '#ffad6b';
      sky.fillRect(x,y,i % 4 === 0 ? 3 : 1,1);
      if (i % 4 === 0 && age < .6) sky.fillRect(x+1,y-1,1,3);
    }
    sky.globalAlpha = alpha;
    sky.imageSmoothingEnabled = false;
    sky.drawImage(sleigh[Math.floor(elapsed * 9) % sleigh.length], Math.round(left(elapsed)),
      Math.round(altitude(elapsed)), Math.round(86 * size), Math.round(38 * size));
    sky.globalAlpha = 1;
  }

  function fall(now) {
    const t = now/1000;
    const { width:w, height:h } = snow;
    sky.clearRect(0,0,w,h);
    sky.globalAlpha = .28;
    sky.drawImage(cloud,Math.floor((t*3+w*.25)%(w+124)-124),Math.floor(h*.29));
    sky.drawImage(cloud,Math.floor((t*1.8+w*.92)%(w+124)-124),Math.floor(h*.16),86,13);
    sky.globalAlpha = .14;
    sky.drawImage(cloud,Math.floor((t*1.1+w*.51)%(w+164)-164),Math.floor(h*.42),164,16);
    sky.fillStyle = '#f4eaff';
    for (const {x,y,phase} of stars) {
      sky.globalAlpha = .32+.62*(.5+.5*Math.sin(phase+t*1.4))**2;
      sky.fillRect(x-1,y,3,1);
      sky.fillRect(x,y-1,1,3);
    }
    sky.globalAlpha = 1;
    fly(t,w,h);
    sky.save();
    sky.beginPath();
    sky.rect(eye.x-eye.r-4,0,eye.r*2+8,eye.ground-43);
    sky.clip();
    sky.strokeStyle = '#4d6697';
    sky.beginPath();
    for (let i=0;i<16;i++) {
      const angle=i*Math.PI/8+t*.17;
      const x=Math.round(eye.x+Math.cos(angle)*eye.r);
      const y=Math.round(eye.y+Math.sin(angle)*eye.r);
      if (i%2===0) {
        sky.moveTo(eye.x,eye.y);
        sky.lineTo(x,y);
      }
      sky.fillStyle = '#ffc483';
      sky.fillRect(x-2,y-1,4,3);
      sky.fillStyle = '#ffedd2';
      sky.fillRect(x-1,y-1,2,1);
    }
    sky.stroke();
    sky.restore();
    for (const {x,y,phase} of windows) {
      const pulse = Math.max(0,Math.sin(t*.8+phase)) ** 2;
      sky.globalAlpha = pulse * .7;
      sky.fillStyle = '#ffca84';
      sky.fillRect(x,y,2,3);
      sky.globalAlpha = pulse * .18;
      sky.fillRect(x-1,y-1,4,5);
    }
    sky.fillStyle = '#b3acca';
    for (const {x,y} of chimneys) {
      for (let i=0; i<3; i++) {
        const age = (t*.42+x*.13+i/3)%1;
        sky.globalAlpha = (1-age)*.24;
        sky.fillRect(x+Math.floor(age*10),y-Math.floor(age*18),1+Math.floor(age*5),2);
      }
    }
    for (const {x,y,color} of lamps) {
      const pulse=.65+.35*Math.sin(t*3+x*.14);
      sky.globalAlpha = pulse*.23;
      sky.fillStyle = color;
      sky.fillRect(x-1,y-1,3,4);
      sky.globalAlpha = .5+pulse*.5;
      sky.fillRect(x,y,1,2);
    }
    sky.globalAlpha = 1;
    traffic(Math.floor((t*27+w*.45)%(w+100)-50),h-18);
    sky.fillStyle = '#eaf7ff';
    for (const flake of flakes) {
      const size = flake.depth>.83?2:1;
      sky.globalAlpha = .24+flake.depth*.67;
      const fx = (flake.x+t*(1+flake.depth*6)+4*Math.sin(t+flake.y)+w)%w;
      const fy = (flake.y+t*(3+flake.depth*19))%h;
      sky.fillRect(Math.floor(fx),Math.floor(fy),size,size);
    }
    sky.globalAlpha = 1;
  }
  let last = -100;
  let frame;
  function animate(now) {
    if (now-last >= 30 && !document.hidden) {
      fall(motion.matches ? 0 : now);
      last = now;
    }
    frame = motion.matches ? undefined : requestAnimationFrame(animate);
  }
  window.addEventListener('resize',() => {
    paint();
    fall(motion.matches ? 0 : performance.now());
  });
  motion.addEventListener('change',() => {
    if (motion.matches) {
      cancelAnimationFrame(frame);
      fall(0);
    } else {
      frame = requestAnimationFrame(animate);
    }
  });
  animate(0);
}
