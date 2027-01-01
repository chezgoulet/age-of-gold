// Townsfolk. Bodies and clothes come from tools/build-world-people.py; every
// person shares the Universal Animation Library skeleton. Two ways to draw one:
//  - instantiatePerson(): a live skeleton for the player, duels and set pieces
//  - Crowd: baked skinning matrices in a texture plus thin instances, so a
//    whole town of animated people costs a couple of draws per archetype.
import { solveStrokes } from './poses.js';
import { STANCES } from './stance.js';
import { STAND_IN, captured } from './motion.js';
import '@babylonjs/loaders/glTF/index.js';
import { gripFrameFrom } from './weapons.js';
import {
  LoadAssetContainerAsync, TransformNode, Matrix, Quaternion, Vector3, Color3, RawTexture, Texture, Engine,
  MaterialPluginBase, PBRMaterial, BakedVertexAnimationManager, Frustum, Plane, ShaderStore, ShaderLanguage,
} from '@babylonjs/core';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import '@babylonjs/core/ShadersWGSL/ShadersInclude/bakedVertexAnimation.js';
import '@babylonjs/core/Shaders/ShadersInclude/bakedVertexAnimation.js';
import { getAssetLib } from './assets.js';
import { GAZE, NECK, Face, Head, Drape, breeze } from './faces.js';

// The CPU picks frames, so the stock time-driven include is replaced by one
// that interpolates frame x and crossfades to frame y by z.
// The shadow map overlooks anything nearer than a hand's breadth, and a hat brim stands right at that limit: its shadow came and
// went over the cheek in feathers. Heads look this much further towards the sun, past the hat, so only others shade a face.
const CLEAR = '0.16';
const HATLESS = (w) => { const I = w ? 'vertexOutputs.' : ''; return `
#if defined(GAFACE) && defined(SHADOWS)
{${w ? 'let up: f32' : 'float up'}=smoothstep(1.38,1.48,positionUpdated.y)*${CLEAR};
${[0, 1].flatMap((l) => [0, 1].map((c) => { const m = `lightMatrix${l}[${c}]`, L = !w ? m : `gaL${l}${c}`; return `#if defined(SHADOWCSM${l}) && SHADOWCSMNUM_CASCADES${l}>${c}
${w ? `#ifdef SHADOWCSMUBO${l}
let ${L}: mat4x4f=cascades${l}.lightMatrix[${c}];
#else
let ${L}: mat4x4f=uniforms.${m};
#endif
` : ''}${I}vPositionFromLight${l}${w ? `_${c}` : `[${c}]`}.z-=length(${w ? 'vec3f' : 'vec3'}(${L}[0].z,${L}[1].z,${L}[2].z))*up;
#endif`; })).join('\n')}
}
#endif
`; };

// Most points hang on one bone or two, so empty influences are never looked up, nor is a second frame for those far enough off to do without.
const READ = 'readMatrixFromRawSamplerVAT(bakedVertexAnimationTexture,', LIMBS = [0, 1, 2, 3], THIN = '0.004';
const VAT = (w) => {
  const I = w ? 'vertexInputs.' : '', f = (n) => (w ? `let ${n}: f32` : `float ${n}`), vf = w ? 'var ws: f32' : 'float ws', mat = (n) => (w ? `var ${n}: mat4x4<f32>` : `mat4 ${n}=mat4(0.0)`);
  const each = (m, body) => LIMBS.map((i) => `if (${I}matricesWeights[${i}]>${THIN}) {${m}=${m}+${body(`${I}matricesIndices[${i}]`)}*${I}matricesWeights[${i}];}`).join('\n');
  return `#ifdef BAKED_VERTEX_ANIMATION_TEXTURE
{
#ifdef INSTANCES
${w ? 'let vs: vec4f' : 'vec4 vs'}=${I}bakedVertexAnimationSettingsInstanced;
#else
${w ? 'let vs: vec4f=uniforms.' : 'vec4 vs='}bakedVertexAnimationSettings;
#endif
${f('vz')}=fract(vs.z);${f('f0')}=floor(vs.x);${f('ft')}=vs.x-f0;${mat('vm')};${vf}=0.0;
${LIMBS.map((i) => `if (${I}matricesWeights[${i}]>${THIN}) {ws=ws+${I}matricesWeights[${i}];}`).join('')}
if (ft>0.001) {
${each('vm', (b) => `(${READ}${b},f0)*(1.0-ft)+${READ}${b},f0+1.0)*ft)`)}
} else {
${each('vm', (b) => `${READ}${b},f0)`)}
}
if (vz>0.001) {${mat('vb')};
${each('vb', (b) => `${READ}${b},floor(vs.y))`)}
vm=vm*(1.0-vz)+vb*vz;}
finalWorld=finalWorld*(vm*(1.0/max(ws,0.001)));}
#endif
`;
};
ShaderStore.IncludesShadersStoreWGSL.bakedVertexAnimation = VAT(true); ShaderStore.IncludesShadersStore.bakedVertexAnimation = VAT(false);

/** The head and the upper part of the neck turned on the spine, before the body is posed: full at the jaw, nothing at the collar. */
const TURN_HEAD = (w) => { const z = `${w ? 'vertexInputs.' : ''}bakedVertexAnimationSettingsInstanced.z`, v = (t, g, n) => (w ? `let ${n}: ${t}` : `${g} ${n}`), V3 = w ? 'vec3f' : 'vec3', V2 = w ? 'vec2f' : 'vec2';
  const about = (p, o) => `${V3}(${p}.x*hc.x+(${o})*hs.x,${p}.y`, spin = (n, p, y, d) => `${v('vec3f', 'vec3', n)}=${V3}(${p}.x,(${y})*hc.y+(${d})*hs.y,(${d})*hc.y-(${y})*hs.y);`;
  return `#if defined(INSTANCES) && defined(BAKED_VERTEX_ANIMATION_TEXTURE)
if (${z}>=1.0 && positionUpdated.y>${COLLAR} && abs(positionUpdated.x)<0.24) {${v('f32', 'float', 'hq')}=floor(${z});${v('f32', 'float', 'hp')}=floor(hq/512.0);
${v('f32', 'float', 'hk')}=smoothstep(${COLLAR},${JAW},positionUpdated.y);${v('vec2f', 'vec2', 'ha')}=${V2}((hq-hp*512.0)/255.0-1.0,hp/31.0-1.0)*${V2}(${NECK[0].toFixed(2)},${NECK[1].toFixed(2)})*hk;
${v('vec2f', 'vec2', 'hs')}=sin(ha);${v('vec2f', 'vec2', 'hc')}=cos(ha);${spin('hu', 'positionUpdated', `positionUpdated.y-${NAPE[0]}`, `positionUpdated.z-(${NAPE[1]})`)}
positionUpdated=${about('hu', 'hu.z')}+${NAPE[0]},hu.z*hc.x-hu.x*hs.x+(${NAPE[1]}));
#ifdef NORMAL
${spin('hn', 'normalUpdated', 'normalUpdated.y', 'normalUpdated.z')}normalUpdated=${about('hn', 'hn.z')},hn.z*hc.x-hn.x*hs.x);
#endif
}
#endif`; };

const BASE = `${import.meta.env?.BASE_URL || './'}assets/world/people/`;
const lib = { scene: null, index: null, people: new Map(), loading: null };

