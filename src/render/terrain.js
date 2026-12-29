// Island terrain. One analytic height function describes every island (harbour
// bay, shelving beaches, wooded hills and mountains); it is baked into a grid
// that both the mesh and character grounding read, so feet meet the ground
// exactly. Shading is a PBR material whose albedo, normal and roughness are
// splatted from a texture array of photoscanned ground.
import { finish } from '../core/steps.js';
import {
  Mesh, VertexData, VertexBuffer, PBRMaterial, MaterialPluginBase, RawTexture2DArray,
  DynamicTexture, Texture, Constants, Color3, Vector4,
} from '@babylonjs/core';
import { hashString, clamp, RNG } from '../core/rng.js';
import { islandRadiusFor, isIsle, portPosition, portsNear, shoreDistance, harbourGap, projectLonLat } from '../sim/geography.js';
import { PORTS } from '../sim/content.js';
import { rangeHeight } from '../sim/ranges.js';

export const SEA_FLOOR = -16;
export const TOWN_Y = 2.2;
const LAYERS = 8;

const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

function hash2(ix, iz, seed) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise2(x, z, seed = 0) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  return lerp(lerp(hash2(ix, iz, seed), hash2(ix + 1, iz, seed), u), lerp(hash2(ix, iz + 1, seed), hash2(ix + 1, iz + 1, seed), u), v);
}
function fbm(x, z, seed, oct) {
  let v = 0, a = 0.5;
  for (let i = 0; i < oct; i++) { v += a * noise2(x, z, seed + i * 17); x = x * 2.03 + 11.3; z = z * 2.03 - 7.7; a *= 0.5; }
  return v / (1 - Math.pow(0.5, oct));
}

// What kind of coast each port stands on; anywhere not named is a high green island.
// low: flat shores of mangrove, pine and palmetto. dry: tan hills, cactus and thorn.
// cane: rolling country cleared for sugar.
const COAST = {
  low: 'bermuda florida_keys nassau nassau_haven eleuthera grand_bahama st_augustine mission_san_luis campeche yucatan_village mission_santa_cruz mosquito_village orinoco_village villa_hermosa vera_cruz',
  dry: 'coro curacao rio_de_la_hacha pearl_village margarita cumana st_martin st_eustatius maracaibo cartagena',
  cane: 'barbados antigua havana santo_domingo san_juan',
};
const LAND = {}; for (const k in COAST) for (const id of COAST[k].split(' ')) LAND[id] = k;
export const landOf = (id) => LAND[id] || 'high';
// relief and its spread in metres; clear: how much of the hills stands open; dry: how brown the ground is.
const KINDS = { high: { h: 40, dh: 34, up: 5, clear: 0, dry: 0 }, low: { h: 6, dh: 5, up: 1, clear: 0.2, dry: 0.15 }, dry: { h: 24, dh: 22, up: 3, clear: 0.2, dry: 1 }, cane: { h: 18, dh: 14, up: 2, clear: 0.24, dry: 0.25 } };

// The country between the ports: what grows there and how high it stands, by longitude and latitude.
const COUNTRY = [
  ['low', 7, [[-82, 28], [-81, 26], [-84.5, 30], [-88, 30.4], [-91, 29.5], [-95, 29], [-97.4, 26], [-97.5, 23], [-94, 18.2], [-92, 18.5], [-89.5, 21.2], [-87.4, 20.6], [-88.2, 18], [-83.6, 13.5], [-83.4, 15], [-81.4, 31], [-61.6, 9.2], [-78.6, 22.3]]],
  ['dry', 30, [[-71.9, 12.1], [-69.9, 11.6], [-75.3, 10], [-64, 10.6], [-71.2, 10.9]]],
  ['cane', 24, [[-83.5, 22.6], [-80, 22.6], [-77.6, 21.2], [-69.2, 18.5], [-66.4, 18.4], [-71.5, 9.3]]],
  ['high', 62, [[-79.5, 9.3], [-77.3, 8.7], [-83, 9.8], [-86.5, 15.7], [-88.4, 15.8], [-61.3, 10.6], [-96.6, 20], [-74.5, 20.3], [-73.6, 18.4]]],
  ['high', 105, [[-76.6, 20], [-77, 18.1], [-78, 18.3], [-71, 19.2], [-72.6, 19.6], [-73.8, 11.1], [-67, 10.5], [-68, 10.4]]],
].flatMap(([land, h, at]) => at.map(([lon, lat]) => ({ land, h, ...projectLonLat(lon, lat) })));
const HEIGHT = { low: 7, dry: 28, cane: 22, high: 60 };
for (const p of PORTS) if (!isIsle(p.id)) COUNTRY.push({ land: landOf(p.id), h: HEIGHT[landOf(p.id)], ...portPosition(p) });
/** What kind of country lies here, and how high its hills stand. */
const STEP = 250, COLS = 100, tall = new Map();
function heightHere(X, Z) { // hills change slowly: remembered on a coarse grid
  const u = X / STEP, v = Z / STEP, i = Math.floor(u), j = Math.floor(v), at = (a, b) => { const k = b * COLS + a; let h = tall.get(k); if (h === undefined) tall.set(k, h = countryAt(a * STEP, b * STEP)); return h; }, a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
  const mix = (k) => lerp(lerp(a[k], b[k], u - i), lerp(c[k], d[k], u - i), v - j); return { h: mix('h'), dry: mix('dry'), clear: mix('clear') };
}
/** How dry the ground is here, 0 to 1, without a seam anywhere. */
export const drynessAt = (X, Z) => heightHere(X, Z).dry;
export function countryAt(X, Z) {
  let sum = 0, h = 0, dry = 0, clear = 0, best = Infinity, land = 'high';
  for (const c of COUNTRY) { const d = (c.x - X) ** 2 + (c.z - Z) ** 2, w = 1 / (d + 4e4) ** 1.5, K = KINDS[c.land]; sum += w; h += c.h * w; dry += K.dry * w; clear += K.clear * w; if (d < best) { best = d; land = c.land; } }
  const up = rangeHeight(X, Z), wet = 1 - smooth(50, 170, up); if (up > 90) land = 'high'; // the heights catch the rain
  return { land, h: h / sum, up, dry: dry / sum * wet, clear: clear / sum * wet };
}
const smin = (a, b, k) => { const d = clamp(0.5 + 0.5 * (a - b) / k, 0, 1); return lerp(a, b, d) - k * d * (1 - d); }, smax = (a, b, k) => -smin(-a, -b, k);
/** Metres from the shore of the mainland and the great islands, positive inland, in world places: the surveyed coast, roughened, with the towns' ground and harbours let into it. */
export function mainCoast(X, Z) {
  let s = shoreDistance(X, Z);
  if (Math.abs(s) < 300) s += (noise2(X / 74, Z / 74, 7) - 0.5) * 40 + (noise2(X / 23, Z / 23, 9) - 0.5) * 13;
  for (const p of portsNear(X, Z)) {
    if (p.isle) continue; const u = X - p.x, v = Z - p.z, r = Math.hypot(u, v); if (r > 620) continue; const a = Math.atan2(v, u);
    s = smax(s, p.r + Math.sin(a * 5 + p.x) * 5 + Math.sin(a * 9 + p.z) * 3 - r, 26); s = smin(s, Math.max(harbourGap(u, v), v - 250), 14);
  }
  return s;
}
/** Height of open country at a distance s from its shore. */
function openCountry(X, Z, s, outside = 1) {
  const inland = smooth(16, 112, s) * outside; let y = 0;
  if (inland > 0) {
    const h = heightHere(X, Z).h, n = fbm(X / 128, Z / 128, 311, 4), ridge = 1 - Math.abs(2 * fbm(X / 92 + 9, Z / 92 - 4, 402, 4) - 1), range = 1 - Math.abs(2 * noise2(X / 410 + 3, Z / 410, 77) - 1);
    y += inland * h * (0.42 + 0.58 * smooth(60, 260, s) + smooth(180, 800, s) * 0.9 * range) * (0.12 + 0.5 * n + 0.62 * ridge * ridge);
    y += inland * (noise2(X / 8, Z / 8, 5) - 0.5) * 1.3;
    // The mountains, cut by their rivers into spurs that run down to the sea.
    const up = rangeHeight(X, Z);
    if (up > 0) { const spur = 1 - Math.abs(2 * fbm(X / 430 + 5, Z / 430 + 11, 611, 4) - 1), fold = fbm(X / 190 - 7, Z / 190, 733, 4); y += smooth(16, 235, s) * outside * up * (0.42 + 0.42 * spur + 0.4 * fold); }
  }
  return y + outside * smooth(8, 26, s) * (1 - inland) * noise2(X / 17, Z / 17, 3) * 1.5;
}
const seabed = (X, Z, d, seed) => Math.max(SEA_FLOOR, -8.5 * (1 - Math.exp(-d / 62)) - Math.max(0, d - 70) * 0.05 + (noise2(X / 14, Z / 14, seed) - 0.5) * Math.min(1.1, d * 0.02));
/** The height of the great lands anywhere in the world, away from the towns. */
export function mainHeight(X, Z, s = mainCoast(X, Z)) { if (s < 0) return seabed(X, Z, -s, 11); const k = Math.min(1, s / 36); return TOWN_Y * k * (2 - k) + openCountry(X, Z, s); }

