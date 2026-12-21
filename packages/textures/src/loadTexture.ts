import { DataTexture, FloatDataTexture, type Texture2DOptions } from './Texture2D.js';

export async function loadTexture(
  source: string | URL | Blob,
  options: Texture2DOptions = {},
): Promise<DataTexture | FloatDataTexture> {
  let blob: Blob;
  if (source instanceof Blob) {
    blob = source;
  } else {
    const response = await fetch(source);
    if (!response.ok) {
      throw new Error(`Image texture request failed (${response.status} ${response.statusText}) for "${source}".`);
    }
    blob = await response.blob();
  }
  const encoded = new Uint8Array(await blob.arrayBuffer());
  if (isRadianceHdr(encoded)) return decodeRadianceHdr(encoded, options);
  if (typeof createImageBitmap !== 'function') {
    throw new Error('Image texture decoding requires browser createImageBitmap support.');
  }
  const image = await createImageBitmap(blob);
  try {
    let context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (typeof OffscreenCanvas === 'function') {
      context = new OffscreenCanvas(image.width, image.height).getContext('2d');
    } else {
      context = createDomCanvas(image.width, image.height).getContext('2d');
    }
    if (!context) throw new Error('A 2D canvas context is required to decode an image texture.');
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    return new DataTexture(image.width, image.height, Uint8Array.from(pixels), {
      colorSpace: 'srgb',
      ...options,
    });
  } finally {
    image.close();
  }
}

function isRadianceHdr(bytes: Uint8Array): boolean {
  const signature = new TextDecoder().decode(bytes.subarray(0, Math.min(bytes.length, 12)));
  return signature.startsWith('#?RADIANCE') || signature.startsWith('#?RGBE');
}

function decodeRadianceHdr(bytes: Uint8Array, options: Texture2DOptions): FloatDataTexture {
  let offset = 0;
  const readLine = (): string => {
    if (offset >= bytes.length) throw new Error('Radiance HDR file ended unexpectedly.');
    const start = offset;
    while (offset < bytes.length && bytes[offset] !== 10) offset++;
    const line = new TextDecoder().decode(bytes.subarray(start, offset)).replace(/\r$/, '');
    offset++;
    return line;
  };

  const signature = readLine();
  if (signature !== '#?RADIANCE' && signature !== '#?RGBE') {
    throw new Error('Invalid Radiance HDR signature.');
  }
  let hasRgbeFormat = false;
  while (true) {
    const line = readLine();
    if (!line) break;
    if (line === 'FORMAT=32-bit_rle_rgbe') hasRgbeFormat = true;
  }
  if (!hasRgbeFormat) throw new Error('Unsupported Radiance HDR encoding; expected 32-bit_rle_rgbe.');
  const resolution = readLine().match(/^([+-])Y\s+(\d+)\s+([+-])X\s+(\d+)$/);
  if (!resolution) throw new Error('Unsupported Radiance HDR resolution or axis orientation.');
  const height = Number(resolution[2]);
  const width = Number(resolution[4]);
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width < 1 || height < 1 || width * height > 16_777_216) {
    throw new RangeError('Radiance HDR dimensions are invalid or exceed the 16-megapixel safety limit.');
  }
  if (options.colorSpace !== undefined && options.colorSpace !== 'linear') {
    throw new TypeError('Radiance HDR images must use linear color space.');
  }

  const rgba = new Float32Array(width * height * 4);
  const scanline = new Uint8Array(width * 4);
  for (let row = 0; row < height; row++) {
    if (width >= 8 && width <= 0x7fff &&
        offset + 4 <= bytes.length &&
        bytes[offset] === 2 && bytes[offset + 1] === 2 &&
        (bytes[offset + 2]! & 0x80) === 0 &&
        ((bytes[offset + 2]! << 8) | bytes[offset + 3]!) === width) {
      offset += 4;
      for (let channel = 0; channel < 4; channel++) {
        let x = 0;
        while (x < width) {
          if (offset >= bytes.length) throw new Error('Radiance HDR RLE scanline is truncated.');
          const count = bytes[offset++]!;
          if (count > 128) {
            const runLength = count - 128;
            if (runLength === 0 || x + runLength > width || offset >= bytes.length) {
              throw new Error('Radiance HDR contains an invalid RLE run.');
            }
            const value = bytes[offset++]!;
            for (let i = 0; i < runLength; i++) scanline[(x++ * 4) + channel] = value;
          } else {
            if (count === 0 || x + count > width || offset + count > bytes.length) {
              throw new Error('Radiance HDR contains an invalid RLE literal.');
            }
            for (let i = 0; i < count; i++) scanline[(x++ * 4) + channel] = bytes[offset++]!;
          }
        }
      }
    } else {
      const byteCount = width * 4;
      if (offset + byteCount > bytes.length) throw new Error('Radiance HDR pixel data is truncated.');
      scanline.set(bytes.subarray(offset, offset + byteCount));
      offset += byteCount;
      if (scanline[0] === 1 && scanline[1] === 1 && scanline[2] === 1) {
        throw new Error('Legacy Radiance HDR repeat-run encoding is not supported.');
      }
    }

    const y = resolution[1] === '-' ? row : height - row - 1;
    for (let x = 0; x < width; x++) {
      const destinationX = resolution[3] === '+' ? x : width - x - 1;
      const sourceOffset = x * 4;
      const destinationOffset = (y * width + destinationX) * 4;
      const exponent = scanline[sourceOffset + 3]!;
      const scale = exponent === 0 ? 0 : 2 ** (exponent - 128) / 256;
      rgba[destinationOffset] = scanline[sourceOffset]! * scale;
      rgba[destinationOffset + 1] = scanline[sourceOffset + 1]! * scale;
      rgba[destinationOffset + 2] = scanline[sourceOffset + 2]! * scale;
      rgba[destinationOffset + 3] = 1;
    }
  }
  return new FloatDataTexture(width, height, rgba, options);
}

function createDomCanvas(width: number, height: number): HTMLCanvasElement {
  if (typeof document === 'undefined') throw new Error('Image texture decoding requires a browser canvas.');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}
