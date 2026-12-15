/*
 * Kuts & Kurls — scroll-driven strand sculpture (three.js)
 *
 * The sculpture is a head of hair: ~150 gold strands drawn as tapered
 * ribbons. Every element on the page with a data-stage="…" attribute is a
 * keyframe. As the reader scrolls from one keyframe to the next, the hair goes
 * through what that part of the page describes — the salon visit:
 *
 *   arrive   long, slightly frizzy hair falls from the crown
 *   consult  strands fan out and a ring travels along them (condition check)
 *   cut      a blade line crosses; ends fade and the clippings fall
 *   colour   dye travels root to tip; some strands lift into highlights
 *   curl     ends coil first, then the full length (perm)
 *   care     frizz settles and a sheen runs down the hair (treatment)
 *   beauty   the strands regroup as lashes, a lower lash line and a brow
 *   compare  left half keeps every step, right half loses them
 *   ledger   one gold line per menu, drawn from its lowest to highest price
 *   visit    the strands gather into a map pin over the salon
 *
 * All morphing happens in the vertex shader, so a scroll only updates a few
 * uniforms. Reduced-motion users get still frames that change per section.
 */
import {
  WebGLRenderer,
  Scene,
  PerspectiveCamera,
  Group,
  BufferGeometry,
  BufferAttribute,
  ShaderMaterial,
  Mesh,
  Points,
  Line,
  LineLoop,
  Vector2,
  AdditiveBlending,
  DoubleSide,
} from "./vendor/three.min.js";

/* ------------------------------------------------------------------ */
/* Stage presets                                                       */
/* ------------------------------------------------------------------ */

const BASE = {
  fan: 0, scan: 0, cut: 0, dye: 0, curl: 0, frizz: 0.7, sheen: 0,
  lash: 0, ledger: 0, pin: 0, split: 0,
  dim: 1, mdim: 0.7, x: 0.4, rot: 0, tilt: 0,
};

const PRESETS = {
  // Home: the visit, in order. Each step keeps what the previous ones did.
  arrive: { frizz: 0.8, x: 0.36, rot: -0.18, mdim: 0.8 },
  consult: { fan: 1, scan: 1, frizz: 0.95, rot: 0.1 },
  cut: { cut: 1, frizz: 0.55, rot: 0.3 },
  colour: { cut: 1, dye: 1, frizz: 0.45, rot: -0.25 },
  curl: { cut: 1, dye: 1, curl: 1, frizz: 0.3, rot: 0.55, tilt: 0.08 },
  care: { cut: 1, dye: 1, curl: 0.4, frizz: 0, sheen: 1, rot: -0.35 },
  beauty: { cut: 1, dye: 1, lash: 1, frizz: 0, sheen: 0.5, rot: 0.05 },
  compare: { cut: 1, dye: 1, curl: 0.35, split: 1, frizz: 0, sheen: 0.5, x: 0.43, rot: 0 },
  ledger: { cut: 1, dye: 1, ledger: 1, frizz: 0, rot: -0.12 },
  "ledger-dim": { cut: 1, dye: 1, ledger: 1, frizz: 0, x: 0, rot: 0, dim: 0.15, mdim: 0.9 },
  visit: { cut: 1, dye: 1, pin: 1, frizz: 0 },
  "visit-dim": { cut: 1, dye: 1, pin: 1, frizz: 0, dim: 0.2, mdim: 1 },
  // Inner pages
  inspect: { fan: 1, scan: 1, frizz: 0.6, dim: 0.6, mdim: 0.6 },
  "inspect-dim": { fan: 1, scan: 1, frizz: 0.6, dim: 0.22, mdim: 0.8 },
  frizz: { frizz: 1.15, rot: 0.1 },
  sleek: { frizz: 0, sheen: 1, rot: -0.2 },
  perm: { curl: 1, frizz: 0.12, sheen: 0.45, rot: 0.5, tilt: 0.06 },
  "cut-only": { cut: 1, frizz: 0.3, rot: 0.25 },
  "curl-only": { cut: 1, curl: 1, frizz: 0.2, rot: 0.5 },
  "care-only": { cut: 1, dye: 1, curl: 0.6, frizz: 0, sheen: 1, rot: -0.3 },
  quiet: { frizz: 0.4, dim: 0.3 },
};

const KEYS = Object.keys(BASE);

// Menu price ranges (SGD), in menu order. Replaced by the live menu when the
// page has one, so the chart always matches the published prices.
const DEFAULT_RANGES = [
  [20, 48], [68, 198], [118, 328], [68, 358], [48, 588], [38, 78], [48, 68],
  [38, 98], [20, 68], [20, 68], [60, 73], [15, 48], [3, 100],
];

const CUT_LEN = 0.58; // the share of each strand that is kept after the cut

