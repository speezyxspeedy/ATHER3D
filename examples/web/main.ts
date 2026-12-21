import {
  AmbientLight,
  attachSceneNode,
  BoxGeometry,
  Color,
  DataTexture,
  DirectionalLight,
  Engine,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  PerspectiveCamera,
  PointLight,
  SpotLight,
  Scene,
  SceneNodeComponent,
  Vector3,
  OrbitControls,
} from '@aether3d/engine';
import type { ECSSystem } from '@aether3d/engine';

const canvas = document.querySelector<HTMLCanvasElement>('#viewport');
const status = document.querySelector<HTMLElement>('#status');
if (!canvas || !status) throw new Error('Example page is missing its canvas or status element.');

const useWebGPU = new URLSearchParams(location.search).get('renderer') === 'webgpu';
const engine = new Engine({ renderer: useWebGPU ? 'webgpu' : 'auto', antialias: !useWebGPU });
const scene = new Scene();
scene.backgroundColor = 0x0a0e14;

scene.add(new AmbientLight(0xb9d7ff, 0.12));
if (!useWebGPU) scene.add(new HemisphereLight(0xb9d7ff, 0x293345, 0.35));
const keyLight = new DirectionalLight(0xffdfb5, 0.85);
keyLight.position.set(4, 5, 4);
keyLight.lookAt(new Vector3());
if (!useWebGPU) {
  keyLight.castShadow = true;
  keyLight.setShadow({ resolution: 512, size: 12, cascades: 4, bias: 0.0015 });
}
scene.add(keyLight);
const rimLight = new DirectionalLight(0x719bff, 0.22);
rimLight.position.set(-4, 3, -2);
rimLight.lookAt(new Vector3());
scene.add(rimLight);
if (!useWebGPU) {
  const fillLight = new PointLight(0x64b9ff, 8, 8);
  fillLight.position.set(-2.2, 1.4, 2.4);
  scene.add(fillLight);
  const spotLight = new SpotLight(0xff9b58, 18, 12, Math.PI / 5, 0.35);
  spotLight.position.set(1.5, 4, 3);
  spotLight.lookAt(new Vector3());
  scene.add(spotLight);
}

const checkerPixels = new Uint8Array(4 * 4 * 4);
for (let y = 0; y < 4; y++) {
  for (let x = 0; x < 4; x++) {
    const color = (x + y) % 2 === 0 ? [240, 150, 70] : [45, 185, 165];
    checkerPixels.set([...color, 255], (y * 4 + x) * 4);
  }
}
const checkerTexture = new DataTexture(4, 4, checkerPixels, {
  colorSpace: 'srgb',
  wrapS: 'repeat',
  wrapT: 'repeat',
  generateMipmaps: !useWebGPU,
});
const normalPixels = new Uint8Array(4 * 4 * 4);
for (let y = 0; y < 4; y++) {
  for (let x = 0; x < 4; x++) {
    normalPixels.set([
      x % 2 === 0 ? 150 : 106,
      y % 2 === 0 ? 150 : 106,
      248,
      255,
    ], (y * 4 + x) * 4);
  }
}
const normalTexture = new DataTexture(4, 4, normalPixels, {
  colorSpace: 'linear',
  wrapS: 'repeat',
  wrapT: 'repeat',
});

const artifact = new Mesh(
  new BoxGeometry(1.45, 1.45, 1.45),
  new MeshStandardMaterial({
    color: Color.hex('#ffffff'),
    map: checkerTexture,
    normalMap: normalTexture,
    normalScale: [0.65, 0.65],
    roughness: 0.34,
    metalness: 0.12,
  }),
);
artifact.castShadow = true;
artifact.receiveShadow = true;
scene.add(artifact);

const glass = new Mesh(
  new SphereGeometry(0.58, 24, 16),
  new MeshStandardMaterial({
    color: 0x55caff,
    alphaMode: 'blend',
    opacity: 0.32,
    roughness: 0.16,
    metalness: 0.04,
    side: 'double',
  }),
);
glass.position.set(1.35, -0.5, 0.25);
glass.receiveShadow = true;
scene.add(glass);

const floor = new Mesh(
  new BoxGeometry(12, 0.12, 12),
  useWebGPU
    ? new MeshLambertMaterial({ color: 0x18202d })
    : new MeshStandardMaterial({ color: 0x18202d, roughness: 0.92 }),
);
floor.position.y = -1.35;
floor.castShadow = true;
floor.receiveShadow = true;
scene.add(floor);

const camera = new PerspectiveCamera(45, 1, 0.1, 100);
camera.position.set(3.2, 2.4, 4.5);
camera.lookAt(new Vector3(0, 0, 0));
scene.add(camera);
scene.activeCamera = camera;
const controls = new OrbitControls(camera, canvas, { minDistance: 2, maxDistance: 12 });

engine.setScene(scene);
const entity = engine.world.createEntity();
attachSceneNode(engine.world, entity, artifact);

class RotationSpeed {
  constructor(readonly radiansPerSecond: number) {}
}
engine.world.setComponent(entity, RotationSpeed, new RotationSpeed(0.55));
const spinSystem: ECSSystem = {
  id: 'example-spin',
  update(world, deltaSeconds) {
    controls.update();
    for (const entityId of world.query(RotationSpeed, SceneNodeComponent)) {
      const speed = world.getComponent(entityId, RotationSpeed);
      const node = world.getComponent(entityId, SceneNodeComponent)?.node;
      if (!speed || !node) continue;
      node.rotation.setFromAxisAngle(new Vector3(0, 1, 0), speed.radiansPerSecond * deltaSeconds)
        .multiply(node.rotation);
    }
  },
};
engine.systems.add(spinSystem);

function resize(): void {
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  engine.resize(Math.round(window.innerWidth * pixelRatio), Math.round(window.innerHeight * pixelRatio));
}

try {
  await engine.initialize(canvas);
  resize();
  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('pagehide', () => {
    controls.dispose();
    checkerTexture.dispose();
    normalTexture.dispose();
    engine.dispose();
  }, { once: true });
  engine.start();
  status.textContent = useWebGPU
    ? 'WebGPU ready · Lambert shading, directional lights, byte base-color textures · drag to orbit.'
    : 'WebGL2 ready · normal maps, alpha blending, multi-light, 4-cascade shadows · drag to orbit.';
} catch (error) {
  status.textContent = error instanceof Error ? error.message : String(error);
  status.classList.add('error');
  throw error;
}
