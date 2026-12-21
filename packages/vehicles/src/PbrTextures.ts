import { DataTexture, generateNormalMapFromHeight } from '@aether3d/textures';

export interface PbrTextureSet {
  albedo: DataTexture;
  normal: DataTexture;
  roughness: DataTexture;
  dispose(): void;
}

function hash2(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695040) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const wrap = (v: number) => ((v % period) + period) % period;
  const a = hash2(wrap(xi), wrap(yi), seed);
  const b = hash2(wrap(xi + 1), wrap(yi), seed);
  const c = hash2(wrap(xi), wrap(yi + 1), seed);
  const d = hash2(wrap(xi + 1), wrap(yi + 1), seed);
  return a * (1 - ux) * (1 - uy) + b * ux * (1 - uy) + c * (1 - ux) * uy + d * ux * uy;
}

function fbmTileable(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = baseFreq;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(u * freq, v * freq, freq, seed + i * 31);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function makeNormalFromFloatHeight(height: Float32Array, size: number, strength: number): DataTexture {
  const hPx = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round((height[i] ?? 0) * 255)));
    hPx[i * 4] = v;
    hPx[i * 4 + 1] = v;
    hPx[i * 4 + 2] = v;
    hPx[i * 4 + 3] = 255;
  }
  const hTex = new DataTexture(size, size, hPx, {
    colorSpace: 'linear',
    wrapS: 'repeat',
    wrapT: 'repeat',
    generateMipmaps: false,
  });
  const normal = generateNormalMapFromHeight(hTex, strength);
  hTex.dispose();
  return normal;
}

/**
 * High-detail 256x256 Asphalt PBR set with aggregate grain, tire wear tracks,
 * dashed center lane line, and solid shoulder markings.
 */
export function createAsphaltPbrSet(size = 256): PbrTextureSet {
  const albedoPx = new Uint8Array(size * size * 4);
  const roughPx = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const grain = hash2(x, y, 17) * 0.25 + fbmTileable(u, v, 16, 4, 101) * 0.75;
      // Subtle twin tire wear tracks
      const trackL = Math.exp(-Math.pow((u - 0.3) * 8, 2));
      const trackR = Math.exp(-Math.pow((u - 0.7) * 8, 2));
      const wear = (trackL + trackR) * 0.12;

      let r = 36 + grain * 32 - wear * 12;
      let g = 38 + grain * 33 - wear * 12;
      let b = 43 + grain * 35 - wear * 10;
      let rough = 195 + (grain - 0.5) * 45 - wear * 75;

      // Dashed white center line
      if (Math.abs(u - 0.5) < 0.016 && (v % 0.25) < 0.13) {
        r = 232;
        g = 235;
        b = 240;
        rough = 140;
      }
      // Solid yellow/white edge lines
      if (Math.abs(u - 0.06) < 0.012 || Math.abs(u - 0.94) < 0.012) {
        r = 228;
        g = 224;
        b = 210;
        rough = 145;
      }

      albedoPx[idx * 4] = Math.max(0, Math.min(255, Math.round(r)));
      albedoPx[idx * 4 + 1] = Math.max(0, Math.min(255, Math.round(g)));
      albedoPx[idx * 4 + 2] = Math.max(0, Math.min(255, Math.round(b)));
      albedoPx[idx * 4 + 3] = 255;

      const rv = Math.max(40, Math.min(255, Math.round(rough)));
      roughPx[idx * 4] = rv;
      roughPx[idx * 4 + 1] = rv;
      roughPx[idx * 4 + 2] = rv;
      roughPx[idx * 4 + 3] = 255;

      height[idx] = grain * 0.65;
    }
  }

  const albedo = new DataTexture(size, size, albedoPx, {
    colorSpace: 'srgb',
    wrapS: 'repeat',
    wrapT: 'repeat',
    generateMipmaps: true,
  });
  const roughness = new DataTexture(size, size, roughPx, {
    colorSpace: 'linear',
    wrapS: 'repeat',
    wrapT: 'repeat',
    generateMipmaps: true,
  });
  const normal = makeNormalFromFloatHeight(height, size, 2.2);

  return {
    albedo,
    normal,
    roughness,
    dispose() {
      albedo.dispose();
      normal.dispose();
      roughness.dispose();
    },
  };
}

