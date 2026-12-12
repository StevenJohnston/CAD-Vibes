/**
 * Housing Base: 100% Seamless Monolithic Waterproof Water Sump (zero side wall holes!),
 * Deep 7.5 mm Integral Sump-Floor C-Frame Cradle Rails, 48-deg Corbelled Worktable Outrigger Wings,
 * Stepped Bottom-Open Hollow Dry Rear Access Bay + Monolithic 32 mm Deep C-Frame Mortise Socket Block
 * (with 3x top-drop captive M4 hex-nut pockets & 3x bridged horizontal cross-bolt channels — zero loose clamp brackets!),
 * 1-Piece Removable Slotted Worktable (with 45-deg top-drop-in throat seat & perimeter stiffening skirt),
 * and Top-Seated Flush Sump Drain Plug (Z >= 0.5 mm, zero workbench interference!).
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeCircle2D,
  makeRoundedRect2D,
  makeHex2D,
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
 * Helper: Builds a CCW rounded rectangle [x0, x1] x [y0, y1] with exact split vertices
 * along the left (x0) and right (x1) walls at each y in `splitYs` (sorted asc).
 * Optional `wingOpts` pushes the wing-zone vertices `(wY0+ch .. wY1-ch)` outward to `(wingXL, wingXR)`
 * while preserving an exact 1-to-1 vertex count for support-free 48-deg corbel lofts!
 */
function buildSplitRoundedRect(x0, x1, y0, y1, radius, cornerSegs, splitYs = [], wingOpts = null) {
  const r = Math.max(0, Math.min(radius, (x1 - x0) * 0.5 - 0.1, (y1 - y0) * 0.5 - 0.1));
  const segs = Math.max(2, Math.round(cornerSegs));
  const arc = (cx, cy, a0, a1) => {
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const a = a0 + (i / segs) * (a1 - a0);
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    return pts;
  };

  const br = arc(x1 - r, y0 + r, -Math.PI * 0.5, 0);               // bottom -> right
  const tr = arc(x1 - r, y1 - r, 0, Math.PI * 0.5);                // right -> top
  const tl = arc(x0 + r, y1 - r, Math.PI * 0.5, Math.PI);          // top -> left
  const bl = arc(x0 + r, y0 + r, Math.PI, Math.PI * 1.5);          // left -> bottom

  // Combine notch splits + optional wing splits
  const allYs = [...splitYs];
  let wY0 = 0, wY1 = 0, wCh = 3.5;
  if (wingOpts) {
    wY0 = wingOpts.minY;
    wY1 = wingOpts.maxY;
    wCh = wingOpts.chamfer || 3.5;
    allYs.push(wY0, wY0 + wCh, wY1 - wCh, wY1);
  }
  const ysAsc = allYs
    .filter(y => y > y0 + r + 0.05 && y < y1 - r - 0.05)
    .sort((a, b) => a - b)
    .filter((y, idx, arr) => idx === 0 || y - arr[idx - 1] > 0.05);

  const isWingInner = (y) => wingOpts && y > wY0 + 0.1 && y < wY1 - 0.1;

  const rightSplits = ysAsc.map(y => ({
    x: isWingInner(y) ? wingOpts.rightX : x1,
    y
  }));
  const leftSplits = ysAsc.slice().reverse().map(y => ({
    x: isWingInner(y) ? wingOpts.leftX : x0,
    y
  }));

  const poly = ensureCCW2D([
    ...br,
    ...rightSplits,
    ...tr,
    ...tl,
    ...leftSplits,
    ...bl
  ]);

  return { poly, br, tr, tl, bl, rightSplits, leftSplits };
}

