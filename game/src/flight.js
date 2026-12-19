(function () {
  'use strict';

  const FL = (globalThis.Foglight = globalThis.Foglight || {});

  const DEG = Math.PI / 180;
  const RAD = 180 / Math.PI;
  const MPS_TO_KT = 1.943844;
  const M_TO_FT = 3.28084;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function wrapAngle(a) {
    let r = a % (Math.PI * 2);
    if (r < 0) r += Math.PI * 2;
    return r;
  }

  function angleDiff(target, current) {
    let d = (target - current) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function createMissionState(world, routeId, opts) {
    const options = opts || {};
    const route =
      world.routes.find((r) => r.id === routeId) || world.routes[0];
    const rw = world.runway;

    const rings = route.rings.map((r, idx) => ({
      index: idx,
      number: idx + 1,
      x: r.x,
      y: r.y,
      z: r.z,
      r: r.r,
      yaw: (r.yaw || 0) * DEG,
      label: r.label || 'Waypoint ' + (idx + 1),
      fuel: !!r.fuel,
      cleared: false,
      perfect: false
    }));

    return {
      mode: options.mode || 'playing', // 'title' | 'playing' | 'paused' | 'complete' | 'failed'
      cameraMode: options.cameraMode || 'chase', // 'chase' | 'cockpit'
      route,
      routeId: route.id,
      time: 0,
      missionTime: 0,
      simTick: 0,
      invertPitch: !!options.invertPitch,

      // Aircraft kinematics (meters, radians, m/s)
      plane: {
        x: rw.x,
        y: rw.elevation + 1.8,
        z: rw.zStart + 42,
        prevX: rw.x,
        prevY: rw.elevation + 1.8,
        prevZ: rw.zStart + 42,
        heading: 0,
        pitch: 0.03,
        roll: 0,
        speed: 0,
        vy: 0,
        throttle: 0.14,
        gearDown: true,
        flaps: 1, // 0, 1, 2
        onGround: true,
        stalling: false,
        stallTimer: 0,
        propAngle: 0,
        aileron: 0,
        elevator: 0,
        rudder: 0,
        agl: 0,
        fuel: 100,
        hull: 100,
        scrapeCooldown: 0,
        refuelCooldown: 0
      },

      // Chase camera smoothing state
      cam: {
        x: rw.x,
        y: rw.elevation + 9,
        z: rw.zStart + 10,
        yaw: 0,
        pitch: -0.05,
        roll: 0,
        shake: 0,
        shakeX: 0,
        shakeY: 0,
        orbitAngle: 0.45
      },

      // Mission progress
      rings,
      activeRingIndex: 0,
      ringsCleared: 0,
      perfectCount: 0,
      score: 0,
      ringScore: 0,
      perfectScore: 0,
      timeBonus: 0,
      fuelBonus: 0,
      hullBonus: 0,
      landingBonus: 0,
      allRingsDone: false,
      onFinalApproach: false,
      touchdownRecorded: false,
      landingVerdict: '',
      landingSinkRate: 0,
      landingSpeedKt: 0,
      rolloutTimer: 0,
      grade: 'A',
      failReason: '',
      bannerText: 'HOLD SHIFT TO THROTTLE UP — TAKE OFF NORTH',
      bannerTimer: 6.5,

      // Visual FX
      contrails: [],
      particles: [],
      floaters: [],
      wisps: [],
      events: [] // consumed by audio engine each step
    };
  }

  function pushEvent(state, type, data) {
    state.events.push({ type, data: data || {} });
  }

  function addFloater(state, text, sub, color, sx, sy) {
    state.floaters.push({
      text,
      sub: sub || '',
      color: color || '#ffd977',
      x: sx != null ? sx : 0.5,
      y: sy != null ? sy : 0.34,
      life: 2.2,
      maxLife: 2.2
    });
  }

  function spawnRingBurst(state, x, y, z, count, isFuel, rng, opts) {
    const rand = rng || Math.random;
    const o = opts || {};
    const n = count || 30;
    const yaw = o.yaw != null ? o.yaw : (state.plane ? state.plane.heading : 0);
    const ringR = o.radius != null ? o.radius : 13;
    const axialSpread = o.axialSpread != null ? o.axialSpread : 3.2;
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);

    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (rand() - 0.5) * 0.22;
      // Weighted denser right along the ring rim, trailing sparsely outward
      const radialBand = rand() * rand();
      const rad = ringR * (0.88 + radialBand * 0.58);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const axial = (rand() - 0.5) * axialSpread;

      // Local ring basis: right = (cosY, 0, -sinY), up = (0, 1, 0), normal = (sinY, 0, cosY)
      const ox = cosY * ca * rad + sinY * axial;
      const oy = sa * rad;
      const oz = -sinY * ca * rad + cosY * axial;
      const spd = 8 + rand() * 18;
      const fade = clamp(1 - radialBand * 0.72, 0.24, 1.0);
      const col = isFuel
        ? i % 3 === 0 ? '#9affd6' : '#ffda6b'
        : i % 4 === 0 ? '#fff4c2' : i % 2 === 0 ? '#ffd252' : '#ff9f3c';

      state.particles.push({
        x: x + ox,
        y: y + oy,
        z: z + oz,
        vx: cosY * ca * spd,
        vy: sa * spd + 1.5,
        vz: -sinY * ca * spd,
        life: 0.75 + rand() * 0.65,
        maxLife: 1.4,
        size: (0.42 + rand() * 0.62) * (1 - radialBand * 0.35),
        fade,
        glint: i % 3 === 0 && radialBand < 0.52,
        color: col,
        kind: 'spark'
      });
    }
  }

  function spawnDustPuffs(state, x, y, z, count, rng, opts) {
    const rand = rng || Math.random;
    const o = opts || {};
    const n = count || 12;
    const spread = o.spread != null ? o.spread : 3.2;
    const sMin = o.sizeMin != null ? o.sizeMin : 1.4;
    const sMax = o.sizeMax != null ? o.sizeMax : 2.8;
    const alpha = o.alpha != null ? o.alpha : 0.34;
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2;
      const spd = 1.5 + rand() * 5;
      state.particles.push({
        x: x + (rand() - 0.5) * spread,
        y: y + 0.25 + rand() * 0.75,
        z: z + (rand() - 0.5) * spread,
        vx: Math.cos(a) * spd,
        vy: 1.0 + rand() * 2.2,
        vz: Math.sin(a) * spd - 3,
        life: 0.9 + rand() * 0.7,
        maxLife: 1.6,
        size: sMin + rand() * (sMax - sMin),
        alpha,
        color: '#e8d7be',
        kind: 'dust'
      });
    }
  }

  function computeWingtips(p) {
    const sinH = Math.sin(p.heading);
    const cosH = Math.cos(p.heading);
    const cosR = Math.cos(p.roll);
    const sinR = Math.sin(p.roll);
    // Aircraft right vector with bank
    const rx = cosH * cosR;
    const ry = -sinR;
    const rz = -sinH * cosR;
    const halfSpan = 5.55;
    const backOffset = 0.65;
    const bx = p.x - sinH * backOffset;
    const by = p.y + 1.12;
    const bz = p.z - cosH * backOffset;
    return {
      lx: bx - rx * halfSpan,
      ly: by - ry * halfSpan,
      lz: bz - rz * halfSpan,
      rx: bx + rx * halfSpan,
      ry: by + ry * halfSpan,
      rz: bz + rz * halfSpan
    };
  }

  function finalizeMissionComplete(state) {
    const p = state.plane;
    const route = state.route;
    state.mode = 'complete';
    state.timeBonus = Math.max(
      0,
      Math.round((route.parTime * 1.35 - state.missionTime) * 14)
    );
    state.fuelBonus = Math.round(p.fuel * 8);
    state.hullBonus = Math.round(p.hull * 6);
    state.score =
      state.ringScore +
      state.perfectScore +
      state.landingBonus +
      state.timeBonus +
      state.fuelBonus +
      state.hullBonus;

    const maxRef = route.rings.length * 600 + 2600;
    const ratio = state.score / Math.max(1, maxRef);
    if (ratio >= 0.88 && state.landingVerdict === 'SMOOTH' && p.hull >= 80) {
      state.grade = 'S';
    } else if (ratio >= 0.72 && p.hull >= 50) {
      state.grade = 'A';
    } else if (ratio >= 0.52) {
      state.grade = 'B';
    } else {
      state.grade = 'C';
    }
    pushEvent(state, 'complete', { grade: state.grade, score: state.score });
  }

  function triggerFailure(state, reason) {
    if (state.mode === 'failed' || state.mode === 'complete') return;
    state.mode = 'failed';
    state.failReason = reason;
    state.cam.shake = Math.max(state.cam.shake, 1.0);
    pushEvent(state, 'fail', { reason });
  }

  function checkRingPass(state, world) {
    if (state.allRingsDone) return;
    const ring = state.rings[state.activeRingIndex];
    if (!ring || ring.cleared) return;

    const p = state.plane;
    // Closest point on segment prev -> curr to ring center
    const dx = p.x - p.prevX;
    const dy = p.y - p.prevY;
    const dz = p.z - p.prevZ;
    const segLenSq = dx * dx + dy * dy + dz * dz;
    let t = 1;
    if (segLenSq > 0.0001) {
      t = clamp(
        ((ring.x - p.prevX) * dx +
          (ring.y - p.prevY) * dy +
          (ring.z - p.prevZ) * dz) /
          segLenSq,
        0,
        1
      );
    }
    const cx = p.prevX + dx * t;
    const cy = p.prevY + dy * t;
    const cz = p.prevZ + dz * t;
    const dist = Math.hypot(cx - ring.x, cy - ring.y, cz - ring.z);

    if (dist <= ring.r * 1.18) {
      ring.cleared = true;
      state.ringsCleared++;
      let pts = 500;
      let label = '+500';
      let sub = 'RING ' + ring.number + '/' + state.rings.length + ' · ' + ring.label.toUpperCase();
      let col = '#ffdc70';

      if (dist <= ring.r * 0.48) {
        pts = 650;
        ring.perfect = true;
        state.perfectCount++;
        state.perfectScore += 150;
        state.ringScore += 500;
        label = '+650';
        sub = 'BULLSEYE · RING ' + ring.number + '/' + state.rings.length;
        col = '#fff099';
      } else if (dist > ring.r * 0.94) {
        // Clipped outer brass frame!
        pts = 250;
        state.ringScore += 250;
        p.hull = clamp(p.hull - 12, 0, 100);
        state.cam.shake = Math.max(state.cam.shake, 0.55);
        label = '+250';
        sub = 'FRAME CLIP! HULL -12%';
        col = '#ff9d5c';
        pushEvent(state, 'scrape', { intensity: 0.65 });
      } else {
        state.ringScore += 500;
      }

      state.score += pts;
      spawnRingBurst(state, ring.x, ring.y, ring.z, 32, ring.fuel, null, { yaw: ring.yaw, radius: ring.r * 0.55 });
      addFloater(state, label, sub, col, 0.5, 0.34);

      if (ring.fuel) {
        p.fuel = clamp(p.fuel + 38, 0, 100);
        state.score += 250;
        addFloater(state, 'FUEL +38%', 'AERIAL MAIL DROP', '#7ef7c4', 0.5, 0.44);
        pushEvent(state, 'fuel', {});
      } else {
        pushEvent(state, 'ring', { perfect: ring.perfect, index: ring.number });
      }

      if (p.hull <= 0) {
        triggerFailure(state, 'Airframe broken after clipping ring frame.');
        return;
      }

      state.activeRingIndex++;
      if (state.activeRingIndex >= state.rings.length) {
        state.allRingsDone = true;
        state.bannerText = 'ALL MAIL DELIVERED — RETURN TO TERNHOLM RUNWAY';
        state.bannerTimer = 6.0;
      } else {
        const nxt = state.rings[state.activeRingIndex];
        state.bannerText = 'NEXT: RING ' + nxt.number + ' · ' + nxt.label.toUpperCase();
        state.bannerTimer = 3.2;
      }
    }
  }

  function stepFlight(state, world, input, rawDt) {
    const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0.016, 0, 0.05);
    state.events.length = 0;
    state.time += dt;
    state.simTick++;

    // Title screen slow scenic orbit around archipelago
    if (state.mode === 'title') {
      state.cam.orbitAngle += dt * 0.085;
      const a = state.cam.orbitAngle;
      const p = state.plane;
      // Gently fly plane in a sweeping showcase circle over the strait
      p.heading = wrapAngle(a + Math.PI * 0.5);
      p.x = 20 + Math.cos(a) * 280;
      p.z = 80 + Math.sin(a) * 260;
      p.y = 132 + Math.sin(a * 2) * 14;
      p.roll = 0.24;
      p.pitch = Math.cos(a * 2) * 0.04;
      p.speed = 48;
      p.throttle = 0.72;
      p.gearDown = false;
      p.flaps = 0;
      p.onGround = false;
      p.propAngle += dt * 48;

      state.cam.x = p.x - Math.sin(p.heading) * 34 + Math.cos(p.heading) * 12;
      state.cam.y = p.y + 9;
      state.cam.z = p.z - Math.cos(p.heading) * 34 - Math.sin(p.heading) * 12;
      state.cam.yaw = wrapAngle(p.heading - 0.14);
      state.cam.pitch = -0.14;
      state.cam.roll = p.roll * 0.25;
      updateParticlesAndFx(state, dt);
      return;
    }

    if (state.mode !== 'playing') {
      // Keep prop/particles ticking gently on complete screen for alive feel
      if (state.mode === 'complete') {
        state.plane.propAngle += dt * 10;
        updateParticlesAndFx(state, dt);
      }
      return;
    }

    const p = state.plane;
    const route = state.route;
    const rw = world.runway;
    state.missionTime += dt;
    if (state.bannerTimer > 0) state.bannerTimer = Math.max(0, state.bannerTimer - dt);
    if (p.scrapeCooldown > 0) p.scrapeCooldown = Math.max(0, p.scrapeCooldown - dt);
    if (p.refuelCooldown > 0) p.refuelCooldown = Math.max(0, p.refuelCooldown - dt);

    p.prevX = p.x;
    p.prevY = p.y;
    p.prevZ = p.z;

    // Input extraction
    const pitchRaw = clamp((input.pitch || 0) * (state.invertPitch ? -1 : 1), -1, 1);
    const rollRaw = clamp(input.roll || 0, -1, 1);
    const throttleDelta = clamp(input.throttleDelta || 0, -1, 1);

    p.throttle = clamp(p.throttle + throttleDelta * 0.65 * dt, 0, 1);
    if (p.fuel <= 0) {
      p.throttle = 0;
    }

    // Visual control surface deflections
    p.aileron += (rollRaw - p.aileron) * Math.min(1, dt * 10);
    p.elevator += (pitchRaw - p.elevator) * Math.min(1, dt * 10);

    // Fuel consumption
    const burnRate = (0.16 + p.throttle * 0.78) * route.fuelBurnScale;
    if (p.speed > 2 || p.throttle > 0.16) {
      p.fuel = clamp(p.fuel - burnRate * dt, 0, 100);
    }

    const gearDrag = p.gearDown ? 0.0052 : 0;
    const flapDrag = p.flaps * 0.0068;
    const flapLiftBonus = p.flaps * 2.2;
    const stallSpeed = 24.5 - flapLiftBonus; // m/s (~48 KT clean, ~39 KT flaps 2)
    const thrustAvail = p.fuel > 0 ? p.throttle * 26.5 : 0;

    if (p.onGround) {
      // Runway taxi / takeoff / rollout physics
      p.roll += (0 - p.roll) * Math.min(1, dt * 8);
      const wheelBrake = (p.throttle < 0.08 || state.touchdownRecorded) ? 10.5 : 0;
      const rollingDrag = 1.6 + 0.004 * p.speed * p.speed + flapDrag * 120 + wheelBrake;
      p.speed = clamp(p.speed + (thrustAvail - rollingDrag) * dt, 0, 74);

      // Gentle ground steering
      const steerRate = clamp(p.speed / 18, 0.18, 1.0) * 0.55;
      p.heading = wrapAngle(p.heading + rollRaw * steerRate * dt);
      p.rudder = rollRaw;

      // Move horizontally along runway
      p.x += Math.sin(p.heading) * p.speed * dt;
      p.z += Math.cos(p.heading) * p.speed * dt;
      const groundH = world.heightAt(p.x, p.z);
      const gearOffset = p.gearDown ? 1.8 : 0.7;
      p.y = groundH + gearOffset;
      p.vy = 0;
      p.agl = 0;
      p.stalling = false;

      // Pitch rotation on takeoff when fast enough
      const rotateSpeed = 25.5 - p.flaps * 1.8;
      if (p.speed >= rotateSpeed && pitchRaw > 0.08 && !state.touchdownRecorded) {
        p.pitch = clamp(p.pitch + pitchRaw * 0.9 * dt, 0.02, 0.32);
        if (p.pitch > 0.11 || p.speed > rotateSpeed + 8) {
          p.onGround = false;
          p.vy = Math.sin(p.pitch) * p.speed;
          state.bannerText = 'AIRBORNE — THREAD THE GOLDEN MAIL RINGS';
          state.bannerTimer = 3.5;
        }
      } else if (p.speed > rotateSpeed + 13 && p.throttle > 0.7 && !state.touchdownRecorded) {
        // Auto-lift off smoothly at high takeoff speed
        p.pitch = 0.14;
        p.onGround = false;
        p.vy = Math.sin(p.pitch) * p.speed;
      } else {
        p.pitch += (0.03 - p.pitch) * Math.min(1, dt * 6);
      }

      // Off-runway grass roughness / water check
      if (groundH < 0.8) {
        triggerFailure(state, 'Ran off the island into the sea.');
        return;
      }
      if (!world.isOnRunway(p.x, p.z, 6) && p.speed > 14) {
        p.speed = Math.max(0, p.speed - 9 * dt);
        state.cam.shake = Math.max(state.cam.shake, 0.18);
      }

      // Mid-route runway refuel option
      if (
        !state.allRingsDone &&
        world.isOnRunway(p.x, p.z, 2) &&
        p.fuel < 95 &&
        p.speed < 20 &&
        p.refuelCooldown <= 0
      ) {
        p.fuel = 100;
        p.refuelCooldown = 12;
        addFloater(state, 'REFUELED 100%', 'TERNHOLM APRON SERVICE', '#7ef7c4', 0.5, 0.36);
        pushEvent(state, 'fuel', {});
      }

      // Complete mission once landed after all rings and slowed down
      if (state.touchdownRecorded && state.allRingsDone) {
        state.rolloutTimer += dt;
        if (p.speed > 5 && Math.random() < 0.45) {
          spawnDustPuffs(state, p.x, rw.elevation, p.z, 1);
        }
        if (p.speed < 14 || state.rolloutTimer >= 2.1) {
          finalizeMissionComplete(state);
          return;
        }
      }
    } else {
      // Airborne 3D Flight Dynamics
      const airAuthority = clamp((p.speed - 10) / 30, 0.35, 1.15);

      // Roll & auto-leveling gentle stability
      if (Math.abs(rollRaw) > 0.02) {
        p.roll = clamp(p.roll + rollRaw * 1.75 * airAuthority * dt, -1.16, 1.16);
      } else {
        // Gentle dihedral self-leveling when stick centered
        p.roll *= Math.pow(0.55, dt);
      }

      // Pitch control
      if (Math.abs(pitchRaw) > 0.02) {
        p.pitch = clamp(p.pitch + pitchRaw * 1.15 * airAuthority * dt, -0.78, 0.72);
      } else {
        // Gentle longitudinal trim toward level flight
        p.pitch += (0.01 - p.pitch) * Math.min(1, dt * 0.45);
      }

      // Stall check
      if (p.speed < stallSpeed) {
        p.stalling = true;
        p.stallTimer += dt;
        // Nose drops to recover airspeed + subtle wing wobble
        p.pitch = clamp(p.pitch - 0.52 * dt, -0.58, 0.72);
        p.roll = clamp(p.roll + Math.sin(state.time * 9.5) * 0.25 * dt, -1.16, 1.16);
        if (Math.floor(state.time * 3.5) !== Math.floor((state.time - dt) * 3.5)) {
          pushEvent(state, 'stall', {});
        }
      } else {
        p.stalling = false;
        p.stallTimer = 0;
      }

      // Coordinated bank-to-turn yaw
      const speedNorm = clamp(p.speed / 46, 0.55, 1.45);
      const turnRate = (Math.sin(p.roll) * 0.92) / speedNorm;
      p.heading = wrapAngle(p.heading + turnRate * dt);
      p.rudder = clamp(Math.sin(p.roll) * 0.65, -1, 1);

      // Speed: thrust vs quadratic drag + climb bleed / dive build
      const baseDrag = 0.0086 + gearDrag + flapDrag + Math.abs(Math.sin(p.roll)) * 0.0022;
      const dragAcc = baseDrag * p.speed * p.speed;
      const gravityAcc = -Math.sin(p.pitch) * 14.8;
      p.speed = clamp(p.speed + (thrustAvail - dragAcc + gravityAcc) * dt, 12, 82);

      // Velocity vector + lift/sink + crosswind drift
      const cosP = Math.cos(p.pitch);
      const sinP = Math.sin(p.pitch);
      const groundH = world.heightAt(p.x, p.z);
      p.agl = Math.max(0, p.y - Math.max(0, groundH));

      // Ground effect cushion below 18m AGL
      const groundEffect = p.agl < 18 ? (1 - p.agl / 18) * 1.9 : 0;
      const stallSink = p.stalling ? (stallSpeed - p.speed) * 0.65 : 0;
      const bankSink = (1 - Math.cos(p.roll)) * 3.2;

      const vx = Math.sin(p.heading) * cosP * p.speed + route.windX;
      const vz = Math.cos(p.heading) * cosP * p.speed + route.windZ;
      const vy = sinP * p.speed - stallSink - bankSink + groundEffect;

      p.x += vx * dt;
      p.y = clamp(p.y + vy * dt, -2, 480);
      p.z += vz * dt;
      p.vy = vy;

      // Keep aircraft within generous archipelago airspace boundary (soft turn-back warning)
      const worldRad = Math.hypot(p.x, p.z - 120);
      if (worldRad > 2350) {
        const backYaw = Math.atan2(-p.x, 120 - p.z);
        p.heading = wrapAngle(p.heading + angleDiff(backYaw, p.heading) * dt * 1.5);
        state.bannerText = 'TURNING BACK INTO FOGLIGHT AIRSPACE';
        state.bannerTimer = 2.0;
      }

      // Check ring threading
      checkRingPass(state, world);

      // Update Final Approach detection
      const distRunway = Math.hypot(p.x - rw.x, p.z - rw.zStart);
      const alignErr = Math.abs(Math.sin(p.heading));
      state.onFinalApproach =
        state.allRingsDone &&
        distRunway < 1050 &&
        Math.abs(p.x - rw.x) < 165 &&
        alignErr < 0.42 &&
        p.agl < 175;

      // Ground / Runway / Sea contact check
      const newGroundH = world.heightAt(p.x, p.z);
      const surfaceY = Math.max(0, newGroundH);
      const gearOffset = p.gearDown ? 1.8 : 0.7;
      p.agl = Math.max(0, p.y - surfaceY);

      if (p.y <= surfaceY + gearOffset) {
        if (newGroundH <= 0.35) {
          // Splashed into the sea
          p.y = 0.2;
          p.hull = 0;
          spawnDustPuffs(state, p.x, 0.5, p.z, 22);
          triggerFailure(state, 'Ditched into the sea.');
          return;
        }

        if (world.isOnRunway(p.x, p.z, 4)) {
          // Runway touchdown!
          const sinkRate = Math.max(0, -p.vy);
          const speedKt = p.speed * MPS_TO_KT;
          const bankAbs = Math.abs(p.roll);
          const runwayAlign = Math.abs(Math.sin(p.heading));

          if (sinkRate > 12.8 || bankAbs > 0.62 || runwayAlign > 0.58 || p.speed > 68) {
            p.hull = 0;
            spawnDustPuffs(state, p.x, rw.elevation, p.z, 26);
            triggerFailure(
              state,
              'Crash landing on runway (sink rate ' +
                Math.round(sinkRate * 196.85) +
                ' fpm, bank ' +
                Math.round(bankAbs * RAD) +
                '°).'
            );
            return;
          }

          p.onGround = true;
          p.y = rw.elevation + gearOffset;
          p.pitch = 0.03;
          p.roll = 0;
          state.landingSinkRate = sinkRate;
          state.landingSpeedKt = speedKt;

          if (!p.gearDown) {
            p.hull = clamp(p.hull - 38, 0, 100);
            state.cam.shake = 0.85;
            spawnRingBurst(state, p.x, rw.elevation + 1, p.z, 18, false);
            pushEvent(state, 'scrape', { intensity: 0.95 });
            if (p.hull <= 0) {
              triggerFailure(state, 'Belly crash — landing gear was retracted!');
              return;
            }
            state.landingVerdict = 'BELLY';
            state.landingBonus = 150;
            addFloater(state, 'GEAR UP!', 'BELLY LANDING · HULL -38%', '#ff7d5c', 0.5, 0.34);
          } else if (sinkRate <= 4.3 && speedKt <= 94 && Math.abs(p.x - rw.x) <= 13) {
            state.landingVerdict = 'SMOOTH';
            state.landingBonus = 1000;
            state.cam.shake = 0.12;
            spawnDustPuffs(state, p.x, rw.elevation, p.z, 14);
            pushEvent(state, 'touchdown', { hardness: 0.25 });
            addFloater(state, 'SMOOTH TOUCHDOWN', '+1,000 LANDING BONUS', '#9df5be', 0.5, 0.34);
          } else if (sinkRate <= 7.8 && speedKt <= 112) {
            state.landingVerdict = 'FIRM';
            state.landingBonus = 650;
            state.cam.shake = 0.34;
            spawnDustPuffs(state, p.x, rw.elevation, p.z, 18);
            pushEvent(state, 'touchdown', { hardness: 0.58 });
            addFloater(state, 'FIRM TOUCHDOWN', '+650 LANDING BONUS', '#ffd977', 0.5, 0.34);
          } else {
            p.hull = clamp(p.hull - 18, 0, 100);
            state.landingVerdict = 'HARD';
            state.landingBonus = 300;
            state.cam.shake = 0.65;
            spawnDustPuffs(state, p.x, rw.elevation, p.z, 24);
            pushEvent(state, 'touchdown', { hardness: 0.95 });
            if (p.hull <= 0) {
              triggerFailure(state, 'Airframe collapsed on hard runway touchdown.');
              return;
            }
            addFloater(state, 'HARD LANDING', 'HULL -18% · +300 BONUS', '#ffad5c', 0.5, 0.34);
          }

          if (state.allRingsDone) {
            state.touchdownRecorded = true;
            state.rolloutTimer = 0;
            p.throttle = 0;
          } else {
            // Touch-and-go refuel available
            if (p.fuel < 95) {
              p.fuel = 100;
              p.refuelCooldown = 10;
              addFloater(state, 'REFUELED 100%', 'TERNHOLM RUNWAY PIT STOP', '#7ef7c4', 0.5, 0.44);
              pushEvent(state, 'fuel', {});
            }
          }
        } else {
          // Terrain contact outside runway
          const impactSink = -p.vy;
          if (impactSink > 6.5 || p.speed > 54 || p.pitch < -0.25) {
            p.hull = 0;
            spawnDustPuffs(state, p.x, newGroundH, p.z, 24);
            triggerFailure(state, 'Crashed into island terrain.');
            return;
          }
          // Shallow terrain scrape: bounce up & damage hull
          p.y = newGroundH + gearOffset + 2.2;
          p.pitch = Math.max(0.14, p.pitch + 0.22);
          p.vy = Math.max(4, p.vy);
          if (p.scrapeCooldown <= 0) {
            p.hull = clamp(p.hull - 22, 0, 100);
            p.scrapeCooldown = 1.0;
            state.cam.shake = Math.max(state.cam.shake, 0.72);
            spawnDustPuffs(state, p.x, newGroundH, p.z, 12);
            pushEvent(state, 'scrape', { intensity: 0.85 });
            addFloater(state, 'TERRAIN SCRAPE!', 'PULL UP · HULL -22%', '#ff7d5c', 0.5, 0.34);
            if (p.hull <= 0) {
              triggerFailure(state, 'Hull destroyed by terrain impacts.');
              return;
            }
          }
        }
      }

      // Out of fuel & dropped too slow on ground check
      if (p.fuel <= 0 && p.agl > 15 && Math.floor(state.time * 1.5) !== Math.floor((state.time - dt) * 1.5)) {
        state.bannerText = 'FUEL EXHAUSTED — GLIDE TO TERNHOLM RUNWAY!';
        state.bannerTimer = 2.0;
      }

      // Wingtip contrail ribbons at speed
      if (p.speed > 36 && state.simTick % 2 === 0) {
        const wt = computeWingtips(p);
        state.contrails.push({
          lx: wt.lx, ly: wt.ly, lz: wt.lz,
          rx: wt.rx, ry: wt.ry, rz: wt.rz,
          age: 0,
          alpha: clamp((p.speed - 34) / 26 + Math.abs(p.roll) * 0.45, 0.2, 0.9)
        });
        if (state.contrails.length > 46) {
          state.contrails.shift();
        }
      }
    }

    // Out of fuel stranded off-runway check
    if (p.fuel <= 0 && p.onGround && p.speed < 2 && !state.allRingsDone && !world.isOnRunway(p.x, p.z, 6)) {
      triggerFailure(state, 'Ran out of fuel away from Ternholm airstrip.');
      return;
    }

    // Propeller rotation
    const rpmFactor = p.fuel > 0 ? 16 + p.throttle * 58 : Math.max(0, p.speed * 0.35);
    p.propAngle = (p.propAngle + rpmFactor * dt) % (Math.PI * 2);

    // Update camera smoothly
    updateCamera(state, dt);

    // Update particles, contrails, wisps, floaters
    updateParticlesAndFx(state, dt);
  }

  function updateCamera(state, dt) {
    const p = state.plane;
    const cam = state.cam;
    if (cam.shake > 0) {
      cam.shake = Math.max(0, cam.shake - dt * 1.8);
      cam.shakeX = (Math.sin(state.time * 67) + Math.cos(state.time * 43)) * cam.shake * 7.5;
      cam.shakeY = (Math.cos(state.time * 59) - Math.sin(state.time * 37)) * cam.shake * 6.5;
    } else {
      cam.shakeX = 0;
      cam.shakeY = 0;
    }

    if (state.cameraMode === 'cockpit') {
      const sinH = Math.sin(p.heading);
      const cosH = Math.cos(p.heading);
      cam.x = p.x + sinH * 1.2;
      cam.y = p.y + 1.25;
      cam.z = p.z + cosH * 1.2;
      cam.yaw = p.heading;
      cam.pitch = p.pitch;
      cam.roll = p.roll;
    } else {
      // Chase camera: slightly behind & above with smooth spring lag
      const dist = 29 + clamp((p.speed - 35) * 0.12, 0, 5);
      const elev = 6.9 - p.pitch * 4.0;
      const targetYaw = p.heading;
      const targetPitch = clamp(p.pitch * 0.62 - 0.085, -0.45, 0.35);
      const targetRoll = p.roll * 0.28;

      const follow = Math.min(1, dt * 7.5);
      cam.yaw = wrapAngle(cam.yaw + angleDiff(targetYaw, cam.yaw) * follow);
      cam.pitch += (targetPitch - cam.pitch) * follow;
      cam.roll += (targetRoll - cam.roll) * follow;

      cam.x = p.x - Math.sin(cam.yaw) * dist;
      cam.y = p.y + elev;
      cam.z = p.z - Math.cos(cam.yaw) * dist;
    }
  }

  function updateParticlesAndFx(state, dt) {
    // Contrails age
    for (let i = state.contrails.length - 1; i >= 0; i--) {
      state.contrails[i].age += dt;
      if (state.contrails[i].age > 1.75) {
        state.contrails.splice(i, 1);
      }
    }

    // 3D particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      if (pt.kind === 'spark') {
        pt.vy -= 9.5 * dt;
        pt.vx *= Math.pow(0.42, dt);
        pt.vz *= Math.pow(0.42, dt);
      } else {
        pt.vy += 1.2 * dt;
        pt.size += 5.5 * dt;
      }
    }

    // Screen floaters
    for (let i = state.floaters.length - 1; i >= 0; i--) {
      const f = state.floaters[i];
      f.life -= dt;
      f.y -= dt * 0.045;
      if (f.life <= 0) {
        state.floaters.splice(i, 1);
      }
    }

    // Cloud wisps rushing past in flight
    const p = state.plane;
    if (state.mode === 'playing' && !p.onGround && p.speed > 26) {
      const wantWisps = state.route.id === 'fog' ? 10 : 6;
      while (state.wisps.length < wantWisps) {
        const ang = (Math.random() - 0.5) * 1.1;
        const ahead = 55 + Math.random() * 140;
        state.wisps.push({
          x: p.x + Math.sin(p.heading + ang) * ahead + (Math.random() - 0.5) * 40,
          y: p.y + (Math.random() - 0.5) * 38,
          z: p.z + Math.cos(p.heading + ang) * ahead + (Math.random() - 0.5) * 40,
          rx: 14 + Math.random() * 24,
          ry: 3.5 + Math.random() * 6,
          alpha: 0.14 + Math.random() * 0.16
        });
      }
      for (let i = state.wisps.length - 1; i >= 0; i--) {
        const w = state.wisps[i];
        const dx = w.x - p.x;
        const dz = w.z - p.z;
        const fwd = dx * Math.sin(p.heading) + dz * Math.cos(p.heading);
        if (fwd < -20 || Math.hypot(dx, dz) > 260) {
          state.wisps.splice(i, 1);
        }
      }
    }
  }

  function getActiveTarget(state, world) {
    if (!state.allRingsDone && state.activeRingIndex < state.rings.length) {
      const r = state.rings[state.activeRingIndex];
      return {
        kind: r.fuel ? 'fuel' : 'ring',
        x: r.x,
        y: r.y,
        z: r.z,
        label: 'RING ' + r.number + '/' + state.rings.length + ' · ' + r.label
      };
    }
    const rw = world.runway;
    return {
      kind: 'runway',
      x: rw.x,
      y: rw.elevation + 6,
      z: rw.zStart + 50,
      label: 'TERNHOLM RUNWAY'
    };
  }

  FL.DEG = DEG;
  FL.RAD = RAD;
  FL.MPS_TO_KT = MPS_TO_KT;
  FL.M_TO_FT = M_TO_FT;
  FL.clamp = clamp;
  FL.wrapAngle = wrapAngle;
  FL.angleDiff = angleDiff;
  FL.createMissionState = createMissionState;
  FL.stepFlight = stepFlight;
  FL.updateCamera = updateCamera;
  FL.spawnRingBurst = spawnRingBurst;
  FL.spawnDustPuffs = spawnDustPuffs;
  FL.addFloater = addFloater;
  FL.computeWingtips = computeWingtips;
  FL.getActiveTarget = getActiveTarget;
  FL.finalizeMissionComplete = finalizeMissionComplete;
})();
