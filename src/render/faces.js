// Living faces: blinking, moods and lips that follow the words being spoken.
// Shapes (jaw, lids, smile, brows) come from tools/build-world-faces.py as
// per-vertex offsets in a small texture; the people shader blends them, so a
// crowd's faces cost one packed number per person.
const VISEME = { a: 0.62, e: 0.42, i: 0.3, o: 0.55, u: 0.32, y: 0.3, m: 0, b: 0, p: 0, f: 0.08, v: 0.08, w: 0.16, l: 0.24, r: 0.2, ' ': 0.03, '.': 0, ',': 0, '?': 0, '!': 0, '\u2014': 0 };
/** Jaw opening for a character of speech, 0 (lips together) to about 0.6. */
export const viseme = (ch) => VISEME[ch.toLowerCase()] ?? 0.18;

export class Face {
  constructor(seed = 0) { this.w = new Float32Array(4); this.t = (seed % 97) / 10; this.next = 0.6 + (seed % 41) / 10; this.shut = 0; this.line = null; this.mood = 0; this.off = false; this.r = seed || 1; }
  _rnd() { this.r = Math.imul(this.r ^ (this.r >>> 15), 2246822519) + 374761393 | 0; return ((this.r ^ (this.r >>> 13)) >>> 0) / 4294967296; }
  /** Speak a line over `dur` seconds. */
  say(text, dur = 1 + text.length * 0.062) { this.line = { text, at: 0, dur: Math.min(dur, 1 + text.length * 0.075) }; }
  hush() { this.line = null; }
  /** `talking` murmurs without words; `state` is the body clip being played. */
  update(dt, talking = false, state = '') {
    if (this.off) { this.w.fill(0); return this.w; }
    this.t += dt; let jaw = 0, brow = 0, smile = this.mood, lid = 0;
    if (this.line) {
      const l = this.line; l.at += dt; const k = l.at / l.dur * l.text.length, i = Math.floor(k);
      if (i >= l.text.length) this.line = null;
      else { const a = viseme(l.text[i]), b = viseme(l.text[i + 1] || ' '); jaw = a + (b - a) * (k - i); smile += /[ei]/i.test(l.text[i]) ? 0.25 : 0;
        // Brows go up on a question, and jump at the start of each clause.
        const from = Math.max(l.text.lastIndexOf('.', i), l.text.lastIndexOf(',', i), l.text.lastIndexOf('?', i)) + 1, into = (i - from) * l.dur / l.text.length, q = l.text.indexOf('?', i); brow = q >= 0 && q - i < 14 ? 0.8 : 0.6 * Math.max(0, 1 - Math.abs(into - 0.25) / 0.3); }
    } else if (talking) {
      const phrase = Math.sin(this.t * 0.9) + Math.sin(this.t * 0.37 + 2); // sentences with breaths between
      if (phrase > -0.4) { jaw = 0.46 * Math.abs(Math.sin(this.t * 8.3) * Math.sin(this.t * 3.1 + 1)); brow = 0.4 * Math.max(0, Math.sin(this.t * 1.3)); }
      smile += 0.15;
    }
    if (/^(attack|swordAttack|swordHeavy|fire|kick)/.test(state)) jaw = Math.max(jaw, 0.4);
    if (/^hit/.test(state)) { jaw = 0.35; lid = 0.7; }
    if (state === 'cheer') { jaw = 0.5; smile = 0.8; brow = 0.6; }
    if (state === 'dance') smile = Math.max(smile, 0.45);
    if ((this.next -= dt) <= 0) { this.shut = 0.17; this.next = this._rnd() < 0.15 ? 0.25 : 1.8 + this._rnd() * 4; }
    if (this.shut > 0) { this.shut -= dt; lid = Math.max(lid, Math.sin(Math.max(0, this.shut) / 0.17 * Math.PI)); }
    if (/^(death|dead)/.test(state)) { lid = 1; jaw = 0.22; smile = brow = 0; }
    const to = [jaw, lid, smile, brow], q = [22, 40, 6, 7];
    for (let i = 0; i < 4; i++) this.w[i] += (Math.min(1, to[i]) - this.w[i]) * Math.min(1, dt * q[i]);
    return this.w;
  }
  /** Three 6-bit weights, brows in 5, and the close-up flag, in one exactly representable float. */
  pack() { const w = this.w, q = (v, n = 63) => Math.max(0, Math.min(n, Math.round(v * n))); return q(w[0]) + q(w[1]) * 64 + q(w[2]) * 4096 + q(w[3], 31) * 262144 + 8388608; }
}

/** The breeze in town, shared by everybody's coat tails. x,z metres of lean, then time and flutter. */
export const breeze = [0, 0, 0, 0];
export function setBreeze(dirFrom, speed, time) { const k = Math.min(1, speed / 26); breeze[0] = -Math.sin(dirFrom) * k * 0.09; breeze[1] = -Math.cos(dirFrom) * k * 0.09; breeze[2] = time % 1000; breeze[3] = 0.006 + k * 0.03; }

/** Skirts of one live figure: a damped spring dragged about by the body. */
export class Drape {
  constructor() { this.v = [0, 0, 0, 0]; this.px = this.pz = null; this.sx = this.sz = this.vx = this.vz = 0; this.yaw = null; }
  update(dt, x, z, yaw) {
    if (!(dt > 0)) return; if (this.px === null) { this.px = x; this.pz = z; this.yaw = yaw; }
    let mx = (x - this.px) / dt, mz = (z - this.pz) / dt; this.px = x; this.pz = z; if (Math.hypot(mx, mz) > 14) mx = mz = 0; // carried or teleported
    let turn = yaw - this.yaw; this.yaw = yaw; turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2; const spin = Math.max(-1, Math.min(1, turn / dt * 0.12));
    const tx = breeze[0] - mx * 0.03 + Math.cos(yaw) * spin * 0.1, tz = breeze[1] - mz * 0.03 - Math.sin(yaw) * spin * 0.1, h = Math.min(dt, 0.033);
    this.vx += ((tx - this.sx) * 95 - this.vx * 9) * h; this.vz += ((tz - this.sz) * 95 - this.vz * 9) * h; this.sx += this.vx * h; this.sz += this.vz * h;
    const l = Math.hypot(this.sx, this.sz), m = l > 0.2 ? 0.2 / l : 1; this.v[0] = this.sx * m; this.v[1] = this.sz * m; this.v[2] = breeze[2]; this.v[3] = breeze[3] + Math.min(0.02, Math.hypot(mx, mz) * 0.004);
  }
}
