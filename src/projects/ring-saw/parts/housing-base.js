/**
 * Housing Base: 100% Support-Free Stepped Monolithic Waterproof Water Sump (entire PETG White plate < 1 kg!),
 * Deep 7.5 mm Integral Sump-Floor C-Frame Cradle Rails, Molded Interior Water-Level Fill Gauge Ledge,
 * Symmetric 45° Corbelled Worktable Wings, Bridged Front-Left Side-Exit Drain Chute w/ Anti-Wick Pour Spout,
 * Dual-Chamber 43° Vaulted Underside Bay (open finger access up to 7.65 mm bridged anti-rotation M4 hex-nut
 * ceiling + pyramidal mortise weight-relief vault — ZERO supports!), Raised 45° Motor-Cradle Linear V-Rail,
 * 4× 45°-Chamfered Underside TPU Foot Sockets, Monolithic 34 mm Deep C-Frame Mortise Socket Block,
 * 1-Piece Removable Slotted Worktable (45° throat seat, pinch-bridge-clearing perimeter water gutters,
 * front underside finger-lift bevel & 4-way wing-locking skirt),
 * Tall Dry-Hand Dual-Rib TPU 95A Sump Drain Plug (+16 mm ABOVE waterline!),
 * and 4× Snap-In Vibration-Damping TPU 95A Anti-Slip Feet!
 */

import * as THREE from 'three';
import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  ensureCW2D,
  makeCircle2D,
  makeRoundedRect2D,
  makeSlot2D
} from '../../../cad/geom2d.js';
import { addRevolveProfile } from '../../../cad/primitives.js';
import { createPart } from '../../../cad/part-contract.js';
import { partFilamentSpec } from '../materials.js';

/**
 * Triangulates a planar sloped XY contour with optional holes using zFn(x, y).
 */
function addSlopedTriangulatedZ(mb, contourCCW, holesCCW, zFn, faceUp = true) {
  const cPts = ensureCCW2D(contourCCW);
  if (!cPts || cPts.length < 3) return;
  const cVec = cPts.map(p => new THREE.Vector2(p.x, p.y));
  const hVecs = [];
  const allPts = cPts.slice();
  for (const h of (holesCCW || [])) {
    const hw = ensureCW2D(h);
    if (!hw || hw.length < 3) continue;
    hVecs.push(hw.map(p => new THREE.Vector2(p.x, p.y)));
    for (const p of hw) allPts.push(p);
  }
  const faces = THREE.ShapeUtils.triangulateShape(cVec, hVecs);
  const idxMap = allPts.map(p => mb.addVertex(p.x, p.y, zFn(p.x, p.y)));
  for (let i = 0; i < faces.length; i++) {
    const [a, b, c] = faces[i];
    const pA = allPts[a], pB = allPts[b], pC = allPts[c];
    const cross2 = (pB.x - pA.x) * (pC.y - pA.y) - (pB.y - pA.y) * (pC.x - pA.x);
    if (Math.abs(cross2) < 1e-6) continue;
    if (faceUp) {
      if (cross2 > 0) mb.addTriIdx(idxMap[a], idxMap[b], idxMap[c]);
      else mb.addTriIdx(idxMap[a], idxMap[c], idxMap[b]);
    } else {
      if (cross2 < 0) mb.addTriIdx(idxMap[a], idxMap[b], idxMap[c]);
      else mb.addTriIdx(idxMap[a], idxMap[c], idxMap[b]);
    }
  }
}

/**
 * Emits a watertight vertical wall loop whose bottom & top edges follow zLowFn(x, y) -> zHighFn(x, y).
 */
function addVariableWallLoop(mb, ptsCCW, zLowFn, zHighFn, isHole = false) {
  const pts = ensureCCW2D(ptsCCW);
  if (!pts || pts.length < 3) return;
  const n = pts.length;
  const botIdx = pts.map(p => mb.addVertex(p.x, p.y, zLowFn(p.x, p.y)));
  const topIdx = pts.map(p => mb.addVertex(p.x, p.y, zHighFn(p.x, p.y)));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (!isHole) mb.addQuadIdx(botIdx[i], botIdx[j], topIdx[j], topIdx[i]);
    else mb.addQuadIdx(botIdx[i], topIdx[i], topIdx[j], botIdx[j]);
  }
}

/**
 * Emits a watertight quad strip lofting vertex-for-vertex from `polyBot` at `zBot`
 * to `polyTop` at `zTop`. Both polygons must be CCW with identical vertex counts.
 * `invert = false` for outer wall; `invert = true` for inner hole wall.
 */
function addLoftWallLoop(mb, polyBot, polyTop, zBot, zTop, invert = false) {
  const n = polyBot.length;
  if (n !== polyTop.length || n < 3) return;
  for (let i = 0; i < n; i++) {
    const nxt = (i + 1) % n;
    const v00 = mb.addVertex(polyBot[i].x, polyBot[i].y, zBot);
    const v01 = mb.addVertex(polyBot[nxt].x, polyBot[nxt].y, zBot);
    const v11 = mb.addVertex(polyTop[nxt].x, polyTop[nxt].y, zTop);
    const v10 = mb.addVertex(polyTop[i].x, polyTop[i].y, zTop);
    if (!invert) mb.addQuadIdx(v00, v01, v11, v10);
    else mb.addQuadIdx(v01, v00, v10, v11);
  }
}

/**
 * Helper: Builds a CCW stepped outer base polygon:
 *   - Compact symmetric front wet sump [xSumpL .. xR] across [y0 .. yStep0]
 *   - Smooth 45° widening step [yStep0 .. yStep1] out to xRearL for the rear motor chassis
 *   - Full rear chassis [xRearL .. xR] across [yStep1 .. y1]
 * Includes exact split vertices along the right wall (`splitYs` + wing splits),
 * rear wall (`rearSplitXs` for rear-entry motor cradle nut slots), and left wall!
 * Preserves an exact 1-to-1 vertex count between flat & winged states for 48° corbel lofts.
 */
function buildSteppedBaseBody(xSumpL, xRearL, xR, y0, y1, yStep0, yStep1, radius, cornerSegs, splitYs = [], rearSplitXs = [], wingOpts = null, railOpts = null) {
  const r = Math.max(0, Math.min(radius, (xR - xSumpL) * 0.5 - 0.1, (y1 - y0) * 0.5 - 0.1));
  const segs = Math.max(2, Math.round(cornerSegs));
  const arc = (cx, cy, a0, a1) => {
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const a = a0 + (i / segs) * (a1 - a0);
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    return pts;
  };

  const br = arc(xR - r, y0 + r, -Math.PI * 0.5, 0);
  const tr = arc(xR - r, y1 - r, 0, Math.PI * 0.5);
  const tl = arc(xRearL + r, y1 - r, Math.PI * 0.5, Math.PI);
  const bl = arc(xSumpL + r, y0 + r, Math.PI, Math.PI * 1.5);

  const hasStep = xRearL < xSumpL - 0.5 && yStep1 > yStep0 + 0.5;

  // Right wall splits (notch + cross-bolts + optional wing splits + 0..2 vertical 45° dovetail rails!)
  const rightAllYs = [...splitYs];
  let wY0 = 0, wY1 = 0, wCh = 4.0;
  if (wingOpts) {
    wY0 = wingOpts.minY;
    wY1 = wingOpts.maxY;
    wCh = wingOpts.chamfer || 4.0;
    rightAllYs.push(wY0, wY0 + wCh, wY1 - wCh, wY1);
  }
  const rightRails = (railOpts && Array.isArray(railOpts.rightRails) ? railOpts.rightRails : [])
    .filter(rr => rr && rr.mode)
    .sort((a, b) => a.yNeck0 - b.yNeck0);
  const rearRail = (railOpts && railOpts.rearRail && railOpts.rearRail.mode) ? railOpts.rearRail : null;

  const isExcludedByRightRails = (y) => rightRails.some(rr => y > rr.yHead0 - 0.5 && y < rr.yHead1 + 0.5);
  const rightYsAsc = rightAllYs
    .filter(y => y > y0 + r + 0.05 && y < y1 - r - 0.05)
    .filter(y => !isExcludedByRightRails(y))
    .sort((a, b) => a - b)
    .filter((y, idx, arr) => idx === 0 || y - arr[idx - 1] > 0.05);

  const isWingInner = (y) => wingOpts && y > wY0 + 0.1 && y < wY1 - 0.1;

  const rightSplits = [];
  let rrIdx = 0;
  const pushRightRail = (rr) => {
    if (rr.mode === 'anchor') {
      const rx0 = isWingInner(rr.yNeck0) ? wingOpts.rightX : xR;
      const rx1 = isWingInner(rr.yNeck1) ? wingOpts.rightX : xR;
      rightSplits.push({ x: rx0, y: rr.yNeck0 }, { x: rx1, y: rr.yNeck1 });
    } else if (rr.mode === 'block') {
      rightSplits.push(
        { x: xR, y: rr.yNeck0 },
        { x: rr.xOut, y: rr.yNeck0 },
        { x: rr.xOut, y: rr.yNeck1 },
        { x: xR, y: rr.yNeck1 }
      );
    } else if (rr.mode === 'dovetail') {
      rightSplits.push(
        { x: xR, y: rr.yNeck0 },
        { x: rr.xOut, y: rr.yHead0 },
        { x: rr.xOut, y: rr.yHead1 },
        { x: xR, y: rr.yNeck1 }
      );
    }
  };
  for (const y of rightYsAsc) {
    while (rrIdx < rightRails.length && y > rightRails[rrIdx].yHead1) {
      pushRightRail(rightRails[rrIdx++]);
    }
    rightSplits.push({ x: isWingInner(y) ? wingOpts.rightX : xR, y });
  }
  while (rrIdx < rightRails.length) pushRightRail(rightRails[rrIdx++]);

  // Rear top wall splits (descending X + optional elongated vertical 45° rear PSU dovetail rail!)
  const rearXsDesc = [...rearSplitXs]
    .filter(x => x > xRearL + r + 0.2 && x < xR - r - 0.2)
    .filter(x => !rearRail || x <= rearRail.xHead0 - 0.5 || x >= rearRail.xHead1 + 0.5)
    .sort((a, b) => b - a)
    .filter((x, idx, arr) => idx === 0 || arr[idx - 1] - x > 0.05);
  const topSplits = [];
  let rearInserted = false;
  const pushRearRail = () => {
    if (!rearRail || rearInserted) return;
    rearInserted = true;
    if (rearRail.mode === 'anchor') {
      topSplits.push({ x: rearRail.xNeck1, y: y1 }, { x: rearRail.xNeck0, y: y1 });
    } else if (rearRail.mode === 'block') {
      topSplits.push(
        { x: rearRail.xNeck1, y: y1 },
        { x: rearRail.xNeck1, y: rearRail.yOut },
        { x: rearRail.xNeck0, y: rearRail.yOut },
        { x: rearRail.xNeck0, y: y1 }
      );
    } else if (rearRail.mode === 'dovetail') {
      topSplits.push(
        { x: rearRail.xNeck1, y: y1 },
        { x: rearRail.xHead1, y: rearRail.yOut },
        { x: rearRail.xHead0, y: rearRail.yOut },
        { x: rearRail.xNeck0, y: y1 }
      );
    }
  };
  for (const x of rearXsDesc) {
    if (rearRail && !rearInserted && x < rearRail.xHead0) pushRearRail();
    topSplits.push({ x, y: y1 });
  }
  if (rearRail && !rearInserted) pushRearRail();

  // Left wall splits descending Y: rear section (> yStep1) -> 45° step -> front sump section (< yStep0)
  const leftAllYs = [...splitYs];
  if (wingOpts) leftAllYs.push(wY0, wY0 + wCh, wY1 - wCh, wY1);
  const leftYsDesc = leftAllYs
    .filter(y => y > y0 + r + 0.05 && y < y1 - r - 0.05)
    .filter(y => !hasStep || y <= yStep0 - 0.05 || y >= yStep1 + 0.05)
    .sort((a, b) => b - a)
    .filter((y, idx, arr) => idx === 0 || arr[idx - 1] - y > 0.05);

  const leftSplits = [];
  if (hasStep) {
    for (const y of leftYsDesc) {
      if (y >= yStep1 + 0.05) leftSplits.push({ x: xRearL, y });
    }
    leftSplits.push({ x: xRearL, y: yStep1 });
    leftSplits.push({ x: xSumpL, y: yStep0 });
    for (const y of leftYsDesc) {
      if (y <= yStep0 - 0.05) {
        leftSplits.push({ x: isWingInner(y) ? wingOpts.leftX : xSumpL, y });
      }
    }
  } else {
    for (const y of leftYsDesc) {
      leftSplits.push({ x: isWingInner(y) ? wingOpts.leftX : xSumpL, y });
    }
  }

  const poly = ensureCCW2D([
    ...br,
    ...rightSplits,
    ...tr,
    ...topSplits,
    ...tl,
    ...leftSplits,
    ...bl
  ]);

  return { poly, br, tr, tl, bl, rightSplits, topSplits, leftSplits };
}

/**
 * Helper: Builds a stepped stabilizer foot flange with optional bridged front-left side-exit
 * drain chute + anti-wick extended pour spout (matching exact vertices with ZERO T-junctions!).
 */
function buildSteppedFootPoly(xFrontL, xRearL, xR, y0, y1, yStep0, yStep1, radius, cornerSegs, chuteOpts = null) {
  const r = Math.max(0, Math.min(radius, (xR - xFrontL) * 0.5 - 0.1, (y1 - y0) * 0.5 - 0.1));
  const segs = Math.max(2, Math.round(cornerSegs));
  const arc = (cx, cy, a0, a1) => {
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const a = a0 + (i / segs) * (a1 - a0);
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    return pts;
  };

  const br = arc(xR - r, y0 + r, -Math.PI * 0.5, 0);
  const tr = arc(xR - r, y1 - r, 0, Math.PI * 0.5);
  const tl = arc(xRearL + r, y1 - r, Math.PI * 0.5, Math.PI);
  const bl = arc(xFrontL + r, y0 + r, Math.PI, Math.PI * 1.5);
  const hasStep = xRearL < xFrontL - 0.5 && yStep1 > yStep0 + 0.5;

  const leftPts = [];
  if (hasStep) {
    leftPts.push({ x: xRearL, y: yStep1 }, { x: xFrontL, y: yStep0 });
  }
  if (chuteOpts) {
    const { yTop, yBot, ySpoutTop, ySpoutBot, xSpoutTip, rightSemiCW, mode } = chuteOpts;
    if (mode === 'spout-solid') {
      // Closed spout floor extending cleanly to xSpoutTip (with exact split vertices matching spout-open!)
      leftPts.push(
        { x: xFrontL, y: ySpoutTop },
        { x: xSpoutTip, y: ySpoutTop },
        { x: xSpoutTip, y: yTop },
        { x: xSpoutTip, y: yBot },
        { x: xSpoutTip, y: ySpoutBot },
        { x: xFrontL, y: ySpoutBot }
      );
    } else if (mode === 'spout-open') {
      // Open U-channel pour spout extending to xSpoutTip & cutting straight through into rightSemiCW!
      leftPts.push(
        { x: xFrontL, y: ySpoutTop },
        { x: xSpoutTip, y: ySpoutTop },
        { x: xSpoutTip, y: yTop },
        { x: xFrontL, y: yTop },
        ...rightSemiCW,
        { x: xFrontL, y: yBot },
        { x: xSpoutTip, y: yBot },
        { x: xSpoutTip, y: ySpoutBot },
        { x: xFrontL, y: ySpoutBot }
      );
    } else {
      // Flush foot perimeter above zChuteTop with exact split vertices at ySpoutTop/yTop/yBot/ySpoutBot
      leftPts.push(
        { x: xFrontL, y: ySpoutTop },
        { x: xFrontL, y: yTop },
        { x: xFrontL, y: yBot },
        { x: xFrontL, y: ySpoutBot }
      );
    }
  }

  return ensureCCW2D([...br, ...tr, ...tl, ...leftPts, ...bl]);
}

