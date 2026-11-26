// Player profile: persistence, economy, boxes, rewards.
import { AC, LIV, BOXES, RARITY, RARITY_KEYS, ALL_ITEMS, computeStats, upgradeCost, MAX_LEVEL, rankFor, xpForLevel } from './data.js';

const KEY = 'stratos.profile.v1';

function fresh() {
  return {
    name: '',
    tokens: 600,
    xp: 0, level: 1, rp: 0,
    owned: { aircraft: ['sparrow'], liveries: ['arctic', 'graphite'] },
    selected: 'sparrow',
    liveryFor: { sparrow: 'arctic' },
    upgrades: {},
    stats: { matches: 0, wins: 0, kills: 0, deaths: 0, best: 0, duels: 0, duelWins: 0, boxes: 0 },
    pity: { standard: 0, elite: 0 },
    lastDaily: 0,
    settings: { sens: 1, sound: true, invertY: false, quality: 'high' },
    map: 'coast',
  };
}

export const profile = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      const f = fresh();
      return { ...f, ...p, owned: { ...f.owned, ...p.owned }, stats: { ...f.stats, ...p.stats }, pity: { ...f.pity, ...p.pity }, settings: { ...f.settings, ...p.settings } };
    }
  } catch (e) { /* private mode */ }
  return fresh();
}

const listeners = new Set();
export function onProfile(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch (e) { /* ignore */ }
  listeners.forEach((f) => f(profile));
}

export const ups = (acId) => (profile.upgrades[acId] ||= { engine: 0, airframe: 0, cannons: 0, avionics: 0, missiles: 0 });
export const liveryOf = (acId) => profile.liveryFor[acId] || 'arctic';
export const myStats = () => computeStats(profile.selected, ups(profile.selected));
export const owns = (kind, id) => (kind === 'aircraft' ? profile.owned.aircraft : profile.owned.liveries).includes(id);

export function buyUpgrade(acId, part) {
  const u = ups(acId);
  if (u[part] >= MAX_LEVEL) return { ok: false, why: 'Max level' };
  const cost = upgradeCost(acId, u[part]);
  if (profile.tokens < cost) return { ok: false, why: 'Not enough tokens' };
  profile.tokens -= cost;
  u[part]++;
  save();
  return { ok: true, level: u[part], cost };
}

export function dailyReady() { return Date.now() - profile.lastDaily > 20 * 3600 * 1000; }

export function openBox(boxId, free = false) {
  const box = BOXES.find((b) => b.id === boxId);
  if (!free && profile.tokens < box.cost) return null;
  if (!free) profile.tokens -= box.cost; else profile.lastDaily = Date.now();
  profile.pity[boxId] = (profile.pity[boxId] || 0) + 1;
  let rarity;
  if (profile.pity[boxId] >= box.pity) rarity = 'prestige';
  else {
    let r = Math.random() * 100;
    rarity = 'classic';
    for (const k of RARITY_KEYS) { if (r < box.odds[k]) { rarity = k; break; } r -= box.odds[k]; }
  }
  if (rarity === 'prestige') profile.pity[boxId] = 0;
  // prefer things the player does not own yet (70% of the time)
  const pool = ALL_ITEMS.filter((i) => i.rarity === rarity);
  const unowned = pool.filter((i) => !owns(i.kind, i.id));
  const pickFrom = unowned.length && Math.random() < 0.7 ? unowned : pool;
  const item = pickFrom[Math.floor(Math.random() * pickFrom.length)];
  const dup = owns(item.kind, item.id);
  let refund = 0;
  if (dup) { refund = RARITY[rarity].refund; profile.tokens += refund; }
  else if (item.kind === 'aircraft') profile.owned.aircraft.push(item.id);
  else profile.owned.liveries.push(item.id);
  profile.stats.boxes++;
  save();
  return { item, rarity, dup, refund };
}

// match results -> rewards. r = {mode, placement, total, kills, damage, won, duelScore}
export function applyResults(r) {
  const before = { rp: profile.rp, level: profile.level, xp: profile.xp, tokens: profile.tokens, rank: rankFor(profile.rp) };
  let tokens = 0, rp = 0, xp = 0;
  if (r.mode === 'br') {
    const p = r.placement;
    tokens = 20 + r.kills * 30 + Math.round(r.damage / 8) + (p === 1 ? 400 : p <= 3 ? 200 : p <= 10 ? 100 : p <= 25 ? 40 : 0);
    rp = (p === 1 ? 60 : p <= 3 ? 40 : p <= 10 ? 22 : p <= 25 ? 6 : -10) + r.kills * 7;
    xp = 120 + r.kills * 60 + Math.max(0, 50 - p) * 8;
    profile.stats.matches++;
    if (p === 1) profile.stats.wins++;
    profile.stats.best = profile.stats.best ? Math.min(profile.stats.best, p) : p;
  } else {
    tokens = (r.won ? 260 : 90) + r.kills * 25;
    rp = r.mode === 'duel' ? (r.won ? 32 : -14) : (r.won ? 8 : 0);
    xp = (r.won ? 300 : 140) + r.kills * 40;
    profile.stats.duels++;
    if (r.won) profile.stats.duelWins++;
  }
  profile.stats.kills += r.kills;
  profile.stats.deaths += r.deaths || 0;
  profile.tokens += tokens;
  profile.rp = Math.max(0, profile.rp + rp);
  profile.xp += xp;
  const levelUps = [];
  while (profile.xp >= xpForLevel(profile.level)) {
    profile.xp -= xpForLevel(profile.level);
    profile.level++;
    const bonus = 150 + profile.level * 10;
    profile.tokens += bonus;
    levelUps.push({ level: profile.level, bonus });
  }
  save();
  return { tokens, rp, xp, levelUps, before, after: { rp: profile.rp, rank: rankFor(profile.rp), level: profile.level, xp: profile.xp } };
}

export function resetProfile() { Object.assign(profile, fresh()); save(); }
export { AC, LIV };
