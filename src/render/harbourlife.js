// Who is on the waterfront when a captain comes ashore: the harbour officer with
// the book, anglers with their legs over the edge, a fish table, a carter, boys
// racing to see the ship, and boats pulling between the pier and the roads.
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core';
import { RNG } from '../core/rng.js';
import { lie } from '../sim/buoyancy.js';
import { Kit } from './architecture.js';
import { boat } from './furnish.js';
import { dugout } from './commons.js';
import { RIMS, dryLid } from './lid.js';
import { Held, castLine } from './townlife.js';

/** Where the boats go, round and round: in from the roads to the pier head, and out again west about. The flagship has the water east of x = 6. */
export const COURSE = [[-1.5, 86.3], [-7.5, 88.2], [-12.5, 97], [-14, 116], [-14.5, 140], [-12, 160], [-5.5, 167], [0.5, 160], [2.2, 140], [2.4, 116], [2.4, 97], [1.6, 89.2]];
export const FISHING = { x: -22, z: 91 };

/** Where two porters set casks down on the pier head, and where they stand to hand them over the side. */
export const STORE = [[-4.05, 81.4], [-4.05, 82.2]], BRINK = [[-2.75, 83.85], [-0.25, 83.85]];
const PACE = 1.1, STOOP = 1.7;
/** What porter `j` is doing `since` seconds after a boat came alongside. The first boat lands her casks; the second, half a lap later, takes them away. */
export function porter(j, since, landing) {
  const brink = { x: BRINK[j][0], z: BRINK[j][1], yaw: 0 }, store = { x: STORE[j][0] + 0.72, z: STORE[j][1], yaw: -Math.PI / 2 }, a = landing ? brink : store, b = landing ? store : brink, way = Math.hypot(b.x - a.x, b.z - a.z) / PACE;
  let t = since - 1.8 - j * 1.1;
  if (t < 0) return { ...a, state: 'idle', cask: 0 }; // cask: 0 where it was, 1 in the arms, 2 where it is going
  if (t < STOOP) return { ...a, state: 'workHarvest', cask: Math.max(0, t / STOOP * 2 - 1) }; t -= STOOP;
  if (t < way) { const k = t / way; return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: Math.atan2(b.x - a.x, b.z - a.z), state: 'workCarry', cask: 1 }; } t -= way;
  if (t < STOOP) return { ...b, state: 'workHarvest', cask: 1 + Math.min(1, t / STOOP * 2) };
  return { ...b, state: t % 23 < 9 ? 'armsFolded' : 'idle', cask: 2 };
}

