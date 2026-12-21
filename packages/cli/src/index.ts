import fs from 'node:fs';
import path from 'node:path';

export type ProjectTemplateId = 'empty' | 'basic-3d' | 'physics-game' | 'fps-arena' | 'automotive-showcase';

export interface ProjectTemplateInfo {
  readonly id: ProjectTemplateId;
  readonly description: string;
}

export interface CreateProjectOptions {
  template?: ProjectTemplateId;
  name?: string;
}

export interface DoctorReport {
  readonly nodeVersion: string;
  readonly nodeSupported: boolean;
  readonly platform: string;
  readonly arch: string;
}

export interface CliIO {
  stdout: (line: string) => void;
  stderr: (line: string) => void;
}

const TEMPLATES: readonly ProjectTemplateInfo[] = [
  { id: 'empty', description: 'Minimal Aether3D TypeScript starter.' },
  { id: 'basic-3d', description: '3D scene with PerspectiveCamera, BoxGeometry, lighting, and OrbitControls.' },
  { id: 'physics-game', description: 'Fixed-step PhysicsWorld starter with InputManager and collision.' },
  { id: 'fps-arena', description: 'AAA HDR Post-Processed First-Person Arena with procedural PBR maps and FirstPersonControls.' },
  { id: 'automotive-showcase', description: 'Studio Hypercar showroom with AetherStudio HDR pipeline, sculpted body panels, and ArcRotateCamera.' },
];

export function listTemplates(): readonly ProjectTemplateInfo[] {
  return TEMPLATES;
}

export function getEngineInfo(): { name: string; version: string; node: string } {
  return {
    name: '@aether3d/cli',
    version: '0.1.0',
    node: process.version,
  };
}

export function runDoctor(): DoctorReport {
  const major = Number(process.versions.node.split('.')[0] ?? '0');
  return {
    nodeVersion: process.version,
    nodeSupported: major >= 22,
    platform: process.platform,
    arch: process.arch,
  };
}

export function createProject(targetDir: string, options: CreateProjectOptions = {}): string[] {
  const template = options.template ?? 'basic-3d';
  if (!TEMPLATES.some((t) => t.id === template)) {
    throw new Error(`Unknown template "${template}". Available: ${TEMPLATES.map((t) => t.id).join(', ')}.`);
  }
  const resolved = path.resolve(targetDir);
  if (fs.existsSync(resolved)) {
    const entries = fs.readdirSync(resolved);
    if (entries.length > 0) {
      throw new Error(`Target directory "${resolved}" already exists and is not empty.`);
    }
  } else {
    fs.mkdirSync(resolved, { recursive: true });
  }

  const projectName = options.name ?? path.basename(resolved);
  const pkgJson = {
    name: projectName,
    version: '0.1.0',
    private: true,
    type: 'module',
    scripts: {
      dev: 'vite --host 127.0.0.1',
      build: 'tsc --noEmit && vite build',
      typecheck: 'tsc --noEmit',
    },
    dependencies: {
      '@aether3d/engine': '^0.1.0',
      ...(template === 'automotive-showcase' ? { '@aether3d/vehicles': '^0.1.0' } : {}),
    },
    devDependencies: {
      typescript: '^5.7.2',
      vite: '^6.0.1',
    },
  };

  const tsconfig = {
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'Bundler',
      strict: true,
      skipLibCheck: true,
    },
    include: ['src'],
  };

  const indexHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${projectName}</title>
  </head>
  <body>
    <canvas id="viewport" width="960" height="540"></canvas>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
