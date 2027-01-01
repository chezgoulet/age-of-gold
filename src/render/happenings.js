// Stages what sim/happenings.js decides: puts up the crate, the track or the
// drum, walks the players on, and lets the town gather round to look.
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core';
import { RNG } from '../core/rng.js';
import { Held } from './townlife.js';
import { Arms } from './fieldops.js';
import { reformed } from '../sim/towns.js';
import { Auction, CrabRace, CRABS, HAPPENINGS, choose, headlines, storyFor } from '../sim/happenings.js';

const TAU = Math.PI * 2, m = new Matrix(), q = new Quaternion(), s1 = new Vector3(), at = new Vector3();
/** Open ground for a ring of people, as near as may be to where a captain comes in. Null when a town has none. */
export function stageGround(layout, nav) {
  const sq = layout.plan?.square; if (!sq) return null; let best = null, bd = 1e9;
  const open = (x, z, R) => { for (let k = 0; k < 20; k++) { const a = k / 20 * TAU; for (const r of [0.01, R * 0.5, R]) if (!nav.free(x + Math.cos(a) * r, z + Math.sin(a) * r)) return false; } return true; };
  for (const R of [4.6, 3.8, 3.1]) { for (let x = sq.x - sq.w / 2 + 2; x <= sq.x + sq.w / 2 - 2; x += 1.25) for (let z = sq.z - sq.d / 2 + 2; z <= sq.z + sq.d / 2 - 2; z += 1.25) { const d = Math.hypot(x - 3, z - (sq.z + sq.d * 0.24)); if (d < bd && open(x, z, R)) { bd = d; best = { x, z, R }; } } if (best) return best; }
  return null;
}
// Who takes part, where they stand (metres from the middle, +z towards the harbour), and what they do.
const CAST = {
  crier: () => [{ kind: 'merchant', role: 'crier', x: 0, z: 0, state: 'talk', lift: 0.44, prop: 'handbell' }],
  auction: () => [{ kind: 'merchant', role: 'auctioneer', x: 0, z: 0, state: 'talk', lift: 0.44, prop: 'hammer' }, { kind: 'dockworker', role: 'porter', x: 1.9, z: -0.5, state: 'armsFolded' }, { kind: 'patrician', role: 'clerk', x: -1.6, z: -0.6, state: 'idle' }],
  crabs: () => [{ kind: 'scoundrel', role: 'tout', x: 0, z: -1.5, state: 'talk' }, { kind: 'sailor', role: 'handler', x: -2.2, z: -0.7, state: 'workFix', yaw: 1.2 }],
  fiddle: () => [{ kind: 'musician', role: 'musician', x: -0.7, z: -1.9, state: 'sit', prop: 'cittern', stool: true }, { kind: 'sailor', role: 'drummer', x: 0.8, z: -1.8, state: 'workFix', prop: 'drum' }, ...[0, 1, 2].flatMap((k) => { const a = k / 3 * TAU, X = Math.cos(a) * 1.35, Z = Math.sin(a) * 1.1 + 0.35; return [{ kind: 'sailor', role: 'dancer', x: X, z: Z, state: 'dance', yaw: a }, { kind: 'vendor', female: true, role: 'dancer', x: X + 0.85 * Math.sin(a), z: Z + 0.85 * Math.cos(a), state: 'dance', yaw: a + Math.PI }]; })],
  drill: () => [{ kind: 'guard', role: 'sergeant', x: -2.7, z: 0.9, state: 'talk', yaw: 1.9 }, ...Array.from({ length: 6 }, (_, i) => ({ kind: 'soldier', role: 'soldier', x: (i % 3) * 1.55 - 0.9, z: i < 3 ? 0.5 : -1.3, state: 'guardUp', yaw: 0, blade: true }))],
  sermon: () => [{ kind: 'priest', role: 'priest', x: 0, z: -0.6, state: 'talk', lift: 0.44 }],
  story: () => [{ kind: 'native', role: 'elder', x: 0, z: -0.6, state: 'sitTalk', stool: true }],
  areito: () => [{ kind: 'native', role: 'drummer', x: 0, z: 0, state: 'workFix', prop: 'drum' }, ...Array.from({ length: 9 }, (_, i) => ({ kind: 'native', female: i % 2 === 1, role: 'dancer', ring: i / 9 * TAU, x: 0, z: 0, state: 'dance' }))],
};
const SAY = {
  sermon: ['Consider the pelican, which has a large mouth and says nothing.', 'You ask me who is my neighbour. You know very well who. You owe him for the goat.', 'The sea gave up its dead, and it was not pleased to be asked.', 'I see the back of the crowd is leaving. God sees it also.'],
  drill: ['Point! Recover! That was a hat, soldier, not a Spaniard!', 'Together! You are a wall! Walls do not scratch!', 'Again. And this time with the pointed end.', 'Left foot. Your other left foot. Mother of God.'],
  fiddle: ['Again! Again! Faster!', 'Mind the drum!', 'Take a hand, somebody, she is winning!'], crowd: ['Go on!', 'Ha! Did you see that?', 'Shh, I cannot hear.', 'My cousin does this better.', 'Whose child is this?'],
  patter: ['Look at the legs on that! All eight of them!', 'Your money, sir, looks lonely.', 'No refunds, no credit, no boiling.'],
};

