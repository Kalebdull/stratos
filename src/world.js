// World builder: sky, light, terrain heightfield, water, clouds, zone wall.
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { textures, models } from './assets.js';
import LAYOUT from './park_layout.json';

// ---------------------------------------------------------------- noise
function mulberry(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export { mulberry };
function makeNoise(seed) {
  const rnd = mulberry(seed);
  const P = new Uint8Array(512), G = new Float32Array(256);
  const perm = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 512; i++) P[i] = perm[i & 255];
  for (let i = 0; i < 256; i++) G[i] = rnd();
  const v = (x, y) => G[P[(x & 255) + P[y & 255]]];
  const q = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const n2 = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = q(xf), w = q(yf);
    const a = v(xi, yi), b = v(xi + 1, yi), c = v(xi, yi + 1), d = v(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
  };
  const fbm = (x, y, oct = 5) => { let s = 0, a = 0.5, f = 1, t = 0; for (let i = 0; i < oct; i++) { s += a * n2(x * f, y * f); t += a; a *= 0.5; f *= 2.03; } return s / t; };
  const ridged = (x, y, oct = 5) => { let s = 0, a = 0.5, f = 1, t = 0; for (let i = 0; i < oct; i++) { s += a * (1 - Math.abs(n2(x * f, y * f) * 2 - 1)); t += a; a *= 0.5; f *= 2.1; } return s / t; };
  return { n2, fbm, ridged };
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- map configs
export const SIZE = 18000, SEG = 300;
const C = (h) => new THREE.Color(h);

const MAPCFG = {
  park: {
    seed: 71, sea: -9999, night: false, park: true, alt: [160, 420], minClear: 60, ceil: 650,
    sun: { elev: 4, az: 235 }, turb: 9, rayleigh: 3.6, mie: 0.012, mieG: 0.9, exposure: 0.6,
    fog: 0xe6b3c4, fogD: 0.00012, sunColor: 0xffc4a8, sunI: 2.8, hemi: [0xffd6e6, 0x6a6488, 1.0],
    cloudTint: 0xffd9e6, cloudAlt: [900, 1500], clouds: 70,
    height(n, x, z) {
      const r = Math.hypot(x, z);
      const hills = sstep(1700, 3600, r) * (n.ridged(x / 1800, z / 1800, 5) ** 1.6) * 1100;
      return 4 + n.fbm(x / 260, z / 260, 3) * 10 + hills;
    },
    color(h, slope, x, z) {
      const r = Math.hypot(x, z);
      const path = Math.min(Math.abs(r - 430), Math.abs(r - 1000), Math.abs(Math.abs(x) - 0) + (Math.abs(z) < 1400 ? 0 : 999), Math.abs(z - 0) + (Math.abs(x) < 1400 ? 0 : 999));
      if (r < 1500 && path < 16) return C('#b9aeb4').lerp(C('#9d929a'), Math.random() * 0.5);
      const c = C('#a9c48a').lerp(C('#c9cf8f'), Math.random() * 0.45);
      if (Math.random() < 0.12) c.lerp(C('#c2a98a'), 0.6);
      if (h > 120) c.lerp(C('#8fae86'), 0.5);
      if (slope > 0.55) c.lerp(C('#8c8399'), sstep(0.55, 0.85, slope));
      return c;
    },
  },
  coast: {
    seed: 11, sea: 0, night: false,
    sun: { elev: 7, az: 120 }, turb: 6, rayleigh: 2.6, mie: 0.006, mieG: 0.86, exposure: 0.62,
    fog: 0xf0b48e, fogD: 0.000085, sunColor: 0xffd2a6, sunI: 2.6, hemi: [0xffd8c0, 0x2a3c55, 0.9],
    water: 0x0c3d5e, cloudTint: 0xffe3cf, cloudAlt: [900, 1700], clouds: 95,
    height(n, x, z) {
      const big = n.fbm(x / 3200 + 7, z / 3200 - 3, 5);
      const isl = (big - 0.5) * 2100;
      const det = n.ridged(x / 700, z / 700, 4) * 160 * sstep(-40, 200, isl);
      const center = sstep(2500, 600, Math.hypot(x, z)); // keep a clear patch of sea near the middle
      return Math.max(-180, isl + det - center * 180);
    },
    color(h, slope) {
      if (h < 6) return C('#d9c39a');
      const g = C('#4f7d3a').lerp(C('#2f5a2c'), Math.random() * 0.3);
      if (h > 420 || slope > 0.55) g.lerp(C('#7a6f66'), sstep(0.45, 0.75, slope) * 0.9 + sstep(380, 600, h) * 0.7);
      if (h > 720) g.lerp(C('#f4f6f8'), sstep(720, 860, h));
      return g;
    },
  },
  canyon: {
    seed: 23, sea: -9999, night: false,
    sun: { elev: 38, az: 210 }, turb: 4, rayleigh: 1.4, mie: 0.004, mieG: 0.8, exposure: 0.48,
    fog: 0xe7c9a3, fogD: 0.00008, sunColor: 0xfff0dc, sunI: 3.2, hemi: [0xbfe0ff, 0x8a4a2a, 0.8],
    cloudTint: 0xffffff, cloudAlt: [1800, 2600], clouds: 45,
    height(n, x, z) {
      const t = n.fbm(x / 2200, z / 2200, 5);
      const v = Math.min(1, Math.max(0, (t - 0.38) * 2.4));
      const steps = 5, k = v * steps, fi = Math.floor(k), fr = k - fi;
      const ter = (fi + sstep(0.72, 0.92, fr)) / steps;
      const river = sstep(0.0, 0.05, Math.abs(n.fbm(x / 5000 + 3, z / 5000) - 0.5));
      return ter * 820 * river + n.fbm(x / 180, z / 180, 3) * 22 + 40;
    },
    color(h, slope) {
      const band = Math.floor(h / 55) % 3;
      const c = [C('#c8643a'), C('#d98250'), C('#a94a2c')][band];
      if (slope < 0.25) c.lerp(C('#d9a36b'), 0.75);
      if (h < 70) c.lerp(C('#b98a5e'), 0.6);
      return c;
    },
  },
  polar: {
    seed: 37, sea: 0, night: false,
    sun: { elev: 11, az: 250 }, turb: 2.5, rayleigh: 3.2, mie: 0.004, mieG: 0.9, exposure: 0.55,
    fog: 0xcfe0f0, fogD: 0.00009, sunColor: 0xfff1df, sunI: 2.6, hemi: [0xd6e8ff, 0x46607a, 1.0],
    water: 0x123248, cloudTint: 0xf4f8ff, cloudAlt: [1500, 2300], clouds: 80,
    height(n, x, z) {
      const r = n.ridged(x / 2600, z / 2600, 6);
      const mask = sstep(0.35, 0.65, n.fbm(x / 6000 + 9, z / 6000, 3));
      return (r ** 2.4) * 2300 * mask - 120 + n.fbm(x / 300, z / 300, 3) * 40;
    },
    color(h, slope) {
      if (h < 4) return C('#dfe9f2');
      const c = C('#f5f8fb');
      if (slope > 0.5) c.lerp(C('#3d4652'), sstep(0.5, 0.8, slope));
      return c;
    },
  },
  aurora: {
    seed: 53, sea: 0, night: true,
    sun: { elev: -20, az: 0 }, exposure: 0.9,
    fog: 0x07121c, fogD: 0.00009, sunColor: 0x8fb7ff, sunI: 0.9, hemi: [0x5a7fb0, 0x0a0f18, 0.7],
    water: 0x050b14, cloudTint: 0x3a5068, cloudAlt: [1400, 2000], clouds: 50,
    height(n, x, z) {
      const r = n.ridged(x / 2400, z / 2400, 6);
      const mask = sstep(0.3, 0.6, n.fbm(x / 5000 - 4, z / 5000, 3));
      return (r ** 2.2) * 2000 * mask - 100;
    },
    color(h, slope) {
      if (h < 4) return C('#1c2a38');
      const c = C('#9fb4d0');
      if (slope > 0.5) c.lerp(C('#141a22'), sstep(0.5, 0.8, slope));
      return c;
    },
  },
};

const _s = new THREE.Vector3(), _t = new THREE.Vector3();
function segDist(p, a, b) {
  _s.subVectors(b, a); const l2 = _s.lengthSq();
  const t = l2 ? Math.max(0, Math.min(1, _t.subVectors(p, a).dot(_s) / l2)) : 0;
  return _t.copy(a).addScaledVector(_s, t).distanceTo(p);
}

// ---------------------------------------------------------------- world
export class World {
  constructor(scene, renderer, mapId) {
    this.scene = scene; this.renderer = renderer; this.mapId = mapId;
    this.cfg = MAPCFG[mapId];
    this.group = new THREE.Group();
    scene.add(this.group);
    this.noise = makeNoise(this.cfg.seed);
    this.time = 0;
    this.buildSky();
    this.buildTerrain();
    if (this.cfg.sea > -1000) this.buildWater();
    this.buildClouds();
    this.buildZone();
    if (this.cfg.park) this.buildPark();
  }

  buildSky() {
    const cfg = this.cfg, r = this.renderer;
    this.scene.fog = new THREE.FogExp2(cfg.fog, cfg.fogD);
    const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - cfg.sun.elev), THREE.MathUtils.degToRad(cfg.sun.az));
    this.sunDir = sunDir;
    const pm = new THREE.PMREMGenerator(r);
    if (!cfg.night) {
      const sky = new Sky();
      sky.scale.setScalar(450000);
      const u = sky.material.uniforms;
      u.turbidity.value = cfg.turb; u.rayleigh.value = cfg.rayleigh; u.mieCoefficient.value = cfg.mie; u.mieDirectionalG.value = cfg.mieG;
      u.sunPosition.value.copy(sunDir);
      this.group.add(sky);
      const envScene = new THREE.Scene();
      const s2 = new Sky(); s2.scale.setScalar(1000); Object.assign(s2.material.uniforms, THREE.UniformsUtils.clone(u)); s2.material.uniforms.sunPosition.value.copy(sunDir);
      envScene.add(s2);
      this.env = pm.fromScene(envScene).texture;
    } else {
      const sky = new THREE.Mesh(new THREE.SphereGeometry(60000, 48, 24), new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { time: { value: 0 } },
        vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position = p.xyww; }',
        fragmentShader: `varying vec3 vD; uniform float time;
          float h(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
          void main(){
            float y = vD.y;
            vec3 c = mix(vec3(0.02,0.05,0.08), vec3(0.004,0.008,0.02), smoothstep(-0.05,0.6,y));
            c += vec3(0.05,0.18,0.16)*exp(-abs(y)*9.0);
            vec3 q = vD*420.0; vec3 id = floor(q); float s = h(id);
            float star = step(0.9965, s) * smoothstep(0.5,0.0,length(fract(q)-0.5)) * smoothstep(0.0,0.2,y);
            c += vec3(0.9,0.95,1.0) * star * (0.6+0.4*sin(time*2.0+s*50.0));
            gl_FragColor = vec4(c,1.0);
          }`,
      }));
      sky.frustumCulled = false;
      this.group.add(sky);
      this.nightSky = sky;
      // aurora curtains
      this.auroras = [];
      for (let i = 0; i < 5; i++) {
        const geo = new THREE.PlaneGeometry(26000, 7000, 128, 1);
        const pos = geo.attributes.position;
        for (let k = 0; k < pos.count; k++) { const x = pos.getX(k); pos.setZ(k, Math.sin(x / 3000 + i * 1.7) * 2600); }
        const m = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
          uniforms: { time: { value: 0 }, seed: { value: i * 3.1 } },
          vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
          fragmentShader: `varying vec2 vUv; uniform float time; uniform float seed;
            void main(){
              float x = vUv.x*30.0 + seed;
              float rays = 0.5+0.5*sin(x*3.1 + time*0.7 + sin(x*0.7 - time*0.4)*3.0);
              rays *= 0.6+0.4*sin(x*11.0 + time*1.3);
              float v = vUv.y;
              float a = smoothstep(0.0,0.12,v) * pow(1.0-v, 1.8) * rays;
              vec3 col = mix(vec3(0.1,1.0,0.6), vec3(0.6,0.2,1.0), smoothstep(0.35,0.95,v));
              a *= smoothstep(0.0,0.15,vUv.x)*smoothstep(1.0,0.85,vUv.x);
              gl_FragColor = vec4(col*1.6, a*0.55);
            }`,
        });
        const mesh = new THREE.Mesh(geo, m);
        mesh.position.set((i - 2) * 3000, 5200 + i * 300, -9000 + i * 4200);
        mesh.rotation.y = 0.4 * (i % 2 ? 1 : -1);
        this.group.add(mesh);
        this.auroras.push(m);
      }
      const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: textures.soft, color: new THREE.Color(0xdfe8ff).multiplyScalar(3), fog: false, depthWrite: false, toneMapped: false }));
      moon.scale.setScalar(2600); moon.position.set(-20000, 14000, -30000);
      this.group.add(moon);
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x0b1622);
      const l = new THREE.Mesh(new THREE.SphereGeometry(10, 16, 8), new THREE.MeshBasicMaterial({ color: 0x2aa882, side: THREE.BackSide }));
      envScene.add(l);
      const top = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshBasicMaterial({ color: 0x86b4ff, side: THREE.DoubleSide }));
      top.position.y = 8; top.rotation.x = Math.PI / 2; envScene.add(top);
      this.env = pm.fromScene(envScene, 0.05).texture;
    }
    this.scene.environment = this.env;
    this.scene.environmentIntensity = cfg.night ? 0.45 : 1;
    this.scene.background = cfg.night ? new THREE.Color(0x02040a) : null;
    const sun = new THREE.DirectionalLight(cfg.sunColor, cfg.sunI);
    sun.position.copy(cfg.night ? new THREE.Vector3(-0.5, 0.5, -0.7) : sunDir).multiplyScalar(1000);
    this.group.add(sun);
    this.sun = sun;
    this.group.add(new THREE.HemisphereLight(cfg.hemi[0], cfg.hemi[1], cfg.hemi[2]));
    r.toneMappingExposure = cfg.exposure;
  }

  buildTerrain() {
    const cfg = this.cfg, n = this.noise;
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const H = new Float32Array((SEG + 1) * (SEG + 1));
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      // fade to flat sea/desert floor at the map edge
      const edge = sstep(SIZE * 0.5, SIZE * 0.42, Math.max(Math.abs(x), Math.abs(z)));
      const base = cfg.sea > -1000 ? -160 : 40;
      const h = cfg.height(n, x, z) * edge + base * (1 - edge);
      H[i] = h; pos.setY(i, h);
    }
    this.H = H;
    geo.computeVertexNormals();
    const nor = geo.attributes.normal, cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const slope = 1 - nor.getY(i);
      const c = cfg.color(H[i], slope * 2.2, pos.getX(i), pos.getZ(i));
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const tex = textures.noise.clone(); tex.repeat.set(220, 220); tex.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, map: cfg.park ? null : tex });
    this.terrain = new THREE.Mesh(geo, mat);
    this.group.add(this.terrain);
    // outer skirt so the horizon never shows a hard edge
    const skirt = new THREE.Mesh(new THREE.RingGeometry(SIZE * 0.49, 140000, 64, 1).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: cfg.sea > -1000 ? cfg.water : 0xc49067, roughness: cfg.sea > -1000 ? 0.25 : 0.95 }));
    skirt.position.y = cfg.sea > -1000 ? -2 : 40;
    this.group.add(skirt);
  }

  heightAt(x, z) {
    const half = SIZE / 2;
    const fx = ((x + half) / SIZE) * SEG, fz = ((z + half) / SIZE) * SEG;
    if (fx < 0 || fz < 0 || fx >= SEG || fz >= SEG) return this.cfg.sea > -1000 ? 0 : 40;
    const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz, W = SEG + 1;
    const a = this.H[iz * W + ix], b = this.H[iz * W + ix + 1], c = this.H[(iz + 1) * W + ix], d = this.H[(iz + 1) * W + ix + 1];
    const h = a * (1 - tx) * (1 - tz) + b * tx * (1 - tz) + c * (1 - tx) * tz + d * tx * tz;
    return Math.max(h, this.cfg.sea > -1000 ? this.cfg.sea : -9999);
  }

  buildWater() {
    const nTex = textures.noise.clone(); nTex.repeat.set(900, 900); nTex.needsUpdate = true;
    this.waterTex = nTex;
    const mat = new THREE.MeshPhysicalMaterial({ color: this.cfg.water, roughness: 0.07, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.05, bumpMap: nTex, bumpScale: 0.6, envMapIntensity: 1.2 });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(SIZE * 1.02, SIZE * 1.02).rotateX(-Math.PI / 2), mat);
    water.position.y = this.cfg.sea;
    this.group.add(water);
  }

  buildClouds() {
    const cfg = this.cfg, rnd = mulberry(cfg.seed * 7);
    const puffs = [];
    for (let i = 0; i < cfg.clouds; i++) {
      const cx = (rnd() - 0.5) * SIZE * 1.3, cz = (rnd() - 0.5) * SIZE * 1.3;
      const cy = cfg.cloudAlt[0] + rnd() * (cfg.cloudAlt[1] - cfg.cloudAlt[0]);
      const n = 5 + Math.floor(rnd() * 8), w = 300 + rnd() * 600;
      for (let k = 0; k < n; k++) puffs.push([cx + (rnd() - 0.5) * w * 2, cy + (rnd() - 0.3) * 90, cz + (rnd() - 0.5) * w, 260 + rnd() * 380, rnd() * 6.28]);
    }
    const g = new THREE.InstancedBufferGeometry();
    const q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv;
    const off = new Float32Array(puffs.length * 4), rot = new Float32Array(puffs.length);
    puffs.forEach((p, i) => { off.set([p[0], p[1], p[2], p[3]], i * 4); rot[i] = p[4]; });
    g.setAttribute('iOff', new THREE.InstancedBufferAttribute(off, 4));
    g.setAttribute('iRot', new THREE.InstancedBufferAttribute(rot, 1));
    g.instanceCount = puffs.length;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { map: { value: textures.cloud }, tint: { value: new THREE.Color(cfg.cloudTint) }, shade: { value: new THREE.Color(cfg.night ? 0x0c1420 : 0x8d9db0) }, fogColor: { value: new THREE.Color(cfg.fog) }, fogDensity: { value: cfg.fogD * 0.7 } },
      vertexShader: `attribute vec4 iOff; attribute float iRot; varying vec2 vUv; varying float vF; varying float vY;
        void main(){ vUv = uv; vec4 mv = modelViewMatrix*vec4(iOff.xyz,1.0); float c=cos(iRot), s=sin(iRot);
          vec2 p = vec2(c*position.x-s*position.y, s*position.x+c*position.y); mv.xy += p*iOff.w*vec2(1.6,1.0);
          vF = -mv.z; vY = position.y; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 tint; uniform vec3 shade; uniform vec3 fogColor; uniform float fogDensity;
        varying vec2 vUv; varying float vF; varying float vY;
        void main(){ vec4 t = texture2D(map, vUv); float a = t.a;
          vec3 c = mix(shade, tint, smoothstep(-0.5, 0.35, vY) );
          float f = 1.0 - exp(-fogDensity*fogDensity*vF*vF);
          c = mix(c, fogColor, f);
          a *= smoothstep(40.0, 260.0, vF);
          if (a < 0.01) discard;
          gl_FragColor = vec4(c, a*0.92); }`,
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    this.group.add(mesh);
  }

  buildZone() {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { time: { value: 0 }, color: { value: new THREE.Color(0x9fb8ff) }, radius: { value: 1000 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: `varying vec2 vUv; varying vec3 vW; uniform float time; uniform vec3 color; uniform float radius;
        void main(){
          float ang = atan(vW.z, vW.x) * radius * 0.004;
          float hex = abs(fract(vW.y*0.012 + sin(ang*0.5)*0.1) - 0.5);
          float lines = smoothstep(0.47, 0.5, abs(fract(ang + time*0.15) - 0.5) + 0.0) + smoothstep(0.46,0.5,hex);
          float scan = smoothstep(0.0, 1.0, sin(vW.y*0.004 - time*1.4)*0.5+0.5);
          float near = smoothstep(2600.0, 300.0, distance(cameraPosition, vW));
          float a = (0.025 + lines*(0.05 + near*0.35) + scan*0.03 + near*0.12) * smoothstep(1.0, 0.55, vUv.y) * smoothstep(0.0,0.02,vUv.y);
          gl_FragColor = vec4(color*1.4, a);
        }`,
    });
    this.zone = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 160, 1, true), m);
    this.zone.scale.set(1000, 8000, 1000);
    this.zone.position.y = 3600;
    this.zone.renderOrder = 4;
    this.zone.frustumCulled = false;
    this.group.add(this.zone);
    this.zoneMat = m;
  }

  // ---------------------------------------------------------------- amusement park
  buildPark() {
    this.hasStructures = true;
    const L = this.layout = LAYOUT;
    const tint = { Rust: '#8a4a2c', Metal: '#b4bac4', PaintPink: '#f4a3be', PaintMint: '#9fe2c8', PaintCream: '#f3e6cc', PaintSky: '#a7cdf7', PaintLav: '#c3b3f2', Dark: '#2a2830' };
    const mats = {};
    for (const [k, v] of Object.entries(tint)) mats[k] = new THREE.MeshStandardMaterial({ color: v, roughness: k === 'Metal' ? 0.45 : 0.72, metalness: k === 'Metal' ? 0.6 : k === 'Rust' ? 0.3 : 0.05 });
    this.bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd49a').multiplyScalar(2.6), toneMapped: false });
    const park = models.park.clone(true);
    park.traverse((o) => {
      if (!o.isMesh) return;
      const n = (o.material?.name || '').split('.')[0];
      o.material = n === 'Bulb' ? this.bulbMat : mats[n] || o.material;
      o.receiveShadow = false; o.castShadow = false;
    });
    this.group.add(park);
    // coaster collision grid
    const P = L.coaster, cell = 120;
    this.cgrid = new Map(); this.csegs = [];
    for (let i = 0; i < P.length - 1; i++) {
      const a = new THREE.Vector3(...P[i]), b = new THREE.Vector3(...P[i + 1]);
      this.csegs.push([a, b]);
      const keys = new Set([[a.x, a.z], [b.x, b.z], [(a.x + b.x) / 2, (a.z + b.z) / 2]].map(([x, z]) => `${Math.floor(x / cell)},${Math.floor(z / cell)}`));
      keys.forEach((k) => { if (!this.cgrid.has(k)) this.cgrid.set(k, []); this.cgrid.get(k).push(i); });
    }
    this.cell = cell;
    this.legs = L.wheelLegs.map(([a, b]) => [new THREE.Vector3(...a), new THREE.Vector3(...b)]);
    // trees: soft blossom + green canopies scattered around the rides
    const rnd = mulberry(404);
    const N = 1400;
    const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), N);
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.35, 1, 6), new THREE.MeshStandardMaterial({ color: 0x6b5446, roughness: 1 }), N);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
    const palette = ['#7fae7a', '#93bf86', '#6e9c78', '#f2b8cb', '#f6c9a8', '#b7d38f'].map((c) => new THREE.Color(c));
    let n = 0;
    for (let i = 0; i < N * 3 && n < N; i++) {
      const a = rnd() * Math.PI * 2, r = 250 + rnd() * 2600;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (this.collide(ps.set(x, 30, z), 60) || this.collide(ps.set(x, 120, z), 60)) continue;
      if (Math.abs(Math.hypot(x, z) - 1000) < 40 || Math.abs(Math.hypot(x, z) - 430) < 30) continue;
      const y = this.heightAt(x, z), h = 10 + rnd() * 14, w = 6 + rnd() * 6;
      m.compose(ps.set(x, y + h * 0.5, z), q, sc.set(1.4, h, 1.4)); trunk.setMatrixAt(n, m);
      m.compose(ps.set(x, y + h + w * 0.55, z), q.setFromEuler(new THREE.Euler(rnd(), rnd(), 0)), sc.set(w, w * 0.85, w)); crown.setMatrixAt(n, m);
      crown.setColorAt(n, palette[Math.floor(rnd() * palette.length)]);
      q.identity();
      n++;
    }
    crown.count = trunk.count = n;
    this.group.add(crown, trunk);
  }

  /** true if a sphere at p with radius r touches a ride (park map only) */
  collide(p, r) {
    if (!this.hasStructures || !this.cgrid) return false;
    if (Math.abs(p.x) > 1500 || Math.abs(p.z) > 1500 || p.y > 470) return false;
    const L = this.layout;
    // ferris wheel (axle along z)
    const W = L.wheel, dx = p.x - W.c[0], dy = p.y - W.c[1], dz = p.z - W.c[2];
    if (Math.abs(dz) < 25 + r) {
      const q = Math.hypot(dx, dy);
      if (q < W.r + 22 + r) {
        if (Math.abs(dz) < 9 + r && Math.abs(q - W.r) < 3.5 + r) return true;
        if (q < 13 + r) return true;
        const step = (Math.PI * 2) / W.spokes, ang = Math.atan2(dy, dx), k = Math.round(ang / step);
        if (Math.abs(dz) < 9 + r && Math.abs(ang - k * step) * q < 2 + r) return true;
        const ga = k * step, gx = W.c[0] + Math.cos(ga) * W.r - p.x, gy = W.c[1] + Math.sin(ga) * W.r - 9 - p.y;
        if (gx * gx + gy * gy + dz * dz < (7 + r) ** 2) return true;
      }
    }
    for (const [a, b] of this.legs) if (segDist(p, a, b) < 3.5 + r) return true;
    // drop tower
    const T = L.tower;
    if (p.y < T.h + 22 && Math.hypot(p.x - T.c[0], p.z - T.c[2]) < (p.y > 222 && p.y < 238 ? 17 : 13) + r) return true;
    // tent
    const N = L.tent, td = Math.hypot(p.x - N.c[0], p.z - N.c[2]);
    if (td < N.r + r) { const top = td < N.r ? N.wall + (N.h - N.wall) * (1 - td / N.r) : N.wall; if (p.y < top + r) return true; }
    // carousel
    const CR = L.carousel;
    if (p.y < CR.h + r && Math.hypot(p.x - CR.c[0], p.z - CR.c[2]) < CR.r + 4 + r) return true;
    // gate towers + beam + sign
    const G = L.gate;
    if (Math.abs(p.z - G.c[2]) < 15 + r) {
      const ax = Math.abs(p.x - G.c[0]);
      if (Math.abs(ax - G.w / 2) < 15 + r && p.y < G.h + 28) return true;
      if (ax < G.w / 2 && p.y > G.beam - 7 - r && p.y < G.beam + 34 + r) return true;
    }
    // coaster track + supports
    const list = this.cgrid.get(`${Math.floor(p.x / this.cell)},${Math.floor(p.z / this.cell)}`);
    if (list) for (const i of list) { const [a, b] = this.csegs[i]; if (segDist(p, a, b) < 5 + r) return true; }
    if (p.y < 150) for (const s of L.supports) { const ddx = p.x - s[0], ddz = p.z - s[1]; if (ddx * ddx + ddz * ddz < (2 + r) ** 2 && p.y < s[2]) return true; }
    return false;
  }

  setZone(cx, cz, r) {
    this.zone.position.x = cx; this.zone.position.z = cz;
    this.zone.scale.x = this.zone.scale.z = Math.max(r, 1);
    this.zoneMat.uniforms.radius.value = Math.max(r, 1);
  }

  update(dt) {
    this.time += dt;
    this.zoneMat.uniforms.time.value = this.time;
    if (this.waterTex) { this.waterTex.offset.x = this.time * 0.003; this.waterTex.offset.y = this.time * 0.002; }
    if (this.nightSky) this.nightSky.material.uniforms.time.value = this.time;
    if (this.auroras) this.auroras.forEach((m) => { m.uniforms.time.value = this.time; });
    if (this.bulbMat) { const f = 2.2 + Math.sin(this.time * 7) * 0.25 + (Math.random() < 0.02 ? -1.2 : 0); this.bulbMat.color.set('#ffd49a').multiplyScalar(f); }
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.dispose) o.material.dispose(); });
    this.env?.dispose();
    this.scene.environment = null; this.scene.fog = null;
  }
}
