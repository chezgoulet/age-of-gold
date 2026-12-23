// Period sword and firearm meshes, close enough to stand a first-person view.
// Weapon space: +Z runs down the blade or barrel and the origin is the middle of
// the palm. On swords +X is the cutting edge; on guns +Y is up, lock on +X.
import { MeshBuilder, Mesh, VertexData, Color3, Vector3, TransformNode, Matrix } from '@babylonjs/core';
import { Mat } from './materials.js';

const MATS = new Map();
function wMat(scene, key, hex, metallic = 0.2, roughness = 0.55, emissive = null) {
  const k = `${scene.uid || 0}_${key}`;
  if (MATS.has(k) && MATS.get(k).getScene?.() === scene) return MATS.get(k);
  const m = new Mat(`wmat_${key}`, scene);
  m.diffuseColor = Color3.FromHexString(hex);
  m.metallic = metallic; m.roughness = roughness; m.environmentIntensity = 0.9;
  if (emissive) m.emissiveColor = Color3.FromHexString(emissive);
  MATS.set(k, m);
  return m;
}
const PALETTE = {
  steel: ['#c4cad0', 0.95, 0.27], edge: ['#e6ebef', 0.96, 0.16], iron: ['#4c5157', 0.88, 0.38], bore: ['#0b0b0c', 0.2, 0.9],
  brass: ['#c79a45', 0.9, 0.3], gilt: ['#e0bb5c', 0.94, 0.24], walnut: ['#54301a', 0.02, 0.42], ebony: ['#26180f', 0.02, 0.38],
  leather: ['#2c1c14', 0.0, 0.72], wire: ['#a98d52', 0.85, 0.4], flint: ['#5d564b', 0.0, 0.6], ember: ['#ff7a2a', 0.1, 0.4, '#ff6a1a'],
};

/** Skin a run of cross-sections. `hard` keeps a crease between the sides. */
function loft(scene, name, sections, hard = false) {
  const n = sections[0].length, pos = [], idx = [], cols = hard ? n * 2 : n + 1;
  for (const s of sections) for (let c = 0; c < cols; c++) pos.push(...s[(hard ? (c + 1) >> 1 : c) % n]);
  for (let i = 0; i + 1 < sections.length; i++) for (let c = 0; c < n; c++) {
    const a = i * cols + (hard ? c * 2 : c), d = a + cols; idx.push(a, a + 1, d, a + 1, d + 1, d);
  }
  for (const [s, flip] of [[sections[0], false], [sections[sections.length - 1], true]]) {
    const base = pos.length / 3, mid = [0, 1, 2].map((k) => s.reduce((t, p) => t + p[k], 0) / n);
    pos.push(...mid); for (const p of s) pos.push(...p);
    for (let c = 0; c < n; c++) { const a = base + 1 + c, b = base + 1 + ((c + 1) % n); idx.push(base, ...(flip ? [a, b] : [b, a])); }
  }
  return solid(scene, name, pos, idx);
}
function solid(scene, name, pos, idx) {
  // Signed volume tells which way the shell is wound.
  let v = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
    v += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  if (v > 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  const vd = new VertexData(), normals = []; VertexData.ComputeNormals(pos, idx, normals);
  vd.positions = pos; vd.indices = idx; vd.normals = normals; vd.uvs = new Array(pos.length / 3 * 2).fill(0);
  const mesh = new Mesh(name, scene); vd.applyToMesh(mesh); return mesh;
}
const ring = (n, z, rx, ry = rx, cx = 0, cy = 0, turn = 0) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 + turn; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, z]; });
/** Turned work along Z: profile is [z, radius] pairs. */
const lathe = (scene, name, profile, { n = 16, x = 0, y = 0, hard = false, flat = 1 } = {}) => loft(scene, name, profile.map(([z, r]) => ring(n, z, r, r * flat, x, y, hard ? Math.PI / n : 0)), hard);
const bar = (scene, pts, r) => MeshBuilder.CreateTube('bar', { path: smooth(pts), radius: r, tessellation: 8, cap: Mesh.CAP_ALL }, scene);
function smooth(pts, per = 5) {
  if (pts.length < 3) return pts.map((p) => new Vector3(...p));
  const v = pts.map((p) => new Vector3(...p)), out = [], at = (i) => v[Math.min(v.length - 1, Math.max(0, i))];
  for (let i = 0; i + 1 < v.length; i++) for (let k = 0; k < per; k++) out.push(Vector3.CatmullRom(at(i - 1), at(i), at(i + 1), at(i + 2), k / per));
  out.push(v[v.length - 1]); return out;
}
function ball(scene, name, d, at, squash = [1, 1, 1]) {
  const m = MeshBuilder.CreateSphere(name, { diameter: d, segments: 8 }, scene);
  m.position.set(...at); m.scaling.set(...squash); return m;
}
function block(scene, name, w, h, d, at, rot = [0, 0, 0]) {
  const m = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
  m.position.set(...at); m.rotation.set(...rot); return m;
}

