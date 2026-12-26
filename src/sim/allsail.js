// All the sail she will carry. In open water, with every sail set and nobody to
// fight, a long passage goes by at more than twice the pace; the days and the
// bread go by with it, so a voyage costs what it always cost.
export const ALL_SAIL = 2.5;
const SEA_ROOM = 120, HULL_ROOM = 170;

/** What is in the way of crowding on sail: 'foe' and 'gale' end it, 'land' and 'ship' only check it for a while. Null when nothing is. */
export function hindrance({ body, land, storm = 0, foe = false, ships = [], fog = 0 }) {
  if (foe) return 'foe'; if (storm > 0.45) return 'gale'; if (-land < SEA_ROOM || fog > 0.3) return 'land';
  const sx = Math.sin(body.heading), sz = Math.cos(body.heading);
  for (const e of ships) { const x = e.x - body.x, z = e.z - body.z, on = x * sx + z * sz; if (on > -30 && on < HULL_ROOM && Math.abs(x * sz - z * sx) < 45) return 'ship'; }
  return null;
}

/** The pace this frame, gathered and lost gradually. */
export const gather = (pace, going, dt) => pace + ((going ? ALL_SAIL : 1) - pace) * (1 - Math.exp(-dt * (going ? 0.9 : 2.6)));
