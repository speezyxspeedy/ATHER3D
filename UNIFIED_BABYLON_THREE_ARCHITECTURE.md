# Aether3D — Unified Three.js + Babylon.js Architecture & Realistic Animation Engine

Aether3D merges the best ergonomic idioms of **Three.js** and **Babylon.js** into one dependency-free, strict TypeScript (`WebGL2` + `WebGPU`) ecosystem:

## Unified Geometry & Scene APIs
- **Three.js Idioms**: `BoxGeometry`, `SphereGeometry`, `PlaneGeometry`, `CylinderGeometry`, `TorusGeometry`, `TorusKnotGeometry`, `CapsuleGeometry`, `Clock`, `AnimationMixer`, `KeyframedClip`, `KeyframeTrack`, `VectorKeyframeTrack`, `QuaternionKeyframeTrack`, `NumberKeyframeTrack`, `MeshStandardMaterial`, `MeshPhysicalMaterial`, `MeshToonMaterial`.
- **Babylon.js Idioms**: `MeshBuilder` (`CreateBox`, `CreateSphere`, `CreateGround`, `CreateCylinder`, `CreateCone`, `CreateDisc`, `CreateTorus`, `CreateCapsule`, `CreateLathe`, `CreateTube`), `ArcRotateCamera`, `FollowCamera`, `FreeCamera`, `UniversalCamera`, `HemisphericLight`, `TransformNode`, `Color3`, `Matrix`, `StandardMaterial`, `PBRMaterial`, `ToonMaterial`, `AnimationGroup`, `EasingFunction` (`QuadraticEase`, `CubicEase`, `SineEase`, `BackEase`, `ElasticEase`, `BounceEase`).
- **One-Call Bootstrap**: `AetherStudio` configures `Engine`, sky/ground hemisphere IBL + 4-cascade directional shadows, camera, resize, and `AnimationMixer` ticking automatically.

## Realistic Character & Physics-Driven Animation (`@aether3d/gameplay`)
- **Multi-Layer Keyframe & Spline Blending**: Linear, Step, glTF `CUBICSPLINE` Hermite, Quaternion SLERP, normalized weighted cross-fades (`fadeIn`, `fadeOut`, `crossFadeTo`, `warp`), additive layers, ping-pong/repeat/once loops, and `AnimationStateMachine`.
- **Skeletal & Morph Systems**: `Bone`, `Skeleton` (`calculateInverses`, `pose`, `update`), CPU Linear Blend Skinning (`applyLinearBlendSkinning` compatible with both WebGL2 and WebGPU), and `MorphTargetController` blendshapes.
- **IK, Aim & Secondary Motion**: `TwoBoneIKSolver` (analytical Law-of-Cosines with pole vector), `CCDIKSolver` (multi-joint cyclic coordinate descent), `LookAtConstraint` (damped & angle-clamped aim), `SpringBoneChain` / `SpringBoneSystem` (Verlet hair/cape/scarf physics), and `ProceduralLocomotionSolver` (biped gait arcs, hip bob, chest counter-twist, turn lean).
- **Opt-In Animated glTF/GLB Pipeline**: `GltfLoader.parse(data, { loadAnimations: true, loadSkins: true })` + `toKeyframedClip()` / `toAnimationGroup()`.

## Live Reference Showcase
- `examples/web/animation-studio.html` & `animation-studio.ts`: Interactive Cyber-Runner character rig combining `AetherStudio`, `ArcRotateCamera`, `MeshBuilder`, `Skeleton`, `TwoBoneIKSolver`, `LookAtConstraint`, `SpringBoneSystem` cape physics, `MorphTargetController` breathing flex, and `AnimationStateMachine` crossfades.
