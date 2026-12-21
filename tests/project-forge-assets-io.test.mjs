import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from '../packages/math/dist/index.js';
import { AETHER_KNOWLEDGE_ENTRIES } from '../packages/core/dist/index.js';
import { BufferAttribute, BufferGeometry, SphereGeometry, analyzeGeometryQuality } from '../packages/geometry/dist/index.js';
import {
  bakeBatchHighToLowMaps,
  bakeHighToLowMaps,
  classifyUdimTiles,
  suggestAutomaticSeamEdges,
  transferUvsByNearestSurface,
  unwrapMeshConformalAndPack,
} from '../packages/textures/dist/index.js';
import {
  EditableMesh,
  FORGE_API_REGISTRY,
  LatticeCage3D,
  ModelAssembly,
  SculptMesh,
  applyAnalyticDeformer,
  applyBlendShapesGeometry,
  createCableCatenaryGeometry,
  createCharacterBaseMannequinGeometry,
  createDetailedDoorFrameAssemblyGeometry,
  createElectricalControlPanelGeometry,
  createFirearmAttachmentPodGeometry,
  createHingeAssemblyGeometry,
  createIndustrialValveUnitGeometry,
  createModernChairGeometry,
  createPerforatedGrilleGeometry,
  createPipeRunWithFlangesGeometry,
  createProceduralTreeAssemblyGeometry,
  createRivetedSeamStripGeometry,
  createSciFiBulkheadModuleGeometry,
  createSculptedCreatureShellGeometry,
  createSpringCoilGeometry,
  createSpurGearGeometry,
  createStylizedAnimeHeadAndHairGeometry,
  createThreadedScrewGeometry,
  detectMeshPoles,
  evaluateMicrodetailBudget,
  runAssetForgePipeline,
  shrinkwrapToTarget,
  voxelRemeshSurface,
} from '../packages/modeling/dist/index.js';
import { exportMeshWithDiagnostics, exportPlyBinary } from '../packages/exporters/dist/index.js';
import { parseFbxAscii, parsePly } from '../packages/loaders/dist/index.js';
import { EditorHistory, ModelingWorkspaceSession } from '../packages/editor/dist/index.js';

test('SculptMesh brushes, dyntopo, symmetry, layers, voxelRemeshSurface, shrinkwrap, poles & deformers work reliably', () => {
  const base = EditableMesh.createBox(1.5, 1.5, 1.5).subdivide().subdivide();
  const sculpt = new SculptMesh(base);
  sculpt.symmetryX = true;
  sculpt.addLayer('detail', 1.0);
  sculpt.assignFaceSet([0, 1, 2, 3], 7);
  sculpt.setMaskBox(new Vector3(-2, -2, -2), new Vector3(2, -0.5, 2), 1.0);

  for (const kind of ['draw', 'clay', 'inflate', 'pinch', 'flatten', 'crease', 'smooth', 'scrape', 'polish']) {
    const moved = sculpt.applyBrushStroke({
      kind,
      hitPosition: new Vector3(0.4, 0.75, 0),
      hitNormal: new Vector3(0, 1, 0),
      radius: 0.6,
      strength: 0.35,
    });
    assert.ok(moved > 0);
  }
  const grabMoved = sculpt.applyBrushStroke({
    kind: 'grab',
    hitPosition: new Vector3(0.4, 0.75, 0),
    hitNormal: new Vector3(0, 1, 0),
    dragDelta: new Vector3(0.1, 0.25, 0),
    radius: 0.6,
    strength: 0.5,
  });
  assert.ok(grabMoved > 0);
  sculpt.clearMask();

  const triBase = new EditableMesh();
  triBase.vertices.push(new Vector3(-1, 0, 0), new Vector3(1, 0, 0), new Vector3(0, 0, 1.5));
  triBase.faces.push({ vertices: [0, 1, 2] });
  const triSculpt = new SculptMesh(triBase);
  assert.equal(triSculpt.dyntopoSubdivideAtStroke(new Vector3(0, 0, 0.5), 3.0, 0.5), 1);
  assert.equal(triSculpt.faces.length, 4);

  const remeshed = voxelRemeshSurface(EditableMesh.createBox(1.2, 1.2, 1.2), 10, 1);
  assert.ok(remeshed.vertices.length >= 8 && remeshed.faces.length >= 6);

  const sphereTarget = new SphereGeometry(1.0, 12, 10);
  const retopoCage = EditableMesh.createBox(2.4, 2.4, 2.4).subdivide();
  shrinkwrapToTarget(retopoCage, sphereTarget, 0.01, 1);
  const r0 = retopoCage.vertices[0].length();
  assert.ok(Math.abs(r0 - 1.0) < 0.15);
  assert.ok(detectMeshPoles(retopoCage).totalVertices === retopoCage.vertices.length);

  const lat = new LatticeCage3D(new Vector3(-1, -1, -1), new Vector3(1, 1, 1), 2, 2, 2);
  lat.getPoint(1, 1, 1).set(1.5, 1.5, 1.5);
  const lMesh = EditableMesh.createBox(1.5, 1.5, 1.5);
  lat.deformMesh(lMesh);
  assert.ok(lMesh.vertices.some((v) => v.x > 0.85));

  const deformed = applyAnalyticDeformer(sphereTarget.clone(), 'twist', 0.8, 2);
  const delta = new Float32Array(deformed.getAttribute('position').array.length).fill(0.05);
  const morphed = applyBlendShapesGeometry(deformed, [{ deltaPositions: delta, weight: 0.5 }]);
  assert.ok(morphed.getAttribute('normal') !== undefined);

  sphereTarget.dispose(); deformed.dispose(); morphed.dispose();
});

