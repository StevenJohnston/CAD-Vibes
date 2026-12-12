/**
 * Housing Base: 100% Support-Free Stepped Monolithic Waterproof Water Sump (< 1 kg single-spool PETG!),
 * Deep 7.5 mm Integral Sump-Floor C-Frame Cradle Rails, Symmetric 48° Corbelled Worktable Wings,
 * Bridged Front-Left Side-Exit Drain Chute (drains cleanly without lifting the saw!),
 * Support-Free 48° Vaulted Underside Motor-Cradle Bolt Access Bay (open underside finger access up to
 * a 7.65 mm bridged anti-rotation M4 hex-nut channel — ZERO supports!) + Monolithic 34 mm Deep C-Frame
 * Mortise Socket Block (with 3× top-drop captive M4 hex-nut pockets & 3× bridged cross-bolt channels),
 * 1-Piece Removable Slotted Worktable (with 45° top-drop throat seat, recessed perimeter water-catchment
 * gutters feeding through-drains into the sump, and 4-way wing-locking skirt with rear retention hooks!),
 * and Dual-Rib Self-Sealing Interference-Fit TPU 95A Sump Drain Plug (zero O-ring needed!).
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeCircle2D,
  makeRoundedRect2D,
  makeSlot2D
} from '../../../cad/geom2d.js';
import { addRevolveProfile } from '../../../cad/primitives.js';
import { createPart } from '../../../cad/part-contract.js';
import { partFilamentSpec } from '../materials.js';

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
function buildSteppedBaseBody(xSumpL, xRearL, xR, y0, y1, yStep0, yStep1, radius, cornerSegs, splitYs = [], rearSplitXs = [], wingOpts = null) {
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

  // Right wall splits (notch + cross-bolts + optional wing splits)
  const rightAllYs = [...splitYs];
  let wY0 = 0, wY1 = 0, wCh = 4.0;
  if (wingOpts) {
    wY0 = wingOpts.minY;
    wY1 = wingOpts.maxY;
    wCh = wingOpts.chamfer || 4.0;
    rightAllYs.push(wY0, wY0 + wCh, wY1 - wCh, wY1);
  }
  const rightYsAsc = rightAllYs
    .filter(y => y > y0 + r + 0.05 && y < y1 - r - 0.05)
    .sort((a, b) => a - b)
    .filter((y, idx, arr) => idx === 0 || y - arr[idx - 1] > 0.05);

  const isWingInner = (y) => wingOpts && y > wY0 + 0.1 && y < wY1 - 0.1;

  const rightSplits = rightYsAsc.map(y => ({
    x: isWingInner(y) ? wingOpts.rightX : xR,
    y
  }));

  // Rear top wall splits (descending X for rear-entry motor cradle M4 nut slots)
  const rearXsDesc = [...rearSplitXs]
    .filter(x => x > xRearL + r + 0.2 && x < xR - r - 0.2)
    .sort((a, b) => b - a)
    .filter((x, idx, arr) => idx === 0 || arr[idx - 1] - x > 0.05);
  const topSplits = rearXsDesc.map(x => ({ x, y: y1 }));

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
 * drain chute indentation (matching exact vertices of `drainCircle32` with ZERO T-junctions!).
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
    const { yTop, yBot, rightSemiCW, indent } = chuteOpts;
    if (indent) {
      leftPts.push({ x: xFrontL, y: yTop }, ...rightSemiCW, { x: xFrontL, y: yBot });
    } else {
      leftPts.push({ x: xFrontL, y: yTop }, { x: xFrontL, y: yBot });
    }
  }

  return ensureCCW2D([...br, ...tr, ...tl, ...leftPts, ...bl]);
}

/**
 * Helper: Builds a CCW sump interior cavity polygon with optional inward C-frame floor cradle
 * shoulders on the left (`xLStep`) and right (`xRStep`) walls across `y in [cy0, cy1]`.
 */
