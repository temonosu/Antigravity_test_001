import * as THREE from 'three';
import type { SceneId, SceneUpdateContext } from '../types';

export interface VisualScene {
  readonly id: SceneId;
  readonly label: string;
  readonly group: THREE.Group;
  update(ctx: SceneUpdateContext, camera: THREE.PerspectiveCamera): void;
  resize(width: number, height: number, pixelRatio: number): void;
  triggerCameraCut(): void;
  dispose(): void;
}
