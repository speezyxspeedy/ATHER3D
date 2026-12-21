import { EventEmitter } from '@aether3d/core';
import { Quaternion, Vector3, lerp } from '@aether3d/math';

export type TransportState = 'disconnected' | 'connecting' | 'connected' | 'closed';

export interface TransportEvents {
  open: [];
  close: [code: number, reason: string];
  message: [payload: string | Uint8Array];
  error: [error: Error];
}

export interface NetworkTransport {
  readonly state: TransportState;
  readonly events: EventEmitter<TransportEvents>;
  connect(url: string): Promise<void>;
  send(payload: string | Uint8Array): void;
  close(code?: number, reason?: string): void;
}

export class WebSocketTransport implements NetworkTransport {
  readonly events = new EventEmitter<TransportEvents>();
  private socket: WebSocket | null = null;
  private currentState: TransportState = 'disconnected';

  get state(): TransportState {
    return this.currentState;
  }

  connect(url: string): Promise<void> {
    if (typeof WebSocket === 'undefined') {
      return Promise.reject(new Error('WebSocket is unavailable in this environment.'));
    }
    if (this.currentState === 'connected' || this.currentState === 'connecting') {
      return Promise.reject(new Error('WebSocketTransport is already connected or connecting.'));
    }

    this.currentState = 'connecting';
    return new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.binaryType = 'arraybuffer';
      this.socket = ws;

      const onOpen = (): void => {
        this.currentState = 'connected';
        this.events.emit('open');
        resolve();
      };
      const onError = (): void => {
        const err = new Error(`WebSocket connection error for "${url}".`);
        this.events.emit('error', err);
        if (this.currentState === 'connecting') {
          this.currentState = 'closed';
          reject(err);
        }
      };
      const onClose = (event: CloseEvent): void => {
        this.currentState = 'closed';
        this.socket = null;
        this.events.emit('close', event.code, event.reason);
      };
      const onMessage = (event: MessageEvent): void => {
        if (typeof event.data === 'string') {
          this.events.emit('message', event.data);
        } else if (event.data instanceof ArrayBuffer) {
          this.events.emit('message', new Uint8Array(event.data));
        }
      };

      ws.addEventListener('open', onOpen, { once: true });
      ws.addEventListener('error', onError);
      ws.addEventListener('close', onClose, { once: true });
      ws.addEventListener('message', onMessage);
    });
  }

  send(payload: string | Uint8Array): void {
    if (!this.socket || this.currentState !== 'connected') {
      throw new Error('Cannot send on a disconnected WebSocketTransport.');
    }
    this.socket.send(payload);
  }

  close(code = 1000, reason = 'Normal closure'): void {
    if (!this.socket) return;
    this.socket.close(code, reason);
  }
}

export class LoopbackTransport implements NetworkTransport {
  readonly events = new EventEmitter<TransportEvents>();
  peer: LoopbackTransport | null = null;
  private currentState: TransportState = 'disconnected';

  get state(): TransportState {
    return this.currentState;
  }

  async connect(_url = 'loopback://local'): Promise<void> {
    this.currentState = 'connected';
    this.events.emit('open');
  }

  send(payload: string | Uint8Array): void {
    if (this.currentState !== 'connected') {
      throw new Error('Cannot send on a disconnected LoopbackTransport.');
    }
    if (!this.peer || this.peer.currentState !== 'connected') return;
    const copy = typeof payload === 'string' ? payload : new Uint8Array(payload);
    this.peer.events.emit('message', copy);
  }

  close(code = 1000, reason = 'Closed'): void {
    if (this.currentState === 'closed') return;
    this.currentState = 'closed';
    this.events.emit('close', code, reason);
  }
}

export function createLoopbackTransports(): [LoopbackTransport, LoopbackTransport] {
  const a = new LoopbackTransport();
  const b = new LoopbackTransport();
  a.peer = b;
  b.peer = a;
  return [a, b];
}

export interface NetworkPacket<T = unknown> {
  type: string;
  seq: number;
  data: T;
}

export class NetworkChannel {
  private seq = 0;
  private readonly handlers = new Map<string, Set<(data: unknown, seq: number) => void>>();
  private readonly unbindMessage: () => void;

  constructor(private readonly transport: NetworkTransport) {
    this.unbindMessage = transport.events.on('message', (payload) => {
      if (typeof payload !== 'string') return;
      const packet = JSON.parse(payload) as NetworkPacket;
      const listeners = this.handlers.get(packet.type);
      if (!listeners) return;
      for (const fn of [...listeners]) fn(packet.data, packet.seq);
    });
  }

  send<T>(type: string, data: T): number {
    const seq = ++this.seq;
    this.transport.send(JSON.stringify({ type, seq, data }));
    return seq;
  }

