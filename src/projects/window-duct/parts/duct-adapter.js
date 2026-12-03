/**
 * Single-Shell Watertight Aerodynamic Window Exhaust Duct Adapter.
 *
 * Coordinate conventions:
 *   - Window (Assembled) Space (Z-up mm):
 *       X: horizontal along window width (left = -X, right = +X)
 *       Y: indoor/outdoor axis (Y = +sealDepth is exterior window face, Y = 0 is interior window face,
 *          Y < 0 extends indoors over the window sill ledge toward the circular flex-duct spigot)
 *       Z: vertical height (Z = 0 sits flat on window sill/track base, Z = sealHeight is under window sash)
 *
 *   - Print-Bed Space (Z_print >= 0, zero-support upright print):
 *       Mapped via pure rigid rotation Rx(-90°) + Z shift:
 *         (px, py, pz) = (x, z, sealDepth - y)
 *       The flat exterior window-seal face sits dead flat at Z_print = 0, building upward through the
 *       window seal block, 45° interior stop flange, constant-area aerodynamic loft, and ribbed circular spigot.
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import { createPart } from '../../../cad/part-contract.js';

/**
 * C2-continuous cosine-filleted linear ramp s(t) on [0, 1].
 * - Zero slope at both ends (tangent to straight window seal and straight circular hose spigot).
 * - Low peak slope 1 / (1 - edgeFrac) = 1.25 (keeps 3D-print loft overhang angles gentle!).
 */
export function smoothLinearRamp(t, edgeFrac = 0.20) {
  const u = Math.max(0, Math.min(1, t));
  const e = Math.max(0.02, Math.min(0.48, edgeFrac));
  const norm = 1 - e;
  if (u < e) {
    return (0.5 * u - (e / (2 * Math.PI)) * Math.sin((Math.PI * u) / e)) / norm;
  }
  if (u <= 1 - e) {
    return (u - 0.5 * e) / norm;
  }
  const v = 1 - u;
  return 1 - (0.5 * v - (e / (2 * Math.PI)) * Math.sin((Math.PI * v) / e)) / norm;
}

/**
 * Exact cross-sectional area of a rounded rectangle (W x H with corner radius R).
 */
export function roundedRectArea(w, h, r) {
  const rr = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  return w * h - (4 - Math.PI) * rr * rr;
}

/**
 * Signed distance function for an axis-aligned rounded rectangle centered at origin.
 */
function sdfRoundedRect(x, y, hw, hh, r) {
  const rr = Math.max(0, Math.min(r, hw, hh));
  const qx = Math.abs(x) - (hw - rr);
  const qy = Math.abs(y) - (hh - rr);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr;
}

/**
 * Exact analytical ray-intersection from an interior point (ox, oy) along unit direction (dx, dy)
 * to the boundary of an axis-aligned rounded rectangle centered at (rx, ry) with half-extents (hw, hh)
 * and corner radius r.
 */
export function intersectRayRoundedRect(ox, oy, dx, dy, rx, ry, hw, hh, r) {
  const rr = Math.max(0, Math.min(r, hw - 1e-6, hh - 1e-6));
  const px = ox - rx;
  const py = oy - ry;
  const ax = Math.max(0, hw - rr);
  const ay = Math.max(0, hh - rr);

  const sx = dx > 1e-12 ? (hw - px) / dx : (dx < -1e-12 ? (-hw - px) / dx : Infinity);
  const sy = dy > 1e-12 ? (hh - py) / dy : (dy < -1e-12 ? (-hh - py) / dy : Infinity);
  const sBox = Math.min(sx, sy);

  const qx = px + sBox * dx;
  const qy = py + sBox * dy;

  if (rr <= 1e-7 || Math.abs(qx) <= ax + 1e-9 || Math.abs(qy) <= ay + 1e-9) {
    return { x: ox + sBox * dx, y: oy + sBox * dy };
  }

  // Hit lies in a corner cut-out square -> exact exit intersection with that corner's quarter-circle
  const cx = (qx >= 0 ? 1 : -1) * ax;
  const cy = (qy >= 0 ? 1 : -1) * ay;
  const ux = px - cx;
  const uy = py - cy;
  const b = ux * dx + uy * dy;
  const c = ux * ux + uy * uy - rr * rr;
  const disc = b * b - c;

  if (disc >= 0) {
    const s = -b + Math.sqrt(disc);
    if (s > 0 && s <= sBox + 1e-5) {
      return { x: ox + s * dx, y: oy + s * dy };
    }
  }

  // Ultra-safe bisection fallback on the exact convex SDF
  let lo = 0;
  let hi = sBox;
  for (let it = 0; it < 28; it++) {
    const mid = 0.5 * (lo + hi);
    if (sdfRoundedRect(px + mid * dx, py + mid * dy, hw, hh, rr) < 0) lo = mid;
    else hi = mid;
  }
  const s = 0.5 * (lo + hi);
  return { x: ox + s * dx, y: oy + s * dy };
}

