import { Vector3 } from '@aether3d/math';

export type NavAreaType = 'walkable' | 'road' | 'grass' | 'shallow_water' | 'hazard';

export const DEFAULT_AREA_COSTS: Record<NavAreaType, number> = {
  road: 0.72,
  walkable: 1.0,
  grass: 1.25,
  shallow_water: 2.4,
  hazard: 6.5,
};

export interface NavMeshPolygon {
  readonly id: number;
  readonly vertices: readonly [Vector3, Vector3, Vector3];
  readonly center: Vector3;
  readonly neighbors: number[]; // length 3: neighbor poly index per edge (v0-v1, v1-v2, v2-v0), -1 if boundary
  readonly areaType: NavAreaType;
  readonly layer: number;
  blocked: boolean;
}

export interface OffMeshLink {
  readonly id: string;
  readonly fromPolyId: number;
  readonly toPolyId: number;
  readonly startPos: Vector3;
  readonly endPos: Vector3;
  readonly costMultiplier: number;
  readonly bidirectional: boolean;
}

export interface NavObstacle {
  readonly id: string;
  readonly centerX: number;
  readonly centerZ: number;
  readonly radius: number;
  active: boolean;
}

export interface CrowdAgentState {
  readonly id: string;
  readonly position: Vector3;
  readonly velocity: Vector3;
  readonly desiredVelocity: Vector3;
  readonly radius: number;
  readonly maxSpeed: number;
}

function pointInTriangleXZ(p: Vector3, a: Vector3, b: Vector3, c: Vector3): boolean {
  const v0x = c.x - a.x;
  const v0z = c.z - a.z;
  const v1x = b.x - a.x;
  const v1z = b.z - a.z;
  const v2x = p.x - a.x;
  const v2z = p.z - a.z;
  const dot00 = v0x * v0x + v0z * v0z;
  const dot01 = v0x * v1x + v0z * v1z;
  const dot02 = v0x * v2x + v0z * v2z;
  const dot11 = v1x * v1x + v1z * v1z;
  const dot12 = v1x * v2x + v1z * v2z;
  const denom = dot00 * dot11 - dot01 * dot01;
  if (Math.abs(denom) < 1e-8) return false;
  const inv = 1 / denom;
  const u = (dot11 * dot02 - dot01 * dot12) * inv;
  const v = (dot00 * dot12 - dot01 * dot02) * inv;
  return u >= -0.001 && v >= -0.001 && u + v <= 1.002;
}

