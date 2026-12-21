import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BoxGeometry,
  SphereGeometry,
  BufferGeometry,
  BufferAttribute,
  validateMeshGeometry,
  repairMeshGeometry,
  decimateMeshLOD,
  analyzeGeometryQuality,
  evaluateCubicBezier3D,
  evaluateCatmullRom3D,
  createLatheProfileGeometry,
  createBezierSurfaceGeometry,
  subdivideSurfaceGeometry,
  createExtrudedBevelGeometry,
  createChamferedBoxGeometry,
  createBoulderGeometry,
  createJerseyBarrierGeometry,
  createOrganicTrunkGeometry,
  createOrganicFoliageClusterGeometry,
  createFlutedBarrelGeometry,
  createPicatinnyRailGeometry,
} from '../dist/index.js';
import { Vector3 } from '@aether3d/math';

test('validateMeshGeometry detects degenerate triangles and repairMeshGeometry fixes them', () => {
  const broken = new BufferGeometry();
  broken.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0]), 3),
  );
  broken.setIndex([0, 1, 2, 0, 0, 3]); // second triangle is degenerate
  const rep1 = validateMeshGeometry(broken);
  assert.equal(rep1.valid, false);
  assert.equal(rep1.degenerateTriangles, 1);

  repairMeshGeometry(broken);
  const rep2 = validateMeshGeometry(broken);
  assert.equal(rep2.valid, true);
  assert.equal(rep2.triangleCount, 1);
  assert.equal(rep2.hasNormals, true);
  assert.equal(rep2.hasUVs, true);
});

test('decimateMeshLOD reduces vertex and triangle count cleanly', () => {
  const hi = new SphereGeometry(1.5, 24, 18);
  const lod = decimateMeshLOD(hi, 0.35);
  assert.ok(lod.getAttribute('position').count < hi.getAttribute('position').count);
  assert.ok(validateMeshGeometry(lod).valid);
  const box = new BoxGeometry(1, 1, 1);
  assert.equal(validateMeshGeometry(box).valid, true);
});

test('SurfaceModeling evaluates Bezier/CatmullRom curves and builds valid LatheProfileGeometry', () => {
  const b = evaluateCubicBezier3D(
    new Vector3(0, 0, 0),
    new Vector3(0, 2, 0),
    new Vector3(2, 2, 0),
    new Vector3(2, 0, 0),
    0.5,
  );
  assert.ok(Math.abs(b.x - 1) < 1e-5 && b.y > 1.4);

  const c = evaluateCatmullRom3D(
    new Vector3(-1, 0, 0),
    new Vector3(0, 0, 0),
    new Vector3(1, 0, 0),
    new Vector3(2, 0, 0),
    0.5,
  );
  assert.ok(Math.abs(c.x - 0.5) < 1e-5);

  const hollowTire = createLatheProfileGeometry(
    [
      { radius: 0.22, y: -0.13 },
      { radius: 0.35, y: -0.11 },
      { radius: 0.35, y: 0.11 },
      { radius: 0.22, y: 0.13 },
    ],
    24,
  );
  assert.equal(validateMeshGeometry(hollowTire).valid, true);

  // Bicubic Bezier patch + Subdivision + Bevel Extrusion
  const grid = Array.from({ length: 4 }, (_, z) =>
    Array.from({ length: 4 }, (_, x) => new Vector3(x - 1.5, z === 1 || z === 2 ? 0.35 : 0, z - 1.5)),
  );
  const patch = createBezierSurfaceGeometry(grid, 8, 8);
  assert.equal(validateMeshGeometry(patch).valid, true);

  const sub = subdivideSurfaceGeometry(new BoxGeometry(1, 1, 1), 1, 0.2);
  assert.ok(sub.index.length > 36);
  assert.equal(validateMeshGeometry(sub).valid, true);

  const caliper = createExtrudedBevelGeometry(
    [
      { x: -0.06, y: -0.08 },
      { x: 0.06, y: -0.08 },
      { x: 0.08, y: 0.08 },
      { x: -0.04, y: 0.1 },
    ],
    0.08,
    0.015,
  );
  assert.equal(validateMeshGeometry(caliper).valid, true);

  const boxQ = analyzeGeometryQuality(new BoxGeometry(2, 2, 2));
  assert.equal(boxQ.manifold, true);
  assert.equal(boxQ.windingConsistent, true);
  assert.equal(boxQ.nonManifoldEdgeCount, 0);
  assert.ok(Math.abs(boxQ.surfaceArea - 24) < 0.05);
});

test('ProceduralProps builders emit valid indexed geometry with normals, UVs, and tangents', () => {
  const shapes = [
    createChamferedBoxGeometry(1.2, 0.8, 0.6, 0.05, 2, 2),
    createBoulderGeometry({ radius: 1.5, subdivisions: 2, seed: 42 }),
    createJerseyBarrierGeometry({ length: 3.6, height: 1.12 }),
    createOrganicTrunkGeometry({ height: 3.8 }),
    createOrganicFoliageClusterGeometry({ radius: 1.8, lobes: 5 }),
    createFlutedBarrelGeometry({ radius: 0.42, height: 1.18 }),
    createPicatinnyRailGeometry({ length: 0.44, slotCount: 14 }),
  ];

  for (const geo of shapes) {
    const report = validateMeshGeometry(geo);
    assert.equal(report.valid, true, `Expected valid geometry, got ${JSON.stringify(report)}`);
    assert.equal(report.hasNormals, true);
    assert.equal(report.hasUVs, true);
    assert.ok(geo.getAttribute('tangent'));
    assert.ok(geo.boundingSphere.radius > 0);
    geo.dispose();
  }
});
