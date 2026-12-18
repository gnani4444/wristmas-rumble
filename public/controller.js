import { relativeTilt, steer } from './tilt.js';
import { roster, original, powers, artUrl, relayUrl } from './roster.js';
import { SiteSocket } from './site-transport.js';

const get = id => document.getElementById(id);
const pad = get('pad');
const puck = pad.querySelector('.puck');
const ticket = location.hash.slice(1);
const player = ticket[0];
const hosted = location.protocol === 'https:' && location.hostname.endsWith('.chatgpt.site');
const storageKey = 'wristmas-' + ticket;
let owner = Array.from(crypto.getRandomValues(new Uint8Array(16)),
  value => value.toString(16).padStart(2, '0')).join('');
try {
  owner = sessionStorage.getItem(storageKey) || owner;
  sessionStorage.setItem(storageKey, owner);
} catch { /* A private browser can still reconnect within this page. */ }

document.body.dataset.player = player;
get('number').textContent = player;
let socket;
let paired = false;
let finished = false;
let mode = 'setup';
let retryTimer;
let sample;
let centre;
let sensorTimer;
let pending;
let armed = false;
let flickSamples = [];
let x = 0;
let y = 0;
let padPointer = null;
let powerPointer = null;
let firePointer = null;
let fireTimer;
let active = false;
let designTimer;
let designRequestId;
let designPowers;
let portraitTimer;
let fighter;
let draft;
let draftPowerOrder = [];
let draftPowersChanged = false;
let savedFighter = false;
let offeredPicker = false;
let selectedPower;
let recognition;

const picker = get('fighter-picker');
const chooseButton = get('choose-fighter');
const fighterStorage = 'wristmas-fighter-' + player;
const artLabels = { volt: 'Volt Regent sprite', pigeon: 'Pigeon sprite', potato: 'Roast potato sprite', dragon: 'Dragon sprite', custom: 'Custom sprite' };
const powerDetails = {
  lightning: 'Lock on, then strike with lightning.',
  teleport: 'Blink behind your rival with a shockwave.',
  spread: 'Fire three shots in a fan.',
  shield: 'Block incoming shots.',
  dash: 'Surge forward to ram.',
  vortex: 'Pull rivals and bend shots.',
  frost: 'Hit to slow your rival.',
  nova: 'Blast rivals back and clear shots.',
  spud: 'Throw a heavy potato.',
  knives: 'Fling fast throwing knives.',
};

function powerIcon(power) {
  const icon = document.createElement('span');
  const graphic = document.createElement('img');
  icon.className = 'power-icon';
  icon.setAttribute('aria-hidden', 'true');
  graphic.alt = '';
  graphic.src = '/powers.svg#' + power;
  icon.append(graphic);
  return icon;
}

function validFighter(value) {
  return value && typeof value.name === 'string' && value.name.trim() &&
    typeof value.power === 'string' && Object.hasOwn(powers, value.power) &&
    typeof value.art === 'string' && (Object.hasOwn(roster, value.art) || (
      value.art === 'custom' && Array.isArray(value.pixels) && value.pixels.length === 16 &&
      value.pixels.every(row => typeof row === 'string' && /^[0-9]{16}$/.test(row))
    ));
}

try {
  fighter = JSON.parse(localStorage.getItem(fighterStorage));
  savedFighter = Boolean(validFighter(fighter));
} catch { /* Fighter selection still works without storage. */ }
fighter = normalizeFighter(savedFighter ? fighterPayload(fighter) : original(Number(player)));

function normalizeFighter(value) {
  const defaults = roster[value.art]?.powers ?? ['spread', 'shield'];
  const equipped = Array.isArray(value.powers) ? value.powers : [value.power];
  const choices = [...new Set(equipped.filter(power => typeof power === 'string' && Object.hasOwn(powers, power)))].slice(0, 3);
  for (const power of defaults) {
    if (choices.length < 2 && !choices.includes(power)) choices.push(power);
  }
  return { ...value, powers: choices, power: choices[0] };
}

function send(type, fields = {}) {
  if (paired && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type, ...fields }));
}

function fighterPayload(value) {
  const { name, art, power, powers, pixels, designId } = value;
  return { name, art, power, powers, pixels, designId };
}

