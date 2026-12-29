// Courtship: three dances with a conversation between them. The steps are the
// notes of the tune being played; what you say, what you bring and how you deal
// with a rival matter as much as your feet. Pure state, driven by the ballroom.
import { clamp } from '../core/rng.js';
import { DAUGHTERS } from './content.js';
import { TUNES } from '../core/score.js';
import { homeOfDaughter } from './settlements.js';

const PERSONALITY_DIALOGUE = {
  Witty: [
    { text: '"They say a captain\u2019s wit is measured in guns. How many do you carry, sir?"', delta: 8, reply: 'Enough to keep the conversation lively.', flat: 'Twenty-two, and all of them loud.', wrong: 'More than your father has, my lady.' },
    { text: '"You have the look of a man who has never lost an argument at sea."', delta: 5, reply: 'Only the ones I started sober.', flat: 'I have lost a few. The sea is a patient debater.', wrong: 'I never lose.' },
    { text: '"Do you dance as well as you talk, or is the talk the entire performance?"', delta: 7, reply: 'You shall have to judge for yourself.', flat: 'I dance tolerably.', wrong: 'Talk is for the dull ones. Come, move your feet.' },
  ],
  Romantic: [
    { text: '"The moon is very fine tonight. Do you ever sail by it alone?"', delta: 8, reply: 'Only when the stars are poor company.', flat: 'Most nights. One has to steer.', wrong: 'The moon is chiefly useful for raiding.' },
    { text: '"I have read every poem written about the sea and none of them mention the smell."', delta: 6, reply: 'The poets never scrubbed a deck.', flat: 'It smells of salt, mainly.', wrong: 'Poets are idle fellows. I have no use for them.' },
    { text: '"Do you believe a man can love a harbour and a horizon at once?"', delta: 7, reply: 'I believe he can try.', flat: 'One gets used to both.', wrong: 'A harbour is a place to sell things.' },
  ],
  Proud: [
    { text: '"My father says captains are either fortunate or dead. Which are you?"', delta: 7, reply: 'Fortunate enough to be standing here.', flat: 'A little of each.', wrong: 'Your father talks a great deal for a man with so few guns.' },
    { text: '"You wear that sword as if you have used it."', delta: 8, reply: 'Only on Wednesdays.', flat: 'It has seen some use.', wrong: 'Oh, constantly. Shall I draw it for you?' },
    { text: '"Do not flatter me, captain. I am immune to it. Almost."', delta: 6, reply: 'Then I shall have to be sincere.', flat: 'As you wish, my lady.', wrong: 'But you are the loveliest creature in the Indies, truly, an angel.' },
  ],
  Adventurous: [
    { text: '"Take me to sea. I should like to see a storm from the deck, not the window."', delta: 9, reply: 'The deck is wetter and louder than you imagine.', flat: 'Perhaps when the season turns.', wrong: 'The sea is no place for a lady.' },
    { text: '"I have heard you fought a ship of the line with a sloop. Is that true?"', delta: 7, reply: 'It was a small ship of the line.', flat: 'Something like it.', wrong: 'You should not trouble your head with battles.' },
    { text: '"What is the furthest place you have ever been?"', delta: 6, reply: 'Further than the map admits.', flat: 'The Main, end to end.', wrong: 'Far enough to know you are better off at home.' },
  ],
  Devout: [
    { text: '"Do you give thanks after a victory, captain?"', delta: 7, reply: 'I give thanks before one. It seems more useful.', flat: 'When there is time.', wrong: 'I thank my gunners. God was nowhere near.' },
    { text: '"The sea is God\u2019s largest argument against pride."', delta: 6, reply: 'And the best argument for humility.', flat: 'It is certainly large.', wrong: 'Pride has done very well by me.' },
    { text: '"Will you swear you have done no murder for gold?"', delta: 5, reply: 'I will swear I have done no murder for pleasure.', flat: 'I have tried to be fair.', wrong: 'Murder is such a gloomy word for a ball.' },
  ],
  Bold: [
    { text: '"I am told you are dangerous. I hope so."', delta: 9, reply: 'Only to people who ask me to dance.', flat: 'I am careful, mostly.', wrong: 'Not at all. I am a very respectable merchant.' },
    { text: '"If I asked you to steal the governor\u2019s silver, would you?"', delta: 7, reply: 'Only if he asked me to dinner first.', flat: 'That would depend on the silver.', wrong: 'Certainly not. I should have to report you.' },
    { text: '"Do you always smile when you are lying?"', delta: 6, reply: 'Only when I am enjoying it.', flat: 'I was not aware that I smiled.', wrong: 'Madam, I never lie.' },
  ],
  Musical: [
    { text: '"You keep time well. Do you play?"', delta: 8, reply: 'A little. Mostly the crew complains.', flat: 'I never learned.', wrong: 'Music is a noise that costs money.' },
    { text: '"The fiddler is sharp tonight. Do you notice?"', delta: 7, reply: 'I notice everything in this room but the music.', flat: 'He seems well enough to me.', wrong: 'Is he? They all sound the same.' },
    { text: '"Hum something for me, captain. Quietly."', delta: 6, reply: 'A shanty, I warn you. Nothing courtly.', flat: 'I have no voice, I fear.', wrong: 'Here? People would stare.' },
  ],
  Practical: [
    { text: '"How many tons does your ship carry? I ask for reasons of my own."', delta: 7, reply: 'Enough for a modest fortune and a large argument.', flat: 'A fair number.', wrong: 'A lady need not concern herself with tonnage.' },
    { text: '"Have you ever been shipwrecked?"', delta: 6, reply: 'Twice. I have opinions about reefs.', flat: 'Once, and briefly.', wrong: 'Let us talk of your eyes instead.' },
    { text: '"Do you keep accounts, captain? A man who does not is a beggar in waiting."', delta: 8, reply: 'I keep them in my head. It saves ink.', flat: 'My quartermaster does.', wrong: 'I spend it as it comes. That is what gold is for.' },
  ],
  Haughty: [
    { text: '"You are not what I expected of a pirate."', delta: 6, reply: 'Nor you of a governor\u2019s daughter.', flat: 'I am sorry to disappoint.', wrong: 'I am no pirate, and I will not be called one.' },
    { text: '"Do you know who my father is?"', delta: 5, reply: 'I know who everyone\u2019s father is. It is a failing.', flat: 'The governor, I believe.', wrong: 'Some clerk with a flag, I am told.' },
    { text: '"You may kiss my hand. Once."', delta: 9, reply: 'I shall make it count.', flat: 'Thank you, my lady.', wrong: 'Only once? I had hoped for the arm as well.' },
  ],
  Melancholy: [
    { text: '"Do you ever tire of leaving?"', delta: 8, reply: 'Every time. That is why I keep doing it.', flat: 'Sometimes.', wrong: 'Never. The next port is always better.' },
    { text: '"The sea takes everything eventually, does it not?"', delta: 6, reply: 'Only what we are careless enough to give it.', flat: 'It has not taken me yet.', wrong: 'Come, cheer up! It is a ball!' },
    { text: '"Sit with me a moment. You need not speak."', delta: 9, reply: 'Then I shall be excellent company.', flat: 'As you like.', wrong: 'Sit? But they are playing the jig!' },
  ],
  Fiery: [
    { text: '"I would rather be ruined than bored."', delta: 9, reply: 'Then we shall get along.', flat: 'There is much to be said for both.', wrong: 'Ruin is overrated. Think of your reputation.' },
    { text: '"My father says you are a scoundrel. I say that is a start."', delta: 7, reply: 'I have been called worse by better.', flat: 'He may be right.', wrong: 'I assure you I am a man of perfectly good character.' },
    { text: '"Do not be careful with me, captain."', delta: 6, reply: 'I am never careful. It is my only rule.', flat: 'I shall try not to be.', wrong: 'I would not dream of taking a liberty.' },
  ],
  Shy: [
    { text: '"I am not very good at these things. The dancing, I mean."', delta: 8, reply: 'Neither am I. We shall be bad together.', flat: 'You are doing well enough.', wrong: 'Yes, I had noticed. Try to keep up.' },
    { text: '"You need not talk to me if you would rather dance with someone else."', delta: 5, reply: 'There is no one else in the room.', flat: 'I am content here.', wrong: 'Now you mention it, who is that in the red?' },
    { text: '"Do you like flowers? I know it is a foolish question."', delta: 9, reply: 'It is the least foolish question I have been asked all week.', flat: 'I like them well enough.', wrong: 'A little foolish, yes.' },
  ],
  Clever: [
    { text: '"You are not from Barcelona. Your accent is wrong at the edges."', delta: 9, reply: 'And you are not merely pretty. I am disappointed.', flat: 'I have lived in many places.', wrong: 'I am from Barcelona, madam, and I resent it.' },
    { text: '"If I told you where the silver fleet anchors, what would you give me?"', delta: 6, reply: 'A dance? I am told I am expensive.', flat: 'Whatever is fair.', wrong: 'Nobody tells a lady where the silver fleet anchors.' },
    { text: '"Do you play chess, or only cards?"', delta: 7, reply: 'I play people. It pays better.', flat: 'Cards, when there is company.', wrong: 'Chess is rather deep for a ball, surely?' },
  ],
  Pious: [
    { text: '"Have you made your peace with God, captain?"', delta: 6, reply: 'I am still negotiating terms.', flat: 'I hope to.', wrong: 'God and I leave one another alone.' },
    { text: '"Do you fast before a battle?"', delta: 5, reply: 'I prefer a good breakfast and a clean conscience.', flat: 'When the biscuit runs out.', wrong: 'Only fools fight hungry, and only fools pray.' },
    { text: '"The poor of this town say you gave them bread."', delta: 9, reply: 'I did. Do not tell the governor.', flat: 'It was only bread.', wrong: 'They should pay for it next time.' },
  ],
  Roguish: [
    { text: '"I like a man with a bad reputation. It saves introductions."', delta: 9, reply: 'Mine is entirely undeserved. Mostly.', flat: 'Then we are introduced.', wrong: 'I must protest. My reputation is spotless.' },
    { text: '"If I helped you steal my father\u2019s best brandy, would you be shocked?"', delta: 7, reply: 'Delighted, not shocked.', flat: 'I should advise against it.', wrong: 'I should be obliged to tell him.' },
    { text: '"Do you cheat at cards?"', delta: 6, reply: 'Only when the other fellow deserves it.', flat: 'Not often.', wrong: 'A gentleman does not cheat.' },
  ],
  Bookish: [
    { text: '"I have read a book about you. It was mostly lies, I hope."', delta: 8, reply: 'Mostly. The parts about the hat are true.', flat: 'I have not read it.', wrong: 'I would not waste an evening on a book.' },
    { text: '"Do you keep a log? I should love to read it."', delta: 7, reply: 'It is not fit for a lady. Or a court.', flat: 'I do. It is mostly weather.', wrong: 'You would not understand the half of it.' },
    { text: '"What is the strangest thing you have seen at sea?"', delta: 6, reply: 'A ship sailing backwards. Ask me later, when you are sitting down.', flat: 'Fish that fly.', wrong: 'Oh, nothing worth writing down.' },
  ],
  Stern: [
    { text: '"Do you drill your crew, or merely frighten them?"', delta: 8, reply: 'Both. In that order.', flat: 'I drill them daily.', wrong: 'I give them rum and hope.' },
    { text: '"I do not smile for captains. I find it encourages them."', delta: 6, reply: 'Then I shall stand perfectly still.', flat: 'As you please.', wrong: 'Come, one little smile. It will not hurt.' },
    { text: '"There is a war coming. Will you profit from it?"', delta: 7, reply: 'I will try to end it with the right people standing.', flat: 'Most captains will.', wrong: 'I certainly hope so. War is very good for me.' },
  ],
  Playful: [
    { text: '"Catch me if you can, captain."', delta: 9, reply: 'I have chased faster ships than you. None prettier.', flat: 'I shall do my best.', wrong: 'Must we run about? People are watching.' },
    { text: '"Do you know any jokes?"', delta: 5, reply: 'One. It involves a bishop, a cannon and a very long apology.', flat: 'Not many.', wrong: 'Jokes are for the forecastle.' },
    { text: '"I shall give you one guess as to what I am thinking."', delta: 7, reply: 'I would rather not. I have a ship to take out of harbour.', flat: 'Supper?', wrong: 'I am not fond of guessing games.' },
  ],
  Loyal: [
    { text: '"They say you never abandon your people."', delta: 8, reply: 'I have abandoned a great many things. Never people.', flat: 'I have tried not to.', wrong: 'People come and go. A ship needs only hands.' },
    { text: '"Would you do all this again? The voyage, the fighting?"', delta: 6, reply: 'For the right cause, yes.', flat: 'Perhaps not the storms.', wrong: 'I would do it for twice the money.' },
    { text: '"I should like to sail with you one day."', delta: 7, reply: 'The sea is no place for someone who matters to the shore.', flat: 'Perhaps one day.', wrong: 'Everyone says so, and nobody lasts a month.' },
  ],
  Artistic: [
    { text: '"You carry yourself like a painting. Who painted you?"', delta: 8, reply: 'The Spanish navy. In broad strokes.', flat: 'Nobody yet, I am afraid.', wrong: 'A sign-painter in Tortuga, for four shillings.' },
    { text: '"Do you notice the colours in the harbour at dawn?"', delta: 7, reply: 'I notice the reef more. But yes.', flat: 'When I am awake for it.', wrong: 'Dawn is grey. Then it is less grey.' },
    { text: '"I would paint you, if you could sit still long enough."', delta: 9, reply: 'For you, I shall pretend to.', flat: 'I could try.', wrong: 'What would I do with a picture of myself?' },
  ],
};

