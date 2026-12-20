// terrain.js — the island world: geography data, camera projection and
// all scenery rendering (sea, coast, fields, river, town, lighthouse,
// mountains, runway, clouds, boats, birds).

import { FT_PER_M } from './flight-model.js';

export const WORLD = {
  island: { x: 0, y: 150, rx: 5650, ry: 3950 },
  runway: { x0: -1350, x1: 1350, y: -2350, widthM: 48, altFt: 92, headingDeg: 90 },
  lighthouse: { x: -4520, y: -2050 },
  town: { x: -2750, y: -950 },
  village: { x: 2950, y: 850 },
};

const MOUNTAINS = [
  { x: -950, y: 2650, r: 1750, hFt: 2250 },
  { x: 1350, y: 2950, r: 1550, hFt: 1980 },
  { x: 3450, y: 2150, r: 1250, hFt: 1520 },
  { x: -3350, y: 1750, r: 1150, hFt: 1180 },
];

// Deterministic pseudo-random so the island is identical every flight.
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function insideIsland(x, y, shrink = 1) {
  const dx = (x - WORLD.island.x) / (WORLD.island.rx * shrink);
  const dy = (y - WORLD.island.y) / (WORLD.island.ry * shrink);
  return dx * dx + dy * dy < 1;
}

export function groundHeightFt(x, y) {
  const rw = WORLD.runway;
  if (x > rw.x0 - 260 && x < rw.x1 + 260 && Math.abs(y - rw.y) < 240) return rw.altFt;
  if (!insideIsland(x, y, 0.995)) return 0;                       // sea level
  let h = 105 + Math.max(0, (y + 2000) / 5200) * 260;             // rises to the north
  for (const m of MOUNTAINS) {
    const d2 = (x - m.x) ** 2 + (y - m.y) ** 2;
    h += m.hFt * Math.exp(-d2 / (m.r * m.r * 0.55));
  }
  const edge = 1 - Math.min(1, ((x / WORLD.island.rx) ** 2 +
    ((y - WORLD.island.y) / WORLD.island.ry) ** 2));
  return Math.min(h, 40 + h * Math.min(1, edge * 6));             // fall to the shore
}

export function runwayInfo(p) {
  const rw = WORLD.runway;
  const over = p.x > rw.x0 - 40 && p.x < rw.x1 + 40 && Math.abs(p.y - rw.y) < rw.widthM / 2 + 14;
  const hdg = ((p.heading * 180 / Math.PI) % 360 + 360) % 360;
  let err = Math.abs(hdg - rw.headingDeg);
  if (err > 180) err = 360 - err;
  return { over, centreOffsetM: p.y - rw.y, headingErrorDeg: err };
}

