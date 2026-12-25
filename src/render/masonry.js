// Stone laid by hand, for the lost cities. A wall is cut into courses, every
// stone in it is its own piece with worn shoulders and a dark joint about it,
// and the face it shows is taken from a different part of its texture, so no
// pattern runs on across a joint and nothing stretches. What grows on it is
// told by the mason: every corner carries how much damp it gets, and the
// shader breaks that up into moss, algae and flaking paint.
import { Mesh, VertexData, VertexBuffer, PBRMaterial, Texture, Color3, MaterialPluginBase } from '@babylonjs/core';
import { finish } from '../core/steps.js';
import { Kit } from './architecture.js';

const TILE = 2, mats = new Map(); // metres to one repeat of a plain stone
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); }, mul = (c, k) => c.map((v) => v * k);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

// Every corner carries `ruinDamp`: 0 to 1 is damp, and 2 more says the stone was painted.
class Overgrown extends MaterialPluginBase {
  constructor(m, look) { super(m, 'GaOvergrown', 150, { GAOVERGROWN: false }, true, true); this.look = look; }
  getClassName() { return 'Overgrown'; }
  prepareDefines(d) { d.GAOVERGROWN = true; }
  getAttributes(a) { a.push('ruinDamp'); }
  getUniforms() { return { ubo: [{ name: 'goMoss', size: 4, type: 'vec4' }, { name: 'goPaint', size: 4, type: 'vec4' }, { name: 'goStone', size: 4, type: 'vec4' }], fragment: 'uniform vec4 goMoss; uniform vec4 goPaint; uniform vec4 goStone;' }; }
  bindForSubMesh(ubo) { const { moss, streak, paint, keep, lum, lichen } = this.look; ubo.updateFloat4('goMoss', ...moss, streak); ubo.updateFloat4('goPaint', ...paint, keep); ubo.updateFloat4('goStone', lum, lichen, 0, 0); }
  getCustomCode(type) {
    return type === 'vertex' ? { CUSTOM_VERTEX_DEFINITIONS: 'attribute float ruinDamp; varying float vRuinDamp;', CUSTOM_VERTEX_MAIN_END: 'vRuinDamp = ruinDamp;' } : {
      CUSTOM_FRAGMENT_DEFINITIONS: `varying float vRuinDamp; float goHash(vec2 p) { p = fract(mod(p, 289.0) * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
        float goNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(goHash(i), goHash(i + vec2(1.0, 0.0)), f.x), mix(goHash(i + vec2(0.0, 1.0)), goHash(i + vec2(1.0, 1.0)), f.x), f.y); }
        float goGreen = 0.0; vec2 goAt = vec2(0.0);`,
      CUSTOM_FRAGMENT_UPDATE_ALBEDO: `{
        vec3 q = vPositionW; float top = smoothstep(0.5, 0.85, normalize(vNormalW).y); vec2 u = mix(vec2(q.x * 0.8 + q.z * 0.93, q.y), q.xz, step(0.5, top)); goAt = u;
        float a = goNoise(u * 0.29 + 5.0), b = goNoise(u * 1.4), c = goNoise(u * 6.1), e = goNoise(u * 23.0);
        float painted = step(1.5, vRuinDamp), damp = vRuinDamp - painted * 2.0;
        float lum = dot(surfaceAlbedo / max(vColor.rgb, vec3(0.02)), vec3(0.3333)) / goStone.x, pit = clamp(1.25 - lum, 0.0, 1.0);
        vec3 w = surfaceAlbedo * mix(0.80, 1.16, a * 0.6 + b * 0.4) * mix(vec3(1.03, 1.0, 0.95), vec3(0.96, 1.0, 1.03), b);
        float flake = smoothstep(0.36, 0.60, a * 0.40 + b * 0.32 + c * 0.2 + e * 0.08 + goPaint.w - pit * 0.12);
        w = mix(w, goPaint.rgb * (0.62 + 0.42 * lum) * mix(vec3(0.7, 0.66, 0.66), vec3(1.2, 1.35, 1.4), b * 0.6 + c * 0.4) * min(vec3(1.0), vColor.rgb * 1.3), painted * flake);
        float run = smoothstep(0.50, 0.86, goNoise(vec2(u.x * 2.1, u.y * 0.13 + a)) * 0.75 + c * 0.25) * (1.0 - top); w *= 1.0 - goMoss.w * run * (0.55 + 0.45 * b);
        float spot = smoothstep(0.66, 0.78, goNoise(u * 4.3 + 9.0) * 0.55 + goNoise(u * 11.0) * 0.25 + e * 0.2) * goStone.y; w = mix(w, mix(vec3(0.38, 0.39, 0.33), vec3(0.42, 0.34, 0.15), smoothstep(0.58, 0.66, b)), spot * 0.55);
        float m = smoothstep(0.0, 0.20, damp * 1.08 - (a * 0.22 + b * 0.36 + c * 0.28 + e * 0.14) + pit * 0.10); goGreen = m * (0.82 + 0.18 * c);
        w = mix(w, goMoss.rgb * mix(0.55, 1.35, c * 0.5 + e * 0.5) * mix(vec3(0.8, 0.95, 1.0), vec3(1.25, 1.05, 0.6), a), goGreen);
        surfaceAlbedo = w;
      }`,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `if (goGreen > 0.01) { // moss lies soft over the cutting
        float near = 1.0 - smoothstep(5.0, 16.0, distance(vPositionW, vEyePosition.xyz)); vec2 k = goAt * 34.0; float o = goNoise(k);
        vec3 bump = vec3(goNoise(k + vec2(0.6, 0.0)) - o, 0.0, goNoise(k + vec2(0.0, 0.6)) - o) * near * 1.1; normalW = normalize(mix(normalW, normalize(vNormalW), goGreen * 0.65) + bump * goGreen);
      }`,
    };
  }
}