export const GIFTS = {
  perfume: 'perfume', silk: 'silk', jewels: 'jewels', pistols: 'a pair of duelling pistols',
  relics: 'an old saint\u2019s medal', rum: 'a bottle of good rum', lute: 'a lute',
  spices: 'spices from the East', pearls: 'a string of pearls', poetry: 'a book of poems',
  chocolate: 'a box of chocolate', flowers: 'a bouquet of wild flowers', maps: 'a chart of the Main',
  rosaries: 'a silver rosary', daggers: 'a silver-mounted dagger', books: 'a history of the Indies',
  lace: 'a length of lace', sweets: 'a tin of sweets', tea: 'a chest of tea',
  paintings: 'a small painting of the bay',
};

// The three dances of the evening. `keep` thins the melody to what the feet can follow.
export const DANCES = [
  { name: 'Minuet', tune: 'minuet', pace: 0.92, gap: 0.62, figures: ['lead', 'right', 'part', 'left'] },
  { name: 'La Folia', tune: 'folia', pace: 1.12, gap: 0.5, figures: ['part', 'left', 'lead', 'right'] },
  { name: 'Jig', tune: 'jig', pace: 0.9, gap: 0.4, figures: ['right', 'part', 'left', 'lead'] },
];
export const LEAD_IN = 2.2;
const HOLD = 1;

