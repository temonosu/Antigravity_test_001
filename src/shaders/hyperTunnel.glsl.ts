import { GLSL_COMMON } from './noise.glsl';

export const HYPER_TUNNEL_BG_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.999, 1.0);
}
`;

export const HYPER_TUNNEL_BG_FRAG = /* glsl */ `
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

vec2 tunnelCenter(float z) {
  return vec2(
    sin(z * 0.11 + uTime * 0.45) * (0.75 + uMid * 0.35),
    cos(z * 0.09 - uTime * 0.38) * (0.55 + uBass * 0.28)
  );
}

float tunnelMap(vec3 p) {
  // Follow the serpentine tunnel centerline so camera always flies cleanly inside the void
  vec2 center = tunnelCenter(p.z);
  p.xy -= center;

  // Twist architectural cross-section along depth
  p.xy *= rot2(p.z * 0.065 + uTime * 0.18);

  // Octagonal cathedral corridor
  vec2 q = abs(p.xy);
  float oct = max(max(q.x, q.y), (q.x + q.y) * 0.7071);

  // Carve protruding architectural ribs periodically along Z (never blocking center)
  float ribPulse = smoothstep(0.14, 0.0, abs(fract(p.z * 0.28) - 0.5));
  float angle = atan(p.y, p.x);
  float flutes = sin(angle * 8.0) * 0.14;

  float radius = 3.4 - ribPulse * 0.34 - uSub * 0.25 - uBeatPulse * 0.12 + flutes;
  return radius - oct;
}

vec3 tunnelNormal(vec3 p) {
  const vec2 e = vec2(0.01, -0.01);
  return normalize(
    e.xyy * tunnelMap(p + e.xyy) +
    e.yyx * tunnelMap(p + e.yyx) +
    e.yxy * tunnelMap(p + e.yxy) +
    e.xxx * tunnelMap(p + e.xxx)
  );
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution.xy) / uResolution.y;

  float travel = uTime * 5.8;
  vec2 camCenter = tunnelCenter(travel);
  vec3 ro = vec3(camCenter.x + uPointer.x * 0.55, camCenter.y + uPointer.y * 0.4, travel);

  vec2 lookAhead = tunnelCenter(travel + 6.0);
  vec3 fwd = normalize(vec3(lookAhead.x - ro.x, lookAhead.y - ro.y, 6.0));
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), fwd));
  vec3 up = cross(fwd, right);

  vec3 rd = normalize(fwd * (1.08 - uBeatPulse * 0.1) + right * uv.x + up * uv.y);

  float t = 0.0;
  float glow = 0.0;
  bool hit = false;
  vec3 hitPos = ro;

  for (int i = 0; i < 48; i++) {
    vec3 p = ro + rd * t;
    float d = tunnelMap(p);
    glow += 0.0045 / (0.12 + abs(d) * 3.5);
    if (d < 0.015) {
      hit = true;
      hitPos = p;
      break;
    }
    t += clamp(d * 0.82, 0.06, 1.6);
    if (t > 44.0) break;
  }

  vec3 col = uColorBg;

  if (hit) {
    vec3 n = tunnelNormal(hitPos);
    vec2 localXY = hitPos.xy - tunnelCenter(hitPos.z);
    float angleNorm = (atan(localXY.y, localXY.x) + PI) / TAU;
    float fft = sampleFFT(uAudioTexture, fract(angleNorm * 2.0));

    // Crisp architectural light rings & longitudinal rail strips
    float zRing = smoothstep(0.955, 0.997, abs(sin(hitPos.z * 1.15)));
    float angRail = smoothstep(0.97, 0.998, abs(sin(atan(localXY.y, localXY.x) * 4.0 + hitPos.z * 0.26)));
    float fresnel = pow(1.0 - max(dot(n, -rd), 0.0), 2.5);
    float depthFade = exp(-t * 0.085);

    vec3 darkWall = uColorBg + uColorSecondary * (0.045 + fresnel * 0.14);
    vec3 ringLight = mix(uColorSecondary, uColorPrimary, 0.75) * zRing * (0.72 + uBass * 0.65 + fft * 0.65);
    vec3 railLight = mix(uColorPrimary, uColorAccent, 0.55) * angRail * (0.58 + uMid * 0.65 + uBeatPulse * 0.5);

    col = mix(uColorBg, darkWall + ringLight + railLight, depthFade);
  }

  // Controlled volumetric tunnel mist + distant reactor vanishing point
  col += mix(uColorSecondary, uColorPrimary, 0.6) * min(glow, 0.85) * (0.12 + uBass * 0.18);

  float vanish = exp(-length(uv) * (6.2 - uBeatPulse * 1.1));
  col += mix(uColorPrimary, uColorAccent, 0.5) * vanish * (0.24 + uHigh * 0.4 + uBeatPulse * 0.3);

  gl_FragColor = vec4(col, 1.0);
}
`;