const survey = new Map();
/** Ground or seabed at any place in the world, whichever port it belongs to. terraOf gives a port's own ground, with its rocks. */
export function groundAt(X, Z, terraOf = (id) => { if (!survey.has(id)) survey.set(id, terrainParams(PORTS.find((p) => p.id === id))); return survey.get(id); }) {
  let y = null; for (const p of portsNear(X, Z)) { const t = terraOf(p.id), R = t.islandRadius * (p.isle ? 1.4 : 1.36), u = X - p.x, v = Z - p.z; if (p.isle ? Math.hypot(u, v) < R : Math.max(Math.abs(u), Math.abs(v)) < R) { const h = rawHeight(t, u, v); y = y == null ? h : Math.max(y, h); } }
  return y ?? mainHeight(X, Z);
}

// Everything the height function needs, derived once per port.
export function terrainParams(port) {
  const size = port?.size || 2;
  const h = hashString(`terrain:${port?.id || 'none'}`) >>> 0;
  const f = (n) => ((h >>> n) & 255) / 255;
  const land = landOf(port?.id), K = KINDS[land];
  return {
    islandRadius: islandRadiusFor(port), plateau: 78 + size * 9,
    seed: h & 0xffff, p1: f(0) * 6.28, p2: f(8) * 6.28, p3: f(16) * 6.28,
    peakX: (f(4) - 0.5) * 0.8, relief: K.h + f(12) * K.dh + size * K.up, land, clear: K.clear, dry: K.dry, stacks: [],
    main: port && !isIsle(port.id) ? portPosition(port) : null, // on a longer shore: where, in the world
  };
}

export function coastDistance(t, x, z) {
  if (t.main) return mainCoast(t.main.x + x, t.main.z + z);
  const R = t.islandRadius, r = Math.hypot(x, z), a = Math.atan2(z, x);
  const coast = R * (1 + Math.sin(a * 3 + t.p1) * 0.06 + Math.sin(a * 5 + t.p2) * 0.035 + Math.sin(a * 11 + t.p3) * 0.015) - r;
  // Harbour bay: a funnel of open water in front of the pier.
  const half = 31 + Math.max(0, z - 56) * 0.6;
  const bay = Math.max(56 - z, (Math.abs(x) - half) * 0.86);
  const k = 14, d = clamp(0.5 + 0.5 * (bay - coast) / k, 0, 1);
  return lerp(bay, coast, d) - k * d * (1 - d);
}

export function rawHeight(t, x, z) {
  const s = coastDistance(t, x, z), r = Math.hypot(x, z), P = t.plateau;
  if (t.tile) return mainHeight(t.main.x + x, t.main.z + z, s);
  if (s < 0) {
    const d = -s;
    let bed = t.main ? seabed(t.main.x + x, t.main.z + z, d, 11) : seabed(x, z, d, t.seed);
    // Rocks at sea stand on a shoal, which is what makes the surf break round them.
    if (d > 12) for (const q of t.stacks || []) { const e = Math.hypot(x - q.x, z - q.z); if (e < q.r * 2.4) bed = lerp(bed, Math.max(bed, -0.4), 1 - smooth(q.r * 1.1, q.r * 2.4, e)); }
    return bed;
  }
  const town = 1 - smooth(P * 0.95, P * 1.25, r);
  const w = lerp(36, 11, town), k = Math.min(1, s / w);
  let y = TOWN_Y * k * (2 - k);
  const outside = smooth(P * 0.99, P + 62, r);
  if (t.main) return y + openCountry(t.main.x + x, t.main.z + z, s, outside);
  const inland = smooth(16, 112, s) * outside;
  if (inland > 0) {
    const R = t.islandRadius, mx = t.peakX * R, mz = -R * 0.56;
    const g = 0.3 + 0.7 * Math.exp(-((x - mx) ** 2 + (z - mz) ** 2) / (2 * (R * 0.4) ** 2));
    const n = fbm(x / 105, z / 105, t.seed, 4);
    const ridge = 1 - Math.abs(2 * fbm(x / 74 + 9, z / 74 - 4, t.seed + 91, 4) - 1);
    const front = 1 - 0.62 * smooth(-30, 110, z);
    y += inland * g * front * t.relief * (0.22 + 0.55 * n + 0.75 * ridge * ridge);
    y += inland * (noise2(x / 8, z / 8, t.seed + 5) - 0.5) * 1.3;
  }
  // Rolling dunes break up the back of the beach.
  y += outside * smooth(8, 26, s) * (1 - inland) * noise2(x / 17, z / 17, t.seed + 3) * 1.5;
  return y;
}