// ---------------------------------------------------------------- camera
// Chase camera: 38 m behind and 30 ft above the plane. World points are
// rotated into (right, forward) camera space, clipped at the near plane,
// then perspective-projected. The caller rotates the canvas by -roll so
// the horizon tilts against the bank.
export function makeCamera(p, W, H) {
  const fx = Math.sin(p.heading), fy = Math.cos(p.heading);
  const rx = Math.cos(p.heading), ry = -Math.sin(p.heading);
  const camX = p.x - fx * 38, camY = p.y - fy * 38;
  const camAltFt = p.altFt + 30;
  const focal = 1010;
  const cx = W / 2;
  const horizonY = H * 0.405 + p.pitch * 560;
  function toCam(x, y, altFt) {
    const dx = x - camX, dy = y - camY;
    return {
      r: dx * rx + dy * ry,
      f: dx * fx + dy * fy,
      z: (altFt - camAltFt) / FT_PER_M,
    };
  }
  function projectCam(c) {
    const s = focal / Math.max(1, c.f);
    return { sx: cx + c.r * s, sy: horizonY - c.z * s, scale: s, fwd: c.f };
  }
  function project(x, y, altFt) {
    const c = toCam(x, y, altFt);
    if (c.f < 8) return null;
    return projectCam(c);
  }
  // Clip a polygon (array of [x,y,altFt]) against f >= 34 m, then project.
  function polyPath(ctx, pts) {
    let poly = pts.map(([x, y, a]) => toCam(x, y, a));
    const clipped = [];
    for (let i = 0; i < poly.length; i++) {
      const cur = poly[i], prev = poly[(i + poly.length - 1) % poly.length];
      const curIn = cur.f >= 34, prevIn = prev.f >= 34;
      if (curIn !== prevIn) {
        const t = (34 - prev.f) / (cur.f - prev.f);
        clipped.push({ r: prev.r + (cur.r - prev.r) * t, f: 34, z: prev.z + (cur.z - prev.z) * t });
      }
      if (curIn) clipped.push(cur);
    }
    poly = clipped;
    if (poly.length < 3) return false;
    ctx.beginPath();
    poly.forEach((c, i) => {
      const s = projectCam(c);
      if (i === 0) ctx.moveTo(s.sx, s.sy); else ctx.lineTo(s.sx, s.sy);
    });
    ctx.closePath();
    return true;
  }
  // Projected thick line between two world points; width in metres.
  function groundLine(ctx, x0, y0, x1, y1, altFt, widthM, colour) {
    let a = toCam(x0, y0, altFt), b = toCam(x1, y1, altFt);
    if (a.f < 55 && b.f < 55) return;
    // clip the segment against the near plane so width cannot explode
    if (a.f < 55 || b.f < 55) {
      const t = (55 - a.f) / (b.f - a.f);
      const mid = { r: a.r + (b.r - a.r) * t, f: 55, z: a.z + (b.z - a.z) * t };
      if (a.f < 55) a = mid; else b = mid;
    }
    const pa = projectCam(a);
    const pb = projectCam(b);
    ctx.strokeStyle = colour;
    ctx.lineWidth = Math.min(110, Math.max(1, widthM * (pa.scale + pb.scale) / 2));
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(pa.sx, pa.sy); ctx.lineTo(pb.sx, pb.sy); ctx.stroke();
  }
  return { project, polyPath, groundLine, horizonY, cx, focal, camX, camY, camAltFt };
}

// ---------------------------------------------------------------- scenery data
const FIELDS = (() => {
  const rand = rng(7101);
  const palette = ['#7fae4c', '#93bd55', '#c9b458', '#6da244', '#a8c46a', '#d9c26a', '#5f9c52'];
  const out = [];
  for (let i = 0; i < 46; i++) {
    const x = -4600 + rand() * 9200, y = -3200 + rand() * 6100;
    if (!insideIsland(x, y, 0.88)) continue;
    if (Math.abs(y - WORLD.runway.y) < 420) continue;
    const w = 620 + rand() * 1050, d = 460 + rand() * 820, a = (rand() - 0.5) * 0.7;
    const c = Math.cos(a), s = Math.sin(a);
    const corners = [[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]]
      .map(([lx, ly]) => [x + lx * c - ly * s, y + lx * s + ly * c]);
    out.push({ corners, colour: palette[i % palette.length] });
  }
  return out;
})();

const BUILDINGS = (() => {
  const rand = rng(4242);
  const walls = ['#f3e5cf', '#e8d3b0', '#f7efe2', '#dfc9a8', '#e9e2d4', '#f0dcc0'];
  const roofs = ['#b5523c', '#9c4634', '#c26147', '#8a5a44', '#a34a38'];
  const out = [];
  const addTown = (cx, cy, cols, rows, spacing) => {
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      if (rand() < 0.16) continue;
      out.push({
        x: cx + (i - cols / 2) * spacing + (rand() - 0.5) * 40,
        y: cy + (j - rows / 2) * spacing + (rand() - 0.5) * 40,
        w: 46 + rand() * 42, d: 46 + rand() * 42,
        hFt: 55 + rand() * (rand() < 0.12 ? 330 : 130),
        wall: walls[(rand() * walls.length) | 0],
        roof: roofs[(rand() * roofs.length) | 0],
        seed: rand(),
      });
    }
  };
  addTown(WORLD.town.x, WORLD.town.y, 11, 8, 165);
  addTown(WORLD.village.x, WORLD.village.y, 7, 5, 175);
  // harbour sheds + church tower in the main town
  out.push({ x: WORLD.town.x - 780, y: WORLD.town.y - 620, w: 150, d: 70, hFt: 80, wall: '#d8cdb8', roof: '#7a6a58', seed: 0.3 });
  out.push({ x: WORLD.town.x + 120, y: WORLD.town.y + 260, w: 60, d: 60, hFt: 430, wall: '#f7efe2', roof: '#5d7d8c', seed: 0.7 });
  return out;
})();

