import { GLSL_COMMON } from './noise.glsl';

export const FRACTAL_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const FRACTAL_FRAG = /* glsl */ `
${GLSL_COMMON}

uniform float uTime;
uniform vec2 uResolution;
uniform float uSub;
uniform float uBass;
uniform float uMid;
uniform float uHigh;
uniform float uBeatPulse;
uniform vec2 uPointer;
uniform vec3 uColorBg;
uniform vec3 uColorPrimary;
uniform vec3 uColorSecondary;
uniform vec3 uColorAccent;
uniform sampler2D uAudioTexture;

varying vec2 vUv;

// Iterated folded geometric cathedral SDF with guaranteed open flight corridor
vec2 fractalMap(vec3 p) {
  // Carve an open central cylindrical corridor along Z so camera never clips inside geometry
  float corridor = -(length(p.xy) - (1.05 + uSub * 0.15));

  // Infinite domain repetition in 3D space
  vec3 q = p;
  q.z = mod(q.z + 2.5, 5.0) - 2.5;
  q.xy = mod(q.xy + 3.0, 6.0) - 3.0;

  float scale = 1.0;
  float orbitTrap = 1e6;

  float foldA = 0.42 + sin(uTime * 0.23) * 0.18 + uMid * 0.18;
  float foldB = 0.31 + cos(uTime * 0.19) * 0.16 + uBass * 0.16;
  vec3 offset = vec3(1.18 + uSub * 0.1, 1.05 + uBeatPulse * 0.06, 1.12);

  for (int i = 0; i < 5; i++) {
    q = abs(q) - offset;
    if (q.x < q.y) q.xy = q.yx;
    if (q.x < q.z) q.xz = q.zx;
    if (q.y < q.z) q.yz = q.zy;

    q.xy *= rot2(foldA);
    q.yz *= rot2(foldB);

    float k = 1.68;
    q = q * k - vec3(0.45, 0.52, 0.36) * (k - 1.0);
    scale *= k;

    orbitTrap = min(orbitTrap, length(q.xy));
  }

  vec3 b = abs(q) - vec3(0.75);
  float dBox = length(max(b, 0.0)) + min(max(b.x, max(b.y, b.z)), 0.0);
  float dFractal = (dBox - 0.03) / scale;

  float d = max(dFractal, corridor);
  return vec2(d, clamp(orbitTrap * 0.45, 0.0, 1.0));
}

vec3 calcNormal(vec3 p) {
  const vec2 e = vec2(0.004, -0.004);
  return normalize(
    e.xyy * fractalMap(p + e.xyy).x +
    e.yyx * fractalMap(p + e.yyx).x +
    e.yxy * fractalMap(p + e.yxy).x +
    e.xxx * fractalMap(p + e.xxx).x
  );
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution.xy) / uResolution.y;

  // Camera glides smoothly down the open fractal cathedral axis
  vec3 ro = vec3(
    sin(uTime * 0.42) * 0.32 + uPointer.x * 0.35,
    cos(uTime * 0.35) * 0.28 + uPointer.y * 0.28,
    uTime * 2.1
  );
  vec3 rd = normalize(vec3(uv, 1.12 - uBeatPulse * 0.1));
  rd.xy *= rot2(uTime * 0.15 + uBeatPulse * 0.05);
  rd.xz *= rot2(sin(uTime * 0.25) * 0.18);

  float t = 0.0;
  float glow = 0.0;
  bool hit = false;
  vec2 res = vec2(0.0);

  for (int i = 0; i < 52; i++) {
    vec3 p = ro + rd * t;
    res = fractalMap(p);
    float d = res.x;
    glow += 0.0038 / (0.07 + abs(d) * 5.0);
    if (d < 0.004) {
      hit = true;
      break;
    }
    t += clamp(d * 0.88, 0.02, 0.9);
    if (t > 20.0) break;
  }

  vec3 col = uColorBg;
  float fftMid = sampleFFT(uAudioTexture, clamp(length(uv) * 0.75, 0.0, 1.0));

  if (hit) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p);
    vec3 lightDir = normalize(vec3(0.5, 0.7, -0.6));
    float diff = max(dot(n, lightDir), 0.0);
    float fresnel = pow(1.0 - max(dot(n, -rd), 0.0), 2.8);
    float spec = pow(max(dot(reflect(-lightDir, n), -rd), 0.0), 32.0);
    float ao = exp(-float(t) * 0.06);

    // Dark sculpted metallic fractal facets with luminous orbit-trap edges
    vec3 facetCol = mix(uColorBg + uColorSecondary * 0.14, uColorSecondary * 0.55, diff);
    vec3 edgeGlow = mix(uColorSecondary, uColorPrimary, res.y) * fresnel * (0.85 + fftMid * 0.8 + uBeatPulse * 0.55);
    vec3 specLight = uColorAccent * spec * (0.55 + uHigh * 0.7);

    float fog = exp(-t * 0.16);
    col = mix(uColorBg, (facetCol + edgeGlow + specLight) * ao, fog);
  }

  // Controlled volumetric inner glow along fractal crevices
  vec3 volCol = mix(uColorSecondary, uColorPrimary, clamp(0.45 + uMid * 0.5, 0.0, 1.0));
  col += volCol * min(glow, 1.35) * (0.34 + uBass * 0.42 + uBeatPulse * 0.35);

  gl_FragColor = vec4(col, 1.0);
}
`;
