import { Vector3 } from '@aether3d/math';

export interface NavGridOptions {
  cellSize?: number;
  originX?: number;
  originZ?: number;
}

export interface FindPathOptions {
  allowDiagonal?: boolean;
}

export class NavGrid {
  readonly cellSize: number;
  readonly originX: number;
  readonly originZ: number;
  private readonly walkable: Uint8Array;

  constructor(
    readonly width: number,
    readonly height: number,
    options: NavGridOptions = {},
  ) {
    if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1) {
      throw new RangeError('NavGrid width and height must be positive integers.');
    }
    this.cellSize = options.cellSize ?? 1;
    if (!Number.isFinite(this.cellSize) || this.cellSize <= 0) {
      throw new RangeError('NavGrid cellSize must be positive.');
    }
    this.originX = options.originX ?? 0;
    this.originZ = options.originZ ?? 0;
    this.walkable = new Uint8Array(width * height);
    this.walkable.fill(1);
  }

  inBounds(gx: number, gz: number): boolean {
    return gx >= 0 && gx < this.width && gz >= 0 && gz < this.height;
  }

  isWalkable(gx: number, gz: number): boolean {
    if (!this.inBounds(gx, gz)) return false;
    return this.walkable[gz * this.width + gx] === 1;
  }

  setWalkable(gx: number, gz: number, value: boolean): void {
    if (!this.inBounds(gx, gz)) {
      throw new RangeError(`NavGrid cell (${gx}, ${gz}) is out of bounds.`);
    }
    this.walkable[gz * this.width + gx] = value ? 1 : 0;
  }

  worldToGrid(x: number, z: number): [number, number] {
    return [
      Math.floor((x - this.originX) / this.cellSize),
      Math.floor((z - this.originZ) / this.cellSize),
    ];
  }

  gridToWorld(gx: number, gz: number, y = 0): Vector3 {
    return new Vector3(
      this.originX + (gx + 0.5) * this.cellSize,
      y,
      this.originZ + (gz + 0.5) * this.cellSize,
    );
  }

  findPath(start: Vector3, goal: Vector3, options: FindPathOptions = {}): Vector3[] | null {
    const [sx, sz] = this.worldToGrid(start.x, start.z);
    const [gx, gz] = this.worldToGrid(goal.x, goal.z);
    if (!this.isWalkable(sx, sz) || !this.isWalkable(gx, gz)) return null;
    if (sx === gx && sz === gz) return [this.gridToWorld(gx, gz, goal.y)];

    const allowDiagonal = options.allowDiagonal ?? true;
    const total = this.width * this.height;
    const gScore = new Float64Array(total);
    gScore.fill(Infinity);
    const fScore = new Float64Array(total);
    fScore.fill(Infinity);
    const cameFrom = new Int32Array(total);
    cameFrom.fill(-1);
    const closed = new Uint8Array(total);
    const inOpen = new Uint8Array(total);

    const startIdx = sz * this.width + sx;
    const goalIdx = gz * this.width + gx;
    gScore[startIdx] = 0;
    fScore[startIdx] = heuristic(sx, sz, gx, gz, allowDiagonal);

    const open: number[] = [startIdx];
    inOpen[startIdx] = 1;

    while (open.length > 0) {
      let bestPos = 0;
      let current = open[0]!;
      let bestF = fScore[current]!;
      for (let i = 1; i < open.length; i++) {
        const candidate = open[i]!;
        const cf = fScore[candidate]!;
        if (cf < bestF) {
          bestF = cf;
          current = candidate;
          bestPos = i;
        }
      }

      if (current === goalIdx) {
        return this.reconstructPath(cameFrom, current, start.y);
      }

      open.splice(bestPos, 1);
      inOpen[current] = 0;
      closed[current] = 1;

      const cx = current % this.width;
      const cz = Math.floor(current / this.width);

      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const isDiag = dx !== 0 && dz !== 0;
          if (isDiag && !allowDiagonal) continue;

          const nx = cx + dx;
          const nz = cz + dz;
          if (!this.isWalkable(nx, nz)) continue;
          if (isDiag && (!this.isWalkable(cx + dx, cz) || !this.isWalkable(cx, cz + dz))) continue;

          const neighbor = nz * this.width + nx;
          if (closed[neighbor]) continue;

          const stepCost = isDiag ? Math.SQRT2 : 1;
          const tentativeG = gScore[current]! + stepCost;
          if (tentativeG < gScore[neighbor]!) {
            cameFrom[neighbor] = current;
            gScore[neighbor] = tentativeG;
            fScore[neighbor] = tentativeG + heuristic(nx, nz, gx, gz, allowDiagonal);
            if (!inOpen[neighbor]) {
              open.push(neighbor);
              inOpen[neighbor] = 1;
            }
          }
        }
      }
    }

    return null;
  }

  private reconstructPath(cameFrom: Int32Array, goalIdx: number, y: number): Vector3[] {
    const indices: number[] = [];
    let curr = goalIdx;
    while (curr !== -1) {
      indices.push(curr);
      curr = cameFrom[curr]!;
    }
    indices.reverse();
    return indices.map((idx) => this.gridToWorld(idx % this.width, Math.floor(idx / this.width), y));
  }
}

export interface NavAgentOptions {
  speed?: number;
  arrivalThreshold?: number;
}

export class NavAgent {
  readonly position = new Vector3();
  speed: number;
  arrivalThreshold: number;
  private waypoints: Vector3[] = [];
  private waypointIndex = 0;

  constructor(options: NavAgentOptions = {}) {
    this.speed = options.speed ?? 4;
    this.arrivalThreshold = options.arrivalThreshold ?? 0.05;
    if (!Number.isFinite(this.speed) || this.speed < 0) {
      throw new RangeError('NavAgent speed must be non-negative.');
    }
  }

  get isMoving(): boolean {
    return this.waypointIndex < this.waypoints.length;
  }

  setPath(path: readonly Vector3[]): void {
    this.waypoints = path.map((p) => p.clone());
    this.waypointIndex = 0;
  }

  clearPath(): void {
    this.waypoints = [];
    this.waypointIndex = 0;
  }

  update(deltaTime: number): void {
    if (!Number.isFinite(deltaTime) || deltaTime < 0) {
      throw new RangeError('NavAgent deltaTime must be non-negative.');
    }
    let remaining = this.speed * deltaTime;
    while (remaining > 0 && this.waypointIndex < this.waypoints.length) {
      const target = this.waypoints[this.waypointIndex]!;
      const dx = target.x - this.position.x;
      const dy = target.y - this.position.y;
      const dz = target.z - this.position.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist <= this.arrivalThreshold || dist <= remaining) {
        this.position.copy(target);
        remaining -= dist;
        this.waypointIndex++;
      } else {
        const inv = remaining / dist;
        this.position.x += dx * inv;
        this.position.y += dy * inv;
        this.position.z += dz * inv;
        remaining = 0;
      }
    }
  }
}

function heuristic(ax: number, az: number, bx: number, bz: number, diagonal: boolean): number {
  const dx = Math.abs(ax - bx);
  const dz = Math.abs(az - bz);
  if (!diagonal) return dx + dz;
  const min = Math.min(dx, dz);
  const max = Math.max(dx, dz);
  return min * Math.SQRT2 + (max - min);
}
