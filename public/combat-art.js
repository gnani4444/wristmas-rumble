// Compact pixel sprites. Frames cycle through a flap and a kicking motion.
const ink = '#10142f', white = '#fffef3', frost = '#b9defa';
const crimson = '#ae2046', red = '#f53848', coral = '#ff9080';
const navy = '#1f429e', blue = '#237ff6', cyan = '#64dafe';
const brown = '#99402b', orange = '#f17b2b', gold = '#ffda56';

export function fighterSprite(art, frame = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 44;
  const ctx = canvas.getContext('2d');
  const kick = [0, 1, 2, 1, 0, -1, -2, -1][frame % 8];

  function box(x, y, w, h, colour) {
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, w, h);
  }

  function oval(x, y, w, h, colour) {
    for (let i = -h; i <= h; i++) {
      const r = Math.round(w * Math.sqrt(1 - (i / (h + .25)) ** 2));
      box(x - r, y + i, r * 2 + 1, 1, colour);
    }
  }

  function eye(x, y, dir) {
    oval(x, y, 3, 4, ink);
    oval(x, y, 2, 3, white);
    box(x, y - 1, 2, 3, ink);
    for (let i = -3; i <= 3; i++) box(x + i * dir, y - 3 + Math.floor(i / 2), 1, 2, ink);
  }

  function glove(x, y, shade, main, light) {
    oval(x, y, 5, 5, ink);
    oval(x, y, 4, 4, shade);
    oval(x, y - 1, 4, 3, main);
    box(x - 2, y - 3, 4, 1, light);
    box(x - 3, y - 2, 2, 1, white);
    box(x - 4, y + 1, 4, 2, shade);
    box(x - 5, y + 1, 3, 1, light);
  }

  function pigeon() {
    // Feet, far wing and tail feathers
    for (const dir of [-1, 1]) {
      const x = 21 + dir * 5, y = 37 - dir * kick;
      box(x - 1, y - 4, 4, 6, ink);
      box(x - 2, y, 8, 3, ink);
      box(x, y - 4, 2, 5, orange);
      box(x - 1, y + 1, 6, 1, gold);
    }
    oval(30, 24 + kick, 7, 6, ink);
    glove(35, 24 + kick, crimson, red, coral);
    for (let j = 0; j < 3; j++) {
      box(3 + j, 27 + j, 14, 5, ink);
      box(4 + j, 28 + j, 9, 2, '#6673a1');
    }
    oval(21, 27, 12, 10, ink);
    oval(21, 27, 11, 9, '#65779b');
    oval(23, 27, 9, 8, frost);
    oval(26, 27, 6, 6, white);
    // Iridescent neck and furious face
    oval(25, 16, 10, 10, ink);
    oval(25, 16, 9, 9, '#4b498c');
    oval(25, 15, 9, 8, '#3c938f');
    oval(25, 14, 9, 7, '#7792b5');
    box(18, 18, 4, 2, '#7efee0');
    box(21, 20, 6, 1, '#7efee0');
    eye(28, 15, 1);
    for (let j = 0; j < 7; j++) {
      box(33 + j, 16 + Math.floor(j / 3), 1, 6 - Math.floor(j / 2), ink);
      if (j < 6) box(33 + j, 17 + Math.floor(j / 3), 1, 4 - Math.floor(j / 2), j > 2 ? orange : gold);
    }
    box(33, 19, 6, 1, ink);
    // Red scarf, Santa cap
    oval(23, 23, 10, 3, ink);
    oval(23, 23, 9, 2, crimson);
    box(16, 22, 15, 2, red);
    box(21, 22, 6, 1, coral);
    for (let x = 2; x < 18; x++) {
      const y = 20 + Math.round(2 * Math.sin((x - frame * 2) * Math.PI / 8));
      box(x, y, 1, 6, ink);
      if (x > 2) box(x, y + 1, 1, 4, x % 7 < 2 ? white : red);
    }
    oval(21, 8, 11, 7, ink);
    oval(21, 8, 10, 6, crimson);
    oval(23, 7, 8, 5, red);
    box(21, 3, 5, 1, coral);
    oval(10, 11 + kick, 4, 4, ink);
    oval(10, 11 + kick, 3, 3, frost);
    oval(9, 10 + kick, 2, 2, white);
    box(15, 8, 20, 5, ink);
    box(16, 9, 18, 3, frost);
    box(17, 9, 16, 2, white);
    // Articulated near wing
    for (let i = 0; i < 3; i++) {
      const y = 28 + 2 * i + kick * 2;
      oval(10 + i * 2, y, 6, 2, ink);
      oval(10 + i * 2, y, 5, 1, '#a6bee7');
    }
    oval(15, 28 + kick, 6, 5, ink);
    oval(15, 28 + kick, 5, 4, '#6990bc');
    box(12, 26 + kick, 6, 2, frost);
    box(12, 30 + kick, 2, 2, '#414a77');
    box(16, 30 + kick, 2, 2, '#414a77');
  }

  function potato() {
    for (const dir of [-1, 1]) {
      const x = 22 + dir * 7, y = 36 + dir * kick;
      box(x - 3, y - 5, 6, 8, ink);
      oval(x + 1, y + 1, 5, 3, ink);
      oval(x + 1, y + 1, 4, 2, navy);
      box(x - 1, y, 6, 1, cyan);
    }
    glove(36, 21 + kick, navy, blue, cyan);
    // The baked potato has an uneven, gently sloping silhouette.
    for (let i = 0; i < 3; i++) {
      const c = [ink, brown, '#de8032'][i];
      oval(20, 22, 14 - i, 15 - i, c);
      oval(24, 16, 11 - i, 13 - i, c);
      oval(26, 25, 10 - i, 11 - i, c);
    }
    oval(24, 16, 9, 11, '#ffc654');
    oval(24, 23, 10, 9, '#ffc654');
    oval(18, 22, 7, 8, '#ffc654');
    oval(23, 9, 5, 3, '#ffe788');
    box(20, 7, 4, 1, white);
    for (const [x,y] of [[14,18],[17,20],[29,9],[25,7],[20,31],[29,29],[12,22],[32,24]]) {
      box(x, y, 2, 2, '#b95b28');
      box(x, y + 2, 2, 1, '#ffe68f');
    }
    eye(22, 20, 1);
    eye(30, 19, -1);
    box(24, 25, 7, 3, ink);
    box(26, 24, 4, 1, ink);
    box(25, 25, 4, 1, white);
    box(28, 27, 2, 1, red);
    // Flying headband and boxing gloves
    for (let i = 0; i < 11; i++) {
      const y = 12 - Math.round(i * (.48 + kick * .16));
      box(12 - i, y, 1, 6, ink);
      if (i < 10) box(12 - i, y + 1, 1, 3, blue);
    }
    for (let i = 0; i < 27; i++) {
      const y = 12 - Math.floor(i / 10);
      box(9 + i, y, 1, 6, ink);
      if (i && i < 26) {
        box(9 + i, y + 1, 1, 4, navy);
        box(9 + i, y + 1, 1, 3, blue);
        box(9 + i, y + 1, 1, 1, cyan);
      }
    }
    box(25, 12, 5, 1, white);
    box(27, 10, 1, 5, white);
    glove(10, 28 - kick, navy, blue, cyan);
  }

  if (art === 'potato') potato();
  else pigeon();
  return canvas;
}
