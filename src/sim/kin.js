// The people Montalban took. None of them is freed by a banner: each has to be
// found, and each comes home by a different road. The mother is kept in a great
// house and can be bought out or stolen by night; the brother is in a gaol under
// another man's name; the sister got away by herself and leaves riddles behind
// her; the father is behind the Marquis's walls, and those have to be stormed or
// opened with his ring. A beaten villain gives up what he knew, not the prisoner.
import { hashString } from '../core/rng.js';
import { FAMILY, NEMESES, PORTS, PORT_BY_ID } from './content.js';
import { portPosition } from './geography.js';
import { WORLD } from './config.js';

export const KIN_IDS = ['mother', 'brother', 'sister', 'father'];
export const KIN = {
  mother: { name: 'Doña Elvira', look: { kind: 'courtier', female: true }, pool: ['caracas', 'coro', 'cumana', 'puerto_cabello', 'santa_marta', 'maracaibo'], room: 'governor', price: 2500, boon: { spoilage: 0.2, food: 0.1 }, gives: 'She takes the stores in hand. Provisions last longer and less of them rots.' },
  brother: { name: 'Diego', look: { kind: 'sailor', female: false }, pool: ['nevis', 'port_royale', 'montserrat', 'santiago', 'st_kitts', 'san_juan'], room: 'prison', price: 1200, boon: { crewFight: 0.1, parry: 0.05 }, gives: 'He fights beside you. Boarding parties hit harder, and he has been drilling your parry.' },
  sister: { name: 'Lucia', look: { kind: 'tavern', female: true }, pool: ['mission_san_luis', 'mission_santa_cruz', 'mission_san_miguel', 'mission_san_xavier'], room: 'governor', price: 0, boon: { treasure: 0.15, charm: 1 }, gives: 'She reads old maps as other people read faces. Hoards and ruins yield more.' },
  father: { name: 'Don Álvaro', look: { kind: 'governor', female: false }, pool: ['gibraltar', 'villa_hermosa', 'nombre_de_dios', 'santa_catalina', 'rio_de_la_hacha', 'trinidad'], room: 'governor', price: 5000, boon: { windward: 0.08, haggle: 0.08 }, gives: 'He knows the stars and the price of silver. You point higher, and trade better.' },
};
const foe = (id) => NEMESES.find((n) => n.family === id);
export const kinDesc = (id) => FAMILY.find((f) => f.id === id)?.desc || '';
const seeded = (world, id, list) => list[hashString(`${world.seed}:kin:${id}`) % list.length];

/** Where this one is, the same for the whole of a career. The game knows; the captain may not. */
export const kinPlace = (world, id) => world.flags?.kin?.[id] || seeded(world, id, KIN[id].pool);
/** Settled once, when the career begins, among the places that have the room for it that year: a gaol, a great house, a mission. */
export function placeKin(world) {
  world.flags.kin = {}; for (const id of KIN_IDS) { const type = id === 'sister' ? 'mission' : 'port', l = KIN[id].pool.filter((p) => world.ports[p]?.type === type); world.flags.kin[id] = seeded(world, id, l.length ? l : Object.values(world.ports).filter((p) => p.type === type).map((p) => p.id)); }
}
const st = (world, id) => world.player.family[id];
export const isHome = (world, id) => !!st(world, id)?.rescued;
export const kinKnown = (world, id) => !!st(world, id)?.known;
const lost = (world) => KIN_IDS.filter((id) => !isHome(world, id));

