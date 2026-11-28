import * as THREE from 'three';
import {
  createAwningTexture,
  createBillboardTexture,
  createBoostPadTexture,
  createBuildingFacadeTextures,
  createCityRoadTextures,
  createContainerTexture,
  createTaxiSideTexture,
  createUrbanRampTexture,
} from '../textures';
import type {
  BoostPad,
  BouncePad,
  CheckpointGate,
  FlowRing,
  RailSegment,
  SolidBox,
  SurfaceSample,
} from '../types';

interface UrbanRampCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Height rises as Z decreases (moving downhill toward -Z) */
  startY: number;
  endY: number;
  surfaceType: 'metal' | 'concrete' | 'roof';
}

interface UrbanDeckCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  surfaceType: 'roof' | 'concrete' | 'metal';
}

export const COURSE_LENGTH = 580; // Start at z = 0, Finish at z = -580
const ROAD_HALF_W = 11.5; // 23m total avenue + sidewalks

/**
 * SOLAR HILLS DOWNHILL // 600m Racing-Style Urban Street Course!
 * - Continuous winding downhill city street descending from Hilltop (y=42m) to Harbor (y=0m)
 * - Every slope/jump/grind/bounce is a recognizable, color-coded street object:
 *   * ELECTRIC CORAL/ORANGE: Construction steel-plate ramps, delivery truck tailgates, tilted containers (LAUNCH!)
 *   * ELECTRIC CYAN: Curved roadside guardrails & elevated tram/overpass skyrails (GRIND!)
 *   * SUNNY MARIGOLD YELLOW: Bouncy striped shop awnings & yellow taxi roofs (BOING TO OVERPASS!)
 *   * CHEVRON BOOST LANES & CHECKPOINT ARCHES -> HARBOR FINISH GATE!
 */
export class SkatePark {
  public readonly group = new THREE.Group();
  public readonly rails: RailSegment[] = [];
  public readonly boostPads: BoostPad[] = [];
  public readonly bouncePads: BouncePad[] = [];
  public readonly flowRings: FlowRing[] = [];
  public readonly checkpoints: CheckpointGate[] = [];

  private readonly ramps: UrbanRampCollider[] = [];
  private readonly decks: UrbanDeckCollider[] = [];
  private readonly walls: SolidBox[] = [];

  private readonly urbanRampMat: THREE.MeshStandardMaterial;
  private readonly cyanRailMat: THREE.MeshStandardMaterial;
  private readonly yellowRailMat: THREE.MeshStandardMaterial;
  private readonly coralMat: THREE.MeshStandardMaterial;
  private readonly beaconMat: THREE.MeshStandardMaterial;
  private readonly boostTex: THREE.CanvasTexture;
  private readonly taxiSideTex: THREE.CanvasTexture;

  private skyDome!: THREE.Mesh;
  private skyMat!: THREE.ShaderMaterial;
  private oceanMat!: THREE.ShaderMaterial;
  private ferrisWheel!: THREE.Group;
  private readonly clouds: { mesh: THREE.Group; baseX: number; speed: number }[] = [];
  private readonly sailboats: { mesh: THREE.Group; baseY: number; phase: number }[] = [];

  constructor() {
    this.boostTex = createBoostPadTexture();
    this.taxiSideTex = createTaxiSideTexture();
    const roadTexSet = createCityRoadTextures();
    const rampTex = createUrbanRampTexture();

    this.urbanRampMat = new THREE.MeshStandardMaterial({
      map: rampTex,
      roughness: 0.36,
      metalness: 0.35,
    });
    // Bloom-ready HDR emissive rails so grind lines read vividly at 80 km/h!
    this.cyanRailMat = new THREE.MeshStandardMaterial({
      color: '#00ecff',
      emissive: '#00d8f0',
      emissiveIntensity: 1.22,
      metalness: 0.65,
      roughness: 0.18,
    });
    this.yellowRailMat = new THREE.MeshStandardMaterial({
      color: '#ffca28',
      emissive: '#ffaa00',
      emissiveIntensity: 1.08,
      metalness: 0.58,
      roughness: 0.2,
    });
    this.coralMat = new THREE.MeshStandardMaterial({
      color: '#ff4d24',
      emissive: '#ff3b10',
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.18,
    });
    this.beaconMat = new THREE.MeshStandardMaterial({
      color: '#ffd23f',
      emissive: '#ff9800',
      emissiveIntensity: 1.6,
      roughness: 0.2,
    });

    this.buildCoastalSkyDome();
    this.buildStylizedClouds();
    this.buildContinuousDownhillStreet(roadTexSet);
    this.buildHarborAndOcean();
    this.buildCoastalHillsAndSkyline();
    this.buildCityBuildingsAlongCourse();
    this.buildOverheadStreetBunting();
    this.buildUrbanCourseObjects();
    this.buildCheckpointAndFinishArches();
    this.buildRoadsideProps();
  }

  /**
   * Smooth winding S-curve centerline X coordinate of the city avenue at any Z.
   */
  public getRoadCenterX(z: number): number {
    const dist = Math.max(0, Math.min(COURSE_LENGTH + 40, -z));
    const startFade = Math.min(1, dist / 48);
    const finishFade =
      dist > COURSE_LENGTH - 55 ? Math.max(0, 1 - (dist - (COURSE_LENGTH - 55)) / 55) : 1;
    const amp = startFade * finishFade;
    return amp * (Math.sin(dist * 0.0155) * 18.0 + Math.sin(dist * 0.033) * 5.5);
  }

  /**
   * Smooth downhill city street elevation Y at any Z (42m hilltop -> 0m harbor).
   */
  public getRoadBaseY(z: number): number {
    if (z >= 0) return 42.0;
    const dist = -z;
    if (dist >= COURSE_LENGTH) return 0;
    const p = dist / COURSE_LENGTH;
    const baseDrop = (1 - p) * 42.0;
    const rollers = Math.sin(p * Math.PI * 8.0) * 1.35 * (1 - p * 0.5);
    return Math.max(0, baseDrop + rollers);
  }

  /**
   * Analytical surface normal of the downhill road at Z.
   */
  public getRoadNormal(z: number): THREE.Vector3 {
    const eps = 0.35;
    const yAhead = this.getRoadBaseY(z - eps);
    const yBehind = this.getRoadBaseY(z + eps);
    const dydz = (yBehind - yAhead) / (2 * eps);
    return new THREE.Vector3(0, 1, -dydz).normalize();
  }

  /**
   * Forward tangent direction along the curved downhill street (normalized in XZ).
   */
  public getRoadForwardXZ(z: number): THREE.Vector3 {
    const eps = 0.5;
    const dx = this.getRoadCenterX(z - eps) - this.getRoadCenterX(z + eps);
    const dz = -2 * eps;
    return new THREE.Vector3(dx, 0, dz).normalize();
  }

  private buildCoastalSkyDome(): void {
    const skyGeo = new THREE.SphereGeometry(520, 36, 24);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uZenith: { value: new THREE.Color('#1369c4') },
        uMidSky: { value: new THREE.Color('#56c3f2') },
        uHorizon: { value: new THREE.Color('#ffd09e') },
        uGlowColor: { value: new THREE.Color('#ff9d5c') },
        uSunDir: { value: new THREE.Vector3(-0.16, 0.36, -0.92).normalize() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uZenith;
        uniform vec3 uMidSky;
        uniform vec3 uHorizon;
        uniform vec3 uGlowColor;
        uniform vec3 uSunDir;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);

          vec3 col = mix(uHorizon, uMidSky, smoothstep(0.0, 0.24, h));
          col = mix(col, uZenith, smoothstep(0.22, 0.80, h));

          // Subtle warm coastal horizon band
          float horizonBand = exp(-abs(dir.y) * 9.5);
          col = mix(col, uGlowColor, horizonBand * 0.26);

          // High-altitude sunlit wispy cirrus bands
          if (dir.y > 0.04) {
            vec2 skyUV = dir.xz / (dir.y + 0.18) * 1.35 + vec2(uTime * 0.008, -uTime * 0.005);
            float n1 = noise(skyUV * 1.8);
            float n2 = noise(skyUV * 4.1 + vec2(2.3, 1.7));
            float wisp = smoothstep(0.56, 0.85, n1 * 0.65 + n2 * 0.35) * smoothstep(0.04, 0.22, dir.y) * (1.0 - smoothstep(0.55, 0.92, dir.y));
            vec3 wispCol = mix(vec3(1.0, 0.96, 0.90), vec3(1.0, 0.86, 0.72), pow(max(dot(dir, uSunDir), 0.0), 2.0));
            col = mix(col, wispCol, wisp * 0.34);
          }

          // Golden-hour Mie sun halo + crisp solar disc
          float sunDot = max(dot(dir, uSunDir), 0.0);
          col += vec3(1.0, 0.84, 0.56) * pow(sunDot, 12.0) * 0.38;
          col += vec3(1.0, 0.94, 0.78) * pow(sunDot, 110.0) * 0.45;
          col += vec3(1.45, 1.38, 1.15) * smoothstep(0.9974, 0.9993, sunDot);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const dome = new THREE.Mesh(skyGeo, this.skyMat);
    dome.position.set(0, 42, 0);
    this.skyDome = dome;
    this.group.add(dome);
  }