// Family likeness: one number per person, 0.9 to just under 1, stirred into six face shapes
// and the tone of skin and hair. Exactly 1 leaves the sculpted face alone (the captain's).
export const KIN = [10, 73.1, 317.3, 97.9, 211.7, 463.9];
// How far each shape may go (nose width, nose length, jaw, chin, cheeks, mouth), least and most. The same reach for all either way
// gave one in three no chin to speak of or lips from cheek to cheek.
export const KIN_REACH = [[-1.1, 1.2], [-0.8, 1.0], [-0.55, 1.0], [-0.3, 0.85], [-0.9, 1.0], [-0.7, 0.55]];
// The same number settles who goes bareheaded and who is shaven, bearded or moustached.
// Parts nobody wears are folded to a point (tags come from build-world-people.py).
const LOOK = ['577.3', '739.1', '853.7'], BARE = '0.36';
const KIN_MULT = KIN.map((k) => k.toFixed(1)).join(','), [KIN_LEAST, KIN_MOST] = [0, 1].map((i) => KIN_REACH.map((r) => r[i].toFixed(2)).join(','));
export const kinOf = (person, seed) => (person === 'captain' ? 1 : 0.9 + ((Math.imul(seed ^ (seed >>> 13), 1540483477) >>> 8) % 9973) / 99800);
/** Whether somebody of this name goes without a hat: the shader's own sum. */
export const bareheaded = (person, name) => { const v = (kinOf(person, hashSeed(name)) - 0.9) * LOOK[0]; return v - Math.floor(v) < BARE - 0.02; };
const BROW = '1.44'; // metres up the unposed body; nothing lower belongs to a face (tests/faces.test.js)
const COLLAR = '1.46', JAW = '1.55', NAPE = ['1.53', '-0.01']; // where a turning neck begins and ends, and what it turns about: up, forward
const RELIEF = '0.00016'; // metres from the bottom of the deepest pore to the top of the highest fold
const GOWN = '5.0'; // the governor's daughter wears silk painted blue: this lifts it to the pale weave the dyes expect
const FACE_RANGE = '0.05'; // metres, as written by build-world-faces.py
/** Where the face in conversation is, and how much light is held up to it: x, y, z, strength. */
export const portraitLight = [0, 0, 0, 0];
// Albedo alpha is a dye mask: 1 undyed .. 0.55 fully dyed (0 is cut away). Hair and skin are never dyed: along the cut
// edge of the hair the mask passes through every value, and drew a line in the colour of the clothes.
class DyePlugin extends MaterialPluginBase {
  constructor(m) { super(m, 'GaDye', 170, { GADYE: false, GAFACE: false, GASKIN: false, GAGOWN: false }, true, true); this.dye = new Color3(1, 1, 1); this.face = null; this.weights = [0, 0, 0, 0]; this.sway = breeze; this.kin = 1; this.gaze = [0, 0]; this.tone = 0.9; }
  getClassName() { return 'DyePlugin'; }
  isCompatible() { return true; }
  prepareDefines(d) { d.GADYE = true; d.GAFACE = !!this.face; d.GASKIN = !!this.face?.skin; d.GAGOWN = this.face?.name === 'daughter'; }
  getSamplers(l) { l.push('gaFaceTex', 'gaSkinTex'); }
  getUniforms(lang) {
    return { ubo: [{ name: 'gaDye', size: 4, type: 'vec4' }, { name: 'gaFace', size: 4, type: 'vec4' }, { name: 'gaSway', size: 4, type: 'vec4' }, { name: 'gaKin', size: 4, type: 'vec4' }, { name: 'gaTalk', size: 4, type: 'vec4' }, { name: 'gaChart', size: 4, type: 'vec4' }, { name: 'gaLip', size: 4, type: 'vec4' }, { name: 'gaHair', size: 4, type: 'vec4' }], vertex: lang === ShaderLanguage.WGSL ? '' : 'uniform vec4 gaDye;uniform vec4 gaFace;uniform vec4 gaSway;uniform vec4 gaKin;uniform vec4 gaTalk;uniform vec4 gaChart;uniform vec4 gaLip;uniform vec4 gaHair;', fragment: lang === ShaderLanguage.WGSL ? '' : 'uniform vec4 gaDye;uniform vec4 gaFace;uniform vec4 gaSway;uniform vec4 gaKin;uniform vec4 gaTalk;uniform vec4 gaChart;uniform vec4 gaLip;uniform vec4 gaHair;' };
  }
  bindForSubMesh(ubo) {
    ubo.updateFloat4('gaDye', this.dye.r, this.dye.g, this.dye.b, this.face?.count || 0); const w = this.weights; ubo.updateFloat4('gaFace', w[0], w[1], w[2], w[3]); const v = this.sway; ubo.updateFloat4('gaSway', v[0], v[1], v[2], v[3]); ubo.updateFloat4('gaKin', this.kin, this.gaze[0], this.gaze[1], (this.face?.bare ?? 1e6) + this.tone); ubo.updateFloat4('gaTalk', portraitLight[0], portraitLight[1], portraitLight[2], portraitLight[3]);
    if (this.face) ubo.setTexture('gaFaceTex', this.face.tex);
    if (this.face?.skin) { const c = this.face.chart; ubo.updateFloat4('gaChart', c[0], c[1], c[2], c[3]); ubo.updateFloat4('gaLip', ...this.face.lips, COMB[this.face.name] || 0); ubo.updateFloat4('gaHair', ...(this.face.hair || [0, 0, 0]), this.face.hair ? 1 : 0); ubo.setTexture('gaSkinTex', this.face.skin); }
  }
  getCustomCode(type, lang) {
    if (type === 'vertex') return lang === ShaderLanguage.WGSL ? { CUSTOM_VERTEX_DEFINITIONS: `
#ifdef GAFACE
var gaFaceTex: texture_2d<f32>;
varying vGaEye: vec3f;
#endif
`, CUSTOM_VERTEX_UPDATE_POSITION: `
#ifdef GAFACE
{var fw: vec4f=uniforms.gaFace;
#if defined(INSTANCES) && defined(BAKED_VERTEX_ANIMATION_TEXTURE)
let fp: u32=u32(vertexInputs.bakedVertexAnimationSettingsInstanced.w+0.5);fw=vec4f(f32(fp&63u),f32((fp>>6u)&63u),f32((fp>>12u)&63u),f32((fp>>18u)&31u)*2.0323)/63.0;
#endif
if (positionUpdated.y>${BROW} && fw.x+fw.y+fw.z+fw.w>0.004) {let fc: i32=i32(uniforms.gaDye.w+0.5);
for (var k: i32=0;k<4;k++) {let fi: i32=i32(vertexInputs.vertexIndex)+k*fc;
positionUpdated+=(textureLoad(gaFaceTex,vec2i(fi&255,fi>>8u),0).xyz*255.0-128.0)*(${FACE_RANGE}/127.0)*fw[k];}}
var ks: f32=uniforms.gaKin.x;
#if defined(INSTANCES) && defined(INSTANCESCOLOR)
ks=vertexInputs.instanceColor.a;
#endif
#if defined(INSTANCES) && defined(BAKED_VERTEX_ANIMATION_TEXTURE)
if (vertexInputs.bakedVertexAnimationSettingsInstanced.w<8388607.0) {ks=1.0;}
#endif
if (ks<0.9999 && positionUpdated.y>${BROW}) {let kc: i32=i32(uniforms.gaDye.w+0.5);var km: array<f32,6>=array<f32,6>(${KIN_MULT});var kl: array<f32,6>=array<f32,6>(${KIN_LEAST});var kh: array<f32,6>=array<f32,6>(${KIN_MOST});
for (var k: i32=0;k<6;k++) {let ki: i32=i32(vertexInputs.vertexIndex)+(k+4)*kc;
positionUpdated+=(textureLoad(gaFaceTex,vec2i(ki&255,ki>>8u),0).xyz*255.0-128.0)*(${FACE_RANGE}/127.0)*mix(kl[k],kh[k],fract((ks-0.9)*km[k]));}}
{var gz: vec2f=uniforms.gaKin.yz;var near: bool=true;vertexOutputs.vGaEye=vec3f(0.0);
#if defined(INSTANCES) && defined(BAKED_VERTEX_ANIMATION_TEXTURE)
let gq: i32=i32(fract(vertexInputs.bakedVertexAnimationSettingsInstanced.y)*2048.0+0.5);
gz=select(vec2f(0.0),vec2f(f32(gq&63)/31.0-1.0,f32(gq>>6u)/15.0-1.0)*vec2f(${GAZE.join(',')}),vertexInputs.bakedVertexAnimationSettingsInstanced.w>8388607.0);near=vertexInputs.bakedVertexAnimationSettingsInstanced.w>8388607.0;
#endif
if (near) {vertexOutputs.vGaEye=vec3f(vertexInputs.position.xy,vertexInputs.position.z-20.0);}
let bare: i32=i32(uniforms.gaKin.w);let lock: bool=i32(vertexInputs.vertexIndex)>=bare;
if (near&&(lock||(positionUpdated.z>0.09&&positionUpdated.y>1.58&&abs(positionUpdated.x)<0.06))) {var ea: vec3f;let ec: i32=i32(uniforms.gaDye.w+0.5);
for (var k: i32=0;k<3;k++) {let ei: i32=i32(vertexInputs.vertexIndex)+(k+1)*ec;ea[k]=(textureLoad(gaFaceTex,vec2i(ei&255,ei>>8u),0).w*255.0-128.0)*(0.03/127.0);}
if (lock) {if (ea.x>0.0219) {let bh: f32=vertexInputs.position.y-uniforms.gaChart.y-0.132;vertexOutputs.vGaEye=vec3f(ea.y/0.03,ea.z/0.03,select(4.0,6.0,bh>0.004&&bh<0.031&&abs(vertexInputs.position.x)<0.056&&vertexInputs.position.z>uniforms.gaChart.x+0.06)+(ea.x/0.03*127.0-94.0)/34.0);}}
else if (dot(ea,ea)>0.00003) {vertexOutputs.vGaEye=ea*70.0*(1.0+1.6*fw.y);let gs: vec2f=sin(gz);let gc: vec2f=cos(gz);
let up: vec3f=vec3f(ea.x,ea.y*gc.y+ea.z*gs.y,ea.z*gc.y-ea.y*gs.y);
positionUpdated+=vec3f(up.x*gc.x+up.z*gs.x,up.y,up.z*gc.x-up.x*gs.x)-ea;
#ifdef NORMAL
let un: vec3f=vec3f(normalUpdated.x,normalUpdated.y*gc.y+normalUpdated.z*gs.y,normalUpdated.z*gc.y-normalUpdated.y*gs.y);normalUpdated=vec3f(un.x*gc.x+un.z*gs.x,un.y,un.z*gc.x-un.x*gs.x);
#endif
}}}}
{var pk: f32=uniforms.gaKin.x;var pr: i32=4;
#if defined(INSTANCES) && defined(INSTANCESCOLOR)
pk=vertexInputs.instanceColor.a;
#endif
#if defined(INSTANCES) && defined(BAKED_VERTEX_ANIMATION_TEXTURE)
if (vertexInputs.bakedVertexAnimationSettingsInstanced.w<8388607.0) {pr=10;}
#endif
let pi: i32=i32(vertexInputs.vertexIndex)+pr*i32(uniforms.gaDye.w+0.5);let part: i32=i32(textureLoad(gaFaceTex,vec2i(pi&255,pi>>8u),0).w*255.0+0.5)-128;
if (part>0) {var hat: bool=true;var chin: i32=3;
if (pk<0.9999) {hat=fract((pk-0.9)*${LOOK[0]})>=${BARE};let grow: f32=fract((pk-0.9)*${LOOK[1]});chin=select(select(4,3,grow<0.72),0,grow<0.40);}
if ((part==1&&!hat)||(part==2&&hat)||(part>2&&part!=chin)) {positionUpdated=vec3f(0.0,1.6,0.0);}
if (part>2&&vertexOutputs.vGaEye.z< -10.0) {vertexOutputs.vGaEye.z-=20.0;}}}
${TURN_HEAD(true)}
#endif
`, CUSTOM_VERTEX_MAIN_END: HATLESS(true), CUSTOM_VERTEX_UPDATE_WORLDPOS: `
worldPos=vec4f(worldPos.xyz/worldPos.w,1.0);vertexOutputs.vPositionW=worldPos.xyz; // weights kept in bytes add up to a hair over or under one: nothing on screen, but metres to a lamp, this far from the origin
#ifdef GAFACE
{var on: bool=uniforms.gaSway.w>0.0;
#if defined(INSTANCES) && defined(BAKED_VERTEX_ANIMATION_TEXTURE)
on=on&&vertexInputs.bakedVertexAnimationSettingsInstanced.w>8388607.0;
#endif
if (on) {let ci: i32=i32(vertexInputs.vertexIndex);let cw: f32=(textureLoad(gaFaceTex,vec2i(ci&255,ci>>8u),0).w*255.0-128.0)/127.0;
if (cw>0.01) {let ph: f32=uniforms.gaSway.z*4.3+worldPos.x*5.0+worldPos.z*4.0+worldPos.y*3.0;let fl: f32=uniforms.gaSway.w*cw;
worldPos=vec4f(worldPos.x+uniforms.gaSway.x*cw+sin(ph)*fl,worldPos.y+length(uniforms.gaSway.xy)*cw*0.3,worldPos.z+uniforms.gaSway.y*cw+cos(ph*0.83)*fl,worldPos.w);}}}
#endif
` } : { CUSTOM_VERTEX_DEFINITIONS: `
#ifdef GAFACE
uniform highp sampler2D gaFaceTex;
varying vec3 vGaEye;
#endif
`, CUSTOM_VERTEX_UPDATE_POSITION: `
#ifdef GAFACE
{vec4 fw=gaFace;
#if defined(INSTANCES) && defined(BAKED_VERTEX_ANIMATION_TEXTURE)
int fp=int(bakedVertexAnimationSettingsInstanced.w+0.5);fw=vec4(float(fp&63),float((fp>>6)&63),float((fp>>12)&63),float((fp>>18)&31)*2.0323)/63.0;
#endif
if (positionUpdated.y>${BROW} && fw.x+fw.y+fw.z+fw.w>0.004) {int fc=int(gaDye.w+0.5);
for (int k=0;k<4;k++) {int fi=gl_VertexID+k*fc;
positionUpdated+=(texelFetch(gaFaceTex,ivec2(fi&255,fi>>8),0).xyz*255.0-128.0)*(${FACE_RANGE}/127.0)*fw[k];}}
float ks=gaKin.x;
#if defined(INSTANCES) && defined(INSTANCESCOLOR)
ks=instanceColor.a;
#endif
#if defined(INSTANCES) && defined(BAKED_VERTEX_ANIMATION_TEXTURE)
if (bakedVertexAnimationSettingsInstanced.w<8388607.0) ks=1.0;
#endif
if (ks<0.9999 && positionUpdated.y>${BROW}) {int kc=int(gaDye.w+0.5);float km[6]=float[6](${KIN_MULT}),kl[6]=float[6](${KIN_LEAST}),kh[6]=float[6](${KIN_MOST});
for (int k=0;k<6;k++) {int ki=gl_VertexID+(k+4)*kc;
positionUpdated+=(texelFetch(gaFaceTex,ivec2(ki&255,ki>>8),0).xyz*255.0-128.0)*(${FACE_RANGE}/127.0)*mix(kl[k],kh[k],fract((ks-0.9)*km[k]));}}
{vec2 gz=gaKin.yz;bool near=true;vGaEye=vec3(0.0);
#if defined(INSTANCES) && defined(BAKED_VERTEX_ANIMATION_TEXTURE)
int gq=int(fract(bakedVertexAnimationSettingsInstanced.y)*2048.0+0.5);
gz=bakedVertexAnimationSettingsInstanced.w>8388607.0?vec2(float(gq&63)/31.0-1.0,float(gq>>6)/15.0-1.0)*vec2(${GAZE.join(',')}):vec2(0.0);near=bakedVertexAnimationSettingsInstanced.w>8388607.0;
#endif
if (near) vGaEye=vec3(position.xy,position.z-20.0);
int bare=int(gaKin.w);bool lock=gl_VertexID>=bare;
if (near&&(lock||(positionUpdated.z>0.09&&positionUpdated.y>1.58&&abs(positionUpdated.x)<0.06))) {vec3 ea;int ec=int(gaDye.w+0.5);
for (int k=0;k<3;k++) {int ei=gl_VertexID+(k+1)*ec;ea[k]=(texelFetch(gaFaceTex,ivec2(ei&255,ei>>8),0).w*255.0-128.0)*(0.03/127.0);}
if (lock) {if (ea.x>0.0219) {float bh=position.y-gaChart.y-0.132;vGaEye=vec3(ea.y/0.03,ea.z/0.03,(bh>0.004&&bh<0.031&&abs(position.x)<0.056&&position.z>gaChart.x+0.06?6.0:4.0)+(ea.x/0.03*127.0-94.0)/34.0);}}
else if (dot(ea,ea)>0.00003) {vGaEye=ea*70.0*(1.0+1.6*fw.y);vec2 gs=sin(gz),gc=cos(gz);
vec3 up=vec3(ea.x,ea.y*gc.y+ea.z*gs.y,ea.z*gc.y-ea.y*gs.y);
positionUpdated+=vec3(up.x*gc.x+up.z*gs.x,up.y,up.z*gc.x-up.x*gs.x)-ea;
#ifdef NORMAL
vec3 un=vec3(normalUpdated.x,normalUpdated.y*gc.y+normalUpdated.z*gs.y,normalUpdated.z*gc.y-normalUpdated.y*gs.y);normalUpdated=vec3(un.x*gc.x+un.z*gs.x,un.y,un.z*gc.x-un.x*gs.x);
#endif
}}}}
{float pk=gaKin.x;int pr=4;
#if defined(INSTANCES) && defined(INSTANCESCOLOR)
pk=instanceColor.a;
#endif
#if defined(INSTANCES) && defined(BAKED_VERTEX_ANIMATION_TEXTURE)
if (bakedVertexAnimationSettingsInstanced.w<8388607.0) pr=10;
#endif
int pi=gl_VertexID+pr*int(gaDye.w+0.5);int part=int(texelFetch(gaFaceTex,ivec2(pi&255,pi>>8),0).w*255.0+0.5)-128;
if (part>0) {bool hat=true;int chin=3;
if (pk<0.9999) {hat=fract((pk-0.9)*${LOOK[0]})>=${BARE};float grow=fract((pk-0.9)*${LOOK[1]});chin=grow<0.40?0:grow<0.72?3:4;}
if ((part==1&&!hat)||(part==2&&hat)||(part>2&&part!=chin)) positionUpdated=vec3(0.0,1.6,0.0);
if (part>2&&vGaEye.z<-10.0) vGaEye.z-=20.0;}}
${TURN_HEAD(false)}
#endif
`, CUSTOM_VERTEX_MAIN_END: HATLESS(false), CUSTOM_VERTEX_UPDATE_WORLDPOS: `
worldPos=vec4(worldPos.xyz/worldPos.w,1.0);vPositionW=worldPos.xyz;
#ifdef GAFACE
{bool on=gaSway.w>0.0;
#if defined(INSTANCES) && defined(BAKED_VERTEX_ANIMATION_TEXTURE)
on=on&&bakedVertexAnimationSettingsInstanced.w>8388607.0;
#endif
if (on) {float cw=(texelFetch(gaFaceTex,ivec2(gl_VertexID&255,gl_VertexID>>8),0).w*255.0-128.0)/127.0;
if (cw>0.01) {float ph=gaSway.z*4.3+worldPos.x*5.0+worldPos.z*4.0+worldPos.y*3.0;float fl=gaSway.w*cw;
worldPos.xyz+=vec3(gaSway.x*cw+sin(ph)*fl,length(gaSway.xy)*cw*0.3,gaSway.y*cw+cos(ph*0.83)*fl);}}}
#endif
` };
    if (type !== 'fragment') return null;
    // The engine lets a shader take derivatives inside a branch only if it also receives shadows. Indoors nothing casts any, and WebGPU refused these.
    return lang === ShaderLanguage.WGSL ? { CUSTOM_FRAGMENT_DEFINITIONS: `\n${Constants.DISABLEUA}\n#ifdef GAFACE\nvarying vGaEye: vec3f;\n#endif\n#ifdef GASKIN\nvar gaSkinTexSampler: sampler;\nvar gaSkinTex: texture_2d<f32>;var<private> gaGrown: f32=0.0;${STRANDS(true)}#endif\n`, CUSTOM_FRAGMENT_BEFORE_LIGHTS: PORES(true), CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: EYE(true), CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: FLESH(true), CUSTOM_FRAGMENT_UPDATE_ALBEDO: `{
      var dm: f32=clamp((1.0-albedoTexture.a)/0.45,0.0,1.0);
#ifdef REFLECTIVITY
dm*=1.0-smoothstep(0.32,0.42,textureSampleLevel(reflectivitySampler,reflectivitySamplerSampler,fragmentInputs.vReflectivityUV,0.0).r);
#endif
var dc: vec3f=uniforms.gaDye.rgb;
      #if defined(INSTANCESCOLOR) && defined(INSTANCES)
      dc=fragmentInputs.vColor.rgb;surfaceAlbedo=surfaceAlbedo/max(dc,vec3f(0.01));
      #endif
      #ifdef GAGOWN
      if (min(dc.r,min(dc.g,dc.b))<0.999) {let blue: f32=smoothstep(1.35,1.9,surfaceAlbedo.b/max(surfaceAlbedo.r,0.002))*smoothstep(1.0,1.25,surfaceAlbedo.b/max(surfaceAlbedo.g,0.002));surfaceAlbedo=mix(surfaceAlbedo,dc*dot(surfaceAlbedo,vec3f(0.3,0.59,0.11))*${GOWN},blue);}
      #endif
      surfaceAlbedo=surfaceAlbedo*mix(vec3f(1.0),dc,dm);surfaceAlbedo+=vec3f(0.003)*exp(-dot(surfaceAlbedo,vec3f(14.0)));}${RIM(true)}${IRIS(true)}` }
      : { CUSTOM_FRAGMENT_DEFINITIONS: `\n#ifdef GAFACE\nvarying vec3 vGaEye;\n#endif\n#ifdef GASKIN\nuniform sampler2D gaSkinTex;float gaGrown=0.0;${STRANDS(false)}#endif\n`, CUSTOM_FRAGMENT_BEFORE_LIGHTS: PORES(false), CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: EYE(false), CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: FLESH(false), CUSTOM_FRAGMENT_UPDATE_ALBEDO: `{
      float dm=clamp((1.0-albedoTexture.a)/0.45,0.0,1.0);
#ifdef REFLECTIVITY
dm*=1.0-smoothstep(0.32,0.42,textureLod(reflectivitySampler,vReflectivityUV,0.0).r);
#endif
vec3 dc=gaDye.rgb;
      #if defined(INSTANCESCOLOR) && defined(INSTANCES)
      dc=vColor.rgb;surfaceAlbedo=surfaceAlbedo/max(dc,vec3(0.01));
      #endif
      #ifdef GAGOWN
      if (min(dc.r,min(dc.g,dc.b))<0.999) {float blue=smoothstep(1.35,1.9,surfaceAlbedo.b/max(surfaceAlbedo.r,0.002))*smoothstep(1.0,1.25,surfaceAlbedo.b/max(surfaceAlbedo.g,0.002));surfaceAlbedo=mix(surfaceAlbedo,dc*dot(surfaceAlbedo,vec3(0.3,0.59,0.11))*${GOWN},blue);}
      #endif
      surfaceAlbedo=surfaceAlbedo*mix(vec3(1.0),dc,dm);surfaceAlbedo+=vec3(0.003)*exp(-dot(surfaceAlbedo,vec3(14.0)));}${RIM(false)}${IRIS(false)}` };
  }
}

