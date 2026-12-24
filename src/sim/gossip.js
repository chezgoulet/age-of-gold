// What people in the street talk about: hand-written lore for the port and the
// trade, mixed with news read straight from the running simulation. Pure logic.
import lore from '../data/lore.json' with { type: 'json' };
import { kinNews } from './kin.js';
import { GOODS, NEMESES, PORT_BY_ID, DAUGHTER_BY_ID } from './content.js';
import { priceFor } from './economy.js';

const LABEL = {
  dockworker: 'docker', vendor: 'stallholder', tavern: 'tavern hand', patrician: 'person of quality', courtier: 'courtier', scoundrel: 'rough customer', native: 'islander', refugee: 'refugee',
  pickpocket: 'loiterer', guard: 'sentry', smuggler: 'quiet trader', drunk: 'merry soul', fisher: 'fisher', keeper: 'keeper of the light', salter: 'salt raker', miller: 'mill hand', lookout: 'lookout',
};
export const tradeLabel = (role) => LABEL[role] || role;

export function townName(nation, female, n) {
  const [f, m, s] = lore.names[nation] || lore.names.England, first = female ? f : m;
  return `${first[n % first.length]} ${s[Math.floor(n / 7) % s.length]}`.trim();
}

const pick = (rng, l) => l[Math.floor(rng.next() * l.length)];
const near = (world, port) => Object.values(world.ports).filter((p) => p.id !== port.id)
  .map((p) => ({ p, d: Math.hypot(p.coords.x - port.coords.x, p.coords.z - port.coords.z) })).sort((a, b) => a.d - b.d).slice(0, 14).map((e) => e.p);

/** Everything newsworthy right now, as {topic, text, weight}. */
export function townNews(world, port) {
  const out = [], add = (topic, weight, text) => out.push({ topic, weight, text }), owner = port.owner || port.nation, w = world.weather;
  for (const [a, b] of world.politics?.wars || []) {
    if (a === owner || b === owner) { const foe = a === owner ? b : a; add('war', 3, `War with ${foe}, and they've doubled the watch. As if ${foe} were hiding in my cabbages.`); add('war', 2, `Every sail on the horizon is a ${foe} fleet until it turns out to be fish.`); }
    else add('war', 1, `${a} and ${b} are at each other's throats again. Good for prices, bad for sons.`);
  }
  if (port.blockade) add('blockade', 4, 'Nothing in, nothing out. I have eaten more salt cod this month than a cod has.');
  if ((port.unrest || 0) > 0.4) add('unrest', 3, 'There was shouting outside the governor\u2019s house again. I may have been some of it.');
  const h = port.history?.[port.history.length - 1];
  if (h && port.history.length > 1 && world.time.totalDays - h.day < 400) add('conquest', 4, `New flag on the fort. ${h.owner}, this time. The taxes came down the hill before the colours were up.`);
  for (const g of GOODS) {
    const here = priceFor(port, g.id, 'buy'); if (!here) continue;
    for (const p of near(world, port)) {
      const there = priceFor(p, g.id, 'sell');
      if (there > here * 1.55) { add('trade', 1.5, `${g.name} is dear in ${p.name}, near ${Math.round(there)} a ton, and here it goes for ${Math.round(here)}. If I had a ship, Captain...`); break; }
    }
  }
  for (const n of NEMESES) {
    const st = world.nemesisState?.[n.id]; if (!st || st.captured || (st.defeated && !st.atLarge)) continue;
    const e = world.entities?.find((x) => x.alive && x.nemesisId === n.id);
    if (e) add('nemesis', 3, `${n.name} is at sea. A fisherman saw the sails and rowed home without his nets.`);
    else if (st.lastSeen) add('nemesis', 1.2, `They say ${n.name} was seen in ${PORT_BY_ID.get(st.lastSeen)?.name || 'the Main'}. They say it quietly.`);
  }
  const rich = world.entities?.find((e) => e.alive && e.kind === 'merchant' && e.valuable && e.goalPort);
  if (rich) add('prize', 1.6, `A fat ${rich.nation} merchantman is bound for ${PORT_BY_ID.get(rich.goalPort)?.name}. Low in the water, my cousin says.`);
  const blow = w.hurricane;
  if (blow) add('weather', 5, `${blow.name}, they're calling it. The pelicans went inland on Tuesday and they are not stupid birds.`);
  if (port.stormDay != null && world.time.totalDays - port.stormDay < 60) add('weather', 4, 'We found the church bell in a mango tree. The rest of the church is still travelling.');
  const POLICY = { relief: 'The governor opened the granary. Bread at last, and only half of it weevils.', rebuild: 'There\u2019s coin for anyone who can hold a hammer. I can hold one. I didn\u2019t say more.', fortify: 'New guns on the wall. They point at the sea, mostly.', levy: 'The drum\u2019s been round. My lad hid in the oven.', patrol: 'They\u2019ve sent a warship after the pirates. The pirates sent their regards.', privateers: 'There\u2019s a bounty on enemy sails, Captain. Paid in silver, eventually.', warrant: 'There\u2019s a paper on the customs house door with your nose on it. It flatters you.', tax: 'Harbour dues are up again. The harbour looks the same.', easeTax: 'Dues are down! Somebody must have frightened him.', festival: 'Fiddlers and roast pig, by order of the governor. I have never obeyed faster.' };
  if (POLICY[port.policy]) add('governor', 2.4, POLICY[port.policy]);
  if (w.storm > 0.4) add('weather', 4, 'Get indoors! That sky means it.');
  else if (w.rain > 0.3) add('weather', 2, 'Rain at last. The cistern was down to frogs.');
  else if (w.season === 'hurricane' || w.season === 'wet') add('weather', 1.2, 'It\u2019s the season for it. When the birds go quiet, find a stone house.');
  const fame = world.player?.fame || 0, rep = world.reputation?.(owner) || 0;
  if (fame > 60) add('player', 3, `That's ${world.player.name}. The ${world.player.name}. Don't stare. Well, stare a little.`);
  else if (fame > 15) add('player', 2, `Aren't you Captain ${world.player.name}? There's a song about you. It isn't finished, and it isn't kind.`);
  if (rep < -25) add('player', 3, `You've a nerve, walking about under ${owner}'s guns.`);
  else if (rep > 40) add('player', 2, 'Captain! Your money\u2019s no good here. I say that, but do leave some.');
  if (port.governor) add('governor', 0.8, `${port.governor.replace(/^Governor /, 'Old ')} walks the wall at dusk and counts the ships. Counts them twice, if he's worried.`);
  for (const t of world.player?.family ? kinNews(world, port.id) : []) add('daughter', 3, t);
  const d = DAUGHTER_BY_ID.get(port.daughterId);
  if (d) add('daughter', 0.8, `${d.name} at the governor's house has turned down three captains and a bishop's nephew.`);
  return out;
}

