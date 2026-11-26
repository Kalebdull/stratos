// Static game data: aircraft, liveries, upgrades, ranks, maps, supply boxes.

export const RARITY = {
  classic: { name: 'Classic', color: '#d5dbe3', hex: 0xd5dbe3, refund: 60, order: 0 },
  rare: { name: 'Rare', color: '#4da3ff', hex: 0x4da3ff, refund: 150, order: 1 },
  ultra: { name: 'Ultra Rare', color: '#b56cff', hex: 0xb56cff, refund: 400, order: 2 },
  prestige: { name: 'Prestige', color: '#ffc845', hex: 0xffc23a, refund: 1000, order: 3 },
};
export const RARITY_KEYS = ['classic', 'rare', 'ultra', 'prestige'];

// nozzles: [x, y, r] in model space (nose is -Z); flameZ = where the exhaust starts.
// tip: right wingtip [x, y, z]; L = length (m)
export const AIRCRAFT = [
  { id: 'sparrow', name: 'Sparrow', rarity: 'classic', role: 'Light trainer',
    desc: 'Forgiving, nimble and cheap to run. Every ace started in one.',
    speed: 190, agility: 1.0, armor: 100, guns: 1.0, missiles: 2,
    L: 12, nozzles: [[0, 0, 0.42]], flameZ: 7.0, tip: [4.9, -0.05, 1.8] },
  { id: 'kestrel', name: 'Kestrel', rarity: 'classic', role: 'Interceptor',
    desc: 'Swept wings and a hungry engine. Fast in a straight line.',
    speed: 202, agility: 0.95, armor: 108, guns: 1.05, missiles: 2,
    L: 14, nozzles: [[0, 0, 0.46]], flameZ: 8.0, tip: [5.1, -0.25, 3.5] },
  { id: 'viper', name: 'Viper', rarity: 'rare', role: 'Delta striker',
    desc: 'Canard delta with a huge wing. Holds energy through every turn.',
    speed: 214, agility: 1.06, armor: 112, guns: 1.1, missiles: 3,
    L: 15, nozzles: [[0, 0, 0.5]], flameZ: 8.5, tip: [5.0, -0.2, 5.0] },
  { id: 'falcon', name: 'Falcon', rarity: 'rare', role: 'Air superiority',
    desc: 'Blended strakes and a bubble canopy. The dogfighter’s dogfighter.',
    speed: 210, agility: 1.13, armor: 115, guns: 1.1, missiles: 3,
    L: 15.2, nozzles: [[0, 0, 0.5]], flameZ: 8.6, tip: [5.0, -0.12, 3.9] },
  { id: 'wraith', name: 'Wraith', rarity: 'ultra', role: 'Forward-swept',
    desc: 'Forward-swept wings trade stability for absurd pitch authority.',
    speed: 222, agility: 1.22, armor: 120, guns: 1.15, missiles: 4,
    L: 16, nozzles: [[0.52, 0, 0.42], [-0.52, 0, 0.42]], flameZ: 9.0, tip: [5.4, -0.1, 0.8] },
  { id: 'spectre', name: 'Spectre', rarity: 'ultra', role: 'Stealth fighter',
    desc: 'Chined, canted and quiet. Built to land the first shot.',
    speed: 230, agility: 1.08, armor: 135, guns: 1.2, missiles: 4,
    L: 16.4, nozzles: [[0.62, 0, 0.42], [-0.62, 0, 0.42]], flameZ: 9.2, tip: [5.6, 0, 5.1] },
  { id: 'celestia', name: 'Celestia', rarity: 'prestige', role: 'Flying wing',
    desc: 'A blended wing with no tail at all. Lit like a constellation.',
    speed: 236, agility: 1.2, armor: 142, guns: 1.25, missiles: 4,
    L: 11, nozzles: [[0.75, 0.05, 0.4], [-0.75, 0.05, 0.4]], flameZ: 6.5, tip: [7.8, 0, 4.3] },
  { id: 'nova', name: 'Nova', rarity: 'prestige', role: 'Cranked arrow',
    desc: 'Twin engines, cranked delta, glass cockpit. The final word.',
    speed: 246, agility: 1.26, armor: 146, guns: 1.3, missiles: 5,
    L: 17, nozzles: [[0.5, 0, 0.44], [-0.5, 0, 0.44]], flameZ: 9.5, tip: [6.6, -0.15, 5.7] },
];
export const AC = Object.fromEntries(AIRCRAFT.map((a) => [a.id, a]));