// The roughness map's red channel says what a texel is: 1 skin, .75 eye, .5 hair,
// .25 hard goods, 0 cloth. Skin bleeds red at the edge of shadow and carries
// pores, eyes are wet, and cloth shows its weave when you stand close to it.
const EYE = (w) => `
#if defined(REFLECTIVITY)
{${w ? 'let' : 'float'} wet${w ? ': f32' : ''}=smoothstep(0.64,0.7,surfaceMetallicOrReflectivityColorMap.r)*(1.0-smoothstep(0.8,0.86,surfaceMetallicOrReflectivityColorMap.r));
metallicRoughness.g=mix(metallicRoughness.g,0.07,wet);
${w ? 'let' : 'float'} lock${w ? ': f32' : ''}=smoothstep(0.38,0.46,surfaceMetallicOrReflectivityColorMap.r)*(1.0-smoothstep(0.54,0.62,surfaceMetallicOrReflectivityColorMap.r));metallicRoughness.g=mix(metallicRoughness.g,0.86,lock);
${w ? 'let' : 'float'} hide${w ? ': f32' : ''}=smoothstep(0.87,0.96,surfaceMetallicOrReflectivityColorMap.r);${w ? 'let e: vec2f=fragmentInputs.vReflectivityUV*3770.0;' : 'vec2 e=vReflectivityUV*3770.0;'}
metallicRoughness.r*=1.0-hide;metallicRoughness.g=clamp(metallicRoughness.g+hide*(0.09*sin(e.x*0.83+sin(e.y*0.37)*2.0)*sin(e.y*0.71+sin(e.x*0.29)*2.0)*(1.0-smoothstep(0.7,2.2,length(fwidth(e))))+0.10*sin(e.x*0.043+sin(e.y*0.031)*2.0)*sin(e.y*0.037+1.3)),0.05,1.0);}
#endif
`;
// The lids were modelled low: looking straight ahead, half the iris lay under them and white showed beneath, which reads as sleep or contempt.
const DROOP = '0.12';
/** An eye, drawn from where on the ball we are looking: white, dark-rimmed iris with its fibres, pupil. Dark skins have brown eyes; others may have hazel, blue, green or grey. */
const IRIS = (w) => { const f = (n) => (w ? `let ${n}: f32` : `float ${n}`), v = w ? 'vec3f' : 'vec3', v3 = (n) => (w ? `let ${n}: vec3f` : `vec3 ${n}`), pick = (a, b, c) => (w ? `select(${b},${a},${c})` : `((${c})?${a}:${b})`); return `
#ifdef GAFACE
{${v3('ge')}=${w ? 'fragmentInputs.' : ''}vGaEye;${v3('ed')}=ge/max(length(ge),0.001);${w ? 'let eo: vec2f' : 'vec2 eo'}=ed.xy+${w ? 'vec2f' : 'vec2'}(0.0,${DROOP});${f('er')}=length(eo)+step(ed.z,0.0);${f('soft')}=fwidth(er)+0.012;${f('fine')}=clamp(fwidth(ge.x)*2.4-0.35,0.0,1.0);
if (ge.z>3.5) { // a lock of hair: nine strands near to, five, three or one as a strand would be finer than a pixel, each with its own length and shade (from six up a hair of the brow, thin enough for the skin to show through)
${f('hb')}=step(5.5,ge.z);${f('tw')}=ge.z-4.0-hb*2.0;${f('px')}=0.9/max(fwidth(ge.x),0.0001);${f('hn')}=mix(1.0+2.0*step(3.0,px)+2.0*step(5.0,px)+4.0*step(9.0,px),4.0,hb);
${f('hx')}=(ge.x*0.5+0.5)*hn+sin(ge.y*5.0+tw*40.0)*0.3*ge.y*step(2.0,hn);${f('hc')}=floor(hx);${f('hh')}=fract(sin(hc*12.99+tw*278.2)*4375.85);${f('hl')}=0.62+0.43*hh;
// Each springs from its own spot on the skin and is thin there, or a beard begins at a line, as if cut out with scissors.
${f('thin')}=0.46-0.16*step(2.0,hn)-0.08*step(4.0,hn);${f('root')}=smoothstep(0.0,0.16,ge.y-0.07*fract(hh*13.7));
if (abs(hx-hc-0.5)>mix(mix(mix(thin,0.5-0.07*step(2.0,hn),root),0.5-0.14*smoothstep(0.05,0.35,ge.y),hb)-0.5*smoothstep(hl-0.5,hl,ge.y),0.5,fine*hb)) {discard;}

#ifdef GASKIN
surfaceAlbedo=mix(surfaceAlbedo,${w ? 'uniforms.gaHair' : 'gaHair'}.rgb,0.55*(1.0-hb)); // a tail or loose lock is the colour of the head it grows from
#endif
surfaceAlbedo*=mix(0.84+0.32*fract(hh*7.31),0.74+0.52*fract(hh*7.31),hb);surfaceAlbedo=mix(surfaceAlbedo,${w ? 'uniforms.gaLip' : 'gaLip'}.rgb*${v}(0.95,1.25,1.15),hb*0.42);}
else if (ge.z>-10.0 && dot(ge,ge)>0.3) {
${w ? 'var ek: f32=uniforms.gaKin.x' : 'float ek=gaKin.x'};
#if defined(INSTANCESCOLOR) && defined(INSTANCES)
ek=${w ? 'fragmentInputs.' : ''}vColor.a;
#endif
${f('eh')}=fract((ek-0.9)*${LOOK[2]});${w ? 'var hue: vec3f' : 'vec3 hue'}=${v}(0.12,0.050,0.018);
if (fract(${w ? 'uniforms.' : ''}gaKin.w)>0.46) {hue=${pick(`${v}(0.13,0.055,0.02)`, pick(`${v}(0.15,0.088,0.034)`, pick(`${v}(0.125,0.185,0.255)`, pick(`${v}(0.12,0.145,0.088)`, `${v}(0.19,0.22,0.235)`, 'eh<0.88'), 'eh<0.76'), 'eh<0.50'), 'eh<0.32')};}
${f('ea')}=${w ? 'atan2' : 'atan'}(eo.y,eo.x);${f('fib')}=sin(ea*23.0+sin(ea*7.0)*2.2)*0.5+sin(ea*41.0+er*30.0)*0.3;
${f('inner')}=smoothstep(0.15,0.21,er)*(1.0-smoothstep(0.21,0.30,er));
${v3('ir')}=hue*(0.95+fib*0.38)*(1.0-0.78*smoothstep(0.32,0.41,er))+hue.r*${v}(0.40,0.20,0.05)*inner;
${v3('sc')}=mix(${v}(0.47,0.425,0.385),${v}(0.34,0.19,0.16),smoothstep(0.62,0.98,er));
surfaceAlbedo=mix(mix(ir,sc,smoothstep(0.405-soft,0.405+soft,er)),${v}(0.004),1.0-smoothstep(0.15-soft,0.15+soft,er));
// The upper lid and its lashes shade the ball beneath them, and the corners lie deep; the sky stands in the wet of it as one small light.
surfaceAlbedo*=(1.0-0.66*smoothstep(0.02,0.40,ed.y))*(1.0-0.42*smoothstep(0.50,0.86,abs(ed.x)));
${v3('vw')}=normalize(${w ? 'scene.vEyePosition.xyz-fragmentInputs.vPositionW' : 'vEyePosition.xyz-vPositionW'});${v3('rf')}=reflect(-vw,normalize(${w ? 'fragmentInputs.' : ''}vNormalW));${v3('gl')}=normalize(${v}(vw.x,0.0,vw.z)+${v}(vw.z,0.0,-vw.x)*0.30+${v}(0.0,0.27,0.0));
surfaceAlbedo+=${v}(1.25,1.3,1.35)*smoothstep(0.976,0.990,dot(rf,gl))*(1.0-fine);
// The lid is a coarse thing and would leave slivers of white when it shuts (how far shut is told by the length of ge), so behind it the ball turns to lid as well.
${f('lidded')}=smoothstep(0.6,0.95,(length(ge)-1.05)/1.5);${f('lide')}=1.0-2.2*lidded;surfaceAlbedo=mix(surfaceAlbedo,${w ? 'uniforms.gaLip' : 'gaLip'}.rgb*${v}(0.60,0.66,0.56),step(0.01,lidded)*smoothstep(lide-0.08,lide+0.08,ed.y));}}
#endif
`; };
// A beard's stubble is a second skin a hair's breadth over the first. Filtering its cut edge passes through every alpha between, which
// elsewhere means dyed cloth, and ringed the beard with a dark line: keep only what is wholly stubble.
// Within, it is drawn hair by hair from the thickness kept in the blue of the roughness map (tools/build-world-beards.py): short
// strokes combed down the cheek, each there or not by its own chance, so growth thins into bare skin instead of stopping at a line.
const RIM = (w) => { const f = (n) => (w ? `let ${n}: f32` : `float ${n}`), v2 = w ? 'vec2f' : 'vec2', at = w ? 'fragmentInputs.vGaEye' : 'vGaEye'; return `
#if defined(GAFACE) && defined(REFLECTIVITY)
{${w ? 'let bm: vec4f=textureSampleLevel(reflectivitySampler,reflectivitySamplerSampler,fragmentInputs.vReflectivityUV,0.0)' : 'vec4 bm=textureLod(reflectivitySampler,vReflectivityUV,0.0)'};
${w ? 'let bp: vec2f' : 'vec2 bp'}=${v2}(${w ? 'atan2' : 'atan'}(${at}.x,abs(${at}.z+40.0)+0.02)*0.10,${at}.y);${f('bx')}=(bp.x+sin(bp.y*310.0+bp.x*90.0)*0.0006)*2100.0;${f('bc')}=floor(bx);${f('bj')}=fract(sin(bc*12.99)*4375.85);
${f('by')}=bp.y*150.0+bj*7.0;${f('br')}=floor(by);${f('bh')}=fract(sin(bc*78.23+br*37.72)*9631.73);${f('blur')}=clamp(fwidth(bp.y)*1500.0-0.6,0.0,1.0);
if (${at}.z<-30.0 && bm.r>0.8) {
if (albedoTexture.a<0.97) {discard;}
if (bm.b>0.03) {
${f('body')}=smoothstep(0.72,1.0,bm.b);${f('lean')}=abs(fract(bx)-0.5)*2.0;${f('tip')}=1.0-fract(by);
${f('keep')}=mix(clamp((bm.b-bh*0.9)*2.0,0.0,1.0)*1.25*(1.0-tip*tip*0.85),2.0,body); // each stroke hangs to a point
if (mix(step(keep,lean),step(bm.b,0.05),blur)>0.5) {discard;}
#ifdef GASKIN
// It is hair, in the colour of the head above it, and is lit and tinted as hair; the sparse edge is half skin.
gaGrown=smoothstep(0.05,mix(0.62,0.95,blur),bm.b);surfaceAlbedo=mix(surfaceAlbedo*0.85,${w ? 'uniforms.gaHair' : 'gaHair'}.rgb*0.98,gaGrown);
#endif
surfaceAlbedo*=mix(mix(0.70+0.5*bh,0.56+0.42*bh+0.16*(1.0-lean),body),0.82,blur);}}
}
#endif
`; };
// The face's own chart (tools/build-world-complexion.py), wrapped round the head from ear to ear: red is the fine drawing the atlas
// was too small for, green the relief of pores and creases, which turns the light.
// (vGaEye serves three masters, for there is no room for another: skin puts its place on the unposed head there, twenty metres back.)
// No skin is redder than 3.6 to 1; the paint inside the lips is, and shows at the corners of an open mouth.
// The slope of vPositionW from pixel to pixel is mostly rounding this far from the origin and speckles the face, so the pixel's
// footprint is built from the camera's axes and the unposed head (as in relief.js).
/** How each head is combed; as in tools/build-world-hair.py. */
const COMB = { captain: 1, sailor: 1, merchant: 1, gentleman: 1, soldier: 1, maid: 1, goodwife: 1, lady: 1, daughter: 1, girl: 1, pirate: 2, buccaneer: 2, kalinago: 2, islander: 2, governor: 1, topman: 3, docker: 3, smith: 3, publican: 3, carpenter: 3, fisher: 3, beggar: 3, boy: 3, friar: 3, market: 4 };
/** Strands: noise across the comb of the hair at three widths, each fading out before it is finer than a pixel (`d`: cells to a pixel). */
const STRANDS = (w) => { const fn = (n, a, body) => (w ? `fn ${n}(${a.map((k) => `${k}: f32`).join(',')})->f32{${body}}` : `float ${n}(${a.map((k) => `float ${k}`).join(',')}){${body}}`), f = (n) => (w ? `let ${n}: f32` : `float ${n}`); return `
${fn('gaTuft', ['s'], `${f('i')}=floor(s);${f('t')}=s-i;return mix(fract(sin(i*127.1)*4375.85),fract(sin((i+1.0)*127.1)*4375.85),t*t*(3.0-2.0*t))-0.5;`)}
${fn('gaComb', ['s', 'd'], 'return 0.26*gaTuft(s)*(1.0-smoothstep(0.35,1.0,d))+0.42*gaTuft(s*3.7+9.0)*(1.0-smoothstep(0.35,1.0,d*3.7))+0.46*gaTuft(s*10.3+5.0)*(1.0-smoothstep(0.35,1.0,d*10.3));')}
`; };
const PORES = (w) => {
  const V2 = w ? 'vec2f' : 'vec2', V3 = w ? 'vec3f' : 'vec3', I = w ? 'fragmentInputs.' : '', cam = w ? 'scene.' : '', dx = w ? 'dpdx' : 'dFdx', dy = w ? 'dpdy' : 'dFdy', f = (n) => (w ? `let ${n}: f32` : `float ${n}`), v = (n, k = 3) => (w ? `let ${n}: vec${k}f` : `vec${k} ${n}`), chart = w ? 'uniforms.gaChart' : 'gaChart', look = (uv) => (w ? `textureSampleGrad(gaSkinTex,gaSkinTexSampler,${uv},ux,uy)` : `textureGrad(gaSkinTex,${uv},ux,uy)`);
  return `
#if defined(GASKIN) && defined(REFLECTIVITY)
{${f('kind')}=${w ? 'textureSample(reflectivitySampler,reflectivitySamplerSampler,fragmentInputs.vReflectivityUV)' : 'texture2D(reflectivitySampler,vReflectivityUV)'}.r;${v('rp')}=${I}vGaEye+${V3}(0.0,0.0,${w ? 'select(20.0,40.0,fragmentInputs.vGaEye.z< -30.0)' : '(vGaEye.z<-30.0?40.0:20.0)'});${f('turn')}=${w ? 'atan2' : 'atan'}(rp.x,rp.z-${chart}.x);${v('uv', 2)}=${V2}(turn/3.5+0.5,(rp.y-${chart}.y)/${chart}.z);
${v('ux', 2)}=${dx}(uv);${v('uy', 2)}=${dy}(uv);${f('lx')}=length(${dx}(rp));${f('ly')}=length(${dy}(rp));
// Hair that is not a loose lock: strands drawn along the way it is combed (gaLip.w: 1 tied back, 2 hanging, 3 short from the whorl, 4 curled).
${f('comb')}=${w ? 'uniforms.gaLip' : 'gaLip'}.w;${f('mane')}=smoothstep(0.38,0.46,kind)*(1.0-smoothstep(0.54,0.62,kind))*step(${I}vGaEye.z,-10.0)*step(0.5,comb);
${v('hd')}=rp-${V3}(0.0,${chart}.y+0.187,${chart}.x-0.11);${f('tail')}=smoothstep(0.0,0.02,-hd.z);
${f('fan')}=${w ? 'atan2' : 'atan'}(rp.x-${w ? 'select(0.0,0.012,comb>2.5)' : '(comb>2.5?0.012:0.0)'},rp.z-${chart}.x+${w ? 'select(0.02,0.055,comb>2.5)' : '(comb>2.5?0.055:0.02)'});
${f('swept')}=mix(${w ? 'atan2' : 'atan'}(hd.x,hd.y+0.02),rp.x*14.0,tail);${f('wave')}=sin(rp.y*61.0+rp.x*23.0)*0.05+sin(rp.y*173.0-rp.z*90.0)*0.012;
${f('hs')}=(${w ? 'select(fan,swept,comb<1.5)' : '(comb<1.5?swept:fan)'}+wave*${w ? 'select(0.35,2.6,comb>3.5)' : '(comb>3.5?2.6:0.35)'})*24.0;${f('hsx')}=${dx}(hs);${f('hsy')}=${dy}(hs);
if (mane>0.01) {${f('hw')}=abs(hsx)+abs(hsy);${f('c0')}=gaComb(hs,hw);${f('gx')}=clamp(gaComb(hs+hsx,hw)-c0,-0.3,0.3);${f('gy')}=clamp(gaComb(hs+hsy,hw)-c0,-0.3,0.3);
surfaceAlbedo*=1.0+mane*clamp(c0*(1.75+0.55*sin(rp.y*83.0+hs*1.7))-0.05,-0.6,0.9);
${v('hto')}=normalize(${cam}vEyePosition.xyz-${I}vPositionW);${f('hn')}=dot(normalW,hto);${f('hq')}=${w ? 'select(1.0,-1.0,hn<0.0)' : '(hn<0.0?-1.0:1.0)'}*max(abs(hn),0.2);
${v('hr')}=${V3}(${cam}view[0][0],${cam}view[1][0],${cam}view[2][0]);${v('hu')}=${V3}(${cam}view[0][1],${cam}view[1][1],${cam}view[2][1]);${v('hax')}=hr-hto*(dot(normalW,hr)/hq);${v('hay')}=hu-hto*(dot(normalW,hu)/hq);
${v('hpx')}=hax*(lx/max(length(hax),0.01));${v('hpy')}=hay*(ly/max(length(hay),0.01));${v('h1')}=cross(hpy,normalW);${v('h2')}=cross(normalW,hpx);${f('hdet')}=dot(hpx,h1);
normalW=normalize(abs(hdet)*normalW-sign(hdet)*(gx*h1+gy*h2)*0.0009*mane+normalW*1e-9);}
// Where the hair begins, each strand runs on into the brow as far as its own chance takes it (blue of the roughness map, tools/build-world-hairline.py).
${f('grow')}=${w ? 'textureSampleLevel(reflectivitySampler,reflectivitySamplerSampler,fragmentInputs.vReflectivityUV,0.0)' : 'textureLod(reflectivitySampler,vReflectivityUV,0.0)'}.b*step(0.9,kind)*step(${I}vGaEye.z,-10.0)*step(-30.0,${I}vGaEye.z)*${w ? 'uniforms.gaHair' : 'gaHair'}.w;
${f('gs')}=hs*9.0+sin(rp.y*190.0+rp.z*140.0)*0.35;${f('gc')}=floor(gs);${f('gr')}=fract(sin(gc*12.99)*4375.85);${f('gw')}=clamp((abs(hsx)+abs(hsy))*9.0-0.5,0.0,1.0);
if (kind>0.9) {surfaceAlbedo.r=min(surfaceAlbedo.r,surfaceAlbedo.g*3.6+0.01);}
${f('on')}=smoothstep(0.87,0.96,kind)*(1.0-smoothstep(1.5,1.72,abs(turn)))*smoothstep(0.0,0.05,uv.y)*(1.0-smoothstep(0.93,1.0,uv.y))*step(0.0,rp.z-${chart}.x+0.08)*step(${I}vGaEye.z,-10.0);
if (on>0.01) {${v('here')}=${look('uv')}.xyz;${f('hx')}=${look('uv+ux')}.y-here.y;${f('hy')}=${look('uv+uy')}.y-here.y;
surfaceAlbedo*=mix(1.0,here.x*2.0,on);
${v('to')}=normalize(${cam}vEyePosition.xyz-${I}vPositionW);${f('nv')}=dot(normalW,to);${f('square')}=${w ? 'select(1.0,-1.0,nv<0.0)' : '(nv<0.0?-1.0:1.0)'}*max(abs(nv),0.2);
${v('cr')}=${V3}(${cam}view[0][0],${cam}view[1][0],${cam}view[2][0]);${v('cu')}=${V3}(${cam}view[0][1],${cam}view[1][1],${cam}view[2][1]);
${v('ax')}=cr-to*(dot(normalW,cr)/square);${v('ay')}=cu-to*(dot(normalW,cu)/square);
${v('px')}=ax*(lx/max(length(ax),0.01));${v('py')}=ay*(ly/max(length(ay),0.01));
${v('r1')}=cross(py,normalW);${v('r2')}=cross(normalW,px);${f('det')}=dot(px,r1);${v('lean')}=sign(det)*(hx*r1+hy*r2)*${RELIEF}*on;
normalW=normalize(abs(det)*normalW-lean+normalW*1e-9);}
else if (${I}vGaEye.z<-10.0 && kind>0.2 && kind<0.3 && surfaceAlbedo.g>0.3 && abs(turn)<0.45 && abs(rp.y-${chart}.w)<0.014) { // teeth: each its own width, rounded at the edges, dimmer towards the cheeks and the gums
${f('tx')}=abs(rp.x);${f('gap')}=min(min(tx,abs(tx-0.0085)),min(min(abs(tx-0.0150),abs(tx-0.0222)),abs(tx-0.0290)));${f('pix')}=length(${V2}(lx,ly));${f('up')}=rp.y-${chart}.w+0.0027;
surfaceAlbedo*=${V3}(1.12,1.14,1.30)*(1.0-0.36*(1.0-smoothstep(0.0001,0.0007+pix,gap))*clamp(0.0012/max(pix,0.00001),0.0,1.0))*(1.0-0.55*smoothstep(0.004,0.023,tx))*(1.0-0.45*smoothstep(0.001,0.009,abs(up)));}
// Each strand ends where its own chance says, and narrows to a point and pales on the way there.
if (grow>0.03) {${f('left')}=clamp((grow-gr*0.85-0.03)*2.6,0.0,1.0);${f('aside')}=abs(fract(gs)-0.5)*2.0;
gaGrown=mix((1.0-smoothstep(left*1.35-0.35,left*1.35,aside))*smoothstep(0.0,0.35,left)*(0.62+0.38*grow),grow*grow*0.8,gw)*0.92;
surfaceAlbedo=mix(surfaceAlbedo,${w ? 'uniforms.gaHair' : 'gaHair'}.rgb*mix(0.62+0.6*fract(gr*7.31),0.9,gw),gaGrown);}
}
#endif
`;
};
const FLESH = (w) => {
  const V3 = w ? 'vec3f' : 'vec3', f = (n) => (w ? `let ${n}: f32` : `float ${n}`), v3 = (n) => (w ? `let ${n}: vec3f` : `vec3 ${n}`), v2 = (n) => (w ? `let ${n}: vec2f` : `vec2 ${n}`), uv = w ? 'fragmentInputs.vReflectivityUV' : 'vReflectivityUV';
  return `
#if defined(REFLECTIVITY) && !defined(UNLIT)
{${f('id')}=surfaceMetallicOrReflectivityColorMap.r;${v2('q')}=${uv}*3770.0;${f('foot')}=length(fwidth(q));${f('fine')}=1.0-smoothstep(0.7,2.2,foot);${f('knit')}=1.0-smoothstep(0.9,2.6,foot);
${f('cloth')}=1.0-smoothstep(0.08,0.16,id);${w ? 'var kv: f32=uniforms.gaKin.x' : 'float kv=gaKin.x'};
#if defined(INSTANCESCOLOR) && defined(INSTANCES)
kv=${w ? 'fragmentInputs.' : ''}vColor.a;
#endif
${f('own')}=step(kv,0.9999);${f('ka')}=fract((kv-0.9)*37.7)-0.5;${f('kb')}=fract((kv-0.9)*151.3)-0.5;${w ? 'var hairy: f32' : 'float hairy'}=smoothstep(0.38,0.46,id)*(1.0-smoothstep(0.54,0.62,id));${w ? 'var sk: f32' : 'float sk'}=smoothstep(0.87,0.96,id);${f('wet')}=smoothstep(0.64,0.7,id)*(1.0-smoothstep(0.8,0.86,id));

#ifdef GASKIN
hairy=max(hairy,gaGrown);sk*=1.0-gaGrown;
#endif
// Threads about 2 mm apart, over and under, each a little thicker or paler than its neighbour; they melt together before they could shimmer.
${v2('th')}=q*0.27;${v2('tc')}=floor(th);${v2('tr')}=fract(sin(tc*${w ? 'vec2f' : 'vec2'}(12.9898,39.346)+${w ? 'vec2f' : 'vec2'}(1.7,4.1))*4375.85);${v2('tw')}=${w ? 'vec2f' : 'vec2'}(1.0)-abs(fract(th)*2.0-1.0);${f('over')}=${w ? 'select(0.0,1.0,fract((tc.x+tc.y)*0.5)>0.25)' : 'step(0.25,fract((tc.x+tc.y)*0.5))'};
${f('weave')}=(mix(tw.x*(0.7+0.6*tr.x),tw.y*(0.7+0.6*tr.y),over)-0.5)*1.5;${f('pore')}=sin(q.x*0.83+sin(q.y*0.37)*2.0)*sin(q.y*0.71+sin(q.x*0.29)*2.0);
${f('blot')}=sin(q.x*0.027+sin(q.y*0.019)*2.0)*sin(q.y*0.031+sin(q.x*0.023)*2.0);${f('rub')}=sin(q.x*0.11+blot*2.0)*sin(q.y*0.13-blot*1.7);
${f('grain')}=(1.0+knit*cloth*weave*0.17+fine*sk*pore*0.075)*(1.0+cloth*(blot*0.035+rub*0.015));${f('sunned')}=cloth*smoothstep(0.35,0.95,normalW.y)*0.16;
finalDiffuse=mix(finalDiffuse*grain,${V3}(dot(finalDiffuse,${V3}(0.3,0.5,0.2)))*${V3}(1.12,1.08,0.98),sunned);finalAmbient*=grain;
{${v3('felt')}=(1.0-hairy)*(1.0-sk)*(1.0-wet)*exp(-dot(surfaceAlbedo,${V3}(14.0)))*${V3}(0.036,0.033,0.030)/max(surfaceAlbedo,${V3}(0.002));finalDiffuse+=finalDiffuse*felt;finalAmbient+=finalAmbient*felt;}
// Blood near the surface here and there, a scatter of freckles, and the odd coarser patch: nobody is one colour.
{${f('flush')}=sin(q.x*0.047+sin(q.y*0.033)*2.3)*sin(q.y*0.053+sin(q.x*0.041)*1.9);${f('coarse')}=sin(q.x*0.21+sin(q.y*0.17)*2.1)*sin(q.y*0.19+sin(q.x*0.13)*2.4);
${v2('cell')}=floor(q*0.16);${v2('seed')}=fract(sin(${w ? 'vec2f' : 'vec2'}(dot(cell,${w ? 'vec2f' : 'vec2'}(12.9898,78.233)),dot(cell,${w ? 'vec2f' : 'vec2'}(39.346,11.135))))*43758.5453);
${f('dots')}=(1.0-smoothstep(0.05,0.10+0.14*seed.x,length(fract(q*0.16)-0.3-seed*0.4)))*step(0.62,fract(seed.x*7.3+seed.y*3.1))*fine*smoothstep(0.1,0.45,kb)*own;
${v3('live')}=(${V3}(1.0)+sk*(flush*${V3}(0.02,-0.055,-0.045)+coarse*${V3}(0.030,0.036,0.036)))*(${V3}(1.0)-sk*dots*${V3}(0.16,0.27,0.32));finalDiffuse*=live;finalAmbient*=live;}
{${f('scalp')}=sk*(1.0-smoothstep(0.16,0.34,(surfaceAlbedo.r-surfaceAlbedo.b)/(surfaceAlbedo.r+0.003)));
${v3('tone')}=mix(${V3}(1.0),${V3}(1.0+ka*0.44+kb*0.10,1.0+ka*0.50-kb*0.07,1.0+ka*0.58-kb*0.14),own*step(0.9,id)*step(0.01,sk))*mix(${V3}(1.0),exp2(ka*3.8+0.35)*${V3}(1.0+max(kb,-0.08)*0.5,1.0,1.0-max(kb,-0.08)*0.5),own*max(hairy,scalp));finalDiffuse*=tone;finalAmbient*=tone;}
{${f('hot')}=max(surfaceAlbedo.r/max(surfaceAlbedo.g,0.002),1.0);${f('tan')}=max(surfaceAlbedo.g/max(surfaceAlbedo.b,0.002),1.0);
${f('hot2')}=min(hot,1.7)+max(hot-1.7,0.0)*0.42;${f('tan2')}=min(tan,1.45)+max(tan-1.45,0.0)*0.45;
${v3('fair')}=${V3}(1.0,hot/hot2,hot*tan/(hot2*tan2));${f('even')}=dot(surfaceAlbedo,${V3}(0.3,0.59,0.11))/max(dot(surfaceAlbedo*fair,${V3}(0.3,0.59,0.11)),0.0005);
${v3('flesh')}=mix(${V3}(1.0),fair*even,sk);finalDiffuse*=flesh;finalAmbient*=flesh;}
// Dark skin throws back little of what falls on it, but as much of the sky as any other: in shade that sheen is what shows its form.
{${f('sky')}=dot(finalAmbient,${V3}(0.333))/(dot(surfaceAlbedo,${V3}(0.333))+0.004);${f('graze')}=1.0-clamp(dot(normalW,viewDirectionW),0.0,1.0);
${f('dark')}=sk*(1.0-smoothstep(0.03,0.20,dot(surfaceAlbedo,${V3}(0.333))));${f('deep')}=1.0+1.1*dark;finalDiffuse*=deep;finalAmbient*=deep*(1.0+1.05*dark)*(1.0+sk*(0.14+0.30*clamp(0.5-0.5*normalW.y,0.0,1.0)));finalAmbient+=sk*min(sky,3.0)*(0.020+0.085*graze*graze*graze+dark*(0.026+0.075*graze*graze))*${V3}(0.94,0.97,1.0)*(0.75+0.25*normalW.y);}
finalAmbient*=1.0+wet*0.35;
// Hair: dark between the locks, and a band of light that lies across the strands, not a wet spot.
${f('strand')}=sin(q.x*0.31+sin(q.y*0.05)*1.5)*0.5+sin(q.x*0.87+q.y*0.03)*0.3+sin(q.y*0.29+sin(q.x*0.05)*1.5)*0.2;
finalDiffuse*=1.0+hairy*strand*0.24;finalAmbient*=1.0+hairy*strand*0.24;finalDiffuse=mix(finalDiffuse,finalDiffuse/(${V3}(1.0)+finalDiffuse*1.3),hairy);
#if defined(LIGHT1) && defined(DIRLIGHT1)
{${v3('lie')}=normalize(${V3}(0.0,1.0,0.0)-normalW*normalW.y+${V3}(0.001,0.0,0.0)+normalW*strand*0.10);${v3('hv')}=normalize(viewDirectionW-light1.vLightData.xyz);
${f('th')}=dot(lie,hv);${f('across')}=sqrt(max(0.0,1.0-th*th));${f('face1')}=smoothstep(-0.15,0.45,dot(normalW,-light1.vLightData.xyz));
${f('litH')}=clamp(dot(finalDiffuse,${V3}(0.333))/(dot(surfaceAlbedo*light1.vLightDiffuse.rgb,${V3}(0.333))*0.08+0.001),0.0,1.0);
finalDiffuse+=hairy*face1*litH*light1.vLightDiffuse.rgb*(pow(across,90.0)*0.014*${V3}(1.0,0.95,0.88)+pow(across,18.0)*surfaceAlbedo*0.10);}
#endif
#if defined(LIGHT1) && defined(DIRLIGHT1)
{${f('nl')}=dot(normalW,-light1.vLightData.xyz);${f('nv')}=clamp(dot(normalW,viewDirectionW),0.0,1.0);
${f('band')}=smoothstep(-0.42,0.04,nl)*(1.0-smoothstep(0.04,0.58,nl));${v3('sun')}=light1.vLightDiffuse.rgb;
${f('lit')}=clamp(dot(finalDiffuse,${V3}(0.333))/(dot(surfaceAlbedo*sun,${V3}(0.333))*0.08+0.001),0.0,1.0);
finalDiffuse+=sk*band*(0.08+0.92*lit)*surfaceAlbedo*sun*${V3}(0.054,0.021,0.012);
finalDiffuse+=(sk*0.05+cloth*0.035)*pow(1.0-nv,3.0)*surfaceAlbedo*sun*(0.4+0.6*lit);}
#endif
// A face in conversation has light held up to its shadows, in proportion to the day; what the sun lights is left alone.
#if defined(LIGHT1) && defined(DIRLIGHT1)
{${w ? 'let talk: vec4f=uniforms.gaTalk;let at: vec3f=fragmentInputs.vPositionW;' : 'vec4 talk=gaTalk;vec3 at=vPositionW;'}if (talk.w>0.001) {
${f('got')}=dot(finalDiffuse+finalAmbient,${V3}(0.333))/(dot(surfaceAlbedo,${V3}(0.333))+0.004);
${f('want')}=max(dot(light1.vLightDiffuse.rgb,${V3}(0.333))*0.17,0.48)*(0.62+0.38*dot(normalW,normalize(viewDirectionW+${V3}(0.0,0.7,0.0))));
${f('gain')}=1.0+talk.w*(1.0-smoothstep(0.22,0.6,distance(at,talk.xyz)))*0.8*max(0.0,want-got)/max(got,0.01);finalDiffuse*=gain;finalAmbient*=gain;}}
#endif
{${v3('h')}=normalize(viewDirectionW*2.1+${V3}(0.22,0.9,0.12));finalDiffuse+=${V3}(0.9,0.95,1.0)*wet*pow(max(dot(normalW,h),0.0),300.0)*(dot(finalDiffuse+finalAmbient,${V3}(0.6))+0.05)*5.0;}}
#endif
`;
};