export class Stage {
  constructor({ scene, root, layout, prof, port, life, fauna, makePerson, heightAt }) {
    Object.assign(this, { scene, root, layout, prof, port, life, fauna, makePerson, heightAt }); this.rng = new RNG(port.id, `stage${Math.floor(Math.random() * 1e6)}`); this.ground = stageGround(layout, life.nav); this.now = null; this.rest = 0; this.first = true; this.clock = 0; this.beat = 0; this.heard = [];
    this.held = new Held(scene, root); this.blades = null; this.crabs = [];
  }
  get dead() { return !this.ground; }
  start(kind) {
    const G = this.ground, L = this.life, H = HAPPENINGS[kind], first = this.first; if (!G || !H) return null; this.stop(); this.first = false;
    const n = (this.now = { kind, name: H.name, x: G.x, z: G.z, left: H.last * (0.85 + this.rng.next() * 0.3), cast: [], watch: [], t: 0, line: 0 }), quarter = kind === 'story' || kind === 'sermon' ? 0.9 : 1.0;
    CAST[kind]().forEach((c, i) => {
      const x = G.x + (c.ring != null ? Math.cos(c.ring) * 2.2 : c.x), z = G.z + (c.ring != null ? Math.sin(c.ring) * 2.2 : c.z), female = !!c.female, ch = this.makePerson({ kind: c.kind, name: `${this.port.id}_${kind}${i}`, female, color: c.kind === 'soldier' || c.kind === 'guard' ? this.prof.ownerColors.coat : null, minimalGear: true });
      ch.root.parent = this.root; ch.laden = !!c.prop; const spot = { type: 'cast', x, z, yaw: c.yaw ?? 0, state: c.state, lift: c.lift || 0, user: null }, a = L.addCast({ character: ch, role: c.role, kind: c.kind, name: c.role === 'priest' ? (reformed(this.port) ? 'The parson' : 'The priest') : this.nameOf(c), spot }, first); a.part = c; n.cast.push(a);
    });
    // The town gathers in a horseshoe, open towards the harbour, two deep if there are enough of them.
    const want = Math.round(H.crowd * Math.min(1, 0.45 + L.agents.length / 70)), R = Math.min(G.R, { areito: 3.9, fiddle: 3.5, drill: 3.9, crabs: 3.2 }[kind] || 2.9);
    for (let i = 0; i < want; i++) { const row = i % 3 === 2 ? 0.95 : 0, k = (i + 0.5) / want, a = Math.PI / 2 + 0.62 + k * (TAU - 1.24) * quarter + this.rng.float(-0.06, 0.06), r = R + row * (G.R > 4 ? 1 : 0.4) + this.rng.float(-0.15, 0.15), x = G.x + Math.cos(a) * r, z = G.z + Math.sin(a) * r * 0.92; if (!L.nav.free(x, z)) continue; n.watch.push({ type: 'watch', x, z, yaw: Math.atan2(G.x - x, G.z - z), state: this.rng.next() < 0.3 ? 'armsFolded' : 'idle', user: null }); }
    L.keepOff({ x: G.x, z: G.z, r: R * 0.92 - 0.4 }); L.gather(n.watch, first);
    if (kind === 'auction') n.sale = new Auction(L.ctx.world, this.port, this.rng); if (kind === 'crabs') { n.race = new CrabRace(this.rng); this.stockCrabs(); } if (kind === 'crier') n.news = headlines(L.ctx.world, this.port);
    if (first) n.t = 20; return n;
  }
  nameOf(c) { return { crier: 'The crier', auctioneer: 'The auctioneer', porter: 'A porter', clerk: 'The clerk', tout: 'The tout', handler: 'A handler', musician: 'The cittern player', drummer: 'The drummer', dancer: 'A dancer', sergeant: 'The sergeant', soldier: 'A soldier', elder: 'An elder' }[c.role] || 'Somebody'; }
  stockCrabs() {
    if (this.crabs.length || !this.fauna?.herd) return; const tint = { black: [0.3, 0.28, 0.3], red: [0.95, 0.3, 0.22], blue: [0.3, 0.5, 1], yellow: [1, 0.85, 0.2], white: [1, 1, 1], green: [0.35, 0.85, 0.3] };
    for (const c of CRABS) { const b = this.fauna.herd.animal('crab', `race_${c.name}`, { scale: 1.5 }); b.root.parent = this.root; b.dye.set(...tint[c.color]); b.setEnabled(false); this.crabs.push({ ...c, b }); }
  }
  stop() { const n = this.now; if (!n) return; for (const a of n.cast) this.life.dismiss(a); this.life.scatter(n.watch); this.life.keepOff(null); for (const c of this.crabs) c.b.setEnabled(false); this.now = null; this.rest = 25 + this.rng.next() * 25; this.last = n.kind; }
  speak(text, i = 0) { const a = this.now?.cast[i]; if (a?.mode === 'do') this.life.say(a, text); }
  cheer() { for (const w of this.now?.watch || []) if (w.user?.mode === 'do' && this.rng.next() < 0.6) w.user.character.playAction('cheer'); }

