// The war canoe: a single great trunk, burned and adzed out, painted along the
// sheer, with a carved stem, a mat sail and her paddlers. Same interface as the
// photo-scanned ships so the rest of the game need not care.
import { TransformNode, Vector3 } from '@babylonjs/core';
import { Kit } from './architecture.js';
import { createFlag } from './flags.js';
import { createCharacter } from './character.js';
import { SHIP_BY_ID } from '../sim/content.js';

const DARK = [0.42, 0.32, 0.24], WOOD = [1.15, 0.92, 0.7], INNER = [0.62, 0.48, 0.36], RED = [1.25, 0.34, 0.2], CREAM = [1.5, 1.36, 1.05], BLACK = [0.16, 0.14, 0.13];
const KEEL = -0.42;
let carved = null; // the trunk is only hollowed once; every canoe after it is a copy

export function buildCanoe(scene, { nation = 'Native', nameKey = 'a', quality = 'high', hero = false } = {}) {
  const cls = SHIP_BY_ID.get('war_canoe'), L = cls.length, root = new TransformNode(`ship_war_canoe_${nameKey}`, scene), body = new TransformNode(`shipBody_${nameKey}`, scene); body.parent = root; body.position.y = 0.14;
  const fresh = !carved, k = fresh ? new Kit() : carved.k, N = 28, M = 8;
  const half = (e) => 0.06 + 0.8 * (1 - e ** 2.8), sheer = (e) => 0.62 + 0.62 * e ** 3.2, keel = (e) => KEEL + 0.5 * e ** 5;
  const P = (i, j, s, t) => { const u = i / N * 2 - 1, e = Math.abs(u), a = j / M * Math.PI / 2, y0 = keel(e) + t, y1 = sheer(e); return [s * Math.max(0.01, half(e) - t) * Math.sin(a) ** 0.85, y0 + (y1 - y0) * (1 - Math.cos(a)) ** 0.9, u * (L / 2 - t * 3 * e)]; };
  const T = 0.07, seats = [-3.9, -3.0, -2.1, 2.7, 3.5, 4.2], floor = -0.16;
  if (fresh) {
  for (const s of [-1, 1]) for (let i = 0; i < N; i++) {
    for (let j = 0; j < M; j++) {
      const a = (j + 0.5) / M * Math.PI / 2, n = [s * Math.sin(a), -Math.cos(a), 0];
      k.poly('timber', [P(i, j, s, 0), P(i + 1, j, s, 0), P(i + 1, j + 1, s, 0), P(i, j + 1, s, 0)], n, j < M - 2 ? (j < M - 4 ? DARK : WOOD) : RED);
      k.poly('timber', [P(i, j, s, T), P(i + 1, j, s, T), P(i + 1, j + 1, s, T), P(i, j + 1, s, T)], n.map((v) => -v), INNER);
    }
    // Teeth of white shell paint along the red strake, and a black line beneath it.
    const p = P(i, M - 2, s, 0), q = P(i + 1, M - 2, s, 0), up = P(i, M, s, 0), uq = P(i + 1, M, s, 0), mid = (a, b, t) => a.map((v, n) => v + (b[n] - v) * t), out = (v) => [v[0] + s * 0.012, v[1], v[2]];
    k.poly('plaster', [out(mid(p, up, 0.12)), out(mid(q, uq, 0.12)), out(mid(mid(p, q, 0.5), mid(up, uq, 0.5), 0.78))], [s, 0, 0], CREAM);
    k.poly('timber', [out(mid(p, up, -0.02)), out(mid(q, uq, -0.02)), out(mid(q, uq, 0.09)), out(mid(p, up, 0.09))], [s, 0, 0], BLACK);
    k.poly('timber', [P(i, M, s, 0), P(i + 1, M, s, 0), P(i + 1, M, s, T), P(i, M, s, T)], [0, 1, 0], WOOD);
  }
  // Carved stem and stern posts: a beaked head with shell eyes, bound with cord.
  for (const f of [1, -1]) {
    const z = f * L / 2, h = f > 0 ? 1.15 : 0.7, y = sheer(1);
    k.beam('timber', [0, keel(1) + 0.02, z * 0.985], [0, y + 0.1, z * 1.012], 0.2, DARK); k.beam('timber', [0, y, z], [0, y + h * 0.62, z + f * 0.2], 0.19, RED); k.beam('timber', [0, y + h * 0.55, z + f * 0.17], [0, y + h, z + f * 0.02], 0.2, RED);
    if (f > 0) { k.beam('timber', [0, y + h * 0.95, z], [0, y + h * 0.86, z + 0.48], 0.13, BLACK); for (const s of [-1, 1]) { k.cyl('plaster', s * 0.1, y + h * 0.9, z + 0.06, 0.055, 0.055, 0.03, 9, CREAM); k.box('timber', s * 0.115, y + h * 0.915, z + 0.06, 0.02, 0.035, 0.035, BLACK); } }
    for (let i = 0; i < 4; i++) k.box('cloth', 0, y + 0.1 + i * 0.045, z + f * 0.03, 0.225, 0.026, 0.225, [0.85, 0.72, 0.45]);
    for (let i = 0; i < 6; i++) { const a = (i - 2.5) * 0.24; k.beam('cloth', [0, y + h, z], [Math.sin(a) * 0.42, y + h + Math.cos(a) * 0.42, z - f * 0.12], 0.035, i % 2 ? [0.9, 0.2, 0.12] : [0.15, 0.45, 0.5]); }
  }
  // Thwarts, bottom boards, and the war gear in the bilge.
  k.box('planks', 0, floor - 0.02, 0, 0.8, 0.04, 6.4, INNER);
  for (const z of [...seats, 1.95]) { const e = Math.abs(z) / (L / 2); k.box('planks', 0, 0.3, z, half(e) * 1.9, 0.05, 0.24, WOOD); }
  for (let i = 0; i < 5; i++) k.beam('timber', [0.42 + i * 0.03, floor + 0.06 + (i % 2) * 0.04, -1.9], [0.46 + i * 0.02, floor + 0.08, 1.7 + i * 0.06], 0.03, WOOD);
  k.cyl('thatch', -0.4, floor, -1.55, 0.2, 0.24, 0.34, 10, [0.8, 0.65, 0.42]); k.cyl('thatch', -0.42, floor, 1.45, 0.17, 0.2, 0.28, 10, [0.7, 0.5, 0.36]);
  k.beam('timber', [0, floor, 1.95], [0, 4.7, 1.85], 0.12, WOOD); for (const s of [-1, 1]) k.beam('cloth', [0, 4.4, 1.86], [s * 0.7, 0.62, 0.9], 0.016, [0.5, 0.42, 0.28]);
  }
  const hull = k.build(scene, body, `canoe_${nameKey}`);
  // Mat sail of plaited palm between two light yards.
  const sail = new TransformNode(`canoeSail_${nameKey}`, scene), sk = fresh ? new Kit() : carved.sk, U = 6; sail.parent = body; sail.position.set(0, 4.45, 1.9);
  const S = (i, j) => [(i / U - 0.5) * (2.7 - j / U * 0.3), -j / U * 2.75, 0.12 + 0.42 * Math.sin(Math.PI * i / U) * Math.sin(Math.PI * Math.min(1, j / U * 0.9 + 0.06))];
  if (fresh) for (let i = 0; i < U; i++) for (let j = 0; j < U; j++) for (const f of [1, -1]) sk.poly('thatch', [S(i, j), S(i + 1, j), S(i + 1, j + 1), S(i, j + 1)], [0, 0.1, f], (i + j) % 2 ? [2.1, 1.8, 1.3] : [1.8, 1.5, 1.05]);
  if (fresh) { sk.beam('timber', [-1.5, 0, 0.1], [1.5, 0, 0.1], 0.07, WOOD); sk.beam('timber', [-1.35, -2.75, 0.12], [1.35, -2.75, 0.12], 0.05, WOOD); carved = { k, sk }; } const mat = sk.build(scene, sail, `canoeSail_${nameKey}`);
  const flag = createFlag(scene, nation, { width: 0.9, height: 0.5 }); flag.parent = root; flag.position.set(0, sheer(1) + 1.05, -L / 2);
  // Paddlers, alternate sides.
  const crew = [], paddles = [], ashore = quality === 'low' ? [] : seats.map((z, i) => [z, i]), embark = ([z, i]) => {
    const s = i % 2 ? 1 : -1, w = half(Math.abs(z) / (L / 2));
    try { const c = createCharacter(scene, { kind: 'native', name: `${nameKey}_paddler${i}`, minimalGear: true }); c.setPosition(0, floor + 0.05, z); c.setRotation(0); c.root.parent = body; c.setBaseState?.('sit'); crew.push(c); } catch { return; }
    const pv = new TransformNode(`paddle_${nameKey}_${i}`, scene), pk = new Kit(); pv.parent = body; pv.position.set(s * (w + 0.02), 0.74, z + 0.42);
    pk.beam('timber', [0, 0.62, 0], [0, -0.85, 0], 0.04, WOOD); pk.box('timber', 0, -1.08, 0, 0.035, 0.55, 0.17, RED); pk.box('timber', 0, 0.64, 0, 0.05, 0.05, 0.16, WOOD); pk.build(scene, pv, 'paddle'); paddles.push([pv, s]);
  };
  if (hero) while (ashore.length) embark(ashore.shift());
  let set = 1, t = 0, furled = false;
  return {
    root, body, hull: hull[0], sails: mat, masts: [sail], flag, pennants: [], crew, cls, rig: cls.rig, hero, deckAt: () => floor, floorAt: () => floor, clearings: () => [[0, 0, floor]], dismasted: false,
    gunPorts: (side) => [[side * 0.8, 0.8, -1], [side * 0.8, 0.8, 1]],
    duelGround: () => ({ bad: 0, player: [0, floor, -1.15], enemy: [0, floor, 1.0], view: { side: -1, back: 2.3, out: 1.25, up: 2.25 } }),
    setSailDamage() {}, setDismasted(down) { sail.setEnabled(!down); this.dismasted = !!down; }, stow() { furled = true; set = 0.05; },
    setNation() {},
    update(dt, { sailState = 2, sinking = false, time = 0, windDir = 0, windSpeed = 12 } = {}) {
      if (ashore.length) embark(ashore.shift()); // strangers take their seats one a frame
      t += dt; if (sailState) furled = false; const want = furled || !sailState ? 0.05 : sailState === 1 ? 0.55 : 1; set += (want - set) * Math.min(1, dt * 1.4); sail.scaling.y = set;
      let rel = (windDir + Math.PI - root.rotation.y) % (Math.PI * 2); if (rel > Math.PI) rel -= Math.PI * 2; if (rel < -Math.PI) rel += Math.PI * 2; const brace = Math.max(-0.75, Math.min(0.75, rel * 0.5)); sail.rotation.y += (brace - sail.rotation.y) * Math.min(1, dt);
      flag.updateFlag(time, windDir + Math.PI, Math.min(1, windSpeed / 20));
      const pull = sailState ? 1 : 0.12; paddles.forEach(([p, s], i) => { const a = t * 2.5 + (i % 3) * 0.12, dig = Math.sin(a); p.rotation.x = dig * 0.55 * pull; p.rotation.z = s * (0.28 - Math.max(0, Math.cos(a)) * 0.35 * pull); p.position.y = 0.74 + Math.max(0, Math.cos(a)) * 0.2 * pull; });
      const near = (() => { const c = scene.activeCamera?.globalPosition; return !c || Vector3.DistanceSquared(c, root.position) < 90 * 90; })(); for (const c of crew) { if (near) c.update(dt, 0, 0); }
      if (sinking) root.position.y -= dt * 0.6;
    },
    dispose() { for (const c of crew) { try { c.dispose(); } catch { /* gone already */ } } root.dispose(false, false); },
  };
}
