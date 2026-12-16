/*
 * Kuts & Kurls — scroll-driven salon tools (three.js)
 *
 * A professional blow dryer, a cutting comb, a tail comb, scissors, clippers
 * and a colour shade fan, modelled in black and gold. Every element on the
 * page with a data-stage="…" attribute is a keyframe: as the reader scrolls
 * from one to the next, the tools move into what that part of the page is
 * about.
 *
 *   arrive   the kit, floating together
 *   consult  the tools laid out on a tray, untouched, while you talk first
 *   cut      scissors over comb; the blades close as you scroll; clippers buzz
 *   colour   a shade fan opens from light gold to deep brown; tail comb
 *   curl     the dryer's airflow coils (curl and volume)
 *   care     low heat, slow even air; the comb glides through it
 *   beauty   the smaller tools turn under a passing light (hygiene)
 *   compare  every tool stands on one measured baseline (consistency)
 *   ledger   one gold line per menu, from its lowest to its highest price
 *   visit    the scissors close and point down to the salon
 *
 * Reduced-motion users get still frames that change per section.
 */
import {
  WebGLRenderer,
  Scene,
  PerspectiveCamera,
  Group,
  Mesh,
  Points,
  LineLoop,
  LineSegments,
  BufferGeometry,
  BufferAttribute,
  ShaderMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  MeshBasicMaterial,
  DirectionalLight,
  PointLight,
  PMREMGenerator,
  Color,
  Vector2,
  Vector3,
  Shape,
  CatmullRomCurve3,
  LatheGeometry,
  ExtrudeGeometry,
  TubeGeometry,
  TorusGeometry,
  CylinderGeometry,
  CapsuleGeometry,
  SphereGeometry,
  BoxGeometry,
  PlaneGeometry,
  AdditiveBlending,
  DoubleSide,
  BackSide,
  ACESFilmicToneMapping,
} from "./vendor/three.min.js";

/* ------------------------------------------------------------------ */
/* Stage presets                                                       */
/* ------------------------------------------------------------------ */

// Tools: D dryer, S scissors, C cutting comb, T tail comb, B clippers, F shade fan.
// A pose is [x, y, z, rotX, rotY, rotZ, scale]; scale 0 means off stage.
const TOOLS = ["D", "S", "C", "T", "B", "F"];
const POSE_KEYS = ["x", "y", "z", "rx", "ry", "rz", "s"];

// Where each tool waits while it is off stage, so it leaves in a sensible direction.
const OFF = {
  D: [1.9, 1.5, -1.2, 0.2, -0.6, 0.2, 0],
  S: [-1.8, -1.2, -0.6, 0.3, 0.4, 0.9, 0],
  C: [1.6, -1.7, -0.6, 0.4, 0.1, -0.4, 0],
  T: [-1.7, 1.2, -0.8, 0.3, 0.2, -1.1, 0],
  B: [2.0, -0.5, -0.6, 0.2, -0.6, 1.3, 0],
  F: [-1.5, -1.5, -0.8, 0.1, -0.2, 0.4, 0],
};

const FX = {
  open: 0, snip: 0, buzz: 0, air: 0, spiral: 0, turb: 0, heat: 0.5, fan: 0, glide: 0,
  tray: 0, ruler: 0, sweep: 0, ledger: 0, pin: 0, spin: 0, idle: 1,
  dim: 1, mdim: 0.7, rot: 0, tilt: 0, zoom: 1,
  // Placement. With free = 1 the tools fill the part of the screen the
  // section's text leaves empty (measured: fl = where the text column ends,
  // fr = where it ends on the right, ft/fb = the free band's top and bottom).
  // With free = 0 they sit at x. On narrow screens the composition is
  // shifted by nx (in its own units) and scaled by nzoom.
  nx: 0, nzoom: 1,
  free: 1, fl: 0.5, fr: 0.975, ft: 0.08, fb: 0.98, x: 0.42,
};

const KIT = {
  D: [0.23, 0.84, -0.45, 0.13, -0.38, 0.06, 0.9],
  S: [-0.63, -0.45, 0.46, 0.06, -0.07, 0.48, 0.88],
  C: [0.36, -1.12, 0.27, 0.13, 0.04, -0.10, 0.99],
  T: [-1.24, 0.54, -0.06, 0.12, 0.11, -1.24, 0.83],
  B: [1.32, -0.26, 0.08, 0.57, -0.13, 1.48, 0.79],
  open: 0.45,
};

const TRAY = {
  B: [0.12, 0.8, 0, 0.42, 0, 0, 0.86],
  S: [0.02, 0.22, 0, 0, 0, 0, 0.88],
  C: [0.0, -0.32, 0, 0, 0, 0, 0.92],
  T: [0.14, -0.76, 0, 0, 0, 0, 1.0],
  tray: 1, idle: 0, tilt: -0.55, rot: 0.08,
};

const SCISSOR_OVER_COMB = {
  S: [-0.06, 0.53, 0.45, 0.10, -0.2, 0.1, 1.04],
  C: [0.12, -0.19, 0.15, 0.05, -0.2, 0.1, 0.98],
  B: [-0.55, -1.02, -0.4, 0.54, 0.24, 0.38, 0.78],
  open: 0.08, snip: 1, buzz: 1, rot: 0.05,
};

const SHADE_FAN = {
  F: [-0.55, -0.42, 0.1, 0.1, -0.2, 0.32, 1.3],
  T: [0.27, -1.18, 0.42, 0.25, -0.18, 0.07, 1.0],
  fan: 1, rot: -0.05,
};

const AIR_CURL = {
  D: [-0.55, 0.3, 0.1, 0.12, -0.32, 0.1, 1.08],
  air: 1, spiral: 1, heat: 0.9, rot: 0.08, nx: 0.42, nzoom: 0.86,
};

const AIR_CARE = {
  D: [-0.7, 0.55, 0.0, 0.05, -0.22, -0.2, 1.0],
  C: [0.65, -0.35, 0.3, 0.5, -0.22, -0.2, 0.92],
  air: 0.75, spiral: 0, heat: 0.12, glide: 1, rot: -0.05, nx: 0.4, nzoom: 0.88,
};

const HYGIENE = {
  S: [0.0, 0.8, 0.1, 0, 0, Math.PI / 2, 0.64],
  T: [0.9, 0.0, 0.1, 0, 0, 0, 0.66],
  C: [0.0, -0.8, 0.1, 0, 0, -Math.PI / 2, 0.62],
  B: [-0.88, 0.0, 0.1, 0, 0, Math.PI, 0.66],
  sweep: 1, spin: 1, idle: 0.3, tilt: -0.1,
};

const BASELINE = {
  S: [-0.96, -0.03, 0, 0, 0, Math.PI / 2, 0.82],
  T: [-0.32, -0.03, 0, 0, 0, Math.PI / 2, 0.88],
  C: [0.32, -0.16, 0, 0, 0, Math.PI / 2, 0.86],
  B: [0.96, -0.125, 0, 0, 0, Math.PI / 2, 0.9],
  ruler: 1, idle: 0, rot: 0.12,
};

const PIN = {
  S: [0.0, 0.42, 0.1, 0, 0, -Math.PI / 2, 1.05],
  open: 0, pin: 1, idle: 0.3,
};

const PRESETS = {
  // Home: the visit, in order.
  arrive: { ...KIT, zoom: 1.12, mdim: 0.88 },
  consult: TRAY,
  cut: SCISSOR_OVER_COMB,
  colour: SHADE_FAN,
  curl: AIR_CURL,
  care: AIR_CARE,
  beauty: HYGIENE,
  compare: BASELINE,
  ledger: { ledger: 1, rot: -0.12 },
  "ledger-dim": { ledger: 1, free: 0, x: 0, rot: 0, dim: 0.15, mdim: 0.9 },
  visit: PIN,
  "visit-dim": { ...PIN, dim: 0.2, mdim: 1 },
  // Inner pages
  inspect: { ...TRAY, dim: 0.6, mdim: 0.6 },
  "inspect-dim": { ...TRAY, dim: 0.22, mdim: 0.8 },
  frizz: { ...AIR_CURL, spiral: 0, turb: 1, heat: 1, air: 1 },
  sleek: AIR_CARE,
  perm: AIR_CURL,
  "cut-only": SCISSOR_OVER_COMB,
  "curl-only": AIR_CURL,
  "care-only": AIR_CARE,
  quiet: { ...KIT, dim: 0.3, mdim: 0.6 },
};

