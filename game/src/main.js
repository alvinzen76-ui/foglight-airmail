(function () {
  'use strict';

  const FL = (globalThis.Foglight = globalThis.Foglight || {});
  const STORAGE_KEY = 'foglight_airmail_best_v1';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  // UI elements
  const titleOverlay = document.getElementById('title-overlay');
  const pauseOverlay = document.getElementById('pause-overlay');
  const resultsOverlay = document.getElementById('results-overlay');
  const failOverlay = document.getElementById('fail-overlay');
  const flightToolbar = document.getElementById('flight-toolbar');
  const routeListEl = document.getElementById('route-list');

  const btnLaunch = document.getElementById('btn-launch');
  const btnInvert = document.getElementById('btn-invert');
  const btnMuteTitle = document.getElementById('btn-mute-title');
  const btnResume = document.getElementById('btn-resume');
  const btnPauseCam = document.getElementById('btn-pause-cam');
  const btnPauseRestart = document.getElementById('btn-pause-restart');
  const btnPauseMenu = document.getElementById('btn-pause-menu');
  const btnPlayAgain = document.getElementById('btn-play-again');
  const btnChangeRoute = document.getElementById('btn-change-route');
  const btnRetry = document.getElementById('btn-retry');
  const btnFailMenu = document.getElementById('btn-fail-menu');

  const tbCam = document.getElementById('tb-cam');
  const tbGear = document.getElementById('tb-gear');
  const tbFlaps = document.getElementById('tb-flaps');
  const tbMute = document.getElementById('tb-mute');
  const tbPause = document.getElementById('tb-pause');

  // Parse query params for deterministic screenshot scenes (?shot=cover&seed=7)
  const params = new URLSearchParams(window.location.search);
  const shotName = params.get('shot');
  const worldSeed = parseInt(params.get('seed'), 10) || 7;

  const world = FL.buildWorld(worldSeed);
  const audio = FL.createAudioEngine();

  let selectedRouteId = 'morning';
  let invertPitch = false;
  let state = FL.createMissionState(world, selectedRouteId, { mode: 'title', invertPitch });
  let isStaticShot = false;
  let loopRunning = false;
  let viewW = 1280;
  let viewH = 720;

  // Input state
  const keys = Object.create(null);
  const mouse = {
    dragging: false,
    startX: 0,
    startY: 0,
    pitch: 0,
    roll: 0,
    wheelAccum: 0
  };

  function loadBestScores() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_err) {
      return {};
    }
  }

  function saveBestScore(routeId, score, grade) {
    try {
      const best = loadBestScores();
      const prev = best[routeId];
      if (!prev || score > prev.score) {
        best[routeId] = { score, grade };
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(best));
      }
    } catch (_err) {
      // Ignore storage errors in sandboxed contexts
    }
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewW = window.innerWidth || 1280;
    viewH = window.innerHeight || 720;
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function setOverlayVisible(el, visible) {
    if (visible) {
      el.classList.remove('hidden');
      el.classList.add('visible');
    } else {
      el.classList.remove('visible');
      el.classList.add('hidden');
    }
  }

  function renderRouteCards() {
    const best = loadBestScores();
    routeListEl.innerHTML = '';
    for (let i = 0; i < world.routes.length; i++) {
      const r = world.routes[i];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'route-card' + (r.id === selectedRouteId ? ' selected' : '');
      const rec = best[r.id];
      const bestHtml = rec
        ? '<div class="route-best">Best: ' + rec.score.toLocaleString('en-US') + ' pts (Grade ' + rec.grade + ')</div>'
        : '<div class="route-best" style="opacity:0.65;">No completed flight yet</div>';
      card.innerHTML =
        '<div class="route-top"><span class="route-name">' + r.name + '</span>' +
        '<span class="route-diff diff-' + r.difficulty + '">' + r.difficulty + '</span></div>' +
        '<div class="route-meta">' + r.badge + '</div>' +
        '<div class="route-desc">' + r.description + '</div>' +
        bestHtml;
      card.addEventListener('click', () => {
        audio.playClick();
        selectedRouteId = r.id;
        state.route = r;
        state.routeId = r.id;
        renderRouteCards();
      });
      routeListEl.appendChild(card);
    }
  }

  function populateResultsOverlay() {
    const verdictLabels = {
      SMOOTH: 'SMOOTH TOUCHDOWN',
      FIRM: 'FIRM TOUCHDOWN',
      HARD: 'HARD TOUCHDOWN',
      BELLY: 'BELLY LANDING (GEAR UP)'
    };
    document.getElementById('res-route').textContent =
      state.route.name + ' · ' + FL.formatTime(state.missionTime);
    document.getElementById('res-grade').textContent = state.grade;
    document.getElementById('res-verdict').textContent =
      verdictLabels[state.landingVerdict] || 'SAFE ARRIVAL';
    document.getElementById('res-rings').textContent =
      state.ringsCleared + ' / ' + state.rings.length + ' · +' + state.ringScore.toLocaleString('en-US');
    document.getElementById('res-perfect').textContent =
      state.perfectCount + 'x · +' + state.perfectScore.toLocaleString('en-US');
    document.getElementById('res-landing').textContent =
      '+' + state.landingBonus.toLocaleString('en-US');
    document.getElementById('res-time').textContent =
      '+' + state.timeBonus.toLocaleString('en-US');
    document.getElementById('res-fuel').textContent =
      Math.round(state.plane.fuel) + '% · +' + state.fuelBonus.toLocaleString('en-US');
    document.getElementById('res-hull').textContent =
      Math.round(state.plane.hull) + '% · +' + state.hullBonus.toLocaleString('en-US');
    document.getElementById('res-total').textContent =
      state.score.toLocaleString('en-US');
  }

  function populateFailOverlay() {
    document.getElementById('fail-reason').textContent =
      state.failReason || 'Mission ended before returning safely to Ternholm.';
    document.getElementById('fail-rings').textContent =
      state.ringsCleared + ' / ' + state.rings.length;
    document.getElementById('fail-score').textContent =
      state.score.toLocaleString('en-US');
  }

  function syncOverlays() {
    setOverlayVisible(titleOverlay, state.mode === 'title');
    setOverlayVisible(pauseOverlay, state.mode === 'paused');
    setOverlayVisible(resultsOverlay, state.mode === 'complete');
    setOverlayVisible(failOverlay, state.mode === 'failed');

    if (state.mode === 'playing' && !isStaticShot) {
      flightToolbar.classList.remove('hidden');
    } else {
      flightToolbar.classList.add('hidden');
    }

    if (state.mode === 'complete') {
      populateResultsOverlay();
    } else if (state.mode === 'failed') {
      populateFailOverlay();
    }

    tbMute.textContent = audio.isMuted() ? 'Unmute (M)' : 'Mute (M)';
    btnMuteTitle.textContent = audio.isMuted() ? 'Sound: Muted' : 'Sound: On';
    btnInvert.textContent = invertPitch ? 'Pitch: Inverted' : 'Pitch: Standard';
  }

  function ensureLoop() {
    if (loopRunning) return;
    loopRunning = true;
    prevTime = performance.now();
    window.requestAnimationFrame(tick);
  }

  function startRoute(routeId) {
    isStaticShot = false;
    selectedRouteId = routeId || selectedRouteId;
    state = FL.createMissionState(world, selectedRouteId, {
      mode: 'playing',
      invertPitch
    });
    lastMode = state.mode;
    FL.updateCamera(state, 1);
    syncOverlays();
    ensureLoop();
  }

  function goToTitle() {
    isStaticShot = false;
    state = FL.createMissionState(world, selectedRouteId, {
      mode: 'title',
      invertPitch
    });
    lastMode = state.mode;
    renderRouteCards();
    syncOverlays();
    ensureLoop();
  }

  function toggleCamera() {
    if (state.mode !== 'playing' && state.mode !== 'paused') return;
    state.cameraMode = state.cameraMode === 'chase' ? 'cockpit' : 'chase';
    FL.updateCamera(state, 1);
    audio.playClick();
  }

  function toggleGear() {
    if (state.mode !== 'playing') return;
    if (state.plane.onGround) return;
    state.plane.gearDown = !state.plane.gearDown;
    FL.addFloater(
      state,
      state.plane.gearDown ? 'GEAR DOWN' : 'GEAR UP',
      state.plane.gearDown ? 'READY FOR APPROACH' : 'REDUCED DRAG',
      state.plane.gearDown ? '#7ef2b8' : '#ffd977',
      0.5,
      0.26
    );
    audio.playClick();
  }

  function cycleFlaps() {
    if (state.mode !== 'playing') return;
    state.plane.flaps = (state.plane.flaps + 1) % 3;
    FL.addFloater(
      state,
      'FLAPS ' + state.plane.flaps,
      state.plane.flaps === 0 ? 'CLEAN CRUISE' : state.plane.flaps === 1 ? 'TAKEOFF / MANEUVER' : 'FULL LANDING LIFT',
      '#ffd977',
      0.5,
      0.26
    );
    audio.playClick();
  }

  function togglePause() {
    if (state.mode === 'playing') {
      state.mode = 'paused';
      syncOverlays();
      audio.playClick();
    } else if (state.mode === 'paused') {
      state.mode = 'playing';
      syncOverlays();
      audio.playClick();
    }
  }

  // =========================================================================
  // DETERMINISTIC SCREENSHOT SCENE COMPOSER (?shot=cover|cockpit|ring|landing)
  // =========================================================================
  function buildTrailBehind(plane, steps, stepDist, turnCurve) {
    const out = [];
    for (let i = steps; i >= 1; i--) {
      const t = i / steps;
      const dist = i * stepDist;
      const hdg = plane.heading - turnCurve * t;
      const ghost = {
        x: plane.x - Math.sin(hdg) * dist,
        y: plane.y - Math.sin(plane.pitch) * dist - t * 1.8,
        z: plane.z - Math.cos(hdg) * dist,
        heading: hdg,
        roll: plane.roll * (1 - t * 0.25)
      };
      const wt = FL.computeWingtips(ghost);
      out.push({
        lx: wt.lx, ly: wt.ly, lz: wt.lz,
        rx: wt.rx, ry: wt.ry, rz: wt.rz,
        age: t * 1.45,
        alpha: 0.78
      });
    }
    const wtNow = FL.computeWingtips(plane);
    out.push({
      lx: wtNow.lx, ly: wtNow.ly, lz: wtNow.lz,
      rx: wtNow.rx, ry: wtNow.ry, rz: wtNow.rz,
      age: 0.02,
      alpha: 0.85
    });
    return out;
  }

  function setupShotScene(name, seed) {
    const rng = FL.createRng(seed * 97 + 13);
    isStaticShot = true;

    if (name === 'cover') {
      state = FL.createMissionState(world, 'morning', { mode: 'playing', cameraMode: 'chase' });
      const p = state.plane;
      p.x = -95;
      p.y = 126;
      p.z = -102;
      p.heading = 14.5 * FL.DEG;
      p.pitch = 0.035;
      p.roll = 0.27;
      p.speed = 48.5;
      p.vy = 1.6;
      p.throttle = 0.76;
      p.gearDown = false;
      p.flaps = 0;
      p.onGround = false;
      p.fuel = 84;
      p.hull = 100;
      p.agl = 126;
      p.propAngle = 0.7;
      p.aileron = 0.4;

      state.rings[0].cleared = true;
      state.ringsCleared = 1;
      state.activeRingIndex = 1; // Ring #2 dead ahead at (-42, 118, 98)
      state.score = 650;
      state.ringScore = 500;
      state.perfectScore = 150;
      state.missionTime = 34.4;
      state.time = 1.15;
      state.bannerTimer = 0;

      // Exact flattering chase camera framing hero aircraft slightly larger & lower-centre with Ring #2, Osprey Lighthouse, Alderbrook village & golden sun
      state.cam.yaw = p.heading;
      state.cam.pitch = -0.07;
      state.cam.roll = 0.08;
      state.cam.x = p.x - Math.sin(p.heading) * 23.5;
      state.cam.y = p.y + 6.6;
      state.cam.z = p.z - Math.cos(p.heading) * 23.5;

      state.contrails = buildTrailBehind(p, 26, 3.8, 0.22);
      state.wisps = [
        { x: -135, y: 142, z: -20, rx: 22, ry: 5, alpha: 0.18 },
        { x: -35, y: 108, z: 18, rx: 24, ry: 5.5, alpha: 0.16 }
      ];
    } else if (name === 'cockpit') {
      state = FL.createMissionState(world, 'morning', { mode: 'playing', cameraMode: 'cockpit' });
      const p = state.plane;
      const rw = world.runway;
      p.x = rw.x;
      p.y = 58;
      p.z = rw.zStart - 355;
      p.heading = 0;
      p.pitch = -0.06;
      p.roll = 0.012;
      p.speed = 35.0; // 68 KT ideal final approach speed
      p.vy = -2.1; // -413 fpm stabilized descent
      p.throttle = 0.36;
      p.gearDown = true;
      p.flaps = 2;
      p.onGround = false;
      p.fuel = 64;
      p.hull = 96;
      p.agl = 58;
      p.propAngle = 1.2;

      for (let i = 0; i < state.rings.length; i++) state.rings[i].cleared = true;
      state.ringsCleared = state.rings.length;
      state.activeRingIndex = state.rings.length;
      state.allRingsDone = true;
      state.onFinalApproach = true;
      state.score = 3450;
      state.missionTime = 98.4;
      state.time = 2.05;
      state.bannerTimer = 0;

      FL.updateCamera(state, 1);
    } else if (name === 'ring') {
      state = FL.createMissionState(world, 'morning', { mode: 'playing', cameraMode: 'chase' });
      const r3 = state.rings[2]; // Ring #3 at mouth of Alderbrook River Valley!
      const p = state.plane;
      const yawRad = 22 * FL.DEG;
      p.heading = yawRad;
      p.x = r3.x + Math.sin(yawRad) * 9;
      p.y = r3.y + 1.5;
      p.z = r3.z + Math.cos(yawRad) * 9;
      p.pitch = 0.035;
      p.roll = -0.20;
      p.speed = 53.5; // 104 KT
      p.vy = 1.9;
      p.throttle = 0.84;
      p.gearDown = false;
      p.flaps = 0;
      p.onGround = false;
      p.fuel = 72;
      p.hull = 100;
      p.agl = Math.max(22, p.y - world.heightAt(p.x, p.z));
      p.propAngle = 0.4;
      p.aileron = -0.35;

      state.rings[0].cleared = true;
      state.rings[1].cleared = true;
      state.rings[2].cleared = true;
      const ghostRing = {
        x: p.x + Math.sin(yawRad) * 6,
        y: p.y - 1.1,
        z: p.z + Math.cos(yawRad) * 6,
        r: 8.2,
        yaw: yawRad + 0.14,
        number: r3.number,
        fuel: false,
        ghost: true
      };
      state.shotRingGhost = ghostRing;
      state.ringsCleared = 3;
      state.activeRingIndex = 3; // Ring #4 pulsing in the distance up the valley!
      state.score = 2150;
      state.ringScore = 1500;
      state.perfectScore = 650;
      state.missionTime = 58.2;
      state.time = 1.6;
      state.bannerTimer = 0;

      state.cam.yaw = p.heading;
      state.cam.pitch = -0.115;
      state.cam.roll = -0.06;
      state.cam.x = p.x - Math.sin(p.heading) * 30;
      state.cam.y = p.y + 7.5;
      state.cam.z = p.z - Math.cos(p.heading) * 30;

      state.contrails = buildTrailBehind(p, 28, 3.9, -0.24);
      FL.spawnRingBurst(state, ghostRing.x, ghostRing.y, ghostRing.z, 30, false, rng, {
        yaw: ghostRing.yaw,
        radius: ghostRing.r,
        axialSpread: 2.4
      });
      FL.addFloater(state, '+500', 'RING 3/6 · ALDERBROOK RIVER', '#ffdf6b', 0.5, 0.255);
    } else if (name === 'landing') {
      state = FL.createMissionState(world, 'morning', { mode: 'complete', cameraMode: 'chase' });
      const rw = world.runway;
      const p = state.plane;
      p.x = rw.x;
      p.y = rw.elevation + 1.8;
      p.z = -826;
      p.heading = 0;
      p.pitch = 0.03;
      p.roll = 0;
      p.speed = 4.2;
      p.vy = 0;
      p.throttle = 0.06;
      p.gearDown = true;
      p.flaps = 2;
      p.onGround = true;
      p.fuel = 68;
      p.hull = 98;
      p.agl = 0;
      p.propAngle = 0.9;

      for (let i = 0; i < state.rings.length; i++) state.rings[i].cleared = true;
      state.ringsCleared = state.rings.length;
      state.activeRingIndex = state.rings.length;
      state.perfectCount = 3;
      state.ringScore = 3000;
      state.perfectScore = 450;
      state.landingVerdict = 'SMOOTH';
      state.landingBonus = 1000;
      state.allRingsDone = true;
      state.touchdownRecorded = true;
      state.missionTime = 102.4;
      state.time = 2.4;
      FL.finalizeMissionComplete(state);

      // Chase camera behind and slightly above the rolling aircraft on the runway (left/centre) with hangar, windsock, runway markings & lights visible
      state.cam.x = rw.x + 6.2;
      state.cam.y = rw.elevation + 7.6;
      state.cam.z = p.z - 26;
      state.cam.yaw = 0.07;
      state.cam.pitch = -0.085;
      state.cam.roll = 0;

      // Small subtle wheel dust puffs directly behind the left and right main gear
      FL.spawnDustPuffs(state, p.x - 1.35, rw.elevation + 0.2, p.z - 2.6, 5, rng, {
        spread: 1.4, sizeMin: 0.55, sizeMax: 1.05, alpha: 0.30
      });
      FL.spawnDustPuffs(state, p.x + 1.35, rw.elevation + 0.2, p.z - 3.2, 5, rng, {
        spread: 1.4, sizeMin: 0.55, sizeMax: 1.05, alpha: 0.30
      });
    }

    syncOverlays();
  }

  // =========================================================================
  // INPUT HANDLERS (KEYBOARD + MOUSE DRAG + MOUSE WHEEL + UI BUTTONS)
  // =========================================================================
  window.addEventListener('keydown', (e) => {
    audio.ensureStarted();
    const code = e.code;
    keys[code] = true;

    if (
      code === 'ArrowUp' || code === 'ArrowDown' ||
      code === 'ArrowLeft' || code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (e.repeat) return;

    if (code === 'KeyC') toggleCamera();
    else if (code === 'KeyG') toggleGear();
    else if (code === 'KeyF') cycleFlaps();
    else if (code === 'KeyP' || code === 'Escape') togglePause();
    else if (code === 'KeyR' && (state.mode === 'playing' || state.mode === 'paused' || state.mode === 'failed')) {
      audio.playClick();
      startRoute(selectedRouteId);
    } else if (code === 'KeyM') {
      audio.toggleMute();
      syncOverlays();
    } else if (code === 'KeyI') {
      invertPitch = !invertPitch;
      state.invertPitch = invertPitch;
      syncOverlays();
    } else if (code === 'Enter' && state.mode === 'title') {
      audio.playClick();
      startRoute(selectedRouteId);
    }
  });

  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });

  window.addEventListener('blur', () => {
    for (const k in keys) keys[k] = false;
    mouse.dragging = false;
    mouse.pitch = 0;
    mouse.roll = 0;
  });

  canvas.addEventListener('pointerdown', (e) => {
    audio.ensureStarted();
    if (state.mode !== 'playing') return;
    mouse.dragging = true;
    mouse.startX = e.clientX;
    mouse.startY = e.clientY;
    mouse.pitch = 0;
    mouse.roll = 0;
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!mouse.dragging || state.mode !== 'playing') return;
    const dx = e.clientX - mouse.startX;
    const dy = e.clientY - mouse.startY;
    mouse.roll = FL.clamp(dx / 110, -1, 1);
    mouse.pitch = FL.clamp(dy / 110, -1, 1);
  });

  function endDrag() {
    mouse.dragging = false;
    mouse.pitch = 0;
    mouse.roll = 0;
  }

  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener('wheel', (e) => {
    if (state.mode !== 'playing') return;
    e.preventDefault();
    audio.ensureStarted();
    mouse.wheelAccum += e.deltaY < 0 ? 0.08 : -0.08;
  }, { passive: false });

  // Button listeners
  btnLaunch.addEventListener('click', () => {
    audio.ensureStarted();
    audio.playClick();
    startRoute(selectedRouteId);
  });

  btnInvert.addEventListener('click', () => {
    audio.ensureStarted();
    audio.playClick();
    invertPitch = !invertPitch;
    state.invertPitch = invertPitch;
    syncOverlays();
  });

  btnMuteTitle.addEventListener('click', () => {
    audio.ensureStarted();
    audio.toggleMute();
    syncOverlays();
  });

  btnResume.addEventListener('click', togglePause);
  btnPauseCam.addEventListener('click', toggleCamera);
  btnPauseRestart.addEventListener('click', () => {
    audio.playClick();
    startRoute(selectedRouteId);
  });
  btnPauseMenu.addEventListener('click', () => {
    audio.playClick();
    goToTitle();
  });

  btnPlayAgain.addEventListener('click', () => {
    audio.ensureStarted();
    audio.playClick();
    startRoute(selectedRouteId);
  });
  btnChangeRoute.addEventListener('click', () => {
    audio.ensureStarted();
    audio.playClick();
    goToTitle();
  });

  btnRetry.addEventListener('click', () => {
    audio.ensureStarted();
    audio.playClick();
    startRoute(selectedRouteId);
  });
  btnFailMenu.addEventListener('click', () => {
    audio.ensureStarted();
    audio.playClick();
    goToTitle();
  });

  tbCam.addEventListener('click', toggleCamera);
  tbGear.addEventListener('click', toggleGear);
  tbFlaps.addEventListener('click', cycleFlaps);
  tbMute.addEventListener('click', () => {
    audio.ensureStarted();
    audio.toggleMute();
    syncOverlays();
  });
  tbPause.addEventListener('click', togglePause);

  function readInput() {
    let pitch = 0;
    let roll = 0;
    let throttleDelta = 0;

    // Standard aircraft yoke: S / ArrowDown pulls nose UP (+1), W / ArrowUp pushes nose DOWN (-1)
    if (keys.KeyS || keys.ArrowDown) pitch += 1;
    if (keys.KeyW || keys.ArrowUp) pitch -= 1;
    if (keys.KeyD || keys.ArrowRight) roll += 1;
    if (keys.KeyA || keys.ArrowLeft) roll -= 1;

    if (keys.ShiftLeft || keys.ShiftRight || keys.Equal || keys.NumpadAdd) throttleDelta += 1;
    if (keys.ControlLeft || keys.ControlRight || keys.Minus || keys.NumpadSubtract) throttleDelta -= 1;

    if (mouse.dragging) {
      pitch = FL.clamp(pitch + mouse.pitch, -1, 1);
      roll = FL.clamp(roll + mouse.roll, -1, 1);
    }

    if (Math.abs(mouse.wheelAccum) > 0.001) {
      state.plane.throttle = FL.clamp(state.plane.throttle + mouse.wheelAccum, 0, 1);
      mouse.wheelAccum = 0;
    }

    return { pitch, roll, throttleDelta };
  }

  function renderFrame() {
    const proj = FL.renderWorld(ctx, state, world, viewW, viewH);

    if (state.cameraMode === 'cockpit' && state.mode !== 'title') {
      FL.drawCockpitOverlay(ctx, state, world, viewW, viewH);
    }

    FL.renderHud(ctx, proj, state, world, viewW, viewH);

    // Subtle visual virtual-yoke reticle while dragging with mouse
    if (mouse.dragging && state.mode === 'playing') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 224, 148, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(mouse.startX, mouse.startY, 26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 214, 112, 0.85)';
      ctx.beginPath();
      ctx.arc(mouse.startX + mouse.roll * 26, mouse.startY + mouse.pitch * 26, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Main animation loop
  let prevTime = performance.now();
  let lastMode = state.mode;

  function tick(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
    prevTime = now;

    if (!isStaticShot) {
      const inp = readInput();
      FL.stepFlight(state, world, inp, dt);
      audio.updateContinuous(state);

      if (state.mode !== lastMode) {
        lastMode = state.mode;
        if (state.mode === 'complete') {
          saveBestScore(state.routeId, state.score, state.grade);
          renderRouteCards();
        }
        syncOverlays();
      }
    }

    renderFrame();
    if (!isStaticShot) {
      window.requestAnimationFrame(tick);
    } else {
      loopRunning = false;
    }
  }

  // Initialize
  window.addEventListener('resize', () => {
    resizeCanvas();
    if (isStaticShot) renderFrame();
  });

  resizeCanvas();
  renderRouteCards();

  if (shotName && ['cover', 'cockpit', 'ring', 'landing'].includes(shotName)) {
    setupShotScene(shotName, worldSeed);
    renderFrame();
  } else {
    syncOverlays();
    ensureLoop();
  }
})();
