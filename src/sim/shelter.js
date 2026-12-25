// What a town does about rain. The sky is judged with some patience, so that a
// gust of drizzle does not empty the square, and each person makes up his own mind.
export const SKY = { dry: 'dry', wet: 'wet', storm: 'storm' };

/** Smooths the rain and says what kind of weather people think it is. */
export class Skies {
  constructor() { this.rain = null; this.state = 'dry'; }
  update(dt, rain = 0, storm = 0) {
    this.rain = this.rain == null ? rain : this.rain + (rain - this.rain) * Math.min(1, dt / 1.8); const was = this.state;
    if (storm > 0.55) this.state = 'storm';
    else if (was === 'storm' && storm > 0.45) this.state = 'storm';
    else this.state = this.rain > (was === 'dry' ? 0.2 : 0.08) ? 'wet' : 'dry';
    return this.state;
  }
}

// The share of each trade that works on through ordinary rain. The rest have more sense.
const HARDY = { sailor: 0.3, crew: 0.34, dockworker: 0.36, fisher: 0.5, carter: 0.5, salter: 0.3, native: 0.3, drunk: 0.3, child: 0.26, smuggler: 0.3, soldier: 1, guard: 1, lookout: 1, clerk: 0.15, beggar: 0.1 };
/** What one person does under this sky: 'work' on, find 'cover', or go 'indoors'. `roll` is his own, 0 to 1, and does not change. */
export function refuge(role, roll, sky) {
  if (sky === 'dry' || role === 'guard' || role === 'soldier') return 'work';
  if (sky === 'storm') return roll > 0.94 ? 'cover' : 'indoors';
  return roll < (HARDY[role] ?? 0.1) ? 'work' : 'cover';
}
/** Seconds before he does anything about a change in the weather. Trouble is answered quickly; sunshine is not trusted. */
export function notice(roll, was, now) { return now === 'dry' ? 3 + roll * 22 : now === 'storm' && was === 'dry' ? roll * 5 : now === 'storm' ? 1 + roll * 14 : 0.3 + roll * 6.5; }
/** What he puts over his head, if he is out in it: a 'sack' held up, a 'cowl' worn, or null. Full hands leave only the cowl. */
export function covering(role, roll, laden = false, running = false) {
  const k = (roll * 7.31) % 1; if (role === 'child' || role === 'soldier' || role === 'guard') return null;
  return running ? (!laden && k < 0.45 ? 'sack' : k > 0.86 ? 'cowl' : null) : laden || k > 0.4 ? 'cowl' : 'sack';
}

/** The best cover for somebody at `me` among `places` ({x, z, user}), or null when it is all too far. */
export function nearestCover(me, places, reach = 60, jitter = () => 0) {
  let best = null, bd = reach; for (const s of places) { if (s.user) continue; const d = Math.hypot(s.x - me.x, s.z - me.z); if (d > bd) continue; const k = d + jitter() * 5; if (k < bd) { bd = k; best = s; } } return best;
}

/** What people say when the first drops fall, and while they wait. */
export const REMARKS = { onset: ['Here it comes!', 'Get the washing in!', 'Under here, quick!', 'Mind the puddle!'], waiting: ['It cannot last.', 'It can last.', 'I left the shutters open.', 'Good for the cane, they say. They are indoors.', 'My knee knew yesterday.'], clear: ['That is the end of it.', 'Smell that. Clean, for an hour.'] };
