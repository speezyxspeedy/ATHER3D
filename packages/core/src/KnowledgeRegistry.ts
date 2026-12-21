export type ImplementationState =
  | 'VERIFIED_PRODUCTION_READY'
  | 'IMPLEMENTED_AND_TESTED'
  | 'IMPLEMENTED_UNVERIFIED'
  | 'PARTIALLY_IMPLEMENTED'
  | 'EXPERIMENTAL'
  | 'EXTERNAL_INTEGRATION'
  | 'NOT_IMPLEMENTED'
  | 'BLOCKED';

export type AetherSkillId =
  | 'hard-surface-modeling'
  | 'organic-modeling'
  | 'automotive-engineering'
  | 'character-modeling'
  | 'environment-creation'
  | 'uv-engineering'
  | 'pbr-texturing'
  | 'procedural-texturing'
  | 'shader-development'
  | 'realistic-rendering'
  | 'anime-rendering'
  | 'vfx-development'
  | 'asset-optimization'
  | 'visual-quality-auditing';

export interface KnowledgeEntry {
  readonly id: string;
  readonly title: string;
  readonly skill: AetherSkillId;
  readonly packageName: string;
  readonly symbols: readonly string[];
  readonly status: ImplementationState;
  readonly algorithm: string;
  readonly limitations: readonly string[];
  readonly examplePath?: string;
  readonly skillDoc: string;
  readonly tags: readonly string[];
}

