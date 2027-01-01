// The score: real tunes of the period, played by modelled strings, pipes and
// drums. Plucked strings are Karplus-Strong, bowed ones are filtered saws with
// late vibrato; everything shares one hall. A tune plays through, then the sea
// gets a turn: long rests are part of the arrangement.
import { RNG } from './rng.js';

const N = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** "D4:1 C#5:.5 -:2" -> [[midi|null, beats], ...] */
export function notes(text) {
  return text.trim().split(/\s+/).map((w) => {
    const [n, d] = w.split(':'), m = /^([A-G])(#|b)?(\d)$/.exec(n);
    if (n !== '-' && !m) throw new Error(`bad note ${w}`);
    return [m ? 12 * (+m[3] + 1) + N[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) : null, +d];
  });
}
/** "Dm:4 C:4" -> [{ root, third, beats }] */
export function chords(text) {
  return text.trim().split(/\s+/).map((w) => { const [n, d] = w.split(':'), m = /^([A-G])(#|b)?(m)?$/.exec(n); return { root: 36 + N[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0), third: m[3] ? 3 : 4, beats: +d }; });
}
const tune = (name, bpm, melody, harmony, extra = {}) => ({ name, bpm, melody: notes(melody), chords: chords(harmony), ...extra });

export const TUNES = {
  // Traditional; from a public-domain transcription.
  drunkenSailor: tune('Drunken Sailor', 104, `A4:1 A4:.5 A4:.5 A4:1 A4:.5 A4:.5 A4:1 D4:1 F4:1 A4:1 G4:1 G4:.5 G4:.5 G4:1 G4:.5 G4:.5 G4:1 C4:1 E4:1 G4:1
    A4:1 A4:.5 A4:.5 A4:1 A4:.5 A4:.5 A4:1 B4:1 C5:1 D5:1 C5:1 A4:1 G4:1 E4:1 D4:2 D4:2
    A4:2 A4:1.5 A4:.5 A4:1 D4:1 F4:1 A4:1 G4:2 G4:1.5 G4:.5 G4:1 C4:1 E4:1 G4:1 A4:2 A4:1.5 A4:.5 A4:1 B4:1 C5:1 D5:1 C5:1 A4:1 G4:1 E4:1 D4:2 D4:2`,
  'Dm:4 Dm:4 C:4 C:4 Dm:4 Dm:4 C:4 Dm:4 Dm:4 Dm:4 C:4 C:4 Dm:4 Dm:4 C:4 Dm:4', { bar: 4 }),
  // Dutch, 1626, on the older air "What if a day"; from a CC0 transcription.
  merckToch: tune('Merck toch hoe sterck', 92, `D4:1 C#4:.5 D4:.5 E4:1 D4:.5 E4:.5 F4:1 E4:.5 D4:.5 E4:2 F4:1 E4:.5 F4:.5 G4:1 F4:.5 G4:.5 A4:1.5 A4:.5 G4:.5 A4:.5 F4:.5 G4:.5 E4:2 D4:2
    A4:1.5 A4:.5 G4:1.5 E4:.5 F4:1 E4:.5 D4:.5 E4:2 A4:.5 B4:.5 C5:.5 A4:.5 D5:1 C5:1 B4:.5 A4:.5 B4:.5 G#4:.5 A4:2
    F4:1.5 G4:.5 A4:2 E4:1.5 F4:.5 G4:2 D4:1.5 E4:.5 F4:1 G4:.5 F4:.5 E4:.5 D4:.5 E4:1 D4:2`,
  'Dm:2 A:2 Dm:2 A:2 Dm:2 C:2 F:2 Dm:2 A:2 Dm:2 F:2 C:2 Dm:2 A:2 Dm:1 C:1 F:1 A:1 E:2 A:2 F:4 C:4 Dm:3 C:1 A:2 Dm:2', { bar: 4 }),
  // English, c.1580.
  greensleeves: tune('Greensleeves', 132, `A4:1 C5:2 D5:1 E5:1.5 F5:.5 E5:1 D5:2 B4:1 G4:1.5 A4:.5 B4:1 C5:2 A4:1 A4:1.5 G#4:.5 A4:1 B4:2 G#4:1 E4:2 A4:1
    C5:2 D5:1 E5:1.5 F5:.5 E5:1 D5:2 B4:1 G4:1.5 A4:.5 B4:1 C5:1.5 B4:.5 A4:1 G#4:1.5 F#4:.5 G#4:1 A4:3 A4:3
    G5:3 G5:1.5 F#5:.5 E5:1 D5:2 B4:1 G4:1.5 A4:.5 B4:1 C5:2 A4:1 A4:1.5 G#4:.5 A4:1 B4:2 G#4:1 E4:3
    G5:3 G5:1.5 F#5:.5 E5:1 D5:2 B4:1 G4:1.5 A4:.5 B4:1 C5:1.5 B4:.5 A4:1 G#4:1.5 F#4:.5 G#4:1 A4:3 A4:3`,
  `Am:1 Am:6 G:6 Am:6 E:6 Am:6 G:6 Am:3 E:3 Am:6 C:6 G:6 Am:6 E:6 C:6 G:6 Am:3 E:3 Am:6`, { bar: 6, beatEvery: 3 }),
  // The Folia, everywhere in Spanish America by 1680.
  folia: tune('La Folia', 84, `D5:1 D5:1.5 E5:.5 C#5:2 C#5:1 D5:1 D5:1.5 E5:.5 C5:2 C5:1 F5:1 F5:1.5 G5:.5 E5:2 E5:1 D5:1 D5:1.5 C5:.5 C#5:3
    D5:1 D5:1.5 E5:.5 C#5:2 A4:1 D5:1 E5:1 F5:1 E5:2 C5:1 F5:1 F5:1.5 G5:.5 E5:1 F5:.5 E5:.5 D5:.5 C5:.5 D5:1.5 E5:.5 C#5:1 D5:3`,
  'Dm:3 A:3 Dm:3 C:3 F:3 C:3 Dm:3 A:3 Dm:3 A:3 Dm:3 C:3 F:3 C:3 Dm:2 A:1 Dm:3', { bar: 3 }),
  // Written for the game.
  minuet: tune('The Governor\'s Minuet', 126, `G4:1 B4:.5 C5:.5 D5:1 C5:.5 B4:.5 A4:2 B4:1 D5:.5 E5:.5 F#5:1 G5:1 D5:2 E5:1 D5:.5 C5:.5 B4:1 A4:.5 B4:.5 C5:1 A4:1 B4:.5 A4:.5 G4:1 F#4:1 G4:3
    F#5:1.5 E5:.5 D5:1 E5:.5 F#5:.5 G5:2 A5:1 G5:.5 F#5:.5 E5:1 F#5:1 D5:2 C5:1 E5:.5 D5:.5 C5:1 B4:1 D5:.5 C5:.5 B4:1 A4:.5 G4:.5 A4:1 F#4:1 G4:3`,
  'G:3 D:3 G:3 G:3 C:3 D:3 D:3 G:3 D:3 C:3 A:3 D:3 C:3 G:3 D:3 G:3', { bar: 3 }),
  jig: tune('The Careenage', 324, `G4:2 B4:1 D5:2 B4:1 C5:2 A4:1 F#4:2 A4:1 G4:2 B4:1 D5:1 E5:1 D5:1 B4:3 A4:3 G4:2 B4:1 D5:2 B4:1 C5:1 B4:1 A4:1 F#4:2 A4:1 G4:1 A4:1 B4:1 A4:1 G4:1 F#4:1 G4:3 G4:3
    G5:2 F#5:1 E5:2 D5:1 E5:1 D5:1 B4:1 D5:3 E5:2 E5:1 D5:1 C5:1 B4:1 A4:3 D4:3 G5:2 F#5:1 E5:2 D5:1 E5:1 D5:1 B4:1 D5:2 B4:1 C5:1 B4:1 A4:1 B4:1 A4:1 F#4:1 G4:3 G4:3`,
  'G:6 D:6 G:6 D:6 G:6 D:6 D:6 G:6 G:6 G:6 C:6 D:6 G:6 G:6 D:6 G:6', { bar: 6, beatEvery: 3 }),
  broadside: tune('Beat to Quarters', 148, `D4:1 D4:.5 D4:.5 F4:1 D4:1 A4:2 G4:1 F4:1 E4:1 E4:.5 E4:.5 G4:1 E4:1 C#4:2 A3:2 D4:1 D4:.5 D4:.5 F4:1 A4:1 D5:2 C5:1 Bb4:1 A4:1 G4:1 F4:1 E4:1 D4:2 D4:2
    D5:1.5 C5:.5 Bb4:1 A4:1 Bb4:1.5 A4:.5 G4:1 F4:1 G4:1 A4:1 Bb4:1 G4:1 A4:2 C#5:2 D5:1.5 E5:.5 F5:1 D5:1 C5:1.5 D5:.5 Bb4:1 G4:1 A4:1 F4:1 E4:1 C#4:1 D4:2 D4:2`,
  'Dm:4 Dm:4 A:4 A:4 Dm:4 Bb:4 A:4 Dm:4 Bb:4 Gm:4 Gm:4 A:4 Dm:4 C:4 A:4 Dm:4', { bar: 4 }),
  squall: tune('Lee Shore', 66, 'D4:3 Eb4:1 D4:4 F4:3 E4:1 D4:4 A4:3 Bb4:1 A4:4 G4:2 F4:2 E4:4 D4:3 Eb4:1 D4:4 Bb3:3 A3:1 A3:4', 'Dm:8 Dm:8 Bb:8 A:8 Dm:8 A:8', { bar: 4 }),
  watch: tune('The Dark Lantern', 72, 'D4:1 -:1 A4:1 -:3 G#4:1 A4:1 F4:1 -:1 E4:1 -:5 D4:1 -:1 Bb4:1 -:3 A4:1 G4:1 C#4:1 -:1 D4:1 -:5', 'Dm:8 A:8 Gm:8 Dm:8', { bar: 4 }),
};

// Who plays what. `rest` is the silence after a piece, in seconds.
export const SETS = {
  title: { tunes: ['merckToch', 'greensleeves'], lead: ['fiddle'], chord: 'lute', bass: 'viol', pad: 0.9, slow: 0.8, rest: [3, 6] },
  sail: { tunes: ['drunkenSailor', 'merckToch', 'jig'], lead: ['pipe', 'fiddle'], chord: 'lute', bass: 'viol', pad: 0.5, drum: 0.35, slow: 0.92, rest: [18, 45] },
  port: { tunes: ['jig', 'greensleeves', 'merckToch', 'folia'], lead: ['fiddle', 'pipe'], chord: 'lute', bass: 'lutebass', drum: 0.25, slow: 0.88, rest: [15, 35] },
  combat: { tunes: ['broadside'], lead: ['brass', 'fiddle'], chord: 'viols', bass: 'viol', drum: 1, slow: 1, rest: [0, 0] },
  dance: { tunes: ['minuet', 'folia'], lead: ['harpsichord', 'fiddle'], chord: 'harpsichord', bass: 'viol', slow: 1, rest: [0.6, 1.2] },
  storm: { tunes: ['squall'], lead: ['viol'], chord: null, bass: 'viol', pad: 1, drum: 0.5, slow: 1, rest: [4, 10] },
  tense: { tunes: ['watch'], lead: ['lute'], chord: null, bass: 'viol', pad: 0.55, drum: 0.18, slow: 1, rest: [2, 5] },
  retire: { tunes: ['greensleeves', 'merckToch'], lead: ['fiddle', 'pipe'], chord: 'lute', bass: 'viol', pad: 1, slow: 0.72, rest: [3, 6] },
};

const hz = (m) => 440 * 2 ** ((m - 69) / 12);

/** One performance as plain events: [time s, instrument, midi, seconds, gain, pan]. */
export function arrange(set, piece, { intensity = 0.4, seed = 0, times = 0 } = {}) {
  const rng = new RNG('score', `${piece.name}:${seed}`), spb = 60 / (piece.bpm * set.slow), ev = [], total = piece.melody.reduce((a, n) => a + n[1], 0);
  const passes = times || (piece.name === 'The Dark Lantern' || total > 90 ? 1 : 2);
  for (let p = 0; p < passes; p++) {
    const t0 = p * total * spb, lead = set.lead[p % set.lead.length]; let b = 0;
    for (const [m, d] of piece.melody) {
      if (m != null) {
        const at = t0 + b * spb + rng.float(-0.008, 0.012), strong = b % piece.bar < 0.01, up = lead === 'pipe' || lead === 'harpsichord' && m < 64 ? 12 : lead === 'viol' || lead === 'brass' ? -12 : 0;
        ev.push([at, lead, m + up, d * spb * (lead === 'lute' ? 1.6 : 0.94), (strong ? 1 : 0.8) * rng.float(0.9, 1.05), -0.18]);
        if (p && set.lead.length > 1 && intensity > 0.3 && d >= 1) ev.push([at + 0.015, set.lead[0], m - (set.lead[0] === 'brass' ? 12 : 0), d * spb * 0.9, 0.35, 0.3]);
        if (p && d >= 1.5 && lead !== 'lute' && rng.next() < 0.4) ev.push([at + d * spb * 0.5, lead, m + up + 2, 0.07, 0.4, -0.18]); // a passing turn
      }
      b += d;
    }
    b = 0;
    for (const c of piece.chords) {
      const at = t0 + b * spb, len = c.beats * spb, tones = [c.root + 12, c.root + 19, c.root + 12 + c.third + 12, c.root + 24], beat = piece.beatEvery || 1;
      if (set.bass) for (let q = 0; q < c.beats; q += set.drum === 1 ? 1 : Math.max(2, beat)) ev.push([at + q * spb, set.bass, c.root + (q && (q / Math.max(1, beat)) % 2 ? 7 : 0), Math.min(len, 2 * beat * spb), 0.85, 0.05]);
      if (set.chord) for (let q = 0; q < c.beats; q += beat) tones.forEach((m, i) => { if (q === 0 || i > 1 || beat > 1) ev.push([at + q * spb + i * (set.chord === 'viols' ? 0 : 0.018), set.chord, m, set.chord === 'viols' ? spb * 0.45 : 1.1, (q ? 0.26 : 0.36), 0.25 - i * 0.12]); });
      if (set.pad) for (const m of [c.root + 12, c.root + 19, c.root + 24 + c.third]) ev.push([at, 'pad', m, len + 0.5, set.pad * 0.5, m % 2 ? 0.4 : -0.4]);
      b += c.beats;
    }
    if (set.drum) for (let q = 0; q < total; q += piece.beatEvery || (set.drum === 1 ? 0.5 : 1)) {
      const on = q % piece.bar < 0.01, half = Math.abs(q % piece.bar - piece.bar / 2) < 0.01;
      if (on || half || intensity > 0.45) ev.push([t0 + q * spb + rng.float(0, 0.008), 'drum', on ? 38 : half ? 43 : 50, 0.4, set.drum * (on ? 1 : half ? 0.7 : 0.35) * (0.6 + intensity * 0.5), 0.1]);
    }
  }
  ev.sort((a, b) => a[0] - b[0]);
  return { events: ev, length: passes * total * spb };
}

export class Score {
  constructor(ctx, out) {
    this.ctx = ctx; this.set = null; this.mode = null; this.intensity = 0.4; this.round = 0; this.rng = new RNG('score', String(Date.now() % 9973));
    this.dry = ctx.createGain(); this.dry.connect(out);
    this.hall = ctx.createConvolver(); this.hall.buffer = this._hall(2.6); this.send = ctx.createGain(); this.send.gain.value = 0.34; this.send.connect(this.hall); this.hall.connect(out);
    this.noise = this._noise(); this.strings = new Map(); this.stage = null; this.playing = null;
  }
  _noise() { const b = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate), d = b.getChannelData(0), r = new RNG('score', 'noise'); for (let i = 0; i < d.length; i++) d[i] = r.float(-1, 1); return b; }
  _hall(sec) {
    const sr = this.ctx.sampleRate, n = Math.floor(sec * sr), b = this.ctx.createBuffer(2, n, sr), r = new RNG('score', 'hall');
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const t = i / sr, k = 0.75 * Math.exp(-t * 1.1) + 0.05; lp += (r.float(-1, 1) - lp) * k; d[i] = lp * Math.exp(-t * 6.9 / sec) * Math.min(1, t / 0.012) * 0.16; } }
    return b;
  }
  /** A plucked string, rendered once per third and re-pitched between. */
  _string(kind, midi) {
    const base = Math.round(midi / 3) * 3, key = `${kind}${base}`; let s = this.strings.get(key);
    if (!s) {
      const sr = this.ctx.sampleRate, p = sr / hz(base), n = Math.floor(sr * (kind === 'harpsichord' ? 1.6 : 2.4)), b = this.ctx.createBuffer(1, n, sr), d = b.getChannelData(0), r = new RNG('score', key);
      const len = Math.floor(p - 0.5), fr = p - 0.5 - len, line = new Float32Array(len + 1), bright = kind === 'harpsichord' ? 0.9 : 0.42; let lp = 0, ap = 0, last = 0, idx = 0;
      for (let i = 0; i < line.length; i++) { lp += (r.float(-1, 1) - lp) * bright; line[i] = lp; }
      const pick = Math.max(2, Math.floor(len * (kind === 'harpsichord' ? 0.08 : 0.2))), src = line.slice(); for (let i = 0; i < line.length; i++) line[i] -= src[(i + pick) % line.length] * 0.7;
      const loss = Math.pow(0.001, p / sr / (kind === 'harpsichord' ? 2.2 : 3.2)), g = (1 - fr) / (1 + fr); let pk = 0;
      for (let i = 0; i < n; i++) { const x = line[idx], avg = (x + last) * 0.5 * loss; last = x; const y = g * avg + ap; ap = avg - g * y; line[idx] = y; idx = (idx + 1) % len || 0; d[i] = x; pk = Math.max(pk, Math.abs(x)); }
      for (let i = 0; i < n; i++) d[i] = d[i] / pk * Math.min(1, (n - i) / (sr * 0.2));
      s = { b, base }; this.strings.set(key, s);
    }
    return s;
  }
  _voice(t, gain, pan, wet = 1) {
    const c = this.ctx, g = c.createGain(); g.gain.value = 0; let out = g;
    if (c.createStereoPanner) { out = c.createStereoPanner(); out.pan.value = pan; g.connect(out); }
    out.connect(this.stage.dry); if (wet) out.connect(this.stage.wet);
    return g;
  }
  play(t, kind, midi, dur, gain, pan) {
    const c = this.ctx, f = hz(midi);
    if (kind === 'lute' || kind === 'harpsichord' || kind === 'lutebass') {
      const s = this._string(kind === 'harpsichord' ? kind : 'lute', midi), src = c.createBufferSource(), g = this._voice(t, gain, pan); src.buffer = s.b; src.playbackRate.value = 2 ** ((midi - s.base) / 12);
      g.gain.setValueAtTime(gain * (kind === 'harpsichord' ? 0.13 : 0.24), t); g.gain.setTargetAtTime(0, t + dur, 0.12); src.connect(g); src.start(t); src.stop(t + dur + 0.7); return;
    }
    if (kind === 'drum') {
      const o = c.createOscillator(), g = this._voice(t, gain, pan), s = c.createBufferSource(), nf = c.createBiquadFilter(), ng = c.createGain(), f0 = hz(midi);
      o.frequency.setValueAtTime(f0 * 1.9, t); o.frequency.exponentialRampToValueAtTime(f0, t + 0.06); g.gain.setValueAtTime(gain * 0.34, t); g.gain.exponentialRampToValueAtTime(0.0002, t + 0.34);
      s.buffer = this.noise; nf.type = 'bandpass'; nf.frequency.value = 900 + midi * 22; nf.Q.value = 0.8; ng.gain.setValueAtTime(0.5, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
      o.connect(g); s.connect(nf).connect(ng).connect(g); o.start(t); o.stop(t + 0.36); s.start(t, 0.2, 0.1); return;
    }
    const g = this._voice(t, gain, pan), body = c.createBiquadFilter(), oscs = [], osc = (type, k, det = 0) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f * k; o.detune.value = det; o.start(t); o.stop(t + dur + 0.5); oscs.push(o); return o; };
    const env = (level, a, r) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(level, t + Math.min(a, dur * 0.5)); g.gain.setTargetAtTime(level * 0.8, t + a, 0.3); g.gain.setTargetAtTime(0, t + Math.max(a, dur - r * 0.3), r * 0.35); };
    if (kind === 'pipe') {
      osc('sine', 1).connect(g); const h = c.createGain(); h.gain.value = 0.16; osc('sine', 2).connect(h); h.connect(g); const br = c.createBufferSource(), bf = c.createBiquadFilter(), bg = c.createGain(); br.buffer = this.noise; br.loop = true; bf.type = 'bandpass'; bf.frequency.value = f * 2; bf.Q.value = 2.5; bg.gain.value = 0.12;
      br.connect(bf).connect(bg).connect(g); br.start(t); br.stop(t + dur + 0.5); env(gain * 0.075, 0.035, 0.09);
    } else {
      const low = kind === 'viol' || kind === 'viols', pad = kind === 'pad', brass = kind === 'brass';
      body.type = 'lowpass'; body.Q.value = 0.6; body.frequency.setValueAtTime(brass ? f * 1.5 : 900, t); body.frequency.linearRampToValueAtTime(pad ? 750 : brass ? f * 5 : low ? 1500 : 3400, t + (pad ? 0.8 : 0.09)); if (brass) body.frequency.setTargetAtTime(f * 3, t + 0.12, 0.2);
      const wood = c.createBiquadFilter(); wood.type = 'peaking'; wood.frequency.value = low ? 260 : brass ? 700 : 520; wood.gain.value = 5; const air = c.createBiquadFilter(); air.type = 'highpass'; air.frequency.value = low || pad ? 45 : 190;
      osc('sawtooth', 1, -4).connect(body); osc('sawtooth', 1, 5).connect(body); body.connect(wood).connect(air).connect(g);
      env(gain * (pad ? 0.016 : brass ? 0.045 : low ? 0.06 : 0.042), pad ? 0.7 : brass ? 0.03 : 0.06, pad ? 0.9 : 0.12);
    }
    if (dur > 0.3 && kind !== 'pad') { const v = c.createOscillator(), vg = c.createGain(); v.frequency.value = 5.3; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(kind === 'pipe' ? 9 : 13, t + Math.min(0.5, dur * 0.7)); v.connect(vg); for (const o of oscs) vg.connect(o.detune); v.start(t); v.stop(t + dur + 0.5); }
  }
  setMode(mode, intensity) {
    this.intensity = intensity; if (mode === this.mode || !SETS[mode]) return;
    const now = this.ctx.currentTime, was = this.mode; this.mode = mode; this.set = SETS[mode]; this._leave(now, mode === 'combat' ? 0.35 : 1.1);
    this.next = now + (!was ? 0.2 : mode === 'combat' || mode === 'dance' ? 0.3 : 2.2); this.playing = null;
  }
  _leave(now, tail) { const s = this.stage; if (!s) return; for (const g of [s.dry, s.wet]) { g.gain.cancelScheduledValues(now); g.gain.setTargetAtTime(0, now, tail / 3); } setTimeout(() => { s.dry.disconnect(); s.wet.disconnect(); }, tail * 1000 + 3500); this.stage = null; }
  /** Play one tune once through, for dancing to: it begins `delay` seconds from now, or part-way if that is past. */
  perform(name, { pace = 1, delay = 0 } = {}) {
    if (!TUNES[name] || !SETS.dance) return; const now = this.ctx.currentTime, set = { ...SETS.dance, slow: pace };
    this._leave(now, 0.25); this.mode = 'dance'; this.set = set; this.next = now;
    const dry = this.ctx.createGain(), wet = this.ctx.createGain(); dry.connect(this.dry); wet.connect(this.send); this.stage = { dry, wet };
    this.playing = { ...arrange(set, TUNES[name], { intensity: this.intensity, seed: this.round++, times: 1 }), name, at: now + delay, i: 0 }; this.tick();
  }
  /** Seconds into the tune as it is heard, or null when nothing can be heard. */
  position() { return this.playing && this.ctx.state === 'running' ? this.ctx.currentTime - this.playing.at - (this.ctx.outputLatency || 0) : null; }
  hush() { this._leave(this.ctx.currentTime, 0.3); this.playing = null; this.next = Infinity; }
  /** Call often; schedules a little way ahead of the clock. */
  tick() {
    if (!this.set || this.ctx.state === 'suspended') return;
    const now = this.ctx.currentTime;
    if (!this.playing) {
      if (now < this.next) return;
      if (!this.stage) { const dry = this.ctx.createGain(), wet = this.ctx.createGain(); dry.connect(this.dry); wet.connect(this.send); this.stage = { dry, wet }; }
      const name = this.set.tunes[this.round++ % this.set.tunes.length], a = arrange(this.set, TUNES[name], { intensity: this.intensity, seed: this.round });
      this.playing = { ...a, name, at: now + 0.12, i: 0 };
    }
    const p = this.playing;
    // After a stall the past is skipped, not played all at once.
    while (p.i < p.events.length && p.at + p.events[p.i][0] < now + 0.6) { const [t, k, m, d, g, pan] = p.events[p.i++]; if (p.at + t > now - 0.05) this.play(Math.max(now, p.at + t), k, m, d, g, pan); }
    if (now > p.at + p.length) { this.next = p.at + p.length + this.rng.float(...this.set.rest); this.playing = null; }
  }
}
