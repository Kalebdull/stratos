// Bot pilot brain. Produces a steering point plus trigger decisions.
import * as THREE from 'three';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _r = new THREE.Vector3();

export function think(bot, g, dt) {
  const ai = (bot.ai ||= { target: null, retarget: Math.random() * 2, wander: new THREE.Vector3(), evade: 0, evadeDir: 1, fireHold: 0, flareCd: 0, missileCd: 3 + Math.random() * 5, wobble: Math.random() * 100, aimPt: new THREE.Vector3() });
  const skill = bot.skill;
  ai.retarget -= dt; ai.flareCd -= dt; ai.missileCd -= dt; ai.wobble += dt;
  const zone = g.zoneNow;

  // --- target selection
  if (ai.retarget <= 0 || (ai.target && !ai.target.alive)) {
    ai.retarget = 2.5 + Math.random() * 3;
    let best = null, bestScore = Infinity;
    for (const p of g.planeList) {
      if (p === bot || !p.alive) continue;
      const d = p.pos.distanceTo(bot.pos);
      if (d > 2600) continue;
      _a.copy(p.pos).sub(bot.pos).normalize();
      const ahead = _a.dot(bot.fwd);
      const score = d * (1.6 - ahead * 0.6) * (p.human ? g.humanAggro : 1);
      if (score < bestScore) { bestScore = score; best = p; }
    }
    ai.target = best;
    if (!best) {
      const ang = Math.random() * Math.PI * 2, rr = Math.random() * zone.r * 0.6;
      const [a0, a1] = g.world.cfg.alt || [700, 1600];
      ai.wander.set(zone.cx + Math.cos(ang) * rr, a0 + Math.random() * (a1 - a0), zone.cz + Math.sin(ang) * rr);
    }
  }

  // --- defensive: under fire or a missile is coming
  const threatened = g.time - bot.lastHitTime < 1.2;
  const incoming = g.missileOn(bot);
  if ((threatened && Math.random() < dt * (1 + skill * 2)) || (incoming && ai.evade <= 0)) { ai.evade = 1.4 + Math.random() * 1.6; ai.evadeDir = Math.random() < 0.5 ? -1 : 1; }
  if (incoming && ai.flareCd <= 0 && Math.random() < 0.4 + skill * 0.5 && incoming.pos.distanceTo(bot.pos) < 1300) { g.dropFlares(bot); ai.flareCd = 3; }
  ai.evade -= dt;

  let fire = false, boost = false, missile = false;
  const aim = ai.aimPt;
  if (ai.evade > 0) {
    _r.set(1, 0, 0).applyQuaternion(bot.quat);
    aim.copy(bot.pos).addScaledVector(bot.fwd, 300).addScaledVector(_r, 700 * ai.evadeDir).addScaledVector(_up, Math.sin(ai.wobble * 2) * 300);
    boost = true;
  } else if (ai.target) {
    const t = ai.target;
    const d = t.pos.distanceTo(bot.pos);
    const tof = d / 1000;
    aim.copy(t.pos).addScaledVector(t.vel, tof * (0.6 + skill * 0.4));
    const err = (1 - skill) * 0.06 * d;
    aim.x += Math.sin(ai.wobble * 1.7) * err; aim.y += Math.cos(ai.wobble * 1.3) * err; aim.z += Math.sin(ai.wobble * 2.1 + 1) * err;
    _a.copy(aim).sub(bot.pos).normalize();
    const ang = _a.angleTo(bot.fwd);
    if (d < 1100 && ang < 0.045 + (1 - skill) * 0.04) fire = true;
    boost = d > 1200 || (ang > 1.5 && d < 400);
    if (bot.locked && ai.missileCd <= 0 && Math.random() < 0.5) { missile = true; ai.missileCd = 6 + Math.random() * 8 - skill * 3; }
  } else {
    aim.copy(ai.wander);
    if (aim.distanceTo(bot.pos) < 400) ai.retarget = 0;
  }

  // --- stay inside the zone
  const dz = Math.hypot(bot.pos.x - zone.cx, bot.pos.z - zone.cz);
  if (dz > zone.r * 0.88) {
    const k = Math.min(1, (dz - zone.r * 0.88) / 300);
    _b.set(zone.cx, Math.max(bot.pos.y, (g.world.cfg.alt || [700])[0]), zone.cz);
    aim.lerp(_b, k);
    boost = boost || dz > zone.r;
  }

  // --- terrain avoidance (look ahead along the flight path)
  const look = bot.speed * 2.6;
  _b.copy(bot.pos).addScaledVector(bot.fwd, look);
  const ground = Math.max(g.world.heightAt(_b.x, _b.z), g.world.heightAt(bot.pos.x, bot.pos.z));
  const clearance = bot.pos.y - ground;
  const minC = g.world.cfg.minClear || 260;
  if (clearance < minC || _b.y < ground + minC * 0.75) {
    aim.copy(bot.pos).addScaledVector(bot.fwd, 400); aim.y = bot.pos.y + minC * 2.2;
    fire = false;
  }
  // ride / structure avoidance (amusement park)
  if (g.world.hasStructures) {
    for (const k of [0.7, 1.4, 2.2]) {
      _b.copy(bot.pos).addScaledVector(bot.fwd, bot.speed * k);
      if (g.world.collide(_b, 18)) { aim.copy(bot.pos).addScaledVector(bot.fwd, 300); aim.y = bot.pos.y + 500; fire = false; break; }
    }
  }
  const ceil = g.world.cfg.ceil || 4200;
  if (bot.pos.y > ceil * 0.8) aim.y = Math.min(aim.y, ceil * 0.55);

  return { aim, fire, boost, missile };
}
