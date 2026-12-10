/**
 * Housing Base: 100% Seamless Monolithic Waterproof Water Sump (zero side wall holes!),
 * Integral Sump-Floor C-Frame Cradle Pedestals, 48-deg Corbelled Worktable Outrigger Wings,
 * Enclosed 4-Wall Hollow Dry Rear Fastener Access Bay (open bottom Z=0 access for maximum torsional rigidity,
 * 10 mm solid mounting deck & 6x underside captive M4 hex-nut traps for C-Frame Saddle & Motor Cradle),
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
  // 1. PRINTABLE: Seamless Zero-Hole Monolithic Water Sump, C-Frame Floor Cradles,
  //    48-deg Corbelled Worktable Wings & Solid Dry Rear Chassis Pedestal
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();

    const xL = kin.sumpLeftOuterX;
    const xR = kin.sumpRightOuterX;
    const yFront = kin.sumpOuterMinY;
    const yRear = kin.rearChassisOuterY;
    const tol = params.slidingClearance;

    // Flush angled top-rim saddle notch bounds for Radially Aligned Under-Table Pinch-Bearing Bridge
    const tolY = tol / kin.pinchLow.cos;
    const yNotchMinBot = kin.pinchLow.frontYAtSaddle - tolY;
    const yNotchMaxBot = kin.pinchLow.backYAtSaddle + tolY;
    const yNotchMinTop = kin.pinchLow.frontYAtTop - tolY;
    const yNotchMaxTop = kin.pinchLow.backYAtTop + tolY;
    const splitYs = [yNotchMinBot, yNotchMaxBot];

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

    // Enclosed 4-wall hollow dry rear fastener access bay (open at bottom Z = 0 .. zDeckBot for full nut access
    // while keeping all 4 vertical walls continuous for maximum torsional/bending rigidity!)
    const bay = kin.rearAccessBay;
    const z0 = 0;
    const zFloor = kin.baseFloorZ;
    const sc = kin.sumpCradle;
    const zSeat = Math.max(zFloor + 2.0, sc.zSeat - 0.1);
    const zLipTop = sc.zLipTop;
    const zSaddle = kin.pinchLow.saddleZ;
    const zTop = kin.tableBottomZ;
    const zDeckBot = bay.zDeckBot;
    const zDeckNutTop = bay.zDeckNutTop;

    const wingOutMax = Math.max(xL - tw.leftX, tw.rightX - xR);
    const corbelRise = Math.min(zSaddle - zLipTop - 4.0, Math.max(14.0, Math.ceil(wingOutMax * 1.12)));
    const zWingBot = zSaddle - corbelRise;

    // Closed outer body contours (exact same vertex count for clean 48-deg corbel loft!)
    const bodyBaseBuilt = buildSplitRoundedRect(xL, xR, yFront, yRear, 5.0, 5, splitYs, wingFlatOpts);
    const bodyWingBuilt = buildSplitRoundedRect(xL, xR, yFront, yRear, 5.0, 5, splitYs, wingOutOpts);
    const bodyBasePoly = bodyBaseBuilt.poly;
    const bodyWingPoly = bodyWingBuilt.poly;

    // Continuous 4-wall closed box cavity open strictly at Z = 0 up to the underside of the 10 mm deck (Z = zDeckBot)!
    const rearBayCavityPoly = makeRoundedRect2D(
      0.5 * (bay.minX + bay.maxX),
      0.5 * (bay.minY + bay.maxY),
      bay.maxX - bay.minX,
      bay.maxY - bay.minY,
      bay.cornerR,
      4
    );

    // 3-tier unbroken waterproof sump interior cavity:
    //   - Lower tier [zFloor .. zSeat]: integral floor cradle pedestals under BOTH C-frame plates at P2!
    //   - Lip tier [zSeat .. zLipTop]: 4 mm lateral anti-shift shoulders hugging outer faces of both plates!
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
    //   1) Front U-wall (yFront .. yNotchMinBot -> yNotchMinTop)
    //   2) Rear U-wall + Corbelled Worktable Wings + 100% SOLID Dry Rear Pedestal Deck (yNotchMaxBot -> yNotchMaxTop .. yRear)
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

    // Extract wing outer splits strictly above yNotchMaxBot so rearDeckPolyBot matches bodyWingPoly vertex-for-vertex,
    // and shift only the notch-edge vertices at zTop to yNotchMaxTop for a 1-to-1 watertight angled loft!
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

    // 6x M4 through-bores + UNDERSIDE captive hex-nut pockets in the 10 mm rear mounting deck slab
    // (100% accessible from the open bottom of the enclosed 4-wall rear structural box!):
    //   - 4x anchoring 03c_cframe_portal_saddle.stl & 03d_cframe_right_clamp.stl (wide-stance portal mount!)
    //   - 2x anchoring 11_motor_rear_cradle.stl (slotted ±3.0 mm Y-travel!)
    const allDeckBolts = [...kin.cframeMountBolts, ...kin.motorCradleBolts];
    const deckBoltHoles = allDeckBolts.map(b => makeCircle2D(b.x, b.y, kin.boltHoleR, 24));
    const deckNutHoles = allDeckBolts.map(b => makeHex2D(b.x, b.y, kin.boltHexAF));

    // Layer 0 [0 .. zFloor]: Stabilizer foot flange + 4 bench holes + sump drain hole + bottom-open rear access bay
    mb.addTriangulatedZ(baseFootPoly, [...footHoles, drainHolePoly, rearBayCavityPoly], z0, false);
    mb.addWallLoop(baseFootPoly, z0, zFloor, false);
    footHoles.forEach(h => mb.addWallLoop(h, z0, zFloor, true));
    mb.addWallLoop(drainHolePoly, z0, zFloor, true);

    // Top of Layer 0 outside bodyBasePoly + sump interior floor (rearBayCavityPoly continues seamlessly up to zDeckBot!)
    mb.addTriangulatedZ(baseFootPoly, [bodyBasePoly, ...footHoles], zFloor, true);
    mb.addTriangulatedZ(sumpBaseBuilt.poly, [drainHolePoly], zFloor, true);

    // Continuous 4-wall enclosed rear hollow bay inner wall [z0 .. zDeckBot] + downward-facing deck ceiling with 6x nut traps!
    mb.addWallLoop(rearBayCavityPoly, z0, zDeckBot, true);
    mb.addTriangulatedZ(rearBayCavityPoly, deckNutHoles, zDeckBot, false);

    // Layer 1a [zFloor .. zSeat]: Seamless sump walls + enclosed rear box + sump floor cradle pedestals under P2
    mb.addWallLoop(bodyBasePoly, zFloor, zSeat, false);
    mb.addWallLoop(sumpBaseBuilt.poly, zFloor, zSeat, true);
    mb.addTriangulatedZ(leftSeatPoly, [], zSeat, true);
    mb.addTriangulatedZ(rightSeatPoly, [], zSeat, true);

    // Layer 1b [zSeat .. zLipTop]: Lateral anti-shift cradle shoulders hugging outer faces of both C-frame plates
    mb.addWallLoop(bodyBasePoly, zSeat, zLipTop, false);
    mb.addWallLoop(sumpLipBuilt.poly, zSeat, zLipTop, true);
    mb.addTriangulatedZ(leftLipTopPoly, [], zLipTop, true);
    mb.addTriangulatedZ(rightLipTopPoly, [], zLipTop, true);

    // Layer 1c [zLipTop .. zWingBot]: Straight full-width wet sump walls & enclosed rear structural box below corbelled wings
    mb.addWallLoop(bodyBasePoly, zLipTop, zWingBot, false);
    mb.addWallLoop(sumpFullBuilt.poly, zLipTop, zWingBot, true);

    // Layer 1d [zWingBot .. zSaddle]: 48-deg support-free corbel loft expanding left/right worktable wings!
    addLoftWallLoop(mb, bodyBasePoly, bodyWingPoly, zWingBot, zSaddle, false);
    mb.addWallLoop(sumpFullBuilt.poly, zWingBot, zSaddle, true);

    // Horizontal saddle floors at Z = zSaddle (left & right notches for under-table pinch bridge!)
    mb.addTriangulatedZ(leftSaddleFloor, [], zSaddle, true);
    mb.addTriangulatedZ(rightSaddleFloor, [], zSaddle, true);

    // Layer 2 [zSaddle .. zTop]: Angled-saddle front rim + winged rear mounting deck rim
    addLoftWallLoop(mb, frontRimPolyBot, frontRimPolyTop, zSaddle, zTop, false);
    addLoftWallLoop(mb, rearDeckPolyBot, rearDeckPolyTop, zSaddle, zTop, false);

    // 6x through-deck M4 bolt bores stepping down to UNDERSIDE captive hex-nut pockets (clamps 6.2 mm solid PETG!)
    deckBoltHoles.forEach((h, i) => {
      const hex = deckNutHoles[i];
      mb.addWallLoop(hex, zDeckBot, zDeckNutTop, true);
      mb.addTriangulatedZ(hex, [h], zDeckNutTop, false);
      mb.addWallLoop(h, zDeckNutTop, zTop, true);
    });

    // Top deck caps at Z = tableBottomZ (6 crisp M4 through-bores on flat top mounting deck!)
    mb.addTriangulatedZ(frontRimPolyTop, [], zTop, true);
    mb.addTriangulatedZ(rearDeckPolyTop, deckBoltHoles, zTop, true);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'housing_sump_base',
      name: 'Seamless Waterproof Sump, Corbelled Table Wings & Bottom-Open Rear Box Bay',
      category: 'chassis',
      filename: '01_water_sump_base.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('PETG_BASIC_WHITE', 'Best watertight layer fusion (zero fiber micro-porosity), low warp on large flat base, and bright white interior shows glass slurry & water level clearly.'),
      cutawayGroup: true,
      assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, -34],
      printOrientationNote: 'PETG Basic — White (30106). Print flat on Z=0 (5 perimeters, 5 bottom layers, 30% gyroid, slow outer walls for 100% leak-proof sump fusion; enable Tree Supports — On Build Plate Only under the bottom-open rear fastener-access bay ceiling, which snaps right out the open bottom!). Enclosed 4-wall structural rear box houses 6× underside captive M4 hex-nut pockets clamping 6.2 mm of solid rear deck for C-frame saddle & motor cradle.'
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
