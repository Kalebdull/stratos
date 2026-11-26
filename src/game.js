// Match controller: modes, spawning, weapons, missiles, zone, networking, camera.
import * as THREE from 'three';
import { World, mulberry } from './world.js';
import { Plane } from './plane.js';
import { FX } from './fx.js';
import { think } from './ai.js';
import { Hud } from './hud.js';
import { sfx, engineSound } from './audio.js';
import { profile } from './profile.js';
import { computeStats } from './data.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const HIT_R = 8;
export const BULLET = 950;

const ZONE_PHASES = [
  { wait: 35, shrink: 40, r: 3300, dps: 3 }, { wait: 28, shrink: 34, r: 2100, dps: 5 }, { wait: 22, shrink: 30, r: 1200, dps: 8 },
  { wait: 20, shrink: 26, r: 620, dps: 12 }, { wait: 16, shrink: 22, r: 280, dps: 18 }, { wait: 12, shrink: 30, r: 40, dps: 26 },
];

export class Game {
  constructor(app, cfg) {
    this.app = app; this.cfg = cfg;
    this.mode = cfg.mode; this.net = cfg.net || null;
    this.myId = this.net ? this.net.myId : 'local';
    this.hostId = this.net ? this.net.hostId : 'local';
    this.isHost = !this.net || this.net.isHost;
    this.scoreLimit = cfg.scoreLimit || 5;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 1, 160000);
    this.world = new World(this.scene, app.renderer, cfg.map);
    this.fx = new FX(this.scene);
    this.input = app.input;
    this.hud = app.hud || (app.hud = new Hud(document.getElementById('hud')));
    this.planes = new Map(); this.planeList = [];
    this.bullets = []; this.missiles = []; this.flares = [];
    this.time = 0; this.state = 'countdown'; this.countdown = 4;
    this.ctl = { heading: 0, pitch: 0, bank: 0, lr: 0, ud: 0 }; this.mslCd = 0; this.flareCd = 0; this.camDir = new THREE.Vector3(0, 0, -1);
    this.camOff = new THREE.Vector3(0, 8, 30); this.shake = 0;
    this.sendT = 0; this.botSendT = 0; this.syncT = 0;
    this.humanAggro = cfg.mode === 'br' ? 1.25 : 1;
    this.lockBeepT = 0; this.warnT = 0;
    this.spectate = null;
    this.missileId = 0;
    this.myPlacement = 0;
    this.buildZone(cfg.seed, cfg.map === 'park');
    this.zoneNow = this.zoneAt(0);
    this.missileMesh = new THREE.Group();
    this.scene.add(this.missileMesh);

