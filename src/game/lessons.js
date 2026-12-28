// The quartermaster. On a first voyage they talk the captain through one whole
// turn of the trade: make sail, trade, passage, hire, fight, board. Each step
// waits for the deed, however long it takes. Afterwards they speak up once, the
// first time something new happens. All of it can be read again in the log.
import { repairCost } from '../sim/combat.js';
import { practiceCard } from './practice.js';
import { FENCING } from '../sim/fencing.js';
import { Drill, DRILLS } from './drill.js';
import { ROUND, KIN_IDS } from '../sim/kin.js';
import { acceptQuest, localErrand } from '../sim/quests.js';
import { treasurePosition, portPosition, roadstead, avoidIslands, byWater, clearCourse } from '../sim/geography.js';
import { GOODS, TREASURES } from '../sim/content.js';
import { hoardDirections } from '../sim/clues.js';
import { cargoFree } from '../sim/economy.js';
import { QUARTERMASTERS, fledgling, planVoyage, spawnRogue, sheltered } from '../sim/firstvoyage.js';

const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const goodName = (id) => (GOODS.find((g) => g.id === id)?.name || id).toLowerCase();
const portName = (g, id) => g.world.ports[id]?.name || '';
const towards = (g, id) => { const p = portPosition(g.world.ports[id]); return WINDS[((Math.round(Math.atan2(p.x - g.body.x, p.z - g.body.z) / (Math.PI / 4)) % 8) + 8) % 8]; };
const harbour = (g, id) => { const p = g.world.ports[id], at = portPosition(p); return { x: at.x, y: 26, z: at.z, label: p.name }; };
const LEG = 45, POINT = 0.92; // seconds on a tack, and how near the wind she still goes well
/** A mark that lies to windward is worked up to: a leg to one side of the wind, then a leg to the other, and never towards the land. */
export function beat(g, m) {
  const b = g.body, wind = g.world.weather.windDir, t = (g._beat ||= { side: 0, until: 0 }), now = g.world._simClock || 0, off = angle(Math.atan2(m.x - b.x, m.z - b.z) - wind), far = Math.hypot(m.x - b.x, m.z - b.z);
  if (far < 110 || Math.abs(off) > (t.side ? POINT : 0.78)) { t.side = 0; return m; }
  const ahead = (side, d) => ({ x: b.x + Math.sin(wind + side * POINT) * d, z: b.z + Math.cos(wind + side * POINT) * d }), open = (side) => { const p = ahead(side, 210); return clearCourse(b.x, b.z, p.x, p.z, 30); };
  if (!t.side || now > t.until || !open(t.side)) { let side = t.side ? -t.side : Math.sign(angle((b.heading || 0) - wind)) || 1; if (!open(side)) side = -side; if (!open(side)) { t.side = 0; return m; } t.side = side; t.until = now + LEG; }
  return { ...m, ...ahead(t.side, 260), y: 14, d: m.d ?? far, tack: t.side };
}
/** The way there by water: the harbour itself when it can be reached in a straight line, or else the next corner to turn. */
const seaway = (g, id) => beat(g, course(g, id));
const course = (g, id) => {
  const h = harbour(g, id), b = g.body, q = roadstead(g.world.ports[id]), d = Math.hypot(h.x - b.x, h.z - b.z); if (d < 420 || clearCourse(b.x, b.z, q.x, q.z)) return h;
  const v = avoidIslands(b.x, b.z, q.x, q.z, id); return { x: v.x, y: 12, z: v.z, label: h.label, d: byWater(b.x, b.z, id) };
};
const offshore = (g, q, label) => {
  const b = g.body, d = Math.hypot(q.x - b.x, q.z - b.z), v = d < 200 || clearCourse(b.x, b.z, q.x, q.z, 20) ? q : avoidIslands(b.x, b.z, q.x, q.z); return { x: v.x, y: 12, z: v.z, label, d };
};
const door = (g, id, label) => { const p = g.portVisual?.layout?.points?.[id], o = g.portOrigin; return p && o ? { x: o.x + p.x, y: 4.2, z: o.z + p.z, label } : null; };
const rogue = (g, v) => g.world.entities.find((e) => e.id === v.rogue && e.alive && !e.sunk);
const panel = (g) => g.ui?.currentPanel;
const held = (g, v) => g.world.ship.cargo[v.good] || 0;
const bears = (g, id) => { const p = portPosition(g.world.ports[id]); return Math.abs(angle(Math.atan2(p.x - g.body.x, p.z - g.body.z) - g.body.heading)); };

