import { fbmSimplex2D, tileableFbm2D, tileableNoise2D } from './ProceduralNoise.js';
import { generateNormalMapFromHeight } from './ProceduralTextures.js';
import { DataTexture } from './Texture2D.js';

export type StylizedTextureKind =
  | 'hand_painted_wood'
  | 'hand_painted_stone'
  | 'anime_grass'
  | 'painterly_rock'
  | 'cel_fabric'
  | 'painterly_bark'
  | 'anime_sky_gradient'
  | 'watercolor_paper';

export interface GeneratedStylizedTextureSet {
  readonly map: DataTexture;
  readonly normal: DataTexture;
  dispose(): void;
}

/**
 * Generates tileable hand-painted / painterly stylized textures with palette-controlled
 * brush strokes, warm-cool shadow separation, and soft sculpted normals.
 */
export function generateStylizedTexture(
  kind: StylizedTextureKind,
  size = 256,
  seed = 404,
): GeneratedStylizedTextureSet {
  const s = Math.max(32, Math.min(1024, Math.floor(size)));
  const rgba = new Uint8Array(s * s * 4);
  const heightPixels = new Uint8Array(s * s * 4);

  for (let y = 0; y < s; y++) {
    const v = y / s;
    for (let x = 0; x < s; x++) {
      const u = x / s;
      const idx = (y * s + x) * 4;

      const brushA = tileableFbm2D(u, v, 5, 5, { octaves: 3, seed });
      const stroke = tileableNoise2D(u * 2.2 + brushA * 0.2, v * 0.65, 14, 6, seed + 29);
      let r = 180;
      let g = 180;
      let b = 180;
      let h = 0.5;

      if (kind === 'hand_painted_wood') {
        const plank = Math.floor(v * 4);
        const plankEdge = Math.min((v * 4) % 1, 1 - ((v * 4) % 1));
        const groove = plankEdge < 0.04 ? 0.52 : 1.0;
        const grain = tileableFbm2D(u * 1.4, v * 5.0 + plank * 0.7, 6, 4, { octaves: 3, seed: seed + 17 });
        const tone = 0.62 + grain * 0.32 + (stroke - 0.5) * 0.14;
        r = Math.round(166 * tone * groove);
        g = Math.round(118 * tone * groove);
        b = Math.round(78 * tone * groove);
        h = plankEdge < 0.04 ? 0.18 : 0.45 + grain * 0.35;
      } else if (kind === 'hand_painted_stone') {
        const brick = Math.abs(Math.sin((u + Math.floor(v * 4) * 0.5) * Math.PI * 4)) * Math.abs(Math.sin(v * Math.PI * 4));
        const edge = brick < 0.14 ? 0.62 : 1.0;
        const warmCool = brushA * 0.6 + stroke * 0.4;
        r = Math.round((132 + warmCool * 48) * edge);
        g = Math.round((142 + warmCool * 44) * edge);
        b = Math.round((158 + warmCool * 46) * edge);
        h = brick < 0.14 ? 0.25 : 0.55 + warmCool * 0.3;
      } else if (kind === 'anime_grass') {
        const blade = tileableNoise2D(u, v, 12, 24, seed + 61);
        const sunSpot = tileableFbm2D(u, v, 3, 3, { octaves: 2, seed: seed + 99 });
        const lush = sunSpot * 0.5 + blade * 0.5;
        r = Math.round(84 + lush * 68);
        g = Math.round(158 + lush * 74);
        b = Math.round(72 + lush * 32);
        h = 0.35 + blade * 0.45;
      } else if (kind === 'painterly_rock') {
        const facet = tileableFbm2D(u, v, 4, 4, { octaves: 3, seed: seed + 33 });
        const warm = stroke * 0.5 + facet * 0.5;
        r = Math.round(118 + warm * 64);
        g = Math.round(112 + warm * 54);
        b = Math.round(126 + warm * 46);
        h = 0.35 + facet * 0.5;
      } else if (kind === 'cel_fabric') {
        const weave = (Math.sin(u * Math.PI * 48) * Math.cos(v * Math.PI * 48)) * 0.08;
        const grad = brushA * 0.3 + 0.7;
        r = Math.round((192 * grad + weave * 80));
        g = Math.round((204 * grad + weave * 80));
        b = Math.round((224 * grad + weave * 80));
        h = 0.5 + weave + (stroke - 0.5) * 0.08;
      } else if (kind === 'painterly_bark') {
        const ridge = tileableFbm2D(u * 2.5, v * 0.8, 10, 4, { octaves: 3, seed: seed + 71 });
        r = Math.round(92 + ridge * 58);
        g = Math.round(68 + ridge * 42);
        b = Math.round(52 + ridge * 32);
        h = 0.2 + ridge * 0.65;
      } else if (kind === 'anime_sky_gradient') {
        const horizon = 1 - v;
        const cloud = fbmSimplex2D(u * 3.5, v * 2.5, { octaves: 3, seed }) * 0.2;
        r = Math.round(85 + horizon * 125 + cloud * 40);
        g = Math.round(145 + horizon * 88 + cloud * 40);
        b = Math.round(235 + horizon * 18);
        h = 0.5;
      } else {
        // watercolor_paper
        const grain = 0.88 + tileableFbm2D(u, v, 14, 14, { octaves: 3, seed }) * 0.14;
        r = Math.round(244 * grain);
        g = Math.round(238 * grain);
        b = Math.round(224 * grain);
        h = 0.45 + grain * 0.15;
      }

      rgba[idx] = Math.max(0, Math.min(255, r));
      rgba[idx + 1] = Math.max(0, Math.min(255, g));
      rgba[idx + 2] = Math.max(0, Math.min(255, b));
      rgba[idx + 3] = 255;

      const hByte = Math.round(Math.max(0, Math.min(1, h)) * 255);
      heightPixels[idx] = hByte;
      heightPixels[idx + 1] = hByte;
      heightPixels[idx + 2] = hByte;
      heightPixels[idx + 3] = 255;
    }
  }

  const map = new DataTexture(s, s, rgba, {
    colorSpace: 'srgb',
    wrapS: 'repeat',
    wrapT: 'repeat',
    generateMipmaps: true,
  });
  const heightTex = new DataTexture(s, s, heightPixels, {
    colorSpace: 'linear',
    wrapS: 'repeat',
    wrapT: 'repeat',
  });
  const normal = generateNormalMapFromHeight(heightTex, 2.0);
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
