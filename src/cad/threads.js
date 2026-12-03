/**
 * Watertight 3D-Printable Helical FDM Thread Primitives (Z-up mm).
 * Project-agnostic CAD engine — zero domain-specific imports.
 *
 * Uses exact phase-matched cylindrical grids (axial rings per pitch === radial segments)
 * so every quad diagonal follows a constant-phase helix line with zero staircasing,
 * exact 45-degree printable flanks, smooth Higbee lead-in/lead-out tapers, and
 * guaranteed single-shell 100% watertight manifold topology.
 */

import { ManifoldMeshBuilder } from './mesh-builder.js';

/**
 * Evaluates a normalized FDM-friendly truncated trapezoidal thread profile in [0, 1].
 * u in [0, 1) is the helical phase: 0 = middle of root, 0.5 = middle of crest.
 * Default proportions produce exact ~45° support-free flanks when radialDepth <= flankFrac * pitch.
 */
export function evalFdmThreadProfile(u, crestFrac = 0.14, rootFrac = 0.16) {
  let ph = u - Math.floor(u);
  if (ph < 0) ph += 1;

  const halfRoot = rootFrac * 0.5;
  const halfCrest = crestFrac * 0.5;
  const flank = Math.max(0.05, 0.5 - halfRoot - halfCrest);

  if (ph <= halfRoot || ph >= 1.0 - halfRoot) return 0.0;
  if (ph < halfRoot + flank) {
    return (ph - halfRoot) / flank;
  }
  if (ph <= 0.5 + halfCrest) return 1.0;
  return Math.max(0.0, (1.0 - halfRoot - ph) / flank);
}

/**
 * Smooth Higbee lead-in / lead-out envelope in [0, 1] so threads fade cleanly
 * into cylindrical rings at zStart and zEnd (prevents chipping & makes starting nuts effortless).
 */
function smoothLeadEnvelope(z, zStart, zEnd, fadeLen) {
  const f = Math.max(1e-4, Math.min(fadeLen, (zEnd - zStart) * 0.35));
  let env = 1.0;
  if (z - zStart < f) {
    const t = Math.max(0, Math.min(1, (z - zStart) / f));
    env = Math.min(env, t * t * (3 - 2 * t));
  }
  if (zEnd - z < f) {
    const t = Math.max(0, Math.min(1, (zEnd - z) / f));
    env = Math.min(env, t * t * (3 - 2 * t));
  }
  return env;
}

/**
 * Computes the boundary radius of an axis-aligned rounded rectangle [xMin, xMax] x [yMin, yMax]
 * containing the origin (0, 0) strictly in its interior, along ray angle `ang`.
 */
function roundedBoxRayRadius(ang, xMin, xMax, yMin, yMax, cornerR) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const halfW = (xMax - xMin) * 0.5;
  const halfH = (yMax - yMin) * 0.5;
  const r = Math.max(0, Math.min(cornerR, halfW - 0.05, halfH - 0.05));

  const tx = c > 1e-8 ? xMax / c : (c < -1e-8 ? xMin / c : Infinity);
  const ty = s > 1e-8 ? yMax / s : (s < -1e-8 ? yMin / s : Infinity);
  const tBox = Math.min(tx, ty);
  const bx = tBox * c;
  const by = tBox * s;

  const ixMin = xMin + r;
  const ixMax = xMax - r;
  const iyMin = yMin + r;
  const iyMax = yMax - r;

  if ((bx >= ixMin - 1e-6 && bx <= ixMax + 1e-6) || (by >= iyMin - 1e-6 && by <= iyMax + 1e-6) || r < 1e-4) {
    return tBox;
  }

  // Ray hits the rounded corner circle in the active quadrant
  const cx = bx > ixMax ? ixMax : ixMin;
  const cy = by > iyMax ? iyMax : iyMin;
  const bDot = c * cx + s * cy;
  const cTerm = cx * cx + cy * cy - r * r;
  const disc = Math.max(0, bDot * bDot - cTerm);
  return bDot + Math.sqrt(disc);
}