/** A person's own skin in close-up; people do without if it cannot be had. */
function complexion(scene, name, fc) {
  if (!fc.chart) return null;
  return new Promise((done) => { const t = new Texture(`${BASE}${name}.skin.webp`, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE, () => done(t), () => { t.dispose(); done(null); }); t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE; t.anisotropicFilteringLevel = 4; t.name = `skin_${name}`; });
}

function dress(m) {
  m.dyePlugin = new DyePlugin(m);
  m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST; m.alphaCutOff = 0.42; m.useAlphaFromAlbedoTexture = true;
  if (m.bumpTexture) m.bumpTexture.level = 0.55; // cloth, not fleece
  m.backFaceCulling = false; m.twoSidedLighting = false; m.metallic = 0; m.environmentIntensity = 0.6; m.specularIntensity = 0.5;
  return m;
}

// What an ordinary wardrobe holds: madder, indigo, weld, walnut, logwood and undyed drab.
const WORKDAY = ['#7a4a34', '#4a5a72', '#8a7440', '#5e4632', '#5d6448', '#8c8068', '#6d3a34', '#3f4a58', '#c9bda0', '#b8a888', '#c4b8a4'];
const FINERY = ['#5a2430', '#2f4460', '#6a5a2c', '#3c5246', '#5c3a58', '#7a6a58'];
const SILKS = ['#35567a', '#8a2436', '#2f6650', '#6a3560', '#a9803a', '#b0616a', '#2c6a72', '#d8cbb0'];
const FINE = new Set(['patrician', 'courtier', 'merchant', 'governor', 'gentleman', 'lady', 'official']);
const UNDYED = new Set(['captain', 'native', 'priest', 'friar', 'guardian', 'soldier', 'guard']); // wear their own, or are given a coat
/** The colour somebody wears when nobody has chosen one for them. */
export function wardrobeDye(kind, name) {
  if (UNDYED.has(kind)) return null;
  const set = FINE.has(kind) ? FINERY : WORKDAY; return set[(hashSeed(`${name}:cloth`) >>> 0) % set.length];
}