export const LIVERIES = [
  { id: 'arctic', name: 'Arctic', rarity: 'classic', paint: '#eef1f5', trim: '#22262d', accent: '#8fe3ff', metal: 0.15, rough: 0.3 },
  { id: 'graphite', name: 'Graphite', rarity: 'classic', paint: '#3b4048', trim: '#121418', accent: '#9fe7ff', metal: 0.5, rough: 0.34 },
  { id: 'dune', name: 'Dune', rarity: 'classic', paint: '#c9b48f', trim: '#4a3f30', accent: '#ffd28a', metal: 0.1, rough: 0.45 },
  { id: 'cobalt', name: 'Cobalt', rarity: 'rare', paint: '#1f5fd6', trim: '#0d1a33', accent: '#7fd0ff', metal: 0.4, rough: 0.22 },
  { id: 'crimson', name: 'Crimson', rarity: 'rare', paint: '#c4192e', trim: '#1b0a0d', accent: '#ff8a7a', metal: 0.35, rough: 0.22 },
  { id: 'jade', name: 'Jade', rarity: 'rare', paint: '#0fa47f', trim: '#0b2420', accent: '#7fffd4', metal: 0.35, rough: 0.24 },
  { id: 'midnight', name: 'Midnight', rarity: 'rare', paint: '#141a2e', trim: '#05070d', accent: '#5b8cff', metal: 0.6, rough: 0.28 },
  { id: 'aurora', name: 'Aurora', rarity: 'ultra', paint: '#1fcfbe', trim: '#16123a', accent: '#d86bff', metal: 0.5, rough: 0.18 },
  { id: 'obsidian', name: 'Obsidian Gold', rarity: 'ultra', paint: '#0c0c0f', trim: '#c9a24a', accent: '#ffcf6b', metal: 0.8, rough: 0.22 },
  { id: 'ion', name: 'Ion Storm', rarity: 'ultra', paint: '#5f37f0', trim: '#120b2e', accent: '#4dfcff', metal: 0.55, rough: 0.2 },
  { id: 'solar', name: 'Solar Flare', rarity: 'prestige', paint: '#ff7a1a', trim: '#2a0e00', accent: '#ffe066', metal: 0.55, rough: 0.16 },
  { id: 'chrome', name: 'Liquid Chrome', rarity: 'prestige', paint: '#f2f5f8', trim: '#0c0d10', accent: '#7df9ff', metal: 1.0, rough: 0.05 },
  { id: 'nebula', name: 'Nebula', rarity: 'prestige', paint: '#33125e', trim: '#ff4fd8', accent: '#4de2ff', metal: 0.7, rough: 0.14 },
];
export const LIV = Object.fromEntries(LIVERIES.map((l) => [l.id, l]));