function sendFighter() {
  send('choose', { fighter: fighterPayload(fighter) });
}

function portraitStatus(text = '') {
  const status = get('portrait-status');
  status.textContent = text;
  status.hidden = !text;
}

function preview() {
  const image = get('fighter-art');
  image.alt = artLabels[fighter.art];
  image.classList.toggle('tiny-sprite', fighter.art === 'custom' && !fighter.image);
  image.src = artUrl(fighter);
}

function receivePortrait({ designId, image }) {
  if (!designId || designId !== fighter.designId) return;
  clearTimeout(portraitTimer);
  fighter.rendering = false;
  if (typeof image !== 'string' || !image.startsWith('data:image/png;base64,')) {
    if (!fighter.image) portraitStatus('Pixel sprite ready.');
    return;
  }
  fighter.image = image;
  const art = get('fighter-art');
  const decoded = () => {
    if (fighter.designId !== designId || fighter.image !== image) return;
    const frame = get('fighter-frame');
    frame.classList.remove('portrait-reveal');
    void frame.offsetWidth;
    frame.classList.add('portrait-reveal');
    portraitStatus('Final art ready');
    const pickerThumb = get('sprite-options').querySelector('button[value="custom"] img');
    if (pickerThumb) {
      pickerThumb.classList.remove('tiny-sprite');
      pickerThumb.src = image;
    }
  };
  preview();
  art.decode().then(decoded, () => {
    if (fighter.designId !== designId || fighter.image !== image) return;
    delete fighter.image;
    preview();
    portraitStatus('Pixel sprite ready.');
  });
}

function renderFighter() {
  get('fighter-name').textContent = fighter.name;
  get('fighter-power').textContent = fighter.powers.map(power => powers[power]).join(' · ');
  preview();
  if (!fighter.powers.includes(selectedPower)) selectedPower = fighter.power;
  get('cast-options').replaceChildren(...fighter.powers.map(power => {
    const button = document.createElement('button');
    button.type = 'button';
    button.value = power;
    button.dataset.ability = power;
    button.append(powerIcon(power), powers[power]);
    button.setAttribute('aria-pressed', String(power === selectedPower));
    button.onclick = () => {
      disarm();
      selectedPower = power;
      send('select', { power: selectedPower });
      for (const choice of get('cast-options').children) {
        choice.setAttribute('aria-pressed', String(choice.value === selectedPower));
      }
    };
    return button;
  }));
}

function saveFighter(value) {
  if (fighter.art !== value.art) selectedPower = undefined;
  const sameDesign = value.designId && value.designId === fighter.designId;
  if (!sameDesign) {
    clearTimeout(portraitTimer);
    portraitStatus();
  }
  fighter = normalizeFighter(sameDesign ? { ...fighter, ...value } : value);
  savedFighter = true;
  try { localStorage.setItem(fighterStorage, JSON.stringify(fighterPayload(fighter))); }
  catch { /* The current session keeps the selection. */ }
  renderFighter();
}

function updatePicker() {
  chooseButton.disabled = !paired || active;
  chooseButton.textContent = active ? 'Round in play' : 'Choose fighter';
  if (chooseButton.disabled && picker.open) picker.close();
}

function finishDesign(note = '') {
  clearTimeout(designTimer);
  designTimer = undefined;
  designRequestId = undefined;
  designPowers = undefined;
  get('design-fighter').disabled = false;
  get('voice-fighter').disabled = false;
  get('design-description').disabled = false;
  get('crafting-scene').hidden = true;
  get('use-fighter').disabled = false;
  get('design-status').textContent = note;
}

function updateVitals(message) {
  if (!active) return;
  const { hp, charge } = message;
  if (Number.isFinite(hp)) get('health-meter').value = hp;
  if (Number.isFinite(charge)) get('power-meter').value = charge;
  get('vitals').hidden = false;
}

function signal(text) {
  get('signal').textContent = text;
  get('signal').classList.toggle('live', paired);
}

