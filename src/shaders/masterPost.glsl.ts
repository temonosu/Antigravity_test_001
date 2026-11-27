import * as THREE from 'three';
import { GLSL_COMMON } from './noise.glsl';

export const MASTER_POST_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uBeatPulse: { value: 0 },
    uBass: { value: 0 },
    uGlitch: { value: 0 },
    uStrobe: { value: 0 },
    uZoom: { value: 0 },
    uKaleidoSegments: { value: 0 },
    uResolution: { value: new THREE.Vector2(1920, 1080) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    ${GLSL_COMMON}

    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uBeatPulse;
    uniform float uBass;
    uniform float uGlitch;
    uniform float uStrobe;
    uniform float uZoom;
    uniform float uKaleidoSegments;
    uniform vec2 uResolution;

    varying vec2 vUv;

    vec3 acesFilm(vec3 x) {
      const float a = 2.51;
      const float b = 0.03;
      const float c = 2.43;
      const float d = 0.59;
      const float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    vec2 applyKaleido(vec2 uv, float segments) {
      vec2 centered = uv - 0.5;
      float aspect = uResolution.x / max(1.0, uResolution.y);
      centered.x *= aspect;

      float r = length(centered);
      float a = atan(centered.y, centered.x);
      float segAngle = TAU / segments;
      a = mod(a, segAngle);
      a = abs(a - segAngle * 0.5);
      a += uTime * 0.08;

      vec2 outP = vec2(cos(a), sin(a)) * r;
      outP.x /= aspect;
      return clamp(outP + 0.5, 0.001, 0.999);
    }

    void main() {
      vec2 uv = vUv;

      // Subtle kick punch + manual zoom pad
      float zoomAmt = uZoom * 0.16 + uBeatPulse * 0.016;
      uv = (uv - 0.5) * (1.0 - zoomAmt) + 0.5;

      // Optional live polar kaleidoscope symmetry override
      if (uKaleidoSegments >= 2.0) {
        uv = applyKaleido(uv, uKaleidoSegments);
      }

      // Momentary VJ slice glitch distortion
      if (uGlitch > 0.01) {
        float sliceY = floor(uv.y * 28.0);
        float rnd = hash21(vec2(sliceY, floor(uTime * 24.0)));
        if (rnd > 0.55) {
          float shift = (rnd - 0.5) * 0.14 * uGlitch;
          uv.x = fract(uv.x + shift);
        }
        float microJitter = (hash21(vec2(uv.y * 120.0, uTime * 30.0)) - 0.5) * 0.02 * uGlitch;
        uv.x = clamp(uv.x + microJitter, 0.001, 0.999);
      }

      // Radial beat-reactive chromatic aberration (RGB split)
      vec2 dir = uv - 0.5;
      float dist = length(dir);
      float chromaStrength = (0.0016 + uBeatPulse * 0.006 + uGlitch * 0.02) * (0.35 + dist * 1.35);
      vec2 offset = normalize(dir + 0.0001) * chromaStrength;

      float r = texture2D(tDiffuse, clamp(uv + offset, 0.001, 0.999)).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, clamp(uv - offset, 0.001, 0.999)).b;
      vec3 col = vec3(r, g, b);

      // Subtle radial zoom blur streaks when Zoom FX is engaged
      if (uZoom > 0.02) {
        vec3 blurAccum = col;
        for (int i = 1; i <= 4; i++) {
          float s = float(i) * 0.014 * uZoom;
          blurAccum += texture2D(tDiffuse, clamp(uv - dir * s, 0.001, 0.999)).rgb;
        }
        col = mix(col, blurAccum / 5.0, 0.72 * uZoom);
      }

      // Strobe / high-contrast invert pulse
      if (uStrobe > 0.01) {
        float strobeOsc = step(0.45, fract(uTime * 18.0));
        vec3 invCol = vec3(1.0) - clamp(col, 0.0, 1.0);
        col = mix(col, mix(col * 1.85, invCol, strobeOsc * 0.75), uStrobe);
      }

      // ACES Filmic tone mapping preserves rich saturation & highlights
      col = acesFilm(col * 1.08);

      // Subtle analog film grain
      float grain = (hash21(gl_FragCoord.xy + fract(uTime * 47.0) * 100.0) - 0.5) * 0.028;
      col += grain;

      // Soft cinema vignette
      float vignette = smoothstep(1.12, 0.36, dist * 1.15);
      col *= mix(0.65, 1.0, vignette);

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};
