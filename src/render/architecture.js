// Colonial Caribbean architecture. Buildings are generated as real geometry:
// walls with recessed openings, framed windows, louvred shutters, balconies,
// galleries, arcades, overhanging eaves and bell towers. A town compiles to one
// mesh per material. Local frame: +z is the street front, y=0 is ground.
import { finish } from '../core/steps.js';
import { Mesh, VertexData, PBRMaterial, Texture, Color3, MaterialPluginBase } from '@babylonjs/core';
import { RNG, clamp } from '../core/rng.js';
import { TOWN_Y } from './terrain.js';

// slot -> metres covered by one texture repeat, plus shading tweaks.
const SURFACE = {
  plaster: { m: 3 }, plaster_worn: { m: 3 }, plaster_patch: { m: 3.4 }, coral: { m: 2.6 }, rubble: { m: 2.4 }, ashlar: { m: 2.4 },
  brick: { m: 1.9 }, brick_white: { m: 1.9 }, tile: { m: 2.4 }, slate: { m: 2.6 }, shingle: { m: 2.2 }, thatch: { m: 2.2 },
  planks: { m: 2 }, siding: { m: 2.1 }, timber: { m: 1.8 }, pier: { m: 2 }, painted: { m: 1.6 }, setts: { m: 2.4 }, mossrock: { m: 1.7 },
};
// Weather: broad stains and wear that no tile repeats, rain streaks down walls,
// mud splashed up from the street. Written in world space, so nothing lines up.
// Shot holes, in world space: xyz and radius. One town's worth, shared by every wall.
const HOLES = 12, holes = new Float32Array(HOLES * 4); let holeCount = 0, armed = false, cut = false;
// A wall that may be cut costs the card its early depth test, so whole towns are drawn without. Arm it before the guns speak.
function recut() { const on = armed || holeCount > 0; if (on === cut) return; cut = on; for (const m of matCache.values()) if (m.weather) m.markAsDirty(PBRMaterial.AllDirtyFlag); }
export function armHoles(on) { armed = on; recut(); }
export function setHoles(list) { holes.fill(0); holeCount = Math.min(HOLES, list.length); for (let i = 0; i < holeCount; i++) holes.set([list[i].x, list[i].y, list[i].z, list[i].r], i * 4); recut(); }
class Weathered extends MaterialPluginBase {
  constructor(material, slot, kind = '') { super(material, 'GaWeathered', 150, { GAWEATHERED: false, GACANVAS: false, GARUST: false, GAHOLED: false, GALEAF: false, GAPANE: false }, true, true); this.slot = slot; this.kind = kind; }
  getClassName() { return 'Weathered'; }
  getUniforms() { return { ubo: [{ name: 'gwHole', size: 4, type: 'vec4', arraySize: HOLES }, { name: 'gwHoles', size: 4, type: 'vec4' }], fragment: `uniform vec4 gwHole[${HOLES}]; uniform vec4 gwHoles;` }; }
  bindForSubMesh(ubo, scene) { ubo.updateFloat4('gwHoles', holeCount, scene.__gaWet || 0, scene.__gaDay ?? 1, 0); ubo.updateArray('gwHole', holes); }
  prepareDefines(d) { d.GAWEATHERED = this.slot !== 'glass'; d.GAPANE = this.slot === 'glass'; d.GAHOLED = cut && this.kind !== 'ruin'; d.GALEAF = this.kind === 'leaf'; d.GACANVAS = this.slot === 'cloth'; d.GARUST = this.slot === 'iron'; }
  getCustomCode(type) {
    return type === 'vertex' ? null : {
      CUSTOM_FRAGMENT_DEFINITIONS: `float gwSoak = 0.0; float gwHash(vec2 p) { p = fract(mod(p, 289.0) * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
        float gwNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gwHash(i), gwHash(i + vec2(1.0, 0.0)), f.x), mix(gwHash(i + vec2(0.0, 1.0)), gwHash(i + vec2(1.0, 1.0)), f.x), f.y); }`,
      // Old glass: every pane sits a little crooked in its lead, so each holds its own piece of the sky.
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `
      #if defined(GAPANE) && defined(VERTEXCOLOR)
      { vec2 pn = floor(vColor.gb * vec2(2.0, 4.0)) + vColor.r * 91.0, pw = (fract(vColor.gb * vec2(2.0, 4.0)) - 0.5); normalW = normalize(normalW + vec3(gwHash(pn) - 0.5 + pw.x * 0.4, gwHash(pn + 7.0) - 0.5 + pw.y * 0.3, gwHash(pn + 13.0) - 0.5 + pw.x * 0.4) * 0.11); }
      #endif`,
      // Behind it there is a room: a back wall, a floor, some furniture, often a curtain. By night, somebody's candle, or nobody's.
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
      #if defined(GAPANE) && defined(VERTEXCOLOR)
      {
        float s = vColor.r; vec2 w = vColor.gb; vec3 V = normalize(vPositionW - vEyePosition.xyz), N = normalize(vNormalW), T = normalize(cross(vec3(0.0, 1.0, 0.0), N) + vec3(1e-4));
        if (dot(V, N) > 0.0) { N = -N; } vec2 par = vec2(dot(V, T), V.y) / max(0.16, -dot(V, N)), b = w + par * vec2(1.9, 1.3), c = w + par * vec2(0.1, 0.07);
        vec3 wall = mix(vec3(0.42, 0.34, 0.24), vec3(0.30, 0.33, 0.31), fract(s * 7.31)); float side = smoothstep(0.9, 1.7, abs(b.x - 0.5));
        vec3 room = wall * (0.30 + 0.34 * smoothstep(-0.4, 0.8, b.y)) * (1.0 - 0.6 * side);
        float low = 0.34 + 0.5 * gwHash(floor(vec2(b.x * 1.7 + s * 31.0, 3.0))); if (b.y < low - 0.35) room = vec3(0.10, 0.065, 0.04) * (0.6 + 0.6 * gwNoise(b * 6.0 + s * 17.0));
        vec2 pic = abs(b - vec2(fract(s * 3.7), 0.78)); if (pic.x < 0.2 && pic.y < 0.14) room = pic.x > 0.165 || pic.y > 0.115 ? vec3(0.20, 0.13, 0.05) : vec3(0.07, 0.075, 0.06);
        if (b.y > 1.25) room = vec3(0.13, 0.09, 0.06) * (fract(b.x * 2.2) < 0.3 ? 0.5 : 1.0); if (b.y < -0.55) room = vec3(0.12, 0.085, 0.055);
        float k = fract(s * 13.7), hang = 0.0; float draw = 0.14 + 0.2 * fract(s * 23.1);
        if (k < 0.42) hang = max(smoothstep(draw + 0.02, draw - 0.02, c.x - 0.05 * c.y), smoothstep(1.0 - draw - 0.02, 1.0 - draw + 0.02, c.x + 0.05 * c.y)); else if (k < 0.58) hang = smoothstep(0.55, 0.53, c.y);
        vec3 linen = mix(vec3(0.72, 0.66, 0.54), mix(vec3(0.45, 0.16, 0.11), vec3(0.20, 0.29, 0.27), step(0.75, fract(s * 41.0))), step(0.6, fract(s * 29.0))) * (0.72 + 0.28 * sin(c.x * 46.0 + s * 9.0));
        float lit = step(0.42, fract(s * 5.13)); vec3 night = finalEmissive * mix(0.03, 1.0, lit) * mix(0.45 + 0.75 * smoothstep(1.3, 0.1, distance(b, vec2(0.5, 0.4))), 0.55, hang) * mix(vec3(1.0), linen * 1.5, hang);
        finalEmissive = night + mix(room * 0.42, linen * 0.62, hang) * gwHoles.z;
      }
      #endif`,
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: `
      #ifdef GAWEATHERED
      metallicRoughness.g = mix(metallicRoughness.g, min(metallicRoughness.g, 0.36), gwSoak);
      #endif`,
      CUSTOM_FRAGMENT_UPDATE_ALBEDO: `float gwSoot = 0.0; float gwRaw = 0.0;
      #ifdef GAHOLED
      if (gwHoles.x > 0.5) {
        float hd = 9.0;
        for (int i = 0; i < ${HOLES}; i++) { if (float(i) < gwHoles.x) { hd = min(hd, length(vPositionW - gwHole[i].xyz) / gwHole[i].w); } }
        if (hd < 2.6) {
          vec2 hu = vec2(vPositionW.x + vPositionW.z, vPositionW.y);
          hd += (gwNoise(hu * 1.7 + 3.0) - 0.5) * 0.5 + (gwNoise(hu * 6.1) - 0.5) * 0.22;
          #ifdef GALEAF
          hd += 0.2;
          #endif
          if (hd < 1.0) discard;
          gwRaw = 1.0 - smoothstep(1.05, 1.17, hd); gwSoot = 1.0 - smoothstep(1.0, 2.1, hd);
        }
      }
      #endif
      #ifdef GAWEATHERED
      {
        vec3 q = vPositionW; float flat1 = smoothstep(0.6, 0.85, abs(normalize(vNormalW).y)); vec2 u = mix(vec2(q.x * 0.8 + q.z * 0.93, q.y), q.xz, step(0.5, flat1));
        float a = gwNoise(u * 0.31 + 5.0), b = gwNoise(u * 1.3), c = gwNoise(u * 5.7);
        vec3 w = surfaceAlbedo * mix(0.80, 1.15, a * 0.65 + b * 0.35) * mix(0.94, 1.05, c) * mix(vec3(1.03, 1.0, 0.95), vec3(0.96, 1.0, 1.03), b);
        float streak = smoothstep(0.58, 0.9, gwNoise(vec2(u.x * 2.3, u.y * 0.16 + a))) * (1.0 - flat1); w *= 1.0 - 0.24 * streak;
        float mud = smoothstep(3.25, 2.25, q.y + (b - 0.5) * 0.7) * step(1.4, q.y) * (1.0 - flat1); w = mix(w, w * vec3(0.66, 0.58, 0.47), mud * 0.55);
        float worn = smoothstep(0.42, 0.74, a * 0.6 + b * 0.4 + (c - 0.5) * 0.18) * flat1; w = mix(w, w * vec3(0.70, 0.62, 0.50), worn * 0.55);
        #ifdef GACANVAS
        vec2 t = u * 620.0; float near = 1.0 - smoothstep(0.8, 2.4, length(fwidth(t))); w = surfaceAlbedo * mix(0.86, 1.06, a * 0.5 + b * 0.5) * mix(0.95, 1.03, c) * (1.0 + near * 0.13 * (sin(t.x) * sin(t.y)));
        #endif
        #ifdef GARUST
        w = mix(surfaceAlbedo, vec3(0.17, 0.075, 0.032), smoothstep(0.5, 0.82, b * 0.6 + c * 0.4) * 0.6) * mix(0.8, 1.2, a);
        #endif
        // Rain runs down a wall in tongues from the top, and lies on anything level.
        float soak = gwHoles.y * mix(0.45 + 0.55 * smoothstep(0.30, 0.62, gwNoise(vec2(u.x * 1.1, u.y * 0.12)) + 0.12), 1.0, flat1); w *= mix(1.0, 0.62, soak); gwSoak = soak * mix(0.7, 1.0, flat1);
        surfaceAlbedo = w;
      }
      #endif
      surfaceAlbedo = mix(surfaceAlbedo, vec3(0.30, 0.24, 0.18), gwRaw * 0.75) * (1.0 - 0.72 * gwSoot * (1.0 - gwRaw * 0.6));`,
    };
  }
}
// The timber scan is 29 narrow strips lying along u. A beam is one piece of wood, so each
// face takes one strip with the grain running its length. Wide faces keep the whole scan.
const STRIPS = 29;
export function grainUV(len, wid, at, m = 1.8) {
  const h = Math.abs(Math.sin(at * 12.9898) * 43758.5453), u = h % 1;
  if (wid > 0.42) return { u0: u, u1: u + len / m, v0: 0, v1: wid / m };
  const c = 1 - (0.0195 + (Math.floor(h * 7) % STRIPS) / STRIPS), e = 0.0125; return { u0: u, u1: u + len / m, v0: c - e, v1: c + e };
}
/** Texture corners for a rectangle a, b, c, d: grain along whichever way it is longer. */
const plankUV = (p, at) => { const L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), x = L(p[0], p[1]), y = L(p[1], p[2]), g = grainUV(Math.max(x, y), Math.min(x, y), at); return x >= y ? [[g.u0, g.v0], [g.u1, g.v0], [g.u1, g.v1], [g.u0, g.v1]] : [[g.u0, g.v0], [g.u0, g.v1], [g.u1, g.v1], [g.u1, g.v0]]; };
const matCache = new Map();
export function surfaceMaterial(scene, slot, kind = '') {
  const key = `${slot}${kind}`;
  const hit = matCache.get(key); if (hit && hit.getScene() === scene) return hit;
  const plain = ['glass', 'gilt', 'flame', 'marble', 'lamp'].includes(slot), holed = !plain || slot === 'glass', m = new PBRMaterial(`arch_${key}`, scene, holed); if (holed) m.weather = new Weathered(m, slot, kind);
  m.metallic = 0; m.roughness = 0.9; m.environmentIntensity = 0.55; m.specularIntensity = 0.7;
  if (slot === 'glass') { m.albedoColor = new Color3(0.012, 0.016, 0.02); m.roughness = 0.14; m.emissiveColor = new Color3(0, 0, 0); m.environmentIntensity = 0.9; }
  else if (slot === 'iron') { m.albedoColor = new Color3(0.085, 0.078, 0.072); m.metallic = 0.35; m.roughness = 0.6; }
  else if (slot === 'cloth') { m.albedoColor = Color3.White(); m.backFaceCulling = false; m.roughness = 0.95; }
  else if (slot === 'gilt') { m.albedoColor = new Color3(0.78, 0.5, 0.16); m.metallic = 0.85; m.roughness = 0.38; m.environmentIntensity = 0.9; }
  else if (slot === 'flame') { m.albedoColor = Color3.Black(); m.emissiveColor = new Color3(3.2, 1.7, 0.55); }
  else if (slot === 'marble') { m.albedoColor = new Color3(0.72, 0.69, 0.63); m.roughness = 0.22; m.environmentIntensity = 0.7; }
  else if (slot === 'lamp') { m.albedoColor = new Color3(0.8, 0.55, 0.25); m.emissiveColor = new Color3(0.4, 0.24, 0.08); }
  else {
    const base = `${import.meta.env?.BASE_URL || './'}assets/world/tex/${slot}`;
    const T = (s) => { const t = new Texture(`${base}_${s}.webp`, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE); t.anisotropicFilteringLevel = 8; return t; };
    m.albedoTexture = T('a'); m.bumpTexture = T('n'); m.metallicTexture = T('m');
    m.useRoughnessFromMetallicTextureAlpha = false; m.useRoughnessFromMetallicTextureGreen = true;
    m.useMetallnessFromMetallicTextureBlue = false; m.useAmbientOcclusionFromMetallicTextureRed = true;
    m.roughness = 1; m.bumpTexture.level = 1.1; m.invertNormalMapY = false;
  }
  matCache.set(key, m);
  return m;
}