    for (const r of cfg.roster) this.addPlane(r);
    this.me = this.planes.get(cfg.meId);
    this.aliveCount = this.planeList.length;
    this.initCtl();
    this.hud.reset(this);
    this.hud.banner('<small>SYSTEMS ONLINE</small><b>4</b>');
    this.bindNet();
    this.bulletMat = { me: new THREE.Color(3.2, 2.6, 1.3), bot: new THREE.Color(3.0, 1.0, 0.6), human: new THREE.Color(1.4, 2.4, 3.2) };
    // sun shadow that follows the player so jets get real self-shadowing
    const sun = this.world.sun;
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 1200 });
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04;
    this.scene.add(sun.target);
    this.sunOff = sun.position.clone().normalize().multiplyScalar(500);
  }

  // -------------------------------------------------------------- setup
  addPlane(r) {
    const p = new Plane(this, { ...r, local: r.owner === this.myId, isMe: r.id === this.cfg.meId });
    const yaw = r.yaw ?? 0;
    _q.setFromEuler(new THREE.Euler(0, yaw, 0, 'YXZ'));
    p.place(new THREE.Vector3(r.x, r.y, r.z), _q);
    this.planes.set(p.id, p); this.planeList.push(p);
    p.spawn = { x: r.x, y: r.y, z: r.z, yaw };
    return p;
  }

  static roster({ mode, humans, botCount, seed, botSkill = 0.5, mapId }) {
    const rnd = mulberry(seed);
    const list = [];
    const total = humans.length + botCount;
    const ACS = ['sparrow', 'kestrel', 'viper', 'falcon', 'wraith', 'spectre', 'celestia', 'nova'];
    const ACW = [22, 22, 15, 15, 8, 8, 5, 5];
    const LV = ['arctic', 'graphite', 'dune', 'cobalt', 'crimson', 'jade', 'midnight', 'aurora', 'obsidian', 'ion', 'solar', 'chrome', 'nebula'];
    const pick = (arr, w) => { let t = rnd() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < arr.length; i++) { t -= w[i]; if (t <= 0) return arr[i]; } return arr[0]; };
    const names = [...'Maverick Halcyon Ghost Vortex Talon Nyx Cipher Rook Sable Kodiak Echo Jett Phoenix Raptor Specter Onyx Blaze Hex Zenith Comet Atlas Orion Vega Rigel Lynx Banshee Wyvern Saber Nomad Flint Rogue Kite Ember Pulse Quasar Drift Static Mako Volt Corsair Hawk Shrike Tempest Iris Kairo Lumen Axiom Strider Polaris Aero Skye'.split(' ')];
    for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
    const park = mapId === 'park';
    const spawnAt = (i) => {
      if (mode !== 'br') {
        const side = i === 0 ? 1 : -1;
        return { x: 0, y: park ? 240 : 1500, z: side * (park ? 1100 : 2200), yaw: side > 0 ? 0 : Math.PI };
      }
      const a = (i / total) * Math.PI * 2 + rnd() * 0.08, r = park ? 750 + rnd() * 650 : 3400 + rnd() * 1200;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      return { x, y: park ? 170 + rnd() * 140 : 1300 + rnd() * 700, z, yaw: Math.atan2(x, z) };
    };
    // interleave humans so friends do not spawn on top of each other
    const humanSlots = new Set();
    humans.forEach((h, i) => { const slot = mode === 'br' ? Math.floor((i * total) / humans.length) : i; humanSlots.add(slot); list.push({ ...h, human: true, ...spawnAt(slot) }); });
    const freeSlots = [...Array(total).keys()].filter((k) => !humanSlots.has(k));
    for (let b = 0; b < botCount; b++) {
      const acId = pick(ACS, ACW);
      const s = spawnAt(mode === 'br' ? freeSlots[b] : 1);
      list.push({
        id: 'b' + b, name: names[b % names.length], acId, liveryId: LV[Math.floor(rnd() * (rnd() < 0.7 ? 7 : LV.length))],
        isBot: true, owner: humans[0].owner, skill: clamp(botSkill + (rnd() - 0.5) * 0.5, 0.1, 0.95),
        stats: botStats(acId, rnd), ...s,
      });
    }
    return list;
  }

  buildZone(seed, park) {
    const rnd = mulberry(seed + 99);
    const K = park ? 0.45 : 1;
    if (this.mode !== 'br') { this.zone = { phases: [], c0: { cx: 0, cz: 0, r: park ? 1900 : 3600 } }; return; }
    let cx = 0, cz = 0, r = 5200 * K;
    const phases = [];
    let t = 0;
    for (const ph of ZONE_PHASES) {
      const pr = Math.max(60, ph.r * K);
      const a = rnd() * Math.PI * 2, d = rnd() * (r - pr) * (park ? 0.15 : 0.55);
      const ncx = cx + Math.cos(a) * d, ncz = cz + Math.sin(a) * d;
      phases.push({ t0: t, t1: t + ph.wait, t2: t + ph.wait + ph.shrink, from: { cx, cz, r }, to: { cx: ncx, cz: ncz, r: pr }, dps: ph.dps });
      t += ph.wait + ph.shrink; cx = ncx; cz = ncz; r = pr;
    }
    this.zone = { phases, c0: { cx: 0, cz: 0, r: 5200 * K } };
  }

  zoneAt(t) {
    if (this.mode !== 'br') return { ...this.zone.c0, status: 'arena', left: 0, dps: 12, next: null };
    for (const ph of this.zone.phases) {
      if (t < ph.t1) return { ...ph.from, status: 'wait', left: ph.t1 - t, dps: ph.dps, next: ph.to };
      if (t < ph.t2) {
        const k = (t - ph.t1) / (ph.t2 - ph.t1), s = k * k * (3 - 2 * k);
        return { cx: ph.from.cx + (ph.to.cx - ph.from.cx) * s, cz: ph.from.cz + (ph.to.cz - ph.from.cz) * s, r: ph.from.r + (ph.to.r - ph.from.r) * s, status: 'shrink', left: ph.t2 - t, dps: ph.dps, next: ph.to };
      }
    }
    const last = this.zone.phases[this.zone.phases.length - 1];
    return { ...last.to, status: 'final', left: 0, dps: 40, next: null };
  }
  outsideZone(p) { const z = this.zoneNow; return Math.hypot(p.pos.x - z.cx, p.pos.z - z.cz) > z.r; }

  initCtl() {
    const f = this.me.fwd;
    Object.assign(this.ctl, { heading: Math.atan2(-f.x, -f.z), pitch: Math.asin(clamp(f.y, -1, 1)), bank: 0, lr: 0, ud: 0 });
    this.camDir.copy(f);
  }

  opponentKills() { let m = 0; for (const p of this.planeList) if (p !== this.me) m = Math.max(m, p.kills); return m; }
  missileOn(p) { for (const m of this.missiles) if (m.target === p && !m.decoy) return m; return null; }

  // -------------------------------------------------------------- net
  bindNet() {
    const n = this.net; if (!n) return;
    n.on('s', (m) => { for (const s of m.a) { const p = this.planes.get(s[0]); if (p && !p.local) p.applyState(s); } });
    n.on('hit', (m) => { const p = this.planes.get(m.target); if (p && p.local && p.alive) this.applyDamage(p, m.dmg, m.by, m.cause); });
    n.on('kill', (m) => this.onKill(m));
    n.on('msl', (m) => { const o = this.planes.get(m.owner), t = this.planes.get(m.target); if (o && t) this.spawnMissile(o, t, false, m.id); });
    n.on('flare', (m) => { const p = this.planes.get(m.id); if (p) this.dropFlares(p, true); });
    n.on('sync', (m) => { if (!this.isHost) this.time = m.time + 0.04; });
    n.on('end', (m) => { if (this.state !== 'over') this.finish(m.reason || 'Host ended the match'); });
    n.on('leave', (m) => {
      if (m.pid === this.hostId && !this.isHost) { this.finish('Host left the match'); return; }
      for (const p of this.planeList) if (p.owner === m.pid && p.alive) { this.onKill({ victim: p.id, killer: null, cause: 'left' }); }
    });
  }

  netTick(dt) {
    const n = this.net; if (!n) return;
    this.sendT -= dt; this.botSendT -= dt; this.syncT -= dt;
    if (this.sendT <= 0) {
      this.sendT = 0.05;
      const a = [this.me.packState()];
      if (this.isHost && this.botSendT <= 0) {
        this.botSendT = 0.08;
        for (const p of this.planeList) if (p.isBot && (p.alive || p.netWasAlive)) { a.push(p.packState()); p.netWasAlive = p.alive; }
      }
      n.send({ t: 's', a });
    }
    if (this.isHost && this.syncT <= 0) { this.syncT = 2; n.send({ t: 'sync', time: this.time }); }
  }

  // -------------------------------------------------------------- combat
  fireGuns(p) {
    if (!p.firing || p.gunCd > 0 || (p.local && p.overheated)) return;
    p.gunCd = 1 / 13;
    if (p.local) { p.heat += 0.021 / p.stats.cooling; if (p.heat >= 1) { p.heat = 1; p.overheated = true; } }
    p.gunSide *= -1;
    _v.set(p.gunSide * 1.1, -0.3, -p.ac.L * 0.3).applyQuaternion(p.quat).add(p.pos);
    const spread = p.isBot ? 0.012 : 0.004;
    _w.copy(p.fwd);
    if (p.isMe && this.assist) _w.lerp(this.assist, 0.9).normalize(); // aim assist toward the lead point
    _w.add(new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread)).normalize();
    const b = { pos: _v.clone(), prev: _v.clone(), vel: _w.clone().multiplyScalar(BULLET).add(p.vel), life: 1.5, owner: p, dmg: p.stats.gunDmg, auth: p.local, color: p.isMe ? this.bulletMat.me : p.human ? this.bulletMat.human : this.bulletMat.bot };
    this.bullets.push(b);
    this.fx.muzzle(_v, p.vel);
    if (p.isMe) sfx.gun(1);
    else { const d = p.pos.distanceTo(this.camera.position); if (d < 900) sfx.gun(0.5 * (1 - d / 900)); }
  }

  updateBullets(dt) {
    const keep = [];
    for (const b of this.bullets) {
      b.prev.copy(b.pos); b.pos.addScaledVector(b.vel, dt); b.life -= dt;
      if (b.life <= 0) continue;
      if (b.pos.y < this.world.heightAt(b.pos.x, b.pos.z) || this.world.collide(b.pos, 0)) { this.fx.hit(b.pos, b.vel.clone().normalize()); continue; }
      let hit = null;
      for (const p of this.planeList) {
        if (p === b.owner || !p.alive) continue;
        if (Math.abs(p.pos.x - b.pos.x) > 80 || Math.abs(p.pos.z - b.pos.z) > 80 || Math.abs(p.pos.y - b.pos.y) > 80) continue;
        // segment-sphere
        _v.subVectors(b.pos, b.prev); const L2 = _v.lengthSq();
        _w.subVectors(p.pos, b.prev);
        const t = clamp(_w.dot(_v) / L2, 0, 1);
        _w.copy(b.prev).addScaledVector(_v, t);
        if (_w.distanceToSquared(p.pos) < HIT_R * HIT_R) { hit = p; b.pos.copy(_w); break; }
      }
      if (hit) {
        this.fx.hit(b.pos, b.vel.clone().normalize());
        if (b.auth) this.damage(hit, b.dmg, b.owner, 'gun');
        continue;
      }
      keep.push(b);
    }
    this.bullets = keep;
    this.fx.tracers.draw(this.bullets);
  }

  damage(target, dmg, attacker, cause) {
    if (!target.alive) return;
    if (attacker) attacker.damageDealt += dmg;
    if (attacker?.isMe) { this.hud.hitmarker(target.hp - dmg <= 0); this.hud.dmgNumber(target.pos, dmg, this.camera); sfx.hit(); }
    if (target.local) this.applyDamage(target, dmg, attacker?.id, cause);
    else this.net?.send({ t: 'hit', target: target.id, dmg, by: attacker?.id, cause }, target.owner);
  }

  applyDamage(p, dmg, byId, cause) {
    if (!p.alive || (this.state === 'countdown')) return;
    p.hp -= dmg;
    if (byId) { p.lastHitBy = byId; p.lastHitTime = this.time; }
    if (p.isMe) { this.hud.hurt(Math.min(0.6, dmg / 40)); this.shake = Math.min(1.2, this.shake + dmg / 30); sfx.hurt(); }
    if (p.hp <= 0) this.planeDown(p, byId, cause);
  }

  planeDown(p, byId, cause) {
    if (!p.alive) return;
    let killer = byId;
    if (!killer && p.lastHitBy && this.time - p.lastHitTime < 10) killer = p.lastHitBy;
    const msg = { t: 'kill', victim: p.id, killer, cause };
    this.onKill(msg);
    this.net?.send(msg);
  }

  onKill(m) {
    const v = this.planes.get(m.victim);
    if (!v || !v.alive) return;
    const aliveBefore = this.aliveCount;
    const d = v.pos.distanceTo(this.camera.position);
    if (m.cause !== 'left') { this.fx.explosion(v.pos, v.vel, 1); if (d < 4000) { sfx.boom(Math.max(0.15, 1 - d / 4000)); this.shake = Math.max(this.shake, 1.2 * (1 - d / 1500)); } }
    v.kill(); v.deaths++;
    const k = m.killer ? this.planes.get(m.killer) : null;
    if (k && k !== v) k.kills++;
    this.hud.feedAdd(k && k !== v ? k.name : '', v.name, m.cause, k?.isMe || v.isMe);
    if (k?.isMe && k !== v) { this.hud.toast(`<small>ELIMINATED</small><b>${v.name}</b>`, 'kill'); sfx.kill(); }
    if (this.mode === 'br') {
      this.aliveCount = this.planeList.filter((p) => p.alive).length;
      if (v.isMe) {
        this.myPlacement = aliveBefore;
        this.hud.banner(`<small>${k && k !== v ? 'SHOT DOWN BY ' + k.name.toUpperCase() : m.cause === 'zone' ? 'LOST TO THE ZONE' : 'AIRCRAFT LOST'}</small><b>#${aliveBefore}</b>`, 'dead');
        this.spectate = k && k.alive ? k : null;
        engineSound(false);
        this.endTimer = 3.2;
      }
      if (this.me.alive && this.aliveCount <= 1) { this.myPlacement = 1; this.endTimer = 2.5; this.hud.banner('<small>LAST PILOT FLYING</small><b>VICTORY</b>', 'win'); this.victory = true; }
    } else {
      if (v.local && this.state !== 'over') setTimeout(() => this.respawnPlane(v), 3200);
      if (v.isMe) { this.hud.banner(`<small>${k ? 'SHOT DOWN BY ' + k.name.toUpperCase() : 'AIRCRAFT LOST'}</small><b>RESPAWN</b>`, 'dead'); this.spectate = k; }
      const top = this.planeList.reduce((a, b) => (b.kills > a.kills ? b : a));
      if (top.kills >= this.scoreLimit && this.state !== 'over') {
        this.victory = top === this.me;
        this.hud.banner(`<small>${this.victory ? 'DUEL WON' : 'DUEL LOST'}</small><b>${this.me.kills} – ${this.opponentKills()}</b>`, this.victory ? 'win' : 'dead');
        this.endTimer = 2.8;
      }
    }
  }

  respawnPlane(p) {
    if (this.state === 'over') return;
    p.respawn();
    const s = p.spawn;
    // swap ends sometimes so the duel does not get stale
    const flip = Math.random() < 0.5 ? 1 : -1;
    _q.setFromEuler(new THREE.Euler(0, flip > 0 ? s.yaw : s.yaw + Math.PI, 0, 'YXZ'));
    p.place(new THREE.Vector3(s.x, s.y, s.z * flip), _q);
    if (p.isMe) { this.initCtl(); this.hud.banner(''); this.spectate = null; }
  }

  // ---- missiles
  updateLock(p, dt) {
    let best = null, bestAng = 0.25;
    for (const t of this.planeList) {
      if (t === p || !t.alive) continue;
      _v.subVectors(t.pos, p.pos); const d = _v.length();
      if (d > 2300 || d < 120) continue;
      const a = _v.divideScalar(d).angleTo(p.fwd);
      if (a < bestAng) { bestAng = a; best = t; }
    }
    if (best !== p.lockTarget) { p.lockTarget = best; p.lockT = 0; p.locked = false; }
    if (best) { p.lockT += dt / p.stats.lockTime; if (p.lockT >= 1 && !p.locked) { p.locked = true; if (p.isMe) sfx.locked(); } }
    if (p.isMe && best && !p.locked) { this.lockBeepT -= dt; if (this.lockBeepT <= 0) { this.lockBeepT = 0.22; sfx.lockBeep(); } }
  }

  launchMissile(p) {
    if (p.missiles <= 0 || !p.locked || !p.lockTarget?.alive) return;
    p.missiles--;
    const id = p.id + ':' + (this.missileId++);
    this.spawnMissile(p, p.lockTarget, true, id);
    this.net?.send({ t: 'msl', owner: p.id, target: p.lockTarget.id, id });
    if (p.isMe) sfx.missile();
    p.locked = false; p.lockT = 0.3;
  }

  spawnMissile(owner, target, auth, id) {
    const mesh = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 3, 8).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe8ecf2, metalness: 0.4, roughness: 0.3 }));
    const glowM = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.fx.fire.mat.uniforms.map.value, color: new THREE.Color(3, 2, 1.2), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    glowM.scale.setScalar(9); glowM.position.z = 1.8;
    mesh.add(body, glowM);
    const pos = _v.set(0, -1.2, 0).applyQuaternion(owner.quat).add(owner.pos).clone();
    mesh.position.copy(pos);
    this.missileMesh.add(mesh);
    this.missiles.push({ id, owner, target, auth, pos, dir: owner.fwd.clone(), speed: owner.speed + 40, life: 7.5, mesh, decoy: null, smokeT: 0 });
    if (target.isMe) sfx.warn();
  }

  updateMissiles(dt) {
    const keep = [];
    for (const m of this.missiles) {
      m.life -= dt;
      m.speed = Math.min(560, m.speed + 300 * dt);
      const tgt = m.decoy ? m.decoy.pos : m.target.alive ? m.target.pos : null;
      if (tgt) {
        const tgo = m.pos.distanceTo(tgt) / m.speed;
        _v.copy(tgt);
        if (!m.decoy) _v.addScaledVector(m.target.vel, tgo * 0.9);
        _v.sub(m.pos).normalize();
        const ang = m.dir.angleTo(_v);
        if (ang > 1e-4) m.dir.lerp(_v, Math.min(1, (2.4 * dt) / ang)).normalize();
      }
      m.pos.addScaledVector(m.dir, m.speed * dt);
      m.mesh.position.copy(m.pos);
      m.mesh.quaternion.setFromUnitVectors(_w.set(0, 0, -1), m.dir);
      m.smokeT -= dt;
      if (m.smokeT <= 0) {
        m.smokeT = 0.02;
        this.fx.smoke.emit(m.pos, _w.set((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4), { life: 2.2, size: 2.5, size1: 11, color: 0xf2f2f2, color1: 0xb8bcc4, alpha: 0.7, drag: 1 });
      }
      let boom = m.life <= 0 || m.pos.y < this.world.heightAt(m.pos.x, m.pos.z) || this.world.collide(m.pos, 1);
      if (!boom && m.decoy && m.pos.distanceTo(m.decoy.pos) < 25) boom = true;
      if (!boom && !m.decoy && m.target.alive && m.pos.distanceTo(m.target.pos) < 16) {
        boom = true;
        if (m.auth) this.damage(m.target, 52 + Math.random() * 10, m.owner, 'missile');
      }
      if (boom) {
        this.fx.explosion(m.pos, _w.set(0, 0, 0), 0.45);
        const d = m.pos.distanceTo(this.camera.position); if (d < 2000) sfx.boom(0.4 * (1 - d / 2000));
        this.missileMesh.remove(m.mesh); m.mesh.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
        continue;
      }
      keep.push(m);
    }
    this.missiles = keep;
  }

  dropFlares(p, remote = false) {
    if (!remote) { if (p.flares <= 0 || !p.alive) return; p.flares--; }
    _w.set(1, 0, 0).applyQuaternion(p.quat);
    for (let i = 0; i < 6; i++) {
      const side = (i % 2 ? 1 : -1) * (30 + Math.random() * 40);
      this.flares.push({ pos: p.pos.clone(), vel: p.vel.clone().multiplyScalar(0.35).addScaledVector(_w, side).add(_v.set(0, -25 - Math.random() * 30, 0)), life: 3 });
    }
    const decoy = this.flares[this.flares.length - 1];
    for (const m of this.missiles) if (m.target === p && !m.decoy && m.pos.distanceTo(p.pos) < 2200 && Math.random() < 0.85) m.decoy = decoy;
    if (p.isMe) sfx.flare();
    if (!remote && p.local) this.net?.send({ t: 'flare', id: p.id });
  }

  updateFlares(dt) {
    this.flares = this.flares.filter((f) => {
      f.life -= dt; f.vel.y -= 12 * dt; f.vel.multiplyScalar(1 - 0.6 * dt); f.pos.addScaledVector(f.vel, dt);
      this.fx.fire.emit(f.pos, null, { life: 0.35, size: 5, size1: 1, color: 0xfff2c0, color1: 0xff8a30, bright: 3 });
      if (Math.random() < 0.4) this.fx.smoke.emit(f.pos, null, { life: 1.6, size: 2, size1: 8, color: 0xdddddd, alpha: 0.4 });
      return f.life > 0;
    });
  }

  // -------------------------------------------------------------- loop
  controlMe(dt) {
    const me = this.me, inp = this.input, c = this.ctl;
    inp.consume();
    const k = (a, b) => inp.down(a) || inp.down(b);
    let lr = (k('ArrowRight', 'KeyD') ? 1 : 0) - (k('ArrowLeft', 'KeyA') ? 1 : 0);
    let ud = (k('ArrowUp', 'KeyW') ? 1 : 0) - (k('ArrowDown', 'KeyS') ? 1 : 0);
    if (inp.stick) { lr = clamp(lr + inp.stick.x, -1, 1); ud = clamp(ud - inp.stick.y, -1, 1); }
    if (profile.settings.invertY) ud = -ud;
    const ag = me.stats.agility;
    c.lr += (lr - c.lr) * Math.min(1, dt * 7);
    c.ud += (ud - c.ud) * Math.min(1, dt * 7);
    const MAXB = 1.2;
    c.bank += (c.lr * MAXB - c.bank) * Math.min(1, dt * 5);
    c.heading -= (Math.sin(c.bank) / Math.sin(MAXB)) * 1.1 * ag * dt * (me.boostOn ? 0.85 : 1);
    c.pitch += c.ud * 1.0 * ag * dt;
    if (Math.abs(ud) < 0.1) c.pitch *= 1 - dt * 0.45; // gently levels off when you let go
    c.pitch = clamp(c.pitch, -1.25, 1.25);
    // soft ceiling keeps the fight down among the rides
    const ceil = this.world.cfg.ceil;
    if (ceil && me.pos.y > ceil) {
      const over = Math.min(1, (me.pos.y - ceil) / 250);
      c.pitch = Math.min(c.pitch, 0.6 - over * 0.9);
      if (!this._ceilT || this.time - this._ceilT > 4) { this._ceilT = this.time; this.hud.toast('<small>CEILING</small><b>STAY LOW · FLY THE RIDES</b>', 'msl'); }
    }
    me.quat.setFromEuler(_e.set(c.pitch, c.heading, -c.bank, 'YXZ'));
    me.turnLoad = Math.min(1, Math.abs(c.lr) * 0.7 + Math.abs(c.ud) * 0.6);
    me.throttle = 0.85;
    me.boosting = k('ShiftLeft', 'ShiftRight') || inp.touch.boost;
    me.firing = this.state === 'live' && (inp.down('Space') || inp.mouse.left || inp.touch.fire);
    // missiles launch on their own when locked and you're on the trigger; flares are automatic
    this.mslCd -= dt; this.flareCd -= dt;
    if (me.firing && me.locked && me.missiles > 0 && this.mslCd <= 0) { this.launchMissile(me); this.mslCd = 2.2; this.hud.toast('<small>LOCKED</small><b>MISSILE AWAY</b>', 'msl'); }
    const inc = this.missileOn(me);
    if (inc && me.flares > 0 && this.flareCd <= 0 && inc.pos.distanceTo(me.pos) < 700) { this.dropFlares(me); this.flareCd = 2.5; this.hud.toast('<small>COUNTERMEASURES</small><b>FLARES</b>', 'flr'); }
  }

  /** direction toward the lead point of a target near the crosshair (aim assist) */
  computeAssist() {
    const me = this.me; this.assist = null; this.leadTarget = null;
    if (!me.alive) return;
    let best = null, bestA = 0.3;
    for (const p of this.planeList) {
      if (p === me || !p.alive) continue;
      _v.subVectors(p.pos, me.pos); const d = _v.length(); if (d > 1500) continue;
      const a = _v.divideScalar(d).angleTo(me.fwd);
      if (a < bestA) { bestA = a; best = p; }
    }
    this.leadTarget = best;
    if (!best) return;
    const d = best.pos.distanceTo(me.pos);
    const lead = _v.copy(best.vel).multiplyScalar(d / (BULLET + me.speed)).add(best.pos).sub(me.pos).normalize();
    if (lead.angleTo(me.fwd) < 0.13 && d < 1250) this.assist = (this.assistV ||= new THREE.Vector3()).copy(lead);
  }

  update(dt) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.zoneNow = this.zoneAt(this.time);
    this.world.setZone(this.zoneNow.cx, this.zoneNow.cz, this.zoneNow.r);

    if (this.state === 'countdown') {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      const n = Math.ceil(this.countdown);
      if (n !== before && n > 0) this.hud.banner(`<small>SYSTEMS ONLINE</small><b>${n}</b>`);
      if (this.countdown <= 0) { this.state = 'live'; this.hud.banner('<small>WEAPONS FREE</small><b>ENGAGE</b>', 'go'); setTimeout(() => this.state === 'live' && this.me.alive && this.hud.banner(''), 1400); }
    }

    this.computeAssist();
    if (this.me.alive) this.controlMe(dt); else this.input.consume();

    for (const p of this.planeList) {
      if (!p.alive) continue;
      if (p.local) {
        if (p.isBot) {
          const c = think(p, this, dt);
          p.steer(dt, c.aim);
          p.firing = this.state === 'live' && c.fire;
          p.boosting = c.boost;
          if (c.missile && this.state === 'live') this.launchMissile(p);
        }
        p.physics(dt);
        this.updateLock(p, dt);
        // terrain + zone
        const gh = this.world.heightAt(p.pos.x, p.pos.z);
        if (p.pos.y < gh + 3) { p.pos.y = gh + 3; this.planeDown(p, null, 'crash'); continue; }
        if (this.world.collide(p.pos, 5)) { this.planeDown(p, null, 'crash'); continue; }
        if (p.pos.y > 5200) { p.pos.y = 5200; }
        if (this.outsideZone(p) && this.state === 'live') {
          p.hp -= this.zoneNow.dps * dt;
          if (p.isMe) this.hud.hurt(dt * 0.3);
          if (p.hp <= 0) { this.planeDown(p, null, 'zone'); continue; }
        }
        if (p.hp < p.maxHp * 0.5) {
          p.smokeT -= dt;
          if (p.smokeT <= 0) { p.smokeT = p.hp < p.maxHp * 0.25 ? 0.02 : 0.05; this.fx.smoke.emit(p.pos, null, { life: 2.5, size: 3, size1: 14, color: 0x2a2a2e, color1: 0x555560, alpha: 0.75, drag: 0.5 }); if (p.hp < p.maxHp * 0.25) this.fx.fire.emit(p.pos, null, { life: 0.3, size: 4, size1: 1, color: 0xffb050, bright: 2 }); }
        }
      } else {
        if (!p.gotState) continue;
        p.remoteUpdate(dt);
        p.gunCd -= dt;
      }
      this.fireGuns(p);
    }

    this.updateBullets(dt);
    this.updateMissiles(dt);
    this.updateFlares(dt);
    this.netTick(dt);


    // incoming missile beeps
    if (this.me.alive && this.missileOn(this.me)) { this.warnT -= dt; if (this.warnT <= 0) { this.warnT = 0.45; sfx.warn(); } }

    this.updateCamera(dt);
    for (const p of this.planeList) p.visual(dt, this.camera, this.time);
    this.world.update(dt);
    if (this.me) { this.world.sun.target.position.copy(this.me.pos); this.world.sun.position.copy(this.me.pos).add(this.sunOff); }
    this.fx.update(dt, this.scene.fog, this.camera);
    if (this.me.alive) engineSound(true, this.me.throttle, this.me.boostOn);
    this.hud.update(this, dt);

    if (this.endTimer !== undefined && this.state !== 'over') {
      this.endTimer -= dt;
      if (this.endTimer <= 0) this.finish();
    }
  }

  updateCamera(dt) {
    const cam = this.camera;
    let focus = this.me;
    if (!this.me.alive) {
      if (this.spectate && !this.spectate.alive) this.spectate = null;
      if (!this.spectate && this.mode === 'br') this.spectate = this.planeList.find((p) => p.alive) || null;
      focus = this.spectate;
    }
    if (focus && focus.alive) {
      this.camDir.lerp(focus.fwd, 1 - Math.exp(-(focus === this.me ? 7 : 4) * dt)).normalize();
      const dist = 26 + focus.speed * 0.03 + (focus.boostOn ? 6 : 0);
      const want = _v.copy(this.camDir).multiplyScalar(-dist).addScaledVector(UP, 6.5);
      this.camOff.lerp(want, 1 - Math.exp(-10 * dt));
      cam.position.copy(focus.pos).add(this.camOff);
      _w.copy(focus.pos).addScaledVector(this.camDir, 300);
      // bank the camera a little with the aircraft
      const planeUp = _v.set(0, 1, 0).applyQuaternion(focus.quat);
      cam.up.copy(UP).lerp(planeUp, 0.3).normalize();
      cam.lookAt(_w);
    } else {
      // slow orbit over the wreck
      this.orbitA = (this.orbitA || 0) + dt * 0.2;
      const c = this.me.pos;
      cam.position.set(c.x + Math.cos(this.orbitA) * 160, c.y + 60, c.z + Math.sin(this.orbitA) * 160);
      cam.up.copy(UP); cam.lookAt(c);
    }
    if (this.shake > 0) {
      cam.position.x += (Math.random() - 0.5) * this.shake * 1.5; cam.position.y += (Math.random() - 0.5) * this.shake * 1.5;
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    const fovT = 66 + (focus?.boostOn ? 12 : 0) + clamp(((focus?.speed || 200) - 200) * 0.05, -4, 6);
    cam.fov += (fovT - cam.fov) * (1 - Math.exp(-4 * dt));
    cam.aspect = innerWidth / innerHeight;
    cam.updateProjectionMatrix();
    // keep the camera out of the ground
    const gh = this.world.heightAt(cam.position.x, cam.position.z) + 4;
    if (cam.position.y < gh) cam.position.y = gh;
  }

  finish(reason) {
    if (this.state === 'over') return;
    this.state = 'over';
    engineSound(false);
    const me = this.me;
    const result = {
      mode: this.mode === 'br' ? 'br' : this.net ? 'duel' : 'practice',
      placement: this.mode === 'br' ? (this.myPlacement || (me.alive ? this.aliveCount : 0) || 1) : 0,
      total: this.planeList.length,
      kills: me.kills, deaths: me.deaths, damage: Math.round(me.damageDealt),
      won: this.mode === 'br' ? this.myPlacement === 1 : !!this.victory,
      oppKills: this.opponentKills(),
      opponent: this.planeList.find((p) => p !== me)?.name,
      map: this.cfg.map, reason,
    };
    if (this.isHost && this.net && !reason) this.net.send({ t: 'end', reason: 'Match complete' });
    this.app.onMatchEnd(result, this);
  }

  dispose() {
    engineSound(false);
    this.net?.off('s'); this.net?.off('hit'); this.net?.off('kill'); this.net?.off('msl'); this.net?.off('flare'); this.net?.off('sync'); this.net?.off('end'); this.net?.off('leave');
    this.planeList.forEach((p) => p.dispose());
    this.world.dispose();
    this.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }
}

function botStats(acId, rnd) {
  // bots get random partial upgrades so the lobby feels varied
  const up = { engine: Math.floor(rnd() * 4), airframe: Math.floor(rnd() * 4), cannons: Math.floor(rnd() * 4), avionics: Math.floor(rnd() * 4), missiles: Math.floor(rnd() * 3) };
  return computeStats(acId, up);
}
