import { BufferAttribute, BufferGeometry } from '@aether3d/geometry';
import { ShaderMaterial } from '@aether3d/materials';
import { Vector3, clamp, lerp } from '@aether3d/math';
import { Group, Mesh } from '@aether3d/scene';
import { STYLIZED_WATER_PRESETS, type StylizedWaterPresetName } from './StylizedWaterSurface.js';

export interface StylizedWaterShaderOptions {
  readonly preset?: StylizedWaterPresetName;
  readonly deepColor?: readonly [number, number, number];
  readonly midColor?: readonly [number, number, number];
  readonly highlightColor?: readonly [number, number, number];
  readonly opacity?: number;
  readonly flowSpeedX?: number;
  readonly flowSpeedZ?: number;
  readonly scale?: number;
  readonly waveAmplitude?: number;
  readonly shoreCenterX?: number;
  readonly shoreCenterZ?: number;
  readonly shoreRadius?: number;
  readonly fogColor?: readonly [number, number, number];
  readonly fogDensity?: number;
}

const STYLIZED_WATER_VS = `#version 300 es
in vec3 aPosition;
in vec3 aNormal;
in vec2 aUV;
uniform mat4 uModel;
uniform mat4 uViewProjection;
uniform float uTime;
uniform float uWaveAmplitude;
out vec3 vWorldPosition;
out vec2 vUV;
out vec3 vNormal;
void main() {
  vec4 wp = uModel * vec4(aPosition, 1.0);
  float r1 = sin(wp.x * 0.42 + uTime * 1.9) * cos(wp.z * 0.37 - uTime * 1.45);
  float r2 = sin((wp.x + wp.z) * 0.28 - uTime * 1.25);
  wp.y += (r1 * 0.65 + r2 * 0.35) * uWaveAmplitude;
  vWorldPosition = wp.xyz;
  vUV = aUV;
  vNormal = normalize(mat3(uModel) * aNormal);
  gl_Position = uViewProjection * wp;
}`;

const STYLIZED_WATER_FS = `#version 300 es
precision highp float;
in vec3 vWorldPosition;
in vec2 vUV;
in vec3 vNormal;
uniform float uTime;
uniform vec3 uCameraPosition;
uniform int uLinearHdrOutput;
uniform vec3 uDeepColor;
uniform vec3 uMidColor;
uniform vec3 uHighlightColor;
uniform vec2 uFlow;
uniform float uScale;
uniform float uOpacity;
uniform vec3 uShoreInfo; // (cx, cz, radius)
uniform vec3 uFogColor;
uniform float uFogDensity;
out vec4 outColor;

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float voronoiCaustics(vec2 x, float t) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  float md = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      o = 0.5 + 0.42 * sin(t + 6.2831 * o);
      vec2 r = g + o - f;
      float d = dot(r, r);
      md = min(md, d);
    }
  }
  return sqrt(md);
}

void main() {
  vec2 wp = vWorldPosition.xz * (0.28 * max(uScale, 0.25)) + uFlow * uTime;
  float v1 = voronoiCaustics(wp, uTime * 1.15);
  float v2 = voronoiCaustics(wp * 1.45 - uFlow * uTime * 1.6, uTime * 1.4);
  float caustic = clamp(1.0 - smoothstep(0.18, 0.62, min(v1, v2 * 1.1)), 0.0, 1.0);
  float crispCaustic = smoothstep(0.48, 0.62, caustic);

  float edgeDist = length(vWorldPosition.xz - uShoreInfo.xy);
  float normR = edgeDist / max(uShoreInfo.z, 1.0);
  float shallowMask = smoothstep(0.45, 0.98, normR);
  float shoreRipple = sin(normR * 22.0 - uTime * 3.1 + sin(vWorldPosition.x * 0.9) * 1.5);
  float foamMask = smoothstep(0.76, 0.96, normR) * smoothstep(0.15, 0.65, shoreRipple);

  vec3 viewDir = normalize(uCameraPosition - vWorldPosition);
  float fresnel = pow(1.0 - max(dot(viewDir, vec3(0.0, 1.0, 0.0)), 0.0), 3.2);
  float sparkle = smoothstep(0.84, 0.98, sin(vWorldPosition.x * 2.4 + uTime * 2.7) * cos(vWorldPosition.z * 2.1 - uTime * 2.3));

  vec3 col = mix(uDeepColor, uMidColor, clamp(0.35 + shallowMask * 0.55 + fresnel * 0.3, 0.0, 1.0));
  col = mix(col, uHighlightColor, clamp(crispCaustic * 0.42 + sparkle * 0.35 + fresnel * 0.28, 0.0, 0.92));
  col = mix(col, vec3(0.96, 0.99, 1.0), clamp(foamMask * 0.85, 0.0, 1.0));

  float camDist = length(uCameraPosition - vWorldPosition);
  float fogT = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
  vec3 lin = pow(max(col, vec3(0.0)), vec3(2.2));
  vec3 fogLin = pow(max(uFogColor, vec3(0.0)), vec3(2.2));
  lin = mix(lin, fogLin, clamp(fogT, 0.0, 0.88));

  if (uLinearHdrOutput == 0) {
    lin = clamp((lin * (2.51 * lin + 0.03)) / (lin * (2.43 * lin + 0.59) + 0.14), 0.0, 1.0);
    lin = pow(max(lin, vec3(0.0)), vec3(1.0 / 2.2));
  }
  float finalAlpha = clamp(uOpacity + foamMask * 0.15 + crispCaustic * 0.08, 0.35, 0.98);
  outColor = vec4(lin, finalAlpha);
}`;

