import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.resolve(import.meta.dirname, '..');
const packagesDir = path.join(rootDir, 'packages');

const errors = [];
const packages = new Map();

for (const entry of fs.readdirSync(packagesDir, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const dir = path.join(packagesDir, entry.name);
  const pkgPath = path.join(dir, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    errors.push(`packages/${entry.name}: missing package.json`);
    continue;
  }
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  packages.set(pkg.name, { dir, folder: entry.name, pkg });

  if (pkg.type !== 'module') errors.push(`${pkg.name}: "type" must be "module"`);
  if (pkg.license !== 'MIT') errors.push(`${pkg.name}: "license" must be "MIT"`);
  if (!pkg.exports || !pkg.exports['.'] || !pkg.exports['.'].types || !pkg.exports['.'].import) {
    errors.push(`${pkg.name}: missing valid exports["."] with types and import`);
  }
  if (!pkg.scripts?.build || !pkg.scripts?.typecheck) {
    errors.push(`${pkg.name}: missing build or typecheck script`);
  }
  if (!fs.existsSync(path.join(dir, 'src', 'index.ts'))) {
    errors.push(`${pkg.name}: missing src/index.ts`);
  } else {
    for (const srcFile of fs.readdirSync(path.join(dir, 'src'))) {
      if (srcFile.endsWith('.js') || srcFile.endsWith('.js.map') || srcFile.endsWith('.d.ts') || srcFile.endsWith('.d.ts.map')) {
        errors.push(`${pkg.name}: stale generated artifact in src/${srcFile}`);
      }
    }
  }
  if (!fs.existsSync(path.join(dir, 'tsconfig.json'))) {
    errors.push(`${pkg.name}: missing tsconfig.json`);
  }
  if (!fs.existsSync(path.join(dir, 'README.md'))) {
    errors.push(`${pkg.name}: missing README.md`);
  }
}

// Check workspace dependencies exist and have no cycles
const visiting = new Set();
const visited = new Set();

function visit(name, stack) {
  if (visited.has(name)) return;
  if (visiting.has(name)) {
    errors.push(`Circular dependency detected: ${[...stack, name].join(' -> ')}`);
    return;
  }
  visiting.add(name);
  const info = packages.get(name);
  if (info) {
    const deps = Object.keys(info.pkg.dependencies ?? {});
    for (const dep of deps) {
      if (dep.startsWith('@aether3d/')) {
        if (!packages.has(dep)) {
          errors.push(`${name}: unknown workspace dependency ${dep}`);
        } else {
          visit(dep, [...stack, name]);
        }
      }
    }
  }
  visiting.delete(name);
  visited.add(name);
}

for (const name of packages.keys()) {
  visit(name, []);
}

// Check root tsconfig.json references include every package
const rootTsconfig = JSON.parse(fs.readFileSync(path.join(rootDir, 'tsconfig.json'), 'utf8'));
const refPaths = new Set((rootTsconfig.references ?? []).map((r) => r.path));
for (const info of packages.values()) {
  const expected = `./packages/${info.folder}`;
  if (!refPaths.has(expected)) {
    errors.push(`tsconfig.json: missing project reference ${expected}`);
  }
}

if (errors.length > 0) {
  console.error('Workspace validation failed:\n' + errors.map((e) => ` - ${e}`).join('\n'));
  process.exit(1);
}

console.log(`Workspace validated: ${packages.size} packages, 0 circular dependencies, 0 errors.`);
