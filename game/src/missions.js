// missions.js — the air-tour route: six glowing rings around the island,
// then a graded runway landing. Ring rendering, pass detection, scoring.

import { FT_PER_M } from './flight-model.js';

// Ring centres (metres / feet) with the heading you should fly through on.
export const RINGS = [
  { x: -3050, y: -1750, altFt: 1150, name: 'Harbour Gate', note: 'over the harbour, town on your left' },
  { x: -1150, y: -250, altFt: 1650, name: 'River Bend', note: 'follow the river inland' },
  { x: 250, y: 1450, altFt: 2600, name: 'High Pass', note: 'climb between the peaks' },
  { x: 2650, y: 1550, altFt: 1900, name: 'Village Loop', note: 'bank right over the village' },
  { x: 3350, y: -650, altFt: 1250, name: 'East Shore', note: 'down the sunny east coast' },
  { x: 700, y: -2350, altFt: 780, name: 'Finals Gate', note: 'line up with runway 09' },
];
export const RING_RADIUS_M = 88;

export function createMission() {
  return {
    stage: 'rings',            // 'rings' -> 'landing' -> 'done'
    ringIndex: 0,
    ringsPassed: 0,
    ringTimes: [],
    score: 0,
    messages: [],              // { text, until } floating score popups
    startedAt: 0,
    elapsed: 0,
    landing: null,             // grading record once touched down for good
    touchAndGo: 0,
  };
}

export function currentTarget(m) {
  if (m.stage === 'rings') return RINGS[m.ringIndex];
  return { x: -650, y: -2350, altFt: 92, name: 'Runway 09', note: 'land heading east, gear down' };
}

export function targetDistanceM(p, t) {
  const dx = t.x - p.x, dy = t.y - p.y;
  const dzM = (t.altFt - p.altFt) / FT_PER_M;
  return Math.hypot(dx, dy, dzM);
}

// Bearing of target relative to nose, radians: 0 ahead, + right.
export function targetBearing(p, t) {
  const world = Math.atan2(t.x - p.x, t.y - p.y);
  let rel = world - p.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  return rel;
}

// Called every step; returns 'ring' | 'finals' | null when progress is made.
export function updateMission(m, p, now) {
  m.elapsed = now - m.startedAt;
  m.messages = m.messages.filter(msg => msg.until > now);
  if (m.stage !== 'rings') return null;
  const ring = RINGS[m.ringIndex];
  if (targetDistanceM(p, ring) < RING_RADIUS_M) {
    const centred = Math.max(0, 1 - targetDistanceM(p, ring) / RING_RADIUS_M);
    const gained = 600 + Math.round(centred * 400);
    m.score += gained;
    m.ringsPassed++;
    m.ringTimes.push(m.elapsed);
    m.messages.push({ text: `RING ${m.ringsPassed}/6  +${gained}`, until: now + 2.4 });
    m.ringIndex++;
    if (m.ringIndex >= RINGS.length) {
      m.stage = 'landing';
      m.messages.push({ text: 'ALL RINGS CLEAR — LAND ON RUNWAY 09', until: now + 3.4 });
      return 'finals';
    }
    return 'ring';
  }
  return null;
}

// Grade a touchdown. td comes from flight-model's touchdown event.
export function gradeLanding(td) {
  const sink = Math.max(0, td.sinkFpm);
  const sinkScore = Math.max(0, 100 - Math.max(0, sink - 130) / 4.2);
  const speedScore = Math.max(0, 100 - Math.abs(td.speedKt - 68) * 2.6);
  const centreScore = Math.max(0, 100 - Math.abs(td.centreOffsetM) * 3.4);
  const headingScore = Math.max(0, 100 - td.headingErrorDeg * 6);
  const total = Math.round(
    sinkScore * 0.38 + speedScore * 0.24 + centreScore * 0.24 + headingScore * 0.14);
  let grade, verdict;
  if (total >= 88) { grade = 'S'; verdict = 'Butter. The passengers applaud.'; }
  else if (total >= 74) { grade = 'A'; verdict = 'A smooth, professional arrival.'; }
  else if (total >= 58) { grade = 'B'; verdict = 'Firm but fair — everyone walks away smiling.'; }
  else if (total >= 40) { grade = 'C'; verdict = 'A thump. The gear legs file a complaint.'; }
  else { grade = 'D'; verdict = 'Any landing you walk away from…'; }
  return {
    total, grade, verdict,
    sinkFpm: Math.round(sink), speedKt: Math.round(td.speedKt),
    centreOffsetM: Math.round(td.centreOffsetM),
    sinkScore: Math.round(sinkScore), speedScore: Math.round(speedScore),
    centreScore: Math.round(centreScore), headingScore: Math.round(headingScore),
  };
}

export function finalScore(m, p) {
  const fuelBonus = Math.round(p.fuel * 9);
  const hullBonus = Math.round(p.hull * 7);
  const timeBonus = Math.max(0, Math.round(2400 - m.elapsed * 5));
  const landingPoints = m.landing ? m.landing.total * 22 : 0;
  return {
    rings: m.score, landing: landingPoints,
    fuel: fuelBonus, hull: hullBonus, time: timeBonus,
    total: m.score + landingPoints + fuelBonus + hullBonus + timeBonus,
  };
}

