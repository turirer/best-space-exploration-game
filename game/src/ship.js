// The survey ship Meridian: resources, cargo, upgrades, travel maths and
// the expedition journal. Pure state and rules — drawing lives in render.js.
import {
  CARGO_PRICES,
  FUEL_PER_UNIT,
  FUEL_PRICE,
  LAND_COST,
  REPAIR_PRICE,
  SCAN_COST,
  SHARD_TOTAL,
  SKIM_GAIN,
  SKIM_RISK,
  UPGRADES,
} from './config.js';
import { clamp, dist } from './random.js';

export function createShip() {
  return {
    fuel: 100,
    fuelCap: 100,
    hull: 100,
    hullCap: 100,
    credits: 120,
    science: 0,
    cargo: { alloy: 0, crystal: 0, data: 0 },
    cargoCap: 40,
    shards: 0,
    upgrades: {},
    at: 'home',
    sol: 1,
    chartedCount: 1,
    landings: 0,
    discoveries: 0,
  };
}

export function cargoUsed(ship) {
  return ship.cargo.alloy + ship.cargo.crystal + ship.cargo.data;
}

export function engineFactor(ship) {
  if (ship.upgrades.engine3) return 0.45;
  if (ship.upgrades.engine) return 0.7;
  return 1;
}

export function jumpRange(ship) {
  if (ship.upgrades.engine3) return 980;
  if (ship.upgrades.engine) return 720;
  return 520;
}

export function travelCost(ship, from, to) {
  return Math.ceil(dist(from.x, from.y, to.x, to.y) * FUEL_PER_UNIT * engineFactor(ship));
}

export function canTravel(ship, from, to) {
  if (from.id === to.id) return { ok: false, why: 'Already here.' };
  const d = dist(from.x, from.y, to.x, to.y);
  if (d > jumpRange(ship)) return { ok: false, why: 'Beyond jump range. Upgrade the drive or hop via nearer stars.' };
  const cost = travelCost(ship, from, to);
  if (cost > ship.fuel) return { ok: false, why: `Jump needs ${cost} fuel; tanks hold ${Math.floor(ship.fuel)}.` };
  return { ok: true, cost };
}

export function addCargo(ship, kind, amount) {
  const room = ship.cargoCap - cargoUsed(ship);
  const taken = Math.max(0, Math.min(amount, room));
  ship.cargo[kind] += taken;
  return taken;
}

export function addLog(game, text, kind = 'info') {
  game.log.push({ sol: game.ship.sol, text, kind });
  if (game.log.length > 220) game.log.shift();
}

export function logDiscovery(game, text) {
  game.ship.discoveries += 1;
  addLog(game, text, 'discovery');
  game.banner = { text, t: 3.4 };
}

export function spendFuel(game, amount, what) {
  game.ship.fuel = clamp(game.ship.fuel - amount, 0, game.ship.fuelCap);
  if (what) addLog(game, `${what} (-${amount} fuel).`);
}

export function damageHull(game, amount, cause) {
  const scaled = game.ship.upgrades.shield ? amount / 2 : amount;
  game.ship.hull = clamp(game.ship.hull - scaled, 0, game.ship.hullCap);
  addLog(game, `${cause} Hull ${game.ship.hull <= 0 ? 'critical' : `at ${Math.ceil(game.ship.hull)}`}.`, 'danger');
  if (game.ship.hull <= 0) game.endReason = 'destroyed';
}

export function strandedCheck(game) {
  const ship = game.ship;
  if (ship.fuel > 0.5 || game.endReason) return false;
  const system = game.galaxy.systems.find((s) => s.id === ship.at);
  if (!system) return false;
  if (system.station) return false;
  if (system.planets.some((p) => p.type === 'gas' && !p.skimmed)) return false;
  game.endReason = 'stranded';
  return true;
}

export function sellCargo(game) {
  const ship = game.ship;
  let earned = 0;
  for (const kind of Object.keys(CARGO_PRICES)) {
    earned += ship.cargo[kind] * CARGO_PRICES[kind];
    ship.cargo[kind] = 0;
  }
  ship.credits += earned;
  if (earned > 0) addLog(game, `Sold the hold for ${earned} credits.`);
  return earned;
}

export function buyFuel(game, units) {
  const ship = game.ship;
  const want = Math.min(units, ship.fuelCap - ship.fuel, Math.floor(ship.credits / FUEL_PRICE));
  if (want <= 0) return 0;
  ship.fuel += want;
  ship.credits -= want * FUEL_PRICE;
  addLog(game, `Took on ${want} fuel for ${want * FUEL_PRICE} credits.`);
  return want;
}