/** A blade from z0. One-edged blades have a flat spine; two-edged a diamond section. */
function blade(scene, { z0, len, w, t, curve = 0, taper = 0.7, tip = 0.14, twoEdged = false, fuller = 0 }) {
  const out = [], n = 18;
  for (let i = 0; i <= n; i++) {
    const u = i / n, z = z0 + len * u, cx = -curve * u * u, into = Math.max(0, (u - 1 + tip) / tip);
    const width = w * (1 + (taper - 1) * u) * Math.sqrt(Math.max(0.0004, 1 - into * into)), th = t * (1 - 0.55 * u) * (1 - into * 0.75);
    if (twoEdged) { const e = width / 2, r = width * 0.17; out.push([[cx + e, 0, z], [cx + r, th / 2, z], [cx - r, th / 2, z], [cx - e, 0, z], [cx - r, -th / 2, z], [cx + r, -th / 2, z]]); continue; }
    // The point is clipped from the edge side, so it lies near the spine.
    const back = cx - w * 0.5 * (1 + (taper - 1) * u), g = fuller * th * (into > 0 ? 0 : Math.min(1, (1 - tip - u) * 12)), at = (f) => back + width * f;
    out.push([[at(1), 0, z], [at(0.62), th / 2, z], [at(0.42), th / 2 - g, z], [at(0.2), th / 2 - g, z], [at(0.08), th / 2, z], [at(0), th * 0.42, z], [at(0), -th * 0.42, z], [at(0.08), -th / 2, z], [at(0.2), -th / 2 + g, z], [at(0.42), -th / 2 + g, z], [at(0.62), -th / 2, z]]);
  }
  return loft(scene, 'blade', out, true);
}
function handle(scene, put, len, r, { wrap = 'leather', wire = 'wire' } = {}) {
  const prof = []; for (let i = 0; i <= 28; i++) { const u = i / 28; prof.push([-len / 2 + len * u, r * (0.88 + 0.2 * Math.sin(u * Math.PI)) * (i % 2 ? 1 : 0.94)]); }
  put(wrap, lathe(scene, 'grip', prof, { flat: 1.25, n: 14 }));
  for (const s of [-1, 1]) put(wire, lathe(scene, 'ferrule', [[s * len / 2 - 0.006, r * 1.02], [s * len / 2 - 0.003, r * 1.16], [s * len / 2 + 0.003, r * 1.16], [s * len / 2 + 0.006, r * 1.02]], { flat: 1.2 }));
}
const pommel = (scene, z, r) => lathe(scene, 'pommel', [[z + 0.004, r * 0.55], [z, r * 0.7], [z - r * 0.5, r], [z - r * 1.1, r * 0.94], [z - r * 1.7, r * 0.5], [z - r * 1.85, r * 0.3], [z - r * 2.2, r * 0.26]]);
/** A dished guard: a shell of revolution, optionally drawn out toward the edge. */
function dish(scene, z, r, depth, { reach = 0, thick = 0.003 } = {}) {
  const prof = []; for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI / 2; prof.push([z - depth + depth * Math.cos(a), 0.006 + r * Math.sin(a)]); }
  for (let i = 6; i >= 0; i--) { const a = (i / 6) * Math.PI / 2; prof.push([z - depth - thick + depth * Math.cos(a), 0.006 + (r - thick) * Math.sin(a)]); }
  return loft(scene, 'shell', prof.map(([pz, pr]) => ring(24, pz, pr, pr).map(([x, y, q]) => [x + (x > 0 ? x * reach : 0), y, q])));
}

