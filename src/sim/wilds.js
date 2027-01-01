// What lives beyond the towns, and what it does about a captain walking through.
import { clamp } from '../core/rng.js';

/** Which country a place is in, by where it lies. */
export function country(lat, lon) {
  if (lat > 24.4 && lon < -79.6) return 'florida';
  if (lon < -86.5 || lat < 11.9) return 'main';
  if (lon > -65) return 'lesser';
  if (lat < 12.6) return 'dry'; // Cura\u00e7ao and its neighbours
  return lat > 23.6 ? 'cays' : 'greater';
}

// kind: how many, in how many parties. `shore` keeps to the tide line, `wood` to the trees' edge.
export const LIFE = {
  main: { deer: [3, 1], tapir: [2, 1], agouti: [3, 2], coati: [5, 1], monkey: [4, 1], iguana: [1, 3], crocodile: [1, 2], turtle: [1, 1], egret: [5, 1], ibis: [7, 1], crab: [3, 3], macaw: [2, 2], parrots: 2 },
  florida: { deer: [4, 2], pig: [4, 1], crocodile: [1, 3], egret: [6, 2], turtle: [1, 2], crab: [3, 3], gull: [6, 1], pelican: [3, 1], parrots: 1 },
  greater: { pig: [5, 2], cow: [4, 1], iguana: [1, 4], crocodile: [1, 2], egret: [4, 1], flamingo: [8, 1], turtle: [1, 2], crab: [3, 4], gull: [5, 1], parrots: 2 },
  lesser: { goat: [5, 2], agouti: [3, 2], iguana: [1, 4], turtle: [1, 3], crab: [4, 4], gull: [6, 1], pelican: [3, 1], seal: [4, 1], parrots: 1 },
  cays: { seal: [6, 1], iguana: [2, 4], pig: [3, 1], turtle: [1, 4], crab: [4, 4], gull: [8, 1], flamingo: [9, 1], pelican: [3, 1], parrots: 0 },
  dry: { goat: [6, 2], donkey: [3, 1], iguana: [2, 5], flamingo: [10, 1], crab: [3, 3], gull: [6, 1], pelican: [4, 1], seal: [3, 1], parrots: 1 },
  ruin: { coati: [6, 1], agouti: [2, 3], monkey: [4, 2], iguana: [1, 6], deer: [2, 1], tapir: [1, 1], macaw: [2, 3], parrots: 3 },
};

// notice: how far off it lifts its head. shy: how near before it goes. Speeds in m/s.
export const WAYS = {
  deer: { notice: 24, shy: 13, walk: 0.8, run: 9, range: 9, feed: 0.6, size: 0.55 }, tapir: { notice: 15, shy: 9, walk: 0.7, run: 5.5, range: 9, feed: 0.55, size: 0.7 },
  pig: { notice: 14, shy: 8, walk: 0.6, run: 5, range: 7, feed: 0.65, size: 0.45 }, cow: { notice: 18, shy: 7, walk: 0.55, run: 5, range: 9, feed: 0.6, lie: 0.3, size: 0.85 }, goat: { notice: 13, shy: 7, walk: 0.7, run: 5.5, range: 9, feed: 0.55, lie: 0.15, size: 0.4 }, donkey: { notice: 14, shy: 5, walk: 0.7, run: 5, range: 7, feed: 0.5, size: 0.6 },
  agouti: { notice: 10, shy: 7, walk: 0.7, run: 5.5, range: 5, feed: 0.7, size: 0.22 }, coati: { notice: 9, shy: 5, walk: 0.8, run: 4.5, range: 7, feed: 0.65, size: 0.22 }, monkey: { notice: 10, shy: 6, walk: 0.9, run: 4.5, range: 7, feed: 0.4, size: 0.25 },
  iguana: { notice: 6, shy: 3.2, walk: 0.35, run: 2.6, range: 2.5, feed: 0, still: 0.8, size: 0.2 }, crab: { notice: 5, shy: 3.4, walk: 0.3, run: 1.7, range: 3, feed: 0, sideways: true, size: 0.1 },
  turtle: { notice: 0, shy: 0, walk: 0.12, run: 0.2, range: 3, feed: 0, still: 0.6, size: 0.5 }, seal: { notice: 12, shy: 5, walk: 0.3, run: 1.9, range: 2.5, feed: 0, still: 0.85, size: 0.4, toSea: true }, crocodile: { notice: 0, shy: 0, walk: 0.3, run: 3.4, range: 1.5, feed: 0, still: 0.95, size: 0.5, toSea: true },
  egret: { notice: 14, shy: 9, walk: 0.35, range: 6, feed: 0.45, wing: 'egret_fly', size: 0.3 }, ibis: { notice: 14, shy: 10, walk: 0.35, range: 6, feed: 0.6, wing: 'egret_fly', size: 0.3 }, flamingo: { notice: 18, shy: 12, walk: 0.4, range: 7, feed: 0.6, wing: 'egret_fly', size: 0.35 },
  gull: { notice: 7, shy: 5, walk: 0.35, range: 4, feed: 0.25, wing: 'gull_fly', size: 0.2 }, pelican: { notice: 9, shy: 6, walk: 0.3, range: 2, feed: 0, wing: 'pelican_fly', size: 0.35 }, macaw: { notice: 7, shy: 4.5, walk: 0.15, range: 1, feed: 0.3, wing: 'macaw_fly', size: 0.2 },
};

