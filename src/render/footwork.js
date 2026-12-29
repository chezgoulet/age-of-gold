// Fencers' measure. The roots stay on their line at a fixed en-garde distance;
// an occasional short step in or out is matched to the Step_Advance/Step_Retreat
// clips (the feet in those clips are compensated for the root motion, so every
// planted foot stays planted). Lunges, recoveries and recoils happen inside the
// attack and reaction clips, which carry their own footwork.
import { Vector3 } from '@babylonjs/core';
import { STEP, smooth } from './cuts.js';

export const STAND = 1.95, NEAR = 1.72, FAR = 2.16;
const TRAVEL = STEP.D * 2; // a fencer gives or takes at most two short steps from the en-garde mark

export class Footwork {
  constructor(a, b, rnd = Math.random) {
    this.a = a.clone(); this.b = b.clone(); this.rnd = rnd;
    const dx = b.x - a.x, dz = b.z - a.z, span = Math.hypot(dx, dz) || STAND;
    this.span = span; this.dir = new Vector3(dx / span, 0, dz / span);
    this.mid = new Vector3((a.x + b.x) / 2, 0, (a.z + b.z) / 2);
    this.yaw = Math.atan2(dx, dz); this.y = [a.y, b.y];
    const base = Math.max(0, (span - STAND) / 2);
    this.base = [base, base]; this.shift = [base, base]; this.steps = [null, null];
    this.at = [new Vector3(), new Vector3()]; this._place();
  }
  _place() {
    for (let k = 0; k < 2; k++) {
      const sign = k === 0 ? -1 : 1, d = this.span / 2 - this.shift[k];
      this.at[k].set(this.mid.x + sign * this.dir.x * d, this.y[k], this.mid.z + sign * this.dir.z * d);
    }
  }
  /** True while fighter k is taking a step. */
  stepping(k) { return !!this.steps[k]; }
  /** Start a single measured step for fighter k: dir +1 advances, -1 retreats. */
  step(k, dir = 1) {
    if (k !== 0 && k !== 1) return false;
    if (this.steps[k] || this.steps[1 - k] || !dir) return false;
    const to = this.shift[k] + Math.sign(dir) * STEP.D, other = this.shift[1 - k];
    const gap = this.span - (to + other);
    if (gap < NEAR - 1e-6 || gap > FAR + 1e-6) return false;
    if (Math.abs(to - this.base[k]) > TRAVEL + 1e-6) return false;
    // The clip starts on frame 0 next render; hold the root on frame 0 for that first update too.
    this.steps[k] = { t: 0, from: this.shift[k], to, dir: Math.sign(dir), dur: STEP.T, fresh: true };
    return true;
  }
  /** Root motion of a step in progress, as the forward offset the clips were baked against. */
  active(k) { const s = this.steps[k]; if (!s) return 0; return s.dir * STEP.D * smooth(Math.min(1, s.t / s.dur)); }
  /** Abort a step where it stands (or settle it if it was already nearly done). */
  cancel(k) { const s = this.steps[k]; if (!s) return; if (s.t / s.dur >= 0.8) this.shift[k] = s.to; this.steps[k] = null; this._place(); }
  update(dt, fighting = true) {
    dt = Math.max(0, Math.min(dt, 0.05));
    for (let k = 0; k < 2; k++) {
      const s = this.steps[k]; if (!s) continue;
      if (s.fresh) { s.fresh = false; continue; }
      s.t += dt; const u = Math.min(1, s.t / s.dur);
      this.shift[k] = s.from + (s.to - s.from) * smooth(u);
      if (u >= 1) this.steps[k] = null;
    }
    this._place();
    return this.at;
  }
  /** Visual lunges/recoils live inside the clips; these remain as no-op hooks for callers that only ask. */
  lunge() { return false; }
  recoil() { return false; }
}
