import * as THREE from 'three';
import type { SkateAudio } from './audio/SkateAudio';
import type { CameraRig } from './CameraRig';
import type { FXSystem } from './FXSystem';
import { SkateboardModel } from './models/SkateboardModel';
import { SkaterModel } from './models/SkaterModel';
import type { SkatePark } from './models/SkatePark';
import type { ComboEvent, RailSegment, SkaterMode, TrickKind } from './types';

export interface ControlInput {
  forward: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  jumpHeld: boolean;
  jumpJustPressed: boolean;
  jumpJustReleased: boolean;
  trickKickflip: boolean;
  trickShuvit: boolean;
  trickTreflip: boolean;
  grabOrManualHeld: boolean;
}

const GRAVITY = 24.5;
const MAX_SPEED = 17.5;
const PUSH_ACCEL = 15.5;
const GROUND_DRAG = 0.42;
const BRAKE_DRAG = 4.6;

export class SkaterController {
  public readonly root = new THREE.Group();
  public readonly board = new SkateboardModel();
  public readonly skater = new SkaterModel();

  public readonly position = new THREE.Vector3(0, 0, 17.5);
  public readonly velocity = new THREE.Vector3(0, 0, 0);
  public headingYaw = 0; // 0 means facing -Z (north toward center funbox!)

  public mode: SkaterMode = 'ground';
  public ollieCharge = 0;

  // Score & Combo tracking
  public score = 0;
  public bestCombo = 0;
  public comboScore = 0;
  public comboMultiplier = 0;
  public comboTricks: string[] = [];
  public currentTrickLabel = '';
  public lastEvent: ComboEvent | null = null;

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
  private trickDuration = 0.42;
  private trickCompleted = true;
  private grabActive = false;
  private grabTime = 0;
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

