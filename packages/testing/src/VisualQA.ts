import { clamp } from '@aether3d/math';

export interface FrameComparisonReport {
  readonly passed: boolean;
  readonly width: number;
  readonly height: number;
  readonly totalPixels: number;
  readonly diffPixelCount: number;
  readonly diffFraction: number;
  readonly mse: number;
  readonly psnrDb: number;
  readonly meanLuminanceDelta: number;
  readonly structuralScore: number; // [0..1], combined luminance/contrast correlation
  readonly hotspotBounds: { minX: number; minY: number; maxX: number; maxY: number } | null;
}

export interface FrameComparisonOptions {
  readonly channelTolerance?: number; // [0..255], default 8
  readonly maxDiffFraction?: number; // [0..1], default 0.02
  readonly minStructuralScore?: number; // [0..1], default 0.92
}

/**
 * Quantitative RGBA pixel-difference, MSE/PSNR, and luminance/contrast structural analyzer
 * for automated visual regression testing across lighting, shadow, fog, and stylized suites.
 */
export function compareRgbaFrames(
  expected: Uint8Array,
  actual: Uint8Array,
  width: number,
  height: number,
  options: FrameComparisonOptions = {},
): FrameComparisonReport {
  const totalPixels = width * height;
  if (expected.length < totalPixels * 4 || actual.length < totalPixels * 4) {
    throw new RangeError('RGBA frame buffers must match width * height * 4 bytes.');
  }
  const tol = options.channelTolerance ?? 8;
  const maxDiffFraction = options.maxDiffFraction ?? 0.02;
  const minStructural = options.minStructuralScore ?? 0.92;

  let diffPixels = 0;
  let sqErrSum = 0;
  let lumSumExp = 0;
  let lumSumAct = 0;
  let lumDeltaSum = 0;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const r0 = expected[idx]!; const g0 = expected[idx + 1]!; const b0 = expected[idx + 2]!;
      const r1 = actual[idx]!; const g1 = actual[idx + 1]!; const b1 = actual[idx + 2]!;

      const dr = r1 - r0;
      const dg = g1 - g0;
      const db = b1 - b0;
      sqErrSum += (dr * dr + dg * dg + db * db) / 3;

      if (Math.abs(dr) > tol || Math.abs(dg) > tol || Math.abs(db) > tol) {
        diffPixels++;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }

      const l0 = 0.2126 * r0 + 0.7152 * g0 + 0.0722 * b0;
      const l1 = 0.2126 * r1 + 0.7152 * g1 + 0.0722 * b1;
      lumSumExp += l0;
      lumSumAct += l1;
      lumDeltaSum += Math.abs(l1 - l0) / 255;
    }
  }

  const meanExp = lumSumExp / Math.max(1, totalPixels);
  const meanAct = lumSumAct / Math.max(1, totalPixels);
  let varExp = 0;
  let varAct = 0;
  let covar = 0;
  for (let i = 0; i < totalPixels; i++) {
    const idx = i * 4;
    const l0 = 0.2126 * expected[idx]! + 0.7152 * expected[idx + 1]! + 0.0722 * expected[idx + 2]!;
    const l1 = 0.2126 * actual[idx]! + 0.7152 * actual[idx + 1]! + 0.0722 * actual[idx + 2]!;
    const d0 = l0 - meanExp;
    const d1 = l1 - meanAct;
    varExp += d0 * d0;
    varAct += d1 * d1;
    covar += d0 * d1;
  }
  const n = Math.max(1, totalPixels);
  varExp /= n;
  varAct /= n;
  covar /= n;
  const c1 = 6.5025; // (0.01 * 255)^2
  const c2 = 58.5225; // (0.03 * 255)^2
  const ssim =
    ((2 * meanExp * meanAct + c1) * (2 * covar + c2)) /
    ((meanExp * meanExp + meanAct * meanAct + c1) * (varExp + varAct + c2));

  const mse = sqErrSum / n;
  const psnrDb = mse <= 1e-6 ? 99 : 10 * Math.log10((255 * 255) / mse);
  const diffFraction = diffPixels / n;
  const structuralScore = clamp(ssim, 0, 1);

  return {
    passed: diffFraction <= maxDiffFraction && structuralScore >= minStructural,
    width,
    height,
    totalPixels,
    diffPixelCount: diffPixels,
    diffFraction,
    mse,
    psnrDb,
    meanLuminanceDelta: lumDeltaSum / n,
    structuralScore,
    hotspotBounds: maxX >= minX ? { minX, minY, maxX, maxY } : null,
  };
}
