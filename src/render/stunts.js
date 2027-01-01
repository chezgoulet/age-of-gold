// Showmanship in a duel: hurling a crate and swinging in on a loose halyard.
import { Mesh, RawTexture, Texture, TransformNode, Vector3, VertexBuffer, VertexData, Color3 } from '@babylonjs/core';
import { propParts } from './dressing.js';
import { Mat } from './materials.js';

const SWING = 1.25, THROW = 0.42, RINGS = 30, SIDES = 8, THICK = 0.021;
/** How thick the line is `left` metres from its end: a stopper knot, with a short frayed tail below it. */
export const girth = (left) => left > 0.34 ? 1 : left > 0.14 ? 1 + 1.5 * Math.sin((left - 0.14) / 0.2 * Math.PI) ** 0.7 : 1.35 - 0.5 * left / 0.14;
/** Three strands laid up right-handed, as light and shadow across one turn of the lay. */
function lay(scene) {
  const n = 32, px = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = ((x / n * 3 + y / n * 3) % 1 + 1) % 1, v = 0.42 + 0.58 * Math.sin(k * Math.PI) ** 0.6 - 0.07 * ((x * 7 + y * 13) % 5) / 5, i = (y * n + x) * 4; px[i] = px[i + 1] = px[i + 2] = Math.max(0, v) * 255; px[i + 3] = 255; }
  const t = RawTexture.CreateRGBATexture(px, n, n, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE); t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 8; return t;
}