test('UV Unwrapping, Seam Finder, Shelf Packing, UDIM, Transfer & 3D High-to-Low Raycast Baker perform end-to-end', () => {
  const highPoly = EditableMesh.createBox(1.4, 1.4, 1.4).bevelAllEdges(0.14).subdivideCatmullClark(1).toBufferGeometry({ flatShaded: false, computeTangents: true });
  const lowPolyRaw = EditableMesh.createBox(1.4, 1.4, 1.4).toBufferGeometry({ flatShaded: true });

  const seams = suggestAutomaticSeamEdges(lowPolyRaw, 42);
  assert.ok(seams.length >= 12);

  const tUv0 = performance.now();
  const unwrapped = unwrapMeshConformalAndPack(lowPolyRaw, { angleThresholdDeg: 40, allowRotation: true, textureSize: 128 });
  const unwrapMs = performance.now() - tUv0;
  assert.ok(unwrapped.islands.length >= 6);
  assert.ok(unwrapped.metrics.coverageAreaRatio > 0.25 && unwrapped.metrics.overlapRatio < 0.05);

  const lowPolyPacked = new BufferGeometry();
  lowPolyPacked.setAttribute('position', new BufferAttribute(unwrapped.positions, 3));
  lowPolyPacked.setAttribute('normal', new BufferAttribute(unwrapped.normals, 3));
  lowPolyPacked.setAttribute('uv', new BufferAttribute(unwrapped.uvs, 2));
  lowPolyPacked.setIndex(unwrapped.indices);
  lowPolyPacked.computeTangents();

  const transferred = transferUvsByNearestSurface(lowPolyPacked, lowPolyRaw);
  assert.equal(transferred.length, lowPolyRaw.getAttribute('position').count * 2);

  const udimMulti = unwrapMeshConformalAndPack(lowPolyRaw, { angleThresholdDeg: 40, multiTileUdim: true, texelsPerMeter: 80, textureSize: 64 });
  const udimCounts = classifyUdimTiles(udimMulti.uvs);
  assert.ok(udimCounts.size >= 1);

  const tBake0 = performance.now();
  const bakeRes = bakeHighToLowMaps(highPoly, lowPolyPacked, {
    size: 48,
    supersample: 2,
    paddingPixels: 4,
    aoRays: 4,
  });
  const bakeMs = performance.now() - tBake0;

  assert.ok(bakeRes.maps.tangentNormal && bakeRes.maps.objectNormal && bakeRes.maps.ao && bakeRes.maps.bentNormal);
  assert.ok(bakeRes.maps.position && bakeRes.maps.height && bakeRes.maps.curvature && bakeRes.maps.thickness && bakeRes.maps.idMap);
  assert.ok(bakeRes.diagnostics.coveredTexels > 200 && bakeRes.diagnostics.rayHitCount > 0);

  const batch = bakeBatchHighToLowMaps([{ id: 'crate_lod', highPoly, lowPoly: lowPolyPacked, options: { size: 32, aoRays: 2 } }]);
  assert.ok(batch.get('crate_lod')?.maps.tangentNormal !== undefined);

  batch.get('crate_lod')?.dispose();
  bakeRes.dispose();
  highPoly.dispose();
  lowPolyRaw.dispose();
  lowPolyPacked.dispose();
  console.log(`FORGE_BENCHMARK Unwrap(${unwrapMs.toFixed(2)}ms) Bake48_2xSSAA_AO(${bakeMs.toFixed(2)}ms Hits=${bakeRes.diagnostics.rayHitCount})`);
});

