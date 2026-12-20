// main.js — game shell: states (title / flying / paused / won / crashed),
// keyboard + mouse input, the render loop, overlay screens, screenshot
// presets (?shot=cover|title|approach|landing) and a headless test hook.

import { createPlane, stepFlight, headingDeg } from './flight-model.js';
import { makeCamera, drawSky, drawWorld, groundHeightFt, runwayInfo, insideIsland } from './terrain.js';
import { drawAircraft, drawPlaneShadow } from './aircraft.js';
import { createMission, updateMission, gradeLanding, finalScore, drawRings, roundRect } from './missions.js';
import { drawHud } from './hud-instruments.js';
import { FlightAudio } from './audio.js';

const W = 1280, H = 720;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = new FlightAudio();

const game = {
  state: 'title',              // title | flying | paused | won | crashed
  plane: createPlane(),
  mission: createMission(),
  time: 0,
  help: false,
  endTimer: 0,
  endReason: '',
  final: null,
  shot: null,
  best: Number(localStorage.getItem('sunset-island-best') || 0),
};

function resetFlight() {
  game.plane = createPlane();
  game.mission = createMission();
  game.mission.startedAt = game.time;
  game.final = null;
  game.endReason = '';
  game.endTimer = 0;
}

function startFlight() {
  resetFlight();
  game.state = 'flying';
  audio.ensure(); audio.click();
  game.mission.messages.push({
    text: 'FLY THROUGH THE GOLD RING', until: game.time + 3,
  });
}

// ------------------------------------------------------------------ input
const keys = new Set();
let mouseSteer = null;

addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (e.repeat) { keys.add(k); return; }
  keys.add(k);
  audio.ensure();
  if (game.state === 'title' && (k === 'enter' || k === ' ')) startFlight();
  else if ((game.state === 'won' || game.state === 'crashed') && (k === 'enter' || k === 'r')) startFlight();
  else if (k === 'p' || k === 'escape') {
    if (game.state === 'flying') game.state = 'paused';
    else if (game.state === 'paused') game.state = 'flying';
  } else if (k === 'm') audio.toggleMute();
  else if (k === 'h') game.help = !game.help;
  else if (game.state === 'flying' && k === 'g' && !game.plane.onGround) {
    game.plane.gearDown = !game.plane.gearDown;
    audio.click();
    flash(game.plane.gearDown ? 'GEAR DOWN — LOCKED' : 'GEAR UP');
  } else if (game.state === 'flying' && k === 'f') {
    game.plane.flaps = (game.plane.flaps + 1) % 3;
    audio.click();
    flash(game.plane.flaps === 0 ? 'FLAPS UP' : `FLAPS ${game.plane.flaps} — SLOWER, MORE LIFT`);
  } else if (game.state === 'flying' && k === 'r') startFlight();
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));

canvas.addEventListener('pointerdown', e => {
  audio.ensure();
  if (game.state === 'title') { startFlight(); return; }
  if (game.state === 'won' || game.state === 'crashed') { startFlight(); return; }
  mouseSteer = pointerPos(e);
});
canvas.addEventListener('pointermove', e => { if (mouseSteer) mouseSteer = pointerPos(e); });
addEventListener('pointerup', () => { mouseSteer = null; });
function pointerPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
}

function flash(text) {
  game.mission.messages.push({ text, until: game.time + 1.8 });
}

function readInput() {
  const has = (...ks) => ks.some(k => keys.has(k));
  let pitch = (has('arrowup') ? 1 : 0) - (has('arrowdown') ? 1 : 0);
  let roll = (has('arrowright', 'd') ? 1 : 0) - (has('arrowleft', 'a') ? 1 : 0);
  if (mouseSteer) {
    roll += Math.max(-1, Math.min(1, (mouseSteer.x - W / 2) / 260));
    pitch += Math.max(-1, Math.min(1, (H * 0.46 - mouseSteer.y) / 220));
  }
  const throttleDelta = (has('w', 'shift') ? 1 : 0) - (has('s', 'control') ? 1 : 0);
  return {
    pitch: Math.max(-1, Math.min(1, pitch)),
    roll: Math.max(-1, Math.min(1, roll)),
    throttleDelta,
    brake: has(' ', 'b'),
  };
}

