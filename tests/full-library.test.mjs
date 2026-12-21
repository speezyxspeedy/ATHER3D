import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';

const rootDir = path.resolve(import.meta.dirname, '..');
const distDir = path.join(rootDir, 'dist');
const packagesDir = path.join(rootDir, 'packages');

function toCamelCase(name) {
  return name.replace(/-([a-z0-9])/g, (_, ch) => ch.toUpperCase());
}

test('Unified full-library ESM, CJS, browser global & CLI bundles exist with manifest parity', async () => {
  const manifestPath = path.join(distDir, 'manifest.json');
  assert.ok(fs.existsSync(manifestPath), 'Missing dist/manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  assert.equal(manifest.name, 'aether3d');
  assert.equal(manifest.runtimePackageCount, 43);
  assert.equal(manifest.packageCount, 44);

  for (const file of [
    'aether3d.mjs',
    'aether3d.min.mjs',
    'aether3d.cjs',
    'aether3d.global.js',
    'aether3d.global.min.js',
    'aether3d.d.ts',
    'index.d.ts',
    'cli.mjs',
    'cli.cjs',
    'cli.d.ts',
    'bin.mjs',
  ]) {
    assert.ok(fs.existsSync(path.join(distDir, file)), `Missing built full-library file: dist/${file}`);
  }

  const esmLib = await import(`file:///${path.join(distDir, 'aether3d.mjs').replace(/\\/g, '/')}`);
  assert.equal(esmLib.AETHER3D_LIBRARY_VERSION, manifest.version);
  assert.equal(esmLib.AETHER3D_ALL_PACKAGES.length, 44);
  assert.equal(esmLib.AETHER3D_RUNTIME_PACKAGES.length, 43);

  // Verify every single non-CLI package namespace is populated and every top-level runtime symbol is exported
  for (const pkgName of manifest.packages) {
    if (pkgName === 'cli') continue;
    const nsName = toCamelCase(pkgName);
    const nsObj = esmLib[nsName];
    assert.ok(nsObj && typeof nsObj === 'object', `Missing namespace export "${nsName}" on full library`);
    const subMod = await import(
      `file:///${path.join(distDir, 'modules', `${pkgName}.mjs`).replace(/\\/g, '/')}`
    );
    for (const [k, v] of Object.entries(subMod)) {
      if (k === 'default') continue;
      assert.strictEqual(esmLib[k], v, `Top-level and subpath identity mismatch for ${pkgName}.${k}`);
      assert.strictEqual(nsObj[k], v, `Namespace and subpath identity mismatch for ${pkgName}.${k}`);
    }
  }

  // Minified ESM parity
  const minEsmLib = await import(`file:///${path.join(distDir, 'aether3d.min.mjs').replace(/\\/g, '/')}`);
  assert.equal(typeof minEsmLib.Engine, 'function');
  assert.equal(typeof minEsmLib.createToriiGateAssembly, 'function');
  assert.equal(typeof minEsmLib.generateStylizedTerrain, 'function');
});

test('Full library CommonJS bundle, Browser UMD/IIFE global bundle & CLI bundle execute cleanly', async () => {
  const require = createRequire(import.meta.url);
  const cjsLib = require(path.join(distDir, 'aether3d.cjs'));
  assert.equal(typeof cjsLib.Engine, 'function');
  assert.equal(typeof cjsLib.Vector3, 'function');
  assert.equal(typeof cjsLib.VISUAL_STYLE_LIBRARY, 'object');
  assert.equal(typeof cjsLib.WorldGenerator, 'function');
  assert.equal(typeof cjsLib.SculptMesh, 'function');
  assert.equal(typeof cjsLib.booleanUnion, 'function');

  const v = new cjsLib.Vector3(3, 4, 0);
  assert.equal(v.length(), 5);

  // Execute standalone browser IIFE bundle inside isolated VM sandbox without Node globals
  const globalSrc = fs.readFileSync(path.join(distDir, 'aether3d.global.min.js'), 'utf8');
  const sandbox = {
    globalThis: undefined,
    console,
    Math,
    Date,
    Object,
    Array,
    Float32Array,
    Uint8Array,
    Uint16Array,
    Uint32Array,
    Int32Array,
    Map,
    Set,
    WeakMap,
    Promise,
    Error,
    RangeError,
    TypeError,
    performance,
    TextEncoder,
    TextDecoder,
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  vm.runInNewContext(globalSrc, sandbox, { filename: 'aether3d.global.min.js' });

  assert.ok(sandbox.Aether3D, 'Browser IIFE must define global Aether3D object');
  assert.equal(typeof sandbox.Aether3D.Engine, 'function');
  assert.equal(typeof sandbox.Aether3D.createStylizedNatureLayer, 'function');
  assert.equal(typeof sandbox.Aether3D.createToriiGateAssembly, 'function');
  assert.equal(typeof sandbox.Aether3D.evaluateWorldComposition, 'function');
  const bVec = new sandbox.Aether3D.Vector3(1, 2, 2);
  assert.equal(bVec.length(), 3);

  const cliMod = await import(`file:///${path.join(distDir, 'cli.mjs').replace(/\\/g, '/')}`);
  assert.equal(typeof cliMod.runCli, 'function');
  assert.equal(typeof cliMod.listTemplates, 'function');
  assert.ok(cliMod.listTemplates().length >= 5);
});

test('Full library supports end-to-end multi-domain workflows from single unified import with zero Node dependencies', async () => {
  const aether = await import(`file:///${path.join(distDir, 'aether3d.mjs').replace(/\\/g, '/')}`);
  const bundleCode = fs.readFileSync(path.join(distDir, 'aether3d.mjs'), 'utf8');
  assert.ok(!bundleCode.includes('node:fs') && !bundleCode.includes('node:path'), 'Browser/runtime bundle must contain zero node:* imports');

  // Verify shared singleton instances across engine, scene, modeling, vegetation, water, terrain, and AI audit
  const scene = new aether.Scene();
  const cam = new aether.PerspectiveCamera(46, 16 / 9, 0.2, 300);
  cam.position.set(0, 12, 30);
  const sun = new aether.DirectionalLight(0xffe6bd, 2.9);
  sun.castShadow = true;
  scene.add(sun);

  const terrain = aether.generateStylizedTerrain({ preset: 'japanese_valley', columns: 32, rows: 32 });
  const terrainGeo = terrain.buildGeometry();
  const mat = aether.createMaterialFromVisualStyle({ styleId: 'stylized_japanese_landscape', role: 'wood' });
  assert.ok(mat instanceof aether.Material, 'MeshToonMaterial from unified bundle must share base Material class');

  const torii = aether.createToriiGateAssembly();
  const toriiMesh = new aether.Mesh(torii.frameGeometry, mat);
  toriiMesh.position.set(6, 1, -6);
  const lake = aether.createStylizedLakeMesh(28, 28);
  const nature = aether.createStylizedNatureLayer({
    width: terrain.width,
    depth: terrain.depth,
    waterLevel: terrain.waterLevel,
    pondCenter: terrain.pondCenter,
    pondRadius: terrain.pondRadius,
    sakuraCount: 4,
    pineCount: 4,
    broadleafCount: 4,
    bushCount: 6,
    flowerCount: 8,
    reedCount: 6,
    lilyCount: 4,
    rockCount: 4,
    fernCount: 4,
    sampleHeight: (x, z) => terrain.sampleHeightAtWorld(x, z),
  });
  scene.add(toriiMesh, lake.mesh, nature.root);

  const comp = aether.evaluateWorldComposition(scene, cam);
  assert.ok(comp.totalVisualNodes >= 4);
  const qa = aether.evaluateStylizedWorldQuality(scene, 'stylized_japanese_landscape', cam);
  assert.ok(qa.overallScore >= 60);

  // Verify self-contained TypeScript declarations compile cleanly under strict mode
  const consumerCode = `
    import {
      Engine,
      Scene,
      Vector3,
      MeshToonMaterial,
      createToriiGateAssembly,
      generateStylizedTerrain,
      evaluateWorldComposition,
      type NetworkTransformSnapshot,
      type EditorTransformSnapshot,
      modeling,
      terrain,
    } from './dist/aether3d.js';

    const v: Vector3 = new Vector3(1, 2, 3);
    const s = generateStylizedTerrain({ preset: 'japanese_valley' });
    const t: ReturnType<typeof modeling.createToriiGateAssembly> = createToriiGateAssembly();
    const sc = new Scene();
    const r = evaluateWorldComposition(sc);
    const _check: [typeof v, typeof s, typeof t, typeof r, NetworkTransformSnapshot?, EditorTransformSnapshot?] = [v, s, t, r];
    void _check;
    void Engine;
    void MeshToonMaterial;
    void terrain;
  `;

  const virtualEntry = path.join(rootDir, '__tmp_consumer_typecheck.ts');
  const host = ts.createCompilerHost({
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    strict: true,
    skipLibCheck: true,
    noEmit: true,
  });
  const origGetSourceFile = host.getSourceFile.bind(host);
  const origFileExists = host.fileExists.bind(host);
  host.fileExists = (f) => (path.resolve(f) === virtualEntry ? true : origFileExists(f));
  host.getSourceFile = (f, lang, onErr, create) => {
    if (path.resolve(f) === virtualEntry) {
      return ts.createSourceFile(f, consumerCode, lang);
    }
    return origGetSourceFile(f, lang, onErr, create);
  };

  const prog = ts.createProgram([virtualEntry], host.getCompilationSettings ? host.getCompilationSettings() : {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    strict: true,
    skipLibCheck: true,
    noEmit: true,
  }, host);
  const diags = ts.getPreEmitDiagnostics(prog);
  assert.equal(
    diags.length,
    0,
    `Standalone TypeScript consumer diagnostics:\n${diags.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('\n')}`,
  );

  // Verify subpath package exports cover every package folder cleanly
  const rootPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  for (const pkg of fs.readdirSync(packagesDir)) {
    assert.ok(rootPkg.exports[`./${pkg}`], `Missing root package.json export "./${pkg}"`);
  }

  terrainGeo.dispose();
  mat.dispose();
  torii.dispose();
  lake.dispose();
  nature.dispose();
});
