/**
 * Parametric Angle-izer Slotted Ruler Arm Mesh Builder (Z-up mm).
 *
 * Key 3D-Printing & Mechanical Features:
 *   - Semicircular obround ends maximize flat-diagonal length on rectangular print beds.
 *   - Underside 45° self-centering beveled T-channel recesses the T-bolt head 100% FLUSH
 *     inside the arm (zero protruding bolt heads, sits dead-flat on stained glass/wood/tile)
 *     while locking the T-bolt against spinning for one-handed tightening — ZERO supports!
 *   - Crisp top-face engraved dual scale (Metric cm / 5 mm + Imperial inches / 1/4")
 *     with zero-island stencil numerals safely inset from both outer and slot edges.
 *   - Guaranteed 100% single-shell watertight manifold topology.
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeSlot2D,
  makeRect2D
} from '../../../cad/geom2d.js';
import {
  buildStencilTextLoops,
  addEngravedStencilPockets
} from '../../../cad/stencil-text.js';

/**
 * Computes exact underside T-channel and through-slot geometry for a given parameter set.
 * Supports three T-slot profiles:
 *   - 'reverse-chamfer' (DEFAULT): Inward-sloping ~29° reverse-chamfer shelf — tightening
 *     the nut actively PULLS the two ruler rails together instead of bowing them apart!
 *     Prints upside-down on Z=0 with 0.0° overhangs & zero supports.
 *   - 'flat-90': Flat 90° horizontal bearing shelf (neutral clamp, prints upside-down, 0.0° overhangs).
 *   - 'bevel-45' (Legacy): 45° outward underside bevel printed right-side up (drop-in for existing arms).
 */
export function computeArmSlotProfile(params) {
  const H = params.armThickness;
  const W = params.armWidth;
  const slotW = params.threadDia + params.slotClearance * 2.0;
  const style = ['reverse-chamfer', 'flat-90', 'bevel-45'].includes(params.tSlotStyle)
    ? params.tSlotStyle
    : 'reverse-chamfer';

  if (style === 'reverse-chamfer') {
    const lipFlat = 0.50; // Sturdy flat top land on inner locking ridge (clean 0.4 mm nozzle print)
    const lipW = slotW + lipFlat * 2.0;
    const maxShelfByWidth = Math.max(1.4, (W - slotW - 13.0) * 0.5);
    const shelfRun = Math.min(2.8, maxShelfByWidth);
    const channelW = slotW + shelfRun * 2.0;
    const rampRun = Math.max(0.8, shelfRun - lipFlat);

    const zInner = Math.max(1.35, Number((H * 0.29).toFixed(2)));
    const chamferDrop = Math.min(
      rampRun * 0.62,
      Math.max(0.85, Number(((H - zInner - 2.2) * 0.62).toFixed(2)))
    );
    const zOuter = Number((zInner + chamferDrop).toFixed(2));
    const rampAngleDeg = Number(((Math.atan2(chamferDrop, rampRun) * 180) / Math.PI).toFixed(1));

    return {
      style: 'reverse-chamfer',
      isReverseChamfer: true,
      isFlat90: false,
      isUpsideDownPrint: true,
      H,
      W,
      slotW,
      lipFlat,
      lipW,
      channelW,
      bevelRun: shelfRun,
      rampRun,
      chamferDrop,
      rampAngleDeg,
      pocketDepth: zOuter,
      zInner,
      zOuter,
      zBevelBot: zInner,
      zBevelTop: zOuter,
      zInnerPrint: Number((H - zInner).toFixed(4)),
      zOuterPrint: Number((H - zOuter).toFixed(4)),
      zShelfPrint: Number((H - zOuter).toFixed(4)),
      sideWallTop: (W - slotW) * 0.5,
      sideWallBot: (W - channelW) * 0.5
    };
  }

  if (style === 'flat-90') {
    // Generous flat horizontal bearing shelf while preserving solid side rails >= 6.5 mm/side
    const maxShelfByWidth = Math.max(1.4, (W - slotW - 13.0) * 0.5);
    const shelfRun = Math.min(2.6, maxShelfByWidth);
    const channelW = slotW + shelfRun * 2.0;
    const pocketDepth = Math.min(2.75, Math.max(1.85, Number((H * 0.42).toFixed(2))));

    return {
      style: 'flat-90',
      isReverseChamfer: false,
      isFlat90: true,
      isUpsideDownPrint: true,
      H,
      W,
      slotW,
      lipFlat: 0,
      lipW: slotW,
      channelW,
      bevelRun: shelfRun,
      rampRun: shelfRun,
      chamferDrop: 0,
      rampAngleDeg: 0,
      pocketDepth,
      zInner: pocketDepth,
      zOuter: pocketDepth,
      zBevelBot: pocketDepth,
      zBevelTop: pocketDepth,
      zInnerPrint: Number((H - pocketDepth).toFixed(4)),
      zOuterPrint: Number((H - pocketDepth).toFixed(4)),
      zShelfPrint: Number((H - pocketDepth).toFixed(4)),
      sideWallTop: (W - slotW) * 0.5,
      sideWallBot: (W - channelW) * 0.5
    };
  }

  // Legacy 45° bevel: keep strictly printable & leave solid side rails >= 6.5 mm per side
  const maxBevelByWidth = Math.max(1.2, (W - slotW - 13.0) * 0.5);
  const maxBevelByThick = Math.max(1.2, H - 3.0);
  const bevelRun = Math.min(2.3, maxBevelByWidth, maxBevelByThick);

  const channelW = slotW + bevelRun * 2.0;
  const zBevelBot = Math.min(1.45, Math.max(1.0, H * 0.23));
  const zBevelTop = zBevelBot + bevelRun;

  return {
    style: 'bevel-45',
    isReverseChamfer: false,
    isFlat90: false,
    isUpsideDownPrint: false,
    H,
    W,
    slotW,
    lipFlat: 0,
    lipW: slotW,
    channelW,
    bevelRun,
    rampRun: bevelRun,
    chamferDrop: bevelRun,
    rampAngleDeg: -45,
    pocketDepth: zBevelTop,
    zInner: zBevelTop,
    zOuter: zBevelBot,
    zBevelBot,
    zBevelTop,
    zInnerPrint: H - zBevelTop,
    zOuterPrint: H - zBevelBot,
    zShelfPrint: H - zBevelTop,
    sideWallTop: (W - slotW) * 0.5,
    sideWallBot: (W - channelW) * 0.5
  };
}