/** `at`: where the step can be done. `port`: which town it belongs to. `point`: what to light up in an open panel. */
export const STEPS = [
  { id: 'sails', title: 'Making sail', at: 'sail', say: () => 'Fair wind, Captain, and nobody has touched a halyard. Give the word.', how: () => '<kbd>R</kbd> makes more sail. <kbd>F</kbd> takes it in.', done: (g) => g.body.sailState > 0 },
  { id: 'helm', title: 'The helm and the wind', at: 'sail', goal: (g, v) => harbour(g, v.home), say: (g, v) => `Now lay her head on ${portName(g, v.home)}. We are going in to buy.`, how: () => '<kbd>A</kbd> <kbd>D</kbd> put the helm over. The fan below shows the wind: green is fast, red is a ship standing still.', done: (g, v) => { if (g.body.rudder) v.steered = true; return !!v.steered && bears(g, v.home) < 0.3; } },
  { id: 'shore', title: 'Going ashore', at: 'sail', goal: (g, v) => harbour(g, v.home), say: () => 'Stand in until the harbour master sees us. They will send a boat.', how: (g) => (g.dockCandidate ? '<kbd>E</kbd> goes ashore.' : 'Hold your course for the harbour.'), done: (g, v) => g.mode === 'port' && g.world.flags.atPort === v.home },
  { id: 'tavern', title: 'The tavern', at: 'port', port: 'home', goal: (g) => door(g, 'tavern', 'The tavern'), say: () => 'The tavern first. Somebody there always knows what is dear, and where.', how: (g) => (g.input?.usingTouch ? 'The stick walks. Drag on the view to look round. <kbd>E</kbd> at the door.' : g.input?.usingPad ? '<kbd>WASD</kbd> walks, the right stick looks round, <kbd>Shift</kbd> lets you run. <kbd>E</kbd> at the door.' : '<kbd>WASD</kbd> walks, the mouse looks round, <kbd>Shift</kbd> lets you run. <kbd>E</kbd> at the door.'), done: (g) => panel(g) === 'tavern' },
  { id: 'market', title: 'Buying cheap', at: 'port', port: 'home', goal: (g) => door(g, 'market', 'The market'), point: (g, v) => (g.uiState?.marketTab === 'sell' || g.uiState?.marketTab === 'sundries' ? '[data-action="market-tab"][data-value="buy"]' : `[data-value="buy:${v.good}:10"]`), say: (g, v) => `Did you hear? ${portName(g, v.dest)} is crying out for ${goodName(v.good)}, and it is cheap here. We want ten or so.`, how: (g) => (panel(g) === 'market' ? 'Press 10 on the marked row. The last column is what others are said to pay.' : 'Close this with <kbd>Esc</kbd>, then <kbd>E</kbd> at the market.'), done: (g, v) => held(g, v) > 0 || g.world.player.gold < 20 || cargoFree(g.world.ship) < 1 },
  { id: 'chart', title: 'The chart', at: 'sail', say: (g, v) => `Now the chart. ${portName(g, v.dest)} is marked on it.`, how: () => '<kbd>M</kbd> opens the chart and closes it again.', done: (g, v) => !!v.charted && panel(g) !== 'map' },
  { id: 'passage', title: 'A passage', at: 'sail', goal: (g, v) => seaway(g, v.dest), say: (g, v) => `${portName(g, v.dest)} lies to the ${towards(g, v.dest)}. Take her there. The mark keeps to deep water.`, how: () => 'The wind here blows from the east nearly all the year: west is easy, east is work. If it is against you, sail to one side of it and then the other. <kbd>Q</kbd> <kbd>Z</kbd> brace the yards when the fan asks.', done: (g, v) => g.mode === 'port' && g.world.flags.atPort === v.dest },
  { id: 'sell', title: 'Selling dear', at: 'port', port: 'dest', goal: (g) => door(g, 'market', 'The market'), point: (g, v) => (g.uiState?.marketTab !== 'sell' ? '[data-action="market-tab"][data-value="sell"]' : `[data-value="sell:${v.good}:max"]`), say: (g, v) => `Now let us see what ${goodName(v.good)} is worth to people who have none.`, how: (g) => (panel(g) === 'market' ? 'Choose Sell, then Max on the marked row.' : '<kbd>E</kbd> at the market.'), done: (g, v) => held(g, v) <= 0 },
  { id: 'hands', title: 'Hands', at: 'port', port: 'dest', goal: (g) => door(g, 'tavern', 'The tavern'), point: () => '[data-action="hire-crew"][data-value="5"]', say: (g, v) => `${v.profit > 0 ? `${v.profit} gold to the good. ` : ''}Spend some of it on hands. Guns load as fast as there are people to load them.`, how: (g) => (panel(g) === 'tavern' ? 'Hire five hands.' : '<kbd>E</kbd> at the tavern.'), done: (g, v) => { const s = g.world.ship; if (g.portVisual && !door(g, 'tavern')) return true; v.crew ??= s.crew; if (s.crew < v.crew) v.crew = s.crew; return s.crew > v.crew || s.crew >= s.crewMax || g.world.player.gold < 5 * (30 + (g.world.ports[v.dest].wealth ?? 2) * 12); } },
  { id: 'fence', title: 'Swordplay', at: 'port', port: 'dest', goal: (g) => door(g, 'tavern', 'The tavern'), point: () => '[data-action="practise"]', say: () => 'One thing before we sail. When did you last hold a sword? Come outside. Mine is blunt, and so is yours.', how: (g) => (panel(g) === 'tavern' ? 'Choose the sword. Or go back to the boat, if you know how to fence.' : '<kbd>E</kbd> at the tavern. Or go back to the boat, if you know how to fence.'), done: (g, v) => !!v.fenced || g.mode === 'sail' || (!!g.portVisual && !door(g, 'tavern')) },
  { id: 'rogue', title: 'A strange sail', at: 'sail', goal: (g, v) => { const e = rogue(g, v); return e ? { x: e.x, y: 16, z: e.z, label: e.name } : null; }, say: (g, v) => (v.rogue ? 'Sail! That is the Magpie, a pinnace full of thieves, and nobody will weep for her.' : 'There are pinnaces about that rob fishermen. Let us stand out and look for one.'), how: (g, v) => (v.rogue ? 'Come close, within 250 yards, and press <kbd>X</kbd> to attack her.' : 'Make sail and stand clear of the harbour.'), done: (g) => g.mode === 'battle' },
  { id: 'guns', title: 'The guns', at: 'battle', say: () => 'The guns look out of her sides, so show her your side, not your bow.', how: () => 'Hold down <kbd>Space</kbd> to lay the guns. Let go when the marks turn gold.', done: (g) => !!g.guns && (g.guns.load[1] > 0 || g.guns.load[-1] > 0) },
  { id: 'shatter', title: 'Three kinds of shot', at: 'battle', say: () => 'Again, before she thinks of something. We want her beaten, not sunk.', how: () => '<kbd>1</kbd> round shot breaks the hull. <kbd>2</kbd> chain takes the sails. <kbd>3</kbd> grape clears the deck.', done: (g, v) => { const e = rogue(g, v); return !!e && (e.hull / e.hullMax < 0.65 || e.crew < e.crewMax * 0.5); } },
  { id: 'board', title: 'Boarding', at: 'battle', goal: (g, v) => { const e = rogue(g, v); return e ? { x: e.x, y: 12, z: e.z, label: e.name } : null; }, say: () => 'She has had enough. Lay us alongside, and mind the paint.', how: () => 'Come right up to her and press <kbd>E</kbd>.', done: (g) => g.mode === 'duel' },
  { id: 'duel', title: 'Swords', at: 'duel', say: () => 'Watch their blade, not their face.', how: () => 'Hold a direction to set your guard. <kbd>Space</kbd> strikes on that line, <kbd>H</kbd> parries it. <kbd>P</kbd> fires a pistol, <kbd>B</kbd> lands a kick, <kbd>N</kbd> makes a feint.', done: () => false },
];
const FIGHT = new Set(['guns', 'shatter', 'board', 'duel']);

