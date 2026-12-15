// Entry for the vendored three.js bundle used by public/scene.js.
// Rebuild (from a folder with three@0.187.0 and esbuild installed):
//   npx esbuild tools/three-entry.js --bundle --format=esm --minify \
//     --legal-comments=inline --outfile=public/vendor/three.min.js
// Add any class scene.js starts using to this list, then rebuild.
export {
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
} from "three";
