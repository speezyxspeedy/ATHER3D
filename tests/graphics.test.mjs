import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Color,
  DataTexture,
  DirectionalLight,
  FloatDataTexture,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  Scene,
  SpotLight,
  OrbitControls,
  RenderTarget2D,
  UNIVERSAL_MATERIAL_CATALOG,
  createUniversalMaterial,
  loadTexture,
} from '../packages/engine/dist/index.js';

test('textures validate pixel data and material parameters', () => {
  assert.throws(() => new DataTexture(2, 2, new Uint8Array(15)), /exactly 16 bytes/);
  const texture = new DataTexture(2, 2, new Uint8Array(16), { wrapS: 'repeat', generateMipmaps: true });
  assert.equal(texture.anisotropy, 8);
  assert.throws(() => new DataTexture(2, 2, new Uint8Array(16), { anisotropy: 32 }), /Invalid texture sampling options/);
  const material = new MeshStandardMaterial({ color: 0xabcdef, map: texture, roughness: 0.3, metalness: 0.7 });
  assert.equal(material.map, texture);
  assert.equal(material.roughness, 0.3);
  assert.equal(material.metalness, 0.7);
  assert.throws(() => { material.opacity = 1.1; }, /opacity/);
  assert.throws(() => { material.alphaMode = 'invalid'; }, /alpha mode/);
  assert.throws(() => new MeshStandardMaterial({ roughness: 1.1 }), /roughness/);
  assert.throws(() => new MeshStandardMaterial({ metalness: -0.1 }), /metalness/);

  const normalMap = new DataTexture(1, 1, new Uint8Array([128, 128, 255, 255]), { colorSpace: 'linear' });
  const normalMaterial = new MeshStandardMaterial({
    normalMap,
    normalScale: [0.5, 0.75],
    alphaMode: 'blend',
    opacity: 0.4,
  });
  assert.equal(normalMaterial.normalMap, normalMap);
  assert.deepEqual(normalMaterial.normalScale, [0.5, 0.75]);
  const metallicRoughnessMap = new DataTexture(1, 1, new Uint8Array([0, 128, 255, 255]), {
    colorSpace: 'linear',
  });
  const texturedMaterial = new MeshStandardMaterial({ metallicRoughnessMap });
  assert.equal(texturedMaterial.metallicRoughnessMap, metallicRoughnessMap);
  assert.throws(() => new MeshStandardMaterial({ metallicRoughnessMap: texture }), /linear color space/);
  assert.equal(normalMaterial.alphaMode, 'blend');
  assert.throws(() => new MeshStandardMaterial({ normalMap: texture }), /linear color space/);
  const floatTexture = new FloatDataTexture(1, 1, new Float32Array([4, 2, 1, 1]));
  assert.equal(floatTexture.dataType, 'float32');
  assert.throws(() => floatTexture.update(new Uint8Array(4)), /same element type/);
  assert.throws(() => new FloatDataTexture(1, 1, new Float32Array([Infinity, 0, 0, 1])), /finite values/);

  let disposed = 0;
  texture.onDispose(() => disposed++);
  material.dispose();
  assert.equal(texture.disposed, false);
  texture.dispose();
  texture.dispose();
  assert.equal(disposed, 1);
  assert.throws(() => texture.markNeedsUpdate(), /disposed/);
});

test('point lights validate mutable intensity and range', () => {
  const light = new PointLight(0xffcc88, 2, 8);
  assert.equal(light.intensity, 2);
  assert.equal(light.range, 8);
  assert.throws(() => { light.intensity = Number.NaN; }, /intensity/);
  assert.throws(() => { light.range = -1; }, /range/);

  const spot = new SpotLight(0xffcc88, 2, 8, Math.PI / 4, 0.3);
  assert.equal(spot.angle, Math.PI / 4);
  assert.equal(spot.penumbra, 0.3);
  assert.throws(() => { spot.angle = Math.PI; }, /angle/);
  assert.throws(() => { spot.penumbra = 2; }, /penumbra/);
});

