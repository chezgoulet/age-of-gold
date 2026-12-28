/**
 * Where a hull's gunports are, and the guns run out of them.
 * The scanned hulls have their ports painted shut: these are read off the paint,
 * in the hull's own metres, as [along, height, round], the main battery first.
 */
const ROWS = {
  frigate: [
    [[-11.53, 4.16], [-8.74, 3.8], [-5.93, 3.53], [-3.05, 3.4], [-0.19, 3.3], [2.48, 3.3], [4.97, 3.25], [7.45, 3.25], [9.95, 3.28]],
    [[-10.2, 2.2], [-7.35, 1.86], [-4.5, 1.68], [-1.63, 1.6], [1.1, 1.58], [3.7, 1.6], [6.2, 1.65], [8.7, 1.78]], // three painted, the rest cut to match for a two-decker
    [[-8.74, 5.19, 1], [-6.92, 4.98, 1], [7.7, 4.95, 1], [-5.29, 5.65, 1], [10.6, 5, 1], [-7.9, 6, 1], [-12.6, 6.8, 1]], // round ports in the upperworks, with no lids
  ],
  galleon: [
    [[-6.6, 2.04], [-4.27, 1.88], [-1.94, 1.8], [0.54, 1.77], [2.99, 1.84], [5.35, 1.95]],
    [[-7.62, 3.72], [-5.26, 3.38], [-3.2, 3.19], [-0.75, 3.04], [1.7, 2.99], [4.24, 3.06], [6.47, 3.23]],
  ],
  merchant: [
    [[-6.63, 2.02], [-4.33, 1.8], [-1.97, 1.7], [0.48, 1.68], [2.92, 1.72], [5.3, 1.8]],
    [[-7.65, 3.59], [-5.3, 3.31], [-3.25, 3.1], [-0.78, 2.91], [1.66, 2.86], [4.18, 2.91], [6.43, 3.04]],
  ],
  // No ports are painted on the fluyt: hers are cut between the wales.
  fluyt: [[[-6.6, 1.5], [-5.2, 1.34], [-3.8, 1.22], [-2.4, 1.13], [-1, 1.08], [0.4, 1.07], [1.8, 1.09], [3.2, 1.13]]],
};
const HALF = { frigate: 0.27, galleon: 0.3, merchant: 0.3, fluyt: 0.2 };

/** The ports a ship with this many guns a side opens: her main battery, then what is left over from the other deck. */
export function portsFor(hull, perSide) {
  const out = []; let left = perSide;
  for (const row of ROWS[hull]) { const n = Math.min(left, row.length); for (let i = 0; i < n; i++) out.push(row[Math.floor((i + 0.5) * row.length / n)]); left -= n; }
  return out;
}

/** How far out the planking stands at the corners of every port, both sides, from the hull's own triangles. */
export function measurePorts(hull, meshes) {
  const h = HALF[hull] + 0.07, pts = [];
  for (const row of ROWS[hull]) for (const p of row) for (const s of [-1, 1]) { const at = { p, s, x: Array(9).fill(0) }; at.c = [[p[0] - h, p[1] - h], [p[0] + h, p[1] - h], [p[0] + h, p[1] + h], [p[0] - h, p[1] + h], [p[0], p[1] - h * 0.7], [p[0] + h * 0.7, p[1]], [p[0], p[1] + h * 0.7], [p[0] - h * 0.7, p[1]], p]; pts.push(at); }
  for (const { positions: P, indices: I } of meshes) for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, z0 = Math.min(P[a + 2], P[b + 2], P[c + 2]), z1 = Math.max(P[a + 2], P[b + 2], P[c + 2]), y0 = Math.min(P[a + 1], P[b + 1], P[c + 1]), y1 = Math.max(P[a + 1], P[b + 1], P[c + 1]);
    if (y1 < 0.5 || y0 > 7.5) continue;
    const det = (P[b + 1] - P[c + 1]) * (P[a + 2] - P[c + 2]) + (P[c + 2] - P[b + 2]) * (P[a + 1] - P[c + 1]); if (Math.abs(det) < 1e-9) continue;
    for (const q of pts) {
      if (z1 < q.p[0] - h || z0 > q.p[0] + h || y1 < q.p[1] - h || y0 > q.p[1] + h) continue;
      for (let k = 0; k < 9; k++) {
        const [z, y] = q.c[k], u = ((P[b + 1] - P[c + 1]) * (z - P[c + 2]) + (P[c + 2] - P[b + 2]) * (y - P[c + 1])) / det, v = ((P[c + 1] - P[a + 1]) * (z - P[c + 2]) + (P[a + 2] - P[c + 2]) * (y - P[c + 1])) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const x = (P[a] * u + P[b] * v + P[c] * (1 - u - v)) * q.s; if (x > q.x[k]) q.x[k] = x;
      }
    }
  }
  const map = new Map();
  for (const q of pts) {
    const m = [...q.x].sort((a, b) => a - b), hold = q.x.map((x) => Math.max(m[4] - 0.16, Math.min(m[4] + 0.16, x))), [a, b, c, d, lo, r, hi, l, o] = hold; // a ladder or an anchor in the way is not planking
    const bulge = Math.max(0, o - (a + b + c + d) / 4, lo - (a + b) / 2, r - (b + c) / 2, hi - (c + d) / 2, l - (a + d) / 2); // stand clear of any wale between the corners
    map.set(`${q.p[0]}/${q.s}`, [a, b, c, d].map((x) => x + Math.min(0.16, bulge)));
  }
  return map;
}

