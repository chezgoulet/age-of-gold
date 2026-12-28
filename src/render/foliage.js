// Tropical vegetation. Every plant is built from one atlas of leaf cards baked
// from photoscanned trees (tools/build-world-foliage.py), so a species is one
// draw call. Plants are thin-instanced from a grid of cells that swap between a
// full and a reduced mesh by camera distance, and sway in a shared wind.
import { finish } from '../core/steps.js';
import { shadeTrees } from './furnish.js';
import {
  Frustum, Mesh, Plane, VertexData, VertexBuffer, PBRMaterial, MaterialPluginBase, Texture, Color3, Matrix, Quaternion, Vector3, TransformNode,
} from '@babylonjs/core';
import { RNG, clamp } from '../core/rng.js';
import { byQuay } from './quays.js';
import { forestDensity, coastDistance, countryAt, rawHeight } from './terrain.js';

const A = 2048, IN = 6;
const cell = (x, y, w, h) => ({ u0: (x + IN) / A, u1: (x + w - IN) / A, v0: 1 - (y + h - IN) / A, v1: 1 - (y + IN) / A });
const ATLAS = {
  c0: cell(0, 0, 512, 512), c1: cell(512, 0, 512, 512), c2: cell(1024, 0, 512, 512), c5: cell(1536, 0, 512, 512), c4: cell(1536, 1024, 512, 512),
  grass0: cell(0, 512, 1024, 512), grass1: cell(1024, 512, 1024, 512),
  frond: cell(0, 1024, 512, 1024), dead: cell(512, 1024, 512, 1024), banana: cell(1024, 1024, 512, 1024),
  palmbark: cell(1536, 1536, 256, 512), bark: cell(1792, 1536, 256, 512),
};

// Where the captain's head is while the camera follows them; w is 0 when nothing should part.
export const subject = { x: 0, y: 0, z: 0, on: 0 };
export const wind = { time: 0, x: 0.8, z: 0.6, strength: 0.5 };
export function setFoliageWind(dir, speed, dt) {
  wind.time += dt * (0.7 + speed * 0.03);
  wind.x = Math.sin(dir); wind.z = Math.cos(dir);
  wind.strength = clamp(0.18 + speed / 34, 0.15, 1.6);
}

class FoliagePlugin extends MaterialPluginBase {
  constructor(material) { super(material, 'GaFoliage', 160, { GAFOLIAGE: false }, true, true); }
  getClassName() { return 'FoliagePlugin'; }
  prepareDefines(d) { d.GAFOLIAGE = true; }
  getAttributes(a) { a.push('sway'); }
  getUniforms() {
    return {
      ubo: [{ name: 'gaWind', size: 4, type: 'vec4' }, { name: 'gaSun', size: 4, type: 'vec4' }, { name: 'gaWho', size: 4, type: 'vec4' }, { name: 'gaLit', size: 4, type: 'vec4' }],
      vertex: 'uniform vec4 gaWind;', fragment: 'uniform vec4 gaSun; uniform vec4 gaWho; uniform vec4 gaLit;',
    };
  }
  bindForSubMesh(ubo, scene) {
    ubo.updateFloat4('gaWind', wind.x, wind.z, wind.strength, wind.time);
    ubo.updateFloat4('gaWho', subject.x, subject.y, subject.z, subject.on);
    const sun = scene.__gaSun; const d = sun?.direction;
    ubo.updateFloat4('gaSun', d ? -d.x : 0, d ? -d.y : 1, d ? -d.z : 0, sun ? sun.intensity : 1);
    const c = sun?.diffuse; ubo.updateFloat4('gaLit', c ? c.r : 1, c ? c.g : 1, c ? c.b : 1, scene.__gaNight || 0);
  }
  getCustomCode(type) {
    if (type === 'vertex') return {
      CUSTOM_VERTEX_DEFINITIONS: 'attribute vec2 sway;',
      CUSTOM_VERTEX_UPDATE_WORLDPOS: `{
        vec3 o = finalWorld[3].xyz;
        float ph = dot(o.xz, vec2(0.071, 0.053));
        float gust = 0.55 + 0.45 * sin(gaWind.w * 0.6 - dot(o.xz, gaWind.xy) * 0.03);
        float trunk = sway.x * (0.45 + 0.35 * sin(gaWind.w * 1.1 + ph)) * gust;
        float leaf = sway.y * sin(gaWind.w * 3.7 + ph * 9.0 + worldPos.x * 1.7 + worldPos.y * 1.3) * (0.4 + gust);
        worldPos.xz += gaWind.xy * gaWind.z * (trunk + leaf * 0.6);
        worldPos.y += gaWind.z * (leaf * 0.5 - trunk * 0.12);
      }`,
    };
    return {
      // Leaves between the lens and the captain thin out rather than fill the screen.
      CUSTOM_FRAGMENT_MAIN_BEGIN: `{
        vec3 gaFace = cross(dFdx(vPositionW), dFdy(vPositionW));
        float gaNear = distance(vPositionW, vEyePosition.xyz);
        float gaDots = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
        // A spray of leaves seen along its own card is a smear of green: thin it out as it turns edge-on. Sprays only, not bark, fronds or grass.
        float gaRow = 1.0 - vAlbedoUV.y;
        if (gaNear < 60.0 && (gaRow < 0.25 || (vAlbedoUV.x > 0.75 && gaRow > 0.5 && gaRow < 0.75))) {
          float gaTurn = abs(dot(gaFace, vPositionW - vEyePosition.xyz)) / max(length(gaFace) * gaNear, 1e-12);
          if (gaDots > mix(smoothstep(0.30, 0.62, gaTurn), 1.0, smoothstep(35.0, 60.0, gaNear))) discard;
        }
        // Eased in over a few metres of height, so a trunk thins away instead of ending in a saw cut.
        if (gaNear < 5.5 && gaDots > mix(1.0, smoothstep(1.2, 5.5, gaNear), smoothstep(-3.2, 0.2, vPositionW.y - vEyePosition.y))) discard;
        // Whatever stands between the lens and the captain parts around them.
        if (gaWho.w > 0.5) {
          vec3 gaRay = gaWho.xyz - vEyePosition.xyz; float gaLen = length(gaRay); gaRay /= gaLen;
          vec3 gaRel = vPositionW - vEyePosition.xyz; float gaAt = dot(gaRel, gaRay);
          if (gaAt > 0.0 && gaAt < gaLen - 0.7) {
            // Taller below than above, so the legs show too and no stump is left standing.
            vec3 gaAway = gaRel - gaRay * gaAt; gaAway.y *= gaAway.y < 0.0 ? 0.5 : 1.0;
            if (gaDots > 0.10 + 0.90 * smoothstep(0.45, 1.45, length(gaAway) / (0.25 + 1.15 * gaAt / gaLen))) discard;
          }
        }
      }`,
      // Real leaves are duller than their photographs, and moonlight takes most of what is left.
      CUSTOM_FRAGMENT_UPDATE_ALBEDO: `surfaceAlbedo = mix(vec3(dot(surfaceAlbedo, vec3(0.2126, 0.7152, 0.0722))) * mix(vec3(1.0), vec3(0.86, 0.98, 1.08), gaLit.w), surfaceAlbedo, mix(0.80, 0.42, gaLit.w)) * mix(1.0, 0.66, gaLit.w);`,
      // Sunlight through leaves: strongest looking towards the sun, and only a breath of it from the moon.
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `{
        float back = pow(clamp(dot(-viewDirectionW, normalize(gaSun.xyz)), 0.0, 1.0), 2.0);
        finalEmissive += surfaceAlbedo * mix(vec3(0.95, 1.06, 0.46), vec3(1.0), gaLit.w) * gaLit.rgb * gaSun.w * (0.05 + 0.30 * back) * (1.0 - 0.85 * gaLit.w) * max(gaSun.y, 0.0);
      }`,
    };
  }
}

/** Cloth hung overhead thins to nothing as the lens passes through it. The material must be made with forceGLSL. */
export class NearFade extends MaterialPluginBase {
  constructor(material) { super(material, 'GaNearFade', 170, { GANEARFADE: false }, true, true); }
  getClassName() { return 'NearFade'; }
  prepareDefines(d) { d.GANEARFADE = true; }
  getCustomCode(type) {
    return type === 'vertex' ? null : { CUSTOM_FRAGMENT_MAIN_BEGIN: `{
      float gaDots = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
      if (gaDots > smoothstep(1.4, 4.2, distance(vPositionW, vEyePosition.xyz))) discard;
    }` };
  }
}

let shared = null;
export function foliageMaterial(scene) {
  if (shared && shared.getScene() === scene) return shared;
  const m = new PBRMaterial('gaFoliage', scene, true);
  const t = new Texture(`${import.meta.env?.BASE_URL || './'}assets/world/foliage.webp`, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
  t.hasAlpha = true; t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE; t.anisotropicFilteringLevel = 8;
  m.albedoTexture = t; m.useAlphaFromAlbedoTexture = true;
  m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST; m.alphaCutOff = 0.36;
  m.metallic = 0; m.roughness = 0.72; m.specularIntensity = 0.35; m.environmentIntensity = 0.5;
  m.backFaceCulling = false; m.twoSidedLighting = false;
  m.plugin = new FoliagePlugin(m);
  shared = m;
  return m;
}

// ---- Geometry kit ----
class Geo {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.s = []; this.i = []; }
  v(p, n, u, v, ao, s0, s1) {
    this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.uv.push(u, v); this.c.push(ao, ao, ao, 1); this.s.push(s0, s1);
    return this.p.length / 3 - 1;
  }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  data() {
    const vd = new VertexData();
    vd.positions = new Float32Array(this.p); vd.normals = new Float32Array(this.n); vd.uvs = new Float32Array(this.uv);
    vd.colors = new Float32Array(this.c); vd.indices = new Uint32Array(this.i);
    return { vd, sway: new Float32Array(this.s), tris: this.i.length / 3 };
  }
}
const V = (x, y, z) => new Vector3(x, y, z);

function tube(g, pts, radii, sides, uv, swayAt, ao = 0.9) {
  let prev = null;
  for (let k = 0; k < pts.length; k++) {
    const p = pts[k], q = pts[Math.min(pts.length - 1, k + 1)], o = pts[Math.max(0, k - 1)];
    const d = q.subtract(o).normalize();
    const side = Vector3.Cross(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).normalize(), up = Vector3.Cross(side, d);
    const ring = [];
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const n = side.scale(Math.cos(a)).add(up.scale(Math.sin(a)));
      ring.push(g.v(p.add(n.scale(radii[k])), n, uv.u0 + (uv.u1 - uv.u0) * (j / sides), k % 2 ? uv.v1 : uv.v0, ao, swayAt(p), 0));
    }
    if (prev) for (let j = 0; j < sides; j++) g.quad(prev[j], prev[j + 1], ring[j + 1], ring[j]);
    prev = ring;
  }
}

// An arching leaf folded along its midrib, following gravity.
function blade(g, root, yaw, pitch, len, width, droop, segs, uv, sway0, fold = 0.35, ao = 1) {
  const f = V(Math.sin(yaw), 0, Math.cos(yaw)), r = V(f.z, 0, -f.x);
  let prev = null, p = root.clone(), ang = pitch;
  for (let k = 0; k <= segs; k++) {
    const t = k / segs;
    const dir = V(f.x * Math.cos(ang), Math.sin(ang), f.z * Math.cos(ang));
    const up = V(-f.x * Math.sin(ang), Math.cos(ang), -f.z * Math.sin(ang));
    const n = up.scale(0.8).add(V(0, 0.4, 0)).normalize();
    const v = uv.v1 + (uv.v0 - uv.v1) * t, um = (uv.u0 + uv.u1) / 2, sw = 0.03 + t * t * 0.34;
    const e = up.scale(-fold * width * 0.5), shade = ao * (0.55 + 0.45 * Math.min(1, t * 2.2));
    const ring = [
      g.v(p.add(r.scale(-width / 2)).add(e), n.subtract(r.scale(0.35)).normalize(), uv.u0, v, shade, sway0, sw),
      g.v(p, n, um, v, shade, sway0, sw * 0.8),
      g.v(p.add(r.scale(width / 2)).add(e), n.add(r.scale(0.35)).normalize(), uv.u1, v, shade, sway0, sw),
    ];
    if (prev) { g.quad(prev[0], prev[1], ring[1], ring[0]); g.quad(prev[1], prev[2], ring[2], ring[1]); }
    prev = ring;
    p = p.add(dir.scale(len / segs)); ang -= (droop / segs) * (0.5 + t);
  }
}

function card(g, c, size, normal, up, uv, ao, s0, s1, flip) {
  const z = normal.clone().normalize();
  let x = Vector3.Cross(up, z); if (x.lengthSquared() < 1e-4) x = V(1, 0, 0); x.normalize();
  const y = Vector3.Cross(z, x), h = size / 2, u0 = flip ? uv.u1 : uv.u0, u1 = flip ? uv.u0 : uv.u1;
  const at = (a, b) => c.add(x.scale(a * h)).add(y.scale(b * h));
  return [[-1, -1, u0, uv.v0], [1, -1, u1, uv.v0], [1, 1, u1, uv.v1], [-1, 1, u0, uv.v1]].map(([a, b, u, v]) => ({ p: at(a, b), u, v, ao, s0, s1 }));
}