// ---- Lucia's letters ----
export const RIDDLES = {
  bermuda: 'White roofs that drink the rain, and reefs that have eaten better ships than yours.',
  nevis: 'A green cone with its head in a cloud and its feet in the cane. Gentlemen sit in hot water here and call it medicine.',
  montserrat: 'The English here is spoken in Irish, and the goat has a better war record than the garrison.',
  barbados: 'Go to windward until there is no more windward to go to. They boiled a whole forest to make sugar.',
  eleuthera: 'A thin green ribbon somebody dropped on the sea. A sermon was once read here in the dark.',
  martinique: 'Paris, if Paris had lizards. Everybody has a balcony, and nobody has change.',
  guadeloupe: 'A butterfly that never flies. One wing is cane, and the other is coffee.',
  curacao: 'The gables go up like stairs, and the houses wear yellow and blue as if by order.',
  st_eustatius: 'A rock with a warehouse on it. If you cannot buy it here, it has not been stolen yet.',
  st_martin: 'One island, two flags, and nobody can find the border after dinner.',
  florida_keys: 'Wreckers\u2019 fires, mangroves, and a bell that rings under the water on still nights.',
  petit_goave: 'A town that smuggles before breakfast. There is no priest worth the name, so ask whoever has the best chair.',
  ile_a_vache: 'An island named for a cow, with a council of thieves on it. There is no priest. Ask the thieves. They are very careful with letters.',
  santiago: 'They dig copper out of the hill and make it into bells and cannon, and cannot always tell which.',
  san_juan: 'A fort like a loaf of bread, with a green hat of fig trees. The sentries sing flat.',
  sierra_village: 'High up, where they grow the best smoke in the islands and still use the old names. No priest here. Ask the cacique, and drink what you are given.',
  mosquito_village: 'They know every reef by its first name, and trust nobody who wears a ruff. No priest here. Ask the cacique.',
  darien_village: 'At the end of a river the colour of tea. They have gold and think it is funny that you want it. No priest here. Ask the cacique.',
  margarita: 'Boys with stones tied to their feet go down for the Queen\u2019s earrings. I could not look for long.',
  mission_san_luis: 'Oranges among the pines. I am learning to be quiet. You would not know me.',
  mission_santa_cruz: 'A white church and a school. I teach Latin to Maya children, and they teach me better things.',
  mission_san_miguel: 'More cows than Christians, and the far edge of the map to look at. Come west, and hold your nose.',
  mission_san_xavier: 'After this church there are no more churches. Only trees, and nobody who asks my name.',
};
const FIRST = ['bermuda', 'nevis', 'montserrat', 'barbados', 'eleuthera'], SECOND = ['martinique', 'guadeloupe', 'curacao', 'st_eustatius', 'st_martin', 'florida_keys'];
const EARLY = [['petit_goave', 'ile_a_vache', 'sierra_village', 'santiago', 'san_juan'], ['mosquito_village', 'darien_village', 'margarita']]; // before there were colonies to hide in
const keeps = (world, id) => { const p = world.ports[id]; return !!p && (p.type === 'port' || p.type === 'haven' || p.stage === 'native'); };
/** The next stop: one of these that would not shoot at you. */
function stop(world, list, key) {
  const old = list === FIRST ? EARLY[0] : EARLY[1], got = list.filter((id) => world.ports[id]?.type === 'port'), open = (l) => l.filter((id) => !world.unwelcome?.(world.ports[id])); if (!got.length || !open(got).length) { const more = old.filter((id) => keeps(world, id)); list = open(more).length ? open(more) : got.length ? got : more; } else list = got;
  const s = hashString(`${world.seed}:${key}`), turn = list.map((_, i) => list[(i + s) % list.length]); return turn.find((id) => !world.unwelcome?.(world.ports[id])) || turn[0];
}
/** Every letter she has left you so far. */
export const letters = (world) => st(world, 'sister').letters || [];
const letterAt = (world) => letters(world).at(-1) || null;
function writeLetter(world) {
  const L = (st(world, 'sister').letters ||= []), at = L.length === 0 ? stop(world, FIRST, 'letter1') : L.length === 1 ? stop(world, SECOND, 'letter2') : kinPlace(world, 'sister');
  L.push(at); return RIDDLES[at];
}