/**
 * Emits watertight internal T-channel walls for any of the three T-slot styles.
 * All three loops (slotLoop, lipLoop, channelLoop) must share identical vertex counts.
 */
export function addTSlotChannelWalls(mb, slotProf, slotLoop, lipLoop, channelLoop) {
  const { isReverseChamfer, isFlat90, H, zBevelBot, zBevelTop, zInnerPrint, zOuterPrint, zShelfPrint } = slotProf;

  if (isReverseChamfer) {
    // Upside-down print (0.0° overhangs!):
    //   1. Lower through-slot vertical wall (0 .. zInnerPrint)
    mb.addWallLoop(slotLoop, 0, zInnerPrint, true);
    //   2. Sturdy flat inner ridge top at zInnerPrint (normal +Z)
    mb.addTriangulatedZ(lipLoop, [slotLoop], zInnerPrint, true);
    //   3. Upward/outward-facing reverse-chamfer ramp (lipLoop @ zInnerPrint -> channelLoop @ zOuterPrint)
    const n = lipLoop.length;
    const lipIdx = lipLoop.map(p => mb.addVertex(p.x, p.y, zInnerPrint));
    const chanIdx = channelLoop.map(p => mb.addVertex(p.x, p.y, zOuterPrint));
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      mb.addQuadIdx(lipIdx[i], chanIdx[i], chanIdx[j], lipIdx[j]);
    }
    //   4. Upper outer channel vertical wall (zOuterPrint .. H)
    mb.addWallLoop(channelLoop, zOuterPrint, H, true);
    return;
  }

  if (isFlat90) {
    mb.addWallLoop(slotLoop, 0, zShelfPrint, true);
    mb.addTriangulatedZ(channelLoop, [slotLoop], zShelfPrint, true);
    mb.addWallLoop(channelLoop, zShelfPrint, H, true);
    return;
  }

  // Legacy 45° bevel (right-side up print)
  mb.addWallLoop(channelLoop, 0, zBevelBot, true);
  const n = channelLoop.length;
  const botIdx = channelLoop.map(p => mb.addVertex(p.x, p.y, zBevelBot));
  const topIdx = slotLoop.map(p => mb.addVertex(p.x, p.y, zBevelTop));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    mb.addQuadIdx(botIdx[i], topIdx[i], topIdx[j], botIdx[j]);
  }
  mb.addWallLoop(slotLoop, zBevelTop, H, true);
}

