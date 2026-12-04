// VOIDCART tuning constants: sector size, ship economics, planet types,
// surface hazards and the prices the stations charge. One place to balance
// the whole expedition.

export const VIEW_W = 1280;
export const VIEW_H = 720;

export const SECTOR_W = 1560;
export const SECTOR_H = 920;
export const SYSTEM_COUNT = 27;
export const SHARD_TOTAL = 5;

// Ship economics. Fuel is the route decision: every jump, landing and scan
// spends it, stations sell it, gas giants can be skimmed for it at a risk.
export const FUEL_PER_UNIT = 0.055; // fuel per sector unit travelled
export const LAND_COST = 4;
export const SCAN_COST = 1;
export const FUEL_PRICE = 1; // credits per unit at a station
export const REPAIR_PRICE = 2; // credits per hull point
export const SKIM_GAIN = 26; // fuel scooped from a gas giant
export const SKIM_RISK = 0.3; // chance a skim scorches the hull

export const CARGO_PRICES = { alloy: 6, crystal: 11, data: 9 };
export const CARGO_LABELS = { alloy: 'Alloys', crystal: 'Crystals', data: 'Data cores' };

export const UPGRADES = [
  { id: 'engine', name: 'Ion Drive Mk II', cost: 220, desc: 'Jumps burn 30% less fuel, range +40%.' },
  { id: 'engine3', name: 'Ion Drive Mk III', cost: 420, desc: 'Jumps burn 55% less fuel, range +90%.' },
  { id: 'hold', name: 'Cargo Hold II', cost: 140, desc: 'Cargo capacity 40 to 90.' },
  { id: 'scanner', name: 'Deep Scanner', cost: 180, desc: 'Orbital scans reveal every surface site.' },
  { id: 'shield', name: 'Ablative Shielding', cost: 200, desc: 'Hazards and bad skims hurt half as much.' },
  { id: 'tank', name: 'Reserve Tank', cost: 160, desc: 'Fuel capacity 100 to 150.' },
];

export const PLANET_TYPES = {
  terran: { label: 'Terran', hues: [95, 130, 160], ground: ['#2e5d3a', '#3f7a4b', '#27502f'], hazard: 'storms' },
  desert: { label: 'Desert', hues: [32, 40, 48], ground: ['#8a6a3b', '#a07d47', '#75582f'], hazard: 'dust storms' },
  ice: { label: 'Ice world', hues: [195, 205, 215], ground: ['#7fa8c4', '#9dc2dc', '#6b93b0'], hazard: 'crevasse fields' },
  volcanic: { label: 'Volcanic', hues: [8, 16, 24], ground: ['#4a2c26', '#5d362c', '#3a211c'], hazard: 'lava vents' },
  ocean: { label: 'Ocean', hues: [200, 215, 225], ground: ['#2a6b7a', '#35808f', '#20565f'], hazard: 'tidal surges' },
  barren: { label: 'Barren', hues: [28, 36, 44], ground: ['#5c5648', '#6e6757', '#4c463c'], hazard: 'radiation' },
  gas: { label: 'Gas giant', hues: [24, 36, 280], ground: [], hazard: 'upper-atmosphere shear' },
};

export const SITE_TYPES = {
  crystal: { label: 'Crystal field', verb: 'Mine crystals', cargo: 'crystal' },
  ruin: { label: 'Ancient ruin', verb: 'Excavate ruin', cargo: 'data' },
  wreck: { label: 'Wrecked probe', verb: 'Salvage wreck', cargo: 'alloy' },
  anomaly: { label: 'Signal anomaly', verb: 'Decode anomaly', cargo: 'data' },
  vent: { label: 'Mineral vent', verb: 'Tap vent', cargo: 'alloy' },
  shard: { label: 'Beacon Shard vault', verb: 'Recover the Shard', cargo: null },
};

export const STAR_COLORS = ['#ffd9a0', '#fff3d6', '#cfe4ff', '#ffb28a', '#e8f4ff', '#ffe9b8'];

export const SYSTEM_NAMES = [
  'Kestrel', 'Varn', 'Ondine', 'Talos', 'Mira', 'Hallow', 'Sable', 'Orin',
  'Cygnus Reach', 'Beryl', 'Thren', 'Ivo', 'Lumen', 'Castor', 'Nyx', 'Pell',
  'Ardent', 'Sorrel', 'Tav', 'Umbra', 'Vesper', 'Wren', 'Xal', 'Yarrow',
  'Zephyr', 'Ithaca', 'Rook',
];

export const PLANET_SUFFIXES = ['Prime', 'Minor', 'Major', 'IV', 'VII', 'Reach', 'Deep', 'Fall', 'Rest', 'Gate'];

export const DISCOVERY_LINES = [
  'Charted a new system and named its star for the atlas.',
  'The scanner sings here. Something old is buried below.',
  'A quiet world. The log will remember it kindly.',
  'Readings spike, then settle. Noted for the return leg.',
  'No beacon, no voices. Only weather and stone.',
  'The Meridian hums a little louder in this light.',
];
