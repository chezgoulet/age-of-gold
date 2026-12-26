// Animals. Bodies come from tools/build-world-fauna.py as skinned meshes with a
// plain bone list; every gait here is a handful of sines, sampled once into the
// same matrix textures the townsfolk use, so a whole menagerie costs one or two
// draws per species.
import '@babylonjs/loaders/glTF/index.js';
import { LoadAssetContainerAsync, Matrix, Quaternion, Vector3, RawTexture, Texture, Engine, BakedVertexAnimationManager } from '@babylonjs/core';
import { Crowd, hashSeed } from './people.js';

const BASE = `${import.meta.env?.BASE_URL || './'}assets/world/fauna/`;
export const SPECIES = ['goat', 'pig', 'dog', 'cat', 'donkey', 'cow', 'monkey', 'hen', 'rooster', 'pigeon', 'gull', 'pelican', 'egret', 'flamingo', 'macaw', 'gull_fly', 'pelican_fly', 'frigate_fly', 'macaw_fly', 'iguana', 'turtle', 'crab', 'dolphin', 'shark', 'whale', 'manta',
  'deer', 'jaguar', 'tapir', 'agouti', 'coati', 'crocodile', 'seal', 'manatee', 'flyfish', 'parrot_fly', 'egret_fly',
  'doe', 'fawn', 'tapirling', 'piglet', 'kid', 'calf', 'foal', 'puppy', 'chick'];
const lib = { scene: null, animals: new Map(), loading: null };
const sin = Math.sin, cos = Math.cos, PI = Math.PI, TAU = PI * 2, up = (v) => Math.max(0, v);

