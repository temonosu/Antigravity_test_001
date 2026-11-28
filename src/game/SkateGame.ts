import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SkateAudio } from './audio/SkateAudio';
import { CameraRig } from './CameraRig';
import { FXSystem } from './FXSystem';
import { SkatePark } from './models/SkatePark';
import { SkaterController, type ControlInput } from './SkaterController';
import type { CameraMode, GameTelemetry } from './types';

export class SkateGame {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly envRenderTarget: THREE.WebGLRenderTarget;
  private readonly scene: THREE.Scene;
  private readonly cameraRig: CameraRig;
  private readonly park: SkatePark;
  private readonly fx: FXSystem;
  private readonly audio: SkateAudio;
  private readonly skater: SkaterController;
  private sunLight!: THREE.DirectionalLight;

  private readonly keys = new Set<string>();
  private jumpJustPressed = false;
  private jumpJustReleased = false;
  private trickKickflip = false;
  private trickShuvit = false;
  private trickTreflip = false;

  // Dual-thumb mobile virtual joystick & grab/manual hold state
  private stickX = 0; // -1 (left) .. +1 (right)
  private stickY = 0; // -1 (up/forward) .. +1 (down/brake)
  private touchGrabHeld = false;
  private readonly isCoarseTouch: boolean;

  private started = false;
  private rafId = 0;
  private lastTime = performance.now();
  private elapsed = 0;
  private fps = 60;
  private fpsFrames = 0;
  private fpsTimer = 0;

  private readonly onTelemetry: (t: GameTelemetry) => void;
  private readonly boundResize: () => void;
  private readonly boundKeyDown: (e: KeyboardEvent) => void;
  private readonly boundKeyUp: (e: KeyboardEvent) => void;