/** Candles in the windows of a town seen from the water. */
export function lightWindows(scene, on) { surfaceMaterial(scene, 'glass').emissiveColor = on ? new Color3(2.6, 1.35, 0.42) : new Color3(0, 0, 0); }

const lin = (hex) => { const c = Color3.FromHexString(hex).toLinearSpace(); return [c.r, c.g, c.b]; };
const mixc = (a, b, t) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
const WHITE = [1, 1, 1];

export class Kit {
  constructor() { this.parts = new Map(); this.x = 0; this.y = 0; this.z = 0; this.c = 1; this.s = 0; }
  place(x, y, z, quarter = 0) { this.x = x; this.y = y; this.z = z; const a = quarter * Math.PI / 2; this.c = Math.cos(a); this.s = Math.sin(a); return this; }
  part(slot) {
    if (!this.parts.has(slot)) this.parts.set(slot, { p: [], n: [], uv: [], c: [], i: [] });
    return this.parts.get(slot);
  }
  // Planar polygon (3 or 4 points, any winding) with an outward normal hint.
  poly(slot, pts, n, tint = WHITE, { uv = null, ao = null, round = null } = {}) {
    if (slot === 'timber' && !uv && pts.length === 4) uv = plankUV(pts, pts[0][0] * 3.1 + pts[0][2] * 1.7 + pts[0][1] * 0.3 + pts[2][0]);
    const g = this.part(slot), base = g.p.length / 3, m = SURFACE[slot]?.m || 1, pane = slot === 'glass' && pts.length === 4 ? Math.abs(Math.sin((pts[0][0] + this.x) * 12.99 + (pts[0][1] + this.y) * 78.23 + (pts[0][2] + this.z) * 37.72 + this.s) * 43758.5453) % 1 : null; // each window its own room
    const [a, b, c] = pts, e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let N = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...N) || 1; N = N.map((v) => v / l);
    const flip = N[0] * n[0] + N[1] * n[1] + N[2] * n[2] > 0;
    if (!flip) N = N.map((v) => -v);
    // Tangent frame: u horizontal along the face, v up the slope.
    let U = Math.abs(N[1]) > 0.98 ? [1, 0, 0] : [N[2], 0, -N[0]]; const ul = Math.hypot(...U) || 1; U = U.map((v) => v / ul);
    const W = [N[1] * U[2] - N[2] * U[1], N[2] * U[0] - N[0] * U[2], N[0] * U[1] - N[1] * U[0]];
    pts.forEach((q, k) => {
      const X = q[0] * this.c + q[2] * this.s, Z = -q[0] * this.s + q[2] * this.c;
      g.p.push(X + this.x, q[1] + this.y, Z + this.z);
      const M = round ? round[k] : N; g.n.push(M[0] * this.c + M[2] * this.s, M[1], -M[0] * this.s + M[2] * this.c);
      if (uv) g.uv.push(uv[k][0], uv[k][1]);
      else g.uv.push((q[0] * U[0] + q[1] * U[1] + q[2] * U[2]) / m, (q[0] * W[0] + q[1] * W[1] + q[2] * W[2]) / m * (W[1] < 0 ? -1 : 1));
      const s = ao ? ao[k] : 1; if (pane !== null) g.c.push(pane, k === 1 || k === 2 ? 1 : 0, k > 1 ? 1 : 0, 1); else g.c.push(tint[0] * s, tint[1] * s, tint[2] * s, 1);
    });
    const t = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
    for (const k of pts.length === 4 ? t : t.slice(0, 3)) g.i.push(base + k);
  }
  box(slot, cx, cy, cz, w, h, d, tint = WHITE, skip = '') {
    const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    if (!skip.includes('f')) this.poly(slot, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], tint);
    if (!skip.includes('b')) this.poly(slot, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], tint);
    if (!skip.includes('l')) this.poly(slot, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], tint);
    if (!skip.includes('r')) this.poly(slot, [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0], tint);
    if (!skip.includes('t')) this.poly(slot, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], tint);
    if (!skip.includes('u')) this.poly(slot, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], tint);
  }
  cyl(slot, cx, y0, cz, r0, r1, h, sides, tint = WHITE, cap = true) {
    const g = slot === 'timber' ? grainUV(h, 0, cx * 3.1 + cz * 1.7) : null, turn = (k) => g.v0 + (g.v1 - g.v0) * (1 - Math.abs(2 * k / sides - 1)); // a pole: one strip wrapped there and back, so there is no seam
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * 6.28319, b = ((k + 1) / sides) * 6.28319, m = (a + b) / 2;
      const P = (t, r, y) => [cx + Math.cos(t) * r, y, cz + Math.sin(t) * r], sl = (r0 - r1) / h, sn = Math.hypot(1, sl), R = (t) => [Math.cos(t) / sn, sl / sn, Math.sin(t) / sn]; // a turned thing is round
      const u = (r0 * 6.28 / sides) / (SURFACE[slot]?.m || 1), v = h / (SURFACE[slot]?.m || 1);
      this.poly(slot, [P(a, r0, y0), P(b, r0, y0), P(b, r1, y0 + h), P(a, r1, y0 + h)], [Math.cos(m), 0.01, Math.sin(m)], tint, { uv: g ? [[g.u0, turn(k)], [g.u0, turn(k + 1)], [g.u1, turn(k + 1)], [g.u1, turn(k)]] : [[k * u, 0], [(k + 1) * u, 0], [(k + 1) * u, v], [k * u, v]], round: sides > 6 ? [R(a), R(b), R(b), R(a)] : null });
      if (cap && r1 > 0.02) this.poly(slot, [[cx, y0 + h, cz], P(a, r1, y0 + h), P(b, r1, y0 + h)], [0, 1, 0], tint);
    }
  }
  // Straight beam between two points.
  beam(slot, a, b, t, tint = WHITE) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, D = d.map((v) => v / l);
    let S = Math.abs(D[1]) > 0.95 ? [1, 0, 0] : [D[2], 0, -D[0]]; const sl = Math.hypot(...S); S = S.map((v) => v / sl);
    const T = [D[1] * S[2] - D[2] * S[1], D[2] * S[0] - D[0] * S[2], D[0] * S[1] - D[1] * S[0]], h = t / 2;
    const P = (o, i, j) => [0, 1, 2].map((k) => o[k] + S[k] * h * i + T[k] * h * j);
    for (const [i0, j0, i1, j1, n] of [[-1, 1, 1, 1, T], [-1, -1, 1, -1, T.map((v) => -v)], [1, -1, 1, 1, S], [-1, -1, -1, 1, S.map((v) => -v)]]) this.poly(slot, [P(a, i0, j0), P(a, i1, j1), P(b, i1, j1), P(b, i0, j0)], n, tint);
  }
  build(scene, parent, name, kind = '') { return finish(this.buildSteps(scene, parent, name, kind)); }
  * buildSteps(scene, parent, name, kind = '') {
    const out = [];
    for (const [slot, g] of this.parts) {
      if (!g.i.length) continue;
      const m = new Mesh(`${name}_${slot}`, scene), vd = new VertexData();
      vd.positions = new Float32Array(g.p); vd.normals = new Float32Array(g.n); vd.uvs = new Float32Array(g.uv); vd.colors = new Float32Array(g.c); vd.indices = new Uint32Array(g.i);
      vd.applyToMesh(m);
      m.material = surfaceMaterial(scene, slot, kind); m.useVertexColors = true; m.hasVertexAlpha = false;
      m.parent = parent; m.isPickable = false; m.receiveShadows = true; m.metadata = { noMerge: true }; m.gaArch = true;
      out.push(m); yield;
    }
    return out;
  }
}