/**
 * Helper: Builds a CCW sump interior cavity polygon with optional inward C-frame floor cradle
 * shoulders on the left (`xLStep`) and right (`xRStep`) walls across `y in [cy0, cy1]`,
 * plus optional molded interior water-level fill-line ledge along the front-left wall (`markOpts`).
 */
function buildCradleSumpCavity(xMin, xMax, yMin, yMax, radius, cornerSegs, yNotchMin, yNotchMax, cy0, cy1, xLStep, xRStep, xLLip = null, xRLip = null, markOpts = null) {
  const r = Math.max(0, Math.min(radius, (xMax - xMin) * 0.5 - 0.1, (yMax - yMin) * 0.5 - 0.1));
  const segs = Math.max(2, Math.round(cornerSegs));
  const arc = (cx, cy, a0, a1) => {
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const a = a0 + (i / segs) * (a1 - a0);
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    return pts;
  };

  const br = arc(xMax - r, yMin + r, -Math.PI * 0.5, 0);
  const tr = arc(xMax - r, yMax - r, 0, Math.PI * 0.5);
  const tl = arc(xMin + r, yMax - r, Math.PI * 0.5, Math.PI);
  const bl = arc(xMin + r, yMin + r, Math.PI, Math.PI * 1.5);

  const hasR = xRStep < xMax - 0.05;
  const hasL = xLStep > xMin + 0.05;
  const hasRLipSplit = hasR && xRLip !== null && xRLip > xRStep + 0.05 && xRLip < xMax - 0.05;
  const hasLLipSplit = hasL && xLLip !== null && xLLip < xLStep - 0.05 && xLLip > xMin + 0.05;

  const rightPts = [
    { x: xMax, y: yNotchMin },
    { x: xMax, y: yNotchMax },
    { x: xMax, y: cy0 },
    ...(hasRLipSplit ? [{ x: xRLip, y: cy0 }] : []),
    ...(hasR ? [{ x: xRStep, y: cy0 }, { x: xRStep, y: cy1 }] : []),
    ...(hasRLipSplit ? [{ x: xRLip, y: cy1 }] : []),
    { x: xMax, y: cy1 }
  ];

  // Optional molded interior water-level fill-line indicator ledge along front-left wall (y in [y0..y1] between yNotchMax and cy0!)
  const markPts = [];
  if (markOpts) {
    const xM = xMin + markOpts.inset;
    markPts.push(
      { x: xMin, y: markOpts.y1 + markOpts.endCh },
      { x: xM,   y: markOpts.y1 },
      { x: xM,   y: markOpts.y0 },
      { x: xMin, y: markOpts.y0 - markOpts.endCh }
    );
  }

  const leftPts = [
    { x: xMin, y: cy1 },
    ...(hasLLipSplit ? [{ x: xLLip, y: cy1 }] : []),
    ...(hasL ? [{ x: xLStep, y: cy1 }, { x: xLStep, y: cy0 }] : []),
    ...(hasLLipSplit ? [{ x: xLLip, y: cy0 }] : []),
    { x: xMin, y: cy0 },
    ...markPts,
    { x: xMin, y: yNotchMax },
    { x: xMin, y: yNotchMin }
  ];

  const poly = ensureCCW2D([...br, ...rightPts, ...tr, ...tl, ...leftPts, ...bl]);
  return { poly, br, tr, tl, bl };
}

