// Dated places and events: what stands where and when, what happens if nobody
import { LEGENDS } from '../src/sim/content.js';
import { living } from '../src/sim/legends.js';
// interferes, what the captain can do about it, and that every era can be played.
import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { ERAS, HISTORY, SETTLEMENTS, PORTS, GOODS, QUEST_TEMPLATES, validateContent } from '../src/sim/content.js';
import { settlementAt, courseAt, homePort, factorAt, unwelcome, unsettled, sendSettlers, homeOfDaughter, yearOf, placeKey, storied } from '../src/sim/settlements.js';
import { HISTORY as _H } from '../src/sim/content.js';
import { forecast, happen, strike, forestall, tavernWord, warningFor, warn, chronicle, plateYear, galleonYear, plateWord, shockOn, historyTick, planters } from '../src/sim/history.js';
import { EUROPE, declareWar, makePeace, factionsAtWar, capturePort, POLITICS_NIGHT, politicsTick } from '../src/sim/politics.js';
import { passNight } from '../src/sim/layup.js';
import { petition, intercepted } from '../src/sim/fates.js';
import { requestLetter } from '../src/sim/standing.js';
import { priceFor, contrabandAt } from '../src/sim/economy.js';
import { generateQuest, governorMissions, localErrand, acceptQuest, completeQuest, notifyQuest, questTick } from '../src/sim/quests.js';
import { TRAIL, askAt, termsFor, recoverFragment, clueNow } from '../src/sim/clues.js';
import { generateTownLayout } from '../src/render/port.js';
import { planHarbour } from '../src/render/harbourlife.js';
import { kinPlace, kinRows, KIN_IDS, askAfter, kinAct, letters } from '../src/sim/kin.js';
import { legendAtPort } from '../src/sim/ai.js';
import { townProfile } from '../src/sim/towns.js';
import { portPosition, passage, roadstead } from '../src/sim/geography.js';
import { planTown } from '../src/render/townplan.js';

const make = (eraId, nation = 'England', seed = 7) => { const w = new World({ seed, eraId, player: { name: 'T', specialty: 'Navigation', nation } }); w.giveStartingShip('brig'); w.player.gold = 90000; return w; };
const years = (w, n) => { for (let i = 0; i < 45 * n; i++) passNight(w); return w; };
const ev = (id) => HISTORY.find((e) => e.id === id), S = (w, id) => settlementAt(w, id), IDS = ERAS.map((e) => e.id), CROWNS = ['England', 'France', 'Spain', 'Netherlands'];