/** Said once, the first time it matters. */
export const TIPS = [
  { id: 'irons', title: 'Sailing too near the wind', when: (g, s, dt) => { s.t = g.mode === 'sail' && g.body.sailState > 0 && Math.abs(g.body.speed) < 2 && !g.dockCandidate ? (s.t || 0) + dt : 0; return s.t > 7; }, how: () => 'No ship sails straight into the wind. Turn until the needle leaves the red, then work your way there in slants.' },
  { id: 'crowd', title: 'Every stitch of sail', when: (g, s, dt) => { s.t = g.mode === 'sail' && g.body.sailState > 1 && g.world.flags.voyage?.step !== 'rogue' && !g.world.flags.crowded && !g.dockCandidate && g.body.speed > 1.5 && !g.inTheWay?.() ? (s.t || 0) + dt : 0; return s.t > 6; }, how: () => 'Open water and nobody about. With all sail set, press <kbd>R</kbd> once more and she will run at twice the pace until there is land or trouble ahead. <kbd>F</kbd> takes it in.' },
  { id: 'beat', title: 'Working to windward', when: (g) => g.mode === 'sail' && !!g._beat?.side, how: () => 'The wind blows from where we want to go, so we go there in a zigzag: a leg to one side of it, then a leg to the other. Follow the mark, and turn when it turns.' },
  { id: 'guns', title: 'The guns', when: (g) => g.mode === 'battle', how: () => 'Show her your side. Hold down <kbd>Space</kbd> to lay the guns and let go when the marks turn gold. <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> choose the shot. To break off, outrun her.' },
  { id: 'duel', title: 'Swords', when: (g) => g.mode === 'duel', how: () => 'Hold a direction to set your guard. <kbd>Space</kbd> strikes on that line, <kbd>H</kbd> parries it. <kbd>P</kbd> fires a pistol, <kbd>B</kbd> lands a kick, <kbd>N</kbd> makes a feint.' },
  { id: 'breath', title: 'Out of breath', when: (g) => g.mode === 'duel' && !!g.duel?.active && !g.duel.coach && g.duel.time > 8 && g.duel.player.stamina < g.duel.player.maxStamina * 0.3, how: () => 'Blows at a set guard are mostly wasted, and the arm tires. Get your breath. <kbd>H</kbd> as his blow lands, and he reels: strike then, while the marks are open.' },
  { id: 'errand', title: 'Commissions', when: (g) => g.world.quests.active.length > 0 && !panel(g), how: () => 'A commission is marked on the chart. <kbd>L</kbd> opens your log, with the terms and the days left.' },
  { id: 'hostile', title: 'Unfriendly harbours', when: (g) => g.mode === 'sail' && !!g.dockCandidate && g.world.shunned(g.dockCandidate.owner), how: () => 'This town would hang you. Go in quietly by night with <kbd>E</kbd>, or land your people and take it with <kbd>X</kbd>.' },
  { id: 'stores', title: 'Stores', when: (g) => g.mode === 'sail' && g.world.ship.food < g.world.ship.crew * 0.12, how: () => 'The bread is low. Any market or tavern will victual the ship. Hungry crews grumble, then worse.' },
  { id: 'hurt', title: 'A damaged ship', when: (g) => ['sail', 'port'].includes(g.mode) && g.world.ship.hull < g.world.ship.hullMax * 0.55, how: () => 'She is badly knocked about, and slow with it. The hands will patch her enough to limp home; a shipwright in any friendly port will put her right.' },
  { id: 'short', title: 'Short of hands', when: (g) => ['sail', 'port'].includes(g.mode) && g.world.ship.crew < g.world.ship.crewMax * 0.2, how: () => 'Too few people to work her, let alone fight her. Taverns have seamen who want a berth. If one town has none left, the next will.' },
  { id: 'morale', title: 'A sour crew', when: (g) => g.mode === 'sail' && g.world.ship.morale < 38, how: () => 'The crew is sour. Share out the plunder in a tavern, or stand them a round, before they choose another captain.' },
  { id: 'prize', title: 'Prizes', when: (g) => g.mode === 'sail' && g.world.fleet?.length > 0 && !panel(g), how: () => 'A prize needs a master and hands of yours. Then she can sail with you, cruise alone, or be sold at a shipwright.' },
  { id: 'dance', title: 'Dancing', when: (g) => g.mode === 'dance' && !g.dance?.novice, how: () => 'Step as the marks reach the line, in time with the music. A partner forgives one mistake and remembers three.' },
  { id: 'stealth', title: 'Going in quietly', when: (g) => g.mode === 'stealth', how: () => 'Keep out of the lantern light and behind their backs. <kbd>C</kbd> keeps you low, <kbd>E</kbd> takes a guard from behind.' },
  { id: 'land', title: 'A landing', when: (g) => g.mode === 'land', how: (g) => (g.input?.usingTouch ? 'Tap a company\u2019s card, then the ground where it should go.' : g.input?.usingPad ? 'Choose a company with <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> <kbd>4</kbd>, look where it should go and press <kbd>click</kbd>.' : 'Choose a company with <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> <kbd>4</kbd> and click where it should go.') + ' High ground and flanks win. <kbd>E</kbd> calls the ship\u2019s guns.' },
  { id: 'dig', title: 'Buried gold', when: (g) => g.mode === 'treasure', how: () => 'Look at a landmark, and its bearing shows at the top. Walk until both bear what the paper says: that is the spot. <kbd>E</kbd> tries the ground, and <kbd>Space</kbd> sinks the spade.' },
  { id: 'city', title: 'Lost cities', when: (g) => g.mode === 'city', how: () => 'The builders left the answer in the walls. Look before you press a glyph, and tread lightly.' },
];
const SHOW = 16;

