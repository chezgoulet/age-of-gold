// Goods the crown forbids, run in by night past a watch that can see.
import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world.js';
import { StealthState } from '../src/sim/stealth.js';
import { generateTownLayout, walkHeightAt } from '../src/render/port.js';
import { frontOf } from '../src/render/townplan.js';
import { NavGrid } from '../src/render/townlife.js';
import { contrabandAt, trade, quoteFor, priceFor, createTradeRoute, tradeRouteTick } from '../src/sim/economy.js';
import { QUEST_TEMPLATES } from '../src/sim/content.js';
import { generateQuest, questTick, completeQuest } from '../src/sim/quests.js';
import { Runners, buyerAt, fencePrice, runOffers, landGoods, dropGoods, cellarDoor, askPrices, bestKnown, knownRoutes, perHand } from '../src/sim/smuggle.js';
import { customsStop, customsChoice, OFFICERS } from '../src/sim/customs.js';
import { smuggle } from './lib/raidbot.js';

const make = (seed = 5) => { const w = new World({ seed, nation: 'England', era: '1680' }); w.giveStartingShip('brigantine'); w.player.gold = 5000; w.shunned = () => false; return w; };
const town = (w, id) => { const L = generateTownLayout(w.ports[id]), nav = new NavGrid((x, z) => walkHeightAt(L, x, z) > 1.2 && !L.obstacles.some((q) => Math.abs(x - q.x) < q.w / 2 + 0.9 && Math.abs(z - q.z) < q.d / 2 + 0.9)); return { L, nav, dock: L.points.dock }; };
const doorsOf = (L, nav, dock) => L.buildings.filter((b) => b.type.startsWith('house')).map((b) => frontOf(b, 0, 1.9)).filter((d) => nav.nearest(d.x, d.z) >= 0 && nav.path(dock, d));

describe('what is forbidden', () => {
  it('differs by crown, and never in a haven or where the thing is made', () => {
    const w = make(); expect(contrabandAt(w.ports.havana).has('cloth')).toBe(true); expect(contrabandAt(w.ports.port_royale).has('cloth')).toBe(false); expect(contrabandAt(Object.values(w.ports).find((p) => p.isHaven)).size).toBe(0);
    for (const p of Object.values(w.ports)) expect(contrabandAt(p).has(p.specialty)).toBe(false);
  });
  it('cannot be bought openly, sells poorly by day and well by night', () => {
    const w = make(); w.flags.atPort = 'havana'; expect(trade(w, 'havana', 'guns', 5, 'buy').ok).toBe(false); expect(quoteFor(w, w.ports.havana, 'guns', 'buy')).toBe(0);
    expect(quoteFor(w, w.ports.havana, 'guns', 'sell')).toBeLessThan(priceFor(w.ports.havana, 'guns', 'sell')); expect(fencePrice(w, 'havana', 'guns')).toBeGreaterThan(priceFor(w.ports.havana, 'guns', 'sell') * 1.7);
  });
  it('is worth buying in a haven and running in', () => { for (let s = 0; s < 12; s++) { const w = make(s), haven = Object.values(w.ports).find((p) => p.isHaven && p.type === 'port'); expect(fencePrice(w, 'havana', 'rum')).toBeGreaterThan(quoteFor(w, haven, 'rum', 'buy') * 1.2); } });
  it('cannot be sold back where it was bought for more than it cost', () => { const w = make(); Object.defineProperty(w, 'modifiers', { value: { haggle: 0.35 }, configurable: true }); w.flags.atPort = 'port_royale'; const g = w.player.gold; for (let i = 0; i < 20; i++) { trade(w, 'port_royale', 'sugar', 20, 'buy'); for (let k = 0; k < 4; k++) trade(w, 'port_royale', 'sugar', 99, 'sell'); } expect(w.player.gold).toBeLessThanOrEqual(g); });
});

