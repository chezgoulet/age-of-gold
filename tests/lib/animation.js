// Headless reconstruction of the shipped animation library for anatomy/continuity
// regression tests. Master clips live on the UAL armature nodes exactly as in the
// browser loader; poseOnRest() retargets their local tracks onto a person skeleton.
import fs from 'node:fs';
import path from 'node:path';
import { NullEngine, Scene, TransformNode, Animation, AnimationGroup, Quaternion, Vector3 } from '@babylonjs/core';
import { makeStances } from '../../src/render/stance.js';
import { makeMotion, straightenRun } from '../../src/render/motion.js';
import { makeCuts } from '../../src/render/cuts.js';

const ROOT = process.cwd();
const QROOT = path.join(ROOT, 'public/assets/quaternius');
const PEOPLE = path.join(ROOT, 'public/assets/world/people');
export { ROOT, QROOT, PEOPLE };

export function readGlb(file) {
  const buf = fs.readFileSync(file);
  const len = buf.readUInt32LE(12), json = JSON.parse(buf.toString('utf8', 20, 20 + len));
  let off = 20 + len; const binLen = buf.readUInt32LE(off), bin = buf.subarray(off + 8, off + 8 + binLen);
  return { json, bin };
}
const COMP = { 5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] };
const NUM = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
export function accessor(glb, idx) {
  const a = glb.json.accessors[idx], bv = glb.json.bufferViews[a.bufferView], n = NUM[a.type], [TA, bytes] = COMP[a.componentType];
  const off = (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || n * bytes;
  const out = [];
  for (let i = 0; i < a.count; i++) { const arr = new TA(glb.bin.buffer, glb.bin.byteOffset + off + i * stride, n); out.push(Array.from(arr)); }
  return out;
}
function nodesFromGlb(scene, file) {
  const glb = readGlb(file), nodes = new Map(), info = new Map();
  for (const n of glb.json.nodes || []) if (n.name) info.set(n.name, n);
  for (const n of glb.json.nodes || []) if (n.name && !nodes.has(n.name)) {
    const node = new TransformNode(n.name, scene), d = info.get(n.name);
    if (d.translation) node.position.set(...d.translation);
    node.rotationQuaternion = d.rotation ? new Quaternion(...d.rotation).normalize() : Quaternion.Identity();
    nodes.set(n.name, node);
  }
  for (const n of glb.json.nodes || []) if (n.name) {
    const node = nodes.get(n.name);
    for (const c of n.children || []) { const child = glb.json.nodes[c]?.name; if (child && nodes.has(child)) nodes.get(child).parent = node; }
  }
  return { glb, nodes };
}
export function restFromGlb(file) {
  const glb = readGlb(file), arr = [], at = new Map(), info = new Map(), parentName = new Map();
  for (const n of glb.json.nodes || []) if (n.name) info.set(n.name, n);
  for (const n of glb.json.nodes || []) for (const c of n.children || []) { const cn = glb.json.nodes[c]?.name; if (cn) parentName.set(cn, n.name); }
  const visit = (name) => {
    if (at.has(name)) return at.get(name);
    const n = info.get(name); if (!n) return -1;
    const pn = parentName.get(name), pi = pn && info.has(pn) ? visit(pn) : -1;
    at.set(name, arr.length);
    arr.push({ name, parent: pi, q: n.rotation ? new Quaternion(...n.rotation).normalize() : Quaternion.Identity(), t: n.translation ? new Vector3(...n.translation) : new Vector3(0, 0, 0) });
    return arr.length - 1;
  };
  for (const n of glb.json.nodes || []) if (n.name) visit(n.name);
  return { glb, rest: arr, at, info };
}
export function poseOnRest(clip, restInfo, frac) {
  const { rest, at } = restInfo, Q = rest.map((b) => b.q.clone()), T = rest.map((b) => b.t.clone());
  for (const ta of clip.targetedAnimations) {
    const name = ta.target?.name; if (!name) continue;
    const idx = at.get(name); if (idx === undefined) continue;
    const prop = ta.animation?.targetProperty;
    if (prop === 'rotationQuaternion') Q[idx] = ta.animation.evaluate(clip.from + (clip.to - clip.from) * frac).clone().normalize();
    else if (prop === 'position' && name === 'pelvis') T[idx] = ta.animation.evaluate(clip.from + (clip.to - clip.from) * frac).clone();
  }
  const W = [], P = [];
  rest.forEach((b, i) => { if (b.parent < 0) { W[i] = Q[i].clone(); P[i] = T[i].clone(); } else { W[i] = W[b.parent].multiply(Q[i]); P[i] = P[b.parent].add(T[i].applyRotationQuaternion(W[b.parent])); } });
  return { Q, W, P, I: (n) => at.get(n) };
}
export function buildAnimationLibrary() {
  const engine = new NullEngine(), scene = new Scene(engine);
  const { nodes } = nodesFromGlb(scene, `${QROOT}/characters/anims/ual1.glb`);
  const clips = new Map(), clipMeta = new Map();
  for (const file of ['ual1', 'ual2']) {
    const glb = readGlb(`${QROOT}/characters/anims/${file}.glb`);
    for (const anim of glb.json.animations || []) {
      const name = anim.name.replace(/^Armature\|/, '');
      if (clips.has(name) && file === 'ual1') continue;
      const g = new AnimationGroup(name, scene); let maxT = 0, fps = 60;
      for (const ch of anim.channels) {
        const target = glb.json.nodes[ch.target.node], node = nodes.get(target?.name); if (!node) continue;
        const prop = ch.target.path;
        if (prop === 'scale') continue;
        if (prop === 'translation' && !/^(root|pelvis)$/i.test(node.name)) continue;
        const smp = anim.samplers[ch.sampler], times = accessor(glb, smp.input).map((v) => v[0]), vals = accessor(glb, smp.output);
        const dt = times.length > 1 ? times[1] - times[0] : 1 / 60; fps = dt > 1e-6 ? Math.round(1 / dt) : 60;
        maxT = Math.max(maxT, times[times.length - 1]);
        const type = prop === 'rotation' ? Animation.ANIMATIONTYPE_QUATERNION : Animation.ANIMATIONTYPE_VECTOR3;
        const a = new Animation(`${name}_${node.name}_${prop}`, prop === 'rotation' ? 'rotationQuaternion' : 'position', fps, type, Animation.ANIMATIONLOOPMODE_CYCLE);
        a.setKeys(times.map((t, i) => ({ frame: t * fps, value: prop === 'rotation' ? new Quaternion(...vals[i]).normalize() : new Vector3(...vals[i]) })));
        g.addTargetedAnimation(a, node);
      }
      g.normalize(0, maxT * fps); clips.set(name, g);
      clipMeta.set(name, { from: g.from, to: g.to, frames: g.to - g.from, fps, duration: maxT, targets: g.targetedAnimations.length, source: file });
    }
  }
  makeStances(scene, clips, clipMeta);
  straightenRun(scene, clips, clipMeta);
  makeMotion(scene, JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/motion/motion.json'), 'utf8')), clips, clipMeta);
  makeCuts(scene, clips, clipMeta);
  return { engine, scene, nodes, clips, clipMeta, dispose() { try { scene.dispose(); engine.dispose(); } catch { /* ignore */ } } };
}

/** CPU skinning of the captain's boots (foot/ball weighted vertices), for sole height and stretch guards. */
export function buildBootSkin(restInfo) {
  const glb = readGlb(path.join(PEOPLE, 'captain.glb')), prim = glb.json.meshes[0].primitives[0], attrs = prim.attributes;
  const PA = accessor(glb, attrs.POSITION), J = accessor(glb, attrs.JOINTS_0), W = accessor(glb, attrs.WEIGHTS_0), ibm = accessor(glb, 0), idx = accessor(glb, prim.indices).map((a) => a[0]);
  const joints = glb.json.skins[0].joints.map((i) => glb.json.nodes[i].name), restIdx = joints.map((n) => restInfo.at.get(n));
  const boot = [], map = new Map();
  for (let v = 0; v < PA.length; v++) {
    const infl = []; let wFoot = 0;
    for (let k = 0; k < 4; k++) { const w = W[v][k] / 255; if (!w) continue; const j = J[v][k], name = joints[j]; infl.push([j, w]); if (/^(foot|ball)/.test(name)) wFoot += w; }
    if (wFoot < 0.5) continue;
    const px = PA[v][0], py = PA[v][1], pz = PA[v][2];
    const terms = infl.map(([j, w]) => { const m = ibm[j]; return { r: restIdx[j], w, x: m[0] * px + m[4] * py + m[8] * pz + m[12], y: m[1] * px + m[5] * py + m[9] * pz + m[13], z: m[2] * px + m[6] * py + m[10] * pz + m[14] }; });
    map.set(v, boot.length); boot.push(terms);
  }
  const edges = new Set();
  for (let i = 0; i < idx.length; i += 3) {
    const a = map.get(idx[i]), b = map.get(idx[i + 1]), c = map.get(idx[i + 2]);
    if (a === undefined || b === undefined || c === undefined) continue;
    edges.add(`${Math.min(a, b)},${Math.max(a, b)}`); edges.add(`${Math.min(b, c)},${Math.max(b, c)}`); edges.add(`${Math.min(a, c)},${Math.max(a, c)}`);
  }
  const edgeList = [...edges].map((e) => e.split(',').map(Number));
  const skinned = (clip, frac) => {
    const { W: rot, P: pos } = poseOnRest(clip, restInfo, frac), out = new Float32Array(boot.length * 3);
    for (let v = 0; v < boot.length; v++) {
      let x = 0, y = 0, z = 0;
      for (const t of boot[v]) { const p = new Vector3(t.x, t.y, t.z).applyRotationQuaternion(rot[t.r]), q = pos[t.r]; x += t.w * (p.x + q.x); y += t.w * (p.y + q.y); z += t.w * (p.z + q.z); }
      out[v * 3] = x; out[v * 3 + 1] = y; out[v * 3 + 2] = z;
    }
    return out;
  };
  return { count: boot.length, edges: edgeList.length, edgePairs: edgeList, skinned };
}
