// Town life: townsfolk with trades, a daily round, errands and opinions. Every
// person picks the most useful thing to do for the hour, walks there around
// the buildings, does it, and moves on. Speech comes from sim/gossip.js.
import { localSize } from './townplan.js';
import { Frustum, Mesh, Matrix, Plane, Quaternion, Vector3 } from '@babylonjs/core';
import { RNG } from '../core/rng.js';
import { propParts, stallSpots } from './dressing.js';
import { harbourHail, townLine, townTalk, warning } from '../sim/gossip.js';
import { TOOLS, pieceFor, toolFor, toolParts } from './tools.js';
import { REMARKS, Skies, covering, nearestCover, notice, refuge } from '../sim/shelter.js';
import { giveWay, steer } from '../sim/steer.js';

const CELL = 1.25;

/** Walkability grid with A* and string pulling. */
export class NavGrid {
  constructor(walkable, { x0 = -74, x1 = 74, z0 = -66, z1 = 84 } = {}) {
    this.x0 = x0; this.z0 = z0; this.w = Math.ceil((x1 - x0) / CELL); this.h = Math.ceil((z1 - z0) / CELL); this.open = new Uint8Array(this.w * this.h);
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) this.open[j * this.w + i] = walkable(x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL) ? 1 : 0;
    this.g = new Float32Array(this.open.length); this.from = new Int32Array(this.open.length); this.mark = new Int32Array(this.open.length); this.run = 0;
  }
  cell(x, z) { const i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL); return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i; }
  pos(c) { return { x: this.x0 + ((c % this.w) + 0.5) * CELL, z: this.z0 + (Math.floor(c / this.w) + 0.5) * CELL }; }
  free(x, z) { const c = this.cell(x, z); return c >= 0 && this.open[c] === 1; }
  nearest(x, z) {
    let best = -1, bd = Infinity;
    for (let r = 0; r < 6 && best < 0; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      const c = this.cell(x + di * CELL, z + dj * CELL); if (c < 0 || !this.open[c]) continue;
      const p = this.pos(c), d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  clear(a, b, ring = null) {
    if (ring) for (const q of [ring].flat()) { const dx = b.x - a.x, dz = b.z - a.z, u = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.z - a.z) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(a.x + dx * u - q.x, a.z + dz * u - q.z) < q.r) return false; }
    const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / (CELL * 0.4)); for (let i = 0; i <= n; i++) if (!this.free(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n)) return false; return true;
  }
  /** Round the houses from a to b, and round `ring` ({ x, z, r }, or several), ground that is taken for a while. */
  path(a, b, ring = null) {
    if (ring) { ring = [ring].flat().filter((q) => ![a, b].some((p) => Math.hypot(p.x - q.x, p.z - q.z) < q.r + 0.05)); if (!ring.length) ring = null; }
    const s = this.nearest(a.x, a.z), t = this.nearest(b.x, b.z); if (s < 0 || t < 0) return null;
    if (this.free(a.x, a.z) && this.free(b.x, b.z) && this.clear(a, b, ring)) return [{ x: b.x, z: b.z }];
    const run = ++this.run, { g, from, mark, w } = this, goal = this.pos(t), heap = [[0, s]]; g[s] = 0; from[s] = -1; mark[s] = run;
    const push = (e) => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } } return top; };
    while (heap.length) {
      const [, c] = pop(); if (c === t) break;
      const ci = c % w;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const n = c + dj * w + di;
        if (n < 0 || n >= this.open.length || Math.abs((n % w) - ci) > 1 || !this.open[n]) continue;
        if (di && dj && (!this.open[c + di] || !this.open[c + dj * w])) continue; if (ring && n !== t) { const p = this.pos(n); if (ring.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < q.r)) continue; }
        const k = g[c] + (di && dj ? 1.414 : 1);
        if (mark[n] !== run || k < g[n]) { mark[n] = run; g[n] = k; from[n] = c; const p = this.pos(n); push([k + Math.hypot(p.x - goal.x, p.z - goal.z) / CELL, n]); }
      }
    }
    if (mark[t] !== run) return null;
    const cells = []; for (let c = t; c >= 0; c = from[c]) cells.push(this.pos(c)); cells.reverse();
    const out = []; let at = a;
    for (let i = 0; i < cells.length;) { let j = cells.length - 1; while (j > i && !this.clear(at, cells[j], ring)) j--; at = cells[j]; out.push(at); i = j + 1; }
    if (this.free(b.x, b.z)) out.push({ x: b.x, z: b.z });
    return out;
  }
}

