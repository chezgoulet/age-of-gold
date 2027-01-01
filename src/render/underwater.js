// Under the surface: water that swallows red first, light coming down in shafts,
// shoals that turn together, and the bright underside of the waves. It wakes
// whenever the camera sinks below the swell and costs nothing above it.
import { Color3, Color4, Mesh, VertexData, StandardMaterial, Vector3, Matrix, Quaternion, Scene } from '@babylonjs/core';
import { setSeaClock } from './terrain.js';

const SHOAL = 220;

function fishMesh(scene) {
  // A lozenge with a forked tail, dark along the back and silver under.
  const ring = [[-0.5, 0.02, 0.012], [-0.3, 0.075, 0.035], [-0.05, 0.12, 0.05], [0.2, 0.085, 0.04], [0.36, 0.03, 0.014]], pos = [], col = [], idx = [], N = 8;
  for (const [z, h, w] of ring) for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2, y = Math.cos(a); pos.push(Math.sin(a) * w, y * h, -z); const s = y > 0.35 ? [0.05, 0.13, 0.2] : y > -0.1 ? [0.55, 0.5, 0.2] : [0.72, 0.8, 0.84]; col.push(...s, 1); }
  for (let r = 0; r < ring.length - 1; r++) for (let i = 0; i < N; i++) { const a = r * N + i, b = r * N + (i + 1) % N; idx.push(a, b, a + N, b, b + N, a + N); }
  const t = pos.length / 3; for (const p of [[0, 0, -0.32], [0, 0.14, -0.56], [0, 0, -0.45], [0, -0.14, -0.56], [0, 0.1, 0.1], [0, 0.19, -0.08], [0, 0.07, -0.2]]) { pos.push(...p); col.push(0.45, 0.42, 0.2, 1); }
  idx.push(t, t + 1, t + 2, t, t + 2, t + 3, t + 4, t + 5, t + 6);
  const m = new Mesh('shoal', scene), v = new VertexData(), nor = []; VertexData.ComputeNormals(pos, idx, nor);
  v.positions = pos; v.indices = idx; v.normals = nor; v.colors = col; v.applyToMesh(m);
  const mat = new StandardMaterial('shoalMat', scene); mat.specularColor = new Color3(0.5, 0.55, 0.6); mat.specularPower = 60; mat.emissiveColor = new Color3(0.03, 0.07, 0.08); mat.backFaceCulling = false; m.material = mat;
  m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.setEnabled(false); return m;
}

export class Underwater {
  constructor(scene, { ocean, sky, rays = null }) {
    Object.assign(this, { scene, ocean, sky, rays }); this.on = false; this.depth = 0; this.clock = 0;
    this.murk = new Color3(); this._clear = null; this.fish = null;
  }

  update(dt, camera, state, storm = 0) {
    const c = camera.globalPosition, level = this.ocean.sampleHeight(c.x, c.z), under = this.ocean.meshes[0]?.isEnabled() && c.y < level && c.y > -40;
    if (under !== this.on) this._switch(under);
    if (!under) return false;
    this.clock += dt; this.depth = level - c.y;
    const sun = Math.max(0, Math.min(1, state.sunDir.y * 1.7 + 0.12)), light = Math.max(0.035, (1 - state.night * 0.95) * sun * (1 - storm * 0.6)), down = Math.exp(-this.depth * 0.045);
    this.murk.set(0.012 * down, 0.165 * down, 0.225 * down).scaleToRef(0.12 + light * 1.1, this.murk);
    const density = 0.021 + storm * 0.02, s = this.scene;
    s.fogMode = Scene.FOGMODE_EXP2; s.fogDensity = density; s.fogColor.copyFrom(this.murk.toGammaSpace()); s.clearColor.set(this.murk.r, this.murk.g, this.murk.b, 1);
    this.ocean.setMurk(this.murk, density); setSeaClock(this.clock + 0.01, light);
    this.rays?.dive({ depth: this.depth, light, murk: this.murk, camera, time: this.clock });
    this._school(c, camera); return true;
  }

  _switch(under) {
    this.on = under; const s = this.scene; this.sky.dome.setEnabled(!under);
    if (under) { this._clear = s.clearColor.clone(); this.fish ||= fishMesh(s); } else { s.clearColor.copyFrom(this._clear || new Color4(0, 0, 0, 1)); this.sky._lastFogDensity = -1; this.ocean.setMurk(this.murk, 0); this.rays?.dive(null); setSeaClock(0, 0); }
    this.fish?.setEnabled(under); this._home = null;
  }

  // One shoal keeping company nearby; each fish trails the leader's path.
  _school(c, camera) {
    if (!this._home || Vector3.Distance(this._home, c) > 45) { this._home = c.add(camera.getDirection(Vector3.Forward()).scale(9)); this._home.y = c.y; }
    this._mats ||= new Float32Array(SHOAL * 16); const h = this._home, q = new Quaternion(), at = new Vector3(), size = new Vector3(), M = new Matrix();
    const floor = -this.ocean.seabed(h.x, h.z) + 0.5;
    const path = (t, o) => { const a = t * 0.16; o.set(h.x + Math.sin(a) * 13 + Math.sin(a * 2.3) * 3, Math.max(floor + 0.6, Math.min(-1.1, h.y - 0.4 + Math.sin(a * 1.7) * 1.1)), h.z + Math.cos(a) * 11 + Math.cos(a * 1.9) * 3); return o; }, a = new Vector3(), b = new Vector3();
    for (let i = 0; i < SHOAL; i++) {
      const r = (k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); }, t = this.clock - r(1) * 7;
      path(t, a); path(t + 0.25, b); const spread = 1.5 + 0.5 * Math.sin(this.clock * 0.4), dx = b.x - a.x, dz = b.z - a.z, wag = Math.sin(this.clock * (9 + r(5) * 4) + i) * 0.16;
      at.set(a.x + (r(2) - 0.5) * 3.2 * spread, Math.max(floor, Math.min(-0.45 - r(7) * 1.6, a.y + (r(3) - 0.5) * 1.6 * spread)), a.z + (r(4) - 0.5) * 3.2 * spread);
      Quaternion.RotationYawPitchRollToRef(Math.atan2(dx, dz) + wag, -(b.y - a.y) * 0.5, 0, q); size.setAll(0.3 + r(6) * 0.22); Matrix.ComposeToRef(size, q, at, M); M.copyToArray(this._mats, i * 16);
    }
    this.fish.thinInstanceSetBuffer('matrix', this._mats, 16, false);
  }

  /** How far down photo mode may look: under the keel, but never into the sand. */
  lowest(x, z) { return -Math.max(0.6, Math.min(9, this.ocean.seabed(x, z) - 0.9)); }
  dispose() { if (this.on) this._switch(false); this.fish?.dispose(); }
}