/* ------------------------------------------------------------------ */
/* Shaders                                                             */
/* ------------------------------------------------------------------ */

const STRAND_VERT = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime;
uniform float uMotion;
uniform vec2 uRes;
uniform float uPx;
uniform float uSegs;
uniform float uN;
uniform float uFan;
uniform float uScan;
uniform float uCut;
uniform float uCutLen;
uniform float uDye;
uniform float uCurl;
uniform float uFrizz;
uniform float uSheen;
uniform float uLash;
uniform float uLedger;
uniform float uPin;
uniform float uSplit;
uniform float uDim;
uniform vec2 uRanges[13];

varying vec3 vColor;
varying float vAlpha;
varying float vSide;
varying float vW;
varying float vWg;

#define PI 3.141592653589793
#define TAU 6.283185307179586

float sq(float x) { return x * x; }

float gU; float gR1; float gR2; float gR3; float gA; float gL;
float gTCut; float gTVis; float gIsCut; float gDx; float gRight;
vec3 gRoot; vec3 gDir;

void setupStrand() {
  gU = aSeed.x; gR1 = aSeed.y; gR2 = aSeed.z; gR3 = aSeed.w;
  gA = (gU - 0.5) * 2.3 + (gR1 - 0.5) * 0.06;
  gRoot = vec3(sin(gA) * 0.6, 1.42 + 0.08 * cos(gA) + (gR2 - 0.5) * 0.05,
               cos(gA) * 0.32 - 0.08 + (gR3 - 0.5) * 0.12);
  gL = 2.95 * (0.93 + 0.07 * gR1);
  gDir = normalize(vec3(sin(gA) * 0.34, -1.0, cos(gA) * 0.10));
  float xs = gRoot.x + gDir.x * gL * uCutLen + sin(gA) * 0.2;
  float blade = mix(-1.75, 1.75, uCut);
  gDx = blade - xs;
  gIsCut = step(0.0, gDx) * step(0.0005, uCut);
  gTCut = mix(1.0, uCutLen, gIsCut);
  gRight = step(0.5, gU);
  // In the comparison the right half has uneven ends.
  gTVis = gTCut * mix(1.0, 0.78 + 0.5 * gR3, uSplit * gRight);
}

vec3 hairAt(float t) {
  float tv = clamp(t / gTCut, 0.0, 1.2);
  float Lc = gL * (1.0 - 0.28 * uCurl);
  vec3 p = gRoot + gDir * Lc * t;
  p.x += sin(gA) * 0.2 * smoothstep(0.0, 0.4, t);
  // consult: the hair is lifted and fanned out to be looked at
  float phi = (gU - 0.5) * 2.7;
  vec3 pf = vec3(sin(phi) * 0.06, 1.05, (gR2 - 0.5) * 0.08)
          + vec3(sin(phi), -cos(phi), (gR3 - 0.5) * 0.35) * gL * 0.6 * t;
  p = mix(p, pf, uFan);
  // sway
  float sw = uMotion * t * t;
  p.x += sin(uTime * 0.7 + gR1 * TAU + t * 2.4) * 0.07 * sw;
  p.z += cos(uTime * 0.55 + gR2 * TAU + t * 1.9) * 0.05 * sw;
  // perm: the ends coil first, then the whole length
  // neighbouring strands share a phase, so they coil together as ringlets
  float ck = smoothstep(0.03, 0.3, tv) * clamp(uCurl * 1.6 - (1.0 - tv) * 0.6, 0.0, 1.0);
  float rl = floor(gU * 28.0);
  float rh = fract(sin(rl * 12.9898 + 4.1) * 43758.5453);
  float R = 0.14 * (0.8 + 0.4 * rh) * ck;
  float w = TAU * (2.4 + 0.9 * rh) * tv + rh * TAU + (gR1 - 0.5) * 0.5;
  p.x += R * cos(w) + sin(gA) * 0.25 * uCurl * tv + (gR2 - 0.5) * 0.04 * ck;
  p.z += R * sin(w);
  // frizz (and the unkept half of the comparison)
  float fz = uFrizz + uSplit * gRight * 1.3;
  vec3 fr = vec3(sin(t * 41.0 + gR1 * 60.0), sin(t * 37.0 + gR2 * 50.0 + 1.3), sin(t * 29.0 + gR3 * 40.0 + 2.1))
          + 0.5 * vec3(sin(t * 83.0 + gR3 * 31.0), sin(t * 71.0 + gR1 * 17.0), sin(t * 97.0 + gR2 * 23.0));
  p += fr * 0.032 * fz * smoothstep(0.08, 0.7, t);
  p.x += uSplit * gRight * (gR1 - 0.5) * 0.4 * t;
  p.y += uSplit * gRight * (gR2 - 0.5) * 0.25 * t;
  return p;
}

