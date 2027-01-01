// Sound: recorded CC0 takes (samples.js) placed in space, looping beds that the
// soundscape fades up and down, and a score played by modelled instruments
// (score.js). Until a recording has loaded, or if it cannot, the synthesised
// version of the same sound stands in.
import { RNG } from './rng.js';
import { Samples } from './samples.js';
import { Score } from './score.js';

// name: [recording, gain, how far the pitch may wander, reference distance, speed if not 1]
const PLAY = {
  cannon: ['cannon', 1, 0.08, 45], musket: ['musket', 0.55, 0.12, 14], strike: ['strike', 0.8, 0.1, 35], founder: ['founder', 0.9, 0.04, 60], splash: ['splash', 0.35, 0.12, 12], miss2: ['miss', 0.5, 0.12, 30], breaker: ['miss', 0.7, 0.1, 16, 0.55],
  sword: ['swish', 0.4, 0.1, 6], clash: ['clash', 0.4, 0.07, 9], draw: ['draw', 0.4, 0.05, 5], hit: ['thud', 0.75, 0.1, 8], board: ['ram', 0.8, 0.05, 30], coin: ['coin', 0.4, 0.05, 5], chain: ['chain', 0.35, 0.08, 6],
  sail: ['canvas', 0.8, 0.12, 12], creak: ['creak', 0.5, 0.14, 10], thunder: ['thunder', 0.9, 0.1, 0], bell: ['bell', 0.5, 0, 26], gull: ['gull', 0.3, 0.1, 14], bird: ['bird', 0.13, 0.1, 10], saw: ['saw', 0.75, 0.06, 9], snarl: ['snarl', 0.8, 0.06, 8], parrots: ['parrots', 0.4, 0.08, 10], bark: ['bark', 0.35, 0.12, 9], snort: ['snort', 0.35, 0.15, 6], anvil: ['anvil', 0.3, 0.03, 9],
  door: ['door', 0.4, 0.06, 6], page: ['page', 0.4, 0.06, 5], stepsoft: ['stepsoft', 0.2, 0.12, 3.2], stepstone: ['stepstone', 0.26, 0.12, 3.6], stepwood: ['stepwood', 0.5, 0.12, 3.6], stepwet: ['stepwet', 0.2, 0.12, 3],
};
const BEDS = { surf: 1.3, wash: 1.1, wind: 0.8, rain: 1.3, crowd: 1, night: 1.1, hearth: 1 };
const VOICES = 40;

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.mode = 'title';
    this.intensity = 0.3;
    this.muted = false;
    this.volumes = { music: 0.55, sfx: 0.8, ambient: 0.5 };
    this.rng = new RNG('audio');
    this.listeners = null;
    this._ambient = null;
    this._listener = { x: 0, y: 0, z: 0 };
  }
  /** Asked for at the title, and again at the first touch: a browser that refused the first time lets the same one go on. */
  start() {
    if (this.started) return Promise.resolve(); if (this._starting) { this.ctx?.resume?.().catch?.(() => {}); return this._starting; }
    return (this._starting = this._start());
  }
  async _start() {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC({ latencyHint: 'interactive' });
    await this.ctx.resume?.();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    this.water = this.ctx.createBiquadFilter(); this.water.type = 'lowpass'; this.water.frequency.value = 20000;
    // A broadside beside your ear should be loud, not broken.
    this.limit = this.ctx.createDynamicsCompressor(); Object.entries({ threshold: -9, knee: 8, ratio: 14, attack: 0.002, release: 0.22 }).forEach(([k, v]) => { this.limit[k].value = v; });
    this.master.connect(this.water); this.water.connect(this.limit); this.limit.connect(this.ctx.destination);
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = this.volumes.music;
    this.musicBus.connect(this.master);
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = this.volumes.sfx;
    this.sfxBus.connect(this.master);
    this.ambientBus = this.ctx.createGain();
    this.ambientBus.gain.value = this.volumes.ambient;
    this.ambientBus.connect(this.master);
    this.noise = this._makeNoise();
    this.samples = new Samples(this.ctx); this.beds = new Map(); this.voices = 0;
    this.score = new Score(this.ctx, this.musicBus); this.score.setMode(this.mode, this.intensity);
    this.started = true;
    this.samples.load().catch((e) => console.warn('Recorded sound unavailable, using synthesis:', e.message));
    this._startAmbient();
    this._schedule();
  }
  _makeNoise() {
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = this.rng.float(-1, 1);
    return buf;
  }
  setVolumes(v = {}) {
    Object.assign(this.volumes, v);
    if (!this.started) return;
    this.musicBus.gain.value = this.volumes.music;
    this.sfxBus.gain.value = this.volumes.sfx;
    this.ambientBus.gain.value = this.volumes.ambient;
  }
  /** Water in the ears: everything goes dull and close. */
  setSubmerged(on) { if (!this.water || this._sub === on) return; this._sub = on; this.water.frequency.setTargetAtTime(on ? 420 : 20000, this.ctx.currentTime, 0.12); }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 1;
  }
  setMode(mode, intensity = 0.35) {
    this.mode = mode; this.intensity = Math.max(0, Math.min(1, intensity));
    this.score?.setMode(this.mode, this.intensity);
  }
  setListener(pos, forward) {
    if (!this.started) return;
    const l = this.ctx.listener;
    this._listener = { ...pos };
    if (l.positionX) {
      l.positionX.value = pos.x; l.positionY.value = pos.y; l.positionZ.value = pos.z;
      if (forward) {
        l.forwardX.value = forward.x; l.forwardY.value = forward.y; l.forwardZ.value = forward.z;
        l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
      }
    } else if (l.setPosition) {
      l.setPosition(pos.x, pos.y, pos.z);
      if (forward) l.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0);
    }
  }
  _startAmbient() {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noise; src.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 500;
    const gain = c.createGain(); gain.gain.value = 0.12;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.08;
    const lfoGain = c.createGain(); lfoGain.gain.value = 0.05;
    lfo.connect(lfoGain).connect(gain.gain);
    src.connect(filter).connect(gain).connect(this.ambientBus);
    src.start(); lfo.start();
    this._ambient = { src, filter, gain, lfoGain };
  }
  setWeatherAmbient({ wind = 8, storm = 0 } = {}) {
    if (!this._ambient) return;
    const t = this.ctx.currentTime, real = this.samples?.has('wash') && this.samples.has('wind');
    this._ambient.filter.frequency.setTargetAtTime(300 + wind * 30 + storm * 900, t, 1.5);
    this._ambient.gain.gain.setTargetAtTime(real ? 0 : 0.05 + storm * 0.22, t, 2); // hiss only until the real sea is in
    this._ambient.lfoGain.gain.setTargetAtTime(real ? 0 : 0.05, t, 2);
  }
  /** Fade a looping bed (surf, wind, crowd...) towards a level. */
  bed(name, level) {
    if (!this.started) return;
    let b = this.beds.get(name);
    if (!b) {
      if (level < 0.01 || !this.samples.has(name)) return;
      const src = this.ctx.createBufferSource(), gain = this.ctx.createGain(); src.buffer = this.samples.pick(name); src.loop = true; gain.gain.value = 0;
      src.connect(gain).connect(this.ambientBus); src.start(0, Math.random() * src.buffer.duration); b = { src, gain, level: 0 }; this.beds.set(name, b);
    }
    if (Math.abs(b.level - level) < 0.012) return;
    b.level = level; b.gain.gain.setTargetAtTime(level * (BEDS[name] || 0.5), this.ctx.currentTime, 0.7);
  }
  _schedule() { this._timer = setInterval(() => this.score.tick(), 150); }
  /** A recorded take in the world; far guns are late and dull. False if there is no recording. */
  _take(name, { pos = null, volume = 1, wait = 0, take = null, rate = 1 } = {}) {
    const def = PLAY[name]; if (!def || !this.samples?.has(def[0])) return false;
    if (this.voices >= VOICES) return true;
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain(); let t = c.currentTime + wait, out = g;
    src.buffer = take != null ? this.samples.takes.get(def[0])[take] : this.samples.pick(def[0]); src.playbackRate.value = rate * (def[4] || 1) * (1 + (Math.random() * 2 - 1) * def[2]); g.gain.value = def[1] * volume;
    src.connect(g);
    if (pos && def[3]) {
      const l = this._listener, d = Math.hypot(pos.x - l.x, pos.y - l.y, pos.z - l.z); if (d > def[3] * 60) return true;
      t += Math.min(2.2, d / 340);
      if (d > 60) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.max(500, 16000 * Math.exp(-d / 320)); g.connect(f); out = f; }
      const p = c.createPanner(); p.panningModel = name.startsWith('step') ? 'equalpower' : 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = def[3]; p.rolloffFactor = 1.1; setPannerPos(p, pos, c.currentTime); out.connect(p); out = p;
    }
    out.connect(this.sfxBus); this.voices++; src.onended = () => { this.voices--; out.disconnect(); }; src.start(t);
    return true;
  }
  // ---- SFX ----
  _noiseBurst({ dur = 0.25, freq = 800, q = 1, type = 'bandpass', gain = 0.3, pos = null, sweep = null } = {}) {
    if (!this.started) return;
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, c.currentTime + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    let out = g;
    if (pos) {
      const p = c.createPanner();
      p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 20;
      p.maxDistance = 3000; p.rolloffFactor = 1.2;
      setPannerPos(p, pos, c.currentTime);
      out = g.connect(p).connect ? p : p;
      p.connect(this.sfxBus);
    } else g.connect(this.sfxBus);
    src.connect(f).connect(g);
    src.start(); src.stop(c.currentTime + dur + 0.05);
  }
  _tone({ freq = 440, dur = 0.15, type = 'sine', gain = 0.2, slide = null, pos = null } = {}) {
    if (!this.started) return;
    const c = this.ctx;
    const o = c.createOscillator(); o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, c.currentTime + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    let out = g;
    if (pos) {
      const p = c.createPanner();
      p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 25; p.rolloffFactor = 1.1;
      setPannerPos(p, pos, c.currentTime);
      p.connect(this.sfxBus); out = p;
    } else g.connect(this.sfxBus);
    o.connect(g); o.start(); o.stop(c.currentTime + dur + 0.05);
  }
  sfx(name, opts = {}) {
    if (!this.started) return;
    if (this._take(opts.pos && { hit: 'strike', splash: 'miss2' }[name] && !opts.volume ? { hit: 'strike', splash: 'miss2' }[name] : name, opts)) return;
    switch (name) {
      case 'musket': case 'cannon':
        this._noiseBurst({ dur: 0.9, freq: 180, sweep: 60, gain: 0.55, pos: opts.pos });
        this._tone({ freq: 90, slide: 30, dur: 0.5, type: 'sine', gain: 0.35 });
        break;
      case 'splash': this._noiseBurst({ dur: 0.5, freq: 900, sweep: 300, gain: 0.18, pos: opts.pos }); break;
      case 'sword': this._tone({ freq: 1800, slide: 1200, dur: 0.09, type: 'square', gain: 0.12 }); break;
      case 'clash':
        this._tone({ freq: 2400, dur: 0.14, type: 'triangle', gain: 0.16 });
        this._noiseBurst({ dur: 0.1, freq: 3800, q: 4, gain: 0.1 });
        break;
      case 'hit': this._noiseBurst({ dur: 0.18, freq: 300, sweep: 100, gain: 0.3 }); break;
      case 'coin': this._tone({ freq: 1320, dur: 0.1, type: 'triangle', gain: 0.14 }); setTimeout(() => this._tone({ freq: 1760, dur: 0.12, type: 'triangle', gain: 0.1 }), 60); break;
      case 'ui': this._tone({ freq: 660, dur: 0.05, type: 'sine', gain: 0.06 }); break;
      case 'error': this._tone({ freq: 180, dur: 0.2, type: 'sawtooth', gain: 0.1 }); break;
      case 'ding': this._tone({ freq: 880 * (opts.rate || 1), dur: opts.rate ? 1.1 : 0.4, type: 'sine', gain: 0.12 }); break;
      case 'bell': this._tone({ freq: 523, dur: 1.6, type: 'sine', gain: 0.16 }); setTimeout(() => this._tone({ freq: 784, dur: 1.4, type: 'sine', gain: 0.1 }), 200); break;
      case 'thunder':
        this._noiseBurst({ dur: 2.4, freq: 90, sweep: 40, gain: 0.45 });
        this._tone({ freq: 55, slide: 28, dur: 2.0, type: 'sine', gain: 0.3 });
        break;
      case 'wind': this._noiseBurst({ dur: 1.5, freq: 600, sweep: 1200, gain: 0.1 }); break;
      case 'chain': this._noiseBurst({ dur: 0.35, freq: 2600, q: 3, gain: 0.14 }); break;
      case 'board': this._noiseBurst({ dur: 0.6, freq: 400, gain: 0.3 }); this._tone({ freq: 130, slide: 60, dur: 0.4, gain: 0.2 }); break;
      case 'dance': this._tone({ freq: 523.25, dur: 0.3, type: 'triangle', gain: 0.1 }); break;
      case 'miss': this._tone({ freq: 220, dur: 0.25, type: 'sawtooth', gain: 0.08 }); break;
      case 'discover':
        [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this._tone({ freq: f, dur: 0.6, type: 'sine', gain: 0.12 }), i * 110));
        break;
      case 'treasure': this._tone({ freq: 1047, dur: 0.8, type: 'triangle', gain: 0.16 }); break;
      case 'sail': this._noiseBurst({ dur: 0.7, freq: 500, sweep: 900, gain: 0.08 }); break;
      case 'gull': this._tone({ freq: 1500, slide: 800, dur: 0.3, type: 'sine', gain: 0.05 }); break;
      default: break;
    }
  }
}

function setPannerPos(p, pos, t) {
  if (p.positionX) {
    p.positionX.setValueAtTime(pos.x, t);
    p.positionY.setValueAtTime(pos.y, t);
    p.positionZ.setValueAtTime(pos.z, t);
  } else if (p.setPosition) p.setPosition(pos.x, pos.y, pos.z);
}