const IRON = [0.035, 0.037, 0.042, 1], BORE = [0.004, 0.004, 0.004, 1], OAK = [0.07, 0.04, 0.022, 1], RED = [0.2, 0.03, 0.018, 1];
/** Open ports, lids triced up, and the guns: one mesh's worth of vertices, and the muzzles by side. */
export function gunGeometry(hull, ports, reach) {
  const positions = [], normals = [], colors = [], indices = [], muzzles = { [-1]: [], 1: [] }, half = HALF[hull];
  const tri = (a, b, c, n, col) => { // wound to face along n, as Babylon reckons it
    const e = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], f = [c[0] - b[0], c[1] - b[1], c[2] - b[2]], m = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const g = Array.isArray(n[0]) ? n : [n, n, n], fwd = m[0] * g[0][0] + m[1] * g[0][1] + m[2] * g[0][2] >= 0, o = positions.length / 3;
    [a, b, c].forEach((p, i) => { positions.push(...p); normals.push(...g[i]); colors.push(...col); }); indices.push(o, o + (fwd ? 1 : 2), o + (fwd ? 2 : 1));
  };
  // Eight corners: four of one face in turn, then the four behind them.
  const block = (p, col, inner = col) => {
    const mid = [0, 1, 2].map((k) => p.reduce((t, q) => t + q[k], 0) / 8);
    [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]].forEach((f, i) => {
      const [a, b, c, d] = f.map((j) => p[j]), e = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], g = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
      let n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]]; const L = Math.hypot(...n) || 1, out = n[0] * (a[0] - mid[0]) + n[1] * (a[1] - mid[1]) + n[2] * (a[2] - mid[2]) < 0 ? -1 : 1; n = n.map((v) => v * out / L);
      tri(a, b, c, n, i ? col : inner); tri(a, c, d, n, i ? col : inner);
    });
  };
  for (const [z, y, round] of ports) for (const s of [-1, 1]) {
    const X = reach.get(`${z}/${s}`), at = (u, v, out) => { const a = (u / (half + 0.07) + 1) / 2, b = (v / (half + 0.07) + 1) / 2; return [s * (X[0] * (1 - a) * (1 - b) + X[1] * a * (1 - b) + X[2] * a * b + X[3] * (1 - a) * b + out), y + v, z + u]; };
    if (!round) {
      const w = half + 0.06, q = [at(-half, -half, 0.055), at(half, -half, 0.055), at(half, half, 0.055), at(-half, half, 0.055)];
      tri(q[0], q[1], q[2], [s, 0, 0], BORE); tri(q[0], q[2], q[3], [s, 0, 0], BORE);
      for (const [u0, v0, u1, v1] of [[-w, -w, w, -half], [-w, half, w, w], [-w, -half, -half, half], [half, -half, w, half]]) block([...[0.085, -0.08].flatMap((o) => [at(u0, v0, o), at(u1, v0, o), at(u1, v1, o), at(u0, v1, o)])], OAK);
      // The lid, triced up: boards with a seam between them, two iron straps from the hinges, and the ring it is hauled shut by.
      const [l, r] = [at(-half, half + 0.03, 0.07), at(half, half + 0.03, 0.07)], span = half * 1.8, on = (u, o, h) => [l[0] + (r[0] - l[0]) * u + s * o, l[1] + (r[1] - l[1]) * u + o * 0.42 + h, l[2] + (r[2] - l[2]) * u];
      const slab = (u0, u1, o0, o1, h0, h1, col, inner) => block([on(u0, o0, h0), on(u1, o0, h0), on(u1, o1, h0), on(u0, o1, h0), on(u0, o0, h1), on(u1, o0, h1), on(u1, o1, h1), on(u0, o1, h1)], col, inner);
      for (let k = 0; k < 4; k++) { const shade = [1.35, 1.05, 1.5, 1.15][(k + Math.round(Math.abs(z) * 3)) % 4], o0 = span * k / 4 + (k ? 0.006 : 0), o1 = span * (k + 1) / 4 - 0.006; slab(0, 1, o0, o1, 0.012, 0.055, OAK.map((v, c) => (c === 3 ? v : v * shade)), RED); }
      slab(0.03, 0.97, 0.01, span - 0.01, 0, 0.014, RED, RED); for (const u of [0.2, 0.8]) slab(u - 0.045, u + 0.045, -0.02, span * 0.86, 0.055, 0.068, IRON); slab(0.455, 0.545, span * 0.8, span * 0.88, 0.055, 0.085, IRON);
    }
    // The gun: [how far out, how thick], with its muzzle swell, and the bore.
    const x0 = at(0, 0, 0)[0] * s, cy = round ? y : y - half * 0.12, N = 10, prof = [[-0.12, 0.135], [0.38, 0.112], [0.46, 0.112], [0.55, 0.15], [0.62, 0.135], [0.62, 0.07], [0.56, 0.0]];
    const ring = ([o, rad], i) => { const a = i / N * Math.PI * 2; return [s * (x0 + o), cy + Math.sin(a) * rad, z + Math.cos(a) * rad]; };
    for (let k = 0; k < prof.length - 1; k++) for (let i = 0; i < N; i++) {
      const A = prof[k], B = prof[k + 1], n = [i, i + 1].map((j) => { const a = j / N * Math.PI * 2; return k < 4 ? [0, Math.sin(a), Math.cos(a)] : [s, 0, 0]; }), col = k > 4 ? BORE : IRON;
      if (B[1]) tri(ring(A, i), ring(B, i), ring(B, i + 1), [n[0], n[0], n[1]], col); tri(ring(A, i), ring(B, i + 1), ring(A, i + 1), [n[0], n[1], n[1]], col);
    }
    muzzles[s].push([x0 + 0.62, cy, z]);
  }
  return { positions, normals, colors, indices, muzzles };
}