/** Hex cloth colour to a multiplier for the pale dyeable weave. */
export function dyeColor(hex) {
  const c = (typeof hex === 'string' ? Color3.FromHexString(hex) : hex).toLinearSpace();
  // Plant dyes on wool: never as pure as a paint chip.
  const y = c.r * 0.3 + c.g * 0.59 + c.b * 0.11, k = (v) => Math.max(0.02, (y * 0.3 + v * 0.7) * 2.05);
  return new Color3(k(c.r), k(c.g), k(c.b));
}

export async function loadPeople(scene) {
  if (lib.scene === scene && lib.loading) return lib.loading;
  lib.scene = scene; lib.people.clear();
  lib.loading = (async () => {
    const [index, faces, shapes] = await Promise.all([fetch(`${BASE}index.json`).then((r) => r.json()), fetch(`${BASE}faces.json`).then((r) => r.json()).catch(() => null), fetch(`${BASE}faces.bin`).then((r) => r.arrayBuffer()).catch(() => null)]);
    const kin = await fetch(`${BASE}kin.bin`).then((r) => new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()).catch(() => null);
    lib.index = index;
    await Promise.all(Object.entries(lib.index).map(async ([name, info]) => {
      const c = await LoadAssetContainerAsync(`${BASE}${name}.glb`, scene, { pluginExtension: '.glb' });
      const mat = dress(c.materials[0]), fc = faces?.people[name], head = c.meshes.find((m) => m.name.startsWith('lod0'));
      if (fc && shapes && head?.getTotalVertices() === fc.count) {
        const rows = Math.ceil((fc.count * 10 + (fc.far || 0)) / 256), px = new Uint8Array(rows * 1024).fill(128), src = new Int8Array(shapes, fc.offset, fc.count * 16);
        for (let i = 0; i < src.length; i++) px[i] = src[i] + 128;
        if (kin) { const own = new Int8Array(kin, fc.kin, fc.count * 24 + fc.far * 4); for (let i = 0; i < own.length; i++) px[src.length + i] = own[i] + 128; }
        const tex = RawTexture.CreateRGBATexture(px, 256, rows, scene, false, false, Texture.NEAREST_NEAREST); tex.name = `face_${name}`; mat.dyePlugin.face = { name, tex, count: fc.count, bare: fc.bare ?? 1e6, skin: await complexion(scene, name, fc), chart: fc.chart, lips: fc.lips, hair: fc.hair }; mat.dyePlugin.tone = Math.min(0.99, fc.tone ?? 0.9);
        mat.dyePlugin.markAllDefinesAsDirty?.(); mat.markDirty?.(true);
      }
      for (const t of c.textures) t.anisotropicFilteringLevel = 4;
      lib.people.set(name, { name, info, container: c, material: mat, vat: null, eyes: fc?.eyes || null });
    }));
    return lib;
  })();
  return lib.loading;
}
export const peopleReady = () => lib.people.size > 0;
/** Work every body's joints out ahead of need, one at a time, for as long as `idle()` says nobody would notice a slow frame. */
export async function limberUp(scene, idle) {
  for (const p of lib.people.values()) { if (p.vat) continue; await new Promise((r) => setTimeout(r, 60)); if (!idle() || lib.scene !== scene) return; bakePerson(scene, p); }
}
export const getPerson = (name) => lib.people.get(name) || null;

