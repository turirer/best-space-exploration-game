// VOIDCART boot and main loop: screens (title, star map, system, surface,
// station, journal, pause, end), travel animation, button and hotspot
// handling, and the ?shot= staging used for screenshots.
//
// ?seed=N fixes the sector. ?shot=surface|map|station|journal stages that
// scene deterministically and sets window.__shotReady when painted.
import { createAudio } from './audio.js';
import { generateGalaxy, systemById } from './galaxy.js';
import { createInput } from './input.js';
import { createRenderer } from './render.js';
import {
  addLog,
  buyFuel,
  buyUpgrade,
  canTravel,
  collectSite,
  createShip,
  damageHull,
  landOnPlanet,
  logDiscovery,
  repairHull,
  scanPlanet,
  sellCargo,
  skimGasGiant,
  strandedCheck,
  travelCost,
  winCheck,
} from './ship.js';
import { createRover, generateSurface, nearLander, nearestSpot, stepRover, workTimeFor } from './surface.js';
import { DISCOVERY_LINES, LAND_COST, SCAN_COST, UPGRADES } from './config.js';
import { clamp, dist, lerp, pick, rngFor } from './random.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const audio = createAudio();
const input = createInput(canvas, renderer.view);

export function createGame(gameSeed) {
  const galaxy = generateGalaxy(gameSeed);
  const game = {
    seed: gameSeed,
    galaxy,
    ship: createShip(),
    log: [],
    screen: 'title',
    paused: false,
    time: 0,
    mouse: input.mouse,
    buttons: [],
    hotspots: [],
    audio,
    selectedSystem: null,
    selectedPlanet: null,
    currentSystem: systemById(galaxy, 'home'),
    mapCam: { x: 190, y: 460, zoom: 0.62 },
    shipAngle: 0,
    travel: null,
    scanFx: 0,
    surface: null,
    rover: null,
    surfaceCam: { x: 0, y: 0 },
    nearSpot: null,
    nearLander: false,
    hazardWarn: false,
    hazardTimer: 0,
    banner: null,
    message: '',
    messageT: 0,
    endReason: null,
    journalScroll: 0,
    journalFrom: 'map',
    rng: rngFor(gameSeed, 'events'),
  };
  addLog(game, 'The Meridian leaves Home Port with empty charts and a full tank. Find the five Beacon Shards.');
  return game;
}

const game = createGame(seed);

function announce(text) {
  status.textContent = text;
}

function say(text) {
  game.message = text;
  game.messageT = 3.2;
}

function currentSystem() {
  return systemById(game.galaxy, game.ship.at);
}

function startTravel(target) {
  const from = currentSystem();
  const check = canTravel(game.ship, from, target);
  if (!check.ok) {
    say(check.why);
    audio.denied();
    return;
  }
  game.ship.fuel -= check.cost;
  game.travel = {
    from,
    to: target,
    t: 0,
    dur: 1.4,
    pos: { x: from.x, y: from.y },
    angle: Math.atan2(target.y - from.y, target.x - from.x),
  };
  game.shipAngle = game.travel.angle;
  audio.jump();
  addLog(game, `Jump plotted: ${from.name} to ${target.name} (${check.cost} fuel).`);
}

function finishTravel() {
  const target = game.travel.to;
  game.travel = null;
  game.ship.at = target.id;
  game.ship.sol += 1;
  game.currentSystem = target;
  game.mapCam.x = target.x;
  game.mapCam.y = target.y;
  const wasCharted = target.charted;
  target.visited = true;
  target.charted = true;
  game.ship.chartedCount = game.galaxy.systems.filter((s) => s.charted).length;
  // Chart neighbours within sensor reach.
  for (const system of game.galaxy.systems) {
    if (!system.charted && dist(system.x, system.y, target.x, target.y) < 430) system.charted = true;
  }
  game.ship.chartedCount = game.galaxy.systems.filter((s) => s.charted).length;
  if (!wasCharted) {
    logDiscovery(game, `${pick(game.rng, DISCOVERY_LINES)} (${target.name} charted.)`);
  } else {
    addLog(game, `Arrived at ${target.name}.`);
  }
  // Random travel wear on long legs.
  if (game.rng() < 0.16) {
    damageHull(game, 4, 'Micrometeorite scouring on the long leg.');
    audio.hit();
  }
  if (winCheck(game)) {
    game.screen = 'win';
    audio.win();
    announce('Victory. All five Beacon Shards brought home.');
    return;
  }
  if (game.endReason) {
    endGame();
    return;
  }
  if (strandedCheck(game)) {
    endGame();
    return;
  }
  game.screen = 'system';
  game.selectedPlanet = target.planets[0] || null;
  announce(`Arrived at ${target.name}.`);
}