/**
 * Multi-story architectural glass & concrete skyscraper facade PBR set.
 */
export function createBuildingFacadePbrSet(size = 256): PbrTextureSet {
  const albedoPx = new Uint8Array(size * size * 4);
  const roughPx = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  const cols = 8;
  const rows = 16;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = Math.floor(v * rows);
    const fy = (v * rows) % 1;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const col = Math.floor(u * cols);
      const fx = (u * cols) % 1;
      const idx = y * size + x;

      const isWindow = fx > 0.16 && fx < 0.84 && fy > 0.22 && fy < 0.86;
      const noise = fbmTileable(u, v, 8, 3, 211);

      let r: number;
      let g: number;
      let b: number;
      let rough: number;
      let h: number;

      if (isWindow) {
        const roomHash = hash2(col, row, 77);
        const lit = roomHash > 0.62;
        if (lit) {
          r = 195 + roomHash * 50;
          g = 212 + roomHash * 35;
          b = 225;
        } else {
          r = 26 + fy * 18;
          g = 42 + fy * 24;
          b = 64 + fy * 30;
        }
        rough = 28; // glossy architectural glass
        h = 0.25;
      } else {
        // Concrete / brushed aluminum mullions
        r = 58 + noise * 24;
        g = 64 + noise * 24;
        b = 74 + noise * 26;
        rough = 190;
        h = 0.85;
      }

      albedoPx[idx * 4] = Math.round(r);
      albedoPx[idx * 4 + 1] = Math.round(g);
      albedoPx[idx * 4 + 2] = Math.round(b);
      albedoPx[idx * 4 + 3] = 255;
      roughPx[idx * 4] = rough;
      roughPx[idx * 4 + 1] = rough;
      roughPx[idx * 4 + 2] = rough;
      roughPx[idx * 4 + 3] = 255;
      height[idx] = h;
    }
  }

  const albedo = new DataTexture(size, size, albedoPx, {
    colorSpace: 'srgb',
    wrapS: 'repeat',
    wrapT: 'repeat',
    generateMipmaps: true,
  });
  const roughness = new DataTexture(size, size, roughPx, {
    colorSpace: 'linear',
    wrapS: 'repeat',
    wrapT: 'repeat',
    generateMipmaps: true,
  });
  const normal = makeNormalFromFloatHeight(height, size, 3.0);

  return {
    albedo,
    normal,
    roughness,
    dispose() {
      albedo.dispose();
      normal.dispose();
      roughness.dispose();
    },
  };
}

/**
 * Rich organic terrain grass & soil PBR set.
 */
export function createTerrainGrassPbrSet(size = 256): PbrTextureSet {
  const albedoPx = new Uint8Array(size * size * 4);
  const roughPx = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const macro = fbmTileable(u, v, 6, 4, 303);
      const blade = hash2(x, y, 404);
      const lush = macro * 0.75 + blade * 0.25;

      const r = 46 + lush * 42;
      const g = 78 + lush * 62;
      const b = 36 + lush * 24;

      albedoPx[idx * 4] = Math.round(r);
      albedoPx[idx * 4 + 1] = Math.round(g);
      albedoPx[idx * 4 + 2] = Math.round(b);
      albedoPx[idx * 4 + 3] = 255;

      const rv = Math.round(205 + blade * 35);
      roughPx[idx * 4] = rv;
      roughPx[idx * 4 + 1] = rv;
      roughPx[idx * 4 + 2] = rv;
      roughPx[idx * 4 + 3] = 255;
      height[idx] = lush;
    }
  }

  const albedo = new DataTexture(size, size, albedoPx, {
    colorSpace: 'srgb',
    wrapS: 'repeat',
    wrapT: 'repeat',
    generateMipmaps: true,
  });
  const roughness = new DataTexture(size, size, roughPx, {
    colorSpace: 'linear',
    wrapS: 'repeat',
    wrapT: 'repeat',
    generateMipmaps: true,
  });
  const normal = makeNormalFromFloatHeight(height, size, 2.4);

  return {
    albedo,
    normal,
    roughness,
    dispose() {
      albedo.dispose();
      normal.dispose();
      roughness.dispose();
    },
  };
}

