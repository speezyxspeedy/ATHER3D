import { Vector3 } from '@aether3d/math';
import type { SceneNode } from '@aether3d/scene';

export interface AudioSystemOptions {
  context?: AudioContext;
  masterVolume?: number;
}

export interface PlayAudioOptions {
  volume?: number;
  playbackRate?: number;
  loop?: boolean;
  offsetSeconds?: number;
  spatialNode?: SceneNode;
}

export class AudioClip {
  constructor(readonly buffer: AudioBuffer) {
    if (!Number.isFinite(buffer.duration) || buffer.duration <= 0 ||
        !Number.isInteger(buffer.numberOfChannels) || buffer.numberOfChannels < 1) {
      throw new RangeError('Audio clips require a non-empty decoded audio buffer.');
    }
  }

  get durationSeconds(): number { return this.buffer.duration; }
}

export class AudioVoice {
  private active = true;

  constructor(
    private readonly source: AudioBufferSourceNode,
    private readonly gain: GainNode,
    private readonly panner: PannerNode | null,
    private readonly onFinish: (voice: AudioVoice) => void,
  ) {
    source.onended = () => this.finish();
  }

  get isPlaying(): boolean { return this.active; }

  get volume(): number { return this.gain.gain.value; }
  set volume(value: number) {
    validateNonNegativeFinite(value, 'Voice volume');
    this.gain.gain.value = value;
  }

  get playbackRate(): number { return this.source.playbackRate.value; }
  set playbackRate(value: number) {
    if (!Number.isFinite(value) || value <= 0) throw new RangeError('Playback rate must be finite and positive.');
    this.source.playbackRate.value = value;
  }

  stop(): void {
    if (!this.active) return;
    try {
      this.source.stop();
    } finally {
      this.finish();
    }
  }

  updatePosition(position: Vector3, forward: Vector3): void {
    if (!this.panner || !this.active) return;
    setAudioParam(this.panner.positionX, position.x);
    setAudioParam(this.panner.positionY, position.y);
    setAudioParam(this.panner.positionZ, position.z);
    setAudioParam(this.panner.orientationX, forward.x);
    setAudioParam(this.panner.orientationY, forward.y);
    setAudioParam(this.panner.orientationZ, forward.z);
  }

  disconnect(): void {
    this.source.onended = null;
    this.source.disconnect();
    this.panner?.disconnect();
    this.gain.disconnect();
  }

  private finish(): void {
    if (!this.active) return;
    this.active = false;
    try {
      this.disconnect();
    } finally {
      this.onFinish(this);
    }
  }
}

export class AudioSystem {
  readonly context: AudioContext;
  readonly masterGain: GainNode;
  private readonly ownsContext: boolean;
  private readonly voices = new Set<AudioVoice>();
  private listenerNode: SceneNode | null = null;
  private disposed = false;
  private disposePromise: Promise<void> | null = null;

  constructor(options: AudioSystemOptions = {}) {
    const masterVolume = options.masterVolume ?? 1;
    validateNonNegativeFinite(masterVolume, 'Master volume');
    this.ownsContext = options.context === undefined;
    this.context = options.context ?? createAudioContext();
    this.masterGain = this.context.createGain();
    this.masterGain.gain.value = masterVolume;
    this.masterGain.connect(this.context.destination);
  }

  async decode(data: ArrayBuffer): Promise<AudioClip> {
    this.assertActive();
    if (!(data instanceof ArrayBuffer) || data.byteLength === 0) {
      throw new TypeError('Audio data must be a non-empty ArrayBuffer.');
    }
    return new AudioClip(await this.context.decodeAudioData(data.slice(0)));
  }

  async resume(): Promise<void> {
    this.assertActive();
    if (this.context.state === 'closed') throw new Error('Cannot resume a closed audio context.');
    await this.context.resume();
  }

  setMasterVolume(volume: number): void {
    this.assertActive();
    validateNonNegativeFinite(volume, 'Master volume');
    this.masterGain.gain.value = volume;
  }

  setListener(node: SceneNode | null): void {
    this.assertActive();
    if (node?.isDisposed) throw new Error('The audio listener cannot use a disposed scene node.');
    this.listenerNode = node;
  }

