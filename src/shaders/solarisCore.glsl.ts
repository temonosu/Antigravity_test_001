import { GLSL_COMMON } from './noise.glsl';

export const SOLARIS_CORE_VERT = /* glsl */ `
${GLSL_COMMON}

uniform float uTime;
uniform float uSub;
uniform float uBass;
uniform float uMid;
uniform float uHigh;
uniform float uBeatPulse;
uniform sampler2D uAudioTexture;

varying vec3 vNormal;
varying vec3 vWorldPos;
varying float vDisp;
varying float vAudioSample;

void main() {
  vec3 dir = normalize(position);
  float lat = acos(clamp(dir.y, -1.0, 1.0)) / PI;
  float lon = (atan(dir.z, dir.x) + PI) / TAU;

  float fftBand = sampleFFT(uAudioTexture, lat * 0.65);
  float waveVal = sampleWave(uAudioTexture, lon);

  vec3 flow = dir * (1.85 + uMid * 0.75) + vec3(uTime * 0.28, -uTime * 0.22, uTime * 0.19);
  float n1 = fbm3(flow);
  float n2 = snoise(dir * 4.8 - vec3(0.0, uTime * 0.85, 0.0));

  float spikes = pow(abs(n1), 1.4) * (0.42 + uBass * 0.95 + uBeatPulse * 0.55);
  float ripple = n2 * (0.1 + uHigh * 0.38) + waveVal * (0.06 + uMid * 0.18);
  float radialPulse = 1.0 + uSub * 0.2 + uBeatPulse * 0.12;

  float disp = spikes + ripple + fftBand * 0.32;
  vec3 newPos = position * radialPulse + dir * disp;

  vDisp = disp;
  vAudioSample = fftBand;
  vNormal = normalize(mat3(modelMatrix) * normal);

  vec4 worldPosition = modelMatrix * vec4(newPos, 1.0);
  vWorldPos = worldPosition.xyz;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

export const SOLARIS_CORE_FRAG = /* glsl */ `
uniform float uTime;
uniform float uBass;
uniform float uMid;
uniform float uHigh;
uniform float uBeatPulse;
uniform vec3 uColorPrimary;
uniform vec3 uColorSecondary;
uniform vec3 uColorAccent;
uniform vec3 uColorBg;

varying vec3 vNormal;
varying vec3 vWorldPos;
varying float vDisp;
varying float vAudioSample;

void main() {
  // Sculptural liquid-metal surface normal aligned cleanly in world space
  vec3 smoothN = normalize(vNormal);
  vec3 dpdx = dFdx(vWorldPos);
  vec3 dpdy = dFdy(vWorldPos);
  vec3 geoNormal = normalize(cross(dpdx, dpdy));
  if (dot(geoNormal, smoothN) < 0.0) geoNormal = -geoNormal;

  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  vec3 N = normalize(mix(smoothN, geoNormal, 0.78));

  float ndv = max(dot(N, viewDir), 0.0);
  float fresnel = pow(1.0 - ndv, 3.0);

  // Two contrasting key lights for metallic sculptural depth
  vec3 lightDir1 = normalize(vec3(sin(uTime * 0.7) * 5.0, 4.0, cos(uTime * 0.7) * 5.0));
  vec3 lightDir2 = normalize(vec3(-4.0, -3.0, 3.0));

  float diff1 = max(dot(N, lightDir1), 0.0);
  float diff2 = max(dot(N, lightDir2), 0.0);
  vec3 halfVec1 = normalize(lightDir1 + viewDir);
  float spec = pow(max(dot(N, halfVec1), 0.0), 48.0);

  // Dark volcanic obsidian base with razor-sharp molten ridges & audio contour veins
  float ridge = smoothstep(0.42, 1.08, vDisp);
  float vein = smoothstep(0.86, 0.985, abs(sin(vDisp * 16.0 - uTime * 2.2)));

  vec3 baseObsidian = uColorBg * 0.8 + uColorSecondary * (0.05 + diff1 * 0.22 + diff2 * 0.08);
  vec3 moltenRidge = mix(uColorSecondary, uColorPrimary, ridge) * ridge * (0.58 + uBass * 0.5);
  vec3 contourGlow = mix(uColorPrimary, uColorAccent, 0.35) * vein * (0.45 + uMid * 0.6) * smoothstep(0.16, 0.82, vDisp);
  vec3 rimGlow = mix(uColorPrimary, uColorAccent, clamp(vAudioSample * 0.55 + uBeatPulse * 0.35, 0.0, 1.0)) * fresnel * (1.15 + uBeatPulse * 0.85);
  vec3 specGlint = uColorAccent * spec * (0.75 + uHigh * 0.9);

  vec3 color = baseObsidian + moltenRidge + contourGlow + rimGlow + specGlint;
  gl_FragColor = vec4(color, 1.0);
}
`;

export const SOLARIS_PARTICLES_VERT = /* glsl */ `
${GLSL_COMMON}