  /** Returns what has just happened, for the game to sound and settle. */
  update(dt) {
    if (this.dead) return null; const L = this.life, c = L.ctx, out = []; this.clock += dt; if (!c.world) return null;
    if (!this.now) { this.draw(); this.rest -= dt; if (this.rest <= 0 && c.player && !c.wet) { const k = choose(this.port, this.prof, c.hour, this.rng, { storm: c.storm, last: this.last }); if (k) this.start(k); else this.rest = 12; } return null; }
    const n = this.now, near = c.player ? Math.hypot(c.player.x - n.x, c.player.z - n.z) : 99; n.left -= dt; n.t += dt; n.near = near;
    if (c.storm > 0.5 || c.wet || c.armed && near < 8 || c.night && n.kind !== 'fiddle' && n.kind !== 'areito' || n.left <= 0 && !(n.sale?.holder != null && !n.sale.sold) && !(n.race && (n.race.phase === 'running' || n.race.bet && !n.race.hitPaid && n.race.phase === 'betting'))) { this.stop(); this.draw(); return null; }
    const ready = n.cast.some((a) => a.mode === 'do'); if (!ready) { this.draw(); return null; }
    if (n.kind === 'crier') { n.line -= dt; if (n.line <= 0 && n.news.length) { const t = n.news[(n.k = (n.k ?? -1) + 1) % n.news.length]; if (near < 30) out.push({ sfx: 'bell' }); this.speak(n.k === 0 ? `Hear me, ${this.port.name}! ${t}` : t); n.line = 5 + t.length * 0.05; } }
    if (n.sale) { const e = n.sale.tick(dt); if (e) { this.speak(e.say); if (e.type === 'bid' && n.watch.length) n.watch[(e.who * 5 + 2) % n.watch.length].user?.character.playAction('cheer'); if (e.type === 'sold') { this.cheer(); out.push({ sfx: 'hit' }); } out.push(e); } }
    if (n.race) { const e = n.race.tick(dt, c.world); if (e) { this.speak(e.say); if (e.type === 'won' || e.type === 'off') this.cheer(); out.push(e); } else if (n.race.phase === 'betting') { n.line -= dt; if (n.line <= 0) { this.speak(this.rng.pick(SAY.patter)); n.line = 9; } } else if (n.race.phase === 'running' && this.rng.next() < dt * 0.8) this.cheer(); }
    if (n.kind === 'fiddle' || n.kind === 'areito') { this.beat -= dt; if (this.beat <= 0) { n.b = (n.b || 0) + 1; this.beat = n.b % 4 === 3 ? 0.24 : 0.48; if (near < 40) out.push({ sfx: 'stepwood', drum: true, loud: n.b % 4 === 0 }); } }
    if (n.kind === 'fiddle') { n.line -= dt; if (n.line <= 0) { this.speak(this.rng.pick(SAY.fiddle), 1 + Math.floor(this.rng.next() * 5)); n.line = 9 + this.rng.next() * 6; this.cheer(); } }
    if (n.kind === 'areito') for (const a of n.cast) if (a.part.ring != null && a.mode === 'do') { const w = a.part.ring + n.t * 0.16, r = 2.2 + Math.sin(n.t * 1.6) * 0.16; a.x = n.x + Math.cos(w) * r; a.z = n.z + Math.sin(w) * r; a.yawTo = Math.atan2(n.x - a.x, n.z - a.z); a.spot.yaw = a.yawTo; }
    if (n.kind === 'drill') { this.beat -= dt; if (this.beat <= 0) { this.beat = 2.6; for (const a of n.cast) if (a.part.blade && a.mode === 'do') a.character.playAction('attack'); if (near < 35) out.push({ sfx: 'sword' }); } n.line -= dt; if (n.line <= 0) { this.speak(this.rng.pick(SAY.drill)); n.line = 8; } }
    if (n.kind === 'sermon' || n.kind === 'story') { n.line -= dt; if (n.line <= 0) { const t = n.kind === 'sermon' ? this.rng.pick(SAY.sermon) : storyFor(c.world, this.port, this.rng); this.speak(t); n.line = 6 + t.length * 0.06; } }
    if (near < 12 && this.rng.next() < dt * 0.07) { const w = this.rng.pick(n.watch); if (w?.user?.mode === 'do') L.say(w.user, this.rng.pick(SAY.crowd)); }
    this.draw(); for (const e of out) e.at = { x: this.root.position.x + n.x, y: this.root.position.y + 3, z: this.root.position.z + n.z }; return out.length ? out : null;
  }

