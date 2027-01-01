// Armed business ashore: watchmen with lanterns for night raids, and drilled
// companies for landings. Bodies come from the town's own crowd, so a hundred
// soldiers cost a handful of draws. The simulation decides; this shows it.
import { DynamicTexture, Mesh, Matrix, Vector3, Quaternion, VertexData, StandardMaterial, Color3, MeshBuilder } from '@babylonjs/core';
import { buildWeaponMesh } from './weapons.js';
import { createFlag } from './flags.js';
import { Mat } from './materials.js';
import { Kit } from './architecture.js';

const m1 = new Matrix(), q1 = new Quaternion(), UP = new Vector3(0, 1, 0);
const turnTo = (a, b, k) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * Math.min(1, k); };

/** Send the townsfolk indoors while there is fighting or a curfew. Returns undo. */
export function clearStreets(visual) {
  const away = new Set();
  // People still arrive for a few frames after the town is raised, so it is swept again now and then.
  const sweep = (mine) => { for (const a of visual.throng?.actors || []) if (!mine?.has(a) && a.root.isEnabled()) { a.root.setEnabled(false); away.add(a); } };
  sweep(); visual.curfew = true;
  const undo = () => { visual.curfew = false; for (const a of away) a.root.setEnabled(true); }; undo.sweep = sweep; return undo;
}

/** Many copies of one weapon, laid in hands. */
export class Arms {
  constructor(scene, id, cap) {
    const w = buildWeaponMesh(scene, id, { namePrefix: 'field' }); this.cap = cap; this.n = 0; this.buf = new Float32Array(cap * 16);
    this.meshes = w.getChildMeshes(); for (const m of this.meshes) { m.parent = null; m.alwaysSelectAsActiveMesh = true; m.thinInstanceSetBuffer('matrix', this.buf, 16, false); m.thinInstanceCount = 0; } w.dispose();
  }
  begin() { this.n = 0; }
  put(m) { if (this.n < this.cap) m.copyToArray(this.buf, this.n++ * 16); }
  end() { for (const m of this.meshes) { m.setEnabled(this.n > 0); m.thinInstanceCount = this.n; if (this.n) m.thinInstanceBufferUpdated('matrix'); } }
  dispose() { for (const m of this.meshes) m.dispose(false, false); }
}

// ------------------------------------------------------------ night watch
const RAYS = 26;
/** Distance along a ray to the first wall. */
export function sightTo(obstacles, x, z, dx, dz, far) {
  let best = far;
  for (const o of obstacles) {
    const hw = o.w / 2, hd = o.d / 2; let t0 = 0, t1 = best;
    for (const [p, d, lo, hi] of [[x, dx, o.x - hw, o.x + hw], [z, dz, o.z - hd, o.z + hd]]) {
      if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) { t0 = 2; t1 = 1; } continue; }
      const a = (lo - p) / d, b = (hi - p) / d; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    }
    if (t0 <= t1 && t0 < best) best = t0;
  }
  return best;
}