const TREES = (() => {
  const rand = rng(9911);
  const out = [];
  for (let i = 0; i < 900 && out.length < 340; i++) {
    const x = -5200 + rand() * 10400, y = -3600 + rand() * 7200;
    if (!insideIsland(x, y, 0.93)) continue;
    if (Math.abs(y - WORLD.runway.y) < 330 && Math.abs(x) < 1900) continue;
    if (Math.hypot(x - WORLD.town.x, y - WORLD.town.y) < 1050) continue;
    out.push({ x, y, s: 0.7 + rand() * 0.9, tone: rand() });
  }
  return out;
})();

const CLOUDS = (() => {
  const rand = rng(5150);
  return Array.from({ length: 30 }, () => ({
    x: -9000 + rand() * 18000, y: -8000 + rand() * 16000,
    altFt: 2700 + rand() * 1700, r: 260 + rand() * 420, drift: 2 + rand() * 3,
  }));
})();

const RIVER = [[700, 3100], [950, 2350], [760, 1600], [1150, 850], [1450, 80],
  [1300, -700], [1650, -1500], [1850, -2350], [2050, -3300]];
const ROAD = [[WORLD.town.x, WORLD.town.y], [-1900, -1500], [-1200, -2100],
  [0, -2620], [1500, -2300], [2300, -900], [WORLD.village.x, WORLD.village.y]];

function ellipsePts(cx, cy, rx, ry, altFt, n = 72) {
  return Array.from({ length: n }, (_, i) => {
    const a = i / n * Math.PI * 2;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, altFt];
  });
}

// ---------------------------------------------------------------- drawing
export function drawSky(ctx, W, H, horizonY, time) {
  const g = ctx.createLinearGradient(0, 0, 0, Math.max(1, horizonY + 160));
  g.addColorStop(0, '#2e6db4'); g.addColorStop(0.45, '#6fa8dc');
  g.addColorStop(0.78, '#bcd9ef'); g.addColorStop(1, '#f6d9a8');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // sun with warm halo, upper right
  const sx = W * 0.79, sy = H * 0.16;
  const halo = ctx.createRadialGradient(sx, sy, 4, sx, sy, 190);
  halo.addColorStop(0, 'rgba(255,246,200,0.95)');
  halo.addColorStop(0.18, 'rgba(255,224,150,0.55)');
  halo.addColorStop(1, 'rgba(255,224,150,0)');
  ctx.fillStyle = halo; ctx.fillRect(sx - 200, sy - 200, 400, 400);
  ctx.fillStyle = '#fff6d8';
  ctx.beginPath(); ctx.arc(sx, sy, 30, 0, Math.PI * 2); ctx.fill();
  // distant headland silhouettes on the horizon
  ctx.fillStyle = 'rgba(90,125,160,0.35)';
  ctx.beginPath();
  ctx.moveTo(0, horizonY + 4);
  for (let x = 0; x <= W; x += 64) {
    ctx.lineTo(x, horizonY - 8 - 26 * Math.abs(Math.sin(x * 0.004 + 1.7)));
  }
  ctx.lineTo(W, horizonY + 4); ctx.closePath(); ctx.fill();
}

