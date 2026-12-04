// Seeded randomness for VOIDCART. One mulberry32 stream per purpose so the
// sector, each planet surface and the screenshot staging are reproducible
// from the ?seed= query parameter.

export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rngFor(seed, label) {
  return makeRng((seed ^ hashString(label)) >>> 0);
}

export function pick(rng, list) {
  return list[Math.floor(rng() * list.length) % list.length];
}

export function range(rng, lo, hi) {
  return lo + rng() * (hi - lo);
}

export function intRange(rng, lo, hi) {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

export function shuffle(rng, list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

// A tiny value-noise field for planet terrain: a coarse random lattice,
// bilinearly interpolated, two octaves. Deterministic per planet.
export function makeNoise(rng, cellsX, cellsY) {
  const lattice = [];
  for (let y = 0; y <= cellsY; y += 1) {
    const row = [];
    for (let x = 0; x <= cellsX; x += 1) row.push(rng());
    lattice.push(row);
  }
  const sample = (u, v) => {
    const fx = clamp(u, 0, 0.9999) * cellsX;
    const fy = clamp(v, 0, 0.9999) * cellsY;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const a = lattice[y0][x0];
    const b = lattice[y0][x0 + 1];
    const c = lattice[y0 + 1][x0];
    const d = lattice[y0 + 1][x0 + 1];
    return lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
  };
  return (u, v) => sample(u, v) * 0.68 + sample((u * 2.7) % 1, (v * 2.7) % 1) * 0.32;
}
