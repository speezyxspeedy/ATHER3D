# Aether3D

Aether3D is an independent TypeScript 3D engine in active development. It does not wrap Three.js or Babylon.js. The current graphics milestone provides a modular math library, scene graph, ECS, UV-mapped procedural geometry, texture/material support, basic metallic-roughness shading, and a working WebGL2 rendering backend.

## Requirements

- Node.js 22 or newer
- Corepack and pnpm 12
- A browser with WebGL2 for the default example; WebGPU for the experimental WebGPU view

## Setup and commands

```sh
corepack pnpm install
corepack pnpm typecheck
corepack pnpm test
corepack pnpm build
corepack pnpm dev
```

The web example is served by Vite at `http://127.0.0.1:5173`. `typecheck` and `build` compile each package in dependency order into its `dist/` folder. Tests use Node's built-in test runner.

## Playable game sample

Open `http://127.0.0.1:5173/game.html` after `corepack pnpm dev` to play **Crystal Run**, a small third-person collect-and-reach game built with the public engine APIs. Move with WASD or the arrow keys, jump with Space, pause with Escape or the pause button, and restart with R. A connected gamepad's left stick moves and A/Cross jumps. Gather all eight crystals, then reach the gate. The sample demonstrates the scene graph, ECS update loop, input actions, fixed-step sphere/AABB physics, camera following, HUD, and input/renderer cleanup. Use `http://127.0.0.1:5173/game.html?renderer=webgpu` to try its supported Lambert-lighted WebGPU path.

The experimental WebGPU backend is opt-in at `http://127.0.0.1:5173/?renderer=webgpu`. It renders opaque `MeshBasicMaterial` and `MeshLambertMaterial` meshes, supports ambient and up to four directional lights for Lambert shading, and samples optional 8-bit RGBA base-color textures on geometry with float32 UVs. Lambert materials require matching float32 xyz normals; normals are generated when absent. Point, spot, and hemisphere lights, directional shadows, PBR materials, transparency, render-target sampling, and antialiasing are not supported. Initialization is asynchronous and must be awaited:

```ts
const engine = new Engine({ renderer: 'webgpu' });
await engine.initialize(canvas);
engine.setScene(scene);
engine.start();
```

`renderer: 'auto'` intentionally remains on WebGL2 until WebGPU feature parity and fallback behavior are verified.

## Example API

```ts
import {
  AmbientLight,
  Color,
  DirectionalLight,
  Engine,
  Mesh,
  PerspectiveCamera,
  Scene,
  Vector3,
} from '@aether3d/engine';

const engine = new Engine({ renderer: 'auto', antialias: true });
engine.initialize(canvas);

const scene = new Scene();
scene.add(new AmbientLight(0xffffff, 0.5));
scene.add(new DirectionalLight(0xffffff, 2));
scene.add(Mesh.createBox({
  size: 2,
  color: Color.hex('#e53935'),
}));
const camera = new PerspectiveCamera(50, canvas.width / canvas.height, 0.1, 100);
camera.position.set(3, 2, 4);
camera.lookAt(new Vector3());
scene.add(camera);
engine.setScene(scene);
engine.start();
```

For a complete working scene and render loop, see [examples/web/main.ts](./examples/web/main.ts).

## Phase 2 graphics

Materials support UV base maps, tangent-space normal maps, and `opaque`, `mask`, and sorted `blend` alpha modes. Normal maps must use linear texture color space; indexed UV geometry generates tangents on demand. The WebGL2 renderer supports up to four directional, point, and spot lights, with one shadow-casting directional light configurable for one to four cascades.

`loadTexture()` decodes browser-supported image formats and Radiance RGBE HDR files. HDR data is retained in linear floating-point textures. Render-target color attachments can be assigned as material maps, but must be created by the same renderer and cannot be sampled while bound as the active render destination:

```ts
const renderer = new WebGL2Renderer();
renderer.initialize(canvas);
const target = renderer.createRenderTarget(512, 512);

renderer.setRenderTarget(target);
renderer.render(sourceScene, camera);
renderer.setRenderTarget(null);

displayMesh.material.setMap(target);
renderer.render(scene, camera);
```

## Gameplay runtime foundations

The `@aether3d/gameplay` package adds keyboard/mouse/gamepad action input, an asynchronous reference-counted asset cache, transform-keyframe animation, fixed-step sphere/AABB physics with a spatial-hash broadphase and raycasts, and Web Audio clip decoding/playback with spatial emitters and listeners. Call `InputManager.update()` each frame to poll gamepads; pointer movement and wheel deltas reset in `endFrame()`. Call `AudioSystem.resume()` from a user gesture to satisfy browser autoplay policies, and call `update()` each frame to refresh scene-node audio poses. These are runtime foundations, not a complete AAA gameplay stack: animation does not include skeletal skinning or blending, physics does not include angular dynamics, joints, or continuous collision detection, and audio does not yet include buses, effects, streaming, or occlusion. Physics supports unrotated sphere and axis-aligned box colliders; rigid bodies require identity-transformed parents.

## glTF asset import

`@aether3d/gltf` loads glTF 2.0 JSON and GLB files into the engine's scene, geometry, material, and texture types. It supports external and data-URI buffers, embedded GLB binary data, sparse and interleaved accessors, triangle lists/strips/fans, scene transforms, base-color, normal, and packed metallic-roughness maps, plus metallic/roughness material factors:

```ts
import { GltfLoader } from '@aether3d/engine';

const asset = await new GltfLoader().load('/assets/character.glb');
scene.add(asset.scene);
// Dispose the asset when removing it from the game.
asset.dispose();
```

The loader currently imports static meshes only. Skins/skeletal animation, morph targets, material texture slots beyond base-color/normal/metallic-roughness, and required glTF extensions are rejected explicitly.

## Packages

| Package | Responsibility |
| --- | --- |
| `@aether3d/math` | Vectors, matrices, quaternions, bounds, rays, colors, and interpolation |
| `@aether3d/core` | Platform-neutral events and fixed/variable update timing |
| `@aether3d/ecs` | Entity storage, component queries, and dependency-ordered systems |
| `@aether3d/scene` | Hierarchical transforms, cameras, legacy light/material exports, and ECS node links |
| `@aether3d/geometry` | Buffer geometry, normals/tangents, bounds, merge, UVs, and procedural primitives |
| `@aether3d/textures` | Validated byte/float RGBA textures, browser image/HDR decoding, and explicit update/disposal lifecycle |
| `@aether3d/materials` | Basic, Lambert, metallic-roughness, normal-map, and alpha-mode materials |
| `@aether3d/lighting` | Ambient, directional, hemisphere, point, and spot lights |
| `@aether3d/cameras` | Pointer-based orbit and wheel-zoom controls |
| `@aether3d/rendering` | Backend-neutral renderer and render-target contracts |
| `@aether3d/renderer-webgl2` | WebGL2 shader rendering, cascaded directional shadows, render-target material maps, texture uploads, culling, and GPU cleanup |
| `@aether3d/renderer-webgpu` | Experimental WebGPU device lifecycle, opaque basic/Lambert rendering, limited ambient/directional lighting, and byte base-color texture sampling |
| `@aether3d/gameplay` | Keyboard/mouse/gamepad actions, async asset cache, transform animation, spatial-hash physics/raycasts, and Web Audio |
| `@aether3d/gltf` | Dependency-free glTF 2.0/GLB scene, mesh, material, and texture import |
| `@aether3d/engine` | Public entry point and engine lifecycle |

## Unified Full Library Distribution (`dist/`)

In addition to the 44 modular workspace packages under `packages/*`, `corepack pnpm build` (`corepack pnpm -r build && node scripts/build-library.mjs`) compiles the complete unified **`aether3d`** library combining all 43 runtime subsystems (plus CLI at `aether3d/cli` and `dist/bin.mjs`) into `dist/`:

- `dist/aether3d.mjs` / `dist/aether3d.min.mjs` — Zero-external-dependency ESM single-file full library (`1764.87 KiB` unminified / `1051.56 KiB` minified)
- `dist/aether3d.cjs` — Complete CommonJS single-file full library (`1781.37 KiB`)
- `dist/aether3d.global.js` / `dist/aether3d.global.min.js` — Standalone browser global (`window.Aether3D`, `1052.53 KiB` minified)
- `dist/aether3d.d.ts` + `dist/types/*` + `dist/modules/*.mjs|*.d.ts` — Self-contained TypeScript declarations and singleton-shared subpath imports (`aether3d/<package>`)
- `dist/cli.mjs` / `dist/cli.cjs` / `dist/cli.d.ts` / `dist/bin.mjs` — Bundled Node CLI distribution (`aether3d/cli`)

Run `corepack pnpm build:library` to regenerate `dist/` after updating package builds.

## Current limitations

WebGL2 is the default backend and remains the only backend with broad material, lighting, and shadow support. WebGPU currently renders opaque `MeshBasicMaterial` and `MeshLambertMaterial`, with optional 8-bit RGBA base-color maps on geometry with matching float32 UVs. Lambert shading supports ambient and up to four directional lights; it requires matching float32 xyz normals, generated when absent. Visible point, spot, and hemisphere lights and directional shadow casting are rejected for Lambert scenes. Float textures, generated mipmaps, render-target sampling, standard materials, transparency, antialiasing, instancing, and shadows are not implemented there. WebGPU initialization is asynchronous and must be awaited. `renderer: 'auto'` still selects WebGL2, and initialization fails explicitly when the selected API is unavailable. HDR loading supports Radiance RGBE (modern scanline RLE and flat RGBE); legacy Radiance repeat-run encoding and other HDR container formats are rejected explicitly. Render-target material maps use the renderer's sRGB output and must be sampled in a later pass. One directional light can cast 1–4 cascaded depth-map shadows with 3×3 PCF; point- and spot-light shadows, shadow filtering beyond PCF, and environment-image lighting are not implemented. Standard materials use a direct-lighting GGX metallic-roughness model, not a complete production PBR pipeline. WebGL2 rendering supports up to four directional, point, and spot lights, plus ambient/hemisphere contribution. Orbit controls support pointer drag and wheel zoom. Gameplay provides keyboard, mouse, and gamepad input, transform-keyframe animation, an in-memory asset cache, fixed-step sphere/AABB physics with a spatial-hash broadphase and raycasts, and Web Audio decoding/playback with positional nodes. The glTF loader imports static geometry and basic PBR materials but not skins, morph targets, or advanced material maps. Skeletal animation, advanced dynamics/collision shapes, audio mixing/effects/streaming, particles, terrain, networking, scripting, navigation, versioned scene serialization, and the visual editor remain future work.

The project has no third-party runtime dependency. Vite and TypeScript are development dependencies.