// ---- Asking after them ----
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const between = (a, b) => { const p = portPosition(PORT_BY_ID.get(a)), q = portPosition(PORT_BY_ID.get(b)), dx = q.x - p.x, dz = q.z - p.z; return { d: Math.hypot(dx, dz) / WORLD.xMax, a: Math.atan2(dx, dz) }; };
/** What somebody in this town heard, as a line drawn from it: true to within a few degrees, and never told as more than that. */
export function bearing(world, id, from) {
  const b = between(from, kinPlace(world, id)), off = (hashString(`${world.seed}:${id}:${from}`) % 100 / 100 - 0.5) * 0.2;
  return { port: from, a: b.a + off, reach: b.d < 0.12 ? 0 : b.d < 0.3 ? 1 : 2 };
}
const ASKED = {
  mother: ['a Spanish lady who corrects other people\u2019s sums', 'Raymondo\u2019s housekeeper of accounts, who is nobody\u2019s housekeeper'],
  brother: ['a young man who won a turnkey\u2019s boots at cards', 'a prisoner entered in the book as \u201CJohn Smith\u201D, who swears in Castilian'],
};
/** Is there anything left to hear in this tavern? */
export function canAsk(world, portId) {
  const p = PORT_BY_ID.get(portId); if (!p || !lost(world).length) return false;
  return !isHome(world, 'sister') && !letters(world).length && !kinKnown(world, 'sister') || ['mother', 'brother'].some((id) => !isHome(world, id) && !kinKnown(world, id) && !(st(world, id).notes || []).includes(portId));
}
export const ROUND = 15; // what the drinks cost
export function askAfter(world, portId) {
  if (!canAsk(world, portId)) return { ok: false, reason: 'Nobody here has anything new to tell you.' };
  if (world.player.gold < ROUND) return { ok: false, reason: `A round costs ${ROUND} gold.` };
  world.player.gold -= ROUND;
  if (!isHome(world, 'sister') && !kinKnown(world, 'sister') && !letters(world).length) {
    const riddle = writeLetter(world); world.log?.('A letter from Lucia. She is alive, and she is showing off.', 'story');
    return { ok: true, id: 'sister', text: `The keeper wipes his hands and brings a letter from under the till. It has been here a year. \u201CDear slow one, I climbed out of Mendoza\u2019s laundry window. I cannot write where I am going, for he reads. Ask the priest there for a letter left for a card cheat. ${riddle} Your sister, L.\u201D` };
  }
  const id = ['mother', 'brother'].filter((k) => !isHome(world, k) && !kinKnown(world, k) && !(st(world, k).notes || []).includes(portId)).sort((a, b) => (st(world, a).notes?.length || 0) - (st(world, b).notes?.length || 0))[0], me = st(world, id), place = PORT_BY_ID.get(kinPlace(world, id));
  (me.notes ||= []).push(portId); const said = ASKED[id][me.notes.length % 2], b = bearing(world, id, portId), here = place.id === portId;
  if (here || between(portId, place.id).d < 0.05 || me.notes.length >= 4) {
    me.known = true; world.log?.(`${KIN[id].name} is in ${place.name}.`, 'story');
    return { ok: true, id, known: true, text: here ? `The talk stops. Then somebody says it: ${said}? ${id === 'mother' ? 'Up at the governor\u2019s house, and has been for years.' : 'In the gaol, not two streets from where you are sitting.'}` : `A carter knows for certain. He has seen ${said} with his own eyes, in ${place.name}.` };
  }
  const p = POINTS[Math.round(b.a / (Math.PI / 4) + 8) % 8], far = ['not many days from here', 'a good week\u2019s sail', 'a very long way off'][b.reach];
  return { ok: true, id, text: `A sailor has heard of ${said}. It was to the ${p}, he thinks, and ${far}. You prick the line on your chart. Another town might cross it.` };
}

// ---- Bringing them home ----
/** What can be done about them in this room of this town. */
export function kinRows(world, port, room) {
  const out = [], P = (id) => !isHome(world, id) && kinPlace(world, id) === port.id, cut = 1 - Math.min(0.4, world.modifiers?.haggle || 0), fee = (id) => Math.round(KIN[id].price * cut / 50) * 50;
  if (room === 'tavern' && canAsk(world, port.id)) out.push({ id: 'ask', ask: 'Buy a round, and ask after your family', note: 'Somebody has always seen something.', cost: ROUND });
  if (room === 'governor' && P('mother')) { const free = st(world, 'mother').token; out.push({ id: 'mother', ask: free ? 'Lay the Baron\u2019s letter on the desk, and ask for Doña Elvira' : 'Make an offer for the lady who keeps the accounts', note: free ? 'The Baron is not in a position to object.' : 'She has not looked up from the ledger. She has stopped writing.', cost: free ? 0 : fee('mother') }); }
  if (room === 'prison' && P('brother')) { const free = st(world, 'brother').token; out.push({ id: 'brother', ask: free ? 'Try Black Harrow\u2019s key in the third door' : 'Pay to have \u201CJohn Smith\u201D struck out of the book', note: free ? 'The jailer finds something to look at in the yard.' : 'He is singing. You know the song. You know the mistakes in it.', cost: free ? 0 : fee('brother') }); }
  if (room === 'governor' && P('father') && kinKnown(world, 'father')) { const free = st(world, 'father').token; out.push({ id: 'father', ask: free ? 'Ride out to the hacienda wearing your father\u2019s ring' : 'Buy the Marquis\u2019s silence, and his prisoner', note: free ? 'The steward knows the seal. He goes white, and then he goes for the keys.' : 'Or come back with your crew, and pay in iron.', cost: free ? 0 : fee('father') }); }
  const seeking = !isHome(world, 'sister') && letterAt(world);
  if (((port.type === 'port' && room === 'church') || (room === 'governor' && ['haven', 'village'].includes(port.type) && letterAt(world) === port.id)) && seeking && !kinKnown(world, 'sister')) out.push({ id: 'letter', ask: 'Ask for a letter left for a card cheat', note: port.type === 'port' ? 'Priests keep what they are given.' : 'Somebody has been expecting you, and is a little disappointed.', cost: 0 });
  if (port.type === 'mission' && room === 'governor' && !isHome(world, 'sister') && (seeking || kinKnown(world, 'sister'))) out.push({ id: 'sister', ask: 'Ask the friar about the novice with ink on her sleeve', note: 'Somebody behind the screen is trying not to laugh. Or nobody is.', cost: 0 });
  return out;
}