/** People, things and boats for a waterfront. Pure layout, so it can be checked without drawing it. */
export function planHarbour(layout, { rich = 2 } = {}) {
  const r = new RNG(layout.portId, 'harbour'), quay = layout.quay, hands = [], pieces = [], clutter = [], village = !!layout.isVillage, W = Math.PI / 2;
  const put = (id, x, z, yaw = 0, rad = 0, o = {}) => { pieces.push({ id, x, z, yaw, ...o }); if (rad) clutter.push({ x, z, r: rad }); };
  const edge = quay.pier === 'stone' ? 4.97 : 4.66;
  // An angler sits with his legs over the side, and gets up now and then to see to his bait.
  const angler = (x, z, yaw, o = {}) => { const s = Math.sin(yaw), c = Math.cos(yaw); hands.push({ role: 'angler', kind: 'fisher', ...o, posts: [{ x, z, yaw, state: 'angle', seat: true, long: true, lift: -0.5 }, { x: x - s * 1.5 + c * 0.5, z: z - c * 1.5 - s * 0.5, yaw: yaw + 2.2, state: 'interact' }] }); put('creel', x - s * 0.55 + c * 0.75, z - c * 0.55 - s * 0.75, r.float(0, 6), 0.3); };
  const west = (z) => angler(-(edge - 0.12), z, -W, { kind: r.next() < 0.35 ? 'sailor' : 'fisher' });
  if (quay.kind === 'strand') west(66.4); else { west(75.3); hands.push({ ...hands.at(-1), kind: 'child', posts: hands.at(-1).posts.map((p) => ({ ...p, z: p.z + 1.45 })) }); }
  { const d = quay.decks.filter((e) => e.z1 === 61).sort((a, b) => a.x0 - b.x0)[0]; const inset = quay.kind === 'wharves' ? 9.4 : 2.2; if (d) angler(d.x0 < 0 ? d.x0 + inset : d.x1 - inset, 60.94, 0); }

  put(village ? 'basket' : 'stack', -3.65, 79, W, 0.75); put(village ? 'basket' : 'stack', 3.7, 73, -W, 0.75, village ? {} : { s: 0.95 }); if (!village) { put('stack', -3.65, 64, 1.75, 0.75); put('barrel', 3.8, 59.4, 0, 0.45); put('barrel', 3.75, 60.4, 1, 0.45); }
  put('pots', -3.7, 61.2, W, 0.75);

  // The fish table, by the town end of the pier.
  const fx = -3.0, fz = 48.9;
  put('fishtable', fx, fz, W, 0.62); clutter.push({ x: fx, z: fz - 0.6, r: 0.5 }, { x: fx, z: fz + 0.6, r: 0.5 }); put('creel', fx - 0.1, fz + 1.35, 1, 0.3); put('creel', fx + 0.15, fz - 1.4, 2, 0.3);
  hands.push({ role: 'fishwife', kind: village ? 'native' : 'vendor', female: true, basket: true, posts: [{ x: fx - 1.0, z: fz, yaw: W, state: 'talk', long: true }, { x: 1.3, z: 82.7, yaw: 0, state: 'interact' }, { x: fx - 1.0, z: fz + 0.5, yaw: W, state: 'idle', long: true }] });
  hands.push({ role: village ? 'native' : 'clerk', kind: village ? 'native' : 'merchant', hails: true, posts: [{ x: 2.6, z: 66.5, yaw: -W, state: 'idle', long: true }, { x: 1.6, z: 78.8, yaw: 0.4, state: 'talk' }, { x: 2.7, z: 56.2, yaw: -2, state: 'armsFolded' }] });
  if (!village) for (const n of rich >= 3 ? [0, 1] : [0]) hands.push({ role: 'carter', kind: 'dockworker', posts: [{ x: -0.9 + n * 1.9, z: 76.5 - n * 5, yaw: 0, state: 'wheelStand', load: true }, { x: -0.7 + n * 1.5, z: 35.5 - n * 3, yaw: Math.PI, state: 'interact', unload: true }] });
  // Boys run the length of the pier to look at whatever has come in.
  for (let n = 0; n < (village ? 3 : 2); n++) hands.push({ role: 'child', kind: 'child', female: n === 1, posts: [[2.9, 69], [-2.2, 58], [2.4, 80.5], [1.2, 47.5], [-1.8, 71]].map(([x, z], i) => ({ x: x + n * 0.75 - 0.4, z: z + n * 0.9, yaw: x > 0 ? W : -W, state: ['idle', 'cheer', 'talk', 'idle', 'cheer'][(i + n) % 5], brief: i % 2 > 0 })) });

  // Boats keep off anything built out into the water.
  const blocked = (x, z, pad) => (layout.shore || []).some((f) => (f.pts || []).some((p, i, a) => { const q = a[i + 1] || p, dx = q.x - p.x, dz = q.z - p.z, t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p.x + dx * t - x, p.z + dz * t - z) < pad; }));
  const boats = COURSE.some(([x, z]) => blocked(x, z, 6)) ? [] : [{ at: 0 }, { at: 0.5 }];
  if (boats.length) clutter.push({ x: STORE[0][0], z: (STORE[0][1] + STORE[1][1]) / 2, r: 0.6 }); // where the casks are set down
  if (!blocked(FISHING.x, FISHING.z, 7)) boats.push({ still: true, ...FISHING });
  if (village) for (const h of hands) { if (h.kind === 'child') h.scale = 0.74; h.kind = 'native'; } // a village's children are its own
  if (layout.folk || layout.few) { // too few of them for a waterfront: one man fishing, one who saw your sail, and one boat
    const keep = hands.filter((h) => h.role === 'angler').slice(0, 1).concat(hands.filter((h) => h.hails)); if (layout.folk) for (const h of keep) { h.kind = layout.local; if (h.role === 'native') h.role = layout.folk === 'soldiers' ? 'guard' : 'sailor'; }
    return { hands: keep, pieces: pieces.filter((p) => p.id !== 'fishtable'), clutter, boats: boats.filter((b) => b.still) };
  }
  return { hands, pieces, clutter, boats };
}