function palm(seed, lod) {
  const r = new RNG(`palm${seed}`), g = new Geo(), H = 9.2 + r.float(-1, 1.6), lean = r.float(0.6, 2.6);
  const la = r.float(0, 6.28), n = lod ? 3 : 9, pts = [], rad = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    pts.push(V(Math.sin(la) * lean * t * t, H * t - 0.4 * (1 - t), Math.cos(la) * lean * t * t));
    rad.push(0.15 + 0.17 * Math.pow(1 - t, 5) + 0.05 * (1 - t));
  }
  tube(g, pts, rad, lod ? 3 : 7, ATLAS.palmbark, (p) => 0.85 * Math.pow(Math.max(0, p.y) / H, 2));
  const top = pts[n], count = lod ? 11 : 19;
  for (let i = 0; i < count; i++) {
    const t = i / count, yaw = i * 2.39996 + r.float(-0.2, 0.2);
    blade(g, top.add(V(0, 0.12 - t * 0.2, 0)), yaw, 1.15 - t * 1.35, r.float(3.7, 4.7) * (lod ? 1.08 : 1), lod ? 1.65 : 1.45, 1.25 + r.float(0, 0.5), lod ? 3 : 6, ATLAS.frond, 0.85, 0.5, 0.78 + 0.22 * (1 - t));
  }
  if (!lod) {
    for (let i = 0; i < 4; i++) blade(g, top.add(V(0, -0.25, 0)), r.float(0, 6.28), -0.75, 3.1, 1.1, 0.9, 4, ATLAS.dead, 0.85, 0.7, 0.8);
    for (let i = 0; i < 6; i++) { // coconuts
      const a = i * 1.05, c = top.add(V(Math.cos(a) * 0.27, -0.3 - (i % 2) * 0.13, Math.sin(a) * 0.27));
      tube(g, [c.add(V(0, 0.15, 0)), c, c.add(V(0, -0.15, 0))], [0.03, 0.135, 0.03], 5, ATLAS.palmbark, () => 0.85, 0.6);
    }
  }
  return g.data();
}

const BROAD = [
  { h: 8.5, crown: [4.2, 2.6, 4.2], uv: ['c0', 'c1', 'c2'], trunk: 0.3, n: 46 }, // sea almond / mahoe
  { h: 13.5, crown: [5.6, 4.0, 5.6], uv: ['c5', 'c5', 'c2'], trunk: 0.46, n: 60 }, // mahogany
  { h: 7.4, crown: [5.8, 1.5, 5.8], uv: ['c4', 'c5', 'c4'], trunk: 0.34, n: 44 }, // flat-topped poinciana
  { h: 18, crown: [7.2, 2.6, 7.2], uv: ['c0', 'c2', 'c0'], trunk: 0.62, n: 64, fork: 0.66, roots: 7, bark: [1.15, 1.12, 1.05] }, // ceiba, standing over the rest
  { h: 7.8, crown: [4.4, 3.6, 4.4], uv: ['c1', 'c1', 'c5'], trunk: 0.38, n: 60, fork: 0.28, leaf: [0.72, 0.84, 0.72] }, // mango: low, dark and round
  { h: 9.6, crown: [4.6, 2.4, 3.6], uv: ['c2', 'c0', 'c4'], trunk: 0.26, n: 40, fork: 0.34, lean: 1.5, stems: 2, bark: [1.5, 0.82, 0.55], leaf: [1.12, 1.08, 0.8] }, // gumbo limbo: copper bark, two leaning stems
  { h: 4.3, crown: [2.7, 0.7, 1.9], uv: ['c5', 'c4', 'c5'], trunk: 0.15, n: 34, fork: 0.5, lean: 2.0, leaf: [1.05, 0.92, 0.72] }, // divi-divi, combed flat by the trade wind
  { h: 13, crown: [2.5, 3.3, 2.5], uv: ['c5', 'c5', 'c1'], trunk: 0.22, n: 46, fork: 0.6, bark: [1.4, 1.0, 0.8], leaf: [0.66, 0.84, 0.66] }, // slash pine: a bare mast with a dark tuft
  { h: 4.6, crown: [2.9, 1.4, 2.9], uv: ['c1', 'c5', 'c1'], trunk: 0.11, n: 42, fork: 0.42, leaf: [0.74, 0.92, 0.6], props: 11 }, // red mangrove, wading on its roots
];
function broadleaf(kind, lod) {
  const K = BROAD[kind], r = new RNG(`broad${kind}`), g = new Geo(), LN = K.lean || 0, C = V(LN, K.h - K.crown[1] * 0.6, 0), barkFrom = 0;
  const sw = (p) => 0.4 * Math.pow(Math.max(0, p.y) / K.h, 2);
  const fork = K.h * (K.fork || 0.42);
  const crownFoot = Math.max(K.h * 0.72, fork + 0.6);
  tube(g, [V(0, -0.5, 0), V(0.05 + LN * 0.2, fork * 0.5, 0.04), V(0.1 + LN * 0.55, fork, 0), V(LN, crownFoot, 0.1), V(LN + 0.25, Math.max(K.h * 0.93, crownFoot + 0.8), -0.1)], [K.trunk * 1.4, K.trunk, K.trunk * 0.78, K.trunk * 0.3, 0.015], lod ? 3 : 7, ATLAS.bark, sw);
  if (K.stems) tube(g, [V(-0.25, -0.5, 0.1), V(-0.5, fork * 0.6, 0.35), V(-1.1, fork * 1.25, 0.9), V(-0.9, crownFoot, 1.1), V(-1.1, crownFoot + 1.1, 1.3)], [K.trunk * 1.1, K.trunk * 0.75, K.trunk * 0.6, K.trunk * 0.25, 0.015], lod ? 3 : 6, ATLAS.bark, sw);
  if (!lod) for (let i = 0; i < 5; i++) {
    const a = i * 1.257 + r.float(-0.3, 0.3), e = V(LN + Math.cos(a) * K.crown[0] * 0.62, C.y + r.float(-0.4, 0.8), Math.sin(a) * K.crown[2] * 0.62);
    const m = V(LN * 0.55 + (e.x - LN * 0.55) * 0.4, fork + (e.y - fork) * 0.55, e.z * 0.4);
    tube(g, [V(0.08 + LN * 0.5, fork * 0.92, 0), m, e], [K.trunk * 0.5, K.trunk * 0.3, 0.05], 5, ATLAS.bark, sw);
  }
  if (!lod && (kind === 1 || K.roots)) { // buttress roots, and lianas let down from the boughs
    for (let i = 0; i < (K.roots || 6); i++) { const a = i * 6.283 / (K.roots || 6) + r.float(-0.25, 0.25), L = r.float(1.0, 1.7) * (K.trunk / 0.46), c = Math.cos(a), z = Math.sin(a), from = g.c.length; tube(g, [V(c * 0.3, 1.25, z * 0.3), V(c * 0.62, 0.55, z * 0.62), V(c * L, 0.1, z * L), V(c * (L + 0.8), -0.3, z * (L + 0.8))], [0.12, 0.2, 0.13, 0.05], 6, ATLAS.bark, () => 0, 0.8); for (let k = from; k < g.c.length; k += 4) { g.c[k] *= 0.8; g.c[k + 2] *= 0.7; } }
    for (let i = 0; i < 2; i++) { const a = i * 2.7 + 0.6, d = K.crown[0] * r.float(0.28, 0.45), from = g.c.length, pts = []; for (let k = 0; k <= 8; k++) { const t = k / 8, q = a + 0.5 * Math.sin(t * 5 + i), e = d * (1 - 0.72 * Math.pow(t, 2.2)) + 0.14 * Math.sin(t * 9 + i * 2); pts.push(V(Math.cos(q) * e, K.h * 0.72 * (1 - t) - 0.15, Math.sin(q) * e)); } tube(g, pts, [0.01, 0.013, 0.015, 0.016, 0.017, 0.018, 0.018, 0.02, 0.02], 4, ATLAS.bark, (p) => 0.02 * p.y, 0.65); for (let k = from; k < g.c.length; k += 4) { g.c[k] *= 0.75; g.c[k + 2] *= 0.6; } }
  }
  for (let i = 0; i < (K.props || 0) / (lod ? 2 : 1); i++) { // stilts that arch out of the trunk and down into the mud
    const a = i * 2.39996, R = r.float(0.8, 2.0), y = r.float(0.9, 1.9), c = Math.cos(a), z = Math.sin(a);
    tube(g, [V(0.05, y, 0), V(c * R * 0.55, y * 0.86, z * R * 0.55), V(c * R * 0.9, y * 0.2, z * R * 0.9), V(c * R, -1.6, z * R)], [0.05, 0.042, 0.036, 0.03], lod ? 3 : 5, ATLAS.bark, () => 0, 0.72);
  }
  if (K.bark) for (let k = barkFrom; k < g.c.length; k += 4) for (let q = 0; q < 3; q++) g.c[k + q] *= K.bark[q];
  const leavesFrom = g.c.length; // (a crown a quarter of a mile off hides its boughs)
  // Crowns are clumps of leaf cards around the branch ends, not one smooth ball.
  // Far off, many small clumps lit as one crown: a few big ones each shaded round look like balloons.
  const lobes = lod > 1 ? 5 : lod ? 7 : 8, per = lod > 1 ? 2 : lod ? 4 : Math.round(K.n / 8 * 2.4); // the last is for a hillside: ten great leaves and a stick
  for (let l = 0; l < lobes; l++) {
    const la = l * 2.39996, lr = l === 0 ? 0 : (0.42 + 0.3 * ((l * 0.37) % 1)) * (lod ? 0.82 : 1), ly = l === 0 ? 0.55 : ((l * 0.61) % 1) - 0.42;
    const L = C.add(V(Math.cos(la) * K.crown[0] * lr, ly * K.crown[1], Math.sin(la) * K.crown[2] * lr));
    const lobeR = K.crown[0] * (lod ? 0.52 : 0.44);
    for (let i = 0; i < per; i++) {
      const yy = 1 - ((i + 0.5) / per) * 1.7, rr = Math.sqrt(Math.max(0, 1 - yy * yy)), a = i * 2.39996 + l, d = lod ? r.float(0.35, 0.75) : 0.3 + 0.8 * Math.sqrt(r.next());
      const dir = V(Math.cos(a) * rr, yy * 0.7, Math.sin(a) * rr), c = L.add(dir.scale(lobeR * d));
      const nr = V(r.float(-1, 1), r.float(-0.15, 1), r.float(-1, 1)).add(dir.scale(0.7));
      const size = (lod > 1 ? 4.7 : lod ? 3.3 : 1.95) * r.float(0.8, 1.25) * (K.crown[0] / 4.8);
      const q = card(g, c, size, nr, V(r.float(-0.6, 0.6), 1, r.float(-0.6, 0.6)), ATLAS[K.uv[i % 3]], 1, sw(c), 0.09, r.next() < 0.5);
      if (!lod) { // a spray droops from its middle: a flat card shows itself for one as soon as it is seen from the side
        const f = nr.normalizeToNew().scale(size * 0.2), mid = (u, v) => ({ ...u, p: u.p.add(v.p).scale(0.5).add(f), u: (u.u + v.u) / 2, v: (u.v + v.v) / 2 }); q.push(mid(q[0], q[3]), mid(q[1], q[2]));
      }
      const id = q.map((k) => {
        const out = k.p.subtract(L).scale((lod ? 0.4 : 1) / lobeR).add(k.p.subtract(C).scale((lod ? 1 : 0.7) / K.crown[0])).add(V(0, lod ? 0.6 : 0.45, 0)).normalize();
        const inner = Vector3.Distance(k.p, L) / lobeR, low = (k.p.y - (C.y - K.crown[1])) / (2 * K.crown[1]);
        return g.v(k.p, out, k.u, k.v, lod ? clamp(0.56 + 0.12 * inner + 0.34 * low, 0.5, 1) : clamp(0.38 + 0.28 * inner + 0.36 * low, 0.36, 1), k.s0, k.s1);
      });
      if (lod) g.quad(id[0], id[1], id[2], id[3]); else { g.quad(id[0], id[1], id[5], id[4]); g.quad(id[4], id[5], id[2], id[3]); }
    }
  }
  if (K.leaf) for (let k = leavesFrom; k < g.c.length; k += 4) for (let q = 0; q < 3; q++) g.c[k + q] *= K.leaf[q];
  return g.data();
}

// Organ-pipe cactus: ribbed green columns turned up from a short trunk.
function cactus(lod) {
  const g = new Geo(), r = new RNG('cactus'), sides = lod ? 5 : 12, col = (pts, rad) => {
    const from = g.c.length; tube(g, pts, rad, sides, ATLAS.palmbark, () => 0, 1);
    for (let k = from, v = 0; k < g.c.length; k += 4, v++) { const rib = lod ? 0.9 : (v % (sides + 1)) % 2 ? 0.62 : 1.1, old = clamp(g.p[(k / 4) * 3 + 1] / 1.1, 0, 1); g.c[k] = rib * (0.95 - 0.37 * old); g.c[k + 1] = rib * (0.80 + 0.14 * old); g.c[k + 2] = rib * (0.62 - 0.10 * old); }
  };
  col([V(0, -0.4, 0), V(0, 1.2, 0), V(0.05, 2.9, 0.03), V(0.06, 4.1, 0.03), V(0.06, 4.28, 0.03)], [0.2, 0.18, 0.17, 0.13, 0.02]);
  for (let i = 0; i < (lod ? 4 : 7); i++) {
    const a = i * 2.39996 + r.float(-0.3, 0.3), y = r.float(0.6, 1.5), R = r.float(0.45, 0.85), h = r.float(1.5, 2.6), c = Math.cos(a), z = Math.sin(a);
    col([V(0, y, 0), V(c * R * 0.7, y + 0.12, z * R * 0.7), V(c * R, y + 0.5, z * R), V(c * R * 1.05, y + h, z * R * 1.05), V(c * R * 1.05, y + h + 0.14, z * R * 1.05)], [0.10, 0.125, 0.13, 0.11, 0.015]);
  }
  return g.data();
}