/**
 * What the couple walks in each four-bar phrase, home to home. `u` runs 0 to 1
 * and the answer is where the captain is; she is his mirror about the centre.
 * x is across the room, z up it, towards the musicians.
 */
const APART = 0.56; // near enough to hold hands without straining
export const FIGURES = {
  lead: { hands: true, at: (u, m) => ({ x: -APART, z: 1.7 * m * Math.sin(Math.PI * u) ** 2, cz: 1 }) }, // up the room side by side, and back
  right: { hands: true, at: (u) => ({ x: -APART * Math.cos(u * 2 * Math.PI), z: APART * Math.sin(u * 2 * Math.PI) }) },
  left: { hands: true, at: (u) => ({ x: -APART * Math.cos(u * 2 * Math.PI), z: -APART * Math.sin(u * 2 * Math.PI) }) },
  part: { hands: false, at: (u, m) => ({ x: -APART - 1.5 * Math.sin(Math.PI * u), z: 1.05 * m * Math.sin(2 * Math.PI * u) }) }, // away from each other, round, and back
};
/** Where both dancers are, t seconds into the dance. */
export function danceAt(dance, t, { leadIn = LEAD_IN, mirror = 1 } = {}) {
  const tune = TUNES[dance.tune], b = (t - leadIn) * tune.bpm * dance.pace / 60, len = tune.bar * 4, n = dance.figures.length, k = Math.max(0, Math.min(n - 1e-6, b / len)), i = Math.floor(k), f = FIGURES[dance.figures[i]], p = f.at(k - i, mirror);
  return { me: { x: p.x, z: p.z }, her: p.cz ? { x: -p.x, z: p.z } : { x: -p.x, z: -p.z }, figure: dance.figures[i], hands: f.hands && b > 0 && k < n - 0.01, u: k - i };
}