  play(clip: AudioClip, options: PlayAudioOptions = {}): AudioVoice {
    this.assertActive();
    if (!(clip instanceof AudioClip)) throw new TypeError('Audio playback requires an AudioClip.');
    const volume = options.volume ?? 1;
    const playbackRate = options.playbackRate ?? 1;
    const offsetSeconds = options.offsetSeconds ?? 0;
    validateNonNegativeFinite(volume, 'Voice volume');
    if (!Number.isFinite(playbackRate) || playbackRate <= 0) {
      throw new RangeError('Playback rate must be finite and positive.');
    }
    if (!Number.isFinite(offsetSeconds) || offsetSeconds < 0 || offsetSeconds >= clip.durationSeconds) {
      throw new RangeError('Audio offset must be finite, non-negative, and less than the clip duration.');
    }
    if (options.spatialNode?.isDisposed) throw new Error('Audio emitters cannot use disposed scene nodes.');

    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    const panner = options.spatialNode ? this.context.createPanner() : null;
    source.buffer = clip.buffer;
    source.loop = options.loop ?? false;
    source.playbackRate.value = playbackRate;
    gain.gain.value = volume;
    source.connect(gain);
    if (panner) {
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.coneInnerAngle = 360;
      panner.coneOuterAngle = 360;
      panner.coneOuterGain = 0;
      panner.refDistance = 1;
      panner.maxDistance = 10_000;
      panner.rolloffFactor = 1;
      gain.connect(panner);
      panner.connect(this.masterGain);
    } else {
      gain.connect(this.masterGain);
    }

    let voice: AudioVoice;
    voice = new AudioVoice(source, gain, panner, (finished) => {
      this.voices.delete(finished);
      if (options.spatialNode) this.spatialNodes.delete(finished);
    });
    this.voices.add(voice);
    if (options.spatialNode) this.spatialNodes.set(voice, options.spatialNode);
    try {
      source.start(0, offsetSeconds);
    } catch (error) {
      voice.stop();
      throw error;
    }
    return voice;
  }

  update(): void {
    this.assertActive();
    const roots = new Set<SceneNode>();
    if (this.listenerNode && !this.listenerNode.isDisposed) roots.add(getRoot(this.listenerNode));
    for (const node of this.spatialNodes.values()) {
      if (!node.isDisposed) roots.add(getRoot(node));
    }
    for (const root of roots) root.updateWorldMatrix(true);

    if (this.listenerNode) {
      if (this.listenerNode.isDisposed) {
        this.listenerNode = null;
      } else {
        const { position, forward, up } = readWorldPose(this.listenerNode);
        const listener = this.context.listener;
        setAudioParam(listener.positionX, position.x);
        setAudioParam(listener.positionY, position.y);
        setAudioParam(listener.positionZ, position.z);
        setAudioParam(listener.forwardX, forward.x);
        setAudioParam(listener.forwardY, forward.y);
        setAudioParam(listener.forwardZ, forward.z);
        setAudioParam(listener.upX, up.x);
        setAudioParam(listener.upY, up.y);
        setAudioParam(listener.upZ, up.z);
      }
    }

    for (const [voice, node] of this.spatialNodes) {
      if (node.isDisposed) {
        voice.stop();
        continue;
      }
      const { position, forward, up } = readWorldPose(node);
      voice.updatePosition(position, forward);
    }
  }

  dispose(): Promise<void> {
    if (this.disposePromise) return this.disposePromise;
    this.disposed = true;
    this.disposePromise = this.disposeResources();
    return this.disposePromise;
  }

  private async disposeResources(): Promise<void> {
    const errors: unknown[] = [];
    for (const voice of [...this.voices]) {
      try {
        voice.stop();
      } catch (error) {
        errors.push(error);
      }
    }
    try {
      this.masterGain.disconnect();
    } catch (error) {
      errors.push(error);
    }
    this.listenerNode = null;
    this.spatialNodes.clear();
    if (this.ownsContext && this.context.state !== 'closed') {
      try {
        await this.context.close();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length > 0) throw new AggregateError(errors, 'One or more audio resources failed to dispose.');
  }

  private readonly spatialNodes = new Map<AudioVoice, SceneNode>();

  private assertActive(): void {
    if (this.disposed) throw new Error('This audio system has been disposed.');
  }
}

function createAudioContext(): AudioContext {
  if (typeof globalThis.AudioContext !== 'function') {
    throw new Error('Web Audio is unavailable; supply an AudioContext or run in a supported browser.');
  }
  return new globalThis.AudioContext();
}

function getRoot(node: SceneNode): SceneNode {
  let root = node;
  while (root.parent) root = root.parent;
  return root;
}

function readWorldPose(node: SceneNode): { position: Vector3; forward: Vector3; up: Vector3 } {
  const elements = node.worldMatrix.elements;
  return {
    position: new Vector3(elements[12]!, elements[13]!, elements[14]!),
    forward: new Vector3(-elements[8]!, -elements[9]!, -elements[10]!).normalize(),
    up: new Vector3(elements[4]!, elements[5]!, elements[6]!).normalize(),
  };
}

function setAudioParam(param: AudioParam, value: number): void {
  param.value = value;
}

function validateNonNegativeFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(`${label} must be finite and non-negative.`);
}