/**
 * Generates an aspect-balanced strictly monotonic polar angle schedule in [0, 2*PI)
 * so both high-aspect-ratio stadium slots and circular spigots stay ultra-smooth.
 */
export function buildAngleSchedule(nSeg, aspectRatio = 2.0) {
  const scale = Math.max(1.0, Math.min(2.8, Math.sqrt(Math.max(1.0, aspectRatio))));
  const dirs = new Array(nSeg);
  for (let i = 0; i < nSeg; i++) {
    const t = (i / nSeg) * Math.PI * 2;
    const vx = scale * Math.cos(t);
    const vy = Math.sin(t);
    const len = Math.hypot(vx, vy) || 1;
    dirs[i] = { dx: vx / len, dy: vy / len };
  }
  return dirs;
}

/**
 * Evaluates the lofted inner cross-section at normalized station t in [0, 1].
 * Preserves linear cross-sectional area interpolation (zero middle bulge or choke),
 * interpolates the larger dimension linearly (minimizing 3D-print loft overhang angle!),
 * anchors the corner edge monotonically (never crosses the window jamb),
 * and blends bottom/top height smoothly while guaranteeing the underside never dips below the window sill.
 */
export function evaluateLoftCrossSection(layout, t) {
  const u = smoothLinearRamp(t, 0.14);
  const w0 = layout.slotWidth;
  const h0 = layout.slotHeight;
  const r0 = layout.slotCornerR;
  const a0 = layout.slotAreaMm2;

  const d1 = layout.ductBoreD;
  const r1 = d1 * 0.5;
  const a1 = layout.inletAreaMm2;

  const targetArea = a0 + (a1 - a0) * u;
  const rho0 = r0 / (0.5 * Math.min(w0, h0));
  const rho = rho0 + (1.0 - rho0) * u;
  const cCorner = 4 - Math.PI;

  let w, h, r;
  if (w0 >= h0) {
    // Interpolate the wider dimension (W) linearly so the sweeping side wall stays taut & <=45 deg overhang,
    // then solve H exactly from: W * H - cCorner * (k * H)^2 = targetArea, where k = 0.5 * rho.
    w = w0 + (d1 - w0) * u;
    const k = 0.5 * rho;
    const aCoeff = cCorner * k * k;
    if (aCoeff > 1e-7) {
      const disc = Math.max(0, w * w - 4 * aCoeff * targetArea);
      h = (w - Math.sqrt(disc)) / (2 * aCoeff);
    } else {
      h = targetArea / Math.max(1e-3, w);
    }
    if (h > w) {
      // Fallback if targetArea exceeds a circle of diameter w: solve H from R = 0.5 * rho * w
      r = 0.5 * rho * w;
      h = (targetArea + cCorner * r * r) / Math.max(1e-3, w);
    } else {
      r = Math.min(k * h, w * 0.5, h * 0.5);
    }
  } else {
    // Tall narrow opening (H0 > W0): interpolate H linearly and solve W exactly for constant area
    h = h0 + (d1 - h0) * u;
    const k = 0.5 * rho;
    const aCoeff = cCorner * k * k;
    if (aCoeff > 1e-7) {
      const disc = Math.max(0, h * h - 4 * aCoeff * targetArea);
      w = (h - Math.sqrt(disc)) / (2 * aCoeff);
    } else {
      w = targetArea / Math.max(1e-3, h);
    }
    if (w > h) {
      r = 0.5 * rho * h;
      w = (targetArea + cCorner * r * r) / Math.max(1e-3, h);
    } else {
      r = Math.min(k * w, w * 0.5, h * 0.5);
    }
  }

  // Exact corner-anchored X center (zero jamb intrusion, near-vertical corner wall!)
  let cx;
  if (layout.cornerSide === 'left') {
    const xLeft0 = layout.slotCX - w0 * 0.5;
    const xLeft1 = layout.ductCX - r1;
    const xLeft = xLeft0 + (xLeft1 - xLeft0) * u;
    cx = xLeft + w * 0.5;
  } else if (layout.cornerSide === 'right') {
    const xRight0 = layout.slotCX + w0 * 0.5;
    const xRight1 = layout.ductCX + r1;
    const xRight = xRight0 + (xRight1 - xRight0) * u;
    cx = xRight - w * 0.5;
  } else {
    cx = layout.slotCX + (layout.ductCX - layout.slotCX) * u;
  }

  // Balanced vertical sill clearance: blend linear-bottom and linear-top trajectories to keep
  // BOTH top & bottom wall slopes gentle while strictly guaranteeing yBot >= min(yBot0, yBot1)!
  const yBot0 = layout.slotCZ - h0 * 0.5;
  const yBot1 = layout.ductCZ - r1;
  const yTop0 = layout.slotCZ + h0 * 0.5;
  const yTop1 = layout.ductCZ + r1;

  const yBotLin = yBot0 + (yBot1 - yBot0) * u;
  const yTopLin = yTop0 + (yTop1 - yTop0) * u;
  const yBotFromTop = yTopLin - h;

  const yBotMinSafe = Math.min(yBot0, yBot1);
  const yBot = Math.max(yBotMinSafe, 0.5 * (yBotLin + yBotFromTop));
  const cy = yBot + h * 0.5;

  return { cx, cy, w, h, r, area: roundedRectArea(w, h, r), u };
}

