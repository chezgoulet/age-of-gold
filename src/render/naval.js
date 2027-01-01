// Powder, iron and splinters. Broadsides ripple down the gun deck, smoke hangs
// and drifts on the wind, shot lands where the simulation says it did, and hurt
// ships trail smoke and burn. One particle system per substance, fed from queues.
import { ParticleSystem, DynamicTexture, Texture, Color4, Vector3, MeshBuilder, PBRMaterial, Color3 } from '@babylonjs/core';

const R = (a, b) => a + Math.random() * (b - a);

/** Sixteen lit billows, baked by tools/build-smoke.py. */
export function puffSheet(scene) {
  const t = new Texture(`${import.meta.env?.BASE_URL || './'}assets/world/smoke.webp`, scene, false, false, Texture.TRILINEAR_SAMPLINGMODE); t.name = 'puffs'; t.hasAlpha = true; return t;
}
function dab(scene, name, stops, streak = false) {
  const t = new DynamicTexture(name, 64, scene, true), g = t.getContext(), f = g.createRadialGradient(32, 32, 0, 32, 32, 31); g.clearRect(0, 0, 64, 64);
  if (streak) { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(28, 2); g.lineTo(37, 6); g.lineTo(34, 62); g.lineTo(27, 50); g.fill(); } else { stops.forEach(([o, a]) => f.addColorStop(o, `rgba(255,255,255,${a})`)); g.fillStyle = f; g.fillRect(0, 0, 64, 64); }
  t.hasAlpha = true; t.update(); return t;
}

/** What white smoke looks like under this sky, against a clear noon: pink at sunset, slate in a storm, dim blue under the moon. */
export function smokeLight({ sunColor, zenith, horizon, night = 0 }) {
  const noon = [0.809, 0.928, 1.112], moon = [0.17, 0.20, 0.26];
  const v = ['r', 'g', 'b'].map((c, i) => (sunColor[c] * 0.55 + (zenith[c] + horizon[c]) * 0.45) / noon[i]), grey = v[0] * 0.3 + v[1] * 0.5 + v[2] * 0.2;
  // Thick smoke scatters the colour of its light half away.
  return v.map((x, i) => Math.min(1.15, (grey + (x - grey) * 0.42) * (0.62 + 0.38 * Math.min(1, grey)) + moon[i] * night));
}

/**
 * Room for every ball that can be in the air at once. Babylon starts with room
 * for 32 and swaps in a bigger buffer when they run out; on WebGPU a recorded
 * draw goes on using the old one, and the whole screen is black until they land.
 */
export function roomForShot(ball, most = 1024) {
  const usual = ball._getInstanceDataStorage;
  ball._getInstanceDataStorage = function () { const s = usual.call(this); if (!s.instancesBuffer) s.instancesBufferSize = Math.max(s.instancesBufferSize, most * 64); return s; };
}

