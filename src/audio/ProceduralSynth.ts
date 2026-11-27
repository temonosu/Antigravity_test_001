/**
 * Procedural electronic groove synthesizer built purely with Web Audio API.
 * Produces a tight 128 BPM techno/electro groove (kick, snare/clap, hi-hats,
 * resonant bassline, and delayed synth arpeggio) with zero external audio files.
 */
export class ProceduralSynth {
  private ctx: AudioContext;
  private output: AudioNode;
  private noiseBuffer: AudioBuffer;
  private delayNode: DelayNode;
  private delayFeedback: GainNode;
  private delayWet: GainNode;

  private isPlaying = false;
  private bpm = 128;
  private currentStep = 0;
  private nextNoteTime = 0;
  private timerId: number | null = null;

  // D Phrygian / Dark Minor scale frequencies (Hz)
  private readonly bassPattern: (number | null)[] = [
    73.42, null, 73.42, 73.42,  null, 87.31, 73.42, null,
    77.78, null, 73.42, null,   110.0, 98.0, 87.31, 77.78,
  ];

  private readonly arpPattern: (number | null)[] = [
    293.66, null, 440.0, 587.33,  null, 523.25, null, 440.0,
    349.23, null, 440.0, null,    622.25, 587.33, 440.0, null,
  ];

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    this.output = destination;
    this.noiseBuffer = this.createNoiseBuffer();

    // Subtle stereo-like dub delay for synth arpeggio & stabs
    this.delayNode = ctx.createDelay(1.0);
    this.delayNode.delayTime.value = (60 / this.bpm) * 0.75;
    this.delayFeedback = ctx.createGain();
    this.delayFeedback.gain.value = 0.36;
    this.delayWet = ctx.createGain();
    this.delayWet.gain.value = 0.28;

    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'bandpass';
    delayFilter.frequency.value = 1400;
    delayFilter.Q.value = 0.9;