export function townLine(world, port, role, rng) {
  const r = rng.next(), local = lore.ports[port.id] || [], trade = lore.trades[role] || lore.trades.sailor;
  if (r < 0.36 && role !== 'child') {
    const news = townNews(world, port), total = news.reduce((s, n) => s + n.weight, 0); let x = rng.next() * total;
    for (const n of news) { x -= n.weight; if (x <= 0) return n.text; }
  }
  if (r < 0.66 && local.length && role !== 'child') return pick(rng, local);
  return pick(rng, trade);
}

const REPLY = {
  war: ['And who sold them the powder? We did.', 'My sister\u2019s boy enlisted. I told him boots don\u2019t stop bullets.'], blockade: ['Then marry the cod.', 'It\u2019ll break. They always run out of water first.'],
  unrest: ['Lower your voice. Walls have cousins.', 'You throw like a clerk.'], conquest: ['A tax is a tax. I only learn a new word for it.', 'I kept the old flag. It\u2019ll be back.'],
  trade: ['If you had a ship you\u2019d have sunk it.', 'And freight? And pirates? And worms?'], nemesis: ['Then talk about something else.', 'Somebody ought to put a rope to that one.'],
  prize: ['Your cousin also saw a mermaid.', 'You didn\u2019t hear that from us, mind.'], weather: ['My knee knew yesterday.', 'You said that last week.'], player: ['Shh! They\u2019re looking.', 'Shorter than the song says.'],
  governor: ['He counts better than he rules.', 'I\u2019d count too, with that garrison.'], daughter: ['Sensible girl.', 'I heard it was four.'], lore: ['You tell that one every week.', 'My father told it better.', 'And I suppose you were there.', 'God\u2019s truth. I saw it myself, near enough.'],
};
/** A short exchange to overhear: lines alternate between two speakers. */
export function townTalk(world, port, rng) {
  const news = townNews(world, port), local = lore.ports[port.id] || [];
  if (news.length && (rng.next() < 0.6 || !local.length)) {
    const total = news.reduce((s, n) => s + n.weight, 0); let x = rng.next() * total, n = news[0];
    for (const c of news) { x -= c.weight; if (x <= 0) { n = c; break; } }
    return [n.text, pick(rng, REPLY[n.topic])];
  }
  return local.length ? [pick(rng, local), pick(rng, REPLY.lore)] : ['A quiet day.', 'Don\u2019t say that. You\u2019ll wake it.'];
}
export const warning = (rng, role) => pick(rng, role === 'guard' || role === 'soldier' ? ['Steel away, Captain!', 'Drop that point or lose the hand!'] : ['Blade! Mind the blade!', 'Lord preserve us!', 'Not in the street!']);