// ------------------------------------------------------------------ update
function update(dt) {
  const p = game.plane, m = game.mission;
  if (game.state === 'title') {
    // gentle attract-mode drift over the coast
    p.heading += Math.sin(game.time * 0.11) * 0.00045;
    p.roll = Math.sin(game.time * 0.23) * 0.16;
    p.x += Math.sin(p.heading) * 26 * dt;
    p.y += Math.cos(p.heading) * 26 * dt;
    p.propAngle += dt * 38;
    return;
  }
  if (game.state !== 'flying') return;

  const input = readInput();
  p.brake = input.brake;
  const groundFt = groundHeightFt(p.x, p.y);
  const rw = runwayInfo(p);
  const events = stepFlight(p, input, dt, {
    groundFt, overRunway: rw.over,
    centreOffsetM: rw.centreOffsetM, headingErrorDeg: rw.headingErrorDeg,
  });

  const progress = updateMission(m, p, game.time);
  if (progress) audio.chime();
  if (p.stalled) audio.warnBeep(game.time);
  if (Math.hypot(p.x, p.y) > 13500 && !p.onGround) {
    flash('TURN BACK — OPEN SEA, NO FUEL STOPS');
  }
  if (events.liftoff) flash('AIRBORNE AGAIN — NICE TOUCH-AND-GO');
  if (events.touchdown) onTouchdown(events);
  if (p.hull <= 0 && game.state === 'flying') endFlight(false, 'The airframe gave up.');
  audio.update(p, true);

  // rollout to a stop after a scored landing
  if (m.stage === 'done' && p.onGround && p.speedKt < 14) {
    finishWin();
  }
}

function onTouchdown(events) {
  const p = game.plane, m = game.mission;
  const td = events.touchdown;
  audio.thump(events.hardHit > 14);
  const overSea = !insideIsland(p.x, p.y, 1.0) && !td.overRunway;
  if (p.hull <= 0 || td.sinkFpm > 1250) {
    endFlight(false, td.sinkFpm > 1250
      ? `Slammed in at ${Math.round(td.sinkFpm)} fpm.`
      : 'The airframe gave up.');
    return;
  }
  if (overSea) { endFlight(false, 'Ditched in the sea. The boat crew waves.'); return; }
  if (td.overRunway && m.stage === 'landing' && td.gearDown && td.headingErrorDeg < 32) {
    m.landing = gradeLanding(td);
    m.stage = 'done';
    flash(`TOUCHDOWN — GRADE ${m.landing.grade} · BRAKE WITH SPACE`);
    audio.fanfare();
    return;
  }
  if (td.overRunway && td.gearDown && events.hardHit === 0) {
    m.touchAndGo++;
    m.score += 300;
    flash('TOUCH-AND-GO +300 — OPEN THROTTLE, PULL UP');
    audio.chime();
    return;
  }
  if (!td.gearDown) flash('BELLY LANDING! HULL DAMAGED');
  else if (events.hardHit > 0) flash(`HARD HIT — HULL ${Math.round(p.hull)}%`);
  else flash('FIELD LANDING — THROTTLE UP AND PULL TO FLY AGAIN');
  if (m.stage === 'landing' && td.overRunway && !td.gearDown) {
    endFlight(false, 'Landed gear-up on runway 09. Sparks everywhere.');
  }
}

function finishWin() {
  if (game.state !== 'flying') return;
  game.final = finalScore(game.mission, game.plane);
  game.state = 'won';
  if (game.final.total > game.best) {
    game.best = game.final.total;
    localStorage.setItem('sunset-island-best', String(game.best));
  }
  audio.fanfare();
}

function endFlight(won, reason) {
  game.endReason = reason;
  game.final = finalScore(game.mission, game.plane);
  game.state = won ? 'won' : 'crashed';
  audio.update(game.plane, false);
}

// ------------------------------------------------------------------ render
function render() {
  const p = game.plane, m = game.mission;
  const cam = makeCamera(p, W, H);
  drawSky(ctx, W, H, cam.horizonY, game.time);
  ctx.save();
  ctx.translate(W / 2, cam.horizonY);
  ctx.rotate(-p.roll * 0.62);
  ctx.translate(-W / 2, -cam.horizonY);
  drawWorld(ctx, cam, p, game.time, W, H);
  // ground shadow under the plane
  const gAlt = groundHeightFt(p.x, p.y);
  const shadowPt = cam.project(p.x, p.y, gAlt + 4);
  if (shadowPt && p.altFt - gAlt < 2600) {
    const size = Math.min(300, Math.max(16, 15 * shadowPt.scale * 8));
    drawPlaneShadow(ctx, shadowPt.sx, shadowPt.sy, size,
      Math.max(0.05, 0.34 - (p.altFt - gAlt) / 9000));
  }
  if (game.state === 'flying' || game.state === 'paused') drawRings(ctx, cam, m, p, game.time, W, H);
  ctx.restore();

  drawAircraft(ctx, p, W / 2, H * 0.535, game.time);

  // subtle vignette
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.55, W / 2, H / 2, H * 0.98);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(4,16,30,0.28)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);

  drawHud(ctx, p, m, W, H, game.time, { muted: audio.muted });
  if (game.state === 'title') drawTitle();
  if (game.state === 'paused') drawPause();
  if (game.state === 'won') drawEndCard(true);
  if (game.state === 'crashed') drawEndCard(false);
  if (game.help && game.state === 'flying') drawHelp();
}