// Sugar cane: taller than a man, arching over at the top.
function cane(lod) {
  const g = new Geo(), r = new RNG('cane'), B = ATLAS.banana, du = B.u1 - B.u0, vm = (B.v0 + B.v1) / 2, uv = { u0: B.u0 + du * 0.24, u1: B.u0 + du * 0.28, v0: vm - 0.004, v1: vm + 0.004 }; // one patch of leaf: its veins would stripe a blade this narrow
  for (let i = 0; i < (lod ? 5 : 15); i++) { const a = r.float(0, 6.28), d = r.float(0, 0.55); blade(g, V(Math.cos(a) * d, -0.1, Math.sin(a) * d), r.float(0, 6.28), r.float(1.25, 1.52), r.float(2.3, 3.3), lod ? 0.24 : 0.09, r.float(1.0, 2.1), lod ? 2 : 5, uv, 0.12, 0.25, 0.95); }
  const leaf = g.c.length;
  for (let i = 0; i < (lod ? 0 : 7); i++) { const a = i * 2.4, d = r.float(0.1, 0.5), x = Math.cos(a) * d, z = Math.sin(a) * d, h = r.float(1.3, 1.9); tube(g, [V(x, -0.1, z), V(x * 1.1, h * 0.5, z * 1.1), V(x * 1.25, h, z * 1.25)], [0.021, 0.02, 0.012], 4, ATLAS.palmbark, (p) => p.y * 0.05, 0.8); }
  for (let k = 0; k < g.c.length; k += 4) { const y = clamp(g.p[(k / 4) * 3 + 1] / 2.3, 0, 1), sh = 0.30 + 0.70 * y; if (k < leaf) { g.c[k] *= 1.02 * sh; g.c[k + 1] *= 0.74 * sh; g.c[k + 2] *= 0.7 * sh; } else { g.c[k] *= 1.1 * sh; g.c[k + 1] *= 1.05 * sh; g.c[k + 2] *= 0.6 * sh; } }
  return g.data();
}

// What the provision grounds grow. Maize: a jointed stalk, blades that arch over, a cob in its husk and a pale tassel.
function maize(l) {
  const g = new Geo(), r = new RNG('maize'), H = 1.85, n = l ? 5 : 10; let from = g.c.length;
  tube(g, [V(0, -0.05, 0), V(0.02, H * 0.5, 0.01), V(0.03, H, 0)], [0.022, 0.018, 0.008], l ? 3 : 5, ATLAS.palmbark, (p) => p.y * 0.05, 0.9); paint(g, from, [0.62, 0.9, 0.36]);
  for (let i = 0; i < n; i++) { const t = i / n; from = g.c.length; blade(g, V(0.02, H * (0.12 + t * 0.78), 0), i * Math.PI + r.float(-0.5, 0.5), r.float(0.95, 1.25), r.float(0.75, 1.0) * (1 - Math.abs(t - 0.45) * 0.6), l ? 0.16 : 0.1, r.float(1.7, 2.5), l ? 2 : 6, ATLAS.banana, 0.05 + t * 0.05, 0.35, 0.72 + 0.25 * t); paint(g, from, [0.62, 0.78, 0.55]); }
  if (!l) for (let i = 0; i < 7; i++) { from = g.c.length; blade(g, V(0.03, H - 0.02, 0), i * 0.9, 1.15, r.float(0.2, 0.3), 0.022, 0.6, 2, ATLAS.dead, 0.12, 0.2, 1); paint(g, from, [1.7, 1.75, 1.3]); }
  if (!l) { from = g.c.length; tube(g, [V(0.03, H * 0.42, 0.01), V(0.09, H * 0.5, 0.03), V(0.12, H * 0.57, 0.04)], [0.014, 0.032, 0.006], 5, ATLAS.palmbark, (p) => p.y * 0.05, 1); paint(g, from, [0.95, 1.1, 0.42]); }
  return g.data();
}
// Cassava: red forked stalks and leaves like open hands.
function cassava(l) {
  const g = new Geo(), r = new RNG('cassava');
  for (let s = 0; s < 2; s++) {
    const top = V(s ? 0.2 : -0.14, s ? 0.95 : 1.15, s ? 0.1 : -0.06); let from = g.c.length;
    tube(g, [V(0, -0.05, 0), top.scale(0.5), top], [0.02, 0.015, 0.008], l ? 3 : 4, ATLAS.palmbark, (p) => p.y * 0.05, 0.9); paint(g, from, [0.95, 0.5, 0.38]);
    for (let i = 0; i < (l ? 4 : 8); i++) {
      const t = i / 8, yaw = i * 2.39996 + s, f = V(Math.sin(yaw), 0, Math.cos(yaw)), foot = top.scale(1 - (l ? 2 : 1) * t * 0.5), hand = foot.add(f.scale(0.24)).add(V(0, 0.1, 0));
      if (!l) { from = g.c.length; tube(g, [foot, hand], [0.006, 0.004], 3, ATLAS.palmbark, () => 0.06, 1); paint(g, from, [1.1, 0.42, 0.34]); }
      const fingers = l ? 3 : 7; for (let k = 0; k < fingers; k++) { const u = k / (fingers - 1) - 0.5; from = g.c.length; blade(g, hand, yaw + u * 3.6, 0.22, (0.27 - Math.abs(u) * 0.16) * r.float(0.9, 1.1), l ? 0.11 : 0.062, 1.3, l ? 1 : 3, ATLAS.banana, 0.06, 0.3, 0.95 - t * 0.3); paint(g, from, [0.5, 0.72, 0.5]); }
    }
  }
  return g.data();
}
// Greens: a loose rosette, the outer leaves lying open.
function greens(l) {
  const g = new Geo(), r = new RNG('greens'), n = l ? 6 : 13;
  for (let i = 0; i < n; i++) { const t = i / n, from = g.c.length; blade(g, V(0, 0, 0), i * 2.39996, 1.25 - t * 0.85, r.float(0.24, 0.34) * (0.7 + t * 0.4), l ? 0.2 : 0.15, 0.5 + t * 0.9, l ? 1 : 4, ATLAS.banana, 0.01, 0.12, 0.72 + 0.28 * t); paint(g, from, [0.82 - 0.2 * t, 0.98, 0.72]); }
  return g.data();
}

// A banana leaf: the wind splits it along the veins, and each strip hangs at its own angle.
function tornLeaf(g, root, yaw, pitch, len, width, droop, r, ao, strips = 7) {
  const f = V(Math.sin(yaw), 0, Math.cos(yaw)), side = V(f.z, 0, -f.x), uv = ATLAS.banana, um = (uv.u0 + uv.u1) / 2, rib = []; let p = root.clone(), ang = pitch;
  for (let k = 0; k <= strips; k++) {
    const t = k / strips, dir = V(f.x * Math.cos(ang), Math.sin(ang), f.z * Math.cos(ang)), up = V(-f.x * Math.sin(ang), Math.cos(ang), -f.z * Math.sin(ang));
    rib.push({ p: p.clone(), up, dir, v: uv.v1 + (uv.v0 - uv.v1) * t, sw: 0.03 + t * t * 0.3, sh: ao * (0.6 + 0.4 * Math.min(1, t * 2)) }); p = p.add(dir.scale(len / strips)); ang -= (droop / strips) * (0.5 + t);
  }
  const tint = [0.98 + r.float(-0.08, 0.1), 0.82, 0.8];
  for (const s of [-1, 1]) {
    let torn = r.float(0.15, 0.3);
    for (let k = 0; k < strips; k++) {
      const a = rib[k], b = rib[k + 1], next = r.next() < 0.55 ? r.float(0.2, 0.75) : null, hang = torn;
      const edge = (q, drop, pull) => q.p.add(side.scale(s * width * 0.5 * Math.cos(drop))).add(q.up.scale(-Math.sin(drop) * width * 0.5)).add(q.dir.scale(pull));
      const n = a.up.scale(0.8).add(side.scale(s * hang * 0.8)).add(V(0, 0.35, 0)).normalize(), u = s < 0 ? uv.u0 : uv.u1, start = g.c.length;
      const id = [g.v(a.p, n, um, a.v, a.sh, 0.15, a.sw * 0.8), g.v(b.p, n, um, b.v, b.sh, 0.15, b.sw * 0.8), g.v(edge(b, hang + (next == null ? 0 : r.float(-0.05, 0.05)), next == null ? 0 : -0.035), n, u, b.v, b.sh * 0.92, 0.15, b.sw), g.v(edge(a, hang, 0), n, u, a.v, a.sh * 0.92, 0.15, a.sw)];
      for (let c = start; c < g.c.length; c += 4) { g.c[c] *= tint[0]; g.c[c + 1] *= tint[1]; g.c[c + 2] *= tint[2]; }
      g.quad(id[0], id[1], id[2], id[3]); if (next != null) torn = next;
    }
  }
}

