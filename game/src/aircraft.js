(function () {
  'use strict';

  const FL = (globalThis.Foglight = globalThis.Foglight || {});

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  // Transform aircraft-local coordinates (lx=right, ly=up, lz=forward) into world coordinates
  function makePlaneTransform(p) {
    const sinH = Math.sin(p.heading);
    const cosH = Math.cos(p.heading);
    const sinP = Math.sin(p.pitch);
    const cosP = Math.cos(p.pitch);
    const sinR = Math.sin(p.roll);
    const cosR = Math.cos(p.roll);

    // Forward basis
    const fx = sinH * cosP;
    const fy = sinP;
    const fz = cosH * cosP;

    // Unrolled right & up
    const r0x = cosH;
    const r0y = 0;
    const r0z = -sinH;

    const u1x = -sinH * sinP;
    const u1y = cosP;
    const u1z = -cosH * sinP;

    // Roll right-wing down when roll > 0
    const rx = cosR * r0x - sinR * u1x;
    const ry = cosR * r0y - sinR * u1y;
    const rz = cosR * r0z - sinR * u1z;

    const ux = sinR * r0x + cosR * u1x;
    const uy = sinR * r0y + cosR * u1y;
    const uz = sinR * r0z + cosR * u1z;

    const MODEL_SCALE = 0.66;
    return function toWorld(lx, ly, lz) {
      const sx = lx * MODEL_SCALE;
      const sy = ly * MODEL_SCALE;
      const sz = lz * MODEL_SCALE;
      return [
        p.x + rx * sx + ux * sy + fx * sz,
        p.y + ry * sx + uy * sy + fy * sz,
        p.z + rz * sx + uz * sy + fz * sz
      ];
    };
  }

  function drawChaseAircraft(ctx, proj, state) {
    const p = state.plane;
    const toWorld = makePlaneTransform(p);

    // Project a local 3D point through the active camera
    function pt(lx, ly, lz) {
      const w = toWorld(lx, ly, lz);
      return proj.project(w[0], w[1], w[2], 1.2);
    }

    // Collect aircraft polygons so fuselage, wings, struts, gear, tail & prop depth-sort cleanly
    const faces = [];

    function addPoly(localPts, fill, stroke, lineWidth, depthBias) {
      const sp = [];
      let avgZ = 0;
      for (let i = 0; i < localPts.length; i++) {
        const q = pt(localPts[i][0], localPts[i][1], localPts[i][2]);
        if (!q) return;
        sp.push(q);
        avgZ += q.cz;
      }
      avgZ = avgZ / sp.length + (depthBias || 0);
      faces.push({ kind: 'poly', d: avgZ, sp, fill, stroke, lineWidth: lineWidth || 0.9 });
    }

    function addLine(a, b, stroke, widthFactor, depthBias) {
      const pa = pt(a[0], a[1], a[2]);
      const pb = pt(b[0], b[1], b[2]);
      if (!pa || !pb) return;
      faces.push({
        kind: 'line',
        d: (pa.cz + pb.cz) * 0.5 + (depthBias || 0),
        pa, pb, stroke,
        lw: Math.max(1.4, ((pa.scale + pb.scale) * 0.5) * (widthFactor || 0.14))
      });
    }

    function addWheel(lx, ly, lz, rad) {
      const c = pt(lx, ly, lz);
      if (!c) return;
      faces.push({ kind: 'wheel', d: c.cz, c, r: Math.max(2.6, c.scale * rad) });
    }

    // --- 1. LANDING GEAR (visible when gearDown) ---
    if (p.gearDown) {
      for (let s = -1; s <= 1; s += 2) {
        addLine([s * 0.85, -0.5, 1.35], [s * 1.95, -1.75, 1.55], '#393e48', 0.22, 0.2);
        addLine([s * 0.85, -0.5, 0.45], [s * 1.95, -1.75, 1.55], '#2f343d', 0.16, 0.25);
        addWheel(s * 2.02, -1.85, 1.55, 0.54);
      }
      // Tailwheel
      addLine([0, -0.15, -4.95], [0, -0.92, -5.15], '#393e48', 0.14, 0.2);
      addWheel(0, -0.96, -5.18, 0.24);
    }

    // --- 2. FUSELAGE (sculpted multi-section cream & vermilion mailplane body) ---
    // Sections: [z, halfW, yTop, yBot]
    const secs = [
      [4.55, 0.62, 0.46, -0.52],  // nose cowling front
      [3.15, 0.92, 0.78, -0.74],  // engine cowling rear
      [1.75, 1.02, 1.32, -0.82],  // cabin front
      [-0.55, 0.96, 1.24, -0.72], // cabin rear
      [-3.15, 0.54, 0.76, -0.32], // tail boom mid
      [-5.65, 0.20, 0.52, -0.05]  // tail tip
    ];

    for (let i = 0; i < secs.length - 1; i++) {
      const a = secs[i];
      const b = secs[i + 1];
      const isCowl = i === 0;
      const topCol = isCowl ? '#d64536' : '#f7ecd8';
      const botCol = isCowl ? '#632624' : '#857c76';
      const sideUpper = isCowl ? '#c93c2e' : '#f0e2c8';
      const sideLower = isCowl ? '#8a2d26' : '#b7a994';

      // Top deck
      addPoly(
        [[-a[1] * 0.78, a[2], a[0]], [a[1] * 0.78, a[2], a[0]], [b[1] * 0.78, b[2], b[0]], [-b[1] * 0.78, b[2], b[0]]],
        topCol, '#d4c3a7', 0.7
      );
      // Belly
      addPoly(
        [[-a[1] * 0.72, a[3], a[0]], [a[1] * 0.72, a[3], a[0]], [b[1] * 0.72, b[3], b[0]], [-b[1] * 0.72, b[3], b[0]]],
        botCol, '#5b5450', 0.6
      );
      // Left & Right fuselage sides (upper cream, crimson mail stripe, lower shaded)
      for (let s = -1; s <= 1; s += 2) {
        const ax = s * a[1];
        const bx = s * b[1];
        const ayMid = (a[2] + a[3]) * 0.5 + 0.08;
        const byMid = (b[2] + b[3]) * 0.5 + 0.06;
        const shadeLit = s > 0;
        addPoly(
          [[ax * 0.78, a[2], a[0]], [ax, ayMid, a[0]], [bx, byMid, b[0]], [bx * 0.78, b[2], b[0]]],
          shadeLit ? sideUpper : '#dfd0b6', '#b8a58b', 0.6
        );
        addPoly(
          [[ax, ayMid, a[0]], [ax * 0.72, a[3], a[0]], [bx * 0.72, b[3], b[0]], [bx, byMid, b[0]]],
          shadeLit ? sideLower : '#9d9184', '#7f746a', 0.5
        );
        // Painted vermilion-crimson airmail stripe along side
        if (i >= 1) {
          addPoly(
            [
              [ax * 1.01, ayMid + 0.14, a[0]],
              [ax * 1.01, ayMid - 0.12, a[0]],
              [bx * 1.01, byMid - 0.08, b[0]],
              [bx * 1.01, byMid + 0.10, b[0]]
            ],
            '#d83f31', null, 0, -0.05
          );
        }
      }
    }

    // Rear cabin window (dark teal glass with warm golden rim glint)
    addPoly(
      [[-0.74, 1.18, -0.52], [0.74, 1.18, -0.52], [0.64, 0.76, -1.35], [-0.64, 0.76, -1.35]],
      '#284052', '#ffe0a4', 1.0, -0.08
    );
    // Side cabin windows
    for (let s = -1; s <= 1; s += 2) {
      addPoly(
        [[s * 1.01, 1.12, 1.45], [s * 1.01, 0.62, 1.45], [s * 0.99, 0.62, -0.35], [s * 0.99, 1.08, -0.35]],
        '#294559', '#d8c5a4', 0.8, -0.08
      );
    }

    // Brass nose cap
    addPoly(
      [[-0.45, 0.35, 4.6], [0.45, 0.35, 4.6], [0.45, -0.38, 4.6], [-0.45, -0.38, 4.6]],
      '#d49d4b', '#8d6224', 0.8
    );

    // --- 3. HIGH WING WITH STRUTS, VERMILION WINGTIPS & MOVING FLAPS ---
    const wingY = 1.38;
    const dihedral = 0.34;
    const flapDrop = p.flaps * 0.28;
    const aileronDef = p.aileron * 0.22;

    for (let s = -1; s <= 1; s += 2) {
      const innerX = s * 0.7;
      const midX = s * 6.45;
      const tipX = s * 8.45;
      const midY = wingY + dihedral * 0.72;
      const tipY = wingY + dihedral;

      // Main cream wing panel
      addPoly(
        [
          [innerX, wingY, 1.75],
          [midX, midY, 1.55],
          [midX, midY - 0.04, -0.78],
          [innerX, wingY - 0.04, -0.92]
        ],
        s > 0 ? '#faf0dc' : '#eedec2', '#c8b496', 0.9
      );
      // Crimson painted outer wingtip panel
      addPoly(
        [
          [midX, midY, 1.55],
          [tipX, tipY, 1.28],
          [tipX, tipY - 0.04, -0.58],
          [midX, midY - 0.04, -0.78]
        ],
        s > 0 ? '#df4535' : '#c6382b', '#8f261e', 0.9
      );
      // Gold mail trim band next to crimson tip
      addPoly(
        [
          [s * 5.95, midY - 0.02, 1.57],
          [midX, midY, 1.55],
          [midX, midY - 0.03, -0.78],
          [s * 5.95, midY - 0.05, -0.80]
        ],
        '#efb84b', null, 0, -0.04
      );
      // Trailing-edge inboard flap (visibly droops when flaps deployed!)
      addPoly(
        [
          [s * 0.95, wingY - 0.04, -0.92],
          [s * 3.85, wingY + dihedral * 0.42 - 0.04, -0.86],
          [s * 3.85, wingY + dihedral * 0.42 - 0.14 - flapDrop, -1.42],
          [s * 0.95, wingY - 0.14 - flapDrop, -1.48]
        ],
        p.flaps > 0 ? '#d98a42' : '#dfd0b4', '#9e8c72', 0.8
      );
      // Outboard aileron (deflects with roll input)
      const aDef = s * aileronDef;
      addPoly(
        [
          [s * 4.0, wingY + dihedral * 0.45 - 0.04, -0.85],
          [s * 6.35, midY - 0.04, -0.79],
          [s * 6.35, midY - 0.08 + aDef, -1.26],
          [s * 4.0, wingY + dihedral * 0.45 - 0.08 + aDef, -1.32]
        ],
        '#e5d5b9', '#9e8c72', 0.7
      );
      // Wing-to-fuselage V-struts
      addLine([s * 0.95, -0.58, 0.85], [s * 4.25, wingY + dihedral * 0.48 - 0.06, 1.05], '#584e48', 0.18, 0.12);
      addLine([s * 0.95, -0.58, 0.05], [s * 4.25, wingY + dihedral * 0.48 - 0.06, -0.22], '#4b433e', 0.16, 0.14);
    }

    // Wing center carry-through roof cap
    addPoly(
      [[-0.85, wingY + 0.05, 1.75], [0.85, wingY + 0.05, 1.75], [0.85, wingY + 0.03, -0.92], [-0.85, wingY + 0.03, -0.92]],
      '#f5e8cf', '#c8b496', 0.8
    );

    // --- 4. TAILPLANE (HORIZONTAL STABILIZER + VERTICAL FIN WITH STRIPE) ---
    const elevDef = -p.elevator * 0.25;
    for (let s = -1; s <= 1; s += 2) {
      addPoly(
        [
          [s * 0.2, 0.56, -4.35],
          [s * 3.1, 0.56, -4.75],
          [s * 3.1, 0.54, -5.62],
          [s * 0.2, 0.54, -5.68]
        ],
        s > 0 ? '#f6ead4' : '#e6d5b8', '#b8a68a', 0.8
      );
      // Crimson stabilizer tips
      addPoly(
        [
          [s * 2.4, 0.57, -4.66],
          [s * 3.15, 0.57, -4.76],
          [s * 3.15, 0.55, -5.62],
          [s * 2.4, 0.55, -5.64]
        ],
        '#da4233', '#8d241c', 0.7, -0.02
      );
      // Elevator trailing flap
      addPoly(
        [
          [s * 0.26, 0.54, -5.68],
          [s * 2.95, 0.54, -5.62],
          [s * 2.95, 0.52 + elevDef, -6.12],
          [s * 0.26, 0.52 + elevDef, -6.18]
        ],
        '#dfd0b5', '#9e8c72', 0.65
      );
    }

    // Vertical tail fin with bold painted vermilion & gold mail stripe
    const rudX = p.rudder * 0.24;
    addPoly(
      [
        [0, 0.55, -3.75],
        [0, 2.75, -5.18],
        [rudX, 2.68, -6.05],
        [rudX, 0.45, -5.85]
      ],
      '#f6ead4', '#bda88b', 0.95, -0.06
    );
    // Painted red diagonal tail stripe
    addPoly(
      [
        [0.03, 1.38, -4.32],
        [0.03, 2.25, -4.88],
        [rudX + 0.03, 2.15, -5.98],
        [rudX + 0.03, 1.30, -5.92]
      ],
      '#db3f31', null, 0, -0.10
    );
    // Gold pinstripe below red band
    addPoly(
      [
        [0.04, 1.24, -4.22],
        [0.04, 1.40, -4.33],
        [rudX + 0.04, 1.32, -5.92],
        [rudX + 0.04, 1.14, -5.90]
      ],
      '#f1be50', null, 0, -0.11
    );

    // --- 5. SPINNING PROPELLER BLUR DISC (ahead of nose) ---
    const propCenter = pt(0, -0.02, 5.05);
    if (propCenter) {
      faces.push({ kind: 'prop', d: propCenter.cz, c: propCenter });
    }

    // Sort faces back-to-front so every part of the aircraft occludes properly
    faces.sort((a, b) => b.d - a.d);

    ctx.save();
    for (let i = 0; i < faces.length; i++) {
      const f = faces[i];
      if (f.kind === 'poly') {
        ctx.beginPath();
        for (let k = 0; k < f.sp.length; k++) {
          if (k === 0) ctx.moveTo(f.sp[k].sx, f.sp[k].sy);
          else ctx.lineTo(f.sp[k].sx, f.sp[k].sy);
        }
        ctx.closePath();
        ctx.fillStyle = f.fill;
        ctx.fill();
        if (f.stroke) {
          ctx.strokeStyle = f.stroke;
          ctx.lineWidth = f.lineWidth;
          ctx.stroke();
        }
      } else if (f.kind === 'line') {
        ctx.strokeStyle = f.stroke;
        ctx.lineWidth = f.lw;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(f.pa.sx, f.pa.sy);
        ctx.lineTo(f.pb.sx, f.pb.sy);
        ctx.stroke();
      } else if (f.kind === 'wheel') {
        ctx.fillStyle = '#23262c';
        ctx.beginPath();
        ctx.arc(f.c.sx, f.c.sy, f.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#cf9950';
        ctx.beginPath();
        ctx.arc(f.c.sx, f.c.sy, f.r * 0.42, 0, Math.PI * 2);
        ctx.fill();
      } else if (f.kind === 'prop') {
        const pr = Math.max(8, f.c.scale * 2.25);
        const slowProp = p.onGround && p.throttle < 0.22 && p.speed < 12;
        if (slowProp) {
          // Parked or idling on runway: crisp visible blades with minimal blur
          if (p.speed > 1.5 || p.throttle > 0.03) {
            ctx.fillStyle = 'rgba(220, 206, 186, 0.10)';
            ctx.beginPath();
            ctx.arc(f.c.sx, f.c.sy, pr * 0.92, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.lineCap = 'round';
          for (let b = 0; b < 3; b++) {
            const ang = p.propAngle + (b * Math.PI * 2) / 3;
            const ex = f.c.sx + Math.cos(ang) * pr * 0.94;
            const ey = f.c.sy + Math.sin(ang) * pr * 0.94;
            ctx.strokeStyle = '#332924';
            ctx.lineWidth = Math.max(2.0, pr * 0.12);
            ctx.beginPath();
            ctx.moveTo(f.c.sx, f.c.sy);
            ctx.lineTo(ex, ey);
            ctx.stroke();
            // Warm yellow warning tips
            ctx.strokeStyle = '#f2c152';
            ctx.lineWidth = Math.max(1.8, pr * 0.11);
            ctx.beginPath();
            ctx.moveTo(f.c.sx + Math.cos(ang) * pr * 0.78, f.c.sy + Math.sin(ang) * pr * 0.78);
            ctx.lineTo(ex, ey);
            ctx.stroke();
          }
        } else {
          // Translucent spinning propeller blur disc
          const pg = ctx.createRadialGradient(f.c.sx, f.c.sy, pr * 0.12, f.c.sx, f.c.sy, pr);
          pg.addColorStop(0, 'rgba(255, 244, 214, 0.55)');
          pg.addColorStop(0.55, 'rgba(235, 224, 206, 0.26)');
          pg.addColorStop(0.86, 'rgba(255, 212, 132, 0.34)');
          pg.addColorStop(1, 'rgba(255, 232, 180, 0)');
          ctx.fillStyle = pg;
          ctx.beginPath();
          ctx.arc(f.c.sx, f.c.sy, pr, 0, Math.PI * 2);
          ctx.fill();

          // Spinning blade blur streaks
          ctx.strokeStyle = 'rgba(255, 248, 226, 0.42)';
          ctx.lineWidth = Math.max(1.5, pr * 0.11);
          for (let b = 0; b < 3; b++) {
            const ang = p.propAngle + (b * Math.PI * 2) / 3;
            ctx.beginPath();
            ctx.moveTo(f.c.sx, f.c.sy);
            ctx.lineTo(f.c.sx + Math.cos(ang) * pr * 0.92, f.c.sy + Math.sin(ang) * pr * 0.92);
            ctx.stroke();
          }
        }
        // Brass spinner hub
        ctx.fillStyle = '#d49a45';
        ctx.beginPath();
        ctx.arc(f.c.sx, f.c.sy, pr * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // --- 6. LIT NAVIGATION LIGHTS (Red Port, Green Starboard, White Tail Strobe) ---
    const navLights = [
      { pos: [-8.55, wingY + dihedral, 0.85], core: '#ff4d45', halo: 'rgba(255, 68, 56, 0.65)', r: 1.0 },
      { pos: [8.55, wingY + dihedral, 0.85], core: '#52ff98', halo: 'rgba(66, 255, 146, 0.62)', r: 1.0 },
      { pos: [0, 2.78, -5.65], core: '#fffdf2', halo: 'rgba(255, 246, 204, 0.72)', r: 0.9 + 0.35 * Math.sin(state.time * 7.2) }
    ];
    for (let i = 0; i < navLights.length; i++) {
      const nl = navLights[i];
      const sp = pt(nl.pos[0], nl.pos[1], nl.pos[2]);
      if (!sp) continue;
      const rad = clamp(sp.scale * 0.45 * nl.r, 3.2, 11);
      const hg = ctx.createRadialGradient(sp.sx, sp.sy, 0.5, sp.sx, sp.sy, rad * 2.6);
      hg.addColorStop(0, nl.core);
      hg.addColorStop(0.35, nl.halo);
      hg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(sp.sx, sp.sy, rad * 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(sp.sx, sp.sy, rad * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // =========================================================================
  // COCKPIT VIEW: WINDSCREEN PILLARS + ILLUMINATED ROUND DIAL INSTRUMENT PANEL
  // =========================================================================

  function drawGaugeBezel(ctx, cx, cy, r, title) {
    // Outer brass-trimmed dark gunmetal bezel
    const outer = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    outer.addColorStop(0, '#4c433c');
    outer.addColorStop(0.5, '#1b1d24');
    outer.addColorStop(1, '#36322e');
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
    ctx.fill();

    // Warm golden rim accent ring
    ctx.strokeStyle = 'rgba(232, 178, 96, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 2.5, 0, Math.PI * 2);
    ctx.stroke();

    // Deep backlit charcoal dial face with warm amber glow
    const face = ctx.createRadialGradient(cx, cy - r * 0.15, r * 0.1, cx, cy, r);
    face.addColorStop(0, '#272420');
    face.addColorStop(0.7, '#16161b');
    face.addColorStop(1, '#0d0e13');
    ctx.fillStyle = face;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Subtle warm instrument backlight halo
    const glow = ctx.createRadialGradient(cx, cy, r * 0.25, cx, cy, r);
    glow.addColorStop(0, 'rgba(255, 192, 92, 0.12)');
    glow.addColorStop(1, 'rgba(255, 160, 68, 0.02)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Label
    if (title) {
      ctx.fillStyle = '#e7c58a';
      ctx.font = '700 ' + Math.round(r * 0.19) + 'px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(title, cx, cy + r * 0.44);
    }
  }

  function drawNeedle(ctx, cx, cy, ang, len, tail, color, width) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.strokeStyle = color || '#ffdf92';
    ctx.lineWidth = width || 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-(tail || len * 0.22), 0);
    ctx.lineTo(len, 0);
    ctx.stroke();

    // Brass center cap
    ctx.fillStyle = '#d9a452';
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(4, width * 1.4), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#241e18';
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(2, width * 0.65), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawAirspeedDial(ctx, cx, cy, r, speedKt) {
    drawGaugeBezel(ctx, cx, cy, r, '');
    const startA = -Math.PI * 0.72;
    const sweep = Math.PI * 1.55;
    const minK = 20;
    const maxK = 150;
    const kToA = (k) => startA + clamp((k - minK) / (maxK - minK), 0, 1) * sweep;

    // Color operating arcs (white flaps, green cruise, yellow caution, red Vne)
    const arcs = [
      [40, 82, 'rgba(244, 240, 224, 0.72)', 4],
      [48, 122, 'rgba(92, 224, 146, 0.78)', 5],
      [122, 142, 'rgba(255, 206, 78, 0.85)', 5],
      [142, 150, 'rgba(255, 86, 70, 0.92)', 6]
    ];
    for (let i = 0; i < arcs.length; i++) {
      ctx.strokeStyle = arcs[i][2];
      ctx.lineWidth = arcs[i][3];
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.84, kToA(arcs[i][0]), kToA(arcs[i][1]));
      ctx.stroke();
    }

    // Ticks & numerals pushed cleanly outward from inner caption zone
    ctx.fillStyle = '#f8e6c0';
    ctx.font = '700 ' + Math.round(r * 0.17) + 'px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let k = 20; k <= 140; k += 10) {
      const a = kToA(k);
      const major = k % 20 === 0;
      const r0 = r * (major ? 0.72 : 0.78);
      const r1 = r * 0.88;
      ctx.strokeStyle = major ? '#ffebc0' : 'rgba(248, 228, 186, 0.55)';
      ctx.lineWidth = major ? 2 : 1.1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();
      if (major) {
        ctx.fillText(String(k), cx + Math.cos(a) * r * 0.58, cy + Math.sin(a) * r * 0.58);
      }
    }

    // Crisp inner captions clear of all tick numerals and center hub
    ctx.fillStyle = '#e7c58a';
    ctx.font = '700 ' + Math.round(r * 0.13) + 'px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('AIRSPEED', cx, cy - r * 0.21);
    ctx.fillText('KT', cx, cy + r * 0.24);

    drawNeedle(ctx, cx, cy, kToA(speedKt), r * 0.76, r * 0.2, '#ffe79e', 3.4);
  }

  function drawHorizonDial(ctx, cx, cy, r, pitch, roll) {
    drawGaugeBezel(ctx, cx, cy, r, '');
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.9, 0, Math.PI * 2);
    ctx.clip();

    ctx.translate(cx, cy);
    ctx.rotate(-roll);
    const pitchPx = clamp(pitch * (r * 1.45), -r * 0.75, r * 0.75);

    // Sky half (warm dusk-cerulean) & Earth half (warm umber)
    const skyG = ctx.createLinearGradient(0, -r, 0, pitchPx);
    skyG.addColorStop(0, '#2c5a8a');
    skyG.addColorStop(1, '#5d9ec4');
    ctx.fillStyle = skyG;
    ctx.fillRect(-r * 1.5, -r * 1.6, r * 3, r * 1.6 + pitchPx);

    const gndG = ctx.createLinearGradient(0, pitchPx, 0, r);
    gndG.addColorStop(0, '#8d5b35');
    gndG.addColorStop(1, '#4c301c');
    ctx.fillStyle = gndG;
    ctx.fillRect(-r * 1.5, pitchPx, r * 3, r * 1.6);

    // Horizon line & pitch ladder rungs
    ctx.strokeStyle = '#fff5d6';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-r, pitchPx);
    ctx.lineTo(r, pitchPx);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 244, 214, 0.8)';
    ctx.lineWidth = 1.5;
    const rungs = [-20, -10, 10, 20];
    for (let i = 0; i < rungs.length; i++) {
      const yy = pitchPx - (rungs[i] * Math.PI / 180) * (r * 1.45);
      const hw = i % 2 === 0 ? r * 0.28 : r * 0.18;
      ctx.beginPath();
      ctx.moveTo(-hw, yy);
      ctx.lineTo(hw, yy);
      ctx.stroke();
    }
    ctx.restore();

    // Bank-angle ticks along top arc
    ctx.strokeStyle = '#ffebc0';
    for (let deg = -60; deg <= 60; deg += 15) {
      const a = -Math.PI * 0.5 + (deg * Math.PI) / 180;
      const major = deg % 30 === 0;
      ctx.lineWidth = major ? 2 : 1.1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * (major ? 0.77 : 0.82), cy + Math.sin(a) * r * (major ? 0.77 : 0.82));
      ctx.lineTo(cx + Math.cos(a) * r * 0.90, cy + Math.sin(a) * r * 0.90);
      ctx.stroke();
    }

    // Fixed yellow gull-wing aircraft reference bar
    ctx.strokeStyle = '#ffcf48';
    ctx.lineWidth = 3.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.44, cy);
    ctx.lineTo(cx - r * 0.14, cy);
    ctx.lineTo(cx - r * 0.08, cy + r * 0.09);
    ctx.moveTo(cx + r * 0.44, cy);
    ctx.lineTo(cx + r * 0.14, cy);
    ctx.lineTo(cx + r * 0.08, cy + r * 0.09);
    ctx.stroke();
    ctx.fillStyle = '#ffcf48';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawAltimeterDial(ctx, cx, cy, r, altFt) {
    drawGaugeBezel(ctx, cx, cy, r, '');
    ctx.fillStyle = '#f8e6c0';
    ctx.font = '700 ' + Math.round(r * 0.18) + 'px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let n = 0; n < 10; n++) {
      const a = -Math.PI * 0.5 + (n / 10) * Math.PI * 2;
      ctx.strokeStyle = '#ffebc0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.74, cy + Math.sin(a) * r * 0.74);
      ctx.lineTo(cx + Math.cos(a) * r * 0.88, cy + Math.sin(a) * r * 0.88);
      ctx.stroke();
      ctx.fillText(String(n), cx + Math.cos(a) * r * 0.59, cy + Math.sin(a) * r * 0.59);

      // Minor 20ft sub-ticks
      for (let sub = 1; sub < 5; sub++) {
        const sa = a + (sub / 50) * Math.PI * 2;
        ctx.strokeStyle = 'rgba(248, 228, 186, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(sa) * r * 0.80, cy + Math.sin(sa) * r * 0.80);
        ctx.lineTo(cx + Math.cos(sa) * r * 0.87, cy + Math.sin(sa) * r * 0.87);
        ctx.stroke();
      }
    }

    // Small crisp digital window inside dial (clear of 9, 0, 1 numerals)
    ctx.fillStyle = '#090b0f';
    ctx.strokeStyle = 'rgba(236, 188, 108, 0.5)';
    ctx.lineWidth = 1;
    ctx.fillRect(cx - r * 0.30, cy - r * 0.31, r * 0.60, r * 0.22);
    ctx.strokeRect(cx - r * 0.30, cy - r * 0.31, r * 0.60, r * 0.22);
    ctx.fillStyle = '#ffd978';
    ctx.font = '700 ' + Math.round(r * 0.175) + 'px ui-monospace, monospace';
    ctx.fillText(String(Math.round(altFt)), cx, cy - r * 0.195);

    // Caption centered cleanly between hub and bottom 4/5/6 numerals
    ctx.fillStyle = '#e7c58a';
    ctx.font = '700 ' + Math.round(r * 0.135) + 'px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('ALT FT', cx, cy + r * 0.24);

    // Thousands hand (shorter, thicker) & Hundreds hand (longer)
    const a1000 = -Math.PI * 0.5 + ((altFt / 10000) % 1) * Math.PI * 2;
    const a100 = -Math.PI * 0.5 + ((altFt / 1000) % 1) * Math.PI * 2;
    drawNeedle(ctx, cx, cy, a1000, r * 0.48, r * 0.14, '#e5b869', 5.0);
    drawNeedle(ctx, cx, cy, a100, r * 0.76, r * 0.2, '#fff0c4', 2.8);
  }

  function drawHeadingDial(ctx, cx, cy, r, headingRad, targetBearingRad) {
    drawGaugeBezel(ctx, cx, cy, r, '');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-headingRad);

    const cardLabels = { 0: 'N', 90: 'E', 180: 'S', 270: 'W', 30: '3', 60: '6', 120: '12', 150: '15', 210: '21', 240: '24', 300: '30', 330: '33' };
    ctx.font = '700 ' + Math.round(r * 0.175) + 'px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let deg = 0; deg < 360; deg += 10) {
      const a = -Math.PI * 0.5 + (deg * Math.PI) / 180;
      const major = deg % 30 === 0;
      ctx.strokeStyle = major ? '#ffebc0' : 'rgba(248, 228, 186, 0.45)';
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * (major ? 0.74 : 0.80), Math.sin(a) * r * (major ? 0.74 : 0.80));
      ctx.lineTo(Math.cos(a) * r * 0.89, Math.sin(a) * r * 0.89);
      ctx.stroke();

      if (cardLabels[deg]) {
        const isCard = deg % 90 === 0;
        ctx.fillStyle = deg === 0 ? '#ff6f52' : isCard ? '#ffd978' : '#f0dec0';
        ctx.save();
        ctx.translate(Math.cos(a) * r * 0.59, Math.sin(a) * r * 0.59);
        ctx.rotate(a + Math.PI * 0.5);
        ctx.fillText(cardLabels[deg], 0, 0);
        ctx.restore();
      }
    }

    // Golden target heading bug on rotating compass ring
    if (targetBearingRad != null) {
      const ba = -Math.PI * 0.5 + targetBearingRad;
      ctx.fillStyle = '#ffcf48';
      ctx.beginPath();
      ctx.arc(Math.cos(ba) * r * 0.86, Math.sin(ba) * r * 0.86, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Fixed lubber triangle at top & center airplane glyph
    ctx.fillStyle = '#ff8c42';
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.72);
    ctx.lineTo(cx - 5, cy - r * 0.92);
    ctx.lineTo(cx + 5, cy - r * 0.92);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#ffcf54';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.26);
    ctx.lineTo(cx, cy + r * 0.24);
    ctx.moveTo(cx - r * 0.28, cy - r * 0.02);
    ctx.lineTo(cx + r * 0.28, cy - r * 0.02);
    ctx.moveTo(cx - r * 0.12, cy + r * 0.18);
    ctx.lineTo(cx + r * 0.12, cy + r * 0.18);
    ctx.stroke();
  }

  function drawVsiDial(ctx, cx, cy, r, vsiFpm) {
    drawGaugeBezel(ctx, cx, cy, r, '');
    const clamped = clamp(vsiFpm / 100, -15, 15);
    // 0 is at PI (9 o'clock), +15 at -PI*0.18, -15 at +PI*0.18
    const vToA = (v) => Math.PI + (v / 15) * (Math.PI * 0.82);

    ctx.fillStyle = '#f8e6c0';
    ctx.font = '700 ' + Math.round(r * 0.175) + 'px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let v = -15; v <= 15; v += 5) {
      const a = vToA(v);
      ctx.strokeStyle = '#ffebc0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.74, cy + Math.sin(a) * r * 0.74);
      ctx.lineTo(cx + Math.cos(a) * r * 0.88, cy + Math.sin(a) * r * 0.88);
      ctx.stroke();
      ctx.fillText(String(Math.abs(v)), cx + Math.cos(a) * r * 0.58, cy + Math.sin(a) * r * 0.58);
    }

    ctx.fillStyle = 'rgba(255, 224, 168, 0.72)';
    ctx.font = '700 ' + Math.round(r * 0.135) + 'px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('UP', cx - r * 0.02, cy - r * 0.23);
    ctx.fillText('DN', cx - r * 0.02, cy + r * 0.23);

    // Compact VSI x100 caption in the open 3-o'clock sector between +15 and -15
    ctx.fillStyle = '#e7c58a';
    ctx.font = '700 ' + Math.round(r * 0.13) + 'px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('VSI', cx + r * 0.44, cy - r * 0.065);
    ctx.fillText('x100', cx + r * 0.44, cy + r * 0.075);

    drawNeedle(ctx, cx, cy, vToA(clamped), r * 0.74, r * 0.18, '#ffe79e', 3.0);
  }

  function drawFuelDial(ctx, cx, cy, r, fuelPct, throttle) {
    drawGaugeBezel(ctx, cx, cy, r, '');
    // Left semi-arc: FUEL (E at bottom-left, F at top-left)
    const fFrac = clamp(fuelPct / 100, 0, 1);
    const fStart = Math.PI * 0.75;
    const fEnd = Math.PI * 1.25;
    ctx.strokeStyle = 'rgba(255, 92, 74, 0.85)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.78, fStart, fStart + (fEnd - fStart) * 0.25);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 210, 96, 0.85)';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.78, fStart + (fEnd - fStart) * 0.25, fEnd);
    ctx.stroke();

    // Right semi-arc: THROTTLE (0 bottom-right -> 100 top-right)
    const tStart = Math.PI * 0.25;
    const tEnd = -Math.PI * 0.25;
    ctx.strokeStyle = 'rgba(116, 232, 168, 0.82)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.78, tEnd, tStart);
    ctx.stroke();

    ctx.fillStyle = '#f8e6c0';
    ctx.font = '700 ' + Math.round(r * 0.175) + 'px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('F', cx - r * 0.48, cy - r * 0.42);
    ctx.fillText('E', cx - r * 0.48, cy + r * 0.42);
    ctx.fillText('100', cx + r * 0.46, cy - r * 0.42);
    ctx.fillText('0', cx + r * 0.48, cy + r * 0.42);

    // Caption cleanly below E and 0 at bottom center, clear of arcs and needles
    ctx.fillStyle = '#e7c58a';
    ctx.font = '700 ' + Math.round(r * 0.135) + 'px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('FUEL / THR', cx, cy + r * 0.66);

    // Fuel needle & Throttle pointer
    const fAng = fStart + fFrac * (fEnd - fStart);
    const tAng = tStart - clamp(throttle, 0, 1) * (tStart - tEnd);
    drawNeedle(ctx, cx, cy, fAng, r * 0.68, r * 0.12, fuelPct < 22 ? '#ff644f' : '#ffcf54', 3.2);
    drawNeedle(ctx, cx, cy, tAng, r * 0.64, r * 0.12, '#86f2b4', 2.4);
  }

  function drawCockpitOverlay(ctx, state, world, w, h) {
    const p = state.plane;
    const speedKt = p.speed * FL.MPS_TO_KT;
    const altFt = Math.max(0, p.y * FL.M_TO_FT);
    const vsiFpm = p.vy * 196.85;
    const target = FL.getActiveTarget(state, world);
    const targetBearing = Math.atan2(target.x - p.x, target.z - p.z);

    ctx.save();

    // Subtle nose spinner & prop blur visible through lower windshield glass
    const noseY = h * 0.655;
    const noseG = ctx.createRadialGradient(w * 0.5, noseY, 6, w * 0.5, noseY, w * 0.14);
    noseG.addColorStop(0, 'rgba(255, 224, 162, 0.20)');
    noseG.addColorStop(0.55, 'rgba(255, 210, 148, 0.08)');
    noseG.addColorStop(1, 'rgba(255, 210, 148, 0)');
    ctx.fillStyle = noseG;
    ctx.beginPath();
    ctx.arc(w * 0.5, noseY, w * 0.14, Math.PI, Math.PI * 2);
    ctx.fill();

    // Subtle glass glare reflection along top-left & top-right windshield
    const glare = ctx.createLinearGradient(0, 0, w * 0.35, h * 0.35);
    glare.addColorStop(0, 'rgba(255, 238, 204, 0.09)');
    glare.addColorStop(1, 'rgba(255, 238, 204, 0)');
    ctx.fillStyle = glare;
    ctx.fillRect(0, 0, w, h * 0.64);

    // --- WINDSCREEN STRUCTURAL FRAME PILLARS ---
    const panelTop = h * 0.635;
    ctx.fillStyle = '#1b1d24';
    ctx.strokeStyle = '#3d3936';
    ctx.lineWidth = 2;

    // Left A-pillar
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w * 0.11, 0);
    ctx.lineTo(w * 0.045, panelTop + 18);
    ctx.lineTo(0, panelTop + 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Right A-pillar
    ctx.beginPath();
    ctx.moveTo(w, 0);
    ctx.lineTo(w * 0.89, 0);
    ctx.lineTo(w * 0.955, panelTop + 18);
    ctx.lineTo(w, panelTop + 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Upper canopy brow header
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w * 0.91, h * 0.045);
    ctx.quadraticCurveTo(w * 0.5, h * 0.022, w * 0.09, h * 0.045);
    ctx.closePath();
    ctx.fill();

    // Thin center-top compass post strut (stops well above runway sightline!)
    ctx.fillStyle = '#242730';
    ctx.fillRect(w * 0.5 - 4, 0, 8, h * 0.042);

    // --- INSTRUMENT PANEL DASHBOARD ---
    const dashGrad = ctx.createLinearGradient(0, panelTop, 0, h);
    dashGrad.addColorStop(0, '#2a2422');
    dashGrad.addColorStop(0.14, '#1d1c22');
    dashGrad.addColorStop(1, '#121318');
    ctx.fillStyle = dashGrad;
    ctx.beginPath();
    ctx.moveTo(0, panelTop + 26);
    ctx.quadraticCurveTo(w * 0.18, panelTop - 4, w * 0.5, panelTop - 10);
    ctx.quadraticCurveTo(w * 0.82, panelTop - 4, w, panelTop + 26);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Padded warm leather glareshield top rim + golden sunlit highlight lip
    ctx.strokeStyle = '#6f513b';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, panelTop + 26);
    ctx.quadraticCurveTo(w * 0.18, panelTop - 4, w * 0.5, panelTop - 10);
    ctx.quadraticCurveTo(w * 0.82, panelTop - 4, w, panelTop + 26);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 206, 134, 0.42)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Warm mahogany wood inlay strip behind the 6 instruments
    const inlayY = panelTop + 22;
    const inlayH = h - inlayY - 12;
    const woodGrad = ctx.createLinearGradient(w * 0.14, inlayY, w * 0.86, inlayY + inlayH);
    woodGrad.addColorStop(0, '#3a241b');
    woodGrad.addColorStop(0.5, '#4b2f21');
    woodGrad.addColorStop(1, '#311e16');
    ctx.fillStyle = woodGrad;
    ctx.strokeStyle = 'rgba(222, 168, 92, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(w * 0.135, inlayY, w * 0.73, inlayH, 14);
    ctx.fill();
    ctx.stroke();

    // Warm overhead amber floodlight glow bathing the instrument faces
    const flood = ctx.createRadialGradient(w * 0.5, panelTop + 10, 20, w * 0.5, panelTop + 120, w * 0.42);
    flood.addColorStop(0, 'rgba(255, 198, 108, 0.16)');
    flood.addColorStop(1, 'rgba(255, 175, 88, 0)');
    ctx.fillStyle = flood;
    ctx.fillRect(w * 0.12, panelTop, w * 0.76, h - panelTop);

    // 6 Big Lit Round Aviation Dials in a crisp balanced row
    const dialR = Math.min(h * 0.118, w * 0.056);
    const dialY = panelTop + (h - panelTop) * 0.52;
    const spacing = dialR * 2.38;
    const startX = w * 0.5 - spacing * 2.5;

    drawAirspeedDial(ctx, startX + spacing * 0, dialY, dialR, speedKt);
    drawHorizonDial(ctx, startX + spacing * 1, dialY, dialR * 1.04, p.pitch, p.roll);
    drawAltimeterDial(ctx, startX + spacing * 2, dialY, dialR, altFt);
    drawHeadingDial(ctx, startX + spacing * 3, dialY, dialR, p.heading, targetBearing);
    drawVsiDial(ctx, startX + spacing * 4, dialY, dialR, vsiFpm);
    drawFuelDial(ctx, startX + spacing * 5, dialY, dialR, p.fuel, p.throttle);

    // Engraved brass aircraft placard at top center of dash
    ctx.fillStyle = '#241913';
    ctx.strokeStyle = '#c8974e';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(w * 0.5 - 92, panelTop + 3, 184, 18, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f2cf8a';
    ctx.font = '700 10.5px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TERN-7 · FOGLIGHT AIRMAIL', w * 0.5, panelTop + 12.5);

    // Left console annunciator chips (GEAR / FLAPS / STALL)
    const lx = w * 0.052;
    const ly = panelTop + 58;
    const lamps = [
      { label: p.gearDown ? 'GEAR DN' : 'GEAR UP', on: true, col: p.gearDown ? '#63f0a4' : '#ffab4c' },
      { label: 'FLAPS ' + p.flaps, on: p.flaps > 0, col: '#ffd977' },
      { label: 'STALL', on: p.stalling, col: '#ff574a' }
    ];
    for (let i = 0; i < lamps.length; i++) {
      const lm = lamps[i];
      const yy = ly + i * 38;
      ctx.fillStyle = lm.on ? 'rgba(20, 26, 28, 0.92)' : 'rgba(18, 19, 24, 0.7)';
      ctx.strokeStyle = lm.on ? lm.col : '#3c3e48';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(lx, yy, 82, 28, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = lm.on ? lm.col : '#5e6270';
      ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lm.label, lx + 41, yy + 14.5);
    }

    // Right console tactile brass throttle quadrant
    const qx = w * 0.915;
    const qTop = panelTop + 56;
    const qH = 128;
    ctx.fillStyle = '#14151a';
    ctx.strokeStyle = '#53493f';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(qx - 14, qTop, 28, qH, 8);
    ctx.fill();
    ctx.stroke();

    // Slot track
    ctx.fillStyle = '#090a0d';
    ctx.fillRect(qx - 4, qTop + 12, 8, qH - 24);
    // Knob position
    const knobY = qTop + qH - 18 - clamp(p.throttle, 0, 1) * (qH - 36);
    ctx.fillStyle = '#d89b44';
    ctx.strokeStyle = '#ffe2a6';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(qx - 22, knobY - 9, 44, 18, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e7c58a';
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('THR ' + Math.round(p.throttle * 100) + '%', qx, qTop + qH + 18);

    ctx.restore();
  }

  FL.drawChaseAircraft = drawChaseAircraft;
  FL.drawCockpitOverlay = drawCockpitOverlay;
})();
