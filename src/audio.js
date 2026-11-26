// Lightweight procedural audio (WebAudio). Muted via profile.settings.sound.
import { profile } from './profile.js';

let ctx = null, master = null, noiseBuf = null;
let engine = null;

export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = profile.settings.sound ? 0.5 : 0; master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { ctx = null; }
}
export function setSound(on) { if (master) master.gain.value = on ? 0.5 : 0; }

function noise(dur, { f = 1000, q = 1, type = 'bandpass', gain = 0.3, attack = 0.002, decay = dur } = {}) {
  if (!ctx || !profile.settings.sound) return;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
  const bf = ctx.createBiquadFilter(); bf.type = type; bf.frequency.value = f; bf.Q.value = q;
  const g = ctx.createGain(); const t = ctx.currentTime;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  s.connect(bf).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
function tone(freq, dur, { type = 'sine', gain = 0.15, slide = 0, at = 0 } = {}) {
  if (!ctx || !profile.settings.sound) return;
  const o = ctx.createOscillator(); o.type = type; const t = ctx.currentTime + at;
  o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
}

let lastGun = 0;
export const sfx = {
  gun(vol = 1) { if (!ctx) return; const t = ctx.currentTime; if (t - lastGun < 0.06) return; lastGun = t; noise(0.09, { f: 1600, q: 0.7, gain: 0.22 * vol, decay: 0.08 }); noise(0.07, { f: 220, q: 1, type: 'lowpass', gain: 0.25 * vol }); },
  boom(vol = 1) { noise(1.6, { f: 380, type: 'lowpass', q: 0.5, gain: 0.7 * vol, decay: 1.5 }); noise(0.4, { f: 1400, q: 0.5, gain: 0.25 * vol }); },
  hit() { noise(0.06, { f: 3200, q: 2, gain: 0.18 }); tone(1800, 0.05, { type: 'square', gain: 0.04 }); },
  hurt() { noise(0.12, { f: 600, q: 1.5, gain: 0.35 }); },
  lockBeep() { tone(980, 0.06, { type: 'square', gain: 0.05 }); },
  locked() { tone(1480, 0.12, { type: 'square', gain: 0.06 }); },
  missile() { noise(1.0, { f: 900, q: 0.4, gain: 0.35, attack: 0.02, decay: 0.9 }); },
  warn() { tone(720, 0.1, { type: 'sawtooth', gain: 0.06 }); tone(560, 0.1, { type: 'sawtooth', gain: 0.06, at: 0.12 }); },
  flare() { noise(0.3, { f: 2500, q: 0.6, gain: 0.15 }); },
  click() { tone(1200, 0.04, { gain: 0.05 }); },
  hover() { tone(2200, 0.02, { gain: 0.015 }); },
  upgrade() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, { gain: 0.07, at: i * 0.07 })); },
  kill() { tone(880, 0.12, { gain: 0.08 }); tone(1320, 0.25, { gain: 0.08, at: 0.1 }); },
  reveal(order) {
    const base = [392, 440, 523, 659][order];
    [1, 1.25, 1.5, 2].forEach((m, i) => tone(base * m, 0.6, { gain: 0.07, at: i * 0.09, type: 'triangle' }));
    noise(0.8, { f: 5000, q: 0.3, gain: 0.08, decay: 0.8 });
  },
  rumble(k) { noise(0.15, { f: 120 + k * 200, type: 'lowpass', gain: 0.1 + k * 0.2 }); },
};

export function engineSound(on, throttle = 0.7, boost = false) {
  if (!ctx) return;
  if (on && !engine && profile.settings.sound) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 70;
    const of = ctx.createBiquadFilter(); of.type = 'lowpass'; of.frequency.value = 300;
    const g = ctx.createGain(); g.gain.value = 0;
    s.connect(f).connect(g); o.connect(of).connect(g); g.connect(master); s.start(); o.start();
    engine = { s, f, o, g };
  }
  if (!on && engine) { const e = engine; engine = null; e.g.gain.setTargetAtTime(0, ctx.currentTime, 0.2); setTimeout(() => { e.s.stop(); e.o.stop(); }, 800); return; }
  if (engine) {
    const t = ctx.currentTime;
    engine.f.frequency.setTargetAtTime(380 + throttle * 500 + (boost ? 900 : 0), t, 0.1);
    engine.o.frequency.setTargetAtTime(55 + throttle * 30 + (boost ? 30 : 0), t, 0.1);
    engine.g.gain.setTargetAtTime(0.12 + throttle * 0.06 + (boost ? 0.08 : 0), t, 0.1);
  }
}
