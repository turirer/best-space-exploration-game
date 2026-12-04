// All drawing for VOIDCART: star map, system view, rover surface, station,
// journal and the title/pause/end screens. Canvas 2D only — every planet,
// ship and rover is drawn with paths and gradients, no image files.
import {
  CARGO_LABELS,
  CARGO_PRICES,
  PLANET_TYPES,
  SECTOR_H,
  SECTOR_W,
  SHARD_TOTAL,
  SITE_TYPES,
  UPGRADES,
  VIEW_H,
  VIEW_W,
} from './config.js';
import { SURF_H, SURF_W, TILE, T_HAZARD, T_LUSH, T_ROCK } from './surface.js';
import { cargoUsed, jumpRange, travelCost } from './ship.js';
import { clamp, dist, lerp, makeRng } from './random.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const COL = {
  ink: '#e8eef7',
  dim: '#93a4bd',
  faint: '#5d6f8a',
  accent: '#ffb454',
  cyan: '#6fe3ff',
  green: '#8fe388',
  red: '#ff7a6b',
  panel: 'rgba(10,16,28,0.88)',
  panelEdge: 'rgba(120,160,210,0.35)',
  bar: 'rgba(255,255,255,0.12)',
};

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    view.scale = Math.min(canvas.width / VIEW_W, canvas.height / VIEW_H);
    view.x = (canvas.width - VIEW_W * view.scale) / 2;
    view.y = (canvas.height - VIEW_H * view.scale) / 2;
  }
  resize();
  window.addEventListener('resize', resize);

  // A fixed backdrop starfield + nebulae, generated once.
  const bgRng = makeRng(987654);
  const stars = [];
  for (let i = 0; i < 260; i += 1) {
    stars.push({ x: bgRng() * VIEW_W, y: bgRng() * VIEW_H, r: 0.5 + bgRng() * 1.6, tw: bgRng() * Math.PI * 2 });
  }
  const nebulae = [];
  for (let i = 0; i < 7; i += 1) {
    nebulae.push({
      x: bgRng() * VIEW_W,
      y: bgRng() * VIEW_H,
      r: 140 + bgRng() * 260,
      hue: [222, 262, 190, 320, 24][i % 5],
    });
  }

  function text(str, x, y, size, color, align = 'left', weight = 400) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(str, x, y);
  }

  function wrap(str, x, y, maxWidth, size, color, lineH, maxLines = 3) {
    ctx.font = `${size}px ${FONT}`;
    const words = str.split(' ');
    let line = '';
    let lines = 0;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        text(line, x, y + lines * lineH, size, color);
        lines += 1;
        if (lines >= maxLines) return lines;
        line = word;
      } else {
        line = test;
      }
    }
    if (line && lines < maxLines) {
      text(line, x, y + lines * lineH, size, color);
      lines += 1;
    }
    return lines;
  }

  function panel(x, y, w, h, title) {
    ctx.fillStyle = COL.panel;
    ctx.strokeStyle = COL.panelEdge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();
    if (title) text(title, x + 12, y + 22, 13, COL.accent, 'left', 700);
  }

  function bar(x, y, w, h, frac, color) {
    ctx.fillStyle = COL.bar;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.strokeRect(x, y, w, h);
  }

  function button(game, id, x, y, w, h, label, enabled = true, hot = false) {
    const hover = game.mouse.x >= x && game.mouse.x <= x + w && game.mouse.y >= y && game.mouse.y <= y + h;
    ctx.fillStyle = !enabled ? 'rgba(40,50,70,0.7)' : hover || hot ? 'rgba(255,180,84,0.9)' : 'rgba(38,58,88,0.92)';
    ctx.strokeStyle = !enabled ? 'rgba(120,140,170,0.3)' : 'rgba(170,205,255,0.55)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 6);
    ctx.fill();
    ctx.stroke();
    text(label, x + w / 2, y + h / 2 + 5, 14, !enabled ? COL.faint : hover || hot ? '#1a1206' : COL.ink, 'center', 600);
    game.buttons.push({ id, x, y, w, h, enabled });
  }

  function drawSpaceBackdrop(t) {
    ctx.fillStyle = '#05070d';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    for (const n of nebulae) {
      const g = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r);
      g.addColorStop(0, `hsla(${n.hue}, 70%, 42%, 0.20)`);
      g.addColorStop(1, 'hsla(0, 0%, 0%, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(n.x - n.r, n.y - n.r, n.r * 2, n.r * 2);
    }
    for (const s of stars) {
      const a = 0.45 + 0.4 * Math.sin(t * 1.7 + s.tw);
      ctx.fillStyle = `rgba(220,232,255,${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawShip(x, y, angle, scale, thrust, t) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    if (thrust > 0.05) {
      const flame = 16 + thrust * 26 + Math.sin(t * 31) * 4;
      const g = ctx.createLinearGradient(-16, 0, -16 - flame, 0);
      g.addColorStop(0, 'rgba(255,220,150,0.95)');
      g.addColorStop(0.4, 'rgba(255,150,60,0.75)');
      g.addColorStop(1, 'rgba(255,90,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-14, -5);
      ctx.lineTo(-16 - flame, 0);
      ctx.lineTo(-14, 5);
      ctx.closePath();
      ctx.fill();
    }
    // Hull: a long survey dart with swept wings.
    ctx.fillStyle = '#cfd8e6';
    ctx.beginPath();
    ctx.moveTo(26, 0);
    ctx.lineTo(6, -7);
    ctx.lineTo(-12, -8);
    ctx.lineTo(-18, -3);
    ctx.lineTo(-18, 3);
    ctx.lineTo(-12, 8);
    ctx.lineTo(6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#8fa3bf';
    ctx.beginPath();
    ctx.moveTo(-2, -7);
    ctx.lineTo(-18, -17);
    ctx.lineTo(-20, -6);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-2, 7);
    ctx.lineTo(-18, 17);
    ctx.lineTo(-20, 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffb454';
    ctx.fillRect(-14, -2.4, 12, 4.8);
    ctx.fillStyle = '#6fe3ff';
    ctx.beginPath();
    ctx.ellipse(12, 0, 6, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawPlanet(x, y, r, planet, t) {
    const hue = planet.hue;
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.15, x, y, r);
    if (planet.type === 'gas') {
      g.addColorStop(0, `hsl(${hue}, 55%, 72%)`);
      g.addColorStop(0.55, `hsl(${hue}, 50%, 52%)`);
      g.addColorStop(1, `hsl(${hue}, 45%, 26%)`);
    } else {
      g.addColorStop(0, `hsl(${hue}, 45%, 68%)`);
      g.addColorStop(0.6, `hsl(${hue}, 42%, 46%)`);
      g.addColorStop(1, `hsl(${hue}, 40%, 22%)`);
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    // Surface detail, clipped to the disc.
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.clip();
    if (planet.type === 'gas') {
      for (let i = -3; i <= 3; i += 1) {
        ctx.fillStyle = `hsla(${hue + i * 14}, 50%, ${38 + Math.abs(i) * 6}%, 0.35)`;
        ctx.fillRect(x - r, y + i * r * 0.26 - r * 0.09, r * 2, r * 0.16);
      }
      ctx.fillStyle = 'rgba(255,140,90,0.5)';
      ctx.beginPath();
      ctx.ellipse(x + r * 0.3, y + r * 0.18, r * 0.28, r * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const rng = makeRng(planet.seedKey.length * 7919 + planet.hue * 131);
      for (let i = 0; i < 7; i += 1) {
        const bx = x + (rng() - 0.5) * r * 1.5;
        const by = y + (rng() - 0.5) * r * 1.5;
        ctx.fillStyle = `hsla(${hue + 24}, 40%, ${30 + rng() * 22}%, 0.4)`;
        ctx.beginPath();
        ctx.ellipse(bx, by, r * (0.14 + rng() * 0.3), r * (0.1 + rng() * 0.22), rng() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      if (planet.type === 'ice') {
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath();
        ctx.ellipse(x, y - r * 0.82, r * 0.55, r * 0.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(x, y + r * 0.84, r * 0.5, r * 0.18, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Terminator shading on the night side.
    const night = ctx.createLinearGradient(x - r, y, x + r, y);
    night.addColorStop(0, 'rgba(0,0,10,0)');
    night.addColorStop(0.62, 'rgba(0,0,10,0)');
    night.addColorStop(1, 'rgba(0,0,14,0.62)');
    ctx.fillStyle = night;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.restore();
    ctx.strokeStyle = 'rgba(180,210,255,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    if (planet.shard && planet.scanned && !planet.sites.find((s) => s.kind === 'shard')?.done) {
      const pulse = 0.6 + 0.4 * Math.sin(t * 3);
      ctx.strokeStyle = `rgba(255,215,110,${pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r + 6 + Math.sin(t * 3) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawHud(game) {
    const ship = game.ship;
    panel(8, 8, VIEW_W - 16, 52);
    text('SV MERIDIAN', 22, 30, 15, COL.accent, 'left', 700);
    text(`Sol ${ship.sol}`, 22, 50, 12, COL.dim);
    text('FUEL', 150, 26, 11, COL.dim, 'left', 700);
    bar(150, 32, 150, 12, ship.fuel / ship.fuelCap, ship.fuel < 20 ? COL.red : '#ffb454');
    text(`${Math.floor(ship.fuel)}/${ship.fuelCap}`, 306, 43, 12, COL.ink);
    text('HULL', 380, 26, 11, COL.dim, 'left', 700);
    bar(380, 32, 130, 12, ship.hull / ship.hullCap, ship.hull < 30 ? COL.red : COL.green);
    text(`${Math.ceil(ship.hull)}`, 516, 43, 12, COL.ink);
    text(`Credits ${ship.credits}`, 570, 30, 14, COL.ink, 'left', 600);
    text(`Cargo ${cargoUsed(ship)}/${ship.cargoCap}`, 570, 50, 12, COL.dim);
    text(`Science ${ship.science}`, 730, 30, 14, COL.cyan, 'left', 600);
    text(`Charted ${ship.chartedCount}/${game.galaxy.systems.length}`, 730, 50, 12, COL.dim);
    // Shard pips.
    text('BEACON SHARDS', 920, 26, 11, COL.dim, 'left', 700);
    for (let i = 0; i < SHARD_TOTAL; i += 1) {
      const x = 920 + i * 26;
      const got = i < ship.shards;
      ctx.fillStyle = got ? '#ffd76e' : 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      ctx.moveTo(x + 8, 32);
      ctx.lineTo(x + 15, 42);
      ctx.lineTo(x + 8, 52);
      ctx.lineTo(x + 1, 42);
      ctx.closePath();
      ctx.fill();
      if (got) {
        ctx.strokeStyle = 'rgba(255,240,190,0.8)';
        ctx.stroke();
      }
    }
    text(game.audio.isMuted() ? 'M: sound off' : 'M: sound on', VIEW_W - 22, 50, 11, COL.faint, 'right');
  }

  function drawLogPanel(game, x, y, w, h, lines = 9) {
    panel(x, y, w, h, 'EXPEDITION LOG');
    const entries = game.log.slice(-lines);
    let ly = y + 44;
    for (const entry of entries) {
      const color = entry.kind === 'discovery' ? '#ffd76e' : entry.kind === 'danger' ? COL.red : COL.dim;
      text(`S${entry.sol}`, x + 12, ly, 11, COL.faint, 'left', 700);
      const used = wrap(entry.text, x + 44, ly, w - 56, 12, color, 15, 2);
      ly += Math.max(1, used) * 15 + 5;
      if (ly > y + h - 12) break;
    }
  }

  function drawBottomBar(game, hint) {
    panel(8, VIEW_H - 56, VIEW_W - 16, 48);
    text(hint, 22, VIEW_H - 26, 13, COL.dim);
    if (game.message) text(game.message, VIEW_W - 22, VIEW_H - 26, 13, COL.accent, 'right', 600);
  }

  function drawBanner(game) {
    if (!game.banner) return;
    const a = clamp(game.banner.t / 0.5, 0, 1) * clamp((3.4 - game.banner.t) / 0.4 + 0.2, 0, 1);
    ctx.save();
    ctx.globalAlpha = Math.min(1, a + 0.3);
    const w = 640;
    const x = (VIEW_W - w) / 2;
    panel(x, 74, w, 54);
    text('DISCOVERY', VIEW_W / 2, 94, 11, COL.accent, 'center', 700);
    wrap(game.banner.text, x + 16, 112, w - 32, 13, COL.ink, 15, 1);
    ctx.restore();
  }

  // ---- Star map -----------------------------------------------------------

  function mapToScreen(game, wx, wy) {
    const cam = game.mapCam;
    return {
      x: 470 + (wx - cam.x) * cam.zoom,
      y: 364 + (wy - cam.y) * cam.zoom,
    };
  }

  function drawMap(game, t) {
    drawSpaceBackdrop(t);
    const ship = game.ship;
    const cam = game.mapCam;
    // Sector border and grid.
    const tl = mapToScreen(game, 0, 0);
    const br = mapToScreen(game, SECTOR_W, SECTOR_H);
    ctx.strokeStyle = 'rgba(120,160,210,0.25)';
    ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
    ctx.strokeStyle = 'rgba(120,160,210,0.08)';
    for (let gx = 0; gx <= SECTOR_W; gx += 260) {
      const a = mapToScreen(game, gx, 0);
      const b = mapToScreen(game, gx, SECTOR_H);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    for (let gy = 0; gy <= SECTOR_H; gy += 230) {
      const a = mapToScreen(game, 0, gy);
      const b = mapToScreen(game, SECTOR_W, gy);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    const here = game.galaxy.systems.find((s) => s.id === ship.at);
    const herePos = game.travel ? game.travel.pos : { x: here.x, y: here.y };
    const hereScreen = mapToScreen(game, herePos.x, herePos.y);

    // Jump range ring.
    ctx.strokeStyle = 'rgba(111,227,255,0.28)';
    ctx.setLineDash([6, 7]);
    ctx.beginPath();
    ctx.arc(hereScreen.x, hereScreen.y, jumpRange(ship) * cam.zoom, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Course line to the selected system.
    const sel = game.selectedSystem;
    if (sel && sel.id !== ship.at && !game.travel) {
      const sp = mapToScreen(game, sel.x, sel.y);
      const cost = travelCost(ship, here, sel);
      const inRange = dist(here.x, here.y, sel.x, sel.y) <= jumpRange(ship);
      ctx.strokeStyle = inRange && cost <= ship.fuel ? 'rgba(255,180,84,0.85)' : 'rgba(255,122,107,0.7)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -t * 24;
      ctx.beginPath();
      ctx.moveTo(hereScreen.x, hereScreen.y);
      ctx.lineTo(sp.x, sp.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
      const mx = (hereScreen.x + sp.x) / 2;
      const my = (hereScreen.y + sp.y) / 2;
      panel(mx - 52, my - 16, 104, 30);
      text(`${cost} fuel`, mx, my + 4, 13, COL.accent, 'center', 700);
    }

    // Systems.
    for (const system of game.galaxy.systems) {
      const p = mapToScreen(game, system.x, system.y);
      if (p.x < -40 || p.y < -40 || p.x > VIEW_W + 40 || p.y > VIEW_H + 40) continue;
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, system.starSize * 4.2);
      glow.addColorStop(0, system.starColor);
      glow.addColorStop(0.25, `${system.starColor}88`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, system.starSize * 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, system.starSize * 0.55, 0, Math.PI * 2);
      ctx.fill();
      if (system.station) {
        ctx.strokeStyle = COL.cyan;
        ctx.strokeRect(p.x - 9, p.y - 9, 18, 18);
      }
      if (sel && sel.id === system.id) {
        ctx.strokeStyle = COL.accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 16 + Math.sin(t * 3) * 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 1;
      }
      if (system.charted) {
        text(system.name, p.x, p.y - 14, 12, system.visited ? COL.ink : COL.dim, 'center', 600);
        const dots = system.planets.length;
        text('●'.repeat(dots), p.x, p.y + 22, 8, COL.faint, 'center');
      } else {
        text('?', p.x, p.y - 12, 13, COL.faint, 'center', 700);
      }
      game.hotspots.push({ kind: 'system', ref: system, x: p.x, y: p.y, r: 20 });
    }

    // The Meridian, with a soft engine trail while travelling.
    const angle = game.travel ? game.travel.angle : game.shipAngle;
    if (game.travel) {
      for (let i = 1; i <= 8; i += 1) {
        const back = i * 9;
        const tx = hereScreen.x - Math.cos(angle) * back;
        const ty = hereScreen.y - Math.sin(angle) * back;
        ctx.fillStyle = `rgba(255,170,90,${0.35 - i * 0.035})`;
        ctx.beginPath();
        ctx.arc(tx, ty, 5 - i * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    drawShip(hereScreen.x, hereScreen.y, angle, 0.85, game.travel ? 1 : 0.18, t);
    text('MERIDIAN', hereScreen.x, hereScreen.y + 30, 10, COL.accent, 'center', 700);

    drawHud(game);
    // Right column: selected system card + log.
    panel(952, 72, 320, 252, 'STAR CHART');
    const info = sel || here;
    text(info.charted ? info.name : 'Uncharted system', 964, 112, 19, COL.ink, 'left', 700);
    let iy = 134;
    if (info.charted) {
      text(`${info.planets.length} planets${info.station ? ' · station' : ''}`, 964, iy, 13, COL.dim);
      iy += 20;
      for (const planet of info.planets) {
        const shardMark = planet.shard && planet.scanned && !planet.sites.find((s) => s.kind === 'shard')?.done ? ' ◆' : '';
        text(`• ${planet.name} — ${planet.typeLabel}${planet.landed ? ' (landed)' : ''}${shardMark}`, 964, iy, 12, shardMark ? '#ffd76e' : COL.dim);
        iy += 17;
      }
    } else {
      wrap('No charts yet. Jump here to survey its planets.', 964, iy, 290, 13, COL.dim, 17, 2);
      iy += 40;
    }
    if (info.id === ship.at && !game.travel) {
      button(game, 'enter-system', 964, 262, 142, 38, 'Enter system');
      if (info.station) button(game, 'dock', 1114, 262, 142, 38, 'Dock');
    } else if (!game.travel) {
      const cost = travelCost(ship, here, info);
      const ok = dist(here.x, here.y, info.x, info.y) <= jumpRange(ship) && cost <= ship.fuel;
      button(game, 'jump', 964, 262, 292, 38, `Jump — ${cost} fuel`, ok, true);
    } else {
      text('In transit…', 964, 282, 13, COL.accent, 'left', 600);
    }
    drawLogPanel(game, 952, 336, 320, 272, 8);
    drawBottomBar(game, 'Click a star to plot a course · ENTER jumps · drag to pan · wheel zooms · J journal · P pause');
    drawBanner(game);
  }

  // ---- System view --------------------------------------------------------

  function planetScreenPos(game, planet, t) {
    const cx = 470;
    const cy = 370;
    const a = planet.angle + t * 0.02;
    return { x: cx + Math.cos(a) * planet.orbit * 0.92, y: cy + Math.sin(a) * planet.orbit * 0.58, cx, cy };
  }

  function drawSystem(game, t) {
    drawSpaceBackdrop(t);
    const system = game.currentSystem;
    const cx = 470;
    const cy = 370;
    // Star.
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 120);
    glow.addColorStop(0, system.starColor);
    glow.addColorStop(0.3, `${system.starColor}66`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, 120, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff8ea';
    ctx.beginPath();
    ctx.arc(cx, cy, 30, 0, Math.PI * 2);
    ctx.fill();
    text(system.name, cx, cy + 56, 15, COL.ink, 'center', 700);

    // Orbits and planets.
    for (const planet of system.planets) {
      ctx.strokeStyle = 'rgba(140,175,220,0.18)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, planet.orbit * 0.92, planet.orbit * 0.58, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const planet of system.planets) {
      const p = planetScreenPos(game, planet, t);
      drawPlanet(p.x, p.y, planet.radius, planet, t);
      const sel = game.selectedPlanet === planet;
      if (sel) {
        ctx.strokeStyle = COL.accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, planet.radius + 8 + Math.sin(t * 3) * 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 1;
      }
      text(planet.name, p.x, p.y - planet.radius - 10, 12, sel ? COL.ink : COL.dim, 'center', 600);
      game.hotspots.push({ kind: 'planet', ref: planet, x: p.x, y: p.y, r: planet.radius + 10 });
    }

    // The ship in orbit near the selected planet (or the star).
    const anchor = game.selectedPlanet ? planetScreenPos(game, game.selectedPlanet, t) : { x: cx + 70, y: cy - 60 };
    const sx = anchor.x + Math.cos(t * 0.7) * 34;
    const sy = anchor.y + Math.sin(t * 0.7) * 22;
    drawShip(sx, sy, t * 0.7 + Math.PI / 2, 0.7, 0.3, t);

    // Scan sweep animation.
    if (game.scanFx > 0) {
      const r = (1 - game.scanFx) * 300;
      ctx.strokeStyle = `rgba(111,227,255,${game.scanFx * 0.7})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1;
    }

    drawHud(game);
    panel(952, 72, 320, 252, 'SYSTEM SURVEY');
    const planet = game.selectedPlanet;
    if (planet) {
      text(planet.name, 964, 112, 18, COL.ink, 'left', 700);
      text(`${planet.typeLabel} · hazards: ${planet.hazardLabel}`, 964, 134, 12, COL.dim);
      let iy = 156;
      if (!planet.scanned) {
        wrap('Unscanned. An orbital scan (1 fuel) reveals surface sites and any vault signature.', 964, iy, 290, 13, COL.dim, 17, 3);
        iy += 58;
      } else if (planet.type === 'gas') {
        wrap(planet.skimmed ? 'Already skimmed this visit. The tanks remember.' : 'Gas giant: skim the upper atmosphere for +26 fuel. Shear winds may scorch the hull.', 964, iy, 290, 13, COL.dim, 17, 3);
        iy += 58;
      } else {
        text('SURFACE SITES', 964, iy, 11, COL.accent, 'left', 700);
        iy += 18;
        for (const site of planet.sites) {
          const mark = site.done ? '✓' : site.kind === 'shard' ? '◆' : '•';
          text(`${mark} ${site.label}${site.done ? ' (done)' : ''}`, 964, iy, 12, site.kind === 'shard' && !site.done ? '#ffd76e' : site.done ? COL.faint : COL.dim);
          iy += 16;
        }
      }
      const by = 262;
      if (!planet.scanned) button(game, 'scan', 964, by, 142, 38, 'Scan · 1 fuel', game.ship.fuel >= 1, true);
      else if (planet.type === 'gas') button(game, 'skim', 964, by, 142, 38, 'Skim fuel', !planet.skimmed, true);
      else button(game, 'land', 964, by, 142, 38, 'Land · 4 fuel', game.ship.fuel >= 4, true);
      button(game, 'back-map', 1114, by, 142, 38, 'Star map');
    } else {
      wrap('Click a planet to inspect it. Scan before you land: the surface is cheaper than the surprise.', 964, 112, 290, 13, COL.dim, 18, 4);
      button(game, 'back-map', 964, 262, 292, 38, 'Back to star map');
    }
    if (system.station) button(game, 'dock', 952, 336, 320, 40, `Dock at ${system.stationName || 'station'}`);
    drawLogPanel(game, 952, system.station ? 388 : 336, 320, system.station ? 220 : 272, 7);
    drawBottomBar(game, 'Click a planet · S scan · L land / skim · M back to map · J journal · P pause');
    drawBanner(game);
  }

  // ---- Surface ------------------------------------------------------------

  function drawSurface(game, t) {
    const surface = game.surface;
    const rover = game.rover;
    const planet = surface.planet;
    const camX = clamp(rover.x - 470, 0, surface.width - 920);
    const camY = clamp(rover.y - 320, 0, surface.height - 584);
    game.surfaceCam = { x: camX, y: camY };

    ctx.fillStyle = surface.palette[2];
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.save();
    ctx.beginPath();
    ctx.rect(16, 72, 920, 584);
    ctx.clip();
    ctx.translate(16 - camX, 72 - camY);

    // Terrain tiles.
    const tx0 = Math.max(0, Math.floor(camX / TILE));
    const ty0 = Math.max(0, Math.floor(camY / TILE));
    const tx1 = Math.min(SURF_W - 1, tx0 + 30);
    const ty1 = Math.min(SURF_H - 1, ty0 + 20);
    for (let y = ty0; y <= ty1; y += 1) {
      for (let x = tx0; x <= tx1; x += 1) {
        const tile = surface.tiles[y][x];
        // A whisper of per-tile jitter so the shade bands break up naturally.
        const shade = surface.shade[y][x] + (((x * 31 + y * 17) % 7) - 3) * 0.022;
        const base = surface.palette[shade > 0.62 ? 1 : shade > 0.34 ? 0 : 2];
        ctx.fillStyle = base;
        ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
        if (tile === T_ROCK) {
          ctx.fillStyle = 'rgba(20,18,16,0.55)';
          ctx.beginPath();
          ctx.moveTo(x * TILE + 4, y * TILE + TILE - 4);
          ctx.lineTo(x * TILE + TILE * 0.4, y * TILE + 5);
          ctx.lineTo(x * TILE + TILE * 0.75, y * TILE + 10);
          ctx.lineTo(x * TILE + TILE - 4, y * TILE + TILE - 4);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.14)';
          ctx.beginPath();
          ctx.moveTo(x * TILE + TILE * 0.4, y * TILE + 5);
          ctx.lineTo(x * TILE + TILE * 0.55, y * TILE + 14);
          ctx.lineTo(x * TILE + TILE * 0.3, y * TILE + 15);
          ctx.closePath();
          ctx.fill();
        } else if (tile === T_HAZARD) {
          const pulse = 0.5 + 0.3 * Math.sin(t * 2.4 + x * 1.7 + y);
          ctx.fillStyle = planet.type === 'volcanic' ? `rgba(255,110,40,${pulse})` : `rgba(255,210,90,${pulse * 0.8})`;
          ctx.beginPath();
          ctx.ellipse(x * TILE + TILE / 2, y * TILE + TILE / 2, TILE * 0.34, TILE * 0.22, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (tile === T_LUSH) {
          ctx.fillStyle = 'rgba(255,255,255,0.10)';
          ctx.fillRect(x * TILE + 6, y * TILE + 8, 3, 7);
          ctx.fillRect(x * TILE + 20, y * TILE + 16, 3, 6);
        }
      }
    }

    // Decorative scatter.
    for (const d of surface.decor) {
      if (d.x < camX - 20 || d.y < camY - 20 || d.x > camX + 940 || d.y > camY + 604) continue;
      ctx.fillStyle = d.kind === 0 ? 'rgba(0,0,0,0.22)' : d.kind === 1 ? 'rgba(255,255,255,0.13)' : 'rgba(0,0,0,0.14)';
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, d.r, d.r * 0.6, d.a, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wheel tracks.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    for (const track of rover.tracks) {
      ctx.save();
      ctx.translate(track.x, track.y);
      ctx.rotate(track.a);
      ctx.globalAlpha = clamp(track.life / 6, 0, 1) * 0.8;
      ctx.fillRect(-7, -8, 14, 3);
      ctx.fillRect(-7, 5, 14, 3);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // The lander.
    const lz = surface.lz;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(lz.x, lz.y + 16, 34, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d7dee9';
    ctx.beginPath();
    ctx.moveTo(lz.x - 22, lz.y + 14);
    ctx.lineTo(lz.x - 10, lz.y - 16);
    ctx.lineTo(lz.x + 10, lz.y - 16);
    ctx.lineTo(lz.x + 22, lz.y + 14);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffb454';
    ctx.fillRect(lz.x - 12, lz.y - 2, 24, 6);
    ctx.fillStyle = '#6fe3ff';
    ctx.beginPath();
    ctx.arc(lz.x, lz.y - 9, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(111,227,255,0.6)';
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.arc(lz.x, lz.y, 44, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    text('LANDER', lz.x, lz.y + 34, 10, COL.cyan, 'center', 700);

    // Sites.
    for (const spot of surface.spots) {
      const site = spot.site;
      const { wx, wy } = spot;
      if (site.done) {
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.beginPath();
        ctx.arc(wx, wy, 5, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      const known = planet.scanned || game.ship.upgrades.scanner;
      if (site.kind === 'crystal') {
        ctx.fillStyle = '#9fe8ff';
        for (let i = -1; i <= 1; i += 1) {
          ctx.beginPath();
          ctx.moveTo(wx + i * 10 - 5, wy + 8);
          ctx.lineTo(wx + i * 10, wy - 12 - Math.abs(i) * -4);
          ctx.lineTo(wx + i * 10 + 5, wy + 8);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.fillRect(wx - 1.5, wy - 10, 3, 12);
      } else if (site.kind === 'ruin') {
        ctx.fillStyle = '#b8ab90';
        ctx.fillRect(wx - 16, wy - 4, 6, 14);
        ctx.fillRect(wx + 10, wy - 4, 6, 14);
        ctx.fillRect(wx - 18, wy - 12, 36, 6);
        ctx.fillRect(wx - 4, wy - 2, 8, 12);
      } else if (site.kind === 'wreck') {
        ctx.save();
        ctx.translate(wx, wy);
        ctx.rotate(0.6);
        ctx.fillStyle = '#9aa7ba';
        ctx.fillRect(-16, -6, 32, 12);
        ctx.fillStyle = '#5d6f8a';
        ctx.fillRect(-22, -2, 8, 4);
        ctx.fillRect(14, -10, 10, 4);
        ctx.restore();
      } else if (site.kind === 'anomaly') {
        const pulse = 0.6 + 0.4 * Math.sin(t * 4);
        ctx.strokeStyle = `rgba(190,140,255,${pulse})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(wx, wy, 12 + Math.sin(t * 4) * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#d9b8ff';
        ctx.beginPath();
        ctx.arc(wx, wy, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 1;
      } else if (site.kind === 'vent') {
        ctx.fillStyle = 'rgba(30,26,22,0.8)';
        ctx.beginPath();
        ctx.ellipse(wx, wy, 15, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(255,180,90,${0.5 + 0.3 * Math.sin(t * 5)})`;
        ctx.beginPath();
        ctx.ellipse(wx, wy, 7, 4, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (site.kind === 'shard') {
        const glow = ctx.createRadialGradient(wx, wy, 0, wx, wy, 42);
        glow.addColorStop(0, 'rgba(255,215,110,0.55)');
        glow.addColorStop(1, 'rgba(255,215,110,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(wx, wy, 42, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#8d7a52';
        ctx.fillRect(wx - 14, wy - 6, 28, 16);
        ctx.fillStyle = '#ffd76e';
        ctx.beginPath();
        ctx.moveTo(wx, wy - 20);
        ctx.lineTo(wx + 7, wy - 8);
        ctx.lineTo(wx, wy + 2);
        ctx.lineTo(wx - 7, wy - 8);
        ctx.closePath();
        ctx.fill();
      }
      if (known) {
        text(site.label, wx, wy - 24, 11, site.kind === 'shard' ? '#ffd76e' : COL.ink, 'center', 600);
      } else {
        text('?', wx, wy - 24, 13, COL.faint, 'center', 700);
      }
      // Interaction prompt.
      if (game.nearSpot === spot && !rover.work) {
        panel(wx - 90, wy - 64, 180, 30);
        text(`E — ${SITE_TYPES[site.kind].verb}`, wx, wy - 44, 12, COL.accent, 'center', 700);
      }
    }

    // Work progress.
    if (rover.work) {
      const frac = rover.work.t / rover.work.need;
      bar(rover.x - 34, rover.y - 40, 68, 8, frac, COL.cyan);
      text('WORKING…', rover.x, rover.y - 46, 10, COL.cyan, 'center', 700);
    }

    // The rover.
    ctx.save();
    ctx.translate(rover.x, rover.y);
    ctx.rotate(rover.angle);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(2, 6, 20, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2c3442';
    for (const [wx, wy] of [[-11, -11], [11, -11], [-11, 11], [11, 11]]) {
      ctx.beginPath();
      ctx.arc(wx, wy, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#e8b34b';
    ctx.beginPath();
    ctx.roundRect(-15, -9, 30, 18, 4);
    ctx.fill();
    ctx.fillStyle = '#f5d78a';
    ctx.fillRect(-4, -6, 12, 12);
    ctx.strokeStyle = '#cfd8e6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(4, 0);
    ctx.lineTo(16, -10);
    ctx.stroke();
    ctx.fillStyle = '#6fe3ff';
    ctx.beginPath();
    ctx.arc(17, -11, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.restore();

    // Weather streaks on hazardous worlds.
    if (planet.hazard >= 2) {
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 26; i += 1) {
        const wx = camX + ((i * 137 + t * 260) % 940);
        const wy = camY + ((i * 89 + Math.sin(t + i) * 30) % 600);
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx + 26, wy + 5);
        ctx.stroke();
      }
      ctx.lineWidth = 1;
    }
    ctx.restore();

    // Minimap.
    const mmx = 28;
    const mmy = 84;
    const mmw = 150;
    const mmh = 102;
    panel(mmx - 6, mmy - 6, mmw + 12, mmh + 12);
    for (let y = 0; y < SURF_H; y += 2) {
      for (let x = 0; x < SURF_W; x += 2) {
        const tile = surface.tiles[y][x];
        ctx.fillStyle = tile === T_ROCK ? '#22201c' : tile === T_HAZARD ? '#c47b3a' : surface.palette[0];
        ctx.fillRect(mmx + (x / SURF_W) * mmw, mmy + (y / SURF_H) * mmh, mmw / SURF_W * 2, mmh / SURF_H * 2);
      }
    }
    for (const spot of surface.spots) {
      if (spot.site.done) continue;
      ctx.fillStyle = spot.site.kind === 'shard' ? '#ffd76e' : '#6fe3ff';
      ctx.beginPath();
      ctx.arc(mmx + (spot.x / SURF_W) * mmw, mmy + (spot.y / SURF_H) * mmh, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(mmx + (rover.x / surface.width) * mmw, mmy + (rover.y / surface.height) * mmh, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6fe3ff';
    ctx.strokeRect(mmx + (surface.lz.x / surface.width) * mmw - 3, mmy + (surface.lz.y / surface.height) * mmh - 3, 6, 6);

    drawHud(game);
    // Right column: planet card + log.
    panel(952, 72, 320, 252, 'SURFACE OPS');
    text(planet.name, 964, 112, 18, COL.ink, 'left', 700);
    text(`${planet.typeLabel} · ${planet.hazardLabel}`, 964, 134, 12, COL.dim);
    text('ROVER BATTERY', 964, 158, 11, COL.dim, 'left', 700);
    bar(964, 164, 200, 11, rover.battery / 100, rover.battery < 25 ? COL.red : COL.cyan);
    text(`${Math.ceil(rover.battery)}%`, 1172, 174, 12, COL.ink);
    const remaining = surface.spots.filter((s) => !s.site.done).length;
    text(`Sites remaining: ${remaining}`, 964, 196, 13, COL.dim);
    text(`Cargo: ${game.ship.cargo.alloy} alloys · ${game.ship.cargo.crystal} crystals · ${game.ship.cargo.data} data`, 964, 218, 12, COL.dim);
    if (game.nearLander) {
      button(game, 'liftoff', 964, 236, 292, 38, 'Lift off to orbit', true, true);
    } else {
      wrap('Drive to a marked site and press E. Return to the lander to lift off. Hazard ground (glowing) damages the hull.', 964, 238, 290, 12, COL.faint, 16, 3);
    }
    if (game.hazardWarn) text('⚠ HAZARD GROUND — HULL TAKING DAMAGE', 964, 300, 12, COL.red, 'left', 700);
    drawLogPanel(game, 952, 336, 320, 272, 8);
    drawBottomBar(game, 'WASD / arrows drive the rover · E work a site · drive onto the lander to lift off · P pause');
    drawBanner(game);
  }

  // ---- Station ------------------------------------------------------------

  function drawStation(game, t) {
    drawSpaceBackdrop(t);
    const system = game.currentSystem;
    // A docked station: ring, spokes, docked Meridian.
    const cx = 470;
    const cy = 350;
    ctx.strokeStyle = '#9db4d4';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(cx, cy, 120, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(160,190,230,0.5)';
    ctx.beginPath();
    ctx.arc(cx, cy, 128, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 112, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2 + t * 0.05;
      ctx.strokeStyle = '#7e96b8';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 30, cy + Math.sin(a) * 30);
      ctx.lineTo(cx + Math.cos(a) * 116, cy + Math.sin(a) * 116);
      ctx.stroke();
    }
    ctx.lineWidth = 1;
    ctx.fillStyle = '#d7dee9';
    ctx.beginPath();
    ctx.arc(cx, cy, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffb454';
    ctx.fillRect(cx - 30, cy - 4, 60, 8);
    // Windows along the ring.
    ctx.fillStyle = '#ffe9a8';
    for (let i = 0; i < 28; i += 1) {
      const a = (i / 28) * Math.PI * 2 + t * 0.05;
      ctx.fillRect(cx + Math.cos(a) * 120 - 2, cy + Math.sin(a) * 120 - 2, 4, 4);
    }
    drawShip(cx + 150, cy + 96, -0.5, 0.9, 0.12, t);
    text(system.stationName || 'Station', cx, cy + 190, 17, COL.ink, 'center', 700);
    text('Docked. The yard crews are already arguing about your hull.', cx, cy + 214, 12, COL.dim, 'center');

    drawHud(game);
    const ship = game.ship;
    panel(952, 72, 320, 536, 'STATION SERVICES');
    let y = 112;
    text('TRADE', 964, y, 12, COL.accent, 'left', 700);
    y += 6;
    const kinds = Object.keys(CARGO_PRICES);
    text(`${CARGO_LABELS[kinds[0]]} × ${ship.cargo[kinds[0]]} @ ${CARGO_PRICES[kinds[0]]}cr · ${CARGO_LABELS[kinds[1]]} × ${ship.cargo[kinds[1]]} @ ${CARGO_PRICES[kinds[1]]}cr`, 964, y + 14, 11, COL.dim);
    y += 18;
    text(`${CARGO_LABELS[kinds[2]]} × ${ship.cargo[kinds[2]]} @ ${CARGO_PRICES[kinds[2]]}cr`, 964, y + 14, 11, COL.dim);
    y += 20;
    button(game, 'sell', 964, y, 292, 30, 'Sell all cargo', cargoUsed(ship) > 0, cargoUsed(ship) > 0);
    y += 40;
    text('SUPPLIES', 964, y, 12, COL.accent, 'left', 700);
    y += 6;
    button(game, 'fuel10', 964, y, 142, 30, 'Fuel +10 · 10cr', ship.fuel < ship.fuelCap && ship.credits >= 10);
    button(game, 'fuel-fill', 1114, y, 142, 30, 'Fill tanks', ship.fuel < ship.fuelCap && ship.credits > 0);
    y += 36;
    button(game, 'repair10', 964, y, 142, 30, 'Repair +10 · 20cr', ship.hull < ship.hullCap && ship.credits >= 20);
    button(game, 'repair-full', 1114, y, 142, 30, 'Full repair', ship.hull < ship.hullCap && ship.credits > 0);
    y += 42;
    text('UPGRADES', 964, y, 12, COL.accent, 'left', 700);
    y += 4;
    for (const upgrade of UPGRADES) {
      const owned = ship.upgrades[upgrade.id];
      const locked = upgrade.id === 'engine3' && !ship.upgrades.engine;
      text(upgrade.name, 964, y + 13, 12, owned ? COL.green : locked ? COL.faint : COL.ink, 'left', 600);
      if (owned) text('✓ fitted', 1256, y + 13, 11, COL.green, 'right');
      else if (locked) text('needs Mk II', 1256, y + 13, 11, COL.faint, 'right');
      else {
        text(`${upgrade.cost}cr`, 1180, y + 13, 11, COL.dim, 'right');
        button(game, `buy-${upgrade.id}`, 1188, y - 2, 68, 22, 'Buy', ship.credits >= upgrade.cost);
      }
      wrap(upgrade.desc, 964, y + 29, 292, 11, COL.faint, 13, 1);
      y += 44;
    }
    button(game, 'undock', 964, 562, 292, 36, 'Undock', true, true);
    drawBottomBar(game, 'Sell cargo, refuel, repair, upgrade — then undock and keep charting · P pause');
    drawBanner(game);
  }

  // ---- Journal ------------------------------------------------------------

  function drawJournal(game, t) {
    drawSpaceBackdrop(t);
    drawHud(game);
    panel(120, 84, 760, 520, 'EXPEDITION JOURNAL');
    const ship = game.ship;
    text(`Shards ${ship.shards}/${SHARD_TOTAL} · Systems charted ${ship.chartedCount}/${game.galaxy.systems.length} · Landings ${ship.landings} · Discoveries ${ship.discoveries}`, 140, 126, 14, COL.cyan, 'left', 600);
    const perPage = 13;
    const start = clamp(game.journalScroll, 0, Math.max(0, game.log.length - perPage));
    let y = 158;
    for (const entry of game.log.slice(start, start + perPage)) {
      const color = entry.kind === 'discovery' ? '#ffd76e' : entry.kind === 'danger' ? COL.red : COL.dim;
      text(`Sol ${entry.sol}`, 140, y, 12, COL.faint, 'left', 700);
      const used = wrap(entry.text, 200, y, 640, 13, color, 17, 2);
      y += Math.max(1, used) * 17 + 8;
    }
    if (game.log.length > perPage) {
      text(`Entries ${start + 1}–${Math.min(game.log.length, start + perPage)} of ${game.log.length} · wheel / ↑ ↓ scrolls`, 140, 584, 12, COL.faint);
    }
    // Shard tracker.
    panel(900, 84, 340, 240, 'THE SHARD ATLAS');
    let sy = 126;
    for (let i = 0; i < SHARD_TOTAL; i += 1) {
      const got = i < ship.shards;
      ctx.fillStyle = got ? '#ffd76e' : 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      ctx.moveTo(924, sy - 8);
      ctx.lineTo(932, sy);
      ctx.lineTo(924, sy + 8);
      ctx.lineTo(916, sy);
      ctx.closePath();
      ctx.fill();
      text(got ? `Shard ${i + 1} — recovered` : `Shard ${i + 1} — still out there`, 944, sy + 4, 13, got ? COL.ink : COL.faint);
      sy += 26;
    }
    wrap('Recover all five Beacon Shards and bring them home to Home Port. Orbital scans mark vault signatures with a gold ring.', 916, sy + 8, 308, 12, COL.dim, 16, 4);
    panel(900, 340, 340, 264, 'SHIP SYSTEMS');
    let uy = 382;
    for (const upgrade of UPGRADES) {
      text(`${ship.upgrades[upgrade.id] ? '✓' : '·'} ${upgrade.name}`, 916, uy, 13, ship.upgrades[upgrade.id] ? COL.green : COL.faint);
      uy += 24;
    }
    button(game, 'journal-close', 900, 556, 340, 38, 'Close journal (J)', true, true);
    drawBottomBar(game, 'J or ESC closes · the journal is the story of this expedition');
  }

  // ---- Title / pause / end ------------------------------------------------

  function drawTitle(game, t) {
    drawSpaceBackdrop(t);
    // A hero planet and the Meridian crossing it.
    const fakePlanet = { hue: 205, type: 'terran', seedKey: 'title', shard: false, scanned: false, sites: [] };
    drawPlanet(300, 430, 210, fakePlanet, t);
    const sx = 620 + Math.sin(t * 0.4) * 30;
    const sy = 250 + Math.cos(t * 0.3) * 16;
    drawShip(sx, sy, 0.25, 2.1, 0.8, t);
    for (let i = 1; i <= 6; i += 1) {
      ctx.fillStyle = `rgba(255,170,90,${0.3 - i * 0.04})`;
      ctx.beginPath();
      ctx.arc(sx - Math.cos(0.25) * i * 22, sy - Math.sin(0.25) * i * 22, 8 - i, 0, Math.PI * 2);
      ctx.fill();
    }
    text('VOIDCART', 640, 150, 84, COL.ink, 'center', 800);
    text('T H E   S H A R D   A T L A S', 640, 186, 20, COL.accent, 'center', 700);
    panel(700, 230, 500, 300);
    const lines = [
      'Five Beacon Shards sleep in vaults on far worlds.',
      'Chart the sector, land your rover, mine, salvage,',
      'decode — and bring the shards home to Home Port.',
      '',
      'Fuel is the route: every jump is a decision.',
      'Stations sell fuel, repairs and upgrades.',
      'Gas giants can be skimmed. The surface bites.',
      '',
      'MOUSE + KEYS: click stars and planets,',
      'WASD drives the rover, E works a site,',
      'J journal · P pause · M mute.',
    ];
    let y = 268;
    for (const line of lines) {
      text(line, 724, y, 15, COL.dim);
      y += 24;
    }
    const pulse = 0.7 + 0.3 * Math.sin(t * 2.4);
    ctx.save();
    ctx.globalAlpha = pulse;
    text('Press ENTER or click to launch', 640, 620, 22, COL.accent, 'center', 700);
    ctx.restore();
    text(`Sector seed ${game.seed} — add ?seed=N to the address for another sector`, 640, 652, 12, COL.faint, 'center');
  }

  function drawOverlay(game, title, lines, prompt, accent = COL.accent) {
    ctx.fillStyle = 'rgba(3,5,10,0.72)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const w = 620;
    const h = 190 + lines.length * 28;
    const x = (VIEW_W - w) / 2;
    const y = (VIEW_H - h) / 2;
    panel(x, y, w, h);
    text(title, VIEW_W / 2, y + 62, 40, accent, 'center', 800);
    let ly = y + 104;
    for (const line of lines) {
      text(line, VIEW_W / 2, ly, 16, COL.dim, 'center');
      ly += 28;
    }
    text(prompt, VIEW_W / 2, y + h - 30, 16, COL.accent, 'center', 700);
  }

  function draw(game) {
    const t = game.time;
    game.buttons = [];
    game.hotspots = [];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#05070d';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, VIEW_W, VIEW_H);
    ctx.clip();

    switch (game.screen) {
      case 'title':
        drawTitle(game, t);
        break;
      case 'map':
        drawMap(game, t);
        break;
      case 'system':
        drawSystem(game, t);
        break;
      case 'surface':
        drawSurface(game, t);
        break;
      case 'station':
        drawStation(game, t);
        break;
      case 'journal':
        drawJournal(game, t);
        break;
      default:
        drawMap(game, t);
    }

    if (game.paused && game.screen !== 'title') {
      drawOverlay(game, 'PAUSED', ['The Meridian drifts. The sector waits.'], 'P or ESC to resume · T title');
    }
    if (game.screen === 'over') {
      const ship = game.ship;
      const lines = game.endReason === 'destroyed'
        ? ['The Meridian broke apart under a foreign sky.', `Sol ${ship.sol} · ${ship.chartedCount} systems charted · ${ship.shards}/${SHARD_TOTAL} shards`, `Discoveries logged: ${ship.discoveries}`]
        : ['Out of fuel, out of reach. The beacon keeps blinking.', `Sol ${ship.sol} · ${ship.chartedCount} systems charted · ${ship.shards}/${SHARD_TOTAL} shards`, `Discoveries logged: ${ship.discoveries}`];
      drawOverlay(game, 'EXPEDITION LOST', lines, 'ENTER to fly again', COL.red);
    }
    if (game.screen === 'win') {
      const ship = game.ship;
      drawOverlay(
        game,
        'THE ATLAS IS WHOLE',
        [
          'All five Beacon Shards, home at last. The chart sings.',
          `Sol ${ship.sol} · ${ship.chartedCount}/${game.galaxy.systems.length} systems charted · ${ship.landings} landings`,
          `Discoveries logged: ${ship.discoveries} · Science: ${ship.science} · Credits: ${ship.credits}`,
        ],
        'ENTER to fly again',
        '#ffd76e',
      );
    }
    ctx.restore();
  }

  return { draw, view };
}

export { lerp };
