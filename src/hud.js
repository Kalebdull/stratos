// In-flight HUD (DOM overlay + radar canvas).
import * as THREE from 'three';

const $ = (s, r = document) => r.querySelector(s);
const _v = new THREE.Vector3();
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, '0')}`;

export class Hud {
  constructor(root) {
    this.root = root;
    root.innerHTML = `
      <div class="h-vignette" id="h-vig"></div>
      <div class="h-markers" id="h-markers"></div>
      <div class="h-top">
        <div class="h-pill" id="h-left-pill"><b id="h-alive">50</b><span id="h-alive-l">ALIVE</span></div>
        <div class="h-zone" id="h-zone"><span class="dot"></span><span id="h-zone-t">ZONE STABLE</span></div>
        <div class="h-pill"><b id="h-kills">0</b><span>KILLS</span></div>
      </div>
      <div class="h-feed" id="h-feed"></div>
      <div class="h-bore" id="h-bore"><i></i><svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="26" class="heat-bg"/><circle cx="30" cy="30" r="26" class="heat" id="h-heat"/></svg></div>
      <div class="h-aim" id="h-aim"></div>
      <div class="h-lead" id="h-lead"></div>
      <div class="h-lock" id="h-lock"><span></span></div>
      <div class="h-hit" id="h-hit"></div>
      <div class="h-tape left"><label>SPD</label><b id="h-spd">0</b><small>KTS</small><div class="thr"><i id="h-thr"></i></div></div>
      <div class="h-tape right"><label>ALT</label><b id="h-alt">0</b><small>FT</small><div class="thr"><i id="h-boost"></i></div></div>
      <div class="h-bottom">
        <div class="h-hp"><div class="h-hp-fill" id="h-hp"></div><div class="h-hp-ghost" id="h-hpg"></div></div>
        <div class="h-loadout">
          <div><label>MSL</label><span id="h-msl"></span></div>
          <div><label>FLR</label><span id="h-flr"></span></div>
          <div id="h-ac"></div>
        </div>
      </div>
      <canvas class="h-radar" id="h-radar" width="360" height="360"></canvas>
      <div class="h-warn" id="h-warn"></div>
      <div class="h-banner" id="h-banner"></div>
      <div class="h-toast" id="h-toast"></div>
      <div class="h-help" id="h-help"><kbd>←</kbd><kbd>→</kbd> turn <kbd>↑</kbd><kbd>↓</kbd> climb / dive <kbd>SPACE</kbd> shoot <kbd>SHIFT</kbd> boost <span>missiles &amp; flares are automatic</span></div>
      <div class="h-touch" id="h-touch">
        <button data-k="boost">BOOST</button><button data-k="fire">FIRE</button>
      </div>
      <div class="h-mwarn" id="h-mwarn"><i></i></div>
      <div class="h-click" id="h-click">CLICK TO TAKE THE STICK</div>`;
    this.el = {};
    root.querySelectorAll('[id]').forEach((e) => { this.el[e.id.replace('h-', '')] = e; });
    this.radar = this.el.radar.getContext('2d');
    this.markers = [];
    this.feed = [];
    this.hitT = 0; this.vig = 0;
    this.hpGhost = 1;
    this.helpT = 9;
  }

  reset(game) {
    this.el.feed.innerHTML = ''; this.el.markers.innerHTML = ''; this.markers = []; this.hitT = 0; this.vig = 0; this.helpT = 10;
    this.el.help.style.opacity = 1;
    const isBr = game.mode === 'br';
    this.el['alive-l'].textContent = isBr ? 'ALIVE' : 'FIRST TO ' + game.scoreLimit;
    this.el.zone.style.display = isBr ? '' : 'none';
    this.el.touch.style.display = game.input.isTouch ? '' : 'none';
    if (game.input.isTouch) this.el.help.textContent = 'Drag on the left to steer · hold FIRE to shoot';
    this.el.ac.textContent = game.me.ac.name.toUpperCase();
  }

  feedAdd(killer, victim, cause, mine) {
    const d = document.createElement('div');
    d.className = 'h-feed-row' + (mine ? ' mine' : '');
    const k = killer ? `<b>${esc(killer)}</b>` : '';
    const icon = cause === 'zone' ? '◌' : cause === 'crash' ? '⌄' : cause === 'missile' ? '➶' : '✕';
    d.innerHTML = `${k}<i>${icon}</i><span>${esc(victim)}</span>`;
    this.el.feed.prepend(d);
    setTimeout(() => d.classList.add('out'), 5200);
    setTimeout(() => d.remove(), 5800);
    while (this.el.feed.children.length > 6) this.el.feed.lastChild.remove();
  }
  hitmarker(kill) { this.hitT = 0.18; this.el.hit.classList.toggle('kill', !!kill); }
  dmgNumber(pos, dmg, cam) {
    _v.copy(pos).project(cam);
    if (_v.z > 1) return;
    const d = document.createElement('div');
    d.className = 'h-dmg';
    d.textContent = Math.round(dmg);
    d.style.left = `${(_v.x * 0.5 + 0.5) * innerWidth + (Math.random() - 0.5) * 30}px`;
    d.style.top = `${(-_v.y * 0.5 + 0.5) * innerHeight - 20}px`;
    this.root.appendChild(d);
    setTimeout(() => d.remove(), 700);
  }
  hurt(k) { this.vig = Math.min(1, this.vig + k); }
  toast(html, cls = '') {
    const t = this.el.toast; t.innerHTML = html; t.className = 'h-toast show ' + cls;
    clearTimeout(this.tt); this.tt = setTimeout(() => { t.className = 'h-toast'; }, 2200);
  }
  banner(html, cls = '') { this.el.banner.innerHTML = html; this.el.banner.className = 'h-banner' + (html ? ' show ' + cls : ''); }

  update(g, dt) {
    const me = g.me, cam = g.camera, W = innerWidth, H = innerHeight, el = this.el;
    const proj = (p) => { _v.copy(p).project(cam); return { x: (_v.x * 0.5 + 0.5) * W, y: (-_v.y * 0.5 + 0.5) * H, ok: _v.z < 1 && _v.z > -1 }; };
    const place = (e, s, show = true) => { if (show && s.ok) { e.style.transform = `translate(${s.x}px,${s.y}px)`; e.style.opacity = 1; } else e.style.opacity = 0; };
    const alive = me.alive && g.state !== 'over';

    if (g.mode === 'br') { el.alive.textContent = g.aliveCount; }
    else { el.alive.textContent = `${me.kills} – ${g.opponentKills()}`; }
    el.kills.textContent = me.kills;

    // zone status
    if (g.mode === 'br') {
      const z = g.zoneNow;
      el['zone-t'].textContent = z.status === 'final' ? 'FINAL ZONE' : z.status === 'shrink' ? `ZONE CLOSING ${fmt(z.left)}` : `ZONE SHRINKS IN ${fmt(z.left)}`;
      el.zone.classList.toggle('closing', z.status === 'shrink');
    }

    // sights
    place(el.bore, proj(_v.copy(me.fwd).multiplyScalar(900).add(me.pos)), alive);
    el.aim.style.opacity = 0;
    el.heat.style.strokeDashoffset = 163 * (1 - me.heat);
    el.bore.classList.toggle('over', me.overheated);

    // lead pipper + lock box
    const lt = me.lockTarget || g.leadTarget;
    if (alive && lt && lt.alive) {
      const d = lt.pos.distanceTo(me.pos);
      const lead = _v.copy(lt.vel).multiplyScalar(d / (950 + me.speed)).add(lt.pos);
      place(el.lead, proj(lead), d < 1500);
    } else el.lead.style.opacity = 0;
    if (alive && me.lockTarget && me.lockTarget.alive) {
      const s = proj(me.lockTarget.pos);
      place(el.lock, s);
      const k = Math.min(1, me.lockT);
      el.lock.style.setProperty('--k', String(1.8 - k * 0.8));
      el.lock.classList.toggle('locked', me.locked);
      el.lock.firstChild.textContent = me.locked ? 'LOCK' : '';
    } else el.lock.style.opacity = 0;

    // hit marker
    this.hitT -= dt; el.hit.style.opacity = this.hitT > 0 ? 1 : 0;
    if (el.bore.style.transform) el.hit.style.transform = el.bore.style.transform;

    // markers
    let mi = 0;
    for (const p of g.planeList) {
      if (p === me || !p.alive) continue;
      const d = p.pos.distanceTo(me.pos);
      if (d > 3200 && !p.human) continue;
      const s = proj(p.pos);
      if (!s.ok || s.x < -50 || s.x > W + 50 || s.y < -50 || s.y > H + 50) continue;
      let m = this.markers[mi];
      if (!m) { m = document.createElement('div'); m.className = 'h-mk'; m.innerHTML = '<i></i><span></span>'; el.markers.appendChild(m); this.markers.push(m); }
      m.style.display = '';
      m.style.transform = `translate(${s.x}px,${s.y}px)`;
      m.classList.toggle('human', p.human);
      m.classList.toggle('near', d < 1200);
      const hpPct = Math.round((p.hp / p.maxHp) * 100);
      m.lastChild.textContent = (p.human || d < 1200 ? p.name + ' · ' : '') + (d >= 1000 ? (d / 1000).toFixed(1) + 'km' : Math.round(d) + 'm') + (d < 900 ? ` · ${hpPct}%` : '');
      mi++;
    }
    for (let i = mi; i < this.markers.length; i++) this.markers[i].style.display = 'none';

    // tapes
    el.spd.textContent = Math.round(me.speed * 1.944);
    el.alt.textContent = Math.round(Math.max(0, me.pos.y) * 3.281).toLocaleString();
    el.thr.style.height = `${me.throttle * 100}%`;
    el.boost.style.height = `${(me.energy / me.stats.boostCap) * 100}%`;
    el.boost.classList.toggle('on', me.boostOn);

    // hp
    const hpk = Math.max(0, me.hp / me.maxHp);
    el.hp.style.transform = `scaleX(${hpk})`;
    this.hpGhost += (hpk - this.hpGhost) * Math.min(1, dt * 2.5);
    if (this.hpGhost < hpk) this.hpGhost = hpk;
    el.hpg.style.transform = `scaleX(${this.hpGhost})`;
    el.hp.classList.toggle('low', hpk < 0.3);
    el.msl.innerHTML = Array.from({ length: me.stats.missiles }, (_, i) => `<i class="${i < me.missiles ? 'on' : ''}"></i>`).join('');
    el.flr.innerHTML = Array.from({ length: me.stats.flares }, (_, i) => `<i class="${i < me.flares ? 'on' : ''}"></i>`).join('');

    // warnings
    const inc = me.alive ? g.missileOn(me) : null;
    void 0;
    const outside = me.alive && g.outsideZone(me);
    el.warn.textContent = inc ? 'MISSILE INBOUND — BREAK TURN!' : outside ? 'OUTSIDE THE ZONE — RETURN NOW' : me.alive && me.hp / me.maxHp < 0.3 ? 'AIRFRAME CRITICAL' : '';
    el.warn.className = 'h-warn' + (inc || outside ? ' show' : me.alive && hpk < 0.3 ? ' show soft' : '');
    if (inc) {
      const s = proj(inc.pos);
      let ang;
      if (s.ok) ang = Math.atan2(s.y - H / 2, s.x - W / 2);
      else { _v.copy(inc.pos).sub(cam.position).applyQuaternion(cam.quaternion.clone().invert()); ang = Math.atan2(-_v.y, _v.x); if (_v.z > 0) ang += 0; }
      el.mwarn.style.opacity = 1; el.mwarn.style.transform = `translate(-50%,-50%) rotate(${ang}rad)`;
    } else el.mwarn.style.opacity = 0;

    // vignette
    this.vig = Math.max(0, this.vig - dt * 1.4);
    const low = me.alive && hpk < 0.3 ? 0.35 + Math.sin(performance.now() / 180) * 0.15 : 0;
    el.vig.style.opacity = Math.max(this.vig, low, outside ? 0.5 : 0);
    el.vig.classList.toggle('zone', outside && this.vig < 0.2);

    this.helpT -= dt;
    if (this.helpT < 0) el.help.style.opacity = 0;

    el.click.classList.remove('on');
    this.drawRadar(g);
  }

  drawRadar(g) {
    const c = this.radar, S = 360, R = S / 2 - 10, me = g.me, range = 3500;
    c.clearRect(0, 0, S, S);
    c.save(); c.translate(S / 2, S / 2);
    c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.fillStyle = 'rgba(8,10,14,0.55)'; c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.18)'; c.lineWidth = 2; c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.07)';
    [0.33, 0.66].forEach((k) => { c.beginPath(); c.arc(0, 0, R * k, 0, Math.PI * 2); c.stroke(); });
    c.beginPath(); c.moveTo(-R, 0); c.lineTo(R, 0); c.moveTo(0, -R); c.lineTo(0, R); c.stroke();
    c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.clip();
    const heading = Math.atan2(g.camDir.x, -g.camDir.z);
    const tr = (x, z) => {
      const dx = (x - me.pos.x) / range * R, dz = (z - me.pos.z) / range * R;
      const cs = Math.cos(-heading), sn = Math.sin(-heading);
      return [dx * cs - dz * sn, dx * sn + dz * cs];
    };
    const z = g.zoneNow;
    const circ = (cx, cz, r, style, dash) => { const [x, y] = tr(cx, cz); c.beginPath(); c.setLineDash(dash || []); c.arc(x, y, r / range * R, 0, Math.PI * 2); c.strokeStyle = style; c.lineWidth = 3; c.stroke(); c.setLineDash([]); };
    if (g.mode === 'br') {
      if (z.next) circ(z.next.cx, z.next.cz, z.next.r, 'rgba(120,220,255,0.7)', [8, 8]);
      circ(z.cx, z.cz, z.r, 'rgba(255,255,255,0.9)');
    } else circ(z.cx, z.cz, z.r, 'rgba(120,220,255,0.6)');
    for (const p of g.planeList) {
      if (p === me || !p.alive) continue;
      const d = p.pos.distanceTo(me.pos);
      if (d > range * 1.1 && !p.human) continue;
      const [x, y] = tr(p.pos.x, p.pos.z);
      const above = p.pos.y > me.pos.y + 150, below = p.pos.y < me.pos.y - 150;
      c.fillStyle = p.human ? '#ffcf5a' : '#ff5a6a';
      c.beginPath();
      if (above) { c.moveTo(x, y - 7); c.lineTo(x + 6, y + 5); c.lineTo(x - 6, y + 5); }
      else if (below) { c.moveTo(x, y + 7); c.lineTo(x + 6, y - 5); c.lineTo(x - 6, y - 5); }
      else c.arc(x, y, 5, 0, Math.PI * 2);
      c.fill();
    }
    for (const m of g.missiles) {
      const [x, y] = tr(m.pos.x, m.pos.z);
      c.fillStyle = '#fff'; c.fillRect(x - 2, y - 2, 4, 4);
    }
    c.restore();
    // me
    c.save(); c.translate(S / 2, S / 2);
    const rel = Math.atan2(me.fwd.x, -me.fwd.z) - heading;
    c.rotate(rel);
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -11); c.lineTo(8, 9); c.lineTo(0, 4); c.lineTo(-8, 9); c.closePath(); c.fill();
    c.restore();
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.font = '600 20px Inter, system-ui'; c.textAlign = 'center'; c.fillText('N', S / 2 + Math.sin(-heading) * (R - 18), S / 2 - Math.cos(-heading) * (R - 18) + 7);
  }
}

export function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