export class NightWatch {
  constructor(scene, visual, stealth, { heightAt, color = null } = {}) {
    this.scene = scene; this.visual = visual; this.stealth = stealth; this.heightAt = heightAt; this.restore = clearStreets(visual); this.clock = 0;
    const glow = this.glow = new StandardMaterial('watchGlow', scene); glow.disableLighting = true; glow.emissiveColor = new Color3(1, 0.74, 0.36); glow.alphaMode = 1; glow.backFaceCulling = false; glow.zOffset = -3;
    const lamp = this.lamp = new StandardMaterial('watchLamp', scene); lamp.disableLighting = true; lamp.emissiveColor = new Color3(3.2, 1.9, 0.75);
    this.men = stealth.guards.map((g, i) => {
      const body = visual.throng?.actor({ kind: visual.layout.isVillage ? visual.layout.local || 'native' : 'guard', name: `watch_${i}`, color }) || null; if (body) body.root.parent = visual.root;
      const light = MeshBuilder.CreateCylinder('watchLantern', { height: 0.2, diameterTop: 0.1, diameterBottom: 0.13, tessellation: 6 }, scene); light.material = lamp; light.parent = visual.root; light.isPickable = false;
      const halo = MeshBuilder.CreatePlane('watchHalo', { size: 1.5 }, scene); halo.material = this.haloMat ||= this.halo(); halo.billboardMode = 7; halo.parent = light; halo.isPickable = false; halo.renderingGroupId = 1;
      const fan = new Mesh('watchFan', scene), vd = new VertexData(), n = RAYS + 2, idx = []; for (let k = 0; k <= RAYS - 1; k++) idx.push(0, k + 1, k + 2);
      const pos = new Float32Array(n * 3), col = new Float32Array(n * 4); vd.positions = pos; vd.colors = col; vd.indices = idx; vd.normals = new Float32Array(n * 3).fill(0).map((_, k) => (k % 3 === 1 ? 1 : 0)); vd.applyToMesh(fan, true);
      fan.material = glow; fan.hasVertexAlpha = true; fan.parent = visual.root; fan.isPickable = false; fan.alwaysSelectAsActiveMesh = true;
      const marks = ['?', '!'].map((c) => { const p = MeshBuilder.CreatePlane('watchMark', { size: 0.55 }, scene); p.material = this.sign(c); p.billboardMode = 7; p.parent = visual.root; p.isPickable = false; p.renderingGroupId = 1; p.setEnabled(false); return p; });
      return { marks, g, body, light, fan, pos, col, px: g.x, pz: g.z, yaw: g.heading, down: false };
    });
    this.freed = null;
  }
  halo() {
    const t = new DynamicTexture('watchHalo', 64, this.scene, true), g = t.getContext(), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,196,110,0.95)'); r.addColorStop(0.25, 'rgba(255,160,70,0.4)'); r.addColorStop(1, 'rgba(255,140,50,0)');
    g.clearRect(0, 0, 64, 64); g.fillStyle = r; g.fillRect(0, 0, 64, 64); t.hasAlpha = true; t.update();
    const m = new StandardMaterial('watchHalo', this.scene); m.disableLighting = true; m.emissiveTexture = t; m.opacityTexture = t; m.alphaMode = 1; m.backFaceCulling = false; return m;
  }
  /** A chalked mark on nothing. */
  sign(c) {
    const S = (this.signs ||= {}); if (S[c]) return S[c]; const t = new DynamicTexture(`watchSign${c}`, 128, this.scene, true), g = t.getContext(); g.clearRect(0, 0, 128, 128);
    g.font = 'bold 112px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 12; g.strokeStyle = 'rgba(10,12,16,0.85)'; g.strokeText(c, 64, 66); g.fillStyle = c === '?' ? '#ffdf8a' : '#ff7a5c'; g.fillText(c, 64, 66); t.hasAlpha = true; t.update();
    const m = new StandardMaterial(`watchSign${c}`, this.scene); m.disableLighting = true; m.emissiveTexture = t; m.opacityTexture = t; m.backFaceCulling = false; return (S[c] = m);
  }
  update(dt, player) {
    if ((this.sweepT = (this.sweepT || 0) - dt) <= 0) { this.sweepT = 0.4; this.restore.sweep(new Set([...this.men.map((m) => m.body), this.freed?.c, ...(this.string?.men || []).map((m) => m.c)])); }
    this.clock += dt; const beat = this.clock > 0.06; if (beat) this.clock = 0;
    for (const m of this.men) {
      const { g, body } = m, y = this.heightAt(g.x, g.z), v = Math.hypot(g.x - m.px, g.z - m.pz) / Math.max(dt, 1e-3); m.px = g.x; m.pz = g.z; m.yaw = turnTo(m.yaw, g.heading, dt * 9);
      if (g.knockedOut && !m.down) { m.down = true; body?.playAction('death'); m.light.setEnabled(false); m.fan.setEnabled(false); }
      if (body) { body.setPosition(g.x, y, g.z); body.setRotation(m.yaw); body.update(dt, m.down ? 0 : v > 3 ? 0.9 : v > 0.2 ? 0.45 : 0); }
      if (!g.knockedOut && m.down) { m.down = false; body?.setIdleMode(); m.light.setEnabled(true); m.fan.setEnabled(true); }
      // What is in his mind, over his head: a question, or a shout.
      const mood = m.down ? 0 : g.state === 'alert' ? 2 : g.state === 'suspicious' ? 1 : 0; for (const k of [1, 2]) m.marks[k - 1].setEnabled(mood === k);
      if (mood) m.marks[mood - 1].position.set(g.x, y + 2.25 + (mood === 2 ? Math.abs(Math.sin(performance.now() * 0.008)) * 0.12 : 0), g.z);
      if (m.down) continue;
      if (body) { const h = body.handMatrix('r', m1).getTranslation(); m.light.position.set(h.x - this.visual.root.position.x, h.y - 0.16, h.z - this.visual.root.position.z); } else m.light.position.set(g.x, y + 1, g.z);
      if (!beat) continue;
      // What he can see, shaded by how well, and stopped by walls.
      const far = this.stealth.sightRange(g), hot = Math.min(1, Math.max(g.alertness, g.state === 'alert' ? 1 : 0)); m.pos.set([g.x, y + 0.07, g.z], 0); m.col.set([1, 1 - hot * 0.75, 1 - hot * 0.8, 0.29], 0);
      for (let k = 0; k <= RAYS; k++) {
        const a = g.heading + (k / RAYS - 0.5) * g.fov, dx = Math.sin(a), dz = Math.cos(a), d = sightTo(this.stealth.obstacles, g.x, g.z, dx, dz, far), x = g.x + dx * d, z = g.z + dz * d, edge = 1 - Math.abs(k / RAYS - 0.5) * 2;
        m.pos.set([x, Math.max(y, this.heightAt(x, z)) + 0.07, z], (k + 1) * 3); m.col.set([1, 1 - hot * 0.75, 1 - hot * 0.8, 0.29 * Math.max(0, 1 - d / far) * Math.min(1, edge * 3)], (k + 1) * 4);
      }
      m.fan.updateVerticesData('position', m.pos); m.fan.updateVerticesData('color', m.col);
    }
    // The string of hands, each with a keg, and the lantern they are making for.
    const run = this.stealth.runners;
    if (run && this.visual.throng) {
      const R = this.string ||= this.muster(run);
      for (const m of R.men) {
        const { h, c } = m, y = this.heightAt(h.x, h.z), gone = h.state === 'taken'; c.root.setEnabled(!gone); m.keg.setEnabled(!gone && h.load > 0); if (gone) continue;
        m.yaw = turnTo(m.yaw, h.yaw, dt * 10); c.setPosition(h.x, y, h.z); c.setRotation(m.yaw);
        const pose = h.low && h.state === 'follow' ? (h.v > 0 ? 'crouchWalk' : 'crouch') : h.load && h.v > 0 ? 'workCarry' : null; if (pose !== m.pose) { m.pose = pose; if (pose) c.setBaseState(pose); else c.setIdleMode(); }
        c.update(dt, h.v > 5.5 ? 1 : h.v > 0 ? 0.6 : 0);
        if (h.load) { const o = this.visual.root.position, l = c.handMatrix('l', m1).getTranslation(), r = c.handMatrix('r', m1).getTranslation(); m.keg.position.set((l.x + r.x) / 2 - o.x + Math.sin(m.yaw) * 0.12, (l.y + r.y) / 2 - o.y + 0.04, (l.z + r.z) / 2 - o.z + Math.cos(m.yaw) * 0.12); m.keg.rotation.set(0, m.yaw, Math.PI / 2); }
      }
      R.flame.scaling.setAll(1 + Math.sin(performance.now() * 0.011) * 0.06);
    }
    // The freed prisoner keeps at your heels.
    if (this.stealth.prisonerFreed && this.visual.throng) {
      const f = (this.freed ||= (() => { const p = this.stealth.prison, c = this.visual.throng.actor({ kind: 'beggar', ...this.stealth.prisoner?.look, name: this.stealth.prisoner?.kin ? `kin_${this.stealth.prisoner.kin}` : 'freed_prisoner' }); c.root.parent = this.visual.root; return { c, x: p.x, z: p.z, yaw: 0, trail: [] }; })());
      const last = f.trail[f.trail.length - 1]; if (!last || Math.hypot(last.x - player.x, last.z - player.z) > 0.7) f.trail.push({ x: player.x, z: player.z });
      let v = 0; if (Math.hypot(player.x - f.x, player.z - f.z) > 1.7 && f.trail.length) {
        const t = f.trail[0], dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz); if (d < 0.5) f.trail.shift(); else { v = f.trail.length > 8 ? 6.4 : 4.4; const s = Math.min(d, v * dt); f.x += dx / d * s; f.z += dz / d * s; f.yaw = turnTo(f.yaw, Math.atan2(dx, dz), dt * 10); }
      }
      f.c.setPosition(f.x, this.heightAt(f.x, f.z), f.z); f.c.setRotation(f.yaw);
      const pose = player.crouch ? (v > 0 ? 'crouchWalk' : 'crouch') : null; if (pose !== f.pose) { f.pose = pose; if (pose) f.c.setBaseState(pose); else f.c.setIdleMode(); } // he does as you do
      f.c.update(dt, v > 0 ? 0.9 : 0);
    }
  }
  muster(run) {
    const wood = new Mat('runKeg', this.scene); wood.diffuseColor = new Color3(0.3, 0.17, 0.08); wood.specularColor = new Color3(0.05, 0.05, 0.05); const hoop = new Mat('runHoop', this.scene); hoop.diffuseColor = new Color3(0.08, 0.08, 0.09); const kit = [wood, hoop];
    const men = run.hands.map((h) => {
      const c = this.visual.throng.actor({ kind: h.id % 3 ? 'crew' : 'dockworker', name: `runner_${h.id}` }); c.root.parent = this.visual.root;
      const keg = MeshBuilder.CreateCylinder('runKeg', { height: 0.5, diameter: 0.33, tessellation: 14 }, this.scene); keg.material = wood; keg.parent = this.visual.root; keg.isPickable = false;
      for (const e of [-0.19, -0.07, 0.07, 0.19]) { const b = MeshBuilder.CreateCylinder('runHoop', { height: 0.035, diameter: 0.345, tessellation: 14 }, this.scene); b.material = hoop; b.parent = keg; b.position.y = e; b.isPickable = false; }
      return { h, c, keg, yaw: h.yaw, pose: null };
    });
    // Hung out over the step, where it can be seen from the end of the street.
    const yaw = run.door.yaw ?? 0, x = run.door.x - Math.sin(yaw) * 1.35 + Math.cos(yaw) * 0.95, z = run.door.z - Math.cos(yaw) * 1.35 - Math.sin(yaw) * 0.95, y = this.heightAt(run.door.x, run.door.z) + 2.2;
    const lamp = MeshBuilder.CreateCylinder('runLamp', { height: 0.3, diameterTop: 0.14, diameterBottom: 0.2, tessellation: 6 }, this.scene), blue = new StandardMaterial('runLamp', this.scene); blue.disableLighting = true; blue.emissiveColor = new Color3(0.35, 1.1, 4.2); lamp.material = blue; lamp.position.set(x, y, z); lamp.parent = this.visual.root; lamp.isPickable = false;
    const hat = MeshBuilder.CreateCylinder('runLamp', { height: 0.12, diameterTop: 0.03, diameterBottom: 0.24, tessellation: 6 }, this.scene); hat.material = hoop; hat.parent = lamp; hat.position.y = 0.2; hat.isPickable = false;
    const glow = new StandardMaterial('runHalo', this.scene), flame = MeshBuilder.CreatePlane('runHalo', { size: 4.6 }, this.scene); glow.disableLighting = true; glow.emissiveColor = new Color3(0.12, 0.42, 1.5); glow.opacityTexture = (this.haloMat ||= this.halo()).opacityTexture; glow.alphaMode = 1; glow.backFaceCulling = false; flame.material = glow; flame.billboardMode = 7; flame.parent = lamp; flame.isPickable = false; flame.renderingGroupId = 1;
    return { men, lamp, flame, mats: [...kit, blue, glow] };
  }
  dispose() { if (this.string) { for (const m of this.string.men) { m.c.dispose(); m.keg.dispose(); } this.string.lamp.dispose(); for (const m of this.string.mats) m.dispose(); } for (const m of this.men) { m.body?.dispose(); m.light.dispose(); m.fan.dispose(); for (const p of m.marks) p.dispose(); } for (const s of Object.values(this.signs || {})) s.dispose(false, true); this.freed?.c.dispose(); this.haloMat?.dispose(false, true); this.glow.dispose(); this.lamp.dispose(); this.restore(); }
}

