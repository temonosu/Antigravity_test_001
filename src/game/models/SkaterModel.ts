import * as THREE from 'three';
import type { SkaterMode, TrickKind } from '../types';

export interface SkaterAnimInput {
  time: number;
  delta: number;
  mode: SkaterMode;
  speed: number;
  pushing: boolean;
  steer: number;
  ollieCharge: number; // 0..1
  landCompress: number; // 0..1
  trickKind: TrickKind;
  trickProgress: number; // 0..1
  balance: number; // -1..1
  bailTimer: number;
}

/**
 * Stylized articulated streetwear skater character with full hierarchical limb rig
 * and procedural skating animations (pushing, carving, crouch/pop, air tuck, grab,
 * grind balance, manual balance, landing shock absorption, and bail tumble).
 */
export class SkaterModel {
  public readonly root = new THREE.Group();

  private readonly bodyPivot = new THREE.Group();
  private readonly pelvis = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly head = new THREE.Group();

  private readonly leftShoulder = new THREE.Group();
  private readonly leftElbow = new THREE.Group();
  private readonly rightShoulder = new THREE.Group();
  private readonly rightElbow = new THREE.Group();

  private readonly leftHip = new THREE.Group();
  private readonly leftKnee = new THREE.Group();
  private readonly leftAnkle = new THREE.Group();

  private readonly rightHip = new THREE.Group();
  private readonly rightKnee = new THREE.Group();
  private readonly rightAnkle = new THREE.Group();

  private pushCycle = 0;

