// hud-instruments.js — everything the pilot reads: compass tape, big
// ALT / SPD / V-S readouts, mission card + island minimap, and the lit
// instrument panel (airspeed, artificial horizon, altimeter, heading,
// throttle, fuel, hull, gear/flap lamps).

import { headingDeg } from './flight-model.js';
import { currentTarget, targetDistanceM, roundRect, RINGS } from './missions.js';
import { WORLD } from './terrain.js';

const PANEL_H = 138;

export function drawHud(ctx, p, m, W, H, time, opts = {}) {
  drawCompassTape(ctx, p, W);
  drawBigReadouts(ctx, p, H);
  drawMissionCard(ctx, p, m, W, time);
  drawBanner(ctx, p, m, W, time);
  drawPanel(ctx, p, W, H, time);
  if (opts.muted) tag(ctx, W - 92, H - PANEL_H - 34, 'MUTED  (M)', '#ffb3a7');
}

function panelBox(ctx, x, y, w, h, alpha = 0.78) {
  ctx.fillStyle = `rgba(7,24,42,${alpha})`;
  roundRect(ctx, x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(150,205,245,0.45)'; ctx.lineWidth = 1.6; ctx.stroke();
}

function tag(ctx, x, y, text, colour) {
  ctx.font = 'bold 16px Arial'; ctx.textAlign = 'center';
  const w = ctx.measureText(text).width + 22;
  panelBox(ctx, x - w / 2, y - 20, w, 30, 0.8);
  ctx.fillStyle = colour; ctx.fillText(text, x, y + 1);
}

// ------------------------------------------------------------- compass tape
function drawCompassTape(ctx, p, W) {
  const w = 520, x = W / 2 - w / 2, y = 14, h = 46;
  panelBox(ctx, x, y, w, h, 0.72);
  const hdg = headingDeg(p);
  ctx.save();
  ctx.beginPath(); roundRect(ctx, x + 3, y + 3, w - 6, h - 6, 9); ctx.clip();
  ctx.textAlign = 'center';
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -70; d <= 70; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const sx = W / 2 + (d - (hdg - Math.round(hdg / 5) * 5)) * 3.55;
    const major = deg % 45 === 0, mid = deg % 15 === 0;
    ctx.strokeStyle = major ? '#ffd75e' : 'rgba(220,238,255,0.8)';
    ctx.lineWidth = major ? 3 : 1.6;
    ctx.beginPath();
    ctx.moveTo(sx, y + h - 6);
    ctx.lineTo(sx, y + h - (major ? 20 : mid ? 15 : 10));
    ctx.stroke();
    if (major) {
      ctx.fillStyle = deg === 0 ? '#ff7a5c' : '#ffd75e';
      ctx.font = 'bold 21px Arial';
      ctx.fillText(names[deg], sx, y + 25);
    } else if (deg % 30 === 0) {
      ctx.fillStyle = 'rgba(225,242,255,0.9)';
      ctx.font = 'bold 15px Arial';
      ctx.fillText(String(deg / 10).padStart(2, '0'), sx, y + 23);
    }
  }
  ctx.restore();
  // lubber line + digital heading
  ctx.fillStyle = '#ffcf3f';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 9, y + h + 2); ctx.lineTo(W / 2 + 9, y + h + 2);
  ctx.lineTo(W / 2, y + h - 10); ctx.closePath(); ctx.fill();
  ctx.font = 'bold 20px Arial'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(7,24,42,0.8)';
  roundRect(ctx, W / 2 - 42, y + h + 4, 84, 28, 8); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${String(Math.round(hdg)).padStart(3, '0')}°`, W / 2, y + h + 25);
}

// ------------------------------------------------------------- big readouts
function drawBigReadouts(ctx, p, H) {
  const x = 16, y = 86, w = 196;
  panelBox(ctx, x, y, w, 206);
  ctx.textAlign = 'left';
  const rows = [
    ['ALTITUDE', `${Math.round(p.altFt).toLocaleString('en-US')}`, 'ft', '#8fe3ff'],
    ['AIRSPEED', `${Math.round(p.speedKt)}`, 'kt', p.stalled ? '#ff6b57' : '#a7f0b2'],
    ['VERT SPEED', `${p.vsFpm >= 0 ? '+' : ''}${Math.round(p.vsFpm / 10) * 10}`, 'fpm',
      p.vsFpm < -800 ? '#ffb3a7' : '#ffe9a8'],
  ];
  rows.forEach(([label, value, unit, colour], i) => {
    const ry = y + 16 + i * 62;
    ctx.fillStyle = 'rgba(190,222,248,0.95)';
    ctx.font = 'bold 15px Arial';
    ctx.fillText(label, x + 16, ry + 14);
    ctx.fillStyle = colour;
    ctx.font = 'bold 40px Arial';
    ctx.fillText(value, x + 14, ry + 52);
    const vw = ctx.measureText(value).width;
    ctx.font = 'bold 17px Arial';
    ctx.fillStyle = 'rgba(220,240,255,0.9)';
    ctx.fillText(unit, x + 20 + vw, ry + 52);
  });
  // ground proximity hint
  if (p.altFt < 700 && !p.onGround) {
    ctx.fillStyle = p.altFt < 320 ? '#ff6b57' : '#ffd75e';
    ctx.font = 'bold 16px Arial'; ctx.textAlign = 'center';
    ctx.fillText(p.altFt < 320 ? '⚠ TERRAIN' : 'LOW ALTITUDE', x + w / 2, y + 228);
  }
}

// ------------------------------------------------------------- mission card
function drawMissionCard(ctx, p, m, W, time) {
  const w = 262, x = W - w - 16, y = 86;
  panelBox(ctx, x, y, w, 196);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(190,222,248,0.95)';
  ctx.font = 'bold 15px Arial';
  ctx.fillText(m.stage === 'landing' || m.stage === 'done' ? 'APPROACH' : 'AIR TOUR MISSION', x + 16, y + 30);
  // ring pips
  for (let i = 0; i < 6; i++) {
    const cx = x + 30 + i * 38, cy = y + 58;
    ctx.beginPath(); ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    if (i < m.ringsPassed) { ctx.fillStyle = '#37e08b'; ctx.fill(); }
    ctx.strokeStyle = i === m.ringIndex && m.stage === 'rings'
      ? (Math.sin(time * 5) > 0 ? '#ffd75e' : '#ffb52e')
      : i < m.ringsPassed ? '#37e08b' : 'rgba(160,210,245,0.7)';
    ctx.lineWidth = 4; ctx.stroke();
    if (i < m.ringsPassed) {
      ctx.strokeStyle = '#07301c'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 6, cy); ctx.lineTo(cx - 1.5, cy + 5); ctx.lineTo(cx + 7, cy - 5);
      ctx.stroke();
    }
  }
  const t = currentTarget(m);
  const dist = targetDistanceM(p, t);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 23px Arial';
  ctx.fillText(m.stage !== 'rings' ? 'Land: Runway 09' : `Ring ${m.ringIndex + 1}: ${t.name}`, x + 16, y + 102);
  ctx.fillStyle = '#ffd75e';
  ctx.font = 'bold 21px Arial';
  ctx.fillText(`${(dist / 1000).toFixed(2)} km`, x + 16, y + 130);
  ctx.fillStyle = 'rgba(220,240,255,0.92)';
  ctx.font = '16px Arial';
  wrapText(ctx, t.note, x + 16, y + 154, w - 128, 20);
  ctx.fillStyle = '#a7f0b2';
  ctx.font = 'bold 16px Arial'; ctx.textAlign = 'right';
  ctx.fillText(`SCORE ${m.score.toLocaleString('en-US')}`, x + w - 14, y + 30);
  drawMinimap(ctx, p, m, x + w - 104, y + 108, 88, 76);
}

function drawMinimap(ctx, p, m, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = 'rgba(20,70,110,0.85)';
  roundRect(ctx, x, y, w, h, 8); ctx.fill();
  const mx = wx => x + w / 2 + wx / 15000 * w;
  const my = wy => y + h / 2 - wy / 11800 * h;
  ctx.fillStyle = '#6da254';
  ctx.beginPath();
  ctx.ellipse(mx(0), my(150), WORLD.island.rx / 15000 * w, WORLD.island.ry / 11800 * h, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f2f2ee'; ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(mx(WORLD.runway.x0), my(WORLD.runway.y));
  ctx.lineTo(mx(WORLD.runway.x1), my(WORLD.runway.y));
  ctx.stroke();
  RINGS.forEach((r, i) => {
    ctx.beginPath(); ctx.arc(mx(r.x), my(r.y), i === m.ringIndex ? 4.4 : 3, 0, Math.PI * 2);
    ctx.fillStyle = i < m.ringsPassed ? '#37e08b'
      : i === m.ringIndex && m.stage === 'rings' ? '#ffd75e' : 'rgba(160,220,250,0.9)';
    ctx.fill();
  });
  // plane arrow
  ctx.translate(mx(p.x), my(p.y));
  ctx.rotate(p.heading);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(0,40,70,0.8)'; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, -7); ctx.lineTo(4.6, 5); ctx.lineTo(0, 2.6); ctx.lineTo(-4.6, 5);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}

function wrapText(ctx, text, x, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, yy); line = word; yy += lineH;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
}

// ------------------------------------------------------------- banner/warnings
function drawBanner(ctx, p, m, W, time) {
  const warnings = [];
  if (p.stalled && !p.onGround) warnings.push(['STALL — PUSH NOSE DOWN, ADD POWER', '#ff5347']);
  else if (m.stage === 'landing' && !p.gearDown && p.altFt < 900 && !p.onGround) {
    warnings.push(['GEAR UP — PRESS G BEFORE LANDING', '#ffb52e']);
  } else if (!p.engineOn && !p.onGround) warnings.push(['ENGINE OUT — GLIDE TO THE RUNWAY', '#ff5347']);
  else if (p.fuel < 18 && !p.onGround) warnings.push(['LOW FUEL', '#ffb52e']);
  const y = 118;
  ctx.textAlign = 'center';
  if (warnings.length && Math.sin(time * 6) > -0.55) {
    const [text, colour] = warnings[0];
    ctx.font = 'bold 25px Arial';
    const w = ctx.measureText(text).width + 44;
    ctx.fillStyle = 'rgba(60,10,8,0.82)';
    roundRect(ctx, W / 2 - w / 2, y, w, 42, 10); ctx.fill();
    ctx.strokeStyle = colour; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.fillStyle = colour;
    ctx.fillText(text, W / 2, y + 29);
  }
  // floating score popups
  m.messages.forEach((msg, i) => {
    const yy = y + 66 + i * 38;
    ctx.font = 'bold 27px Arial';
    const w = ctx.measureText(msg.text).width + 40;
    ctx.fillStyle = 'rgba(8,40,26,0.82)';
    roundRect(ctx, W / 2 - w / 2, yy - 30, w, 40, 10); ctx.fill();
    ctx.strokeStyle = '#37e08b'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#b8ffd6';
    ctx.fillText(msg.text, W / 2, yy);
  });
}

// ------------------------------------------------------------- instrument panel
function drawPanel(ctx, p, W, H, time) {
  const y = H - PANEL_H;
  const g = ctx.createLinearGradient(0, y, 0, H);
  g.addColorStop(0, 'rgba(16,30,46,0.94)');
  g.addColorStop(0.12, 'rgba(10,22,36,0.96)');
  g.addColorStop(1, 'rgba(6,14,24,0.98)');
  ctx.fillStyle = g; ctx.fillRect(0, y, W, PANEL_H);
  ctx.fillStyle = '#3d5a74'; ctx.fillRect(0, y, W, 3);
  // panel screws
  ctx.fillStyle = '#5d7d99';
  for (const sx of [18, W - 18]) for (const sy of [y + 16, H - 16]) {
    ctx.beginPath(); ctx.arc(sx, sy, 4, 0, Math.PI * 2); ctx.fill();
  }
  const cy = y + PANEL_H / 2 + 2, R = 47;
  drawSpeedGauge(ctx, 96, cy, R, p);
  drawHorizon(ctx, 252, cy, R, p);
  drawAltimeter(ctx, 408, cy, R, p);
  drawHeadingGauge(ctx, 564, cy, R, p);
  drawThrottle(ctx, 664, y + 18, 46, PANEL_H - 36, p);
  drawBarsAndLamps(ctx, p, 748, y, W, time);
}

function gaugeFace(ctx, cx, cy, R, label) {
  const g = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.2, cx, cy, R);
  g.addColorStop(0, '#2b3d50'); g.addColorStop(1, '#0d1826');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#7fa6c4'; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(cx, cy, R - 5, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = 'rgba(200,228,250,0.95)';
  ctx.font = 'bold 12.5px Arial'; ctx.textAlign = 'center';
  ctx.fillText(label, cx, cy + R - 13);
}

function needle(ctx, cx, cy, angle, len, colour = '#ffcf3f') {
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(angle);
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(-4, 8); ctx.lineTo(0, -len); ctx.lineTo(4, 8); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#e8f2fa';
  ctx.beginPath(); ctx.arc(cx, cy, 5.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#24384c';
  ctx.beginPath(); ctx.arc(cx, cy, 2.6, 0, Math.PI * 2); ctx.fill();
}

function drawSpeedGauge(ctx, cx, cy, R, p) {
  gaugeFace(ctx, cx, cy, R, 'AIRSPEED kt');
  const a0 = Math.PI * 0.75, sweep = Math.PI * 1.5;
  // green / yellow / red arcs
  const arc = (fromKt, toKt, colour) => {
    ctx.strokeStyle = colour; ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, R - 11, a0 + sweep * fromKt / 200, a0 + sweep * toKt / 200);
    ctx.stroke();
  };
  arc(50, 150, '#37b06b'); arc(150, 180, '#e8c33c'); arc(180, 200, '#d94a38');
  ctx.fillStyle = '#eaf5ff'; ctx.font = 'bold 11.5px Arial'; ctx.textAlign = 'center';
  for (let kt = 0; kt <= 200; kt += 25) {
    const a = a0 + sweep * kt / 200;
    const x = cx + Math.cos(a) * (R - 23), y = cy + Math.sin(a) * (R - 23);
    ctx.fillText(String(kt), x, y + 4.5);
  }
  needle(ctx, cx, cy, a0 + sweep * Math.min(200, p.speedKt) / 200 + Math.PI / 2, R - 18,
    p.stalled ? '#ff6b57' : '#ffcf3f');
}

function drawHorizon(ctx, cx, cy, R, p) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R - 3, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-p.roll);
  const pitchPx = p.pitch * 95;
  ctx.fillStyle = '#4d94c9'; ctx.fillRect(-R, -R - 40 + pitchPx, R * 2, R + 40);
  ctx.fillStyle = '#8a6844'; ctx.fillRect(-R, pitchPx, R * 2, R + 40);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(-R, pitchPx - 1.6, R * 2, 3.2);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
  for (const d of [-20, -10, 10, 20]) {
    const yy = pitchPx - d * 2.1, w = d % 20 === 0 ? 26 : 15;
    ctx.beginPath(); ctx.moveTo(-w, yy); ctx.lineTo(w, yy); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = '#7fa6c4'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
  // fixed aircraft symbol
  ctx.strokeStyle = '#ffcf3f'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 30, cy); ctx.lineTo(cx - 11, cy); ctx.lineTo(cx - 11, cy + 7);
  ctx.moveTo(cx + 30, cy); ctx.lineTo(cx + 11, cy); ctx.lineTo(cx + 11, cy + 7);
  ctx.stroke();
  ctx.fillStyle = '#ffcf3f';
  ctx.beginPath(); ctx.arc(cx, cy, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(200,228,250,0.95)';
  ctx.font = 'bold 12.5px Arial'; ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', cx, cy + R - 13);
}

function drawAltimeter(ctx, cx, cy, R, p) {
  gaugeFace(ctx, cx, cy, R, 'ALTITUDE ft');
  ctx.fillStyle = '#eaf5ff'; ctx.font = 'bold 14px Arial'; ctx.textAlign = 'center';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5;
    ctx.fillText(String(i), cx + Math.cos(a) * (R - 20), cy + Math.sin(a) * (R - 20) + 5);
    ctx.strokeStyle = 'rgba(230,245,255,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (R - 9), cy + Math.sin(a) * (R - 9));
    ctx.lineTo(cx + Math.cos(a) * (R - 14), cy + Math.sin(a) * (R - 14));
    ctx.stroke();
  }
  // long needle: hundreds of feet; short needle: thousands
  needle(ctx, cx, cy, (p.altFt % 1000) / 1000 * Math.PI * 2, R - 16);
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate((p.altFt % 10000) / 10000 * Math.PI * 2);
  ctx.fillStyle = '#8fe3ff';
  ctx.beginPath();
  ctx.moveTo(-6, 6); ctx.lineTo(0, -(R - 30)); ctx.lineTo(6, 6); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#0d1826';
  ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();
}

function drawHeadingGauge(ctx, cx, cy, R, p) {
  gaugeFace(ctx, cx, cy, R, 'HEADING');
  const hdg = headingDeg(p) * Math.PI / 180;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R - 4, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy); ctx.rotate(-hdg);
  ctx.textAlign = 'center';
  const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
  for (let d = 0; d < 360; d += 15) {
    const a = d * Math.PI / 180 - Math.PI / 2;
    const major = d % 90 === 0;
    ctx.strokeStyle = major ? '#ffd75e' : 'rgba(225,242,255,0.75)';
    ctx.lineWidth = major ? 3 : 1.6;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (R - 8), Math.sin(a) * (R - 8));
    ctx.lineTo(Math.cos(a) * (R - (major ? 18 : 13)), Math.sin(a) * (R - (major ? 18 : 13)));
    ctx.stroke();
    if (major) {
      ctx.fillStyle = d === 0 ? '#ff7a5c' : '#ffd75e';
      ctx.font = 'bold 17px Arial';
      ctx.fillText(names[d], Math.cos(a) * (R - 30), Math.sin(a) * (R - 30) + 6);
    }
  }
  // runway 09 marker on the card
  const ra = Math.PI / 2 - Math.PI / 2;
  ctx.fillStyle = '#37e08b';
  ctx.beginPath(); ctx.arc(Math.cos(ra) * (R - 30), Math.sin(ra) * (R - 30), 4.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#ffcf3f';
  ctx.beginPath();
  ctx.moveTo(cx - 7, cy - R + 2); ctx.lineTo(cx + 7, cy - R + 2); ctx.lineTo(cx, cy - R + 14);
  ctx.closePath(); ctx.fill();
  // mini plane
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 15); ctx.lineTo(cx + 4, cy + 4); ctx.lineTo(cx + 15, cy + 9);
  ctx.lineTo(cx + 4, cy + 9); ctx.lineTo(cx + 3, cy + 15); ctx.lineTo(cx - 3, cy + 15);
  ctx.lineTo(cx - 4, cy + 9); ctx.lineTo(cx - 15, cy + 9); ctx.lineTo(cx - 4, cy + 4);
  ctx.closePath(); ctx.fill();
}

function drawThrottle(ctx, x, y, w, h, p) {
  ctx.fillStyle = 'rgba(200,228,250,0.95)';
  ctx.font = 'bold 12.5px Arial'; ctx.textAlign = 'center';
  ctx.fillText('THR', x + w / 2, y + 12);
  const trackY = y + 20, trackH = h - 44;
  ctx.fillStyle = '#0d1826';
  roundRect(ctx, x + 8, trackY, w - 16, trackH, 7); ctx.fill();
  ctx.strokeStyle = '#7fa6c4'; ctx.lineWidth = 2; ctx.stroke();
  const fillH = trackH * p.throttle;
  const g = ctx.createLinearGradient(0, trackY + trackH, 0, trackY);
  g.addColorStop(0, '#37b06b'); g.addColorStop(0.7, '#e8c33c'); g.addColorStop(1, '#d94a38');
  ctx.fillStyle = g;
  roundRect(ctx, x + 11, trackY + trackH - fillH, w - 22, Math.max(4, fillH), 5); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px Arial';
  ctx.fillText(`${Math.round(p.throttle * 100)}%`, x + w / 2, y + h - 4);
}

function drawBarsAndLamps(ctx, p, x, panelY, W, time) {
  const w = W - x - 34;
  const bar = (label, value, yy, colour) => {
    ctx.fillStyle = 'rgba(200,228,250,0.95)';
    ctx.font = 'bold 14px Arial'; ctx.textAlign = 'left';
    ctx.fillText(label, x, yy + 15);
    const bx = x + 74, bw = w - 150;
    ctx.fillStyle = '#0d1826';
    roundRect(ctx, bx, yy, bw, 19, 6); ctx.fill();
    ctx.strokeStyle = '#7fa6c4'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = colour;
    if (value > 1) { roundRect(ctx, bx + 2, yy + 2, (bw - 4) * value / 100, 15, 5); ctx.fill(); }
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 16px Arial'; ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(value)}%`, x + w, yy + 16);
  };
  bar('FUEL', p.fuel, panelY + 20, p.fuel < 18 ? '#ff5347' : '#e8a33c');
  bar('HULL', p.hull, panelY + 50, p.hull < 40 ? '#ff5347' : '#37b06b');
  // gear / flap / engine lamps
  const lamp = (lx, label, on, colour) => {
    ctx.fillStyle = on ? colour : '#22384c';
    roundRect(ctx, lx, panelY + 86, 104, 34, 8); ctx.fill();
    ctx.strokeStyle = on ? colour : '#46637e'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = on ? '#10222e' : 'rgba(180,212,238,0.75)';
    ctx.font = 'bold 15px Arial'; ctx.textAlign = 'center';
    ctx.fillText(label, lx + 52, panelY + 108);
  };
  lamp(x, p.gearDown ? 'GEAR ▼' : 'GEAR ▲', p.gearDown, '#37e08b');
  lamp(x + 116, `FLAPS ${p.flaps}`, p.flaps > 0, '#ffd75e');
  lamp(x + 232, p.engineOn ? 'ENGINE ON' : 'ENGINE OUT', p.engineOn,
    p.engineOn ? '#8fe3ff' : '#ff5347');
  if (p.brake) lamp(x + 348, 'BRAKE', true, '#ffb52e');
  // controls reminder, small but always there
  ctx.fillStyle = 'rgba(170,205,235,0.8)';
  ctx.font = '13.5px Arial'; ctx.textAlign = 'left';
  if (w > 470) ctx.fillText('Arrows fly · W/S throttle · G gear · F flaps · Space brake · P pause', x, panelY + 132 - 6);
}