const SWORDS = {
  cutlass(s, put) {
    put('steel', blade(s, { z0: 0.06, len: 0.68, w: 0.05, t: 0.009, curve: 0.075, taper: 0.88, tip: 0.2, fuller: 0.26 }));
    handle(s, put, 0.105, 0.0155); put('brass', pommel(s, -0.056, 0.017));
    put('brass', dish(s, 0.064, 0.05, 0.022, { reach: 0.35 }));
    put('brass', bar(s, [[0.05, 0, 0.05], [0.068, 0, 0.02], [0.066, 0, -0.03], [0.04, 0, -0.066], [0.004, 0, -0.076]], 0.0052));
    put('brass', bar(s, [[-0.03, 0, 0.056], [-0.055, 0, 0.066], [-0.07, 0, 0.058]], 0.0055)); put('brass', ball(s, 'finial', 0.016, [-0.072, 0, 0.056]));
  },
  rapier(s, put) {
    put('edge', blade(s, { z0: 0.06, len: 1.02, w: 0.021, t: 0.009, taper: 0.45, tip: 0.06, twoEdged: true }));
    handle(s, put, 0.1, 0.0135, { wrap: 'wire', wire: 'gilt' }); put('gilt', pommel(s, -0.054, 0.018));
    put('steel', dish(s, 0.085, 0.066, 0.05)); put('gilt', bar(s, [[-0.14, 0, 0.052], [-0.05, 0, 0.05], [0.05, 0, 0.05], [0.14, 0, 0.052]], 0.005));
    for (const e of [-1, 1]) put('gilt', ball(s, 'finial', 0.017, [e * 0.143, 0, 0.052]));
    put('gilt', bar(s, [[0.055, 0, 0.05], [0.064, 0, 0.01], [0.05, 0, -0.045], [0.008, 0, -0.068]], 0.0042));
  },
  smallsword(s, put) {
    put('edge', blade(s, { z0: 0.055, len: 0.8, w: 0.02, t: 0.01, taper: 0.4, tip: 0.05, twoEdged: true }));
    handle(s, put, 0.09, 0.0125, { wrap: 'wire', wire: 'gilt' }); put('gilt', ball(s, 'pommel', 0.034, [0, 0, -0.066], [0.9, 0.9, 1.15]));
    for (const e of [-1, 1]) { const d = dish(s, 0.058, 0.031, 0.008); d.position.y = e * 0.026; put('gilt', d); }
    put('steel', bar(s, [[0.012, 0, 0.05], [0.05, 0, 0.034], [0.053, 0, -0.02], [0.03, 0, -0.056], [0.006, 0, -0.066]], 0.0036));
    put('steel', bar(s, [[-0.01, 0, 0.05], [-0.045, 0, 0.056]], 0.0036)); put('gilt', ball(s, 'finial', 0.012, [-0.047, 0, 0.056]));
    for (const e of [-1, 1]) put('steel', bar(s, [[0.01, e * 0.008, 0.052], [0.022, e * 0.014, 0.04], [0.012, e * 0.008, 0.028]], 0.0026));
    put('leather', lathe(s, 'washer', [[0.047, 0.013], [0.052, 0.013]]));
  },
  broadsword(s, put) {
    put('steel', blade(s, { z0: 0.065, len: 0.86, w: 0.048, t: 0.0085, taper: 0.66, tip: 0.1, twoEdged: true }));
    handle(s, put, 0.115, 0.016); put('iron', pommel(s, -0.062, 0.021));
    // Basket hilt: bars sweep from the cross to a ring under the pommel.
    for (let i = 0; i < 7; i++) { const a = -1.9 + i * 0.63, c = Math.cos(a), q = Math.sin(a); put('iron', bar(s, [[c * 0.028, q * 0.028, 0.066], [c * 0.06, q * 0.056, 0.045], [c * 0.068, q * 0.062, -0.005], [c * 0.05, q * 0.046, -0.05], [c * 0.014, q * 0.014, -0.07]], 0.0042)); }
    for (const [z, r] of [[0.03, 0.065], [-0.028, 0.063]]) put('brass', bar(s, Array.from({ length: 12 }, (_, i) => { const a = -1.9 + (i / 11) * 3.78; return [Math.cos(a) * r, Math.sin(a) * r * 0.92, z]; }), 0.0038));
    put('iron', bar(s, [[-0.02, 0, 0.066], [-0.075, 0, 0.074]], 0.006));
  },
  balanced_sword(s, put) {
    put('edge', blade(s, { z0: 0.06, len: 0.84, w: 0.032, t: 0.0085, curve: 0.018, taper: 0.6, tip: 0.1, fuller: 0.22 }));
    handle(s, put, 0.105, 0.0145, { wire: 'gilt' }); put('gilt', pommel(s, -0.056, 0.0185));
    // Swept hilt: two rings before the hand and a counter-curved bow.
    for (const [z, r] of [[0.078, 0.036], [0.05, 0.05]]) put('steel', bar(s, Array.from({ length: 17 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r, z - Math.cos(a) * 0.012]; }), 0.0037));
    put('steel', bar(s, [[-0.05, 0, 0.062], [0.012, 0, 0.05], [0.056, 0, 0.036], [0.06, 0, -0.015], [0.036, 0, -0.055], [0.004, 0, -0.064]], 0.0044));
    put('steel', bar(s, [[-0.02, 0, 0.052], [-0.085, 0, 0.07], [-0.105, 0, 0.056]], 0.0048)); put('gilt', ball(s, 'finial', 0.016, [-0.107, 0, 0.054]));
  },
  boarding_axe(s, put) {
    put('walnut', loft(s, 'haft', [[-0.2, 0.021, 0.016], [-0.185, 0.024, 0.018], [-0.14, 0.018, 0.014], [0, 0.0185, 0.0145], [0.25, 0.017, 0.0135], [0.53, 0.018, 0.014]].map(([z, a, b]) => ring(12, z, a, b))));
    const head = (xs) => xs.map(([x, h, t]) => [[x, -t, 0.47 - h], [x, t, 0.47 - h], [x, t, 0.47 + h], [x, -t, 0.47 + h]]);
    put('iron', loft(s, 'axe_head', head([[-0.034, 0.026, 0.021], [0.03, 0.026, 0.021], [0.07, 0.03, 0.011], [0.13, 0.055, 0.006]]), true));
    put('edge', loft(s, 'axe_edge', head([[0.13, 0.055, 0.006], [0.152, 0.068, 0.0008]]), true));
    put('iron', loft(s, 'axe_spike', head([[-0.034, 0.018, 0.015], [-0.09, 0.011, 0.009], [-0.16, 0.002, 0.002]]), true));
    for (const e of [-1, 1]) put('steel', block(s, 'langet', 0.014, 0.004, 0.2, [0, e * 0.0155, 0.35]));
    put('leather', lathe(s, 'wrap', Array.from({ length: 23 }, (_, i) => [-0.08 + i * 0.0075, i % 2 ? 0.0215 : 0.0198]), { flat: 0.82 }));
  },
};