test('shadow configuration and render-target lifetimes reject invalid states', () => {
  const light = new DirectionalLight();
  light.setShadow({ resolution: 512, size: 20, bias: 0.002 });
  assert.equal(light.shadow.resolution, 512);
  assert.equal(light.shadow.size, 20);
  assert.throws(() => light.setShadow({ resolution: 0 }), /resolution/);
  light.setShadow({ cascades: 4 });
  assert.equal(light.shadow.cascades, 4);
  assert.throws(() => light.setShadow({ cascades: 5 }), /invalid/);

  const target = new RenderTarget2D(64, 32, { colorBuffer: false, depthBuffer: true });
  assert.equal(target.width, 64);
  assert.equal(target.colorBuffer, false);
  let disposed = 0;
  target.onDispose(() => disposed++);
  target.dispose();
  target.dispose();
  assert.equal(disposed, 1);
  assert.throws(() => target.onDispose(() => {}), /disposed/);
  const colorTarget = new RenderTarget2D(8, 8);
  const targetMaterial = new MeshBasicMaterial({ map: colorTarget });
  assert.equal(targetMaterial.map, colorTarget);
  colorTarget.dispose();
  assert.throws(() => targetMaterial.setMap(colorTarget), /disposed/);
  assert.throws(() => new RenderTarget2D(0, 4), /dimensions/);
  assert.throws(() => new RenderTarget2D(4, 4, { colorBuffer: false, depthBuffer: false }), /attachment/);
});

test('image texture loader reports unavailable browser decoding instead of returning a fake texture', async () => {
  await assert.rejects(
    loadTexture(new Blob(['not an image'])),
    /createImageBitmap|image/i,
  );
});

test('Radiance HDR loader decodes flat and run-length encoded RGBE pixels to linear floats', async () => {
  const header = new TextEncoder().encode('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 1 +X 1\n');
  const flat = Uint8Array.from([...header, 128, 64, 32, 129]);
  const flatTexture = await loadTexture(new Blob([flat]));
  assert.ok(flatTexture instanceof FloatDataTexture);
  assert.deepEqual(Array.from(flatTexture.pixels), [1, 0.5, 0.25, 1]);
  assert.equal(flatTexture.colorSpace, 'linear');

  const rleHeader = new TextEncoder().encode('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 1 +X 8\n');
  const rle = Uint8Array.from([...rleHeader, 2, 2, 0, 8, 136, 128, 136, 64, 136, 32, 136, 129]);
  const rleTexture = await loadTexture(new Blob([rle]));
  assert.ok(rleTexture instanceof FloatDataTexture);
  assert.deepEqual(Array.from(rleTexture.pixels.slice(0, 4)), [1, 0.5, 0.25, 1]);
  await assert.rejects(loadTexture(new Blob([new TextEncoder().encode('#?RADIANCE\nFORMAT=bad\n\n-Y 1 +X 1\n')])), /encoding/);
});

test('orbit controls rotate, zoom, and release browser listeners', () => {
  const camera = new PerspectiveCamera();
  camera.position.set(0, 0, 5);
  const element = new EventTarget();
  element.style = { touchAction: 'pan-y' };
  element.clientHeight = 100;
  element.setPointerCapture = () => {};
  element.hasPointerCapture = () => false;
  element.releasePointerCapture = () => {};

  const controls = new OrbitControls(camera, element);
  const initialX = camera.position.x;
  const pointerDown = Object.assign(new Event('pointerdown'), {
    button: 0, pointerId: 1, clientX: 0, clientY: 0,
  });
  const pointerMove = Object.assign(new Event('pointermove'), {
    pointerId: 1, clientX: 12, clientY: 0,
  });
  element.dispatchEvent(pointerDown);
  element.dispatchEvent(pointerMove);
  assert.notEqual(camera.position.x, initialX);

  const initialDistance = camera.position.length();
  const wheel = Object.assign(new Event('wheel', { cancelable: true }), { deltaY: 100 });
  element.dispatchEvent(wheel);
  assert.ok(camera.position.length() > initialDistance);
  assert.equal(wheel.defaultPrevented, true);

  controls.dispose();
  assert.equal(element.style.touchAction, 'pan-y');
  const disposedDistance = camera.position.length();
  element.dispatchEvent(wheel);
  assert.equal(camera.position.length(), disposedDistance);
});

