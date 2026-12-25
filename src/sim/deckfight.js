// Both crews on one deck, man by man. Each sailor has a skill, a stock of breath
// and somebody in front of him; each side has a nerve that fails before its
// numbers do. The captains' duel and this fight lean on one another. Pure logic.
import { clamp } from '../core/rng.js';

export const ORDERS = {
  press: { name: 'Press them', edge: 1.25, pace: 1.35, breath: -0.04 },
  steady: { name: 'Steady', edge: 1, pace: 1, breath: -0.008 },
  hold: { name: 'Close up and hold', edge: 0.88, pace: 0.5, breath: 0.018 },
};
export const nerveWord = (n) => (n > 70 ? 'roaring' : n > 48 ? 'steady' : n > 26 ? 'wavering' : n > 0 ? 'near breaking' : 'broken');
/** What a stranger's crew are made of. */
const METTLE = { navy: { skill: 1.1, nerve: 66 }, pirate: { skill: 1.05, nerve: 60 }, nemesis: { skill: 1.2, nerve: 74 }, legend: { skill: 1.2, nerve: 74 }, merchant: { skill: 0.75, nerve: 40 }, smuggler: { skill: 0.9, nerve: 48 }, settlers: { skill: 0.6, nerve: 34 }, immigrant: { skill: 0.6, nerve: 34 } };
export function mettleOf(enemy) { const m = METTLE[enemy?.kind] || { skill: 0.95, nerve: 54 }, hurt = 1 - clamp((enemy?.hull ?? 1) / Math.max(1, enemy?.hullMax || enemy?.hull || 1), 0, 1); return { skill: m.skill, nerve: m.nerve - hurt * 14 }; }

/** Where a man who is cut down comes to rest: within a stagger of where he stood, on level deck, clear of the others and of the captains. */
export function restingPlace(from, { rnd = Math.random, floorAt = () => 0, bodies = [], keep = [], reach = 1.35 }) {
  let best = null; const y0 = floorAt(from.x, from.z);
  for (let i = 0; i < 18; i++) {
    const a = rnd() * Math.PI * 2, d = 0.25 + (reach - 0.25) * (i / 17) ** 0.7, x = from.x + Math.cos(a) * d, z = from.z + Math.sin(a) * d, y = floorAt(x, z);
    const bad = Math.abs(y - y0) * 12 + d * 0.5 + bodies.reduce((s, b) => s + Math.max(0, 0.95 - Math.hypot(b.x - x, b.z - z)) * 5, 0) + keep.reduce((s, k) => s + Math.max(0, 1.1 - Math.hypot(k.x - x, k.z - z)) * 7, 0);
    if (!best || bad < best.bad) best = { x, y, z, bad };
  }
  return best;
}