  on<T = unknown>(type: string, handler: (data: T, seq: number) => void): () => void {
    let set = this.handlers.get(type);
    if (!set) {
      set = new Set();
      this.handlers.set(type, set);
    }
    const wrapped = handler as (data: unknown, seq: number) => void;
    set.add(wrapped);
    return () => set?.delete(wrapped);
  }

  dispose(): void {
    this.unbindMessage();
    this.handlers.clear();
  }
}

export interface TransformSnapshot {
  timestampMs: number;
  position: readonly [number, number, number];
  rotation: readonly [number, number, number, number];
}

export class StateReplicator {
  private readonly buffers = new Map<string, TransformSnapshot[]>();
  private readonly posA = new Vector3();
  private readonly posB = new Vector3();
  private readonly rotA = new Quaternion();
  private readonly rotB = new Quaternion();

  constructor(readonly maxHistoryPerEntity = 32) {
    if (!Number.isInteger(maxHistoryPerEntity) || maxHistoryPerEntity < 2) {
      throw new RangeError('StateReplicator maxHistoryPerEntity must be >= 2.');
    }
  }

  pushSnapshot(entityId: string, snapshot: TransformSnapshot): void {
    let list = this.buffers.get(entityId);
    if (!list) {
      list = [];
      this.buffers.set(entityId, list);
    }
    list.push(snapshot);
    list.sort((a, b) => a.timestampMs - b.timestampMs);
    if (list.length > this.maxHistoryPerEntity) {
      list.splice(0, list.length - this.maxHistoryPerEntity);
    }
  }

  sample(
    entityId: string,
    renderTimeMs: number,
    outPosition: Vector3,
    outRotation: Quaternion,
  ): boolean {
    const list = this.buffers.get(entityId);
    if (!list || list.length === 0) return false;

    const first = list[0]!;
    if (renderTimeMs <= first.timestampMs || list.length === 1) {
      outPosition.set(first.position[0], first.position[1], first.position[2]);
      outRotation.set(first.rotation[0], first.rotation[1], first.rotation[2], first.rotation[3]);
      return true;
    }

    const last = list[list.length - 1]!;
    if (renderTimeMs >= last.timestampMs) {
      outPosition.set(last.position[0], last.position[1], last.position[2]);
      outRotation.set(last.rotation[0], last.rotation[1], last.rotation[2], last.rotation[3]);
      return true;
    }

    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i]!;
      const b = list[i + 1]!;
      if (renderTimeMs >= a.timestampMs && renderTimeMs <= b.timestampMs) {
        const span = Math.max(b.timestampMs - a.timestampMs, 0.0001);
        const t = (renderTimeMs - a.timestampMs) / span;
        this.posA.set(a.position[0], a.position[1], a.position[2]);
        this.posB.set(b.position[0], b.position[1], b.position[2]);
        outPosition.set(
          lerp(this.posA.x, this.posB.x, t),
          lerp(this.posA.y, this.posB.y, t),
          lerp(this.posA.z, this.posB.z, t),
        );

        this.rotA.set(a.rotation[0], a.rotation[1], a.rotation[2], a.rotation[3]);
        this.rotB.set(b.rotation[0], b.rotation[1], b.rotation[2], b.rotation[3]);
        slerpQuaternions(this.rotA, this.rotB, t, outRotation);
        return true;
      }
    }

    return false;
  }

  removeEntity(entityId: string): void {
    this.buffers.delete(entityId);
  }
}

function slerpQuaternions(a: Quaternion, b: Quaternion, t: number, out: Quaternion): void {
  let bx = b.x;
  let by = b.y;
  let bz = b.z;
  let bw = b.w;
  let cosHalfTheta = a.x * bx + a.y * by + a.z * bz + a.w * bw;
  if (cosHalfTheta < 0) {
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
    cosHalfTheta = -cosHalfTheta;
  }
  if (cosHalfTheta >= 0.9995) {
    out.set(
      lerp(a.x, bx, t),
      lerp(a.y, by, t),
      lerp(a.z, bz, t),
      lerp(a.w, bw, t),
    ).normalize();
    return;
  }
  const halfTheta = Math.acos(Math.min(1, cosHalfTheta));
  const sinHalfTheta = Math.sqrt(1 - cosHalfTheta * cosHalfTheta);
  const ratioA = Math.sin((1 - t) * halfTheta) / sinHalfTheta;
  const ratioB = Math.sin(t * halfTheta) / sinHalfTheta;
  out.set(
    a.x * ratioA + bx * ratioB,
    a.y * ratioA + by * ratioB,
    a.z * ratioA + bz * ratioB,
    a.w * ratioA + bw * ratioB,
  );
}