function banana(lod) {
  const r = new RNG('banana'), g = new Geo(), stems = lod ? [[0, 0, 2.5], [0.55, 0.3, 1.6]] : [[0, 0, 2.6], [0.6, 0.25, 1.75], [-0.35, 0.55, 2.1], [0.15, -0.6, 0.7]];
  stems.forEach(([x, z, h], s) => {
    const base = V(x, -0.05, z), lean = V(x * 0.3 + 0.08, 0, z * 0.3), top = base.add(V(lean.x, h, lean.z)), k = h / 2.6, from = g.c.length;
    tube(g, [base, base.add(lean.scale(0.3)).add(V(0, h * 0.4, 0)), top], [0.17 * k + 0.02, 0.13 * k + 0.01, 0.06], lod ? 4 : 8, ATLAS.palmbark, (p) => p.y * 0.04, 0.8);
    for (let c = from; c < g.c.length; c += 4) { g.c[c] *= 0.86; g.c[c + 1] *= 0.95; g.c[c + 2] *= 0.55; }
    const n = lod ? 6 : h < 1 ? 4 : 9;
    for (let i = 0; i < n; i++) { const o = i / n; tornLeaf(g, top.add(V(0, -o * 0.18, 0)), i * 2.39996 + s * 1.3 + r.float(-0.2, 0.2), 1.42 - o * 0.95, r.float(1.7, 2.35) * (0.45 + 0.55 * k), 0.56 * (0.6 + 0.4 * k), 1.35 + o * 0.9 + r.float(-0.15, 0.4), r, 0.5 + 0.2 * (1 - o), lod ? 3 : 8); }
    // Last season's leaves, brown and hanging down the stem.
    if (h > 1.5) for (let i = 0; i < (lod ? 2 : 4); i++) blade(g, top.add(V(0, -0.22, 0)), i * 1.7 + s, -0.75, h * 0.5, 0.3, 0.75, lod ? 2 : 4, ATLAS.dead, 0.05, 0.6, 0.7);
    // One stem in fruit: a hanging bunch, hand over hand, with the purple bell below.
    if (s === 0 && !lod) {
      const hang = top.add(V(0.34, -0.12, 0.1)), a0 = g.c.length; tube(g, [top, top.add(V(0.2, 0.1, 0.06)), hang, hang.add(V(0.03, -0.95, 0))], [0.035, 0.035, 0.03, 0.015], 4, ATLAS.palmbark, () => 0.1, 0.6);
      for (let h2 = 0; h2 < 6; h2++) for (let q = 0; q < 9; q++) { const a = q / 9 * Math.PI * 2 + h2 * 0.35, y = -0.12 - h2 * 0.105, d = V(Math.cos(a), 0, Math.sin(a)), w = 0.155 - h2 * 0.012; tube(g, [hang.add(d.scale(0.02)).add(V(0, y - 0.03, 0)), hang.add(d.scale(w)).add(V(0, y - 0.02, 0)), hang.add(d.scale(w * 1.12)).add(V(0, y + 0.085, 0))], [0.012, 0.021, 0.008], 4, ATLAS.palmbark, () => 0.1, 1); }
      for (let c = a0; c < g.c.length; c += 4) { g.c[c] *= 0.95; g.c[c + 1] *= 1.25; g.c[c + 2] *= 0.35; }
      const a1 = g.c.length; tube(g, [hang.add(V(0.03, -0.9, 0)), hang.add(V(0.03, -1.0, 0)), hang.add(V(0.03, -1.16, 0))], [0.012, 0.06, 0.006], 6, ATLAS.palmbark, () => 0.1, 1); for (let c = a1; c < g.c.length; c += 4) { g.c[c] *= 0.6; g.c[c + 1] *= 0.16; g.c[c + 2] *= 0.35; }
    }
  });
  return g.data();
}
// One small leaf, creased along the midrib: four triangles, cut from the smooth middle of the great banana leaf.
function leaflet(g, p, yaw, pitch, L, W, ao, sway, lit) {
  const B = ATLAS.banana, um = (B.u0 + B.u1) / 2, uw = (B.u1 - B.u0) * 0.4, vm = (B.v0 + B.v1) / 2, vh = (B.v1 - B.v0) * 0.42, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const f = V(sy * cp, sp, cy * cp), sd = V(cy, 0, -sy), up = V(-sy * sp, cp, -cy * sp), n = up.scale(0.55).add(lit.scale(0.6)).normalize(), at = (t, w, y) => p.add(f.scale(L * t)).add(sd.scale(w * W)).add(up.scale(y * L));
  const a = g.v(at(0, 0, 0), n, um, vm + vh, ao * 0.7, sway, 0.02), m = g.v(at(0.52, 0, -0.03), n, um, vm, ao * 0.86, sway, 0.05), t = g.v(at(1, 0, -0.17), n, um, vm - vh, ao, sway, 0.09);
  const l = g.v(at(0.45, -0.5, 0.06), n.subtract(sd.scale(0.25)), um - uw, vm, ao, sway, 0.07), r = g.v(at(0.45, 0.5, 0.06), n.add(sd.scale(0.25)), um + uw, vm, ao, sway, 0.07); g.i.push(a, l, m, l, t, m, t, r, m, r, a, m);
}
// Leaves set along a twig. `pairs` face each other across it, as coffee and guava grow; otherwise they go round by turns.
function leafy(g, r, a, b, count, L, W, tint, { pairs = false, sway = 0.05, from = 0.2, light = V(0, 1, 0), low = 0.55, tall = 1.2 } = {}) {
  const d = b.subtract(a), heading = Math.atan2(d.x, d.z);
  for (let i = 0; i < count; i++) {
    const t = from + (1 - from) * (count > 1 ? i / (count - 1) : 1), p = a.add(d.scale(t)), end = i === count - 1, yaw = end ? heading : pairs ? heading + (i % 2 ? 1 : -1) * r.float(0.8, 1.25) : heading + i * 2.39996 + r.float(-0.3, 0.3), k = r.float(0.8, 1.15) * (1 - 0.25 * t), c = g.c.length;
    leaflet(g, p, yaw, r.float(-0.25, 0.5), L * k, W * k, clamp(low + (1 - low) * p.y / tall, 0.4, 1) * r.float(0.88, 1.06), sway, V(p.x, 0.5 + p.y * 0.6, p.z).normalize().add(light).normalize());
    const young = t > 0.85 ? 1.22 : 1; paint(g, c, [tint[0] * young * r.float(0.88, 1.14), tint[1] * young, tint[2] * r.float(0.85, 1.1)]);
  }
}
const SHRUBS = [ // guava and wild coffee: upright, glossy; and lantana: low, sprawling, small in the leaf, with heads of orange flower
  { stems: 8, spread: 0.6, tall: [0.8, 1.45], twigs: 3, leaves: 8, leaf: [0.31, 0.16], tint: [0.74, 0.70, 0.36], pairs: true },
  { stems: 7, spread: 0.95, tall: [0.45, 0.95], twigs: 4, leaves: 7, leaf: [0.19, 0.125], tint: [1.02, 0.82, 0.38], bloom: [2.6, 0.62, 0.25] },
];
function shrub(kind, lod) {
  const K = SHRUBS[kind], r = new RNG(`bush${kind}`), g = new Geo(), [L, W] = K.leaf, opt = { pairs: K.pairs, tall: K.tall[1] };
  for (let i = 0; i < K.stems; i++) {
    const a = i * 2.39996 + r.float(-0.4, 0.4), out = K.spread * (0.35 + 0.75 * Math.sqrt((i + 0.5) / K.stems)) * r.float(0.8, 1.2), h = r.float(...K.tall) * (1 - 0.3 * i / K.stems), dir = V(Math.cos(a), 0, Math.sin(a));
    const foot = dir.scale(0.06).add(V(0, -0.05, 0)), knee = dir.scale(out * 0.45).add(V(0, h * 0.6, 0)), tip = dir.scale(out).add(V(r.float(-0.08, 0.08), h, r.float(-0.08, 0.08)));
    if (lod) { leafy(g, r, foot.add(V(0, 0.15, 0)), tip, kind ? 4 : 5, L * 2.5, W * 2.7, K.tint, opt); continue; }
    tube(g, [foot, knee, tip], [0.016, 0.011, 0.004], 3, ATLAS.bark, () => 0.03, 0.75); leafy(g, r, knee, tip, K.leaves, L, W, K.tint, opt);
    for (let j = 0; j < K.twigs; j++) {
      const t = 0.3 + 0.6 * j / K.twigs, b = a + (j % 2 ? 1 : -1) * r.float(0.6, 1.5), root = t < 0.5 ? Vector3.Lerp(foot, knee, t * 2) : Vector3.Lerp(knee, tip, t * 2 - 1), reach = r.float(0.24, 0.46) * (K.pairs ? 0.9 : 1), end = root.add(V(Math.cos(b) * reach, r.float(0.12, 0.34), Math.sin(b) * reach));
      tube(g, [root, end], [0.007, 0.003], 3, ATLAS.bark, () => 0.04, 0.75); leafy(g, r, root, end, K.leaves, L, W, K.tint, opt);
      if (K.bloom && r.next() < 0.45) for (let q = 0; q < 4; q++) { const c = g.c.length, w = q * 1.571; leaflet(g, end.add(V(Math.cos(w) * 0.012, 0.03, Math.sin(w) * 0.012)), w, 0.35, 0.036, 0.034, 1, 0.05, V(0, 1, 0)); paint(g, c, q % 3 ? K.bloom : [2.4, 1.15, 0.2]); }
    }
  }
  return g.data();
}
// The same scrub from across the water: four cards of leaf.
function clump(kind) {
  const r = new RNG(`shrub${kind}`), g = new Geo(), uv = [['c1', 'c2'], ['c0', 'c5']][kind];
  for (let i = 0; i < 4; i++) {
    const a = i * 2.39996, d = Math.sqrt(i / 4) * 0.75, y = 0.75 - d * 0.35 + r.float(-0.1, 0.15), c = V(Math.cos(a) * d, y, Math.sin(a) * d), nr = V(Math.cos(a) * 0.9, r.float(0.15, 0.7), Math.sin(a) * 0.9);
    const q = card(g, c, 2.1 * r.float(0.85, 1.15), nr, V(0, 1, 0), ATLAS[uv[i % 2]], 1, 0.05, 0.05, i % 2);
    const id = q.map((k) => g.v(k.p, V(k.p.x, k.p.y + 0.4, k.p.z).normalize(), k.u, k.v, clamp(0.45 + k.p.y * 0.42, 0.4, 1), k.s0, k.s1)); g.quad(id[0], id[1], id[2], id[3]);
  }
  return g.data();
}
function fern(lod) {
  const r = new RNG('fern'), g = new Geo(), n = lod ? 6 : 13;
  for (let i = 0; i < n; i++) blade(g, V(0, 0.05, 0), i * 2.39996, 1.15 - (i / n) * 0.6, r.float(1.1, 1.7), 0.6, 1.7, lod ? 2 : 4, ATLAS.frond, 0.02, 0.35, 0.92);
  return g.data();
}
// A tuft of real blades up close; crossed cards of scanned turf further off.
function grass(kind, l) {
  const g = new Geo(), uv = kind ? ATLAS.grass1 : ATLAS.grass0, B = ATLAS.banana, r = new RNG(`grass${kind}`), up = V(0, 1, 0);
  for (let i = 0; i < (l ? 3 : 0); i++) {
    const a = r.float(0, 6.28), w = r.float(0.26, 0.42), h = r.float(0.16, 0.27), cx = r.float(-0.3, 0.3), cz = r.float(-0.3, 0.3);
    const x = Math.cos(a) * w, z = Math.sin(a) * w, lx = r.float(-0.12, 0.12), lz = r.float(-0.12, 0.12), u = r.float(0, 0.45) * (uv.u1 - uv.u0);
    const id = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([s, t]) => g.v(V(cx + x * s + lx * t, t * h - 0.04, cz + z * s + lz * t), up, uv.u0 + u + (s < 0 ? 0 : 0.55 * (uv.u1 - uv.u0)), t ? uv.v1 : uv.v0, 1.0 + 0.2 * t, 0, t * 0.12));
    g.quad(id[0], id[1], id[2], id[3]);
  }
  if (l) return g.data();
  const um = B.u0 + (B.u1 - B.u0) * 0.26, vm = (B.v0 + B.v1) / 2, tall = kind ? 1.35 : 1;
  for (let i = 0; i < 38; i++) {
    const a = r.float(0, 6.28), d = 0.52 * Math.sqrt(r.next()), yaw = a + r.float(-0.9, 0.9), h = r.float(0.1, 0.27) * tall, w = r.float(0.007, 0.013), bend = r.float(0.25, 0.95) * h;
    const rx = Math.cos(a) * d, rz = Math.sin(a) * d, fx = Math.cos(yaw), fz = Math.sin(yaw), sx = -fz * w, sz = fx * w, n = V(fx * 0.35, 1, fz * 0.35).normalize(), u = um + r.float(-0.02, 0.02), v = vm + r.float(-0.08, 0.08);
    const P = (t, s, ao) => g.v(V(rx + fx * bend * t * t + sx * s * (1 - t * 0.55), h * (t - 0.18 * t * t) - 0.02, rz + fz * bend * t * t + sz * s * (1 - t * 0.55)), n, u, v, ao, 0, t * t * 0.16);
    const k = r.float(0.8, 1.15), p = [P(0, -1, 0.42 * k), P(0, 1, 0.42 * k), P(0.55, 1, 0.85 * k), P(0.55, -1, 0.85 * k), P(1, 0, 1.2 * k)]; g.quad(p[0], p[1], p[2], p[3]); g.i.push(p[3], p[2], p[4]);
  }
  return g.data();
}

// Wild flowers: a spray of stems, each with an open five-petalled head.
function flower(hue, l) {
  const g = new Geo(), r = new RNG(`flower${hue}`), B = ATLAS.banana, K = ATLAS.palmbark, up = V(0, 1, 0), gu = B.u0 + (B.u1 - B.u0) * 0.26, gv = (B.v0 + B.v1) / 2, pu = (K.u0 + K.u1) / 2, pv = K.v0 + (K.v1 - K.v0) * 0.8;
  const petal = [[1.75, 1.7, 1.6], [1.9, 0.55, 0.16], [0.95, 0.5, 1.75]][hue], heart = [[1.9, 1.35, 0.2], [2.0, 1.5, 0.2], [1.9, 1.8, 1.1]][hue];
  const vert = (p, n, u, v, c, sw) => { const i = g.v(p, n, u, v, 1, 0, sw); for (let k = 0; k < 3; k++) g.c[i * 4 + k] = c[k]; return i; };
  for (let i = 0; i < (l ? 5 : 11); i++) {
    const a = r.float(0, 6.28), d = 0.55 * Math.sqrt(r.next()), x = Math.cos(a) * d, z = Math.sin(a) * d, h = r.float(0.16, 0.38), w = 0.006, R = r.float(0.032, 0.052) * (l ? 1.6 : 1), lean = r.float(-0.05, 0.05), top = V(x + lean, h, z + lean), sg = [0.7, 0.8, 0.6];
    if (!l) { const q = [V(x - w, 0, z), V(x + w, 0, z), V(x + lean + w, h, z + lean), V(x + lean - w, h, z + lean)].map((p, k) => vert(p, up, gu, gv, sg, k > 1 ? 0.1 : 0)); g.quad(q[0], q[1], q[2], q[3]); }
    const tiltX = r.float(-0.5, 0.5), tiltZ = r.float(-0.5, 0.5), at = (ang, rad, y) => V(top.x + Math.cos(ang) * rad, top.y + y + Math.cos(ang) * rad * tiltX + Math.sin(ang) * rad * tiltZ, top.z + Math.sin(ang) * rad), n = V(-tiltX, 1, -tiltZ).normalize(), shade = r.float(0.8, 1.1), c = petal.map((v) => v * shade), mid = vert(at(0, 0, 0.004), n, pu, pv, heart, 0.1);
    for (let k = 0; k < 5; k++) { const b = k / 5 * 6.283 + a, e = [at(b - 0.5, R * 0.62, 0.006), at(b, R, 0.014), at(b + 0.5, R * 0.62, 0.006)].map((p) => vert(p, n, pu, pv, c, 0.1)); g.i.push(mid, e[0], e[1], mid, e[1], e[2]); }
  }
  return g.data();
}

const paint = (g, from, c) => { for (let k = from; k < g.c.length; k += 4) { g.c[k] *= c[0]; g.c[k + 1] *= c[1]; g.c[k + 2] *= c[2]; } };

// Fallen leaves: curled scraps lying at all angles on the forest floor.
function litter(l) {
  const g = new Geo(), r = new RNG('litter'), D = ATLAS.dead, B = ATLAS.banana, um = (B.u0 + B.u1) / 2, du = (B.u1 - B.u0) * 0.4, vm = (B.v0 + B.v1) / 2;
  for (let i = 0; i < (l ? 10 : 40); i++) {
    const a = r.float(0, 6.28), d = 1.05 * Math.sqrt(r.next()), x = Math.cos(a) * d, z = Math.sin(a) * d, yaw = r.float(0, 6.28), L = r.float(0.035, 0.085) * (l ? 2 : 1), W = L * r.float(0.5, 0.75), curl = r.float(0.01, 0.045), tx = r.float(-0.25, 0.25), from = g.c.length;
    const fx = Math.sin(yaw), fz = Math.cos(yaw), at = (t, w, y) => V(x + fx * L * t + fz * W * w, 0.035 + y + tx * W * w, z + fz * L * t - fx * W * w), n = V(tx, 1, r.float(-0.3, 0.3)).normalize(), v = vm + r.float(-0.12, 0.12);
    const q = [at(-1, 0, curl), at(-0.1, -1, curl * 0.4), at(-0.1, 1, curl * 0.4), at(1, 0, curl * 1.4), at(0, 0, 0)].map((p, k) => g.v(p, n, um + du * [0, -0.5, 0.5, 0, 0.04][k], v + 0.02 * [-1, 0, 0, 1, 0][k], k === 4 ? 0.75 : 1, 0, 0));
    g.i.push(q[0], q[1], q[4], q[1], q[3], q[4], q[3], q[2], q[4], q[2], q[0], q[4]);
    paint(g, from, [[1.5, 0.5, 0.5], [1.05, 0.36, 0.4], [2.1, 0.86, 0.6], [0.7, 0.3, 0.34], [1.35, 0.55, 0.7]][i % 5]);
  }
  if (!l) for (let i = 0; i < 3; i++) { const a = r.float(0, 6.28), x = r.float(-0.7, 0.7), z = r.float(-0.7, 0.7), q = r.float(0.25, 0.6); tube(g, [V(x, 0.03, z), V(x + Math.cos(a) * q, 0.05, z + Math.sin(a) * q), V(x + Math.cos(a + 0.4) * q * 1.8, 0.03, z + Math.sin(a + 0.4) * q * 1.8)], [0.014, 0.011, 0.004], 3, ATLAS.bark, () => 0, 0.7); }
  return g.data();
}

