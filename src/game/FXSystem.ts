import * as THREE from 'three';

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  size: number;
  spin: number;
}

interface ShockRing {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  maxScale: number;
}

interface BreezeMote {
  offset: THREE.Vector3;
  speed: number;
  phase: number;
  size: number;
}

const CONFETTI_COLORS = [
  new THREE.Color('#ff4d24'),
  new THREE.Color('#00d2df'),
  new THREE.Color('#ffbe0b'),
  new THREE.Color('#ff5ea8'),
  new THREE.Color('#38e89e'),
];

const TRAIL_SEGMENTS = 22;

/**
 * Juicy Arcade Visual FX System (Bloom-Ready HDR):
 * - Glowing HDR metallic sparks during rail grinds & turbo boosts
 * - Dual dynamic ribbon speed trails behind the skateboard wheels (boost / grind / trick!)
 * - Ambient sunlit coastal breeze motes that stretch into speed wisps when flying downhill
 * - Subtle chalky concrete dust puffs on push, ollie, powerslide, and landing
 * - Colorful pop-art confetti bursts on Flow Ring grabs & big combo banks
 * - Expanding neon shockwave rings on Air-Kick, Bounce Pad, and Boost triggers
 */
export class FXSystem {
  public readonly group = new THREE.Group();

  private readonly sparkCount = 180;
  private readonly dustCount = 96;
  private readonly confettiCount = 150;
  private readonly moteCount = 48;

  private readonly sparks: Particle[] = [];
  private readonly dusts: Particle[] = [];
  private readonly confettis: Particle[] = [];
  private readonly rings: ShockRing[] = [];
  private readonly motes: BreezeMote[] = [];

  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly dustMesh: THREE.InstancedMesh;
  private readonly confettiMesh: THREE.InstancedMesh;
  private readonly moteMesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();

  // Dynamic dual ribbon trail behind the board
  private readonly trailPointsL: THREE.Vector3[] = [];
  private readonly trailPointsR: THREE.Vector3[] = [];
  private readonly trailGeoL: THREE.BufferGeometry;
  private readonly trailGeoR: THREE.BufferGeometry;
  private readonly trailMat: THREE.MeshBasicMaterial;
  private trailIntensity = 0;
  private readonly trailColor = new THREE.Color('#00f0ff');
  private readonly trailTargetColor = new THREE.Color('#00f0ff');
  private trailInitialized = false;

  private sparkCursor = 0;
  private dustCursor = 0;
  private confettiCursor = 0;
  private ringCursor = 0;
  private moteTime = 0;