describe('the buyer', () => {
  it('has a purse with a bottom to it, which fills again in time', () => {
    const w = make(); w.ship.cargo = { guns: 90 }; const o = runOffers(w, 'havana').find((x) => x.id === 'guns'); expect(o.tons).toBeLessThan(90); const r = landGoods(w, 'havana', 'guns', o.tons); expect(r.gold).toBe(o.unit * o.tons); expect(w.ship.cargo.guns).toBe(90 - o.tons);
    expect(runOffers(w, 'havana').find((x) => x.id === 'guns').tons).toBe(0); w.time.totalDays += 21; expect(buyerAt(w, 'havana').left).toBe(buyerAt(w, 'havana').purse);
  });
  it('fills a contract at the cellar door, and not at the quay', () => {
    const w = make(); for (let i = 0; i < 30; i++) { const q = generateQuest(w, QUEST_TEMPLATES.find((t) => t.type === 'smuggle')); expect(contrabandAt(w.ports[q.dest]).has(q.goodId), `${q.goodId} at ${q.dest}`).toBe(true); }
    const q = generateQuest(w, QUEST_TEMPLATES.find((t) => t.type === 'smuggle')); q.deadlineDay = 999; w.quests.active.push(q); w.ship.cargo = { [q.goodId]: q.qty }; w.flags.atPort = q.dest; questTick(w, 1); expect(w.quests.active).toContain(q);
    expect(runOffers(w, q.dest).find((o) => o.id === q.goodId).tons).toBe(q.qty); expect(landGoods(w, q.dest, q.goodId, q.qty - 1).filled).toBe(null); expect(landGoods(w, q.dest, q.goodId, 1).filled).toBe(q); expect(completeQuest(w, q.id).ok).toBe(true);
  });
  it('has a cellar a walk away in every town that forbids anything', () => { const w = make(); for (const id of ['havana', 'port_royale', 'cartagena', 'curacao', 'martinique', 'barbados']) { const { L, nav, dock } = town(w, id), d = cellarDoor(w, id, doorsOf(L, nav, dock), dock); expect(d, id).toBeTruthy(); expect(d.away).toBeGreaterThan(30); } });
});

describe('the string of hands', () => {
  const lead = (r, pts, crouch = false, dt = 0.05) => { for (const p of pts) r.update(dt, { ...p, crouch, moving: 1 }); };
  const walk = (x0, z0, x1, z1, v = 4.3) => { const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / (v * 0.05)); return Array.from({ length: n }, (_, i) => ({ x: x0 + (x1 - x0) * (i + 1) / n, z: z0 + (z1 - z0) * (i + 1) / n })); };
  it('goes where you went, not straight at you', () => { const r = new Runners({ boat: { x: 0, z: 0 }, door: { x: 40, z: -40 }, count: 2, tons: 8 }); lead(r, walk(0, 0, 0, -30)); lead(r, walk(0, -30, 30, -30)); const corner = r.hands[1]; expect(corner.z).toBeLessThan(-26); expect(Math.hypot(30 - r.hands[0].x, -30 - r.hands[0].z)).toBeLessThan(3); });
  it('stands fast, and comes on again', () => { const r = new Runners({ boat: { x: 0, z: 0 }, door: { x: 0, z: -60 }, count: 2, tons: 8 }); lead(r, walk(0, 0, 0, -20)); expect(r.hold({ x: 0, z: -20 })).toBe(true); const at = r.hands[0].z; lead(r, walk(0, -20, 0, -45)); expect(r.hands[0].z).toBe(at); expect(r.hands[0].low).toBe(true); r.hold({ x: 0, z: -45 }); lead(r, Array(300).fill({ x: 0, z: -45 })); expect(r.hands[0].z).toBeLessThan(-42); });
  it('drops everything when the bell goes, and waits by the boat for another try', () => {
    const r = new Runners({ boat: { x: 0, z: 0 }, door: { x: 0, z: -60 }, count: 2, each: 4, tons: 20 }); lead(r, walk(0, 0, 0, -40)); expect(r.scatter()).toBe(8); expect(r.stock).toBe(12); lead(r, Array(300).fill({ x: 0, z: -40 })); expect(r.hands.every((h) => h.state === 'wait')).toBe(true); lead(r, Array(120).fill({ x: 0, z: -2 })); expect(r.carried).toBe(8); expect(r.stock).toBe(4);
  });
  it('is seen when the captain is not, and can lose a man', () => {
    const g = { x: 0, z: -30, heading: 0, patrol: [{ x: 0, z: -30 }] }, st = new StealthState({ guards: [g], night: false }); st.runners = new Runners({ boat: { x: 0, z: 30 }, door: { x: 0, z: -60 }, count: 1, tons: 4 }); Object.assign(st.runners.hands[0], { x: 0, z: -15 }); st.runners.holding = true; const ev = [];
    for (let i = 0; i < 400; i++) for (const e of st.update(0.05, { x: 200, z: 200 })) ev.push(e.type); expect(ev).toContain('spotted'); expect(ev.includes('alarm') || ev.includes('handTaken')).toBe(true); expect(st.status).toBe('active');
  });
});

