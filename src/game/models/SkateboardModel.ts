import * as THREE from 'three';
import { createDeckGraphicTexture, createGripTapeTexture } from '../textures';

/**
 * High-detail procedural 3D skateboard model:
 * - Curved 7-ply maple popsicle deck with nose/tail kick & lateral concave
 * - Procedural silicon-carbide grip tape top & KICKFLOW street-art graphic bottom
 * - Metallic aluminum trucks with bushings & mounting bolts that tilt when carving
 * - 4 beveled urethane wheels with bearings that spin with ground velocity
 */
export class SkateboardModel {
  public readonly root = new THREE.Group();
  /** Rotated for ollie pitch, kickflips, shuvits, treflips, and manuals */
  public readonly trickPivot = new THREE.Group();

  private readonly frontHanger = new THREE.Group();
  private readonly rearHanger = new THREE.Group();
  private readonly wheels: THREE.Object3D[] = [];
  private wheelAngle = 0;

  constructor() {
    this.root.add(this.trickPivot);
    // Deck sits slightly above wheel axle height (wheel radius 0.036 + truck 0.064 = 0.10)
    this.trickPivot.position.y = 0.105;

    const gripTex = createGripTapeTexture();
    const graphicTex = createDeckGraphicTexture();

    const deckGroup = this.buildCurvedDeck(gripTex, graphicTex);
    this.trickPivot.add(deckGroup);

    // Front truck (nose is -Z) and rear truck (tail is +Z)
    const frontTruck = this.buildTruck(this.frontHanger, -0.23);
    const rearTruck = this.buildTruck(this.rearHanger, 0.23);
    this.trickPivot.add(frontTruck, rearTruck);
  }

  /**
   * Generates a true curved popsicle deck with rounded nose/tail kicks and subtle concave.
   */
  private buildCurvedDeck(
    gripTex: THREE.Texture,
    graphicTex: THREE.Texture
  ): THREE.Group {
    const group = new THREE.Group();

    const width = 0.235;
    const length = 0.82;
    const thickness = 0.014;

    // Subdivided popsicle-contoured 7-ply maple body so concave & nose/tail kicks deform smoothly
    const bodyGeo = new THREE.BoxGeometry(width, thickness, length, 10, 2, 28);
    this.shapePopsicleAndDeform(bodyGeo, width * 0.5, length * 0.5 - width * 0.5);
    bodyGeo.computeVertexNormals();

    const mapleMat = new THREE.MeshStandardMaterial({
      color: '#d8b482',
      roughness: 0.62,
      metalness: 0.04,
    });
    const deckBody = new THREE.Mesh(bodyGeo, mapleMat);
    deckBody.castShadow = true;
    deckBody.receiveShadow = true;
    group.add(deckBody);

    // Subdivided surface sheets hugging the exact curved top & bottom surfaces
    const surfaceGeoTop = this.createDeckSurfaceSheet(width - 0.008, length - 0.008, 10, 28, thickness * 0.5 + 0.0018);
    const gripMat = new THREE.MeshStandardMaterial({
      map: gripTex,
      roughness: 0.96,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const gripMesh = new THREE.Mesh(surfaceGeoTop, gripMat);
    gripMesh.receiveShadow = true;
    group.add(gripMesh);

    const surfaceGeoBottom = this.createDeckSurfaceSheet(width - 0.008, length - 0.008, 10, 28, -(thickness * 0.5 + 0.0018), true);
    const graphicMat = new THREE.MeshStandardMaterial({
      map: graphicTex,
      roughness: 0.32,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const graphicMesh = new THREE.Mesh(surfaceGeoBottom, graphicMat);
    graphicMesh.castShadow = true;
    group.add(graphicMesh);

    // 8 metallic deck hardware bolts on top of grip tape
    const boltGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.004, 8);
    const boltMat = new THREE.MeshStandardMaterial({
      color: '#d6dae0',
      metalness: 0.88,
      roughness: 0.25,
    });
    for (const tz of [-0.23, 0.23]) {
      for (const dx of [-0.024, 0.024]) {
        for (const dz of [-0.032, 0.032]) {
          const bolt = new THREE.Mesh(boltGeo, boltMat);
          bolt.position.set(dx, this.deckHeightOffset(dx, tz + dz) + thickness * 0.5 + 0.0025, tz + dz);
          group.add(bolt);
        }
      }
    }

    return group;
  }

  private deckHeightOffset(x: number, z: number): number {
    const absZ = Math.abs(z);
    let y = 0;
    // Nose (-Z) & Tail (+Z) upturned kick curve
    if (absZ > 0.24) {
      const k = absZ - 0.24;
      y += k * k * 1.48;
    }
    // Subtle lateral concave across deck width
    y += x * x * 0.42;
    return y;
  }

  private shapePopsicleAndDeform(
    geo: THREE.BufferGeometry,
    halfW: number,
    straightHalfL: number
  ): void {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const absZ = Math.abs(z);

      if (absZ > straightHalfL) {
        const dz = Math.min(halfW - 0.0005, absZ - straightHalfL);
        const maxW = Math.sqrt(Math.max(0.0001, halfW * halfW - dz * dz));
        x = (x / halfW) * maxW;
        pos.setX(i, x);
      }

      pos.setY(i, y + this.deckHeightOffset(x, z));
    }
    pos.needsUpdate = true;
  }

  private createDeckSurfaceSheet(
    width: number,
    length: number,
    segX: number,
    segZ: number,
    yOffset: number,
    flipBottom = false
  ): THREE.BufferGeometry {
    const geo = new THREE.PlaneGeometry(width, length, segX, segZ);
    geo.rotateX(flipBottom ? Math.PI / 2 : -Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const halfW = width * 0.5;
    const straightHalfL = length * 0.5 - halfW;

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      const z = pos.getZ(i);
      const absZ = Math.abs(z);

      // Clamp X inside rounded popsicle tips so the sheet matches the deck contour cleanly
      if (absZ > straightHalfL) {
        const dz = Math.min(halfW - 0.001, absZ - straightHalfL);
        const maxW = Math.sqrt(Math.max(0.0001, halfW * halfW - dz * dz));
        x = (x / halfW) * maxW;
        pos.setX(i, x);
      }

      pos.setY(i, yOffset + this.deckHeightOffset(x, z));
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }

  private buildTruck(hangerGroup: THREE.Group, zPos: number): THREE.Group {
    const truck = new THREE.Group();
    truck.position.set(0, -0.012, zPos);

    const metalMat = new THREE.MeshStandardMaterial({
      color: '#cfd5de',
      metalness: 0.88,
      roughness: 0.24,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: '#2b2e36',
      metalness: 0.72,
      roughness: 0.35,
    });
    const bushingMat = new THREE.MeshStandardMaterial({
      color: '#ff5a1f',
      roughness: 0.42,
      metalness: 0.05,
    });

    // Baseplate
    const baseplate = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.012, 0.088), darkMetalMat);
    baseplate.position.y = -0.004;
    truck.add(baseplate);

    // Kingpin & urethane bushing
    const bushing = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.017, 0.028, 12), bushingMat);
    bushing.position.y = -0.024;
    truck.add(bushing);

