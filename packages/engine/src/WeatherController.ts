import { BoxGeometry, PlaneGeometry } from '@aether3d/geometry';
import { HemisphereLight, PointLight } from '@aether3d/lighting';
import { MeshBasicMaterial } from '@aether3d/materials';
import { Color, Matrix4, Quaternion, Vector3, lerp } from '@aether3d/math';
import { AmbientLight, DirectionalLight, InstancedMesh, Scene } from '@aether3d/scene';

export type WeatherCondition = 'clear' | 'overcast' | 'rain' | 'heavy_rain' | 'thunderstorm' | 'fog' | 'snow';
export type TimeOfDayPreset = 'dawn' | 'day' | 'golden_hour' | 'dusk' | 'night';

export interface WeatherPresetSpec {
  readonly skyHex: number;
  readonly fogHex: number;
  readonly fogDensity: number;
  readonly sunHex: number;
  readonly sunIntensity: number;
  readonly ambientHex: number;
  readonly ambientIntensity: number;
  readonly hemiSkyHex: number;
  readonly hemiGroundHex: number;
  readonly hemiIntensity: number;
  readonly sunDir: readonly [number, number, number];
  readonly wetness: number;
  readonly snow: number;
  readonly windStrength: number;
  readonly precipitationRate: number; // [0..1]
  readonly precipitationKind: 'none' | 'rain' | 'snow';
  readonly lightningFrequency: number;
}

const TIME_PALETTES: Record<
  TimeOfDayPreset,
  {
    skyHex: number;
    fogHex: number;
    sunHex: number;
    sunIntensity: number;
    ambientHex: number;
    ambientIntensity: number;
    hemiSkyHex: number;
    hemiGroundHex: number;
    hemiIntensity: number;
    sunDir: readonly [number, number, number];
  }
> = {
  dawn: {
    skyHex: 0xd98f76,
    fogHex: 0xe3a893,
    sunHex: 0xffb37a,
    sunIntensity: 2.35,
    ambientHex: 0xecc4ba,
    ambientIntensity: 0.24,
    hemiSkyHex: 0xffcbb8,
    hemiGroundHex: 0x3b2f2c,
    hemiIntensity: 0.56,
    sunDir: [28, 12, -20],
  },
  day: {
    skyHex: 0x89b4db,
    fogHex: 0xa2c1dd,
    sunHex: 0xfff1d6,
    sunIntensity: 3.0,
    ambientHex: 0xd8e8fa,
    ambientIntensity: 0.22,
    hemiSkyHex: 0xb2d8ff,
    hemiGroundHex: 0x323029,
    hemiIntensity: 0.58,
    sunDir: [24, 42, 20],
  },
  golden_hour: {
    skyHex: 0xc2937d,
    fogHex: 0xd1a98e,
    sunHex: 0xffca82,
    sunIntensity: 2.85,
    ambientHex: 0xe6d3c4,
    ambientIntensity: 0.2,
    hemiSkyHex: 0xf7cfa0,
    hemiGroundHex: 0x3d3228,
    hemiIntensity: 0.52,
    sunDir: [-28, 14, -18],
  },
  dusk: {
    skyHex: 0x4c4066,
    fogHex: 0x625478,
    sunHex: 0xff7b54,
    sunIntensity: 1.55,
    ambientHex: 0x897aa8,
    ambientIntensity: 0.25,
    hemiSkyHex: 0x8d7db8,
    hemiGroundHex: 0x211e2b,
    hemiIntensity: 0.48,
    sunDir: [-26, 7, 16],
  },
  night: {
    skyHex: 0x0a1328,
    fogHex: 0x101c34,
    sunHex: 0x8ab0ff,
    sunIntensity: 0.88,
    ambientHex: 0x2c4270,
    ambientIntensity: 0.26,
    hemiSkyHex: 0x385792,
    hemiGroundHex: 0x0b101a,
    hemiIntensity: 0.42,
    sunDir: [-18, 36, -16],
  },
};