/** Places where something can be done. `use` lists who, `when` gives utility by hour. */
export function townSpots(layout, prof, seats, nav, rng) {
  const spots = [], add = (type, x, z, yaw, state, o = {}) => spots.push({ type, x, z, yaw, state, user: null, ...o });
  const by = (t) => layout.buildings.find((b) => b.type === t), front = (b, lx, out) => { const q = (b.face || 0) * Math.PI / 2, c = Math.cos(q), s = Math.sin(q), lz = localSize(b)[1] / 2 + out; return [b.x + lx * c + lz * s, b.z - lx * s + lz * c, q]; };
  const market = by('market');
  if (market?.open) for (const st of stallSpots(market, prof.stalls)) {
    add('stall', st.x - 0.1, st.z - 0.45, 0, 'talk', { long: true });
    for (const dx of [-1.1, 0.9]) add('shop', st.x + dx, st.z + 1.95, Math.PI + dx * 0.15, dx < 0 ? 'talk' : 'interact');
  } else if (market) { const [x, z, q] = front(market, 0, 1.4); add('stall', x, z, q, 'talk', { long: true }); for (const d of [-1, 1]) { const [a, b] = front(market, d, 3.4); add('shop', a, b, q + Math.PI, 'talk'); } }
  for (const s of seats) add(s.bench ? 'bench' : 'tavern', s.x, s.z, s.yaw, rng.next() < 0.6 ? 'sitTalk' : 'sit', { seat: true });
  const inn = by('tavern'); if (inn) for (const lx of [-3.6, 4.4, 5.6]) { const [x, z, q] = front(inn, lx, 1.1); add('tavern', x, z, q + rng.float(-0.4, 0.4), lx > 5 ? 'talk' : 'armsFolded', { stand: true, dusk: lx > 5 && 'dance' }); }
  const yard = by('shipwright'); if (yard) { [[-3, 2.6, 'workChop'], [0.5, 3.2, 'workFix'], [3.4, 2.8, 'workChop']].forEach(([lx, o, st]) => { let [x, z, q] = front(yard, lx, o); const yaw = q + rng.float(-0.8, 0.8);
    // Room for the man and for the work in front of him: the yard is full of chests and barrels.
    const room = (X, Z) => [0, 0.8].every((d) => { const u = X + Math.sin(yaw) * d, v = Z + Math.cos(yaw) * d; return nav.free(u, v) && !(layout.clutter || []).some((c) => Math.hypot(u - c.x, v - c.z) < c.r + 0.55) && !spots.some((s) => s.type === 'yard' && Math.hypot(u - s.x, v - s.z) < 1.5); });
    for (let i = 0; i < 60 && !room(x, z); i++) { const [X, Z] = front(yard, lx + rng.float(-3, 3), o + rng.float(0, 5)); if (room(X, Z)) { x = X; z = Z; } }
    add('yard', x, z, yaw, st, { long: true }); }); }
  const church = by('church'); if (church) for (const [lx, o] of [[-2.2, 2.6], [2.4, 3], [0, 4.6]]) { const [x, z, q] = front(church, lx, o); add('church', x, z, q + Math.PI, lx ? 'idle' : 'armsFolded'); }
  for (const { type, x, z, yaw, state, ...o } of layout.spots || []) add(type, x, z, yaw, state, o);
  for (const d of layout.quay?.decks || []) for (let i = 0, n = Math.floor((d.x1 - d.x0) / 4.2); i < n; i++) add('sea', d.x0 + (i + 0.5 + rng.float(-0.2, 0.2)) * (d.x1 - d.x0) / n, d.z1 - 0.9, rng.float(-0.3, 0.3), 'armsFolded');
  for (const [x, z] of [[-2.5, 79], [2.6, 73], [-2.4, 64], [2.5, 60]]) add('cargo', x, z, x < 0 ? -1.57 : 1.57, 'workFix', { load: true });
  for (const [t, lx] of [['market', 6], ['tavern', -6], ['shipwright', 5], ['warehouse', 0], ['merchant', 0]]) { const b = by(t); if (b) { const [x, z, q] = front(b, lx, 2.2); add('store', x, z, q + Math.PI, 'interact', { unload: true }); } }
  const w = layout.plan.well; if (w) { const R = ((layout.clutter || []).find((c) => c.x === w.x && c.z === w.z)?.r || 1.2) + 0.85; add('well', w.x + R, w.z, -Math.PI / 2, 'interact'); add('well', w.x, w.z + R, Math.PI, 'talk'); }
  // Somewhere to be going: a street is mostly people on their way past.
  for (const b of layout.plan.beats) for (const [k, p] of b.patrol.entries()) for (const e of [-1.5, 1.5]) add('stroll', p.x + e, p.z + e * 0.6, rng.float(0, 6.28), 'idle', { brief: true });
  // Knots of people talking, all facing inwards.
  layout.plan.chats.forEach(([x, z], k) => {
    const n = 2 + (k % 2), a0 = rng.float(0, 6.28), group = { id: k, slots: [], turn: 0, t: 0, lines: null };
    for (let i = 0; i < n; i++) { const a = a0 + (i / n) * Math.PI * 2; add('chat', x + Math.sin(a) * 0.72, z + Math.cos(a) * 0.72, a + Math.PI, 'idle', { group }); group.slots.push(spots[spots.length - 1]); }
  });
  const homes = layout.buildings.filter((b) => b.house || ['tavern', 'church', 'chief', 'shaman', 'mission'].includes(b.type));
  for (const b of homes) { const [x, z, q] = front(b, 0, 1.15); add('home', x, z, q + Math.PI, 'interact', { many: true }); }
  return spots.filter((s) => s.seat || nav.nearest(s.x, s.z) >= 0);
}

const WORK = {
  vendor: ['stall'], merchant: ['stall', 'chat', 'store'], dockworker: ['cargo', 'store', 'plant'], sailor: ['cargo', 'tavern', 'sea'], crew: ['cargo'], blacksmith: ['yard'], carpenter: ['yard'], shipwright: ['yard'],
  priest: ['church', 'chat'], native: ['plant', 'stall', 'chat', 'cargo'], beggar: ['church', 'bench'], refugee: ['plant', 'church', 'bench', 'well'], drunk: ['tavern'], musician: ['tavern'], smuggler: ['sea', 'tavern', 'chat'], scoundrel: ['tavern', 'sea', 'chat'],
};
/** Utility of a kind of place for a trade at an hour. Exported for tests. */
export function appetite(role, type, hour, storm = 0) {
  if (type === 'cast') return 100;
  if (storm > 0.55) return type === 'home' ? 100 : 0;
  const night = hour >= 21.5 || hour < 5.5, evening = hour >= 17.5 && !night, reveller = ['sailor', 'drunk', 'scoundrel', 'smuggler', 'musician', 'crew'].includes(role);
  if (night) return type === 'home' ? (reveller ? 3 : 60) : type === 'tavern' ? (reveller ? 9 : 0.5) : type === 'sea' && role === 'smuggler' ? 3 : 0;
  if (type === 'watch') return role === 'child' ? 12 : ['vendor', 'crew', 'blacksmith'].includes(role) ? 0 : 7;
  const work = WORK[role]?.includes(type) ? (evening ? 2 : 8) : 0;
  const base = { stall: 0, yard: 0, cargo: 0, store: 0, plant: ['sailor', 'beggar', 'crew', 'drunk'].includes(role) && !evening ? 4 : 0, court: evening ? 4 : 1.6, tavern: evening ? 4 : 1, shop: evening ? 0.8 : 2.4, chat: 2.2, stroll: evening ? 2.4 : 1.7, bench: 1.6, sea: 0.7, church: hour > 6 && hour < 9 ? 2.5 : 0.6, well: 1.1, home: evening ? 1.2 : 0.25 }[type] ?? 0;
  return role === 'child' ? (['shop', 'chat', 'well', 'sea', 'church', 'stroll'].includes(type) ? 1 : 0) + (type === 'home' && evening ? 3 : 0) : work + base;
}

// Things in hands: one thin-instanced mesh per prop.
export class Held {
  constructor(scene, parent) { this.scene = scene; this.parent = parent; this.kinds = new Map(); this.planes = Array.from({ length: 6 }, () => new Plane(0, 0, 0, 0)); parent?.onEnabledStateChangedObservable.add(() => { if (!parent.isEnabled()) { this.begin(); this.end(); } }); } // tools go away with the hands
  begin() { Frustum.GetPlanesToRef(this.scene.getTransformMatrix(), this.planes); for (const k of this.kinds.values()) k.n = 0; }
  /** Whether the camera could see something set down here; nothing in this file throws a shadow, so what is behind the captain can wait. */
  sees(m) { for (const p of this.planes) if (p.normal.x * m[12] + p.normal.y * m[13] + p.normal.z * m[14] + p.d < -5) return false; return true; }
  put(id, m) {
    if (!this.sees(m.m)) return;
    let k = this.kinds.get(id);
    if (!k) { k = { n: 0, buf: new Float32Array(16 * 64), meshes: (TOOLS.includes(id) ? toolParts(id, this.scene) : propParts(id)).map((p, i) => { const h = new Mesh(`held_${id}_${i}`, this.scene); p.data.applyToMesh(h); h.material = p.mat; h.isPickable = false; h.hasVertexAlpha = false; h.alwaysSelectAsActiveMesh = true; h.metadata = { noMerge: true, held: this.parent }; return h; }) }; for (const h of k.meshes) h.thinInstanceSetBuffer('matrix', k.buf, 16, false); this.kinds.set(id, k); }
    if (k.n < 64) m.copyToArray(k.buf, k.n++ * 16);
  }
  end() { for (const k of this.kinds.values()) for (const h of k.meshes) { if (h.isEnabled(false) !== k.n > 0) h.setEnabled(k.n > 0); h.thinInstanceCount = k.n; if (k.n) h.thinInstanceBufferUpdated('matrix'); } }
  dispose() { for (const k of this.kinds.values()) for (const h of k.meshes) h.dispose(false, false); }
}

