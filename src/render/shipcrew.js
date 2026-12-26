// The hands on every ship in sight. Each hull is manned from its real crew: they
// stand about and pace the deck under way, go to the guns when it comes to it,
// and there are fewer of them on their feet as the crew is cut down. When sail is
// made or shortened they go up the shrouds and out along the yards to do it.
import { RNG } from '../core/rng.js';
import { Errand, berth, furlOf, watchBill } from '../sim/topmen.js';
import { Crowd, peopleReady } from './people.js';
import { Quaternion, Vector3 } from '@babylonjs/core';

const NEAR = 230, FAR = 320, LAND = 3.2; // metres: man a ship, let her go; and the least room for a walk
export const muster = (length, crew, max) => Math.max(1, Math.round(Math.min(14, 3 + length * 0.27) * (0.4 + 0.6 * Math.max(0, Math.min(1, crew / Math.max(1, max))))));

/** Places on a deck: somewhere to steer from, places to stand, and walks with no step a man could not take. */
export function stations(vis, rng) {
  const spots = (vis.clearings?.(1.1, 44) || []).map(([x, z, y]) => ({ x, y, z })), apart = [];
  for (const s of spots) if (apart.every((o) => Math.hypot(o.x - s.x, o.z - s.z) > 1.5)) apart.push(s);
  const walk = (a, b) => { const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.3); let last = vis.floorAt(a.x, a.z); for (let i = 1; i <= n; i++) { const y = vis.floorAt(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n); if (Math.abs(y - last) > 0.32) return false; last = y; } return true; };
  const walks = []; for (const a of apart) for (const b of apart) if (a.z < b.z && Math.hypot(a.x - b.x, a.z - b.z) > LAND && walk(a, b)) walks.push([a, b]);
  const helm = apart.length ? apart.reduce((p, q) => (q.z < p.z ? q : p)) : null, stand = apart.filter((s) => s !== helm); for (let i = stand.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [stand[i], stand[j]] = [stand[j], stand[i]]; }
  // Beside a gun, if the guns are on the open deck; if they are below, nobody is seen at them.
  const guns = [-1, 1].map((side) => (vis.gunPorts?.(side) || []).map(([x, y, z]) => { const X = x - side * 1.15, f = vis.floorAt(X, z); return { x: X, y: f, z, yaw: side * Math.PI / 2, rise: y - f }; }).filter((g) => g.rise > 0.1 && g.rise < 1.6 && Math.abs(g.x) > 0.3));
  return { helm, stand, walks, guns: { [-1]: guns[0], 1: guns[1] } };
}

const CAP = { high: 26, medium: 14, low: 6 }, place = { p: new Vector3(), q: new Quaternion(), state: 'idle', phase: null }, turn = new Vector3();
const EASY = ['armsFolded', 'idle', 'talk', 'workFix', 'idle', 'armsFolded', 'talk'];
export class ShipHands {
  constructor(scene) { this.scene = scene; this.crowd = null; this.ships = new Map(); this.clock = 0; this.bodies = []; }

  /** `list`: { key, vis, crew, max, nation, own, fight } for every ship that might be seen; fight is the side engaged, or 0. */
  update(dt, list, camera, { range = NEAR } = {}) {
    if (!peopleReady()) return; this.crowd ||= new Crowd(this.scene); this.clock += dt; const c = camera.globalPosition, live = new Set();
    for (const e of list) {
      const p = e.vis.root.position, d = Math.hypot(p.x - c.x, p.z - c.z); let s = this.ships.get(e.vis);
      if (d > (s ? FAR : range) || !e.vis.root.isEnabled()) continue;
      if (!s) { if (this.ships.size >= 6 || !e.vis.clearings || e.vis.crew?.length) continue; const rng = new RNG(String(e.key), 'hands'); s = { e, rng, at: stations(e.vis, rng), men: [], first: null }; this.ships.set(e.vis, s); }
      live.add(e.vis); s.e = e; this._man(s); this._orders(s); this._work(s, dt);
    }
    for (const [v, s] of this.ships) if (!live.has(v)) { this._pay(s); this.ships.delete(v); }
    this.crowd.render(camera, range);
  }