/** Even steps along the closed course, for a boat that keeps her way on. */
export function trackOf(points, step = 0.5) {
  const n = points.length, out = [], P = (i) => points[(i + n) % n]; let last = null, d = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < 40; j++) {
    const t = j / 40, a = P(i - 1), b = P(i), c = P(i + 1), e = P(i + 2), f = (k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - e[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + e[k]) * t ** 3), p = [f(0), f(1)];
    if (last) d += Math.hypot(p[0] - last[0], p[1] - last[1]); last = p; if (!out.length || d >= step) { out.push({ x: p[0], z: p[1] }); d = 0; }
  }
  return out;
}

const REST = 22, V = new Vector3(), Q = new Quaternion(), ONE = Vector3.One(), CASK = new Vector3(0.5, 0.5, 0.5), mA = new Matrix(), mB = new Matrix();
const aim = (held, id, from, to) => { const d = to.subtract(from).normalize(); Quaternion.RotationYawPitchRollToRef(Math.atan2(d.x, d.z), -Math.asin(Math.max(-1, Math.min(1, d.y))), 0, Q); Matrix.ComposeToRef(ONE, Q, from, mB); held.put(id, mB); };

/** The boats themselves, and whoever is in them. */
export class HarbourBoats {
  constructor({ scene, root, layout, plan, makePerson, heightAt = () => 1.6 }) {
    this.scene = scene; this.root = root; this.village = !!layout.isVillage; this.held = new Held(scene, root); this.track = trackOf(COURSE); this.time = 0; this.boats = [];
    const r = new RNG(layout.portId, 'boats'), paints = [[0.16, 0.3, 0.36], [0.42, 0.12, 0.09], [0.5, 0.46, 0.36], [0.12, 0.2, 0.13]];
    // Once round, with a rest at the pier head: everyone on the same clock, so two never want the landing at once.
    this.lap = this.track.length * 0.5 / (this.village ? 1.35 : 1.15) + REST;
    this.heightAt = heightAt; this.porters = plan.boats.some((b) => !b.still) ? [0, 1].map((j) => { const c = makePerson({ kind: this.village ? 'native' : 'dockworker', name: `${layout.portId}_porter${j}`, minimalGear: true }); c.root.parent = root; c.auto = false; return { c, yaw: 0 }; }) : [];
    plan.boats.forEach((b, i) => {
      const k = new Kit().place(0, 0, 0); if (this.village) dugout(k, 5.6, [0, 0], false); else boat(k, b.still ? 4.2 : 4.9, 1.65, paints[(i + r.int(0, 3)) % 4], { oars: false });
      const who = makePerson({ kind: this.village ? 'native' : b.still ? 'fisher' : ['sailor', 'dockworker'][i % 2], name: `${layout.portId}_boat${i}`, minimalGear: true }); who.root.parent = root; who.setBaseState?.(b.still ? 'angle' : this.village ? 'paddle' : 'row');
      const meshes = k.build(scene, root, `boat_${layout.portId}_${i}`); for (const m of meshes) m.metadata = { ...(m.metadata || {}), noMerge: true, afloat: true };
      meshes.push(dryLid(scene, root, this.village ? RIMS.dugout(5.6) : RIMS.boat(b.still ? 4.2 : 4.9, 1.65), `boatLid_${i}`));
      this.boats.push({ ...b, who, meshes, x: b.x || 0, z: b.z || 0, yaw: 1.2, way: 0, laden: false });
    });
  }
  /** Where a boat is at a time: rest at the landing, then round the course easing in and out. */
  place(b, t) {
    const s = ((t / this.lap + b.at) % 1) * this.lap - REST, n = this.track.length, span = this.lap - REST;
    if (s <= 0) return { u: 0, way: 0 };
    const k = s / span, soft = 0.05, e = k < soft ? k * k / (2 * soft) : k > 1 - soft ? 1 - soft - (1 - k) ** 2 / (2 * soft) : k - soft / 2; return { u: Math.min(n - 1e-3, e / (1 - soft) * n), way: Math.min(1, k / soft, (1 - k) / soft), home: k > 0.5 };
  }
  /** Hulls for the sea to break round. */
  get traffic() { const o = this.root.getAbsolutePosition(); return this.boats.filter((b) => b.meshes[0]?.isEnabled()).map((b) => ({ x: o.x + b.x, z: o.z + b.z, heading: b.yaw, length: this.village ? 5.6 : b.still ? 4.2 : 4.9, beam: this.village ? 0.9 : 1.65, wake: b.still ? 0 : (b.way || 0) * 0.62 })); }
  /** The two at the pier head, and the casks that pass through their hands. */
  handle(dt, idle, o, player) {
    const half = this.lap / 2, phase = this.time % this.lap, landing = phase < half, since = landing ? phase : phase - half, boat = this.boats.find((b) => b.at === (landing ? 0 : 0.5));
    this.porters.forEach((q, j) => {
      const c = q.c, w = { ...porter(j, since, landing) }; c.setEnabled(!idle);
      // They keep their time and give up their line: a step to the side for the captain, or for each other, and back again.
      const off = q.off ||= { x: 0, z: 0 }, other = this.porters[1 - j], s = Math.sin(w.yaw), k = Math.cos(w.yaw), carry = w.state === 'workCarry'; let ax = 0, az = 0;
      for (const [p, r] of [[player, carry ? 1.7 : 1.0], [carry && other?.at, 1.1]]) { if (!p) continue; const ex = p.x - w.x, ez = p.z - w.z, on = ex * s + ez * k, by = ex * k - ez * s; if (on < -0.8 || on > r + 0.5 || Math.abs(by) > r * 0.62) continue; const go = (by > 0 ? -1 : 1) * (r * 0.62 - Math.abs(by)) * Math.min(1, (r + 0.5 - on) * 1.4); ax += k * go; az -= s * go; }
      const h0 = this.heightAt(w.x, w.z); if (Math.abs(this.heightAt(w.x + ax, w.z + az) - h0) > 0.3) { ax = -ax; az = -az; if (Math.abs(this.heightAt(w.x + ax, w.z + az) - h0) > 0.3) ax = az = 0; }
      const ease = Math.min(1, dt * 4); off.x += (ax - off.x) * ease; off.z += (az - off.z) * ease; w.x += off.x; w.z += off.z; q.at = { x: w.x, z: w.z };
      let d = (w.yaw - q.yaw) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; q.yaw += d * Math.min(1, dt * 6);
      if (c.state !== w.state) { c.setBaseState?.(w.state); c.setState?.(w.state); } c.setPosition(w.x, this.heightAt(w.x, w.z) + 0.02, w.z); c.setRotation(q.yaw); c.update(dt, w.state === 'workCarry' ? 0.3 : 0, 0);
      const ground = this.heightAt(STORE[j][0], STORE[j][1]), store = V.set(o.x + STORE[j][0], o.y + ground, o.z + STORE[j][1]).clone(), aboard = boat && this.berth(boat, j, o), from = landing ? aboard : store, to = landing ? store : aboard;
      c.handMatrix('l', mB); const arms = mB.getTranslation(); c.handMatrix('r', mB); arms.addInPlace(mB.getTranslation()).scaleInPlace(0.5); arms.y -= this.village ? 0.1 : 0.2; arms.x += Math.sin(q.yaw) * 0.16; arms.z += Math.cos(q.yaw) * 0.16;
      if (w.cask >= 2 && !landing || !from || !to) return; // gone with the boat
      const at = idle ? store : w.cask <= 1 ? Vector3.Lerp(from, arms, w.cask) : Vector3.Lerp(arms, to, w.cask - 1);
      Matrix.ComposeToRef(this.village ? ONE : CASK, Quaternion.RotationYawPitchRoll(w.cask === 1 ? q.yaw : 0.3 + j, 0, 0), at, mB); this.held.put(this.village ? 'basket' : 'barrel', mB);
    });
  }
  /** Where cask `j` rides in a boat. The nearer end is the porter's own. */
  berth(b, j, o) {
    const s = Math.sin(b.yaw), k = Math.cos(b.yaw), ends = this.village ? [0.9, -1.9] : [1.25, -1.3], e = ends[(s * ends[0] < s * ends[1]) === (j === 0) ? 0 : 1];
    return new Vector3(o.x + b.x + s * e, o.y + (b.y || 0) + (this.village ? 0.12 : 0.16), o.z + b.z + k * e);
  }
  update(dt, { night = false, storm = 0, player = null } = {}, camera = null) {
    const o = this.root.getAbsolutePosition(), idle = night || storm > 0.55; if (!idle) this.time += dt; this.clock = (this.clock || 0) + dt; this.held.begin();
    for (const b of this.boats) {
      const c = b.who, t = this.clock, away = idle && (b.still || this.place(b, this.time).way > 0); // laid up for the night, out of sight
      for (const m of b.meshes) m.setEnabled(!away); c.setEnabled(!idle); if (away) continue;
      if (!b.still) {
        const p = this.place(b, this.time), n = this.track.length, i = Math.floor(p.u), f = p.u - i, A = this.track[i % n], B = this.track[(i + 1) % n], C = this.track[(i + 5) % n]; b.x = A.x + (B.x - A.x) * f; b.z = A.z + (B.z - A.z) * f; b.way = p.way;
        const want = Math.atan2(C.x - A.x, C.z - A.z); let d = (want - b.yaw) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; b.yaw += b.set ? d * Math.min(1, dt * 1.6) : d; b.set = true; b.laden = p.way > 0 && !!p.home === (b.at === 0); // one brings casks in, the other takes them out
        const state = p.way > 0.08 ? (this.village ? 'paddle' : 'row') : 'sit'; if (c.state !== state) c.setBaseState(state);
      }
      const far = camera && Math.hypot(camera.globalPosition.x - o.x - b.x, camera.globalPosition.z - o.z - b.z) > 170;
      const on = this.sea ? lie(this.sea, o.x + b.x, o.z + b.z, b.yaw, 1.6) : { y: 0, pitch: 0, heel: 0 }, swell = on.y * 0.85, y = swell + (this.village ? -0.16 : -0.2), roll = on.heel, pitch = on.pitch; // she lies as the water lies
      b.y = y; for (const m of b.meshes) { m.position.set(b.x, y, b.z); m.rotation.set(pitch, b.yaw, roll); }
      const s = Math.sin(b.yaw), k = Math.cos(b.yaw), seat = this.village ? -0.9 : 0, facing = this.village || b.still ? b.yaw : b.yaw + Math.PI, back = this.village ? 0.28 : b.still ? 0.12 : -0.12; // an oarsman sits with his back to where he is going
      c.setPosition(b.x + s * (seat + back), y + (this.village ? -0.1 : 0), b.z + k * (seat + back)); c.setRotation(facing); c.update(dt, 0, 0);
      if (far) continue;
      Matrix.ComposeToRef(ONE, Quaternion.RotationYawPitchRoll(b.yaw, pitch, roll), V.set(o.x + b.x, o.y + y, o.z + b.z), mA); const at = (x, h, z) => Vector3.TransformCoordinates(new Vector3(x, h, z), mA);
      if (b.still) { castLine(this.held, c, facing, o.y + swell); continue; }
      if (b.laden) for (const [x, z, a] of this.village ? [[0, 0.9, 0], [0, -1.9, 1]] : [[0, 1.25, 0.3], [0, -1.3, 1.2]]) { Matrix.ComposeToRef(this.village ? ONE : CASK, Quaternion.RotationYawPitchRoll(b.yaw + a, 0, 0), at(x, this.village ? 0.12 : 0.16, z), mB); this.held.put(this.village ? 'basket' : 'barrel', mB); }
      if (c.state === 'row') for (const side of ['l', 'r']) { c.handMatrix(side, mB); const h = mB.getTranslation(), e = side === 'r' ? -1 : 1, lock = at(e * 0.84, 0.76, -0.42); aim(this.held, 'oar', h, lock); }
      else if (c.state === 'paddle') { c.handMatrix('l', mB); const top = mB.getTranslation(); c.handMatrix('r', mB); aim(this.held, 'paddle', top, mB.getTranslation()); }
      else if (!this.village) for (const e of [-1, 1]) aim(this.held, 'oar', at(e * 0.45, 0.6, -1.5), at(e * 0.45, 0.62, 1)); // shipped
    }
    if (this.porters.length) this.handle(dt, idle, o, player);
    this.held.end();
  }
  dispose() { this.held.dispose(); for (const q of this.porters) q.c.dispose?.(); for (const b of this.boats) { b.who.dispose?.(); for (const m of b.meshes) m.dispose(); } this.boats.length = 0; }
}
