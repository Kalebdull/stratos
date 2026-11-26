// Effects: instanced billboard particles, tracers, ribbons, shockwaves.
import * as THREE from 'three';
import { textures } from './assets.js';

const V = new THREE.Vector3();

// ---------------------------------------------------------------- particles
const vert = /* glsl */`
attribute vec3 iPos; attribute float iSize; attribute vec4 iColor; attribute float iRot;
varying vec2 vUv; varying vec4 vColor; varying float vFog;
void main(){
  vUv = uv; vColor = iColor;
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  float c = cos(iRot), s = sin(iRot);
  vec2 p = vec2(c*position.x - s*position.y, s*position.x + c*position.y);
  mv.xy += p * iSize;
  vFog = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const frag = /* glsl */`
uniform sampler2D map; uniform vec3 fogColor; uniform float fogDensity; uniform float additive;
varying vec2 vUv; varying vec4 vColor; varying float vFog;
void main(){
  vec4 t = texture2D(map, vUv);
  vec4 col = vec4(vColor.rgb, vColor.a * t.a * t.r);
  float f = 1.0 - exp(-fogDensity*fogDensity*vFog*vFog);
  if (additive > 0.5) col.a *= (1.0 - f); else col.rgb = mix(col.rgb, fogColor, f);
  if (col.a < 0.003) discard;
  gl_FragColor = col;
}`;

export class ParticlePool {
  constructor(scene, max, { additive = false, map = textures.soft } = {}) {
    this.max = max; this.n = 0;
    const g = new THREE.InstancedBufferGeometry();
    const q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv;
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aRot = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.aPos); g.setAttribute('iSize', this.aSize); g.setAttribute('iColor', this.aCol); g.setAttribute('iRot', this.aRot);
    g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { map: { value: map }, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, additive: { value: additive ? 1 : 0 } },
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 3 : 2;
    scene.add(this.mesh);
    this.p = [];
    for (let i = 0; i < max; i++) this.p.push({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, max: 1, s0: 1, s1: 1, c0: new THREE.Color(), c1: new THREE.Color(), a0: 1, a1: 0, drag: 0, grav: 0, rot: 0, vr: 0 });
    this.geo = g;
  }
  emit(pos, vel, o) {
    if (this.n >= this.max) return;
    const p = this.p[this.n++];
    p.pos.copy(pos); p.vel.copy(vel || V.set(0, 0, 0));
    p.life = 0; p.max = o.life ?? 1;
    p.s0 = o.size ?? 1; p.s1 = o.size1 ?? p.s0;
    p.c0.set(o.color ?? 0xffffff); p.c1.set(o.color1 ?? o.color ?? 0xffffff);
    if (o.bright) { p.c0.multiplyScalar(o.bright); p.c1.multiplyScalar(o.bright); }
    p.a0 = o.alpha ?? 1; p.a1 = o.alpha1 ?? 0;
    p.drag = o.drag ?? 0; p.grav = o.grav ?? 0;
    p.rot = Math.random() * 6.28; p.vr = (Math.random() - 0.5) * (o.spin ?? 1);
  }
  update(dt, fog) {
    let i = 0;
    const pa = this.aPos.array, sa = this.aSize.array, ca = this.aCol.array, ra = this.aRot.array;
    while (i < this.n) {
      const p = this.p[i];
      p.life += dt;
      if (p.life >= p.max) { // swap-remove
        this.n--; const last = this.p[this.n]; this.p[this.n] = p; this.p[i] = last; continue;
      }
      const k = p.life / p.max;
      p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt)); p.vel.y -= p.grav * dt;
      p.pos.addScaledVector(p.vel, dt); p.rot += p.vr * dt;
      pa[i * 3] = p.pos.x; pa[i * 3 + 1] = p.pos.y; pa[i * 3 + 2] = p.pos.z;
      sa[i] = p.s0 + (p.s1 - p.s0) * (1 - (1 - k) * (1 - k));
      ca[i * 4] = p.c0.r + (p.c1.r - p.c0.r) * k; ca[i * 4 + 1] = p.c0.g + (p.c1.g - p.c0.g) * k; ca[i * 4 + 2] = p.c0.b + (p.c1.b - p.c0.b) * k;
      const a = k < 0.08 ? (k / 0.08) * p.a0 : p.a0 + (p.a1 - p.a0) * ((k - 0.08) / 0.92);
      ca[i * 4 + 3] = a; ra[i] = p.rot;
      i++;
    }
    this.geo.instanceCount = this.n;
    this.aPos.needsUpdate = this.aSize.needsUpdate = this.aCol.needsUpdate = this.aRot.needsUpdate = true;
    if (fog) { this.mat.uniforms.fogColor.value.copy(fog.color); this.mat.uniforms.fogDensity.value = fog.density; }
  }
  clear() { this.n = 0; this.geo.instanceCount = 0; }
}

// ---------------------------------------------------------------- tracers
export class Tracers {
  constructor(scene, max = 1600) {
    this.max = max;
    const g = new THREE.CylinderGeometry(0.22, 0.22, 1, 5, 1, true).rotateX(Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }), max);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    scene.add(this.mesh);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.s = new THREE.Vector3(); this.z = new THREE.Vector3(0, 0, 1);
  }
  draw(bullets) {
    let n = 0;
    for (const b of bullets) {
      if (n >= this.max) break;
      V.copy(b.vel).normalize();
      this.q.setFromUnitVectors(this.z, V);
      this.s.set(1.4, 1.4, 28);
      this.m.compose(V.copy(b.pos).addScaledVector(b.vel, -0.01), this.q, this.s);
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.instanceColor.setXYZ(n, b.color.r, b.color.g, b.color.b);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- ribbons (contrails)
export class Ribbon {
  constructor(scene, n = 48, width = 0.9, color = 0xffffff) {
    this.n = n; this.width = width; this.pts = []; this.count = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 2 * 3); this.alpha = new Float32Array(n * 2);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { color: { value: new THREE.Color(color) }, opacity: { value: 1 } },
      vertexShader: 'attribute float alpha; varying float vA; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vA = alpha * smoothstep(25.0, 140.0, -mv.z); gl_Position = projectionMatrix*mv;}',
      fragmentShader: 'uniform vec3 color; uniform float opacity; varying float vA; void main(){ gl_FragColor = vec4(color, vA*opacity); }',
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    for (let i = 0; i < n; i++) this.pts.push(new THREE.Vector3());
    this.side = new THREE.Vector3(); this.timer = 0;
  }
  reset() { this.count = 0; }
  push(p, intensity, camPos, dt) {
    this.timer += dt;
    if (this.timer > 0.03 || this.count === 0) {
      this.timer = 0;
      const last = this.pts.pop(); last.copy(p); this.pts.unshift(last);
      this.count = Math.min(this.n, this.count + 1);
    } else this.pts[0].copy(p);
    const pos = this.pos, al = this.alpha;
    const lastI = Math.max(0, this.count - 1);
    for (let i = 0; i < this.n; i++) {
      const a = this.pts[Math.min(i, lastI)], b = this.pts[Math.min(i + 1, lastI)];
      this.side.subVectors(a, b);
      V.subVectors(camPos, a);
      this.side.cross(V).normalize();
      const w = this.width * (0.5 + (i / this.n) * 1.6);
      pos[i * 6] = a.x + this.side.x * w; pos[i * 6 + 1] = a.y + this.side.y * w; pos[i * 6 + 2] = a.z + this.side.z * w;
      pos[i * 6 + 3] = a.x - this.side.x * w; pos[i * 6 + 4] = a.y - this.side.y * w; pos[i * 6 + 5] = a.z - this.side.z * w;
      const f = i < this.count ? (1 - i / this.n) ** 1.4 * intensity : 0;
      al[i * 2] = al[i * 2 + 1] = f * 0.55;
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.alpha.needsUpdate = true;
  }
  dispose(scene) { scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mat.dispose(); }
}

// ---------------------------------------------------------------- shockwave rings
export class Rings {
  constructor(scene) {
    this.scene = scene; this.list = [];
    this.geo = new THREE.RingGeometry(0.85, 1, 64);
  }
  spawn(pos, color = 0xffc070, size = 60, life = 0.6) {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const mesh = new THREE.Mesh(this.geo, m);
    mesh.position.copy(pos);
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    this.scene.add(mesh);
    this.list.push({ mesh, t: 0, life, size });
  }
  update(dt, cam) {
    this.list = this.list.filter((r) => {
      r.t += dt;
      const k = r.t / r.life;
      if (k >= 1) { this.scene.remove(r.mesh); r.mesh.material.dispose(); return false; }
      const s = r.size * (1 - (1 - k) ** 3);
      r.mesh.scale.setScalar(s);
      r.mesh.material.opacity = (1 - k) ** 2;
      if (cam) r.mesh.quaternion.copy(cam.quaternion);
      return true;
    });
  }
}

// ---------------------------------------------------------------- composite helpers
export class FX {
  constructor(scene) {
    this.fire = new ParticlePool(scene, 3000, { additive: true });
    this.smoke = new ParticlePool(scene, 2600, { map: textures.smoke });
    this.rings = new Rings(scene);
    this.tracers = new Tracers(scene);
  }
  update(dt, fog, cam) { this.fire.update(dt, fog); this.smoke.update(dt, fog); this.rings.update(dt, cam); }
  clear() { this.fire.clear(); this.smoke.clear(); }

  explosion(pos, vel, scale = 1) {
    const r = () => (Math.random() - 0.5) * 2;
    for (let i = 0; i < 46; i++) {
      const d = new THREE.Vector3(r(), r(), r()).normalize().multiplyScalar(20 + Math.random() * 70 * scale);
      this.fire.emit(pos, d.add(vel.clone().multiplyScalar(0.3)), { life: 0.5 + Math.random() * 0.7, size: 8 * scale, size1: 26 * scale, color: 0xffe2a8, color1: 0xff4a10, bright: 2.2, alpha: 1, drag: 2.2, spin: 2 });
    }
    for (let i = 0; i < 40; i++) {
      const d = new THREE.Vector3(r(), r() + 0.4, r()).normalize().multiplyScalar(160 + Math.random() * 220);
      this.fire.emit(pos, d, { life: 0.4 + Math.random() * 0.6, size: 1.6, size1: 0.4, color: 0xffd27a, bright: 3, alpha: 1, drag: 1.2, grav: 30 });
    }
    for (let i = 0; i < 34; i++) {
      const d = new THREE.Vector3(r(), r(), r()).multiplyScalar(30 * scale).add(vel.clone().multiplyScalar(0.25));
      this.smoke.emit(pos, d, { life: 3 + Math.random() * 3, size: 14 * scale, size1: 55 * scale, color: 0x3a3a3e, color1: 0x8a8a90, alpha: 0.85, drag: 0.8, grav: -2, spin: 0.5 });
    }
    this.fire.emit(pos, vel.clone().multiplyScalar(0.2), { life: 0.25, size: 50 * scale, size1: 110 * scale, color: 0xffffff, bright: 3, alpha: 1 });
    this.rings.spawn(pos, 0xffb060, 110 * scale, 0.7);
  }
  hit(pos, dir) {
    for (let i = 0; i < 6; i++) {
      const d = dir.clone().multiplyScalar(-40).add(new THREE.Vector3((Math.random() - 0.5) * 80, (Math.random() - 0.5) * 80, (Math.random() - 0.5) * 80));
      this.fire.emit(pos, d, { life: 0.25 + Math.random() * 0.2, size: 1.4, size1: 0.3, color: 0xfff0b0, bright: 3, drag: 2 });
    }
    this.fire.emit(pos, null, { life: 0.12, size: 6, size1: 10, color: 0xffd080, bright: 2.5 });
  }
  muzzle(pos, vel) { this.fire.emit(pos, vel, { life: 0.05, size: 2.6, size1: 1.4, color: 0xffe0a0, bright: 3 }); }
}
