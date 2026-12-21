import test from 'node:test';
import assert from 'node:assert/strict';
import { validateMeshGeometry } from '@aether3d/geometry';
import {
  EditableMesh,
  HalfEdgeMesh,
  createPanelGridWithSeams,
  createHexFastenerGeometry,
  createLouverVentGeometry,
  createMechanicalFlangeGeometry,
  createModularBuildingWallGeometry,
  createStaircaseGeometry,
  createBarricadeTrussGeometry,
  createStratifiedRockGeometry,
} from '../dist/index.js';

test('HalfEdgeMesh analyzes closed manifold box topology and Euler characteristic', () => {
  const box = EditableMesh.createBox(2, 2, 2);
  const he = HalfEdgeMesh.fromEditableMesh(box);
  const report = he.analyzeTopology();

  assert.equal(report.vertexCount, 8);
  assert.equal(report.edgeCount, 12);
  assert.equal(report.faceCount, 6);
  assert.equal(report.quadCount, 6);
  assert.equal(report.boundaryEdgeCount, 0);
  assert.equal(report.nonManifoldEdgeCount, 0);
  assert.equal(report.eulerCharacteristic, 2);
  assert.equal(report.isManifold, true);
  assert.equal(report.isClosed, true);

  // Quad box edge ring around waist has length 4
  assert.equal(he.findEdgeRing(0).length, 4);

  // Extruded cube creates valence-4 waist ring -> findEdgeLoop traverses full 4-edge loop
  const tower = EditableMesh.createBox(2, 2, 2);
  tower.extrudeFace(2, 1.5);
  const towerHe = tower.toHalfEdgeMesh();
  const waistEdge = towerHe.edges.find((e) => towerHe.findEdgeLoop(e.id).length === 4);
  assert.ok(waistEdge, 'Expected valence-4 continuous edge loop around extruded collar');
});

test('Catmull-Clark subdivision smooths vertices and increases quad count 4x per iteration', () => {
  const box = EditableMesh.createBox(2, 2, 2);
  const maxBefore = box.vertices[0].length();
  box.subdivideCatmullClark(2);

  assert.equal(box.faces.length, 6 * 16);
  const maxAfter = box.vertices.reduce((m, v) => Math.max(m, v.length()), 0);
  assert.ok(maxAfter < maxBefore, 'Catmull-Clark must contract corners smoothly toward a sphere');

  const he = box.toHalfEdgeMesh();
  const rep = he.analyzeTopology();
  assert.equal(rep.isClosed, true);
  assert.equal(rep.isManifold, true);
  assert.equal(rep.eulerCharacteristic, 2);
});

test('bevelAllEdges produces closed manifold chamfered polyhedron and valid exported BufferGeometry', () => {
  const box = EditableMesh.createBox(2, 2, 2).bevelAllEdges(0.15);
  const he = box.toHalfEdgeMesh();
  const topo = he.analyzeTopology();

  // 6 inset faces + 12 edge chamfers + 8 vertex corner caps = 26 faces
  assert.equal(topo.faceCount, 26);
  assert.equal(topo.isClosed, true);
  assert.equal(topo.isManifold, true);
  assert.equal(topo.eulerCharacteristic, 2);

  const geo = box.toBufferGeometry({ flatShaded: true });
  const geoRep = validateMeshGeometry(geo);
  assert.equal(geoRep.valid, true, `Beveled geometry issues: ${geoRep.issues.join(', ')}`);
  assert.ok(geoRep.hasUVs);
  assert.ok(geo.getAttribute('tangent'));
  geo.dispose();
});

test('bridgeFaces connects two cubes cleanly with valid watertight bridge loop', () => {
  const left = EditableMesh.createBox(1, 1, 1);
  const right = EditableMesh.createBox(1, 1, 1);
  for (const v of right.vertices) v.x += 2.5;
  const baseV = left.vertices.length;
  const baseF = left.faces.length;
  left.vertices.push(...right.vertices);
  for (const f of right.faces) {
    left.faces.push({ vertices: f.vertices.map((vi) => vi + baseV) });
  }

  // face 4 = right face (+X) of left box, face baseF+5 = left face (-X) of right box
  const bridgeFaces = left.bridgeFaces(4, baseF + 5);
  assert.equal(bridgeFaces.length, 4);
  const rep = left.toHalfEdgeMesh().analyzeTopology();
  assert.equal(rep.isClosed, true);
  assert.equal(rep.isManifold, true);
});

test('Hard-surface assembly generators produce valid textured BufferGeometry', () => {
  const panelGeo = createPanelGridWithSeams({ cols: 3, rows: 2 }).toBufferGeometry();
  const boltGeo = createHexFastenerGeometry();
  const ventGeo = createLouverVentGeometry();
  const flangeGeo = createMechanicalFlangeGeometry();
  const wallGeo = createModularBuildingWallGeometry({ hasWindow: true, width: 4, height: 3.2 });
  const stairGeo = createStaircaseGeometry({ steps: 10 });
  const trussGeo = createBarricadeTrussGeometry();
  const rockGeo = createStratifiedRockGeometry({ seed: 7 });

  for (const [label, g] of [
    ['panel', panelGeo],
    ['bolt', boltGeo],
    ['vent', ventGeo],
    ['flange', flangeGeo],
    ['modular-wall', wallGeo],
    ['staircase', stairGeo],
    ['barricade-truss', trussGeo],
    ['stratified-rock', rockGeo],
  ]) {
    const r = validateMeshGeometry(g);
    assert.equal(r.valid, true, `${label} failed geometry validation: ${r.issues.join(', ')}`);
    g.dispose();
  }
});