vec3 lashAt(float t) {
  float tv = clamp(t / gTCut, 0.0, 1.0);
  float s = fract(gU * uN * 0.6180339 + 0.11);
  float g = fract(gU * uN * 0.7548777 + 0.31);
  vec3 p;
  if (g < 0.58) {
    // upper lashes along the lid, curling up and back
    float a = (s - 0.5) * 2.1;
    vec3 base = vec3(1.12 * sin(a), 0.30 * cos(a * 1.3) - 0.02, 0.28 * cos(a));
    float len = 0.46 * (0.45 + 0.55 * sin(PI * clamp(s * 0.85 + 0.15, 0.0, 1.0))) * (0.85 + 0.3 * gR1);
    vec3 n = normalize(vec3(sin(a) * 0.95, 1.0, 0.5));
    p = base + n * len * tv;
    p.x += sin(a) * 0.22 * len * tv * tv;
    p.y += 0.12 * len * tv * tv;
    p.z -= 0.6 * len * tv * tv;
  } else if (g < 0.78) {
    // lower lash line
    float a = (s - 0.5) * 1.9;
    vec3 base = vec3(sin(a), -0.24 * cos(a * 1.25) - 0.02, 0.26 * cos(a));
    float len = 0.17 * (0.5 + 0.5 * sin(PI * s)) * (0.8 + 0.4 * gR1);
    vec3 n = normalize(vec3(sin(a) * 0.8, -1.0, 0.3));
    p = base + n * len * tv;
  } else {
    // brow
    vec3 base = vec3(mix(-1.15, 1.2, s), 0.84 + 0.2 * sin((s * 0.8 + 0.12) * PI) + (gR2 - 0.5) * 0.07, 0.15);
    vec3 d = normalize(vec3(0.9, mix(0.75, -0.25, s), 0.0));
    p = base + d * 0.2 * (0.7 + 0.6 * gR1) * tv;
  }
  return p + vec3(0.0, -0.05, 0.0);
}

vec3 ledgerAt(float t) {
  float tv = clamp(t / gTCut, 0.0, 1.0);
  float row = min(floor(gU * 13.0), 12.0);
  float j = fract(gU * 13.0);
  vec2 r = uRanges[int(row)];
  float x = mix(r.x, r.y, tv);
  float y = mix(1.2, -1.2, row / 12.0) + (j - 0.5) * 0.045;
  y += sin(x * 3.0 + uTime * 0.6 * uMotion + row) * 0.008;
  return vec3(x, y, (gR2 - 0.5) * 0.12);
}

vec3 pinAt(float t) {
  float tv = clamp(t / gTCut, 0.0, 1.0);
  float spin = uTime * 0.25 * uMotion;
  float c = cos(spin);
  float s = sin(spin);
  if (gR3 > 0.86) {
    float th = tv * TAU + gR1 * 0.2;
    float rr = 0.2 + (gR2 - 0.5) * 0.02;
    vec2 q = vec2(rr * cos(th), 0.42 + rr * sin(th));
    return vec3(q.x * c, q.y, q.x * s);
  }
  float phi = gU * TAU + spin;
  float y = mix(-1.3, 1.1, tv);
  float r = 0.66 * sin(PI * pow(tv, 1.6));
  return vec3(r * cos(phi), y, r * sin(phi));
}

vec3 shapeAt(float t) {
  float wS = uLash + uLedger + uPin;
  float wH = clamp(1.0 - wS, 0.0, 1.0);
  vec3 p = vec3(0.0);
  if (wH > 0.0005) p += hairAt(t) * wH;
  if (uLash > 0.0005) p += lashAt(t) * uLash;
  if (uLedger > 0.0005) p += ledgerAt(t) * uLedger;
  if (uPin > 0.0005) p += pinAt(t) * uPin;
  // a loose swirl while one form turns into another
  float m = clamp((wS * wH + uLash * uLedger + uLedger * uPin + uLash * uPin) * 4.0, 0.0, 1.0);
  p += vec3(sin(t * 5.0 + gR1 * TAU), cos(t * 4.0 + gR2 * TAU), sin(t * 3.0 + gR3 * TAU)) * 0.28 * m;
  return p;
}

