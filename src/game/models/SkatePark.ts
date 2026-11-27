import * as THREE from 'three';
import {
  createAwningTexture,
  createBillboardTexture,
  createBoostPadTexture,
  createBuildingFacadeTexture,
  createConcreteTexture,
  createMuralWallTexture,
  createRampConcreteTexture,
} from '../textures';
import type {
  BoostPad,
  BouncePad,
  FlowRing,
  RailSegment,
  SolidBox,
  SurfaceSample,
} from '../types';

interface RampDef {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  riseDir: '+z' | '-z' | '+x' | '-x';
  baseY: number;
  peakH: number;
  curvePower: number;
  surfaceType: 'concrete' | 'wood' | 'roof';
}

interface FlatDeckDef {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  surfaceType: 'concrete' | 'wood' | 'roof';
}

const CITY_HALF_SIZE = 50.0;

/**
 * SOLAR DISTRICT // 01 — Colorful, multi-level sunlit skateable pop-art city!
 * Intuitive color-coded affordances:
 * - Vibrant CYAN rails: Street & elevated Rooftop-to-Rooftop Skyline Grind Rails
 * - Electric CORAL chevron strips: Turbo Boost Pads
 * - Sunny YELLOW / STRIPED Shop Awnings: Super-Bounce Rooftop Launchers
 * - Floating GOLDEN-CYAN FLOW RINGS: Visual guides tracing the best stunt lines!
 */
export class SkatePark {
  public readonly group = new THREE.Group();
  public readonly rails: RailSegment[] = [];
  public readonly boostPads: BoostPad[] = [];
  public readonly bouncePads: BouncePad[] = [];
  public readonly flowRings: FlowRing[] = [];

  private readonly ramps: RampDef[] = [];
  private readonly decks: FlatDeckDef[] = [];
  private readonly walls: SolidBox[] = [];

  private readonly rampMat: THREE.MeshStandardMaterial;
  private readonly deckMat: THREE.MeshStandardMaterial;
  private readonly cyanRailMat: THREE.MeshStandardMaterial;
  private readonly coralRailMat: THREE.MeshStandardMaterial;
  private readonly yellowRailMat: THREE.MeshStandardMaterial;
  private readonly copingMat: THREE.MeshStandardMaterial;
  private readonly boostTex: THREE.CanvasTexture;

  constructor() {
    const concreteTex = createConcreteTexture();
    const rampTex = createRampConcreteTexture();
    const muralTex = createMuralWallTexture();
    this.boostTex = createBoostPadTexture();

    this.rampMat = new THREE.MeshStandardMaterial({
      map: rampTex,
      color: '#f2ece0',
      roughness: 0.72,
      metalness: 0.04,
    });
    this.deckMat = new THREE.MeshStandardMaterial({
      map: rampTex,
      color: '#dfe3ea',
      roughness: 0.68,
      metalness: 0.06,
    });
    this.cyanRailMat = new THREE.MeshStandardMaterial({
      color: '#00d2df',
      emissive: '#005b66',
      emissiveIntensity: 0.35,
      metalness: 0.55,
      roughness: 0.22,
    });
    this.coralRailMat = new THREE.MeshStandardMaterial({
      color: '#ff4d24',
      emissive: '#591200',
      emissiveIntensity: 0.3,
      metalness: 0.45,
      roughness: 0.26,
    });
    this.yellowRailMat = new THREE.MeshStandardMaterial({
      color: '#ffbe0b',
      emissive: '#5a4000',
      emissiveIntensity: 0.25,
      metalness: 0.45,
      roughness: 0.28,
    });
    this.copingMat = new THREE.MeshStandardMaterial({
      color: '#e6edf5',
      metalness: 0.85,
      roughness: 0.18,
    });

    this.buildBrightCoastalSkyDome();
    this.buildCityStreetsAndCrosswalks(concreteTex, muralTex);
    this.buildCenterScramblePlaza();
    this.buildPopArtBuildingsAndSkyway();
    this.buildCityBusAndKicker();
    this.buildSubwayStairPlaza();
    this.buildAvenueQuarterPipes();
    this.buildBoostPads();
    this.buildFlowRings();
    this.buildColorfulCityProps();
  }

