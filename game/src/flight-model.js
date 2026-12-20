// flight-model.js — aircraft state and the arcade-but-honest flight physics.
// Units: position metres (x east, y north), altitude feet, speed knots,
// heading radians clockwise from north, pitch/roll radians.

export const FT_PER_M = 3.28084;
export const KT_TO_MS = 0.514444;

export function createPlane() {
  return {
    x: -5200, y: -3100,          // south-west of the island, over the sea
    altFt: 1150,
    heading: 0.72,               // ~041 degrees, toward the coast and ring 1
    speedKt: 98,
    pitch: 0.02,                 // positive = nose up
    roll: 0,                     // positive = banked right
    throttle: 0.62,
    fuel: 100,                   // percent
    hull: 100,                   // percent
    gearDown: false,
    flaps: 0,                    // 0, 1, 2 stages
    brake: false,
    vsFpm: 0,                    // vertical speed, feet per minute
    stalled: false,
    engineOn: true,
    onGround: false,
    shake: 0,
    propAngle: 0,
    gForce: 1,
    distanceM: 0,
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

// input: { pitch: -1..1 (1 = climb), roll: -1..1 (1 = bank right),
//          throttleDelta: -1..1, brake: bool }
// env:   { groundFt } terrain height under the plane.
// Returns events: { stall, hardHit, touchdown } for the caller to score.
export function stepFlight(p, input, dt, env) {
  const events = { stall: false, hardHit: 0, touchdown: null };
  if (p.onGround) return stepRollout(p, input, dt, events);

  // --- throttle -----------------------------------------------------------
  if (p.fuel > 0) {
    p.throttle = clamp(p.throttle + input.throttleDelta * dt * 0.55, 0, 1);
    p.fuel = Math.max(0, p.fuel - dt * (0.10 + p.throttle * 0.42));
    p.engineOn = p.fuel > 0;
  } else {
    p.throttle = Math.max(0, p.throttle - dt * 0.8);
    p.engineOn = false;
  }

  // --- attitude -----------------------------------------------------------
  const stallSpeed = 56 - p.flaps * 6;               // flaps lower the stall
  p.stalled = p.speedKt < stallSpeed;
  const authority = clamp(p.speedKt / 80, 0.25, 1);  // controls go mushy slow
  const targetRoll = input.roll * 0.95 * authority;
  p.roll = lerp(p.roll, targetRoll, 1 - Math.exp(-dt * 3.2));
  let targetPitch = input.pitch * 0.42 * authority;
  if (p.stalled) targetPitch = -0.34;                // nose drops in a stall
  p.pitch = lerp(p.pitch, targetPitch, 1 - Math.exp(-dt * 2.4));
  p.gForce = 1 / Math.max(0.35, Math.cos(p.roll)) + Math.max(0, p.pitch) * 1.4;

  // --- heading: banked lift turns the plane -------------------------------
  const turnRate = Math.tan(clamp(p.roll, -1.1, 1.1)) * 9.81 /
    Math.max(28, p.speedKt * KT_TO_MS);
  p.heading += turnRate * dt;

  // --- speed: thrust vs drag vs gravity along the flight path -------------
  const thrust = p.engineOn ? p.throttle * 15.5 : 0;             // knots / s
  const drag = 0.00042 * p.speedKt * p.speedKt                  // parasite
    + (p.gearDown ? 1.9 : 0) + p.flaps * 1.15                    // gear / flaps
    + Math.abs(p.roll) * 1.1;                                    // turn drag
  const gravity = Math.sin(p.pitch) * 19.0;                      // climb bleeds speed
  p.speedKt = clamp(p.speedKt + (thrust - drag - gravity) * dt, 18, 215);

  // --- vertical motion ------------------------------------------------------
  const speedMs = p.speedKt * KT_TO_MS;
  let climbMs = Math.sin(p.pitch) * speedMs;
  if (p.stalled) climbMs -= (stallSpeed - p.speedKt) * 0.55;     // sink in stall
  if (p.flaps > 0 && p.speedKt > stallSpeed) climbMs += p.flaps * 0.7;
  p.vsFpm = climbMs * FT_PER_M * 60;
  p.altFt += climbMs * FT_PER_M * dt;

  // --- horizontal motion ----------------------------------------------------
  const groundSpeed = Math.cos(p.pitch) * speedMs;
  p.x += Math.sin(p.heading) * groundSpeed * dt;
  p.y += Math.cos(p.heading) * groundSpeed * dt;
  p.distanceM += groundSpeed * dt;
  p.propAngle += dt * (p.engineOn ? 14 + p.throttle * 46 : 3);
  p.shake = p.stalled ? Math.min(1, p.shake + dt * 3) : Math.max(0, p.shake - dt * 2);

  // --- ground contact ---------------------------------------------------------
  const clearance = p.altFt - env.groundFt;
  if (clearance <= 6) {
    const sinkFpm = -p.vsFpm;
    events.touchdown = {
      sinkFpm, speedKt: p.speedKt, roll: p.roll, pitch: p.pitch,
      gearDown: p.gearDown, overRunway: !!env.overRunway,
      centreOffsetM: env.centreOffsetM ?? 999,
      headingErrorDeg: env.headingErrorDeg ?? 180,
    };
    const gentle = sinkFpm < 520 && Math.abs(p.roll) < 0.22 && p.speedKt < 118;
    if (!gentle || sinkFpm > 1150) {
      const dmg = clamp((sinkFpm - 420) / 14, 6, 100) + (p.gearDown ? 0 : 22);
      p.hull = Math.max(0, p.hull - dmg);
      events.hardHit = dmg;
    } else if (!p.gearDown) {
      p.hull = Math.max(0, p.hull - 18);           // belly scrape
      events.hardHit = 18;
    }
    p.altFt = env.groundFt + 6;
    p.onGround = true;
    p.vsFpm = 0;
    p.pitch = lerp(p.pitch, 0, 0.7);
    p.roll = lerp(p.roll, 0, 0.7);
  }
  if (p.altFt > 9500) { p.altFt = 9500; }           // soft ceiling
  return events;
}

// Ground roll after touchdown: brake, steer a little, or take off again
// if the pilot opens the throttle and pulls up with enough speed.
function stepRollout(p, input, dt, events) {
  if (p.fuel > 0) p.throttle = clamp(p.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  const accel = (p.engineOn ? p.throttle * 11 : 0)
    - (input.brake ? 15 : 2.2) - 0.0016 * p.speedKt * p.speedKt;
  p.speedKt = clamp(p.speedKt + accel * dt, 0, 160);
  p.heading += input.roll * dt * clamp(p.speedKt / 60, 0, 0.5) * 0.35;
  const speedMs = p.speedKt * KT_TO_MS;
  p.x += Math.sin(p.heading) * speedMs * dt;
  p.y += Math.cos(p.heading) * speedMs * dt;
  p.distanceM += speedMs * dt;
  p.propAngle += dt * (p.engineOn ? 14 + p.throttle * 46 : 3);
  p.roll = lerp(p.roll, 0, 1 - Math.exp(-dt * 4));
  if (input.pitch > 0.4 && p.speedKt > 62 && p.gearDown) {
    p.onGround = false;                              // touch-and-go / take-off
    p.pitch = 0.16;
    p.altFt += 14;
    events.liftoff = true;
  }
  return events;
}

export function headingDeg(p) {
  return ((p.heading * 180 / Math.PI) % 360 + 360) % 360;
}