// ------------------------------------------------------------ companies
export class Companies {
  constructor(scene, visual, battle, { heightAt, fx, quality = 'high', colors = {}, nations = {}, audio = null } = {}) {
    Object.assign(this, { scene, visual, battle, heightAt, fx, audio }); this.nav = visual.life?.nav || null; this.restore = clearStreets(visual); this.fallen = []; this.later = []; this.t = 0;
    const most = { low: 6, medium: 10 }[quality] ?? 14, all = battle.squads(); this.muskets = new Arms(scene, 'musket', all.length * most + 8); this.blades = new Arms(scene, 'cutlass', all.length * most + 8);
    const ring = this.ring = MeshBuilder.CreateTorus('squadRing', { diameter: 7.4, thickness: 0.12, tessellation: 40 }, scene); ring.scaling.y = 0.12; ring.parent = visual.root; ring.isPickable = false;
    const gold = ring.material = new StandardMaterial('squadRingMat', scene); gold.disableLighting = true; gold.emissiveColor = new Color3(1.3, 0.95, 0.35); gold.alpha = 0.75;
    this.mark = ring.clone('orderMark'); this.mark.scaling.set(0.3, 0.12, 0.3); this.mark.setEnabled(false); this.markLeft = 0;
    this.squads = all.map((s) => {
      const mine = s.side === 'player', n = Math.max(3, Math.min(most, Math.round(s.maxSoldiers * 0.62))), blade = /Boarders/.test(s.name);
      const men = visual.throng ? Array.from({ length: n }, (_, i) => {
        const c = visual.throng.actor({ kind: mine ? (blade ? (i % 3 ? 'crew' : 'pirate') : 'sailor') : visual.layout.isVillage ? visual.layout.local || 'native' : 'soldier', name: `${s.id}_${i}`, color: mine ? null : colors.enemy || null }); c.root.parent = visual.root;
        const p = this.slot(s, i, n); return { c, i, x: p.x, z: p.z, yaw: s.heading, blade, seed: Math.random(), busy: 0 };
      }) : [];
      const pole = MeshBuilder.CreateCylinder('colours', { height: 3.3, diameter: 0.045, tessellation: 6 }, scene); pole.material = (this.poleMat ||= (() => { const p = new Mat('coloursPole', scene); p.diffuseColor = new Color3(0.2, 0.12, 0.06); return p; })()); pole.parent = visual.root; pole.isPickable = false;
      const flag = createFlag(scene, mine ? nations.player : nations.enemy, { width: 1.5, height: 0.95 }); flag.parent = pole; flag.position.y = 1.15;
      return { s, men, n, pole, flag, gone: false };
    });
  }
  /** Two loose ranks behind the squad's heading. */
  slot(s, i, n) {
    const per = Math.ceil(n / 2), row = Math.floor(i / per), col = (i % per) - (Math.min(per, n - row * per) - 1) / 2, h = s.heading || 0, jit = ((i * 7919) % 13) / 13 - 0.5;
    const a = col * 1.05 + jit * 0.22, b = -row * 1.25 + jit * 0.3, x = s.x + Math.cos(h) * a + Math.sin(h) * b, z = s.z - Math.sin(h) * a + Math.cos(h) * b;
    return !this.nav || this.nav.free(x, z) ? { x, z } : { x: s.x + Math.cos(i) * 0.7, z: s.z + Math.sin(i) * 0.7 };
  }
  world(x, y, z) { const o = this.visual.root.position; return new Vector3(o.x + x, y, o.z + z); }
  /** The ring under the captain's finger: green on good ground. */
  aimAt(p, cover) {
    const a = this.aim ||= (() => { const m = this.ring.clone('aimMark'); m.material = this.ring.material.clone('aimMark'); m.scaling.set(0.42, 0.1, 0.42); return m; })();
    a.setEnabled(!!p); if (!p) return; a.position.set(p.x, this.heightAt(p.x, p.z) + 0.07, p.z); a.material.emissiveColor.copyFromFloats(cover > 0.25 ? 0.3 : 0.9, cover > 0.25 ? 1.2 : 0.75, cover > 0.25 ? 0.4 : 0.4);
  }
  /** A light field piece on two wheels, laid where its crew stand. */
  fieldGun() {
    const k = new Kit(); k.place(0, 0, 0);
    for (const e of [-1, 1]) { const x = e * 0.62, N = 14; for (let i = 0; i < N; i++) { const a = i / N * 6.2832, b = (i + 1) / N * 6.2832; k.beam('timber', [x, 0.62 + Math.sin(a) * 0.56, Math.cos(a) * 0.56], [x, 0.62 + Math.sin(b) * 0.56, Math.cos(b) * 0.56], 0.1, [0.9, 0.6, 0.4]); if (i % 2) k.beam('timber', [x, 0.62, 0], [x, 0.62 + Math.sin(a) * 0.55, Math.cos(a) * 0.55], 0.055, [1, 0.7, 0.45]); } k.box('iron', x, 0.62, 0, 0.16, 0.2, 0.2); }
    k.beam('iron', [-0.7, 0.62, 0], [0.7, 0.62, 0], 0.09); for (const e of [-0.17, 0.17]) k.beam('timber', [e, 0.8, 0.3], [e * 0.7, 0.1, -1.75], 0.13, [0.9, 0.6, 0.4]); k.box('timber', 0, 0.12, -1.7, 0.34, 0.12, 0.3, [0.8, 0.55, 0.4]);
    k.beam('gilt', [0, 0.86, -0.6], [0, 0.98, 0.3], 0.27, [0.55, 0.42, 0.25]); k.beam('gilt', [0, 0.98, 0.3], [0, 1.09, 1.12], 0.2, [0.55, 0.42, 0.25]); k.beam('gilt', [0, 1.075, 1.02], [0, 1.1, 1.18], 0.26, [0.5, 0.38, 0.22]);
    const root = new Mesh('fieldGun', this.scene); root.parent = this.visual.root; const b = k.build(this.scene, root, 'fieldGun'); for (const m of root.getChildMeshes()) { m.isPickable = false; } root.metadata = b; return root;
  }
  gunFired(squad, to, ev) {
    const v = this.squads.find((q) => q.s === squad); if (!v?.gun) return; v.kick = 0.35; const yaw = v.gunYaw, d = new Vector3(Math.sin(yaw), 0.08, Math.cos(yaw)), p = this.world(v.gun.position.x + Math.sin(yaw) * 1.3, v.gun.position.y + 1.1, v.gun.position.z + Math.cos(yaw) * 1.3);
    this.fx.muzzle(p, d); this.audio?.sfx('cannon', { pos: p }); this.fx.shake = Math.min(1, this.fx.shake + 0.2);
    for (let i = 0; i < (ev.grape ? 5 : 1); i++) this.later.push({ at: this.t + 0.28 + i * 0.03, run: () => { const q = to.add(new Vector3((Math.random() - 0.5) * (ev.grape ? 5 : 1.5), 0, (Math.random() - 0.5) * (ev.grape ? 5 : 1.5))); if (ev.grape) this.fx._put(this.fx.haze, 3, q, new Vector3(0, 1, 0), 0.6, 0.2); else this.fx.blast(q); } });
  }
  flagOrder(p) { this.mark.position.set(p.x, this.heightAt(p.x, p.z) + 0.08, p.z); this.mark.setEnabled(true); this.markLeft = 1.4; }

