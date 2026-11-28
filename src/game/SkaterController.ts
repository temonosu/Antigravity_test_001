import * as THREE from 'three';
import type { SkateAudio } from './audio/SkateAudio';
import type { CameraRig } from './CameraRig';
import type { FXSystem } from './FXSystem';
import { SkateboardModel } from './models/SkateboardModel';
import { SkaterModel } from './models/SkaterModel';
import { COURSE_LENGTH, type SkatePark } from './models/SkatePark';
import { createContactShadowTexture } from './textures';
import type { ComboEvent, RailSegment, SkaterMode, TrickKind } from './types';

export interface ControlInput {
  forward: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  /** Optional continuous analog steer (-1 = full right, +1 = full left) from virtual joystick */
  analogSteer?: number;
  jumpHeld: boolean;
  jumpJustPressed: boolean;
  jumpJustReleased: boolean;
  trickKickflip: boolean;
  trickShuvit: boolean;
  trickTreflip: boolean;
  grabOrManualHeld: boolean;
}

// Weighted asymmetric gravity for punchy, physical skate feel (NOT floaty moon gravity!)
const GRAVITY_UP = 28.5;
const GRAVITY_DOWN = 41.5;
const MAX_CRUISE_SPEED = 26.0;
const MAX_BOOST_SPEED = 34.5;
const PUSH_ACCEL = 18.5;
const TUCK_SPEED_THRESHOLD = 14.5;
const GROUND_DRAG = 0.24;
const BRAKE_DRAG = 6.2;

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export class SkaterController {
  public readonly root = new THREE.Group();
  public readonly board = new SkateboardModel();
  public readonly skater = new SkaterModel();
  public readonly contactShadow: THREE.Mesh;
  private readonly contactShadowMat: THREE.MeshBasicMaterial;

  public readonly position = new THREE.Vector3(0, 42, 2.0);
  public readonly velocity = new THREE.Vector3(0, 0, 0);
  public headingYaw = 0; // 0 = facing downhill North (-Z) through SOLAR HILLS GP start gate!

  public mode: SkaterMode = 'ground';
  public ollieCharge = 0;

  // Score, Combo, Flow Rings & Downhill Race State
  public score = 0;
  public bestCombo = 0;
  public comboScore = 0;
  public comboMultiplier = 0;
  public comboTricks: string[] = [];
  public currentTrickLabel = '';
  public lastEvent: ComboEvent | null = null;
  public ringsCollected = 0;

  public raceTime = 0;
  public courseProgress = 0;
  public sector = 1;
  public finished = false;
  public finishRank = 'A';

  // Arcade boost, aero-tuck & mid-air double-jump ("Air Kick")
  public boostTimer = 0;
  public tucking = false;
  private airBoostAvailable = true;

  // Balance meter for grinds & manuals (-1..1)
  public balance = 0;
  private balanceVel = 0;

  // Weighted edge-carve spring & rotational momentum state
  private carveLean = 0; // -1..+1 physical board edge lean
  private carveLeanVel = 0;
  private yawVel = 0;
  private airYawVel = 0;
  private steerInputRaw = 0;

  // Surface alignment
  private readonly surfaceNormal = new THREE.Vector3(0, 1, 0);
  private readonly smoothNormal = new THREE.Vector3(0, 1, 0);
  private readonly alignQuat = new THREE.Quaternion();
  private readonly yawQuat = new THREE.Quaternion();

  // Timers & game-feel buffers (zero-latency jump + variable hold height + tactile hitstop!)
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private jumpHoldTimer = 0;
  private hitstopTimer = 0;
  private landCompress = 0;
  private bailTimer = 0;
  private powerslideAngle = 0;
  private carveDustTimer = 0;

  // Air spin & flip trick state
  private airSpinAccum = 0;
  private trickKind: TrickKind = 'none';
  private trickTimer = 0;
  private trickDuration = 0.4;
  private trickCompleted = true;
  private grabActive = false;
  private airTime = 0;

  // Rail grind state
  private activeRail: RailSegment | null = null;
  private railT = 0;
  private railDirSign = 1;
  private railSpeed = 0;
  private railIsBoardslide = false;
  private railCooldown = 0;
  private lastRailId: string | null = null;
  private sparkTimer = 0;

  // Manual & push biomechanics state
  private manualActiveTime = 0;
  private manualPitch = 0;
  private lastPushThrust = 0;
  private pushDustTimer = 0;

  private readonly park: SkatePark;
  private readonly audio: SkateAudio;
  private readonly fx: FXSystem;
  private readonly cameraRig: CameraRig;

  constructor(park: SkatePark, audio: SkateAudio, fx: FXSystem, cameraRig: CameraRig) {
    this.park = park;
    this.audio = audio;
    this.fx = fx;
    this.cameraRig = cameraRig;

    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const shadowGeo = new THREE.PlaneGeometry(0.95, 1.45);
    shadowGeo.rotateX(-Math.PI / 2);
    this.contactShadow = new THREE.Mesh(shadowGeo, this.contactShadowMat);
    this.contactShadow.renderOrder = 2;

    this.root.add(this.board.root);
    this.root.add(this.skater.root);
    this.reset();
  }

  public reset(): void {
    const startZ = 2.0;
    const startX = this.park.getRoadCenterX(startZ);
    const startY = this.park.getRoadBaseY(startZ);
    this.position.set(startX, startY, startZ);
    this.velocity.set(0, 0, 0);
    this.headingYaw = 0;
    this.mode = 'ground';
    this.ollieCharge = 0;
    this.boostTimer = 0;
    this.tucking = false;
    this.airBoostAvailable = true;

    this.carveLean = 0;
    this.carveLeanVel = 0;
    this.yawVel = 0;
    this.airYawVel = 0;
    this.steerInputRaw = 0;
    this.jumpBufferTimer = 0;
    this.jumpHoldTimer = 0;
    this.hitstopTimer = 0;
    this.powerslideAngle = 0;

    this.score = 0;
    this.bestCombo = 0;
    this.ringsCollected = 0;
    this.raceTime = 0;
    this.courseProgress = 0;
    this.sector = 1;
    this.finished = false;
    this.finishRank = 'A';
    this.park.resetCourseItems();
    this.fx.resetTrails(this.position);

    this.comboScore = 0;
    this.comboMultiplier = 0;
    this.comboTricks = [];
    this.currentTrickLabel = '';
    this.balance = 0;
    this.balanceVel = 0;
    this.activeRail = null;
    this.trickKind = 'none';
    this.trickCompleted = true;
    this.bailTimer = 0;
    this.smoothNormal.copy(this.park.getRoadNormal(startZ));
    this.board.trickPivot.rotation.set(0, 0, 0);
    this.syncTransforms(0.016, 0, false);
  }

  public getForwardDir(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(-Math.sin(this.headingYaw), 0, -Math.cos(this.headingYaw));
  }

  public getHorizontalSpeed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  public getSteerSmoothed(): number {
    return this.carveLean;
  }

  public isTricking(): boolean {
    return this.mode === 'air' && !this.trickCompleted;
  }

  public isTucking(): boolean {
    return this.tucking;
  }

  public update(delta: number, time: number, input: ControlInput, active: boolean): void {
    const dt = Math.min(delta, 0.05);

    if (!active) {
      this.syncTransforms(dt, time, false);
      this.audio.updateContinuous(0, true, false, false);
      return;
    }

    // Brief tactile micro-hitstop freeze-frame on heavy rail locks / bounces / boosts!
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      if (input.jumpJustPressed) {
        this.jumpBufferTimer = 0.16;
      }
      return;
    }

    if (!this.finished) {
      this.raceTime += dt;
    }
    this.courseProgress = Math.max(0, Math.min(1, -this.position.z / COURSE_LENGTH));

    // Decay transient timers
    this.landCompress = Math.max(0, this.landCompress - dt * 3.1);
    this.boostTimer = Math.max(0, this.boostTimer - dt);
    this.railCooldown = Math.max(0, this.railCooldown - dt);
    if (this.railCooldown <= 0) this.lastRailId = null;

    if (input.jumpJustPressed) {
      this.jumpBufferTimer = 0.15;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    // Spring-damped edge-carve lean (physical truck bushing weight & return-to-center snap!)
    const keySteer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const analog = input.analogSteer ?? 0;
    this.steerInputRaw = Math.abs(analog) > 0.04 ? analog : keySteer;

    const isReturning = Math.abs(this.steerInputRaw) < 0.05;
    const leanStiffness = isReturning ? 68.0 : 48.0;
    const leanDamping = isReturning ? 13.5 : 10.2;
    const leanForce = (this.steerInputRaw - this.carveLean) * leanStiffness - this.carveLeanVel * leanDamping;
    this.carveLeanVel += leanForce * dt;
    this.carveLean = THREE.MathUtils.clamp(this.carveLean + this.carveLeanVel * dt, -1, 1);

    if (this.mode === 'bail') {
      this.tucking = false;
      this.updateBail(dt);
    } else if (this.mode === 'grind') {
      this.tucking = false;
      this.updateGrind(dt, input);
    } else if (this.mode === 'air') {
      this.tucking = false;
      this.updateAir(dt, input);
    } else {
      this.updateGroundOrManual(dt, input);
    }

    if (this.mode !== 'bail') {
      this.checkCityGimmicks(dt);
    }

    const speed = this.getHorizontalSpeed();
    const powersliding = this.mode === 'ground' && input.brake && speed > 4.2;
    this.audio.updateContinuous(
      speed,
      this.mode === 'ground' || this.mode === 'manual',
      this.mode === 'grind',
      powersliding
    );

    const isPushing = input.forward && !this.tucking && this.mode === 'ground' && !input.brake;
    this.syncTransforms(dt, time, isPushing);
  }

  private checkCityGimmicks(dt: number): void {
    // 0. Sector Checkpoints & Harbor Finish Line!
    for (const cp of this.park.checkpoints) {
      if (!cp.passed && this.position.z <= cp.z) {
        cp.passed = true;
        this.sector = cp.index + 1;
        this.boostTimer = Math.max(this.boostTimer, 1.15);
        this.audio.playCheckpoint();
        this.fx.emitShockRing(this.position, '#00e0ef', 4.2);
        this.lastEvent = {
          type: 'checkpoint',
          score: 500,
          multiplier: 1,
          summary: cp.label,
          timestamp: performance.now(),
        };
        this.score += 500;
      }
    }

    if (!this.finished && this.position.z <= -COURSE_LENGTH) {
      this.finished = true;
      this.bankCombo();
      const speedBonus = Math.max(0, Math.round((55 - this.raceTime) * 180));
      this.score += speedBonus;
      const totalMetric = this.score + this.ringsCollected * 400;
      this.finishRank =
        totalMetric >= 16000 && this.raceTime < 44
          ? 'S'
          : totalMetric >= 10000
            ? 'A'
            : totalMetric >= 5500
              ? 'B'
              : 'C';
      this.audio.playFinishFanfare();
      this.fx.emitConfettiBurst(this.position, 55);
      this.fx.emitShockRing(this.position, '#ffbe0b', 5.5);
      this.lastEvent = {
        type: 'clear',
        score: this.score,
        multiplier: 1,
        summary: `FINISH! RANK ${this.finishRank}`,
        timestamp: performance.now(),
      };
    }

    // 1. Elevation-aware Turbo Boost Pads on downhill road!
    for (const pad of this.park.boostPads) {
      if (pad.cooldown > 0) continue;
      if (
        Math.abs(this.position.x - pad.pos.x) <= pad.halfW &&
        Math.abs(this.position.z - pad.pos.z) <= pad.halfL &&
        Math.abs(this.position.y - pad.pos.y) <= 1.25
      ) {
        pad.cooldown = 0.85;
        this.boostTimer = 1.85;
        const targetSpd = Math.max(this.getHorizontalSpeed() + 9.5, 29.5);
        const clamped = Math.min(MAX_BOOST_SPEED, targetSpd);
        this.velocity.x = pad.dir.x * clamped;
        this.velocity.z = pad.dir.z * clamped;
        this.headingYaw = Math.atan2(-pad.dir.x, -pad.dir.z);
        this.yawVel *= 0.25;
        this.audio.playBoost();
        this.cameraRig.addShake(0.2);
        this.cameraRig.addImpactDip(1.6);
        this.hitstopTimer = 0.018;
        this.fx.emitShockRing(this.position, '#ff4d24', 3.8);
        this.fx.emitSparks(this.position, pad.dir.clone().negate(), 14);
        this.addComboTrick('TURBO BOOST', 250);
        break;
      }
    }

    if (this.boostTimer > 0 && Math.random() < dt * 28) {
      const back = this.getForwardDir().negate();
      this.fx.emitSparks(this.position, back, 2);
    }

    // 2. Bouncy Striped Shop Awnings & Yellow City Taxi Roofs!
    for (const bp of this.park.bouncePads) {
      if (bp.cooldown > 0) continue;
      if (
        Math.abs(this.position.x - bp.pos.x) <= bp.halfW &&
        Math.abs(this.position.z - bp.pos.z) <= bp.halfL &&
        this.position.y >= bp.pos.y - 1.55 &&
        this.position.y <= bp.topY + 0.65
      ) {
        bp.cooldown = 0.45;
        bp.squash = 1.0;
        this.activeRail = null;
        this.position.y = bp.topY + 0.2;
        this.velocity.y = bp.launchVy * 1.08;
        this.airBoostAvailable = true;
        this.enterAir();
        this.audio.playBounce();
        this.cameraRig.addShake(0.22);
        this.cameraRig.addPopImpulse(2.8);
        this.hitstopTimer = 0.022;
        this.fx.emitShockRing(this.position, '#ffbe0b', 4.2);
        this.fx.emitConfettiBurst(this.position, 18);
        this.addComboTrick('BOING LAUNCH', 400);
        break;
      }
    }

    // 3. Collectible Floating Flow Rings!
    for (const ring of this.park.flowRings) {
      if (ring.collected) continue;
      const dist = this.position.distanceTo(ring.pos);
      if (dist <= ring.radius + 0.78) {
        ring.collected = true;
        this.ringsCollected++;
        this.boostTimer = Math.max(this.boostTimer, 0.85);
        this.airBoostAvailable = true;
        this.audio.playRingCollect(this.ringsCollected);
        this.fx.emitConfettiBurst(ring.pos, 26);
        this.fx.emitShockRing(ring.pos, '#ffbe0b', 3.4);
        this.addComboTrick('FLOW RING', 500);
      }
    }
  }

  private updateGroundOrManual(dt: number, input: ControlInput): void {
    this.coyoteTimer = 0.15;
    this.airBoostAvailable = true;

    const fwd = this.getForwardDir();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const speed = this.getHorizontalSpeed();
    const isMoving = speed > 0.15;

    // Decompose horizontal velocity into forward rolling speed + lateral wheel-scrub slip!
    let vFwd = this.velocity.x * fwd.x + this.velocity.z * fwd.z;
    let vLat = this.velocity.x * right.x + this.velocity.z * right.z;

    const maxAllowedSpeed = this.boostTimer > 0 ? MAX_BOOST_SPEED : MAX_CRUISE_SPEED;

    // Transition smoothly into aerodynamic downhill racing tuck when moving fast & holding forward!
    this.tucking =
      this.mode === 'ground' &&
      input.forward &&
      !input.brake &&
      vFwd >= TUCK_SPEED_THRESHOLD;

    // Weighted progressive carving steering with rotational inertia (planted at high speed!)
    const speedNorm = Math.min(1, speed / MAX_CRUISE_SPEED);
    const baseTurnRate =
      this.mode === 'manual'
        ? 1.55
        : THREE.MathUtils.lerp(2.15, 1.12, Math.pow(speedNorm, 0.78));
    // Slight non-linear response curve: micro-taps stay silky precise, full lean carves deeply!
    const carvedCurve = Math.sign(this.carveLean) * Math.pow(Math.abs(this.carveLean), 1.18);
    const targetYawVel = carvedCurve * baseTurnRate;
    const yawInertia = Math.abs(this.steerInputRaw) > 0.05 ? 7.8 : 10.5;
    this.yawVel += (targetYawVel - this.yawVel) * Math.min(1, dt * yawInertia);
    this.headingYaw += this.yawVel * dt;

    // Gentle banked-road stability assist when coasting straight at high downhill speed
    if (!this.finished && Math.abs(this.steerInputRaw) < 0.05 && speed > 9.0 && this.position.z > -COURSE_LENGTH) {
      const roadFwd = this.park.getRoadForwardXZ(this.position.z);
      const roadYaw = Math.atan2(-roadFwd.x, -roadFwd.z);
      const diff = normalizeAngle(roadYaw - this.headingYaw);
      if (Math.abs(diff) < 0.55) {
        this.headingYaw += diff * Math.min(1, dt * 0.85);
      }
    }

    this.getForwardDir(fwd);
    right.set(-fwd.z, 0, fwd.x);

    // Powerslide & Heavy Braking Weight Transfer
    const powersliding = input.brake && speed > 4.2 && this.mode === 'ground';
    const slideDir = Math.abs(this.carveLean) > 0.1 ? Math.sign(this.carveLean) : 1;
    const targetSlideAngle = powersliding ? slideDir * 0.78 : 0;
    this.powerslideAngle += (targetSlideAngle - this.powerslideAngle) * Math.min(1, dt * 8.5);

    if (powersliding && Math.random() < dt * 32) {
      this.fx.emitDustBurst(this.position, 2, 1.6);
    }

    // Weighty Acceleration: responsive kickoff + grounded sneaker push + aero-tuck momentum!
    vFwd = Math.max(0, vFwd);
    if (input.forward && !input.brake) {
      if (this.tucking) {
        // Low-drag downhill racing aero-tuck accelerates smoothly with planted weight!
        const tuckAccel = 6.8;
        vFwd = Math.min(maxAllowedSpeed, vFwd + tuckAccel * dt);
      } else {
        // Instant responsive initial kickoff + rhythmic grounded sneaker thrust!
        const kickoffBoost = vFwd < 7.0 ? 1.55 : 1.05;
        const strideMod = 0.68 + this.lastPushThrust * 0.92;
        vFwd = Math.min(maxAllowedSpeed, vFwd + PUSH_ACCEL * kickoffBoost * strideMod * dt);
      }
    } else if (input.brake) {
      vFwd = Math.max(0, vFwd - (BRAKE_DRAG + vFwd * 0.62) * dt);
    } else {
      const drag = this.boostTimer > 0 ? 0.1 : GROUND_DRAG;
      vFwd = Math.max(0, vFwd - (drag + vFwd * 0.026) * dt);
    }

    // Subtle speed scrub when carving deeply (physical edge-bite friction!)
    const hardCarve = Math.abs(this.carveLean);
    if (hardCarve > 0.65 && speed > 10 && !powersliding) {
      vFwd = Math.max(0, vFwd - hardCarve * 1.15 * dt);
      this.carveDustTimer += dt;
      if (this.carveDustTimer > 0.085) {
        this.carveDustTimer = 0;
        this.fx.emitDustBurst(this.position, 1, 0.7);
      }
    }

    // Re-project velocity with authentic urethane lateral grip (slight weighty slip on hard turns!)
    const latGrip = powersliding ? 2.5 : 8.2;
    vLat *= Math.exp(-latGrip * dt);
    this.velocity.x = fwd.x * vFwd + right.x * vLat;
    this.velocity.z = fwd.z * vFwd + right.z * vLat;

    const surfaceBefore = this.park.sampleSurface(this.position.x, this.position.z, this.position.y);

    // True Curved Downhill Slope Gravity Pull (follows the exact winding avenue tangent!)
    if (!this.finished && !input.brake && this.position.z > -COURSE_LENGTH) {
      const roadSlope = this.park.getRoadNormal(this.position.z);
      const roadFwd = this.park.getRoadForwardXZ(this.position.z);
      const slopeSteepness = Math.max(0.055, -roadSlope.z);
      const tuckBonus = this.tucking ? 1.32 : 1.0;
      const downhillPull = slopeSteepness * 15.5 * tuckBonus;
      const curSpd = Math.hypot(this.velocity.x, this.velocity.z);
      if (curSpd < maxAllowedSpeed) {
        this.velocity.x += roadFwd.x * downhillPull * dt;
        this.velocity.z += roadFwd.z * downhillPull * dt;
      }
    }

    const prevY = this.position.y;
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;

    const hitWall = this.park.resolveBoundaries(this.position, this.velocity);
    if (hitWall) {
      // Smoothly glance heading back along the curved avenue when brushing a curb!
      const roadFwd = this.park.getRoadForwardXZ(this.position.z);
      const roadYaw = Math.atan2(-roadFwd.x, -roadFwd.z);
      const diff = normalizeAngle(roadYaw - this.headingYaw);
      this.headingYaw += diff * Math.min(1, dt * 11.0);
      this.yawVel *= 0.4;
      if (speed > 5) {
        this.cameraRig.addShake(0.085);
      }
    }

    const surface = this.park.sampleSurface(this.position.x, this.position.z, this.position.y);
    const heightDiff = surface.height - prevY;
    const slopeVy = heightDiff / Math.max(0.004, dt);

    const ridingOffDrop = prevY - surface.height > 0.45;
    const launchingOffRampLip =
      surfaceBefore.isRamp &&
      !surface.isRamp &&
      speed > 5.5 &&
      prevY > this.park.getRoadBaseY(this.position.z) + 0.52;

    if (launchingOffRampLip) {
      const rampSlopeY = Math.min(16.8, Math.max(7.6, speed * 0.72));
      this.velocity.y = rampSlopeY;
      this.enterAir();
      this.cameraRig.addPopImpulse(2.4);
      this.fx.emitShockRing(this.position, '#ff4d24', 2.6);
      this.addComboTrick('STREET LAUNCH', 280);
      return;
    }

    if (ridingOffDrop) {
      this.velocity.y = Math.max(-0.5, Math.min(4.5, slopeVy * 0.35));
      this.enterAir();
      return;
    }

    this.position.y = surface.height;
    this.velocity.y = Math.max(0, slopeVy);
    this.surfaceNormal.copy(surface.normal);

    // Manual toggle & balance (Shift while moving!)
    if (input.grabOrManualHeld && isMoving && !input.brake && !surface.isRamp) {
      if (this.mode !== 'manual') {
        this.mode = 'manual';
        this.balance = 0;
        this.balanceVel = (Math.random() - 0.5) * 0.35;
        this.manualActiveTime = 0;
        this.addComboTrick('MANUAL', 150);
      }
      this.manualActiveTime += dt;
      this.comboScore += Math.round(200 * dt);
      this.balanceVel += (Math.sin(this.manualActiveTime * 2.9) * 0.75 + this.balance * 1.15) * dt;
      this.balanceVel -= this.carveLean * 4.2 * dt;
      this.balance += this.balanceVel * dt;
      this.balanceVel *= 1 - dt * 2.6;

      if (Math.abs(this.balance) > 1.0) {
        this.mode = 'ground';
        this.bankCombo();
      }
    } else if (this.mode === 'manual') {
      this.mode = 'ground';
      this.bankCombo();
    }

    // Zero-Latency Crisp Instant Ollie on Press (or pre-land Jump Buffer)!
    // Holding SPACE after takeoff smoothly extends jump height (variable jump feel!).
    this.ollieCharge = Math.max(0, this.ollieCharge - dt * 8);
    if (input.jumpJustPressed || this.jumpBufferTimer > 0) {
      this.performOllie(surface.isRamp);
      this.jumpBufferTimer = 0;
      this.ollieCharge = 0;
    }
  }

  private performOllie(onRamp: boolean): void {
    const basePop = 10.6;
    const rampBonus = onRamp ? Math.min(4.8, this.getHorizontalSpeed() * 0.28) : 0;

    this.velocity.y = Math.max(this.velocity.y * 0.35, 0) + basePop + rampBonus;
    this.position.y += 0.1;
    this.jumpHoldTimer = 0.18; // Allow smooth variable hold-height boost!
    this.enterAir();

    this.audio.playOlliePop(onRamp ? 1.2 : 1.0);
    this.cameraRig.addPopImpulse(onRamp ? 2.2 : 1.4);
    this.fx.emitDustBurst(this.position, 8, 1.9);
    this.board.trickPivot.rotation.x = 0.48;

    if (this.comboMultiplier === 0) {
      this.currentTrickLabel = 'OLLIE';
    }
  }

  private enterAir(): void {
    this.mode = 'air';
    this.airTime = 0;
    this.airSpinAccum = 0;
    this.airYawVel = this.yawVel * 0.55;
    this.trickKind = 'none';
    this.trickTimer = 0;
    this.trickCompleted = true;
    this.grabActive = false;
    this.surfaceNormal.set(0, 1, 0);
  }

  private updateAir(dt: number, input: ControlInput): void {
    this.airTime += dt;
    this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);

    // Variable jump hold boost during first 0.18s of ascent (tap = crisp hop, hold = high ollie!)
    if (this.jumpHoldTimer > 0 && input.jumpHeld && this.velocity.y > 0) {
      this.velocity.y += 26.5 * dt;
      this.jumpHoldTimer = Math.max(0, this.jumpHoldTimer - dt);
    } else {
      this.jumpHoldTimer = 0;
    }

    // Coyote-time ollie OR crisp mid-air Double-Jump ("AIR KICK")!
    if (input.jumpJustPressed) {
      if (this.coyoteTimer > 0) {
        this.performOllie(false);
        this.coyoteTimer = 0;
        return;
      } else if (this.airBoostAvailable && this.airTime > 0.14) {
        this.airBoostAvailable = false;
        this.jumpHoldTimer = 0.1;
        this.velocity.y = Math.max(this.velocity.y * 0.25, 0) + 10.8;
        const travelDir = this.getTravelDirXZ();
        this.velocity.x += travelDir.x * 2.0;
        this.velocity.z += travelDir.z * 2.0;
        this.audio.playAirKick();
        this.cameraRig.addPopImpulse(1.8);
        this.fx.emitShockRing(this.position, '#00d2df', 2.8);
        this.addComboTrick('AIR KICK', 200);
      }
    }

    // Heavy Asymmetric Gravity: crisp rise, brief controllable apex, PUNCHY weighty descent!
    let grav = this.velocity.y >= 0 ? GRAVITY_UP : GRAVITY_DOWN;
    if (Math.abs(this.velocity.y) < 2.2) {
      grav *= 0.8;
    }
    this.velocity.y -= grav * dt;

    // Weighted Mid-Air Line-Up Control:
    // Gently shifts horizontal air trajectory left/right so you can cleanly aim onto rails & rings
    // without wildly spinning your heading sideways into buildings!
    const travelDir = this.getTravelDirXZ();
    const travelRight = new THREE.Vector3(-travelDir.z, 0, travelDir.x);
    if (Math.abs(this.steerInputRaw) > 0.06) {
      // Subtle lateral air nudge (left = -travelRight, right = +travelRight)
      const airNudge = -this.steerInputRaw * 6.8 * dt;
      this.velocity.x += travelRight.x * airNudge;
      this.velocity.z += travelRight.z * airNudge;

      // Smooth inertial spin when holding steer intentionally in big air
      const targetSpin = this.steerInputRaw * 3.1;
      this.airYawVel += (targetSpin - this.airYawVel) * Math.min(1, dt * 6.5);
    } else {
      this.airYawVel *= Math.exp(-6.0 * dt);
    }

    this.headingYaw += this.airYawVel * dt;
    this.airSpinAccum += this.airYawVel * dt;

    this.position.addScaledVector(this.velocity, dt);
    this.park.resolveBoundaries(this.position, this.velocity);

    // Flip tricks & grabs
    if (this.trickCompleted) {
      if (input.trickTreflip) {
        this.startAirTrick('treflip', 0.42, '360 TREFLIP', 550);
      } else if (input.trickKickflip) {
        this.startAirTrick('kickflip', 0.35, 'KICKFLIP', 350);
      } else if (input.trickShuvit) {
        this.startAirTrick('shuvit', 0.34, 'POP SHUVIT', 300);
      } else if (input.grabOrManualHeld && this.airTime > 0.08) {
        if (!this.grabActive) {
          this.grabActive = true;
          this.trickKind = 'grab';
          this.addComboTrick('INDY GRAB', 250);
        }
        this.comboScore += Math.round(460 * dt);
      } else if (this.grabActive) {
        this.grabActive = false;
        this.trickKind = 'none';
      }
    } else {
      this.trickTimer += dt;
      const p = Math.min(1, this.trickTimer / this.trickDuration);
      this.applyFlipRotation(this.trickKind, p);
      if (p >= 1) {
        this.trickCompleted = true;
        this.trickKind = 'none';
        this.board.trickPivot.rotation.set(0, 0, 0);
      }
    }

    // Generous magnetic rail / skyline rail snap!
    const grindHit = this.park.findGrindCandidate(this.position, this.velocity.y, this.lastRailId);
    if (grindHit) {
      this.enterGrind(grindHit.rail, grindHit.point, grindHit.t);
      return;
    }

    // Ground / Rooftop / Ramp touchdown
    const surface = this.park.sampleSurface(this.position.x, this.position.z, this.position.y);
    if (this.position.y <= surface.height && this.velocity.y <= 0.8) {
      this.handleLanding(surface.height, surface.normal, input.grabOrManualHeld);
    }
  }

  private getTravelDirXZ(): THREE.Vector3 {
    const spd = Math.hypot(this.velocity.x, this.velocity.z);
    if (spd > 0.5) {
      return new THREE.Vector3(this.velocity.x / spd, 0, this.velocity.z / spd);
    }
    return this.getForwardDir();
  }

  private startAirTrick(kind: TrickKind, duration: number, name: string, pts: number): void {
    this.trickKind = kind;
    this.trickDuration = duration;
    this.trickTimer = 0;
    this.trickCompleted = false;
    this.grabActive = false;
    this.audio.playTrickFlick();
    this.addComboTrick(name, pts);
  }

  private applyFlipRotation(kind: TrickKind, p: number): void {
    const ease = 1 - Math.pow(1 - p, 2.2);
    const popArc = Math.sin(p * Math.PI) * 0.36;
    if (kind === 'kickflip') {
      this.board.trickPivot.rotation.set(popArc, 0, ease * Math.PI * 2);
    } else if (kind === 'heelflip') {
      this.board.trickPivot.rotation.set(popArc, 0, -ease * Math.PI * 2);
    } else if (kind === 'shuvit') {
      this.board.trickPivot.rotation.set(popArc * 0.6, ease * Math.PI * 2, 0);
    } else if (kind === 'treflip') {
      this.board.trickPivot.rotation.set(popArc, ease * Math.PI * 2, ease * Math.PI * 2);
    }
  }

  private enterGrind(rail: RailSegment, point: THREE.Vector3, t: number): void {
    this.activeRail = rail;
    this.railT = t;
    this.mode = 'grind';
    this.airBoostAvailable = true;
    this.trickKind = 'none';
    this.trickCompleted = true;
    this.grabActive = false;
    this.board.trickPivot.rotation.set(0, 0, 0);

    this.awardAirSpinBonus();

    const dot = this.velocity.x * rail.dir.x + this.velocity.z * rail.dir.z;
    this.railDirSign = dot >= 0 ? 1 : -1;
    const minRailSpd = rail.kind === 'skyrail' ? 14.8 : 10.5;
    this.railSpeed = Math.max(minRailSpd, Math.min(MAX_BOOST_SPEED, Math.abs(dot) + 3.6));

    const fwd = this.getForwardDir();
    const alignDot = Math.abs(fwd.x * rail.dir.x + fwd.z * rail.dir.z);
    this.railIsBoardslide = alignDot < 0.72;

    const travelDirX = rail.dir.x * this.railDirSign;
    const travelDirZ = rail.dir.z * this.railDirSign;
    this.headingYaw = Math.atan2(-travelDirX, -travelDirZ);
    this.yawVel = 0;

    this.position.copy(point);
    this.position.y += rail.radius + 0.02;
    this.velocity.set(
      travelDirX * this.railSpeed,
      rail.dir.y * this.railDirSign * this.railSpeed,
      travelDirZ * this.railSpeed
    );

    this.balance = 0;
    this.balanceVel = (Math.random() - 0.5) * 0.4;

    this.audio.playRailClank();
    this.cameraRig.addShake(0.18);
    this.cameraRig.addImpactDip(2.4);
    this.hitstopTimer = 0.022;
    this.fx.emitSparks(this.position, new THREE.Vector3(-travelDirX, 0, -travelDirZ), 16);
    this.fx.emitShockRing(this.position, '#00d2df', 2.2);

    const grindLabel =
      rail.kind === 'skyrail'
        ? 'SKYLINE GRIND'
        : rail.kind === 'ledge'
          ? this.railIsBoardslide
            ? 'NOSE SLIDE'
            : '50-50 LEDGE'
          : this.railIsBoardslide
            ? 'BOARDSLIDE'
            : '50-50 GRIND';
    this.addComboTrick(grindLabel, rail.kind === 'skyrail' ? 550 : 350);
  }

  private updateGrind(dt: number, input: ControlInput): void {
    const rail = this.activeRail;
    if (!rail) {
      this.enterAir();
      return;
    }

    const slopeAssist = -rail.dir.y * this.railDirSign * GRAVITY_UP * 0.42;
    const minSpd = rail.kind === 'skyrail' ? 13.5 : 8.5;
    this.railSpeed = Math.max(minSpd, Math.min(MAX_BOOST_SPEED, this.railSpeed + slopeAssist * dt));
    this.railT += (this.railDirSign * this.railSpeed * dt) / Math.max(0.1, rail.length);

    this.sparkTimer += dt;
    if (this.sparkTimer > 0.026) {
      this.sparkTimer = 0;
      const back = rail.dir.clone().multiplyScalar(-this.railDirSign);
      this.fx.emitSparks(this.position, back, 3);
    }

    this.comboScore += Math.round((rail.kind === 'skyrail' ? 480 : 360) * dt);

    // Forgiving yet tactile balance sway
    this.balanceVel += (Math.sin(this.railT * 10) * 0.85 + this.balance * 1.05) * dt;
    this.balanceVel -= this.carveLean * 4.5 * dt;
    this.balance += this.balanceVel * dt;
    this.balanceVel *= 1 - dt * 2.8;

    const clampedT = Math.max(0, Math.min(1, this.railT));
    this.position.lerpVectors(rail.start, rail.end, clampedT);
    this.position.y += rail.radius + 0.02;

    const tx = rail.dir.x * this.railDirSign;
    const ty = rail.dir.y * this.railDirSign;
    const tz = rail.dir.z * this.railDirSign;
    this.velocity.set(tx * this.railSpeed, ty * this.railSpeed, tz * this.railSpeed);
    this.surfaceNormal.set(0, 1, 0);

    // Crisp instant pop off rail into another trick!
    if (input.jumpJustPressed) {
      this.lastRailId = rail.id;
      this.railCooldown = 0.26;
      this.activeRail = null;
      this.velocity.y = 10.4;
      this.jumpHoldTimer = 0.14;
      this.position.y += 0.14;
      this.enterAir();
      this.audio.playOlliePop(1.05);
      this.cameraRig.addPopImpulse(1.6);
      this.fx.emitSparks(this.position, new THREE.Vector3(-tx, 0, -tz), 14);
      return;
    }

    if (Math.abs(this.balance) > 1.1) {
      this.lastRailId = rail.id;
      this.railCooldown = 0.35;
      this.activeRail = null;
      this.triggerBail();
      return;
    }

    if (this.railT < 0 || this.railT > 1) {
      const nextSeg = this.park.findGrindCandidate(this.position, 0, rail.id);
      if (nextSeg && nextSeg.point.distanceTo(this.position) < 1.35) {
        this.activeRail = nextSeg.rail;
        this.railT = nextSeg.t;
        const dot = this.velocity.x * nextSeg.rail.dir.x + this.velocity.z * nextSeg.rail.dir.z;
        this.railDirSign = dot >= 0 ? 1 : -1;
        const ntx = nextSeg.rail.dir.x * this.railDirSign;
        const ntz = nextSeg.rail.dir.z * this.railDirSign;
        this.headingYaw = Math.atan2(-ntx, -ntz);
        return;
      }

      this.lastRailId = rail.id;
      this.railCooldown = 0.25;
      this.activeRail = null;
      this.velocity.y = Math.max(3.2, this.velocity.y + 2.4);
      this.enterAir();
    }
  }

  private awardAirSpinBonus(): void {
    const absDeg = Math.abs(THREE.MathUtils.radToDeg(this.airSpinAccum));
    const spinSteps = Math.round(absDeg / 180);
    if (spinSteps >= 1) {
      const deg = spinSteps * 180;
      const prefix = this.airSpinAccum > 0 ? 'FS' : 'BS';
      this.addComboTrick(`${prefix} ${deg}`, spinSteps * 250);
    }
    this.airSpinAccum = 0;
  }

  private handleLanding(
    groundY: number,
    groundNormal: THREE.Vector3,
    holdManual: boolean
  ): void {
    const impactSpeed = Math.abs(this.velocity.y);
    this.position.y = groundY;
    this.velocity.y = 0;
    this.surfaceNormal.copy(groundNormal);
    this.airBoostAvailable = true;
    this.jumpHoldTimer = 0;

    // Forgiving arcade catch window (only bail if slammed right in the middle of a flip)
    const midFlipCrash = !this.trickCompleted && this.trickTimer / this.trickDuration < 0.65;
    if (midFlipCrash) {
      this.triggerBail();
      return;
    }

    this.trickCompleted = true;
    this.trickKind = 'none';
    this.grabActive = false;
    this.board.trickPivot.rotation.set(0, 0, 0);

    this.awardAirSpinBonus();

    // Preserve true travel momentum cleanly on landing (never hurl sideways from small air-spin yaw!)
    const horizSpeed = this.getHorizontalSpeed();
    if (horizSpeed > 1.2) {
      const travelYaw = Math.atan2(-this.velocity.x, -this.velocity.z);
      this.headingYaw = travelYaw;
      this.yawVel = 0;

      // Downhill Landing Pump! Landing cleanly onto a downhill slope converts drop energy into speed!
      if (impactSpeed > 6.5 && groundNormal.z < -0.02 && !this.finished) {
        const pumpGain = Math.min(4.2, impactSpeed * 0.22);
        const boostedSpd = Math.min(MAX_BOOST_SPEED, horizSpeed + pumpGain);
        const dir = this.getForwardDir();
        this.velocity.x = dir.x * boostedSpd;
        this.velocity.z = dir.z * boostedSpd;
      }
    }

    // Weighty landing suspension compression + camera suspension dip + dust + urethane thud!
    this.landCompress = Math.min(1, 0.45 + impactSpeed * 0.055);
    this.audio.playLandThud(impactSpeed);
    this.cameraRig.addImpactDip(1.5 + impactSpeed * 0.28);
    this.fx.emitDustBurst(this.position, Math.min(16, Math.floor(6 + impactSpeed * 0.72)), 2.2);
    if (impactSpeed > 11.0) {
      this.cameraRig.addShake(Math.min(0.24, impactSpeed * 0.014));
    }

    if (holdManual && horizSpeed > 2.0 && this.comboMultiplier > 0) {
      this.mode = 'manual';
      this.balance = 0;
      this.balanceVel = (Math.random() - 0.5) * 0.28;
      this.manualActiveTime = 0;
      this.addComboTrick('MANUAL', 150);
    } else {
      this.mode = 'ground';
      this.bankCombo();
    }
  }

  private addComboTrick(label: string, points: number): void {
    this.comboScore += points;
    this.comboMultiplier += 1;
    this.currentTrickLabel = label;
    this.comboTricks.push(label);
    if (this.comboTricks.length > 6) {
      this.comboTricks.shift();
    }
  }

  private bankCombo(): void {
    if (this.comboScore <= 0 || this.comboMultiplier <= 0) {
      this.comboScore = 0;
      this.comboMultiplier = 0;
      this.comboTricks = [];
      this.currentTrickLabel = '';
      return;
    }

    const total = this.comboScore * this.comboMultiplier;
    this.score += total;
    if (total > this.bestCombo) {
      this.bestCombo = total;
    }

    if (this.comboMultiplier >= 3) {
      this.fx.emitConfettiBurst(this.position, 22);
    }

    this.lastEvent = {
      type: 'bank',
      score: total,
      multiplier: this.comboMultiplier,
      summary: this.comboTricks.slice(-3).join(' + '),
      timestamp: performance.now(),
    };
    this.audio.playComboBank(this.comboMultiplier);

    this.comboScore = 0;
    this.comboMultiplier = 0;
    this.comboTricks = [];
    this.currentTrickLabel = '';
  }

  private triggerBail(): void {
    this.mode = 'bail';
    this.bailTimer = 0.68;
    this.trickKind = 'none';
    this.trickCompleted = true;
    this.grabActive = false;
    this.board.trickPivot.rotation.set(0, 0, 0);

    if (this.comboScore > 0) {
      this.lastEvent = {
        type: 'bail',
        score: this.comboScore * Math.max(1, this.comboMultiplier),
        multiplier: this.comboMultiplier,
        summary: 'BAILED',
        timestamp: performance.now(),
      };
    }

    this.comboScore = 0;
    this.comboMultiplier = 0;
    this.comboTricks = [];
    this.currentTrickLabel = 'BAILED!';
    this.velocity.multiplyScalar(0.35);
    this.audio.playBail();
    this.cameraRig.addShake(0.32);
    this.cameraRig.addImpactDip(4.0);
    this.fx.emitDustBurst(this.position, 14, 2.6);
  }

  private updateBail(dt: number): void {
    this.bailTimer -= dt;
    this.velocity.x *= 1 - dt * 4.5;
    this.velocity.z *= 1 - dt * 4.5;
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
    const surface = this.park.sampleSurface(this.position.x, this.position.z, this.position.y);
    this.position.y = surface.height;

    if (this.bailTimer <= 0) {
      this.mode = 'ground';
      this.currentTrickLabel = '';
    }
  }

  private syncTransforms(dt: number, time: number, pushing: boolean): void {
    this.smoothNormal.lerp(this.surfaceNormal, Math.min(1, dt * 11)).normalize();
    this.alignQuat.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.smoothNormal);
    this.yawQuat.setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      this.headingYaw + this.powerslideAngle
    );

    this.root.position.copy(this.position);
    this.root.quaternion.multiplyQuaternions(this.alignQuat, this.yawQuat);

    // Project soft grounded contact shadow onto the exact surface directly below the skateboard!
    const groundBelow = this.park.sampleSurface(this.position.x, this.position.z, this.position.y + 0.35);
    const altitude = Math.max(0, this.position.y - groundBelow.height);
    this.contactShadow.position.set(this.position.x, groundBelow.height + 0.032, this.position.z);
    const qShadowAlign = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      groundBelow.normal
    );
    const qShadowYaw = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      this.headingYaw + this.powerslideAngle
    );
    this.contactShadow.quaternion.multiplyQuaternions(qShadowAlign, qShadowYaw);
    const altScale = 1 / (1 + altitude * 0.28);
    this.contactShadow.scale.set(altScale, 1, altScale);
    this.contactShadowMat.opacity = Math.max(0.08, 0.72 * altScale);

    if (this.mode === 'manual') {
      this.manualPitch = THREE.MathUtils.lerp(this.manualPitch, 0.28 + this.balance * 0.08, Math.min(1, dt * 12));
      this.board.trickPivot.rotation.set(this.manualPitch, 0, -this.carveLean * 0.14);
    } else if (this.mode === 'grind') {
      const targetGrindYaw = this.railIsBoardslide ? Math.PI * 0.48 : 0;
      this.board.trickPivot.rotation.y = THREE.MathUtils.lerp(
        this.board.trickPivot.rotation.y,
        targetGrindYaw,
        Math.min(1, dt * 16)
      );
      this.board.trickPivot.rotation.x = THREE.MathUtils.lerp(this.board.trickPivot.rotation.x, 0, Math.min(1, dt * 12));
      this.board.trickPivot.rotation.z = THREE.MathUtils.lerp(
        this.board.trickPivot.rotation.z,
        this.balance * 0.22,
        Math.min(1, dt * 12)
      );
    } else if (this.trickCompleted) {
      this.manualPitch = THREE.MathUtils.lerp(this.manualPitch, 0, Math.min(1, dt * 12));
      // Deeper physical board edge roll during hard carves!
      const targetCarveRoll = this.mode === 'ground' ? -this.carveLean * 0.24 : 0;
      this.board.trickPivot.rotation.x = THREE.MathUtils.lerp(this.board.trickPivot.rotation.x, 0, Math.min(1, dt * 10));
      this.board.trickPivot.rotation.y = THREE.MathUtils.lerp(this.board.trickPivot.rotation.y, 0, Math.min(1, dt * 12));
      this.board.trickPivot.rotation.z = THREE.MathUtils.lerp(
        this.board.trickPivot.rotation.z,
        targetCarveRoll,
        Math.min(1, dt * 11)
      );
    }

    const groundRollSpeed = this.mode === 'ground' || this.mode === 'manual' ? this.getHorizontalSpeed() : 0;
    const powersliding = this.mode === 'ground' && Math.abs(this.powerslideAngle) > 0.25;
    this.board.updateVisuals(dt, groundRollSpeed, this.carveLean);

    const feedback = this.skater.update({
      time,
      delta: dt,
      mode: this.mode,
      speed: this.getHorizontalSpeed(),
      pushing,
      tucking: this.tucking,
      powersliding,
      steer: this.carveLean,
      ollieCharge: this.ollieCharge,
      landCompress: this.landCompress,
      trickKind: this.trickKind,
      trickProgress: this.trickCompleted ? 0 : Math.min(1, this.trickTimer / this.trickDuration),
      balance: this.balance,
      manualPitch: this.manualPitch,
      boardslide: this.railIsBoardslide,
      bailTimer: this.bailTimer,
    });

    this.lastPushThrust = feedback.pushThrust;

    if (feedback.pushFootPlanted) {
      this.audio.playPushStep(0.72 + Math.min(0.35, groundRollSpeed * 0.025));
      const worldFoot = feedback.pushFootLocalPos
        .clone()
        .applyQuaternion(this.root.quaternion)
        .add(this.root.position);
      this.fx.emitDustBurst(worldFoot, 5, 0.95);
    } else if (feedback.pushFootGrounded) {
      this.pushDustTimer += dt;
      if (this.pushDustTimer > 0.09) {
        this.pushDustTimer = 0;
        const worldFoot = feedback.pushFootLocalPos
          .clone()
          .applyQuaternion(this.root.quaternion)
          .add(this.root.position);
        this.fx.emitDustBurst(worldFoot, 2, 0.7);
      }
    }
  }
}