function connect() {
  if (finished) return;
  clearTimeout(retryTimer);
  socket = hosted || new URLSearchParams(location.search).get('room') === '1'
    ? new SiteSocket('phone', ticket.slice(2))
    : new WebSocket(relayUrl('/input'));
  socket.onopen = () => socket.send(JSON.stringify({ ticket, owner }));
  socket.onmessage = event => {
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (!message || typeof message.type !== 'string' || (!paired && message.type !== 'paired')) return;
    switch (message.type) {
      case 'paired':
        if (message.id !== Number(player)) return;
        paired = true;
        signal('Connected');
        get('leave').hidden = get('fighter-row').hidden = false;
        renderFighter();
        updatePicker();
        if (savedFighter) sendFighter();
        setMode(mode);
        break;
      case 'fight':
        if (typeof message.active !== 'boolean') return;
        active = message.active;
        if (!active) get('vitals').hidden = true;
        updatePicker();
        if (!active && paired && !savedFighter && !offeredPicker) openPicker();
        break;
      case 'vitals':
        updateVitals(message);
        break;
      case 'designed':
        if (!designRequestId || message.requestId !== designRequestId) break;
        if (!validFighter(message.fighter)) {
          finishDesign('Codex returned an unusable fighter. Try again.');
          break;
        }
        if (designPowers?.length) {
          const generated = normalizeFighter(message.fighter);
          const extra = generated.powers.find(power => !designPowers.includes(power));
          const equipped = designPowers.length === 1 && extra ? [...designPowers, extra] : designPowers;
          saveFighter({ ...generated, powers: equipped });
        } else {
          saveFighter(message.fighter);
        }
        if (!active) sendFighter();
        if (fighter.live === false) portraitStatus('Pixel fighter ready. Live artist offline.');
        if (fighter.rendering && fighter.designId) {
          const designId = fighter.designId;
          clearTimeout(portraitTimer);
          portraitStatus('Drawing final art… You can fight now.');
          portraitTimer = setTimeout(() => {
            if (fighter.designId === designId) portraitStatus('Pixel sprite ready. Final art is taking longer.');
          }, 90000);
        }
        get('design-description').value = '';
        finishDesign();
        if (picker.open) picker.close();
        break;
      case 'designError':
        if (!designRequestId || message.requestId !== designRequestId) break;
        finishDesign(typeof message.note === 'string' && message.note ? message.note : 'Codex is busy. Try again.');
        break;
      case 'portrait':
        if (message.id === Number(player)) receivePortrait(message);
        break;
    }
  };
  socket.onclose = event => {
    paired = false;
    updatePicker();
    disarm();
    stopFire();
    if ([4001, 4002, 4003].includes(event.code)) {
      finished = true;
      stopSensor();
      finishDesign();
      clearTimeout(portraitTimer);
      signal('Disconnected');
      get('setup').hidden = get('controls').hidden = get('leave').hidden = true;
      get('fighter-row').hidden = get('vitals').hidden = true;
      get('hint').textContent = event.code === 4003
        ? 'This player is taken. Scan the other code.'
        : 'Scan a new code on the arena to play again.';
      get('readout').textContent = 'Wristmas Rumble';
      return;
    }
    signal('Reconnecting');
    retryTimer = setTimeout(connect, 1100);
  };
}

function move(dx, dy) {
  x = dx;
  y = dy;
  puck.style.left = 50 + x * 40 + '%';
  puck.style.top = 50 + y * 40 + '%';
}

function help() {
  if (mode === 'setup') return 'Hold your phone in portrait, screen tilted slightly up. Keep it still as you enable motion.';
  if (mode === 'touch') return 'Drag the dot to steer. Hold Fire or tap Power.';
  return armed ? 'Flick the top edge up to cast.' : 'Tilt to steer. Hold Power and flick up to cast.';
}

function setMode(next, note = '') {
  mode = next;
  disarm();
  stopFire();
  padPointer = null;
  move(0, 0);
  get('controls').hidden = mode === 'setup';
  get('setup').hidden = mode !== 'setup';
  get('centre').hidden = mode !== 'motion';
  get('switch').textContent = mode === 'motion' ? 'Use touch' : 'Try motion';
  get('hint').textContent = note || help();
  get('readout').textContent = mode === 'touch' ? 'Touch' : mode === 'motion' ? 'Centred' : 'Wristmas Rumble';
  send('mode', { mode: document.hidden ? 'paused' : mode });
}

