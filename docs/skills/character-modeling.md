# Skill: Character Modeling & Rigging

- **Packages**: `@aether3d/gameplay`, `@aether3d/gltf`, `@aether3d/engine`
- **Primary Symbols**: `Bone`, `Skeleton`, `MorphTargetController`, `TwoBoneIKSolver`, `CCDIKSolver`, `LookAtConstraint`, `SpringBoneChain`, `ProceduralLocomotionSolver`, `GltfLoader` (`{ loadAnimations: true, loadSkins: true }`)
- **Workflow**:
  1. Construct hierarchical pelvis -> spine -> chest -> neck -> head + limb `Bone` chains and call `captureRestPose()`.
  2. Attach armored/stylized clothing meshes and optional chest breathing morphs (`MorphTargetController`).
  3. Drive gait cycles via `ProceduralLocomotionSolver`, plant feet in world space with `TwoBoneIKSolver`, track targets via `LookAtConstraint`, and add secondary motion via `SpringBoneChain`.
