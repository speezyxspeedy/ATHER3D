# Project Eclipse — Known Bugs & Limitations

Last updated: 2026-11-30

1. **No skeletal mesh animations**: Characters and weapons use articulated multi-node `SceneNode` hierarchies instead of `SkinnedMesh` (not yet implemented in `@aether3d/scene`).
2. **Real-time combat while idle**: Enemies patrol/chase immediately once the campaign starts; players must move or pause (`Esc`) if stepping away.
3. **Browser-only audio**: Procedural Web Audio cues require a user gesture before `AudioContext` starts, which is standard browser policy.