// clip -> [seconds, (p: 0..1, bone(name, x, y, z), lift(y, z), info) => void]. Angles are
// about the model's own axes: +x nods the nose down, +y turns left, +z rolls.
const leg = (b, side, front, ph, k) => {
  const U = front ? 'fu' : 'hu', L = front ? 'fl' : 'hl', F = front ? 'ff' : 'hf', a = sin(ph) * k, fold = up(cos(ph)) * k;
  b(`${U}.${side}`, -a * 0.85 + (front ? -fold * 0.25 : 0)); b(`${L}.${side}`, front ? fold * 0.95 : fold * 0.85 - a * 0.1); b(`${F}.${side}`, front ? fold * 0.75 : -fold * 0.65);
};
const GAITS = {
  quad: {
    idle: [4, (p, b) => { const a = p * TAU; b('neck', 0.05 * sin(a), 0.16 * sin(a)); b('head', 0.06 * sin(a * 2 + 1), 0.12 * sin(a + 0.6)); b('tail', 0.1 * sin(a * 2), 0.42 * sin(a * 3)); b('tail2', 0, 0.35 * sin(a * 3 - 0.8)); }],
    walk: [1.1, (p, b, m) => { const a = p * TAU; m(0.006 * sin(a * 2)); leg(b, 'L', true, a, 0.42); leg(b, 'R', true, a + PI, 0.42); leg(b, 'L', false, a + PI * 0.55, 0.4); leg(b, 'R', false, a + PI * 1.55, 0.4); b('neck', 0.045 * sin(a * 2)); b('chest', 0, 0.035 * sin(a)); b('tail', 0.12, 0.2 * sin(a)); b('tail2', 0, 0.2 * sin(a - 0.7)); }],
    run: [0.5, (p, b, m) => { const a = p * TAU; m(0.03 * sin(a)); b('hips', 0.09 * sin(a)); b('chest', -0.14 * sin(a)); leg(b, 'L', true, a, 0.85); leg(b, 'R', true, a + 0.7, 0.85); leg(b, 'L', false, a + PI * 0.9, 0.85); leg(b, 'R', false, a + PI * 0.9 + 0.6, 0.85); b('neck', 0.12 * sin(a + 1)); b('tail', 0.55, 0); }],
    // Watching: head high and quite still. Creeping: belly low, shoulders working. Lying: legs folded under.
    alert: [3, (p, b) => { const a = p * TAU, ear = up(sin(a * 3)) * (p < 0.3 ? 1 : 0); b('neck', -0.12); b('head', 0.06, 0.05 * sin(a) + 0.08 * ear); b('tail', -0.3 * ear, 0.12 * ear); }],
    creep: [1.5, (p, b, m, i) => { const a = p * TAU; m(-i.leg * 0.16 + 0.006 * sin(a * 2)); for (const s of ['L', 'R']) { const o = s === 'L' ? 0 : PI; leg(b, s, true, a + o, 0.34); leg(b, s, false, a + PI * 0.55 + o, 0.34); } b('neck', 0.34); b('head', -0.3); b('chest', 0, 0.05 * sin(a)); b('tail', 0.2, 0.1 * sin(a)); b('tail2', 0, 0.3 * sin(a * 2)); }],
    lie: [5, (p, b, m, i) => { const a = p * TAU; m(-i.belly * 0.95 + 0.004 * i.length * sin(a)); for (const s of ['L', 'R']) { b(`fu.${s}`, -0.95); b(`fl.${s}`, 2.35); b(`ff.${s}`, 0.1); b(`hu.${s}`, -1.05); b(`hl.${s}`, 2.0); b(`hf.${s}`, -2.35); } b('neck', 0.1 + 0.05 * sin(a), 0.3 * sin(a)); b('head', 0.08, 0.15 * sin(a + 1)); b('tail', 0, 0.3 * sin(a * 2)); }],
    feed: [4, (p, b) => { const a = p * TAU; b('neck', 1.15 + 0.05 * sin(a * 2)); b('head', 0.18 + 0.09 * sin(a * 6), 0.12 * sin(a)); b('chest', 0.07); b('tail', 0, 0.4 * sin(a * 3)); b('tail2', 0, 0.3 * sin(a * 3 - 0.8)); }],
    // A fawn that hopes not to be there: legs under, chin and neck along the ground, and nothing moving but its breath.
    hide: [4, (p, b, m, i) => { const a = p * TAU; m(-i.belly + 0.003 * i.length * sin(a)); for (const s of ['L', 'R']) { b(`fu.${s}`, -0.95); b(`fl.${s}`, 2.35); b(`ff.${s}`, 0.1); b(`hu.${s}`, -1.05); b(`hl.${s}`, 2.0); b(`hf.${s}`, -2.35); } b('neck', 0.95); b('head', -0.55); b('tail', 0.3); }],
    // Young things: butting at the udder with the tail going like a pump, and all four feet off the ground for no reason.
    suck: [1.2, (p, b) => { const a = p * TAU, butt = Math.pow(up(sin(a)), 4); b('neck', 0.34 + 0.2 * butt); b('head', -0.62 - 0.12 * butt, 0.1 * sin(a * 2)); b('chest', 0.05 * butt); b('tail', -0.5, 0.7 * sin(a * 5)); b('tail2', 0, 0.5 * sin(a * 5 - 0.8)); }],
    gambol: [0.62, (p, b, m, i) => { const a = p * TAU, air = up(sin(a)); m(i.leg * 0.42 * air); b('hips', 0.2 * sin(a + 0.9), 0.12 * sin(a)); b('chest', -0.12 * sin(a)); leg(b, 'L', true, a, 0.62); leg(b, 'R', true, a + 0.35, 0.62); leg(b, 'L', false, a + PI * 0.85, 0.7); leg(b, 'R', false, a + PI * 0.85 + 0.4, 0.7); b('neck', -0.2 * air, 0.2 * sin(a)); b('head', 0.15 * sin(a), 0.2 * sin(a + 1)); b('tail', -0.9, 0.4 * sin(a * 2)); }],
  },
  bird: {
    idle: [3, (p, b) => { const a = p * TAU, look = Math.round(2 * sin(a)) * 0.3; b('head', 0, look, 0); b('neck', 0.05 * sin(a), look * 0.3); b('tail', 0.06 * sin(a * 2)); }],
    walk: [0.7, (p, b, m) => { const a = p * TAU, bob = 0.16 * sin(a * 2); m(0.004 * sin(a * 2)); for (const [s, o] of [['L', 0], ['R', PI]]) { const f = up(cos(a + o)); b(`hu.${s}`, -0.5 * sin(a + o) - f * 0.3); b(`hl.${s}`, f * 0.9); b(`hf.${s}`, -f * 0.4 + 0.3 * sin(a + o)); } b('neck', bob); b('head', -bob * 1.2); }],
    run: [0.38, (p, b, m) => { const a = p * TAU; m(0.01 * sin(a * 2)); b('hips', 0.16); for (const [s, o] of [['L', 0], ['R', PI]]) { const f = up(cos(a + o)); b(`hu.${s}`, -0.8 * sin(a + o) - f * 0.4 - 0.16); b(`hl.${s}`, f * 1.2); b(`hf.${s}`, -f * 0.4); } b('neck', 0.3); b('head', -0.4); }],
    feed: [2.4, (p, b) => { const a = p * TAU, d = Math.pow(up(sin(a)), 0.6), peck = d * 0.16 * sin(a * 7); b('hips', 0.62 * d); for (const s of ['L', 'R']) b(`hu.${s}`, -0.62 * d); b('neck', 0.85 * d + peck); b('neck2', 0.7 * d); b('head', 0.15 * d + peck); }],
  },
  flyer: {
    flap: [0.62, (p, b, m) => { const a = p * TAU, w = sin(a); m(-0.05 * sin(a - 0.4)); for (const [s, k] of [['L', 1], ['R', -1]]) { b(`w1.${s}`, 0, 0, k * (0.18 + 0.62 * w)); b(`w2.${s}`, 0, 0, k * 0.42 * sin(a - 0.7)); b(`w3.${s}`, 0, -k * 0.18 * up(-w), k * 0.5 * sin(a - 1.3)); } b('tail', 0.07 * sin(a - 1)); b('head', 0.04 * sin(a)); }],
    glide: [5, (p, b) => { const a = p * TAU; for (const [s, k] of [['L', 1], ['R', -1]]) { b(`w1.${s}`, 0, 0, k * (0.2 + 0.035 * sin(a * 2 + k))); b(`w2.${s}`, 0, 0, -k * 0.1); b(`w3.${s}`, 0, 0, -k * (0.14 + 0.05 * sin(a * 3))); } b('head', 0.12, 0.25 * sin(a)); b('tail', 0, 0, 0.14 * sin(a * 2)); }],
  },
  swim: {
    // Whales and dolphins beat up and down, sharks side to side.
    swim: [1.6, (p, b, m, i) => { const a = p * TAU, k = i.lateral ? 1 : 0, v = (amp, ph) => (k ? [0, amp * sin(a - ph), 0] : [amp * sin(a - ph), 0, 0]); b('head', ...v(0.05, -0.4)); b('tail1', ...v(0.13, 0.5)); b('tail2', ...v(0.22, 1.1)); b('tail3', ...v(0.34, 1.8)); if (!k) m(0.03 * i.length * 0.3 * sin(a)); }],
  },
  manta: { swim: [2.8, (p, b, m) => { const a = p * TAU; m(-0.08 * sin(a - 0.5)); for (const [s, k] of [['L', 1], ['R', -1]]) { b(`w1.${s}`, 0, 0, k * 0.34 * sin(a)); b(`w2.${s}`, 0.1 * cos(a), 0, k * 0.5 * sin(a - 0.8)); } b('tail1', 0.08 * sin(a), 0.1 * sin(a)); b('tail2', 0, 0.2 * sin(a - 1)); }] },
  crawl: {
    idle: [4, (p, b) => { const a = p * TAU, n = up(sin(a * 4)) * (p < 0.4 ? 1 : 0); b('neck', -0.16 - 0.22 * n); b('head', 0.06, 0.2 * sin(a)); b('tail2', 0, 0.12 * sin(a)); b('tail3', 0, 0.18 * sin(a - 0.6)); }],
    walk: [0.9, (p, b) => { const a = p * TAU, w = sin(a); b('hips', 0, 0.14 * w); b('chest', 0, -0.3 * w); b('neck', -0.05, 0.16 * w); for (let i = 1; i < 5; i++) b(`tail${i}`, 0, 0.24 * sin(a - i * 0.8)); for (const [s, k] of [['L', 1], ['R', -1]]) { const q = k * w; b(`fu.${s}`, 0, -0.55 * q, k * 0.3 * up(cos(a) * k)); b(`hu.${s}`, 0, 0.55 * q, k * 0.3 * up(-cos(a) * k)); } }],
  },
  turtle: {
    idle: [6, (p, b) => { const a = p * TAU; b('neck', 0.1 * sin(a), 0.2 * sin(a)); }],
    walk: [2.6, (p, b, m) => { const a = p * TAU; m(0.02 * up(sin(a))); b('hips', -0.05 * up(sin(a))); for (const [s, k] of [['L', 1], ['R', -1]]) { b(`fu.${s}`, 0, -k * 0.5 * cos(a), k * 0.24 * up(-sin(a))); b(`fl.${s}`, 0, -k * 0.2 * cos(a - 0.5)); b(`hu.${s}`, 0, k * 0.24 * cos(a + 1)); } b('neck', -0.14 * sin(a)); }],
    swim: [2.4, (p, b, m) => { const a = p * TAU; m(-0.03 * sin(a)); for (const [s, k] of [['L', 1], ['R', -1]]) { b(`fu.${s}`, 0.18 * cos(a), 0, k * 0.62 * sin(a)); b(`fl.${s}`, 0, 0, k * 0.42 * sin(a - 0.8)); b(`hu.${s}`, 0, k * 0.2 * sin(a)); } b('neck', -0.12); }],
  },
  seal: {
    idle: [7, (p, b) => { const a = p * TAU, h = up(sin(a)); b('chest', -0.1 * h); b('neck', -0.3 * h, 0.3 * sin(a * 2) * h); b('head', 0.1 - 0.1 * h, 0.25 * sin(a * 2 + 0.6) * h); b('tail2', 0.06 * sin(a * 3)); for (const [s, k] of [['L', 1], ['R', -1]]) b(`fu.${s}`, 0.1 * h, 0, k * 0.12 * up(sin(a * 3 + k))); }],
    // A caterpillar's gallop: chest thrown up and forward, the rest hauled after it.
    walk: [0.9, (p, b, m) => { const a = p * TAU; m(0.06 * up(sin(a)), 0.05 * sin(a)); b('hips', 0.2 * sin(a)); b('chest', -0.42 * sin(a - 0.5)); b('neck', -0.2 + 0.25 * sin(a - 1)); b('tail1', -0.3 * sin(a - 0.4)); b('tail2', 0.25 * sin(a - 0.9)); for (const [s, k] of [['L', 1], ['R', -1]]) b(`fu.${s}`, 0, k * 0.7 * sin(a), k * 0.3 * up(sin(a))); }],
    swim: [1.8, (p, b) => { const a = p * TAU; b('chest', 0, 0.06 * sin(a)); b('tail1', 0, 0.28 * sin(a - 1)); b('tail2', 0, 0.45 * sin(a - 1.8)); for (const [s, k] of [['L', 1], ['R', -1]]) b(`fu.${s}`, 0.1 * sin(a), k * 0.6); }],
  },
  flyfish: { glide: [0.24, (p, b) => { const a = p * TAU; b('tail1', 0, 0.4 * sin(a)); b('head', 0, 0.05 * sin(a)); for (const [s, k] of [['L', 1], ['R', -1]]) b(`w1.${s}`, 0, 0, k * (0.24 + 0.05 * sin(a * 2))); }] },
  crab: {
    idle: [3, (p, b) => { const a = p * TAU; for (const [s, k] of [['L', 1], ['R', -1]]) { b(`fu.${s}`, 0, k * 0.12 * sin(a + k)); b(`fl.${s}`, -0.2 * up(sin(a * 2 + k))); } }],
    walk: [0.45, (p, b) => { const a = p * TAU; for (const [s, k] of [['L', 1], ['R', -1]]) { for (let i = 1; i < 5; i++) { const q = a + i * PI * 0.5 + (k > 0 ? 0 : PI); b(`g${i}u.${s}`, 0, 0, k * 0.34 * sin(q)); b(`g${i}l.${s}`, 0, 0, k * 0.4 * cos(q)); } b(`fu.${s}`, 0, -k * 0.2); } }],
  },
};
const FPS = 30;

