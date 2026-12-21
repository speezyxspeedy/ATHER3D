import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const rootDir = path.resolve(import.meta.dirname, '..');
const packagesDir = path.join(rootDir, 'packages');
const distDir = path.join(rootDir, 'dist');
const typesDir = path.join(distDir, 'types');
const modulesDir = path.join(distDir, 'modules');

const pkgJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));

function toCamelCase(name) {
  return name.replace(/-([a-z0-9])/g, (_, ch) => ch.toUpperCase());
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyDtsRecursive(srcDir, dstDir, pkgName, pkgRoot) {
  ensureDir(dstDir);
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyDtsRecursive(srcPath, dstPath, pkgName, pkgRoot);
    } else if (entry.name.endsWith('.d.ts')) {
      let content = fs.readFileSync(srcPath, 'utf8');
      content = content.replace(/(['"])@aether3d\/([a-z0-9-]+)\1/g, (_full, quote, depPkg) => {
        const targetIndex = path.join(typesDir, depPkg, 'index.js');
        let rel = path.relative(path.dirname(dstPath), targetIndex).replace(/\\/g, '/');
        if (!rel.startsWith('.')) rel = `./${rel}`;
        return `${quote}${rel}${quote}`;
      });
      fs.writeFileSync(dstPath, content, 'utf8');
    }
  }
}

const aetherResolvePlugin = {
  name: 'aether3d-workspace-resolver',
  setup(build) {
    build.onResolve({ filter: /^@aether3d\/[a-z0-9-]+$/ }, (args) => {
      const folder = args.path.slice('@aether3d/'.length);
      const resolved = path.join(packagesDir, folder, 'dist', 'index.js');
      if (!fs.existsSync(resolved)) {
        return {
          errors: [{ text: `Missing compiled entrypoint for ${args.path} at ${resolved}` }],
        };
      }
      return { path: resolved };
    });
  },
};

const packageDirs = fs
  .readdirSync(packagesDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && fs.existsSync(path.join(packagesDir, d.name, 'dist', 'index.js')))
  .map((d) => d.name)
  .sort();

const runtimePackages = packageDirs.filter((p) => p !== 'cli');

// Rebuild dist cleanly
fs.rmSync(distDir, { recursive: true, force: true });
ensureDir(distDir);
ensureDir(typesDir);
ensureDir(modulesDir);

const entryFile = path.join(rootDir, 'src', 'index.ts');
const cliEntryFile = path.join(rootDir, 'src', 'cli.ts');

// 1. Unified single-file full-library JS bundles
await esbuild.build({
  entryPoints: [entryFile],
  outfile: path.join(distDir, 'aether3d.mjs'),
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: ['es2022'],
  mainFields: ['module', 'main'],
  sourcemap: true,
  minify: false,
  legalComments: 'inline',
  plugins: [aetherResolvePlugin],
});

await esbuild.build({
  entryPoints: [entryFile],
  outfile: path.join(distDir, 'aether3d.min.mjs'),
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: ['es2022'],
  mainFields: ['module', 'main'],
  sourcemap: true,
  minify: true,
  plugins: [aetherResolvePlugin],
});

await esbuild.build({
  entryPoints: [entryFile],
  outfile: path.join(distDir, 'aether3d.cjs'),
  bundle: true,
  format: 'cjs',
  platform: 'neutral',
  target: ['es2022'],
  mainFields: ['module', 'main'],
  sourcemap: true,
  minify: false,
  plugins: [aetherResolvePlugin],
});

await esbuild.build({
  entryPoints: [entryFile],
  outfile: path.join(distDir, 'aether3d.global.js'),
  bundle: true,
  format: 'iife',
  globalName: 'Aether3D',
  platform: 'browser',
  target: ['es2022'],
  mainFields: ['module', 'main'],
  sourcemap: true,
  minify: false,
  plugins: [aetherResolvePlugin],
});

await esbuild.build({
  entryPoints: [entryFile],
  outfile: path.join(distDir, 'aether3d.global.min.js'),
  bundle: true,
  format: 'iife',
  globalName: 'Aether3D',
  platform: 'browser',
  target: ['es2022'],
  mainFields: ['module', 'main'],
  sourcemap: false,
  minify: true,
  plugins: [aetherResolvePlugin],
});