`;

  const mainTs = templateSource(template);
  const written: string[] = [];

  const write = (rel: string, content: string): void => {
    const full = path.join(resolved, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
    written.push(full);
  };

  write('package.json', JSON.stringify(pkgJson, null, 2) + '\n');
  write('tsconfig.json', JSON.stringify(tsconfig, null, 2) + '\n');
  write('index.html', indexHtml);
  write('src/main.ts', mainTs);

  return written;
}

export function runCli(
  argv: readonly string[],
  io: CliIO = { stdout: (l) => console.log(l), stderr: (l) => console.error(l) },
): number {
  const [command, ...rest] = argv;
  if (!command || command === '--help' || command === '-h') {
    io.stdout('Usage: aether <create|list-templates|doctor|info>');
    return 0;
  }

  try {
    switch (command) {
      case 'info': {
        const info = getEngineInfo();
        io.stdout(`${info.name} v${info.version} (Node ${info.node})`);
        return 0;
      }
      case 'list-templates': {
        for (const tpl of listTemplates()) {
          io.stdout(`${tpl.id}: ${tpl.description}`);
        }
        return 0;
      }
      case 'doctor': {
        const report = runDoctor();
        io.stdout(`Node: ${report.nodeVersion} (${report.nodeSupported ? 'OK' : 'UNSUPPORTED: >=22 required'})`);
        io.stdout(`Platform: ${report.platform}/${report.arch}`);
        return report.nodeSupported ? 0 : 1;
      }
      case 'create': {
        const target = rest.find((arg) => !arg.startsWith('-'));
        if (!target) {
          io.stderr('Error: missing target directory. Usage: aether create <dir> [--template <id>]');
          return 1;
        }
        const tplIdx = rest.indexOf('--template');
        const template = tplIdx !== -1 ? (rest[tplIdx + 1] as ProjectTemplateId | undefined) : undefined;
        const files = createProject(target, template ? { template } : {});
        io.stdout(`Created Aether3D project (${template ?? 'basic-3d'}) with ${files.length} files.`);
        return 0;
      }
      default:
        io.stderr(`Unknown command "${command}". Run "aether --help" for usage.`);
        return 1;
    }
  } catch (error) {
    io.stderr(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

function templateSource(template: ProjectTemplateId): string {
  if (template === 'empty') {
    return `import { Engine, Scene, PerspectiveCamera } from '@aether3d/engine';

const canvas = document.querySelector<HTMLCanvasElement>('#viewport')!;
const engine = new Engine({ renderer: 'auto' });
await engine.initialize(canvas);

const scene = new Scene();
const camera = new PerspectiveCamera(60, canvas.width / canvas.height, 0.1, 100);
camera.position.set(0, 1, 4);
scene.add(camera);
engine.setScene(scene);
engine.setCamera(camera);
engine.start();
`;
  }
  if (template === 'physics-game') {
    return `import {
  AmbientLight,
  BoxCollider,
  BoxGeometry,
  DirectionalLight,
  Engine,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PhysicsWorld,
  RigidBody,
  Scene,
  SphereCollider,
  SphereGeometry,
  Vector3,
} from '@aether3d/engine';

const canvas = document.querySelector<HTMLCanvasElement>('#viewport')!;
const engine = new Engine({ renderer: 'auto' });
await engine.initialize(canvas);

const scene = new Scene();
scene.add(new AmbientLight(0xffffff, 0.3), new DirectionalLight(0xffffff, 1));
const camera = new PerspectiveCamera(60, canvas.width / canvas.height, 0.1, 100);
camera.position.set(0, 3, 7);

const physics = new PhysicsWorld();
const floorMesh = new Mesh(new BoxGeometry(8, 0.5, 8), new MeshStandardMaterial({ color: 0x334455 }));
floorMesh.position.set(0, -1, 0);
scene.add(floorMesh);
physics.addBody(new RigidBody(floorMesh, new BoxCollider(new Vector3(4, 0.25, 4)), { type: 'static' }));

const ballMesh = new Mesh(new SphereGeometry(0.5, 16, 12), new MeshStandardMaterial({ color: 0xff5533 }));
ballMesh.position.set(0, 3, 0);
scene.add(ballMesh);
physics.addBody(new RigidBody(ballMesh, new SphereCollider(0.5), { type: 'dynamic' }));

engine.systems.add({ id: 'physics', update: (_w, dt) => physics.step(dt) });
engine.setScene(scene);
engine.setCamera(camera);
engine.start();
`;
  }
  if (template === 'fps-arena') {
    return `import {
  AetherStudio,
  FirstPersonControls,
  Mesh,
  MeshPhysicalMaterial,
  PhysicsWorld,
  RigidBody,
  BoxCollider,
  Vector3,
  createChamferedBoxGeometry,
  generatePbrMaterialMaps,
} from '@aether3d/engine';