export function resolveWeatherPreset(
  time: TimeOfDayPreset,
  condition: WeatherCondition,
): WeatherPresetSpec {
  const base = TIME_PALETTES[time];
  const out: WeatherPresetSpec = {
    skyHex: base.skyHex,
    fogHex: base.fogHex,
    fogDensity: 0.0042,
    sunHex: base.sunHex,
    sunIntensity: base.sunIntensity,
    ambientHex: base.ambientHex,
    ambientIntensity: base.ambientIntensity,
    hemiSkyHex: base.hemiSkyHex,
    hemiGroundHex: base.hemiGroundHex,
    hemiIntensity: base.hemiIntensity,
    sunDir: base.sunDir,
    wetness: 0,
    snow: 0,
    windStrength: 0.22,
    precipitationRate: 0,
    precipitationKind: 'none',
    lightningFrequency: 0,
  };

  const cFog = new Color().setHex(base.fogHex);
  const cSky = new Color().setHex(base.skyHex);

  if (condition === 'overcast') {
    cSky.lerp(new Color().setHex(time === 'night' ? 0x141d2e : 0x7b8999), 0.55);
    cFog.lerp(new Color().setHex(time === 'night' ? 0x182338 : 0x8896a6), 0.6);
    return {
      ...out,
      skyHex: cSky.getHex(),
      fogHex: cFog.getHex(),
      fogDensity: 0.0075,
      sunIntensity: base.sunIntensity * 0.55,
      windStrength: 0.35,
    };
  }
  if (condition === 'rain') {
    cSky.lerp(new Color().setHex(time === 'night' ? 0x09111f : 0x4e6073), 0.72);
    cFog.lerp(new Color().setHex(time === 'night' ? 0x10192b : 0x5f7388), 0.76);
    return {
      ...out,
      skyHex: cSky.getHex(),
      fogHex: cFog.getHex(),
      fogDensity: 0.011,
      sunIntensity: base.sunIntensity * 0.45,
      wetness: 0.65,
      windStrength: 0.65,
      precipitationRate: 0.55,
      precipitationKind: 'rain',
    };
  }
  if (condition === 'heavy_rain') {
    cSky.lerp(new Color().setHex(time === 'night' ? 0x060b16 : 0x3a4756), 0.82);
    cFog.lerp(new Color().setHex(time === 'night' ? 0x0d1424 : 0x4a596a), 0.85);
    return {
      ...out,
      skyHex: cSky.getHex(),
      fogHex: cFog.getHex(),
      fogDensity: 0.016,
      sunIntensity: base.sunIntensity * 0.32,
      wetness: 0.95,
      windStrength: 1.05,
      precipitationRate: 0.95,
      precipitationKind: 'rain',
    };
  }
  if (condition === 'thunderstorm') {
    return {
      ...out,
      skyHex: time === 'night' ? 0x070b14 : 0x283344,
      fogHex: time === 'night' ? 0x0f1624 : 0x374558,
      fogDensity: 0.0185,
      sunIntensity: base.sunIntensity * 0.25,
      wetness: 1.0,
      windStrength: 1.35,
      precipitationRate: 1.0,
      precipitationKind: 'rain',
      lightningFrequency: 0.16,
    };
  }
  if (condition === 'fog') {
    cSky.lerp(new Color().setHex(time === 'night' ? 0x182338 : 0xa5b4c4), 0.8);
    cFog.lerp(new Color().setHex(time === 'night' ? 0x1d293f : 0xb2c0ce), 0.88);
    return {
      ...out,
      skyHex: cSky.getHex(),
      fogHex: cFog.getHex(),
      fogDensity: 0.026,
      sunIntensity: base.sunIntensity * 0.48,
      wetness: 0.18,
      windStrength: 0.18,
    };
  }
  if (condition === 'snow') {
    cSky.lerp(new Color().setHex(time === 'night' ? 0x162238 : 0xb5c5d8), 0.72);
    cFog.lerp(new Color().setHex(time === 'night' ? 0x1d2b44 : 0xc6d4e3), 0.8);
    return {
      ...out,
      skyHex: cSky.getHex(),
      fogHex: cFog.getHex(),
      fogDensity: 0.013,
      sunIntensity: base.sunIntensity * 0.62,
      snow: 0.88,
      windStrength: 0.55,
      precipitationRate: 0.78,
      precipitationKind: 'snow',
    };
  }
  return out;
}

export interface WeatherControllerOptions {
  readonly scene: Scene;
  readonly sunLight?: DirectionalLight;
  readonly ambientLight?: AmbientLight;
  readonly hemisphereLight?: HemisphereLight;
  readonly maxParticles?: number;
  readonly precipitationRadius?: number;
  readonly initialTime?: TimeOfDayPreset;
  readonly initialCondition?: WeatherCondition;
}

/**
 * Engine-wide dynamic atmosphere, surface wetness/puddle, snow accumulation, lightning,
 * and single-draw-call GPU-instanced precipitation controller.
 */