const STYLIZED_WATERFALL_VS = `#version 300 es
in vec3 aPosition;
in vec3 aNormal;
in vec2 aUV;
uniform mat4 uModel;
uniform mat4 uViewProjection;
uniform float uTime;
out vec3 vWorldPosition;
out vec2 vUV;
void main() {
  vec3 p = aPosition;
  p.z += sin(aUV.y * 8.0 - uTime * 5.2 + aUV.x * 4.0) * 0.09;
  vec4 wp = uModel * vec4(p, 1.0);
  vWorldPosition = wp.xyz;
  vUV = aUV;
  gl_Position = uViewProjection * wp;
}`;

const STYLIZED_WATERFALL_FS = `#version 300 es
precision highp float;
in vec3 vWorldPosition;
in vec2 vUV;
uniform float uTime;
uniform vec3 uCameraPosition;
uniform int uLinearHdrOutput;
uniform vec3 uDeepColor;
uniform vec3 uFoamColor;
out vec4 outColor;

void main() {
  float scrollY = vUV.y - uTime * 1.45;
  float streak1 = sin(vUV.x * 26.0 + sin(scrollY * 8.0) * 1.3) * 0.5 + 0.5;
  float streak2 = sin(vUV.x * 48.0 - scrollY * 14.0) * 0.5 + 0.5;
  float ribbon = smoothstep(0.45, 0.85, streak1 * 0.65 + streak2 * 0.35);

  // Bright foam crest at waterfall lip (vUV.y near 1) and plunge pool impact (vUV.y near 0)
  float crest = smoothstep(0.76, 0.99, vUV.y);
  float splash = smoothstep(0.28, 0.0, vUV.y);
  float sideFade = smoothstep(0.0, 0.12, vUV.x) * smoothstep(1.0, 0.88, vUV.x);

  vec3 waterLin = pow(max(uDeepColor, vec3(0.0)), vec3(2.2));
  vec3 foamLin = pow(max(uFoamColor, vec3(0.0)), vec3(2.2));
  float foamFactor = clamp(ribbon * 0.58 + crest * 0.82 + splash * 0.9, 0.0, 1.0);
  vec3 lin = mix(waterLin, foamLin, foamFactor);

  if (uLinearHdrOutput == 0) {
    lin = clamp((lin * (2.51 * lin + 0.03)) / (lin * (2.43 * lin + 0.59) + 0.14), 0.0, 1.0);
    lin = pow(max(lin, vec3(0.0)), vec3(1.0 / 2.2));
  }
  outColor = vec4(lin, clamp((0.68 + foamFactor * 0.32) * sideFade, 0.0, 0.96));
}`;

/**
 * Creates a GPU ShaderMaterial rendering stylized Voronoi caustics, flow animation,
 * sparkles, and shoreline foam bands with linear-HDR compatibility.
 */
export function createStylizedWaterShaderMaterial(
  options: StylizedWaterShaderOptions = {},
): ShaderMaterial {
  const preset = STYLIZED_WATER_PRESETS[options.preset ?? 'anime_lagoon'];
  return new ShaderMaterial({
    vertexShader: STYLIZED_WATER_VS,
    fragmentShader: STYLIZED_WATER_FS,
    alphaMode: 'blend',
    opacity: options.opacity ?? preset.opacity,
    side: 'double',
    uniforms: {
      uTime: { value: 0 },
      uDeepColor: { value: options.deepColor ?? [...preset.deepColor] },
      uMidColor: { value: options.midColor ?? [...preset.midColor] },
      uHighlightColor: { value: options.highlightColor ?? [...preset.highlightColor] },
      uFlow: { value: [options.flowSpeedX ?? preset.flowX, options.flowSpeedZ ?? preset.flowZ] },
      uScale: { value: options.scale ?? preset.scale },
      uOpacity: { value: options.opacity ?? preset.opacity },
      uWaveAmplitude: { value: options.waveAmplitude ?? preset.waveHeight },
      uShoreInfo: { value: [options.shoreCenterX ?? 0, options.shoreCenterZ ?? 0, options.shoreRadius ?? 28] },
      uFogColor: { value: options.fogColor ?? [0.78, 0.86, 0.95] },
      uFogDensity: { value: options.fogDensity ?? 0.0038 },
    },
  });
}

