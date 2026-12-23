// One atmosphere for everything that needs to know what the sky looks like:
// the dome, ocean reflections, distance haze and sun shafts. Values are linear
// HDR; tone mapping happens in the post pipeline (or uLdr on the low preset).
import { RawTexture, Texture, Constants } from '@babylonjs/core';
import { RNG } from '../core/rng.js';

export const ATMOS_UNIFORMS = ['sunDir', 'sunColor', 'zenith', 'horizon', 'night', 'storm', 'uLdr'];
export const ATMOS_GLSL = `
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform vec3 zenith;
uniform vec3 horizon;
uniform float night;
uniform float storm;
uniform float uLdr;
uniform sampler2D noiseTex;
vec3 atmosphere(vec3 d) {
  float up = max(d.y, 0.0);
  float h = 0.86 * exp(-up * 6.5) + 0.14 * exp(-up * 1.6);
  vec3 col = mix(zenith, horizon, h);
  float sd = max(dot(d, sunDir), 0.0), vis = (1.0 - night * 0.85) * (1.0 - storm * 0.8);
  // Forward-scattered warmth hugs the horizon beneath the sun.
  col += sunColor * (pow(sd, 6.0) * 0.10 + pow(sd, 42.0) * 0.22) * vis * (0.35 + 0.65 * exp(-up * 3.0));
  return mix(col, vec3(dot(col, vec3(0.33))) * vec3(0.62, 0.70, 0.78) * 0.75, storm * 0.85);
}
vec3 finishColor(vec3 c) {
  if (uLdr < 0.5) return min(c, vec3(24.0));
  c *= 1.15; c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  return pow(c, vec3(0.4545));
}
`;

const cache = new WeakMap();
// Tileable value noise. G holds R one z-slice up, so one fetch yields smooth 3D noise.
export function noiseTexture(scene) {
  if (cache.has(scene)) return cache.get(scene);
  const N = 256, r = new RNG('atmosphere'), base = new Uint8Array(N * N), out = new Uint8Array(N * N * 4);
  for (let i = 0; i < base.length; i++) base[i] = Math.floor(r.next() * 256);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    out[i] = base[y * N + x]; out[i + 1] = base[((y + 17) % N) * N + ((x + 37) % N)];
    out[i + 2] = base[((y + 91) % N) * N + ((x + 53) % N)]; out[i + 3] = 255;
  }
  const t = new RawTexture(out, N, N, Constants.TEXTUREFORMAT_RGBA, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.name = 'atmosNoise';
  cache.set(scene, t);
  return t;
}