const GUNS = {
  flintlock_pistol: { len: 0.3, bore: 0.0135 }, matchlock_pistol: { len: 0.34, bore: 0.013, match: true }, duelling_pistol: { len: 0.27, bore: 0.0115, fine: true },
  brace_pistols: { len: 0.24, bore: 0.0125, fine: true, pair: true }, blunderbuss: { len: 0.5, bore: 0.019, flare: 0.04, long: true }, musket: { len: 1.06, bore: 0.0135, long: true, bayonet: true }, carbine: { len: 0.72, bore: 0.0135, long: true },
};
function gun(s, put, g, dx = 0) {
  const by = g.long ? 0.05 : 0.054, z0 = 0.045, end = z0 + g.len, r = g.bore, metal = g.flare ? 'brass' : 'iron', wood = g.fine ? 'ebony' : 'walnut', trim = g.fine ? 'gilt' : 'brass';
  const add = (k, m) => { m.position.x += dx; put(k, m); };
  // Barrel: octagonal breech, turned ring, round to the muzzle.
  const step = z0 + g.len * 0.32;
  add(metal, lathe(s, 'breech', [[z0 - 0.012, r * 1.1], [z0, r * 1.3], [step, r * 1.14]], { n: 8, hard: true, y: by }));
  add(metal, lathe(s, 'barrel', [[step, r * 1.2], [step + 0.006, r * 1.24], [step + 0.012, r * 1.08], [end - (g.flare ? 0.12 : 0.02), r * 0.92], ...(g.flare ? [[end - 0.05, g.flare * 0.62], [end - 0.008, g.flare]] : [[end - 0.012, r * 1.02]]), [end, (g.flare || r) * 1.06]], { y: by, n: 20 }));
  add('bore', lathe(s, 'bore', [[end - 0.002, (g.flare || r) * 0.72], [end + 0.0008, (g.flare || r) * 0.72]], { y: by }));
  add('steel', block(s, 'foresight', 0.003, 0.006, 0.012, [0, by + (g.flare || r) * 1.05 + 0.001, end - 0.02]));
  // Stock, lofted along the line of the hand: [z, y, half width, half height, lean].
  const fore = g.long ? z0 + g.len * (g.flare ? 0.55 : 0.86) : z0 + g.len * 0.84, line = g.long
    ? [[fore, by - r * 0.9, r * 1.05, 0.009, 0], [z0 + 0.2, by - r - 0.006, 0.018, 0.016, 0], [z0 + 0.09, by - r - 0.009, 0.021, 0.021, 0], [z0, by - r - 0.012, 0.0215, 0.026, 0.05], [0.015, 0.012, 0.0195, 0.021, 0.25], [-0.03, -0.004, 0.0175, 0.0195, 0.3], [-0.08, -0.02, 0.018, 0.024, 0.22], [-0.15, -0.036, 0.021, 0.038, 0.12], [-0.25, -0.05, 0.023, 0.05, 0.06], [-0.345, -0.06, 0.022, 0.058, 0]]
    : [[fore, by - r * 0.85, r * 1.05, 0.0075, 0], [z0 + 0.12, by - r - 0.003, 0.0165, 0.0125, 0], [z0 + 0.045, by - r - 0.006, 0.019, 0.018, 0.03], [z0, by - r - 0.012, 0.0195, 0.022, 0.25], [0.016, 0.014, 0.0175, 0.0195, 0.6], [-0.01, -0.012, 0.0155, 0.017, 0.85], [-0.034, -0.042, 0.0155, 0.017, 1.0], [-0.052, -0.074, 0.0185, 0.02, 1.12], [-0.062, -0.1, 0.0215, 0.023, 1.2]];
  add(wood, loft(s, 'stock', line.map(([z, y, hw, hh, a]) => Array.from({ length: 16 }, (_, i) => { const t = (i / 16) * Math.PI * 2, q = Math.sin(t) * hh; return [Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** 0.75 * hw, y + q * Math.cos(a), z + -q * Math.sin(a)]; }))));
  if (g.long) add(trim, loft(s, 'buttplate', [[-0.343, 0.023, 0.06], [-0.352, 0.022, 0.058]].map(([z, w, h]) => ring(16, z, w, h, 0, -0.06))));
  else { const cap = ball(s, 'buttcap', 0.05, [0, -0.107, -0.064], [0.92, 0.62, 0.98]); cap.rotation.x = -0.3; add(trim, cap); }
  // Lock: plate, pan, cock with its flint, and the steel it strikes.
  const lx = 0.0205, ly = by - r - 0.004, plate = (z, h) => [[lx - 0.004, ly - h, z], [lx + 0.0025, ly - h, z], [lx + 0.0025, ly + h, z], [lx - 0.004, ly + h, z]];
  add('steel', loft(s, 'lockplate', [plate(z0 + 0.075, 0.004), plate(z0 + 0.06, 0.0095), plate(z0, 0.0125), plate(z0 - 0.03, 0.009), plate(z0 - 0.052, 0.002)], true));
  add(trim, lathe(s, 'pan', [[z0 + 0.026, 0.004], [z0 + 0.03, 0.008], [z0 + 0.046, 0.008], [z0 + 0.05, 0.004]], { x: lx + 0.004, y: ly + 0.011, n: 10 }));
  const cz = z0 - 0.006, cx = lx + 0.007;
  if (g.match) { add('steel', bar(s, [[cx, ly, cz], [cx, ly + 0.03, cz - 0.02], [cx, ly + 0.056, cz - 0.006], [cx, ly + 0.052, cz + 0.018]], 0.0032)); add('leather', bar(s, [[cx, ly + 0.05, cz + 0.022], [cx + 0.006, ly + 0.062, cz], [cx + 0.02, ly + 0.03, cz - 0.03], [cx + 0.014, ly - 0.03, cz - 0.035]], 0.003)); add('ember', ball(s, 'match', 0.008, [cx, ly + 0.049, cz + 0.025])); } else {
    add('steel', bar(s, [[cx, ly - 0.004, cz], [cx, ly + 0.016, cz - 0.012], [cx, ly + 0.034, cz - 0.008], [cx, ly + 0.04, cz + 0.004]], 0.0044));
    add('steel', ball(s, 'pivot', 0.014, [cx, ly - 0.003, cz], [0.7, 1, 1]));
    for (const e of [0, 1]) add('steel', block(s, 'jaw', 0.014, 0.0035, 0.018, [cx, ly + 0.036 + e * 0.0095, cz + 0.007], [0.25, 0, 0]));
    add('steel', lathe(s, 'jawscrew', [[0, 0.0025], [0.01, 0.0025], [0.011, 0.0045], [0.017, 0.0045]], { n: 8 })); { const j = s.meshes[s.meshes.length - 1]; j.rotation.x = -Math.PI / 2 + 0.25; j.position.set(cx + dx, ly + 0.046, cz + 0.006); }
    add('flint', block(s, 'flint', 0.012, 0.005, 0.014, [cx, ly + 0.0405, cz + 0.016], [0.25, 0, 0]));
    add('steel', loft(s, 'frizzen', [[ly + 0.012, z0 + 0.044, 0.008], [ly + 0.028, z0 + 0.038, 0.008], [ly + 0.044, z0 + 0.042, 0.007]].map(([y, z, w]) => [[cx - w, y, z - 0.0018], [cx + w * 0.7, y, z - 0.0018], [cx + w * 0.7, y, z + 0.0018], [cx - w, y, z + 0.0018]]), true));
  }
  // Furniture: guard, trigger, ramrod and its pipes.
  const gy = g.long ? 0.004 : 0.018, gz = g.long ? 0.005 : 0.03;
  add(trim, bar(s, [[0, gy + 0.004, gz + 0.055], [0, gy - 0.022, gz + 0.042], [0, gy - 0.03, gz + 0.016], [0, gy - 0.02, gz - 0.008], [0, gy - 0.002, gz - (g.long ? 0.03 : 0.012)]], 0.003));
  add('steel', bar(s, [[0, gy + 0.004, gz + 0.022], [0, gy - 0.01, gz + 0.02], [0, gy - 0.021, gz + 0.026]], 0.0024));
  const ry = by - r - (g.long ? 0.012 : 0.0125);
  add(wood === 'ebony' ? 'walnut' : 'ebony', lathe(s, 'ramrod', [[z0 + 0.1, 0.0036], [end - 0.03, 0.0036], [end - 0.026, 0.0055], [end - 0.012, 0.0055]], { y: ry, n: 8 }));
  for (const u of g.long ? [0.35, 0.58, 0.8] : [0.62]) if (z0 + g.len * u < fore) add(trim, lathe(s, 'band', [[z0 + g.len * u, 0.001], [z0 + g.len * u, r * 1.3], [z0 + g.len * u + (g.long ? 0.012 : 0.016), r * 1.3], [z0 + g.len * u + (g.long ? 0.012 : 0.016), 0.001]], { y: by - r * 0.28, flat: 1.28 }));
  if (g.bayonet) add('steel', block(s, 'lug', 0.006, 0.006, 0.01, [0, by - r * 1.3, end - 0.03]));
  if (g.fine) for (const e of [-1, 1]) add('gilt', ball(s, 'escutcheon', 0.02, [e * 0.0158, -0.022, -0.018], [0.2, 1.3, 0.8]));
}