/* Flatten poses into one numeric record so stages can be blended key by key. */
const BASE = { ...FX };
for (const t of TOOLS) POSE_KEYS.forEach((k, i) => (BASE[t + k] = OFF[t][i]));
const KEYS = Object.keys(BASE);

function flatten(preset) {
  const out = { ...BASE };
  for (const [k, v] of Object.entries(preset)) {
    if (TOOLS.includes(k)) POSE_KEYS.forEach((pk, i) => (out[k + pk] = v[i]));
    else out[k] = v;
  }
  return out;
}
const FLAT = Object.fromEntries(Object.entries(PRESETS).map(([k, v]) => [k, flatten(v)]));

// Menu price ranges (SGD), in menu order. Replaced by the live menu when the
// page has one, so the chart always matches the published prices.
const DEFAULT_RANGES = [
  [20, 48], [68, 198], [118, 328], [68, 358], [48, 588], [38, 78], [48, 68],
  [38, 98], [20, 68], [20, 68], [60, 73], [15, 48], [3, 100],
];

/* ------------------------------------------------------------------ */
/* Shaders for the effects                                             */
/* ------------------------------------------------------------------ */

const AIR_VERT = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime;
uniform float uMotion;
uniform float uAir;
uniform float uSpiral;
uniform float uTurb;
uniform float uHeat;
uniform float uPx;
uniform float uDim;
uniform float uMouth;
varying float vAlpha;
varying vec3 vColor;
#define TAU 6.283185307179586
void main() {
  float t = fract(aSeed.x + uTime * (0.22 + 0.3 * aSeed.w) * uMotion);
  float d = t * 2.2;
  // a flat sheet of air from the concentrator nozzle
  vec3 lam = vec3(d, (aSeed.z - 0.5) * 0.08 * (1.0 + 2.2 * t), (aSeed.y - 0.5) * 0.3 * (1.0 + 1.4 * t));
  // three coils for curl and volume
  float k = floor(aSeed.y * 3.0);
  float a = k * TAU / 3.0 + d * 5.2 - uTime * 1.4 * uMotion;
  float R = 0.05 + 0.24 * smoothstep(0.0, 0.55, t);
  vec3 spi = vec3(d, R * cos(a) + (aSeed.z - 0.5) * 0.035, R * sin(a) + (fract(aSeed.y * 3.0) - 0.5) * 0.035);
  vec3 p = mix(lam, spi, uSpiral);
  // hot, turbulent air (frizz)
  float tt = uTime * uMotion;
  p.y += (sin(d * 9.0 + aSeed.y * 40.0 + tt * 3.1) + 0.6 * sin(d * 19.0 + aSeed.z * 33.0 - tt * 2.3)) * 0.13 * uTurb * t;
  p.z += (cos(d * 7.0 + aSeed.z * 35.0 + tt * 2.7) + 0.5 * sin(d * 15.0 + aSeed.w * 21.0)) * 0.14 * uTurb * t;
  p.x += uMouth;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uPx * (2.2 + 3.6 * aSeed.w) * (1.0 + 1.4 * t) * (7.0 / -mv.z);
  vAlpha = uAir * smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.55, 1.0, t)) * 0.85 * uDim;
  // Feather airflow at the edge of a narrow illustration.
  vAlpha *= 1.0 - smoothstep(0.74, 0.98, abs(gl_Position.x / gl_Position.w));
  vec3 cool = vec3(0.9, 0.84, 0.72);
  vAlpha *= mix(0.55, 1.0, uHeat);
  vec3 warm = mix(vec3(1.0, 0.82, 0.5), vec3(1.0, 0.55, 0.22), t * 0.7);
  vColor = mix(cool, warm, uHeat);
}
`;

const DOT_FRAG = /* glsl */ `
varying float vAlpha;
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = vAlpha * (1.0 - smoothstep(0.12, 0.5, d));
  if (a < 0.003) discard;
  gl_FragColor = vec4(vColor, a);
}
`;

const DUST_VERT = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime;
uniform float uPx;
uniform float uDim;
uniform float uMotion;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec3 p = position;
  p.y = mod(p.y + 2.6 + uTime * 0.035 * (0.4 + aSeed.x) * uMotion, 5.2) - 2.6;
  p.x += sin(uTime * 0.13 * uMotion + aSeed.y * 6.283) * 0.15;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uPx * (1.2 + 2.4 * aSeed.z) * (6.0 / -mv.z);
  vAlpha = (0.08 + 0.3 * aSeed.w) * (0.35 + 0.65 * uDim);
  vColor = vec3(0.92, 0.76, 0.45);
}
`;

const BAR_VERT = /* glsl */ `
attribute vec3 aBar; // row, end (0..1), side (-1..1)
uniform vec2 uRanges[13];
uniform float uGrow;
uniform float uTime;
uniform float uMotion;
varying float vEnd;
varying float vSide;
void main() {
  int row = int(aBar.x + 0.5);
  vec2 r = uRanges[row];
  float g = clamp(uGrow * 1.6 - aBar.x / 12.0 * 0.6, 0.0, 1.0);
  float x = mix(r.x, mix(r.x, r.y, g), aBar.y);
  float y = mix(1.2, -1.2, aBar.x / 12.0) + sin(x * 3.0 + uTime * 0.6 * uMotion + aBar.x) * 0.006;
  vec3 p = vec3(x, y + aBar.z * 0.016, 0.0);
  vEnd = aBar.y;
  vSide = aBar.z;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const BAR_FRAG = /* glsl */ `
uniform float uAlpha;
varying float vEnd;
varying float vSide;
void main() {
  vec3 col = mix(vec3(0.72, 0.53, 0.25), vec3(1.0, 0.9, 0.66), vEnd);
  float core = 1.0 - smoothstep(0.2, 1.0, abs(vSide));
  float a = uAlpha * (0.35 + 0.65 * core) * (0.55 + 0.45 * vEnd);
  gl_FragColor = vec4(col, a);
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

const GLOW_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const GLOW_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
varying vec2 vUv;
void main() {
  float d = length((vUv - 0.5) * vec2(1.0, 2.6));
  float a = uAlpha * exp(-d * d * 9.0);
  gl_FragColor = vec4(uColor, a);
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

// Deterministic PRNG so the scene looks the same on every visit.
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
  return ranges.length < 13 ? DEFAULT_RANGES : ranges;
}

const priceToX = (p) => -1.55 + (Math.min(p, 600) / 600) * 3.1;

function lineMaterial(color) {
  return new ShaderMaterial({
    vertexShader: LINE_VERT,
    fragmentShader: LINE_FRAG,
    uniforms: { uColor: { value: new Color(...color) }, uAlpha: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}

function geometryFrom(points) {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(points.flat()), 3));
  return g;
}

function circlePoints(radius, segments, plane) {
  const pts = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    pts.push(plane === "xz" ? [x, 0, y] : [x, y, 0]);
  }
  return pts;
}

function roundedRectPoints(w, h, r, segs = 6) {
  const pts = [];
  const corners = [
    [w / 2 - r, h / 2 - r, 0],
    [-w / 2 + r, h / 2 - r, Math.PI / 2],
    [-w / 2 + r, -h / 2 + r, Math.PI],
    [w / 2 - r, -h / 2 + r, (Math.PI * 3) / 2],
  ];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= segs; i++) {
      const a = a0 + (i / segs) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0]);
    }
  }
  return pts;
}

const v2 = (pts) => pts.map(([r, h]) => new Vector2(r, h));

/* Lathe around the X axis (three's lathe turns around Y). */
function latheX(profile, segments = 48) {
  const g = new LatheGeometry(v2(profile), segments);
  g.rotateZ(-Math.PI / 2);
  return g;
}

function extrude(shape, depth, bevel = 0.006, curveSegments = 10) {
  const g = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}

