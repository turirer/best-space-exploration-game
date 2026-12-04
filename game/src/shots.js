// Screenshot staging behind ?shot=surface|map|station|journal. Each scene
// plays the real game forward from a fresh expedition — travelling, scanning,
// landing, working sites — so the frame is what a real run looks like, and
// the same seed always gives the same frame.
import { addLog, damageHull } from './ship.js';
import { dist } from './random.js';

function nearestUnvisited(game, fromId) {
  const from = game.galaxy.systems.find((s) => s.id === fromId);
  let best = null;
  let bestD = Infinity;
  for (const system of game.galaxy.systems) {
    if (system.id === fromId || system.visited) continue;
    const d = dist(from.x, from.y, system.x, system.y);
    if (d < bestD) {
      best = system;
      bestD = d;
    }
  }
  return best;
}

function travelTo(game, target) {
  const from = game.galaxy.systems.find((s) => s.id === game.ship.at);
  const cost = Math.ceil(dist(from.x, from.y, target.x, target.y) * 0.055);
  game.ship.fuel = Math.max(12, game.ship.fuel - cost);
  game.ship.at = target.id;
  game.currentSystem = target;
  game.ship.sol += 1;
  target.visited = true;
  target.charted = true;
  for (const system of game.galaxy.systems) {
    if (!system.charted && dist(system.x, system.y, target.x, target.y) < 430) system.charted = true;
  }
  game.ship.chartedCount = game.galaxy.systems.filter((s) => s.charted).length;
  game.mapCam.x = target.x;
  game.mapCam.y = target.y;
  addLog(game, `Arrived at ${target.name}. ${target.planets.length} planets on the scope.`);
}

function richPlanet(game) {
  // The most site-rich landable planet within two hops, for the surface shot.
  let best = null;
  let bestScore = -1;
  for (const system of game.galaxy.systems) {
    for (const planet of system.planets) {
      if (planet.type === 'gas') continue;
      const score = planet.sites.length * 10 + (planet.shard ? 25 : 0) - planet.hazard;
      if (score > bestScore) {
        best = { system, planet };
        bestScore = score;
      }
    }
  }
  return best;
}

function seedExpedition(game, helpers) {
  // A few hops of history so every panel has something true to show.
  game.screen = 'map';
  const hop1 = nearestUnvisited(game, 'home');
  travelTo(game, hop1);
  const hop2 = nearestUnvisited(game, hop1.id);
  travelTo(game, hop2);
  game.ship.credits = 386;
  game.ship.science = 34;
  game.ship.cargo = { alloy: 9, crystal: 7, data: 5 };
  game.ship.fuel = 68;
  game.ship.hull = 84;
  game.ship.upgrades.engine = true;
  game.ship.discoveries = 6;
  addLog(game, 'Sold survey data at the anchorage. The atlas grows.', 'discovery');
}

export function stageShot(name, game, helpers) {
  seedExpedition(game, helpers);

  if (name === 'surface') {
    const { system, planet } = richPlanet(game);
    travelTo(game, system);
    helpers.scanPlanet(game, planet);
    game.selectedPlanet = planet;
    game.currentSystem = system;
    game.surface = helpers.generateSurface(planet, game.seed);
    game.rover = helpers.createRover(game.surface);
    // Work two sites, then park beside a third so the prompt shows.
    const spots = game.surface.spots;
    if (spots[0]) helpers.collectSite(game, planet, spots[0].site);
    if (spots[1]) helpers.collectSite(game, planet, spots[1].site);
    const focus = spots.find((s) => !s.site.done) || spots[0];
    if (focus) {
      game.rover.x = focus.wx - 44;
      game.rover.y = focus.wy + 30;
      game.rover.angle = -0.5;
      game.rover.battery = 71;
      game.nearSpot = focus;
      // A short trail of tracks behind the rover.
      for (let i = 1; i <= 7; i += 1) {
        game.rover.tracks.push({ x: game.rover.x - i * 16, y: game.rover.y + i * 9, a: -0.5, life: 6 - i * 0.4 });
      }
    }
    game.ship.fuel = 64;
    game.ship.landings = 3;
    game.screen = 'surface';
    return;
  }

  if (name === 'map') {
    // Mid-expedition: several systems charted, a course plotted onward.
    const next = nearestUnvisited(game, game.ship.at);
    game.selectedSystem = next;
    game.mapCam.zoom = 0.62;
    game.screen = 'map';
    return;
  }

  if (name === 'station') {
    const station = game.galaxy.systems.find((s) => s.station && s.id !== 'home') || game.galaxy.systems[0];
    travelTo(game, station);
    game.ship.cargo = { alloy: 14, crystal: 11, data: 8 };
    game.ship.credits = 512;
    game.ship.fuel = 41;
    game.ship.hull = 63;
    game.currentSystem = station;
    game.screen = 'station';
    return;
  }

  if (name === 'journal') {
    const { system, planet } = richPlanet(game);
    travelTo(game, system);
    helpers.scanPlanet(game, planet);
    game.ship.shards = 2;
    addLog(game, 'BEACON SHARD 1 OF 5 recovered. The vault sang as it opened.', 'discovery');
    addLog(game, 'BEACON SHARD 2 OF 5 recovered under a green sky.', 'discovery');
    damageHull(game, 6, 'A dust storm sandblasted the lander.');
    game.ship.fuel = 58;
    game.ship.landings = 4;
    game.ship.discoveries = 11;
    game.journalFrom = 'map';
    game.journalScroll = Math.max(0, game.log.length - 13);
    game.screen = 'journal';
    return;
  }

  // Default: the star map.
  game.selectedSystem = nearestUnvisited(game, game.ship.at);
  game.screen = 'map';
}
