// A customs boarding. The officer is somebody, and the captain has to read him:
// whether he can be bought, how sharp he is, and what it says on the false papers.
import { clamp } from '../core/rng.js';
import { GOOD_BY_ID } from './content.js';
import { contrabandAt } from './economy.js';

/** What a man looks like when he comes over the side, and what he is. `take`: 0 never, 1 a small sum, 2 only a handsome one. */
export const OFFICERS = [
  { take: 1, sharp: 0, kind: { kind: 'vendor', female: false }, look: ['His cuffs are turned, his boots have been resoled in canvas, and he looks at your lunch before he looks at your hatches.', 'He has six children on the quay, he tells you, before anybody has asked. His clerk studies the horizon.'] },
  { take: 1, sharp: 1, kind: { kind: 'merchant', female: false }, look: ['There is a new watch on an old coat, and he consults it whenever anybody says the word duty.', 'He shakes your hand for longer than he needs to, and seems to be weighing it.'] },
  { take: 2, sharp: 1, kind: { kind: 'governor', female: false }, look: ['He wears lace to a customs boarding, and flicks a crumb from it as if it were a small sum of money.', 'Two servants hand him up the side. One carries his gloves. He remarks that people are always so modest in what they offer.'] },
  { take: 0, sharp: 1, kind: { kind: 'merchant', female: false }, look: ['He wipes his feet. He carries his own pencil, sharpened at both ends, and thanks the man who took his line.', 'He refuses a glass, then a chair, and stands reading your manifest with his lips moving, twice.'] },
  { take: 0, sharp: 0, kind: { kind: 'guard', female: false }, look: ['He is about nineteen, in a coat made for somebody older, and he has the regulations open at the first page.', 'He crosses himself on the gangway, calls you sir, and blushes at your figurehead.'] },
];
const SHIPS = ['Prudence', 'Good Intent', 'Three Sisters', 'Charity', 'Hopewell', 'Constant Anne'], MASTERS = ['Penhallow', 'Goodacre', 'Van Loon', 'Whitlock', 'Marchetti', 'Sallow'], LADEN = ['salt cod', 'roof tiles', 'church candles', 'barrel staves', 'onions', 'mill stones'];

export function customsStop(world, port) {
  const law = contrabandAt(port); if (!law.size) return null;
  const goods = Object.entries(world.ship?.cargo || {}).filter(([id, n]) => law.has(id) && n > 0).map(([id, qty]) => ({ id, qty, name: GOOD_BY_ID.get(id)?.name || id, value: Math.round(qty * (port.market[id]?.price || GOOD_BY_ID.get(id)?.base || 10)) }));
  if (!goods.length) return null;
  const risk = clamp(0.35 + goods.length * 0.08 + (port.suspicion || 0) * 0.3 + (port.policy === 'warrant' ? 0.4 : 0), 0, 0.95);
  if (world.rng.next() >= risk) return null;
  const r = world.rng, value = goods.reduce((s, g) => s + g.value, 0), man = OFFICERS[Math.min(OFFICERS.length - 1, Math.floor(r.next() * OFFICERS.length))], ease = 1 - (world.modifiers?.bribe || 0);
  return { goods, value, duty: Math.max(40, Math.round(value * 0.35)), small: Math.max(30, Math.round(value * 0.1 * ease)), handsome: Math.max(90, Math.round(value * 0.24 * ease)), take: man.take, kind: man.kind, sharp: man.sharp || (port.suspicion || 0) > 0.6 ? 1 : 0, look: man.look[Math.floor(r.next() * man.look.length)], papers: falsePapers(world, port) };
}

/** A forged manifest, and what he will ask about it. */
export function falsePapers(world, port) {
  const r = world.rng, from = Object.values(world.ports).filter((p) => p.type === 'port' && p.id !== port.id), three = (list) => { const l = [...list], out = []; while (out.length < 3) out.push(l.splice(Math.min(l.length - 1, Math.floor(r.next() * l.length)), 1)[0]); return out; };
  const ship = three(SHIPS), master = three(MASTERS), load = three(LADEN), at = three(from.map((p) => p.name)), d = 5 + Math.floor(r.next() * 14), days = [d, d + 3 + Math.floor(r.next() * 4), Math.max(2, d - 3)], tons = 20 + Math.floor(r.next() * 30);
  const q = [['What ship?', ship], ['And who is her master?', master], ['Last port?', at], ['How many days out?', days.map((n) => `${n} days`)], ['Laden with what?', load]], ask = [];
  for (const [text, a] of three(q)) { const opts = three(a); ask.push({ text, options: opts, right: opts.indexOf(a[0]) }); }
  return { text: `The \u201C${ship[0]}\u201D, ${master[0]} master, ${days[0]} days out of ${at[0]}, with ${tons} tons of ${load[0]}.`, ask };
}
/** How many wrong answers he will swallow. */
export const slack = (stop) => (stop.sharp ? 0 : 1);

export function customsChoice(world, port, stop, choice, wrong = 0) {
  const p = world.player, seize = () => { for (const g of stop.goods) delete world.ship.cargo[g.id]; }, heat = (n) => { port.suspicion = clamp((port.suspicion || 0) + n, 0, 1.5); };
  const pay = (n) => { const x = Math.min(p.gold, n); p.gold -= x; port.treasury = (port.treasury || 0) + x; return x; };
  if (choice === 'declare') {
    if (p.gold < stop.duty) { seize(); return { ok: false, text: 'You cannot meet the duty. The cargo goes ashore under guard, and you keep your neck.' }; }
    pay(stop.duty); return { ok: true, text: `Duty paid: ${stop.duty} gold. The officer stamps your papers and wishes you good trading.` };
  }
  if (choice === 'small' || choice === 'handsome') {
    const sum = stop[choice]; if (p.gold < sum) return { ok: false, again: true, text: 'You have not got it to give.' };
    if (stop.take === 1 || (stop.take === 2 && choice === 'handsome')) { p.gold -= sum; return { ok: true, text: `${sum} gold changes hands in a hymn book. He finds nothing but ballast.` }; }
    if (stop.take === 2) return { ok: false, again: true, text: 'He looks at the purse as if you had offered him a fish. \u201CFor the poor, I suppose? How charitable. Now, as to your hatches.\u201D' };
    pay(sum); seize(); heat(0.3); world.addReputation?.(port.owner, -10);
    return { ok: false, text: 'He writes down the sum, and the hour. The coin is evidence now, the cargo is seized, and your name goes in the book.' };
  }
  if (choice === 'papers') {
    if (wrong <= slack(stop)) { heat(0.05); world.player.stats.papersPassed = (world.player.stats.papersPassed || 0) + 1; return { ok: true, text: wrong ? 'He frowns at one of your answers, and lets it go. The papers come back with a stamp on them.' : 'Every word as it is written. He stamps the papers and apologises for the trouble.' }; }
    const fine = pay(Math.round(stop.value * 0.4) + 100); seize(); heat(0.35); world.addReputation?.(port.owner, -8);
    return { ok: false, text: `\u201CThat is not what it says here, Captain.\u201D They have the hatches off in a minute. The cargo is seized and you are fined ${fine} gold.` };
  }
  heat(0.25); world.addReputation?.(port.owner, -4);
  return { ok: false, leave: true, text: 'You decline the honour. The boats are up and the anchor is home before the whistle blows.' };
}
