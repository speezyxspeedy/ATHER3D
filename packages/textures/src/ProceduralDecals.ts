import { fbmSimplex2D } from './ProceduralNoise.js';
import { generateNormalMapFromHeight } from './ProceduralTextures.js';
import { DataTexture } from './Texture2D.js';

export type ProceduralDecalKind =
  | 'bullet_hole'
  | 'scorch'
  | 'crack'
  | 'oil_stain'
  | 'mud_splatter'
  | 'tire_track'
  | 'warning_stripe'
  | 'rust_patch';

export interface ProceduralDecalTextureSet {
  readonly map: DataTexture;
  readonly normal: DataTexture;
  dispose(): void;
}

/**
 * Generates seamless-edge surface-ready albedo+alpha and linear normal maps for reusable
 * world decals (impacts, cracks, burns, tire marks, rust patches, hazard stripes, stains).
 */
export function generateDecalTexture(
  kind: ProceduralDecalKind,
  size = 128,
  seed = 404,
): ProceduralDecalTextureSet {
  if (!Number.isInteger(size) || size < 16 || size > 1024) {
    throw new RangeError('Decal texture size must be an integer between 16 and 1024.');
  }

  const albedoPx = new Uint8Array(size * size * 4);
  const heightPx = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / (size - 1);
    const ny = v * 2 - 1;
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1);
      const nx = u * 2 - 1;
      const r = Math.hypot(nx, ny);
      const ang = Math.atan2(ny, nx);
      const n1 = fbmSimplex2D(u * 6, v * 6, { octaves: 4, seed });
      const n2 = fbmSimplex2D(u * 14, v * 14, { octaves: 3, seed: seed + 17 });
      const idx = (y * size + x) * 4;

      let cr = 40;
      let cg = 40;
      let cb = 42;
      let alpha = 0;
      let h = 0.5;

      if (kind === 'bullet_hole') {
        const jagged = r + (n2 - 0.5) * 0.14;
        const crater = Math.max(0, 1 - jagged * 3.1);
        const rim = Math.exp(-Math.pow((jagged - 0.36) * 8.0, 2));
        const soot = Math.max(0, 1 - (jagged - 0.15) * 1.45) * n1;
        const lum = Math.round(crater > 0.32 ? 12 : 42 + rim * 90 + (1 - soot) * 28);
        cr = lum;
        cg = Math.round(lum * 0.98);
        cb = Math.round(lum * 0.95);
        alpha = Math.max(crater * 0.96, soot * 0.55);
        h = 0.5 - crater * 0.42 + rim * 0.28;
      } else if (kind === 'scorch') {
        const warp = r + (n1 - 0.5) * 0.28;
        alpha = Math.max(0, Math.min(1, (0.9 - warp) * 1.55)) * 0.88;
        const tone = Math.round(14 + warp * 30);
        cr = tone;
        cg = Math.round(tone * 0.9);
        cb = Math.round(tone * 0.82);
        h = 0.5 - alpha * 0.14 + (n2 - 0.5) * 0.08;
      } else if (kind === 'crack') {
        const spokes = Math.abs(Math.sin(ang * 5 + (n1 - 0.5) * 2.4));
        const branch = Math.exp(-spokes * 16.0) * Math.max(0, 1 - r * 1.05);
        const micro = Math.max(0, 1 - Math.abs(n2 - 0.5) * 18.0) * Math.max(0, 1 - r * 1.1);
        const mask = Math.min(1, branch * 1.3 + micro * 0.75);
        alpha = mask * 0.94;
        cr = 22;
        cg = 22;
        cb = 24;
        h = 0.5 - mask * 0.45;
      } else if (kind === 'oil_stain') {
        const edge = r + (n1 - 0.5) * 0.34;
        const puddle = Math.max(0, Math.min(1, (0.85 - edge) * 2.2));
        alpha = puddle * 0.84;
        cr = Math.round(18 + n2 * 14);
        cg = Math.round(19 + n2 * 18);
        cb = Math.round(24 + n2 * 22);
        h = 0.5 + puddle * 0.05;
      } else if (kind === 'mud_splatter') {
        const lobe = r + (n1 - 0.5) * 0.42 + Math.sin(ang * 7) * 0.09;
        alpha = Math.max(0, Math.min(1, (0.82 - lobe) * 2.6)) * 0.9;
        cr = Math.round(68 + n2 * 26);
        cg = Math.round(52 + n2 * 20);
        cb = Math.round(36 + n2 * 14);
        h = 0.5 + alpha * 0.24;
      } else if (kind === 'tire_track') {
        const lane = Math.min(Math.abs(u - 0.28), Math.abs(u - 0.72));
        const block = Math.sin(v * Math.PI * 12) > -0.25 ? 1 : 0.35;
        const fade = Math.sin(v * Math.PI);
        alpha = lane < 0.14 ? (1 - lane / 0.14) * block * fade * 0.82 : 0;
        cr = 20;
        cg = 21;
        cb = 24;
        h = 0.5 - alpha * 0.08;
      } else if (kind === 'warning_stripe') {
        const band = ((u + v) * 6) % 1;
        const yellow = band < 0.5;
        const wearMask = n1 > 0.24 ? 1 : 0.45;
        const borderFade = Math.max(0, 1 - Math.max(Math.abs(nx), Math.abs(ny) - 0.15) * 1.15);
        cr = yellow ? 225 : 28;
        cg = yellow ? 172 : 30;
        cb = yellow ? 24 : 34;
        alpha = (n2 > 0.12 ? 0.92 : 0.45) * wearMask * Math.min(1, borderFade * 4);
        h = 0.5 + (yellow ? 0.04 : 0.02);
      } else {
        // rust_patch
        const flake = r + (n1 - 0.5) * 0.38;
        const m = Math.max(0, Math.min(1, (0.84 - flake) * 2.0));
        alpha = m * 0.92;
        cr = Math.round(118 + n2 * 56);
        cg = Math.round(48 + n2 * 28);
        cb = Math.round(24 + n2 * 14);
        h = 0.5 + (n2 - 0.5) * 0.32 * m;
      }

      albedoPx[idx] = Math.max(0, Math.min(255, cr));
      albedoPx[idx + 1] = Math.max(0, Math.min(255, cg));
      albedoPx[idx + 2] = Math.max(0, Math.min(255, cb));
      albedoPx[idx + 3] = Math.max(0, Math.min(255, Math.round(alpha * 255)));

      const hByte = Math.max(0, Math.min(255, Math.round(h * 255)));
      heightPx[idx] = hByte;
      heightPx[idx + 1] = hByte;
      heightPx[idx + 2] = hByte;
      heightPx[idx + 3] = 255;
    }
  }

  const map = new DataTexture(size, size, albedoPx, {
    colorSpace: 'srgb',
    wrapS: 'clamp',
    wrapT: 'clamp',
    generateMipmaps: true,
    anisotropy: 8,
  });
  const heightTex = new DataTexture(size, size, heightPx, {
    colorSpace: 'linear',
    wrapS: 'clamp',
    wrapT: 'clamp',
  });
  const normal = generateNormalMapFromHeight(heightTex, 2.2);
  heightTex.dispose();

  return {
    map,
    normal,
    dispose() {
      map.dispose();
      normal.dispose();
    },
  };
}
