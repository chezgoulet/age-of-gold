// Showmanship in a duel: hurling a crate and swinging in on a loose halyard.
import { Mesh, MeshBuilder, TransformNode, Vector3, Color3 } from '@babylonjs/core';
import { propParts } from './dressing.js';
import { Mat } from './materials.js';

const SWING = 1.25, THROW = 0.42;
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
      this.anchor = Vector3.Lerp(a, b, 0.35).add(new Vector3(0, 7.2, 0)).add(this.side.scale(0.3)); this.slack = this.anchor.add(new Vector3(0, -5.4, 0)).add(this.side.scale(0.55)).subtract(f.scale(0.9));
      this.rope = MeshBuilder.CreateCylinder('duelRope', { height: 1, diameter: 0.035, tessellation: 5 }, scene); this.rope.isPickable = false; this.rope.parent = root;
      const m = this.rope.material = new Mat('duelRopeMat', scene); m.diffuseColor = new Color3(0.42, 0.33, 0.2); this._span(this.slack);
    }
  }
  _span(end) { const d = end.subtract(this.anchor), n = d.length(); this.rope.position.copyFrom(this.anchor).addInPlace(d.scale(0.5)); this.rope.scaling.y = n; this.rope.rotation.set(0, 0, 0); this.rope.rotationQuaternion = null; this.rope.setDirection(d.scale(1 / n), 0, Math.PI / 2); }
  throw(hit) { if (!this.crate || this.kind) return; this.kind = 'throw'; this.t = 0; this.hit = hit; }
  swing(hit) { if (!this.rope || this.kind) return; this.kind = 'swing'; this.t = 0; this.hit = hit; this.player.setBaseState?.('workTorch'); }
  get busy() { return !!this.kind; }
  update(dt) {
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
    this._span(k < 0.86 ? p.add(new Vector3(0, 1.95, 0)) : Vector3.Lerp(p.add(new Vector3(0, 1.95, 0)), this.slack, (k - 0.86) / 0.14));
    if (k >= 1) { p.copyFrom(a); this.player.root.rotation.x = 0; this.player.setBaseState?.('swordIdle'); this._span(this.slack); this.kind = null; }
  }
  dispose() { if (this.kind === 'swing') { this.player.root.rotation.x = 0; this.player.root.position.copyFrom(this.marks[0]); } this.crate?.dispose(); if (this.rope) { this.rope.material.dispose(); this.rope.dispose(); } }
}