function card(x, y, w, h, alpha = 0.88) {
  ctx.fillStyle = `rgba(7,24,42,${alpha})`;
  roundRect(ctx, x, y, w, h, 18); ctx.fill();
  ctx.strokeStyle = 'rgba(255,207,63,0.75)'; ctx.lineWidth = 2.4; ctx.stroke();
}

function drawTitle() {
  const w = 760, x = W / 2 - w / 2, y = 96;
  card(x, y, w, 252, 0.82);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd75e';
  ctx.font = 'bold 21px Arial';
  ctx.fillText('✈  SUNSET ISLAND FLYING CLUB  ✈', W / 2, y + 42);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 58px Arial';
  ctx.fillText('SUNSET ISLAND', W / 2, y + 102);
  ctx.fillText('AIR TOUR', W / 2, y + 162);
  ctx.fillStyle = '#cfe8fb';
  ctx.font = '20px Arial';
  ctx.fillText('Thread 6 golden rings around the island, then grease the landing on runway 09.', W / 2, y + 198);
  ctx.fillStyle = Math.sin(game.time * 3.4) > -0.3 ? '#a7f0b2' : '#5da873';
  ctx.font = 'bold 24px Arial';
  ctx.fillText('PRESS ENTER OR CLICK TO FLY', W / 2, y + 234);
  // controls strip above the panel
  const cy = H - 138 - 58;
  card(W / 2 - 470, cy, 940, 46, 0.8);
  ctx.fillStyle = '#eaf5ff';
  ctx.font = 'bold 18.5px Arial';
  ctx.fillText('← → bank & turn    ↑ climb    ↓ descend    W / S throttle    G gear    F flaps    SPACE brake', W / 2, cy + 30);
  if (game.best > 0) {
    ctx.fillStyle = '#ffd75e'; ctx.font = 'bold 18px Arial';
    ctx.fillText(`BEST TOUR  ${game.best.toLocaleString('en-US')}`, W / 2, y - 16);
  }
}

function drawPause() {
  ctx.fillStyle = 'rgba(4,14,26,0.55)'; ctx.fillRect(0, 0, W, H);
  card(W / 2 - 330, 190, 660, 300);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 44px Arial';
  ctx.fillText('PAUSED', W / 2, 262);
  ctx.fillStyle = '#cfe8fb'; ctx.font = '20px Arial';
  const lines = [
    '← → / A D — bank and turn      ↑ climb      ↓ descend',
    'W / S or Shift / Ctrl — throttle      G — landing gear',
    'F — flaps (slower stall, more drag)      SPACE — brake',
    'Hold mouse to steer · M mute · R restart · P resume',
    '',
    'Mind the stall: below ~56 kt the nose drops. Add power,',
    'lower the nose, or drop a stage of flap.',
  ];
  lines.forEach((l, i) => ctx.fillText(l, W / 2, 312 + i * 30));
}

function drawHelp() { drawPause(); }

