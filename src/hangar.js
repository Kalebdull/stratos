// Hangar: showroom scene, inspection drone, supply crate opening.
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { makeModel, models, textures, setLivery } from './assets.js';
import { ParticlePool } from './fx.js';
import { AC, RARITY } from './data.js';
import { sfx } from './audio.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3();
const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

// where the drone inspects each upgrade part (aircraft local space, nose = -Z)
const PART_SPOT = {
  engine: (a) => [new THREE.Vector3(0, 1.2, a.L / 2 + 5), new THREE.Vector3(0, 0, a.L / 2)],
  airframe: (a) => [new THREE.Vector3(5, 4, 0), new THREE.Vector3(0, 0.5, 0)],
  cannons: (a) => [new THREE.Vector3(2.5, 1.2, -a.L / 2 - 4), new THREE.Vector3(0, 0, -a.L / 2 + 1)],
  avionics: (a) => [new THREE.Vector3(-2.5, 3.2, -a.L * 0.25 - 2), new THREE.Vector3(0, 1, -a.L * 0.25)],
  missiles: (a) => [new THREE.Vector3(a.tip[0] * 0.75, -1.4, 2), new THREE.Vector3(a.tip[0] * 0.55, -0.6, 0)],
};

export class Hangar {
  constructor(renderer) {
    this.renderer = renderer;
    const s = this.scene = new THREE.Scene();
    s.background = new THREE.Color(0x0c0e1e);
    s.fog = new THREE.Fog(0x0c0e1e, 55, 160);
    const pm = new THREE.PMREMGenerator(renderer);
    s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    s.environmentIntensity = 0.42;
    this.camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 400);
    this.time = 0;
    this.build();
    this.view = { yaw: -0.75, pitch: 0.2, dist: 34, target: new THREE.Vector3(0, 2.6, 0) };
    this.viewGoal = { yaw: -0.75, pitch: 0.2, dist: 34, target: new THREE.Vector3(0, 2.6, 0) };
    this.autoSpin = true; this.dragging = false;
    this.droneCam = false;
    this.mode = 'menu';
    this.bindPointer();
  }

  build() {
    const s = this.scene;
    // reflective floor + grid veil
    const mirror = new Reflector(new THREE.CircleGeometry(120, 64), { textureWidth: 1024, textureHeight: 1024, color: 0x5c6070, clipBias: 0.003 });
    mirror.rotation.x = -Math.PI / 2; s.add(mirror);
    const grid = textures.grid.clone(); grid.repeat.set(30, 30); grid.needsUpdate = true;
    const veil = new THREE.Mesh(new THREE.CircleGeometry(120, 64), new THREE.MeshStandardMaterial({ color: 0x10132a, roughness: 0.6, metalness: 0.2, transparent: true, opacity: 0.88, emissive: 0xb9c4ff, emissiveMap: grid, emissiveIntensity: 0.16 }));
    veil.rotation.x = -Math.PI / 2; veil.position.y = 0.01; s.add(veil);

    // turntable
    const tt = this.turntable = new THREE.Group(); s.add(tt);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(13, 13.6, 0.5, 96), new THREE.MeshPhysicalMaterial({ color: 0x1a1d33, metalness: 0.8, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.1 }));
    disc.position.y = 0.25; disc.receiveShadow = true; tt.add(disc);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(11.8, 11.8, 0.04, 96), new THREE.MeshStandardMaterial({ color: 0x0d0f13, metalness: 0.6, roughness: 0.4 }));
    inner.position.y = 0.52; inner.receiveShadow = true; tt.add(inner);
    this.ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x8fe3ff).multiplyScalar(2.2), toneMapped: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(13.3, 0.06, 8, 160), this.ringMat);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.5; s.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(11.9, 0.025, 6, 160), this.ringMat);
    ring2.rotation.x = Math.PI / 2; ring2.position.y = 0.55; s.add(ring2);
    // tick marks on the turntable
    const tickG = new THREE.BoxGeometry(0.06, 0.02, 0.6);
    const ticks = new THREE.InstancedMesh(tickG, new THREE.MeshBasicMaterial({ color: 0x3a4250 }), 72);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2; m.makeRotationY(-a).setPosition(Math.cos(a) * 12.5, 0.55, Math.sin(a) * 12.5); ticks.setMatrixAt(i, m); }
    tt.add(ticks);

    // architecture: arc of light fins behind the stage
    const finMat = new THREE.MeshStandardMaterial({ color: 0x14172c, metalness: 0.7, roughness: 0.35 });
    const stripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xc8c2ff).multiplyScalar(1.1), toneMapped: false });
    for (let i = 0; i < 26; i++) {
      const a = Math.PI * 0.15 + (i / 25) * Math.PI * 1.7;
      const r = 48;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(1.4, 26, 0.6), finMat);
      fin.position.set(Math.cos(a) * r, 13, Math.sin(a) * r); fin.lookAt(0, 13, 0); s.add(fin);
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.12, 22, 0.1), stripMat);
      st.position.copy(fin.position).multiplyScalar(0.985); st.position.y = 13; st.lookAt(0, 13, 0); s.add(st);
    }
    // ceiling halo
    const halo = new THREE.Mesh(new THREE.TorusGeometry(18, 0.18, 12, 200), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd9ec).multiplyScalar(1.4), toneMapped: false }));
    halo.rotation.x = Math.PI / 2; halo.position.y = 22; s.add(halo);
    const halo2 = halo.clone(); halo2.scale.setScalar(0.7); halo2.position.y = 23; s.add(halo2);
    // light shafts
    const shaftMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { c: { value: new THREE.Color(0xb7b0ff) } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv=uv; vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; uniform vec3 c; void main(){ float r = pow(abs(dot(vN,vV)),2.0); gl_FragColor = vec4(c, r*0.022*smoothstep(0.0,1.0,vUv.y)); }',
    });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(4, 16, 22, 48, 1, true), shaftMat);
    shaft.position.y = 11; shaft.visible = false; s.add(shaft);

    // lights
    s.add(new THREE.HemisphereLight(0xb8c4ff, 0x0c0e1e, 0.5));
    const key = new THREE.SpotLight(0xfff3e6, 420, 90, 0.5, 0.7, 1.6);
    key.position.set(10, 30, 14); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.radius = 6;
    key.target.position.set(0, 0, 0); s.add(key, key.target);
    const rim = new THREE.SpotLight(0x8fd3ff, 380, 90, 0.6, 0.8, 1.6); rim.position.set(-18, 12, -20); rim.target.position.set(0, 2, 0); s.add(rim, rim.target);
    const rim2 = new THREE.SpotLight(0xffa8cf, 360, 90, 0.6, 0.8, 1.6); rim2.position.set(20, 6, -16); rim2.target.position.set(0, 2, 0); s.add(rim2, rim2.target);
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // dust motes
    this.dust = new ParticlePool(s, 400, { additive: true });
    for (let i = 0; i < 260; i++) this.spawnDust(true);

    // drone
    this.drone = new THREE.Group();
    const d = models.drone.clone(true);
    const { root: dm } = { root: d };
    const mats = { Paint: new THREE.MeshPhysicalMaterial({ color: 0xf2f4f7, metalness: 0.1, roughness: 0.25, clearcoat: 1 }), Trim: new THREE.MeshStandardMaterial({ color: 0x1a1d22, metalness: 0.7, roughness: 0.3 }), Dark: new THREE.MeshStandardMaterial({ color: 0x08090b, metalness: 0.8, roughness: 0.35 }), GlowAccent: new THREE.MeshBasicMaterial({ color: new THREE.Color(0x8fe3ff).multiplyScalar(3), toneMapped: false }), GlowEngine: new THREE.MeshBasicMaterial({ color: new THREE.Color(0x8fe3ff).multiplyScalar(3), toneMapped: false }), Glass: new THREE.MeshPhysicalMaterial({ color: 0x0b1424, roughness: 0.02 }) };
    this.rotors = [];
    dm.traverse((o) => {
      if (o.isMesh) { const n = (o.material.name || '').split('.')[0]; if (mats[n]) o.material = mats[n]; o.castShadow = true; }
      if (/^Rotor/.test(o.name)) this.rotors.push(o);
    });
    dm.scale.setScalar(2.2);
    this.drone.add(dm);
    this.droneGlow = mats.GlowAccent;
    // scan beam
    this.beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x8fe3ff).multiplyScalar(1.5), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    this.beam = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 32, 1, true).translate(0, -0.5, 0).rotateX(Math.PI / 2), this.beamMat);
    s.add(this.beam);
    const dl = new THREE.PointLight(0x9fd8ff, 10, 10, 2); dl.position.y = -0.3; this.drone.add(dl);
    s.add(this.drone);
    this.dronePos = new THREE.Vector3(8, 7, 8); this.droneVel = new THREE.Vector3(); this.droneLook = new THREE.Vector3();
    this.droneTask = null; this.droneYaw = 0;
    this.droneCtl = { yaw: 0, pos: new THREE.Vector3(10, 5, 14) };

    // supply crate
    this.crate = new THREE.Group();
    const c = models.crate.clone(true);
    this.crateMats = { Paint: new THREE.MeshPhysicalMaterial({ color: 0xe9edf2, metalness: 0.2, roughness: 0.25, clearcoat: 1 }), Trim: new THREE.MeshPhysicalMaterial({ color: 0x1a1d22, metalness: 0.8, roughness: 0.25, clearcoat: 1 }), Dark: new THREE.MeshPhysicalMaterial({ color: 0x0b0c10, metalness: 0.8, roughness: 0.3, clearcoat: 1 }), GlowAccent: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffffff).multiplyScalar(2), toneMapped: false }) };
    this.crateMats.GlowEngine = this.crateMats.GlowAccent; this.crateMats.Glass = this.crateMats.Dark;
    c.traverse((o) => {
      if (o.isMesh) { const n = (o.material.name || '').split('.')[0]; if (this.crateMats[n]) o.material = this.crateMats[n]; o.castShadow = true; }
      if (o.name === 'Lid') this.lid = o;
    });
    c.scale.setScalar(4.2);
    this.crateModel = c;
    this.crate.add(c);
    this.crate.position.y = 0.55;
    this.crate.visible = false;
    s.add(this.crate);
    this.lidHome = this.lid ? this.lid.position.clone() : new THREE.Vector3();
    this.burst = new ParticlePool(s, 1500, { additive: true });
    this.flash = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.flash.position.y = 4; s.add(this.flash);
    this.crateLight = new THREE.PointLight(0xffffff, 0, 40, 1.5); this.crateLight.position.set(0, 5, 0); s.add(this.crateLight);
  }

  spawnDust(initial) {
    const p = new THREE.Vector3((Math.random() - 0.5) * 60, initial ? Math.random() * 20 : 0, (Math.random() - 0.5) * 60);
    this.dust.emit(p, new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.15 + Math.random() * 0.25, (Math.random() - 0.5) * 0.3), { life: 18 + Math.random() * 20, size: 0.06 + Math.random() * 0.08, color: 0xd8d2ff, bright: 1.0, alpha: 0.5, alpha1: 0.5 });
  }

  bindPointer() {
    const el = this.renderer.domElement;
    let lx = 0, ly = 0;
    el.addEventListener('pointerdown', (e) => { if (!this.active || this.mode === 'supply') return; this.dragging = true; lx = e.clientX; ly = e.clientY; this.autoSpin = false; clearTimeout(this.spinT); });
    addEventListener('pointerup', () => { if (this.dragging) { this.dragging = false; this.spinT = setTimeout(() => { this.autoSpin = true; }, 4000); } });
    addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      if (this.droneCam) { this.droneCtl.yaw -= (e.clientX - lx) * 0.005; }
      else { this.viewGoal.yaw -= (e.clientX - lx) * 0.006; this.viewGoal.pitch = Math.max(-0.05, Math.min(1.2, this.viewGoal.pitch + (e.clientY - ly) * 0.004)); }
      lx = e.clientX; ly = e.clientY;
    });
    el.addEventListener('wheel', (e) => { if (!this.active || this.droneCam) return; this.viewGoal.dist = Math.max(16, Math.min(60, this.viewGoal.dist + e.deltaY * 0.03)); }, { passive: true });
    this.keys = new Set();
    addEventListener('keydown', (e) => { if (this.droneCam) this.keys.add(e.code); });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
  }

  showAircraft(acId, liveryId) {
    if (this.plane && this.planeId === acId) { setLivery(this.plane, liveryId); return; }
    if (this.plane) this.turntable.remove(this.plane);
    const { root } = makeModel(acId, liveryId);
    root.position.y = 4.2;
    this.plane = root; this.planeId = acId; this.planeAc = AC[acId];
    this.turntable.add(root);
    this.planeIntro = 0;
  }

  setMode(mode) {
    this.mode = mode;
    const g = this.viewGoal;
    if (mode === 'menu') Object.assign(g, { yaw: -0.75, pitch: 0.18, dist: 36 }), g.target.set(-5, 3.2, 0);
    if (mode === 'hangar') Object.assign(g, { yaw: 0.55, pitch: 0.28, dist: 30 }), g.target.set(5, 2.4, 0);
    if (mode === 'play') Object.assign(g, { yaw: -2.3, pitch: 0.1, dist: 32 }), g.target.set(0, 3, 0);
    if (mode === 'collection') Object.assign(g, { yaw: 0.2, pitch: 0.45, dist: 40 }), g.target.set(0, 2, 0);
    if (mode === 'supply') Object.assign(g, { yaw: 0.0, pitch: 0.16, dist: 24 }), g.target.set(0, 3.4, 0);
    if (mode === 'career') Object.assign(g, { yaw: 1.9, pitch: 0.2, dist: 34 }), g.target.set(-4, 3, 0);
    const showCrate = mode === 'supply';
    this.crate.visible = showCrate;
    if (this.plane) this.plane.visible = !showCrate || this.revealPlane;
    if (showCrate) this.resetCrate();
    this.autoSpin = mode !== 'supply';
  }

  setAccent(hex) { this.ringMat.color.set(hex).multiplyScalar(2.2); }

  // ---------------------------------------------------------------- drone
  inspect(part) {
    if (!this.plane) return;
    const [at, look] = PART_SPOT[part](this.planeAc);
    this.droneTask = { part, at, look, t: 0 };
  }

  toggleDroneCam(on) {
    this.droneCam = on;
    if (on) { this.droneCtl.pos.copy(this.dronePos); this.droneCtl.yaw = Math.atan2(this.dronePos.x, this.dronePos.z); this.droneTask = null; }
  }

  updateDrone(dt) {
    const t = this.time;
    let goal, look;
    if (this.droneCam) {
      const k = this.keys, sp = 9 * dt;
      const f = _v.set(-Math.sin(this.droneCtl.yaw), 0, -Math.cos(this.droneCtl.yaw));
      const r = _w.set(-f.z, 0, f.x);
      if (k.has('KeyW')) this.droneCtl.pos.addScaledVector(f, sp);
      if (k.has('KeyS')) this.droneCtl.pos.addScaledVector(f, -sp);
      if (k.has('KeyD')) this.droneCtl.pos.addScaledVector(r, sp);
      if (k.has('KeyA')) this.droneCtl.pos.addScaledVector(r, -sp);
      if (k.has('KeyE') || k.has('Space')) this.droneCtl.pos.y += sp;
      if (k.has('KeyQ') || k.has('ShiftLeft')) this.droneCtl.pos.y -= sp;
      if (k.has('ArrowLeft')) this.droneCtl.yaw += dt * 1.6;
      if (k.has('ArrowRight')) this.droneCtl.yaw -= dt * 1.6;
      this.droneCtl.pos.y = Math.max(1.2, Math.min(18, this.droneCtl.pos.y));
      const rr = Math.hypot(this.droneCtl.pos.x, this.droneCtl.pos.z);
      if (rr > 40) this.droneCtl.pos.multiplyScalar(40 / rr);
      goal = this.droneCtl.pos;
      look = _w.copy(goal).add(new THREE.Vector3(-Math.sin(this.droneCtl.yaw), 0, -Math.cos(this.droneCtl.yaw)));
    } else if (this.droneTask && this.plane) {
      const tk = this.droneTask; tk.t += dt;
      goal = this.plane.localToWorld(tk.at.clone());
      look = this.plane.localToWorld(tk.look.clone());
      if (tk.t > 4.2) this.droneTask = null;
    } else {
      const a = t * 0.22;
      goal = _v.set(Math.cos(a) * 17, 7.5 + Math.sin(t * 0.7) * 2.2, Math.sin(a * 1.3) * 13);
      look = _w.set(0, 3, 0);
    }
    // critically damped follow
    const acc = goal.clone().sub(this.dronePos).multiplyScalar(this.droneCam ? 30 : 6).addScaledVector(this.droneVel, this.droneCam ? -10 : -4.2);
    this.droneVel.addScaledVector(acc, dt);
    this.dronePos.addScaledVector(this.droneVel, dt);
    this.drone.position.copy(this.dronePos);
    this.drone.position.y += Math.sin(t * 3.1) * 0.06;
    this.droneLook.lerp(look, 1 - Math.exp(-5 * dt));
    const dx = this.droneLook.x - this.dronePos.x, dz = this.droneLook.z - this.dronePos.z;
    const yaw = Math.atan2(dx, dz);
    this.drone.rotation.order = 'YXZ';
    this.drone.rotation.y = yaw + Math.PI; // model nose is -Z (Blender +Y)
    // tilt into motion
    const lv = this.droneVel.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -(yaw + Math.PI));
    this.drone.rotation.x = THREE.MathUtils.clamp(lv.z * 0.04, -0.35, 0.35);
    this.drone.rotation.z = THREE.MathUtils.clamp(-lv.x * 0.05, -0.4, 0.4);
    this.rotors.forEach((r, i) => { r.rotation.y += dt * 40 * (i % 2 ? 1 : -1); });
    // scan beam toward the inspected part
    const scanning = !!this.droneTask && this.droneTask.t > 1.2;
    this.beamMat.opacity += ((scanning ? 0.28 : 0) - this.beamMat.opacity) * Math.min(1, dt * 6);
    if (this.beamMat.opacity > 0.01) {
      this.beam.position.copy(this.dronePos);
      this.beam.lookAt(this.droneLook);
      const len = this.dronePos.distanceTo(this.droneLook);
      const sweep = 1.4 + Math.sin(t * 6) * 0.6;
      this.beam.scale.set(sweep, sweep, len);
      if (scanning && Math.random() < 0.5) this.burst.emit(this.droneLook.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2)), new THREE.Vector3(0, 1.5, 0), { life: 0.6, size: 0.15, color: 0x8fe3ff, bright: 2 });
    }
    this.beam.visible = this.beamMat.opacity > 0.01;
  }

  celebrate(color = 0x8fe3ff) {
    if (!this.plane) return;
    const c = new THREE.Vector3(0, 4, 0);
    for (let i = 0; i < 160; i++) {
      const d = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(6 + Math.random() * 10);
      this.burst.emit(c, d, { life: 0.8 + Math.random() * 0.8, size: 0.25, size1: 0.05, color, bright: 2.5, drag: 1.5, grav: 4 });
    }
    this.pulse = 1;
  }

  // ---------------------------------------------------------------- crate
  resetCrate() {
    this.box = null; this.revealPlane = false;
    if (this.lid) { this.lid.position.copy(this.lidHome); this.lid.rotation.set(0, 0, 0); }
    this.crateModel.scale.setScalar(4.2); this.crateModel.position.set(0, 0, 0); this.crateModel.rotation.set(0, 0, 0);
    this.crate.visible = this.mode === 'supply';
    this.crateMats.GlowAccent.color.set(0xffffff).multiplyScalar(2);
    if (this.plane) this.plane.visible = false;
    this.flash.material.opacity = 0; this.crateLight.intensity = 0;
    this.crateIdle = true;
  }

  openCrate(result, onReveal) {
    this.box = { t: 0, result, onReveal, revealed: false, col: new THREE.Color(RARITY[result.rarity].hex) };
    this.crateIdle = false;
    this.autoSpin = false;
  }

  updateCrate(dt) {
    const c = this.crateModel;
    if (this.crateIdle && this.crate.visible) {
      c.position.y = 0.3 + Math.sin(this.time * 1.6) * 0.25;
      c.rotation.y += dt * 0.35;
      if (Math.random() < 0.2) this.burst.emit(new THREE.Vector3((Math.random() - 0.5) * 6, 0.6, (Math.random() - 0.5) * 6), new THREE.Vector3(0, 2 + Math.random() * 2, 0), { life: 1.6, size: 0.12, color: 0xbfe6ff, bright: 2 });
    }
    const b = this.box; if (!b) return;
    b.t += dt;
    const t = b.t;
    const glowCol = this.crateMats.GlowAccent.color;
    if (t < 1.9) {
      // charge: shake harder, glow ramps, color flips to the rarity at 1.1s
      const k = t / 1.9;
      c.position.set((Math.random() - 0.5) * k * 0.5, 0.3 + k * 1.2 + (Math.random() - 0.5) * k * 0.3, (Math.random() - 0.5) * k * 0.5);
      c.rotation.y += dt * (0.5 + k * 10);
      const col = t > 1.1 ? b.col : new THREE.Color(0xffffff);
      glowCol.copy(col).multiplyScalar(2 + k * 6);
      this.crateLight.color.copy(col); this.crateLight.intensity = k * 160;
      if (Math.random() < 0.3 + k) this.burst.emit(new THREE.Vector3((Math.random() - 0.5) * 10, 0.3, (Math.random() - 0.5) * 10), new THREE.Vector3(-0, 3 + k * 6, 0), { life: 1, size: 0.18, color: col.getHex(), bright: 2 });
      if (Math.floor(t * 8) !== Math.floor((t - dt) * 8)) sfx.rumble(k);
    } else if (!b.revealed) {
      b.revealed = true;
      sfx.reveal(RARITY[b.result.rarity].order);
      // lid blasts off, burst + flash
      this.lidFly = { v: new THREE.Vector3((Math.random() - 0.5) * 6, 26, (Math.random() - 0.5) * 6), spin: (Math.random() - 0.5) * 12 };
      for (let i = 0; i < 420; i++) {
        const d = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9, Math.random() - 0.5).normalize().multiplyScalar(8 + Math.random() * 26);
        this.burst.emit(new THREE.Vector3(0, 5, 0), d, { life: 0.8 + Math.random() * 1.4, size: 0.35, size1: 0.05, color: b.col.getHex(), bright: 3, drag: 1.4, grav: 6 });
      }
      this.flash.material.color.copy(b.col).multiplyScalar(1.4);
      this.flash.material.opacity = 1; this.flashT = 0;
      if (b.result.item.kind === 'aircraft') { this.showAircraft(b.result.item.id, 'arctic'); }
      this.revealPlane = true;
      if (this.plane) { this.plane.visible = true; this.plane.scale.setScalar(0.01); }
      b.onReveal?.();
    }
    if (b.revealed) {
      const k = t - 1.9;
      this.flashT = k;
      this.flash.scale.setScalar(2 + ease(k / 0.6) * 22);
      this.flash.material.opacity = Math.max(0, 0.8 - k / 0.5);
      this.crateLight.intensity = Math.max(30, 160 * (1 - k));
      c.scale.setScalar(4.2 * Math.max(0, 1 - ease(k / 0.5)));
      c.position.y = 1.5 - k;
      if (this.lid && this.lidFly) {
        this.lidFly.v.y -= 30 * dt;
        this.lid.position.addScaledVector(this.lidFly.v, dt * 0.25);
        this.lid.rotation.x += this.lidFly.spin * dt;
      }
      if (this.plane) this.plane.scale.setScalar(Math.max(0.01, ease((k - 0.15) / 0.9)));
      if (k > 0.6) this.crate.visible = false;
      this.autoSpin = true;
    }
  }

  // ---------------------------------------------------------------- frame
  update(dt) {
    this.time += dt;
    const v = this.view, g = this.viewGoal;
    if (this.autoSpin && !this.droneCam) g.yaw += dt * 0.06;
    const k = 1 - Math.exp(-3 * dt);
    v.yaw += (g.yaw - v.yaw) * k; v.pitch += (g.pitch - v.pitch) * k; v.dist += (g.dist - v.dist) * k; v.target.lerp(g.target, k);
    if (this.plane) {
      this.planeIntro = Math.min(1, (this.planeIntro ?? 1) + dt * 1.2);
      this.plane.position.y = 4.2 + Math.sin(this.time * 0.9) * 0.18 + (1 - ease(this.planeIntro)) * 3;
      this.plane.rotation.z = Math.sin(this.time * 0.6) * 0.025;
      this.turntable.rotation.y += dt * 0.08;
    }
    const cam = this.camera;
    if (this.droneCam) {
      _v.set(Math.sin(this.droneCtl.yaw), 0.35, Math.cos(this.droneCtl.yaw)).multiplyScalar(5);
      cam.position.lerp(_w.copy(this.dronePos).add(_v), 1 - Math.exp(-8 * dt));
      cam.lookAt(_v.copy(this.dronePos).add(new THREE.Vector3(-Math.sin(this.droneCtl.yaw) * 8, -0.5, -Math.cos(this.droneCtl.yaw) * 8)));
    } else {
      cam.position.set(Math.sin(v.yaw) * Math.cos(v.pitch) * v.dist, Math.sin(v.pitch) * v.dist, Math.cos(v.yaw) * Math.cos(v.pitch) * v.dist).add(v.target);
      cam.position.y = Math.max(0.8, cam.position.y);
      cam.lookAt(v.target);
    }
    cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix();
    this.updateDrone(dt);
    this.updateCrate(dt);
    if (this.pulse > 0) { this.pulse -= dt; }
    if (Math.random() < dt * 8) this.spawnDust(false);
    this.dust.update(dt, null);
    this.burst.update(dt, null);
  }
}