function ringX(radius, tube, x, scaleY = 1) {
  const g = new TorusGeometry(radius, tube, 12, 64);
  g.rotateY(Math.PI / 2);
  g.scale(1, scaleY, 1);
  g.translate(x, 0, 0);
  return g;
}

function mesh(geo, mat, parent, pos, rot) {
  const m = new Mesh(geo, mat);
  if (pos) m.position.set(...pos);
  if (rot) m.rotation.set(...rot);
  parent.add(m);
  return m;
}

/* ------------------------------------------------------------------ */
/* Materials                                                           */
/* ------------------------------------------------------------------ */

function makeMaterials(lite) {
  const M = lite ? MeshStandardMaterial : MeshPhysicalMaterial;
  const gloss = lite ? {} : { clearcoat: 1, clearcoatRoughness: 0.07 };
  return {
    acetate: acetate(lite),
    steel: new M({ color: new Color("#e5e2dc"), metalness: 1, roughness: 0.21 }),
    gold: new M({ color: new Color("#e8c47e"), metalness: 1, roughness: 0.2 }),
    goldBrushed: new M({ color: new Color("#d6b06a"), metalness: 1, roughness: 0.36 }),
    blackChrome: new M({ color: new Color("#4a443c"), metalness: 1, roughness: 0.22 }),
    black: new M({ color: new Color("#181717"), metalness: 0, roughness: 0.3, ...gloss }),
    satin: new M({ color: new Color("#22201f"), metalness: 0, roughness: 0.5, ...(lite ? {} : { clearcoat: 0.35, clearcoatRoughness: 0.3 }) }),
    rubber: new M({ color: new Color("#0a0908"), metalness: 0, roughness: 0.75 }),
  };
}

/* A dark studio with a few soft boxes, used only for reflections. */
function studioEnvironment(renderer) {
  const env = new Scene();
  const room = new Mesh(new BoxGeometry(12, 8, 12), new MeshBasicMaterial({ color: new Color(0.012, 0.01, 0.008), side: BackSide }));
  env.add(room);
  const panel = (w, h, color, k, pos, look) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(...color).multiplyScalar(k), side: DoubleSide }));
    m.position.set(...pos);
    m.lookAt(new Vector3(...look));
    env.add(m);
  };
  // Backlit edges separate the black lacquer from the dark page.
  panel(7, 3, [0.74, 0.84, 1], 2.2, [-1, 2, -5], [0, 0, 0]);
  panel(0.38, 5, [1, 0.96, 0.90], 6, [-3.8, 0.5, 3.5], [0, 0, 0]);
  panel(5, 1.6, [1, 0.93, 0.85], 1.4, [1, -2, -4], [0, 0, 0]);
  panel(6, 2.2, [1, 0.95, 0.88], 3.2, [0, 3.6, 1.5], [0, 0, 0]); // overhead soft box
  panel(1.0, 5.5, [1, 0.98, 0.94], 5.0, [-4.5, 0.6, 2.5], [0, 0, 0]); // left strip
  panel(1.0, 5.5, [1, 0.8, 0.5], 4.2, [4.6, 0.2, 0.5], [0, 0, 0]); // right strip, warm
  panel(4, 1.2, [1, 0.86, 0.62], 1.4, [0, -3.2, 3], [0, 0, 0]); // low warm bounce
  panel(5, 3, [1, 0.94, 0.86], 1.65, [0, 0.5, 5.5], [0, 0, 0]); // behind the camera
  const pmrem = new PMREMGenerator(renderer);
  const rt = pmrem.fromScene(env, 0.012);
  pmrem.dispose();
  env.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) o.material.dispose();
  });
  return rt.texture;
}

/* ------------------------------------------------------------------ */
/* The tools                                                           */
/* ------------------------------------------------------------------ */

// Cylindrical details stay attached as the tool turns. Derivatives fade out
// the small perforations / crosshatch when they fall below one screen pixel.
function texturedSleeve(material, pattern) {
  const sleeve = material.clone();
  sleeve.customProgramCacheKey = () => pattern;
  sleeve.onBeforeCompile = (shader) => {
    shader.vertexShader = "varying vec3 casing;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\ncasing = position;"
    );
    const detail = pattern === "vent" ? /* glsl */ `
      vec2 grid = vec2(casing.x * 23.0, angle * 64.0);
      float aa = min(0.5, length(fwidth(grid)) * 0.42);
      grid.y += 0.5 * mod(floor(grid.x), 2.0);
      vec2 hole = fract(grid) - 0.5;
      float radius = length(hole);
      float mask = 1.0 - smoothstep(0.31 - aa, 0.31 + aa, radius);
      diffuseColor.rgb *= 1.0 - 0.96 * mask;
      roughnessFactor = mix(roughnessFactor, 1.0, mask);
      diffuseColor.rgb += vec3(0.12) * smoothstep(0.18, 0.42, hole.y) * (1.0 - smoothstep(0.3, 0.44, radius));
    ` : /* glsl */ `
      vec2 knurl = vec2(casing.x * 22.0) + vec2(1.0, -1.0) * angle * 24.0;
      float detail = 1.0 - smoothstep(0.24, 0.9, length(fwidth(knurl)));
      vec2 groove = abs(fract(knurl) - 0.5);
      float ridge = smoothstep(0.045, 0.17, min(groove.x, groove.y));
      diffuseColor.rgb *= mix(1.0, 0.24 + 1.45 * ridge, detail);
      roughnessFactor += detail * (0.24 - 0.34 * ridge);
    `;
    shader.fragmentShader = "varying vec3 casing;\n" + shader.fragmentShader.replace(
      "#include <roughnessmap_fragment>", /* glsl */ `
      #include <roughnessmap_fragment>
      float angle = atan(casing.y, casing.z) / 6.2831853;
      ${detail}`
    );
  };
  return sleeve;
}

