import * as THREE from 'three';
import type { CameraMode, SkaterMode } from './types';

/**
 * Dynamic Skate-Filmer Camera Rig:
 * - Smooth spring-damped trailing follow behind skating direction
 * - 3 cinematic modes: Classic Follow, Low-Angle VX1000 Filmer Cam, and Wide Plaza Cam
 * - Speed-reactive FOV widening & landing/grind micro-shake
 * - Gentle golden-hour showcase orbit on title screen before Drop In
 */
export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;
  private mode: CameraMode = 'follow';

  private readonly currentPos = new THREE.Vector3(0, 44.5, 8);
  private readonly currentLook = new THREE.Vector3(0, 42.6, -12);
  private readonly smoothForward = new THREE.Vector3(0, 0, -1);

  private shakeIntensity = 0;
  private titleOrbitAngle = 0.4;
  private smoothBank = 0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.1, 950);
    this.camera.position.copy(this.currentPos);
  }

  public getMode(): CameraMode {
    return this.mode;
  }

  public cycleMode(): CameraMode {
    const order: CameraMode[] = ['follow', 'filmer', 'wide'];
    const idx = order.indexOf(this.mode);
    this.mode = order[(idx + 1) % order.length];
    return this.mode;
  }

  public addShake(amount: number): void {
    this.shakeIntensity = Math.min(0.45, Math.max(this.shakeIntensity, amount));
  }

  public resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public update(
    delta: number,
    started: boolean,
    targetPos: THREE.Vector3,
    headingDir: THREE.Vector3,
    speed: number,
    skaterMode: SkaterMode,
    ollieCharge: number,
    steer = 0,
    boosting = false
  ): void {
    const dt = Math.min(delta, 0.05);

    if (!started) {
      // Sweeping golden-hour hero showcase framing skater cleanly above the bottom title card
      this.titleOrbitAngle += dt * 0.26;
      const r = 4.35;
      const desiredPos = new THREE.Vector3(
        targetPos.x + Math.sin(this.titleOrbitAngle) * r,
        targetPos.y + 1.48 + Math.sin(this.titleOrbitAngle * 0.7) * 0.14,
        targetPos.z + Math.cos(this.titleOrbitAngle) * r
      );
      const desiredLook = new THREE.Vector3(targetPos.x, targetPos.y + 0.52, targetPos.z);

      this.currentPos.lerp(desiredPos, Math.min(1, dt * 6));
      this.currentLook.lerp(desiredLook, Math.min(1, dt * 6));
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentLook);
      return;
    }

    // Smoothly align camera heading behind skater direction
    const flatHeading = new THREE.Vector3(headingDir.x, 0, headingDir.z);
    if (flatHeading.lengthSq() > 0.001) {
      flatHeading.normalize();
      const followRate = skaterMode === 'air' ? 2.4 : 5.4;
      this.smoothForward.lerp(flatHeading, Math.min(1, dt * followRate)).normalize();
    }

    // Mode offsets
    let dist = 5.4;
    let height = 2.25;
    let baseFov = 58;
    let lookAhead = 2.6;
    let sideOffset = 0;

    if (this.mode === 'filmer') {
      dist = 3.75;
      height = 1.05;
      baseFov = 74;
      lookAhead = 1.9;
      sideOffset = 0.52;
    } else if (this.mode === 'wide') {
      dist = 8.4;
      height = 4.1;
      baseFov = 54;
      lookAhead = 3.6;
    }

    // Subtle crouch dip & airtime breathing
    height -= ollieCharge * 0.28;
    if (skaterMode === 'air') {
      dist += 0.65;
      height += 0.35;
    } else if (skaterMode === 'grind') {
      dist -= 0.45;
      height -= 0.2;
    }

    const right = new THREE.Vector3(-this.smoothForward.z, 0, this.smoothForward.x);
    const desiredPos = new THREE.Vector3()
      .copy(targetPos)
      .addScaledVector(this.smoothForward, -dist)
      .addScaledVector(right, sideOffset);
    desiredPos.y = Math.max(0.42, targetPos.y + height);

    const desiredLook = new THREE.Vector3()
      .copy(targetPos)
      .addScaledVector(this.smoothForward, lookAhead);
    desiredLook.y = targetPos.y + (this.mode === 'filmer' ? 0.92 : 1.15);

    const posLerp = Math.min(1, dt * 8.5);
    const lookLerp = Math.min(1, dt * 11.5);
    this.currentPos.lerp(desiredPos, posLerp);
    this.currentLook.lerp(desiredLook, lookLerp);

    if (skaterMode === 'grind') {
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.045);
    }
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.6);

    const shakeVec = new THREE.Vector3();
    if (this.shakeIntensity > 0.002) {
      shakeVec.set(
        (Math.random() - 0.5) * this.shakeIntensity,
        (Math.random() - 0.5) * this.shakeIntensity,
        (Math.random() - 0.5) * this.shakeIntensity
      );
    }

    this.camera.position.copy(this.currentPos).add(shakeVec);
    this.camera.lookAt(this.currentLook);

    // Subtle dynamic horizon banking when carving downhill curves!
    const bankTarget = -steer * Math.min(1, speed / 16) * 0.048;
    this.smoothBank += (bankTarget - this.smoothBank) * Math.min(1, dt * 7);
    if (Math.abs(this.smoothBank) > 0.0005) {
      this.camera.rotateZ(this.smoothBank);
    }

    // Speed-reactive FOV push + turbo boost kick + portrait mobile aspect compensation
    const speedFov = Math.min(13, (speed / 22) * 11.5) + (boosting ? 5.5 : 0);
    const portraitBoost = this.camera.aspect < 0.95 ? Math.min(16, (0.95 - this.camera.aspect) * 34) : 0;
    const targetFov = baseFov + speedFov + portraitBoost;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6.5);
      this.camera.updateProjectionMatrix();
    }
  }
}