void main() {
  float t = position.x;
  float side = position.y;
  setupStrand();

  float dt = 1.0 / uSegs;
  bool fwd = t < 1.0 - 0.5 * dt;
  float t1 = fwd ? t + dt * 0.5 : t - dt * 0.5;
  vec3 p0 = shapeAt(t);
  vec3 p1 = shapeAt(t1);
  vec4 c0 = projectionMatrix * modelViewMatrix * vec4(p0, 1.0);
  vec4 c1 = projectionMatrix * modelViewMatrix * vec4(p1, 1.0);
  vec2 s0 = c0.xy / c0.w * uRes * 0.5;
  vec2 s1 = c1.xy / c1.w * uRes * 0.5;
  vec2 d = fwd ? s1 - s0 : s0 - s1;
  float len = length(d);
  vec2 n = len > 1e-4 ? vec2(-d.y, d.x) / len : vec2(0.0, 1.0);

  float tvc = clamp(t / gTCut, 0.0, 1.0);
  float wpx = uPx * mix(1.8, 0.45, tvc) * (0.8 + 0.4 * gR1);
  wpx = mix(wpx, uPx * 1.1, uLedger);
  float W = max(wpx, 1.0) + 1.0;
  c0.xy += n * side * W * 0.5 / (uRes * 0.5) * c0.w;
  gl_Position = c0;
  vSide = side;
  vW = wpx;
  vWg = W;

  // colour: natural antique gold, then dye from root to tip
  vec3 natural = vec3(0.62, 0.48, 0.27);
  vec3 dyed = mix(vec3(0.24, 0.14, 0.05), vec3(0.93, 0.68, 0.30), smoothstep(0.0, 0.5, tvc));
  dyed = mix(dyed, vec3(1.0, 0.91, 0.70), smoothstep(0.5, 1.0, tvc));
  dyed = mix(dyed, vec3(1.0, 0.96, 0.85), step(0.8, gR2) * smoothstep(0.06, 0.3, tvc));
  float front = uDye * 1.35 - 0.2;
  vec3 col = mix(natural, dyed, 1.0 - smoothstep(front - 0.12, front, tvc));
  col += vec3(1.0, 0.78, 0.4) * exp(-sq((tvc - front) / 0.035)) * sin(PI * clamp(uDye, 0.0, 1.0)) * 0.9;

  float alpha = 0.42;
  // consult: a ring travels outward along the fanned strands
  float ring = uMotion > 0.5 ? fract(uTime * 0.16) : 0.55;
  col += vec3(1.0, 0.95, 0.8) * exp(-sq((t - ring) / 0.02)) * uScan * 1.4;
  // care: shine
  float sp = fract(uTime * 0.09 * uMotion + gU * 0.55 + 0.3) * 1.5 - 0.25;
  col *= 1.0 + 0.3 * uSheen;
  col += vec3(1.0, 0.93, 0.78) * exp(-sq((tvc - sp) / 0.07)) * uSheen * 0.8;
  // compare: the right half is dull
  float dull = uSplit * gRight;
  float lum = dot(col, vec3(0.3, 0.59, 0.11));
  col = mix(col, vec3(lum) * vec3(0.62, 0.6, 0.56), dull);
  alpha *= 1.0 - 0.45 * dull;
  // lashes, ledger and pin read as pure gold
  col = mix(col, mix(vec3(0.85, 0.63, 0.3), vec3(1.0, 0.9, 0.68), tvc), clamp(uLedger + uPin, 0.0, 1.0) * 0.6);
  col = mix(col, mix(vec3(0.55, 0.4, 0.2), vec3(1.0, 0.88, 0.6), tvc), uLash * 0.5);

  alpha *= smoothstep(0.0, 0.03, tvc) * (1.0 - 0.55 * smoothstep(0.75, 1.0, tvc));
  // cut ends fade as the blade passes them
  float sn = gIsCut * step(gTVis + 0.0001, t);
  alpha *= 1.0 - sn * smoothstep(0.0, 0.22, gDx);
  alpha *= uDim;
  vColor = col;
  vAlpha = alpha;
}
`;

const STRAND_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
varying float vSide;
varying float vW;
varying float vWg;
void main() {
  float d = abs(vSide) * vWg * 0.5;
  float cov = clamp(vW * 0.5 + 0.5 - d, 0.0, 1.0) * min(vW, 1.0);
  float a = vAlpha * cov;
  if (a < 0.002) discard;
  gl_FragColor = vec4(vColor, a);
}
`;

const CLIP_VERT = /* glsl */ `
attribute vec4 aSeed;
uniform float uCut;
uniform float uPx;
uniform float uDim;
uniform float uYc;
varying float vAlpha;
varying float vAng;
void main() {
  float x = mix(-1.3, 1.35, aSeed.x);
  float y0 = uYc - 0.04 - aSeed.y * 1.25;
  float blade = mix(-1.75, 1.75, uCut);
  float dx = blade - x;
  float on = step(0.0, dx) * step(0.0005, uCut) * step(uCut, 0.9995);
  float drop = dx * dx * 4.5;
  vec3 p = vec3(x + (aSeed.z - 0.5) * drop * 0.6, y0 - drop, (aSeed.w - 0.5) * 0.4 + drop * 0.1);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = uPx * (7.0 + 6.0 * aSeed.z);
  vAng = aSeed.w * 3.14159 + drop * 2.0;
  vAlpha = on * (1.0 - smoothstep(0.7, 1.8, drop)) * smoothstep(0.0, 0.05, dx) * 0.85 * uDim;
}
`;