/** Everybody walks at the pace their own gait was made for, give or take: legs hurried along by a faster body are what a puppet has. */
export const paceOf = (c, roll) => Math.max(0.42, Math.min(1.7, (c.step || 0.95) * (1.02 + roll * 0.26)));
/** The way somebody comes round: quickly at first, then settling, and never faster than feet allow. */
export function comeRound(yaw, to, dt, most) { let d = (to - yaw) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; const s = d * Math.min(1, dt * 7), m = most * dt; return yaw + Math.max(-m, Math.min(m, s)); }
/** Ground speed: got up to over a step or two, eased off before a stop, and held back while the body is still coming round. */
export function gather(v, want, left, off, dt, run = false) { const w = want * (left < 0.7 ? Math.max(0.4, left / 0.7) : 1) * Math.max(0.2, Math.min(1, 1.25 * Math.cos(Math.min(Math.PI, Math.abs(off))) + 0.1)), a = (run ? 6 : 2.6) * dt; return v + Math.max(-a * 2, Math.min(a, w - v)); }
const turn = (a, b, k) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * k; };
const mL = new Matrix(), mR = new Matrix(), mO = new Matrix(), vS = new Vector3(), vP = new Vector3(), qR = new Quaternion();
const SEAT_Y = 0.0, BRIMMED = /captain|buccaneer|merchant|soldier|gentleman|fisher|lady|governor|daughter/; // a good hat is all the hood they need
/** A rod held out over the water, and the line down to it. `sea` is the height of the surface. */
export function castLine(held, c, yaw, sea) {
  c.handMatrix('r', mR); mR.getTranslationToRef(vP); vS.setAll(1); Quaternion.RotationYawPitchRollToRef(yaw, -0.42, 0, qR); Matrix.ComposeToRef(vS, qR, vP, mO); held.put('rod', mO);
  const tip = Vector3.TransformCoordinates(TIP, mO); vS.set(1, Math.max(0.1, tip.y - sea), 1); Matrix.ComposeToRef(vS, LEVEL, tip, mO); held.put('line', mO);
}
const TIP = new Vector3(0, -0.16, 3.15), LEVEL = Quaternion.Identity();

