import {
  BoxGeometry,
  BufferGeometry,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  createChamferedBoxGeometry,
  createUniversalMaterial,
} from '@aether3d/engine';
import {
  DataTexture,
  applyImperfectionLayers,
  applySurfaceWearOverlay,
  bakeSurfaceMapsFromHeight,
  blendSurfaceTextureLayers,
  extractHeightFromNormal,
  fbmSimplex2D,
  generateDecalTexture,
  generateNormalMapFromHeight,
  generatePbrMaterialMaps,
  generateVoronoiTexture,
  tileableFbm2D,
  type BakedSurfaceTextureSet,
  type GeneratedPbrMaterialMaps,
  type PbrPresetId,
} from '@aether3d/textures';

/**
 * Scales UVs cleanly and computes tangent frames when indexed geometry permits.
 */
export function preparePbrGeometry<T extends BufferGeometry>(
  geo: T,
  tileU = 1,
  tileV = 1,
): T {
  const uv = geo.getAttribute('uv');
  if (uv && (tileU !== 1 || tileV !== 1)) {
    for (let i = 0; i < uv.count; i++) {
      const idx = i * uv.itemSize;
      uv.array[idx] = (uv.array[idx] ?? 0) * tileU;
      uv.array[idx + 1] = (uv.array[idx + 1] ?? 0) * tileV;
    }
    geo.version++;
  }
  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }
  if (
    geo.index &&
    geo.getAttribute('position') &&
    geo.getAttribute('normal') &&
    geo.getAttribute('uv')
  ) {
    geo.computeTangents();
  }
  return geo;
}

export function createTiledBox(
  w: number,
  h: number,
  d: number,
  tileU = 1,
  tileV = 1,
): BoxGeometry {
  return preparePbrGeometry(new BoxGeometry(w, h, d), tileU, tileV);
}

/**
 * Hard-surface beveled box that catches crisp specular highlights across chamfered edges.
 */
export function createBeveledBox(
  w: number,
  h: number,
  d: number,
  bevel = Math.min(w, h, d) * 0.08,
  tileU = 1,
  tileV = 1,
): BufferGeometry {
  return createChamferedBoxGeometry(w, h, d, bevel, tileU, tileV);
}

export function createTiledPlane(
  w: number,
  h: number,
  segW = 1,
  segH = 1,
  tileU = 1,
  tileV = 1,
): PlaneGeometry {
  return preparePbrGeometry(new PlaneGeometry(w, h, segW, segH), tileU, tileV);
}

export interface TacticalMaterialPalette {
  // Weapon & First-Person Arms
  gunmetal: MeshPhysicalMaterial;
  gunTitanium: MeshPhysicalMaterial;
  polymer: MeshStandardMaterial;
  carbonRail: MeshStandardMaterial;
  brass: MeshStandardMaterial;
  opticLens: MeshPhysicalMaterial;
  reticleGlow: MeshPhysicalMaterial;
  laserBeam: MeshBasicMaterial;
  muzzleFlash: MeshBasicMaterial;
  sleeveFabric: MeshPhysicalMaterial;
  kevlarGlove: MeshStandardMaterial;
  // Environment, Cover & Organic Landscape
  asphalt: MeshStandardMaterial;
  concrete: MeshStandardMaterial;
  brick: MeshStandardMaterial;
  woodCrate: MeshStandardMaterial;
  steelOlive: MeshStandardMaterial;
  steelSlate: MeshStandardMaterial;
  steelWalkway: MeshStandardMaterial;
  hazardYellow: MeshStandardMaterial;
  hazardBarrel: MeshPhysicalMaterial;
  boulderStone: MeshStandardMaterial;
  treeBark: MeshStandardMaterial;
  foliageLeaf: MeshPhysicalMaterial;
  grassFoliage: MeshPhysicalMaterial;
  hescoFabric: MeshPhysicalMaterial;
  bunkerGlass: MeshPhysicalMaterial;
  windowGlow: MeshPhysicalMaterial;
  heliMarking: MeshStandardMaterial;
  oilDecal: MeshStandardMaterial;
  wetPuddle: MeshPhysicalMaterial;
  bulletDecal: MeshStandardMaterial;
  scorchDecal: MeshStandardMaterial;
  sandbagFabric: MeshPhysicalMaterial;
  terrainHill: MeshStandardMaterial;
  barrierStripeRed: MeshStandardMaterial;
  skylineTower: MeshStandardMaterial;
  particlePuff: DataTexture;
  // Enemy Soldiers
  uniformOlive: MeshPhysicalMaterial;
  uniformBreacher: MeshPhysicalMaterial;
  uniformHeavy: MeshStandardMaterial;
  uniformMarksman: MeshPhysicalMaterial;
  helmetArmor: MeshPhysicalMaterial;
  visorCrimson: MeshPhysicalMaterial;
  visorAmber: MeshPhysicalMaterial;
  visorCyan: MeshPhysicalMaterial;
  dispose(): void;
}