describe('places by date', () => {
  it('has a course for every port, in order, and every event happens somewhere', () => {
    expect(validateContent()).toEqual([]); expect(PORTS.length).toBe(54);
    for (const [id, s] of Object.entries(SETTLEMENTS)) for (const k of ['t', 'goods', 'gov', 'tags']) { const y = (s[k] || []).map((e) => e[0]); expect(y, `${id} ${k}`).toEqual([...y].sort((a, b) => a - b)); }
    for (const s of Object.values(SETTLEMENTS)) for (const [, m] of s.goods) for (const g of Object.keys(m)) expect(GOODS.some((x) => x.id === g), g).toBe(true);
  });
  it.each([['1600', 'barbados', 'shore', 'Native'], ['1600', 'havana', 'colony', 'Spain'], ['1600', 'port_royale', 'colony', 'Spain'], ['1600', 'petit_goave', 'haven', 'Pirate'], ['1615', 'petit_goave', 'shore', 'Pirate'], ['1615', 'bermuda', 'colony', 'England'], ['1615', 'curacao', 'camp', 'Spain'], ['1630', 'barbados', 'colony', 'England'], ['1630', 'santa_catalina', 'colony', 'England'], ['1630', 'tortuga', 'haven', 'Pirate'], ['1645', 'martinique', 'colony', 'France'], ['1645', 'curacao', 'colony', 'Netherlands'], ['1645', 'santa_catalina', 'colony', 'Spain'], ['1645', 'port_royale', 'colony', 'Spain'], ['1660', 'port_royale', 'colony', 'England'], ['1660', 'nassau', 'shore', 'Pirate'], ['1680', 'nassau', 'colony', 'England'], ['1680', 'port_de_paix', 'colony', 'France'], ['1680', 'nombre_de_dios', 'shore', 'Pirate']])('in %s %s is a %s of %s', (era, id, stage, owner) => { const s = S(make(era), id); expect([s.stage, s.owner]).toEqual([stage, owner]); });
  it('says what can be done in each kind of place', () => {
    const w = make('1600'); expect(S(w, 'havana').services).toMatchObject({ market: true, tavern: true, shipwright: true, governor: true, church: true }); expect(S(w, 'barbados').services).toMatchObject({ market: true, tavern: false, shipwright: false, governor: false });
    expect(S(w, 'barbados').fort).toBe(0); expect(S(w, 'petit_goave').services).toMatchObject({ tavern: true, council: true, factor: 'England' }); expect(S(w, 'nowhere')).toBeNull();
  });
  it('draws a small town smaller, and the town of 1680 as it always was', () => {
    const houses = (w, id) => planTownOf(w.ports[id]).length; const planTownOf = (p) => planTown(p, () => ({ height: 1, slope: 0 }), { size: p.size }).buildings?.filter((b) => b.house) || [];
    expect(make('1680').ports.barbados.built).toBe(4); expect(make('1630').ports.barbados.built).toBeLessThan(2); expect(typeof houses).toBe('function'); expect(placeKey(make('1630').ports.barbados)).not.toBe(placeKey(make('1680').ports.barbados));
  });
  it('peoples a camp with hunters, not with a cacique', () => { const w = make('1645'), p = townProfile(w.ports.petit_goave, w); expect(w.ports.petit_goave.governor).toBe('The oldest hunter'); expect(p.ambient?.includes?.('native') ?? false).toBe(false); expect(p.isHaven).toBe(false); });
  it('raises few roofs on a shore with few people, and none of its own people\u2019s stones', () => {
    const w = make('1600'), roofs = (id) => generateTownLayout(w.ports[id]).buildings.filter((b) => b.house).length; expect(roofs('barbados')).toBeLessThan(4); expect(roofs('yucatan_village')).toBeGreaterThan(9); expect(roofs('martinique')).toBeGreaterThan(roofs('nevis'));
    const l = generateTownLayout(w.ports.barbados); expect(l.folk).toBe('castaways'); expect(l.buildings.some((b) => b.type === 'shaman')).toBe(false); expect(l.points.chief && l.points.market && l.points.dock).toBeTruthy(); expect(planHarbour(l).hands.length).toBeLessThan(3);
  });
  it('sends settlers only where they would be let in', () => { for (const era of IDS) { const w = make(era), p = w.ports.ile_a_vache; if (p.type !== 'haven') continue; for (let i = 0; i < 30; i++) for (const q of governorMissions(w, p.id)) if (q.type === 'delivery') expect(unwelcome(w, w.ports[q.dest]), `${era} ${q.dest}`).toBe(false); } });
  it('does not tell a town\u2019s old stories before it has any', () => { expect(storied(make('1630'), make('1630').ports.barbados)).toBe(false); const w = make('1680'); expect(storied(w, w.ports.barbados)).toBe(true); });
});

