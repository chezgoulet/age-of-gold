// Fencers' feet. Two people with swords out are never planted: they go in behind
// a cut and out again, give ground when hit, and shift round each other by short
// steps while they look for an opening.
import { Vector3 } from '@babylonjs/core';

const NEAR = 1.0, STAND = 1.95; // metres they never come inside of, and how far apart they wait
const smooth = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
export class Footwork {
  constructor(a, b, rnd = Math.random) { this.a = a.clone(); this.b = b.clone(); this.rnd = rnd; this.span = Math.hypot(b.x - a.x, b.z - a.z) || 2; this.x = [0, 0]; this.in = [0, 0]; this.base = Math.max(0, (this.span - STAND) / 2); this.v = [0, 0]; this.rest = [this.base, this.base]; this.wait = [0.8, 1.3]; this.turn = this.to = 0; this.left = 1.5; this.at = [a.clone(), b.clone()]; }
  /** One (0 or 1) goes in behind a blow, to be `gap` metres from the other at the moment it lands, `strike` seconds on; then out again. */
  lunge(k, { gap = 1.35, strike = 0.28, wait = 0 } = {}) { this.go = { k, gap, strike, t: -wait, far: null }; }
  recoil(k, hard = 1) { if (this.go?.k === k && this.go.t < this.go.strike) this.go = null; this.v[k] -= 3 * hard; }
  update(dt, fighting = true) {
    const h = Math.min(dt, 0.05); if (!(h > 0)) return this.at;
    for (const k of [0, 1]) {
      if (fighting && (this.wait[k] -= h) <= 0) { this.wait[k] = 0.7 + this.rnd() * 1.6; this.rest[k] = this.base + (this.rnd() - 0.55) * 0.24; } // a half step in, a half step out
      const w = 6.5; this.v[k] += ((this.rest[k] - this.x[k]) * w * w - this.v[k] * 2 * w) * h; this.x[k] = Math.max(-0.45, Math.min(0.5, this.x[k] + this.v[k] * h));
    }
    const step = [0, 0], G = this.go; let want = 0;
    if (G && (G.t += h) > 0) { G.far ??= Math.max(0, Math.min(1.1, this.span - this.x[0] - this.x[1] - G.gap)); want = G.far * smooth(G.t / G.strike) * (1 - smooth((G.t - G.strike - 0.08) / 0.5)); if (G.t > G.strike + 0.6) this.go = null; }
    for (const k of [0, 1]) { const w = G?.k === k ? want : 0, d = w - this.in[k], most = 6.5 * h; this.in[k] += Math.max(-most, Math.min(most, d)); step[k] = this.x[k] + this.in[k]; }
    const over = NEAR - (this.span - step[0] - step[1]); if (over > 0) { step[0] -= over / 2; step[1] -= over / 2; }
    if (fighting && (this.left -= h) <= 0) { this.left = 1.4 + this.rnd() * 2.2; this.to = Math.max(-0.3, Math.min(0.3, this.to + (this.rnd() - 0.5 - this.to * 0.8) * 0.3)); }
    this.turn += Math.max(-0.5 * h, Math.min(0.5 * h, (this.to - this.turn) * 5 * h));
    const cx = (this.a.x + this.b.x) / 2, cz = (this.a.z + this.b.z) / 2, base = Math.atan2(this.b.x - this.a.x, this.b.z - this.a.z) + this.turn, fx = Math.sin(base), fz = Math.cos(base), r = this.span / 2;
    this.at[0].set(cx - fx * (r - step[0]), this.a.y, cz - fz * (r - step[0])); this.at[1].set(cx + fx * (r - step[1]), this.b.y, cz + fz * (r - step[1])); this.yaw = base; return this.at;
  }
}