export class DeckFight {
  /** `mine`/`theirs`: { crew, skill, nerve (0-100), vigour, hands: [{name, trade, skill}] } */
  constructor({ mine, theirs, front = 8, rng, data = null }) {
    this.rng = rng; this.events = [];
    if (data) { Object.assign(this, data); for (const p of this.pairs) if (p) { p.a = this.men[p.a]; p.b = this.men[p.b]; } return; }
    this.t = 0; this.order = 'steady'; this.rally = [0, 0]; this.raid = 6; this.aid = 8; this.broken = null; this.men = []; this.front = front;
    this.sides = [mine, theirs].map((s, side) => {
      const n = Math.max(1, Math.round(s.crew || 1));
      for (let i = 0; i < n; i++) { const h = s.hands?.[i]; this.men.push({ side, name: h?.name || null, skill: (s.skill ?? 1) * (h ? 0.95 + h.skill * 0.07 + (h.trade === 'Fighter' ? 0.15 : 0) : 0.82 + rng.next() * 0.36), breath: 1, state: 'wait' }); }
      return { n, nerve: clamp(s.nerve ?? 55, 15, 100), vigour: s.vigour ?? 1, down: 0, dead: 0 };
    });
    // Old hands stand forward: half of them are in the front rank from the first.
    this.pairs = Array(Math.max(2, front)).fill(null);
  }
  standing(side) { return this.sides[side].n - this.sides[side].down; }
  waiting(side) { return this.men.filter((m) => m.side === side && m.state === 'wait'); }
  setOrder(o) { if (!ORDERS[o] || this.order === o) return false; this.order = o; return true; }
  /** A captain's stroke is worth more than the wound it makes. */
  captain(side, k) { const o = 1 - side; if (this.broken != null) return; this.sides[side].nerve = clamp(this.sides[side].nerve + k * 0.5, 0, 100); this.sides[o].nerve = clamp(this.sides[o].nerve - k, 0, 100); this.rally[side] = Math.min(6, this.rally[side] + 2.5); this._breaks(); }
  strength(m) {
    const s = this.sides[m.side], o = m.side === 0 ? ORDERS[this.order] : ORDERS.steady, spare = (this.standing(m.side) - this.standing(1 - m.side)) / Math.max(4, this.pairs.length * 2);
    return m.skill * (0.75 + s.nerve / 350) * s.vigour * (0.5 + 0.5 * m.breath) * o.edge * (1 + clamp(spare * 0.6, -0.16, 0.2)) * (this.rally[m.side] > 0 ? 1.2 : 1);
  }
  _fell(m, i) {
    const s = this.sides[m.side], o = this.sides[1 - m.side], dead = this.rng.next() < 0.45; m.state = dead ? 'dead' : 'down'; s.down++; if (dead) s.dead++;
    s.nerve = clamp(s.nerve - 140 / s.n - (m.name ? 2 : 0), 0, 100); o.nerve = clamp(o.nerve + 26 / s.n, 0, 100);
    this.events.push({ type: 'down', side: m.side, name: m.name, dead, pair: i });
  }
  _breaks() {
    if (this.broken != null) return; const f = [0, 1].map((q) => this.sides[q].nerve <= 0 || this.standing(q) <= 0);
    if (f[0] || f[1]) { this.broken = f[1] ? 1 : 0; this.sides[this.broken].nerve = 0; this.pairs = this.pairs.map((p) => { if (p) for (const m of [p.a, p.b]) if (m.state === 'fight') m.state = 'wait'; return null; }); this.events.push({ type: 'broken', side: this.broken }); }
  }
  update(dt) {
    this.t += dt; this.rally = this.rally.map((r) => Math.max(0, r - dt)); const O = ORDERS[this.order];
    if (this.broken != null) { if (this.broken === 0 && (this.raid -= dt) <= 0) { this.raid = 3.6; this.events.push({ type: 'raider' }); } return this.events.splice(0); }
    const q = [this.waiting(0), this.waiting(1)];
    for (let i = 0; i < this.pairs.length; i++) {
      let p = this.pairs[i];
      if (!p) { if (!q[0].length || !q[1].length) continue; const pick = (l) => { const named = l.findIndex((m) => m.name), k = named >= 0 && this.rng.next() < 0.3 ? named : l.length - 1; return l.splice(k, 1)[0]; }; p = this.pairs[i] = { a: pick(q[0]), b: pick(q[1]), next: 0.8 + this.rng.next() * 1.4 }; p.a.state = p.b.state = 'fight'; this.events.push({ type: 'meet', pair: i }); }
      p.a.breath = clamp(p.a.breath + O.breath * dt, 0, 1); p.b.breath = clamp(p.b.breath + (ORDERS.steady.breath - Math.max(0, -O.breath) * 0.25) * dt, 0, 1);
      if ((p.next -= dt * O.pace) > 0) continue; p.next = 0.8 + this.rng.next() * 0.9;
      const sa = this.strength(p.a) ** 1.7, sb = this.strength(p.b) ** 1.7, mine = this.rng.next() < sa / (sa + sb), hit = mine ? p.b : p.a, r = this.rng.next();
      if (r < 0.115) { this.events.push({ type: 'blow', pair: i, by: mine ? 0 : 1, result: 'down' }); this._fell(hit, i); const left = mine ? p.a : p.b; left.state = 'wait'; this.pairs[i] = null; } else this.events.push({ type: 'blow', pair: i, by: mine ? 0 : 1, result: r < 0.75 ? 'parry' : 'miss' });
    }
    for (const m of this.men) if (m.state === 'wait') m.breath = Math.min(1, m.breath + dt * 0.03);
    // Whoever has men to spare sends one at the other captain.
    const odds = this.standing(1) / Math.max(1, this.standing(0));
    if (odds > 1.12 && (this.raid -= dt * Math.min(2, odds)) <= 0) { this.raid = 9 + this.rng.next() * 5; this.events.push({ type: 'raider' }); }
    if (odds < 0.85 && (this.aid -= dt * Math.min(2, 1 / Math.max(0.2, odds))) <= 0) { this.aid = 9 + this.rng.next() * 6; const h = this.men.find((m) => m.side === 0 && m.name && (m.state === 'wait' || m.state === 'fight')); this.events.push({ type: 'aid', name: h?.name || null }); }
    this._breaks(); return this.events.splice(0);
  }
  /** Grenadoes over the heads of the front rank. */
  grenado() { const n = Math.min(this.standing(1), 2 + Math.floor(this.rng.next() * 3)); let k = 0; for (const m of this.men) { if (k >= n) break; if (m.side !== 1 || m.state !== 'wait') continue; k++; this._fell(m, -1); } this.sides[1].nerve = clamp(this.sides[1].nerve - 10, 0, 100); this._breaks(); return k; }
  /** One man of theirs met the captain, and is out of it. */
  raiderDown() { const m = this.men.find((x) => x.side === 1 && x.state === 'wait'); if (m) this._fell(m, -1); this._breaks(); }
  losses(side = 0) { const s = this.sides[side], gone = this.men.filter((m) => m.side === side && (m.state === 'dead' || m.state === 'down')); return { down: s.down, dead: s.dead, wounded: s.down - s.dead, named: gone.filter((m) => m.name).map((m) => ({ name: m.name, dead: m.state === 'dead' })) }; }
  report() { return [0, 1].map((q) => ({ men: this.standing(q), of: this.sides[q].n, nerve: this.sides[q].nerve, word: this.broken === q ? 'broken' : nerveWord(this.sides[q].nerve) })); }
  serialize() { const { rng: _r, events: _e, ...d } = this, at = new Map(this.men.map((m, i) => [m, i])); return JSON.parse(JSON.stringify({ ...d, pairs: this.pairs.map((p) => p && { ...p, a: at.get(p.a), b: at.get(p.b) }) })); }
  static from(data, rng) { return data ? new DeckFight({ rng, data: JSON.parse(JSON.stringify(data)) }) : null; }
}
