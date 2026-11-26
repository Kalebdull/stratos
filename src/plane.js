// Aircraft entity: arcade fly-by-wire flight model, visuals, net smoothing.
import * as THREE from 'three';
import { AC, LIV } from './data.js';
import { makeModel } from './assets.js';
import { Ribbon } from './fx.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const _l = new THREE.Vector3(), _r = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _inv = new THREE.Quaternion(), _v = new THREE.Vector3();
export const FWD = new THREE.Vector3(0, 0, -1);
export const SPEED_K = 0.72; // arcade pace: slower than real jets so threading the rides is possible
const BOOST_GLOW = new THREE.Color(1.0, 1.8, 3.2);

const flameGeo = new THREE.ConeGeometry(1, 1, 20, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
const flameMat = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: { core: { value: new THREE.Color(1, 0.85, 0.6) }, edge: { value: new THREE.Color(1, 0.36, 0.1) }, power: { value: 1 }, time: { value: 0 } },
  vertexShader: `varying float vZ; varying vec3 vN; varying vec3 vV;
    void main(){ vZ = position.z; vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `varying float vZ; varying vec3 vN; varying vec3 vV; uniform vec3 core; uniform vec3 edge; uniform float power; uniform float time;
    void main(){ float k = 1.0 - vZ; float rim = pow(abs(dot(vN, vV)), 1.5);
      float diamonds = 0.75 + 0.25*sin(vZ*28.0 - time*40.0);
      vec3 c = mix(edge, core, k*k*rim);
      gl_FragColor = vec4(c*2.2, k*k*rim*power*diamonds); }`,
});

export class Plane {
  constructor(game, o) {
    this.game = game;
    this.id = o.id; this.name = o.name; this.acId = o.acId; this.liveryId = o.liveryId;
    this.isBot = !!o.isBot; this.isMe = !!o.isMe; this.human = !!o.human; this.local = !!o.local;
    this.owner = o.owner; this.skill = o.skill ?? 0.5; this.rankName = o.rankName || '';
    this.stats = o.stats; this.ac = AC[o.acId];
    const { root, engineMat } = makeModel(o.acId, o.liveryId, { ownEngine: true });
    this.model = root; this.engineMat = engineMat; this.engineBase = engineMat.color.clone();
    this.obj = new THREE.Group();
    this.obj.add(root);
    game.scene.add(this.obj);

    this.flames = [];
    for (const [x, y, r] of this.ac.nozzles) {
      const m = new THREE.Mesh(flameGeo, flameMat());
      m.position.set(x, y, this.ac.flameZ - 0.4);
      m.userData.r = r;
      m.renderOrder = 5;
      m.frustumCulled = false;
      this.obj.add(m);
      this.flames.push(m);
    }
    const acc = new THREE.Color(LIV[o.liveryId]?.accent || '#ffffff');
    this.trails = [new Ribbon(game.scene, 44, 0.28, 0xffffff), new Ribbon(game.scene, 44, 0.28, 0xffffff)];
    this.accent = acc;
    this.tipL = new THREE.Vector3(-this.ac.tip[0], this.ac.tip[1], this.ac.tip[2]);
    this.tipR = new THREE.Vector3(...this.ac.tip);

    this.pos = new THREE.Vector3(); this.quat = new THREE.Quaternion(); this.vel = new THREE.Vector3(); this.fwd = new THREE.Vector3(0, 0, -1);
    this.angVel = new THREE.Vector3(); this.angTarget = new THREE.Vector3();
    this.netPos = new THREE.Vector3(); this.netQuat = new THREE.Quaternion(); this.netSpeed = 0; this.netAge = 0;
    this.kills = 0; this.deaths = 0; this.damageDealt = 0; this.score = 0;
    this.alive = false;
    this.respawn();
  }

  respawn() {
    this.maxHp = this.stats.hp; this.hp = this.maxHp;
    this.speed = this.stats.maxSpeed * SPEED_K * 0.85; this.throttle = 0.75; this.boosting = false; this.energy = this.stats.boostCap;
    this.heat = 0; this.overheated = false; this.gunCd = 0; this.gunSide = 1; this.firing = false;
    this.missiles = this.stats.missiles; this.missileReload = 0; this.flares = this.stats.flares; this.flareReload = 0;
    this.lockTarget = null; this.lockT = 0; this.locked = false;
    this.lastHitBy = null; this.lastHitTime = -99; this.turnLoad = 0;
    this.alive = true; this.obj.visible = true;
    this.trails.forEach((t) => t.reset());
    this.smokeT = 0;
  }

  place(pos, quat) {
    this.pos.copy(pos); this.quat.copy(quat); this.netPos.copy(pos); this.netQuat.copy(quat);
    this.fwd.copy(FWD).applyQuaternion(this.quat);
    this.vel.copy(this.fwd).multiplyScalar(this.speed);
    this.trails.forEach((t) => t.reset());
    this.sync();
  }

  /** fly-by-wire: chase a world-space point, auto-banking like a pilot would */
  steer(dt, target, rollIn = 0) {
    _inv.copy(this.quat).invert();
    _l.copy(target).sub(this.pos).applyQuaternion(_inv);
    const d = _l.length() || 1; _l.divideScalar(d);
    const off = Math.acos(clamp(-_l.z, -1, 1));
    const infl = clamp(off / 0.22, 0, 1);
    let pitch = _l.z > 0.2 ? (_l.y >= -0.3 ? 1 : -0.6) : clamp(_l.y * 4.5, -1, 1);
    const yaw = clamp(_l.x * 4, -1, 1);
    _r.set(1, 0, 0).applyQuaternion(this.quat);
    const level = clamp(_r.y * 2.2, -1, 1);
    const agg = clamp(_l.x * 3.2 + (_l.z > 0.2 && Math.abs(_l.x) < 0.1 ? 0.6 : 0), -1, 1);
    let roll = level * (1 - infl) + agg * infl;
    if (rollIn) roll = clamp(roll * 0.3 + rollIn, -1, 1);
    const ag = this.stats.agility * (this.boosting ? 0.86 : 1);
    this.angTarget.set(pitch * 1.5 * ag, -yaw * 0.42 * ag, -roll * 3.3 * ag);
    this.angVel.lerp(this.angTarget, 1 - Math.exp(-7 * dt));
    _e.set(this.angVel.x * dt, this.angVel.y * dt, this.angVel.z * dt);
    this.quat.multiply(_q.setFromEuler(_e)).normalize();
    this.turnLoad = Math.abs(pitch) * infl;
  }

  physics(dt) {
    this.fwd.copy(FWD).applyQuaternion(this.quat);
    const boostOn = this.boosting && this.energy > 0.02;
    if (boostOn) this.energy = Math.max(0, this.energy - dt * 0.27);
    else this.energy = Math.min(this.stats.boostCap, this.energy + dt * 0.12);
    this.boostOn = boostOn;
    const vmax = this.stats.maxSpeed * SPEED_K * (boostOn ? 1.45 : 1);
    const target = 60 + (vmax - 60) * (0.3 + 0.7 * this.throttle);
    this.speed += (target - this.speed) * (boostOn ? 1.3 : 0.55) * dt;
    this.speed += -this.fwd.y * 32 * dt;
    this.speed -= this.turnLoad * 16 * dt;
    this.speed = clamp(this.speed, 55, vmax * 1.25);
    this.pos.addScaledVector(this.fwd, this.speed * dt);
    this.vel.copy(this.fwd).multiplyScalar(this.speed);
    // weapon housekeeping
    this.gunCd -= dt;
    if (!this.firing || this.overheated) this.heat = Math.max(0, this.heat - dt * 0.42 * this.stats.cooling);
    if (this.overheated && this.heat <= 0.25) this.overheated = false;
    if (this.missiles < this.stats.missiles) { this.missileReload += dt; if (this.missileReload > 11) { this.missileReload = 0; this.missiles++; } }
    if (this.flares < this.stats.flares) { this.flareReload += dt; if (this.flareReload > 9) { this.flareReload = 0; this.flares++; } }
  }

  // ---- network
  packState() {
    const p = this.pos, q = this.quat, r = (v, k = 10) => Math.round(v * k) / k;
    return [this.id, r(p.x), r(p.y), r(p.z), r(q.x, 1000), r(q.y, 1000), r(q.z, 1000), r(q.w, 1000), Math.round(this.speed), Math.round(this.hp), (this.firing ? 1 : 0) | (this.boostOn ? 2 : 0) | (this.alive ? 4 : 0)];
  }
  applyState(s) {
    this.netPos.set(s[1], s[2], s[3]); this.netQuat.set(s[4], s[5], s[6], s[7]).normalize();
    this.netSpeed = s[8]; this.hp = s[9]; this.firing = !!(s[10] & 1); this.boostOn = !!(s[10] & 2);
    const alive = !!(s[10] & 4);
    if (alive && !this.alive) { this.respawn(); this.place(this.netPos, this.netQuat); }
    this.netAge = 0;
    this.gotState = true;
  }
  remoteUpdate(dt) {
    this.netAge += dt;
    _v.copy(FWD).applyQuaternion(this.netQuat).multiplyScalar(this.netSpeed * Math.min(this.netAge, 0.5)).add(this.netPos);
    if (this.pos.distanceTo(_v) > 400) this.pos.copy(_v);
    else this.pos.lerp(_v, 1 - Math.exp(-14 * dt));
    this.quat.slerp(this.netQuat, 1 - Math.exp(-14 * dt));
    this.speed = this.netSpeed;
    this.fwd.copy(FWD).applyQuaternion(this.quat);
    this.vel.copy(this.fwd).multiplyScalar(this.speed);
  }

  // ---- visuals
  sync() { this.obj.position.copy(this.pos); this.obj.quaternion.copy(this.quat); }

  visual(dt, cam, t) {
    this.sync();
    if (!this.alive) return;
    const dist = cam.position.distanceTo(this.pos);
    const boost = this.boostOn ? 1 : 0;
    for (const f of this.flames) {
      const r = f.userData.r;
      const len = (3 + this.throttle * 5 + boost * 9) * (0.9 + Math.random() * 0.2);
      f.scale.set(r * 0.85, r * 0.85, len);
      const u = f.material.uniforms;
      u.time.value = t; u.power.value = 0.7 + this.throttle * 0.5 + boost;
      u.edge.value.setRGB(1 - boost * 0.7, 0.36 + boost * 0.3, 0.1 + boost * 0.9);
      u.core.value.setRGB(1, 0.85 + boost * 0.1, 0.6 + boost * 0.4);
    }
    this.engineMat.color.copy(this.engineBase).multiplyScalar(0.9 + this.throttle * 0.6 + boost * 1.4);
    if (boost) this.engineMat.color.lerp(BOOST_GLOW, 0.5);
    const show = dist < 2600;
    const inten = Math.min(1, 0.06 + this.turnLoad * 1.1 + boost * 0.45) * (this.speed > 120 ? 1 : 0.4);
    this.trails.forEach((tr, i) => {
      tr.mesh.visible = show;
      if (show) tr.push(_v.copy(i ? this.tipR : this.tipL).applyQuaternion(this.quat).add(this.pos), inten, cam.position, dt);
    });
  }

  kill() {
    this.alive = false; this.obj.visible = false;
    this.trails.forEach((t) => { t.reset(); t.mesh.visible = false; });
    this.firing = false;
  }

  dispose() {
    this.game.scene.remove(this.obj);
    this.trails.forEach((t) => t.dispose(this.game.scene));
    this.flames.forEach((f) => f.material.dispose());
    this.engineMat.dispose();
  }
}
