import { describe, it, expect } from 'vitest';
import { stormWind, galeStrain } from '../src/sim/hurricane.js';
import { World } from '../src/sim/world.js';
import { FFTOcean } from '../src/render/ocean.js';
import { ShipBody } from '../src/render/ship.js';
import { RNG } from '../src/core/rng.js';

const N = 64;
/** The sea without a screen: only the arithmetic. */
const sea = (speed, amp = 1) => { const o = Object.create(FFTOcean.prototype); Object.assign(o, { res: N, tile: 620, wind: { dir: 0, speed }, rng: new RNG('ocean'), amp, octave: 0.14, depthCentre: { x: 1e9, z: 1e9 }, depthHalf: 720, depthN: 192, trail: new Float32Array(N * N), breaking: [], worldHeight: new Float32Array(N * N) }); o._allocSpectrum(); o._initSpectrum(); o._normalise(); return o; };
const at = (o, t) => { o._evolve(t); o._fft2(o.sre, o.sim, true); for (let i = 0; i < N * N; i++) o.worldHeight[i] = o.sre[i] / (N * N) * o.gain; return Float32Array.from(o.worldHeight); };

describe('a storm at sea', () => {
  it('comes up over a minute and brings its wind with it, then passes', () => {
    const w = new World({ seed: 5, player: { name: 'x', specialty: 'Navigation', nation: 'England' } }), x = w.weather; x.hurricane = null; x.storm = x.front = x.felt = 0; x.windSpeed = 12; x.rising = 0.9; x.frontTimer = 9999;
    w.advanceWeather(1); expect(x.storm).toBeLessThan(0.05); for (let i = 0; i < 30; i++) w.advanceWeather(1); expect(x.storm).toBeGreaterThan(0.3); expect(x.storm).toBeLessThan(0.6);
    for (let i = 0; i < 120; i++) w.advanceWeather(1); expect(x.storm).toBeGreaterThan(0.7); expect(x.windSpeed).toBeGreaterThan(28); x.frontTimer = 9999; for (let i = 0; i < 900; i++) w.advanceWeather(1); expect(x.storm).toBe(0); expect(x.windSpeed).toBeLessThan(20);
  });
  it('takes the sails of a captain who will not shorten them, and no others', () => { expect(galeStrain(18, 1)).toBe(0); expect(galeStrain(stormWind(1), 0.5)).toBe(0); expect(galeStrain(stormWind(1), 1) * 100).toBeGreaterThan(0.2); expect(galeStrain(stormWind(0.6), 1)).toBeLessThan(galeStrain(stormWind(1), 1)); });
  it('rolls down the wind instead of bobbing', () => {
    const o = sea(34), a = at(o, 0), b = at(o, 1), match = (s) => { let c = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) c += a[y * N + x] * b[((y + s + N) % N) * N + x]; return c; }; expect(match(1)).toBeGreaterThan(match(-1) * 1.1); expect(match(1)).toBeGreaterThan(match(0));
  });
  it('breaks in a gale, a little of it at a time, and not in a breeze', () => {
    const white = (speed) => { const o = sea(speed); let n = 0, gone = 0; for (let t = 0; t < 20; t += 0.05) { at(o, t); o._break(0.05); gone += o.breaking.length; } for (const v of o.trail) n += v > 0.3; return [n / N / N, gone]; }; const [calm, none] = white(12), [gale, some] = white(36); expect(calm).toBe(0); expect(none).toBe(0); expect(gale).toBeGreaterThan(0.005); expect(gale).toBeLessThan(0.2); expect(some).toBeGreaterThan(5);
  });
  it('never lays a sound ship on her beam ends', () => {
    for (const id of ['sloop', 'galleon']) { const o = sea(34, 2.15), b = new ShipBody({ classId: id, heading: 1.57 }); let most = 0; b.sailState = 1; for (let t = 0; t < 40; t += 1 / 30) { at(o, t); b.update(1 / 30, { wind: { dir: Math.PI, speed: 34 }, ocean: o }); most = Math.max(most, Math.abs(b.heel)); } expect(most, id).toBeGreaterThan(0.12); expect(most, id).toBeLessThan(0.55); }
  });
});