export interface StylizedLakeOrRiverMesh {
  readonly mesh: Mesh;
  readonly material: ShaderMaterial;
  update(time: number): void;
  setFog(fogHex: number, density: number): void;
  dispose(): void;
}

function createHorizontalWaterPlaneGeometry(
  width: number,
  depth: number,
  segmentsX: number,
  segmentsZ: number,
): BufferGeometry {
  const cols = segmentsX + 1;
  const rows = segmentsZ + 1;
  const positions = new Float32Array(cols * rows * 3);
  const normals = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const indices = new Uint32Array(segmentsX * segmentsZ * 6);
  for (let z = 0; z < rows; z++) {
    const v = z / segmentsZ;
    for (let x = 0; x < cols; x++) {
      const u = x / segmentsX;
      const idx = z * cols + x;
      positions[idx * 3] = (u - 0.5) * width;
      positions[idx * 3 + 1] = 0;
      positions[idx * 3 + 2] = (v - 0.5) * depth;
      normals[idx * 3 + 1] = 1;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }
  let ptr = 0;
  for (let z = 0; z < segmentsZ; z++) {
    for (let x = 0; x < segmentsX; x++) {
      const a = z * cols + x;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = b;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('normal', new BufferAttribute(normals, 3));
  geo.setAttribute('uv', new BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds an animated stylized lake or sea plane with Voronoi caustics, sparkles, and shoreline foam.
 */
export function createStylizedLakeMesh(
  width: number,
  depth: number,
  options: StylizedWaterShaderOptions = {},
): StylizedLakeOrRiverMesh {
  const geo = createHorizontalWaterPlaneGeometry(width, depth, 40, 40);
  const mat = createStylizedWaterShaderMaterial(options);
  const mesh = new Mesh(geo, mat);
  mesh.name = 'stylized-water-body';
  mesh.receiveShadow = true;

  return {
    mesh,
    material: mat,
    update(time: number) {
      mat.uniforms.uTime!.value = time;
    },
    setFog(fogHex: number, density: number) {
      mat.uniforms.uFogColor!.value = [
        ((fogHex >> 16) & 255) / 255,
        ((fogHex >> 8) & 255) / 255,
        (fogHex & 255) / 255,
      ];
      mat.uniforms.uFogDensity!.value = density;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

/**
 * Generates curved river ribbon geometry following XZ waypoints at terrain-hugging water level.
 */
export function createRiverSplineGeometry(
  points: readonly { readonly x: number; readonly z: number; readonly y?: number }[],
  halfWidth = 3.2,
  defaultY = 0,
): BufferGeometry {
  const safePts = points.length >= 2 ? points : [{ x: 0, z: -10 }, { x: 0, z: 10 }];
  const subs = Math.max(12, safePts.length * 6);
  const positions = new Float32Array((subs + 1) * 2 * 3);
  const normals = new Float32Array((subs + 1) * 2 * 3);
  const uvs = new Float32Array((subs + 1) * 2 * 2);
  const indices = new Uint32Array(subs * 6);

  const samplePath = (t: number): Vector3 => {
    const scaled = clamp(t, 0, 1) * (safePts.length - 1);
    const i = Math.min(safePts.length - 2, Math.floor(scaled));
    const f = scaled - i;
    const a = safePts[i]!;
    const b = safePts[i + 1]!;
    return new Vector3(
      lerp(a.x, b.x, f),
      lerp(a.y ?? defaultY, b.y ?? defaultY, f),
      lerp(a.z, b.z, f),
    );
  };

  for (let i = 0; i <= subs; i++) {
    const t = i / subs;
    const p = samplePath(t);
    const pNext = samplePath(Math.min(1, t + 0.02));
    const tx = pNext.x - p.x;
    const tz = pNext.z - p.z;
    const len = Math.max(1e-4, Math.hypot(tx, tz));
    const nx = -tz / len;
    const nz = tx / len;

    const li = i * 2;
    const ri = li + 1;
    positions[li * 3] = p.x - nx * halfWidth;
    positions[li * 3 + 1] = p.y;
    positions[li * 3 + 2] = p.z - nz * halfWidth;

    positions[ri * 3] = p.x + nx * halfWidth;
    positions[ri * 3 + 1] = p.y;
    positions[ri * 3 + 2] = p.z + nz * halfWidth;

    normals[li * 3 + 1] = 1;
    normals[ri * 3 + 1] = 1;

    uvs[li * 2] = 0;
    uvs[li * 2 + 1] = t * 6;
    uvs[ri * 2] = 1;
    uvs[ri * 2 + 1] = t * 6;
  }

  let ptr = 0;
  for (let i = 0; i < subs; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = c + 1;
    indices[ptr++] = a;
    indices[ptr++] = c;
    indices[ptr++] = b;
    indices[ptr++] = b;
    indices[ptr++] = c;
    indices[ptr++] = d;
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('normal', new BufferAttribute(normals, 3));
  geo.setAttribute('uv', new BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export interface StylizedWaterfallOptions {
  readonly width?: number;
  readonly height?: number;
  readonly curveForward?: number;
  readonly deepColor?: readonly [number, number, number];
  readonly foamColor?: readonly [number, number, number];
}

export interface StylizedWaterfallHandle {
  readonly root: Group;
  readonly fallMesh: Mesh;
  readonly splashMesh: Mesh;
  readonly material: ShaderMaterial;
  update(time: number): void;
  dispose(): void;
}

/**
 * Generates an animated cascading stylized waterfall curtain and foaming plunge-pool ring.
 */
export function createStylizedWaterfall(options: StylizedWaterfallOptions = {}): StylizedWaterfallHandle {
  const width = options.width ?? 4.8;
  const height = options.height ?? 9.5;
  const curveForward = options.curveForward ?? 2.4;

  const cols = 14;
  const rows = 18;
  const positions = new Float32Array((cols + 1) * (rows + 1) * 3);
  const normals = new Float32Array((cols + 1) * (rows + 1) * 3);
  const uvs = new Float32Array((cols + 1) * (rows + 1) * 2);
  const indices = new Uint32Array(cols * rows * 6);

  for (let r = 0; r <= rows; r++) {
    const v = r / rows; // 1 = top lip, 0 = plunge bottom
    const fallT = 1 - v;
    const y = v * height;
    const zCurve = Math.sin(fallT * Math.PI * 0.5) * curveForward;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const idx = r * (cols + 1) + c;
      positions[idx * 3] = (u - 0.5) * width;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = zCurve;
      normals[idx * 3 + 2] = 1;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  let ptr = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = a + cols + 1;
      const e = d + 1;
      indices[ptr++] = a;
      indices[ptr++] = b;
      indices[ptr++] = d;
      indices[ptr++] = b;
      indices[ptr++] = e;
      indices[ptr++] = d;
    }
  }

  const fallGeo = new BufferGeometry();
  fallGeo.setAttribute('position', new BufferAttribute(positions, 3));
  fallGeo.setAttribute('normal', new BufferAttribute(normals, 3));
  fallGeo.setAttribute('uv', new BufferAttribute(uvs, 2));
  fallGeo.setIndex(indices);
  fallGeo.computeVertexNormals();
  fallGeo.computeBoundingBox();
  fallGeo.computeBoundingSphere();

  const splashGeo = createHorizontalWaterPlaneGeometry(width * 1.45, width * 1.15, 8, 8);

  const fallMat = new ShaderMaterial({
    vertexShader: STYLIZED_WATERFALL_VS,
    fragmentShader: STYLIZED_WATERFALL_FS,
    alphaMode: 'blend',
    opacity: 0.9,
    side: 'double',
    uniforms: {
      uTime: { value: 0 },
      uDeepColor: { value: options.deepColor ?? [0.16, 0.64, 0.85] },
      uFoamColor: { value: options.foamColor ?? [0.95, 0.99, 1.0] },
    },
  });

  const fallMesh = new Mesh(fallGeo, fallMat);
  fallMesh.name = 'stylized-waterfall-curtain';

  const splashMesh = new Mesh(splashGeo, fallMat);
  splashMesh.name = 'stylized-waterfall-plunge';
  splashMesh.position.set(0, 0.12, curveForward);

  const root = new Group();
  root.name = 'stylized-waterfall-rig';
  root.add(fallMesh);
  root.add(splashMesh);

  return {
    root,
    fallMesh,
    splashMesh,
    material: fallMat,
    update(time: number) {
      fallMat.uniforms.uTime!.value = time;
    },
    dispose() {
      fallGeo.dispose();
      splashGeo.dispose();
      fallMat.dispose();
    },
  };
}