const canvas = document.querySelector<HTMLCanvasElement>('#viewport')!;
const studio = new AetherStudio({ backgroundColor: 0x0b1320, sunIntensity: 2.3 });
await studio.initialize(canvas);
studio.enablePostProcessing({ hdr: true, ssao: true, bloom: true, fxaa: true, sharpen: 0.2 });

const asphalt = generatePbrMaterialMaps('asphalt', { size: 128, repeat: 4 });
const floorMat = new MeshPhysicalMaterial({
  color: 0xffffff,
  map: asphalt.albedoMap,
  normalMap: asphalt.normalMap,
  metallicRoughnessMap: asphalt.metallicRoughnessMap,
  aoMap: asphalt.aoMap,
  roughness: 0.88,
});
const ground = new Mesh(createChamferedBoxGeometry(36, 0.5, 36, 0.04), floorMat);
ground.position.set(0, -0.25, 0);
ground.receiveShadow = true;
studio.add(ground);

const cover = new Mesh(
  createChamferedBoxGeometry(2.8, 1.35, 0.65, 0.05),
  new MeshPhysicalMaterial({ color: 0x5d6772, roughness: 0.7, clearcoat: 0.1 }),
);
cover.position.set(0, 0.68, -4);
cover.castShadow = true;
cover.receiveShadow = true;
studio.add(cover);

const physics = new PhysicsWorld();
physics.addBody(new RigidBody(ground, new BoxCollider(new Vector3(18, 0.25, 18)), { type: 'static' }));
physics.addBody(new RigidBody(cover, new BoxCollider(new Vector3(1.4, 0.675, 0.325)), { type: 'static' }));

studio.camera.position.set(0, 1.7, 5);
const controls = new FirstPersonControls(studio.camera, canvas, { moveSpeed: 6 });

studio.onUpdate('fps-loop', (dt) => {
  controls.update(dt);
  physics.step(dt);
});
studio.start();
`;
  }
  if (template === 'automotive-showcase') {
    return `import { AetherStudio, ArcRotateCamera, Vector3 } from '@aether3d/engine';
import { VEHICLE_CATALOG, buildDetailedVehicle } from '@aether3d/vehicles';

const canvas = document.querySelector<HTMLCanvasElement>('#viewport')!;
const studio = new AetherStudio({ backgroundColor: 0x0c111b, sunIntensity: 2.4 });
await studio.initialize(canvas);
studio.enablePostProcessing({ hdr: true, ssao: true, bloom: true, exposure: 1.1, fxaa: true });

const { root } = buildDetailedVehicle(VEHICLE_CATALOG.hypercar, {
  vehicleId: 'hypercar',
  paintHex: 0x0ea5e9,
  paintFinish: 'metallic',
  rimStyle: 'mesh_10',
  spoilerTier: 2,
  engineStage: 3,
  suspensionStage: 2,
  brakeStage: 3,
  gearboxStage: 2,
  tireCompound: 'slick',
});
studio.add(root);

const orbit = new ArcRotateCamera(studio.camera, {
  target: new Vector3(0, 0.6, 0),
  alpha: 0.85,
  beta: 1.25,
  radius: 6.2,
});
studio.onUpdate('showroom-orbit', (dt) => {
  orbit.alpha += dt * 0.22;
  orbit.update(dt);
});
studio.start();
`;
  }
  return `import {
  AmbientLight,
  BoxGeometry,
  DirectionalLight,
  Engine,
  Mesh,
  MeshStandardMaterial,
  OrbitControls,
  PerspectiveCamera,
  Scene,
} from '@aether3d/engine';

const canvas = document.querySelector<HTMLCanvasElement>('#viewport')!;
const engine = new Engine({ renderer: 'auto' });
await engine.initialize(canvas);

const scene = new Scene();
scene.add(new AmbientLight(0xffffff, 0.25));
const sun = new DirectionalLight(0xffffff, 1);
sun.position.set(3, 5, 4);
scene.add(sun);

const camera = new PerspectiveCamera(60, canvas.width / canvas.height, 0.1, 100);
camera.position.set(2, 2, 4);
const controls = new OrbitControls(camera, canvas);

const cube = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: 0x44aaff }));
scene.add(cube);

engine.onUpdate((dt) => {
  cube.rotation.y += dt * 0.8;
  controls.update();
});
engine.setScene(scene, camera);
engine.start();
`;
}