// Which bodies can play a role; index by seed for variety.
const CAST = {
  captain: ['captain'], pirate: ['pirate', 'buccaneer'], scoundrel: ['pirate', 'buccaneer', 'topman'], smuggler: ['buccaneer', 'topman', 'pirate'],
  sailor: ['sailor', 'topman', 'docker'], crew: ['topman', 'sailor', 'docker', 'pirate'], dockworker: ['docker', 'topman', 'sailor'], keeper: ['sailor', 'docker'], salter: ['docker', 'topman'], miller: ['docker', 'sailor'],
  merchant: ['merchant', 'gentleman'], vendor: ['merchant', 'publican', 'fisher'], patrician: ['gentleman', 'merchant'], courtier: ['gentleman'],
  governor: ['governor'], daughter: ['daughter'], tavern: ['publican'], shipwright: ['carpenter'], carpenter: ['carpenter'], blacksmith: ['smith'],
  priest: ['friar'], guard: ['soldier'], soldier: ['soldier'], native: ['kalinago'], beggar: ['beggar'], refugee: ['beggar', 'fisher'], drunk: ['sailor', 'fisher', 'buccaneer'],
  pickpocket: ['boy', 'sailor'], musician: ['gentleman', 'sailor'], child: ['boy'], guardian: ['pirate'], fisher: ['fisher'],
};
const CAST_F = {
  merchant: ['market', 'goodwife'], vendor: ['market', 'goodwife', 'maid'], tavern: ['maid'], courtier: ['lady'], patrician: ['lady'], daughter: ['daughter'],
  native: ['islander'], child: ['girl'], refugee: ['goodwife', 'market'], beggar: ['goodwife'], musician: ['lady', 'maid'], pickpocket: ['girl', 'maid'],
};
export function personFor(kind, female = false, seed = 0) {
  const l = (female && (CAST_F[kind] || ['maid', 'market', 'goodwife'])) || CAST[kind] || CAST.sailor;
  return l[Math.abs(Math.floor(seed)) % l.length];
}
export function hashSeed(s) { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; }

/** The same governor at the door and behind the desk: body, face and coat go with the name, so a new one looks like somebody new. */
export function governorLook(governor) {
  const female = /^(Madame|Doña|Lady) /.test(governor), name = `governor_${governor}`, bodies = ['governor', 'gentleman', 'merchant'];
  return { name, female, person: female ? 'lady' : bodies[(hashSeed(name) >>> 4) % bodies.length], color: wardrobeDye('governor', name) };
}

/** The minister of an English or a Dutch town, in black with white at the neck: one man, in the street and in his church. */
export const parsonLook = (port) => { let name = `parson_${port.id}`; for (let i = 0; i < 40 && !bareheaded('gentleman', name); i++) name = `parson_${port.id}_${i}`; return { name, person: 'gentleman', color: '#141416' }; }; // no man preaches in his hat

/** One woman at her father's door, at the ball and at home when she is married: her looks go with who she is, not with where she stands. */
export function daughterLook(id) {
  const name = `daughter_${id}`, h = hashSeed(name);
  return { kind: 'daughter', name, female: true, person: (h >>> 14) % 5 < 2 ? 'lady' : 'daughter', color: SILKS[(h >>> 9) % SILKS.length], scale: 0.955 + ((h >>> 18) % 9) / 100 };
}

/** Live, individually skinned copy. Root faces +Z. */
export function instantiatePerson(scene, name, { id = name, dye = null, kin = id } = {}) {
  const p = lib.people.get(name);
  if (!p || lib.scene !== scene) return null;
  const inst = p.container.instantiateModelsToScene((n) => `${id}_${n}`, false, { doNotInstantiate: true });
  const root = new TransformNode(`rig_${id}`, scene);
  for (const n of inst.rootNodes) n.parent = root;
  let mesh = null;
  for (const m of root.getChildMeshes()) {
    if (/lod1/.test(m.name)) { m.dispose(); continue; }
    if (m.getTotalVertices()) mesh = m;
  }
  mesh.isPickable = false; mesh.receiveShadows = true;
  // Each live figure owns its material: the face is a uniform.
  let material = p.material.clone(`${id}_mat`); material.dyePlugin = null;
  for (const k of ['albedoTexture', 'bumpTexture', 'metallicTexture', 'emissiveTexture', 'ambientTexture', 'opacityTexture']) if (material[k] && material[k] !== p.material[k]) { material[k].dispose(); material[k] = p.material[k]; } // one set of maps for all
  material = dress(material); material.dyePlugin.face = p.material.dyePlugin.face; if (dye) material.dyePlugin.dye = dyeColor(dye); material.dyePlugin.kin = kinOf(name, hashSeed(kin));
  root.onDisposeObservable.addOnce(() => { material.dispose(false, false); for (const s of inst.skeletons) s.dispose(); for (const g of inst.animationGroups || []) g.dispose(); });
  mesh.material = material; const face = new Face(hashSeed(id)); material.dyePlugin.weights = face.w; material.dyePlugin.gaze = face.eye; const drape = new Drape(); material.dyePlugin.sway = drape.v;
  return { face, drape, hang: hemsOf(root), root, meshes: [mesh], materials: new Set([material]), skeleton: mesh.skeleton || inst.skeletons[0], inst, scale: p.info.scale };
}

// Metres a second each clip covers with the foot planted, on a body of scale 1.
// Where in each looping clip the feet come down (0 to 1).
export const FOOTFALL = { walk: [0.22, 0.46, 0.71, 0.95], stroll: [0.24, 0.47, 0.72, 0.97], wheel: [0.22, 0.46, 0.71, 0.95], workCarry: [0.22, 0.46, 0.71, 0.95], crouchWalk: [0.3, 0.65], run: [0.02, 0.52], hoodRun: [0.02, 0.52], hoodWalk: [0.22, 0.46, 0.71, 0.95], sprint: [0.98, 0.6] };
export const STRIDE = { walk: 0.87, stroll: 1.1, workCarry: 0.87, workPush: 0.95, wheel: 0.87, crouchWalk: 0.72, run: 5.6, hoodRun: 5.6, hoodWalk: 0.87, sprint: 9.0 };

// ------------------------------------------------------------------ baking
const FPS = 30;
export const CROWD_CLIPS = {
  idle: 'Cap_idle', walk: 'Cap_walk', stroll: 'Cap_walkProud', walkSwagger: 'Cap_walkSwagger', walkBrisk: 'Cap_walkBrisk', walkStoop: 'Cap_walkStoop', walkHeavy: 'Cap_walkHeavy', walkProud: 'Cap_walkProud', walkEasy: 'Cap_walkEasy',
  walkStraight: 'Cap_walkStraight', walkSad: 'Cap_walkSad', walkLimp: 'Cap_walkLimp', walkDrunk: 'Cap_walkDrunk', standProud: 'Cap_standProud', standOld: 'Cap_standOld', standDrunk: 'Cap_standDrunk', standStraight: 'Cap_standStraight',
  run: 'Run_Loop', talk: 'Talk_Stand_Loop', sit: 'Sitting_Idle_Loop', sitTalk: 'Sitting_Talking_Loop',
  armsFolded: 'FoldArms_Stand_Loop', railLean: 'Idle_Rail_Loop', workLantern: 'Lantern_Stand_Loop', workTorch: 'Torch_Stand_Loop', workChop: 'TreeChopping_Loop', workHarvest: 'Farm_Harvest', workPlant: 'Farm_PlantSeed',
  workFix: 'Fixing_Kneeling', workCarry: 'Walk_Carry_Loop', workPush: 'Push_Loop', crouch: 'Crouch_Idle_Loop', crouchWalk: 'Crouch_Fwd_Loop', dance: 'Dance_Loop', drink: 'Consume', cheer: 'Yes', interact: 'Interact',
  aim: 'Pistol_Aim_Neutral', fire: 'Pistol_Shoot', guardUp: 'Guard_Stand_Loop', attack: 'Sword_Regular_A', death: 'Death01',
};
/** Ways of holding forth; somebody talking goes from one to another. */
export const TALK = ['talk', 'talkShow', 'talk', 'talkShrug', 'talkHip', 'talk', 'talkReckon', 'talkMuse'];
/** How people carry themselves, by the sort of person: [walks, stands], the plain clip among them. */
const GAIT = {
  gentry: [['walkBehind', 'walkProud', 'walkBehind', 'walk', 'walkStraight'], ['standBehind', 'standAkimbo', 'standProud', 'standBelt', 'standLean']], women: [['walkClasp', 'walk', 'walkClasp', 'walkStraight'], ['standClasp', 'standAkimbo', 'standClasp', 'idle', 'standLean']],
  hands: [['walkSwagger', 'walk', 'walkEasy', 'walkBelt', 'walkHeavy', 'walk', 'walkBrisk', 'walkSwagger', 'walkSad', 'walkEasy', 'walkLimp'], ['standBelt', 'standAkimbo', 'idle', 'standLean', 'standBehind', 'standStraight']], old: [['walkStoop'], ['standOld', 'standLean']], drunk: [['walkDrunk'], ['standDrunk']], church: [['walkClasp', 'walkBehind'], ['standClasp']],
};
/** The walk and the stand of one person; children, soldiers and people of the islands keep the plain ones. */
export function gaitOf(kind, female, seed) {
  if (/child|guard|soldier|native/.test(kind)) return ['walk', 'idle'];
  const g = GAIT[/drunk/.test(kind) ? 'drunk' : /beggar/.test(kind) || (seed >>> 5) % 13 === 0 ? 'old' : /priest/.test(kind) ? 'church' : female ? 'women' : /merchant|patrician|governor|courtier/.test(kind) ? 'gentry' : 'hands']; return [g[0][(seed >>> 3) % g[0].length], g[1][(seed >>> 7) % g[1].length]];
}
/** Somebody standing hardly stirs: ten pictures a second are plenty, and the poses have to fit in a texture. */
const rateOf = (clip) => Math.min(FPS, captured.has(clip) ? Math.round(captured.get(clip).fps) : FPS), about = (clip) => { const c = captured.get(clip); return c?.speed ? { speed: c.speed, down: c.down } : null; };
const ONCE = new Set(['drink', 'cheer', 'interact', 'fire', 'attack', 'death']);
let sampled = null;