// ---- Facades ----
// Emits one wall plane with rectangular/arched openings. `F` maps (u, y, out)
// to local xyz, where u runs along the wall and out is the outward offset.
function facade(k, F, nrm, W, H, slot, tint, openings, o) {
  const xs = new Set([-W / 2, W / 2]), ys = new Set([0, H]);
  for (const q of openings) { xs.add(q.x - q.w / 2); xs.add(q.x + q.w / 2); ys.add(q.y); ys.add(q.y + q.h); }
  if (H > 2.4) ys.add(0.7);
  const X = [...xs].sort((a, b) => a - b), Y = [...ys].sort((a, b) => a - b);
  // Grime at the foot of the wall, shade beneath the eaves.
  const ao = (y) => 0.62 + 0.38 * clamp(y / 0.7, 0, 1) - 0.2 * clamp((y - H + 0.7) / 0.7, 0, 1);
  for (let i = 0; i < X.length - 1; i++) for (let j = 0; j < Y.length - 1; j++) {
    const x0 = X[i], x1 = X[i + 1], y0 = Y[j], y1 = Y[j + 1], mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    if (openings.some((q) => mx > q.x - q.w / 2 && mx < q.x + q.w / 2 && my > q.y && my < q.y + q.h)) continue;
    k.poly(slot, [F(x0, y0, 0), F(x1, y0, 0), F(x1, y1, 0), F(x0, y1, 0)], nrm, tint, { ao: [ao(y0), ao(y0), ao(y1), ao(y1)] });
  }
  const up = [0, 1, 0], along = F(1, 0, 0).map((v, i) => v - F(0, 0, 0)[i]), neg = along.map((v) => -v);
  const slab = (s, x, y, out, w, h, t, c) => { // box hugging the wall
    const x0 = x - w / 2, x1 = x + w / 2, y0 = y - h / 2, y1 = y + h / 2, a = out - t;
    k.poly(s, [F(x0, y0, out), F(x1, y0, out), F(x1, y1, out), F(x0, y1, out)], nrm, c);
    k.poly(s, [F(x0, y1, a), F(x1, y1, a), F(x1, y1, out), F(x0, y1, out)], up, c);
    k.poly(s, [F(x0, y0, a), F(x1, y0, a), F(x1, y0, out), F(x0, y0, out)], [0, -1, 0], c);
    k.poly(s, [F(x0, y0, a), F(x0, y0, out), F(x0, y1, out), F(x0, y1, a)], neg, c);
    k.poly(s, [F(x1, y0, a), F(x1, y0, out), F(x1, y1, out), F(x1, y1, a)], along, c);
  };
  for (const q of openings) {
    const x0 = q.x - q.w / 2, x1 = q.x + q.w / 2, y0 = q.y, y1 = q.y + q.h, D = -0.24, dim = tint.map((v) => v * 0.62);
    if (!o.detail) { k.poly(q.kind === 'door' ? 'planks' : 'glass', [F(x0, y0, -0.02), F(x1, y0, -0.02), F(x1, y1, -0.02), F(x0, y1, -0.02)], nrm); continue; }
    k.poly(slot, [F(x0, y0, 0), F(x0, y0, D), F(x0, y1, D), F(x0, y1, 0)], along, dim);
    k.poly(slot, [F(x1, y0, 0), F(x1, y0, D), F(x1, y1, D), F(x1, y1, 0)], neg, dim);
    k.poly(slot, [F(x0, y1, 0), F(x1, y1, 0), F(x1, y1, D), F(x0, y1, D)], [0, -1, 0], dim);
    k.poly(o.stone, [F(x0, y0, 0), F(x1, y0, 0), F(x1, y0, D), F(x0, y0, D)], up, dim);
    if (q.kind === 'gate') { k.poly('iron', [F(x0, y0, -1.2), F(x1, y0, -1.2), F(x1, y1, -1.2), F(x0, y1, -1.2)], nrm); continue; }
    if (q.kind === 'door') {
      const lw = q.w / 2;
      for (const s of [-1, 1]) {
        slab('painted', q.x + s * lw / 2, y0 + q.h * 0.41, D + 0.07, lw - 0.03, q.h * 0.8, 0.06, o.wood);
        for (const [py, ph] of [[0.24, 0.26], [0.6, 0.3]]) slab('painted', q.x + s * lw / 2, y0 + q.h * 0.82 * py + 0.06, D + 0.1, lw * 0.62, q.h * ph, 0.03, o.wood.map((v) => v * 0.8));
      }
      k.poly('glass', [F(x0, y0 + q.h * 0.84, D + 0.02), F(x1, y0 + q.h * 0.84, D + 0.02), F(x1, y1, D + 0.02), F(x0, y1, D + 0.02)], nrm);
      slab('timber', q.x, y0 + q.h * 0.83, D + 0.09, q.w, 0.08, 0.08, o.trim);
      for (let b = 1; b < 4; b++) slab('timber', x0 + (q.w * b) / 4, y0 + q.h * 0.92, D + 0.06, 0.04, q.h * 0.16, 0.05, o.trim);
      slab(o.stone, q.x, y0 - 0.07, 0.42, q.w + 0.5, 0.14, 0.42, WHITE);
    } else {
      k.poly('glass', [F(x0, y0, D + 0.02), F(x1, y0, D + 0.02), F(x1, y1, D + 0.02), F(x0, y1, D + 0.02)], nrm);
      if (q.kind === 'bars') { for (let b = 1; b < 5; b++) slab('iron', x0 + (q.w * b) / 5, (y0 + y1) / 2, -0.08, 0.05, q.h, 0.05); }
      else {
        const f = 0.07;
        for (const s of [-1, 1]) slab('painted', q.x + s * (q.w / 2 - f / 2), (y0 + y1) / 2, D + 0.09, f, q.h, 0.08, o.trim);
        for (const y of [y0 + f / 2, (y0 + y1) / 2, y1 - f / 2]) slab('painted', q.x, y, D + 0.09, q.w, f, 0.08, o.trim);
        slab('painted', q.x, (y0 + y1) / 2, D + 0.07, 0.04, q.h, 0.05, o.trim);
        for (const y of [y0 + q.h * 0.26, y0 + q.h * 0.76]) slab('painted', q.x, y, D + 0.065, q.w, 0.032, 0.045, o.trim);
      }
      slab(o.stone, q.x, y0 - 0.06, 0.12, q.w + 0.3, 0.12, 0.12, o.trimStone);
      if (o.shutters && q.kind !== 'bars' && q.kind !== 'tall') {
        // Louvred shutters folded back against the wall, a few hanging ajar.
        for (const s of [-1, 1]) {
          const sw = q.w * 0.5, sx = q.x + s * (q.w / 2 + sw / 2 + 0.03);
          slab('painted', sx, (y0 + y1) / 2, 0.075, sw, q.h + 0.04, 0.07, o.shutter);
          if (o.detail > 1) for (let b = 0; b < 7; b++) slab('painted', sx, y0 + 0.14 + (q.h - 0.2) * (b / 6), 0.1, sw * 0.76, 0.05, 0.03, o.shutter.map((v) => v * 0.72));
        }
      }
    }
    if (o.surround) {
      slab(o.surround, q.x, y1 + 0.12, 0.09, q.w + (q.kind === 'door' ? 0.56 : 0.36), 0.24, 0.09, o.trimStone);
      if (q.kind === 'door') for (const s of [-1, 1]) slab(o.surround, q.x + s * (q.w / 2 + 0.13), (y0 + y1) / 2, 0.08, 0.26, q.h, 0.08, o.trimStone);
    }
  }
  return slab;
}

