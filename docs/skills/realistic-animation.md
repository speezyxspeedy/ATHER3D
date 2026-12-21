# Skill: Realistic 3D Animation & Unified Three/Babylon APIs

## Packages
- `@aether3d/engine`: `AetherStudio`, `ArcRotateCamera`, `FollowCamera`, `MeshBuilder`, `StandardMaterial`, `PBRMaterial`, `ToonMaterial`, `Clock`, `toKeyframedClip`, `toAnimationGroup`.
- `@aether3d/gameplay`: `AnimationMixer`, `AnimationGroup`, `AnimationStateMachine`, `KeyframeTrack`, `Bone`, `Skeleton`, `applyLinearBlendSkinning`, `MorphTargetController`, `TwoBoneIKSolver`, `CCDIKSolver`, `LookAtConstraint`, `SpringBoneChain`, `SpringBoneSystem`, `ProceduralLocomotionSolver`.
- `@aether3d/gltf`: `GltfLoader` with `{ loadAnimations: true, loadSkins: true }`.

## Common Patterns
1. Orbiting camera with inertia (Babylon style):
   ```ts
   const arc = new ArcRotateCamera(studio.camera, { radius: 5.5, target: new Vector3(0, 1, 0) }).attachControl(canvas);
   studio.onUpdate('cam', (dt) => arc.update(dt));
   ```
2. Crossfading animations cleanly (Three style):
   ```ts
   const fsm = new AnimationStateMachine(studio.mixer)
     .addState('idle', idleClip)
     .addState('run', runClip)
     .addTransition({ from: 'idle', to: 'run', durationSeconds: 0.25, condition: (p) => Number(p.speed) > 1 });
   ```
3. Procedural foot IK + secondary cape physics:
   ```ts
   ikSolver.solve(hipL, kneeL, footL, footTargetL, poleL);
   springSystem.update(dt, windVec);
   skeleton.update();
   ```
