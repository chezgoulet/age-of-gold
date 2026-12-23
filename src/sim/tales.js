// The stories each settlement tells about itself. Hear one from somebody who
// lives there and it goes in the log, to be told again on the night watch.
import tales from '../data/tales.json' with { type: 'json' };
import { pushLog, addFame } from './player.js';
import { adjustMorale } from './crew.js';

export const TALE_COUNT = Object.keys(tales).length;
const MILESTONES = { 10: 1, 25: 2, [TALE_COUNT]: 4 };
const SILENT = new Set(['guard', 'soldier', 'child', 'pickpocket', 'refugee']);

export const taleOf = (portId) => (tales[portId] ? { id: portId, title: tales[portId][0], text: tales[portId][1] } : null);
export const heardTales = (world) => (world.flags.tales || []).map(taleOf).filter(Boolean);
export const hasHeard = (world, portId) => !!world.flags.tales?.includes(portId);
export const tellsTales = (role) => !SILENT.has(role);

/** Hear a port's story. The first time, the crew get it too, and it lifts them. */
export function hearTale(world, port) {
  const tale = taleOf(port.id); if (!tale) return null;
  if (hasHeard(world, port.id)) return { ...tale, fresh: false, fame: 0 };
  (world.flags.tales ||= []).push(port.id);
  pushLog(world, `Heard in ${port.name}: \u201c${tale.title}\u201d.`, 'story'); adjustMorale(world, 3);
  const n = world.flags.tales.length, fame = MILESTONES[n] || 0;
  if (fame) addFame(world, fame, `Keeper of ${n} tales of the Main`);
  return { ...tale, fresh: true, count: n, fame };
}
