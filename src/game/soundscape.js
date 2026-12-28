// What the captain hears without anyone pressing a key: surf and wash, wind and
// rain, a market's murmur, gulls by day and crickets by night, a smith's hammer,
// the church bell on the hour, and every footfall within earshot.
import { STRIDE, FOOTFALL } from '../render/people.js';
import { walkHeightAt } from '../render/port.js';
import { deckAt } from '../render/quays.js';
import { terrainParams, coastDistance } from '../render/terrain.js';

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ASHORE = new Set(['port', 'stealth', 'land']);

/** What is underfoot in a town: planks, paving, or earth and sand. */
export function surfaceAt(layout, x, z) {
  if (!layout) return 'wood';
  const deck = deckAt(layout, x, z); if (deck) return deck.mat;
  const plan = layout.plan; if (!plan || plan.dirt) return 'soft';
  for (const q of plan.squares || []) if (Math.abs(x - q.x) < q.w / 2 && Math.abs(z - q.z) < q.d / 2) return 'stone';
  for (const s of plan.streets || []) {
    if (s.w <= 4.6) continue;
    const dx = s.x1 - s.x0, dz = s.z1 - s.z0, l = dx * dx + dz * dz || 1, t = clamp(((x - s.x0) * dx + (z - s.z0) * dz) / l);
    if (Math.hypot(x - s.x0 - dx * t, z - s.z0 - dz * t) < s.w / 2) return 'stone';
  }
  return 'soft';
}

/** Which feet came down between two points in a looping clip. */
export function footfalls(state, was, now, marks = FOOTFALL[state]) {
  if (!marks || was == null || was === now) return 0;
  const gone = (now - was + 1) % 1; if (gone > 0.4) return 0; // a new clip, not a stride
  return marks.filter((m) => { const d = (m - was + 1) % 1; return d > 0 && d <= gone; }).length;
}

/** Townsfolk stand relative to their town; the captain stands in the world. */
const placed = (c) => { const p = c.root.position, o = c.root.parent?.getAbsolutePosition(); return o ? { x: p.x + o.x, y: p.y + o.y, z: p.z + o.z } : p; };

export class Soundscape {
  constructor(game) { this.game = game; this.phase = new WeakMap(); this.wait = { gull: 4, bird: 6, creak: 3, anvil: 2, step: 0 }; this.hour = null; this.level = {}; }

  /** Seconds until the next of something, drawn afresh each time. */
  _due(k, dt, lo, hi) { this.wait[k] -= dt; if (this.wait[k] > 0) return false; this.wait[k] = lo + Math.random() * (hi - lo); return true; }

  update(dt) {
    const g = this.game, a = g.audio, w = g.world; if (!a.started || !w) return;
    const wx = w.weather, night = w.isNight(), indoors = !!g.room, L = { surf: 0, wash: 0, wind: 0, rain: 0, crowd: 0, night: 0, hearth: 0 }, eye = g.camera.globalPosition || g.camera.position;
    const layout = ASHORE.has(g.mode) ? g.portVisual?.layout : null, storm = wx.storm || 0;
    L.wind = 0.05 + clamp((wx.windSpeed - 6) / 30) * 0.5 + storm * 0.35; L.rain = clamp((storm - 0.35) / 0.5) * 0.8;
    if (layout && g.portOrigin) {
      const x = eye.x - g.portOrigin.x, z = eye.z - g.portOrigin.z, r = Math.hypot(x, z), shore = clamp(1 - coastDistance((this._coast?.layout === layout ? this._coast : (this._coast = { layout, t: terrainParams(layout) })).t, x, z) / 62), vis = g.portVisual;
      L.surf = 0.12 + shore * 0.62; L.wind *= 0.6; L.night = night ? 0.22 + clamp(r / 90) * 0.4 : 0;
      let near = 0; for (const p of vis.life?.agents || []) { if (p.inside || !p.character) continue; const q = placed(p.character), d = Math.hypot(q.x - eye.x, q.z - eye.z); if (d < 32) near += 1 - d / 32; }
      L.crowd = clamp(near / 11) * 0.6 * (night ? 0.6 : 1); if (g.mode === 'land') L.crowd = 0.75;
      for (const f of vis.fires || []) L.hearth = Math.max(L.hearth, clamp(1 - Math.hypot(f.x - x, f.z - z) / 14) * 0.7);
      if (!indoors && g.mode !== 'land') this._town(dt, w, layout, night, storm, eye);
    } else if (['sail', 'battle', 'title', 'treasure', 'duel'].includes(g.mode)) {
      const v = Math.abs(g.body?.speed || 0), depth = g.ocean?.seabed && g.body ? g.ocean.seabed(g.body.x, g.body.z) : 99, coast = clamp(1 - depth / 16);
      L.wash = 0.22 + clamp(v / 14) * 0.55; L.surf = coast * 0.55; L.night = night ? coast * 0.2 : 0; if (g.mode === 'duel') L.crowd = 0.5;
      if (this._due('creak', dt, 5, 14)) a.sfx('creak', { volume: 0.4 + clamp(wx.windSpeed / 30) * 0.5 });
      if (!night && storm < 0.5 && this._due('gull', dt, coast > 0.1 ? 5 : 18, coast > 0.1 ? 16 : 50)) a.sfx('gull', { pos: this._about(eye, 25, 60, 18), volume: 0.8 });
    } else if (g.mode === 'city') { L.night = night ? 0.6 : 0.22; if (!night && this._due('bird', dt, 2, 7)) a.sfx('bird', { pos: this._about(eye, 12, 35, 8) }); } else if (g.mode === 'dance') { L.crowd = 0.16; L.wind = 0; L.hearth = 0.1; }
    if (indoors) { const k = g.room.kind; for (const n of ['surf', 'wind', 'rain', 'night']) L[n] *= 0.22; L.wash *= 0.35; L.crowd = k === 'tavern' ? 0.6 : k === 'market' ? 0.4 : L.crowd * 0.2; L.hearth = Math.max(L.hearth, 0.42); }
    if (g.crossing) for (const k of Object.keys(L)) L[k] *= 0.3;
    for (const [k, v] of Object.entries(L)) a.bed(k, v);
    if (!g.uiPaused && !g.crossing) this._steps(layout, eye);
  }