export class NavalEffects {
  constructor(scene) {
    this.scene = scene; this.t = 0; this.shake = 0; this.later = []; this.shot = []; this.wind = new Vector3();
    const sheet = puffSheet(scene), soft = dab(scene, 'softDab', [[0, 0.9], [0.4, 0.4], [1, 0]]), chip = dab(scene, 'chipDab', [], true);
    const make = (name, cap, tex, o) => {
      const p = new ParticleSystem(name, cap, scene), queue = []; let cur = null;
      p.particleTexture = tex; p.emitter = Vector3.Zero(); p.blendMode = o.add ? ParticleSystem.BLENDMODE_ADD : ParticleSystem.BLENDMODE_STANDARD;
      p.minLifeTime = o.life[0]; p.maxLifeTime = o.life[1]; p.minInitialRotation = o.lit ? -0.5 : 0; p.maxInitialRotation = o.lit ? 0.5 : 6.28; p.minAngularSpeed = -(o.spin || 0); p.maxAngularSpeed = o.spin || 0;
      p.minEmitPower = p.maxEmitPower = 1; p.updateSpeed = 1 / 60; p.gravity = new Vector3(0, o.gravity || 0, 0); p.preWarmCycles = 0;
      if (tex === sheet) { p.isAnimationSheetEnabled = true; p.spriteCellWidth = p.spriteCellHeight = 256; p.startSpriteCellID = 0; p.endSpriteCellID = 15; p.spriteCellChangeSpeed = 0; p.spriteRandomStartCell = true; }
      for (const [k, a, b] of o.size) p.addSizeGradient(k, a, b);
      for (const [k, c] of o.color) p.addColorGradient(k, new Color4(...c));
      if (o.drag) p.addLimitVelocityGradient(0, 60), p.addLimitVelocityGradient(0.12, o.drag * 3), p.addLimitVelocityGradient(1, o.drag), p.limitVelocityDamping = 0.25;
      p.startPositionFunction = (_w, pos) => { cur = queue.shift() || cur; if (cur) pos.copyFromFloats(cur[0], cur[1], cur[2]); };
      p.startDirectionFunction = (_w, dir) => { if (cur) dir.copyFromFloats(cur[3], cur[4], cur[5]); };
      p.renderingGroupId = 1; p.emitRate = 0; p.manualEmitCount = 0; p.start();
      return { p, queue, cap, base: o.color };
    };
    this.smoke = make('powderSmoke', 1500, sheet, { lit: true, life: [4.5, 10], spin: 0.09, gravity: 0.12, drag: 1.1, size: [[0, 1.3, 2.2], [0.05, 3.2, 5.6], [0.4, 6.5, 11], [1, 11, 19]], color: [[0, [1.25, 1.14, 0.95, 0.8]], [0.12, [1.16, 1.12, 1.04, 0.62]], [0.5, [1.04, 1.05, 1.06, 0.28]], [1, [0.90, 0.92, 0.96, 0]]] });
    this.haze = make('musketSmoke', 700, sheet, { lit: true, life: [1.8, 4.5], spin: 0.2, gravity: 0.15, drag: 0.7, size: [[0, 0.2, 0.45], [0.12, 0.7, 1.3], [1, 2.2, 4.2]], color: [[0, [1.2, 1.12, 1.0, 0.8]], [0.2, [1.12, 1.1, 1.05, 0.46]], [1, [0.95, 0.95, 0.98, 0]]] });
    this.spark = make('panFlash', 160, sheet, { add: true, life: [0.05, 0.1], spin: 3, size: [[0, 0.25, 0.4], [1, 0.6, 0.95]], color: [[0, [5, 3, 1.2, 0.9]], [1, [0.8, 0.2, 0.03, 0]]] });
    this.soot = make('sootSmoke', 420, sheet, { lit: true, life: [3, 7], spin: 0.15, gravity: 0.9, drag: 2.2, size: [[0, 0.8, 1.6], [1, 6, 10]], color: [[0, [0.13, 0.12, 0.11, 0.85]], [0.5, [0.21, 0.205, 0.20, 0.5]], [1, [0.36, 0.36, 0.36, 0]]] });
    this.fire = make('gunFire', 420, sheet, { add: true, life: [0.07, 0.17], spin: 3, size: [[0, 0.7, 1.3], [1, 2.2, 3.8]], color: [[0, [6, 3.6, 1.4, 1]], [0.5, [3.4, 1.3, 0.3, 0.8]], [1, [0.6, 0.12, 0.02, 0]]] });
    this.flame = make('shipFire', 260, sheet, { add: true, life: [0.4, 1.1], spin: 1.6, gravity: 4, size: [[0, 0.5, 1.0], [0.3, 0.7, 1.3], [1, 0.15, 0.4]], color: [[0, [1.6, 0.85, 0.3, 0.5]], [0.5, [1.1, 0.42, 0.09, 0.34]], [1, [0.3, 0.08, 0.02, 0]]] });
    this.vent = make('floorFire', 700, sheet, { add: true, life: [0.28, 0.72], spin: 2.2, gravity: 5, size: [[0, 0.35, 0.6], [0.35, 0.6, 1.1], [1, 0.12, 0.35]], color: [[0, [2.6, 1.5, 0.55, 0.85]], [0.4, [2.0, 0.75, 0.14, 0.7]], [0.8, [0.9, 0.18, 0.03, 0.35]], [1, [0.2, 0.03, 0.01, 0]]] });
    this.water = make('shotSplash', 620, soft, { life: [0.6, 1.7], gravity: -11, size: [[0, 0.3, 0.7], [1, 1.2, 2.4]], color: [[0, [0.9, 0.95, 1, 0.5]], [0.6, [0.88, 0.94, 0.98, 0.28]], [1, [0.85, 0.92, 0.97, 0]]] });
    this.surf = make('rockSpray', 360, sheet, { lit: true, life: [0.9, 1.9], spin: 0.8, gravity: -9, size: [[0, 0.5, 1.1], [0.3, 1.4, 2.8], [1, 2.8, 5.2]], color: [[0, [1.5, 1.55, 1.6, 0.75]], [0.45, [1.4, 1.46, 1.52, 0.42]], [1, [1.3, 1.36, 1.42, 0]]] });
    this.scud = make('spindrift', 900, sheet, { lit: true, life: [0.9, 2.2], spin: 0.5, gravity: -3.2, size: [[0, 0.5, 1.2], [0.3, 1.8, 3.6], [1, 4.5, 8.5]], color: [[0, [1.35, 1.42, 1.48, 0.42]], [0.35, [1.3, 1.36, 1.42, 0.22]], [1, [1.2, 1.26, 1.32, 0]]] });
    this.wood = make('splinters', 420, chip, { life: [0.7, 1.7], spin: 13, gravity: -11, size: [[0, 0.16, 0.6], [1, 0.16, 0.6]], color: [[0, [0.34, 0.2, 0.1, 1]], [0.85, [0.28, 0.17, 0.09, 1]], [1, [0.28, 0.17, 0.09, 0]]] });
    this.all = [this.haze, this.spark, this.smoke, this.soot, this.fire, this.flame, this.vent, this.water, this.surf, this.scud, this.wood];
    const iron = new PBRMaterial('shotIron', scene); iron.albedoColor = new Color3(0.02, 0.02, 0.022); iron.metallic = 0.4; iron.roughness = 0.6;
    this.ball = MeshBuilder.CreateSphere('shotBall', { diameter: 1, segments: 8 }, scene); this.ball.material = iron; this.ball.isVisible = false; this.pool = []; roomForShot(this.ball);
  }
  _ball(d) { const m = this.pool.pop() || this.ball.createInstance('shot'); m.isPickable = false; m.scaling.setAll(d); m.setEnabled(true); return m; }
  _put(sys, n, at, dir, spread, jitter = 0.3) { for (let i = 0; i < n && sys.queue.length < sys.cap; i++) sys.queue.push([at.x + R(-jitter, jitter), at.y + R(-jitter, jitter), at.z + R(-jitter, jitter), dir.x + R(-spread, spread), dir.y + R(-spread, spread) * 0.6, dir.z + R(-spread, spread)]); }