// 0..1 canopy cover: dense on wet slopes, thinning to nothing at beach and town.
export function forestDensity(t, x, z) {
  const r = Math.hypot(x, z);
  if (r < t.plateau * 0.96) return 0;
  const s = coastDistance(t, x, z), o = t.main || { x: 0, z: 0 };
  if (s < 24) return 0;
  const n = fbm((x + o.x) / 46, (z + o.z) / 46, (t.main ? 0 : t.seed) + 31, 3);
  if (t.tile) { const c = heightHere(x + o.x, z + o.z).clear; return smooth(24, 60, s) * smooth(0.18 + c, 0.42 + c, n); }
  return smooth(24, 60, s) * smooth(t.plateau * 0.96, t.plateau + 26, r) * smooth(0.18 + (t.clear || 0), 0.42 + (t.clear || 0), n);
}

export function gridHeight(g, x, z) {
  const u = (x + g.half) / g.cell, v = (z + g.half) / g.cell;
  const i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= g.n || j >= g.n) return SEA_FLOOR;
  const fx = u - i, fz = v - j, w = g.n + 1, H = g.h;
  const a = H[j * w + i], b = H[j * w + i + 1], c = H[(j + 1) * w + i], d = H[(j + 1) * w + i + 1];
  // Same diagonal as the mesh triangles below.
  return fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}

export function bakeGrid(t, n) { return finish(gridSteps(t, n)); }
function* gridSteps(t, n) {
  const half = t.islandRadius * 1.36, cell = (half * 2) / n, w = n + 1;
  const h = new Float32Array(w * w);
  for (let j = 0; j < w; j++) { for (let i = 0; i < w; i++) h[j * w + i] = rawHeight(t, -half + i * cell, -half + j * cell); if (j % 8 === 7) yield; }
  return { n, half, cell, h };
}

const WHITE_BLACK = new Map();
function emptyMask(scene) {
  if (!WHITE_BLACK.has(scene)) {
    const d = new DynamicTexture('terrNoMask', 4, scene, false);
    const c = d.getContext(); c.fillStyle = '#000'; c.fillRect(0, 0, 4, 4); d.update();
    WHITE_BLACK.set(scene, d);
  }
  return WHITE_BLACK.get(scene);
}

// Set while the camera is under water, so the sand can carry the sun's net.
let seaClock = 0;
export function setSeaClock(t, light) { seaClock = t ? Math.floor(t % 600 * 100) + Math.min(0.99, light) : 0; }

