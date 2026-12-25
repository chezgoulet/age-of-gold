// The first voyage. Each lesson waits for the captain to do the thing, and is
// given only where it can be done; nobody hears about parrying in a harbour.
import { portPosition } from '../sim/geography.js';

const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const towards = (g, port) => { const p = portPosition(port); return WINDS[((Math.round(Math.atan2(p.x - g.body.x, p.z - g.body.z) / (Math.PI / 4)) % 8) + 8) % 8]; };
const nearest = (g) => g.world?.nearestPort?.(g.body.x, g.body.z, 1e9)?.port;

export const LESSONS = [
  { id: 'helm', at: ['sail'], text: () => 'Sail with <kbd>A</kbd>/<kbd>D</kbd>. <kbd>R</kbd>/<kbd>F</kbd> raise/lower sails. Watch the point-of-sail gauge: green is fast. Try both.', done: (g, s) => { if (g.body?.rudder) s.steered = true; if (s.trim == null) s.trim = g.body?.sailState; else if (g.body?.sailState !== s.trim) s.trimmed = true; return s.steered && s.trimmed; } },
  { id: 'chart', at: ['sail'], text: () => 'Press <kbd>M</kbd> for the chart. Your own ship is on it, and every harbour you may make for.', done: (g) => g.ui?.currentPanel === 'map' },
  { id: 'shore', at: ['sail'], text: (g) => { const p = g.body && nearest(g); return `${p ? `${p.name} lies to the ${towards(g, p)}. ` : ''}Come close under a harbour and press <kbd>E</kbd> to go ashore.`; }, done: (g) => g.mode === 'port' },
  { id: 'town', at: ['port'], text: () => 'Walk with <kbd>WASD</kbd>, look round with the mouse, and press <kbd>E</kbd> at a door. Find the tavern and take a commission.', done: (g) => g.world?.quests?.active.length > 0 },
  { id: 'aboard', at: ['port'], text: () => 'Go back to your boat at the quay and press <kbd>E</kbd> to put to sea.', done: (g) => g.mode === 'sail' },
  { id: 'errand', at: ['sail'], text: (g) => { const q = g.world?.quests?.active[0]; return q ? `Your commission: ${q.objective}. It is marked on the chart, and <kbd>L</kbd> opens your log.` : null; }, done: (g) => g.world?.quests?.completed.length > 0 },
  { id: 'guns', at: ['battle'], text: () => 'Put her on your beam. Hold <kbd>Space</kbd> to lay the guns and let go when the marks turn gold: that <kbd>Space</kbd> fires the broadside.', done: (g) => !!g.guns && (g.guns.load[1] > 0 || g.guns.load[-1] > 0) },
  { id: 'fight', at: ['battle'], text: () => '<kbd>1</kbd>/<kbd>2</kbd>/<kbd>3</kbd> choose round, chain or grape. When she is shattered, come alongside and press <kbd>E</kbd> to board. To break off, outrun her.', done: (g) => g.mode !== 'battle' },
  { id: 'duel', at: ['duel'], text: () => 'Hold a direction to set your guard. <kbd>Space</kbd> strikes on that line, <kbd>H</kbd> parries it. Pistol <kbd>P</kbd>, kick <kbd>B</kbd>, feint <kbd>N</kbd>.', done: (g) => g.mode !== 'duel' },
];

export class Lessons {
  constructor(game) { this.g = game; this.seen = {}; }
  get told() { const f = this.g.world?.flags; return f ? (f.tutorial ||= {}) : {}; }
  /** A captain who was at sea before this book was written does not want it read to him. */
  skipFor(world) { if (world.time.totalDays > 1 || world.player.stats?.questsDone) for (const l of LESSONS) (world.flags.tutorial ||= {})[l.id] = true; }
  current() { const g = this.g; return LESSONS.find((l) => !this.told[l.id] && l.at.includes(g.mode)) || null; }
  /** Once a frame, menus and all. */
  update() {
    const g = this.g, was = this.now; this.now = this.current();
    for (const l of new Set([was, this.now])) if (l && !this.told[l.id] && l.done(g, (this.seen[l.id] ||= {}))) { this.told[l.id] = true; g.audio?.sfx('ding'); if (l === this.now) this.now = this.current(); }
    if (g.mode === 'port' && !this.told.shore) { this.told.shore = true; } // he found his own way
  }
  html() { const t = this.now?.text(this.g); return t ? `<p>${t}</p>` : null; }
}
