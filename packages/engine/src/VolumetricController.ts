import { HemisphereLight } from '@aether3d/lighting';
import { Color, Vector3, lerp } from '@aether3d/math';
import type {
  VolumetricFogPass,
  VolumetricPassTelemetry,
  VolumetricQualityPreset,
} from '@aether3d/postprocessing';
import {
  AmbientLight,
  DirectionalLight,
  FogVolume,
  Scene,
  VOLUMETRIC_PRESETS,
  type FogVolumeOptions,
  type VolumetricPresetId,
  type VolumetricPresetSpec,
} from '@aether3d/scene';
import type { TimeOfDayPreset, WeatherCondition } from './WeatherController.js';

export interface VolumetricAtmosphereControllerOptions {
  readonly scene: Scene;
  readonly pass?: VolumetricFogPass | null;
  readonly sunLight?: DirectionalLight | null;
  readonly ambientLight?: AmbientLight | null;
  readonly hemisphereLight?: HemisphereLight | null;
  readonly initialPreset?: VolumetricPresetId;
  readonly quality?: VolumetricQualityPreset;
  readonly transitionSpeed?: number;
}

export interface ExplosionVolumeOptions {
  readonly baseRadius?: number;
  readonly maxRadius?: number;
  readonly durationSeconds?: number;
  readonly smokeDensity?: number;
  readonly fireColor?: number;
  readonly smokeColor?: number;
  readonly riseSpeed?: number;
}

export interface ParticlePlumeOptions {
  readonly position: Vector3;
  readonly radius?: number;
  readonly height?: number;
  readonly density?: number;
  readonly color?: number;
  readonly emissionColor?: number;
  readonly emissionStrength?: number;
  readonly riseSpeed?: number;
}

export interface VolumetricPlumeHandle {
  readonly volume: FogVolume;
  setEmissionStrength(strength: number): void;
  setDensity(density: number): void;
  dispose(): void;
}

interface ActiveExplosionPlume {
  readonly volume: FogVolume;
  readonly origin: Vector3;
  age: number;
  readonly duration: number;
  readonly baseRadius: number;
  readonly maxRadius: number;
  readonly smokeDensity: number;
  readonly riseSpeed: number;
}

const WEATHER_TO_VOLUMETRIC_PRESET: Record<WeatherCondition, VolumetricPresetId> = {
  clear: 'clear_atmosphere',
  overcast: 'heavy_urban_fog',
  rain: 'rainy_atmosphere',
  heavy_rain: 'rainy_atmosphere',
  thunderstorm: 'night_fog',
  fog: 'morning_mist',
  snow: 'mountain_fog',
};

/**
 * Unified developer and AI-agent controller coordinating 3D volumetric fog, atmospheric
 * Rayleigh/Mie scattering, cloud shadows, local FogVolumes, explosion/smoke plumes, and quality scaling.
 */
export class VolumetricAtmosphereController {
  readonly scene: Scene;
  readonly pass: VolumetricFogPass | null;
  readonly sunLight: DirectionalLight | null;
  readonly ambientLight: AmbientLight | null;
  readonly hemisphereLight: HemisphereLight | null;

  private activePresetId: VolumetricPresetId;
  private targetPreset: VolumetricPresetSpec;
  private quality: VolumetricQualityPreset;
  private transitionSpeed: number;
  private readonly managedVolumes: FogVolume[] = [];
  private readonly activePlumes: ActiveExplosionPlume[] = [];
  private readonly tmpColorA = new Color();
  private readonly tmpColorB = new Color();
  private readonly tmpDir = new Vector3();
  private transitionProgress = 1;
  private customSunOverride = false;
  private disposed = false;

  constructor(options: VolumetricAtmosphereControllerOptions) {
    this.scene = options.scene;
    this.pass = options.pass ?? null;
    this.sunLight = options.sunLight ?? null;
    this.ambientLight = options.ambientLight ?? null;
    this.hemisphereLight = options.hemisphereLight ?? null;
    this.activePresetId = options.initialPreset ?? 'clear_atmosphere';
    this.targetPreset = VOLUMETRIC_PRESETS[this.activePresetId];
    this.quality = options.quality ?? this.pass?.quality ?? 'high';
    this.transitionSpeed = Math.max(0.15, options.transitionSpeed ?? 2.2);

    this.scene.volumetricLighting.enabled = true;
    this.scene.volumetricLighting.disableForwardFog = Boolean(this.pass?.enabled);
    if (this.pass) {
      this.pass.setQuality(this.quality);
    }
    this.applyPreset(this.activePresetId, true);
  }

