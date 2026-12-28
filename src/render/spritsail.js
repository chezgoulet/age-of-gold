/**
 * The spritsail, rolled up under its yard: canvas gathered between lashings.
 * The scans' own was a smooth grey tube, open at the end, and is left out.
 * Yards as [half length, height, along], in each hull's metres.
 */
const YARD = { fluyt: [2.75, 4.565, 11.03, 0.8], galleon: [3.35, 6.42, 17, 1], merchant: [3.35, 6.42, 17, 1], frigate: [3.35, 6.42, 18.36, 1] };
const AROUND = 14, STEP = 0.07, ROPE = [0.3, 0.22, 0.13, 1], WHITE = [1, 1, 1, 1];

/** The scan's painted bundle, by the patch of paint nothing else uses. */
export const scannedRoll = (u, v) => u > 0.335 && u < 0.675 && v > 0.07 && v < 0.145;

export function spritsailRoll(hull) {
  const [half, top, along, big] = YARD[hull], out = { positions: [], normals: [], uvs: [], colors: [], indices: [] }, n = Math.round(half * 2 / STEP), ties = 9;
  const skin = (cols, rows, at, col, uv) => { // a grid of points, its normals taken from its own shape
    const o = out.positions.length / 3, P = [];
    for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) { const p = at(i / cols, j / rows * Math.PI * 2); P.push(p); out.positions.push(...p); out.colors.push(...col); out.uvs.push(...uv(i / cols, j / rows)); }
    const q = (i, j) => P[Math.max(0, Math.min(cols, i)) * (rows + 1) + (j + rows) % rows];
    for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) {
      const a = q(i + 1, j), b = q(i - 1, j), c = q(i, j + 1), d = q(i, j - 1), e = a.map((v, k) => v - b[k]), f = c.map((v, k) => v - d[k]);
      const m = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...m) || 1; out.normals.push(...m.map((v) => v / l));
      if (i < cols && j < rows) { const k = o + i * (rows + 1) + j; out.indices.push(k, k + 1, k + rows + 1, k + 1, k + rows + 2, k + rows + 1); }
    }
  };
  const girth = (t) => { const s = Math.min(1, Math.min(t, 1 - t) * 14); return big * (0.085 + 0.095 * Math.sin(Math.PI * t) ** 0.7) * Math.sqrt(1 - (1 - s) ** 2); };
  const pinch = (t) => 0.66 + 0.34 * Math.abs(Math.sin(Math.PI * t * (ties + 1))) ** 0.55, x = (t) => (t * 2 - 1) * half, hang = (t) => top - 0.1 * big - girth(t) * pinch(t) * 0.9;
  skin(n, AROUND, (t, a) => {
    const r = girth(t) * pinch(t) * (1 + 0.10 * Math.sin(a * 4 + t * 23) + 0.06 * Math.sin(a * 7 - t * 61)), sag = Math.cos(a) < 0 ? 1.18 : 0.9;
    return [x(t), hang(t) + Math.cos(a) * r * sag, along + Math.sin(a) * r];
  }, WHITE, (t, v) => [0.02 + v * 0.16, 0.05 + t * 0.9]);
  for (let k = 1; k <= ties; k++) { // a turn of line round sail and yard together
    const t = k / (ties + 1), r = girth(t) * pinch(t), low = hang(t) - r * 1.25, high = top + 0.12 * big, mid = (low + high) / 2, tall = (high - low) / 2, wide = Math.max(r * 1.12, 0.12 * big);
    skin(12, 5, (u, a) => { const g = u * Math.PI * 2, o = 1 + Math.cos(a) * 0.016 / wide; return [x(t) + Math.sin(a) * 0.016, mid + Math.cos(g) * tall * o, along + Math.sin(g) * wide * o]; }, ROPE, () => [0.1, 0.5]);
  }
  return out;
}