  private buildBrightCoastalSkyDome(): void {
    const skyGeo = new THREE.SphereGeometry(280, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uZenith: { value: new THREE.Color('#1c7ed6') },
        uMidSky: { value: new THREE.Color('#5bc0eb') },
        uHorizon: { value: new THREE.Color('#ffcf99') },
        uSunDir: { value: new THREE.Vector3(-0.55, 0.42, -0.72).normalize() },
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
          vec3 col = mix(uHorizon, uMidSky, smoothstep(0.0, 0.26, h));
          col = mix(col, uZenith, smoothstep(0.24, 0.85, h));

          float sunDot = max(dot(dir, uSunDir), 0.0);
          col += vec3(1.0, 0.86, 0.62) * pow(sunDot, 16.0) * 0.42;
          col += vec3(1.0, 0.98, 0.9) * smoothstep(0.9965, 0.9992, sunDot) * 1.1;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.group.add(new THREE.Mesh(skyGeo, skyMat));
  }

  private buildCityStreetsAndCrosswalks(
    concreteTex: THREE.Texture,
    muralTex: THREE.Texture
  ): void {
    // Sunlit terrazzo city plaza ground
    const groundGeo = new THREE.PlaneGeometry(CITY_HALF_SIZE * 2 + 10, CITY_HALF_SIZE * 2 + 10);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      map: concreteTex,
      roughness: 0.82,
      metalness: 0.03,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    this.group.add(ground);

    // Sleek dark-slate asphalt avenues intersecting at the central scramble crossing!
    const roadMat = new THREE.MeshStandardMaterial({ color: '#313744', roughness: 0.88 });
    const nsRoad = new THREE.Mesh(new THREE.PlaneGeometry(16, CITY_HALF_SIZE * 2 - 4), roadMat);
    nsRoad.rotation.x = -Math.PI / 2;
    nsRoad.position.set(0, 0.006, 0);
    nsRoad.receiveShadow = true;
    this.group.add(nsRoad);

    const ewRoad = new THREE.Mesh(new THREE.PlaneGeometry(CITY_HALF_SIZE * 2 - 4, 16), roadMat);
    ewRoad.rotation.x = -Math.PI / 2;
    ewRoad.position.set(0, 0.007, 0);
    ewRoad.receiveShadow = true;
    this.group.add(ewRoad);

    // Vibrant painted turquoise bike lanes bordering both avenues!
    const bikeMat = new THREE.MeshStandardMaterial({ color: '#00b4c8', roughness: 0.82 });
    for (const offset of [-9.1, 9.1]) {
      const nsBike = new THREE.Mesh(new THREE.PlaneGeometry(1.8, CITY_HALF_SIZE * 2 - 12), bikeMat);
      nsBike.rotation.x = -Math.PI / 2;
      nsBike.position.set(offset, 0.009, 0);
      nsBike.receiveShadow = true;
      this.group.add(nsBike);

      const ewBike = new THREE.Mesh(new THREE.PlaneGeometry(CITY_HALF_SIZE * 2 - 12, 1.8), bikeMat);
      ewBike.rotation.x = -Math.PI / 2;
      ewBike.position.set(0, 0.01, offset);
      ewBike.receiveShadow = true;
      this.group.add(ewBike);
    }

    // Crisp Shibuya-style Zebra Crosswalks framing the center monument plaza
    const stripeMat = new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 0.8 });
    for (let i = -5; i <= 5; i++) {
      for (const z of [-12.2, 12.2]) {
        const s = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 3.2), stripeMat);
        s.rotation.x = -Math.PI / 2;
        s.position.set(i * 1.4, 0.014, z);
        s.receiveShadow = true;
        this.group.add(s);
      }
      for (const x of [-12.2, 12.2]) {
        const s = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.72), stripeMat);
        s.rotation.x = -Math.PI / 2;
        s.position.set(x, 0.014, i * 1.4);
        s.receiveShadow = true;
        this.group.add(s);
      }
    }

    // Vibrant yellow dashed center lane lines down avenues
    const dashMat = new THREE.MeshStandardMaterial({ color: '#ffbe0b', roughness: 0.78 });
    for (let d = 16; d <= 40; d += 5.5) {
      for (const sign of [-1, 1]) {
        const dNS = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 2.6), dashMat);
        dNS.rotation.x = -Math.PI / 2;
        dNS.position.set(0, 0.014, sign * d);
        this.group.add(dNS);

        const dEW = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.28), dashMat);
        dEW.rotation.x = -Math.PI / 2;
        dEW.position.set(sign * d, 0.014, 0);
        this.group.add(dEW);
      }
    }

    // Pop-art mural perimeter walls
    const wallH = 3.0;
    const wallT = 1.2;
    const span = CITY_HALF_SIZE * 2 + 2;
    const muralMat = new THREE.MeshStandardMaterial({ map: muralTex, roughness: 0.78 });
    const capMat = new THREE.MeshStandardMaterial({ color: '#ffbe0b', roughness: 0.65 });

    const wallSpecs: [number, number, number, number][] = [
      [0, -(CITY_HALF_SIZE + 0.6), span, wallT],
      [0, CITY_HALF_SIZE + 0.6, span, wallT],
      [-(CITY_HALF_SIZE + 0.6), 0, wallT, span],
      [CITY_HALF_SIZE + 0.6, 0, wallT, span],
    ];
    for (const [cx, cz, sx, sz] of wallSpecs) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(sx, wallH, sz), muralMat);
      wall.position.set(cx, wallH * 0.5, cz);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.group.add(wall);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.16, 0.18, sz + 0.16), capMat);
      cap.position.set(cx, wallH + 0.09, cz);
      this.group.add(cap);
    }
  }

  private buildCenterScramblePlaza(): void {
    const h = 1.35;

    // Colorful Center Monument Funbox Pyramid right in the Scramble Crossing
    this.addDeck({ minX: -4.0, maxX: 4.0, minZ: -4.0, maxZ: 4.0, height: h, surfaceType: 'concrete' });
    this.addRamp({ minX: -4.0, maxX: 4.0, minZ: -9.0, maxZ: -4.0, riseDir: '+z', baseY: 0, peakH: h, curvePower: 1.0, surfaceType: 'concrete' });
    this.addRamp({ minX: -4.0, maxX: 4.0, minZ: 4.0, maxZ: 9.0, riseDir: '-z', baseY: 0, peakH: h, curvePower: 1.0, surfaceType: 'concrete' });
    this.addRamp({ minX: -9.0, maxX: -4.0, minZ: -4.0, maxZ: 4.0, riseDir: '+x', baseY: 0, peakH: h, curvePower: 1.0, surfaceType: 'concrete' });
    this.addRamp({ minX: 4.0, maxX: 9.0, minZ: -4.0, maxZ: 4.0, riseDir: '-x', baseY: 0, peakH: h, curvePower: 1.0, surfaceType: 'concrete' });

    // Glowing coral & cyan rails crossing the center pyramid!
    this.addRail(new THREE.Vector3(0, h + 0.58, -3.7), new THREE.Vector3(0, h + 0.58, 3.7), 'rail', false, 'coral');
    this.addRail(new THREE.Vector3(3.8, 0.45, -8.8), new THREE.Vector3(3.8, h + 0.45, -4.0), 'rail', false, 'cyan');
    this.addRail(new THREE.Vector3(-3.8, h + 0.45, 4.0), new THREE.Vector3(-3.8, 0.45, 8.8), 'rail', false, 'cyan');

    // Iconic Shibuya-style Overhead Neon Archway straddling the South entrance to the crossing!
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0, 14.2);
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#1b2030', metalness: 0.5, roughness: 0.35 });
    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 8.2, 12), pillarMat);
      p.position.set(side * 9.8, 4.1, 0);
      p.castShadow = true;
      archGroup.add(p);

      const glowStrip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 6.8, 0.14), this.cyanRailMat);
      glowStrip.position.set(side * 9.48, 4.2, 0);
      archGroup.add(glowStrip);
    }

    const signTex = createBillboardTexture('SOLAR DISTRICT', 'SKATE // BOOST // FLY', '#161b2e', '#ff4d24');
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.35 });
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(11.6, 2.5, 0.42), signMat);
    signBoard.position.set(0, 7.6, 0);
    signBoard.castShadow = true;
    archGroup.add(signBoard);

    const beam = new THREE.Mesh(new THREE.BoxGeometry(20.4, 0.45, 0.45), this.coralRailMat);
    beam.position.set(0, 8.2, 0);
    archGroup.add(beam);
    this.group.add(archGroup);
  }

  /**
   * 4 Colorful Pop-Art City Buildings with Skateable Rooftops (y=4.2m),
   * Striped Bouncy Shop Awnings that rocket you onto the roofs,
   * and Elevated Cyan Skyline Grind Rails connecting the rooftops across the avenues!
   */
  private buildPopArtBuildingsAndSkyway(): void {
    const roofY = 4.2;

    const buildings = [
      {
        name: 'VINYL 88',
        cx: -24.5,
        cz: -23.5,
        sx: 14,
        sz: 13,
        wallHex: '#ff8a65',
        accentHex: '#00d2df',
        awningHex: '#ff4d24',
        awningSide: '+x' as const,
      },
      {
        name: 'SOLAR CAFE',
        cx: -24.5,
        cz: 23.5,
        sx: 14,
        sz: 13,
        wallHex: '#ffd166',
        accentHex: '#ff4d24',
        awningHex: '#00c8d7',
        awningSide: '+x' as const,
      },
      {
        name: 'PIXEL LAB',
        cx: 24.5,
        cz: -23.5,
        sx: 14,
        sz: 13,
        wallHex: '#4ecdc4',
        accentHex: '#ffbe0b',
        awningHex: '#ffbe0b',
        awningSide: '-x' as const,
      },
      {
        name: 'RAMEN 01',
        cx: 24.5,
        cz: 23.5,
        sx: 14,
        sz: 13,
        wallHex: '#ff6b9d',
        accentHex: '#00d2df',
        awningHex: '#ff4d24',
        awningSide: '-x' as const,
      },
    ];

    const roofMat = new THREE.MeshStandardMaterial({ color: '#ece6da', roughness: 0.78 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#1b2030', roughness: 0.5 });

    for (const b of buildings) {
      const minX = b.cx - b.sx * 0.5;
      const maxX = b.cx + b.sx * 0.5;
      const minZ = b.cz - b.sz * 0.5;
      const maxZ = b.cz + b.sz * 0.5;

      // Register skateable rooftop deck AND ground-level solid walls so you bounce off walls unless on the roof!
      this.decks.push({ minX, maxX, minZ, maxZ, height: roofY, surfaceType: 'roof' });
      this.walls.push({ minX, maxX, minZ, maxZ, topY: roofY - 0.1, bottomY: 0 });

      const facadeTex = createBuildingFacadeTexture(b.wallHex, b.accentHex, b.name);
      const facadeMat = new THREE.MeshStandardMaterial({ map: facadeTex, roughness: 0.68 });

      const body = new THREE.Mesh(
        new THREE.BoxGeometry(b.sx, roofY, b.sz),
        [facadeMat, facadeMat, roofMat, roofMat, facadeMat, facadeMat]
      );
      body.position.set(b.cx, roofY * 0.5, b.cz);
      body.castShadow = true;
      body.receiveShadow = true;
      this.group.add(body);

      // Rooftop safety parapet trim & glowing coping rail facing the street!
      const trim = new THREE.Mesh(new THREE.BoxGeometry(b.sx + 0.35, 0.22, b.sz + 0.35), trimMat);
      trim.position.set(b.cx, roofY - 0.08, b.cz);
      this.group.add(trim);

      const railX = b.awningSide === '+x' ? maxX : minX;
      this.addRail(
        new THREE.Vector3(railX, roofY + 0.06, minZ + 0.3),
        new THREE.Vector3(railX, roofY + 0.06, maxZ - 0.3),
        'ledge',
        true,
        'cyan'
      );

      // Rooftop decorative billboard on outer edge (never blocks skating across roof!)
      const billX = b.awningSide === '+x' ? minX + 0.4 : maxX - 0.4;
      const billTex = createBillboardTexture(b.name, 'ROOFTOP ZONE', '#181c2c', b.accentHex);
      const bill = new THREE.Mesh(
        new THREE.BoxGeometry(0.3, 2.2, 5.2),
        new THREE.MeshStandardMaterial({ map: billTex, roughness: 0.4 })
      );
      bill.position.set(billX, roofY + 1.4, b.cz);
      bill.castShadow = true;
      this.group.add(bill);

      // SUPER-BOUNCE STRIPED SHOP AWNING protruding toward the avenue!
      const awningX = b.awningSide === '+x' ? maxX + 1.85 : minX - 1.85;
      this.addBounceAwning(awningX, b.cz, 3.6, 6.2, 1.35, b.awningHex, 15.8);
    }

    // --- ELEVATED CYAN SKYLINE GRIND RAILS CONNECTING ROOFTOPS ACROSS THE STREETS! ---
    // 1. North Avenue Skyrail: VINYL 88 roof -> PIXEL LAB roof (right over the North avenue!)
    this.addRail(
      new THREE.Vector3(-17.5, roofY + 0.45, -21.0),
      new THREE.Vector3(17.5, roofY + 0.45, -21.0),
      'skyrail',
      false,
      'cyan'
    );
    // 2. West Skyline Rail: VINYL 88 roof -> SOLAR CAFE roof (over the West avenue!)
    this.addRail(
      new THREE.Vector3(-19.5, roofY + 0.45, -17.0),
      new THREE.Vector3(-19.5, roofY + 0.45, 17.0),
      'skyrail',
      false,
      'yellow'
    );
    // 3. East Skyline Rail: PIXEL LAB roof -> RAMEN 01 roof (over the East avenue!)
    this.addRail(
      new THREE.Vector3(19.5, roofY + 0.45, -17.0),
      new THREE.Vector3(19.5, roofY + 0.45, 17.0),
      'skyrail',
      false,
      'cyan'
    );

    // Direct sloped ramp up onto SOLAR CAFE roof from South-West so you can ALSO roll straight onto the skyway!
    this.addRamp({
      minX: -27.5,
      maxX: -21.5,
      minZ: 30.0,
      maxZ: 40.5,
      riseDir: '-z',
      baseY: 0,
      peakH: roofY,
      curvePower: 1.25,
      surfaceType: 'concrete',
    });
  }

  /**
   * Builds a colorful parked City Bus on the West street with a kicker ramp behind it
   * so players can launch over the bus OR grind the bus roof edge!
   */
  private buildCityBusAndKicker(): void {
    const bx = -13.5;
    const bz = -3.0;
    const bw = 2.8;
    const bh = 2.35;
    const bl = 7.6;

    // Skateable bus roof deck + solid body collision
    this.decks.push({
      minX: bx - bw * 0.5,
      maxX: bx + bw * 0.5,
      minZ: bz - bl * 0.5,
      maxZ: bz + bl * 0.5,
      height: bh,
      surfaceType: 'roof',
    });
    this.walls.push({
      minX: bx - bw * 0.5,
      maxX: bx + bw * 0.5,
      minZ: bz - bl * 0.5,
      maxZ: bz + bl * 0.5,
      topY: bh - 0.1,
      bottomY: 0,
    });

    const busGroup = new THREE.Group();
    busGroup.position.set(bx, 0, bz);

    const bodyLower = new THREE.Mesh(
      new THREE.BoxGeometry(bw, 1.15, bl),
      new THREE.MeshStandardMaterial({ color: '#00b4c8', roughness: 0.35, metalness: 0.15 })
    );
    bodyLower.position.y = 0.88;
    bodyLower.castShadow = true;
    bodyLower.receiveShadow = true;
    busGroup.add(bodyLower);

    const bodyUpper = new THREE.Mesh(
      new THREE.BoxGeometry(bw - 0.06, 0.9, bl - 0.08),
      new THREE.MeshStandardMaterial({ color: '#fff8ea', roughness: 0.35 })
    );
    bodyUpper.position.y = 1.9;
    bodyUpper.castShadow = true;
    busGroup.add(bodyUpper);

    // Tinted panoramic windows
    const glassMat = new THREE.MeshStandardMaterial({ color: '#1b263b', roughness: 0.12, metalness: 0.8 });
    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.02, 0.62, bl - 0.9), glassMat);
    sideGlass.position.y = 1.86;
    busGroup.add(sideGlass);

    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.35, 0.72, bl + 0.02), glassMat);
    frontGlass.position.y = 1.84;
    busGroup.add(frontGlass);

    // Warm yellow stripe + headlights
    const busStripe = new THREE.Mesh(
      new THREE.BoxGeometry(bw + 0.04, 0.18, bl + 0.04),
      this.yellowRailMat
    );
    busStripe.position.y = 1.32;
    busGroup.add(busStripe);

    // 4 rubber bus wheels
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#1a1c22', roughness: 0.9 });
    for (const sx of [-1, 1]) {
      for (const sz of [-2.3, 2.3]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.34, 14), wheelMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(sx * (bw * 0.48), 0.42, sz);
        busGroup.add(w);
      }
    }
    this.group.add(busGroup);

    // Bus roof grind rail!
    this.addRail(new THREE.Vector3(bx + bw * 0.45, bh + 0.06, bz - bl * 0.46), new THREE.Vector3(bx + bw * 0.45, bh + 0.06, bz + bl * 0.46), 'ledge', true, 'yellow');

    // Orange Launch Kicker directly aligned behind the bus to send huge Bus-Gap airs!
    this.addRamp({
      minX: bx - 1.8,
      maxX: bx + 1.8,
      minZ: bz + bl * 0.5 + 1.0,
      maxZ: bz + bl * 0.5 + 6.2,
      riseDir: '-z',
      baseY: 0,
      peakH: 1.85,
      curvePower: 1.4,
      surfaceType: 'concrete',
    });
  }

  private buildSubwayStairPlaza(): void {
    const topH = 1.8;

    // East Plaza Subway Entrance Deck + Roll-In + 7-Step Stair Set + Glowing Yellow & Cyan Down-Rails
    this.addRamp({
      minX: 11.2,
      maxX: 17.8,
      minZ: 2.0,
      maxZ: 8.5,
      riseDir: '-z',
      baseY: 0,
      peakH: topH,
      curvePower: 1.0,
      surfaceType: 'concrete',
    });
    this.addDeck({
      minX: 11.2,
      maxX: 17.8,
      minZ: -4.5,
      maxZ: 2.0,
      height: topH,
      surfaceType: 'concrete',
    });
    this.addRamp({
      minX: 11.2,
      maxX: 17.8,
      minZ: -10.5,
      maxZ: -4.5,
      riseDir: '+z',
      baseY: 0,
      peakH: topH,
      curvePower: 1.0,
      surfaceType: 'concrete',
    });

    // Crisp visual stair steps
    const steps = 7;
    const stepD = 6.0 / steps;
    const stepH = topH / steps;
    for (let i = 0; i < steps; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(6.62, 0.09, stepD * 0.94), this.deckMat);
      m.position.set(14.5, (i + 1) * stepH - 0.045, -10.5 + (i + 0.5) * stepD);
      m.receiveShadow = true;
      m.castShadow = true;
      this.group.add(m);
    }

    // Twin subway handrails
    this.addRail(new THREE.Vector3(11.6, topH + 0.62, -4.5), new THREE.Vector3(11.6, 0.62, -10.5), 'rail', false, 'yellow');
    this.addRail(new THREE.Vector3(17.4, topH + 0.62, -4.5), new THREE.Vector3(17.4, 0.62, -10.5), 'rail', false, 'cyan');
  }

  private buildAvenueQuarterPipes(): void {
    // Giant North Coastal Quarter-Pipe (rises toward -Z)
    this.addRamp({ minX: -14, maxX: 14, minZ: -45.0, maxZ: -37.0, riseDir: '-z', baseY: 0, peakH: 4.1, curvePower: 2.1, surfaceType: 'concrete' });
    this.addDeck({ minX: -14, maxX: 14, minZ: -49.5, maxZ: -45.0, height: 4.1, surfaceType: 'concrete' });
    this.addRail(new THREE.Vector3(-13.8, 4.16, -45.0), new THREE.Vector3(13.8, 4.16, -45.0), 'rail', true, 'coral');

    // Giant South Coastal Quarter-Pipe (rises toward +Z)
    this.addRamp({ minX: -14, maxX: 14, minZ: 37.0, maxZ: 45.0, riseDir: '+z', baseY: 0, peakH: 4.1, curvePower: 2.1, surfaceType: 'concrete' });
    this.addDeck({ minX: -14, maxX: 14, minZ: 45.0, maxZ: 49.5, height: 4.1, surfaceType: 'concrete' });
    this.addRail(new THREE.Vector3(-13.8, 4.16, 45.0), new THREE.Vector3(13.8, 4.16, 45.0), 'rail', true, 'cyan');

    // East & West Avenue Return Banks
    this.addRamp({ minX: -46.0, maxX: -39.5, minZ: -11, maxZ: 11, riseDir: '-x', baseY: 0, peakH: 3.1, curvePower: 1.65, surfaceType: 'concrete' });
    this.addDeck({ minX: -49.5, maxX: -46.0, minZ: -11, maxZ: 11, height: 3.1, surfaceType: 'concrete' });
    this.addRail(new THREE.Vector3(-46.0, 3.16, -10.8), new THREE.Vector3(-46.0, 3.16, 10.8), 'rail', true, 'yellow');

    this.addRamp({ minX: 39.5, maxX: 46.0, minZ: -11, maxZ: 11, riseDir: '+x', baseY: 0, peakH: 3.1, curvePower: 1.65, surfaceType: 'concrete' });
    this.addDeck({ minX: 46.0, maxX: 49.5, minZ: -11, maxZ: 11, height: 3.1, surfaceType: 'concrete' });
    this.addRail(new THREE.Vector3(46.0, 3.16, -10.8), new THREE.Vector3(46.0, 3.16, 10.8), 'rail', true, 'coral');
  }

  private buildBoostPads(): void {
    // Intuitively placed right in front of the player spawn, kickers, and big quarter-pipes!
    const pads: [number, number, number, number][] = [
      [0, 15.5, 0, -1], // Right ahead on drop-in -> rockets you into the Center Pyramid!
      [0, -15.5, 0, -1], // Launches into the giant North Quarter-Pipe!
      [0, 26.5, 0, 1], // Launches into the giant South Quarter-Pipe!
      [-13.5, 11.5, 0, -1], // Straight into the City Bus Kicker!
      [14.5, 13.5, 0, -1], // Straight up the East Subway Plaza & down-rails!
      [-24.5, 42.5, 0, -1], // Rockets straight up the SOLAR CAFE Rooftop Ramp!
    ];

    const mat = new THREE.MeshBasicMaterial({
      map: this.boostTex,
      transparent: false,
    });

    pads.forEach(([x, z, dx, dz], idx) => {
      const dir = new THREE.Vector3(dx, 0, dz).normalize();
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.2), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = Math.atan2(-dir.x, -dir.z);
      mesh.position.set(x, 0.024, z);
      this.group.add(mesh);

      this.boostPads.push({
        id: `boost_${idx}`,
        pos: new THREE.Vector3(x, 0, z),
        dir,
        halfW: 1.55,
        halfL: 2.7,
        cooldown: 0,
      });
    });
  }

  private addBounceAwning(
    cx: number,
    cz: number,
    sx: number,
    sz: number,
    height: number,
    stripeHex: string,
    launchVy: number
  ): void {
    const awningGroup = new THREE.Group();
    awningGroup.position.set(cx, height, cz);

    const tex = createAwningTexture(stripeHex);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 });
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.24, sz), mat);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    awningGroup.add(canopy);

    // Bright marigold spring coils underneath so players visually read "BOUNCY!"
    const springMat = new THREE.MeshStandardMaterial({ color: '#ffbe0b', metalness: 0.6, roughness: 0.25 });
    for (const dz of [-sz * 0.34, sz * 0.34]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, height, 8), springMat);
      post.position.set(0, -height * 0.5, dz);
      awningGroup.add(post);
    }

    this.group.add(awningGroup);

    this.bouncePads.push({
      id: `bounce_${this.bouncePads.length}`,
      pos: new THREE.Vector3(cx, height, cz),
      halfW: sx * 0.5 + 0.35,
      halfL: sz * 0.5 + 0.35,
      topY: height + 0.14,
      launchVy,
      mesh: awningGroup,
      squash: 0,
      cooldown: 0,
    });
  }

  /**
   * 16 Glowing Floating Flow Rings placed along exciting stunt lines to intuitively
   * draw players toward the rooftops, skyline rails, bus gap, and quarter-pipes!
   */
  private buildFlowRings(): void {
    const spots: [number, number, number][] = [
      // Center pyramid line
      [0, 3.1, 0],
      // City Bus jump arc!
      [-13.5, 4.4, -2.5],
      // North Quarter-Pipe huge air!
      [0, 6.4, -44.0],
      // South Quarter-Pipe huge air!
      [0, 6.4, 44.0],
      // North Skyline Rail (3 rings across the avenue high in the sky!)
      [-9.0, 5.8, -21.0],
      [0.0, 5.8, -21.0],
      [9.0, 5.8, -21.0],
      // West Skyline Rail (VINYL 88 -> SOLAR CAFE)
      [-19.5, 5.8, -7.0],
      [-19.5, 5.8, 7.0],
      // East Skyline Rail (PIXEL LAB -> RAMEN 01)
      [19.5, 5.8, -7.0],
      [19.5, 5.8, 7.0],
      // Rooftop bonus rings (rewards bouncing off shop awnings!)
      [-24.5, 5.6, -23.5],
      [-24.5, 5.6, 23.5],
      [24.5, 5.6, -23.5],
      [24.5, 5.6, 23.5],
      // East Subway stair rail drop!
      [14.5, 3.4, -7.5],
    ];

    const ringGeo = new THREE.TorusGeometry(0.95, 0.11, 10, 26);
    const coreGeo = new THREE.OctahedronGeometry(0.32, 0);
    const ringMat = new THREE.MeshStandardMaterial({
      color: '#ffbe0b',
      emissive: '#ff8800',
      emissiveIntensity: 0.75,
      metalness: 0.5,
      roughness: 0.2,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: '#00f0ff',
      emissive: '#00a8c2',
      emissiveIntensity: 0.85,
      metalness: 0.4,
      roughness: 0.15,
    });

    spots.forEach(([x, y, z], idx) => {
      const grp = new THREE.Group();
      grp.position.set(x, y, z);
      const torus = new THREE.Mesh(ringGeo, ringMat);
      const core = new THREE.Mesh(coreGeo, coreMat);
      grp.add(torus, core);
      this.group.add(grp);

      this.flowRings.push({
        id: `ring_${idx}`,
        pos: new THREE.Vector3(x, y, z),
        radius: 1.55,
        collected: false,
        mesh: grp,
        phase: idx * 0.65,
      });
    });
  }

  private buildColorfulCityProps(): void {
    // 1. Vibrant Street Vending Machines & Traffic Lights on Street Corners
    const vendingColors = ['#ff4d24', '#00b4c8', '#ffbe0b', '#ff5ea8'];
    const vendingSpots: [number, number][] = [
      [-12, -33],
      [12, -33],
      [-12, 33],
      [12, 33],
    ];
    vendingSpots.forEach(([vx, vz], idx) => {
      const vm = new THREE.Group();
      vm.position.set(vx, 0, vz);
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 2.0, 0.8),
        new THREE.MeshStandardMaterial({ color: vendingColors[idx % vendingColors.length], roughness: 0.35 })
      );
      box.position.y = 1.0;
      box.castShadow = true;
      vm.add(box);

      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(0.84, 1.05, 0.84),
        new THREE.MeshStandardMaterial({ color: '#fff7e0', emissive: '#ffd98a', emissiveIntensity: 0.5 })
      );
      glass.position.y = 1.28;
      vm.add(glass);
      this.group.add(vm);

      this.walls.push({ minX: vx - 0.65, maxX: vx + 0.65, minZ: vz - 0.5, maxZ: vz + 0.5, topY: 2.0, bottomY: 0 });
    });

    // 2. Stylized Lush Emerald Palm Trees around the Coastal Perimeter
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#9c785c', roughness: 0.88 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#1fb57a', roughness: 0.62 });
    const treeSpots: [number, number][] = [
      [-42, -42],
      [42, -42],
      [-42, 42],
      [42, 42],
      [-42, -20],
      [42, -20],
      [-42, 20],
      [42, 20],
      [-22, -44],
      [22, -44],
    ];
    for (const [tx, tz] of treeSpots) {
      const tree = new THREE.Group();
      tree.position.set(tx, 0, tz);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 7.6, 8), trunkMat);
      trunk.position.y = 3.8;
      trunk.castShadow = true;
      tree.add(trunk);

      const crown = new THREE.Group();
      crown.position.y = 7.5;
      for (let f = 0; f < 7; f++) {
        const a = (f / 7) * Math.PI * 2 + tx * 0.2;
        const frond = new THREE.Mesh(new THREE.ConeGeometry(0.55, 3.6, 4), leafMat);
        frond.scale.set(1, 1, 0.26);
        frond.position.set(Math.cos(a) * 1.5, -0.25, Math.sin(a) * 1.5);
        frond.rotation.z = -Math.PI * 0.62;
        frond.rotation.y = -a;
        frond.castShadow = true;
        crown.add(frond);
      }
      tree.add(crown);
      this.group.add(tree);
    }

    // 3. Colorful Pastel Distant City Skyline Towers (coral, cyan, warm cream, slate-indigo!)
    const towerPalette = ['#ff8566', '#4cc9d8', '#ffd275', '#5c6bc0', '#ff6e9c', '#f5ede0'];
    const towerCount = 32;
    for (let i = 0; i < towerCount; i++) {
      const a = (i / towerCount) * Math.PI * 2;
      const dist = 82 + (i % 3) * 20;
      const bw = 10 + ((i * 7) % 12);
      const bd = 10 + ((i * 5) % 10);
      const bh = 18 + ((i * 13) % 38);
      const b = new THREE.Mesh(
        new THREE.BoxGeometry(bw, bh, bd),
        new THREE.MeshStandardMaterial({
          color: towerPalette[i % towerPalette.length],
          roughness: 0.78,
        })
      );
      b.position.set(Math.cos(a) * dist, bh * 0.5 - 0.5, Math.sin(a) * dist);
      b.rotation.y = -a + 0.15;
      this.group.add(b);
    }
  }

  public updateProps(delta: number, time: number): void {
    const dt = Math.min(delta, 0.05);

    // Animate chevron boost pad scroll cleanly!
    this.boostTex.offset.y = -(time * 1.8) % 1.0;

    // Spin & float collectible Flow Rings
    for (const ring of this.flowRings) {
      if (ring.collected) {
        ring.mesh.visible = false;
        continue;
      }
      ring.mesh.visible = true;
      ring.mesh.position.y = ring.pos.y + Math.sin(time * 2.8 + ring.phase) * 0.24;
      ring.mesh.rotation.y = time * 1.9 + ring.phase;
    }

    // Springy squash-and-stretch recovery on bouncy awnings
    for (const bp of this.bouncePads) {
      bp.cooldown = Math.max(0, bp.cooldown - dt);
      if (bp.squash > 0.005) {
        bp.squash = Math.max(0, bp.squash - dt * 4.5);
        const bounce = Math.sin(bp.squash * Math.PI * 2.5) * bp.squash * 0.35;
        bp.mesh.scale.set(1 + bounce * 0.4, 1 - bounce, 1 + bounce * 0.4);
      } else {
        bp.mesh.scale.set(1, 1, 1);
      }
    }

    for (const pad of this.boostPads) {
      pad.cooldown = Math.max(0, pad.cooldown - dt);
    }
  }

  public resetFlowRings(): void {
    for (const r of this.flowRings) {
      r.collected = false;
      r.mesh.visible = true;
    }
  }

  private addRamp(def: RampDef): void {
    this.ramps.push(def);
    const width = def.maxX - def.minX;
    const depth = def.maxZ - def.minZ;
    const isZ = def.riseDir === '+z' || def.riseDir === '-z';
    const segs = def.curvePower > 1.05 ? 20 : 2;

    const shape = new THREE.Shape();
    const runLen = isZ ? depth : width;
    shape.moveTo(0, 0);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      shape.lineTo(t * runLen, Math.pow(t, def.curvePower) * def.peakH);
    }
    shape.lineTo(runLen, 0);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, { depth: isZ ? width : depth, bevelEnabled: false });
    if (def.riseDir === '+z') {
      geo.rotateY(-Math.PI / 2);
      geo.translate(def.maxX, def.baseY, def.minZ);
    } else if (def.riseDir === '-z') {
      geo.rotateY(Math.PI / 2);
      geo.translate(def.minX, def.baseY, def.maxZ);
    } else if (def.riseDir === '+x') {
      geo.translate(def.minX, def.baseY, def.minZ);
    } else {
      geo.rotateY(Math.PI);
      geo.translate(def.maxX, def.baseY, def.maxZ);
    }

    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, this.rampMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private addDeck(def: FlatDeckDef): void {
    this.decks.push(def);
    const sx = def.maxX - def.minX;
    const sz = def.maxZ - def.minZ;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, def.height, sz), this.deckMat);
    mesh.position.set((def.minX + def.maxX) * 0.5, def.height * 0.5, (def.minZ + def.maxZ) * 0.5);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private addRail(
    start: THREE.Vector3,
    end: THREE.Vector3,
    kind: 'rail' | 'ledge' | 'skyrail',
    isCoping = false,
    colorTheme: 'cyan' | 'coral' | 'yellow' | 'steel' = 'cyan'
  ): void {
    const dir = new THREE.Vector3().subVectors(end, start);
    const length = dir.length();
    dir.normalize();

    this.rails.push({
      id: `rail_${this.rails.length}`,
      start: start.clone(),
      end: end.clone(),
      radius: kind === 'skyrail' ? 0.085 : 0.055,
      kind,
      length,
      dir,
    });

    const radius = kind === 'skyrail' ? 0.075 : isCoping ? 0.055 : 0.048;
    const mat =
      colorTheme === 'cyan'
        ? this.cyanRailMat
        : colorTheme === 'coral'
          ? this.coralRailMat
          : colorTheme === 'yellow'
            ? this.yellowRailMat
            : this.copingMat;

    const bar = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 12), mat);
    bar.position.addVectors(start, end).multiplyScalar(0.5);
    bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    bar.castShadow = true;
    this.group.add(bar);

    if (!isCoping && kind !== 'skyrail') {
      const postMat = new THREE.MeshStandardMaterial({ color: '#1e222e', metalness: 0.7, roughness: 0.3 });
      for (const f of [0.08, 0.92]) {
        const p = new THREE.Vector3().lerpVectors(start, end, f);
        const groundY = this.sampleRawFloorHeight(p.x, p.z);
        const postH = Math.max(0.15, p.y - groundY);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, postH, 8), postMat);
        post.position.set(p.x, groundY + postH * 0.5, p.z);
        post.castShadow = true;
        this.group.add(post);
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
        h = Math.max(h, this.evalRamp(r, x, z).height);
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

  public sampleSurface(x: number, z: number, currentY: number): SurfaceSample {
    let bestHeight = 0;
    let bestNormal = new THREE.Vector3(0, 1, 0);
    let isRamp = false;
    let surfaceType: 'concrete' | 'wood' | 'metal' | 'roof' = 'concrete';

    for (const d of this.decks) {
      if (x >= d.minX - 0.16 && x <= d.maxX + 0.16 && z >= d.minZ - 0.16 && z <= d.maxZ + 0.16) {
        if (d.height <= currentY + 0.62 && d.height >= bestHeight) {
          bestHeight = d.height;
          bestNormal.set(0, 1, 0);
          isRamp = false;
          surfaceType = d.surfaceType;
        }
      }
    }

    for (const r of this.ramps) {
      if (x >= r.minX - 0.1 && x <= r.maxX + 0.1 && z >= r.minZ - 0.1 && z <= r.maxZ + 0.1) {
        const res = this.evalRamp(r, x, z);
        if (res.height <= currentY + 0.78 && res.height >= bestHeight - 0.04) {
          bestHeight = res.height;
          bestNormal.copy(res.normal);
          isRamp = true;
          surfaceType = r.surfaceType;
        }
      }
    }

    return { height: bestHeight, normal: bestNormal, isRamp, surfaceType };
  }

  public resolveBoundaries(pos: THREE.Vector3, vel: THREE.Vector3): boolean {
    let hitWall = false;
    const limit = CITY_HALF_SIZE - 0.7;

    if (pos.x < -limit) {
      pos.x = -limit;
      vel.x = Math.abs(vel.x) * 0.45;
      hitWall = true;
    } else if (pos.x > limit) {
      pos.x = limit;
      vel.x = -Math.abs(vel.x) * 0.45;
      hitWall = true;
    }
    if (pos.z < -limit) {
      pos.z = -limit;
      vel.z = Math.abs(vel.z) * 0.45;
      hitWall = true;
    } else if (pos.z > limit) {
      pos.z = limit;
      vel.z = -Math.abs(vel.z) * 0.45;
      hitWall = true;
    }

    for (const b of this.walls) {
      if (pos.y < b.topY - 0.18) {
        const margin = 0.44;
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
   * Extra-generous arcade magnetic rail snapping (especially for elevated skyline rails!).
   */
  public findGrindCandidate(
    pos: THREE.Vector3,
    velY: number,
    ignoreRailId: string | null
  ): { rail: RailSegment; point: THREE.Vector3; t: number } | null {
    if (velY > 3.2) return null;

    let bestDist = 1.35;
    let best: { rail: RailSegment; point: THREE.Vector3; t: number } | null = null;
    const temp = new THREE.Vector3();

    for (const rail of this.rails) {
      if (rail.id === ignoreRailId) continue;
      temp.subVectors(pos, rail.start);
      const proj = temp.dot(rail.dir);
      if (proj < -0.25 || proj > rail.length + 0.25) continue;

      const t = Math.max(0, Math.min(1, proj / rail.length));
      const closest = new THREE.Vector3().lerpVectors(rail.start, rail.end, t);
      const horizDist = Math.hypot(pos.x - closest.x, pos.z - closest.z);
      const vertDiff = pos.y - closest.y;

      const horizWindow = rail.kind === 'skyrail' ? 1.15 : 0.86;
      if (horizDist < horizWindow && vertDiff > -0.55 && vertDiff < 0.85) {
        const scoreDist = horizDist + Math.abs(vertDiff) * 0.45;
        if (scoreDist < bestDist) {
          bestDist = scoreDist;
          best = { rail, point: closest, t };
        }
      }
    }

    return best;
  }
}