    this.delayNode.connect(delayFilter);
    delayFilter.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delayNode);
    delayFilter.connect(this.delayWet);
    this.delayWet.connect(this.output);
  }

  private createNoiseBuffer(): AudioBuffer {
    const length = this.ctx.sampleRate * 1.5;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public setBpm(bpm: number): void {
    this.bpm = Math.max(70, Math.min(180, bpm));
    this.delayNode.delayTime.setTargetAtTime(
      (60 / this.bpm) * 0.75,
      this.ctx.currentTime,
      0.05
    );
  }

  public getBpm(): number {
    return this.bpm;
  }

  public start(): void {
    if (this.isPlaying) return;
    this.isPlaying = true;
    this.currentStep = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.05;
    this.timerId = window.setInterval(() => this.scheduler(), 25);
  }

  public stop(): void {
    this.isPlaying = false;
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private scheduler(): void {
    const scheduleAheadTime = 0.12;
    while (this.nextNoteTime < this.ctx.currentTime + scheduleAheadTime) {
      this.scheduleStep(this.currentStep, this.nextNoteTime);
      const secondsPer16th = 60.0 / this.bpm / 4.0;
      this.nextNoteTime += secondsPer16th;
      this.currentStep = (this.currentStep + 1) % 64;
    }
  }

  private scheduleStep(step: number, time: number): void {
    const step16 = step % 16;
    const bar = Math.floor(step / 16); // 0..3

    // Four-on-the-floor kick + occasional syncopated pickup on bar 3
    if (step16 % 4 === 0 || (bar === 3 && step16 === 14)) {
      this.triggerKick(time, step16 === 0 ? 1.0 : 0.9);
    }

    // Snare / Clap on beats 2 & 4
    if (step16 === 4 || step16 === 12) {
      this.triggerClap(time, 0.55);
    }

    // Crisp 16th hi-hats with open hat on offbeats
    const isOpen = step16 % 4 === 2;
    const hatAccent = isOpen ? 0.24 : step16 % 2 === 1 ? 0.11 : 0.06;
    this.triggerHat(time, isOpen, hatAccent);

    // Resonant bassline
    const bassFreq = this.bassPattern[step16];
    if (bassFreq !== null) {
      const transpose = bar === 2 ? 1.05946 : bar === 3 ? 0.8909 : 1.0; // subtle bar progression
      const cutoffMod = 260 + Math.sin((step / 64) * Math.PI * 2) * 180 + (bar === 3 ? 350 : 0);
      this.triggerBass(time, bassFreq * transpose, cutoffMod);
    }

    // Shimmering synth arpeggio
    const arpFreq = this.arpPattern[step16];
    if (arpFreq !== null && (bar >= 1 || step16 % 4 === 0)) {
      const oct = bar === 3 && step16 >= 8 ? 2.0 : 1.0;
      this.triggerArp(time, arpFreq * oct, 0.16);
    }

    // Deep atmospheric pad swell on bar 0 & 2 downbeat
    if (step === 0 || step === 32) {
      this.triggerPad(time, step === 0 ? 146.83 : 155.56);
    }
  }

  private triggerKick(time: number, velocity: number): void {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(155, time);
    osc.frequency.exponentialRampToValueAtTime(46, time + 0.065);
    osc.frequency.exponentialRampToValueAtTime(34, time + 0.34);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.95 * velocity, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.38);

    // Subtle transient click
    const clickOsc = this.ctx.createOscillator();
    const clickGain = this.ctx.createGain();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(920, time);
    clickOsc.frequency.exponentialRampToValueAtTime(120, time + 0.018);
    clickGain.gain.setValueAtTime(0.28 * velocity, time);
    clickGain.gain.exponentialRampToValueAtTime(0.001, time + 0.02);

    osc.connect(gain);
    gain.connect(this.output);
    clickOsc.connect(clickGain);
    clickGain.connect(this.output);

    osc.start(time);
    osc.stop(time + 0.42);
    clickOsc.start(time);
    clickOsc.stop(time + 0.03);
  }

  private triggerClap(time: number, velocity: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1450, time);
    filter.Q.setValueAtTime(1.4, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(velocity, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.18 * velocity, time + 0.028);
    gain.gain.linearRampToValueAtTime(0.65 * velocity, time + 0.032);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.19);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.output);
    gain.connect(this.delayNode);

    src.start(time);
    src.stop(time + 0.22);
  }

  private triggerHat(time: number, open: boolean, velocity: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(open ? 6800 : 8800, time);

    const gain = this.ctx.createGain();
    const dur = open ? 0.17 : 0.045;
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(velocity, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(this.output);

    src.start(time);
    src.stop(time + dur + 0.02);
  }

  private triggerBass(time: number, freq: number, cutoff: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    const sub = this.ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.setValueAtTime(freq * 0.5, time);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(6.5, time);
    filter.frequency.setValueAtTime(cutoff * 2.8, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff * 0.55), time + 0.14);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.26, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.18);

    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.4;

    osc.connect(filter);
    sub.connect(subGain);
    subGain.connect(filter);
    filter.connect(gain);
    gain.connect(this.output);

    osc.start(time);
    sub.start(time);
    osc.stop(time + 0.2);
    sub.stop(time + 0.2);
  }

  private triggerArp(time: number, freq: number, velocity: number): void {
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = 'triangle';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 1.006, time);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3400, time);
    filter.frequency.exponentialRampToValueAtTime(700, time + 0.18);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(velocity, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.output);
    gain.connect(this.delayNode);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + 0.24);
    osc2.stop(time + 0.24);
  }

  private triggerPad(time: number, rootFreq: number): void {
    const ratios = [1, 1.5, 2.0];
    const dur = (60 / this.bpm) * 8;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, time);
    filter.frequency.linearRampToValueAtTime(1150, time + dur * 0.5);
    filter.frequency.linearRampToValueAtTime(280, time + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.11, time + dur * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    filter.connect(gain);
    gain.connect(this.output);

    for (const r of ratios) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(rootFreq * r, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.05);
    }
  }
}
