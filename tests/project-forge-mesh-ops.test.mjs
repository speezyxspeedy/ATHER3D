import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from '../packages/math/dist/index.js';
import {
  BoxGeometry,
  GeometryCache,
  MeshTriangleBVH,
  NurbsCurve,
  NurbsSurface,
  SphereGeometry,
  buildCollisionProxyMesh,
  computeVertexCacheAcmr,
  convertCadUnits,
  createCadSketchSolidGeometry,
  createLoftGeometry,
  createSweepGeometry,
  generateGeometryLodLevels,
  measureGeometryDimensions,
  optimizeVertexCacheIndices,
  quantizeGeometryAttributes,
  simplifyMeshQem,
} from '../packages/geometry/dist/index.js';
import {
  EditableMesh,
  EditableMeshHistory,
  GeometryGraph,
  HalfEdgeMesh,
  ModifierStack,
  WingedEdgeMesh,
  analyzeSurfaceContinuity,
  applyProportionalTransform,
  bevelEdge,
  bevelVertex,
  bisectMeshPlane,
  booleanDifference,
  booleanIntersection,
  booleanUnion,
  buildWeightedNormalGeometry,
  deleteFaces,
  detectSharpEdges,
  dissolveEdge,
  dissolveFaces,
  duplicateFaces,
  extrudeEdge,
  extrudeVertex,
  fillBoundaryLoop,
  joinEditableMeshes,
  loopCutQuadRing,
  mergeVerticesByIndices,
  mirrorEditableMesh,
  separateConnectedComponents,
  smoothLaplacian,
  smoothTaubin,
  splitEdge,
  subdivideCreaseAwareCatmullClark,
  subdivideLoopTriangles,
  validateSolidAndRepair,
} from '../packages/modeling/dist/index.js';

test('BufferGeometry Core Channels, Triangle BVH, QEM Decimation, Vertex Cache & Quantization benchmark cleanly', () => {
  const box = new BoxGeometry(1, 1, 1);
  box.setUvChannel(1, new Float32Array(box.getAttribute('position').count * 2).fill(0.5));
  box.setColorAttribute(new Float32Array(box.getAttribute('position').count * 3).fill(0.8));
  box.setCustomChannel('strain', new Float32Array(box.getAttribute('position').count), 1);
  box.computeBitangents();
  box.metadata.assetId = 'test_crate';
  assert.equal(box.needsGpuSync, true);
  box.clearGpuSyncFlags();
  assert.equal(box.needsGpuSync, false);

  const cloned = box.clone();
  assert.equal(cloned.metadata.assetId, 'test_crate');
  assert.ok(cloned.getUvChannel(1) !== undefined);
  assert.ok(cloned.getAttribute('bitangent') !== undefined);

  const sphere = new SphereGeometry(1.5, 24, 16);
  const bvh = new MeshTriangleBVH(sphere, 6);
  const hit = bvh.raycast(new Vector3(0, 0, 5), new Vector3(0, 0, -1), 20);
  assert.ok(hit !== null && Math.abs(hit.distance - 3.5) < 0.08);
  const closest = bvh.closestPoint(new Vector3(3, 0, 0));
  assert.ok(closest !== null && Math.abs(closest.point.x - 1.5) < 0.08);

  const t0 = performance.now();
  const lods = generateGeometryLodLevels(sphere, [1.0, 0.5, 0.25]);
  const qemMs = performance.now() - t0;
  assert.ok(lods[1].triangleCount < lods[0].triangleCount);
  assert.ok(lods[2].triangleCount < lods[1].triangleCount);

  const simp = simplifyMeshQem(sphere, { targetRatio: 0.45 });
  const acmrBefore = computeVertexCacheAcmr(simp, 32);
  optimizeVertexCacheIndices(simp, 32);
  const acmrAfter = computeVertexCacheAcmr(simp, 32);
  assert.ok(acmrAfter <= acmrBefore + 0.05);

  const quant = quantizeGeometryAttributes(simp);
  assert.ok(quant.quantizedBytes < quant.rawBytes);
  assert.equal(quant.quantized.metadata.quantized, true);

  const hull = buildCollisionProxyMesh(sphere, 4);
  assert.ok(hull.getAttribute('position').count > 0 && hull.metadata.isCollisionProxy === true);

  const cache = new GeometryCache(4);
  cache.getOrCreate('k1', () => new BoxGeometry(1, 1, 1));
  cache.getOrCreate('k1', () => new BoxGeometry(2, 2, 2));
  assert.equal(cache.misses, 1);
  assert.equal(cache.hits, 1);

  cache.disposeAll();
  box.dispose(); cloned.dispose(); sphere.dispose(); simp.dispose(); quant.quantized.dispose(); hull.dispose();
  for (const l of lods) l.geometry.dispose();
  console.log(`FORGE_BENCHMARK QEM_3LOD_Pyramid(sphere24x16)=${qemMs.toFixed(2)}ms quantizedSavings=${quant.rawBytes - quant.quantizedBytes}B`);
});

