import * as THREE from 'three';

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  size: number;
  kind: 'spark' | 'dust';
}

/**
 * Lightweight instanced particle system for tactile skateboarding juice:
 * - Glowing orange-white sparks showering off steel rails during grinds
 * - Concrete dust puffs on ollie pop, powerslides, and heavy landings
 */
export class FXSystem {
  public readonly group = new THREE.Group();

  private readonly sparkCount = 140;
  private readonly dustCount = 90;
  private readonly sparks: Particle[] = [];
  private readonly dusts: Particle[] = [];

  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly dustMesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private sparkCursor = 0;
  private dustCursor = 0;

  constructor() {
    const sparkGeo = new THREE.BoxGeometry(0.032, 0.032, 0.16);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: '#ffae42',
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, this.sparkCount);
    this.sparkMesh.frustumCulled = false;
    this.group.add(this.sparkMesh);

    const dustGeo = new THREE.DodecahedronGeometry(0.11, 0);
    const dustMat = new THREE.MeshStandardMaterial({
      color: '#ebe4d8',
      roughness: 0.95,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.dustMesh = new THREE.InstancedMesh(dustGeo, dustMat, this.dustCount);
    this.dustMesh.frustumCulled = false;
    this.group.add(this.dustMesh);

    for (let i = 0; i < this.sparkCount; i++) {
      this.sparks.push({
        active: false,
        pos: new THREE.Vector3(0, -100, 0),
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 0.35,
        size: 1,
        kind: 'spark',
      });
    }
    for (let i = 0; i < this.dustCount; i++) {
      this.dusts.push({
        active: false,
        pos: new THREE.Vector3(0, -100, 0),
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 0.5,
        size: 1,
        kind: 'dust',
      });
    }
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
        backDir.x * (3.5 + Math.random() * 4.0) + (Math.random() - 0.5) * 3.2,
        1.4 + Math.random() * 3.2,
        backDir.z * (3.5 + Math.random() * 4.0) + (Math.random() - 0.5) * 3.2
      );
    }
  }

  public emitDustBurst(origin: THREE.Vector3, count = 8, spread = 2.2): void {
    for (let i = 0; i < count; i++) {
      const p = this.dusts[this.dustCursor];
      this.dustCursor = (this.dustCursor + 1) % this.dustCount;
      p.active = true;
      p.age = 0;
      p.maxAge = 0.32 + Math.random() * 0.34;
      p.size = 0.7 + Math.random() * 0.9;
      p.pos.copy(origin);
      p.pos.y += 0.06;

      const angle = Math.random() * Math.PI * 2;
      const spd = (0.5 + Math.random() * 0.8) * spread;
      p.vel.set(Math.cos(angle) * spd, 0.65 + Math.random() * 1.1, Math.sin(angle) * spd);
    }
  }

  public update(delta: number): void {
    const dt = Math.min(delta, 0.05);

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
      p.vel.y += 0.4 * dt;
      p.pos.addScaledVector(p.vel, dt);

      const t = p.age / p.maxAge;
      const scale = p.size * Math.sin(t * Math.PI) * 1.35;
      this.dummy.position.copy(p.pos);
      this.dummy.rotation.set(p.age * 2, p.age * 3, 0);
      this.dummy.scale.setScalar(Math.max(0.001, scale));
      this.dummy.updateMatrix();
      this.dustMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.dustMesh.instanceMatrix.needsUpdate = true;
  }
}