export function buildWeaponMesh(scene, itemId = 'cutlass', { namePrefix = 'wpn' } = {}) {
  const root = new TransformNode(`weapon_${namePrefix}_${itemId}`, scene), parts = new Map();
  const put = (key, mesh) => { if (!parts.has(key)) parts.set(key, []); parts.get(key).push(mesh); };
  const g = GUNS[itemId];
  if (g) { gun(scene, put, g); if (g.pair) gun(scene, put, { ...g, pair: false }, -0.062); } else (SWORDS[itemId] || SWORDS.cutlass)(scene, put);
  for (const [key, list] of parts) {
    if (list.length === 1) list[0].bakeCurrentTransformIntoVertices();
    const mesh = list.length > 1 ? Mesh.MergeMeshes(list, true, true) : list[0], [hex, metal, rough, glow] = PALETTE[key];
    mesh.name = `${itemId}_${key}`; mesh.material = wMat(scene, key, hex, metal, rough, glow); mesh.isPickable = false; mesh.parent = root;
  }
  root.metadata = { itemId, weapon: true };
  return root;
}

/**
 * World frame of a closed hand, read from the knuckles so it fits any rig.
 * `at(bone)` gives world positions of hand, middle_01, index_01 and pinky_01.
 * 'sword': +Z out past the thumb, +X (the edge) along the knuckles.
 * 'gun': +Z along the knuckles, +Y toward the thumb.
 * 'cradle' (off hand under a barrel): +Z toward the thumb, +Y out of the palm.
 */