export function kinAct(world, portId, id) {
  const port = world.ports[portId], room = { ask: 'tavern', mother: 'governor', brother: 'prison', father: 'governor', letter: port?.type === 'port' ? 'church' : 'governor', sister: 'governor' }[id], row = port && kinRows(world, port, room).find((r) => r.id === id);
  if (!row) return { ok: false, reason: 'There is nothing to be done about that here.' };
  if (id === 'ask') return askAfter(world, portId);
  if (world.player.gold < row.cost) return { ok: false, reason: `Need ${row.cost} gold` };
  if (id === 'letter') {
    if (letterAt(world) !== portId) return { ok: true, miss: true, text: `The priest looks, to be kind. There is no letter. \u201C${RIDDLES[letterAt(world)]}\u201D It does not sound like ${port.name}, now that you say it aloud in ${port.name}.` };
    const riddle = writeLetter(world), last = letters(world).length === 3; world.log?.('Another letter from Lucia.', 'story');
    return { ok: true, id: 'sister', text: `${port.type !== 'port' ? 'It has been kept in a dry gourd, with the good tobacco.' : last ? 'It is at the bottom of the poor box, under a button.' : 'It is behind the third candlestick.'} \u201CYou found it! I told them you would, and they said who. ${last ? 'I am tired of running, so I have stopped. ' : 'Mendoza\u2019s men were here in the spring, so I am not. '}${riddle} ${last ? 'Bring shoes.' : 'Ask as before.'} L.\u201D` };
  }
  if (id === 'sister' && kinPlace(world, 'sister') !== portId) return { ok: true, miss: true, text: `The friar has two novices, and brings them both. Neither has ever cheated at anything.` };
  world.player.gold -= row.cost; return { ok: true, home: bringHome(world, id, 'asked') };
}

/** Held in the cells or the great house tonight, for whoever comes over the wall. */
export function kinPrisoner(world, portId) {
  const id = ['mother', 'brother', 'sister'].find((k) => !isHome(world, k) && kinPlace(world, k) === portId); if (!id) return null;
  return { name: KIN[id].name, kind: 'kin', kin: id, look: KIN[id].look };
}
export const fatherBehind = (world, portId) => !isHome(world, 'father') && kinPlace(world, 'father') === portId;

/** Aboard at last. */
export function bringHome(world, id, how = 'asked') {
  const me = st(world, id); if (!me || me.rescued) return null;
  me.rescued = true; me.known = true; me.how = how; me.day = world.time?.totalDays ?? 0; const s = world.player.story; s.rescuedCount = KIN_IDS.filter((k) => isHome(world, k)).length; world.player.stats.familyRescued = s.rescuedCount;
  world.awardFame(10, `Rescued ${id}`); world.log?.(`${KIN[id].name} is aboard.`, 'story'); world.events?.emit?.('kinHome', { id });
  let road = null; if (!isHome(world, 'father') && !kinKnown(world, 'father') && ['mother', 'brother', 'sister'].every((k) => isHome(world, k))) road = learnFather(world);
  return { id, how, road };
}
function learnFather(world) {
  st(world, 'father').known = true; const n = PORT_BY_ID.get(kinPlace(world, 'father')).name; world.log?.(`Don Álvaro is held outside ${n}.`, 'story');
  return `That night the three of them put it together across your chart table. Diego heard a road described, your mother paid the bills for the wall, and Lucia remembers the name on a crate. Your father is in the Marquis\u2019s hacienda, outside ${n}.`;
}