export class Lessons {
  constructor(game) { this.g = game; this.drill = new Drill(); this.seen = {}; this.tip = null; }
  get v() { const v = this.g.world?.flags?.voyage; return v && !v.done ? v : null; }
  get told() { const f = this.g.world?.flags; return f ? (f.tutorial ||= {}) : {}; }
  /** News from across the sea can wait while the captain is learning to steer. */
  get teaching() { return !!this.g.world && sheltered(this.g.world); }
  get name() { return QUARTERMASTERS[this.g.world?.player.nation] || QUARTERMASTERS.England; }

  /** The offer, straight after the vow. */
  offer() {
    const g = this.g, w = g.world; if (g.settings?.data.showTutorial === false) { this.begin(false); return; }
    g._choose = (i) => { this.begin(i === 0); };
    g.ui.dialogue({ speaker: `${this.name}, quartermaster`, text: `I sailed with your father, Captain, so I will ask once. Is this your first command? I can stand by you as far as the next harbour and say what I see. ${w.ports[w.homePort].name} is ahead.`, choices: [{ text: 'Stand by me. Show me the trade.' }, { text: 'I know the sea. Leave me to it.' }] });
  }
  begin(yes) {
    const g = this.g, w = g.world, v = yes ? planVoyage(w, w.homePort) : null; this.seen = {}; this.tip = null;
    if (v) { w.flags.voyage = v; return; }
    if (g.body) g.body.sailState = 1; w.flags.voyage = null;
  }
  /** Leave to the captain, at any time. */
  dismiss() { const v = this.v; if (!v) return; v.done = true; v.left = true; this.now = null; this.g.ui.toast(`${this.name}: As you like. Everything I would have said is in your log, under Lessons.`, 'info', 7000); }
  /** A captain who was at sea before this book was written does not want it read to them. */
  skipFor(world) { if (!world.flags.voyage && (world.time.totalDays > 1 || world.player.stats?.questsDone)) for (const t of TIPS) if (['irons', 'guns', 'duel', 'errand'].includes(t.id)) (world.flags.tutorial ||= {})[t.id] = true; }