function drawEndCard(won) {
  const m = game.mission, p = game.plane, f = game.final || finalScore(m, p);
  const w = 620, x = W - w - 56, y = 104;
  card(x, y, w, won ? 456 : 372, 0.96);
  ctx.textAlign = 'left';
  ctx.fillStyle = won ? '#a7f0b2' : '#ff9a8a';
  ctx.font = 'bold 42px Arial';
  ctx.fillText(won ? 'TOUR COMPLETE!' : 'FLIGHT OVER', x + 34, y + 58);
  ctx.fillStyle = '#cfe8fb'; ctx.font = '19px Arial';
  ctx.fillText(won ? m.landing.verdict : game.endReason, x + 34, y + 92);
  let yy = y + 136;
  if (won && m.landing) {
    // big grade letter
    ctx.fillStyle = '#ffd75e';
    ctx.font = 'bold 92px Arial'; ctx.textAlign = 'center';
    ctx.fillText(m.landing.grade, x + w - 92, y + 128);
    ctx.font = 'bold 16px Arial'; ctx.fillStyle = '#cfe8fb';
    ctx.fillText('LANDING GRADE', x + w - 92, y + 152);
    ctx.textAlign = 'left';
    const rows = [
      ['Touchdown sink', `${m.landing.sinkFpm} fpm`, m.landing.sinkScore],
      ['Touchdown speed', `${m.landing.speedKt} kt`, m.landing.speedScore],
      ['Centreline', `${Math.abs(m.landing.centreOffsetM)} m off`, m.landing.centreScore],
    ];
    for (const [label, value, score] of rows) {
      ctx.fillStyle = '#eaf5ff'; ctx.font = '19px Arial';
      ctx.fillText(label, x + 34, yy);
      ctx.fillStyle = '#ffd75e'; ctx.font = 'bold 19px Arial';
      ctx.fillText(value, x + 250, yy);
      ctx.fillStyle = '#a7f0b2'; ctx.textAlign = 'right';
      ctx.fillText(String(score), x + w - 196, yy);
      ctx.textAlign = 'left';
      yy += 32;
    }
    yy += 8;
  }
  const scoreRows = [
    [`Rings ${m.ringsPassed}/6`, f.rings],
    ['Landing', f.landing],
    ['Fuel bonus', f.fuel],
    ['Hull bonus', f.hull],
    ['Time bonus', f.time],
  ];
  ctx.font = '19px Arial';
  for (const [label, value] of scoreRows) {
    ctx.fillStyle = '#cfe8fb';
    ctx.fillText(label, x + 34, yy);
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'right';
    ctx.fillText(value.toLocaleString('en-US'), x + w - 34, yy);
    ctx.textAlign = 'left';
    yy += 29;
  }
  ctx.strokeStyle = 'rgba(255,207,63,0.6)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(x + 34, yy - 20); ctx.lineTo(x + w - 34, yy - 20); ctx.stroke();
  ctx.fillStyle = '#ffd75e'; ctx.font = 'bold 30px Arial';
  ctx.fillText('TOTAL', x + 34, yy + 16);
  ctx.textAlign = 'right';
  ctx.fillText(f.total.toLocaleString('en-US'), x + w - 34, yy + 16);
  ctx.textAlign = 'center';
  ctx.fillStyle = Math.sin(game.time * 3.4) > -0.3 ? '#a7f0b2' : '#5da873';
  ctx.font = 'bold 21px Arial';
  ctx.fillText('PRESS ENTER TO FLY AGAIN', x + w / 2, y + (won ? 456 : 372) - 22);
}

// ------------------------------------------------------------------ presets
function applyShot(name) {
  game.shot = name;
  game.time = 12.35;
  const p = game.plane, m = game.mission;
  if (name === 'cover' || name === 'title') {
    Object.assign(p, {
      x: -3860, y: -2300, altFt: 1090, heading: 0.972, speedKt: 112,
      pitch: 0.035, roll: 0.20, throttle: 0.68, fuel: 86, hull: 100,
      gearDown: false, flaps: 0, vsFpm: 640, stalled: false, onGround: false,
    });
    m.score = 0; m.ringIndex = 0; m.ringsPassed = 0; m.stage = 'rings';
    game.state = name === 'title' ? 'title' : 'flying';
  } else if (name === 'approach') {
    Object.assign(p, {
      x: -2080, y: -2165, altFt: 425, heading: Math.PI / 2 + 0.10, speedKt: 74,
      pitch: -0.055, roll: -0.05, throttle: 0.36, fuel: 41, hull: 100,
      gearDown: true, flaps: 2, vsFpm: -520, stalled: false, onGround: false,
    });
    m.score = 5450; m.ringIndex = 6; m.ringsPassed = 6; m.stage = 'landing';
    game.state = 'flying';
  } else if (name === 'landing') {
    Object.assign(p, {
      x: 60, y: -2344, altFt: 98, heading: Math.PI / 2, speedKt: 16,
      pitch: 0.01, roll: 0, throttle: 0, fuel: 38, hull: 100,
      gearDown: true, flaps: 2, vsFpm: 0, stalled: false, onGround: true,
    });
    m.score = 5450; m.ringIndex = 6; m.ringsPassed = 6; m.stage = 'done';
    m.elapsed = 268;
    m.landing = gradeLanding({
      sinkFpm: 165, speedKt: 67, centreOffsetM: 6, headingErrorDeg: 1,
    });
    game.final = finalScore(m, p);
    game.state = 'won';
  }
}

