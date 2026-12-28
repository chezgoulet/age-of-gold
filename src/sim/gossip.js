// What people in the street talk about: hand-written lore for the port and the
// trade, mixed with news read straight from the running simulation. Pure logic.
import { deedsHeard } from './deeds.js';
import lore from '../data/lore.json' with { type: 'json' };
import { kinNews } from './kin.js';
import { seaNews } from './chases.js';
import { historyNews } from './history.js';
import { storied, strangers } from './settlements.js';
import { GOODS, NEMESES, PORT_BY_ID, DAUGHTER_BY_ID } from './content.js';
import { priceFor } from './economy.js';
import { ADJECTIVE, ofNation, theNation, TheNation } from './nations.js';

const LABEL = {
  dockworker: 'docker', vendor: 'stallholder', tavern: 'tavern hand', patrician: 'person of quality', courtier: 'courtier', scoundrel: 'rough customer', native: 'islander', refugee: 'refugee',
  pickpocket: 'loiterer', guard: 'sentry', smuggler: 'quiet trader', drunk: 'merry soul', fisher: 'fisher', keeper: 'keeper of the light', salter: 'salt raker', miller: 'mill hand', lookout: 'lookout',
  clerk: 'harbour officer', fishwife: 'fishwife', angler: 'angler', carter: 'carter', rower: 'boatman',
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
    if (a === owner || b === owner) { const foe = a === owner ? b : a; add('war', 3, `War with ${theNation(foe)}, and they've doubled the watch. As if the ${ADJECTIVE[foe] || foe} were hiding in my cabbages.`); add('war', 2, `Every sail on the horizon is ${ofNation(foe)} fleet until it turns out to be fish.`); }
    else add('war', 1, `${TheNation(a)} and ${theNation(b)} are at each other's throats again. Good for prices, bad for sons.`);
  }
  if (port.blockade) add('blockade', 4, 'Nothing in, nothing out. I have eaten more salt cod this month than a cod has.');
  if ((port.unrest || 0) > 0.4) add('unrest', 3, 'There was shouting outside the governor\u2019s house again. I may have been some of it.');
  const h = port.history?.[port.history.length - 1];
  if (h && port.history.length > 1 && world.time.totalDays - h.day < 400) add('conquest', 4, `New flag on the fort. ${TheNation(h.owner)}, this time. The taxes came down the hill before the colours were up.`);
  for (const g of GOODS) {
    const here = priceFor(port, g.id, 'buy'); if (!here) continue;
    for (const p of near(world, port)) {
      const there = priceFor(p, g.id, 'sell');
      if (there > here * 1.55) { add('trade', 1.5, `${g.name} ${/[^s]s$/.test(g.name) ? 'are' : 'is'} dear in ${p.name}, near ${Math.round(there)} a ton, and here ${/[^s]s$/.test(g.name) ? 'they go' : 'it goes'} for ${Math.round(here)}. If I had a ship, Captain...`); break; }
    }
  }
  for (const n of NEMESES) {
    const st = world.nemesisState?.[n.id]; if (!st || st.captured || (st.defeated && !st.atLarge)) continue;
    const e = world.entities?.find((x) => x.alive && x.nemesisId === n.id);
    if (e) add('nemesis', 3, `${n.name} is at sea. A fisherman saw the sails and rowed home without his nets.`);
    else if (st.lastSeen) add('nemesis', 1.2, `They say ${n.name} was seen in ${PORT_BY_ID.get(st.lastSeen)?.name || 'the Main'}. They say it quietly.`);
  }
  out.push(...seaNews(world, port).slice(0, 2), ...historyNews(world, port));
  const rich = world.entities?.find((e) => e.alive && e.kind === 'merchant' && e.valuable && e.goalPort);
  if (rich) add('prize', 1.6, `A fat ${ADJECTIVE[rich.nation] || rich.nation} merchantman is bound for ${PORT_BY_ID.get(rich.goalPort)?.name}. Low in the water, my cousin says.`);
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
  for (const d of deedsHeard(world, port, near(world, port))) {
    const at = d.town?.name || 'the coast';
    if (d.kind === 'repulsed') add('deed', d.here ? 5 : 2.5, d.here ? 'They came up the beach with drums, and went down it without them. My window is still in the street.' : `Somebody tried ${at} from the beach and was thrown back into the sea. They have sent for soldiers.`);
    if (d.kind === 'gaol') add('deed', d.here ? 5 : 2.5, d.here ? 'The gaol door was open this morning, and the turnkey asleep with a lump on his head. He says there were twenty of them.' : `They have lost a prisoner at ${at}. Walked out by night, like a guest leaving supper.`);
    if (d.kind === 'broken' && d.here) add('deed', 3, 'The governor gave a captain his trust and a paper with a ribbon on it. He has neither back.');
    if (d.kind === 'kept' && d.here) add('deed', 2, 'There is a captain who does what was agreed, for the price that was agreed. The governor tells everyone, as if he had invented it.');
    if (d.kind === 'wreck') add('deed', d.here ? 4 : 2, d.here ? (d.name ? `That is what ${d.name} left of a good ship. They were bailing her with hats when she came in.` : 'The sea gave back most of a ship not long ago. The captain walked up from the quay and asked what day it was.') : `They towed a wreck into ${at}, captain and all. The captain has bought another hat, and means to go on.`);
    if (d.kind === 'escaped') add('deed', d.here ? 5 : 2.5, d.here ? `${d.name} came in with shot in her side and her master shouting before the anchor was down. They have doubled the watch on the quay.` : `${d.name} was fired on and got clean away to ${at}. Her master is dining on it nightly.`);
    if (d.kind === 'ran') add('deed', d.here ? 4 : 2, `The crew of ${d.name} say a certain captain has a very handsome stern. They saw nothing else of him.`);
    if (d.kind === 'hoard') add('deed', d.here ? 4 : 2, d.here ? 'A hole on the beach as deep as a grave, and nothing in it. Half the town has bought a spade.' : `Somebody has dug up a fortune near ${at}. My brother has gone to look for the rest of it.`);
    if (d.kind === 'city') add('deed', d.here ? 6 : 3, d.here ? `${d.name}! So it was there all along. Every bed in town is taken by men with maps.` : `They say ${d.name} is found, inland of ${at}, and that the finder came out alive.`);
  }
  if (rep < -25) add('player', 3, `You've a nerve, walking about under ${owner}'s guns.`);
  else if (rep > 40) add('player', 2, 'Captain! Your money\u2019s no good here. I say that, but do leave some.');
  if (port.governor && port.type === 'port') add('governor', 0.8, `${port.governor.replace(/^Governor /, 'Old ')} walks the wall at dusk and counts the ships. Counts them twice, if he's worried.`);
  for (const t of world.player?.family ? kinNews(world, port.id) : []) add('daughter', 3, t);
  const d = DAUGHTER_BY_ID.get(port.daughterId);
  if (d) add('daughter', 0.8, `${d.name} at the governor's house has turned down three captains and a bishop's nephew.`);
  return out;
}

