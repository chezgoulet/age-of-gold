// Planted feet stay planted. After clips are evaluated each frame, the stance leg is
// solved back to the world anchor where its ball of foot came down, which cancels the
// small skates from acceleration, turning and blending without touching the upper body.
//
// The work is done in the skeleton's own unmirrored space (the space the clips were
// authored in), then anchors are kept in world space so a turn passes over the planted foot.
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core';
import { between } from './rig.js';

export class FootPlanter {
  constructor(root, boneNode, { groundBallY = 0.017 } = {}) {
    this.root = root; this.boneNode = boneNode; this.groundBallY = groundBallY;
    this.anchors = { l: null, r: null }; this.planted = { l: false, r: false };
    this.fallback = { l: false, r: false }; this.lastRoot = null; this.mirror = null; this.rootBone = null;
    this.sides = {
      l: ['thigh_l', 'calf_l', 'foot_l', 'ball_l'].map((n) => boneNode(n)),
      r: ['thigh_r', 'calf_r', 'foot_r', 'ball_r'].map((n) => boneNode(n)),
      pelvis: boneNode('pelvis'),
    };
    this.rootBone = boneNode('root');
    this.mirror = this.rootBone?.parent || null;
  }
  reset() { this.planted.l = this.planted.r = false; this.anchors.l = null; this.anchors.r = null; this.fallback.l = this.fallback.r = false; this.lastRoot = null; }
  /** Local transform of a joint: pose in the skeleton's own frame, mirror ignored. */
  _fk(side, list) {
    const rootBone = this.rootBone, pelvis = this.sides.pelvis, [T, C, F, B] = this.sides[side];
    let W = (rootBone.rotationQuaternion || Quaternion.Identity()).clone(), P = rootBone.position.clone();
    list.length = 0; list.push({ W: W.clone(), P: P.clone() });
    for (const n of [pelvis, T, C, F, B]) {
      const q = (n.rotationQuaternion || Quaternion.Identity()).clone(), t = n.position.clone();
      P = P.add(t.applyRotationQuaternion(W)); W = W.multiply(q);
      list.push({ W, P: P.clone(), q });
    }
    return list; // [root, pelvis, thigh, calf, foot, ball]
  }
  update(active, stance) {
    if (!active) { if (this.planted.l || this.planted.r) this.reset(); return 0; }
    const root = this.root; if (!this.rootBone || !this.mirror || !this.sides.pelvis) return 0;
    const rp = root.getAbsolutePosition(), scale = root.scaling.y || 1;
    if (this.lastRoot && Vector3.Distance(this.lastRoot, rp) > 0.75) this.reset();
    if (!this.lastRoot) this.lastRoot = rp.clone(); else this.lastRoot.copyFrom(rp);
    // world matrix of the clip's canonical (unmirrored) frame, and the pelvis in that frame
    this.mirror.computeWorldMatrix(true);
    const Mworld = this.mirror.getWorldMatrix(); const Minv = Matrix.Invert(Mworld);
    const worldOf = (p) => Vector3.TransformCoordinates(p, Mworld);
    const canonOf = (p) => Vector3.TransformCoordinates(p, Minv);
    const groundWorldY = rp.y + this.groundBallY * scale;
    // pelvis world rotation in canonical space for thigh local conversion
    const base = this._fk('l', this._list ||= []);
    const qPel = base[1].W;
    let worst = 0;
    for (const s of ['l', 'r']) {
      const chain = this._fk(s, []), trRot = chain[2], ca = chain[3], fo = chain[4], ba = chain[5];
      const bw = worldOf(ba.P), lift = bw.y - groundWorldY;
      let want = stance?.[s];
      if (want == null) {
        const near = lift < 0.03 * scale && bw.y <= (this._lastY?.[s] ?? Infinity) + 0.004 * scale;
        want = this.fallback[s] ? near || lift < 0.05 * scale : near; this.fallback[s] = want;
      }
      (this._lastY ||= {})[s] = bw.y;
      if (!want) { this.planted[s] = false; this.anchors[s] = null; continue; }
      if (!this.planted[s]) {
        if (lift > 0.08 * scale) continue;
        this.planted[s] = true; this.anchors[s] = new Vector3(bw.x, groundWorldY, bw.z);
      }
      const anchorC = canonOf(this.anchors[s]);
      const [T, C, F, B] = this.sides[s];
      const a = Vector3.Distance(trRot.P, ca.P), b = Vector3.Distance(ca.P, fo.P);
      // keep the animated foot orientation; move the ankle so the ball returns to its anchor
      const ankleDes = anchorC.add(fo.P.subtract(ba.P));
      const H = trRot.P, v = ankleDes.subtract(H), wantD = v.length();
      const d = Math.max(Math.abs(a - b) + 0.002, Math.min(a + b - 0.003, wantD));
      const dir = wantD > 1e-6 ? v.scale(1 / wantD) : new Vector3(0, -1, 0);
      const Tclamp = H.add(dir.scale(d));
      let pole = ca.P.subtract(H); pole.subtractInPlace(dir.scale(Vector3.Dot(pole, dir)));
      if (pole.lengthSquared() < 0.01 * 0.01) {
        pole = new Vector3(0, 0, 1); pole.subtractInPlace(dir.scale(Vector3.Dot(pole, dir)));
      }
      if (pole.lengthSquared() < 1e-8) { this.planted[s] = false; continue; }
      pole.normalize();
      const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x));
      const kneeNew = H.add(dir.scale(x)).add(pole.scale(h));
      // thigh: turn from current knee to new knee
      const Wt = between(ca.P.subtract(H).normalize(), kneeNew.subtract(H).normalize()).multiply(trRot.W);
      const localC = C.rotationQuaternion ? C.rotationQuaternion.clone() : Quaternion.Identity();
      const Wc0 = Wt.multiply(localC);
      const deltaT = Wt.multiply(Quaternion.Inverse(trRot.W));
      const fdNow = fo.P.subtract(ca.P).applyRotationQuaternion(deltaT).normalize();
      const calfDir = Tclamp.subtract(kneeNew).normalize();
      const Wc = between(fdNow, calfDir).multiply(Wc0);
      T.rotationQuaternion = Quaternion.Inverse(qPel).multiply(Wt).normalize();
      C.rotationQuaternion = Quaternion.Inverse(Wt).multiply(Wc).normalize();
      F.rotationQuaternion = Quaternion.Inverse(Wc).multiply(fo.W).normalize();
      T.computeWorldMatrix(true); C.computeWorldMatrix(true); F.computeWorldMatrix(true); B.computeWorldMatrix(true);
      const reach = kneeNew.add(calfDir.scale(b)); const err = Vector3.Distance(reach, ankleDes); if (err > worst) worst = err;
    }
    return worst;
  }
}
