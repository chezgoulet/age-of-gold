// The captain's chart: an ink-and-wash sheet drawn from the real coastlines.
import { KIN, KIN_IDS, isHome, kinKnown, kinPlace, bearing } from '../sim/kin.js';
import { markedSail } from '../sim/landmarks.js';
import { WORLD } from '../sim/config.js';
import { CITIES } from '../sim/content.js';
import { portPosition, cityPosition, landDistance, isIsle, projectLonLat } from '../sim/geography.js';
import { knownMaps, treasureWorldPos } from '../sim/treasure.js';
import { questMarkers } from '../sim/quests.js';
import { HURRICANE } from '../sim/hurricane.js';
import { terrainParams, coastDistance, countryAt } from '../render/terrain.js';
import { landMask, tinted } from './landmask.js';
import { STREAMS } from '../sim/currents.js';
import { RNG } from '../core/rng.js';
import { say } from '../core/i18n.js';

const INK = '#4a3320', FLAG = { England: '#a8342c', France: '#2f5597', Spain: '#c08a1e', Netherlands: '#c4641c', Pirate: '#2b2522', Native: '#4f7a3c' }, TAU = Math.PI * 2;
const coasts = new Map();
export function coastline(port) {
  if (coasts.has(port.id)) return coasts.get(port.id);
  // The surveyed outline, drawn as an engraver draws it: every cape a little bolder than it is.
  const t = terrainParams(port), out = [], r = new RNG(port.id, 'engraver'), f = () => r.float(0, TAU), wave = [[2, r.float(0.1, 0.24), f()], [3, r.float(0.05, 0.15), f()], [5, r.float(0.03, 0.08), f()], [9, r.float(0.02, 0.045), f()], [17, 0.02, f()], [31, 0.012, f()]];
  const long = r.float(0.78, 1), lean = f(), N = 180;
  for (let i = 0; i < N; i++) {
    const a = i / N * TAU; let lo = 0, hi = t.islandRadius * 1.35;
    for (let k = 0; k < 11; k++) { const m = (lo + hi) / 2; if (coastDistance(t, Math.cos(a) * m, Math.sin(a) * m) > 0) lo = m; else hi = m; }
    const mouth = Math.max(0, 1 - Math.abs(a - Math.PI / 2) / 0.75), shore = t.islandRadius * 0.86; let q = lo + (Math.max(lo, shore) - lo) * 0.62 * (mouth > 0 ? 1 : 0); // the harbour is a bite, not a wedge
    for (const [n, h, o] of wave) q *= 1 + Math.sin(a * n + o) * h * (1 - mouth * 0.7);
    const c = Math.cos(a - lean), z = Math.sin(a - lean); q *= Math.min(1.22, 1 / Math.hypot(c * long, z / long) * 1.02);
    out.push([Math.cos(a) * q, Math.sin(a) * q]);
  }
  out.islets = Array.from({ length: r.int(0, 4) }, () => { const a = r.float(Math.PI * 0.75, Math.PI * 2.25), d = t.islandRadius * r.float(1.22, 1.5); return { x: Math.cos(a) * d, y: Math.sin(a) * d, r: t.islandRadius * r.float(0.05, 0.11), s: r.float(0.6, 1.5), t: f() }; });
  coasts.set(port.id, out); return out;
}