  muzzle(at, dir) {
    this._put(this.fire, 4, at.add(dir.scale(0.7)), dir.scale(9), 2, 0.2);
    for (let i = 0; i < 17; i++) { const u = i / 16; this._put(this.smoke, 1, at.add(dir.scale(0.4 + u * 1.6)), dir.scale(2 + u * u * 23).add(this.wind.scale(0.1)), 2.4 - u * 1.4, 0.3); }
  }
  musket(at, dir) { this._put(this.spark, 2, at, dir.scale(2), 0.5, 0.05); this._put(this.haze, 5, at, dir.scale(3.4), 0.7, 0.1); }
  /** Dark smoke off a fire that has burned a long time. */
  smoulder(at) { this._put(this.soot, 1, at, new Vector3(this.wind.x * 0.1, 1.5, this.wind.z * 0.1), 0.25, 0.15); }
  /** Round shot striking a wall or the street. */
  blast(at) { this._put(this.fire, 3, at, new Vector3(0, 2, 0), 2, 0.4); this._put(this.soot, 5, at, new Vector3(0, 3, 0), 1.6, 0.8); this._put(this.wood, 16, at, new Vector3(0, 7, 0), 5, 0.4); this._put(this.smoke, 5, at, new Vector3(0, 2, 0), 2, 0.8); }
  /** A crate bursting on a man or the deck. */
  crash(at) { this._put(this.wood, 14, at, new Vector3(0, 1.8, 0), 2.6, 0.2); }
  /** A sea bursting against a rock face: a fan of water thrown up and falling back outward. */
  breaker(x, z, a, k = 1) {
    const sx = -Math.sin(a), sz = Math.cos(a), at = new Vector3(), dir = new Vector3();
    for (let i = 0, n = 26 + 24 * k; i < n; i++) { const u = R(-1, 1), w = u * (2.6 + 2.2 * k), up = (1 - u * u) * R(4, 10) * k; at.set(x + sx * w, 0.4, z + sz * w); dir.set(Math.cos(a) * R(0.4, 2.2) + sx * u * 2.4 + this.wind.x * 0.12, up + 1, Math.sin(a) * R(0.4, 2.2) + sz * u * 2.4 + this.wind.z * 0.12); this._put(i % 3 ? this.surf : this.water, 1, at, dir, 0.7, 0.5); }
  }
  /** The top torn off a breaking sea and carried away down the wind. */
  spindrift(x, y, z, k = 1) {
    const l = Math.hypot(this.wind.x, this.wind.z) || 1, wx = this.wind.x / l, wz = this.wind.z / l, at = new Vector3(), dir = new Vector3();
    for (let i = 0, n = 10 + 8 * k; i < n; i++) { const u = R(-1, 1), w = u * (5 + 4 * k); at.set(x - wz * w + wx * R(-1.5, 1.5), y + R(0, 0.5), z + wx * w + wz * R(-1.5, 1.5)); const v = l * R(0.45, 0.95); dir.set(wx * v, R(1.2, 3.6) * k, wz * v); this._put(this.scud, 1, at, dir, 0.8, 0.3); }
  }
  /** A thrown stone skittering to rest. */
  pebble(at) { this._put(this.wood, 5, at, new Vector3(0, 2.2, 0), 1.2, 0.05); this._put(this.haze, 2, at, new Vector3(0, 0.4, 0), 0.3, 0.05); }
  /** A tongue of fire from a hole in the floor, fed for as long as it burns. */
  jet(at, dt) { let n = dt * 46; while (n > 0) { if (Math.random() < n) this._put(this.vent, 1, at, new Vector3(0, 3.6, 0), 0.45, 0.12); n--; } if (Math.random() < dt * 0.9) this._put(this.soot, 1, new Vector3(at.x, at.y + 2.2, at.z), new Vector3(0, 1, 0), 0.3, 0.2); }
  splash(at) { for (let i = 0; i < 20; i++) this._put(this.water, 1, at, new Vector3(0, R(4, 14), 0), 1.4, 0.35); }
  strike(at, out, grape = false) {
    this._put(this.wood, grape ? 4 : 13, at, out.scale(5).add(new Vector3(0, 4, 0)), 5, 0.3); this._put(this.fire, 1, at, out.scale(1), 0.5, 0.1);
    this._put(this.soot, grape ? 1 : 3, at, out.scale(2.5), 1, 0.3);
  }