/**
 * The steps are in the music. Each falls on a note of the tune and points the
 * way the captain is about to go, as the room is seen; a long note is a turn,
 * held as long as the note; and where one figure meets the next, she looks at you.
 */
export function stepsOf(dance, { leadIn = LEAD_IN, mirror = 1 } = {}) {
  const tune = TUNES[dance.tune], spb = 60 / (tune.bpm * dance.pace), beat = tune.beatEvery || 1, len = tune.bar * 4, out = []; let b = 0, at = -9;
  for (const [m, d] of tune.melody) {
    const t = leadIn + b * spb, on = Math.abs(b / beat - Math.round(b / beat)) < 0.01;
    if (m != null && t - at >= dance.gap - 0.01 && (on || t - at >= dance.gap * 1.6)) {
      const p = danceAt(dance, t, { leadIn, mirror }).me, q = danceAt(dance, t + 0.4, { leadIn, mirror }).me, dx = q.x - p.x, dz = q.z - p.z, held = d * spb >= HOLD, glance = b > 0 && b % len < 0.01;
      out.push({ time: t, dir: glance ? 'look' : Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'right' : 'left') : dz >= 0 ? 'up' : 'down', hold: held && !glance ? d * spb * 0.8 : 0, x: q.x, z: q.z, judged: false, result: null });
      at = held ? t + d * spb * 0.5 : t;
    }
    b += d;
  }
  return { steps: out, length: leadIn + b * spb, spb };
}

const PLEASED = ['She laughs, and forgets for a moment to be careful.', 'She looks at you a little longer than the dance requires.', 'Her fingers tighten on yours.', '\u201CWell,\u201D she says, and is quite pink.', 'She has stopped watching the room.'];
const PATIENT = ['She lets it pass.', 'She nods, as one nods at the weather.', 'She smiles with the correct number of teeth.', '\u201CIndeed,\u201D she says.'];
const CHILLED = ['Her hand goes cool in yours.', 'She finds something to look at over your shoulder.', '\u201CHow interesting,\u201D she says, and it is not.', 'You feel her count the bars that are left.'];
const RIVALS = { England: ['Captain Aubyn Fairfax', 'Lieutenant Crispin Vane'], France: ['the Chevalier de Marsan', 'Captain Thibault d\u2019Orval'], Spain: ['Don Rodrigo de Alarc\u00f3n', 'Capit\u00e1n Esteban Luj\u00e1n'], Netherlands: ['Kapitein Joost van Riebeeck', 'Heer Cornelis Brandt'], Pirate: ['Gentleman Jack Cutler', 'Captain Lucas Thorne'] };
/** How each of them takes it when two captains quarrel over her. */
const QUARREL = { Bold: 10, Fiery: 10, Roguish: 9, Adventurous: 8, Proud: 6, Haughty: 6, Playful: 3, Romantic: 5, Witty: -2, Devout: -9, Pious: -9, Shy: -8, Stern: -8, Practical: -7, Loyal: -4, Clever: -4, Bookish: -5, Melancholy: -5, Musical: -3, Artistic: 1 };