/** Where a place in the world lies on a chart so wide and so high. */
export function chartAt(p, w, h) { const W = 1650, H = 1188, M = 34; return { x: (M + p.x / WORLD.xMax * (W - M * 2)) * w / W, y: (H - M - p.z / WORLD.zMax * (H - M * 2)) * h / H }; }
export function drawChart(canvas, world) {
  const c = canvas.getContext('2d'), W = canvas.width, H = canvas.height, M = 34, r = new RNG('chart', 'paper');
  const X = (x) => M + x / WORLD.xMax * (W - M * 2), Y = (z) => H - M - z / WORLD.zMax * (H - M * 2), k = (W - M * 2) / WORLD.xMax;
  // Paper: warm wash, foxing and folds.
  const g = c.createRadialGradient(W / 2, H / 2, H * 0.2, W / 2, H / 2, W * 0.68); g.addColorStop(0, '#ecdcb6'); g.addColorStop(0.75, '#dcc595'); g.addColorStop(1, '#b8945c'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  for (let i = 0; i < 160; i++) { const s = r.float(2, 46); c.fillStyle = `rgba(120,78,36,${r.float(0.01, 0.045)})`; c.beginPath(); c.arc(r.float(0, W), r.float(0, H), s, 0, TAU); c.fill(); }
  for (const f of [1 / 3, 2 / 3]) { c.fillStyle = 'rgba(90,58,26,.10)'; c.fillRect(W * f, 0, 3, H); c.fillStyle = 'rgba(255,244,214,.22)'; c.fillRect(W * f + 3, 0, 3, H); }
  // Rhumb lines from the rose.
  const rx = W * 0.105, ry = H * 0.74; c.save(); c.beginPath(); c.rect(M, M, W - M * 2, H - M * 2); c.clip(); c.lineWidth = 1;
  for (let i = 0; i < 32; i++) { const a = i / 32 * TAU; c.strokeStyle = i % 4 ? 'rgba(74,51,32,.10)' : 'rgba(146,52,34,.20)'; c.beginPath(); c.moveTo(rx, ry); c.lineTo(rx + Math.cos(a) * W * 1.2, ry + Math.sin(a) * W * 1.2); c.stroke(); }
  // The great currents, feathered along their run and named.
  c.strokeStyle = c.fillStyle = 'rgba(52,84,104,.62)'; c.lineWidth = 2; c.lineCap = 'round'; c.textAlign = 'center';
  for (const s of STREAMS) for (let i = 1; i < s.pts.length; i++) {
    const a = s.pts[i - 1], b = s.pts[i], l = Math.hypot(b.x - a.x, b.z - a.z), t = Math.atan2(-(b.z - a.z), b.x - a.x), n = Math.max(1, Math.round(l / 420));
    for (let j = 0; j < n; j++) { const f = (j + 0.5) / n; c.save(); c.translate(X(a.x + (b.x - a.x) * f), Y(a.z + (b.z - a.z) * f)); c.rotate(t); c.beginPath(); c.moveTo(-17, 0); c.quadraticCurveTo(-5, -5, 13, 0); c.moveTo(6, -5); c.lineTo(13, 0); c.lineTo(6, 5); c.stroke(); c.restore(); }
    if (i === s.pts.length - 2) { c.save(); c.translate(X((a.x + b.x) / 2), Y((a.z + b.z) / 2)); let q = t; if (Math.abs(q) > Math.PI / 2) q += Math.PI; c.rotate(q); c.font = 'italic 17px Georgia'; c.fillText(s.name, 0, -15); c.restore(); }
  }
  c.textAlign = 'left';
  const ports = Object.values(world.ports), land = landMask(coastline), LW = X(WORLD.xMax) - X(0), LH = Y(0) - Y(WORLD.zMax), stamp = (colour, dx, dy) => c.drawImage(tinted(land, colour), M + dx, M + dy, LW, LH);
  // Shoal lines all round the coasts, the ink of the shore itself, then the land.
  for (const [d, a] of [[13, 0.045], [8.5, 0.07], [4.5, 0.11]]) { c.globalAlpha = a; for (let i = 0; i < 14; i++) stamp('#4a3320', Math.cos(i / 14 * TAU) * d, Math.sin(i / 14 * TAU) * d); }
  c.globalAlpha = 1; for (let i = 0; i < 8; i++) stamp(INK, Math.cos(i / 8 * TAU) * 1.7, Math.sin(i / 8 * TAU) * 1.7); stamp('#d3bb82', 0, 0);
  // The country behind: hills where it is high, trees where it is not.
  const hills = new RNG('chart', 'hills'); c.lineWidth = 1.2;
  for (let z = 200; z < WORLD.zMax; z += 330) for (let x = 200; x < WORLD.xMax; x += 330) {
    const px = x + hills.float(-130, 130), pz = z + hills.float(-130, 130), roll = hills.next(), s0 = hills.float(0.8, 1.25); if (landDistance(px, pz) < 130) continue;
    const q = countryAt(px, pz), up = q.up, hx = X(px), hy = Y(pz);
    if (up > 45 || (q.h > 26 && roll < 0.8)) { const s = s0 * (up > 45 ? 6 + Math.min(420, up) * 0.03 : 4 + q.h * 0.055); c.strokeStyle = 'rgba(74,51,32,.62)'; c.beginPath(); c.moveTo(hx - s, hy + s * 0.6); c.quadraticCurveTo(hx - s * 0.2, hy - s * 0.95, hx + s, hy + s * 0.6); c.moveTo(hx + s * 0.15, hy - s * 0.15); c.lineTo(hx + s * 0.42, hy + s * 0.5); c.moveTo(hx + s * 0.35, hy); c.lineTo(hx + s * 0.62, hy + s * 0.52); c.stroke(); }
    else if (roll < 0.62) { c.strokeStyle = 'rgba(84,98,48,.6)'; c.beginPath(); c.arc(hx, hy - 2.4, 2.6 * s0, Math.PI * 0.85, Math.PI * 2.15); c.moveTo(hx, hy - 1); c.lineTo(hx, hy + 3.4); c.stroke(); }
  }
  c.lineWidth = 1.5; for (const p of ports) if (isIsle(p.id)) { const at = portPosition(p); c.fillStyle = '#d3bb82'; c.strokeStyle = INK; for (const q of coastline(p).islets) { c.beginPath(); c.ellipse(X(at.x) + q.x * k, Y(at.z) - q.y * k, q.r * k * q.s, q.r * k, q.t, 0, TAU); c.fill(); c.stroke(); } }
  // Lands and seas, spaced out as an engraver spaces them.
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const [name, lon, lat, size, turn, sea] of [['Gulf of Mexico', -91.3, 25.2, 34, 0, 1], ['Caribbean Sea', -73.2, 13.6, 34, 0, 1], ['The Western Ocean', -68.6, 27.4, 36, 0, 1], ['The South Sea', -88.6, 10.4, 24, 0, 1], ['New Spain', -94.6, 17.0, 23, 0, 0], ['Florida', -84.6, 31.7, 26, 0, 0], ['Cuba', -78.7, 21.75, 24, 0.33, 0], ['Hispaniola', -70.35, 19.05, 14, 0, 0], ['Yucatan', -89.1, 18.45, 18, 0, 0], ['Honduras', -86.2, 14.2, 22, 0, 0], ['Tierra Firme', -73.4, 7.5, 24, 0, 0], ['Venezuela', -65.6, 7.5, 26, 0, 0]]) {
    const o = projectLonLat(lon, lat); c.save(); c.translate(X(o.x), Y(o.z)); c.rotate(turn); c.font = `${sea ? 'italic ' : '600 '}${size}px Georgia`; c.letterSpacing = sea ? '3px' : '5px'; c.fillStyle = sea ? 'rgba(52,84,104,.72)' : 'rgba(92,62,34,.62)'; const t = say(name); c.fillText(sea ? t : t.toUpperCase(), 0, 0); c.restore();
  }
  c.textAlign = 'left';
  // Names, pushed clear of one another.
  // The captain's own cross and the rings round where they are bound are kept clear, and those towns are named first.
  const boxes = [], bound = questMarkers(world).map((m) => m.pos), here = world.playerPos, ringed = (p) => { const at = portPosition(p); return bound.some((q) => Math.hypot(q.x - at.x, q.z - at.z) * k < 12) ? 1 : 0; }; c.textBaseline = 'middle';
  if (here) boxes.push([X(here.x) - 12, Y(here.z) - 12, 24, 24]); for (const q of bound) boxes.push([X(q.x) - 25, Y(q.z) - 22, 50, 44]);
  for (const p of [...ports].sort((a, b) => ringed(b) - ringed(a) || (b.size || 1) - (a.size || 1))) {
    const at = portPosition(p), x = X(at.x), y = Y(at.z), big = p.type === 'port'; c.font = big ? '600 19px Georgia' : 'italic 16px Georgia'; const w = c.measureText(p.name).width;
    c.fillStyle = FLAG[p.owner] || INK; c.beginPath(); c.arc(x, y, big ? 5.5 : 4, 0, TAU); c.fill(); c.strokeStyle = '#f4e8c8'; c.lineWidth = 1.5; c.stroke();
    let best = null; for (const [dx, dy] of [[12, 0], [-w - 12, 0], [-w / 2, 21], [-w / 2, -21], [12, 19], [-w - 12, 19], [12, -19], [-w - 12, -19], [-w / 2, 40], [-w / 2, -40], [30, 0], [-w - 30, 0], [28, 24], [-w - 28, 24], [28, -24], [-w - 28, -24]]) {
      const b = [x + dx, y + dy - 10, w, 20], out = b[0] < M || b[0] + w > W - M || b[1] < M || b[1] > H - M - 20, hits = boxes.filter((q) => b[0] < q[0] + q[2] && q[0] < b[0] + b[2] && b[1] < q[1] + q[3] && q[1] < b[1] + b[3]).length + (out ? 5 : 0);
      if (!best || hits < best.hits) best = { b, hits }; if (!hits) break;
    }
    boxes.push(best.b, [x - 6, y - 6, 12, 12]); c.lineWidth = 4; c.lineJoin = 'round'; c.strokeStyle = 'rgba(232,214,172,.9)'; c.strokeText(p.name, best.b[0], best.b[1] + 10); c.fillStyle = '#33210f'; c.fillText(p.name, best.b[0], best.b[1] + 10);
  }
  for (const q of CITIES) { if (!world.cityState?.[q.id]?.discovered) continue; const at = cityPosition(q), x = X(at.x), y = Y(at.z); c.strokeStyle = c.fillStyle = '#92341f'; c.lineWidth = 2; c.beginPath(); c.moveTo(x - 11, y + 7); c.lineTo(x, y - 10); c.lineTo(x + 11, y + 7); c.closePath(); c.moveTo(x - 6, y); c.lineTo(x + 6, y); c.stroke(); c.font = 'italic 17px Georgia'; c.fillText(q.name.split(',')[0], x + 15, y); }
  // Word of the family: a line from every town that had any, and a ring once there is no doubt.
  for (const id of KIN_IDS) {
    if (!world.player?.family || isHome(world, id)) continue; const ink = '#7a2f63', name = KIN[id].name; c.save(); c.beginPath(); c.rect(M, M, W - M * 2, H - M * 2); c.clip(); c.strokeStyle = c.fillStyle = ink; c.font = 'italic 600 20px Georgia'; c.textAlign = 'center';
    if (kinKnown(world, id)) { const at = portPosition(world.ports[kinPlace(world, id)]), x = X(at.x), y = Y(at.z) + 6; c.lineWidth = 3; c.beginPath(); c.ellipse(x, y, 24, 20, -0.2, 0, TAU); c.stroke(); c.lineWidth = 4; c.strokeStyle = 'rgba(232,214,172,.9)'; c.strokeText(name, x, y + 36); c.fillText(name, x, y + 36); }
    else for (const from of world.player.family[id].notes || []) {
      const b = bearing(world, id, from), p = portPosition(world.ports[from]), x = X(p.x), y = Y(p.z) + 6, len = [0.2, 0.42, 1][b.reach] * W, ux = Math.sin(b.a), uy = -Math.cos(b.a);
      c.setLineDash(id === 'mother' ? [12, 7] : [3, 6]); c.lineWidth = 2.5; c.beginPath(); c.moveTo(x + ux * 14, y + uy * 14); c.lineTo(x + ux * len, y + uy * len); c.stroke(); c.setLineDash([]);
      const q = Math.min(len * 0.5, 150); c.save(); c.translate(x + ux * q, y + uy * q); let t = Math.atan2(uy, ux); if (Math.abs(t) > Math.PI / 2) t += Math.PI; c.rotate(t); c.lineWidth = 4; c.strokeStyle = 'rgba(232,214,172,.9)'; c.strokeText(name, 0, -9); c.fillText(name, 0, -9); c.restore();
    }
    c.restore();
  }
  // What this captain can see and reckon: sails in sight, and hoards with a map in hand.
  // Where the captain is bound: a red ring in fresh ink, and a dashed course to it.
  for (const m of questMarkers(world)) {
    const x = X(m.pos.x), y = Y(m.pos.z), o = world.playerPos; c.save(); c.strokeStyle = '#a01c14'; c.lineWidth = 3.5; c.beginPath(); c.ellipse(x, y, 19, 17, 0.2, 0, TAU); c.stroke(); c.lineWidth = 1.5; c.beginPath(); c.ellipse(x, y, 25, 22, -0.3, 0.4, TAU); c.stroke();
    if (m.kind === 'voyage' && o) { const ox = X(o.x), oy = Y(o.z), d = Math.hypot(ox - x, oy - y); if (d > 34) { c.setLineDash([7, 6]); c.lineWidth = 2.5; c.beginPath(); c.moveTo(ox, oy); c.lineTo(x + (ox - x) / d * 24, y + (oy - y) / d * 24); c.stroke(); } } c.restore();
  }
  const mods = world.modifiers || {}, me = world.playerPos;
  if (me) for (const e of world.entities || []) {
    if (!e.alive || (Math.hypot(e.x - me.x, e.z - me.z) > 600 * Math.max(1, mods.sight || 1) && !markedSail(world, e.id))) continue;
    const x = X(e.x), y = Y(e.z); c.fillStyle = mods.charts ? FLAG[e.nation] || INK : INK; c.beginPath(); c.moveTo(x, y - 9); c.lineTo(x + 6, y + 3); c.lineTo(x - 6, y + 3); c.closePath(); c.fill();
    if (mods.charts && e.name) { c.font = 'italic 13px Georgia'; c.fillText(e.name, x + 9, y); }
  }
  if (mods.treasure) for (const m of knownMaps(world)) {
    if (!m.treasure || world.treasureState?.[m.treasureId]?.found) continue; const q = treasureWorldPos(m.treasure), x = X(q.x), y = Y(q.z);
    c.strokeStyle = c.fillStyle = '#a01c14'; c.lineWidth = 3; c.beginPath(); c.moveTo(x - 7, y - 7); c.lineTo(x + 7, y + 7); c.moveTo(x + 7, y - 7); c.lineTo(x - 7, y + 7); c.stroke(); c.font = 'italic 15px Georgia'; c.fillText(m.treasure.name, x + 11, y);
  }
  const h = world.weather?.hurricane;
  if (h) { const x = X(h.x), y = Y(h.z), R = HURRICANE.reach * k; c.fillStyle = 'rgba(48,60,72,.16)'; c.beginPath(); c.arc(x, y, R, 0, TAU); c.fill(); c.strokeStyle = 'rgba(38,46,58,.8)'; for (let a = 0; a < 4; a++) { c.lineWidth = 3.4 - a * 0.4; c.beginPath(); for (let i = 0; i <= 30; i++) { const t = i / 30, q = a * TAU / 4 + t * 3.4, d = 9 + t * R * 0.8; c.lineTo(x + Math.cos(q) * d, y + Math.sin(q) * d); } c.stroke(); } c.font = 'italic 600 21px Georgia'; c.fillStyle = '#26303c'; c.fillText(h.name, x - c.measureText(h.name).width / 2, y - R * 0.88); }
  // Compass rose.
  c.save(); c.translate(rx, ry); for (let i = 0; i < 16; i++) { const L = i % 4 === 0 ? 74 : i % 2 === 0 ? 50 : 32; c.save(); c.rotate(i / 16 * TAU); for (const e of [-1, 1]) { c.beginPath(); c.moveTo(0, -L); c.lineTo(e * L * 0.13, -L * 0.2); c.lineTo(0, 0); c.closePath(); c.fillStyle = e > 0 ? '#92341f' : '#e8d6aa'; c.fill(); c.strokeStyle = INK; c.lineWidth = 0.9; c.stroke(); } c.restore(); }
  c.fillStyle = INK; c.font = '600 24px Georgia'; c.textAlign = 'center'; c.fillText('N', 0, -90); c.restore();
  const p = world.playerPos || (world.flags?.atPort && portPosition(world.ports[world.flags.atPort]));
  if (p) { const x = Math.max(M, Math.min(W - M, X(p.x))), y = Math.max(M, Math.min(H - M, Y(p.z))); c.strokeStyle = '#a01c14'; c.lineWidth = 4.5; c.lineCap = 'round'; c.beginPath(); c.moveTo(x - 9, y - 9); c.lineTo(x + 9, y + 9); c.moveTo(x + 9, y - 9); c.lineTo(x - 9, y + 9); c.stroke(); c.beginPath(); c.lineWidth = 1.6; c.arc(x, y, 17, 0, TAU); c.stroke(); }
  c.restore();
  // Border with degree ticks, and the title.
  c.strokeStyle = INK; c.lineWidth = 3; c.strokeRect(M, M, W - M * 2, H - M * 2); c.lineWidth = 1; c.strokeRect(M - 9, M - 9, W - M * 2 + 18, H - M * 2 + 18); c.fillStyle = INK;
  for (let i = 0; i < 42; i += 2) { const w = (W - M * 2) / 42; c.fillRect(M + i * w, M - 9, w, 9); c.fillRect(M + (i + 1) * w, H - M, w, 9); } for (let i = 0; i < 28; i += 2) { const w = (H - M * 2) / 28; c.fillRect(M - 9, M + i * w, 9, w); c.fillRect(W - M, M + (i + 1) * w, 9, w); }
  c.textAlign = 'left'; c.fillStyle = '#33210f'; c.font = 'italic 34px Georgia'; c.fillText(say('A New Chart'), M + 26, H - M - 104); c.fillText(say('of the Spanish Main'), M + 26, H - M - 68); c.font = 'italic 18px Georgia'; c.fillText(say(`as it stood in the year ${world.time.year}`), M + 26, H - M - 40); c.textAlign = 'left';
}