const CLIP_FRAG = /* glsl */ `
varying float vAlpha;
varying float vAng;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float c = cos(vAng);
  float s = sin(vAng);
  vec2 q = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  float line = (1.0 - smoothstep(0.03, 0.08, abs(q.y))) * (1.0 - smoothstep(0.32, 0.45, abs(q.x)));
  float a = vAlpha * line;
  if (a < 0.003) discard;
  gl_FragColor = vec4(0.95, 0.78, 0.45, a);
}
`;

const DUST_VERT = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime;
uniform float uPx;
uniform float uDim;
uniform float uMotion;
varying float vAlpha;
void main() {
  vec3 p = position;
  p.y = mod(p.y + 2.6 + uTime * 0.035 * (0.4 + aSeed.x) * uMotion, 5.2) - 2.6;
  p.x += sin(uTime * 0.13 * uMotion + aSeed.y * 6.283) * 0.15;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uPx * (1.2 + 2.4 * aSeed.z) * (6.0 / -mv.z);
  vAlpha = (0.1 + 0.35 * aSeed.w) * (0.35 + 0.65 * uDim);
}
`;

const DUST_FRAG = /* glsl */ `
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = vAlpha * (1.0 - smoothstep(0.15, 0.5, d));
  if (a < 0.003) discard;
  gl_FragColor = vec4(0.92, 0.76, 0.45, a);
}
`;

const BLADE_VERT = /* glsl */ `
uniform float uCut;
uniform float uYc;
varying float vU;
void main() {
  float blade = mix(-1.75, 1.75, uCut);
  vec3 p = vec3(mix(-1.75, blade, position.x), uYc + position.y * 0.0045, 0.05);
  vU = position.x;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const BLADE_FRAG = /* glsl */ `
uniform float uAlpha;
varying float vU;
void main() {
  vec3 col = mix(vec3(0.85, 0.64, 0.3), vec3(1.0, 0.97, 0.9), pow(vU, 8.0));
  gl_FragColor = vec4(col, uAlpha * (0.15 + 0.85 * pow(vU, 2.5)));
}
`;

const LINE_VERT = /* glsl */ `
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const LINE_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
void main() {
  gl_FragColor = vec4(uColor, uAlpha);
}
`;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => {
  const x = clamp01((v - a) / (b - a));
  return x * x * (3 - 2 * x);
};

// Deterministic PRNG so the sculpture looks the same on every visit.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lerpParams(a, b, f) {
  const out = {};
  for (const k of KEYS) out[k] = a[k] + (b[k] - a[k]) * f;
  return out;
}

function readRanges() {
  const groups = Array.from(document.querySelectorAll(".service-group"));
  const ranges = [];
  for (const g of groups.slice(0, 13)) {
    const nums = [];
    g.querySelectorAll(".service-price").forEach((el) => {
      (el.textContent.match(/\d+(?:\.\d+)?/g) || []).forEach((n) => nums.push(Number(n)));
    });
    if (nums.length) ranges.push([Math.min(...nums), Math.max(...nums)]);
  }
  if (ranges.length < 13) return DEFAULT_RANGES;
  return ranges;
}

const priceToX = (p) => -1.55 + (Math.min(p, 600) / 600) * 3.1;