// ---- Roofs ----
function gableRoof(k, W, D, H, pitch, slot, tint, over, wallSlot, wallTint, alongX = true) {
  const half = (alongX ? D : W) / 2, L = (alongX ? W : D) / 2 + over, rise = half * pitch, e = over * pitch, P = (u, y, v) => (alongX ? [u, y, v] : [v, y, u]), nn = (u, y, v) => (alongX ? [u, y, v] : [v, y, u]), t = 0.16;
  for (const s of [-1, 1]) {
    const lo = H - e, hi = H + rise;
    k.poly(slot, [P(-L, lo + t, s * (half + over)), P(L, lo + t, s * (half + over)), P(L, hi + t, 0), P(-L, hi + t, 0)], nn(0, 1, s), tint, { ao: [0.86, 0.86, 1.04, 1.04] });
    k.poly('timber', [P(-L, lo, s * (half + over)), P(L, lo, s * (half + over)), P(L, hi, 0), P(-L, hi, 0)], nn(0, -1, -s), [0.4, 0.36, 0.32]);
    k.poly('timber', [P(-L, lo, s * (half + over)), P(L, lo, s * (half + over)), P(L, lo + t, s * (half + over)), P(-L, lo + t, s * (half + over))], nn(0, 0, s), [0.8, 0.75, 0.7]);
    for (const q of [-1, 1]) {
      k.poly('timber', [P(q * L, lo, s * (half + over)), P(q * L, lo + t, s * (half + over)), P(q * L, hi + t, 0), P(q * L, hi, 0)], nn(q, 0, 0), [0.8, 0.75, 0.7]);
      if (s > 0) k.poly(wallSlot, [P(q * (L - over), H, -half), P(q * (L - over), H, half), P(q * (L - over), H + rise, 0)], nn(q, 0, 0), wallTint);
    }
    for (let r = -L + 0.3; r < L; r += 0.9) k.beam('timber', P(r, lo - 0.02, s * (half + over - 0.06)), P(r, H + 0.1, s * (half - 0.1)), 0.11, [0.5, 0.45, 0.4]);
  }
  k.beam(slot, P(-L, H + rise + t + 0.02, 0), P(L, H + rise + t + 0.02, 0), 0.2, tint.map((v) => v * 0.85));
  return rise;
}
function hipRoof(k, W, D, H, pitch, slot, tint, over) {
  const a = W / 2 + over, b = D / 2 + over, rise = Math.min(a, b) * pitch, lo = H - over * pitch * 0.4, top = lo + rise, t = 0.14;
  const rx = Math.max(0, a - b), rz = Math.max(0, b - a), ao = [0.86, 0.86, 1.04, 1.04];
  const C = [[-a, b], [a, b], [a, -b], [-a, -b]].map(([x, z]) => [x, lo + t, z]);
  const R = [[-rx, top + t, rz], [rx, top + t, rz], [rx, top + t, -rz], [-rx, top + t, -rz]];
  k.poly(slot, [C[0], C[1], R[1], R[0]], [0, 1, 1], tint, { ao }); k.poly(slot, [C[2], C[3], R[3], R[2]], [0, 1, -1], tint, { ao });
  k.poly(slot, [C[1], C[2], R[2], R[1]], [1, 1, 0], tint, { ao }); k.poly(slot, [C[3], C[0], R[0], R[3]], [-1, 1, 0], tint, { ao });
  k.poly('timber', [[-a, lo, -b], [a, lo, -b], [a, lo, b], [-a, lo, b]], [0, -1, 0], [0.45, 0.4, 0.35]);
  for (const [x, z, w, d] of [[0, b, 2 * a, 0.05], [0, -b, 2 * a, 0.05], [a, 0, 0.05, 2 * b], [-a, 0, 0.05, 2 * b]]) k.box('timber', x, lo + t / 2, z, w, t, d, [0.8, 0.75, 0.7]);
  const cap = tint.map((v) => v * 0.82);
  for (let i = 0; i < 4; i++) k.beam(slot, C[i], R[i], 0.17, cap);
  if (rx || rz) k.beam(slot, R[0], R[2], 0.19, cap);
  return rise;
}
function parapetRoof(k, W, D, H, slot, tint, ph = 0.8) {
  k.poly('setts', [[-W / 2, H, -D / 2], [W / 2, H, -D / 2], [W / 2, H, D / 2], [-W / 2, H, D / 2]], [0, 1, 0], [0.8, 0.75, 0.68]);
  for (const s of [-1, 1]) { k.box(slot, 0, H + ph / 2, s * (D / 2 - 0.15), W, ph, 0.3, tint, 'u'); k.box(slot, s * (W / 2 - 0.15), H + ph / 2, 0, 0.3, ph, D, tint, 'u'); k.box('ashlar', 0, H + ph + 0.05, s * (D / 2 - 0.15), W + 0.15, 0.12, 0.45); k.box('ashlar', s * (W / 2 - 0.15), H + ph + 0.05, 0, 0.45, 0.12, D + 0.15); }
}

function railing(k, x0, x1, y, z, tint, side = 0) {
  const P = (u, yy) => (side ? [z, yy, u] : [u, yy, z]);
  k.beam('painted', P(x0, y + 0.95), P(x1, y + 0.95), 0.09, tint); k.beam('painted', P(x0, y + 0.12), P(x1, y + 0.12), 0.06, tint);
  const n = Math.max(2, Math.round(Math.abs(x1 - x0) / 0.24));
  for (let i = 0; i <= n; i++) { const u = x0 + ((x1 - x0) * i) / n; k.beam('painted', P(u, y + 0.1), P(u, y + 0.93), 0.035, tint); }
}

// ---- National styles ----
const PAL = {
  spanish: ['#f1e6cf', '#e8c98a', '#dba877', '#e9d7bd', '#cf8f6d', '#efe9dc', '#9fb6b8'],
  french: ['#efe4c8', '#d9c08c', '#c9d2c4', '#e6b9a0', '#f0ead9', '#a9bcc4'],
  english: ['#e9e4d6', '#cfd6cf', '#d9c9a8', '#b9c6cf', '#e0cdb8'],
  dutch: ['#e0a96a', '#c97f63', '#d9c06f', '#9db4a4', '#d8cbb4', '#b9c2cf'],
  mission: ['#f4efe2', '#eee3cc'], haven: ['#a5957d', '#8b7d68', '#9aa093', '#b59d7c'], native: ['#b79d6c'],
};
const SHUTTER = { spanish: ['#5c3a22', '#2f5a4a', '#6b4327'], french: ['#3f6b78', '#5d7f63', '#7c98a5'], english: ['#2c4437', '#3a4650', '#59302a'], dutch: ['#2f5b3c', '#7a2f28', '#2c4a63'], mission: ['#5c3a22'], haven: ['#5a4a38'], native: ['#5a4a38'] };

function styleOf(layout, b, rng, wealth, detail) {
  const st = layout.styleId, poor = wealth <= 1, rich = wealth >= 3;
  let wall = 'plaster';
  if (st === 'english') wall = b.house ? rng.pick(poor ? ['siding', 'planks', 'siding'] : ['siding', 'brick', 'brick_white', 'plaster']) : 'brick';
  else if (st === 'dutch') wall = rng.pick(['brick', 'plaster', 'plaster', 'brick_white']);
  else if (st === 'haven') wall = rng.pick(['planks', 'siding', 'plaster_patch', 'planks', 'rubble']);
  else wall = rng.pick(poor ? ['plaster_worn', 'plaster_patch', 'plaster_worn'] : rich ? ['plaster', 'plaster', 'plaster_worn'] : ['plaster', 'plaster_worn', 'plaster_patch']);
  if (layout.young && st !== 'haven') wall = st === 'english' || st === 'dutch' ? rng.pick(['planks', 'siding', 'planks']) : rng.pick(['plaster_patch', 'plaster_worn', 'planks']); // what could be cut or daubed on the spot
  const raw = wall === 'brick' || wall === 'planks' || wall === 'rubble';
  const isle = layout.portId === 'bermuda' && st === 'english'; if (isle) wall = 'plaster'; // cut limestone, limewashed pastel under a white roof that catches the rain
  let tint = isle ? lin(rng.pick(['#e9c9b4', '#ecdcae', '#c9d8d2', '#efe6d4', '#e3b9a6'])) : raw ? mixc(WHITE, lin('#d8b79a'), rng.float(0, 0.4)) : lin(rng.pick(PAL[st] || PAL.spanish));
  if (wall === 'siding') tint = mixc([1.7, 1.6, 1.5], lin('#ffffff'), 0.2).map((v, i) => v * lin(rng.pick(PAL.english))[i] * 1.2);
  // Patchy walls are mostly bare render: keep their limewash pale or they read as camouflage.
  if (wall === 'plaster_patch' || wall === 'plaster_worn') tint = mixc(tint, [0.86, 0.82, 0.74], wall === 'plaster_patch' ? 0.72 : 0.4);
  if (poor && !raw && !isle) tint = tint.map((v) => v * 0.82);
  const roof = isle ? 'plaster' : layout.young ? (st === 'english' || st === 'dutch' ? rng.pick(['shingle', 'thatch', 'shingle']) : rng.pick(['thatch', 'thatch', 'shingle'])) : { spanish: 'tile', mission: 'tile', french: rng.pick(['shingle', 'slate', 'tile']), english: rng.pick(['shingle', 'shingle', 'slate']), dutch: rng.pick(['tile', 'slate']), haven: rng.pick(['thatch', 'shingle', 'thatch']), native: 'thatch' }[st] || 'tile';
  return {
    wall, tint, roof, roofTint: WHITE.map((v) => v * rng.float(0.82, 1.12) * (isle ? 1.12 : 1)), detail,
    trim: lin(st === 'haven' ? '#7d6a50' : st === 'spanish' ? '#8a6a48' : '#f3eee0'), trimStone: st === 'haven' ? [0.7, 0.62, 0.52] : [1.05, 1.0, 0.92],
    wood: lin(rng.pick(SHUTTER[st] || SHUTTER.spanish)), shutter: lin(rng.pick(SHUTTER[st] || SHUTTER.spanish)),
    stone: 'ashlar', surround: st === 'haven' || wall === 'siding' ? 'timber' : 'ashlar', shutters: !(poor && rng.next() < 0.3), st, poor, rich, young: !!layout.young,
  };
}