function endGame() {
  game.screen = 'over';
  audio.lose();
  audio.setEngine(0);
  announce(game.endReason === 'destroyed' ? 'The Meridian was destroyed.' : 'The Meridian is stranded without fuel.');
}

function enterSystem(system) {
  game.currentSystem = system;
  game.screen = 'system';
  game.selectedPlanet = system.planets[0] || null;
}

function doScan() {
  const planet = game.selectedPlanet;
  if (!planet) return;
  const result = scanPlanet(game, planet);
  if (result === 'ok') {
    game.scanFx = 1;
    audio.scan();
  } else if (result === 'nofuel') {
    say(`A scan needs ${SCAN_COST} fuel.`);
    audio.denied();
  }
}

function doLand() {
  const planet = game.selectedPlanet;
  if (!planet || planet.type === 'gas') return;
  const result = landOnPlanet(game, planet);
  if (result === 'nofuel') {
    say(`Landing needs ${LAND_COST} fuel.`);
    audio.denied();
    return;
  }
  game.surface = generateSurface(planet, game.seed);
  game.rover = createRover(game.surface);
  game.screen = 'surface';
  audio.land();
  announce(`Landed on ${planet.name}. Drive the rover with WASD.`);
}

function doSkim() {
  const planet = game.selectedPlanet;
  if (!planet || planet.type !== 'gas') return;
  const result = skimGasGiant(game, planet, game.rng);
  if (result === 'done') {
    say('Already skimmed this visit.');
    return;
  }
  audio.collect();
  if (game.endReason) endGame();
}

function liftOff() {
  addLog(game, `Lifted off ${game.surface.planet.name} and returned to orbit.`);
  game.screen = 'system';
  game.surface = null;
  game.rover = null;
  audio.jump();
  if (strandedCheck(game)) endGame();
}

function pressButton(id) {
  audio.unlock();
  if (id === 'enter-system') {
    enterSystem(currentSystem());
    audio.select();
  } else if (id === 'jump') {
    if (game.selectedSystem) startTravel(game.selectedSystem);
  } else if (id === 'dock') {
    game.screen = 'station';
    game.currentSystem = currentSystem();
    audio.select();
  } else if (id === 'undock') {
    game.screen = 'system';
    audio.select();
  } else if (id === 'back-map') {
    game.screen = 'map';
    audio.select();
  } else if (id === 'scan') doScan();
  else if (id === 'land') doLand();
  else if (id === 'skim') doSkim();
  else if (id === 'liftoff') liftOff();
  else if (id === 'sell') {
    const earned = sellCargo(game);
    if (earned > 0) audio.collect();
  } else if (id === 'fuel10') {
    if (buyFuel(game, 10) > 0) audio.blip();
  } else if (id === 'fuel-fill') {
    if (buyFuel(game, 999) > 0) audio.blip();
  } else if (id === 'repair10') {
    if (repairHull(game, 10) > 0) audio.blip();
  } else if (id === 'repair-full') {
    if (repairHull(game, 999) > 0) audio.blip();
  } else if (id === 'journal-close') {
    game.screen = game.journalFrom;
    audio.select();
  } else if (id.startsWith('buy-')) {
    const upgrade = UPGRADES.find((u) => u.id === id.slice(4));
    if (upgrade && buyUpgrade(game, upgrade)) audio.collect();
    else audio.denied();
  }
}