function stopSensor() {
  clearTimeout(sensorTimer);
  window.removeEventListener('deviceorientation', onSensor);
  pending = null;
  get('enable').disabled = false;
  sample = null;
}

function touch(note) {
  stopSensor();
  setMode('touch', note);
}

function calibrate() {
  if (!sample) return;
  centre = sample;
  setMode('motion');
}

function onSensor({ beta, gamma }) {
  if (document.hidden || !Number.isFinite(beta) || !Number.isFinite(gamma)) return;
  sample = { beta, gamma };
  if (pending) {
    clearTimeout(sensorTimer);
    pending = null;
    get('enable').disabled = false;
    calibrate();
  }
  if (mode !== 'motion' || picker.open) return;
  const { right, up } = relativeTilt(sample, centre);
  get('readout').textContent = 'X ' + Math.round(right) + '°   Y ' + Math.round(up) + '°';
  if (armed) {
    const now = performance.now();
    flickSamples = flickSamples.filter(point => now - point.time <= 250);
    if (flickSamples.some(point => up - point.up >= 15)) {
      cast();
      disarm();
    } else {
      flickSamples.push({ up, time: now });
    }
    return;
  }
  const dx = steer(right);
  const dy = -steer(up);
  move(dx ? x + (dx - x) * 0.4 : 0, dy ? y + (dy - y) * 0.4 : 0);
}

async function enableMotion() {
  if (pending) return;
  const Device = window.DeviceOrientationEvent;
  if (!window.isSecureContext || !Device) return touch('Motion unavailable. Drag the dot to steer.');
  get('enable').disabled = true;
  const attempt = { listening: false };
  pending = attempt;
  let note = '';
  try {
    if (typeof Device.requestPermission === 'function' && await Device.requestPermission() !== 'granted') {
      note = 'Motion access denied. Drag the dot to steer.';
    }
  } catch {
    note = 'Couldn’t access motion. Drag the dot to steer.';
  }
  if (pending !== attempt) return;
  if (note) return touch(note);
  attempt.listening = true;
  get('hint').textContent = 'Hold still to set the centre…';
  window.addEventListener('deviceorientation', onSensor);
  waitForSensor();
}

function waitForSensor() {
  clearTimeout(sensorTimer);
  if (pending?.listening && !document.hidden) {
    sensorTimer = setTimeout(() => touch('No sensor readings. Drag the dot or try motion again.'), 2800);
  }
}

function drag(event) {
  if (event.pointerId !== padPointer || mode !== 'touch') return;
  const box = pad.getBoundingClientRect();
  const axis = position => Math.min(1, Math.max(-1, (position - 0.5) / 0.4));
  move(axis((event.clientX - box.left) / box.width), axis((event.clientY - box.top) / box.height));
}

pad.onpointerdown = event => {
  if (mode !== 'touch' || padPointer !== null || event.button !== 0) return;
  padPointer = event.pointerId;
  pad.setPointerCapture(padPointer);
  drag(event);
};
pad.onpointermove = drag;
pad.onpointerup = pad.onpointercancel = pad.onlostpointercapture = event => {
  if (event.pointerId !== padPointer) return;
  padPointer = null;
  move(0, 0);
};

function pulse(type) {
  if (!paired || document.hidden || picker.open) return;
  send(type, type === 'power' ? { power: selectedPower } : {});
  puck.animate([{ transform: 'scale(1)' }, { transform: type === 'power' ? 'scale(2)' : 'scale(1.4)' },
    { transform: 'scale(1)' }], 320);
}

function cast() {
  pulse('power');
}

function disarm() {
  if (!armed) return;
  armed = false;
  powerPointer = null;
  flickSamples = [];
  get('power').classList.remove('armed');
  get('power').textContent = 'Power';
  if (!finished) get('hint').textContent = help();
}