export function createTownLife({ scene, root, layout, prof, port, seats, heightAt, hits, pieces = [], cover = [] }) {
  const rng = new RNG(layout.portId, 'life'), market = layout.buildings.find((b) => b.open), stalls = market ? stallSpots(market, prof.stalls) : [];
  const nav = new NavGrid((x, z) => heightAt(x, z) > 1.2 && !hits(x, z, 0.35)
    && !(layout.clutter || []).some((c) => Math.hypot(x - c.x, z - c.z) < c.r + 0.2)
    && !(z > 61.2 && Math.abs(x) > 4.4) && !stalls.some((s) => Math.abs(x - s.x) < 2.2 && z > s.z - 0.1 && z < s.z + 1.25) && Math.hypot(x + 10, z - 18) > 1.6 && !(prof.wealth >= 3 && Math.hypot(x, z - 6) < 2.7));
  const spots = townSpots(layout, prof, seats, nav, rng), agents = [], held = new Held(scene, root), speech = [];
  const ctx = { hour: 10, storm: 0, rain: 0, sky: 'dry', wet: false, night: false, player: null, armed: false, world: null, others: [], ring: null, bout: null }, skies = new Skies(), homes = spots.filter((s) => s.type === 'home');
  let paths = 0, clock = 0;

  const say = (a, text, dur = 2.6 + text.length * 0.045) => { const o = speech.findIndex((s) => s.agent === a); if (o >= 0) speech.splice(o, 1); a.character.face?.say(text, dur); speech.push({ agent: a, text, left: dur }); a.quiet = 14 + rng.next() * 18; };
  const leave = (a) => { if (a.spot && a.spot.user === a) a.spot.user = null; a.spot = null; a.character.heed = null; a.character.setState('idle'); };
  const WET = new Set(['cargo', 'store', 'yard', 'plant', 'stroll', 'sea', 'home']); // what is still worth doing in the rain
  const door = (a) => homes.reduce((p, q) => (p && Math.hypot(p.x - a.x, p.z - a.z) < Math.hypot(q.x - a.x, q.z - a.z) ? p : q), null);
  // Whether there is footing at a point the map of the streets leaves out: piers, decks, the edges of things.
  const firm = (x, z, a) => nav.free(x, z) || (Math.abs(heightAt(x, z) - (a.floor ?? heightAt(a.x, a.z))) < 0.45 && !hits(x, z, 0.1) && !(layout.clutter || []).some((c) => Math.hypot(x - c.x, z - c.z) < c.r + 0.12));

  /** What somebody does about the weather, `sky` being what they have noticed of it. */
  const plan = (a) => { const p = a.fixed && a.sky === 'wet' && a.role !== 'guard' ? 'cover' : refuge(a.role, a.roll, a.sky); return p === 'cover' && (a.hails || a.keeps && !nearestCover(a, cover, 14)) ? 'work' : p; };
  const dry = (s) => !!s && (s.type === 'shelter' || s.type === 'stall');
  function weather(a, dt) {
    if (a.sky !== ctx.sky && a.due !== ctx.sky) { a.due = ctx.sky; a.lag = notice(rng.next(), a.sky, ctx.sky) * (a.spot?.type === 'shelter' && ctx.sky === 'storm' ? 1.6 : 1); }
    if (a.due == null || (a.lag -= dt) > 0) return; const was = a.sky; a.sky = a.due; a.due = null; if (a.sky === was || a.cast || a.mode === 'flee' || a.mode === 'hail') return;
    if (a.sky === 'dry') { a.hood = null; if (a.spot?.type === 'shelter') { a.left = 0; if (a.playerDistance < 12 && rng.next() < 0.12) say(a, rng.pick(REMARKS.clear)); } if (a.mode === 'inside') a.left = Math.min(a.left, rng.next() * 25); return; }
    const p = plan(a); if (a.mode === 'inside') return;
    if (a.gone) { a.run = true; return; }
    if (p === 'work') { if (a.posts || !a.spot || dry(a.spot) || WET.has(a.spot.type)) { if (!a.fixed && a.mode === 'do') a.hood = covering(a.role, a.roll, true); return; } }
    else if ((p === 'cover' && (dry(a.spot) || a.spot?.type === 'home'))) return;
    if (was === 'dry' && a.playerDistance < 14 && rng.next() < 0.16) say(a, rng.pick(REMARKS.onset));
    leave(a); a.path = null; a.mode = 'think';
  }

  const hourOf = (a) => (ctx.hour - (a.late || 0) + 24) % 24; // everybody keeps his own hours, so a street empties and fills by degrees
  const gale = (a) => (a.sky === 'storm' ? 1 : 0), abed = (a) => (ctx.night && !a.awake) || a.sky === 'storm';
  function choose(a) {
    if (a.cast) return a.cast; if (a.gone) return door(a);
    const p = a.sky === 'dry' ? 'work' : plan(a);
    if (a.posts && ctx.night && abed(a)) return a.away && door(a) || a.posts[0].door; if (p === 'indoors') return a.fixed || !door(a) ? (a.posts ? a.posts[0].door : null) : door(a);
    if (p === 'cover' && !(ctx.night && !a.posts && appetite(a.role, 'home', hourOf(a)) > 20)) { const s = nearestCover(a, cover, a.fixed ? 9 : a.keeps ? 14 : 62, () => rng.next()), h = a.fixed || a.keeps ? null : door(a), d = (q) => Math.hypot(q.x - a.x, q.z - a.z); if (s && !(h && d(h) * 1.5 + 3 < d(s))) return s; if (h) return h; if (a.fixed) return a.posts[0].door; }
    if (a.posts) { // hands at a landmark keep to their own ground
      if (abed(a)) return a.posts[0].door; if (a.fixed) return a.posts[0];
      const free = a.posts.filter((s) => s !== a.last && (!s.load || !a.loaded) && (!s.unload || a.loaded)); return free[Math.floor(rng.next() * free.length)] || a.posts[1];
    }
    if (a.loaded) { const t = spots.filter((s) => s.unload && !s.user); if (t.length) return t[Math.floor(rng.next() * t.length)]; }
    let best = null, bs = 0;
    for (const s of spots) {
      if ((s.user && !s.many) || s === a.last || within(ctx.bout, s) || s.type !== 'watch' && inRing(s)) continue;
      let u = appetite(a.role, s.type, hourOf(a), gale(a)); if (!u || (a.sky === 'wet' && !s.many && !dry(s) && !WET.has(s.type))) continue;
      if (s.group?.slots.some((o) => o.user)) u *= 3; // company draws company
      const d = Math.hypot(s.x - a.x, s.z - a.z);
      u *= (0.35 + rng.next()) / (1 + d / 45); if (s.many) u /= Math.max(1, d / 12);
      if (u > bs && !filled(s, a)) { bs = u; best = s; }
    }
    return best;
  }
  const within = (q, s) => !!q && Math.hypot(s.x - q.x, s.z - q.z) < q.r, inRing = (s) => within(ctx.ring, s);
  /** Somebody already stands there, at business of their own. */
  const filled = (s, me = null) => !s.seat && !s.many && (agents.some((o) => o !== me && !o.inside && o.mode === 'do' && Math.hypot(o.x - s.x, o.z - s.z) < 0.6) || ctx.others.some((g) => g.stationary && Math.hypot(g.x - s.x, g.z - s.z) < 0.75));
  const taken = () => (ctx.bout ? (ctx.ring ? [ctx.ring, ctx.bout] : ctx.bout) : ctx.ring);
  function go(a, s, run = false) {
    leave(a); a.spot = s; a.last = s; if (!s.many) s.user = a;
    const off = a.posts && !(s.type === 'post' || s === a.posts[0].door); if (off) a.away = true; // hands at a landmark know their own ground, and take the streets only when they leave it
    const wet = ctx.sky !== 'dry' && (s.type === 'shelter' || s.type === 'home'); a.path = (a.posts && !a.away ? null : nav.path(a, s, a.cast || inRing(s) ? ctx.bout : taken())) || [{ x: s.x, z: s.z }]; if (s.type === 'shelter') a.path.push({ x: s.x, z: s.z }); if (!off) a.away = false;
    paths++; a.v = a.mode === 'do' && /^sit/.test(a.character.state) ? -0.9 : Math.max(0, a.v || 0); a.close = 0; a.mode = 'walk'; a.run = run || wet && a.role !== 'beggar' || a.role === 'child' && rng.next() < 0.7; a.gap = 0;
  }
  function arrive(a) {
    const s = a.spot; a.mode = 'do'; a.v = 0; a.close = 0; if (s.type === 'shelter' || s.type === 'home') a.hood = null; if (Math.hypot(a.x - s.x, a.z - s.z) < 1) a.slip = { x: a.x - s.x, z: a.z - s.z }; a.x = s.x; a.z = s.z; a.yawTo = s.yaw; a.character.setState(ctx.night && s.night || ctx.hour >= 17.5 && s.dusk || s.state);
    a.left = s.type === 'cast' || s.type === 'shelter' || a.fixed && s.type === 'post' ? 1e9 : s.type === 'watch' ? 45 + rng.next() * 90 : s.long ? 60 + rng.next() * 90 : s.type === 'chat' ? 25 + rng.next() * 35 : s.seat ? 40 + rng.next() * 60 : s.load || s.unload ? 3.5 : s.brief ? 1 + rng.next() * 3 : 8 + rng.next() * 16;
    if (s.load) a.loaded = false;
    if (s.type === 'home') a.left = 1.4;
  }
  function finish(a) {
    const s = a.spot;
    if (s?.type === 'home' && a.gone) { leave(a); a.inside = true; a.over = true; a.mode = 'inside'; a.left = 1e9; a.character.setEnabled(false); return; }
    if (s?.type === 'home') { a.inside = true; a.character.setEnabled(false); a.left = ctx.night || ctx.sky !== 'dry' ? 40 + rng.next() * 60 : 12 + rng.next() * 40; leave(a); a.mode = 'inside'; return; }
    if (s?.load) a.loaded = true; if (s?.unload) a.loaded = false;
    a.mode = 'think';
  }

  function add(entry) {
    if (entry.posts) { entry.posts = entry.posts.map((p) => ({ type: 'post', user: null, ...p })); entry.posts[0].door = { ...entry.posts[0], type: 'home', state: 'interact', many: true, load: false, unload: false }; }
    const a = Object.assign(entry, { mode: 'think', spot: null, last: null, path: null, left: 0, yaw: rng.float(0, 6.28), late: ((agents.length * 0.618034) % 1) * 3 - 1, yawTo: 0, quiet: 3 + rng.next() * 14, loaded: false, inside: false, run: false, basket: entry.basket ?? (entry.character.female && ['native', 'merchant', 'refugee', 'vendor'].includes(entry.role) && rng.next() < 0.5), walkSpeed: entry.role === 'child' ? 1.5 : paceOf(entry.character, rng.next()), sky: ctx.sky, roll: rng.next() });
    // Open on a town already in motion: start most people at their business.
    const s = choose(a); if (s && !s.many) { a.spot = s; a.last = s; s.user = a; arrive(a); a.left *= rng.next(); a.yaw = s.yaw; } else if (s && appetite(a.role, 'home', hourOf(a), gale(a)) > 20) { a.mode = 'inside'; a.inside = true; a.left = 20 + rng.next() * 60; a.character.setEnabled(false); a.x = s.x; a.z = s.z; }
    a.character.auto = false; // this file says what they are doing; left to itself a slow walker reads as standing still
    agents.push(a); a.character.setPosition(a.x, heightAt(a.x, a.z) + 0.02, a.z); a.character.setRotation(a.yaw);
    return a;
  }

  function talkGroups(dt) {
    const p = ctx.player, seen = new Set();
    for (const s of spots) {
      const g = s.group; if (!g || seen.has(g)) continue; seen.add(g);
      const who = g.slots.map((o) => o.user).filter((u) => u?.mode === 'do'); if (who.length < 2) { g.lines = null; continue; }
      g.t -= dt; if (g.t > 0) continue;
      const near = p && Math.hypot(p.x - s.x, p.z - s.z) < 9;
      if (g.lines?.length) { const a = who[g.turn % who.length], l = g.lines.shift(); if (near) say(a, l); g.t = 2.8 + l.length * 0.045; }
      else { g.lines = ctx.world ? townTalk(ctx.world, port, rng) : []; g.t = near ? 0.4 : 3 + rng.next() * 4; if (g.spoken) { g.t = 3 + rng.next() * 5; } g.spoken = true; }
      g.turn++; const speaker = who[g.turn % who.length]; for (const u of who) { u.character.setState(u === speaker ? 'talk' : 'idle'); u.character.heed = u === speaker ? who[(g.turn + 1) % who.length].character : speaker.character; } // they look at whoever has the word
    }
  }

  const WAY = { x: 0, z: 0, slow: 1 };
  /** Who is near enough to matter to a walker, looked up five times a second. */
  function company(a, dt) {
    a.look = (a.look || 0) - dt; if (a.look > 0 && a.near) return; a.look = 0.15 + rng.next() * 0.1; const out = a.near = [], R = a.run ? 7 : 4.5;
    for (const o of agents) if (o !== a && !o.inside && Math.abs(o.x - a.x) < R && Math.abs(o.z - a.z) < R) { o.r = o.role === 'carter' ? 1.5 : undefined; out.push(o); }
    for (const o of ctx.others) if (Math.abs(o.x - a.x) < R && Math.abs(o.z - a.z) < R) out.push(o);
    if (ctx.player && a.playerDistance < R + 1) { const q = ctx.self ||= { r: 0.95 }; out.push(q); }
  }

  function step(a, dt) {
    const c = a.character, p = ctx.player, pd = p ? Math.hypot(p.x - a.x, p.z - a.z) : 99; a.quiet -= dt; a.playerDistance = pd; const X = a.x, Z = a.z; weather(a, dt);
    if (a.mode === 'inside') { a.left -= dt; if (a.left <= 0) { if ((a.posts ? abed(a) : appetite(a.role, 'home', hourOf(a), gale(a)) > 20) || (a.sky !== 'dry' && plan(a) !== 'work')) a.left = 12 + rng.next() * 20; else { a.inside = false; c.setEnabled(true); a.mode = 'think'; } } return; }
    // Steel in the street clears it.
    if (ctx.armed && pd < 7 && a.mode !== 'flee' && !a.fixed) { if (a.quiet < 10 && speech.length < 3) say(a, warning(rng, a.role)); const dx = (a.x - p.x) / (pd || 1), dz = (a.z - p.z) / (pd || 1); leave(a); a.path = nav.path(a, { x: a.x + dx * 13, z: a.z + dz * 13 }) || []; a.mode = 'flee'; a.run = true; }
    // The harbour officer goes to meet a captain who has just stepped ashore.
    if (a.hails && ctx.world && !a.hailed && pd < 15 && !ctx.armed && a.mode !== 'flee') { a.hailed = true; a.lines = harbourHail(ctx.world, port, layout.isVillage); leave(a); a.mode = 'hail'; a.left = 0; a.quiet = 1e3; }
    if (a.mode === 'hail') {
      a.yawTo = p ? Math.atan2(p.x - a.x, p.z - a.z) : a.yaw; a.left -= dt;
      if (pd > 2.1 && pd < 26 && a.lines.length) { // round the cargo, the way he walks everywhere else
        a.seek = (a.seek || 0) - dt; if (a.seek <= 0) { a.seek = 0.8; a.path = nav.path(a, p) || [{ x: p.x, z: p.z }]; }
        while (a.path.length > 1 && Math.hypot(a.path[0].x - a.x, a.path[0].z - a.z) < 0.35) a.path.shift();
        const n = a.path[0] || p, d = Math.hypot(n.x - a.x, n.z - a.z) || 1, st = Math.min(d, 1.7 * dt); a.x += (n.x - a.x) / d * st; a.z += (n.z - a.z) / d * st; a.yawTo = Math.atan2(n.x - a.x, n.z - a.z); c.setState('walk');
      }
      else if (a.left <= 0) { const l = a.lines.shift(); if (!l || pd >= 26) { a.mode = 'think'; a.quiet = 12; } else { const long = 2.8 + l.length * 0.05; say(a, l, long); a.quiet = 1e3; a.left = long + 0.5; c.setState('talk'); } }
    }
    if (a.mode === 'think') { if (paths < 2) { const s = choose(a); if (s) go(a, s); else { a.mode = 'do'; a.left = 4; } } c.update(dt, 0, 0); return; }
    if (a.mode === 'walk' || a.mode === 'flee') {
      const n = a.path[0];
      if (!n) { if (a.mode === 'flee' || !a.spot) { a.mode = 'do'; a.left = 5; a.yawTo = p ? Math.atan2(p.x - a.x, p.z - a.z) : a.yaw; c.setState('idle'); } else arrive(a); }
      else {
        const dx = n.x - a.x, dz = n.z - a.z, d = Math.hypot(dx, dz) || 1e-3, v = a.run ? (a.role === 'child' ? 4 : 3.3 + a.roll * 1.2) : a.walkSpeed, hx = dx / d, hz = dz / d;
        company(a, dt); const end = a.path.length === 1 && a.mode === 'walk', off = turn(a.yaw, Math.atan2(hx, hz), 1) - a.yaw; a.v = gather(a.v || 0, v, end ? d : 9, off, dt, a.run); if (end && d < 0.4) a.close = (a.close || 0) + dt;
        const w = steer(a, hx, hz, v, a.near, WAY), st = Math.min(d, Math.max(0, a.v) * w.slow * dt), last = a.path.length === 1 && d < 0.9; let x = a.x + w.x * st, z = a.z + w.z * st, fx = w.x, fz = w.z;
        if (last || !firm(x, z, a)) { x = a.x + w.z * st; z = a.z - w.x * st; fx = w.z; fz = -w.x; if (last || w.slow > 0.99 || !firm(x, z, a) || fx * hx + fz * hz < -0.2) { fx = hx; fz = hz; x = a.x + hx * st; z = a.z + hz * st; } }
        // Nobody walks through the captain. He may be waited for a moment, and is then gone round the hard way.
        if (p && Math.hypot(x - p.x, z - p.z) < 0.62 && Math.hypot(x - p.x, z - p.z) < pd) { x = a.x; z = a.z; a.gap = (a.gap || 0) + dt; if (a.gap > 1.4) { a.gap = 0; a.path = (nav.path(a, n, { x: p.x, z: p.z, r: 1.1 }) || [n]).concat(a.path.slice(1)); } }
        if (within(ctx.bout, { x, z })) { const b = ctx.bout, e = Math.hypot(x - b.x, z - b.z) || 1e-3, k = Math.min(b.r - e, 2.6 * dt) / e, u = x + (x - b.x) * k, w2 = z + (z - b.z) * k; if (firm(u, w2, a)) { x = u; z = w2; } } // steel is out: round it, never through it
        a.x = x; a.z = z; a.yawTo = Math.atan2(fx, fz); if (d < (end && a.close < 1.2 ? 0.06 : 0.35) || (a.path.length > 1 && d < 0.9 && w.slow < 0.9)) a.path.shift();
        a.hood = a.sky === 'dry' || a.fixed ? null : covering(a.role, a.roll, a.loaded || !!c.laden || a.role === 'carter', a.run);
        c.setState(a.hood === 'sack' ? (a.run ? 'hoodRun' : 'hoodWalk') : a.run ? 'run' : a.role === 'carter' ? 'wheel' : a.loaded ? 'workCarry' : a.role === 'salter' && a.spot?.type === 'post' ? 'workCarry' : 'walk');
      }
    } else if (a.mode !== 'hail') {
      a.left -= dt;
      // Nobody lingers once the hour for it has passed.
      if (a.spot && a.left > 14 && !a.fixed && (a.spot.type === 'shelter' ? ctx.night && (a.posts ? !a.awake : appetite(a.role, 'home', hourOf(a)) > 20) : a.posts ? abed(a) : !appetite(a.role, a.spot.type, hourOf(a), gale(a)))) a.left = ctx.storm > 0.55 ? rng.next() * 3 : rng.next() * 14;
      if (a.left <= 0) { if (a.spot) finish(a); else a.mode = 'think'; }
      const s = a.spot; if (s?.type === 'shelter') { if (a.playerDistance < 9 && a.quiet <= 0 && rng.next() < dt * 0.05) say(a, rng.pick(REMARKS.waiting)); if (s.state === 'idle' && rng.next() < dt * 0.05) c.setState(c.state === 'talk' ? 'idle' : a.playerDistance < 30 ? 'talk' : 'idle'); }
      if (s?.type === 'tavern' && s.seat && c.state !== 'drink' && rng.next() < dt * 0.09) c.playAction('drink');
      // Notice the captain standing in front of them.
      const face = p && pd < 2.6 && !a.fixed && !s?.seat && !s?.group && s?.type !== 'cast' && s?.type !== 'watch' && s?.state !== 'workChop' && s?.state !== 'workFix'; a.greeting = face; c.keen = !!face || a.facing != null;
      if (face) { const cart = a.role === 'carter'; if (!cart) a.yawTo = Math.atan2(p.x - a.x, p.z - a.z); if (a.quiet <= 0 && ctx.world) { say(a, townLine(ctx.world, port, a.role, rng)); if (!cart) c.setState('talk'); } } else if (s) a.yawTo = s.yaw;
    }
    // Never share a spot with the captain: give ground.
    if (p && !a.spot?.seat) { const e = Math.hypot(a.x - p.x, a.z - p.z); if (e < 1.1) { const k = (1.1 - e) * Math.min(1, dt * (e < 0.7 ? 14 : 3.5)), ux = e > 0.01 ? (a.x - p.x) / e : 1, uz = e > 0.01 ? (a.z - p.z) / e : 0; if (firm(a.x + ux * k, a.z + uz * k, a)) { a.x += ux * k; a.z += uz * k; } else if (firm(a.x - uz * k, a.z + ux * k, a)) { a.x -= uz * k; a.z += ux * k; } } }
    // Nor crowd somebody the captain is talking to.
    const other = agents.find((q) => q.facing != null); if (other && other !== a && !a.spot?.seat && a.spot?.type !== 'cast') { const dx = a.x - other.x, dz = a.z - other.z, e = Math.hypot(dx, dz); if (e < 1.3 && e > 0.01) { const k = (1.3 - e) * Math.min(1, dt * 4), x = a.x + dx / e * k, z = a.z + dz / e * k; if (nav.free(x, z)) { a.x = x; a.z = z; } } }
    if ((a.mode === 'walk' || a.mode === 'flee') && a.near) { const g = giveWay(a, a.near, dt); if ((g.x || g.z) && firm(a.x + g.x, a.z + g.z, a)) { a.x += g.x; a.z += g.z; } }
    a.vx = (a.x - X) / Math.max(dt, 1e-3); a.vz = (a.z - Z) / Math.max(dt, 1e-3);
    if (a.facing != null && !a.spot?.seat) a.yawTo = a.facing; // held in conversation
    a.yaw = comeRound(a.yaw, a.yawTo, dt, a.run ? 7 : a.mode === 'do' ? 2.8 : 4.2);
    // Feet are lifted to turn about; nobody is on a turntable.
    if (a.mode === 'do' && !a.spot?.seat) { const off = Math.abs(turn(a.yaw, a.yawTo, 1) - a.yaw); if (!a.pivot && off > 0.75 && /^(idle|armsFolded|talk)$/.test(c.state)) { a.pivot = c.state; c.setState('walk'); } else if (a.pivot && (off < 0.3 || c.state !== 'walk')) { if (c.state === 'walk') c.setState(a.pivot); a.pivot = null; } } else a.pivot = null;
    let sx = 0, sz = 0; if (a.slip) { const k = Math.exp(-dt * 7); a.slip.x *= k; a.slip.z *= k; if (Math.hypot(a.slip.x, a.slip.z) < 0.005) a.slip = null; else { sx = a.slip.x; sz = a.slip.z; } } // the last few inches into a seat
    const floor = heightAt(a.x, a.z); a.floor = Math.abs(floor - (a.floor ?? 1e9)) > 1.5 ? floor : a.floor + (floor - a.floor) * Math.min(1, dt * 12); // a stride takes a step smoothly
    c.setPosition(a.x + sx, a.floor + 0.02 + (a.mode === 'do' && a.spot?.seat ? SEAT_Y : 0) + (a.mode === 'do' && a.spot?.lift || 0), a.z + sz); c.setRotation(a.yaw);
    c.update(dt, c.state === 'walk' || c.state === 'wheel' ? 0.36 : c.state === 'run' || c.state === 'hoodRun' ? 0.9 : c.state === 'hoodWalk' ? 0.4 : 0, 0);
  }

  function hands(a) {
    const c = a.character; if (a.inside || c.distance > 60) return;
    if (a.hood && a.sky === 'dry') a.hood = null;
    if (a.hood === 'sack' && (c.state === 'hoodWalk' || c.state === 'hoodRun')) { c.handMatrix('l', mL); c.handMatrix('r', mR); mL.getTranslationToRef(vP); vP.addInPlace(mR.getTranslation()).scaleInPlace(0.5); vS.setAll(1); Quaternion.RotationYawPitchRollToRef(a.yaw, 0, 0, qR); Matrix.ComposeToRef(vS, qR, vP, mO); held.put('oversack', mO); return; }
    if (a.hood && a.spot?.type !== 'shelter' && !BRIMMED.test(c.person)) { c.headMatrix(mL); mL.getTranslationToRef(vP); vS.setAll(c.size || 1); Quaternion.RotationYawPitchRollToRef(a.yaw, 0, 0, qR); Matrix.ComposeToRef(vS, qR, vP, mO); held.put('cowl', mO); }
    if (c.state === 'angle') { castLine(held, c, a.yaw, root.getAbsolutePosition().y); return; }
    if (a.role === 'carter') {
      const o = c.root.getAbsolutePosition(), moved = Math.hypot(a.x - (a.px ?? a.x), a.z - (a.pz ?? a.z)), s = Math.sin(a.yaw), k = Math.cos(a.yaw); a.px = a.x; a.pz = a.z; a.wheel = (a.wheel || 0) + moved / 0.42;
      vS.setAll(1); Quaternion.RotationYawPitchRollToRef(a.yaw, 0, 0, qR); Matrix.ComposeToRef(vS, qR, o, mO); held.put('handcart', mO); if (a.loaded) held.put('cartload', mO);
      Quaternion.RotationYawPitchRollToRef(a.yaw, a.wheel, 0, qR); for (const e of [-0.54, 0.54]) { vP.set(o.x + s * 1.62 + k * e, o.y + 0.43, o.z + k * 1.62 - s * e); Matrix.ComposeToRef(vS, qR, vP, mO); held.put('cartwheel', mO); } return;
    }
    if (a.role === 'clerk' && c.state !== 'armsFolded') { c.handMatrix('l', mL); mL.getTranslationToRef(vP); vP.y -= 0.07; vS.setAll(1); Quaternion.RotationYawPitchRollToRef(a.yaw, 0.15, 0, qR); Matrix.ComposeToRef(vS, qR, vP, mO); held.put('ledger', mO); return; }
    const tool = a.mode === 'flee' ? null : toolFor(a.role, a.spot, c.state, a.mode === 'walk');
    if (tool === 'hatchet' || tool === 'hammer') held.put(tool, c.gripMatrix('sword', mO));
    else if (tool === 'rake') {
      c.handMatrix('r', mR); mR.getTranslationToRef(vP); const floor = c.root.getAbsolutePosition().y; vS.setAll(1);
      if (c.state === 'workCarry') { // run along the pan ahead of him, the pole through both hands
        c.handMatrix('l', mL); vP.addInPlace(mL.getTranslation()).scaleInPlace(0.5); const h = Math.max(0.3, vP.y - floor), lean = Math.acos(Math.min(0.95, h / 1.75)), out = h * Math.tan(lean); vP.x += Math.sin(a.yaw) * out; vP.z += Math.cos(a.yaw) * out;
        Quaternion.RotationYawPitchRollToRef(a.yaw, -lean, 0, qR);
      } else { vP.x += Math.sin(a.yaw) * 0.1 + Math.cos(a.yaw) * 0.09; vP.z += Math.cos(a.yaw) * 0.1 - Math.sin(a.yaw) * 0.09; Quaternion.RotationYawPitchRollToRef(a.yaw, 0, 0, qR); }
      vP.y = floor; Matrix.ComposeToRef(vS, qR, vP, mO); held.put(tool, mO);
    }
    if (tool) return;
    const carry = c.state === 'workCarry' ? 'chestcrate' : a.mode === 'do' && a.spot?.type === 'tavern' && a.spot.seat ? 'jug' : ctx.night && (a.mode === 'walk' || c.state === 'workLantern') ? 'lantern' : a.basket && a.mode === 'walk' ? 'basket' : null; if (!carry) return;
    c.handMatrix('r', mR); mR.getTranslationToRef(vP); let y = a.yaw, k = 0.62;
    if (carry === 'chestcrate') { c.handMatrix('l', mL); const t = mL.getTranslation(); vP.addInPlace(t).scaleInPlace(0.5); vP.y -= 0.16; vP.x += Math.sin(y) * 0.12; vP.z += Math.cos(y) * 0.12; k = 0.72; }
    else if (carry === 'jug') { vP.y -= 0.05; k = 0.55; } else if (carry === 'lantern') { vP.y -= 0.32; k = 0.9; } else { vP.y -= 0.16; k = 1; }
    vS.setAll(k); Quaternion.RotationYawPitchRollToRef(y, 0, 0, qR); Matrix.ComposeToRef(vS, qR, vP, mO); held.put(carry, mO);
  }

  const piece = (s, role) => { const id = pieceFor(s, role); if (!id) return; const o = root.getAbsolutePosition(); vP.set(o.x + s.x, o.y + heightAt(s.x, s.z), o.z + s.z); vS.setAll(1); Quaternion.RotationYawPitchRollToRef(s.yaw, 0, 0, qR); Matrix.ComposeToRef(vS, qR, vP, mO); held.put(id, mO); };

  // Things set down for good: worked out once for where the town stands, drawn with the rest.
  let set = null, setAt = null;
  const settle = () => { const o = root.getAbsolutePosition(); if (setAt?.equals(o)) return set; setAt = o.clone(); return (set = pieces.map((p) => ({ id: p.id, m: Matrix.Compose(Vector3.One().scale(p.s || 1), Quaternion.RotationYawPitchRoll(p.yaw || 0, 0, 0), new Vector3(o.x + p.x, o.y + heightAt(p.x, p.z) + (p.y || 0), o.z + p.z)) }))); };

  const api = {
    agents, spots, nav, speech, ctx, add, cover, skies,
    update(dt) {
      paths = 0; clock += dt; ctx.sky = skies.update(dt, ctx.rain, ctx.storm); ctx.wet = ctx.sky !== 'dry';
      if (ctx.player) { const q = ctx.self ||= { r: 0.95 }, p = ctx.player; q.vx = ((q.x ?? p.x) * -1 + p.x) / Math.max(dt, 1e-3); q.vz = (p.z - (q.z ?? p.z)) / Math.max(dt, 1e-3); if (Math.hypot(q.vx, q.vz) > 12) q.vx = q.vz = 0; q.x = p.x; q.z = p.z; }
      for (const a of agents) step(a, dt);
      for (let i = agents.length - 1; i >= 0; i--) if (agents[i].over) { agents[i].character.dispose?.(); agents.splice(i, 1); }
      talkGroups(dt);
      for (let i = speech.length - 1; i >= 0; i--) { speech[i].left -= dt; if (speech[i].left <= 0 || speech[i].agent.inside) speech.splice(i, 1); }
      held.begin(); for (const a of agents) { hands(a); if (a.posts) for (const p of a.posts) piece(p, a.role); } for (const s of spots) piece(s); for (const p of settle()) held.put(p.id, p.m); held.end();
    },
    /** The person the captain could address, if any. */
    addressable(p, r = 2.4) { let b = null, bd = r; for (const a of agents) { if (a.inside || a.fixed || a.mode === 'flee') continue; const d = Math.hypot(a.x - p.x, a.z - p.z); if (d < bd) { bd = d; b = a; } } return b; },
    address(a) { if (!ctx.world) return ''; const t = townLine(ctx.world, port, a.role, rng); say(a, t, 4 + t.length * 0.05); if (ctx.player && !a.spot?.seat) { a.yawTo = Math.atan2(ctx.player.x - a.x, ctx.player.z - a.z); if (a.mode === 'walk') { a.mode = 'do'; a.left = 5; a.path = null; leave(a); } a.character.setState('talk'); } return t; },
    say,
    /** Somebody with a part to play: they come out of the nearest door and take their place, or are already in it. */
    addCast({ spot, ...entry }, there = false) {
      const door = there ? null : spots.filter((s) => s.type === 'home').sort((p, q) => Math.hypot(p.x - spot.x, p.z - spot.z) - Math.hypot(q.x - spot.x, q.z - spot.z))[0], a = Object.assign(entry, { cast: spot, mode: 'think', spot: null, last: null, path: null, left: 0, x: door?.x ?? spot.x, z: door?.z ?? spot.z, yaw: spot.yaw, yawTo: spot.yaw, quiet: 1e9, loaded: false, inside: false, run: false, basket: false, walkSpeed: 1.5, sky: ctx.sky, roll: rng.next() });
      a.character.setBaseState?.(spot.state); a.character.setState('walk'); a.character.auto = false; agents.push(a); if (there || !door) { a.spot = spot; spot.user = a; arrive(a); } a.character.setPosition(a.x, heightAt(a.x, a.z) + 0.02, a.z); a.character.setRotation(a.yaw); return a;
    },
    dismiss(a) { a.cast = null; a.gone = true; a.character.setBaseState?.('idle'); a.quiet = 1e9; if (a.spot) leave(a); a.mode = 'think'; },
    /** Word gets round: those near and not busy come to look, and more drift up as they finish what they are at. */
    gather(places, there = false) {
      for (let i = places.length - 1; i >= 0; i--) if (agents.some((a) => a.posts && a.mode === 'do' && Math.hypot(a.x - places[i].x, a.z - places[i].z) < 0.75) || ctx.others.some((g) => g.stationary && Math.hypot(g.x - places[i].x, g.z - places[i].z) < 0.75)) places.splice(i, 1); // not on top of the shopkeepers
      spots.push(...places); const free = agents.filter((a) => !a.cast && !a.gone && !a.posts && !a.fixed && !a.inside && a.mode !== 'flee' && !a.loaded && appetite(a.role, 'watch', hourOf(a), gale(a)) > 0).sort((p, q) => Math.hypot(p.x - places[0]?.x, p.z - places[0]?.z) - Math.hypot(q.x - places[0]?.x, q.z - places[0]?.z));
      places.slice(0, Math.ceil(places.length * 0.8)).forEach((s, i) => { const a = free[i]; if (!a) return; if (there) { leave(a); a.spot = a.last = s; s.user = a; arrive(a); a.yaw = s.yaw; a.floor = undefined; } else setTimeout(() => { if (spots.includes(s) && !s.user && !a.inside && !a.over) go(a, s); }, 400 + i * 350); });
    },
    /** Ground taken by a performance: people walk round it until it is given back (null). */
    keepOff(ring) { ctx.ring = ring; if (ring) for (const a of agents) if (a.mode === 'do' && a.spot && !a.cast && !a.posts && a.spot.type !== 'watch' && inRing(a.spot)) { leave(a); a.path = null; a.mode = 'think'; } else if (a.mode === 'walk' && !a.cast && !a.posts && a.spot && !inRing(a.spot) && a.path?.length) a.path = nav.path(a, a.spot, ring) || a.path; },
    /** Two people with swords out want room: whoever is in it steps back to the edge and stays to look, a few more
     *  drift up, and everybody else goes round. `behind` is the way the camera looks from, left open. Null gives the ground back. */
    makeRoom(bout, behind = 0, crowd = 5) {
      if (ctx.bout) { api.scatter(ctx.bout.places); ctx.bout = null; } if (!bout) return; ctx.bout = { r: 2.5, ...bout, places: [] };
      const R = ctx.bout.r + 0.5, edge = []; for (let i = 0; i < 14; i++) { const t = behind + 0.95 + (i / 13) * (Math.PI * 2 - 1.9), r = R + (i % 3 === 1 ? 0.5 : 0), x = bout.x + Math.sin(t) * r, z = bout.z + Math.cos(t) * r; if (nav.free(x, z) && !filled({ x, z })) edge.push({ type: 'watch', x, z, yaw: Math.atan2(bout.x - x, bout.z - z), state: i % 3 ? 'idle' : 'armsFolded', user: null }); }
      const far = (a) => Math.hypot(a.x - bout.x, a.z - bout.z), send = (a) => { const s = edge.filter((q) => !q.user).sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z))[0]; if (!s) return false; ctx.bout.places.push(s); spots.push(s); go(a, s); return true; };
      const out = agents.filter((a) => !a.inside && !a.over).sort((a, b) => far(a) - far(b));
      for (const a of out) { if (far(a) < ctx.bout.r + 0.2 && a.mode !== 'walk' && !(a.cast || a.gone)) { if (!send(a)) { leave(a); a.path = null; a.mode = 'think'; } } else if (a.mode === 'walk' && a.spot && a.path?.length) a.path = (within(ctx.bout, a.spot) ? null : nav.path(a, a.spot, taken())) || a.path; }
      for (const a of out) { if (crowd <= 0 || far(a) > 16) break; if (a.mode === 'flee' || a.mode === 'hail' || a.cast || a.gone || a.posts || a.loaded || a.spot?.type === 'watch' || !appetite(a.role, 'watch', hourOf(a), gale(a)) || a.sky !== 'dry') continue; if (send(a)) crowd--; }
    },
    /** Heads under cover, out in it and indoors, for tests and photographs. */
    get weatherCount() { const n = { sky: ctx.sky, out: 0, sheltering: 0, running: 0, hooded: 0, inside: 0, total: agents.length }; for (const a of agents) { if (a.inside) { n.inside++; continue; } n.out++; if (a.mode === 'do' && a.spot?.type === 'shelter') n.sheltering++; if (a.mode === 'walk' && a.run) n.running++; if (a.hood && a.spot?.type !== 'shelter' && !(a.hood === 'cowl' && BRIMMED.test(a.character.person))) n.hooded++; } return n; },
    scatter(places) { for (const s of places) { const i = spots.indexOf(s); if (i >= 0) spots.splice(i, 1); if (s.user) { const a = s.user; leave(a); a.mode = 'think'; } } },
    dispose() { held.dispose(); },
  };
  return api;
}
