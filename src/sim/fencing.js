// The fencing lesson. The quartermaster shows one thing at a time and waits for
// it to be done, and nobody is hurt: cover, parry, cut where he is open, answer a
// parry, feint, get out of the way, and then a bout to three touches. It drives an
// ordinary DuelState, so what is learned here is exactly what works on a deck.
const LINES = ['high', 'left', 'right', 'low'];

export const FENCING = [
  { id: 'cover', title: 'Cover', need: 3, on: 'blocked', say: 'I cut, and you cover. The red mark shows where I am coming from.', how: 'Hold <kbd>WASD</kbd> towards the red, and keep it there.', miss: 'The other side. Hold towards the red mark.' },
  { id: 'parry', title: 'Parry', need: 2, on: 'parried', say: 'Covering tires the arm. Meet my blade as it lands, and it is me who staggers.', how: 'Cover the line, and press <kbd>H</kbd> when the red flashes white.', miss: 'Same line as my blade, and a little later. Wait for the flash.' },
  { id: 'cut', title: 'Cut', need: 3, on: 'enemyHit', say: 'Now you. The white mark is where I am covering. Cut anywhere else.', how: 'Hold a line that is not white and press <kbd>Space</kbd>.', miss: 'That is just where I was covering. Pick another line.' },
  { id: 'answer', title: 'Answer', need: 2, on: 'answer', say: 'A staggered man cannot cover anything. Parry me, and cut at once.', how: '<kbd>H</kbd> on the flash, then <kbd>Space</kbd> before I am steady.', miss: 'Quicker. Cut while the ring is green.' },
  { id: 'feint', title: 'Feint', need: 2, on: 'opened', say: 'A good blade follows yours, and you will find no way in. So lie to it.', how: '<kbd>N</kbd> feints and opens my guard. Then <kbd>Space</kbd>.', miss: 'I saw that one coming. Feint first.' },
  { id: 'away', title: 'Be elsewhere', need: 1, on: 'dodged', say: 'A great swinging blow goes through any guard. Do not be under it.', how: 'Press <kbd>V</kbd> as it comes down.', miss: 'Too early or too late. Go when it flashes.' },
  { id: 'bout', title: 'A bout', need: 3, on: 'enemyHit', say: 'Now as if you meant it. Three touches, and I shall try to stop you.', how: 'Cover, parry, cut where the white is not.', miss: 'My touch. Again.' },
];

export class FencingLesson {
  constructor(duel, { rng = Math.random, from = 0 } = {}) {
    this.duel = duel; this.rng = rng; this.i = Math.max(0, Math.min(FENCING.length - 1, from)); this.n = 0; this.wait = 2.6; this.note = ''; this.noteT = 0; this.last = null; this.opened = 0; duel.coach = this; duel.player.crate = duel.player.rope = false;
  }
  get step() { return FENCING[this.i]; }
  line() { const l = LINES.filter((q) => q !== this.last); return (this.last = l[Math.floor(this.rng() * l.length)]); }
  strike(windup, heavy = false) { const e = this.duel.enemy; Object.assign(e, { attackQueued: true, telegraphStance: this.line(), windup, windupMax: windup, heavy, feint: false, chain: false }); this.duel.emit('telegraph', { stance: e.telegraphStance, windup, heavy }); }
  /** What the quartermaster does this instant, in place of an enemy's own wits. Returns true when the ordinary wits should run instead. */
  drive(dt) {
    const d = this.duel, p = d.player, e = d.enemy, id = this.step.id; this.noteT = Math.max(0, this.noteT - dt); this.opened = Math.max(0, this.opened - dt); if (!this.noteT) this.note = '';
    p.hp = p.maxHp; p.stamina = Math.max(p.stamina, p.maxStamina * 0.45); e.hp = e.maxHp; e.stamina = e.maxStamina;
    if (id === 'bout') return true;
    if (e.attackQueued || e.stagger > 0) return false;
    if (id === 'cut') { e.guardTimer -= dt; if (e.guardTimer <= 0) { e.guard = e.stance = this.line(); e.guardTimer = 2.4; } return false; }
    if (id === 'feint') { if (e.guardBroken <= 0) e.guard = e.stance = p.guard; return false; }
    e.guard = e.stance = 'mid'; this.wait -= dt; if (this.wait > 0) return false;
    this.wait = id === 'answer' ? 1.9 : 1.35; this.strike(id === 'cover' ? 1.5 : id === 'away' ? 1.4 : 1.25, id === 'away'); return false;
  }
  tell(note) { this.note = note; this.noteT = 2.6; }
  /** One thing that happened, as the duel tells it. Returns 'done' when the step is learned and 'over' when the lesson is. */
  hear(ev) {
    const s = this.step, d = this.duel; let good = ev.type === s.on;
    if (ev.type === 'feint' && ev.opened) this.opened = 1.3;
    if (s.on === 'answer') good = ev.type === 'enemyHit' && this.reeling; if (s.on === 'opened') good = ev.type === 'enemyHit' && this.opened > 0;
    if (ev.type === 'parried') this.reeling = true; else if (ev.type === 'telegraph') this.reeling = false;
    // He learns: the line just cut is the one he covers next, and every feint opens him once.
    if (good) { this.n++; this.note = ''; this.reeling = false; if (s.id === 'cut') { d.enemy.guard = d.enemy.stance = d.player.guard; d.enemy.guardTimer = 2.4; } if (s.id === 'feint') d.enemy.guardBroken = this.opened = 0; if (this.n < s.need) return null; if (this.i === FENCING.length - 1) { this.finished = true; d.struck = true; d.finish('win'); return 'over'; } this.i++; this.n = 0; this.wait = 2.8; this.reeling = false; const e = d.enemy; e.attackQueued = false; e.telegraphStance = null; e.stagger = e.guardBroken = 0; e.guardTimer = 0; e.actionTimer = 2.5; return 'done'; }
    if (['hit', 'smashed', 'enemyBlocked'].includes(ev.type) || (s.on === 'parried' && ev.type === 'blocked')) this.tell(s.miss);
    return null;
  }
}

/** The one thing to do now in a real fight, for a captain still new to it: the key as it is printed, and the word for it. */
export function cueFor(duel) {
  const p = duel.player, e = duel.enemy; if (!duel.active) return null; const left = duel.raider ? duel.raider.windup : e.attackQueued ? e.windup : 9, line = duel.raider ? duel.raider.stance : e.telegraphStance;
  if (e.stagger > 0.12 || e.guardBroken > 0.12) return { key: 'Space', word: 'Strike!' };
  if (left < 9 && line === 'mid' && p.guard !== 'mid') return { key: '', word: 'Let go, and cover the middle' };
  if (left < 9) { if (e.heavy && !duel.raider) return left < 0.42 ? { key: 'V', word: 'Dodge!' } : { key: '', word: 'A heavy blow' }; if (p.guard !== line) return { key: 'WASD', word: duel.raider ? 'Cover the purple' : 'Cover the red' }; return !duel.raider && left < 0.34 && p.parryTimer <= 0 ? { key: 'H', word: 'Parry!' } : { key: '', word: 'Hold it there' }; }
  if (p.stamina < 20) return { key: '', word: 'Out of breath. Wait for him' };
  return p.guard === e.guard ? { key: 'WASD', word: 'He covers that line' } : { key: 'Space', word: 'He is open there' };
}
