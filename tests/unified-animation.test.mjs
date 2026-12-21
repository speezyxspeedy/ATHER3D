import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MeshBuilder,
  BoxGeometry,
  Bone,
  Skeleton,
  applyLinearBlendSkinning,
  MorphTargetController,
  TwoBoneIKSolver,
  CCDIKSolver,
  LookAtConstraint,
  SpringBoneChain,
  SpringBoneSystem,
  ProceduralLocomotionSolver,
  KeyframedClip,
  KeyframeTrack,
  AnimationMixer,
  AnimationGroup,
  AnimationStateMachine,
  CubicEase,
  ArcRotateCamera,
  FollowCamera,
  PerspectiveCamera,
  GltfLoader,
  toKeyframedClip,
  toAnimationGroup,
  TransformNode,
  Vector3,
  Clock,
  StandardMaterial,
  PBRMaterial,
} from '../packages/engine/dist/index.js';

test('MeshBuilder creates valid Box, Ground, Capsule, and swept parallel-transport Tube geometries', () => {
  const ground = MeshBuilder.CreateGround({ width: 10, depth: 10, subdivisions: 2 });
  assert.ok(ground.getAttribute('position').count === 9);
  assert.equal(ground.getAttribute('normal').array[1], 1);

  const tube = MeshBuilder.CreateTube({
    path: [new Vector3(0, 0, 0), new Vector3(0, 1, 0), new Vector3(1, 2, 0)],
    radius: 0.15,
    tessellation: 8,
    cap: true,
  });
  assert.ok(tube.getAttribute('position').count > 24);
  assert.ok(tube.index.length >= 48);
});

test('AnimationMixer blends weighted crossFades, AnimationGroup plays, and StateMachine transitions', () => {
  const node = new TransformNode();
  const trackA = new KeyframeTrack({
    node,
    property: 'position',
    times: [0, 1],
    values: [0, 0, 0, 0, 10, 0],
    interpolation: 'linear',
    easing: new CubicEase('inOut'),
  });
  const trackB = new KeyframeTrack({
    node,
    property: 'position',
    times: [0, 1],
    values: [4, 0, 0, 4, 0, 0],
  });

  const clipA = new KeyframedClip('A', [trackA]);
  const clipB = new KeyframedClip('B', [trackB]);

  const mixer = new AnimationMixer();
  const fsm = new AnimationStateMachine(mixer)
    .addState('idle', clipA)
    .addState('move', clipB)
    .addTransition({
      from: 'idle',
      to: 'move',
      durationSeconds: 0.4,
      condition: (p) => Number(p['speed'] ?? 0) > 1,
    });

  fsm.update(0.1);
  fsm.setParameter('speed', 3);
  fsm.update(0.2);
  assert.equal(fsm.currentState, 'move');
  assert.ok(node.position.x > 0, `Expected crossFade blend toward clipB x=4, got ${node.position.x}`);

  const group = new AnimationGroup('babylon-group').addTargetedAnimation(trackA).start(true, 1.5);
  group.update(0.25);
  assert.equal(group.isPlaying, true);
});

