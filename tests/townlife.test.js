import { describe, it, expect } from 'vitest';
import { NullEngine, Scene, TransformNode } from '@babylonjs/core';
import lore from '../src/data/lore.json';
import { World } from '../src/sim/world.js';
import { PORTS } from '../src/sim/content.js';
import { RNG } from '../src/core/rng.js';
import { harbourHail, townNews, townLine, townTalk, townName } from '../src/sim/gossip.js';
import { declareWar } from '../src/sim/politics.js';
import { NavGrid, appetite, createTownLife, townSpots } from '../src/render/townlife.js';
import { BRINK, COURSE, HarbourBoats, STORE, planHarbour, porter, trackOf } from '../src/render/harbourlife.js';
import { toolFor, pieceFor } from '../src/render/tools.js';
import { pitches } from '../src/render/furnish.js';
import { generateTownLayout, walkHeightAt } from '../src/render/port.js';
import { townProfile, ROLE_BEHAVIOUR } from '../src/sim/towns.js';

const world = new World({ seed: 5 });

describe('selling off the ground', () => {
  it('fills the open side of a rich square, and keeps off the road, the market, the well and the performers', () => {
    let rich = 0;
    for (const p of PORTS.filter((q) => q.type === 'port')) {
      const l = generateTownLayout(p), prof = townProfile(p), m = l.buildings.find((b) => b.open), sq = l.plan.square, got = pitches(l, prof); if (prof.wealth >= 4) rich = Math.max(rich, got.length);
      expect(pitches(l, prof), p.id).toEqual(got);
      for (const [i, o] of got.entries()) {
        expect(Math.abs(o.x), p.id).toBeGreaterThan(5); expect(Math.hypot(o.x - l.plan.well.x, o.z - l.plan.well.z), p.id).toBeGreaterThan(5); expect(Math.hypot(o.x - 3, o.z - (sq.z + sq.d * 0.24)), p.id).toBeGreaterThan(6);
        if (m) expect(Math.abs(o.x - m.x) > m.w / 2 + 2 || Math.abs(o.z - m.z) > m.d / 2 + 2, p.id).toBe(true);
        for (const e of got.slice(i + 1)) expect(Math.hypot(o.x - e.x, o.z - e.z), p.id).toBeGreaterThan(4);
      }
    }
    expect(rich).toBeGreaterThan(3); expect(pitches({ ...generateTownLayout(PORTS[0]), isVillage: true }, { wealth: 4 })).toEqual([]);
  });
});

describe('stone underfoot', () => {
  it('comes to a town as it grows', () => {
    const dirt = (eraId, id) => generateTownLayout(new World({ seed: 5, eraId }).ports[id]).plan.dirt;
    expect(dirt('1600', 'santo_domingo')).toBe(false); expect(dirt('1630', 'barbados')).toBe(true); expect(dirt('1680', 'barbados')).toBe(false); expect(dirt('1680', 'nevis')).toBe(true); expect(dirt('1680', 'tortuga')).toBe(true);
  });
});

describe('hands at work', () => {
  it('hold the tool for the job, and put it down to walk', () => {
    const yard = { type: 'yard', state: 'workChop' }, bench = { type: 'yard', state: 'workFix' }, post = { type: 'post', state: 'workFix' };
    expect(toolFor('carpenter', yard, 'workChop')).toBe('hatchet'); expect(toolFor('blacksmith', yard, 'workChop')).toBe('hammer'); expect(toolFor('carpenter', bench, 'workFix')).toBe('hammer');
    expect(toolFor('carpenter', yard, 'walk', true)).toBe(null); expect(toolFor('salter', post, 'workCarry', true)).toBe('rake'); expect(toolFor('salter', { type: 'home' }, 'interact')).toBe(null);
    expect(pieceFor(yard)).toBe('trestle'); expect(pieceFor(bench)).toBe('plank'); expect(pieceFor(post, 'fisher')).toBe('net'); expect(pieceFor(post, 'miller')).toBe(null);
  });
  it('find room in the yard clear of the lumber', () => {
    for (const p of PORTS.filter((q) => q.type === 'port').slice(0, 14)) {
      const l = generateTownLayout(p); l.clutter = [{ x: l.points.shipwright?.x || 0, z: (l.points.shipwright?.z || 0) + 1, r: 1.2 }];
      const nav = new NavGrid((x, z) => walkHeightAt(l, x, z) > 1.2 && !l.obstacles.some((o) => Math.abs(x - o.x) < o.w / 2 + 0.35 && Math.abs(z - o.z) < o.d / 2 + 0.35)), yard = townSpots(l, townProfile(p), [], nav, new RNG(p.id)).filter((s) => s.type === 'yard');
      for (const s of yard) for (const c of l.clutter) expect(Math.hypot(s.x - c.x, s.z - c.z), p.id).toBeGreaterThan(c.r);
    }
  });
});

