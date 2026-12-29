// Lanterns: an iron frame with four panes under a vented hood, hung from a wrought bracket on a post or a wall.
import { Kit } from './architecture.js';

const IRON = [1, 1, 1], POST = [0.95, 0.8, 0.66], FOOT = [0.8, 0.76, 0.7], TAU = Math.PI * 2;
const ring = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];

/** One lantern with the middle of its panes at (x, y, z). `panes` takes the glass, which is lit apart from the ironwork. */
export function lantern(k, panes, x, y, z, s = 1, drop = 0.1) {
  const lo = 0.075 * s, hi = 0.115 * s, h = 0.15 * s, C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  C.forEach(([a, b], i) => {
    const [c, d] = C[(i + 1) % 4];
    panes.poly('lamp', [[x + a * lo, y - h, z + b * lo], [x + c * lo, y - h, z + d * lo], [x + c * hi, y + h, z + d * hi], [x + a * hi, y + h, z + b * hi]], [(a + c) / 2, 0, (b + d) / 2]);
    k.beam('iron', [x + a * lo, y - h, z + b * lo], [x + a * hi, y + h, z + b * hi], 0.017 * s, IRON); // corner bars, and one across each pane
    k.beam('iron', [x + (a + c) / 2 * lo, y - h, z + (b + d) / 2 * lo], [x + (a + c) / 2 * hi, y + h, z + (b + d) / 2 * hi], 0.009 * s, IRON);
    const e = hi * 1.45, t = 0.04 * s, up = y + h + 0.13 * s; // hood, open under the cap so that the smoke gets out
    k.poly('iron', [[x + a * e, y + h, z + b * e], [x + c * e, y + h, z + d * e], [x + c * t, up, z + d * t], [x + a * t, up, z + b * t]], [(a + c) / 2, 0.8, (b + d) / 2], IRON);
    k.poly('iron', [[x + a * e, y + h, z + b * e], [x + c * e, y + h, z + d * e], [x, y + h + 0.01, z]], [0, -1, 0], IRON);
  });
  k.box('iron', x, y - h - 0.012 * s, z, lo * 2.35, 0.024 * s, lo * 2.35, IRON);
  k.cyl('iron', x, y - h - 0.07 * s, z, 0.008 * s, 0.022 * s, 0.05 * s, 6, IRON);
  k.cyl('iron', x, y + h + 0.12 * s, z, 0.045 * s, 0.045 * s, 0.05 * s, 8, IRON); k.cyl('iron', x, y + h + 0.17 * s, z, 0.065 * s, 0.012 * s, 0.045 * s, 8, IRON);
  k.beam('iron', [x, y + h + 0.2 * s, z], [x, y + h + 0.2 * s + drop, z], 0.014, IRON);
}

/** An arm from (0, y, 0) out along +z to `reach`, with a scroll beneath it. */
function bracket(k, y, reach) {
  k.beam('iron', [0, y, 0], [0, y, reach + 0.05], 0.032, IRON);
  let last = null; for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI / 2, p = [0, y - 0.42 * (1 - Math.sin(a)), reach * 0.8 * (1 - Math.cos(a))]; if (last) k.beam('iron', last, p, 0.022, IRON); last = p; }
  last = null; for (let i = 0; i <= 9; i++) { const [c, s] = ring(0.075 * (1 - i / 13), i / 9 * TAU * 0.85 + Math.PI / 2), p = [0, y - 0.095 + s, reach * 0.42 + c]; if (last) k.beam('iron', last, p, 0.015, IRON); last = p; }
}

/** A lamp on a post at the place the kit stands, leaning over +z. Returns nothing; the light hangs at LAMP.y, LAMP.reach out. */
export const LAMP = { y: 2.92, reach: 0.5, wall: 0.3 };
export function lampPost(k, panes, { foot = true } = {}) {
  if (foot) { k.box('ashlar', 0, 0.06, 0, 0.42, 0.3, 0.42, FOOT); k.cyl('iron', 0, 0.21, 0, 0.115, 0.1, 0.09, 8, IRON); }
  k.cyl('timber', 0, 0, 0, 0.085, 0.06, 3.5, 8, POST);
  for (const y of [2.94, 3.32]) k.cyl('iron', 0, y, 0, 0.078, 0.078, 0.05, 8, IRON);
  k.cyl('iron', 0, 3.5, 0, 0.085, 0.07, 0.035, 8, IRON); k.cyl('iron', 0, 3.535, 0, 0.045, 0.004, 0.13, 8, IRON);
  bracket(k, 3.36, LAMP.reach); lantern(k, panes, 0, LAMP.y, LAMP.reach, 1.15);
}

/** A lamp on a wall that faces +z; the kit stands at the lantern's own middle, `gap` in front of the wall. */
export function wallLamp(k, panes, gap = 0.2) {
  k.box('iron', 0, 0.36, -gap + 0.012, 0.07, 0.3, 0.024, IRON); k.beam('iron', [0, 0.42, -gap], [0, 0.42, 0.03], 0.024, IRON); k.beam('iron', [0, 0.27, -gap + 0.02], [0, 0.42, -0.03], 0.017, IRON);
  lantern(k, panes, 0, 0, 0, 0.95, 0.07);
}

/** Which way a street lamp leans: over the nearest street, or into the square. */
export function lampTurn(l, streets = [], square = { x: 0, z: 0 }) {
  let best = { d: 7, x: square.x || 0, z: square.z || 0 };
  for (const s of streets) {
    const ux = s.x1 - s.x0, uz = s.z1 - s.z0, t = Math.max(0, Math.min(1, ((l.x - s.x0) * ux + (l.z - s.z0) * uz) / (ux * ux + uz * uz || 1))), x = s.x0 + ux * t, z = s.z0 + uz * t, d = Math.hypot(l.x - x, l.z - z);
    if (d < best.d && d > 0.3) best = { d, x, z };
  }
  return Math.atan2(best.x - l.x, best.z - l.z);
}

/** Every lamp of a town in two or three meshes. `glass` is the town's own lantern glass; returns the lights' places. */
export function buildLamps(scene, parent, name, glass, { street = [], pier = [], walls = [] }, ground = 2.2) {
  const k = new Kit(), panes = new Kit(), at = [], stand = (x, y, z, turn) => { const q = turn / (Math.PI / 2); k.place(x, y, z, q); panes.place(x, y, z, q); };
  for (const l of street) { stand(l.x, ground, l.z, l.turn); lampPost(k, panes); at.push([l.x + Math.sin(l.turn) * LAMP.reach, ground + LAMP.y, l.z + Math.cos(l.turn) * LAMP.reach]); }
  for (const l of pier) { stand(l.x, l.y, l.z, l.turn); lampPost(k, panes, { foot: false }); at.push([l.x + Math.sin(l.turn) * LAMP.reach, l.y + LAMP.y, l.z + Math.cos(l.turn) * LAMP.reach]); }
  for (const l of walls) { stand(l.x, l.y, l.z, l.ry || 0); if (l.ry === undefined) lantern(k, panes, 0, 0, 0, 0.95); else wallLamp(k, panes); at.push([l.x, l.y, l.z]); }
  const meshes = [...k.build(scene, parent, `${name}_iron`)];
  for (const m of panes.build(scene, parent, `${name}_panes`)) { m.material = glass; m.useVertexColors = false; m.receiveShadows = false; meshes.push(m); }
  return { meshes, at };
}