function buildDryer(M) {
  const g = new Group();
  // barrel, rear to front along +X
  mesh(latheX([
    [0.001, -0.985], [0.16, -0.982], [0.3, -0.968], [0.39, -0.94], [0.44, -0.89], [0.455, -0.8],
    [0.455, -0.55], [0.447, -0.2], [0.432, 0.12], [0.41, 0.38], [0.385, 0.55], [0.37, 0.62], [0.001, 0.625],
  ], 56), M.black, g);
  // concentrator nozzle: round where it meets the barrel, flat at the mouth
  const flatten = (geo) => {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const f = smooth(0.66, 1.16, p.getX(i));
      p.setY(i, p.getY(i) * (1 - 0.68 * f));
      p.setZ(i, p.getZ(i) * (1 + 0.28 * f));
    }
    geo.computeVertexNormals();
    return geo;
  };
  mesh(flatten(latheX([
    [0.335, 0.6], [0.336, 0.7], [0.318, 0.8], [0.28, 0.95], [0.245, 1.1], [0.236, 1.18], [0.2, 1.185], [0.19, 1.1],
  ], 56)), M.satin, g);
  mesh(flatten(latheX([[0.244, 1.16], [0.24, 1.205], [0.196, 1.205]], 56)), M.gold, g);
  // Recess the black outlet behind the metallic lip.
  mesh(flatten(latheX([[0.19, 1.1], [0.001, 1.1]], 56)), M.rubber, g);
  // Perforated air intake between a polished lip and a recessed seam.
  mesh(latheX([
    [0.452, -0.83], [0.459, -0.822], [0.459, -0.568], [0.454, -0.556],
  ], 80), texturedSleeve(M.satin, "vent"), g);
  mesh(ringX(0.456, 0.008, -0.555), M.goldBrushed, g);
  mesh(ringX(0.455, 0.006, -0.518), M.blackChrome, g);
  mesh(ringX(0.406, 0.007, 0.415), M.blackChrome, g);
  // gold bands and the rear grille
  mesh(ringX(0.372, 0.022, 0.62), M.gold, g);
  mesh(ringX(0.452, 0.016, -0.86), M.gold, g);
  for (const r of [0.1, 0.19, 0.28, 0.36]) mesh(ringX(r, 0.011, -0.988), M.goldBrushed, g);
  for (let i = 0; i < 6; i++) {
    mesh(new BoxGeometry(0.012, 0.72, 0.012), M.blackChrome, g, [-0.987, 0, 0], [i * Math.PI / 6, 0, 0]);
  }
  const cap = mesh(new SphereGeometry(0.055, 20, 12), M.gold, g, [-0.99, 0, 0]);
  cap.scale.set(0.45, 1, 1);
  // handle, angled back, with two switches, a hanging loop and the cable
  const handle = new Group();
  handle.position.set(-0.28, -0.74, 0);
  handle.rotation.z = -0.24;
  g.add(handle);
  const grip = mesh(new CapsuleGeometry(0.148, 0.86, 8, 24), M.black, handle);
  grip.scale.set(1, 1, 0.8);
  mesh(new BoxGeometry(0.04, 0.13, 0.08), M.gold, handle, [0.145, 0.2, 0]);
  mesh(new BoxGeometry(0.04, 0.09, 0.08), M.goldBrushed, handle, [0.14, 0.02, 0]);
  mesh(new CylinderGeometry(0.151, 0.151, 0.018, 32), M.gold, handle, [0, 0.36, 0]).scale.set(1, 1, 0.8);
  mesh(new TorusGeometry(0.07, 0.012, 10, 32), M.gold, handle, [-0.066, -0.60, 0]);
  mesh(new CylinderGeometry(0.147, 0.145, 0.035, 32), M.goldBrushed, handle, [0, -0.44, 0]).scale.z = 0.81;
  const rocker = mesh(new CapsuleGeometry(0.051, 0.16, 5, 16), M.satin, handle, [0, 0.045, 0.107]);
  rocker.scale.z = 0.44;
  mesh(new CapsuleGeometry(0.039, 0.058, 5, 16), M.gold, handle, [0, 0.084, 0.124]).scale.z = 0.39;
  for (let i = 0; i < 4; i++) {
    mesh(new CylinderGeometry(0.054, 0.054, 0.014, 16), M.satin, handle, [0.02, -0.665 - i * 0.028, 0]);
  }
  mesh(new CylinderGeometry(0.05, 0.07, 0.14, 20), M.rubber, handle, [0.02, -0.6, 0], [0, 0, 0.1]);
  const cable = new CatmullRomCurve3([
    new Vector3(0.03, -0.66, 0), new Vector3(0.05, -0.86, 0.05), new Vector3(0.24, -1.04, 0.14),
    new Vector3(0.55, -1.08, 0.08), new Vector3(0.86, -0.98, -0.06), new Vector3(1.12, -1.02, -0.12),
  ]);
  mesh(new TubeGeometry(cable, 60, 0.034, 10, false), M.rubber, handle);
  g.userData.mouth = 1.2;
  return g;
}

function bladeShape(s) {
  // s = 1: blade below the axis, ring above (thumb half); s = -1 mirrors it
  const sh = new Shape();
  sh.moveTo(-0.1, 0.012 * s);
  sh.lineTo(1.18, 0.002 * s);
  sh.quadraticCurveTo(0.98, -0.045 * s, 0.62, -0.074 * s);
  sh.quadraticCurveTo(0.22, -0.1 * s, -0.08, -0.095 * s);
  sh.quadraticCurveTo(-0.16, -0.05 * s, -0.1, 0.012 * s);
  return sh;
}

function buildScissorHalf(M, s) {
  const g = new Group();
  // A shallow convex grind sweeps the softbox reflection across the blade.
  const blade = extrude(bladeShape(s), 0.026, 0.006);
  const { position, normal } = blade.attributes;
  const n = new Vector3();
  for (let i = 0; i < normal.count; i++) {
    n.fromBufferAttribute(normal, i);
    n.y += position.getY(i) * 2.8 * Math.abs(n.z);
    n.x += position.getX(i) * 0.16 * Math.abs(n.z);
    n.normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  mesh(blade, M.steel, g);
  // Polished bevel along the flat of the shears.
  const bevel = new Shape();
  bevel.moveTo(0.076, 0.009 * s);
  bevel.lineTo(1.176, 0.002 * s);
  bevel.quadraticCurveTo(0.64, -0.008 * s, 0.076, -0.018 * s);
  bevel.closePath();
  mesh(extrude(bevel, 0.002, 0, 12), M.blackChrome, g, [0, 0, 0.020]);
  const shank = new CatmullRomCurve3([
    new Vector3(-0.04, -0.03 * s, 0), new Vector3(-0.25, 0.04 * s, 0),
    new Vector3(-0.45, 0.12 * s, 0), new Vector3(-0.61, 0.185 * s, 0),
  ]);
  const stem = new TubeGeometry(shank, 28, 0.035, 16, false);
  const points = stem.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const t = Math.floor(i / 17) / 28;
    const pivot = shank.getPointAt(t);
    const weight = 0.92 + 1.1 * (1 - t) ** 4 + 0.55 * t ** 5;
    points.setY(i, pivot.y + (points.getY(i) - pivot.y) * weight);
    points.setZ(i, points.getZ(i) * 0.7);
  }
  stem.computeVertexNormals();
  mesh(stem, M.gold, g);
  const center = [-0.78, 0.2 * s, 0];
  const ring = mesh(new TorusGeometry(0.152, 0.034, 16, 56), M.gold, g, center);
  const insert = mesh(new TorusGeometry(0.112, 0.024, 12, 56), M.satin, g, center);
  ring.scale.x = insert.scale.x = s > 0 ? 1.17 : 1.26;
  ring.rotation.z = insert.rotation.z = -0.2 * s;
  mesh(new CylinderGeometry(0.075, 0.075, 0.03, 32), M.gold, g, [0, 0, 0], [Math.PI / 2, 0, 0]);
  if (s < 0) {
    // finger rest on the lower ring
    const tang = new CatmullRomCurve3([
      new Vector3(-0.86, -0.34, 0), new Vector3(-0.98, -0.44, 0), new Vector3(-1.1, -0.45, 0), new Vector3(-1.16, -0.4, 0),
    ]);
    mesh(new TubeGeometry(tang, 20, 0.02, 10, false), M.gold, g);
    mesh(new SphereGeometry(0.03, 14, 10), M.gold, g, [-1.16, -0.4, 0]);
  }
  return g;
}

function buildScissors(M) {
  const g = new Group();
  const a = buildScissorHalf(M, 1);
  const b = buildScissorHalf(M, -1);
  a.position.z = 0.022;
  b.position.z = -0.022;
  g.add(a, b);
  // Stepped tension dial, washer and recessed screw.
  mesh(new CylinderGeometry(0.077, 0.077, 0.09, 40), M.blackChrome, g, [0, 0, 0], [Math.PI / 2, 0, 0]);
  mesh(new TorusGeometry(0.058, 0.011, 10, 48), M.gold, g, [0, 0, 0.048]);
  mesh(new CylinderGeometry(0.039, 0.043, 0.013, 28), M.goldBrushed, g, [0, 0, 0.052], [Math.PI / 2, 0, 0]);
  mesh(new BoxGeometry(0.056, 0.011, 0.003), M.blackChrome, g, [0, 0, 0.059], [0, 0, 0.45]);
  g.userData.halves = [a, b];
  return g;
}