export class DanceState {
  constructor({
    daughter = { name: 'Isabella', personality: 'Witty', likes: 'perfume' },
    charm = 1, modifiers = {}, difficulty = 1, rng = Math.random,
    player = null, hasLute = false, visits = 0, nation = 'England', rival = true, novice = false,
  } = {}) {
    const draw = typeof rng === 'function' ? rng : () => rng.next(); this.rng = { next: draw, pick: (a) => a[Math.min(a.length - 1, Math.floor(draw() * a.length))] };
    this.daughter = daughter;
    this.charm = charm + (modifiers.charm || 0);
    this.giftBonus = modifiers.gift || 0; this.wooing = modifiers.romance || 0; this.insight = !!modifiers.insight;
    this.danceBonus = modifiers.dance || 0;
    this.difficulty = difficulty; this.player = player; this.lute = hasLute; this.visits = visits;
    this.novice = novice; this.teaching = false; this.phase = 'intro'; // intro, then dancing, dialogue, interlude (gift, rival), dancing ... done
    this.movement = 0; this.time = 0; this.notes = []; this.holding = null;
    this.grace = 55; this.affection = 0; this.combo = 0; this.bestCombo = 0;
    this.hits = { perfect: 0, good: 0, miss: 0 }; this.looks = 0;
    this.log = []; this.info = []; this.events = [];
    this.pendingDialogue = null; this.outcome = null; this.giftOffered = null; this.hint = null;
    this.rival = rival && draw() < 0.5 ? { name: this.rng.pick(RIVALS[nation] || RIVALS.England), met: false, answer: null } : null;
  }
  get title() { return `Dance with ${this.daughter.name}`; }
  get dance() { return DANCES[Math.max(0, this.movement - 1) % DANCES.length]; }
  /** A practised dancer has a wider notion of the beat. */
  get slack() { return (1 + this.danceBonus * 1.4) / (0.7 + this.difficulty * 0.3); }

  emit(type, data = {}) { this.lastEvent = { type, ...data }; this.events.push(this.lastEvent); if (this.events.length > 40) this.events.shift(); return this.lastEvent; }

  start() { this.movement = 0; if (this.novice) this.rehearse(); else this.beginMovement(); }
  /** A turn before the music, for a captain who has never danced: every step waits until it is made, and none of them counts. */
  rehearse() {
    this.phase = 'dancing'; this.teaching = true; this.time = 0; this.holding = null; this.mirror = 1; this.spb = 1;
    this.notes = [['left'], ['right'], ['up'], ['down'], ['left', 1.6], ['look']].map(([dir, hold = 0], i) => ({ time: 2 + i * 1.7 + (i > 4 ? 1.4 : 0), dir, hold, x: 0, z: 0, judged: false, result: null })); this.movementEnd = 1e9; this.emit('rehearsal');
  }
  /** The step she is waiting for. */
  get lesson() { return this.teaching ? this.holding || this.notes.find((n) => !n.judged) || null : null; }
  beginMovement() {
    this.movement++; if (this.movement > 3) { this.finish(); return; }
    this.phase = 'dancing'; this.time = 0; this.holding = null; // the clock belongs to the tune, and starts again with it
    this.mirror = (this.movement + (this.daughter.personality?.length || 0)) % 2 ? 1 : -1;
    const s = stepsOf(this.dance, { mirror: this.mirror });
    this.notes = s.steps; this.movementEnd = s.length + 0.6; this.spb = s.spb;
    this.emit('movement', { n: this.movement, notes: this.notes.length, tune: this.dance.tune, pace: this.dance.pace, leadIn: LEAD_IN });
  }

  update(dt) {
    if (this.phase !== 'dancing') return;
    if (this.teaching) {
      if (this.holding) { this.time += dt; if (this.time >= this.holding.time + this.holding.hold) { this.holding.done = true; this.holding = null; this.emit('turned', {}); } return; }
      const next = this.notes.find((n) => !n.judged); if (next) { this.time = Math.min(next.time, this.time + dt); return; }
      this.time += dt; if (this.time > this.notes.at(-1).time + 1.2) { this.teaching = false; this.grace = 55; this.affection = 0; this.beginMovement(); } return;
    }
    this.time += dt;
    for (const n of this.notes) if (!n.judged && this.time > n.time + 0.24 * this.slack) {
      n.judged = true; n.result = 'miss'; if (n.dir === 'look') { this.emit('unseen'); continue; } // a glance not returned is only a pity
      this.hits.miss++; this.grace = clamp(this.grace - 5, 0, 100); this.combo = 0; this.emit('miss', { dir: n.dir });
    }
    if (this.holding && this.time >= this.holding.time + this.holding.hold) { const n = this.holding; this.holding = null; n.done = true; this.grace = clamp(this.grace + 3, 0, 100); this.affection = clamp(this.affection + 0.5, 0, 100); this.emit('turned', { dir: n.dir }); }
    if (this.time >= this.movementEnd) { if (this.movement < 3) { this.phase = 'dialogue'; this.pendingDialogue = this.dialogueOptions(); } else this.finish(); }
  }

