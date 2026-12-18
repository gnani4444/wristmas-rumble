import {createCombat} from './combat.js';
import {twists, artUrl, powers} from './roster.js';

const get = id => document.getElementById(id);
const stop = () => ({x:0,y:0,fire:false,power:false});
const schedule = [6,23,41];
const keyboard = [
  ['KeyA','KeyD','KeyW','KeyS','KeyF','KeyG'],
  ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyK','KeyL'],
];

export function createMatch(send) {
  const ring = get('ring');
  const clock = get('clock');
  const shout = get('shout');
  const headline = get('headline');
  const ticker = get('ticker');
  const result = get('result');
  const keys = new Set();
  const pad = stop();
  const devices = [stop(),stop()];
  const meters = [...document.querySelectorAll('.life')].map(el => {
    el.innerHTML = '<div class="label"><strong></strong><span></span></div>' +
      '<div class="health"><b></b><i></i></div><div class="energy"><i></i></div><div class="move-line"><div class="kit"></div><small></small></div>';
    return {
      name:el.querySelector('strong'),hp:el.querySelector('span'),health:el.querySelector('.health i'),
      energy:el.querySelector('.energy i'),power:el.querySelector('small'),kit:el.querySelector('.kit'),
      damage:el.querySelector('.health b'),
    };
  });

  let engine;
  let controllers = [];
  let fighters = [];
  let muted = false;
  let time;
  let lastFrame;
  let nextVote;
  let running = false;
  let paused = false;
  let missing = false;
  let pauseByHand = false;
  let animation;
  let lastReport;
  let announcement = '';
  let announcementEnd = 0;
  let effectEnd = 0;
  let pending = false;
  let pendingUntil = 0;
  let lastTwist = '';
  let deferred;
  let tally;
  let live;
  const layers = [get('city'),get('snow')];
  const scene = get('action');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let zoom = 1;
  let pan = 0;
  let lift = 0;
  const cycleKeys = ['KeyQ','KeyO'];
  function selectPower(i,ability) {
    const f = fighters[i];
    if (!f?.powers.includes(ability)) return;
    f.power = ability;
    for (const button of meters[i].kit.children) {
      button.setAttribute('aria-pressed', String(button.value === ability));
    }
  }

  function setKit(f,i) {
    const m = meters[i];
    const interactive = controllers[i] === 'keyboard';
    m.kit.replaceChildren(...f.powers.map((ability,index)=>{
      const button = document.createElement('button');
      const icon = new Image();
      icon.src = '/powers.svg#'+ability;
      icon.alt = '';
      button.value = ability;
      button.title = powers[ability]+(interactive?' ('+(index+(i?8:1))%10+')':'');
      button.setAttribute('aria-label',powers[ability]);
      button.disabled = !interactive;
      button.append(icon);
      button.onclick = () => selectPower(i,ability);
      return button;
    }));
    selectPower(i,f.power);
    m.lastHP = 100;
    m.lastCharge = 1;
    m.damage.style.transform = 'scaleX(1)';
  }

  // Follow the midpoint, easing out before either fighter approaches a boundary.
  // Keep the sky farther away than the fighters and the HUD fixed in screen space.
  function follow(dt) {
    if (reduced.matches) return;
    const [a,b] = engine.positions();
    const x = (a.x + b.x)/2;
    const y = (a.y + b.y)/2;
    const distance = Math.hypot(a.x-b.x, a.y-b.y);
    const clearance = Math.max(0,Math.min(a.x,b.x,1-a.x,1-b.x,a.y-.18,b.y-.18,.86-a.y,.86-b.y));
    const target = time < 0 ? 1 + Math.min(.19,-time*.085)
      : 1 + Math.max(0,Math.min(.145,(.78-distance)*.28,clearance*.85));
    const blend = 1 - Math.exp(-dt*6);
    zoom += (target-zoom)*blend;
    pan += ((.5-x)*(zoom-1)*1.5-pan)*blend;
    lift += ((.5-y)*(zoom-1)*1.4-lift)*blend;
    scene.style.transform = 'translate3d('+pan*100+'%,'+lift*100+'%,0) scale('+zoom+')';
    for (const layer of layers) {
      layer.style.transform='translate3d('+pan*30+'%,'+lift*30+'%,0) scale('+(1.01+(zoom-1)*.32)+')';
    }
  }

  function displayVote() {
    if (!running || time < effectEnd || paused) return;
    const votes = tally?.votes || {};
    const ranking = Object.entries(votes).sort((a,b) => b[1]-a[1]);
    const total = ranking.reduce((sum,entry)=>sum+entry[1],0);
    const event = schedule[nextVote];
    const next = Math.ceil(event-time);
    if (pending) {
      headline.textContent = 'Codex is calling the next twist…';
      ticker.textContent = total ? 'Votes locked · ' + total + ' cast' : 'Reading the fight';
    } else if (event === undefined) {
      headline.textContent = 'Final stretch';
      ticker.textContent = 'Land the knockout or lead on health.';
    } else if (live && !get('smallVote').hidden) {
      headline.textContent = 'Scan to vote · ' + Math.max(0,next) + 's';
      ticker.textContent = total ? ranking.filter(pair=>pair[1]).slice(0,3)
        .map(([id,n])=>twists[id][0]+' '+n).join('   /   ') : 'Change the physics for both players';
    } else {
      headline.textContent = 'Next twist in ' + Math.max(0,next) + 's';
      ticker.textContent = !get('mobileControls').hidden ? 'Tap an icon to switch powers · Tap Power to cast'
        : controllers[1]==='keyboard' ? 'P1  WASD · F / G · Q swaps    /    P2  Arrows · K / L · O swaps'
        : 'WASD moves · F fires · G casts · Q swaps powers';
    }
  }

  function twist(effect,total) {
    if (!running) return;
    if (paused) {
      deferred = {effect,total};
      return;
    }
    pending = false;
    lastTwist = effect.id;
    engine.chaos(effect.id,8,effect.strength);
    announcement = twists[effect.id][0];
    announcementEnd = time+1.4;
    effectEnd = time+8;
    headline.textContent = (effect.live ? 'Codex · ' : '') + effect.title +
      (total ? ' · ' + total + (total === 1 ? ' vote' : ' votes') : '');
    ticker.textContent = effect.comment;
  }

  function fallback() {
    const entries = Object.keys(twists).filter(id=>id!==lastTwist);
    const id = entries[Math.floor(Math.random()*entries.length)];
    twist({id, title:twists[id][0], comment:twists[id][1],strength:1},0);
  }

  function receive(data) {
    if (data.type === 'portrait') {
      const fighter = fighters[data.id-1];
      if (fighter?.designId && fighter.designId === data.designId && data.image) {
        fighter.image.src = data.image;
        if (!result.hidden && get('champion').dataset.player === String(data.id)) get('champion').src = data.image;
      }
      return;
    }
    if (data.type === 'tally') {
      tally = data;
      displayVote();
    } else if (data.type === 'twist' && pending) {
      twist(data.effect,data.total);
    } else if (data.id && running && !paused) {
      const d = devices[data.id-1];
      if (data.type === 'move') {
        d.x=data.x;
        d.y=data.y;
        d.timestamp=performance.now();
      }
      if (data.type === 'fire' || data.type === 'power') d[data.type]=true;
      if ((data.type === 'power' || data.type === 'select') && Object.hasOwn(powers,data.ability)) {
        d.ability=data.ability;
        selectPower(data.id-1,data.ability);
      }
    }
  }

  function input(i,now) {
    const source = controllers[i];
    if (source === 'phone') {
      const d=devices[i];
      if (now - d.timestamp > 300) d.x = d.y = 0;
      return d;
    }
    if (source === 'cpu') {
      const positions = engine.positions?.();
      const dx = positions ? positions[1-i].x - positions[i].x : 0;
      const dy = positions ? positions[1-i].y - positions[i].y : 0;
      const strafe = Math.sin(time*2.08+i)*.58;
      const turn = Math.floor((time-3.7)/9);
      const f = fighters[i];
      const cast = time>3.7 && (time-3.7)%9<.15;
      if (cast && f.power !== f.powers[turn%f.powers.length]) selectPower(i,f.powers[turn%f.powers.length]);
      return {
        x: Math.abs(dx)>.55 ? Math.sign(dx)*.75 : strafe,
        y: Math.max(-1, Math.min(1,dy*2 + Math.sin(time*2.9)*.72-.22)),
        fire:time>1.1 && time%1.35<.13,
        power:cast,ability:f.power,
      };
    }
    const [l,r,u,d,f,g]=keyboard[i];
    return {
      x: i===0 && pad.x ? pad.x : Number(keys.has(r))-Number(keys.has(l)),
      y: i===0 && pad.y ? pad.y : Number(keys.has(d))-Number(keys.has(u)),
      fire:keys.has(f) || (i===0 && pad.fire),
      power:keys.has(g) || (i===0 && pad.power),
      ability:fighters[i].power,
    };
  }

  function updateHUD({hp,charge}) {
    for (let i=0; i<2; i++) {
      const m = meters[i];
      if (!reduced.matches && hp[i]<m.lastHP) {
        m.hp.animate([{transform:'scale(1.4)',color:'white'},{transform:'scale(1)'}],230);
      }
      if (!reduced.matches && m.lastCharge<.999 && charge[i]>=.999) {
        m.kit.animate([{filter:'brightness(2.2)',translate:'0 -4px'},{filter:'brightness(1)',translate:'0'}],340);
      }
      if (!reduced.matches && m.lastCharge>=.999 && charge[i]<.999) {
        const icon = m.kit.querySelector('[aria-pressed=true]');
        icon?.animate([{scale:1},{scale:1.37,filter:'brightness(1.7)'},{scale:1}],{duration:360,easing:'ease-out'});
        m.power.animate([{color:'#92f9ff',textShadow:'0 0 10px #29bfff'},{color:'#ffdb61'}],530);
      }
      m.lastHP = hp[i];
      m.lastCharge = charge[i];
      m.hp.textContent = Math.ceil(hp[i]);
      m.damage.style.transform = m.health.style.transform = 'scaleX(' + hp[i]/100 + ')';
      m.energy.style.transform = 'scaleX(' + charge[i] + ')';
      const caption = powers[fighters[i].power]+(charge[i] >= .999 ? ' · Ready' : ' · '+Math.ceil(7*(1-charge[i]))+'s');
      if (m.power.textContent!==caption) m.power.textContent=caption;
    }
    clock.textContent = Math.min(60,Math.max(0,Math.ceil(60-time)));
    clock.classList.toggle('urgent', time>=50);
  }

  function finish(hp) {
    running = false;
    send({type:'end'});
    const winner = hp[0] === hp[1] ? -1 : hp[0] > hp[1] ? 0 : 1;
    shout.textContent = '';
    get('winner').textContent = winner<0 ? 'Draw!' : fighters[winner].name + ' wins!';
    get('endNote').textContent = (Math.min(...hp) <= 0 ? 'Knockout' : 'Time’s up') +
      ' · ' + Math.ceil(hp[0]) + ' — ' + Math.ceil(hp[1]);
    get('champion').hidden = winner<0;
    result.classList.toggle('volt-wins',fighters[winner]?.art==='volt');
    get('champion').dataset.player = String(winner+1);
    if (winner>=0) get('champion').src = fighters[winner].image.src;
    result.hidden = false;
    get('liveFeed').hidden = get('mobileControls').hidden = true;
  }

  function frame(now) {
    if (!running) return;
    const dt = Math.max(0,Math.min(.1,(now-lastFrame)/1000));
    lastFrame=now;
    if (!paused) {
      time += dt;
      const state=engine.step(time<0?0:dt,[input(0,now),input(1,now)]);
      follow(dt);
      for (const d of devices) d.fire=d.power=false;
      pad.power=false;
      updateHUD(state);
      if (time >= 60 || Math.min(...state.hp)<=0) return finish(state.hp);
      if (live && time-lastReport>.25) {
        lastReport=time;
        send({type:'vitals',hp:state.hp,charge:state.charge});
      }
      if (time >= schedule[nextVote] && !pending) {
        nextVote++;
        pending=true;
        pendingUntil=time+14;
        if (!live || !send({type:'direct',hp:state.hp,seconds:60-time})) fallback();
        displayVote();
      }
      if (pending && time>pendingUntil) fallback();
      const title=time<0?String(Math.ceil(-time)):time<.63?'Fight!':time<announcementEnd?announcement:'';
      if (shout.textContent!==title) {
        shout.textContent=title;
        if (title && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          shout.animate([{scale:1.5,opacity:.2},{scale:1,opacity:1}],200);
        }
      }
      if (Math.floor(time)!==Math.floor(time-dt)) displayVote();
    }
    animation=requestAnimationFrame(frame);
  }

  function start(players,keyboardDuel) {
    fighters = players.map(p=>{
      const image = new Image();
      image.src=artUrl(p.fighter);
      return {...p.fighter,image};
    });
    controllers = players.map(p=>p.online ? 'phone' : 'cpu');
    if (!players.some(p=>p.online)) controllers=keyboardDuel ? ['keyboard','keyboard'] : ['keyboard','cpu'];
    fighters.forEach((f,i)=>{
      meters[i].name.textContent = f.name + (controllers[i]==='cpu'?' · CPU':'');
      setKit(f,i);
      devices[i]=stop();
    });
    document.body.classList.add('in-game');
    ring.hidden = get('liveFeed').hidden = false;
    result.hidden = true;
    get('mobileControls').hidden = controllers[0]!=='keyboard' || !matchMedia('(pointer:coarse)').matches;
    get('pause').textContent='Pause';
    engine=createCombat(get('action'),fighters);
    engine.mute(muted);
    time=-3;
    zoom=1.19;
    pan=lift=0;
    lastReport=-4;
    nextVote=0;
    effectEnd=-4;
    announcementEnd=0;
    lastTwist='';
    deferred=null;
    pending=paused=pauseByHand=missing=false;
    running=true;
    live=send({type:'match'});
    lastFrame=performance.now();
    displayVote();
    frame(lastFrame);
  }

  function lobby() {
    if (running) send({type:'end'});
    cancelAnimationFrame(animation);
    engine?.destroy();
    for (const layer of [...layers,scene]) layer.style.transform='';
    engine=null;
    running=false;
    ring.hidden=true;
    keys.clear();
    Object.assign(pad,stop());
    document.body.classList.remove('in-game');
  }

  function setPause() {
    if (!running) return;
    paused=missing || pauseByHand;
    get('pause').textContent = paused ? 'End match' : 'Pause';
    if (paused) {
      shout.textContent = missing?'Phone disconnected':'Paused';
      headline.textContent=missing?'Reconnect the phone to resume':'Tap the arena to resume';
      ticker.textContent='Press Esc to resume or end the match to return to the lobby.';
      keys.clear();
      for (const d of devices) Object.assign(d,stop());
    } else {
      if (deferred) {
        twist(deferred.effect,deferred.total);
        deferred=null;
      } else {
        effectEnd = time;
        displayVote();
      }
    }
  }
  function connections(players) {
    if (!running) return;
    const lost = players.some((p,i)=>controllers[i]==='phone' &&
      (!p.online || p.mode==='paused' || p.mode==='setup'));
    if (lost!==missing) {
      missing=lost;
      setPause();
    }
  }

  get('pause').onclick=()=>{
    if (paused) lobby();
    else { pauseByHand=true; setPause(); }
  };
  get('action').onclick=()=>{ if(paused) {pauseByHand=false;setPause();} };
  get('back').onclick=lobby;
  get('sound').onclick=()=>{
    muted=!muted;
    engine?.mute(muted);
    get('sound').textContent=muted?'Sound off':'Sound on';
  };
  document.addEventListener('keydown',e=>{
    if (!running) return;
    if (!e.repeat && !paused && !e.ctrlKey && !e.metaKey && !e.altKey) {
      for (const i of [0,1]) {
        if (controllers[i]!=='keyboard') continue;
        const f = fighters[i];
        const index = e.code===cycleKeys[i] ? (f.powers.indexOf(f.power)+1)%f.powers.length
          : (i?['Digit8','Digit9','Digit0']:['Digit1','Digit2','Digit3']).indexOf(e.code);
        if (f.powers[index]) {
          e.preventDefault();
          selectPower(i,f.powers[index]);
          return;
        }
      }
    }
    if (e.code==='Escape' && !e.repeat) {
      pauseByHand=!pauseByHand;
      setPause();
      return;
    }
    if (keyboard.some(list=>list.includes(e.code))) {
      e.preventDefault();
      keys.add(e.code);
    }
  });
  document.addEventListener('keyup',e=>keys.delete(e.code));
  window.addEventListener('blur',()=>keys.clear());

  const stick = get('stick');
  const moveStick = e=>{
    const box=stick.getBoundingClientRect();
    const axis=v=>Math.max(-1,Math.min(1,v*2-1));
    pad.x=axis((e.clientX-box.x)/box.width);
    pad.y=axis((e.clientY-box.y)/box.height);
    stick.firstElementChild.style.translate=pad.x*85+'% '+pad.y*85+'%';
  };
  stick.onpointerdown=e=>{stick.setPointerCapture(e.pointerId);moveStick(e);};
  stick.onpointermove=e=>{if(stick.hasPointerCapture(e.pointerId))moveStick(e);};
  stick.onlostpointercapture=()=>{
    pad.x=pad.y=0;
    stick.firstElementChild.style.translate='0 0';
  };
  get('shoot').onpointerdown=e=>{
    e.target.setPointerCapture(e.pointerId);
    pad.fire=true;
  };
  get('shoot').onlostpointercapture=()=>{pad.fire=false;};
  get('super').onpointerdown=()=>{pad.power=true;};
  return {start, lobby, receive, connections, active:()=>running};
}