  _about(eye, lo, hi, up) { const q = Math.random() * 6.283, d = lo + Math.random() * (hi - lo); return { x: eye.x + Math.sin(q) * d, y: eye.y + up * (0.5 + Math.random()), z: eye.z + Math.cos(q) * d }; }

  _town(dt, w, layout, night, storm, eye) {
    const a = this.game.audio, o = this.game.portOrigin, at = (b, y) => ({ x: o.x + b.x, y, z: o.z + b.z }), has = (...t) => layout.buildings.find((b) => t.includes(b.type)), h = Math.floor(w.time.hour);
    if (!night && storm < 0.5) {
      if (this._due('gull', dt, 7, 22)) a.sfx('gull', { pos: this._about(eye, 20, 55, 16), volume: 0.7 });
      if (this._due('bird', dt, 2.5, 9)) a.sfx('bird', { pos: this._about(eye, 14, 40, 7) });
      const smith = has('blacksmith', 'shipwright'); if (smith && this._due('anvil', dt, 0.62, Math.random() < 0.2 ? 9 : 0.8) && Math.hypot(o.x + smith.x - eye.x, o.z + smith.z - eye.z) < 60) a.sfx('anvil', { pos: at(smith, 2) });
    }
    // Watch bells of the day: prime, noon and vespers.
    if (this.hour != null && h !== this.hour && [6, 12, 18].includes(h)) { const c = has('church', 'mission', 'chapel'); if (c) for (let i = 0; i < 4; i++) a.sfx('bell', { pos: at(c, 14), wait: i * 1.9, volume: 1.2, take: i % 2 }); }
    this.hour = h;
  }

  _steps(layout, eye) {
    const g = this.game, a = g.audio, o = g.portOrigin, me = g.playerChar;
    const wet = (g.world.weather.storm || 0) > 0.45, tread = (p, own, state) => {
      const s = g.mode === 'city' ? 'stone' : surfaceAt(layout, p.x - (o?.x || 0), p.z - (o?.z || 0)), quiet = state.startsWith('crouch') ? 0.3 : state === 'sprint' ? 1.25 : state === 'run' ? 1 : 0.6;
      const paddling = layout && s === 'soft' && walkHeightAt(layout, p.x - o.x, p.z - o.z) < 0.35;
      a.sfx(paddling ? 'splash' : `step${s}`, { pos: p, volume: quiet * (own ? 0.55 : 0.75) * (paddling ? 0.35 : 1) }); if (wet && !paddling && s !== 'wood') a.sfx('stepwet', { pos: p, volume: quiet * 0.4 });
    };
    if (me?.gait && (layout || g.mode === 'city')) { const now = me.gait(); if (footfalls(now[0], this.phase.get(me), now[1], now[2] || undefined)) tread(me.root.position, true, now[0]); this.phase.set(me, now[1]); }
    if (!layout) return;
    let budget = 3;
    for (const p of [...(g.portVisual.life?.agents || []), ...(g.portVisual.guards || [])]) {
      const c = p.character; if (!c?.clip || p.inside) continue; const q = placed(c); if (Math.abs(q.x - eye.x) > 13 || Math.abs(q.z - eye.z) > 13) { this.phase.delete(c); continue; }
      const now = (c.frame - c.clip.start) / c.clip.n; if (budget && footfalls(c.state, this.phase.get(c), now, c.clip.down || undefined)) { tread(q, false, STRIDE[c.state] ? c.state : 'walk'); budget--; } this.phase.set(c, now);
    }
  }
}