class TerrainPlugin extends MaterialPluginBase {
  constructor(material, arrays, mask, maskHalf, dry = 0, world = false) {
    super(material, 'GaTerrain', 150, { GATERRAIN: false }, true, true);
    this.arrays = arrays; this.mask = mask; this.maskHalf = maskHalf; this.dry = dry; this.world = world;
    this.origin = new Vector4(0, 0, 0, 0);
  }
  getClassName() { return 'TerrainPlugin'; }
  prepareDefines(defines) { defines.GATERRAIN = true; }
  isReadyForSubMesh() { return this.arrays.albedo.isReady() && this.mask.isReady(); }
  getSamplers(s) { s.push('terrAlb', 'terrNrm', 'terrMask'); }
  getAttributes(a) { a.push('terrInfo'); }
  getUniforms() {
    return { ubo: [{ name: 'terrOrigin', size: 4, type: 'vec4' }, { name: 'terrNight', size: 4, type: 'vec4' }, { name: 'terrLow', size: 4, type: 'vec4' }, { name: 'terrHigh', size: 4, type: 'vec4' }], fragment: 'uniform vec4 terrOrigin; uniform vec4 terrNight; uniform vec4 terrLow; uniform vec4 terrHigh;' };
  }
  bindForSubMesh(ubo, scene, engine, subMesh) {
    const m = subMesh.getMesh().getWorldMatrix().m;
    ubo.updateFloat4('terrOrigin', m[12], m[14], this.maskHalf, seaClock);
    ubo.updateFloat4('terrNight', scene.__gaNight || 0, this.dry, scene.__gaWet || 0, scene.__gaRain || 0);
    const k = scene.__gaSky || { low: Color3.Black(), high: Color3.Black() }, w = this.world; // one pattern runs on across every tile of the mainland
    ubo.updateFloat4('terrLow', k.low.r, k.low.g, k.low.b, w ? 0 : m[12]); ubo.updateFloat4('terrHigh', k.high.r, k.high.g, k.high.b, w ? 0 : m[14]);
    ubo.setTexture('terrAlb', this.arrays.albedo);
    ubo.setTexture('terrNrm', this.arrays.normal);
    ubo.setTexture('terrMask', this.mask);
  }
  getCustomCode(type) {
    if (type === 'vertex') return {
      CUSTOM_VERTEX_DEFINITIONS: 'attribute vec3 terrInfo; varying vec3 vTerr;',
      CUSTOM_VERTEX_MAIN_END: 'vTerr = terrInfo;',
    };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
        precision highp sampler2DArray;
        varying vec3 vTerr;
        uniform highp sampler2DArray terrAlb;
        uniform highp sampler2DArray terrNrm;
        uniform sampler2D terrMask;
        vec3 gTAlb = vec3(0.5); float gTRough = 0.9; float gTPool = 0.0; float gTShine = 0.0;
        float tHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
        float tNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(tHash(i), tHash(i+vec2(1,0)), f.x), mix(tHash(i+vec2(0,1)), tHash(i+vec2(1,1)), f.x), f.y); }
        // Drops on standing water: a ring opens in each cell at its own moment.
        vec2 tRings(vec2 p, float t) { vec2 c = floor(p), f = fract(p) - 0.5, o = vec2(tHash(c) - 0.5, tHash(c + 17.0) - 0.5) * 0.5; float k = fract(t + tHash(c + 5.0)), d = length(f - o); return (f - o) / max(d, 0.02) * sin((d - k * 0.45) * 42.0) * (1.0 - smoothstep(0.0, 0.09, abs(d - k * 0.45))) * (1.0 - k); }
        // The tops of a forest: a dome to each cell, some taller, its own shade; x height, yz the lean of the leaf there, w which tree.
        vec4 tCrown(vec2 p) { vec2 c = floor(p), f = fract(p), at = vec2(0.0); float top = 0.0, who = 0.0;
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)), h = c + g; float a = tHash(h), b = tHash(h + 37.0); vec2 d = g + 0.2 + 0.6 * vec2(a, b) - f; float z = (0.70 + 0.55 * a) - dot(d, d) * (1.5 - 0.6 * b); if (z > top) { top = z; at = d; who = fract(a * 7.3 + b * 3.1); } }
          return vec4(top, -at, who); }
        vec3 tToLin(vec3 c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
        // Two rotated scales hide the tile without a second material.
        void tLayer(vec2 uv, vec2 dx, vec2 dy, float far, float l, float w, inout vec3 alb, inout vec3 nr, inout float tot) {
          if (w < 0.01) return;
          vec3 a = textureGrad(terrAlb, vec3(uv, l), dx, dy).rgb;
          vec2 uv2 = mat2(0.8, -0.6, 0.6, 0.8) * uv * 0.23;
          vec3 b = textureGrad(terrAlb, vec3(uv2, l), dx * 0.23, dy * 0.23).rgb;
          a = mix(a, b, 0.30 + 0.45 * far);
          vec3 n = textureGrad(terrNrm, vec3(uv, l), dx, dy).rgb;
          float hw = w * (0.35 + dot(a, vec3(0.5)));
          alb += tToLin(a) * hw; nr += n * hw; tot += hw;
        }`,
      '!albedoOpacityOutParams albedoOpacityOut;': `{
        vec2 wp = vPositionW.xz - vec2(terrLow.w, terrHigh.w), mp = vPositionW.xz - terrOrigin.xy;
        vec3 pdx = dFdx(vPositionW), pdy = dFdy(vPositionW);
        float y = vPositionW.y, dist = distance(vEyePosition.xyz, vPositionW);
        float far = smoothstep(18.0, 110.0, dist);
        float n1 = tNoise(wp * 0.045), n2 = tNoise(wp * 0.21 + 7.0), n3 = tNoise(wp * 0.9);
        float slope = 1.0 - normalW.y;
        vec3 mk = texture2D(terrMask, mp / (2.0 * terrOrigin.z) + 0.5).rgb;
        mk *= step(max(abs(mp.x), abs(mp.y)), terrOrigin.z * 0.99);
        float forest = clamp(vTerr.x + (n2 - 0.5) * 0.5, 0.0, 1.0);
        float shore = vTerr.y;
        float rock = smoothstep(0.30, 0.47, slope + (n2 - 0.5) * 0.10 + (n3 - 0.5) * 0.05);
        float sand = 1.0 - smoothstep(20.0, 34.0, shore + (n1 - 0.5) * 16.0 + (n3 - 0.5) * 5.0);
        sand = max(sand, 1.0 - smoothstep(0.7, 1.7, y));
        float cob = mk.r, dirt = mk.g * (1.0 - mk.r);
        // Grass gives way to trodden earth in tufts, not in a wash of colour: close by, the edge is cut blade by blade.
        float nigh = 1.0 - smoothstep(16.0, 60.0, dist), tuft = nigh > 0.01 ? tNoise(wp * 3.7 + 11.0) * 0.55 + tNoise(wp * 14.0) * 0.45 : 0.5, cut = 0.25 - 0.15 * nigh;
        float dirtN = smoothstep(0.5 - cut, 0.5 + cut, dirt + (n3 - 0.5) * 0.5 + (n2 - 0.5) * 0.35 + (tuft - 0.5) * 0.7 * nigh);
        float soft = (1.0 - rock) * (1.0 - cob) * (1.0 - dirtN);
        float shoal = sand * smoothstep(0.55, 0.8, n1) * smoothstep(0.2, -1.2, y);
        vec3 alb = vec3(0.0), nr = vec3(0.0), lean = vec3(0.0); float tot = 0.0;
        tLayer(wp / 3.1, pdx.xz / 3.1, pdy.xz / 3.1, far, 0.0, soft * sand * (1.0 - shoal), alb, nr, tot);
        tLayer(wp / 4.0, pdx.xz / 4.0, pdy.xz / 4.0, far, 6.0, soft * shoal, alb, nr, tot);
        tLayer(wp / 2.7, pdx.xz / 2.7, pdy.xz / 2.7, far, 1.0, soft * (1.0 - sand) * (1.0 - forest), alb, nr, tot);
        tLayer(wp / 3.0, pdx.xz / 3.0, pdy.xz / 3.0, far, 2.0, soft * (1.0 - sand) * forest, alb, nr, tot);
        tLayer(wp / 3.2, pdx.xz / 3.2, pdy.xz / 3.2, far, 4.0, dirtN * (1.0 - rock), alb, nr, tot);
        tLayer(wp / 2.6, pdx.xz / 2.6, pdy.xz / 2.6, far, 5.0, cob, alb, nr, tot);
        // Moss, creeper and grass hold any face that is not sheer; the rest weathers in long dark stains.
        float green = smoothstep(0.40, 0.62, n1 * 0.35 + n2 * 0.40 + n3 * 0.25 + (0.62 - slope) * 0.9) * (1.0 - vTerr.z * 0.85);
        if (rock > 0.01) {
          bool sx = abs(normalW.x) > abs(normalW.z);
          vec2 side = sx ? vPositionW.zy : vPositionW.xy;
          tLayer(side / 7.5, (sx ? pdx.zy : pdx.xy) / 7.5, (sx ? pdy.zy : pdy.xy) / 7.5, far, 3.0, rock * (1.0 - cob) * (1.0 - green), alb, nr, tot);
          tLayer(side / 3.0, (sx ? pdx.zy : pdx.xy) / 3.0, (sx ? pdy.zy : pdy.xy) / 3.0, far, 2.0, rock * (1.0 - cob) * green, alb, nr, tot);
        }
        alb /= max(tot, 1e-4); nr /= max(tot, 1e-4);
        float broadTint = 0.80 + 0.40 * tNoise(wp * 0.013 + 3.0) * (0.75 + 0.5 * n2);
        alb *= broadTint;
        // Dry coral sand is pale, not white: warm it, and let old tides and feet mottle it.
        alb = mix(alb, alb * mix(vec3(0.56, 0.50, 0.42), vec3(0.76, 0.71, 0.63), smoothstep(0.25, 0.7, n1 * 0.5 + n2 * 0.35 + n3 * 0.15)), sand * soft);
        { bool ax = abs(normalW.x) > abs(normalW.z); float run = ax ? wp.y : wp.x;
          float stain = smoothstep(0.35, 0.8, tNoise(vec2(run * 0.55, y * 0.045 + n1 * 2.0))) * 0.6 + smoothstep(0.5, 0.75, tNoise(vec2(run * 0.09, y * 0.42 + n2))) * 0.35;
          vec3 bare = alb * mix(vec3(0.92, 0.86, 0.78), vec3(0.42, 0.44, 0.42), clamp(stain, 0.0, 1.0));
          alb = mix(alb, mix(bare, alb * vec3(0.80, 1.12, 0.58), green), rock * (1.0 - cob)); }
        alb = mix(alb, alb * vec3(1.16, 1.02, 0.62), (1.0 - sand) * (1.0 - rock) * soft * smoothstep(0.52, 0.85, n1) * 0.7);
        // Trodden earth: pale and polished where most feet go, dark and crumbled where they do not, with stones and old leaves in it.
        if (dirtN > 0.02) {
          float bare = dirtN * (1.0 - rock) * (1.0 - cob), worn = tNoise(wp * 0.16 + 40.0) * 0.55 + tNoise(vec2(dot(wp, vec2(0.8, 0.6)) * 0.12, dot(wp, vec2(-0.6, 0.8)) * 0.55) + 8.0) * 0.45;
          alb *= mix(vec3(1.0), mix(vec3(0.66, 0.62, 0.58), vec3(1.14, 1.12, 1.08), smoothstep(0.30, 0.68, worn)), bare);
          float rut = mix(mk.b, smoothstep(0.26, 0.50, mk.b + (tNoise(wp * 5.0) - 0.5) * 0.34 + (tNoise(wp * 15.0) - 0.5) * 0.24) * step(0.02, mk.b), nigh) * bare * smoothstep(0.24, 0.50, tNoise(wp * 0.31 + 90.0)) * (1.0 - smoothstep(45.0, 90.0, dist));
          if (rut > 0.02) { // pressed hard and dark, with a lip of crumbs either side
            vec2 at = mp / (2.0 * terrOrigin.z) + 0.5, e = vec2(0.13 / (2.0 * terrOrigin.z), 0.0);
            vec2 dip = vec2(textureLod(terrMask, at + e.xy, 0.0).b - textureLod(terrMask, at - e.xy, 0.0).b, textureLod(terrMask, at + e.yx, 0.0).b - textureLod(terrMask, at - e.yx, 0.0).b);
            alb *= mix(vec3(1.0), vec3(0.70, 0.655, 0.61), clamp(rut * 1.15, 0.0, 1.0)); lean += vec3(dip.x, 0.0, dip.y) * 1.3 * nigh * clamp(rut + 0.3, 0.0, 1.0);
          }
          if (nigh > 0.01) {
            vec2 g = wp * 2.6, gi = floor(g), gf = fract(g) - 0.5; float h1 = tHash(gi + 3.0), h2 = tHash(gi + 71.0), h3 = tHash(gi + 139.0);
            vec2 o = gf - (vec2(h2, h3) - 0.5) * 0.6; float an = h1 * 40.0; o = vec2(cos(an) * o.x - sin(an) * o.y, sin(an) * o.x + cos(an) * o.y);
            float loose = bare * nigh * (1.0 - smoothstep(0.45, 0.75, worn) * 0.75);
            float stone = step(0.80, h1) * smoothstep(0.02, -0.015, length(o * vec2(1.0, 1.35)) - 0.05 - 0.07 * h2) * loose;
            float leaf = step(h1, 0.13) * smoothstep(0.012, -0.012, length(o * vec2(1.0, 2.1 + h3)) - 0.065 - 0.035 * h2) * loose * smoothstep(0.50, 0.68, tNoise(wp * 0.42 + 9.0)); // they gather where the wind leaves them
            alb = mix(alb, mix(vec3(0.17, 0.15, 0.13), vec3(0.36, 0.33, 0.29), h3) * (0.75 + 2.6 * clamp(o.y + 0.08, 0.0, 0.16)), stone * 0.85);
            alb = mix(alb, mix(alb * 0.62, mix(vec3(0.16, 0.085, 0.030), vec3(0.24, 0.155, 0.070), h3), 0.6) * (0.8 + 3.0 * smoothstep(0.015, 0.0, abs(o.y)) * 0.15), leaf * 0.9);
          }
        }
        // Turf is not a lawn: olive overall, straw where it dries, deep where it holds water.
        float turf = (1.0 - sand) * (1.0 - rock) * soft * (1.0 - forest * 0.6), dry = tNoise(wp * 0.075 + 21.0);
        alb = mix(alb, alb * mix(vec3(0.74, 0.80, 0.74), vec3(1.34, 1.06, 0.66), smoothstep(0.25, 0.8, dry)) * vec3(1.0, 0.92, 0.84), turf);
        // Where it seldom rains the grass is straw and the earth shows through it.
        alb = mix(alb, dot(alb, vec3(0.30, 0.55, 0.15)) * mix(vec3(1.62, 1.22, 0.72), vec3(1.55, 1.02, 0.66), n1), vTerr.z * soft * (1.0 - sand) * (0.55 + 0.4 * n2));
        // Under the trees the ground is old leaves, not lawn.
        alb = mix(alb, alb * mix(mix(vec3(1.18, 1.05, 0.88), vec3(0.62, 1.02, 0.46), smoothstep(0.42, 0.72, n1 * 0.6 + n2 * 0.4) * 0.75), vec3(0.62, 0.86, 0.50), smoothstep(30.0, 110.0, dist)), forest * soft * (1.0 - sand)); // leaf mould and moss underfoot // far off, what shows between the crowns is undergrowth
        alb *= mix(vec3(1.0), vec3(0.66, 0.84, 0.62), smoothstep(0.10, 0.30, slope) * smoothstep(40.0, 140.0, dist) * (1.0 - sand) * (1.0 - cob) * (1.0 - rock) * (1.0 - forest));
        if (shore > 130.0) { // land too far off to plant: the colour of the crowns, in light and shade
          float cr = tNoise(wp * 0.11) * 0.6 + tNoise(wp * 0.031 + 5.0) * 0.4;
          vec3 crown = mix(vec3(0.050, 0.085, 0.022), vec3(0.150, 0.205, 0.060), cr); crown = mix(crown, vec3(0.200, 0.175, 0.085), vTerr.z * 0.6);
          bool cs = slope > 0.30 + (n1 - 0.5) * 0.12, cx = abs(normalW.x) > abs(normalW.z); // on a steep face crowns are set out as seen from the side, or each would be drawn out down the hill
          vec2 cp = (cs ? (cx ? vec2(wp.y, y) : vec2(wp.x, y)) : wp) / 8.0; float seen = 1.0 - smoothstep(0.35, 1.1, max(length(cs ? (cx ? pdx.zy : pdx.xy) : pdx.xz), length(cs ? (cx ? pdy.zy : pdy.xy) : pdy.xz)) / 8.0); // they melt together before they could shimmer
          if (seen > 0.01) { vec2 rag = vec2(tNoise(cp * 4.4), tNoise(cp * 4.4 + 19.0)) - 0.5; vec4 cw = tCrown(cp + (n2 - 0.5) * 0.5 + rag * 0.55); float deep = smoothstep(0.30, 1.05, cw.x + (n3 - 0.5) * 0.35);
            crown *= mix(1.0, (0.42 + 0.78 * deep) * (0.84 + 0.32 * cw.w), seen); crown = mix(crown, crown * vec3(1.20, 1.05, 0.80), smoothstep(0.6, 1.0, cw.w) * seen); lean = (cs ? (cx ? vec3(0.0, cw.z, cw.y) : vec3(cw.y, cw.z, 0.0)) : vec3(cw.y, 0.0, cw.z)) * 1.15 * seen; }
          float held = (0.55 + 0.45 * forest) * (1.0 - smoothstep(0.58, 0.78, slope)); lean *= held; alb = mix(alb, crown, held); }
        float wet = 1.0 - smoothstep(0.10, 0.62, y + (n2 - 0.5) * 0.22);
        float beach = sand * soft * smoothstep(-0.45, -0.05, y) * (1.0 - smoothstep(0.10, 0.22, slope));
        // The last wave reaches up in tongues: dark, smooth sand that holds the sky, with a thin edge of dried foam.
        float reach = 0.52 + (n1 - 0.5) * 0.34 + (n2 - 0.5) * 0.30 + (n3 - 0.5) * 0.05, lap = beach * (1.0 - smoothstep(reach - 0.10, reach + 0.03, y));
        wet = max(wet * (1.0 - beach), lap);
        alb *= mix(vec3(1.0), mix(vec3(0.56), vec3(0.50, 0.42, 0.33), sand), wet); // soaked sand goes brown, not grey
        alb = mix(alb, vec3(0.62, 0.60, 0.55), beach * 0.26 * smoothstep(0.09 * max(length(normalW.xz), 0.01), 0.0, abs(y - reach - 0.03)) * smoothstep(0.35, 0.6, n3) * (1.0 - far));
        gTShine = lap * (1.0 - smoothstep(reach - 0.30, reach - 0.02, y) * 0.65) * smoothstep(0.30, 0.62, n2 * 0.6 + n1 * 0.4 + (reach - y) * 0.55); // it holds the sky in patches, most near the water
        // Above it the tide has left its line: weed, broken shell and small sticks, in a wavering band.
        float line = 0.86 + (n1 - 0.5) * 0.40 + (n2 - 0.5) * 0.22, band = beach * smoothstep(0.16, 0.02, abs(y - line));
        if (band > 0.01) {
          float near = 1.0 - smoothstep(14.0, 55.0, dist); vec2 q = wp + vec2(tNoise(wp * 5.0), tNoise(wp * 5.0 + 31.0)) * 0.11;
          // strands: thin crossing ridges, heaped where the line is thick and missing for yards where it is not
          float s1 = 1.0 - abs(tNoise(q * 15.0) * 2.0 - 1.0), s2 = 1.0 - abs(tNoise(mat2(0.6, -0.8, 0.8, 0.6) * q * 27.0 + 9.0) * 2.0 - 1.0);
          float heap = band * smoothstep(0.36, 0.68, tNoise(wp * 0.8 + 13.0) * 0.55 + tNoise(wp * 2.3) * 0.45), weed = smoothstep(1.02 - heap * 0.42, 1.10 - heap * 0.30, max(s1, s2 * 0.97)) * heap;
          float shell = step(0.965, tHash(floor(wp * 34.0))) * band * near;
          alb = mix(alb, mix(vec3(0.050, 0.034, 0.018), vec3(0.135, 0.092, 0.040), s2), mix(heap * 0.34, weed * 0.80 + heap * 0.10, near));
          alb = mix(alb, vec3(0.60, 0.54, 0.46), shell * (1.0 - weed) * 0.55);
        }
        if (terrOrigin.w > 0.0 && y < 0.2) { // caustics, seen from below the surface
          float ct = floor(terrOrigin.w) * 0.01, cl = fract(terrOrigin.w); vec2 q = vPositionW.xz * 0.8;
          vec2 cw = vec2(tNoise(q + ct * 0.5), tNoise(q + 40.0 - ct * 0.45)) * 1.7;
          float c1 = 1.0 - abs(tNoise(q * 1.3 + cw + ct * 0.3) * 2.0 - 1.0), c2 = 1.0 - abs(tNoise(q * 1.9 - cw - ct * 0.35 + 9.0) * 2.0 - 1.0);
          alb *= 1.0 + pow(c1 * c2, 3.0) * 4.5 * cl * exp(y * 0.10);
          alb *= vec3(0.55, 0.95, 1.0);
        }
        { float hi = y + (n1 - 0.5) * 46.0 + (n2 - 0.5) * 14.0; // above the forest: moor, bare stone, and on the greatest summits snow
          alb = mix(alb, mix(vec3(0.150, 0.140, 0.070), vec3(0.175, 0.160, 0.140), smoothstep(0.16, 0.34, slope)) * (0.75 + 0.5 * n2), smoothstep(255.0, 325.0, hi));
          alb = mix(alb, vec3(0.80, 0.84, 0.90), smoothstep(375.0, 420.0, hi) * (1.0 - smoothstep(0.30, 0.52, slope))); }
        gTAlb = alb;
        gTRough = mix(clamp(nr.b * 1.05, 0.45, 1.0), 0.30, wet * step(-0.2, y));
        vec2 tn = (nr.rg * 2.0 - 1.0) * mix(1.15, 0.25, far);
        // Dry sand lies in low wind ripples; wet sand is pressed flat.
        { float dryS = beach * (1.0 - lap) * smoothstep(1.0, 1.5, y) * smoothstep(0.35, 0.65, n1 * 0.6 + n2 * 0.4) * (1.0 - smoothstep(12.0, 45.0, dist));
          if (dryS > 0.01) { float ph = dot(wp, vec2(0.83, 0.56)) * 26.0 + n2 * 9.0 + n3 * 3.0; tn += vec2(0.83, 0.56) * cos(ph) * 0.20 * dryS; gTAlb *= 1.0 + sin(ph) * 0.05 * dryS; }
          tn *= 1.0 - lap * 0.8; }
        // Rain: everything darkens as it soaks, stones shine, and the hollows of the street fill.
        if (terrNight.z > 0.01 && y > 0.0) {
          float W = terrNight.z, flat0 = 1.0 - smoothstep(0.03, 0.10, slope), hollow = n2 * 0.60 + n1 * 0.16 + tNoise(wp * 0.55 + 3.0) * 0.24 - (nr.b - 0.7) * 0.10;
          float pool = (1.0 - smoothstep(0.355, 0.425, mix(1.0, hollow, W))) * flat0 * clamp(cob + dirtN * 1.1 + soft * (1.0 - sand) * 0.35, 0.0, 1.0) * (1.0 - far * 0.35);
          float soak = W * (1.0 - 0.35 * soft * (1.0 - sand)) * smoothstep(0.0, 0.3, y) * (1.0 - wet); // the wave has wetted the rest already
          pool *= smoothstep(0.2, 0.5, y);
          gTAlb *= mix(vec3(1.0), mix(vec3(0.60, 0.57, 0.54), vec3(0.56, 0.58, 0.60), cob), soak);
          gTRough = mix(gTRough, mix(0.62, 0.34, cob), soak);
          gTAlb = mix(gTAlb, gTAlb * 0.42, pool); gTRough = mix(gTRough, 0.05, pool);
          vec2 rings = vec2(0.0); if (pool > 0.05 && terrNight.w > 0.0 && dist < 30.0) { float rt = floor(terrNight.w) * 0.01, ra = fract(terrNight.w); rings = (tRings(wp * 3.1, rt * 1.7) + tRings(wp * 4.7 + 9.0, rt * 2.1)) * 0.16 * ra * (1.0 - dist / 30.0); }
          tn = mix(tn, rings, pool); gTPool = pool;
        }
        normalW = normalize(normalW + vec3(tn.x, 0.0, tn.y) + lean);
      }
      albedoOpacityOutParams albedoOpacityOut;`,
      CUSTOM_FRAGMENT_UPDATE_ALBEDO: 'surfaceAlbedo = mix(gTAlb, mix(vec3(dot(gTAlb, vec3(0.2126, 0.7152, 0.0722))), gTAlb, 0.45) * 0.85, terrNight.x);',
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: 'metallicRoughness.g = gTRough;',
      CUSTOM_FRAGMENT_BEFORE_FOG: `if (gTShine > 0.01) {
        vec3 sv = normalize(vEyePosition.xyz - vPositionW); float sf = 0.03 + 0.46 * pow(1.0 - clamp(dot(sv, normalize(normalW)), 0.0, 1.0), 3.0);
        vec3 sr = reflect(-sv, normalize(normalW)); finalColor.rgb = mix(finalColor.rgb, mix(terrLow.rgb, terrHigh.rgb, smoothstep(0.05, 0.6, sr.y)), sf * gTShine);
      }
      if (gTPool > 0.01) { // the sky lies in standing water, broken by the drops
        vec3 pv = normalize(vEyePosition.xyz - vPositionW); float pf = 0.03 + 0.97 * pow(1.0 - clamp(dot(pv, normalize(normalW)), 0.0, 1.0), 4.0);
        vec3 pr = reflect(-pv, normalize(normalW)); finalColor.rgb = mix(finalColor.rgb, finalColor.rgb * 0.5 + dot(mix(terrLow.rgb, terrHigh.rgb, smoothstep(0.1, 0.6, pr.y)), vec3(0.3, 0.5, 0.2)) * mix(vec3(0.16, 0.17, 0.16), vec3(0.72, 0.80, 0.90), smoothstep(0.06, 0.34, pr.y)), gTPool * pf);
      }`,
    };
  }
}

let arrays = null;
// Decode the ground layers once and upload them as two mip-mapped arrays.
export async function loadTerrainTextures(scene, { size = 1024 } = {}) {
  if (arrays) return arrays;
  const base = `${import.meta.env?.BASE_URL || './'}assets/world/terrain/`;
  const read = async (suffix) => {
    const out = new Uint8Array(size * size * 4 * LAYERS);
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const bitmaps = await Promise.all(Array.from({ length: LAYERS }, async (_, i) => {
      const r = await fetch(`${base}0${i}_${suffix}.webp`);
      if (!r.ok) throw new Error(`terrain layer ${i}${suffix}: HTTP ${r.status}`);
      return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none' });
    }));
    bitmaps.forEach((b, i) => { ctx.drawImage(b, 0, 0, size, size); out.set(ctx.getImageData(0, 0, size, size).data, i * size * size * 4); b.close(); });
    const t = RawTexture2DArray.CreateRGBATexture(out, size, size, LAYERS, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
    t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
    t.anisotropicFilteringLevel = 8;
    t.name = `terrain_${suffix}`;
    return t;
  };
  const [albedo, normal] = await Promise.all([read('a'), read('n')]);
  arrays = { albedo, normal };
  return arrays;
}
export function terrainReady() { return !!arrays; }

export function terrainMaterial(scene, name, mask, maskHalf, dry, world = false) {
  const m = new PBRMaterial(name, scene, true); // GLSL source on both backends
  m.metallic = 0; m.roughness = 1; m.albedoColor = Color3.White();
  m.environmentIntensity = 0.55;
  m.specularIntensity = 0.6;
  if (arrays) m.gaTerrain = new TerrainPlugin(m, arrays, mask || emptyMask(scene), maskHalf || 1, dry, world);
  else m.albedoColor = new Color3(0.2, 0.24, 0.1);
  return m;
}

// Paints streets, plaza and trodden earth into a mask: R cobble, G dirt, B the ruts of cartwheels.
export const MASK_HALF = 112;
export function paintTownMask(scene, layout) {
  const N = 1024, tex = new DynamicTexture(`terrMask_${layout.portId}`, N, scene, true);
  const c = tex.getContext(), k = N / (MASK_HALF * 2);
  const P = (x, z) => [(x + MASK_HALF) * k, (z + MASK_HALF) * k];
  c.fillStyle = '#000'; c.fillRect(0, 0, N, N);
  c.globalCompositeOperation = 'lighter'; c.lineCap = c.lineJoin = 'round';
  const stroke = (pts, width, color, blur) => {
    c.filter = `blur(${blur * k}px)`; c.strokeStyle = color; c.lineWidth = width * k; c.beginPath();
    pts.forEach((p, i) => { const [u, v] = P(p.x, p.z); if (i) c.lineTo(u, v); else c.moveTo(u, v); }); c.stroke();
  };
  for (const b of layout.buildings) {
    const [u, v] = P(b.x - b.w / 2 - 1.8, b.z - b.d / 2 - 1.8);
    c.filter = `blur(${1.5 * k}px)`; c.fillStyle = 'rgb(0,190,0)'; c.fillRect(u, v, (b.w + 3.6) * k, (b.d + 3.6) * k);
  }
  const plan = layout.plan, box = (q, g, color, blur) => { const [u, v] = P(q.x - q.w / 2 - g, q.z - q.d / 2 - g); c.filter = `blur(${blur * k}px)`; c.fillStyle = color; c.fillRect(u, v, (q.w + g * 2) * k, (q.d + g * 2) * k); };
  const ends = (s) => [{ x: s.x0, z: s.z0 }, { x: s.x1, z: s.z1 }];
  if (plan.squares.length) for (const q of plan.squares) box(q, 2, 'rgb(0,235,0)', 2);
  else { const [u, v] = P(0, 4); c.filter = `blur(${4 * k}px)`; c.fillStyle = 'rgb(0,225,0)'; c.beginPath(); c.ellipse(u, v, 26 * k, 22 * k, 0, 0, 7); c.fill(); }
  for (const s of plan.streets) stroke(ends(s), s.w + 2.6, 'rgb(0,235,0)', 1.4);
  for (const pts of layout.paths || []) stroke(pts, 2.8, 'rgb(0,240,0)', 0.9);
  if (!plan.dirt) { for (const q of plan.squares) box(q, 0.4, 'rgb(255,0,0)', 0.35); for (const s of plan.streets) if (s.w > 4.6) stroke(ends(s), s.w, 'rgb(255,0,0)', 0.3); }
  // Bare earth is only bare where feet fall: grass takes back the rest of a commons in ragged patches.
  if (!plan.squares.length) {
    const r = new RNG(layout.portId, 'grass'), lane = (x) => Math.abs(x) < 4; c.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 46; i++) {
      const a = r.float(0, 6.28), d = 27 * Math.sqrt(r.float(0.05, 1)), x = Math.cos(a) * d, z = 4 + Math.sin(a) * d * 0.85, s = r.float(0.8, 2.6);
      if (lane(x) || layout.buildings.some((b) => Math.abs(x - b.x) < b.w / 2 + 2 && Math.abs(z - b.z) < b.d / 2 + 2)) continue;
      for (let j = 0; j < 5; j++) { const [u, v] = P(x + r.float(-s, s), z + r.float(-s, s)); c.filter = `blur(${0.5 * k}px)`; c.fillStyle = `rgba(0,0,0,${r.float(0.45, 0.95)})`; c.beginPath(); c.ellipse(u, v, s * r.float(0.4, 0.9) * k, s * r.float(0.3, 0.7) * k, r.float(0, 3), 0, 7); c.fill(); }
    }
  }
  // Carts wear the same tracks year after year, never quite straight, and swing wide where streets meet.
  const w = new RNG(layout.portId, 'ruts'); c.globalCompositeOperation = 'lighter';
  if (!layout.isVillage) for (const s of plan.streets) {
    const dx = s.x1 - s.x0, dz = s.z1 - s.z0, L = Math.hypot(dx, dz); if (s.w < 3.4 || L < 8) continue;
    const ux = dx / L, uz = dz / L, n = Math.ceil(L / 1.5);
    for (let cart = 0; cart < (s.w > 6 ? 3 : 2); cart++) {
      const off = w.float(-0.5, 0.5) * Math.max(0, s.w - 2.6), a = w.float(0, 6.28), b = w.float(0, 6.28), over = 7, mid = (d) => off + Math.sin(d * 0.11 + a) * 0.55 + Math.sin(d * 0.29 + b) * 0.18;
      for (const wheel of [-0.68, 0.68]) stroke(Array.from({ length: n + 1 }, (_, i) => { const d = -over + (L + over * 2) * i / n, q = mid(d) + wheel; return { x: s.x0 + ux * d - uz * q, z: s.z0 + uz * d + ux * q }; }), 0.26, `rgb(0,0,${cart ? 110 : 190})`, 0.07);
    }
  }
  c.filter = 'none'; c.globalCompositeOperation = 'source-over';
  tex.wrapU = tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  // Keep a CPU copy so foliage stays off the streets.
  const img = c.getImageData(0, 0, N, N).data;
  layout.trodden = (x, z) => {
    const [u, v] = P(x, z); if (u < 0 || v < 0 || u >= N || v >= N) return 0;
    const i = ((v | 0) * N + (u | 0)) * 4; return Math.max(img[i], img[i + 1]) / 255;
  };
  tex.update(false);
  return tex;
}

export function buildTerrain(scene, layout, o) { return finish(terrainSteps(scene, layout, o)); }
export function* terrainSteps(scene, layout, { segments = 232, mask = null, name = null } = {}) {
  const t = layout.terra, g = yield* gridSteps(t, segments), w = g.n + 1;
  layout.grid = g;
  const count = w * w;
  const pos = new Float32Array(count * 3), nrm = new Float32Array(count * 3), info = new Float32Array(count * 3);
  const keep = new Uint8Array(count);
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    if (!i && j % 8 === 7) yield;
    const k = j * w + i, x = -g.half + i * g.cell, z = -g.half + j * g.cell, H = g.h;
    pos[k * 3] = x; pos[k * 3 + 1] = H[k]; pos[k * 3 + 2] = z;
    const l = H[k - (i > 0 ? 1 : 0)], r = H[k + (i < g.n ? 1 : 0)], d = H[k - (j > 0 ? w : 0)], u = H[k + (j < g.n ? w : 0)];
    const nx = l - r, nz = d - u, ny = 2 * g.cell, il = 1 / Math.hypot(nx, ny, nz);
    nrm[k * 3] = nx * il; nrm[k * 3 + 1] = ny * il; nrm[k * 3 + 2] = nz * il;
    const s = coastDistance(t, x, z);
    keep[k] = s > -150 ? 1 : 0;
    info[k * 3] = forestDensity(t, x, z); info[k * 3 + 1] = clamp(s, -60, 120);
    info[k * 3 + 2] = t.main ? lerp(t.dry, drynessAt(t.main.x + x, t.main.z + z), smooth(g.half * 0.6, g.half, Math.max(Math.abs(x), Math.abs(z)))) : t.dry || 0;
  }
  const idx = [];
  for (let j = 0; j < g.n; j++) for (let i = 0; i < g.n; i++) {
    const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
    if (!(keep[a] | keep[b] | keep[c] | keep[d])) continue;
    idx.push(a, b, c, b, d, c);
  }
  yield;
  const mesh = new Mesh(name || `island_${layout.portId}`, scene);
  const vd = new VertexData();
  vd.positions = pos; vd.normals = nrm; vd.indices = new Uint32Array(idx);
  vd.applyToMesh(mesh);
  mesh.setVerticesBuffer(new VertexBuffer(scene.getEngine(), info, 'terrInfo', false, false, 3));
  mesh.material = terrainMaterial(scene, `terrain_${layout.portId}_${segments}`, mask, MASK_HALF, t.dry || 0, !!t.main);
  mesh.receiveShadows = true;
  mesh.onDisposeObservable.addOnce(() => { mesh.material?.dispose(false, false); mask?.dispose(); });
  return mesh;
}
