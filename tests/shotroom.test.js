import { describe, it, expect } from 'vitest';
import { NullEngine, Scene, MeshBuilder, FreeCamera, Vector3 } from '@babylonjs/core';
import { roomForShot } from '../src/render/naval.js';

describe('cannonballs in the air', () => {
  it('never outgrow the buffer they were given: on WebGPU that blacks out the screen', () => {
    const scene = new Scene(new NullEngine()), cam = new FreeCamera('c', new Vector3(0, 0, -20), scene); cam.setTarget(Vector3.Zero());
    const ball = MeshBuilder.CreateSphere('shotBall', { diameter: 1, segments: 2 }, scene); ball.isVisible = false; roomForShot(ball);
    const room = () => ball._getInstanceDataStorage().instancesBufferSize, given = room();
    expect(given).toBe(1024 * 64);
    for (let i = 0; i < 200; i++) ball.createInstance('shot'); scene.render();
    expect(room()).toBe(given); scene.dispose();
  });
});