const faces = (W, D) => ({
  front: { F: (u, y, o) => [u, y, D / 2 + o], n: [0, 0, 1], W }, back: { F: (u, y, o) => [-u, y, -D / 2 - o], n: [0, 0, -1], W },
  right: { F: (u, y, o) => [W / 2 + o, y, -u], n: [1, 0, 0], W: D }, left: { F: (u, y, o) => [-W / 2 - o, y, u], n: [-1, 0, 0], W: D },
});

function rows(W, storeys, sh, { door = null, spacing = 2.7, win = [1.0, 1.55], sill = 0.95, kind = 'win' } = {}) {
  const out = [], n = Math.max(1, Math.floor((W - 1.2) / spacing)), step = (W - 0.8) / n;
  for (let s = 0; s < storeys; s++) for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * step;
    if (s === 0 && door != null && i === door) { out.push({ x, y: 0.12, w: 1.25, h: 2.5, kind: 'door' }); continue; }
    out.push({ x, y: s * sh + sill, w: win[0], h: win[1], kind });
  }
  return out;
}

function house(k, b, W, D, S, rng, civic) {
  const sh = 3.25, storeys = clamp(Math.round(b.h / 3.1), 1, 3), H = storeys * sh + 0.25, st = S.st;
  const f = faces(W, D), n = Math.max(1, Math.floor((W - 1.2) / 2.7)), door = Math.floor(n / 2), step = (W - 0.8) / n, doorX = (door - (n - 1) / 2) * step;
  const front = rows(W, storeys, sh, { door });
  const gallery = S.detail && !b.fort && ((st === 'french' && (civic || rng.next() < 0.6)) || (st === 'spanish' && civic) || (st === 'english' && rng.next() < 0.22) || (st === 'haven' && rng.next() < 0.35));
  const balcony = S.detail && !gallery && storeys > 1 && (st === 'spanish' ? rng.next() < 0.75 : rng.next() < 0.2);
  // Upper openings behind a balcony or gallery become full-height French doors.
  if (gallery || balcony) for (const q of front) if (q.y > sh) { q.y = sh * Math.round((q.y - 0.95) / sh) + 0.12; q.h = 2.35; q.kind = 'tall'; }
  facade(k, f.front.F, f.front.n, W, H, S.wall, S.tint, front, S);
  facade(k, f.back.F, f.back.n, W, H, S.wall, S.tint, rows(W, storeys, sh, { spacing: 3.6 }), { ...S, detail: Math.min(1, S.detail) });
  for (const s of ['left', 'right']) facade(k, f[s].F, f[s].n, D, H, S.wall, S.tint, rows(D, storeys, sh, { spacing: 3.3 }), S);
  k.box(S.st === 'haven' ? 'rubble' : 'ashlar', 0, 0.14, 0, W + 0.22, 0.5, D + 0.22, [0.85, 0.8, 0.74], 'u');
  if (S.wall !== 'siding' && S.wall !== 'planks' && S.detail) {
    if (civic || S.rich) for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let y = 0.45, i = 0; y < H - 0.3; y += 0.46, i++) k.box('ashlar', sx * (W / 2 - (i % 2 ? 0.1 : 0.2)), y + 0.2, sz * (D / 2 - (i % 2 ? 0.2 : 0.1)), i % 2 ? 0.36 : 0.56, 0.42, i % 2 ? 0.56 : 0.36, S.trimStone);
    if (storeys > 1) k.box('ashlar', 0, sh + 0.02, 0, W + 0.16, 0.16, D + 0.16, S.trimStone);
  } else if (S.detail) for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('timber', sx * W / 2, H / 2, sz * D / 2, 0.22, H, 0.22, S.trim);
  if (S.detail && !S.poor) k.box(S.wall === 'siding' ? 'painted' : 'ashlar', 0, H - 0.12, 0, W + 0.3, 0.24, D + 0.3, S.trimStone);
  let rise = 0;
  const stepped = st === 'dutch' && b.roof !== 'flat';
  if (b.roof === 'flat') parapetRoof(k, W, D, H, S.wall, S.tint);
  else if (stepped) {
    rise = gableRoof(k, W, D, H, 1.05, S.roof, S.roofTint, 0.02, S.wall, S.tint, false);
    for (const q of [1, -1]) for (let s = 0, N = 5; s < N; s++) {
      const w = W * (1 - s / N) + 0.1, y0 = H + (rise + 0.5) * (s / N), h = (rise + 0.5) / N;
      k.box(S.wall, 0, y0 + h / 2, q * (D / 2 + 0.0), w, h, 0.42, S.tint, 'u'); k.box('ashlar', 0, y0 + h, q * (D / 2), w + 0.14, 0.12, 0.56, S.trimStone);
    }
  } else if (b.roof === 'hip' || st === 'french' || (st === 'haven' && S.roof === 'thatch')) rise = hipRoof(k, W, D, H, S.roof === 'thatch' ? 1.0 : st === 'french' ? 0.85 : 0.52, S.roof, S.roofTint, S.roof === 'thatch' ? 0.8 : 0.55);
  else rise = gableRoof(k, W, D, H, S.roof === 'thatch' ? 1.0 : st === 'spanish' || st === 'mission' ? 0.46 : 0.8, S.roof, S.roofTint, 0.5, S.wall, S.tint, W >= D);
  if (S.detail && st === 'french' && rise > 2 && W > 8) for (const s of [-1, 1]) { // dormers
    const x = s * W * 0.22, z = D / 2 - 0.9, y = H + 0.35;
    k.box('painted', x, y + 0.75, z, 1.3, 1.5, 1.5, S.tint, 'u'); k.poly('glass', [[x - 0.4, y + 0.3, z + 0.76], [x + 0.4, y + 0.3, z + 0.76], [x + 0.4, y + 1.25, z + 0.76], [x - 0.4, y + 1.25, z + 0.76]], [0, 0, 1]);
    for (const q of [-1, 1]) k.poly(S.roof, [[x, y + 2.05, z + 0.95], [x, y + 2.05, z - 1.4], [x + q * 0.85, y + 1.4, z - 1.4], [x + q * 0.85, y + 1.4, z + 0.95]], [q, 1, 0], S.roofTint);
  }
  if (gallery) {
    const G = 2.3, zf = D / 2 + G, posts = Math.max(3, Math.round(W / 2.7)), arcade = st === 'spanish';
    for (let s = 0; s < storeys; s++) {
      const y = s * sh + (s ? 0.05 : 0);
      if (s) { k.box('pier', 0, y, D / 2 + G / 2, W + 0.2, 0.16, G + 0.1); railing(k, -W / 2, W / 2, y + 0.08, zf - 0.1, S.trim); for (const q of [-1, 1]) railing(k, D / 2 + 0.1, zf - 0.1, y + 0.08, q * (W / 2 - 0.05), S.trim, 1); }
      for (let i = 0; i <= posts; i++) {
        const x = -W / 2 + 0.12 + ((W - 0.24) * i) / posts;
        if (arcade && s === 0) {
          k.box('ashlar', x, sh / 2, zf - 0.2, 0.46, sh, 0.46);
          if (i < posts) { // segmental arches
            const x1 = -W / 2 + 0.12 + ((W - 0.24) * (i + 1)) / posts, a0 = x + 0.23, a1 = x1 - 0.23, N = 8, r = (a1 - a0) / 2, cy = sh - 0.35 - r * 0.8;
            for (let q = 0; q < N; q++) { const t0 = q / N, t1 = (q + 1) / N, u0 = a0 + (a1 - a0) * t0, u1 = a0 + (a1 - a0) * t1, h0 = cy + r * 0.8 * Math.sqrt(1 - (2 * t0 - 1) ** 2), h1 = cy + r * 0.8 * Math.sqrt(1 - (2 * t1 - 1) ** 2);
              for (const zz of [0.03, -0.43]) k.poly('plaster', [[u0, h0, zf + zz], [u1, h1, zf + zz], [u1, sh, zf + zz], [u0, sh, zf + zz]], [0, 0, zz > 0 ? 1 : -1], S.tint);
              k.poly('plaster', [[u0, h0, zf + 0.03], [u1, h1, zf + 0.03], [u1, h1, zf - 0.43], [u0, h0, zf - 0.43]], [0, -1, 0], S.tint.map((v) => v * 0.7)); }
          }
        } else { const tall = s === storeys - 1 ? sh - 0.42 : sh; k.box('painted', x, y + tall / 2, zf - 0.1, 0.15, tall, 0.15, S.trim); }
      }
    }
    // The roof comes out from under the eaves, never above them, and has boards along its edges.
    const y = storeys * sh, top = y + 0.12, low = y - 0.5, x = W / 2 + 0.3, edge = zf + 0.35; k.box('painted', 0, y - 0.48, zf - 0.1, W + 0.3, 0.2, 0.2, S.trim);
    k.poly(S.roof, [[-x, low, edge], [x, low, edge], [x, top, D / 2], [-x, top, D / 2]], [0, 1, 0.24], S.roofTint);
    k.poly('timber', [[-x, low - 0.1, edge], [x, low - 0.1, edge], [x, top - 0.1, D / 2], [-x, top - 0.1, D / 2]], [0, -1, -0.24], [0.5, 0.45, 0.4]);
    k.box('painted', 0, low - 0.05, edge, W + 0.66, 0.16, 0.05, S.trim); for (const q of [-1, 1]) k.beam('painted', [q * x, low - 0.05, edge], [q * x, top - 0.05, D / 2], 0.13, S.trim);
  } else if (balcony) {
    const bw = Math.min(W - 0.6, 5.4), z = D / 2, y = sh + 0.02;
    k.box('timber', 0, y, z + 0.55, bw, 0.14, 1.1, S.wood.map((v) => v * 2 + 0.05)); railing(k, -bw / 2, bw / 2, y + 0.07, z + 1.05, S.wood); for (const q of [-1, 1]) railing(k, z, z + 1.05, y + 0.07, q * (bw / 2 - 0.04), S.wood, 1);
    for (let x = -bw / 2 + 0.3; x <= bw / 2; x += (bw - 0.6) / 3) k.beam('timber', [x, y - 0.75, z], [x, y - 0.08, z + 0.95], 0.13, [0.6, 0.5, 0.42]);
    if (rng.next() < 0.7) { for (const q of [-1, 1]) k.box('painted', q * (bw / 2 - 0.05), y + 1.35, z + 1.03, 0.1, 2.6, 0.1, S.wood); k.poly(S.roof, [[-bw / 2 - 0.2, y + 2.6, z + 1.35], [bw / 2 + 0.2, y + 2.6, z + 1.35], [bw / 2 + 0.2, y + 3.0, z], [-bw / 2 - 0.2, y + 3.0, z]], [0, 1, 0.3], S.roofTint); k.poly('timber', [[-bw / 2 - 0.2, y + 2.52, z + 1.35], [bw / 2 + 0.2, y + 2.52, z + 1.35], [bw / 2 + 0.2, y + 2.92, z], [-bw / 2 - 0.2, y + 2.92, z]], [0, -1, 0], [0.5, 0.45, 0.4]); }
  } else if (S.detail && b.awning && rng.next() < 0.8) {
    const c = lin(rng.pick(['#a8452f', '#34506a', '#c9a24b', '#5b6e45'])), z = D / 2, y = 2.95, w = 3.0;
    for (let i = 0; i < 8; i++) { const a = doorX - w / 2 + (w * i) / 8, e = a + w / 8, t = i % 2 ? [0.85, 0.8, 0.68] : c; k.poly('cloth', [[a, y, z], [e, y, z], [e, y - 0.55, z + 1.7], [a, y - 0.55, z + 1.7]], [0, 1, 0.3], t); k.poly('cloth', [[a, y - 0.55, z + 1.7], [e, y - 0.55, z + 1.7], [(a + e) / 2, y - 0.85, z + 1.7]], [0, 0, 1], t); }
    for (const s of [-1, 1]) k.beam('timber', [doorX + s * w / 2, 0, z + 1.65], [doorX + s * w / 2, y - 0.55, z + 1.65], 0.08);
  }
  if (S.detail && b.roof !== 'flat' && b.chimney && st !== 'spanish') { const x = W * 0.3, y = H + rise * 0.55; k.box(S.wall === 'brick' ? 'brick' : 'rubble', x, y + 0.6, -D * 0.12, 0.8, 2.6, 0.8); k.box('ashlar', x, y + 1.95, -D * 0.12, 1.0, 0.16, 1.0); const z = -D * 0.12; b.stack = { x: k.x + x * k.c + z * k.s, y: k.y + y + 2.1, z: k.z - x * k.s + z * k.c }; }
  return { H, rise, doorX, front: gallery ? D / 2 + 2.3 : D / 2 };
}

