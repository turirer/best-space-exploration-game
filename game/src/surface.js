// Planet surfaces: a tile field the rover drives over, generated per planet
// from its seed key. Sites from the galaxy become physical places here;
// rocks block, hazard tiles bite, and the lander is the way home.
import { PLANET_TYPES } from './config.js';
import { clamp, dist, makeNoise, pick, rngFor } from './random.js';

export const TILE = 34;
export const SURF_W = 56;
export const SURF_H = 38;

export const T_PLAIN = 0;
export const T_ROCK = 1;
export const T_HAZARD = 2;
export const T_LUSH = 3;

export function generateSurface(planet, seed) {
  const rng = rngFor(seed, `surface-${planet.seedKey}`);
  const noise = makeNoise(rng, 9, 7);
  const tiles = [];
  const shade = [];
  for (let y = 0; y < SURF_H; y += 1) {
    const row = [];
    const srow = [];
    for (let x = 0; x < SURF_W; x += 1) {
      const n = noise(x / SURF_W, y / SURF_H);
      srow.push(n);
      let t = T_PLAIN;
      if (n > 0.72) t = T_ROCK;
      else if (n < 0.24) t = T_LUSH;
      if (rng() < 0.045 + planet.hazard * 0.02) t = T_HAZARD;
      row.push(t);
    }
    tiles.push(row);
    shade.push(srow);
  }

  // The lander sits near the middle-west; keep its pad clear of rocks.
  const lz = { x: 8, y: Math.floor(SURF_H / 2) };
  for (let y = lz.y - 2; y <= lz.y + 2; y += 1) {
    for (let x = lz.x - 2; x <= lz.x + 2; x += 1) {
      if (tiles[y] && tiles[y][x] !== undefined) tiles[y][x] = T_PLAIN;
    }
  }

  // Scatter the planet's sites on open ground, spread across the field.
  const spots = [];
  for (const site of planet.sites) {
    let placed = null;
    for (let tries = 0; tries < 120 && !placed; tries += 1) {
      const x = 4 + Math.floor(rng() * (SURF_W - 8));
      const y = 3 + Math.floor(rng() * (SURF_H - 6));
      if (tiles[y][x] === T_ROCK) continue;
      if (dist(x, y, lz.x, lz.y) < 6) continue;
      if (spots.some((s) => dist(s.x, s.y, x, y) < 7)) continue;
      placed = { site, x, y, wx: (x + 0.5) * TILE, wy: (y + 0.5) * TILE };
    }
    if (placed) spots.push(placed);
  }

  // Decorative scatter: pebbles, tufts, vents, drawn but never blocking.
  const decor = [];
  for (let i = 0; i < 160; i += 1) {
    decor.push({
      x: rng() * SURF_W * TILE,
      y: rng() * SURF_H * TILE,
      r: 2 + rng() * 5,
      kind: Math.floor(rng() * 3),
      a: rng() * Math.PI * 2,
    });
  }

  const palette = PLANET_TYPES[planet.type].ground;
  return {
    planet,
    tiles,
    shade,
    spots,
    decor,
    palette: palette.length ? palette : ['#5c5648', '#6e6757', '#4c463c'],
    lz: { x: (lz.x + 0.5) * TILE, y: (lz.y + 0.5) * TILE, tx: lz.x, ty: lz.y },
    width: SURF_W * TILE,
    height: SURF_H * TILE,
  };
}

export function tileAt(surface, wx, wy) {
  const x = Math.floor(wx / TILE);
  const y = Math.floor(wy / TILE);
  if (x < 0 || y < 0 || x >= SURF_W || y >= SURF_H) return T_ROCK;
  return surface.tiles[y][x];
}

export function createRover(surface) {
  return {
    x: surface.lz.x + TILE * 1.4,
    y: surface.lz.y,
    vx: 0,
    vy: 0,
    angle: 0,
    battery: 100,
    work: null, // { spot, t, need }
    trackTimer: 0,
    tracks: [],
  };
}

const ROVER_SPEED = 210;
const ROVER_ACCEL = 520;

export function stepRover(game, dt, moveX, moveY) {
  const rover = game.rover;
  const surface = game.surface;
  const events = { hazard: false, moved: false, finished: null };

  if (rover.work) {
    rover.work.t += dt;
    rover.vx = 0;
    rover.vy = 0;
    if (rover.work.t >= rover.work.need) {
      events.finished = rover.work.spot;
      rover.work = null;
    }
    return events;
  }

  const len = Math.hypot(moveX, moveY);
  if (len > 0 && rover.battery > 0) {
    rover.vx += (moveX / len) * ROVER_ACCEL * dt;
    rover.vy += (moveY / len) * ROVER_ACCEL * dt;
    rover.battery = clamp(rover.battery - dt * 2.6, 0, 100);
    rover.angle = Math.atan2(moveY, moveX);
    events.moved = true;
  } else {
    // Solar trickle while parked.
    rover.battery = clamp(rover.battery + dt * 1.1, 0, 100);
  }

  // Friction, then clamp to top speed.
  rover.vx *= Math.pow(0.12, dt);
  rover.vy *= Math.pow(0.12, dt);
  const speed = Math.hypot(rover.vx, rover.vy);
  if (speed > ROVER_SPEED) {
    rover.vx = (rover.vx / speed) * ROVER_SPEED;
    rover.vy = (rover.vy / speed) * ROVER_SPEED;
  }

  const radius = 13;
  let nx = rover.x + rover.vx * dt;
  let ny = rover.y + rover.vy * dt;
  // Axis-separated collision against rock tiles so the rover slides along them.
  if (tileAt(surface, nx + Math.sign(rover.vx) * radius, rover.y) === T_ROCK) {
    nx = rover.x;
    rover.vx = 0;
  }
  if (tileAt(surface, rover.x, ny + Math.sign(rover.vy) * radius) === T_ROCK) {
    ny = rover.y;
    rover.vy = 0;
  }
  rover.x = clamp(nx, radius, surface.width - radius);
  rover.y = clamp(ny, radius, surface.height - radius);

  // Wheel tracks fade behind the rover.
  rover.trackTimer -= dt;
  if (speed > 40 && rover.trackTimer <= 0) {
    rover.tracks.push({ x: rover.x, y: rover.y, a: rover.angle, life: 6 });
    if (rover.tracks.length > 90) rover.tracks.shift();
    rover.trackTimer = 0.14;
  }
  for (const track of rover.tracks) track.life -= dt;
  rover.tracks = rover.tracks.filter((t) => t.life > 0);

  // Hazard ground drains the hull slowly and warns the player.
  if (tileAt(surface, rover.x, rover.y) === T_HAZARD && speed > 5) {
    events.hazard = true;
  }
  return events;
}

export function nearestSpot(surface, rover) {
  let best = null;
  let bestD = 58;
  for (const spot of surface.spots) {
    if (spot.site.done) continue;
    const d = dist(rover.x, rover.y, spot.wx, spot.wy);
    if (d < bestD) {
      best = spot;
      bestD = d;
    }
  }
  return best;
}

export function nearLander(surface, rover) {
  return dist(rover.x, rover.y, surface.lz.x, surface.lz.y) < 62;
}

export function workTimeFor(site) {
  return site.kind === 'shard' ? 3.2 : site.kind === 'ruin' ? 2.4 : 1.6;
}

export { pick };