/**
 * Samples a rounded-rectangle loop along the monotonic ray schedule from interior origin (ox, oy).
 */
function sampleLoop(dirs, ox, oy, rx, ry, w, h, r) {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const pts = new Array(dirs.length);
  for (let i = 0; i < dirs.length; i++) {
    pts[i] = intersectRayRoundedRect(ox, oy, dirs[i].dx, dirs[i].dy, rx, ry, hw, hh, r);
  }
  return pts;
}

/**
 * Computes maximum downward-facing overhang angle (degrees from vertical) between two print rings.
 */
function measureRingOverhangDeg(ringA, zA, ringB, zB, isInner) {
  let maxDeg = 0;
  const n = ringA.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = ringA[i];
    const b = ringA[j];
    const c = ringB[j];
    const d = ringB[i];
    const tris = isInner
      ? [[a, d, c], [a, c, b]]
      : [[a, b, c], [a, c, d]];
    for (let k = 0; k < 2; k++) {
      const [p0, p1, p2] = tris[k];
      const z0 = (p0 === a || p0 === b) ? zA : zB;
      const z1 = (p1 === a || p1 === b) ? zA : zB;
      const z2 = (p2 === a || p2 === b) ? zA : zB;
      const ux = p1.x - p0.x, uy = p1.y - p0.y, uz = z1 - z0;
      const vx = p2.x - p0.x, vy = p2.y - p0.y, vz = z2 - z0;
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz);
      if (len < 1e-8) continue;
      const nzn = nz / len;
      if (nzn < -1e-4) {
        const deg = Math.asin(Math.min(1, -nzn)) * (180 / Math.PI);
        if (deg > maxDeg) maxDeg = deg;
      }
    }
  }
  return maxDeg;
}

/**
 * Builds the monolithic 100% watertight Window Exhaust Duct Adapter.
 * Returns { parts, maxLoftOverhangDeg }.
 */