  constructor(container: HTMLElement, onTelemetry: (t: GameTelemetry) => void) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.isCoarseTouch =
      window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isCoarseTouch,
      powerPreference: 'high-performance',
    });
    const maxDpr = this.isCoarseTouch ? 1.5 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.01;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2('#f5c9a4', 0.00185);

    // Build rich procedural Golden-Hour Coastal IBL for metallic rails, glass storefronts, cars & asphalt sheen!
    this.envRenderTarget = this.buildCoastalEnvironmentMap();
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.72;

    this.setupLighting();

    this.cameraRig = new CameraRig(width / height);
    this.park = new SkatePark();
    this.fx = new FXSystem();
    this.audio = new SkateAudio();
    this.skater = new SkaterController(this.park, this.audio, this.fx, this.cameraRig);

    this.scene.add(this.park.group);
    this.scene.add(this.skater.root);
    this.scene.add(this.skater.contactShadow);
    this.scene.add(this.fx.group);

    // HDR Selective Bloom Post-Processing Pipeline (linear HDR -> half-res UnrealBloom -> ACES Filmic OutputPass!)
    const renderTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples: this.isCoarseTouch ? 0 : 2,
    });
    this.composer = new EffectComposer(this.renderer, renderTarget);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.composer.setSize(width, height);

    const renderPass = new RenderPass(this.scene, this.cameraRig.camera);
    this.composer.addPass(renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5))),
      this.isCoarseTouch ? 0.22 : 0.28, // crisp selective bloom on neon rails, rings, lights & sparks
      0.38, // focused smooth glow radius
      1.08 // strict HDR threshold so sunlit walls & signs stay ultra-crisp!
    );
    this.composer.addPass(this.bloomPass);

    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);

    this.boundResize = () => this.handleResize();
    this.boundKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);
    this.boundKeyUp = (e: KeyboardEvent) => this.handleKeyUp(e);

    window.addEventListener('resize', this.boundResize);
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
  }

  /**
   * Generates a crisp PMREM cube environment capturing the golden coastal sun,
   * azure sky dome, turquoise bay reflection, and warm peach street bounce.
   */
  private buildCoastalEnvironmentMap(): THREE.WebGLRenderTarget {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();

    // Gradient sky + warm bounce sphere
    const domeGeo = new THREE.SphereGeometry(20, 24, 16);
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 zenith = vec3(0.10, 0.45, 0.85);
          vec3 horizon = vec3(1.0, 0.80, 0.60);
          vec3 ground = vec3(0.42, 0.34, 0.32);
          vec3 col = d.y >= 0.0
            ? mix(horizon, zenith, smoothstep(0.0, 0.65, d.y))
            : mix(horizon * 0.72, ground, smoothstep(0.0, 0.55, -d.y));

          // Radiant golden sun reflection hot-spot
          vec3 sunDir = normalize(vec3(-0.28, 0.24, -0.93));
          float s = max(dot(d, sunDir), 0.0);
          col += vec3(3.2, 2.5, 1.6) * pow(s, 36.0);

          // Cool turquoise ocean specular accent on opposite horizon
          vec3 bayDir = normalize(vec3(0.45, -0.05, 0.85));
          float b = max(dot(d, bayDir), 0.0);
          col += vec3(0.12, 0.75, 0.92) * pow(b, 8.0) * 0.65;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    const envRT = pmrem.fromScene(envScene, 0.025);
    domeGeo.dispose();
    domeMat.dispose();
    pmrem.dispose();
    return envRT;
  }

  private setupLighting(): void {
    // Bright sunlit coastal sky + warm street bounce light
    const hemi = new THREE.HemisphereLight('#cceeff', '#ffb88c', 0.95);
    this.scene.add(hemi);

    // Crisp golden-hour sun casting vivid shadows across buildings, vehicles, and street
    const sun = new THREE.DirectionalLight('#fff0cf', 2.35);
    sun.position.set(-48, 86, -42);
    sun.castShadow = true;
    const shadowRes = this.isCoarseTouch ? 1024 : 2048;
    sun.shadow.mapSize.set(shadowRes, shadowRes);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 180;
    sun.shadow.camera.left = -56;
    sun.shadow.camera.right = 56;
    sun.shadow.camera.top = 56;
    sun.shadow.camera.bottom = -56;
    sun.shadow.bias = -0.00045;
    sun.shadow.normalBias = 0.032;
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sunLight = sun;

    // Cool turquoise coastal rim fill light for clean 3D silhouette separation
    const rim = new THREE.DirectionalLight('#6ee5ff', 0.68);
    rim.position.set(42, 24, 48);
    this.scene.add(rim);
  }

  private vibrate(ms: number): void {
    if (this.isCoarseTouch && 'vibrate' in navigator) {
      try {
        navigator.vibrate(ms);
      } catch {
        // Ignore browsers blocking vibration
      }
    }
  }

  public dropIn(): void {
    this.started = true;
    this.audio.unlock();
    this.vibrate(14);
  }

  public resetPosition(): void {
    this.skater.reset();
    this.vibrate(12);
  }

  public cycleCamera(): CameraMode {
    this.vibrate(8);
    return this.cameraRig.cycleMode();
  }

  public toggleMute(): boolean {
    this.audio.unlock();
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    return next;
  }

  public setAnalogStick(x: number, y: number): void {
    this.stickX = Math.max(-1, Math.min(1, x));
    this.stickY = Math.max(-1, Math.min(1, y));
  }

  public setTouchGrab(active: boolean): void {
    if (!this.started && active) this.dropIn();
    this.touchGrabHeld = active;
    if (active) this.vibrate(8);
  }

  public triggerTouchAction(action: 'jumpStart' | 'jumpEnd' | 'kickflip' | 'shuvit' | 'treflip'): void {
    if (!this.started) this.dropIn();
    if (action === 'jumpStart') {
      this.keys.add('Space');
      this.jumpJustPressed = true;
      this.vibrate(10);
    } else if (action === 'jumpEnd') {
      this.keys.delete('Space');
      this.jumpJustReleased = true;
      this.vibrate(14);
    } else if (action === 'kickflip') {
      this.trickKickflip = true;
      this.vibrate(10);
    } else if (action === 'shuvit') {
      this.trickShuvit = true;
      this.vibrate(10);
    } else if (action === 'treflip') {
      this.trickTreflip = true;
      this.vibrate(14);
    }
  }

  public setVirtualKey(code: string, pressed: boolean): void {
    if (pressed) this.keys.add(code);
    else this.keys.delete(code);
  }

  public start(): void {
    this.lastTime = performance.now();
    const loop = (now: number) => {
      this.rafId = requestAnimationFrame(loop);
      const rawDelta = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const delta = Math.min(rawDelta, 0.05);
      this.elapsed += delta;

      this.fpsFrames++;
      this.fpsTimer += rawDelta;
      if (this.fpsTimer >= 0.45) {
        this.fps = Math.round(this.fpsFrames / this.fpsTimer);
        this.fpsFrames = 0;
        this.fpsTimer = 0;
      }

      const stickForward = this.stickY < -0.22;
      const stickBrake = this.stickY > 0.48;
      const rawStickX = Math.abs(this.stickX) > 0.06 ? -this.stickX : 0;
      const analogSteer = Math.sign(rawStickX) * Math.pow(Math.abs(rawStickX), 1.32);

      const input: ControlInput = {
        forward: this.keys.has('KeyW') || this.keys.has('ArrowUp') || stickForward,
        brake: this.keys.has('KeyS') || this.keys.has('ArrowDown') || stickBrake,
        left: this.keys.has('KeyA') || this.keys.has('ArrowLeft'),
        right: this.keys.has('KeyD') || this.keys.has('ArrowRight'),
        analogSteer,
        jumpHeld: this.keys.has('Space'),
        jumpJustPressed: this.jumpJustPressed,
        jumpJustReleased: this.jumpJustReleased,
        trickKickflip: this.trickKickflip,
        trickShuvit: this.trickShuvit,
        trickTreflip: this.trickTreflip,
        grabOrManualHeld:
          this.touchGrabHeld ||
          this.keys.has('ShiftLeft') ||
          this.keys.has('ShiftRight') ||
          this.keys.has('KeyI'),
      };

      this.jumpJustPressed = false;
      this.jumpJustReleased = false;
      this.trickKickflip = false;
      this.trickShuvit = false;
      this.trickTreflip = false;

      this.park.updateProps(delta, this.elapsed);
      this.skater.update(delta, this.elapsed, input, this.started);
      this.park.setSkyCenter(this.skater.position);

      const fwd = this.skater.getForwardDir();
      const horizSpeed = this.skater.getHorizontalSpeed();
      const boosting = this.skater.boostTimer > 0;

      this.fx.updateSkaterAtmosphere(
        delta,
        this.skater.position,
        fwd,
        horizSpeed,
        boosting,
        this.skater.mode === 'grind',
        this.skater.isTricking()
      );
      this.fx.update(delta);

      // Keep crisp dynamic shadows following the skater all 600m down Solar Hills!
      this.sunLight.position.set(
        this.skater.position.x - 42,
        this.skater.position.y + 46,
        this.skater.position.z - 42
      );
      this.sunLight.target.position.copy(this.skater.position);

      this.cameraRig.update(
        delta,
        this.started,
        this.skater.position,
        fwd,
        horizSpeed,
        this.skater.mode,
        this.skater.ollieCharge,
        this.skater.getSteerSmoothed(),
        boosting,
        this.skater.isTucking()
      );

      this.composer.render();

      this.onTelemetry({
        started: this.started,
        score: this.skater.score,
        bestCombo: this.skater.bestCombo,
        speedKmh: Math.round(horizSpeed * 3.2),
        mode: this.skater.mode,
        ollieCharge: this.skater.ollieCharge,
        comboScore: this.skater.comboScore,
        comboMultiplier: this.skater.comboMultiplier,
        comboTricks: this.skater.comboTricks,
        currentTrickLabel: this.skater.currentTrickLabel,
        balance: this.skater.balance,
        showBalance: this.skater.mode === 'grind' || this.skater.mode === 'manual',
        ringsCollected: this.skater.ringsCollected,
        totalRings: this.park.flowRings.length,
        boosting,
        raceTime: this.skater.raceTime,
        courseProgress: this.skater.courseProgress,
        sector: this.skater.sector,
        finished: this.skater.finished,
        finishRank: this.skater.finishRank,
        cameraMode: this.cameraRig.getMode(),
        muted: this.audio.isMuted(),
        fps: this.fps,
        lastEvent: this.skater.lastEvent,
      });
    };

    this.rafId = requestAnimationFrame(loop);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const code = e.code;
    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (!this.started && (code === 'Space' || code === 'Enter' || code === 'KeyW')) {
      this.dropIn();
      return;
    }

    if (!e.repeat) {
      if (code === 'Space') this.jumpJustPressed = true;
      if (code === 'KeyJ' || code === 'KeyZ') this.trickKickflip = true;
      if (code === 'KeyK' || code === 'KeyX') this.trickShuvit = true;
      if (code === 'KeyL' || code === 'KeyC') this.trickTreflip = true;
      if (code === 'KeyR') this.resetPosition();
      if (code === 'KeyV') this.cycleCamera();
      if (code === 'KeyM') this.toggleMute();
    }

    this.keys.add(code);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    if (e.code === 'Space') {
      this.jumpJustReleased = true;
    }
    this.keys.delete(e.code);
  }

  private handleResize(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const maxDpr = this.isCoarseTouch ? 1.5 : 2;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5)));
    this.cameraRig.resize(width / height);
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.boundResize);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    this.audio.dispose();
    this.envRenderTarget.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