function ruinMaterial(scene, look, slot) {
  const key = `${look.id}_${slot}`, hit = mats.get(key); if (hit && hit.getScene() === scene) return hit;
  const m = new PBRMaterial(`ruin_${key}`, scene, true), base = `${import.meta.env?.BASE_URL || './'}assets/world/ruins/`; m.metallic = 0; m.environmentIntensity = 0.55; m.specularIntensity = 0.6;
  const T = (n) => { const t = new Texture(`${base}${n}.webp`, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE); t.anisotropicFilteringLevel = 8; return t; };
  if (slot === 'water') { m.albedoColor = new Color3(...look.water); m.roughness = 0.09; m.environmentIntensity = 1; m.specularIntensity = 1; m.bumpTexture = T('water_n'); m.bumpTexture.level = 0.35; }
  else { const n = slot === 'carve' ? `${look.id}_carve` : look.id; m.roughness = look.rough; m.albedoTexture = T(`${n}_a`); m.bumpTexture = T(`${n}_n`); m.bumpTexture.level = slot === 'carve' ? 1.25 : 1; m.invertNormalMapY = false; new Overgrown(m, look); }
  mats.set(key, m); return m;
}

const OWN = { stone: 1, carve: 1, water: 1 }, SAME = { ashlar: 'stone', coral: 'stone', rubble: 'stone', mossrock: 'stone', slate: 'slate' };
// Where each carving lies in the atlas: u0, v0, width, height, and how long a frieze runs for one of height.
export const CUT = { a: [0, 0.75, 1, 0.25], b: [0, 0.5, 1, 0.25], c: [0, 0, 0.5, 0.5], d: [0.5, 0, 0.5, 0.5], d0: [0.5, 0, 0.25, 0.5], d1: [0.75, 0, 0.25, 0.5] };

