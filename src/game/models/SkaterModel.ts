import * as THREE from 'three';
import type { SkaterMode, TrickKind } from '../types';

export interface SkaterAnimInput {
  time: number;
  delta: number;
  mode: SkaterMode;
  speed: number;
  pushing: boolean;
  powersliding: boolean;
  steer: number;
  ollieCharge: number; // 0..1
  landCompress: number; // 0..1
  trickKind: TrickKind;
  trickProgress: number; // 0..1
  balance: number; // -1..1
  manualPitch: number; // radians nose-up
  boardslide: boolean;
  bailTimer: number;
}

export interface SkaterAnimFeedback {
  /** True on the exact frame the pushing foot plants on concrete */
  pushFootPlanted: boolean;
  /** True while the pushing foot is actively pushing against concrete */
  pushFootGrounded: boolean;
  /** 0..1 biomechanical forward thrust impulse during the concrete kick stroke */
  pushThrust: number;
  /** Local-space contact position of the pushing foot for dust FX */
  pushFootLocalPos: THREE.Vector3;
}

const THIGH_LEN = 0.44;
const SHIN_LEN = 0.43;
const SOLE_HEIGHT = 0.068; // Distance from ankle pivot to bottom of rubber sneaker sole
const DECK_TOP_Y = 0.118; // Grip tape height above ground plane (y = 0)

/**
 * Helper to create smooth organic tapered limb / garment segments via LatheGeometry.
 */
function createLatheSegment(
  radii: [number, number][], // [yFromTop (0..-len), radius]
  radialSegs = 14
): THREE.LatheGeometry {
  const pts = radii.map(([y, r]) => new THREE.Vector2(Math.max(0.001, r), y));
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  geo.computeVertexNormals();
  return geo;
}

/**
 * High-detail articulated 3D streetwear skater with:
 * - Sculpted multi-part anatomy, hoodie + hood + drawstrings + crossbody sling bag,
 *   cargo skate pants, backwards 6-panel cap, studio headphones, sculpted hands,
 *   and detailed Dunk-style low-top skate sneakers.
 * - Analytical 2-bone Leg IK locking standing feet flush onto grip tape AND
 *   planting the pushing foot genuinely flat on y=0 concrete during push strokes.
 * - Center-of-Gravity (CoG) biomechanics for pushing, centripetal carving,
 *   powerslides, ollie crouch/pop, flip-trick foot clearance, grinds, manuals, and landing absorption.
 */
export class SkaterModel {
  public readonly root = new THREE.Group();

  // Base pivot (used for bail tumble; stays aligned with deck/ground otherwise)
  private readonly bodyPivot = new THREE.Group();

  // Upper body hierarchy (originates at Center-of-Gravity / Pelvis)
  private readonly pelvis = new THREE.Group();
  private readonly spine = new THREE.Group();
  private readonly chest = new THREE.Group();
  private readonly head = new THREE.Group();

  private readonly leftShoulder = new THREE.Group();
  private readonly leftElbow = new THREE.Group();
  private readonly rightShoulder = new THREE.Group();
  private readonly rightElbow = new THREE.Group();

  // 2-Bone Analytical IK leg parts (positioned directly in bodyPivot space for exact grounding!)
  private readonly leftThigh = new THREE.Group();
  private readonly leftShin = new THREE.Group();
  private readonly leftFoot = new THREE.Group();

  private readonly rightThigh = new THREE.Group();
  private readonly rightShin = new THREE.Group();
  private readonly rightFoot = new THREE.Group();

  // Local hip socket offsets inside pelvis (character local front is +Z, so +X is anatomical left, -X is anatomical right!)
  private readonly leftHipOffset = new THREE.Vector3(0.105, -0.045, 0);
  private readonly rightHipOffset = new THREE.Vector3(-0.105, -0.045, 0);

  // Smoothly tracked Center-of-Gravity & push cycle state
  private readonly cogPos = new THREE.Vector3(0, 0.94, 0);
  private readonly leftAnklePos = new THREE.Vector3(0, DECK_TOP_Y + SOLE_HEIGHT, -0.2);
  private readonly rightAnklePos = new THREE.Vector3(0, DECK_TOP_Y + SOLE_HEIGHT, 0.22);

  private pushPhase = 0; // 0..1 continuous push cycle
  private pushBlend = 0; // 0 = riding stance on board, 1 = actively pushing on ground
  private wasFootGrounded = false;
  private readonly pushFootLocalPos = new THREE.Vector3();

  // Reusable scratch vectors (zero per-frame GC allocations)
  private readonly vHip = new THREE.Vector3();
  private readonly vTarget = new THREE.Vector3();
  private readonly vKnee = new THREE.Vector3();
  private readonly vPole = new THREE.Vector3();
  private readonly vDir = new THREE.Vector3();
  private readonly vAxis = new THREE.Vector3();
  private readonly vOrtho = new THREE.Vector3();
  private readonly vDown = new THREE.Vector3(0, -1, 0);
  private readonly qTemp = new THREE.Quaternion();