  constructor() {
    // HDR bright gold sparks so they bloom dramatically!
    const sparkGeo = new THREE.BoxGeometry(0.032, 0.032, 0.22);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.4, 1.55, 0.45),
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, this.sparkCount);
    this.sparkMesh.frustumCulled = false;
    this.group.add(this.sparkMesh);

    const dustGeo = new THREE.IcosahedronGeometry(0.058, 1);
    const dustMat = new THREE.MeshStandardMaterial({
      color: '#f5efe2',
      roughness: 0.96,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    });
    this.dustMesh = new THREE.InstancedMesh(dustGeo, dustMat, this.dustCount);
    this.dustMesh.frustumCulled = false;
    this.group.add(this.dustMesh);

    const confGeo = new THREE.BoxGeometry(0.095, 0.095, 0.015);
    const confMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
    });
    this.confettiMesh = new THREE.InstancedMesh(confGeo, confMat, this.confettiCount);
    this.confettiMesh.frustumCulled = false;
    for (let i = 0; i < this.confettiCount; i++) {
      this.confettiMesh.setColorAt(i, CONFETTI_COLORS[i % CONFETTI_COLORS.length]);
    }
    this.group.add(this.confettiMesh);

    // Floating sunlit coastal breeze motes / high-speed wind wisps
    const moteGeo = new THREE.BoxGeometry(0.032, 0.032, 0.26);
    const moteMat = new THREE.MeshBasicMaterial({
      color: '#fff6dd',
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.moteMesh = new THREE.InstancedMesh(moteGeo, moteMat, this.moteCount);
    this.moteMesh.frustumCulled = false;
    this.group.add(this.moteMesh);
    for (let i = 0; i < this.moteCount; i++) {
      this.motes.push({
        offset: new THREE.Vector3(
          (Math.random() - 0.5) * 20,
          0.6 + Math.random() * 6.5,
          (Math.random() - 0.5) * 28
        ),
        speed: 0.6 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
        size: 0.55 + Math.random() * 0.9,
      });
    }

    // Dual additive speed ribbon trails
    this.trailMat = new THREE.MeshBasicMaterial({
      color: this.trailColor,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.trailGeoL = this.createRibbonGeometry();
    this.trailGeoR = this.createRibbonGeometry();
    const trailMeshL = new THREE.Mesh(this.trailGeoL, this.trailMat);
    const trailMeshR = new THREE.Mesh(this.trailGeoR, this.trailMat);
    trailMeshL.frustumCulled = false;
    trailMeshR.frustumCulled = false;
    this.group.add(trailMeshL, trailMeshR);
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      this.trailPointsL.push(new THREE.Vector3(0, -100, 0));
      this.trailPointsR.push(new THREE.Vector3(0, -100, 0));
    }

    // Expanding horizontal energy rings for air-kick / bounce / boost feedback
    const ringGeo = new THREE.TorusGeometry(0.55, 0.055, 8, 28);
    ringGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#00d2df',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({ active: false, mesh, mat, age: 0, maxAge: 0.4, maxScale: 3.2 });
    }

    for (let i = 0; i < this.sparkCount; i++) {
      this.sparks.push(this.emptyParticle(0.32));
    }
    for (let i = 0; i < this.dustCount; i++) {
      this.dusts.push(this.emptyParticle(0.45));
    }
    for (let i = 0; i < this.confettiCount; i++) {
      this.confettis.push(this.emptyParticle(0.95));
    }
  }

  private createRibbonGeometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(TRAIL_SEGMENTS * 2 * 3);
    const indices: number[] = [];
    for (let i = 0; i < TRAIL_SEGMENTS - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    return geo;
  }

  private emptyParticle(maxAge: number): Particle {
    return {
      active: false,
      pos: new THREE.Vector3(0, -100, 0),
      vel: new THREE.Vector3(),
      age: 0,
      maxAge,
      size: 1,
      spin: 0,
    };
  }

  public resetTrails(pos: THREE.Vector3): void {
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      this.trailPointsL[i].copy(pos);
      this.trailPointsR[i].copy(pos);
    }
    this.trailIntensity = 0;
    this.trailInitialized = true;
  }

  /**
   * Feeds the skater's live board position, right axis, speed, & visual aura state
   * so dual ribbon trails & coastal breeze wisps respond instantaneously!
   */
  public updateSkaterAtmosphere(
    delta: number,
    pos: THREE.Vector3,
    forwardDir: THREE.Vector3,
    speed: number,
    boosting: boolean,
    grinding: boolean,
    tricking: boolean
  ): void {
    const dt = Math.min(delta, 0.05);
    this.moteTime += dt;

    // 1. Dual Board Speed Trails
    const rightX = -forwardDir.z;
    const rightZ = forwardDir.x;
    const leftPt = new THREE.Vector3(pos.x - rightX * 0.14, pos.y + 0.08, pos.z - rightZ * 0.14);
    const rightPt = new THREE.Vector3(pos.x + rightX * 0.14, pos.y + 0.08, pos.z + rightZ * 0.14);

    if (!this.trailInitialized) {
      this.resetTrails(pos);
    }

    // Shift ribbon points back by 1 slot each frame
    for (let i = TRAIL_SEGMENTS - 1; i > 0; i--) {
      this.trailPointsL[i].copy(this.trailPointsL[i - 1]);
      this.trailPointsR[i].copy(this.trailPointsR[i - 1]);
    }
    this.trailPointsL[0].copy(leftPt);
    this.trailPointsR[0].copy(rightPt);

    let targetAlpha = 0;
    if (boosting) {
      targetAlpha = 0.72;
      this.trailTargetColor.setRGB(2.0, 0.85, 0.22); // HDR blazing solar orange-gold!
    } else if (grinding) {
      targetAlpha = 0.65;
      this.trailTargetColor.setRGB(0.15, 1.8, 2.0); // HDR electric cyan!
    } else if (tricking) {
      targetAlpha = 0.45;
      this.trailTargetColor.setRGB(1.4, 1.6, 2.0); // Crisp ice-white trick streak
    } else if (speed > 15.5) {
      targetAlpha = Math.min(0.32, (speed - 15.5) * 0.035);
      this.trailTargetColor.setRGB(0.25, 1.3, 1.55);
    }

    this.trailIntensity += (targetAlpha - this.trailIntensity) * Math.min(1, dt * 10);
    this.trailColor.lerp(this.trailTargetColor, Math.min(1, dt * 10));
    this.trailMat.color.copy(this.trailColor);
    this.trailMat.opacity = this.trailIntensity;

    if (this.trailIntensity > 0.01) {
      this.writeRibbonPositions(this.trailGeoL, this.trailPointsL, 0.055);
      this.writeRibbonPositions(this.trailGeoR, this.trailPointsR, 0.055);
    }

    // 2. Ambient coastal sunlit dust motes / speed wisps around skater
    const speedFactor = Math.max(0, Math.min(1, (speed - 8) / 22));
    for (let i = 0; i < this.moteCount; i++) {
      const m = this.motes[i];
      // Drift motes relative to skater heading so they rush past at high speed!
      m.offset.z += (1.2 + speed * 0.55 * m.speed) * dt;
      m.offset.x += Math.sin(this.moteTime * 0.9 + m.phase) * 0.35 * dt;
      m.offset.y += Math.cos(this.moteTime * 1.1 + m.phase) * 0.22 * dt;

      if (m.offset.z > 12) m.offset.z -= 28;
      if (m.offset.z < -16) m.offset.z += 28;
      if (m.offset.x > 11) m.offset.x -= 22;
      if (m.offset.x < -11) m.offset.x += 22;
      if (m.offset.y < 0.4) m.offset.y = 6.5;
      if (m.offset.y > 7.2) m.offset.y = 0.8;

      this.dummy.position.set(
        pos.x + m.offset.x,
        pos.y + m.offset.y,
        pos.z + m.offset.z
      );
      this.dummy.rotation.set(0, 0, 0);
      const streakLen = m.size * (0.4 + speedFactor * (boosting ? 4.8 : 2.6));
      this.dummy.scale.set(m.size * 0.7, m.size * 0.7, streakLen);
      this.dummy.updateMatrix();
      this.moteMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.moteMesh.instanceMatrix.needsUpdate = true;
  }

  private writeRibbonPositions(
    geo: THREE.BufferGeometry,
    pts: THREE.Vector3[],
    halfWidth: number
  ): void {
    const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      const p = pts[i];
      const taper = 1 - i / (TRAIL_SEGMENTS - 1);
      const w = halfWidth * taper;
      posAttr.setXYZ(i * 2, p.x, p.y + w, p.z);
      posAttr.setXYZ(i * 2 + 1, p.x, p.y - w, p.z);
    }
    posAttr.needsUpdate = true;
  }

  public emitSparks(origin: THREE.Vector3, backDir: THREE.Vector3, count = 4): void {
    for (let i = 0; i < count; i++) {
      const p = this.sparks[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % this.sparkCount;
      p.active = true;
      p.age = 0;
      p.maxAge = 0.24 + Math.random() * 0.26;
      p.size = 0.72 + Math.random() * 0.9;
      p.pos.copy(origin);
      p.pos.x += (Math.random() - 0.5) * 0.14;
      p.pos.z += (Math.random() - 0.5) * 0.14;

      p.vel.set(
        backDir.x * (3.8 + Math.random() * 4.8) + (Math.random() - 0.5) * 3.6,
        1.7 + Math.random() * 3.6,
        backDir.z * (3.8 + Math.random() * 4.8) + (Math.random() - 0.5) * 3.6
      );
    }
  }

  public emitDustBurst(origin: THREE.Vector3, count = 8, spread = 2.0): void {
    for (let i = 0; i < count; i++) {
      const p = this.dusts[this.dustCursor];
      this.dustCursor = (this.dustCursor + 1) % this.dustCount;
      p.active = true;
      p.age = 0;
      p.maxAge = 0.28 + Math.random() * 0.3;
      p.size = 0.7 + Math.random() * 0.8;
      p.pos.copy(origin);
      p.pos.y += 0.05;

      const angle = Math.random() * Math.PI * 2;
      const spd = (0.45 + Math.random() * 0.8) * spread;
      p.vel.set(Math.cos(angle) * spd, 0.55 + Math.random() * 0.95, Math.sin(angle) * spd);
    }
  }

  public emitConfettiBurst(origin: THREE.Vector3, count = 24): void {
    for (let i = 0; i < count; i++) {
      const p = this.confettis[this.confettiCursor];
      this.confettiCursor = (this.confettiCursor + 1) % this.confettiCount;
      p.active = true;
      p.age = 0;
      p.maxAge = 0.65 + Math.random() * 0.55;
      p.size = 0.8 + Math.random() * 0.9;
      p.spin = (Math.random() - 0.5) * 16;
      p.pos.copy(origin);

      const angle = Math.random() * Math.PI * 2;
      const spd = 2.2 + Math.random() * 4.8;
      p.vel.set(Math.cos(angle) * spd, 3.2 + Math.random() * 4.6, Math.sin(angle) * spd);
    }
  }

  public emitShockRing(origin: THREE.Vector3, colorHex = '#00d2df', maxScale = 3.2): void {
    const r = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    r.active = true;
    r.age = 0;
    r.maxAge = 0.38;
    r.maxScale = maxScale;
    r.mat.color.set(colorHex).multiplyScalar(1.45);
    r.mat.opacity = 0.92;
    r.mesh.position.copy(origin);
    r.mesh.position.y += 0.08;
    r.mesh.scale.setScalar(0.35);
    r.mesh.visible = true;
  }

  public update(delta: number): void {
    const dt = Math.min(delta, 0.05);

    // Sparks
    for (let i = 0; i < this.sparkCount; i++) {
      const p = this.sparks[i];
      if (!p.active) {
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }
      p.vel.y -= 14.0 * dt;
      p.pos.addScaledVector(p.vel, dt);
      const life = 1 - p.age / p.maxAge;
      this.dummy.position.copy(p.pos);
      this.dummy.lookAt(p.pos.x + p.vel.x, p.pos.y + p.vel.y, p.pos.z + p.vel.z);
      this.dummy.scale.set(p.size * life, p.size * life, p.size * (0.65 + life * 1.35));
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;

    // Dust
    for (let i = 0; i < this.dustCount; i++) {
      const p = this.dusts[i];
      if (!p.active) {
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.dustMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }
      p.vel.multiplyScalar(1 - dt * 3.8);
      p.vel.y += 0.35 * dt;
      p.pos.addScaledVector(p.vel, dt);
      const t = p.age / p.maxAge;
      const scale = p.size * Math.sin(t * Math.PI) * 1.25;
      this.dummy.position.copy(p.pos);
      this.dummy.rotation.set(p.age * 2, p.age * 3, 0);
      this.dummy.scale.setScalar(Math.max(0.001, scale));
      this.dummy.updateMatrix();
      this.dustMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.dustMesh.instanceMatrix.needsUpdate = true;

    // Confetti
    for (let i = 0; i < this.confettiCount; i++) {
      const p = this.confettis[i];
      if (!p.active) {
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.confettiMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }
      p.vel.y -= 9.5 * dt;
      p.vel.multiplyScalar(1 - dt * 1.6);
      p.pos.addScaledVector(p.vel, dt);
      const life = 1 - p.age / p.maxAge;
      this.dummy.position.copy(p.pos);
      this.dummy.rotation.set(p.age * p.spin, p.age * p.spin * 0.7, p.age * 5);
      this.dummy.scale.setScalar(Math.max(0.001, p.size * life));
      this.dummy.updateMatrix();
      this.confettiMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.confettiMesh.instanceMatrix.needsUpdate = true;

    // Expanding shockwave rings
    for (const r of this.rings) {
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.maxAge) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const t = r.age / r.maxAge;
      const ease = 1 - Math.pow(1 - t, 2.5);
      r.mesh.scale.setScalar(0.35 + ease * r.maxScale);
      r.mat.opacity = (1 - t) * 0.85;
    }
  }
}
