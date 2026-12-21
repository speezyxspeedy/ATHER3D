import type { TextureUploadSource2D } from '@aether3d/materials';
import { Group } from './SceneNode.js';
import type { Camera } from './Camera.js';
import {
  FogVolume,
  createDefaultAtmosphereSettings,
  createDefaultVolumetricSettings,
  type AtmosphericScatteringSettings,
  type VolumetricLightingSceneSettings,
} from './Volumetric.js';

export class Scene extends Group {
  backgroundColor: number | null = 0x10141d;
  fogColor: number | null = null;
  fogDensity = 0;
  skyAtmosphere = false;
  environmentMap: TextureUploadSource2D | null = null;
  environmentIntensity = 1.0;
  weatherWetness = 0;
  weatherSnow = 0;
  weatherWind = 0.2;
  weatherTime = 0;
  atmosphere: AtmosphericScatteringSettings = createDefaultAtmosphereSettings();
  volumetricLighting: VolumetricLightingSceneSettings = createDefaultVolumetricSettings();
  activeCamera: Camera | null = null;

  getFogVolumes(activeOnly = true): FogVolume[] {
    const volumes: FogVolume[] = [];
    this.traverse((node) => {
      if (node instanceof FogVolume && (!activeOnly || (node.visible && node.enabled))) {
        volumes.push(node);
      }
    });
    return volumes;
  }
}