export function drawWorld(ctx, cam, p, time, W, H) {
  // sea: everything below the horizon, then sparkle
  const sea = ctx.createLinearGradient(0, cam.horizonY - 40, 0, H + 300);
  sea.addColorStop(0, '#3d7cae'); sea.addColorStop(0.35, '#2b6ea3');
  sea.addColorStop(1, '#1d5a8c');
  ctx.fillStyle = sea;
  ctx.fillRect(-W, cam.horizonY, W * 3, H * 2);
  drawWaveSparkle(ctx, cam, p, time);

  const I = WORLD.island;
  // sandy shore, then green island body with a soft cliff edge
  if (cam.polyPath(ctx, ellipsePts(I.x, I.y, I.rx * 1.045, I.ry * 1.06, 26))) {
    ctx.fillStyle = '#e8d49a'; ctx.fill();
  }
  if (cam.polyPath(ctx, ellipsePts(I.x, I.y, I.rx, I.ry, 74))) {
    const g = ctx.createLinearGradient(0, cam.horizonY, 0, H);
    g.addColorStop(0, '#79a854'); g.addColorStop(1, '#4e7d3a');
    ctx.fillStyle = g; ctx.fill();
  }
  // farm fields
  for (const f of FIELDS) {
    if (cam.polyPath(ctx, f.corners.map(([x, y]) => [x, y, 96]))) {
      ctx.fillStyle = f.colour; ctx.fill();
      ctx.strokeStyle = 'rgba(70,90,40,0.35)'; ctx.lineWidth = 1; ctx.stroke();
    }
  }
  // river
  for (let i = 0; i < RIVER.length - 1; i++) {
    cam.groundLine(ctx, RIVER[i][0], RIVER[i][1], RIVER[i+1][0], RIVER[i+1][1], 104, 95, '#4d93c4');
    cam.groundLine(ctx, RIVER[i][0], RIVER[i][1], RIVER[i+1][0], RIVER[i+1][1], 106, 46, '#6fb2d8');
  }
  // road
  for (let i = 0; i < ROAD.length - 1; i++) {
    cam.groundLine(ctx, ROAD[i][0], ROAD[i][1], ROAD[i+1][0], ROAD[i+1][1], 108, 15, '#8d8d90');
  }
  drawRunway(ctx, cam, time);
  for (const m of MOUNTAINS) drawMountain(ctx, cam, m);
  drawTrees(ctx, cam, p);
  drawBuildings(ctx, cam, p, time);
  drawLighthouse(ctx, cam, time);
  drawBoats(ctx, cam, time);
  drawClouds(ctx, cam, time, W);
  drawBirds(ctx, cam, p, time);
}

