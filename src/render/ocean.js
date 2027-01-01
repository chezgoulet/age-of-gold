// FFT ocean. A Phillips-spectrum height field is evolved and inverse-
// transformed on the CPU each frame (64x64), uploaded as a data texture, and
// displaced on the GPU with multi-LOD meshes, foam, caustics, sun glitter and
// shoreline surf. Buoyancy samples the same height field, so physics and
// visuals agree exactly.
//
// When the renderer is WebGPU the spectrum step can be dispatched to a compute
// shader (see oceanCompute.js); the CPU path remains the reference and fallback.
import {
  Mesh, VertexData, ShaderMaterial, Effect, RawTexture, Texture, Vector3, Vector4,
  Color3, Constants, VertexBuffer, Vector2,
} from '@babylonjs/core';
import { ToHalfFloat } from '@babylonjs/core/Misc/textureTools.js';
import { RNG } from '../core/rng.js';
import { ATMOS_GLSL, ATMOS_UNIFORMS, noiseTexture } from './atmosphere.js';

const N = 64;
const G = 9.81;

// Smoothly interpolated height field shared by both stages.
const FIELD_GLSL = `
uniform sampler2D heightMap;
uniform sampler2D depthMap;
uniform vec4 uDepth;
uniform float uAmp;
uniform vec4 uGale;
uniform float uTile;
uniform float uRes;
uniform float time;
vec4 field(vec2 p, float tile) {
  // Cubic B-spline in four taps: anything cheaper shows the ten-metre lattice
  // as rows of domes once the sea gets up.
  vec2 uv = (p / tile + 0.5) * uRes, i = floor(uv), f = fract(uv), f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 s0 = w0 + w1, s1 = w2 + w3, a = (i - 0.5 + w1 / s0) / uRes, b = (i + 1.5 + w3 / s1) / uRes;
  return (texture2DLodEXT(heightMap, a, 0.0) * s0.x + texture2DLodEXT(heightMap, vec2(b.x, a.y), 0.0) * s1.x) * s0.y
    + (texture2DLodEXT(heightMap, vec2(a.x, b.y), 0.0) * s0.x + texture2DLodEXT(heightMap, b, 0.0) * s1.x) * s1.y;
}
const mat2 R2 = mat2(0.7986, 0.6018, -0.6018, 0.7986);
// Seabed depth in metres; open sea outside the mapped square.
float seaDepth(vec2 p) {
  vec2 q = (p - uDepth.xy) / (2.0 * uDepth.z) + 0.5;
  float e = max(abs(q.x - 0.5), abs(q.y - 0.5));
  return mix(texture2DLodEXT(depthMap, q, 0.0).r * 20.0, 20.0, smoothstep(0.44, 0.495, e));
}
// Metres to the nearest rock or mole that stands out of the sea; 25 where there is none.
float rockDist(vec2 p) {
  vec2 q = (p - uDepth.xy) / (2.0 * uDepth.z) + 0.5;
  float e = max(abs(q.x - 0.5), abs(q.y - 0.5));
  return mix(texture2DLodEXT(depthMap, q, 0.0).g * 25.0, 25.0, smoothstep(0.44, 0.495, e));
}
float shoaling(float d) { return mix(0.10, 1.0, smoothstep(0.0, 11.0, d)); }
`;

Effect.ShadersStore['gaOceanVertexShader'] = `
precision highp float;
attribute vec3 position;
uniform mat4 viewProjection;
uniform vec2 uOffset;
varying vec3 vWorld;
varying vec2 vRest;
varying float vHeight;
${FIELD_GLSL.replaceAll('texture2DLodEXT', 'textureLod')}
void main() {
  vec2 p = position.xz + uOffset;
  float calm = shoaling(seaDepth(p)), far = 1.0 - smoothstep(2500.0, 7000.0, length(position.xz));
  vec4 s = field(p, uTile);
  float h = (s.r + field(R2 * p, uTile * 0.137).r * uGale.z) * uAmp * calm * far;
  vRest = p; vHeight = h;
  vWorld = vec3(p.x + s.g * uGale.x * uAmp * calm * far, h, p.y + s.b * uGale.x * uAmp * calm * far);
  gl_Position = viewProjection * vec4(vWorld, 1.0);
}
`;

