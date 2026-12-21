import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_SHADER_CHUNKS,
  NOISE_SHADER_CHUNKS,
  STYLIZED_SHADER_CHUNKS,
  PROCEDURAL_SURFACE_CHUNKS,
  defaultShaderLibrary,
  preprocessShader,
} from '../dist/index.js';

test('all noise, stylized, and procedural chunks are registered in BUILTIN_SHADER_CHUNKS', () => {
  for (const key of Object.keys(NOISE_SHADER_CHUNKS)) {
    assert.ok(BUILTIN_SHADER_CHUNKS[key], `Missing noise chunk ${key}`);
    assert.ok(BUILTIN_SHADER_CHUNKS[key].glsl.length > 10);
    assert.ok(BUILTIN_SHADER_CHUNKS[key].wgsl.length > 10);
  }
  for (const key of Object.keys(STYLIZED_SHADER_CHUNKS)) {
    assert.ok(BUILTIN_SHADER_CHUNKS[key], `Missing stylized chunk ${key}`);
  }
  for (const key of Object.keys(PROCEDURAL_SURFACE_CHUNKS)) {
    assert.ok(BUILTIN_SHADER_CHUNKS[key], `Missing procedural chunk ${key}`);
  }
});

test('preprocessShader expands #include directives in both GLSL and WGSL', () => {
  const glslOut = preprocessShader(
    '#include <noise_hash>\n#include <noise_voronoi>\nvoid main() {}',
    { language: 'glsl', library: defaultShaderLibrary },
  );
  assert.match(glslOut.code, /voronoiEdge/);

  const wgslOut = preprocessShader(
    '#include <noise_hash>\n#include <water_voronoi_cel>',
    { language: 'wgsl', library: defaultShaderLibrary },
  );
  assert.match(wgslOut.code, /evalStylizedWaterSurface/);
});
