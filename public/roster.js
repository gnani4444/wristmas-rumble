export const powers = {
  lightning: 'Lightning', teleport: 'Teleport',
  spud: 'Hot potato', knives: 'Knife toss', vortex: 'Vortex', frost: 'Frost bolt',
  spread: 'Triple shot', shield: 'Force field', dash: 'Rocket dash', nova: 'Starburst',
};
export const twists = {
  gravity: ['Gravity flip', 'Fall into the sky'],
  storm: ['Meteor shower', 'Dodge falling rocks'],
  bounce: ['Ricochet', 'Shots bounce off walls'],
  giant: ['Mega mode', 'Supersize the fighters'],
  wind: ['Gale force', 'Get blown across London'],
  ice: ['Black ice', 'Lose traction'],
};
export const roster = {
  volt: {name: 'Volt Regent', art:'volt', power:'lightning', powers:['lightning','teleport','shield']},
  pigeon: {name: 'Lord Peck', art:'pigeon', power:'knives',powers:['knives','spread','shield']},
  potato: {name: 'Spud Almighty', art:'potato', power:'spud',powers:['spud','dash','nova']},
  dragon: {name: 'King Cinder', art:'dragon', power:'vortex',powers:['vortex','frost','nova']},
};
export function original(id) {
  const preset = id === 1 ? roster.volt : roster.potato;
  return {...preset,powers:[...preset.powers]};
}

export function relayUrl(path) {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return protocol + '//' + location.host + path;
}

export function artUrl(fighter) {
  if (typeof fighter.image === 'string' && fighter.image.startsWith('data:image/png;base64,')) return fighter.image;
  if (fighter.art !== 'custom') return '/' + fighter.art + '.png';
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  const c = canvas.getContext('2d');
  const palette = ['transparent','#090e20','#fffae5','#ff455f','#ffce39','#389afa','#934d2d','#58db95','#9949e4','#ff82cd'];
  fighter.pixels.forEach((row,y) => [...row].forEach((p,x) => {
    c.fillStyle = palette[p];
    c.fillRect(x,y,1,1);
  }));
  return canvas.toDataURL();
}