export class Stunts {
  constructor(scene, { root = null, marks, player, foe, fx = null, ropes = true, crate = true }) {
    Object.assign(this, { scene, root, marks, player, foe, fx }); this.t = -1; this.kind = null; this.hit = false;
    const [a, b] = marks, f = b.subtract(a); f.y = 0; f.normalize(); this.f = f; this.side = new Vector3(f.z, 0, -f.x);
    this.crate = null; this.rope = null;
    if (crate) {
      this.crate = new TransformNode('duelCrate', scene); this.crate.parent = root;
      for (const p of propParts('chestcrate')) { const m = new Mesh('duelCratePart', scene); p.data.applyToMesh(m); m.material = p.mat; m.isPickable = false; m.parent = this.crate; }
      this.rest = a.subtract(f.scale(0.5)).add(this.side.scale(-0.85)); this.crate.position.copyFrom(this.rest); this.crate.rotation.y = 0.5;
    }
    if (ropes) {
      this.anchor = Vector3.Lerp(a, b, 0.35).add(new Vector3(0, 11, 0)).add(this.side.scale(0.3)); this.slack = this.anchor.add(new Vector3(0, -9.2, 0)).add(this.side.scale(0.55)).subtract(f.scale(0.9));
      this.rope = new Mesh('duelRope', scene); this.rope.isPickable = false; this.rope.parent = root; const uv = [], ix = [];
      for (let r = 0; r <= RINGS; r++) for (let q = 0; q <= SIDES; q++) { uv.push(q / SIDES, 0); if (r < RINGS && q < SIDES) { const i = r * (SIDES + 1) + q, j = i + SIDES + 1; ix.push(i, i + 1, j, i + 1, j + 1, j); } }
      const d = new VertexData(); d.positions = this._p = new Float32Array(uv.length / 2 * 3); d.normals = this._n = new Float32Array(this._p.length); d.uvs = this._uv = new Float32Array(uv); d.indices = ix; d.applyToMesh(this.rope, true);
      const m = this.rope.material = new Mat('duelRopeMat', scene); m.diffuseColor = new Color3(0.62, 0.5, 0.33); m.diffuseTexture = this.strands = lay(scene); m.backFaceCulling = false; this.age = 0; this._span(this.slack, 0.35);
    }
  }
  /** Lay the line from aloft to `end`, bellying `sag` metres to leeward. The rings crowd towards the end, where the knot is. */
  _span(end, sag = 0) {
    const A = this.anchor, L = Vector3.Distance(A, end), P = this._p, N = this._n, U = this._uv, S = this.side, F = this.f; let k = 0, u = 0;
    for (let r = 0; r <= RINGS; r++) {
      const left = r === RINGS ? 0 : r > RINGS - 12 ? (RINGS - r) * 0.034 : 0.38 + (L - 0.38) * (1 - r / (RINGS - 12)), t = 1 - left / L, b = Math.sin(t * Math.PI) * sag, R = THICK * girth(left);
      const x = A.x + (end.x - A.x) * t + S.x * b, y = A.y + (end.y - A.y) * t, z = A.z + (end.z - A.z) * t + S.z * b;
      for (let q = 0; q <= SIDES; q++) { const a = q / SIDES * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), nx = S.x * c + F.x * s, nz = S.z * c + F.z * s; P[k] = x + nx * R; P[k + 1] = y; P[k + 2] = z + nz * R; N[k] = nx; N[k + 1] = 0; N[k + 2] = nz; k += 3; U[u + 1] = left / 0.13; u += 2; }
    }
    this.rope.updateVerticesData(VertexBuffer.PositionKind, P, true); this.rope.updateVerticesData(VertexBuffer.NormalKind, N); this.rope.updateVerticesData(VertexBuffer.UVKind, U);
  }
  /** Hanging idle, it swings a hand's breadth with the ship. */
  _idle(dt) { this.age += dt; const t = this.age, e = this.slack.add(this.f.scale(Math.sin(t * 0.9) * 0.13)).addInPlace(this.side.scale(Math.sin(t * 0.67 + 1) * 0.1)); this._span(e, 0.35 + Math.sin(t * 0.9 - 0.6) * 0.06); }
  throw(hit) { if (!this.crate || this.kind) return; this.kind = 'throw'; this.t = 0; this.hit = hit; }
  swing(hit) { if (!this.rope || this.kind) return; this.kind = 'swing'; this.t = 0; this.hit = hit; this.player.setBaseState?.('workTorch'); }
  /** Where the captain's raised left hand will be, standing at `p`: as it was last drawn, carried along. */
  _grip(p) {
    const r = this.player.root, h = this._hand ||= r.getDescendants?.(false).find((n) => /hand_l$/i.test(n.name)); if (!h) return p.add(new Vector3(0, 1.95, 0));
    const o = h.getAbsolutePosition().subtract(r.getAbsolutePosition()), W = this.root?.getWorldMatrix(); return p.add(W ? Vector3.TransformNormal(o, W.clone().invert()) : o);
  }
  get busy() { return !!this.kind; }
  update(dt) {
    if (this.rope && this.kind !== 'swing') this._idle(dt);
    if (!this.kind) return; this.t += dt; const [a, b] = this.marks;
    if (this.kind === 'throw') {
      const k = Math.min(1, this.t / THROW), from = this.rest.add(new Vector3(0, 1.2 * Math.min(1, k * 4), 0)), to = b.add(new Vector3(0, 1.1, 0)).add(this.side.scale(this.hit ? 0 : 0.9));
      Vector3.LerpToRef(from, to, k, this.crate.position); this.crate.position.y += Math.sin(k * Math.PI) * 0.45; this.crate.rotation.x += dt * 7; this.crate.rotation.z += dt * 4;
      if (k >= 1) { this.crate.computeWorldMatrix(true); this.fx?.crash?.(this.crate.getAbsolutePosition().clone()); this.crate.dispose(); this.crate = null; this.kind = null; }
      return;
    }
    // Back, up, and down feet first at the other man.
    const k = Math.min(1, this.t / SWING), s = k < 0.3 ? -0.9 * Math.sin(k / 0.3 * Math.PI / 2) : k < 0.72 ? -0.9 + (k - 0.3) / 0.42 * 2.35 : 1.45 * (1 - (k - 0.72) / 0.28), up = Math.sin(Math.min(1, k / 0.86) * Math.PI) * 1.15;
    const p = this.player.root.position; p.copyFrom(a).addInPlace(this.f.scale(s)); p.y += up; this.player.root.rotation.x = k < 0.8 ? -0.4 * Math.sin(k / 0.8 * Math.PI) : 0;
    const held = this._grip(p), d = held.subtract(this.anchor); held.addInPlace(d.scale(0.42 / d.length())); // the knot hangs below the fist
    this._span(k < 0.1 ? Vector3.Lerp(this.slack, held, k / 0.1) : k < 0.86 ? held : Vector3.Lerp(held, this.slack, (k - 0.86) / 0.14));
    if (k >= 1) { p.copyFrom(a); this.player.root.rotation.x = 0; this.player.setBaseState?.('swordIdle'); this._span(this.slack); this.kind = null; }
  }
  dispose() { if (this.kind === 'swing') { this.player.root.rotation.x = 0; this.player.root.position.copyFrom(this.marks[0]); } this.crate?.dispose(); if (this.rope) { this.strands.dispose(); this.rope.material.dispose(); this.rope.dispose(); } }
}
