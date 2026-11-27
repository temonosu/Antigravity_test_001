import { GLSL_COMMON } from './noise.glsl';

export const TERRAIN_VERT = /* glsl */ `
${GLSL_COMMON}

uniform float uTime;
uniform float uBass;
uniform float uMid;
uniform float uBeatPulse;
uniform sampler2D uHistoryTexture;

varying vec2 vUv;
varying float vHeight;
varying float vDepth;
varying vec3 vWorldPos;

void main() {
  vUv = uv;

  // Symmetric frequency mapping across the canyon width (lows near center-shoulders, highs outer)
  float mirrorX = abs(uv.x - 0.5) * 2.0;
  float histSample = texture2D(uHistoryTexture, vec2(pow(mirrorX, 1.35), 1.0 - uv.y)).r;

  // Carve a cinematic valley along the center flight path
  float canyonProfile = smoothstep(0.06, 0.42, mirrorX);
  float ridges = fbm3(vec3(position.x * 0.14, position.z * 0.14 - uTime * 0.45, 1.3)) * 1.35;

  float elevation = (histSample * 5.8 + abs(ridges) * (1.2 + uBass * 0.8)) * (0.32 + canyonProfile * 1.15);
  elevation += histSample * uBeatPulse * 1.4;

  // Smooth fade at far horizon & near camera edge
  float edgeFade = smoothstep(0.0, 0.08, uv.y) * smoothstep(1.0, 0.88, uv.y);
  elevation *= edgeFade;

  vec3 pos = position;
  pos.y += elevation;

  vHeight = elevation;
  vDepth = uv.y;

  vec4 worldPos = modelMatrix * vec4(pos, 1.0);
  vWorldPos = worldPos.xyz;
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const TERRAIN_FRAG = /* glsl */ `
uniform float uTime;
uniform float uBass;
uniform float uHigh;
uniform float uBeatPulse;
uniform vec3 uColorBg;
uniform vec3 uColorPrimary;
uniform vec3 uColorSecondary;
uniform vec3 uColorAccent;
uniform float uWireOverlay;

varying vec2 vUv;
varying float vHeight;
varying float vDepth;
varying vec3 vWorldPos;

void main() {
  // Topographic elevation contour lines
  float contourFreq = 3.2;
  float contour = 1.0 - smoothstep(0.0, 0.12, abs(fract(vHeight * contourFreq) - 0.5));

  // Longitudinal scan grid moving toward camera
  float gridX = 1.0 - smoothstep(0.0, 0.055, abs(fract(vWorldPos.x * 0.5) - 0.5));
  float gridZ = 1.0 - smoothstep(0.0, 0.055, abs(fract(vWorldPos.z * 0.5 - uTime * 2.4) - 0.5));
  float grid = max(gridX, gridZ);

  float peakMask = smoothstep(0.7, 4.6, vHeight);
  float distFade = smoothstep(0.0, 0.15, vDepth) * smoothstep(1.0, 0.72, vDepth);

  vec3 surface = mix(uColorBg * 1.1, uColorSecondary * 0.45, peakMask);
  vec3 lineCol = mix(uColorSecondary, uColorPrimary, peakMask);
  vec3 hotPeak = mix(uColorPrimary, uColorAccent, smoothstep(2.4, 5.2, vHeight));

  vec3 color = surface;
  color += lineCol * grid * (0.28 + uBass * 0.45);
  color += hotPeak * contour * (0.65 + peakMask * 1.3 + uBeatPulse * 0.6);
  color += hotPeak * pow(peakMask, 2.2) * (0.8 + uHigh * 0.7);

  if (uWireOverlay > 0.5) {
    color = mix(uColorPrimary, uColorAccent, peakMask) * (0.35 + peakMask * 0.9);
  }

  // Atmospheric distance fog into background
  color = mix(uColorBg, color, distFade);

  gl_FragColor = vec4(color, uWireOverlay > 0.5 ? distFade * (0.18 + peakMask * 0.45) : 1.0);
}
`;

export const HORIZON_SUN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const HORIZON_SUN_FRAG = /* glsl */ `
${GLSL_COMMON}

uniform float uTime;
uniform float uBass;
uniform float uMid;
uniform float uBeatPulse;
uniform vec3 uColorPrimary;
uniform vec3 uColorSecondary;
uniform vec3 uColorAccent;
uniform sampler2D uAudioTexture;

varying vec2 vUv;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;

  // Radial plasma corona + sliced monolith eclipse bands
  float angleNorm = (atan(p.y, p.x) + PI) / TAU;
  float fft = sampleFFT(uAudioTexture, fract(angleNorm * 2.0));

  float discEdge = smoothstep(0.66 + uBeatPulse * 0.03, 0.62, r);
  float corona = exp(-abs(r - 0.64) * (11.0 - uBass * 2.5)) * (0.48 + fft * 0.65 + uBeatPulse * 0.35);

  // Sculptural horizontal architectural slices on lower half
  float sliceWave = sin((p.y - uTime * 0.08) * 38.0);
  float sliceCut = p.y < 0.16 ? smoothstep(-0.18, 0.22, sliceWave + (p.y + 0.55) * 0.8) : 1.0;

  vec3 sunGrad = mix(uColorSecondary, uColorPrimary, smoothstep(-0.62, 0.45, p.y));
  sunGrad = mix(sunGrad, uColorAccent, smoothstep(0.28, 0.78, p.y + uBeatPulse * 0.12) * 0.55);

  vec3 col = sunGrad * discEdge * sliceCut * (0.82 + uMid * 0.32);
  col += mix(uColorPrimary, uColorAccent, 0.35) * corona;

  float alpha = clamp(discEdge * sliceCut + corona * 0.85, 0.0, 1.0);
  gl_FragColor = vec4(col, alpha);
}
`;