  hit(dir, atTime = this.time) {
    if (this.phase !== 'dancing') return { result: 'wrong-phase' };
    if (this.teaching) {
      const n = this.lesson; if (!n || this.holding || n.time - this.time > 0.3) return { result: 'nothing' }; if (n.dir !== dir) { this.emit('wrong', { dir }); return { result: 'wrong' }; }
      n.judged = true; n.result = 'good'; if (n.hold) { this.holding = n; n.time = this.time; } this.emit(dir === 'look' ? 'look' : 'hit', { dir, result: 'good', combo: 0 }); return { result: 'good', timing: 0, grace: this.grace };
    }
    let best = null, diff = Infinity;
    for (const n of this.notes) { if (n.judged || n.dir !== dir) continue; const d = Math.abs(n.time - atTime); if (d < diff) { diff = d; best = n; } }
    const w = this.slack;
    if (!best || diff > 0.24 * w) { if (dir === 'look') return { result: 'nothing' }; this.combo = 0; this.grace = clamp(this.grace - 3, 0, 100); this.emit('wrong', { dir }); return { result: 'wrong' }; }
    best.judged = true; const result = diff <= 0.08 * w ? 'perfect' : diff <= 0.16 * w ? 'good' : 'late'; best.result = result;
    if (dir === 'look') { this.looks++; this.affection = clamp(this.affection + (result === 'perfect' ? 3 : 2) * (1 + this.wooing), 0, 100); this.emit('look', { result }); return { result, timing: diff, grace: this.grace }; }
    this.hits[result === 'perfect' ? 'perfect' : 'good']++; this.grace = clamp(this.grace + { perfect: 2.2, good: 1.2, late: 0 }[result], 0, 100);
    this.combo++; this.bestCombo = Math.max(this.bestCombo, this.combo); if (this.combo % 12 === 0) this.affection = clamp(this.affection + 2, 0, 100);
    if (best.hold) this.holding = best;
    this.emit('hit', { dir, result, combo: this.combo, grace: this.grace, hold: best.hold });
    return { result, timing: diff, grace: this.grace };
  }
  /** Letting her hand go before the turn is out. */
  release(dir) { const n = this.holding; if (!n || n.dir !== dir) return false;
    if (this.teaching) { if (this.time < n.time + n.hold - 0.3) { n.judged = false; n.result = null; this.holding = null; this.emit('dropped', { dir }); return false; } return true; }
    this.holding = null; if (this.time >= n.time + n.hold - 0.22) { n.done = true; this.grace = clamp(this.grace + 3, 0, 100); this.emit('turned', { dir }); return true; } this.grace = clamp(this.grace - 2, 0, 100); this.emit('dropped', { dir }); return false; }

  /** She speaks; you answer. One answer suits her, one is civil, and one was meant for somebody else. */
  dialogueOptions() {
    const pool = PERSONALITY_DIALOGUE[this.daughter.personality] || PERSONALITY_DIALOGUE.Witty, line = pool[(this.visits * 2 + this.log.length) % pool.length]; this.line = line.text;
    const opts = [{ text: line.reply, delta: line.delta + 2, tone: 'pleased' }, { text: line.flat, delta: 2, tone: 'patient' }, { text: line.wrong, delta: -7, tone: 'chilled' }];
    for (let i = opts.length - 1; i > 0; i--) { const j = Math.min(i, Math.floor(this.rng.next() * (i + 1))); [opts[i], opts[j]] = [opts[j], opts[i]]; }
    if (this.lute && !this.log.length) opts.push({ text: 'Say nothing, borrow the player\u2019s lute, and answer with that.', delta: ['Musical', 'Romantic', 'Artistic', 'Melancholy'].includes(this.daughter.personality) ? 12 : 6, tone: 'pleased', special: 'lute' });
    return opts;
  }
  /** One thing she knows, and a different sort of thing each evening. */
  tell() { if (!this.info.length) this.info.push({ kind: ['villain', 'treasure', 'city'][this.visits % 3] }); }
  chooseOption(index) {
    if (this.phase !== 'dialogue' || !this.pendingDialogue) return null;
    const opt = this.pendingDialogue[index]; if (!opt) return null;
    const delta = Math.round(opt.delta > 0 ? opt.delta * (1 + this.charm * 0.04) * (1 + this.wooing) : opt.delta * Math.max(0.5, 1 - this.charm * 0.05));
    this.affection = clamp(this.affection + delta, 0, 100);
    const reply = this.rng.pick(opt.tone === 'pleased' ? PLEASED : opt.tone === 'patient' ? PATIENT : CHILLED); this.log.push({ line: this.line, choice: opt.text, delta, tone: opt.tone, reply });
    // Please her and she talks. What she knows is worth having.
    if (opt.tone === 'pleased') { this.tell(); if (!this.giftOffered && GIFTS[this.daughter.likes]) this.hint = `She lets slip that nobody ever thinks to bring her ${GIFTS[this.daughter.likes]}.`; }
    this.pendingDialogue = null; this.phase = 'interlude'; this.emit('dialogueResult', { delta, affection: this.affection, tone: opt.tone, reply });
    return { delta, affection: this.affection, tone: opt.tone, reply };
  }