Effect.ShadersStore['gaOceanFragmentShader'] = `
precision highp float;
varying vec3 vWorld;
varying vec2 vRest;
varying float vHeight;
uniform vec3 cameraPosition;
uniform float uFogDensity;
uniform float uWind;
uniform vec2 uWindDir;
uniform vec4 uShips[8];
uniform vec4 uHulls[8];
uniform float uLamp; uniform vec4 uMurk;
uniform vec3 uRainHaze;
${ATMOS_GLSL}
${FIELD_GLSL}
float gLod = 0.0;
float nz(vec2 p) { return texture2DLodEXT(noiseTex, p / 256.0, gLod).r; }
// Lacy cellular foam: ridged, domain-warped noise.
float lace(vec2 p) {
  vec2 w = vec2(nz(p * 0.9 + time * 0.25), nz(p * 0.9 + 40.0 - time * 0.2)) * 2.2;
  float a = 1.0 - abs(nz(p * 1.3 + w) * 2.0 - 1.0), b = 1.0 - abs(nz(p * 3.1 - w * 1.6 + 9.0) * 2.0 - 1.0);
  return clamp(a * 0.62 + b * 0.52 - 0.18, 0.0, 1.0);
}
void main() {
  vec2 p = vRest;
  vec3 toCam = cameraPosition - vWorld; float dist = length(toCam); vec3 V = toCam / dist;
  gLod = clamp(log2(dist * 0.006), 0.0, 6.0);
  float depth = max(0.0, seaDepth(p) + vHeight), calm = shoaling(seaDepth(p));
  // Wave normal: swell gradient plus two octaves of wind ripple.
  float e = 1.6 + dist * 0.004;
  // The short octave repeats every 85 m, so it bows out before that shows.
  float oct = uGale.z * exp(-dist * 0.0055), cell = uTile * 0.137;
  vec2 ex = vec2(e, 0.0), ez = vec2(0.0, e), rp = R2 * p;
  float hx = field(p + ex, uTile).r - field(p - ex, uTile).r + (field(rp + R2 * ex, cell).r - field(rp - R2 * ex, cell).r) * oct;
  float hz = field(p + ez, uTile).r - field(p - ez, uTile).r + (field(rp + R2 * ez, cell).r - field(rp - R2 * ez, cell).r) * oct;
  vec2 g = vec2(hx, hz) * uAmp * calm / (2.0 * e);
  vec4 here = field(p, uTile); float crested = smoothstep(0.5, 2.0, here.r) * uGale.y;
  g *= 1.0 + crested * 0.55; // a sea about to break is steeper than its height field can say
  float near = exp(-dist * 0.0045), mid = exp(-dist * 0.0011), e2 = 0.35;
  vec2 q1 = p * 1.9 + uWindDir * time * 2.3, q2 = R2 * p * 5.3 - uWindDir.yx * time * 3.1, q3 = p * 0.52 + uWindDir * time * 1.2;
  vec2 rip = vec2(nz(q1 + vec2(e2, 0.0)) - nz(q1 - vec2(e2, 0.0)), nz(q1 + vec2(0.0, e2)) - nz(q1 - vec2(0.0, e2))) * 0.55 * near;
  rip += vec2(nz(q2 + vec2(e2, 0.0)) - nz(q2 - vec2(e2, 0.0)), nz(q2 + vec2(0.0, e2)) - nz(q2 - vec2(0.0, e2))) * 0.42 * near * near;
  vec2 q4 = p * 15.0 + uWindDir * time * 6.0;
  rip += vec2(nz(q4 + vec2(e2, 0.0)) - nz(q4 - vec2(e2, 0.0)), nz(q4 + vec2(0.0, e2)) - nz(q4 - vec2(0.0, e2))) * 0.42 * exp(-dist * 0.022);
  rip += vec2(nz(q3 + vec2(e2, 0.0)) - nz(q3 - vec2(e2, 0.0)), nz(q3 + vec2(0.0, e2)) - nz(q3 - vec2(0.0, e2))) * 0.50 * mid;
  // Long-period wind chop, stretched across the wind, carries the mid distance.
  vec2 wx = vec2(uWindDir.y, -uWindDir.x), cp = vec2(dot(p, uWindDir) * 0.34 - time * 0.9, dot(p, wx) * 0.13), cq = vec2(dot(p, uWindDir) * 0.15 - time * 0.5, dot(p, wx) * 0.052) + 71.0;
  float c1 = nz(cp + vec2(0.4, 0.0)) - nz(cp - vec2(0.4, 0.0)), c2 = nz(cq + vec2(0.4, 0.0)) - nz(cq - vec2(0.4, 0.0));
  rip += (uWindDir * (c1 * 0.75 + c2 * 0.85) + wx * (nz(cp + vec2(0.0, 0.4)) - nz(cp - vec2(0.0, 0.4))) * 0.3) * exp(-dist * 0.0007) * calm;
  g += rip * (0.30 + uWind * 0.030);
  // The captain's own wave train: crests across the track, and steeper ones peeling off the bow.
  if (uHulls[0].z > 0.03) {
    vec4 S = uShips[0], K = uHulls[0]; vec2 rel = p - S.xy, fwd = S.zw, rt = vec2(S.w, -S.z);
    float al = -dot(rel, fwd), run = al + K.x * 0.5;
    if (run > 0.0 && run < 190.0) {
      float sg = dot(rel, rt) - clamp(K.w * 0.5 * max(al, 0.0) * max(al, 0.0), -60.0, 60.0), sd = abs(sg), c = K.y * 0.2 + run * 0.27, w = 1.6 + run * 0.06, keep = K.z * exp(-run * 0.014) * smoothstep(0.0, 6.0, run);
      float inside = smoothstep(c + w, c - w, sd), arm = exp(-pow((sd - c) / w, 2.0));
      g += -fwd * cos(al * 0.62 + sd * 0.05) * 0.10 * keep * inside;
      g += (rt * sign(sg) * 0.86 - fwd * 0.5) * cos(al * 0.42 + sd * 1.15) * 0.30 * keep * arm;
    }
  }
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
  // At distance the unresolved slopes act as roughness, never as shimmer.
  N = normalize(mix(N, vec3(0.0, 1.0, 0.0), 0.72 * (1.0 - exp(-dist * 0.0009))));
  float NoV = max(dot(N, V), 0.02), fres = 0.02 + 0.98 * pow(1.0 - NoV, 5.0);
  fres = min(fres, mix(0.92, 0.58, smoothstep(100.0, 2600.0, dist)));
  vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.02; R = normalize(R);
  vec3 refl = mix(atmosphere(R), horizon * (1.0 - storm * 0.5), 0.22);

  float day = (1.0 - night * 0.97) * (1.0 - storm * 0.55) * (1.0 - smoothstep(0.55, 1.0, storm) * 0.55), sunUp = clamp(sunDir.y * 1.8 + 0.12, 0.0, 1.0);
  // Caribbean water: red dies within metres, white sand glows turquoise.
  vec3 absorb = exp(-depth * vec3(0.42, 0.085, 0.060));
  vec3 deep = mix(vec3(0.0035, 0.034, 0.072), vec3(0.012, 0.038, 0.048), storm);
  vec3 body = mix(deep, vec3(0.30, 0.52, 0.46) * absorb, exp(-depth * 0.17)) * (0.30 + 0.95 * sunUp) * day + deep * 0.05;
  // Sun through the thin backs of waves.
  float back = pow(max(dot(V, -normalize(sunDir + N * 0.35)), 0.0), 3.0);
  float crestT = clamp(vHeight / max(uAmp * 2.4, 0.4) * 0.6 + 0.35, 0.0, 1.0);
  body += vec3(0.02, 0.26, 0.21) * (back * 0.95 + 0.10 * max(0.0, 1.0 - NoV)) * crestT * sunColor * day * sunUp;
  // Under a storm sky there is no sun behind them, but the thin tops still let the daylight through.
  body += vec3(0.012, 0.075, 0.066) * crested * (0.35 + 0.65 * max(0.0, 1.0 - NoV)) * day;
  if (depth < 7.0) { // caustic net on the sand
    vec2 c = p * 1.15 + g * 3.0; float ca = lace(c + time * 0.35) * lace(R2 * c * 1.2 - time * 0.3);
    body += vec3(0.55, 0.85, 0.72) * ca * ca * exp(-depth * 0.42) * sunUp * day * 1.1 * near;
  }
  vec3 col = mix(body, refl, fres);
  // Sun glitter: tight close by, spreading into a path towards the horizon.
  vec3 H = normalize(sunDir + V); float nh = max(dot(N, H), 0.0), rough = mix(620.0, 90.0, smoothstep(20.0, 900.0, dist));
  float spark = pow(nh, rough) * (0.35 + 1.5 * nz(p * 3.7 + time * 3.0) * near) + pow(nh, 30.0) * 0.012;
  col += sunColor * spark * (rough * 0.016) * smoothstep(-0.02, 0.06, sunDir.y) * (1.0 - storm * 0.92);
  if (night > 0.3) { vec3 md = normalize(vec3(0.45, 0.33, 0.55)); float mn = max(dot(N, normalize(md + V)), 0.0); col += vec3(0.62, 0.72, 0.92) * (pow(mn, rough * 0.55) * (0.4 + 1.3 * nz(p * 3.7 + time * 3.0) * near) * 1.5 + pow(mn, 26.0) * 0.045) * night * (1.0 - storm * 0.9); }

  // The stern lantern of the player's ship, broken up on the water round it.
  if (uLamp > 0.01 && uHulls[0].x > 8.0) { vec4 S = uShips[0]; vec3 to = vec3(S.x - S.z * uHulls[0].x * 0.55 - p.x, uHulls[0].x * 0.26 - vHeight, S.y - S.w * uHulls[0].x * 0.55 - p.y); float ld = length(to); to /= ld;
    float lh = max(dot(N, normalize(to + V)), 0.0); col += vec3(1.0, 0.52, 0.18) * (pow(lh, 90.0) * (0.3 + 1.4 * nz(p * 3.7 + time * 3.0) * near) * 0.75 + max(dot(N, to), 0.0) * 0.010) * uLamp / (1.0 + ld * ld * 0.010); }

  // Foam: whitecaps, surf and the ship's own wash.
  float lc = lace(p * 0.75), lf = lace(p * 0.23 + 11.0);
  float slope = length(vec2(hx, hz)) * uAmp / (2.0 * e);
  // A sea breaks where it is both high and steep, in gusts, never all along the row.
  vec2 along = vec2(dot(p, uWindDir), dot(p, wx));
  float lift = smoothstep(0.35, 2.2, vHeight / max(uAmp, 0.05)), gust = nz(p * 0.05 - uWindDir * time * 0.12) * 0.6 + nz(p * 0.013 + 31.0) * 0.4;
  float cap = smoothstep(0.50, 0.86, lift * 0.52 + slope * 1.1 + (gust - 0.5) * 1.15 + (nz(along * vec2(0.09, 0.34)) - 0.5) * 0.5) * smoothstep(7.0, 20.0, uWind) * mix(0.35, 1.0, storm + uWind * 0.03) * calm;
  float d0 = seaDepth(p) + vHeight * 0.4;
  float set = sin(d0 * 2.6 + time * 0.85 + nz(p * 0.06) * 7.0) * 0.5 + 0.5;
  float surf = smoothstep(1.9, 0.15, d0) * (0.22 + 0.95 * set * set * set) + smoothstep(0.30, 0.0, d0) * 0.85;
  // Round a rock the swell breaks inward in ragged rings and leaves the water milky.
  float rk = rockDist(p);
  if (rk < 24.0) {
    float rag = nz(p * 0.11) * 6.0 + nz(p * 0.31 + 5.0) * 2.0, ring = sin(rk * 0.62 + time * 1.15 + rag) * 0.5 + 0.5, weather = 0.55 + uWind * 0.03;
    surf = max(surf * smoothstep(0.0, 14.0, rk), (exp(-max(rk, 0.0) * 0.24) * (0.55 + 1.15 * ring * ring * ring) + smoothstep(16.0, 3.0, rk) * 0.14) * weather);
    col = mix(col, vec3(0.10, 0.40, 0.40) * (0.2 + sunUp) * day, smoothstep(14.0, 1.0, rk) * 0.45);
  }
  // Every hull breaks water: a ring at the waterline, then churn and bow arms.
  float wash = 0.0, shade = 0.0, aboard = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 S = uShips[i], K = uHulls[i]; vec2 rel = p - S.xy;
    float L = K.x * 0.5, B = K.y * 0.5, al = -dot(rel, S.zw), sg = rel.x * S.w - rel.y * S.z, sd = abs(sg);
    if (K.x < 1.0 || al < -L * 1.6 || al > L + 190.0 || sd > 75.0) continue;
    vec2 q = vec2(al / (L * 0.94), sg / (B * max(0.15, 1.0 - pow(min(abs(al) / L * 0.92, 1.0), 3.0))));
    float ring = length(q), one = exp(-pow((ring - 1.03) / 0.16, 2.0)) * (0.85 + 0.25 * K.z) * smoothstep(-L * 1.08, -L * 0.9, al);
    aboard = max(aboard, step(length(q * vec2(1.0, 1.45)), 0.66)); // dry inside the planking
    shade = max(shade, smoothstep(2.3, 0.95, ring) * smoothstep(L * 1.12, L * 0.9, abs(al)));
    float b = max(al - L, 0.0), bowA = max(al + L, 0.0);
    // The track behind bends as the ship has turned, and its edges fray with age.
    float sw = sg - clamp(K.w * 0.5 * max(al, 0.0) * max(al, 0.0), -60.0, 60.0), ad = abs(sw), jag = nz(p * 0.42 + 3.0) - 0.5, jog = nz(p * 0.13 + 57.0) - 0.5;
    float hw = B * (0.62 + 0.38 * exp(-b * 0.12)) + b * 0.050 + (jag * 1.1 + jog * 1.6) * min(1.0, 0.25 + b * 0.05) * (1.0 + b * 0.02);
    float thread = smoothstep(0.34, 0.66, nz(vec2(sw * 0.75, al * 0.07 + sw * 0.1) + S.zw * 3.0) * 0.6 + nz(p * 0.55 + 21.0) * 0.4);
    float churn = smoothstep(hw, hw * 0.30, ad) * smoothstep(L * 0.7, L * 1.1, al) * exp(-b * 0.017) * mix(1.0, thread, clamp(b * 0.07, 0.0, 0.92));
    // Bow wave: sharp on the outside, feathering in; short breaking crests, never a painted line.
    float off = ad - B * 0.40 * smoothstep(0.0, L * 0.4, bowA) - bowA * 0.27 + (jag * 0.9 + jog * 1.2) * min(1.0, bowA * 0.03) * (1.0 + bowA * 0.03);
    float feather = off > 0.0 ? 0.35 + bowA * 0.010 : 0.9 + bowA * 0.050, crest = smoothstep(-0.35, 0.85, sin(bowA * 0.62 + off * 1.25 + jog * 5.0));
    float arm = exp(-pow(off / feather, 2.0)) * exp(-bowA * 0.020) * smoothstep(-0.4, L * 0.35 + 1.0, al + L) * mix(1.0, crest * smoothstep(0.30, 0.62, nz(p * 0.21 + 80.0) + 0.30 * exp(-bowA * 0.03)), clamp(bowA * 0.035 - 0.25, 0.0, 0.80));
    float small = smoothstep(16.0, 6.0, K.x); churn *= exp(-b * 0.16 * small); arm *= exp(-bowA * 0.20 * small); // a skiff's wash is gone in a few lengths
    wash = max(wash, max(one * (1.0 - 0.45 * small), (churn * 1.05 + arm * 1.05) * K.z));
    col = mix(col, vec3(0.05, 0.30, 0.31) * (0.2 + sunUp) * day, clamp(churn * K.z * 0.5, 0.0, 0.6));
  }
  if (aboard > 0.5) discard;
  if (uMurk.w > 0.0) { // seen from beneath: the sky in a bright round window, then a mirror
    vec3 I = -V, nd = -normalize(vec3(N.x * 1.5, N.y, N.z * 1.5)), T = refract(I, nd, 1.33);
    float ci = max(dot(-I, nd), 0.0), k2 = 1.0 - 1.769 * (1.0 - ci * ci), win = smoothstep(0.0, 0.16, k2);
    vec3 mirror = uMurk.rgb * (1.15 + 1.1 * lc * lc * near), up = vec3(0.0);
    if (k2 > 0.0) { vec3 tn = normalize(vec3(T.x, abs(T.y) + 0.02, T.z)); up = atmosphere(tn) * vec3(0.62, 0.95, 1.0) * (0.85 + 0.5 * lc); up += sunColor * (pow(max(dot(tn, sunDir), 0.0), 90.0) * 5.0 + pow(max(dot(tn, sunDir), 0.0), 9.0) * 0.5) * (1.0 - night) * (1.0 - storm * 0.9); }
    vec3 cu = mix(mirror, up, win); cu = mix(cu, uMurk.rgb * 2.2 + vec3(0.10, 0.16, 0.17) * day * sunUp, clamp(wash * 0.8 + cap * lc, 0.0, 0.85));
    cu *= 1.0 - shade * 0.35; cu = mix(uMurk.rgb, cu, exp(-pow(dist * uMurk.w, 2.0)));
    gl_FragColor = vec4(finishColor(cu), 1.0); return;
  }
  col *= 1.0 - shade * 0.5;
  // Spindrift: thin torn streaks laid down the wind in a gale.
  float drift = smoothstep(0.54, 0.80, nz((along + 1.2 * nz(p * 0.11)) * vec2(0.42, 2.1) + 17.0) * 0.55 + nz((along + 3.0 * nz(p * 0.05 + 8.0)) * vec2(0.13, 0.55)) * 0.45) * smoothstep(17.0, 34.0, uWind) * calm * mid * smoothstep(0.35, 0.75, lf * 0.6 + lc * 0.4);
  float foam = clamp(smoothstep(0.30, 0.95, cap * (0.15 + lc * 1.1)) * (0.30 + 0.70 * lf) * mid + drift * 0.24
    + surf * smoothstep(0.25, 0.75, lc * 0.75 + surf * 0.45) + clamp(wash, 0.0, 1.2) * smoothstep(0.22, 0.72, lc * 0.72 + wash * 0.36), 0.0, 1.0);
  // Where a crest has gone over, the white water stays put while the sea rolls on, and tears into streaks down the wind.
  float broke = here.a * calm;
  if (broke > 0.02) {
    float grain = lace(p * 0.34 + 5.0) * 0.55 + nz(along * vec2(0.10, 0.62) + 23.0) * 0.45, fresh = smoothstep(0.35, 0.95, broke);
    float torn = smoothstep(0.78 - broke * 0.62, 1.0 - broke * 0.42, grain + 0.10 * lc);
    foam = max(foam, torn * (0.35 + 0.65 * max(fresh, lc)) * smoothstep(0.02, 0.22, broke) * max(mid, 0.45) * 0.95);
  }
  vec3 foamLit = (sunColor * (0.30 + 0.62 * max(dot(N, sunDir), 0.0)) + mix(zenith, horizon, 0.5) * 0.45 + vec3(0.070, 0.098, 0.150) * night) * mix(1.0, 0.5, storm);
  col = mix(col, foamLit, foam * 0.9);

  float fog = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  fog = max(fog, smoothstep(3500.0, 8200.0, dist));
  col = mix(col, mix(atmosphere(normalize(vec3(-V.x, 0.004, -V.z))), uRainHaze, smoothstep(0.12, 0.6, storm)), clamp(fog, 0.0, 1.0)); // in rain the sea ends in what the sky and the hills end in
  // Shallows are genuinely see-through, dissolving onto the beach.
  float path = depth / max(V.y, 0.22), a = 1.0 - exp(-path * 0.42);
  a = max(a, fres * 0.9); a = max(a, foam);
  a *= smoothstep(0.02, 0.42, depth + (lc - 0.5) * 0.24 + (nz(p * 0.9) - 0.5) * 0.12); // the last of it runs out in lace, not to a cut edge
  gl_FragColor = vec4(finishColor(col), clamp(a, 0.0, 1.0));
}
`;