  /** Once a frame, menus and all. */
  update(dt = 1 / 60) {
    const g = this.g; this.now = null; if (!g.world || g.mode === 'title' || g.mode === 'retire' || g.crossing || g._introChoices || g._choose) return;
    const card = practiceCard(g); if (card) { this.now = card; this.told.duel = true; return; }
    const drill = this.drill.card(g, dt); if (drill) { this.now = drill; this.told[g.mode] = true; return; }
    const v = this.v; if (v) this.voyage(v, dt); if (!this.now) this.tips(dt); else this.tip = null;
    const at = this.now?.point && panel(g) ? this.now.point(g, v) : null; if ((this._pt = (this._pt || 0) - dt) <= 0 || at !== this._at) { this._pt = 0.2; this._at = at; g.ui.lightUp?.(at); }
  }
  step(v) { return STEPS.find((s) => s.id === v.step); }
  voyage(v) {
    const g = this.g; if (panel(g) === 'map') v.charted ||= v.step === 'chart';
    // Whoever is already there has learned to get there.
    const at = g.mode === 'port' ? g.world.flags.atPort : null, on = STEPS.findIndex((q) => q.id === v.step), to = (id) => STEPS.findIndex((q) => q.id === id);
    if (at === v.home && on >= 0 && on < to('tavern')) v.step = 'tavern'; else if (at === v.dest && on >= to('chart') && on < to('sell')) v.step = 'sell';
    for (let n = 0; n < STEPS.length; n++) {
      const s = this.step(v); if (!s) { this.finish(v); return; }
      if (FIGHT.has(s.id) && g.mode === 'sail') { // it is over, one way or another
        if (!rogue(g, v)) { v.won = true; this.finish(v); return; }
        if ((v.tries = (v.tries || 0) + 1) > 2) { this.finish(v); return; } v.step = 'rogue'; continue;
      }
      if (FIGHT.has(s.id) && g.mode === 'duel' && s.id !== 'duel') { v.step = 'duel'; continue; }
      if (s.id === 'rogue' && g.mode === 'sail' && !rogue(g, v)) { v.rogue = null; if (g.dockCandidate) break; const e = spawnRogue(g.world, g.body, g.body.heading); if (!e) { this.finish(v); return; } v.rogue = e.id; }
      if (s.id === 'rogue') { const e = rogue(g, v); if (e && g.mode === 'sail' && Math.hypot(e.x - g.body.x, e.z - g.body.z) > 1500) { g.world.entities = g.world.entities.filter((o) => o !== e); continue; } }
      const here = g.mode === s.at && (s.at !== 'port' || g.world.flags.atPort === v[s.port]);
      if (!(here || ['shore', 'passage', 'fence', 'rogue', 'board'].includes(s.id)) || !s.done(g, v)) break;
      this.told[s.id] = true; g.audio?.sfx('ding'); if (s.id === 'sell') v.profit = Math.round(g.world.player.stats.tradeProfit || 0); v.step = STEPS[STEPS.indexOf(s) + 1]?.id;
    }
    const s = this.step(v); if (!s) return;
    if (g.mode === s.at && (s.at !== 'port' || g.world.flags.atPort === v[s.port])) this.now = s;
    else if (g.mode === 'port') this.now = { title: s.title, id: 'aboard', goal: (q) => door(q, 'dock', 'Your boat'), say: () => 'Nothing more for us here. Back to the boat.', how: () => '<kbd>E</kbd> on the quay puts to sea.' };
    else if (g.mode === 'sail') this.now = { title: s.title, id: 'back', goal: (q) => seaway(q, v[s.port]), say: () => `We still have business ashore at ${portName(g, v[s.port])}.`, how: () => 'Stand in, and press <kbd>E</kbd>.' };
  }
  finish(v) {
    if (v.ending) return; v.ending = true; const g = this.g;
    g.whenQuiet(() => {
      if (v.done || g.world?.flags.voyage !== v) return; v.done = true; v.over = g.world.time.totalDays;
      g._choose = (i) => { setTimeout(() => this.counsel(i, v), 60); };
      g.ui.dialogue({ speaker: `${this.name}, quartermaster`, text: v.won ? 'That is the whole trade, Captain: buy, carry, sell, and take what is owed. You have the way of it. The rest is only bigger ships. What are we after?' : 'She got the better of us, and we are still afloat, which is most of the trade. There will be others. What are we after?', choices: [{ text: 'My family. Where do we start?' }, { text: 'Paid work. Who is hiring?' }, { text: 'Buried gold. You must know of some.' }] });
    }, 6000);
  }
  /** What he says to a captain who wants kin, wages or buried gold. Whichever it is, there is somewhere to go next. */
  counsel(i, v) {
    const g = this.g, w = g.world, near = w.ports[v.dest]; if (!near) return; const say = (text, ok) => { g._choose = null; g.ui.dialogue({ speaker: `${this.name}, quartermaster`, text, choices: [{ text: ok }] }); };
    if (i === 0) v.seek = near.id;
    if (i === 0) return say(`Taverns hear everything. Begin at ${near.name}: go in, and pay ${ROUND} gold to ask after your family. Then ask in the next town. What you hear is kept in your log, under Family.`, 'Then we begin there.');
    if (i === 2) {
      const t = g.keepsake?.(); if (!t) return say(`Every paper I ever had is spent. Men sell charts in taverns: begin at ${near.name}.`, 'Then we begin there.'); v.hoard = t.id;
      return say(`I have kept this paper dry for nine years. ${t.name}: ${hoardDirections(t).text}. I can bring us to the beach. After that we read what is written, look for the landmark, and dig. It is in your log, under Trails.`, 'Good. Lay a course.');
    }
    const q = localErrand(w, near.id, { nearest: true }), took = q && (w.quests.active.includes(q) || acceptQuest(w, q.id).ok);
    say(took ? `I signed for something while you were counting, and it is already aboard: ${q.objective}. It pays ${q.reward.gold} gold, and I have ringed ${w.ports[q.dest].name} on your chart. When that is done, any tavern will have more.` : `Any tavern will have work on the wall. Begin at ${near.name}, and take what pays.`, took ? 'Good. Lay a course.' : 'Then we begin there.');
  }
  tips(dt) {
    const g = this.g; if (this.tip) { this.left -= g.uiPaused ? 0 : dt; if (this.left > 0 && g.mode === this.tipMode) { this.now = this.tip; return; } this.tip = null; }
    if (g.uiPaused && !['duel', 'battle'].includes(g.mode)) return;
    const t = TIPS.find((q) => !this.told[q.id] && q.when(g, (this.seen[q.id] ||= {}), dt)); if (t) { this.told[t.id] = true; this.tip = this.now = t; this.tipMode = g.mode; this.left = SHOW; g.audio?.sfx('ding'); }
  }

