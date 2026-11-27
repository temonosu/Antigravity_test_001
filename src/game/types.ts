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
  surfaceType: 'concrete' | 'wood' | 'metal' | 'roof';
}

export interface RailSegment {
  id: string;
  start: THREE.Vector3;
  end: THREE.Vector3;
  radius: number;
  kind: 'rail' | 'ledge' | 'skyrail';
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

export interface BoostPad {
  id: string;
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  halfW: number;
  halfL: number;
  cooldown: number;
}

export interface BouncePad {
  id: string;
  pos: THREE.Vector3;
  halfW: number;
  halfL: number;
  topY: number;
  launchVy: number;
  mesh: THREE.Object3D;
  squash: number;
  cooldown: number;
}

export interface FlowRing {
  id: string;
  pos: THREE.Vector3;
  radius: number;
  collected: boolean;
  mesh: THREE.Object3D;
  phase: number;
}

export interface CheckpointGate {
  index: number;
  z: number;
  label: string;
  passed: boolean;
}

export interface ComboEvent {
  type: 'bank' | 'bail' | 'clear' | 'checkpoint';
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
  balance: number; // -1..1
  showBalance: boolean;
  ringsCollected: number;
  totalRings: number;
  boosting: boolean;
  // Downhill City Race state
  raceTime: number;
  courseProgress: number; // 0..1
  sector: number; // 1..4
  finished: boolean;
  finishRank: string;
  cameraMode: CameraMode;
  muted: boolean;
  fps: number;
  lastEvent: ComboEvent | null;
}