  /** Before the last dance another captain holds out his hand to her. */
  get rivalWaits() { return this.phase === 'interlude' && this.movement === 2 && this.rival && !this.rival.answer; }
  answerRival(how) {
    if (!this.rivalWaits) return null; const r = this.rival; r.answer = how; let text;
    if (how === 'yield') { this.affection = clamp(this.affection - 5, 0, 100); this.grace = clamp(this.grace + 5, 0, 100); this.courtesy = 2; text = `You bow and give him the last dance. The mothers along the wall approve. ${this.daughter.name} does not look round.`; this.finish(); }
    else if (how === 'wit') {
      const p = clamp(0.3 + this.charm * 0.07 + (this.grace - 50) * 0.006, 0.1, 0.92); r.won = this.rng.next() < p;
      if (r.won) { this.affection = clamp(this.affection + 8, 0, 100); text = '\u201CHer card is full, sir. So, I see, is your glass.\u201D The room laughs, and he goes to refill it.'; } else { this.grace = clamp(this.grace - 12, 0, 100); text = 'You begin a clever remark and lose the end of it. He waits politely until you have finished.'; }
    } else { const q = QUARREL[this.daughter.personality] ?? 0; r.duel = true; this.affection = clamp(this.affection + q, 0, 100); text = `\u201CName your ground.\u201D \u201CHere, when the music stops.\u201D ${q > 2 ? `${this.daughter.name}\u2019s eyes are very bright.` : `\u201CMust you?\u201D says ${this.daughter.name}.`}`; }
    this.emit('rival', { how, won: r.won }); return { text, won: r.won, duel: !!r.duel };
  }

  nextMovement() {
    if (this.phase !== 'interlude') return false;
    this.beginMovement();
    return true;
  }

  get figure() { return danceAt(this.dance, this.time, { mirror: this.mirror }); }

  giveGift(itemId) {
    if (this.giftOffered) return { ok: false, reason: 'One gift an evening is enough.' };
    const liked = itemId === this.daughter.likes;
    let delta = liked ? 18 : 6;
    if (this.lute && itemId === 'lute') delta += 4;
    delta = Math.round(delta * (1 + this.charm * 0.05) * (1 + this.giftBonus));
    this.affection = clamp(this.affection + delta, 0, 100);
    this.giftOffered = itemId;
    this.emit('gift', { itemId, delta, liked });
    return { ok: true, delta, liked, name: GIFTS[itemId] || itemId };
  }

  finish() {
    this.phase = 'done';
    if (this.outcome) return this.outcome;
    const graceTarget = 45 + this.difficulty * 15;
    const success = this.grace >= graceTarget && this.affection >= 34;
    if (success) this.tell(); // won over by the dancing alone, she is still won over
    const info = this.info.slice();
    this.outcome = {
      success,
      grace: Math.round(this.grace),
      affection: Math.round(this.affection),
      bestCombo: this.bestCombo,
      hits: { ...this.hits },
      info, looks: this.looks, courtesy: this.courtesy || 0, duel: this.rival?.duel ? this.rival.name : null, why: success ? null : this.grace < graceTarget ? 'steps' : 'words',
      daughter: this.daughter,
      summary: success
        ? `${this.daughter.name} laughs and lets you keep her hand a moment too long. You are invited to call again.`
        : `${this.daughter.name} smiles politely and is suddenly needed elsewhere.`,
    };
    this.emit('finish', this.outcome);
    return this.outcome;
  }
}

// Romance progression is tracked on world.relations keyed by daughter id.
const NATION_COURTS = new Set(['England', 'France', 'Spain', 'Netherlands']);