// The female of the deer goes as the stag does; young take their notice from their mothers.
WAYS.doe = { ...WAYS.deer, size: 0.5 };
for (const [y, of, size, more] of [['fawn', 'deer', 0.25, { hides: true }], ['tapirling', 'tapir', 0.3], ['piglet', 'pig', 0.16], ['kid', 'goat', 0.2], ['calf', 'cow', 0.45], ['foal', 'donkey', 0.4]]) WAYS[y] = { ...WAYS[of], lie: 0, notice: 0, shy: 0, size, milk: true, ...more };
WAYS.hatchling = { ...WAYS.crocodile, walk: 0.25, run: 1.2, size: 0.1, toSea: false };

/** Meat on it, in tons of ship's food, and how a cook speaks of it. */
export const GAME = {
  deer: { food: 0.3, name: 'stag' }, doe: { food: 0.22, name: 'doe' }, pig: { food: 0.35, name: 'wild hog' }, cow: { food: 1.2, name: 'wild bullock' }, goat: { food: 0.18, name: 'goat' }, tapir: { food: 0.7, name: 'tapir' }, agouti: { food: 0.06, name: 'agouti' }, turtle: { food: 0.5, name: 'turtle', hands: true },
};

/** How sure a shot is: distance against the gun's reach, whether it is running, and how many bushes hide it. */
export const shotChance = (kind, dist, { range = 30, running = false, bushes = 0 } = {}) => dist > range * 1.4 ? 0 : clamp((1.12 - dist / (range * 1.4)) * (0.62 + (WAYS[kind]?.size || 0.4) * 0.6) * (running ? 0.45 : 1) * 0.5 ** Math.min(3, bushes), 0, 0.95);

/** The beast a captain is looking down the barrel at. `list` items carry x, z, kind; `clear(a, b)` whether nothing stands between. */
export function inSights(pos, yaw, list, reach = 42, clear = () => true) {
  let best = null, score = 1; for (const a of list) {
    if (!GAME[a.kind] || GAME[a.kind].hands || a.dead || a.gone) continue; const dx = a.x - pos.x, dz = a.z - pos.z, d = Math.hypot(dx, dz); if (d > reach || d < 0.5) continue;
    const along = dx * Math.sin(yaw) + dz * Math.cos(yaw); if (along <= 0) continue; const off = Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)), s = off / ((WAYS[a.kind].size || 0.4) + d * 0.045); if (s < score && clear(pos, a)) { score = s; best = a; }
  } return best && { beast: best, dist: Math.hypot(best.x - pos.x, best.z - pos.z) };
}

