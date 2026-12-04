// Sector generation: star systems, their planets, surface sites and the
// five hidden Beacon Shards. Everything derives from the run seed, so the
// same seed always charts the same sector.
import {
  PLANET_SUFFIXES,
  PLANET_TYPES,
  SECTOR_H,
  SECTOR_W,
  SHARD_TOTAL,
  SITE_TYPES,
  STAR_COLORS,
  SYSTEM_COUNT,
  SYSTEM_NAMES,
} from './config.js';
import { dist, intRange, pick, range, rngFor, shuffle } from './random.js';

const LANDABLE = ['terran', 'desert', 'ice', 'volcanic', 'ocean', 'barren'];
const SITE_KINDS = ['crystal', 'ruin', 'wreck', 'anomaly', 'vent'];

function makePlanet(rng, systemName, index, system) {
  const isGas = rng() < 0.18;
  const type = isGas ? 'gas' : pick(rng, LANDABLE);
  const info = PLANET_TYPES[type];
  const hazard = isGas ? 0 : intRange(rng, 0, 3);
  const siteCount = isGas ? 0 : intRange(rng, 2, 5);
  const sites = [];
  for (let i = 0; i < siteCount; i += 1) {
    const kind = pick(rng, SITE_KINDS);
    sites.push({
      kind,
      label: SITE_TYPES[kind].label,
      amount: intRange(rng, 2, 6) + (kind === 'crystal' ? 2 : 0),
      done: false,
    });
  }
  return {
    id: `${system.id}-p${index}`,
    name: `${systemName} ${pick(rng, PLANET_SUFFIXES)}`,
    type,
    typeLabel: info.label,
    hue: pick(rng, info.hues),
    radius: isGas ? range(rng, 30, 44) : range(rng, 15, 26),
    orbit: 90 + index * 78 + range(rng, 0, 26),
    angle: range(rng, 0, Math.PI * 2),
    hazard,
    hazardLabel: info.hazard,
    sites,
    scanned: false,
    landed: false,
    shard: false,
    skimmed: false,
    seedKey: `${system.id}-p${index}`,
  };
}

export function generateGalaxy(seed) {
  const rng = rngFor(seed, 'galaxy');
  const names = shuffle(rng, SYSTEM_NAMES);
  const systems = [];

  // Home Port sits near the western edge; the shards hide far from it.
  const home = { x: 190, y: SECTOR_H / 2 };
  const placed = [{ x: home.x, y: home.y }];

  for (let i = 0; i < SYSTEM_COUNT; i += 1) {
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 80; tries += 1) {
      x = range(rng, 90, SECTOR_W - 90);
      y = range(rng, 80, SECTOR_H - 80);
      if (placed.every((p) => dist(p.x, p.y, x, y) > 150)) break;
    }
    placed.push({ x, y });
    const system = {
      id: `sys${i}`,
      name: names[i % names.length],
      x,
      y,
      starColor: pick(rng, STAR_COLORS),
      starSize: range(rng, 5, 9),
      station: false,
      visited: false,
      charted: false,
      planets: [],
    };
    const planetCount = intRange(rng, 2, 4);
    for (let p = 0; p < planetCount; p += 1) system.planets.push(makePlanet(rng, system.name, p, system));
    systems.push(system);
  }

  const homeSystem = {
    id: 'home',
    name: 'Home Port',
    x: home.x,
    y: home.y,
    starColor: '#ffe9b8',
    starSize: 8,
    station: true,
    visited: true,
    charted: true,
    planets: [],
  };
  homeSystem.planets.push(makePlanet(rng, 'Home Port', 0, homeSystem));
  homeSystem.planets[0].type = 'terran';
  homeSystem.planets[0].typeLabel = PLANET_TYPES.terran.label;
  homeSystem.planets[0].hue = 120;
  systems.unshift(homeSystem);

  // Two more stations, spread through the sector so long routes stay viable.
  const byDistance = [...systems].sort((a, b) => dist(a.x, a.y, home.x, home.y) - dist(b.x, b.y, home.x, home.y));
  const midStation = byDistance[Math.floor(byDistance.length / 2)];
  const farStation = byDistance[byDistance.length - 2];
  midStation.station = true;
  farStation.station = true;
  midStation.stationName = `${midStation.name} Anchorage`;
  farStation.stationName = `${farStation.name} Anchorage`;
  homeSystem.stationName = 'Home Port Dock';

  // Hide the shards on landable planets in the five most distant systems,
  // each as an extra vault site. Scans hint at them; only landing proves it.
  const farthest = byDistance.filter((s) => s.id !== 'home').slice(-8);
  const shardSystems = shuffle(rng, farthest).slice(0, SHARD_TOTAL);
  for (const system of shardSystems) {
    const candidates = system.planets.filter((p) => p.type !== 'gas');
    if (candidates.length === 0) continue;
    const planet = pick(rng, candidates);
    planet.shard = true;
    planet.sites.push({ kind: 'shard', label: SITE_TYPES.shard.label, amount: 1, done: false });
  }

  // Every system starts charted only within sensor reach of Home Port.
  for (const system of systems) {
    if (dist(system.x, system.y, home.x, home.y) < 430) system.charted = true;
  }

  return { systems, homeId: 'home' };
}

export function systemById(galaxy, id) {
  return galaxy.systems.find((s) => s.id === id) || galaxy.systems[0];
}