function drawWaveSparkle(ctx, cam, p, time) {
  ctx.strokeStyle = 'rgba(220,240,255,0.5)';
  ctx.lineCap = 'round';
  const cell = 420;
  const gx = Math.floor(p.x / cell), gy = Math.floor(p.y / cell);
  for (let i = -9; i <= 9; i++) for (let j = -2; j <= 13; j++) {
    const wx = (gx + i) * cell + ((i * 137 + j * 61) % 200);
    const wy = (gy + j) * cell + ((i * 71 + j * 149) % 200);
    if (insideIsland(wx, wy, 1.02)) continue;
    const s = cam.project(wx, wy, 4);
    if (!s || s.fwd > 9000) continue;
    const len = Math.max(2, 46 * s.scale);
    const wob = Math.sin(time * 1.6 + wx * 0.01 + wy * 0.013) * len * 0.2;
    ctx.lineWidth = Math.max(1, 3.2 * s.scale);
    ctx.globalAlpha = Math.min(0.75, s.scale * 2.4);
    ctx.beginPath();
    ctx.moveTo(s.sx - len / 2 + wob, s.sy);
    ctx.lineTo(s.sx + len / 2 + wob, s.sy);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawMountain(ctx, cam, m) {
  const baseAlt = 130;
  const peak = cam.project(m.x, m.y, baseAlt + m.hFt);
  if (!peak || peak.fwd > 26000 || peak.sx < -380 || peak.sx > 1660) return;
  const facets = 9;
  for (let i = 0; i < facets; i++) {
    const a0 = i / facets * Math.PI * 2, a1 = (i + 1) / facets * Math.PI * 2;
    const pts = [
      [m.x + Math.cos(a0) * m.r, m.y + Math.sin(a0) * m.r * 0.82, baseAlt],
      [m.x + Math.cos(a1) * m.r, m.y + Math.sin(a1) * m.r * 0.82, baseAlt],
      [m.x, m.y, baseAlt + m.hFt],
    ];
    if (!cam.polyPath(ctx, pts)) continue;
    const shade = 0.5 + 0.5 * Math.cos(a0 + 0.9);
    ctx.fillStyle = `rgb(${86 + shade * 52 | 0},${112 + shade * 46 | 0},${84 + shade * 34 | 0})`;
    ctx.fill();
  }
  // snow cap: smaller cone near the summit
  for (let i = 0; i < facets; i++) {
    const a0 = i / facets * Math.PI * 2, a1 = (i + 1) / facets * Math.PI * 2;
    const r = m.r * 0.30, alt = baseAlt + m.hFt * 0.70;
    const pts = [
      [m.x + Math.cos(a0) * r, m.y + Math.sin(a0) * r * 0.82, alt],
      [m.x + Math.cos(a1) * r, m.y + Math.sin(a1) * r * 0.82, alt],
      [m.x, m.y, baseAlt + m.hFt],
    ];
    if (cam.polyPath(ctx, pts)) { ctx.fillStyle = '#f4f8fb'; ctx.fill(); }
  }
}

function drawTrees(ctx, cam, p) {
  const sorted = TREES
    .map(t => ({ t, d: Math.hypot(t.x - p.x, t.y - p.y) }))
    .filter(o => o.d < 6200)
    .sort((a, b) => b.d - a.d);
  for (const { t } of sorted) {
    const base = cam.project(t.x, t.y, groundHeightFt(t.x, t.y));
    if (!base || base.fwd < 55 || Math.abs(base.sx - 640) > 980) continue;
    const h = Math.min(96, 46 * t.s * base.scale);
    if (h < 2.5) continue;
    ctx.fillStyle = '#5a4630';
    ctx.fillRect(base.sx - h * 0.05, base.sy - h * 0.32, h * 0.1, h * 0.32);
    ctx.fillStyle = t.tone < 0.5 ? '#2f6b34' : '#3c7f3a';
    ctx.beginPath();
    ctx.moveTo(base.sx, base.sy - h);
    ctx.lineTo(base.sx - h * 0.34, base.sy - h * 0.22);
    ctx.lineTo(base.sx + h * 0.34, base.sy - h * 0.22);
    ctx.closePath(); ctx.fill();
  }
}

function drawBuildings(ctx, cam, p, time) {
  const sorted = BUILDINGS
    .map(b => ({ b, d: Math.hypot(b.x - p.x, b.y - p.y) }))
    .filter(o => o.d < 9800)
    .sort((a, b) => b.d - a.d);
  for (const { b } of sorted) {
    const gAlt = 112;
    const hw = b.w / 2, hd = b.d / 2;
    const corners = [[-hw,-hd],[hw,-hd],[hw,hd],[-hw,hd]];
    // side faces
    for (let i = 0; i < 4; i++) {
      const [x0, y0] = corners[i], [x1, y1] = corners[(i + 1) % 4];
      const pts = [
        [b.x + x0, b.y + y0, gAlt], [b.x + x1, b.y + y1, gAlt],
        [b.x + x1, b.y + y1, gAlt + b.hFt], [b.x + x0, b.y + y0, gAlt + b.hFt],
      ];
      if (!cam.polyPath(ctx, pts)) continue;
      ctx.fillStyle = i % 2 ? shade(b.wall, 0.82) : b.wall;
      ctx.fill();
      // lit windows on the two camera-facing-ish faces
      if (i === 0 || i === 3) drawWindows(ctx, cam, b, x0, y0, x1, y1, gAlt, time);
    }
    // roof
    const roofPts = corners.map(([x, y]) => [b.x + x * 1.06, b.y + y * 1.06, gAlt + b.hFt]);
    if (cam.polyPath(ctx, roofPts)) { ctx.fillStyle = b.roof; ctx.fill(); }
  }
}

function drawWindows(ctx, cam, b, x0, y0, x1, y1, gAlt, time) {
  const cols = 3, rows = Math.max(1, Math.min(7, Math.round(b.hFt / 62)));
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    const lit = ((b.seed * 97 + c * 13 + r * 29) % 1) < 0.62;
    if (!lit) continue;
    const t0 = (c + 0.22) / cols, t1 = (c + 0.78) / cols;
    const a0 = gAlt + b.hFt * (r + 0.25) / rows;
    const a1 = gAlt + b.hFt * (r + 0.72) / rows;
    const pts = [
      [b.x + x0 + (x1 - x0) * t0, b.y + y0 + (y1 - y0) * t0, a0],
      [b.x + x0 + (x1 - x0) * t1, b.y + y0 + (y1 - y0) * t1, a0],
      [b.x + x0 + (x1 - x0) * t1, b.y + y0 + (y1 - y0) * t1, a1],
      [b.x + x0 + (x1 - x0) * t0, b.y + y0 + (y1 - y0) * t0, a1],
    ];
    if (cam.polyPath(ctx, pts)) {
      ctx.fillStyle = 'rgba(255,214,120,0.92)'; ctx.fill();
    }
  }
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, (n >> 16) * f) | 0;
  const g = Math.min(255, ((n >> 8) & 255) * f) | 0;
  const b = Math.min(255, (n & 255) * f) | 0;
  return `rgb(${r},${g},${b})`;
}

