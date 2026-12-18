const radians = Math.PI / 180;
const clamp = n => Math.max(-1, Math.min(1, n));

// Project the world vertical onto the phone axes. This stays continuous when
// the browser changes the Euler angle representation near a vertical phone.
function vertical({ beta, gamma }) {
  const pitch = beta * radians;
  const roll = gamma * radians;
  return [Math.sin(roll) * Math.cos(pitch), Math.sin(pitch), Math.cos(roll) * Math.cos(pitch)];
}

export function relativeTilt(sample, centre) {
  const [x, y, z] = vertical(sample);
  const [cx, cy, cz] = vertical(centre);
  const horizontal = Math.hypot(cy, cz) || 1;
  const flat = (cy * y + cz * z) / horizontal;
  return {
    right: Math.asin(clamp(horizontal * x - cx * flat)) / radians,
    up: Math.asin(clamp((cz * y - cy * z) / horizontal)) / radians,
  };
}

// Five degrees of quiet space for hand tremor, full travel at 25 degrees.
export function steer(degrees) {
  return Math.sign(degrees) * Math.min(1, Math.max(0, (Math.abs(degrees) - 5) / 20));
}