/** The first church of a settlement: one timbered room, and a bell hung over the door. */
function chapel(k, W, D, S) {
  const H = 4.4, f = faces(W, D);
  facade(k, f.front.F, f.front.n, W, H, S.wall, S.tint, [{ x: 0, y: 0.12, w: 1.6, h: 2.7, kind: 'door' }], S); facade(k, f.back.F, f.back.n, W, H, S.wall, S.tint, [], S);
  for (const s of ['left', 'right']) facade(k, f[s].F, f[s].n, D, H, S.wall, S.tint, rows(D, 1, 3, { spacing: 3.4, win: [0.8, 1.7], sill: 1.4 }), S);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('timber', sx * W / 2, H / 2, sz * D / 2, 0.24, H, 0.24, S.trim);
  k.box('ashlar', 0, 0.1, 0, W + 0.3, 0.4, D + 0.3, [0.85, 0.8, 0.74], 'u');
  const top = H + gableRoof(k, W, D, H, 0.95, S.roof, S.roofTint, 0.3, S.wall, S.tint, false), z = D / 2 - 0.9;
  for (const s of [-1, 1]) k.beam('timber', [s * 0.55, top - 0.7, z], [s * 0.55, top + 1.5, z], 0.14, [1.1, 0.95, 0.8]);
  k.beam('timber', [-0.75, top + 1.4, z], [0.75, top + 1.4, z], 0.14, [1.1, 0.95, 0.8]); k.cyl('iron', 0, top + 0.75, z, 0.3, 0.12, 0.5, 10);
  for (const s of [-1, 1]) k.poly('shingle', [[s * 0.95, top + 1.45, z - 0.6], [s * 0.95, top + 1.45, z + 0.6], [0, top + 2.05, z + 0.6], [0, top + 2.05, z - 0.6]], [s * 0.5, 0.8, 0], S.roofTint);
  k.box('timber', 0, top + 2.6, z, 0.09, 1.2, 0.09); k.box('timber', 0, top + 2.75, z, 0.6, 0.09, 0.09);
}

function church(k, W, D, S, mission) {
  if (S.young && !mission) return chapel(k, W, D, S);
  const H = 7.6, f = faces(W, D), win = (len) => rows(len, 1, 3, { spacing: 3.6, win: [0.9, 2.9], sill: 2.6, kind: 'tall' });
  const door = [{ x: 0, y: 0.12, w: 2.3, h: 3.8, kind: 'door' }];
  facade(k, f.front.F, f.front.n, W, H, S.wall, S.tint, door, S); facade(k, f.back.F, f.back.n, W, H, S.wall, S.tint, [], S);
  for (const s of ['left', 'right']) { facade(k, f[s].F, f[s].n, D, H, S.wall, S.tint, win(D), S); if (S.detail) for (let i = 0; i <= 4; i++) { const z = -D / 2 + 0.6 + ((D - 1.2) * i) / 4, x = (s === 'left' ? -1 : 1) * (W / 2 + 0.35); k.box(S.wall, x, 2.6, z, 0.8, 5.2, 0.7, S.tint); k.box('ashlar', x, 5.25, z, 0.95, 0.16, 0.85); } }
  k.box('ashlar', 0, 0.15, 0, W + 0.4, 0.5, D + 0.4, [0.85, 0.8, 0.74], 'u');
  const rise = gableRoof(k, W, D, H, S.st === 'spanish' || mission ? 0.62 : 0.95, S.roof === 'thatch' ? 'shingle' : S.roof, S.roofTint, 0.25, S.wall, S.tint, false);
  if (mission) { // espadaña: a bell gable rising over the front
    const z = D / 2 + 0.05;
    for (const [w, y, h] of [[W + 0.5, H, 1.3], [W * 0.72, H + 1.3, 2.0], [W * 0.42, H + 3.3, 1.5]]) { k.box(S.wall, 0, y + h / 2, z, w, h, 0.7, S.tint); k.box('ashlar', 0, y + h + 0.06, z, w + 0.2, 0.14, 0.9); }
    for (const x of [-1.5, 1.5]) { k.poly('glass', [[x - 0.5, H + 1.6, z + 0.36], [x + 0.5, H + 1.6, z + 0.36], [x + 0.5, H + 3.0, z + 0.36], [x - 0.5, H + 3.0, z + 0.36]], [0, 0, 1]); k.cyl('iron', x, H + 1.9, z + 0.42, 0.36, 0.14, 0.6, 9); }
    k.box('timber', 0, H + 5.6, z, 0.14, 1.6, 0.14); k.box('timber', 0, H + 5.8, z, 0.8, 0.14, 0.14);
    return;
  }
  // Bell tower beside the front.
  const T = W * 0.42, tx = W / 2 + T / 2 - 0.4, tz = D / 2 - T / 2 + 0.3, th = 13, sav = [k.x, k.z];
  k.x += tx * k.c + tz * k.s; k.z += -tx * k.s + tz * k.c;
  const g = faces(T, T);
  for (const s of ['front', 'back', 'left', 'right']) {
    const slab = facade(k, g[s].F, g[s].n, T, th, S.wall, S.tint, [{ x: 0, y: 9.3, w: T * 0.42, h: 2.5, kind: 'gate' }, { x: 0, y: 4.6, w: 0.7, h: 1.5, kind: 'win' }], { ...S, shutters: false });
    slab('ashlar', 0, 8.5, 0.16, T + 0.32, 0.26, 0.16, S.trimStone); slab('ashlar', 0, th - 0.1, 0.24, T + 0.48, 0.34, 0.24, S.trimStone);
  }
  k.cyl('iron', 0, 9.9, 0, 0.62, 0.22, 1.0, 10);
  if (S.st === 'spanish') { k.cyl('ashlar', 0, th, 0, T * 0.42, T * 0.42, 0.9, 12); for (let i = 0; i < 5; i++) { const a = i / 5 * 1.45, b = (i + 1) / 5 * 1.45, r = T * 0.42; k.cyl('tile', 0, th + 0.9 + Math.sin(a) * r, 0, Math.cos(a) * r, Math.cos(b) * r, (Math.sin(b) - Math.sin(a)) * r, 14, WHITE, false); } }
  else hipRoof(k, T, T, th, 2.6, S.roof === 'thatch' ? 'shingle' : S.roof, S.roofTint, 0.2);
  const cy = th + (S.st === 'spanish' ? 0.9 + T * 0.42 : (T / 2 + 0.2) * 2.6); k.box('iron', 0, cy + 0.8, 0, 0.1, 1.7, 0.1); k.box('iron', 0, cy + 1.0, 0, 0.8, 0.1, 0.1);
  [k.x, k.z] = sav;
}