/** A beaten villain gives up what he knows. It is a great deal, but it is not the prisoner. */
export function nemesisYields(world, nemesisId) {
  const n = NEMESES.find((x) => x.id === nemesisId), id = n?.family; if (!id || isHome(world, id)) return null;
  const me = st(world, id), place = PORT_BY_ID.get(kinPlace(world, id)).name; me.known = true; me.token = true;
  const text = {
    father: `On his hand is your father\u2019s seal ring. The hacienda outside ${place} opens to whoever wears it.`,
    mother: `The letter in his cabin is in your mother\u2019s hand, and dated from ${place}. She keeps his accounts. By the look of the figures, she has been robbing him for years.`,
    sister: `Behind the guard of his sword is a list of convents he has searched. One is not crossed out: ${place}.`,
    brother: `The key he threw you has a paper tag: ${place}, third door. He always did keep his keys tidy.`,
  }[id];
  world.log?.(text, 'story'); return { id, place, text };
}

export function kinBoons(player) { return KIN_IDS.filter((id) => player?.family?.[id]?.rescued).map((id) => KIN[id].boon); }
export const jailer = (id) => foe(id)?.name || '';

// ---- What they say ----
export const REUNION = {
  mother: { line: 'You are thin. And that coat has been let out by somebody who hates you. Come here.', first: 'She holds your face in both hands and counts it, as she used to count the silver, to see that nothing is missing.',
    choices: [['I looked for you everywhere.', 'I know. I read the shipping lists. I followed you by who was complaining.'], ['Raymondo will pay for this.', 'He has been paying since the first winter. I kept two sets of books. Yours is the thicker one.'], ['I am a pirate, Mother.', 'I know what you are. I asked only whether you were eating.']] },
  brother: { line: 'You took your time. I had a very promising rat.', first: 'He is all beard and elbows. He looks past you at the ship, and at the hands, and at the open sea, and it is some time before he can make another joke.',
    choices: [['I came as fast as the wind let me.', 'The wind. He blames the wind. Give me that sword, before you hurt somebody.'], ['You still owe me from that last hand of cards.', 'I had four queens. I have thought about those queens for years.'], ['Bart sold you.', 'For a ship and a pardon. I thought I would fetch more. Is there anything to eat that is not a rat?']] },
  sister: { line: 'Three letters! It took you three. I left the candlestick one for a child to find.', first: 'She was sixteen. She is not sixteen now. She has ink to the elbow and somebody else\u2019s sandals, and she hits you quite hard before she lets go.',
    choices: [['I was afraid you were dead.', 'So was I, twice. Then I thought how smug Diego would be, and I climbed out of the window.'], ['Your riddles are terrible.', 'You are here, are you not? Then they are perfect riddles.'], ['Mendoza is still looking for you.', 'Let him look. I have been hiding from him in churches. He never once thought to go into one.']] },
  father: { line: 'No. Do not tell me. Let me look at the stars first, and I will tell you how long it has been.', first: 'He is an old man. Nobody told you he would be an old man. He stands on your deck with his hand on the rail, and feels which way she is lying, and nods.',
    choices: [['It has been too long.', 'It has been exactly long enough for you to learn to handle a ship. I heard you come in. That was well done.'], ['I have your ring.', 'Keep it. It was always a little large for me. I see it was only waiting.'], ['Montalban took everything.', 'He took a house, some silver and my knees. I can count, child. Look who is on this deck.']] },
};
/** The words that fit how it was done. */
export function reunionOf(world, id) {
  const R = REUNION[id], me = st(world, id);
  if (id === 'sister' && letters(world).length < 3) return { ...R, line: 'You did not even find my letters! I left you such good letters.', choices: [R.choices[0], ['Mendoza had a list of convents.', 'And I was the one he had not crossed out. He was always a slow reader.'], R.choices[2]] };
  if (id === 'father' && !me.token) return { ...R, choices: [R.choices[0], me.how === 'storm' ? ['I took the whole town to get to you.', 'I heard. I was under a table. I was very proud, under the table.'] : ['I bought you.', 'How much? No. Do not tell me. Tell me you beat them down.'], R.choices[2]] };
  return R;
}
const TALK = {
  mother: [[['hand', 'Your mother has counted the biscuit, Captain. Twice.'], ['her', 'And I shall count it again on Friday.']], [['her', 'Who mended this sail?'], ['hand', 'I did, ma\u2019am.'], ['her', 'Then who taught you, and is he still alive?']], [['her', 'There were eleven spoons.']]],
  brother: [[['hand', 'Your brother has my tobacco.'], ['her', 'I won your tobacco. It is a different thing.']], [['her', 'I could sail this ship.'], ['hand', 'You are leaning on the wheel, sir. We are going round.']], [['her', 'Air. You people have no idea. Air!']]],
  sister: [[['her', 'What walks on the ship, sleeps on the ship, and has never once washed?'], ['hand', 'The cat?'], ['her', 'I was going to say you.']], [['hand', 'Your sister says there is a mistake in the chart.'], ['her', 'There are nine. I have stopped at nine.']], [['her', 'I was a very bad nun.']]],
  father: [[['her', 'Wind will back before the glass turns.'], ['hand', 'How do you know, sir?'], ['her', 'My knee went to sea before you did.']], [['her', 'Your captain held a spyglass the wrong way round until the age of seven.'], ['hand', 'I never heard that, sir.'], ['her', 'No. Quite right.']], [['her', 'Let me just stand here a while.']]],
};
/** One of the family, talking on deck. Null if none are aboard. */
export function kinTalk(world, handName, rng = Math.random) {
  const home = KIN_IDS.filter((id) => isHome(world, id)); if (!home.length) return null;
  const id = home[Math.floor(rng() * home.length)], said = (world.flags.kinTalk ||= {}), n = (said[id] = ((said[id] ?? -1) + 1) % TALK[id].length);
  return TALK[id][n].map(([who, text]) => ({ name: who === 'her' ? KIN[id].name : handName, text }));
}
export const kinNews = (world, portId) => (['mother', 'brother'].filter((id) => !isHome(world, id) && kinPlace(world, id) === portId).map((id) => (id === 'mother' ? 'There is a lady at the governor\u2019s house who adds faster than the clerk. They do not let her out on Sundays.' : 'One of them in the gaol sings all night, in Spanish, and cheats the turnkey at cards.')));
export const EPILOGUE = {
  mother: 'Your mother kept the books of your retirement, and found eleven spoons missing.', brother: 'Your brother bought an inn with your money, and calls it a loan.',
  sister: 'Your sister published a book of riddles. It is banned in Spain.', father: 'Your father was seen most evenings on the end of the mole, telling the harbour what the wind would do.',
};
/** What the captain has written down about each of them. */
export function kinNotes(world, id) {
  const me = st(world, id), n = PORT_BY_ID.get(kinPlace(world, id)).name;
  if (me.rescued) return KIN[id].gives;
  if (me.known) return { mother: `She is in ${n}, in the governor\u2019s house. ${me.token ? 'The Baron\u2019s letter will free her.' : 'She can be bought out, if they will receive you, or taken from the town by night if they will not.'}`, brother: `He is in the gaol at ${n}. ${me.token ? 'You have the key.' : 'Pay the jailer, or go in by night.'}`, sister: `She is at ${n}.`, father: `He is in the hacienda outside ${n}. ${me.token ? 'You are wearing the ring that opens it. If they will not receive you, take the town.' : 'Take the town, or find what the Marquis values more.'}` }[id];
  if (id === 'sister') { const L = letterAt(world); return L ? `\u201C${RIDDLES[L]}\u201D ${letters(world).length < 3 ? 'Ask the priest there for a letter left for a card cheat.' : 'It must be a mission.'}` : 'Mendoza took her. Ask in the taverns.'; }
  if (id === 'father') return 'Montalban has him, and only Montalban knows where. Unless the others, between them, know more than they think.';
  const k = me.notes?.length || 0; return k ? `${k} line${k > 1 ? 's' : ''} pricked on your chart. ${k > 1 ? 'Look where they cross.' : 'Another town might cross it.'}` : `${jailer(id)} had ${id === 'mother' ? 'her' : 'him'} last. Ask in the taverns.`;
}