// Elephant's ear: long stalks from one crown, each holding a great drooping heart of a leaf.
function aroid(l) {
  const g = new Geo(), r = new RNG('aroid'), B = ATLAS.banana, um = (B.u0 + B.u1) / 2, uw = (B.u1 - B.u0) * 0.44, n = l ? 5 : 10;
  for (let i = 0; i < n; i++) {
    const yaw = i * 2.39996 + r.float(-0.25, 0.25), o = i / n, H = r.float(0.75, 1.15) * (1 - o * 0.55), out = 0.22 + o * 0.62, f = V(Math.sin(yaw), 0, Math.cos(yaw)), sd = V(f.z, 0, -f.x), top = f.scale(out).add(V(0, H, 0)), from = g.c.length;
    tube(g, [V(0, 0, 0), f.scale(out * 0.35).add(V(0, H * 0.62, 0)), top], [0.024, 0.017, 0.01], l ? 3 : 4, ATLAS.palmbark, (p) => p.y * 0.05, 0.9); paint(g, from, [0.45, 0.72, 0.3]);
    const L = r.float(0.5, 0.78) * (1 - o * 0.2), W = L * 0.42, droop = r.float(0.5, 0.95), rows = l ? 3 : 6, from2 = g.c.length; let prev = null;
    for (let k = 0; k <= rows; k++) { // from the lobes behind the stalk to the drip tip
      const t = k / rows, w = W * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.84)), 0.8), along = (t - 0.22) * L, y = -Math.max(0, along) * droop * (0.5 + t * 0.6) + (t < 0.22 ? -0.03 : 0), c = top.add(f.scale(along * (1 - droop * 0.35))).add(V(0, y, 0)), nr = V(f.x * droop * 0.6, 1, f.z * droop * 0.6).normalize(), v = B.v1 + (B.v0 - B.v1) * (0.08 + 0.84 * t), sw = 0.05 + 0.16 * t;
      const ring = [g.v(c.add(sd.scale(-w)).add(V(0, -w * 0.22 + (l ? 0 : Math.sin(t * 19) * 0.012), 0)), nr.add(sd.scale(-0.25)), um - uw * (w / W), v, 0.98, 0.03, sw), g.v(c, nr, um, v, 0.82, 0.03, sw * 0.8), g.v(c.add(sd.scale(w)).add(V(0, -w * 0.22 - (l ? 0 : Math.sin(t * 19) * 0.012), 0)), nr.add(sd.scale(0.25)), um + uw * (w / W), v, 0.98, 0.03, sw)];
      if (prev) { g.quad(prev[0], prev[1], ring[1], ring[0]); g.quad(prev[1], prev[2], ring[2], ring[1]); } prev = ring;
    }
    paint(g, from2, [0.42 + 0.2 * o, 0.56, 0.5]);
  }
  return g.data();
}

// A young tree reaching for the light: one whip of a stem and a few sprays of leaf.
function sapling(l) {
  const g = new Geo(), r = new RNG('sapling'), H = 3.1, bend = (p) => 0.12 * p.y / H; tube(g, [V(0, -0.1, 0), V(0.08, H * 0.4, 0.05), V(0.02, H * 0.75, 0.16), V(0.12, H, 0.1)], [0.045, 0.034, 0.022, 0.008], l ? 3 : 5, ATLAS.bark, bend, 0.9);
  // Boughs in tiers, longest below, each with its leaves held out flat to the light.
  for (let i = 0, n = l ? 6 : 11; i < n; i++) {
    const t = 0.34 + 0.64 * (i / (n - 1)), a = i * 2.39996 + r.float(-0.3, 0.3), reach = (1.2 - t) * r.float(0.75, 1.05), root = V(0.06, H * t, 0.08), end = root.add(V(Math.cos(a) * reach, r.float(0.12, 0.4), Math.sin(a) * reach)), tint = [0.72, 0.68, 0.36], opt = { sway: bend(root) + 0.02, tall: H, low: 0.62, pairs: true };
    if (l) { leafy(g, r, root, end, 4, 0.52, 0.27, tint, opt); continue; }
    tube(g, [root, end], [0.011, 0.004], 3, ATLAS.bark, bend, 0.8); leafy(g, r, root, end, 8, 0.29, 0.135, tint, opt);
    for (const e of [-1, 1]) { const mid = Vector3.Lerp(root, end, r.float(0.35, 0.6)), b = a + e * 0.85, q = reach * 0.45, tip = mid.add(V(Math.cos(b) * q, 0.1, Math.sin(b) * q)); leafy(g, r, mid, tip, 4, 0.27, 0.125, tint, opt); }
  }
  return g.data();
}

// A trunk that came down years ago, furred with moss, with a broken limb still on it.
function log(l) {
  const g = new Geo(), n = l ? 2 : 6, pts = [], rad = [], from = g.c.length;
  for (let k = 0; k <= n; k++) { const t = k / n; pts.push(V(Math.sin(t * 5) * 0.09, 0.2 - 0.05 * t, (t - 0.5) * 5.4)); rad.push(0.34 - 0.13 * t + (k % 2) * 0.02); }
  tube(g, [pts[0].add(V(0, 0, -0.02)), ...pts, pts[n].add(V(0, 0, 0.02))], [0.01, ...rad, 0.01], l ? 5 : 10, ATLAS.bark, () => 0, 0.85);
  if (!l) tube(g, [V(0.05, 0.3, 0.5), V(0.35, 0.72, 0.85), V(0.48, 1.02, 0.8)], [0.1, 0.07, 0.02], 6, ATLAS.bark, () => 0, 0.8);
  for (let v = 0, k = from; k < g.c.length; k += 4, v++) { const up = clamp(g.n[v * 3 + 1], 0, 1) * (0.55 + 0.45 * Math.sin(g.p[v * 3 + 2] * 2.3)); g.c[k] *= 0.8 - 0.35 * up; g.c[k + 1] *= 0.8 + 0.25 * up; g.c[k + 2] *= 0.75 - 0.45 * up; }
  return g.data();
}

// Heliconia: a stand of paddle leaves on long stalks, taller than a man, with red and gold claws of flower hanging among them.
function heliconia(l) {
  const g = new Geo(), r = new RNG('heliconia'), n = l ? 9 : 22;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996, d = Math.sqrt(i / n) * 0.8, foot = V(Math.cos(a) * d, -0.05, Math.sin(a) * d), H = r.float(0.9, 1.75) * (1 - d * 0.35), yaw = a + r.float(-0.7, 0.7), f = V(Math.sin(yaw), 0, Math.cos(yaw)), top = foot.add(f.scale(0.14)).add(V(0, H, 0));
    if (!l) { const from = g.c.length; tube(g, [foot, foot.add(V(0, H * 0.55, 0)), top], [0.022, 0.018, 0.009], 3, ATLAS.palmbark, (q) => q.y * 0.05, 0.85); paint(g, from, [0.5, 0.75, 0.32]); }
    const from = g.c.length; blade(g, l ? foot.add(V(0, H * 0.7, 0)) : top, yaw, r.float(1.0, 1.35), r.float(0.85, 1.3) * (l ? 1.15 : 1), r.float(0.27, 0.38) * (l ? 1.4 : 1), r.float(0.7, 1.5), l ? 2 : 4, ATLAS.banana, 0.06, 0.4, 0.7 + 0.25 * d); paint(g, from, [0.62, 0.8, 0.62]);
  }
  for (let i = 0; i < (l ? 0 : 5); i++) { // boat-shaped bracts, left and right down a bent stem
    const a = i * 1.7 + 0.4, d = r.float(0.35, 0.8), at = V(Math.cos(a) * d, r.float(1.15, 1.7), Math.sin(a) * d), f = V(Math.cos(a), 0, Math.sin(a)), sd = V(-f.z, 0, f.x), stem = g.c.length;
    tube(g, [V(at.x * 0.6, 0.3, at.z * 0.6), at, at.add(f.scale(0.16)).add(V(0, -0.5, 0))], [0.014, 0.012, 0.007], 3, ATLAS.palmbark, (q) => q.y * 0.05, 1); paint(g, stem, [1.5, 0.3, 0.2]);
    for (let k = 0; k < 6; k++) { const s = k % 2 ? 1 : -1, y = -0.02 - k * 0.08, w = 0.19 - k * 0.02, c0 = at.add(f.scale(0.05 + k * 0.022)).add(V(0, y, 0)), from = g.c.length; tube(g, [c0, c0.add(sd.scale(s * w * 0.5)).add(V(0, -0.02, 0)), c0.add(sd.scale(s * w)).add(V(0, 0.05, 0))], [0.012, 0.028, 0.002], 4, ATLAS.palmbark, (q) => q.y * 0.05, 1); paint(g, from, k > 3 ? [2.1, 1.2, 0.2] : [2.0, 0.22, 0.14]); }
  }
  return g.data();
}

// Guinea grass: arching clumps, shoulder high, that close over any ground left alone for a season.
function tussock(l) {
  const g = new Geo(), r = new RNG('tussock'), uv = ATLAS.grass1, B = ATLAS.banana, um = B.u0 + (B.u1 - B.u0) * 0.26, vm = (B.v0 + B.v1) / 2, up = V(0, 1, 0);
  for (let i = 0; i < (l ? 4 : 5); i++) {
    const a = i * 1.257 + r.float(-0.2, 0.2), w = r.float(0.55, 0.8), h = r.float(0.95, 1.3), x = Math.cos(a) * w, z = Math.sin(a) * w, ox = r.float(-0.22, 0.22), oz = r.float(-0.22, 0.22), u = r.float(0, 0.4) * (uv.u1 - uv.u0), lean = r.float(-0.15, 0.15);
    const id = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([s, t]) => g.v(V(ox + x * s - z * lean * t, t * h - 0.06, oz + z * s + x * lean * t), up, uv.u0 + u + (s < 0 ? 0 : 0.6 * (uv.u1 - uv.u0)), t ? uv.v1 : uv.v0, 0.62 + 0.5 * t, 0.02, t * 0.3)); g.quad(id[0], id[1], id[2], id[3]);
  }
  for (let i = 0; i < (l ? 0 : 46); i++) { // the long blades that hang out of it
    const a = r.float(0, 6.28), d = 0.3 * Math.sqrt(r.next()), h = r.float(0.6, 1.25), out = r.float(0.25, 0.75) * h, w = r.float(0.009, 0.015), fx = Math.cos(a), fz = Math.sin(a), n = V(fx * 0.4, 1, fz * 0.4).normalize(), k = r.float(0.8, 1.15);
    const P = (t, s) => g.v(V(fx * (d + out * t * t) - fz * w * s * (1 - t * 0.8), h * (1.5 * t - 0.72 * t * t) - 0.04, fz * (d + out * t * t) + fx * w * s * (1 - t * 0.8)), n, um, vm, (0.45 + 0.65 * t) * k, 0.02, t * t * 0.4), q = [0, 0.4, 0.75, 1].map((t) => [P(t, -1), P(t, 1)]);
    for (let j = 0; j < 3; j++) g.quad(q[j][0], q[j][1], q[j + 1][1], q[j + 1][0]);
  }
  return g.data();
}

// A tree fern: a dark shaggy post and a wheel of fronds over it. (Not called a tree: nothing bumps into it.)
function cyathea(l) {
  const g = new Geo(), r = new RNG('cyathea'), H = 2.3, from = g.c.length; tube(g, [V(0, -0.15, 0), V(0.05, H * 0.5, 0.03), V(0.02, H, 0.08)], [0.13, 0.09, 0.1], l ? 4 : 7, ATLAS.bark, (q) => q.y * 0.02, 0.6); paint(g, from, [0.5, 0.42, 0.34]);
  const top = V(0.02, H - 0.05, 0.08), n = l ? 8 : 15; for (let i = 0; i < n; i++) blade(g, top, i * 2.39996, 0.85 - (i / n) * 0.75, r.float(1.5, 2.05), l ? 0.75 : 0.62, r.float(1.1, 1.5), l ? 3 : 5, ATLAS.frond, 0.05, 0.3, 0.95);
  for (let i = 0; i < (l ? 0 : 5); i++) blade(g, top.add(V(0, -0.1, 0)), i * 1.257 + 0.5, -0.8, r.float(0.8, 1.2), 0.42, 0.7, 3, ATLAS.dead, 0.04, 0.5, 0.6);
  return g.data();
}