export const AETHER_KNOWLEDGE_ENTRIES: readonly KnowledgeEntry[] = [
  {
    id: 'modeling-half-edge-and-hardsurface',
    title: 'Half-Edge DCEL Topology, Hard-Surface & Architectural Modeling',
    skill: 'hard-surface-modeling',
    packageName: '@aether3d/modeling',
    symbols: [
      'EditableMesh',
      'HalfEdgeMesh',
      'createPanelGridWithSeams',
      'createHexFastenerGeometry',
      'createLouverVentGeometry',
      'createMechanicalFlangeGeometry',
      'createChamferedBracketGeometry',
      'createModularBuildingWallGeometry',
      'createStaircaseGeometry',
      'createBarricadeTrussGeometry',
      'createStratifiedRockGeometry',
    ],
    status: 'IMPLEMENTED_AND_TESTED',
    algorithm:
      'Doubly-Connected Edge List (DCEL) connectivity, valence-4 edge loop/ring traversal, all-edge chamfer beveling with oriented corner caps, watertight face bridging, modular architectural bays/stairs, and procedural mechanical assemblies.',
    limitations: ['Boolean CSG operations and quad remeshing are not yet implemented inside @aether3d/modeling.'],
    examplePath: 'examples/web/aaa-benchmark.ts',
    skillDoc: 'docs/skills/hard-surface-modeling.md',
    tags: ['modeling', 'bevel', 'extrude', 'half-edge', 'hard-surface', 'mechanical', 'wall', 'stairs', 'rock'],
  },
  {
    id: 'modeling-catmull-clark-organic',
    title: 'Catmull-Clark Subdivision & Bicubic Surface Patching',
    skill: 'organic-modeling',
    packageName: '@aether3d/modeling',
    symbols: ['EditableMesh.subdivideCatmullClark', 'EditableMesh.bridgeFaces', 'EditableMesh.weldVertices'],
    status: 'IMPLEMENTED_UNVERIFIED',
    algorithm:
      'Catmull-Clark face/edge/vertex stencil relaxation + bicubic Bezier patches & Loop-like midpoint relaxation in @aether3d/geometry.',
    limitations: ['Brush-based interactive sculpting and voxel remeshing are not yet implemented.'],
    skillDoc: 'docs/skills/organic-modeling.md',
    tags: ['organic', 'subdivision', 'catmull-clark', 'smooth', 'bezier', 'sculpt'],
  },
  {
    id: 'automotive-vehicle-pipeline',
    title: 'Multi-Class Sculpted Vehicles, Hinged Panels & Physics',
    skill: 'automotive-engineering',
    packageName: '@aether3d/vehicles',
    symbols: [
      'VEHICLE_CATALOG',
      'BODY_STYLE_PARAMS',
      'createSculptedCarBodyGeometry',
      'createBezierHoodPanelGeometry',
      'createBezierRoofPanelGeometry',
      'createBrakeCaliperGeometry',
      'buildDetailedVehicle',
      'applyVehicleStateToRig',
      'evaluateVehicleRigQuality',
    ],
    status: 'IMPLEMENTED_UNVERIFIED',
    algorithm:
      '11 calibrated vehicle classes mapped uniformly via BODY_STYLE_PARAMS, bicubic Bezier hoods/roofs, lathe tires with directional V-tread PBR maps, twill carbon fiber aero, hinged doors/hood/trunk pivots, and fixed-step dynamics.',
    limitations: ['Hinged door/hood pivots do not yet have runtime dynamic rigid-body swing collisions.'],
    examplePath: 'examples/web/car-benchmark.ts',
    skillDoc: 'docs/skills/automotive-engineering.md',
    tags: ['car', 'automotive', 'vehicle', 'bezier', 'clearcoat', 'suspension', 'wheel'],
  },
  {
    id: 'character-skeleton-ik',
    title: 'Hierarchical Skeleton, Two-Bone IK & Skeletal Skinning',
    skill: 'character-modeling',
    packageName: '@aether3d/gameplay',
    symbols: [
      'Bone',
      'Skeleton',
      'applyLinearBlendSkinning',
      'MorphTargetController',
      'TwoBoneIKSolver',
      'CCDIKSolver',
      'LookAtConstraint',
      'SpringBoneChain',
      'ProceduralLocomotionSolver',
    ],
    status: 'IMPLEMENTED_UNVERIFIED',
    algorithm:
      'Analytical Law-of-Cosines two-bone IK, multi-link CCD IK, Verlet spring-bone secondary motion, blendshape morph deltas, and inverse-bind LBS vertex skinning.',
    limitations: ['Dual-quaternion skinning and hardware compute skinning remain unimplemented.'],
    examplePath: 'examples/web/animation-studio.ts',
    skillDoc: 'docs/skills/character-modeling.md',
    tags: ['character', 'skeleton', 'ik', 'skinning', 'morph', 'spring-bone', 'animation'],
  },
  {
    id: 'environment-terrain-water-vegetation',
    title: 'Terrain Heightfields, Stylized Water & Instanced Grass',
    skill: 'environment-creation',
    packageName: '@aether3d/terrain',
    symbols: ['Heightmap', 'Noise2D', 'TerrainChunk', 'WaterSurface', 'WaveSimulation2D', 'createGrassField'],
    status: 'IMPLEMENTED_AND_TESTED',
    algorithm:
      'Seeded permutation FBM terrain chunks, Voronoi/sine wave ocean surfaces with ripple uniforms, and surface-scattered GPU-ready grass blades with trampling obstacles.',
    limitations: ['Virtual texturing and hydraulic erosion solvers are not yet implemented.'],
    examplePath: 'examples/web/car-benchmark.ts',
    skillDoc: 'docs/skills/environment-creation.md',
    tags: ['terrain', 'water', 'vegetation', 'grass', 'environment', 'foliage'],
  },
  {
    id: 'uv-engineering-analysis',
    title: 'Box Atlas Unwrapping & UV Stretch/Overlap Validation',
    skill: 'uv-engineering',
    packageName: '@aether3d/textures',
    symbols: ['generateBoxProjectionUvs', 'computeUvMetrics'],
    status: 'IMPLEMENTED_UNVERIFIED',
    algorithm:
      'Dominant-axis 3x2 padded atlas box projection, Union-Find UV island counting, per-triangle Jacobian texel density, and raster cell overlap measurement.',
    limitations: ['LSCM / ABF conformal organic pelt unwrapping is not yet implemented.'],
    skillDoc: 'docs/skills/uv-engineering.md',
    tags: ['uv', 'unwrap', 'packing', 'texel-density', 'overlap', 'distortion'],
  },
  {
    id: 'pbr-texturing-and-baking',
    title: 'PBR Texture Presets, Height Baking & Imperfection Layering',
    skill: 'pbr-texturing',
    packageName: '@aether3d/textures',
    symbols: [
      'PBR_MATERIAL_PRESETS',
      'generatePbrMaterialMaps',
      'bakeSurfaceMapsFromHeight',
      'packOrmTexture',
      'applySurfaceWearOverlay',
      'applyImperfectionLayers',
    ],
    status: 'IMPLEMENTED_UNVERIFIED',
    algorithm:
      '8-direction horizon AO sweep, 5-point Laplacian curvature/cavity baking, glTF R=AO/G=Rough/B=Metal ORM channel packing, and curvature-guided edge wear/rust/stain overlays.',
    limitations: ['High-poly to low-poly cage ray-casting texture baker is not yet implemented.'],
    examplePath: 'examples/web/aaa-benchmark.ts',
    skillDoc: 'docs/skills/pbr-texturing.md',
    tags: ['pbr', 'texture', 'baking', 'ao', 'curvature', 'orm', 'wear', 'rust', 'scratches'],
  },
  {
    id: 'procedural-noise-library',
    title: 'Multi-Algorithm Procedural Noise & Flow Maps',
    skill: 'procedural-texturing',
    packageName: '@aether3d/textures',
    symbols: [
      'simplex2D',
      'worley2D',
      'fbmSimplex2D',
      'ridgedMultifractal2D',
      'domainWarpedFbm2D',
      'curlNoise2D',
      'generateVoronoiTexture',
      'generateFlowMapTexture',
    ],
    status: 'IMPLEMENTED_UNVERIFIED',
    algorithm:
      '2D Simplex lattice gradient noise, 3x3 Worley F1/F2 cellular distance, ridged multifractals, domain-warped FBM, and divergence-free curl vector fields.',
    limitations: ['3D Simplex/Voronoi solid procedural volume textures are not yet implemented in CPU textures.'],
    skillDoc: 'docs/skills/procedural-texturing.md',
    tags: ['noise', 'simplex', 'worley', 'voronoi', 'curl', 'flow-map', 'procedural'],
  },
  {
    id: 'shader-library-and-graph',
    title: 'Dual GLSL/WGSL Preprocessor & DAG Shader Graph',
    skill: 'shader-development',
    packageName: '@aether3d/shader-graph',
    symbols: [
      'ShaderLibrary',
      'preprocessShader',
      'ShaderGraph',
      'createStylizedWaterGraph',
      'createAnimeToonGraph',
      'createAnimeHairGraph',
      'createSubsurfaceSkinGraph',
    ],
    status: 'IMPLEMENTED_UNVERIFIED',
    algorithm:
      'Include-expanding GLSL ES 3.00 / WGSL preprocessor with anisotropic GGX, subsurface scattering, triplanar weights, GTAO approximation, and topologically sorted DAG compiler.',
    limitations: ['ShaderGraph nodes currently emit GLSL/WGSL code cleanly without live WebGL2 Material binding hot-swap in editor UI.'],
    examplePath: 'examples/web/shader-lab.ts',
    skillDoc: 'docs/skills/shader-development.md',
    tags: ['shader', 'glsl', 'wgsl', 'shader-graph', 'anisotropy', 'subsurface', 'triplanar'],
  },
  {
    id: 'realistic-pbr-rendering',
    title: 'WebGL2 Physical PBR, HDR Render Targets & GPU Post-Processing',
    skill: 'realistic-rendering',
    packageName: '@aether3d/postprocessing',
    symbols: [
      'WebGL2Renderer',
      'MeshPhysicalMaterial',
      'PostProcessComposer',
      'SSAOPass',
      'BloomPass',
      'ToneMappingPass',
      'FXAAPass',
      'SharpenPass',
      'VignettePass',
      'AetherStudio.enablePostProcessing',
      'REALISTIC_MATERIAL_RECIPES',
      'createRealisticPbrMaterial',
      'blendLayeredMaterialSpecs',
    ],
    status: 'IMPLEMENTED_AND_TESTED',
    algorithm:
      'Forward WebGL2 GGX + Burley Anisotropic specular + Charlie cloth sheen + thin-film iridescence, 4-cascade golden-angle 9-tap soft PCF shadows, RGBA16F HDR render targets, and multi-pass GPU fullscreen post-processing (SSAO -> separable Gaussian Bloom -> ACES Filmic -> Vignette -> Luma FXAA -> CAS Sharpen).',
    limitations: ['Dynamic real-time cubemap reflection probes and WebGPU post-processing parity remain next-tier enhancements.'],
    examplePath: 'examples/web/fps.ts',
    skillDoc: 'docs/skills/realistic-rendering.md',
    tags: ['rendering', 'pbr', 'ggx', 'anisotropy', 'sheen', 'iridescence', 'shadows', 'hdr', 'ssao', 'bloom', 'fxaa'],
  },
  {
    id: 'stylized-anime-rendering',
    title: 'Anime Cel Shading, Hair Highlights & Art Direction Profiles',
    skill: 'anime-rendering',
    packageName: '@aether3d/materials',
    symbols: [
      'MeshToonMaterial',
      'STYLIZED_ART_PROFILES',
      'createStylizedToonMaterial',
      'STYLIZED_SHADER_CHUNKS',
    ],
    status: 'IMPLEMENTED_UNVERIFIED',
    algorithm:
      'Quantized multi-band cel ramps, cool/warm shadow tinting, Fresnel rim silhouettes, Kajiya-Kay anime hair specular chunks, and art-directable profile tables.',
    limitations: ['Multi-pass inverted hull or screen-space Sobel outline compositor pass requires renderer multi-pass hook.'],
    examplePath: 'examples/web/aaa-benchmark.ts',
    skillDoc: 'docs/skills/anime-rendering.md',
    tags: ['anime', 'stylized', 'toon', 'cel', 'genshin', 'outline', 'rim', 'hair'],
  },
  {
    id: 'vfx-particles-simulation',
    title: 'Particle Emitters, Water Ripples & Lighting Bursts',
    skill: 'vfx-development',
    packageName: '@aether3d/particles',
    symbols: ['ParticleEmitter', 'ParticleSystem', 'WaterRippleSystem'],
    status: 'IMPLEMENTED_AND_TESTED',
    algorithm:
      'Dynamic pooled billboarded quad particle emitter with cone/box/sphere/point spawning, drag, gravity, size curves, and interactive water ripple propagation.',
    limitations: ['GPU compute transform-feedback / storage-buffer particles are not yet implemented.'],
    examplePath: 'examples/web/fps.ts',
    skillDoc: 'docs/skills/vfx-development.md',
    tags: ['vfx', 'particles', 'sparks', 'explosion', 'smoke', 'ripples'],
  },
  {
    id: 'asset-optimization-lod',
    title: 'Mesh Repair, Vertex-Clustering LOD & glTF 2.0/GLB Exporters',
    skill: 'asset-optimization',
    packageName: '@aether3d/exporters',
    symbols: ['repairMeshGeometry', 'decimateMeshLOD', 'exportGlb', 'exportGltfJson', 'exportObj', 'exportBinaryStl', 'GltfLoader'],
    status: 'IMPLEMENTED_AND_TESTED',
    algorithm:
      'Spatial grid vertex-clustering LOD decimation, degenerate-triangle repair, UV planar recovery, and lossless hierarchy + PBR glTF 2.0 / GLB v2, OBJ, and Binary STL export.',
    limitations: ['KTX2/Basis Universal GPU texture transcoding is not yet implemented.'],
    skillDoc: 'docs/skills/asset-optimization.md',
    tags: ['lod', 'optimization', 'decimate', 'repair', 'export', 'gltf', 'glb', 'obj', 'stl'],
  },
  {
    id: 'visual-quality-auditing',
    title: 'Automated Topology, UV, Scale & Rig Quality Evaluation',
    skill: 'visual-quality-auditing',
    packageName: '@aether3d/geometry',
    symbols: [
      'validateMeshGeometry',
      'analyzeGeometryQuality',
      'HalfEdgeMesh.analyzeTopology',
      'computeUvMetrics',
      'evaluateVehicleRigQuality',
    ],
    status: 'IMPLEMENTED_UNVERIFIED',
    algorithm:
      'Automated validation across vertex finiteness, triangle degeneracy, manifold edge sharing, winding consistency, Euler characteristic, UV stretch/overlap, and vehicle rig assembly.',
    limitations: ['Headless automated screenshot pixel-diff visual regression runner requires Playwright/Chromium integration.'],
    examplePath: 'examples/web/aaa-benchmark.ts',
    skillDoc: 'docs/skills/visual-quality-auditing.md',
    tags: ['audit', 'quality', 'validation', 'topology', 'benchmark', 'qa'],
  },
  {
    id: 'universal-material-catalog',
    title: '70-Entry Universal PBR & Dielectrics Material Catalog + RNM Detail Normal',
    skill: 'pbr-texturing',
    packageName: '@aether3d/materials',
    symbols: [
      'UNIVERSAL_MATERIAL_CATALOG',
      'createUniversalMaterial',
      'MeshStandardMaterial',
      'detailNormalMap',
      'detailNormalScale',
      'detailNormalStrength',
      'specularIntensity',
      'STYLIZED_ART_PROFILES',
    ],
    status: 'IMPLEMENTED_UNVERIFIED',
    algorithm:
      'Parameterized real-world material catalog covering 70 calibrated presets across metals, stone, woods, glass, polymers, fabrics, skin, and natural surfaces with wetness/wear modulation and dual RNM tangent-space detail normal mapping.',
    limitations: ['SSS diffusion profile and anisotropic Kajiya-Kay specular are parameterized on CPU but not yet active in the WebGPU Lambert fallback.'],
    examplePath: 'examples/web/graphics-lab.ts',
    skillDoc: 'docs/skills/pbr-texturing.md',
    tags: ['materials', 'universal', 'metal', 'glass', 'fabric', 'skin', 'detail-normal', 'specular', 'pbr'],
  },
  {
    id: 'layered-weathering-and-texture-pipeline',
    title: '57 Procedural PBR Presets, Height-Blended Weathering & Texture Atlas Pipeline',
    skill: 'procedural-texturing',
    packageName: '@aether3d/textures',
    symbols: [
      'PBR_MATERIAL_PRESETS',
      'generatePbrMaterialMaps',
      'blendSurfaceTextureLayers',
      'applyBurnAndCrackWeathering',
      'packTextureAtlas',
      'resizeDataTexture',
      'extractHeightFromNormal',
      'perlin2D',
      'turbulence2D',
      'waveNoise2D',
      'blueNoise2D',
      'generateBlueNoiseTexture',
      'TEXTURE_QUALITY_PROFILES',
    ],
    status: 'IMPLEMENTED_UNVERIFIED',
    algorithm:
      'Deterministic 2D Perlin/Simplex/Worley/wave/blue-noise generators, 57 full-stack PBR texture presets, height-competition surface blending (rust, moss, snow, wetness, dirt, peeling_paint), Poisson height-from-normal reconstruction, and shelf-packed texture atlases.',
    limitations: ['KTX2/Basis Universal GPU block compression and high-to-low poly raycast cage baking remain unimplemented.'],
    examplePath: 'examples/web/graphics-lab.ts',
    skillDoc: 'docs/skills/procedural-texturing.md',
    tags: ['textures', 'weathering', 'rust', 'moss', 'snow', 'wetness', 'atlas', 'blue-noise', 'perlin', 'baking'],
  },
  {
    id: 'special-effect-shaders-runtime',
    title: 'GLSL/WGSL Special-Effect Shaders & Custom ShaderMaterial Runtime',
    skill: 'shader-development',
    packageName: '@aether3d/shaders',
    symbols: [
      'SPECIAL_EFFECT_SHADERS',
      'createSpecialEffectShader',
      'ShaderMaterial',
      'detail_normal_rnm',
      'parallax_uv',
      'height_lerp',
      'realistic_water_lighting',
    ],
    status: 'IMPLEMENTED_UNVERIFIED',
    algorithm:
      'Unified #include shader chunks and ready-to-use VFX ShaderMaterial generators (dissolve, hologram, energy_shield, force_field, heat_haze, rim_xray) executed by WebGL2Renderer with compiled program caching and uniform/sampler binding.',
    limitations: ['Custom ShaderMaterial runtime dispatch is implemented in WebGL2Renderer; WebGPU custom WGSL pipeline specialization awaits P2 WebGPU expansion.'],
    examplePath: 'examples/web/graphics-lab.ts',
    skillDoc: 'docs/skills/shader-development.md',
    tags: ['shader', 'vfx', 'dissolve', 'hologram', 'energy-shield', 'parallax', 'rnm', 'water'],
  },
  {
    id: 'cinematic-postprocess-and-decals',
    title: 'Volumetric Light Shafts, Film Color Grading & Surface Decal Pooling',
    skill: 'realistic-rendering',
    packageName: '@aether3d/postprocessing',
    symbols: [
      'ColorGradingPass',
      'VolumetricLightShaftPass',
      'SurfaceDecalSystem',
      'ToneMappingPass',
      'ChromaticAberrationPass',
    ],
    status: 'IMPLEMENTED_UNVERIFIED',
    algorithm:
      'Depth-occluded crepuscular sun light shafts, white-balance lift/gamma/gain color grading with film grain, contrast/saturation ACES grading, and normal-aligned FIFO surface decal pooling with raycast normal frame alignment.',
    limitations: ['Screen-space reflections (SSR), temporal anti-aliasing (TAA), and deferred G-buffer Cluster+ lighting remain unimplemented.'],
    examplePath: 'examples/web/fps.ts',
    skillDoc: 'docs/skills/realistic-rendering.md',
    tags: ['postprocessing', 'volumetric', 'godrays', 'color-grading', 'decals', 'raycast', 'lighting'],
  },
  {
    id: 'scene-visual-advisor',
    title: 'AI Scene Visual Quality Advisor & Automated Repairs',
    skill: 'visual-quality-auditing',
    packageName: '@aether3d/engine',
    symbols: ['analyzeSceneQuality', 'applySafeSceneFixes', 'adviseVisualContext'],
    status: 'IMPLEMENTED_UNVERIFIED',
    algorithm:
      '10-vector live Scene audit covering placeholder materials, flat/repetitive surfaces, vertex normals/tangents/UVs, lighting contrast & shadow casters, outdoor atmosphere/fog, alpha overdraw, un-instanced draw batching candidates, missing LODGroups, texture colorSpace/mipmap/anisotropy settings, and frame budgets with reversible safe fixes.',
    limitations: ['Custom ShaderMaterial GLSL complexity heuristics are coarse without offline SPIR-V/Mali cycle estimation.'],
    examplePath: 'examples/web/world-labs.ts',
    skillDoc: 'docs/skills/visual-quality-auditing.md',
    tags: ['advisor', 'ai', 'audit', 'diagnostics', 'autofix', 'optimization', 'draw-calls'],
  },
  {
    id: 'weather-and-dynamic-surface',
    title: 'Dynamic Weather, Rain Puddles, Ripples, Snow & Precipitation',
    skill: 'environment-creation',
    packageName: '@aether3d/engine',
    symbols: ['WeatherController', 'resolveWeatherPreset', 'Scene'],
    status: 'IMPLEMENTED_UNVERIFIED',
    algorithm:
      'Smooth time-of-day & condition transitions driving GPU procedural puddle pooling, animated sinusoidal raindrop ripple normals, porous darkening, upward slope snow accumulation, thunderstorm lightning flashes, and single-draw-call InstancedMesh precipitation.',
    limitations: ['GPU weather surface response active on WebGL2Renderer PBR shader path; WebGPU fallback uses scalar lighting only.'],
    examplePath: 'examples/web/world-labs.ts',
    skillDoc: 'docs/skills/environment-creation.md',
    tags: ['weather', 'rain', 'puddles', 'ripples', 'snow', 'thunderstorm', 'wetness', 'time-of-day'],
  },
  {
    id: 'pom-triplanar-and-hdr-ibl',
    title: 'Parallax Occlusion Mapping, Triplanar Projection, HDR IBL & Procedural Decals',
    skill: 'pbr-texturing',
    packageName: '@aether3d/renderer-webgl2',
    symbols: [
      'MeshStandardMaterial',
      'generateDecalTexture',
      'WebGL2Renderer',
      'Scene',
    ],
    status: 'IMPLEMENTED_UNVERIFIED',
    algorithm:
      'Steep tangent-space Parallax Occlusion Mapping (uHeightMap) with linear interpolation refinement, world-space triplanar blending eliminating vertical cliff UV stretching, equirectangular HDR environmentMap IBL reflection sampling, IOR Fresnel transmission, and 8 procedural decal texture generators.',
    limitations: ['Silhouette clipping POM on curved corners is not performed; height offset applies within triangle interior UVs.'],
    examplePath: 'examples/web/world-labs.ts',
    skillDoc: 'docs/skills/pbr-texturing.md',
    tags: ['parallax', 'pom', 'triplanar', 'ibl', 'hdri', 'transmission', 'refraction', 'decal'],
  },
  {
    id: 'lod-bvh-and-destruction',
    title: 'Runtime LODGroup, Spatial BVH Index, Destruction & Procedural Environments',
    skill: 'asset-optimization',
    packageName: '@aether3d/scene',
    symbols: [
      'LODGroup',
      'BVHTree',
      'DestructibleSystem',
      'createFractureShards',
      'generateProceduralEnvironment',
    ],
    status: 'IMPLEMENTED_UNVERIFIED',
    algorithm:
      'Hysteresis distance-based LODGroup auto-updated pre-shadow in WebGL2Renderer, recursive AABB BVH ray/box queries, radial angular/layered Voronoi fracture shard generator with pooled bounce physics, and multi-biome configurable urban/industrial/highland world generators.',
    limitations: ['Fracture shards use deterministic polyhedral sector/layer slicing rather than arbitrary tetrahedral finite-element breakage.'],
    examplePath: 'examples/web/world-labs.ts',
    skillDoc: 'docs/skills/asset-optimization.md',
    tags: ['lod', 'bvh', 'spatial', 'destruction', 'fracture', 'debris', 'environment', 'city'],
  },
  {
    id: 'cinematic-dof-fog-motionblur',
    title: 'Depth of Field, Height Volumetric Fog, Reprojection Motion Blur & Profiler',
    skill: 'realistic-rendering',
    packageName: '@aether3d/postprocessing',
    symbols: ['DepthOfFieldPass', 'VolumetricFogPass', 'MotionBlurPass', 'Profiler'],
    status: 'IMPLEMENTED_UNVERIFIED',
    algorithm:
      'Depth-linearized circle-of-confusion 9-tap bokeh DOF, world-space height+distance exponential volumetric fog with Mie sun phase scattering, prev-frame matrix reprojection velocity blur, and extended WebGL2Renderer.info / Profiler frame-budget reporting.',
    limitations: ['Screen-space reflections (SSR) and TAA remain future P4 post-processing passes.'],
    examplePath: 'examples/web/world-labs.ts',
    skillDoc: 'docs/skills/realistic-rendering.md',
    tags: ['dof', 'volumetric-fog', 'motion-blur', 'profiler', 'fps', 'postprocessing'],
  },
  {
    id: 'volumetric-rendering-ecosystem',
    title: '3D Raymarched Volumetric Fog, Shadowed Light Shafts, Atmospheric Scattering & FogVolumes',
    skill: 'realistic-rendering',
    packageName: '@aether3d/postprocessing',
    symbols: [
      'FogVolume',
      'VOLUMETRIC_PRESETS',
      'VolumetricFogPass',
      'VOLUMETRIC_QUALITY_PRESETS',
      'VolumetricAtmosphereController',
      'VOLUMETRIC_SHADER_CHUNKS',
    ],
    status: 'IMPLEMENTED_UNVERIFIED',
    algorithm:
      'Jittered multi-step 3D world-space raymarch with CSM shadow-map visibility per step, Henyey-Greenstein anisotropic forward/back scattering for directional/point/spot light cones, local Box/Sphere/Cylinder/Global FogVolumes with 3D FBM turbulence, Rayleigh+Mie atmospheric scattering & cloud shadows, temporal reprojection accumulation, and depth-aware bilateral upsampling.',
    limitations: ['Hardware froxel 3D compute textures remain WebGPU-only future expansion; WebGL2 uses scaled temporal raymarching.'],
    examplePath: 'examples/web/volumetric-labs.ts',
    skillDoc: 'docs/skills/realistic-rendering.md',
    tags: ['volumetric', 'fog-volume', 'god-rays', 'rayleigh', 'mie', 'clouds', 'shadows', 'atmosphere'],
  },
  {
    id: 'stylized-anime-and-ssr-engine',
    title: 'Stylized/Anime Cel Shading, Hair/Eye Highlights, Inverted-Hull & Edge Outlines, Painterly Kuwahara & SSR',
    skill: 'anime-rendering',
    packageName: '@aether3d/materials',
    symbols: [
      'MeshToonMaterial',
      'STYLIZED_ART_PROFILES',
      'STYLIZED_SCENE_PRESETS',
      'convertPbrToToonMaterial',
      'OutlineEdgePass',
      'KuwaharaPainterlyPass',
      'ScreenSpaceReflectionPass',
      'generateStylizedTexture',
    ],
    status: 'IMPLEMENTED_UNVERIFIED',
    algorithm:
      'Multi-style MeshToonMaterial (cel/hair/skin/eye/cloth/metal/painterly) with smoothstep ramp control, Kajiya-Kay dual angel-ring hair highlights, dual cornea catchlights, distance-compensated front-face-culled inverted-hull outlines, depth+normal screen-space OutlineEdgePass, 4-quadrant variance KuwaharaPainterlyPass, depth-derivative ScreenSpaceReflectionPass, and procedural hand-painted textures.',
    limitations: ['SSR operates strictly on screen-space depth buffer without cubemap probe fallback on misses.'],
    examplePath: 'examples/web/stylized-labs.ts',
    skillDoc: 'docs/skills/anime-rendering.md',
    tags: ['anime', 'toon', 'cel', 'hair', 'eye', 'outline', 'kuwahara', 'painterly', 'ssr', 'hybrid'],
  },
  {
    id: 'phase2-open-world-and-simulation',
    title: 'Multi-Biome World Generator, Floating-Origin Streaming, Procedural Cities, Fluids, PBD Cloth, NavMesh & Asset QA',
    skill: 'environment-creation',
    packageName: '@aether3d/engine',
    symbols: [
      'WorldGenerator',
      'WorldStreamingManager',
      'FloatingOriginController',
      'generateProceduralBuildingGeometry',
      'generateCityDistrict',
      'PhysicsSimulationPro',
      'ClothSimulation',
      'ShallowWaterField',
      'FluidSmokeGrid2D',
      'BlendTree1D',
      'BlendTree2D',
      'CrowdSystem',
      'CameraRail',
      'LightProbeGrid',
      'ClusteredLightGrid',
      'NavMesh',
      'auditAssetQuality',
      'compareRgbaFrames',
    ],
    status: 'IMPLEMENTED_AND_TESTED',
    algorithm:
      'Deterministic climate/ridge/canyon/river/cave open-world synthesis + LRU priority streaming + modular multi-story interior geometry + PBD cloth/rope + Eulerian smoke/shallow-water PDE + SH L2 light probes + Funnel NavMesh + GPU crowd instancing + quantitative SSIM/PSNR regression QA.',
    limitations: ['Hardware mesh shaders & native path tracing remain unsupported in browser WebGL2 (explicitly flagged in evaluateRenderingResearchSupport).'],
    examplePath: 'examples/web/phase2-labs.ts',
    skillDoc: 'docs/skills/environment-creation.md',
    tags: ['world-gen', 'streaming', 'city', 'fluid', 'cloth', 'navmesh', 'crowd', 'light-probe', 'qa'],
  },
  {
    id: 'project-forge-modeling-ecosystem',
    title: 'Project Forge: Winged-Edge/Half-Edge Ops, Loop/Crease Subdiv, CSG Booleans, Sculpting, Retopo, Modifiers & Assets',
    skill: 'hard-surface-modeling',
    packageName: '@aether3d/modeling, @aether3d/geometry, @aether3d/editor, @aether3d/loaders, @aether3d/exporters',
    symbols: [
      'WingedEdgeMesh',
      'EditableMeshHistory',
      'loopCutQuadRing',
      'bisectMeshPlane',
      'fillBoundaryLoop',
      'booleanSolidOp',
      'validateSolidAndRepair',
      'subdivideLoopTriangles',
      'subdivideCreaseAwareCatmullClark',
      'smoothTaubin',
      'buildWeightedNormalGeometry',
      'ModifierStack',
      'GeometryGraph',
      'SculptMesh',
      'voxelRemeshSurface',
      'shrinkwrapToTarget',
      'LatticeCage3D',
      'ModelAssembly',
      'NurbsCurve',
      'NurbsSurface',
      'createSweepGeometry',
      'createCadSketchSolidGeometry',
      'simplifyMeshQem',
      'MeshTriangleBVH',
      'FORGE_API_REGISTRY',
      'runAssetForgePipeline',
      'ModelingWorkspaceSession',
      'parsePly',
      'parseFbxAscii',
      'exportPlyAscii',
      'exportPlyBinary',
    ],
    status: 'IMPLEMENTED_AND_TESTED',
    algorithm:
      'Half-edge & winged-edge topology edits + BSP solid CSG booleans + Warren Loop & crease Catmull-Clark subdiv + BVH-accelerated surface-nets voxel remeshing + Garland-Heckbert QEM LOD simplification + NURBS/Bishop sweeps + PLY/ASCII-FBX interchange.',
    limitations: ['Binary proprietary FBX requires external SDK conversion to ASCII FBX or GLB; Nanite hardware mesh shaders remain deferred in browser WebGL2.'],
    examplePath: 'examples/web/forge-labs.ts',
    skillDoc: 'docs/skills/hard-surface-modeling.md',
    tags: ['modeling', 'boolean', 'subdivision', 'sculpt', 'retopo', 'nurbs', 'qem', 'cad', 'modifier', 'ply', 'fbx'],
  },
  {
    id: 'project-forge-uv-and-baking',
    title: 'Project Forge: Conformal UV Unwrapping, PCA Shelf Packing, UDIM Tiles & 3D High-to-Low Raycast Baker',
    skill: 'uv-engineering',
    packageName: '@aether3d/textures',
    symbols: [
      'suggestAutomaticSeamEdges',
      'unwrapMeshConformalAndPack',
      'transferUvsByNearestSurface',
      'classifyUdimTiles',
      'bakeHighToLowMaps',
      'bakeBatchHighToLowMaps',
    ],
    status: 'IMPLEMENTED_AND_TESTED',
    algorithm:
      'Dihedral seam detection -> BFS chart segmentation -> conformal interior relaxation + PCA rotation alignment + shelf packer (single [0,1] or UDIM) -> spatial grid raycast cage high-to-low normal/AO/bent-normal/thickness/curvature/ID baker with SSAA & edge dilation.',
    limitations: ['Real-time multi-GB UDIM streaming textures rely on standard DataTexture atlases.'],
    examplePath: 'examples/web/forge-labs.ts',
    skillDoc: 'docs/skills/uv-engineering.md',
    tags: ['uv', 'unwrap', 'seam', 'packing', 'udim', 'bake', 'normal-map', 'ao', 'cage', 'high-to-low'],
  },
  {
    id: 'stylized-world-studio-rendering',
    title: 'Stylized World Studio: 13 Visual Styles, Painterly Textures, Distance Tint & Subsurface Toon',
    skill: 'anime-rendering',
    packageName: '@aether3d/materials',
    symbols: [
      'VISUAL_STYLE_LIBRARY',
      'listVisualStyles',
      'createMaterialFromVisualStyle',
      'createMaterialVariation',
      'applyVisualStyleToToonMaterial',
      'generateHandPaintedMaterialMaps',
      'generateStylizedSkyGradientTexture',
      'applyVisualStyleToScene',
    ],
    status: 'IMPLEMENTED_AND_TESTED',
    algorithm:
      'Extended MeshToonMaterial (painterlyBrushStrength, subsurface foliage scatter, distanceColorBlend palette depth, vertex aColor modulation) + 13 Visual Style LUT/outline/postprocessing definitions + layered brush-stroke albedo/normal/roughness/AO texture synthesizer.',
    limitations: ['Kuwahara and outline screen passes operate only when registered in PostProcessComposer.'],
    examplePath: 'examples/web/stylized-world-studio.ts',
    skillDoc: 'AETHER3D_STYLIZED_RENDERING.md',
    tags: ['stylized', 'anime', 'painterly', 'hand-painted', 'visual-style', 'subsurface', 'toon', 'outline'],
  },
  {
    id: 'stylized-world-studio-environment',
    title: 'Stylized World Studio: Valley Terrain, Sakura/Nature Flora, Voronoi Water, Architecture & Composition AI',
    skill: 'environment-creation',
    packageName: '@aether3d/engine',
    symbols: [
      'generateStylizedTerrain',
      'applyStylizedErosion',
      'createStylizedNatureLayer',
      'createStylizedLakeMesh',
      'createStylizedWaterfall',
      'createToriiGateAssembly',
      'createJapanesePagodaAssembly',
      'createArchedWoodenBridgeAssembly',
      'createStoneLanternAssembly',
      'createStylizedInstancedVfx',
      'evaluateWorldComposition',
      'generateWorldArtDirectionPlan',
      'evaluateStylizedWorldQuality',
      'StylizedWorldAuthoringSession',
    ],
    status: 'IMPLEMENTED_AND_TESTED',
    algorithm:
      'Terrain heightfield + spline trail/river/lake carver + thermal terrace erosion + splat vertex-color baking -> instanced seasonal flora scatter -> Voronoi caustic/foam lake & waterfall shaders -> Japanese monument assemblies -> spatial depth/harmony composition auditor & undoable editor brushes.',
    limitations: ['Interactive fluid collision with waterfalls is visual-particle coupled rather than Eulerian 3D FLIP.'],
    examplePath: 'examples/web/stylized-world-studio.ts',
    skillDoc: 'AETHER3D_STYLIZED_RENDERING.md',
    tags: ['japanese-valley', 'sakura', 'torii', 'pagoda', 'waterfall', 'composition', 'art-direction', 'vfx'],
  },
  {
    id: 'engine-architecture-gpu-skinning-ibl-rendergraph',
    title: 'Prefiltered Roughness IBL, Reflection Probes, Hardware MSAA, DAG RenderGraph, GPU Skinning & Extended glTF PBR',
    skill: 'realistic-rendering',
    packageName: '@aether3d/renderer-webgl2',
    symbols: [
      'RenderGraph',
      'RenderTarget2D',
      'SkinnedMesh',
      'MAX_GPU_BONES',
      'MAX_GPU_MORPH_TARGETS',
      'ReflectionProbe',
      'findBestReflectionProbe',
      'bakePrefilteredEnvironmentMap',
      'generateStudioHdriEnvironment',
      'generateOutdoorValleyHdriEnvironment',
      'ScreenSpaceReflectionPass',
      'OutlineEdgePass',
      'KuwaharaPainterlyPass',
      'GltfLoader',
      'exportGlb',
    ],
    status: 'IMPLEMENTED_AND_TESTED',
    algorithm:
      'Separable equirectangular roughness-mip prefilter pyramid (textureLod + diffuse irradiance), spatial box/radius ReflectionProbe selection, WebGL2 MSAA renderbufferStorageMultisample + blitFramebuffer resolve, topological RenderGraph scheduler with target pooling, 64-bone + 4-morph vertex shader skinning (incl. CSM depth shadows), frustum+intensity multi-light priority culling (12 point / 8 spot), WGSL depth/normal post-process shaders + SSR sky fallback, and glTF 2.0 KHR_materials_clearcoat/sheen/transmission/ior/iridescence/emissive_strength/unlit + occlusion + morph target import/export.',
    limitations: [
      'Runtime cubemap capture into live ReflectionProbes requires explicit bake or procedural HDRI assignment; WebGPU backend retains forward/PBR fallback without CSM shadows or GPU skinning.',
    ],
    examplePath: 'tests/engine-architecture-upgrades.test.mjs',
    skillDoc: 'AETHER3D_ARCHITECTURE.md',
    tags: [
      'render-graph',
      'msaa',
      'ibl',
      'prefilter',
      'reflection-probe',
      'gpu-skinning',
      'morph-targets',
      'wgsl',
      'ssr',
      'gltf',
      'pbr',
      'multi-light',
    ],
  },
];

