import * as THREE from 'three';
import { AudioEngine } from '../audio/AudioEngine';
import { PALETTES, paletteToColors } from '../palettes';
import type {
  AudioMetrics,
  AudioSourceMode,
  ColorPalette,
  SceneId,
  VJParams,
  VJTransientFX,
} from '../types';
import { FractalScene } from './FractalScene';
import { PostPipeline } from './PostPipeline';
import { SolarisScene } from './SolarisScene';
import { TerrainScene } from './TerrainScene';
import { TunnelScene } from './TunnelScene';
import type { VisualScene } from './VisualScene';

export interface FrameTelemetry {
  fps: number;
  audio: AudioMetrics;
  mode: AudioSourceMode;
  sceneId: SceneId;
  palette: ColorPalette;
}

export class VJEngine {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly post: PostPipeline;
  public readonly audio: AudioEngine;

  private readonly scenes = new Map<SceneId, VisualScene>();
  private activeSceneId: SceneId = 'solaris';

  private paletteIndex = 0;
  private targetPalette = paletteToColors(PALETTES[0]);
  private currentPalette = paletteToColors(PALETTES[0]);

  public readonly params: VJParams = {
    gain: 1.15,
    bloomStrength: 0.62,
    cameraSpeed: 1.0,
    kaleidoSegments: 0,
    autoCameraCut: true,
    bpm: 128,
  };

  private readonly fx: VJTransientFX = {
    glitch: 0,
    strobe: 0,
    zoom: 0,
    invert: 0,
  };

  private readonly fxHold = {
    glitch: false,
    strobe: false,
    zoom: false,
  };

  private readonly pointerTarget = new THREE.Vector2(0, 0);
  private readonly pointerCurrent = new THREE.Vector2(0, 0);

  private rafId = 0;
  private lastTime = performance.now();
  private elapsed = 0;
  private fpsFrames = 0;
  private fpsTimer = 0;
  private fps = 60;

  private onTelemetry?: (t: FrameTelemetry) => void;
  private boundResize: () => void;
  private boundPointerMove: (e: PointerEvent) => void;

  constructor(container: HTMLElement, onTelemetry?: (t: FrameTelemetry) => void) {
    this.container = container;
    this.onTelemetry = onTelemetry;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setClearColor(this.currentPalette.bg, 1);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = this.currentPalette.bg;

    this.camera = new THREE.PerspectiveCamera(52, width / height, 0.1, 180);
    this.camera.position.set(0, 1.4, 8.6);

    this.audio = new AudioEngine();
    this.post = new PostPipeline(this.renderer, this.scene, this.camera, width, height);
    this.post.resize(width, height, pixelRatio);

    // Initialize all 4 VJ visual scenes
    const sceneInstances: VisualScene[] = [
      new SolarisScene(this.audio.audioTexture),
      new TunnelScene(this.audio.audioTexture),
      new TerrainScene(this.audio.audioTexture),
      new FractalScene(this.audio.audioTexture),
    ];

    for (const s of sceneInstances) {
      s.group.visible = s.id === this.activeSceneId;
      s.resize(width, height, pixelRatio);
      this.scene.add(s.group);
      this.scenes.set(s.id, s);
    }

    this.boundResize = () => this.handleResize();
    this.boundPointerMove = (e: PointerEvent) => this.handlePointerMove(e);
    window.addEventListener('resize', this.boundResize);
    window.addEventListener('pointermove', this.boundPointerMove, { passive: true });
  }

