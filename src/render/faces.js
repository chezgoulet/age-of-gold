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
      else { const a = viseme(l.text[i]), b = viseme(l.text[i + 1] || ' '); jaw = a + (b - a) * (k - i); smile += /[ei]/i.test(l.text[i]) ? 0.25 : 0; brow = l.text.indexOf('?', i) >= 0 && l.text.length - i < 14 ? 0.8 : 0.25 * Math.max(0, Math.sin(this.t * 1.7)); }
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
  /** Four 6-bit weights in one exactly representable float. */
  pack() { const w = this.w, q = (v) => Math.max(0, Math.min(63, Math.round(v * 63))); return q(w[0]) + q(w[1]) * 64 + q(w[2]) * 4096 + q(w[3]) * 262144; }
}