  /**
   * One broadside. `from`/`to` are ship visuals; `hits` of `shots` land on the
   * target and the rest go long, short or wide. onHit fires as each one lands.
   */
  broadside(from, to, { shots = 4, hits = 2, type = 'round', chase = false, angle = 'square', onHit = null, onShot = null } = {}) {
    const A = from.root, B = to.root, bx = B.position.x - A.position.x, bz = B.position.z - A.position.z, h = A.rotation.y;
    const side = bx * Math.cos(h) - bz * Math.sin(h) > 0 ? 1 : -1, cls = from.cls || { length: 24, beam: 6 }, tc = to.cls || cls;
    const ports = from.gunPorts?.(side) || Array(Math.max(1, Math.ceil((cls.maxGuns || 8) / 2))).fill(0).map((_, i, a) => [side * cls.beam * 0.5, 1.6, (a.length > 1 ? i / (a.length - 1) - 0.5 : 0) * cls.length * 0.55]);
    const fire = chase ? ports.slice(0, 2) : ports, balls = Math.min(shots, 14), lands = Array.from({ length: balls }, (_, i) => i < hits).sort(() => Math.random() - 0.5);
    const n = Math.max(fire.length, balls);
    for (let i = 0; i < n; i++) this.later.push({ at: this.t + i * 0.075 + R(0, 0.05), run: () => {
      if (A.isDisposed() || B.isDisposed()) return;
      const p = fire[i % fire.length], at = Vector3.TransformCoordinates(new Vector3(p[0], p[1], p[2]), A.computeWorldMatrix(true)), out = Vector3.TransformNormal(new Vector3(side, 0.06, 0), A.getWorldMatrix()).normalize();
      if (i < fire.length) { this.muzzle(at, out); onShot?.(at, i); }
      if (i >= balls) return;
      const hit = lands[i], u = R(-0.4, 0.4) * tc.length, near = -Math.sign((A.position.x - B.position.x) * -Math.cos(B.rotation.y) + (A.position.z - B.position.z) * Math.sin(B.rotation.y)) || 1;
      const aim = Vector3.TransformCoordinates(new Vector3(near * tc.beam * 0.44, type === 'chain' ? R(5, tc.length * 0.4) : type === 'grape' ? R(2.4, 4) : R(1, 3.2), u), B.computeWorldMatrix(true)), line = aim.subtract(at), d = line.length();
      if (hit && type !== 'chain' && (angle === 'stern' || angle === 'bow')) aim.copyFrom(Vector3.TransformCoordinates(new Vector3(R(-0.32, 0.32) * tc.beam, R(1.4, 3.6), (angle === 'stern' ? -0.47 : 0.45) * tc.length), B.getWorldMatrix())), line.copyFrom(aim.subtract(at));
      if (!hit) { const k = Math.random() < 0.5 ? R(0.62, 0.88) : R(1.12, 1.4), w = R(-6, 6); aim.copyFrom(at.add(line.scale(k))); aim.x += line.z / d * w; aim.z -= line.x / d * w; aim.y = 0; }
      const parts = type === 'grape' ? 5 : type === 'chain' ? 2 : 1;
      for (let q = 0; q < parts; q++) this.shot.push({ mesh: this._ball(type === 'grape' ? 0.1 : 0.24), from: at.clone(), to: parts > 1 ? aim.add(new Vector3(R(-0.8, 0.8), R(-0.5, 0.5), R(-0.8, 0.8))) : aim.clone(), t: 0, dur: Math.max(0.12, d / 175), arc: d * 0.022, spin: parts === 2 ? q * Math.PI : null, hit, lead: q === 0, grape: type === 'grape', out: at.subtract(aim).normalize(), onHit });
    } });
  }
  /** Canvas holed: rags and dust, no splinters to speak of. */
  tear(at) { this._put(this.haze, 3, at, new Vector3(0, 0.6, 0), 2, 0.5); this._put(this.wood, 3, at, new Vector3(0, 2, 0), 3, 0.4); }
  /** Put an iron ball wherever the simulation has one in the air. */
  syncShot(volleys) {
    const live = this.live ||= []; let n = 0;
    for (const v of volleys) for (const b of v.balls) for (let q = 0, k = v.type === 'grape' ? 4 : v.type === 'chain' ? 2 : 1; q < k; q++) {
      const m = live[n] ||= this._ball(0.3); n++; m.setEnabled(true); m.scaling.setAll(v.type === 'grape' ? 0.13 : 0.32); m.position.set(b.x, b.y, b.z);
      if (k === 2) { const a = b.age * 20 + q * Math.PI; m.position.x += Math.cos(a) * 0.55; m.position.y += Math.sin(a) * 0.55; } else if (k === 4) { m.position.x += Math.sin(q * 2.4 + b.id) * (0.2 + b.age); m.position.y += Math.cos(q * 1.7 + b.id) * (0.2 + b.age * 0.6); }
    }
    while (live.length > n) { const m = live.pop(); m.setEnabled(false); this.pool.push(m); }
  }
  /** Where the shot would go: beads along each path, a ring where it ends, gold when it would strike. */
  showAim(paths, steady = 0) {
    if (!paths) { this.beads?.setEnabled(false); return; }
    const N = 13, m = this.beads ||= (() => { const s = MeshBuilder.CreateSphere('aimBeads', { diameter: 1, segments: 6 }, this.scene), mat = new PBRMaterial('aimBeads', this.scene); mat.unlit = true; mat.albedoColor = Color3.White(); mat.alpha = 0.85; s.material = mat; s.isPickable = false; s.renderingGroupId = 1; s.alwaysSelectAsActiveMesh = true; s._m = new Float32Array(16 * 5 * (N + 1)); s._c = new Float32Array(4 * 5 * (N + 1)); return s; })();
    m.setEnabled(true); let k = 0; const M = m._m, C = m._c, cam = this.scene.activeCamera.globalPosition;
    for (const { path, hit } of paths.slice(0, 5)) for (let i = 1; i <= N + 1; i++) {
      const u = Math.min(1, i / N) * (path.length - 1), a = path[Math.floor(u)], b = path[Math.min(path.length - 1, Math.floor(u) + 1)], f = u % 1, end = i > N, x = a.x + (b.x - a.x) * f, y = Math.max(0.15, a.y + (b.y - a.y) * f), z = a.z + (b.z - a.z) * f;
      const r = Math.hypot(x - cam.x, y - cam.y, z - cam.z) * (end ? 0.011 : 0.0034 + 0.0016 * steady); M.fill(0, k * 16, k * 16 + 16); M[k * 16] = M[k * 16 + 5] = M[k * 16 + 10] = r; if (end && !hit) M[k * 16 + 5] = r * 0.12; M[k * 16 + 12] = x; M[k * 16 + 13] = y; M[k * 16 + 14] = z; M[k * 16 + 15] = 1;
      const c = hit ? [1, 0.72, 0.22] : [0.86, 0.92, 1]; C[k * 4] = c[0]; C[k * 4 + 1] = c[1]; C[k * 4 + 2] = c[2]; C[k * 4 + 3] = 1; k++;
    }
    if (m.thinInstanceCount !== k || !m._set) { m._set = true; m.thinInstanceSetBuffer('matrix', M, 16, false); m.thinInstanceSetBuffer('color', C, 4, false); m.thinInstanceCount = k; } else { m.thinInstanceBufferUpdated('matrix'); m.thinInstanceBufferUpdated('color'); }
  }
  /** Smoke and fire from a wounded hull, in proportion to what is left of it. */
  wounds(vis, hull, dt, { flames = true } = {}) {
    if (hull > 0.55 || !vis?.root || vis.root.isDisposed()) return;
    const cls = vis.cls || { length: 24, beam: 6 }, W = vis.root.getWorldMatrix(), hurt = 1 - hull / 0.55, at = (u, y = 1.6) => Vector3.TransformCoordinates(new Vector3(R(-0.25, 0.25) * cls.beam, (vis.deckAt?.(u * cls.length) ?? 2) + y, u * cls.length), W);
    const p = vis.root.position, w = (vis._wake ||= { x: p.x, z: p.z, v: new Vector3() }); if (dt > 0) w.v.set(Math.max(-14, Math.min(14, (p.x - w.x) / dt)), 0, Math.max(-14, Math.min(14, (p.z - w.z) / dt))); w.x = p.x; w.z = p.z;
    if (Math.random() < dt * (4 + hurt * 16)) this._put(this.soot, 1, at(R(-0.12, 0.08)), new Vector3(0, 2.5, 0).add(this.wind.scale(0.12)).add(w.v.scale(0.4)), 0.7, 0.5);
    if (flames && hull < 0.3) for (let k = 0; k < 4; k++) if (Math.random() < dt * 40 * hurt) this._put(this.flame, 1, at([-0.1, 0.16][k % 2] + R(-0.03, 0.03), 0.2), w.v.add(new Vector3(0, 1.6, 0)), 0.5, 0.5);
  }
  founder(vis, dt) { // foam along the waterline of a ship going down
    const cls = vis.cls || { length: 24, beam: 6 }, p = vis.root.position, h = vis.root.rotation.y;
    if (Math.random() < dt * 40) { const u = R(-0.5, 0.5) * cls.length, w = R(-0.6, 0.6) * cls.beam; this._put(this.water, 2, new Vector3(p.x + Math.sin(h) * u + Math.cos(h) * w, 0.2, p.z + Math.cos(h) * u - Math.sin(h) * w), new Vector3(0, R(1, 5), 0), 1.2, 0.5); }
  }

