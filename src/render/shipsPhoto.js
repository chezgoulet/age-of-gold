// Photoscanned 17th-century hulls with a live rig: yards brace to the wind,
// canvas fills, luffs and furls. One spar mesh and one sail mesh per ship keep
// a whole fleet cheap. Hulls come from tools/build-world-ships.py.
import { peopleReady } from './people.js';
import {
  LoadAssetContainerAsync, Mesh, VertexData, TransformNode, PBRMaterial, MaterialPluginBase, DynamicTexture, RawTexture, Texture, Color3, MeshBuilder, Vector3, BoundingInfo,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/index.js';
import { scannedRoll, spritsailRoll } from './spritsail.js';
import { sternboard } from './sternboard.js';
import { gunGeometry, measurePorts, portsFor } from './gunports.js';
import { SHIP_BY_ID } from '../sim/content.js';
import { createFlag, flagMaterial } from './flags.js';
import { createCharacter } from './character.js';
import { assetsLoaded } from './assets.js';
import { Aloft, footropes, netsFor } from './aloft.js';
import { furlOf } from '../sim/topmen.js';

const lib = new Map();
// The panes of the stern lanterns the hulls already have: middles, faces, half the width of a pane, and [height, how far out] at foot and head of each row.
const LAMPS = {
  frigate: { at: [[1.76, -17.38], [-1.76, -17.38]], faces: 4, half: 0.165, rows: [[[9.31, 0.245], [9.45, 0.265]], [[9.57, 0.27], [9.75, 0.298]], [[9.86, 0.3], [9.95, 0.318]]] },
  fluyt: { at: [[0, -10.735]], faces: 8, half: 0.055, rows: [[[5.46, 0.186], [5.63, 0.19]], [[5.71, 0.205], [5.8, 0.225]]] },
};
function lanternPanes(scene, { at, faces, half, rows }, name) {
  const vd = new VertexData(); vd.positions = []; vd.normals = []; vd.indices = [];
  for (const [x, z] of at) for (let f = 0; f < faces; f++) for (const [[y0, r0], [y1, r1]] of rows) {
    const a = f / faces * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), o = vd.positions.length / 3;
    for (const [y, r, w] of [[y0, r0, -half], [y0, r0, half], [y1, r1, half], [y1, r1, -half]]) { vd.positions.push(x + s * r + c * w, y, z + c * r - s * w); vd.normals.push(s, 0, c); }
    vd.indices.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const m = new Mesh(name, scene); vd.applyToMesh(m); return m;
}
let decks = null;
// Pieces the scans left hanging in the air where a yard was cut away: [part, middle, half its size], in the hull's metres.
const YARD_F = [[0, 9.4, 8.2], [0.75, 0.25, 0.35]], STRAY = [[2.55, 4.1, -1.5], [0.2, 0.45, 0.12]];
const LOOSE = {
  fluyt: { rig_fore: [[[0, 7.75, 5.9], [0.6, 0.2, 0.3]]], rig_main: [[[0, 8.7, -0.7], [0.7, 0.25, 0.35]]] },
  galleon: { rig_fore: [YARD_F], rig_main: [STRAY] }, merchant: { rig_fore: [YARD_F], rig_main: [STRAY] }, frigate: {},
};
function clearLoose(data, boxes = [], bow = false) {
  if (!boxes.length && !bow) return data;
  const P = data.positions, I = data.indices, hung = (i) => boxes.some(([c, h]) => c.every((v, a) => Math.abs(P[i * 3 + a] - v) < h[a])) || (bow && scannedRoll(data.uvs[i * 2], data.uvs[i * 2 + 1])), out = [];
  for (let i = 0; i < I.length; i += 3) if (!(hung(I[i]) && hung(I[i + 1]) && hung(I[i + 2]))) out.push(I[i], I[i + 1], I[i + 2]);
  data.indices = out; return data;
}
export function shipsReady() { return lib.size === 4; }
export async function loadShips(scene) {
  if (shipsReady()) return;
  const base = `${import.meta.env?.BASE_URL || './'}assets/world/ships/`;
  decks = await (await fetch(`${base}decks.json`)).json();
  await Promise.all(Object.keys(decks).map(async (name) => {
    const c = await LoadAssetContainerAsync(`${base}${name}.glb`, scene), parts = {};
    for (const m of c.meshes) {
      if (!m.getTotalVertices()) continue;
      m.computeWorldMatrix(true); m.bakeTransformIntoVertices(m.getWorldMatrix());
      const part = m.name.replace(/_primitive\d+$/, ''); parts[part] = { data: clearLoose(VertexData.ExtractFromMesh(m, true, true), LOOSE[name][part.replace('_lod', '')], name !== 'frigate' && part.startsWith('rig_bow')), mat: m.material };
    }
    for (const mat of c.materials) { mat.environmentIntensity = 0.9; mat.transparencyMode = 0; mat.albedoColor = new Color3(1.7, 1.6, 1.5); mat.metallic = 0; mat.twoSidedLighting = false; scene.addMaterial(mat); }
    const wood = new Map(c.materials.filter((mat) => !/rigging/.test(mat.name)).map((mat) => [mat, timbered(scene, mat)])); for (const p of Object.values(parts)) p.mat = wood.get(p.mat) || p.mat;
    lib.set(name, { name, parts, ...decks[name], templates: new Map(), mats: new Map() });
  }));
}

const HULL_OF = {
  galleon: 'galleon', carrack: 'galleon', treasure_galleon: 'galleon', war_galleon: 'frigate', fluyt: 'fluyt',
  merchantman: 'merchant', east_indiaman: 'merchant', barque: 'merchant', snow: 'merchant', bomb_ketch: 'merchant',
};
const hullOf = (cls) => HULL_OF[cls.id] || (cls.length < 25 ? 'fluyt' : cls.length < 27 ? 'merchant' : 'frigate');
const TINT = { Pirate: [0.62, 0.56, 0.52], Spain: [1.06, 0.92, 0.78], France: [0.92, 0.95, 1.02], Netherlands: [1.05, 0.98, 0.86] };

// Square canvas per mast in hull metres: yard height, half width, foot height.
const YARDS = {
  fluyt: { fore: [[9.0, 3.5, 4.9], [16.0, 2.7, 9.4], [19.2, 1.7, 16.3]], main: [[9.7, 3.9, 4.8], [17.0, 2.9, 10.1], [20.9, 1.9, 17.3]], mizzen: [[12.0, 1.7, 8.4]] },
  galleon: { fore: [[11.6, 5.0, 7.0], [19.6, 3.8, 12.1], [23.9, 2.5, 19.9]], main: [[13.2, 5.8, 6.9], [22.3, 4.4, 13.7], [28.0, 2.7, 22.7]], mizzen: [[18.6, 2.5, 13.4]] },
  frigate: { fore: [[11.8, 5.3, 7.4], [19.8, 4.0, 12.3], [24.3, 2.6, 20.1]], main: [[12.8, 6.1, 6.9], [21.8, 4.6, 13.3], [27.6, 2.9, 22.2]], mizzen: [[20.0, 2.9, 14.4]] },
};
YARDS.merchant = YARDS.galleon;
const SPRIT = { fluyt: [13.0, 6.0], galleon: [18.2, 8.0], merchant: [18.2, 8.0], frigate: [20.6, 8.6] };

function rigPlan(cls, H) {
  const r = cls.rig, n = cls.masts || 1;
  const plan = { masts: [], square: {}, gaff: [], lateen: [], jibs: 2, bermuda: r === 'Bermuda' };
  const sq = (m, a, b) => { plan.square[m] = YARDS[H.name][m].slice(a, b); };
  if (r === 'Lateen') { plan.masts = [['main'], ['fore', 'main'], ['fore', 'main', 'mizzen']][Math.min(n, 3) - 1]; plan.lateen = [...plan.masts]; plan.jibs = n > 2 ? 1 : 0; }
  else if (r === 'Sloop' || r === 'Bermuda') { plan.masts = ['main']; plan.gaff = ['main']; if (r === 'Sloop') sq('main', 1, 2); }
  else if (r === 'Ketch') { plan.masts = ['main', 'mizzen']; plan.gaff = ['main', 'mizzen']; sq('main', 1, 2); }
  else if (r === 'Lugger') { plan.masts = ['fore', 'main']; plan.gaff = ['fore', 'main']; plan.jibs = 1; }
  else if (r === 'Schooner') { plan.masts = ['fore', 'main']; plan.gaff = ['fore', 'main']; sq('fore', 1, 2); }
  else if (r === 'Brigantine') { plan.masts = ['fore', 'main']; plan.gaff = ['main']; sq('fore', 0, 3); sq('main', 1, 2); }
  else if (n < 3) { plan.masts = ['fore', 'main']; sq('fore', 0, cls.length > 24 ? 3 : 2); sq('main', 0, cls.length > 24 ? 3 : 2); }
  else {
    plan.masts = ['fore', 'main', 'mizzen']; const top = cls.length > 31 ? 3 : 2;
    sq('fore', 0, top); sq('main', 0, top);
    if (r === 'Barque' || r === 'Snow') plan.gaff = ['mizzen'];
    else { sq('mizzen', 0, 1); if (H.name === 'frigate') plan.gaff = ['mizzen']; else plan.lateen = ['mizzen']; }
  }
  return plan;
}

/** The guns of a class, one mesh for all her sisters, and where their muzzles are. */
function gunsOf(scene, H, cls) {
  const n = Math.min(24, Math.ceil((cls.maxGuns || 0) / 2)), key = `guns_${n}`; let t = H.templates.get(key);
  if (!n || (t && !t.isDisposed())) return n ? t : null;
  H.reach ||= measurePorts(H.name, Object.entries(H.parts).filter(([k]) => k.startsWith('hull') && !k.endsWith('_lod')).map(([, v]) => v.data));
  const g = gunGeometry(H.name, portsFor(H.name, n), H.reach), vd = new VertexData(); for (const k of ['positions', 'normals', 'colors', 'indices']) vd[k] = g[k];
  t = new Mesh(`shipT_${H.name}_${key}`, scene); vd.applyToMesh(t); t.setEnabled(false); t.metadata = { muzzles: g.muzzles }; H.templates.set(key, t); return t;
}

function profile(list, u) {
  const p = list.filter((e) => e[1] != null);
  if (u <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++) if (u <= p[i][0]) { const [a, b] = [p[i - 1], p[i]]; return a[1] + (b[1] - a[1]) * (u - a[0]) / (b[0] - a[0]); }
  return p[p.length - 1][1];
}

function template(scene, H, key, names) {
  let t = H.templates.get(key);
  if (t && !t.isDisposed()) return t;
  const found = names.map((n) => H.parts[n]).filter(Boolean); if (!found.length) return null;
  const vd = new VertexData(); vd.positions = []; vd.normals = []; vd.uvs = []; vd.indices = [];
  for (const { data } of found) {
    const o = vd.positions.length / 3;
    for (const k of ['positions', 'normals', 'uvs']) for (let i = 0; i < data[k].length; i++) vd[k].push(data[k][i]);
    for (let i = 0; i < data.indices.length; i++) vd.indices.push(data.indices[i] + o);
  }
  t = new Mesh(`shipT_${H.name}_${key}`, scene); vd.applyToMesh(t); t.setEnabled(false); t.metadata = { src: found[0].mat };
  H.templates.set(key, t); return t;
}
function tinted(H, mat, nation) {
  const scene = mat.getScene();
  const k = `${mat.name}_${nation}`; if (H.mats.has(k)) return H.mats.get(k);
  const c = TINT[nation]; let m = mat;
  if (c) { m = mat.timber ? timbered(scene, mat, k) : mat.clone(k); m.albedoColor = new Color3(c[0] * 1.7, c[1] * 1.6, c[2] * 1.5); }
  H.mats.set(k, m); return m;
}

const mats = new WeakMap();
function sharedMats(scene) {
  let s = mats.get(scene); if (s) return s;
  const spar = new PBRMaterial('shipSpars', scene); spar.metallic = 0; spar.roughness = 0.78; spar.environmentIntensity = 0.6;
  const glow = new PBRMaterial('shipLantern', scene); glow.backFaceCulling = false; glow.albedoColor = new Color3(1, 0.7, 0.35); glow.emissiveColor = new Color3(1, 0.55, 0.2); glow.emissiveIntensity = 2.2; glow.roughness = 0.5; glow.metallic = 0;
  s = { spar, glow, sail: new Map() }; mats.set(scene, s); return s;
}
/** A hull is one scan stretched over a whole ship. Within a few paces it is given what the scan was too coarse to hold: grain along the planks, pores, tar and wear. */
class HullGrain extends MaterialPluginBase {
  constructor(material) { super(material, 'GaHullGrain', 166, { GAHULL: false }, true, true); }
  getClassName() { return 'HullGrain'; }
  prepareDefines(d) { d.GAHULL = true; }
  getCustomCode(type) {
    // All of it is worked out in metres along the ship herself: far out on the chart, two neighbouring pixels share one world position.
    if (type === 'vertex') return { CUSTOM_VERTEX_DEFINITIONS: 'varying vec3 gaHullAt; varying vec3 gaHullN; varying vec3 gaHullUp; varying vec3 gaHullOut;', CUSTOM_VERTEX_MAIN_END: 'gaHullAt = position * length(mat3(finalWorld) * vec3(1.0, 0.0, 0.0)); gaHullN = normal; // a hull is scaled up when it is placed\n gaHullUp = normalize(mat3(finalWorld) * vec3(0.0, 1.0, 0.0)); gaHullOut = normalize(mat3(finalWorld) * vec3(1.0, 0.0, 0.0));' };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `varying vec3 gaHullAt; varying vec3 gaHullN; varying vec3 gaHullUp; varying vec3 gaHullOut; vec3 gaTilt = vec3(0.0);
        float ghHash(vec2 p) { p = fract(mod(p, 289.0) * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
        float ghNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ghHash(i), ghHash(i + vec2(1.0, 0.0)), f.x), mix(ghHash(i + vec2(0.0, 1.0)), ghHash(i + vec2(1.0, 1.0)), f.x), f.y); }
        // broad grain, fine grain, open cracks
        vec3 ghGrain(vec2 q, float keep) { q.y += 0.006 * sin(q.x * 5.0 + 9.0 * ghNoise(q * vec2(0.9, 5.0))); return vec3(ghNoise(vec2(q.x * 1.3, q.y * 58.0)), mix(0.5, ghNoise(vec2(q.x * 4.0, q.y * 260.0)), keep), smoothstep(0.86, 0.95, ghNoise(vec2(q.x * 2.2 + 5.0, q.y * 85.0))) * keep); }`,
      CUSTOM_FRAGMENT_UPDATE_ALBEDO: `{
        vec3 gaN = abs(gaHullN); bool level = gaN.y >= gaN.x && gaN.y >= gaN.z; float near = 1.0 - smoothstep(5.0, 15.0, distance(vPositionW, vEyePosition.xyz));
        vec2 gu = level ? gaHullAt.zx : gaN.x >= gaN.z ? gaHullAt.zy : gaHullAt.xy; float wide = fwidth(gu.y), wideX = fwidth(gu.x); // slopes are taken here, outside every branch: WebGPU refuses them inside one
        #if defined(ALBEDO)
        // The scan has some 65 texels to a metre. Where one of them covers several pixels it is only a smear: calm it, and let the grain be the detail.
        float big = smoothstep(1.6, 5.0, 1.0 / max(length(fwidth(vAlbedoUV)) * 2048.0, 0.001)) * (1.0 - smoothstep(5.0, 11.0, distance(vPositionW, vEyePosition.xyz)));
        #else
        float big = 0.0;
        #endif
        #if defined(ALBEDO)
        if (big > 0.0) { vec3 fineP = max(textureLod(albedoSampler, vAlbedoUV, 0.0).rgb, vec3(0.02)), calmP = textureLod(albedoSampler, vAlbedoUV, 4.0).rgb; surfaceAlbedo *= mix(vec3(1.0), clamp(pow(calmP / fineP, vec3(2.2)), 0.25, 4.0), big * 0.85); }
        #endif
        if (near > 0.0) {
          vec2 q = vec2(gu.x, gu.y + ghNoise(gu * vec2(1.1, 7.0)) * 0.05); float keep = 1.0 - smoothstep(0.0022, 0.0055, wide), worn = ghNoise(gu * vec2(0.8, 2.6) + 11.0);
          vec3 g = ghGrain(q, keep), h = ghGrain(q + vec2(0.0, 0.0012), keep);
          surfaceAlbedo *= mix(1.0, (0.84 + 0.14 * g.x + 0.18 * g.y) * mix(0.92, 1.08, worn) * (1.0 - 0.35 * g.z), near * 0.85);
          if (big > 0.0) { // short flecks, hairline checks and a few old dents
            float fleck = mix(0.5, ghNoise(vec2(q.x * 19.0, q.y * 230.0) + 7.0), keep), check = smoothstep(0.74, 0.84, ghNoise(vec2(q.x * 4.6 + 3.0, q.y * 120.0))) * keep, dent = smoothstep(0.80, 0.95, ghNoise(gu * 17.0 + 60.0));
            #if defined(ALBEDO)
            if (level) { // hatch covers and rails were painted as one blur: pale level timber is laid in boards
              vec3 broad = pow(max(textureLod(albedoSampler, vAlbedoUV, 5.0).rgb, vec3(0.02)), vec3(2.2)); float lum = dot(broad, vec3(0.3, 0.59, 0.11)), laid = smoothstep(0.09, 0.17, lum) * (1.0 - smoothstep(2.6, 4.0, broad.r / max(broad.g, 0.004))) * big;
              float board = gu.y / 0.16, row = floor(board), soft = wide / 0.16, along = gu.x / 1.9 + ghHash(vec2(row, 4.0)), seam = abs(fract(board) - 0.5) * 2.0, butt = (0.5 - abs(fract(along) - 0.5)) * 1.9;
              vec3 wood = lum * vec3(1.40, 0.95, 0.58) * mix(0.80, 1.18, ghHash(vec2(row, floor(along)))) * (1.0 - 0.75 * smoothstep(0.90 - soft * 2.0, 0.97, seam)) * (1.0 - 0.6 * (1.0 - smoothstep(0.003, 0.010 + wideX, butt)));
              surfaceAlbedo = mix(surfaceAlbedo, wood, laid);
            }
            if (!level) { // the scan's smear is every colour at once: keep the paint of the whole strake, and lay it in planks
              vec3 broadP = pow(max(textureLod(albedoSampler, vAlbedoUV, 6.0).rgb, vec3(0.02)), vec3(2.2)); vec3 w3 = vec3(0.3, 0.59, 0.11); float hereL = max(dot(surfaceAlbedo, w3), 0.002), broadL = max(dot(broadP, w3), 0.002);
              vec3 paint = mix(vec3(broadL), broadP, 0.8) / broadL; float even = mix(hereL, clamp(hereL, broadL * 0.6, broadL * 1.5), 0.8);
              float plank = gu.y / 0.21, tier = floor(plank), run = gu.x / 3.4 + ghHash(vec2(tier, 9.0)), edge = abs(fract(plank) - 0.5) * 0.42, end = (0.5 - abs(fract(run) - 0.5)) * 3.4;
              vec3 strake = paint * even * mix(0.86, 1.12, ghHash(vec2(tier, floor(run) + 3.0))) * (1.0 - 0.55 * smoothstep(0.202 - wide, 0.208, edge)) * (1.0 - 0.45 * (1.0 - smoothstep(0.003, 0.009 + wideX, end)));
              surfaceAlbedo = mix(surfaceAlbedo, strake, big * 0.9);
            }
            #endif
            surfaceAlbedo *= mix(1.0, (0.78 + 0.10 * g.x + 0.34 * fleck) * mix(0.90, 1.10, ghNoise(gu * vec2(3.1, 13.0) + 31.0)) * (1.0 - 0.5 * check) * (1.0 - 0.22 * dent), big);
          }
          gaTilt = (level ? gaHullOut : gaHullUp) * clamp(dot(h - g, vec3(0.55, 0.45, -0.9)) * 1.1, -0.35, 0.35) * near * keep;
        }
      }`,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: 'normalW = normalize(normalW - gaTilt); // the grain stands up from the wood',
    };
  }
}
/** The scan's own maps on a material written in the language the grain is written in; the loader's are not. */
function timbered(scene, g, name = g.name) {
  const m = new PBRMaterial(name, scene, true);
  for (const k of ['albedoTexture', 'bumpTexture', 'metallicTexture', 'useRoughnessFromMetallicTextureAlpha', 'useRoughnessFromMetallicTextureGreen', 'useMetallnessFromMetallicTextureBlue', 'invertNormalMapX', 'invertNormalMapY', 'roughness', 'metallic', 'environmentIntensity', 'transparencyMode', 'twoSidedLighting', 'backFaceCulling', 'sideOrientation']) if (g[k] !== undefined) m[k] = g[k];
  m.albedoColor = g.albedoColor.clone(); m.timber = true; new HullGrain(m); return m;
}
/** The sun behind a sail lights it like a lampshade. The engine's own version is lost here, because a sail lies in its own shadow. */
class SailLight extends MaterialPluginBase {
  constructor(material) { super(material, 'GaSailLight', 165, { GASAIL: false }, true, true); }
  getClassName() { return 'SailLight'; }
  prepareDefines(d) { d.GASAIL = true; }
  getUniforms() { return { ubo: [{ name: 'gaSailSun', size: 4, type: 'vec4' }, { name: 'gaSailLit', size: 4, type: 'vec4' }], fragment: 'uniform vec4 gaSailSun; uniform vec4 gaSailLit;' }; }
  bindForSubMesh(ubo, scene) {
    const sun = scene.__gaSun, d = sun?.direction, c = sun?.diffuse;
    ubo.updateFloat4('gaSailSun', d ? -d.x : 0, d ? -d.y : 1, d ? -d.z : 0, sun ? sun.intensity : 0); ubo.updateFloat4('gaSailLit', c ? c.r : 1, c ? c.g : 1, c ? c.b : 1, scene.__gaNight || 0);
  }
  getCustomCode(type) {
    return type === 'vertex' ? null : { CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `{
      vec3 gaFace = normalize(normalW); if (dot(gaFace, viewDirectionW) < 0.0) gaFace = -gaFace;
      float gaBehind = clamp(dot(-gaFace, normalize(gaSailSun.xyz)), 0.0, 1.0), gaToward = pow(clamp(dot(-viewDirectionW, normalize(gaSailSun.xyz)), 0.0, 1.0), 3.0);
      finalEmissive += surfaceAlbedo * vec3(1.0, 0.87, 0.64) * gaSailLit.rgb * gaSailSun.w * gaBehind * (0.16 + 0.16 * gaToward) * (1.0 - 0.8 * gaSailLit.w);
    }` };
  }
}
/** The lie of the cloth, the same for every flag: panels that belly between their seams, reef bands, and creases drawn out from the corners. */
function sailRelief(scene) {
  const S = sharedMats(scene); if (S.relief) return S.relief;
  const W = 1024, H = 512, h = new Float32Array(W * H), px = new Uint8Array(W * H * 4), TAU = Math.PI * 2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x % 512) / 512, v = y / H, p = (u * 10) % 1, seam = Math.min(p, 1 - p); let q = 0.9 * Math.sin(Math.PI * p) + 1.1 * Math.exp(-((seam / 0.035) ** 2)); // y runs down the sail
    for (const [cx, cy, n] of [[0, 0, 15], [1, 0, 17], [0, 1, 13], [1, 1, 12]]) { const dx = u - cx, dy = v - cy, r = Math.hypot(dx, dy); q += 1.5 * Math.exp(-r * 3.4) * Math.min(1, r * 9) * Math.sin(Math.atan2(dy, dx) * n + r * 3); }
    q += 0.55 * Math.sin(v * TAU * 5.3 + Math.sin(u * TAU * 1.6) * 1.2) * (0.35 + v * 0.65) + 0.3 * Math.sin((u * 3.1 + v * 7.7) * TAU + Math.sin(v * 9)); for (const b of [0.188, 0.337]) q += 1.2 * Math.exp(-(((v - b) / 0.011) ** 2));
    h[y * W + x] = q;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const half = x < 512 ? 0 : 512, l = h[y * W + Math.max(half, x - 1)], r = h[y * W + Math.min(half + 511, x + 1)], a = h[Math.max(0, y - 1) * W + x], b = h[Math.min(H - 1, y + 1) * W + x], nx = (l - r) * 1.7, ny = (b - a) * 1.7, k = 127.5 / Math.hypot(nx, ny, 1), o = ((H - 1 - y) * W + x) * 4;
    px[o] = 127.5 + nx * k; px[o + 1] = 127.5 + ny * k; px[o + 2] = 127.5 + k; px[o + 3] = 255;
  }
  return (S.relief = RawTexture.CreateRGBATexture(px, W, H, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE));
}
// Hand-sewn canvas. Left half plain, right half carries the emblem if any.
function sailMaterial(scene, nation, torn = 0) {
  const S = sharedMats(scene), key = torn ? `${nation}_torn${torn}` : nation, hit = S.sail.get(key); if (hit) return hit;
  const t = new DynamicTexture(`sail_${key}`, { width: 1024, height: 512 }, scene, true), c = t.getContext();
  const old = nation === 'Pirate', base = old ? [150, 136, 114] : nation === 'Spain' ? [238, 220, 184] : [236, 225, 198];
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (const ox of [0, 512]) {
    c.save(); c.beginPath(); c.rect(ox, 0, 512, 512); c.clip();
    for (let i = 0; i < 10; i++) { const k = 0.94 + rnd() * 0.1; c.fillStyle = `rgb(${base.map((v) => Math.round(v * k)).join()})`; c.fillRect(ox + i * 51.2, 0, 52, 512); }
    for (let i = 0; i < 90; i++) { const x = ox + rnd() * 512, y = rnd() * 512, r = 20 + rnd() * 90, g = c.createRadialGradient(x, y, 0, x, y, r), a = (old ? 0.11 : 0.06) * rnd(); g.addColorStop(0, `rgba(70,52,30,${a})`); g.addColorStop(1, 'rgba(70,52,30,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); }
    for (let i = 0; i < 500; i++) { c.fillStyle = `rgba(${rnd() > 0.5 ? '255,248,225' : '60,46,30'},.05)`; c.fillRect(ox + rnd() * 512, rnd() * 512, 1, 20 + rnd() * 90); }
    if (ox && nation === 'Spain') { c.strokeStyle = 'rgba(140,28,26,.85)'; c.lineWidth = 34; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(ox + 256 - s * 170, 90); c.lineTo(ox + 256 + s * 170, 430); c.stroke(); } }
    c.strokeStyle = 'rgba(62,46,28,.42)'; c.lineWidth = 1.6; for (let i = 1; i < 10; i++) { c.beginPath(); c.moveTo(ox + i * 51.2, 0); c.lineTo(ox + i * 51.2, 512); c.stroke(); }
    c.fillStyle = 'rgba(82,62,38,.28)'; for (const y of [92, 168]) { c.fillRect(ox, y, 512, 9); for (let i = 0; i < 20; i++) c.fillRect(ox + 12 + i * 25.6, y - 7, 2, 24); }
    c.strokeStyle = 'rgba(58,42,24,.6)'; c.lineWidth = 9; c.strokeRect(ox + 2, 2, 508, 508);
    if (old) for (let i = 0; i < 5; i++) { c.fillStyle = `rgba(${90 + rnd() * 60},${80 + rnd() * 40},60,.8)`; c.fillRect(ox + 40 + rnd() * 400, 200 + rnd() * 240, 30 + rnd() * 40, 26 + rnd() * 40); }
    // Shot holes and split seams, scorched at the edges.
    for (let i = 0; i < [0, 9, 20][torn]; i++) {
      const x = ox + 30 + rnd() * 452, y = 40 + rnd() * 440, r = 7 + rnd() * 17, split = rnd() < 0.35 ? 45 + rnd() * 110 : 0, n = 11, pts = [];
      for (let k = 0; k < n; k++) { const a = (k / n) * 6.283, q = r * (0.6 + rnd() * 0.7); pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q * 1.2 + (Math.sin(a) > 0.5 ? split : 0)]); }
      const path = (g) => { c.beginPath(); pts.forEach(([px, py], k) => (k ? c.lineTo : c.moveTo).call(c, x + (px - x) * g, y + (py - y) * g)); c.closePath(); };
      c.fillStyle = 'rgba(52,36,20,.55)'; path(1.35); c.fill(); c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; path(1); c.fill(); c.globalCompositeOperation = 'source-over';
    }
    c.restore();
  }
  t.update();
  const m = new PBRMaterial(`sailMat_${key}`, scene, true); if (torn) { t.hasAlpha = true; m.transparencyMode = 1; m.alphaCutOff = 0.45; }
  m.albedoTexture = t; m.metallic = 0; m.roughness = 0.95; m.backFaceCulling = false; m.twoSidedLighting = true; m.environmentIntensity = 0.7;
  // Sun glows through the weave when the canvas is between it and the eye.
  m.bumpTexture = sailRelief(scene); m.bumpTexture.level = 0.8; new SailLight(m);
  S.sail.set(key, m); return m;
}