export function buildWindowDuctAdapter(params, layout) {
  const mb = new ManifoldMeshBuilder();

  const wall = params.wallThickness;
  const sealW = layout.sealWidth;
  const sealH = layout.sealHeight;
  const sealD = layout.sealDepth;
  const sealCornerR = Math.min(2.2, sealH * 0.12);
  const lip = params.sealLipWidth;

  const slotW = layout.slotWidth;
  const slotH = layout.slotHeight;
  const slotR = layout.slotCornerR;
  const slotCX = layout.slotCX;
  const slotCY = layout.slotCZ;

  const ductCX = layout.ductCX;
  const ductCY = layout.ductCZ;
  const ductBoreR = layout.ductBoreR;
  const ductOuterR = layout.ductOuterR;

  const nSeg = 144;
  const dirs = buildAngleSchedule(nSeg, Math.max(slotW / slotH, sealW / sealH));

  // Build ordered list of stations: { z, outerPts, innerPts, isLoft }
  const stations = [];
  const pushStation = (z, outerSpec, innerSpec, origin, isLoft = false) => {
    const outerPts = sampleLoop(dirs, origin.x, origin.y, outerSpec.cx, outerSpec.cy, outerSpec.w, outerSpec.h, outerSpec.r);
    const innerPts = sampleLoop(dirs, origin.x, origin.y, innerSpec.cx, innerSpec.cy, innerSpec.w, innerSpec.h, innerSpec.r);
    stations.push({ z, outerPts, innerPts, isLoft });
  };

  const slotOrigin = { x: slotCX, y: slotCY };
  const slotInnerSpec = { cx: slotCX, cy: slotCY, w: slotW, h: slotH, r: slotR };
  const sealOuterSpec = { cx: 0, cy: sealH * 0.5, w: sealW, h: sealH, r: sealCornerR };

  // =========================================================================
  // 1. WINDOW SEAL BLOCK (pz = 0 .. sealDepth)
  // =========================================================================
  // Exterior face (pz = 0) with tiny 0.8 mm exterior edge lead-in bevel for clean window insertion
  const extBevel = 0.8;
  pushStation(0.0, {
    cx: 0, cy: sealH * 0.5,
    w: sealW - 2 * extBevel,
    h: sealH - 2 * extBevel,
    r: Math.max(0.5, sealCornerR - 0.4)
  }, {
    cx: slotCX, cy: slotCY,
    w: slotW + 1.0, h: slotH + 1.0, r: slotR + 0.5
  }, slotOrigin, false);

  pushStation(extBevel, sealOuterSpec, slotInnerSpec, slotOrigin, false);

  // Optional 45-degree perimeter weatherstrip / foam tape seating groove around the seal block
  if (params.includeWeatherstripGroove && sealD >= 18) {
    const grooveDepth = Math.min(1.4, Math.max(0.6, (sealH - slotH - 2 * wall) * 0.35 + 0.5));
    // Ensure groove never thins top/bottom seal wall below 1.8 mm
    const maxSafeGroove = Math.max(0, Math.min(
      (sealH - slotH) * 0.5 - 1.8,
      (sealW - slotW) * 0.5 - 1.8,
      1.4
    ));
    const gd = Math.min(grooveDepth, maxSafeGroove);
    if (gd >= 0.45) {
      const zMid = sealD * 0.5;
      const gFlat = Math.min(6.0, sealD * 0.22);
      const z1 = zMid - gFlat * 0.5 - gd;
      const z2 = zMid - gFlat * 0.5;
      const z3 = zMid + gFlat * 0.5;
      const z4 = zMid + gFlat * 0.5 + gd;
      const groovedOuter = {
        cx: 0,
        cy: sealH * 0.5,
        w: sealW - 2 * gd,
        h: sealH - 2 * gd,
        r: Math.max(0.8, sealCornerR)
      };
      if (z1 > extBevel + 1.0 && z4 < sealD - 1.0) {
        pushStation(z1, sealOuterSpec, slotInnerSpec, slotOrigin, false);
        pushStation(z2, groovedOuter, slotInnerSpec, slotOrigin, false);
        pushStation(z3, groovedOuter, slotInnerSpec, slotOrigin, false);
        pushStation(z4, sealOuterSpec, slotInnerSpec, slotOrigin, false);
      }
    }
  }

  pushStation(sealD, sealOuterSpec, slotInnerSpec, slotOrigin, false);

  // =========================================================================
  // 2. OPTIONAL 45° INTERIOR STOP FLANGE LIP & BEVEL INTO LOFT SHELL
  //    Bottom (y = 0) stays dead flush so it NEVER collides with the window sill!
  // =========================================================================
  let zCur = sealD;
  if (lip >= 0.8) {
    const flangeW = sealW + 2 * lip;
    const flangeH = sealH + lip; // expands upward (+Y_print) only; bottom stays at y = 0!
    const flangeSpec = {
      cx: 0,
      cy: flangeH * 0.5,
      w: flangeW,
      h: flangeH,
      r: sealCornerR + 0.8
    };
    zCur += lip; // exact 45° self-supporting ramp!
    pushStation(zCur, flangeSpec, slotInnerSpec, slotOrigin, false);
    zCur += 3.0; // sturdy 3.0 mm stop flange shoulder
    pushStation(zCur, flangeSpec, slotInnerSpec, slotOrigin, false);
  }

  // Smooth inward bevel from seal/flange face onto the thin-walled lofted shell at t = 0
  const loftStartBevel = 2.6;
  zCur += loftStartBevel;
  const zLoftStart = zCur;

  const s0 = evaluateLoftCrossSection(layout, 0);
  pushStation(zLoftStart, {
    cx: s0.cx, cy: s0.cy,
    w: s0.w + 2 * wall, h: s0.h + 2 * wall, r: s0.r + wall
  }, {
    cx: s0.cx, cy: s0.cy,
    w: s0.w, h: s0.h, r: s0.r
  }, { x: s0.cx, y: s0.cy }, true);

  // =========================================================================
  // 3. CONSTANT-AREA AERODYNAMIC LOFT (t = 0 -> 1)
  // =========================================================================
  const loftSteps = 32;
  const loftLen = layout.loftLength;
  for (let k = 1; k <= loftSteps; k++) {
    const t = k / loftSteps;
    const z = zLoftStart + t * loftLen;
    const st = evaluateLoftCrossSection(layout, t);
    pushStation(z, {
      cx: st.cx, cy: st.cy,
      w: st.w + 2 * wall, h: st.h + 2 * wall, r: st.r + wall
    }, {
      cx: st.cx, cy: st.cy,
      w: st.w, h: st.h, r: st.r
    }, { x: st.cx, y: st.cy }, true);
  }
  const zLoftEnd = zLoftStart + loftLen;

  // =========================================================================
  // 4. CIRCULAR Ø100 mm FLEXIBLE HOSE SPIGOT COLLAR WITH 45° RETENTION BEADS
  // =========================================================================
  const collarOrigin = { x: ductCX, y: ductCY };
  const circleInnerSpec = (r) => ({ cx: ductCX, cy: ductCY, w: r * 2, h: r * 2, r });
  const circleOuterSpec = (r) => ({ cx: ductCX, cy: ductCY, w: r * 2, h: r * 2, r });

  const collarLen = params.collarLength;
  const zCollarTop = zLoftEnd + collarLen;

  if (params.includeHoseBarbs && collarLen >= 24) {
    // Positive hose depth-stop collar ring right at the base of the spigot (45° ramps!)
    const stopH = 2.4;
    pushStation(zLoftEnd + stopH, circleOuterSpec(ductOuterR + stopH), circleInnerSpec(ductBoreR), collarOrigin, false);
    pushStation(zLoftEnd + stopH + 2.2, circleOuterSpec(ductOuterR + stopH), circleInnerSpec(ductBoreR), collarOrigin, false);
    pushStation(zLoftEnd + stopH * 2 + 2.2, circleOuterSpec(ductOuterR), circleInnerSpec(ductBoreR), collarOrigin, false);

    // Two self-supporting 45° hose clamp retention beads spaced along the spigot
    const usableStart = zLoftEnd + stopH * 2 + 4.0;
    const usableEnd = zCollarTop - 5.0;
    const span = usableEnd - usableStart;
    if (span >= 12) {
      const barbR = 1.15;
      const beadCenters = span >= 22
        ? [usableStart + span * 0.34, usableStart + span * 0.72]
        : [usableStart + span * 0.50];
      for (const zb of beadCenters) {
        pushStation(zb - barbR - 0.5, circleOuterSpec(ductOuterR), circleInnerSpec(ductBoreR), collarOrigin, false);
        pushStation(zb - 0.5, circleOuterSpec(ductOuterR + barbR), circleInnerSpec(ductBoreR), collarOrigin, false);
        pushStation(zb + 0.5, circleOuterSpec(ductOuterR + barbR), circleInnerSpec(ductBoreR), collarOrigin, false);
        pushStation(zb + barbR + 0.5, circleOuterSpec(ductOuterR), circleInnerSpec(ductBoreR), collarOrigin, false);
      }
    }
  }

  // Lead-in nose bevel on spigot outer mouth + gentle inner inlet radius to minimize vena-contracta loss
  const noseBevel = Math.min(2.8, collarLen * 0.12);
  const outerNoseInset = Math.min(1.2, wall * 0.42);
  const innerInletFlare = Math.min(0.8, wall * 0.28);

  pushStation(zCollarTop - noseBevel, circleOuterSpec(ductOuterR), circleInnerSpec(ductBoreR), collarOrigin, false);
  pushStation(
    zCollarTop,
    circleOuterSpec(ductOuterR - outerNoseInset),
    circleInnerSpec(ductBoreR + innerInletFlare),
    collarOrigin,
    false
  );

  // =========================================================================
  // 5. STITCH ALL RINGS INTO ONE SINGLE-SHELL WATERTIGHT MANIFOLD MESH
  // =========================================================================
  const outerIdxRings = stations.map(st => st.outerPts.map(p => mb.addVertex(p.x, p.y, st.z)));
  const innerIdxRings = stations.map(st => st.innerPts.map(p => mb.addVertex(p.x, p.y, st.z)));

  // Bottom annular cap (facing -Z_print at pz = 0)
  for (let i = 0; i < nSeg; i++) {
    const j = (i + 1) % nSeg;
    mb.addQuadIdx(outerIdxRings[0][i], innerIdxRings[0][i], innerIdxRings[0][j], outerIdxRings[0][j]);
  }

  // Outer & Inner continuous skin walls + exact overhang measurement along loft
  let maxLoftOverhangDeg = 0;
  for (let k = 0; k < stations.length - 1; k++) {
    const oA = outerIdxRings[k];
    const oB = outerIdxRings[k + 1];
    const iA = innerIdxRings[k];
    const iB = innerIdxRings[k + 1];
    for (let i = 0; i < nSeg; i++) {
      const j = (i + 1) % nSeg;
      mb.addQuadIdx(oA[i], oA[j], oB[j], oB[i]);
      mb.addQuadIdx(iA[i], iB[i], iB[j], iA[j]);
    }
    if (stations[k].isLoft && stations[k + 1].isLoft) {
      const dOut = measureRingOverhangDeg(stations[k].outerPts, stations[k].z, stations[k + 1].outerPts, stations[k + 1].z, false);
      const dIn = measureRingOverhangDeg(stations[k].innerPts, stations[k].z, stations[k + 1].innerPts, stations[k + 1].z, true);
      if (dOut > maxLoftOverhangDeg) maxLoftOverhangDeg = dOut;
      if (dIn > maxLoftOverhangDeg) maxLoftOverhangDeg = dIn;
    }
  }

  // Top annular cap (facing +Z_print at pz = zCollarTop)
  const last = stations.length - 1;
  for (let i = 0; i < nSeg; i++) {
    const j = (i + 1) % nSeg;
    mb.addQuadIdx(outerIdxRings[last][i], outerIdxRings[last][j], innerIdxRings[last][j], innerIdxRings[last][i]);
  }

  mb.ensureOutwardWinding();

  // Center XY on print bed (Z stays at 0) and compute exact inverse assembly transform
  const { sx, sy, sz } = mb.shiftToBedOrigin(true);

  const part = createPart({
    id: 'window_duct_adapter',
    name: 'Window Exhaust Duct Adapter',
    category: 'duct',
    filename: '01_window_exhaust_duct_adapter.stl',
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0x38bdf8,
    roughness: 0.38,
    metalness: 0.10,
    cutawayGroup: true,
    assemblyTransform: {
      position: [-sx, sealD + sz, -sy],
      rotation: [Math.PI * 0.5, 0, 0]
    },
    explodedOffset: [0, 0, 0],
    printOrientationNote: `Prints upright on flat exterior window-seal face (Z=0) — ZERO supports needed! Max loft overhang: ${maxLoftOverhangDeg.toFixed(1)}°. Use 3–4 walls (PETG/ASA recommended for sunny windows).`,
    meta: {
      maxLoftOverhangDeg,
      zLoftStart,
      zLoftEnd,
      zCollarTop
    }
  });

  return {
    parts: [part],
    maxLoftOverhangDeg,
    zLoftStart,
    zLoftEnd,
    zCollarTop
  };
}