  /** Crates, drums, track and whatever is in people's hands. */
  draw() {
    const n = this.now, h = this.held; h.begin(); this.blades?.begin(); const o = this.root.getAbsolutePosition(); const put = (id, x, z, yaw = 0, k = 1, y = 0) => { at.set(o.x + x, o.y + this.heightAt(x, z) + y, o.z + z); s1.setAll(k); Quaternion.RotationYawPitchRollToRef(yaw, 0, 0, q); Matrix.ComposeToRef(s1, q, at, m); h.put(id, m); };
    if (n) {
      for (const a of n.cast) {
        const p = a.part, c = a.character, x = n.x + p.x, z = n.z + p.z; if (p.lift) put('platform', x, z, 0.1); if (p.stool) put('stool', x, z, 0); if (p.prop === 'drum') put('drum', x, z + (p.ring == null ? 0.52 : 0), 0);
        if (a.mode !== 'do' || a.inside) continue;
        if (p.prop === 'handbell' || p.prop === 'hammer') h.put(p.prop, c.gripMatrix('sword', m));
        else if (p.prop === 'cittern') { at.set(o.x + a.x + 0.02, o.y + a.floor + 0.98, o.z + a.z + 0.27); s1.setAll(1); Quaternion.RotationYawPitchRollToRef(a.yaw, 0, 0, q); Matrix.ComposeToRef(s1, q, at, m); h.put('cittern', m); }
        else if (p.blade) { this.blades ||= new Arms(this.scene, 'cutlass', 8); this.blades.put(c.gripMatrix('sword', m)); }
      }
      if (n.sale) for (const [i, [x, z, y]] of [[1.0, -1.5, 0], [1.75, -1.55, 0], [1.35, -1.5, 0.62], [-0.9, -1.6, 0]].entries()) put(n.sale.qty > 7 || i < 3 ? (i === 3 ? 'crate' : 'barrel') : 'crate', n.x + x, n.z + z, i * 1.3, 1, y);
      if (n.race) {
        put('track', n.x, n.z, 0); for (const c of this.crabs) { const i = n.race.field.findIndex((f) => f.name === c.name); c.b.setEnabled(i >= 0); if (i < 0) continue; const f = n.race.field[i], x = n.x - 1.7 + Math.min(f.x, 3.45), z = n.z + (i - 1.5) * 0.36; c.b.setPosition(x, this.heightAt(x, z) + 0.05, z); c.b.setRotation(f.go > 0 ? 0 : Math.sin(this.clock * 1.3 + i) * 0.4); c.b.play(f.go > 0 ? 'run' : 'idle'); if (f.go > 0 && c.b.state !== 'run') c.b.play('walk'); c.b.update(1 / 60 * (f.go > 0 ? 1.8 : f.mood === 'lively' && n.race.phase === 'betting' ? 2 : f.mood === 'fed' ? 0.35 : 1)); }
      }
    }
    h.end(); this.blades?.end();
  }
  dispose() { for (const c of this.crabs) c.b.dispose?.(); this.held.dispose(); this.blades?.dispose(); }
}
