import { describe, it, expect } from 'vitest';
import { CITIES, ITEM_BY_ID } from '../src/sim/content.js';
import { Ascent, SummitLock, planAscent, onFace, faceOf, shapeOf, LOCKS, RELICS } from '../src/sim/ascent.js';
import { itemStock } from '../src/sim/economy.js';

const DT = 1 / 60;
/** Walk to a place, pace by pace. Returns what happened on the way. */
function go(a, pos, to, pace = 5) { const out = []; for (let i = 0; i < 1800; i++) { const dx = to.x - pos.x, dz = to.z - pos.z, d = Math.hypot(dx, dz); if (d < 0.12) return out; const k = Math.min(1, pace * DT / d), next = { x: pos.x + dx * k, z: pos.z + dz * k }; Object.assign(pos, a.walk(pos, next)); for (const e of a.update(DT, pos)) { out.push(e); if (e.kind === 'fall') return out; } } out.push({ kind: 'stuck', at: { ...pos }, h: a.h, to }); return out; }
/** Round the ledge to a place on it: the sound way, or simply the shorter. */
function round(a, pos, q, u, { sound = false, pace = 5 } = {}) {
  const L = Math.round(a.h / a.rise) - 1, p = a.edge(L) - 0.62, run = (f) => ((f.q * 2 * p + f.u + p) + 8 * p) % (8 * p), at = (s) => { const k = ((s % (8 * p)) + 8 * p) % (8 * p), n = Math.floor(k / (2 * p)) % 4; return onFace(n, k - n * 2 * p - p, p); };
  const s0 = run(faceOf(pos.x, pos.z)), s1 = run({ q, u }), ways = [1, -1].map((e) => { const len = ((s1 - s0) * e + 8 * p) % (8 * p); return { e, len, bad: a.plan.loose.some((l) => l.ledge === L && ((run(l) - s0) * e + 8 * p) % (8 * p) < len) }; }).sort((x, y) => (sound ? x.bad - y.bad : 0) || x.len - y.len), w = ways[0];
  const out = []; for (let d = 0; ; d = Math.min(w.len, d + 0.5)) { const e = go(a, pos, at(s0 + w.e * d), pace); out.push(...e); if (e.some((x) => x.kind !== 'crack') || d >= w.len) return out; }
}
const climb = (a, pos) => { expect(a.grab(pos)).toBe(true); for (let i = 0; i < 400 && a.climb; i++) a.update(DT, pos); };
function ascend(a, opts) {
  const pos = { x: 0, z: a.foot + 0.3 }, bad = [], halt = () => bad.some((e) => e.kind !== 'crack');
  for (const v of a.plan.vines) {
    if (Math.round(a.h / a.rise) < v.flight) { if (a.h > 0) bad.push(...round(a, pos, 0, 0, opts)); if (!halt()) bad.push(...go(a, pos, { x: 0, z: a.edge(v.flight - 1) - 0.3 }), ...go(a, pos, { x: 0, z: a.edge(v.flight - 1) - 0.62 })); }
    if (!halt()) bad.push(...round(a, pos, v.q, v.u, opts)); if (halt()) return { bad, pos }; climb(a, pos); expect(a.h).toBeCloseTo((v.flight + 1) * a.rise, 5);
  }
  bad.push(...round(a, pos, 0, 0, opts)); if (!halt()) bad.push(...go(a, pos, { x: 0, z: 4.6 })); return { bad, pos };
}

describe('the way up a pyramid', () => {
  it('can be walked by the long way round in every city, and by the short way at a run', () => {
    for (const c of CITIES) for (const opts of [{ sound: true }, { pace: 7.5 }]) { const a = new Ascent(c), r = ascend(a, opts); expect(r.bad.filter((e) => e.kind !== 'crack'), `${c.id} ${JSON.stringify(opts)}`).toEqual([]); expect(a.h, c.id).toBeCloseTo(a.top, 1); }
  });
  it('drops a dawdler one ledge, and leaves the long way open', () => {
    for (const c of CITIES) { const a = new Ascent(c), r = ascend(a, { pace: 2.1 }), fall = r.bad.find((e) => e.kind === 'fall'); expect(fall, c.id).toBeTruthy(); expect(a.h).toBeCloseTo((a.plan.loose[0].ledge) * a.rise, 5); expect(a.fallen.size).toBe(1); }
  });
  it('never lets anybody walk off an edge or up a wall', () => {
    const a = new Ascent(CITIES[0]), pos = { x: 0, z: a.foot + 0.3 }; go(a, pos, { x: 0, z: a.edge(1) - 0.3 }); const h = a.h; go(a, pos, { x: 9, z: a.edge(1) - 0.6 }); expect(a.h).toBeCloseTo(2 * a.rise, 5); expect(Math.abs(a.h - h)).toBeLessThan(1);
    for (const to of [{ x: 9, z: 30 }, { x: 9, z: 0 }]) go(a, pos, to); expect(a.h).toBeCloseTo(2 * a.rise, 5);
  });
  it('is not the same way twice over', () => { expect(new Set(CITIES.map((c) => JSON.stringify(planAscent(c)))).size).toBe(CITIES.length); for (let q = 0; q < 4; q++) { const f = onFace(q, 2, 9); expect(faceOf(f.x, f.z)).toEqual({ q, u: 2, p: 9 }); } });
});
describe('what is at the top', () => {
  it('is a different mechanism and a different relic in every city', () => {
    expect(new Set(CITIES.map((c) => LOCKS[c.id])).size).toBe(CITIES.length); const relics = CITIES.map((c) => ITEM_BY_ID.get(RELICS[c.id])); expect(new Set(relics.map((r) => r.id)).size).toBe(CITIES.length);
    for (const r of relics) { expect(Object.keys(r.effect).length).toBeGreaterThan(0); for (const id of ['havana', 'port_royale', 'tortuga']) expect(itemStock({ id, wealth: 4 }).includes(r)).toBe(false); }
  });
  it('is never open to begin with, and can always be opened', () => {
    let seed = 7; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const kind of Object.values(LOCKS)) for (let n = 0; n < 60; n++) {
      const l = new SummitLock(kind, rng), shut = kind === 'weights' ? l.lean !== 0 : !l._full(); expect(shut, kind).toBe(true);
      const start = JSON.stringify(l.state), reach = (seq) => { const t = Object.assign(Object.create(SummitLock.prototype), l, { state: JSON.parse(start), solved: false }); for (const i of seq) if (t.press(i).solved) return true; return false; };
      const seqs = kind === 'chimes' ? [[4, 3, 2, 1].map((s) => l.sizes.indexOf(s))] : Array.from({ length: kind === 'moons' ? 256 : 16 }, (_, m) => [0, 1, 2, 3].flatMap((i) => Array(kind === 'moons' ? (m >> (2 * i)) & 3 : (m >> i) & 1).fill(i))); expect(seqs.some(reach), `${kind} ${start}`).toBe(true);
    }
  });
});