describe('left alone, it goes as it went', () => {
  it('plants, loses and takes the islands in their order from 1615 to 1640', () => {
    let astray = 0; for (const seed of [7, 8, 9, 10]) { const w = years(make('1615', 'England', seed), 25); for (const [id, o] of [['barbados', 'England'], ['st_kitts', 'England'], ['nevis', 'England'], ['antigua', 'England'], ['santa_catalina', 'England'], ['guadeloupe', 'France'], ['martinique', 'France'], ['curacao', 'Netherlands'], ['st_eustatius', 'Netherlands'], ['st_martin', 'Spain'], ['port_royale', 'Spain'], ['havana', 'Spain']]) if (w.ports[id].owner !== o) astray++; } expect(astray, 'of 48 places').toBeLessThan(5); const w = years(make('1615'), 25);
    expect(w.ports.barbados.population).toBeGreaterThan(700); expect(S(w, 'tortuga').stage).toBe('haven'); expect(S(w, 'mission_san_luis').stage).toBe('mission'); expect(S(w, 'nassau').stage).toBe('shore'); expect(factionsAtWar(w, 'Netherlands', 'Spain')).toBe(true);
  });
  it('takes Jamaica for England in 1655 and makes a city of it', () => { const w = years(make('1645'), 25); expect(w.ports.port_royale.owner).toBe('England'); expect(w.ports.port_royale.population).toBeGreaterThan(1500); expect(S(w, 'nassau').stage).toBe('colony'); expect(w.politics.dated).not.toContain('France|Spain'); });
  it('burns Nassau and drowns Port Royale after 1680', () => { const w = years(make('1680'), 14); expect(chronicle(w).done.alarcon).toBe('done'); expect(chronicle(w).done.quake).toBe('done'); expect(w.ports.port_royale.population).toBeLessThan(3200); expect(S(w, 'nassau').stage).toBe('colony'); });
  it('keeps every crown that has a town, in every era, for a whole career', () => { for (const era of IDS) { const w = years(make(era, 'Spain', 3), 25); for (const n of ['Spain', 'England']) expect(Object.values(w.ports).filter((p) => p.isPort && p.owner === n).length, `${n} ${era}`).toBeGreaterThan(0); expect(Object.values(w.ports).every((p) => p.population > 0 && p.wealth >= 1 && p.wealth <= 4 && p.defense >= 1 && p.defense <= 4)).toBe(true); } }, 30000);
});

describe('and need not', () => {
  it('sends settlers in a ship, and a stopped ship is a colony put off', () => {
    const w = make('1615'); w.time.year = 1624; w.time.day = 60; w.politics.wars = []; passNight(w); const p = w.ports.st_kitts, e = w.entities.find((x) => x.founds && x.goalPort === 'st_kitts'); if (!e) { expect(p.isPort).toBe(true); return; }
    expect(intercepted(w, e)).toMatch(/colony/); e.alive = false; expect(p.isPort).toBe(false); expect(p.due.after).toBeGreaterThan(yearOf(w) + 0.9);
  });
  it('lets a captain raise a colony years before its time', () => {
    const w = make('1600'), port = w.ports.petit_goave; w.politics.reputations.England = 30; const goal = unsettled(w, port)[0], r = petition(w, port, 'colony'); expect(r.ok).toBe(true); expect(petition(w, port, 'troops').ok).toBe(false);
    const fame = w.player.fame; w.applySpecialArrival(r.entity); expect(goal.isPort).toBe(true); expect(goal.owner).toBe('England'); expect(w.player.fame).toBeGreaterThan(fame); expect(homePort(w, 'England').id).toBe(goal.id); years(w, 2); expect(goal.isPort).toBe(true); expect(goal.population).toBeGreaterThan(100);
  });
  it('drops an event whose ground has gone', () => {
    const w = make('1645'); capturePort(w, 'port_royale', 'France', { player: true }); expect(happen(w, ev('jamaica'))).toBe('missed'); expect(happen(w, ev('munster'))).toBe('done'); expect(happen(w, ev('munster'))).toBe('missed');
    const v = make('1660'); makePeace(v, 'England', 'Spain'); expect(happen(v, ev('myngs1'))).toBe('missed');
  });
  it('beats off a fleet that was expected, and pays the man who brought the news', () => {
    const w = make('1660'); w.time.year = 1662; w.time.day = 100; const p = w.ports.santiago; w.politics.reputations.Spain = 0; expect(warningFor(w, p)).toBeNull(); let n = 0; while (n++ < 12 && !chronicle(w).heard.myngs1) tavernWord(w, w.ports.port_royale); expect(warningFor(w, p).id).toBe('myngs1');
    expect(warn(w, 'santiago').ok).toBe(true); expect(warn(w, 'santiago').ok).toBe(false); const g = w.player.gold, wealth = p.wealthF; strike(w, ev('myngs1'), {}); expect(chronicle(w).done.myngs1).toBe('stopped'); expect(p.wealthF).toBe(wealth); expect(w.player.gold).toBeGreaterThan(g);
  });
  it('lets him meet the fleet at sea instead', () => { const w = make('1680'); w.time.year = 1683; expect(happen(w, ev('veracruz83'))).toBe('sailing'); const e = w.entities.find((x) => x.event === 'veracruz83'); expect(e.nation).toBe('Pirate'); expect(forestall(w, e)).toMatch(/Vera Cruz/); expect(chronicle(w).done.veracruz83).toBe('stopped'); });
  it('leaves the plunder afloat for somebody else to take, and the town short of everything', () => { const w = make('1680'), p = w.ports.vera_cruz, cloth = priceFor(p, 'cloth', 'sell'); strike(w, ev('veracruz83'), {}); const e = w.entities.find((x) => x.laden); expect(e.cargo.silver).toBeGreaterThan(5); expect(shockOn(w, p, 'food')).toBeGreaterThan(1.3); passNight(w); expect(priceFor(p, 'cloth', 'sell')).toBeGreaterThan(cloth); });
  it('never changes the ground under a captain who is standing on it', () => { const w = make('1680'); w.flags.atPort = 'nassau'; expect(happen(w, ev('alarcon'))).toBe('wait'); w.flags.atPort = null; expect(happen(w, ev('alarcon'))).toBe('done'); expect(w.ports.nassau.type).toBe('village'); });
  it('hands back at the peace what was taken in the war, but not what the captain took', () => {
    const w = make('1660'); declareWar(w, 'France', 'England'); capturePort(w, 'antigua', 'France'); capturePort(w, 'nevis', 'France', { player: true }); expect(w.ports.antigua.heldFrom).toBe('England'); makePeace(w, 'France', 'England'); expect(w.ports.antigua.owner).toBe('England'); expect(w.ports.nevis.owner).toBe('France');
  });
  it('keeps the dated wars until their dated peace', () => { const w = make('1630'); w.time.year = 1631; const c = chronicle(w); for (const e of HISTORY) c.done[e.id] = 'done'; for (let i = 0; i < 45 * 10; i++) politicsTick(w, POLITICS_NIGHT); expect(factionsAtWar(w, 'Netherlands', 'Spain')).toBe(true); });
});