/**
 * Generates watertight engraved ruler tick marks and zero-island stencil labels
 * strictly inside the top flat rails (+Y Metric, -Y Imperial).
 * When `flippedForBedDown` is true, mirrors Y so markings printed face-down on Z=0
 * read right-side up when the arm is flipped over during assembly.
 */
function buildRulerScaleLoops(armLength, slotHalfC, slotProf, scaleMode, flippedForBedDown = false) {
  if (scaleMode === 'smooth') return [];

  const { W, slotW } = slotProf;
  const railInnerY = slotW * 0.5 + 0.95;
  const railOuterY = W * 0.5 - 0.85;
  const railSpan = railOuterY - railInnerY;
  if (railSpan < 3.6) return [];

  const loops = [];
  const xTipStart = -armLength * 0.5;
  // Keep markings cleanly inside the straight parallel section (clear of semicircular endcaps)
  const xMinSafe = -slotHalfC + 2.0;
  const xMaxSafe = slotHalfC - 2.0;
  if (xMaxSafe - xMinSafe < 20) return [];

  const showMetricTop = scaleMode === 'dual' || scaleMode === 'metric-dual' || scaleMode === 'metric';
  const showMetricBottom = scaleMode === 'metric-dual';
  const showImperial = scaleMode === 'dual' || scaleMode === 'imperial';
  const yFlip = flippedForBedDown ? -1 : 1;
  const textRot = flippedForBedDown ? Math.PI : 0;
  const textMirrorX = flippedForBedDown;

  // Helper to emit a tick rectangle anchored near the outer ruler edge
  const pushTick = (x, edgeSign, tickW, tickLen) => {
    const clampedLen = Math.min(tickLen, railSpan - 0.5);
    if (clampedLen < 1.2) return;
    const s = edgeSign * yFlip;
    const cy = s > 0
      ? (railOuterY - clampedLen * 0.5)
      : (-railOuterY + clampedLen * 0.5);
    loops.push(ensureCCW2D(makeRect2D(x, cy, tickW, clampedLen)));
  };

  // Determine label sizing that fits comfortably between the tick ends and the central slot edge
  const labelRoom = railSpan - 3.8;
  const canFitLabels = labelRoom >= 3.0;
  const charH = Math.min(4.0, Math.max(2.6, labelRoom - 0.65));
  const charW = charH * 0.64;
  const stroke = Math.max(0.55, Math.min(0.72, charH * 0.19));
  const charGap = Math.max(0.45, stroke * 0.78);

  // Helper to emit a Metric scale (0 at -X outer tip, ticks every 5 mm, labels every 5 cm) on either rail
  const emitMetricRail = (edgeSign) => {
    const startMm = Math.ceil((xMinSafe - xTipStart) / 5) * 5;
    const endMm = Math.floor((xMaxSafe - xTipStart) / 5) * 5;
    for (let mm = startMm; mm <= endMm; mm += 5) {
      const x = xTipStart + mm;
      const isFiveCm = mm % 50 === 0;
      const isCm = mm % 10 === 0;

      const tickW = isFiveCm ? 0.95 : (isCm ? 0.80 : 0.65);
      const tickLen = isFiveCm
        ? Math.min(3.5, railSpan * 0.42)
        : (isCm ? Math.min(3.0, railSpan * 0.35) : Math.min(2.0, railSpan * 0.24));
      pushTick(x, edgeSign, tickW, tickLen);

      // Clean stencil cm numerals every 5 cm (5, 10, 15, 20, 25, 30, 35, 40)
      if (isFiveCm && canFitLabels && mm >= 50) {
        const label = String(mm / 10);
        const labelCYAbs = railInnerY + charH * 0.5 + 0.25;
        const estW = label.length * (charW + charGap);
        if (x - estW * 0.55 > xMinSafe + 1.0 && x + estW * 0.55 < xMaxSafe - 1.0) {
          const tickInnerEdge = railOuterY - tickLen;
          if (labelCYAbs + charH * 0.5 + 0.55 <= tickInnerEdge) {
            const textLoops = buildStencilTextLoops(
              label,
              x,
              edgeSign * labelCYAbs * yFlip,
              charW,
              charH,
              stroke,
              charGap,
              textRot,
              textMirrorX
            );
            for (let t = 0; t < textLoops.length; t++) loops.push(textLoops[t]);
          }
        }
      }
    }
  };

  // -------------------------------------------------------------------------
  // +Y Rail (assembled): METRIC SCALE
  // -------------------------------------------------------------------------
  if (showMetricTop) {
    emitMetricRail(+1);
  }

  // -------------------------------------------------------------------------
  // -Y Rail (assembled): METRIC SCALE (when metric-dual is active)
  // -------------------------------------------------------------------------
  if (showMetricBottom) {
    emitMetricRail(-1);
  }

  // -------------------------------------------------------------------------
  // -Y Rail (assembled): IMPERIAL SCALE (0 at -X outer tip, ticks every 1/4", labels every 2")
  // -------------------------------------------------------------------------
  if (showImperial) {
    const quarterInch = 25.4 / 4.0; // 6.35 mm
    const startQ = Math.ceil((xMinSafe - xTipStart) / quarterInch);
    const endQ = Math.floor((xMaxSafe - xTipStart) / quarterInch);
    for (let q = startQ; q <= endQ; q++) {
      const x = xTipStart + q * quarterInch;
      const isInch = q % 4 === 0;
      const isHalf = q % 2 === 0;
      const inches = q / 4;
      const isLabelInch = isInch && inches >= 2 && (inches % 2 === 0);

      const tickW = isInch ? 0.90 : (isHalf ? 0.78 : 0.65);
      const tickLen = isInch
        ? Math.min(3.5, railSpan * 0.42)
        : (isHalf ? Math.min(2.7, railSpan * 0.32) : Math.min(1.9, railSpan * 0.22));
      pushTick(x, -1, tickW, tickLen);

      if (isLabelInch && canFitLabels) {
        const label = String(inches);
        const labelCYAbs = railInnerY + charH * 0.5 + 0.25;
        const estW = label.length * (charW + charGap);
        if (x - estW * 0.55 > xMinSafe + 1.0 && x + estW * 0.55 < xMaxSafe - 1.0) {
          const tickInnerEdge = railOuterY - tickLen;
          if (labelCYAbs + charH * 0.5 + 0.55 <= tickInnerEdge) {
            const textLoops = buildStencilTextLoops(
              label,
              x,
              -labelCYAbs * yFlip,
              charW,
              charH,
              stroke,
              charGap,
              textRot,
              textMirrorX
            );
            for (let t = 0; t < textLoops.length; t++) loops.push(textLoops[t]);
          }
        }
      }
    }
  }

  return loops;
}