/**
 * Evaluates a point on the upper through-slot anti-rotation key lug cross-section at ray angle `ang`.
 * - For layFlat=true: lower half (y <= 0) matches the bi-flat round neck (radius shankR clamped at yMin),
 *   and upper half (y > 0) extends straight up to yMax with width ±shankR (100% convex, zero overhangs!).
 * - For layFlat=false: symmetric rounded stadium/rectangle spanning [xMin, xMax] x [yMin, yMax].
 */
function evalKeyLugPoint(ang, shankR, yMin, yMax, cornerR, layFlat, clampY) {
  if (!layFlat) {
    const r = roundedBoxRayRadius(ang, -shankR, shankR, yMin, yMax, cornerR);
    return [Math.cos(ang) * r, Math.sin(ang) * r];
  }
  const s = Math.sin(ang);
  if (s <= 0) {
    return [Math.cos(ang) * shankR, clampY(s * shankR)];
  }
  const r = roundedBoxRayRadius(ang, -shankR, shankR, -shankR, yMax, cornerR);
  return [Math.cos(ang) * r, Math.sin(ang) * r];
}

/**
 * Generates an internal helical thread wall inside a plate or nut bore centered at (cx, cy).
 * Returns the exact bottom and top boundary 2D polygon rings (CCW) so the caller can stitch
 * them directly into plate/nut caps with zero non-manifold edges!
 *
 * @param {ManifoldMeshBuilder} mb
 * @param {object} opts
 *   - cx, cy: bore center
 *   - zLow, zHigh: axial span of the bore
 *   - majorR: nominal thread major radius (bolt outer radius)
 *   - threadDepth: radial thread height (default 0.35 * pitch for ~45° flanks)
 *   - pitch: helical pitch in mm (e.g. 2.8)
 *   - clearance: radial thread clearance added to nut bore (e.g. 0.24 mm)
 *   - chamferZ: entry/exit chamfer height at zLow and zHigh (default 0.7)
 *   - segments: radial segments per turn (default 36; axial rings/pitch matches this!)
 * @returns {{ botLoop: Array<{x:number,y:number}>, topLoop: Array<{x:number,y:number}>, entryR: number }}
 */