/** How high the underside hangs between the legs: what has to come down for the beast to lie on the ground. */
function bellyOf(a) {
  const f = a.info.bones.find((b) => b[0] === 'fu.L')?.[2], h = a.info.bones.find((b) => b[0] === 'hu.L')?.[2], P = a.container.meshes.find((m) => /lod0/.test(m.name) && m.getTotalVertices())?.getVerticesData('position'); if (!f || !h || !P) return 0;
  const lo = h[2] + (f[2] - h[2]) * 0.3, hi = h[2] + (f[2] - h[2]) * 0.75; let y = 1e9; for (let i = 0; i < P.length; i += 3) if (P[i + 2] > lo && P[i + 2] < hi && Math.abs(P[i]) < f[0] * 0.5 && P[i + 1] < y) y = P[i + 1]; return y < 1e8 ? y : 0;
}

function bakeAnimal(scene, a) {
  const { bones, kind } = a.info, clips = GAITS[kind], n = bones.length, idx = new Map(bones.map((b, i) => [b[0], i])), table = {}, frames = [];
  const info = { length: a.info.length, lateral: a.name === 'shark', leg: bones.find((b) => b[0] === 'fu.L')?.[2][1] || 0 };
  info.belly = bellyOf(a) || info.leg * 0.66;
  for (const [state, [sec, fn]] of Object.entries(clips)) {
    // Big bodies move slowly: stretch the cycle with size.
    const dur = kind === 'swim' ? sec * Math.sqrt(a.info.length / 2.3) : kind === 'flyer' && state === 'flap' ? sec * (0.6 + a.info.length) : sec, k = Math.max(4, Math.round(dur * FPS));
    table[state] = { start: frames.length, n: k, loop: true }; for (let i = 0; i <= k; i++) frames.push([fn, i / k]);
  }
  const data = new Float32Array(n * 16 * frames.length), world = bones.map(() => new Matrix()), q = new Quaternion(), local = new Matrix(), at = bones.map((b) => new Vector3(...b[2]));
  frames.forEach(([fn, p], f) => {
    const rot = new Map(); let ly = 0, lz = 0;
    fn(p, (name, x = 0, y = 0, z = 0) => { if (idx.has(name)) rot.set(name, [x, y, z]); }, (y, z = 0) => { ly = y; lz = z; }, info);
    bones.forEach((b, i) => { // rotate about the joint, then carry with the parent; a skinning matrix directly
      const r = rot.get(b[0]), h = at[i]; if (r) Quaternion.RotationYawPitchRollToRef(r[1], r[0], r[2], q); else q.set(0, 0, 0, 1);
      Matrix.FromQuaternionToRef(q, local); const rh = Vector3.TransformCoordinates(h, local); local.setTranslationFromFloats(h.x - rh.x, h.y - rh.y + (i ? 0 : ly), h.z - rh.z + (i ? 0 : lz));
      if (b[1]) local.multiplyToRef(world[idx.get(b[1])], world[i]); else world[i].copyFrom(local); world[i].copyToArray(data, (f * n + i) * 16);
    });
  });
  const tex = RawTexture.CreateRGBATexture(data, n * 4, frames.length, scene, false, false, Texture.NEAREST_NEAREST, Engine.TEXTURETYPE_FLOAT), mgr = new BakedVertexAnimationManager(scene); tex.name = `vat_${a.name}`; mgr.texture = tex;
  return { table, mgr, tex, hands: null };
}