/**
 * The cat that owns the ruins. It works round behind a man and comes when his
 * back is turned. Look at it and it stops; hold its eye and it thinks better.
 * `clear(ax, az, bx, bz)` is whether it can run straight from one to the other.
 */
export class Jaguar {
  constructor(rng, { side = 1, z = 30, hurt = 16, lane = 17.5, ground = () => true } = {}) { this.rng = rng; this.ground = ground; this.lane = lane; this.hurt = hurt; this.x = side * lane; this.z = z; this.yaw = 0; this.state = 'away'; this.t = 16 + rng() * 10; this.held = 0; this.growl = 0; this.gone = false; this.strikes = 0; }
  _slip(t) { this.state = 'away'; this.t = t; this.held = 0; }
  /** Driven off for good. */
  flee() { if (this.gone) return; this.gone = true; this.state = 'leave'; this.t = 6; }
  update(dt, pos, facing, clear = () => true) {
    const dx = pos.x - this.x, dz = pos.z - this.z, d = Math.hypot(dx, dz) || 1, out = [], seen = d < 26 && (-dx * Math.sin(facing) - dz * Math.cos(facing)) / d > 0.72 && clear(this.x, this.z, pos.x, pos.z), go = (x, z, v) => { const ex = x - this.x, ez = z - this.z, e = Math.hypot(ex, ez); if (e < 0.15) return true; const s = Math.min(e, v * dt); this.x += ex / e * s; this.z += ez / e * s; this.yaw = Math.atan2(ex, ez); return false; };
    this.seen = seen; this.speed = 0; this.t -= dt; this.growl -= dt;
    if (this.state === 'leave') { this.speed = 8; go(Math.sign(this.x || 1) * 60, this.z, 8); return out; }
    if (this.state === 'away') { // back among the trees, then round to whichever side he is not watching
      this.speed = 5; go(Math.sign(this.x || 1) * (this.lane + 5), this.z, 5); if (this.t < 0) { let behind = Math.sin(facing) > 0 ? -1 : 1; const z = clamp(pos.z - Math.cos(facing) * 9, 8, 44); if (!this.ground(behind * this.lane, z)) behind = -behind; if (!this.ground(behind * this.lane, z)) { this.t = 6; return out; } this.x = behind * (this.lane - 2); this.z = z; this.state = 'stalk'; this.t = 0; this.growl = 1.2; } return out;
    }
    if (this.state === 'stalk') {
      if (this.growl < 0) { this.growl = 4.5 + this.rng() * 3; out.push({ kind: 'growl', near: d < 13 }); this.warned = (this.warned || 0) + 1; }
      if (seen) { this.held += dt; this.yaw = Math.atan2(dx, dz); if (this.held > 3.2) { out.push({ kind: 'yield' }); this._slip(26 + this.rng() * 14); } return out; }
      this.held = Math.max(0, this.held - dt * 0.5); const side = Math.sign(this.x || 1); this.speed = 1.7; go(side * Math.max(this.lane - 7, 0), clamp(pos.z - Math.cos(facing) * 5, 8, 44), 1.7); this.t += 2 * dt;
      if (this.t > 5 && this.warned && d < 14 && clear(this.x, this.z, pos.x, pos.z)) { this.state = 'charge'; this.t = 0; this.held = 0; out.push({ kind: 'charge' }); } return out;
    }
    if (this.state === 'charge') {
      this.speed = 8.5; go(pos.x, pos.z, 8.5); this.t += 2 * dt; if (seen) this.held += dt;
      if (seen && this.held > 0.28 && d > 1.7) { out.push({ kind: 'balk' }); this._slip(24 + this.rng() * 12); return out; } // met with a face and a shout, it swerves
      if (d < 1.5) { this.strikes++; out.push({ kind: 'maul', hit: this.hurt, push: { x: pos.x + dx / d * 1.6, z: pos.z + dz / d * 1.6 } }); this._slip(34 + this.rng() * 14); } else if (this.t > 4 || !clear(this.x, this.z, pos.x, pos.z)) this._slip(14);
    }
    return out;
  }
}
