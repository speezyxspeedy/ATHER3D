import { Vector3 } from '@aether3d/math';

export interface PredictedInputFrame {
  readonly sequence: number;
  readonly dt: number;
  readonly moveX: number;
  readonly moveZ: number;
  readonly jump: boolean;
}

export interface AuthoritativeStateAck {
  readonly lastProcessedSeq: number;
  readonly position: readonly [number, number, number];
  readonly velocity: readonly [number, number, number];
}

export type ApplyInputFn<TState> = (state: TState, input: PredictedInputFrame) => void;

/**
 * Client-side prediction + server reconciliation buffer replaying unacknowledged
 * local inputs cleanly on top of authoritative server state snapshots.
 */
export class ClientPredictionBuffer<TState extends { position: Vector3; velocity: Vector3 }> {
  readonly pendingInputs: PredictedInputFrame[] = [];
  nextSequence = 1;
  reconciliationErrors = 0;

  pushInput(dt: number, moveX: number, moveZ: number, jump = false): PredictedInputFrame {
    const frame: PredictedInputFrame = {
      sequence: this.nextSequence++,
      dt,
      moveX,
      moveZ,
      jump,
    };
    this.pendingInputs.push(frame);
    return frame;
  }

  reconcile(state: TState, ack: AuthoritativeStateAck, applyFn: ApplyInputFn<TState>): number {
    const prevX = state.position.x;
    const prevY = state.position.y;
    const prevZ = state.position.z;

    state.position.set(ack.position[0], ack.position[1], ack.position[2]);
    state.velocity.set(ack.velocity[0], ack.velocity[1], ack.velocity[2]);

    // Drop all inputs acknowledged by server and replay remaining unacknowledged frames
    while (this.pendingInputs.length > 0 && this.pendingInputs[0]!.sequence <= ack.lastProcessedSeq) {
      this.pendingInputs.shift();
    }
    for (const unacked of this.pendingInputs) {
      applyFn(state, unacked);
    }

    const drift = Math.hypot(state.position.x - prevX, state.position.y - prevY, state.position.z - prevZ);
    if (drift > 0.05) this.reconciliationErrors++;
    return drift;
  }
}

export interface HistorySample {
  readonly timestampMs: number;
  readonly position: Vector3;
}

/**
 * Research prototype for server lag compensation rewinding historical entity transforms
 * by client RTT half-trip to validate hit-scan / projectile hits fairly.
 */
export class LagCompensationHistory {
  readonly experimental = true;
  private readonly tracks = new Map<string, HistorySample[]>();

  constructor(readonly maxHistoryMs = 1000) {}

  record(entityId: string, timestampMs: number, position: Vector3): void {
    let list = this.tracks.get(entityId);
    if (!list) {
      list = [];
      this.tracks.set(entityId, list);
    }
    list.push({ timestampMs, position: position.clone() });
    const cutoff = timestampMs - this.maxHistoryMs;
    while (list.length > 2 && list[0]!.timestampMs < cutoff) {
      list.shift();
    }
  }

  sampleAtTime(entityId: string, targetTimeMs: number, out = new Vector3()): Vector3 | null {
    const list = this.tracks.get(entityId);
    if (!list || list.length === 0) return null;
    if (targetTimeMs <= list[0]!.timestampMs) return out.copy(list[0]!.position);
    const last = list[list.length - 1]!;
    if (targetTimeMs >= last.timestampMs) return out.copy(last.position);

    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i]!;
      const b = list[i + 1]!;
      if (targetTimeMs >= a.timestampMs && targetTimeMs <= b.timestampMs) {
        const span = Math.max(1e-4, b.timestampMs - a.timestampMs);
        const t = (targetTimeMs - a.timestampMs) / span;
        return out.set(
          a.position.x + (b.position.x - a.position.x) * t,
          a.position.y + (b.position.y - a.position.y) * t,
          a.position.z + (b.position.z - a.position.z) * t,
        );
      }
    }
    return out.copy(last.position);
  }
}

/**
 * Spatial cell-based Interest Management filtering replicated entities per client viewer.
 */
export class InterestManagementGrid {
  private readonly entities = new Map<string, Vector3>();

  updateEntity(id: string, pos: Vector3): void {
    this.entities.set(id, pos.clone());
  }

  removeEntity(id: string): void {
    this.entities.delete(id);
  }

  queryRelevant(viewerPos: Vector3, maxRadius: number): string[] {
    const out: string[] = [];
    const rSq = maxRadius * maxRadius;
    for (const [id, pos] of this.entities.entries()) {
      if (pos.distanceToSquared(viewerPos) <= rSq) out.push(id);
    }
    return out;
  }
}

/**
 * Tracks network packet byte throughput over a rolling second window.
 */
export class BandwidthProfiler {
  private sentBytes = 0;
  private recvBytes = 0;
  private packetsSent = 0;
  private packetsRecv = 0;

  recordSent(bytes: number): void {
    this.sentBytes += Math.max(0, bytes);
    this.packetsSent++;
  }

  recordReceived(bytes: number): void {
    this.recvBytes += Math.max(0, bytes);
    this.packetsRecv++;
  }

  snapshotAndReset(): { sentBytes: number; recvBytes: number; packetsSent: number; packetsRecv: number } {
    const res = {
      sentBytes: this.sentBytes,
      recvBytes: this.recvBytes,
      packetsSent: this.packetsSent,
      packetsRecv: this.packetsRecv,
    };
    this.sentBytes = 0;
    this.recvBytes = 0;
    this.packetsSent = 0;
    this.packetsRecv = 0;
    return res;
  }
}