test('MeshStandardMaterial detailNormalMap, specularIntensity, and Universal Material Catalog modulate cleanly', () => {
  const srgbTex = new DataTexture(1, 1, new Uint8Array([128, 128, 255, 255]), { colorSpace: 'srgb' });
  const linearDetail = new DataTexture(2, 2, new Uint8Array(16).fill(128), { colorSpace: 'linear' });

  assert.throws(() => new MeshStandardMaterial({ detailNormalMap: srgbTex }), /linear color space/);
  assert.throws(() => new MeshStandardMaterial({ detailNormalScale: 0 }), /detailNormalScale/);
  assert.throws(() => new MeshStandardMaterial({ detailNormalStrength: 2.5 }), /detailNormalStrength/);
  assert.throws(() => new MeshStandardMaterial({ specularIntensity: -0.2 }), /specularIntensity/);

  const detailed = new MeshStandardMaterial({
    detailNormalMap: linearDetail,
    detailNormalScale: 8,
    detailNormalStrength: 0.75,
    specularIntensity: 1.3,
  });
  assert.equal(detailed.detailNormalMap, linearDetail);
  assert.equal(detailed.detailNormalScale, 8);
  assert.equal(detailed.detailNormalStrength, 0.75);
  assert.equal(detailed.specularIntensity, 1.3);

  assert.ok(Object.keys(UNIVERSAL_MATERIAL_CATALOG).length >= 70);
  const dryGranite = createUniversalMaterial('granite', { wetness: 0, wear: 0 });
  const wetGranite = createUniversalMaterial('granite', { wetness: 0.9, wear: 0 });
  assert.ok(wetGranite.roughness < dryGranite.roughness);
  assert.ok(wetGranite.clearcoat > dryGranite.clearcoat);

  detailed.dispose();
  dryGranite.dispose();
  wetGranite.dispose();
  srgbTex.dispose();
  linearDetail.dispose();
});

test('MeshStandardMaterial POM heightMap, triplanar, wetness, Color hex/lerp, and Scene weather properties validate cleanly', () => {
  const srgbTex = new DataTexture(1, 1, new Uint8Array([128, 128, 128, 255]), { colorSpace: 'srgb' });
  const linearHeight = new DataTexture(2, 2, new Uint8Array(16).fill(128), { colorSpace: 'linear' });

  assert.throws(() => new MeshStandardMaterial({ heightMap: srgbTex }), /linear color space/);
  assert.throws(() => new MeshStandardMaterial({ parallaxScale: 0.4 }), /parallaxScale/);
  assert.throws(() => new MeshStandardMaterial({ parallaxSteps: 1 }), /parallaxSteps/);
  assert.throws(() => new MeshStandardMaterial({ triplanarScale: 0 }), /triplanarScale/);
  assert.throws(() => new MeshStandardMaterial({ wetness: 1.5 }), /wetness/);

  const pomMat = new MeshStandardMaterial({
    heightMap: linearHeight,
    parallaxScale: 0.04,
    parallaxSteps: 12,
    triplanar: true,
    triplanarScale: 0.3,
    wetness: 0.65,
  });
  assert.equal(pomMat.heightMap, linearHeight);
  assert.equal(pomMat.parallaxScale, 0.04);
  assert.equal(pomMat.parallaxSteps, 12);
  assert.equal(pomMat.triplanar, true);
  assert.equal(pomMat.wetness, 0.65);

  const colA = new Color().setHex(0x000000);
  const colB = new Color().setHex(0xffffff);
  colA.lerp(colB, 0.5);
  assert.ok(colA.getHex() > 0x707070 && colA.getHex() < 0x909090);

  const scene = new Scene();
  scene.environmentMap = linearHeight;
  scene.environmentIntensity = 0.85;
  scene.weatherWetness = 0.7;
  scene.weatherSnow = 0.2;
  assert.equal(scene.environmentMap, linearHeight);
  assert.equal(scene.weatherWetness, 0.7);

  pomMat.dispose();
  srgbTex.dispose();
  linearHeight.dispose();
});
