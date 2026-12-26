import { RNG } from '../core/rng.js';

/** Sitters painted by tools/build-portraits.py. */
export const SITTERS = ['governor', 'gentleman', 'lady', 'merchant', 'heir', 'widow', 'factor', 'colonel', 'aunt', 'bride', 'planter', 'admiral'];
/** The pictures one house owns, in hanging order: its own set, the same on every visit, none twice until all are up. */
export function gallery(portId, n) {
  const rng = new RNG(portId, 'gallery'), left = [...SITTERS]; for (let i = left.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [left[i], left[j]] = [left[j], left[i]]; }
  return Array.from({ length: n }, (_, i) => left[i % left.length]);
}
export const canvasUrl = (who) => `${import.meta.env?.BASE_URL || './'}assets/world/portraits/${who}.webp`;