function triArea2XZ(ax: number, az: number, bx: number, bz: number, cx: number, cz: number): number {
  return (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
}

function sameVertex(a: Vector3, b: Vector3): boolean {
  return Math.abs(a.x - b.x) < 1e-3 && Math.abs(a.y - b.y) < 0.25 && Math.abs(a.z - b.z) < 1e-3;
}

/**
 * Triangle Navigation Mesh supporting multi-level layers, area traversal weights,
 * dynamic obstacle carving, off-mesh links, and Simple Stupid Funnel corridor smoothing.
 */
export class NavMesh {
  readonly polygons: NavMeshPolygon[] = [];
  readonly offMeshLinks: OffMeshLink[] = [];
  private readonly obstacles = new Map<string, NavObstacle>();
  private readonly areaCosts: Record<NavAreaType, number>;

  constructor(areaCosts: Partial<Record<NavAreaType, number>> = {}) {
    this.areaCosts = { ...DEFAULT_AREA_COSTS, ...areaCosts };
  }

  /**
   * Builds a multi-triangle NavMesh cleanly from a planar/terrain grid region.
   */
  static fromGrid(
    cols: number,
    rows: number,
    cellSize: number,
    heightSampler: (wx: number, wz: number) => number = () => 0,
    areaClassifier: (wx: number, wz: number, h: number) => NavAreaType | null = () => 'walkable',
    originX = 0,
    originZ = 0,
    layer = 0,
  ): NavMesh {
    const mesh = new NavMesh();
    const tris: Array<{ verts: [Vector3, Vector3, Vector3]; area: NavAreaType; layer: number }> = [];
    for (let z = 0; z < rows; z++) {
      for (let x = 0; x < cols; x++) {
        const x0 = originX + x * cellSize;
        const z0 = originZ + z * cellSize;
        const x1 = x0 + cellSize;
        const z1 = z0 + cellSize;
        const p00 = new Vector3(x0, heightSampler(x0, z0), z0);
        const p10 = new Vector3(x1, heightSampler(x1, z0), z0);
        const p01 = new Vector3(x0, heightSampler(x0, z1), z1);
        const p11 = new Vector3(x1, heightSampler(x1, z1), z1);
        const cx = (x0 + x1) * 0.5;
        const cz = (z0 + z1) * 0.5;
        const area = areaClassifier(cx, cz, (p00.y + p11.y) * 0.5);
        if (!area) continue;
        tris.push({ verts: [p00, p01, p10], area, layer });
        tris.push({ verts: [p10, p01, p11], area, layer });
      }
    }
    mesh.buildFromTriangles(tris);
    return mesh;
  }

  buildFromTriangles(
    triangles: ReadonlyArray<{ verts: readonly [Vector3, Vector3, Vector3]; area?: NavAreaType; layer?: number }>,
  ): this {
    this.polygons.length = 0;
    for (let i = 0; i < triangles.length; i++) {
      const t = triangles[i]!;
      const [v0, v1, v2] = t.verts;
      const center = new Vector3((v0.x + v1.x + v2.x) / 3, (v0.y + v1.y + v2.y) / 3, (v0.z + v1.z + v2.z) / 3);
      this.polygons.push({
        id: i,
        vertices: [v0.clone(), v1.clone(), v2.clone()],
        center,
        neighbors: [-1, -1, -1],
        areaType: t.area ?? 'walkable',
        layer: t.layer ?? 0,
        blocked: false,
      });
    }

    // Build shared edge adjacency O(N^2) clean on moderate grids / region chunks
    for (let i = 0; i < this.polygons.length; i++) {
      const a = this.polygons[i]!;
      for (let eA = 0; eA < 3; eA++) {
        if (a.neighbors[eA] !== -1) continue;
        const a0 = a.vertices[eA]!;
        const a1 = a.vertices[(eA + 1) % 3]!;
        for (let j = i + 1; j < this.polygons.length; j++) {
          const b = this.polygons[j]!;
          if (Math.abs(a.center.x - b.center.x) + Math.abs(a.center.z - b.center.z) > 64) continue;
          let matchedEdge = -1;
          for (let eB = 0; eB < 3; eB++) {
            const b0 = b.vertices[eB]!;
            const b1 = b.vertices[(eB + 1) % 3]!;
            if ((sameVertex(a0, b0) && sameVertex(a1, b1)) || (sameVertex(a0, b1) && sameVertex(a1, b0))) {
              matchedEdge = eB;
              break;
            }
          }
          if (matchedEdge !== -1) {
            a.neighbors[eA] = j;
            b.neighbors[matchedEdge] = i;
            break;
          }
        }
      }
    }
    this.recomputeObstacles();
    return this;
  }

  addOffMeshLink(link: Omit<OffMeshLink, 'fromPolyId' | 'toPolyId'>): boolean {
    const fromPoly = this.findNearestPolygon(link.startPos);
    const toPoly = this.findNearestPolygon(link.endPos);
    if (!fromPoly || !toPoly) return false;
    this.offMeshLinks.push({
      ...link,
      fromPolyId: fromPoly.id,
      toPolyId: toPoly.id,
      startPos: link.startPos.clone(),
      endPos: link.endPos.clone(),
    });
    return true;
  }

  addObstacle(obstacle: Omit<NavObstacle, 'active'> & { active?: boolean }): this {
    this.obstacles.set(obstacle.id, { ...obstacle, active: obstacle.active ?? true });
    this.recomputeObstacles();
    return this;
  }

  removeObstacle(id: string): boolean {
    const removed = this.obstacles.delete(id);
    if (removed) this.recomputeObstacles();
    return removed;
  }

  private recomputeObstacles(): void {
    const obsList = [...this.obstacles.values()].filter((o) => o.active);
    for (const poly of this.polygons) {
      let blocked = false;
      for (const ob of obsList) {
        if (Math.hypot(poly.center.x - ob.centerX, poly.center.z - ob.centerZ) <= ob.radius) {
          blocked = true;
          break;
        }
      }
      poly.blocked = blocked;
    }
  }

  findNearestPolygon(point: Vector3): NavMeshPolygon | null {
    let bestPoly: NavMeshPolygon | null = null;
    let bestDistSq = Infinity;
    for (const poly of this.polygons) {
      if (poly.blocked) continue;
      if (pointInTriangleXZ(point, poly.vertices[0], poly.vertices[1], poly.vertices[2])) {
        const dy = Math.abs(point.y - poly.center.y);
        if (dy < bestDistSq) {
          bestDistSq = dy;
          bestPoly = poly;
          if (dy < 0.5) return poly;
        }
      }
    }
    for (const poly of this.polygons) {
      if (poly.blocked) continue;
      const d = poly.center.distanceToSquared(point);
      if (d < bestDistSq) {
        bestDistSq = d;
        bestPoly = poly;
      }
    }
    return bestPoly;
  }

  /**
   * Finds a polygon corridor via cost-weighted A* + off-mesh links, then applies
   * Simple Stupid Funnel smoothing over portal edges to yield tight paths.
   */
  findPath(start: Vector3, goal: Vector3): Vector3[] | null {
    const startPoly = this.findNearestPolygon(start);
    const goalPoly = this.findNearestPolygon(goal);
    if (!startPoly || !goalPoly) return null;
    if (startPoly.id === goalPoly.id) return [start.clone(), goal.clone()];

    const count = this.polygons.length;
    const gScore = new Float64Array(count).fill(Infinity);
    const fScore = new Float64Array(count).fill(Infinity);
    const cameFrom = new Int32Array(count).fill(-1);
    const closed = new Uint8Array(count);
    const inOpen = new Uint8Array(count);

    gScore[startPoly.id] = 0;
    fScore[startPoly.id] = startPoly.center.distanceTo(goalPoly.center);
    const open: number[] = [startPoly.id];
    inOpen[startPoly.id] = 1;

    while (open.length > 0) {
      let bestIdx = 0;
      let current = open[0]!;
      let bestF = fScore[current]!;
      for (let i = 1; i < open.length; i++) {
        const cand = open[i]!;
        if (fScore[cand]! < bestF) {
          bestF = fScore[cand]!;
          current = cand;
          bestIdx = i;
        }
      }
      open.splice(bestIdx, 1);
      inOpen[current] = 0;
      closed[current] = 1;

      if (current === goalPoly.id) {
        return this.smoothCorridor(start, goal, current, cameFrom);
      }

      const curPoly = this.polygons[current]!;
      for (const nId of curPoly.neighbors) {
        if (nId < 0 || closed[nId]) continue;
        const nPoly = this.polygons[nId]!;
        if (nPoly.blocked) continue;
        const stepCost = curPoly.center.distanceTo(nPoly.center) * this.areaCosts[nPoly.areaType];
        const tentative = gScore[current]! + stepCost;
        if (tentative < gScore[nId]!) {
          cameFrom[nId] = current;
          gScore[nId] = tentative;
          fScore[nId] = tentative + nPoly.center.distanceTo(goalPoly.center);
          if (!inOpen[nId]) {
            open.push(nId);
            inOpen[nId] = 1;
          }
        }
      }

      // Off-mesh traversal edges
      for (const link of this.offMeshLinks) {
        let targetId = -1;
        if (link.fromPolyId === current) targetId = link.toPolyId;
        else if (link.bidirectional && link.toPolyId === current) targetId = link.fromPolyId;
        if (targetId < 0 || closed[targetId] || this.polygons[targetId]!.blocked) continue;
        const tentative = gScore[current]! + link.startPos.distanceTo(link.endPos) * link.costMultiplier;
        if (tentative < gScore[targetId]!) {
          cameFrom[targetId] = current;
          gScore[targetId] = tentative;
          fScore[targetId] = tentative + this.polygons[targetId]!.center.distanceTo(goalPoly.center);
          if (!inOpen[targetId]) {
            open.push(targetId);
            inOpen[targetId] = 1;
          }
        }
      }
    }

    return null;
  }

  private smoothCorridor(start: Vector3, goal: Vector3, endPolyId: number, cameFrom: Int32Array): Vector3[] {
    const polyIds: number[] = [];
    let cur = endPolyId;
    while (cur !== -1) {
      polyIds.push(cur);
      cur = cameFrom[cur]!;
    }
    polyIds.reverse();
    if (polyIds.length <= 1) return [start.clone(), goal.clone()];

    const portalsLeft: Vector3[] = [start.clone()];
    const portalsRight: Vector3[] = [start.clone()];

    for (let i = 0; i < polyIds.length - 1; i++) {
      const a = this.polygons[polyIds[i]!]!;
      const b = this.polygons[polyIds[i + 1]!]!;
      const shared = this.findSharedPortal(a, b);
      if (shared) {
        // Order left / right relative to corridor travel vector
        const travelX = b.center.x - a.center.x;
        const travelZ = b.center.z - a.center.z;
        const cross = travelX * (shared[0].z - a.center.z) - travelZ * (shared[0].x - a.center.x);
        if (cross >= 0) {
          portalsLeft.push(shared[0]);
          portalsRight.push(shared[1]);
        } else {
          portalsLeft.push(shared[1]);
          portalsRight.push(shared[0]);
        }
      } else {
        // Off-mesh link hop: insert direct center anchor
        portalsLeft.push(b.center.clone());
        portalsRight.push(b.center.clone());
      }
    }
    portalsLeft.push(goal.clone());
    portalsRight.push(goal.clone());

    // Simple Stupid Funnel string pull
    const path: Vector3[] = [start.clone()];
    let portalApex = start.clone();
    let portalLeft = portalsLeft[0]!;
    let portalRight = portalsRight[0]!;
    let apexIndex = 0;
    let leftIndex = 0;
    let rightIndex = 0;

    for (let i = 1; i < portalsLeft.length; i++) {
      const left = portalsLeft[i]!;
      const right = portalsRight[i]!;

      if (triArea2XZ(portalApex.x, portalApex.z, portalRight.x, portalRight.z, right.x, right.z) <= 0) {
        if (
          portalApex.distanceToSquared(portalRight) < 1e-6 ||
          triArea2XZ(portalApex.x, portalApex.z, portalLeft.x, portalLeft.z, right.x, right.z) > 0
        ) {
          portalRight = right;
          rightIndex = i;
        } else {
          path.push(portalLeft.clone());
          portalApex = portalLeft.clone();
          apexIndex = leftIndex;
          portalLeft = portalApex.clone();
          portalRight = portalApex.clone();
          leftIndex = apexIndex;
          rightIndex = apexIndex;
          i = apexIndex;
          continue;
        }
      }

      if (triArea2XZ(portalApex.x, portalApex.z, portalLeft.x, portalLeft.z, left.x, left.z) >= 0) {
        if (
          portalApex.distanceToSquared(portalLeft) < 1e-6 ||
          triArea2XZ(portalApex.x, portalApex.z, portalRight.x, portalRight.z, left.x, left.z) < 0
        ) {
          portalLeft = left;
          leftIndex = i;
        } else {
          path.push(portalRight.clone());
          portalApex = portalRight.clone();
          apexIndex = rightIndex;
          portalLeft = portalApex.clone();
          portalRight = portalApex.clone();
          leftIndex = apexIndex;
          rightIndex = apexIndex;
          i = apexIndex;
          continue;
        }
      }
    }

    if (path[path.length - 1]!.distanceToSquared(goal) > 1e-4) {
      path.push(goal.clone());
    }
    return path;
  }

  private findSharedPortal(a: NavMeshPolygon, b: NavMeshPolygon): [Vector3, Vector3] | null {
    for (let e = 0; e < 3; e++) {
      if (a.neighbors[e] === b.id) {
        return [a.vertices[e]!.clone(), a.vertices[(e + 1) % 3]!.clone()];
      }
    }
    return null;
  }
}

/**
 * Computes RVO-style pairwise collision-avoidance steering across multiple crowd agents.
 */
export function stepCrowdAvoidance(agents: readonly CrowdAgentState[], dt: number, separationStrength = 2.6): void {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  for (let i = 0; i < agents.length; i++) {
    const a = agents[i]!;
    let pushX = 0;
    let pushZ = 0;
    for (let j = 0; j < agents.length; j++) {
      if (i === j) continue;
      const b = agents[j]!;
      const dx = a.position.x - b.position.x;
      const dz = a.position.z - b.position.z;
      const dist = Math.hypot(dx, dz);
      const minSep = (a.radius + b.radius) * 1.45;
      if (dist > 1e-4 && dist < minSep) {
        const strength = ((minSep - dist) / minSep) * separationStrength;
        pushX += (dx / dist) * strength;
        pushZ += (dz / dist) * strength;
      }
    }
    let vx = a.desiredVelocity.x + pushX;
    let vz = a.desiredVelocity.z + pushZ;
    const spd = Math.hypot(vx, vz);
    if (spd > a.maxSpeed && spd > 1e-5) {
      vx = (vx / spd) * a.maxSpeed;
      vz = (vz / spd) * a.maxSpeed;
    }
    a.velocity.set(vx, 0, vz);
    a.position.x += vx * safeDt;
    a.position.z += vz * safeDt;
  }
}