const NU = 9, NV = 7;
const WOOD = [0.13, 0.075, 0.04, 1], ROPE = [0.07, 0.055, 0.04, 1];

// Sails and spars, rebuilt in place whenever the trim changes.
class LiveRig {
  constructor(scene, H, cls, nation, parent, scale) {
    this.H = H; const plan = this.plan = rigPlan(cls, H);
    const [fu, mu, zu] = H.masts, U = { fore: fu, main: mu, mizzen: zu }, stern = -H.length / 2;
    this.sails = []; this.tubes = [];
    const order = plan.masts, tops = {};
    for (const m of order) tops[m] = H.tops[m];
    const deck = (u) => profile(H.deck, u);
    const tag = (m, s0, t0) => { for (let i = s0; i < this.sails.length; i++) this.sails[i].m = m; for (let i = t0; i < this.tubes.length; i++) this.tubes[i].m ??= m; };
    this.gone = null;
    for (const m of order) {
      const levels = plan.square[m] || [], u = U[m], s0 = this.sails.length, t0 = this.tubes.length;
      levels.forEach(([y, hw, foot], i) => {
        const low = i === 0 && levels.length > 1, belowHw = i > 0 ? levels[i - 1][1] : hw * 1.08;
        this.sails.push({ kind: 'square', u, a: [-hw, y, 0.42], b: [hw, y, 0.42], c: [belowHw * 0.98, foot, 0.42], d: [-belowHw * 0.98, foot, 0.42], depth: (y - foot) * 0.27, low, level: i, of: levels.length, emblem: m === 'main' && i === 0, phase: u + i * 2 });
        this.tubes.push({ yaw: 'square', u, a: [-hw * 1.1, y + 0.14, 0.34], b: [hw * 1.1, y + 0.14, 0.34], r: 0.05 + hw * 0.028, taper: true, col: WOOD });
        const aft = order[order.indexOf(m) + 1];
        for (const s of [-1, 1]) {
          this.tubes.push({ yaw: 'end', u, a: [s * hw * 1.05, y + 0.14, 0.34], fixed: aft ? [s * 0.12, Math.min(y * 0.92, tops[aft] * 0.8), U[aft]] : [s * H.beam * 0.36, deck(stern * 0.8) + 1.2, stern * 0.8], r: 0.018, col: ROPE });
          this.tubes.push({ yaw: 'end', u, a: [s * hw * 0.95, y + 0.14, 0.34], fixed: [0, y + hw * 0.55, u], r: 0.016, col: ROPE });
        }
      });
      for (const s of this.sails.slice(s0)) if (s.level < 2) for (const [a, b] of footropes(s, scale)) this.tubes.push({ yaw: 'square', u, a, b, r: 0.013 / scale.y, col: ROPE });
      if (plan.gaff.includes(m)) {
        const aft = order[order.indexOf(m) + 1], len = (aft ? u - U[aft] - 0.9 : (u - stern) * 0.94), d = Math.max(deck(u), deck(u - len * 0.8)) + 1.7;
        const throat = Math.min(tops[m] * 0.52, d + len * 1.15), peak = plan.bermuda ? tops[m] * 0.9 : throat + len * 0.34;
        const pl = plan.bermuda ? 0.3 : len * 0.72, th = plan.bermuda ? tops[m] * 0.9 : throat;
        this.sails.push({ kind: 'gaff', u, a: [0, th, -0.3], b: [0, peak, -0.3 - pl], c: [0, d + 0.25, -len], d: [0, d, -0.3], depth: len * 0.13, phase: u });
        this.tubes.push({ yaw: 'gaff', u, a: [0, d - 0.12, -0.2], b: [0, d + 0.12, -len * 1.05], r: 0.13, col: WOOD });
        if (!plan.bermuda) this.tubes.push({ yaw: 'gaff', u, a: [0, throat + 0.1, -0.2], b: [0, peak + 0.15, -pl * 1.06], r: 0.1, col: WOOD });
        this.tubes.push({ yaw: 'end', mode: 'gaff', u, a: [0, d + 0.1, -len], fixed: [0, d - 1.4, Math.max(stern * 0.97, u - len * 0.9)], r: 0.022, col: ROPE });
      }
      if (plan.lateen.includes(m)) {
        const d = deck(u) + 1.6, h = tops[m] * (m === 'mizzen' ? 0.9 : 0.82), half = (h - d) * 0.52;
        const A = [0.22, d + 0.8, half * 0.62], B = [0.22, h, -half * 0.86], C = [0.22, d + 0.6, -Math.min(half * 0.95, u - stern)];
        this.sails.push({ kind: 'lateen', u, a: A, b: B, c: C, d: [A[0], A[1] - 0.02, A[2] - 0.05], depth: half * 0.24, phase: u });
        this.tubes.push({ yaw: 'gaff', u, a: [0.22, A[1] - 0.6, A[2] + 0.5], b: [0.22, B[1] + 0.6, B[2] - 0.5], r: 0.1, col: WOOD });
      }
      tag(m, s0, t0);
    }
    // What the scans lack of shrouds and ratlines.
    this.nets = netsFor(H.name, order, scale.y);
    for (const m of order) for (const [a, b, r] of this.nets[m]?.add || []) this.tubes.push({ a, b, r: r / scale.y, col: ROPE, m });
    const s1 = this.sails.length, t1 = this.tubes.length;
    // Headsails and standing rigging that survives any mast layout.
    const front = order[0], fz = U[front], [su, sy] = SPRIT[H.name];
    for (let i = 0; i < plan.jibs; i++) {
      const t = i ? 0.5 : 0.96, tack = [0, sy - (1 - t) * (sy - deck(fz)) * 0.6 + 0.2, fz + (su - fz) * t], head = [0, tops[front] * (i ? 0.62 : 0.8), fz + 0.35];
      this.sails.push({ kind: 'jib', u: 0, a: head, b: [0, head[1] - 0.05, head[2] - 0.05], c: [0, deck(fz + 1.5) + 2.6 + (1 - i), fz + (i ? 1.2 : 2.2)], d: tack, depth: (su - fz) * 0.15, phase: i * 2 });
      this.tubes.push({ a: head, b: tack, r: 0.026, col: ROPE });
    }
    tag(front, s1, t1);
    order.forEach((m, i) => {
      const next = order[i + 1], from = this.tubes.length;
      if (next) this.tubes.push({ a: [0, tops[next] * 0.8, U[next]], b: [0, tops[m] * 0.45, U[m]], r: 0.028, col: ROPE });
      else for (const s of [-1, 1]) this.tubes.push({ a: [0, tops[m] * 0.82, U[m]], b: [s * H.beam * 0.3, deck(stern * 0.88) + 0.7, stern * 0.9], r: 0.024, col: ROPE });
      for (let j = from; j < this.tubes.length; j++) { this.tubes[j].m = m; this.tubes[j].m2 = next; }
    });
    this.furl = this.sails.map(() => 0); this.tight = this.sails.map(() => 1); this.wait = this.sails.map(() => 0); this.manned = this.sails.map(() => 0); this.brace = 0; this.swing = 0.3; this.lee = 1;
    this.sailMesh = this._sailMesh(scene, sailMaterial(scene, nation), parent);
    this.sparMesh = this._sparMesh(scene, parent);
    this.apply(0, 1);
    for (const m of [this.sailMesh, this.sparMesh]) { // measured with the sails set, and room for the yards to swing: without it they vanished whenever the keel was out of view
      m.refreshBoundingInfo(); const b = m.getBoundingInfo().boundingBox, room = new Vector3(2, 1, 5); m.setBoundingInfo(new BoundingInfo(b.minimum.subtract(room), b.maximum.add(room)));
    }
  }
  _sailMesh(scene, mat, parent) {
    const n = this.sails.length * (NU + 1) * (NV + 1), uv = [], idx = [];
    this.sails.forEach((s, k) => {
      const o = k * (NU + 1) * (NV + 1);
      for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) uv.push((i / NU) * 0.49 + (s.emblem ? 0.505 : 0.005), 1 - j / NV);
      for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = o + j * (NU + 1) + i, b = a + NU + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    });
    this.sp = new Float32Array(n * 3); this.sn = new Float32Array(n * 3); this.si = idx;
    const m = new Mesh('sails', scene), vd = new VertexData(); vd.positions = this.sp; vd.normals = this.sn; vd.uvs = uv; vd.indices = idx; vd.applyToMesh(m, true);
    m.material = mat; m.parent = parent; m.isPickable = false; m.receiveShadows = true; return m;
  }
  _sparMesh(scene, parent) {
    const idx = [], col = []; let o = 0;
    for (const t of this.tubes) {
      t.n = t.r < 0.05 ? 3 : 7; t.rings = t.taper ? 3 : 2;
      for (let r = 0; r < t.rings; r++) for (let i = 0; i < t.n; i++) col.push(...t.col);
      for (let r = 0; r < t.rings - 1; r++) for (let i = 0; i < t.n; i++) { const a = o + r * t.n + i, b = o + r * t.n + ((i + 1) % t.n); idx.push(a, a + t.n, b, b, a + t.n, b + t.n); }
      o += t.rings * t.n;
    }
    this.tp = new Float32Array(o * 3); this.tn = new Float32Array(o * 3);
    const m = new Mesh('shipSpars', scene), vd = new VertexData(); vd.positions = this.tp; vd.normals = this.tn; vd.colors = col; vd.indices = idx; vd.applyToMesh(m, true);
    m.material = sharedMats(scene).spar; m.parent = parent; m.isPickable = false; m.receiveShadows = true; return m;
  }
  // Ease towards the trim a real crew would set. relTo: wind heading relative to the bow.
  trim(dt, sailState, relTo) {
    const k = 1 - Math.exp(-dt * 0.8), side = Math.sin(relTo) >= 0 ? 1 : -1, off = Math.abs(relTo);
    const brace = Math.max(-0.62, Math.min(0.62, off > 2.5 ? side * 0.62 : relTo * 0.55));
    this.brace += (brace - this.brace) * k; this.lee += (side - this.lee) * k; this.swing += ((0.12 + (Math.PI - off) / Math.PI * 1.0) - this.swing) * k;
    this.luff = Math.max(0, (off - 2.35) / 0.8);
    let moving = Math.abs(brace - this.brace) > 0.01;
    this.sails.forEach((s, i) => {
      let t = s.kind === 'square' ? furlOf(sailState, s.level, s.of) : sailState >= 1 ? 0.35 * (2 - sailState) : 0.35 + (1 - sailState) * 0.65;
      if (this.wait[i] > 0) { this.wait[i] -= dt; if (t < 0.7) t = Math.max(t, Math.min(this.furl[i], 0.86)); } // the gaskets are still on: men are on their way up
      const d = t - this.furl[i]; if (Math.abs(d) > 0.004) moving = true; this.furl[i] += Math.sign(d) * Math.min(Math.abs(d), dt * 0.35);
      // Clewed up from the deck she hangs in bights; it takes hands on the yard, or time, to stow her snug.
      this.manned[i] -= dt; const was = this.tight[i]; this.tight[i] = Math.max(0, Math.min(1, was + (Math.abs(d) > 0.06 ? -dt : this.manned[i] > 0 ? 0 : dt * 0.06))); if (this.tight[i] !== was && this.furl[i] > 0.05) moving = true;
    });
    return moving;
  }
  /** Men are going up to this sail: she waits for them, but not for ever. */
  await(i, secs) { this.wait[i] = Math.max(this.wait[i], secs); this.manned[i] = Math.max(this.manned[i], 40); }
  /** One man's work at the yard: gaskets cast off, or canvas fisted in. */
  hand(i, dt) { this.wait[i] = 0; this.manned[i] = Math.max(this.manned[i], 1); this.tight[i] = Math.min(1, this.tight[i] + dt * 0.09); }
  /** Shot away? A ship with one mast loses her topsails and headsails; any other loses the mast entire. */
  _lost(s) { return !!this.gone && (this.plan.masts.length < 2 ? s.kind === 'square' || s.kind === 'jib' || s.yaw === 'square' || (s.yaw === 'end' && s.mode !== 'gaff') : s.m === this.gone || s.m2 === this.gone); }
  _yaw(kind) { return kind === 'square' ? this.brace : kind === 'gaff' ? -this.lee * this.swing : 0; }
  apply(time, wind) {
    const P = this.sp; let k = 0;
    this.sails.forEach((s, si) => {
      if (this._lost(s)) { for (let i = (NU + 1) * (NV + 1); i--;) { P[k++] = 0; P[k++] = 1; P[k++] = s.u; } return; }
      const f = this.furl[si], slack = 1 - this.tight[si], yaw = this._yaw(s.kind === 'square' ? 'square' : s.kind === 'jib' ? '' : 'gaff'), ca = Math.cos(yaw), sa = Math.sin(yaw), sq = s.kind === 'square', roll = s.kind === 'gaff' || s.kind === 'jib';
      const fill = s.depth * (0.45 + 0.6 * Math.min(1, wind)) * (1 - f) * (1 - Math.min(0.8, this.luff || 0)), flap = (0.05 + (this.luff || 0) * 0.35) * (1 - f);
      for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
        let u = i / NU, v = j / NV; const u0 = u, v0 = v;
        if (roll) u *= 1 - f * 0.94; else v *= 1 - f * (0.95 - 0.13 * slack);
        const w = [0, 1, 2].map((q) => (s.a[q] * (1 - u) + s.b[q] * u) * (1 - v) + (s.d[q] * (1 - u) + s.c[q] * u) * v);
        const belly = Math.pow(Math.sin(Math.PI * Math.min(1, v0 * 0.92 + 0.04)), 0.8) * Math.pow(Math.sin(Math.PI * (0.04 + u0 * 0.92)), 0.65);
        const wave = Math.sin(time * 2.6 + s.phase + u0 * 5 + v0 * 4) * flap * Math.sin(Math.PI * u0 * 0.9 + 0.1);
        let x = w[0], y = w[1], z = w[2];
        if (sq) {
          // Deep roach at the foot; a tidy bunt when stowed.
          y += (1 - Math.pow(u0 * 2 - 1, 2)) * v0 * (s.a[1] - s.d[1]) * 0.11 * (1 - f) - f * Math.sin(Math.PI * v0) * (0.12 + 0.3 * slack * Math.abs(Math.sin(u0 * 9.42)));
          z += fill * belly + wave + f * Math.sin(Math.PI * v0) * (0.24 + 0.24 * slack + 0.07 * Math.sin(u0 * 28));
          if (f > 0.7) { // stowed: rolled up snug under the fore side of the yard, or bundled there till somebody sees to it
            const k = ((f - 0.7) / 0.3) ** 1.5, R = (0.15 + 0.11 * slack + 0.025 * Math.sin(u0 * 28)) * (0.5 + 0.5 * Math.sin(Math.PI * (0.06 + u0 * 0.88))), g = v0 * 5.4; y += (s.a[1] - 0.1 - 0.1 * slack * Math.abs(Math.sin(u0 * 9.42)) + R * Math.cos(g) - y) * k; z += (0.5 + R * Math.sin(g) - z) * k;
          }
        } else {
          x += this.lee * fill * belly + wave * 0.8 + f * Math.sin(Math.PI * (roll ? u0 : v0) * 2) * 0.16;
          if (roll && f > 0.7) { // brailed in to the mast, or bundled along her stay
            const k = ((f - 0.7) / 0.3) ** 1.5, R = (0.12 + 0.03 * Math.sin(v0 * 22)) * (0.45 + 0.55 * Math.sin(Math.PI * (0.06 + v0 * 0.88))), g = u0 * 5.8, on = (q) => s.a[q] * (1 - v) + s.d[q] * v; x += (R * Math.sin(g) - x) * k; y += (on(1) - y) * k; z += (on(2) + R * Math.cos(g) - z) * k;
          }
        }
        P[k++] = x * ca + z * sa; P[k++] = y; P[k++] = s.u + z * ca - x * sa;
      }
    });
    VertexData.ComputeNormals(P, this.si, this.sn);
    this.sailMesh.updateVerticesData('position', P); this.sailMesh.updateVerticesData('normal', this.sn);
    // Spars and running rigging.
    const T = this.tp, N = this.tn, still = this._still === (this.gone || 1); this._still = this.gone || 1; k = 0;
    for (const t of this.tubes) {
      if (still && !t.yaw) { k += t.rings * t.n * 3; continue; } // stays, and shrouds do not move
      if (this._lost(t)) { for (let i = t.rings * t.n; i--;) { N[k] = 0; T[k++] = 0; N[k] = 1; T[k++] = 1; N[k] = 0; T[k++] = 0; } continue; }
      const yaw = this._yaw(t.yaw === 'end' ? t.mode || 'square' : t.yaw), ca = Math.cos(yaw), sa = Math.sin(yaw), o = t.u || 0;
      const turn = (p) => (t.yaw ? [p[0] * ca + p[2] * sa, p[1], o + p[2] * ca - p[0] * sa] : p);
      const a = turn(t.a), b = t.fixed || turn(t.b), d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d) || 1;
      const dx = d[0] / L, dy = d[1] / L, dz = d[2] / L, up = Math.abs(dy) > 0.9;
      let ex = up ? 0 : -dz, ey = up ? dz : 0, ez = up ? -dy : dx; const el = Math.hypot(ex, ey, ez); ex /= el; ey /= el; ez /= el;
      const fx = dy * ez - dz * ey, fy = dz * ex - dx * ez, fz = dx * ey - dy * ex;
      for (let r = 0; r < t.rings; r++) {
        const q = r / (t.rings - 1), rad = t.r * (t.taper && r !== 1 ? 0.5 : 1);
        for (let i = 0; i < t.n; i++) {
          const g = (i / t.n) * Math.PI * 2, c = Math.cos(g), s = Math.sin(g), nx = ex * c + fx * s, ny = ey * c + fy * s, nz = ez * c + fz * s;
          N[k] = nx; T[k++] = a[0] + d[0] * q + nx * rad; N[k] = ny; T[k++] = a[1] + d[1] * q + ny * rad; N[k] = nz; T[k++] = a[2] + d[2] * q + nz * rad;
        }
      }
    }
    this.sparMesh.updateVerticesData('position', T); this.sparMesh.updateVerticesData('normal', N);
  }
}