  public start(): void {
    this.lastTime = performance.now();
    const tick = (now: number) => {
      this.rafId = requestAnimationFrame(tick);
      const rawDelta = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const delta = Math.min(rawDelta, 0.05);
      this.elapsed += delta;

      // FPS counter
      this.fpsFrames++;
      this.fpsTimer += rawDelta;
      if (this.fpsTimer >= 0.45) {
        this.fps = Math.round(this.fpsFrames / this.fpsTimer);
        this.fpsFrames = 0;
        this.fpsTimer = 0;
      }

      // Smooth pointer parallax
      this.pointerCurrent.lerp(this.pointerTarget, Math.min(1, delta * 5.0));

      // Smooth palette color transitions
      const colorLerp = Math.min(1, delta * 3.8);
      this.currentPalette.bg.lerp(this.targetPalette.bg, colorLerp);
      this.currentPalette.primary.lerp(this.targetPalette.primary, colorLerp);
      this.currentPalette.secondary.lerp(this.targetPalette.secondary, colorLerp);
      this.currentPalette.accent.lerp(this.targetPalette.accent, colorLerp);
      this.scene.background = this.currentPalette.bg;

      // Smooth momentary VJ FX envelopes
      this.fx.glitch += ((this.fxHold.glitch ? 1 : 0) - this.fx.glitch) * Math.min(1, delta * 14);
      this.fx.strobe += ((this.fxHold.strobe ? 1 : 0) - this.fx.strobe) * Math.min(1, delta * 16);
      this.fx.zoom += ((this.fxHold.zoom ? 1 : 0) - this.fx.zoom) * Math.min(1, delta * 11);

      // Update audio engine
      const audioMetrics = this.audio.update(delta, this.params.gain, this.params.bpm);

      // Auto camera cut every 8 beats
      const activeScene = this.scenes.get(this.activeSceneId)!;
      if (
        this.params.autoCameraCut &&
        audioMetrics.beatTriggered &&
        audioMetrics.beatCount > 0 &&
        audioMetrics.beatCount % 8 === 0
      ) {
        activeScene.triggerCameraCut();
      }

      // Update active visual scene
      activeScene.update(
        {
          time: this.elapsed,
          delta,
          audio: audioMetrics,
          palette: this.currentPalette,
          params: this.params,
          fx: this.fx,
          pointer: this.pointerCurrent,
        },
        this.camera
      );

      // Render through Bloom + Master VJ ShaderPass
      this.post.render(this.elapsed, audioMetrics, this.params, this.fx);

      if (this.onTelemetry) {
        this.onTelemetry({
          fps: this.fps,
          audio: audioMetrics,
          mode: this.audio.getMode(),
          sceneId: this.activeSceneId,
          palette: PALETTES[this.paletteIndex],
        });
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public setScene(id: SceneId): void {
    if (this.activeSceneId === id) return;
    const prev = this.scenes.get(this.activeSceneId);
    const next = this.scenes.get(id);
    if (!next) return;

    if (prev) prev.group.visible = false;
    next.group.visible = true;
    this.activeSceneId = id;

    // Brief tactile glitch kick on scene cut
    this.fx.glitch = Math.max(this.fx.glitch, 0.72);
  }

  public getSceneId(): SceneId {
    return this.activeSceneId;
  }

  public setPalette(index: number): ColorPalette {
    this.paletteIndex = ((index % PALETTES.length) + PALETTES.length) % PALETTES.length;
    this.targetPalette = paletteToColors(PALETTES[this.paletteIndex]);
    return PALETTES[this.paletteIndex];
  }

  public nextPalette(): ColorPalette {
    return this.setPalette(this.paletteIndex + 1);
  }

  public getPalette(): ColorPalette {
    return PALETTES[this.paletteIndex];
  }

  public triggerCameraCut(): void {
    this.scenes.get(this.activeSceneId)?.triggerCameraCut();
    this.fx.zoom = Math.max(this.fx.zoom, 0.45);
  }

  public setFxHold(type: 'glitch' | 'strobe' | 'zoom', active: boolean): void {
    this.fxHold[type] = active;
    if (active) {
      this.fx[type] = Math.max(this.fx[type], 0.9);
    }
  }

  public pulseFx(type: 'glitch' | 'strobe' | 'zoom'): void {
    this.fx[type] = 1.0;
  }

  public setBpm(bpm: number): void {
    this.params.bpm = bpm;
    this.audio.setBpm(bpm);
  }

  private handleResize(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);
    this.post.resize(width, height, pixelRatio);

    for (const s of this.scenes.values()) {
      s.resize(width, height, pixelRatio);
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    const nx = (e.clientX / window.innerWidth) * 2 - 1;
    const ny = -(e.clientY / window.innerHeight) * 2 + 1;
    this.pointerTarget.set(nx, ny);
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.boundResize);
    window.removeEventListener('pointermove', this.boundPointerMove);
    for (const s of this.scenes.values()) {
      s.dispose();
    }
    this.post.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
