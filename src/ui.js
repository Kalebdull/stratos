// Menus: title, play, lobby, hangar, supply, collection, career, results.
import { profile, save, ups, liveryOf, myStats, owns, buyUpgrade, openBox, dailyReady, applyResults } from './profile.js';
import { AIRCRAFT, AC, LIVERIES, LIV, RARITY, UPGRADES, upgradeCost, MAX_LEVEL, statBars, rankFor, RANKS, TIER_COLOR, MAPS, MAP, BOXES, ALL_ITEMS, xpForLevel } from './data.js';
import { thumbnail } from './assets.js';
import { Net } from './net.js';
import { Game } from './game.js';
import { sfx, setSound, unlockAudio } from './audio.js';
import { esc } from './hud.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const art = (id) => `${import.meta.env.BASE_URL}renders/${id}.png`;
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };

export class UI {
  constructor(app) {
    this.app = app;
    this.tab = 'play';
    this.lobby = null;
    document.addEventListener('click', (e) => { if (e.target.closest('button,.card,.tab')) { unlockAudio(); sfx.click(); } });
    document.addEventListener('mouseover', (e) => { if (e.target.closest('button,.tab')) sfx.hover(); });
  }

  // ------------------------------------------------------------- screens
  show(id) {
    $$('.screen').forEach((s) => s.classList.toggle('on', s.id === id));
  }

  title() {
    this.show('title');
    const inp = $('#callsign');
    inp.value = profile.name || '';
    const go = () => {
      const n = inp.value.trim().replace(/[^\w\- .]/g, '').slice(0, 16);
      if (!n) { inp.focus(); inp.classList.add('shake'); setTimeout(() => inp.classList.remove('shake'), 400); return; }
      profile.name = n; save(); unlockAudio(); this.menu();
    };
    $('#enter').onclick = go;
    inp.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    if (profile.name) setTimeout(() => $('#enter').focus(), 50);
  }

  menu(tab = this.tab) {
    this.show('menu');
    this.app.toHangar();
    this.renderTop();
    this.setTab(tab);
    const jc = new URLSearchParams(location.search).get('join');
    if (jc && !this.autoJoined) { this.autoJoined = true; this.joinRoom(jc); }
  }

  renderTop() {
    const r = rankFor(profile.rp);
    $('#top-name').textContent = profile.name;
    $('#top-rank').innerHTML = `<i style="background:${r.color}"></i>${r.name}`;
    $('#top-lvl').textContent = 'LV ' + profile.level;
    $('#top-xp').style.width = `${(profile.xp / xpForLevel(profile.level)) * 100}%`;
    $('#top-tokens').textContent = profile.tokens.toLocaleString();
    $('#tab-supply').classList.toggle('badge', dailyReady());
  }