export function buildHousingBase(params, kin) {
  const parts = [];

  // =========================================================================
  // 1. PRINTABLE: 100% Support-Free Stepped Monolithic Waterproof Water Sump (< 1 kg PETG!),
  //    Bridged Front-Left Side-Exit Drain Chute, Deep 7.5 mm Floor Cradle Rails,
  //    Symmetric 48° Corbelled Worktable Wings, 48° Vaulted Underside Motor-Cradle Bolt Access Bay,
  //    and Monolithic 34 mm Deep C-Frame Mortise Sockets!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();

    const xSumpL = kin.sumpLeftOuterX;
    const xRearL = kin.rearChassisLeftX;
    const xR = kin.sumpRightOuterX;
    const yFront = kin.sumpOuterMinY;
    const yRear = kin.rearChassisOuterY;
    const tol = params.slidingClearance;
    const cm = kin.cframeMortise;
    const bay = kin.rearAccessBay;
    const chHW = cm.chHW;
    const nutHY = cm.nutSlotW * 0.5;
    const [cb0, cb1, cb2] = cm.crossBolts;
    const tw = kin.tableWings;

    // 45° left-wall widening step from compact front wet tub (xSumpL) to rear motor chassis (xRearL)
    const yStep1 = kin.sumpRearWallOuterY;
    const yStep0 = Math.max(tw.maxY + 6.0, yStep1 - Math.max(8.0, xSumpL - xRearL));

    // Flush angled top-rim saddle notch bounds for Radially Aligned Under-Table Pinch-Bearing Bridge
    const tolY = tol / kin.pinchLow.cos;
    const yNotchMinBot = kin.pinchLow.frontYAtSaddle - tolY;
    const yNotchMaxBot = kin.pinchLow.backYAtSaddle + tolY;
    const yNotchMinTop = kin.pinchLow.frontYAtTop - tolY;
    const yNotchMaxTop = kin.pinchLow.backYAtTop + tolY;
    const splitYs = [
      yNotchMinBot, yNotchMaxBot,
      cb0.y - chHW, cb0.y + chHW,
      cb1.y - chHW, cb1.y + chHW,
      cb2.y - chHW, cb2.y + chHW
    ];

    // 2x Motor cradle deck bolt bores (accessed directly from underneath via the 48° vaulted underside bay!)
    const sortedDeckBolts = [...kin.motorCradleBolts].sort((a, b) => a.x - b.x);
    const rearSplitXs = [];

    // Symmetric corbelled worktable wings flare cleanly at ~49° right beneath the worktable
    // (zWingBot = zMortiseBayCeil -> zSaddle, saving ~300 g PETG so the entire sump fits well under 1 kg!)
    const wingFlatOpts = { minY: tw.minY, maxY: tw.maxY, leftX: xSumpL, rightX: xR, chamfer: 4.0 };
    const wingOutOpts = { minY: tw.minY, maxY: tw.maxY, leftX: tw.leftX, rightX: tw.rightX, chamfer: 4.0 };

    // Stepped stabilizer foot flange (Z = 0 .. baseFloorZ) enclosing bodyBasePoly cleanly on all sides!
    const footFrontL = Math.min(xSumpL - 11.2, tw.leftX + 11.0);
    const footRearL = Math.min(xRearL - 10.0, footFrontL);
    const footR = Math.max(xR + 11.5, tw.rightX - 11.0);
    const footY0 = yFront - 0.9;
    const footY1 = yRear + 0.9;
    const footCornerR = 5.0;
    const footStep1 = yStep1;
    const footStep0 = Math.max(kin.drainPort.y + 26.0, footStep1 - Math.max(8.0, footFrontL - footRearL));

    // Laser-round 32-segment vertical Ø10.0 mm drain bore + bridged horizontal side-exit chute
    // + 6.0 mm protruding anti-wick pour spout with 45° underside drip beak!
    const dp = kin.drainPort;
    const drainHolePoly = makeCircle2D(dp.x, dp.y, dp.boreR, 32); // i=0 (+X), i=8 (+Y), i=16 (-X), i=24 (-Y)
    const rightSemiCCW = [];
    for (let i = 24; i < 32; i++) rightSemiCCW.push(drainHolePoly[i]);
    for (let i = 0; i <= 8; i++) rightSemiCCW.push(drainHolePoly[i]);
    const rightSemiCW = rightSemiCCW.slice().reverse();
    const leftSemiCW = [];
    for (let i = 24; i >= 8; i--) leftSemiCW.push(drainHolePoly[i]);

    const chuteYBot = drainHolePoly[24].y; // dp.y - dp.boreR
    const chuteYTop = drainHolePoly[8].y;  // dp.y + dp.boreR
    const spoutWallT = Math.min(2.0, Math.max(1.2, chuteYBot - (footY0 + footCornerR + 0.4)));
    const ySpoutBot = chuteYBot - spoutWallT;
    const ySpoutTop = chuteYTop + spoutWallT;
    const xSpoutFloor0 = footFrontL - Math.max(2.5, (dp.spoutLen || 6.0) - 1.5); // Flat on Z=0
    const xSpoutTip = footFrontL - (dp.spoutLen || 6.0);                        // 45° anti-wick drip beak at Z=1.5!

    const baseFootSpout0 = buildSteppedFootPoly(
      footFrontL, footRearL, footR, footY0, footY1, footStep0, footStep1, footCornerR, 5,
      { yTop: chuteYTop, yBot: chuteYBot, ySpoutTop, ySpoutBot, xSpoutTip: xSpoutFloor0, rightSemiCW, mode: 'spout-solid' }
    );
    const baseFootSpout1 = buildSteppedFootPoly(
      footFrontL, footRearL, footR, footY0, footY1, footStep0, footStep1, footCornerR, 5,
      { yTop: chuteYTop, yBot: chuteYBot, ySpoutTop, ySpoutBot, xSpoutTip, rightSemiCW, mode: 'spout-solid' }
    );
    const baseFootChutedPoly = buildSteppedFootPoly(
      footFrontL, footRearL, footR, footY0, footY1, footStep0, footStep1, footCornerR, 5,
      { yTop: chuteYTop, yBot: chuteYBot, ySpoutTop, ySpoutBot, xSpoutTip, rightSemiCW, mode: 'spout-open' }
    );
    const baseFootPoly = buildSteppedFootPoly(
      footFrontL, footRearL, footR, footY0, footY1, footStep0, footStep1, footCornerR, 5,
      { yTop: chuteYTop, yBot: chuteYBot, ySpoutTop, ySpoutBot, xSpoutTip, rightSemiCW, mode: 'flush' }
    );
    // Sleek 40° architectural plinth chamfer along the wide left & right stabilizer foot flanks [z = 7.6 .. 10.5 mm]
    // (cuts dead PETG weight while keeping >= 1.6 mm flat washer lands around all 4 hold-down bores & preserving exact vertex count!)
    const footPlinthInset = 2.4;
    const zFootBevelBot = Math.max(dp.chuteZTop + 1.2, kin.baseFloorZ - 2.9);
    const baseFootTopPoly = buildSteppedFootPoly(
      footFrontL + footPlinthInset, footRearL + footPlinthInset, footR - footPlinthInset, footY0, footY1, footStep0, footStep1, Math.max(2.6, footCornerR - footPlinthInset * 0.6), 5,
      { yTop: chuteYTop, yBot: chuteYBot, ySpoutTop, ySpoutBot, xSpoutTip, rightSemiCW, mode: 'flush' }
    );
    const chuteFloorPoly = ensureCCW2D([
      { x: xSpoutTip, y: chuteYBot },
      { x: footFrontL, y: chuteYBot },
      ...rightSemiCCW,
      { x: footFrontL, y: chuteYTop },
      { x: xSpoutTip, y: chuteYTop }
    ]);
    const chuteCeilingPoly = ensureCCW2D([
      { x: footFrontL, y: chuteYBot },
      ...leftSemiCW,
      { x: footFrontL, y: chuteYTop }
    ]);
    const spoutTopWallBot = ensureCCW2D([
      { x: xSpoutTip, y: ySpoutBot }, { x: footFrontL, y: ySpoutBot },
      { x: footFrontL, y: chuteYBot }, { x: xSpoutTip, y: chuteYBot }
    ]);
    const spoutTopWallTop = ensureCCW2D([
      { x: xSpoutTip, y: chuteYTop }, { x: footFrontL, y: chuteYTop },
      { x: footFrontL, y: ySpoutTop }, { x: xSpoutTip, y: ySpoutTop }
    ]);

    // 4 workbench hold-down holes + concentric Ø9.0 mm × 1.6 mm 45°-chamfered underside sockets for Snap-In TPU Anti-Slip Feet!
    const footHoleCenters = [
      { x: footFrontL + 6.2, y: ySpoutTop + 13.0 },
      { x: footR - 6.2,      y: footY0 + 13.5 },
      { x: footRearL + 6.2,  y: footY1 - 13.5 },
      { x: footR - 6.2,      y: footY1 - 13.5 }
    ];
    const footSocketR = 4.5; // Leaves >= 2.0 mm solid perimeter PETG wall & accepts Ø9.28 mm snap-in TPU vibration feet!
    const zFootSockTop = 1.6;
    const zFootConeTop = zFootSockTop + Math.max(0.5, footSocketR - kin.boltHoleR); // Exact 45° self-supporting cone!
    const footHoles = footHoleCenters.map(c => makeCircle2D(c.x, c.y, kin.boltHoleR, 24));
    const footSockets = footHoleCenters.map(c => makeCircle2D(c.x, c.y, footSocketR, 24));

    // Strictly ordered Z-stack breakpoints (ZERO overhangs > 45°, 100% SUPPORT-FREE!):
    const z0 = 0;
    const zChuteBot = dp.chuteZBot;          // 1.5 mm leak-proof chute bottom floor + 45° anti-wick spout drip beak
    const zChuteTop = dp.chuteZTop;          // 5.5 mm bridged chute ceiling -> vertical Ø10.0 mm sealing bore [5.5..10.5]!
    const zFloor = kin.baseFloorZ;           // 10.5 mm wet sump interior floor
    const sc = kin.sumpCradle;
    const zSeat = Math.max(zFloor + 2.0, sc.zSeat - 0.1);
    const zLipTop = sc.zLipTop;
    const zMortiseBayCeil = cm.zMortiseBayCeil;
    const zSlotFloor = cm.zSlotFloor;
    const zNutSlotBot = cm.zNutSlotBot;
    const zBoltBot = cm.zBoltBot;
    const zBoltTop = cm.zBoltTop;
    const zDeckBot = bay.zDeckBot;
    const zDeckNutTop = bay.zDeckNutTop;
    const zSaddle = kin.pinchLow.saddleZ;
    const zTop = kin.tableBottomZ;

    // Dual-Chamber Support-Free <=43° Vaulted Underside Bay (keeps ENTIRE PETG White plate < 1 kg on 1 spool!):
    //   1. Left Chamber (Motor-Bolt Access Vault): wide open hand bay under both M4 motor-cradle bolts ->
    //      <=43° Y-only taper into vaultMidPoly at zLeftVaultMid -> <=43° neck -> 7.65 mm bridged
    //      anti-rotation M4 hex-nut channel at Z=[zDeckBot..zDeckNutTop] (ZERO supports!)
    //   2. Right Chamber (43° X-Tapered Mortise Weight-Relief Vault, separated by a 4.5 mm central stiffening rib):
    //      hollows out dead solid PETG beneath the mortise floor while preserving the full 6.0 mm solid
    //      mortise floor and >=5.5 mm outer perimeter walls, tapering in X at <=42° to a 7.6 mm straight bridged apex!
    const vaultRibT = 3.8;
    const leftBayMinX = bay.minX;
    const leftBayMaxX = bay.vaultMaxX;
    const rightBayMinX = bay.vaultMaxX + vaultRibT;
    const rightBayMaxX = bay.maxX;
    const hasRightVault = (rightBayMaxX - rightBayMinX) >= 14.0;

    const leftVaultBaseMinX = hasRightVault ? leftBayMinX : bay.minX;
    const leftVaultBaseMaxX = hasRightVault ? leftBayMaxX : bay.maxX;
    const leftBayW = leftVaultBaseMaxX - leftVaultBaseMinX;
    const bayD = bay.maxY - bay.minY;
    const vaultW = bay.vaultMaxX - bay.vaultMinX;
    const vaultMidD = bay.vaultMidMaxY - bay.vaultMidMinY;
    const vaultSlotD = bay.vaultSlotMaxY - bay.vaultSlotMinY;

    const maxNeckShift = Math.max(
      bay.vaultSlotMinY - bay.vaultMidMinY,
      bay.vaultMidMaxY - bay.vaultSlotMaxY
    );
    // Give the left-chamber upper neck enough vertical Z rise so EVERY loft wall stays strictly <= 43°!
    const neckRise = Math.min(zDeckBot - (zFloor + 26.0), Math.max(12.0, Math.ceil(maxNeckShift * 1.08)));
    const zVaultNeckBot = zDeckBot - neckRise;
    const zLeftVaultMid = Math.min(zMortiseBayCeil, zVaultNeckBot);

    const maxLowerShiftX = Math.max(bay.vaultMinX - leftVaultBaseMinX, leftVaultBaseMaxX - bay.vaultMaxX);
    const maxLowerShiftY = Math.max(bay.vaultMidMinY - bay.minY, bay.maxY - bay.vaultMidMaxY);
    const maxLowerDiag = Math.hypot(maxLowerShiftX, maxLowerShiftY);
    const lowerTaperRise = Math.min(zLeftVaultMid - (zFloor + 3.0), Math.max(14.0, Math.ceil(maxLowerDiag * 1.08)));
    const zBayTaperBot = zLeftVaultMid - lowerTaperRise;

    const wrs = kin.worktableRearSlots;
    const hasRearWingSlots = Boolean(wrs && wrs.enabled && (wrs.wingFullZ > zBoltTop + 1.5) && (wrs.zFloor > wrs.wingFullZ + 1.0));
    const zWingFull = hasRearWingSlots ? wrs.wingFullZ : zSaddle;
    const wingOutMax = Math.max(xSumpL - tw.leftX, tw.rightX - xR);
    const zWingBot = Math.min(zSlotFloor - 0.5, zWingFull - Math.ceil(wingOutMax * 1.08));

    // All vaulted rounded rectangles use cornerSegs = 4 -> exact 20-vertex 1-to-1 loft topology!
    const fullBayPoly = makeRoundedRect2D(
      0.5 * (leftVaultBaseMinX + leftVaultBaseMaxX),
      0.5 * (bay.minY + bay.maxY),
      leftBayW,
      bayD,
      Math.min(bay.cornerR, leftBayW * 0.25),
      4
    );
    const vaultMidPoly = makeRoundedRect2D(
      0.5 * (bay.vaultMinX + bay.vaultMaxX),
      0.5 * (bay.vaultMidMinY + bay.vaultMidMaxY),
      vaultW,
      vaultMidD,
      Math.max(0.4, Math.min(3.0, vaultW * 0.2, vaultMidD * 0.25)),
      4
    );
    const vaultSlotPoly = makeRoundedRect2D(
      0.5 * (bay.vaultMinX + bay.vaultMaxX),
      0.5 * (bay.vaultSlotMinY + bay.vaultSlotMaxY),
      vaultW,
      vaultSlotD,
      Math.max(0.4, Math.min(0.8, vaultW * 0.15, vaultSlotD * 0.15)),
      4
    );

    // Optional right-chamber X-tapered gabled weight-relief vault under the mortise floor (zero diagonal corner steepening!)
    let rightVaultBasePoly = null;
    let rightVaultApexPoly = null;
    let zRightTaperBot = zMortiseBayCeil - 18.0;
    if (hasRightVault) {
      const rW = rightBayMaxX - rightBayMinX;
      const rApexW = Math.min(7.6, rW - 4.0);
      const rShiftX = 0.5 * (rW - rApexW);
      const rRise = Math.min(zMortiseBayCeil - (zFloor + 4.0), Math.max(10.0, Math.ceil(rShiftX * 1.12)));
      zRightTaperBot = zMortiseBayCeil - rRise;
      const rCX = 0.5 * (rightBayMinX + rightBayMaxX);
      const rCY = 0.5 * (bay.minY + bay.maxY);
      const rBaseR = Math.min(bay.cornerR, rW * 0.25);
      const rApexR = Math.min(1.0, rApexW * 0.2);
      rightVaultBasePoly = makeRoundedRect2D(rCX, rCY, rW, bayD, rBaseR, 4);
      rightVaultApexPoly = makeRoundedRect2D(rCX, rCY, rApexW, bayD, rApexR, 4);
    }

    // Exact linearly interpolated wing profile at any Z in [zWingBot .. zWingFull]
    // + 3-Station Universal Vertical 45° Dovetail Rails (Front-Right, Rear-Right, & Elongated Rear Back-Wall PSU Rail)!
    const sr = kin.sideAccessoryRail;
    const rsr = kin.rearSideAccessoryRail;
    const br = kin.rearAccessoryRail;

    const dtFrontActive = Boolean(
      sr && sr.enabled &&
      (sr.zCorbelBot > zFloor + 2.0) &&
      (sr.zRailTop < zWingBot - 2.0) &&
      ((sr.centerY - sr.headHalfY) > tw.minY + 4.5) &&
      ((sr.centerY + sr.headHalfY) < tw.maxY - 4.5)
    );
    const dtRearSideActive = Boolean(
      rsr && rsr.enabled &&
      (rsr.zCorbelBot > zFloor + 2.0) &&
      (rsr.zRailTop < zWingBot - 2.0) &&
      ((rsr.centerY - rsr.headHalfY) > tw.maxY + 2.0) &&
      ((rsr.centerY + rsr.headHalfY) < (cb0.y - chHW) - 1.5)
    );
    const dtBackActive = Boolean(
      br && br.enabled &&
      (br.zCorbelBot > zFloor + 2.0) &&
      (br.zRailTop < zWingBot - 1.5) &&
      ((br.centerX - br.headHalfX) > xRearL + 6.0) &&
      ((br.centerX + br.headHalfX) < xR - 6.0)
    );
    const anyRailActive = dtFrontActive || dtRearSideActive || dtBackActive;

    const makeRailOpts = (sideMode = 'anchor', backMode = 'anchor') => {
      if (!anyRailActive) return null;
      const rightRails = [];
      if (dtFrontActive) {
        rightRails.push({
          mode: sideMode,
          yNeck0: sr.centerY - sr.neckHalfY,
          yNeck1: sr.centerY + sr.neckHalfY,
          yHead0: sr.centerY - sr.headHalfY,
          yHead1: sr.centerY + sr.headHalfY,
          xOut: xR + sr.depth
        });
      }
      if (dtRearSideActive) {
        rightRails.push({
          mode: sideMode,
          yNeck0: rsr.centerY - rsr.neckHalfY,
          yNeck1: rsr.centerY + rsr.neckHalfY,
          yHead0: rsr.centerY - rsr.headHalfY,
          yHead1: rsr.centerY + rsr.headHalfY,
          xOut: xR + rsr.depth
        });
      }
      const rearRail = dtBackActive
        ? {
            mode: backMode,
            xNeck0: br.centerX - br.neckHalfX,
            xNeck1: br.centerX + br.neckHalfX,
            xHead0: br.centerX - br.headHalfX,
            xHead1: br.centerX + br.headHalfX,
            yOut: yRear + br.depth
          }
        : null;
      return { rightRails, rearRail };
    };

    const bodyAtZ = (z, sideMode = 'anchor', backMode = 'anchor') => {
      const t = Math.max(0, Math.min(1, (z - zWingBot) / Math.max(1e-4, zWingFull - zWingBot)));
      return buildSteppedBaseBody(xSumpL, xRearL, xR, yFront, yRear, yStep0, yStep1, 5.0, 5, splitYs, rearSplitXs, {
        minY: tw.minY,
        maxY: tw.maxY,
        leftX: xSumpL + t * (tw.leftX - xSumpL),
        rightX: xR + t * (tw.rightX - xR),
        chamfer: 4.0
      }, makeRailOpts(sideMode, backMode));
    };
    const bodyBaseBuilt = bodyAtZ(zWingBot, 'anchor', 'anchor');
    const bodyWingBuilt = bodyAtZ(zSaddle, 'anchor', 'anchor');
    const bodyBasePoly = bodyBaseBuilt.poly;
    const bodyWingPoly = bodyWingBuilt.poly;
    const bodyAtSlotFloor = bodyAtZ(zSlotFloor, 'anchor', 'anchor').poly;
    const bodyAtNutBot = bodyAtZ(zNutSlotBot, 'anchor', 'anchor').poly;
    const bodyAtBoltBotB = bodyAtZ(zBoltBot, 'anchor', 'anchor');
    const bodyAtBoltTopB = bodyAtZ(zBoltTop, 'anchor', 'anchor');
    const bodyAtWingFull = hasRearWingSlots ? bodyAtZ(zWingFull, 'anchor', 'anchor').poly : null;

    // Helper: CCW rectangle [x0, x1] x [y0, y1] with exact collinear split vertices on right/left edges!
    const makeSplitRect = (rx0, rx1, ry0, ry1, rYs = [], lYs = []) => {
      const rSorted = rYs.filter(y => y > ry0 + 1e-4 && y < ry1 - 1e-4).sort((a, b) => a - b);
      const lSorted = lYs.filter(y => y > ry0 + 1e-4 && y < ry1 - 1e-4).sort((a, b) => b - a);
      return ensureCCW2D([
        { x: rx0, y: ry0 },
        { x: rx1, y: ry0 },
        ...rSorted.map(y => ({ x: rx1, y })),
        { x: rx1, y: ry1 },
        { x: rx0, y: ry1 },
        ...lSorted.map(y => ({ x: rx0, y }))
      ]);
    };

    const sX0 = cm.spineSlotX0;
    const sX1 = cm.spineSlotX1;
    const sY0 = cm.spineSlotMinY;
    const sY1 = cm.spineSlotMaxY;
    const lX0 = cm.leftSlotX0;
    const lX1 = cm.leftSlotX1;
    const lY0 = cm.leftSlotMinY;
    const lY1 = cm.leftSlotMaxY;
    const n0X0 = cm.leftNutX0;
    const n0X1 = cm.leftNutX1;
    const n0TipX = cm.leftTipX0;
    const n1X0 = cm.spineNutX0;
    const n1X1 = cm.spineNutX1;
    const n1TipX = cm.spineTipX0;

    const allBoltYs = [cb0.y - chHW, cb0.y + chHW, cb1.y - chHW, cb1.y + chHW, cb2.y - chHW, cb2.y + chHW];
    const b0Ys = [cb0.y - chHW, cb0.y + chHW];
    const b1Ys = [cb1.y - chHW, cb1.y + chHW];
    const b2Ys = [cb2.y - chHW, cb2.y + chHW];

    // Deep vertical C-frame mortise pockets + 3× top-drop captive M4 hex-nut pockets
    const spineSlotPoly = makeSplitRect(sX0, sX1, sY0, sY1, allBoltYs, allBoltYs);
    const leftSlotPoly = makeSplitRect(lX0, lX1, lY0, lY1, b0Ys, b0Ys);
    const nut0Poly = makeSplitRect(n0X0, n0X1, cb0.y - nutHY, cb0.y + nutHY, b0Ys, b0Ys);
    const nut1Poly = makeSplitRect(n1X0, n1X1, cb1.y - nutHY, cb1.y + nutHY, b1Ys, b1Ys);
    const nut2Poly = makeSplitRect(n1X0, n1X1, cb2.y - nutHY, cb2.y + nutHY, b2Ys, b2Ys);
    const nutSlots = [nut0Poly, nut1Poly, nut2Poly];

    // Horizontal bolt-band [zBoltBot .. zBoltTop] geometry
    const rightBeforeB0 = bodyWingBuilt.rightSplits.filter(p => p.y <= cb0.y - chHW + 1e-4);
    const rightAfterB2 = bodyWingBuilt.rightSplits.filter(p => p.y >= cb2.y + chHW - 1e-4);
    const boltDetour = [
      { x: sX1, y: cb0.y - chHW }, { x: sX1, y: sY0 }, { x: sX0, y: sY0 }, { x: sX0, y: cb0.y - chHW },
      { x: lX1, y: cb0.y - chHW }, { x: lX1, y: lY0 }, { x: lX0, y: lY0 }, { x: lX0, y: cb0.y - chHW },
      { x: n0X1, y: cb0.y - chHW }, { x: n0X1, y: cb0.y - nutHY }, { x: n0X0, y: cb0.y - nutHY }, { x: n0X0, y: cb0.y - chHW },
      { x: n0TipX, y: cb0.y - chHW }, { x: n0TipX, y: cb0.y + chHW }, { x: n0X0, y: cb0.y + chHW },
      { x: n0X0, y: cb0.y + nutHY }, { x: n0X1, y: cb0.y + nutHY }, { x: n0X1, y: cb0.y + chHW },
      { x: lX0, y: cb0.y + chHW }, { x: lX0, y: lY1 }, { x: lX1, y: lY1 }, { x: lX1, y: cb0.y + chHW },
      { x: sX0, y: cb0.y + chHW },
      { x: sX0, y: cb1.y - chHW }, { x: n1X1, y: cb1.y - chHW }, { x: n1X1, y: cb1.y - nutHY },
      { x: n1X0, y: cb1.y - nutHY }, { x: n1X0, y: cb1.y - chHW }, { x: n1TipX, y: cb1.y - chHW },
      { x: n1TipX, y: cb1.y + chHW }, { x: n1X0, y: cb1.y + chHW }, { x: n1X0, y: cb1.y + nutHY },
      { x: n1X1, y: cb1.y + nutHY }, { x: n1X1, y: cb1.y + chHW }, { x: sX0, y: cb1.y + chHW },
      { x: sX0, y: cb2.y - chHW }, { x: n1X1, y: cb2.y - chHW }, { x: n1X1, y: cb2.y - nutHY },
      { x: n1X0, y: cb2.y - nutHY }, { x: n1X0, y: cb2.y - chHW }, { x: n1TipX, y: cb2.y - chHW },
      { x: n1TipX, y: cb2.y + chHW }, { x: n1X0, y: cb2.y + chHW }, { x: n1X0, y: cb2.y + nutHY },
      { x: n1X1, y: cb2.y + nutHY }, { x: n1X1, y: cb2.y + chHW }, { x: sX0, y: cb2.y + chHW },
      { x: sX0, y: sY1 }, { x: sX1, y: sY1 }, { x: sX1, y: cb2.y + chHW }
    ];
    const makeBoltedAt = (built) => ensureCCW2D([
      ...built.br,
      ...built.rightSplits.filter(p => p.y <= cb0.y - chHW + 1e-4),
      ...boltDetour,
      ...built.rightSplits.filter(p => p.y >= cb2.y + chHW - 1e-4),
      ...built.tr,
      ...built.topSplits,
      ...built.tl,
      ...built.leftSplits,
      ...built.bl
    ]);
    const bodyBoltedBot = makeBoltedAt(bodyAtBoltBotB);
    const bodyBoltedTop = makeBoltedAt(bodyAtBoltTopB);
    const cheekIsland1 = makeSplitRect(sX1, xR, cb0.y + chHW, cb1.y - chHW);
    const cheekIsland2 = makeSplitRect(sX1, xR, cb1.y + chHW, cb2.y - chHW);

    const boltChannelCaps = [
      makeSplitRect(sX1, xR, cb0.y - chHW, cb0.y + chHW),
      makeSplitRect(sX1, xR, cb1.y - chHW, cb1.y + chHW),
      makeSplitRect(sX1, xR, cb2.y - chHW, cb2.y + chHW),
      makeSplitRect(lX1, sX0, cb0.y - chHW, cb0.y + chHW),
      makeSplitRect(n0X1, lX0, cb0.y - chHW, cb0.y + chHW),
      makeSplitRect(n0TipX, n0X0, cb0.y - chHW, cb0.y + chHW),
      makeSplitRect(n1X1, sX0, cb1.y - chHW, cb1.y + chHW),
      makeSplitRect(n1TipX, n1X0, cb1.y - chHW, cb1.y + chHW),
      makeSplitRect(n1X1, sX0, cb2.y - chHW, cb2.y + chHW),
      makeSplitRect(n1TipX, n1X0, cb2.y - chHW, cb2.y + chHW)
    ];

    // 2x Vertical motor-cradle deck bolt bores emerging into the vaulted underside anti-rotation nut ceiling
    const deckBoltHoles = sortedDeckBolts.map(b => makeCircle2D(b.x, b.y, kin.boltHoleR, 24));

    // 3-tier unbroken waterproof sump interior cavity
    const cy0 = sc.yMin;
    const cy1 = sc.yMax;
    const xCradleL_In = kin.leftBridgeInnerX - 0.5;
    const xCradleL_Lip = kin.leftBridgeOuterX - tol;
    const xCradleR_In = kin.spineInnerX + 0.5;
    const xCradleR_Lip = kin.spineOuterX + tol;

    // Molded interior water-level fill-line ledge along the front-left bright white sump wall at Z = kin.waterLevelZ!
    // Gives an instant visual fill mark for exact blade immersion while staying strictly clear of G1/G4 & P1!
    const markY0 = yNotchMaxBot + 6.0;
    const markY1 = Math.min(cy0 - 6.0, markY0 + 36.0);
    const hasWaterMark = (markY1 - markY0 >= 14.0) && (kin.waterLevelZ > zLipTop + 5.0) && (kin.waterLevelZ < zSaddle - 5.0);
    const waterMarkInset = 1.6;
    const waterMarkEndCh = 2.0;
    const zWaterMarkTop = kin.waterLevelZ;
    const zWaterMarkBot = zWaterMarkTop - 1.8; // ~42° support-free underside bevel!
    const markFlatOpts = hasWaterMark ? { y0: markY0, y1: markY1, endCh: waterMarkEndCh, inset: 0 } : null;
    const markOutOpts = hasWaterMark ? { y0: markY0, y1: markY1, endCh: waterMarkEndCh, inset: waterMarkInset } : null;

    const sumpBaseBuilt = buildCradleSumpCavity(
      kin.sumpInnerMinX, kin.sumpInnerMaxX, kin.sumpInnerMinY, kin.sumpInnerMaxY,
      4.0, 4, yNotchMinBot, yNotchMaxBot, cy0, cy1, xCradleL_In, xCradleR_In, xCradleL_Lip, xCradleR_Lip, markFlatOpts
    );
    const sumpLipBuilt = buildCradleSumpCavity(
      kin.sumpInnerMinX, kin.sumpInnerMaxX, kin.sumpInnerMinY, kin.sumpInnerMaxY,
      4.0, 4, yNotchMinBot, yNotchMaxBot, cy0, cy1, xCradleL_Lip, xCradleR_Lip, null, null, markFlatOpts
    );
    const sumpFullBuilt = buildCradleSumpCavity(
      kin.sumpInnerMinX, kin.sumpInnerMaxX, kin.sumpInnerMinY, kin.sumpInnerMaxY,
      4.0, 4, yNotchMinBot, yNotchMaxBot, cy0, cy1, kin.sumpInnerMinX, kin.sumpInnerMaxX, null, null, markFlatOpts
    );
    const sumpMarkBuilt = hasWaterMark
      ? buildCradleSumpCavity(
          kin.sumpInnerMinX, kin.sumpInnerMaxX, kin.sumpInnerMinY, kin.sumpInnerMaxY,
          4.0, 4, yNotchMinBot, yNotchMaxBot, cy0, cy1, kin.sumpInnerMinX, kin.sumpInnerMaxX, null, null, markOutOpts
        )
      : null;
    const waterMarkShelfPoly = hasWaterMark
      ? ensureCCW2D([
          { x: kin.sumpInnerMinX, y: markY0 - waterMarkEndCh },
          { x: kin.sumpInnerMinX + waterMarkInset, y: markY0 },
          { x: kin.sumpInnerMinX + waterMarkInset, y: markY1 },
          { x: kin.sumpInnerMinX, y: markY1 + waterMarkEndCh },
          { x: kin.sumpInnerMinX, y: markY1 },
          { x: kin.sumpInnerMinX, y: markY0 }
        ])
      : null;

    const leftSeatPoly = ensureCCW2D([
      { x: xCradleL_Lip, y: cy0 }, { x: xCradleL_In, y: cy0 },
      { x: xCradleL_In, y: cy1 },  { x: xCradleL_Lip, y: cy1 }
    ]);
    const rightSeatPoly = ensureCCW2D([
      { x: xCradleR_In, y: cy0 },  { x: xCradleR_Lip, y: cy0 },
      { x: xCradleR_Lip, y: cy1 }, { x: xCradleR_In, y: cy1 }
    ]);
    const leftLipTopPoly = ensureCCW2D([
      { x: kin.sumpInnerMinX, y: cy0 }, { x: xCradleL_Lip, y: cy0 },
      { x: xCradleL_Lip, y: cy1 },      { x: kin.sumpInnerMinX, y: cy1 }
    ]);
    const rightLipTopPoly = ensureCCW2D([
      { x: xCradleR_Lip, y: cy0 },      { x: kin.sumpInnerMaxX, y: cy0 },
      { x: kin.sumpInnerMaxX, y: cy1 }, { x: xCradleR_Lip, y: cy1 }
    ]);

    // Upper rim polygons above zSaddle (Z = zSaddle .. zTop) with matching angled saddle-notch loft
    const makeFrontRimPoly = (yNMin) => ensureCCW2D([
      ...bodyWingBuilt.br,
      { x: xR, y: yNMin },
      { x: kin.sumpInnerMaxX, y: yNMin },
      ...sumpFullBuilt.br.slice().reverse(),
      ...sumpFullBuilt.bl.slice().reverse(),
      { x: kin.sumpInnerMinX, y: yNMin },
      { x: xSumpL, y: yNMin },
      ...bodyWingBuilt.bl
    ]);
    const frontRimPolyBot = makeFrontRimPoly(yNotchMinBot);
    const frontRimPolyTop = makeFrontRimPoly(yNotchMinTop);

    const rightRearPtsBot = bodyWingBuilt.rightSplits.filter(p => p.y >= yNotchMaxBot - 1e-4);
    const leftRearPtsBot = bodyWingBuilt.leftSplits.filter(p => p.y >= yNotchMaxBot - 1e-4);
    const rightRearPtsTop = rightRearPtsBot.map((p, idx) => idx === 0 ? { x: p.x, y: yNotchMaxTop } : p);
    const leftRearPtsTop = leftRearPtsBot.map((p, idx) => idx === leftRearPtsBot.length - 1 ? { x: p.x, y: yNotchMaxTop } : p);

    const makeRearDeckPoly = (rPts, lPts, yNMax) => ensureCCW2D([
      ...rPts,
      ...bodyWingBuilt.tr,
      ...bodyWingBuilt.topSplits,
      ...bodyWingBuilt.tl,
      ...lPts,
      { x: kin.sumpInnerMinX, y: yNMax },
      ...(hasWaterMark
        ? [
            { x: kin.sumpInnerMinX, y: markY0 - waterMarkEndCh },
            { x: kin.sumpInnerMinX, y: markY0 },
            { x: kin.sumpInnerMinX, y: markY1 },
            { x: kin.sumpInnerMinX, y: markY1 + waterMarkEndCh }
          ]
        : []),
      { x: kin.sumpInnerMinX, y: cy0 },
      { x: kin.sumpInnerMinX, y: cy1 },
      ...sumpFullBuilt.tl.slice().reverse(),
      ...sumpFullBuilt.tr.slice().reverse(),
      { x: kin.sumpInnerMaxX, y: cy1 },
      { x: kin.sumpInnerMaxX, y: cy0 },
      { x: kin.sumpInnerMaxX, y: yNMax }
    ]);
    const rearDeckPolyBot = makeRearDeckPoly(rightRearPtsBot, leftRearPtsBot, yNotchMaxBot);
    const rearDeckPolyTop = makeRearDeckPoly(rightRearPtsTop, leftRearPtsTop, yNotchMaxTop);

    const leftSaddleFloor = ensureCCW2D([
      { x: xSumpL, y: yNotchMinBot },
      { x: kin.sumpInnerMinX, y: yNotchMinBot },
      { x: kin.sumpInnerMinX, y: yNotchMaxBot },
      { x: xSumpL, y: yNotchMaxBot }
    ]);
    const rightSaddleFloor = ensureCCW2D([
      { x: kin.sumpInnerMaxX, y: yNotchMinBot },
      { x: xR, y: yNotchMinBot },
      { x: xR, y: yNotchMaxBot },
      { x: kin.sumpInnerMaxX, y: yNotchMaxBot }
    ]);

    // ---- 100% SUPPORT-FREE WATERTIGHT Z-STACK ASSEMBLY (ZERO T-JUNCTIONS!) ----

    // Layer 0a [0 .. zChuteBot (1.5 mm)]: Waterproof bottom chute floor + 45° anti-wick pour spout beak
    //   + 4× underside TPU foot sockets + dual-chamber vaulted rear lightening bays!
    const bottomVaultHoles = hasRightVault ? [fullBayPoly, rightVaultBasePoly] : [fullBayPoly];
    mb.addTriangulatedZ(baseFootSpout0, [...footSockets, ...bottomVaultHoles], z0, false);
    addLoftWallLoop(mb, baseFootSpout0, baseFootSpout1, z0, zChuteBot, false);

    // 4× Independent Foot Hold-Down Bore / 45°-Chamfered Underside TPU Foot Socket Stacks [z0 .. zFloor]!
    footHoles.forEach((hole, i) => {
      const sock = footSockets[i];
      mb.addWallLoop(sock, z0, zFootSockTop, true);
      addLoftWallLoop(mb, sock, hole, zFootSockTop, zFootConeTop, true);
      mb.addWallLoop(hole, zFootConeTop, zFloor, true);
    });

    // Step at zChuteBot: Bridged front-left side-exit drain chute + open pour spout floor opens UPWARD (+Z)!
    mb.addTriangulatedZ(chuteFloorPoly, [], zChuteBot, true);

    // Layer 0b [zChuteBot .. zChuteTop (5.5 mm)]: 4.0 mm tall × 10.0 mm wide bridged drain chute & open anti-wick pour spout!
    mb.addWallLoop(baseFootChutedPoly, zChuteBot, zChuteTop, false);

    // Step at zChuteTop: Pour spout side-wall top rims close (+Z) & bridged foot chute roof closes (-Z),
    // leaving the laser-round Ø10.0 mm vertical TPU sealing bore open UPWARD [5.5 .. 10.5]!
    mb.addTriangulatedZ(spoutTopWallBot, [], zChuteTop, true);
    mb.addTriangulatedZ(spoutTopWallTop, [], zChuteTop, true);
    mb.addTriangulatedZ(chuteCeilingPoly, [], zChuteTop, false);

    // Layer 0c [zChuteTop .. zFloor (10.5 mm)]: 5.0 mm laser-round vertical TPU sealing bore + stabilizer foot flange!
    // Gentle 100% support-free interior floor slant drains water & glass slurry directly toward the front-left drain bore!
    const fs = kin.sumpFloorSlope;
    const useSlopedFloor = Boolean(fs && fs.enabled && (zFloor + fs.maxRiseZ < zSeat - 0.5));
    const zFloorAt = useSlopedFloor
      ? (x, y) => zFloor + fs.gx * Math.max(0, x - fs.originX) + fs.gy * Math.max(0, y - fs.originY)
      : () => zFloor;

    mb.addWallLoop(baseFootPoly, zChuteTop, zFootBevelBot, false);
    addLoftWallLoop(mb, baseFootPoly, baseFootTopPoly, zFootBevelBot, zFloor, false);
    if (useSlopedFloor) {
      addVariableWallLoop(mb, drainHolePoly, () => zChuteTop, zFloorAt, true);
    } else {
      mb.addWallLoop(drainHolePoly, zChuteTop, zFloor, true);
    }

    // Top of chamfered stabilizer plinth outside bodyBasePoly + sloped waterproof sump interior floor draining into Ø10.0 mm bore!
    mb.addTriangulatedZ(baseFootTopPoly, [bodyBasePoly, ...footHoles], zFloor, true);
    if (useSlopedFloor) {
      addSlopedTriangulatedZ(mb, sumpBaseBuilt.poly, [drainHolePoly], zFloorAt, true);
    } else {
      mb.addTriangulatedZ(sumpBaseBuilt.poly, [drainHolePoly], zFloor, true);
    }

    // Dual-Chamber Support-Free <=43° Vaulted Underside Bays:
    //   1. Left Chamber (Motor-Bolt Vault): wide hand bay -> <=43° Y-funnel -> straight chimney -> <=43° neck -> 7.65 mm bridged nut channel!
    mb.addWallLoop(fullBayPoly, z0, zBayTaperBot, true);
    addLoftWallLoop(mb, fullBayPoly, vaultMidPoly, zBayTaperBot, zLeftVaultMid, true);
    if (zVaultNeckBot > zLeftVaultMid + 0.1) {
      mb.addWallLoop(vaultMidPoly, zLeftVaultMid, zVaultNeckBot, true);
    }
    addLoftWallLoop(mb, vaultMidPoly, vaultSlotPoly, zVaultNeckBot, zDeckBot, true);
    mb.addWallLoop(vaultSlotPoly, zDeckBot, zDeckNutTop, true);
    mb.addTriangulatedZ(vaultSlotPoly, deckBoltHoles, zDeckNutTop, false);
    deckBoltHoles.forEach(h => mb.addWallLoop(h, zDeckNutTop, zTop, true));

    //   2. Right Chamber (42° Pyramidal Mortise Weight-Relief Vault, saves ~120 g dead PETG!)
    if (hasRightVault) {
      mb.addWallLoop(rightVaultBasePoly, z0, zRightTaperBot, true);
      addLoftWallLoop(mb, rightVaultBasePoly, rightVaultApexPoly, zRightTaperBot, zMortiseBayCeil, true);
      mb.addTriangulatedZ(rightVaultApexPoly, [], zMortiseBayCeil, false);
    }

    // Decoupled Outer Sump Wall Stack [zFloor .. zWingBot] + 3-Station Universal Vertical 45° Male Dovetail Rails!
    if (anyRailActive) {
      const refRail = dtFrontActive ? sr : (dtRearSideActive ? rsr : br);
      const zC0 = refRail.zCorbelBot;
      const zC1 = refRail.zCorbelMid; // +5.5 mm -> 45.0° outward corbel stage
      const zC2 = refRail.zRailBot;   // +5.5 mm -> 45.0° dovetail cheek flare stage
      const zSideTop = (dtFrontActive || dtRearSideActive) ? refRail.zRailTop : zC2;
      const zBackTop = dtBackActive ? br.zRailTop : zSideTop;

      const bodyAllBlock = bodyAtZ(zWingBot, 'block', 'block').poly;
      const bodyAllDove = bodyAtZ(zWingBot, 'dovetail', 'dovetail').poly;
      const bodyBackOnlyDove = bodyAtZ(zWingBot, 'anchor', 'dovetail').poly;

      const activeRightSpecs = [
        ...(dtFrontActive ? [{ yNeck0: sr.centerY - sr.neckHalfY, yNeck1: sr.centerY + sr.neckHalfY, yHead0: sr.centerY - sr.headHalfY, yHead1: sr.centerY + sr.headHalfY, depth: sr.depth }] : []),
        ...(dtRearSideActive ? [{ yNeck0: rsr.centerY - rsr.neckHalfY, yNeck1: rsr.centerY + rsr.neckHalfY, yHead0: rsr.centerY - rsr.headHalfY, yHead1: rsr.centerY + rsr.headHalfY, depth: rsr.depth }] : [])
      ];
      const backSpec = dtBackActive
        ? { xNeck0: br.centerX - br.neckHalfX, xNeck1: br.centerX + br.neckHalfX, xHead0: br.centerX - br.headHalfX, xHead1: br.centerX + br.headHalfX, depth: br.depth }
        : null;

      mb.addWallLoop(bodyBasePoly, zFloor, zC0, false);

      // Stage 1 [zC0 .. zC1]: Exact watertight 45° outward corbel prisms on ALL active rail anchor edges!
      const nB = bodyBasePoly.length;
      for (let i = 0; i < nB; i++) {
        const nxt = (i + 1) % nB;
        const p0 = bodyBasePoly[i];
        const p1 = bodyBasePoly[nxt];
        const rMatch = activeRightSpecs.find(rs =>
          Math.abs(p0.x - xR) < 1e-4 && Math.abs(p1.x - xR) < 1e-4 &&
          Math.abs(p0.y - rs.yNeck0) < 1e-4 && Math.abs(p1.y - rs.yNeck1) < 1e-4
        );
        const isBackMatch = backSpec &&
          Math.abs(p0.y - yRear) < 1e-4 && Math.abs(p1.y - yRear) < 1e-4 &&
          Math.abs(p0.x - backSpec.xNeck1) < 1e-4 && Math.abs(p1.x - backSpec.xNeck0) < 1e-4;
        if (rMatch) {
          const a0 = mb.addVertex(xR, rMatch.yNeck0, zC0);
          const d0 = mb.addVertex(xR, rMatch.yNeck1, zC0);
          const a1 = mb.addVertex(xR, rMatch.yNeck0, zC1);
          const b1 = mb.addVertex(xR + rMatch.depth, rMatch.yNeck0, zC1);
          const c1 = mb.addVertex(xR + rMatch.depth, rMatch.yNeck1, zC1);
          const d1 = mb.addVertex(xR, rMatch.yNeck1, zC1);
          mb.addTriIdx(a0, b1, a1);
          mb.addQuadIdx(a0, d0, c1, b1);
          mb.addTriIdx(d0, d1, c1);
        } else if (isBackMatch) {
          const a0 = mb.addVertex(backSpec.xNeck1, yRear, zC0);
          const d0 = mb.addVertex(backSpec.xNeck0, yRear, zC0);
          const a1 = mb.addVertex(backSpec.xNeck1, yRear, zC1);
          const b1 = mb.addVertex(backSpec.xNeck1, yRear + backSpec.depth, zC1);
          const c1 = mb.addVertex(backSpec.xNeck0, yRear + backSpec.depth, zC1);
          const d1 = mb.addVertex(backSpec.xNeck0, yRear, zC1);
          mb.addTriIdx(a0, b1, a1);
          mb.addQuadIdx(a0, d0, c1, b1);
          mb.addTriIdx(d0, d1, c1);
        } else {
          const v00 = mb.addVertex(p0.x, p0.y, zC0);
          const v01 = mb.addVertex(p1.x, p1.y, zC0);
          const v11 = mb.addVertex(p1.x, p1.y, zC1);
          const v10 = mb.addVertex(p0.x, p0.y, zC1);
          mb.addQuadIdx(v00, v01, v11, v10);
        }
      }

      // Stage 2 [zC1 .. zC2]: Exact 45.0° planar dovetail cheek flare across all active stations!
      addLoftWallLoop(mb, bodyAllBlock, bodyAllDove, zC1, zC2, false);

      // Stage 3 [zC2 .. zSideTop]: Crisp vertical 45° male dovetail rails!
      if (zSideTop > zC2 + 0.05) {
        mb.addWallLoop(bodyAllDove, zC2, zSideTop, false);
      }

      // Cap right-wall stations (Front-Right & Rear-Right) cleanly at zSideTop!
      for (const rs of activeRightSpecs) {
        const cap = ensureCCW2D([
          { x: xR, y: rs.yNeck0 },
          { x: xR + rs.depth, y: rs.yHead0 },
          { x: xR + rs.depth, y: rs.yHead1 },
          { x: xR, y: rs.yNeck1 }
        ]);
        mb.addTriangulatedZ(cap, [], zSideTop, true);
      }

      // Stage 4 [zSideTop .. zBackTop]: Elongated Rear Back-Wall PSU Dovetail continues straight UP for extra grip!
      if (backSpec) {
        if (zBackTop > zSideTop + 0.05) {
          mb.addWallLoop(bodyBackOnlyDove, zSideTop, zBackTop, false);
        }
        const backCap = ensureCCW2D([
          { x: backSpec.xNeck1, y: yRear },
          { x: backSpec.xHead1, y: yRear + backSpec.depth },
          { x: backSpec.xHead0, y: yRear + backSpec.depth },
          { x: backSpec.xNeck0, y: yRear }
        ]);
        mb.addTriangulatedZ(backCap, [], zBackTop, true);
      }

      mb.addWallLoop(bodyBasePoly, Math.max(zSideTop, zBackTop), zWingBot, false);
    } else {
      mb.addWallLoop(bodyBasePoly, zFloor, zWingBot, false);
    }

    // Decoupled Sump Interior Cavity Wall Stack [zFloor .. zSaddle]: sloped floor-to-cradle -> cradle cheeks -> water gauge!
    if (useSlopedFloor) {
      addVariableWallLoop(mb, sumpBaseBuilt.poly, zFloorAt, () => zSeat, true);
    } else {
      mb.addWallLoop(sumpBaseBuilt.poly, zFloor, zSeat, true);
    }
    mb.addTriangulatedZ(leftSeatPoly, [], zSeat, true);
    mb.addTriangulatedZ(rightSeatPoly, [], zSeat, true);

    mb.addWallLoop(sumpLipBuilt.poly, zSeat, zLipTop, true);
    mb.addTriangulatedZ(leftLipTopPoly, [], zLipTop, true);
    mb.addTriangulatedZ(rightLipTopPoly, [], zLipTop, true);

    if (hasWaterMark) {
      mb.addWallLoop(sumpFullBuilt.poly, zLipTop, zWaterMarkBot, true);
      addLoftWallLoop(mb, sumpFullBuilt.poly, sumpMarkBuilt.poly, zWaterMarkBot, zWaterMarkTop, true);
      mb.addTriangulatedZ(waterMarkShelfPoly, [], zWaterMarkTop, true);
      mb.addWallLoop(sumpFullBuilt.poly, zWaterMarkTop, zSaddle, true);
    } else {
      mb.addWallLoop(sumpFullBuilt.poly, zLipTop, zSaddle, true);
    }

    // Layer 2a [zWingBot .. zSlotFloor]: Solid 6.0 mm mortise floor block + start of wing corbel!
    const bodyAtMortise = bodyAtZ(zMortiseBayCeil).poly;
    if (zMortiseBayCeil > zWingBot + 0.05) {
      addLoftWallLoop(mb, bodyBasePoly, bodyAtMortise, zWingBot, zMortiseBayCeil, false);
      addLoftWallLoop(mb, bodyAtMortise, bodyAtSlotFloor, zMortiseBayCeil, zSlotFloor, false);
    } else {
      addLoftWallLoop(mb, bodyBasePoly, bodyAtSlotFloor, zWingBot, zSlotFloor, false);
    }

    // Step at zSlotFloor: BOTH 34 mm deep C-frame mortise sockets open UPWARD (+Z)!
    mb.addTriangulatedZ(spineSlotPoly, [], zSlotFloor, true);
    mb.addTriangulatedZ(leftSlotPoly, [], zSlotFloor, true);

    // Layer 2b [zSlotFloor .. zNutSlotBot]: Deep mortise walls + continuing wing corbel
    addLoftWallLoop(mb, bodyAtSlotFloor, bodyAtNutBot, zSlotFloor, zNutSlotBot, false);
    mb.addWallLoop(spineSlotPoly, zSlotFloor, zNutSlotBot, true);
    mb.addWallLoop(leftSlotPoly, zSlotFloor, zNutSlotBot, true);

    // Step at zNutSlotBot: 3× top-drop anti-rotation captive M4 hex-nut pockets open UPWARD (+Z)!
    nutSlots.forEach(np => mb.addTriangulatedZ(np, [], zNutSlotBot, true));

    // Layer 2c [zNutSlotBot .. zBoltBot]: Mortise walls + nut drop pockets below horizontal cross-bolt channels
    addLoftWallLoop(mb, bodyAtNutBot, bodyAtBoltBotB.poly, zNutSlotBot, zBoltBot, false);
    mb.addWallLoop(spineSlotPoly, zNutSlotBot, zBoltBot, true);
    mb.addWallLoop(leftSlotPoly, zNutSlotBot, zBoltBot, true);
    nutSlots.forEach(np => mb.addWallLoop(np, zNutSlotBot, zBoltBot, true));

    // Step at zBoltBot: 3× horizontal M4 cross-bolt channels + blind tip reliefs open UPWARD (+Z)!
    boltChannelCaps.forEach(cap => mb.addTriangulatedZ(cap, [], zBoltBot, true));

    // Layer 2d [zBoltBot .. zBoltTop]: 4.6 mm tall bridged horizontal cross-bolt band
    addLoftWallLoop(mb, bodyBoltedBot, bodyBoltedTop, zBoltBot, zBoltTop, false);
    mb.addWallLoop(cheekIsland1, zBoltBot, zBoltTop, false);
    mb.addWallLoop(cheekIsland2, zBoltBot, zBoltTop, false);

    // Step at zBoltTop: 4.6 mm bridged bolt-channel ceilings close cleanly (-Z, zero supports!)
    boltChannelCaps.forEach(cap => mb.addTriangulatedZ(cap, [], zBoltTop, false));

    // Layer 2e [zBoltTop .. zSaddle]: Finish corbelled worktable wings cleanly at zWingFull (giving thick solid wing blocks for rear 45° lock pockets!)
    if (hasRearWingSlots && bodyAtWingFull) {
      addLoftWallLoop(mb, bodyAtBoltTopB.poly, bodyAtWingFull, zBoltTop, zWingFull, false);
      mb.addWallLoop(bodyWingPoly, zWingFull, zSaddle, false);
    } else {
      addLoftWallLoop(mb, bodyAtBoltTopB.poly, bodyWingPoly, zBoltTop, zSaddle, false);
    }
    mb.addWallLoop(spineSlotPoly, zBoltTop, zSaddle, true);
    mb.addWallLoop(leftSlotPoly, zBoltTop, zSaddle, true);
    nutSlots.forEach(np => mb.addWallLoop(np, zBoltTop, zSaddle, true));

    // Horizontal saddle floors at Z = zSaddle (left & right notches for symmetric under-table pinch bridge!)
    mb.addTriangulatedZ(leftSaddleFloor, [], zSaddle, true);
    mb.addTriangulatedZ(rightSaddleFloor, [], zSaddle, true);

    // Layer 3 [zSaddle .. zTop]: Angled-saddle front rim + winged rear mortise deck rim
    addLoftWallLoop(mb, frontRimPolyBot, frontRimPolyTop, zSaddle, zTop, false);
    addLoftWallLoop(mb, rearDeckPolyBot, rearDeckPolyTop, zSaddle, zTop, false);
    mb.addWallLoop(spineSlotPoly, zSaddle, zTop, true);
    mb.addWallLoop(leftSlotPoly, zSaddle, zTop, true);
    nutSlots.forEach(np => mb.addWallLoop(np, zSaddle, zTop, true));

    // Raised 45° beveled linear V-rail on dry rear deck for upright-printed 11_motor_rear_cradle.stl
    // (Thickens & stiffens rear deck right beneath the lowered motor — 100% support-free!)
    const mt = kin.motorCradle.track;
    const zRailTop = zTop + mt.railHeight;
    const railEndCh = mt.railHeight * 0.65;
    const railBotPoly = ensureCCW2D([
      { x: kin.motorCradle.centerX - mt.railBotHalfW, y: mt.railMinY },
      { x: kin.motorCradle.centerX + mt.railBotHalfW, y: mt.railMinY },
      { x: kin.motorCradle.centerX + mt.railBotHalfW, y: mt.railMaxY },
      { x: kin.motorCradle.centerX - mt.railBotHalfW, y: mt.railMaxY }
    ]);
    const railTopPoly = ensureCCW2D([
      { x: kin.motorCradle.centerX - mt.railTopHalfW, y: mt.railMinY + railEndCh },
      { x: kin.motorCradle.centerX + mt.railTopHalfW, y: mt.railMinY + railEndCh },
      { x: kin.motorCradle.centerX + mt.railTopHalfW, y: mt.railMaxY - railEndCh },
      { x: kin.motorCradle.centerX - mt.railTopHalfW, y: mt.railMaxY - railEndCh }
    ]);
    addLoftWallLoop(mb, railBotPoly, railTopPoly, zTop, zRailTop, false);
    mb.addTriangulatedZ(railTopPoly, [], zRailTop, true);

    // Layer 1 Splash Defense: Full-Width 4.0 mm Raised Waterproof Sump-Rim Drip Dams (Left Wing + Right Rim)
    // + Integral Forward-Sloping Rear Sump-Return Drain Ramp in the center wet-belt channel (0° overhang!)
    // Catches 100% of run-down water from 06_full_splash_shroud.stl and funnels it straight back into the wet sump!
    const extraDeckHoles = [];
    const dams = kin.rearSumpDams;
    const addDeckDripDam = (x0, x1, y0, y1, h, bev) => {
      const bot = ensureCCW2D([
        { x: x0, y: y0 }, { x: x1, y: y0 },
        { x: x1, y: y1 }, { x: x0, y: y1 }
      ]);
      const bx = Math.min(bev, (x1 - x0) * 0.25);
      const by = Math.min(bev, (y1 - y0) * 0.25);
      const top = ensureCCW2D([
        { x: x0 + bx, y: y0 + by }, { x: x1 - bx, y: y0 + by },
        { x: x1 - bx, y: y1 - by }, { x: x0 + bx, y: y1 - by }
      ]);
      addLoftWallLoop(mb, bot, top, zTop, zTop + h, false);
      mb.addTriangulatedZ(top, [], zTop + h, true);
      extraDeckHoles.push(bot);
    };
    if (dams && dams.hasLeftDam) {
      addDeckDripDam(dams.leftX0, dams.leftX1, dams.yMin, dams.yMax, dams.height, dams.bevel);
    }
    if (dams && dams.hasRightDam) {
      addDeckDripDam(dams.rightX0, dams.rightX1, dams.yMin, dams.yMax, dams.height, dams.bevel);
    }
    if (dams && dams.rearCurb && dams.rearCurb.enabled) {
      const c = dams.rearCurb;
      addDeckDripDam(c.x0, c.x1, c.y0, c.y1, c.height, c.bevel);
    }
    if (dams && dams.ramp && dams.ramp.enabled) {
      const r = dams.ramp;
      const rampBot = ensureCCW2D([
        { x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 },
        { x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }
      ]);
      const bx = Math.min(0.5, (r.x1 - r.x0) * 0.15);
      const byRear = Math.min(0.5, (r.y1 - r.y0) * 0.15);
      const b0 = mb.addVertex(r.x0, r.y0, zTop);
      const b1 = mb.addVertex(r.x1, r.y0, zTop);
      const b2 = mb.addVertex(r.x1, r.y1, zTop);
      const b3 = mb.addVertex(r.x0, r.y1, zTop);
      const t0 = mb.addVertex(r.x0 + bx, r.y0, zTop + r.frontH);
      const t1 = mb.addVertex(r.x1 - bx, r.y0, zTop + r.frontH);
      const t2 = mb.addVertex(r.x1 - bx, r.y1 - byRear, zTop + r.rearH);
      const t3 = mb.addVertex(r.x0 + bx, r.y1 - byRear, zTop + r.rearH);
      mb.addQuadIdx(b0, b1, t1, t0);
      mb.addQuadIdx(b1, b2, t2, t1);
      mb.addQuadIdx(b2, b3, t3, t2);
      mb.addQuadIdx(b3, b0, t0, t3);
      mb.addQuadIdx(t0, t1, t2, t3);
      extraDeckHoles.push(rampBot);
    }

    // Twin 100% Support-Free 45° Rear Undercut Wing Catch Slots [wrs.zFloor .. zTop] (captures 02_removable_worktable rear tongues!)
    const rearWingSlotHoles = [];
    if (hasRearWingSlots) {
      const slotSpecs = [
        [wrs.leftX0, wrs.leftX1],
        [wrs.rightX0, wrs.rightX1]
      ];
      for (const [sx0, sx1] of slotSpecs) {
        const botP = ensureCCW2D([
          { x: sx0, y: wrs.yFront }, { x: sx1, y: wrs.yFront },
          { x: sx1, y: wrs.yBack  }, { x: sx0, y: wrs.yBack  }
        ]);
        const topP = ensureCCW2D([
          { x: sx0, y: wrs.yFront }, { x: sx1, y: wrs.yFront },
          { x: sx1, y: wrs.yLip   }, { x: sx0, y: wrs.yLip   }
        ]);
        mb.addTriangulatedZ(botP, [], wrs.zFloor, true);
        addLoftWallLoop(mb, botP, topP, wrs.zFloor, wrs.zLipBot, true); // Rear wall corbels forward at exact 45.0°!
        mb.addWallLoop(topP, wrs.zLipBot, zTop, true);
        rearWingSlotHoles.push(topP);
      }
    }

    // Top deck caps at Z = tableBottomZ (excluding raised V-rail, sump drip dams, rear sump-return ramp, and twin rear wing slots!)
    mb.addTriangulatedZ(frontRimPolyTop, [], zTop, true);
    mb.addTriangulatedZ(rearDeckPolyTop, [spineSlotPoly, leftSlotPoly, ...nutSlots, ...deckBoltHoles, railBotPoly, ...extraDeckHoles, ...rearWingSlotHoles], zTop, true);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'housing_sump_base',
      name: 'Support-Free Stepped Waterproof Sump, Pour Spout, Water Gauge & Rear Mortise Base',
      category: 'chassis',
      filename: '01_water_sump_base.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('PETG_BASIC_WHITE', 'Best watertight layer fusion (zero fiber micro-porosity), low warp, bright interior with molded water-level fill gauge, and entire PETG White plate fits under 1 kg on a single Bambu spool!'),
      cutawayGroup: true,
      assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, -34],
      printOrientationNote: 'PETG Basic — White (30106). Print flat on Z=0 (5 perimeters, 5 bottom layers, 25–30% gyroid, ZERO SUPPORTS — all overhangs <= 45°!). Dual-chamber underside vault keeps the entire PETG White plate (< 1 kg) on a single spool, molded interior ridge marks exact fill height, protruding 45° left pour spout prevents wicking, raised rear V-rail stiffens the motor deck, and 4 underside sockets accept snap-in TPU anti-slip feet.'
    }));

    // 4× Printable Snap-In TPU 95A Vibration-Damping Anti-Slip Feet (press into underside sockets, optional pass-through for M4 bench bolts!)
    {
      const fmb = new ManifoldMeshBuilder();
      const padR = 6.3;
      const padH = 3.0;
      const studR = footSocketR + 0.14; // +0.14 mm radial compliant TPU interference press-fit!
      const studCoreR = footSocketR - 0.12;
      const studH = zFootSockTop + 1.1; // Engages 1.6 mm straight socket + 1.1 mm into 45° cone!
      const boreR = kin.boltHoleR + 0.1; // Allows optional M4 workbench bolt right through the TPU isolation grommet!
      addRevolveProfile(fmb, [
        { r: boreR, z: 0 },
        { r: padR - 0.4, z: 0 },
        { r: padR, z: 0.4 },
        { r: padR, z: padH - 0.35 },
        { r: padR - 0.35, z: padH },
        { r: studCoreR, z: padH },
        { r: studR, z: padH + 0.5 },
        { r: studR, z: padH + zFootSockTop - 0.15 },
        { r: Math.max(boreR + 0.7, studR - 1.1), z: padH + studH }, // Matches 45° socket cone!
        { r: boreR, z: padH + studH }
      ], { segments: 32, closedLoop: true });
      fmb.ensureOutwardWinding();
      fmb.shiftToBedOrigin(true);

      footHoleCenters.forEach((fc, idx) => {
        parts.push(createPart({
          id: `anti_slip_foot_${idx + 1}`,
          name: `Snap-In TPU Anti-Slip Vibration Foot #${idx + 1}`,
          category: 'chassis',
          filename: `20_anti_slip_foot_${idx + 1}.stl`,
          mesh: fmb,
          printable: true,
          qty: 1,
          ...partFilamentSpec('TPU_95A_RED', 'Elastomeric Shore 95A dampens 775 motor buzz, prevents wet-bench sliding, and snaps cleanly into the base underside sockets (with center bore for optional M4 bench bolting).'),
          assemblyTransform: {
            position: [fc.x, fc.y, -padH],
            rotation: [0, 0, 0]
          },
          explodedOffset: [fc.x < 0 ? -10 : 10, fc.y < 0 ? -12 : 12, -52],
          printOrientationNote: 'TPU 95A HF — Red (51200). Print flat on its wide rubber pad at Z=0 (100% walls, ZERO supports). Press straight into the 4 underside sockets of 01_water_sump_base.stl.'
        }));
      });
    }
  }

  // =========================================================================
  // 2. PRINTABLE: 1-Piece Removable Pull-Out Slotted Worktable
  //    Features:
  //      - 45° TOP-DROP-IN beveled throat insert seat (glass load locks it tighter!)
  //      - Recessed perimeter water-catchment gutters (1.6 mm deep, support-free 3.2 mm bridge)
  //        routing spilled cutting water directly through dedicated drop-drains into the wet sump!
  //      - 4-Way perimeter locating skirt with REAR WING RETENTION HOOKS (impossible to slide
  //        forward when pulling glass toward yourself; lifts straight UP in 1 second for cleaning!)
  // =========================================================================
  {
    const tMinY = kin.tableMinY;
    const tMaxY = kin.tableMaxY;
    const slotHW = kin.tableSlotHalfW;
    const ti = kin.throatInsert;
    const c = 14.0; // Smooth ergonomic R14 circular outer corners (replaces sharp octagonal bevels!)
    const cornerSegs = 5;

    const inHW = ti.innerHW;
    const outHW = ti.outerHW;
    const inY0 = ti.yMin;
    const inY1 = ti.yMax;
    const outY0 = ti.yMin - ti.brimPadY;
    const outY1 = ti.yMax + ti.brimPadY;
    const tH = kin.tableThickness;
    const zBevelBot = ti.stepZ;
    const zEdgeChamf = Math.min(2.0, Math.max(0.8, zBevelBot - 1.2)); // Sleek 45° underside perimeter edge chamfer (0° overhang!)
    const ditchD = Math.min(3.10, Math.max(1.2, tH - zBevelBot - 0.15)); // Deep anti-scratch slurry ditches over solid structural core!
    const zDitchFloor = tH - ditchD;

    const makeCornerArc = (cx, cy, rad, a0, a1) => {
      const pts = [];
      for (let i = 0; i <= cornerSegs; i++) {
        const a = a0 + (i / cornerSegs) * (a1 - a0);
        pts.push({ x: cx + Math.cos(a) * rad, y: cy + Math.sin(a) * rad });
      }
      return pts;
    };

    const makeTableOuterAtT = (u, edgeInset = 0) => {
      const hw = inHW + u * (outHW - inHW);
      const y0 = inY0 + u * (outY0 - inY0);
      const y1 = inY1 + u * (outY1 - inY1);
      const xW = kin.tableHalfW - edgeInset;
      const yF = tMinY + edgeInset;
      const rF = Math.max(3.0, c - edgeInset);
      const rR = Math.max(3.0, c - edgeInset * 0.5);
      return ensureCCW2D([
        ...makeCornerArc(-xW + rF, yF + rF, rF, Math.PI, Math.PI * 1.5),
        ...makeCornerArc(+xW - rF, yF + rF, rF, -Math.PI * 0.5, 0),
        ...makeCornerArc(+xW - rR, tMaxY - rR, rR, 0, Math.PI * 0.5),
        { x:  slotHW + 1.5, y: tMaxY },
        { x:  slotHW, y: tMaxY - 2.0 },
        { x:  slotHW, y: y1 },
        { x:  hw, y: y1 },
        { x:  hw, y: y0 },
        { x: -hw, y: y0 },
        { x: -hw, y: y1 },
        { x: -slotHW, y: y1 },
        { x: -slotHW, y: tMaxY - 2.0 },
        { x: -slotHW - 1.5, y: tMaxY },
        ...makeCornerArc(-xW + rR, tMaxY - rR, rR, Math.PI * 0.5, Math.PI)
      ]);
    };

    const tableBottomOuter = makeTableOuterAtT(0, zEdgeChamf);
    const tableLowerOuter = makeTableOuterAtT(0, 0);
    const tableTopOuter = makeTableOuterAtT(1, 0);

    // Adaptive High-Stiffness / Low-Mass Underside Cantilever Truss Frame (scales smoothly with parameterized `tableDepth`!):
    //   - Sleek 5.2 mm webs × up to 26.5 mm total fulcrum depth deliver matching/higher bh³ rigidity while keeping PETG White < 1 kg!
    //   - Twin 45° Support-Free Rear Locking Tongues + Beefed-Up 8.5 mm Inner Front Rim Lock Tabs (zero cam-out!)
    const tol = params.slidingClearance;
    const tw = kin.tableWings;
    const wrs = kin.worktableRearSlots;
    const railInnerL = tw.leftX - tol;
    const railInnerR = tw.rightX + tol;
    const railInnerF = kin.sumpOuterMinY - 0.22;
    const railW = 4.5;
    const railOuterL = Math.max(-kin.tableHalfW + 5.5, railInnerL - railW);
    const railOuterR = Math.min(kin.tableHalfW - 5.5, railInnerR + railW);
    const railEndY = Math.min(tMaxY - 2.0, tw.maxY - 1.5);
    const cantileverMm = Math.max(0, railInnerF - tMinY);
    const useCantileverTruss = cantileverMm >= 26.0;
    const railFrontW = useCantileverTruss ? railW : Math.min(railW, Math.max(4.5, cantileverMm - 4.5));
    const railOuterF = railInnerF - railFrontW;
    const yFrontBeamOut = tMinY + 5.5;
    const yFrontBeamIn = yFrontBeamOut + 4.5;
    const liftGapHalfX = 18.0; // Clean 36 mm center finger-lift opening along front sump wall
    const keelOutX = liftGapHalfX + 4.5;
    const railTipH = 9.0;      // 16.0 mm total beam height at front edge / compact U-skirt
    const railRootH = useCantileverTruss
      ? Number(Math.min(24.5, Math.max(railTipH, 10.0 + (cantileverMm - 32.0) * 0.115)).toFixed(2))
      : railTipH;
    const hasHaunch = useCantileverTruss && (railRootH > railTipH + 0.8) && ((railOuterF - yFrontBeamOut) >= 24.0);
    const haunchLen = hasHaunch
      ? Math.min(railOuterF - yFrontBeamOut - 10.0, Math.max(14.0, (railOuterF - yFrontBeamOut) * 0.48))
      : 0;
    const yHaunchOut = hasHaunch ? (railOuterF - haunchLen) : yFrontBeamOut;
    const yHaunchIn = hasHaunch ? Math.min(railInnerF - 2.0, yHaunchOut + 6.0) : yFrontBeamIn;

    // Lower rib skirt [z = 0 .. -railTipH]: either compact U-skirt or monolithic 4-beam cantilever torsion frame!
    const worktableRibFrame = useCantileverTruss
      ? ensureCCW2D([
          { x: railOuterL,    y: yFrontBeamOut },
          { x: railInnerL,    y: yFrontBeamOut },
          { x: railInnerL,    y: railOuterF    },
          { x: -keelOutX,     y: railOuterF    },
          { x: -keelOutX,     y: yFrontBeamOut },
          { x: -liftGapHalfX, y: yFrontBeamOut }, // Collinear split vertex matching frontTieCap & ribHaunchL!
          { x: +liftGapHalfX, y: yFrontBeamOut }, // Collinear split vertex matching frontTieCap & ribHaunchR!
          { x: +keelOutX,     y: yFrontBeamOut },
          { x: +keelOutX,     y: railOuterF    },
          { x: railInnerR,    y: railOuterF    },
          { x: railInnerR,    y: yFrontBeamOut },
          { x: railOuterR,    y: yFrontBeamOut },
          { x: railOuterR,    y: railEndY      },
          { x: railInnerR,    y: railEndY      },
          { x: railInnerR,    y: railInnerF    },
          { x: +liftGapHalfX, y: railInnerF    },
          { x: +liftGapHalfX, y: yFrontBeamIn  },
          { x: -liftGapHalfX, y: yFrontBeamIn  },
          { x: -liftGapHalfX, y: railInnerF    },
          { x: railInnerL,    y: railInnerF    },
          { x: railInnerL,    y: railEndY      },
          { x: railOuterL,    y: railEndY      }
        ])
      : ensureCCW2D([
          { x: railOuterL, y: railOuterF },
          { x: railOuterR, y: railOuterF },
          { x: railOuterR, y: railEndY   },
          { x: railInnerR, y: railEndY   },
          { x: railInnerR, y: railInnerF },
          { x: railInnerL, y: railInnerF },
          { x: railInnerL, y: railEndY   },
          { x: railOuterL, y: railEndY   }
        ]);
    const frontTieCap = hasHaunch
      ? ensureCCW2D([
          { x: -liftGapHalfX, y: yFrontBeamOut },
          { x: +liftGapHalfX, y: yFrontBeamOut },
          { x: +liftGapHalfX, y: yFrontBeamIn  },
          { x: -liftGapHalfX, y: yFrontBeamIn  }
        ])
      : null;
    const makeRibHalfL = (yOut, yIn) => ensureCCW2D([
      { x: railOuterL,    y: yOut       },
      { x: railInnerL,    y: yOut       },
      { x: railInnerL,    y: railOuterF },
      { x: -keelOutX,     y: railOuterF },
      { x: -keelOutX,     y: yOut       },
      { x: -liftGapHalfX, y: yOut       },
      { x: -liftGapHalfX, y: yIn        },
      { x: -liftGapHalfX, y: railInnerF },
      { x: railInnerL,    y: railInnerF },
      { x: railInnerL,    y: railEndY   },
      { x: railOuterL,    y: railEndY   }
    ]);
    const makeRibHalfR = (yOut, yIn) => ensureCCW2D([
      { x: +liftGapHalfX, y: yOut       },
      { x: +keelOutX,     y: yOut       },
      { x: +keelOutX,     y: railOuterF },
      { x: railInnerR,    y: railOuterF },
      { x: railInnerR,    y: yOut       },
      { x: railOuterR,    y: yOut       },
      { x: railOuterR,    y: railEndY   },
      { x: railInnerR,    y: railEndY   },
      { x: railInnerR,    y: railInnerF },
      { x: +liftGapHalfX, y: railInnerF },
      { x: +liftGapHalfX, y: yIn        }
    ]);
    const ribHalfL_bot = hasHaunch ? makeRibHalfL(yFrontBeamOut, yFrontBeamIn) : null;
    const ribHalfL_top = hasHaunch ? makeRibHalfL(yHaunchOut, yHaunchIn) : null;
    const ribHalfR_bot = hasHaunch ? makeRibHalfR(yFrontBeamOut, yFrontBeamIn) : null;
    const ribHalfR_top = hasHaunch ? makeRibHalfR(yHaunchOut, yHaunchIn) : null;

    // Beefed-Up Twin Inner Front Sump-Wall Lock Tabs (8.5 mm deep -> 6.0 mm straight vertical shear behind sump front wall!)
    const frontTabH = 8.5;
    const frontTabChamf = 2.5; // 45° bottom-front lead-in bevel for effortless push-down seating!
    const fTabY0 = kin.sumpInnerMinY + 0.22;
    const fTabY1 = Math.min(kin.pinchLow.frontYAtTop - 2.4, fTabY0 + 5.2);
    const fTabInX = Math.max(kin.pinchAxisX + kin.pinchBearingR + 1.4, 15.5);
    const fTabOutL = Math.max(kin.sumpInnerMinX + 2.0, -27.5);
    const fTabOutR = Math.min(kin.sumpInnerMaxX - 2.0, +27.5);
    const frontLockTabs = [];
    if (fTabY1 - fTabY0 >= 3.2) {
      const makeTabPair = (x0, x1) => ({
        base: ensureCCW2D([
          { x: x0, y: fTabY0 }, { x: x1, y: fTabY0 },
          { x: x1, y: fTabY1 }, { x: x0, y: fTabY1 }
        ]),
        tip: ensureCCW2D([
          { x: x0, y: fTabY0 + frontTabChamf }, { x: x1, y: fTabY0 + frontTabChamf },
          { x: x1, y: fTabY1 },                 { x: x0, y: fTabY1 }
        ])
      });
      if (-fTabInX - fTabOutL >= 8.0) frontLockTabs.push(makeTabPair(fTabOutL, -fTabInX));
      if (fTabOutR - fTabInX >= 8.0) frontLockTabs.push(makeTabPair(fTabInX, fTabOutR));
    }

    // Twin 45° Support-Free Underside Rear Locking Tongues (slide straight back into 01_water_sump_base's twin rear wing pockets!)
    const rearTongues = [];
    const rtNeckH = wrs ? wrs.lipH : 2.0; // 2.0 mm straight neck
    const rtSweepH = wrs ? Math.max(5.5, wrs.overhangY - 1.0) : 7.0; // 7.0 mm exact 45.0° rearward capture sweep!
    const rtTotalH = rtNeckH + rtSweepH; // 9.0 mm total depth (1.0 mm clear above 10.0 mm pocket floor!)
    if (wrs && wrs.enabled) {
      const tongueThickY = 6.6;
      const yTop1 = wrs.yLip - 0.35;
      const yTop0 = yTop1 - tongueThickY;
      const yTip0 = yTop0 + rtSweepH; // Exact 45.0° parallelogram tooth -> 0.0 mm² overhang > 45° when printed upside down!
      const yTip1 = yTop1 + rtSweepH;
      const makeTongue = (x0, x1) => ({
        neck: ensureCCW2D([
          { x: x0, y: yTop0 }, { x: x1, y: yTop0 },
          { x: x1, y: yTop1 }, { x: x0, y: yTop1 }
        ]),
        tip: ensureCCW2D([
          { x: x0, y: yTip0 }, { x: x1, y: yTip0 },
          { x: x1, y: yTip1 }, { x: x0, y: yTip1 }
        ])
      });
      rearTongues.push(
        makeTongue(wrs.leftX0 + 0.35, wrs.leftX1 - 0.35),
        makeTongue(wrs.rightX0 + 0.35, wrs.rightX1 - 0.35)
      );
    }

    // Inverted Tight-Mesh Anti-Scratch Waffle Grill (~33% glass contact / ~67% ditches!)
    //   - Continuous 1.4 mm smooth PEI top contact ribs beveling at 11° to 2.1 mm structural ribs (~7.6 mm tight pitch!)
    //   - Cells directly over the open wet sump (kept strictly clear of the lower 624ZZ pinch bearings & front lock tabs!)
    //     punch 100% ALL THE WAY THROUGH as an open drainage grate straight into the water bath!
    //   - Cells over the dry cantilevered wings & pinch bearings stay closed-bottom 2.9 mm deep slurry ditches
    //     (5.5 mm square bridges anchored on all 4 sides by continuous ribs -> ZERO sag, ZERO supports, ZERO drips!)
    // Continuous 43° Self-Supporting V-Bottom Perimeter Anti-Drip Catchment Moat (ZERO bridging, ZERO supports!)
    // Frames the left, front, and right perimeter just inside the outer lip to arrest forward glass runoff before
    // it can drip over the front edge onto the user's lap, framing the tight-mesh waffle grill inside `border = 7.8 mm`!
    const moatOutInset = 3.2;
    const moatW = 2.8;
    const moatInInset = moatOutInset + moatW; // 6.0 mm
    const moatMidInset = moatOutInset + moatW * 0.5; // 4.6 mm
    const moatRearY = tMaxY - Math.max(c + 2.0, 16.0);
    const buildMoatChain = (ins) => {
      const xW = kin.tableHalfW - ins;
      const yF = tMinY + ins;
      const rC = Math.max(2.0, c - ins);
      return [
        { x: -xW, y: moatRearY },
        ...makeCornerArc(-xW + rC, yF + rC, rC, Math.PI, Math.PI * 1.5),
        ...makeCornerArc(+xW - rC, yF + rC, rC, -Math.PI * 0.5, 0),
        { x: +xW, y: moatRearY }
      ];
    };
    const moatOutChain = buildMoatChain(moatOutInset);
    const moatMidChain = buildMoatChain(moatMidInset);
    const moatInChain = buildMoatChain(moatInInset);
    const perimeterMoatPoly = ensureCCW2D([...moatOutChain, ...moatInChain.slice().reverse()]);

    const border = 7.8; // Leaves solid 1.8 mm smooth rim between perimeter drip moat and waffle grill!
    const ribTopW = 1.4;
    const ribBev = 0.35;
    const targetPitch = 7.6;

    const xMaxGrid = kin.tableHalfW - border;
    const xStartHalf = ribTopW * 0.5;
    const spanXHalf = xMaxGrid - xStartHalf;
    const nColsHalf = Math.max(8, Math.round((spanXHalf + ribTopW) / targetPitch));
    const cellTopW = (spanXHalf - (nColsHalf - 1) * ribTopW) / nColsHalf;

    const yMinGrid = tMinY + border;
    const yMaxGrid = tMaxY - 4.8;
    const spanY = yMaxGrid - yMinGrid;
    const nRowsY = Math.max(14, Math.round((spanY + ribTopW) / targetPitch));
    const cellTopH = (spanY - (nRowsY - 1) * ribTopW) / nRowsY;

    const gridCornerR = Math.max(2.0, c - border);
    const gridCornerCX = kin.tableHalfW - c;
    const gridCornerFY = tMinY + c;
    const gridCornerRY = tMaxY - c;
    const sumpSafeMaxX = Math.min(kin.sumpInnerMaxX, Math.abs(kin.sumpInnerMinX)) - 4.0;
    const sumpSafeMinY = Math.max(kin.sumpInnerMinY + 6.5, fTabY1 + 1.5);
    const sumpSafeMaxY = kin.sumpInnerMaxY - 4.5;
    const pinchSafeX = kin.pinchAxisX + kin.pinchBearingR + 2.6;
    const pinchSafeY = kin.pinchLow.backYAtSaddle + 5.0;

    const throughCells = [];
    const closedCells = [];

    const pushGrillCell = (x0, x1, y0, y1, isThrough) => {
      const topR = ensureCCW2D([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]);
      const botR = ensureCCW2D([
        { x: x0 + ribBev, y: y0 + ribBev }, { x: x1 - ribBev, y: y0 + ribBev },
        { x: x1 - ribBev, y: y1 - ribBev }, { x: x0 + ribBev, y: y1 - ribBev }
      ]);
      const topL = ensureCCW2D([{ x: -x1, y: y0 }, { x: -x0, y: y0 }, { x: -x0, y: y1 }, { x: -x1, y: y1 }]);
      const botL = ensureCCW2D([
        { x: -x1 + ribBev, y: y0 + ribBev }, { x: -x0 - ribBev, y: y0 + ribBev },
        { x: -x0 - ribBev, y: y1 - ribBev }, { x: -x1 + ribBev, y: y1 - ribBev }
      ]);
      const bucket = isThrough ? throughCells : closedCells;
      bucket.push({ top: topR, bot: botR }, { top: topL, bot: botL });
    };

    for (let col = 0; col < nColsHalf; col++) {
      const x0 = xStartHalf + col * (cellTopW + ribTopW);
      const x1 = x0 + cellTopW;
      for (let row = 0; row < nRowsY; row++) {
        const y0 = yMinGrid + row * (cellTopH + ribTopW);
        const y1 = y0 + cellTopH;

        // Exact circular R14 corner clearance check (front & rear corners!)
        if (x1 > gridCornerCX && y0 < gridCornerFY && Math.hypot(x1 - gridCornerCX, y0 - gridCornerFY) > gridCornerR) continue;
        if (x1 > gridCornerCX && y1 > gridCornerRY && Math.hypot(x1 - gridCornerCX, y1 - gridCornerRY) > Math.max(2.0, c - 4.8)) continue;
        if (x0 < outHW + 2.6 && y1 > outY0 - 2.6 && y0 < outY1 + 2.6) continue;
        if (x0 < slotHW + 2.8 && y1 > outY1) continue;

        const bx0 = x0 + ribBev, bx1 = x1 - ribBev;
        const by0 = y0 + ribBev, by1 = y1 - ribBev;
        const overOpenSump =
          bx1 <= sumpSafeMaxX &&
          by0 >= sumpSafeMinY &&
          by1 <= sumpSafeMaxY &&
          (bx0 >= pinchSafeX || by0 >= pinchSafeY);

        pushGrillCell(x0, x1, y0, y1, overOpenSump);
      }
    }

    const allCells = [...throughCells, ...closedCells];

    const mbTable = new ManifoldMeshBuilder();
    // 1. Adaptive Underside Locating Skirt / Tapered Cantilever Truss Rib Frame (0.0° overhang, 0.0 mm² bridges!)
    if (hasHaunch) {
      mbTable.addTriangulatedZ(ribHalfL_top, [], -railRootH, false);
      addLoftWallLoop(mbTable, ribHalfL_top, ribHalfL_bot, -railRootH, -railTipH, false);
      mbTable.addTriangulatedZ(ribHalfR_top, [], -railRootH, false);
      addLoftWallLoop(mbTable, ribHalfR_top, ribHalfR_bot, -railRootH, -railTipH, false);
      mbTable.addTriangulatedZ(frontTieCap, [], -railTipH, false);
      mbTable.addWallLoop(worktableRibFrame, -railTipH, 0, false);
    } else {
      mbTable.addTriangulatedZ(worktableRibFrame, [], -railTipH, false);
      mbTable.addWallLoop(worktableRibFrame, -railTipH, 0, false);
    }
    // 2. Twin inner front sump-wall lock tabs with 45° push-down lead-in chamfers
    for (const tab of frontLockTabs) {
      mbTable.addTriangulatedZ(tab.tip, [], -frontTabH, false);
      addLoftWallLoop(mbTable, tab.tip, tab.base, -frontTabH, -(frontTabH - frontTabChamf), false);
      mbTable.addWallLoop(tab.base, -(frontTabH - frontTabChamf), 0, false);
    }
    // 3. Twin 45° underside rear locking tongues (slot straight into 01_water_sump_base's twin rear wing catch pockets!)
    for (const rt of rearTongues) {
      mbTable.addTriangulatedZ(rt.tip, [], -rtTotalH, false);
      addLoftWallLoop(mbTable, rt.tip, rt.neck, -rtTotalH, -rtNeckH, false);
      mbTable.addWallLoop(rt.neck, -rtNeckH, 0, false);
    }
    mbTable.addTriangulatedZ(
      tableBottomOuter,
      [
        worktableRibFrame,
        ...frontLockTabs.map(t => t.base),
        ...rearTongues.map(rt => rt.neck),
        ...throughCells.map(cell => cell.bot)
      ],
      0,
      false
    );
    // Sleek 45° sculpted underside perimeter edge chamfer [0 .. zEdgeChamf] -> full outer wall [zEdgeChamf .. zBevelBot] -> throat bevel!
    addLoftWallLoop(mbTable, tableBottomOuter, tableLowerOuter, 0, zEdgeChamf, false);
    mbTable.addWallLoop(tableLowerOuter, zEdgeChamf, zBevelBot, false);
    addLoftWallLoop(mbTable, tableLowerOuter, tableTopOuter, zBevelBot, tH, false);

    // Open-through waffle-grate cells over open wet sump (zero bridging, direct slurry drainage!)
    for (const cell of throughCells) {
      mbTable.addWallLoop(cell.bot, 0, zDitchFloor, true);
      addLoftWallLoop(mbTable, cell.bot, cell.top, zDitchFloor, tH, true);
    }
    // Closed-bottom 45° pyramidal waffle ditches over dry wings & front apron (ZERO bridging, ZERO supports when printed face-down!)
    const pyrRimH = 0.35; // Crisp 0.35 mm vertical ditch edge on the smooth PEI glass face
    const zPyrRim = tH - pyrRimH;
    const pyrRise = Math.min(tH - pyrRimH - 1.4, Math.max(cellTopW, cellTopH) * 0.5 * 1.05); // <= 43.6° on all 4 pyramid faces!
    const zPyrApex = zPyrRim - pyrRise;
    for (const cell of closedCells) {
      mbTable.addWallLoop(cell.top, zPyrRim, tH, true);
      const pts = cell.top;
      const cx = 0.25 * (pts[0].x + pts[1].x + pts[2].x + pts[3].x);
      const cy = 0.25 * (pts[0].y + pts[1].y + pts[2].y + pts[3].y);
      const vApex = mbTable.addVertex(cx, cy, zPyrApex);
      const vRim = pts.map(p => mbTable.addVertex(p.x, p.y, zPyrRim));
      for (let i = 0; i < 4; i++) {
        const nxt = (i + 1) % 4;
        mbTable.addTriIdx(vRim[i], vRim[nxt], vApex);
      }
    }
    // Continuous 43° Self-Supporting V-Bottom Perimeter Anti-Drip Catchment Moat (0° bridge, 0° overhang > 43°!)
    {
      const moatVDepth = Math.min(1.55, moatW * 0.5 * 1.08);
      const zMoatApex = zPyrRim - moatVDepth;
      mbTable.addWallLoop(perimeterMoatPoly, zPyrRim, tH, true);
      const nM = moatOutChain.length;
      const outV = moatOutChain.map(p => mbTable.addVertex(p.x, p.y, zPyrRim));
      const inV = moatInChain.map(p => mbTable.addVertex(p.x, p.y, zPyrRim));
      const midV = moatMidChain.map(p => mbTable.addVertex(p.x, p.y, zMoatApex));
      for (let i = 0; i < nM - 1; i++) {
        // Outer moat wall sloping down-inward to centerline apex (inward-facing pocket normals point +Z / into channel!)
        mbTable.addQuadIdx(outV[i], outV[i + 1], midV[i + 1], midV[i]);
        // Inner moat wall sloping down-outward to centerline apex
        mbTable.addQuadIdx(midV[i], midV[i + 1], inV[i + 1], inV[i]);
      }
      // Crisp watertight triangular end-caps at both rear ends of the U-moat!
      mbTable.addTriIdx(inV[0], outV[0], midV[0]);
      mbTable.addTriIdx(outV[nM - 1], inV[nM - 1], midV[nM - 1]);
    }
    // Continuous flat top glass-contact grill ribs + outer perimeter lip at z = tH (printed upside-down on Z = 0 smooth PEI!)
    mbTable.addTriangulatedZ(tableTopOuter, [perimeterMoatPoly, ...allCells.map(cell => cell.top)], tH, true);
    mbTable.ensureOutwardWinding();

    // Flip upside down for flat mirror-smooth print on Z = 0 (continuous 1.4 mm grill mesh on PEI; 5.5 mm cells bridge with ZERO supports!)
    mbTable.rotateY(Math.PI);
    mbTable.translate(0, 0, tH);

    const tableDepthActual = Math.round(tMaxY - tMinY);
    const fwdReachCm = ((kin.frontCutY - tMinY) / 10).toFixed(1);
    const maxRibTotalH = (tH + (hasHaunch ? railRootH : railTipH)).toFixed(1);

    parts.push(createPart({
      id: 'removable_worktable',
      name: `Removable Rear-Slot Worktable (${tableDepthActual} mm Deep / ${fwdReachCm} cm Front Reach, ${maxRibTotalH} mm Ribs)`,
      category: 'table',
      filename: '02_removable_worktable.stl',
      mesh: mbTable,
      printable: true,
      qty: 1,
      ...partFilamentSpec('PETG_BASIC_WHITE', `Dead-flat ${tH.toFixed(1)} mm thick worktable (${tableDepthActual} mm deep, ${fwdReachCm} cm ahead of blade), 44° zero-bridge pyramidal waffle cutouts, ${maxRibTotalH} mm adaptive underside cantilever ribs (ZERO wobble, NO front legs!), twin 45° rear locking tongues, and 8.5 mm front push-down lock tabs.`, { alt: true }),
      cutawayGroup: true,
      assemblyTransform: {
        position: [0, 0, kin.tableTopZ],
        rotation: [0, Math.PI, 0]
      },
      explodedOffset: [0, -86, 28],
      printOrientationNote: `PETG Basic — White (30106). Pre-flipped FACE-DOWN on Z=0 for a mirror-smooth Engineering/PEI glass-working surface with ZERO supports & ZERO bridging (every closed dry waffle cutout tapers to a 44° self-closing pyramid, center sump cells drain straight through, and the ${maxRibTotalH} mm adaptive cantilever ribs & 45° rear tongues grow straight upward!).`
    }));
  }

  // =========================================================================
  // 3. PRINTABLE: Tall Dry-Hand Dual-Rib Self-Sealing TPU 95A Sump Drain Plug (Ø10.44 mm ribs!)
  //    Seals 100% watertight inside the laser-round Ø10.0 mm vertical sump port with ZERO O-ring,
  //    while its rigid-feel 100%-wall ribbed TPU pull stem rises +16 mm ABOVE the static waterline
  //    (still clearing 14_under_table_pinch_bridge overhead!) so you drain completely DRY-HANDED!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const dp = kin.drainPort;
    const rRib = dp.boreR + 0.22;    // Ø10.44 mm compliant TPU interference ribs (+0.44 mm over Ø10.0 mm bore -> 100% watertight!)
    const rCore = dp.boreR - 0.35;   // Ø9.30 mm flex valley between dual sealing ribs
    const rNose = dp.boreR - 0.65;   // Tapered entry nose for easy finger insertion
    const capR = Math.min(dp.capR, 6.2); // Keeps sump-floor sealing shoulder strictly clear of inner left sump wall!
    const gripCapR = 5.6;                // Compact Ø11.2 mm flared dry-hand pull handle clears left wall & P1 axle cleanly!
    const stemR = 3.8;                   // Ø7.6 mm solid 100%-wall TPU pull rod (stiff enough to push/pull effortlessly!)
    const plugLen = Math.max(4.4, (kin.baseFloorZ - dp.chuteZTop) - 0.2); // 4.8 mm fits laser-round bore without blocking chute!
    const stemTotalAboveFloor = Math.max(12.0, (dp.stemTopZ || (kin.waterLevelZ + 16.0)) - kin.baseFloorZ);
    const gripH = 9.5;                   // Flared dry-hand pinch-grip handle at top (above waterline!)
    const baseSeatH = 3.0;               // Wide sump-floor seating flange above the sealing barrel
    const zBaseSeat = Math.max(gripH + 3.0, stemTotalAboveFloor - baseSeatH);
    const zSealStart = stemTotalAboveFloor;
    const totalH = zSealStart + plugLen;

    // Built upside-down flat on its dry-hand top grip cap at Z=0 (all flares <= 45°, ZERO supports!)
    addRevolveProfile(mb, [
      { r: 0, z: 0 },
      { r: gripCapR - 0.5, z: 0 },
      { r: gripCapR, z: 0.6 },            // Flared ergonomic dry-hand pull cap (Ø11.2 mm)
      { r: gripCapR, z: 2.6 },
      { r: stemR, z: 4.5 },               // 45° dry-hand finger pinch waist
      { r: stemR, z: zBaseSeat - 2.6 },
      { r: capR, z: zBaseSeat },          // <=45° outward flare to sump-floor sealing shoulder
      { r: capR, z: zSealStart - 0.2 },
      { r: rCore, z: zSealStart },
      { r: rCore, z: zSealStart + 0.45 },
      { r: rRib, z: zSealStart + 1.05 },  // Upper interference sealing rib #1 (Ø10.44 mm, <=44° lead-in!)
      { r: rRib, z: zSealStart + 1.65 },
      { r: rCore, z: zSealStart + 2.25 }, // Flex relief valley
      { r: rCore, z: zSealStart + 2.65 },
      { r: rRib, z: zSealStart + 3.25 },  // Lower interference sealing rib #2 (Ø10.44 mm, <=44° lead-in!)
      { r: rRib, z: zSealStart + 3.80 },
      { r: rNose, z: totalH },            // 45° self-centering lead-in nose
      { r: 0, z: totalH }
    ], { segments: 40, closedLoop: false });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    parts.push(createPart({
      id: 'sump_drain_plug',
      name: 'Dry-Hand Tall-Stem Dual-Rib TPU Drain Plug (Ø10.44 mm Interference Fit)',
      category: 'chassis',
      filename: '13_sump_drain_plug.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('TPU_95A_RED', 'Elastomeric Shore 95A dual Ø10.44 mm interference ribs seal 100% leak-proof with zero O-ring, while the tall ribbed pull stem keeps the bright red handle +16 mm ABOVE the glass-slurry waterline!'),
      assemblyTransform: {
        position: [dp.x, dp.y, kin.baseFloorZ + stemTotalAboveFloor],
        rotation: [Math.PI, 0, 0]
      },
      explodedOffset: [-12, -16, 68],
      printOrientationNote: 'TPU 95A HF — Red (51200). Print flat on its wide top grip cap at Z=0 (100% walls, ZERO supports — all transitions <= 45°!). Pull straight UP by the dry handle rising +16 mm above the water to drain cleanly out the front-left anti-wick pour spout without ever touching glass slurry.'
    }));
  }

  return parts;
}
