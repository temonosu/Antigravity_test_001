import * as THREE from 'three';
import {
  createConcreteTexture,
  createMuralWallTexture,
  createRampConcreteTexture,
} from '../textures';
import type { RailSegment, SolidBox, SurfaceSample } from '../types';

interface RampDef {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Direction along which height rises from 0 to peakH: '+z' | '-z' | '+x' | '-x' */
  riseDir: '+z' | '-z' | '+x' | '-x';
  baseY: number;
  peakH: number;
  /** 1.0 = linear bank, >1.0 = curved quarter-pipe transition */
  curvePower: number;
  surfaceType: 'concrete' | 'wood';
}

interface FlatDeckDef {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  surfaceType: 'concrete' | 'wood';
}

const PARK_HALF_SIZE = 41.0;

/**
 * Golden-Hour Concrete Skate Plaza with synchronized 3D geometry & analytical physics:
 * - Curved North & South Quarter-Pipes with steel coping rails
 * - East & West Bank Return Ramps
 * - Center Funbox Pyramid + Hubba Ledges + Top Flatbar
 * - West Plaza Long Steel Flatbar, Kicker Ramp & Manual Pad
 * - East Plaza Stair Set, Deck Platform & Sloped Handrails
 * - Custom Golden-Hour Sunset Sky Dome, Mural Perimeter Walls, Trees & Lamps
 */
export class SkatePark {
  public readonly group = new THREE.Group();
  public readonly rails: RailSegment[] = [];

  private readonly ramps: RampDef[] = [];
  private readonly decks: FlatDeckDef[] = [];
  private readonly walls: SolidBox[] = [];

  private readonly rampMat: THREE.MeshStandardMaterial;
  private readonly deckMat: THREE.MeshStandardMaterial;
  private readonly railMat: THREE.MeshStandardMaterial;
  private readonly orangeRailMat: THREE.MeshStandardMaterial;
  private readonly copingMat: THREE.MeshStandardMaterial;

  constructor() {
    const concreteTex = createConcreteTexture();
    const rampTex = createRampConcreteTexture();
    const muralTex = createMuralWallTexture();

    this.rampMat = new THREE.MeshStandardMaterial({
      map: rampTex,
      color: '#d4cfc4',
      roughness: 0.78,
      metalness: 0.04,
    });
    this.deckMat = new THREE.MeshStandardMaterial({
      map: rampTex,
      color: '#bfb9ae',
      roughness: 0.72,
      metalness: 0.06,
    });
    this.railMat = new THREE.MeshStandardMaterial({
      color: '#dce2ea',
      metalness: 0.86,
      roughness: 0.22,
    });
    this.orangeRailMat = new THREE.MeshStandardMaterial({
      color: '#ff5a1f',
      metalness: 0.45,
      roughness: 0.3,
    });
    this.copingMat = new THREE.MeshStandardMaterial({
      color: '#c9d1dc',
      metalness: 0.9,
      roughness: 0.2,
    });

    this.buildSkyDome();
    this.buildGroundAndPerimeter(concreteTex, muralTex);
    this.buildQuarterPipes();
    this.buildSideBanks();
    this.buildCenterFunbox();
    this.buildWestStreetLine();
    this.buildEastStairPlaza();
    this.buildEnvironmentProps();
  }

  private buildSkyDome(): void {
    const skyGeo = new THREE.SphereGeometry(240, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uZenith: { value: new THREE.Color('#27476e') },
        uMidSky: { value: new THREE.Color('#c97b63') },
        uHorizon: { value: new THREE.Color('#ffd39e') },
        uSunDir: { value: new THREE.Vector3(-0.62, 0.24, -0.74).normalize() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith;
        uniform vec3 uMidSky;
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        varying vec3 vWorldDir;

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uMidSky, smoothstep(0.0, 0.28, h));
          col = mix(col, uZenith, smoothstep(0.22, 0.85, h));

          float sunDot = max(dot(dir, uSunDir), 0.0);
          col += vec3(1.0, 0.72, 0.42) * pow(sunDot, 12.0) * 0.45;
          col += vec3(1.0, 0.94, 0.82) * smoothstep(0.9965, 0.9992, sunDot) * 1.1;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.group.add(new THREE.Mesh(skyGeo, skyMat));
  }

  private buildGroundAndPerimeter(
    concreteTex: THREE.Texture,
    muralTex: THREE.Texture
  ): void {
    // Main concrete plaza slab
    const groundGeo = new THREE.PlaneGeometry(PARK_HALF_SIZE * 2 + 8, PARK_HALF_SIZE * 2 + 8);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      map: concreteTex,
      roughness: 0.84,
      metalness: 0.03,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    this.group.add(ground);

    // Subtle painted plaza flow lane stripes (guide player eyes toward funbox & lines)
    const stripeMat = new THREE.MeshStandardMaterial({
      color: '#ff5a1f',
      roughness: 0.85,
    });
    for (const x of [-16, 16]) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 56), stripeMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(x, 0.008, 0);
      strip.receiveShadow = true;
      this.group.add(strip);
    }

