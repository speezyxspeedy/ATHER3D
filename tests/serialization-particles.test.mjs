import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry } from '../packages/geometry/dist/index.js';
import {
  AmbientLight,
  DirectionalLight,
  PointLight,
  SpotLight,
} from '../packages/lighting/dist/index.js';
import { MeshPhysicalMaterial, MeshStandardMaterial, MeshToonMaterial } from '../packages/materials/dist/index.js';
import { Group, Mesh, PerspectiveCamera, Scene } from '../packages/scene/dist/index.js';
import {
  SCENE_SCHEMA_VERSION,
  deserializeScene,
  migrateScenePayload,
  serializeScene,
} from '../packages/serialization/dist/index.js';
import { ParticleEmitter, ParticleSystem } from '../packages/particles/dist/index.js';

test('serializeScene and deserializeScene roundtrip a nontrivial hierarchy, cameras, lights, and PBR materials', () => {
  const scene = new Scene();
  scene.name = 'MainScene';
  scene.backgroundColor = 0x1a2b3c;

  const camera = new PerspectiveCamera(70, 16 / 9, 0.2, 500);
  camera.name = 'MainCamera';
  camera.position.set(1, 2, 3);
  scene.activeCamera = camera;
  scene.add(camera);

  const group = new Group();
  group.name = 'Props';
  group.position.set(4, 0, -2);
  scene.add(group);

  const boxGeo = new BoxGeometry(2, 2, 2);
  const pbrMat = new MeshStandardMaterial({
    color: 0xff8844,
    roughness: 0.25,
    metalness: 0.75,
    alphaMode: 'mask',
    alphaTest: 0.4,
    side: 'double',
  });
  const mesh = new Mesh(boxGeo, pbrMat);
  mesh.name = 'Crate';
  mesh.castShadow = true;
  mesh.layers = 3;
  group.add(mesh);

  const ambient = new AmbientLight(0xffffff, 0.3);
  const sun = new DirectionalLight(0xffeecc, 1.2);
  sun.castShadow = true;
  const point = new PointLight(0x44aaff, 5, 12);
  const spot = new SpotLight(0xff44aa, 8, 15, Math.PI / 5, 0.25);
  scene.add(ambient, sun, point, spot);

  const payload = serializeScene(scene);
  assert.equal(payload.version, SCENE_SCHEMA_VERSION);
  assert.equal(payload.geometries.length, 1);
  assert.equal(payload.materials.length, 1);

  const json = JSON.stringify(payload);
  const reloaded = deserializeScene(json);

  assert.equal(reloaded.name, 'MainScene');
  assert.equal(reloaded.backgroundColor, 0x1a2b3c);
  assert.ok(reloaded.activeCamera instanceof PerspectiveCamera);
  assert.equal(reloaded.activeCamera.fov, 70);
  assert.equal(reloaded.activeCamera.position.x, 1);

  const reloadedGroup = reloaded.children.find((n) => n.name === 'Props');
  assert.ok(reloadedGroup instanceof Group);
  assert.equal(reloadedGroup.position.x, 4);

  const reloadedMesh = reloadedGroup.children[0];
  assert.ok(reloadedMesh instanceof Mesh);
  assert.equal(reloadedMesh.name, 'Crate');
  assert.equal(reloadedMesh.castShadow, true);
  assert.equal(reloadedMesh.layers, 3);
  assert.ok(reloadedMesh.material instanceof MeshStandardMaterial);
  assert.equal(reloadedMesh.material.roughness, 0.25);
  assert.equal(reloadedMesh.material.metalness, 0.75);
  assert.equal(reloadedMesh.material.alphaMode, 'mask');
  assert.equal(reloadedMesh.material.side, 'double');

  // Roundtrip MeshPhysicalMaterial, MeshToonMaterial, and scene exponential fog
  scene.fogColor = 0x223344;
  scene.fogDensity = 0.015;
  const phys = new Mesh(
    boxGeo,
    new MeshPhysicalMaterial({
      color: 0xccddff,
      roughness: 0.2,
      metalness: 0.8,
      clearcoat: 0.85,
      sheen: 0.4,
      anisotropy: 0.5,
      iridescence: 0.3,
      emissive: 0x112233,
      emissiveIntensity: 2,
    }),
  );
  phys.name = 'PhysBox';
  const toon = new Mesh(boxGeo, new MeshToonMaterial({ color: 0xffaa00, bands: 4, rimStrength: 0.7 }));
  toon.name = 'ToonBox';
  scene.add(phys, toon);

  const physReloaded = deserializeScene(JSON.stringify(serializeScene(scene)));
  assert.equal(physReloaded.fogColor, 0x223344);
  assert.equal(physReloaded.fogDensity, 0.015);
  const reloadedPhys = physReloaded.children.find((c) => c.name === 'PhysBox');
  assert.ok(reloadedPhys instanceof Mesh && reloadedPhys.material instanceof MeshPhysicalMaterial);
  assert.equal(reloadedPhys.material.clearcoat, 0.85);
  assert.equal(reloadedPhys.material.anisotropy, 0.5);
  assert.equal(reloadedPhys.material.iridescence, 0.3);
  const reloadedToon = physReloaded.children.find((c) => c.name === 'ToonBox');
  assert.ok(reloadedToon instanceof Mesh && reloadedToon.material instanceof MeshToonMaterial);
  assert.equal(reloadedToon.material.bands, 4);

  assert.throws(
    () => migrateScenePayload({ version: SCENE_SCHEMA_VERSION + 1, root: {} }),
    /Unsupported scene schema version/,
  );
});

test('ParticleEmitter and ParticleSystem simulate deterministically, update geometry, and dispose cleanly', () => {
  const emitter = new ParticleEmitter({
    maxParticles: 16,
    emissionRate: 0,
    lifetime: [0.5, 0.5],
    speed: [2, 2],
    shape: 'point',
    gravity: [0, 0, 0],
    drag: 0,
    startSize: 0.4,
    endSize: 0.4,
    seed: 99,
  });

  const system = new ParticleSystem();
  system.add(emitter);
  assert.equal(system.count, 1);

  const spawned = emitter.burst(4);
  assert.equal(spawned, 4);
  assert.equal(emitter.activeCount, 4);

  const initialVersion = emitter.geometry.version;
  system.update(0.25);
  assert.equal(emitter.activeCount, 4);
  assert.ok(emitter.geometry.version > initialVersion);

  // After lifetime (0.5s total), particles expire
  system.update(0.3);
  assert.equal(emitter.activeCount, 0);

  system.dispose();
  assert.equal(emitter.geometry.disposed, true);
  assert.equal(emitter.material.disposed, true);
});
