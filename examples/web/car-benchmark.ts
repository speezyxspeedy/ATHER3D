import {
  AmbientLight,
  BoxGeometry,
  DirectionalLight,
  Engine,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
} from '@aether3d/engine';
import {
  DEFAULT_CUSTOMIZATION,
  buildDetailedVehicle,
  buildRichEnvironment,
  computeEffectiveVehicleSpec,
  createAsphaltPbrSet,
  createTerrainGrassPbrSet,
  getWeatherAndSkyConfig,
  type TimeOfDayMode,
} from '@aether3d/vehicles';

type BenchCam = 'hero' | 'front' | 'rear' | 'side' | 'wheel';

const canvas = document.querySelector<HTMLCanvasElement>('#viewport')!;
const statsEl = document.querySelector<HTMLElement>('#stats')!;

const engine = new Engine({ renderer: 'webgl2', antialias: true });
await engine.initialize(canvas);

const scene = new Scene();
scene.backgroundColor = 0x7aa6d6;

const camera = new PerspectiveCamera(46, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 300);
scene.activeCamera = camera;

const ambient = new AmbientLight(0xdceeff, 0.42);
const hemi = new HemisphereLight(0x9ac8ff, 0x3b4836, 0.65);
const sun = new DirectionalLight(0xfff3dc, 1.85);
sun.position.set(16, 24, 14);
sun.lookAt(new Vector3(0, 0, 0));
sun.castShadow = true;
sun.setShadow({ resolution: 2048, size: 45, cascades: 4, bias: 0.0012 });
scene.add(ambient, hemi, sun);

// Tiled PBR Ground & Asphalt Road
const grassPbr = createTerrainGrassPbrSet(256);
const groundGeo = new PlaneGeometry(180, 180, 16, 16);
const gUv = groundGeo.getAttribute('uv');
if (gUv) {
  for (let i = 0; i < gUv.array.length; i++) gUv.array[i] = (gUv.array[i] ?? 0) * 18;
}
const ground = new Mesh(
  groundGeo,
  new MeshStandardMaterial({
    color: 0xffffff,
    map: grassPbr.albedo,
    normalMap: grassPbr.normal,
    metallicRoughnessMap: grassPbr.roughness,
    roughness: 0.9,
  }),
);
ground.rotation.setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
ground.receiveShadow = true;
scene.add(ground);

const asphaltPbr = createAsphaltPbrSet(256);
const road = new Mesh(
  new BoxGeometry(12, 0.12, 70),
  new MeshStandardMaterial({
    color: 0xffffff,
    map: asphaltPbr.albedo,
    normalMap: asphaltPbr.normal,
    metallicRoughnessMap: asphaltPbr.roughness,
    roughness: 0.72,
    metalness: 0.08,
  }),
);
road.position.set(0, 0.02, 0);
road.receiveShadow = true;
scene.add(road);

// Hero Sports Car
const spec = computeEffectiveVehicleSpec({
  ...DEFAULT_CUSTOMIZATION,
  vehicleId: 'sports',
  paintHex: 0xd92638,
  paintFinish: 'metallic',
  spoilerTier: 2,
});
const car = buildDetailedVehicle(spec, { ...DEFAULT_CUSTOMIZATION, vehicleId: 'sports', paintHex: 0xd92638, spoilerTier: 2 }, true);
car.root.position.set(0, 0.08, 0);
scene.add(car.root);

// Surrounding rich architectural & tree environment
const benchWaypoints = [
  new Vector3(0, 0, -35),
  new Vector3(0, 0, 0),
  new Vector3(0, 0, 35),
];
const envHandle = buildRichEnvironment(scene, benchWaypoints, 6.2);

let camMode: BenchCam = 'hero';
function updateCamera(): void {
  if (camMode === 'hero') {
    camera.position.set(4.1, 1.85, 4.6);
    camera.lookAt(new Vector3(0, 0.72, 0));
  } else if (camMode === 'front') {
    camera.position.set(0, 1.25, 5.2);
    camera.lookAt(new Vector3(0, 0.72, 0));
  } else if (camMode === 'rear') {
    camera.position.set(0, 1.35, -5.2);
    camera.lookAt(new Vector3(0, 0.72, 0));
  } else if (camMode === 'side') {
    camera.position.set(5.4, 1.2, 0);
    camera.lookAt(new Vector3(0, 0.72, 0));
  } else {
    camera.position.set(2.1, 0.58, 1.55);
    camera.lookAt(new Vector3(0.84, 0.36, 1.33));
  }
}
updateCamera();

document.getElementById('cam-btns')!.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-cam]');
  if (!btn?.dataset.cam) return;
  camMode = btn.dataset.cam as BenchCam;
  document.querySelectorAll('#cam-btns button').forEach((b) => b.classList.toggle('active', b === btn));
  updateCamera();
});

document.getElementById('time-btns')!.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-time]');
  if (!btn?.dataset.time) return;
  const t = btn.dataset.time as TimeOfDayMode;
  const cfg = getWeatherAndSkyConfig(t, 'clear');
  scene.backgroundColor = cfg.skyHex;
  ambient.color.setHex(cfg.ambientHex);
  ambient.intensity = cfg.ambientIntensity;
  sun.color.setHex(cfg.sunHex);
  sun.intensity = cfg.sunIntensity;
  sun.position.set(cfg.sunPosition[0], cfg.sunPosition[1], cfg.sunPosition[2]);
  sun.lookAt(new Vector3(0, 0, 0));
  envHandle.updateSkyColor(cfg.skyHex, t === 'night');
  if (car.headlightBeam) car.headlightBeam.intensity = t === 'night' ? 24 : 8;
  document.querySelectorAll('#time-btns button').forEach((b) => b.classList.toggle('active', b === btn));
});

function resize(): void {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  canvas.width = w;
  canvas.height = h;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

let frames = 0;
let accum = 0;
engine.systems.add({
  id: 'bench-loop',
  update(_w, dt) {
    frames++;
    accum += dt;
    if (accum >= 0.5) {
      const fps = Math.round(frames / accum);
      statsEl.textContent = `FPS ${fps} | Cam: ${camMode.toUpperCase()} | WebGL2 IBL + Clearcoat + 4-Cascade Shadows`;
      frames = 0;
      accum = 0;
    }
  },
});

engine.setScene(scene);
engine.setCamera(camera);
engine.start();