test('All Forge Generators, ModelAssembly, AI Pipeline, PLY/FBX Interchange & ModelingWorkspaceSession validate cleanly', () => {
  const geos = [
    createThreadedScrewGeometry(),
    createRivetedSeamStripGeometry(),
    createSpurGearGeometry(),
    createSpringCoilGeometry(),
    createPerforatedGrilleGeometry(),
    createPipeRunWithFlangesGeometry([new Vector3(0, 0, 0), new Vector3(1, 0, 0), new Vector3(1, 1, 0)]),
    createHingeAssemblyGeometry(),
    createCableCatenaryGeometry(new Vector3(0, 2, 0), new Vector3(3, 2, 0)),
    createElectricalControlPanelGeometry(),
    createIndustrialValveUnitGeometry(),
    createFirearmAttachmentPodGeometry(),
    createDetailedDoorFrameAssemblyGeometry(),
    createModernChairGeometry(),
    createSciFiBulkheadModuleGeometry(),
    createCharacterBaseMannequinGeometry(),
    createSculptedCreatureShellGeometry(),
    createProceduralTreeAssemblyGeometry(3),
  ];
  for (const g of geos) {
    const rep = analyzeGeometryQuality(g);
    assert.equal(rep.nonFiniteVertices, 0);
    assert.equal(rep.outOfRangeIndices, 0);
    assert.ok(rep.triangleCount > 8);
    g.dispose();
  }

  const anime = createStylizedAnimeHeadAndHairGeometry();
  assert.ok(anime.headGeometry.getAttribute('position').count > 20);
  assert.ok(anime.hairGeometry.index.length > 24);
  anime.headGeometry.dispose(); anime.hairGeometry.dispose(); anime.eyeGeometry.dispose();

  assert.equal(evaluateMicrodetailBudget(1.5, 8000).representation, 'actual_geometry');
  assert.equal(evaluateMicrodetailBudget(60, 500).representation, 'decal_shader');

  const assembly = new ModelAssembly();
  assembly.addSocket('s1', new Vector3(0, 1, 0));
  assembly.addPart({ id: 'base', geometry: createSpurGearGeometry() });
  assembly.addPart({ id: 'opt_a', geometry: createFirearmAttachmentPodGeometry(), socketName: 's1', variantGroup: 'optic', variantKey: 'ir' });
  assembly.setVariant('optic', 'ir');
  const merged = assembly.buildMergedGeometry();
  assert.ok(merged.getAttribute('position').count > 24);
  merged.dispose();
  assembly.dispose();

  const pipeOut = runAssetForgePipeline({
    preset: 'electrical_panel',
    lodRatios: [1.0, 0.5, 0.25],
    quantize: true,
    metadataTag: 'substation_panel',
  });
  assert.equal(pipeOut.highPolyGeometry.metadata.forgeTag, 'substation_panel');
  assert.equal(pipeOut.lodLevels.length, 3);
  assert.ok(pipeOut.quantizedBytes < pipeOut.rawBytes);
  pipeOut.dispose();

  // PLY ASCII + Binary LE roundtrip
  const gear = createSpurGearGeometry(0.4, 12, 0.08);
  const plyAscii = exportMeshWithDiagnostics(gear, 'ply_ascii');
  const parsedAscii = parsePly(plyAscii.payload);
  assert.equal(parsedAscii.diagnostics.format, 'ply_ascii');
  assert.equal(parsedAscii.diagnostics.triangleCount, plyAscii.diagnostics.triangleCount);

  const plyBin = exportPlyBinary(gear);
  const parsedBin = parsePly(plyBin.data);
  assert.equal(parsedBin.diagnostics.format, 'ply_binary_le');
  assert.equal(parsedBin.diagnostics.triangleCount, plyBin.diagnostics.triangleCount);

  // ASCII FBX parsing & binary FBX guard
  const sampleFbx = `Objects:  {\nGeometry: 1, "Geometry::Box", "Mesh" {\nVertices: *12 {\na: 0,0,0,100,0,0,100,100,0,0,100,0\n}\nPolygonVertexIndex: *4 {\na: 0,1,2,-4\n}\n}\n}`;
  const fbxRes = parseFbxAscii(sampleFbx, 0.01);
  assert.equal(fbxRes.diagnostics.format, 'fbx_ascii');
  assert.equal(fbxRes.diagnostics.triangleCount, 2);
  assert.throws(() => parseFbxAscii('Kaydara FBX Binary  \0\0'), /Binary FBX/);

  // ModelingWorkspaceSession undo/redo edit workflow
  const ws = new ModelingWorkspaceSession();
  const hist = new EditorHistory();
  const editTarget = EditableMesh.createBox(1, 1, 1);
  ws.setInteractionMode('edit');
  ws.selectFaces([0]);
  ws.executeEdit(hist, editTarget, 'Bevel', () => editTarget.bevelAllEdges(0.1));
  assert.ok(editTarget.faces.length > 6);
  hist.undo();
  assert.equal(editTarget.faces.length, 6);
  hist.redo();
  assert.ok(editTarget.faces.length > 6);
  assert.equal(ws.getMeshTelemetry(editTarget).selectedCount, 1);

  assert.ok(FORGE_API_REGISTRY.some((c) => c.id === 'forge-uv-and-baking'));
  assert.ok(AETHER_KNOWLEDGE_ENTRIES.some((e) => e.id === 'project-forge-modeling-ecosystem'));
  gear.dispose(); parsedAscii.mesh.geometry.dispose(); parsedBin.mesh.geometry.dispose(); fbxRes.mesh.geometry.dispose();
});