// A thicket: canes of three or four plants grown through each other, arching out over a dark heart too close to see through.
function thicket(l) {
  const g = new Geo(), r = new RNG('thicket'), uv = ['c1', 'c2'], hearts = l ? 4 : 6, canes = l ? 6 : 13, kinds = [[0.27, 0.12, [0.70, 0.66, 0.36], true], [0.19, 0.10, [1.05, 0.82, 0.38], false], [0.34, 0.10, [0.80, 0.78, 0.36], true], [0.15, 0.095, [1.2, 0.90, 0.42], false]];
  for (let i = 0; i < hearts; i++) {
    const a = i * 2.39996, d = Math.sqrt(i / hearts) * 0.62, c = V(Math.cos(a) * d, 0.62 - d * 0.18, Math.sin(a) * d), nr = V(Math.cos(a), 0.5, Math.sin(a));
    const id = card(g, c, (l ? 1.45 : 1.15) * r.float(0.85, 1.1), nr, V(r.float(-0.8, 0.8), 1, 0), ATLAS[uv[i % 2]], 1, 0.05, 0.03, i % 2).map((k) => g.v(k.p, V(k.p.x, k.p.y + 0.3, k.p.z).normalize(), k.u, k.v, clamp(0.26 + k.p.y * 0.3, 0.24, 0.72), k.s0, k.s1)); g.quad(id[0], id[1], id[2], id[3]);
  }
  for (let i = 0; i < canes; i++) {
    const [L, W, tint, pairs] = kinds[(i * 7 + (i >> 2)) % 4], a = i * 2.39996 + r.float(-0.4, 0.4), q = Math.sqrt((i + 0.6) / canes), out = q * r.float(0.95, 1.5), h = (1.75 - q * 0.75) * r.float(0.72, 1.2), dir = V(Math.cos(a), 0, Math.sin(a));
    const foot = dir.scale(out * 0.25), knee = dir.scale(out * 0.6).add(V(0, h * 0.78, 0)), tip = dir.scale(out).add(V(r.float(-0.15, 0.15), h * r.float(0.82, 1.05), r.float(-0.15, 0.15))), opt = { pairs, tall: 1.6, low: 0.42, from: 0 };
    if (l) { leafy(g, r, foot.add(V(0, h * 0.35, 0)), tip, 4, L * 2.7, W * 3.1, tint, opt); continue; }
    tube(g, [foot, knee, tip], [0.018, 0.012, 0.004], 3, ATLAS.bark, () => 0.04, 0.6); leafy(g, r, Vector3.Lerp(foot, knee, 0.35), knee, 6, L * 1.1, W * 1.2, tint, opt); leafy(g, r, knee, tip, 7, L * 1.1, W * 1.2, tint, opt);
    for (const e of [-1, 1]) { const b = a + e * r.float(0.7, 1.4), root = Vector3.Lerp(foot, knee, r.float(0.55, 0.95)), end = root.add(V(Math.cos(b) * 0.42, r.float(0.05, 0.32), Math.sin(b) * 0.42)); leafy(g, r, root, end, 5, L * 1.1, W * 1.2, tint, opt); }
  }
  // Creepers thrown over the top, with a few broad leaves.
  for (let i = 0; i < (l ? 0 : 7); i++) { const a = r.float(0, 6.28), d = r.float(0.4, 1.0), from = g.c.length; blade(g, V(Math.cos(a) * d, 1.3 - d * 0.5, Math.sin(a) * d), a + r.float(-0.5, 0.5), 0.7, r.float(0.45, 0.7), 0.24, 2.1, 3, ATLAS.banana, 0.05, 0.3, 0.95); paint(g, from, [0.6, 0.85, 0.55]); }
  return g.data();
}

const SPECIES = {
  heliconia: { lod: [() => heliconia(0), () => heliconia(1)], swap: 20, far: 190 },
  tussock: { lod: [() => tussock(0), () => tussock(1)], swap: 16, far: 130 },
  cyathea: { lod: [() => cyathea(0), () => cyathea(1)], swap: 24, far: 170 },
  thicket: { lod: [() => thicket(0), () => thicket(1)], swap: 13, far: 220 },
  litter: { lod: [() => litter(0), () => litter(1)], swap: 13, far: 40 },
  aroid: { lod: [() => aroid(0), () => aroid(1)], swap: 22, far: 95 },
  sapling: { lod: [() => sapling(0), () => sapling(1)], swap: 14, far: 130 },
  log: { lod: [() => log(0), () => log(1)], swap: 30, far: 130 },
  flower0: { lod: [() => flower(0, 0), () => flower(0, 1)], swap: 14, far: 58 },
  flower1: { lod: [() => flower(1, 0), () => flower(1, 1)], swap: 14, far: 58 },
  flower2: { lod: [() => flower(2, 0), () => flower(2, 1)], swap: 14, far: 58 },
  palm0: { lod: [() => palm(1, 0), () => palm(1, 1)], swap: 48, far: 1e9, shadow: true },
  palm1: { lod: [() => palm(2, 0), () => palm(2, 1)], swap: 48, far: 1e9, shadow: true },
  tree0: { lod: [() => broadleaf(0, 0), () => broadleaf(0, 1), () => broadleaf(0, 2)], swap: 44, far: 1e9, shadow: true },
  tree1: { lod: [() => broadleaf(1, 0), () => broadleaf(1, 1), () => broadleaf(1, 2)], swap: 48, far: 1e9, shadow: true },
  tree2: { lod: [() => broadleaf(2, 0), () => broadleaf(2, 1), () => broadleaf(2, 2)], swap: 44, far: 1e9, shadow: true },
  tree3: { lod: [() => broadleaf(3, 0), () => broadleaf(3, 1), () => broadleaf(3, 2)], swap: 52, far: 1e9, shadow: true },
  tree4: { lod: [() => broadleaf(4, 0), () => broadleaf(4, 1), () => broadleaf(4, 2)], swap: 44, far: 1e9, shadow: true },
  tree5: { lod: [() => broadleaf(5, 0), () => broadleaf(5, 1), () => broadleaf(5, 2)], swap: 44, far: 1e9, shadow: true },
  divi: { lod: [() => broadleaf(6, 0), () => broadleaf(6, 1), () => broadleaf(6, 2)], swap: 40, far: 1e9, shadow: true },
  pine: { lod: [() => broadleaf(7, 0), () => broadleaf(7, 1), () => broadleaf(7, 2)], swap: 48, far: 1e9, shadow: true },
  mangrove: { lod: [() => broadleaf(8, 0), () => broadleaf(8, 1), () => broadleaf(8, 2)], swap: 40, far: 1e9, shadow: true },
  cactus: { lod: [() => cactus(0), () => cactus(1)], swap: 36, far: 1e9, shadow: true },
  cane: { lod: [() => cane(0), () => cane(1)], swap: 24, far: 320 },
  maize: { lod: [() => maize(0), () => maize(1)], swap: 20, far: 190 },
  cassava: { lod: [() => cassava(0), () => cassava(1)], swap: 18, far: 170 },
  greens: { lod: [() => greens(0), () => greens(1)], swap: 16, far: 130 },
  banana: { lod: [() => banana(0), () => banana(1)], swap: 26, far: 170, shadow: true },
  shrub0: { lod: [() => shrub(0, 0), () => shrub(0, 1)], swap: 14, far: 170 },
  shrub1: { lod: [() => shrub(1, 0), () => shrub(1, 1)], swap: 14, far: 170 },
  scrub0: { lod: [() => shrub(0, 0), () => clump(0)], swap: 26, far: 1e9 },
  scrub1: { lod: [() => shrub(1, 0), () => clump(1)], swap: 26, far: 1e9 },
  fern: { lod: [() => fern(0), () => fern(1)], swap: 20, far: 90 },
  grass0: { lod: [() => grass(0, 0), () => grass(0, 1)], swap: 15, far: 52 },
  grass1: { lod: [() => grass(1, 0), () => grass(1, 1)], swap: 15, far: 52 },
};
const GEO = new Map();
const geoFor = (sp, l) => { const k = `${sp}${l}`; if (!GEO.has(k)) GEO.set(k, SPECIES[sp].lod[l]()); return GEO.get(k); };

/** Where each plant of a list stands and what colour it is, as the instance buffers want it. */
function stand(list) {
  const mat = new Float32Array(list.length * 16), col = new Float32Array(list.length * 4);
  const M = new Matrix(), q = new Quaternion(), sc = new Vector3(), tr = new Vector3();
  list.forEach((p, i) => {
    Quaternion.RotationYawPitchRollToRef(p.yaw, p.tilt || 0, 0, q); sc.set(p.s, p.s * (p.sy || 1), p.s); tr.set(p.x, p.y, p.z);
    Matrix.ComposeToRef(sc, q, tr, M); M.copyToArray(mat, i * 16);
    col.set(p.c || [1, 1, 1, 1], i * 4);
  });
  return { mat, col };
}
/** `shaded`: whether shadows fall on it. They end at 95 m, and every leaf of a far wood would look for them in vain. */
function plantMesh(scene, sp, l, parent, shaded = true) {
  const g = geoFor(sp, l), m = new Mesh(`flora_${sp}_${l}`, scene);
  g.vd.applyToMesh(m);
  m.setVerticesBuffer(new VertexBuffer(scene.getEngine(), g.sway, 'sway', false, false, 2));
  m.material = foliageMaterial(scene); m.useVertexColors = true; m.hasVertexAlpha = false;
  m.isPickable = false; m.receiveShadows = shaded; m.parent = parent; m.gaFlora = true;
  return m;
}
function instanced(scene, sp, l, list, parent) {
  const m = plantMesh(scene, sp, l, parent, false), { mat, col } = stand(list);
  m.thinInstanceSetBuffer('matrix', mat, 16, true); m.thinInstanceSetBuffer('color', col, 4, true); m.thinInstanceRefreshBoundingInfo(false);
  return m;
}

const tint = (r, base = 1) => { const w = r.float(-0.12, 0.16), b = base * r.float(0.8, 1.14); return [b * (1 + w), b, b * (1 - w * 0.8), 1]; };

// Grass goes over to straw in dry patches and stays deep green in the hollows.
const turf = (r, x, z) => { const d = 0.5 + 0.28 * Math.sin(x * 0.11 + 2 * Math.sin(z * 0.05)) + 0.22 * Math.sin(z * 0.17 - x * 0.06), k = d + r.float(-0.22, 0.22), b = r.float(0.78, 1.08); return [b * (0.82 + 0.62 * k), b * (0.86 + 0.12 * k), b * (0.88 - 0.34 * k), 1]; };

/** How likely scrub is to have taken hold here: thick on broken slopes, in drifts, thinning to nothing on a sheer face. */
export function cliffCover(x, z, slope) {
  const drift = 0.5 + 0.3 * Math.sin(x * 0.13 + 1.7 * Math.sin(z * 0.06)) + 0.2 * Math.sin(z * 0.21 - x * 0.08);
  return clamp(0.35 + 0.75 * drift, 0, 0.95) * clamp((3.4 - slope) / 1.6, 0, 1);
}

// Deterministic planting plan for an island in island-local space.
const tone = (c, m) => [c[0] * m[0], c[1] * m[1], c[2] * m[2], 1];
const SERE = [1.75, 0.98, 0.85], STRAW = [1.5, 1.02, 0.6], DUSTY = [1.18, 1.0, 0.78];
/** Which tree takes a place on this kind of coast. k and yaw are throws of the dice, s the distance from the sea. */
export function treeFor(land, k, yaw, wet, s) {
  const palm = yaw > 3 ? 'palm0' : 'palm1';
  if (land === 'low') return k < 0.3 ? palm : k < 0.78 ? 'pine' : k < 0.9 ? 'tree5' : 'tree2';
  if (land === 'dry') return s < 45 && k < 0.25 ? palm : k < 0.5 ? 'cactus' : k < 0.92 ? 'divi' : 'tree5';
  if (land === 'cane') return k < 0.3 ? palm : k < 0.52 ? 'tree0' : k < 0.72 ? 'tree1' : k < 0.9 ? 'tree4' : s < 70 ? 'tree2' : 'tree3';
  return k < (wet ? 0.05 : 0.2) ? palm : k < 0.42 ? 'tree1' : k < 0.6 ? 'tree0' : k < 0.72 ? 'tree4' : k < 0.86 ? 'tree5' : k < 0.95 || s < 70 ? 'tree2' : 'tree3';
}

/** How thickly brush has closed over a place, 0 to 1: heaviest on open ground and in the skirts of the wood, all but gone under its shade. */
export function brushAt(x, z, forest) {
  const drift = 0.5 + 0.36 * Math.sin(x * 0.071 + 1.9 * Math.sin(z * 0.043)) + 0.26 * Math.sin(z * 0.088 - 1.4 * Math.sin(x * 0.037) + 0.8), skirt = 1 - Math.max(0, clamp(forest, 0, 1) - 0.2) * 1.35;
  const k = clamp((drift - 0.28) * 3.4, 0, 1); return k * k * (3 - 2 * k) * clamp(skirt, 0.06, 1); // close growth or open grass, not a scatter of both
}
/** A town keeps the ground about its walls cut: nothing within a few paces of a house, and all of it thirty metres out. */
export function roomFor(layout, x, z) {
  let near = 1e9; for (const b of layout.buildings) { const d = Math.max(Math.abs(x - b.x) - b.w / 2, Math.abs(z - b.z) - b.d / 2); if (d < near) near = d; if (near < 7) return 0; }
  return clamp((near - 7) / 22, 0, 1);
}
/** What grows there. Wet hollows keep heliconia and tree ferns; a dry coast has only grass and thorn. */
export function brushFor(dry, m, thick, y) {
  if (dry) return m < 0.8 ? 'tussock' : 'scrub1';
  if (thick > 0.62) return m < 0.4 ? 'thicket' : m < 0.68 ? 'heliconia' : m < 0.8 ? (y > 6 ? 'cyathea' : 'aroid') : m < 0.92 ? 'aroid' : 'sapling';
  return m < 0.55 ? 'tussock' : m < 0.75 ? 'heliconia' : m < 0.88 ? 'thicket' : 'fern';
}