describe('a night of it, in real streets', () => {
  const night = (style, men, seeds = 5) => { const out = []; for (const id of ['havana', 'port_royale', 'curacao', 'martinique']) for (let s = 0; s < seeds; s++) {
    const w = make(s), { L, nav, dock } = town(w, id), door = cellarDoor(w, id, doorsOf(L, nav, dock), dock); let k = s * 97 + 5; const rng = () => ((k = (k * 16807) % 2147483647) / 2147483647);
    const st = new StealthState({ guards: L.guards, obstacles: L.obstacles, nav, lights: L.lanterns, start: dock, prison: { x: 999, z: 999 }, exit: dock, cover: L.clutter || [], rng }); st.empty = true; st.runners = new Runners({ nav, boat: dock, door, count: men, each: 4, tons: 24 }); out.push({ id, ...smuggle({ nav, st, dock, style }) });
  } const sum = (f) => out.reduce((n, r) => n + f(r), 0) / out.length; return { landed: sum((r) => r.landed), lost: sum((r) => r.lost), t: sum((r) => r.t), caught: sum((r) => (r.end === 'caught' ? 1 : 0)) }; };
  const care = night('careful', 3), rash = night('run', 6); if (process.env.SHOW) console.log(JSON.stringify({ care, rash, care1: night('careful', 1), care6: night('careful', 6), rash3: night('run', 3) }));
  it('pays a captain who looks first, and not one who runs through', () => { expect(care.landed).toBeGreaterThan(15); expect(rash.landed).toBeLessThan(care.landed * 0.75); expect(rash.lost).toBeGreaterThan(care.lost); });
}, 200000);