function handleClick() {
  const { x, y } = input.mouse;
  for (const b of game.buttons) {
    if (b.enabled && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      pressButton(b.id);
      return true;
    }
  }
  for (const h of game.hotspots) {
    if (dist(x, y, h.x, h.y) <= h.r) {
      if (h.kind === 'system') {
        game.selectedSystem = h.ref;
        audio.blip();
        if (h.ref.id === game.ship.at && !game.travel) enterSystem(h.ref);
      } else if (h.kind === 'planet') {
        game.selectedPlanet = h.ref;
        audio.blip();
      }
      return true;
    }
  }
  return false;
}

function handleKeys(pressed) {
  for (const code of pressed) {
    if (code === 'KeyM') {
      audio.unlock();
      const muted = audio.toggleMute();
      say(muted ? 'Sound off.' : 'Sound on.');
      continue;
    }
    if (game.screen === 'title') {
      if (code === 'Enter' || code === 'Space') {
        audio.unlock();
        game.screen = 'map';
        game.selectedSystem = currentSystem();
        announce('Star map. Click a star to plot a course.');
      }
      continue;
    }
    if (game.screen === 'over' || game.screen === 'win') {
      if (code === 'Enter' || code === 'Space') restart();
      continue;
    }
    if (code === 'KeyP' || code === 'Escape') {
      if (game.screen === 'journal' && code === 'Escape') {
        game.screen = game.journalFrom;
      } else {
        game.paused = !game.paused;
      }
      continue;
    }
    if (game.paused) {
      if (code === 'KeyT') {
        game.paused = false;
        game.screen = 'title';
      }
      continue;
    }
    if (code === 'KeyJ') {
      if (game.screen === 'journal') game.screen = game.journalFrom;
      else {
        game.journalFrom = game.screen;
        game.screen = 'journal';
        game.journalScroll = Math.max(0, game.log.length - 13);
      }
      continue;
    }
    if (game.screen === 'map') {
      if ((code === 'Enter' || code === 'Space') && game.selectedSystem && !game.travel) {
        if (game.selectedSystem.id === game.ship.at) enterSystem(game.selectedSystem);
        else startTravel(game.selectedSystem);
      }
    } else if (game.screen === 'system') {
      if (code === 'KeyS') doScan();
      else if (code === 'KeyL') {
        if (game.selectedPlanet?.type === 'gas') doSkim();
        else doLand();
      } else if (code === 'KeyM' || code === 'Backspace') game.screen = 'map';
    } else if (game.screen === 'surface') {
      if (code === 'KeyE' && game.nearSpot && !game.rover.work) {
        game.rover.work = { spot: game.nearSpot, t: 0, need: workTimeFor(game.nearSpot.site) };
        audio.scan();
      } else if (code === 'KeyE' && game.nearLander) liftOff();
    } else if (game.screen === 'journal') {
      if (code === 'ArrowDown') game.journalScroll = clamp(game.journalScroll + 1, 0, Math.max(0, game.log.length - 13));
      if (code === 'ArrowUp') game.journalScroll = clamp(game.journalScroll - 1, 0, Math.max(0, game.log.length - 13));
    }
  }
}

function restart() {
  const fresh = createGame(game.seed);
  Object.assign(game, fresh);
  game.screen = 'map';
  game.selectedSystem = currentSystem();
  announce('A new expedition. Star map open.');
}

