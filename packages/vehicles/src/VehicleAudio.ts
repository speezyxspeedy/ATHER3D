import { clamp } from '@aether3d/math';

export class VehicleAudioEngine {
  enabled = true;
  private ctx: AudioContext | null = null;
  private engineOsc: OscillatorNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private tireGain: GainNode | null = null;
  private rainGain: GainNode | null = null;

  ensureStarted(): void {
    if (!this.enabled || typeof AudioContext === 'undefined') return;
    if (!this.ctx) {
      const ctx = new AudioContext();
      this.ctx = ctx;

      // Engine fundamental + sub-octave exhaust layer
      this.engineOsc = ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;

      this.subOsc = ctx.createOscillator();
      this.subOsc.type = 'triangle';
      this.subOsc.frequency.value = 28;

      this.engineFilter = ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 340;

      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineOsc.connect(this.engineFilter);
      this.subOsc.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain).connect(ctx.destination);
      this.engineOsc.start();
      this.subOsc.start();

      // White noise buffer for tire screech & rain ambience
      const bufSize = ctx.sampleRate;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const tireNoise = ctx.createBufferSource();
      tireNoise.buffer = noiseBuf;
      tireNoise.loop = true;
      const tireFilter = ctx.createBiquadFilter();
      tireFilter.type = 'bandpass';
      tireFilter.frequency.value = 1450;
      tireFilter.Q.value = 4.2;
      this.tireGain = ctx.createGain();
      this.tireGain.gain.value = 0;
      tireNoise.connect(tireFilter).connect(this.tireGain).connect(ctx.destination);
      tireNoise.start();

      const rainNoise = ctx.createBufferSource();
      rainNoise.buffer = noiseBuf;
      rainNoise.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'lowpass';
      rainFilter.frequency.value = 900;
      this.rainGain = ctx.createGain();
      this.rainGain.gain.value = 0;
      rainNoise.connect(rainFilter).connect(this.rainGain).connect(ctx.destination);
      rainNoise.start();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  update(params: {
    active: boolean;
    rpmRatio: number;
    throttle: number;
    driftSlip: number;
    rainIntensity: number;
  }): void {
    if (!this.ctx || !this.engineOsc || !this.subOsc || !this.engineFilter || !this.engineGain) return;
    const now = this.ctx.currentTime;
    const mute = !this.enabled || !params.active;

    const rpm = clamp(params.rpmRatio, 0, 1);
    const freq = 42 + rpm * 165;
    this.engineOsc.frequency.setTargetAtTime(freq, now, 0.04);
    this.subOsc.frequency.setTargetAtTime(freq * 0.5, now, 0.04);
    this.engineFilter.frequency.setTargetAtTime(260 + rpm * 950 + params.throttle * 320, now, 0.05);
    this.engineGain.gain.setTargetAtTime(mute ? 0 : 0.035 + rpm * 0.045 + params.throttle * 0.02, now, 0.05);

    if (this.tireGain) {
      const screech = mute ? 0 : clamp(params.driftSlip, 0, 1) * 0.045;
      this.tireGain.gain.setTargetAtTime(screech, now, 0.05);
    }
    if (this.rainGain) {
      const rain = !this.enabled ? 0 : clamp(params.rainIntensity, 0, 1) * 0.025;
      this.rainGain.gain.setTargetAtTime(rain, now, 0.15);
    }
  }

  playHorn(active: boolean): void {
    if (!this.enabled || !this.ctx || !active) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 410;
    gain.gain.setValueAtTime(0.05, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.18);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.19);
  }

  playCollision(intensity: number): void {
    if (!this.enabled || !this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(34, this.ctx.currentTime + 0.22);
    gain.gain.setValueAtTime(clamp(intensity, 0.04, 0.16), this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.24);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.25);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