test('NURBS curves & surfaces, Bishop sweep, lofting & CAD sketch precision extrusions work accurately', () => {
  const curve = new NurbsCurve(
    [{ x: 0, y: 0, z: 0, weight: 1 }, { x: 1, y: 2, z: 0, weight: 2.5 }, { x: 2, y: 0, z: 0, weight: 1 }],
    2,
  );
  const mid = curve.evaluate(0.5);
  assert.ok(mid.y > 0.9 && curve.samplePoints(12).length === 13);

  const surf = new NurbsSurface(
    [
      [{ x: -1, y: 0, z: -1 }, { x: 0, y: 0.4, z: -1 }, { x: 1, y: 0, z: -1 }],
      [{ x: -1, y: 0.4, z: 0 }, { x: 0, y: 1.2, z: 0, weight: 2 }, { x: 1, y: 0.4, z: 0 }],
      [{ x: -1, y: 0, z: 1 }, { x: 0, y: 0.4, z: 1 }, { x: 1, y: 0, z: 1 }],
    ],
    2,
    2,
  );
  const surfGeo = surf.toBufferGeometry(10, 10);
  assert.equal(surfGeo.getAttribute('position').count, 121);
  assert.ok(surfGeo.getAttribute('tangent') !== undefined);

  const sweepGeo = createSweepGeometry(
    [new Vector3(0, 0, 0), new Vector3(0, 1, 0.5), new Vector3(1, 2, 1)],
    [[0.1, -0.1], [0.1, 0.1], [-0.1, 0.1], [-0.1, -0.1]],
    { closedProfile: true, capEnds: true, scaleFn: (t) => 1 - t * 0.4 },
  );
  assert.ok(sweepGeo.index.length >= 24);

  const loftGeo = createLoftGeometry([
    [new Vector3(-1, 0, -1), new Vector3(1, 0, -1), new Vector3(1, 0, 1), new Vector3(-1, 0, 1)],
    [new Vector3(-0.5, 2, -0.5), new Vector3(0.5, 2, -0.5), new Vector3(0.5, 2, 0.5), new Vector3(-0.5, 2, 0.5)],
  ]);
  assert.ok(loftGeo.index.length >= 12);

  assert.ok(Math.abs(convertCadUnits(1000, 'mm', 'm') - 1.0) < 1e-6);
  const cadSolid = createCadSketchSolidGeometry({
    points2d: [[-500, -500], [500, -500], [500, 500], [-500, 500]],
    unit: 'mm',
    thickness: 200,
    filletRadius: 80,
    bevelSize: 15,
  });
  const dims = measureGeometryDimensions(cadSolid, 'cm');
  assert.ok(dims.width > 95 && dims.width <= 100.1 && Math.abs(dims.height - 20) < 0.2);

  surfGeo.dispose(); sweepGeo.dispose(); loftGeo.dispose(); cadSolid.dispose();
});