export function townLine(world, port, role, rng) {
  const r = rng.next(), local = (storied(world, port) && lore.ports[port.id]) || [], trade = lore.trades[role] || lore.trades.sailor;
  if (r < 0.36 && role !== 'child') {
    const news = townNews(world, port), total = news.reduce((s, n) => s + n.weight, 0); let x = rng.next() * total;
    for (const n of news) { x -= n.weight; if (x <= 0) return n.text; }
  }
  if (r < 0.66 && local.length && role !== 'child') return pick(rng, local);
  return pick(rng, trade);
}

const REPLY = {
  sea: ['And the crew? Did anybody ask about the crew?', 'I told my brother: go into bread. Nobody boards a bakery.', 'That is somebody\u2019s winter, gone over the side.'],
  war: ['And who sold them the powder? We did.', 'My sister\u2019s boy enlisted. I told him boots don\u2019t stop bullets.'], blockade: ['Then marry the cod.', 'It\u2019ll break. They always run out of water first.'],
  unrest: ['Lower your voice. Walls have cousins.', 'You throw like a clerk.'], conquest: ['A tax is a tax. I only learn a new word for it.', 'I kept the old flag. It\u2019ll be back.'],
  trade: ['If you had a ship you\u2019d have sunk it.', 'And freight? And pirates? And worms?'], nemesis: ['Then talk about something else.', 'Somebody ought to put a rope to that one.'],
  history: ['They said that last year.', 'And who told you? The parrot?', 'It is a long way off. So was the last one.'], prize: ['Your cousin also saw a mermaid.', 'You didn\u2019t hear that from us, mind.'], weather: ['My knee knew yesterday.', 'You said that last week.'], player: ['Shh! They\u2019re looking.', 'Shorter than the song says.'],
  deed: ['Twenty? It was one captain and a lantern.', 'I heard it from a man who was there. He was running, but he was there.', 'And who will pay for it? We will.'],
  governor: ['He counts better than he rules.', 'I\u2019d count too, with that garrison.'], daughter: ['Sensible girl.', 'I heard it was four.'], lore: ['You tell that one every week.', 'My father told it better.', 'And I suppose you were there.', 'God\u2019s truth. I saw it myself, near enough.'],
};
export const REPLIES = Object.keys(REPLY);
/** A short exchange to overhear: lines alternate between two speakers. */
export function townTalk(world, port, rng) {
  const news = townNews(world, port), local = (storied(world, port) && lore.ports[port.id]) || [];
  if (news.length && (rng.next() < 0.6 || !local.length)) {
    const total = news.reduce((s, n) => s + n.weight, 0); let x = rng.next() * total, n = news[0];
    for (const c of news) { x -= c.weight; if (x <= 0) { n = c; break; } }
    return [n.text, pick(rng, REPLY[n.topic] || REPLY.lore)];
  }
  return local.length ? [pick(rng, local), pick(rng, REPLY.lore)] : ['A quiet day.', 'Don\u2019t say that. You\u2019ll wake it.'];
}
export const warning = (rng, role) => pick(rng, role === 'guard' || role === 'soldier' ? ['Steel away, Captain!', 'Drop that point or lose the hand!'] : ['Blade! Mind the blade!', 'Lord preserve us!', 'Not in the street!']);