/**
 * Builds a single-shell 100% watertight Angle-izer Slotted Ruler Arm centered at (0, 0),
 * lying flat on Z = 0..armThickness with its long axis along X.
 */
export function buildRulerArmMesh(armLength, params) {
  const slotProf = computeArmSlotProfile(params);
  const { isUpsideDownPrint, H, W, slotW, lipW, channelW, zBevelTop, zShelfPrint } = slotProf;

  // Concentric semicircular endcaps give uniform wall strength around both slot ends
  const endHalfC = Math.max(12.0, (armLength - W) * 0.5);
  const slotHalfC = endHalfC;
  const arcSegs = 14;

  const outerPoly = makeSlot2D(-endHalfC, 0, endHalfC, 0, W, 16);
  // Exact matched vertex count (2 * (arcSegs + 1)) on channelLoop, lipLoop & slotLoop
  const channelLoop = makeSlot2D(-slotHalfC, 0, slotHalfC, 0, channelW, arcSegs);
  const lipLoop = makeSlot2D(-slotHalfC, 0, slotHalfC, 0, lipW, arcSegs);
  const slotLoop = makeSlot2D(-slotHalfC, 0, slotHalfC, 0, slotW, arcSegs);

  const mb = new ManifoldMeshBuilder();

  if (isUpsideDownPrint) {
    // Print UPSIDE-DOWN flat on Z = 0 so the Reverse-Chamfer or Flat-90° T-channel faces straight UP
    // with 0.0° overhangs and ZERO supports!
    const engraveLoops = buildRulerScaleLoops(armLength, slotHalfC, slotProf, params.scaleMode, true);
    const engraveDepth = Math.min(0.50, Math.max(0.35, zShelfPrint * 0.16));

    // 1. Bed-down engraved top face at Z = 0 (normal -Z, mirrored Y so it reads upright when flipped!)
    mb.addTriangulatedZ(outerPoly, [slotLoop, ...engraveLoops], 0, false);
    if (engraveLoops.length > 0) {
      addEngravedStencilPockets(mb, engraveLoops, 0, engraveDepth, false);
    }

    // 2. Outer perimeter vertical wall (Z = 0 .. H)
    mb.addWallLoop(outerPoly, 0, H, false);

    // 3. Internal T-channel (Reverse-Chamfer inward-locking ramp OR Flat-90° shelf)
    addTSlotChannelWalls(mb, slotProf, slotLoop, lipLoop, channelLoop);

    // 4. Upward-facing ruler underside at Z = H (normal +Z)
    mb.addTriangulatedZ(outerPoly, [channelLoop], H, true);

    return {
      mesh: mb,
      slotProf,
      slotHalfC,
      armLength,
      isDroppedFlush: false,
      isFlippedPrint: true
    };
  }

  // LEGACY 45° BEVEL: prints right-side up on Z = 0
  const engraveLoops = buildRulerScaleLoops(armLength, slotHalfC, slotProf, params.scaleMode, false);
  const engraveDepth = Math.min(0.65, Math.max(0.4, (H - zBevelTop) * 0.26));

  mb.addTriangulatedZ(outerPoly, [channelLoop], 0, false);
  mb.addWallLoop(outerPoly, 0, H, false);
  addTSlotChannelWalls(mb, slotProf, slotLoop, lipLoop, channelLoop);

  const topHoles = [slotLoop, ...engraveLoops];
  mb.addTriangulatedZ(outerPoly, topHoles, H, true);
  if (engraveLoops.length > 0) {
    addEngravedStencilPockets(mb, engraveLoops, H, engraveDepth, true);
  }

  return {
    mesh: mb,
    slotProf,
    slotHalfC,
    armLength,
    isDroppedFlush: false,
    isFlippedPrint: false
  };
}