export function applyDanceResult(world, daughterId, outcome) {
  const rel = world.relations[daughterId] || (world.relations[daughterId] = { affection: 0, met: false, danced: 0, gifted: [], married: false, info: [] });
  rel.met = true;
  rel.danced += 1; rel.lastDance = world.time?.totalDays ?? null;
  rel.affection = clamp(rel.affection + (outcome.success ? 25 + outcome.affection * 0.25 : 8), 0, 100);
  for (const i of outcome.info) rel.info.push(i);
  if (rel.affection >= 80 && !world.player.marriedTo) {
    rel.marriageReady = true;
  }
  // A ballroom is a small place, and the governor is watching.
  const d = DAUGHTERS.find((q) => q.id === daughterId), nation = d && (homeOfDaughter(world, d.id) || world.ports?.[d.port])?.owner;
  const tongues = Object.entries(world.relations).filter(([id, r]) => id !== daughterId && !r.married && r.affection >= 45);
  outcome.reputation = (outcome.success ? 5 : outcome.grace < 35 ? -3 : 0) + (outcome.courtesy || 0) - (outcome.duel ? 4 : 0); outcome.scandal = [];
  if (world.player.marriedTo && !isWife(world, daughterId) && outcome.success) { outcome.reputation -= 9; outcome.scandal.push('a married captain'); }
  if (outcome.success && !isWife(world, daughterId)) for (const [id, r] of tongues) { r.affection = Math.max(0, r.affection - 9); outcome.scandal.push(DAUGHTERS.find((q) => q.id === id)?.name || id); }
  if (nation && NATION_COURTS.has(nation) && outcome.reputation) world.addReputation?.(nation, outcome.reputation);
  if (outcome.scandal.length && !world.player.marriedTo) world.log?.(`Word reaches ${outcome.scandal.join(' and ')} that you danced with ${d?.name || 'another'}.`, 'romance');
  world.events?.emit?.('romance', { daughterId, affection: rel.affection, success: outcome.success });
  return rel;
}

/** Married to this captain, and not to the one before. */
export const isWife = (world, daughterId) => !!(world.player.marriedTo && world.relations[daughterId]?.married && !world.relations[daughterId].before);
/** What she says to the question, by her nature. */
const ANSWERS = [
  [['Fiery', 'Bold', 'Adventurous', 'Roguish'], '\u201CYes. I was going to give you until midnight and then ask you myself.\u201D'],
  [['Shy', 'Melancholy', 'Loyal', 'Romantic'], 'She does not trust her voice, so she nods. Then she does it again, in case you missed it.'],
  [['Devout', 'Pious', 'Stern', 'Proud', 'Haughty'], '\u201CYou will be on time for church, captain, and sober. For the rest: yes.\u201D'],
  [['Witty', 'Playful', 'Musical', 'Artistic'], '\u201CI had a clever answer ready for this. It has quite gone. Yes.\u201D'],
  [['Practical', 'Clever', 'Bookish'], '\u201CI have thought about it, and written down the reasons against. There were eleven. Yes.\u201D'],
];
export const answerOf = (daughter) => (ANSWERS.find(([k]) => k.includes(daughter?.personality)) || ANSWERS[1])[1];
/** What her father settles on them. */
export const dowryOf = (world, port) => 600 + Math.round(clamp(port?.wealth || 1, 1, 5)) * 400;
const HOME_AGAIN = 4; // days before there is anything new to tell
export const homeDue = (world, daughterId) => { const r = world.relations[daughterId]; return isWife(world, daughterId) && (r.home == null || world.time.totalDays - r.home >= HOME_AGAIN); };
/** An evening at home. She has been listening at her father's door, and has a different kind of news each time. */
export function comeHome(world, daughterId) {
  if (!homeDue(world, daughterId)) return null; const r = world.relations[daughterId]; r.home = world.time.totalDays; r.evenings = (r.evenings || 0) + 1; r.affection = clamp(r.affection + 10, 0, 100);
  return ['villain', 'city', 'treasure'][(r.evenings - 1) % 3];
}
/** The heir begins again. Whoever the old captain married has done with dancing. */
export function forgetCourting(world) {
  for (const [id, r] of Object.entries(world.relations || {})) world.relations[id] = { affection: 0, met: false, danced: 0, gifted: [], married: !!r.married, info: [], ...(r.married ? { before: true } : {}) };
}

export function marryThreshold(world) { return world.modifiers?.marry ? 40 : 70; }

export function canMarry(world, daughterId) {
  const rel = world.relations[daughterId];
  if (!rel) return { ok: false, reason: 'You have not met her' };
  if (world.player.marriedTo) return { ok: false, reason: 'You are already married' };
  if (rel.married) return { ok: false, reason: 'She has done with dancing' };
  const threshold = marryThreshold(world);
  if (rel.affection < threshold) return { ok: false, reason: `She is not yet fond enough (${Math.round(rel.affection)}/${threshold})` };
  return { ok: true };
}

export function marry(world, daughterId) {
  const check = canMarry(world, daughterId);
  if (!check.ok) return check;
  const daughter = DAUGHTERS.find((d) => d.id === daughterId);
  world.player.marriedTo = daughter?.name || 'the governor\u2019s daughter';
  world.relations[daughterId].married = true; world.relations[daughterId].affection = 100;
  const home = homeOfDaughter(world, daughterId) || world.ports?.[daughter?.port], dowry = dowryOf(world, home); world.player.gold += dowry; if (home && NATION_COURTS.has(home.owner)) world.addReputation?.(home.owner, 12);
  world.awardFame(6, 'Married into the colonial gentry');
  world.log(`You married ${world.player.marriedTo}.`, 'romance');
  world.events?.emit?.('married', { daughterId });
  return { ok: true, name: world.player.marriedTo, dowry, home: home?.id, nation: home?.owner, father: home?.governor };
}