  volley(squad, target) {
    const v = this.squads.find((q) => q.s === squad); if (!v || !target) return;
    let heard = 0; for (const m of v.men) { if (m.seed > 0.85) continue; this.later.push({ at: this.t + m.seed * 0.55, run: () => {
      if (m.dead) return; m.busy = 0.6; const yaw = Math.atan2(target.x - m.x, target.z - m.z); m.yaw = yaw;
      if (m.blade && Math.hypot(target.x - m.x, target.z - m.z) < 9) { m.c.playAction('attack'); return; }
      m.c.playAction('fire'); const y = this.heightAt(m.x, m.z) + 1.42; this.fx.musket(this.world(m.x + Math.sin(yaw) * 1.35, y, m.z + Math.cos(yaw) * 1.35), new Vector3(Math.sin(yaw), 0.02, Math.cos(yaw)));
      if (heard++ < 3) this.audio?.sfx('musket', { pos: this.world(m.x, y, m.z), volume: 0.9 });
    } }); }
  }
  fall(v, at = null) {
    const alive = v.men.filter((m) => !m.dead); if (!alive.length) return; const m = at || alive[Math.floor(Math.random() * alive.length)];
    m.dead = true; m.c.playAction('death'); this.fallen.push(m); if (this.fallen.length > 46) this.fallen.shift().c.dispose();
  }
  /** Nearest living enemy to a point: what a sword stroke can reach. */
  foeNear(x, z, r) { let hit = null; for (const v of this.squads) if (v.s.side === 'enemy' && !v.gone) for (const m of v.men) if (!m.dead) { const d = Math.hypot(m.x - x, m.z - z); if (d < r) { r = d; hit = { m, v }; } } return hit; }

