(function () {
  'use strict';

  const FL = (globalThis.Foglight = globalThis.Foglight || {});

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }

  function pad3(n) {
    const v = ((Math.round(n) % 360) + 360) % 360;
    return (v < 10 ? '00' : v < 100 ? '0' : '') + v;
  }

  function panelBg(ctx, x, y, w, h, radius, accent) {
    ctx.fillStyle = 'rgba(15, 19, 30, 0.72)';
    ctx.strokeStyle = accent || 'rgba(246, 198, 120, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius || 10);
    ctx.fill();
    ctx.stroke();
  }

  function drawCompassRibbon(ctx, state, world, w) {
    const p = state.plane;
    const hdgDeg = ((p.heading * FL.RAD) % 360 + 360) % 360;
    const rw = 376;
    const rh = 38;
    const rx = w * 0.5 - rw * 0.5;
    const ry = 14;

    panelBg(ctx, rx, ry, rw, rh, 10, 'rgba(252, 206, 126, 0.48)');

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(rx + 4, ry + 2, rw - 8, rh - 4, 8);
    ctx.clip();

    const pxPerDeg = 3.2;
    const centerX = w * 0.5;
    const cardinals = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const startDeg = Math.floor((hdgDeg - 65) / 5) * 5;
    const endDeg = Math.ceil((hdgDeg + 65) / 5) * 5;
    for (let d = startDeg; d <= endDeg; d += 5) {
      const norm = ((d % 360) + 360) % 360;
      const sx = centerX + (d - hdgDeg) * pxPerDeg;
      const isMajor = norm % 15 === 0;
      const isCard = cardinals[norm] != null;

      ctx.strokeStyle = isCard ? '#ffd977' : isMajor ? 'rgba(255, 240, 210, 0.8)' : 'rgba(255, 240, 210, 0.35)';
      ctx.lineWidth = isCard ? 2 : 1.2;
      ctx.beginPath();
      ctx.moveTo(sx, ry + rh - 2);
      ctx.lineTo(sx, ry + rh - (isCard ? 12 : isMajor ? 9 : 6));
      ctx.stroke();

      if (isCard) {
        ctx.fillStyle = norm === 0 ? '#ff7d61' : '#ffe399';
        ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(cardinals[norm], sx, ry + 13);
      } else if (norm % 30 === 0) {
        ctx.fillStyle = 'rgba(244, 232, 210, 0.82)';
        ctx.font = '700 11px ui-monospace, monospace';
        ctx.fillText(pad3(norm), sx, ry + 13);
      }
    }

    // Active target bearing caret (gold for ring, mint for fuel/runway)
    const target = FL.getActiveTarget(state, world);
    const tBear = Math.atan2(target.x - p.x, target.z - p.z);
    const diffDeg = FL.angleDiff(tBear, p.heading) * FL.RAD;
    const tx = clamp(centerX + diffDeg * pxPerDeg, rx + 12, rx + rw - 12);
    ctx.fillStyle = target.kind === 'ring' ? '#ffd34e' : '#7ef7c0';
    ctx.beginPath();
    ctx.moveTo(tx, ry + rh - 3);
    ctx.lineTo(tx - 6, ry + rh - 12);
    ctx.lineTo(tx + 6, ry + rh - 12);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    // Center lubber pointer & big bold HDG readout pill directly below ribbon
    ctx.fillStyle = '#ff8b47';
    ctx.beginPath();
    ctx.moveTo(centerX, ry + rh + 2);
    ctx.lineTo(centerX - 6, ry + rh - 6);
    ctx.lineTo(centerX + 6, ry + rh - 6);
    ctx.closePath();
    ctx.fill();

    const pillW = 128;
    const pillH = 30;
    const px = centerX - pillW * 0.5;
    const py = ry + rh + 5;
    panelBg(ctx, px, py, pillW, pillH, 8, 'rgba(255, 210, 120, 0.55)');

    ctx.fillStyle = '#f2be72';
    ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('HDG', px + 12, py + pillH * 0.5 + 0.5);

    ctx.fillStyle = '#fff8ea';
    ctx.font = '800 20px ui-monospace, "SFMono-Regular", Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(pad3(hdgDeg) + '°', px + pillW - 11, py + pillH * 0.5 + 1);
  }

  function drawPrimaryReadouts(ctx, state, w, h) {
    const p = state.plane;
    const isCockpit = state.cameraMode === 'cockpit';
    const speedKt = Math.round(p.speed * FL.MPS_TO_KT);
    const altFt = Math.max(0, Math.round(p.y * FL.M_TO_FT));
    const aglFt = Math.max(0, Math.round(p.agl * FL.M_TO_FT));
    const vsiFpm = Math.round(p.vy * 196.85);
    const thrPct = Math.round(p.throttle * 100);

    const cardW = 152;
    const cardH = 104;
    const cardY = isCockpit ? Math.max(196, h * 0.275) : h * 0.34;

    // --- LEFT: SPD + THROTTLE ---
    const lx = 20;
    panelBg(ctx, lx, cardY, cardW, cardH, 12, p.stalling ? '#ff5f4d' : 'rgba(250, 206, 128, 0.48)');

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#f2be72';
    ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('SPD', lx + 14, cardY + 10);

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(240, 224, 198, 0.72)';
    ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('KT', lx + cardW - 14, cardY + 11);

    ctx.textAlign = 'left';
    ctx.fillStyle = p.stalling ? '#ff7c6e' : '#fff9ee';
    ctx.font = '800 40px ui-monospace, "SFMono-Regular", Menlo, monospace';
    ctx.fillText(String(speedKt), lx + 14, cardY + 26);

    // Throttle gauge bar inside SPD card
    const barX = lx + 14;
    const barY = cardY + 78;
    const barW = cardW - 28;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, 8, 4);
    ctx.fill();

    const thrFill = clamp(p.throttle, 0, 1) * barW;
    ctx.fillStyle = p.throttle > 0.85 ? '#ffae4c' : '#7ae8ad';
    ctx.beginPath();
    ctx.roundRect(barX, barY, thrFill, 8, 4);
    ctx.fill();

    ctx.fillStyle = 'rgba(244, 232, 210, 0.85)';
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('THR ' + thrPct + '%', barX, cardY + 89 - 1);

    // --- RIGHT: ALT + AGL / VSI ---
    const rx = w - cardW - 20;
    panelBg(ctx, rx, cardY, cardW, cardH, 12, 'rgba(250, 206, 128, 0.48)');

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f2be72';
    ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('ALT', rx + 14, cardY + 10);

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(240, 224, 198, 0.72)';
    ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('FT', rx + cardW - 14, cardY + 11);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff9ee';
    ctx.font = '800 40px ui-monospace, "SFMono-Regular", Menlo, monospace';
    ctx.fillText(String(altFt), rx + 14, cardY + 26);

    ctx.fillStyle = aglFt < 120 && !p.onGround ? '#ffba66' : 'rgba(244, 232, 210, 0.82)';
    ctx.font = '700 11.5px ui-monospace, monospace';
    const vsSign = vsiFpm >= 0 ? '+' : '';
    ctx.fillText('AGL ' + aglFt + ' · ' + vsSign + vsiFpm, rx + 14, cardY + 78);
  }

  function drawMissionStatusAndBars(ctx, state, w, h) {
    const p = state.plane;
    const isCockpit = state.cameraMode === 'cockpit';

    // Top-left Mission Status Card (Route, Rings x/total, Score, Timer)
    const mx = 20;
    const my = 14;
    const mw = 252;
    const mh = 86;
    panelBg(ctx, mx, my, mw, mh, 12, 'rgba(250, 206, 128, 0.45)');

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#f5c776';
    ctx.font = '800 11.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(state.route.name.toUpperCase() + ' · ' + state.route.windKt + ' KT WIND', mx + 14, my + 10);

    // Rings counter
    ctx.fillStyle = '#fff6df';
    ctx.font = '800 22px ui-monospace, monospace';
    ctx.fillText(state.ringsCleared + '/' + state.rings.length, mx + 14, my + 29);
    ctx.fillStyle = 'rgba(242, 224, 192, 0.72)';
    ctx.font = '700 10.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('RINGS', mx + 14, my + 56);

    // Score counter
    ctx.fillStyle = '#ffdc70';
    ctx.font = '800 22px ui-monospace, monospace';
    ctx.fillText(state.score.toLocaleString('en-US'), mx + 86, my + 29);
    ctx.fillStyle = 'rgba(242, 224, 192, 0.72)';
    ctx.font = '700 10.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('SCORE', mx + 86, my + 56);

    // Timer
    ctx.textAlign = 'right';
    ctx.fillStyle = '#e7eff8';
    ctx.font = '800 18px ui-monospace, monospace';
    ctx.fillText(formatTime(state.missionTime), mx + mw - 14, my + 32);
    ctx.fillStyle = 'rgba(242, 224, 192, 0.72)';
    ctx.font = '700 10.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('TIME', mx + mw - 14, my + 56);

    // Fuel + Hull + Gear/Flaps card
    // Placed bottom-left in Chase view; upper-left below mission card in Cockpit view!
    const bx = 20;
    const bw = 228;
    const bh = isCockpit ? 76 : 112;
    const by = isCockpit ? 108 : h - bh - 18;
    panelBg(ctx, bx, by, bw, bh, 12, 'rgba(250, 206, 128, 0.42)');

    const drawBar = (label, val, yOff, col) => {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#f2d9b1';
      ctx.font = '800 11.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(label, bx + 14, by + yOff);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#fff8ea';
      ctx.font = '800 12px ui-monospace, monospace';
      ctx.fillText(Math.round(val) + '%', bx + bw - 14, by + yOff);

      const barY = by + yOff + 16;
      const barW = bw - 28;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.beginPath();
      ctx.roundRect(bx + 14, barY, barW, 9, 4.5);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.roundRect(bx + 14, barY, clamp(val / 100, 0, 1) * barW, 9, 4.5);
      ctx.fill();
    };

    const fuelCol = p.fuel < 22 ? '#ff5f4d' : '#ffcb52';
    const hullCol = p.hull < 35 ? '#ff5f4d' : p.hull < 68 ? '#ffb34d' : '#6be8a5';
    drawBar('FUEL', p.fuel, 11, fuelCol);
    drawBar('HULL', p.hull, 43, hullCol);

    if (!isCockpit) {
      // Gear & Flaps status chips in Chase view
      const chipY = by + 79;
      const chips = [
        { txt: p.gearDown ? 'GEAR DN' : 'GEAR UP', col: p.gearDown ? '#6ef2aa' : '#ffb85c', x: bx + 14, w: 94 },
        { txt: 'FLAPS ' + p.flaps, col: p.flaps > 0 ? '#ffdd72' : '#aab8c8', x: bx + 116, w: 98 }
      ];
      for (let i = 0; i < chips.length; i++) {
        const ch = chips[i];
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.strokeStyle = ch.col;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(ch.x, chipY, ch.w, 22, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ch.col;
        ctx.font = '800 11.5px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ch.txt, ch.x + ch.w * 0.5, chipY + 11.5);
      }
    }

    // Subtle top-right control reminder pill (only during active flight)
    if (!isCockpit && state.mode === 'playing') {
      const kx = w - 246;
      const ky = 14;
      panelBg(ctx, kx, ky, 226, 34, 9, 'rgba(250, 206, 128, 0.32)');
      ctx.fillStyle = 'rgba(248, 234, 208, 0.86)';
      ctx.font = '700 11.5px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('C CAM · G GEAR · F FLAPS · P PAUSE', kx + 113, ky + 17.5);
    }
  }

  function drawMinimap(ctx, state, world, w, h) {
    const isCockpit = state.cameraMode === 'cockpit';
    const r = isCockpit ? 62 : 80;
    const cx = w - r - 22;
    const cy = isCockpit ? r + 20 : h - r - 20;
    const scale = r / 1550; // maps ~3100m archipelago diameter cleanly inside chart

    ctx.save();

    // Outer brass bezel & deep nautical sea glass backdrop
    ctx.fillStyle = 'rgba(13, 28, 42, 0.84)';
    ctx.strokeStyle = 'rgba(244, 198, 118, 0.65)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
    ctx.clip();

    // Nautical chart range rings
    ctx.strokeStyle = 'rgba(130, 196, 210, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.36, 0, Math.PI * 2);
    ctx.arc(cx, cy, r * 0.7, 0, Math.PI * 2);
    ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r);
    ctx.stroke();

    // Map world (x, z) centered on archipelago center (40, 120)
    const mapX = (wx) => cx + (wx - 40) * scale;
    const mapY = (wz) => cy - (wz - 120) * scale;

    // Island silhouettes (warm sand halo + olive island mass)
    for (let i = 0; i < world.mapIslands.length; i++) {
      const isl = world.mapIslands[i];
      const ix = mapX(isl.x);
      const iy = mapY(isl.z);
      const irx = Math.max(3, isl.rx * scale);
      const iry = Math.max(3, isl.rz * scale);
      ctx.fillStyle = 'rgba(218, 196, 146, 0.34)';
      ctx.beginPath();
      ctx.ellipse(ix, iy, irx + 1.8, iry + 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isl.h > 90 ? '#5d8e5c' : '#4f7d54';
      ctx.beginPath();
      ctx.ellipse(ix, iy, irx, iry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Alderbrook River trace
    ctx.strokeStyle = '#6ad0e8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < world.riverPoints.length; i++) {
      const rp = world.riverPoints[i];
      const rx = mapX(rp.x);
      const ry = mapY(rp.z);
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.stroke();

    // Ternholm Home Runway strip
    const rw = world.runway;
    ctx.strokeStyle = state.allRingsDone ? '#7dffb2' : '#f4efe4';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(mapX(rw.x), mapY(rw.zStart));
    ctx.lineTo(mapX(rw.x), mapY(rw.zEnd));
    ctx.stroke();

    // Dotted route path through rings back to runway
    ctx.strokeStyle = 'rgba(255, 214, 114, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(mapX(rw.x), mapY(rw.zEnd));
    for (let i = 0; i < state.rings.length; i++) {
      const rg = state.rings[i];
      ctx.lineTo(mapX(rg.x), mapY(rg.z));
    }
    ctx.lineTo(mapX(rw.x), mapY(rw.zStart));
    ctx.stroke();
    ctx.setLineDash([]);

    // Ring dots
    for (let i = 0; i < state.rings.length; i++) {
      const rg = state.rings[i];
      const gx = mapX(rg.x);
      const gy = mapY(rg.z);
      const isActive = !state.allRingsDone && i === state.activeRingIndex;
      if (isActive) {
        const pulse = 5 + 2.2 * Math.sin(state.time * 6);
        ctx.strokeStyle = rg.fuel ? 'rgba(116,255,204,0.85)' : 'rgba(255,214,88,0.88)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(gx, gy, pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = rg.fuel ? '#7effce' : '#ffe47a';
        ctx.beginPath();
        ctx.arc(gx, gy, 3.6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = rg.cleared
          ? 'rgba(114, 224, 152, 0.65)'
          : rg.fuel
          ? '#6ff5c2'
          : 'rgba(255, 198, 96, 0.72)';
        ctx.beginPath();
        ctx.arc(gx, gy, rg.cleared ? 2.2 : 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Lighthouse diamond icon
    const lh = world.lighthouse;
    ctx.fillStyle = '#ff6d57';
    ctx.beginPath();
    ctx.arc(mapX(lh.x), mapY(lh.z), 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Player Aircraft Marker + Heading Cone
    const p = state.plane;
    const px = mapX(p.x);
    const py = mapY(p.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(p.heading);

    // Forward heading cone
    const cone = ctx.createRadialGradient(0, 0, 2, 0, -14, 26);
    cone.addColorStop(0, 'rgba(255, 240, 188, 0.42)');
    cone.addColorStop(1, 'rgba(255, 240, 188, 0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-10, -24);
    ctx.lineTo(10, -24);
    ctx.closePath();
    ctx.fill();

    // Tiny crisp aircraft chevron
    ctx.fillStyle = '#fff5de';
    ctx.strokeStyle = '#d93d30';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5.5, 4);
    ctx.lineTo(0, 1.5);
    ctx.lineTo(-5.5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();

    // North badge on top of chart ring
    ctx.fillStyle = '#14202e';
    ctx.strokeStyle = 'rgba(244, 198, 118, 0.7)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy - r, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ff8a6b';
    ctx.font = '800 10px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', cx, cy - r + 0.5);
  }

  function drawOffscreenTargetArrow(ctx, proj, state, world, w, h) {
    const target = FL.getActiveTarget(state, world);
    const p = state.plane;
    const dist = Math.hypot(target.x - p.x, target.y - p.y, target.z - p.z);
    const c = proj.toCam(target.x, target.y, target.z);

    let onScreen = false;
    let sx = w * 0.5;
    let sy = h * 0.5;
    if (c.z > 2) {
      const pr = proj.projectCam(c);
      sx = pr.sx;
      sy = pr.sy;
      if (sx > 140 && sx < w - 140 && sy > 95 && sy < h - (state.cameraMode === 'cockpit' ? 260 : 120)) {
        onScreen = true;
      }
    }
    if (onScreen) return;

    // Direction from screen center toward target (invert if behind camera)
    let dx = c.x;
    let dy = -c.y;
    if (c.z <= 0) {
      dx = dx >= 0 ? Math.max(dx, 20) : Math.min(dx, -20);
      dy = 12;
    }
    const ang = Math.atan2(dy, dx);
    const padX = w * 0.37;
    const padY = state.cameraMode === 'cockpit' ? h * 0.24 : h * 0.34;
    const centerY = state.cameraMode === 'cockpit' ? h * 0.36 : h * 0.48;
    const ax = w * 0.5 + Math.cos(ang) * padX;
    const ay = centerY + Math.sin(ang) * padY;

    const col = target.kind === 'ring' ? '#ffd34e' : '#7ef7c0';
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(ang);
    ctx.fillStyle = col;
    ctx.strokeStyle = 'rgba(18, 22, 32, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(-10, -10);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = col;
    ctx.font = '800 12px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(Math.round(dist) + 'm', ax, ay + 20);
  }

  function drawCalloutsAndFloaters(ctx, state, world, w, h) {
    const p = state.plane;
    const isCockpit = state.cameraMode === 'cockpit';

    // FINAL APPROACH banner & alignment indicator
    if (state.onFinalApproach) {
      const rw = world.runway;
      const dist = Math.max(0, Math.round(rw.zStart - p.z));
      const bw = 296;
      const bh = 42;
      const bx = w * 0.5 - bw * 0.5;
      const by = 92;
      panelBg(ctx, bx, by, bw, bh, 10, '#7ef7c0');
      ctx.fillStyle = '#92ffd0';
      ctx.font = '800 16px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('FINAL APPROACH · ' + dist + 'm', w * 0.5, by + 16);

      ctx.fillStyle = '#fff0c4';
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      const gearNote = p.gearDown ? 'GEAR DOWN · FLAPS ' + p.flaps : 'WARNING: LOWER GEAR (G)!';
      ctx.fillText('TERNHOLM RWY 36 · ' + gearNote, w * 0.5, by + 32);
    } else if (state.bannerTimer > 0 && state.bannerText) {
      const alpha = clamp(state.bannerTimer, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
      const tw = ctx.measureText(state.bannerText).width + 32;
      const bx = w * 0.5 - tw * 0.5;
      const by = 92;
      panelBg(ctx, bx, by, tw, 30, 8, 'rgba(255, 214, 128, 0.5)');
      ctx.fillStyle = '#ffebc0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(state.bannerText, w * 0.5, by + 15.5);
      ctx.restore();
    }

    // Critical warnings: STALL / LOW FUEL / GEAR UP ON APPROACH
    const warnY = isCockpit ? h * 0.54 : h * 0.24;
    const pulse = 0.65 + 0.35 * Math.sin(state.time * 12);
    if (p.stalling) {
      ctx.save();
      ctx.globalAlpha = pulse;
      panelBg(ctx, w * 0.5 - 125, warnY, 250, 38, 10, '#ff5947');
      ctx.fillStyle = '#ff6b57';
      ctx.font = '900 18px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('STALL · PITCH DOWN', w * 0.5, warnY + 19.5);
      ctx.restore();
    } else if (state.onFinalApproach && !p.gearDown) {
      ctx.save();
      ctx.globalAlpha = pulse;
      panelBg(ctx, w * 0.5 - 135, warnY, 270, 36, 10, '#ffad42');
      ctx.fillStyle = '#ffc05c';
      ctx.font = '900 16px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('GEAR UP — PRESS G TO LOWER', w * 0.5, warnY + 18.5);
      ctx.restore();
    } else if (p.fuel < 20 && p.fuel > 0) {
      ctx.save();
      ctx.globalAlpha = pulse;
      panelBg(ctx, w * 0.5 - 108, warnY, 216, 32, 9, '#ff6d4d');
      ctx.fillStyle = '#ff8b6b';
      ctx.font = '800 14px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('LOW FUEL · ' + Math.round(p.fuel) + '%', w * 0.5, warnY + 16.5);
      ctx.restore();
    }

    // Floating Score Popups ("+500", "BULLSEYE", etc.)
    for (let i = 0; i < state.floaters.length; i++) {
      const f = state.floaters[i];
      const frac = clamp(f.life / f.maxLife, 0, 1);
      const alpha = frac < 0.25 ? frac / 0.25 : 1;
      const fx = f.x * w;
      const fy = f.y * h;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Big luminous golden score numeral with dark crisp stroke for pop!
      ctx.font = '900 46px "Segoe UI", system-ui, sans-serif';
      ctx.lineWidth = 7;
      ctx.strokeStyle = 'rgba(22, 16, 24, 0.85)';
      ctx.strokeText(f.text, fx, fy);
      ctx.fillStyle = f.color || '#ffe169';
      ctx.fillText(f.text, fx, fy);

      if (f.sub) {
        ctx.font = '800 15px "Segoe UI", system-ui, sans-serif';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(18, 16, 26, 0.85)';
        ctx.strokeText(f.sub, fx, fy + 33);
        ctx.fillStyle = '#fff5dc';
        ctx.fillText(f.sub, fx, fy + 33);
      }
      ctx.restore();
    }
  }

  function getHudExclusionRects(state, w, h) {
    if (state.mode === 'title') return [];
    const isCockpit = state.cameraMode === 'cockpit';
    const rects = [
      // Top-left mission status card
      { x1: 20, y1: 14, x2: 272, y2: 100 }
    ];

    // Fuel + Hull (+ Gear/Flaps) card
    const bh = isCockpit ? 76 : 112;
    const by = isCockpit ? 108 : h - bh - 18;
    rects.push({ x1: 20, y1: by, x2: 248, y2: by + bh });

    if (state.mode === 'complete') {
      // Right-hand mission complete results card
      rects.push({ x1: w - 540, y1: 0, x2: w, y2: h });
      return rects;
    }

    // Top-center compass ribbon & HDG pill
    rects.push({ x1: w * 0.5 - 188, y1: 14, x2: w * 0.5 + 188, y2: 52 });
    rects.push({ x1: w * 0.5 - 64, y1: 57, x2: w * 0.5 + 64, y2: 87 });

    // Left SPD & Right ALT cards
    const cardY = isCockpit ? Math.max(196, h * 0.275) : h * 0.34;
    rects.push({ x1: 20, y1: cardY, x2: 172, y2: cardY + 104 });
    rects.push({ x1: w - 172, y1: cardY, x2: w - 20, y2: cardY + 104 });

    // Top-right controls reminder pill (chase playing mode)
    if (!isCockpit && state.mode === 'playing') {
      rects.push({ x1: w - 246, y1: 14, x2: w - 20, y2: 48 });
    }

    // Minimap (+ North badge)
    const mr = isCockpit ? 62 : 80;
    const mcx = w - mr - 22;
    const mcy = isCockpit ? mr + 20 : h - mr - 20;
    rects.push({ x1: mcx - mr - 4, y1: mcy - mr - 11, x2: mcx + mr + 4, y2: mcy + mr + 4 });

    // Final approach / active banner
    if (state.mode === 'playing') {
      if (state.onFinalApproach) {
        rects.push({ x1: w * 0.5 - 148, y1: 92, x2: w * 0.5 + 148, y2: 134 });
      } else if (state.bannerTimer > 0 && state.bannerText) {
        rects.push({ x1: w * 0.5 - 220, y1: 92, x2: w * 0.5 + 220, y2: 122 });
      }
      // Active center score floaters
      for (let i = 0; i < state.floaters.length; i++) {
        const f = state.floaters[i];
        const fx = f.x * w;
        const fy = f.y * h;
        rects.push({ x1: fx - 160, y1: fy - 28, x2: fx + 160, y2: fy + (f.sub ? 46 : 26) });
      }
    }

    // Cockpit dashboard region
    if (isCockpit) {
      rects.push({ x1: 0, y1: h * 0.62, x2: w, y2: h });
    }

    return rects;
  }

  function renderHud(ctx, proj, state, world, w, h) {
    if (state.mode === 'title') return;
    if (state.mode === 'complete') {
      // Keep top-left mission readout & bottom-left aircraft status crisp; leave right half clear for results card
      drawMissionStatusAndBars(ctx, state, w, h);
      return;
    }
    drawCompassRibbon(ctx, state, world, w);
    drawPrimaryReadouts(ctx, state, w, h);
    drawMissionStatusAndBars(ctx, state, w, h);
    drawMinimap(ctx, state, world, w, h);
    if (state.mode === 'playing') {
      drawOffscreenTargetArrow(ctx, proj, state, world, w, h);
      drawCalloutsAndFloaters(ctx, state, world, w, h);
    }
  }

  FL.renderHud = renderHud;
  FL.getHudExclusionRects = getHudExclusionRects;
  FL.formatTime = formatTime;
})();