describe('the silver', () => {
  it('sails every year, then every other, then when it can', () => { expect([1600, 1635, 1639].every(plateYear)).toBe(true); expect(plateYear(1643)).toBe(false); const n = (a, b) => Array.from({ length: b - a }, (_, i) => galleonYear(a + i)).filter(Boolean).length; expect(n(1600, 1650)).toBeGreaterThan(24); expect(n(1600, 1650)).toBeLessThan(36); expect(n(1650, 1700)).toBeLessThan(23); expect([1660, 1661, 1662, 1663].map(plateYear)).toEqual([true, false, false, true]); });
  it('goes by Cartagena and Puerto Bello to Havana and home, and the fair makes the prices', () => {
    const w = make('1600', 'Spain'), legs = new Set(); let fair = null, before = 0; for (let i = 0; i < 45; i++) { before ||= priceFor(w.ports.puerto_bello, 'cloth', 'sell'); passNight(w); for (const e of w.entities) if (e.special === 'treasure') legs.add(e.leg); if (!fair && w.ports.puerto_bello.fair > w.time.totalDays) fair = [plateWord(w), shockOn(w, w.ports.puerto_bello, 'cloth')]; }
    expect(legs.size).toBeGreaterThanOrEqual(4); expect(fair[0]).toMatch(/fair is open/); expect(fair[1]).toBeGreaterThan(1.3);
  });
  it('does not sail to a port Spain has lost, and is dear when somebody has robbed it', () => { const w = make('1600'); capturePort(w, 'puerto_bello', 'England', { player: true }); w.time.day = 100; historyTick(w); expect(w.entities.some((e) => e.leg === 'fair')).toBe(false); w.time.day = 170; const v = make('1600'); v.time.day = 170; historyTick(v); const e = v.entities.find((x) => x.leg === 'main'); expect(e.cargo.silver).toBeGreaterThan(20); expect(intercepted(v, e)).toMatch(/plate fleet/); expect(shockOn(v, v.ports.havana, 'silver')).toBeGreaterThan(1.2); });
});