export function addInternalThreadWall(mb, opts) {
  const {
    cx = 0,
    cy = 0,
    zLow = 0,
    zHigh = 12,
    majorR = 6.0,
    pitch = 2.8,
    threadDepth = pitch * 0.35,
    clearance = 0.24,
    chamferZ = 0.75,
    segments = 36
  } = opts;

  const nSeg = Math.max(16, Math.round(segments));
  const nutMajorR = majorR + clearance;
  const nutMinorR = Math.max(1.2, majorR - threadDepth + clearance);
  const chZ = Math.max(0.15, Math.min(chamferZ, (zHigh - zLow) * 0.16));
  const entryR = nutMajorR + Math.min(chZ * 0.85, 0.7);

  const zThread0 = zLow + chZ;
  const zThread1 = zHigh - chZ;
  const threadSpan = Math.max(0.2, zThread1 - zThread0);

  // Match axial ring step to pitch / nSeg so quad diagonal (s,k)->(s+1,k+1) lies along the exact helix!
  const stepZ = pitch / nSeg;
  const nSteps = Math.max(4, Math.round(threadSpan / stepZ));
  const fadeLen = Math.min(pitch * 0.55, threadSpan * 0.28);

  const rings = [];
  const makeCircleRing = (r, z) => {
    const idxs = new Array(nSeg);
    for (let s = 0; s < nSeg; s++) {
      const a = (s / nSeg) * Math.PI * 2;
      idxs[s] = mb.addVertex(cx + Math.cos(a) * r, cy + Math.sin(a) * r, z);
    }
    return idxs;
  };

  // Bottom chamfered lead-in ring
  rings.push(makeCircleRing(entryR, zLow));

  // Helical internal thread rings
  for (let k = 0; k <= nSteps; k++) {
    const z = zThread0 + (k / nSteps) * threadSpan;
    const env = smoothLeadEnvelope(z, zThread0, zThread1, fadeLen);
    const idxs = new Array(nSeg);
    for (let s = 0; s < nSeg; s++) {
      const a = (s / nSeg) * Math.PI * 2;
      // Right-hand helix: phase = (z - zThread0) / pitch - s / nSeg
      const phase = (z - zThread0) / pitch - s / nSeg;
      // For internal thread, bolt crest (prof=1) corresponds to nut root (nutMajorR),
      // and bolt root (prof=0) corresponds to nut inward crest (nutMinorR).
      const prof = evalFdmThreadProfile(phase);
      const rThread = nutMajorR - (1.0 - prof) * (nutMajorR - nutMinorR) * env;
      idxs[s] = mb.addVertex(cx + Math.cos(a) * rThread, cy + Math.sin(a) * rThread, z);
    }
    rings.push(idxs);
  }

  // Top chamfered lead-out ring
  rings.push(makeCircleRing(entryR, zHigh));

  // Emit inward-facing helical quads with diagonal (r0[s] -> r1[sNext]) aligned to helix!
  for (let k = 0; k < rings.length - 1; k++) {
    const r0 = rings[k];
    const r1 = rings[k + 1];
    for (let s = 0; s < nSeg; s++) {
      const sNext = (s + 1) % nSeg;
      mb.addQuadIdx(r0[s], r1[s], r1[sNext], r0[sNext]);
    }
  }

  // Return exact CCW 2D boundary polygons for stitching into bottom & top faces
  const botLoop = [];
  const topLoop = [];
  for (let s = 0; s < nSeg; s++) {
    const a = (s / nSeg) * Math.PI * 2;
    const pt = { x: cx + Math.cos(a) * entryR, y: cy + Math.sin(a) * entryR };
    botLoop.push(pt);
    topLoop.push({ x: pt.x, y: pt.y });
  }
  return { botLoop, topLoop, entryR, nutMajorR, nutMinorR };
}

/**
 * Builds a single-shell 100% watertight Ergonomic Star-Knob Thumb Nut with
 * wide clamping washer flange and internal FDM coarse helical threads.
 * Prints flat on Z=0 (flange down) with zero supports!
 */
