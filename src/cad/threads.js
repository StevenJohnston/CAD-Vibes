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
 * Computes the boundary radius of an axis-aligned rounded rectangle along ray angle `ang`.
 */
function roundedRectRayRadius(ang, halfX, halfY, cornerR) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const ac = Math.abs(c);
  const as = Math.abs(s);
  const r = Math.max(0, Math.min(cornerR, halfX - 0.05, halfY - 0.05));
  const ix = Math.max(0, halfX - r);
  const iy = Math.max(0, halfY - r);

  // Check if ray intersects the flat side segments first
  const tx = ac > 1e-8 ? halfX / ac : Infinity;
  const ty = as > 1e-8 ? halfY / as : Infinity;
  const tBox = Math.min(tx, ty);
  const bx = tBox * ac;
  const by = tBox * as;
  if (bx <= ix + 1e-6 || by <= iy + 1e-6 || r < 1e-4) {
    return tBox;
  }

  // Ray hits the rounded corner circle centered at (ix, iy) with radius r
  const bDot = ac * ix + as * iy;
  const cTerm = ix * ix + iy * iy - r * r;
  const disc = Math.max(0, bDot * bDot - cTerm);
  return bDot + Math.sqrt(disc);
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
 * Builds a single-shell 100% watertight Flush 45° Tapered Carriage T-Bolt with
 * FDM coarse helical threads.
 *
 * Supports two print orientations:
 *  - layFlat = true (DEFAULT): Prints horizontally on the bed with bi-flat shaved shaft
 *    and matching T-head height so filament runs continuously lengthwise (5-10x stronger
 *    in tension, zero Z-layer shear weakness, zero supports!).
 *  - layFlat = false: Prints vertically on Z=0 (full 360° smooth threads, zero flats).
 *
 * Local bolt geometry before orientation:
 *  - Bolt axis is along +Z from z=0 (bottom of T-head) to z=totalLen (chamfered tip).
 *  - T-head anti-rotation wings span ±headHalfW along X (across the ruler slot).
 *  - T-head slot-length dimension spans ±headHalfL along Y (along the ruler slot).
 *  - For layFlat, Y is clamped to [-flatHalfY, +flatHalfY] and headHalfL === flatHalfY,
 *    then mapped onto the bed so the bolt lies flat along +X with flat sides at Z=0 and Z=2*flatHalfY.
 */
