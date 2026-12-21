import { BoxGeometry } from '@aether3d/geometry';
import { MeshStandardMaterial } from '@aether3d/materials';
import { Euler, Vector3 } from '@aether3d/math';
import { Mesh, Scene } from '@aether3d/scene';
import type { RoadSurfaceType } from './VehicleDynamics.js';

export type TimeOfDayMode = 'day' | 'sunrise' | 'sunset' | 'night';
export type WeatherMode = 'clear' | 'rain' | 'heavy_rain' | 'fog' | 'thunderstorm' | 'snow';

export interface EnvironmentLightingSpec {
  skyHex: number;
  ambientHex: number;
  ambientIntensity: number;
  sunHex: number;
  sunIntensity: number;
  sunPosition: [number, number, number];
  roadSurface: RoadSurfaceType;
  precipitationRate: number;
  precipitationColor: number;
  headlightsRecommended: boolean;
  windStrength: number;
}

const TIME_BASE: Record<
  TimeOfDayMode,
  { skyHex: number; ambientHex: number; ambientInt: number; sunHex: number; sunInt: number; sunPos: [number, number, number]; night: boolean }
> = {
  day: { skyHex: 0x7aa6d6, ambientHex: 0xdceeff, ambientInt: 0.45, sunHex: 0xfff3dc, sunInt: 1.75, sunPos: [45, 65, 35], night: false },
  sunrise: { skyHex: 0xd8886e, ambientHex: 0xffbfa0, ambientInt: 0.36, sunHex: 0xffaa66, sunInt: 1.55, sunPos: [65, 22, -30], night: false },
  sunset: { skyHex: 0x6f4369, ambientHex: 0xb97a95, ambientInt: 0.32, sunHex: 0xff7744, sunInt: 1.35, sunPos: [-60, 18, 35], night: false },
  night: { skyHex: 0x091124, ambientHex: 0x2a406e, ambientInt: 0.25, sunHex: 0x89aaff, sunInt: 0.65, sunPos: [-35, 55, -25], night: true },
};

export function getWeatherAndSkyConfig(
  time: TimeOfDayMode,
  weather: WeatherMode,
): EnvironmentLightingSpec {
  const base = TIME_BASE[time];
  let skyHex = base.skyHex;
  let sunIntensity = base.sunInt;
  let roadSurface: RoadSurfaceType = 'asphalt';
  let precipitationRate = 0;
  let precipitationColor = 0xa8d4ff;
  let windStrength = 0.2;

  switch (weather) {
    case 'rain':
      skyHex = base.night ? 0x070d1c : 0x526478;
      sunIntensity *= 0.68;
      roadSurface = 'wet_asphalt';
      precipitationRate = 180;
      windStrength = 0.55;
      break;
    case 'heavy_rain':
      skyHex = base.night ? 0x050914 : 0x3b4958;
      sunIntensity *= 0.48;
      roadSurface = 'wet_asphalt';
      precipitationRate = 380;
      windStrength = 0.9;
      break;
    case 'fog':
      skyHex = base.night ? 0x162032 : 0x9aa8b8;
      sunIntensity *= 0.58;
      windStrength = 0.15;
      break;
    case 'thunderstorm':
      skyHex = 0x1b2434;
      sunIntensity *= 0.38;
      roadSurface = 'wet_asphalt';
      precipitationRate = 420;
      windStrength = 1.2;
      break;
    case 'snow':
      skyHex = base.night ? 0x131d30 : 0xb8c7d8;
      sunIntensity *= 0.72;
      roadSurface = 'snow';
      precipitationRate = 210;
      precipitationColor = 0xf4f8ff;
      windStrength = 0.45;
      break;
    case 'clear':
      break;
  }

  return {
    skyHex,
    ambientHex: base.ambientHex,
    ambientIntensity: base.ambientInt,
    sunHex: base.sunHex,
    sunIntensity,
    sunPosition: base.sunPos,
    roadSurface,
    precipitationRate,
    precipitationColor,
    headlightsRecommended: base.night || weather !== 'clear',
    windStrength,
  };
}

