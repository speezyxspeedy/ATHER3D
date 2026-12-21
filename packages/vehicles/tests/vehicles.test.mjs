import test from 'node:test';
import assert from 'node:assert/strict';
import { validateMeshGeometry } from '@aether3d/geometry';
import {
  VEHICLE_CATALOG,
  DEFAULT_CUSTOMIZATION,
  computeEffectiveVehicleSpec,
  createSculptedCarBodyGeometry,
  createSculptedCabinGeometry,
  createBezierHoodPanelGeometry,
  createBezierRoofPanelGeometry,
  createBrakeCaliperGeometry,
  createTireTreadPbrSet,
  createCarbonFiberPbrSet,
  buildDetailedVehicle,
  applyVehicleStateToRig,
  evaluateVehicleRigQuality,
  VehicleDynamics,
  VehicleCameraController,
  getWeatherAndSkyConfig,
} from '../dist/index.js';

const EXPECTED_CLASSES = [
  'sports',
  'supercar',
  'hypercar',
  'sedan',
  'suv',
  'truck',
  'muscle',
  'hatchback',
  'classic',
  'offroad',
  'race',
];

test('VEHICLE_CATALOG provides all 11 calibrated vehicle classes and upgrade tuning', () => {
  const keys = Object.keys(VEHICLE_CATALOG);
  assert.equal(keys.length, 11);
  for (const id of EXPECTED_CLASSES) {
    assert.ok(VEHICLE_CATALOG[id], `Missing vehicle class ${id}`);
  }

  const base = VEHICLE_CATALOG.sports;
  const upgraded = computeEffectiveVehicleSpec({
    ...DEFAULT_CUSTOMIZATION,
    engineStage: 3,
    suspensionStage: 2,
    brakeStage: 3,
    tireCompound: 'slick',
  });
  assert.ok(upgraded.torqueCurve[2].torqueNm > base.torqueCurve[2].torqueNm);
  assert.ok(upgraded.springStiffness > base.springStiffness);
  assert.ok(upgraded.maxBrakeForceN > base.maxBrakeForceN);
  assert.ok(upgraded.baseTireGrip > base.baseTireGrip);
});

test('VehicleDynamics accelerates, shifts gears, responds to surface grip, and records damage', () => {
  const dyn = new VehicleDynamics(VEHICLE_CATALOG.sports);
  for (let i = 0; i < 240; i++) {
    dyn.step(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false }, 'asphalt');
  }
  assert.ok(dyn.state.speedMs > 18, `Expected speed > 18 m/s, got ${dyn.state.speedMs}`);
  assert.ok(dyn.state.gear >= 2, `Expected automatic upshift, got gear ${dyn.state.gear}`);

  const asphaltSpeed = dyn.state.speedMs;
  const snowDyn = new VehicleDynamics(VEHICLE_CATALOG.sports);
  for (let i = 0; i < 240; i++) {
    snowDyn.step(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false }, 'snow');
  }
  assert.ok(snowDyn.state.speedMs <= asphaltSpeed);

  dyn.applyCollisionImpulse(-1, 0, 22);
  assert.ok(dyn.state.damage.bodyHealth < 1);
  assert.ok(dyn.state.damage.engineHealth < 1);
});

test('VehicleCameraController cycles all 7 camera modes and Weather config adjusts grip', () => {
  const cam = new VehicleCameraController();
  const seen = new Set([cam.mode]);
  for (let i = 0; i < 7; i++) seen.add(cam.cycleMode());
  assert.equal(seen.size, 7);

  const rain = getWeatherAndSkyConfig('night', 'thunderstorm');
  assert.equal(rain.roadSurface, 'wet_asphalt');
  assert.equal(rain.headlightsRecommended, true);
  assert.ok(rain.precipitationRate > 300);
});

