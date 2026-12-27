import { describe, it, expect } from 'vitest';
import { CITIES } from '../src/sim/content.js';
import { RuinTraps, planRuin, standGlyphs, ROOMS, GAP } from '../src/sim/ruins.js';
import { LostCityRun, GLYPHS } from '../src/sim/treasure.js';

const DT = 1 / 60;
/** Walk one gate from z0 to z1 at a pace, steering by what can be seen; returns damage taken. */
function walk(t, steer, z0, z1, pace = 5) { const p = { x: 0, z: z0 }; let hurt = 0, s = 0; while (p.z > z1 && s < 60) { s += DT; const go = steer(p, t); p.x = Math.max(-GAP + 0.4, Math.min(GAP - 0.4, p.x + go.x * pace * DT)); p.z -= go.z * pace * DT; for (const e of t.update(DT, p)) if (e.hit) { hurt += e.hit; if (e.push) Object.assign(p, e.push); } } expect(p.z).toBeLessThanOrEqual(z1); return hurt; }
const blind = () => ({ x: 0, z: 1 });

describe('the gates of a lost city', () => {
  it('always leave a way over the slabs, a step at a time', () => {
    for (const c of CITIES) { const { slabs } = planRuin(c); let at = new Set([0, 1, 2, 3]);
      for (let row = 0; row < 4; row++) { const ok = slabs.filter((s) => s.row === row && !s.trapped).map((s) => s.col); expect(ok.length).toBeLessThan(4); at = new Set(ok.filter((k) => ok.some((a) => at.has(a) && Math.abs(a - k) <= 1))); expect(at.size, `${c.id} ${row}`).toBeGreaterThan(0); } }
  });
  it('spare whoever watches and times it', () => {
    for (const c of CITIES) {
      const t = new RuinTraps(c), sl = t.plan.slabs;
const good = (row, col) => !sl.some((s) => s.row === row && s.col === col && s.trapped), X = (c) => (c - 1.5) * 1.6;
      // Look at the whole floor first and choose, then keep to the middles.
      const from = (row, col) => (row === 4 ? [] : [col, col - 1, col + 1].reduce((f, n) => f || (n >= 0 && n < 4 && good(row, col) && good(row, n) && (row === 3 || good(row + 1, n)) && ((q) => q && [n, ...q])(from(row + 1, n)) || null), null)), start = [0, 1, 2, 3].find((k) => from(0, k)), route = from(0, start);
      const slabs = (p) => { const row = Math.floor((36.2 - p.z) / 1.6); if (row >= 4) return { x: 0, z: 1 }; if (row < 0) return Math.abs(X(start) - p.x) > 0.1 ? { x: Math.sign(X(start) - p.x), z: 0 } : { x: 0, z: 1 }; const dx = X(route[row]) - p.x, mid = 36.2 - (row + 0.5) * 1.6; return Math.abs(dx) > 0.1 && p.z <= mid ? { x: Math.sign(dx), z: 0 } : { x: 0, z: 1 }; };
      expect(walk(t, slabs, 38, 29), `${c.id} slabs`).toBe(0);
      const stone = (p) => { const s = t.plan.stones.find((q) => p.z > q.z - 0.95 && p.z - q.z < 1.5); if (!s || p.z - s.z < 0.95) return { x: 0, z: 1 }; let clear = true; for (let d = 0; d < 0.55; d += 0.05) { const was = t.t; t.t += d; if (Math.abs(t.swing(s) - p.x) < 1.3) clear = false; t.t = was; } return clear ? { x: 0, z: 1 } : { x: 0, z: 0 }; };
      expect(walk(t, stone, 28, 22), `${c.id} stones`).toBe(0);
      const fire = (p) => { const f = t.plan.fires.find((q) => p.z > q.z - 0.6 && p.z - q.z < 0.95); if (!f || p.z - f.z < 0.6) return { x: 0, z: 1 }; const was = t.t; let ok = true; for (let d = 0; d < 0.45; d += 0.05) { t.t = was + d; if (t.fire(f) === 2) ok = false; } t.t = was; return ok ? { x: 0, z: 1 } : { x: 0, z: 0 }; };
      expect(walk(t, fire, 21, 14), `${c.id} fire`).toBe(0);
    }
  });
  it('are all passed before the last glyph can be pressed, whatever the order on the door', () => {
    for (const a of GLYPHS) for (const b of GLYPHS) for (const c of GLYPHS) { if (new Set([a, b, c]).size < 3) continue; const st = standGlyphs(GLYPHS, [a, b, c], 'xibalba'), z = (g) => st.find((s) => s.g === g).z;
      expect(new Set(st.map((s) => s.g)).size).toBe(6); expect(new Set(st.map((s) => `${s.x},${s.z}`)).size).toBe(6); expect(z(a)).toBeGreaterThan(z(b)); expect(z(b)).toBeGreaterThan(z(c)); expect(z(c)).toBeLessThan(ROOMS[2]); }
  });
  it('hurt whoever does not', () => { let sum = 0; for (const c of CITIES) for (let i = 0; i < 6; i++) { const t = new RuinTraps(c); t.t = i * 0.7; sum += walk(t, blind, 38, 12); } expect(sum / 24).toBeGreaterThan(20); expect(sum / 24).toBeLessThan(95); });
  it('can carry a captain out, and rest once the door is open', () => {
    const run = new LostCityRun(CITIES[0], { door: GLYPHS.slice(0, 3) }); run.reach(1); expect(run.attemptGlyph(GLYPHS[0]).correct).toBe(true); run.reach(3); expect(run.status).toBe('puzzle'); expect(run.wound(60)).toBe(false); expect(run.wound(60)).toBe(true); expect(run.status).toBe('beaten');
    const t = new RuinTraps(CITIES[0]); t.asleep = true; for (let i = 0; i < 300; i++) expect(t.update(DT, { x: 0, z: 17.2 })).toEqual([]);
  });
});