  /** One man a frame until she has her number; when the crew falls, so do they, and there are never more in sight than are aboard. */
  _man(s) {
    const { e } = s, want = Math.min(muster(e.vis.cls.length, e.crew, e.max), 1 + s.at.stand.length), all = s.men.filter((m) => !m.down), up = all.filter((m) => m.post !== 'top'), tops = this._perches(s), high = all.length - up.length;
    if (up.length < want && all.length < e.crew && s.men.length < 20 && !(s.lost && !e.own)) this._sign(s);
    else if (up.length > want + 1 || all.length > Math.max(0, Math.ceil(e.crew))) { const m = up.filter((q) => q.post !== 'helm').pop() || all.at(-1); if (m) { m.down = 9; s.lost = true; m.c.setBaseState('death'); if (m.job?.leg && m.y > e.vis.floorAt(m.x, m.z) + 1) m.fall = 0.01; } }
    else if (high < tops.length && !s.lost) this._station(s, tops.find((t) => !all.some((m) => m.perch?.m === t.m && m.perch.n === t.n)));
  }
  /** Who lives in the tops under way: a lookout at the highest, and topmen by every topsail. */
  _perches(s) {
    const { e } = s, A = e.vis.aloft; if (e.sail == null || !A || e.crew < 6) return []; const out = A.tops.slice(0, 1).map((m) => ({ m, n: 0 }));
    for (const y of A.yards) if (y.high) for (const n of e.own ? [1, 2] : [1]) out.push({ m: y.m, n }); return out.filter((t) => A.standing(t.m));
  }
  _station(s, perch) {
    if (!perch) return; const { e, rng } = s, n = s.high = (s.high || 0) + 1, at = e.vis.aloft.perch(perch.m, perch.n), c = this.crowd.actor({ kind: e.nation === 'Pirate' ? 'pirate' : 'sailor', person: n % 2 ? 'topman' : null, name: `top_${e.key}_${n}` }); c.aboard = e.vis.root;
    const m = { c, post: 'top', perch, n: 40 + n, x: at.x, y: at.y, z: at.z, yaw: perch.n === 0 ? 0 : (perch.n % 2 ? 1 : -1) * rng.float(1.2, 2.4), t: 0, spot: { x: at.x, y: at.y, z: at.z } }; m.easy = perch.n === 0 ? 'topWatch' : ['idle', 'armsFolded', 'talk'][n % 3]; c.setBaseState(m.easy); s.men.push(m);
  }
  /** The captain has made up his mind: send hands to whichever yards it concerns. */
  _orders(s) {
    const { e } = s, A = e.vis.aloft, was = s.sail; if (e.sail == null || !A) { s.sail = null; return; } if (was === e.sail) return; s.sail = e.sail; if (was == null) return;
    const yards = A.yards.filter((y) => A.standing(y.m)).map((y) => { const q = A.rig.sails[y.sail], to = furlOf(e.sail, q.level, q.of); return { ...y, by: to - furlOf(was, q.level, q.of) }; }).filter((y) => Math.abs(y.by) > 0.1);
    const free = s.men.filter((m) => !m.down && m.post !== 'helm' && m.perch?.n !== 0), low = yards.filter((y) => !y.high), deck = free.filter((m) => m.post !== 'top');
    const send = (men, list) => { const bill = watchBill(men.length, list), many = (b) => bill.filter((q) => q.yard === b.yard && q.side === b.side).length; bill.forEach((b, i) => this._send(s, men[i], b, many(b))); };
    for (const y of yards) if (y.high) send(free.filter((m) => m.perch?.m === y.m), [y]);
    if (!e.fight && low.length) send(deck.sort((a, b) => Math.abs(a.z - b.z)).slice(0, Math.min(low.length * 4, Math.ceil(deck.length * 0.6))), low); // with the guns manned nobody can be spared from the deck
  }
  _send(s, m, { yard, side, rank }, many) {
    const A = s.e.vis.aloft, along = berth(yard.half, rank, many); if (yard.by < 0) A.rig.await(yard.sail, s.e.fight ? 2 : 6); m.sail = yard.sail;
    if (m.job && m.yard?.sail === yard.sail) { m.job.again(7 + (m.n % 4)); return; } if (m.job) return; // busy at the other yard
    const go = () => new Errand(A.road(m, yard, side, along, m.c.size, ((m.n * 7) % 5) / 2.5 - 1), { delay: m.post === 'top' ? rank * 1.3 + (m.n % 3) * 0.25 : 0, spry: 0.92 + (m.n % 5) * 0.05, work: 7 + (m.n % 4) });
    m.yard = yard; if (m.post === 'top') { m.job = go(); return; }
    const foot = A.foot(yard.m, side); if (!foot) return; m.job = { at: 'mustering', wait: rank * 1.5, foot, go, again() {}, t: 0 };
  }
  _sign(s) {
    const { e, rng, at } = s, n = s.men.length, helm = n === 0 && at.helm, kinds = e.nation === 'Pirate' ? ['pirate', 'sailor', 'crew'] : e.navy ? ['sailor', 'soldier', 'crew'] : ['sailor', 'crew', 'dockworker'];
    const spot = helm || at.stand[(n - 1) % Math.max(1, at.stand.length)]; if (!spot) return;
    const c = this.crowd.actor({ kind: helm ? (e.nation === 'Pirate' ? 'pirate' : 'merchant') : kinds[n % kinds.length], name: `hand_${e.key}_${n}` }); c.aboard = e.vis.root;
    const m = { c, post: helm ? 'helm' : n % 3 === 1 && at.walks.length ? 'walk' : 'stand', x: spot.x, z: spot.z, y: spot.y, yaw: helm ? 0 : rng.float(0, 6.28), t: rng.float(0, 5), n, spot };
    if (m.post === 'stand') m.yaw = Math.abs(spot.x) > e.vis.cls.beam * 0.16 ? Math.sign(spot.x) * Math.PI / 2 + rng.float(-0.4, 0.4) : m.yaw; // by the rail, look over it
    if (m.post === 'walk') { m.walk = at.walks[Math.floor(rng.next() * at.walks.length)]; m.x = m.walk[0].x; m.z = m.walk[0].z; }
    m.easy = helm ? 'idle' : EASY[(n * 3 + Math.floor(rng.next() * 3)) % EASY.length]; c.setBaseState(m.easy); s.men.push(m);
  }
  /** Everything above the deck. Returns true while it has charge of him. */
  _aloft(s, m, dt) {
    const v = s.e.vis, c = m.c, A = v.aloft;
    if (m.fall != null) { // he has lost his hold, or his mast
      m.fall += dt; m.vy = (m.vy || 0) - 9.8 * dt; m.y += m.vy * dt; m.x += Math.sign(m.x || 1) * dt * 1.6; const floor = v.floorAt(m.x, m.z), deck = floor > 0 && Math.abs(m.x) < v.cls.beam * 0.42 ? floor : -4;
      if (m.y <= deck) { m.y = deck; m.fall = null; if (deck < 0) m.down = 0.01; } c.root.rotation.set(0, c.root.rotation.y, 0); c.key = null; c.setPosition(m.x, m.y, m.z); c.update(dt); return true;
    }
    if (m.down) return false;
    const mast = m.yard && m.job?.leg ? m.yard.m : m.perch?.m; if (mast && !A.standing(mast)) { m.down = 9; m.fall = 0; s.lost = true; c.setBaseState('death'); return true; }
    const j = m.job; if (!j) { if (m.post !== 'top') return false; const w = m.yaw + (m.perch.n ? Math.sin(this.clock * 0.11 + m.n) * 0.5 : 0); if (c.state !== m.easy) c.setBaseState(m.easy); c.setPosition(m.spot.x, m.spot.y, m.spot.z); c.root.rotation.set(0, w, 0); c.update(dt); return true; }
    if (j.at === 'mustering') { if ((j.t += dt) > 14 || Math.hypot(j.foot.x - m.x, j.foot.z - m.z) < 0.35 || (m.stuck > 1.2 && m.stuckAt === j.foot.z)) { if ((j.wait -= dt) <= 0) { m.yaw0 = m.yaw; m.job = j.go({ ...m, yaw: m.now }); } } return false; }
    const at = j.update(dt), working = at === 'working', leg = j.leg; leg.at(j.s, place); if (working) A.rig.hand(m.yard.sail, dt);
    if (at === 'home') { m.job = null; c.key = null; c.root.rotation.set(0, m.now ?? m.yaw, 0); c.setBaseState(m.easy); return true; }
    const state = working ? ((m.n + Math.floor(j.work / 3.4)) % 3 ? 'yardHaul' : 'yardTie') : place.state; if (c.state !== state) c.setBaseState(state); c.key = working || j.delay > 0 ? null : place.phase;
    m.x = place.p.x; m.y = place.p.y; m.z = place.p.z; place.q.toEulerAnglesToRef(turn); c.setPosition(m.x, m.y, m.z); if (!(j.delay > 0)) c.root.rotation.copyFrom(turn); c.update(dt); return true;
  }
  _work(s, dt) {
    const { e } = s, v = e.vis, alarm = v.sinking, guns = e.fight ? s.at.guns[e.fight] || [] : [];
    for (let i = s.men.length - 1; i >= 0; i--) {
      const m = s.men[i], c = m.c; let goal = null, state = m.easy, pace = 1.1, face = m.yaw;
      if ((m.job || m.post === 'top' || m.fall != null) && this._aloft(s, m, dt)) continue;
      if (m.down) { if (!e.fight || m.down < 1 || s.men.length > 17) m.down -= dt; // nobody has time for them while the guns are going
        if (m.down <= 0.1) { c.dispose(); s.men.splice(i, 1); continue; } c.setPosition(m.x, m.y, m.z); c.update(dt); continue; }
      if (m.job) { goal = m.job.foot; pace = 3; } else if (alarm) { goal = s.at.walks.length ? s.at.walks[(m.n + Math.floor(this.clock / 3)) % s.at.walks.length][m.n % 2] : null; pace = 3.4; }
      else if (e.fight) {
        const g = m.post !== 'helm' && m.n <= guns.length * 2 ? guns[(m.n - 1) % guns.length] : null; // two to a gun; the rest keep down
        if (g) { goal = { x: g.x - e.fight * (m.n > guns.length ? 0.7 : 0), z: g.z + (m.n > guns.length ? 0.75 : -0.6) }; pace = 3; face = g.yaw; const k = (this.clock * 0.3 + m.n * 0.37) % 1; state = k < 0.4 ? 'workPush' : k < 0.75 ? 'crouch' : 'interact'; }
        else if (m.post === 'walk') { goal = m.spot; state = 'crouch'; pace = 3; } else if (m.post === 'stand') state = m.n % 2 ? 'crouch' : 'armsFolded';
      }
      if (!goal && m.post === 'walk') { goal = m.walk[m.leg ? 1 : 0]; if (Math.hypot(goal.x - m.x, goal.z - m.z) < 0.3) { m.t -= dt; if (m.t < 0) { m.leg = !m.leg; m.t = s.rng.float(1, 7); } state = 'idle'; } }
      else if (!goal) goal = m.spot;
      const dx = goal.x - m.x, dz = goal.z - m.z, d = Math.hypot(dx, dz);
      if (m.cheer > 0) { m.cheer -= dt; state = 'cheer'; }
      else if (d > 0.25 && !(m.stuck > 1.2 && m.stuckAt === goal.z)) {
        const ox = m.x, oz = m.z; if (m.stuckAt !== goal.z) { m.stuckAt = goal.z; m.stuck = 0; }
        const st = Math.min(d, pace * dt), nx = m.x + dx / d * st, nz = m.z + dz / d * st, y = v.floorAt(nx, nz), foot = v.floorAt(m.x, m.z);
        if (Math.abs(y - foot) < 0.4) { m.x = nx; m.z = nz; state = pace > 2 ? 'run' : 'walk'; face = Math.atan2(dx, dz); } else { const side = m.x > 0 ? -1 : 1, sx = m.x + side * st; if (Math.abs(v.floorAt(sx, m.z) - foot) < 0.4) m.x = sx; } // round the hatch
        if (Math.hypot(goal.x - m.x, goal.z - m.z) > d - st * 0.3 || Math.hypot(m.x - ox, m.z - oz) < st * 0.3) m.stuck += dt; // no way through: he does his work where he is
      }
      let q = (face - (m.now ?? face)) % 6.2832; if (q > Math.PI) q -= 6.2832; if (q < -Math.PI) q += 6.2832; m.now = (m.now ?? face) + q * Math.min(1, dt * 7);
      m.y += (v.floorAt(m.x, m.z) - m.y) * Math.min(1, dt * 12); if (state !== c.state && !(state === 'cheer' && c.state === 'cheer')) c.setBaseState(state);
      c.setPosition(m.x, m.y, m.z); c.setRotation(m.now); c.update(dt, state === 'walk' ? 0.4 : state === 'run' ? 0.9 : 0);
    }
  }
  /** Hats off along the deck. */
  cheer(vis) { for (const m of this.ships.get(vis)?.men || []) if (!m.down && !m.job) m.cheer = 1.5 + (m.n % 4) * 0.35; }
  _pay(s) { for (const m of s.men) m.c.dispose(); s.men.length = 0; }
  /** One of the fallen, who stays where he fell. The same name is the same man, in the same clothes. */
  lay({ name, kind, person = null, node, x, y, z, yaw = 0, fresh = false }, quality = 'high') {
    if (!peopleReady()) return null; this.crowd ||= new Crowd(this.scene); const c = this.crowd.actor({ name, kind, person }); c.aboard = node; c.setPosition(x, y, z); c.setRotation(yaw); c.setBaseState('death'); if (!fresh) { c.t = 60; c.fade = 0; } c.update(0);
    const b = { c, node, x, z }; this.bodies.push(b); while (this.bodies.length > CAP[quality]) this.bodies.shift().c.dispose(); return b;
  }
  /** While a boarding goes on: nobody but the fallen is ours to draw. */
  wake(dt, camera) { if (!this.bodies.length) return; for (const b of this.bodies) b.c.update(dt); this.crowd.render(camera, 90); }
  bury() { for (const b of this.bodies) b.c.dispose(); this.bodies.length = 0; }
  casters() { return this.crowd?.casters() || []; }
  /** Everybody below: for the scenes that people a deck themselves. */
  clear() { for (const s of this.ships.values()) this._pay(s); this.ships.clear(); for (const m of this.crowd?.casters() || []) m.setEnabled(false); }
}