  get presetId(): VolumetricPresetId {
    return this.activePresetId;
  }

  get qualityPreset(): VolumetricQualityPreset {
    return this.quality;
  }

  setTransitionSpeed(speed: number): this {
    this.transitionSpeed = Math.max(0.1, speed);
    return this;
  }

  setQuality(quality: VolumetricQualityPreset): this {
    this.quality = quality;
    if (this.pass) {
      this.pass.setQuality(quality);
    }
    return this;
  }

  applyPreset(presetId: VolumetricPresetId, immediate = false): this {
    this.activePresetId = presetId;
    this.targetPreset = VOLUMETRIC_PRESETS[presetId];
    this.customSunOverride = false;
    if (immediate) {
      this.applyImmediate(this.targetPreset);
      this.transitionProgress = 1;
    } else {
      this.transitionProgress = 0;
    }
    return this;
  }

  syncWithWeather(condition: WeatherCondition, timeOfDay: TimeOfDayPreset = 'day', immediate = false): this {
    let targetId = WEATHER_TO_VOLUMETRIC_PRESET[condition];
    if (condition === 'clear' && (timeOfDay === 'dawn' || timeOfDay === 'golden_hour')) {
      targetId = 'morning_mist';
    } else if (timeOfDay === 'night' && condition !== 'snow') {
      targetId = 'night_fog';
    } else if (condition === 'fog' && timeOfDay === 'day') {
      targetId = 'heavy_urban_fog';
    }
    return this.applyPreset(targetId, immediate);
  }

  /**
   * Positions directional sunlight & derives physically coherent atmospheric scattering palette
   * across elevation and azimuth angles.
   */
  setTimeOfDay(elevationDegrees: number, azimuthDegrees: number): this {
    this.customSunOverride = true;
    const elevRad = (Math.max(-10, Math.min(89, elevationDegrees)) * Math.PI) / 180;
    const azimRad = (azimuthDegrees * Math.PI) / 180;
    const cosE = Math.cos(elevRad);
    const radius = 52;
    const sx = Math.sin(azimRad) * cosE * radius;
    const sy = Math.sin(elevRad) * radius;
    const sz = Math.cos(azimRad) * cosE * radius;

    if (this.sunLight) {
      this.sunLight.position.set(sx, Math.max(2, sy), sz);
      this.sunLight.lookAt(new Vector3(0, 0, 0));
      const lowSun = Math.max(0, 1 - Math.max(0, elevationDegrees) / 28);
      if (elevationDegrees < 1) {
        // Night moon light
        this.sunLight.color.setHex(0x88afff);
        this.sunLight.intensity = 0.9;
      } else {
        this.tmpColorA.setHex(0xfff1d8);
        this.tmpColorB.setHex(0xff8e47);
        this.tmpColorA.lerp(this.tmpColorB, lowSun * 0.78);
        this.sunLight.color.copy(this.tmpColorA);
        this.sunLight.intensity = lerp(3.15, 2.05, lowSun);
      }
    }

    const lowFactor = Math.max(0, 1 - Math.max(0, elevationDegrees) / 32);
    this.scene.atmosphere.turbidity = lerp(1.6, 3.6, lowFactor);
    this.scene.atmosphere.mieScale = lerp(0.85, 1.65, lowFactor);
    this.scene.atmosphere.rayleighScale = elevationDegrees < 1 ? 0.55 : lerp(1.15, 0.9, lowFactor);
    return this;
  }

  addFogVolume(options: FogVolumeOptions = {}): FogVolume {
    const volume = new FogVolume(options);
    this.scene.add(volume);
    this.managedVolumes.push(volume);
    return volume;
  }

  createGroundMist(center: readonly [number, number, number], radius = 14, height = 2.4, density = 0.048): FogVolume {
    return this.addFogVolume({
      shape: 'cylinder',
      kind: 'mist',
      size: [radius, height, radius],
      density,
      color: this.scene.fogColor ?? 0xd8e2ed,
      baseHeight: center[1] - height * 0.4,
      heightFalloff: 0.75,
      edgeFalloff: 0.55,
      noiseScale: 0.12,
      noiseIntensity: 0.6,
      noiseSpeed: [0.5, 0.06, 0.28],
    });
  }

