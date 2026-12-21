import { BoxGeometry, CylinderGeometry } from '@aether3d/geometry';
import { MeshPhysicalMaterial, MeshStandardMaterial } from '@aether3d/materials';
import { Euler, Vector3 } from '@aether3d/math';
import { Mesh, Scene } from '@aether3d/scene';
import { createBuildingFacadePbrSet, type PbrTextureSet } from './PbrTextures.js';

export interface EnvironmentAssetsHandle {
  facadePbr: PbrTextureSet;
  updateSkyColor(skyHex: number, isNight: boolean): void;
  dispose(): void;
}

/**
 * Builds a detailed architectural skyline, organic multi-cluster trees,
 * roadside guardrails, streetlamps, and a sky dome.
 */
export function buildRichEnvironment(
  scene: Scene,
  waypoints: readonly Vector3[],
  trackHalfWidth: number,
): EnvironmentAssetsHandle {
  const facadePbr = createBuildingFacadePbrSet(256);
  const buildingMat = new MeshStandardMaterial({
    color: 0xffffff,
    map: facadePbr.albedo,
    normalMap: facadePbr.normal,
    metallicRoughnessMap: facadePbr.roughness,
    roughness: 0.55,
    metalness: 0.35,
  });
  const concreteMat = new MeshStandardMaterial({ color: 0x646e7a, roughness: 0.85, metalness: 0.05 });
  const roofAccentMat = new MeshStandardMaterial({ color: 0x26303d, roughness: 0.5, metalness: 0.6 });

  // Architectural Multi-Tier City Towers with 3D Floor Ledges & Corner Pilasters
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2;
    const dist = 76 + (i % 3) * 14;
    const bx = Math.cos(angle) * dist;
    const bz = Math.sin(angle) * dist * 0.82;
    const bh = 16 + (i % 5) * 7;
    const bw = 7.5 + (i % 3) * 3;

    // Ground-floor lobby podium
    const podium = new Mesh(new BoxGeometry(bw * 1.24, 3.8, bw * 1.24), concreteMat);
    podium.position.set(bx, 1.8, bz);
    podium.castShadow = true;
    podium.receiveShadow = true;
    scene.add(podium);

    // Main glass-and-concrete tower
    const tower = new Mesh(new BoxGeometry(bw, bh, bw), buildingMat);
    tower.position.set(bx, 3.6 + bh * 0.5, bz);
    tower.castShadow = true;
    tower.receiveShadow = true;
    scene.add(tower);

    // 3D Horizontal Architectural Floor Ledges / Balconies
    for (let fy = 7.5; fy < 3.6 + bh; fy += 4.5) {
      const ledge = new Mesh(new BoxGeometry(bw * 1.07, 0.28, bw * 1.07), concreteMat);
      ledge.position.set(bx, fy, bz);
      ledge.castShadow = true;
      ledge.receiveShadow = true;
      scene.add(ledge);
    }

    // Rooftop mechanical crown & spire
    const crown = new Mesh(new BoxGeometry(bw * 0.62, 2.0, bw * 0.62), roofAccentMat);
    crown.position.set(bx, 3.6 + bh + 1.0, bz);
    crown.castShadow = true;
    scene.add(crown);
    if (i % 3 === 0) {
      const spire = new Mesh(new CylinderGeometry(0.08, 0.2, 6.0, 6), roofAccentMat);
      spire.position.set(bx, 3.6 + bh + 5.0, bz);
      scene.add(spire);
    }
  }

  // Branched Organic Trees (trunk + angled branches + irregular foliage clusters)
  const barkMat = new MeshStandardMaterial({ color: 0x4d3828, roughness: 0.92 });
  const canopyMatA = new MeshStandardMaterial({ color: 0x2d5e34, roughness: 0.84 });
  const canopyMatB = new MeshStandardMaterial({ color: 0x3b733e, roughness: 0.82 });
  const leafClusterGeo = new BoxGeometry(1.7, 0.85, 1.5);
  const trunkGeo = new CylinderGeometry(0.2, 0.36, 3.2, 8);
  const branchGeo = new CylinderGeometry(0.09, 0.16, 1.8, 6);

  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * Math.PI * 2 + 0.08;
    const dist = i % 2 === 0 ? 21 + (i % 3) * 2 : 66 + (i % 4) * 3;
    const tx = Math.cos(angle) * dist;
    const tz = Math.sin(angle) * dist * 0.7;

    const trunk = new Mesh(trunkGeo, barkMat);
    trunk.position.set(tx, 1.5, tz);
    trunk.castShadow = true;
    scene.add(trunk);

    const branchDefs: Array<[number, number, number, number, number]> = [
      [0.45, 2.8, 0.2, 0.55, 0.3],
      [-0.45, 2.9, -0.25, -0.5, -0.35],
      [0.15, 3.1, -0.45, 0.25, -0.55],
    ];
    for (const [bx, by, bz, rx, rz] of branchDefs) {
      const br = new Mesh(branchGeo, barkMat);
      br.position.set(tx + bx, by, tz + bz);
      br.setRotationFromEuler(new Euler(rx, 0, rz));
      br.castShadow = true;
      scene.add(br);
    }

    const clusters: Array<[number, number, number, number, number]> = [
      [0, 4.1, 0, 1.35, 0.2],
      [-1.05, 3.4, 0.55, 1.05, 0.8],
      [1.05, 3.5, -0.5, 1.1, 1.4],
      [0.35, 3.6, 0.95, 0.95, 2.1],
      [-0.25, 4.75, -0.3, 0.92, 0.5],
    ];
    clusters.forEach(([ox, oy, oz, s, yaw], idx) => {
      const leaf = new Mesh(leafClusterGeo, idx % 2 === 0 ? canopyMatA : canopyMatB);
      leaf.position.set(tx + ox, oy, tz + oz);
      leaf.scale.set(s, s * 0.9, s);
      leaf.setRotationFromEuler(new Euler(0.12 * (idx % 2 === 0 ? 1 : -1), yaw, 0.1));
      leaf.castShadow = true;
      leaf.receiveShadow = true;
      scene.add(leaf);
    });
  }

  // Roadside Steel Guardrails & Tall Streetlamps along the circuit
  const railMat = new MeshStandardMaterial({ color: 0xb8c2cc, roughness: 0.38, metalness: 0.78 });
  const lampPostMat = new MeshStandardMaterial({ color: 0x2b3440, roughness: 0.45, metalness: 0.7 });
  const lampBulbMat = new MeshPhysicalMaterial({
    color: 0xfff3d6,
    emissive: 0xffdf9a,
    emissiveIntensity: 0.35,
  });

  const n = waypoints.length;
  for (let i = 0; i < n; i++) {
    const a = waypoints[i]!;
    const b = waypoints[(i + 1) % n]!;
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    const segLen = a.distanceTo(b) + 0.6;
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    // Outer guardrail
    const rail = new Mesh(new BoxGeometry(0.14, 0.42, segLen), railMat);
    rail.position.set(mid.x + rightX * (trackHalfWidth + 1.15), 0.58, mid.z + rightZ * (trackHalfWidth + 1.15));
    rail.setRotationFromEuler(new Euler(0, yaw, 0));
    rail.castShadow = true;
    scene.add(rail);

    // Streetlamps every 2nd segment
    if (i % 2 === 0) {
      const lx = mid.x + rightX * (trackHalfWidth + 1.45);
      const lz = mid.z + rightZ * (trackHalfWidth + 1.45);
      const pole = new Mesh(new CylinderGeometry(0.08, 0.12, 5.4, 8), lampPostMat);
      pole.position.set(lx, 2.7, lz);
      pole.castShadow = true;
      const arm = new Mesh(new BoxGeometry(1.5, 0.1, 0.12), lampPostMat);
      arm.position.set(lx - rightX * 0.7, 5.35, lz - rightZ * 0.7);
      arm.setRotationFromEuler(new Euler(0, yaw, 0));
      const bulb = new Mesh(new BoxGeometry(0.45, 0.08, 0.22), lampBulbMat);
      bulb.position.set(lx - rightX * 1.25, 5.28, lz - rightZ * 1.25);
      bulb.setRotationFromEuler(new Euler(0, yaw, 0));
      scene.add(pole, arm, bulb);
    }
  }

  return {
    facadePbr,
    updateSkyColor(_skyHex: number, isNight: boolean) {
      lampBulbMat.emissiveIntensity = isNight ? 2.8 : 0.35;
    },
    dispose() {
      facadePbr.dispose();
      buildingMat.dispose();
      concreteMat.dispose();
      roofAccentMat.dispose();
      barkMat.dispose();
      canopyMatA.dispose();
      canopyMatB.dispose();
      railMat.dispose();
      lampPostMat.dispose();
      lampBulbMat.dispose();
    },
  };
}