    // Pivoting hanger & axle
    hangerGroup.position.set(0, -0.056, 0);
    truck.add(hangerGroup);

    const hangerCore = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.024, 0.026), metalMat);
    hangerCore.castShadow = true;
    hangerGroup.add(hangerCore);

    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.245, 10), metalMat);
    axle.rotation.z = Math.PI / 2;
    hangerGroup.add(axle);

    // Left & right urethane wheels
    const wheelMat = new THREE.MeshStandardMaterial({
      color: '#f7f2e6',
      roughness: 0.38,
      metalness: 0.05,
    });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: '#1c8c8a',
      roughness: 0.4,
    });
    const bearingMat = new THREE.MeshStandardMaterial({
      color: '#e63928',
      metalness: 0.6,
      roughness: 0.3,
    });

    for (const side of [-1, 1]) {
      const wheelPivot = new THREE.Group();
      wheelPivot.position.set(side * 0.106, 0, 0);

      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.034, 18), wheelMat);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      wheelPivot.add(tire);

      // Subtle painted wheel graphic ring so rotation is visibly readable
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.0365, 0.0365, 0.008, 18), stripeMat);
      ring.rotation.z = Math.PI / 2;
      ring.position.x = side * 0.006;
      wheelPivot.add(ring);

      const bearing = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.036, 12), bearingMat);
      bearing.rotation.z = Math.PI / 2;
      wheelPivot.add(bearing);

      // Spoke mark for visible spin feedback
      const dot = new THREE.Mesh(new THREE.BoxGeometry(0.037, 0.012, 0.006), bearingMat);
      dot.position.set(0, 0.018, 0);
      wheelPivot.add(dot);

      hangerGroup.add(wheelPivot);
      this.wheels.push(wheelPivot);
    }

    return truck;
  }

  public updateVisuals(delta: number, groundSpeed: number, steerAmount: number): void {
    // Spin urethane wheels proportionally to rolling distance (omega = v / r)
    this.wheelAngle -= (groundSpeed / 0.036) * delta;
    for (const w of this.wheels) {
      w.rotation.x = this.wheelAngle;
    }

    // Carve truck lean & slight steering turn
    const targetLean = -steerAmount * 0.28;
    this.frontHanger.rotation.z += (targetLean - this.frontHanger.rotation.z) * Math.min(1, delta * 14);
    this.rearHanger.rotation.z += (targetLean - this.rearHanger.rotation.z) * Math.min(1, delta * 14);
    this.frontHanger.rotation.y = steerAmount * 0.14;
    this.rearHanger.rotation.y = -steerAmount * 0.14;
  }
}
