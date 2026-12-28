import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { DanceState, stepsOf, danceAt, DANCES, GIFTS } from '../src/sim/dance.js';
import { TUNES } from '../src/core/score.js';
import { DAUGHTERS } from '../src/sim/content.js';

/** A partner with human hands: `late` seconds of scatter, `miss` share of steps not made, and a way of talking. */
function evening(k, { late = 0.05, miss = 0.05, talk = 'pleased', look = true, blind = false, opts = {} } = {}) {
  const r = new RNG(k + 1), d = new DanceState({ daughter: DAUGHTERS[k % DAUGHTERS.length], rng: () => r.next(), rival: false, ...opts }); d.start(); const seen = [];
  while (d.phase !== 'done') {
    if (d.phase === 'dancing') {
      for (const n of d.notes) { if (n.plan == null) n.plan = r.next() < miss ? Infinity : n.time + r.gauss(0, late); if (!n.judged && d.time >= n.plan && (n.dir !== 'look' || look)) { n.plan = Infinity; d.hit(blind ? ['up', 'down', 'left', 'right'][Math.floor(r.next() * 4)] : n.dir); } }
      d.update(1 / 60);
    } else if (d.phase === 'dialogue') { seen.push({ m: d.movement, grace: d.grace }); const i = d.pendingDialogue.findIndex((o) => o.tone === talk && !o.special); d.chooseOption(i < 0 ? 0 : i); } else d.nextMovement();
  }
  return { d, seen, ok: d.outcome.success };
}
const share = (o, n = 40) => { let w = 0; for (let k = 0; k < n; k++) w += evening(k, o).ok; return w / n; };
describe('an evening at the governor\u2019s', () => {
  it('takes every step from a note of the tune', () => {
    for (const q of DANCES) {
      const s = stepsOf(q, { leadIn: 0 }), spb = 60 / (TUNES[q.tune].bpm * q.pace), on = []; let b = 0; for (const [m, d] of TUNES[q.tune].melody) { if (m != null) on.push(b * spb); b += d; }
      expect(s.steps.length, q.name).toBeGreaterThan(18); for (const n of s.steps) expect(on.some((t) => Math.abs(t - n.time) < 1e-6)).toBe(true);
      for (let i = 1; i < s.steps.length; i++) { expect(s.steps[i].time - s.steps[i - 1].time).toBeGreaterThan(0.35); if (s.steps[i - 1].hold) expect(s.steps[i].time).toBeGreaterThan(s.steps[i - 1].time + s.steps[i - 1].hold); }
      expect(new Set(s.steps.map((n) => n.dir)).size, q.name).toBeGreaterThanOrEqual(4);
    }
  });
  it('points each step the way the captain then goes, and never makes him leap', () => {
    for (const q of DANCES) for (const mirror of [1, -1]) {
      for (const n of stepsOf(q, { mirror }).steps) { if (n.dir === 'look') continue; const a = danceAt(q, n.time, { mirror }).me, b = danceAt(q, n.time + 0.4, { mirror }).me, go = { up: b.z - a.z, down: a.z - b.z, left: a.x - b.x, right: b.x - a.x }; expect(go[n.dir]).toBe(Math.max(...Object.values(go))); }
      let last = null; for (let t = 0; t < 34; t += 1 / 60) { const p = danceAt(q, t, { mirror }); if (last) { const v = Math.hypot(p.me.x - last.x, p.me.z - last.z) * 60; expect(v).toBeLessThan(2.4); } last = p.me; expect(Math.hypot(p.me.x - p.her.x, p.me.z - p.her.z)).toBeGreaterThan(1.2); }
    }
  });
  it('can be danced to the end: the later movements start with the music, not after it', () => {
    const { d, seen } = evening(3, { late: 0, miss: 0 }); expect(d.hits.miss).toBe(0); expect(seen[1].grace).toBeGreaterThanOrEqual(seen[0].grace); expect(d.grace).toBeGreaterThan(95); expect(d.outcome.success).toBe(true); expect(d.looks).toBeGreaterThan(5);
  });
  it('wants both feet and conversation', () => {
    expect(share({})).toBeGreaterThan(0.85); expect(share({ talk: 'chilled' })).toBe(0); expect(share({ talk: 'chilled', late: 0, miss: 0 })).toBe(0); expect(share({ miss: 0.45, late: 0.1 })).toBeLessThan(0.2); expect(share({ blind: true })).toBe(0); expect(share({ late: 0.09, miss: 0.1 })).toBeGreaterThan(0.4);
  });
  it('is kinder to a practised dancer', () => { const o = { late: 0.17, miss: 0.2 }; const g = (m) => { let n = 0; for (let k = 0; k < 20; k++) n += evening(k, { ...o, opts: { modifiers: m } }).d.grace; return n; }; expect(g({ dance: 0.3 })).toBeGreaterThan(g({}) + 40); });
  it('gives you your own words, one of which was meant for somebody else', () => {
    for (const q of DAUGHTERS) { const d = new DanceState({ daughter: q, rng: new RNG(q.id) }); for (let v = 0; v < 3; v++) { d.visits = v; const o = d.dialogueOptions(); expect(o.map((x) => x.tone).sort()).toEqual(['chilled', 'patient', 'pleased']); expect(o.some((x) => x.text === d.line)).toBe(false); expect(new Set(o.map((x) => x.text)).size).toBe(3); } expect(GIFTS[q.likes], q.likes).toBeTruthy(); }
  });
  it('lets a rival be given way to, laughed off or called out', () => {
    const at = () => { const d = new DanceState({ daughter: DAUGHTERS[0], rng: () => 0.2, nation: 'France' }); d.movement = 2; d.phase = 'interlude'; d.grace = 80; d.affection = 40; return d; };
    let d = at(); expect(d.rivalWaits).toBe(true); d.answerRival('yield'); expect(d.phase).toBe('done'); expect(d.outcome.courtesy).toBeGreaterThan(0); expect(d.affection).toBeLessThan(40);
    d = at(); expect(d.answerRival('wit').won).toBe(true); expect(d.affection).toBeGreaterThan(40); expect(d.nextMovement()).toBe(true);
    d = at(); d.daughter = DAUGHTERS.find((q) => q.personality === 'Shy'); expect(d.answerRival('duel').duel).toBe(true); expect(d.affection).toBeLessThan(40); expect(d.finish().duel).toBeTruthy();
  });
  it('asks for a turn to be held', () => {
    const d = new DanceState({ rng: () => 0.9 }); d.start(); const n = d.notes.find((q) => q.hold); d.time = n.time; d.hit(n.dir); expect(d.holding).toBe(n); const g = d.grace; d.release(n.dir); expect(d.grace).toBeLessThan(g);
    const m = d.notes.find((q) => q.hold && !q.judged); for (const x of d.notes) if (x.time < m.time) x.judged = true; d.time = m.time; d.hit(m.dir); const h = d.grace; for (let i = 0; i < m.hold * 60 + 3; i++) d.update(1 / 60); expect(d.holding).toBe(null); expect(d.grace).toBeGreaterThan(h - 6);
  });
  it('sends no captain away from a success with nothing learned', () => {
    let won = 0; for (let k = 0; k < 60; k++) { const e = evening(k, { talk: k % 2 ? 'patient' : 'pleased', opts: { charm: 9, visits: k } }); if (!e.ok) continue; won++; expect(e.d.outcome.info[0].kind).toBe(['villain', 'treasure', 'city'][k % 3]); } expect(won).toBeGreaterThan(10);
  });
});