// Cellulose acetate has layers of translucent amber with dark, irregular
// inclusions. Sample them in model space so the colour continues over the edges.
function acetate(lite) {
  const material = lite
    ? new MeshStandardMaterial({ roughness: 0.23 })
    : new MeshPhysicalMaterial({ roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.095 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = "varying vec3 resinPos;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nresinPos = position;"
    );
    shader.fragmentShader = /* glsl */ `
      varying vec3 resinPos;
      float fleck(vec2 p) {
        vec3 h = fract(p.xyx * vec3(.1031, .1030, .0973));
        h += dot(h, h.yzx + 33.33);
        return fract((h.x + h.y) * h.z);
      }
      float cell(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.0-2.0*f);
        return mix(mix(fleck(i), fleck(i+vec2(1,0)), f.x),
                   mix(fleck(i+vec2(0,1)), fleck(i+vec2(1,1)), f.x), f.y);
      }
    ` + shader.fragmentShader.replace("#include <color_fragment>", /* glsl */ `
      #include <color_fragment>
      vec2 p = (resinPos.xy + resinPos.z * vec2(0.45, 0.28)) * vec2(7.2, 11.5);
      p += 0.42 * vec2(cell(p * 2.9), cell(p * 3.6 + 7.0));
      float pigment = 0.62 * cell(p) + 0.26 * cell(p * 2.1) + 0.12 * cell(p * 5.7);
      float amber = smoothstep(0.42, 0.65, pigment);
      vec3 colour = mix(vec3(0.023, 0.011, 0.006), vec3(0.39, 0.105, 0.017), amber);
      colour += vec3(0.38, 0.20, 0.051) * smoothstep(0.58, 0.78, pigment);
      // Roots sit under the spine and receive less light than the thin tips.
      float occlusion = 1.0 - 0.5 * exp(-abs(resinPos.y) * 55.0);
      diffuseColor.rgb = colour * occlusion * (1.0 + 0.55 * smoothstep(0.04, 0.22, -resinPos.y));
    `);
  };
  return material;
}