export async function loadAnimals(scene) {
  if (lib.scene === scene && lib.loading) return lib.loading;
  lib.scene = scene; lib.animals.clear();
  lib.loading = (async () => {
    await Promise.all(SPECIES.map(async (name) => {
      const [info, c] = await Promise.all([fetch(`${BASE}${name}.json`).then((r) => r.json()), LoadAssetContainerAsync(`${BASE}${name}.glb`, scene, { pluginExtension: '.glb' })]);
      const m = c.materials[0]; m.twoSidedLighting = name === 'flyfish'; m.backFaceCulling = false; m.environmentIntensity = 0.6; m.specularIntensity = 0.35; if (m.bumpTexture) m.bumpTexture.level = /^(quad|bird)$/.test(info.kind) ? 0.45 : 0.75; for (const t of c.textures) t.anisotropicFilteringLevel = 4;
      lib.animals.set(name, { name, info: { ...info, scale: 1, female: false }, container: c, material: m, vat: null });
    })); return lib;
  })();
  return lib.loading;
}
export const animalsReady = () => lib.animals.size > 0;

/** Same renderer as the crowd, stocked from the menagerie. */
export class Herd extends Crowd {
  _lookup(name) { const a = lib.animals.get(name); a.vat ||= bakeAnimal(this.scene, a); return [a, a.vat]; }
  get near() { return 11; }
  animal(species, name, { scale = 1, tint = 1 } = {}) {
    const s = hashSeed(name), a = this.actor({ name, person: species, scale: scale * (0.92 + (s % 23) / 140) }), T = a.group.vat.table;
    a.kind = species; a.length = a.group.p.info.length * a.size; a.dye.set(tint, tint, tint); a.kin = 1; a.auto = false; a.play = (state) => { if (T[state]) a._go(state); }; a._go(T.idle ? 'idle' : T.glide ? 'glide' : 'swim', true);
    return a;
  }
}