  /**
   * Sculpted stylized golden-lit coastal clouds floating high above Solar Hills & Bay!
   */
  private buildStylizedClouds(): void {
    const cloudMat = new THREE.MeshStandardMaterial({
      color: '#fff8ef',
      emissive: '#ffd2a8',
      emissiveIntensity: 0.22,
      roughness: 0.92,
      metalness: 0.0,
    });
    const puffGeo = new THREE.DodecahedronGeometry(1, 1);

    const configs = [
      { x: -65, y: 102, z: -90, s: 1.4 },
      { x: 75, y: 108, z: -140, s: 1.65 },
      { x: -85, y: 98, z: -230, s: 1.55 },
      { x: 68, y: 94, z: -290, s: 1.3 },
      { x: -42, y: 88, z: -380, s: 1.7 },
      { x: 95, y: 92, z: -430, s: 1.85 },
      { x: -95, y: 82, z: -520, s: 1.9 },
      { x: 35, y: 78, z: -610, s: 2.2 },
      { x: -120, y: 74, z: -720, s: 2.5 },
      { x: 115, y: 76, z: -740, s: 2.3 },
    ];

    configs.forEach((c, idx) => {
      const grp = new THREE.Group();
      const puffs = [
        [0, 0, 0, 7.2, 3.4, 5.2],
        [-5.2, -0.6, 0.8, 5.0, 2.6, 4.2],
        [5.4, -0.5, -0.5, 5.4, 2.8, 4.4],
        [1.5, 1.5, 0.4, 4.6, 2.5, 3.8],
        [-2.4, 1.1, -0.9, 4.2, 2.3, 3.6],
      ];
      for (const [px, py, pz, sx, sy, sz] of puffs) {
        const m = new THREE.Mesh(puffGeo, cloudMat);
        m.position.set(px, py, pz);
        m.scale.set(sx, sy, sz);
        grp.add(m);
      }
      grp.position.set(c.x, c.y, c.z);
      grp.scale.setScalar(c.s);
      this.group.add(grp);
      this.clouds.push({ mesh: grp, baseX: c.x, speed: 0.35 + (idx % 3) * 0.16 });
    });
  }

  public setSkyCenter(pos: THREE.Vector3): void {
    this.skyDome.position.set(pos.x, pos.y, pos.z);
  }