const clampUnit = (v) => Math.max(0, Math.min(1, v));
/** Cubic B-spline weight of tap j (0..3), matching field() in the shader. */
const spline = (f, j) => (j === 0 ? (1 - f) ** 3 : j === 1 ? 4 - 6 * f * f + 3 * f ** 3 : j === 2 ? 1 + 3 * f + 3 * f * f - 3 * f ** 3 : f ** 3) / 6;

export class FFTOcean {
  constructor(scene, { size = 9000, tile = 620, quality = 'high' } = {}) {
    this.scene = scene;
    this.size = size;
    this.tile = tile;
    this.rng = new RNG('ocean');
    this.time = 0;
    this.acc = 0;
    this.res = quality === 'low' ? 32 : N;
    this.height = new Float32Array(this.res * this.res);
    this.worldHeight = new Float32Array(this.res * this.res);
    this.foam = new Float32Array(this.res * this.res);
    this.data = new Uint16Array(this.res * this.res * 4);
    this.wind = { dir: 0.8, speed: 12 };
    this.wild = 0; this.octave = 0.105; this.trail = new Float32Array(this.res * this.res); this.breaking = [];
    this._allocSpectrum();
    this._initSpectrum(); this._normalise(); // or the sea has no height until the wind first shifts
    this.texture = new RawTexture(this.data, this.res, this.res, Constants.TEXTUREFORMAT_RGBA, scene, false, false, Texture.BILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_HALF_FLOAT);
    // Significant wave height multiplier relative to the normalised field.
    this.amp = 0.3;
    this._initDepth(scene);
    this.texture.wrapU = Texture.WRAP_ADDRESSMODE;
    this.texture.wrapV = Texture.WRAP_ADDRESSMODE;
    this.materials = [];
    this.meshes = [];
    this._buildMeshes();
    this.compute = null;
    this.computeStatus = 'cpu';
    this.computeFrames = 0;
    this.computeEnabled = true;
    this.computeLatency = 0;
    this._computeSeen = 0;
    this._computeLast = 0;
    this._computeSlow = 0;
    this._wake = 0;
    this._wakeDirX = 0;
    this._wakeDirZ = 1;
    this._lastFollowPos = null;
    this._lastDt = 1 / 60;
    this.update(0.016);
    this._initCompute();
  }