// Loft the spine and all the teeth into one indexed buffer. Rounded cross
// sections give every tooth a changing highlight without a draw call per tooth.
function combGeometry(left, right, sections) {
  const vertices = [], indices = [];
  const segments = 16;
  function loft(rings, alongSpine) {
    const start = vertices.length / 3;
    for (const [x, y, width, depth] of rings) {
      for (let k = 0; k < segments; k++) {
        const a = k * Math.PI * 2 / segments;
        const c = Math.cos(a), s = Math.sin(a);
        const u = width * Math.sign(c) * Math.pow(Math.abs(c), 0.77);
        const v = depth * Math.sign(s) * Math.pow(Math.abs(s), 0.77);
        const i = vertices.length / 3;
        if (alongSpine) vertices.push(x, y + u, v);
        else vertices.push(x + u, y, v);
        if (i < start + segments) continue;
        const j = k === segments - 1 ? i - k : i + 1;
        indices.push(i - segments, j - segments, i, j - segments, j, i);
      }
    }
  }

  // Rolled back with a subtle waist towards the fine end.
  loft([
    [left, 0.042, 0, 0], [left + 0.006, 0.042, 0.031, 0.018],
    [left + 0.024, 0.044, 0.055, 0.028], [left + 0.06, 0.048, 0.061, 0.03],
    [(left + right) / 2, 0.045, 0.055, 0.029], [right - 0.061, 0.041, 0.052, 0.025],
    [right - 0.026, 0.04, 0.05, 0.024], [right - 0.006, 0.04, 0.03, 0.016],
    [right, 0.04, 0, 0],
  ], true);

  function tooth(x, w, length, guard = 0) {
    const z = Math.min(w * 1.4, 0.021);
    const bend = guard * 0.019;
    loft([
      [x, 0.05, w, z], [x, 0.006, w * 1.3, z], [x, -0.012, w * 1.09, z],
      [x, -0.032, w, z * 0.96], [x, -length * 0.68, w * 0.83, z * 0.79],
      [x + bend * 0.42, -length * 0.88, w * 0.70, z * 0.62],
      [x + bend * 0.86, -length + w * 0.52, w * 0.55, z * 0.50],
      [x + bend, -length + w * 0.12, w * 0.32, z * 0.31],
      [x + bend, -length, 0, 0],
    ], false);
  }

  // Wider end teeth guard the more flexible teeth. A short first tooth
  // creates the sectioning notch on the coarse end of the cutting comb.
  const h = sections[0].length;
  tooth(left + 0.034, 0.029, h + 0.01, 1);
  tooth(right - 0.032, 0.026, h, -1);
  for (const { from, to, count, length } of sections) {
    const pitch = (to - from) / count;
    for (let j = 0; j < count; j++) {
      const t = (j + 0.5) / count;
      const notch = sections.length > 1 && j === 0 && from < 0 ? 0.055 : 0;
      tooth(from + t * (to - from), pitch * 0.286, length - notch - 0.008 * t);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function buildComb(M) {
  const g = new Group();
  mesh(combGeometry(-0.99, 0.99, [
    { from: -0.912, to: -0.046, count: 16, length: 0.245 },
    { from: -0.046, to: 0.917, count: 32, length: 0.235 },
  ]), M.acetate, g);
  // Gilded line set into the upper face, following the spine's taper.
  const line = new CatmullRomCurve3([
    new Vector3(-0.923, 0.079, 0.025), new Vector3(-0.45, 0.077, 0.024),
    new Vector3(0, 0.075, 0.024), new Vector3(0.9, 0.069, 0.021),
  ]);
  mesh(new TubeGeometry(line, 32, 0.004, 8, false), M.gold, g);
  return g;
}

function buildTailComb(M) {
  const g = new Group();
  mesh(combGeometry(-0.045, 0.811, [
    { from: 0.03, to: 0.735, count: 26, length: 0.194 },
  ]), M.acetate, g);
  // A slim steel pin, burnished point and stepped brass ferrule.
  mesh(latheX([
    [0, -1.13], [0.003, -1.129], [0.006, -1.117], [0.009, -1.06],
    [0.012, -0.64], [0.015, -0.25], [0.016, -0.126],
  ], 24), M.steel, g, [0, 0.043, 0]);
  mesh(latheX([
    [0.015, -0.148], [0.022, -0.147], [0.025, -0.135], [0.026, -0.10],
    [0.036, -0.079], [0.037, -0.068], [0.037, -0.031], [0.034, -0.023], [0, -0.023],
  ], 32), M.gold, g, [0, 0.043, 0]);
  for (const x of [-0.126, -0.111, -0.066]) {
    mesh(ringX(x < -0.1 ? 0.026 : 0.037, 0.003, x), M.blackChrome, g, [0, 0.043, 0]);
  }
  return g;
}

function bladeTeethShape(depth, width, teeth, toothLen) {
  // a clipper blade in the XY plane: x forward, y across
  const sh = new Shape();
  sh.moveTo(0, -width / 2);
  sh.lineTo(depth, -width / 2);
  const pitch = width / teeth;
  for (let i = 0; i < teeth; i++) {
    const y0 = -width / 2 + i * pitch;
    sh.lineTo(depth, y0 + pitch * 0.15);
    sh.lineTo(depth + toothLen, y0 + pitch * 0.32);
    sh.lineTo(depth + toothLen, y0 + pitch * 0.68);
    sh.lineTo(depth, y0 + pitch * 0.85);
  }
  sh.lineTo(depth, width / 2);
  sh.lineTo(0, width / 2);
  sh.lineTo(0, -width / 2);
  return sh;
}

function buildClippers(M) {
  const g = new Group();
  const body = latheX([
    [0.001, -0.95], [0.09, -0.945], [0.14, -0.91], [0.163, -0.82], [0.172, -0.5], [0.182, -0.1],
    [0.198, 0.2], [0.212, 0.42], [0.208, 0.5], [0.18, 0.555], [0.001, 0.56],
  ], 48);
  body.scale(1, 0.74, 1);
  mesh(body, M.black, g);
  mesh(ringX(0.214, 0.012, 0.4, 0.74), M.gold, g);
  const grip = latheX([
    [0.167, -0.69], [0.18, -0.66], [0.192, -0.19], [0.18, -0.17],
  ], 48);
  mesh(grip, texturedSleeve(M.satin, "grip"), g).scale.y = 0.74;
  for (const x of [-0.69, -0.65, -0.18]) mesh(ringX(x < -0.5 ? 0.177 : 0.19, 0.009, x, 0.74), M.goldBrushed, g);

  // Wide T-head with a brushed backplate and two countersunk fasteners.
  const fixed = extrude(bladeTeethShape(0.21, 0.54, 24, 0.055), 0.024, 0.002, 2);
  fixed.rotateX(Math.PI / 2);
  mesh(fixed, M.steel, g, [0.44, 0.108, 0]);
  const cutterGeo = extrude(bladeTeethShape(0.12, 0.49, 22, 0.04), 0.012, 0.002, 2);
  cutterGeo.rotateX(Math.PI / 2);
  const cutter = mesh(cutterGeo, M.blackChrome, g, [0.526, 0.084, 0]);
  for (const z of [-0.116, 0.116]) {
    mesh(new CylinderGeometry(0.039, 0.046, 0.014, 20), M.blackChrome, g, [0.557, 0.126, z]);
    mesh(new BoxGeometry(0.05, 0.004, 0.009), M.steel, g, [0.557, 0.134, z], [0, 0.55, 0]);
  }
  // Thumb slider, side lever and socket.
  mesh(new CapsuleGeometry(0.053, 0.118, 6, 20), M.blackChrome, g, [0.074, 0.14, 0], [0, 0, Math.PI / 2]).scale.x = 0.41;
  mesh(new CylinderGeometry(0.042, 0.047, 0.024, 28), M.gold, g, [0.10, 0.161, 0]);
  mesh(new CapsuleGeometry(0.03, 0.14, 6, 16), M.goldBrushed, g, [0.24, -0.016, 0.202], [0, 0, -1.1]);
  mesh(new CylinderGeometry(0.04, 0.052, 0.02, 16), M.gold, g, [-0.954, 0, 0], [0, 0, Math.PI / 2]);
  g.userData.cutter = cutter;
  return g;
}

const SHADES = ["#f3e2b6", "#e4c27f", "#cfa055", "#b47d3c", "#91592b", "#6d3d20", "#53301a", "#3a2214", "#261710"];

function buildShadeFan(M, lite) {
  const g = new Group();
  const card = new Shape();
  const L = 1.15;
  const W = 0.15;
  card.moveTo(0, -W / 2);
  card.lineTo(L - W / 2, -W / 2);
  card.quadraticCurveTo(L, -W / 2, L, 0);
  card.quadraticCurveTo(L, W / 2, L - W / 2, W / 2);
  card.lineTo(0, W / 2);
  card.quadraticCurveTo(-W / 2, W / 2, -W / 2, 0);
  card.quadraticCurveTo(-W / 2, -W / 2, 0, -W / 2);
  const geo = extrude(card, 0.012, 0.002, 8);
  const cards = SHADES.map((hex, i) => {
    const Mat = lite ? MeshStandardMaterial : MeshPhysicalMaterial;
    const mat = new Mat({ color: new Color(hex), roughness: 0.56 });
    // Fibres run the length of each shade sample. A curved highlight crosses
    // the strands as the fan opens, with a brass wrap at the bound end.
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = "varying vec2 swatch;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>", "#include <begin_vertex>\nswatch = position.xy;"
      );
      shader.fragmentShader = "varying vec2 swatch;\n" + shader.fragmentShader.replace(
        "#include <opaque_fragment>", /* glsl */ `
        float across = swatch.y / 0.075;
        float along = swatch.x + 0.065 * across * across;
        float strand = swatch.y * 148.0 + 0.15 * sin(11.0 * swatch.x + 3.0 * across);
        float textureWeight = 1.0 - smoothstep(0.3, 1.3, fwidth(strand));
        float fibres = 1.0 + textureWeight * (0.23 * sin(6.28 * strand) + 0.12 * sin(3.85 * strand));
        float highlight = along - 0.69 - 0.18 * dot(normal, normalize(vViewPosition));
        vec3 hair = outgoingLight * (0.85 - 0.52 * across * across);
        hair += mix(diffuseColor.rgb, vec3(1.0), 0.46) * 0.31 * exp(-64.0 * highlight * highlight);
        hair *= fibres * (0.47 + 0.53 * smoothstep(0.35, 0.64, swatch.x));
        float goldBand = smoothstep(0.30, 0.31, swatch.x) - smoothstep(0.35, 0.36, swatch.x);
        vec3 handle = vec3(0.036, 0.029, 0.025) + vec3(0.74, 0.47, 0.19) * goldBand;
        outgoingLight = mix(handle, hair, smoothstep(0.36, 0.37, swatch.x));
        #include <opaque_fragment>`
      );
    };
    const m = mesh(geo, mat, g, [0, 0, (i - 4) * 0.016]);
    return m;
  });
  mesh(new CylinderGeometry(0.045, 0.045, 0.18, 24), M.gold, g, [0, 0, 0], [Math.PI / 2, 0, 0]);
  mesh(new TorusGeometry(0.05, 0.012, 8, 32), M.gold, g, [0, 0, 0.082]);
  mesh(new CylinderGeometry(0.027, 0.027, 0.012, 24), M.blackChrome, g, [0, 0, 0.092], [Math.PI / 2, 0, 0]);
  g.userData.cards = cards;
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

  const narrowQuery = window.matchMedia("(max-width: 899px), (max-width: 1080px) and (max-height: 540px)");
  const lowPower =
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
    (navigator.deviceMemory && navigator.deviceMemory <= 4);
  const lite = !!(narrowQuery.matches || lowPower);

  let pxRatio = Math.min(window.devicePixelRatio || 1, narrowQuery.matches ? 1.5 : 2);
  renderer.setPixelRatio(pxRatio);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;

  const scene = new Scene();
  scene.environment = studioEnvironment(renderer);
  scene.environmentIntensity = 0.95;
  const camera = new PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(0, 0, 7.2);

  const key = new DirectionalLight(0xfff1dc, 1.4);
  key.position.set(-3, 4, 5);
  const rim = new DirectionalLight(0xe0b062, 2.6);
  rim.position.set(4, 1.5, -3);
  const fill = new DirectionalLight(0x9aa6b4, 0.25);
  fill.position.set(2, -3, 2);
  const sweepLight = new PointLight(0xffe6b5, 0, 4.5, 1.6);
  scene.add(key, rim, fill, sweepLight);

  const root = new Group();
  scene.add(root);
  const stage = new Group(); // the tools
  root.add(stage);

  const M = makeMaterials(lite);
  const tools = {
    D: buildDryer(M),
    S: buildScissors(M),
    C: buildComb(M),
    T: buildTailComb(M),
    B: buildClippers(M),
    F: buildShadeFan(M, lite),
  };
  const holders = {};
  for (const t of TOOLS) {
    holders[t] = new Group();
    holders[t].add(tools[t]);
    stage.add(holders[t]);
  }
  const rand = mulberry32(20261215);
  const phase = Object.fromEntries(TOOLS.map((t) => [t, rand() * Math.PI * 2]));

  const uniforms = {
    uTime: { value: 0 },
    uMotion: { value: reduced ? 0 : 1 },
    uPx: { value: pxRatio },
    uDim: { value: 1 },
  };

  /* airflow from the dryer nozzle ------------------------------------ */
  const AIR = lite ? 900 : 1600;
  const airSeed = new Float32Array(AIR * 4);
  for (let i = 0; i < AIR; i++) airSeed.set([rand(), rand(), rand(), rand()], i * 4);
  const airGeo = new BufferGeometry();
  airGeo.setAttribute("position", new BufferAttribute(new Float32Array(AIR * 3), 3));
  airGeo.setAttribute("aSeed", new BufferAttribute(airSeed, 4));
  const airUniforms = {
    ...uniforms,
    uAir: { value: 0 },
    uSpiral: { value: 0 },
    uTurb: { value: 0 },
    uHeat: { value: 0.5 },
    uMouth: { value: tools.D.userData.mouth },
  };
  const air = new Points(airGeo, new ShaderMaterial({
    vertexShader: AIR_VERT,
    fragmentShader: DOT_FRAG,
    uniforms: airUniforms,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  }));
  air.frustumCulled = false;
  tools.D.add(air);
  // warm glow in the nozzle mouth
  const glowMat = new ShaderMaterial({
    vertexShader: GLOW_VERT,
    fragmentShader: GLOW_FRAG,
    uniforms: { uColor: { value: new Color(1, 0.62, 0.28) }, uAlpha: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });
  const glow = mesh(new PlaneGeometry(0.9, 0.5), glowMat, tools.D, [1.21, 0, 0], [0, Math.PI / 2, 0]);
  glow.scale.set(0.7, 1, 1);

  /* tray (consult), baseline ruler (compare), ripples (visit) ---------- */
  const gold = [0.95, 0.76, 0.42];
  const trayMat = lineMaterial(gold);
  const tray = new LineLoop(geometryFrom(roundedRectPoints(2.75, 2.95, 0.16)), trayMat);
  tray.position.set(0.02, -0.02, -0.12);
  stage.add(tray);
  const trayInner = new LineLoop(geometryFrom(roundedRectPoints(2.6, 2.8, 0.12)), trayMat);
  trayInner.position.copy(tray.position);
  stage.add(trayInner);

  const rulerPts = [[-1.5, 0, 0], [1.5, 0, 0]];
  for (let i = 0; i <= 30; i++) {
    const x = -1.5 + i * 0.1;
    const h = i % 5 === 0 ? 0.1 : 0.045;
    rulerPts.push([x, 0, 0], [x, -h, 0]);
  }
  const rulerMat = lineMaterial(gold);
  const ruler = new LineSegments(geometryFrom(rulerPts), rulerMat);
  ruler.position.set(0, -1.02, 0);
  stage.add(ruler);

  // hygiene: a ring the light runs around
  const sealMat = lineMaterial(gold);
  const seal = new LineLoop(geometryFrom(circlePoints(1.62, 120, "xy")), sealMat);
  seal.position.z = -0.05;
  stage.add(seal);

  const rippleMats = [lineMaterial(gold), lineMaterial(gold)];
  const ripples = rippleMats.map((m) => {
    const r = new LineLoop(geometryFrom(circlePoints(1, 72, "xz")), m);
    r.position.set(0, -0.86, 0.1);
    stage.add(r);
    return r;
  });

  /* price ledger (menu) ------------------------------------------------- */
  const ranges = readRanges().map(([lo, hi]) => new Vector2(priceToX(lo), priceToX(hi)));
  const barAttr = [];
  const barIndex = [];
  for (let row = 0; row < 13; row++) {
    const b = row * 4;
    barAttr.push([row, 0, -1], [row, 1, -1], [row, 0, 1], [row, 1, 1]);
    barIndex.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }
  const barGeo = new BufferGeometry();
  barGeo.setAttribute("position", new BufferAttribute(new Float32Array(13 * 4 * 3), 3));
  barGeo.setAttribute("aBar", new BufferAttribute(new Float32Array(barAttr.flat()), 3));
  barGeo.setIndex(barIndex);
  const barUniforms = { ...uniforms, uRanges: { value: ranges }, uGrow: { value: 0 }, uAlpha: { value: 0 } };
  const bars = new Mesh(barGeo, new ShaderMaterial({
    vertexShader: BAR_VERT,
    fragmentShader: BAR_FRAG,
    uniforms: barUniforms,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  }));
  bars.frustumCulled = false;
  root.add(bars);

  /* dust ---------------------------------------------------------------- */
  const DUST = lite ? 120 : 220;
  const dustPos = new Float32Array(DUST * 3);
  const dustSeed = new Float32Array(DUST * 4);
  for (let i = 0; i < DUST; i++) {
    dustPos.set([(rand() - 0.5) * 10, (rand() - 0.5) * 5.2, -3 + rand() * 4.5], i * 3);
    dustSeed.set([rand(), rand(), rand(), rand()], i * 4);
  }
  const dustGeo = new BufferGeometry();
  dustGeo.setAttribute("position", new BufferAttribute(dustPos, 3));
  dustGeo.setAttribute("aSeed", new BufferAttribute(dustSeed, 4));
  const dust = new Points(dustGeo, new ShaderMaterial({
    vertexShader: DUST_VERT,
    fragmentShader: DOT_FRAG,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  }));
  dust.frustumCulled = false;
  scene.add(dust);

  /* layout + scroll mapping ------------------------------------------- */
  let width = 0;
  let height = 0;
  let keyframes = [];
  let forced = null;
  const current = { ...FLAT.arrive };
  let target = { ...current };
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

  function fitCanvas() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h || (w === width && h === height)) return;
    width = w;
    height = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dirty = true;
  }

  // Keep a single WebGL context. On a phone the canvas lives in the page
  // flow, so the compositor scrolls the tools and the text together.
  const slots = new Map();
  function layoutStages() {
    if (!narrowQuery.matches) {
      document.body.prepend(canvas);
      for (const slot of slots.values()) slot.remove();
      slots.clear();
    } else {
      for (const el of document.querySelectorAll("[data-stage]")) {
        if (el.dataset.stage.endsWith("-dim")) continue;
        const mark = el.querySelector(".wordmark");
        const host = mark || el.querySelector(":scope > .container") || el;
        const slot = document.createElement("span");
        slot.className = "tool-stage";
        slot.setAttribute("aria-hidden", "true");
        host.prepend(slot);
        slots.set(el, slot);
      }
    }
    dust.visible = !narrowQuery.matches;
    computeKeyframes();
  }

  // The part of the screen a section's text leaves free for the tools.
  const COLUMN = ".chapter-inner, .page-hero-inner, .prose, .compare-layout, .menu-head-inner, .visit-inner, .section-head";
  function freeZone(el) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const header = document.querySelector(".site-header");
    const z = { fl: 0.5, fr: 0.975, ft: header ? Math.min(0.2, header.getBoundingClientRect().bottom / vh + 0.01) : 0.08, fb: 0.98 };
    const mark = el.querySelector(".wordmark");
    if (mark) {
      // hero: beside the wordmark (its glyphs, not its block boxes), above the intro text
      const range = document.createRange();
      const walk = document.createTreeWalker(mark, NodeFilter.SHOW_TEXT);
      let right = 0;
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (!n.nodeValue.trim()) continue;
        range.selectNodeContents(n);
        for (const rect of range.getClientRects()) right = Math.max(right, rect.right);
      }
      z.fl = Math.min(0.72, (right || mark.getBoundingClientRect().right) / vw);
      const cue = el.querySelector(".scroll-cue");
      if (cue && cue.offsetWidth) z.fr = Math.max(z.fl + 0.2, Math.min(0.975, cue.getBoundingClientRect().left / vw - 0.012));
      const grid = el.querySelector(".hero-grid");
      if (grid) z.fb = Math.max(z.ft + 0.25, (grid.getBoundingClientRect().top - el.getBoundingClientRect().top) / vh - 0.02);
      return z;
    }
    const col = el.querySelector(COLUMN);
    if (col) z.fl = Math.min(0.75, col.getBoundingClientRect().right / vw);
    return z;
  }

  function computeKeyframes() {
    const vh = window.innerHeight;
    const sy = window.scrollY;
    keyframes = Array.from(document.querySelectorAll("[data-stage]"))
      .map((el) => {
        const r = el.getBoundingClientRect();
        const top = r.top + sy;
        const y = Math.max(0, top + Math.min(r.height, vh) * 0.5 - vh * 0.5);
        const base = FLAT[el.dataset.stage] || FLAT.arrive;
        if (narrowQuery.matches) return { y, name: el.dataset.stage, p: base, slot: slots.get(el) };
        return { y, name: el.dataset.stage, p: { ...base, ...freeZone(el) } };
      })
      .sort((a, b) => a.y - b.y);
    dirty = true;
  }

  let entry = 1;
  function targetAt(scrollY) {
    if (narrowQuery.matches) {
      // Choose by the illustration itself, not the centre of a tall chapter.
      let closest = null;
      let distance = Infinity;
      let mid = 0;
      for (const item of keyframes) {
        if (!item.slot) continue;
        const rect = item.slot.getBoundingClientRect();
        if (rect.bottom <= 0 || rect.top >= innerHeight) continue;
        const center = rect.top + rect.height / 2;
        const d = Math.abs(center - innerHeight / 2);
        if (d < distance) {
          closest = item;
          distance = d;
          mid = center;
        }
      }
      if (!closest) return null;
      if (canvas.parentElement !== closest.slot) {
        closest.slot.append(canvas);
        dirty = true;
      }
      entry = reduced ? 1 : smooth(0, 0.55, 1 - mid / innerHeight);
      return forced || closest.p;
    }
    entry = 1;
    if (forced) return forced;
    if (!keyframes.length) return FLAT.arrive;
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

  const MAX_OPEN = 0.72; // radians between the blades when fully open

  function apply(p, t) {
    const narrow = narrowQuery.matches;
    const dim = p.dim * (narrow ? p.mdim : 1);
    uniforms.uDim.value = dim;
    renderer.toneMappingExposure = 0.25 + 0.8 * dim;
    scene.environmentIntensity = 0.95 * (0.3 + 0.7 * dim);
    key.intensity = 1.4 * dim;
    rim.intensity = 2.6 * dim;

    // tools
    for (const k of TOOLS) {
      const h = holders[k];
      const s = p[k + "s"];
      h.visible = s > 0.004;
      if (!h.visible) continue;
      const bob = Math.sin(t * 0.7 + phase[k]) * 0.035 * p.idle;
      const sway = Math.sin(t * 0.4 + phase[k]) * 0.07 * p.idle;
      h.position.set(p[k + "x"], p[k + "y"] + bob, p[k + "z"]);
      h.rotation.set(p[k + "rx"], p[k + "ry"] + sway, p[k + "rz"]);
      h.scale.setScalar(s);
    }

    // scissors: a set opening, plus snips that follow the scroll position
    const snipWave = reduced ? 0.45 : 0.5 - 0.5 * Math.cos(window.scrollY / 46);
    const open = clamp01(p.open + p.snip * snipWave * 0.9) * MAX_OPEN;
    const [ha, hb] = tools.S.userData.halves;
    ha.rotation.z = -open / 2;
    hb.rotation.z = open / 2;
    // visit: the closed scissors turn slowly over the salon
    tools.S.rotation.x = pinSpin;

    // clippers buzz
    const buzz = reduced ? 0 : p.buzz;
    tools.B.userData.cutter.position.z = Math.sin(t * 170) * 0.012 * buzz;
    tools.B.position.set(Math.sin(t * 97) * 0.004 * buzz, Math.cos(t * 131) * 0.004 * buzz, 0);

    // comb glides through the dryer's air
    tools.C.position.x = Math.sin(t * 0.8) * 0.22 * p.glide * (reduced ? 0 : 1);

    // shade fan opens card by card
    tools.F.userData.cards.forEach((c, i) => {
      const f = clamp01(p.fan * entry * 1.4 - (i / 8) * 0.4);
      c.rotation.z = (i - 4) * 0.165 * f;
    });

    // airflow
    airUniforms.uAir.value = p.air * (tools.D.parent.visible ? 1 : 0) * (narrow ? 0.45 : 1);
    airUniforms.uSpiral.value = p.spiral;
    airUniforms.uTurb.value = p.turb;
    airUniforms.uHeat.value = p.heat;
    glowMat.uniforms.uAlpha.value = p.air * (0.15 + 0.85 * p.heat) * 0.9 * dim;
    glowMat.uniforms.uColor.value.setRGB(1, 0.62 + 0.3 * (1 - p.heat), 0.28 + 0.6 * (1 - p.heat));

    // hygiene: a light passes around the tools while they turn
    const sa = reduced ? 0.7 : t * 0.9;
    sweepLight.position.set(Math.cos(sa) * 1.3 + root.position.x, Math.sin(sa) * 1.1 + root.position.y, 1.1);
    sweepLight.intensity = p.sweep * 9 * dim;
    stage.rotation.z = reduced ? 0 : p.spin * Math.sin(t * 0.3) * 0.35;

    trayMat.uniforms.uAlpha.value = p.tray * 0.55 * dim;
    sealMat.uniforms.uAlpha.value = p.sweep * 0.4 * dim;
    rulerMat.uniforms.uAlpha.value = p.ruler * 0.6 * dim;
    ripples.forEach((r, i) => {
      const ph = reduced ? 0.35 + i * 0.3 : (t * 0.3 + i * 0.5) % 1;
      r.scale.setScalar(0.12 + ph * 0.9);
      rippleMats[i].uniforms.uAlpha.value = p.pin * p.pin * (1 - ph) * 0.7 * dim;
    });
    barUniforms.uGrow.value = p.ledger * entry;
    barUniforms.uAlpha.value = smooth(0, 0.4, p.ledger) * 0.95 * dim;
    bars.visible = p.ledger > 0.002;

    // place everything: beside the text on wide screens, above it on narrow ones
    const visH = 2 * camera.position.z * Math.tan((camera.fov * Math.PI) / 360);
    const visW = visH * camera.aspect;
    const SIZE = 3.3; // the width and height a composition is designed to fill
    let px;
    let py;
    let scale;
    if (narrow) {
      scale = Math.min(visW, visH) * 0.88 / SIZE * p.nzoom;
      px = p.nx * scale;
      py = 0;
    } else {
      const l = p.fl + 0.015;
      const r = p.fr;
      const fitX = ((l + r) / 2 - 0.5) * visW;
      const fitY = (0.5 - (p.ft + p.fb) / 2) * visH;
      const fit = Math.min(((r - l) * visW) / SIZE, ((p.fb - p.ft) * visH) / SIZE, 1.15) * p.zoom;
      const fixed = Math.min(1, visW / 3.6) * p.zoom;
      px = fitX * p.free + p.x * (visW / 2) * (1 - p.free);
      py = fitY * p.free;
      scale = fit * p.free + fixed * (1 - p.free);
    }
    root.scale.setScalar(scale);
    root.position.x = px;
    root.position.y = py;
    root.rotation.y = p.rot + (narrow ? (1 - entry) * 0.22 : pointer.x * 0.16);
    root.rotation.x = p.tilt + (narrow ? 0 : pointer.y * 0.07);
  }

  /* loop --------------------------------------------------------------- */
  let dirty = true;
  let running = true;
  let last = performance.now();
  let time = 0;
  let slowFrames = 0;
  let resolveReady;
  const ready = new Promise((resolve) => { resolveReady = resolve; });
  let frames = 0;
  let pinSpin = 0;

  // The pin turns while the visit stage is showing, then settles facing front.
  function updateSpin(dt) {
    if (reduced) return;
    const turning = smooth(0.5, 1, current.pin);
    pinSpin += dt * 0.5 * turning;
    const home = Math.round(pinSpin / (Math.PI * 2)) * Math.PI * 2;
    pinSpin += (home - pinSpin) * (1 - turning) * (1 - Math.exp(-dt * 3));
  }

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (document.hidden || (frames > 0 && document.documentElement.classList.contains("preparing"))) return;

    if (dirty || !narrowQuery.matches) target = targetAt(window.scrollY);
    if (!target) {
      // A deep link can open between two illustrations.
      if (dirty) resolveReady();
      dirty = false;
      return;
    }
    if (dirty) fitCanvas();
    if (frames === 0) Object.assign(current, target);
    let moving = false;
    if (reduced || narrowQuery.matches) {
      for (const k of KEYS) {
        if (current[k] !== target[k]) moving = true;
        current[k] = target[k];
      }
      if (!reduced) time += dt;
    } else {
      const k = 1 - Math.exp(-dt * 4.5);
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
    updateSpin(dt);
    apply(current, time);
    renderer.render(scene, camera);
    dirty = false;

    if (frames === 0) {
      canvas.classList.add("is-ready");
      resolveReady();
    }
    // Drop resolution on devices that cannot keep up.
    frames++;
    if (frames > 20 && frames < 200 && dt > 0.034) slowFrames++;
    if (slowFrames > 40 && pxRatio > 1) {
      pxRatio = 1;
      renderer.setPixelRatio(1);
      uniforms.uPx.value = 1;
      dirty = true;
      slowFrames = -1000;
    }
  }

  /* events ------------------------------------------------------------- */
  narrowQuery.addEventListener("change", layoutStages);
  window.addEventListener("resize", computeKeyframes, { passive: true });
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
    resolveReady();
    canvas.classList.remove("is-ready");
    document.documentElement.classList.remove("has-scene");
    narrowQuery.removeEventListener("change", layoutStages);
    for (const slot of slots.values()) slot.remove();
  });

  layoutStages();
  requestAnimationFrame(frame);

  // Small hook for tests and for anyone tuning the stages in the console.
  const api = {
    ready,
    presets: PRESETS,
    stage(name) {
      forced = name ? FLAT[name] || null : null;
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