function lineMaterial(color) {
  return new ShaderMaterial({
    vertexShader: LINE_VERT,
    fragmentShader: LINE_FRAG,
    uniforms: { uColor: { value: color }, uAlpha: { value: 0 } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}

function circleGeometry(radius, segments, plane, from = 0, to = Math.PI * 2) {
  const pts = new Float32Array((segments + 1) * 3);
  for (let i = 0; i <= segments; i++) {
    const a = from + ((to - from) * i) / segments;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    if (plane === "xz") pts.set([x, 0, y], i * 3);
    else pts.set([x, y, 0], i * 3);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pts, 3));
  return g;
}

/* ------------------------------------------------------------------ */
/* Scene                                                               */
/* ------------------------------------------------------------------ */

export function startScene(options = {}) {
  const reduced = !!options.reducedMotion;
  const canvas = document.createElement("canvas");
  canvas.className = "scene-canvas";
  canvas.setAttribute("aria-hidden", "true");
  canvas.setAttribute("role", "presentation");

  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch (err) {
    return null;
  }
  if (!renderer.getContext()) return null;
  document.body.prepend(canvas);
  document.documentElement.classList.add("has-scene");

  const narrowQuery = window.matchMedia("(max-width: 899px)");
  const lowPower =
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
    (navigator.deviceMemory && navigator.deviceMemory <= 4);
  const STRANDS = narrowQuery.matches || lowPower ? 104 : 156; // multiples of 13 (menu rows)
  const SEGS = narrowQuery.matches || lowPower ? 56 : 72;

  let pxRatio = Math.min(window.devicePixelRatio || 1, narrowQuery.matches ? 1.5 : 2);
  renderer.setPixelRatio(pxRatio);
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(0, 0, 7.2);

  const group = new Group();
  scene.add(group);

  /* strands ---------------------------------------------------------- */
  const rand = mulberry32(20261215);
  const vertsPerStrand = (SEGS + 1) * 2;
  const pos = new Float32Array(STRANDS * vertsPerStrand * 3);
  const seeds = new Float32Array(STRANDS * vertsPerStrand * 4);
  const index = new Uint32Array(STRANDS * SEGS * 6);
  let vi = 0;
  let ii = 0;
  for (let s = 0; s < STRANDS; s++) {
    const seed = [(s + 0.5) / STRANDS, rand(), rand(), rand()];
    const base = s * vertsPerStrand;
    for (let i = 0; i <= SEGS; i++) {
      const t = i / SEGS;
      for (const side of [-1, 1]) {
        pos.set([t, side, 0], vi * 3);
        seeds.set(seed, vi * 4);
        vi++;
      }
      if (i < SEGS) {
        const a = base + i * 2;
        index.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], ii);
        ii += 6;
      }
    }
  }
  const strandGeo = new BufferGeometry();
  strandGeo.setAttribute("position", new BufferAttribute(pos, 3));
  strandGeo.setAttribute("aSeed", new BufferAttribute(seeds, 4));
  strandGeo.setIndex(new BufferAttribute(index, 1));

  const ranges = readRanges().map(([lo, hi]) => new Vector2(priceToX(lo), priceToX(hi)));
  const uniforms = {
    uTime: { value: 0 },
    uMotion: { value: reduced ? 0 : 1 },
    uRes: { value: new Vector2(1, 1) },
    uPx: { value: pxRatio },
    uSegs: { value: SEGS },
    uN: { value: STRANDS },
    uFan: { value: 0 },
    uScan: { value: 0 },
    uCut: { value: 0 },
    uCutLen: { value: CUT_LEN },
    uDye: { value: 0 },
    uCurl: { value: 0 },
    uFrizz: { value: 0.7 },
    uSheen: { value: 0 },
    uLash: { value: 0 },
    uLedger: { value: 0 },
    uPin: { value: 0 },
    uSplit: { value: 0 },
    uDim: { value: 1 },
    uRanges: { value: ranges },
  };
  const strands = new Mesh(
    strandGeo,
    new ShaderMaterial({
      vertexShader: STRAND_VERT,
      fragmentShader: STRAND_FRAG,
      uniforms,
      side: DoubleSide,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
    })
  );
  strands.frustumCulled = false;
  group.add(strands);

  /* blade + clippings (cut) ----------------------------------------- */
  const Y_CUT = 1.42 - 2.95 * 0.95 * CUT_LEN; // where the blade crosses the hanging strands
  const bladeGeo = new BufferGeometry();
  bladeGeo.setAttribute("position", new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0]), 3));
  bladeGeo.setIndex([0, 1, 2, 1, 3, 2]);
  const bladeUniforms = { uCut: uniforms.uCut, uYc: { value: Y_CUT }, uAlpha: { value: 0 } };
  const blade = new Mesh(
    bladeGeo,
    new ShaderMaterial({
      vertexShader: BLADE_VERT,
      fragmentShader: BLADE_FRAG,
      uniforms: bladeUniforms,
      side: DoubleSide,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
    })
  );
  blade.frustumCulled = false;
  group.add(blade);

  const CLIPS = STRANDS * 2;
  const clipPos = new Float32Array(CLIPS * 3);
  const clipSeed = new Float32Array(CLIPS * 4);
  for (let i = 0; i < CLIPS; i++) clipSeed.set([rand(), rand(), rand(), rand()], i * 4);
  const clipGeo = new BufferGeometry();
  clipGeo.setAttribute("position", new BufferAttribute(clipPos, 3));
  clipGeo.setAttribute("aSeed", new BufferAttribute(clipSeed, 4));
  const clips = new Points(
    clipGeo,
    new ShaderMaterial({
      vertexShader: CLIP_VERT,
      fragmentShader: CLIP_FRAG,
      uniforms: { uCut: uniforms.uCut, uPx: uniforms.uPx, uDim: uniforms.uDim, uYc: bladeUniforms.uYc },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
    })
  );
  clips.frustumCulled = false;
  group.add(clips);

  /* rings: scan arc (consult), iris (beauty), ripples (visit) -------- */
  const scanMat = lineMaterial([1.0, 0.93, 0.78]);
  const scanArc = new Line(circleGeometry(1, 72, "xy", -Math.PI / 2 - 1.42, -Math.PI / 2 + 1.42), scanMat);
  scanArc.position.set(0, 1.05, 0);
  scanArc.frustumCulled = false;
  group.add(scanArc);

  const gold = [0.95, 0.76, 0.42];
  const irisMat = lineMaterial(gold);
  const iris = new LineLoop(circleGeometry(0.21, 64, "xy"), irisMat);
  iris.position.set(0, 0.02, 0.3);
  const pupil = new LineLoop(circleGeometry(0.075, 40, "xy"), irisMat);
  pupil.position.copy(iris.position);
  group.add(iris, pupil);

  const rippleMats = [lineMaterial(gold), lineMaterial(gold)];
  const ripples = rippleMats.map((m) => {
    const r = new LineLoop(circleGeometry(1, 72, "xz"), m);
    r.position.set(0, -1.3, 0);
    r.frustumCulled = false;
    group.add(r);
    return r;
  });

  /* dust --------------------------------------------------------------- */
  const DUST = narrowQuery.matches ? 120 : 240;
  const dustPos = new Float32Array(DUST * 3);
  const dustSeed = new Float32Array(DUST * 4);
  for (let i = 0; i < DUST; i++) {
    dustPos.set([(rand() - 0.5) * 10, (rand() - 0.5) * 5.2, -3 + rand() * 4.5], i * 3);
    dustSeed.set([rand(), rand(), rand(), rand()], i * 4);
  }
  const dustGeo = new BufferGeometry();
  dustGeo.setAttribute("position", new BufferAttribute(dustPos, 3));
  dustGeo.setAttribute("aSeed", new BufferAttribute(dustSeed, 4));
  const dust = new Points(
    dustGeo,
    new ShaderMaterial({
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      uniforms: { uTime: uniforms.uTime, uPx: uniforms.uPx, uDim: uniforms.uDim, uMotion: uniforms.uMotion },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
    })
  );
  dust.frustumCulled = false;
  scene.add(dust);

  /* layout + scroll mapping ------------------------------------------- */
  let width = 0;
  let height = 0;
  let keyframes = [];
  let forced = null;
  const current = { ...BASE, ...PRESETS.arrive };
  let target = { ...current };
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

  function resize(force) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // Ignore the small height changes mobile URL bars cause while scrolling.
    if (!force && w === width && Math.abs(h - height) < 140 && narrowQuery.matches) {
      computeKeyframes();
      return;
    }
    width = w;
    height = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const buf = renderer.getDrawingBufferSize(new Vector2());
    uniforms.uRes.value.copy(buf);
    computeKeyframes();
    dirty = true;
  }

  function computeKeyframes() {
    const vh = window.innerHeight;
    const sy = window.scrollY;
    keyframes = Array.from(document.querySelectorAll("[data-stage]"))
      .map((el) => {
        const r = el.getBoundingClientRect();
        const top = r.top + sy;
        const y = Math.max(0, top + Math.min(r.height, vh) * 0.5 - vh * 0.5);
        return { y, name: el.dataset.stage, p: { ...BASE, ...(PRESETS[el.dataset.stage] || {}) } };
      })
      .sort((a, b) => a.y - b.y);
    dirty = true;
  }

  function targetAt(scrollY) {
    if (forced) return forced;
    if (!keyframes.length) return { ...BASE, ...PRESETS.arrive };
    if (scrollY <= keyframes[0].y) return keyframes[0].p;
    for (let i = 0; i < keyframes.length - 1; i++) {
      const a = keyframes[i];
      const b = keyframes[i + 1];
      if (scrollY < b.y) {
        const raw = (scrollY - a.y) / Math.max(1, b.y - a.y);
        const f = reduced ? (raw < 0.5 ? 0 : 1) : smooth(0.18, 0.82, raw);
        return lerpParams(a.p, b.p, f);
      }
    }
    return keyframes[keyframes.length - 1].p;
  }

  function applyUniforms(p, t) {
    // The consult fan closes before the blade starts, so the cut reads clearly.
    uniforms.uFan.value = clamp01(p.fan * 2 - 1);
    uniforms.uScan.value = p.scan;
    uniforms.uCut.value = clamp01(p.cut * 2 - 1);
    uniforms.uDye.value = p.dye;
    uniforms.uCurl.value = p.curl;
    uniforms.uFrizz.value = p.frizz;
    uniforms.uSheen.value = p.sheen;
    uniforms.uLash.value = p.lash;
    uniforms.uLedger.value = p.ledger;
    uniforms.uPin.value = p.pin;
    uniforms.uSplit.value = p.split;

    const narrow = narrowQuery.matches;
    const dim = p.dim * (narrow ? p.mdim : 1);
    uniforms.uDim.value = dim;

    const cut = uniforms.uCut.value;
    bladeUniforms.uAlpha.value = smooth(0, 0.04, cut) * (1 - smooth(0.96, 1, cut)) * dim;

    const ringPos = reduced ? 0.55 : (t * 0.16) % 1;
    scanArc.scale.setScalar(Math.max(0.001, ringPos * 2.85 * 0.6));
    scanMat.uniforms.uAlpha.value = p.scan * uniforms.uFan.value * Math.sin(Math.PI * ringPos) * 0.55 * dim;
    irisMat.uniforms.uAlpha.value = p.lash * p.lash * 0.75 * dim;
    ripples.forEach((r, i) => {
      const ph = reduced ? 0.35 + i * 0.3 : (t * 0.3 + i * 0.5) % 1;
      r.scale.setScalar(0.12 + ph * 0.95);
      rippleMats[i].uniforms.uAlpha.value = p.pin * p.pin * (1 - ph) * 0.7 * dim;
    });

    // place the sculpture: beside the text on wide screens, centred on narrow ones
    const visH = 2 * camera.position.z * Math.tan((camera.fov * Math.PI) / 360);
    const visW = visH * camera.aspect;
    // On narrow screens the sculpture sits in the upper part of the screen and
    // the text panels scroll below it.
    const scale = Math.min(1, visW / 3.4) * (narrow ? 0.92 : 1);
    group.scale.setScalar(scale);
    group.position.x = narrow ? 0 : p.x * (visW / 2);
    group.position.y = narrow ? visH * 0.2 : 0;
    group.rotation.y = p.rot + pointer.x * 0.18;
    group.rotation.x = p.tilt + pointer.y * 0.08;
  }

  /* loop --------------------------------------------------------------- */
  let dirty = true;
  let running = true;
  let last = performance.now();
  let time = 0;
  let slowFrames = 0;
  let frames = 0;

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (document.hidden) return;

    target = targetAt(window.scrollY);
    let moving = false;
    if (reduced) {
      for (const k of KEYS) {
        if (current[k] !== target[k]) moving = true;
        current[k] = target[k];
      }
    } else {
      const k = 1 - Math.exp(-dt * 5.5);
      for (const key of KEYS) {
        const d = target[key] - current[key];
        if (Math.abs(d) > 1e-4) moving = true;
        current[key] += d * k;
      }
      pointer.x += (pointer.tx - pointer.x) * k;
      pointer.y += (pointer.ty - pointer.y) * k;
      time += dt;
    }
    if (reduced && !moving && !dirty) return;
    uniforms.uTime.value = time;
    applyUniforms(current, time);
    renderer.render(scene, camera);
    dirty = false;

    if (frames === 0) canvas.classList.add("is-ready");
    // Drop resolution on devices that cannot keep up.
    frames++;
    if (frames > 20 && frames < 200 && dt > 0.034) slowFrames++;
    if (slowFrames > 40 && pxRatio > 1) {
      pxRatio = 1;
      renderer.setPixelRatio(1);
      uniforms.uPx.value = 1;
      resize(true);
      slowFrames = -1000;
    }
  }

  /* events ------------------------------------------------------------- */
  window.addEventListener("resize", () => resize(false), { passive: true });
  window.addEventListener("load", computeKeyframes, { once: true });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(computeKeyframes);
  if ("ResizeObserver" in window) {
    let pending = 0;
    new ResizeObserver(() => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(computeKeyframes);
    }).observe(document.body);
  }
  window.addEventListener("scroll", () => (dirty = true), { passive: true });
  if (!reduced && window.matchMedia("(pointer: fine)").matches) {
    window.addEventListener(
      "pointermove",
      (e) => {
        pointer.tx = (e.clientX / window.innerWidth - 0.5) * 2;
        pointer.ty = (e.clientY / window.innerHeight - 0.5) * 2;
      },
      { passive: true }
    );
  }
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    running = false;
    canvas.classList.remove("is-ready");
  });

  resize(true);
  requestAnimationFrame(frame);

  // Small hook for tests and for anyone tuning the stages in the console.
  const api = {
    presets: PRESETS,
    stage(name) {
      forced = name ? { ...BASE, ...(PRESETS[name] || {}) } : null;
      dirty = true;
    },
    settle() {
      Object.assign(current, targetAt(window.scrollY));
      dirty = true;
    },
    keyframes: () => keyframes.map(({ y, name }) => ({ y, name })),
  };
  window.__kkScene = api;
  return api;
}