export class Mason extends Kit {
  constructor(look, r) { super(); this.look = look; this.r = r; this.damp = look.damp * 0.6; }
  tone(k = 1) { const { r, look } = this, t = r.float(look.tone[0], look.tone[1]) * k, w = r.float(-0.035, 0.035); return [t * (1 + w), t, t * (1 - w * 1.3)]; }
  part(slot) { return super.part(SAME[slot] || slot); }
  poly(slot, pts, n, tint, o = {}) {
    slot = SAME[slot] || slot; if (!OWN[slot]) return super.poly(slot, pts, n, tint, o); const g = this.part(slot), u = g.uv.length, c = g.c.length; super.poly(slot, pts, n, tint, o);
    if (!o.exact) for (let i = u; i < g.uv.length; i++) g.uv[i] /= TILE; for (let i = c + 3; i < g.c.length; i += 4) g.c[i] = this.damp;
  }
  box(slot, cx, cy, cz, w, h, d, tint, skip = '') { if (OWN[SAME[slot] || slot]) this.block(cx, cy, cz, w, h, d, { tint, skip }); else super.box(slot, cx, cy, cz, w, h, d, tint, skip); }
  _v(g, p, n, u, v, c, a) { g.p.push(p[0] * this.c + p[2] * this.s + this.x, p[1] + this.y, -p[0] * this.s + p[2] * this.c + this.z); g.n.push(n[0] * this.c + n[2] * this.s, n[1], -n[0] * this.s + n[2] * this.c); g.uv.push(u, v); g.c.push(c[0], c[1], c[2], a); }
  /** One dressed face (seen from in front, +x runs to the left in this engine; carvings are turned to suit): `ring` runs round it, each corner with its place on the face (in), at the bottom of the joint (out), and the normals of both. */
  face(ring, N, { tint, damp = this.damp, paint = false, slot = 'stone', uv, ao = 0.45, flat = false }) {
    const g = this.part(slot), b = g.p.length / 3, n = ring.length, mid = [0, 0, 0], D = (q) => Math.max(0, Math.min(1, typeof damp === 'function' ? damp(q) : damp)) + (paint ? 2 : 0); for (const q of ring) for (let i = 0; i < 3; i++) mid[i] += q.in[i] / n;
    const cw = ring.reduce((s, q, i) => s + dot(cross(sub(q.in, mid), sub(ring[(i + 1) % n].in, mid)), N), 0) > 0, tri = (i, j, k) => (cw ? g.i.push(b + i, b + k, b + j) : g.i.push(b + i, b + j, b + k));
    this._v(g, mid, N, ...uv(mid), tint, D(mid)); for (const q of ring) this._v(g, q.in, flat ? N : q.nin, ...uv(q.in), tint, D(q.in)); for (const q of ring) this._v(g, q.out, q.nout, ...uv(q.out), mul(tint, ao), D(q.out));
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(0, 1 + i, 1 + j); tri(1 + i, 1 + n + i, 1 + n + j); tri(1 + i, 1 + n + j, 1 + j); }
  }
  /** A squared block with worn edges. `rot` is yaw, pitch and roll, for the fallen. */
  block(cx, cy, cz, w, h, d, { tint = this.tone(), skip = '', c = this.look.edge * 0.8, rot = null, damp = this.damp, paint = false, cut = {}, ao = 0.72 } = {}) {
    const H = [w / 2, h / 2, d / 2], e = Math.min(c, w * 0.2, h * 0.2, d * 0.2), ou = this.r.next(), ov = this.r.next(); let M = (v) => v;
    if (rot) { const [y, p, q] = rot, [cy1, sy, cp, sp, cq, sq] = [Math.cos(y), Math.sin(y), Math.cos(p), Math.sin(p), Math.cos(q), Math.sin(q)]; M = ([x, Y, z]) => { [x, Y] = [x * cq - Y * sq, x * sq + Y * cq]; [Y, z] = [Y * cp - z * sp, Y * sp + z * cp]; return [x * cy1 + z * sy, Y, -x * sy + z * cy1]; }; }
    for (const [key, ax, s, A, B] of [['f', 2, 1, 0, 1], ['b', 2, -1, 0, 1], ['r', 0, 1, 2, 1], ['l', 0, -1, 2, 1], ['t', 1, 1, 0, 2], ['u', 1, -1, 0, 2]]) {
      if (skip.includes(key)) continue; const N = [0, 0, 0]; N[ax] = s; const RN = M(N);
      const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const p = [0, 0, 0], o = [0, 0, 0], k = [0, 0, 0], t = [0, 0, 0]; p[ax] = s * H[ax]; p[A] = i * (H[A] - e); p[B] = j * (H[B] - e); o[ax] = s * (H[ax] - e * 0.3); o[A] = i * (H[A] - e * 0.3); o[B] = j * (H[B] - e * 0.3); k[ax] = s; k[A] = i; k[B] = j; t[ax] = s; t[A] = i * 0.14; t[B] = j * 0.14; const at = (v) => add([cx, cy, cz], M(v)); return { in: at(p), out: at(o), nin: M(norm(t)), nout: M(norm(k)), a: p, b: o }; });
      const back = (q) => { const v = sub(q, [cx, cy, cz]); if (!rot) return v; const X = M([1, 0, 0]), Y = M([0, 1, 0]), Z = M([0, 0, 1]); return [dot(v, X), dot(v, Y), dot(v, Z)]; }, side = key === 'b' || key === 'r' ? 1 : -1, C = cut[key] && CUT[cut[key]];
      this.face(ring, RN, { tint, damp: typeof damp === 'function' ? damp : damp * (key === 't' ? 1.25 : 1), paint: paint && !C, ao, slot: C ? 'carve' : 'stone', uv: C ? (q) => { const v = back(q); return [C[0] + C[2] * (0.5 + side * v[A] / w), C[1] + C[3] * (0.5 + v[B] / h)]; } : (q) => { const v = back(q); return [v[A] / TILE + ou, v[B] / TILE + ov]; } });
    }
  }
  /** A face of masonry. `at(u, v, out)` puts a place on the wall in the world: u along it from -half to half, v up it. */
  wall(half, height, at, { course = this.look.course, len = this.look.len, jitter = this.look.jitter, edge = this.look.edge, proud = 0.03, drop = 0, skip = null, tint = null, damp = this.look.damp, paint = null, rows = null, back = true, voids = null } = {}) {
    const { r } = this, vs = [0]; if (rows) for (let i = 1; i <= rows; i++) vs.push(height * i / rows); else { while (vs.at(-1) < height - course[0] * 0.5) vs.push(vs.at(-1) + r.float(course[0], course[1])); const k = height / vs.at(-1); vs.forEach((v, i) => { vs[i] = v * k; }); }
    const n = vs.length - 1, joints = vs.slice(1).map((_, k) => { const J = [-half]; J.push(-half + r.float(len[0] * 0.4, len[1] * 0.8)); while (J.at(-1) < half - len[1]) J.push(J.at(-1) + r.float(len[0], len[1])); if (half - J.at(-1) > len[1] * 0.75) J.push((J.at(-1) + half) / 2); J.push(half); return J; });
    for (let k = 1; k < n; k++) for (let i = 1; i < joints[k].length - 1; i++) { const near = joints[k - 1].find((x) => Math.abs(x - joints[k][i]) < 0.12); if (near != null && Math.abs(near) < half - 0.3) joints[k][i] = near + (joints[k][i] >= near ? 0.14 : -0.14); } // never joint over joint
    const O = at(0, 0, 0), Tu = norm(sub(at(1e-2, 0, 0), O)), Tv = norm(sub(at(0, 1e-2, 0), O)), N = norm(sub(at(0, 0, 1e-2), O)), wob = new Map();
    const shift = (k, u) => { if (!jitter || k <= 0 || k >= n || Math.abs(u) > half - 0.01) return 0; const id = `${k}|${u.toFixed(3)}`; if (!wob.has(id)) wob.set(id, r.float(-jitter, jitter)); return wob.get(id); };
    if (back) { // earth and dark behind the joints, left open where a niche goes through it
      const was = this.damp, V = voids && [voids[0][2], voids[0][3]], S = V ? [[-half, half, 0, V[0]], [-half, half, V[1], height]] : [[-half, half, 0, height]]; if (V) { let x = -half; for (const [a, b] of [...voids].sort((p, q) => p[0] - q[0])) { S.push([x, a, ...V]); x = b; } S.push([x, half, ...V]); }
      this.damp = 0.15; for (const [a, b, c, d] of S) if (b - a > 0.01 && d - c > 0.01) this.poly('stone', [[a, c], [b, c], [b, d], [a, d]].map(([u, v]) => at(u, v, -0.13)), N, [0.13, 0.115, 0.095]); this.damp = was;
    }
    for (let k = 0; k < n; k++) for (let i = 0; i < joints[k].length - 1; i++) {
      const a = joints[k][i], b = joints[k][i + 1], v0 = vs[k], v1 = vs[k + 1]; if (skip?.(a, b, v0, v1) || r.next() < drop) continue;
      const under = k ? joints[k - 1].filter((x) => x > a + 0.02 && x < b - 0.02) : [], over = k < n - 1 ? joints[k + 1].filter((x) => x > a + 0.02 && x < b - 0.02).reverse() : [];
      const pts = [[a, v0 + shift(k, a), -1, -1], ...under.map((x) => [x, v0 + shift(k, x), 0, -1]), [b, v0 + shift(k, b), 1, -1], [b, v1 + shift(k + 1, b), 1, 1], ...over.map((x) => [x, v1 + shift(k + 1, x), 0, 1]), [a, v1 + shift(k + 1, a), -1, 1]];
      const o = r.float(-proud, proud * 0.6), ou = r.next() - a / TILE, ov = r.next() - v0 / TILE, puff = this.look.puff, T = tint?.((a + b) / 2, (v0 + v1) / 2) || this.tone(), P = typeof paint === 'function' ? paint((a + b) / 2, (v0 + v1) / 2) : !!paint, e = Math.min(edge, (b - a) * 0.2, (v1 - v0) * 0.2);
      const where = new Map(), ring = pts.map(([u, v, su, sv]) => { const I = at(u - su * e, v - sv * e, o), X = at(u, v, o - edge * 0.95 - 0.01); where.set(I, [u - su * e, v - sv * e]); where.set(X, [u, v]); const t = add(mul(Tu, su), Tv, sv); return { in: I, out: X, nin: norm(add(N, t, puff)), nout: norm(add(N, t, 0.9)) }; });
      const c = [(a + b) / 2, (v0 + v1) / 2], W = (q) => where.get(q) || c; this.face(ring, N, { tint: T, paint: P, damp: typeof damp === 'function' ? (q) => damp(...W(q)) : damp, uv: (q) => { const [u, v] = W(q); return [u / TILE + ou, v / TILE + ov]; } });
    }
  }
  /** A carved band, laid in blocks, the carving running on from one to the next. */
  frieze(which, half, height, at, { out = 0, tint = null, len = 1.15, damp = this.look.damp * 0.5, drop = 0, skip = null } = {}) {
    const C = CUT[which], n = Math.max(1, Math.round(half * 2 / (height * len))), O = at(0, 0, 0), Tu = norm(sub(at(1e-2, 0, 0), O)), Tv = norm(sub(at(0, 1e-2, 0), O)), N = norm(sub(at(0, 0, 1e-2), O)), side = dot(cross(Tu, Tv), N) > 0 ? -1 : 1, runs = Math.max(1, Math.round(half * 2 / (height * 4) * 2) / 2);
    for (let i = 0; i < n; i++) {
      const a = -half + i * half * 2 / n, b = a + half * 2 / n, o = out + this.r.float(-0.012, 0.008), e = 0.014; if (skip?.(a, b, 0, height) || this.r.next() < drop) continue; const where = new Map();
      const ring = [[a, 0, -1, -1], [b, 0, 1, -1], [b, height, 1, 1], [a, height, -1, 1]].map(([u, v, su, sv]) => { const I = at(u - su * e, v - sv * e, o), X = at(u, v, o - 0.03); where.set(I, [u - su * e, v - sv * e]); where.set(X, [u, v]); return { in: I, out: X, nin: N, nout: norm(add(add(N, Tu, su), Tv, sv)) }; }), W = (q) => where.get(q) || [(a + b) / 2, height / 2];
      this.face(ring, N, { slot: 'carve', tint: tint || this.tone(), ao: 0.4, flat: true, damp: typeof damp === 'function' ? (q) => damp(...W(q)) : damp, uv: (q) => { const [u, v] = W(q); return [C[0] + side * (u / (half * 2) + 0.5) * runs, C[1] + C[3] * Math.max(0.004, Math.min(0.996, v / height))]; } });
    }
  }
  /** A solid with four corners below and four above, for anything battered or tapering. Corners run the same way round. */
  hexa(lo, hi, { slot = 'stone', tint = this.tone(), cut = null, skip = [] } = {}) {
    const mid = [0, 1, 2].map((i) => (lo.reduce((s, p) => s + p[i], 0) + hi.reduce((s, p) => s + p[i], 0)) / 8), f = [...[0, 1, 2, 3].map((i) => [lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]]), hi, lo];
    f.forEach((q, i) => { if (skip.includes(i)) return; const m = [0, 1, 2].map((a) => q.reduce((s, p) => s + p[a], 0) / 4), n = sub(m, mid), C = cut?.[i] && CUT[cut[i]]; if (C) this.poly('carve', q, n, tint, { exact: true, uv: [[C[0], C[1]], [C[0] + C[2], C[1]], [C[0] + C[2], C[1] + C[3]], [C[0], C[1] + C[3]]] }); else this.poly(slot, q, n, tint); });
  }
  /** A round of carving: the disc cut from a square panel, standing `d` thick and looking along its own +z. */
  disc(which, x, y, z, R, d, e = 1, tint = this.tone(1.1), n = 40) {
    const C = CUT[which]; for (let i = 0; i < n; i++) { const a = i / n * 6.28319, b = (i + 1) / n * 6.28319, P = (t, o) => [x + Math.cos(t) * R, y + Math.sin(t) * R, z + o], U = (t) => [C[0] + C[2] * (0.5 - e * Math.cos(t) * 0.482), C[1] + C[3] * (0.5 + Math.sin(t) * 0.482)];
      this.poly('carve', [[x, y, z + e * d / 2], P(a, e * d / 2), P(b, e * d / 2)], [0, 0, e], tint, { exact: true, uv: [[C[0] + C[2] / 2, C[1] + C[3] / 2], U(a), U(b)] }); this.poly('stone', [P(a, d / 2), P(b, d / 2), P(b, -d / 2), P(a, -d / 2)], [Math.cos((a + b) / 2), Math.sin((a + b) / 2), 0], tint); this.poly('stone', [[x, y, z - e * d / 2], P(a, -e * d / 2), P(b, -e * d / 2)], [0, 0, -e], tint); }
  }
  /** A root or a bough: a tube through `pts`, thinning as it goes. */
  root(at, r0, r1, tint = [1, 1, 1], sides = 7) {
    const pts = []; for (let i = 0; i < at.length - 1; i++) { const [a, b, c, d] = [at[Math.max(0, i - 1)], at[i], at[i + 1], at[Math.min(at.length - 1, i + 2)]], m = Math.max(1, Math.ceil(Math.hypot(...sub(c, b)) / 0.4)); for (let j = 0; j < m; j++) { const t = j / m; pts.push([0, 1, 2].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3))); } } pts.push(at.at(-1));
    const g = this.part('bark'), n = pts.length, b = g.p.length / 3; let L = 0, S = [0, 1, 0];
    for (let i = 0; i < n; i++) {
      const D = norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])); let A = sub(S, mul(D, dot(S, D))); if (Math.hypot(...A) < 0.05) A = cross(D, [1, 0, 0.3]); A = norm(A); S = A; const B = cross(D, A), R = r0 + (r1 - r0) * i / (n - 1); if (i) L += Math.hypot(...sub(pts[i], pts[i - 1]));
      for (let k = 0; k <= sides; k++) { const t = k / sides * 6.28319, e = add(mul(A, Math.cos(t)), B, Math.sin(t)), lump = 1 + 0.16 * Math.sin(k * 2.1 + i * 0.9) * (k % sides ? 1 : 0); this._v(g, add(pts[i], e, R * lump), e, k / sides * Math.max(1, Math.round(R * 5)), L / 1.4, mul(tint, 0.8 + 0.2 * Math.max(0, e[1])), 1); }
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) { const p = b + i * (sides + 1) + k, q = p + sides + 1; g.i.push(p, q, p + 1, p + 1, q, q + 1); }
  }
  build(scene, parent, name) { return finish(this.buildSteps(scene, parent, name)); }
  * buildSteps(scene, parent, name) {
    const mine = [...this.parts].filter(([s]) => OWN[s]), out = []; for (const [s] of mine) this.parts.delete(s);
    for (const [slot, g] of mine) {
      if (!g.i.length) continue; const m = new Mesh(`${name}_${slot}`, scene), vd = new VertexData(); vd.positions = new Float32Array(g.p); vd.normals = new Float32Array(g.n); vd.uvs = new Float32Array(g.uv); vd.colors = new Float32Array(g.c); vd.indices = new Uint32Array(g.i); vd.applyToMesh(m); if (slot !== 'water') m.setVerticesBuffer(new VertexBuffer(scene.getEngine(), new Float32Array(g.c.filter((_, i) => i % 4 === 3)), 'ruinDamp', false, false, 1));
      m.material = ruinMaterial(scene, this.look, slot); m.useVertexColors = true; m.hasVertexAlpha = false; m.parent = parent; m.isPickable = false; m.receiveShadows = true; m.metadata = { noMerge: true }; m.gaArch = true; out.push(m); yield;
    }
    out.push(...yield* super.buildSteps(scene, parent, name)); return out;
  }
}