describe('customs', () => {
  const caught = (kind) => { const w = make(), p = w.ports.havana; w.ship.cargo = { guns: 10, sugar: 5 }; p.suspicion = 0; p.policy = 'warrant'; let s = null; for (let i = 0; i < 400; i++) { s = customsStop(w, p); if (s && (!kind || kind(s))) return [w, p, s]; } throw new Error('never stopped'); };
  it('sends every kind of officer, each with a face that tells', () => { const seen = new Set(); const w = make(), p = w.ports.havana; w.ship.cargo = { guns: 10 }; for (let i = 0; i < 300; i++) { const s = customsStop(w, p); if (s) seen.add(s.look); } expect(seen.size).toBe(OFFICERS.reduce((n, o) => n + o.look.length, 0)); });
  it('is settled by reading him', () => {
    { const [w, p, s] = caught((x) => x.take === 1); expect(customsChoice(w, p, s, 'small').ok).toBe(true); expect(w.ship.cargo.guns).toBe(10); }
    { const [w, p, s] = caught((x) => x.take === 2); expect(customsChoice(w, p, s, 'small')).toMatchObject({ ok: false, again: true }); expect(w.ship.cargo.guns).toBe(10); expect(customsChoice(w, p, s, 'handsome').ok).toBe(true); }
    { const [w, p, s] = caught((x) => x.take === 0); expect(customsChoice(w, p, s, 'handsome').ok).toBe(false); expect(w.ship.cargo.guns).toBeUndefined(); }
  });
  it('asks only what the papers say, and a sharp man takes no slips', () => {
    for (let i = 0; i < 40; i++) { const [, , s] = caught(); expect(s.papers.ask).toHaveLength(3); for (const q of s.papers.ask) { expect(new Set(q.options).size).toBe(3); expect(s.papers.text).toContain(q.options[q.right]); } }
    { const [w, p, s] = caught((x) => x.sharp); expect(customsChoice(w, p, s, 'papers', 0).ok).toBe(true); expect(customsChoice(w, p, s, 'papers', 1).ok).toBe(false); }
    { const [w, p, s] = caught((x) => !x.sharp); expect(customsChoice(w, p, s, 'papers', 1).ok).toBe(true); }
  });
});

describe('the price book', () => {
  it('holds what you have seen and heard, and says where to go', () => { const w = make(); askPrices(w, 'port_royale'); expect(Object.keys(w.priceBook)).toHaveLength(4); w.time.totalDays += 9; const b = bestKnown(w, 'sugar', 'port_royale'); expect(b.price).toBe(priceFor(b.port, 'sugar', 'sell')); expect(b.age).toBe(9); const l = World.deserialize(w.serialize()); expect(Object.keys(l.priceBook)).toHaveLength(4); });
  it('a plundered route costs the lading and no more', () => {
    const w = make(); askPrices(w, 'port_royale'); askPrices(w, 'barbados'); const r = knownRoutes(w)[0]; w.player.gold = 99999; createTradeRoute(w, { from: r.from, to: r.to, goodId: r.good.id }); const had = w.player.gold; w.rng.next = () => 0; w.time.totalDays += 12; tradeRouteTick(w, 12);
    const lost = had - w.player.gold, n = lost / priceFor(w.ports[r.from], r.good.id, 'buy'); expect(w.tradeRoutes[0].note).toMatch(/Plundered/); expect(n).toBeGreaterThan(0.9); expect(n).toBeLessThan(w.tradeRoutes[0].qty + 0.1);
  });
  it('a route pays its ship back within two years, and pays what the desk said', () => {
    const w = make(); askPrices(w, 'port_royale'); askPrices(w, 'barbados'); const r = knownRoutes(w)[0]; w.player.gold = 99999; const g0 = w.player.gold; createTradeRoute(w, { from: r.from, to: r.to, goodId: r.good.id }); const had = w.player.gold; w.rng.next = () => 0.5; w.time.totalDays += 12; tradeRouteTick(w, 12);
    expect(w.player.gold - had).toBe(w.tradeRoutes[0].profit); expect(w.player.gold - had).toBeGreaterThan(r.run * 0.5); for (let i = 0; i < 8; i++) { w.time.totalDays += 12; tradeRouteTick(w, 12); } expect(w.player.gold).toBeGreaterThan(g0);
  });
  it('offers routes worth sending a ship on', () => { const w = make(); askPrices(w, 'port_royale'); askPrices(w, 'barbados'); const r = knownRoutes(w); expect(r.length).toBeGreaterThan(2); for (const x of r) expect(x.gain).toBeGreaterThan(0); w.player.gold = 99999; const c = createTradeRoute(w, { from: r[0].from, to: r[0].to, goodId: r[0].good.id }); expect(c.ok).toBe(true); const g = w.player.gold; for (let i = 0; i < 8; i++) { w.time.totalDays += 12; tradeRouteTick(w, 12); } expect(c.route.runs).toBe(8); expect(w.player.gold).not.toBe(g); });
});