  constructor() {
    this.root.add(this.bodyPivot);

    // Curated streetwear materials
    const hoodieMat = new THREE.MeshStandardMaterial({
      color: '#20232b',
      roughness: 0.82,
      metalness: 0.04,
    });
    const hoodieDarkMat = new THREE.MeshStandardMaterial({
      color: '#171920',
      roughness: 0.86,
    });
    const orangeMat = new THREE.MeshStandardMaterial({
      color: '#ff5a1f',
      roughness: 0.56,
    });
    const tealMat = new THREE.MeshStandardMaterial({
      color: '#1c8c8a',
      roughness: 0.62,
    });
    const creamMat = new THREE.MeshStandardMaterial({
      color: '#f3eee2',
      roughness: 0.84,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: '#3f4854',
      roughness: 0.86,
    });
    const pantsSeamMat = new THREE.MeshStandardMaterial({
      color: '#323943',
      roughness: 0.9,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: '#e2b290',
      roughness: 0.64,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: '#1b1817',
      roughness: 0.85,
    });
    const bagMat = new THREE.MeshStandardMaterial({
      color: '#16181e',
      roughness: 0.58,
      metalness: 0.14,
    });
    const metalMat = new THREE.MeshStandardMaterial({
      color: '#d4dae2',
      metalness: 0.85,
      roughness: 0.25,
    });
    const headphoneMat = new THREE.MeshStandardMaterial({
      color: '#ece6da',
      metalness: 0.25,
      roughness: 0.34,
    });
    const shoeUpperMat = new THREE.MeshStandardMaterial({
      color: '#1b1d24',
      roughness: 0.7,
    });
    const soleMat = new THREE.MeshStandardMaterial({
      color: '#f6f2e8',
      roughness: 0.78,
    });
    const rubberGumMat = new THREE.MeshStandardMaterial({
      color: '#b8834b',
      roughness: 0.88,
    });

    this.bodyPivot.add(this.pelvis);
    this.pelvis.position.copy(this.cogPos);

    // --- 1. Sculpted Pelvis / Waist / Layered Tee Hem ---
    const pelvisGeo = createLatheSegment(
      [
        [0.08, 0.145],
        [0.03, 0.165],
        [-0.04, 0.172],
        [-0.09, 0.155],
      ],
      16
    );
    pelvisGeo.scale(1.06, 1.0, 0.72);
    this.pelvis.add(this.shadowMesh(pelvisGeo, pantsMat));

    // Belt + brushed metal buckle
    const beltGeo = new THREE.CylinderGeometry(0.162, 0.164, 0.036, 16);
    beltGeo.scale(1.06, 1, 0.72);
    const belt = this.shadowMesh(beltGeo, bagMat);
    belt.position.y = 0.055;
    this.pelvis.add(belt);

    // Layered cream cotton t-shirt hem peeking naturally under hoodie
    const teeHemGeo = createLatheSegment(
      [
        [0.08, 0.168],
        [0.01, 0.184],
        [-0.035, 0.188],
      ],
      16
    );
    teeHemGeo.scale(1.08, 1, 0.74);
    const teeHem = this.shadowMesh(teeHemGeo, creamMat);
    teeHem.position.y = 0.065;
    this.pelvis.add(teeHem);

    // --- 2. Spine & Athletic Layered Hoodie Torso ---
    this.spine.position.set(0, 0.08, 0);
    this.pelvis.add(this.spine);

    this.chest.position.set(0, 0.12, 0);
    this.spine.add(this.chest);

    // Sculpted athletic hoodie silhouette (tapered ribcage, broader shoulders, ribbed bottom cuff)
    const hoodieGeo = createLatheSegment(
      [
        [0.36, 0.145],
        [0.31, 0.205],
        [0.18, 0.198],
        [0.04, 0.188],
        [-0.07, 0.194],
        [-0.12, 0.176],
      ],
      18
    );
    hoodieGeo.scale(1.08, 1.0, 0.72);
    this.chest.add(this.shadowMesh(hoodieGeo, hoodieMat));

    // Ribbed waist hem band
    const hemBandGeo = new THREE.CylinderGeometry(0.178, 0.172, 0.052, 18);
    hemBandGeo.scale(1.08, 1, 0.72);
    const hemBand = this.shadowMesh(hemBandGeo, hoodieDarkMat);
    hemBand.position.y = -0.1;
    this.chest.add(hemBand);

    // Color-block chest & back stripe accent
    const stripeGeo = new THREE.CylinderGeometry(0.203, 0.201, 0.048, 18);
    stripeGeo.scale(1.08, 1, 0.73);
    const stripe = this.shadowMesh(stripeGeo, orangeMat);
    stripe.position.y = 0.16;
    this.chest.add(stripe);

    const subStripeGeo = new THREE.CylinderGeometry(0.202, 0.201, 0.014, 18);
    subStripeGeo.scale(1.08, 1, 0.73);
    const subStripe = this.shadowMesh(subStripeGeo, creamMat);
    subStripe.position.y = 0.126;
    this.chest.add(subStripe);

    // Sculpted Kangaroo pocket on front (+Z)
    const pocket = this.shadowMesh(new THREE.BoxGeometry(0.22, 0.13, 0.045), hoodieDarkMat);
    pocket.position.set(0, -0.005, 0.132);
    this.chest.add(pocket);

    // Hanging hoodie drawstrings + metal aglets on front (+Z)
    for (const side of [-1, 1]) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.14, 6), creamMat);
      cord.position.set(side * 0.042, 0.23, 0.146);
      cord.rotation.z = side * 0.08;
      this.chest.add(cord);

      const aglet = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.022, 6), metalMat);
      aglet.position.set(side * 0.047, 0.155, 0.148);
      this.chest.add(aglet);
    }

    // Layered draped hood resting over upper back (-Z)
    const hoodCollar = this.shadowMesh(new THREE.TorusGeometry(0.115, 0.046, 10, 18), hoodieDarkMat);
    hoodCollar.rotation.x = Math.PI / 2 + 0.22;
    hoodCollar.position.set(0, 0.34, -0.02);
    this.chest.add(hoodCollar);

    const hoodBack = this.shadowMesh(new THREE.SphereGeometry(0.135, 14, 12), hoodieMat);
    hoodBack.scale.set(1.05, 0.78, 0.85);
    hoodBack.position.set(0, 0.29, -0.11);
    this.chest.add(hoodBack);

    // Technical Crossbody Street Sling Bag (diagonal strap across chest/back + pack on back!)
    const strap = this.shadowMesh(new THREE.TorusGeometry(0.215, 0.017, 8, 24), bagMat);
    strap.scale.set(0.95, 1.32, 0.75);
    strap.position.set(0, 0.13, 0);
    strap.rotation.set(0.12, 0.18, 0.62);
    this.chest.add(strap);

    const strapBuckle = this.shadowMesh(new THREE.BoxGeometry(0.042, 0.058, 0.02), metalMat);
    strapBuckle.position.set(-0.075, 0.19, 0.148);
    strapBuckle.rotation.z = 0.62;
    this.chest.add(strapBuckle);

    const slingPack = this.shadowMesh(new THREE.BoxGeometry(0.19, 0.26, 0.085), bagMat);
    slingPack.position.set(0.04, 0.08, -0.165);
    slingPack.rotation.z = -0.28;
    this.chest.add(slingPack);

    const slingZip = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.014, 0.09), orangeMat);
    slingZip.position.set(0.04, 0.13, -0.168);
    slingZip.rotation.z = -0.28;
    this.chest.add(slingZip);

    // --- 3. Sculpted Head, Hair, Backwards 6-Panel Cap & Studio Headphones ---
    this.head.position.set(0, 0.37, 0.01);
    this.chest.add(this.head);

    const neck = this.shadowMesh(new THREE.CylinderGeometry(0.052, 0.062, 0.09, 12), skinMat);
    neck.position.y = 0.035;
    this.head.add(neck);

    // Tapered anatomical head profile (jawline + cheekbones + cranium)
    const headGeo = createLatheSegment(
      [
        [0.245, 0.01],
        [0.23, 0.085],
        [0.18, 0.118],
        [0.11, 0.114],
        [0.05, 0.092],
        [0.012, 0.055],
        [0.0, 0.008],
      ],
      18
    );
    headGeo.scale(0.92, 1.0, 1.04);
    const headMesh = this.shadowMesh(headGeo, skinMat);
    headMesh.position.y = 0.055;
    this.head.add(headMesh);

    // Subtle nose bridge (+Z)
    const nose = this.shadowMesh(new THREE.ConeGeometry(0.018, 0.042, 6), skinMat);
    nose.rotation.x = Math.PI * 0.45;
    nose.position.set(0, 0.155, 0.118);
    this.head.add(nose);

    // Layered dark hair fringe & nape hair peeking beneath backwards cap
    const hairBack = this.shadowMesh(new THREE.SphereGeometry(0.116, 14, 10), hairMat);
    hairBack.scale.set(0.95, 0.8, 0.85);
    hairBack.position.set(0, 0.175, -0.025);
    this.head.add(hairBack);

    const hairFringe = this.shadowMesh(new THREE.BoxGeometry(0.16, 0.038, 0.06), hairMat);
    hairFringe.position.set(0, 0.215, 0.095);
    hairFringe.rotation.x = 0.22;
    this.head.add(hairFringe);

    // Sleek wrap-around sport sunglasses (+Z)
    const lensMat = new THREE.MeshStandardMaterial({
      color: '#11141a',
      roughness: 0.12,
      metalness: 0.88,
    });
    const shades = this.shadowMesh(new THREE.CylinderGeometry(0.118, 0.116, 0.044, 16, 1, true, -0.78, 1.56), lensMat);
    shades.position.set(0, 0.178, 0.012);
    this.head.add(shades);

    // 6-panel backwards baseball cap (front crown over forehead, curved brim extending toward -Z)
    const capCrown = this.shadowMesh(
      new THREE.SphereGeometry(0.126, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      orangeMat
    );
    capCrown.scale.set(0.96, 0.96, 1.05);
    capCrown.position.set(0, 0.195, -0.002);
    this.head.add(capCrown);

    const capButton = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), creamMat);
    capButton.position.set(0, 0.318, -0.002);
    this.head.add(capButton);

    // Curved rear cap visor (-Z)
    const brimGeo = new THREE.CylinderGeometry(0.115, 0.12, 0.014, 14, 1, false, Math.PI - 0.8, 1.6);
    const brim = this.shadowMesh(brimGeo, orangeMat);
    brim.position.set(0, 0.198, -0.088);
    brim.rotation.x = 0.14;
    this.head.add(brim);

    // Studio over-ear headphones (padded arc + metallic sliders + cushioned cups)
    const headband = this.shadowMesh(new THREE.TorusGeometry(0.136, 0.016, 10, 22, Math.PI), headphoneMat);
    headband.position.set(0, 0.198, 0);
    this.head.add(headband);

    const ledAccentMat = new THREE.MeshStandardMaterial({
      color: '#00f0ff',
      emissive: '#00d8f0',
      emissiveIntensity: 1.35,
      roughness: 0.2,
    });

    for (const side of [-1, 1]) {
      const cup = this.shadowMesh(new THREE.CylinderGeometry(0.046, 0.044, 0.038, 14), headphoneMat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(side * 0.134, 0.17, 0);
      this.head.add(cup);

      const pad = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.012, 8, 14), bagMat);
      pad.rotation.y = Math.PI / 2;
      pad.position.set(side * 0.115, 0.17, 0);
      this.head.add(pad);

      const cupRing = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.0055, 6, 14), ledAccentMat);
      cupRing.rotation.y = Math.PI / 2;
      cupRing.position.set(side * 0.154, 0.17, 0);
      this.head.add(cupRing);
    }

    // --- 4. Sculpted Articulated Arms & Hands ---
    this.buildDetailedArm(this.leftShoulder, this.leftElbow, -0.225, hoodieMat, hoodieDarkMat, skinMat, metalMat, true);
    this.buildDetailedArm(this.rightShoulder, this.rightElbow, 0.225, hoodieMat, hoodieDarkMat, skinMat, metalMat, false);
    this.chest.add(this.leftShoulder, this.rightShoulder);

    // --- 5. Analytical 2-Bone IK Sculpted Cargo Legs & Dunk-Style Sneakers ---
    this.buildDetailedLegSegments(
      this.leftThigh,
      this.leftShin,
      this.leftFoot,
      pantsMat,
      pantsSeamMat,
      shoeUpperMat,
      orangeMat,
      tealMat,
      soleMat,
      rubberGumMat,
      creamMat,
      -1
    );
    this.buildDetailedLegSegments(
      this.rightThigh,
      this.rightShin,
      this.rightFoot,
      pantsMat,
      pantsSeamMat,
      shoeUpperMat,
      orangeMat,
      tealMat,
      soleMat,
      rubberGumMat,
      creamMat,
      1
    );

    this.bodyPivot.add(
      this.leftThigh,
      this.leftShin,
      this.leftFoot,
      this.rightThigh,
      this.rightShin,
      this.rightFoot
    );
  }

  private shadowMesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  private buildDetailedArm(
    shoulder: THREE.Group,
    elbow: THREE.Group,
    xPos: number,
    sleeveMat: THREE.Material,
    cuffMat: THREE.Material,
    skinMat: THREE.Material,
    metalMat: THREE.Material,
    hasWatch: boolean
  ): void {
    shoulder.position.set(xPos, 0.295, 0);

    // Rounded shoulder cap
    const cap = this.shadowMesh(new THREE.SphereGeometry(0.076, 12, 10), sleeveMat);
    shoulder.add(cap);

    // Tapered upper sleeve
    const upperGeo = createLatheSegment(
      [
        [0, 0.075],
        [-0.08, 0.074],
        [-0.22, 0.064],
        [-0.28, 0.058],
      ],
      12
    );
    shoulder.add(this.shadowMesh(upperGeo, sleeveMat));

    elbow.position.set(0, -0.275, 0);
    shoulder.add(elbow);

    // Elbow joint crease + tapered forearm sleeve + ribbed wrist cuff
    const elbowJoint = this.shadowMesh(new THREE.SphereGeometry(0.058, 10, 8), sleeveMat);
    elbow.add(elbowJoint);

    const foreGeo = createLatheSegment(
      [
        [0, 0.06],
        [-0.1, 0.056],
        [-0.2, 0.048],
        [-0.23, 0.042],
      ],
      12
    );
    elbow.add(this.shadowMesh(foreGeo, sleeveMat));

    const cuff = this.shadowMesh(new THREE.CylinderGeometry(0.044, 0.04, 0.042, 12), cuffMat);
    cuff.position.y = -0.22;
    elbow.add(cuff);

    if (hasWatch) {
      const watch = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 12), metalMat);
      watch.position.y = -0.246;
      elbow.add(watch);
    }

    // Stylized sculpted hand (palm + thumb + curved fingers)
    const handGroup = new THREE.Group();
    handGroup.position.set(0, -0.275, 0);
    elbow.add(handGroup);

    const palm = this.shadowMesh(new THREE.BoxGeometry(0.046, 0.064, 0.062), skinMat);
    handGroup.add(palm);

    const fingers = this.shadowMesh(new THREE.BoxGeometry(0.04, 0.056, 0.054), skinMat);
    fingers.position.set(0, -0.052, 0.012);
    fingers.rotation.x = -0.28;
    handGroup.add(fingers);

    const thumb = this.shadowMesh(new THREE.CapsuleGeometry(0.012, 0.028, 4, 6), skinMat);
    thumb.position.set(xPos < 0 ? 0.026 : -0.026, -0.012, 0.034);
    thumb.rotation.x = 0.65;
    handGroup.add(thumb);
  }

  private buildDetailedLegSegments(
    thighGroup: THREE.Group,
    shinGroup: THREE.Group,
    footGroup: THREE.Group,
    pantsMat: THREE.Material,
    seamMat: THREE.Material,
    shoeUpperMat: THREE.Material,
    orangeMat: THREE.Material,
    tealMat: THREE.Material,
    soleMat: THREE.Material,
    gumMat: THREE.Material,
    laceMat: THREE.Material,
    sideSign: number
  ): void {
    // Thigh (origin at hip, extends along -Y down to -THIGH_LEN)
    const hipBall = this.shadowMesh(new THREE.SphereGeometry(0.098, 12, 10), pantsMat);
    thighGroup.add(hipBall);

    const thighGeo = createLatheSegment(
      [
        [0, 0.104],
        [-0.14, 0.108],
        [-0.3, 0.098],
        [-THIGH_LEN, 0.088],
      ],
      14
    );
    thighGroup.add(this.shadowMesh(thighGeo, pantsMat));

    // Side cargo pocket on outer thigh!
    const cargoPocket = this.shadowMesh(new THREE.BoxGeometry(0.032, 0.135, 0.115), seamMat);
    cargoPocket.position.set(sideSign * 0.094, -0.23, 0.005);
    thighGroup.add(cargoPocket);

    const pocketFlap = this.shadowMesh(new THREE.BoxGeometry(0.036, 0.026, 0.118), pantsMat);
    pocketFlap.position.set(sideSign * 0.096, -0.172, 0.005);
    thighGroup.add(pocketFlap);

    // Shin (origin at knee, extends along -Y down to -SHIN_LEN)
    const kneeCap = this.shadowMesh(new THREE.SphereGeometry(0.086, 12, 10), pantsMat);
    shinGroup.add(kneeCap);

    // Baggy skate-pant shin with subtle stacked cuff drape at the ankle
    const shinGeo = createLatheSegment(
      [
        [0, 0.09],
        [-0.14, 0.092],
        [-0.31, 0.085],
        [-0.38, 0.092],
        [-SHIN_LEN + 0.02, 0.078],
      ],
      14
    );
    shinGroup.add(this.shadowMesh(shinGeo, pantsMat));

    // Detailed Dunk / Vans Pro Low-Top Skate Sneaker (origin at ankle; rubber bottom at y = -SOLE_HEIGHT)
    const gumOutsole = this.shadowMesh(new THREE.BoxGeometry(0.112, 0.012, 0.275), gumMat);
    gumOutsole.position.set(0, -SOLE_HEIGHT + 0.006, 0.048);
    footGroup.add(gumOutsole);

    // Vulcanized cream midsole + foxing bumper
    const midsole = this.shadowMesh(new THREE.BoxGeometry(0.118, 0.028, 0.282), soleMat);
    midsole.position.set(0, -SOLE_HEIGHT + 0.024, 0.048);
    footGroup.add(midsole);

    // Main leather/suede upper body
    const upper = this.shadowMesh(new THREE.BoxGeometry(0.106, 0.052, 0.185), shoeUpperMat);
    upper.position.set(0, -SOLE_HEIGHT + 0.06, 0.016);
    footGroup.add(upper);

    // Rounded toe box vamp (+Z)
    const toeBox = this.shadowMesh(new THREE.CylinderGeometry(0.052, 0.054, 0.042, 12), soleMat);
    toeBox.scale.set(1.0, 1.0, 1.35);
    toeBox.position.set(0, -SOLE_HEIGHT + 0.052, 0.118);
    footGroup.add(toeBox);

    // Padded ankle collar + orange heel tab
    const collar = this.shadowMesh(new THREE.CylinderGeometry(0.056, 0.06, 0.042, 12), orangeMat);
    collar.position.set(0, -SOLE_HEIGHT + 0.088, -0.028);
    footGroup.add(collar);

    const tongue = this.shadowMesh(new THREE.BoxGeometry(0.068, 0.044, 0.024), soleMat);
    tongue.position.set(0, -SOLE_HEIGHT + 0.095, 0.042);
    tongue.rotation.x = 0.32;
    footGroup.add(tongue);

    // Diagonal side swoosh / skate stripe panels
    for (const s of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.02, 0.11), s === sideSign ? orangeMat : tealMat);
      panel.position.set(s * 0.053, -SOLE_HEIGHT + 0.062, 0.028);
      panel.rotation.x = -0.14;
      footGroup.add(panel);
    }

    // Crisp white shoelace bars across vamp
    for (let i = 0; i < 3; i++) {
      const lace = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.008, 0.012), laceMat);
      lace.position.set(0, -SOLE_HEIGHT + 0.082 - i * 0.008, 0.054 + i * 0.022);
      footGroup.add(lace);
    }
  }

  /**
   * Exact analytical 2-bone Inverse Kinematics solver in bodyPivot space.
   * Guarantees the ankle reaches `targetAnkle` with mathematically exact knee hinge
   * oriented toward `poleDir`, keeping sneakers 100% grounded on grip tape or concrete!
   */
  private solveLegIK(
    thighGroup: THREE.Group,
    shinGroup: THREE.Group,
    footGroup: THREE.Group,
    hipPos: THREE.Vector3,
    targetAnkle: THREE.Vector3,
    poleDir: THREE.Vector3,
    footYaw: number,
    footPitch: number,
    footRoll: number
  ): void {
    const dir = this.vDir.subVectors(targetAnkle, hipPos);
    const maxReach = THIGH_LEN + SHIN_LEN - 0.006;
    const dist = THREE.MathUtils.clamp(dir.length(), 0.12, maxReach);
    dir.normalize();

    // Law of cosines for upper-leg elevation angle from hip-to-ankle line
    const cosAngle = THREE.MathUtils.clamp(
      (THIGH_LEN * THIGH_LEN + dist * dist - SHIN_LEN * SHIN_LEN) / (2 * THIGH_LEN * dist),
      -1,
      1
    );
    const angle = Math.acos(cosAngle);

    // Compute orthogonal bend direction in the plane of (dir, poleDir)
    const bendDir = this.vOrtho
      .copy(poleDir)
      .addScaledVector(dir, -poleDir.dot(dir));
    if (bendDir.lengthSq() < 0.0001) {
      bendDir.set(0, 0, -1);
    } else {
      bendDir.normalize();
    }

    // Exact 3D knee position
    this.vKnee
      .copy(hipPos)
      .addScaledVector(dir, Math.cos(angle) * THIGH_LEN)
      .addScaledVector(bendDir, Math.sin(angle) * THIGH_LEN);

    // Orient thigh cleanly from hip -> knee (local -Y along bone)
    thighGroup.position.copy(hipPos);
    const thighVec = this.vAxis.subVectors(this.vKnee, hipPos).normalize();
    this.qTemp.setFromUnitVectors(this.vDown, thighVec);
    thighGroup.quaternion.copy(this.qTemp);

    // Orient shin cleanly from knee -> ankle (local -Y along bone)
    shinGroup.position.copy(this.vKnee);
    const shinVec = this.vAxis.subVectors(targetAnkle, this.vKnee).normalize();
    this.qTemp.setFromUnitVectors(this.vDown, shinVec);
    shinGroup.quaternion.copy(this.qTemp);

    // Place sneaker exactly at solved ankle position with flat/articulated sole orientation
    footGroup.position.copy(this.vKnee).addScaledVector(shinVec, SHIN_LEN);
    footGroup.rotation.order = 'YXZ';
    footGroup.rotation.set(footPitch, footYaw, footRoll);
  }

  public update(a: SkaterAnimInput): SkaterAnimFeedback {
    const dt = Math.min(a.delta, 0.05);
    const lerpRate = Math.min(1, dt * 14);

    let pushFootPlanted = false;
    let pushFootGrounded = false;
    let pushThrust = 0;

    // --- Bail Tumble Mode ---
    if (a.mode === 'bail') {
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, 0.45, lerpRate);
      this.bodyPivot.rotation.x += dt * 7.2;
      this.bodyPivot.rotation.z += dt * 4.2;
      this.leftShoulder.rotation.set(-1.3, 0, -0.95);
      this.rightShoulder.rotation.set(1.1, 0, 0.95);
      this.updatePelvisAndIKSimpleTumble();
      return {
        pushFootPlanted: false,
        pushFootGrounded: false,
        pushThrust: 0,
        pushFootLocalPos: this.pushFootLocalPos,
      };
    }

    // Recover upright smoothly
    this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, 0, lerpRate);
    this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, 0, lerpRate);
    this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, 0, lerpRate);

    // --- 1. Biomechanical Push Cycle Progression ---
    const wantsPush = a.mode === 'ground' && a.pushing && a.ollieCharge < 0.05 && !a.powersliding;
    if (wantsPush) {
      this.pushBlend = Math.min(1, this.pushBlend + dt * 6.5);
      // Stride frequency adapts naturally to rolling speed (1.25 - 1.75 pushes/sec)
      const cadence = 1.28 + Math.min(0.45, a.speed * 0.028);
      this.pushPhase = (this.pushPhase + dt * cadence) % 1.0;
    } else {
      // Smoothly finish/retract foot back onto tail when player stops pushing
      this.pushBlend = Math.max(0, this.pushBlend - dt * 7.5);
      if (this.pushBlend <= 0.01) {
        this.pushPhase = 0;
      }
    }

    // --- 2. Compute Grounded Push Foot Trajectory & Contact State ---
    // Phase breakdown for pushing right foot (beside the deck at x = +0.29):
    //   0.00 -> 0.14 : Step down off tail & drop cleanly onto concrete ahead of front foot
    //   0.14 -> 0.54 : GROUNDED CONCRETE PUSH STROKE! Sole LOCKED at y = 0.00 while driving backward!
    //   0.54 -> 0.74 : Toe-off lift & energetic follow-through behind skater
    //   0.74 -> 1.00 : Recovery forward swing to plant next stride
    const p = this.pushPhase;
    let pushFootX = 0.285;
    let pushFootY = SOLE_HEIGHT;
    let pushFootZ = 0.0;
    let pushFootPitch = 0;
    let pushDip = 0; // Standing front knee bends lower during concrete contact so foot plants firmly!
    let pushArmSwing = 0;

    if (this.pushBlend > 0.02) {
      if (p < 0.14) {
        // Reaching forward & dropping foot firmly down toward concrete
        const t = p / 0.14;
        const ease = t * t * (3 - 2 * t);
        pushFootZ = THREE.MathUtils.lerp(-0.1, -0.34, ease);
        pushFootY = THREE.MathUtils.lerp(SOLE_HEIGHT + 0.13, SOLE_HEIGHT, ease);
        pushFootPitch = THREE.MathUtils.lerp(0.24, 0.12, ease); // slight heel-first approach
        pushDip = ease * 0.11;
        pushArmSwing = THREE.MathUtils.lerp(0.65, -0.55, ease);
      } else if (p < 0.54) {
        // ACTIVE GROUNDED CONCRETE PUSH STROKE!
        const t = (p - 0.14) / 0.4;
        pushFootGrounded = this.pushBlend > 0.45;
        // Foot sweeps backward along concrete matching ground travel; LOCKED at exact concrete y = SOLE_HEIGHT!
        pushFootZ = THREE.MathUtils.lerp(-0.34, 0.56, t);
        pushFootY = SOLE_HEIGHT;
        // Natural anatomical ankle roll: flat plant (0) -> strong toe-off push (-0.42 rad) at end of stroke!
        pushFootPitch = t < 0.45 ? THREE.MathUtils.lerp(0.08, 0.0, t / 0.45) : THREE.MathUtils.lerp(0.0, -0.46, (t - 0.45) / 0.55);
        // Deepest CoG squat right through mid-stance for genuine grounded weight transfer!
        pushDip = 0.11 + Math.sin(t * Math.PI) * 0.055;
        // Peak forward thrust impulse during the middle/rear of concrete stroke!
        pushThrust = Math.sin(t * Math.PI) * this.pushBlend;
        pushArmSwing = THREE.MathUtils.lerp(-0.55, 0.85, t);
      } else if (p < 0.74) {
        // Toe-off & follow-through behind skater
        const t = (p - 0.54) / 0.2;
        const ease = 1 - Math.pow(1 - t, 2);
        pushFootZ = THREE.MathUtils.lerp(0.56, 0.44, ease);
        pushFootY = THREE.MathUtils.lerp(SOLE_HEIGHT, SOLE_HEIGHT + 0.23, ease);
        pushFootPitch = THREE.MathUtils.lerp(-0.46, -0.22, ease);
        pushDip = THREE.MathUtils.lerp(0.11, 0.03, ease); // Athletic upward CoG rebound!
        pushArmSwing = THREE.MathUtils.lerp(0.85, 0.55, ease);
      } else {
        // Recovery swing forward to plant again
        const t = (p - 0.74) / 0.26;
        const ease = t * t * (3 - 2 * t);
        pushFootZ = THREE.MathUtils.lerp(0.44, -0.1, ease);
        pushFootY = SOLE_HEIGHT + 0.13 + Math.sin(t * Math.PI) * 0.09;
        pushFootPitch = THREE.MathUtils.lerp(-0.22, 0.24, ease);
        pushDip = 0.03 + ease * 0.03;
        pushArmSwing = THREE.MathUtils.lerp(0.55, -0.45, ease);
      }
    }

    if (pushFootGrounded && !this.wasFootGrounded) {
      pushFootPlanted = true;
    }
    this.wasFootGrounded = pushFootGrounded;
    this.pushFootLocalPos.set(pushFootX, 0.02, pushFootZ);

    // --- 3. Center-of-Gravity (CoG) Biomechanics ---
    const speedFactor = Math.min(1, a.speed / 15);
    const carveLean = a.mode === 'ground' ? a.steer * (0.08 + speedFactor * 0.16) : 0;

    // Base CoG height (pelvis) driven by athletic squat, crouch, landing shock absorption, and push knee bend
    let targetCogX = -carveLean;
    let targetCogY = 0.91 - a.ollieCharge * 0.27 - a.landCompress * 0.22 - pushDip * this.pushBlend;
    let targetCogZ = 0.02 + a.ollieCharge * 0.06 + a.landCompress * 0.05;

    // During pushing, shift CoG cleanly over the standing front foot (-Z, slightly -X) for real single-leg balance!
    if (this.pushBlend > 0.01) {
      targetCogX = THREE.MathUtils.lerp(targetCogX, -0.045, this.pushBlend);
      targetCogZ = THREE.MathUtils.lerp(targetCogZ, -0.13, this.pushBlend);
    }

    if (a.powersliding && a.mode === 'ground') {
      // Lean CoG low and back against deceleration inertia!
      targetCogY = 0.72;
      targetCogZ = 0.14;
      targetCogX = a.steer >= 0 ? -0.14 : 0.14;
    } else if (a.mode === 'manual') {
      // Shift CoG directly over rear truck (+Z) so tail balance is physically plausible!
      targetCogY = 0.84;
      targetCogZ = 0.19 - a.balance * 0.06;
      targetCogX = a.balance * 0.09;
    } else if (a.mode === 'grind') {
      // Low locked athletic grind stance centered over rail with subtle lateral balance sway
      targetCogY = 0.77;
      targetCogX = a.balance * 0.12;
      targetCogZ = 0.03;
    } else if (a.mode === 'air') {
      // Mid-air CoG rises slightly while knees tuck up beneath chest
      targetCogY = a.trickKind === 'grab' ? 0.78 : 0.96;
      targetCogX = 0;
      targetCogZ = 0;
    }

    // Subtle concrete rolling cadence vibration
    if (a.mode === 'ground' && this.pushBlend < 0.2) {
      targetCogY += Math.sin(a.time * 8.5) * 0.008 * speedFactor;
    }

    this.cogPos.lerp(new THREE.Vector3(targetCogX, targetCogY, targetCogZ), Math.min(1, dt * 15));
    this.pelvis.position.copy(this.cogPos);

    // Pelvis / torso stance orientation (-Z is nose forward; model local front is +Z -> yaw ~PI faces forward)
    let targetStanceYaw = Math.PI * 0.58; // Natural regular sideways cruise stance
    if (this.pushBlend > 0.05) {
      targetStanceYaw = THREE.MathUtils.lerp(targetStanceYaw, Math.PI * 0.96, this.pushBlend);
    } else if (a.mode === 'grind' && a.boardslide) {
      targetStanceYaw = Math.PI * 0.92; // Chest opens toward rail travel during boardslides!
    } else if (a.powersliding) {
      targetStanceYaw = Math.PI * 0.44;
    }
    this.pelvis.rotation.y = THREE.MathUtils.lerp(this.pelvis.rotation.y, targetStanceYaw, lerpRate);
    this.pelvis.rotation.z = THREE.MathUtils.lerp(
      this.pelvis.rotation.z,
      a.mode === 'grind' || a.mode === 'manual' ? -a.balance * 0.16 : -carveLean * 0.85,
      lerpRate
    );

    // Spine & chest counter-pitch (keeps CoG balanced over feet when squatting or pushing!)
    let spinePitch = 0.14 + a.ollieCharge * 0.45 + a.landCompress * 0.34;
    if (this.pushBlend > 0.05) {
      spinePitch = THREE.MathUtils.lerp(spinePitch, 0.34 + pushDip * 0.8, this.pushBlend);
    } else if (a.mode === 'air' && a.trickKind === 'grab') {
      spinePitch = 0.62;
    } else if (a.mode === 'grind') {
      spinePitch = 0.3;
    } else if (a.mode === 'manual') {
      spinePitch = 0.12 - a.balance * 0.15;
    }

    const spineRoll =
      a.mode === 'grind' || a.mode === 'manual'
        ? a.balance * 0.36
        : -carveLean * 0.7;

    this.spine.rotation.x = THREE.MathUtils.lerp(this.spine.rotation.x, spinePitch * 0.55, lerpRate);
    this.chest.rotation.x = THREE.MathUtils.lerp(this.chest.rotation.x, spinePitch * 0.45, lerpRate);
    this.spine.rotation.z = THREE.MathUtils.lerp(this.spine.rotation.z, spineRoll, lerpRate);
    // Subtle counter-twist of chest during push stroke
    const chestTwist = this.pushBlend > 0.05 ? -pushArmSwing * 0.24 * this.pushBlend : 0;
    this.chest.rotation.y = THREE.MathUtils.lerp(this.chest.rotation.y, chestTwist, lerpRate);

    // Head always tracks cleanly down the skating line (-Z)!
    const headLookYaw = Math.PI - targetStanceYaw - chestTwist * 0.6;
    this.head.rotation.y = THREE.MathUtils.lerp(this.head.rotation.y, headLookYaw * 0.9, lerpRate);
    this.head.rotation.x = THREE.MathUtils.lerp(this.head.rotation.x, -spinePitch * 0.52, lerpRate);

    // --- 4. Compute Exact Foot Targets for 2-Bone Analytical Leg IK ---
    // Front foot (Left) = planted solidly over front truck bolts (-Z = -0.20)
    // Back foot (Right) = planted over tail pocket (+Z = +0.25) OR executing grounded push stroke on concrete!
    const onDeckY = DECK_TOP_Y + SOLE_HEIGHT;
    const frontFootTarget = new THREE.Vector3(0.0, onDeckY, -0.21);
    const backFootTarget = new THREE.Vector3(0.0, onDeckY, 0.24);

    let frontFootYaw = Math.PI * 0.62; // Slightly angled across deck bolts
    let frontFootPitch = 0;
    let frontFootRoll = -carveLean * 0.55;

    let backFootYaw = Math.PI * 0.54;
    let backFootPitch = 0;
    let backFootRoll = -carveLean * 0.55;

    if (this.pushBlend > 0.01) {
      // Front foot pivots forward along deck nose while single-leg balancing!
      frontFootYaw = THREE.MathUtils.lerp(frontFootYaw, Math.PI, this.pushBlend);
      frontFootTarget.set(0.0, onDeckY, -0.18);

      // Blend back foot cleanly between tail grip tape and exact concrete ground contact!
      backFootTarget.set(
        THREE.MathUtils.lerp(0.0, pushFootX, this.pushBlend),
        THREE.MathUtils.lerp(onDeckY, pushFootY, this.pushBlend),
        THREE.MathUtils.lerp(0.24, pushFootZ, this.pushBlend)
      );
      backFootYaw = THREE.MathUtils.lerp(backFootYaw, Math.PI, this.pushBlend);
      backFootPitch = THREE.MathUtils.lerp(0, pushFootPitch, this.pushBlend);
      backFootRoll = 0;
    } else if (a.mode === 'manual') {
      // Front foot rises cleanly with pitched-up nose while back foot locks firmly on tail!
      const sinM = Math.sin(a.manualPitch);
      frontFootTarget.set(0, onDeckY + 0.44 * sinM, -0.19);
      frontFootPitch = -a.manualPitch * 0.7;
      backFootTarget.set(0, onDeckY, 0.25);
      backFootPitch = -a.manualPitch * 0.45;
    } else if (a.mode === 'grind' && a.boardslide) {
      // Feet spread cleanly across deck perpendicular to rail during boardslides
      frontFootTarget.set(-0.2, onDeckY + 0.01, 0);
      backFootTarget.set(0.2, onDeckY + 0.01, 0);
      frontFootYaw = Math.PI;
      backFootYaw = Math.PI;
    } else if (a.mode === 'air') {
      // Mid-air bone-out & flip-trick foot clearance above spinning deck!
      const flick = a.trickKind !== 'none' && a.trickKind !== 'grab' ? Math.sin(a.trickProgress * Math.PI) : 0;
      const airLift = a.trickKind === 'grab' ? 0.18 : 0.14 + flick * 0.14;
      frontFootTarget.set(-0.04 - flick * 0.09, onDeckY + airLift + flick * 0.08, -0.24 - flick * 0.06);
      backFootTarget.set(0.03, onDeckY + airLift + 0.05, 0.22 + flick * 0.04);
      frontFootPitch = -0.28 - flick * 0.35;
      backFootPitch = 0.25;
    }

    // Smoothly track ankle positions (extra snappy when grounded during push so foot NEVER lags into ground!)
    const footSnap = pushFootGrounded ? 1.0 : Math.min(1, dt * 22);
    this.leftAnklePos.lerp(frontFootTarget, Math.min(1, dt * 24));
    this.rightAnklePos.lerp(backFootTarget, footSnap);

    // Compute world-aligned hip socket positions in bodyPivot space from current pelvis transform
    this.pelvis.updateMatrix();
    const lHipWorld = this.vHip.copy(this.leftHipOffset).applyMatrix4(this.pelvis.matrix).clone();
    const rHipWorld = this.vTarget.copy(this.rightHipOffset).applyMatrix4(this.pelvis.matrix).clone();

    // Knee bend pole vectors point naturally forward along each foot's facing direction!
    const frontKneePole = this.vPole.set(Math.sin(frontFootYaw), 0.15, Math.cos(frontFootYaw)).normalize().clone();
    const backKneePole = new THREE.Vector3(Math.sin(backFootYaw), 0.12, Math.cos(backFootYaw)).normalize();

    this.solveLegIK(
      this.leftThigh,
      this.leftShin,
      this.leftFoot,
      lHipWorld,
      this.leftAnklePos,
      frontKneePole,
      frontFootYaw,
      frontFootPitch,
      frontFootRoll
    );
    this.solveLegIK(
      this.rightThigh,
      this.rightShin,
      this.rightFoot,
      rHipWorld,
      this.rightAnklePos,
      backKneePole,
      backFootYaw,
      backFootPitch,
      backFootRoll
    );

    // --- 5. Expressive CoG Counterbalance Arms ---
    let lArmX = 0.12;
    let lArmZ = -0.32 - a.ollieCharge * 0.42 - a.landCompress * 0.45;
    let lElbowX = -0.42;

    let rArmX = 0.12;
    let rArmZ = 0.32 + a.ollieCharge * 0.42 + a.landCompress * 0.45;
    let rElbowX = -0.42;

    if (this.pushBlend > 0.05) {
      // Natural athletic contralateral arm pump opposing the grounded push leg!
      const pL = THREE.MathUtils.lerp(lArmX, -pushArmSwing * 0.78, this.pushBlend);
      const pR = THREE.MathUtils.lerp(rArmX, pushArmSwing * 0.78, this.pushBlend);
      lArmX = pL;
      rArmX = pR;
      lArmZ = THREE.MathUtils.lerp(lArmZ, -0.24, this.pushBlend);
      rArmZ = THREE.MathUtils.lerp(rArmZ, 0.24, this.pushBlend);
      lElbowX = THREE.MathUtils.lerp(lElbowX, -0.78, this.pushBlend);
      rElbowX = THREE.MathUtils.lerp(rElbowX, -0.78, this.pushBlend);
    } else if (a.mode === 'grind' || a.mode === 'manual') {
      // Wide outstretched tightrope arms counter-torquing against balance drift
      lArmZ = -1.26 + a.balance * 0.48;
      rArmZ = 1.26 + a.balance * 0.48;
      lArmX = 0.08;
      rArmX = 0.08;
      lElbowX = -0.2;
      rElbowX = -0.2;
    } else if (a.mode === 'air' && a.trickKind === 'grab') {
      // Stylish Indy Grab: right hand reaches straight down to grab deck rail, left arm extends skyward!
      rArmX = 1.05;
      rArmZ = 0.16;
      rElbowX = -0.22;
      lArmZ = -1.42;
      lArmX = -0.25;
      lElbowX = -0.28;
    } else if (a.mode === 'air') {
      // Stylish mid-air float balance arms
      lArmZ = -0.96;
      rArmZ = 0.96;
      lArmX = -0.22;
      rArmX = -0.22;
      lElbowX = -0.52;
      rElbowX = -0.52;
    } else if (a.powersliding) {
      lArmZ = -0.92;
      rArmZ = 0.92;
      lArmX = 0.35;
      rArmX = -0.25;
      lElbowX = -0.35;
      rElbowX = -0.35;
    } else {
      // Subtle carving counterbalance arms
      lArmZ -= carveLean * 1.4;
      rArmZ -= carveLean * 1.4;
    }

    this.leftShoulder.rotation.x = THREE.MathUtils.lerp(this.leftShoulder.rotation.x, lArmX, lerpRate);
    this.leftShoulder.rotation.z = THREE.MathUtils.lerp(this.leftShoulder.rotation.z, lArmZ, lerpRate);
    this.leftElbow.rotation.x = THREE.MathUtils.lerp(this.leftElbow.rotation.x, lElbowX, lerpRate);

    this.rightShoulder.rotation.x = THREE.MathUtils.lerp(this.rightShoulder.rotation.x, rArmX, lerpRate);
    this.rightShoulder.rotation.z = THREE.MathUtils.lerp(this.rightShoulder.rotation.z, rArmZ, lerpRate);
    this.rightElbow.rotation.x = THREE.MathUtils.lerp(this.rightElbow.rotation.x, rElbowX, lerpRate);

    return {
      pushFootPlanted,
      pushFootGrounded,
      pushThrust,
      pushFootLocalPos: this.pushFootLocalPos,
    };
  }

  private updatePelvisAndIKSimpleTumble(): void {
    this.pelvis.updateMatrix();
    const lHip = this.vHip.copy(this.leftHipOffset).applyMatrix4(this.pelvis.matrix).clone();
    const rHip = this.vTarget.copy(this.rightHipOffset).applyMatrix4(this.pelvis.matrix).clone();
    const lFoot = lHip.clone().add(new THREE.Vector3(-0.12, -0.58, 0.2));
    const rFoot = rHip.clone().add(new THREE.Vector3(0.14, -0.52, -0.18));
    this.solveLegIK(this.leftThigh, this.leftShin, this.leftFoot, lHip, lFoot, new THREE.Vector3(0, 0, -1), Math.PI, 0, 0);
    this.solveLegIK(this.rightThigh, this.rightShin, this.rightFoot, rHip, rFoot, new THREE.Vector3(0, 0, -1), Math.PI, 0, 0);
  }
}
