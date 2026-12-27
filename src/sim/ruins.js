// What guards a lost city: three gates across its avenue, each with a trap that
// can be seen, learned and beaten. Loose slabs that loose darts, a stone that
// swings across a doorway, and fire that breathes out of the floor in turn.
import { RNG } from '../core/rng.js';

export const GAP = 3.2; // half the width of every gate and passage
export const FLANK = 14.6; // the jungle closes in beyond this
export const ROOMS = [28, 23, 12.5]; // inside each gate, room by room
const TILE = 1.6, COLS = 4, ROWS = 4, PLATES_Z = 36.2; // first row's far edge
const FIRE = [19.2, 17.2, 15.2];

export function planRuin(city) {
  const r = new RNG(city.id, 'traps'), hard = city.danger || 3, slabs = [];
  let safe = r.int(0, COLS - 1);
  for (let row = 0; row < ROWS; row++) { // one sure way through: straight on, or a step aside along the same row
    const was = safe; if (row) safe = Math.max(0, Math.min(COLS - 1, safe + r.int(-1, 1)));
    for (let col = 0; col < COLS; col++) slabs.push({ row, col, x: (col - 1.5) * TILE, z: PLATES_Z - (row + 0.5) * TILE, trapped: col !== safe && col !== was && r.next() < (hard >= 4 ? 0.7 : 0.55) });
    if (!slabs.slice(-COLS).some((s) => s.trapped)) slabs[slabs.length - COLS + [0, 1, 2, 3].find((c) => c !== safe && c !== was)].trapped = true;
  }
  const stones = [{ z: 25.4, phase: 0, period: 2.9 }]; if (hard >= 4) stones.push({ z: 23.4, phase: 2.2, period: 2.5 });
  return { slabs, stones, fires: FIRE.map((z, i) => ({ z, phase: i * 0.38 })), walls: [
    ...[-1, 1].flatMap((e) => [{ x: e * 3.75, z: 33, w: 1.1, d: 6.6 }, { x: e * 9.6, z: 33.6, w: 11, d: 1.2 }, { x: e * 9, z: 24.4, w: 11.6, d: hard >= 4 ? 3.2 : 1.4 }, { x: e * 3.75, z: 17.2, w: 1.1, d: 6 }, { x: e * 9.6, z: 17.2, w: 11, d: 1.2 }]),
  ] };
}

const COURTS = [29, 20.8, 11]; // where the glyph stones stand, court by court
/** The order on the door leads inward: one of its glyphs in each court, so every gate has to be passed before the traps can be put to sleep. */
export function standGlyphs(all, door, seed = '') {
  const r = new RNG(`${seed}:${door.join()}`, 'glyphs'), rest = all.filter((g) => !door.includes(g));
  return COURTS.flatMap((z, i) => { const e = r.next() < 0.5 ? -1 : 1; return [[door[i], e], [rest.splice(r.int(0, rest.length - 1), 1)[0], -e]].map(([g, side]) => ({ g, x: side * 12.4, z, yaw: -side * Math.PI / 2 })); });
}

export class RuinTraps {
  constructor(city, { difficulty = 1 } = {}) { this.plan = planRuin(city); this.k = difficulty; this.t = 0; this.volleys = []; this.down = new Set(); this.hurt = 0; this.asleep = false; }
  /** Where a swinging stone hangs, across the gate. */
  swing(s) { return Math.sin((this.t / s.period) * Math.PI * 2 + s.phase) * 3; }
  /** 0 cold, 0 to 1 glowing before it breathes, 2 alight. */
  fire(f) { const c = (this.t / 3.4 + 1 - f.phase) % 1; return this.asleep ? 0 : c < 0.42 ? 2 : c > 0.8 ? (c - 0.8) / 0.2 : 0; }
  /** Advance the machinery against a walker. Returns what happened: clicks, volleys and blows. */
  update(dt, pos) {
    if (this.asleep) return []; const out = []; this.t += dt; this.hurt = Math.max(0, this.hurt - dt);
    const hit = (kind, dmg, say, push = null) => { if (this.hurt > 0) return; this.hurt = 0.9; out.push({ kind, hit: Math.max(1, Math.round(dmg * this.k)), say, push }); };
    for (const s of this.plan.slabs) {
      const on = Math.abs(pos.x - s.x) < TILE / 2 && Math.abs(pos.z - s.z) < TILE / 2, id = s.row * COLS + s.col;
      if (on && s.trapped && !this.down.has(id)) { this.volleys.push({ x: s.x, z: s.z, wait: 0.24, side: s.col < 2 ? -1 : 1 }); out.push({ kind: 'click', slab: id, z: s.z }); }
      if (on) this.down.add(id); else this.down.delete(id);
    }
    for (const v of this.volleys) if ((v.wait -= dt) <= 0) { v.gone = true; out.push({ kind: 'darts', z: v.z, side: v.side }); if (Math.abs(pos.z - v.z) < 1.05 && Math.abs(pos.x) < GAP + 0.3) hit('dart', 16, 'Darts out of the wall! Watch for the slabs that sit proud of the rest.'); }
    this.volleys = this.volleys.filter((v) => !v.gone);
    for (const s of this.plan.stones) if (Math.abs(pos.z - s.z) < 0.95 && Math.abs(pos.x - this.swing(s)) < 1.1) hit('stone', 24, 'The stone catches you and throws you back. Go when it has just swung past.', { x: pos.x, z: pos.z >= s.z ? s.z + 2 : s.z - 2 });
    for (const f of this.plan.fires) if (this.fire(f) === 2 && Math.abs(pos.z - f.z) < 0.6 && Math.abs(pos.x) < GAP + 0.3) hit('fire', 15, 'Fire out of the floor! The vents glow before they breathe.');
    return out;
  }
}