export function buildThreadedStarKnob(opts = {}) {
  const {
    outerR = 16.0,
    lobeCount = 6,
    lobeDepth = 1.85,
    flangeR = 13.5,
    flangeH = 2.4,
    totalH = 13.0,
    majorR = 6.0,
    pitch = 2.8,
    threadDepth = pitch * 0.35,
    clearance = 0.24,
    segments = 36
  } = opts;

  // Ensure segment count is a clean multiple of lobeCount for crisp symmetric lobes
  const nSeg = Math.max(24, Math.round(segments / lobeCount) * lobeCount);
  const mb = new ManifoldMeshBuilder();

  // 1. Internal helical thread bore (sits from z=0 to z=totalH)
  const { entryR } = addInternalThreadWall(mb, {
    cx: 0,
    cy: 0,
    zLow: 0,
    zHigh: totalH,
    majorR,
    pitch,
    threadDepth,
    clearance,
    chamferZ: 0.8,
    segments: nSeg
  });

  // 2. Outer ergonomic star-knob + wide integrated clamping washer flange
  // Profile stations from z=0 up to z=totalH, each with nSeg vertices at matching angles!
  const botChamfer = 0.55;
  const topChamfer = 1.25;
  const neckZ = Math.min(flangeH + 1.4, totalH * 0.36);
  const gripBaseR = Math.max(flangeR - 0.4, outerR - lobeDepth);

  const evalLobeR = (ang, scale = 1.0) => {
    // Smooth cosine star-lobes with comfortable finger valleys
    const wave = 0.5 * (1.0 + Math.cos(ang * lobeCount));
    const shaped = Math.pow(wave, 1.35);
    return (outerR - lobeDepth + lobeDepth * shaped) * scale;
  };

  const outerStations = [
    { z: 0, fn: () => flangeR - botChamfer },
    { z: botChamfer, fn: () => flangeR },
    { z: flangeH, fn: () => flangeR },
    { z: neckZ, fn: (a) => evalLobeR(a, 1.0) },
    { z: totalH - topChamfer, fn: (a) => evalLobeR(a, 1.0) },
    { z: totalH, fn: (a) => Math.max(entryR + 1.4, evalLobeR(a, 1.0) - topChamfer) }
  ];

  // Guard against overly tight radial clearances on small knobs
  const minSafeOuter = entryR + 1.5;
  const outerRings = outerStations.map(st => {
    const idxs = new Array(nSeg);
    for (let s = 0; s < nSeg; s++) {
      const a = (s / nSeg) * Math.PI * 2;
      const r = Math.max(minSafeOuter, st.fn(a));
      idxs[s] = mb.addVertex(Math.cos(a) * r, Math.sin(a) * r, st.z);
    }
    return idxs;
  });

  // Outer wall quads (outward normals)
  for (let k = 0; k < outerRings.length - 1; k++) {
    const r0 = outerRings[k];
    const r1 = outerRings[k + 1];
    for (let s = 0; s < nSeg; s++) {
      const sNext = (s + 1) % nSeg;
      mb.addQuadIdx(r0[s], r0[sNext], r1[sNext], r1[s]);
    }
  }

  // Exact bottom & top annular caps stitching outerRings directly to inner thread entry rings
  const innerBot = new Array(nSeg);
  const innerTop = new Array(nSeg);
  for (let s = 0; s < nSeg; s++) {
    const a = (s / nSeg) * Math.PI * 2;
    const ix = Math.cos(a) * entryR;
    const iy = Math.sin(a) * entryR;
    innerBot[s] = mb.addVertex(ix, iy, 0);
    innerTop[s] = mb.addVertex(ix, iy, totalH);
  }

  const outBot = outerRings[0];
  const outTop = outerRings[outerRings.length - 1];
  for (let s = 0; s < nSeg; s++) {
    const sNext = (s + 1) % nSeg;
    // Bottom cap (normal -Z)
    mb.addQuadIdx(outBot[s], innerBot[s], innerBot[sNext], outBot[sNext]);
    // Top cap (normal +Z)
    mb.addQuadIdx(outTop[s], outTop[sNext], innerTop[sNext], innerTop[s]);
  }

  return mb;
}

/**
 * Builds a single-shell 100% watertight Flush Carriage T-Bolt with
 * prolonged rectangular anti-rotation head, optional upper through-slot key lug,
 * flat 90° OR 45° beveled bearing shoulder, and FDM coarse helical threads.
 *
 * Supports two print orientations:
 *  - layFlat = true (DEFAULT): Prints horizontally on the bed with bi-flat shaved shaft
 *    (y = -flatHalfY flat on Z_print = 0) and a prolonged +Y rectangular head + key lug
 *    rising straight up in +Z_print (5-10x stronger in tension, ZERO overhangs, ZERO supports!).
 *  - layFlat = false: Prints vertically on Z=0 with a symmetric prolonged rectangular head
 *    & key lug and full 360° smooth threads (ZERO supports!).
 *
 * Local bolt geometry before orientation:
 *  - Bolt axis is along +Z from z=0 (bottom of T-head) to z=totalLen (chamfered tip).
 *  - T-head anti-rotation wings span ±headHalfW along X (across the ruler channel).
 *  - T-head slot-length dimension spans [headYMin, headYMax] along Y (along the ruler slot).
 */