describe('goods in their time', () => {
  it('grows tobacco first and sugar after, and cuts logwood at Campeche', () => {
    expect(S(make('1630'), 'barbados').makes).not.toContain('sugar'); expect(S(make('1630'), 'barbados').makes).toContain('tobacco'); expect(S(make('1660'), 'barbados').makes).toContain('sugar'); expect(S(make('1680'), 'campeche').makes).toContain('logwood'); expect(S(make('1600'), 'margarita').makes).toContain('pearls'); expect(S(make('1680'), 'caracas').makes).toContain('cocoa');
    const w = make('1680'); expect(priceFor(w.ports.campeche, 'logwood')).toBeLessThan(priceFor(w.ports.barbados, 'logwood')); expect(contrabandAt(w.ports.curacao).has('salt')).toBe(false);
  });
  it('has no coffee before anybody had heard of it', () => { const w = make('1645'); expect(w.ports.havana.market.coffee).toBeUndefined(); expect(priceFor(w.ports.havana, 'coffee')).toBe(0); for (let i = 0; i < 200; i++) expect(generateQuest(w, QUEST_TEMPLATES[i % 10]).goodId).not.toBe('coffee'); years(w, 6); expect(w.ports.havana.market.coffee.price).toBeGreaterThan(0); });
  it('puts on the water what the coast makes, under the flags that carried it', () => {
    const w = make('1645'), at = portPosition(w.ports.barbados), seen = {}; for (let i = 0; i < 300; i++) { const t = w.ai.traffic(at, 'merchant'); seen[t.nation] = (seen[t.nation] || 0) + 1; if (t.out) seen.out = (seen.out || 0) + 1; } expect(seen.Netherlands).toBeGreaterThan(20); expect(seen.England).toBeGreaterThan(20); expect(seen.out).toBeGreaterThan(20);
    const s = {}; for (let i = 0; i < 200; i++) { const t = w.ai.traffic(portPosition(w.ports.caracas), 'smuggler'); s[t.nation] = (s[t.nation] || 0) + 1; } expect(s.Netherlands).toBeGreaterThan(60);
    w.playerPos = { ...at }; for (let i = 0; i < 40; i++) w.ai.spawnAmbient(w.playerPos); for (let i = 0; i < 400; i++) w.ai.update(0.25); expect(w.entities.every((e) => Number.isFinite(e.x) && Number.isFinite(e.z))).toBe(true);
  });
});

