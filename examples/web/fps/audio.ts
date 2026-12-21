/**
 * Procedural Web Audio synthesizer for tactical gunfire, reload foley,
 * ballistic impacts, footsteps, and explosive detonations.
 */
export class TacticalAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      this.ctx = new AudioCtor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.noiseBuffer && this.ctx) {
      const len = Math.floor(this.ctx.sampleRate * 1.2);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  unlock(): void {
    this.ensureContext();
  }

  playPlayerShot(variant: 'carbine' | 'dmr'): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const isDmr = variant === 'dmr';

    // Supersonic ballistic crack + wide muzzle blast noise
    const blastSrc = ctx.createBufferSource();
    blastSrc.buffer = this.noiseBuffer;
    const blastFilter = ctx.createBiquadFilter();
    blastFilter.type = 'bandpass';
    blastFilter.frequency.setValueAtTime(isDmr ? 1450 : 2100, now);
    blastFilter.frequency.exponentialRampToValueAtTime(340, now + (isDmr ? 0.22 : 0.14));
    blastFilter.Q.value = 0.7;

    const blastGain = ctx.createGain();
    blastGain.gain.setValueAtTime(isDmr ? 0.55 : 0.42, now);
    blastGain.gain.exponentialRampToValueAtTime(0.001, now + (isDmr ? 0.28 : 0.18));
    blastSrc.connect(blastFilter).connect(blastGain).connect(ctx.destination);
    blastSrc.start(now);
    blastSrc.stop(now + 0.3);

    // Chest-thumping sub transient
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(isDmr ? 140 : 175, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(36, now + (isDmr ? 0.14 : 0.09));
    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(isDmr ? 0.62 : 0.45, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    bodyOsc.connect(bodyGain).connect(ctx.destination);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.17);

    // Sharp metallic bolt carrier slap
    const boltOsc = ctx.createOscillator();
    boltOsc.type = 'square';
    boltOsc.frequency.setValueAtTime(2800, now + 0.012);
    boltOsc.frequency.exponentialRampToValueAtTime(680, now + 0.045);
    const boltGain = ctx.createGain();
    boltGain.gain.setValueAtTime(0.08, now + 0.012);
    boltGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    boltOsc.connect(boltGain).connect(ctx.destination);
    boltOsc.start(now + 0.012);
    boltOsc.stop(now + 0.055);
  }

  playEnemyShot(distanceM: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const atten = Math.max(0.04, Math.min(0.28, 3.2 / Math.max(4, distanceM)));
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1200, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.12);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(atten, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.15);
  }

  playReloadStage(stage: 'mag_out' | 'mag_in' | 'bolt_release'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 3.2;

    if (stage === 'mag_out') {
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.06);
      filter.frequency.value = 950;
      gain.gain.setValueAtTime(0.14, now);
    } else if (stage === 'mag_in') {
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.07);
      filter.frequency.value = 1400;
      gain.gain.setValueAtTime(0.18, now);
    } else {
      osc.frequency.setValueAtTime(1600, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.055);
      filter.frequency.value = 2400;
      gain.gain.setValueAtTime(0.2, now);
    }

    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playHit(headshot: boolean, kill: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = headshot ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(headshot ? 1950 : 240, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 1120 : 95, now + 0.07);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(headshot ? 0.24 : 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);

    if (kill) {
      const killOsc = ctx.createOscillator();
      killOsc.type = 'sine';
      killOsc.frequency.setValueAtTime(720, now + 0.03);
      killOsc.frequency.exponentialRampToValueAtTime(980, now + 0.11);
      const kGain = ctx.createGain();
      kGain.gain.setValueAtTime(0.14, now + 0.03);
      kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      killOsc.connect(kGain).connect(ctx.destination);
      killOsc.start(now + 0.03);
      killOsc.stop(now + 0.13);
    }
  }

  playExplosion(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(920, now);
    filter.frequency.exponentialRampToValueAtTime(68, now + 0.85);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.75, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
    src.stop(now + 1.0);

    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(92, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.5);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.7, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    sub.connect(subGain).connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.56);
  }

  playFootstep(sprinting: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = sprinting ? 520 : 380;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(sprinting ? 0.09 : 0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.07);
  }

  playDryFire(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1850, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.025);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.noiseBuffer = null;
  }
}