/**
 * Helper: Builds a CCW sump interior cavity polygon with optional inward C-frame floor cradle
 * shoulders on the left (`xLIn`) and right (`xRIn`) walls across `y in [cy0, cy1]`.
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

  // Right wall ascending Y: yNotchMin, yNotchMax, then cradle bump [cy0..cy1] with exact collinear lip splits!
  const rightPts = [
    { x: xMax, y: yNotchMin },
    { x: xMax, y: yNotchMax },
    { x: xMax, y: cy0 },
    ...(hasRLipSplit ? [{ x: xRLip, y: cy0 }] : []),
    ...(hasR ? [{ x: xRStep, y: cy0 }, { x: xRStep, y: cy1 }] : []),
    ...(hasRLipSplit ? [{ x: xRLip, y: cy1 }] : []),
    { x: xMax, y: cy1 }
  ];

  // Left wall descending Y: cradle bump [cy1..cy0] with exact collinear lip splits, then yNotchMax, yNotchMin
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
  // 1. PRINTABLE: Seamless Zero-Hole Monolithic Water Sump, Deep Sump Floor Cradle Rails,
  //    48-deg Corbelled Worktable Wings & Integrated Slotted/Cross-Bolted Rear Mortise Chassis
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();

    const xL = kin.sumpLeftOuterX;
    const xR = kin.sumpRightOuterX;
    const yFront = kin.sumpOuterMinY;
    const yRear = kin.rearChassisOuterY;
    const tol = params.slidingClearance;
    const cm = kin.cframeMortise;
    const chHW = cm.chHW;
    const nutHY = cm.nutSlotW * 0.5;
    const [cb0, cb1, cb2] = cm.crossBolts;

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

    // Corbelled worktable wing geometry (strictly behind pinch-bridge notch, under worktable!)
    const tw = kin.tableWings;
    const wingFlatOpts = { minY: tw.minY, maxY: tw.maxY, leftX: xL, rightX: xR, chamfer: 4.0 };
    const wingOutOpts = { minY: tw.minY, maxY: tw.maxY, leftX: tw.leftX, rightX: tw.rightX, chamfer: 4.0 };

    // Wide symmetric workbench stabilizer foot flange (Z = 0 .. baseFloorZ, strictly enclosing bodyBasePoly on all 4 sides!)
    const footX0 = Math.min(xL - 16.0, tw.leftX + 2.0);
    const footX1 = Math.max(xR + 18.0, tw.rightX - 4.0);
    const footY0 = yFront - 1.0;
    const footY1 = yRear + 1.0;
    const baseFootPoly = makeRoundedRect2D(
      0.5 * (footX0 + footX1),
      0.5 * (footY0 + footY1),
      footX1 - footX0,
      footY1 - footY0,
      7.0,
      6
    );

    const footHoles = [
      makeCircle2D(footX0 + 8.5, footY0 + 14.0, kin.boltHoleR, 24),
      makeCircle2D(footX1 - 8.5, footY0 + 14.0, kin.boltHoleR, 24),
      makeCircle2D(footX0 + 8.5, footY1 - 14.0, kin.boltHoleR, 24),
      makeCircle2D(footX1 - 8.5, footY1 - 14.0, kin.boltHoleR, 24)
    ];

    // Strictly ordered Z-stack breakpoints for stepped rear bay + 32 mm deep mortise sockets + bridged cross-bolts!
    const bay = kin.rearAccessBay;
    const z0 = 0;
    const zFloor = kin.baseFloorZ;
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

    // 48-deg corbelled worktable wings complete their loft cleanly by zMortiseBayCeil so all upper
    // mortise & horizontal bolt-channel layers have a 100% constant vertical outer profile!
    const wingOutMax = Math.max(xL - tw.leftX, tw.rightX - xR);
    const corbelRise = Math.min(zMortiseBayCeil - zLipTop - 3.0, Math.max(14.0, Math.ceil(wingOutMax * 1.12)));
    const zWingBot = zMortiseBayCeil - corbelRise;

    // Closed outer body contours (exact same vertex count for clean 48-deg corbel loft!)
    const bodyBaseBuilt = buildSplitRoundedRect(xL, xR, yFront, yRear, 5.0, 5, splitYs, wingFlatOpts);
    const bodyWingBuilt = buildSplitRoundedRect(xL, xR, yFront, yRear, 5.0, 5, splitYs, wingOutOpts);
    const bodyBasePoly = bodyBaseBuilt.poly;
    const bodyWingPoly = bodyWingBuilt.poly;

    // Stepped bottom-open rear access bay cavities:
    //   - Lower bay [0 .. zMortiseBayCeil]: full-width enclosed hollow box (saves filament + open underside access!)
    //   - Upper motor bay [zMortiseBayCeil .. zDeckBot]: strictly inset rear-left chamber directly under 11_motor_rear_cradle!
    const fullBayPoly = makeRoundedRect2D(
      0.5 * (bay.minX + bay.maxX),
      0.5 * (bay.minY + bay.maxY),
      bay.maxX - bay.minX,
      bay.maxY - bay.minY,
      bay.cornerR,
      4
    );
    const motorBayPoly = makeRoundedRect2D(
      0.5 * (bay.motorMinX + bay.motorMaxX),
      0.5 * (bay.motorMinY + bay.motorMaxY),
      bay.motorMaxX - bay.motorMinX,
      bay.motorMaxY - bay.motorMinY,
      bay.motorCornerR,
      4
    );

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

    // Deep vertical C-frame mortise pockets + 3x top-drop captive M4 hex-nut pockets (exact split vertices!)
    const spineSlotPoly = makeSplitRect(sX0, sX1, sY0, sY1, allBoltYs, allBoltYs);
    const leftSlotPoly = makeSplitRect(lX0, lX1, lY0, lY1, b0Ys, b0Ys);
    const nut0Poly = makeSplitRect(n0X0, n0X1, cb0.y - nutHY, cb0.y + nutHY, b0Ys, b0Ys);
    const nut1Poly = makeSplitRect(n1X0, n1X1, cb1.y - nutHY, cb1.y + nutHY, b1Ys, b1Ys);
    const nut2Poly = makeSplitRect(n1X0, n1X1, cb2.y - nutHY, cb2.y + nutHY, b2Ys, b2Ys);
    const nutSlots = [nut0Poly, nut1Poly, nut2Poly];

    // Horizontal bolt-band [zBoltBot .. zBoltTop] geometry:
    //   - `bodyBoltedPoly`: main outer perimeter indented cleanly through all 3 bolt passages, both mortise slots,
    //     all 3 nut pockets, and 3x blind thread-tip clearance recesses!
    //   - `cheekIsland1` & `cheekIsland2`: solid right-cheek vertical pillars bridging between bolts #0-#1 and #1-#2!
    const rightBeforeB0 = bodyWingBuilt.rightSplits.filter(p => p.y <= cb0.y - chHW + 1e-4);
    const rightAfterB2 = bodyWingBuilt.rightSplits.filter(p => p.y >= cb2.y + chHW - 1e-4);
    const boltDetour = [
      // Enter right exterior wall at (xR, cb0.y - chHW) -> Spine Slot -> Center Web -> Left Bridge Slot -> Nut #0 -> Blind Tip #0!
      { x: sX1, y: cb0.y - chHW },
      { x: sX1, y: sY0 },
      { x: sX0, y: sY0 },
      { x: sX0, y: cb0.y - chHW },
      { x: lX1, y: cb0.y - chHW },
      { x: lX1, y: lY0 },
      { x: lX0, y: lY0 },
      { x: lX0, y: cb0.y - chHW },
      { x: n0X1, y: cb0.y - chHW },
      { x: n0X1, y: cb0.y - nutHY },
      { x: n0X0, y: cb0.y - nutHY },
      { x: n0X0, y: cb0.y - chHW },
      { x: n0TipX, y: cb0.y - chHW },
      { x: n0TipX, y: cb0.y + chHW },
      { x: n0X0, y: cb0.y + chHW },
      { x: n0X0, y: cb0.y + nutHY },
      { x: n0X1, y: cb0.y + nutHY },
      { x: n0X1, y: cb0.y + chHW },
      { x: lX0, y: cb0.y + chHW },
      { x: lX0, y: lY1 },
      { x: lX1, y: lY1 },
      { x: lX1, y: cb0.y + chHW },
      { x: sX0, y: cb0.y + chHW },
      // Mid Spine Bolt #1 -> Nut #1 -> Blind Tip #1
      { x: sX0, y: cb1.y - chHW },
      { x: n1X1, y: cb1.y - chHW },
      { x: n1X1, y: cb1.y - nutHY },
      { x: n1X0, y: cb1.y - nutHY },
      { x: n1X0, y: cb1.y - chHW },
      { x: n1TipX, y: cb1.y - chHW },
      { x: n1TipX, y: cb1.y + chHW },
      { x: n1X0, y: cb1.y + chHW },
      { x: n1X0, y: cb1.y + nutHY },
      { x: n1X1, y: cb1.y + nutHY },
      { x: n1X1, y: cb1.y + chHW },
      { x: sX0, y: cb1.y + chHW },
      // Rear Spine Bolt #2 -> Nut #2 -> Blind Tip #2 -> exit back to (xR, cb2.y + chHW)
      { x: sX0, y: cb2.y - chHW },
      { x: n1X1, y: cb2.y - chHW },
      { x: n1X1, y: cb2.y - nutHY },
      { x: n1X0, y: cb2.y - nutHY },
      { x: n1X0, y: cb2.y - chHW },
      { x: n1TipX, y: cb2.y - chHW },
      { x: n1TipX, y: cb2.y + chHW },
      { x: n1X0, y: cb2.y + chHW },
      { x: n1X0, y: cb2.y + nutHY },
      { x: n1X1, y: cb2.y + nutHY },
      { x: n1X1, y: cb2.y + chHW },
      { x: sX0, y: cb2.y + chHW },
      { x: sX0, y: sY1 },
      { x: sX1, y: sY1 },
      { x: sX1, y: cb2.y + chHW }
    ];
    const bodyBoltedPoly = ensureCCW2D([
      ...bodyWingBuilt.br,
      ...rightBeforeB0,
      ...boltDetour,
      ...rightAfterB2,
      ...bodyWingBuilt.tr,
      ...bodyWingBuilt.tl,
      ...bodyWingBuilt.leftSplits,
      ...bodyWingBuilt.bl
    ]);
    const cheekIsland1 = makeSplitRect(sX1, xR, cb0.y + chHW, cb1.y - chHW);
    const cheekIsland2 = makeSplitRect(sX1, xR, cb1.y + chHW, cb2.y - chHW);

    // Exact 10 horizontal bolt-channel floor (+Z at zBoltBot) & bridged ceiling (-Z at zBoltTop) quads!
    const boltChannelCaps = [
      makeSplitRect(sX1, xR, cb0.y - chHW, cb0.y + chHW),       // Right cheek #0
      makeSplitRect(sX1, xR, cb1.y - chHW, cb1.y + chHW),       // Right cheek #1
      makeSplitRect(sX1, xR, cb2.y - chHW, cb2.y + chHW),       // Right cheek #2
      makeSplitRect(lX1, sX0, cb0.y - chHW, cb0.y + chHW),      // Center web #0
      makeSplitRect(n0X1, lX0, cb0.y - chHW, cb0.y + chHW),     // Left cheek #0
      makeSplitRect(n0TipX, n0X0, cb0.y - chHW, cb0.y + chHW),  // Blind tip #0
      makeSplitRect(n1X1, sX0, cb1.y - chHW, cb1.y + chHW),     // Inner cheek #1
      makeSplitRect(n1TipX, n1X0, cb1.y - chHW, cb1.y + chHW),  // Blind tip #1
      makeSplitRect(n1X1, sX0, cb2.y - chHW, cb2.y + chHW),     // Inner cheek #2
      makeSplitRect(n1TipX, n1X0, cb2.y - chHW, cb2.y + chHW)   // Blind tip #2
    ];

    // 3-tier unbroken waterproof sump interior cavity:
    //   - Lower tier [zFloor .. zSeat]: integral floor cradle pedestals under BOTH C-frame plates at P2!
    //   - Lip tier [zSeat .. zLipTop]: deep 7.5 mm lateral anti-shift cheeks hugging outer faces of both plates!
    //   - Upper tier [zLipTop .. zTop]: full unobstructed wet sump!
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

    // Exact upward-facing horizontal cradle shelves & shoulder tops (zero T-junctions!)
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

    // Upper rim polygons above zSaddle (Z = zSaddle .. zTop) with matching angled saddle-notch loft:
    const makeFrontRimPoly = (yNMin) => ensureCCW2D([
      ...bodyWingBuilt.br,
      { x: xR, y: yNMin },
      { x: kin.sumpInnerMaxX, y: yNMin },
      ...sumpFullBuilt.br.slice().reverse(),
      ...sumpFullBuilt.bl.slice().reverse(),
      { x: kin.sumpInnerMinX, y: yNMin },
      { x: xL, y: yNMin },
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

    // Exact upward-facing saddle floors at Z = zSaddle (matching split vertices 1-to-1!)
    const leftSaddleFloor = ensureCCW2D([
      { x: xL, y: yNotchMinBot },
      { x: kin.sumpInnerMinX, y: yNotchMinBot },
      { x: kin.sumpInnerMinX, y: yNotchMaxBot },
      { x: xL, y: yNotchMaxBot }
    ]);
    const rightSaddleFloor = ensureCCW2D([
      { x: kin.sumpInnerMaxX, y: yNotchMinBot },
      { x: xR, y: yNotchMinBot },
      { x: xR, y: yNotchMaxBot },
      { x: kin.sumpInnerMaxX, y: yNotchMaxBot }
    ]);

    // Top-seated flush floor drain port in open front-left sump corner (strictly clear of Left Axle Bridge!)
    const drainHolePoly = makeCircle2D(kin.drainPort.x, kin.drainPort.y, kin.drainPort.boreR, 32);

    // 2x M4 through-bores + UNDERSIDE captive hex-nut pockets for 11_motor_rear_cradle.stl
    // (100% accessible from the open bottom of the stepped rear-left access bay!)
    const deckBoltHoles = kin.motorCradleBolts.map(b => makeCircle2D(b.x, b.y, kin.boltHoleR, 24));
    const deckNutHoles = kin.motorCradleBolts.map(b => makeHex2D(b.x, b.y, kin.boltHexAF));

    // ---- Z-STACK ASSEMBLY (100% Watertight, Zero T-Junctions!) ----

    // Layer 0 [0 .. zFloor]: Stabilizer foot flange + 4 bench holes + sump drain hole + bottom-open lower rear bay
    mb.addTriangulatedZ(baseFootPoly, [...footHoles, drainHolePoly, fullBayPoly], z0, false);
    mb.addWallLoop(baseFootPoly, z0, zFloor, false);
    footHoles.forEach(h => mb.addWallLoop(h, z0, zFloor, true));
    mb.addWallLoop(drainHolePoly, z0, zFloor, true);

    // Top of Layer 0 outside bodyBasePoly + sump interior floor
    mb.addTriangulatedZ(baseFootPoly, [bodyBasePoly, ...footHoles], zFloor, true);
    mb.addTriangulatedZ(sumpBaseBuilt.poly, [drainHolePoly], zFloor, true);

    // Continuous 4-wall lower hollow rear bay [z0 .. zMortiseBayCeil] -> steps to inset motor-cradle upper bay!
    mb.addWallLoop(fullBayPoly, z0, zMortiseBayCeil, true);
    mb.addTriangulatedZ(fullBayPoly, [motorBayPoly], zMortiseBayCeil, false);
    mb.addWallLoop(motorBayPoly, zMortiseBayCeil, zDeckBot, true);
    mb.addTriangulatedZ(motorBayPoly, deckNutHoles, zDeckBot, false);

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

    // Layer 1c [zLipTop .. zWingBot]: Straight full-width wet sump walls below corbelled wings
    mb.addWallLoop(bodyBasePoly, zLipTop, zWingBot, false);
    mb.addWallLoop(sumpFullBuilt.poly, zLipTop, zWingBot, true);

    // Layer 1d [zWingBot .. zMortiseBayCeil]: 48-deg support-free corbel loft expanding left/right worktable wings!
    addLoftWallLoop(mb, bodyBasePoly, bodyWingPoly, zWingBot, zMortiseBayCeil, false);
    mb.addWallLoop(sumpFullBuilt.poly, zWingBot, zMortiseBayCeil, true);

    // Layer 2a [zMortiseBayCeil .. zSlotFloor]: Solid 6.0 mm mortise floor block under BOTH C-frame sockets
    mb.addWallLoop(bodyWingPoly, zMortiseBayCeil, zSlotFloor, false);
    mb.addWallLoop(sumpFullBuilt.poly, zMortiseBayCeil, zSlotFloor, true);

    // Step at zSlotFloor: BOTH 32 mm deep C-frame mortise sockets open UPWARD (+Z)!
    mb.addTriangulatedZ(spineSlotPoly, [], zSlotFloor, true);
    mb.addTriangulatedZ(leftSlotPoly, [], zSlotFloor, true);

    // Layer 2b [zSlotFloor .. zNutSlotBot]: Deep mortise walls below captive hex-nut drop slots
    mb.addWallLoop(bodyWingPoly, zSlotFloor, zNutSlotBot, false);
    mb.addWallLoop(sumpFullBuilt.poly, zSlotFloor, zNutSlotBot, true);
    mb.addWallLoop(spineSlotPoly, zSlotFloor, zNutSlotBot, true);
    mb.addWallLoop(leftSlotPoly, zSlotFloor, zNutSlotBot, true);

    // Step at zNutSlotBot: 3x top-drop anti-rotation captive M4 hex-nut pockets open UPWARD (+Z)!
    nutSlots.forEach(np => mb.addTriangulatedZ(np, [], zNutSlotBot, true));

    // Layer 2c [zNutSlotBot .. zBoltBot]: Mortise walls + nut drop pockets below horizontal cross-bolt channels
    mb.addWallLoop(bodyWingPoly, zNutSlotBot, zBoltBot, false);
    mb.addWallLoop(sumpFullBuilt.poly, zNutSlotBot, zBoltBot, true);
    mb.addWallLoop(spineSlotPoly, zNutSlotBot, zBoltBot, true);
    mb.addWallLoop(leftSlotPoly, zNutSlotBot, zBoltBot, true);
    nutSlots.forEach(np => mb.addWallLoop(np, zNutSlotBot, zBoltBot, true));

    // Step at zBoltBot: 3x horizontal M4 cross-bolt channels + blind tip reliefs open UPWARD (+Z)!
    boltChannelCaps.forEach(cap => mb.addTriangulatedZ(cap, [], zBoltBot, true));

    // Layer 2d [zBoltBot .. zBoltTop]: 4.6 mm tall bridged horizontal cross-bolt band (main body + 2 right-cheek pillars!)
    mb.addWallLoop(bodyBoltedPoly, zBoltBot, zBoltTop, false);
    mb.addWallLoop(cheekIsland1, zBoltBot, zBoltTop, false);
    mb.addWallLoop(cheekIsland2, zBoltBot, zBoltTop, false);
    mb.addWallLoop(sumpFullBuilt.poly, zBoltBot, zBoltTop, true);

    // Step at zBoltTop: 4.6 mm bridged bolt-channel ceilings close cleanly (-Z, zero supports!)
    boltChannelCaps.forEach(cap => mb.addTriangulatedZ(cap, [], zBoltTop, false));

    // Layer 2e [zBoltTop .. zSaddle]: Upper continuous monolithic mortise block + nut drop slots!
    mb.addWallLoop(bodyWingPoly, zBoltTop, zSaddle, false);
    mb.addWallLoop(sumpFullBuilt.poly, zBoltTop, zSaddle, true);
    mb.addWallLoop(spineSlotPoly, zBoltTop, zSaddle, true);
    mb.addWallLoop(leftSlotPoly, zBoltTop, zSaddle, true);
    nutSlots.forEach(np => mb.addWallLoop(np, zBoltTop, zSaddle, true));

    // Horizontal saddle floors at Z = zSaddle (left & right notches for under-table pinch bridge!)
    mb.addTriangulatedZ(leftSaddleFloor, [], zSaddle, true);
    mb.addTriangulatedZ(rightSaddleFloor, [], zSaddle, true);

    // Layer 3 [zSaddle .. zTop]: Angled-saddle front rim + winged rear mortise deck rim
    addLoftWallLoop(mb, frontRimPolyBot, frontRimPolyTop, zSaddle, zTop, false);
    addLoftWallLoop(mb, rearDeckPolyBot, rearDeckPolyTop, zSaddle, zTop, false);
    mb.addWallLoop(spineSlotPoly, zSaddle, zTop, true);
    mb.addWallLoop(leftSlotPoly, zSaddle, zTop, true);
    nutSlots.forEach(np => mb.addWallLoop(np, zSaddle, zTop, true));

    // 2x through-deck M4 motor-cradle bolt bores stepping down to UNDERSIDE captive hex-nut pockets
    deckBoltHoles.forEach((h, i) => {
      const hex = deckNutHoles[i];
      mb.addWallLoop(hex, zDeckBot, zDeckNutTop, true);
      mb.addTriangulatedZ(hex, [h], zDeckNutTop, false);
      mb.addWallLoop(h, zDeckNutTop, zTop, true);
    });

    // 45-deg beveled linear V-track guideway on dry rear deck for 11_motor_rear_cradle.stl
    // (locks cradle dead-straight in X & yaw while permitting smooth ±3 mm Y-slide for coarse GT2 adjustment!)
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

    // Top deck caps at Z = tableBottomZ (2 deep C-frame mortise slots + 3 top-drop M4 nut pockets + V-track + 2 motor cradle bores!)
    mb.addTriangulatedZ(frontRimPolyTop, [], zTop, true);
    mb.addTriangulatedZ(rearDeckPolyTop, [spineSlotPoly, leftSlotPoly, ...nutSlots, ...deckBoltHoles, trackTopPoly], zTop, true);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'housing_sump_base',
      name: 'Seamless Waterproof Sump, Corbelled Table Wings & Integrated Slotted Rear Mortise Base',
      category: 'chassis',
      filename: '01_water_sump_base.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('PETG_BASIC_WHITE', 'Best watertight layer fusion (zero fiber micro-porosity), low warp on large flat base, and bright white interior shows glass slurry & water level clearly.'),
      cutawayGroup: true,
      assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, -34],
      printOrientationNote: 'PETG Basic — White (30106). Print flat on Z=0 (5 perimeters, 5 bottom layers, 30% gyroid, slow outer walls for 100% leak-proof sump fusion; enable Tree Supports — On Build Plate Only under the bottom-open rear access bay ceiling, which snaps right out the open bottom!). Features monolithic 32 mm deep vertical mortise sockets for BOTH C-frame plates, 3× top-drop captive M4 hex-nut slots, 3× 4.6 mm bridged horizontal cross-bolt channels (zero supports!), a 45° beveled V-track for 11_motor_rear_cradle, and deep 7.5 mm sump floor cradle rails under P2.'
    }));
  }

  // =========================================================================
  // 2. PRINTABLE: 1-Piece Removable Pull-Out Slotted Worktable
  //    Features a 45-deg TOP-DROP-IN beveled throat insert seat (downward glass pressure
  //    wedges the throat insert TIGHTER into solid plastic — impossible to push into sump!),
  //    and a perimeter locating/stiffening skirt hugging the corbelled support wings!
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
    const zBevelBot = ti.stepZ; // Straight vertical [0 .. zBevelBot], then 45-deg bevel out [zBevelBot .. tH]!
    const tH = kin.tableThickness;

    // Exact 1-to-1 vertex-matched contours for clean 45-deg beveled top-drop-in pocket loft!
    // Lower contour (z = 0..zBevelBot): narrow throat opening (inHW, inY0..inY1)
    const tableLowerOuter = ensureCCW2D([
      { x: -kin.tableHalfW + c, y: tMinY },
      { x:  kin.tableHalfW - c, y: tMinY },
      { x:  kin.tableHalfW, y: tMinY + c },
      { x:  kin.tableHalfW, y: tMaxY - c },
      { x:  kin.tableHalfW - c, y: tMaxY },
      { x:  slotHW + 1.5, y: tMaxY },
      { x:  slotHW, y: tMaxY - 2.0 },
      { x:  slotHW, y: inY1 },
      { x:  inHW, y: inY1 },
      { x:  inHW, y: inY0 },
      { x: -inHW, y: inY0 },
      { x: -inHW, y: inY1 },
      { x: -slotHW, y: inY1 },
      { x: -slotHW, y: tMaxY - 2.0 },
      { x: -slotHW - 1.5, y: tMaxY },
      { x: -kin.tableHalfW + c, y: tMaxY },
      { x: -kin.tableHalfW, y: tMaxY - c },
      { x: -kin.tableHalfW, y: tMinY + c }
    ]);

    // Upper contour (z = tH, glass surface -> prints flat on PEI at Z_print=0!):
    // Identical 18 vertices with throat opening expanded outward by +bevelH (45-deg bevel!)
    const tableTopOuter = ensureCCW2D([
      { x: -kin.tableHalfW + c, y: tMinY },
      { x:  kin.tableHalfW - c, y: tMinY },
      { x:  kin.tableHalfW, y: tMinY + c },
      { x:  kin.tableHalfW, y: tMaxY - c },
      { x:  kin.tableHalfW - c, y: tMaxY },
      { x:  slotHW + 1.5, y: tMaxY },
      { x:  slotHW, y: tMaxY - 2.0 },
      { x:  slotHW, y: outY1 },
      { x:  outHW, y: outY1 },
      { x:  outHW, y: outY0 },
      { x: -outHW, y: outY0 },
      { x: -outHW, y: outY1 },
      { x: -slotHW, y: outY1 },
      { x: -slotHW, y: tMaxY - 2.0 },
      { x: -slotHW - 1.5, y: tMaxY },
      { x: -kin.tableHalfW + c, y: tMaxY },
      { x: -kin.tableHalfW, y: tMaxY - c },
      { x: -kin.tableHalfW, y: tMinY + c }
    ]);

    // Slurry water-return slots draining directly into the wet sump below (strictly clear of throat pocket!)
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

    // Underside U-shaped locating & stiffening skirt hugging the outside of the corbelled wings & front sump wall!
    const tol = params.slidingClearance;
    const tw = kin.tableWings;
    const railInnerL = tw.leftX - tol;
    const railInnerR = tw.rightX + tol;
    const railInnerF = kin.sumpOuterMinY - tol;
    const railW = 6.0;
    const railOuterL = Math.max(-kin.tableHalfW + 5.0, railInnerL - railW);
    const railOuterR = Math.min(kin.tableHalfW - 5.0, railInnerR + railW);
    const railOuterF = Math.max(tMinY + 2.5, railInnerF - railW);
    const railEndY = tMaxY - 5.0;

    const railPoly = ensureCCW2D([
      { x: railOuterL, y: railOuterF },
      { x: railOuterR, y: railOuterF },
      { x: railOuterR, y: railEndY },
      { x: railInnerR, y: railEndY },
      { x: railInnerR, y: railInnerF },
      { x: railInnerL, y: railInnerF },
      { x: railInnerL, y: railEndY },
      { x: railOuterL, y: railEndY }
    ]);

    const railH = 5.0;

    const mbTable = new ManifoldMeshBuilder();
    mbTable.addTriangulatedZ(railPoly, [], -railH, false);
    mbTable.addWallLoop(railPoly, -railH, 0, false);
    mbTable.addTriangulatedZ(tableLowerOuter, [railPoly, ...drainSlots], 0, false);
    mbTable.addWallLoop(tableLowerOuter, 0, zBevelBot, false);
    addLoftWallLoop(mbTable, tableLowerOuter, tableTopOuter, zBevelBot, tH, false);
    drainSlots.forEach(s => mbTable.addWallLoop(s, 0, tH, true));
    mbTable.addTriangulatedZ(tableTopOuter, drainSlots, tH, true);
    mbTable.ensureOutwardWinding();

    // Flip upside down for flat mirror-smooth print on Z = 0 (45-deg throat bevel prints cleanly with ZERO supports!)
    mbTable.rotateY(Math.PI);
    mbTable.translate(0, 0, tH);

    parts.push(createPart({
      id: 'removable_worktable',
      name: 'Removable Pull-Out Slotted Worktable (45° Top-Drop Throat)',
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
      printOrientationNote: 'PETG Basic — White (30106). Pre-flipped upside down on Z=0 so the glass work surface prints mirror-smooth against smooth PEI with ZERO supports! 45° beveled throat pocket seats 16_worktable_throat_insert.stl from ABOVE so downward glass pressure locks it tightly.'
    }));
  }

  // =========================================================================
  // 3. PRINTABLE: Top-Seated Flush Water Sump Drain Plug (Ø10 mm, Z >= 0.5 mm!)
  //    Inserts from ABOVE inside the open front-left sump corner — NEVER protrudes
  //    below Z = 0 workbench surface! Prints flat on its top cap at Z = 0, ZERO supports!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const dp = kin.drainPort;
    const plugR = dp.boreR - 0.08;
    const capR = dp.capR;
    const plugLen = kin.baseFloorZ - 0.5; // Bottom sits flush at Z = +0.5 mm (never touches workbench!)
    const capH = 4.0;
    const totalH = capH + plugLen;

    // Built upside-down for flat printing on Z=0 (cap down [0..capH], plug barrel + O-ring groove UP [capH..totalH])
    addRevolveProfile(mb, [
      { r: 0, z: 0 },
      { r: capR - 0.8, z: 0 },
      { r: capR, z: 0.8 },
      { r: capR, z: capH - 0.3 },
      { r: plugR, z: capH },
      { r: plugR, z: capH + 1.8 },
      { r: plugR - 1.1, z: capH + 2.3 },
      { r: plugR - 1.1, z: capH + 3.9 },
      { r: plugR, z: capH + 4.4 },
      { r: plugR - 0.6, z: totalH },
      { r: 0, z: totalH }
    ], { segments: 36, closedLoop: false });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    parts.push(createPart({
      id: 'sump_drain_plug',
      name: 'Top-Seated Flush Sump Drain Plug (Ø10 mm, Z ≥ 0.5 mm)',
      category: 'chassis',
      filename: '13_sump_drain_plug.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('TPU_95A_RED', 'Elastomeric compression fit creates a 100% self-sealing waterproof drain plug right off the printer — zero rubber O-ring needed!'),
      assemblyTransform: {
        position: [dp.x, dp.y, kin.baseFloorZ + capH],
        rotation: [Math.PI, 0, 0]
      },
      explodedOffset: [-12, -16, 48],
      printOrientationNote: 'TPU 95A HF — Red (51200). Print flat on its top cap at Z=0 (100% walls, zero supports). Self-sealing waterproof compression fit — inserts from ABOVE into the open front-left sump corner, sitting 100% flush above Z=0.'
    }));
  }

  return parts;
}
