import { roster, powers, artUrl, original } from './roster.js';
import { createCombat } from './combat.js';

const tips = {
  lightning: 'Lock onto your rival, then call down a lightning strike.',
  teleport: 'Blink behind your rival and disrupt them with a shockwave.',
  spud: 'Lob a potato. It bounces twice, then explodes.',
  knives: 'Throw five spinning knives in quick succession.',
  vortex: 'Pull your rival in and bend shots before the blast.',
  frost: 'Freeze your rival briefly, then slow their escape.',
  spread: 'Fire three snowballs in a wide fan.',
  shield: 'Block all damage for two seconds.',
  dash: 'Charge through shots and slam into your rival.',
  nova: 'Clear incoming shots and knock your rival back.',
};

let dismiss;

export function openLoadout(index, fighter, onSave) {
  dismiss?.();
  const presets = Object.values(roster);
  if (fighter?.art === 'custom') presets.push(fighter);
  const player = index + 1;
  let selected = presets.find(f=>f.art===fighter?.art) || original(player);
  let kit = [...new Set(fighter?.powers?.filter(id=>Object.hasOwn(powers,id)))].slice(0,3);
  if (kit.length<2) kit = [...selected.powers];
  let demo = kit[0];
  const dialog = document.createElement('dialog');
  dialog.className = 'loadout';
  dialog.dataset.player = player;
  dialog.dataset.custom = String(fighter?.art === 'custom');
  dialog.setAttribute('aria-labelledby','loadout-title');
  dialog.innerHTML = `
    <header>
      <span class="lo-player">P${player}</span>
      <h2 id="loadout-title">Choose your fighter</h2>
      <button class="lo-close" aria-label="Cancel changes">×</button>
    </header>
    <div class="lo-body">
      <div class="lo-fighters" role="group" aria-label="Fighter"></div>
      <div class="lo-panel">
        <section class="lo-preview">
          <div class="lo-sky">
            <canvas aria-label="Power demonstration" role="img"></canvas>
            <button class="lo-replay" aria-label="Replay power">↻ Replay</button>
          </div>
          <div class="lo-about" aria-live="polite"><strong></strong><p></p></div>
        </section>
        <section class="lo-kit">
          <h3>Pick 2 or 3 powers <output></output></h3>
          <div class="lo-powers" role="group" aria-label="Powers"></div>
          <p class="lo-help" aria-live="polite"></p>
        </section>
      </div>
    </div>
    <footer>
      <div class="lo-slots" aria-label="Equipped powers"></div>
      <button class="lo-save">Save fighter</button>
    </footer>`;
  const get = selector=>dialog.querySelector(selector);
  const canvas = get('canvas');
  const save = get('.lo-save');
  const images = new Map();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let engine, animation, replay, ticket = 0;

  function stop() {
    ++ticket;
    cancelAnimationFrame(animation);
    clearTimeout(replay);
    engine?.destroy();
    engine = null;
  }

  function play() {
    stop();
    const generation = ticket;
    const rival = selected.art==='pigeon' ? roster.potato : roster.pigeon;
    const fighters = [selected,rival].map(f=>({...f,image:images.get(f.art)}));
    if (index===1) fighters.reverse();
    engine = createCombat(canvas,fighters);
    engine.mute(true);
    let previous = performance.now(), elapsed = 0, cast = false;
    const end = ['vortex','lightning'].includes(demo) ? 2.33 : 1.86;
    function run(dt) {
      elapsed += dt;
      const trigger = !cast;
      const input = [{y:-.22,power:trigger,ability:demo},
        {y:-.22,fire:trigger && ['vortex','shield','dash','nova'].includes(demo)}];
      if (index===1) input.reverse();
      engine.step(dt,input);
      cast ||= trigger;
    }
    function frame(now) {
      if (!dialog.open || generation!==ticket) return;
      run(Math.min(.05,Math.max(0,(now-previous)/1000))*.72);
      previous = now;
      if (elapsed<end) animation = requestAnimationFrame(frame);
      else replay = setTimeout(()=>{
        if (dialog.open && generation===ticket) play();
      },700);
    }
    if (reduced.matches) {
      const point = {dash:.12,vortex:.62,lightning:.58,teleport:.24}[demo] ?? .23;
      for (let i=0;i<4;i++) run(point/4);
    } else {
      run(demo==='dash' ? .04 : .105);
      animation = requestAnimationFrame(frame);
    }
  }

  function button(parent, name, src, action) {
    const b = document.createElement('button');
    const img = new Image();
    img.alt = '';
    img.src = src;
    const label = document.createElement('span');
    label.textContent = name;
    b.append(img,label);
    b.onclick = action;
    get(parent).append(b);
    return b;
  }

  const portraits = presets.map(f=>{
    const b = button('.lo-fighters',f.name,artUrl(f),()=>{
      if (selected!==f || f.art==='volt') {
        selected = f;
        kit = [...f.powers];
        demo = kit[0];
      }
      update();
    });
    const image = b.firstChild;
    image.classList.toggle('tiny-sprite', f.art==='custom' && !f.image);
    images.set(f.art,image);
    b.value = f.art;
    if (f.art==='volt') {
      const picture = document.createElement('span');
      picture.className = 'lo-volt-art';
      b.prepend(picture);
      picture.append(image);
      const label = b.lastChild;
      const starter = document.createElement('small');
      starter.textContent = f.powers.map(id=>powers[id]).join(' · ');
      label.append(starter);
    }
    return b;
  });
  const cards = Object.entries(powers).map(([id,name])=>{
    const b = button('.lo-powers',name,'/powers.svg#'+id,()=>{
      demo = id;
      if (kit.includes(id)) kit = kit.filter(p=>p!==id);
      else if (kit.length===3) kit[2] = id;
      else kit.push(id);
      update();
    });
    b.dataset.id = id;
    b.setAttribute('aria-description',tips[id]);
    return b;
  });

  function update() {
    portraits.forEach((b,i)=>b.setAttribute('aria-pressed',String(presets[i]===selected)));
    for (const b of cards) {
      const slot = kit.indexOf(b.dataset.id);
      b.setAttribute('aria-pressed',String(slot>=0));
      b.dataset.slot = slot<0 ? '+' : slot+1;
    }
    get('.lo-about strong').textContent = powers[demo];
    get('.lo-about p').textContent = tips[demo];
    get('output').textContent = kit.length+' / 3';
    get('.lo-help').textContent = kit.length===3
      ? 'A new pick replaces slot 3. Tap a number to remove it.'
      : kit.length<2 ? 'Pick at least two powers to save.' : 'Add a third power or save your fighter.';
    const slots = get('.lo-slots');
    slots.replaceChildren();
    for (let i=0;i<3;i++) {
      const tile = document.createElement('span');
      if (kit[i]) {
        const icon = new Image();
        icon.alt = powers[kit[i]];
        icon.src = '/powers.svg#'+kit[i];
        tile.append(icon);
      } else tile.textContent = '+';
      slots.append(tile);
    }
    save.disabled = kit.length<2;
    play();
  }

  function close() {
    stop();
    if (dialog.open) dialog.close();
    dialog.remove();
    if (dismiss===close) dismiss = undefined;
  }
  dismiss = close;
  get('.lo-replay').onclick = play;
  get('.lo-close').onclick = close;
  dialog.oncancel = close;
  dialog.onclose = close;
  dialog.onclick = event=>{
    if (event.target!==dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX<rect.left || event.clientX>rect.right ||
        event.clientY<rect.top || event.clientY>rect.bottom) close();
  };
  save.onclick = ()=>{
    if (kit.length<2) return;
    close();
    onSave({...selected,power:kit[0],powers:[...kit]});
  };
  document.body.append(dialog);
  dialog.showModal();
  update();
}