export function plantIsland(layout, o) { return finish(plantSteps(layout, o)); }
export function* plantSteps(layout, { distant = false, density = 1 } = {}) {
  const t = layout.terra, r = new RNG(layout.portId, distant ? 'floraFar' : 'flora'), out = [];
  let land = t.land || 'high', dry = land === 'dry'; // in open country one kind of forest runs raggedly into the next, wherever the tiles meet
  const country = (x, z) => { if (t.tile) { land = countryAt(t.main.x + x + Math.sin(z * 0.043) * 40 + r.float(-60, 60), t.main.z + z + Math.sin(x * 0.037) * 40 + r.float(-60, 60)).land; dry = land === 'dry'; } };
  const R = t.islandRadius * 1.1, height = layout.heightAt || ((x, z) => rawHeight(t, x, z));
  const blocked = (x, z, pad) => layout.buildings.some((b) => Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad)
    || (layout.clear || []).some((c) => Math.hypot(x - c.x, z - c.z) < c.r + pad) || (layout.beds || []).some((c) => Math.hypot(x - c.x, z - c.z) < c.r + pad * 0.5) // nobody lets weeds into the beds
    || (Math.abs(x) < 9 && z > 0 && z < 90) || (Math.abs(x) < 23 && z > 40 && z < 66) || byQuay(layout, x, z);
  const kept = (x, z) => (layout.clear || []).some((c) => Math.hypot(x - c.x, z - c.z) < c.r); // ground cleared round a landmark
  const slopeAt = (x, z) => Math.hypot(height(x + 2, z) - height(x - 2, z), height(x, z + 2) - height(x, z - 2)) / 4;
  const step = (distant ? 9.5 : 6.6) / Math.sqrt(density);
  for (let gz = -R; gz < R; gz += step) for (let gx = -R; gx < R; gx += step) {
    if (gx === -R) yield;
    const x = gx + r.float(0, step), z = gz + r.float(0, step), roll = r.next(), f = forestDensity(t, x, z);
    const s = coastDistance(t, x, z);
    if (s < 5) continue;
    const y = height(x, z), rad = Math.hypot(x, z); if (t.main && y > 250 + r.next() * 75) continue; country(x, z); // no tree stands on the high moors
    const scale = r.float(0.75, 1.25), yaw = r.float(0, 6.28), c = dry ? tone(tint(r), DUSTY) : tint(r);
    if (f > 0.12 && roll < f * 0.96) {
      const steep = slopeAt(x, z); if (steep > 1.5 && (steep > 2.7 || ((roll * 91) % 1) < (steep - 1.5) * 0.7)) continue;
      const wet = y > 18, k = r.next();
      const sp = treeFor(land, k, yaw, wet, s);
      out.push({ yaw: sp === 'divi' ? 2.4 + yaw * 0.08 : yaw, sp, x, y: y - 0.25 - Math.min(1, Math.max(0, steep - 0.8) * 0.5), z, s: scale * (distant ? 1.25 : 1) * (steep > 1.5 ? 0.8 : 1), sy: 0.86 + 0.3 * ((k * 37) % 1), c });
    } else if (s < 46 && s > 9 && y > 0.75 && rad > t.plateau * 0.9 && roll < 0.24) {
      out.push({ sp: yaw > 3 ? 'palm0' : 'palm1', x, y: y - 0.2, z, s: scale, yaw, c });
    }
    if (distant) { // undergrowth closes the gaps, or a far shore looks like an orchard on a lawn
      for (let j = 0; j < 3; j++) { const x2 = x + r.float(-6, 6), z2 = z + r.float(-6, 6); if (forestDensity(t, x2, z2) > 0.1 && r.next() < 0.85 && coastDistance(t, x2, z2) > 14 && slopeAt(x2, z2) < 2.7) out.push({ sp: r.next() < 0.5 ? 'scrub0' : 'scrub1', x: x2, y: height(x2, z2) - 0.5, z: z2, s: r.float(2.6, 4.4) * (dry ? 0.6 : 1), sy: r.float(0.6, 0.9), yaw: r.float(0, 6.28), c: dry ? tone(tint(r, 0.8), STRAW) : tint(r, 0.68) }); }
      continue;
    }
    // Understorey, thickest at the forest edge.
    if (rad > t.plateau * 0.92 && s > 17 && slopeAt(x, z) < 0.95) {
      const k = r.next(), x2 = x + r.float(-3, 3), z2 = z + r.float(-3, 3), y2 = height(x2, z2);
      if (y2 < 1.1) continue;
      const near = f > 0.05 ? 0.78 : 0.2;
      if (dry ? k < 0.42 : k < near) out.push(dry ? { sp: k < 0.13 ? 'cactus' : k < 0.2 ? 'divi' : k < 0.3 ? 'shrub0' : 'shrub1', x: x2, y: y2 - 0.08, z: z2, s: k < 0.2 ? r.float(0.35, 0.8) : r.float(0.5, 1), yaw: k > 0.13 && k < 0.2 ? 2.6 : yaw, c: tone(tint(r, k < 0.2 ? 1 : 0.9), k < 0.13 ? [1, 1, 1] : k < 0.2 ? STRAW : SERE) } : { sp: k < near * 0.36 ? 'fern' : k < near * 0.62 ? 'shrub0' : k < near * 0.88 ? 'shrub1' : 'banana', x: x2, y: y2 - 0.08, z: z2, s: r.float(0.7, 1.45), yaw, c: tint(r, 0.95) });
    }
  }
  // Cliffs are green too: scrub takes every crack and ledge, and leaves the sheerest faces bare.
  const C = (distant ? 6.5 : 3.1) / Math.sqrt(density);
  for (let gz = -R; gz < R; gz += C) for (let gx = -R; gx < R; gx += C) {
    if (gx === -R) yield;
    const x = gx + r.float(0, C), z = gz + r.float(0, C), k = r.next(), size = r.float(1.1, 2.5), yaw = r.float(0, 6.28), c = dry ? tone(tint(r, 0.95), STRAW) : tint(r, 0.92);
    if (Math.hypot(x, z) < t.plateau * 0.98 || coastDistance(t, x, z) < 20) continue; const slope = slopeAt(x, z); if (slope < 0.75 || (t.main && height(x, z) > 250 + k * 90)) continue;
    if (k > cliffCover(x, z, slope) * (dry ? 0.45 : 1)) continue;
    out.push({ sp: k * 53 % 1 < 0.55 ? 'scrub0' : 'scrub1', x, y: height(x, z) - 0.25 * size, z, s: size * (distant ? 1.7 : 1), sy: 0.8 + (k * 17 % 1) * 0.5, yaw, c });
  }
  if ((t.land || 'high') === 'low') { // mangrove closes in along every shore but the harbour's
    const M = distant ? 5.5 : 3.6;
    for (let gz = -R; gz < R; gz += M) for (let gx = -R; gx < R; gx += M) {
    if (gx === -R) yield;
      const x = gx + r.float(0, M), z = gz + r.float(0, M), k = r.next(), yaw = r.float(0, 6.28), s = coastDistance(t, x, z);
      if (s < -7 || s > 7 || (!t.tile && Math.abs(x) < 95 && z > 0)) continue;
      if (Math.sin(x * 0.045 + t.p1) + Math.sin(z * 0.052 + t.p2) < -0.35 || k > 0.8) continue;
      out.push({ sp: 'mangrove', x, y: Math.max(-1.1, height(x, z)) - 0.05, z, s: r.float(0.75, 1.3), sy: r.float(0.85, 1.15), yaw, c: tint(r, 0.95) });
    }
  }
  if (land === 'cane' && layout.sugar === false) { // nobody has cleared it yet: forest where the fields will be
    const F = distant ? 9 : 6.2; for (let z = -R; z < R; z += F) for (let x = -R; x < R; x += F) {
      if (x === -R) yield; const px = x + r.float(0, F), pz = z + r.float(0, F), k = r.next(), yaw = r.float(0, 6.28), s = coastDistance(t, px, pz);
      if (s < 20 || k > 0.75 || Math.hypot(px, pz) < t.plateau * 1.18 || forestDensity(t, px, pz) > 0.14 || slopeAt(px, pz) > 1.2 || blocked(px, pz, 2.5) || (layout.trodden?.(px, pz) || 0) > 0.03) continue;
      out.push({ sp: treeFor('high', k / 0.75, yaw, false, s), x: px, y: height(px, pz) - 0.3, z: pz, s: r.float(0.75, 1.25) * (distant ? 1.25 : 1), sy: r.float(0.86, 1.16), yaw, c: tint(r) });
    }
  } else if (land === 'cane') { // fields in blocks, with a cart's width between them
    const F = 40, step = distant ? 3.4 : 1.7, road = layout.trodden || (() => 0);
    for (let cz = -R; cz < R; cz += F) for (let cx = -R; cx < R; cx += F) {
    if (cx === -R) yield;
      if (r.next() > 0.62) continue;
      const mx = cx + F / 2, mz = cz + F / 2; if (Math.hypot(mx, mz) < t.plateau * 1.18 || coastDistance(t, mx, mz) < 46 || slopeAt(mx, mz) > 0.6) continue;
      const ripe = r.float(0.8, 1.12), cut = r.next() < 0.25 ? r.float(0.3, 0.6) : 1; // some already half cut
      for (let z = cz + 2.5; z < cz + F - 2.5; z += step) for (let x = cx + 2.5; x < cx + 2.5 + (F - 5) * cut; x += step * 0.8) {
        const px = x + r.float(-0.2, 0.2), pz = z + r.float(-0.12, 0.12); if (forestDensity(t, px, pz) > 0.14 || slopeAt(px, pz) > 0.7 || road(px, pz) > 0.1 || blocked(px, pz, 1.5)) continue;
        out.push({ sp: 'cane', x: px, y: height(px, pz) - 0.05, z: pz, s: r.float(0.85, 1.12) * (distant ? 1.35 : 1), sy: distant ? 0.75 : 1, yaw: r.float(0, 6.28), c: [ripe * 1.08, ripe, ripe * 0.9, 1] });
      }
    }
  }
  if (distant) return layout.clear?.length ? out.filter((p) => !kept(p.x, p.z)) : out;
  // Town planting: garden palms, shade trees, hedges and banana patches.
  for (const [i, s] of shadeTrees(layout).entries()) {
    out.push({ sp: ['tree0', 'tree1', 'tree2'][i % 3], x: s.x, y: height(s.x, s.z) + (s.bed ? 0.1 : -0.1), z: s.z, s: 0.62 + (i % 3) * 0.07, yaw: i * 1.7, c: tint(r) });
    if (s.bed) for (let j = 0; j < 5; j++) { const a = j * 1.257 + i; out.push({ sp: j % 2 ? 'shrub1' : 'fern', x: s.x + Math.cos(a) * 0.75, y: height(s.x, s.z) + 0.28, z: s.z + Math.sin(a) * 0.75, s: 0.42, yaw: a, c: tint(r) }); }
  }
  { const cr = new RNG(layout.portId, 'crops'); for (const p of layout.crops || []) out.push({ ...p, c: tint(cr) }); }
  const road = layout.trodden || (() => 0);
  for (let i = 0, n = 0; i < 700 && n < 150; i++) {
    const a = r.float(0, 6.28), d = Math.sqrt(r.next()) * t.plateau * 1.02, x = Math.cos(a) * d, z = Math.sin(a) * d;
    const k = r.next(), big = k < 0.2;
    if (coastDistance(t, x, z) < 12 || road(x, z) > (big ? 0.03 : 0.25) || blocked(x, z, big ? 3.6 : 0.9)) continue;
    if (big && (layout.plan?.trees || []).some((q) => Math.hypot(q.x - x, q.z - z) < 6)) continue;
    const y = height(x, z);
    const sp = k < 0.12 ? (k < 0.06 ? 'palm0' : 'palm1') : k < 0.2 ? (k < 0.16 ? 'tree0' : 'tree2') : k < 0.4 ? 'banana' : k < 0.62 ? 'shrub0' : k < 0.84 ? 'shrub1' : 'fern';
    out.push({ sp, x, y: y - 0.1, z, s: big ? r.float(0.7, 1) : r.float(0.6, 1.1), yaw: r.float(0, 6.28), c: dry && /^shrub/.test(sp) ? tone(tint(r, 0.9), SERE) : tint(r) }); n++; // where it seldom rains a bush is grey-olive
  }
  // The forest floor: litter everywhere, and between the trunks whatever can live on scraps of light.
  const F = 1.75 / Math.sqrt(density);
  for (let gz = -R; gz < R; gz += F) for (let gx = -R; gx < R; gx += F) {
    const x = gx + r.float(0, F), z = gz + r.float(0, F), k = r.next(), f = forestDensity(t, x, z); if (f < 0.12 || road(x, z) > 0.12 || blocked(x, z, 0.6)) continue;
    const gx2 = (height(x + 0.8, z) - height(x - 0.8, z)) / 1.6, gz2 = (height(x, z + 0.8) - height(x, z - 0.8)) / 1.6, slope = Math.hypot(gx2, gz2), y = height(x, z); if (slope > 1.25 || y < 1.4) continue;
    const lie = { yaw: Math.atan2(-gx2, -gz2), tilt: Math.atan(slope) }, b = r.float(0.75, 1.15);
    if (k < 0.62 * Math.min(1, f * 1.6)) out.push({ sp: 'litter', x, y: y + 0.005, z, s: r.float(0.85, 1.4), ...lie, c: [b, b * r.float(0.85, 1.1), b, 1] });
    // Undergrowth gathers in thickets with open floor between them.
    const thick = Math.sin(x * 0.19 + 2 * Math.sin(z * 0.07)) * Math.sin(z * 0.17 + 1.1 * Math.sin(x * 0.09)) + 0.35, q = r.next(), yaw = r.float(0, 6.28);
    if (dry) continue; if (q < 0.035 + 0.2 * Math.max(0, thick)) { const m = r.next(); out.push({ sp: m < 0.4 ? 'fern' : m < 0.72 ? 'aroid' : m < 0.88 ? 'sapling' : 'shrub0', x: x + 0.4, y: height(x + 0.4, z + 0.4) - 0.07, z: z + 0.4, s: r.float(0.6, 1.25) * (m >= 0.88 ? 0.7 : 1), yaw, c: tint(r, 1.02) }); } else if (q > 0.9965 && slope < 0.5) out.push({ sp: 'log', x, y: y - 0.04, z, s: r.float(0.7, 1.15), yaw: Math.atan2(-gz2, gx2), c: [1, 1, 1, 1] });
  }
  const G = 0.82;
  for (let gz = -R; gz < R; gz += G) for (let gx = -R; gx < R; gx += G) {
    if (r.next() > 0.86 * density) continue;
    const x = gx + r.float(0, G), z = gz + r.float(0, G), k = r.next(), s = coastDistance(t, x, z);
    if (s < 19) continue;
    const f = forestDensity(t, x, z);
    if (f > 0.7 && k < 0.72) continue;
    if (road(x, z) > 0.12 || blocked(x, z, 0.5)) continue;
    const y = height(x, z); if (y < 1.35 || slopeAt(x, z) > (f > 0.1 ? 1.1 : 0.8)) continue;
    out.push({ sp: s < 34 || k > 0.8 ? 'grass1' : 'grass0', x, y, z, s: r.float(0.65, 1.35), yaw: r.float(0, 6.28), c: dry ? tone(turf(r, x, z), STRAW) : turf(r, x, z) });
    // Flowers keep company: drifts of one kind, then none for a while.
    const drift = Math.sin(x * 0.083 + 1.3) * Math.sin(z * 0.071 - 0.6) + 0.45 * Math.sin(x * 0.031 - z * 0.043);
    if (s > 30 && f < 0.6 && drift > 0.35 && r.next() < 0.05 + (drift - 0.35) * 0.16) out.push({ sp: `flower${(Math.floor(x / 34) * 7 + Math.floor(z / 34) * 5 & 255) % 3}`, x: x + 0.2, y, z: z + 0.2, s: r.float(0.8, 1.35), yaw: r.float(0, 6.28), c: [1, 1, 1, 1] });
  }
  // Ground nobody clears goes to brush, head high, in drifts with glades between. Its own dice, so that nothing already standing moves.
  const br = new RNG(layout.portId, 'brush'), B = 2.3 / Math.sqrt(density), plot = (x, z) => `${Math.floor(x / 5)}:${Math.floor(z / 5)}`, fields = new Set();
  for (const p of out) if (p.sp === 'cane') for (const u of [-3, 0, 3]) for (const v of [-3, 0, 3]) fields.add(plot(p.x + u, p.z + v)); // nobody lets brush into the sugar
  for (let gz = -R; gz < R; gz += B) for (let gx = -R; gx < R; gx += B) {
    if (gx === -R) yield;
    const x = gx + br.float(0, B), z = gz + br.float(0, B), k = br.next(), m = br.next(), yaw = br.float(0, 6.28), size = br.float(0.75, 1.25), c = tint(br, 0.98);
    if (t.main) country(x, z); const thick = brushAt(x, z, forestDensity(t, x, z)) * (dry ? 0.55 : 1); if (k > thick * 0.9) continue;
    if (fields.has(plot(x, z))) continue;
    if (coastDistance(t, x, z) < 26 || road(x, z) > 0.02 || blocked(x, z, 3) || k > thick * 0.9 * roomFor(layout, x, z)) continue; const y = height(x, z); if (y < 1.7 || slopeAt(x, z) > 0.95) continue;
    const sp = brushFor(dry, m, thick, y); if (sp) out.push({ sp, x, y: y - (sp === 'thicket' ? 0.22 : 0.05), z, s: size * (sp === 'thicket' ? 1.25 : 1), sy: 0.85 + 0.35 * ((m * 29) % 1), yaw, c: dry ? tone(c, STRAW) : c });
  }
  // Under the trees nothing is bare for long: seedlings, young fern and broad leaves in carpets, with the old litter showing between. Its own dice again.
  if (!dry || t.tile) { const cr = new RNG(layout.portId, 'carpet'), K = 1.3 / Math.sqrt(density);
    for (let gz = -R; gz < R; gz += K) for (let gx = -R; gx < R; gx += K) {
      if (gx === -R) yield;
      const x = gx + cr.float(0, K), z = gz + cr.float(0, K), k = cr.next(), m = cr.next(), yaw = cr.float(0, 6.28), size = cr.float(0.75, 1.3), c = tint(cr, 0.92), f = forestDensity(t, x, z); if (f < 0.25 || k > carpetAt(x, z) * Math.min(1, f * 1.5)) continue;
      if (t.tile) country(x, z); if (dry || road(x, z) > 0.04 || blocked(x, z, 1.2)) continue; const y = height(x, z); if (y < 1.7 || slopeAt(x, z) > 1.15) continue;
      const sp = m < 0.46 ? 'fern' : m < 0.86 ? 'aroid' : m < 0.95 ? 'sapling' : 'heliconia'; out.push({ sp, x, y: y - 0.05, z, s: size * (sp === 'fern' ? 0.48 : sp === 'aroid' ? 0.5 : sp === 'sapling' ? 0.6 : 0.8), yaw, c });
    } }
  return layout.clear?.length ? out.filter((p) => !kept(p.x, p.z)) : out;
}
/** How close the low growth stands under the trees, 0 to 1: carpets a few strides across, and worn ground between. */
export function carpetAt(x, z) { const d = 0.5 + 0.34 * Math.sin(x * 0.21 + 1.8 * Math.sin(z * 0.09)) + 0.28 * Math.sin(z * 0.24 - 1.5 * Math.sin(x * 0.11) + 2.1), k = clamp((d - 0.22) * 2.2, 0, 1); return 0.08 + 0.62 * k * k * (3 - 2 * k); }