get('power').onpointerdown = event => {
  if (mode !== 'motion' || !paired || document.hidden || armed || event.button !== 0) return;
  event.currentTarget.setPointerCapture(event.pointerId);
  powerPointer = event.pointerId;
  armed = true;
  flickSamples = [{ time: performance.now(), up: relativeTilt(sample, centre).up }];
  move(0, 0);
  get('power').classList.add('armed');
  get('power').textContent = 'Flick up';
  get('hint').textContent = help();
};
get('power').onpointerup = get('power').onpointercancel = get('power').onlostpointercapture = event => {
  if (event.pointerId === powerPointer) disarm();
};
get('power').onclick = event => {
  if (mode === 'touch' || event.detail === 0) cast();
};

function stopFire() {
  clearInterval(fireTimer);
  firePointer = null;
}

const fire = get('fire');
fire.onpointerdown = event => {
  if (event.button !== 0 || firePointer !== null || !paired || document.hidden) return;
  firePointer = event.pointerId;
  fire.setPointerCapture(firePointer);
  pulse('fire');
  fireTimer = setInterval(() => send('fire'), 250);
};
fire.onpointerup = fire.onpointercancel = fire.onlostpointercapture = event => {
  if (event.pointerId === firePointer) stopFire();
};
fire.onclick = event => {
  if (event.detail === 0) pulse('fire');
};
get('enable').onclick = enableMotion;
get('touch').onclick = () => touch();
get('switch').onclick = () => mode === 'motion' ? touch() : enableMotion();
get('centre').onclick = calibrate;
get('leave').onclick = () => send('leave');

function setDraft(value, keepPowers = false) {
  draft = normalizeFighter(fighterPayload(value));
  if (!keepPowers) {
    draftPowerOrder = [...draft.powers];
    draftPowersChanged = false;
  }
  get('name-input').value = draft.name;
  for (const input of get('power-options').querySelectorAll('input')) {
    input.checked = draftPowerOrder.includes(input.value);
  }
  updatePowerStatus();
  for (const button of get('sprite-options').children) {
    button.setAttribute('aria-pressed', String(button.value === draft.art));
  }
}

function updatePowerStatus(note = '') {
  const status = get('power-status');
  status.textContent = note || `${draftPowerOrder.length} equipped · Tap to add or remove`;
}

for (const [value, label] of Object.entries(powers)) {
  const option = document.createElement('label');
  const input = document.createElement('input');
  const name = document.createElement('strong');
  const description = document.createElement('span');
  option.dataset.ability = value;
  input.type = 'checkbox';
  input.value = value;
  input.onchange = () => {
    draftPowersChanged = true;
    if (!input.checked) {
      draftPowerOrder = draftPowerOrder.filter(power => power !== value);
      updatePowerStatus();
      return;
    }
    let replaced;
    if (draftPowerOrder.length === 3) {
      replaced = draftPowerOrder.pop();
      get('power-options').querySelector(`input[value="${replaced}"]`).checked = false;
    }
    draftPowerOrder.push(value);
    updatePowerStatus(replaced ? `${powers[value]} replaced ${powers[replaced]}` : '');
  };
  name.textContent = label;
  description.className = 'power-description';
  description.textContent = powerDetails[value] ?? '';
  option.append(input, powerIcon(value), name, description);
  get('power-options').append(option);
}

function openPicker() {
  if (chooseButton.disabled || picker.open) return;
  offeredPicker = true;
  const choices = Object.values(roster);
  if (fighter.art === 'custom') choices.push(fighter);
  get('sprite-options').replaceChildren(...choices.map(value => {
    const button = document.createElement('button');
    const image = new Image(55, 55);
    button.type = 'button';
    button.value = value.art;
    image.alt = '';
    image.classList.toggle('tiny-sprite', value.art === 'custom' && !value.image);
    image.src = artUrl(value);
    if (value.art === 'volt') {
      const portrait = document.createElement('span');
      portrait.className = 'volt-art';
      portrait.append(image);
      const details = document.createElement('span');
      const title = document.createElement('strong');
      const loadout = document.createElement('small');
      title.textContent = value.name;
      loadout.textContent = value.powers.map(id => powers[id]).join(' · ');
      details.append(title, loadout);
      button.append(portrait, details);
    } else {
      button.append(image, value.name);
    }
    button.onclick = () => {
      if (value.art === 'volt') {
        setDraft(value);
        updatePowerStatus('Volt Regent’s recommended powers equipped.');
      } else if (draft.art !== value.art) {
        setDraft(value.art === fighter.art ? fighter : value, draftPowersChanged);
      }
    };
    return button;
  }));
  setDraft(fighter);
  padPointer = null;
  move(0, 0);
  send('move', { x, y });
  disarm();
  stopFire();
  picker.showModal();
}

