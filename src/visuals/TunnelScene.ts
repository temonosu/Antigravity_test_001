import * as THREE from 'three';
import type { SceneUpdateContext } from '../types';
import type { VisualScene } from './VisualScene';
import { HYPER_TUNNEL_BG_FRAG, HYPER_TUNNEL_BG_VERT } from '../shaders/hyperTunnel.glsl';

export class TunnelScene implements VisualScene {
  public readonly id = 'tunnel' as const;
  public readonly label = '02 HYPER TUNNEL';
  public readonly group = new THREE.Group();

  private bgMat: THREE.ShaderMaterial;
  private bgMesh: THREE.Mesh;

  private framesMesh: THREE.InstancedMesh;
  private framesMat: THREE.MeshBasicMaterial;
  private readonly frameCount = 34;
  private readonly frameSpacing = 2.6;
  private readonly dummy = new THREE.Object3D();

  private streakGeo: THREE.BufferGeometry;
  private streakMat: THREE.PointsMaterial;
  private streaks: THREE.Points;
  private readonly streakCount = 750;
  private readonly streakPositions: Float32Array;

  private travelZ = 0;
  private rollOffset = 0;
  private targetRoll = 0;

  constructor(audioTexture: THREE.DataTexture) {
    // 1. Fullscreen raymarched SDF corridor backdrop
    const bgGeo = new THREE.PlaneGeometry(2, 2);
    this.bgMat = new THREE.ShaderMaterial({
      vertexShader: HYPER_TUNNEL_BG_VERT,
      fragmentShader: HYPER_TUNNEL_BG_FRAG,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uTime: { value: 0 },
        uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
        uSub: { value: 0 },
        uBass: { value: 0 },
        uMid: { value: 0 },
        uHigh: { value: 0 },
        uBeatPulse: { value: 0 },
        uPointer: { value: new THREE.Vector2(0, 0) },
        uColorBg: { value: new THREE.Color('#050506') },
        uColorPrimary: { value: new THREE.Color('#ff8c24') },
        uColorSecondary: { value: new THREE.Color('#d9381e') },
        uColorAccent: { value: new THREE.Color('#fff1d6') },
        uAudioTexture: { value: audioTexture },
      },
    });
    this.bgMesh = new THREE.Mesh(bgGeo, this.bgMat);
    this.bgMesh.frustumCulled = false;
    this.bgMesh.renderOrder = -10;
    this.group.add(this.bgMesh);

    // 2. Real 3D instanced kinetic hexagonal portal frames rushing toward camera
    const frameGeo = new THREE.TorusGeometry(3.2, 0.042, 4, 6);
    this.framesMat = new THREE.MeshBasicMaterial({
      color: '#ff8c24',
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
    });
    this.framesMesh = new THREE.InstancedMesh(frameGeo, this.framesMat, this.frameCount);
    this.group.add(this.framesMesh);

    // 3. High-velocity light particles shooting through the corridor
    this.streakPositions = new Float32Array(this.streakCount * 3);
    for (let i = 0; i < this.streakCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.4 + Math.random() * 4.5;
      this.streakPositions[i * 3] = Math.cos(a) * r;
      this.streakPositions[i * 3 + 1] = Math.sin(a) * r;
      this.streakPositions[i * 3 + 2] = -Math.random() * 85;
    }
    this.streakGeo = new THREE.BufferGeometry();
    this.streakGeo.setAttribute('position', new THREE.BufferAttribute(this.streakPositions, 3));
    this.streakMat = new THREE.PointsMaterial({
      color: '#fff1d6',
      size: 0.14,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.streaks = new THREE.Points(this.streakGeo, this.streakMat);
    this.group.add(this.streaks);
  }

  public triggerCameraCut(): void {
    this.targetRoll += Math.PI * 0.5;
  }

  public resize(width: number, height: number, pixelRatio: number): void {
    this.bgMat.uniforms.uResolution.value.set(width * pixelRatio, height * pixelRatio);
  }

  public update(ctx: SceneUpdateContext, camera: THREE.PerspectiveCamera): void {
    const { time, delta, audio, palette, params, pointer } = ctx;

    const u = this.bgMat.uniforms;
    u.uTime.value = time * (0.65 + params.cameraSpeed * 0.35);
    u.uSub.value = audio.sub;
    u.uBass.value = audio.bass;
    u.uMid.value = audio.mid;
    u.uHigh.value = audio.high;
    u.uBeatPulse.value = audio.beatPulse;
    u.uPointer.value.copy(pointer);
    u.uColorBg.value.copy(palette.bg);
    u.uColorPrimary.value.copy(palette.primary);
    u.uColorSecondary.value.copy(palette.secondary);
    u.uColorAccent.value.copy(palette.accent);

    // Advance 3D kinetic frames along Z
    const speed = (14.0 + audio.bass * 16.0 + audio.beatPulse * 12.0) * Math.max(0.35, params.cameraSpeed);
    const totalDepth = this.frameCount * this.frameSpacing;
    this.travelZ = (this.travelZ + delta * speed) % totalDepth;

    this.framesMat.color.copy(palette.primary).lerp(palette.accent, audio.beatPulse * 0.35);
    this.framesMat.opacity = 0.32 + audio.mid * 0.32 + audio.beatPulse * 0.2;

    for (let i = 0; i < this.frameCount; i++) {
      let z = -(i * this.frameSpacing) + this.travelZ;
      if (z > 4.0) z -= totalDepth;

      const depthNorm = Math.max(0, Math.min(1, -z / totalDepth));
      const wobbleX = Math.sin(z * 0.14 + time * 1.2) * (0.9 + audio.mid * 0.8);
      const wobbleY = Math.cos(z * 0.11 - time * 0.9) * (0.65 + audio.bass * 0.6);

      this.dummy.position.set(wobbleX, wobbleY, z);
      this.dummy.rotation.set(0, 0, z * 0.08 + time * 0.45 + (i % 2 === 0 ? 0 : Math.PI / 6));
      const pulseScale = 0.85 + (1.0 - depthNorm) * 0.35 + audio.beatPulse * 0.18;
      this.dummy.scale.setScalar(pulseScale);
      this.dummy.updateMatrix();
      this.framesMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.framesMesh.instanceMatrix.needsUpdate = true;

    // Advance warp streaks
    const posAttr = this.streakGeo.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const streakSpeed = speed * 2.1;
    for (let i = 0; i < this.streakCount; i++) {
      let z = arr[i * 3 + 2] + delta * streakSpeed;
      if (z > 5) {
        z = -80 - Math.random() * 10;
      }
      arr[i * 3 + 2] = z;
    }
    posAttr.needsUpdate = true;
    this.streakMat.color.copy(palette.accent);
    this.streakMat.size = 0.12 + audio.high * 0.14;

    // Camera flight inside tunnel
    this.rollOffset += (this.targetRoll - this.rollOffset) * Math.min(1, delta * 5.0);
    camera.position.set(pointer.x * 1.1, pointer.y * 0.8, 4.2);
    camera.lookAt(pointer.x * 0.25, pointer.y * 0.2, -30);
    camera.rotation.z += this.rollOffset + Math.sin(time * 0.5) * 0.14;

    const targetFov = 68 + audio.beatPulse * 9.0 + audio.bass * 5.0;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, delta * 8);
      camera.updateProjectionMatrix();
    }
  }

  public dispose(): void {
    this.bgMesh.geometry.dispose();
    this.bgMat.dispose();
    this.framesMesh.geometry.dispose();
    this.framesMat.dispose();
    this.streakGeo.dispose();
    this.streakMat.dispose();
  }
}
