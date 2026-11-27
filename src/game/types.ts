import * as THREE from 'three';

export type SkaterMode = 'ground' | 'air' | 'grind' | 'manual' | 'bail';

export type CameraMode = 'follow' | 'filmer' | 'wide';

export type TrickKind =
  | 'none'
  | 'kickflip'
  | 'heelflip'
  | 'shuvit'
  | 'treflip'
  | 'grab';

export interface SurfaceSample {
  height: number;
  normal: THREE.Vector3;
  isRamp: boolean;
  surfaceType: 'concrete' | 'wood' | 'metal';
}

export interface RailSegment {
  id: string;
  start: THREE.Vector3;
  end: THREE.Vector3;
  radius: number;
  kind: 'rail' | 'ledge';
  length: number;
  dir: THREE.Vector3;
}

export interface SolidBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
  bottomY: number;
}

export interface ComboEvent {
  type: 'bank' | 'bail';
  score: number;
  multiplier: number;
  summary: string;
  timestamp: number;
}

export interface GameTelemetry {
  started: boolean;
  score: number;
  bestCombo: number;
  speedKmh: number;
  mode: SkaterMode;
  ollieCharge: number; // 0..1
  comboScore: number;
  comboMultiplier: number;
  comboTricks: string[];
  currentTrickLabel: string;
  balance: number; // -1..1 for grind / manual balance
  showBalance: boolean;
  cameraMode: CameraMode;
  muted: boolean;
  fps: number;
  lastEvent: ComboEvent | null;
}