test('Sculpted body, cabin, Bezier hood/roof panels, and beveled calipers pass validation across all 11 classes', () => {
  for (const spec of Object.values(VEHICLE_CATALOG)) {
    const body = createSculptedCarBodyGeometry(
      spec.id,
      spec.lengthM,
      spec.widthM,
      spec.heightM,
      spec.wheelbaseM,
      spec.wheelRadiusM,
    );
    const cabin = createSculptedCabinGeometry(spec.id, spec.lengthM, spec.widthM, spec.heightM);
    const hood = createBezierHoodPanelGeometry(spec.id, spec.lengthM, spec.widthM, spec.heightM);
    const roof = createBezierRoofPanelGeometry(spec.id, spec.lengthM, spec.widthM);
    const caliper = createBrakeCaliperGeometry(spec.wheelRadiusM);

    for (const [label, geo] of [
      ['body', body],
      ['cabin', cabin],
      ['hood', hood],
      ['roof', roof],
      ['caliper', caliper],
    ]) {
      const report = validateMeshGeometry(geo);
      assert.equal(report.valid, true, `Invalid ${label} geometry for ${spec.id}: ${report.issues.join(', ')}`);
      assert.ok(report.hasUVs, `Missing UVs on ${label} for ${spec.id}`);
      geo.dispose();
    }
  }
});

test('evaluateVehicleRigQuality and hinged articulation work across all 11 vehicle classes', () => {
  for (const spec of Object.values(VEHICLE_CATALOG)) {
    const customization = { ...DEFAULT_CUSTOMIZATION, vehicleId: spec.id, paintHex: spec.defaultColorHex };
    const rig = buildDetailedVehicle(spec, customization, true);
    const q = evaluateVehicleRigQuality(rig, spec);
    assert.equal(q.passed, true, `Vehicle quality failed for ${spec.id}: ${q.issues.join(', ')}`);
    assert.equal(q.hasValidScale, true);
    assert.equal(q.hasValidUVs, true);
    assert.equal(q.hasArticulatedPanels, true);
    assert.equal(q.lodVerified, true);
    assert.ok(q.meshCount >= 28);
    assert.ok(q.totalTriangles > 600);

    const dyn = new VehicleDynamics(spec);
    applyVehicleStateToRig(
      rig,
      spec,
      dyn.state,
      { throttle: 0.4, brake: 0, steer: 0.25, handbrake: false, nitro: false },
      1.2,
      {
        headlightsOn: true,
        wipersOn: true,
        leftIndicator: false,
        rightIndicator: false,
        articulation: { doorOpenL: 0.8, doorOpenR: 0.5, hoodOpen: 1.0, trunkOpen: 0.6 },
      },
    );
    assert.ok(Math.abs(rig.leftDoorPivot.rotation.y - Math.sin(0.8 * 1.05 * 0.5)) < 1e-4);
    assert.ok(rig.leftDoorPivot.rotation.y > 0.35);
    assert.ok(Math.abs(rig.rightDoorPivot.rotation.y - Math.sin(-0.5 * 1.05 * 0.5)) < 1e-4);
    assert.ok(rig.rightDoorPivot.rotation.y < -0.2);
    assert.ok(Math.abs(rig.hoodPivot.rotation.x - Math.sin(-0.78 * 0.5)) < 1e-4);
    assert.ok(rig.hoodPivot.rotation.x < -0.3);
    assert.ok(Math.abs(rig.trunkPivot.rotation.x - Math.sin(0.6 * 0.92 * 0.5)) < 1e-4);
    assert.ok(rig.trunkPivot.rotation.x > 0.2);
    rig.dispose();
  }
});

test('createTireTreadPbrSet and createCarbonFiberPbrSet produce textured PBR maps', () => {
  const tire = createTireTreadPbrSet(32);
  const carbon = createCarbonFiberPbrSet(32);
  assert.equal(tire.albedo.width, 32);
  assert.equal(tire.normal.height, 32);
  assert.equal(carbon.roughness.width, 32);
  tire.dispose();
  carbon.dispose();
});