  createSmokeVolume(center: readonly [number, number, number], radius = 4.5, density = 0.09, colorHex = 0x5c6066): FogVolume {
    const vol = this.addFogVolume({
      shape: 'sphere',
      kind: 'smoke',
      size: [radius, radius * 1.2, radius],
      density,
      color: colorHex,
      anisotropy: 0.42,
      baseHeight: center[1] - radius,
      heightFalloff: 0.14,
      edgeFalloff: 0.6,
      noiseScale: 0.22,
      noiseIntensity: 0.78,
      noiseSpeed: [0.65, 0.95, 0.35],
    });
    vol.position.set(center[0], center[1], center[2]);
    return vol;
  }

  createDustVolume(center: readonly [number, number, number], halfExtents: readonly [number, number, number], density = 0.055): FogVolume {
    const vol = this.addFogVolume({
      shape: 'box',
      kind: 'dust',
      size: halfExtents,
      density,
      color: 0xc9a87c,
      anisotropy: 0.72,
      baseHeight: center[1] - halfExtents[1],
      heightFalloff: 0.2,
      edgeFalloff: 0.5,
      noiseScale: 0.15,
      noiseIntensity: 0.62,
      noiseSpeed: [1.4, 0.18, -0.4],
    });
    vol.position.set(center[0], center[1], center[2]);
    return vol;
  }

  createCloudBank(center: readonly [number, number, number], radius = 26, height = 5.5, density = 0.065): FogVolume {
    const vol = this.addFogVolume({
      shape: 'box',
      kind: 'cloud',
      size: [radius, height, radius],
      density,
      color: 0xe8eff7,
      anisotropy: 0.74,
      baseHeight: center[1] - height,
      heightFalloff: 0.12,
      edgeFalloff: 0.7,
      noiseScale: 0.08,
      noiseIntensity: 0.72,
      noiseSpeed: [0.9, 0.03, 0.3],
    });
    vol.position.set(center[0], center[1], center[2]);
    return vol;
  }

  /**
   * Particle-to-Volume bridge: spawns a pooled dynamic volume tracking a smoke/fire plume.
   */
  bindParticlePlume(options: ParticlePlumeOptions): VolumetricPlumeHandle {
    const r = options.radius ?? 2.2;
    const h = options.height ?? 2.6;
    const vol = this.addFogVolume({
      shape: 'sphere',
      kind: 'steam',
      size: [r, h, r],
      density: options.density ?? 0.085,
      color: options.color ?? 0x7a808a,
      emissionColor: options.emissionColor ?? 0xff7b2e,
      emissionStrength: options.emissionStrength ?? 0,
      anisotropy: 0.52,
      baseHeight: options.position.y - h,
      heightFalloff: 0.12,
      edgeFalloff: 0.65,
      noiseScale: 0.28,
      noiseIntensity: 0.8,
      noiseSpeed: [0.4, options.riseSpeed ?? 0.85, 0.25],
    });
    vol.position.copy(options.position);
    return {
      volume: vol,
      setEmissionStrength: (strength: number) => {
        vol.emissionStrength = Math.max(0, strength);
      },
      setDensity: (density: number) => {
        vol.setDensity(density);
      },
      dispose: () => {
        this.removeFogVolume(vol);
      },
    };
  }

  /**
   * Spawns a transient fire-to-smoke volumetric explosion cloud synchronized with physics/particle blasts.
   */
  triggerExplosionVolume(position: Vector3, options: ExplosionVolumeOptions = {}): FogVolume {
    const baseRadius = options.baseRadius ?? 1.8;
    const maxRadius = options.maxRadius ?? 8.5;
    const duration = Math.max(0.8, options.durationSeconds ?? 5.5);
    const smokeDensity = options.smokeDensity ?? 0.16;
    const riseSpeed = options.riseSpeed ?? 1.45;
    const vol = this.addFogVolume({
      shape: 'sphere',
      kind: 'smoke',
      size: [baseRadius, baseRadius, baseRadius],
      density: smokeDensity,
      color: options.smokeColor ?? 0x3b3835,
      emissionColor: options.fireColor ?? 0xff7a22,
      emissionStrength: 1.85,
      anisotropy: 0.45,
      baseHeight: position.y - 1.2,
      heightFalloff: 0.08,
      edgeFalloff: 0.68,
      noiseScale: 0.26,
      noiseIntensity: 0.82,
      noiseSpeed: [0.55, 1.35, 0.35],
    });
    vol.position.copy(position);
    this.activePlumes.push({
      volume: vol,
      origin: position.clone(),
      age: 0,
      duration,
      baseRadius,
      maxRadius,
      smokeDensity,
      riseSpeed,
    });
    return vol;
  }

