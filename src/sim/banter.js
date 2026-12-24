// What the hands say to one another on watch. The ship's own troubles come
// first; when there are none, they talk about each other.
import lines from '../data/banter.json';
import { kinTalk } from './kin.js';
import { musterHands } from './hands.js';

export const BANTER = lines;

/** Every subject the ship gives them just now, the pressing ones listed first. */
export function subjects(world, at = {}) {
  const s = world.ship, w = world.weather, h = world.time.hour, out = [];
  if (w.storm > 0.4 || w.force > 0.2) return ['storm'];
  if (at.edge > 0.1) out.push('edge');
  if (at.stream) out.push('stream');
  if (s.food < s.crew * 0.25) out.push('hungry');
  if (s.owed > 0 || s.unshared > 20) out.push('unpaid');
  if (s.morale < 40) out.push('sullen');
  if (s.hull < s.hullMax * 0.6) out.push('damaged');
  if (s.fatigue > 55) out.push('weary');
  if (w.calm > 0) out.push('calm'); else if (at.deg != null && at.deg < 50) out.push('headwind');
  if (out.length) return out;
  if (h < 5 || h >= 20) out.push('night'); else if (h < 7.5) out.push('dawn');
  if (s.morale > 72) out.push('merry');
  if (at.deg > 90 && !(w.calm > 0)) out.push('fair');
  return [...out, 'trait', 'idle', 'idle'];
}

/** An exchange between two named hands, or null if there are not two to talk. Nothing is repeated until its subject runs dry. */
export function overheard(world, at, rng = Math.random) {
  const hands = musterHands(world.ship, world.rng); if (hands.length < 2) return null;
  const pick = (l) => l[Math.floor(rng() * l.length)], a = pick(hands), b = pick(hands.filter((x) => x !== a)), subject = pick(subjects(world, at));
  const kin = subject !== 'storm' && rng() < 0.22 && kinTalk(world, a.name, rng); if (kin) return kin;
  const said = (world.flags.banter ||= {}), used = said[subject]?.length < lines[subject].length ? said[subject] : [];
  const n = pick(lines[subject].map((_, i) => i).filter((i) => !used.includes(i))); said[subject] = [...used, n];
  // Talk about a hand's habits is answered by that hand.
  const who = subject === 'trait' ? [b, a] : [a, b], put = (t) => t.replace('{a}', a.name.split(' ')[0]).replace('{trait}', a.trait).replace('{from}', a.from);
  return lines[subject][n].filter(Boolean).map((t, i) => ({ name: who[i % 2].name, text: put(t) }));
}