function sampleClips() {
  const clips = getAssetLib().clips, table = {}, frames = [];
  for (const [state, clip] of Object.entries(CROWD_CLIPS)) {
    const g = clips.get(clip) || clips.get(STAND_IN(clip)) || clips.get(STANCES[clip]?.[0]);
    if (!g) continue;
    const fps = g.targetedAnimations[0].animation.framePerSecond, dur = (g.to - g.from) / fps, rate = rateOf(clip), n = Math.max(2, Math.round(dur * rate));
    table[state] = { start: frames.length, n, rate, loop: !ONCE.has(state), ...about(clip) };
    const tracks = g.targetedAnimations.map((ta) => ({ bone: ta.target.name, prop: ta.animation.targetProperty, anim: ta.animation }));
    for (let i = 0; i <= n; i++) { // the last frame closes the loop for interpolation
      const pose = new Map(), f = g.from + (g.to - g.from) * (i / n);
      for (const t of tracks) {
        if (t.prop === 'scaling' || (t.prop === 'position' && !/^(root|pelvis)$/i.test(t.bone))) continue;
        const e = pose.get(t.bone) || {}; const v = t.anim.evaluate(f);
        e[t.prop] = v.clone ? v.clone() : v; pose.set(t.bone, e);
      }
      frames.push(pose);
    }
  }
  const sitting = clips.get(CROWD_CLIPS.sit), grip = clips.get(CROWD_CLIPS.guardUp);
  if (sitting) for (const [state, drawn] of Object.entries(solveStrokes(sitting, grip, FPS, new Proxy({}, { get: (_, k) => clips.get(CROWD_CLIPS[k]) || clips.get(k) || clips.get(STAND_IN(k)) }), (k) => rateOf(CROWD_CLIPS[k] || k)))) { table[state] = { start: frames.length, n: drawn.length - 1, rate: drawn.rate || FPS, loop: true, ...about(CROWD_CLIPS[drawn.on] || drawn.on) }; frames.push(...drawn); }
  // How the legs lie in every frame, so that one gait can take over from another in mid-stride.
  const legs = new Float32Array(frames.length * LEGS.length * 4); frames.forEach((pose, f) => LEGS.forEach((b, k) => { const q = pose.get(b)?.rotationQuaternion; if (q) { const s = q.w < 0 ? -1 : 1; legs.set([q.x * s, q.y * s, q.z * s, q.w * s], (f * LEGS.length + k) * 4); } }));
  return { table, frames, legs };
}
const LEGS = ['thigh_l', 'thigh_r', 'calf_l', 'calf_r'];
/** The frame of a loop whose legs lie most nearly as they do in frame `from`. */
export function inStep(legs, from, clip, w = LEGS.length * 4) {
  const o = Math.floor(from) * w; let best = 0, near = Infinity;
  for (let i = 0; i < clip.n; i++) { const c = (clip.start + i) * w; let d = 0; for (let k = 0; k < w; k++) { const e = legs[o + k] - legs[c + k]; d += e * e; } if (d < near) { near = d; best = i; } }
  return best;
}
/** Seconds one posture takes to become another. Getting up takes longest; a blow does not wait. */
export const fadeFor = (was, now, once) => (once ? 0.16 : /^sit/.test(was) !== /^sit/.test(now) ? 0.6 : 0.36);

/** How a hem hangs from the knee: afoot it barely stirs until the shin has used up the slack
 *  and pushes it, and over a raised lap it goes wholly with the shin. */
const HEM = 0.2, SLACK = 0.17, legNow = new Vector3(), legRest = new Vector3();
export function hemTurn(thigh, thighRest, shin, calf, calfRest, out = new Quaternion()) {
  shin.rotateByQuaternionToRef(thigh, legNow); shin.rotateByQuaternionToRef(thighRest, legRest);
  const lift = Math.acos(Math.max(-1, Math.min(1, Vector3.Dot(legNow, legRest) / (shin.lengthSquared() || 1)))), t = Math.max(0, Math.min(1, (lift - 0.8) / 0.5));
  const bend = 2 * Math.acos(Math.min(1, Math.abs(Quaternion.Dot(calfRest, calf)))), k = Math.max(HEM, 1 - SLACK / (bend || 1));
  Quaternion.SlerpToRef(calfRest, calf, k + (1 - k) * t * t * (3 - 2 * t), out); return out;
}
/** The same for a figure with a skeleton of its own; null for anyone in breeches. */
function hemsOf(root) {
  const node = new Map(root.getDescendants(false).map((n) => [n.name.replace(/^.*_(?=(?:thigh|calf|hem)_[lr]$)/, ''), n])), legs = [];
  for (const s of 'lr') { const [thigh, calf, hem] = ['thigh', 'calf', 'hem'].map((b) => node.get(`${b}_${s}`)); if (hem) legs.push({ thigh, calf, hem, tr: thigh.rotationQuaternion.clone(), cr: calf.rotationQuaternion.clone() }); }
  return legs.length ? () => { for (const l of legs) hemTurn(l.thigh.rotationQuaternion, l.tr, l.calf.position, l.calf.rotationQuaternion, l.cr, l.hem.rotationQuaternion); } : null;
}

function bakePerson(scene, p) {
  if (p.vat) return p.vat;
  sampled ||= sampleClips();
  const mesh = p.container.meshes.find((m) => m.name.startsWith('lod0')), bones = mesh.skeleton.bones, nb = bones.length;
  const nodes = bones.map((b) => b.getTransformNode()), index = new Map(nodes.map((n, i) => [n, i]));
  const rest = nodes.map((n) => ({ q: n.rotationQuaternion.clone(), t: n.position.clone(), parent: index.get(n.parent) ?? -1, name: n.name }));
  const order = rest.map((_, i) => i); // glTF writes parents first
  const world = rest.map(() => new Matrix()), inv = [], one = Vector3.One(), local = new Matrix(), skin = new Matrix();
  const named = (n) => rest.find((r) => r.name === n), hems = ['l', 'r'].map((s) => ({ hem: named(`hem_${s}`), thigh: named(`thigh_${s}`), calf: named(`calf_${s}`), q: new Quaternion() })).filter((h) => h.hem);
  const solve = (pose) => {
    for (const h of hems) hemTurn(pose?.get(h.thigh.name)?.rotationQuaternion || h.thigh.q, h.thigh.q, h.calf.t, pose?.get(h.calf.name)?.rotationQuaternion || h.calf.q, h.calf.q, h.q);
    for (const i of order) {
      const r = rest[i], a = pose?.get(r.name);
      Matrix.ComposeToRef(one, a?.rotationQuaternion || hems.find((h) => h.hem === r)?.q || r.q, a?.position || r.t, local);
      if (r.parent < 0) world[i].copyFrom(local); else local.multiplyToRef(world[r.parent], world[i]);
    }
  };
  solve(null); for (const w of world) inv.push(w.clone().invert());
  const { frames, table } = sampled, data = new Float32Array(nb * 16 * frames.length), hand = { l: rest.findIndex((r) => r.name === 'hand_l'), r: rest.findIndex((r) => r.name === 'hand_r') };
  const hands = { l: new Float32Array(16 * frames.length), r: new Float32Array(16 * frames.length), head: new Float32Array(16 * frames.length), skull: new Float32Array(16 * frames.length) }, skull = nodes.findIndex((n) => n.name === 'Head');
  // Bone texture index follows the skeleton's own matrix order.
  const slot = bones.map((b, i) => (b._index ?? i) < 0 ? i : (b._index ?? i));
  frames.forEach((pose, f) => {
    solve(pose);
    for (let i = 0; i < nb; i++) { inv[i].multiplyToRef(world[i], skin); skin.copyToArray(data, (f * nb + slot[i]) * 16); }
    world[hand.l].copyToArray(hands.l, f * 16); world[hand.r].copyToArray(hands.r, f * 16); if (skull >= 0) { world[skull].copyToArray(hands.head, f * 16); inv[skull].multiplyToRef(world[skull], skin); skin.copyToArray(hands.skull, f * 16); }
  });
  const tex = RawTexture.CreateRGBATexture(data, nb * 4, frames.length, scene, false, false, Texture.NEAREST_NEAREST, Engine.TEXTURETYPE_FLOAT);
  tex.name = `vat_${p.name}`;
  const mgr = new BakedVertexAnimationManager(scene); mgr.texture = tex;
  p.vat = { table, mgr, tex, hands };
  return p.vat;
}

// ------------------------------------------------------------------- crowd
/** Grip frame relative to the hand bone; rigid, so once per person will do. */
function gripRest(g, kind) {
  const c = (g.grips ||= {}); if (c[kind]) return c[kind];
  const node = (n) => { const t = g.p.container.meshes.find((m) => m.name.startsWith('lod0')).skeleton.bones.find((b) => b.name === `${n}_r`).getTransformNode(); t.computeWorldMatrix(true); return t; };
  let top = node('hand'); const chain = []; while (top) { chain.push(top); top = top.parent; } for (const t of chain.reverse()) t.computeWorldMatrix(true);
  const at = (n) => node(n).getAbsolutePosition().clone();
  return (c[kind] = gripFrameFrom(at, kind).multiply(Matrix.Invert(node('hand').getWorldMatrix())));
}
/** Somebody the camera has all but walked into: drawn, they would fill the view with the inside of a hat. */
export const inLens = (m, c) => Math.hypot(m[12] - c.x, m[14] - c.z) < 0.6 && c.y > m[13] - 0.2 && c.y < m[13] + 2.1;
const CLOSE = 14; // close-up bodies on screen at once
const OWN_SHADOW = 4.5; // metres; nearer than this the shadow is cast by every last hair
const NEAR = 12;
const gazeO = new Vector3(), gazeM = new Matrix(), gazeP = new Vector3(), tmpM = new Matrix(), tmpQ = new Quaternion(), tmpS = new Vector3(), tmpP = new Vector3();

/** The crowd's poses come out of a texture, so the engine need not work out its bones afresh each frame: once, for the shader's sake, will do. */
export function settle(skeleton) { if (skeleton && !skeleton.settled) { skeleton.prepare(true); skeleton.settled = true; skeleton.prepare = () => {}; } }

export class Crowd {
  constructor(scene, { indoors = false } = {}) { this.scene = scene; this.indoors = indoors; this.half = new Map(); this.groups = new Map(); this.actors = new Set(); this.planes = Array.from({ length: 6 }, () => new Plane(0, 0, 0, 0)); this.stats = { drawn: 0 }; }

  _lookup(name) { const p = lib.people.get(name); return [p, bakePerson(this.scene, p)]; }
  get near() { return this.reach ?? NEAR; }
  /** In a press of people the close-up bodies go to those nearest; the circle eases in and out so nobody flickers. */
  _budget(close) { const r = this.reach ?? NEAR; this.reach = close > CLOSE ? Math.max(5, r * 0.97) : close < CLOSE * 0.75 ? Math.min(NEAR, r * 1.01) : r; }

  _group(name) {
    while (!this.warm(name)); return this.groups.get(name);
  }

  /** One more body of the four that a person is drawn with: a few milliseconds each. True once all are made. */
  warm(name) {
    if (this.groups.has(name)) return true;
    const h = this.half.get(name) || this._start(name); this.half.set(name, h); h.lods.push(h.body(h.lods.length)); if (h.lods.length < 4) return false;
    this.half.delete(name); const { p, vat, fix, unfix, lods } = h, g = { p, vat, lods, fix, unfix, close: false }; this.groups.set(name, g);
    // Nobody blinks out while the close-up version is still compiling.
    const m0 = lods[0].mesh; Promise.resolve(p.material.forceCompilationAsync?.(m0, { useInstances: true })).catch(() => {}).then(() => { g.close = true; });
    return true;
  }

  /** Keep these people and let the others go. */
  retain(names) {
    for (const [n, g] of [...this.groups, ...this.half]) if (!names.has(n) && ![...this.actors].some((a) => a.group === g)) { for (const l of g.lods) l.mesh.dispose(false, false); this.groups.delete(n); this.half.delete(n); }
  }