  async _initCompute() {
    try {
      const engine = this.scene.getEngine();
      if (!engine?._device || !String(engine.name || '').toLowerCase().includes('webgpu')) return;
      const { OceanCompute } = await import('./oceanCompute.js');
      const compute = await OceanCompute.create(engine, { n: this.res, tile: this.tile, wind: this.wind, gain: 1 });
      if (!compute) return;
      // Use the CPU ocean's spectrum so both backends describe the same sea.
      compute.setSpectrum(this.h0re, this.h0im);
      this.compute = compute;
      this.computeStatus = 'webgpu';
      this.compute.setGain(this.gain);
    } catch (err) {
      console.warn('[ocean] WebGPU compute unavailable, using CPU FFT:', err?.message || err);
      this.computeStatus = 'cpu';
    }
  }

  _applyComputed() {
    const c = this.compute;
    if (!c?.latest) return false;
    const n = this.res;
    let maxH = 0.001;
    for (let i = 0; i < n * n; i++) {
      const h = c.latest.height[i];
      this.worldHeight[i] = h;
      if (Math.abs(h) > maxH) maxH = Math.abs(h);
    }
    this._break(this._lastDt);
    for (let i = 0; i < n * n; i++) this._encode(i, c.latest.height[i], c.latest.gx[i], c.latest.gz[i], this.foam[i] = this.trail[i]);
    this.texture.update(this.data);
    this.maxHeight = maxH;
    this.computeFrames = c.frames;
    // Software WebGPU adapters can have >0.25 s mapAsync latency. Rather than
    // freezing the visible sea, fall back to the CPU FFT while keeping the
    // compute pipeline alive for parity checks / capable hardware.
    const now = performance.now();
    if (c.frames !== this._computeSeen) {
      this._computeSeen = c.frames;
      if (this._computeLast) {
        this.computeLatency = now - this._computeLast;
        if (this.computeLatency > 250) this._computeSlow++;
        else this._computeSlow = Math.max(0, this._computeSlow - 1);
      }
      this._computeLast = now;
    }
    if (this._computeSlow >= 3 && this.computeStatus === 'webgpu') {
      this.computeStatus = 'webgpu-degraded';
      this.computeEnabled = false;
      console.info(`[ocean] WebGPU readback latency ${Math.round(this.computeLatency)} ms — using CPU FFT for smoothness`);
    }
    return true;
  }