    // Perimeter low retaining walls with mural backdrop
    const wallH = 2.6;
    const wallT = 1.0;
    const span = PARK_HALF_SIZE * 2 + 2;
    const muralMat = new THREE.MeshStandardMaterial({
      map: muralTex,
      roughness: 0.82,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: '#dcd6ca',
      roughness: 0.75,
    });

    const wallSpecs: [number, number, number, number][] = [
      [0, -(PARK_HALF_SIZE + 0.5), span, wallT],
      [0, PARK_HALF_SIZE + 0.5, span, wallT],
      [-(PARK_HALF_SIZE + 0.5), 0, wallT, span],
      [PARK_HALF_SIZE + 0.5, 0, wallT, span],
    ];
    for (const [cx, cz, sx, sz] of wallSpecs) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(sx, wallH, sz), muralMat);
      wall.position.set(cx, wallH * 0.5, cz);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.group.add(wall);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.14, 0.16, sz + 0.14), capMat);
      cap.position.set(cx, wallH + 0.08, cz);
      cap.castShadow = true;
      this.group.add(cap);
    }
  }

  private buildQuarterPipes(): void {
    // North Quarter-Pipe (rises toward -Z, smooth curved transition + top deck + coping rail)
    this.addRamp({
      minX: -14,
      maxX: 14,
      minZ: -36.5,
      maxZ: -29.5,
      riseDir: '-z',
      baseY: 0,
      peakH: 3.4,
      curvePower: 2.15,
      surfaceType: 'concrete',
    });
    this.addDeck({
      minX: -14,
      maxX: 14,
      minZ: -40.5,
      maxZ: -36.5,
      height: 3.4,
      surfaceType: 'concrete',
    });
    this.addRail(new THREE.Vector3(-13.8, 3.45, -36.5), new THREE.Vector3(13.8, 3.45, -36.5), 'rail', true);

    // South Quarter-Pipe (rises toward +Z)
    this.addRamp({
      minX: -14,
      maxX: 14,
      minZ: 29.5,
      maxZ: 36.5,
      riseDir: '+z',
      baseY: 0,
      peakH: 3.4,
      curvePower: 2.15,
      surfaceType: 'concrete',
    });
    this.addDeck({
      minX: -14,
      maxX: 14,
      minZ: 36.5,
      maxZ: 40.5,
      height: 3.4,
      surfaceType: 'concrete',
    });
    this.addRail(new THREE.Vector3(-13.8, 3.45, 36.5), new THREE.Vector3(13.8, 3.45, 36.5), 'rail', true);
  }

  private buildSideBanks(): void {
    // West Return Bank (rises toward -X)
    this.addRamp({
      minX: -37.5,
      maxX: -31.5,
      minZ: -12,
      maxZ: 12,
      riseDir: '-x',
      baseY: 0,
      peakH: 2.5,
      curvePower: 1.55,
      surfaceType: 'concrete',
    });
    this.addDeck({
      minX: -40.5,
      maxX: -37.5,
      minZ: -12,
      maxZ: 12,
      height: 2.5,
      surfaceType: 'concrete',
    });
    this.addRail(new THREE.Vector3(-37.5, 2.54, -11.8), new THREE.Vector3(-37.5, 2.54, 11.8), 'rail', true);

    // East Return Bank (rises toward +X)
    this.addRamp({
      minX: 31.5,
      maxX: 37.5,
      minZ: -12,
      maxZ: 12,
      riseDir: '+x',
      baseY: 0,
      peakH: 2.5,
      curvePower: 1.55,
      surfaceType: 'concrete',
    });
    this.addDeck({
      minX: 37.5,
      maxX: 40.5,
      minZ: -12,
      maxZ: 12,
      height: 2.5,
      surfaceType: 'concrete',
    });
    this.addRail(new THREE.Vector3(37.5, 2.54, -11.8), new THREE.Vector3(37.5, 2.54, 11.8), 'rail', true);
  }

  private buildCenterFunbox(): void {
    const h = 1.25;
    // Central flat tabletop
    this.addDeck({
      minX: -3.5,
      maxX: 3.5,
      minZ: -3.5,
      maxZ: 3.5,
      height: h,
      surfaceType: 'concrete',
    });

    // 4 smooth approach banks around the funbox
    this.addRamp({
      minX: -3.5,
      maxX: 3.5,
      minZ: -8.0,
      maxZ: -3.5,
      riseDir: '+z',
      baseY: 0,
      peakH: h,
      curvePower: 1.0,
      surfaceType: 'concrete',
    });
    this.addRamp({
      minX: -3.5,
      maxX: 3.5,
      minZ: 3.5,
      maxZ: 8.0,
      riseDir: '-z',
      baseY: 0,
      peakH: h,
      curvePower: 1.0,
      surfaceType: 'concrete',
    });
    this.addRamp({
      minX: -8.0,
      maxX: -3.5,
      minZ: -3.5,
      maxZ: 3.5,
      riseDir: '+x',
      baseY: 0,
      peakH: h,
      curvePower: 1.0,
      surfaceType: 'concrete',
    });
    this.addRamp({
      minX: 3.5,
      maxX: 8.0,
      minZ: -3.5,
      maxZ: 3.5,
      riseDir: '-x',
      baseY: 0,
      peakH: h,
      curvePower: 1.0,
      surfaceType: 'concrete',
    });

    // Safety-orange signature flatbar rail spanning the top of the center funbox!
    this.addRail(new THREE.Vector3(0, h + 0.56, -3.2), new THREE.Vector3(0, h + 0.56, 3.2), 'rail', false, true);

    // Sloped hubba grind rails flanking the North & South ramps
    this.addRail(new THREE.Vector3(3.35, 0.45, -7.8), new THREE.Vector3(3.35, h + 0.42, -3.5), 'rail', false);
    this.addRail(new THREE.Vector3(-3.35, h + 0.42, 3.5), new THREE.Vector3(-3.35, 0.45, 7.8), 'rail', false);
  }

  private buildWestStreetLine(): void {
    // 1. Long low orange street flatbar rail (easy & ultra-satisfying to chain!)
    this.addRail(
      new THREE.Vector3(-16, 0.62, -19),
      new THREE.Vector3(-16, 0.62, -5),
      'rail',
      false,
      true
    );

    // 2. Twin Kicker Launchers (North-facing & South-facing) for big airtime
    this.addRamp({
      minX: -18.5,
      maxX: -13.5,
      minZ: 1.0,
      maxZ: 5.5,
      riseDir: '+z',
      baseY: 0,
      peakH: 1.35,
      curvePower: 1.35,
      surfaceType: 'concrete',
    });

    // 3. Long concrete Manual / Grind Pad with steel coping edges
    const padH = 0.48;
    this.addDeck({
      minX: -18.5,
      maxX: -13.5,
      minZ: 9.5,
      maxZ: 21.5,
      height: padH,
      surfaceType: 'concrete',
    });
    this.addRail(new THREE.Vector3(-18.5, padH + 0.04, 9.6), new THREE.Vector3(-18.5, padH + 0.04, 21.4), 'ledge', true);
    this.addRail(new THREE.Vector3(-13.5, padH + 0.04, 9.6), new THREE.Vector3(-13.5, padH + 0.04, 21.4), 'ledge', true);
  }

  private buildEastStairPlaza(): void {
    const topH = 1.65;

    // Roll-in ramp leading up onto the East Plaza Deck (from South)
    this.addRamp({
      minX: 12.5,
      maxX: 20.5,
      minZ: 10.0,
      maxZ: 17.5,
      riseDir: '-z',
      baseY: 0,
      peakH: topH,
      curvePower: 1.0,
      surfaceType: 'concrete',
    });

    // Elevated Concrete Plaza Deck
    this.addDeck({
      minX: 12.5,
      maxX: 20.5,
      minZ: 1.0,
      maxZ: 10.0,
      height: topH,
      surfaceType: 'concrete',
    });

    // Smooth rollable/ollie-able Stair Set descending North (represented as stepped visuals + smooth sloped landing)
    this.addRamp({
      minX: 12.5,
      maxX: 20.5,
      minZ: -5.5,
      maxZ: 1.0,
      riseDir: '+z',
      baseY: 0,
      peakH: topH,
      curvePower: 1.0,
      surfaceType: 'concrete',
    });

    // Crisp visual stair steps overlaid cleanly along the slope
    const stepCount = 7;
    const stepDepth = 6.5 / stepCount;
    const stepH = topH / stepCount;
    for (let i = 0; i < stepCount; i++) {
      const sy = (i + 1) * stepH;
      const sz = -5.5 + (i + 0.5) * stepDepth;
      const stepMesh = new THREE.Mesh(
        new THREE.BoxGeometry(8.02, 0.09, stepDepth * 0.96),
        this.deckMat
      );
      stepMesh.position.set(16.5, sy - 0.045, sz);
      stepMesh.receiveShadow = true;
      stepMesh.castShadow = true;
      this.group.add(stepMesh);
    }

    // Double Hollywood Down-Rails running cleanly down the stair set!
    this.addRail(new THREE.Vector3(13.2, topH + 0.62, 1.0), new THREE.Vector3(13.2, 0.62, -5.5), 'rail', false, true);
    this.addRail(new THREE.Vector3(19.8, topH + 0.62, 1.0), new THREE.Vector3(19.8, 0.62, -5.5), 'rail', false);

    // Long curved-line follow-up flatbar after the stairs!
    this.addRail(new THREE.Vector3(16.5, 0.64, -12.0), new THREE.Vector3(16.5, 0.64, -23.0), 'rail', false, true);
  }

  private buildEnvironmentProps(): void {
    // 1. Stylized Palm Trees & Architectural Planters around the plaza perimeter
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#7d6352', roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#2f6a52', roughness: 0.72 });
    const planterMat = new THREE.MeshStandardMaterial({ color: '#d8d2c6', roughness: 0.85 });

    const treePositions: [number, number][] = [
      [-36, -34],
      [36, -34],
      [-36, 34],
      [36, 34],
      [-45, -15],
      [-45, 16],
      [45, -18],
      [45, 18],
      [-22, -45],
      [22, -45],
    ];

    for (const [tx, tz] of treePositions) {
      const tree = new THREE.Group();
      tree.position.set(tx, 0, tz);

      // Only add planters for trees inside the walls
      if (Math.abs(tx) < PARK_HALF_SIZE && Math.abs(tz) < PARK_HALF_SIZE) {
        const planter = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.7, 2.6), planterMat);
        planter.position.y = 0.35;
        planter.castShadow = true;
        planter.receiveShadow = true;
        tree.add(planter);
        this.walls.push({
          minX: tx - 1.35,
          maxX: tx + 1.35,
          minZ: tz - 1.35,
          maxZ: tz + 1.35,
          topY: 0.7,
          bottomY: 0,
        });
      }

      // Slightly curved segmented palm trunk
      const segs = 6;
      const leanX = (tx > 0 ? -1 : 1) * 0.14;
      let cx = 0;
      let cy = 0.5;
      for (let i = 0; i < segs; i++) {
        const rBot = 0.22 - i * 0.018;
        const rTop = 0.2 - i * 0.018;
        const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, 1.45, 8), trunkMat);
        seg.position.set(cx, cy + 0.7, 0);
        seg.rotation.z = -leanX * (i * 0.18);
        seg.castShadow = true;
        tree.add(seg);
        cx += leanX * 0.22;
        cy += 1.36;
      }

      // Stylized radiating palm fronds
      const crown = new THREE.Group();
      crown.position.set(cx, cy, 0);
      for (let f = 0; f < 7; f++) {
        const a = (f / 7) * Math.PI * 2 + tx * 0.2;
        const frond = new THREE.Mesh(new THREE.ConeGeometry(0.45, 3.2, 4), leafMat);
        frond.scale.set(1, 1, 0.25);
        frond.position.set(Math.cos(a) * 1.4, -0.25, Math.sin(a) * 1.4);
        frond.rotation.z = -Math.PI * 0.62;
        frond.rotation.y = -a;
        frond.castShadow = true;
        crown.add(frond);
      }
      tree.add(crown);
      this.group.add(tree);
    }

    // 2. Modern Urban Plaza Floodlights / Streetlamps along perimeter
    const poleMat = new THREE.MeshStandardMaterial({ color: '#272a30', metalness: 0.7, roughness: 0.35 });
    const lampBulbMat = new THREE.MeshStandardMaterial({
      color: '#fff1d0',
      emissive: '#ffb861',
      emissiveIntensity: 1.5,
    });
    const lampSpots: [number, number, number][] = [
      [-28, -40.2, 0],
      [28, -40.2, 0],
      [-28, 40.2, Math.PI],
      [28, 40.2, Math.PI],
    ];
    for (const [lx, lz, rotY] of lampSpots) {
      const lamp = new THREE.Group();
      lamp.position.set(lx, 0, lz);
      lamp.rotation.y = rotY;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 9.5, 8), poleMat);
      pole.position.y = 4.75;
      pole.castShadow = true;
      lamp.add(pole);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 2.2), poleMat);
      arm.position.set(0, 9.4, 1.0);
      lamp.add(arm);

      const head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.45), lampBulbMat);
      head.position.set(0, 9.3, 2.0);
      lamp.add(head);
      this.group.add(lamp);
    }

    // 3. Distant Golden-Hour Architectural City Skyline Silhouettes outside the park
    const buildingMat = new THREE.MeshStandardMaterial({
      color: '#48495c',
      roughness: 0.92,
      metalness: 0.08,
    });
    const buildingRing = 28;
    for (let i = 0; i < buildingRing; i++) {
      const a = (i / buildingRing) * Math.PI * 2;
      const dist = 74 + (i % 3) * 18;
      const bw = 9 + ((i * 7) % 11);
      const bd = 9 + ((i * 5) % 10);
      const bh = 14 + ((i * 13) % 34);
      const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), buildingMat);
      b.position.set(Math.cos(a) * dist, bh * 0.5 - 0.5, Math.sin(a) * dist);
      b.rotation.y = -a + 0.2;
      this.group.add(b);
    }
  }

  /**
   * Adds a smooth ramp or curved quarter-pipe with 100% matched mesh + physics collider.
   */
  private addRamp(def: RampDef): void {
    this.ramps.push(def);

    const width = def.maxX - def.minX;
    const depth = def.maxZ - def.minZ;
    const isZ = def.riseDir === '+z' || def.riseDir === '-z';
    const segs = def.curvePower > 1.05 ? 20 : 2;

    // Build custom extruded cross-section profile along ramp axis
    const shape = new THREE.Shape();
    const runLen = isZ ? depth : width;
    shape.moveTo(0, 0);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const y = Math.pow(t, def.curvePower) * def.peakH;
      shape.lineTo(t * runLen, y);
    }
    shape.lineTo(runLen, 0);
    shape.closePath();

    const extrudeLen = isZ ? width : depth;
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: extrudeLen,
      bevelEnabled: false,
    });

    // Align extruded profile cleanly to world coordinates (minX..maxX, minZ..maxZ)
    if (def.riseDir === '+z') {
      // shape X -> +Z, extrude Z -> +X
      geo.rotateY(-Math.PI / 2);
      geo.translate(def.maxX, def.baseY, def.minZ);
    } else if (def.riseDir === '-z') {
      // shape X -> -Z, extrude Z -> -X
      geo.rotateY(Math.PI / 2);
      geo.translate(def.minX, def.baseY, def.maxZ);
    } else if (def.riseDir === '+x') {
      // shape X -> +X, extrude Z -> +Z
      geo.translate(def.minX, def.baseY, def.minZ);
    } else {
      // '-x': shape X -> -X, extrude Z -> -Z
      geo.rotateY(Math.PI);
      geo.translate(def.maxX, def.baseY, def.maxZ);
    }

    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, this.rampMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  /**
   * Adds a flat elevated concrete deck or manual pad with matched mesh + physics.
   */
  private addDeck(def: FlatDeckDef): void {
    this.decks.push(def);

    const sx = def.maxX - def.minX;
    const sz = def.maxZ - def.minZ;
    const cx = (def.minX + def.maxX) * 0.5;
    const cz = (def.minZ + def.maxZ) * 0.5;

    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, def.height, sz), this.deckMat);
    mesh.position.set(cx, def.height * 0.5, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  /**
   * Adds a grindable steel rail or coping ledge (visual cylinder + support posts + physics rail segment).
   */
  private addRail(
    start: THREE.Vector3,
    end: THREE.Vector3,
    kind: 'rail' | 'ledge',
    isCoping = false,
    orange = false
  ): void {
    const dir = new THREE.Vector3().subVectors(end, start);
    const length = dir.length();
    dir.normalize();

    this.rails.push({
      id: `rail_${this.rails.length}`,
      start: start.clone(),
      end: end.clone(),
      radius: isCoping ? 0.055 : 0.048,
      kind,
      length,
      dir,
    });

    const radius = isCoping ? 0.052 : 0.044;
    const barGeo = new THREE.CylinderGeometry(radius, radius, length, 12);
    const mat = isCoping ? this.copingMat : orange ? this.orangeRailMat : this.railMat;
    const bar = new THREE.Mesh(barGeo, mat);

    const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
    bar.position.copy(mid);
    bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    bar.castShadow = true;
    bar.receiveShadow = true;
    this.group.add(bar);

    // Add sturdy steel vertical support posts for freestanding rails
    if (!isCoping) {
      const postMat = new THREE.MeshStandardMaterial({
        color: '#252830',
        metalness: 0.72,
        roughness: 0.35,
      });
      const postFractions = length > 9 ? [0.06, 0.5, 0.94] : [0.08, 0.92];
      for (const f of postFractions) {
        const p = new THREE.Vector3().lerpVectors(start, end, f);
        const groundY = this.sampleRawFloorHeight(p.x, p.z);
        const postH = Math.max(0.15, p.y - groundY);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, postH, 8), postMat);
        post.position.set(p.x, groundY + postH * 0.5, p.z);
        post.castShadow = true;
        this.group.add(post);

        // Foot plate bolted to concrete
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.24), postMat);
        plate.position.set(p.x, groundY + 0.012, p.z);
        this.group.add(plate);
      }
    }
  }

  private sampleRawFloorHeight(x: number, z: number): number {
    let h = 0;
    for (const d of this.decks) {
      if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ) {
        h = Math.max(h, d.height);
      }
    }
    for (const r of this.ramps) {
      if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
        const rh = this.evalRamp(r, x, z).height;
        h = Math.max(h, rh);
      }
    }
    return h;
  }

  private evalRamp(r: RampDef, x: number, z: number): { height: number; normal: THREE.Vector3 } {
    let t = 0;
    let run = 1;
    if (r.riseDir === '+z') {
      run = r.maxZ - r.minZ;
      t = (z - r.minZ) / run;
    } else if (r.riseDir === '-z') {
      run = r.maxZ - r.minZ;
      t = (r.maxZ - z) / run;
    } else if (r.riseDir === '+x') {
      run = r.maxX - r.minX;
      t = (x - r.minX) / run;
    } else {
      run = r.maxX - r.minX;
      t = (r.maxX - x) / run;
    }

    t = Math.max(0, Math.min(1, t));
    const height = r.baseY + Math.pow(t, r.curvePower) * r.peakH;

    // Analytical derivative dy/ds along the ramp rise direction
    const slope =
      t <= 0.0001
        ? r.curvePower === 1
          ? r.peakH / run
          : 0
        : (r.curvePower * Math.pow(t, r.curvePower - 1) * r.peakH) / run;

    const normal = new THREE.Vector3(0, 1, 0);
    if (r.riseDir === '+z') normal.set(0, 1, -slope);
    else if (r.riseDir === '-z') normal.set(0, 1, slope);
    else if (r.riseDir === '+x') normal.set(-slope, 1, 0);
    else normal.set(slope, 1, 0);
    normal.normalize();

    return { height, normal };
  }

  /**
   * Evaluates the skateable ground height and surface normal at (x, z),
   * respecting currentY so you can ride cleanly up steps/ramps without teleporting through tall walls.
   */
  public sampleSurface(x: number, z: number, currentY: number): SurfaceSample {
    let bestHeight = 0;
    let bestNormal = new THREE.Vector3(0, 1, 0);
    let isRamp = false;
    let surfaceType: 'concrete' | 'wood' | 'metal' = 'concrete';

    // Maximum step-up allowance when rolling horizontally onto a deck lip
    const stepUpAllowance = 0.52;

    for (const d of this.decks) {
      if (x >= d.minX - 0.12 && x <= d.maxX + 0.12 && z >= d.minZ - 0.12 && z <= d.maxZ + 0.12) {
        if (d.height <= currentY + stepUpAllowance && d.height >= bestHeight) {
          bestHeight = d.height;
          bestNormal.set(0, 1, 0);
          isRamp = false;
          surfaceType = d.surfaceType;
        }
      }
    }

    for (const r of this.ramps) {
      if (x >= r.minX - 0.08 && x <= r.maxX + 0.08 && z >= r.minZ - 0.08 && z <= r.maxZ + 0.08) {
        const res = this.evalRamp(r, x, z);
        if (res.height <= currentY + 0.72 && res.height >= bestHeight - 0.04) {
          bestHeight = res.height;
          bestNormal.copy(res.normal);
          isRamp = true;
          surfaceType = r.surfaceType;
        }
      }
    }

    return {
      height: bestHeight,
      normal: bestNormal,
      isRamp,
      surfaceType,
    };
  }

  /**
   * Resolves horizontal collisions against perimeter walls, planters, and high deck side-faces.
   */
  public resolveBoundaries(pos: THREE.Vector3, vel: THREE.Vector3): boolean {
    let hitWall = false;
    const limit = PARK_HALF_SIZE - 0.65;

    if (pos.x < -limit) {
      pos.x = -limit;
      vel.x = Math.abs(vel.x) * 0.4;
      hitWall = true;
    } else if (pos.x > limit) {
      pos.x = limit;
      vel.x = -Math.abs(vel.x) * 0.4;
      hitWall = true;
    }

    if (pos.z < -limit) {
      pos.z = -limit;
      vel.z = Math.abs(vel.z) * 0.4;
      hitWall = true;
    } else if (pos.z > limit) {
      pos.z = limit;
      vel.z = -Math.abs(vel.z) * 0.4;
      hitWall = true;
    }

    // Solid planters & tall vertical deck faces
    for (const b of this.walls) {
      if (pos.y < b.topY - 0.12) {
        const margin = 0.42;
        if (
          pos.x > b.minX - margin &&
          pos.x < b.maxX + margin &&
          pos.z > b.minZ - margin &&
          pos.z < b.maxZ + margin
        ) {
          const dxMin = Math.abs(pos.x - (b.minX - margin));
          const dxMax = Math.abs(pos.x - (b.maxX + margin));
          const dzMin = Math.abs(pos.z - (b.minZ - margin));
          const dzMax = Math.abs(pos.z - (b.maxZ + margin));
          const m = Math.min(dxMin, dxMax, dzMin, dzMax);
          if (m === dxMin) {
            pos.x = b.minX - margin;
            vel.x = -Math.abs(vel.x) * 0.35;
          } else if (m === dxMax) {
            pos.x = b.maxX + margin;
            vel.x = Math.abs(vel.x) * 0.35;
          } else if (m === dzMin) {
            pos.z = b.minZ - margin;
            vel.z = -Math.abs(vel.z) * 0.35;
          } else {
            pos.z = b.maxZ + margin;
            vel.z = Math.abs(vel.z) * 0.35;
          }
          hitWall = true;
        }
      }
    }

    return hitWall;
  }

  /**
   * Finds the best nearby rail or coping ledge for magnetic grind snapping while descending or near rail height.
   */
  public findGrindCandidate(
    pos: THREE.Vector3,
    velY: number,
    ignoreRailId: string | null
  ): { rail: RailSegment; point: THREE.Vector3; t: number } | null {
    // Only snap when descending or near apex (prevents re-snapping immediately on jump-off!)
    if (velY > 2.2) return null;

    let bestDist = 0.92;
    let best: { rail: RailSegment; point: THREE.Vector3; t: number } | null = null;
    const temp = new THREE.Vector3();

    for (const rail of this.rails) {
      if (rail.id === ignoreRailId) continue;
      temp.subVectors(pos, rail.start);
      const proj = temp.dot(rail.dir);
      if (proj < -0.15 || proj > rail.length + 0.15) continue;

      const t = Math.max(0, Math.min(1, proj / rail.length));
      const closest = new THREE.Vector3().lerpVectors(rail.start, rail.end, t);

      const horizDist = Math.hypot(pos.x - closest.x, pos.z - closest.z);
      const vertDiff = pos.y - closest.y;

      // Generous magnetic grind window: within 0.72m horizontally and slightly above rail
      if (horizDist < 0.72 && vertDiff > -0.35 && vertDiff < 0.65) {
        const scoreDist = horizDist + Math.abs(vertDiff) * 0.5;
        if (scoreDist < bestDist) {
          bestDist = scoreDist;
          best = { rail, point: closest, t };
        }
      }
    }

    return best;
  }
}
