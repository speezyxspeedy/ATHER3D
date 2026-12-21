# Aether3D Library Compatibility

Last updated: 2026-11-30

## Runtime & Build Targets

- **Node.js**: `>= 22.0.0` (verified on Node 22/24 ESM `NodeNext`).
- **Package Manager**: `pnpm@12.23.0` via `corepack`.
- **TypeScript**: `^5.7.2` (`target: ES2022`, `module: NodeNext`, `strict: true`).
- **Module Format**: Pure ESM (`"type": "module"`), explicit `.js` relative imports, `.d.ts` + `.d.ts.map` declarations.

## Browser & Graphics Backend Matrix

| Target | WebGL2 | WebGPU | Notes |
| --- | --- | --- | --- |
| Desktop Chromium (verified in session) | Verified (`/` rendered textured box + transparent sphere, 0 console errors) | Verified (`/?renderer=webgpu` rendered `MeshStandardMaterial` box + blended sphere, 0 console errors) | WebGPU remains opt-in (`renderer: 'webgpu'`) until lighting/shadow parity is complete. |
| Mobile Browsers | Unverified | Unverified | Touch input and mobile render profiles are planned. |
| Node.js (headless/SSR/tests) | Mocked/explicit error | Mocked/explicit error | All 61 Node tests pass cleanly without browser globals. |
