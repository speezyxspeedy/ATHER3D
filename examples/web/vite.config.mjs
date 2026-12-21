import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const webDir = path.dirname(fileURLToPath(import.meta.url));
const packagesDir = path.resolve(webDir, '../../packages');

const alias = [
  {
    find: /^aether3d$/,
    replacement: path.resolve(webDir, '../../src/index.ts'),
  },
];
const exclude = [];
for (const entry of fs.readdirSync(packagesDir, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const pkgJsonPath = path.join(packagesDir, entry.name, 'package.json');
  const srcEntry = path.join(packagesDir, entry.name, 'src', 'index.ts');
  if (fs.existsSync(pkgJsonPath) && fs.existsSync(srcEntry)) {
    const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
    exclude.push(pkg.name);
    const escaped = pkg.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    alias.push({
      find: new RegExp(`^${escaped}$`),
      replacement: srcEntry,
    });
  }
}

const input = {};
for (const file of fs.readdirSync(webDir)) {
  if (file.endsWith('.html')) {
    const key = file.replace(/\.html$/, '');
    input[key] = path.join(webDir, file);
  }
}

export default {
  root: webDir,
  resolve: {
    alias,
  },
  optimizeDeps: {
    exclude,
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
  },
  build: {
    rollupOptions: {
      input,
    },
  },
};
