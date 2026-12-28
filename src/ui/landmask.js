// The coasts drawn once as a silhouette, for the captain's chart and the little compass map alike.
import { WORLD } from '../sim/config.js';
import { PORTS } from '../sim/content.js';
import { LANDS, CHANNELS, NECKS, isIsle, portPosition, townGround } from '../sim/geography.js';
import { HALF_CHANNEL, NECK } from '../sim/coast.js';

export const MASK = 0.066; // pixels to the metre
let mask = null;
/** White land on nothing, x east from the left edge, y south from the top. isle(port) gives an island's outline in its own frame. */
export function landMask(isle) {
  if (mask) return mask; mask = document.createElement('canvas'); mask.width = Math.ceil(WORLD.xMax * MASK); mask.height = Math.ceil(WORLD.zMax * MASK);
  const c = mask.getContext('2d'); c.setTransform(MASK, 0, 0, -MASK, 0, WORLD.zMax * MASK); c.fillStyle = c.strokeStyle = '#fff'; c.lineCap = c.lineJoin = 'round';
  c.beginPath(); for (const r of LANDS) { r.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath(); } c.fill('evenodd');
  c.globalCompositeOperation = 'destination-out'; c.lineWidth = HALF_CHANNEL * 2; for (const q of CHANNELS) { c.beginPath(); q.pts.forEach((p, i) => (i ? c.lineTo(p.x, p.z) : c.moveTo(p.x, p.z))); c.stroke(); }
  c.globalCompositeOperation = 'source-over'; c.lineWidth = NECK * 2; for (const q of NECKS) { c.beginPath(); c.moveTo(q.a.x, q.a.z); c.lineTo(q.b.x, q.b.z); c.stroke(); }
  for (const p of PORTS) {
    const o = portPosition(p); c.globalCompositeOperation = 'source-over'; c.beginPath();
    if (isIsle(p.id)) { isle(p).forEach(([u, v], i) => (i ? c.lineTo(o.x + u, o.z + v) : c.moveTo(o.x + u, o.z + v))); c.fill(); continue; }
    c.arc(o.x, o.z, townGround(p), 0, 7); c.fill(); c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.moveTo(o.x - 40, o.z + 50); c.lineTo(o.x + 40, o.z + 50); c.lineTo(o.x + 150, o.z + 255); c.lineTo(o.x - 150, o.z + 255); c.fill();
  }
  c.globalCompositeOperation = 'source-over'; return mask;
}
const tints = new Map();
/** The same silhouette in another colour. */
export function tinted(m, colour) {
  if (tints.has(colour)) return tints.get(colour); const t = document.createElement('canvas'); t.width = m.width; t.height = m.height; const c = t.getContext('2d');
  c.drawImage(m, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = colour; c.fillRect(0, 0, t.width, t.height); tints.set(colour, t); return t;
}