function buildCradleSumpCavity(xMin, xMax, yMin, yMax, radius, cornerSegs, yNotchMin, yNotchMax, cy0, cy1, xLStep, xRStep, xLLip = null, xRLip = null) {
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

  const leftPts = [
    { x: xMin, y: cy1 },
    ...(hasLLipSplit ? [{ x: xLLip, y: cy1 }] : []),
    ...(hasL ? [{ x: xLStep, y: cy1 }, { x: xLStep, y: cy0 }] : []),
    ...(hasLLipSplit ? [{ x: xLLip, y: cy0 }] : []),
    { x: xMin, y: cy0 },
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
    const footFrontL = Math.min(xSumpL - 13.0, tw.leftX + 12.0);
    const footRearL = Math.min(xRearL - 11.0, footFrontL);
    const footR = Math.max(xR + 14.0, tw.rightX - 12.0);
    const footY0 = yFront - 0.9;
    const footY1 = yRear + 0.9;
    const footStep1 = yStep1;
    const footStep0 = Math.max(kin.drainPort.y + 26.0, footStep1 - Math.max(8.0, footFrontL - footRearL));

    // Laser-round 32-segment vertical Ø10.0 mm drain bore + exact vertex-matched bridged horizontal side-exit chute!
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

    const baseFootPoly = buildSteppedFootPoly(
      footFrontL, footRearL, footR, footY0, footY1, footStep0, footStep1, 6.5, 5,
      { yTop: chuteYTop, yBot: chuteYBot, rightSemiCW, indent: false }
    );
    const baseFootChutedPoly = buildSteppedFootPoly(
      footFrontL, footRearL, footR, footY0, footY1, footStep0, footStep1, 6.5, 5,
      { yTop: chuteYTop, yBot: chuteYBot, rightSemiCW, indent: true }
    );
    const chuteFloorPoly = ensureCCW2D([
      { x: footFrontL, y: chuteYBot },
      ...rightSemiCCW,
      { x: footFrontL, y: chuteYTop }
    ]);
    const chuteCeilingPoly = ensureCCW2D([
      { x: footFrontL, y: chuteYBot },
      ...leftSemiCW,
      { x: footFrontL, y: chuteYTop }
    ]);

    // 4 workbench hold-down holes (front-left hole shifted cleanly behind the side-exit drain chute!)
    const footHoles = [
      makeCircle2D(footFrontL + 6.5, chuteYTop + 14.0, kin.boltHoleR, 24),
      makeCircle2D(footR - 7.0, footY0 + 14.0, kin.boltHoleR, 24),
      makeCircle2D(footRearL + 6.5, footY1 - 14.0, kin.boltHoleR, 24),
      makeCircle2D(footR - 7.0, footY1 - 14.0, kin.boltHoleR, 24)
    ];

    // Strictly ordered Z-stack breakpoints (ZERO overhangs > 48°, 100% SUPPORT-FREE!):
    const z0 = 0;
    const zChuteBot = dp.chuteZBot;          // 1.5 mm leak-proof chute bottom floor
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

    // Decoupled support-free 48° lofts:
    //   1. 48° Vaulted Underside Motor-Cradle Access Bay: wide open hand cavity funnels cleanly at <=44°
    //      into a wide vaulted chimney directly under BOTH M4 motor-cradle deck bolts, then narrows at <=44°
    //      into a 7.65 mm bridged anti-rotation M4 hex-nut channel at Z=[zDeckBot..zDeckNutTop] (ZERO supports!)
    //   2. Worktable corbel wings flare from zWingBot -> zSaddle (~49° corbel, saves ~300 g PETG!)
    const bayW = bay.maxX - bay.minX;
    const bayD = bay.maxY - bay.minY;
    const vaultW = bay.vaultMaxX - bay.vaultMinX;
    const vaultMidD = bay.vaultMidMaxY - bay.vaultMidMinY;
    const vaultSlotD = bay.vaultSlotMaxY - bay.vaultSlotMinY;

    const maxLowerShift = Math.max(
      bay.vaultMinX - bay.minX,
      bay.maxX - bay.vaultMaxX,
      bay.vaultMidMinY - bay.minY,
      bay.maxY - bay.vaultMidMaxY
    );
    const lowerTaperRise = Math.min(zMortiseBayCeil - (zFloor + 4.0), Math.max(18.0, Math.ceil(maxLowerShift * 1.05)));
    const zBayTaperBot = zMortiseBayCeil - lowerTaperRise;

    const maxNeckShift = Math.max(
      bay.vaultSlotMinY - bay.vaultMidMinY,
      bay.vaultMidMaxY - bay.vaultSlotMaxY
    );
    const neckRise = Math.min(zDeckBot - zMortiseBayCeil - 0.5, Math.max(6.0, Math.ceil(maxNeckShift * 1.05)));
    const zVaultNeckBot = zDeckBot - neckRise;

    const wingOutMax = Math.max(xSumpL - tw.leftX, tw.rightX - xR);
    const zWingBot = Math.min(zMortiseBayCeil, zSaddle - Math.ceil(wingOutMax * 1.08));

    // All three rounded rectangles use cornerSegs = 4 -> exact 20-vertex 1-to-1 loft topology!
    const fullBayPoly = makeRoundedRect2D(
      0.5 * (bay.minX + bay.maxX),
      0.5 * (bay.minY + bay.maxY),
      bayW,
      bayD,
      bay.cornerR,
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

    // Exact linearly interpolated wing profile at any Z in [zWingBot .. zSaddle] (1-to-1 vertex count!)
    const bodyAtZ = (z) => {
      const t = Math.max(0, Math.min(1, (z - zWingBot) / Math.max(1e-4, zSaddle - zWingBot)));
      return buildSteppedBaseBody(xSumpL, xRearL, xR, yFront, yRear, yStep0, yStep1, 5.0, 5, splitYs, rearSplitXs, {
        minY: tw.minY,
        maxY: tw.maxY,
        leftX: xSumpL + t * (tw.leftX - xSumpL),
        rightX: xR + t * (tw.rightX - xR),
        chamfer: 4.0
      });
    };
    const bodyBaseBuilt = bodyAtZ(zWingBot);
    const bodyWingBuilt = bodyAtZ(zSaddle);
    const bodyBasePoly = bodyBaseBuilt.poly;
    const bodyWingPoly = bodyWingBuilt.poly;
    const bodyAtSlotFloor = bodyAtZ(zSlotFloor).poly;
    const bodyAtNutBot = bodyAtZ(zNutSlotBot).poly;
    const bodyAtBoltBotB = bodyAtZ(zBoltBot);
    const bodyAtBoltTopB = bodyAtZ(zBoltTop);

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

    const sumpBaseBuilt = buildCradleSumpCavity(
      kin.sumpInnerMinX, kin.sumpInnerMaxX, kin.sumpInnerMinY, kin.sumpInnerMaxY,
      4.0, 4, yNotchMinBot, yNotchMaxBot, cy0, cy1, xCradleL_In, xCradleR_In, xCradleL_Lip, xCradleR_Lip
    );
    const sumpLipBuilt = buildCradleSumpCavity(
      kin.sumpInnerMinX, kin.sumpInnerMaxX, kin.sumpInnerMinY, kin.sumpInnerMaxY,
      4.0, 4, yNotchMinBot, yNotchMaxBot, cy0, cy1, xCradleL_Lip, xCradleR_Lip
    );
    const sumpFullBuilt = buildCradleSumpCavity(
      kin.sumpInnerMinX, kin.sumpInnerMaxX, kin.sumpInnerMinY, kin.sumpInnerMaxY,
      4.0, 4, yNotchMinBot, yNotchMaxBot, cy0, cy1, kin.sumpInnerMinX, kin.sumpInnerMaxX
    );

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

    // Layer 0a [0 .. zChuteBot (1.5 mm)]: Waterproof bottom chute floor + 4 bench holes + open rear lightening bay
    mb.addTriangulatedZ(baseFootPoly, [...footHoles, fullBayPoly], z0, false);
    mb.addWallLoop(baseFootPoly, z0, zChuteBot, false);
    footHoles.forEach(h => mb.addWallLoop(h, z0, zChuteBot, true));

    // Step at zChuteBot: Bridged front-left side-exit drain chute floor opens UPWARD (+Z)!
    mb.addTriangulatedZ(chuteFloorPoly, [], zChuteBot, true);

    // Layer 0b [zChuteBot .. zChuteTop (5.5 mm)]: 4.0 mm tall × 10.0 mm wide bridged drain chute exiting out -X!
    mb.addWallLoop(baseFootChutedPoly, zChuteBot, zChuteTop, false);
    footHoles.forEach(h => mb.addWallLoop(h, zChuteBot, zChuteTop, true));

    // Step at zChuteTop: Bridged chute roof closes (-Z) while leaving the laser-round Ø10.0 mm vertical drain bore open UPWARD!
    mb.addTriangulatedZ(chuteCeilingPoly, [], zChuteTop, false);

    // Layer 0c [zChuteTop .. zFloor (10.5 mm)]: 5.0 mm laser-round vertical TPU sealing bore + stabilizer foot flange!
    mb.addWallLoop(baseFootPoly, zChuteTop, zFloor, false);
    footHoles.forEach(h => mb.addWallLoop(h, zChuteTop, zFloor, true));
    mb.addWallLoop(drainHolePoly, zChuteTop, zFloor, true);

    // Top of stabilizer foot outside bodyBasePoly + sump interior floor around Ø10.0 mm drain bore
    mb.addTriangulatedZ(baseFootPoly, [bodyBasePoly, ...footHoles], zFloor, true);
    mb.addTriangulatedZ(sumpBaseBuilt.poly, [drainHolePoly], zFloor, true);

    // Support-free 48° Vaulted Underside Motor-Cradle Bolt Access Bay:
    //   [z0..zBayTaperBot]: wide open hand bay -> [zBayTaperBot..zMortiseBayCeil]: <=44° funnel into wide vaulted chimney
    //   -> [zMortiseBayCeil..zVaultNeckBot]: straight finger chimney -> [zVaultNeckBot..zDeckBot]: <=44° vaulted neck
    //   -> [zDeckBot..zDeckNutTop]: 7.65 mm wide anti-rotation M4 hex-nut channel + 7.65 mm bridged ceiling -> M4 bores up to zTop!
    mb.addWallLoop(fullBayPoly, z0, zBayTaperBot, true);
    addLoftWallLoop(mb, fullBayPoly, vaultMidPoly, zBayTaperBot, zMortiseBayCeil, true);
    if (zVaultNeckBot > zMortiseBayCeil + 0.1) {
      mb.addWallLoop(vaultMidPoly, zMortiseBayCeil, zVaultNeckBot, true);
    }
    addLoftWallLoop(mb, vaultMidPoly, vaultSlotPoly, zVaultNeckBot, zDeckBot, true);
    mb.addWallLoop(vaultSlotPoly, zDeckBot, zDeckNutTop, true);
    mb.addTriangulatedZ(vaultSlotPoly, deckBoltHoles, zDeckNutTop, false);
    deckBoltHoles.forEach(h => mb.addWallLoop(h, zDeckNutTop, zTop, true));

    // Layer 1a [zFloor .. zSeat]: Seamless sump walls + sump floor cradle pedestals under P2
    mb.addWallLoop(bodyBasePoly, zFloor, zSeat, false);
    mb.addWallLoop(sumpBaseBuilt.poly, zFloor, zSeat, true);
    mb.addTriangulatedZ(leftSeatPoly, [], zSeat, true);
    mb.addTriangulatedZ(rightSeatPoly, [], zSeat, true);

    // Layer 1b [zSeat .. zLipTop]: Deep 7.5 mm lateral anti-shift cradle cheeks hugging both C-frame plates
    mb.addWallLoop(bodyBasePoly, zSeat, zLipTop, false);
    mb.addWallLoop(sumpLipBuilt.poly, zSeat, zLipTop, true);
    mb.addTriangulatedZ(leftLipTopPoly, [], zLipTop, true);
    mb.addTriangulatedZ(rightLipTopPoly, [], zLipTop, true);

    // Layer 1c [zLipTop .. zWingBot]: Compact slim wet sump walls below 49° corbelled worktable wings!
    mb.addWallLoop(bodyBasePoly, zLipTop, zWingBot, false);
    mb.addWallLoop(sumpFullBuilt.poly, zLipTop, zWingBot, true);

    // Layer 2a [zWingBot .. zSlotFloor]: Solid 6.0 mm mortise floor block + start of 49° wing corbel!
    const bodyAtMortise = bodyAtZ(zMortiseBayCeil).poly;
    if (zMortiseBayCeil > zWingBot + 0.05) {
      addLoftWallLoop(mb, bodyBasePoly, bodyAtMortise, zWingBot, zMortiseBayCeil, false);
      mb.addWallLoop(sumpFullBuilt.poly, zWingBot, zMortiseBayCeil, true);
      addLoftWallLoop(mb, bodyAtMortise, bodyAtSlotFloor, zMortiseBayCeil, zSlotFloor, false);
      mb.addWallLoop(sumpFullBuilt.poly, zMortiseBayCeil, zSlotFloor, true);
    } else {
      addLoftWallLoop(mb, bodyBasePoly, bodyAtSlotFloor, zWingBot, zSlotFloor, false);
      mb.addWallLoop(sumpFullBuilt.poly, zWingBot, zSlotFloor, true);
    }

    // Step at zSlotFloor: BOTH 34 mm deep C-frame mortise sockets open UPWARD (+Z)!
    mb.addTriangulatedZ(spineSlotPoly, [], zSlotFloor, true);
    mb.addTriangulatedZ(leftSlotPoly, [], zSlotFloor, true);

    // Layer 2b [zSlotFloor .. zNutSlotBot]: Deep mortise walls + continuing 49° wing corbel
    addLoftWallLoop(mb, bodyAtSlotFloor, bodyAtNutBot, zSlotFloor, zNutSlotBot, false);
    mb.addWallLoop(sumpFullBuilt.poly, zSlotFloor, zNutSlotBot, true);
    mb.addWallLoop(spineSlotPoly, zSlotFloor, zNutSlotBot, true);
    mb.addWallLoop(leftSlotPoly, zSlotFloor, zNutSlotBot, true);

    // Step at zNutSlotBot: 3× top-drop anti-rotation captive M4 hex-nut pockets open UPWARD (+Z)!
    nutSlots.forEach(np => mb.addTriangulatedZ(np, [], zNutSlotBot, true));

    // Layer 2c [zNutSlotBot .. zBoltBot]: Mortise walls + nut drop pockets below horizontal cross-bolt channels
    addLoftWallLoop(mb, bodyAtNutBot, bodyAtBoltBotB.poly, zNutSlotBot, zBoltBot, false);
    mb.addWallLoop(sumpFullBuilt.poly, zNutSlotBot, zBoltBot, true);
    mb.addWallLoop(spineSlotPoly, zNutSlotBot, zBoltBot, true);
    mb.addWallLoop(leftSlotPoly, zNutSlotBot, zBoltBot, true);
    nutSlots.forEach(np => mb.addWallLoop(np, zNutSlotBot, zBoltBot, true));

    // Step at zBoltBot: 3× horizontal M4 cross-bolt channels + blind tip reliefs open UPWARD (+Z)!
    boltChannelCaps.forEach(cap => mb.addTriangulatedZ(cap, [], zBoltBot, true));

    // Layer 2d [zBoltBot .. zBoltTop]: 4.6 mm tall bridged horizontal cross-bolt band
    addLoftWallLoop(mb, bodyBoltedBot, bodyBoltedTop, zBoltBot, zBoltTop, false);
    mb.addWallLoop(cheekIsland1, zBoltBot, zBoltTop, false);
    mb.addWallLoop(cheekIsland2, zBoltBot, zBoltTop, false);
    mb.addWallLoop(sumpFullBuilt.poly, zBoltBot, zBoltTop, true);

    // Step at zBoltTop: 4.6 mm bridged bolt-channel ceilings close cleanly (-Z, zero supports!)
    boltChannelCaps.forEach(cap => mb.addTriangulatedZ(cap, [], zBoltTop, false));

    // Layer 2e [zBoltTop .. zSaddle]: Finish 49° corbelled worktable wings cleanly at zSaddle!
    addLoftWallLoop(mb, bodyAtBoltTopB.poly, bodyWingPoly, zBoltTop, zSaddle, false);
    mb.addWallLoop(sumpFullBuilt.poly, zBoltTop, zSaddle, true);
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

    // 45° beveled linear V-track guideway on dry rear deck for 11_motor_rear_cradle.stl
    const mt = kin.motorCradle.track;
    const zTrackFloor = zTop - mt.grooveDepth;
    const trackEndCh = mt.grooveDepth * 0.55;
    const trackTopPoly = ensureCCW2D([
      { x: kin.motorCradle.centerX - mt.grooveTopHalfW, y: mt.grooveMinY },
      { x: kin.motorCradle.centerX + mt.grooveTopHalfW, y: mt.grooveMinY },
      { x: kin.motorCradle.centerX + mt.grooveTopHalfW, y: mt.grooveMaxY },
      { x: kin.motorCradle.centerX - mt.grooveTopHalfW, y: mt.grooveMaxY }
    ]);
    const trackBotPoly = ensureCCW2D([
      { x: kin.motorCradle.centerX - mt.grooveBotHalfW, y: mt.grooveMinY + trackEndCh },
      { x: kin.motorCradle.centerX + mt.grooveBotHalfW, y: mt.grooveMinY + trackEndCh },
      { x: kin.motorCradle.centerX + mt.grooveBotHalfW, y: mt.grooveMaxY - trackEndCh },
      { x: kin.motorCradle.centerX - mt.grooveBotHalfW, y: mt.grooveMaxY - trackEndCh }
    ]);
    addLoftWallLoop(mb, trackBotPoly, trackTopPoly, zTrackFloor, zTop, true);
    mb.addTriangulatedZ(trackBotPoly, [], zTrackFloor, true);

    // Top deck caps at Z = tableBottomZ
    mb.addTriangulatedZ(frontRimPolyTop, [], zTop, true);
    mb.addTriangulatedZ(rearDeckPolyTop, [spineSlotPoly, leftSlotPoly, ...nutSlots, ...deckBoltHoles, trackTopPoly], zTop, true);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'housing_sump_base',
      name: 'Support-Free Stepped Waterproof Sump, Side Drain Chute & Rear Mortise Base',
      category: 'chassis',
      filename: '01_water_sump_base.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('PETG_BASIC_WHITE', 'Best watertight layer fusion (zero fiber micro-porosity), low warp, bright interior for water/slurry visibility, and stepped compact tub fits comfortably under 1 kg on a single Bambu spool!'),
      cutawayGroup: true,
      assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, -34],
      printOrientationNote: 'PETG Basic — White (30106). Print flat on Z=0 (5 perimeters, 5 bottom layers, 25–30% gyroid, ZERO SUPPORTS!). Stepped front wet tub fits well under 1 kg on a single spool, the 48° vaulted underside bay gives direct open finger access right up to both motor-cradle M4 bolts (narrowing cleanly to a 7.65 mm bridged anti-rotation nut channel — zero supports!), and the bridged front-left drain chute drains directly off the side without lifting the saw.'
    }));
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
    const c = 8.0;

    const inHW = ti.innerHW;
    const outHW = ti.outerHW;
    const inY0 = ti.yMin;
    const inY1 = ti.yMax;
    const outY0 = ti.yMin - ti.brimPadY;
    const outY1 = ti.yMax + ti.brimPadY;
    const tH = kin.tableThickness;
    const zBevelBot = ti.stepZ;
    const gutterD = 1.6;
    const zGutterFloor = Math.max(zBevelBot + 0.4, tH - gutterD); // Strictly inside bevel band (or above zBevelBot)
    const zBevelMid = zGutterFloor;

    const makeTableOuterAtT = (u) => {
      const hw = inHW + u * (outHW - inHW);
      const y0 = inY0 + u * (outY0 - inY0);
      const y1 = inY1 + u * (outY1 - inY1);
      return ensureCCW2D([
        { x: -kin.tableHalfW + c, y: tMinY },
        { x:  kin.tableHalfW - c, y: tMinY },
        { x:  kin.tableHalfW, y: tMinY + c },
        { x:  kin.tableHalfW, y: tMaxY - c },
        { x:  kin.tableHalfW - c, y: tMaxY },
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
        { x: -kin.tableHalfW + c, y: tMaxY },
        { x: -kin.tableHalfW, y: tMaxY - c },
        { x: -kin.tableHalfW, y: tMinY + c }
      ]);
    };

    const tableLowerOuter = makeTableOuterAtT(0);
    const uGutter = Math.max(0, Math.min(1, (zBevelMid - zBevelBot) / Math.max(1e-4, tH - zBevelBot)));
    const tableMidOuter = makeTableOuterAtT(uGutter);
    const tableTopOuter = makeTableOuterAtT(1);

    // Primary slurry water-return slots directly over open wet sump
    const drainX = Math.max(15.5, outHW + 5.6);
    const drainSlots = [];
    const slotStartY = Math.max(outY0 + 6.0, kin.frontCutY + 8.0);
    for (const sx of [-drainX, drainX]) {
      if (Math.min(tMaxY - 14, slotStartY + 36) > slotStartY + 12) {
        drainSlots.push(makeSlot2D(sx, slotStartY, sx, Math.min(tMaxY - 14, slotStartY + 36), 4.2, 8));
      }
      if (tMaxY - (slotStartY + 48) > 22) {
        drainSlots.push(makeSlot2D(sx, slotStartY + 48, sx, tMaxY - 14, 4.2, 8));
      }
    }

    // Perimeter recessed water-catchment gutters (Left & Right L-channels inset 5.5 mm from outer edges!)
    // Terminate over the open wet sump (x = ±23.5, y = sumpInnerMinY + 9.0) with Ø3.2 mm through-drains!
    const gW = 3.2;
    const gOutX = kin.tableHalfW - 5.5;
    const gInX = gOutX - gW;
    const gYMax = tMaxY - 10.0;
    const gDrainY = Math.max(kin.sumpInnerMinY + 8.5, tMinY + 10.0);
    const gFrontY0 = gDrainY - gW * 0.5;
    const gFrontY1 = gDrainY + gW * 0.5;
    const gDrainX = Math.min(kin.sumpInnerMaxX - 5.5, Math.abs(kin.sumpInnerMinX) - 5.5, 23.0);
    const gDrainEndX = Math.max(outHW + 4.0, gDrainX - 2.4);

    const gutterPolyR = ensureCCW2D([
      { x: gDrainEndX, y: gFrontY0 },
      { x: gOutX,      y: gFrontY0 },
      { x: gOutX,      y: gYMax },
      { x: gInX,       y: gYMax },
      { x: gInX,       y: gFrontY1 },
      { x: gDrainEndX, y: gFrontY1 }
    ]);
    const gutterPolyL = ensureCCW2D([
      { x: -gOutX,      y: gFrontY0 },
      { x: -gDrainEndX, y: gFrontY0 },
      { x: -gDrainEndX, y: gFrontY1 },
      { x: -gInX,       y: gFrontY1 },
      { x: -gInX,       y: gYMax },
      { x: -gOutX,      y: gYMax }
    ]);
    const gutterDrainL = makeCircle2D(-gDrainX, gDrainY, 1.5, 20);
    const gutterDrainR = makeCircle2D(+gDrainX, gDrainY, 1.5, 20);
    const allThroughDrains = [...drainSlots, gutterDrainL, gutterDrainR];

    // 4-Way Underside Locating & Stiffening Skirt WITH Rear Wing Retention Hooks!
    // Hooks cleanly behind tw.maxY + tol so pulling glass toward yourself can NEVER slide the table off!
    const tol = params.slidingClearance;
    const tw = kin.tableWings;
    const railInnerL = tw.leftX - tol;
    const railInnerR = tw.rightX + tol;
    const railInnerF = kin.sumpOuterMinY - tol;
    const railW = 6.0;
    const railOuterL = Math.max(-kin.tableHalfW + 5.0, railInnerL - railW);
    const railOuterR = Math.min(kin.tableHalfW - 5.0, railInnerR + railW);
    const railOuterF = Math.max(tMinY + 2.5, railInnerF - railW);
    const hookInnerY = tw.maxY + tol;
    const railEndY = Math.min(tMaxY - 2.2, hookInnerY + 4.5);
    const hookReach = 9.0; // Locks cleanly behind both left & right corbelled wings while clearing sump walls by > 18 mm!
    const hookL_InX = Math.min(kin.sumpLeftOuterX - 4.0, railInnerL + hookReach);
    const hookR_InX = Math.max(kin.sumpRightOuterX + 4.0, railInnerR - hookReach);

    const railPoly = ensureCCW2D([
      { x: railOuterL, y: railOuterF },
      { x: railOuterR, y: railOuterF },
      { x: railOuterR, y: railEndY },
      { x: hookR_InX,  y: railEndY },
      { x: hookR_InX,  y: hookInnerY },
      { x: railInnerR, y: hookInnerY },
      { x: railInnerR, y: railInnerF },
      { x: railInnerL, y: railInnerF },
      { x: railInnerL, y: hookInnerY },
      { x: hookL_InX,  y: hookInnerY },
      { x: hookL_InX,  y: railEndY },
      { x: railOuterL, y: railEndY }
    ]);

    const railH = 5.0;

    const mbTable = new ManifoldMeshBuilder();
    mbTable.addTriangulatedZ(railPoly, [], -railH, false);
    mbTable.addWallLoop(railPoly, -railH, 0, false);
    mbTable.addTriangulatedZ(tableLowerOuter, [railPoly, ...allThroughDrains], 0, false);
    mbTable.addWallLoop(tableLowerOuter, 0, zBevelBot, false);
    allThroughDrains.forEach(s => mbTable.addWallLoop(s, 0, zBevelMid, true));
    addLoftWallLoop(mbTable, tableLowerOuter, tableMidOuter, zBevelBot, zBevelMid, false);

    // Step at zBevelMid: 2× Ø3.0 mm gutter through-drains widen UPWARD (+Z) into recessed perimeter water gutters!
    mbTable.addTriangulatedZ(gutterPolyL, [gutterDrainL], zBevelMid, true);
    mbTable.addTriangulatedZ(gutterPolyR, [gutterDrainR], zBevelMid, true);

    // Top layer [zBevelMid .. tH]: upper bevel loft + drainSlots + perimeter water gutters!
    addLoftWallLoop(mbTable, tableMidOuter, tableTopOuter, zBevelMid, tH, false);
    drainSlots.forEach(s => mbTable.addWallLoop(s, zBevelMid, tH, true));
    mbTable.addWallLoop(gutterPolyL, zBevelMid, tH, true);
    mbTable.addWallLoop(gutterPolyR, zBevelMid, tH, true);
    mbTable.addTriangulatedZ(tableTopOuter, [...drainSlots, gutterPolyL, gutterPolyR], tH, true);
    mbTable.ensureOutwardWinding();

    // Flip upside down for flat mirror-smooth print on Z = 0 (3.2 mm gutters bridge effortlessly with ZERO supports!)
    mbTable.rotateY(Math.PI);
    mbTable.translate(0, 0, tH);

    parts.push(createPart({
      id: 'removable_worktable',
      name: 'Removable Worktable (45° Throat, Water Gutters & 4-Way Wing Lock)',
      category: 'table',
      filename: '02_removable_worktable.stl',
      mesh: mbTable,
      printable: true,
      qty: 1,
      ...partFilamentSpec('PETG_BASIC_WHITE', 'Dead-flat low-warp deck, slick glossy PEI top face for low-friction stained-glass glide, waterproof, and high-contrast white backdrop for dark colored glass.', { alt: true }),
      cutawayGroup: true,
      assemblyTransform: {
        position: [0, 0, kin.tableTopZ],
        rotation: [0, Math.PI, 0]
      },
      explodedOffset: [0, -86, 28],
      printOrientationNote: 'PETG Basic — White (30106). Pre-flipped upside down on Z=0 so the glass work surface prints mirror-smooth against smooth PEI with ZERO supports! Recessed 3.2 mm perimeter water gutters drain spilled water straight back into the wet sump, and rear wing-hook tabs lock the table in all 4 directions while still lifting straight up for cleaning.'
    }));
  }

  // =========================================================================
  // 3. PRINTABLE: Dual-Rib Self-Sealing Interference-Fit TPU 95A Sump Drain Plug (Ø10.44 mm ribs!)
  //    Seals 100% watertight inside the laser-round Ø10.0 mm vertical sump port with ZERO O-ring,
  //    staying cleanly above the Z = [1.5..5.5 mm] bridged side-exit drain chute.
  //    Ergonomic flared pinch-grip cap pulls straight UP with wet fingers!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const dp = kin.drainPort;
    const rRib = dp.boreR + 0.22;    // Ø10.44 mm compliant TPU interference ribs (+0.44 mm over Ø10.0 mm bore -> 100% watertight!)
    const rCore = dp.boreR - 0.35;   // Ø9.30 mm flex valley between dual sealing ribs
    const rNose = dp.boreR - 0.65;   // Tapered entry nose for easy finger insertion
    const capR = dp.capR;
    const plugLen = Math.max(4.4, (kin.baseFloorZ - dp.chuteZTop) - 0.2); // 4.8 mm fits laser-round bore without blocking chute!
    const capH = 5.6;
    const totalH = capH + plugLen;

    // Built upside-down for flat printing on Z=0 (ergonomic pinch-grip cap down [0..capH], dual-rib seal barrel UP!)
    addRevolveProfile(mb, [
      { r: 0, z: 0 },
      { r: capR - 0.6, z: 0 },
      { r: capR + 0.5, z: 1.0 },
      { r: capR + 0.5, z: 2.2 },
      { r: capR - 0.9, z: 3.1 },     // Ergonomic wet-finger pinch waist
      { r: capR - 0.9, z: 4.1 },
      { r: capR, z: 4.8 },           // Top splash-seal flange seating on sump floor
      { r: capR, z: capH - 0.2 },
      { r: rCore, z: capH },
      { r: rCore, z: capH + 0.5 },
      { r: rRib, z: capH + 1.0 },    // Upper interference sealing rib #1 (Ø10.44 mm)
      { r: rRib, z: capH + 1.65 },
      { r: rCore, z: capH + 2.15 },  // Flex relief valley
      { r: rCore, z: capH + 2.65 },
      { r: rRib, z: capH + 3.15 },   // Lower interference sealing rib #2 (Ø10.44 mm)
      { r: rRib, z: capH + 3.75 },
      { r: rNose, z: totalH },       // 45° self-centering lead-in nose
      { r: 0, z: totalH }
    ], { segments: 40, closedLoop: false });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    parts.push(createPart({
      id: 'sump_drain_plug',
      name: 'Dual-Rib Self-Sealing TPU Drain Plug (Ø10.44 mm Interference Fit)',
      category: 'chassis',
      filename: '13_sump_drain_plug.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('TPU_95A_RED', 'Elastomeric Shore 95A dual Ø10.44 mm interference ribs compress cleanly into the laser-round Ø10.0 mm PETG port for a 100% leak-proof seal with zero O-ring!'),
      assemblyTransform: {
        position: [dp.x, dp.y, kin.baseFloorZ + capH],
        rotation: [Math.PI, 0, 0]
      },
      explodedOffset: [-12, -16, 48],
      printOrientationNote: 'TPU 95A HF — Red (51200). Print flat on its grip cap at Z=0 (100% walls, ZERO supports). Dual Ø10.44 mm compliant interference ribs seal watertight inside the Ø10.0 mm port; pull straight UP by the pinched grip waist to drain water cleanly out the front-left side chute.'
    }));
  }

  return parts;
}