export const UPGRADES = [
  { id: 'engine', name: 'Engine', desc: 'Top speed, boost reserve', icon: 'M4 12h4l2-5 4 10 2-5h4' },
  { id: 'airframe', name: 'Airframe', desc: 'Armor and structural integrity', icon: 'M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z' },
  { id: 'cannons', name: 'Cannons', desc: 'Round damage and barrel cooling', icon: 'M4 12h12M4 8h9M4 16h9M18 12h2' },
  { id: 'avionics', name: 'Avionics', desc: 'Pitch and roll authority', icon: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zm0 4v4l3 2' },
  { id: 'missiles', name: 'Missiles', desc: 'Lock speed and rack size', icon: 'M5 19l4-4m0 0l8-8 2-2-2 6-8 8m0-4l-4-1 2-2 4 1' },
];
export const UPGRADE_COST = [120, 260, 480, 800, 1300];
export const RARITY_COST_MULT = { classic: 1, rare: 1.25, ultra: 1.55, prestige: 1.9 };
export const MAX_LEVEL = 5;

export function upgradeCost(acId, level) {
  return Math.round(UPGRADE_COST[level] * RARITY_COST_MULT[AC[acId].rarity] / 10) * 10;
}

export function computeStats(acId, up = {}) {
  const a = AC[acId];
  const u = (k) => up[k] || 0;
  return {
    maxSpeed: a.speed * (1 + 0.035 * u('engine')),
    boostCap: 1 + 0.12 * u('engine'),
    hp: Math.round(a.armor * (1 + 0.09 * u('airframe'))),
    gunDmg: 7.4 * a.guns * (1 + 0.06 * u('cannons')),
    cooling: 1 + 0.1 * u('cannons'),
    agility: a.agility * (1 + 0.045 * u('avionics')),
    lockTime: 1.6 / (1 + 0.12 * u('missiles')),
    missiles: a.missiles + (u('missiles') >= 3 ? 1 : 0) + (u('missiles') >= 5 ? 1 : 0),
    flares: 3,
  };
}

// display bars 0..100
export function statBars(acId, up) {
  const s = computeStats(acId, up);
  return {
    Speed: Math.min(100, ((s.maxSpeed - 170) / 120) * 100),
    Armor: Math.min(100, ((s.hp - 80) / 130) * 100),
    Firepower: Math.min(100, ((s.gunDmg - 6.4) / 6) * 100),
    Agility: Math.min(100, ((s.agility - 0.85) / 0.65) * 100),
    Missiles: Math.min(100, (s.missiles / 7) * 100),
  };
}

export const RANKS = [
  { name: 'Bronze III', rp: 0, tier: 'bronze' }, { name: 'Bronze II', rp: 100, tier: 'bronze' }, { name: 'Bronze I', rp: 200, tier: 'bronze' },
  { name: 'Silver III', rp: 350, tier: 'silver' }, { name: 'Silver II', rp: 500, tier: 'silver' }, { name: 'Silver I', rp: 650, tier: 'silver' },
  { name: 'Gold III', rp: 850, tier: 'gold' }, { name: 'Gold II', rp: 1050, tier: 'gold' }, { name: 'Gold I', rp: 1250, tier: 'gold' },
  { name: 'Platinum III', rp: 1500, tier: 'platinum' }, { name: 'Platinum II', rp: 1750, tier: 'platinum' }, { name: 'Platinum I', rp: 2000, tier: 'platinum' },
  { name: 'Diamond III', rp: 2300, tier: 'diamond' }, { name: 'Diamond II', rp: 2600, tier: 'diamond' }, { name: 'Diamond I', rp: 2900, tier: 'diamond' },
  { name: 'Orbital', rp: 3300, tier: 'orbital' }, { name: 'Apex', rp: 4000, tier: 'apex' },
];
export const TIER_COLOR = { bronze: '#d08a55', silver: '#cfd8e3', gold: '#ffcc4d', platinum: '#7ff0e0', diamond: '#7fb8ff', orbital: '#c49bff', apex: '#ff6b8b' };

export function rankFor(rp) {
  let i = 0;
  for (let k = 0; k < RANKS.length; k++) if (rp >= RANKS[k].rp) i = k;
  const cur = RANKS[i], next = RANKS[i + 1];
  return { index: i, ...cur, color: TIER_COLOR[cur.tier], next, progress: next ? (rp - cur.rp) / (next.rp - cur.rp) : 1 };
}

export function xpForLevel(level) { return 400 + level * 160; }

export const MAPS = [
  { id: 'park', name: 'Skyland', sub: 'Abandoned theme park · sunset', tag: 'New', grad: 'linear-gradient(160deg,#ffc8d8 0%,#f6a8bf 30%,#b9a8ff 62%,#5c5a8a 100%)' },
  { id: 'coast', name: 'Coastal Dawn', sub: 'Archipelago · sunrise', tag: 'Ocean', grad: 'linear-gradient(160deg,#ffb27a 0%,#f58a6b 30%,#3b6f9e 70%,#0d2a44 100%)' },
  { id: 'canyon', name: 'Red Mesa', sub: 'Desert canyons · midday', tag: 'Desert', grad: 'linear-gradient(160deg,#8ec5ff 0%,#f2c48b 45%,#c8623a 75%,#5e2a17 100%)' },
  { id: 'polar', name: 'Polar Drift', sub: 'Glacier peaks · low sun', tag: 'Arctic', grad: 'linear-gradient(160deg,#c9e3ff 0%,#8fb5d9 40%,#e9f2fb 70%,#5a7894 100%)' },
  { id: 'aurora', name: 'Aurora Night', sub: 'Northern lights · midnight', tag: 'Night', grad: 'linear-gradient(160deg,#05060f 0%,#123a4a 40%,#1fd49a 62%,#4b1f7a 85%,#05060f 100%)' },
];
export const MAP = Object.fromEntries(MAPS.map((m) => [m.id, m]));

export const BOXES = [
  { id: 'standard', name: 'Standard Supply', cost: 250, odds: { classic: 62, rare: 28, ultra: 8.5, prestige: 1.5 }, pity: 40,
    desc: 'Liveries and airframes from every tier.' },
  { id: 'elite', name: 'Elite Supply', cost: 750, odds: { classic: 22, rare: 46, ultra: 25, prestige: 7 }, pity: 15,
    desc: 'Rare or better is likely. Prestige guaranteed within 15.' },
];

export const ALL_ITEMS = [
  ...AIRCRAFT.map((a) => ({ kind: 'aircraft', id: a.id, name: a.name, rarity: a.rarity })),
  ...LIVERIES.map((l) => ({ kind: 'livery', id: l.id, name: l.name, rarity: l.rarity })),
];

export const BOT_NAMES = ['Maverick', 'Halcyon', 'Ghost', 'Vortex', 'Talon', 'Nyx', 'Cipher', 'Rook', 'Sable', 'Kodiak', 'Echo', 'Jett',
  'Phoenix', 'Raptor', 'Specter', 'Onyx', 'Blaze', 'Hex', 'Zenith', 'Comet', 'Atlas', 'Orion', 'Vega', 'Rigel', 'Lynx', 'Banshee',
  'Wyvern', 'Saber', 'Nomad', 'Flint', 'Rogue', 'Kite', 'Ember', 'Pulse', 'Quasar', 'Drift', 'Static', 'Mako', 'Volt', 'Corsair',
  'Hawk', 'Shrike', 'Tempest', 'Iris', 'Kairo', 'Lumen', 'Axiom', 'Strider', 'Polaris', 'Aero', 'Nova7', 'Skye'];