export class WeatherController {
  readonly scene: Scene;
  readonly sunLight: DirectionalLight | null;
  readonly ambientLight: AmbientLight | null;
  readonly hemisphereLight: HemisphereLight | null;
  readonly lightningLight: PointLight;
  readonly precipitationRadius: number;
  readonly maxParticles: number;

  private timeOfDay: TimeOfDayPreset;
  private condition: WeatherCondition;
  private transitionSpeed = 1.6;
  private targetSpec: WeatherPresetSpec;

  private rainInstanced: InstancedMesh | null = null;
  private snowInstanced: InstancedMesh | null = null;
  private rainMat: MeshBasicMaterial | null = null;
  private snowMat: MeshBasicMaterial | null = null;
  private readonly dropPositions: Float32Array;
  private readonly dropSpeeds: Float32Array;
  private lightningTimer = 4.0;
  private lightningFlash = 0;

  private readonly tmpMatrix = new Matrix4();
  private readonly tmpPos = new Vector3();
  private readonly tmpQuat = new Quaternion();
  private readonly tmpScale = new Vector3();
  private readonly tmpColorA = new Color();
  private readonly tmpColorB = new Color();
  private disposed = false;

  constructor(options: WeatherControllerOptions) {
    this.scene = options.scene;
    this.sunLight = options.sunLight ?? null;
    this.ambientLight = options.ambientLight ?? null;
    this.hemisphereLight = options.hemisphereLight ?? null;
    this.timeOfDay = options.initialTime ?? 'day';
    this.condition = options.initialCondition ?? 'clear';
    this.maxParticles = Math.max(60, Math.min(1200, options.maxParticles ?? 420));
    this.precipitationRadius = Math.max(10, options.precipitationRadius ?? 28);
    this.targetSpec = resolveWeatherPreset(this.timeOfDay, this.condition);

    this.lightningLight = new PointLight(0xdceaff, 0, 180);
    this.lightningLight.position.set(0, 48, 0);
    this.lightningLight.visible = false;
    this.scene.add(this.lightningLight);

    this.dropPositions = new Float32Array(this.maxParticles * 3);
    this.dropSpeeds = new Float32Array(this.maxParticles);
    this.initPrecipitationPools();
    this.applyImmediate();
  }

  get state(): { time: TimeOfDayPreset; condition: WeatherCondition; wetness: number; snow: number; wind: number } {
    return {
      time: this.timeOfDay,
      condition: this.condition,
      wetness: this.scene.weatherWetness,
      snow: this.scene.weatherSnow,
      wind: this.scene.weatherWind,
    };
  }

  setWeather(condition: WeatherCondition, time: TimeOfDayPreset = this.timeOfDay, immediate = false): void {
    this.condition = condition;
    this.timeOfDay = time;
    this.targetSpec = resolveWeatherPreset(time, condition);
    if (immediate) this.applyImmediate();
  }

  setTransitionSpeed(speed: number): void {
    this.transitionSpeed = Math.max(0.1, speed);
  }

  private initPrecipitationPools(): void {
    let seed = 918273;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const r = this.precipitationRadius;
    for (let i = 0; i < this.maxParticles; i++) {
      this.dropPositions[i * 3] = (rand() * 2 - 1) * r;
      this.dropPositions[i * 3 + 1] = rand() * 22;
      this.dropPositions[i * 3 + 2] = (rand() * 2 - 1) * r;
      this.dropSpeeds[i] = 0.78 + rand() * 0.44;
    }

    const rainGeo = new BoxGeometry(0.022, 0.72, 0.022);
    this.rainMat = new MeshBasicMaterial({
      color: 0xbce0ff,
      alphaMode: 'blend',
      opacity: 0.42,
      side: 'double',
    });
    this.rainInstanced = new InstancedMesh(rainGeo, this.rainMat, this.maxParticles);
    this.rainInstanced.count = 0;
    this.rainInstanced.visible = false;
    this.rainInstanced.castShadow = false;
    this.rainInstanced.receiveShadow = false;
    this.scene.add(this.rainInstanced);

    const snowGeo = new PlaneGeometry(0.11, 0.11);
    this.snowMat = new MeshBasicMaterial({
      color: 0xf4f8ff,
      alphaMode: 'blend',
      opacity: 0.78,
      side: 'double',
    });
    this.snowInstanced = new InstancedMesh(snowGeo, this.snowMat, this.maxParticles);
    this.snowInstanced.count = 0;
    this.snowInstanced.visible = false;
    this.snowInstanced.castShadow = false;
    this.snowInstanced.receiveShadow = false;
    this.scene.add(this.snowInstanced);
  }