export function createTacticalMaterialPalette(): TacticalMaterialPalette {
  const mapBundles: GeneratedPbrMaterialMaps[] = [];
  const bakedBundles: BakedSurfaceTextureSet[] = [];
  const extraTextures: DataTexture[] = [];
  const materials: Array<{ dispose(): void }> = [];

  const trackMaps = (
    preset: PbrPresetId,
    size: number,
    seed: number,
    scratches = 0.25,
    dust = 0.2,
    imperfection?: {
      edgeWear?: number;
      rust?: number;
      waterStains?: number;
      fingerprints?: number;
    },
  ): GeneratedPbrMaterialMaps => {
    const maps = generatePbrMaterialMaps(preset, size, seed);
    if (scratches > 0 || dust > 0) {
      applySurfaceWearOverlay(maps, { scratches, dust, seed: seed + 17 });
    }
    if (imperfection) {
      applyImperfectionLayers(maps, {
        ...imperfection,
        seed: seed + 79,
      });
    }
    mapBundles.push(maps);
    return maps;
  };

  const trackMat = <T extends { dispose(): void }>(m: T): T => {
    materials.push(m);
    return m;
  };

  // High-resolution 256x256 PBR materials with AO, curvature edge wear, rust & micro-smudges
  const steelMaps = trackMaps('steel', 256, 101, 0.26, 0.08, {
    edgeWear: 0.42,
    rust: 0.08,
    waterStains: 0.14,
    fingerprints: 0.24,
  });
  const rawContainerSteelMaps = trackMaps('steel', 256, 1117, 0.3, 0.2, {
    edgeWear: 0.48,
    rust: 0.14,
    waterStains: 0.38,
    fingerprints: 0.1,
  });
  const rustOverlayMaps = generatePbrMaterialMaps('rust', 256, 1119);
  mapBundles.push(rustOverlayMaps);
  const containerSteelMaps = blendSurfaceTextureLayers(rawContainerSteelMaps, rustOverlayMaps, {
    mode: 'rust',
    amount: 0.42,
    heightContrast: 0.24,
    seed: 2201,
  });
  mapBundles.push(containerSteelMaps);
  const chromeMaps = trackMaps('chrome', 128, 202, 0.12, 0.04, {
    edgeWear: 0.18,
    rust: 0.02,
    waterStains: 0.08,
    fingerprints: 0.22,
  });
  const carbonMaps = trackMaps('carbon_fiber', 256, 303, 0.18, 0.1, {
    edgeWear: 0.22,
    rust: 0.0,
    waterStains: 0.08,
    fingerprints: 0.28,
  });
  const copperMaps = trackMaps('copper', 128, 404, 0.12, 0.05, {
    edgeWear: 0.28,
    rust: 0.04,
    waterStains: 0.05,
    fingerprints: 0.18,
  });
  const concreteMaps = trackMaps('concrete', 512, 505, 0.28, 0.28, {
    edgeWear: 0.08,
    rust: 0.04,
    waterStains: 0.34,
    fingerprints: 0.0,
  });
  const asphaltMaps = trackMaps('asphalt', 512, 606, 0.22, 0.24, {
    edgeWear: 0.04,
    rust: 0.02,
    waterStains: 0.26,
    fingerprints: 0.0,
  });
  const brickMaps = trackMaps('brick', 256, 707, 0.22, 0.28, {
    edgeWear: 0.18,
    rust: 0.06,
    waterStains: 0.42,
    fingerprints: 0.0,
  });
  const woodMaps = trackMaps('wood', 256, 808, 0.28, 0.22, {
    edgeWear: 0.24,
    rust: 0.04,
    waterStains: 0.26,
    fingerprints: 0.08,
  });
  const fabricMaps = trackMaps('fabric', 256, 909, 0.14, 0.24, {
    edgeWear: 0.12,
    rust: 0.0,
    waterStains: 0.16,
    fingerprints: 0.0,
  });
  const leatherMaps = trackMaps('leather', 256, 1010, 0.24, 0.16, {
    edgeWear: 0.3,
    rust: 0.0,
    waterStains: 0.12,
    fingerprints: 0.22,
  });
  const rawStoneMaps = trackMaps('stone', 256, 1212, 0.24, 0.28, {
    edgeWear: 0.22,
    rust: 0.04,
    waterStains: 0.42,
    fingerprints: 0.0,
  });
  const mossOverlayMaps = generatePbrMaterialMaps('moss', 256, 1217);
  mapBundles.push(mossOverlayMaps);
  const stoneMaps = blendSurfaceTextureLayers(rawStoneMaps, mossOverlayMaps, {
    mode: 'moss',
    amount: 0.38,
    heightContrast: 0.26,
    seed: 2207,
  });
  mapBundles.push(stoneMaps);
  const hescoMaps = trackMaps('sand', 256, 1313, 0.14, 0.26, {
    edgeWear: 0.08,
    rust: 0.0,
    waterStains: 0.28,
    fingerprints: 0.0,
  });
  const microStoneMaps = generatePbrMaterialMaps('gravel', 128, 9001);
  const microMetalMaps = generatePbrMaterialMaps('cast_iron', 128, 9002);
  mapBundles.push(microStoneMaps, microMetalMaps);

  // Blend Voronoi geological fracture AO & roughness pockets into stoneMaps
  const voronoiTex = generateVoronoiTexture(256, 256, { scale: 16, seed: 42 });
  extraTextures.push(voronoiTex);
  for (let i = 0; i < 256 * 256; i++) {
    const idx = i * 4;
    const vor = (voronoiTex.pixels[idx] ?? 128) / 255;
    const crack = Math.max(0, 1 - vor * 3.1);
    stoneMaps.ao.pixels[idx] = Math.round((stoneMaps.ao.pixels[idx] ?? 220) * (1 - crack * 0.45));
    stoneMaps.ao.pixels[idx + 1] = stoneMaps.ao.pixels[idx]!;
    stoneMaps.ao.pixels[idx + 2] = stoneMaps.ao.pixels[idx]!;
    stoneMaps.albedo.pixels[idx] = Math.round((stoneMaps.albedo.pixels[idx] ?? 140) * (1 - crack * 0.28));
    stoneMaps.albedo.pixels[idx + 1] = Math.round((stoneMaps.albedo.pixels[idx + 1] ?? 140) * (1 - crack * 0.28));
    stoneMaps.albedo.pixels[idx + 2] = Math.round((stoneMaps.albedo.pixels[idx + 2] ?? 140) * (1 - crack * 0.26));
  }

  // Heightfield-baked organic tree bark & backlit foliage textures
  const barkSize = 128;
  const barkHeight = new Float32Array(barkSize * barkSize);
  const barkHeightPx = new Uint8Array(barkSize * barkSize * 4);
  const barkAlbedoPx = new Uint8Array(barkSize * barkSize * 4);
  for (let y = 0; y < barkSize; y++) {
    for (let x = 0; x < barkSize; x++) {
      const u = x / barkSize;
      const v = y / barkSize;
      const furrow = Math.sin(u * Math.PI * 16 + fbmSimplex2D(u * 4, v * 2, { seed: 301 }) * 2.4) * 0.5 + 0.5;
      const fine = (fbmSimplex2D(u * 22, v * 8, { seed: 307 }) + 1) * 0.5;
      const h = furrow * 0.72 + fine * 0.28;
      barkHeight[y * barkSize + x] = h;
      const hByte = Math.round(Math.max(0, Math.min(1, h)) * 255);
      const i4 = (y * barkSize + x) * 4;
      barkHeightPx[i4] = hByte;
      barkHeightPx[i4 + 1] = hByte;
      barkHeightPx[i4 + 2] = hByte;
      barkHeightPx[i4 + 3] = 255;
      barkAlbedoPx[i4] = Math.round(62 + h * 46);
      barkAlbedoPx[i4 + 1] = Math.round(48 + h * 36);
      barkAlbedoPx[i4 + 2] = Math.round(35 + h * 26);
      barkAlbedoPx[i4 + 3] = 255;
    }
  }
  const barkAlbedo = new DataTexture(barkSize, barkSize, barkAlbedoPx, {
    colorSpace: 'srgb',
    wrapS: 'repeat',
    wrapT: 'repeat',
    generateMipmaps: true,
  });
  const barkHeightTex = new DataTexture(barkSize, barkSize, barkHeightPx, {
    colorSpace: 'linear',
    wrapS: 'repeat',
    wrapT: 'repeat',
  });
  const barkNormal = generateNormalMapFromHeight(barkHeightTex, 2.4);
  barkHeightTex.dispose();
  const barkBaked = bakeSurfaceMapsFromHeight(barkHeight, barkSize, {
    aoRadius: 5,
    aoStrength: 2.1,
    metalness: 0.0,
    roughnessBase: 0.88,
  });
  extraTextures.push(barkAlbedo, barkNormal);
  bakedBundles.push(barkBaked);

  const leafSize = 128;
  const leafHeight = new Float32Array(leafSize * leafSize);
  const leafHeightPx = new Uint8Array(leafSize * leafSize * 4);
  const leafAlbedoPx = new Uint8Array(leafSize * leafSize * 4);
  for (let y = 0; y < leafSize; y++) {
    for (let x = 0; x < leafSize; x++) {
      const u = x / leafSize;
      const v = y / leafSize;
      const vein = Math.abs(Math.sin((u * 8 + v * 6) * Math.PI)) * 0.45;
      const cluster = (fbmSimplex2D(u * 10, v * 10, { seed: 419 }) + 1) * 0.5;
      const h = Math.max(0, Math.min(1, cluster * 0.72 + vein * 0.28));
      leafHeight[y * leafSize + x] = h;
      const hByte = Math.round(h * 255);
      const i4 = (y * leafSize + x) * 4;
      leafHeightPx[i4] = hByte;
      leafHeightPx[i4 + 1] = hByte;
      leafHeightPx[i4 + 2] = hByte;
      leafHeightPx[i4 + 3] = 255;
      leafAlbedoPx[i4] = Math.round(52 + h * 58);
      leafAlbedoPx[i4 + 1] = Math.round(86 + h * 76);
      leafAlbedoPx[i4 + 2] = Math.round(38 + h * 34);
      leafAlbedoPx[i4 + 3] = 255;
    }
  }
  const leafAlbedo = new DataTexture(leafSize, leafSize, leafAlbedoPx, {
    colorSpace: 'srgb',
    wrapS: 'repeat',
    wrapT: 'repeat',
    generateMipmaps: true,
  });
  const leafHeightTex = new DataTexture(leafSize, leafSize, leafHeightPx, {
    colorSpace: 'linear',
    wrapS: 'repeat',
    wrapT: 'repeat',
  });
  const leafNormal = generateNormalMapFromHeight(leafHeightTex, 1.8);
  leafHeightTex.dispose();
  const leafBaked = bakeSurfaceMapsFromHeight(leafHeight, leafSize, {
    aoRadius: 4,
    aoStrength: 1.7,
    metalness: 0.0,
    roughnessBase: 0.64,
  });
  extraTextures.push(leafAlbedo, leafNormal);
  bakedBundles.push(leafBaked);

  const woodHeight = new Float32Array(128 * 128);
  const woodHeightPx = new Uint8Array(128 * 128 * 4);
  const crateAlbedoPx = new Uint8Array(128 * 128 * 4);
  for (let y = 0; y < 128; y++) {
    const v = y / 128;
    const plankPhase = (v * 5) % 1;
    const plankIdx = Math.floor(v * 5);
    const seam = plankPhase < 0.06 || plankPhase > 0.94;
    for (let x = 0; x < 128; x++) {
      const u = x / 128;
      const border = u < 0.07 || u > 0.93 || v < 0.07 || v > 0.93;
      const fiber = fbmSimplex2D(u * 26 + plankIdx * 3.1, v * 4, { seed: 733 + plankIdx }) * 0.5 + 0.5;
      const h = seam ? 0.14 : border ? 0.88 : 0.45 + fiber * 0.35;
      woodHeight[y * 128 + x] = h;
      const hb = Math.round(h * 255);
      const i4 = (y * 128 + x) * 4;
      woodHeightPx[i4] = hb; woodHeightPx[i4 + 1] = hb; woodHeightPx[i4 + 2] = hb; woodHeightPx[i4 + 3] = 255;
      const tone = seam ? 72 : border ? 148 + Math.round(fiber * 18) : 132 + Math.round(fiber * 34);
      crateAlbedoPx[i4] = tone;
      crateAlbedoPx[i4 + 1] = Math.round(tone * 0.86);
      crateAlbedoPx[i4 + 2] = Math.round(tone * 0.68);
      crateAlbedoPx[i4 + 3] = 255;
    }
  }
  const crateAlbedo = new DataTexture(128, 128, crateAlbedoPx, { colorSpace: 'srgb', wrapS: 'repeat', wrapT: 'repeat', generateMipmaps: true });
  const crateHeightTex = new DataTexture(128, 128, woodHeightPx, { colorSpace: 'linear', wrapS: 'repeat', wrapT: 'repeat' });
  const crateNormal = generateNormalMapFromHeight(crateHeightTex, 1.5);
  crateHeightTex.dispose();
  const crateBaked = bakeSurfaceMapsFromHeight(woodHeight, 128, { aoRadius: 4, aoStrength: 1.9, metalness: 0.02, roughnessBase: 0.84 });
  extraTextures.push(crateAlbedo, crateNormal);
  bakedBundles.push(crateBaked);

  // Architectural Urban Skyscraper Curtain-Wall Window Grid Texture (256x256)
  const facSize = 256;
  const facHeight = new Float32Array(facSize * facSize);
  const facHeightPx = new Uint8Array(facSize * facSize * 4);
  const facAlbedoPx = new Uint8Array(facSize * facSize * 4);
  const facOrmPx = new Uint8Array(facSize * facSize * 4);
  for (let y = 0; y < facSize; y++) {
    const v = y / facSize;
    const row = Math.floor(v * 8);
    const rv = (v * 8) % 1;
    for (let x = 0; x < facSize; x++) {
      const u = x / facSize;
      const col = Math.floor(u * 6);
      const cu = (u * 6) % 1;
      const isSpandrel = rv < 0.22 || rv > 0.95;
      const isMullion = cu < 0.14 || cu > 0.94;
      const isGlass = !isSpandrel && !isMullion;
      const h = isGlass ? 0.25 : isMullion ? 0.85 : 0.92;
      facHeight[y * facSize + x] = h;
      const hb = Math.round(h * 255);
      const i4 = (y * facSize + x) * 4;
      facHeightPx[i4] = hb; facHeightPx[i4 + 1] = hb; facHeightPx[i4 + 2] = hb; facHeightPx[i4 + 3] = 255;

      const cellRand = Math.abs(Math.sin(row * 17.3 + col * 31.7 + 9.2));
      if (isGlass) {
        const litOffice = cellRand > 0.72;
        facAlbedoPx[i4] = litOffice ? 175 : Math.round(48 + cellRand * 22);
        facAlbedoPx[i4 + 1] = litOffice ? 160 : Math.round(68 + cellRand * 26);
        facAlbedoPx[i4 + 2] = litOffice ? 124 : Math.round(92 + cellRand * 32);
        facOrmPx[i4] = 220;
        facOrmPx[i4 + 1] = 42; // low roughness glass pane
        facOrmPx[i4 + 2] = 65;
      } else {
        const stoneNoise = (fbmSimplex2D(u * 12, v * 12, { seed: 615 }) + 1) * 0.5;
        const cVal = Math.round((isMullion ? 74 : 94) + stoneNoise * 22);
        facAlbedoPx[i4] = cVal;
        facAlbedoPx[i4 + 1] = Math.round(cVal * 1.03);
        facAlbedoPx[i4 + 2] = Math.round(cVal * 1.08);
        facOrmPx[i4] = isGlass ? 220 : 185;
        facOrmPx[i4 + 1] = 210; // matte concrete spandrel
        facOrmPx[i4 + 2] = 28;
      }
      facAlbedoPx[i4 + 3] = 255;
      facOrmPx[i4 + 3] = 255;
    }
  }
  const facadeAlbedo = new DataTexture(facSize, facSize, facAlbedoPx, { colorSpace: 'srgb', wrapS: 'repeat', wrapT: 'repeat', generateMipmaps: true });
  const facadeHeightTex = new DataTexture(facSize, facSize, facHeightPx, { colorSpace: 'linear', wrapS: 'repeat', wrapT: 'repeat' });
  const facadeNormal = generateNormalMapFromHeight(facadeHeightTex, 1.9);
  facadeHeightTex.dispose();
  const facadeMr = new DataTexture(facSize, facSize, facOrmPx, { colorSpace: 'linear', wrapS: 'repeat', wrapT: 'repeat', generateMipmaps: true });
  const facadeBaked = bakeSurfaceMapsFromHeight(facHeight, facSize, { aoRadius: 3, aoStrength: 1.4, metalness: 0.25, roughnessBase: 0.45 });
  extraTextures.push(facadeAlbedo, facadeNormal, facadeMr);
  bakedBundles.push(facadeBaked);

  // Radial weathered courtyard oil spill decal texture
  const oilSize = 128;
  const oilPx = new Uint8Array(oilSize * oilSize * 4);
  for (let y = 0; y < oilSize; y++) {
    for (let x = 0; x < oilSize; x++) {
      const u = (x / (oilSize - 1)) * 2 - 1;
      const v = (y / (oilSize - 1)) * 2 - 1;
      const r = Math.hypot(u, v);
      const warp = fbmSimplex2D(u * 3.5, v * 3.5, { seed: 881 }) * 0.28;
      const alpha = Math.max(0, Math.min(1, (0.86 - (r + warp)) * 2.2));
      const i4 = (y * oilSize + x) * 4;
      oilPx[i4] = 18;
      oilPx[i4 + 1] = 20;
      oilPx[i4 + 2] = 24;
      oilPx[i4 + 3] = Math.round(alpha * 205);
    }
  }
  const oilAlbedo = new DataTexture(oilSize, oilSize, oilPx, {
    colorSpace: 'srgb',
    wrapS: 'clamp',
    wrapT: 'clamp',
  });
  extraTextures.push(oilAlbedo);

  // Soft radial feathered sprite mask for smoke wisps, sparks, dust motes, and explosions
  const puffSize = 64;
  const puffPx = new Uint8Array(puffSize * puffSize * 4);
  for (let y = 0; y < puffSize; y++) {
    const ny = (y / (puffSize - 1)) * 2 - 1;
    for (let x = 0; x < puffSize; x++) {
      const nx = (x / (puffSize - 1)) * 2 - 1;
      const dist = Math.min(1, Math.hypot(nx, ny));
      const soft = Math.pow(1 - dist, 2.35);
      const i4 = (y * puffSize + x) * 4;
      puffPx[i4] = 255;
      puffPx[i4 + 1] = 255;
      puffPx[i4 + 2] = 255;
      puffPx[i4 + 3] = Math.round(soft * 255);
    }
  }
  const particlePuff = new DataTexture(puffSize, puffSize, puffPx, {
    colorSpace: 'srgb',
    wrapS: 'clamp',
    wrapT: 'clamp',
  });
  extraTextures.push(particlePuff);

  // Wind-rippled water normal map for realistic specular rainwater puddles
  const puddleSize = 128;
  const puddleH = new Uint8Array(puddleSize * puddleSize * 4);
  for (let y = 0; y < puddleSize; y++) {
    const v = y / puddleSize;
    for (let x = 0; x < puddleSize; x++) {
      const u = x / puddleSize;
      const w = tileableFbm2D(u, v, 8, 8, { octaves: 3, seed: 941 });
      const b = Math.round(128 + (w - 0.5) * 44);
      const i4 = (y * puddleSize + x) * 4;
      puddleH[i4] = b;
      puddleH[i4 + 1] = b;
      puddleH[i4 + 2] = b;
      puddleH[i4 + 3] = 255;
    }
  }
  const puddleHeightTex = new DataTexture(puddleSize, puddleSize, puddleH, {
    colorSpace: 'linear',
    wrapS: 'repeat',
    wrapT: 'repeat',
  });
  const puddleNormal = generateNormalMapFromHeight(puddleHeightTex, 0.65);
  puddleHeightTex.dispose();
  extraTextures.push(puddleNormal);

  // Procedural normal-aligned bullet impact crater + scorch decals & brick POM heightmap
  const bulletDecalSet = generateDecalTexture('bullet_hole', 128, 61);
  const scorchDecalSet = generateDecalTexture('scorch', 128, 709);
  const brickHeightMap = extractHeightFromNormal(brickMaps.normal, 12);
  extraTextures.push(
    bulletDecalSet.map,
    bulletDecalSet.normal,
    scorchDecalSet.map,
    scorchDecalSet.normal,
    brickHeightMap,
  );

  const gunmetal = trackMat(
    new MeshPhysicalMaterial({
      color: 0x3b424c,
      map: steelMaps.albedo,
      normalMap: steelMaps.normal,
      detailNormalMap: microMetalMaps.normal,
      detailNormalScale: 8,
      detailNormalStrength: 0.55,
      metallicRoughnessMap: steelMaps.metallicRoughness,
      aoMap: steelMaps.ao,
      aoMapIntensity: 0.85,
      metalness: 0.9,
      roughness: 0.28,
      specularIntensity: 1.15,
      clearcoat: 0.26,
      clearcoatRoughness: 0.2,
      anisotropy: 0.48,
    }),
  );

  const gunTitanium = trackMat(
    new MeshPhysicalMaterial({
      color: 0xc2cbd6,
      map: chromeMaps.albedo,
      normalMap: chromeMaps.normal,
      metallicRoughnessMap: chromeMaps.metallicRoughness,
      aoMap: chromeMaps.ao,
      aoMapIntensity: 0.75,
      metalness: 0.94,
      roughness: 0.19,
      clearcoat: 0.38,
      anisotropy: 0.42,
    }),
  );

  const polymer = trackMat(
    new MeshStandardMaterial({
      color: 0x2a2f38,
      map: leatherMaps.albedo,
      normalMap: leatherMaps.normal,
      metallicRoughnessMap: leatherMaps.metallicRoughness,
      aoMap: leatherMaps.ao,
      aoMapIntensity: 0.9,
      roughness: 0.64,
      metalness: 0.08,
    }),
  );

  const carbonRail = trackMat(
    new MeshStandardMaterial({
      color: 0xf0f4f8,
      map: carbonMaps.albedo,
      normalMap: carbonMaps.normal,
      metallicRoughnessMap: carbonMaps.metallicRoughness,
      aoMap: carbonMaps.ao,
      aoMapIntensity: 0.88,
      metalness: 0.44,
      roughness: 0.36,
    }),
  );

  const brass = trackMat(
    new MeshStandardMaterial({
      color: 0xd9a84c,
      map: copperMaps.albedo,
      normalMap: copperMaps.normal,
      metallicRoughnessMap: copperMaps.metallicRoughness,
      aoMap: copperMaps.ao,
      aoMapIntensity: 0.75,
      metalness: 0.94,
      roughness: 0.2,
    }),
  );

  const opticLens = trackMat(
    new MeshPhysicalMaterial({
      color: 0x52c7ff,
      alphaMode: 'blend',
      opacity: 0.26,
      roughness: 0.04,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      iridescence: 0.72,
      ior: 1.52,
    }),
  );

  const reticleGlow = trackMat(
    new MeshPhysicalMaterial({
      color: 0xff3b2f,
      emissive: 0xff2a1e,
      emissiveIntensity: 3.8,
      roughness: 0.15,
    }),
  );

  const laserBeam = trackMat(
    new MeshBasicMaterial({
      color: 0xff3030,
      alphaMode: 'blend',
      opacity: 0.72,
    }),
  );

  const muzzleFlash = trackMat(
    new MeshBasicMaterial({
      color: 0xffb347,
      alphaMode: 'blend',
      opacity: 0.92,
      side: 'double',
    }),
  );

  const sleeveFabric = trackMat(
    new MeshPhysicalMaterial({
      color: 0x56644a,
      map: fabricMaps.albedo,
      normalMap: fabricMaps.normal,
      metallicRoughnessMap: fabricMaps.metallicRoughness,
      aoMap: fabricMaps.ao,
      aoMapIntensity: 0.9,
      roughness: 0.86,
      metalness: 0.04,
      sheen: 0.48,
      sheenRoughness: 0.65,
      sheenColor: 0xc2c8ae,
      subsurface: 0.18,
      subsurfaceColor: 0x6b7454,
    }),
  );

  const kevlarGlove = trackMat(
    new MeshStandardMaterial({
      color: 0x2c2a27,
      map: leatherMaps.albedo,
      normalMap: leatherMaps.normal,
      metallicRoughnessMap: leatherMaps.metallicRoughness,
      aoMap: leatherMaps.ao,
      aoMapIntensity: 0.88,
      roughness: 0.58,
      metalness: 0.08,
    }),
  );

  const asphalt = trackMat(
    new MeshStandardMaterial({
      color: 0x7c848d,
      map: asphaltMaps.albedo,
      normalMap: asphaltMaps.normal,
      normalScale: [0.42, 0.42],
      detailNormalMap: microStoneMaps.normal,
      detailNormalScale: 10,
      detailNormalStrength: 0.65,
      metallicRoughnessMap: asphaltMaps.metallicRoughness,
      aoMap: asphaltMaps.ao,
      aoMapIntensity: 0.94,
      roughness: 0.86,
      metalness: 0.05,
      specularIntensity: 0.9,
    }),
  );

  const concrete = trackMat(
    new MeshStandardMaterial({
      color: 0xd0d5dc,
      map: concreteMaps.albedo,
      normalMap: concreteMaps.normal,
      detailNormalMap: microStoneMaps.normal,
      detailNormalScale: 7,
      detailNormalStrength: 0.58,
      metallicRoughnessMap: concreteMaps.metallicRoughness,
      aoMap: concreteMaps.ao,
      aoMapIntensity: 0.95,
      roughness: 0.86,
      metalness: 0.04,
      specularIntensity: 0.8,
    }),
  );

  const brick = trackMat(
    new MeshStandardMaterial({
      color: 0xdccbc0,
      map: brickMaps.albedo,
      normalMap: brickMaps.normal,
      heightMap: brickHeightMap,
      parallaxScale: 0.028,
      parallaxSteps: 8,
      metallicRoughnessMap: brickMaps.metallicRoughness,
      aoMap: brickMaps.ao,
      aoMapIntensity: 0.95,
      roughness: 0.84,
      metalness: 0.04,
    }),
  );

  const woodCrate = trackMat(
    new MeshStandardMaterial({
      color: 0xbca886,
      map: crateAlbedo,
      normalMap: crateNormal,
      normalScale: [0.7, 0.7],
      metallicRoughnessMap: crateBaked.orm,
      aoMap: crateBaked.ao,
      aoMapIntensity: 0.92,
      roughness: 0.85,
      metalness: 0.03,
    }),
  );

  const skylineTower = trackMat(
    new MeshStandardMaterial({
      color: 0xd0d9e4,
      map: facadeAlbedo,
      normalMap: facadeNormal,
      metallicRoughnessMap: facadeMr,
      aoMap: facadeBaked.ao,
      aoMapIntensity: 0.9,
      roughness: 0.9,
      metalness: 0.38,
    }),
  );

  const steelOlive = trackMat(
    new MeshStandardMaterial({
      color: 0x526448,
      map: containerSteelMaps.albedo,
      normalMap: containerSteelMaps.normal,
      metallicRoughnessMap: containerSteelMaps.metallicRoughness,
      aoMap: containerSteelMaps.ao,
      aoMapIntensity: 0.92,
      roughness: 0.52,
      metalness: 0.5,
    }),
  );

  const steelSlate = trackMat(
    new MeshStandardMaterial({
      color: 0x3e526b,
      map: containerSteelMaps.albedo,
      normalMap: containerSteelMaps.normal,
      metallicRoughnessMap: containerSteelMaps.metallicRoughness,
      aoMap: containerSteelMaps.ao,
      aoMapIntensity: 0.92,
      roughness: 0.5,
      metalness: 0.52,
    }),
  );

  const steelWalkway = trackMat(
    new MeshStandardMaterial({
      color: 0x767f8a,
      map: steelMaps.albedo,
      normalMap: steelMaps.normal,
      metallicRoughnessMap: steelMaps.metallicRoughness,
      aoMap: steelMaps.ao,
      aoMapIntensity: 0.88,
      roughness: 0.42,
      metalness: 0.8,
    }),
  );

  const hazardYellow = trackMat(
    new MeshStandardMaterial({
      color: 0xe2a228,
      map: containerSteelMaps.albedo,
      normalMap: containerSteelMaps.normal,
      metallicRoughnessMap: containerSteelMaps.metallicRoughness,
      aoMap: containerSteelMaps.ao,
      aoMapIntensity: 0.85,
      roughness: 0.48,
      metalness: 0.36,
    }),
  );

  const hazardBarrel = trackMat(
    new MeshPhysicalMaterial({
      color: 0xd42b26,
      map: containerSteelMaps.albedo,
      normalMap: containerSteelMaps.normal,
      metallicRoughnessMap: containerSteelMaps.metallicRoughness,
      aoMap: containerSteelMaps.ao,
      aoMapIntensity: 0.88,
      roughness: 0.36,
      metalness: 0.58,
      clearcoat: 0.42,
      clearcoatRoughness: 0.25,
    }),
  );

  const boulderStone = trackMat(
    new MeshStandardMaterial({
      color: 0x9aa0a6,
      map: stoneMaps.albedo,
      normalMap: stoneMaps.normal,
      detailNormalMap: microStoneMaps.normal,
      detailNormalScale: 9,
      detailNormalStrength: 0.68,
      metallicRoughnessMap: stoneMaps.metallicRoughness,
      aoMap: stoneMaps.ao,
      aoMapIntensity: 0.96,
      triplanar: true,
      triplanarScale: 0.55,
      roughness: 0.88,
      metalness: 0.04,
      specularIntensity: 0.72,
    }),
  );

  const treeBark = trackMat(
    new MeshStandardMaterial({
      color: 0xc2b2a2,
      map: barkAlbedo,
      normalMap: barkNormal,
      metallicRoughnessMap: barkBaked.orm,
      aoMap: barkBaked.ao,
      aoMapIntensity: 0.95,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );

  const foliageLeaf = trackMat(
    new MeshPhysicalMaterial({
      color: 0x98bd76,
      map: leafAlbedo,
      normalMap: leafNormal,
      metallicRoughnessMap: leafBaked.orm,
      aoMap: leafBaked.ao,
      aoMapIntensity: 0.9,
      roughness: 0.68,
      metalness: 0.02,
      subsurface: 0.58,
      subsurfaceColor: 0x7cb840,
    }),
  );

  const grassFoliage = trackMat(
    new MeshPhysicalMaterial({
      color: 0x8fb862,
      roughness: 0.58,
      metalness: 0.0,
      subsurface: 0.65,
      subsurfaceColor: 0x9cd656,
      sheen: 0.28,
      sheenRoughness: 0.65,
      sheenColor: 0xd9ecae,
      side: 'double',
    }),
  );

  const hescoFabric = trackMat(
    new MeshPhysicalMaterial({
      color: 0x9b8d74,
      map: hescoMaps.albedo,
      normalMap: hescoMaps.normal,
      detailNormalMap: microStoneMaps.normal,
      detailNormalScale: 12,
      detailNormalStrength: 0.5,
      metallicRoughnessMap: hescoMaps.metallicRoughness,
      aoMap: hescoMaps.ao,
      aoMapIntensity: 0.96,
      roughness: 0.94,
      metalness: 0.02,
      specularIntensity: 0.68,
      sheen: 0.22,
      sheenRoughness: 0.82,
      sheenColor: 0xc8bca2,
    }),
  );

  const bunkerGlass = trackMat(
    createUniversalMaterial('clear_glass', {
      color: 0x3b6c88,
      opacity: 0.44,
      roughness: 0.06,
      metalness: 0.14,
      clearcoatRoughness: 0.04,
    }),
  );

  const windowGlow = trackMat(
    new MeshPhysicalMaterial({
      color: 0xf7cf86,
      emissive: 0xffb347,
      emissiveIntensity: 1.65,
      roughness: 0.18,
      metalness: 0.2,
    }),
  );

  const heliMarking = trackMat(
    new MeshStandardMaterial({
      color: 0xe6e8ec,
      map: concreteMaps.albedo,
      normalMap: concreteMaps.normal,
      metallicRoughnessMap: concreteMaps.metallicRoughness,
      aoMap: concreteMaps.ao,
      aoMapIntensity: 0.82,
      roughness: 0.82,
      metalness: 0.03,
    }),
  );

  const oilDecal = trackMat(
    new MeshStandardMaterial({
      color: 0xffffff,
      map: oilAlbedo,
      alphaMode: 'blend',
      roughness: 0.16,
      metalness: 0.08,
    }),
  );

  // Specular wet rainwater puddle patch catching sky/sun IBL reflections on courtyard asphalt
  const wetPuddle = trackMat(
    new MeshPhysicalMaterial({
      color: 0x3b4754,
      map: oilAlbedo,
      normalMap: puddleNormal,
      normalScale: [0.35, 0.35],
      alphaMode: 'blend',
      opacity: 0.76,
      roughness: 0.035,
      metalness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      ior: 1.33,
    }),
  );

  const bulletDecal = trackMat(
    new MeshStandardMaterial({
      color: 0xffffff,
      map: bulletDecalSet.map,
      normalMap: bulletDecalSet.normal,
      alphaMode: 'blend',
      roughness: 0.94,
      metalness: 0.02,
      side: 'double',
    }),
  );

  const scorchDecal = trackMat(
    new MeshStandardMaterial({
      color: 0xffffff,
      map: scorchDecalSet.map,
      normalMap: scorchDecalSet.normal,
      alphaMode: 'blend',
      roughness: 0.96,
      metalness: 0.01,
      side: 'double',
    }),
  );

  const sandbagFabric = trackMat(
    new MeshPhysicalMaterial({
      color: 0x8e8368,
      map: fabricMaps.albedo,
      normalMap: fabricMaps.normal,
      metallicRoughnessMap: fabricMaps.metallicRoughness,
      aoMap: fabricMaps.ao,
      aoMapIntensity: 0.94,
      roughness: 0.92,
      metalness: 0.02,
      sheen: 0.44,
      sheenRoughness: 0.75,
      sheenColor: 0xcbc2a8,
    }),
  );

  const terrainHill = trackMat(
    new MeshStandardMaterial({
      color: 0x7a8a5e,
      map: stoneMaps.albedo,
      normalMap: stoneMaps.normal,
      metallicRoughnessMap: stoneMaps.metallicRoughness,
      aoMap: stoneMaps.ao,
      aoMapIntensity: 0.9,
      triplanar: true,
      triplanarScale: 0.14,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );

  const barrierStripeRed = trackMat(
    new MeshStandardMaterial({
      color: 0xd9382c,
      map: containerSteelMaps.albedo,
      normalMap: containerSteelMaps.normal,
      metallicRoughnessMap: containerSteelMaps.metallicRoughness,
      aoMap: containerSteelMaps.ao,
      roughness: 0.44,
      metalness: 0.25,
    }),
  );

  const uniformOlive = trackMat(
    new MeshPhysicalMaterial({
      color: 0x5c6b4d,
      map: fabricMaps.albedo,
      normalMap: fabricMaps.normal,
      metallicRoughnessMap: fabricMaps.metallicRoughness,
      aoMap: fabricMaps.ao,
      aoMapIntensity: 0.9,
      roughness: 0.86,
      metalness: 0.06,
      sheen: 0.46,
      sheenRoughness: 0.68,
      sheenColor: 0xaab896,
    }),
  );

  const uniformBreacher = trackMat(
    new MeshPhysicalMaterial({
      color: 0x45353c,
      map: fabricMaps.albedo,
      normalMap: fabricMaps.normal,
      metallicRoughnessMap: fabricMaps.metallicRoughness,
      aoMap: fabricMaps.ao,
      aoMapIntensity: 0.9,
      roughness: 0.82,
      metalness: 0.12,
      sheen: 0.42,
      sheenRoughness: 0.62,
      sheenColor: 0x9e7d8a,
    }),
  );

  const uniformHeavy = trackMat(
    new MeshStandardMaterial({
      color: 0x475364,
      map: containerSteelMaps.albedo,
      normalMap: containerSteelMaps.normal,
      metallicRoughnessMap: containerSteelMaps.metallicRoughness,
      aoMap: containerSteelMaps.ao,
      aoMapIntensity: 0.92,
      roughness: 0.44,
      metalness: 0.72,
    }),
  );

  const uniformMarksman = trackMat(
    new MeshPhysicalMaterial({
      color: 0x727670,
      map: fabricMaps.albedo,
      normalMap: fabricMaps.normal,
      metallicRoughnessMap: fabricMaps.metallicRoughness,
      aoMap: fabricMaps.ao,
      aoMapIntensity: 0.9,
      roughness: 0.88,
      metalness: 0.05,
      sheen: 0.45,
      sheenRoughness: 0.7,
      sheenColor: 0xbac0b6,
    }),
  );

  const helmetArmor = trackMat(
    new MeshPhysicalMaterial({
      color: 0x2c343e,
      map: carbonMaps.albedo,
      normalMap: carbonMaps.normal,
      metallicRoughnessMap: carbonMaps.metallicRoughness,
      aoMap: carbonMaps.ao,
      aoMapIntensity: 0.92,
      roughness: 0.34,
      metalness: 0.5,
      clearcoat: 0.48,
      clearcoatRoughness: 0.2,
    }),
  );

  const visorCrimson = trackMat(
    new MeshPhysicalMaterial({
      color: 0xff4238,
      emissive: 0xe6241a,
      emissiveIntensity: 2.1,
      roughness: 0.12,
      clearcoat: 0.9,
    }),
  );

  const visorAmber = trackMat(
    new MeshPhysicalMaterial({
      color: 0xffb830,
      emissive: 0xd98a14,
      emissiveIntensity: 2.0,
      roughness: 0.12,
      clearcoat: 0.9,
    }),
  );

  const visorCyan = trackMat(
    new MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 2.2,
      roughness: 0.12,
      clearcoat: 0.9,
    }),
  );

  return {
    gunmetal,
    gunTitanium,
    polymer,
    carbonRail,
    brass,
    opticLens,
    reticleGlow,
    laserBeam,
    muzzleFlash,
    sleeveFabric,
    kevlarGlove,
    asphalt,
    concrete,
    brick,
    woodCrate,
    steelOlive,
    steelSlate,
    steelWalkway,
    hazardYellow,
    hazardBarrel,
    boulderStone,
    treeBark,
    foliageLeaf,
    grassFoliage,
    hescoFabric,
    bunkerGlass,
    windowGlow,
    heliMarking,
    oilDecal,
    wetPuddle,
    bulletDecal,
    scorchDecal,
    sandbagFabric,
    terrainHill,
    barrierStripeRed,
    skylineTower,
    particlePuff,
    uniformOlive,
    uniformBreacher,
    uniformHeavy,
    uniformMarksman,
    helmetArmor,
    visorCrimson,
    visorAmber,
    visorCyan,
    dispose() {
      for (const b of mapBundles) b.dispose();
      for (const b of bakedBundles) b.dispose();
      for (const t of extraTextures) t.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