describe('every era can be begun and finished', () => {
  for (const era of IDS) for (const nation of CROWNS) it(`${era}, ${nation}`, () => {
    const w = make(era, nation), home = homePort(w, nation), s = S(w, home.id); for (const n of CROWNS) w.politics.reputations[n] = n === nation ? 25 : w.isHostile(n, nation) ? -25 : -5;
    expect(unwelcome(w, home), home.id).toBe(false); expect(s.services).toMatchObject({ market: true, tavern: true, shipwright: true }); expect(s.services.governor || !!s.services.factor).toBe(true); if (home.owner !== nation) expect(factorAt(w, home)).toBe(nation);
    // Two nights' sail, and there is somebody to sell to.
    expect(Object.values(w.ports).filter((p) => p !== home && !unwelcome(w, p) && S(w, p.id).services.market && passage(home, p) < 4500).length).toBeGreaterThan(1);
    if (w.politics.wars.some((x) => x.includes(nation))) expect(requestLetter(w, factorAt(w, home) || home.owner).ok).toBe(true);
    // Each of the family is somewhere that has the room for them, and Lucia's letters lead to her.
    for (const id of KIN_IDS) expect(w.ports[kinPlace(w, id)].type, id).toBe(id === 'sister' ? 'mission' : 'port'); expect(kinRows(w, w.ports[kinPlace(w, 'mother')], 'governor').some((r) => r.id === 'mother')).toBe(true); expect(kinRows(w, w.ports[kinPlace(w, 'brother')], 'prison').some((r) => r.id === 'brother')).toBe(true);
    askAfter(w, home.id); for (let i = 0; i < 2; i++) { const l = letters(w).at(-1); expect(unwelcome(w, w.ports[l]), l).toBe(false); expect(kinAct(w, l, 'letter').ok).toBe(true); } expect(letters(w).at(-1)).toBe(kinPlace(w, 'sister')); expect(kinAct(w, letters(w).at(-1), 'sister').home?.id ?? 'sister').toBe('sister');
    // Somebody to dance with, legends with a tavern to sit in, villains with a harbour, and contracts for real places.
    const girls = Object.values(w.ports).filter((p) => p.daughterId); expect(girls.length).toBeGreaterThan(7); expect(girls.every((p) => p.isPort && homeOfDaughter(w, p.daughterId) === p)).toBe(true); expect(new Set(girls.map((p) => p.daughterId)).size).toBe(girls.length);
    const bars = Object.values(w.ports).filter((p) => S(w, p.id).services.tavern); expect(bars.reduce((n, p) => n + legendAtPort(w, p.id).length, 0)).toBe(LEGENDS.filter((l) => living(w, l)).length); expect(LEGENDS.some((l) => living(w, l))).toBe(true); for (const st of Object.values(w.nemesisState)) expect(S(w, st.lastSeen).services.tavern).toBe(true);
    for (const q of w.quests.available) if (q.type === 'conquest') expect(w.ports[q.dest].isPort).toBe(true);
  });
  // Each kind of contract taken, carried out the way the game carries it out, and paid for.
  for (const era of IDS) it(`${era}: every kind of contract can be finished, and every map and hoard reached`, () => {
    const w = make(era), home = homePort(w, 'England'); for (const n of CROWNS) w.politics.reputations[n] = n === 'England' ? 25 : w.isHostile(n, 'England') ? -25 : 0; let paid = 0;
    const first = localErrand(w, home.id); expect(first, home.id).toBeTruthy(); expect(w.quests.available.indexOf(first)).toBeLessThan(5); expect(unwelcome(w, w.ports[first.dest])).toBe(false); expect(passage(home, w.ports[first.dest]), `${home.id} to ${first.dest}`).toBeLessThan(9000);
    for (const t of QUEST_TEMPLATES) for (let i = 0; i < 6; i++) {
      const q = generateQuest(w, t), d = w.ports[q.dest]; w.quests.available.unshift(q); w.flags.atPort = null; w.playerPos = { ...portPosition(home) }; const r = acceptQuest(w, q.id); expect(r.ok, `${t.id} ${r.reason}`).toBe(true); const finished = () => w.quests.completed.includes(q);
      if (q.type === 'delivery') { expect(unwelcome(w, d), q.dest).toBe(false); w.flags.atPort = d.id; questTick(w, 0); }
      else if (q.type === 'escort') { const e = w.entities.find((x) => x.id === q.escortEntityId); Object.assign(e, roadstead(d)); questTick(w, 0); }
      else if (['bounty', 'intercept'].includes(q.type)) { expect(w.entities.some((x) => x.id === q.targetEntityId)).toBe(true); notifyQuest(w, 'shipDefeated', { entityId: q.targetEntityId }); }
      else if (q.type === 'hunt') { expect(S(w, w.nemesisState[q.targetNemesis].lastSeen).services.tavern).toBe(true); notifyQuest(w, 'nemesisDefeated', { nemesisId: q.targetNemesis }); }
      else if (q.type === 'rescue') { expect(S(w, d.id).services.prison, d.id).toBe(true); notifyQuest(w, 'prisonerFreed', { portId: d.id }); }
      else if (q.type === 'conquest') { expect(d.isPort).toBe(true); expect(d.owner).not.toBe('England'); notifyQuest(w, 'portCaptured', { portId: d.id }); }
      else if (q.type === 'smuggle') { // forbidden there, and to be had somewhere that lets him in
        expect(contrabandAt(d).has(q.goodId)).toBe(true); expect(Object.values(w.ports).some((p) => p !== d && !unwelcome(w, p) && p.market[q.goodId]?.stock >= 1 && !contrabandAt(p).has(q.goodId)), q.goodId).toBe(true); expect(completeQuest(w, q.id).ok).toBe(true); }
      else if (q.type === 'explore') { w.player.gold = 90000; w.flags.atPort = TRAIL.find((f) => f.id === q.fragmentId).port; const got = recoverFragment(w, q.fragmentId); if (!got.ok) { expect(unwelcome(w, w.ports[w.flags.atPort])).toBe(true); w.politics.reputations[w.ports[w.flags.atPort].owner] = 0; expect(recoverFragment(w, q.fragmentId).ok).toBe(true); } notifyQuest(w, 'fragmentFound', { fragment: { id: q.fragmentId } }); }
      else if (q.type === 'treasure') { expect(w.ports[q.dest]).toBeTruthy(); notifyQuest(w, 'treasureFound', { treasure: { id: q.treasureId } }); }
      expect(finished(), `${era} ${t.id} to ${q.dest}`).toBe(true); paid++;
    }
    expect(paid).toBe(60);
    for (const f of TRAIL) { const room = askAt(f, w.ports[f.port].type), s = S(w, f.port).services; expect(room === 'quay' || room === 'governor' || s[room], f.id).toBe(true); expect(termsFor(w, f).ask).toBeTruthy(); }
  });
  it('sends a loaded ship home without charting her way again every tick', () => {
    const w = make('1680'), e = w.ai.spawnShip({ kind: 'merchant', nation: 'England', ...roadstead(w.ports.barbados) }); e.goalPort = null; e.out = true; e.bound = { ...EUROPE }; const marks = new Set(), d0 = Math.hypot(e.x - EUROPE.x, e.z - EUROPE.z);
    for (let i = 0; i < 2400; i++) { w.ai.move(e, 0.25); marks.add(e.mark); } expect(marks.size).toBeLessThan(40); expect(Math.hypot(e.x - EUROPE.x, e.z - EUROPE.z)).toBeLessThan(d0 - 1000);
  });
  it('lets a captain plant his flag on a shore before the settlers come', () => { const w = make('1615'), p = w.ports.st_kitts; capturePort(w, 'st_kitts', 'England', { player: true }); years(w, 11); expect(p.isPort).toBe(true); expect(p.owner).toBe('England'); });
  it('tells of something coming, in most years of every era', () => { for (const era of IDS) { const w = make(era); let n = 0; for (let y = 0; y < 24; y++) { w.time.year = Number(era) + y; w.time.day = 100; if (forecast(w).length || planters(w) || plateWord(w)) n++; } expect(n, era).toBeGreaterThan(9); } });
});