  /**
   * Seas that go over. A crest breaks where it is high and bent sharply enough,
   * and leaves white water behind it that lasts some seconds. `breaking` is the
   * cells that went this time, for whoever throws the spray.
   */
  _break(dt) {
    const n = this.res, H = this.worldHeight, T = this.trail, speed = this.wind.speed, limit = (3.3 - 1.35 * clampUnit((speed - 13) / 24)) * this.curl, keep = Math.exp(-dt / 5.5); this.breaking.length = 0;
    for (let y = 0; y < n; y++) {
      const up = ((y + 1) % n) * n, down = ((y + n - 1) % n) * n, row = y * n; for (let x = 0; x < n; x++) {
        const i = row + x, h = H[i], bend = h > 0.55 && speed > 13 ? 4 * h - H[row + (x + 1) % n] - H[row + (x + n - 1) % n] - H[up + x] - H[down + x] : 0, was = T[i];
        T[i] = Math.min(1, was * keep + (bend > limit ? Math.min(2, (bend / limit - 1) * 5 + 0.5) * dt * 2.4 : 0)); if (was < 0.3 && T[i] >= 0.3) this.breaking.push(i);
      }
    }
  }
  /** World places within `r` of (x, z) where a sea is going over just now. */
  breakers(x, z, r) {
    const n = this.res, L = this.tile, out = []; for (const i of this.breaking) { const u = ((i % n) / n - 0.5) * L, v = (Math.floor(i / n) / n - 0.5) * L, X = u + Math.round((x - u) / L) * L, Z = v + Math.round((z - v) / L) * L; if (Math.hypot(X - x, Z - z) < r) out.push({ x: X, z: Z }); } return out;
  }

  _encode(i, h, gx, gz, foam) {
    const d = this.data, k = i * 4;
    d[k] = ToHalfFloat(h); d[k + 1] = ToHalfFloat(gx); d[k + 2] = ToHalfFloat(gz); d[k + 3] = ToHalfFloat(foam);
  }

  // ---- Bathymetry: a square of seabed depth that follows the player ----
  _initDepth(scene) {
    this.depthN = 192; this.depthHalf = 720;
    this.depthData = new Uint8Array(this.depthN ** 2 * 4).fill(255);
    this.depthNext = new Uint8Array(this.depthN ** 2 * 4).fill(255);
    this.depthTex = new RawTexture(this.depthData, this.depthN, this.depthN, Constants.TEXTUREFORMAT_RGBA, scene, false, false, Texture.BILINEAR_SAMPLINGMODE);
    this.depthTex.wrapU = this.depthTex.wrapV = Texture.CLAMP_ADDRESSMODE;
    this.depthAt = null; this.depthCentre = { x: 1e9, z: 1e9 }; this._depthJob = null;
  }
  // fn(x, z) returns seabed depth in metres (<= 0 on land), or null offshore.
  setBathymetry(fn, rocks = null) { this.depthAt = fn; this.rocksNear = rocks; this.depthCentre = { x: 1e9, z: 1e9 }; this._depthJob = null; }
  _updateDepth(x, z) {
    if (!this.depthAt) return;
    const n = this.depthN, jumped = Math.hypot(x - this.depthCentre.x, z - this.depthCentre.z);
    if (!this._depthJob && jumped > 150) this._depthJob = { x: Math.round(x), z: Math.round(z), row: 0, rocks: this.rocksNear?.(x, z, this.depthHalf + 30) || [] };
    const job = this._depthJob; if (!job) return;
    // Sliced over ~24 frames under way; immediate after a teleport.
    const rows = jumped > 700 ? n : 8, cell = (this.depthHalf * 2) / n;
    for (let k = 0; k < rows && job.row < n; k++, job.row++) for (let i = 0; i < n; i++) {
      const X = job.x - this.depthHalf + (i + 0.5) * cell, Z = job.z - this.depthHalf + (job.row + 0.5) * cell, d = this.depthAt(X, Z);
      let g = 25; for (const q of job.rocks) if (Math.abs(q.z - Z) < 60) g = Math.min(g, Math.hypot(q.x - X, q.z - Z) - q.r);
      this.depthNext[(job.row * n + i) * 4 + 1] = Math.max(0, g / 25) * 255;
      this.depthNext[(job.row * n + i) * 4] = d == null ? 255 : Math.max(0, Math.min(255, (d / 20) * 255));
    }
    if (job.row < n) return;
    [this.depthData, this.depthNext] = [this.depthNext, this.depthData];
    this.depthTex.update(this.depthData);
    this.depthCentre = { x: job.x, z: job.z }; this._depthJob = null;
    for (const m of this.materials) m.setVector4('uDepth', new Vector4(job.x, job.z, this.depthHalf, 0));
  }
  _depthSample(x, z) {
    const n = this.depthN, u = Math.floor(((x - this.depthCentre.x) / (2 * this.depthHalf) + 0.5) * n), v = Math.floor(((z - this.depthCentre.z) / (2 * this.depthHalf) + 0.5) * n);
    return u < 0 || v < 0 || u >= n || v >= n ? 20 : (this.depthData[(v * n + u) * 4] / 255) * 20;
  }