// Draw all rings. The next ring is a big pulsing gold torus with a label;
// later rings are faint cyan, passed ones fade out green.
export function drawRings(ctx, cam, m, p, time, W, H) {
  // far rings first
  const order = RINGS.map((r, i) => ({ r, i, d: targetDistanceM(p, r) }))
    .sort((a, b) => b.d - a.d);
  for (const { r, i } of order) {
    const isNext = m.stage === 'rings' && i === m.ringIndex;
    const passed = i < m.ringIndex;
    if (passed && m.stage !== 'rings') continue;
    drawOneRing(ctx, cam, r, isNext, passed, time);
  }
  // off-screen / distance arrow for the current target
  const t = currentTarget(m);
  const s = cam.project(t.x, t.y, t.altFt);
  const dist = targetDistanceM(p, t);
  const bearing = targetBearing(p, t);
  ctx.save();
  ctx.textAlign = 'center';
  if (s && s.sx > 60 && s.sx < W - 60 && s.sy > 90 && s.sy < H - 190) {
    // distance tag above the target
    const label = `${t.name}  ${(dist / 1000).toFixed(1)} km`;
    ctx.font = 'bold 21px Arial';
    const w = ctx.measureText(label).width + 26;
    ctx.fillStyle = 'rgba(8,26,44,0.72)';
    roundRect(ctx, s.sx - w / 2, s.sy - RING_RADIUS_M * s.scale - 52, w, 32, 9);
    ctx.fill();
    ctx.fillStyle = '#ffd75e';
    ctx.fillText(label, s.sx, s.sy - RING_RADIUS_M * s.scale - 29);
  } else {
    // edge arrow pointing toward the target
    const cx = W / 2, cy = H * 0.44;
    const ang = bearing - Math.PI / 2;               // screen angle, 0 = right
    const ex = cx + Math.cos(ang) * (W * 0.40);
    const ey = cy + Math.sin(ang) * (H * 0.30);
    ctx.translate(ex, ey);
    ctx.rotate(ang);
    ctx.fillStyle = '#ffd75e';
    ctx.strokeStyle = 'rgba(90,60,0,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(30, 0); ctx.lineTo(-14, -17); ctx.lineTo(-4, 0); ctx.lineTo(-14, 17);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.rotate(-ang);
    ctx.font = 'bold 19px Arial';
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 5;
    ctx.fillText(`${(dist / 1000).toFixed(1)} km`, 0, 40);
  }
  ctx.restore();
}

function drawOneRing(ctx, cam, r, isNext, passed, time) {
  // Ring plane faces the route direction: approximate with a billboard
  // circle whose radius comes from perspective scale — reads perfectly
  // from the chase view and stays stable while banking.
  const centre = cam.project(r.x, r.y, r.altFt);
  if (!centre || centre.fwd < 26) return;
  const radius = RING_RADIUS_M * centre.scale;
  if (radius < 3) return;
  const pulse = isNext ? 1 + Math.sin(time * 4.2) * 0.045 : 1;
  ctx.save();
  if (isNext) {
    // outer glow + light pillars to the ground so it reads at a glance
    ctx.strokeStyle = 'rgba(255,190,40,0.30)';
    ctx.lineWidth = Math.max(6, radius * 0.30);
    ctx.beginPath(); ctx.arc(centre.sx, centre.sy, radius * pulse, 0, Math.PI * 2); ctx.stroke();
    const ground = cam.project(r.x, r.y, 110);
    if (ground) {
      const grad = ctx.createLinearGradient(0, centre.sy, 0, ground.sy);
      grad.addColorStop(0, 'rgba(255,205,70,0.35)');
      grad.addColorStop(1, 'rgba(255,205,70,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(centre.sx - radius * 0.10, centre.sy, radius * 0.20, ground.sy - centre.sy);
    }
  }
  ctx.strokeStyle = passed ? 'rgba(70,220,140,0.55)'
    : isNext ? '#ffcf3f' : 'rgba(110,210,245,0.55)';
  ctx.lineWidth = Math.max(2.4, radius * (isNext ? 0.115 : 0.07));
  ctx.beginPath(); ctx.arc(centre.sx, centre.sy, radius * pulse, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = isNext ? 'rgba(255,246,200,0.95)' : 'rgba(255,255,255,0.35)';
  ctx.lineWidth = Math.max(1.2, radius * 0.035);
  ctx.beginPath(); ctx.arc(centre.sx, centre.sy, radius * pulse, 0, Math.PI * 2); ctx.stroke();
  // chevrons around the next ring, rotating slowly
  if (isNext) {
    ctx.fillStyle = '#ffe27a';
    for (let i = 0; i < 8; i++) {
      const a = time * 0.7 + i * Math.PI / 4;
      const x = centre.sx + Math.cos(a) * radius * pulse;
      const y = centre.sy + Math.sin(a) * radius * pulse;
      ctx.save(); ctx.translate(x, y); ctx.rotate(a + Math.PI / 2);
      const s = Math.max(4, radius * 0.11);
      ctx.beginPath();
      ctx.moveTo(0, -s); ctx.lineTo(s * 0.75, s * 0.7); ctx.lineTo(-s * 0.75, s * 0.7);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