attribute float aSeed;
attribute float aRadius;
attribute float aAngle;

uniform float uTime;
uniform float uBass;
uniform float uMid;
uniform float uHigh;
uniform float uBeatPulse;
uniform float uPixelRatio;
uniform sampler2D uAudioTexture;

varying float vEnergy;
varying float vSeed;

void main() {
  float fft = sampleFFT(uAudioTexture, fract(aSeed * 1.73));
  float speed = 0.22 + aSeed * 0.35 + uMid * 0.3;
  float angle = aAngle + uTime * speed * (aSeed > 0.5 ? 1.0 : -1.0);

  float r = aRadius * (1.0 + uBass * 0.35 + uBeatPulse * 0.2 + fft * 0.5);
  vec3 p = vec3(
    cos(angle) * r,
    position.y * (1.0 + uMid * 0.45) + sin(uTime * 1.4 + aSeed * 25.0) * (0.4 + fft * 0.95),
    sin(angle) * r
  );

  float twist = p.y * 0.18 + uTime * 0.15;
  p.xz *= rot2(twist);

  float n = snoise(p * 0.22 + vec3(0.0, uTime * 0.35, 0.0));
  p += normalize(p + 0.001) * n * (0.55 + uHigh * 1.0);

  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  float dist = max(1.0, -mvPosition.z);

  float baseSize = mix(5.0, 16.0, pow(aSeed, 2.4));
  gl_PointSize = baseSize * (0.65 + fft * 1.0 + uBeatPulse * 0.4) * uPixelRatio / dist;

  vEnergy = clamp(fft * 0.9 + uBeatPulse * 0.3, 0.0, 1.1);
  vSeed = aSeed;

  gl_Position = projectionMatrix * mvPosition;
}
`;

export const SOLARIS_PARTICLES_FRAG = /* glsl */ `
uniform vec3 uColorPrimary;
uniform vec3 uColorSecondary;
uniform vec3 uColorAccent;

varying float vEnergy;
varying float vSeed;

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float d = length(uv);
  if (d > 0.5) discard;

  float core = smoothstep(0.5, 0.05, d);
  float spark = pow(core, 3.0);

  vec3 col = mix(uColorSecondary, uColorPrimary, smoothstep(0.15, 0.85, vSeed));
  col = mix(col, uColorAccent, clamp(vEnergy * 0.45, 0.0, 1.0));

  float alpha = spark * (0.16 + vEnergy * 0.36);
  gl_FragColor = vec4(col * (0.55 + vEnergy * 0.45), alpha);
}
`;

export const SOLARIS_RING_VERT = /* glsl */ `
${GLSL_COMMON}

uniform float uTime;
uniform float uRingIndex;
uniform float uBass;
uniform float uMid;
uniform float uBeatPulse;
uniform sampler2D uAudioTexture;

varying float vWave;
varying float vAngleNorm;

void main() {
  float angle = atan(position.y, position.x);
  float normAngle = (angle + PI) / TAU;
  float fft = sampleFFT(uAudioTexture, fract(normAngle * 2.0 + uRingIndex * 0.17));
  float wave = sampleWave(uAudioTexture, normAngle);

  vec3 pos = position;
  float radialPush = 1.0 + fft * (0.18 + uBass * 0.24) + uBeatPulse * 0.08;
  pos.xy *= radialPush;
  pos.z += wave * (0.35 + uMid * 0.85) + sin(angle * 6.0 + uTime * 2.5 + uRingIndex) * 0.12;

  vWave = fft;
  vAngleNorm = normAngle;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

export const SOLARIS_RING_FRAG = /* glsl */ `
uniform vec3 uColorPrimary;
uniform vec3 uColorSecondary;
uniform vec3 uColorAccent;
uniform float uBeatPulse;

varying float vWave;
varying float vAngleNorm;

void main() {
  vec3 col = mix(uColorSecondary, uColorPrimary, clamp(vWave * 1.3, 0.0, 1.0));
  col = mix(col, uColorAccent, smoothstep(0.6, 0.95, vWave + uBeatPulse * 0.3));
  float alpha = 0.25 + vWave * 0.65;
  gl_FragColor = vec4(col * (0.8 + vWave * 0.7), alpha);
}
`;