  removeFogVolume(volume: FogVolume): boolean {
    volume.parent?.remove(volume);
    const idx = this.managedVolumes.indexOf(volume);
    if (idx !== -1) this.managedVolumes.splice(idx, 1);
    return idx !== -1;
  }

  clearVolumes(): void {
    for (const v of this.managedVolumes) {
      v.parent?.remove(v);
    }
    this.managedVolumes.length = 0;
    this.activePlumes.length = 0;
  }

  update(deltaSeconds: number): void {
    if (this.disposed) return;
    const dt = Math.min(0.1, Math.max(0, deltaSeconds));
    const sv = this.scene.volumetricLighting;
    sv.disableForwardFog = Boolean(this.pass?.enabled);
    this.scene.weatherTime += dt;

    if (this.transitionProgress < 1) {
      const blend = 1 - Math.exp(-this.transitionSpeed * dt);
      const t = this.targetPreset;
      this.transitionProgress = Math.min(1, this.transitionProgress + dt * this.transitionSpeed * 0.45);

      sv.density = lerp(sv.density, t.density, blend);
      sv.baseHeight = lerp(sv.baseHeight, t.baseHeight, blend);
      sv.heightFalloff = lerp(sv.heightFalloff, t.heightFalloff, blend);
      sv.layerDensity = lerp(sv.layerDensity, t.layerDensity, blend);
      sv.layerHeight = lerp(sv.layerHeight, t.layerHeight, blend);
      sv.anisotropy = lerp(sv.anisotropy, t.anisotropy, blend);
      sv.noiseScale = lerp(sv.noiseScale, t.noiseScale, blend);
      sv.noiseIntensity = lerp(sv.noiseIntensity, t.noiseIntensity, blend);
      sv.windVelocity = [
        lerp(sv.windVelocity[0], t.windVelocity[0], blend),
        lerp(sv.windVelocity[1], t.windVelocity[1], blend),
        lerp(sv.windVelocity[2], t.windVelocity[2], blend),
      ];
      sv.sunScatterStrength = lerp(sv.sunScatterStrength, t.sunScatterStrength, blend);
      sv.pointLightScatterStrength = lerp(sv.pointLightScatterStrength, t.pointLightScatterStrength, blend);
      sv.spotLightScatterStrength = lerp(sv.spotLightScatterStrength, t.spotLightScatterStrength, blend);
      sv.absorptionCoefficient = lerp(sv.absorptionCoefficient, t.absorptionCoefficient, blend);

      const atm = this.scene.atmosphere;
      atm.rayleighScale = lerp(atm.rayleighScale, t.rayleighScale, blend);
      atm.mieScale = lerp(atm.mieScale, t.mieScale, blend);
      atm.turbidity = lerp(atm.turbidity, t.turbidity, blend);
      atm.cloudCoverage = lerp(atm.cloudCoverage, t.cloudCoverage, blend);
      atm.cloudDensity = lerp(atm.cloudDensity, t.cloudDensity, blend);
      atm.cloudShadowStrength = lerp(atm.cloudShadowStrength, t.cloudShadowStrength, blend);

      this.scene.fogColor = this.blendHex(this.scene.fogColor, t.fogHex, blend);
      this.scene.backgroundColor = this.blendHex(this.scene.backgroundColor, t.skyHex, blend);
      this.scene.fogDensity = lerp(this.scene.fogDensity, t.density * 0.45, blend);

      if (this.sunLight && !this.customSunOverride) {
        this.tmpColorB.setHex(t.sunHex);
        this.sunLight.color.lerp(this.tmpColorB, blend);
        this.sunLight.intensity = lerp(this.sunLight.intensity, t.sunIntensity, blend);
        this.tmpDir.set(
          lerp(this.sunLight.position.x, t.sunDir[0], blend),
          lerp(this.sunLight.position.y, t.sunDir[1], blend),
          lerp(this.sunLight.position.z, t.sunDir[2], blend),
        );
        this.sunLight.position.copy(this.tmpDir);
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
      }
    }

    if (this.pass) {
      this.syncPassFields();
    }

    // Animate transient explosion/smoke plumes
    for (let i = this.activePlumes.length - 1; i >= 0; i--) {
      const plume = this.activePlumes[i]!;
      plume.age += dt;
      if (plume.age >= plume.duration) {
        this.removeFogVolume(plume.volume);
        this.activePlumes.splice(i, 1);
        continue;
      }
      const life = plume.age / plume.duration;
      const expand = 1 - (1 - life) * (1 - life);
      const radius = lerp(plume.baseRadius, plume.maxRadius, expand);
      plume.volume.size.set(radius, radius * (0.9 + life * 0.4), radius);
      plume.volume.position.set(
        plume.origin.x + sv.windVelocity[0] * plume.age * 0.4,
        plume.origin.y + plume.riseSpeed * plume.age,
        plume.origin.z + sv.windVelocity[2] * plume.age * 0.4,
      );
      plume.volume.emissionStrength = Math.max(0, 1.85 * Math.exp(-life * 6.5));
      const fadeDensity = life < 0.2 ? lerp(plume.smokeDensity * 0.5, plume.smokeDensity, life / 0.2) : plume.smokeDensity * (1 - (life - 0.2) / 0.8);
      plume.volume.density = Math.max(0.002, fadeDensity);
    }
  }

