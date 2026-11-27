import * as THREE from 'three';

export type AudioSourceMode = 'idle' | 'synth' | 'mic' | 'file';

export type SceneId = 'solaris' | 'tunnel' | 'terrain' | 'fractal';

export interface AudioMetrics {
  /** 20Hz - 60Hz sub bass energy (0..1) */
  sub: number;
  /** 60Hz - 250Hz bass energy (0..1) */
  bass: number;
  /** 250Hz - 2000Hz mid energy (0..1) */
  mid: number;
  /** 2000Hz - 12000Hz treble energy (0..1) */
  high: number;
  /** Overall RMS energy (0..1) */
  energy: number;
  /** Instantaneous beat pulse decaying smoothly from 1 to 0 */
  beatPulse: number;
  /** True only on the exact frame a beat onset is detected */
  beatTriggered: boolean;
  /** Total detected beats */
  beatCount: number;
  /** Spectral centroid / brightness (0..1) */
  centroid: number;
  /** Raw frequency bins (0..255) for HUD visualizer */
  frequencyData: Uint8Array;
  /** Raw time-domain waveform (0..255) */
  waveformData: Uint8Array;
  /** 256x2 RGBA DataTexture (row 0 = FFT spectrum, row 1 = waveform) */
  audioTexture: THREE.DataTexture;
}

export interface ColorPalette {
  id: string;
  name: string;
  code: string;
  bg: string;
  primary: string;
  secondary: string;
  accent: string;
  uiAccent: string;
}

export interface VJParams {
  gain: number;
  bloomStrength: number;
  cameraSpeed: number;
  kaleidoSegments: number;
  autoCameraCut: boolean;
  bpm: number;
}

export interface VJTransientFX {
  glitch: number;
  strobe: number;
  zoom: number;
  invert: number;
}

export interface SceneUpdateContext {
  time: number;
  delta: number;
  audio: AudioMetrics;
  palette: {
    bg: THREE.Color;
    primary: THREE.Color;
    secondary: THREE.Color;
    accent: THREE.Color;
  };
  params: VJParams;
  fx: VJTransientFX;
  pointer: THREE.Vector2;
}
