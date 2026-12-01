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
 */
export function computeArmSlotProfile(params) {
  const H = params.armThickness;
  const W = params.armWidth;
  const slotW = params.threadDia + params.slotClearance * 2.0;

  // Keep underside 45° bevel strictly printable & leave solid side rails >= 6.5 mm per side
  const maxBevelByWidth = Math.max(1.2, (W - slotW - 13.0) * 0.5);
  const maxBevelByThick = Math.max(1.2, H - 3.0);
  const bevelRun = Math.min(2.3, maxBevelByWidth, maxBevelByThick);

  const channelW = slotW + bevelRun * 2.0;
  const zBevelBot = Math.min(1.45, Math.max(1.0, H * 0.23));
  const zBevelTop = zBevelBot + bevelRun;

  return {
    H,
    W,
    slotW,
    channelW,
    bevelRun,
    zBevelBot,
    zBevelTop,
    sideWallTop: (W - slotW) * 0.5,
    sideWallBot: (W - channelW) * 0.5
  };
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

  const showMetric = scaleMode === 'dual' || scaleMode === 'metric';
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

  // -------------------------------------------------------------------------
  // +Y Rail (assembled): METRIC SCALE (0 at -X outer tip, ticks every 5 mm, labels every 5 cm)
  // -------------------------------------------------------------------------
  if (showMetric) {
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
      pushTick(x, +1, tickW, tickLen);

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
              labelCYAbs * yFlip,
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
  const { H, W, slotW, channelW, zBevelBot, zBevelTop } = slotProf;

  // Concentric semicircular endcaps give uniform wall strength around both slot ends
  const endHalfC = Math.max(12.0, (armLength - W) * 0.5);
  const slotHalfC = endHalfC;
  const arcSegs = 14;

  const outerPoly = makeSlot2D(-endHalfC, 0, endHalfC, 0, W, 16);
  // Exact matched vertex count (2 * (arcSegs + 1)) on channelLoop & slotLoop for 1:1 45° bevel loft!
  const channelLoop = makeSlot2D(-slotHalfC, 0, slotHalfC, 0, channelW, arcSegs);
  const slotLoop = makeSlot2D(-slotHalfC, 0, slotHalfC, 0, slotW, arcSegs);

  const engraveLoops = buildRulerScaleLoops(armLength, slotHalfC, slotProf, params.scaleMode);
  const engraveDepth = Math.min(0.65, Math.max(0.4, (H - zBevelTop) * 0.26));

  const mb = new ManifoldMeshBuilder();

  // 1. Bottom face (z = 0, normal -Z) with wider underside T-channel opening
  mb.addTriangulatedZ(outerPoly, [channelLoop], 0, false);

  // 2. Outer perimeter vertical wall (z = 0 .. H, crisp straight tracing edge!)
  mb.addWallLoop(outerPoly, 0, H, false);

  // 3. Underside T-channel vertical anti-rotation walls (z = 0 .. zBevelBot)
  mb.addWallLoop(channelLoop, 0, zBevelBot, true);

  // 4. 45° Self-centering beveled loft wall connecting channelLoop -> slotLoop (zBevelBot .. zBevelTop)
  //    Exact 1:1 vertex correspondence guarantees 0 non-manifold edges and 0 supports!
  const n = channelLoop.length;
  const botIdx = channelLoop.map(p => mb.addVertex(p.x, p.y, zBevelBot));
  const topIdx = slotLoop.map(p => mb.addVertex(p.x, p.y, zBevelTop));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    // Inward/downward hole-wall winding matches addWallLoop(..., isHole = true)
    mb.addQuadIdx(botIdx[i], topIdx[i], topIdx[j], botIdx[j]);
  }

  // 5. Upper vertical through-slot walls (zBevelTop .. H)
  mb.addWallLoop(slotLoop, zBevelTop, H, true);

  // 6. Top face (z = H, normal +Z) with through-slot + crisp engraved ruler ticks & numerals
  const topHoles = [slotLoop, ...engraveLoops];
  mb.addTriangulatedZ(outerPoly, topHoles, H, true);

  // 7. Watertight recessed walls & floors for every engraved tick and stencil character
  if (engraveLoops.length > 0) {
    addEngravedStencilPockets(mb, engraveLoops, H, engraveDepth, true);
  }

  return {
    mesh: mb,
    slotProf,
    slotHalfC,
    armLength,
    isDroppedFlush: false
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