function fort(k, W, D, S, guns, breach = 0, side = -1) {
  const H = 6.4, logs = S.young, bat = logs ? 0 : 0.9, slot = logs ? 'planks' : S.st === 'spanish' ? 'coral' : 'ashlar', trim = logs ? 'timber' : 'ashlar', t = logs ? [0.8, 0.7, 0.58] : [0.95, 0.9, 0.82], a = W / 2, b = D / 2;
  // Breached between the gate and one turret, on the side where it will be seen.
  const x0 = side < 0 ? 1.6 - a : 3.4, x1 = side < 0 ? -3.4 : a - 1.6, foot = breach > 1 ? 1.6 : 3.6, holed = (x, e = 0) => breach && x > x0 - e && x < x1 + e, mul3 = (c, m) => c.map((v) => v * m);
  const ring = [[-a, b], [a, b], [a, -b], [-a, -b]], nn = [[0, 0.1, 1], [1, 0.1, 0], [0, 0.1, -1], [-1, 0.1, 0]];
  for (let i = 0; i < 4; i++) {
    const p = ring[i], q = ring[(i + 1) % 4], B = (v) => [v[0] + Math.sign(v[0]) * bat, 0, v[1] + Math.sign(v[1]) * bat], T = (v) => [v[0], H, v[1]];
    if (i || !breach) k.poly(slot, [B(p), B(q), T(q), T(p)], nn[i], t, { ao: [0.7, 0.7, 1, 1] });
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / len, uz = (q[1] - p[1]) / len, n = Math.floor(len / 2.6);
    for (let m = 0; m < n; m++) { const u = (len * (m + 0.5)) / n, x = p[0] + ux * u - nn[i][0] * 0.45, z = p[1] + uz * u - nn[i][2] * 0.45; if (logs || (!i && holed(x, 0.8))) continue; k.box(slot, x, H + 0.65, z, ux ? 1.6 : 0.9, 1.3, uz ? 1.6 : 0.9, t, 'u'); }
    if (logs) { // a palisade: trunks set side by side, each cut to a point
      const m = Math.floor(len / 0.46); for (let e = 0; e <= m; e++) { const u = len * e / m, x = p[0] + ux * u + nn[i][0] * 0.2, z = p[1] + uz * u + nn[i][2] * 0.2, g = 0.8 + ((e * 7 + i * 3) % 9) * 0.05, c = [1.5 * g, 1.3 * g, 1.05 * g]; if (!i && (holed(x, 0.2) || Math.abs(x) < 2.6)) continue; const y = H + 0.75 + ((e * 5) % 7) * 0.05; k.cyl('timber', x, 0, z, 0.24, 0.22, y, 6, c); k.cyl('timber', x, y, z, 0.22, 0.02, 0.45, 6, c); }
      k.cyl('timber', p[0], 0, p[1], 0.9, 0.85, H + 0.4, 8, [1.1, 0.95, 0.78]); for (const [dx, dz] of [[-0.8, -0.8], [0.8, -0.8], [0.8, 0.8], [-0.8, 0.8]]) k.beam('timber', [p[0] + dx, H + 0.3, p[1] + dz], [p[0] + dx, H + 2.4, p[1] + dz], 0.14, [1.1, 0.95, 0.8]); k.cyl('thatch', p[0], H + 2.3, p[1], 1.6, 0.05, 1.2, 8);
      continue;
    }
    if (i || !breach) k.beam('ashlar', [p[0], H - 0.25, p[1]], [q[0], H - 0.25, q[1]], 0.34);
    k.cyl('ashlar', p[0], H - 1.4, p[1], 0.35, 1.05, 1.4, 10, t, false); k.cyl('plaster', p[0], H, p[1], 1.0, 1.0, 2.4, 10, [0.9, 0.86, 0.78]); for (let d = 0; d < 4; d++) { const c = d / 4 * 1.5, e = (d + 1) / 4 * 1.5; k.cyl('ashlar', p[0], H + 2.4 + Math.sin(c) * 1.1, p[1], Math.cos(c) * 1.15, Math.cos(e) * 1.15, (Math.sin(e) - Math.sin(c)) * 1.1, 10, t, false); }
  }
  const deck = logs ? 'planks' : 'setts'; if (!breach) k.poly(deck, [[-a, H, -b], [a, H, -b], [a, H, b], [-a, H, b]], [0, 1, 0]);
  else { // the curtain, battered down to `foot` and spilling its rubble core
    k.poly(deck, [[-a, H, -b], [a, H, -b], [a, H, b - 4], [-a, H, b - 4]], [0, 1, 0]); const N = 9, xs = [-a, x0], core = logs ? 'plaster_patch' : 'rubble', dark = logs ? [0.15, 0.1, 0.065] : [0.5, 0.46, 0.42], r = new RNG('breach', slot); // a palisade is backed with rammed earth
    for (let i = 1; i < N; i++) xs.push(x0 + (x1 - x0) * i / N); xs.push(x1, a);
    const hs = xs.map((x, i) => (i < 2 || i > xs.length - 3 ? H : foot + (H - foot) * Math.abs((i - 1) / N * 2 - 1) ** 1.6 * r.float(0.7, 1) + r.float(0, 0.5)));
    for (let i = 0; i < xs.length - 1; i++) {
      const u = xs[i], v = xs[i + 1], h = hs[i], g = hs[i + 1], out = (y) => b + bat * (1 - y / H), hole = i > 0 && i < xs.length - 2;
      k.poly(slot, [[u - (i ? 0 : bat), 0, out(0)], [v + (hole || !i ? 0 : bat), 0, out(0)], [v, g, out(g)], [u, h, out(h)]], nn[0], hole ? mul3(t, 0.72) : t, { ao: [0.7, 0.7, 1, 1] });
      k.poly(hole ? core : deck, [[u, h, out(h)], [v, g, out(g)], [v, H, b - 4], [u, H, b - 4]], [0, 1, hole ? 0.6 : 0], hole ? dark : t);
    }
    for (const [e, i] of [[x0, 1], [x1, xs.length - 2]]) k.poly(core, [[e, 0, b], [e, H, b], [e, H, b - 4], [e, 0, b - 4]], [e === x0 ? 1 : -1, 0, 0], dark);
    const n = breach > 1 ? 60 : 22, c = (x0 + x1) / 2, w = (x1 - x0) / 2; // the slope of fallen stone
    if (logs) {
      for (let x = x0 + 0.2; x < x1; x += 0.46) { // stakes snapped off where the shot came through, and splintered
        const u = (x - x0) / (x1 - x0) * N, m = Math.min(N - 1, Math.floor(u)), h = Math.max(0.5, hs[m + 1] + (hs[m + 2] - hs[m + 1]) * (u - m) + r.float(-0.5, 0.45)), g = r.float(0.8, 1.2), tone = [1.5 * g, 1.3 * g, 1.05 * g];
        k.cyl('timber', x, 0, b + 0.2, 0.24, 0.22, h, 6, tone); for (let q = 0; q < 3; q++) k.cyl('timber', x + r.float(-0.12, 0.12), h - 0.1, b + 0.2 + r.float(-0.1, 0.1), 0.07, 0.01, r.float(0.25, 0.7), 4, [2.6, 2.2, 1.6]);
      }
      for (let i = 0; i < (breach > 1 ? 16 : 7); i++) { // and the pieces, lying as they fell
        const x = c + r.float(-1, 1) * w * 1.1, z = b + 1 + r.next() * (breach > 1 ? 5 : 2.6), a0 = r.float(0, 3.14), l = r.float(0.7, 2), dy = r.float(0, breach > 1 ? 0.5 : 0.2), g = r.float(0.8, 1.2), y = 0.2 + (breach > 1 ? Math.max(0, 1.7 * (1 - (z - b) / 5.2)) : 0);
        k.beam('timber', [x - Math.cos(a0) * l, y, z - Math.sin(a0) * l * 0.6], [x + Math.cos(a0) * l, y + dy, z + Math.sin(a0) * l * 0.6], 0.36, [1.5 * g, 1.3 * g, 1.05 * g]);
      }
    } else for (let i = 0; i < n; i++) { const d = r.next() ** 1.5, x = c + r.float(-1, 1) * w * (0.7 + d * 0.6), z = b + 0.5 + d * (breach > 1 ? 5.5 : 3.2), s = r.float(0.3, 0.95) * (1.15 - d * 0.5), y = (1 - d) * (breach > 1 ? 1.9 : 0.7); k.cyl(r.next() < 0.6 ? 'rubble' : slot, x, y - s * 0.55, z, s, s * r.float(0.5, 0.8), s * 1.2, 5 + (i % 3), mul3(t, r.float(0.5, 0.85))); }
    if (breach > 1) { k.poly(core, [[x0 - 0.5, 0.02, b + 5.2], [x1 + 0.5, 0.02, b + 5.2], [x1 - 0.8, 1.9, b + 0.3], [x0 + 0.8, 1.9, b + 0.3]], [0, 1, 0.5], dark); }
  }
  k.box(slot, 0, 2.3, b + 0.55, 5.2, 4.6, 1.2, t); k.box('planks', 0, 1.7, b + 1.17, 3.0, 3.4, 0.08); k.box(trim, 0, 3.6, b + 1.2, 3.9, 0.4, 0.3);
  for (const x of [-0.9, 0, 0.9]) k.box('iron', x, 1.7, b + 1.23, 0.08, 3.3, 0.05); k.box('iron', 0, 2.6, b + 1.23, 2.9, 0.1, 0.05); k.box('iron', 0, 0.9, b + 1.23, 2.9, 0.1, 0.05);
  const up = breach > 1 ? 0.55 : 1; k.box('plaster_worn', -a * 0.3, H + 1.6 * up, -b * 0.35, W * 0.4, 3.2 * up, D * 0.32, [0.8, 0.74, 0.64], 'u'); k.x += 0; // barrack block
  if (breach < 2) k.box(logs ? 'thatch' : 'tile', -a * 0.3, H + 3.3, -b * 0.35, W * 0.43, 0.25, D * 0.37);
  for (let i = 0; i < guns; i++) { const x = -a + 2.6 + (i * (W - 5)) / Math.max(1, guns - 1); if (!holed(x, 0.6)) cannon(k, x, H, b - 1.3); }
}
export function cannon(k, x, y, z, dir = 1) {
  k.box('timber', x, y + 0.32, z - 0.2 * dir, 0.75, 0.42, 1.5, [0.6, 0.35, 0.26]); for (const s of [-1, 1]) for (const q of [-0.55, 0.45]) k.box('timber', x + s * 0.42, y + 0.17, z + (q - 0.1) * dir, 0.14, 0.34, 0.34, [0.45, 0.4, 0.36]);
  k.beam('iron', [x, y + 0.72, z - 1.0 * dir], [x, y + 0.84, z + 1.35 * dir], 0.32); k.beam('iron', [x, y + 0.72, z - 1.05 * dir], [x, y + 0.745, z - 0.4 * dir], 0.42); k.beam('iron', [x, y + 0.825, z + 1.2 * dir], [x, y + 0.845, z + 1.42 * dir], 0.4);
}

