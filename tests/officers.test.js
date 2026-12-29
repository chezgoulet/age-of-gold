import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { PORTS, DAUGHTERS } from '../src/sim/content.js';
import { officer } from '../src/sim/officers.js';
import { capturePort } from '../src/sim/politics.js';
import { hallOfFame } from '../src/sim/player.js';
import { governorLook, daughterLook } from '../src/render/people.js';

const make = (eraId) => new World({ seed: 5, eraId, player: { name: 'T', specialty: 'Navigation', nation: 'Spain' } });
const ERAS = ['1600', '1615', '1630', '1645', '1660', '1680'];
describe('who holds office', () => {
  it('gives no two towns, missions or havens the same invented officer', () => {
    for (let y = 1600; y < 1730; y++) for (const [owner, stage] of [['Spain', 'colony'], ['Spain', 'mission']]) {
      const ids = PORTS.filter((p) => p.nation === owner && (p.type === 'mission') === (stage === 'mission')).map((p) => p.id), names = ids.map((id) => officer(id, owner, y, stage)); expect(new Set(names).size, `${y} ${stage} ${names}`).toBe(names.length);
    }
  });
  it('has nobody left over from the old lists in any era', () => {
    for (const era of ERAS) for (const p of Object.values(make(era).ports)) {
      expect(p.governor).toBeTruthy(); expect(p.governor, `${era} ${p.id}`).not.toMatch(/Bobadilla|Villalobos|Arawak|Cacique Taino|Stede Bonnet|Quartermaster Vane/);
      if (p.stage === 'mission') expect(p.governor).toMatch(/^Fray /);
    }
  });
  it('keeps the governors history names', () => { expect(make('1680').ports.port_royale.governor).toBe('Sir Henry Morgan'); expect(make('1600').ports.havana.governor).toBe('Don Juan Maldonado Barnuevo'); });
  it('sends a new governor when a town changes hands', () => {
    const w = make('1660'), was = w.ports.santiago.governor; capturePort(w, 'santiago', 'England'); expect(w.ports.santiago.governor).not.toBe(was); expect(w.ports.santiago.governor).not.toMatch(/^Don /);
  });
});
describe('the roll of the Main', () => {
  it('names nobody before the deed is done', () => {
    const p = { name: 'T', fame: 10 }, at = (y) => hallOfFame(p, y).rows.map((r) => r.name);
    expect(at(1600)).toContain('Francis Drake'); expect(at(1600)).not.toContain('Henry Morgan'); expect(at(1680)).toContain('Henry Morgan'); expect(at(1680)).not.toContain('Blackbeard'); expect(at(1725)).toContain('Bartholomew Roberts');
    for (const y of [1600, 1630, 1680, 1725]) expect(at(y).length).toBeGreaterThan(3);
  });
});
describe('what they look like', () => {
  it('gives governors different bodies and coats, and a lady when she is one', () => {
    const looks = Object.values(make('1660').ports).filter((p) => p.stage === 'colony').map((p) => governorLook(p.governor));
    expect(new Set(looks.map((l) => l.person)).size).toBeGreaterThan(2); expect(new Set(looks.map((l) => l.color)).size).toBeGreaterThan(3);
    expect(governorLook('Madame du Parquet')).toMatchObject({ female: true, person: 'lady' }); expect(governorLook('Sir Henry Morgan')).toEqual(governorLook('Sir Henry Morgan'));
  });
  it('gives every daughter one look of her own', () => {
    const looks = DAUGHTERS.map((d) => daughterLook(d.id)); expect(new Set(looks.map((l) => l.name)).size).toBe(DAUGHTERS.length);
    expect(new Set(looks.map((l) => l.color)).size).toBeGreaterThan(4); expect(daughterLook(DAUGHTERS[0].id)).toEqual(looks[0]); expect(new Set(looks.map((l) => l.person))).toEqual(new Set(['daughter', 'lady'])); for (const l of looks) { expect(l.scale).toBeGreaterThan(0.95); expect(l.scale).toBeLessThan(1.04); }
  });
});