/** Where the deck-duel camera stands back, out and up from the player's mark: far enough to see both fighters and the deck. */
export const DUEL_VIEW = { side: 1, back: 4.0, out: 1.9, up: 2.55 };
export const DUEL_LOOK = 0.55;

/**
 * What stands on a hull's deck, as a grid of the highest thing below head height.
 * Read once per hull from its own triangles, so nobody fights in the ship's boat.
 */
const CELL = 0.25;
function deckFloor(H) {
  if (H.floor) return H.floor;
  const nz = Math.ceil(H.length / CELL), nx = Math.ceil((H.beam * 1.1) / CELL), top = new Float32Array(nz * nx).fill(-99), x0 = -nx * CELL / 2, z0 = -nz * CELL / 2;
  for (const [name, { data }] of Object.entries(H.parts)) {
    if (/_lod$/.test(name)) continue;
    const P = data.positions, I = data.indices;
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, m = Math.min(24, 1 + Math.ceil(Math.max(Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]), Math.hypot(P[a] - P[c], P[a + 1] - P[c + 1], P[a + 2] - P[c + 2]), Math.hypot(P[c] - P[b], P[c + 1] - P[b + 1], P[c + 2] - P[b + 2])) / 0.2));
      for (let u = 0; u <= m; u++) for (let v = 0; v <= m - u; v++) {
        const s = u / m, t = v / m, q = 1 - s - t, x = P[a] * q + P[b] * s + P[c] * t, y = P[a + 1] * q + P[b + 1] * s + P[c + 1] * t, z = P[a + 2] * q + P[b + 2] * s + P[c + 2] * t;
        const gx = Math.floor((x - x0) / CELL), gz = Math.floor((z - z0) / CELL); if (gx < 0 || gz < 0 || gx >= nx || gz >= nz || y > profile(H.deck, z) + 2.4) continue;
        const k = gz * nx + gx; if (y > top[k]) top[k] = y;
      }
    }
  }
  return (H.floor = { at: (x, z) => { const gx = Math.floor((x - x0) / CELL), gz = Math.floor((z - z0) / CELL); return gx < 0 || gz < 0 || gx >= nx || gz >= nz ? -99 : top[gz * nx + gx]; } });
}