function drawLighthouse(ctx, cam, time) {
  const L = WORLD.lighthouse;
  const base = cam.project(L.x, L.y, 60);
  if (!base || base.fwd > 16000) return;
  const top = cam.project(L.x, L.y, 60 + 300);
  if (!top) return;
  const wBase = Math.max(2, 34 * base.scale), wTop = Math.max(1.4, 20 * top.scale);
  const stripes = 5;
  for (let i = 0; i < stripes; i++) {
    const t0 = i / stripes, t1 = (i + 1) / stripes;
    const y0 = base.sy + (top.sy - base.sy) * t0;
    const y1 = base.sy + (top.sy - base.sy) * t1;
    const w0 = wBase + (wTop - wBase) * t0, w1 = wBase + (wTop - wBase) * t1;
    ctx.fillStyle = i % 2 ? '#c23b2e' : '#f6f1e6';
    ctx.beginPath();
    ctx.moveTo(base.sx - w0 / 2, y0); ctx.lineTo(base.sx + w0 / 2, y0);
    ctx.lineTo(base.sx + w1 / 2, y1); ctx.lineTo(base.sx - w1 / 2, y1);
    ctx.closePath(); ctx.fill();
  }
  // lamp room + rotating beam
  ctx.fillStyle = '#2c3540';
  ctx.fillRect(top.sx - wTop * 0.62, top.sy - wTop * 0.9, wTop * 1.24, wTop * 0.9);
  const glow = ctx.createRadialGradient(top.sx, top.sy - wTop * 0.45, 1, top.sx, top.sy - wTop * 0.45, wTop * 3.4);
  glow.addColorStop(0, 'rgba(255,240,170,0.95)'); glow.addColorStop(1, 'rgba(255,240,170,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(top.sx, top.sy - wTop * 0.45, wTop * 3.4, 0, Math.PI * 2); ctx.fill();
  const beamA = time * 0.55;
  ctx.fillStyle = 'rgba(255,242,180,0.16)';
  ctx.beginPath();
  ctx.moveTo(top.sx, top.sy - wTop * 0.45);
  ctx.lineTo(top.sx + Math.cos(beamA) * 420 * top.scale * 8, top.sy - wTop * 0.45 + Math.sin(beamA) * 60 * top.scale * 8 - 30);
  ctx.lineTo(top.sx + Math.cos(beamA) * 420 * top.scale * 8, top.sy - wTop * 0.45 + Math.sin(beamA) * 60 * top.scale * 8 + 30);
  ctx.closePath(); ctx.fill();
}

export function drawRunway(ctx, cam, time) {
  const rw = WORLD.runway, hw = rw.widthM / 2;
  // apron + asphalt strip
  if (cam.polyPath(ctx, [[rw.x0 - 130, rw.y - 130, rw.altFt - 4], [rw.x1 + 130, rw.y - 130, rw.altFt - 4],
    [rw.x1 + 130, rw.y + 130, rw.altFt - 4], [rw.x0 - 130, rw.y + 130, rw.altFt - 4]])) {
    ctx.fillStyle = '#6f9a4e'; ctx.fill();
  }
  if (cam.polyPath(ctx, [[rw.x0, rw.y - hw, rw.altFt], [rw.x1, rw.y - hw, rw.altFt],
    [rw.x1, rw.y + hw, rw.altFt], [rw.x0, rw.y + hw, rw.altFt]])) {
    ctx.fillStyle = '#3c4148'; ctx.fill();
  }
  // edge lines + centreline dashes
  cam.groundLine(ctx, rw.x0, rw.y - hw + 2, rw.x1, rw.y - hw + 2, rw.altFt + 2, 1.6, '#f2f2ee');
  cam.groundLine(ctx, rw.x0, rw.y + hw - 2, rw.x1, rw.y + hw - 2, rw.altFt + 2, 1.6, '#f2f2ee');
  for (let x = rw.x0 + 90; x < rw.x1 - 60; x += 130) {
    cam.groundLine(ctx, x, rw.y, x + 62, rw.y, rw.altFt + 2, 2.2, '#f7f7f2');
  }
  // threshold piano keys at the 09 end (west)
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    cam.groundLine(ctx, rw.x0 + 18, rw.y + i * 6.4, rw.x0 + 92, rw.y + i * 6.4, rw.altFt + 2, 3.4, '#ffffff');
  }
  // touchdown zone marks
  for (const dx of [300, 430]) for (const s of [-1, 1]) {
    cam.groundLine(ctx, rw.x0 + dx, rw.y + s * 11, rw.x0 + dx + 70, rw.y + s * 11, rw.altFt + 2, 4, '#ffffff');
  }
  // edge lights + threshold greens, gently pulsing
  const pulse = 0.75 + 0.25 * Math.sin(time * 3);
  for (let x = rw.x0; x <= rw.x1; x += 150) {
    for (const s of [-1, 1]) {
      const pt = cam.project(x, rw.y + s * (hw + 7), rw.altFt + 8);
      if (!pt || pt.fwd < 25) continue;
      ctx.fillStyle = `rgba(255,226,150,${pulse})`;
      ctx.beginPath(); ctx.arc(pt.sx, pt.sy, Math.min(6, Math.max(1.2, 3.4 * pt.scale)), 0, Math.PI * 2); ctx.fill();
    }
  }
  for (let i = -3; i <= 3; i++) {
    const pt = cam.project(rw.x0 - 6, rw.y + i * 7, rw.altFt + 8);
    if (!pt || pt.fwd < 25) continue;
    ctx.fillStyle = '#37e08b';
    ctx.beginPath(); ctx.arc(pt.sx, pt.sy, Math.max(1.4, 4 * pt.scale), 0, Math.PI * 2); ctx.fill();
  }
  // PAPI glide lights beside the touchdown zone (2 white 2 red = on glide)
  for (let i = 0; i < 4; i++) {
    const pt = cam.project(rw.x0 + 330, rw.y - hw - 26 - i * 13, rw.altFt + 10);
    if (!pt || pt.fwd < 25) continue;
    ctx.fillStyle = i < 2 ? '#ffffff' : '#ff4b3e';
    ctx.beginPath(); ctx.arc(pt.sx, pt.sy, Math.max(1.6, 5 * pt.scale), 0, Math.PI * 2); ctx.fill();
  }
  // approach light row west of the threshold, guiding finals in
  for (let d = 90; d <= 630; d += 90) {
    const pt = cam.project(rw.x0 - d, rw.y, rw.altFt + 14);
    if (!pt || pt.fwd < 130) continue;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(pt.sx, pt.sy, Math.min(7, Math.max(1.6, 5.2 * pt.scale)), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.arc(pt.sx, pt.sy, Math.min(15, Math.max(3, 11 * pt.scale)), 0, Math.PI * 2); ctx.fill();
  }
  // windsock near the apron
  const sockBase = cam.project(rw.x0 + 240, rw.y + 150, rw.altFt);
  const sockTop = cam.project(rw.x0 + 240, rw.y + 150, rw.altFt + 95);
  if (sockBase && sockTop && sockBase.fwd > 30) {
    ctx.strokeStyle = '#e8e8e8'; ctx.lineWidth = Math.max(1, 2.4 * sockBase.scale);
    ctx.beginPath(); ctx.moveTo(sockBase.sx, sockBase.sy); ctx.lineTo(sockTop.sx, sockTop.sy); ctx.stroke();
    const flut = Math.sin(time * 5) * 4 * sockTop.scale;
    ctx.fillStyle = '#f07f2e';
    ctx.beginPath();
    ctx.moveTo(sockTop.sx, sockTop.sy);
    ctx.lineTo(sockTop.sx + Math.min(64, 62 * sockTop.scale), sockTop.sy + Math.min(10, 7 * sockTop.scale) + flut);
    ctx.lineTo(sockTop.sx, sockTop.sy + Math.min(18, 15 * sockTop.scale));
    ctx.closePath(); ctx.fill();
  }
}

function drawBoats(ctx, cam, time) {
  const boats = [
    { x: -3900, y: -3300, a: 0.7 }, { x: 2600, y: -3900, a: -0.4 },
    { x: -5600, y: 400, a: 1.4 }, { x: 4800, y: -1800, a: 2.4 },
  ];
  for (const b of boats) {
    const s = cam.project(b.x + Math.sin(b.a) * time * 6 % 300, b.y + Math.cos(b.a) * time * 6 % 300, 10);
    if (!s || s.fwd < 60 || s.fwd > 12000) continue;
    const w = Math.max(3, 90 * s.scale), h = Math.max(2, 26 * s.scale);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';               // wake
    ctx.beginPath();
    ctx.moveTo(s.sx, s.sy); ctx.lineTo(s.sx - w * 1.5, s.sy + h * 0.7);
    ctx.lineTo(s.sx - w * 1.5, s.sy - h * 0.1); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f4f1e8';
    ctx.beginPath();
    ctx.moveTo(s.sx - w / 2, s.sy); ctx.lineTo(s.sx + w / 2, s.sy - h * 0.25);
    ctx.lineTo(s.sx + w * 0.32, s.sy - h); ctx.lineTo(s.sx - w * 0.36, s.sy - h);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c23b2e';
    ctx.fillRect(s.sx - w * 0.1, s.sy - h * 1.55, w * 0.2, h * 0.6);
  }
}

function drawClouds(ctx, cam, time, W) {
  for (const c of CLOUDS) {
    const x = c.x + (time * c.drift) % 4000;
    const s = cam.project(x, c.y, c.altFt);
    if (!s || s.fwd < 120 || s.fwd > 30000) continue;
    const r = Math.min(165, c.r * s.scale);
    if (r < 6 || s.sx < -r * 2.4 || s.sx > W + r * 2.4) continue;
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    for (const [ox, oy, orr] of [[0, 0, 1], [-0.85, 0.16, 0.72], [0.85, 0.14, 0.78], [-0.35, -0.3, 0.66], [0.42, -0.26, 0.6]]) {
      ctx.beginPath();
      ctx.ellipse(s.sx + ox * r, s.sy + oy * r * 0.55, r * orr, r * orr * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(190,205,225,0.35)';
    ctx.beginPath();
    ctx.ellipse(s.sx, s.sy + r * 0.30, r * 1.25, r * 0.30, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBirds(ctx, cam, p, time) {
  ctx.strokeStyle = 'rgba(35,50,70,0.8)';
  ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const a = time * 0.05 + i * 0.9;
    const bx = p.x + Math.sin(a) * (900 + i * 130);
    const by = p.y + Math.cos(a * 1.3) * (900 + i * 110);
    const s = cam.project(bx, by, p.altFt + 260 + Math.sin(time + i) * 40);
    if (!s || s.fwd < 80) continue;
    const w = Math.max(3, 26 * s.scale);
    const flap = Math.sin(time * 7 + i * 1.7) * w * 0.45;
    ctx.beginPath();
    ctx.moveTo(s.sx - w, s.sy + flap);
    ctx.quadraticCurveTo(s.sx - w * 0.4, s.sy - w * 0.3, s.sx, s.sy);
    ctx.quadraticCurveTo(s.sx + w * 0.4, s.sy - w * 0.3, s.sx + w, s.sy + flap);
    ctx.stroke();
  }
}