function step(dt) {
  game.time += dt;
  if (game.banner) {
    game.banner.t -= dt;
    if (game.banner.t <= 0) game.banner = null;
  }
  if (game.messageT > 0) {
    game.messageT -= dt;
    if (game.messageT <= 0) game.message = '';
  }
  if (game.scanFx > 0) game.scanFx = Math.max(0, game.scanFx - dt * 1.4);

  if (game.travel) {
    const tr = game.travel;
    tr.t += dt;
    const f = clamp(tr.t / tr.dur, 0, 1);
    const eased = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
    tr.pos.x = lerp(tr.from.x, tr.to.x, eased);
    tr.pos.y = lerp(tr.from.y, tr.to.y, eased);
    game.mapCam.x = tr.pos.x;
    game.mapCam.y = tr.pos.y;
    audio.setEngine(0.85);
    if (f >= 1) {
      audio.setEngine(0);
      finishTravel();
    }
    return;
  }

  if (game.screen === 'map') {
    const drag = input.takeDrag();
    game.mapCam.x = clamp(game.mapCam.x - drag.x / game.mapCam.zoom, 0, 1560);
    game.mapCam.y = clamp(game.mapCam.y - drag.y / game.mapCam.zoom, 0, 920);
    const wheel = input.takeWheel();
    if (wheel) game.mapCam.zoom = clamp(game.mapCam.zoom * (wheel > 0 ? 0.9 : 1.11), 0.34, 1.6);
    const move = input.moveVector();
    game.mapCam.x = clamp(game.mapCam.x + move.x * 420 * dt / game.mapCam.zoom, 0, 1560);
    game.mapCam.y = clamp(game.mapCam.y + move.y * 420 * dt / game.mapCam.zoom, 0, 920);
    audio.setEngine(0.08);
  } else if (game.screen === 'surface' && game.rover) {
    const move = input.moveVector();
    const events = stepRover(game, dt, move.x, move.y);
    game.nearSpot = nearestSpot(game.surface, game.rover);
    game.nearLander = nearLander(game.surface, game.rover);
    game.hazardWarn = events.hazard;
    if (events.hazard) {
      game.hazardTimer += dt;
      if (game.hazardTimer > 0.55) {
        game.hazardTimer = 0;
        damageHull(game, 1.6, `${game.surface.planet.hazardLabel} are chewing at the rover.`);
        audio.alarm();
        if (game.endReason) endGame();
      }
    } else {
      game.hazardTimer = 0;
    }
    if (events.finished) {
      const result = collectSite(game, game.surface.planet, events.finished.site);
      if (result.shard) audio.shard();
      else audio.collect();
    }
    const speed = Math.hypot(game.rover.vx, game.rover.vy) / 210;
    audio.setEngine(speed * 0.6);
  } else if (game.screen === 'journal') {
    const wheel = input.takeWheel();
    if (wheel) game.journalScroll = clamp(game.journalScroll + wheel, 0, Math.max(0, game.log.length - 13));
    audio.setEngine(0);
  } else {
    audio.setEngine(game.screen === 'system' ? 0.12 : 0);
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - frame.last) / 1000 || 0.016);
  frame.last = now;
  const pressed = input.takePressed();
  handleKeys(pressed);
  if (input.takeClick()) {
    audio.unlock();
    if (game.screen === 'title') {
      game.screen = 'map';
      game.selectedSystem = currentSystem();
    } else if (!game.paused && game.screen !== 'over' && game.screen !== 'win') {
      handleClick();
    }
  }
  if (!game.paused && game.screen !== 'over' && game.screen !== 'win') step(dt);
  else game.time += dt;
  renderer.draw(game);
}
frame.last = performance.now();

document.addEventListener('visibilitychange', () => {
  if (document.hidden && !['title', 'over', 'win'].includes(game.screen)) game.paused = true;
});

if (shot) {
  stageShot(shot, game, { createRover, generateSurface, collectSite, scanPlanet, currentSystem, enterSystem });
  let painted = 0;
  const paint = () => {
    game.time = 12.5;
    renderer.draw(game);
    painted += 1;
    if (painted < 3) requestAnimationFrame(paint);
    else window.__shotReady = true;
  };
  requestAnimationFrame(paint);
} else {
  announce('VOIDCART. Press Enter or click to launch.');
  requestAnimationFrame(frame);
}

// Hooks for the screenshot / play-check driver.
window.__voidcart = {
  game,
  state() {
    return {
      screen: game.screen,
      paused: game.paused,
      at: game.ship.at,
      fuel: Math.floor(game.ship.fuel),
      hull: Math.ceil(game.ship.hull),
      credits: game.ship.credits,
      shards: game.ship.shards,
      cargo: { ...game.ship.cargo },
      logLength: game.log.length,
      rover: game.rover ? { x: Math.round(game.rover.x), y: Math.round(game.rover.y), battery: Math.ceil(game.rover.battery) } : null,
      travelling: Boolean(game.travel),
      endReason: game.endReason,
    };
  },
};