  _start(name) {
    const [p, vat] = this._lookup(name);
    const base = p.container.rootNodes[0]; base.computeWorldMatrix(true);
    const fix = base.getWorldMatrix().clone(), unfix = Matrix.Invert(fix);
    const body = (i) => { const k = i % 2; // full, simple; full but casting no shadow, and the simple body that casts it instead
      const src = p.container.meshes.find((m) => m.name.startsWith(`lod${k}`));
      settle(src.skeleton); const m = src.clone(`crowd_${name}_${i}`, null, true); m.makeGeometryUnique();
      if (!this.scene.meshes.includes(m)) this.scene.addMesh(m);
      m.parent = null; m.rotationQuaternion = new Quaternion(); m.position.setAll(0); m.scaling.setAll(1);
      fix.decompose(m.scaling, m.rotationQuaternion, m.position);
      m.material = p.material; m.isPickable = false; m.receiveShadows = true; m.alwaysSelectAsActiveMesh = true; m.metadata = { noMerge: true, crowd: true, indoors: this.indoors };
      m.bakedVertexAnimationManager = vat.mgr; if (i === 3) m.layerMask = 0; // no camera sees it; shadow maps, which go by a list, do
      const l = { mesh: m, cap: 0, n: 0, span: (m.gaSpan = new Float32Array(6)), seen: false }; this._grow(l, 24); m.thinInstanceCount = 0; m.setEnabled(false);
      return l;
    };
    return { p, vat, fix, unfix, body, lods: [] };
  }

  _grow(l, cap) {
    const keep = (old, k) => { const a = new Float32Array(cap * k); if (old) a.set(old); return a; };
    l.mats = keep(l.mats, 16); l.anim = keep(l.anim, 4); l.dyes = keep(l.dyes, 4); l.cap = cap;
    l.mesh.thinInstanceSetBuffer('matrix', l.mats, 16, false);
    l.mesh.thinInstanceSetBuffer('bakedVertexAnimationSettingsInstanced', l.anim, 4, false);
    l.mesh.thinInstanceSetBuffer('color', l.dyes, 4, false);
  }

  /** A person with the same handle shape as createCharacter(). */
  actor({ kind = 'sailor', female = false, name = 'npc', color = null, scale = 1, person = null } = {}) {
    const seed = hashSeed(name), who = person || personFor(kind, female, seed), g = this._group(who), T = g.vat.table, crowd = this;
    const [gait, stand] = gaitOf(kind, g.p.info.female, seed), root = new TransformNode(`char_${name}`, this.scene); root.metadata = { noMerge: true, character: true };
    const size = g.p.info.scale * scale * (0.97 + (seed % 61) / 1000);
    const worn = color || wardrobeDye(kind, name), dye = worn ? dyeColor(worn) : new Color3(1, 1, 1);
    const a = {
      root, kind, person: who, female: g.p.info.female, isRigged: true, animatedBy: 'baked-clips', group: g, size, dye, kin: kinOf(who, seed),
      clip: T.idle || Object.values(T)[0], state: 'idle', baseState: 'idle', auto: true, t: (seed % 1000) / 97, speed: 0.92 + (seed % 17) / 100, from: 0, fade: 0, hold: null, distance: 0, frame: 0, pace: 0, px: 0, pz: 0,
      weaponNodes: {}, activeWeapons: { type: null, node: null }, face: new Face(seed), head: new Head(seed ^ 0x5bd1), heed: null, keen: false, step: (T[gait]?.speed || STRIDE.walk) * size, // the pace this body walks at of itself
      setPosition(x, y, z) { root.position.set(x, y, z); }, setRotation(y) { root.rotation.y = y; }, setEnabled(v) { root.setEnabled(!!v); },
      _go(state, force) {
        if (a.state === state && !force) return; const c = (state === 'talk' ? a._say() : a.laden ? null : state === 'walk' ? T[gait] : state === 'idle' ? T[stand] : null) || T[state] || T.idle || a.clip;
        if (!(a.fade > 0.5)) a.from = a.frame; a.fade = 1; a.over = fadeFor(a.state, state, !c.loop); a.state = state;
        if (c !== a.clip || !c.loop) a.t = !c.loop || state === 'talk' ? 0 : c.speed && sampled?.legs ? inStep(sampled.legs, a.frame, c) / c.rate : (seed % 7) / 7; a.clip = c;
      },
      /** The next gesture. Full hands stay as they are. */
      _say() { a.said = (a.said ?? seed) + 1 + (a.said ?? seed) % 3; return a.laden ? T.talk : T[TALK[a.said % TALK.length]] || T.talk; },
      setBaseState(s) { a.auto = false; a.baseState = s; a._go(s); }, setState(s) { a._go(s); }, setIdleMode() { a.auto = true; a.baseState = 'idle'; a._go('idle'); },
      playAction(s) { a._go(s, true); return s; }, setAnimationActive() {}, get animationPaused() { return false; },
      update(dt, moving = 0, talking = 0) {
        if (a.distance < NEAR) a.face.update(dt, a.state === 'talk' || a.state === 'sitTalk', a.state);
        // Feet keep time with the ground: the clip runs at whatever rate the body is really travelling.
        const px = root.position.x, pz = root.position.z, stride = a.clip.speed || STRIDE[a.state];
        if (dt > 1e-4) { const v = Math.hypot(px - a.px, pz - a.pz) / dt; if (v < 12) a.pace += (v - a.pace) * Math.min(1, dt * 10); a.px = px; a.pz = pz; }
        a.t += dt * (stride ? (a.pace > 0.15 ? Math.max(0.5, Math.min(2, a.pace / (stride * size))) : 0.75 + moving * 0.5) : a.speed);
        if (a.key != null && a.clip.loop) a.t = a.key * a.clip.n / a.clip.rate; // feet on rungs: the body's place says where in the clip he is
        if (!a.clip.loop && a.state !== 'death' && a.t * a.clip.rate >= a.clip.n - 1) a._go(a.baseState); // the dead stay down
        if (a.state === 'talk' && a.t * a.clip.rate >= a.clip.n) { a.from = a.frame; a.fade = 1; a.over = 0.36; a.t = 0; a.clip = a._say(); }
        if (a.fade > 0) a.fade = Math.max(0, a.fade - dt / (a.over || 0.3));
        if (a.auto && a.clip.loop) a._go(talking > 0.5 ? 'talk' : moving > 0.7 ? 'run' : moving > 0.08 ? 'walk' : a.baseState);
        const n = a.clip.n, f = a.t * a.clip.rate; a.frame = a.clip.start + (a.clip.loop ? f % n : Math.min(n - 1, f));
      },
      /** World matrix of a hand this frame, for held things. */
      handMatrix(side, out) {
        Matrix.FromArrayToRef(g.vat.hands[side], Math.floor(a.frame) * 16, out);
        return out.multiplyToRef(g.fix, out).multiplyToRef(a._matrix(tmpM), out);
      },
      headMatrix(out) { return a.handMatrix('head', out); },
      /** Where a weapon lies in the closed right hand this frame. */
      gripMatrix(kind, out) { const r = gripRest(g, kind); a.handMatrix('r', out); return r.multiplyToRef(out, out); },
      _matrix(out) {
        const w = root.parent ? root.parent.getAbsolutePosition() : Vector3.ZeroReadOnly;
        tmpP.set(root.position.x + w.x, root.position.y + w.y, root.position.z + w.z); tmpS.setAll(size); Quaternion.RotationYawPitchRollToRef(root.rotation.y, root.rotation.x, root.rotation.z, tmpQ);
        Matrix.ComposeToRef(tmpS, tmpQ, tmpP, out); return a.aboard ? out.multiplyToRef(a.aboard.getWorldMatrix(), out) : out; // aboard ship he heaves and rolls with her
      },
      debugInfo() { return { rigged: true, mode: 'baked-clips', outfit: who, state: a.state, clip: CROWD_CLIPS[a.state], animating: true, frame: a.frame, boneCount: g.p.container.skeletons[0]?.bones.length ?? 65, weapon: null, position: root.position.asArray(), scale: size }; },
      animationSnapshot() { return { state: a.state, clip: CROWD_CLIPS[a.state], group: true, frame: a.frame, boneQuat: null, bonePos: null }; },
      dispose() { crowd.actors.delete(a); root.dispose(); },
    };
    a.update(0); this.actors.add(a);
    return a;
  }

  _put(l, a, w, near) {
    if (l.n >= l.cap) this._grow(l, l.cap * 2);
    const o = l.n * 4; w.copyToArray(l.mats, l.n * 16); l.anim[o] = near || a.distance < 24 ? a.frame : Math.floor(a.frame); l.anim[o + 1] = Math.floor(a.from) + (near ? a.face.packGaze() : 0); l.anim[o + 2] = Math.min(0.996, a.fade * a.fade * (3 - 2 * a.fade)) + (near ? a.head.pack() : 0); l.anim[o + 3] = near ? a.face.pack() : 0;
    l.dyes[o] = a.dye.r; l.dyes[o + 1] = a.dye.g; l.dyes[o + 2] = a.dye.b; l.dyes[o + 3] = a.kin; l.n++;
    const x = a.at.x, y = a.at.y, z = a.at.z, s = l.span; if (l.n === 1) { s[0] = s[1] = x; s[2] = s[3] = y; s[4] = s[5] = z; } else { if (x < s[0]) s[0] = x; else if (x > s[1]) s[1] = x; if (y < s[2]) s[2] = y; else if (y > s[3]) s[3] = y; if (z < s[4]) s[4] = z; else if (z > s[5]) s[5] = z; } if (a.seen) l.seen = true;
  }

  /** Fill instance buffers for whoever can be seen (or can cast a shadow into view). */
  render(camera, range = 170) {
    for (const g of this.groups.values()) for (const l of g.lods) { l.n = 0; l.seen = false; }
    Frustum.GetPlanesToRef(this.scene.getTransformMatrix(), this.planes);
    const c = camera.globalPosition; let drawn = 0;
    for (const a of this.actors) {
      if (!a.root.isEnabled()) continue;
      const w = a._matrix(tmpM), m = w.m, d = Math.hypot(m[12] - c.x, m[13] - c.y, m[14] - c.z); a.distance = d;
      if (d > range || inLens(m, c)) continue;
      tmpP.set(m[12], m[13] + 1, m[14]); let out = 0; for (const p of this.planes) { const e = p.dotCoordinate(tmpP); if (e < out) out = e; }
      if (d > 22 && out < -2.2) continue; a.seen = out > -1.6; (a.at ||= {}).x = m[12]; a.at.y = m[13]; a.at.z = m[14]; // near ones out of view may still throw a shadow into it
      const g = a.group, near = d < this.near && g.close, stand = near && d > OWN_SHADOW; if (near) this._gaze(a, c);
      g.fix.multiplyToRef(w, w).multiplyToRef(g.unfix, w); drawn++;
      this._put(g.lods[near ? (stand ? 2 : 0) : 1], a, w, near); if (stand) this._put(g.lods[3], a, w, false);
    }
    for (const g of this.groups.values()) for (const { mesh, n, seen } of g.lods) {
      if (mesh.isEnabled() !== n > 0) mesh.setEnabled(n > 0);
      mesh.thinInstanceCount = n; if (n && mesh !== g.lods[3].mesh) mesh.layerMask = seen ? 0x0FFFFFFF : 0; // all of them behind the captain: shadows only
      if (n) for (const k of ['matrix', 'bakedVertexAnimationSettingsInstanced', 'color']) mesh.thinInstanceBufferUpdated(k);
    }
    this.stats.drawn = drawn; this.stats.close = 0; for (const g of this.groups.values()) this.stats.close += g.lods[0].n + g.lods[2].n; this._budget(this.stats.close);
  }

  /** Where the eyes go. People look at whoever is by them: the captain, who stands where `eye` is or just before it. */
  _gaze(a, eye) {
    const now = performance.now(), dt = Math.min(0.1, (now - (a.looked ?? now)) / 1000); a.looked = now; const at = a.group.p.eyes; if (!at) return;
    const other = a.heed !== a && a.heed?.at; if (other) eye = gazeO.set(other.x, other.y + 1.56 * (a.heed.size || 1), other.z);
    let x = null, y = 0; if (other || a.distance < 7) { // the watcher, as seen from inside the head
      const m = a.handMatrix('skull', gazeM).invertToRef(gazeM), p = Vector3.TransformCoordinatesToRef(eye, m, gazeP); p.x -= at[0]; p.y -= at[1]; p.z -= at[2]; x = Math.atan2(p.x, p.z); y = Math.atan2(p.y, Math.hypot(p.x, p.z));
    }
    a.head.turn(dt, x, y, a.keen || !!a.heed, a.state); a.face.look(dt, x === null ? null : x - a.head.at[0], y - a.head.at[1], a.state === 'talk');
  }

  casters() { const out = []; for (const g of this.groups.values()) out.push(g.lods[0].mesh, g.lods[1].mesh, g.lods[3].mesh); return out; }  // all of them, at work or not: the list is only refreshed now and then

  /** Nobody is drawn until the next render: the instances belong to the scene, not to the town they stand in. */
  hide() { for (const g of this.groups.values()) for (const l of g.lods) { l.n = 0; l.mesh.thinInstanceCount = 0; l.mesh.setEnabled(false); } }
  dispose() { for (const a of [...this.actors]) a.dispose(); for (const g of [...this.groups.values(), ...this.half.values()]) for (const l of g.lods) l.mesh.dispose(false, false); this.groups.clear(); this.half.clear(); }
}
