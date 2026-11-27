import * as THREE from 'three';
import type { AudioMetrics, AudioSourceMode } from '../types';
import { ProceduralSynth } from './ProceduralSynth';

const FFT_SIZE = 512;
const BIN_COUNT = FFT_SIZE / 2; // 256 bins

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private masterGain: GainNode | null = null;
  private synthGain: GainNode | null = null;
  private synth: ProceduralSynth | null = null;

  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;

  private audioEl: HTMLAudioElement | null = null;
  private fileSource: MediaElementAudioSourceNode | null = null;
  private currentFileUrl: string | null = null;
  private currentFileName = '';

  private mode: AudioSourceMode = 'idle';
  private isMuted = false;

  private readonly frequencyData = new Uint8Array(BIN_COUNT);
  private readonly waveformData = new Uint8Array(BIN_COUNT);
  private readonly textureData = new Uint8Array(BIN_COUNT * 2 * 4);
  public readonly audioTexture: THREE.DataTexture;

  // Smoothed band values
  private sub = 0;
  private bass = 0;
  private mid = 0;
  private high = 0;
  private energy = 0;
  private centroid = 0;

  // Adaptive beat detector state
  private readonly energyHistory: number[] = new Array(42).fill(0.15);
  private historyIdx = 0;
  private beatPulse = 0;
  private beatCooldown = 0;
  private beatCount = 0;

  // Idle harmonic animation clock
  private idleClock = 0;

  constructor() {
    this.audioTexture = new THREE.DataTexture(
      this.textureData,
      BIN_COUNT,
      2,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.audioTexture.minFilter = THREE.LinearFilter;
    this.audioTexture.magFilter = THREE.LinearFilter;
    this.audioTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.audioTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.audioTexture.needsUpdate = true;
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = FFT_SIZE;
      this.analyser.smoothingTimeConstant = 0.78;
      this.analyser.minDecibels = -88;
      this.analyser.maxDecibels = -12;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted ? 0 : 0.85;

      // Dynamics compressor keeps synth & files punchy without clipping
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 12;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.12;

      this.synthGain = this.ctx.createGain();
      this.synthGain.gain.value = 0.9;
      this.synthGain.connect(compressor);
      compressor.connect(this.analyser);
      this.analyser.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.synth = new ProceduralSynth(this.ctx, this.synthGain);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public getMode(): AudioSourceMode {
    return this.mode;
  }

  public getFileName(): string {
    return this.currentFileName;
  }

  public isAudioMuted(): boolean {
    return this.isMuted;
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.03);
    }
  }

  public setBpm(bpm: number): void {
    this.synth?.setBpm(bpm);
  }

  public stopAllSources(): void {
    this.synth?.stop();
    if (this.micSource) {
      this.micSource.disconnect();
      this.micSource = null;
    }
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }
    if (this.audioEl) {
      this.audioEl.pause();
    }
    this.mode = 'idle';
  }

  public async startSynth(bpm: number): Promise<void> {
    this.stopAllSources();
    const ctx = this.ensureContext();
    await ctx.resume();
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.isMuted ? 0 : 0.85, ctx.currentTime, 0.04);
    }
    if (this.synth) {
      this.synth.setBpm(bpm);
      this.synth.start();
    }
    this.mode = 'synth';
  }

  public async startMic(): Promise<void> {
    this.stopAllSources();
    const ctx = this.ensureContext();
    await ctx.resume();

    // Prevent acoustic feedback when monitoring microphone
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    this.micStream = stream;
    this.micSource = ctx.createMediaStreamSource(stream);
    if (this.analyser) {
      this.micSource.connect(this.analyser);
    }
    this.mode = 'mic';
  }

  public async loadAudioFile(file: File): Promise<void> {
    this.stopAllSources();
    const ctx = this.ensureContext();
    await ctx.resume();

    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.isMuted ? 0 : 0.85, ctx.currentTime, 0.04);
    }

    if (this.currentFileUrl) {
      URL.revokeObjectURL(this.currentFileUrl);
    }
    this.currentFileUrl = URL.createObjectURL(file);
    this.currentFileName = file.name;

    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.crossOrigin = 'anonymous';
      this.audioEl.loop = true;
      this.fileSource = ctx.createMediaElementSource(this.audioEl);
      if (this.analyser) {
        this.fileSource.connect(this.analyser);
      }
    }

    this.audioEl.src = this.currentFileUrl;
    await this.audioEl.play();
    this.mode = 'file';
  }

  public toggleFilePlayback(): boolean {
    if (!this.audioEl || this.mode !== 'file') return false;
    if (this.audioEl.paused) {
      void this.audioEl.play();
      return true;
    } else {
      this.audioEl.pause();
      return false;
    }
  }

  public update(delta: number, gainMultiplier: number, bpm: number): AudioMetrics {
    const dt = Math.min(delta, 0.05);
    let beatTriggered = false;

    if (this.mode === 'idle' || !this.analyser) {
      this.generateIdleSignal(dt, bpm);
    } else {
      this.analyser.getByteFrequencyData(this.frequencyData);
      this.analyser.getByteTimeDomainData(this.waveformData);
    }

    // Compute frequency band energies (normalized 0..1, boosted by user gain)
    const rawSub = this.bandAverage(0, 5) * gainMultiplier;
    const rawBass = this.bandAverage(4, 18) * gainMultiplier;
    const rawMid = this.bandAverage(18, 86) * gainMultiplier;
    const rawHigh = this.bandAverage(86, 210) * gainMultiplier;
    const rawEnergy = rawSub * 0.32 + rawBass * 0.34 + rawMid * 0.22 + rawHigh * 0.12;

    // Asymmetric attack/release smoothing for punchy VJ responsiveness
    this.sub = this.smoothEnvelope(this.sub, Math.min(1.5, rawSub), 0.55, 0.14);
    this.bass = this.smoothEnvelope(this.bass, Math.min(1.5, rawBass), 0.58, 0.14);
    this.mid = this.smoothEnvelope(this.mid, Math.min(1.5, rawMid), 0.45, 0.12);
    this.high = this.smoothEnvelope(this.high, Math.min(1.5, rawHigh), 0.5, 0.16);
    this.energy = this.smoothEnvelope(this.energy, Math.min(1.5, rawEnergy), 0.5, 0.12);

    // Spectral centroid (brightness)
    let weightedSum = 0;
    let totalMag = 0.0001;
    for (let i = 0; i < BIN_COUNT; i++) {
      const v = this.frequencyData[i] / 255;
      weightedSum += i * v;
      totalMag += v;
    }
    const rawCentroid = weightedSum / (totalMag * BIN_COUNT);
    this.centroid += (rawCentroid - this.centroid) * 0.15;

    // Adaptive beat onset detection on low-end punch
    const punchEnergy = rawSub * 0.55 + rawBass * 0.45;
    let avgHistory = 0;
    for (let i = 0; i < this.energyHistory.length; i++) {
      avgHistory += this.energyHistory[i];
    }
    avgHistory /= this.energyHistory.length;

    this.beatCooldown = Math.max(0, this.beatCooldown - dt);
    const threshold = Math.max(0.24, avgHistory * 1.28);
    if (punchEnergy > threshold && this.beatCooldown <= 0) {
      this.beatPulse = 1.0;
      this.beatCooldown = 0.22; // max ~270 BPM trigger rate
      this.beatCount++;
      beatTriggered = true;
    } else {
      this.beatPulse = Math.max(0, this.beatPulse - dt * 3.4);
    }

    this.energyHistory[this.historyIdx] = punchEnergy;
    this.historyIdx = (this.historyIdx + 1) % this.energyHistory.length;

    // Upload FFT (row 0) & Waveform (row 1) to GPU DataTexture
    for (let i = 0; i < BIN_COUNT; i++) {
      const f = Math.min(255, Math.floor(this.frequencyData[i] * Math.min(1.8, gainMultiplier)));
      const row0 = i * 4;
      this.textureData[row0] = f;
      this.textureData[row0 + 1] = f;
      this.textureData[row0 + 2] = f;
      this.textureData[row0 + 3] = 255;

      const w = this.waveformData[i];
      const row1 = (BIN_COUNT + i) * 4;
      this.textureData[row1] = w;
      this.textureData[row1 + 1] = w;
      this.textureData[row1 + 2] = w;
      this.textureData[row1 + 3] = 255;
    }
    this.audioTexture.needsUpdate = true;

    return {
      sub: this.sub,
      bass: this.bass,
      mid: this.mid,
      high: this.high,
      energy: this.energy,
      beatPulse: this.beatPulse,
      beatTriggered,
      beatCount: this.beatCount,
      centroid: this.centroid,
      frequencyData: this.frequencyData,
      waveformData: this.waveformData,
      audioTexture: this.audioTexture,
    };
  }

  private bandAverage(start: number, end: number): number {
    let sum = 0;
    const count = Math.max(1, end - start);
    for (let i = start; i < end; i++) {
      sum += this.frequencyData[i] / 255;
    }
    return sum / count;
  }

  private smoothEnvelope(current: number, target: number, attack: number, release: number): number {
    const rate = target > current ? attack : release;
    return current + (target - current) * rate;
  }

  /**
   * Keeps the visual installation gracefully breathing with organic harmonic motion
   * before the user engages Synth / Mic / Audio File.
   */
  private generateIdleSignal(dt: number, bpm: number): void {
    this.idleClock += dt;
    const beatPhase = (this.idleClock * (bpm / 60)) % 1.0;
    const pulse = Math.pow(Math.max(0, 1.0 - beatPhase * 2.8), 3.0);

    for (let i = 0; i < BIN_COUNT; i++) {
      const norm = i / BIN_COUNT;
      const bassHump = Math.exp(-norm * 14.0) * (0.35 + pulse * 0.55);
      const midWave =
        Math.exp(-Math.pow((norm - 0.28) * 5.0, 2.0)) *
        (0.22 + 0.18 * Math.sin(this.idleClock * 1.9 + i * 0.11));
      const highShimmer =
        Math.exp(-Math.pow((norm - 0.65) * 4.5, 2.0)) *
        (0.12 + 0.1 * Math.sin(this.idleClock * 4.3 + i * 0.27));
      const val = Math.max(0, Math.min(1, bassHump + midWave + highShimmer));
      this.frequencyData[i] = Math.floor(val * 255);

      const wave =
        0.5 +
        0.22 * Math.sin(norm * Math.PI * 6 + this.idleClock * 4.5) * (0.4 + pulse * 0.6) +
        0.08 * Math.sin(norm * Math.PI * 18 - this.idleClock * 9.0);
      this.waveformData[i] = Math.floor(Math.max(0, Math.min(1, wave)) * 255);
    }
  }

  public dispose(): void {
    this.stopAllSources();
    if (this.currentFileUrl) {
      URL.revokeObjectURL(this.currentFileUrl);
    }
    this.audioTexture.dispose();
    if (this.ctx) {
      void this.ctx.close();
    }
  }
}
