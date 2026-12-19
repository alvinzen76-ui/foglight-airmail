(function () {
  'use strict';

  const FL = (globalThis.Foglight = globalThis.Foglight || {});

  function createRng(seed) {
    let s = (seed >>> 0) || 1;
    return function next() {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash2(ix, iz) {
    let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
    n = (n ^ (n >>> 13)) | 0;
    n = Math.imul(n, 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  function smoothstep(e0, e1, x) {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function noise2(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz);
    const b = hash2(ix + 1, iz);
    const c = hash2(ix, iz + 1);
    const d = hash2(ix + 1, iz + 1);
    return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
  }

  function fbm2(x, z, octaves) {
    let v = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      v += noise2(x * freq, z * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return v / norm;
  }

  // Runway geometry on Ternholm (Home Island)
  const RUNWAY = {
    x: -120,
    zStart: -900,
    zEnd: -500,
    zCenter: -700,
    length: 400,
    width: 38,
    elevation: 14,
    heading: 0, // due North (+Z)
    hangar: { x: -172, z: -715, yaw: Math.PI * 0.5 },
    tower: { x: -168, z: -635, yaw: Math.PI * 0.5 },
    windsock: { x: -158, z: -755 }
  };

  // Winding river through Alderbrook Island
  const RIVER_POINTS = [
    { x: 335, z: 730, w: 18 },
    { x: 270, z: 615, w: 20 },
    { x: 225, z: 505, w: 22 },
    { x: 245, z: 405, w: 24 },
    { x: 215, z: 310, w: 25 },
    { x: 185, z: 220, w: 27 },
    { x: 145, z: 120, w: 30 }
  ];

  // Island Gaussian / Elliptical lobes defining the Foglight Archipelago
  const ISLAND_LOBES = [
    // Ternholm (Home Island - south central)
    { x: -120, z: -700, rx: 240, rz: 310, h: 24, name: 'Ternholm' },
    { x: -295, z: -685, rx: 165, rz: 200, h: 72, ridge: true },
    { x: -45, z: -835, rx: 145, rz: 145, h: 28 },
    // Osprey Point (Lighthouse headland + pine ridge)
    { x: -155, z: 295, rx: 115, rz: 120, h: 42, name: 'Osprey Point' },
    { x: -295, z: 400, rx: 190, rz: 210, h: 124, ridge: true },
    { x: -425, z: 300, rx: 145, rz: 155, h: 86 },
    // Alderbrook Island (Village, river valley, twin hills, patchwork fields)
    { x: 275, z: 430, rx: 280, rz: 315, h: 38, name: 'Alderbrook' },
    { x: 465, z: 515, rx: 220, rz: 225, h: 138, ridge: true },
    { x: 135, z: 495, rx: 155, rz: 180, h: 102, ridge: true },
    { x: 435, z: 240, rx: 205, rz: 175, h: 76, fields: true },
    { x: 255, z: 200, rx: 155, rz: 130, h: 30, fields: true },
    // Bramble Crest (Far North highland ridge & saddle pass)
    { x: -120, z: 1210, rx: 270, rz: 230, h: 176, ridge: true, name: 'Bramble Crest' },
    { x: 245, z: 1255, rx: 275, rz: 235, h: 168, ridge: true },
    { x: 65, z: 1225, rx: 230, rz: 195, h: 84 },
    { x: 95, z: 1035, rx: 245, rz: 145, h: 52, fields: true },
    // Gull Haven (East-Southeast farmland & harbor)
    { x: 920, z: -320, rx: 275, rz: 240, h: 108, fields: true, name: 'Gull Haven' },
    { x: 1060, z: -210, rx: 175, rz: 165, h: 88, ridge: true },
    { x: 760, z: -420, rx: 155, rz: 140, h: 42 },
    // Westwatch Isle (West rocky bluff & cove)
    { x: -975, z: -135, rx: 240, rz: 250, h: 122, ridge: true, name: 'Westwatch' },
    { x: -815, z: -265, rx: 150, rz: 135, h: 54 },
    // Scenic Skerries (small sandy/pine islets)
    { x: 380, z: -480, rx: 92, rz: 85, h: 34 },
    { x: -535, z: -260, rx: 88, rz: 82, h: 36 },
    { x: 640, z: 890, rx: 105, rz: 95, h: 48 },
    { x: -640, z: 820, rx: 112, rz: 98, h: 56 },
    { x: -240, z: -115, rx: 68, rz: 64, h: 22 }
  ];

  const LIGHTHOUSE = {
    x: -148,
    z: 288,
    baseY: 0, // computed from heightAt
    height: 36,
    radiusBottom: 8.5,
    radiusTop: 4.8
  };

  function distToSegmentSq(px, pz, ax, az, bx, bz) {
    const vx = bx - ax;
    const vz = bz - az;
    const wx = px - ax;
    const wz = pz - az;
    const c1 = wx * vx + wz * vz;
    if (c1 <= 0) return { d2: wx * wx + wz * wz, t: 0 };
    const c2 = vx * vx + vz * vz;
    if (c2 <= c1) {
      const dx = px - bx;
      const dz = pz - bz;
      return { d2: dx * dx + dz * dz, t: 1 };
    }
    const t = c1 / c2;
    const projX = ax + t * vx;
    const projZ = az + t * vz;
    const dx = px - projX;
    const dz = pz - projZ;
    return { d2: dx * dx + dz * dz, t };
  }

  function riverFactor(x, z) {
    if (x < 60 || x > 420 || z < 50 || z > 780) return { mask: 0, dist: 999, width: 22 };
    let minD = 9999;
    let width = 22;
    for (let i = 0; i < RIVER_POINTS.length - 1; i++) {
      const a = RIVER_POINTS[i];
      const b = RIVER_POINTS[i + 1];
      const res = distToSegmentSq(x, z, a.x, a.z, b.x, b.z);
      const d = Math.sqrt(res.d2);
      if (d < minD) {
        minD = d;
        width = lerp(a.w, b.w, res.t);
      }
    }
    const mask = 1 - smoothstep(width * 0.45, width * 1.45, minD);
    return { mask, dist: minD, width };
  }

  function heightAt(x, z) {
    let h = -8.0;
    const nLarge = fbm2(x * 0.0028 + 11.3, z * 0.0028 + 4.7, 3);
    const nDetail = fbm2(x * 0.0095 + 31.1, z * 0.0095 + 19.4, 2);

    for (let i = 0; i < ISLAND_LOBES.length; i++) {
      const L = ISLAND_LOBES[i];
      const dx = (x - L.x) / L.rx;
      const dz = (z - L.z) / L.rz;
      const r2 = dx * dx + dz * dz;
      if (r2 > 2.8) continue;
      // Organic shoreline wobble
      const wobble = 1 + (nLarge - 0.5) * 0.36;
      const shape = Math.exp(-r2 * 1.65 * wobble);
      let contrib = L.h * shape;
      if (L.ridge) {
        const ridgeBoost = Math.pow(Math.max(0, 1 - Math.abs(dx * 0.7 - dz * 0.45)), 2) * shape;
        contrib += L.h * 0.24 * ridgeBoost;
      }
      if (contrib > 0.2) {
        // Smooth union favoring taller hills while lifting shared island shelves
        h = Math.max(h, contrib - 4.5) + Math.min(Math.max(0, h + 4), contrib) * 0.22;
      }
    }

    if (h > -2) {
      h += (nDetail - 0.5) * (4.5 + Math.max(0, h) * 0.14);
    }

    // Carve Alderbrook winding river valley
    const rv = riverFactor(x, z);
    if (rv.dist < rv.width * 3.8 && h > 1) {
      const valleyBlend = 1 - smoothstep(rv.width * 0.7, rv.width * 3.8, rv.dist);
      const targetRiverY = 4.2 + smoothstep(140, 720, z) * 9.5;
      h = lerp(h, targetRiverY, valleyBlend * 0.92);
      if (rv.mask > 0.2) {
        h = lerp(h, targetRiverY - 1.6, rv.mask);
      }
    }

    // Flatten Ternholm Runway plateau cleanly
    const rx = Math.abs(x - RUNWAY.x);
    const rz = Math.abs(z - RUNWAY.zCenter);
    if (rx < 125 && rz < 290) {
      const bx = 1 - smoothstep(42, 118, rx);
      const bz = 1 - smoothstep(218, 282, rz);
      const plateau = bx * bz;
      if (plateau > 0) {
        h = lerp(h, RUNWAY.elevation, plateau);
      }
    }

    // Flatten Osprey Point Lighthouse promontory top slightly so tower sits solidly
    const ldx = x - LIGHTHOUSE.x;
    const ldz = z - LIGHTHOUSE.z;
    const ld2 = ldx * ldx + ldz * ldz;
    if (ld2 < 52 * 52) {
      const lb = 1 - smoothstep(16, 52, Math.sqrt(ld2));
      h = lerp(h, 36.5, lb);
    }

    return h;
  }

  LIGHTHOUSE.baseY = heightAt(LIGHTHOUSE.x, LIGHTHOUSE.z);

  function normalAt(x, z) {
    const e = 8;
    const hL = heightAt(x - e, z);
    const hR = heightAt(x + e, z);
    const hD = heightAt(x, z - e);
    const hU = heightAt(x, z + e);
    const nx = hL - hR;
    const ny = 2 * e;
    const nz = hD - hU;
    const inv = 1 / Math.hypot(nx, ny, nz);
    return { x: nx * inv, y: ny * inv, z: nz * inv };
  }

  function isOnRunway(x, z, margin) {
    const m = margin || 0;
    return (
      Math.abs(x - RUNWAY.x) <= RUNWAY.width * 0.5 + m &&
      z >= RUNWAY.zStart - m &&
      z <= RUNWAY.zEnd + m
    );
  }

  function fieldPatchColor(x, z) {
    // Rotated quilted field grid for recognizable patchwork colors
    const u = (x * 0.86 + z * 0.51) / 86;
    const v = (-x * 0.51 + z * 0.86) / 76;
    const id = Math.floor(hash2(Math.floor(u) + 97, Math.floor(v) + 53) * 5);
    const palette = [
      [176, 165, 86],  // golden wheat
      [104, 146, 82],  // lush clover green
      [148, 158, 88],  // warm sage meadow
      [164, 122, 76],  // sunlit russet tilled earth
      [90, 134, 78]    // deep pasture green
    ];
    return palette[id] || palette[0];
  }

  function biomeColorAt(x, z, y, slope) {
    if (y <= 0.15) {
      // Coastal turquoise shallows
      const t = smoothstep(-3.0, 0.15, y);
      return [
        Math.round(lerp(36, 98, t)),
        Math.round(lerp(116, 168, t)),
        Math.round(lerp(136, 162, t))
      ];
    }

    const rv = riverFactor(x, z);
    if (rv.mask > 0.45 && y < 22) {
      return [54, 132, 156];
    }

    // Sandy coastline
    if (y < 6.2) {
      const t = smoothstep(0.15, 6.2, y);
      return [
        Math.round(lerp(222, 198, t)),
        Math.round(lerp(198, 174, t)),
        Math.round(lerp(148, 124, t))
      ];
    }

    // Ternholm airstrip grass apron
    if (Math.abs(x - RUNWAY.x) < 95 && Math.abs(z - RUNWAY.zCenter) < 255) {
      return [102, 138, 78];
    }

    // Steep rocky headland cliffs
    if (slope > 0.48 && y > 18) {
      const rock = smoothstep(0.48, 0.72, slope);
      return [
        Math.round(lerp(112, 132, rock)),
        Math.round(lerp(116, 120, rock)),
        Math.round(lerp(100, 108, rock))
      ];
    }

    // Patchwork farmland zones (Alderbrook foothills, Gull Haven, Bramble south terraces)
    const inAlderFields = x > 220 && x < 620 && z > 120 && z < 470 && y > 10 && y < 78 && slope < 0.34;
    const inGullFields = x > 740 && x < 1120 && z > -500 && z < -140 && y > 10 && y < 86 && slope < 0.35;
    const inBrambleFields = x > -70 && x < 280 && z > 930 && z < 1130 && y > 12 && y < 65 && slope < 0.33;
    if (inAlderFields || inGullFields || inBrambleFields) {
      return fieldPatchColor(x, z);
    }

    // Snow-free lush island hills transitioning to sunlit olive-gold ridge crests
    const ridgeT = smoothstep(42, 155, y);
    const nTint = (noise2(x * 0.008, z * 0.008) - 0.5) * 18;
    const r = lerp(84, 136, ridgeT) + nTint;
    const g = lerp(136, 148, ridgeT) + nTint * 0.6;
    const b = lerp(74, 84, ridgeT);
    return [
      Math.max(40, Math.min(220, Math.round(r))),
      Math.max(50, Math.min(220, Math.round(g))),
      Math.max(40, Math.min(200, Math.round(b)))
    ];
  }

  // Three mission routes
  const ROUTES = [
    {
      id: 'morning',
      name: 'Morning Post',
      difficulty: 'Easy',
      badge: '6 RINGS · CLEAR GOLDEN HOUR',
      description: 'Deliver the morning sack across Osprey Strait, Alderbrook River, and Gull Haven before returning to Ternholm.',
      fogDensity: 0.00046,
      fogColor: [244, 188, 146],
      skyTop: [54, 48, 92],
      skyMid: [158, 94, 120],
      skyLow: [248, 168, 114],
      skyHorizon: [255, 214, 156],
      sunAzimuthDeg: 18,
      sunElevDeg: 10.5,
      windX: 0.8,
      windZ: 0.4,
      windKt: 2,
      fuelBurnScale: 0.72,
      parTime: 115,
      rings: [
        { x: -115, y: 82, z: -265, r: 33, yaw: 12, label: 'Ternholm Cove' },
        { x: -42, y: 118, z: 98, r: 33, yaw: 24, label: 'Osprey Lighthouse' },
        { x: 162, y: 78, z: 138, r: 33, yaw: 22, label: 'Alderbrook River' },
        { x: 345, y: 122, z: 685, r: 34, yaw: 118, label: 'Patchwork Ridge' },
        { x: 785, y: 108, z: -220, r: 34, yaw: 222, label: 'Gull Haven Bay' },
        { x: 165, y: 96, z: -985, r: 35, yaw: 280, label: 'South Channel' }
      ]
    },
    {
      id: 'fog',
      name: 'Fog Run',
      difficulty: 'Medium',
      badge: '9 RINGS · SEA FOG & FUEL DROP',
      description: 'Thread coastal fog banks up to Bramble Crest Pass with tighter fuel and a mid-route aerial fuel ring.',
      fogDensity: 0.00074,
      fogColor: [228, 178, 158],
      skyTop: [52, 52, 86],
      skyMid: [148, 102, 128],
      skyLow: [232, 162, 124],
      skyHorizon: [246, 204, 168],
      sunAzimuthDeg: 24,
      sunElevDeg: 8.2,
      windX: 3.1,
      windZ: -0.9,
      windKt: 6,
      fuelBurnScale: 1.02,
      parTime: 168,
      rings: [
        { x: -115, y: 80, z: -250, r: 31, yaw: 8, label: 'Ternholm Departure' },
        { x: -75, y: 104, z: 165, r: 31, yaw: 345, label: 'Lighthouse Bluff' },
        { x: 190, y: 78, z: 355, r: 31, yaw: 42, label: 'Alderbrook Village' },
        { x: 105, y: 134, z: 1090, r: 32, yaw: 348, label: 'Bramble Pass' },
        { x: -345, y: 146, z: 890, r: 32, yaw: 215, label: 'North Mist', fuel: true },
        { x: -820, y: 112, z: 45, r: 32, yaw: 185, label: 'Westwatch Bluff' },
        { x: -490, y: 92, z: -480, r: 32, yaw: 118, label: 'Skerry Strait' },
        { x: 460, y: 102, z: -540, r: 33, yaw: 210, label: 'East Reef' },
        { x: 25, y: 92, z: -1160, r: 34, yaw: 318, label: 'Final Gate' }
      ]
    },
    {
      id: 'dusk',
      name: 'Dusk Delivery',
      difficulty: 'Hard',
      badge: '12 RINGS · LOW SUN & CROSSWIND',
      description: 'Race the last golden light across every island in a stiff 11-knot crosswind. Watch fuel and glide slope.',
      fogDensity: 0.00062,
      fogColor: [222, 138, 114],
      skyTop: [34, 28, 68],
      skyMid: [132, 62, 102],
      skyLow: [232, 120, 82],
      skyHorizon: [252, 174, 106],
      sunAzimuthDeg: 14,
      sunElevDeg: 5.5,
      windX: 5.6,
      windZ: 1.4,
      windKt: 11,
      fuelBurnScale: 1.18,
      parTime: 225,
      rings: [
        { x: -118, y: 76, z: -245, r: 29, yaw: 10, label: 'Runway Out' },
        { x: -115, y: 94, z: 185, r: 29, yaw: 30, label: 'Osprey Lantern' },
        { x: 196, y: 74, z: 372, r: 29, yaw: 48, label: 'River Bridge' },
        { x: 515, y: 132, z: 540, r: 30, yaw: 350, label: 'Alder Summit' },
        { x: 145, y: 144, z: 1170, r: 30, yaw: 288, label: 'Bramble Saddle' },
        { x: -495, y: 130, z: 865, r: 30, yaw: 214, label: 'North Skerry', fuel: true },
        { x: -885, y: 115, z: 140, r: 30, yaw: 190, label: 'Westwatch Ridge' },
        { x: -790, y: 88, z: -430, r: 30, yaw: 118, label: 'West Lagoon' },
        { x: 190, y: 86, z: -380, r: 30, yaw: 92, label: 'Mid-Strait Skim' },
        { x: 875, y: 118, z: -260, r: 30, yaw: 175, label: 'Gull Haven Cliffs' },
        { x: 485, y: 102, z: -920, r: 31, yaw: 255, label: 'Amber Channel' },
        { x: -105, y: 86, z: -1285, r: 32, yaw: 356, label: 'Dusk Approach' }
      ]
    }
  ];

  function getSunDirection(route) {
    const az = (route.sunAzimuthDeg * Math.PI) / 180;
    const el = (route.sunElevDeg * Math.PI) / 180;
    return {
      x: Math.sin(az) * Math.cos(el),
      y: Math.sin(el),
      z: Math.cos(az) * Math.cos(el)
    };
  }

  function buildWorld(seed) {
    const rng = createRng(seed || 7);

    // Build pre-tessellated terrain triangles for islands & coastal fringes
    const minX = -1520;
    const maxX = 1480;
    const minZ = -1320;
    const maxZ = 1660;
    const step = 46;
    const cols = Math.ceil((maxX - minX) / step);
    const rows = Math.ceil((maxZ - minZ) / step);

    const gridY = new Float32Array((cols + 1) * (rows + 1));
    for (let iz = 0; iz <= rows; iz++) {
      const z = minZ + iz * step;
      for (let ix = 0; ix <= cols; ix++) {
        const x = minX + ix * step;
        gridY[iz * (cols + 1) + ix] = heightAt(x, z);
      }
    }

    const triangles = [];
    for (let iz = 0; iz < rows; iz++) {
      const z0 = minZ + iz * step;
      const z1 = z0 + step;
      for (let ix = 0; ix < cols; ix++) {
        const x0 = minX + ix * step;
        const x1 = x0 + step;
        const i00 = iz * (cols + 1) + ix;
        const y00 = gridY[i00];
        const y10 = gridY[i00 + 1];
        const y01 = gridY[i00 + cols + 1];
        const y11 = gridY[i00 + cols + 2];

        // Skip open ocean tiles far below water surface
        if (y00 < -2.6 && y10 < -2.6 && y01 < -2.6 && y11 < -2.6) continue;

        const c00 = Math.max(-0.4, y00);
        const c10 = Math.max(-0.4, y10);
        const c01 = Math.max(-0.4, y01);
        const c11 = Math.max(-0.4, y11);

        const pairs = [
          [x0, c00, z0, x1, c10, z0, x1, c11, z1],
          [x0, c00, z0, x1, c11, z1, x0, c01, z1]
        ];
        for (let p = 0; p < 2; p++) {
          const t = pairs[p];
          const ux = t[3] - t[0], uy = t[4] - t[1], uz = t[5] - t[2];
          const vx = t[6] - t[0], vy = t[7] - t[1], vz = t[8] - t[2];
          // Ensure upward normal
          let nx = uy * vz - uz * vy;
          let ny = uz * vx - ux * vz;
          let nz = ux * vy - uy * vx;
          if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
          const inv = 1 / (Math.hypot(nx, ny, nz) || 1);
          nx *= inv; ny *= inv; nz *= inv;

          const cx = (t[0] + t[3] + t[6]) / 3;
          const cy = (t[1] + t[4] + t[7]) / 3;
          const cz = (t[2] + t[5] + t[8]) / 3;
          const slope = 1 - ny;
          const col = biomeColorAt(cx, cz, cy, slope);
          triangles.push({
            x0: t[0], y0: t[1], z0: t[2],
            x1: t[3], y1: t[4], z1: t[5],
            x2: t[6], y2: t[7], z2: t[8],
            cx, cy, cz,
            nx, ny, nz,
            br: col[0], bg: col[1], bb: col[2],
            isCoast: cy < 1.2
          });
        }
      }
    }

    // Build smooth river ribbon polygons for Alderbrook
    const riverQuads = [];
    for (let i = 0; i < RIVER_POINTS.length - 1; i++) {
      const a = RIVER_POINTS[i];
      const b = RIVER_POINTS[i + 1];
      const segs = 4;
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        const ax = lerp(a.x, b.x, t0), az = lerp(a.z, b.z, t0), aw = lerp(a.w, b.w, t0) * 0.65;
        const bx = lerp(a.x, b.x, t1), bz = lerp(a.z, b.z, t1), bw = lerp(a.w, b.w, t1) * 0.65;
        const dx = bx - ax, dz = bz - az;
        const len = Math.hypot(dx, dz) || 1;
        const px = -dz / len, pz = dx / len;
        const ay = Math.max(0.8, heightAt(ax, az) + 1.15);
        const by = Math.max(0.8, heightAt(bx, bz) + 1.15);
        riverQuads.push({
          x0: ax - px * aw, y0: ay, z0: az - pz * aw,
          x1: ax + px * aw, y1: ay, z1: az + pz * aw,
          x2: bx + px * bw, y2: by, z2: bz + pz * bw,
          x3: bx - px * bw, y3: by, z3: bz - pz * bw,
          cx: (ax + bx) * 0.5, cy: (ay + by) * 0.5, cz: (az + bz) * 0.5
        });
      }
    }

    // Place cozy villages (lit cottages along Alderbrook river, Gull Haven, Westwatch, Ternholm)
    const houses = [];
    const roofPalette = ['#a84b38', '#8d4338', '#5c6678', '#b8623d', '#6e4e42'];
    const wallPalette = ['#efe1c6', '#e8d4b2', '#dfd0b8', '#f2e6cf'];

    function tryAddHouse(x, z, yaw, scale, isSpire) {
      const y = heightAt(x, z);
      if (y < 4.5 || y > 78) return;
      if (isOnRunway(x, z, 36)) return;
      const rv = riverFactor(x, z);
      if (rv.dist < rv.width * 0.82) return;
      const n = normalAt(x, z);
      if (n.y < 0.76) return;
      houses.push({
        x, y, z,
        yaw: yaw != null ? yaw : rng() * Math.PI * 2,
        w: (11 + rng() * 5) * (scale || 1),
        d: (9 + rng() * 4) * (scale || 1),
        h: (7.5 + rng() * 3.5) * (scale || 1),
        roof: roofPalette[Math.floor(rng() * roofPalette.length)],
        wall: wallPalette[Math.floor(rng() * wallPalette.length)],
        lit: true,
        isSpire: !!isSpire
      });
    }

    // Alderbrook Village clustered along both banks of the river (super readable from cover & ring shots)
    const alderCoords = [
      [152, 265, 0.4], [140, 298, 0.2], [164, 336, 0.5], [148, 372, 0.1],
      [176, 404, 0.6], [168, 444, 0.3], [192, 478, 0.4], [134, 330, 0.0],
      [252, 232, -0.3], [270, 266, -0.2], [286, 304, -0.4], [268, 344, -0.1],
      [296, 378, -0.3], [284, 420, -0.5], [310, 456, -0.2], [265, 488, 0.1],
      [230, 178, 0.2], [264, 195, -0.2], [312, 240, 0.5], [336, 286, 0.1],
      [330, 342, -0.4], [196, 540, 0.3], [295, 520, -0.2]
    ];
    for (let i = 0; i < alderCoords.length; i++) {
      const c = alderCoords[i];
      tryAddHouse(c[0], c[1], c[2], i === 4 ? 1.25 : 1.0, i === 4);
    }

    // Gull Haven coastal village
    const gullCoords = [
      [810, -340], [842, -310], [875, -355], [788, -385], [855, -275],
      [905, -395], [825, -412], [932, -335]
    ];
    for (let i = 0; i < gullCoords.length; i++) {
      tryAddHouse(gullCoords[i][0], gullCoords[i][1], rng() * Math.PI, 1.0, false);
    }

    // Westwatch harbor cottages
    const westCoords = [
      [-835, -225], [-865, -200], [-810, -255], [-888, -242], [-850, -280]
    ];
    for (let i = 0; i < westCoords.length; i++) {
      tryAddHouse(westCoords[i][0], westCoords[i][1], rng() * Math.PI, 0.95, false);
    }

    // Ternholm postmaster cottages east of runway
    tryAddHouse(-36, -610, 0.2, 1.0, false);
    tryAddHouse(-28, -565, -0.15, 0.95, false);
    tryAddHouse(-188, -575, 0.4, 0.95, false);

    // Pine forests (cone trees on island hills & slopes)
    const trees = [];
    const treeClusters = [
      // Osprey Point pine ridge
      { x: -285, z: 395, rad: 185, count: 44 },
      { x: -405, z: 310, rad: 125, count: 24 },
      { x: -185, z: 325, rad: 68, count: 12 },
      // Ternholm west hill
      { x: -285, z: -690, rad: 155, count: 34 },
      // Alderbrook twin hills
      { x: 465, z: 525, rad: 185, count: 44 },
      { x: 125, z: 505, rad: 130, count: 28 },
      // Bramble Crest slopes
      { x: -120, z: 1185, rad: 210, count: 36 },
      { x: 245, z: 1215, rad: 210, count: 36 },
      // Gull Haven & Westwatch hills
      { x: 1030, z: -230, rad: 165, count: 28 },
      { x: -975, z: -120, rad: 180, count: 32 },
      // Skerries
      { x: 380, z: -480, rad: 52, count: 8 },
      { x: -535, z: -260, rad: 52, count: 8 },
      { x: -240, z: -115, rad: 40, count: 6 }
    ];

    for (let c = 0; c < treeClusters.length; c++) {
      const cl = treeClusters[c];
      for (let i = 0; i < cl.count; i++) {
        const ang = rng() * Math.PI * 2;
        const dist = Math.sqrt(rng()) * cl.rad;
        const tx = cl.x + Math.cos(ang) * dist;
        const tz = cl.z + Math.sin(ang) * dist;
        const ty = heightAt(tx, tz);
        if (ty < 8.5 || ty > 148) continue;
        if (isOnRunway(tx, tz, 55)) continue;
        const ldx = tx - LIGHTHOUSE.x;
        const ldz = tz - LIGHTHOUSE.z;
        if (ldx * ldx + ldz * ldz < 40 * 40) continue;
        const rv = riverFactor(tx, tz);
        if (rv.dist < rv.width * 1.4) continue;
        // Avoid overlapping houses
        let tooClose = false;
        for (let h = 0; h < houses.length; h++) {
          const dx = tx - houses[h].x;
          const dz = tz - houses[h].z;
          if (dx * dx + dz * dz < 22 * 22) { tooClose = true; break; }
        }
        if (tooClose) continue;
        trees.push({
          x: tx,
          y: ty,
          z: tz,
          h: 16 + rng() * 14,
          r: 6.2 + rng() * 4.2,
          tint: rng()
        });
      }
    }

    // Little sailboats moored in coves
    const boats = [
      { x: 102, z: 72, yaw: 0.4, sail: '#f7ead6' },
      { x: 45, z: -365, yaw: 1.2, sail: '#d85c42' },
      { x: -32, z: 235, yaw: -0.6, sail: '#f4e6ce' },
      { x: 685, z: -455, yaw: 0.9, sail: '#e8c47a' },
      { x: -725, z: -290, yaw: -0.4, sail: '#f5e8d4' }
    ];

    // Layered volumetric clouds (below, at, and above cruise altitude)
    const clouds = [];
    const cloudSeeds = [
      // Scenic mid-level clouds framing the strait & islands
      { x: -460, y: 155, z: 210, s: 1.25 },
      { x: 520, y: 170, z: 750, s: 1.45 },
      { x: -240, y: 205, z: 790, s: 1.55 },
      { x: 260, y: 190, z: 1020, s: 1.65 },
      { x: -640, y: 145, z: -360, s: 1.3 },
      { x: 690, y: 160, z: -40, s: 1.35 },
      { x: 140, y: 86, z: 660, s: 0.95 }, // low valley wisp
      { x: -340, y: 92, z: 540, s: 1.05 }, // low island wisp
      { x: 410, y: 96, z: -210, s: 1.0 },
      { x: -75, y: 235, z: 420, s: 1.3 }
    ];
    for (let i = 0; i < cloudSeeds.length; i++) {
      const cs = cloudSeeds[i];
      const puffs = [];
      const count = 4 + (i % 3);
      for (let p = 0; p < count; p++) {
        puffs.push({
          ox: (p - (count - 1) * 0.5) * 46 * cs.s + (rng() - 0.5) * 18,
          oy: (rng() - 0.35) * 18 * cs.s + (p === Math.floor(count / 2) ? 10 * cs.s : 0),
          oz: (rng() - 0.5) * 28 * cs.s,
          rx: (46 + rng() * 32) * cs.s,
          ry: (18 + rng() * 14) * cs.s
        });
      }
      clouds.push({ x: cs.x, y: cs.y, z: cs.z, scale: cs.s, puffs, fogBank: false });
    }
    // Additional scattered high & low horizon clouds
    for (let i = 0; i < 22; i++) {
      const ang = (i / 22) * Math.PI * 2 + rng() * 0.25;
      const dist = 520 + rng() * 1250;
      const cx = Math.cos(ang) * dist;
      const cz = 180 + Math.sin(ang) * dist;
      const cy = 95 + rng() * 215;
      const sc = 0.85 + rng() * 1.15;
      const puffs = [];
      const count = 3 + Math.floor(rng() * 3);
      for (let p = 0; p < count; p++) {
        puffs.push({
          ox: (p - (count - 1) * 0.5) * 42 * sc,
          oy: (rng() - 0.4) * 16 * sc,
          oz: (rng() - 0.5) * 22 * sc,
          rx: (44 + rng() * 28) * sc,
          ry: (16 + rng() * 12) * sc
        });
      }
      clouds.push({ x: cx, y: cy, z: cz, scale: sc, puffs, fogBank: cy < 115 });
    }

    // Distant soaring seabird flocks
    const birds = [];
    const flockCenters = [
      { x: 40, y: 156, z: 220, n: 6 },
      { x: -195, y: 138, z: 180, n: 5 },
      { x: 280, y: 148, z: 420, n: 6 },
      { x: -80, y: 112, z: -480, n: 5 },
      { x: 560, y: 155, z: -180, n: 5 }
    ];
    for (let f = 0; f < flockCenters.length; f++) {
      const fc = flockCenters[f];
      for (let b = 0; b < fc.n; b++) {
        birds.push({
          cx: fc.x,
          cy: fc.y + (rng() - 0.5) * 22,
          cz: fc.z,
          orbitR: 35 + rng() * 65,
          phase: rng() * Math.PI * 2,
          speed: 0.22 + rng() * 0.16,
          flapPhase: rng() * Math.PI * 2,
          span: 2.2 + rng() * 1.1
        });
      }
    }

    // Island map polygons for crisp circular minimap rendering
    const mapIslands = ISLAND_LOBES.map((L) => ({
      x: L.x,
      z: L.z,
      rx: L.rx * 0.84,
      rz: L.rz * 0.84,
      h: L.h,
      name: L.name || ''
    }));

    return {
      seed: seed || 7,
      runway: RUNWAY,
      lighthouse: LIGHTHOUSE,
      riverPoints: RIVER_POINTS,
      riverQuads,
      triangles,
      houses,
      trees,
      boats,
      clouds,
      birds,
      mapIslands,
      routes: ROUTES,
      heightAt,
      normalAt,
      isOnRunway,
      riverFactor,
      getSunDirection
    };
  }

  FL.createRng = createRng;
  FL.smoothstep = smoothstep;
  FL.lerp = lerp;
  FL.ROUTES = ROUTES;
  FL.RUNWAY = RUNWAY;
  FL.LIGHTHOUSE = LIGHTHOUSE;
  FL.heightAt = heightAt;
  FL.normalAt = normalAt;
  FL.isOnRunway = isOnRunway;
  FL.getSunDirection = getSunDirection;
  FL.buildWorld = buildWorld;
})();