  update(dt, { windDir = 0, windSpeed = 10, sky = null } = {}) {
    this.t += dt; this.wind.set(-Math.sin(windDir) * windSpeed * 0.5, 0, -Math.cos(windDir) * windSpeed * 0.5); this.shake = Math.max(0, this.shake - dt * 1.8);
    for (const s of [this.smoke, this.soot]) { s.p.gravity.x = this.wind.x * 0.35; s.p.gravity.z = this.wind.z * 0.35; }
    const L = sky ? smokeLight(sky) : [1, 1, 1], was = this._lit;
    if (!was || L.some((v, q) => Math.abs(v - was[q]) > 0.015)) { // smoke takes the light of the hour, and a gun lights its own from within
      this._lit = L; const dark = Math.max(0, 1 - Math.max(...L) * 1.6);
      for (const s of [this.haze, this.smoke, this.soot, this.water, this.scud]) s.p.getColorGradients().forEach((g, i) => { const c = s.base[i][1], w = i === 0 && (s === this.smoke || s === this.haze) ? dark * 0.8 : 0; g.color1.set(c[0] * L[0] + w, c[1] * L[1] + w * 0.52, c[2] * L[2] + w * 0.2, c[3]); });
    }
    if (this.later.length) this.later = this.later.filter((e) => { if (e.at > this.t) return true; e.run(); return false; });
    for (let i = this.shot.length - 1; i >= 0; i--) {
      const s = this.shot[i], k = Math.min(1, (s.t += dt) / s.dur), p = s.mesh.position; Vector3.LerpToRef(s.from, s.to, k, p); p.y += Math.sin(k * Math.PI) * s.arc;
      if (s.spin != null) { p.x += Math.cos(s.t * 22 + s.spin) * 0.5; p.y += Math.sin(s.t * 22 + s.spin) * 0.5; }
      if (k < 1) continue;
      s.mesh.setEnabled(false); this.pool.push(s.mesh); this.shot.splice(i, 1);
      if (s.hit) { this.strike(s.to, s.out, s.grape); if (s.lead) s.onHit?.(s.to); } else if (s.lead) this.splash(s.to);
    }
    for (const s of this.all) { s.p.updateSpeed = dt; s.p.manualEmitCount = Math.min(s.queue.length, s.cap - s.p.getActiveCount()); if (s.queue.length > s.cap) s.queue.length = s.cap; }
  }
  get busy() { return this.later.length + this.shot.length; }
  clear() { this.later = []; for (const s of this.shot) s.mesh.dispose(); this.shot = []; for (const s of this.all) { s.queue.length = 0; s.p.reset(); } }
}
