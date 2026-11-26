// Model loading + materials. GLBs come from blender/build_models.py and carry
// material names (Paint/Trim/Dark/Glass/GlowEngine/GlowAccent) that we swap
// for tuned physically based three.js materials per livery.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AIRCRAFT, LIV } from './data.js';

const BASE = import.meta.env.BASE_URL;
export const models = {};

export async function loadAll(onProgress) {
  const loader = new GLTFLoader();
  const ids = [...AIRCRAFT.map((a) => a.id), 'crate', 'park'];
  let done = 0;
  await Promise.all(ids.map((id) => new Promise((res, rej) => {
    loader.load(`${BASE}models/${id}.glb`, (g) => {
      models[id] = g.scene;
      g.scene.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingSphere(); } });
      done++; onProgress?.(done / ids.length); res();
    }, undefined, rej);
  })));
}

const matCache = new Map();
const glow = (hex, k) => new THREE.Color(hex).multiplyScalar(k);

export function liveryMaterials(liveryId) {
  if (matCache.has(liveryId)) return matCache.get(liveryId);
  const l = LIV[liveryId] || LIV.arctic;
  const m = {
    Paint: new THREE.MeshPhysicalMaterial({ color: l.paint, metalness: l.metal, roughness: l.rough, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.1 }),
    Trim: new THREE.MeshPhysicalMaterial({ color: l.trim, metalness: 0.65, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.15 }),
    Dark: new THREE.MeshStandardMaterial({ color: 0x0b0c0f, metalness: 0.9, roughness: 0.38 }),
    Glass: new THREE.MeshPhysicalMaterial({ color: 0x223852, metalness: 0.0, roughness: 0.02, clearcoat: 1, clearcoatRoughness: 0, iridescence: 0.6, iridescenceIOR: 1.5, envMapIntensity: 2.4, transparent: true, opacity: 0.42, depthWrite: false }),
    GlowAccent: new THREE.MeshBasicMaterial({ color: glow(l.accent, 2.6), toneMapped: false }),
    GlowEngine: new THREE.MeshBasicMaterial({ color: glow('#ff9a4a', 2.0), toneMapped: false }),
  };
  for (const k in m) m[k].name = k; // keep names so setLivery() can re-swap later
  // Paint detail in object space: panel lines, lighter belly (countershading) and accent stripes
  m.Paint.onBeforeCompile = (sh) => {
    sh.uniforms.uAccent = { value: new THREE.Color(l.accent) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP; varying vec3 vON;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position; vON = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP; varying vec3 vON; uniform vec3 uAccent;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.7 + 0.28, smoothstep(0.05, -0.7, vON.y));
        float onWing = step(2.4, abs(vOP.x)) * step(abs(vOP.y), 0.7);
        float stripe = onWing * (1.0 - smoothstep(0.22, 0.3, abs(abs(vOP.x) - 3.6)));
        float band = step(1.2, vOP.y) * (1.0 - smoothstep(0.18, 0.26, abs(vOP.y - 2.1)));
        diffuseColor.rgb = mix(diffuseColor.rgb, uAccent, clamp(stripe + band, 0.0, 1.0) * 0.85);
        vec3 q = vOP * vec3(1.05, 1.3, 0.62);
        vec3 d = abs(fract(q + 0.5) - 0.5);
        vec3 w = fwidth(q) * 1.1 + 1e-4;
        float lz = 1.0 - smoothstep(w.z * 0.6, w.z * 1.6, d.z);
        float lx = (1.0 - smoothstep(w.x * 0.6, w.x * 1.6, d.x)) * (1.0 - onWing * 0.0);
        float panel = max(lz, lx * 0.8);
        diffuseColor.rgb *= 1.0 - panel * 0.22;`);
  };
  m.Paint.customProgramCacheKey = () => 'paint-detail';
  matCache.set(liveryId, m);
  return m;
}

/** Clone a model and assign livery materials. Returns {root, engineMats}. */
export function makeModel(id, liveryId = 'arctic', { ownEngine = false } = {}) {
  const src = models[id];
  const root = src.clone(true);
  const mats = liveryMaterials(liveryId);
  const engineMat = ownEngine ? mats.GlowEngine.clone() : mats.GlowEngine;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const name = (o.material?.name || '').split('.')[0];
    if (name === 'GlowEngine') o.material = engineMat;
    else if (mats[name]) o.material = mats[name];
    o.castShadow = true;
    o.receiveShadow = true;
  });
  return { root, engineMat };
}

export function setLivery(root, liveryId) {
  const mats = liveryMaterials(liveryId);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const n = (o.material?.name || '').split('.')[0];
    if (n !== 'GlowEngine' && mats[n]) o.material = mats[n];
  });
}

// ----------------------------------------------------------- procedural textures
export function canvasTex(size, draw, { repeat = false, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 8;
  return t;
}

export const textures = {};
export function makeTextures() {
  textures.soft = canvasTex(128, (g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, s, s);
  });
  textures.smoke = canvasTex(256, (g, s) => {
    for (let i = 0; i < 26; i++) {
      const x = s / 2 + (Math.random() - 0.5) * s * 0.45, y = s / 2 + (Math.random() - 0.5) * s * 0.45, rr = s * (0.12 + Math.random() * 0.2);
      const r = g.createRadialGradient(x, y, 0, x, y, rr);
      r.addColorStop(0, 'rgba(255,255,255,0.35)'); r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, s, s);
    }
  });
  textures.cloud = canvasTex(256, (g, s) => {
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2, d = Math.random() * s * 0.25;
      const x = s / 2 + Math.cos(a) * d * 1.3, y = s / 2 + Math.sin(a) * d * 0.7, rr = s * (0.1 + Math.random() * 0.16);
      const r = g.createRadialGradient(x, y, 0, x, y, rr);
      r.addColorStop(0, 'rgba(255,255,255,0.42)'); r.addColorStop(0.6, 'rgba(255,255,255,0.15)'); r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, s, s);
    }
  });
  textures.noise = canvasTex(256, (g, s) => {
    const img = g.createImageData(s, s);
    for (let i = 0; i < s * s; i++) {
      const v = 150 + Math.random() * 105;
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, { repeat: true });
  textures.grid = canvasTex(512, (g, s) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = 2;
    for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * s / 8, 0); g.lineTo(i * s / 8, s); g.stroke(); g.beginPath(); g.moveTo(0, i * s / 8); g.lineTo(s, i * s / 8); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) g.fillRect(i * s / 8 - 2, j * s / 8 - 2, 4, 4);
  }, { repeat: true });
}

// ----------------------------------------------------------- thumbnails
let thumbR = null, thumbScene, thumbCam;
const thumbCache = new Map();
export function thumbnail(acId, liveryId, w = 360, h = 200) {
  const key = `${acId}|${liveryId}|${w}`;
  if (thumbCache.has(key)) return thumbCache.get(key);
  if (!thumbR) {
    thumbR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    thumbR.toneMapping = THREE.ACESFilmicToneMapping;
    thumbR.outputColorSpace = THREE.SRGBColorSpace;
    thumbScene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(thumbR);
    thumbScene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(5, 10, 6); thumbScene.add(d);
    thumbCam = new THREE.PerspectiveCamera(30, w / h, 0.1, 200);
  }
  thumbR.setSize(w, h, false);
  thumbCam.aspect = w / h; thumbCam.updateProjectionMatrix();
  const { root } = makeModel(acId, liveryId);
  thumbScene.add(root);
  const box = new THREE.Box3().setFromObject(root);
  const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3()).length();
  thumbCam.position.copy(c).add(new THREE.Vector3(-0.85, 0.55, -0.75).normalize().multiplyScalar(sz * 1.45));
  thumbCam.lookAt(c);
  thumbR.render(thumbScene, thumbCam);
  const url = thumbR.domElement.toDataURL('image/png');
  thumbScene.remove(root);
  thumbCache.set(key, url);
  return url;
}
