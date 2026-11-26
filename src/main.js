import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import './style.css';
import { loadAll, makeTextures } from './assets.js';
import { Hangar } from './hangar.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { UI } from './ui.js';
import { Game } from './game.js';
import { profile, myStats, liveryOf, applyResults } from './profile.js';
import { rankFor } from './data.js';

const $ = (s) => document.querySelector(s);

class App {
  constructor() {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.outputColorSpace = THREE.SRGBColorSpace;
    $('#stage').appendChild(r.domElement);
    this.composer = new EffectComposer(r);
    this.renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.6, 0.82);
    this.composer.addPass(this.renderPass); this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass());
    this.applyQuality();
    addEventListener('resize', () => this.resize());
    this.input = new Input(r.domElement);
    this.state = 'boot';
    this.clock = new THREE.Clock();
  }

  applyQuality() {
    const hi = profile.settings.quality !== 'low';
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, hi ? 1.75 : 1));
    this.bloom.enabled = true;
    this.resize();
  }
  resize() {
    this.renderer.setSize(innerWidth, innerHeight);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(innerWidth, innerHeight);
  }

  async boot() {
    makeTextures();
    await loadAll((k) => { $('#boot-bar').style.width = `${k * 100}%`; });
    this.hangar = new Hangar(this.renderer);
    this.hangar.active = true;
    this.hud = new Hud($('#hud'));
    this.ui = new UI(this);
    this.bindChrome();
    this.state = 'menu';
    this.loop();
    $('#boot').classList.add('done');
    setTimeout(() => $('#boot').remove(), 900);
    if (profile.name && new URLSearchParams(location.search).get('join')) this.ui.menu('play');
    else this.ui.title();
  }

  bindChrome() {
    document.querySelectorAll('.tab').forEach((t) => t.onclick = () => this.ui.setTab(t.dataset.tab));
    $('#top-settings').onclick = () => this.ui.settings();
    $('#p-resume').onclick = () => this.pause(false);
    $('#p-settings').onclick = () => this.ui.settings();
    $('#p-quit').onclick = () => { this.pause(false); if (this.game) this.game.finish('Left the match'); };
    addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.state === 'game' && this.game?.state !== 'over') { this.pause(!this.paused); }
      if (e.code === 'Escape' && this.hangar.droneCam) { this.hangar.toggleDroneCam(false); $('#dronecam-hint').classList.remove('on'); }
    });
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement && this.state === 'game' && this.game?.state !== 'over' && !this.input.isTouch && !this.paused && this.game?.time > 1) this.pause(true);
    });
    // touch buttons
    document.querySelectorAll('#hud .h-touch button').forEach((b) => {
      const k = b.dataset.k;
      const set = (v) => { const t = this.input.touch; if (k === 'fire') t.fire = v; if (k === 'boost') t.boost = v; if (v && k === 'msl') t.msl = true; if (v && k === 'flare') t.flare = true; };
      b.addEventListener('touchstart', (e) => { e.preventDefault(); set(true); }, { passive: false });
      b.addEventListener('touchend', (e) => { e.preventDefault(); set(false); }, { passive: false });
    });
  }

  pause(on) {
    // multiplayer can't truly pause — the overlay just frees the mouse
    this.paused = on && !this.game?.net ? true : on;
    $('#pause').classList.toggle('on', on);
    this.input.enable(!on);
    if (!on) this.input.lock();
  }

  toHangar() {
    this.state = 'menu';
    this.hangar.active = true;
    this.input.enable(false);
    document.body.classList.remove('in-game');
  }

  myHuman(owner) {
    const a = profile.selected;
    return { id: 'h-' + owner, owner, name: profile.name, acId: a, liveryId: liveryOf(a), stats: myStats(), rankName: rankFor(profile.rp).name };
  }

  startSolo(mode) {
    const seed = (Math.random() * 1e9) | 0;
    const me = this.myHuman('local');
    const skill = Math.min(0.85, 0.3 + rankFor(profile.rp).index * 0.035);
    const roster = Game.roster({ mode, humans: [me], botCount: mode === 'br' ? 49 : 1, seed, botSkill: mode === 'practice' ? Math.max(0.55, skill) : skill });
    this.launch({ mode, map: profile.map, seed, roster, meId: me.id, net: null, scoreLimit: 5 });
  }

  hostStart(L) {
    const seed = (Math.random() * 1e9) | 0;
    const humans = L.players.map((p) => ({ id: 'h-' + p.pid, owner: p.pid, name: p.name, acId: p.acId, liveryId: p.liveryId, stats: p.stats, rankName: p.rankName }));
    const mode = L.mode;
    const roster = Game.roster({ mode, humans, botCount: mode === 'br' ? 50 - humans.length : 0, seed, botSkill: 0.5 });
    const msg = { t: 'start', mode, map: L.map, seed, roster, scoreLimit: 5 };
    L.net.send(msg);
    this.startNet(msg, L.net);
  }

  startNet(msg, net) {
    this.ui.closeLobby(false);
    this.launch({ mode: msg.mode, map: msg.map, seed: msg.seed, roster: msg.roster, meId: 'h-' + net.myId, net, scoreLimit: msg.scoreLimit });
  }

  launch(cfg) {
    if (this.game) this.endGame();
    $('#loading').classList.add('on');
    setTimeout(() => {
      this.hangar.active = false;
      this.game = new Game(this, cfg);
      this.state = 'game';
      this.paused = false;
      this.ui.show('hud');
      document.body.classList.add('in-game');
      this.input.enable(true);
      this.input.lock();
      $('#loading').classList.remove('on');
    }, 60);
  }

  onMatchEnd(result, game) {
    const rewards = applyResults(result);
    this.input.enable(false);
    setTimeout(() => this.ui.results(result, rewards, game), 300);
    // the host keeps simulating under the results screen so friends can finish their round
  }

  endGame() {
    if (!this.game) return;
    const g = this.game;
    this.game = null;
    g.dispose();
    this.state = 'menu';
    this.ui.renderTop?.();
    const L = this.ui.lobby;
    if (L) L.net.on('leave', (m) => {
      if (L.host) { L.players = L.players.filter((p) => p.pid !== m.pid); this.ui.pushLobby(); }
      else { this.ui.toast('The host closed the room.'); this.ui.closeLobby(); }
    });
  }

  loop() {
    requestAnimationFrame(() => this.loop());
    const dt = Math.min(this.clock.getDelta(), 0.1);
    let scene, cam;
    if (this.game) {
      if (!this.paused || this.game.net) this.game.update(dt);
      scene = this.game.scene; cam = this.game.camera;
      this.bloom.strength = 0.5; this.bloom.threshold = 0.85;
    } else {
      this.hangar.update(dt);
      scene = this.hangar.scene; cam = this.hangar.camera;
      this.bloom.strength = 0.42; this.bloom.threshold = 0.9;
      this.renderer.toneMappingExposure = 0.95;
    }
    this.renderer.shadowMap.enabled = !this.game;
    this.renderPass.scene = scene; this.renderPass.camera = cam;
    this.composer.render(dt);
  }
}

const app = new App();
window.__app = app;
app.boot().catch((e) => { console.error(e); $('#boot-msg').textContent = 'Failed to load: ' + e.message; });