describe('street talk', () => {
  it('gives every settlement its own lore and every trade something to say', () => {
    for (const p of PORTS) expect(lore.ports[p.id]?.length, p.id).toBeGreaterThanOrEqual(2);
    for (const r of Object.keys(ROLE_BEHAVIOUR)) if (!['governor', 'daughter'].includes(r)) expect(lore.trades[r]?.length, r).toBeGreaterThan(0);
  });
  it('reports the running simulation', () => {
    const w = new World({ seed: 9 }), port = Object.values(w.ports).find((p) => p.owner === 'France' && p.isPort);
    w.politics.wars = []; expect(townNews(w, port).some((n) => n.topic === 'war')).toBe(false);
    declareWar(w, 'France', 'Spain'); expect(townNews(w, port).some((n) => n.topic === 'war' && /Spain/.test(n.text))).toBe(true);
    port.blockade = true; expect(townNews(w, port).some((n) => n.topic === 'blockade')).toBe(true);
  });
  it('always produces finished sentences', () => {
    const rng = new RNG(1, 'talk');
    for (const p of Object.values(world.ports)) for (let i = 0; i < 12; i++) for (const s of [townLine(world, p, 'sailor', rng), ...townTalk(world, p, rng), townName(p.owner, i % 2, i)]) { expect(s).toBeTruthy(); expect(s).not.toMatch(/undefined|null|NaN|\[object/); }
  });
});

describe('daily round', () => {
  it('works by day, drinks in the evening and sleeps at night', () => {
    expect(appetite('vendor', 'stall', 10)).toBeGreaterThan(appetite('vendor', 'tavern', 10));
    expect(appetite('merchant', 'home', 2)).toBeGreaterThan(appetite('merchant', 'tavern', 2));
    expect(appetite('drunk', 'tavern', 23)).toBeGreaterThan(appetite('drunk', 'home', 23));
    expect(appetite('sailor', 'cargo', 12, 0.9)).toBe(0); expect(appetite('sailor', 'home', 12, 0.9)).toBeGreaterThan(0);
  });
  it.each(['tortuga', 'havana', 'port_royale', 'darien_village', 'mission_san_luis', 'roatan_haven'])('%s: people can walk between everything there is to do', (id) => {
    const port = world.ports[id], layout = generateTownLayout(PORTS.find((p) => p.id === id)), prof = townProfile(port, world);
    const hits = (x, z, pad) => layout.obstacles.some((o) => Math.abs(x - o.x) < o.w / 2 + pad && Math.abs(z - o.z) < o.d / 2 + pad);
    const nav = new NavGrid((x, z) => walkHeightAt(layout, x, z) > 1.2 && !hits(x, z, 0.35)), spots = townSpots(layout, prof, [], nav, new RNG(1, 'x'));
    expect(spots.length).toBeGreaterThan(14);
    const from = spots.find((s) => s.type === 'chat'); let lost = 0;
    for (const s of spots) { const p = nav.path(from, s); if (!p) { lost++; continue; } let at = from; for (const n of p.slice(0, -1)) { expect(nav.free(n.x, n.z)).toBe(true); at = n; } expect(Math.hypot((p.at(-1) || at).x - s.x, (p.at(-1) || at).z - s.z)).toBeLessThan(8); }
    expect(lost / spots.length).toBeLessThan(0.1);
  });
});

describe('the harbour', () => {
  const plans = PORTS.map((p) => { const layout = generateTownLayout(world.ports[p.id]); return { p, layout, plan: planHarbour(layout, { rich: 3 }) }; });
  it('puts everyone on something solid, with the anglers over the water', () => {
    for (const { p, layout, plan } of plans) {
      expect(plan.hands.filter((h) => h.hails).length, p.id).toBe(1);
      for (const h of plan.hands) for (const q of h.posts) { expect(walkHeightAt(layout, q.x, q.z), `${p.id} ${h.role} ${q.x},${q.z}`).toBeGreaterThan(1.2); if (q.state === 'angle') { const x = q.x + Math.sin(q.yaw) * 2, z = q.z + Math.cos(q.yaw) * 2; expect(walkHeightAt(layout, x, z), `${p.id} fishing in ${x},${z}`).toBeLessThan(1.2); } }
    }
  });
  it('leaves the captain a way up the pier', () => {
    for (const { p, plan } of plans) for (let z = 45; z < 84; z += 0.5) expect(plan.clutter.some((c) => Math.hypot(c.x, c.z - z) < c.r + 1), `${p.id} ${z}`).toBe(false);
  });
  it('keeps the boats off the pier, the flagship and each other', () => {
    const track = trackOf(COURSE); for (const q of track) { expect(q.x).toBeLessThan(4); expect(q.z).toBeGreaterThan(85.5); }
    const lap = track.length * 0.5 / 1.15 + 22, me = { track, lap }, at = (b, t) => { const u = HarbourBoats.prototype.place.call(me, b, t); return track[Math.floor(u.u) % track.length]; };
    let near = 1e9; for (let t = 0; t < lap; t += 0.5) { const a = at({ at: 0 }, t), b = at({ at: 0.5 }, t); near = Math.min(near, Math.hypot(a.x - b.x, a.z - b.z)); } expect(near).toBeGreaterThan(5);
    expect(plans.filter(({ plan }) => plan.boats.length > 1).length).toBeGreaterThan(plans.length * 0.7);
  });
  it('has porters who empty one boat and fill the next, and never drop or conjure a cask', () => {
    for (const { p, layout } of plans) for (const [x, z] of [...STORE, ...BRINK]) expect(walkHeightAt(layout, x, z), `${p.id} ${x},${z}`).toBeGreaterThan(1.2);
    for (const j of [0, 1]) {
      for (const landing of [true, false]) { let last = porter(j, 0, landing); for (let t = 0; t < 40; t += 0.1) { const w = porter(j, t, landing); expect(Math.hypot(w.x - last.x, w.z - last.z)).toBeLessThan(0.2); expect(w.cask).toBeGreaterThanOrEqual(last.cask); expect(w.cask - last.cask).toBeLessThan(0.2); last = w; } expect(porter(j, 21, landing).cask).toBe(2); }
      for (const landing of [true, false]) { const end = porter(j, 40, landing), next = porter(j, 0, !landing); expect([end.x, end.z]).toEqual([next.x, next.z]); }
    }
  });
  it('is met by an officer who has read the ship right', () => {
    const w = new World({ seed: 7 }); w.giveStartingShip('sloop'); const port = w.ports.havana; w.ship.hull = w.ship.hullMax; w.ship.crew = w.ship.crewMax;
    expect(harbourHail(w, port)[0]).toContain(w.ship.name); expect(harbourHail(w, port).length).toBeGreaterThan(1); expect(harbourHail(w, port).join(' ')).not.toMatch(/undefined|NaN/);
    w.ship.hull = w.ship.hullMax * 0.3; expect(harbourHail(w, port)[1]).toMatch(/shipwright/); w.ship.hull = w.ship.hullMax; w.ship.crew = 2; expect(harbourHail(w, port).join(' ')).toMatch(/short of hands/);
  });
});

describe('ground that is taken for a while', () => {
  const town = (hour = null) => {
    const port = world.ports.port_royale, layout = generateTownLayout(PORTS.find((p) => p.id === 'port_royale')), prof = townProfile(port, world), scene = new Scene(new NullEngine()), root = new TransformNode('town', scene);
    layout.buildings = layout.buildings.filter((b) => b.type !== 'shipwright'); // his trestle wants the asset library
    const hits = (x, z, pad = 0.9) => layout.obstacles.some((o) => Math.abs(x - o.x) < o.w / 2 + pad && Math.abs(z - o.z) < o.d / 2 + pad);
    const life = createTownLife({ scene, root, layout, prof, port, seats: [], heightAt: (x, z) => walkHeightAt(layout, x, z), hits }), sq = layout.plan.square;
    const body = () => ({ root, distance: 999, state: 'idle', setState(s) { this.state = s; }, setBaseState() {}, setEnabled() {}, setPosition() {}, setRotation() {}, update() {}, playAction() {} });
    life.ctx.world = world; if (hour != null) { life.ctx.hour = hour; life.ctx.night = hour >= 21.5 || hour < 5.5; } ['vendor', 'merchant', 'dockworker', 'sailor', 'patrician', 'child', 'vendor', 'merchant', 'drunk', 'courtier'].flatMap((r) => [r, r, r, r]).forEach((role, i) => life.add({ character: body(), role, x: sq.x + (i % 7) - 3, z: sq.z + (i % 5) - 2 }));
    return { life, run(seconds, see = () => {}) { for (let t = 0; t < seconds; t += 1 / 20) { life.update(1 / 20); see(t); } } };
  };
  it('go to bed by degrees, and whoever starts the night indoors is not to be met at his door', () => {
    const out = [20, 21, 22, 23, 23.9].map((h) => town(h).life.agents.filter((a) => !a.inside).length);
    for (let i = 1; i < out.length; i++) expect(out[i]).toBeLessThanOrEqual(out[i - 1]); expect(out[0]).toBeGreaterThan(out[2]); expect(out[2]).toBeGreaterThan(out[4]); expect(out[4]).toBeLessThan(out[0] / 2);
    const { life } = town(23.9), abed = life.agents.find((a) => a.mode === 'inside'); expect(abed.inside).toBe(true); expect(life.addressable({ x: abed.x, z: abed.z }, 0.01)).toBe(null);
  });
  const inside = (life, q, r = q.r) => life.agents.filter((a) => !a.inside && Math.hypot(a.x - q.x, a.z - q.z) < r);
  it('is left to two people with swords out, who are watched from the edge', () => {
    const { life, run } = town(); run(5); const chat = life.spots.filter((s) => s.type === 'chat' && s.user).map((s) => s)[0], bout = { x: chat.x, z: chat.z, r: 2.5 }; expect(inside(life, bout).length).toBeGreaterThan(0);
    life.makeRoom({ x: bout.x, z: bout.z }, 0, 6); let worst = 0; run(40, (t) => { if (t > 5) worst = Math.max(worst, inside(life, bout, 2.2).length); }); expect(worst).toBe(0);
    const eyes = life.agents.filter((a) => a.mode === 'do' && a.spot?.type === 'watch'); expect(eyes.length).toBeGreaterThan(1);
    for (const a of eyes) { const b = Math.atan2(a.x - bout.x, a.z - bout.z); expect(Math.abs(b)).toBeGreaterThan(0.8); } // nobody stands in front of the camera
    life.makeRoom(null); expect(life.ctx.bout).toBe(null); expect(life.spots.some((s) => s.type === 'watch')).toBe(false); expect(life.agents.some((a) => a.spot?.type === 'watch')).toBe(false); run(60); expect(life.agents.some((a) => a.mode === 'do' && a.spot)).toBe(true);
  });
  it('is not shared with a sentry at his post, nor stood on by onlookers', () => {
    const { life, run } = town(), chat = life.spots.find((s) => s.type === 'chat'), post = { x: chat.x, z: chat.z, stationary: true }; life.ctx.others = [post]; run(60); let worst = 0; run(90, () => { worst = Math.max(worst, life.agents.filter((a) => a.mode === 'do' && Math.hypot(a.x - post.x, a.z - post.z) < 0.6).length); }); expect(worst).toBe(0);
    const places = [{ type: 'watch', x: post.x + 0.3, z: post.z, yaw: 0, state: 'idle', user: null }, { type: 'watch', x: post.x + 2, z: post.z, yaw: 0, state: 'idle', user: null }]; life.gather(places, true); expect(places.length).toBe(1);
  });
  it('is not talked across while a play or a drill is on', () => {
    const { life, run } = town(); run(5); const chat = life.spots.find((s) => s.type === 'chat' && s.user), ring = { x: chat.x, z: chat.z, r: 2.6 };
    life.keepOff(ring); let worst = 0; run(60, (t) => { if (t > 6) worst = Math.max(worst, inside(life, ring, 2).filter((a) => a.mode === 'do').length); }); expect(worst).toBe(0); life.keepOff(null);
  });
});
