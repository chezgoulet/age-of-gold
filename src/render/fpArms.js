// First-person arms: the captain's own body with all but the arms cut away.
// The weapon is posed in view and both arms reach for it with two-bone IK, so
// the hands always meet the grip; fingers keep the curl of the animation clips.
import { TransformNode, Vector3, Matrix, VertexBuffer } from '@babylonjs/core';
import { createCharacter } from './character.js';
import { ITEM_BY_ID } from '../sim/content.js';

const ARM = /^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)_/;
const LONG = new Set(['musket', 'carbine', 'blunderbuss']);
const V = (a) => new Vector3(a[0], a[1], a[2]);

/**
 * The shirt sleeve lies just inside the coat's and shows through a bent elbow.
 * Of the long sleeves on each arm it reaches furthest; keep only its cuff.
 */
function trimShirt(mesh, idx) {
  const P = mesh.getVerticesData(VertexBuffer.PositionKind), first = new Map(), same = [];
  for (let i = 0; i < P.length / 3; i++) { const k = `${P[i * 3].toFixed(4)},${P[i * 3 + 1].toFixed(4)},${P[i * 3 + 2].toFixed(4)}`; if (!first.has(k)) first.set(k, i); same.push(first.get(k)); }
  const up = same.slice(), find = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let i = 0; i < idx.length; i += 3) { const a = find(same[idx[i]]); up[find(same[idx[i + 1]])] = a; up[find(same[idx[i + 2]])] = a; }
  const span = new Map(), out = (v) => Math.abs(P[v * 3]);
  for (const v of idx) { const r = find(same[v]), s = span.get(r) || { side: Math.sign(P[v * 3]), lo: 9, hi: 0 }; s.lo = Math.min(s.lo, out(v)); s.hi = Math.max(s.hi, out(v)); span.set(r, s); }
  for (const side of [-1, 1]) {
    const sleeves = [...span].filter(([, s]) => s.side === side && s.lo < 0.25 && s.hi - s.lo > 0.3).sort((a, b) => b[1].hi - a[1].hi);
    if (sleeves.length < 2) continue;
    const [shirt, { hi }] = sleeves[0]; let n = 0;
    for (let i = 0; i < idx.length; i += 3) { const t = [idx[i], idx[i + 1], idx[i + 2]]; if (find(same[t[0]]) === shirt && Math.min(...t.map(out)) < hi - 0.09) continue; idx[n++] = t[0]; idx[n++] = t[1]; idx[n++] = t[2]; }
    idx.length = n;
  }
}

/** Keep only triangles that hang from the arm bones. */
function cutToArms(mesh, skeleton) {
  mesh.makeGeometryUnique();
  const arm = new Set(skeleton.bones.map((b, i) => (ARM.test(b.name) ? (b.getIndex?.() ?? i) : -1)));
  const J = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind), W = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind), I = mesh.getIndices(), out = [];
  const on = (v) => { let s = 0; for (let k = 0; k < 4; k++) if (arm.has(J[v * 4 + k])) s += W[v * 4 + k]; return s > 0.6; };
  for (let i = 0; i < I.length; i += 3) if (on(I[i]) && on(I[i + 1]) && on(I[i + 2])) out.push(I[i], I[i + 1], I[i + 2]);
  trimShirt(mesh, out);
  mesh.setIndices(out); mesh.alwaysSelectAsActiveMesh = true; mesh.receiveShadows = false; mesh.isPickable = false;
  return out.length / 3;
}

/** Rotation whose rows are x, y, z with z along `z` and y as near `up` as it can be. */
function basis(z, up, at = Vector3.ZeroReadOnly) {
  const Z = z.normalizeToNew(), X = Vector3.Cross(up, Z); if (X.lengthSquared() < 1e-8) X.set(1, 0, 0); X.normalize();
  const Y = Vector3.Cross(Z, X);
  return Matrix.FromValues(X.x, X.y, X.z, 0, Y.x, Y.y, Y.z, 0, Z.x, Z.y, Z.z, 0, at.x, at.y, at.z, 1);
}