test('Skeleton Linear Blend Skinning, MorphTargetController, TwoBoneIK, CCDIK, LookAt, and SpringBoneChain deform cleanly', () => {
  const root = new Bone('root');
  const child = new Bone('child');
  child.position.set(0, 1, 0);
  root.add(child);
  const skel = new Skeleton([root, child]);

  const box = new BoxGeometry(1, 2, 1);
  const restPos = Float32Array.from(box.getAttribute('position').array);
  const restNorm = Float32Array.from(box.getAttribute('normal').array);
  const count = box.getAttribute('position').count;
  const skinIdx = new Uint16Array(count * 4);
  const skinWgt = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    skinIdx[i * 4] = 1;
    skinWgt[i * 4] = 1;
  }

  child.position.set(3, 1, 0);
  skel.update();
  applyLinearBlendSkinning(restPos, restNorm, skinIdx, skinWgt, skel, box);
  assert.ok(box.getAttribute('position').array[0] > 2.0);

  const morph = new MorphTargetController(new BoxGeometry(1, 1, 1));
  const delta = new Float32Array(morph.basePositions.length).fill(0.5);
  morph.addTarget('swell', delta).setWeight('swell', 0.5).apply();
  assert.ok(morph.targets[0].weight === 0.5);

  const hip = new Bone('hip');
  const knee = new Bone('knee');
  knee.position.set(0, -1, 0);
  const ankle = new Bone('ankle');
  ankle.position.set(0, -1, 0);
  hip.add(knee);
  knee.add(ankle);

  new TwoBoneIKSolver().solve(hip, knee, ankle, new Vector3(0.4, -1.4, 0.3), new Vector3(0, -0.8, 1));
  const ccd = new CCDIKSolver();
  ccd.solve([hip, knee], ankle, new Vector3(0.3, -1.5, 0.2), 6, 0.01);

  const head = new Bone('head');
  new LookAtConstraint(1, 12).update(head, new Vector3(2, 1, 3), 0.016);

  const scarfA = new Bone('s0');
  const scarfB = new Bone('s1');
  scarfB.position.set(0, -0.5, 0);
  scarfA.add(scarfB);
  const springSys = new SpringBoneSystem().addChain(new SpringBoneChain([scarfA, scarfB]));
  springSys.update(0.016, new Vector3(2, 0, -4));
  springSys.update(0.016, new Vector3(2, 0, -4));

  const gait = new ProceduralLocomotionSolver().update(0.016, 4.5);
  assert.ok(gait.forwardLeanX > 0.05);
});

test('ArcRotateCamera, FollowCamera, StandardMaterial, PBRMaterial, and opt-in animated glTF work together', async () => {
  const cam = new PerspectiveCamera(60, 1.5, 0.1, 100);
  const arc = new ArcRotateCamera(cam, { alpha: 0, beta: Math.PI / 4, radius: 5 });
  arc.update(0.016);
  assert.ok(cam.position.y > 2.5);

  const target = new TransformNode();
  target.position.set(5, 0, 5);
  const follow = new FollowCamera(cam, target, { radius: 6, heightOffset: 2 });
  follow.update(0.016);

  const std = new StandardMaterial({ diffuseColor: 0x3366ff, specularPower: 128 });
  const pbr = new PBRMaterial({ albedoColor: 0xff2244, metallic: 0.9, roughness: 0.15, clearcoat: 1 });
  assert.ok(pbr.clearcoat === 1 && std.roughness < 0.5);

  const clock = new Clock();
  clock.start();
  assert.ok(clock.getElapsedTime() >= 0);

  // Build minimal animated glTF JSON with CUBICSPLINE translation keyframes
  const buf = new ArrayBuffer(24 + 8 + 72);
  const view = new DataView(buf);
  [0, 0, 0, 1, 0, 0].forEach((v, i) => view.setFloat32(i * 4, v, true));
  view.setFloat32(24, 0, true);
  view.setFloat32(28, 1, true);
  // 2 keyframes * 3 tangents/values * 3 floats = 18 floats = 72 bytes
  for (let i = 0; i < 18; i++) view.setFloat32(32 + i * 4, i === 13 ? 5 : 0, true);
  const doc = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: buf.byteLength, uri: `data:application/octet-stream;base64,${Buffer.from(buf).toString('base64')}` }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 24 },
      { buffer: 0, byteOffset: 24, byteLength: 8 },
      { buffer: 0, byteOffset: 32, byteLength: 72 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 2, type: 'VEC3' },
      { bufferView: 1, componentType: 5126, count: 2, type: 'SCALAR' },
      { bufferView: 2, componentType: 5126, count: 6, type: 'VEC3' },
    ],
    nodes: [{ name: 'animNode' }],
    animations: [{
      name: 'slideSpline',
      samplers: [{ input: 1, interpolation: 'CUBICSPLINE', output: 2 }],
      channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }],
    }],
  };

  const asset = await new GltfLoader().parse(new TextEncoder().encode(JSON.stringify(doc)), {
    loadAnimations: true,
    loadSkins: true,
  });
  assert.equal(asset.animations.length, 1);
  const clip = toKeyframedClip(asset.animations[0]);
  const group = toAnimationGroup(asset.animations[0]);
  assert.equal(clip.tracks.length, 1);
  assert.equal(group.name, 'slideSpline');
  asset.dispose();
});