    this.root.add(this.board.root);
    this.root.add(this.skater.root);
    this.reset();
  }

  public reset(): void {
    this.position.set(0, 0, 18.5);
    this.velocity.set(0, 0, 0);
    this.headingYaw = 0;
    this.mode = 'ground';
    this.ollieCharge = 0;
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
    this.smoothNormal.set(0, 1, 0);
    this.board.trickPivot.rotation.set(0, 0, 0);
    this.syncTransforms(0.016, 0, false);
  }

  public getForwardDir(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(-Math.sin(this.headingYaw), 0, -Math.cos(this.headingYaw));
  }

  public getHorizontalSpeed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  public update(delta: number, time: number, input: ControlInput, active: boolean): void {
    const dt = Math.min(delta, 0.05);

    if (!active) {
      // Gentle idle stance on title screen
      this.syncTransforms(dt, time, false);
      this.audio.updateContinuous(0, true, false, false);
      return;
    }

    // Decay transient timers
    this.landCompress = Math.max(0, this.landCompress - dt * 3.8);
    this.railCooldown = Math.max(0, this.railCooldown - dt);
    if (this.railCooldown <= 0) this.lastRailId = null;

    if (input.jumpJustPressed) {
      this.jumpBufferTimer = 0.14;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    const steerTarget = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    this.steerSmoothed += (steerTarget - this.steerSmoothed) * Math.min(1, dt * 12);

    if (this.mode === 'bail') {
      this.updateBail(dt);
    } else if (this.mode === 'grind') {
      this.updateGrind(dt, input);
    } else if (this.mode === 'air') {
      this.updateAir(dt, input);
    } else {
      this.updateGroundOrManual(dt, input);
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

  private updateGroundOrManual(dt: number, input: ControlInput): void {
    this.coyoteTimer = 0.14;

    const fwd = this.getForwardDir();
    let speed = this.getHorizontalSpeed();

    // Determine whether skater is moving forward relative to board facing
    const signedSpeed = this.velocity.x * fwd.x + this.velocity.z * fwd.z;
    const isMoving = speed > 0.15;

    // Turning / carving responsiveness (nimble at low speed, smooth arcs at high speed)
    const turnSpeed = this.mode === 'manual' ? 1.85 : THREE.MathUtils.lerp(2.75, 1.75, Math.min(1, speed / MAX_SPEED));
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

    // Acceleration / Drag (rhythmic grounded push surge synced to skater's sneaker kick!)
    let forwardSpeed = Math.max(0, signedSpeed);
    if (input.forward && !input.brake) {
      const accelBoost = forwardSpeed < 5.5 ? 1.4 : 1.0;
      // Smooth baseline momentum + pronounced propulsion surge right during grounded concrete kick!
      const strideMod = 0.42 + this.lastPushThrust * 1.18;
      forwardSpeed = Math.min(MAX_SPEED, forwardSpeed + PUSH_ACCEL * accelBoost * strideMod * dt);
    } else if (input.brake) {
      forwardSpeed = Math.max(0, forwardSpeed - (BRAKE_DRAG + forwardSpeed * 0.55) * dt);
    } else {
      forwardSpeed = Math.max(0, forwardSpeed - (GROUND_DRAG + forwardSpeed * 0.045) * dt);
    }

    // Re-project horizontal velocity cleanly along carved heading (tight grip with slight carve drift!)
    const targetVx = fwd.x * forwardSpeed;
    const targetVz = fwd.z * forwardSpeed;
    const gripLerp = Math.min(1, dt * (powersliding ? 3.5 : 11.5));
    this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, targetVx, gripLerp);
    this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, targetVz, gripLerp);

    // Ramp downhill gravity assist & pumping feel
    const surfaceBefore = this.park.sampleSurface(this.position.x, this.position.z, this.position.y);
    if (surfaceBefore.isRamp) {
      this.velocity.x += surfaceBefore.normal.x * GRAVITY * 0.62 * dt;
      this.velocity.z += surfaceBefore.normal.z * GRAVITY * 0.62 * dt;
    }

    // Advance horizontal position
    const prevY = this.position.y;
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;

    // Boundary & planter wall bounce
    const hitWall = this.park.resolveBoundaries(this.position, this.velocity);
    if (hitWall && speed > 5) {
      this.cameraRig.addShake(0.12);
    }

    // Query new surface height
    const surface = this.park.sampleSurface(this.position.x, this.position.z, this.position.y);
    const heightDiff = surface.height - prevY;

    // Detect ramp launch or riding off an elevated ledge/stair lip!
    const slopeVy = heightDiff / Math.max(0.004, dt);
    const ridingOffDrop = prevY - surface.height > 0.36;
    const launchingOffRampLip =
      surfaceBefore.isRamp && !surface.isRamp && speed > 6.5 && prevY > 0.6;

    if (launchingOffRampLip) {
      // Smoothly launch upward off quarter-pipe / kicker lip!
      const rampSlopeY = Math.min(12.5, Math.max(4.5, speed * 0.62));
      this.velocity.y = rampSlopeY;
      this.enterAir();
      this.addComboTrick('RAMP AIR', 200);
      return;
    }

    if (ridingOffDrop) {
      this.velocity.y = Math.max(-1.0, Math.min(4.0, slopeVy * 0.35));
      this.enterAir();
      return;
    }

    // Stick cleanly to concrete / ramp contour
    this.position.y = surface.height;
    this.velocity.y = Math.max(0, slopeVy);
    this.surfaceNormal.copy(surface.normal);

    // Manual toggle & balance (Shift while moving!)
    if (input.grabOrManualHeld && isMoving && !input.brake && !surface.isRamp) {
      if (this.mode !== 'manual') {
        this.mode = 'manual';
        this.balance = 0;
        this.balanceVel = (Math.random() - 0.5) * 0.45;
        this.manualActiveTime = 0;
        this.addComboTrick('MANUAL', 150);
      }
      this.manualActiveTime += dt;
      this.comboScore += Math.round(180 * dt);
      // Organic balance drift countered by left/right
      this.balanceVel += (Math.sin(this.manualActiveTime * 3.1) * 0.9 + this.balance * 1.4) * dt;
      this.balanceVel -= this.steerSmoothed * 3.8 * dt;
      this.balance += this.balanceVel * dt;
      this.balanceVel *= 1 - dt * 2.2;

      if (Math.abs(this.balance) > 1.0) {
        // Dropped out of manual cleanly (loses manual bonus or bails if huge combo)
        this.mode = 'ground';
        this.bankCombo();
      }
    } else if (this.mode === 'manual') {
      this.mode = 'ground';
      this.bankCombo();
    }

    // Ollie Charge & Snap Release (or buffered instant jump)
    if (input.jumpHeld) {
      this.ollieCharge = Math.min(1, this.ollieCharge + dt * 2.8);
    }

    if (input.jumpJustReleased || (this.jumpBufferTimer > 0 && !input.jumpHeld)) {
      const charge = Math.max(0.28, this.ollieCharge);
      this.performOllie(charge, surface.isRamp);
      this.ollieCharge = 0;
      this.jumpBufferTimer = 0;
    }
  }

  private performOllie(charge: number, onRamp: boolean): void {
    const basePop = THREE.MathUtils.lerp(7.9, 10.6, charge);
    const rampBonus = onRamp ? Math.min(3.5, this.getHorizontalSpeed() * 0.22) : 0;

    this.velocity.y = Math.max(this.velocity.y * 0.35, 0) + basePop + rampBonus;
    this.position.y += 0.08;
    this.enterAir();

    this.audio.playOlliePop(0.8 + charge * 0.45);
    this.fx.emitDustBurst(this.position, 7, 1.8);
    this.board.trickPivot.rotation.x = 0.42; // Snappy tail-down pop kick!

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
    this.grabTime = 0;
    this.surfaceNormal.set(0, 1, 0);
  }

  private updateAir(dt: number, input: ControlInput): void {
    this.airTime += dt;
    this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);

    // Coyote-time ollie if player rolled off an edge and pressed Space immediately
    if (this.coyoteTimer > 0 && (input.jumpJustPressed || input.jumpJustReleased)) {
      this.performOllie(0.65, false);
      this.coyoteTimer = 0;
      return;
    }

    // Apply gravity & air drift
    this.velocity.y -= GRAVITY * dt;
    this.position.addScaledVector(this.velocity, dt);
    this.park.resolveBoundaries(this.position, this.velocity);

    // Mid-air body spin (FS / BS 180 / 360 / 540!)
    if (Math.abs(this.steerSmoothed) > 0.08) {
      const spinDelta = this.steerSmoothed * 4.35 * dt;
      this.headingYaw += spinDelta;
      this.airSpinAccum += spinDelta;
    }

    // Trigger flip tricks while airborne (if previous flip is done)
    if (this.trickCompleted) {
      if (input.trickTreflip) {
        this.startAirTrick('treflip', 0.46, '360 TREFLIP', 550);
      } else if (input.trickKickflip) {
        this.startAirTrick('kickflip', 0.4, 'KICKFLIP', 350);
      } else if (input.trickShuvit) {
        this.startAirTrick('shuvit', 0.38, 'POP SHUVIT', 300);
      } else if (input.grabOrManualHeld && this.airTime > 0.1) {
        if (!this.grabActive) {
          this.grabActive = true;
          this.trickKind = 'grab';
          this.addComboTrick('INDY GRAB', 250);
        }
        this.grabTime += dt;
        this.comboScore += Math.round(420 * dt);
      } else if (this.grabActive) {
        this.grabActive = false;
        this.trickKind = 'none';
      }
    } else {
      // Advance active flip animation
      this.trickTimer += dt;
      const p = Math.min(1, this.trickTimer / this.trickDuration);
      this.applyFlipRotation(this.trickKind, p);
      if (p >= 1) {
        this.trickCompleted = true;
        this.trickKind = 'none';
        this.board.trickPivot.rotation.set(0, 0, 0);
      }
    }

    // Check magnetic rail / ledge grind snap!
    const grindHit = this.park.findGrindCandidate(this.position, this.velocity.y, this.lastRailId);
    if (grindHit) {
      this.enterGrind(grindHit.rail, grindHit.point, grindHit.t);
      return;
    }

    // Check ground / ramp touchdown
    const surface = this.park.sampleSurface(this.position.x, this.position.z, this.position.y);
    if (this.position.y <= surface.height && this.velocity.y <= 0.5) {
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
    // Smooth ease-out-back feel so board catches cleanly beneath the skater's feet!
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
    this.trickKind = 'none';
    this.trickCompleted = true;
    this.grabActive = false;
    this.board.trickPivot.rotation.set(0, 0, 0);

    // Award any spin completed before locking onto the rail!
    this.awardAirSpinBonus();

    // Determine slide travel direction along rail
    const dot = this.velocity.x * rail.dir.x + this.velocity.z * rail.dir.z;
    this.railDirSign = dot >= 0 ? 1 : -1;
    this.railSpeed = Math.max(7.2, Math.min(MAX_SPEED * 1.08, Math.abs(dot) + 2.4));

    // Determine Boardslide vs 50-50 Grind from approach angle!
    const fwd = this.getForwardDir();
    const alignDot = Math.abs(fwd.x * rail.dir.x + fwd.z * rail.dir.z);
    this.railIsBoardslide = alignDot < 0.72;

    const travelDirX = rail.dir.x * this.railDirSign;
    const travelDirZ = rail.dir.z * this.railDirSign;
    this.headingYaw = Math.atan2(-travelDirX, -travelDirZ);

    this.position.copy(point);
    this.position.y += rail.radius + 0.02;
    this.velocity.set(travelDirX * this.railSpeed, rail.dir.y * this.railDirSign * this.railSpeed, travelDirZ * this.railSpeed);

    this.balance = 0;
    this.balanceVel = (Math.random() - 0.5) * 0.55;

    this.audio.playRailClank();
    this.cameraRig.addShake(0.18);
    this.fx.emitSparks(this.position, new THREE.Vector3(-travelDirX, 0, -travelDirZ), 12);

    const grindLabel =
      rail.kind === 'ledge'
        ? this.railIsBoardslide
          ? 'NOSE SLIDE'
          : '50-50 LEDGE'
        : this.railIsBoardslide
          ? 'BOARDSLIDE'
          : '50-50 GRIND';
    this.addComboTrick(grindLabel, 350);
  }

  private updateGrind(dt: number, input: ControlInput): void {
    const rail = this.activeRail;
    if (!rail) {
      this.enterAir();
      return;
    }

    // Slight acceleration downhill on sloped handrails, gentle glide on flatbars
    const slopeAssist = -rail.dir.y * this.railDirSign * GRAVITY * 0.45;
    this.railSpeed = Math.max(5.5, Math.min(MAX_SPEED * 1.15, this.railSpeed + slopeAssist * dt));

    this.railT += (this.railDirSign * this.railSpeed * dt) / Math.max(0.1, rail.length);

    // Emit continuous shower of hot sparks off the steel trucks!
    this.sparkTimer += dt;
    if (this.sparkTimer > 0.032) {
      this.sparkTimer = 0;
      const back = rail.dir.clone().multiplyScalar(-this.railDirSign);
      this.fx.emitSparks(this.position, back, 3);
    }

    // Accumulate grind points continuously
    this.comboScore += Math.round(340 * dt);

    // Balance physics (player counters sway with Left/Right)
    this.balanceVel += (Math.sin(this.railT * 12) * 1.15 + this.balance * 1.3) * dt;
    this.balanceVel -= this.steerSmoothed * 4.4 * dt;
    this.balance += this.balanceVel * dt;
    this.balanceVel *= 1 - dt * 2.4;

    // Position locked cleanly along rail vector
    const clampedT = Math.max(0, Math.min(1, this.railT));
    this.position.lerpVectors(rail.start, rail.end, clampedT);
    this.position.y += rail.radius + 0.02;

    const tx = rail.dir.x * this.railDirSign;
    const ty = rail.dir.y * this.railDirSign;
    const tz = rail.dir.z * this.railDirSign;
    this.velocity.set(tx * this.railSpeed, ty * this.railSpeed, tz * this.railSpeed);
    this.surfaceNormal.set(0, 1, 0);

    // Jump off rail cleanly into a trick!
    if (input.jumpJustPressed || input.jumpJustReleased) {
      this.lastRailId = rail.id;
      this.railCooldown = 0.28;
      this.activeRail = null;
      this.velocity.y = 8.8;
      this.position.y += 0.14;
      this.enterAir();
      this.audio.playOlliePop(1.0);
      this.fx.emitSparks(this.position, new THREE.Vector3(-tx, 0, -tz), 10);
      return;
    }

    // Lost balance off rail -> small hop bail out
    if (Math.abs(this.balance) > 1.05) {
      this.lastRailId = rail.id;
      this.railCooldown = 0.35;
      this.activeRail = null;
      this.triggerBail();
      return;
    }

    // Reached end of rail -> clean smooth exit into air!
    if (this.railT < 0 || this.railT > 1) {
      this.lastRailId = rail.id;
      this.railCooldown = 0.25;
      this.activeRail = null;
      this.velocity.y = Math.max(1.8, this.velocity.y + 1.4);
      this.enterAir();
    }
  }

  private awardAirSpinBonus(): void {
    const absDeg = Math.abs(THREE.MathUtils.radToDeg(this.airSpinAccum));
    const spinSteps = Math.round(absDeg / 180);
    if (spinSteps >= 1) {
      const deg = spinSteps * 180;
      const prefix = this.airSpinAccum > 0 ? 'FS' : 'BS';
      this.addComboTrick(`${prefix} ${deg}`, spinSteps * 220);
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

    // Bail only if player slammed mid-flip (clearly didn't finish the flip!)
    const midFlipCrash = !this.trickCompleted && this.trickTimer / this.trickDuration < 0.76;
    if (midFlipCrash) {
      this.triggerBail();
      return;
    }

    // Clean catch!
    this.trickCompleted = true;
    this.trickKind = 'none';
    this.grabActive = false;
    this.board.trickPivot.rotation.set(0, 0, 0);

    // Award spin bonus
    this.awardAirSpinBonus();

    // Smoothly align travel velocity with facing direction on clean landing
    const horizSpeed = this.getHorizontalSpeed();
    if (horizSpeed > 1.2) {
      const fwd = this.getForwardDir();
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, fwd.x * horizSpeed, 0.72);
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, fwd.z * horizSpeed, 0.72);
    }

    this.landCompress = Math.min(1, 0.45 + impactSpeed * 0.055);
    this.audio.playLandThud(impactSpeed);
    this.fx.emitDustBurst(this.position, Math.min(14, Math.floor(5 + impactSpeed * 0.7)), 2.2);
    if (impactSpeed > 7.5) {
      this.cameraRig.addShake(Math.min(0.24, impactSpeed * 0.016));
    }

    // Chain directly into a Manual if Shift is held on touchdown!
    if (holdManual && horizSpeed > 2.0 && this.comboMultiplier > 0) {
      this.mode = 'manual';
      this.balance = 0;
      this.balanceVel = (Math.random() - 0.5) * 0.35;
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
    this.bailTimer = 0.78;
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
    this.cameraRig.addShake(0.34);
    this.fx.emitDustBurst(this.position, 14, 2.8);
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
    // Smoothly align board + skater base with ramp / concrete normal
    this.smoothNormal.lerp(this.surfaceNormal, Math.min(1, dt * 12)).normalize();
    this.alignQuat.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.smoothNormal);
    this.yawQuat.setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      this.headingYaw + this.powerslideAngle
    );

    this.root.position.copy(this.position);
    this.root.quaternion.multiplyQuaternions(this.alignQuat, this.yawQuat);

    // Visual deck pitch/yaw overrides (manual nose-up, boardslide 90° twist, subtle carve tilt)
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

    // Update articulated 2-bone IK skater rig & receive grounded foot contact feedback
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
      this.fx.emitDustBurst(worldFoot, 4, 0.9);
    } else if (feedback.pushFootGrounded) {
      this.pushDustTimer += dt;
      if (this.pushDustTimer > 0.095) {
        this.pushDustTimer = 0;
        const worldFoot = feedback.pushFootLocalPos.clone().applyQuaternion(this.root.quaternion).add(this.root.position);
        this.fx.emitDustBurst(worldFoot, 2, 0.7);
      }
    }
  }
}