// Poses in view space: where the palm is, where the blade or barrel points, and
// which way the edge (swords) or the top (guns) faces.
const pose = (at, to, face) => ({ at: V(at), to: V(to).normalize(), face: V(face).normalize() });
const GUARD = pose([0.25, -0.25, 0.5], [-0.34, 0.78, 0.52], [-0.3, -0.45, 0.8]);
const AIM = pose([0.15, -0.19, 0.5], [-0.035, 0.03, 1], [0.05, 1, 0]);
const SHOULDER = pose([0.13, -0.185, 0.36], [-0.05, 0.035, 1], [0.03, 1, 0]);
const LOW = { sword: pose([0.3, -0.42, 0.4], [-0.5, 0.55, 0.65], [-0.3, -0.45, 0.8]), gun: pose([0.24, -0.33, 0.4], [-0.45, 0.35, 0.8], [0.1, 1, -0.2]) };
const AWAY = pose([0.3, -0.85, 0.15], [0, -0.3, 1], [0, 1, 0]);
const SWINGS = [ // wind-up, contact, follow-through
  [pose([0.42, 0.06, 0.36], [0.55, 0.8, -0.25], [-0.6, -0.2, 0.8]), pose([0.1, -0.09, 0.62], [-0.12, 0.34, 0.93], [-0.75, -0.65, 0.15]), pose([-0.24, -0.33, 0.46], [-0.86, -0.22, 0.46], [-0.4, -0.8, -0.3])],
  [pose([-0.16, -0.06, 0.42], [-0.86, 0.5, 0.12], [0.2, 0, 0.9]), pose([0.1, -0.12, 0.62], [0.08, 0.2, 0.97], [0.96, -0.2, 0]), pose([0.44, -0.22, 0.44], [0.9, 0.08, 0.42], [0.4, -0.3, -0.85])],
  [pose([0.3, -0.18, 0.24], [-0.1, 0.08, 1], [-0.2, -1, 0]), pose([0.07, -0.13, 0.68], [-0.06, 0.06, 1], [-0.2, -1, 0]), pose([0.12, -0.16, 0.6], [-0.06, 0.1, 1], [-0.2, -1, 0])],
];
const ease = (x) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
const blend = (a, b, t) => ({ at: Vector3.Lerp(a.at, b.at, t), to: Vector3.Lerp(a.to, b.to, t).normalize(), face: Vector3.Lerp(a.face, b.face, t).normalize() });