  setTab(tab) {
    this.tab = tab;
    $$('.tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === tab));
    const pane = $('#pane');
    pane.className = 'pane pane-' + tab;
    pane.innerHTML = '';
    this.app.hangar.toggleDroneCam(false);
    $('#dronecam-hint').classList.remove('on');
    this.app.hangar.setMode(tab === 'play' ? 'play' : tab);
    const ac = profile.selected;
    this.app.hangar.showAircraft(ac, liveryOf(ac));
    this.app.hangar.setAccent(RARITY[AC[ac].rarity].color);
    this['pane_' + tab](pane);
    pane.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }

  // ------------------------------------------------------------- PLAY
  pane_play(p) {
    const st = myStats(), a = AC[profile.selected];
    p.innerHTML = `
      <div class="play-head">
        <div class="eyebrow">READY ROOM</div>
        <h1>Choose your fight.</h1>
        <div class="flying"><span style="color:${RARITY[a.rarity].color}">${RARITY[a.rarity].name}</span> · ${a.name} · ${LIV[liveryOf(a.id)].name} · ${Math.round(st.maxSpeed * 1.944)} kts · ${st.hp} HP</div>
      </div>
      <div class="modes">
        <div class="mode card hero" id="m-br">
          <div class="mode-glow"></div>
          <div class="eyebrow">BATTLE ROYALE</div>
          <h2>50 pilots.<br>One sky.</h2>
          <p>The zone closes in six phases. Last aircraft flying wins.</p>
          <div class="row"><button class="btn primary" id="go-br">Launch solo</button><button class="btn ghost" id="go-squad">Squad room</button></div>
        </div>
        <div class="mode card" id="m-duel">
          <div class="eyebrow">DUEL · 1V1</div>
          <h2>You and a friend.</h2>
          <p>Create a room, send the code, first to 5 kills.</p>
          <div class="row"><button class="btn primary" id="go-host">Create room</button></div>
          <div class="join"><input id="join-code" maxlength="5" placeholder="CODE" autocomplete="off" spellcheck="false"><button class="btn" id="go-join">Join</button></div>
        </div>
        <div class="mode card" id="m-prac">
          <div class="eyebrow">PRACTICE</div>
          <h2>Duel an ace.</h2>
          <p>One AI pilot. Learn the guns, the lead and the break turn.</p>
          <div class="row"><button class="btn" id="go-prac">Fly practice</button></div>
        </div>
      </div>
      <div class="maps">
        <div class="eyebrow">THEATER</div>
        <div class="map-row">${MAPS.map((m) => `<button class="map ${profile.map === m.id ? 'on' : ''}" data-map="${m.id}" style="--g:${m.grad}"><span class="tag">${m.tag}</span><b>${m.name}</b><small>${m.sub}</small></button>`).join('')}</div>
      </div>`;
    $$('.map', p).forEach((b) => b.onclick = () => { profile.map = b.dataset.map; save(); $$('.map', p).forEach((x) => x.classList.toggle('on', x === b)); });
    $('#go-br', p).onclick = () => this.app.startSolo('br');
    $('#go-prac', p).onclick = () => this.app.startSolo('practice');
    $('#go-host', p).onclick = () => this.hostRoom('duel');
    $('#go-squad', p).onclick = () => this.hostRoom('br');
    const jc = $('#join-code', p);
    jc.oninput = () => { jc.value = jc.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
    $('#go-join', p).onclick = () => this.joinRoom(jc.value);
    jc.onkeydown = (e) => { if (e.key === 'Enter') this.joinRoom(jc.value); };
  }

  // ------------------------------------------------------------- LOBBY
  me() {
    const a = profile.selected;
    return { name: profile.name, acId: a, liveryId: liveryOf(a), stats: myStats(), rankName: rankFor(profile.rp).name, rankColor: rankFor(profile.rp).color, level: profile.level };
  }

  openLobby() {
    const m = $('#lobby'); m.classList.add('on');
    return m;
  }
  closeLobby(closeNet = true) {
    $('#lobby').classList.remove('on');
    if (closeNet && this.lobby) { this.lobby.net.close(); this.lobby = null; }
  }

  async hostRoom(mode) {
    const m = this.openLobby();
    m.querySelector('.lb-body').innerHTML = `<div class="lb-wait"><div class="spinner"></div>Opening a secure room…</div>`;
    const net = new Net();
    try {
      const code = await net.host();
      this.lobby = { net, code, host: true, mode, map: profile.map, players: [{ pid: net.myId, ...this.me() }] };
      net.on('join', () => {});
      net.on('hello', (msg, from) => {
        const L = this.lobby; if (!L) return;
        if (L.players.length >= (L.mode === 'duel' ? 2 : 4)) { net.send({ t: 'full' }, from); return; }
        L.players = L.players.filter((p) => p.pid !== from);
        L.players.push({ pid: from, ...msg.me });
        this.pushLobby(); sfx.upgrade();
      });
      net.on('leave', (msg) => { const L = this.lobby; if (!L) return; L.players = L.players.filter((p) => p.pid !== msg.pid); this.pushLobby(); });
      net.on('neterror', () => this.toast('Connection hiccup — the room is still open.'));
      this.renderLobby();
    } catch (e) {
      m.querySelector('.lb-body').innerHTML = `<div class="lb-wait err">Couldn't open a room (${esc(e.type || e.message)}). Check your connection and try again.</div><button class="btn" onclick="document.getElementById('lobby').classList.remove('on')">Close</button>`;
    }
  }

  pushLobby() {
    const L = this.lobby; if (!L) return;
    L.net.send({ t: 'lobby', mode: L.mode, map: L.map, players: L.players });
    this.renderLobby();
  }

  async joinRoom(code) {
    code = (code || '').toUpperCase().trim();
    if (code.length !== 5) { this.toast('Room codes are 5 characters.'); return; }
    const m = this.openLobby();
    m.querySelector('.lb-body').innerHTML = `<div class="lb-wait"><div class="spinner"></div>Joining room ${esc(code)}…</div>`;
    const net = new Net();
    try {
      await net.join(code);
      this.lobby = { net, code, host: false, mode: 'duel', map: 'coast', players: [] };
      net.on('lobby', (msg) => { Object.assign(this.lobby, { mode: msg.mode, map: msg.map, players: msg.players }); this.renderLobby(); });
      net.on('full', () => { this.toast('That room is full.'); this.closeLobby(); });
      net.on('start', (msg) => this.app.startNet(msg, net));
      net.on('leave', () => { if (this.app.state !== 'game') { this.toast('The host closed the room.'); this.closeLobby(); } });
      net.send({ t: 'hello', me: this.me() });
      this.renderLobby();
    } catch (e) {
      net.close();
      m.querySelector('.lb-body').innerHTML = `<div class="lb-wait err">${esc(e.message || 'Could not join.')}</div><button class="btn" id="lb-x">Close</button>`;
      $('#lb-x').onclick = () => this.closeLobby(false);
    }
  }

  renderLobby() {
    const L = this.lobby; if (!L) return;
    const body = $('#lobby .lb-body');
    const max = L.mode === 'duel' ? 2 : 4;
    const link = `${location.origin}${location.pathname}?join=${L.code}`;
    const slots = Array.from({ length: max }, (_, i) => L.players[i]);
    body.innerHTML = `
      <div class="eyebrow">${L.host ? 'YOUR ROOM' : 'ROOM'} · ${L.mode === 'duel' ? 'DUEL 1V1' : 'SQUAD ROYALE'}</div>
      <div class="code-row"><div class="code">${L.code.split('').map((c) => `<span>${c}</span>`).join('')}</div>
        <div class="code-actions"><button class="btn" id="lb-copy">Copy code</button><button class="btn ghost" id="lb-link">Copy invite link</button></div></div>
      <p class="muted">${L.host ? 'Send the code (or the link) to your friend. They open the game, paste it under <b>Duel → Join</b>.' : 'Waiting for the host to launch…'}</p>
      <div class="slots">${slots.map((p, i) => p ? `
        <div class="slot full"><img src="${thumbnail(p.acId, p.liveryId, 240, 130)}"><div><b>${esc(p.name)}</b><small><i style="background:${p.rankColor}"></i>${esc(p.rankName)} · LV ${p.level}</small><small>${AC[p.acId].name}</small></div>${i === 0 ? '<em>HOST</em>' : ''}</div>`
        : `<div class="slot empty"><div class="pulse"></div><span>Waiting for pilot…</span></div>`).join('')}</div>
      ${L.host ? `
      <div class="lb-opts">
        <div class="seg" id="lb-mode"><button data-v="duel" class="${L.mode === 'duel' ? 'on' : ''}">Duel 1v1</button><button data-v="br" class="${L.mode === 'br' ? 'on' : ''}">Squad Royale</button></div>
        <select id="lb-map">${MAPS.map((m) => `<option value="${m.id}" ${m.id === L.map ? 'selected' : ''}>${m.name}</option>`).join('')}</select>
      </div>` : `<div class="lb-opts muted">Theater: <b>${MAP[L.map]?.name}</b></div>`}
      <div class="lb-foot">
        <button class="btn ghost" id="lb-leave">Leave</button>
        ${L.host ? `<button class="btn primary" id="lb-start" ${L.players.length < 2 && L.mode === 'duel' ? 'disabled' : ''}>${L.players.length < 2 && L.mode === 'duel' ? 'Waiting for opponent' : 'Launch'}</button>` : ''}
      </div>`;
    $('#lb-copy').onclick = () => { navigator.clipboard?.writeText(L.code); this.toast('Code copied'); };
    $('#lb-link').onclick = () => { navigator.clipboard?.writeText(link); this.toast('Invite link copied'); };
    $('#lb-leave').onclick = () => this.closeLobby();
    if (L.host) {
      $$('#lb-mode button').forEach((b) => b.onclick = () => { L.mode = b.dataset.v; if (L.mode === 'duel' && L.players.length > 2) L.players.length = 2; this.pushLobby(); });
      $('#lb-map').onchange = (e) => { L.map = e.target.value; this.pushLobby(); };
      const st = $('#lb-start'); if (st) st.onclick = () => this.app.hostStart(L);
    }
  }

  // ------------------------------------------------------------- HANGAR
  pane_hangar(p) {
    const sel = profile.selected, a = AC[sel], u = ups(sel), bars = statBars(sel, u);
    p.innerHTML = `
      <div class="hg-left">
        <div class="eyebrow">FLEET · ${profile.owned.aircraft.length}/${AIRCRAFT.length}</div>
        <div class="fleet">${AIRCRAFT.map((x) => {
          const own = owns('aircraft', x.id);
          return `<button class="fl ${x.id === sel ? 'on' : ''} ${own ? '' : 'locked'}" data-ac="${x.id}" style="--r:${RARITY[x.rarity].color}">
            <img src="${own ? thumbnail(x.id, liveryOf(x.id), 240, 130) : art(x.id)}"><div><b>${own ? x.name : '???'}</b><small>${RARITY[x.rarity].name}</small></div></button>`;
        }).join('')}</div>
      </div>
      <div class="hg-right">
        <div class="eyebrow" style="color:${RARITY[a.rarity].color}">${RARITY[a.rarity].name.toUpperCase()} · ${a.role.toUpperCase()}</div>
        <h1>${a.name}</h1>
        <p class="muted">${a.desc}</p>
        <div class="bars">${Object.entries(bars).map(([k, v]) => `<div class="bar"><label>${k}</label><div><i style="width:${Math.max(4, v)}%"></i></div></div>`).join('')}</div>
        <div class="eyebrow mt">UPGRADES</div>
        <div class="ups">${UPGRADES.map((x) => {
          const lvl = u[x.id], max = lvl >= MAX_LEVEL, cost = max ? 0 : upgradeCost(sel, lvl);
          return `<div class="up" data-part="${x.id}">
            <svg viewBox="0 0 24 24"><path d="${x.icon}"/></svg>
            <div class="up-t"><b>${x.name}</b><small>${x.desc}</small><div class="pips">${Array.from({ length: MAX_LEVEL }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('')}</div></div>
            <button class="btn sm ${max ? 'ghost' : profile.tokens >= cost ? 'primary' : ''}" ${max ? 'disabled' : ''}>${max ? 'MAX' : `<span class="tk"></span>${cost}`}</button>
          </div>`;
        }).join('')}</div>
        <div class="eyebrow mt">LIVERY</div>
        <div class="livs">${LIVERIES.map((l) => {
          const own = owns('livery', l.id);
          return `<button class="lv ${liveryOf(sel) === l.id ? 'on' : ''} ${own ? '' : 'locked'}" data-l="${l.id}" title="${own ? l.name : 'Find in supply boxes'}" style="--a:${l.paint};--b:${l.trim};--c:${l.accent};--r:${RARITY[l.rarity].color}"></button>`;
        }).join('')}</div>
        <div class="liv-name" id="liv-name">${LIV[liveryOf(sel)].name}</div>
        <button class="btn ghost wide mt" id="dronecam">◎ Fly the inspection drone</button>
      </div>`;
    $$('.fl', p).forEach((b) => b.onclick = () => {
      if (b.classList.contains('locked')) { this.toast('Unlock this airframe from a supply box.'); return; }
      profile.selected = b.dataset.ac; save(); this.renderTop(); this.setTab('hangar');
    });
    $$('.up', p).forEach((row) => {
      row.onmouseenter = () => this.app.hangar.inspect(row.dataset.part);
      row.querySelector('button').onclick = () => {
        const r = buyUpgrade(sel, row.dataset.part);
        if (!r.ok) { this.toast(r.why); return; }
        sfx.upgrade(); this.app.hangar.inspect(row.dataset.part);
        setTimeout(() => this.app.hangar.celebrate(RARITY[a.rarity].hex), 1300);
        this.toast(`${UPGRADES.find((x) => x.id === row.dataset.part).name} → Level ${r.level}`);
        this.renderTop(); this.setTab('hangar');
      };
    });
    $$('.lv', p).forEach((b) => {
      b.onmouseenter = () => { $('#liv-name').textContent = owns('livery', b.dataset.l) ? LIV[b.dataset.l].name : `${LIV[b.dataset.l].name} · ${RARITY[LIV[b.dataset.l].rarity].name} · locked`; };
      b.onclick = () => {
        if (b.classList.contains('locked')) { this.toast('Find this livery in a supply box.'); return; }
        profile.liveryFor[sel] = b.dataset.l; save();
        this.app.hangar.showAircraft(sel, b.dataset.l);
        $$('.lv', p).forEach((x) => x.classList.toggle('on', x === b));
      };
    });
    $('#dronecam', p).onclick = () => {
      const on = !this.app.hangar.droneCam;
      this.app.hangar.toggleDroneCam(on);
      $('#dronecam-hint').classList.toggle('on', on);
      $('#dronecam', p).textContent = on ? '✕ Exit drone cam' : '◎ Fly the inspection drone';
    };
  }

  // ------------------------------------------------------------- SUPPLY
  pane_supply(p) {
    const daily = dailyReady();
    p.innerHTML = `
      <div class="sp-left">
        <div class="eyebrow">SUPPLY DROPS</div>
        <h1>Open a crate.</h1>
        <p class="muted">Every crate holds an airframe or a livery. Duplicates convert to tokens.</p>
        ${daily ? `<button class="btn primary wide glow" id="daily">Claim free daily crate</button>` : `<div class="daily-wait">Next free crate in ${this.dailyLeft()}</div>`}
        ${BOXES.map((b) => `
          <div class="box card" data-box="${b.id}">
            <div class="box-h"><b>${b.name}</b><button class="btn ${profile.tokens >= b.cost ? 'primary' : ''}"><span class="tk"></span>${b.cost}</button></div>
            <p class="muted">${b.desc}</p>
            <div class="odds">${Object.entries(b.odds).map(([k, v]) => `<div style="--r:${RARITY[k].color}"><i style="width:${Math.max(3, v)}%"></i><span>${RARITY[k].name}</span><b>${v}%</b></div>`).join('')}</div>
            <div class="pity">Prestige guaranteed in <b>${b.pity - (profile.pity[b.id] || 0)}</b> crates</div>
          </div>`).join('')}
      </div>
      <div class="reveal" id="reveal"></div>`;
    const open = (id, free) => {
      if (this.opening) return;
      const box = BOXES.find((b) => b.id === id);
      if (!free && profile.tokens < box.cost) { this.toast('Not enough tokens — fly a match to earn more.'); return; }
      this.app.hangar.resetCrate();
      const res = openBox(id, free);
      if (!res) return;
      this.opening = true;
      this.renderTop();
      $$('.sp-left button', p).forEach((b) => b.disabled = true);
      if (res.item.kind === 'livery') this.app.hangar.showAircraft(profile.selected, res.item.id);
      this.app.hangar.openCrate(res, () => this.showReveal(res, p));
    };
    $$('.box', p).forEach((c) => c.querySelector('button').onclick = () => open(c.dataset.box, false));
    const d = $('#daily', p); if (d) d.onclick = () => open('standard', true);
  }
  dailyLeft() { const ms = profile.lastDaily + 20 * 3600 * 1000 - Date.now(); const hh = Math.floor(ms / 3600000), mm = Math.floor((ms % 3600000) / 60000); return `${hh}h ${mm}m`; }

  showReveal(res, p) {
    const r = RARITY[res.rarity], it = res.item;
    const el = $('#reveal', p);
    el.style.setProperty('--r', r.color);
    el.innerHTML = `
      <div class="rv-rays"></div>
      <div class="eyebrow" style="color:${r.color}">${r.name.toUpperCase()} ${it.kind === 'aircraft' ? 'AIRFRAME' : 'LIVERY'}</div>
      ${it.kind === 'aircraft' ? `<img class="rv-art" src="${art(it.id)}" alt="">` : ''}
      <h1>${it.name}</h1>
      ${res.dup ? `<div class="dup">Duplicate · converted to <span class="tk"></span>${res.refund}</div>` : `<div class="new">NEW · added to collection</div>`}
      <div class="row">${!res.dup ? `<button class="btn primary" id="rv-equip">Equip</button>` : ''}<button class="btn" id="rv-again">Open another</button></div>`;
    el.classList.add('on');
    setTimeout(() => { this.opening = false; }, 400);
    const eq = $('#rv-equip', el);
    if (eq) eq.onclick = () => {
      if (it.kind === 'aircraft') { profile.selected = it.id; } else { profile.liveryFor[profile.selected] = it.id; }
      save(); this.toast('Equipped'); this.setTab('hangar');
    };
    $('#rv-again', el).onclick = () => this.setTab('supply');
  }

  // ------------------------------------------------------------- COLLECTION
  pane_collection(p) {
    const ownedN = ALL_ITEMS.filter((i) => owns(i.kind, i.id)).length;
    const pct = Math.round((ownedN / ALL_ITEMS.length) * 100);
    const card = (i) => {
      const own = owns(i.kind, i.id), r = RARITY[i.rarity];
      const img = i.kind === 'aircraft' ? art(i.id) : null;
      const l = LIV[i.id];
      return `<div class="col ${own ? '' : 'locked'}" style="--r:${r.color}">
        ${img ? `<img src="${img}">` : `<div class="swatch" style="--a:${l.paint};--b:${l.trim};--c:${l.accent}"></div>`}
        <b>${own || i.rarity !== 'prestige' ? i.name : '? ? ?'}</b><small>${r.name}</small></div>`;
    };
    p.innerHTML = `
      <div class="col-head"><div><div class="eyebrow">COLLECTION</div><h1>${ownedN} of ${ALL_ITEMS.length}</h1></div>
        <div class="ring" style="--p:${pct}"><span>${pct}%</span></div></div>
      <div class="eyebrow mt">AIRFRAMES</div>
      <div class="cols">${ALL_ITEMS.filter((i) => i.kind === 'aircraft').map(card).join('')}</div>
      <div class="eyebrow mt">LIVERIES</div>
      <div class="cols">${ALL_ITEMS.filter((i) => i.kind === 'livery').map(card).join('')}</div>`;
  }

  // ------------------------------------------------------------- CAREER
  pane_career(p) {
    const r = rankFor(profile.rp), s = profile.stats;
    const kd = s.deaths ? (s.kills / s.deaths).toFixed(2) : s.kills.toFixed(2);
    p.innerHTML = `
      <div class="car">
        <div class="emblem" style="--c:${r.color}">${emblem(r.tier)}<b>${r.name}</b><small>${profile.rp} RP</small></div>
        <div class="car-r">
          <div class="eyebrow">RANKED SEASON</div>
          <h1>${r.name}</h1>
          <div class="prog"><i style="width:${r.progress * 100}%;background:${r.color}"></i></div>
          <div class="muted">${r.next ? `${r.next.rp - profile.rp} RP to ${r.next.name}` : 'Top of the ladder.'}</div>
          <div class="stats">
            <div><b>${s.matches}</b><small>Royales</small></div><div><b>${s.wins}</b><small>Victories</small></div>
            <div><b>${s.kills}</b><small>Kills</small></div><div><b>${kd}</b><small>K/D</small></div>
            <div><b>${s.best ? '#' + s.best : '—'}</b><small>Best finish</small></div><div><b>${s.duelWins}/${s.duels}</b><small>Duels won</small></div>
          </div>
          <div class="ladder">${RANKS.filter((_, i) => i % 3 === 2 || i >= 15).map((x) => `<div class="${profile.rp >= x.rp ? 'on' : ''}" style="--c:${TIER_COLOR[x.tier]}"><i></i><span>${x.name.replace(/ I+$/, '')}</span><small>${x.rp}</small></div>`).join('')}</div>
        </div>
      </div>`;
  }

  // ------------------------------------------------------------- RESULTS
  results(result, rewards, game) {
    this.show('results');
    const el = $('#results');
    const br = result.mode === 'br';
    const r = rewards.after.rank, before = rewards.before.rank;
    const rankUp = r.index > before.index;
    const title = br ? (result.placement === 1 ? 'VICTORY' : `#${result.placement}`) : result.won ? 'DUEL WON' : 'DUEL LOST';
    const inNet = !!(game.net && game.net.connected && this.lobby);
    el.innerHTML = `
      <div class="res">
        <div class="eyebrow">${br ? `OF ${result.total} PILOTS` : result.mode === 'practice' ? 'PRACTICE DUEL' : 'DUEL 1V1'} · ${MAP[result.map].name.toUpperCase()}${result.reason ? ' · ' + esc(result.reason).toUpperCase() : ''}</div>
        <h1 class="${result.won ? 'win' : ''}">${title}</h1>
        ${!br ? `<div class="score">${result.kills} <span>–</span> ${result.oppKills}<small>vs ${esc(result.opponent || '')}</small></div>` : ''}
        <div class="res-grid">
          <div><b>${result.kills}</b><small>Kills</small></div>
          <div><b>${result.damage}</b><small>Damage</small></div>
          <div><b class="count" data-to="${rewards.tokens}">0</b><small>Tokens</small></div>
          <div><b>${rewards.rp >= 0 ? '+' : ''}${rewards.rp}</b><small>Rank points</small></div>
        </div>
        <div class="res-rank" style="--c:${r.color}">
          <div class="emblem sm">${emblem(r.tier)}</div>
          <div class="rr"><div class="rr-h"><b>${rankUp ? 'RANK UP · ' : ''}${r.name}</b><small>${rewards.after.rp} RP</small></div>
            <div class="prog"><i id="rr-bar" style="width:${(rankUp ? 0 : before.progress) * 100}%;background:${r.color}"></i></div></div>
        </div>
        ${rewards.levelUps.map((l) => `<div class="lvlup">LEVEL ${l.level} · +${l.bonus} tokens</div>`).join('')}
        <div class="row center">
          ${inNet ? `<button class="btn primary" id="rs-lobby">Back to room</button>` : `<button class="btn primary" id="rs-again">Fly again</button>`}
          <button class="btn" id="rs-hangar">Hangar</button>
        </div>
      </div>`;
    setTimeout(() => { const b = $('#rr-bar'); if (b) b.style.width = `${r.progress * 100}%`; }, 300);
    const c = el.querySelector('.count');
    const to = +c.dataset.to; let t0 = null;
    const step = (ts) => { t0 ??= ts; const k = Math.min(1, (ts - t0) / 1200); c.textContent = '+' + Math.round(to * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
    if (result.won || rankUp) sfx.reveal(rankUp ? 3 : 2);
    const again = $('#rs-again'); if (again) again.onclick = () => { this.app.endGame(); result.mode === 'br' ? this.app.startSolo('br') : this.app.startSolo('practice'); };
    const lob = $('#rs-lobby'); if (lob) lob.onclick = () => { this.app.endGame(); this.menu('play'); this.openLobby(); this.lobby.host ? this.pushLobby() : this.renderLobby(); };
    $('#rs-hangar').onclick = () => { this.app.endGame(); this.closeLobby(); this.menu('hangar'); };
  }

  toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(this.tt); this.tt = setTimeout(() => t.classList.remove('on'), 2200);
  }

  settings() {
    const s = profile.settings, m = $('#settings');
    m.classList.add('on');
    m.querySelector('.st-body').innerHTML = `
      <h2>Settings</h2>
      <label>Mouse sensitivity <input type="range" min="0.3" max="2.5" step="0.05" value="${s.sens}" id="st-sens"></label>
      <label class="chk"><input type="checkbox" id="st-inv" ${s.invertY ? 'checked' : ''}> Invert pitch</label>
      <label class="chk"><input type="checkbox" id="st-snd" ${s.sound ? 'checked' : ''}> Sound</label>
      <label>Graphics <select id="st-q"><option value="high" ${s.quality === 'high' ? 'selected' : ''}>High</option><option value="low" ${s.quality === 'low' ? 'selected' : ''}>Performance</option></select></label>
      <div class="row"><button class="btn primary" id="st-done">Done</button></div>`;
    $('#st-sens').oninput = (e) => { s.sens = +e.target.value; save(); };
    $('#st-inv').onchange = (e) => { s.invertY = e.target.checked; save(); };
    $('#st-snd').onchange = (e) => { s.sound = e.target.checked; setSound(s.sound); save(); };
    $('#st-q').onchange = (e) => { s.quality = e.target.value; save(); this.app.applyQuality(); };
    $('#st-done').onclick = () => m.classList.remove('on');
  }
}

export function emblem(tier) {
  const c = { bronze: 2, silver: 3, gold: 4, platinum: 5, diamond: 6, orbital: 7, apex: 8 }[tier] || 2;
  const chev = Array.from({ length: Math.min(3, c - 1) }, (_, i) => `<path d="M30 ${62 + i * 9} L50 ${72 + i * 9} L70 ${62 + i * 9}" />`).join('');
  return `<svg viewBox="0 0 100 100" class="emb"><defs><linearGradient id="eg-${tier}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--c)" stop-opacity=".9"/><stop offset="1" stop-color="var(--c)" stop-opacity=".25"/></linearGradient></defs>
    <path d="M50 6 L88 22 L88 52 C88 74 70 88 50 96 C30 88 12 74 12 52 L12 22 Z" fill="url(#eg-${tier})" stroke="var(--c)" stroke-width="2"/>
    <path d="M50 20 L58 40 L80 42 L62 54 L68 76 L50 64 L32 76 L38 54 L20 42 L42 40 Z" fill="#fff" opacity=".92"/>${chev ? `<g fill="none" stroke="#fff" stroke-width="4" opacity=".0">${chev}</g>` : ''}</svg>`;
}
