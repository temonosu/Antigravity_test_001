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

const CONFETTI_COLORS = [
  new THREE.Color('#ff4d24'),
  new THREE.Color('#00d2df'),
  new THREE.Color('#ffbe0b'),
  new THREE.Color('#ff5ea8'),
  new THREE.Color('#38e89e'),
];

/**
 * Juicy Arcade Particle & Ring FX System:
 * - Glowing metallic sparks during rail grinds & turbo boosts
 * - Subtle chalky concrete dust puffs on push, ollie, powerslide, and landing
 * - Colorful pop-art confetti bursts on Flow Ring grabs & big combo banks
 * - Expanding neon shockwave rings on Air-Kick, Bounce Pad, and Boost triggers
 */
export class FXSystem {
  public readonly group = new THREE.Group();

  private readonly sparkCount = 160;
  private readonly dustCount = 90;
  private readonly confettiCount = 140;

  private readonly sparks: Particle[] = [];
  private readonly dusts: Particle[] = [];
  private readonly confettis: Particle[] = [];
  private readonly rings: ShockRing[] = [];

  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly dustMesh: THREE.InstancedMesh;
  private readonly confettiMesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();

  private sparkCursor = 0;
  private dustCursor = 0;
  private confettiCursor = 0;
  private ringCursor = 0;

  constructor() {
    const sparkGeo = new THREE.BoxGeometry(0.034, 0.034, 0.18);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: '#ffbe3d',
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, this.sparkCount);
    this.sparkMesh.frustumCulled = false;
    this.group.add(this.sparkMesh);

    const dustGeo = new THREE.IcosahedronGeometry(0.055, 1);
    const dustMat = new THREE.MeshStandardMaterial({
      color: '#f2ece0',
      roughness: 0.96,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    });
    this.dustMesh = new THREE.InstancedMesh(dustGeo, dustMat, this.dustCount);
    this.dustMesh.frustumCulled = false;
    this.group.add(this.dustMesh);

    const confGeo = new THREE.BoxGeometry(0.09, 0.09, 0.015);
    const confMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
    });
    this.confettiMesh = new THREE.InstancedMesh(confGeo, confMat, this.confettiCount);
    this.confettiMesh.frustumCulled = false;
    for (let i = 0; i < this.confettiCount; i++) {
      this.confettiMesh.setColorAt(i, CONFETTI_COLORS[i % CONFETTI_COLORS.length]);
    }
    this.group.add(this.confettiMesh);

    // Expanding horizontal energy rings for air-kick / bounce / boost feedback
    const ringGeo = new THREE.TorusGeometry(0.55, 0.055, 8, 28);
    ringGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#00d2df',
        transparent: true,
        opacity: 0,
        depthWrite: false,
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

  public emitSparks(origin: THREE.Vector3, backDir: THREE.Vector3, count = 4): void {
    for (let i = 0; i < count; i++) {
      const p = this.sparks[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % this.sparkCount;
      p.active = true;
      p.age = 0;
      p.maxAge = 0.22 + Math.random() * 0.24;
      p.size = 0.65 + Math.random() * 0.85;
      p.pos.copy(origin);
      p.pos.x += (Math.random() - 0.5) * 0.14;
      p.pos.z += (Math.random() - 0.5) * 0.14;

      p.vel.set(
        backDir.x * (3.5 + Math.random() * 4.5) + (Math.random() - 0.5) * 3.4,
        1.5 + Math.random() * 3.5,
        backDir.z * (3.5 + Math.random() * 4.5) + (Math.random() - 0.5) * 3.4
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
    r.mat.color.set(colorHex);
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
      if (p.pos.y < 0.02) {
        p.pos.y = 0.02;
        p.vel.y = Math.abs(p.vel.y) * 0.45;
      }
      const life = 1 - p.age / p.maxAge;
      this.dummy.position.copy(p.pos);
      this.dummy.lookAt(p.pos.x + p.vel.x, p.pos.y + p.vel.y, p.pos.z + p.vel.z);
      this.dummy.scale.set(p.size * life, p.size * life, p.size * (0.6 + life * 1.2));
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