export function createFirstPersonArms(scene, camera, { weaponId = 'cutlass' } = {}) {
  const root = new TransformNode('fpArms', scene); root.parent = camera;
  const body = createCharacter(scene, { kind: 'captain', name: 'fpArms', minimalGear: true }); if (body.face) body.face.off = true; // only the arms are left
  body.root.parent = root; body.root.position.set(0, -1.55, -0.1);
  let triangles = 0;
  for (const m of body.root.getChildMeshes()) { if (m.skeleton) triangles += cutToArms(m, m.skeleton); else if (m.getTotalVertices()) m.setEnabled(false); }
  for (const n of [body.hatNode, body.regaliaNode, body.hairNode, body.beardNode, body.scabbard]) n?.setEnabled?.(false);

  const rigged = !!body.gripFrame;
  let itemId = weaponId, kind = 'sword', drawn = false, bob = 0, swing = null, strokes = 0, recoil = 0, reload = null, moving = 0, sprint = false;
  let now = blend(AWAY, AWAY, 0), left = { at: new Vector3(-0.26, -0.85, 0.15), k: 0 };
  const kindOf = (id) => (ITEM_BY_ID.get(id)?.weaponType === 'firearm' ? (LONG.has(id) ? 'long' : 'pistol') : 'sword');

  // ---- two-bone IK, in world space, after the clips have posed the skeleton ----
  const where = (n) => { n.computeWorldMatrix(true); return n.getAbsolutePosition().clone(); };
  /** Turn `node` in the world so frame `from` lands on frame `to`; optionally move it. */
  function turn(node, from, to, at = null) {
    const world = node.computeWorldMatrix(true).clone(), origin = at || world.getTranslation(); world.setTranslationFromFloats(0, 0, 0);
    const next = world.multiply(Matrix.Transpose(from)).multiply(to); next.setTranslation(origin);
    next.multiply(Matrix.Invert(node.parent.computeWorldMatrix(true))).decompose(undefined, node.rotationQuaternion, at ? node.position : undefined);
    node.computeWorldMatrix(true);
  }
  /** Bring the hand's grip frame onto `grip` (world), bending the elbow toward `pole`. */
  function reach(side, grip, frameKind, shoulder, pole) {
    const [up, lo, hand, idx, pin] = ['upperarm', 'lowerarm', 'hand', 'index_01', 'pinky_01'].map((n) => body.boneNode(`${n}_${side}`));
    const s0 = where(up), e0 = where(lo), w0 = where(hand), a = Vector3.Distance(s0, e0), b = Vector3.Distance(e0, w0);
    const wristInGrip = Vector3.TransformCoordinates(w0, Matrix.Invert(body.gripFrame(frameKind, side))), wrist = Vector3.TransformCoordinates(wristInGrip, grip);
    const line = wrist.subtract(shoulder), d = Math.min(line.length(), (a + b) * 0.995); line.normalize();
    // Out of reach: slide the shoulder rather than let the hand leave the grip.
    const s = wrist.subtract(line.scale(d)), along = (a * a - b * b + d * d) / (2 * d), off = Math.sqrt(Math.max(0, a * a - along * along));
    const side0 = pole.subtract(line.scale(Vector3.Dot(pole, line))).normalize(), elbow = s.add(line.scale(along)).add(side0.scale(off));
    const n0 = Vector3.Cross(e0.subtract(s0), w0.subtract(e0)), n1 = Vector3.Cross(elbow.subtract(s), wrist.subtract(elbow));
    turn(up, basis(e0.subtract(s0), n0), basis(elbow.subtract(s), n1), s);
    const e1 = where(lo), w1 = where(hand), thumb = where(idx).subtract(where(pin)), g = grip.getRotationMatrix();
    const thumb1 = Vector3.TransformNormal(Vector3.TransformNormal(thumb, Matrix.Invert(body.gripFrame(frameKind, side)).getRotationMatrix()), g);
    turn(lo, basis(w1.subtract(e1), thumb), basis(wrist.subtract(e1), thumb1));
    where(hand); turn(hand, body.gripFrame(frameKind, side).getRotationMatrix(), g);
  }
  const frameOf = (p) => { const Z = p.to; return kind === 'sword' ? edgeBasis(Z, p.face, p.at) : basis(Z, p.face, p.at); };
  function edgeBasis(z, edge, at) { // +X on the edge instead of +Y on top
    const Z = z.normalizeToNew(), Y = Vector3.Cross(Z, edge).normalize(); return basis(Z, Y, at);
  }
  const armsUp = () => root.isEnabled() && rigged && (drawn || now.at.y > -0.8);
  const solve = scene.onAfterAnimationsObservable.add(() => {
    if (!armsUp()) return;
    const view = root.computeWorldMatrix(true), toWorld = (v) => Vector3.TransformCoordinates(v, view), dir = (x, y, z) => Vector3.TransformNormal(new Vector3(x, y, z), view);
    const sway = moving > 0.1 ? (sprint ? 0.016 : 0.008) : 0.0022, p = { at: now.at.add(new Vector3(Math.cos(bob * 0.5) * sway, Math.sin(bob) * sway, 0)), to: now.to, face: now.face };
    if (recoil > 0) { p.at = p.at.add(new Vector3(0, 0.035 * recoil, -0.07 * recoil)); p.to = p.to.add(new Vector3(0, 0.34 * recoil, 0)).normalize(); }
    const grip = frameOf(p).multiply(view);
    reach('r', grip, kind === 'sword' ? 'sword' : 'gun', toWorld(new Vector3(0.21, -0.3, -0.05)), dir(0.45, -1, -0.15));
    // Off hand: under the fore-end of a long gun, or working the charge when loading.
    let l;
    if (kind !== 'sword' && (kind === 'long' || reload)) {
      const muzzle = kind === 'long' ? 0.62 : 0.3, work = reload ? muzzle * (0.72 + 0.28 * Math.sin(reload.t * 7)) : 0.34;
      l = basis(new Vector3(0, 0, 1), new Vector3(0, 1, 0), new Vector3(0, reload ? 0.02 : 0.012, work)).multiply(grip);
      // Thumb along the barrel, fingers wrapped up the far side.
      l = basis(Vector3.TransformNormal(new Vector3(0, 0, 1), grip), Vector3.TransformNormal(new Vector3(0, 1, 0), grip), l.getTranslation());
      left.k = Math.min(1, left.k + 0.08);
    } else left.k = Math.max(0, left.k - 0.08);
    const idle = basis(dir(0.2, 0.2, 1), dir(0.4, 1, 0), toWorld(left.at));
    if (l) { const k = ease(left.k); l.setTranslation(Vector3.Lerp(idle.getTranslation(), l.getTranslation(), k)); }
    reach('l', l || idle, 'cradle', toWorld(new Vector3(-0.21, -0.3, -0.05)), dir(-0.5, -1, -0.1));
  });

  function setWeapon(id) {
    itemId = id || 'cutlass'; kind = kindOf(itemId); const slot = kind === 'sword' ? 'sword' : 'firearm';
    if (!drawn) now = blend(AWAY, AWAY, 0); else now.at.y = -0.6; // comes up from the belt
    drawn = true; swing = reload = null;
    body.equipWeapon(slot, itemId); body.drawWeapon(slot); body.setBaseState(kind === 'sword' ? 'swordIdle' : 'pistolAim');
    for (const m of body.activeWeapons.node?.getChildMeshes() || []) { m.alwaysSelectAsActiveMesh = true; m.isPickable = false; }
    return body.activeWeapons.node;
  }
  function holster() { drawn = false; swing = reload = null; body.holsterWeapon(); }
  holster();
  return {
    root, body, triangles, setWeapon, holster,
    get itemId() { return itemId; }, get drawn() { return drawn; }, get swinging() { return !!swing; },
    setEnabled(v) { root.setEnabled(!!v); body.setAnimationActive?.(!!v); },
    triggerFire() { recoil = 1; },
    triggerSwing() { swing = { t: 0, keys: SWINGS[strokes++ % SWINGS.length], from: now }; },
    triggerReload(seconds = 2) { reload = { t: 0, for: seconds }; },
    triggerKick() { recoil = 0.4; },
    update(dt, { moving: m = 0, sprint: s = false } = {}) {
      if (!root.isEnabled()) return;
      body.update(dt, 0, 0); moving = m; sprint = s; recoil = Math.max(0, recoil - dt * 3.6);
      bob += dt * (m > 0.1 ? (s ? 12 : 8.5) : 1.7);
      if (reload && (reload.t += dt) >= reload.for) reload = null;
      if (swing) {
        const u = (swing.t += dt) / 0.46, [a, b, c] = swing.keys;
        now = u < 0.28 ? blend(swing.from, a, ease(u / 0.28)) : u < 0.48 ? blend(a, b, ((u - 0.28) / 0.2) ** 1.6) : u < 0.68 ? blend(b, c, 1 - (1 - (u - 0.48) / 0.2) ** 1.8) : blend(c, GUARD, ease((u - 0.68) / 0.32));
        if (u >= 1) swing = null;
        return;
      }
      const rest = kind === 'sword' ? (s && m > 0.1 ? LOW.sword : GUARD) : reload || (s && m > 0.1) ? LOW.gun : kind === 'long' ? SHOULDER : AIM;
      now = blend(now, drawn ? rest : AWAY, Math.min(1, dt * 8));
    },
    debugInfo() { return { visible: root.isEnabled(), itemId, weapon: !!body.activeWeapons.node, hasLeftArm: triangles > 0, hasRightArm: triangles > 0, triangles, parent: root.parent?.name }; },
    dispose() { scene.onAfterAnimationsObservable.remove(solve); body.dispose?.(); root.dispose(false, false); },
  };
}