test('WingedEdgeMesh & all EditableMesh modeling operations preserve valid topology', () => {
  const box = EditableMesh.createBox(2, 2, 2);
  const hist = new EditableMeshHistory(box, 'Init');
  const we = WingedEdgeMesh.fromEditableMesh(box);
  assert.equal(we.edges.length, 12);
  assert.ok(we.getEdgeAdjacentEdges(0).length >= 2);
  assert.equal(we.toEditableMesh().faces.length, 6);

  // Quad loop cut, plane bisect, proportional deform, mirror, join & separate
  const cuts = loopCutQuadRing(box, 0, 1, 0.5);
  assert.equal(cuts, 4);
  hist.record(box, 'LoopCut');

  const propAffected = applyProportionalTransform(box, [0], new Vector3(0.2, 0.1, 0), 3.0, 'smooth', 'x');
  assert.ok(propAffected >= 2);

  const bis = bisectMeshPlane(box, new Vector3(0, 0, 0), new Vector3(0, 1, 0), { capFill: true, discardSide: 'positive' });
  assert.ok(bis.cutVerticesCount >= 4 && bis.capAdded === true);
  hist.record(box, 'Bisect');

  assert.equal(hist.undo(box), true);
  assert.equal(box.faces.length, 10); // Back to post loop-cut 10 faces
  assert.equal(hist.redo(box), true);

  // Separate & join disconnected shells
  const boxA = EditableMesh.createBox(1, 1, 1);
  const boxB = EditableMesh.createBox(1, 1, 1);
  for (const v of boxB.vertices) v.x += 5;
  const joined = joinEditableMeshes([boxA, boxB]);
  const split = separateConnectedComponents(joined);
  assert.equal(split.length, 2);

  // Edge extrude, vertex extrude, edge split, edge bevel, vertex bevel, dissolve, grid fill, mirror
  const patch = new EditableMesh();
  patch.vertices.push(
    new Vector3(0, 0, 0), new Vector3(1, 0, 0), new Vector3(1, 0, 1), new Vector3(0, 0, 1),
    new Vector3(2, 0, 0), new Vector3(2, 0, 1),
  );
  patch.faces.push({ vertices: [0, 1, 2, 3] }, { vertices: [1, 4, 5, 2] });
  const extVerts = extrudeEdge(patch, 4, 5, new Vector3(1, 0, 0));
  assert.equal(extVerts.length, 2);
  const tip = extrudeVertex(patch, 0, new Vector3(0, 0.5, 0));
  assert.ok(tip > 5);
  splitEdge(patch, 0, 1, 0.5);
  assert.equal(dissolveEdge(patch, 1, 2), true);

  const bBox = EditableMesh.createBox(2, 2, 2);
  assert.equal(bevelEdge(bBox, 0, 1, 0.1), true);
  const vBox = EditableMesh.createBox(2, 2, 2);
  assert.equal(bevelVertex(vBox, 0, 0.15), true);

  const dupIdx = duplicateFaces(EditableMesh.createBox(1, 1, 1), [0], new Vector3(0, 0, 2));
  assert.equal(dupIdx.length, 1);
  const dBox = EditableMesh.createBox(1, 1, 1);
  assert.equal(deleteFaces(dBox, [0], true), 1);
  assert.equal(dBox.faces.length, 5);

  const twoFace = new EditableMesh();
  twoFace.vertices.push(new Vector3(0, 0, 0), new Vector3(1, 0, 0), new Vector3(1, 0, 1), new Vector3(0, 0, 1), new Vector3(2, 0, 0), new Vector3(2, 0, 1));
  twoFace.faces.push({ vertices: [0, 1, 2, 3] }, { vertices: [1, 4, 5, 2] });
  assert.equal(dissolveFaces(twoFace, [0, 1]), true);
  assert.equal(twoFace.faces.length, 1);

  const mergeTest = EditableMesh.createBox(1, 1, 1);
  mergeVerticesByIndices(mergeTest, [0, 1], 'center');
  assert.equal(mergeTest.vertices.length, 7);

  // Open hole grid fill (8-vert square loop)
  const holeMesh = new EditableMesh();
  holeMesh.vertices.push(
    new Vector3(-1, 0, -1), new Vector3(0, 0, -1), new Vector3(1, 0, -1),
    new Vector3(1, 0, 0), new Vector3(1, 0, 1), new Vector3(0, 0, 1),
    new Vector3(-1, 0, 1), new Vector3(-1, 0, 0),
  );
  const gridQuads = fillBoundaryLoop(holeMesh, [0, 1, 2, 3, 4, 5, 6, 7], true);
  assert.equal(gridQuads, 4);

  const half = EditableMesh.createBox(1, 1, 1);
  for (const v of half.vertices) v.x += 0.5;
  const mirrored = mirrorEditableMesh(half, 'x', 1e-4);
  assert.ok(mirrored.faces.length >= 10);
});

