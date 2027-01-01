// Wild country. The herd draws the bodies; this decides what they are doing:
// feeding parties that keep together, a head that comes up and stares, the bolt
// for cover, parrots bursting out of a tree, seals galloping for the water, a log
// with eyes. Everything is in the site's own ground coordinates.
import { TransformNode, Mesh, VertexData, Color3, PBRMaterial } from '@babylonjs/core';
import { Herd, animalsReady } from './herd.js';
import { RNG, clamp } from '../core/rng.js';
import { LIFE, WAYS } from '../sim/wilds.js';
import { childhood, party } from '../sim/young.js';
import { MOTHERS, cowed, defend, roused } from '../sim/mothers.js';

const SHORE = ['crab', 'turtle', 'seal', 'crocodile', 'hatchling', 'gull', 'pelican', 'egret', 'ibis', 'flamingo'];
const TAU = Math.PI * 2, BODY = { ibis: 'egret', hatchling: 'crocodile' }, DYE = { ibis: [0.95, 0.1, 0.07], flamingo_w: [1.0, 0.42, 0.36], deer: [0.88, 0.98, 1.1], doe: [0.92, 1, 1.08], cow: [0.8, 0.86, 0.95], calf: [0.85, 0.9, 0.97], pig: [0.62, 0.6, 0.62], piglet: [0.85, 0.82, 0.8] };
const SIZE = { deer: 1, seal: 1, crocodile: 1, hatchling: 0.19, agouti: 1.15, crab: 1.1 };
const WINGED = { egret: 1, ibis: 0.85, flamingo: 1.25, pelican: 1, gull: 1, macaw: 1 };
const turn = (a, to, k) => { let d = (to - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return a + clamp(d, -k, k); };

/** Butterflies by day and fireflies by night, in one little mesh that is rewritten each frame. */
class Flutter {
  constructor(scene, parent, rng, places, heightAt, n = 26) {
    Object.assign(this, { scene, heightAt }); this.t = 0; const tints = [[0.01, 0.1, 0.6], [0.6, 0.18, 0.01], [0.6, 0.42, 0.03], [0.45, 0.43, 0.36], [0.35, 0.02, 0.015]];
    this.flies = Array.from({ length: n }, (_, i) => { const p = rng.pick(places); return { hx: p.x, hz: p.z, x: p.x + rng.float(-3, 3), z: p.z + rng.float(-3, 3), a: rng.float(0, 9), s: rng.float(0.028, 0.05), ph: rng.float(0, 9), tint: tints[i % tints.length] }; });
    const m = this.mesh = new Mesh('flutter', scene), idx = [], col = []; m.parent = parent; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.metadata = { noMerge: true };
    this.flies.forEach((f, i) => { const o = i * 8; idx.push(o, o + 1, o + 2, o, o + 2, o + 3, o + 4, o + 6, o + 5, o + 4, o + 7, o + 6); for (let w = 0; w < 2; w++) for (const k of [0.25, 0.7, 1, 0.35]) col.push(f.tint[0] * k, f.tint[1] * k, f.tint[2] * k, 1); });
    this.pos = new Float32Array(n * 24); const nor = new Float32Array(n * 24); for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
    const v = new VertexData(); v.positions = this.pos; v.indices = idx; v.normals = nor; v.colors = col; v.applyToMesh(m, true);
    const mat = this.mat = new PBRMaterial('flutterMat', scene); mat.metallic = 0; mat.roughness = 0.6; mat.backFaceCulling = false; m.material = mat; this.lit = null;
  }
  update(dt, player, night, storm) {
    this.t += dt; const t = this.t, on = storm < 0.4; if (this.mesh.isEnabled() !== on) this.mesh.setEnabled(on); if (!on) return;
    if (this.lit !== night) { this.lit = night; this.mat.emissiveColor = night ? new Color3(2.2, 3.4, 0.5) : new Color3(0.02, 0.02, 0.02); }
    this.flies.forEach((f, i) => {
      const near = player && Math.hypot(f.x - player.x, f.z - player.z) < 2; f.a += dt * (Math.sin(t * 1.3 + f.ph) * 2.4 + Math.sin(t * 3.1 + f.ph * 2) * 2); if (Math.hypot(f.x - f.hx, f.z - f.hz) > 5) f.a = turn(f.a, Math.atan2(f.hx - f.x, f.hz - f.z), dt * 4);
      const v = night ? 0.35 : near ? 2.4 : 0.85; f.x += Math.sin(f.a) * v * dt; f.z += Math.cos(f.a) * v * dt;
      const y = this.heightAt(f.x, f.z) + 0.75 + Math.sin(t * 1.7 + f.ph) * 0.35 + Math.sin(t * 9 + f.ph) * (night ? 0 : 0.06), blink = night ? Math.max(0, Math.sin(t * 1.9 + f.ph * 3)) ** 3 : 1, w = night ? 0.034 * blink : f.s, up = night ? 0 : Math.sin(t * 17 + f.ph) * 1.1 + 0.25, S = Math.sin(f.a), C = Math.cos(f.a), cu = Math.cos(up) * w, su = Math.sin(up) * w;
      let q = i * 24; for (const k of [1, -1]) for (const [l, o] of [[0, 0.35], [1, 1], [1, -0.75], [0, -0.35]]) { const X = k * cu * l * 1.1, Z = o * w; this.pos[q++] = f.x + X * C + Z * S; this.pos[q++] = y + su * l; this.pos[q++] = f.z - X * S + Z * C; }
    });
    this.mesh.updateVerticesData('position', this.pos);
  }
}

const CRY = { seal: 'bark', deer: 'snort', tapir: 'snort', pig: 'snort' };
export class Wilds {
  /**
   * `heightAt` the ground, `open(x, z)` whether a body may stand there, `trees` places a flock may perch in,
   * `clear` points to keep parties away from ({x, z, r}), `about` the centre of play and how far it reaches.
   */
  constructor(scene, root, { id, life = 'greater', heightAt, open = () => true, trees = [], bushes = [], clear = [], about = { x: 0, z: 0, r: 50 }, quality = 'high' }) {
    Object.assign(this, { scene, heightAt, open, about, quality, trees, bushes }); this.herd = animalsReady() ? new Herd(scene) : null; this.beasts = []; this.flocks = []; this.t = 0; this.events = [];
    const base = this.root = new TransformNode(`wilds_${id}`, scene); base.parent = root; base.metadata = { noMerge: true, fauna: true }; const rng = this.rng = new RNG(id, 'wilds'), stock = LIFE[life], cap = quality === 'high' ? 1 : quality === 'medium' ? 0.7 : 0.45;
    if (!this.herd) return;
    const seat = (r0, r1, lo, hi, near) => { for (let i = 0; i < 140; i++) { const a = rng.float(0, TAU), d = rng.float(r0, r1), x = (near || about).x + Math.sin(a) * d, z = (near || about).z + Math.cos(a) * d, y = heightAt(x, z); if (y > lo && y < hi && open(x, z) && (near || !this.beasts.some((b) => Math.hypot(b.hx - x, b.hz - z) < 7)) && (near || !clear.some((c) => Math.hypot(c.x - x, c.z - z) < c.r))) return { x, z }; } return null; };
    for (const [kind, spec] of Object.entries(stock)) {
      if (kind === 'parrots') continue; const [n, parties] = spec, beach = SHORE.includes(kind);
      for (let g = 0; g < parties; g++) {
        const wade = ['flamingo', 'egret', 'ibis'].includes(kind), home = beach ? seat(8, about.r * 1.15, wade ? -0.3 : 0.25, wade ? 0.25 : kind === 'turtle' || kind === 'seal' ? 1.3 : 0.8) : seat(kind === 'iguana' ? 5 : 14, about.r, 0.9, 40); if (!home) continue;
        const seated = [], group = party(kind, Math.max(1, Math.round(n * cap)), rng);
        group.forEach((q, i) => {
          const m = seated[q.dam], p = !i ? home : m ? seat(0.6, 1.6, 0.2, 40, m) || m : q.dam == null ? seat(0.8, 1.6 + n * 0.55, wade ? -0.35 : 0.2, 40, home) : null; if (!p) return;
          const b = seated[i] = this.add(q.kind, p.x, p.z, home); if (m) { b.dam = m; b.nth = m.brood ? m.brood.length : 0; (m.brood ||= []).push(b); }
        });
      }
    }
    const perches = trees.filter((t) => Math.hypot(t.x - about.x, t.z - about.z) < about.r); if (perches.length > 3) for (let g = 0; g < stock.parrots; g++) this._flock(perches, g, Math.round(9 * cap));
    const glades = this.beasts.filter((b) => heightAt(b.x, b.z) > 1).map((b) => ({ x: b.hx, z: b.hz })); for (let i = 0; i < 5; i++) { const s = seat(4, about.r * 0.7, 1, 30); if (s) glades.push(s); }
    if (glades.length && quality !== 'low') this.flutter = new Flutter(scene, base, rng, glades, heightAt);
  }

  add(kind, x, z, home = { x, z }) {
    for (let i = 0; i < 12; i++) { const o = this.beasts.find((q) => Math.hypot(q.x - x, q.z - z) < (WAYS[kind].size + q.way.size) * 1.1); if (!o) break; const a = this.rng.float(0, TAU), nx = o.x + Math.sin(a) * (WAYS[kind].size + o.way.size) * 1.3, nz = o.z + Math.cos(a) * (WAYS[kind].size + o.way.size) * 1.3; if (this.open(nx, nz) && this.heightAt(nx, nz) > 0.2) { x = nx; z = nz; } }
    const c = this.herd.animal(BODY[kind] || kind, `wild_${kind}_${this.beasts.length}`, { scale: SIZE[kind] || 1 }), way = WAYS[kind]; c.root.parent = this.root; if (DYE[kind]) c.dye.set(...DYE[kind]);
    const b = { kind, c, way, x, z, y: this.heightAt(x, z), hx: home.x, hz: home.z, yaw: this.rng.float(0, TAU), state: way.lie && this.rng.next() < way.lie ? 'lie' : 'idle', timer: this.rng.float(1, 7), pitch: 0 }; if (way.toSea) b.yaw = this._seaward(x, z) + this.rng.float(-0.8, 0.8) + (kind === 'crocodile' ? Math.PI : 0); this.beasts.push(b); return b;
  }

  _flock(perches, g, n) {
    const at = this.rng.pick(perches), birds = Array.from({ length: n }, (_, i) => { const c = this.herd.animal('parrot_fly', `parrot_${g}_${i}`, { scale: 1.5, tint: 1.25 }); c.root.parent = this.root; c.setEnabled(false); return { c, dx: this.rng.float(-2.2, 2.2), dy: this.rng.float(-1, 1), dz: this.rng.float(-2.2, 2.2), lag: this.rng.float(0, 0.9), k: this.rng.float(0.9, 1.15) }; });
    this.flocks.push({ perches, birds, at, up: false, t: 0, x: at.x, z: at.z, y: this.heightAt(at.x, at.z) + 6, yaw: 0, wait: this.rng.float(20, 60), trail: [] });
  }

  _seaward(x, z) { let best = 0, low = 1e9; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, h = this.heightAt(x + Math.sin(a) * 9, z + Math.cos(a) * 9); if (h < low) { low = h; best = a; } } return best; }

  /** Whether a ball goes from a to b without meeting a trunk. */
  clearTo = (a, b) => { const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1; return !this.trees.some((t) => { const u = ((t.x - a.x) * dx + (t.z - a.z) * dz) / l2; return u > 0.04 && u < 0.97 && Math.hypot(a.x + dx * u - t.x, a.z + dz * u - t.z) < 0.24; }); };

  /** How many bushes stand in the way of a ball: they hide a beast, and stop nothing. */
  cover = (a, b) => { const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1; let n = 0; for (const t of this.bushes) { const u = ((t.x - a.x) * dx + (t.z - a.z) * dz) / l2; if (u > 0.08 && u < 0.98 && Math.hypot(a.x + dx * u - t.x, a.z + dz * u - t.z) < t.r) n++; } return n; };

  /** A shot, or a scream: everything in earshot leaves. */
  alarm(x, z, r = 70) { for (const b of this.beasts) if (!b.dead && !b.gone && Math.hypot(b.x - x, b.z - z) < r) { cowed(b); this._bolt(b, x, z); } for (const f of this.flocks) if (!f.up) this._rise(f, x, z); }

  _bolt(b, px, pz) {
    if (b.gone || b.dead || b.state === 'bolt' || b.state === 'air' || b.state === 'lunge' || b.kind === 'turtle' || b.dam || roused(b)) return; const w = b.way;
    if (w.wing) {
      if (!b.wings) { b.wings = this.herd.animal(w.wing, `${b.c.name || b.kind}_w${this.beasts.indexOf(b)}`, { scale: WINGED[b.kind] || 1 }); b.wings.root.parent = this.root; const d = DYE[`${b.kind}_w`] || DYE[b.kind]; if (d) b.wings.dye.set(...d); }
      b.state = 'air'; b.air = 0; b.dir = Math.atan2(b.x - px, b.z - pz) + this.rng.float(-0.5, 0.5); b.c.setEnabled(false); b.wings.setEnabled(true); b.wings.play('flap'); b.long = this.rng.float(11, 19); return;
    }
    if (CRY[b.kind] && !(this.cried > this.t)) { this.cried = this.t + 2.5; this.events.push({ kind: 'cry', call: CRY[b.kind], x: b.x, z: b.z, rate: 1.12 - (w.size || 0.4) * 0.3 }); } // the first to see you tells the others
    b.state = 'bolt'; b.timer = w.toSea ? 12 : w.run > 4 ? 5 : 2.6; b.head = w.toSea ? this._seaward(b.x, b.z) : Math.atan2(b.x - px, b.z - pz) + this.rng.float(-0.45, 0.45); b.long = 0;
    if (!w.sideways && !w.toSea) for (const o of this.beasts) if (o !== b && o.kind === b.kind && o.hx === b.hx && o.state !== 'bolt' && Math.hypot(o.x - b.x, o.z - b.z) < 12) { o.timer = Math.min(o.timer, this.rng.float(0.1, 0.6)); o.fright = { x: px, z: pz }; } // the whole party goes a moment later
  }

  _rise(f, px, pz) { f.up = true; f.t = 0; f.yaw = Math.atan2(f.at.x - px, f.at.z - pz); f.x = f.at.x; f.z = f.at.z; f.y = this.heightAt(f.at.x, f.at.z) + 5; f.trail = []; const far = f.perches.filter((p) => Math.hypot(p.x - f.at.x, p.z - f.at.z) > 18); f.to = this.rng.pick(far.length ? far : f.perches); this.events.push({ kind: 'parrots', x: f.x, y: f.y, z: f.z }); }

  /** Put a beast down where it stands. */
  drop(b) { b.dead = true; b.state = 'dead'; b.fall = 0; }
  /** Carry it off. */
  take(b) { b.gone = true; b.c.setEnabled(false); }

  update(dt, { player = null, sneak = false, spare = false, night = false, storm = 0, camera = null } = {}) {
    if (!this.herd) return []; this.t += dt; this.spare = spare; const out = this.events; this.events = [];
    for (const b of this.beasts) { if (b.gone) continue; if (b.state === 'air') this._wing(b, dt); else this._walk(b, dt, player, sneak, night, out); }
    for (const f of this.flocks) this._fly(f, dt, player, night || storm > 0.6);
    this.flutter?.update(dt, player, night, storm);
    if (camera) this.herd.render(camera, this.quality === 'low' ? 70 : 170); return out;
  }

  _walk(b, dt, p, sneak, night, out) {
    const w = b.way, c = b.c, rng = this.rng, d = p ? Math.hypot(b.x - p.x, b.z - p.z) : 99; b.timer -= dt; let v = 0, clip = 'idle';
    if (b.dead) { b.fall = Math.min(1, b.fall + dt * 2.6); const k = b.fall * b.fall; c.play('idle'); c.setPosition(b.x, b.y + k * w.size * 0.22, b.z); c.root.rotation.set(0, b.yaw, k * (b.over ? Math.PI : 1.45)); if (b.over) c.root.position.y = b.y + k * 0.42; c.update(b.over ? dt * 2 : 0); return; }
    const near = sneak ? 0.55 : 1;
    const ward = b.state !== 'bolt' && b.state !== 'lunge' ? defend(b, dt, p, { scale: near, spare: this.spare }) : null; // she does not leave them
    if (ward) { b.fright = null; if (ward.say) out.push({ kind: ward.say, beast: b, x: b.x, z: b.z, call: MOTHERS[b.kind].call }); b.state = 'ward'; b.yaw = b.head = ward.yaw; v = ward.v; clip = ward.clip; }
    else if (b.state === 'ward') { b.state = 'idle'; b.timer = 1; }
    if (b.fright && b.timer < 0) { const f = b.fright; b.fright = null; this._bolt(b, f.x, f.z); if (b.state === 'air') return; }
    if (b.kind === 'crocodile' && p && !ward) {
      if (b.state === 'idle' && d < 9 && !b.seen) { b.seen = true; out.push({ kind: 'eyes', beast: b }); }
      if (b.state === 'idle' && d < 3.9 && b.timer < 3 && !this.spare) { b.state = 'lunge'; b.long = 0; out.push({ kind: 'lunge', x: b.x, z: b.z }); }
      if (b.state === 'lunge') { b.long += dt; b.yaw = turn(b.yaw, Math.atan2(p.x - b.x, p.z - b.z), dt * 7); v = b.long < 0.35 ? 0 : 4.6; const reach = Math.hypot(b.x + Math.sin(b.yaw) * 1.1 - p.x, b.z + Math.cos(b.yaw) * 1.1 - p.z); if (b.long > 0.35 && reach < 1) { out.push({ kind: 'bite', x: b.x, z: b.z, beast: b }); b.state = 'bolt'; b.head = this._seaward(b.x, b.z); b.long = 0; b.timer = 9; } else if (b.long > 1.15) { b.state = 'bolt'; b.head = this._seaward(b.x, b.z); b.long = 0; b.timer = 9; } }
    }
    if (ward) ; else if (p && d < w.shy * near && b.state !== 'bolt' && b.state !== 'lunge') { this._bolt(b, p.x, p.z); if (b.state === 'air') return; }
    else if (p && d < w.notice * near && !['bolt', 'alert', 'lunge'].includes(b.state) && w.notice && !night) { b.state = 'alert'; b.timer = rng.float(3, 6); }
    let young = null; if (b.dam) { // it does as she does
      if (b.dam.gone) { this.take(b); return; }
      b.skirt = (b.skirt || 0) - dt; young = b.dam.dead ? { clip: d < 3 ? 'run' : 'alert', v: d < 3 ? w.run * 0.5 : 0, head: p && d < 3 ? Math.atan2(b.x - p.x, b.z - p.z) : Math.atan2(b.dam.x - b.x, b.dam.z - b.z) } : childhood(b, dt, rng, { trouble: d < 34 ? p : null, night });
      clip = young.clip; v = young.v; b.head = young.head + (b.skirt > 0 ? b.side * 1.1 : 0); b.state = clip === 'run' ? 'bolt' : 'child'; if (!v) b.yaw = turn(b.yaw, young.head, dt * 3);
      if (b.mind?.do === 'hide' && d < 7 && !this.found) { this.found = true; out.push({ kind: 'fawn', x: b.x, z: b.z }); }
    } else if (ward) ; else if (b.state === 'alert') { clip = 'alert'; b.yaw = turn(b.yaw, Math.atan2(p.x - b.x, p.z - b.z), dt * 2.2); if (d > w.notice * near * 1.15 || (b.timer < 0 && d > w.shy * near * 1.35 && !(w.size > 0.5))) { b.state = 'idle'; b.timer = 1; } }
    else if (b.state === 'bolt') {
      clip = 'run'; b.long += dt; v = w.run * Math.min(1, b.long * 3); const left = b.brood?.find((q) => q.mind?.do === 'hide');
      if (left && d > 17 && Math.hypot(b.x - left.x, b.z - left.z) > 15) { b.state = 'alert'; b.timer = 9; b.hx = left.x; b.hz = left.z; v = 0; } // she will not go far from it, and stands to be looked at instead
      if (b.timer < 0) { if (d < w.notice + 6 && w.run > 4) b.timer = 1; else { b.state = 'idle'; b.timer = 3; b.hx = b.x; b.hz = b.z; } }
    } else if (b.state === 'walk') { clip = 'walk'; v = w.walk; const ex = b.tx - b.x, ez = b.tz - b.z; if (Math.hypot(ex, ez) < 0.3) { b.state = 'idle'; b.timer = 1; } b.head = Math.atan2(ex, ez); }
    else if (b.state === 'lunge') clip = v ? 'run' : 'idle';
    else {
      clip = b.state;
      if (b.timer < 0) {
        const k = rng.next(); b.timer = rng.float(3, 10);
        if (k < (w.still || 0.3)) b.state = 'idle'; else if (k < 0.3 + (w.feed || 0) * 0.6) b.state = night && w.feed < 0.6 ? 'idle' : 'feed'; else if (w.lie && k > 1 - w.lie) { b.state = 'lie'; b.timer *= 4; }
        else { b.state = 'walk'; const a = rng.float(0, TAU), r = rng.float(0.3, 1) * w.range; b.tx = b.hx + Math.sin(a) * r; b.tz = b.hz + Math.cos(a) * r; b.head = Math.atan2(b.tx - b.x, b.tz - b.z); }
      }
    }
    if (v) {
      const go = b.state === 'lunge' ? b.yaw : b.head; b.yaw = turn(b.yaw, go + (w.sideways ? Math.PI / 2 : 0), dt * (b.state === 'bolt' ? 7 : 2.6)); const at = w.sideways || (b.dam && v < 0.45) ? go : b.yaw, nx = b.x + Math.sin(at) * v * dt, nz = b.z + Math.cos(at) * v * dt, y = this.heightAt(nx, nz), sea = w.toSea && b.state === 'bolt';
      if (sea && y < -0.7) { this.take(b); out.push({ kind: 'splash', x: nx, z: nz }); return; }
      if ((!sea && y < (w.wing ? -0.4 : SHORE.includes(b.kind) ? 0.15 : 0.6)) || (!this.open(nx, nz) && !sea) || Math.abs(y - b.y) > Math.max(0.35, v * dt * 1.6)) { b.head += (b.side ||= rng.next() < 0.5 ? -1 : 1) * 0.55; if (b.state === 'walk') { b.state = 'idle'; b.timer = 1; } if (ward) b.ward.t += 0.1; b.skirt = 0.7; }
      else { b.x = nx; b.z = nz; if (b.state === 'bolt' && w.run > 3 && d > 48 && !b.dam) { this.take(b); return; } } // lost in the trees
    }
    for (const o of this.beasts) { // nobody stands in anybody else
      if (o === b || o.gone || o.state === 'air' || (o === b.dam && b.mind?.do === 'suck') || (o.dam === b && o.mind?.do === 'suck') || (b.dam && o.dam === b.dam && b.mind?.do === 'suck')) continue; const ex = b.x - o.x, ez = b.z - o.z, e = Math.hypot(ex, ez), room = (c.length + o.c.length) * 0.42; if (e >= room) continue;
      const k = Math.min(room - e, dt * 0.8), nx = b.x + (e ? ex / e : 1) * k, nz = b.z + (e ? ez / e : 0) * k; if (this.open(nx, nz) && this.heightAt(nx, nz) > (w.wing ? -0.4 : 0.15)) { b.x = nx; b.z = nz; }
    }
    b.y = this.heightAt(b.x, b.z); c.play(clip); if (clip === 'run' && c.state !== 'run') c.play('walk'); if (clip === 'alert' && c.state !== 'alert') c.play('idle');
    const n = c.length * 0.3, s = Math.sin(b.yaw), q = Math.cos(b.yaw), want = w.wing ? 0 : clamp(Math.atan2(this.heightAt(b.x - s * n, b.z - q * n) - this.heightAt(b.x + s * n, b.z + q * n), n * 2), -0.6, 0.6); b.pitch += (want - b.pitch) * Math.min(1, dt * 7);
    c.setPosition(b.x, w.wing ? Math.max(b.y, -0.35) : b.y, b.z); c.root.rotation.set(b.pitch, b.yaw, 0); if (c.distance < 110) c.update(dt * (b.state === 'bolt' || b.ward?.do === 'charge' ? 1.25 : 1));
  }

  _wing(b, dt) {
    b.air += dt; const k = b.air / b.long, back = k > 0.5, dx = b.hx - b.x, dz = b.hz - b.z, d = Math.hypot(dx, dz), was = b.dir; b.dir = back ? turn(b.dir, Math.atan2(dx, dz), dt * 1.3) : b.dir + dt * 0.12;
    const sp = back ? Math.min(7, 1.6 + d * 0.7) : 7, g = Math.max(0, this.heightAt(b.x, b.z)); b.x += Math.sin(b.dir) * sp * dt; b.z += Math.cos(b.dir) * sp * dt; b.y += clamp((back ? g + Math.min(13, d * 0.35) : g + 13) - b.y, -2.6 * dt, 3.2 * dt); b.roll = (b.roll || 0) * 0.92 + clamp((b.dir - was) / Math.max(dt, 1e-3) * -0.4, -0.6, 0.6) * 0.08;
    b.wings.setPosition(b.x, b.y, b.z); b.wings.root.rotation.set(back ? 0.1 : -0.25, b.dir, b.roll); b.wings.play(back && d > 7 ? 'glide' : 'flap'); b.wings.update(dt);
    if ((back && d < 1) || k > 3) { b.x = b.hx; b.z = b.hz; b.y = this.heightAt(b.x, b.z); b.state = 'idle'; b.timer = 3; b.yaw = b.dir; b.wings.setEnabled(false); b.c.setEnabled(true); }
  }

  _fly(f, dt, p, shut) {
    f.t += dt; if (!f.up) { f.wait -= dt; const close = p && Math.hypot(f.at.x - p.x, f.at.z - p.z) < 9; if (!shut && (close || f.wait < 0)) this._rise(f, close ? p.x : f.at.x + this.rng.float(-1, 1), close ? p.z : f.at.z + 1); if (!f.up) return; }
    const dx = f.to.x - f.x, dz = f.to.z - f.z, d = Math.hypot(dx, dz), home = f.t > 6, g = Math.max(0, this.heightAt(f.x, f.z)), was = f.yaw; f.yaw = home ? turn(f.yaw, Math.atan2(dx, dz), dt * 1.5) : f.yaw + dt * 0.55 * (f.side ||= this.rng.next() < 0.5 ? -1 : 1);
    const v = home ? Math.min(9, 3 + d * 0.5) : 9; f.x += Math.sin(f.yaw) * v * dt; f.z += Math.cos(f.yaw) * v * dt; f.y += clamp((home && d < 25 ? g + 6 + d * 0.25 : g + 14) - f.y, -4 * dt, 5 * dt); f.trail.unshift({ x: f.x, y: f.y, z: f.z, yaw: f.yaw, t: f.t }); if (f.trail.length > 150) f.trail.length = 150;
    const roll = clamp((was - f.yaw) / Math.max(dt, 1e-3) * 0.5, -0.7, 0.7); let left = 0;
    for (const b of f.birds) {
      const t = f.t - b.lag, at = f.trail.find((q) => q.t <= t); const on = t > 0 && !!at && !(home && f.end && t > f.end); if (!on) { b.c.setEnabled(false); if (!f.end || t <= f.end) left++; continue; } left++;
      const w = Math.min(1, t * 0.8), bob = Math.sin(this.t * 2.3 * b.k + b.dx * 3) * 0.4; b.c.setEnabled(true); b.c.setPosition(at.x + b.dx * (0.3 + w), at.y + b.dy * (0.4 + w) + bob, at.z + b.dz * (0.3 + w)); b.c.root.rotation.set(-0.08, at.yaw, roll * b.k); b.c.play((this.t * b.k + b.dx) % 2.6 < 2.1 ? 'flap' : 'glide'); b.c.update(dt * 1.5 * b.k);
    }
    if (home && d < 1.6 && !f.end) f.end = f.t; if (f.end && !left || f.t > 60) { for (const b of f.birds) b.c.setEnabled(false); f.up = false; f.end = null; f.at = f.to; f.wait = this.rng.float(35, 90); }
  }

  /** The jaguar goes where its own rules send it; this only gives it a body. */
  pose(j, dt) {
    if (!this.herd) return; const c = this.cat ||= Object.assign(this.herd.animal('jaguar', 'jaguar', { scale: 1.22 }), {}); if (!c.root.parent) c.root.parent = this.root;
    const hid = j.state === 'away' || (j.gone && j.t < 0); c.setEnabled(!hid); if (hid) return; c.setPosition(j.x, this.heightAt(j.x, j.z), j.z); this.catYaw = turn(this.catYaw ?? j.yaw, j.yaw, dt * 9); c.root.rotation.set(0, this.catYaw, 0); c.play(j.speed > 4 ? 'run' : j.speed > 0.1 ? 'creep' : j.seen ? 'alert' : 'creep'); c.update(j.speed || j.seen ? dt : 0);
  }

  casters() { return this.herd?.casters() || []; }

  get info() { const kinds = {}; for (const b of this.beasts) if (!b.gone) kinds[b.kind] = (kinds[b.kind] || 0) + 1; return { kinds, flocks: this.flocks.length, flutter: this.flutter?.flies.length || 0 }; }
  dispose() { this.herd?.dispose(); this.flutter?.mat.dispose(); this.root.dispose(false, false); }
}