export function buildFoliage(scene, plan, parent, o) { return finish(foliageSteps(scene, plan, parent, o)); }
/** Trees within this many metres are planted whether they are in view or not: their shadows may be. */
const SHADE = 66;
/** One mesh for all the plants of a kind drawn at one detail, holding only the cells wanted at the moment. */
class Bed {
  constructor(scene, sp, l, root, cells) { Object.assign(this, { scene, sp, l, root, cells, mesh: null, cap: 0, dirty: false, slot: 0 }); }
  _room(n) {
    if (!this.mesh) { const m = (this.mesh = plantMesh(this.scene, this.sp, this.l, this.root, this.slot < 2)); m.alwaysSelectAsActiveMesh = true; m.gaSlot = this.slot; m.gaSpan = new Float32Array(6); m.setEnabled(false); m.freezeWorldMatrix(); }
    if (n <= this.cap) return; this.cap = Math.ceil(n * 1.4) + 16; this.mat = new Float32Array(this.cap * 16); this.col = new Float32Array(this.cap * 4);
    this.mesh.thinInstanceSetBuffer('matrix', this.mat, 16, false); this.mesh.thinInstanceSetBuffer('color', this.col, 4, false);
  }
  /** Fills the bed again from its cells. */
  plant(o) {
    this.dirty = false; let n = 0; for (const c of this.cells) if (c.slot === this.slot) n += c.n; if (!n) { if (this.mesh?.isEnabled(false)) this.mesh.setEnabled(false); return; }
    this._room(n); let k = 0; const b = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9], own = this.cells.filter((c) => c.slot === this.slot).sort((p, q) => p.d - q.d); // nearest first, so what it hides is never coloured in
    for (const c of own) {
      this.mat.set(c.mat, k * 16); this.col.set(c.col, k * 4); k += c.n;
      b[0] = Math.min(b[0], c.x - c.r); b[1] = Math.max(b[1], c.x + c.r); b[2] = Math.min(b[2], c.y0); b[3] = Math.max(b[3], c.y1); b[4] = Math.min(b[4], c.z - c.r); b[5] = Math.max(b[5], c.z + c.r);
    }
    const m = this.mesh; m.gaSpan.set([b[0] + o.x, b[1] + o.x, b[2] + o.y, b[3] + o.y + 14, b[4] + o.z, b[5] + o.z]);
    m.thinInstanceCount = n; m.thinInstanceBufferUpdated('matrix'); m.thinInstanceBufferUpdated('color'); if (!m.isEnabled(false)) m.setEnabled(true);
  }
}

const BRUSH = /^(heliconia|tussock|cyathea|thicket)/;
const TINY = /^(cactus|scrub|shrub|cane|fern|banana|sapling|aroid|heliconia|tussock|cyathea|thicket)/; // a pixel or two across the water, and thousands of them
/** Woods that are only ever looked at from a way off. `farOff` thins them to what can be made out at that distance. */
class Farwood {
  constructor(scene, sp, list, root) { Object.assign(this, { scene, sp, list, root, big: SPECIES[sp].lod.length > 2, now: 1 }); this.level = { 1: instanced(scene, sp, Math.min(1, SPECIES[sp].lod.length - 1), list, root) }; }
  farOff(d) {
    const was = this.now, gone = TINY.test(this.sp) && d > 800 + (was === 0 ? -60 : 0), next = gone ? 0 : this.big && d > 750 + (was === 2 ? -60 : 0) ? 2 : 1; if (next === was) return; this.now = next;
    if (next === 2 && !this.level[2]) { this.level[2] = instanced(this.scene, this.sp, 2, this.list, this.root); this.level[2].computeWorldMatrix(true); this.level[2].freezeWorldMatrix(); }
    for (const k in this.level) this.level[k].setEnabled(+k === next);
  }
}

/** Plants an island, a cell to a step. Far-off islands get still meshes; the one underfoot is drawn from beds, a mesh for each kind
 *  and detail, filled with whatever cells are near enough and in view: a wooded town would otherwise be 160 meshes a frame. */
export function* foliageSteps(scene, plan, parent, { distant = false } = {}) {
  const root = new TransformNode('flora', scene); root.parent = parent;
  const size = distant ? 4000 : 44, turf = 26, chunks = new Map();
  for (const p of plan) {
    const k = distant ? size : p.sp.startsWith('grass') || p.sp.startsWith('flower') || p.sp === 'litter' ? turf : p.sp === 'fern' || BRUSH.test(p.sp) ? size * (p.sp === 'fern' ? 1 : 0.7) : size * 1.7;
    const key = distant ? p.sp : `${p.sp}:${Math.floor(p.x / k)}:${Math.floor(p.z / k)}`;
    if (!chunks.has(key)) chunks.set(key, { sp: p.sp, list: [], x: 0, z: 0, k });
    const c = chunks.get(key); c.list.push(p); c.x += p.x; c.z += p.z;
  }
  if (distant) {
    const still = []; for (const c of chunks.values()) { yield; still.push(new Farwood(scene, c.sp, c.list, root)); }
    return { root, count: plan.length, chunks: still.length, shadowCasters: () => [], update: () => false, farOff(d) { for (const w of still) w.farOff(d); }, freeze() { for (const w of still) for (const k in w.level) w.level[k].freezeWorldMatrix(); }, dispose() { root.dispose(false, false); } };
  }
  const kinds = new Map();
  for (const c of chunks.values()) {
    yield; const n = c.list.length; let y0 = 1e9, y1 = -1e9; for (const p of c.list) { if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
    if (!kinds.has(c.sp)) kinds.set(c.sp, { S: SPECIES[c.sp], cells: [], beds: [] });
    kinds.get(c.sp).cells.push({ x: c.x / n, z: c.z / n, y0, y1, r: c.k * 0.62, n, ...stand(c.list), on: -1, seen: false, slot: -1 });
  }
  // Full detail; simple; and for whatever throws a shadow, simple and too far off for it to matter, so the shadow map is spared the far woods.
  for (const [sp, k] of kinds) k.beds = [0, 1, 1, 2].slice(0, k.S.shadow ? (k.S.lod.length > 2 ? 4 : 3) : 2).map((l, i) => Object.assign(new Bed(scene, sp, Math.min(l, k.S.lod.length - 1), root, k.cells), { slot: i }));
  const planes = Array.from({ length: 6 }, () => new Plane(0, 0, 0, 0)), was = { x: 1e9, z: 1e9, range: 0, m: new Float32Array(16) };
  return {
    root, count: plan.length, chunks: chunks.size, get beds() { return [...kinds.values()].flatMap((k) => k.beds); },
    shadowCasters: () => { const out = []; for (const k of kinds.values()) if (k.S.shadow) for (const b of k.beds) if (b.mesh && b.slot < 2) out.push(b.mesh); return out; },
    // Returns true when a new mesh has come into being (so shadow lists can refresh).
    update(cx, cz, range = 1, view = scene.getTransformMatrix()) {
      const o = root.getAbsolutePosition(), moved = Math.hypot(cx - was.x, cz - was.z) > 0.6 || range !== was.range || was.ox !== o.x || was.oz !== o.z; let turned = moved;
      if (!turned) for (let i = 0; i < 16; i++) if (Math.abs(view.m[i] - was.m[i]) > 0.012 * (i > 11 ? 50 : 1)) { turned = true; break; } if (!turned) return false;
      if (moved) { was.x = cx; was.z = cz; was.range = range; was.ox = o.x; was.oz = o.z; } was.m.set(view.m); Frustum.GetPlanesToRef(view, planes); let changed = false;
      for (const k of kinds.values()) {
        const S = k.S, far = S.far * range, swap = S.swap * range;
        for (const c of k.cells) {
          if (moved) { const d = (c.d = Math.max(0, Math.hypot(o.x + c.x - cx, o.z + c.z - cz) - c.r)); c.on = d > far + (c.on < 0 ? 0 : 6) ? -1 : d > swap + (c.on === 0 ? 8 : 0) ? 1 : 0; }
          let slot = -1;
          if (c.on >= 0) { // in view, with room to turn one's head: more of it the farther off
            const near = !!S.shadow && c.d < SHADE * range; let room = 1e9; const x = o.x + c.x, y = o.y + (c.y0 + c.y1) / 2 + 4, z = o.z + c.z, r = c.r + (c.y1 - c.y0) / 2 + 6;
            if (!near) for (const p of planes) { const e = p.normal.x * x + p.normal.y * y + p.normal.z * z + p.d; if (e + r < room) room = e + r; }
            c.seen = near || room > (c.seen ? -(16 + c.d * 0.3) : -(5 + c.d * 0.16)); if (c.seen) slot = c.on === 0 ? 0 : S.shadow && !near ? (S.lod.length > 2 && c.d > (140 - (c.slot === 3 ? 10 : 0)) * range ? 3 : 2) : 1;
          } else c.seen = false;
          if (slot !== c.slot) { if (c.slot >= 0) k.beds[c.slot].dirty = true; if (slot >= 0) k.beds[slot].dirty = true; c.slot = slot; }
        }
        for (const b of k.beds) if (b.dirty) { const fresh = !b.mesh; b.plant(o); if (fresh && b.mesh) changed = true; }
      }
      return changed;
    },
    // (Beds are frozen as they are made; the first look round comes after the island is in place.)
    freeze() { for (const k of kinds.values()) for (const b of k.beds) b.mesh?.freezeWorldMatrix(); },
    dispose() { root.dispose(false, false); },
  };
}