/**
 * Searchable knowledge retrieval engine enabling AI coding agents and tooling
 * to discover exact Aether3D APIs, algorithms, limitations, examples, and skills.
 */
export class AetherKnowledgeBase {
  constructor(readonly entries: readonly KnowledgeEntry[] = AETHER_KNOWLEDGE_ENTRIES) {}

  search(query: string, options?: { skill?: AetherSkillId; status?: ImplementationState }): KnowledgeEntry[] {
    const terms = query
      .toLowerCase()
      .split(/\s+/)
      .map((t) => t.trim())
      .filter(Boolean);

    const scored: Array<{ entry: KnowledgeEntry; score: number }> = [];
    for (const entry of this.entries) {
      if (options?.skill && entry.skill !== options.skill) continue;
      if (options?.status && entry.status !== options.status) continue;

      if (terms.length === 0) {
        scored.push({ entry, score: 1 });
        continue;
      }

      const haystack = [
        entry.title,
        entry.skill,
        entry.packageName,
        entry.algorithm,
        ...entry.symbols,
        ...entry.tags,
      ]
        .join(' ')
        .toLowerCase();

      let score = 0;
      for (const term of terms) {
        if (entry.tags.includes(term)) score += 3;
        else if (entry.symbols.some((s) => s.toLowerCase().includes(term))) score += 2.5;
        else if (haystack.includes(term)) score += 1;
      }
      if (score > 0) scored.push({ entry, score });
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.map((s) => s.entry);
  }

  getBySkill(skill: AetherSkillId): KnowledgeEntry[] {
    return this.entries.filter((e) => e.skill === skill);
  }

  listByStatus(status: ImplementationState): KnowledgeEntry[] {
    return this.entries.filter((e) => e.status === status);
  }

  recommendForGoal(goalDescription: string): {
    matches: KnowledgeEntry[];
    recommendedSkills: AetherSkillId[];
    suggestedSymbols: string[];
  } {
    const matches = this.search(goalDescription);
    const skills = Array.from(new Set(matches.map((m) => m.skill)));
    const symbols = Array.from(new Set(matches.flatMap((m) => m.symbols)));
    return { matches, recommendedSkills: skills, suggestedSymbols: symbols };
  }
}

export const defaultKnowledgeBase = new AetherKnowledgeBase();