  private applyImmediate(): void {
    const t = this.targetSpec;
    this.scene.backgroundColor = t.skyHex;
    this.scene.fogColor = t.fogHex;
    this.scene.fogDensity = t.fogDensity;
    this.scene.volumetricLighting.density = t.fogDensity;
    this.scene.atmosphere.turbidity = t.precipitationKind !== 'none' ? 3.8 : 2.1;
    this.scene.atmosphere.cloudCoverage = t.precipitationKind !== 'none' ? 0.82 : t.fogDensity > 0.015 ? 0.65 : 0.34;
    this.scene.atmosphere.cloudDensity = t.precipitationKind !== 'none' ? 0.85 : 0.5;
    this.scene.weatherWetness = t.wetness;
    this.scene.weatherSnow = t.snow;
    this.scene.weatherWind = t.windStrength;
    if (this.sunLight) {
      this.sunLight.color.setHex(t.sunHex);
      this.sunLight.intensity = t.sunIntensity;
      this.sunLight.position.set(t.sunDir[0], t.sunDir[1], t.sunDir[2]);
      this.sunLight.lookAt(new Vector3(0, 0, 0));
    }
    if (this.ambientLight) {
      this.ambientLight.color.setHex(t.ambientHex);
      this.ambientLight.intensity = t.ambientIntensity;
    }
    if (this.hemisphereLight) {
      this.hemisphereLight.color.setHex(t.hemiSkyHex);
      this.hemisphereLight.groundColor.setHex(t.hemiGroundHex);
      this.hemisphereLight.intensity = t.hemiIntensity;
    }
  }

  private blendHex(currentHex: number | null, targetHex: number, alpha: number): number {
    this.tmpColorA.setHex(currentHex ?? targetHex);
    this.tmpColorB.setHex(targetHex);
    this.tmpColorA.lerp(this.tmpColorB, alpha);
    return this.tmpColorA.getHex();
  }

