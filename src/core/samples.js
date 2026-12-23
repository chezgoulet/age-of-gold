// Recorded sound: CC0 takes built by tools/build-audio.py. Everything here is
// optional; until a sound has loaded, audio.js falls back to its synthesiser.
const BASE = `${import.meta.env?.BASE_URL || './'}audio/`;

export class Samples {
  constructor(ctx) { this.ctx = ctx; this.takes = new Map(); this.last = new Map(); this.index = null; }
  async load() {
    this.index = await fetch(`${BASE}index.json`).then((r) => r.json());
    const get = async (f) => this.ctx.decodeAudioData(await fetch(`${BASE}${f}.ogg`).then((r) => { if (!r.ok) throw new Error(f); return r.arrayBuffer(); }));
    // What is heard first comes first; one bad file costs only itself.
    for (const [name, info] of Object.entries(this.index)) {
      const files = info.loop ? [name] : Array.from({ length: info.n }, (_, i) => `${name}${i + 1}`), got = (await Promise.allSettled(files.map(get))).filter((r) => r.status === 'fulfilled').map((r) => r.value);
      if (got.length) this.takes.set(name, got);
    }
  }
  has(name) { return this.takes.has(name); }
  /** A take that is not the one just heard. */
  pick(name) {
    const t = this.takes.get(name); if (!t) return null;
    let i = Math.floor(Math.random() * t.length); if (t.length > 1 && i === this.last.get(name)) i = (i + 1) % t.length;
    this.last.set(name, i); return t[i];
  }
}
