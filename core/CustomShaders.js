import * as THREE from 'three';

export const DEFAULT_VERTEX_SHADER = `varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec3 vViewDir;

void main() {
  vUv = uv;
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPosition.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vViewDir = normalize(cameraPosition - worldPosition.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}`;

export const SHADER_PRESETS = [
  {
    id: 'hologram',
    name: 'Hologram',
    colorA: '#38bdf8',
    colorB: '#0ea5e9',
    speed: 1.4,
    scale: 12.0,
    transparent: true,
    vertexShader: DEFAULT_VERTEX_SHADER,
    fragmentShader: `uniform float uTime;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uSpeed;
uniform float uScale;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec3 vViewDir;

void main() {
  float fresnel = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewDir)), 0.0), 2.4);
  float scan = sin(vWorldPos.y * uScale * 2.5 - uTime * uSpeed * 4.0) * 0.5 + 0.5;
  scan = smoothstep(0.35, 0.95, scan);
  vec3 col = mix(uColorB, uColorA, fresnel) * (0.75 + 0.75 * scan);
  float alpha = clamp(0.28 + fresnel * 0.72 + scan * 0.12, 0.2, 0.96);
  gl_FragColor = vec4(col, alpha);
}`
  },
  {
    id: 'lava',
    name: 'Lava / Magma',
    colorA: '#ff6a00',
    colorB: '#181214',
    speed: 0.7,
    scale: 3.5,
    transparent: false,
    vertexShader: DEFAULT_VERTEX_SHADER,
    fragmentShader: `uniform float uTime;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uSpeed;
uniform float uScale;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec3 vViewDir;

float hash(vec3 p) {
  return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
}

float noise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x),
        mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
        mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}

void main() {
  vec3 p = vWorldPos * uScale + vec3(0.0, uTime * uSpeed * 0.5, uTime * uSpeed * 0.25);
  float n = noise(p) * 0.6 + noise(p * 2.2) * 0.3 + noise(p * 4.5) * 0.1;
  float crack = smoothstep(0.46, 0.72, n);
  vec3 hotCore = uColorA * 1.65 + vec3(0.4, 0.25, 0.0) * crack;
  vec3 col = mix(uColorB, hotCore, crack);
  gl_FragColor = vec4(col, 1.0);
}`
  },
  {
    id: 'iridescent',
    name: 'Iridescent',
    colorA: '#a855f7',
    colorB: '#22d3ee',
    speed: 0.9,
    scale: 2.0,
    transparent: false,
    vertexShader: DEFAULT_VERTEX_SHADER,
    fragmentShader: `uniform float uTime;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uSpeed;
uniform float uScale;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec3 vViewDir;

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(vViewDir);
  float ndv = max(dot(N, V), 0.0);
  float shift = (1.0 - ndv) * 6.2831 * uScale * 0.5 + uTime * uSpeed;
  vec3 rainbow = 0.5 + 0.5 * cos(shift + vec3(0.0, 2.094, 4.188));
  vec3 base = mix(uColorB, uColorA, ndv);
  vec3 col = mix(base, rainbow, 0.65);
  float spec = pow(max(dot(reflect(-normalize(vec3(1.0, 1.4, 1.0)), N), V), 0.0), 28.0);
  gl_FragColor = vec4(col + vec3(0.7) * spec, 1.0);
}`
  },
  {
    id: 'toon',
    name: 'Toon / Cel',
    colorA: '#e8833a',
    colorB: '#1f1f24',
    speed: 0.0,
    scale: 1.0,
    transparent: false,
    vertexShader: DEFAULT_VERTEX_SHADER,
    fragmentShader: `uniform float uTime;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uSpeed;
uniform float uScale;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec3 vViewDir;

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(vViewDir);
  vec3 L = normalize(vec3(0.6, 1.0, 0.7));
  float diff = dot(N, L) * 0.5 + 0.5;
  float band = diff > 0.72 ? 1.0 : (diff > 0.42 ? 0.62 : 0.25);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.2);
  vec3 col = mix(uColorB, uColorA, band) + uColorA * step(0.65, rim) * 0.45;
  gl_FragColor = vec4(col, 1.0);
}`
  },
  {
    id: 'plasma',
    name: 'Energy Plasma',
    colorA: '#ec4899',
    colorB: '#3b82f6',
    speed: 1.2,
    scale: 4.0,
    transparent: false,
    vertexShader: DEFAULT_VERTEX_SHADER,
    fragmentShader: `uniform float uTime;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uSpeed;
uniform float uScale;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec3 vViewDir;

void main() {
  float t = uTime * uSpeed;
  vec3 p = vWorldPos * uScale;
  float w = sin(p.x + t) + sin(p.y * 1.3 - t * 1.2) + sin((p.z + p.x) * 0.8 + t * 0.7);
  float m = w / 6.0 + 0.5;
  vec3 col = mix(uColorB, uColorA, smoothstep(0.15, 0.85, m));
  float rim = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewDir)), 0.0), 2.0);
  gl_FragColor = vec4(col + col * rim * 0.6, 1.0);
}`
  }
];

export function getShaderPreset(presetId = 'hologram') {
  return SHADER_PRESETS.find(p => p.id === presetId) || SHADER_PRESETS[0];
}

/**
 * Creates a Three.js ShaderMaterial with standard uniforms and serializable metadata.
 * @param {object} [config]
 * @returns {THREE.ShaderMaterial}
 */
export function createCustomShaderMaterial(config = {}) {
  const preset = getShaderPreset(config.preset || 'hologram');
  const colorA = config.colorA || preset.colorA;
  const colorB = config.colorB || preset.colorB;
  const speed = config.speed !== undefined ? Number(config.speed) : preset.speed;
  const scale = config.scale !== undefined ? Number(config.scale) : preset.scale;
  const transparent =
    config.transparent !== undefined ? Boolean(config.transparent) : Boolean(preset.transparent);
  const vertexShader = config.vertexShader || preset.vertexShader;
  const fragmentShader = config.fragmentShader || preset.fragmentShader;

  const mat = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent,
    side: transparent ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uSpeed: { value: speed },
      uScale: { value: scale }
    }
  });

  mat.userData.customShader = {
    preset: config.preset || preset.id,
    colorA,
    colorB,
    speed,
    scale,
    transparent,
    vertexShader,
    fragmentShader
  };

  return mat;
}

/**
 * Updates uTime uniform on all ShaderMaterials inside a scene/group hierarchy.
 * @param {THREE.Object3D} root
 * @param {number} elapsedSeconds
 */
export function updateShaderUniforms(root, elapsedSeconds) {
  if (!root) return;
  root.traverse(node => {
    if (!node.isMesh || !node.material) return;
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    for (const m of mats) {
      if (m && m.isShaderMaterial && m.uniforms?.uTime) {
        m.uniforms.uTime.value = elapsedSeconds;
      }
    }
  });
}