  update(deltaSeconds: number, focusCenter: Vector3 = new Vector3()): void {
    if (this.disposed) return;
    const dt = Math.min(0.1, Math.max(0, deltaSeconds));
    const blend = 1 - Math.exp(-this.transitionSpeed * dt);
    const t = this.targetSpec;

    this.scene.weatherTime += dt;
    this.scene.weatherWetness = lerp(this.scene.weatherWetness, t.wetness, blend);
    this.scene.weatherSnow = lerp(this.scene.weatherSnow, t.snow, blend);
    this.scene.weatherWind = lerp(this.scene.weatherWind, t.windStrength, blend);
    this.scene.fogDensity = lerp(this.scene.fogDensity, t.fogDensity, blend);
    this.scene.volumetricLighting.density = lerp(this.scene.volumetricLighting.density, t.fogDensity, blend);
    this.scene.atmosphere.turbidity = lerp(this.scene.atmosphere.turbidity, t.precipitationKind !== 'none' ? 3.8 : 2.1, blend);
    this.scene.atmosphere.cloudCoverage = lerp(
      this.scene.atmosphere.cloudCoverage,
      t.precipitationKind !== 'none' ? 0.82 : t.fogDensity > 0.015 ? 0.65 : 0.34,
      blend,
    );
    this.scene.atmosphere.cloudDensity = lerp(this.scene.atmosphere.cloudDensity, t.precipitationKind !== 'none' ? 0.85 : 0.5, blend);
    this.scene.backgroundColor = this.blendHex(this.scene.backgroundColor, t.skyHex, blend);
    this.scene.fogColor = this.blendHex(this.scene.fogColor, t.fogHex, blend);

    // Thunderstorm lightning flash decay
    if (t.lightningFrequency > 0) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 4.8;
        this.lightningTimer = (1 / t.lightningFrequency) * (0.45 + Math.random() * 1.1);
      }
    }
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 14);
    this.lightningLight.intensity = this.lightningFlash * 35;
    this.lightningLight.visible = this.lightningLight.intensity > 0.01;
    this.lightningLight.position.set(focusCenter.x + 12, 42, focusCenter.z - 16);

    if (this.sunLight) {
      this.tmpColorB.setHex(t.sunHex);
      this.sunLight.color.lerp(this.tmpColorB, blend);
      this.sunLight.intensity = lerp(this.sunLight.intensity, t.sunIntensity, blend) + this.lightningFlash * 0.45;
      this.sunLight.position.set(
        lerp(this.sunLight.position.x, t.sunDir[0], blend),
        lerp(this.sunLight.position.y, t.sunDir[1], blend),
        lerp(this.sunLight.position.z, t.sunDir[2], blend),
      );
      this.sunLight.lookAt(new Vector3(0, 0, 0));
    }
    if (this.ambientLight) {
      this.tmpColorB.setHex(t.ambientHex);
      this.ambientLight.color.lerp(this.tmpColorB, blend);
      this.ambientLight.intensity = lerp(this.ambientLight.intensity, t.ambientIntensity, blend);
    }
    if (this.hemisphereLight) {
      this.tmpColorB.setHex(t.hemiSkyHex);
      this.hemisphereLight.color.lerp(this.tmpColorB, blend);
      this.tmpColorB.setHex(t.hemiGroundHex);
      this.hemisphereLight.groundColor.lerp(this.tmpColorB, blend);
      this.hemisphereLight.intensity = lerp(this.hemisphereLight.intensity, t.hemiIntensity, blend);
    }

    this.updatePrecipitation(dt, focusCenter, t);
  }

  private updatePrecipitation(dt: number, center: Vector3, spec: WeatherPresetSpec): void {
    if (!this.rainInstanced || !this.snowInstanced) return;
    const isRain = spec.precipitationKind === 'rain';
    const isSnow = spec.precipitationKind === 'snow';
    const activeCount = Math.round(spec.precipitationRate * this.maxParticles);

    this.rainInstanced.visible = isRain && activeCount > 0;
    this.rainInstanced.count = isRain ? activeCount : 0;
    this.snowInstanced.visible = isSnow && activeCount > 0;
    this.snowInstanced.count = isSnow ? activeCount : 0;
    if (activeCount <= 0) return;

    const r = this.precipitationRadius;
    const d2 = r * 2;
    const windX = this.scene.weatherWind * (isRain ? 5.2 : 1.6);
    const windZ = this.scene.weatherWind * (isRain ? 2.1 : 0.75);
    const fallBase = isRain ? 22.0 : 2.3;

    if (isRain) {
      const slantAngle = Math.atan2(windX, fallBase);
      this.tmpQuat.setFromAxisAngle(new Vector3(0, 0, 1), -slantAngle);
      this.tmpScale.set(1, 1, 1);
    } else {
      this.tmpQuat.setFromAxisAngle(new Vector3(0, 1, 0), this.scene.weatherTime * 0.8);
      this.tmpScale.set(1, 1, 1);
    }

    for (let i = 0; i < activeCount; i++) {
      const i3 = i * 3;
      const spd = this.dropSpeeds[i] ?? 1;
      const flutter = isSnow ? Math.sin(this.scene.weatherTime * 2.5 + i) * 0.65 * dt : 0;
      let px = this.dropPositions[i3]! + windX * spd * dt + flutter;
      let py = this.dropPositions[i3 + 1]! - fallBase * spd * dt;
      let pz = this.dropPositions[i3 + 2]! + windZ * spd * dt;

      if (py < -0.5) py += 22;
      if (px > r) px -= d2;
      else if (px < -r) px += d2;
      if (pz > r) pz -= d2;
      else if (pz < -r) pz += d2;

      this.dropPositions[i3] = px;
      this.dropPositions[i3 + 1] = py;
      this.dropPositions[i3 + 2] = pz;

      this.tmpPos.set(center.x + px, Math.max(0.2, center.y - 3 + py), center.z + pz);
      this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      if (isRain) this.rainInstanced.setMatrixAt(i, this.tmpMatrix);
      else this.snowInstanced.setMatrixAt(i, this.tmpMatrix);
    }

    if (isRain) this.rainInstanced.markInstancesDirty();
    if (isSnow) this.snowInstanced.markInstancesDirty();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.scene.remove(this.lightningLight);
    if (this.rainInstanced) {
      this.scene.remove(this.rainInstanced);
      this.rainInstanced.geometry.dispose();
    }
    if (this.snowInstanced) {
      this.scene.remove(this.snowInstanced);
      this.snowInstanced.geometry.dispose();
    }
    this.rainMat?.dispose();
    this.snowMat?.dispose();
  }
}