  // Scale so the field has unit RMS: uAmp is then the sea's RMS height in metres.
  _normalise() {
    let e = 0; const n = this.res;
    this._evolve(0); this._fft2(this.sre, this.sim, true);
    for (let i = 0; i < n * n; i++) e += (this.sre[i] / (n * n)) ** 2;
    this.gain = 1 / Math.sqrt(e / (n * n) || 1);
    let b = 0; const H = this.sre, k = this.gain / (n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) b += ((4 * H[y * n + x] - H[y * n + (x + 1) % n] - H[y * n + (x + n - 1) % n] - H[((y + 1) % n) * n + x] - H[((y + n - 1) % n) * n + x]) * k) ** 2;
    this.curl = Math.sqrt(b / (n * n)) || 1; // how sharply this sea bends, as a rule
  }

  _allocSpectrum() {
    const n = this.res;
    this.h0re = new Float32Array(n * n);
    this.h0im = new Float32Array(n * n);
    this.sre = new Float32Array(n * n);
    this.sim = new Float32Array(n * n);
    this.kx = new Float32Array(n);
    this.ky = new Float32Array(n);
    this.omega = new Float32Array(n * n);
  }

  _initSpectrum() {
    const n = this.res, L = this.tile;
    const windSpeed = Math.max(3, this.wind.speed);
    const wdir = this.wind.dir;
    // Fixed phases: a wind shift reshapes the sea without teleporting waves.
    if (!this.phases) this.phases = Float32Array.from({ length: n * n }, () => this.rng.float(0, Math.PI * 2));
    // Short-fetch seas: about 40 m from crest to crest in a breeze, 130 m in a gale and no longer, or it would be only swell.
    const Lw = Math.min(15, Math.max(4.6, (windSpeed * windSpeed * 0.22) / G));
    for (let iy = 0; iy < n; iy++) {
      for (let ix = 0; ix < n; ix++) {
        // Zero frequency first, as the FFT expects.
        const kx = (2 * Math.PI * (ix < n / 2 ? ix : ix - n)) / L;
        const ky = (2 * Math.PI * (iy < n / 2 ? iy : iy - n)) / L;
        const i = iy * n + ix;
        this.kx[ix] = kx; this.ky[iy] = ky;
        const k2 = kx * kx + ky * ky;
        const k = Math.sqrt(k2);
        this.omega[i] = Math.sqrt(G * k);
        if (k < 1e-6) { this.h0re[i] = 0; this.h0im[i] = 0; continue; }
        const dirDot = (kx * Math.sin(wdir) + ky * Math.cos(wdir)) / k;
        let P = Math.exp(-1 / (k2 * Lw * Lw)) / (k2 * k2) * dirDot * dirDot;
        P *= Math.exp(-k2 * 0.0000004) * 0.02 * (dirDot > 0 ? 1 : 0.06); // seas run down the wind; equal both ways they would only bob
        P = Math.max(P, 0);
        const mag = Math.sqrt(P) * 0.5;
        const a = this.phases[i];
        this.h0re[i] = Math.cos(a) * mag;
        this.h0im[i] = Math.sin(a) * mag;
      }
    }
  }

  setWind(dir, speed) {
    this.wind.dir = dir;
    this.wind.speed = speed;
    this._initSpectrum(); this._normalise();
  }

  _evolve(t) {
    const n = this.res;
    for (let iy = 0; iy < n; iy++) {
      for (let ix = 0; ix < n; ix++) {
        const i = iy * n + ix;
        // h(k,t) = h0(k) e^{iwt} + conj(h0(-k)) e^{-iwt}
        const jx = (n - ix) % n, jy = (n - iy) % n;
        const j = jy * n + jx;
        const w = this.omega[i];
        const c1 = Math.cos(w * t), s1 = Math.sin(w * t);
        const ar = this.h0re[i], ai = this.h0im[i];
        const br = this.h0re[j], bi = -this.h0im[j];
        this.sre[i] = ar * c1 - ai * s1 + br * c1 - bi * -s1;
        this.sim[i] = ar * s1 + ai * c1 + br * -s1 + bi * c1;
      }
    }
  }

