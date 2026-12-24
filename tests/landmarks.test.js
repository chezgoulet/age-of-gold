import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { landmarkOffer, landmarkReady, markedSail, useLandmark } from '../src/sim/landmarks.js';
import { PORTS } from '../src/sim/content.js';
import { generateTownLayout, walkHeightAt } from '../src/render/port.js';
import { shoreSpot, shoreDeck, shoreHands, marksOf } from '../src/render/shoreline.js';
import { rawHeight } from '../src/render/terrain.js';

const afloat = () => { const w = new World({ seed: 5, eraId: '1680', player: { name: 'T', specialty: 'Navigation', nation: 'England' } }); w.giveStartingShip('brig'); return w; };

describe('landmarks have a use', () => {
  it('pays once for a wreck, then waits for the sea to turn her over', () => {
    const w = afloat(), g = w.player.gold, a = useLandmark(w, 'nassau', 'wreck');
    expect(a.ok).toBe(true); expect(w.player.gold).toBe(g + a.gold); expect(useLandmark(w, 'nassau', 'wreck').ok).toBe(false);
    w.time.totalDays += 181; expect(landmarkReady(w, 'nassau', 'wreck')).toBe(true);
  });
  it('sells salt and sugar under the market, no more than the hold and purse allow', () => {
    const w = afloat(); w.player.gold = 5000;
    for (const [port, kind, good] of [['curacao', 'salt', 'salt'], ['barbados', 'mill', 'sugar']]) {
      const o = landmarkOffer(w, port, kind), g = w.player.gold; expect(o.price).toBeLessThan(w.ports[port].market[good].price);
      const r = useLandmark(w, port, kind); expect(r.ok).toBe(true); expect(w.player.gold).toBe(g - r.cost); expect(w.ship.cargo[good]).toBeGreaterThan(0);
    }
    const p = afloat(); p.player.gold = 0; expect(useLandmark(p, 'curacao', 'salt').ok).toBe(false);
  });
  it('marks sails from a tower and signs fishers to the last berth', () => {
    const w = afloat(), at = { x: 0, z: 0 }; w.entities.push({ id: 991, alive: true, x: at.x, z: at.z, nation: 'Spain', shipClass: 'galleon', kind: 'merchant' });
    const all = PORTS.map((p) => useLandmark(w, p.id, 'tower')).filter((r) => r.sails.some((s) => s.id === 991));
    if (all.length) { expect(markedSail(w, 991)).toBe(true); w.time.totalDays += 4; expect(markedSail(w, 991)).toBe(false); }
    w.ship.crew = w.ship.crewMax - 2; const r = useLandmark(w, 'maracaibo', 'stilts'); expect(r.hands).toBe(2);
  });
  it('keeps its hands on dry ground, clear of walls', () => {
    for (const port of PORTS) { const l = generateTownLayout(port);
      for (const h of shoreHands(l)) { expect(h.posts.length, `${port.id} ${h.role}`).toBeGreaterThan(1);
        for (const p of h.posts) { expect(walkHeightAt(l, p.x, p.z), `${port.id} ${h.role} ${p.x | 0},${p.z | 0}`).toBeGreaterThan(0.2); expect(l.buildings.some((b) => !b.open && Math.abs(b.x - p.x) < b.w / 2 && Math.abs(b.z - p.z) < b.d / 2), `${port.id} ${h.role} in a wall`).toBe(false); } } }
  }, 60000);
  it('is pocket money, not a trade', () => {
    let year = 0; const w = afloat(); w.player.gold = 1e6; w.ship.classId = 'galleon';
    for (const port of PORTS) for (const k of marksOf(port.id)) {
      if (k === 'wreck') year += 125 * 2; else if (k === 'salt' || k === 'mill') { const o = landmarkOffer(w, port.id, k), good = w.ports[port.id].market[o.good]; if (good) year += (good.price - o.price) * o.qty * 4; }
    }
    expect(year, `every landmark on the Main, every season: ${Math.round(year)}g`).toBeLessThan(20000);
  });
  it('can be walked to', () => {
    for (const port of PORTS) { if (!marksOf(port.id).length) continue; const l = generateTownLayout(port);
      for (const f of l.shore) {
        const s = shoreSpot(f), dry = (x, z) => shoreDeck(l, x, z) != null || rawHeight(l.terra, x, z) > 0.22; let ok = false;
        for (let a = 0; a < 6.28 && !ok; a += 0.2) for (let d = 0; d < s.r; d += 0.5) if (dry(s.x + Math.cos(a) * d, s.z + Math.sin(a) * d)) { ok = true; break; }
        expect(ok, `${port.id} ${f.kind}`).toBe(true);
        if (f.kind === 'mole') for (let i = 1; i < f.pts.length; i++) expect(walkHeightAt(l, f.pts[i].x, f.pts[i].z)).toBeGreaterThan(2);
        if (f.kind === 'mole') expect(rawHeight(l.terra, f.pts[0].x, f.pts[0].z), `${port.id} root`).toBeGreaterThan(0.22);
        if (f.kind === 'stilts') for (const h of f.huts.filter((_, n) => n % 2 === 0)) expect(rawHeight(l.terra, h.shore, h.z), `${port.id} way`).toBeGreaterThan(0.1);
      } }
  }, 60000);
});