chooseButton.onclick = openPicker;
get('close-picker').onclick = () => picker.close();
picker.onclose = () => {
  recognition?.abort();
  get('sprite-options').replaceChildren();
  draft = null;
};
get('fighter-form').onsubmit = event => {
  event.preventDefault();
  if (chooseButton.disabled || designTimer) return;
  const checked = draftPowerOrder;
  if (checked.length < 2 || checked.length > 3) {
    updatePowerStatus('Choose two or three powers.');
    return;
  }
  const equipped = checked.includes(draft.power) ? [draft.power, ...checked.filter(power => power !== draft.power)] : checked;
  if (draft.art === 'volt' && equipped.join() === roster.volt.powers.join()) selectedPower = 'lightning';
  saveFighter({ ...draft, name: get('name-input').value.trim() || draft.name, powers: equipped });
  sendFighter();
  picker.close();
};

get('design-form').onsubmit = event => {
  event.preventDefault();
  generateFighter();
};

function generateFighter() {
  const description = get('design-description').value.trim();
  if (chooseButton.disabled || designTimer) return;
  if (!description) {
    get('design-status').textContent = 'Speak or type a fighter idea first.';
    return;
  }
  const name = description.toLowerCase().replace(/[^a-z]/g, '');
  if (roster.volt && (name === 'voltregent' || name === 'volt')) {
    selectedPower = 'lightning';
    saveFighter(roster.volt);
    sendFighter();
    get('design-description').value = '';
    picker.close();
    return;
  }
  get('design-fighter').disabled = true;
  get('voice-fighter').disabled = true;
  get('design-description').disabled = true;
  get('crafting-scene').hidden = false;
  get('use-fighter').disabled = true;
  get('design-status').textContent = '';
  designTimer = setTimeout(() => finishDesign('Codex is taking too long. Choose a fighter or try again.'), 23000);
  designRequestId = Date.now().toString(36);
  designPowers = draftPowersChanged ? [...draftPowerOrder] : undefined;
  send('design', { description, requestId: designRequestId, powers: designPowers });
}

get('voice-fighter').onclick = () => {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (recognition) return;
  if (!SpeechRecognition) {
    get('design-description').focus();
    get('design-status').textContent = 'Use your keyboard’s microphone or type your fighter idea.';
    return;
  }
  recognition = new SpeechRecognition();
  recognition.lang = document.documentElement.lang || 'en-GB';
  recognition.onresult = event => {
    const result = event.results[event.resultIndex];
    if (!result?.isFinal || !picker.open) return;
    get('design-description').value = result[0].transcript.trim().slice(0, 80);
    generateFighter();
  };
  recognition.onerror = event => {
    if (event.error !== 'aborted') get('design-status').textContent = 'Voice input was unavailable. Type or dictate your idea.';
  };
  recognition.onend = () => {
    recognition = undefined;
    if (get('design-status').textContent === 'Listening…') get('design-status').textContent = 'Speak again or type your idea.';
  };
  try {
    recognition.start();
    get('design-status').textContent = 'Listening…';
  } catch {
    recognition = undefined;
    get('design-status').textContent = 'Voice input was unavailable. Type or dictate your idea.';
  }
};

document.addEventListener('visibilitychange', () => {
  padPointer = null;
  move(0, 0);
  disarm();
  stopFire();
  waitForSensor();
  send('mode', { mode: document.hidden ? 'paused' : mode });
  if (!document.hidden && socket.readyState === WebSocket.CLOSED) connect();
});
window.addEventListener('pagehide', () => socket.close());
window.addEventListener('pageshow', event => {
  if (event.persisted && socket.readyState === WebSocket.CLOSED) connect();
});
setInterval(() => {
  if (paired && !document.hidden && mode !== 'setup' && socket.bufferedAmount < 2048) {
    send('move', { x, y });
  }
}, 1000 / 30);
connect();