/** Every hull and rig merged ahead of time, so a sail coming over the horizon costs nothing. */
export function prewarmHulls(scene, classIds) {
  for (const id of classIds) {
    const cls = SHIP_BY_ID.get(id), H = cls && lib.get(hullOf(cls)); if (!H) continue;
    gunsOf(scene, H, cls); const rigs = ['bow', ...rigPlan(cls, H).masts].map((m) => `rig_${m}`), rk = rigs.join('-');
    for (const h of Object.keys(H.parts).filter((n) => n.startsWith('hull'))) template(scene, H, h, [h]);
    template(scene, H, rk, rigs); template(scene, H, `${rk}_lod`, rigs.map((r) => `${r}_lod`));
  }
}

export function buildPhotoShip(scene, classId, { nation = 'England', nameKey = 'a', quality = 'high', hero = false, name = '' } = {}) {
  const cls = SHIP_BY_ID.get(classId) || SHIP_BY_ID.get('sloop'), H = lib.get(hullOf(cls));
  const root = new TransformNode(`ship_${classId}_${nameKey}`, scene), body = new TransformNode(`shipBody_${nameKey}`, scene);
  body.parent = root;
  const sx = cls.beam / H.beam, sz = cls.length / H.length, sy = Math.sqrt(sx * sz) * 0.98;
  body.scaling.set(sx, sy, sz); body.position.y = -0.3 * sy;
  const rig = new LiveRig(scene, H, cls, nation, body, { x: sx, y: sy, z: sz });
  const near = [], far = [];
  const add = (list, key, names) => {
    const t = template(scene, H, key, names); if (!t) return;
    const m = new Mesh(`${key.startsWith('hull') ? 'hull' : 'rigging'}_${key}_${nameKey}`, scene, body); t.geometry.applyToMesh(m); // clone() would copy every setting of a plain mesh, at several milliseconds each
    m.material = tinted(H, t.metadata.src, nation); m.receiveShadows = true; m.isPickable = key === 'hull'; list.push(m);
  };
  const hulls = Object.keys(H.parts).filter((n) => n.startsWith('hull') && !n.endsWith('_lod'));
  const rigs = ['bow', ...rig.plan.masts].map((m) => `rig_${m}`), rk = rigs.join('-');
  if (quality !== 'low') { for (const h of hulls) add(near, h, [h]); add(near, rk, rigs); }
  for (const h of hulls) add(far, `${h}_lod`, [`${h}_lod`]);
  add(far, `${rk}_lod`, rigs.map((r) => `${r}_lod`));
  const battery = gunsOf(scene, H, cls);
  if (battery) { const m = new Mesh(`guns_${nameKey}`, scene, body); battery.geometry.applyToMesh(m); m.material = sharedMats(scene).spar; m.receiveShadows = true; m.isPickable = false; }
  let roll = H.templates.get('spritsail'); if (!roll || roll.isDisposed()) { roll = new Mesh(`shipT_${H.name}_spritsail`, scene); Object.assign(new VertexData(), spritsailRoll(H.name)).applyToMesh(roll); roll.setEnabled(false); H.templates.set('spritsail', roll); }
  const sprit = new Mesh(`spritsail_${nameKey}`, scene, body); roll.geometry.applyToMesh(sprit); sprit.material = sailMaterial(scene, nation); sprit.isPickable = false; sprit.receiveShadows = true;
  const board = H.name === 'frigate' ? sternboard(scene, H, body, nameKey, name === cls.name ? '' : name) : null;
  let isNear = null;
  const setNear = (v) => { if (v === isNear) return; isNear = v; for (const m of near) m.setEnabled(v); for (const m of far) m.setEnabled(!v || !near.length); };
  setNear(true);

  const deckAt = (z) => (profile(H.deck, z / sz) - 0.3) * sy, stern = -cls.length / 2;
  const lampY = deckAt(stern * 0.93) + 1.9 * sy;
  const panes = LAMPS[H.name], lamp = panes ? lanternPanes(scene, panes, `lantern_${nameKey}`) : MeshBuilder.CreateSphere(`lantern_${nameKey}`, { diameter: 0.34, segments: 6 }, scene);
  lamp.material = sharedMats(scene).glow; lamp.parent = panes ? body : root; if (!panes) lamp.position.set(0, lampY, stern * 0.97); lamp.isPickable = false;
  root.gaLamps = [[0, lampY + 0.5, stern * 1.16, 5.5], [0, deckAt(0) + 3.4 * sy, cls.length * 0.04, 3.2]];
  const fw = Math.max(1.8, cls.length * 0.115), topM = rig.plan.masts.includes('main') ? 'main' : rig.plan.masts[0];
  const mastZ = (m) => H.masts[['fore', 'main', 'mizzen'].indexOf(m)] * sz;
  const flag = createFlag(scene, nation, { width: fw, height: fw * 0.62 }); flag.parent = root; flag.position.set(0, lampY + fw * 0.5, stern * 1.02); flag.name = `flag_${nameKey}`;
  const pennants = [];
  for (const [i, m] of (hero ? [topM, rig.plan.masts.find((x) => x !== topM) || topM] : [topM]).entries()) {
    const p = createFlag(scene, nation, { width: fw * (i ? 1.1 : 0.8), height: fw * (i ? 0.16 : 0.48) }); p.parent = root; p.name = `pennant${i}_${nameKey}`;
    p.position.set(0, (H.tops[m] - 0.3) * sy - fw * (i && m === topM ? 0.8 : 0.28), mastZ(m)); pennants.push(p);
  }

  const crew = [];
  if (hero && assetsLoaded() && quality !== 'low' && !peopleReady()) { // otherwise shipcrew.js mans her from her real crew
    const states = ['workCarry', 'railLean', 'workFix', 'armsFolded', 'talk'], w = cls.beam * 0.24, L = cls.length;
    const spots = [[w, 0.02, 0.35], [-w, 0.1, -0.3], [w * 0.9, 0.2, 0.2], [-w, -0.06, -0.2], [w * 0.6, 0.13, 0.6]];
    for (let c = 0; c < (L > 33 ? 5 : L > 17 ? 4 : 3); c++) {
      try {
        const ch = createCharacter(scene, { kind: c ? 'crew' : 'sailor', name: `${nameKey}_crew${c}`, female: c === 2 && L > 24, scale: 0.95 });
        const [x, z, ry] = spots[c]; ch.setPosition(x, deckAt(z * L), z * L); ch.setRotation(ry); ch.root.parent = root; ch.setBaseState?.(states[c]);
        ch.root.getChildMeshes().forEach((m) => { m.metadata = { ...(m.metadata || {}), crew: true }; }); crew.push(ch);
      } catch { /* crew are optional dressing */ }
    }
  }

  const floorAt = (x, z) => (deckFloor(H).at(x / sx, z / sz) - 0.3) * sy;
  /** Clear stretches of deck, best first: [x, z, floor] centres with room for `len` metres along the keel. */
  function clearings(len = 3.2, count = 4) {
    const found = [], L = cls.length;
    for (let z = -L * 0.44; z <= L * 0.36; z += 0.3) for (let x = -cls.beam * 0.28; x <= cls.beam * 0.28; x += 0.25) {
      let lo = 99, hi = -99; for (let a = -len / 2; a <= len / 2; a += 0.28) for (const o of [-0.4, 0, 0.4]) { const y = floorAt(x + o, z + a); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      if (hi - lo > 0.4 || lo < 0 || Math.abs(lo - deckAt(z)) > 1.4) continue;
      found.push([x, z, hi, (hi - lo) * 3 + Math.abs(x) * 0.12 + Math.abs(z / L) * 0.8]);
    }
    found.sort((a, b) => a[3] - b[3]); const out = [];
    for (const f of found) { if (out.length >= count) break; if (out.every((o) => Math.abs(o[1] - f[1]) > len * 0.8 || Math.abs(o[0] - f[0]) > 1.5)) out.push(f); }
    return out;
  }
  /**
   * Where to hold a duel so that it can be seen: of the clear stretches of deck, and
   * every way of standing and filming on them, the one with nothing between lens and blades.
   */
  function duelGround() {
    let best = null; const spots = clearings(3.6, 6); if (!spots.length) return null;
    spots.forEach(([x, z], n) => {
      for (const way of [1, -1]) for (const side of [1, -1]) for (const [back, out, up] of [[4.0, 1.9, 2.55], [3.5, 1.7, 2.4], [4.4, 2.1, 2.7], [3.1, 1.5, 2.3]]) {
        const a = [x, z + 1.15 * way], b = [x, z - 1.15 * way], ya = floorAt(...a), yb = floorAt(...b); let bad = n * 0.6 + (up - 2.55) * 1.5 + Math.abs(ya - yb) * 6;
        for (const sway of [-0.22, 0, 0.22]) {
          const ex = x - way * (out + sway) * side, ez = a[1] + back * way, ey = ya + up;
          for (const [gx, gz] of [[0, 0], [0.35, 0], [-0.35, 0], [0, 0.35], [0, -0.35]]) if (floorAt(ex + gx, ez + gz) > Math.min(ey - 0.3, deckAt(ez) + 2.05)) bad += 4;
          for (const [tx, tz, ty] of [[a[0], a[1], ya + 1.5], [a[0], a[1], ya + 0.9], [b[0], b[1], yb + 1.6], [b[0], b[1], yb + 1], [b[0], b[1], yb + 0.5]]) for (let q = 1; q < 12; q++) {
            const t = q / 12.5, px = ex + (tx - ex) * t, pz = ez + (tz - ez) * t, h = floorAt(px, pz); if (h > ey + (ty - ey) * t - 0.08 || h > deckAt(pz) + 2.1 * sy) { bad += 1; break; }
          }
        }
        if (!best || bad < best.bad) best = { bad, player: [a[0], ya, a[1]], enemy: [b[0], yb, b[1]], view: { side, back, out, up } };
      }
    });
    return best;
  }
  const aloft = new Aloft(rig, rig.nets, H, { x: sx, y: sy, z: sz }, floorAt);
  let torn = 0, wreck = null;
  // A mast shot through goes over the side with all its canvas, and leaves a stump.
  const dismast = (down) => {
    if (down === !!rig.gone) return; const m = topM, lone = rig.plan.masts.length < 2, z = H.masts[['fore', 'main', 'mizzen'].indexOf(m)], y0 = profile(H.deck, z);
    rig.gone = down ? m : null; rig.apply(0, 0.6); for (const p of pennants) p.setEnabled(!down); wreck?.root.dispose(false, false); wreck = null;
    if (!lone) {
      const names = ['bow', ...rig.plan.masts.filter((x) => !down || x !== m)].map((x) => `rig_${x}`), key = names.join('-');
      for (const [list, k, n] of [[near, key, names], [far, `${key}_lod`, names.map((x) => `${x}_lod`)]]) { const i = list.findIndex((x) => x.name.startsWith('rigging_')); if (i < 0) continue; list.splice(i, 1)[0].dispose(false, false); add(list, k, n); }
      isNear = null; setNear(true);
    }
    if (!down) return;
    const node = new TransformNode(`wreck_${nameKey}`, scene), fall = new TransformNode(`fall_${nameKey}`, scene); node.parent = body; fall.parent = node; fall.position.set(0, y0 + 1.6, z);
    const spar = (h, d0, d1, at, parent) => { const c = MeshBuilder.CreateCylinder('brokenSpar', { height: h, diameterBottom: d0, diameterTop: d1, tessellation: 9 }, scene); c.material = sharedMats(scene).spar; c.setVerticesData('color', Array.from({ length: c.getTotalVertices() }, () => WOOD).flat()); c.position.copyFrom(at); c.parent = parent; c.isPickable = false; return c; };
    if (lone) spar(H.tops[m] * 0.4, 0.22, 0.12, new Vector3(0, H.tops[m] * 0.2, 0), fall);
    else { const t = template(scene, H, `rig_${m}`, [`rig_${m}`]) || template(scene, H, `rig_${m}_lod`, [`rig_${m}_lod`]); if (t) { const c = t.clone(`falling_${nameKey}`, fall); c.setEnabled(true); c.metadata = null; c.material = tinted(H, t.metadata.src, nation); c.position.set(0, -y0 - 1.6, -z); } for (let i = 0; i < 3; i++) { const a = i * 2.1; spar(1.8 + i * 0.35, 0.2, 0.02, new Vector3(Math.cos(a) * 0.1, y0 + 0.8, z + Math.sin(a) * 0.1), node); } }
    wreck = { root: node, fall, t: 0, side: Math.random() < 0.5 ? -1 : 1 };
  };
  let tick = Math.floor(Math.random() * 6);
  return {
    floorAt, clearings, duelGround, aloft,
    /** Muzzles down one side, in ship space (+1 starboard, -1 larboard). */
    gunPorts: (side) => (battery?.metadata.muzzles[side < 0 ? -1 : 1] || []).map(([x, y, z]) => [side * x * sx, (y - 0.3) * sy, z * sz]),
    /** Canvas shows the shot that has gone through it. */
    setDismasted(down) { dismast(!!down); },
    get dismasted() { return !!rig.gone; },
    setSailDamage(left) { const t = left < 0.4 ? 2 : left < 0.78 ? 1 : 0; if (t !== torn) { torn = t; rig.sailMesh.material = sailMaterial(scene, nation, torn); } },
    root, body, hull: near[0] || far[0], sails: rig.sails, masts: rig.plan.masts, flag, pennant: pennants[0], pennants, crew, cls, rig: cls.rig || 'Square', deckAt,
    // Canvas furled at once, for ships already at rest.
    stow() { rig.furl.fill(1); rig.tight.fill(1); rig.wait.fill(0); rig.apply(0, 0); },
    setNation(n) {
      nation = n; sprit.material = sailMaterial(scene, n);
      for (const m of [...near, ...far]) m.material = tinted(H, H.templates.get([...H.templates.keys()].find((k) => m.name === `${k.startsWith('hull') ? 'hull' : 'rigging'}_${k}_${nameKey}`)).metadata.src, n);
      rig.sailMesh.material = sailMaterial(scene, n, torn);
      for (const f of [flag, ...pennants]) f.material = flagMaterial(scene, n);
    },
    update(dt, { sailState = 2, sinking = false, time = 0, windDir = 0, windSpeed = 12 } = {}) {
      const cam = scene.activeCamera?.globalPosition, d = cam ? Math.hypot(cam.x - root.position.x, cam.z - root.position.z) : 0;
      setNear(d < 240 + cls.length * 2);
      let relTo = (windDir + Math.PI - root.rotation.y) % (Math.PI * 2); if (relTo > Math.PI) relTo -= Math.PI * 2; if (relTo < -Math.PI) relTo += Math.PI * 2;
      const moving = rig.trim(dt, sailState, relTo), strength = Math.min(1, windSpeed / 20); tick++;
      // At her moorings with the canvas stowed, the captain's own ship needs no more care than any other.
      const own = hero && ((d < 60 && tick % 3 === 0) || moving || rig.furl.some((f) => f < 0.98));
      const v = cam && tick > 8 && scene.activeCamera.getViewMatrix().m, astern = v && (root.position.x - cam.x) * v[2] + (root.position.y - cam.y) * v[6] + (root.position.z - cam.z) * v[10] < -(cls.length + 12); // wholly behind the camera, her cloth can hang still
      if ((!astern || moving) && d < 1500 && (own || (moving && tick % 3 === 0) || (d < 320 && tick % 5 === 0) || tick < 8)) rig.apply(time, windSpeed / 14);
      if (!astern && d < 700 && ((hero && d < 60) || own || tick % 2 === 0)) { flag.updateFlag(time, windDir + Math.PI, strength); for (const p of pennants) p.updateFlag(time + 1.7, windDir + Math.PI, strength); }
      for (const c of crew) c.update(dt, 0, 0);
      if (sinking) root.position.y -= dt * 1.2;
      if (wreck?.fall) { wreck.t += dt; const q = Math.min(1, wreck.t / 2.6); wreck.fall.rotation.z = wreck.side * q * q * 1.85; wreck.fall.rotation.x = q * q * 0.25; if (wreck.t > 3.5) { wreck.fall.position.y -= dt * 0.7; wreck.fall.position.x -= wreck.side * dt * 0.5; } if (wreck.t > 14) { wreck.fall.dispose(false, false); wreck.fall = null; } }
    },
    dispose() {
      for (const c of crew) { try { c.dispose(); } catch { /* already gone */ } }
      board?.dispose(); root.dispose(false, false);
    },
  };
}