/**
 * Directional performance tire V-tread & rubber micro-grain PBR texture set.
 */
export function createTireTreadPbrSet(size = 128): PbrTextureSet {
  const albedoPx = new Uint8Array(size * size * 4);
  const roughPx = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      // Circumferential main rain grooves + chevron V shoulder blocks
      const centerDist = Math.abs(v - 0.5);
      const centerGroove = Math.abs(centerDist - 0.14) < 0.03 ? 1 : 0;
      const chevron = ((u * 14 + centerDist * 3.5) % 1) < 0.22 && centerDist > 0.08 && centerDist < 0.44 ? 1 : 0;
      const isGroove = centerGroove || chevron;
      const grain = hash2(x, y, 505) * 0.2;

      const tone = isGroove ? 16 : 30 + grain * 18;
      albedoPx[idx * 4] = Math.round(tone);
      albedoPx[idx * 4 + 1] = Math.round(tone + 1);
      albedoPx[idx * 4 + 2] = Math.round(tone + 3);
      albedoPx[idx * 4 + 3] = 255;

      const rVal = isGroove ? 235 : 198 + Math.round(grain * 30);
      roughPx[idx * 4] = 0;
      roughPx[idx * 4 + 1] = rVal;
      roughPx[idx * 4 + 2] = 12;
      roughPx[idx * 4 + 3] = 255;

      height[idx] = isGroove ? 0.15 : 0.85 + grain * 0.15;
    }
  }

  const albedo = new DataTexture(size, size, albedoPx, { colorSpace: 'srgb', wrapS: 'repeat', wrapT: 'repeat', generateMipmaps: true });
  const roughness = new DataTexture(size, size, roughPx, { colorSpace: 'linear', wrapS: 'repeat', wrapT: 'repeat', generateMipmaps: true });
  const normal = makeNormalFromFloatHeight(height, size, 3.2);
  return {
    albedo,
    normal,
    roughness,
    dispose() {
      albedo.dispose();
      normal.dispose();
      roughness.dispose();
    },
  };
}

/**
 * 2x2 Twill Carbon Fiber PBR texture set for aero splitters, diffusers, and wings.
 */
export function createCarbonFiberPbrSet(size = 128): PbrTextureSet {
  const albedoPx = new Uint8Array(size * size * 4);
  const roughPx = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  const cells = 16;
  for (let y = 0; y < size; y++) {
    const cy = Math.floor((y / size) * cells);
    const fy = ((y / size) * cells) % 1;
    for (let x = 0; x < size; x++) {
      const cx = Math.floor((x / size) * cells);
      const fx = ((x / size) * cells) % 1;
      const idx = y * size + x;
      const twillPhase = (cx + cy) % 4;
      const warp = twillPhase < 2;
      const shade = warp ? Math.sin(fx * Math.PI) : Math.sin(fy * Math.PI) * 0.75;
      const base = 18 + shade * 30;

      albedoPx[idx * 4] = Math.round(base);
      albedoPx[idx * 4 + 1] = Math.round(base + 2);
      albedoPx[idx * 4 + 2] = Math.round(base + 5);
      albedoPx[idx * 4 + 3] = 255;

      const rv = warp ? 52 : 98;
      roughPx[idx * 4] = 0;
      roughPx[idx * 4 + 1] = rv;
      roughPx[idx * 4 + 2] = 90;
      roughPx[idx * 4 + 3] = 255;

      height[idx] = 0.4 + shade * 0.55;
    }
  }

  const albedo = new DataTexture(size, size, albedoPx, { colorSpace: 'srgb', wrapS: 'repeat', wrapT: 'repeat', generateMipmaps: true });
  const roughness = new DataTexture(size, size, roughPx, { colorSpace: 'linear', wrapS: 'repeat', wrapT: 'repeat', generateMipmaps: true });
  const normal = makeNormalFromFloatHeight(height, size, 2.4);
  return {
    albedo,
    normal,
    roughness,
    dispose() {
      albedo.dispose();
      normal.dispose();
      roughness.dispose();
    },
  };
}