export function repairHull(game, points) {
  const ship = game.ship;
  const want = Math.min(points, ship.hullCap - ship.hull, Math.floor(ship.credits / REPAIR_PRICE));
  if (want <= 0) return 0;
  ship.hull += want;
  ship.credits -= want * REPAIR_PRICE;
  addLog(game, `Yard crews patched ${want} hull for ${want * REPAIR_PRICE} credits.`);
  return want;
}

export function buyUpgrade(game, upgrade) {
  const ship = game.ship;
  if (ship.upgrades[upgrade.id] || ship.credits < upgrade.cost) return false;
  ship.credits -= upgrade.cost;
  ship.upgrades[upgrade.id] = true;
  if (upgrade.id === 'hold') ship.cargoCap = 90;
  if (upgrade.id === 'tank') {
    ship.fuelCap = 150;
    ship.fuel = Math.min(ship.fuelCap, ship.fuel + 50);
  }
  addLog(game, `Fitted: ${upgrade.name}.`, 'discovery');
  return true;
}

export function scanPlanet(game, planet) {
  if (planet.scanned) return 'already';
  if (game.ship.fuel < SCAN_COST) return 'nofuel';
  spendFuel(game, SCAN_COST, null);
  planet.scanned = true;
  game.ship.science += 2;
  const sites = planet.sites.filter((s) => !s.done);
  const kinds = [...new Set(sites.map((s) => s.label))].join(', ');
  if (planet.type === 'gas') {
    addLog(game, `Scan of ${planet.name}: ${planet.typeLabel}. Skim the upper atmosphere for fuel.`);
  } else if (planet.shard && !sites.some((s) => s.kind === 'shard' && s.done)) {
    logDiscovery(game, `Scan of ${planet.name}: ${planet.typeLabel}, ${planet.hazardLabel}. A vault signature — a Beacon Shard may sleep here. Sites: ${kinds || 'none'}.`);
  } else {
    addLog(game, `Scan of ${planet.name}: ${planet.typeLabel}, ${planet.hazardLabel}. Sites: ${kinds || 'none'}.`);
  }
  return 'ok';
}

export function skimGasGiant(game, planet, rng) {
  if (planet.skimmed) return 'done';
  planet.skimmed = true;
  const gained = Math.min(SKIM_GAIN, game.ship.fuelCap - game.ship.fuel);
  game.ship.fuel += gained;
  game.ship.sol += 1;
  if (rng() < SKIM_RISK) {
    damageHull(game, 9, `Shear winds tore at the Meridian during the skim of ${planet.name}.`);
    addLog(game, `Skimmed ${planet.name} for ${Math.floor(gained)} fuel, but the atmosphere bit back.`);
  } else {
    addLog(game, `Skimmed ${planet.name} cleanly: +${Math.floor(gained)} fuel.`);
  }
  return 'ok';
}

export function landOnPlanet(game, planet) {
  if (game.ship.fuel < LAND_COST) return 'nofuel';
  spendFuel(game, LAND_COST, null);
  planet.landed = true;
  game.ship.landings += 1;
  game.ship.sol += 1;
  addLog(game, `Touchdown on ${planet.name} (${planet.typeLabel}). Rover away.`);
  return 'ok';
}

export function collectSite(game, planet, site) {
  site.done = true;
  const ship = game.ship;
  if (site.kind === 'shard') {
    ship.shards += 1;
    ship.science += 25;
    logDiscovery(game, `BEACON SHARD ${ship.shards} OF ${SHARD_TOTAL} recovered on ${planet.name}. The vault sang as it opened.`);
    return { shard: true };
  }
  const cargoKind = { crystal: 'crystal', ruin: 'data', wreck: 'alloy', anomaly: 'data', vent: 'alloy' }[site.kind];
  const taken = addCargo(ship, cargoKind, site.amount);
  ship.science += site.kind === 'ruin' || site.kind === 'anomaly' ? 6 : 2;
  const lost = site.amount - taken;
  logDiscovery(
    game,
    `${site.label} on ${planet.name}: +${taken} ${cargoKind}${lost > 0 ? ` (${lost} left — hold full)` : ''}.`,
  );
  return { taken };
}

export function winCheck(game) {
  return game.ship.shards >= SHARD_TOTAL && game.ship.at === game.galaxy.homeId;
}

export { UPGRADES };
