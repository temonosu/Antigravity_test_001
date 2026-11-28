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

const GRAVITY = 23.0;
const MAX_CRUISE_SPEED = 22.5;
const MAX_BOOST_SPEED = 32.0;
const PUSH_ACCEL = 17.5;
const GROUND_DRAG = 0.28;
const BRAKE_DRAG = 5.0;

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

  // Arcade boost & mid-air double-jump ("Air Kick")
  public boostTimer = 0;
  private airBoostAvailable = true;

  // Balance meter for grinds & manuals (-1..1)
  public balance = 0;
  private balanceVel = 0;

  // Surface alignment
  private readonly surfaceNormal = new THREE.Vector3(0, 1, 0);
  private readonly smoothNormal = new THREE.Vector3(0, 1, 0);
  private readonly alignQuat = new THREE.Quaternion();
  private readonly yawQuat = new THREE.Quaternion();

  // Timers & game feel buffers
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private landCompress = 0;
  private bailTimer = 0;
  private steerSmoothed = 0;
  private powerslideAngle = 0;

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
    this.airBoostAvailable = true;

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
    return this.steerSmoothed;
  }

  public isTricking(): boolean {
    return this.mode === 'air' && !this.trickCompleted;
  }

  public update(delta: number, time: number, input: ControlInput, active: boolean): void {
    const dt = Math.min(delta, 0.05);

    if (!active) {
      this.syncTransforms(dt, time, false);
      this.audio.updateContinuous(0, true, false, false);
      return;
    }

    // Advance race clock & course progress until crossing Finish Gate
    if (!this.finished) {
      this.raceTime += dt;
    }
    this.courseProgress = Math.max(0, Math.min(1, -this.position.z / COURSE_LENGTH));

    // Decay transient timers
    this.landCompress = Math.max(0, this.landCompress - dt * 3.8);
    this.boostTimer = Math.max(0, this.boostTimer - dt);
    this.railCooldown = Math.max(0, this.railCooldown - dt);
    if (this.railCooldown <= 0) this.lastRailId = null;

    if (input.jumpJustPressed) {
      this.jumpBufferTimer = 0.14;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    const keySteer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const analog = input.analogSteer ?? 0;
    const steerTarget = Math.abs(analog) > 0.04 ? analog : keySteer;
    this.steerSmoothed += (steerTarget - this.steerSmoothed) * Math.min(1, dt * 14);

    if (this.mode === 'bail') {
      this.updateBail(dt);
    } else if (this.mode === 'grind') {
      this.updateGrind(dt, input);
    } else if (this.mode === 'air') {
      this.updateAir(dt, input);
    } else {
      this.updateGroundOrManual(dt, input);
    }

    if (this.mode !== 'bail') {
      this.checkCityGimmicks(dt);
    }

    const speed = this.getHorizontalSpeed();
    const powersliding = this.mode === 'ground' && input.brake && speed > 4.5;
    this.audio.updateContinuous(
      speed,
      this.mode === 'ground' || this.mode === 'manual',
      this.mode === 'grind',
      powersliding
    );

    this.syncTransforms(dt, time, input.forward && this.mode === 'ground');
  }

  private checkCityGimmicks(dt: number): void {
    // 0. Sector Checkpoints & Harbor Finish Line!
    for (const cp of this.park.checkpoints) {
      if (!cp.passed && this.position.z <= cp.z) {
        cp.passed = true;
        this.sector = cp.index + 1;
        this.boostTimer = Math.max(this.boostTimer, 1.0);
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
      // Compute overall S / A / B / C rank combining speed + trick style + Flow Rings!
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
        this.boostTimer = 1.75;
        const targetSpd = Math.max(this.getHorizontalSpeed() + 9.0, 28.0);
        this.velocity.x = pad.dir.x * Math.min(MAX_BOOST_SPEED, targetSpd);
        this.velocity.z = pad.dir.z * Math.min(MAX_BOOST_SPEED, targetSpd);
        this.headingYaw = Math.atan2(-pad.dir.x, -pad.dir.z);
        this.audio.playBoost();
        this.cameraRig.addShake(0.18);
        this.fx.emitShockRing(this.position, '#ff4d24', 3.6);
        this.fx.emitSparks(this.position, pad.dir.clone().negate(), 12);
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
        this.velocity.y = bp.launchVy;
        this.airBoostAvailable = true;
        this.enterAir();
        this.audio.playBounce();
        this.cameraRig.addShake(0.22);
        this.fx.emitShockRing(this.position, '#ffbe0b', 4.0);
        this.fx.emitConfettiBurst(this.position, 16);
        this.addComboTrick('BOING LAUNCH', 400);
        break;
      }
    }

    // 3. Collectible Floating Flow Rings!
    for (const ring of this.park.flowRings) {
      if (ring.collected) continue;
      const dist = this.position.distanceTo(ring.pos);
      if (dist <= ring.radius + 0.75) {
        ring.collected = true;
        this.ringsCollected++;
        this.boostTimer = Math.max(this.boostTimer, 0.8);
        this.airBoostAvailable = true;
        this.audio.playRingCollect(this.ringsCollected);
        this.fx.emitConfettiBurst(ring.pos, 26);
        this.fx.emitShockRing(ring.pos, '#ffbe0b', 3.4);
        this.addComboTrick('FLOW RING', 500);
      }
    }
  }

  private updateGroundOrManual(dt: number, input: ControlInput): void {
    this.coyoteTimer = 0.16;
    this.airBoostAvailable = true;

    const fwd = this.getForwardDir();
    const speed = this.getHorizontalSpeed();
    const signedSpeed = this.velocity.x * fwd.x + this.velocity.z * fwd.z;
    const isMoving = speed > 0.15;

    const maxAllowedSpeed = this.boostTimer > 0 ? MAX_BOOST_SPEED : MAX_CRUISE_SPEED;

    const turnSpeed =
      this.mode === 'manual'
        ? 2.0
        : THREE.MathUtils.lerp(2.9, 1.85, Math.min(1, speed / MAX_CRUISE_SPEED));
    if (Math.abs(this.steerSmoothed) > 0.01) {
      this.headingYaw += this.steerSmoothed * turnSpeed * dt;
    }
    this.getForwardDir(fwd);

    // Powerslide & Braking
    const powersliding = input.brake && speed > 4.5 && this.mode === 'ground';
    const targetSlideAngle = powersliding ? (this.steerSmoothed >= 0 ? 0.72 : -0.72) : 0;
    this.powerslideAngle += (targetSlideAngle - this.powerslideAngle) * Math.min(1, dt * 11);

    if (powersliding && Math.random() < dt * 24) {
      this.fx.emitDustBurst(this.position, 2, 1.4);
    }

    // Acceleration / Drag (synced to grounded sneaker kick!)
    let forwardSpeed = Math.max(0, signedSpeed);
    if (input.forward && !input.brake) {
      const accelBoost = forwardSpeed < 6.0 ? 1.45 : 1.0;
      const strideMod = 0.45 + this.lastPushThrust * 1.15;
      forwardSpeed = Math.min(maxAllowedSpeed, forwardSpeed + PUSH_ACCEL * accelBoost * strideMod * dt);
    } else if (input.brake) {
      forwardSpeed = Math.max(0, forwardSpeed - (BRAKE_DRAG + forwardSpeed * 0.55) * dt);
    } else {
      const drag = this.boostTimer > 0 ? 0.12 : GROUND_DRAG;
      forwardSpeed = Math.max(0, forwardSpeed - (drag + forwardSpeed * 0.038) * dt);
    }

    const targetVx = fwd.x * forwardSpeed;
    const targetVz = fwd.z * forwardSpeed;
    const gripLerp = Math.min(1, dt * (powersliding ? 3.6 : 12.0));
    this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, targetVx, gripLerp);
    this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, targetVz, gripLerp);

    const surfaceBefore = this.park.sampleSurface(this.position.x, this.position.z, this.position.y);
    // Natural exhilarating downhill gravity flow along the hillside street!
    if (!this.finished && !input.brake && this.position.z > -COURSE_LENGTH) {
      const roadSlope = this.park.getRoadNormal(this.position.z);
      const downhillPull = Math.max(0, -roadSlope.z) * GRAVITY * 0.42;
      this.velocity.z -= downhillPull * dt;
    }

    const prevY = this.position.y;
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;

    const hitWall = this.park.resolveBoundaries(this.position, this.velocity);
    if (hitWall && speed > 5) {
      this.cameraRig.addShake(0.1);
    }

    const surface = this.park.sampleSurface(this.position.x, this.position.z, this.position.y);
    const heightDiff = surface.height - prevY;
    const slopeVy = heightDiff / Math.max(0.004, dt);

    const ridingOffDrop = prevY - surface.height > 0.45;
    const launchingOffRampLip =
      surfaceBefore.isRamp && !surface.isRamp && speed > 5.5 && prevY > this.park.getRoadBaseY(this.position.z) + 0.55;

    if (launchingOffRampLip) {
      const rampSlopeY = Math.min(15.5, Math.max(6.2, speed * 0.68));
      this.velocity.y = rampSlopeY;
      this.enterAir();
      this.fx.emitShockRing(this.position, '#ff4d24', 2.4);
      this.addComboTrick('STREET LAUNCH', 280);
      return;
    }

    if (ridingOffDrop) {
      this.velocity.y = Math.max(-0.5, Math.min(4.5, slopeVy * 0.38));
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
        this.balanceVel = (Math.random() - 0.5) * 0.4;
        this.manualActiveTime = 0;
        this.addComboTrick('MANUAL', 150);
      }
      this.manualActiveTime += dt;
      this.comboScore += Math.round(200 * dt);
      this.balanceVel += (Math.sin(this.manualActiveTime * 2.9) * 0.8 + this.balance * 1.25) * dt;
      this.balanceVel -= this.steerSmoothed * 4.0 * dt;
      this.balance += this.balanceVel * dt;
      this.balanceVel *= 1 - dt * 2.4;

      if (Math.abs(this.balance) > 1.0) {
        this.mode = 'ground';
        this.bankCombo();
      }
    } else if (this.mode === 'manual') {
      this.mode = 'ground';
      this.bankCombo();
    }

    // Ollie Charge & Snap Release
    if (input.jumpHeld) {
      this.ollieCharge = Math.min(1, this.ollieCharge + dt * 3.1);
    }

    if (input.jumpJustReleased || (this.jumpBufferTimer > 0 && !input.jumpHeld)) {
      const charge = Math.max(0.32, this.ollieCharge);
      this.performOllie(charge, surface.isRamp);
      this.ollieCharge = 0;
      this.jumpBufferTimer = 0;
    }
  }

  private performOllie(charge: number, onRamp: boolean): void {
    const basePop = THREE.MathUtils.lerp(8.6, 11.4, charge);
    const rampBonus = onRamp ? Math.min(4.2, this.getHorizontalSpeed() * 0.25) : 0;

    this.velocity.y = Math.max(this.velocity.y * 0.4, 0) + basePop + rampBonus;
    this.position.y += 0.09;
    this.enterAir();

    this.audio.playOlliePop(0.85 + charge * 0.45);
    this.fx.emitDustBurst(this.position, 7, 1.8);
    this.board.trickPivot.rotation.x = 0.45;

    if (this.comboMultiplier === 0) {
      this.currentTrickLabel = 'OLLIE';
    }
  }

  private enterAir(): void {
    this.mode = 'air';
    this.airTime = 0;
    this.airSpinAccum = 0;
    this.trickKind = 'none';
    this.trickTimer = 0;
    this.trickCompleted = true;
    this.grabActive = false;
    this.surfaceNormal.set(0, 1, 0);
  }

  private updateAir(dt: number, input: ControlInput): void {
    this.airTime += dt;
    this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);

    // Coyote-time ollie OR joyful mid-air Double-Jump ("AIR KICK")!
    if (input.jumpJustPressed) {
      if (this.coyoteTimer > 0) {
        this.performOllie(0.65, false);
        this.coyoteTimer = 0;
        return;
      } else if (this.airBoostAvailable && this.airTime > 0.14) {
        this.airBoostAvailable = false;
        this.velocity.y = Math.max(this.velocity.y * 0.35, 0) + 9.4;
        const fwd = this.getForwardDir();
        this.velocity.x += fwd.x * 2.2;
        this.velocity.z += fwd.z * 2.2;
        this.audio.playAirKick();
        this.fx.emitShockRing(this.position, '#00d2df', 2.8);
        this.addComboTrick('AIR KICK', 200);
      }
    }

    // Subtle arcade apex hang-time! (Slightly floatier near top of jump arc for effortless tricks)
    const gravScale = Math.abs(this.velocity.y) < 3.4 ? 0.66 : 1.0;
    this.velocity.y -= GRAVITY * gravScale * dt;

    // Gentle arcade air steering assist so aiming for rooftops & skyline rails feels awesome!
    if (Math.abs(this.steerSmoothed) > 0.08) {
      const spinDelta = this.steerSmoothed * 4.55 * dt;
      this.headingYaw += spinDelta;
      this.airSpinAccum += spinDelta;
    }

    this.position.addScaledVector(this.velocity, dt);
    this.park.resolveBoundaries(this.position, this.velocity);

    // Flip tricks & grabs
    if (this.trickCompleted) {
      if (input.trickTreflip) {
        this.startAirTrick('treflip', 0.44, '360 TREFLIP', 550);
      } else if (input.trickKickflip) {
        this.startAirTrick('kickflip', 0.38, 'KICKFLIP', 350);
      } else if (input.trickShuvit) {
        this.startAirTrick('shuvit', 0.36, 'POP SHUVIT', 300);
      } else if (input.grabOrManualHeld && this.airTime > 0.09) {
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
    if (this.position.y <= surface.height && this.velocity.y <= 0.6) {
      this.handleLanding(surface.height, surface.normal, input.grabOrManualHeld);
    }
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
    const popArc = Math.sin(p * Math.PI) * 0.34;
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
    // Arcade rail speed guarantee (never stalls on long skyline rails!)
    const minRailSpd = rail.kind === 'skyrail' ? 13.8 : 9.2;
    this.railSpeed = Math.max(minRailSpd, Math.min(MAX_BOOST_SPEED, Math.abs(dot) + 3.2));

    const fwd = this.getForwardDir();
    const alignDot = Math.abs(fwd.x * rail.dir.x + fwd.z * rail.dir.z);
    this.railIsBoardslide = alignDot < 0.72;

    const travelDirX = rail.dir.x * this.railDirSign;
    const travelDirZ = rail.dir.z * this.railDirSign;
    this.headingYaw = Math.atan2(-travelDirX, -travelDirZ);

    this.position.copy(point);
    this.position.y += rail.radius + 0.02;
    this.velocity.set(
      travelDirX * this.railSpeed,
      rail.dir.y * this.railDirSign * this.railSpeed,
      travelDirZ * this.railSpeed
    );

    this.balance = 0;
    this.balanceVel = (Math.random() - 0.5) * 0.45;

    this.audio.playRailClank();
    this.cameraRig.addShake(0.18);
    this.fx.emitSparks(this.position, new THREE.Vector3(-travelDirX, 0, -travelDirZ), 14);
    this.fx.emitShockRing(this.position, '#00d2df', 2.0);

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

    const slopeAssist = -rail.dir.y * this.railDirSign * GRAVITY * 0.45;
    const minSpd = rail.kind === 'skyrail' ? 12.5 : 7.5;
    this.railSpeed = Math.max(minSpd, Math.min(MAX_BOOST_SPEED, this.railSpeed + slopeAssist * dt));
    this.railT += (this.railDirSign * this.railSpeed * dt) / Math.max(0.1, rail.length);

    this.sparkTimer += dt;
    if (this.sparkTimer > 0.028) {
      this.sparkTimer = 0;
      const back = rail.dir.clone().multiplyScalar(-this.railDirSign);
      this.fx.emitSparks(this.position, back, 3);
    }

    this.comboScore += Math.round((rail.kind === 'skyrail' ? 480 : 360) * dt);

    // Forgiving yet playful balance sway
    this.balanceVel += (Math.sin(this.railT * 10) * 0.95 + this.balance * 1.1) * dt;
    this.balanceVel -= this.steerSmoothed * 4.5 * dt;
    this.balance += this.balanceVel * dt;
    this.balanceVel *= 1 - dt * 2.6;

    const clampedT = Math.max(0, Math.min(1, this.railT));
    this.position.lerpVectors(rail.start, rail.end, clampedT);
    this.position.y += rail.radius + 0.02;

    const tx = rail.dir.x * this.railDirSign;
    const ty = rail.dir.y * this.railDirSign;
    const tz = rail.dir.z * this.railDirSign;
    this.velocity.set(tx * this.railSpeed, ty * this.railSpeed, tz * this.railSpeed);
    this.surfaceNormal.set(0, 1, 0);

    // Jump off rail cleanly into another trick!
    if (input.jumpJustPressed || input.jumpJustReleased) {
      this.lastRailId = rail.id;
      this.railCooldown = 0.26;
      this.activeRail = null;
      this.velocity.y = 9.4;
      this.position.y += 0.14;
      this.enterAir();
      this.audio.playOlliePop(1.0);
      this.fx.emitSparks(this.position, new THREE.Vector3(-tx, 0, -tz), 12);
      return;
    }

    if (Math.abs(this.balance) > 1.08) {
      this.lastRailId = rail.id;
      this.railCooldown = 0.35;
      this.activeRail = null;
      this.triggerBail();
      return;
    }

    if (this.railT < 0 || this.railT > 1) {
      // Seamlessly transfer to the next curved guardrail / skyrail segment if connected!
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
      this.velocity.y = Math.max(2.6, this.velocity.y + 2.2);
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

    // Forgiving arcade catch window (only bail if slammed right in the middle of a flip)
    const midFlipCrash = !this.trickCompleted && this.trickTimer / this.trickDuration < 0.68;
    if (midFlipCrash) {
      this.triggerBail();
      return;
    }

    this.trickCompleted = true;
    this.trickKind = 'none';
    this.grabActive = false;
    this.board.trickPivot.rotation.set(0, 0, 0);

    this.awardAirSpinBonus();

    const horizSpeed = this.getHorizontalSpeed();
    if (horizSpeed > 1.2) {
      const fwd = this.getForwardDir();
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, fwd.x * horizSpeed, 0.78);
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, fwd.z * horizSpeed, 0.78);
    }

    this.landCompress = Math.min(1, 0.42 + impactSpeed * 0.05);
    this.audio.playLandThud(impactSpeed);
    this.fx.emitDustBurst(this.position, Math.min(14, Math.floor(5 + impactSpeed * 0.65)), 2.0);
    if (impactSpeed > 8.0) {
      this.cameraRig.addShake(Math.min(0.24, impactSpeed * 0.015));
    }

    if (holdManual && horizSpeed > 2.0 && this.comboMultiplier > 0) {
      this.mode = 'manual';
      this.balance = 0;
      this.balanceVel = (Math.random() - 0.5) * 0.3;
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
    this.cameraRig.addShake(0.3);
    this.fx.emitDustBurst(this.position, 12, 2.5);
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
    this.smoothNormal.lerp(this.surfaceNormal, Math.min(1, dt * 12)).normalize();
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
      this.board.trickPivot.rotation.set(this.manualPitch, 0, -this.steerSmoothed * 0.12);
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
      const targetCarveRoll = this.mode === 'ground' ? -this.steerSmoothed * 0.16 : 0;
      this.board.trickPivot.rotation.x = THREE.MathUtils.lerp(this.board.trickPivot.rotation.x, 0, Math.min(1, dt * 10));
      this.board.trickPivot.rotation.y = THREE.MathUtils.lerp(this.board.trickPivot.rotation.y, 0, Math.min(1, dt * 12));
      this.board.trickPivot.rotation.z = THREE.MathUtils.lerp(
        this.board.trickPivot.rotation.z,
        targetCarveRoll,
        Math.min(1, dt * 12)
      );
    }

    const groundRollSpeed = this.mode === 'ground' || this.mode === 'manual' ? this.getHorizontalSpeed() : 0;
    const powersliding = this.mode === 'ground' && Math.abs(this.powerslideAngle) > 0.25;
    this.board.updateVisuals(dt, groundRollSpeed, this.steerSmoothed);

    const feedback = this.skater.update({
      time,
      delta: dt,
      mode: this.mode,
      speed: this.getHorizontalSpeed(),
      pushing,
      powersliding,
      steer: this.steerSmoothed,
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
      this.audio.playPushStep(0.65 + Math.min(0.35, groundRollSpeed * 0.025));
      const worldFoot = feedback.pushFootLocalPos.clone().applyQuaternion(this.root.quaternion).add(this.root.position);
      this.fx.emitDustBurst(worldFoot, 4, 0.85);
    } else if (feedback.pushFootGrounded) {
      this.pushDustTimer += dt;
      if (this.pushDustTimer > 0.095) {
        this.pushDustTimer = 0;
        const worldFoot = feedback.pushFootLocalPos.clone().applyQuaternion(this.root.quaternion).add(this.root.position);
        this.fx.emitDustBurst(worldFoot, 2, 0.65);
      }
    }
  }
}