/**
 * Computes exact drop-foot and split-slot geometry for a Flush-to-Ground Top-Layer Arm.
 * Sized so that when assembled over the Bottom-Layer Long Arms (z = 0..H), the central
 * drop foot sits dead-flush at z = 0.0 mm while guaranteeing >= 1.5 mm collision-free
 * clearance against the crossing Bottom Arms all the way down to a 45° angle (45°..135°).
 */
export function computeDroppedFootSpec(armLength, params) {
  const slotProf = computeArmSlotProfile(params);
  const { H, W, slotW } = slotProf;
  const r = W * 0.5;
  const endHalfC = Math.max(12.0, (armLength - W) * 0.5);

  // Place design pivot near the outer end of each ear so central flush foot is maximized
  const designJointX = Math.max(16.0, endHalfC - 6.0);
  // Semicircular drop-foot center needs >= W / sin(45°) + margin from the joint center to clear at 45°
  const minClearDist = W * Math.SQRT2 + 2.5;
  const footHalfC = designJointX - minClearDist;
  const slotInnerX = footHalfC + r + 3.5 + slotW * 0.5;
  const slotOuterX = endHalfC;
  const earTravel = slotOuterX - slotInnerX;

  const canDrop = footHalfC >= 1.5 && earTravel >= 6.0;
  return {
    canDrop,
    slotProf,
    H,
    W,
    r,
    slotW,
    endHalfC,
    designJointX,
    footHalfC,
    footLength: canDrop ? (footHalfC * 2.0 + W) : 0,
    slotInnerX,
    slotOuterX,
    earTravel
  };
}

/**
 * Builds a single-shell 100% watertight Flush-to-Ground Stepped Ruler Arm for Top-Layer arms.
 *
 * Print Orientation (ZERO supports, ZERO overhangs):
 *   Printed UPSIDE-DOWN flat on Z = 0:
 *     - Z = 0..H: Full arm with left & right adjustment slots and crisp bed-side engraved scales.
 *     - Z = H..2H: Solid central flush-ground drop foot rising straight up (+Z).
 *   When flipped right-side up during assembly (rotation [PI, 0, -armAngle] at z = 2*H):
 *     - Left & right slotted ears rest on top of the Bottom Arms at z = H..2H.
 *     - Central foot drops straight down to z = 0.0 mm (coplanar & flush on the ground!).
 *     - Straight side edges (y = ±W/2) are 100% flush top-to-bottom for zero-parallax tracing!
 */