  goal() { return this.g.uiPaused ? null : this.now?.goal ? this.now.goal(this.g, this.v) : this.errand(); }
  /** The mark stays with a captain he has taught through the first few errands: the way there, or the tavern where the asking begins. */
  errand() {
    const g = this.g, w = g.world, v = w?.flags?.voyage; if (!v?.done || v.left || !['sail', 'port'].includes(g.mode)) return null;
    if (g.mode === 'port' && fledgling(w)) { // she has to float, and somebody has to pull the ropes
      const s = w.ship, yard = s.hull < s.hullMax * 0.55 && w.player.gold >= repairCost(s) && door(g, 'shipwright', 'The shipwright'); if (yard) return yard;
      if (s.crew < s.crewMax * 0.25 && w.player.gold > 200) { const inn = door(g, 'tavern', 'Hands, at the tavern'); if (inn) return inn; }
    }
    if (v.seek && KIN_IDS.some((id) => w.player.family[id]?.notes?.length || w.player.family[id]?.letters?.length)) v.seek = null; // asked, and answered
    if (v.seek) return g.mode === 'sail' ? seaway(g, v.seek) : w.flags.atPort === v.seek ? door(g, 'tavern', 'The tavern') : null;
    if (v.hoard) { // his own paper: as far as the beach, and no further
      const t = TREASURES.find((x) => x.id === v.hoard); if (!t || w.treasureState?.[t.id]?.found) v.hoard = null; else if (g.mode === 'sail') return beat(g, offshore(g, treasurePosition(t), t.name));
    }
    const q = g.mode === 'sail' && w.player.stats.questsDone < 3 && w.quests.active.find((e) => ['delivery', 'escort', 'smuggle'].includes(e.type) && w.ports[e.dest]); return q ? this.wayTo(q.dest) : null;
  }
  /** The way to a port by deep water. */
  wayTo(id) { return seaway(this.g, id); }
  html() {
    const g = this.g, l = this.now; if (!l || (panel(g) && !['tavern', 'market', 'map'].includes(panel(g)))) return null; const v = this.v, i = v ? STEPS.findIndex((s) => s.id === v.step) : -1;
    return `<div class="qm-head"><b translate="no">${this.name}</b><span>${l.title}</span></div>${l.say ? `<p class="qm-say">${l.say(g, v)}</p>` : ''}<p class="qm-how">${l.how(g, v)}</p>${l.pips ? `<div class="qm-pips">${Array.from({ length: l.pips[1] }, (_, k) => `<i class="${k < l.pips[0] ? 'did' : ''}"></i>`).join('')}</div>` : l.part ? `<div class="qm-way">${Array.from({ length: l.part[1] }, (_, k) => `<i class="${k < l.part[0] ? 'did' : k === l.part[0] ? 'now' : ''}"></i>`).join('')}</div>` : l.say && v ? `<div class="qm-way">${STEPS.map((_, k) => `<i class="${k < i ? 'did' : k === i ? 'now' : ''}"></i>`).join('')}</div>` : ''}`;
  }
}

/** The lessons as a page of the log. */
export function lessonsHTML(world) {
  const told = world.flags.tutorial || {}, how = (l) => { try { return typeof l.how === 'string' ? l.how : l.how({ dockCandidate: true, world, ui: { currentPanel: { market: 'market', sell: 'market', hands: 'tavern' }[l.id] } }, { rogue: 1 }); } catch { return ''; } };
  const seen = new Set(), rows = [...STEPS, ...TIPS, ...FENCING, ...DRILLS.stealth, ...DRILLS.land].filter((l) => !seen.has(l.title) && seen.add(l.title));
  return `<div class="lessons">${rows.map((l) => `<div class="lesson ${told[l.id] ? 'did' : ''}"><strong>${l.title}</strong><p>${how(l)}</p></div>`).join('')}</div>`;
}