export function buildCarriageTBolt(opts = {}) {
  const {
    majorR = 6.0,
    pitch = 2.8,
    threadDepth = pitch * 0.35,
    headW = 15.2,        // Width across the ruler's underside T-channel (X)
    headL = 8.8,         // Length along the ruler slot (Y); equals 2*flatHalfY when layFlat
    headFlatH = 1.15,    // Vertical anti-rotation land height of T-head
    headTotalH = 3.3,    // Total T-head height incl. 45° self-centering bevel shoulder
    neckLen = 2.6,       // Smooth unthreaded pivot neck above T-head (maximizes shear strength)
    threadLen = 17.5,    // Threaded shaft length
    layFlat = true,
    flatHalfY = 4.4,     // Half-thickness between opposing flat sides when layFlat=true
    segments = 36
  } = opts;

  const nSeg = Math.max(20, Math.round(segments));
  const minorR = Math.max(1.2, majorR - threadDepth);
  const shankR = majorR - 0.15; // Smooth unthreaded neck slightly under major dia for effortless slot glide
  const headHalfX = headW * 0.5;
  const headHalfY = layFlat ? flatHalfY : Math.max(headL * 0.5, majorR + 0.8);
  const headCornerR = Math.min(1.6, headHalfY * 0.35, headHalfX * 0.25);

  const zHeadBot = 0;
  const zHeadChamf = 0.35;
  const zHeadFlatTop = Math.max(zHeadChamf + 0.3, headFlatH);
  const zHeadTop = Math.max(zHeadFlatTop + 0.6, headTotalH);
  const zThread0 = zHeadTop + Math.max(0.6, neckLen);
  const zThread1 = zThread0 + Math.max(pitch * 2.0, threadLen);
  const tipChamfH = Math.min(1.1, threadDepth + 0.2);
  const zTip = zThread1 + tipChamfH;

  const localMb = new ManifoldMeshBuilder();

  // Helper to clamp Y cleanly for lay-flat bi-flat profile
  const clampY = (y) => (layFlat ? Math.max(-flatHalfY, Math.min(flatHalfY, y)) : y);

  // Build stacked nSeg-vertex rings in local Z-up bolt coordinates
  const rings = [];

  const pushRectRing = (z, hx, hy, cr) => {
    const idxs = new Array(nSeg);
    for (let s = 0; s < nSeg; s++) {
      const a = (s / nSeg) * Math.PI * 2;
      const r = roundedRectRayRadius(a, hx, hy, cr);
      const x = Math.cos(a) * r;
      const y = clampY(Math.sin(a) * r);
      idxs[s] = localMb.addVertex(x, y, z);
    }
    rings.push(idxs);
  };

  const pushCircleRing = (z, r) => {
    const idxs = new Array(nSeg);
    for (let s = 0; s < nSeg; s++) {
      const a = (s / nSeg) * Math.PI * 2;
      idxs[s] = localMb.addVertex(Math.cos(a) * r, clampY(Math.sin(a) * r), z);
    }
    rings.push(idxs);
  };

  // 1. T-head bottom chamfer + vertical anti-rotation flats
  const botInset = 0.35;
  pushRectRing(zHeadBot, headHalfX - botInset, Math.max(1.0, headHalfY - (layFlat ? 0 : botInset)), Math.max(0.4, headCornerR - 0.2));
  pushRectRing(zHeadChamf, headHalfX, headHalfY, headCornerR);
  pushRectRing(zHeadFlatTop, headHalfX, headHalfY, headCornerR);

  // 2. Smooth 45° beveled shoulder transitioning T-head into the cylindrical/bi-flat neck
  const shoulderSteps = 4;
  for (let i = 1; i <= shoulderSteps; i++) {
    const t = i / shoulderSteps;
    const z = zHeadFlatTop + t * (zHeadTop - zHeadFlatTop);
    const idxs = new Array(nSeg);
    for (let s = 0; s < nSeg; s++) {
      const a = (s / nSeg) * Math.PI * 2;
      const rStart = roundedRectRayRadius(a, headHalfX, headHalfY, headCornerR);
      const rEnd = shankR;
      const r = rStart + (rEnd - rStart) * t;
      idxs[s] = localMb.addVertex(Math.cos(a) * r, clampY(Math.sin(a) * r), z);
    }
    rings.push(idxs);
  }

  // 3. Smooth unthreaded pivot neck (optional slight step down to minorR at thread start)
  pushCircleRing(zThread0 - 0.15, shankR);

  // 4. Phase-matched helical external thread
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

  // 5. Chamfered bolt tip for easy thumb-nut starting
  const tipR = Math.max(1.2, minorR - tipChamfH * 0.85);
  pushCircleRing(zTip, tipR);

  // Emit bottom cap pole fan (downward normal -Z)
  const botPole = localMb.addVertex(0, 0, zHeadBot);
  const firstRing = rings[0];
  for (let s = 0; s < nSeg; s++) {
    const sNext = (s + 1) % nSeg;
    localMb.addTriIdx(botPole, firstRing[sNext], firstRing[s]);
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
      flatHalfY: headHalfY,
      layFlat: false
    };
  }

  // Lay-flat print orientation:
  // Rotate so bolt axis (+Z_local) -> +Y_print (centered at Y=0),
  // T-head wings (X_local) -> -X_print,
  // Bi-flat face (-flatHalfY in Y_local) -> Z_print = 0!
  // Check Jacobian determinant of (x, y, z) -> (-x, z - zMid, y + flatHalfY):
  //   det([[-1,0,0],[0,0,1],[0,1,0]]) = (-1)*(0 - 1) = +1 (right-handed rotation, preserves winding!)
  // Bonus: in XYZ Euler order, rotation [PI/2, alpha, 0] stands the bolt upright along +Z_world
  // and rotates the T-head wings cleanly to angle `alpha` in the XY plane with zero gimbal lock!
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
    zMid,
    layFlat: true
  };
}