test('Subdivision (Loop & Crease Catmull-Clark), Taubin smoothing, Weighted Normals, Booleans & ModifierStack work properly', () => {
  const cage = EditableMesh.createBox(1.5, 1.5, 1.5);
  const loopSub = subdivideLoopTriangles(cage, 1);
  assert.equal(loopSub.faces.length, 48); // 12 tris * 4

  const creaseMap = new Map([['0:1', 1.0], ['1:2', 1.0], ['2:3', 1.0], ['0:3', 1.0]]);
  const ccCrease = subdivideCreaseAwareCatmullClark(cage, creaseMap, 1);
  assert.equal(ccCrease.faces.length, 24);
  smoothLaplacian(ccCrease, 1, 0.3);
  smoothTaubin(ccCrease, 2, 0.5, -0.53);

  const sharpEdges = detectSharpEdges(cage, 40);
  assert.equal(sharpEdges.length, 12);
  const weightedGeo = buildWeightedNormalGeometry(cage, 42);
  assert.ok(weightedGeo.getAttribute('normal').count > 0);
  const cont = analyzeSurfaceContinuity(ccCrease);
  assert.ok(cont.maxDihedralDeg > 0);
  weightedGeo.dispose();

  // Solid BSP Boolean Union / Difference / Intersection
  const boxA = EditableMesh.createBox(2, 2, 2);
  const boxB = EditableMesh.createBox(1.4, 2.4, 1.4);
  for (const v of boxB.vertices) { v.x += 0.6; v.z += 0.6; }

  const unionRes = booleanUnion(boxA, boxB);
  const diffRes = booleanDifference(boxA, boxB);
  const interRes = booleanIntersection(boxA, boxB);
  assert.ok(unionRes.faces.length >= 12 && diffRes.faces.length >= 12 && interRes.faces.length >= 6);
  const diffRep = validateSolidAndRepair(diffRes, { fillHoles: true, fixWinding: true, checkSelfIntersection: true });
  assert.equal(diffRep.selfIntersectingPairs, 0);

  // Coplanar overlapping offset stress case
  const coA = EditableMesh.createBox(1.5, 1.5, 1.5);
  const coB = EditableMesh.createBox(1.5, 1.5, 1.5);
  for (const v of coB.vertices) v.x += 0.75;
  const coUnion = booleanUnion(coA, coB);
  assert.ok(coUnion.faces.length >= 12);

  // ModifierStack & GeometryGraph
  const stack = new ModifierStack(EditableMesh.createBox(1, 1, 1));
  stack
    .addModifier('b', 'bevel', { width: 0.08 })
    .addModifier('s', 'subdivision', { levels: 1 })
    .addModifier('wn', 'weighted_normals', { hardEdgeAngleDeg: 40 });
  const modMesh = stack.evaluate();
  assert.ok(modMesh.faces.length > 24);
  stack.setEnabled('s', false);
  assert.ok(stack.evaluate().faces.length < modMesh.faces.length);
  stack.setEnabled('s', true);
  stack.applyToBase();
  assert.equal(stack.modifiers.length, 0);

  const gg = new GeometryGraph()
    .addNode({ id: 'base', kind: 'primitive_box', params: { width: 1, height: 1, depth: 1 } })
    .addNode({ id: 'arr', kind: 'array_linear', inputs: ['base'], params: { count: 4, dx: 2 } })
    .addNode({ id: 'out', kind: 'output', inputs: ['arr'], params: {} });
  assert.equal(gg.evaluate().faces.length, 24);
  gg.updateNodeParams('arr', { count: 2 });
  assert.equal(gg.evaluate().faces.length, 12);
});
