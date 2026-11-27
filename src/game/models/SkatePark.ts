import * as THREE from 'three';
import {
  createAwningTexture,
  createBillboardTexture,
  createBoostPadTexture,
  createBuildingFacadeTexture,
  createCityRoadTexture,
  createContainerTexture,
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
  private readonly boostTex: THREE.CanvasTexture;
  private skyDome!: THREE.Mesh;

  constructor() {
    this.boostTex = createBoostPadTexture();
    const roadTex = createCityRoadTexture();
    const rampTex = createUrbanRampTexture();

    this.urbanRampMat = new THREE.MeshStandardMaterial({
      map: rampTex,
      roughness: 0.45,
      metalness: 0.25,
    });
    this.cyanRailMat = new THREE.MeshStandardMaterial({
      color: '#00e0ef',
      emissive: '#006875',
      emissiveIntensity: 0.45,
      metalness: 0.6,
      roughness: 0.2,
    });
    this.yellowRailMat = new THREE.MeshStandardMaterial({
      color: '#ffbe0b',
      emissive: '#6e4e00',
      emissiveIntensity: 0.35,
      metalness: 0.5,
      roughness: 0.24,
    });
    this.coralMat = new THREE.MeshStandardMaterial({
      color: '#ff4d24',
      roughness: 0.4,
      metalness: 0.15,
    });

    this.buildCoastalSkyDome();
    this.buildContinuousDownhillStreet(roadTex);
    this.buildHarborAndOcean();
    this.buildCityBuildingsAlongCourse();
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
    const finishFade = dist > COURSE_LENGTH - 55 ? Math.max(0, 1 - (dist - (COURSE_LENGTH - 55)) / 55) : 1;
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
    // Steep thrilling downhill start, undulating hillside rollers, flat harbor sprint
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
    const dydz = (yBehind - yAhead) / (2 * eps); // > 0 since street rises toward +Z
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
    const skyGeo = new THREE.SphereGeometry(480, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uZenith: { value: new THREE.Color('#187bcd') },
        uMidSky: { value: new THREE.Color('#5ec8f2') },
        uHorizon: { value: new THREE.Color('#ffd3a3') },
        uSunDir: { value: new THREE.Vector3(-0.32, 0.28, -0.9).normalize() },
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
          col = mix(col, uZenith, smoothstep(0.24, 0.82, h));

          float sunDot = max(dot(dir, uSunDir), 0.0);
          col += vec3(1.0, 0.88, 0.65) * pow(sunDot, 16.0) * 0.45;
          col += vec3(1.0, 0.98, 0.92) * smoothstep(0.996, 0.999, sunDot) * 1.1;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const dome = new THREE.Mesh(skyGeo, skyMat);
    dome.position.set(0, 42, 0);
    this.skyDome = dome;
    this.group.add(dome);
  }

  public setSkyCenter(pos: THREE.Vector3): void {
    this.skyDome.position.set(pos.x, pos.y, pos.z);
  }

  /**
   * Generates a single continuous curved & downhill city road + sidewalk ribbon mesh
   * matching getRoadCenterX(z) and getRoadBaseY(z) to the exact millimeter!
   */
  private buildContinuousDownhillStreet(roadTex: THREE.CanvasTexture): void {
    const startZ = 14;
    const endZ = -(COURSE_LENGTH + 56);
    const totalLen = startZ - endZ;
    const slices = 260;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= slices; i++) {
      const f = i / slices;
      const z = THREE.MathUtils.lerp(startZ, endZ, f);
      const cx = this.getRoadCenterX(z);
      const y = this.getRoadBaseY(z);
      const v = (f * totalLen) / 16.0;

      // Left edge & Right edge of full avenue (road + bike lanes + sidewalks)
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
      map: roadTex,
      roughness: 0.84,
      metalness: 0.04,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    this.group.add(roadMesh);

    // Side terrain / sloped city foundation skirts under sidewalks so the hill feels solid
    const skirtMat = new THREE.MeshStandardMaterial({ color: '#c4bfb4', roughness: 0.9 });
    for (const side of [-1, 1]) {
      const sPos: number[] = [];
      const sIdx: number[] = [];
      for (let i = 0; i <= slices; i++) {
        const z = THREE.MathUtils.lerp(startZ, endZ, i / slices);
        const cx = this.getRoadCenterX(z);
        const y = this.getRoadBaseY(z);
        const innerX = cx + side * ROAD_HALF_W;
        const outerX = cx + side * (ROAD_HALF_W + 26);

        sPos.push(innerX, y - 0.06, z);
        sPos.push(outerX, y - 0.5, z);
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
    const stripeMat = new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 0.82 });
    const crosswalkZs = [-58, -145, -245, -345, -460, -565];
    for (const cz of crosswalkZs) {
      const cx = this.getRoadCenterX(cz);
      const cy = this.getRoadBaseY(cz);
      const normal = this.getRoadNormal(cz);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      for (let i = -4; i <= 4; i++) {
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 3.0), stripeMat);
        strip.quaternion.copy(q);
        strip.rotateX(-Math.PI / 2);
        strip.position.set(cx + i * 1.65, cy + 0.03, cz);
        this.group.add(strip);
      }
    }
  }

  private buildHarborAndOcean(): void {
    // Sparkling turquoise coastal bay stretching past the Finish Line!
    const oceanGeo = new THREE.PlaneGeometry(900, 500);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.MeshStandardMaterial({
      color: '#00a8c6',
      roughness: 0.22,
      metalness: 0.35,
    });
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.position.set(0, -1.2, -(COURSE_LENGTH + 290));
    this.group.add(ocean);

    // Harbor pier retaining seawall & glowing finish plaza floor
    const pier = new THREE.Mesh(
      new THREE.BoxGeometry(58, 2.2, 58),
      new THREE.MeshStandardMaterial({ color: '#ece6da', roughness: 0.78 })
    );
    pier.position.set(0, -1.12, -(COURSE_LENGTH + 27));
    pier.receiveShadow = true;
    this.group.add(pier);
  }

  /**
   * Lines BOTH sides of the 600m winding downhill street with colorful pop-art buildings!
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

    const facadeMats = shopStyles.map(
      (s) =>
        new THREE.MeshStandardMaterial({
          map: createBuildingFacadeTexture(s.wall, s.accent, s.name),
          roughness: 0.66,
        })
    );
    const roofMat = new THREE.MeshStandardMaterial({ color: '#ece6da', roughness: 0.78 });

    let idx = 0;
    for (let z = -8; z >= -(COURSE_LENGTH - 12); z -= 22) {
      const cx = this.getRoadCenterX(z);
      const y = this.getRoadBaseY(z);

      for (const side of [-1, 1]) {
        const bw = 12 + (idx % 3) * 2.5;
        const bh = 9.5 + ((idx * 5) % 11);
        const bd = 16.5;
        const mat = facadeMats[idx % facadeMats.length];

        const bx = cx + side * (ROAD_HALF_W + bw * 0.5 + 1.2);
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(bw, bh, bd),
          [mat, mat, roofMat, roofMat, mat, mat]
        );
        mesh.position.set(bx, y + bh * 0.5 - 2.0, z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.group.add(mesh);

        // Occasional upper neon billboard sign projecting over the street!
        if (idx % 3 === 0) {
          const s = shopStyles[idx % shopStyles.length];
          const bTex = createBillboardTexture(s.name, 'DOWNHILL GP', '#161b2e', s.accent);
          const sign = new THREE.Mesh(
            new THREE.BoxGeometry(0.32, 2.2, 5.2),
            new THREE.MeshStandardMaterial({ map: bTex, roughness: 0.4 })
          );
          sign.position.set(cx + side * (ROAD_HALF_W + 0.6), y + 6.4, z);
          this.group.add(sign);
        }

        idx++;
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
   * - Animated Chevron Turbo Boost Lanes & 24 Floating Flow Rings
   */
  private buildUrbanCourseObjects(): void {
    // =========================================================================
    // SECTOR 1: UPTOWN SUNSET HILL (z: 0 -> -150)
    // =========================================================================
    // Immediate opening turbo boost straight down the hill!
    this.addRoadBoostPad(-24, 0);

    // 1. Construction Steel-Plate Ramp in center lane -> launch through Flow Ring!
    this.addConstructionRamp(-48, 0.0, 4.4, 7.5, 1.9);
    this.addFlowRing(-55, 0.0, 3.6);

    // 2. Curved Cyan Roadside Guardrail along the first sweeping right S-bend!
    this.addCurvedRoadRail(-68, -112, -8.2, 0.82, 'cyan');
    this.addFlowRing(-84, -8.2, 2.2);
    this.addFlowRing(-100, -8.2, 2.2);

    // 3. Parked Delivery Truck with Lowered Orange Tailgate Ramp on right lane!
    this.addDeliveryTruckRamp(-92, 4.4, '#00b4c8', 'EXPRESS 01');
    this.addFlowRing(-104, 4.4, 4.5);

    // 4. Bouncy Yellow Taxi on left lane -> spring over the crosswalk into Sector 2!
    this.addBounceTaxi(-128, -3.5);
    this.addFlowRing(-135, -3.5, 5.2);

    this.addRoadBoostPad(-140, 3.2);

    // =========================================================================
    // SECTOR 2: MARKET BOULEVARD & OVERPASS (z: -150 -> -300)
    // =========================================================================
    // 5. Elevated Pedestrian Overpass spanning the avenue at z = -195!
    //    Two ways up: Left Bouncy Striped Cafe Awning OR Right Orange Construction Ramp!
    this.addBounceAwningOnRoad(-176, -6.5, '#ffbe0b');
    this.addConstructionRamp(-182, 5.2, 4.2, 9.5, 3.4);
    this.addPedestrianOverpass(-202, 16.0, 4.0);
    this.addFlowRing(-202, -5.0, 5.5);
    this.addFlowRing(-202, 5.0, 5.5);

    // Long elevated Cyan Skyway Rail flying straight OFF the Overpass down the boulevard!
    this.addSkywayRail(-210, -252, 0.0, 4.2, 1.2, 'cyan');
    this.addFlowRing(-224, 0.0, 4.4);
    this.addFlowRing(-240, 0.0, 3.4);

    // Lower Street Alternative under the Skyway: Boost Pad + Parked City Bus + Construction Ramp!
    this.addRoadBoostPad(-218, -5.0);
    this.addDeliveryTruckRamp(-258, -4.6, '#ff6b9d', 'TOKYO CARGO');
    this.addFlowRing(-270, -4.6, 4.6);

    // Right-side Curved Yellow Guardrail into Sector 3
    this.addCurvedRoadRail(-255, -296, 8.2, 0.85, 'yellow');
    this.addFlowRing(-276, 8.2, 2.2);

    // =========================================================================
    // SECTOR 3: EXPRESSWAY S-CURVES & CONTAINER DETOUR (z: -300 -> -455)
    // =========================================================================
    this.addRoadBoostPad(-312, 0.0);

    // 6. Tilted Shipping Container Launch Bridge in center!
    this.addContainerJump(-334, -2.5, '#00b4c8', 'SOLAR CARGO');
    this.addFlowRing(-348, -2.5, 4.8);

    // 7. S-Curve Shortcut Skyrail cutting boldly above the sweeping curve!
    this.addBounceTaxi(-356, 4.2);
    this.addSkywayRail(-365, -412, 4.2, 3.8, 3.6, 'cyan');
    this.addFlowRing(-380, 4.2, 5.2);
    this.addFlowRing(-398, 4.2, 5.0);

    // Lower street line: Twin Construction Ramps + Boost Pad
    this.addRoadBoostPad(-378, -4.5);
    this.addConstructionRamp(-402, -4.2, 4.6, 8.0, 2.2);
    this.addFlowRing(-410, -4.2, 4.0);

    // 8. Second Delivery Truck Tailgate Jump leading into Harbor Sprint!
    this.addDeliveryTruckRamp(-430, 3.6, '#ffbe0b', 'SURF VAN');
    this.addFlowRing(-442, 3.6, 4.6);

    // =========================================================================
    // SECTOR 4: HARBORFRONT FINAL SPRINT (z: -455 -> -580 FINISH!)
    // =========================================================================
    this.addRoadBoostPad(-466, 0.0);
    this.addRoadBoostPad(-498, -4.2);
    this.addRoadBoostPad(-498, 4.2);

    // Dual Parallel Cyan Finish-Approach Grind Rails!
    this.addCurvedRoadRail(-480, -532, -6.5, 0.85, 'cyan');
    this.addCurvedRoadRail(-480, -532, 6.5, 0.85, 'yellow');
    this.addFlowRing(-506, -6.5, 2.3);
    this.addFlowRing(-506, 6.5, 2.3);

    // Giant Center Harbor Container Mega-Kicker launching right through the Checkered Finish Arch!
    this.addConstructionRamp(-548, 0.0, 6.2, 11.0, 3.2);
    this.addFlowRing(-564, 0.0, 5.4);
    this.addFlowRing(-578, 0.0, 4.6);
  }

  /**
   * 🟠 Construction Steel-Plate Launch Ramp with hazard sawhorses & safety cones.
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

    // Build custom sloped steel deck mesh resting flush on downhill street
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
      new THREE.MeshStandardMaterial({ color: '#2b303d', roughness: 0.75, metalness: 0.3 })
    );
    base.castShadow = true;
    base.receiveShadow = true;
    this.group.add(base);

    // Bright electric-coral hazard-arrow top steel plate!
    const slopeLen = Math.hypot(length, yEnd - yStart);
    const slopePitch = Math.atan2(yEnd - yStart, length);
    const topPlate = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, 0.14, slopeLen), this.urbanRampMat);
    topPlate.position.set(cx, (yStart + yEnd) * 0.5 + 0.04, (zStart + zEnd) * 0.5);
    topPlate.rotation.x = slopePitch;
    topPlate.castShadow = true;
    topPlate.receiveShadow = true;
    this.group.add(topPlate);

    // Bright orange & white traffic cones flanking the ramp entrance!
    const coneMat = new THREE.MeshStandardMaterial({ color: '#ff4d24', roughness: 0.45 });
    for (const side of [-1, 1]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.72, 10), coneMat);
      cone.position.set(cx + side * (width * 0.5 + 0.45), yStart + 0.36, zStart + 0.4);
      cone.castShadow = true;
      this.group.add(cone);
    }
  }

  /**
   * 🟠 Parked Colorful Delivery Truck with lowered orange hydraulic tailgate ramp!
   * Ride straight up the tailgate -> across the cargo box roof -> launch off the cab!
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

    // 1. Lowered orange hydraulic tailgate ramp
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

    // 2. Skateable Truck Cargo Roof Deck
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
    const cargoMat = new THREE.MeshStandardMaterial({ map: cargoTex, roughness: 0.42 });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#fff8ea', roughness: 0.5 });

    const cargoBox = new THREE.Mesh(
      new THREE.BoxGeometry(truckW, roofH - 0.45, boxLen),
      [cargoMat, cargoMat, roofMat, roofMat, cargoMat, cargoMat]
    );
    cargoBox.position.set(cx, roadMidY + (roofH - 0.45) * 0.5 + 0.45, (zBoxStart + zBoxEnd) * 0.5);
    cargoBox.castShadow = true;
    cargoBox.receiveShadow = true;
    this.group.add(cargoBox);

    // Truck cab at front (-Z)
    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(truckW - 0.15, 1.9, 2.2),
      new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 0.35 })
    );
    cab.position.set(cx, roadMidY + 1.35, zBoxEnd - 1.15);
    cab.castShadow = true;
    this.group.add(cab);

    const windshield = new THREE.Mesh(
      new THREE.BoxGeometry(truckW - 0.4, 0.75, 0.12),
      new THREE.MeshStandardMaterial({ color: '#1b263b', metalness: 0.85, roughness: 0.1 })
    );
    windshield.position.set(cx, roadMidY + 1.75, zBoxEnd - 2.25);
    this.group.add(windshield);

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
    const sideMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 });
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
   * 🟡 Bouncy Yellow City Taxi with soft-top "BOING!" roof launcher!
   */
  private addBounceTaxi(z: number, offsetX: number): void {
    const cx = this.getRoadCenterX(z) + offsetX;
    const y = this.getRoadBaseY(z);

    const taxi = new THREE.Group();
    taxi.position.set(cx, y, z);

    const yellowMat = new THREE.MeshStandardMaterial({ color: '#ffbe0b', roughness: 0.32, metalness: 0.2 });
    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.8, 4.8), yellowMat);
    lower.position.y = 0.65;
    lower.castShadow = true;
    taxi.add(lower);

    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.72, 2.6),
      new THREE.MeshStandardMaterial({ color: '#1b263b', metalness: 0.75, roughness: 0.15 })
    );
    cabin.position.y = 1.35;
    cabin.castShadow = true;
    taxi.add(cabin);

    // Bright BOING striped bouncy roof pad!
    const bounceTop = new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 0.2, 3.2),
      new THREE.MeshStandardMaterial({ map: createAwningTexture('#ffbe0b'), roughness: 0.4 })
    );
    bounceTop.position.y = 1.78;
    bounceTop.castShadow = true;
    taxi.add(bounceTop);

    // Wheels
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#181a20', roughness: 0.9 });
    for (const sx of [-1, 1]) {
      for (const sz of [-1.45, 1.45]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 12), wheelMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(sx * 1.12, 0.34, sz);
        taxi.add(w);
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

    for (const dz of [-2.2, 2.2]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, h, 8), this.yellowRailMat);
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
      new THREE.BoxGeometry(widthX, 0.48, lengthZ),
      new THREE.MeshStandardMaterial({ color: '#f3eee2', roughness: 0.7 })
    );
    deckMesh.position.set(cx, deckY - 0.24, zCenter);
    deckMesh.castShadow = true;
    deckMesh.receiveShadow = true;
    this.group.add(deckMesh);

    // Side structural pillars on sidewalks
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#1b2030', roughness: 0.4 });
    for (const sx of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.9, clearanceY + 1.0, 1.4), pillarMat);
      p.position.set(cx + sx * (widthX * 0.5 - 0.5), baseY + clearanceY * 0.5 - 0.5, zCenter);
      p.castShadow = true;
      this.group.add(p);
    }

    // Glowing cyan grind railings on both edges of the pedestrian bridge!
    for (const sx of [-1, 1]) {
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

      // Guardrail post every segment
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.05, heightAboveRoad, 8),
        new THREE.MeshStandardMaterial({ color: '#1e222e', metalness: 0.65, roughness: 0.3 })
      );
      post.position.set(p0.x, this.getRoadBaseY(z0) + heightAboveRoad * 0.5, z0);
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

    const radius = kind === 'skyrail' ? 0.085 : 0.055;
    const mat = color === 'cyan' ? this.cyanRailMat : this.yellowRailMat;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length + 0.04, 10), mat);
    bar.position.addVectors(start, end).multiplyScalar(0.5);
    bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    bar.castShadow = true;
    this.group.add(bar);
  }

  /**
   * ⚡ Animated Chevron Turbo Boost Strip flush with the downhill road slope!
   */
  private addRoadBoostPad(z: number, offsetX: number): void {
    const cx = this.getRoadCenterX(z) + offsetX;
    const y = this.getRoadBaseY(z);
    const normal = this.getRoadNormal(z);
    const fwd = this.getRoadForwardXZ(z);

    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.0, 6.2),
      new THREE.MeshBasicMaterial({ map: this.boostTex })
    );
    const qAlign = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-fwd.x, -fwd.z));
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
      new THREE.TorusGeometry(0.95, 0.11, 10, 24),
      new THREE.MeshStandardMaterial({
        color: '#ffbe0b',
        emissive: '#ff8800',
        emissiveIntensity: 0.75,
        metalness: 0.5,
        roughness: 0.2,
      })
    );
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      new THREE.MeshStandardMaterial({
        color: '#00f0ff',
        emissive: '#00a8c2',
        emissiveIntensity: 0.85,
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
   * Builds Start Gate, 3 Neon Sector Checkpoint Arches, and Checkered Harbor Finish Arch!
   */
  private buildCheckpointAndFinishArches(): void {
    const gates: { z: number; title: string; sub: string; accent: string; checkered?: boolean; isCheckpoint?: boolean }[] = [
      { z: -12, title: 'SOLAR HILLS GP', sub: 'DOWNHILL CITY RACE', accent: '#ff4d24' },
      { z: -150, title: 'SECTOR 02', sub: 'MARKET BOULEVARD', accent: '#00d2df', isCheckpoint: true },
      { z: -300, title: 'SECTOR 03', sub: 'EXPRESSWAY S-CURVES', accent: '#ffbe0b', isCheckpoint: true },
      { z: -455, title: 'FINAL SPRINT', sub: 'HARBORFRONT BAY', accent: '#ff5ea8', isCheckpoint: true },
      { z: -COURSE_LENGTH, title: 'FINISH!', sub: 'SOLAR BAY HARBOR', accent: '#ff4d24', checkered: true },
    ];

    const pillarMat = new THREE.MeshStandardMaterial({ color: '#181c28', metalness: 0.55, roughness: 0.35 });

    gates.forEach((g) => {
      const cx = this.getRoadCenterX(g.z);
      const y = this.getRoadBaseY(g.z);
      const arch = new THREE.Group();
      arch.position.set(cx, y, g.z);

      for (const side of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, 8.6, 10), pillarMat);
        p.position.set(side * 10.6, 4.3, 0);
        p.castShadow = true;
        arch.add(p);

        const glow = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 7.2, 0.18),
          g.checkered ? this.coralMat : this.cyanRailMat
        );
        glow.position.set(side * 10.22, 4.4, 0);
        arch.add(glow);
      }

      const tex = createBillboardTexture(g.title, g.sub, '#151926', g.accent, g.checkered);
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(12.8, 2.6, 0.45),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35 })
      );
      board.position.set(0, 7.8, 0);
      board.castShadow = true;
      arch.add(board);

      const topBar = new THREE.Mesh(new THREE.BoxGeometry(22.0, 0.36, 0.42), this.coralMat);
      topBar.position.set(0, 9.32, 0);
      arch.add(topBar);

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

  private buildRoadsideProps(): void {
    // Lush emerald palm trees & modern streetlamps alternating along sidewalks all the way down!
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#9c785c', roughness: 0.88 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#1fb57a', roughness: 0.62 });
    const poleMat = new THREE.MeshStandardMaterial({ color: '#222634', metalness: 0.65, roughness: 0.35 });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#fff7e0',
      emissive: '#ffd280',
      emissiveIntensity: 1.1,
    });

    for (let z = -18; z >= -(COURSE_LENGTH + 20); z -= 26) {
      const cx = this.getRoadCenterX(z);
      const y = this.getRoadBaseY(z);

      for (const side of [-1, 1]) {
        const px = cx + side * (ROAD_HALF_W - 0.9);
        if ((Math.abs(z) / 26) % 2 === 0) {
          // Palm tree
          const tree = new THREE.Group();
          tree.position.set(px, y, z);
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 6.8, 7), trunkMat);
          trunk.position.y = 3.4;
          tree.add(trunk);
          const crown = new THREE.Group();
          crown.position.y = 6.7;
          for (let f = 0; f < 6; f++) {
            const a = (f / 6) * Math.PI * 2 + z;
            const frond = new THREE.Mesh(new THREE.ConeGeometry(0.48, 3.1, 4), leafMat);
            frond.scale.set(1, 1, 0.25);
            frond.position.set(Math.cos(a) * 1.3, -0.2, Math.sin(a) * 1.3);
            frond.rotation.z = -Math.PI * 0.62;
            frond.rotation.y = -a;
            crown.add(frond);
          }
          tree.add(crown);
          this.group.add(tree);
        } else {
          // Urban streetlamp arching over bike lane
          const lamp = new THREE.Group();
          lamp.position.set(px, y, z);
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 7.6, 8), poleMat);
          pole.position.y = 3.8;
          lamp.add(pole);
          const arm = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.12, 0.12), poleMat);
          arm.position.set(-side * 0.95, 7.5, 0);
          lamp.add(arm);
          const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.12, 0.28), bulbMat);
          bulb.position.set(-side * 1.75, 7.42, 0);
          lamp.add(bulb);
          this.group.add(lamp);
        }
      }
    }
  }

  public updateProps(delta: number, time: number): void {
    const dt = Math.min(delta, 0.05);
    this.boostTex.offset.y = -(time * 2.1) % 1.0;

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

    // Elevated decks (truck roofs, pedestrian overpasses)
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

    // Sloped urban ramps (construction plates, lowered truck tailgates, tilted containers)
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
   * Smoothly guides the skater inside the winding avenue corridor & harbor plaza
   * (sliding smoothly along the storefront edges instead of hard-stopping!).
   */
  public resolveBoundaries(pos: THREE.Vector3, vel: THREE.Vector3): boolean {
    let hitWall = false;

    // Prevent skating backwards past Start Gate
    if (pos.z > 8.5) {
      pos.z = 8.5;
      vel.z = -Math.abs(vel.z) * 0.4;
      hitWall = true;
    }

    // Harbor seawall past Finish Line
    const maxFinishZ = -(COURSE_LENGTH + 48);
    if (pos.z < maxFinishZ) {
      pos.z = maxFinishZ;
      vel.z = Math.abs(vel.z) * 0.35;
      hitWall = true;
    }

    // Smooth corridor wall aligned to curved road centerline!
    const cx = this.getRoadCenterX(pos.z);
    const halfCorridor = pos.z < -COURSE_LENGTH ? 24.0 : ROAD_HALF_W - 0.75;
    const minX = cx - halfCorridor;
    const maxX = cx + halfCorridor;

    if (pos.x < minX) {
      pos.x = minX;
      if (vel.x < 0) vel.x = Math.abs(vel.x) * 0.28;
      hitWall = true;
    } else if (pos.x > maxX) {
      pos.x = maxX;
      if (vel.x > 0) vel.x = -Math.abs(vel.x) * 0.28;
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