  getStats(): {
    preset: VolumetricPresetId;
    quality: VolumetricQualityPreset;
    managedVolumes: number;
    activePlumes: number;
    passTelemetry: VolumetricPassTelemetry | null;
  } {
    return {
      preset: this.activePresetId,
      quality: this.quality,
      managedVolumes: this.managedVolumes.length,
      activePlumes: this.activePlumes.length,
      passTelemetry: this.pass ? this.pass.getTelemetry() : null,
    };
  }

  dispose(): void {
    this.disposed = true;
    this.clearVolumes();
  }

  private applyImmediate(t: VolumetricPresetSpec): void {
    const sv = this.scene.volumetricLighting;
    sv.density = t.density;
    sv.baseHeight = t.baseHeight;
    sv.heightFalloff = t.heightFalloff;
    sv.layerDensity = t.layerDensity;
    sv.layerHeight = t.layerHeight;
    sv.anisotropy = t.anisotropy;
    sv.noiseScale = t.noiseScale;
    sv.noiseIntensity = t.noiseIntensity;
    sv.windVelocity = [t.windVelocity[0], t.windVelocity[1], t.windVelocity[2]];
    sv.sunScatterStrength = t.sunScatterStrength;
    sv.pointLightScatterStrength = t.pointLightScatterStrength;
    sv.spotLightScatterStrength = t.spotLightScatterStrength;
    sv.absorptionCoefficient = t.absorptionCoefficient;

    const atm = this.scene.atmosphere;
    atm.rayleighScale = t.rayleighScale;
    atm.mieScale = t.mieScale;
    atm.turbidity = t.turbidity;
    atm.cloudCoverage = t.cloudCoverage;
    atm.cloudDensity = t.cloudDensity;
    atm.cloudShadowStrength = t.cloudShadowStrength;

    this.scene.fogColor = t.fogHex;
    this.scene.backgroundColor = t.skyHex;
    this.scene.fogDensity = t.density * 0.45;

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
    }
    if (this.pass) {
      this.syncPassFields();
    }
  }

  private syncPassFields(): void {
    if (!this.pass) return;
    const sv = this.scene.volumetricLighting;
    this.pass.density = sv.density;
    this.pass.baseHeight = sv.baseHeight;
    this.pass.heightFalloff = sv.heightFalloff;
    this.pass.layerDensity = sv.layerDensity;
    this.pass.layerHeight = sv.layerHeight;
    this.pass.anisotropy = sv.anisotropy;
    this.pass.noiseScale = sv.noiseScale;
    this.pass.noiseIntensity = sv.noiseIntensity;
    this.pass.windVelocity = [sv.windVelocity[0], sv.windVelocity[1], sv.windVelocity[2]];
    this.pass.sunScatterStrength = sv.sunScatterStrength;
    this.pass.pointLightScatterStrength = sv.pointLightScatterStrength;
    this.pass.spotLightScatterStrength = sv.spotLightScatterStrength;
    this.pass.absorptionCoefficient = sv.absorptionCoefficient;
    if (this.scene.fogColor !== null) {
      const hex = this.scene.fogColor;
      this.pass.fogColor = [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
    }
  }

  private blendHex(currentHex: number | null, targetHex: number, alpha: number): number {
    this.tmpColorA.setHex(currentHex ?? targetHex);
    this.tmpColorB.setHex(targetHex);
    this.tmpColorA.lerp(this.tmpColorB, alpha);
    return this.tmpColorA.getHex();
  }
}