export function buildDroppedRulerArmMesh(armLength, params) {
  const spec = computeDroppedFootSpec(armLength, params);
  if (!spec.canDrop) {
    // Gracefully fall back to standard full-slot arm if arm is too short for 45° clearance
    return buildRulerArmMesh(armLength, params);
  }

  const {
    slotProf,
    H,
    W,
    r,
    slotW,
    endHalfC,
    footHalfC,
    slotInnerX,
    slotOuterX
  } = spec;

  const arcN = 16;
  const makeSemiArc = (cx, startAng, endAng) => {
    const pts = [];
    for (let i = 0; i <= arcN; i++) {
      const a = startAng + (i / arcN) * (endAng - startAng);
      pts.push({ x: cx + Math.cos(a) * r, y: Math.sin(a) * r });
    }
    return pts;
  };

  // Exact shared semicircular arcs & seam vertices at (±footHalfC, ±r)
  const outerRightArc = makeSemiArc(+endHalfC, -Math.PI * 0.5, Math.PI * 0.5);
  const outerLeftArc = makeSemiArc(-endHalfC, Math.PI * 0.5, Math.PI * 1.5);
  const footRightArc = makeSemiArc(+footHalfC, -Math.PI * 0.5, Math.PI * 0.5);
  const footLeftArc = makeSemiArc(-footHalfC, Math.PI * 0.5, Math.PI * 1.5);

  const pFootBR = footRightArc[0];       // (+footHalfC, -r)
  const pFootTR = footRightArc[arcN];    // (+footHalfC, +r)
  const pFootTL = footLeftArc[0];        // (-footHalfC, +r)
  const pFootBL = footLeftArc[arcN];     // (-footHalfC, -r)

  // Full outer perimeter for Z = 0..H (explicitly includes drop-foot seam vertices!)
  const outerPoly = [
    pFootBR,
    ...outerRightArc,
    pFootTR,
    pFootTL,
    ...outerLeftArc,
    pFootBL
  ];

  // Central flush-ground drop foot perimeter for Z = H..2H
  const footPoly = [
    ...footRightArc,
    ...footLeftArc
  ];

  // Step-face caps at Z = H on left and right slotted ears (exact opposite edges along foot arcs!)
  const rightEarCap = [
    ...outerRightArc,
    ...footRightArc.slice().reverse()
  ];
  const leftEarCap = [
    ...outerLeftArc,
    ...footLeftArc.slice().reverse()
  ];

  const leftSlotPoly = makeSlot2D(-slotOuterX, 0, -slotInnerX, 0, slotW, 12);
  const rightSlotPoly = makeSlot2D(+slotInnerX, 0, +slotOuterX, 0, slotW, 12);

  // Engraved scale on bed-down face Z = 0 (mirrored in Y so it reads upright when flipped!)
  const engraveLoops = buildRulerScaleLoops(armLength, endHalfC, slotProf, params.scaleMode, true);
  const engraveDepth = Math.min(0.55, Math.max(0.36, H * 0.09));

  const mb = new ManifoldMeshBuilder();

  // 1. Bed-down engraved top face at Z = 0 (normal -Z)
  mb.addTriangulatedZ(outerPoly, [leftSlotPoly, rightSlotPoly, ...engraveLoops], 0, false);
  if (engraveLoops.length > 0) {
    addEngravedStencilPockets(mb, engraveLoops, 0, engraveDepth, false);
  }

  // 2. Outer perimeter vertical wall for lower half (Z = 0..H)
  mb.addWallLoop(outerPoly, 0, H, false);

  // 3. Left & right ear bolt slot walls (Z = 0..H)
  mb.addWallLoop(leftSlotPoly, 0, H, true);
  mb.addWallLoop(rightSlotPoly, 0, H, true);

  // 4. Left & right ear bearing faces at Z = H (these rest on top of the Bottom Arms!)
  mb.addTriangulatedZ(leftEarCap, [leftSlotPoly], H, true);
  mb.addTriangulatedZ(rightEarCap, [rightSlotPoly], H, true);

  // 5. Central flush-ground drop foot wall (Z = H..2H) & ground-contact cap at Z = 2H
  mb.addWallLoop(footPoly, H, H * 2.0, false);
  mb.addTriangulatedZ(footPoly, [], H * 2.0, true);

  return {
    mesh: mb,
    slotProf,
    slotHalfC: endHalfC,
    armLength,
    dropSpec: spec,
    isDroppedFlush: true
  };
}
