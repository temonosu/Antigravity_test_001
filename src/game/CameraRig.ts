import * as THREE from 'three';
import type { CameraMode, SkaterMode } from './types';

/**
 * Weighted Dynamic Skate-Filmer Camera Rig:
 * - Physical spring-damped vertical suspension (dips heavily on landings, rebounds on ollie/rail lock!)
 * - Acceleration G-force inertia lag (stretches back slightly on push/boost/slope surge)
 * - Predictive carve look-ahead & smooth horizon banking into downhill turns
 * - 3 cinematic modes: Classic Follow, Low-Angle VX1000 Filmer Cam, and Wide Plaza Cam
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
  private smoothCarveOffset = 0;

  // Physical spring-damped suspension & G-force momentum lag
  private springY = 0;
  private springVelY = 0;
  private prevSpeed = 0;
  private accelLag = 0;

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

  /**
   * Injects downward vertical suspension velocity on landings or rail lock-ins so gravity feels weighty!
   */
  public addImpactDip(strength: number): void {
    this.springVelY -= Math.min(7.5, strength);
  }

  /**
   * Subtle upward spring impulse on crisp ollie pop / ramp launch.
   */
  public addPopImpulse(strength = 1.6): void {
    this.springVelY += Math.min(3.5, strength);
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
    carveLean = 0,
    boosting = false,
    tucking = false
  ): void {
    const dt = Math.min(delta, 0.05);

    if (!started) {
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

    // Integrate damped vertical camera suspension spring (stiffness = 78, damping = 12.5)
    const springForce = -78 * this.springY - 12.5 * this.springVelY;
    this.springVelY += springForce * dt;
    this.springY = THREE.MathUtils.clamp(this.springY + this.springVelY * dt, -0.45, 0.35);

    // G-force acceleration lag (pulls camera slightly back on strong push / turbo boost / slope surge!)
    const speedDelta = (speed - this.prevSpeed) / Math.max(0.008, dt);
    this.prevSpeed = speed;
    const targetLag = THREE.MathUtils.clamp(speedDelta * 0.022 + (boosting ? 0.55 : 0), -0.32, 0.88);
    this.accelLag += (targetLag - this.accelLag) * Math.min(1, dt * 5.2);

    // Smoothly align camera heading behind skater direction (heavier, calmer tracking in air)
    const flatHeading = new THREE.Vector3(headingDir.x, 0, headingDir.z);
    if (flatHeading.lengthSq() > 0.001) {
      flatHeading.normalize();
      const followRate = skaterMode === 'air' ? 2.2 : 4.8;
      this.smoothForward.lerp(flatHeading, Math.min(1, dt * followRate)).normalize();
    }

    // Mode offsets
    let dist = 5.35;
    let height = 2.18;
    let baseFov = 58;
    let lookAhead = 3.2;
    let sideOffset = 0;

    if (this.mode === 'filmer') {
      dist = 3.75;
      height = 1.05;
      baseFov = 74;
      lookAhead = 2.2;
      sideOffset = 0.5;
    } else if (this.mode === 'wide') {
      dist = 8.2;
      height = 3.95;
      baseFov = 54;
      lookAhead = 4.2;
    }

    // Physical posture & state camera responses
    height -= ollieCharge * 0.24;
    if (tucking && skaterMode === 'ground') {
      height -= 0.28;
      dist -= 0.25;
    }
    if (skaterMode === 'air') {
      dist += 0.55;
      height += 0.28;
    } else if (skaterMode === 'grind') {
      dist -= 0.42;
      height -= 0.22;
    }

    dist += this.accelLag;

    // Carve lateral weight shift: swing camera slightly outside turn while looking toward apex
    const speedWeight = Math.min(1, speed / 16);
    const targetCarveShift = carveLean * 0.68 * speedWeight;
    this.smoothCarveOffset += (targetCarveShift - this.smoothCarveOffset) * Math.min(1, dt * 6.5);

    const right = new THREE.Vector3(-this.smoothForward.z, 0, this.smoothForward.x);
    const desiredPos = new THREE.Vector3()
      .copy(targetPos)
      .addScaledVector(this.smoothForward, -dist)
      .addScaledVector(right, sideOffset + this.smoothCarveOffset * 0.55);
    desiredPos.y = Math.max(0.45, targetPos.y + height + this.springY);

    const desiredLook = new THREE.Vector3()
      .copy(targetPos)
      .addScaledVector(this.smoothForward, lookAhead)
      .addScaledVector(right, -this.smoothCarveOffset * 0.85);
    desiredLook.y = targetPos.y + (this.mode === 'filmer' ? 0.9 : 1.12) + this.springY * 0.45;

    const posLerp = Math.min(1, dt * 9.0);
    const lookLerp = Math.min(1, dt * 11.0);
    this.currentPos.lerp(desiredPos, posLerp);
    this.currentLook.lerp(desiredLook, lookLerp);

    if (skaterMode === 'grind') {
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.042);
    }
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.9);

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

    // Weighted horizon banking into hard downhill carves!
    const bankTarget = -carveLean * speedWeight * 0.062;
    this.smoothBank += (bankTarget - this.smoothBank) * Math.min(1, dt * 6.2);
    if (Math.abs(this.smoothBank) > 0.0005) {
      this.camera.rotateZ(this.smoothBank);
    }

    // Speed-reactive FOV push + turbo boost & aero-tuck surge + portrait compensation
    const speedFov =
      Math.min(13.5, (speed / 24) * 12.0) + (boosting ? 6.0 : 0) + (tucking ? 2.5 : 0);
    const portraitBoost =
      this.camera.aspect < 0.95 ? Math.min(16, (0.95 - this.camera.aspect) * 34) : 0;
    const targetFov = baseFov + speedFov + portraitBoost;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6.0);
      this.camera.updateProjectionMatrix();
    }
  }
}
