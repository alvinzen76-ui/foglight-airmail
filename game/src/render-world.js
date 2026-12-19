(function () {
  'use strict';
  const FL = (globalThis.Foglight = globalThis.Foglight || {});
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const rgbStr = (r, g, b, a) => (a != null && a < 0.999 ? `rgba(${r | 0},${g | 0},${b | 0},${a.toFixed(3)})` : `rgb(${r | 0},${g | 0},${b | 0})`);
  const mixFog = (r, g, b, f, t) => [lerp(r, f[0], t), lerp(g, f[1], t), lerp(b, f[2], t)];
  const fogCol = (r, g, b, f, t, a) => { const c = mixFog(r, g, b, f, t); return rgbStr(c[0], c[1], c[2], a); };

  function glowDot(ctx, x, y, rad, core, halo, haloScale) {
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(x, y, rad * (haloScale || 2.2), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = core;
    ctx.beginPath(); ctx.arc(x, y, rad * 0.82, 0, Math.PI * 2); ctx.fill();
  }

  function createCameraBasis(state, w, h) {
    const cam = state.cam;
    const { yaw, pitch, roll } = cam;
    const sinY = Math.sin(yaw), cosY = Math.cos(yaw);
    const sinP = Math.sin(pitch), cosP = Math.cos(pitch);
    const sinR = Math.sin(roll), cosR = Math.cos(roll);

    const fx = sinY * cosP, fy = sinP, fz = cosY * cosP;
    const r0x = cosY, r0z = -sinY;
    const u1x = -sinY * sinP, u1y = cosP, u1z = -cosY * sinP;
    const rx = cosR * r0x - sinR * u1x, ry = -sinR * u1y, rz = cosR * r0z - sinR * u1z;
    const ux = sinR * r0x + cosR * u1x, uy = cosR * u1y, uz = sinR * r0z + cosR * u1z;

    const isCockpit = state.cameraMode === 'cockpit';
    const focal = w * (isCockpit ? 0.78 : 0.72);
    const cxScreen = w * 0.5 + cam.shakeX;
    const cyScreen = h * (isCockpit ? 0.41 : 0.48) + cam.shakeY;

    const toCam = (wx, wy, wz) => {
      const dx = wx - cam.x, dy = wy - cam.y, dz = wz - cam.z;
      return { x: dx * rx + dy * ry + dz * rz, y: dx * ux + dy * uy + dz * uz, z: dx * fx + dy * fy + dz * fz };
    };
    const projectCam = (c) => {
      const s = focal / c.z;
      return { sx: cxScreen + c.x * s, sy: cyScreen - c.y * s, cz: c.z, scale: s };
    };
    const project = (wx, wy, wz, nearClip) => {
      const c = toCam(wx, wy, wz);
      return c.z > (nearClip || 1.8) ? projectCam(c) : null;
    };
    return { x: cam.x, y: cam.y, z: cam.z, yaw, pitch, roll, fx, fy, fz, rx, ry, rz, ux, uy, uz, focal, cxScreen, cyScreen, w, h, toCam, projectCam, project };
  }

  function clipPolyNear(camPts, nearZ) {
    const out = [], n = camPts.length;
    for (let i = 0; i < n; i++) {
      const a = camPts[i], b = camPts[(i + 1) % n];
      const aIn = a.z >= nearZ, bIn = b.z >= nearZ;
      if (aIn && bIn) out.push(b);
      else if (aIn !== bIn) {
        const t = (nearZ - a.z) / (b.z - a.z);
        out.push({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: nearZ });
        if (bIn) out.push(b);
      }
    }
    return out;
  }

  function drawWorldPoly(ctx, proj, worldPts, fillStyle, strokeStyle, lineWidth) {
    const camPts = [];
    let anyIn = false;
    for (let i = 0; i < worldPts.length; i++) {
      const pt = worldPts[i], c = proj.toCam(pt[0], pt[1], pt[2]);
      if (c.z > 2.2) anyIn = true;
      camPts.push(c);
    }
    if (!anyIn) return;
    const clipped = clipPolyNear(camPts, 2.2);
    if (clipped.length < 3) return;
    ctx.beginPath();
    for (let i = 0; i < clipped.length; i++) {
      const s = proj.projectCam(clipped[i]);
      if (i === 0) ctx.moveTo(s.sx, s.sy); else ctx.lineTo(s.sx, s.sy);
    }
    ctx.closePath();
    if (fillStyle) { ctx.fillStyle = fillStyle; ctx.fill(); }
    if (strokeStyle) { ctx.strokeStyle = strokeStyle; ctx.lineWidth = lineWidth || 1; ctx.stroke(); }
  }

  function drawSkyAndSea(ctx, proj, state, sunDir) {
    const { w, h } = proj, route = state.route;
    const horizonOffset = Math.tan(proj.pitch) * proj.focal;
    const diag = Math.hypot(w, h) * 1.45;

    ctx.save();
    ctx.translate(proj.cxScreen, proj.cyScreen);
    ctx.rotate(-proj.roll);

    // Warm Golden-Hour Sky (violet zenith -> dusty rose -> apricot -> peach horizon)
    const skyG = ctx.createLinearGradient(0, horizonOffset - h * 0.85, 0, horizonOffset + 12);
    skyG.addColorStop(0.0, rgbStr(...route.skyTop));
    skyG.addColorStop(0.36, rgbStr(...route.skyMid));
    skyG.addColorStop(0.74, rgbStr(...route.skyLow));
    skyG.addColorStop(1.0, rgbStr(...route.skyHorizon));
    ctx.fillStyle = skyG;
    ctx.fillRect(-diag, horizonOffset - diag, diag * 2, diag + 12);

    const hazeG = ctx.createLinearGradient(0, horizonOffset - 85, 0, horizonOffset + 35);
    hazeG.addColorStop(0, 'rgba(255,224,174,0)');
    hazeG.addColorStop(0.65, 'rgba(255,214,158,0.34)');
    hazeG.addColorStop(1, 'rgba(255,206,148,0)');
    ctx.fillStyle = hazeG;
    ctx.fillRect(-diag, horizonOffset - 85, diag * 2, 120);

    // Teal Sea with subtle swells
    const seaG = ctx.createLinearGradient(0, horizonOffset, 0, horizonOffset + h * 0.95);
    if (route.id === 'dusk') {
      seaG.addColorStop(0, '#3a667c'); seaG.addColorStop(0.14, '#21596e'); seaG.addColorStop(0.55, '#134256'); seaG.addColorStop(1, '#0b2b3c');
    } else {
      seaG.addColorStop(0, '#5a8e9c'); seaG.addColorStop(0.10, '#2a7789'); seaG.addColorStop(0.48, '#175a6e'); seaG.addColorStop(1, '#0f3d4f');
    }
    ctx.fillStyle = seaG;
    ctx.fillRect(-diag, horizonOffset, diag * 2, diag);

    ctx.fillStyle = 'rgba(170,224,228,0.06)';
    for (let i = 0; i < 18; i++) {
      const t = (i + 0.5) / 18;
      ctx.fillRect(-diag, horizonOffset + Math.pow(t, 2.2) * h * 0.72, diag * 2, 1.2 + t * 3.5);
    }

    // Low Golden Sun + Shimmering Sun Glitter Path across sea
    const sunFwd = sunDir.x * Math.sin(proj.yaw) + sunDir.z * Math.cos(proj.yaw);
    const sunRight = sunDir.x * Math.cos(proj.yaw) - sunDir.z * Math.sin(proj.yaw);
    if (sunFwd > 0.08) {
      const sx = (sunRight / sunFwd) * proj.focal;
      const sy = horizonOffset - (sunDir.y / sunFwd) * proj.focal;

      const halo = ctx.createRadialGradient(sx, sy, 8, sx, sy, w * 0.44);
      halo.addColorStop(0, 'rgba(255,245,206,0.78)'); halo.addColorStop(0.14, 'rgba(255,212,138,0.48)');
      halo.addColorStop(0.42, 'rgba(255,162,98,0.18)'); halo.addColorStop(1, 'rgba(255,140,88,0)');
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(sx, sy, w * 0.44, 0, Math.PI * 2); ctx.fill();

      const sunR = Math.max(24, w * 0.032);
      const disc = ctx.createRadialGradient(sx, sy, 2, sx, sy, sunR * 1.45);
      disc.addColorStop(0, '#fffef2'); disc.addColorStop(0.58, '#ffefc0');
      disc.addColorStop(0.82, 'rgba(255,210,128,0.85)'); disc.addColorStop(1, 'rgba(255,185,108,0)');
      ctx.fillStyle = disc; ctx.beginPath(); ctx.arc(sx, sy, sunR * 1.45, 0, Math.PI * 2); ctx.fill();

      const glG = ctx.createLinearGradient(0, horizonOffset, 0, horizonOffset + h * 0.75);
      glG.addColorStop(0, 'rgba(255,232,168,0.56)'); glG.addColorStop(0.35, 'rgba(255,198,122,0.28)'); glG.addColorStop(1, 'rgba(255,178,105,0.04)');
      ctx.fillStyle = glG;
      ctx.beginPath();
      ctx.moveTo(sx - 42, horizonOffset + 1); ctx.lineTo(sx + 42, horizonOffset + 1);
      ctx.lineTo(sx + 215, horizonOffset + h * 0.75); ctx.lineTo(sx - 215, horizonOffset + h * 0.75);
      ctx.closePath(); ctx.fill();

      const phase = state.time * 1.6;
      for (let i = 0; i < 36; i++) {
        const t = i / 36, dt = Math.pow(t, 2.05);
        const yy = horizonOffset + 3 + dt * h * 0.68;
        const barW = 14 + dt * 62, barH = 1.4 + dt * 3.8;
        const sway = Math.sin(i * 3.7 + phase) * (24 + dt * 145) * 0.52;
        const al = (1 - t * 0.55) * (0.28 + 0.32 * (0.5 + 0.5 * Math.sin(i * 5.3 - phase * 1.4)));
        ctx.fillStyle = `rgba(255,238,182,${al.toFixed(3)})`;
        ctx.fillRect(sx + sway - barW * 0.5, yy, barW, barH);
      }
    }

    const seam = ctx.createLinearGradient(0, horizonOffset - 22, 0, horizonOffset + 26);
    const fc = route.fogColor.join(',');
    seam.addColorStop(0, `rgba(${fc},0)`); seam.addColorStop(0.5, `rgba(${fc},0.45)`); seam.addColorStop(1, `rgba(${fc},0)`);
    ctx.fillStyle = seam; ctx.fillRect(-diag, horizonOffset - 22, diag * 2, 48);
    ctx.restore();
  }

  function drawRectXZ(ctx, proj, x0, x1, y, z0, z1, fill, stroke, lw) {
    drawWorldPoly(ctx, proj, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], fill, stroke, lw);
  }

  function drawRunway(ctx, proj, state, world, fogAmt) {
    const rw = world.runway, y = rw.elevation + 0.25, hw = rw.width * 0.5, f = state.route.fogColor;
    // Gravel shoulder + dark asphalt strip
    drawRectXZ(ctx, proj, rw.x - hw - 6, rw.x + hw + 6, y - 0.1, rw.zStart - 10, rw.zEnd + 10, fogCol(148, 144, 128, f, fogAmt));
    const aspCol = fogCol(46, 52, 58, f, fogAmt);
    for (let s = 0; s < 10; s++) {
      drawRectXZ(ctx, proj, rw.x - hw, rw.x + hw, y, lerp(rw.zStart, rw.zEnd, s / 10), lerp(rw.zStart, rw.zEnd, (s + 1) / 10), aspCol, aspCol, 0.6);
    }

    const white = fogCol(244, 240, 228, f, fogAmt * 0.8);
    // White edge lines, piano keys, centerline dashes, aiming blocks
    for (let side = -1; side <= 1; side += 2) {
      const ex = rw.x + side * (hw - 1.6);
      for (let s = 0; s < 5; s++) {
        drawRectXZ(ctx, proj, ex - 0.45, ex + 0.45, y + 0.08, lerp(rw.zStart + 4, rw.zEnd - 4, s / 5), lerp(rw.zStart + 4, rw.zEnd - 4, (s + 1) / 5), white);
      }
      const ax = rw.x + side * 8.5;
      drawRectXZ(ctx, proj, ax - 2.3, ax + 2.3, y + 0.1, rw.zStart + 64, rw.zStart + 92, white);
    }
    for (const zb of [rw.zStart + 8, rw.zEnd - 30]) {
      for (let k = -3; k <= 3; k++) if (k !== 0) drawRectXZ(ctx, proj, rw.x + k * 4.4 - 1.15, rw.x + k * 4.4 + 1.15, y + 0.1, zb, zb + 22, white);
    }
    for (let z = rw.zStart + 42; z < rw.zEnd - 44; z += 32) drawRectXZ(ctx, proj, rw.x - 0.9, rw.x + 0.9, y + 0.1, z, z + 17, white);

    // Edge lights & green threshold row
    const pulse = 0.8 + 0.2 * Math.sin(state.time * 4.2);
    for (let z = rw.zStart; z <= rw.zEnd; z += 40) {
      const isS = z === rw.zStart, isN = z === rw.zEnd;
      const core = isS ? '#7dffb2' : isN ? '#ff6b57' : '#ffe39a';
      const halo = isS ? 'rgba(100,255,168,0.42)' : isN ? 'rgba(255,95,75,0.42)' : 'rgba(255,212,112,0.40)';
      for (let side = -1; side <= 1; side += 2) {
        const lp = proj.project(rw.x + side * (hw + 2.6), y + 1.0, z, 3);
        if (lp) glowDot(ctx, lp.sx, lp.sy, clamp(lp.scale * 2.2, 2.2, 7.5), core, halo, 2.3 * pulse);
      }
    }
    for (let k = -2; k <= 2; k++) {
      const tp = proj.project(rw.x + k * 7.5, y + 0.9, rw.zStart - 2, 3);
      if (tp) glowDot(ctx, tp.sx, tp.sy, clamp(tp.scale * 1.9, 2.0, 6.5), '#b4ffd4', 'rgba(92,255,165,0.42)', 2.1);
    }

    // 4 PAPI Approach Lights (white = high, red = low)
    const glideDeg = (Math.atan2(state.plane.y - rw.elevation, Math.max(40, rw.zStart + 70 - state.plane.z)) * 180) / Math.PI;
    const papiTh = [3.5, 4.8, 6.2, 7.6];
    for (let i = 0; i < 4; i++) {
      const pp = proj.project(rw.x - hw - 10 - i * 4.5, y + 1.3, rw.zStart + 68, 3);
      if (!pp) continue;
      const hi = glideDeg >= papiTh[i];
      glowDot(ctx, pp.sx, pp.sy, clamp(pp.scale * 2.1, 2.2, 7.0), hi ? '#fffdf2' : '#ff5e4d', hi ? 'rgba(255,248,220,0.42)' : 'rgba(255,90,72,0.45)', 2.3);
    }

    // Approach beacon chevrons when returning to land
    if (state.allRingsDone || state.onFinalApproach) {
      for (let i = 0; i < 3; i++) {
        const mp = proj.project(rw.x, y + 6 + i * 7, rw.zStart - 130 - i * 120, 4);
        if (!mp) continue;
        const sz = clamp(mp.scale * 11, 5, 28);
        ctx.strokeStyle = `rgba(130,255,190,${(0.45 + 0.45 * Math.sin(state.time * 5 - i * 1.1)).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.8, sz * 0.14);
        ctx.beginPath();
        ctx.moveTo(mp.sx - sz, mp.sy - sz * 0.35); ctx.lineTo(mp.sx, mp.sy + sz * 0.32); ctx.lineTo(mp.sx + sz, mp.sy - sz * 0.35);
        ctx.stroke();
      }
    }
  }

  function drawHangar(ctx, proj, rw, state, fogAmt) {
    const { x: hx, z: hz } = rw.hangar, hy = rw.elevation, hw = 16, hd = 21, wH = 11.5, rH = 17.5, f = state.route.fogColor;
    const wLit = fogCol(216, 198, 168, f, fogAmt), wDrk = fogCol(162, 144, 122, f, fogAmt);
    const rfLit = fogCol(196, 86, 64, f, fogAmt), rfDrk = fogCol(156, 62, 48, f, fogAmt);
    drawWorldPoly(ctx, proj, [[hx - hw, hy, hz - hd], [hx + hw, hy, hz - hd], [hx + hw, hy + wH, hz - hd], [hx - hw, hy + wH, hz - hd]], wDrk);
    drawWorldPoly(ctx, proj, [[hx - hw, hy, hz - hd], [hx - hw, hy, hz + hd], [hx - hw, hy + wH, hz + hd], [hx - hw, hy + wH, hz - hd]], wLit);
    drawWorldPoly(ctx, proj, [[hx + hw, hy, hz - hd], [hx + hw, hy, hz + hd], [hx + hw, hy + wH, hz + hd], [hx + hw, hy + wH, hz - hd]], wLit);
    // Open lit hangar bay facing runway (+X)
    drawWorldPoly(ctx, proj, [[hx + hw + 0.3, hy, hz - 12], [hx + hw + 0.3, hy, hz + 12], [hx + hw + 0.3, hy + 9, hz + 12], [hx + hw + 0.3, hy + 9, hz - 12]], fogCol(54, 42, 34, f, fogAmt));
    drawWorldPoly(ctx, proj, [[hx + hw + 0.35, hy + 5.2, hz - 8], [hx + hw + 0.35, hy + 5.2, hz + 8], [hx + hw + 0.35, hy + 8.3, hz + 8], [hx + hw + 0.35, hy + 8.3, hz - 8]], 'rgba(255,206,118,0.78)');
    // Gable & pitched roof
    drawWorldPoly(ctx, proj, [[hx - hw, hy + wH, hz - hd], [hx + hw, hy + wH, hz - hd], [hx, hy + rH, hz - hd]], wLit);
    drawWorldPoly(ctx, proj, [[hx - hw - 1.5, hy + wH - 0.4, hz - hd - 1.5], [hx - hw - 1.5, hy + wH - 0.4, hz + hd + 1.5], [hx, hy + rH + 0.3, hz + hd + 1.5], [hx, hy + rH + 0.3, hz - hd - 1.5]], rfLit);
    drawWorldPoly(ctx, proj, [[hx + hw + 1.5, hy + wH - 0.4, hz - hd - 1.5], [hx + hw + 1.5, hy + wH - 0.4, hz + hd + 1.5], [hx, hy + rH + 0.3, hz + hd + 1.5], [hx, hy + rH + 0.3, hz - hd - 1.5]], rfDrk);
  }

  function drawControlHut(ctx, proj, rw, state, fogAmt) {
    const { x: tx, z: tz } = rw.tower, ty = rw.elevation, w = 7.5, hB = 10.5, hC = 16.5, f = state.route.fogColor;
    const sX = proj.x >= tx ? tx + w : tx - w, fZ = proj.z <= tz ? tz - w : tz + w;
    drawWorldPoly(ctx, proj, [[tx - w, ty, fZ], [tx + w, ty, fZ], [tx + w, ty + hB, fZ], [tx - w, ty + hB, fZ]], fogCol(172, 158, 136, f, fogAmt));
    drawWorldPoly(ctx, proj, [[sX, ty, tz - w], [sX, ty, tz + w], [sX, ty + hB, tz + w], [sX, ty + hB, tz - w]], fogCol(232, 218, 190, f, fogAmt));
    const cw = w + 1.8, csX = proj.x >= tx ? tx + cw : tx - cw, cfZ = proj.z <= tz ? tz - cw : tz + cw;
    drawWorldPoly(ctx, proj, [[tx - cw, ty + hB, cfZ], [tx + cw, ty + hB, cfZ], [tx + cw, ty + hC, cfZ], [tx - cw, ty + hC, cfZ]], 'rgba(255,218,128,0.92)', '#4a3d34', 1.2);
    drawWorldPoly(ctx, proj, [[csX, ty + hB, tz - cw], [csX, ty + hB, tz + cw], [csX, ty + hC, tz + cw], [csX, ty + hC, tz - cw]], 'rgba(255,228,146,0.95)', '#4a3d34', 1.2);
    drawRectXZ(ctx, proj, tx - cw - 1.8, tx + cw + 1.8, ty + hC, tz - cw - 1.8, tz + cw + 1.8, fogCol(62, 74, 88, f, fogAmt));
    const bp = proj.project(tx, ty + hC + 4.2, tz, 3), rp = proj.project(tx, ty + hC, tz, 3);
    if (bp && rp) {
      ctx.strokeStyle = '#d8d0c2'; ctx.lineWidth = Math.max(1.2, bp.scale * 0.45);
      ctx.beginPath(); ctx.moveTo(rp.sx, rp.sy); ctx.lineTo(bp.sx, bp.sy); ctx.stroke();
      const fl = 0.55 + 0.45 * Math.sin(state.time * 5.2);
      glowDot(ctx, bp.sx, bp.sy, clamp(bp.scale * 2.8, 2.5, 9), '#ffdf9e', `rgba(255,118,80,${(0.45 * fl).toFixed(3)})`, 2.5);
    }
  }

  function drawWindsock(ctx, proj, rw, state) {
    const { x: wx, z: wz } = rw.windsock, wy = rw.elevation;
    const base = proj.project(wx, wy, wz, 3), top = proj.project(wx, wy + 12.5, wz, 3);
    if (!base || !top) return;
    ctx.strokeStyle = '#ebe4d8'; ctx.lineWidth = Math.max(1.4, top.scale * 0.6);
    ctx.beginPath(); ctx.moveTo(base.sx, base.sy); ctx.lineTo(top.sx, top.sy); ctx.stroke();
    const wLen = 6.5 + state.route.windKt * 0.35, dirX = state.route.windX >= 0 ? 1 : -1, fl = Math.sin(state.time * 7.5) * 1.1;
    for (let i = 0; i < 4; i++) {
      const t0 = i / 4, t1 = (i + 1) / 4;
      const p0 = proj.project(wx + dirX * (0.8 + t0 * wLen), wy + 12.2 - t0 * 1.4 + fl * t0, wz + state.route.windZ * t0 * 0.8, 3);
      const p1 = proj.project(wx + dirX * (0.8 + t1 * wLen), wy + 12.2 - t1 * 1.4 + fl * t1, wz + state.route.windZ * t1 * 0.8, 3);
      if (!p0 || !p1) continue;
      ctx.strokeStyle = i % 2 === 0 ? '#e34c36' : '#f8f1e4';
      ctx.lineWidth = Math.max(2.0, p0.scale * (2.5 - t0 * 1.1));
      ctx.beginPath(); ctx.moveTo(p0.sx, p0.sy); ctx.lineTo(p1.sx, p1.sy); ctx.stroke();
    }
  }

  function drawLighthouse(ctx, proj, lh, state, fogAmt) {
    const base = proj.project(lh.x, lh.baseY, lh.z, 3), top = proj.project(lh.x, lh.baseY + lh.height, lh.z, 3);
    if (!base || !top) return;
    const f = state.route.fogColor;
    const rL = fogCol(214, 62, 48, f, fogAmt), rD = fogCol(148, 38, 34, f, fogAmt);
    const cL = fogCol(248, 240, 224, f, fogAmt), cD = fogCol(184, 174, 158, f, fogAmt);
    for (let i = 0; i < 6; i++) {
      const t0 = i / 6, t1 = (i + 1) / 6;
      const p0 = proj.project(lh.x, lh.baseY + t0 * lh.height, lh.z, 3);
      const p1 = proj.project(lh.x, lh.baseY + t1 * lh.height, lh.z, 3);
      if (!p0 || !p1) continue;
      const w0 = lerp(lh.radiusBottom, lh.radiusTop, t0) * p0.scale;
      const w1 = lerp(lh.radiusBottom, lh.radiusTop, t1) * p1.scale;
      ctx.fillStyle = i % 2 === 1 ? rD : cD;
      ctx.beginPath(); ctx.moveTo(p0.sx - w0, p0.sy); ctx.lineTo(p0.sx + w0 * 0.15, p0.sy); ctx.lineTo(p1.sx + w1 * 0.15, p1.sy); ctx.lineTo(p1.sx - w1, p1.sy); ctx.closePath(); ctx.fill();
      ctx.fillStyle = i % 2 === 1 ? rL : cL;
      ctx.beginPath(); ctx.moveTo(p0.sx + w0 * 0.1, p0.sy); ctx.lineTo(p0.sx + w0, p0.sy); ctx.lineTo(p1.sx + w1, p1.sy); ctx.lineTo(p1.sx + w1 * 0.1, p1.sy); ctx.closePath(); ctx.fill();
    }
    const galW = (lh.radiusTop + 2.4) * top.scale, lanH = 7.2 * top.scale, lanW = lh.radiusTop * 0.82 * top.scale;
    ctx.fillStyle = '#2d333d'; ctx.fillRect(top.sx - galW, top.sy - 2.5 * top.scale, galW * 2, 3.2 * top.scale);
    ctx.fillStyle = '#ffebb0'; ctx.fillRect(top.sx - lanW, top.sy - 2.2 * top.scale - lanH, lanW * 2, lanH);
    ctx.fillStyle = '#3c3035';
    ctx.beginPath(); ctx.moveTo(top.sx - lanW * 1.25, top.sy - 2.2 * top.scale - lanH); ctx.lineTo(top.sx + lanW * 1.25, top.sy - 2.2 * top.scale - lanH); ctx.lineTo(top.sx, top.sy - 2.2 * top.scale - lanH - 6.2 * top.scale); ctx.closePath(); ctx.fill();

    // Sweeping lantern beam & warm golden halo
    const lanY = top.sy - 2.2 * top.scale - lanH * 0.5, bAng = state.time * 0.65 + 0.55, bLen = clamp(top.scale * 135, 36, 210);
    const bx = top.sx + Math.cos(bAng) * bLen, by = lanY + Math.sin(bAng) * bLen * 0.22;
    const bg = ctx.createLinearGradient(top.sx, lanY, bx, by);
    bg.addColorStop(0, 'rgba(255,232,150,0.52)'); bg.addColorStop(0.55, 'rgba(255,216,132,0.16)'); bg.addColorStop(1, 'rgba(255,204,120,0)');
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.moveTo(top.sx, lanY - lanW * 0.55); ctx.lineTo(bx, by - bLen * 0.18); ctx.lineTo(bx, by + bLen * 0.18); ctx.lineTo(top.sx, lanY + lanW * 0.55); ctx.closePath(); ctx.fill();

    const hR = clamp(top.scale * 24, 10, 48);
    const hg = ctx.createRadialGradient(top.sx, lanY, 2, top.sx, lanY, hR);
    hg.addColorStop(0, 'rgba(255,248,200,0.92)'); hg.addColorStop(0.38, 'rgba(255,210,118,0.45)'); hg.addColorStop(1, 'rgba(255,190,96,0)');
    ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(top.sx, lanY, hR, 0, Math.PI * 2); ctx.fill();
  }

  function drawHouse(ctx, proj, h, fogAmt) {
    const p = proj.project(h.x, h.y, h.z, 3);
    if (!p) return;
    const w = h.w * p.scale * 0.55, hh = h.h * p.scale * 0.85;
    if (w < 1.2) return;
    ctx.save();
    ctx.globalAlpha = clamp(1 - fogAmt * 0.55, 0.35, 1);
    ctx.fillStyle = '#c8b394'; ctx.fillRect(p.sx - w, p.sy - hh, w * 0.95, hh);
    ctx.fillStyle = h.wall; ctx.fillRect(p.sx - w * 0.05, p.sy - hh, w * 1.05, hh);
    const rH = hh * (h.isSpire ? 1.15 : 0.62);
    ctx.fillStyle = h.roof;
    ctx.beginPath(); ctx.moveTo(p.sx - w * 1.18, p.sy - hh + 1); ctx.lineTo(p.sx + w * 1.18, p.sy - hh + 1);
    ctx.lineTo(p.sx + w * 0.25, p.sy - hh - rH); ctx.lineTo(p.sx - w * 0.25, p.sy - hh - rH); ctx.closePath(); ctx.fill();
    if (h.lit && w > 2.0) {
      const ww = Math.max(1.5, w * 0.34), wh = Math.max(1.8, hh * 0.34);
      ctx.fillStyle = '#ffd976';
      ctx.fillRect(p.sx - w * 0.64, p.sy - hh * 0.66, ww, wh);
      ctx.fillRect(p.sx + w * 0.28, p.sy - hh * 0.66, ww, wh);
      ctx.fillStyle = 'rgba(255,206,108,0.28)';
      ctx.beginPath(); ctx.arc(p.sx + w * 0.45, p.sy - hh * 0.5, ww * 1.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawPineTree(ctx, proj, t, state, fogAmt) {
    const b = proj.project(t.x, t.y, t.z, 3);
    if (!b) return;
    const h = t.h * b.scale, r = t.r * b.scale;
    if (h < 2.2) return;
    const f = state.route.fogColor;
    const dk = fogCol(34 + t.tint * 14, 72 + t.tint * 16, 54, f, fogAmt);
    const lt = fogCol(62 + t.tint * 18, 108 + t.tint * 18, 66, f, fogAmt);
    if (h > 8) {
      ctx.fillStyle = fogCol(88, 62, 46, f, fogAmt);
      ctx.fillRect(b.sx - r * 0.16, b.sy - h * 0.22, r * 0.32, h * 0.24);
    }
    for (const [yB, yT, rd] of [[0.16, 0.72, 1.0], [0.44, 1.0, 0.74]]) {
      const yb = b.sy - h * yB, yt = b.sy - h * yT, rw = r * rd;
      ctx.fillStyle = dk; ctx.beginPath(); ctx.moveTo(b.sx - rw, yb); ctx.lineTo(b.sx + rw * 0.08, yb); ctx.lineTo(b.sx, yt); ctx.closePath(); ctx.fill();
      ctx.fillStyle = lt; ctx.beginPath(); ctx.moveTo(b.sx, yb); ctx.lineTo(b.sx + rw, yb); ctx.lineTo(b.sx, yt); ctx.closePath(); ctx.fill();
    }
  }

  function drawBoat(ctx, proj, b, state, fogAmt) {
    const p = proj.project(b.x, 0.5, b.z, 3);
    if (!p || p.scale * 12 < 2.2) return;
    const s = p.scale;
    ctx.strokeStyle = 'rgba(225,244,248,0.42)'; ctx.lineWidth = Math.max(1, s * 0.8);
    ctx.beginPath(); ctx.ellipse(p.sx, p.sy + s * 1.2, s * 11, s * 2.5, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = fogCol(235, 224, 206, state.route.fogColor, fogAmt);
    ctx.beginPath(); ctx.moveTo(p.sx - s * 7.5, p.sy - s * 1.5); ctx.lineTo(p.sx + s * 7.5, p.sy - s * 1.5); ctx.lineTo(p.sx + s * 5.2, p.sy + s * 1.8); ctx.lineTo(p.sx - s * 5.2, p.sy + s * 1.8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = b.sail;
    ctx.beginPath(); ctx.moveTo(p.sx - s * 0.6, p.sy - s * 1.8); ctx.lineTo(p.sx - s * 0.6, p.sy - s * 15.5); ctx.lineTo(p.sx + s * 6.5, p.sy - s * 2.4); ctx.closePath(); ctx.fill();
  }

  function drawCloud(ctx, proj, cloud, state, fogAmt) {
    const isFog = state.route.id === 'fog';
    const baseA = (cloud.fogBank ? (isFog ? 0.56 : 0.24) : (isFog ? 0.72 : 0.66)) * clamp(1 - fogAmt * 0.45, 0.25, 1);
    for (let i = 0; i < cloud.puffs.length; i++) {
      const pf = cloud.puffs[i], p = proj.project(cloud.x + pf.ox, cloud.y + pf.oy, cloud.z + pf.oz, 8);
      if (!p) continue;
      const rx = pf.rx * p.scale, ry = pf.ry * p.scale;
      if (rx < 3 || rx > proj.w * 1.1) continue;
      ctx.fillStyle = `rgba(196,152,168,${(baseA * 0.52).toFixed(3)})`;
      ctx.beginPath(); ctx.ellipse(p.sx, p.sy + ry * 0.24, rx * 0.98, ry * 0.78, 0, 0, Math.PI * 2); ctx.fill();
      const g = ctx.createRadialGradient(p.sx + rx * 0.14, p.sy - ry * 0.26, ry * 0.1, p.sx, p.sy, rx);
      g.addColorStop(0, `rgba(255,240,214,${baseA.toFixed(3)})`);
      g.addColorStop(0.62, `rgba(255,212,178,${(baseA * 0.78).toFixed(3)})`);
      g.addColorStop(1, 'rgba(246,186,164,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(p.sx, p.sy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawTargetRing(ctx, proj, ring, isActive, dist, state) {
    const center = proj.project(ring.x, ring.y, ring.z, 2.5);
    if (!center) return;
    const isGhost = !!ring.ghost;
    const pulse = 0.78 + 0.22 * Math.sin(state.time * 4.5);
    const sinY = Math.sin(ring.yaw), cosY = Math.cos(ring.yaw), pts = [];
    const segs = isGhost ? 40 : 28;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2, ca = Math.cos(a) * ring.r, sa = Math.sin(a) * ring.r;
      const pr = proj.project(ring.x + cosY * ca, ring.y + sa, ring.z - sinY * ca, 2.0);
      if (pr) pts.push(pr);
    }
    if (pts.length < 8) return;
    const bw = isGhost
      ? clamp(center.scale * 0.42, 4.5, 11)
      : clamp(center.scale * (isActive ? 4.4 : 2.8), 2.5, 22);
    const isFuel = ring.fuel;
    ctx.save();
    if (isGhost) ctx.globalAlpha = 0.90;

    if (isActive && !isGhost) {
      const topPt = proj.project(ring.x, ring.y + 240, ring.z, 2.5), botPt = proj.project(ring.x, Math.max(0, ring.y - 160), ring.z, 2.5);
      if (topPt && botPt) {
        const cw = clamp(center.scale * ring.r * 0.55, 8, 52) * (0.9 + 0.1 * pulse);
        const cg = ctx.createLinearGradient(0, topPt.sy, 0, botPt.sy);
        cg.addColorStop(0, isFuel ? 'rgba(120,255,206,0)' : 'rgba(255,220,118,0)');
        cg.addColorStop(0.45, isFuel ? 'rgba(130,255,208,0.24)' : 'rgba(255,214,108,0.25)');
        cg.addColorStop(0.55, 'rgba(255,238,165,0.28)');
        cg.addColorStop(1, isFuel ? 'rgba(120,255,206,0)' : 'rgba(255,196,88,0)');
        ctx.fillStyle = cg;
        ctx.beginPath(); ctx.moveTo(topPt.sx - cw * 0.5, topPt.sy); ctx.lineTo(topPt.sx + cw * 0.5, topPt.sy); ctx.lineTo(botPt.sx + cw * 0.8, botPt.sy); ctx.lineTo(botPt.sx - cw * 0.8, botPt.sy); ctx.closePath(); ctx.fill();
      }
    }

    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) { if (i === 0) ctx.moveTo(pts[i].sx, pts[i].sy); else ctx.lineTo(pts[i].sx, pts[i].sy); }
    ctx.closePath();
    ctx.fillStyle = isGhost
      ? 'rgba(255,224,120,0.06)'
      : isActive ? (isFuel ? 'rgba(116,255,200,0.13)' : 'rgba(255,222,112,0.11)') : 'rgba(255,204,110,0.04)';
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = isActive ? (isFuel ? `rgba(110,255,198,${(0.45 * pulse).toFixed(3)})` : `rgba(255,196,72,${(0.48 * pulse).toFixed(3)})`) : 'rgba(255,188,92,0.24)';
    ctx.lineWidth = bw * (isGhost ? 2.3 : 2.5); ctx.stroke();
    ctx.strokeStyle = isActive ? (isFuel ? '#7dffca' : '#ffcb47') : 'rgba(242,188,98,0.52)';
    ctx.lineWidth = bw; ctx.stroke();
    if (isActive) { ctx.strokeStyle = isFuel ? '#e8fff6' : '#fff7cf'; ctx.lineWidth = Math.max(1.6, bw * 0.34); ctx.stroke(); }

    const topR = !isGhost ? proj.project(ring.x, ring.y + ring.r + 9, ring.z, 2.5) : null;
    if (topR && (isActive || dist < 1100)) {
      const tag = isFuel ? `FUEL #${ring.number} · ${Math.round(dist)}m` : isActive ? `RING ${ring.number} · ${Math.round(dist)}m` : `#${ring.number}`;
      ctx.font = (isActive ? '700 13px ' : '600 11px ') + '"Segoe UI", system-ui, sans-serif';
      const tw = ctx.measureText(tag).width + 16, th = isActive ? 22 : 18;
      let bx = topR.sx - tw * 0.5, by = topR.sy - th - 4;
      const hudRects = FL.getHudExclusionRects ? FL.getHudExclusionRects(state, proj.w, proj.h) : [];
      const pad = 8;
      const hitHud = (x, y) => {
        if (x < 6 || x + tw > proj.w - 6 || y < 6 || y + th > proj.h - 6) return 'edge';
        for (let i = 0; i < hudRects.length; i++) {
          const r = hudRects[i];
          if (x < r.x2 + pad && x + tw > r.x1 - pad && y < r.y2 + pad && y + th > r.y1 - pad) return r;
        }
        return null;
      };
      let hit = hitHud(bx, by);
      let drawTag = !hit;
      if (hit && isActive) {
        const cands = [];
        if (hit !== 'edge') {
          cands.push([bx, hit.y2 + 10], [bx, hit.y1 - th - 10], [hit.x1 - tw - 10, by], [hit.x2 + 10, by]);
        }
        const botR = proj.project(ring.x, ring.y - ring.r - 9, ring.z, 2.5);
        if (botR) cands.push([botR.sx - tw * 0.5, botR.sy + 6]);
        for (let c = 0; c < cands.length; c++) {
          if (!hitHud(cands[c][0], cands[c][1])) {
            bx = cands[c][0];
            by = cands[c][1];
            drawTag = true;
            break;
          }
        }
      }
      if (drawTag) {
        ctx.fillStyle = isActive ? 'rgba(18,22,34,0.78)' : 'rgba(20,24,34,0.52)';
        ctx.strokeStyle = isActive ? (isFuel ? '#7dffca' : '#ffd260') : 'rgba(255,210,128,0.45)';
        ctx.lineWidth = 1.4; ctx.beginPath(); ctx.roundRect(bx, by, tw, th, 6); ctx.fill(); ctx.stroke();
        ctx.fillStyle = isActive ? (isFuel ? '#baffdf' : '#ffea9c') : 'rgba(255,232,185,0.78)';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(tag, bx + tw * 0.5, by + th * 0.5 + 0.5);
      }
    }
    ctx.restore();
  }

  function drawContrails(ctx, proj, state) {
    const tr = state.contrails;
    if (tr.length < 2) return;
    ctx.save(); ctx.lineCap = 'round';
    for (let i = 1; i < tr.length; i++) {
      const a = tr[i - 1], b = tr[i], fade = clamp(1 - b.age / 1.75, 0, 1) * b.alpha;
      if (fade <= 0.02) continue;
      const col = `rgba(255,248,234,${(fade * 0.56).toFixed(3)})`;
      for (const [ax, ay, az, bx, by, bz] of [[a.lx, a.ly, a.lz, b.lx, b.ly, b.lz], [a.rx, a.ry, a.rz, b.rx, b.ry, b.rz]]) {
        const pa = proj.project(ax, ay, az, 2), pb = proj.project(bx, by, bz, 2);
        if (!pa || !pb) continue;
        ctx.strokeStyle = col; ctx.lineWidth = clamp(pb.scale * (0.65 + b.age * 1.15), 1.2, 8);
        ctx.beginPath(); ctx.moveTo(pa.sx, pa.sy); ctx.lineTo(pb.sx, pb.sy); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawGroundShadow(ctx, proj, state, world) {
    const p = state.plane, gh = world.heightAt(p.x, p.z);
    if (gh < 0.2) return;
    const agl = Math.max(0, p.y - gh);
    if (agl > 110) return;
    const sp = proj.project(p.x, gh + 0.35, p.z, 2);
    if (!sp) return;
    const t = clamp(1 - agl / 110, 0, 1), rx = clamp(sp.scale * (7.2 + agl * 0.09), 5, 95);
    ctx.fillStyle = `rgba(18,24,28,${(0.42 * t * t).toFixed(3)})`;
    ctx.beginPath(); ctx.ellipse(sp.sx, sp.sy, rx, rx * 0.36, -proj.roll, 0, Math.PI * 2); ctx.fill();
  }

  function drawParticles(ctx, proj, state) {
    const pts = state.particles;
    if (!pts.length) return;
    ctx.save();
    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i], pr = proj.project(pt.x, pt.y, pt.z, 2);
      if (!pr) continue;
      const frac = clamp(pt.life / pt.maxLife, 0, 1);
      if (pt.kind === 'spark') {
        const r = clamp(pt.size * pr.scale * 0.14, 1.3, 4.6);
        const alpha = frac * (pt.fade != null ? pt.fade : 1);
        ctx.globalAlpha = alpha;
        // Soft golden spark glow dot
        const g = ctx.createRadialGradient(pr.sx, pr.sy, 0, pr.sx, pr.sy, r * 2.5);
        g.addColorStop(0, '#fff9df');
        g.addColorStop(0.35, pt.color);
        g.addColorStop(1, 'rgba(255,190,64,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(pr.sx, pr.sy, r * 2.5, 0, Math.PI * 2); ctx.fill();
        // Crisp warm-gold pinpoint core
        ctx.fillStyle = '#fff8dc';
        ctx.beginPath(); ctx.arc(pr.sx, pr.sy, r * 0.52, 0, Math.PI * 2); ctx.fill();
        // Subtle tiny 4-point glint on select brighter sparks
        if (pt.glint) {
          const arm = r * 2.1;
          ctx.strokeStyle = 'rgba(255,248,214,0.82)';
          ctx.lineWidth = Math.max(0.8, r * 0.22);
          ctx.beginPath();
          ctx.moveTo(pr.sx - arm, pr.sy); ctx.lineTo(pr.sx + arm, pr.sy);
          ctx.moveTo(pr.sx, pr.sy - arm); ctx.lineTo(pr.sx, pr.sy + arm);
          ctx.stroke();
        }
      } else {
        const dr = clamp(pt.size * pr.scale * 0.22, 1.8, 16);
        ctx.globalAlpha = frac * (pt.alpha != null ? pt.alpha : 0.36);
        const g = ctx.createRadialGradient(pr.sx, pr.sy, 0, pr.sx, pr.sy, dr * 1.6);
        g.addColorStop(0, 'rgba(238,220,192,0.85)');
        g.addColorStop(1, 'rgba(226,204,174,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(pr.sx, pr.sy, dr * 1.6, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawBirdsAndWisps(ctx, proj, world, state) {
    ctx.save();
    ctx.strokeStyle = 'rgba(42,34,48,0.72)'; ctx.lineCap = 'round';
    const t = state.time;
    for (let i = 0; i < world.birds.length; i++) {
      const b = world.birds[i], ang = b.phase + t * b.speed;
      const pr = proj.project(b.cx + Math.cos(ang) * b.orbitR, b.cy + Math.sin(ang * 2) * 4, b.cz + Math.sin(ang) * b.orbitR, 15);
      if (!pr || pr.cz > 1650) continue;
      const sp = clamp(b.span * pr.scale * 1.35, 2.2, 11), fl = Math.sin(t * 7.5 + b.flapPhase) * sp * 0.42;
      ctx.lineWidth = Math.max(1.1, sp * 0.19);
      ctx.beginPath(); ctx.moveTo(pr.sx - sp, pr.sy + fl); ctx.quadraticCurveTo(pr.sx - sp * 0.4, pr.sy - sp * 0.35, pr.sx, pr.sy);
      ctx.quadraticCurveTo(pr.sx + sp * 0.4, pr.sy - sp * 0.35, pr.sx + sp, pr.sy + fl); ctx.stroke();
    }
    ctx.restore();
  }

  function drawWisps(ctx, proj, state) {
    for (let i = 0; i < state.wisps.length; i++) {
      const w = state.wisps[i], p = proj.project(w.x, w.y, w.z, 6);
      if (!p || p.cz > 240) continue;
      const nf = clamp((p.cz - 8) / 30, 0, 1) * clamp(1 - p.cz / 240, 0, 1);
      ctx.fillStyle = `rgba(255,232,206,${(w.alpha * nf).toFixed(3)})`;
      ctx.beginPath(); ctx.ellipse(p.sx, p.sy, w.rx * p.scale, w.ry * p.scale, -proj.roll, 0, Math.PI * 2); ctx.fill();
    }
  }

  function renderWorld(ctx, state, world, w, h) {
    const proj = createCameraBasis(state, w, h);
    const route = state.route, sunDir = world.getSunDirection(route), fogD = route.fogDensity, fogRGB = route.fogColor;
    drawSkyAndSea(ctx, proj, state, sunDir);

    const drawList = [], fovSlope = (w * 0.56) / proj.focal;
    const pushIf = (type, x, y, z, bias, obj, maxD, pad, extra) => {
      const cc = proj.toCam(x, y, z);
      if (cc.z < (extra && extra.minZ != null ? extra.minZ : 4) || cc.z > (maxD || 2200)) return;
      if (pad != null && Math.abs(cc.x) > Math.max(60, cc.z * fovSlope + pad)) return;
      const item = { type, d: cc.z - (bias || 0), obj };
      if (extra) Object.assign(item, extra);
      drawList.push(item);
    };

    const rw = world.runway;
    const rwCam = proj.toCam(rw.x, rw.elevation, rw.zCenter);
    const rwVisible = rwCam.z > -320 && rwCam.z < 2400;
    const rwStartZ = rwVisible ? proj.toCam(rw.x, rw.elevation, rw.zStart).z : 0;
    const rwEndZ = rwVisible ? proj.toCam(rw.x, rw.elevation, rw.zEnd).z : 0;
    const rwSortD = rwVisible ? Math.max(rwCam.z, rwStartZ, rwEndZ) + 12 : 0;

    for (let i = 0; i < world.triangles.length; i++) {
      const tr = world.triangles[i];
      const cc = proj.toCam(tr.cx, tr.cy, tr.cz);
      if (cc.z < -40 || cc.z > 2900) continue;
      if (Math.abs(cc.x) > Math.max(60, cc.z * fovSlope + 85)) continue;
      const isApron =
        rwVisible &&
        Math.abs(tr.cx - rw.x) < 82 &&
        tr.cz > rw.zStart - 55 &&
        tr.cz < rw.zEnd + 55 &&
        tr.cy <= rw.elevation + 5.0;
      drawList.push({ type: 'tri', d: isApron ? rwSortD + 2 : cc.z, obj: tr });
    }
    for (let i = 0; i < world.riverQuads.length; i++) {
      const rq = world.riverQuads[i];
      pushIf('river', rq.cx, rq.cy, rq.cz, 22, rq, 2200, 55, { minZ: -20 });
    }
    pushIf('bridge', 225, 11, 340, 26, null, 1600, null);

    if (rwVisible) drawList.push({ type: 'runway', d: rwSortD });
    pushIf('hangar', rw.hangar.x, rw.elevation + 8, rw.hangar.z, 28, null, 2000, null);
    pushIf('tower', rw.tower.x, rw.elevation + 10, rw.tower.z, 28, null, 2000, null);
    pushIf('windsock', rw.windsock.x, rw.elevation + 6, rw.windsock.z, 30, null, 1500, null);

    const lh = world.lighthouse;
    pushIf('lighthouse', lh.x, lh.baseY + lh.height * 0.5, lh.z, 32, lh, 2500, null);
    for (let i = 0; i < world.houses.length; i++) { const hs = world.houses[i]; pushIf('house', hs.x, hs.y + hs.h * 0.5, hs.z, 26, hs, 1950, 45); }
    for (let i = 0; i < world.trees.length; i++) { const tr = world.trees[i]; pushIf('tree', tr.x, tr.y + tr.h * 0.5, tr.z, 24, tr, 1750, 40); }
    for (let i = 0; i < world.boats.length; i++) { const bt = world.boats[i]; pushIf('boat', bt.x, 4, bt.z, 15, bt, 1650, 35); }
    for (let i = 0; i < world.clouds.length; i++) { const cl = world.clouds[i]; pushIf('cloud', cl.x, cl.y, cl.z, 0, cl, 2700, 220, { minZ: 18 }); }

    for (let i = state.activeRingIndex; i < state.rings.length && i <= state.activeRingIndex + 3; i++) {
      const rg = state.rings[i];
      if (rg.cleared) continue;
      const dist = Math.hypot(rg.x - state.plane.x, rg.y - state.plane.y, rg.z - state.plane.z);
      pushIf('ring', rg.x, rg.y, rg.z, 0, rg, 2600, null, { minZ: 3, isActive: i === state.activeRingIndex, dist });
    }
    if (state.cameraMode === 'chase') {
      pushIf('plane', state.plane.x, state.plane.y, state.plane.z, 2, null, 400, null, { minZ: 2 });
    }

    drawList.sort((a, b) => b.d - a.d);
    drawBirdsAndWisps(ctx, proj, world, state);

    for (let i = 0; i < drawList.length; i++) {
      const it = drawList[i], fogAmt = clamp(1 - Math.exp(-Math.max(0, it.d) * fogD), 0, 0.88);
      if (it.type === 'tri') {
        const t = it.obj;
        const p0 = proj.toCam(t.x0, t.y0, t.z0), p1 = proj.toCam(t.x1, t.y1, t.z1), p2 = proj.toCam(t.x2, t.y2, t.z2);
        if (p0.z < 2 && p1.z < 2 && p2.z < 2) continue;
        const cl = clipPolyNear([p0, p1, p2], 2.0);
        if (cl.length < 3) continue;
        const nd = clamp(t.nx * sunDir.x + t.ny * sunDir.y + t.nz * sunDir.z, 0, 1), lit = 0.56 + nd * 0.62;
        const fill = fogCol(clamp(t.br * lit + nd * 24, 0, 255), clamp(t.bg * lit + nd * 10, 0, 255), clamp(t.bb * (0.58 + nd * 0.44) + (1 - nd) * 14, 0, 255), fogRGB, fogAmt);
        ctx.beginPath();
        for (let k = 0; k < cl.length; k++) { const s = proj.projectCam(cl[k]); if (k === 0) ctx.moveTo(s.sx, s.sy); else ctx.lineTo(s.sx, s.sy); }
        ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = fill; ctx.lineWidth = 0.9; ctx.stroke();
      } else if (it.type === 'river') {
        const rq = it.obj;
        drawWorldPoly(ctx, proj, [[rq.x0, rq.y0, rq.z0], [rq.x1, rq.y1, rq.z1], [rq.x2, rq.y2, rq.z2], [rq.x3, rq.y3, rq.z3]], fogCol(44, 134, 158, fogRGB, fogAmt * 0.85), fogCol(186, 224, 212, fogRGB, fogAmt * 0.7, 0.35), 0.9);
      } else if (it.type === 'bridge') {
        drawRectXZ(ctx, proj, 203, 247, 11.2, 335, 345, fogCol(182, 168, 146, fogRGB, fogAmt), '#6b5d4c', 1);
      } else if (it.type === 'runway') { drawRunway(ctx, proj, state, world, fogAmt); drawGroundShadow(ctx, proj, state, world); }
      else if (it.type === 'hangar') drawHangar(ctx, proj, rw, state, fogAmt);
      else if (it.type === 'tower') drawControlHut(ctx, proj, rw, state, fogAmt);
      else if (it.type === 'windsock') drawWindsock(ctx, proj, rw, state);
      else if (it.type === 'lighthouse') drawLighthouse(ctx, proj, lh, state, fogAmt);
      else if (it.type === 'house') drawHouse(ctx, proj, it.obj, fogAmt);
      else if (it.type === 'tree') drawPineTree(ctx, proj, it.obj, state, fogAmt);
      else if (it.type === 'boat') drawBoat(ctx, proj, it.obj, state, fogAmt);
      else if (it.type === 'cloud') drawCloud(ctx, proj, it.obj, state, fogAmt);
      else if (it.type === 'ring') drawTargetRing(ctx, proj, it.obj, it.isActive, it.dist, state);
      else if (it.type === 'plane') {
        if (state.shotRingGhost) drawTargetRing(ctx, proj, state.shotRingGhost, true, 12, state);
        if (!world.isOnRunway(state.plane.x, state.plane.z, 12)) drawGroundShadow(ctx, proj, state, world);
        drawContrails(ctx, proj, state);
        if (FL.drawChaseAircraft) FL.drawChaseAircraft(ctx, proj, state);
      }
    }

    drawParticles(ctx, proj, state);
    drawWisps(ctx, proj, state);

    // Subtle film-warm color grade & soft edge vignette
    const ww = ctx.createLinearGradient(0, 0, 0, h);
    ww.addColorStop(0, 'rgba(255,194,138,0.05)'); ww.addColorStop(0.55, 'rgba(255,176,118,0.03)'); ww.addColorStop(1, 'rgba(32,22,42,0.12)');
    ctx.fillStyle = ww; ctx.fillRect(0, 0, w, h);
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, h * 0.34, w * 0.5, h * 0.5, w * 0.68);
    vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(18,12,24,0.32)');
    ctx.fillStyle = vig; ctx.fillRect(0, 0, w, h);
    return proj;
  }

  FL.createCameraBasis = createCameraBasis;
  FL.renderWorld = renderWorld;
})();