  constructor() {
    this.root.add(this.bodyPivot);

    // Palette: Warm streetwear charcoal hoodie, terracotta orange cap/accents, slate cargo pants, cream soles
    const hoodieMat = new THREE.MeshStandardMaterial({
      color: '#22242c',
      roughness: 0.78,
      metalness: 0.04,
    });
    const accentStripeMat = new THREE.MeshStandardMaterial({
      color: '#ff5a1f',
      roughness: 0.55,
    });
    const teeMat = new THREE.MeshStandardMaterial({
      color: '#f4efe4',
      roughness: 0.82,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: '#48505c',
      roughness: 0.84,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: '#e5b899',
      roughness: 0.65,
    });
    const shoeUpperMat = new THREE.MeshStandardMaterial({
      color: '#1b1d24',
      roughness: 0.68,
    });
    const shoeAccentMat = new THREE.MeshStandardMaterial({
      color: '#ff5a1f',
      roughness: 0.55,
    });
    const soleMat = new THREE.MeshStandardMaterial({
      color: '#f5f1e6',
      roughness: 0.75,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: '#ff5a1f',
      roughness: 0.62,
    });
    const headphoneMat = new THREE.MeshStandardMaterial({
      color: '#ece7dc',
      metalness: 0.35,
      roughness: 0.32,
    });

    // Natural regular-stance sideways orientation on deck (-Z is nose forward)
    this.pelvis.position.set(0, 0.98, 0);
    this.pelvis.rotation.y = Math.PI * 0.38;
    this.bodyPivot.add(this.pelvis);

    // Pelvis / Waist + layered white tee hem peeking under oversized hoodie
    const pelvisMesh = this.shadowMesh(new THREE.BoxGeometry(0.32, 0.14, 0.22), pantsMat);
    this.pelvis.add(pelvisMesh);

    const teeHem = this.shadowMesh(new THREE.BoxGeometry(0.35, 0.075, 0.24), teeMat);
    teeHem.position.y = 0.07;
    this.pelvis.add(teeHem);

    // Torso (oversized streetwear hoodie)
    this.torso.position.set(0, 0.09, 0);
    this.pelvis.add(this.torso);

    const chestMesh = this.shadowMesh(new THREE.BoxGeometry(0.38, 0.44, 0.25), hoodieMat);
    chestMesh.position.y = 0.22;
    this.torso.add(chestMesh);

    // Chest graphic stripe across hoodie
    const chestStripe = new THREE.Mesh(new THREE.BoxGeometry(0.388, 0.055, 0.258), accentStripeMat);
    chestStripe.position.y = 0.28;
    this.torso.add(chestStripe);

    // Kangaroo front pocket
    const pocket = this.shadowMesh(new THREE.BoxGeometry(0.24, 0.13, 0.045), hoodieMat);
    pocket.position.set(0, 0.11, 0.13);
    this.torso.add(pocket);

    // Draped hood collar at back of neck
    const hood = this.shadowMesh(new THREE.CylinderGeometry(0.13, 0.16, 0.14, 12), hoodieMat);
    hood.position.set(0, 0.43, -0.05);
    hood.rotation.x = -0.35;
    this.torso.add(hood);

    // Head + backwards street cap + over-ear headphones
    this.head.position.set(0, 0.48, 0);
    this.torso.add(this.head);

    const neck = this.shadowMesh(new THREE.CylinderGeometry(0.055, 0.06, 0.08, 10), skinMat);
    neck.position.y = 0.03;
    this.head.add(neck);

    const cranium = this.shadowMesh(new THREE.SphereGeometry(0.132, 16, 14), skinMat);
    cranium.scale.set(0.95, 1.05, 0.98);
    cranium.position.y = 0.16;
    this.head.add(cranium);

    // Stylish backwards cap dome + rear brim
    const capDome = this.shadowMesh(
      new THREE.SphereGeometry(0.138, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
      capMat
    );
    capDome.position.set(0, 0.175, 0);
    this.head.add(capDome);

    const capBrim = this.shadowMesh(new THREE.BoxGeometry(0.16, 0.018, 0.11), capMat);
    capBrim.position.set(0, 0.165, -0.145);
    capBrim.rotation.x = 0.12;
    this.head.add(capBrim);

    // Sunglasses visor strip
    const shades = new THREE.Mesh(
      new THREE.BoxGeometry(0.17, 0.042, 0.06),
      new THREE.MeshStandardMaterial({ color: '#111216', roughness: 0.15, metalness: 0.8 })
    );
    shades.position.set(0, 0.155, 0.105);
    this.head.add(shades);

    // Over-ear studio headphones
    const headband = new THREE.Mesh(new THREE.TorusGeometry(0.142, 0.014, 8, 18, Math.PI), headphoneMat);
    headband.position.set(0, 0.18, 0);
    this.head.add(headband);
    for (const side of [-1, 1]) {
      const earCup = this.shadowMesh(new THREE.CylinderGeometry(0.044, 0.044, 0.035, 12), headphoneMat);
      earCup.rotation.z = Math.PI / 2;
      earCup.position.set(side * 0.142, 0.16, 0);
      this.head.add(earCup);
    }

    // Arms (left = front/leading arm, right = rear/trailing arm)
    this.buildArm(this.leftShoulder, this.leftElbow, -0.23, hoodieMat, skinMat);
    this.buildArm(this.rightShoulder, this.rightElbow, 0.23, hoodieMat, skinMat);
    this.torso.add(this.leftShoulder, this.rightShoulder);

    // Legs (left = front foot near nose, right = back foot near tail)
    this.buildLeg(
      this.leftHip,
      this.leftKnee,
      this.leftAnkle,
      -0.11,
      pantsMat,
      shoeUpperMat,
      shoeAccentMat,
      soleMat
    );
    this.buildLeg(
      this.rightHip,
      this.rightKnee,
      this.rightAnkle,
      0.11,
      pantsMat,
      shoeUpperMat,
      shoeAccentMat,
      soleMat
    );
    this.pelvis.add(this.leftHip, this.rightHip);
  }

  private shadowMesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  private buildArm(
    shoulder: THREE.Group,
    elbow: THREE.Group,
    xPos: number,
    sleeveMat: THREE.Material,
    skinMat: THREE.Material
  ): void {
    shoulder.position.set(xPos, 0.39, 0);

    const upper = this.shadowMesh(new THREE.CapsuleGeometry(0.068, 0.21, 6, 10), sleeveMat);
    upper.position.y = -0.14;
    shoulder.add(upper);

    elbow.position.set(0, -0.27, 0);
    shoulder.add(elbow);

    const forearm = this.shadowMesh(new THREE.CapsuleGeometry(0.056, 0.19, 6, 10), sleeveMat);
    forearm.position.y = -0.12;
    elbow.add(forearm);

    const hand = this.shadowMesh(new THREE.SphereGeometry(0.048, 10, 8), skinMat);
    hand.position.y = -0.255;
    elbow.add(hand);
  }

  private buildLeg(
    hip: THREE.Group,
    knee: THREE.Group,
    ankle: THREE.Group,
    xPos: number,
    pantsMat: THREE.Material,
    shoeUpperMat: THREE.Material,
    shoeAccentMat: THREE.Material,
    soleMat: THREE.Material
  ): void {
    hip.position.set(xPos, -0.04, 0);

    const thigh = this.shadowMesh(new THREE.CapsuleGeometry(0.092, 0.27, 6, 10), pantsMat);
    thigh.position.y = -0.19;
    hip.add(thigh);

    knee.position.set(0, -0.39, 0);
    hip.add(knee);

    const shin = this.shadowMesh(new THREE.CapsuleGeometry(0.082, 0.28, 6, 10), pantsMat);
    shin.position.y = -0.19;
    knee.add(shin);

    ankle.position.set(0, -0.39, 0);
    knee.add(ankle);

    // Detailed vulcanized skate sneaker
    const sole = this.shadowMesh(new THREE.BoxGeometry(0.115, 0.032, 0.25), soleMat);
    sole.position.set(0, -0.025, 0.045);
    ankle.add(sole);

    const upper = this.shadowMesh(new THREE.BoxGeometry(0.108, 0.068, 0.22), shoeUpperMat);
    upper.position.set(0, 0.018, 0.035);
    ankle.add(upper);

    const toeCap = this.shadowMesh(new THREE.BoxGeometry(0.11, 0.046, 0.065), soleMat);
    toeCap.position.set(0, 0.004, 0.135);
    ankle.add(toeCap);

    const sideStripe = new THREE.Mesh(new THREE.BoxGeometry(0.114, 0.022, 0.11), shoeAccentMat);
    sideStripe.position.set(0, 0.022, 0.03);
    ankle.add(sideStripe);
  }

  public update(a: SkaterAnimInput): void {
    const dt = Math.min(a.delta, 0.05);
    const lerpRate = Math.min(1, dt * 14);

    // Handle dramatic bail tumble separately
    if (a.mode === 'bail') {
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, 0.35, lerpRate);
      this.bodyPivot.rotation.x += dt * 7.5;
      this.bodyPivot.rotation.z += dt * 4.5;
      this.leftShoulder.rotation.set(-1.4, 0, -0.9);
      this.rightShoulder.rotation.set(1.2, 0, 0.9);
      this.leftKnee.rotation.x = 1.1;
      this.rightKnee.rotation.x = 1.3;
      return;
    }

    // Recover upright from bail cleanly
    this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, 0, lerpRate);
    this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, -a.steer * 0.22, lerpRate);
    this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, 0, lerpRate);

    // Determine squat depth from crouch, landing impact, air tuck, or grind stance
    let squat = 0.08 + a.ollieCharge * 0.32 + a.landCompress * 0.24;
    if (a.mode === 'air') {
      squat = a.trickKind === 'grab' ? 0.34 : 0.26;
    } else if (a.mode === 'grind') {
      squat = 0.22;
    } else if (a.mode === 'manual') {
      squat = 0.16;
    }

    // Subtle organic riding bounce
    const idleBob = a.mode === 'ground' ? Math.sin(a.time * 7.5) * 0.012 * Math.min(1, a.speed / 8) : 0;
    const targetPelvisY = 0.98 - squat * 0.72 + (a.mode === 'air' ? 0.14 : 0) + idleBob;
    this.pelvis.position.y = THREE.MathUtils.lerp(this.pelvis.position.y, targetPelvisY, lerpRate);

    // Natural regular-stance orientation on deck (-Z is nose forward; model local front is +Z, so add PI!)
    const targetStanceYaw = a.pushing && a.mode === 'ground' ? Math.PI * 0.92 : Math.PI * 0.58;
    this.pelvis.rotation.y = THREE.MathUtils.lerp(this.pelvis.rotation.y, targetStanceYaw, lerpRate);

    // Torso lean forward + dynamic balance tilt during grinds/manuals
    let torsoPitch = 0.14 + squat * 0.85;
    let torsoRoll = -a.steer * 0.18;
    if (a.mode === 'grind' || a.mode === 'manual') {
      torsoRoll = a.balance * 0.38;
    }
    this.torso.rotation.x = THREE.MathUtils.lerp(this.torso.rotation.x, torsoPitch, lerpRate);
    this.torso.rotation.z = THREE.MathUtils.lerp(this.torso.rotation.z, torsoRoll, lerpRate);

    // Head turns cleanly toward forward travel direction (-Z = world yaw PI relative to local +Z)!
    const headLookDelta = Math.PI - targetStanceYaw;
    this.head.rotation.y = THREE.MathUtils.lerp(this.head.rotation.y, headLookDelta * 0.88, lerpRate);
    this.head.rotation.x = THREE.MathUtils.lerp(this.head.rotation.x, -torsoPitch * 0.45, lerpRate);

    // Legs kinematics
    const baseKneeBend = 0.25 + squat * 2.15;
    let lHipX = -baseKneeBend * 0.52;
    let lKneeX = baseKneeBend;
    let rHipX = -baseKneeBend * 0.52;
    let rKneeX = baseKneeBend;
    let lHipZ = -0.18;
    let rHipZ = 0.18;

    if (a.mode === 'ground' && a.pushing && a.ollieCharge < 0.05) {
      // Rhythmic skate push stride with trailing right leg
      this.pushCycle += dt * (7.2 + Math.min(4, a.speed * 0.25));
      const stride = Math.sin(this.pushCycle);
      rHipX = stride * 0.75 - 0.15;
      rKneeX = Math.max(0.15, -stride * 0.7 + 0.55);
      rHipZ = 0.34;
    } else if (a.mode === 'air' && a.trickKind !== 'none' && a.trickKind !== 'grab') {
      // Flick foot kick-out during flip tricks!
      const flick = Math.sin(a.trickProgress * Math.PI);
      lHipX -= flick * 0.45;
      lKneeX += flick * 0.55;
      rKneeX += flick * 0.35;
    } else if (a.mode === 'manual') {
      // Front leg slightly lifted, back leg weighted over tail
      lHipX = -0.58;
      lKneeX = 0.72;
      rHipX = -0.28;
      rKneeX = 0.52;
    }

    this.leftHip.rotation.x = THREE.MathUtils.lerp(this.leftHip.rotation.x, lHipX, lerpRate);
    this.leftHip.rotation.z = THREE.MathUtils.lerp(this.leftHip.rotation.z, lHipZ, lerpRate);
    this.leftKnee.rotation.x = THREE.MathUtils.lerp(this.leftKnee.rotation.x, lKneeX, lerpRate);
    this.leftAnkle.rotation.x = THREE.MathUtils.lerp(this.leftAnkle.rotation.x, -(lHipX + lKneeX) * 0.65, lerpRate);

    this.rightHip.rotation.x = THREE.MathUtils.lerp(this.rightHip.rotation.x, rHipX, lerpRate);
    this.rightHip.rotation.z = THREE.MathUtils.lerp(this.rightHip.rotation.z, rHipZ, lerpRate);
    this.rightKnee.rotation.x = THREE.MathUtils.lerp(this.rightKnee.rotation.x, rKneeX, lerpRate);
    this.rightAnkle.rotation.x = THREE.MathUtils.lerp(this.rightAnkle.rotation.x, -(rHipX + rKneeX) * 0.65, lerpRate);

    // Arms pose (counterbalance, wide grind balance, or Indy grab reach!)
    let lArmZ = -0.36 - a.ollieCharge * 0.4;
    let rArmZ = 0.36 + a.ollieCharge * 0.4;
    let lArmX = 0.15;
    let rArmX = 0.15;
    let lElbowX = -0.45;
    let rElbowX = -0.45;

    if (a.mode === 'grind' || a.mode === 'manual') {
      // Dramatic outstretched tightrope balance arms!
      lArmZ = -1.28 + a.balance * 0.42;
      rArmZ = 1.28 + a.balance * 0.42;
      lElbowX = -0.22;
      rElbowX = -0.22;
    } else if (a.mode === 'air' && a.trickKind === 'grab') {
      // Indy grab: trailing hand reaches down to grab deck rail, leading arm reaches skyward!
      rArmX = 1.15;
      rArmZ = 0.15;
      rElbowX = -0.35;
      lArmZ = -1.35;
      lArmX = -0.3;
      lElbowX = -0.25;
    } else if (a.mode === 'air') {
      lArmZ = -0.95;
      rArmZ = 0.95;
      lArmX = -0.25;
      rArmX = -0.25;
      lElbowX = -0.55;
      rElbowX = -0.55;
    } else if (a.pushing) {
      const swing = Math.sin(this.pushCycle);
      lArmX = -swing * 0.55;
      rArmX = swing * 0.55;
    }

    this.leftShoulder.rotation.z = THREE.MathUtils.lerp(this.leftShoulder.rotation.z, lArmZ, lerpRate);
    this.leftShoulder.rotation.x = THREE.MathUtils.lerp(this.leftShoulder.rotation.x, lArmX, lerpRate);
    this.leftElbow.rotation.x = THREE.MathUtils.lerp(this.leftElbow.rotation.x, lElbowX, lerpRate);

    this.rightShoulder.rotation.z = THREE.MathUtils.lerp(this.rightShoulder.rotation.z, rArmZ, lerpRate);
    this.rightShoulder.rotation.x = THREE.MathUtils.lerp(this.rightShoulder.rotation.x, rArmX, lerpRate);
    this.rightElbow.rotation.x = THREE.MathUtils.lerp(this.rightElbow.rotation.x, rElbowX, lerpRate);
  }
}