// Taíno/Kalinago bohío: timber posts, woven walls and a great thatch.
function bohio(k, W, D, S, H = 2.5) {
  const a = W / 2 - 0.7, b = D / 2 - 0.7, N = 14, P = (i, e = 0) => { const t = (i / N) * 6.28319; return [Math.cos(t) * (a + e), Math.sin(t) * (b + e)]; };
  const door = Math.round(N / 4);
  for (let i = 0; i < N; i++) {
    const p = P(i), q = P(i + 1), m = P(i + 0.5);
    k.cyl('timber', p[0], 0, p[1], 0.12, 0.1, H, 6, [0.75, 0.65, 0.5]);
    if (i !== door && i !== door - 1) k.poly('thatch', [[p[0], 0, p[1]], [q[0], 0, q[1]], [q[0], H - 0.35, q[1]], [p[0], H - 0.35, p[1]]], [m[0], 0, m[1]], [0.78, 0.66, 0.46], { ao: [0.6, 0.6, 1, 1] });
    const rh = Math.min(a, b) * 1.25, e = P(i, 1.0), g = P(i + 1, 1.0), r0 = [e[0] * 0.5, H + rh * 0.52, e[1] * 0.5], r1 = [g[0] * 0.5, H + rh * 0.52, g[1] * 0.5], top = [0, H + rh, 0];
    k.poly('thatch', [[e[0], H - 0.5, e[1]], [g[0], H - 0.5, g[1]], r1, r0], [m[0], a, m[1]], WHITE, { ao: [0.75, 0.75, 1, 1] }); k.poly('thatch', [r0, r1, top], [m[0], a, m[1]], [1.05, 1.02, 0.95]);
    k.poly('thatch', [[e[0], H - 0.52, e[1]], [g[0], H - 0.52, g[1]], top], [-m[0], -a, -m[1]], [0.3, 0.26, 0.2]);
  }
}

export function buildArchitecture(scene, layout, parent, o) { return finish(architectureSteps(scene, layout, parent, o)); }
export function* architectureSteps(scene, layout, parent, { wealth = 2, defense = 2, detail = 2, stalls = 4, breach = 0 } = {}) {
  const k = new Kit(), signs = [], lamps = [], forts = [];
  for (const b of layout.buildings) {
    yield; const rng = new RNG(`${layout.portId}:${b.id}`, 'arch'), q = b.face || 0, W = q % 2 ? b.d : b.w, D = q % 2 ? b.w : b.d;
    if (b.open) { if (detail) marketStalls(k.place(b.x, TOWN_Y, b.z), rng, stalls, wealth, lamps); continue; }
    k.place(b.x, TOWN_Y, b.z, q);
    const S = styleOf(layout, b, rng, wealth, detail);
    const world = (x, y, z) => ({ x: b.x + x * k.c + z * k.s, y: TOWN_Y + y, z: b.z - x * k.s + z * k.c, ry: q * Math.PI / 2 });
    if (b.kind === 'native' || (layout.isVillage && b.house)) { bohio(k, W, D, S, b.type === 'chief' ? 3.1 : 2.4); continue; }
    if (b.fort) { // on its own, so that it can be knocked about
      const open = (s) => { let n = 0; for (const z of [3, 8, 13, 18]) for (const x of [0.25, 0.4]) { const p = world(s * W * x, 0, D / 2 + z); if (!layout.buildings.some((o) => o !== b && !o.open && Math.abs(o.x - p.x) < o.w / 2 + 0.5 && Math.abs(o.z - p.z) < o.d / 2 + 0.5)) n++; } return n; }, side = open(1) >= open(-1) ? 1 : -1;
      const stand = { side, meshes: [], breach: -1, set(level) { if (level === this.breach) return this.meshes; this.breach = level; for (const m of this.meshes) m.dispose(false, false); const own = new Kit(); own.place(b.x, TOWN_Y, b.z, q); fort(own, W, D, S, clamp(defense + 1, 2, 6), level, side); return (this.meshes = own.build(scene, parent, `fort_${layout.portId}`)); } };
      b.breachSide = side;
      stand.set(breach); forts.push(stand); b.top = 6.4; continue;
    }
    if (b.type === 'church') { church(k, W, D, S, b.kind === 'mission'); continue; }
    if (b.bars) {
      const H = 5.6, f = faces(W, D); S.wall = 'rubble'; S.tint = [0.85, 0.8, 0.74]; S.shutters = false;
      for (const s of Object.keys(f)) facade(k, f[s].F, f[s].n, f[s].W, H, S.wall, S.tint, rows(f[s].W, 1, 3, { kind: 'bars', win: [0.9, 0.8], sill: 3.2, door: s === 'front' ? 1 : null }), S);
      parapetRoof(k, W, D, H, 'rubble', S.tint, 0.9); lamps.push(world(1.6, 3, D / 2 + 0.4)); continue;
    }
    const r = house(k, b, W, D, S, rng, !b.house);
    if (b.sign) signs.push({ ...world(r.doorX + 1.7, 2.9, r.front + 0.75), label: b.label, type: b.type });
    if (b.type === 'shipwright' && detail) { // timber stack and a hull in frame on the slip
      for (let i = 0; i < 7; i++) k.box('pier', -W / 2 - 2.4 + (i % 3) * 0.42, 0.18 + Math.floor(i / 3) * 0.3, 0.5, 0.36, 0.28, 5.4, [0.95, 0.85, 0.7]);
    }
    if (b.grand) b.flag = world(0, r.H + r.rise, 0);
    lamps.push(world(r.doorX + 1.05, 2.7, r.front + 0.2));
  }
  return { meshes: [...(yield* k.buildSteps(scene, parent, `arch_${layout.portId}`)), ...forts.flatMap((f) => f.meshes)], signs, lamps, forts };
}

function marketStalls(k, rng, count, wealth, lamps) {
  const n = clamp(count, 1, 7), cols = ['#a8452f', '#34506a', '#c9a24b', '#5b6e45', '#7b3b52'].map(lin), goods = ['#c4702a', '#d9b13a', '#6f8f35', '#a3342b', '#7a4a7d', '#caa36a'].map(lin);
  for (let i = 0; i < n; i++) {
    const x = ((i % 4) - 1.5) * 5.1, z = i < 4 ? (i % 2 ? 1.6 : -2.4) : 6.2, c = cols[(i + Math.floor(rng.next() * 5)) % 5], w = 3.8, d = 2.3, H = 2.55;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.beam('timber', [x + sx * w / 2, 0, z + sz * d / 2], [x + sx * w / 2, H + (sz < 0 ? 0.35 : 0), z + sz * d / 2], 0.1, [1.7, 1.55, 1.3]);
    k.box('pier', x, 0.88, z + 0.2, w, 0.09, 1.5, [3.1, 2.5, 1.85]); k.box('pier', x, 0.45, z + 0.9, w, 0.85, 0.06, [2.1, 1.7, 1.3]); // scrubbed pale by use
    for (let s = 0; s < 10; s++) { // striped, sagging canvas
      const a = x - w / 2 - 0.25 + ((w + 0.5) * s) / 10, e = a + (w + 0.5) / 10, sag = (u) => -0.16 * Math.sin(((u - x) / (w + 0.5) + 0.5) * Math.PI), t = s % 2 ? [0.8, 0.74, 0.6] : c;
      k.poly('cloth', [[a, H + 0.4 + sag(a), z - d / 2 - 0.2], [e, H + 0.4 + sag(e), z - d / 2 - 0.2], [e, H - 0.12 + sag(e), z + d / 2 + 0.5], [a, H - 0.12 + sag(a), z + d / 2 + 0.5]], [0, 1, 0.2], t);
      k.poly('cloth', [[a, H - 0.12 + sag(a), z + d / 2 + 0.5], [e, H - 0.12 + sag(e), z + d / 2 + 0.5], [(a + e) / 2, H - 0.42 + sag(a), z + d / 2 + 0.52]], [0, 0, 1], t);
    }
    for (let b = 0; b < 2; b++) { const bx = x + (b ? 1.3 : -1.4), bz = z - 0.8; k.cyl('cloth', bx, 0, bz, 0.34, 0.24, 0.62, 8, lin('#b39a6c')); k.cyl('cloth', bx, 0.62, bz, 0.12, 0.2, 0.14, 7, lin('#a08a5e')); }
    if (i % 2 === 0) lamps.push({ x: k.x + x + w / 2, y: TOWN_Y + H - 0.35, z: k.z + z + d / 2 + 0.2, ry: 0 }); // hung on the outside of the post
  }
}

// One deck board cut from one scanned plank, grain along its length (x).
export function board(k, cx, y, cz, w, t, d, c, rng) {
  const n = rng.int(0, 4), u0 = n * 0.2 + 0.012, u1 = n * 0.2 + 0.188, v0 = rng.next(), v1 = v0 + w / 2.6, a = cx - w / 2, b = cx + w / 2, e = cz - d / 2, f = cz + d / 2;
  k.poly('pier', [[a, y, e], [b, y, e], [b, y, f], [a, y, f]], [0, 1, 0], c, { uv: [[u0, v0], [u0, v1], [u1, v1], [u1, v0]] });
  const dim = c.map((q) => q * 0.6);
  for (const s of [-1, 1]) { const z = s < 0 ? e : f, x = s < 0 ? a : b; k.poly('pier', [[a, y - t, z], [b, y - t, z], [b, y, z], [a, y, z]], [0, 0, s], dim, { uv: [[u0, v0], [u0, v1], [u0 + 0.04, v1], [u0 + 0.04, v0]] }); k.poly('pier', [[x, y - t, e], [x, y - t, f], [x, y, f], [x, y, e]], [s, 0, 0], dim, { uv: [[u0, 0], [u1, 0], [u1, 0.03], [u0, 0.03]] }); }
}
