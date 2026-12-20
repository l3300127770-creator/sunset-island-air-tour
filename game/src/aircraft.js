// aircraft.js — the player's prop plane, drawn from the chase camera:
// fuselage, low wings with ailerons/flaps, tail, spinning prop blur,
// canopy, landing gear, nav lights, exhaust and wingtip vortices.

export function drawAircraft(ctx, p, cx, cy, time) {
  const bank = p.roll * 0.42;                    // camera follows part of the bank
  const pitchShift = -p.pitch * 46;
  const shakeX = p.shake > 0 ? Math.sin(time * 47) * 3.2 * p.shake : 0;
  const shakeY = p.shake > 0 ? Math.cos(time * 53) * 2.6 * p.shake : 0;

  ctx.save();
  ctx.translate(cx + shakeX, cy + pitchShift + shakeY);
  ctx.rotate(bank);
  const S = 1.0;
  ctx.scale(S, S);

  // soft shadow blob is drawn by main on the ground; here: vortices
  if (p.gForce > 1.55 && !p.onGround) {
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 5; ctx.lineCap = 'round';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 252, 26);
      ctx.quadraticCurveTo(s * 300, 74, s * 286, 150);
      ctx.stroke();
    }
  }

  // ---- propeller blur disc (behind fuselage, edges visible) -------------
  const propR = 102;
  const disc = ctx.createRadialGradient(0, -58, 8, 0, -58, propR);
  disc.addColorStop(0, 'rgba(40,40,48,0.05)');
  disc.addColorStop(0.82, 'rgba(40,40,48,0.05)');
  disc.addColorStop(0.97, 'rgba(40,40,48,0.20)');
  disc.addColorStop(1, 'rgba(40,40,48,0)');
  ctx.fillStyle = disc;
  ctx.beginPath(); ctx.arc(0, -58, propR, 0, Math.PI * 2); ctx.fill();
  // two blurred blade sweeps
  ctx.strokeStyle = 'rgba(30,30,38,0.20)';
  ctx.lineWidth = 13; ctx.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    const a = p.propAngle + i * Math.PI;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 16, -58 + Math.sin(a) * 16);
    ctx.lineTo(Math.cos(a) * (propR - 8), -58 + Math.sin(a) * (propR - 8));
    ctx.stroke();
  }

  // ---- tailplane + fin (behind fuselage) ---------------------------------
  ctx.fillStyle = '#c23b2e';
  ctx.beginPath();                                   // horizontal stabiliser
  ctx.moveTo(-118, 96); ctx.lineTo(-30, 78); ctx.lineTo(30, 78); ctx.lineTo(118, 96);
  ctx.lineTo(108, 112); ctx.lineTo(-108, 112); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a93226';
  ctx.beginPath();                                   // elevator line
  ctx.moveTo(-108, 104); ctx.lineTo(108, 104); ctx.lineTo(108, 112); ctx.lineTo(-108, 112);
  ctx.closePath(); ctx.fill();
  // vertical fin with cream flash
  const fin = ctx.createLinearGradient(0, -6, 0, 104);
  fin.addColorStop(0, '#d94a38'); fin.addColorStop(1, '#b23a2c');
  ctx.fillStyle = fin;
  ctx.beginPath();
  ctx.moveTo(-9, 104); ctx.quadraticCurveTo(-12, 30, -4, -8);
  ctx.quadraticCurveTo(2, -22, 12, -10);
  ctx.quadraticCurveTo(16, 44, 13, 104); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f6ead2';
  ctx.beginPath();
  ctx.moveTo(-7, 66); ctx.lineTo(14, 52); ctx.lineTo(14, 74); ctx.lineTo(-8, 88);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#20303f';
  ctx.font = 'bold 15px Arial'; ctx.textAlign = 'center';
  ctx.fillText('SI-09', 3, 40);

  // ---- main wings ----------------------------------------------------------
  for (const s of [-1, 1]) {
    const wing = ctx.createLinearGradient(0, 0, s * 262, 0);
    wing.addColorStop(0, '#e8e0cc'); wing.addColorStop(0.75, '#f4ecd8');
    wing.addColorStop(1, '#d94a38');
    ctx.fillStyle = wing;
    ctx.beginPath();
    ctx.moveTo(s * 26, 6);                            // root leading edge
    ctx.lineTo(s * 256, 34);                          // tip leading edge
    ctx.quadraticCurveTo(s * 268, 40, s * 262, 52);   // rounded tip
    ctx.lineTo(s * 30, 58);                           // root trailing edge
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(90,70,50,0.35)'; ctx.lineWidth = 1.4; ctx.stroke();
    // red cheatline + panel seams
    ctx.strokeStyle = 'rgba(194,59,46,0.75)'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(s * 34, 22); ctx.lineTo(s * 238, 44); ctx.stroke();
    ctx.strokeStyle = 'rgba(90,70,50,0.28)'; ctx.lineWidth = 1.2;
    for (const t of [0.35, 0.58, 0.8]) {
      ctx.beginPath();
      ctx.moveTo(s * (26 + 230 * t), 6 + 28 * t);
      ctx.lineTo(s * (30 + 232 * t), 58 - 6 * t);
      ctx.stroke();
    }
    // aileron (outer trailing edge, deflects with roll input feel)
    const ail = Math.max(-1, Math.min(1, p.roll)) * s * 7;
    ctx.fillStyle = '#ddd2b8';
    ctx.beginPath();
    ctx.moveTo(s * 168, 50); ctx.lineTo(s * 258, 50);
    ctx.lineTo(s * 258, 58 + ail); ctx.lineTo(s * 168, 59 + ail * 0.4);
    ctx.closePath(); ctx.fill();
    // flap (inner trailing edge, drops in stages)
    if (p.flaps > 0) {
      ctx.fillStyle = '#cfc2a4';
      ctx.beginPath();
      ctx.moveTo(s * 36, 57); ctx.lineTo(s * 160, 52);
      ctx.lineTo(s * 160, 52 + p.flaps * 11); ctx.lineTo(s * 36, 57 + p.flaps * 13);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(90,70,50,0.4)'; ctx.lineWidth = 1; ctx.stroke();
    }
    // nav light: red left, green right, blinking strobe
    const blink = (time % 1.1) < 0.09;
    ctx.fillStyle = s < 0 ? '#ff3b30' : '#2ee66b';
    ctx.beginPath(); ctx.arc(s * 260, 44, 5.5, 0, Math.PI * 2); ctx.fill();
    if (blink) {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.arc(s * 260, 44, 11, 0, Math.PI * 2); ctx.fill();
    }
  }

  // ---- fuselage --------------------------------------------------------------
  const body = ctx.createLinearGradient(-46, 0, 46, 0);
  body.addColorStop(0, '#b9ac8f'); body.addColorStop(0.28, '#f1e7d0');
  body.addColorStop(0.52, '#faf3df'); body.addColorStop(0.78, '#e3d6ba');
  body.addColorStop(1, '#a99a7c');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -100);                                  // nose top
  ctx.bezierCurveTo(27, -96, 35, -54, 33, -6);          // right cowling
  ctx.bezierCurveTo(31, 46, 20, 90, 8, 114);            // taper to tail
  ctx.lineTo(-8, 114);
  ctx.bezierCurveTo(-20, 90, -31, 46, -33, -6);
  ctx.bezierCurveTo(-35, -54, -27, -96, 0, -100);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,70,50,0.35)'; ctx.lineWidth = 1.4; ctx.stroke();
  // red cheatline along the body
  ctx.fillStyle = '#c23b2e';
  ctx.beginPath();
  ctx.moveTo(-32, 6); ctx.quadraticCurveTo(0, 18, 32, 6);
  ctx.lineTo(31, 21); ctx.quadraticCurveTo(0, 33, -31, 21);
  ctx.closePath(); ctx.fill();
  // cowling vents + exhaust stubs
  ctx.fillStyle = '#4a4234';
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.ellipse(s * 24, -66, 5, 10, s * 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(s * 29 - 2.5, -36, 5, 14);
  }
  // exhaust puffs when working hard
  if (p.engineOn && p.throttle > 0.55 && !p.onGround) {
    ctx.fillStyle = 'rgba(235,238,242,0.35)';
    for (let i = 0; i < 3; i++) {
      const t = ((time * 2.2 + i / 3) % 1);
      ctx.beginPath();
      ctx.arc((i % 2 ? 40 : -40) + Math.sin(time * 9 + i) * 4, -18 + t * 92,
        5 + t * 15, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ---- canopy ------------------------------------------------------------------
  const glass = ctx.createLinearGradient(-30, -70, 30, 6);
  glass.addColorStop(0, '#bfe3f5'); glass.addColorStop(0.45, '#5d93b8');
  glass.addColorStop(1, '#2c5878');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(0, -78);
  ctx.bezierCurveTo(20, -76, 25, -44, 22, -12);
  ctx.bezierCurveTo(20, 2, 11, 9, 0, 9);
  ctx.bezierCurveTo(-11, 9, -20, 2, -22, -12);
  ctx.bezierCurveTo(-25, -44, -20, -76, 0, -78);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#33424f'; ctx.lineWidth = 2.4; ctx.stroke();
  // canopy frames + pilot silhouette + glint
  ctx.strokeStyle = 'rgba(30,44,56,0.85)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-22, -26); ctx.quadraticCurveTo(0, -19, 22, -26); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -78); ctx.lineTo(0, 8); ctx.stroke();
  ctx.fillStyle = 'rgba(24,34,44,0.75)';
  ctx.beginPath(); ctx.arc(0, -20, 8.5, 0, Math.PI * 2); ctx.fill();    // helmet
  ctx.beginPath(); ctx.ellipse(0, 1, 12, 8.5, 0, 0, Math.PI * 2); ctx.fill(); // shoulders
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.moveTo(-15, -66); ctx.lineTo(-5, -69); ctx.lineTo(-12, -32); ctx.lineTo(-18, -30);
  ctx.closePath(); ctx.fill();
  // spinner
  ctx.fillStyle = '#c23b2e';
  ctx.beginPath(); ctx.ellipse(0, -88, 10, 15, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(-3, -94, 3.4, 6, -0.3, 0, Math.PI * 2); ctx.fill();

  // ---- vertical fin over the rear fuselage (nearest the camera) ----------
  const finGrad = ctx.createLinearGradient(-14, 0, 14, 0);
  finGrad.addColorStop(0, '#a93226'); finGrad.addColorStop(0.5, '#e05240');
  finGrad.addColorStop(1, '#93301f');
  ctx.fillStyle = finGrad;
  ctx.beginPath();
  ctx.moveTo(0, 26);                                     // leading edge root
  ctx.quadraticCurveTo(13, 62, 15, 104);
  ctx.lineTo(9, 118); ctx.lineTo(-9, 118); ctx.lineTo(-15, 104);
  ctx.quadraticCurveTo(-13, 62, 0, 26);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,30,20,0.5)'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.fillStyle = '#f6ead2';
  ctx.beginPath();
  ctx.moveTo(-13, 78); ctx.lineTo(13, 66); ctx.lineTo(14, 86); ctx.lineTo(-14, 98);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#20303f';
  ctx.font = 'bold 12px Arial'; ctx.textAlign = 'center';
  ctx.fillText('SI-09', 0, 60);
  // rudder hinge line
  ctx.strokeStyle = 'rgba(90,30,20,0.45)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(0, 34); ctx.lineTo(0, 114); ctx.stroke();

  // ---- landing gear -------------------------------------------------------------
  if (p.gearDown) {
    for (const s of [-1, 1]) {
      ctx.strokeStyle = '#3c4652'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(s * 58, 52); ctx.lineTo(s * 74, 104); ctx.stroke();
      ctx.strokeStyle = '#8d99a6'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(s * 58, 52); ctx.lineTo(s * 74, 104); ctx.stroke();
      // wheel with hub + tyre tread hint
      ctx.fillStyle = '#22262c';
      ctx.beginPath(); ctx.ellipse(s * 76, 116, 13, 17, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#c8d0d8';
      ctx.beginPath(); ctx.arc(s * 76, 116, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#5a6672';
      ctx.beginPath(); ctx.arc(s * 76, 116, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    // nose wheel
    ctx.strokeStyle = '#3c4652'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(0, 30); ctx.lineTo(0, 74); ctx.stroke();
    ctx.fillStyle = '#22262c';
    ctx.beginPath(); ctx.ellipse(0, 84, 9, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c8d0d8';
    ctx.beginPath(); ctx.arc(0, 84, 4, 0, Math.PI * 2); ctx.fill();
  }
  // tail beacon
  if ((time % 1.4) < 0.12) {
    ctx.fillStyle = 'rgba(255,70,50,0.95)';
    ctx.beginPath(); ctx.arc(0, 112, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,70,50,0.3)';
    ctx.beginPath(); ctx.arc(0, 112, 15, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// Elliptical ground shadow, projected by main onto the terrain.
export function drawPlaneShadow(ctx, sx, sy, size, alpha) {
  ctx.save();
  ctx.fillStyle = `rgba(18,34,24,${alpha})`;
  ctx.beginPath(); ctx.ellipse(sx, sy, size, size * 0.30, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(sx, sy, size * 0.22, size * 0.52, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