  _fft2(re, im, inverse) {
    const n = this.res;
    const cosT = new Float32Array(n / 2), sinT = new Float32Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      cosT[i] = Math.cos((-2 * Math.PI * i) / n);
      sinT[i] = Math.sin((-2 * Math.PI * i) / n);
    }
    const fft1 = (lineRe, lineIm, off, stride, sign) => {
      // Bit reversal.
      for (let i = 1, j = 0; i < n; i++) {
        let bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) {
          const a = off + i * stride, b = off + j * stride;
          let tmp = lineRe[a]; lineRe[a] = lineRe[b]; lineRe[b] = tmp;
          tmp = lineIm[a]; lineIm[a] = lineIm[b]; lineIm[b] = tmp;
        }
      }
      for (let len = 2; len <= n; len <<= 1) {
        const half = len >> 1;
        const step = n / len;
        for (let i = 0; i < n; i += len) {
          for (let j = 0; j < half; j++) {
            const k = j * step;
            const wr = cosT[k], wi = sinT[k] * sign;
            const a = off + (i + j) * stride;
            const b = off + (i + j + half) * stride;
            const xr = lineRe[b] * wr - lineIm[b] * wi;
            const xi = lineRe[b] * wi + lineIm[b] * wr;
            lineRe[b] = lineRe[a] - xr; lineIm[b] = lineIm[a] - xi;
            lineRe[a] += xr; lineIm[a] += xi;
          }
        }
      }
    };
    // Rows then columns.
    for (let y = 0; y < n; y++) fft1(re, im, y * n, 1, 1);
    for (let x = 0; x < n; x++) fft1(re, im, x, n, 1);
  }

  update(dt, { wind, sun } = {}) {
    this._lastDt = Math.min(0.25, Math.max(0.001, dt || 1 / 60));
    this.time += dt;
    this.acc += dt;
    // Wind builds the sea gradually: a breeze ripples, a gale stands up walls.
    const speed = wind?.speed ?? this.wind.speed, storm = this._storm || 0;
    const target = Math.min(2.2, 0.08 + Math.pow(speed / 24, 1.7) * 0.72 + storm * 1.1);
    this.amp += (target - this.amp) * Math.min(1, dt * 0.12);
    this.wild += (clampUnit((speed - 17) / 17) - this.wild) * Math.min(1, dt * 0.12); this.octave = 0.105 + 0.04 * this.wild;
    for (const m of this.materials) {
      m.setFloat('time', this.time); m.setFloat('uAmp', this.amp); m.setFloat('uWind', speed); m.setVector4('uGale', new Vector4(2 + 1.6 * this.wild, this.wild, this.octave, 0));
      m.setVector2('uWindDir', new Vector2(Math.sin(this.wind.dir), Math.cos(this.wind.dir)));
    }
    if (wind && (Math.abs(wind.dir - this.wind.dir) > 0.12 || Math.abs(wind.speed - this.wind.speed) > 2.5)) {
      this.setWind(wind.dir, wind.speed);
      this.compute?.setSpectrum(this.h0re, this.h0im);
    }
    if (this.compute && this.computeEnabled) {
      // The compute backend runs the same spectrum + FFT in WGSL; readback is
      // asynchronous, so keep using the last resolved field while in flight.
      this.compute.setGain(this.gain);
      this.compute.update(this.time);
      if (this._applyComputed()) {
        if (sun) this.applySun(sun);
        return;
      }
    }
    if (this.acc < 1 / 20) return;
    const since = Math.min(0.5, this.acc); this.acc = 0;
    const n = this.res;
    this._evolve(this.time);
    this._fft2(this.sre, this.sim, true);
    let maxH = 0.001;
    for (let i = 0; i < n * n; i++) {
      const h = this.sre[i] / (n * n);
      this.height[i] = h;
      if (Math.abs(h) > maxH) maxH = Math.abs(h);
    }
    const scale = this.gain;
    for (let i = 0; i < n * n; i++) this.worldHeight[i] = this.height[i] * scale;
    this._break(since);
    // Fill texture: height, choppy gradient, foam.
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = y * n + x;
        const h = this.height[i] * scale;
        const hx = this.height[y * n + ((x + 1) % n)] * scale;
        const hz = this.height[((y + 1) % n) * n + x] * scale;
        const gx = (hx - h) * 0.5, gz = (hz - h) * 0.5;
        this._encode(i, h, gx, gz, this.foam[i] = this.trail[i]);
      }
    }
    this.texture.update(this.data);
    this.maxHeight = maxH * scale;
    if (sun) this.applySun(sun);
  }

  applySun({ direction, night, fogDensity, storm, sunColor, zenith, horizon, skyColor, ldr = 0, lamp = 0 }) { // lamp: the player's stern lantern, for its light on the water
    this._storm = storm ?? this._storm;
    for (const m of this.materials) {
      m.setVector3('sunDir', direction); m.setFloat('night', night); m.setFloat('uLdr', ldr); m.setFloat('uLamp', lamp);
      if (sunColor) m.setColor3('sunColor', sunColor);
      if (skyColor) m.setColor3('uRainHaze', skyColor);
      if (zenith) m.setColor3('zenith', zenith);
      if (horizon) m.setColor3('horizon', horizon);
      if (fogDensity != null) m.setFloat('uFogDensity', fogDensity);
      if (storm != null) m.setFloat('storm', storm);
    }
  }

  // One radial sheet: metre-scale triangles around the ship, kilometre-scale
  // at the horizon, so there is no seam and no wasted detail.
  _buildMeshes() {
    const low = this.res === 32, seg = low ? 128 : 224, growth = 1 + (Math.PI * 2 / seg) * 0.95;
    const pos = [0, 0, 0], idx = []; let r = 1.4, ring = 0;
    while (r < 9000) {
      for (let j = 0; j < seg; j++) { const a = ((j + (ring % 2) * 0.5) / seg) * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
      const b = 1 + ring * seg, p = b - seg;
      for (let j = 0; j < seg; j++) {
        const n = (j + 1) % seg;
        if (!ring) idx.push(0, b + n, b + j); else idx.push(p + j, b + n, b + j, p + j, p + n, b + n);
      }
      ring++; r = Math.max(r + 0.6, r * growth);
    }
    const mesh = new Mesh('oceanSheet', this.scene), vd = new VertexData();
    vd.positions = new Float32Array(pos); vd.indices = new Uint32Array(idx); vd.applyToMesh(mesh);
    mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true; mesh.alphaIndex = 1; mesh.applyFog = false;
    const mat = new ShaderMaterial('oceanSheetMat', this.scene, { vertex: 'gaOcean', fragment: 'gaOcean' }, {
      attributes: ['position'], samplers: ['heightMap', 'depthMap', 'noiseTex'], needAlphaBlending: true,
      uniforms: ['viewProjection', 'uOffset', 'cameraPosition', 'time', 'uAmp', 'uGale', 'uTile', 'uRes', 'uDepth', 'uFogDensity', 'uWind', 'uWindDir', 'uShips', 'uHulls', 'uMurk', 'uLamp', 'uRainHaze', ...ATMOS_UNIFORMS],
    });
    mat.backFaceCulling = false; mat.needDepthPrePass = false; mat.forceDepthWrite = true;
    mat.setTexture('heightMap', this.texture); mat.setTexture('depthMap', this.depthTex); mat.setTexture('noiseTex', noiseTexture(this.scene));
    mat.setFloat('uAmp', this.amp); mat.setFloat('uTile', this.tile); mat.setFloat('uRes', this.res); mat.setFloat('uFogDensity', 0.00016); mat.setFloat('uWind', 12); mat.setFloat('time', 0);
    for (const k of ['night', 'storm', 'uLdr']) mat.setFloat(k, 0); mat.setVector4('uGale', new Vector4(2, 0, 0.105, 0));
    mat.setVector4('uDepth', new Vector4(1e8, 1e8, 1, 0)); mat.setVector4('uMurk', new Vector4(0, 0, 0, 0));
    mat.setVector2('uOffset', new Vector2(0, 0)); mat.setArray4('uShips', new Array(32).fill(0)); mat.setArray4('uHulls', new Array(32).fill(0)); mat.setVector2('uWindDir', new Vector2(0, 1));
    mat.setVector3('sunDir', new Vector3(0.4, 0.8, 0.3).normalize()); mat.setColor3('sunColor', new Color3(1, 0.95, 0.86)); mat.setColor3('zenith', new Color3(0.075, 0.215, 0.56)); mat.setColor3('horizon', new Color3(0.5, 0.68, 0.86));
    mesh.material = mat;
    this.materials.push(mat); this.meshes.push(mesh);
  }

  // World-space bilinear height sample (used by buoyancy).
  // Mirrors swell() in the shader, so hulls ride the waves you can see.
  sampleHeight(x, z) {
    const rx = 0.7986 * x - 0.6018 * z, rz = 0.6018 * x + 0.7986 * z;
    const d = this._depthSample(x, z), t = Math.min(1, d / 11), calm = 0.1 + 0.9 * t * t * (3 - 2 * t);
    return (this._field(x, z, this.tile) + this._field(rx, rz, this.tile * 0.137) * this.octave) * this.amp * calm;
  }
  _field(x, z, tile) {
    const n = this.res;
    let u = (x / tile + 0.5) * n, v = (z / tile + 0.5) * n;
    u = ((u % n) + n) % n; v = ((v % n) + n) % n;
    const iu = Math.floor(u), iv = Math.floor(v), fx = u - iu, fy = v - iv, H = this.worldHeight; let sum = 0;
    for (let j = 0; j < 4; j++) { const row = ((iv + j - 1 + n) % n) * n; sum += spline(fy, j) * (spline(fx, 0) * H[row + (iu - 1 + n) % n] + spline(fx, 1) * H[row + iu % n] + spline(fx, 2) * H[row + (iu + 1) % n] + spline(fx, 3) * H[row + (iu + 2) % n]); }
    return sum;
  }

  sampleGround(x, z) { return this.sampleHeight(x, z); }

  /** Still-water depth of the seabed here (20 m is as deep as it is charted). */
  seabed(x, z) { return this._depthSample(x, z); }
  /** Colour and thickness of the water when the camera is under it; density 0 above. */
  setMurk(c, density) { for (const m of this.materials) m.setVector4('uMurk', new Vector4(c.r, c.g, c.b, density)); }

  setShipSize(length, beam) { this._size = [length, beam]; }
  // Other hulls near the camera: [{ x, z, heading, length, beam, speed }], nearest first.
  setTraffic(list) { this._traffic = list; }

  // Pins hull foam to a moored ship while the camera goes ashore; null releases.
  setShipPose(x, z, heading = 0) { this._pose = x == null ? null : { x, z, heading }; }

  follow(player) {
    this._updateDepth(player.x, player.z);
    if (this._lastFollowPos) {
      const dx = player.x - this._lastFollowPos.x, dz = player.z - this._lastFollowPos.z;
      const dist = Math.hypot(dx, dz);
      const dt = this._lastDt || 1 / 60;
      if (dist > 80) {
        this._wake = 0; // teleport / scene change
      } else if (dist > 0.0005) {
        const speed = dist / dt;
        const nx = dx / dist, nz = dz / dist;
        this._wakeDirX = this._wakeDirX * 0.72 + nx * 0.28;
        this._wakeDirZ = this._wakeDirZ * 0.72 + nz * 0.28;
        const target = Math.max(0, Math.min(1, (speed - 3.2) / 4.6));
        this._wake += (target - this._wake) * Math.min(1, dt * (target > this._wake ? 2.8 : 0.5)); // foam outlives the speed that made it
        // Curvature of the track, eased over the seconds it takes to lay one down.
        if (player.heading != null) { let dh = player.heading - (this._lastHead ?? player.heading); dh = Math.atan2(Math.sin(dh), Math.cos(dh)); this._lastHead = player.heading; const bend = speed > 1.5 ? Math.max(-0.022, Math.min(0.022, dh / dist)) : 0; this._bend = (this._bend || 0) + (bend - (this._bend || 0)) * Math.min(1, dt * 0.7); }
        if (speed < 1.0) this._wake += (0 - this._wake) * Math.min(1, dt * 0.4);
      }
    }
    this._lastFollowPos = { x: player.x, z: player.z }; this._centre = player; this.layHulls();
  }

  /** Tell the water where every hull lies. Boats go on moving while a free camera leaves the sea where it was. */
  layHulls() {
    const player = this._centre; if (!player) return;
    for (const m of this.meshes) {
      if (m.material) {
        m.material.setVector2('uOffset', new Vector2(player.x, player.z));
        const A = (this._shipA ||= new Array(32).fill(0)), K = (this._hullA ||= new Array(32).fill(0)), q = this._pose, h = player.heading;
        K.fill(0);
        const put = (i, x, z, sx, sz, l, w, wake, bend = 0) => { K[i * 4 + 3] = bend; A[i * 4] = x; A[i * 4 + 1] = z; A[i * 4 + 2] = sx; A[i * 4 + 3] = sz; K[i * 4] = l; K[i * 4 + 1] = w; K[i * 4 + 2] = wake; };
        const [l, w] = this._size || [0, 0];
        if (q) put(0, q.x, q.z, Math.sin(q.heading), Math.cos(q.heading), l, w, 0);
        else if (h != null) { // the wash may trail her a little, but the dry patch turns with the hull or shows beside it
          let slip = this._wake > 0.2 ? Math.atan2(this._wakeDirX, this._wakeDirZ) - h : 0; slip = Math.max(-0.1, Math.min(0.1, Math.atan2(Math.sin(slip), Math.cos(slip))));
          put(0, player.x, player.z, Math.sin(h + slip), Math.cos(h + slip), l, w, this._wake, this._bend || 0);
        }
        (this._traffic || []).slice(0, 7).forEach((t, i) => put(i + 1, t.x, t.z, Math.sin(t.heading), Math.cos(t.heading), t.length, t.beam, t.wake ?? Math.min(1, Math.max(0, ((t.speed || 0) - 1.5) / 5))));
        m.material.setArray4('uShips', A); m.material.setArray4('uHulls', K);
      }
    }
  }

  // QA: compare the GPU FFT against the CPU reference with the same spectrum.
  async debugParity() {
    if (!this.compute) return { ok: false, reason: 'WebGPU compute not active', status: this.computeStatus };
    const t = this.time + 0.37;
    this.computeEnabled = false;
    this.update(1 / 30, {});
    // Force the CPU reference at exactly t.
    this._cpuEvolve(t);
    const cpu = new Float32Array(this.worldHeight);
    const gain = this.gain;
    this.compute.setGain(gain);
    // Wait for any in-flight readback, then dispatch exactly at t.
    const waitStart = performance.now();
    while (this.compute.pending && performance.now() - waitStart < 5000) await new Promise((r) => setTimeout(r, 16));
    const before = this.compute.frames;
    this.compute.update(t);
    const started = performance.now();
    while (this.compute.frames <= before && performance.now() - started < 5000) {
      await new Promise((r) => setTimeout(r, 16));
    }
    this.computeEnabled = true;
    const gpu = this.compute.latest?.height;
    if (!gpu) return { ok: false, reason: 'no GPU readback', status: this.computeStatus };
    let sa = 0, sb = 0, sab = 0, diff = 0, max = 0;
    for (let i = 0; i < cpu.length; i++) {
      const a = cpu[i], b = gpu[i];
      sa += a * a; sb += b * b; sab += a * b;
      const d = Math.abs(a - b); diff += d; if (d > max) max = d;
    }
    const corr = sab / Math.max(1e-9, Math.sqrt(sa * sb));
    return {
      ok: corr > 0.9, correlation: corr, meanAbsDiff: diff / cpu.length, maxAbsDiff: max,
      cpuMax: Math.sqrt(sa / cpu.length), gpuMax: Math.sqrt(sb / cpu.length),
      frames: this.compute.frames, status: this.computeStatus, elapsedMs: performance.now() - started,
    };
  }

  _cpuEvolve(t) {
    const n = this.res;
    this._evolve(t);
    this._fft2(this.sre, this.sim, true);
    let maxH = 0.001;
    for (let i = 0; i < n * n; i++) {
      const h = this.sre[i] / (n * n);
      this.height[i] = h;
      if (Math.abs(h) > maxH) maxH = Math.abs(h);
    }
    const scale = this.gain;
    for (let i = 0; i < n * n; i++) {
      this.worldHeight[i] = this.height[i] * scale;
      this.foam[i] = 0;
    }
  }

  setVisible(v) { for (const m of this.meshes) m.setEnabled(v); }
  dispose() { this.compute?.dispose?.(); this.texture.dispose(); this.depthTex.dispose(); for (const m of this.meshes) m.dispose(); for (const m of this.materials) m.dispose(); }
}