  /**
   * Generates a single continuous curved & downhill city road + sidewalk ribbon mesh
   * matching getRoadCenterX(z) and getRoadBaseY(z) to the exact millimeter!
   */
  private buildContinuousDownhillStreet(roadTexSet: {
    map: THREE.CanvasTexture;
    roughnessMap: THREE.CanvasTexture;
    bumpMap: THREE.CanvasTexture;
  }): void {
    const startZ = 14;
    const endZ = -(COURSE_LENGTH + 56);
    const totalLen = startZ - endZ;
    const slices = 280;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= slices; i++) {
      const f = i / slices;
      const z = THREE.MathUtils.lerp(startZ, endZ, f);
      const cx = this.getRoadCenterX(z);
      const y = this.getRoadBaseY(z);
      const v = (f * totalLen) / 16.0;

      positions.push(cx - ROAD_HALF_W, y, z);
      uvs.push(0, v);

      positions.push(cx + ROAD_HALF_W, y, z);
      uvs.push(1, v);

      if (i < slices) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    roadGeo.setIndex(indices);
    roadGeo.computeVertexNormals();

    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTexSet.map,
      roughnessMap: roadTexSet.roughnessMap,
      bumpMap: roadTexSet.bumpMap,
      bumpScale: 0.028,
      roughness: 0.94,
      metalness: 0.08,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    this.group.add(roadMesh);

    // Side terrain / sloped city foundation skirts under sidewalks
    const skirtMat = new THREE.MeshStandardMaterial({ color: '#cbc4b6', roughness: 0.88 });
    for (const side of [-1, 1]) {
      const sPos: number[] = [];
      const sIdx: number[] = [];
      for (let i = 0; i <= slices; i++) {
        const z = THREE.MathUtils.lerp(startZ, endZ, i / slices);
        const cx = this.getRoadCenterX(z);
        const y = this.getRoadBaseY(z);
        const innerX = cx + side * ROAD_HALF_W;
        const outerX = cx + side * (ROAD_HALF_W + 32);

        sPos.push(innerX, y - 0.05, z);
        sPos.push(outerX, y - 0.55, z);
        if (i < slices) {
          const a = i * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          if (side > 0) sIdx.push(a, b, c, b, d, c);
          else sIdx.push(a, c, b, b, c, d);
        }
      }
      const sGeo = new THREE.BufferGeometry();
      sGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
      sGeo.setIndex(sIdx);
      sGeo.computeVertexNormals();
      const sMesh = new THREE.Mesh(sGeo, skirtMat);
      sMesh.receiveShadow = true;
      this.group.add(sMesh);
    }

    // Crisp zebra crosswalks at scenic intersections down the avenue
    const stripeMat = new THREE.MeshStandardMaterial({
      color: '#fff9ee',
      roughness: 0.48,
      metalness: 0.04,
    });
    const crosswalkZs = [-58, -145, -245, -345, -460, -565];
    for (const cz of crosswalkZs) {
      const cx = this.getRoadCenterX(cz);
      const cy = this.getRoadBaseY(cz);
      const normal = this.getRoadNormal(cz);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      for (let i = -4; i <= 4; i++) {
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 3.1), stripeMat);
        strip.quaternion.copy(q);
        strip.rotateX(-Math.PI / 2);
        strip.position.set(cx + i * 1.65, cy + 0.032, cz);
        strip.receiveShadow = true;
        this.group.add(strip);
      }
    }
  }

  /**
   * Animated shimmering turquoise ocean shader, coastal pier, sailboats, lighthouse & Ferris wheel!
   */
  private buildHarborAndOcean(): void {
    const oceanGeo = new THREE.PlaneGeometry(1100, 620, 64, 48);
    oceanGeo.rotateX(-Math.PI / 2);

    this.oceanMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uShallow: { value: new THREE.Color('#14c9d4') },
        uDeep: { value: new THREE.Color('#0c6896') },
        uSunDir: { value: new THREE.Vector3(-0.28, 0.24, -0.93).normalize() },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          float wave = sin(p.x * 0.05 + uTime * 1.3) * 0.22 + cos(p.z * 0.07 - uTime * 1.6) * 0.18;
          p.y += wave;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uShallow;
        uniform vec3 uDeep;
        uniform vec3 uSunDir;
        varying vec3 vWorldPos;
        varying vec2 vUv;

        void main() {
          // Animated procedural wave normal for sparkling coastal water glints
          float w1 = sin(vWorldPos.x * 0.18 + uTime * 1.9) * cos(vWorldPos.z * 0.22 - uTime * 1.4);
          float w2 = sin(vWorldPos.x * 0.42 - uTime * 2.4 + vWorldPos.z * 0.31);
          vec3 n = normalize(vec3((w1 + w2 * 0.5) * 0.14, 1.0, (w1 - w2 * 0.4) * 0.14));

          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.0);

          float depthT = smoothstep(-600.0, -820.0, vWorldPos.z);
          vec3 waterCol = mix(uShallow, uDeep, depthT);
          waterCol = mix(waterCol, vec3(0.58, 0.88, 1.0), fresnel * 0.48);

          // Shimmering golden sun specular reflection path
          vec3 halfVec = normalize(uSunDir + viewDir);
          float spec = pow(max(dot(n, halfVec), 0.0), 64.0);
          waterCol += vec3(1.5, 1.25, 0.82) * spec * 1.15;

          // Subtle turquoise foam wave crests near the harbor pier edge
          float shoreDist = abs(vWorldPos.z + 636.0);
          float foam = smoothstep(7.5, 0.0, shoreDist) * (0.5 + 0.5 * sin(vWorldPos.x * 0.5 + uTime * 3.0));
          waterCol = mix(waterCol, vec3(0.98, 0.99, 1.0), foam * 0.55);

          gl_FragColor = vec4(waterCol, 1.0);
        }
      `,
    });

    const ocean = new THREE.Mesh(oceanGeo, this.oceanMat);
    ocean.position.set(0, -1.25, -(COURSE_LENGTH + 330));
    this.group.add(ocean);

    // Harbor pier retaining seawall, wooden boardwalk trim & finish plaza floor
    const pier = new THREE.Mesh(
      new THREE.BoxGeometry(66, 2.4, 62),
      new THREE.MeshStandardMaterial({ color: '#ece5d8', roughness: 0.76 })
    );
    pier.position.set(0, -1.2, -(COURSE_LENGTH + 29));
    pier.receiveShadow = true;
    this.group.add(pier);

    // Harbor wooden bollards & glowing promenade rail along the water's edge
    const bollardMat = new THREE.MeshStandardMaterial({ color: '#242a3a', metalness: 0.5, roughness: 0.35 });
    for (let bx = -28; bx <= 28; bx += 7) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.9, 10), bollardMat);
      b.position.set(bx, 0.45, -(COURSE_LENGTH + 58));
      b.castShadow = true;
      this.group.add(b);
    }

    // Iconic Coastal Ferris Wheel on the right pier overlooking Solar Bay!
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(46, 20, -(COURSE_LENGTH + 65));
    const wheelRimMat = new THREE.MeshStandardMaterial({
      color: '#fff8ec',
      emissive: '#00d8f0',
      emissiveIntensity: 0.85,
      roughness: 0.3,
      metalness: 0.4,
    });
    const outerRim = new THREE.Mesh(new THREE.TorusGeometry(18, 0.42, 10, 32), wheelRimMat);
    const innerRim = new THREE.Mesh(new THREE.TorusGeometry(13.5, 0.28, 8, 28), this.coralMat);
    wheelGroup.add(outerRim, innerRim);

    const spokeMat = new THREE.MeshStandardMaterial({ color: '#d8e2ec', metalness: 0.6, roughness: 0.3 });
    const cabinColors = ['#ff4d24', '#00d2df', '#ffbe0b', '#ff5ea8', '#38e89e'];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 36, 6), spokeMat);
      spoke.rotation.z = a;
      wheelGroup.add(spoke);

      const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(2.0, 2.2, 1.8),
        new THREE.MeshStandardMaterial({
          color: cabinColors[i % cabinColors.length],
          roughness: 0.35,
          metalness: 0.2,
        })
      );
      cabin.position.set(Math.cos(a) * 18, Math.sin(a) * 18, 0);
      wheelGroup.add(cabin);
    }
    this.ferrisWheel = wheelGroup;
    this.group.add(wheelGroup);

    // Ferris wheel A-frame legs
    const legMat = new THREE.MeshStandardMaterial({ color: '#242b3c', metalness: 0.55, roughness: 0.35 });
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.7, 23, 8), legMat);
      leg.position.set(46 + sx * 6.5, 9.5, -(COURSE_LENGTH + 65));
      leg.rotation.z = sx * 0.28;
      this.group.add(leg);
    }

    // Bobbing Coastal Sailboats on the sparkling bay
    const hullMat = new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 0.35 });
    const sailMat = new THREE.MeshStandardMaterial({ color: '#fff5e4', side: THREE.DoubleSide, roughness: 0.65 });
    const boatCoords = [
      { x: -38, z: -(COURSE_LENGTH + 115), s: 1.2 },
      { x: 18, z: -(COURSE_LENGTH + 150), s: 1.0 },
      { x: -75, z: -(COURSE_LENGTH + 195), s: 1.4 },
      { x: 88, z: -(COURSE_LENGTH + 175), s: 1.15 },
    ];
    boatCoords.forEach((bc, i) => {
      const boat = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 6.2), hullMat);
      hull.position.y = 0.2;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 6.5, 6), legMat);
      mast.position.y = 3.5;
      const sail = new THREE.Mesh(new THREE.ConeGeometry(2.4, 5.4, 3), sailMat);
      sail.scale.set(0.15, 1, 1);
      sail.position.set(0, 3.8, 0.8);
      boat.add(hull, mast, sail);
      boat.position.set(bc.x, -0.8, bc.z);
      boat.rotation.y = 0.5 + i * 0.9;
      boat.scale.setScalar(bc.s);
      this.group.add(boat);
      this.sailboats.push({ mesh: boat, baseY: -0.8, phase: i * 1.4 });
    });
  }

  /**
   * Distant lush coastal headlands & sunlit skyline blocks framing the valley and ocean horizon!
   */
  private buildCoastalHillsAndSkyline(): void {
    const hillMatA = new THREE.MeshStandardMaterial({ color: '#58b38c', roughness: 0.92 });
    const hillMatB = new THREE.MeshStandardMaterial({ color: '#479c84', roughness: 0.92 });
    const hillGeo = new THREE.ConeGeometry(1, 1, 7);

    // Scenic green/coastal headlands flanking the outer valley & bay
    const hillConfigs = [
      { x: -120, y: 12, z: -120, sx: 85, sy: 54, sz: 110, mat: hillMatA },
      { x: 125, y: 14, z: -180, sx: 92, sy: 60, sz: 120, mat: hillMatB },
      { x: -135, y: 8, z: -340, sx: 96, sy: 52, sz: 130, mat: hillMatB },
      { x: 130, y: 6, z: -410, sx: 88, sy: 48, sz: 125, mat: hillMatA },
      { x: -165, y: -2, z: -690, sx: 145, sy: 44, sz: 120, mat: hillMatB },
      { x: 185, y: -2, z: -720, sx: 160, sy: 52, sz: 130, mat: hillMatA },
    ];
    for (const h of hillConfigs) {
      const m = new THREE.Mesh(hillGeo, h.mat);
      m.position.set(h.x, h.y + h.sy * 0.35, h.z);
      m.scale.set(h.sx, h.sy, h.sz);
      m.rotation.y = h.x * 0.05;
      this.group.add(m);
    }

    // Background pastel city tower silhouettes peeking behind the front-row shops!
    const towerPalette = ['#ff9e80', '#80d8ff', '#ffe082', '#a7ffeb', '#cf9fff', '#ffab91'];
    const towerMats = towerPalette.map(
      (hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.78 })
    );
    for (let z = -40; z >= -(COURSE_LENGTH - 30); z -= 44) {
      const cx = this.getRoadCenterX(z);
      const y = this.getRoadBaseY(z);
      for (const side of [-1, 1]) {
        const tw = 16 + ((Math.abs(z) * 3) % 10);
        const th = 22 + ((Math.abs(z) * 7 + (side > 0 ? 9 : 0)) % 24);
        const td = 18;
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(tw, th, td),
          towerMats[Math.abs(z + (side > 0 ? 11 : 0)) % towerMats.length]
        );
        m.position.set(cx + side * (ROAD_HALF_W + 30 + (Math.abs(z) % 8)), y + th * 0.5 - 6, z - 8);
        this.group.add(m);
      }
    }
  }

  /**
   * Lines BOTH sides of the 600m winding downhill street with sculpted 3D pop-art buildings!
   * Includes PBR reflective glass, glowing neon signs, roof parapets, HVAC units, & 3D awnings.
   */
  private buildCityBuildingsAlongCourse(): void {
    const shopStyles = [
      { name: 'VINYL 88', wall: '#ff8566', accent: '#00d2df' },
      { name: 'SOLAR CAFE', wall: '#ffd166', accent: '#ff4d24' },
      { name: 'PIXEL LAB', wall: '#4ecdc4', accent: '#ffbe0b' },
      { name: 'RAMEN 01', wall: '#ff6b9d', accent: '#00d2df' },
      { name: 'KICK SHOP', wall: '#74c0fc', accent: '#ff4d24' },
      { name: 'METRO MART', wall: '#a9e34b', accent: '#181c2c' },
      { name: 'SURF CO.', wall: '#ffa94d', accent: '#00b4c8' },
      { name: 'ARCADE 99', wall: '#b197fc', accent: '#ffbe0b' },
    ];

    const facadeMats = shopStyles.map((s) => {
      const tSet = createBuildingFacadeTextures(s.wall, s.accent, s.name);
      return new THREE.MeshStandardMaterial({
        map: tSet.map,
        roughnessMap: tSet.roughnessMap,
        emissiveMap: tSet.emissiveMap,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0.72,
        roughness: 0.88,
        metalness: 0.16,
      });
    });

    const roofMat = new THREE.MeshStandardMaterial({ color: '#e8e0d2', roughness: 0.82 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#fff8ec', roughness: 0.65 });
    const hvacMat = new THREE.MeshStandardMaterial({ color: '#8f9aa8', metalness: 0.45, roughness: 0.52 });
    const solarPanelMat = new THREE.MeshStandardMaterial({ color: '#1b3b6f', metalness: 0.75, roughness: 0.18 });
    const bracketMat = new THREE.MeshStandardMaterial({ color: '#1b2030', metalness: 0.6, roughness: 0.35 });

    let idx = 0;
    for (let z = -8; z >= -(COURSE_LENGTH - 12); z -= 22) {
      const cx = this.getRoadCenterX(z);
      const y = this.getRoadBaseY(z);

      for (const side of [-1, 1]) {
        const bw = 12.2 + (idx % 3) * 2.2;
        const bh = 10.2 + ((idx * 5) % 10);
        const bd = 16.2;
        const style = shopStyles[idx % shopStyles.length];
        const mat = facadeMats[idx % facadeMats.length];

        const bx = cx + side * (ROAD_HALF_W + bw * 0.5 + 1.15);
        const by = y + bh * 0.5 - 2.0;

        const bldg = new THREE.Mesh(
          new THREE.BoxGeometry(bw, bh, bd),
          [mat, mat, roofMat, roofMat, mat, mat]
        );
        bldg.position.set(bx, by, z);
        bldg.castShadow = true;
        bldg.receiveShadow = true;
        this.group.add(bldg);

        // 3D Sculpted Roof Parapet Cornice Rim
        const roofY = by + bh * 0.5;
        const cornice = new THREE.Mesh(
          new THREE.BoxGeometry(bw + 0.45, 0.45, bd + 0.45),
          trimMat
        );
        cornice.position.set(bx, roofY + 0.12, z);
        cornice.castShadow = true;
        this.group.add(cornice);

        // Rooftop architectural clutter (HVAC units, angled solar panels, or antenna masts!)
        if (idx % 2 === 0) {
          const hvac = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.35, 2.2), hvacMat);
          hvac.position.set(bx - side * 1.6, roofY + 0.95, z - 2.4);
          hvac.castShadow = true;
          this.group.add(hvac);
        } else {
          const panel = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 5.2), solarPanelMat);
          panel.position.set(bx - side * 1.2, roofY + 0.85, z + 1.5);
          panel.rotation.z = side * 0.25;
          this.group.add(panel);
        }

        // 3D Projecting Storefront Canopy Awning overhang along street-facing wall!
        const streetFaceX = cx + side * (ROAD_HALF_W + 1.15);
        const awningMat = new THREE.MeshStandardMaterial({
          color: style.accent,
          roughness: 0.52,
        });
        const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.24, bd - 2.6), awningMat);
        canopy.position.set(streetFaceX - side * 0.65, y + 3.25, z);
        canopy.rotation.z = side * 0.22;
        canopy.castShadow = true;
        this.group.add(canopy);

        // Occasional upper neon projecting billboard blade!
        if (idx % 3 === 0) {
          const bTex = createBillboardTexture(style.name, 'SOLAR HILLS', '#141928', style.accent);
          const sign = new THREE.Mesh(
            new THREE.BoxGeometry(0.32, 1.85, 5.6),
            new THREE.MeshStandardMaterial({
              map: bTex,
              emissiveMap: bTex,
              emissive: new THREE.Color('#ffffff'),
              emissiveIntensity: 0.45,
              roughness: 0.35,
            })
          );
          sign.position.set(streetFaceX - side * 0.72, y + 6.45, z);
          this.group.add(sign);

          // Steel mounting bracket bar
          const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.16, 0.16), bracketMat);
          arm.position.set(streetFaceX - side * 0.2, y + 6.45, z);
          this.group.add(arm);
        }

        idx++;
      }
    }
  }

  /**
   * Festive colorful coastal street pennant bunting strung overhead between opposing buildings!
   */
  private buildOverheadStreetBunting(): void {
    const flagPalette = ['#ff4d24', '#00d2df', '#ffbe0b', '#ff5ea8', '#38e89e', '#fffaf0'];
    const flagMats = flagPalette.map(
      (hex) =>
        new THREE.MeshStandardMaterial({
          color: hex,
          roughness: 0.55,
          side: THREE.DoubleSide,
        })
    );
    const cableMat = new THREE.MeshBasicMaterial({ color: '#1b2030' });
    const flagGeo = new THREE.ConeGeometry(0.38, 0.85, 3);

    const buntingZs = [-36, -118, -225, -326, -425, -518];
    for (const bz of buntingZs) {
      const cx = this.getRoadCenterX(bz);
      const y = this.getRoadBaseY(bz);
      const span = ROAD_HALF_W * 2 + 1.8;

      // Subtle catenary cable arc
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const x = cx - span * 0.5 + t * span;
        const sag = Math.sin(t * Math.PI) * 1.45;
        pts.push(new THREE.Vector3(x, y + 9.2 - sag, bz));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tubeGeo = new THREE.TubeGeometry(curve, 16, 0.035, 5, false);
      this.group.add(new THREE.Mesh(tubeGeo, cableMat));

      // Colorful triangular flags hanging along the cable!
      for (let i = 1; i < 12; i++) {
        const pt = curve.getPoint(i / 12);
        const flag = new THREE.Mesh(flagGeo, flagMats[(i + Math.abs(bz)) % flagMats.length]);
        flag.position.set(pt.x, pt.y - 0.42, pt.z);
        flag.rotation.x = Math.PI;
        this.group.add(flag);
      }
    }
  }

  /**
   * Populates all 4 downhill city sectors with unmistakable color-coded URBAN OBJECTS:
   * - Orange Construction Steel-Plate Ramps & Flashing Cones
   * - Parked Delivery Trucks with Lowered Orange Hydraulic Tailgate Ramps
   * - Tilted Shipping Container Jumps
   * - Yellow Bouncy Striped Shop Awnings & Parked Bouncy City Taxis
   * - Elevated Pedestrian Overpasses & Cyan Skyway/Guardrail Grind Lines
   * - Animated Chevron Turbo Boost Lanes & 20 Floating Flow Rings
   */
  private buildUrbanCourseObjects(): void {
    // =========================================================================
    // SECTOR 1: UPTOWN SUNSET HILL (z: 0 -> -150)
    // =========================================================================
    this.addRoadBoostPad(-24, 0);

    this.addConstructionRamp(-48, 0.0, 4.4, 7.5, 1.9);
    this.addFlowRing(-55, 0.0, 3.6);

    this.addCurvedRoadRail(-68, -112, -8.2, 0.82, 'cyan');
    this.addFlowRing(-84, -8.2, 2.2);
    this.addFlowRing(-100, -8.2, 2.2);

    this.addDeliveryTruckRamp(-92, 4.4, '#00b4c8', 'EXPRESS 01');
    this.addFlowRing(-104, 4.4, 4.5);

    this.addBounceTaxi(-128, -3.5);
    this.addFlowRing(-135, -3.5, 5.2);

    this.addRoadBoostPad(-140, 3.2);

    // =========================================================================
    // SECTOR 2: MARKET BOULEVARD & OVERPASS (z: -150 -> -300)
    // =========================================================================
    this.addBounceAwningOnRoad(-176, -6.5, '#ffbe0b');
    this.addConstructionRamp(-182, 5.2, 4.2, 9.5, 3.4);
    this.addPedestrianOverpass(-202, 16.0, 4.0);
    this.addFlowRing(-202, -5.0, 5.5);
    this.addFlowRing(-202, 5.0, 5.5);

    this.addSkywayRail(-210, -252, 0.0, 4.2, 1.2, 'cyan');
    this.addFlowRing(-224, 0.0, 4.4);
    this.addFlowRing(-240, 0.0, 3.4);

    this.addRoadBoostPad(-218, -5.0);
    this.addDeliveryTruckRamp(-258, -4.6, '#ff6b9d', 'TOKYO CARGO');
    this.addFlowRing(-270, -4.6, 4.6);

    this.addCurvedRoadRail(-255, -296, 8.2, 0.85, 'yellow');
    this.addFlowRing(-276, 8.2, 2.2);

    // =========================================================================
    // SECTOR 3: EXPRESSWAY S-CURVES & CONTAINER DETOUR (z: -300 -> -455)
    // =========================================================================
    this.addRoadBoostPad(-312, 0.0);

    this.addContainerJump(-334, -2.5, '#00b4c8', 'SOLAR CARGO');
    this.addFlowRing(-348, -2.5, 4.8);

    this.addBounceTaxi(-356, 4.2);
    this.addSkywayRail(-365, -412, 4.2, 3.8, 3.6, 'cyan');
    this.addFlowRing(-380, 4.2, 5.2);
    this.addFlowRing(-398, 4.2, 5.0);

    this.addRoadBoostPad(-378, -4.5);
    this.addConstructionRamp(-402, -4.2, 4.6, 8.0, 2.2);
    this.addFlowRing(-410, -4.2, 4.0);

    this.addDeliveryTruckRamp(-430, 3.6, '#ffbe0b', 'SURF VAN');
    this.addFlowRing(-442, 3.6, 4.6);

    // =========================================================================
    // SECTOR 4: HARBORFRONT FINAL SPRINT (z: -455 -> -580 FINISH!)
    // =========================================================================
    this.addRoadBoostPad(-466, 0.0);
    this.addRoadBoostPad(-498, -4.2);
    this.addRoadBoostPad(-498, 4.2);

    this.addCurvedRoadRail(-480, -532, -6.5, 0.85, 'cyan');
    this.addCurvedRoadRail(-480, -532, 6.5, 0.85, 'yellow');
    this.addFlowRing(-506, -6.5, 2.3);
    this.addFlowRing(-506, 6.5, 2.3);

    this.addConstructionRamp(-548, 0.0, 6.2, 11.0, 3.2);
    this.addFlowRing(-564, 0.0, 5.4);
    this.addFlowRing(-578, 0.0, 4.6);
  }

  /**
   * 🟠 Construction Steel-Plate Launch Ramp with striped safety cones & pulsing amber beacons.
   */
  private addConstructionRamp(
    zStart: number,
    offsetX: number,
    width: number,
    length: number,
    peakHeight: number
  ): void {
    const zEnd = zStart - length;
    const cx = this.getRoadCenterX((zStart + zEnd) * 0.5) + offsetX;
    const yStart = this.getRoadBaseY(zStart);
    const yEnd = this.getRoadBaseY(zEnd) + peakHeight;

    this.ramps.push({
      minX: cx - width * 0.5,
      maxX: cx + width * 0.5,
      minZ: zEnd,
      maxZ: zStart,
      startY: yStart,
      endY: yEnd,
      surfaceType: 'metal',
    });

    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(length, yEnd - yStart);
    shape.lineTo(length, this.getRoadBaseY(zEnd) - yStart);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
    geo.rotateY(Math.PI / 2);
    geo.translate(cx - width * 0.5, yStart, zStart);
    geo.computeVertexNormals();

    const base = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color: '#262b38', roughness: 0.65, metalness: 0.42 })
    );
    base.castShadow = true;
    base.receiveShadow = true;
    this.group.add(base);

    const slopeLen = Math.hypot(length, yEnd - yStart);
    const slopePitch = Math.atan2(yEnd - yStart, length);
    const topPlate = new THREE.Mesh(new THREE.BoxGeometry(width + 0.1, 0.16, slopeLen), this.urbanRampMat);
    topPlate.position.set(cx, (yStart + yEnd) * 0.5 + 0.04, (zStart + zEnd) * 0.5);
    topPlate.rotation.x = slopePitch;
    topPlate.castShadow = true;
    topPlate.receiveShadow = true;
    this.group.add(topPlate);

    // Detailed safety cones with dark rubber base & white reflective collar + pulsing amber beacon!
    const coneMat = new THREE.MeshStandardMaterial({ color: '#ff4d24', roughness: 0.4 });
    const collarMat = new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 0.3 });
    const coneBaseMat = new THREE.MeshStandardMaterial({ color: '#181b24', roughness: 0.85 });

    for (const side of [-1, 1]) {
      const coneGrp = new THREE.Group();
      coneGrp.position.set(cx + side * (width * 0.5 + 0.48), yStart, zStart + 0.45);
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.5), coneBaseMat);
      pad.position.y = 0.035;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.72, 12), coneMat);
      cone.position.y = 0.4;
      cone.castShadow = true;
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.16, 12), collarMat);
      collar.position.y = 0.46;
      coneGrp.add(pad, cone, collar);
      this.group.add(coneGrp);

      // Glowing amber construction warning beacon at lip corners
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), this.beaconMat);
      beacon.position.set(cx + side * (width * 0.5 + 0.05), yEnd + 0.22, zEnd + 0.15);
      this.group.add(beacon);
    }
  }

  /**
   * 🟠 Parked Colorful Delivery Truck with lowered orange hydraulic tailgate ramp!
   */
  private addDeliveryTruckRamp(
    zTailStart: number,
    offsetX: number,
    bodyHex: string,
    label: string
  ): void {
    const truckW = 3.2;
    const rampLen = 5.4;
    const boxLen = 7.4;
    const roofH = 2.35;

    const zBoxStart = zTailStart - rampLen;
    const zBoxEnd = zBoxStart - boxLen;
    const cx = this.getRoadCenterX((zBoxStart + zBoxEnd) * 0.5) + offsetX;
    const yTail = this.getRoadBaseY(zTailStart);
    const yRoof = this.getRoadBaseY((zBoxStart + zBoxEnd) * 0.5) + roofH;

    this.ramps.push({
      minX: cx - truckW * 0.5 - 0.1,
      maxX: cx + truckW * 0.5 + 0.1,
      minZ: zBoxStart,
      maxZ: zTailStart,
      startY: yTail,
      endY: yRoof,
      surfaceType: 'metal',
    });

    const slopeLen = Math.hypot(rampLen, yRoof - yTail);
    const pitch = Math.atan2(yRoof - yTail, rampLen);
    const tailgate = new THREE.Mesh(new THREE.BoxGeometry(truckW, 0.16, slopeLen), this.urbanRampMat);
    tailgate.position.set(cx, (yTail + yRoof) * 0.5, (zTailStart + zBoxStart) * 0.5);
    tailgate.rotation.x = pitch;
    tailgate.castShadow = true;
    tailgate.receiveShadow = true;
    this.group.add(tailgate);

    // Hydraulic steel piston struts supporting the lowered ramp
    const chromeMat = new THREE.MeshStandardMaterial({ color: '#d8e0ec', metalness: 0.85, roughness: 0.18 });
    for (const sx of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.9, 8), chromeMat);
      strut.position.set(cx + sx * (truckW * 0.44), (yTail + yRoof) * 0.5 - 0.35, zBoxStart + 1.0);
      strut.rotation.x = -0.35;
      this.group.add(strut);
    }

    this.decks.push({
      minX: cx - truckW * 0.5,
      maxX: cx + truckW * 0.5,
      minZ: zBoxEnd,
      maxZ: zBoxStart,
      height: yRoof,
      surfaceType: 'roof',
    });

    const roadMidY = this.getRoadBaseY((zBoxStart + zBoxEnd) * 0.5);
    const cargoTex = createContainerTexture(bodyHex, label);
    const cargoMat = new THREE.MeshStandardMaterial({ map: cargoTex, roughness: 0.4, metalness: 0.15 });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#fff8ea', roughness: 0.46 });

    const cargoBox = new THREE.Mesh(
      new THREE.BoxGeometry(truckW, roofH - 0.45, boxLen),
      [cargoMat, cargoMat, roofMat, roofMat, cargoMat, cargoMat]
    );
    cargoBox.position.set(cx, roadMidY + (roofH - 0.45) * 0.5 + 0.45, (zBoxStart + zBoxEnd) * 0.5);
    cargoBox.castShadow = true;
    cargoBox.receiveShadow = true;
    this.group.add(cargoBox);

    // Red glowing rear brake taillights
    const tailLightMat = new THREE.MeshStandardMaterial({
      color: '#ff2a3c',
      emissive: '#ff1f30',
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    for (const sx of [-1, 1]) {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.12), tailLightMat);
      tl.position.set(cx + sx * 1.15, roadMidY + 0.85, zBoxStart + 0.04);
      this.group.add(tl);
    }

    // Truck cab at front (-Z) with glossy windshield, chrome grille, headlights, & wheels!
    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(truckW - 0.15, 1.9, 2.2),
      new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 0.28, metalness: 0.12 })
    );
    cab.position.set(cx, roadMidY + 1.35, zBoxEnd - 1.15);
    cab.castShadow = true;
    this.group.add(cab);

    const windshield = new THREE.Mesh(
      new THREE.BoxGeometry(truckW - 0.4, 0.78, 0.12),
      new THREE.MeshStandardMaterial({ color: '#172338', metalness: 0.9, roughness: 0.08 })
    );
    windshield.position.set(cx, roadMidY + 1.78, zBoxEnd - 2.26);
    this.group.add(windshield);

    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.42, 0.12), chromeMat);
    grille.position.set(cx, roadMidY + 0.95, zBoxEnd - 2.26);
    this.group.add(grille);

    const headlightMat = new THREE.MeshStandardMaterial({
      color: '#fff6d0',
      emissive: '#ffe082',
      emissiveIntensity: 1.6,
    });
    for (const sx of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.12), headlightMat);
      hl.position.set(cx + sx * 1.12, roadMidY + 0.95, zBoxEnd - 2.26);
      this.group.add(hl);
    }

    // Truck wheels with silver rims
    const tireMat = new THREE.MeshStandardMaterial({ color: '#171920', roughness: 0.88 });
    for (const sx of [-1, 1]) {
      for (const wz of [zBoxStart - 1.4, zBoxEnd - 1.1]) {
        const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.34, 14), tireMat);
        tire.rotation.z = Math.PI / 2;
        tire.position.set(cx + sx * (truckW * 0.48), roadMidY + 0.46, wz);
        this.group.add(tire);
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.36, 12), chromeMat);
        rim.rotation.z = Math.PI / 2;
        rim.position.set(cx + sx * (truckW * 0.48), roadMidY + 0.46, wz);
        this.group.add(rim);
      }
    }

    // Cyan grind edge along the truck roof!
    this.addRailSegment(
      new THREE.Vector3(cx - truckW * 0.46, yRoof + 0.08, zBoxStart - 0.2),
      new THREE.Vector3(cx - truckW * 0.46, yRoof + 0.08, zBoxEnd + 0.2),
      'ledge',
      'cyan'
    );
  }

  /**
   * 🟠 Tilted Corrugated Shipping Container Jump Bridge!
   */
  private addContainerJump(
    zStart: number,
    offsetX: number,
    hex: string,
    label: string
  ): void {
    const w = 4.2;
    const len = 10.5;
    const peak = 2.6;
    const zEnd = zStart - len;
    const cx = this.getRoadCenterX((zStart + zEnd) * 0.5) + offsetX;
    const yStart = this.getRoadBaseY(zStart);
    const yEnd = this.getRoadBaseY(zEnd) + peak;

    this.ramps.push({
      minX: cx - w * 0.5,
      maxX: cx + w * 0.5,
      minZ: zEnd,
      maxZ: zStart,
      startY: yStart,
      endY: yEnd,
      surfaceType: 'metal',
    });

    const tex = createContainerTexture(hex, label);
    const sideMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.25 });
    const slopeLen = Math.hypot(len, yEnd - yStart);
    const pitch = Math.atan2(yEnd - yStart, len);

    const box = new THREE.Mesh(
      new THREE.BoxGeometry(w, 2.2, slopeLen),
      [sideMat, sideMat, this.urbanRampMat, sideMat, sideMat, sideMat]
    );
    box.position.set(cx, (yStart + yEnd) * 0.5 - 1.05, (zStart + zEnd) * 0.5);
    box.rotation.x = pitch;
    box.castShadow = true;
    box.receiveShadow = true;
    this.group.add(box);
  }

  /**
   * 🟡 Bouncy Yellow City Taxi with checkered side stripe, glowing lights & soft-top "BOING!" roof!
   */
  private addBounceTaxi(z: number, offsetX: number): void {
    const cx = this.getRoadCenterX(z) + offsetX;
    const y = this.getRoadBaseY(z);

    const taxi = new THREE.Group();
    taxi.position.set(cx, y, z);

    const yellowMat = new THREE.MeshStandardMaterial({ color: '#ffbe0b', roughness: 0.24, metalness: 0.28 });
    const checkerSideMat = new THREE.MeshStandardMaterial({
      map: this.taxiSideTex,
      roughness: 0.26,
      metalness: 0.22,
    });
    const chromeMat = new THREE.MeshStandardMaterial({ color: '#dde5f0', metalness: 0.88, roughness: 0.16 });

    const lower = new THREE.Mesh(
      new THREE.BoxGeometry(2.34, 0.82, 4.85),
      [checkerSideMat, checkerSideMat, yellowMat, yellowMat, yellowMat, yellowMat]
    );
    lower.position.y = 0.66;
    lower.castShadow = true;
    taxi.add(lower);

    // Chrome front & rear bumpers
    for (const sz of [-2.44, 2.44]) {
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.18, 0.16), chromeMat);
      bumper.position.set(0, 0.44, sz);
      taxi.add(bumper);
    }

    // Glowing headlights (-Z) & red taillights (+Z)
    const hlMat = new THREE.MeshStandardMaterial({
      color: '#fff6d0',
      emissive: '#ffe082',
      emissiveIntensity: 1.5,
    });
    const tlMat = new THREE.MeshStandardMaterial({
      color: '#ff2b3c',
      emissive: '#ff1f30',
      emissiveIntensity: 1.5,
    });
    for (const sx of [-0.78, 0.78]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.2, 0.08), hlMat);
      hl.position.set(sx, 0.72, -2.44);
      taxi.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.08), tlMat);
      tl.position.set(sx, 0.72, 2.44);
      taxi.add(tl);
    }

    // Glossy IBL-reflective cabin glass
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(2.12, 0.72, 2.62),
      new THREE.MeshStandardMaterial({ color: '#172338', metalness: 0.88, roughness: 0.08 })
    );
    cabin.position.y = 1.36;
    cabin.castShadow = true;
    taxi.add(cabin);

    // Bright BOING striped bouncy roof pad!
    const bounceTop = new THREE.Mesh(
      new THREE.BoxGeometry(2.38, 0.22, 3.24),
      new THREE.MeshStandardMaterial({ map: createAwningTexture('#ffbe0b'), roughness: 0.38 })
    );
    bounceTop.position.y = 1.8;
    bounceTop.castShadow = true;
    taxi.add(bounceTop);

    // Wheels with metallic silver rims
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#16181f', roughness: 0.88 });
    for (const sx of [-1, 1]) {
      for (const sz of [-1.45, 1.45]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 14), wheelMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(sx * 1.14, 0.34, sz);
        taxi.add(w);
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.28, 12), chromeMat);
        rim.rotation.z = Math.PI / 2;
        rim.position.set(sx * 1.14, 0.34, sz);
        taxi.add(rim);
      }
    }

    this.group.add(taxi);

    this.bouncePads.push({
      id: `taxi_bounce_${this.bouncePads.length}`,
      pos: new THREE.Vector3(cx, y + 1.85, z),
      halfW: 1.55,
      halfL: 2.6,
      topY: y + 1.92,
      launchVy: 16.2,
      mesh: taxi,
      squash: 0,
      cooldown: 0,
    });
  }

  /**
   * 🟡 Bouncy Striped Cafe Awning right beside the sidewalk launching onto overpasses!
   */
  private addBounceAwningOnRoad(z: number, offsetX: number, stripeHex: string): void {
    const cx = this.getRoadCenterX(z) + offsetX;
    const y = this.getRoadBaseY(z);
    const h = 1.35;

    const grp = new THREE.Group();
    grp.position.set(cx, y + h, z);

    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.24, 6.2),
      new THREE.MeshStandardMaterial({ map: createAwningTexture(stripeHex), roughness: 0.42 })
    );
    canopy.castShadow = true;
    grp.add(canopy);

    // Warm under-glow strip
    const underGlow = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.06, 5.8), this.yellowRailMat);
    underGlow.position.y = -0.14;
    grp.add(underGlow);

    for (const dz of [-2.2, 2.2]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, h, 10), this.yellowRailMat);
      post.position.set(0, -h * 0.5, dz);
      grp.add(post);
    }

    this.group.add(grp);

    this.bouncePads.push({
      id: `awning_bounce_${this.bouncePads.length}`,
      pos: new THREE.Vector3(cx, y + h, z),
      halfW: 2.2,
      halfL: 3.4,
      topY: y + h + 0.15,
      launchVy: 16.5,
      mesh: grp,
      squash: 0,
      cooldown: 0,
    });
  }

  /**
   * Elevated Urban Pedestrian Overpass Bridge spanning across the avenue!
   */
  private addPedestrianOverpass(zCenter: number, lengthZ: number, clearanceY: number): void {
    const cx = this.getRoadCenterX(zCenter);
    const baseY = this.getRoadBaseY(zCenter);
    const deckY = baseY + clearanceY;
    const widthX = 18.0;

    this.decks.push({
      minX: cx - widthX * 0.5,
      maxX: cx + widthX * 0.5,
      minZ: zCenter - lengthZ * 0.5,
      maxZ: zCenter + lengthZ * 0.5,
      height: deckY,
      surfaceType: 'concrete',
    });

    const deckMesh = new THREE.Mesh(
      new THREE.BoxGeometry(widthX, 0.52, lengthZ),
      new THREE.MeshStandardMaterial({ color: '#f3eee2', roughness: 0.68 })
    );
    deckMesh.position.set(cx, deckY - 0.26, zCenter);
    deckMesh.castShadow = true;
    deckMesh.receiveShadow = true;
    this.group.add(deckMesh);

    // Glowing cyan architectural edge trim under bridge
    for (const sz of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(widthX - 0.6, 0.12, 0.16), this.cyanRailMat);
      strip.position.set(cx, deckY - 0.52, zCenter + sz * (lengthZ * 0.5 - 0.1));
      this.group.add(strip);
    }

    // Side structural pillars + translucent glass guard panels
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#1b2030', metalness: 0.55, roughness: 0.35 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#7ee8fa',
      transparent: true,
      opacity: 0.34,
      roughness: 0.08,
      metalness: 0.35,
    });
    for (const sx of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.92, clearanceY + 1.0, 1.5), pillarMat);
      p.position.set(cx + sx * (widthX * 0.5 - 0.5), baseY + clearanceY * 0.5 - 0.5, zCenter);
      p.castShadow = true;
      this.group.add(p);

      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.68, lengthZ - 0.8), glassMat);
      glass.position.set(cx + sx * (widthX * 0.5 - 0.4), deckY + 0.36, zCenter);
      this.group.add(glass);

      this.addRailSegment(
        new THREE.Vector3(cx + sx * (widthX * 0.5 - 0.4), deckY + 0.72, zCenter + lengthZ * 0.48),
        new THREE.Vector3(cx + sx * (widthX * 0.5 - 0.4), deckY + 0.72, zCenter - lengthZ * 0.48),
        'rail',
        'cyan'
      );
    }
  }

  /**
   * 🔵 Segmented Curved Roadside Guardrail hugging the sweeping downhill S-bends!
   */
  private addCurvedRoadRail(
    zStart: number,
    zEnd: number,
    offsetX: number,
    heightAboveRoad: number,
    color: 'cyan' | 'yellow'
  ): void {
    const segs = 6;
    const postMat = new THREE.MeshStandardMaterial({ color: '#1e222e', metalness: 0.68, roughness: 0.28 });
    for (let i = 0; i < segs; i++) {
      const z0 = THREE.MathUtils.lerp(zStart, zEnd, i / segs);
      const z1 = THREE.MathUtils.lerp(zStart, zEnd, (i + 1) / segs);
      const p0 = new THREE.Vector3(
        this.getRoadCenterX(z0) + offsetX,
        this.getRoadBaseY(z0) + heightAboveRoad,
        z0
      );
      const p1 = new THREE.Vector3(
        this.getRoadCenterX(z1) + offsetX,
        this.getRoadBaseY(z1) + heightAboveRoad,
        z1
      );
      this.addRailSegment(p0, p1, 'rail', color);

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.055, heightAboveRoad, 8), postMat);
      post.position.set(p0.x, this.getRoadBaseY(z0) + heightAboveRoad * 0.5, z0);
      post.castShadow = true;
      this.group.add(post);
    }
  }

  /**
   * 🔵 Elevated Tram / Monorail Power Rail cutting straight through the sky!
   */
  private addSkywayRail(
    zStart: number,
    zEnd: number,
    offsetX: number,
    startHeight: number,
    endHeight: number,
    color: 'cyan' | 'yellow'
  ): void {
    const segs = 4;
    for (let i = 0; i < segs; i++) {
      const f0 = i / segs;
      const f1 = (i + 1) / segs;
      const z0 = THREE.MathUtils.lerp(zStart, zEnd, f0);
      const z1 = THREE.MathUtils.lerp(zStart, zEnd, f1);
      const h0 = THREE.MathUtils.lerp(startHeight, endHeight, f0);
      const h1 = THREE.MathUtils.lerp(startHeight, endHeight, f1);
      const p0 = new THREE.Vector3(
        this.getRoadCenterX(z0) + offsetX,
        this.getRoadBaseY(z0) + h0,
        z0
      );
      const p1 = new THREE.Vector3(
        this.getRoadCenterX(z1) + offsetX,
        this.getRoadBaseY(z1) + h1,
        z1
      );
      this.addRailSegment(p0, p1, 'skyrail', color);
    }
  }

  private addRailSegment(
    start: THREE.Vector3,
    end: THREE.Vector3,
    kind: 'rail' | 'ledge' | 'skyrail',
    color: 'cyan' | 'yellow'
  ): void {
    const dir = new THREE.Vector3().subVectors(end, start);
    const length = dir.length();
    dir.normalize();

    this.rails.push({
      id: `rail_${this.rails.length}`,
      start: start.clone(),
      end: end.clone(),
      radius: kind === 'skyrail' ? 0.095 : 0.065,
      kind,
      length,
      dir,
    });

    const radius = kind === 'skyrail' ? 0.088 : 0.058;
    const mat = color === 'cyan' ? this.cyanRailMat : this.yellowRailMat;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length + 0.04, 12), mat);
    bar.position.addVectors(start, end).multiplyScalar(0.5);
    bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    bar.castShadow = true;
    this.group.add(bar);
  }

  /**
   * ⚡ Animated Luminous Chevron Turbo Boost Strip flush with the downhill road slope!
   */
  private addRoadBoostPad(z: number, offsetX: number): void {
    const cx = this.getRoadCenterX(z) + offsetX;
    const y = this.getRoadBaseY(z);
    const normal = this.getRoadNormal(z);
    const fwd = this.getRoadForwardXZ(z);

    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.1, 6.4),
      new THREE.MeshStandardMaterial({
        map: this.boostTex,
        emissiveMap: this.boostTex,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 1.25,
        roughness: 0.25,
      })
    );
    const qAlign = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    const qYaw = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      Math.atan2(-fwd.x, -fwd.z)
    );
    mesh.quaternion.multiplyQuaternions(qAlign, qYaw);
    mesh.rotateX(-Math.PI / 2);
    mesh.position.set(cx, y + 0.045, z);
    this.group.add(mesh);

    this.boostPads.push({
      id: `boost_${this.boostPads.length}`,
      pos: new THREE.Vector3(cx, y, z),
      dir: fwd,
      halfW: 1.85,
      halfL: 3.3,
      cooldown: 0,
    });
  }

  private addFlowRing(z: number, offsetX: number, heightAboveRoad: number): void {
    const cx = this.getRoadCenterX(z) + offsetX;
    const y = this.getRoadBaseY(z) + heightAboveRoad;

    const grp = new THREE.Group();
    grp.position.set(cx, y, z);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.96, 0.11, 12, 28),
      new THREE.MeshStandardMaterial({
        color: '#ffd038',
        emissive: '#ff9500',
        emissiveIntensity: 1.35,
        metalness: 0.65,
        roughness: 0.15,
      })
    );
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      new THREE.MeshStandardMaterial({
        color: '#00f6ff',
        emissive: '#00d8f0',
        emissiveIntensity: 1.6,
        metalness: 0.3,
        roughness: 0.1,
      })
    );
    grp.add(ring, core);
    this.group.add(grp);

    this.flowRings.push({
      id: `ring_${this.flowRings.length}`,
      pos: new THREE.Vector3(cx, y, z),
      radius: 1.65,
      collected: false,
      mesh: grp,
      phase: this.flowRings.length * 0.55,
    });
  }

  /**
   * Builds Truss-Framed Start Gate, 3 Neon Sector Checkpoint Arches, and Checkered Harbor Finish Arch!
   */
  private buildCheckpointAndFinishArches(): void {
    const gates: {
      z: number;
      title: string;
      sub: string;
      accent: string;
      checkered?: boolean;
      isCheckpoint?: boolean;
    }[] = [
      { z: -12, title: 'SOLAR HILLS GP', sub: 'DOWNHILL CITY RACE', accent: '#ff4d24' },
      { z: -150, title: 'SECTOR 02', sub: 'MARKET BOULEVARD', accent: '#00d2df', isCheckpoint: true },
      { z: -300, title: 'SECTOR 03', sub: 'EXPRESSWAY S-CURVES', accent: '#ffbe0b', isCheckpoint: true },
      { z: -455, title: 'FINAL SPRINT', sub: 'HARBORFRONT BAY', accent: '#ff5ea8', isCheckpoint: true },
      { z: -COURSE_LENGTH, title: 'FINISH!', sub: 'SOLAR BAY HARBOR', accent: '#ff4d24', checkered: true },
    ];

    const pillarMat = new THREE.MeshStandardMaterial({ color: '#181c28', metalness: 0.65, roughness: 0.28 });
    const flagMatA = new THREE.MeshStandardMaterial({ color: '#ff4d24', side: THREE.DoubleSide });
    const flagMatB = new THREE.MeshStandardMaterial({ color: '#00d2df', side: THREE.DoubleSide });

    gates.forEach((g) => {
      const cx = this.getRoadCenterX(g.z);
      const y = this.getRoadBaseY(g.z);
      const arch = new THREE.Group();
      arch.position.set(cx, y, g.z);

      for (const side of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 8.8, 12), pillarMat);
        p.position.set(side * 10.6, 4.4, 0);
        p.castShadow = true;
        arch.add(p);

        // Secondary truss support leg
        const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 8.6, 8), pillarMat);
        p2.position.set(side * 11.35, 4.3, 0);
        arch.add(p2);

        // HDR Neon Pillar Accent Tube (catches UnrealBloom!)
        const glow = new THREE.Mesh(
          new THREE.BoxGeometry(0.2, 7.6, 0.2),
          g.checkered ? this.yellowRailMat : this.cyanRailMat
        );
        glow.position.set(side * 10.16, 4.4, 0);
        arch.add(glow);
      }

      // Crisp 4:1 Aspect Banner (12.8 x 2.8) with subtle luminous emissiveMap
      const tex = createBillboardTexture(g.title, g.sub, '#141928', g.accent, g.checkered);
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(12.8, 2.75, 0.46),
        new THREE.MeshStandardMaterial({
          map: tex,
          emissiveMap: tex,
          emissive: new THREE.Color('#ffffff'),
          emissiveIntensity: 0.35,
          roughness: 0.32,
          metalness: 0.15,
        })
      );
      board.position.set(0, 7.75, 0);
      board.castShadow = true;
      arch.add(board);

      // Top crossbar + celebratory rooftop race flags!
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(23.2, 0.36, 0.44), this.coralMat);
      topBar.position.set(0, 9.42, 0);
      arch.add(topBar);

      for (let f = -4; f <= 4; f++) {
        if (Math.abs(f) < 2) continue;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.35, 6), pillarMat);
        pole.position.set(f * 2.2, 10.15, 0);
        arch.add(pole);
        const flag = new THREE.Mesh(
          new THREE.PlaneGeometry(0.95, 0.52),
          f % 2 === 0 ? flagMatA : flagMatB
        );
        flag.position.set(f * 2.2 + 0.48, 10.52, 0);
        arch.add(flag);
      }

      this.group.add(arch);

      if (g.isCheckpoint) {
        this.checkpoints.push({
          index: this.checkpoints.length + 1,
          z: g.z,
          label: `${g.title} · ${g.sub}`,
          passed: false,
        });
      }
    });
  }

  /**
   * Graceful Curved Palm Trees, Gooseneck Urban Streetlamps & Sidewalk Planters!
   */
  private buildRoadsideProps(): void {
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#9a7456', roughness: 0.88 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#1ec07c', roughness: 0.56 });
    const leafDarkMat = new THREE.MeshStandardMaterial({ color: '#139660', roughness: 0.62 });
    const coconutMat = new THREE.MeshStandardMaterial({ color: '#5c3c24', roughness: 0.85 });
    const planterMat = new THREE.MeshStandardMaterial({ color: '#ece5d6', roughness: 0.78 });
    const poleMat = new THREE.MeshStandardMaterial({ color: '#222836', metalness: 0.72, roughness: 0.28 });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#fff8e2',
      emissive: '#ffd580',
      emissiveIntensity: 1.85,
    });

    for (let z = -18; z >= -(COURSE_LENGTH + 20); z -= 26) {
      const cx = this.getRoadCenterX(z);
      const y = this.getRoadBaseY(z);

      for (const side of [-1, 1]) {
        const px = cx + side * (ROAD_HALF_W - 0.88);
        if ((Math.abs(z) / 26) % 2 === 0) {
          // Graceful curved segmented Palm Tree inside a crisp concrete sidewalk planter!
          const tree = new THREE.Group();
          tree.position.set(px, y, z);

          const planter = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.36, 1.15), planterMat);
          planter.position.y = 0.18;
          planter.receiveShadow = true;
          tree.add(planter);

          // 4 gently leaning trunk segments arching slightly toward the avenue
          let curX = 0;
          let curY = 0.3;
          const segH = 1.75;
          for (let s = 0; s < 4; s++) {
            const lean = -side * (0.04 + s * 0.032);
            const rTop = 0.23 - s * 0.025;
            const rBot = 0.26 - s * 0.025;
            const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, segH, 8), trunkMat);
            seg.position.set(curX + Math.sin(lean) * segH * 0.5, curY + segH * 0.5, 0);
            seg.rotation.z = -lean;
            seg.castShadow = true;
            tree.add(seg);
            curX += Math.sin(lean) * segH;
            curY += Math.cos(lean) * segH;
          }

          const crown = new THREE.Group();
          crown.position.set(curX, curY, 0);

          // Coconuts tucked under the crown
          for (let c = 0; c < 3; c++) {
            const ca = (c / 3) * Math.PI * 2;
            const nut = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), coconutMat);
            nut.position.set(Math.cos(ca) * 0.24, -0.22, Math.sin(ca) * 0.24);
            crown.add(nut);
          }

          // 8 lush multi-tiered arching palm fronds
          for (let f = 0; f < 8; f++) {
            const a = (f / 8) * Math.PI * 2 + z * 0.3;
            const upper = f % 2 === 0;
            const frond = new THREE.Mesh(
              new THREE.ConeGeometry(0.52, upper ? 3.2 : 3.5, 4),
              upper ? leafMat : leafDarkMat
            );
            frond.scale.set(1, 1, 0.24);
            frond.position.set(Math.cos(a) * 1.38, upper ? 0.1 : -0.28, Math.sin(a) * 1.38);
            frond.rotation.z = upper ? -Math.PI * 0.55 : -Math.PI * 0.68;
            frond.rotation.y = -a;
            frond.castShadow = true;
            crown.add(frond);
          }
          tree.add(crown);
          this.group.add(tree);
        } else {
          // Modern Gooseneck Urban Streetlamp with HDR glowing glass diffuser!
          const lamp = new THREE.Group();
          lamp.position.set(px, y, z);
          const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.5, 8), poleMat);
          plinth.position.y = 0.25;
          lamp.add(plinth);
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 7.6, 8), poleMat);
          pole.position.y = 3.9;
          pole.castShadow = true;
          lamp.add(pole);
          const arm = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.12), poleMat);
          arm.position.set(-side * 1.05, 7.68, 0);
          arm.rotation.z = side * 0.08;
          lamp.add(arm);
          const housing = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.14, 0.36), poleMat);
          housing.position.set(-side * 1.98, 7.76, 0);
          lamp.add(housing);
          const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.1, 0.28), bulbMat);
          bulb.position.set(-side * 1.98, 7.65, 0);
          lamp.add(bulb);
          this.group.add(lamp);
        }
      }
    }
  }

  public updateProps(delta: number, time: number): void {
    const dt = Math.min(delta, 0.05);
    this.boostTex.offset.y = -(time * 2.3) % 1.0;

    // Animate sky clouds, shimmering ocean waves, harbor Ferris wheel, sailboats & beacons
    this.skyMat.uniforms.uTime.value = time;
    this.oceanMat.uniforms.uTime.value = time;
    this.beaconMat.emissiveIntensity = 1.1 + Math.sin(time * 7.5) * 0.75;

    if (this.ferrisWheel) {
      this.ferrisWheel.rotation.z = time * 0.14;
    }
    for (const c of this.clouds) {
      c.mesh.position.x = c.baseX + Math.sin(time * 0.06 * c.speed) * 14.0;
    }
    for (const b of this.sailboats) {
      b.mesh.position.y = b.baseY + Math.sin(time * 1.6 + b.phase) * 0.18;
      b.mesh.rotation.z = Math.sin(time * 1.2 + b.phase) * 0.055;
    }

    for (const ring of this.flowRings) {
      if (ring.collected) {
        ring.mesh.visible = false;
        continue;
      }
      ring.mesh.visible = true;
      ring.mesh.position.y = ring.pos.y + Math.sin(time * 2.8 + ring.phase) * 0.22;
      ring.mesh.rotation.y = time * 2.0 + ring.phase;
    }

    for (const bp of this.bouncePads) {
      bp.cooldown = Math.max(0, bp.cooldown - dt);
      if (bp.squash > 0.005) {
        bp.squash = Math.max(0, bp.squash - dt * 4.5);
        const bounce = Math.sin(bp.squash * Math.PI * 2.5) * bp.squash * 0.35;
        bp.mesh.scale.set(1 + bounce * 0.35, 1 - bounce, 1 + bounce * 0.35);
      } else {
        bp.mesh.scale.set(1, 1, 1);
      }
    }

    for (const pad of this.boostPads) {
      pad.cooldown = Math.max(0, pad.cooldown - dt);
    }
  }

  public resetCourseItems(): void {
    for (const r of this.flowRings) {
      r.collected = false;
      r.mesh.visible = true;
    }
    for (const cp of this.checkpoints) {
      cp.passed = false;
    }
  }

  /**
   * Evaluates exact downhill street surface + any urban ramps/truck roofs/overpasses at (x, z).
   */
  public sampleSurface(x: number, z: number, currentY: number): SurfaceSample {
    let bestHeight = this.getRoadBaseY(z);
    let bestNormal = this.getRoadNormal(z);
    let isRamp = false;
    let surfaceType: 'concrete' | 'wood' | 'metal' | 'roof' = 'concrete';

    for (const d of this.decks) {
      if (x >= d.minX - 0.18 && x <= d.maxX + 0.18 && z >= d.minZ - 0.18 && z <= d.maxZ + 0.18) {
        if (d.height <= currentY + 0.72 && d.height >= bestHeight) {
          bestHeight = d.height;
          bestNormal = new THREE.Vector3(0, 1, 0);
          isRamp = false;
          surfaceType = d.surfaceType;
        }
      }
    }

    for (const r of this.ramps) {
      if (x >= r.minX - 0.14 && x <= r.maxX + 0.14 && z >= r.minZ - 0.14 && z <= r.maxZ + 0.14) {
        const len = Math.max(0.1, r.maxZ - r.minZ);
        const t = Math.max(0, Math.min(1, (r.maxZ - z) / len));
        const h = THREE.MathUtils.lerp(r.startY, r.endY, t);
        if (h <= currentY + 0.88 && h >= bestHeight - 0.05) {
          bestHeight = h;
          const slope = (r.endY - r.startY) / len;
          bestNormal = new THREE.Vector3(0, 1, slope).normalize();
          isRamp = true;
          surfaceType = r.surfaceType;
        }
      }
    }

    return { height: bestHeight, normal: bestNormal, isRamp, surfaceType };
  }

  /**
   * Smoothly guides the skater inside the winding avenue corridor & harbor plaza.
   */
  public resolveBoundaries(pos: THREE.Vector3, vel: THREE.Vector3): boolean {
    let hitWall = false;

    if (pos.z > 8.5) {
      pos.z = 8.5;
      vel.z = -Math.abs(vel.z) * 0.4;
      hitWall = true;
    }

    const maxFinishZ = -(COURSE_LENGTH + 48);
    if (pos.z < maxFinishZ) {
      pos.z = maxFinishZ;
      vel.z = Math.abs(vel.z) * 0.35;
      hitWall = true;
    }

    const cx = this.getRoadCenterX(pos.z);
    const halfCorridor = pos.z < -COURSE_LENGTH ? 24.0 : ROAD_HALF_W - 0.85;
    const minX = cx - halfCorridor;
    const maxX = cx + halfCorridor;

    if (pos.x < minX || pos.x > maxX) {
      const side = pos.x < minX ? -1 : 1;
      pos.x = side < 0 ? minX : maxX;
      const roadFwd = this.getRoadForwardXZ(pos.z);
      const spd = Math.hypot(vel.x, vel.z) * 0.94;
      const along = Math.max(0.25, vel.x * roadFwd.x + vel.z * roadFwd.z);
      const targetSpd = Math.min(spd, Math.max(along * 0.96, spd * 0.85));
      vel.x = roadFwd.x * targetSpd - side * 1.4;
      vel.z = roadFwd.z * targetSpd;
      hitWall = true;
    }

    for (const b of this.walls) {
      if (pos.y < b.topY - 0.18) {
        const margin = 0.4;
        if (
          pos.x > b.minX - margin &&
          pos.x < b.maxX + margin &&
          pos.z > b.minZ - margin &&
          pos.z < b.maxZ + margin
        ) {
          pos.x += pos.x < (b.minX + b.maxX) * 0.5 ? -0.35 : 0.35;
          vel.x *= -0.3;
          hitWall = true;
        }
      }
    }

    return hitWall;
  }

  public findGrindCandidate(
    pos: THREE.Vector3,
    velY: number,
    ignoreRailId: string | null
  ): { rail: RailSegment; point: THREE.Vector3; t: number } | null {
    if (velY > 3.4) return null;

    let bestDist = 1.45;
    let best: { rail: RailSegment; point: THREE.Vector3; t: number } | null = null;
    const temp = new THREE.Vector3();

    for (const rail of this.rails) {
      if (rail.id === ignoreRailId) continue;
      temp.subVectors(pos, rail.start);
      const proj = temp.dot(rail.dir);
      if (proj < -0.35 || proj > rail.length + 0.35) continue;

      const t = Math.max(0, Math.min(1, proj / rail.length));
      const closest = new THREE.Vector3().lerpVectors(rail.start, rail.end, t);
      const horizDist = Math.hypot(pos.x - closest.x, pos.z - closest.z);
      const vertDiff = pos.y - closest.y;

      const horizWindow = rail.kind === 'skyrail' ? 1.25 : 0.95;
      if (horizDist < horizWindow && vertDiff > -0.55 && vertDiff < 0.95) {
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