export interface TrafficAgent {
  mesh: Mesh;
  wpIndex: number;
  speedMs: number;
  baseSpeedMs: number;
  laneOffset: number;
  kind: 'sedan' | 'bus' | 'truck';
}

export class TrafficManager {
  readonly agents: TrafficAgent[] = [];

  constructor(
    scene: Scene,
    waypoints: readonly Vector3[],
    count = 6,
  ) {
    if (waypoints.length < 4) return;
    const specs: Array<{ kind: TrafficAgent['kind']; color: number; dims: [number, number, number]; speed: number }> = [
      { kind: 'sedan', color: 0x94a3b8, dims: [1.82, 1.32, 4.3], speed: 14.5 },
      { kind: 'bus', color: 0xeab308, dims: [2.35, 2.85, 8.2], speed: 11.2 },
      { kind: 'truck', color: 0x3b82f6, dims: [2.3, 2.55, 6.4], speed: 12.6 },
    ];

    for (let i = 0; i < count; i++) {
      const s = specs[i % specs.length]!;
      const mat = new MeshStandardMaterial({ color: s.color, roughness: 0.45, metalness: 0.35 });
      const mesh = new Mesh(new BoxGeometry(s.dims[0], s.dims[1], s.dims[2]), mat);
      const wpIdx = (3 + Math.floor(((i + 1) / (count + 1)) * (waypoints.length - 4))) % waypoints.length;
      const wp = waypoints[wpIdx]!;
      mesh.position.set(wp.x, s.dims[1] * 0.5 + 0.08, wp.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      this.agents.push({
        mesh,
        wpIndex: (wpIdx + 1) % waypoints.length,
        speedMs: s.speed,
        baseSpeedMs: s.speed,
        laneOffset: i % 2 === 0 ? 3.1 : -3.1,
        kind: s.kind,
      });
    }
  }

  update(
    dt: number,
    waypoints: readonly Vector3[],
    playerX: number,
    playerZ: number,
  ): { collision: boolean; pushX: number; pushZ: number } {
    let collision = false;
    let pushX = 0;
    let pushZ = 0;
    const n = waypoints.length;
    if (n < 2) return { collision, pushX, pushZ };

    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i]!;
      const wp = waypoints[a.wpIndex]!;
      const prev = waypoints[(a.wpIndex - 1 + n) % n]!;
      const segDx = wp.x - prev.x;
      const segDz = wp.z - prev.z;
      const segLen = Math.hypot(segDx, segDz) || 1;
      const rightX = segDz / segLen;
      const rightZ = -segDx / segLen;

      const targetX = wp.x + rightX * a.laneOffset;
      const targetZ = wp.z + rightZ * a.laneOffset;
      const dx = targetX - a.mesh.position.x;
      const dz = targetZ - a.mesh.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 4.0) {
        a.wpIndex = (a.wpIndex + 1) % n;
      } else {
        // Check spacing behind other traffic or player
        let targetSpeed = a.baseSpeedMs;
        const pDist = Math.hypot(playerX - a.mesh.position.x, playerZ - a.mesh.position.z);
        if (pDist < 9.5) targetSpeed *= 0.45;
        a.speedMs += (targetSpeed - a.speedMs) * Math.min(1, dt * 4);

        const yaw = Math.atan2(dx, dz);
        a.mesh.position.x += (dx / dist) * a.speedMs * dt;
        a.mesh.position.z += (dz / dist) * a.speedMs * dt;
        a.mesh.setRotationFromEuler(new Euler(0, yaw, 0));
      }

      // Player collision check
      const cdx = playerX - a.mesh.position.x;
      const cdz = playerZ - a.mesh.position.z;
      const cDist = Math.hypot(cdx, cdz);
      const minSep = a.kind === 'bus' ? 3.2 : 2.5;
      if (cDist < minSep && cDist > 1e-4) {
        collision = true;
        pushX = cdx / cDist;
        pushZ = cdz / cDist;
      }
    }

    return { collision, pushX, pushZ };
  }
}
