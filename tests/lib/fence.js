// Build the real fencing/gait library headlessly on the captain's rest skeleton,
// so tests can measure blade contacts, foot plants and clip metadata without a browser.
import fs from 'node:fs';
import { NullEngine, Scene, TransformNode, Animation, AnimationGroup, Quaternion } from '@babylonjs/core';
import { buildAll, makeCuts } from '../../src/render/cuts.js';
import { makeGaits } from '../../src/render/gait.js';
import { captured } from '../../src/render/motion.js';
import { skeletonFromGlb } from '../../src/render/rig.js';

export function syntheticClip(scene, name, nodes, source = null) {
  const group = new AnimationGroup(name, scene);
  const add = (node, prop, type, value) => {
    const a = new Animation(`${name}_${node.name}_${prop}`, prop, 30, type, Animation.ANIMATIONLOOPMODE_CYCLE);
    a.setKeys([{ frame: 0, value }, { frame: 1, value: value.clone() }]);
    group.addTargetedAnimation(a, node);
  };
  for (const node of nodes.values()) add(node, 'rotationQuaternion', Animation.ANIMATIONTYPE_QUATERNION, node.rotationQuaternion.clone());
  if (nodes.get('pelvis')) add(nodes.get('pelvis'), 'position', Animation.ANIMATIONTYPE_VECTOR3, nodes.get('pelvis').position.clone());
  group.normalize(0, 1);
  return group;
}

export function buildCutLibrary() {
  const file = fs.readFileSync('public/assets/world/people/captain.glb');
  const len = file.readUInt32LE(12), json = JSON.parse(file.toString('utf8', 20, 20 + len));
  const engine = new NullEngine(), scene = new Scene(engine);
  const nodes = new Map(), info = new Map();
  for (const n of json.nodes || []) if (n.name) info.set(n.name, n);
  for (const n of json.nodes || []) if (n.name && !nodes.has(n.name)) {
    const node = new TransformNode(n.name, scene), d = info.get(n.name);
    if (d.translation) node.position.set(...d.translation);
    node.rotationQuaternion = d.rotation ? new Quaternion(...d.rotation) : Quaternion.Identity();
    nodes.set(n.name, node);
  }
  for (const n of json.nodes || []) if (n.name) {
    const node = nodes.get(n.name);
    for (const c of n.children || []) { const child = json.nodes[c]?.name; if (child && nodes.has(child)) nodes.get(child).parent = node; }
  }
  const base = syntheticClip(scene, 'Idle_Stand_Loop', nodes);
  const clips = new Map([['Idle_Stand_Loop', base]]), clipMeta = new Map();
  const rest = skeletonFromGlb(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
  const rig = makeCuts(scene, clips, clipMeta, rest);
  const all = buildAll(rig);
  makeGaits(scene, clips, clipMeta, captured, rest);
  return { engine, scene, clips, clipMeta, rig, all };
}