export function gripFrameFrom(at, kind = 'sword', side = 'r') {
  const wrist = at('hand'), mid = at('middle_01'), knuckles = mid.subtract(wrist).normalize();
  const thumb = at('index_01').subtract(at('pinky_01')); thumb.subtractInPlace(knuckles.scale(Vector3.Dot(thumb, knuckles))).normalize();
  // Out of the palm: to the left of a right hand held thumb up, and mirrored.
  const palm = Vector3.Cross(knuckles, thumb).scaleInPlace(side === 'r' ? 1 : -1), o = Vector3.Lerp(wrist, mid, 0.86).addInPlace(palm.scale(0.026));
  let X, Y, Z;
  if (kind === 'gun') { Z = knuckles.add(thumb.scale(0.14)).normalize(); X = palm.scale(-1); Y = Vector3.Cross(Z, X); }
  else if (kind === 'cradle') { Z = thumb; Y = palm; X = Vector3.Cross(Y, Z); }
  else { Z = thumb.add(knuckles.scale(0.32)).normalize(); Y = palm.scale(-1); X = Vector3.Cross(Y, Z); }
  return Matrix.FromValues(X.x, X.y, X.z, 0, Y.x, Y.y, Y.z, 0, Z.x, Z.y, Z.z, 0, o.x, o.y, o.z, 1);
}