/** What the harbour officer has to tell a captain just off the boat: who is asking, then the most useful true thing about ship, hold or port. */
export function harbourHail(world, port, village = false) {
  const s = world.ship, owner = port.owner || port.nation, name = world.player?.name || 'Captain', out = [], folk = strangers(port);
  if (folk) return [{ hunters: 'Put the pistol up, we only shoot what we can smoke. Beef for powder, hides for cloth.', castaways: 'A ship! Is it a ship? It has been three before now, and they were all clouds.', cimarrons: 'Stand where you are. You are not Spanish? Say something in Spanish. Good, that was terrible. Come up.', smugglers: 'You never saw us, we never saw you, and the cocoa is thirty under the price at Cartagena.', soldiers: 'Are you the relief? No. They are never the relief.' }[folk] || 'What ship?'];
  out.push(village ? `You are the captain of the ${s.name}. The children saw your sails before the lookout did.` : `Captain ${name}, of the ${s.name}. Welcome to ${port.name}. I have you down in the book.`);
  const flag = world.player?.nation, war = (world.politics?.wars || []).some(([a, b]) => (a === owner && b === flag) || (b === owner && a === flag));
  const say = (weight, text) => out.push({ weight, text });
  if (s.hull / s.hullMax < 0.65) say(9, village ? 'Your ship drinks the sea. Our carvers know wood, but not that much wood.' : 'She\u2019s making water, sir. Have the shipwright look at that hull before you look at a tavern.');
  if (s.crew / s.crewMax < 0.35) say(7, village ? 'So few hands for so big a boat.' : 'You\u2019re short of hands. The tavern\u2019s where they are, those that can still stand.');
  if (port.blockade) say(8, 'How you got through the blockade I won\u2019t ask. I\u2019ll write down that it was foggy.');
  if (war) say(6, `Your colours and ours are at war. I collect dues, not prisoners, but the garrison can read a flag as well as I can.`);
  let best = null; for (const g of GOODS) { const have = s.cargo?.[g.id] || 0; if (!(have > 0)) continue; const here = priceFor(port, g.id, 'sell'), around = near(world, port).map((p) => priceFor(p, g.id, 'sell')).filter(Boolean), mean = around.reduce((a, b) => a + b, 0) / (around.length || 1), k = here / (mean || 1); if (!best || k > best.k) best = { g, k, here }; }
  if (best?.k > 1.12) say(5, `Is that ${best.g.name.toLowerCase()} in your hold? They\u2019re paying ${Math.round(best.here)} a ton here, and that\u2019s better than most.`);
  else if (best?.k < 0.85) say(4, `I\u2019d keep the ${best.g.name.toLowerCase()} aboard. They\u2019ve more than they want of it here.`);
  if (!out.slice(1).length) { let dear = null; for (const g of GOODS) { const here = priceFor(port, g.id, 'sell'), around = near(world, port).map((p) => priceFor(p, g.id, 'sell')).filter(Boolean), k = here / (around.reduce((a, b) => a + b, 0) / (around.length || 1) || 1); if (here && (!dear || k > dear.k)) dear = { g, k, here }; } if (dear) say(1, `Next time, bring ${dear.g.name.toLowerCase()}. It\u2019s fetching ${Math.round(dear.here)} a ton.`); }
  return [out[0], ...out.slice(1).sort((a, b) => b.weight - a.weight).slice(0, 2).map((e) => e.text)];
}