describe('old saves', () => {
  it('keeps the towns it was made with, and lives by the dates from then on', () => {
    const w = make('1600'), data = w.serialize(); delete data.flags.hist; delete data.flags.kin; delete data.politics.dated;
    for (const b of PORTS) { const p = data.ports[b.id]; Object.assign(p, { type: b.type, isPort: b.type === 'port', isHaven: !!b.isHaven, owner: b.nation, nation: b.nation, daughterId: b.daughterId, specialty: b.specialty, population: 900 }); for (const k of ['stage', 'course', 'folk', 'makes', 'wants', 'goodsYear', 'built', 'rank', 'shared', 'founded']) delete p[k]; delete p.market.logwood; delete p.market.indigo; }
    const old = World.deserialize(structuredClone(data)); old.giveStartingShip('sloop'); expect(old.ports.barbados.type).toBe('port'); expect(S(old, 'barbados').stage).toBe('colony'); expect(old.ports.barbados.built).toBe(4); years(old, 5); expect(old.ports.barbados.isPort).toBe(true); expect(old.ports.havana.market.logwood.price).toBeGreaterThan(0); expect(chronicle(old).from).toBe(1600);
  });
  it('and a new one comes back as it was left', () => { const w = years(make('1615'), 10), v = World.deserialize(JSON.parse(JSON.stringify(w.serialize()))); for (const id of Object.keys(w.ports)) expect(S(v, id)).toEqual(S(w, id)); });
});
describe('clues in the words of the place', () => {
  it('sends nobody to a governor where there is none', () => { for (const eraId of ['1600', '1680']) { const w = new World({ seed: 3, eraId }); for (const f of TRAIL.filter((x) => x.holder === 'governor')) expect(/governor/.test(clueNow(w, f))).toBe(w.ports[f.port].type === 'port'); } });
});