// ------------------------------------------------------------------ test hook
function runSelfTest() {
  const results = {};
  resetFlight();
  game.state = 'flying';
  const p = game.plane, m = game.mission;
  const step = (input, seconds) => {
    const dt = 1 / 60;
    for (let t = 0; t < seconds; t += dt) {
      game.time += dt;
      const rw = runwayInfo(p);
      const ev = stepFlight(p, input, dt, {
        groundFt: groundHeightFt(p.x, p.y), overRunway: rw.over,
        centreOffsetM: rw.centreOffsetM, headingErrorDeg: rw.headingErrorDeg,
      });
      updateMission(m, p, game.time);
      if (ev.touchdown) onTouchdown(ev);
    }
  };
  const idle = { pitch: 0, roll: 0, throttleDelta: 0, brake: false };
  const h0 = headingDeg(p), s0 = p.speedKt;
  step({ ...idle, throttleDelta: 1 }, 3);
  results.throttleUp = p.throttle > 0.9 && p.speedKt > s0;
  step({ ...idle, roll: 1 }, 3);
  results.turnsRight = headingDeg(p) > h0 + 8;
  // teleport onto ring 1 and confirm it registers
  Object.assign(p, { x: -3050, y: -1750, altFt: 1150, roll: 0, pitch: 0 });
  step(idle, 0.2);
  results.ringPassed = m.ringsPassed === 1 && m.score > 0;
  // stall: slow right down high up
  Object.assign(p, { x: 0, y: 0, altFt: 4000, speedKt: 40, throttle: 0, pitch: 0.2 });
  step(idle, 0.5);
  results.stallDropsNose = p.stalled && p.pitch < 0;
  // landing: set up on final, gear down, gentle descent onto the runway
  m.stage = 'landing'; m.ringIndex = 6; m.ringsPassed = 6;
  Object.assign(p, {
    x: -1150, y: -2350, altFt: 178, heading: Math.PI / 2, speedKt: 70,
    pitch: -0.045, roll: 0, throttle: 0.3, gearDown: true, flaps: 2, onGround: false,
  });
  step({ ...idle, pitch: -0.3 }, 16);
  results.landed = m.stage === 'done' && !!m.landing;
  results.grade = m.landing ? m.landing.grade : null;
  step({ ...idle, brake: true, throttleDelta: -1 }, 8);
  if (m.stage === 'done' && p.onGround && p.speedKt < 14) finishWin();
  results.won = game.state === 'won';
  results.finalTotal = game.final ? game.final.total : null;
  // crash path
  resetFlight(); game.state = 'flying';
  Object.assign(game.plane, { x: 0, y: -2350, altFt: 320, speedKt: 130, pitch: -0.5, gearDown: false });
  const p2 = game.plane;
  for (let t = 0; t < 8 && game.state === 'flying'; t += 1 / 60) {
    const rw = runwayInfo(p2);
    const ev = stepFlight(p2, { pitch: -1, roll: 0, throttleDelta: 0, brake: false }, 1 / 60, {
      groundFt: groundHeightFt(p2.x, p2.y), overRunway: rw.over,
      centreOffsetM: rw.centreOffsetM, headingErrorDeg: rw.headingErrorDeg,
    });
    if (ev.touchdown) onTouchdown(ev);
  }
  results.crashPath = game.state === 'crashed';
  const el = document.getElementById('test-result');
  el.textContent = JSON.stringify(results);
  document.title = `TEST ${JSON.stringify(results)}`;
  return results;
}

// ------------------------------------------------------------------ boot/loop
const params = new URLSearchParams(location.search);
if (params.get('shot')) applyShot(params.get('shot'));
else { resetFlight(); Object.assign(game.plane, {
  x: -3860, y: -2300, altFt: 1090, heading: 0.972, speedKt: 112,
  pitch: 0.02, roll: 0.1, throttle: 0.68, fuel: 100,
}); }
if (params.get('test')) runSelfTest();

window.__game = {
  game, startFlight, applyShot, runSelfTest,
  setPlane(patch) { Object.assign(game.plane, patch); },
  state: () => ({
    state: game.state, altFt: game.plane.altFt, speedKt: game.plane.speedKt,
    heading: headingDeg(game.plane), rings: game.mission.ringsPassed,
    score: game.mission.score, stage: game.mission.stage,
  }),
};

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!game.shot && !params.get('test')) {
    game.time += dt;
    if (!game.help || game.state !== 'flying') update(dt);
  }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