  update(dt) {
    if ((this.sweepT = (this.sweepT || 0) - dt) <= 0) { this.sweepT = 0.5; this.restore.sweep(new Set([...this.squads.flatMap((q) => q.men.map((m) => m.c)), ...this.fallen.map((f) => f.c || f)])); }
    this.t += dt; if (this.later.length) this.later = this.later.filter((e) => { if (e.at > this.t) return true; e.run(); return false; });
    this.muskets.begin(); this.blades.begin();
    if ((this.markLeft -= dt) <= 0) this.mark.setEnabled(false); else this.mark.scaling.x = this.mark.scaling.z = 0.2 + this.markLeft * 0.12;
    const chosen = this.battle.playerSquads[this.battle.selected]; this.ring.setEnabled(chosen?.status === 'active'); if (chosen) this.ring.position.set(chosen.x, this.heightAt(chosen.x, chosen.z) + 0.06, chosen.z);
    for (const v of this.squads) if (v.s.gun) { // the gun goes where its crew goes, trail first
      const s = v.s, g = v.gun ||= this.fieldGun(), moving = (s.still || 0) < 0.4, want = moving ? s.heading + Math.PI : s.heading; v.gunYaw = turnTo(v.gunYaw ?? s.heading, want, dt * 3); v.kick = Math.max(0, (v.kick || 0) - dt * 0.6);
      const gx = s.x + Math.sin(s.heading) * 1.8 - Math.sin(v.gunYaw) * v.kick, gz = s.z + Math.cos(s.heading) * 1.8 - Math.cos(v.gunYaw) * v.kick; g.position.set(gx, this.heightAt(gx, gz), gz); g.rotation.y = v.gunYaw;
    }
    for (const v of this.squads) {
      const { s } = v, routed = s.status !== 'active', want = routed ? 0 : Math.max(1, Math.round(v.n * s.soldiers / s.maxSoldiers));
      let alive = v.men.filter((m) => !m.dead).length; if (!routed) while (alive > want) { this.fall(v); alive--; }
      if (routed && !v.gone) { v.gone = true; v.flee = 0; for (const m of v.men) if (!m.dead && m.seed < 0.35) this.fall(v, m); }
      if (v.gone) v.flee += dt;
      const foe = s.status === 'active' ? this.battle.nearestEnemy(s) : null, near = foe ? Math.hypot(foe.x - s.x, foe.z - s.z) : 1e9, engaged = near < s.range && this.battle.sees(s, foe);
      v.pole.setEnabled(!v.gone); v.pole.position.set(s.x - Math.sin(s.heading) * 0.8, this.heightAt(s.x, s.z) + 1.65, s.z - Math.cos(s.heading) * 0.8); v.flag.updateFlag?.(this.t + s.x, 0.7, 0.45);
      for (const m of v.men) {
        if (m.dead) { m.c.setPosition(m.x, this.heightAt(m.x, m.z), m.z); m.c.update(dt, 0); continue; }
        let to = v.gone ? { x: m.x + (s.side === 'enemy' ? (m.x > 0 ? 9 : -9) : 0), z: m.z + (s.side === 'enemy' ? -12 : 12) } : this.slot(s, m.i, v.n), sp = v.gone ? 6 : 1; m.busy = Math.max(0, m.busy - dt);
        const dx = to.x - m.x, dz = to.z - m.z, d = Math.hypot(dx, dz); let moving = 0;
        if (d > 0.35 && (m.busy <= 0 || d > 3)) {
          sp = v.gone ? 6 : Math.min(s.speed * 1.5, 1.4 + d * 1.6); const k = Math.min(d, sp * dt), nx = m.x + dx / d * k, nz = m.z + dz / d * k;
          if (!this.nav || this.nav.free(nx, nz) || !this.nav.free(m.x, m.z)) { m.x = nx; m.z = nz; } else if (this.nav.free(nx, m.z)) m.x = nx; else if (this.nav.free(m.x, nz)) m.z = nz;
          moving = sp > 2.6 ? 0.9 : 0.45; m.yaw = turnTo(m.yaw, Math.atan2(dx, dz), dt * 9);
        } else if (m.busy <= 0) m.yaw = turnTo(m.yaw, engaged ? Math.atan2(foe.x - m.x, foe.z - m.z) : s.heading, dt * 6);
        m.c.setPosition(m.x, this.heightAt(m.x, m.z), m.z); m.c.setRotation(m.yaw);
        m.c.baseState = engaged && !moving ? (m.blade ? 'guardUp' : 'aim') : 'idle'; m.c.update(dt, moving);
        if (v.gone && v.flee > 6) m.c.root.setEnabled(false); else this.arm(m, moving || !engaged);
      }
    }
    this.muskets.end(); this.blades.end();
  }
  arm(m, atEase) {
    if (m.blade) { this.blades.put(m.c.gripMatrix('sword', m1)); return; }
    if (!atEase || m.busy > 0) { this.muskets.put(m.c.gripMatrix('gun', m1)); return; }
    // At the shoulder: butt in the hand, barrel up and back.
    const h = m.c.handMatrix('r', m1).getTranslation(); h.y += 0.28; Quaternion.RotationYawPitchRollToRef(m.yaw, -1.32, 0, q1); Matrix.ComposeToRef(Vector3.OneReadOnly, q1, h, m1); this.muskets.put(m1);
  }
  cheer(side) { for (const v of this.squads) if (v.s.side === side) for (const m of v.men) if (!m.dead) { m.busy = 3; m.c.playAction('cheer'); } }
  dispose() { this.poleMat?.dispose();
    this.aim?.material.dispose(); this.aim?.dispose();
    for (const v of this.squads) { v.gun?.dispose(); for (const m of v.men) m.c.dispose(); v.flag.dispose(); v.pole.dispose(); }
    this.muskets.dispose(); this.blades.dispose(); this.mark.dispose(); this.ring.material.dispose(); this.ring.dispose(); this.restore();
  }
}