// 2. Node CLI bundle + executable binary
await esbuild.build({
  entryPoints: [cliEntryFile],
  outfile: path.join(distDir, 'cli.mjs'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: ['node22'],
  packages: 'external',
  plugins: [aetherResolvePlugin],
});

await esbuild.build({
  entryPoints: [cliEntryFile],
  outfile: path.join(distDir, 'cli.cjs'),
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: ['node22'],
  packages: 'external',
  plugins: [aetherResolvePlugin],
});

const cliBinSrc = path.join(packagesDir, 'cli', 'dist', 'bin.js');
if (fs.existsSync(cliBinSrc)) {
  fs.writeFileSync(
    path.join(distDir, 'bin.mjs'),
    `#!/usr/bin/env node\nimport { runCli } from './cli.mjs';\nprocess.exitCode = runCli(process.argv.slice(2));\n`,
    'utf8',
  );
}

// 3. Self-contained declaration tree under dist/types/
for (const pkgName of packageDirs) {
  const pkgDistDir = path.join(packagesDir, pkgName, 'dist');
  copyDtsRecursive(pkgDistDir, path.join(typesDir, pkgName), pkgName, pkgDistDir);
}

// Generate root declaration entrypoints (dist/aether3d.d.ts & dist/index.d.ts & dist/cli.d.ts)
const dtsLines = [
  '/**',
  ' * Aether3D Full Library TypeScript Declarations.',
  ' * Unified entry covering all 43 runtime subsystems + namespace exports.',
  ' */',
  '',
  ...runtimePackages.map((p) => `import * as ${toCamelCase(p)} from './types/${p}/index.js';`),
  '',
  ...runtimePackages.flatMap((p) =>
    p === 'networking'
      ? [
          `export {`,
          `  LoopbackTransport,`,
          `  NetworkChannel,`,
          `  StateReplicator,`,
          `  WebSocketTransport,`,
          `  createLoopbackTransports,`,
          `  ClientPredictionBuffer,`,
          `  LagCompensationHistory,`,
          `  InterestManagementGrid,`,
          `  BandwidthProfiler,`,
          `  type NetworkPacket,`,
          `  type NetworkTransport,`,
          `  type TransformSnapshot as NetworkTransformSnapshot,`,
          `  type TransportEvents,`,
          `  type TransportState,`,
          `  type PredictedInputFrame,`,
          `  type AuthoritativeStateAck,`,
          `  type ApplyInputFn,`,
          `  type HistorySample,`,
          `} from './types/networking/index.js';`,
        ]
      : [`export * from './types/${p}/index.js';`],
  ),
  `export type { TransformSnapshot as EditorTransformSnapshot } from './types/editor/index.js';`,
  '',
  `export {`,
  ...runtimePackages.map((p) => `  ${toCamelCase(p)},`),
  `};`,
  '',
  `export declare const AETHER3D_LIBRARY_VERSION: '${pkgJson.version}';`,
  `export declare const AETHER3D_RUNTIME_PACKAGES: readonly [${runtimePackages.map((p) => `'${p}'`).join(', ')}];`,
  `export declare const AETHER3D_ALL_PACKAGES: readonly [${packageDirs.map((p) => `'${p}'`).join(', ')}];`,
  '',
];

const rootDtsContent = dtsLines.join('\n');
fs.writeFileSync(path.join(distDir, 'aether3d.d.ts'), rootDtsContent, 'utf8');
fs.writeFileSync(path.join(distDir, 'index.d.ts'), rootDtsContent, 'utf8');
fs.writeFileSync(path.join(distDir, 'cli.d.ts'), `export * from './types/cli/index.js';\n`, 'utf8');

// 4. Generate shared-singleton subpath shims (dist/modules/<pkg>.mjs + .d.ts)
const fullExports = await import(pathToFileURL(path.join(distDir, 'aether3d.mjs')).href);
const availableRuntimeKeys = new Set(Object.keys(fullExports));

for (const pkgName of runtimePackages) {
  const modExports = await import(pathToFileURL(path.join(packagesDir, pkgName, 'dist', 'index.js')).href);
  const names = Object.keys(modExports).filter((k) => k !== 'default' && availableRuntimeKeys.has(k));
  const shimJs =
    names.length > 0
      ? `export {\n${names.map((n) => `  ${n},`).join('\n')}\n} from '../aether3d.mjs';\n`
      : `// Type-only module subpath for ${pkgName}\nexport {};\n`;
  fs.writeFileSync(path.join(modulesDir, `${pkgName}.mjs`), shimJs, 'utf8');
  fs.writeFileSync(
    path.join(modulesDir, `${pkgName}.d.ts`),
    `export * from '../types/${pkgName}/index.js';\n`,
    'utf8',
  );
}

fs.writeFileSync(
  path.join(modulesDir, 'cli.mjs'),
  `export * from '../cli.mjs';\n`,
  'utf8',
);
fs.writeFileSync(
  path.join(modulesDir, 'cli.d.ts'),
  `export * from '../types/cli/index.js';\n`,
  'utf8',
);

// 5. Emit build manifest with verified bundle metrics
function statKiB(relPath) {
  const p = path.join(distDir, relPath);
  return fs.existsSync(p) ? Number((fs.statSync(p).size / 1024).toFixed(2)) : 0;
}

const manifest = {
  name: pkgJson.name,
  version: pkgJson.version,
  packageCount: packageDirs.length,
  runtimePackageCount: runtimePackages.length,
  topLevelRuntimeExports: Object.keys(fullExports).length,
  bundles: {
    'aether3d.mjs': statKiB('aether3d.mjs'),
    'aether3d.min.mjs': statKiB('aether3d.min.mjs'),
    'aether3d.cjs': statKiB('aether3d.cjs'),
    'aether3d.global.js': statKiB('aether3d.global.js'),
    'aether3d.global.min.js': statKiB('aether3d.global.min.js'),
    'cli.mjs': statKiB('cli.mjs'),
    'cli.cjs': statKiB('cli.cjs'),
  },
  packages: packageDirs,
};

fs.writeFileSync(path.join(distDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

console.log(
  `Built full Aether3D library (${manifest.packageCount} packages, ${manifest.topLevelRuntimeExports} top-level runtime exports): ` +
    `ESM ${manifest.bundles['aether3d.mjs']} KiB (min ${manifest.bundles['aether3d.min.mjs']} KiB), ` +
    `CJS ${manifest.bundles['aether3d.cjs']} KiB, ` +
    `Browser Global ${manifest.bundles['aether3d.global.min.js']} KiB.`,
);