export function buildCarriageTBolt(opts = {}) {
  const {
    majorR = 6.0,
    pitch = 2.8,
    threadDepth = pitch * 0.35,
    headW = 17.7,            // Width across the ruler's underside T-channel (X)
    headL = 22.0,            // Symmetric head length along slot (Y) when layFlat=false
    headTailExt = 13.0,      // Extra +Y prolongation on lay-flat bolts (prints straight up on +Z_print!)
    headFlatH = 2.15,        // Vertical anti-rotation land height of T-head (flat-90 / bevel-45)
    headTotalH = 2.25,       // Total T-head height (flat-90 / bevel-45) OR outer claw wing tip height (reverse-chamfer)
    headShoulderStyle = 'flat-90', // 'reverse-chamfer' | 'flat-90' | 'bevel-45'
    troughZ = 1.35,          // Reverse-chamfer central trough floor Z (local)
    troughHalfX = 6.65,      // Reverse-chamfer inner ramp start X (> shankR)
    wingTipFlat = 0.30,      // Small flat top land at outer edge of reverse-chamfer claw wing
    keyLugLen = 2.9,         // Height of upper through-slot anti-rotation key lug above T-head/trough
    neckLen = 0.8,           // Smooth round unthreaded pivot neck above key lug (for crossing top arm)
    threadLen = 17.5,        // Threaded shaft length
    layFlat = true,
    flatHalfY = 4.4,         // Half-thickness between opposing flat sides of shaft when layFlat=true
    segments = 48
  } = opts;

  const nSeg = Math.max(24, Math.round(segments));
  const minorR = Math.max(1.2, majorR - threadDepth);
  const shankR = majorR - 0.15; // Smooth unthreaded neck slightly under major dia for effortless slot glide
  const headHalfX = headW * 0.5;
  const headYMin = layFlat ? -flatHalfY : -Math.max(headL * 0.5, majorR + 0.4);
  const headYMax = layFlat
    ? (flatHalfY + Math.max(0, headTailExt))
    : Math.max(headL * 0.5, majorR + 0.4);
  const headCornerR = Math.min(1.6, Math.min(Math.abs(headYMin), headYMax) * 0.35, headHalfX * 0.25);
  const keyCornerR = Math.min(1.4, shankR * 0.32);

  const isReverseChamfer = headShoulderStyle === 'reverse-chamfer';
  const flatHeadShoulder = headShoulderStyle === 'flat-90';
  const hasKeyLug = keyLugLen > 0.25;

  const zHeadBot = 0;
  const zHeadChamf = 0.35;
  const zHeadFlatTop = Math.max(zHeadChamf + 0.3, headFlatH);
  const zTrough = Math.max(0.95, troughZ);
  const zWingTop = Math.max(zTrough + 0.45, headTotalH);
  const zHeadTop = isReverseChamfer
    ? zTrough
    : (flatHeadShoulder
        ? Math.max(zHeadFlatTop + 0.08, headTotalH)
        : Math.max(zHeadFlatTop + 0.6, headTotalH));
  const zKeyTop = hasKeyLug ? (zHeadTop + keyLugLen) : zHeadTop;
  const zKeyEnd = hasKeyLug ? (zKeyTop + 0.20) : zHeadTop;
  const zThread0 = zKeyEnd + Math.max(0.45, neckLen);
  const zThread1 = zThread0 + Math.max(pitch * 2.0, threadLen);
  const tipChamfH = Math.min(1.1, threadDepth + 0.2);
  const zTip = zThread1 + tipChamfH;

  const localMb = new ManifoldMeshBuilder();

  // Helper to clamp Y cleanly for lay-flat bi-flat round shaft & threads
  const clampY = (y) => (layFlat ? Math.max(-flatHalfY, Math.min(flatHalfY, y)) : y);

  // For reverse-chamfer claw heads, inset key lug slightly from +Y (and -Y when vertical)
  // so it sits strictly inside the flat central trough floor!
  const keyYMin = isReverseChamfer ? (layFlat ? headYMin : headYMin + 0.5) : headYMin;
  const keyYMax = isReverseChamfer ? Math.max(flatHalfY + 0.5, headYMax - 0.5) : headYMax;

  // Build stacked nSeg-vertex rings in local Z-up bolt coordinates (strictly increasing Z!)
  const rings = [];

  const pushBoxRing = (z, hx, yMin, yMax, cr) => {
    const idxs = new Array(nSeg);
    for (let s = 0; s < nSeg; s++) {
      const a = (s / nSeg) * Math.PI * 2;
      const r = roundedBoxRayRadius(a, -hx, hx, yMin, yMax, cr);
      idxs[s] = localMb.addVertex(Math.cos(a) * r, Math.sin(a) * r, z);
    }
    rings.push(idxs);
  };

  const evalKeyRingPts = () => {
    const pts = new Array(nSeg);
    for (let s = 0; s < nSeg; s++) {
      const a = (s / nSeg) * Math.PI * 2;
      const [x, y] = evalKeyLugPoint(a, shankR, keyYMin, keyYMax, keyCornerR, layFlat, clampY);
      pts[s] = { x, y };
    }
    return pts;
  };

  const pushKeyLugRing = (z, prePts = null) => {
    const pts = prePts || evalKeyRingPts();
    const idxs = new Array(nSeg);
    for (let s = 0; s < nSeg; s++) {
      idxs[s] = localMb.addVertex(pts[s].x, pts[s].y, z);
    }
    rings.push(idxs);
    return pts;
  };

  const pushCircleRing = (z, r) => {
    const idxs = new Array(nSeg);
    for (let s = 0; s < nSeg; s++) {
      const a = (s / nSeg) * Math.PI * 2;
      idxs[s] = localMb.addVertex(Math.cos(a) * r, clampY(Math.sin(a) * r), z);
    }
    rings.push(idxs);
  };

  if (isReverseChamfer) {
    // =========================================================================
    // REVERSE-CHAMFER INWARD-LOCKING CLAW T-HEAD (Pulls ruler rails together!)
    // Built as an exact single-shell extruded U-claw base stitched 1:1 into
    // the upper key lug & threaded shaft at z = zTrough with 0.0° overhangs!
    // =========================================================================
    const xTrough = Math.min(headHalfX - 0.65, Math.max(shankR + 0.35, troughHalfX));
    const xWingPeak = Math.max(xTrough + 0.25, headHalfX - Math.max(0.15, wingTipFlat));
    const botChamf = 0.30;

    // 1. Key lug base ring at z = zTrough (rings[0] — NO pole cap, stitched into U-base!)
    const keyPts = pushKeyLugRing(zTrough);

    // Find exact contiguous vertices of keyPts lying on the flat bed face y = headYMin (layFlat only)
    const flatIndices = [];
    if (layFlat) {
      for (let s = 0; s < nSeg; s++) {
        if (Math.abs(keyPts[s].y - headYMin) < 1e-4) flatIndices.push(s);
      }
    }

    // Open U-base outer chain in (x, z), going CCW from (-xTrough, zTrough) around bottom to (+xTrough, zTrough)
    const uOuterChain = [
      { x: -xTrough, z: zTrough },
      { x: -xWingPeak, z: zWingTop },
      { x: -headHalfX, z: zWingTop },
      { x: -headHalfX, z: botChamf },
      { x: -headHalfX + botChamf, z: 0 },
      { x: +headHalfX - botChamf, z: 0 },
      { x: +headHalfX, z: botChamf },
      { x: +headHalfX, z: zWingTop },
      { x: +xWingPeak, z: zWingTop },
      { x: +xTrough, z: zTrough }
    ];

    // Helper to triangulate an XZ polygon at y = yVal and append with exact outward winding
    const emitXZCap = (xzPolyCCW, yVal, facePlusY) => {
      const capMb = new ManifoldMeshBuilder();
      capMb.addTriangulatedZ(
        xzPolyCCW.map(p => ({ x: p.x, y: p.z })),
        [],
        0,
        true
      );
      localMb.appendMapped(capMb, (u, v) => [u, yVal, v], facePlusY);
    };

    // 2. Front cap at y = headYMin (normal -Y, sits flat on Z_print = 0 when layFlat!)
    //    Includes exact flatIndices vertices along z = zTrough so key lug wall stitches 1:1!
    const frontCapPoly = uOuterChain.slice();
    if (flatIndices.length > 0) {
      for (let k = flatIndices.length - 1; k >= 0; k--) {
        frontCapPoly.push({ x: keyPts[flatIndices[k]].x, z: zTrough });
      }
    }
    emitXZCap(frontCapPoly, headYMin, false);

    // 3. Back cap at y = headYMax (normal +Y, top face of prolonged head when layFlat!)
    emitXZCap(uOuterChain, headYMax, true);

    // 4. Extruded walls of the U-claw base along Y from headYMin to headYMax
    for (let i = 0; i < uOuterChain.length - 1; i++) {
      const p0 = uOuterChain[i];
      const p1 = uOuterChain[i + 1];
      const v00 = localMb.addVertex(p0.x, headYMin, p0.z);
      const v10 = localMb.addVertex(p1.x, headYMin, p1.z);
      const v11 = localMb.addVertex(p1.x, headYMax, p1.z);
      const v01 = localMb.addVertex(p0.x, headYMax, p0.z);
      localMb.addQuadIdx(v00, v01, v11, v10);
    }

    // 5. Flat central trough floor at z = zTrough (normal +Z) stitching U-base to keyPts!
    if (flatIndices.length > 0) {
      const firstFlat = flatIndices[0];
      const lastFlat = flatIndices[flatIndices.length - 1];
      const troughFloorPoly = [
        { x: keyPts[lastFlat].x, y: headYMin },
        { x: +xTrough, y: headYMin },
        { x: +xTrough, y: headYMax },
        { x: -xTrough, y: headYMax },
        { x: -xTrough, y: headYMin },
        { x: keyPts[firstFlat].x, y: headYMin }
      ];
      // Walk backwards (CW) around all non-flat keyPts from firstFlat-1 down to lastFlat+1
      let s = (firstFlat - 1 + nSeg) % nSeg;
      while (s !== lastFlat) {
        troughFloorPoly.push({ x: keyPts[s].x, y: keyPts[s].y });
        s = (s - 1 + nSeg) % nSeg;
      }
      localMb.addTriangulatedZ(troughFloorPoly, [], zTrough, true);
    } else {
      const troughRect = [
        { x: -xTrough, y: headYMin },
        { x: +xTrough, y: headYMin },
        { x: +xTrough, y: headYMax },
        { x: -xTrough, y: headYMax }
      ];
      localMb.addTriangulatedZ(troughRect, [keyPts], zTrough, true);
    }
  } else {
    // =========================================================================
    // STANDARD FLAT-90° OR LEGACY 45° BEVEL T-HEAD
    // =========================================================================
    // 1. T-head bottom chamfer + full-height vertical anti-rotation flats
    const botInset = 0.35;
    pushBoxRing(
      zHeadBot,
      headHalfX - botInset,
      layFlat ? headYMin : (headYMin + botInset),
      headYMax - botInset,
      Math.max(0.4, headCornerR - 0.2)
    );
    pushBoxRing(zHeadChamf, headHalfX, headYMin, headYMax, headCornerR);
    pushBoxRing(zHeadFlatTop, headHalfX, headYMin, headYMax, headCornerR);

    // 2. Shoulder transition from T-head to upper key lug (or round neck)
    if (flatHeadShoulder) {
      if (hasKeyLug) {
        pushKeyLugRing(zHeadTop);
      } else {
        pushCircleRing(zHeadTop, shankR);
      }
    } else {
      const shoulderSteps = 4;
      for (let i = 1; i <= shoulderSteps; i++) {
        const t = i / shoulderSteps;
        const z = zHeadFlatTop + t * (zHeadTop - zHeadFlatTop);
        const idxs = new Array(nSeg);
        for (let s = 0; s < nSeg; s++) {
          const a = (s / nSeg) * Math.PI * 2;
          const rStart = roundedBoxRayRadius(a, -headHalfX, headHalfX, headYMin, headYMax, headCornerR);
          const x0 = Math.cos(a) * rStart;
          const y0 = Math.sin(a) * rStart;
          let x1, y1;
          if (hasKeyLug) {
            [x1, y1] = evalKeyLugPoint(a, shankR, keyYMin, keyYMax, keyCornerR, layFlat, clampY);
          } else {
            x1 = Math.cos(a) * shankR;
            y1 = clampY(Math.sin(a) * shankR);
          }
          idxs[s] = localMb.addVertex(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z);
        }
        rings.push(idxs);
      }
    }
  }

  // 3. Upper through-slot anti-rotation key lug (rides inside bottom arm's vertical slot,
  //    then transitions cleanly back to the round bi-flat shaft below the crossing top arm!)
  if (hasKeyLug) {
    pushKeyLugRing(zKeyTop);
    pushCircleRing(zKeyEnd, shankR);
  }

  // 4. Smooth round unthreaded pivot neck (for free 360° rotation of the crossing top arm)
  if (zThread0 - 0.15 > zKeyEnd + 0.05) {
    pushCircleRing(zThread0 - 0.15, shankR);
  }

  // 5. Phase-matched helical external thread
  const threadSpan = zThread1 - zThread0;
  const stepZ = pitch / nSeg;
  const nSteps = Math.max(6, Math.round(threadSpan / stepZ));
  const fadeLen = Math.min(pitch * 0.55, threadSpan * 0.25);

  for (let k = 0; k <= nSteps; k++) {
    const z = zThread0 + (k / nSteps) * threadSpan;
    const env = smoothLeadEnvelope(z, zThread0, zThread1, fadeLen);
    const idxs = new Array(nSeg);
    for (let s = 0; s < nSeg; s++) {
      const a = (s / nSeg) * Math.PI * 2;
      const phase = (z - zThread0) / pitch - s / nSeg;
      const prof = evalFdmThreadProfile(phase);
      const r = minorR + (majorR - minorR) * prof * env;
      idxs[s] = localMb.addVertex(Math.cos(a) * r, clampY(Math.sin(a) * r), z);
    }
    rings.push(idxs);
  }

  // 6. Chamfered bolt tip for easy thumb-nut starting
  const tipR = Math.max(1.2, minorR - tipChamfH * 0.85);
  pushCircleRing(zTip, tipR);

  // Emit bottom cap pole fan (only when NOT reverse-chamfer, since U-base caps the bottom!)
  if (!isReverseChamfer) {
    const botPole = localMb.addVertex(0, 0, zHeadBot);
    const firstRing = rings[0];
    for (let s = 0; s < nSeg; s++) {
      const sNext = (s + 1) % nSeg;
      localMb.addTriIdx(botPole, firstRing[sNext], firstRing[s]);
    }
  }

  // Emit side wall quads with exact helical diagonal (r0[s] -> r1[sNext])
  for (let k = 0; k < rings.length - 1; k++) {
    const r0 = rings[k];
    const r1 = rings[k + 1];
    for (let s = 0; s < nSeg; s++) {
      const sNext = (s + 1) % nSeg;
      localMb.addQuadIdx(r0[s], r0[sNext], r1[sNext], r1[s]);
    }
  }

  // Emit top cap pole fan (upward normal +Z)
  const topPole = localMb.addVertex(0, 0, zTip);
  const lastRing = rings[rings.length - 1];
  for (let s = 0; s < nSeg; s++) {
    const sNext = (s + 1) % nSeg;
    localMb.addTriIdx(lastRing[s], lastRing[sNext], topPole);
  }

  if (!layFlat) {
    // Vertical print orientation: already flat on Z=0!
    return {
      mesh: localMb,
      totalLen: zTip,
      headTotalH,
      flatHalfY: Math.abs(headYMin),
      headLength: headYMax - headYMin,
      layFlat: false
    };
  }

  // Lay-flat print orientation:
  // Rotate so bolt axis (+Z_local) -> +Y_print (centered at Y=0),
  // T-head wings (X_local) -> -X_print,
  // Bi-flat face (-flatHalfY in Y_local) -> Z_print = 0 (prolonged +Y head rises straight up in +Z_print!).
  const printMb = new ManifoldMeshBuilder();
  const zMid = zTip * 0.5;
  printMb.appendMapped(
    localMb,
    (x, y, z) => [-x, z - zMid, y + flatHalfY],
    false
  );

  return {
    mesh: printMb,
    totalLen: zTip,
    headTotalH,
    flatHalfY,
    headLength: headYMax - headYMin,
    zMid,
    layFlat: true
  };
}
