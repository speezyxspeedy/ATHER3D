import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.resolve(import.meta.dirname, '..');
const packagesDir = path.join(rootDir, 'packages');
const ALLOWED_LICENSES = new Set([
  'MIT',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  '0BSD',
  'CC0-1.0',
]);

function dirSizeBytes(dir) {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += dirSizeBytes(full);
    else total += fs.statSync(full).size;
  }
  return total;
}

const errors = [];
const externalDeps = new Map();
let totalDistBytes = 0;
let packageCount = 0;

for (const entry of fs.readdirSync(packagesDir, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const dir = path.join(packagesDir, entry.name);
  const pkgPath = path.join(dir, 'package.json');
  if (!fs.existsSync(pkgPath)) continue;

  packageCount++;
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  if (!ALLOWED_LICENSES.has(pkg.license)) {
    errors.push(`${pkg.name}: unapproved license "${pkg.license}"`);
  }

  for (const [dep, ver] of Object.entries(pkg.dependencies ?? {})) {
    if (!dep.startsWith('@aether3d/')) {
      const versions = externalDeps.get(dep) ?? new Set();
      versions.add(String(ver));
      externalDeps.set(dep, versions);
    }
  }

  const distBytes = dirSizeBytes(path.join(dir, 'dist'));
  totalDistBytes += distBytes;
}

for (const [dep, versions] of externalDeps) {
  if (versions.size > 1) {
    errors.push(`Duplicate external dependency versions for ${dep}: ${[...versions].join(', ')}`);
  }
}

if (errors.length > 0) {
  console.error('Dependency audit failed:\n' + errors.map((e) => ` - ${e}`).join('\n'));
  process.exit(1);
}

const rootDistBytes = dirSizeBytes(path.join(rootDir, 'dist'));
console.log(
  `Dependency & license audit passed: ${packageCount} packages, ${externalDeps.size} external runtime deps, ${(totalDistBytes / 1024).toFixed(1)} KiB packages dist/ (${(rootDistBytes / 1024).toFixed(1)} KiB unified dist/)`,
);
