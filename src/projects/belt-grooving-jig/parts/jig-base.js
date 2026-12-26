/**
 * Ring Saw GT2 Belt Grooving Jig (v2.0.0) — Zero-Hardware Base, Full-Length Tight Belt Tunnel,
 * Overhead Threaded Router Bridge & Tapered 45° Diamond Wedge Lock Pins:
 *   1. `01_belt_track_base.stl`       — Bench-clampable base, full-length 96 mm tight belt channel
 *                                       (3.2 mm sidewalls) & twin clevis guide posts w/ 45° diamond keyholes
 *   2. `02_belt_holddown_tunnel.stl`  — Full-length 88 mm tight 4-sided belt hold-down bar with recessed
 *                                       presser tongue (+0.15 mm over teeth), tight Ø7 mm cutter port &
 *                                       exit groove-relief channel (zero bowing, zero popping!)
 *   3. `03_router_bridge.stl`         — Drop-on overhead coarse-threaded (M34×2.0) router arch w/
 *                                       double-shear clevis legs & 45° diamond keyholes (prints upside-down!)
 *   4. `06_bridge_lock_pin.stl` (2×)  — Self-tightening 1.5° tapered diamond wedge lock pins (zero bolts!)
 *   5. `07_sacrificial_anvil_insert.stl` — 3-minute drop-in replaceable flat backing anvil
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeCircle2D,
  makeRect2D
} from '../../../cad/geom2d.js';
import { addStackedZLayers, addLoftRingWall } from '../../../cad/primitives.js';
import { addInternalThreadWall } from '../../../cad/threads.js';
import { createPart } from '../../../cad/part-contract.js';

/**
 * Helper: emits a single rectangular vertical post [x0..x1] × [y0..y1] rising from zBot to zTop
 * (with open bottom at zBot stitched into a parent cap!) containing a symmetric 45° diamond
 * horizontal keyhole running straight through along Y centered at (cx, zMid)!
 *
 * Zero overhangs > 45° BOTH right-side-up AND upside-down!
 */
function emitPostWithDiamondKeyhole(mb, x0, x1, y0, y1, zBot, zTop, cx, zMid, halfW, crestHalf) {
  const rect = (xa, xb) => ensureCCW2D([
    { x: xa, y: y0 }, { x: xb, y: y0 }, { x: xb, y: y1 }, { x: xa, y: y1 }
  ]);
  const zPeakBot = zMid - (halfW - crestHalf);
  const zPeakTop = zMid + (halfW - crestHalf);
  const xLCrest = cx - crestHalf;
  const xRCrest = cx + crestHalf;
  const xLMax = cx - halfW;
  const xRMax = cx + halfW;

  // Outer perimeter WITH exact split vertices at xLCrest & xRCrest on y0 and y1 so zero T-junctions occur!
  const splitOuter = ensureCCW2D([
    { x: x0, y: y0 },
    { x: xLCrest, y: y0 },
    { x: xRCrest, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: xRCrest, y: y1 },
    { x: xLCrest, y: y1 },
    { x: x0, y: y1 }
  ]);

  // 1. Lower solid column [zBot .. zPeakBot]
  mb.addWallLoop(splitOuter, zBot, zPeakBot, false);

  // Tiny 0.9 mm upward-facing crest strip opens the bottom of the 45° diamond keyhole!
  mb.addTriangulatedZ(rect(xLCrest, xRCrest), [], zPeakBot, true);

  // 2. Lower 45° diamond flare [zPeakBot .. zMid]: left & right sub-pillars narrow outward at 45°
  const leftCrest = rect(x0, xLCrest);
  const leftMid = rect(x0, xLMax);
  const rightCrest = rect(xRCrest, x1);
  const rightMid = rect(xRMax, x1);
  addLoftRingWall(mb, leftCrest, leftMid, zPeakBot, zMid, false);
  addLoftRingWall(mb, rightCrest, rightMid, zPeakBot, zMid, false);

  // 3. Upper 45° diamond taper [zMid .. zPeakTop]: sub-pillars widen back inward at 45° to 0.9 mm crest!
  addLoftRingWall(mb, leftMid, leftCrest, zMid, zPeakTop, false);
  addLoftRingWall(mb, rightMid, rightCrest, zMid, zPeakTop, false);

  // Tiny 0.9 mm downward-facing crest strip closes the top of the 45° diamond keyhole!
  mb.addTriangulatedZ(rect(xLCrest, xRCrest), [], zPeakTop, false);

  // 4. Upper solid column [zPeakTop .. zTop] + top flat cap
  mb.addWallLoop(splitOuter, zPeakTop, zTop, false);
  mb.addTriangulatedZ(splitOuter, [], zTop, true);

  return splitOuter;
}

/**
 * Returns the exact 8-vertex split base footprint matching `emitPostWithDiamondKeyhole`
 * so the caller can punch it cleanly as a hole in the parent horizontal deck!
 */
function makeSplitPostFootprint(x0, x1, y0, y1, cx, crestHalf) {
  return ensureCCW2D([
    { x: x0, y: y0 },
    { x: cx - crestHalf, y: y0 },
    { x: cx + crestHalf, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: cx + crestHalf, y: y1 },
    { x: cx - crestHalf, y: y1 },
    { x: x0, y: y1 }
  ]);
}

export function buildBaseTunnelBridgeAndPins(params, L) {
  const parts = [];

  // =========================================================================
  // 1. PRINTABLE: Flat Belt Track Base & Twin Clevis Guide Posts
  //    (01_belt_track_base.stl — prints flat on Z = 0, ZERO overhangs > 45°!)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const {
      baseFloorH, zAnvil, anvilInsertH, anvilHalfY,
      zWallTop, beltTrackHalfW, baseChannelHalfY, endBevelLen, endBevelFlare,
      pedHalfX, postInnerX, postOuterX, postHalfY, zPostTop,
      pinCenterX, pinCenterZ, pinHalfW, pinCrestHalf,
      xBaseMin, xBaseMax, yBaseMin, yBaseMax
    } = L;

    const zPocketFloor = zAnvil - anvilInsertH;
    const flareHalfW = beltTrackHalfW + endBevelFlare;
    const yBevelStart = baseChannelHalfY - endBevelLen;
    const bCh = 2.6;

    // 1A. Compact Bench-Clampable Base Plate [0 .. baseFloorH]
    //     Left side (-X) stays 100% flush & sleek for the closed GT2 loop; right side extends for C-clamp!
    const yBase0 = yBaseMin - 2.0;
    const yBase1 = yBaseMax + 2.0;
    const yWing0 = -(L.bridgeClevisHalfY + 4.5);
    const yWing1 = +(L.bridgeClevisHalfY + 4.5);
    const xPedWingL = -(pedHalfX + 2.0);
    const xPedWingR = +(pedHalfX + 2.0);

    // Clean T/Cross silhouette enclosing full 96 mm center pedestal + left/right clevis posts + optional right C-clamp tab!
    const basePoly = ensureCCW2D([
      { x: xPedWingL + bCh, y: yBase0 },
      { x: xPedWingR - bCh, y: yBase0 },
      { x: xPedWingR, y: yBase0 + bCh },
      { x: xPedWingR, y: yWing0 },
      { x: xBaseMax - bCh, y: yWing0 },
      { x: xBaseMax, y: yWing0 + bCh },
      { x: xBaseMax, y: yWing1 - bCh },
      { x: xBaseMax - bCh, y: yWing1 },
      { x: xPedWingR, y: yWing1 },
      { x: xPedWingR, y: yBase1 - bCh },
      { x: xPedWingR - bCh, y: yBase1 },
      { x: xPedWingL + bCh, y: yBase1 },
      { x: xPedWingL, y: yBase1 - bCh },
      { x: xPedWingL, y: yWing1 },
      { x: xBaseMin + bCh, y: yWing1 },
      { x: xBaseMin, y: yWing1 - bCh },
      { x: xBaseMin, y: yWing0 + bCh },
      { x: xBaseMin + bCh, y: yWing0 },
      { x: xPedWingL, y: yWing0 },
      { x: xPedWingL, y: yBase0 + bCh }
    ]);

    // Optional bench screw-down holes on the right C-clamp ear
    const clampScrewHoles = [];
    if (params.includeClampEar) {
      const xEarH = xBaseMax - 8.5;
      clampScrewHoles.push(
        makeCircle2D(xEarH, yWing0 + 8.5, 2.3, 24),
        makeCircle2D(xEarH, yWing1 - 8.5, 2.3, 24)
      );
    }

    // 1B. Island A — Full-Length 96 mm Tight Belt Channel Pedestal (with subtle 1.4 mm entry/exit bevels!)
    //     Side shoulders flare seamlessly across [-postOuterX .. +postOuterX] at Y = [-bridgeClevisHalfY .. +bridgeClevisHalfY]
    //     up to zWallTop (15.2 mm) so `02_belt_holddown_tunnel` seats dead-flat across the entire width!
    const pCh = 1.2;
    const ySeat0 = -(L.bridgeClevisHalfY + 0.5);
    const ySeat1 = +(L.bridgeClevisHalfY + 0.5);
    const xSeatL = -(postOuterX + 0.8);
    const xSeatR = +(postOuterX + 0.8);

    const pedPoly = ensureCCW2D([
      { x: -pedHalfX + pCh, y: -baseChannelHalfY },
      { x: -flareHalfW, y: -baseChannelHalfY },
      { x: +flareHalfW, y: -baseChannelHalfY },
      { x: +pedHalfX - pCh, y: -baseChannelHalfY },
      { x: +pedHalfX, y: -baseChannelHalfY + pCh },
      { x: +pedHalfX, y: ySeat0 },
      { x: xSeatR, y: ySeat0 },
      { x: xSeatR, y: ySeat1 },
      { x: +pedHalfX, y: ySeat1 },
      { x: +pedHalfX, y: +baseChannelHalfY - pCh },
      { x: +pedHalfX - pCh, y: +baseChannelHalfY },
      { x: +flareHalfW, y: +baseChannelHalfY },
      { x: -flareHalfW, y: +baseChannelHalfY },
      { x: -pedHalfX + pCh, y: +baseChannelHalfY },
      { x: -pedHalfX, y: +baseChannelHalfY - pCh },
      { x: -pedHalfX, y: ySeat1 },
      { x: xSeatL, y: ySeat1 },
      { x: xSeatL, y: ySeat0 },
      { x: -pedHalfX, y: ySeat0 },
      { x: -pedHalfX, y: -baseChannelHalfY + pCh }
    ]);

    const pushOutBore = makeCircle2D(0, 0, 2.3, 24);
    const anvilPocketPoly = ensureCCW2D([
      { x: -beltTrackHalfW, y: -anvilHalfY },
      { x: +beltTrackHalfW, y: -anvilHalfY },
      { x: +beltTrackHalfW, y: +anvilHalfY },
      { x: -beltTrackHalfW, y: +anvilHalfY }
    ]);

    const rearFloorPoly = ensureCCW2D([
      { x: -flareHalfW, y: -baseChannelHalfY },
      { x: +flareHalfW, y: -baseChannelHalfY },
      { x: +beltTrackHalfW, y: -yBevelStart },
      { x: +beltTrackHalfW, y: -anvilHalfY },
      { x: -beltTrackHalfW, y: -anvilHalfY },
      { x: -beltTrackHalfW, y: -yBevelStart }
    ]);
    const frontFloorPoly = ensureCCW2D([
      { x: -beltTrackHalfW, y: +anvilHalfY },
      { x: +beltTrackHalfW, y: +anvilHalfY },
      { x: +beltTrackHalfW, y: +yBevelStart },
      { x: +flareHalfW, y: +baseChannelHalfY },
      { x: -flareHalfW, y: +baseChannelHalfY },
      { x: -beltTrackHalfW, y: +yBevelStart }
    ]);
    const leftCheekPoly = ensureCCW2D([
      { x: -pedHalfX + pCh, y: -baseChannelHalfY },
      { x: -flareHalfW, y: -baseChannelHalfY },
      { x: -beltTrackHalfW, y: -yBevelStart },
      { x: -beltTrackHalfW, y: -anvilHalfY },
      { x: -beltTrackHalfW, y: +anvilHalfY },
      { x: -beltTrackHalfW, y: +yBevelStart },
      { x: -flareHalfW, y: +baseChannelHalfY },
      { x: -pedHalfX + pCh, y: +baseChannelHalfY },
      { x: -pedHalfX, y: +baseChannelHalfY - pCh },
      { x: -pedHalfX, y: ySeat1 },
      { x: xSeatL, y: ySeat1 },
      { x: xSeatL, y: ySeat0 },
      { x: -pedHalfX, y: ySeat0 },
      { x: -pedHalfX, y: -baseChannelHalfY + pCh }
    ]);
    const rightCheekPoly = ensureCCW2D([
      { x: +flareHalfW, y: -baseChannelHalfY },
      { x: +pedHalfX - pCh, y: -baseChannelHalfY },
      { x: +pedHalfX, y: -baseChannelHalfY + pCh },
      { x: +pedHalfX, y: ySeat0 },
      { x: xSeatR, y: ySeat0 },
      { x: xSeatR, y: ySeat1 },
      { x: +pedHalfX, y: ySeat1 },
      { x: +pedHalfX, y: +baseChannelHalfY - pCh },
      { x: +pedHalfX - pCh, y: +baseChannelHalfY },
      { x: +flareHalfW, y: +baseChannelHalfY },
      { x: +beltTrackHalfW, y: +yBevelStart },
      { x: +beltTrackHalfW, y: +anvilHalfY },
      { x: +beltTrackHalfW, y: -anvilHalfY },
      { x: +beltTrackHalfW, y: -yBevelStart }
    ]);

    // Twin upright Clevis Guide Post footprints strictly INSIDE leftCheekPoly & rightCheekPoly!
    const leftPostFoot = makeSplitPostFootprint(-postOuterX, -postInnerX, -postHalfY, +postHalfY, -pinCenterX, pinCrestHalf);
    const rightPostFoot = makeSplitPostFootprint(+postInnerX, +postOuterX, -postHalfY, +postHalfY, +pinCenterX, pinCrestHalf);

    // --- EMIT BASE PLATE [0 .. baseFloorH] ---
    mb.addTriangulatedZ(basePoly, [pushOutBore, ...clampScrewHoles], 0, false);
    mb.addWallLoop(basePoly, 0, baseFloorH, false);
    for (const h of clampScrewHoles) mb.addWallLoop(h, 0, baseFloorH, true);
    mb.addTriangulatedZ(basePoly, [pedPoly, ...clampScrewHoles], baseFloorH, true);

    // --- EMIT UNIFIED PEDESTAL + SIDE SEATING WINGS [baseFloorH .. zWallTop] ---
    mb.addWallLoop(pushOutBore, 0, zPocketFloor, true);
    mb.addWallLoop(pedPoly, baseFloorH, zPocketFloor, false);
    mb.addTriangulatedZ(anvilPocketPoly, [pushOutBore], zPocketFloor, true);

    mb.addWallLoop(pedPoly, zPocketFloor, zAnvil, false);
    mb.addWallLoop(anvilPocketPoly, zPocketFloor, zAnvil, true);

    mb.addTriangulatedZ(rearFloorPoly, [], zAnvil, true);
    mb.addTriangulatedZ(frontFloorPoly, [], zAnvil, true);

    mb.addWallLoop(leftCheekPoly, zAnvil, zWallTop, false);
    mb.addWallLoop(rightCheekPoly, zAnvil, zWallTop, false);
    mb.addTriangulatedZ(leftCheekPoly, [leftPostFoot], zWallTop, true);
    mb.addTriangulatedZ(rightCheekPoly, [rightPostFoot], zWallTop, true);

    // --- EMIT TWIN UPRIGHT CLEVIS GUIDE POSTS [zWallTop .. zPostTop] WITH 45° DIAMOND KEYHOLES! ---
    emitPostWithDiamondKeyhole(
      mb, -postOuterX, -postInnerX, -postHalfY, +postHalfY,
      zWallTop, zPostTop, -pinCenterX, pinCenterZ, pinHalfW, pinCrestHalf
    );
    emitPostWithDiamondKeyhole(
      mb, +postInnerX, +postOuterX, -postHalfY, +postHalfY,
      zWallTop, zPostTop, +pinCenterX, pinCenterZ, pinHalfW, pinCrestHalf
    );

    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'belt_track_base',
      name: 'Tight GT2 Belt Track Base & Twin Clevis Guide Posts',
      category: 'chassis',
      filename: '01_belt_track_base.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x334155,
      roughness: 0.44,
      metalness: 0.14,
      assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, -24],
      printOrientationNote: 'Print flat on Z=0 (4 walls, 30% gyroid infill, ZERO supports — 45° diamond wedge-pin keyholes print cleanly!). Clamp right-side ear to workbench; left side stays 100% open for closed GT2 loop.'
    }));
  }

  // =========================================================================
  // 2. PRINTABLE: Full-Length 88 mm Tight 4-Sided Belt Hold-Down Tunnel
  //    (02_belt_holddown_tunnel.stl)
  //    Prints UPSIDE-DOWN flat on Z = 0 (ZERO overhangs, ZERO bridges!):
  //      - Full 88 mm long recessed presser tongue drops 1.55 mm INSIDE the base channel
  //        walls right down to +0.15 mm over the GT2 teeth — completely prevents bowing or popping!
  //      - Tight Ø7.0 mm (±3.5 mm) bit port right at (0, 0) + exit groove-relief lane on +Y half!
  //      - Side wings register cleanly around both base posts and are clamped dead-flat by 03_router_bridge!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const {
      beltTrackW, targetGrooveW, zPresserBot, zWallTop, zHolddownTop,
      tunnelHalfY, pedHalfX, postInnerX, postOuterX, postHalfY, clevisClr,
      bridgeClevisHalfY, cutterPortR
    } = L;

    // Upside-down print coordinates: rotation [Math.PI, 0, 0] at position [0, 0, zHolddownTop]
    //   X_world = +x_local
    //   Y_world = -y_local
    //   Z_world = zHolddownTop - z_local
    //     z_local = 0            -> zHolddownTop (18.8 mm — flat top face resting on print bed!)
    //     z_local = wingH (3.6)  -> zWallTop (15.2 mm — flat wing seats on base cheeks!)
    //     z_local = totalH (5.15)-> zPresserBot (13.65 mm — presser tongue +0.15 mm over belt teeth!)
    const wingH = zHolddownTop - zWallTop;
    const totalH = zHolddownTop - zPresserBot;
    const tongueHalfW = Math.max(2.0, beltTrackW * 0.5 - 0.14); // Glides cleanly inside 3.2 mm tall base sidewalls!
    const wingOuterX = postOuterX + 0.4;
    const wingHalfY = bridgeClevisHalfY;
    const ch = 1.2;

    // Outer silhouette: full 88 mm center bar (X = ±pedHalfX) + Left & Right clamping wings around both base posts!
    const barOuter = ensureCCW2D([
      { x: -pedHalfX + ch, y: -tunnelHalfY },
      { x: +pedHalfX - ch, y: -tunnelHalfY },
      { x: +pedHalfX, y: -tunnelHalfY + ch },
      { x: +pedHalfX, y: -wingHalfY },
      { x: +wingOuterX - ch, y: -wingHalfY },
      { x: +wingOuterX, y: -wingHalfY + ch },
      { x: +wingOuterX, y: +wingHalfY - ch },
      { x: +wingOuterX - ch, y: +wingHalfY },
      { x: +pedHalfX, y: +wingHalfY },
      { x: +pedHalfX, y: +tunnelHalfY - ch },
      { x: +pedHalfX - ch, y: +tunnelHalfY },
      { x: -pedHalfX + ch, y: +tunnelHalfY },
      { x: -pedHalfX, y: +tunnelHalfY - ch },
      { x: -pedHalfX, y: +wingHalfY },
      { x: -wingOuterX + ch, y: +wingHalfY },
      { x: -wingOuterX, y: +wingHalfY - ch },
      { x: -wingOuterX, y: -wingHalfY + ch },
      { x: -wingOuterX + ch, y: -wingHalfY },
      { x: -pedHalfX, y: -wingHalfY },
      { x: -pedHalfX, y: -tunnelHalfY + ch }
    ]);

    // Twin precision registration pockets dropping straight over the Left & Right Base Posts!
    const postHoleL = makeRect2D(
      -0.5 * (postInnerX + postOuterX), 0,
      (postOuterX - postInnerX) + clevisClr * 2 + 0.16,
      postHalfY * 2 + clevisClr * 2 + 0.16
    );
    const postHoleR = makeRect2D(
      +0.5 * (postInnerX + postOuterX), 0,
      (postOuterX - postInnerX) + clevisClr * 2 + 0.16,
      postHalfY * 2 + clevisClr * 2 + 0.16
    );

    // Tight Ø7.0 mm (±3.5 mm) circular bit port centered at (0, 0)!
    const bitPort = makeCircle2D(0, 0, cutterPortR, 36);

    // Full-length recessed belt presser tongue (drops 1.55 mm inside base sidewalls!)
    // Split into Rear (-Y_world -> +y_local) and Front (+Y_world -> -y_local) halves cleanly stopping
    // right at ±(cutterPortR + 0.6) so the bit port stays 100% crisp and round!
    const tongueGapY = cutterPortR + 0.5;
    const tongueFrontLocal = ensureCCW2D([
      { x: -tongueHalfW, y: -(tunnelHalfY - 0.6) },
      { x: +tongueHalfW, y: -(tunnelHalfY - 0.6) },
      { x: +tongueHalfW, y: -tongueGapY },
      { x: -tongueHalfW, y: -tongueGapY }
    ]);
    const tongueRearLocal = ensureCCW2D([
      { x: -tongueHalfW, y: +tongueGapY },
      { x: +tongueHalfW, y: +tongueGapY },
      { x: +tongueHalfW, y: +(tunnelHalfY - 0.6) },
      { x: -tongueHalfW, y: +(tunnelHalfY - 0.6) }
    ]);

    // Subtle 0.6 mm deep exit groove-relief lane along the Front (+Y_world -> -y_local) tongue so freshly cut
    // groove edges never drag while both outer 1.94 mm GT2 tooth cheeks remain pressed dead-flat!
    const reliefW = Math.min(tongueHalfW * 2 - 1.4, targetGrooveW + 0.50);
    const exitReliefRect = makeRect2D(
      0,
      -0.5 * (tongueGapY + 1.0 + (tunnelHalfY - 1.6)),
      reliefW,
      Math.max(4.0, (tunnelHalfY - 1.6) - (tongueGapY + 1.0))
    );
    const zReliefFloor = totalH - 0.60;

    // Emit flat bed deck [0 .. wingH] with through post holes + tight circular bit port!
    mb.addTriangulatedZ(barOuter, [postHoleL, postHoleR, bitPort], 0, false);
    mb.addWallLoop(barOuter, 0, wingH, false);
    mb.addWallLoop(postHoleL, 0, wingH, true);
    mb.addWallLoop(postHoleR, 0, wingH, true);
    mb.addWallLoop(bitPort, 0, wingH, true);

    // Top seat face at z = wingH punches out both rising belt presser tongues!
    mb.addTriangulatedZ(barOuter, [postHoleL, postHoleR, bitPort, tongueFrontLocal, tongueRearLocal], wingH, true);

    // Emit Rear solid belt presser tongue [wingH .. totalH] (presses uncut incoming teeth dead-flat!)
    mb.addWallLoop(tongueRearLocal, wingH, totalH, false);
    mb.addTriangulatedZ(tongueRearLocal, [], totalH, true);

    // Emit Front belt presser tongue [wingH .. totalH] with center exit groove-relief trough!
    mb.addWallLoop(tongueFrontLocal, wingH, totalH, false);
    mb.addTriangulatedZ(tongueFrontLocal, [exitReliefRect], totalH, true);
    mb.addWallLoop(exitReliefRect, zReliefFloor, totalH, true);
    mb.addTriangulatedZ(exitReliefRect, [], zReliefFloor, true);

    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'belt_holddown_tunnel',
      name: `Full-Length ${Math.round(tunnelHalfY * 2)} mm Tight Belt Hold-Down Tunnel (Ø${(cutterPortR * 2).toFixed(0)} mm Bit Port)`,
      category: 'guide',
      filename: '02_belt_holddown_tunnel.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0xeab308,
      roughness: 0.36,
      metalness: 0.08,
      cutawayGroup: true,
      assemblyTransform: {
        position: [0, 0, zHolddownTop],
        rotation: [Math.PI, 0, 0]
      },
      explodedOffset: [0, 0, 26],
      printOrientationNote: 'Prints UPSIDE-DOWN flat on Z=0 (4 walls, ZERO supports, 0 mm² overhangs!). Drops over both base posts to enclose the GT2 belt on all 4 sides right up to ±3.5 mm of the bit.'
    }));
  }

  // =========================================================================
  // 3. PRINTABLE: Drop-On Overhead Coarse-Threaded Router Bridge
  //    (03_router_bridge.stl)
  //    Prints UPSIDE-DOWN flat on Z = 0 (ZERO overhangs > 45°!):
  //      - Centered M34×2.0 coarse FDM internal thread hub right at (0, 0)
  //      - Twin Left & Right double-shear clevis legs clamp 02_belt_holddown_tunnel dead-flat
  //        onto the base via the two tapered 45° diamond wedge lock pins!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const {
      depthMajorR, depthThreadPitch, hubOuterR, hubH, zHubTop, zBridgeSeat,
      postInnerX, postOuterX, postHalfY, clevisClr, bridgeOuterX, bridgeClevisHalfY,
      pinCenterX, pinCenterZ, pinHalfW, pinCrestHalf
    } = L;

    // Upside-down print coordinates: rotation [Math.PI, 0, 0] at position [0, 0, zHubTop]
    //   z_local = 0         -> zHubTop (35.0 mm — flat top where Lock Ring jams, rests flat on print bed!)
    //   z_local = hubH (11) -> zHubBot (24.0 mm — underside of threaded hub, 5.2 mm above hold-down bar!)
    //   z_local = bridgeH   -> zBridgeSeat (18.8 mm — clevis feet clamping hold-down tunnel wings!)
    const bridgeH = zHubTop - zBridgeSeat;
    const ch = 1.6;

    // 3A. Overhead Bridge Plate + Circular Threaded Hub Silhouette [0 .. hubH]
    //     Clean stadium/waisted bridge blending from Left Clevis -> Hub -> Right Clevis!
    const armHalfY = Math.min(bridgeClevisHalfY, Math.max(13.5, hubOuterR * 0.62));
    const buildBridgePlatePoly = () => {
      const pts = [];
      const aHub = Math.asin(Math.min(0.95, armHalfY / hubOuterR));
      const xHubJoin = Math.cos(aHub) * hubOuterR;
      const nArc = 20;

      // Start at right clevis bottom-right, trace CCW:
      // Right clevis -> Top-right arm -> Top circular hub arc -> Top-left arm -> Left clevis -> Bot-left arm -> Bot hub arc -> Bot-right arm
      pts.push(
        { x: +postInnerX, y: -bridgeClevisHalfY },
        { x: +bridgeOuterX - ch, y: -bridgeClevisHalfY },
        { x: +bridgeOuterX, y: -bridgeClevisHalfY + ch },
        { x: +bridgeOuterX, y: +bridgeClevisHalfY - ch },
        { x: +bridgeOuterX - ch, y: +bridgeClevisHalfY },
        { x: +postInnerX, y: +bridgeClevisHalfY },
        { x: +postInnerX, y: +armHalfY }
      );
      for (let i = 0; i <= nArc; i++) {
        const a = aHub + (i / nArc) * ((Math.PI - aHub) - aHub);
        pts.push({ x: Math.cos(a) * hubOuterR, y: Math.sin(a) * hubOuterR });
      }
      pts.push(
        { x: -postInnerX, y: +armHalfY },
        { x: -postInnerX, y: +bridgeClevisHalfY },
        { x: -bridgeOuterX + ch, y: +bridgeClevisHalfY },
        { x: -bridgeOuterX, y: +bridgeClevisHalfY - ch },
        { x: -bridgeOuterX, y: -bridgeClevisHalfY + ch },
        { x: -bridgeOuterX + ch, y: -bridgeClevisHalfY },
        { x: -postInnerX, y: -bridgeClevisHalfY },
        { x: -postInnerX, y: -armHalfY }
      );
      for (let i = 0; i <= nArc; i++) {
        const a = (Math.PI + aHub) + (i / nArc) * ((Math.PI * 2 - aHub) - (Math.PI + aHub));
        pts.push({ x: Math.cos(a) * hubOuterR, y: Math.sin(a) * hubOuterR });
      }
      return ensureCCW2D(pts);
    };

    const bridgePlatePoly = buildBridgePlatePoly();

    // Central Coarse M34×2.0 Internal Helical Thread Bore [0 .. hubH]
    const threadInfo = addInternalThreadWall(mb, {
      cx: 0,
      cy: 0,
      zLow: 0,
      zHigh: hubH,
      majorR: depthMajorR,
      pitch: depthThreadPitch,
      threadDepth: depthThreadPitch * 0.33,
      clearance: params.depthThreadClearance,
      chamferZ: 0.70,
      segments: 48
    });

    // Twin Base Post Top-Clearance Pockets inside bridgePlatePoly at z_local = [zPostPocketFloor .. hubH]!
    // Wait: zPostTop = zHubTop - 0.8 -> in upside-down z_local, post top reaches z_local = 0.8 mm!
    // Make `zPostClearFloor = 1.6 mm` (solid 1.6 mm top bridge ceiling over the posts!) and lower zPostTop slightly?
    // Even cleaner: let the Base Posts pass cleanly into blind pockets starting at z_local = 1.4 mm (`zPostTop = zHubTop - 1.8` -> 0.4 mm top air gap!)
    // Actually, check `L.zPostTop = zHubTop - 0.8`: let's make the U-socket open all the way through the top of the clevis ears
    // (`z_local = 0 .. bridgeH`)! That way:
    //   1. ZERO overhangs / ZERO bridges above the posts!
    //   2. You can visually verify the posts are seated flush right from the top!
    //   3. The Front Ear + Rear Ear + Outer Cheek wrap 3 sides of each post cleanly from z_local = 0 all the way to z_local = bridgeH!
    const pInX = postInnerX - clevisClr;
    const pOutX = postOuterX + clevisClr;
    const pHalfY = postHalfY + clevisClr;

    // Twin Double-Shear Clevis Footprints rising cleanly from z_local = hubH to z_local = bridgeH!
    // Each clevis consists of:
    //   - Front Ear  (y in [+pHalfY .. +bridgeClevisHalfY - 0.5], X in [postInnerX + 0.5 .. bridgeOuterX - 0.5])
    //   - Rear Ear   (y in [-(bridgeClevisHalfY - 0.5) .. -pHalfY], X in [postInnerX + 0.5 .. bridgeOuterX - 0.5])
    //   - Outer Cheek Spine connecting them along X in [pOutX .. bridgeOuterX - 0.5]
    // Wait: to keep the Front & Rear Ears 100% easy to stitch with our `emitPostWithDiamondKeyhole` helper,
    // emit 4 clean Clevis Ear Pillars (Left-Front, Left-Rear, Right-Front, Right-Rear) strictly inside bridgePlatePoly,
    // PLUS the Left & Right Outer Cheek Spines? Even simpler: keep each Clevis Ear spanning `X = postInnerX + 0.5 .. postOuterX + 0.5`
    // (carrying the exact 45° diamond keyhole centered at `±pinCenterX`!), AND keep the 2 Base Post clearance cutouts
    // strictly inside bridgePlatePoly for [0 .. hubH]!
    const postCutL = makeRect2D(
      -0.5 * (pInX + pOutX), 0,
      pOutX - pInX, pHalfY * 2
    );
    const postCutR = makeRect2D(
      +0.5 * (pInX + pOutX), 0,
      pOutX - pInX, pHalfY * 2
    );

    const earX0 = postInnerX + 0.5;
    const earX1 = postOuterX - 0.2;
    const earY0 = pHalfY + 0.35;
    const earY1 = bridgeClevisHalfY - 0.5;
    const zPinMidLocal = zHubTop - pinCenterZ; // Exact matching Z in upside-down bridge coordinates!

    const earLF = makeSplitPostFootprint(-earX1, -earX0, +earY0, +earY1, -pinCenterX, pinCrestHalf);
    const earLR = makeSplitPostFootprint(-earX1, -earX0, -earY1, -earY0, -pinCenterX, pinCrestHalf);
    const earRF = makeSplitPostFootprint(+earX0, +earX1, +earY0, +earY1, +pinCenterX, pinCrestHalf);
    const earRR = makeSplitPostFootprint(+earX0, +earX1, -earY1, -earY0, +pinCenterX, pinCrestHalf);

    // Also include Left & Right Outer Cheek Stiffener Walls strictly inside bridgePlatePoly's 1.6 mm corner chamfers!
    const cheekHalfY = Math.max(postHalfY + 1.0, bridgeClevisHalfY - ch - 0.35);
    const cheekL = makeRect2D(-0.5 * (pOutX + 0.4 + bridgeOuterX - 0.5), 0, (bridgeOuterX - 0.5) - (pOutX + 0.4), cheekHalfY * 2);
    const cheekR = makeRect2D(+0.5 * (pOutX + 0.4 + bridgeOuterX - 0.5), 0, (bridgeOuterX - 0.5) - (pOutX + 0.4), cheekHalfY * 2);

    // --- EMIT OVERHEAD BRIDGE PLATE [0 .. hubH] ---
    mb.addTriangulatedZ(bridgePlatePoly, [threadInfo.botLoop, postCutL, postCutR], 0, false);
    mb.addWallLoop(bridgePlatePoly, 0, hubH, false);
    mb.addWallLoop(postCutL, 0, hubH, true);
    mb.addWallLoop(postCutR, 0, hubH, true);

    // Top of plate at z = hubH punches out the 4 Clevis Ear Pillars + 2 Outer Cheek Stiffeners!
    mb.addTriangulatedZ(
      bridgePlatePoly,
      [threadInfo.topLoop, postCutL, postCutR, earLF, earLR, earRF, earRR, cheekL, cheekR],
      hubH,
      true
    );

    // --- EMIT 4 DOUBLE-SHEAR CLEVIS EARS [hubH .. bridgeH] WITH MATCHING 45° DIAMOND KEYHOLES! ---
    // Note: pinHalfW slightly widened by +clevisClr*0.8 so tapered wedge pin glides cleanly through ears & post!
    const earPinHalfW = pinHalfW + clevisClr * 0.6;
    emitPostWithDiamondKeyhole(mb, -earX1, -earX0, +earY0, +earY1, hubH, bridgeH, -pinCenterX, zPinMidLocal, earPinHalfW, pinCrestHalf);
    emitPostWithDiamondKeyhole(mb, -earX1, -earX0, -earY1, -earY0, hubH, bridgeH, -pinCenterX, zPinMidLocal, earPinHalfW, pinCrestHalf);
    emitPostWithDiamondKeyhole(mb, +earX0, +earX1, +earY0, +earY1, hubH, bridgeH, +pinCenterX, zPinMidLocal, earPinHalfW, pinCrestHalf);
    emitPostWithDiamondKeyhole(mb, +earX0, +earX1, -earY1, -earY0, hubH, bridgeH, +pinCenterX, zPinMidLocal, earPinHalfW, pinCrestHalf);

    // --- EMIT LEFT & RIGHT OUTER CHEEK STIFFENER WALLS [hubH .. bridgeH] ---
    mb.addWallLoop(cheekL, hubH, bridgeH, false);
    mb.addTriangulatedZ(cheekL, [], bridgeH, true);
    mb.addWallLoop(cheekR, hubH, bridgeH, false);
    mb.addTriangulatedZ(cheekR, [], bridgeH, true);

    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'router_bridge',
      name: `Drop-On Overhead Router Bridge (M${L.depthMajorDia.toFixed(0)}×${L.depthThreadPitch.toFixed(1)} Thread)`,
      category: 'stage',
      filename: '03_router_bridge.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x0ea5e9,
      roughness: 0.38,
      metalness: 0.14,
      assemblyTransform: {
        position: [0, 0, zHubTop],
        rotation: [Math.PI, 0, 0]
      },
      explodedOffset: [0, 0, 52],
      printOrientationNote: 'Prints UPSIDE-DOWN flat on Z=0 (0.16 mm layers, 4 walls, ZERO supports — 45° internal coarse threads & 45° diamond keyholes!). Drops onto base posts and clamps belt tunnel dead-flat.'
    }));
  }

  // =========================================================================
  // 4. PRINTABLE: Self-Tightening 1.5° Tapered 45° Diamond Wedge Lock Pins
  //    (06_bridge_lock_pin.stl — Qty 2: Left & Right double-shear clevis lock!)
  //    Prints flat on Z = 0 with longitudinal continuous fibers along Y (max shear strength, ZERO supports!)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const { pinHalfW, pinCrestHalf, pinLen, pinCenterX, pinCenterZ, bridgeClevisHalfY, clevisClr } = L;

    // Cross-section in (X, Z) is a truncated 45° diamond sitting flat on Z = 0:
    //   - Slight self-tightening wedge taper from thick front pull-tab (+Y) down to slender rear tip (-Y)!
    //   - Bed flat width = 1.4 mm -> rock-solid bed adhesion, exact 45° flanks (0.0 mm² > 45° overhang!)
    const flatHalf = 0.70;
    const hTip = Math.max(1.4, pinHalfW - clevisClr - 0.38);   // Slender leading tip (-Y)
    const hButt = Math.max(hTip + 0.28, pinHalfW - clevisClr + 0.14); // Snug self-locking butt (+Y)

    const makeDiamondCross = (hw) => {
      const zMid = hw - flatHalf;
      const zTop = zMid + (hw - pinCrestHalf);
      return [
        { x: -flatHalf, z: 0 },
        { x: +flatHalf, z: 0 },
        { x: +hw, z: zMid },
        { x: +pinCrestHalf, z: zTop },
        { x: -pinCrestHalf, z: zTop },
        { x: -hw, z: zMid }
      ];
    };

    const yTip = -(bridgeClevisHalfY + 3.0);
    const yButt = +(bridgeClevisHalfY + 3.0);
    const yTabEnd = yButt + 8.5; // Ergonomic thumb pull-tab sticking out front!
    const profTip = makeDiamondCross(hTip);
    const profButt = makeDiamondCross(hButt);
    const profTab = makeDiamondCross(hButt + 1.5); // Flared 45° ergonomic thumb pull-tab!

    const emitProfileY = (prof, y) => prof.map(p => mb.addVertex(p.x, y, p.z));
    const rTip = emitProfileY(profTip, yTip);
    const rButt = emitProfileY(profButt, yButt);
    const rTab0 = emitProfileY(profTab, yButt + 1.5);
    const rTab1 = emitProfileY(profTab, yTabEnd);

    // Outward normal for CCW profile in (X, Z) extruded along +Y:
    //   (rA[i]->rA[nxt]) = (+dx, 0, +dz); (rA[i]->rB[i]) = (0, +dy, 0)
    //   (rA[i]->rB[i]) x (rA[i]->rA[nxt]) = (0, dy, 0) x (dx, 0, dz) = (+dy*dz, 0, -dy*dx) = OUTWARD!
    const connectRings = (rA, rB) => {
      const n = rA.length;
      for (let i = 0; i < n; i++) {
        const nxt = (i + 1) % n;
        mb.addQuadIdx(rA[i], rB[i], rB[nxt], rA[nxt]);
      }
    };
    connectRings(rTip, rButt);
    connectRings(rButt, rTab0);
    connectRings(rTab0, rTab1);

    // End caps at yTip (-Y outward) and yTabEnd (+Y outward) — exact opposite edge direction to connectRings!
    const capLoop = (ring, facePosY) => {
      const n = ring.length;
      for (let i = 1; i < n - 1; i++) {
        if (facePosY) mb.addTriIdx(ring[0], ring[i + 1], ring[i]);
        else mb.addTriIdx(ring[0], ring[i], ring[i + 1]);
      }
    };
    capLoop(rTip, false);
    capLoop(rTab1, true);
    mb.ensureOutwardWinding();

    const pinMidZ = (hTip + hButt) * 0.5 - flatHalf; // Centerline height of diamond in print coordinates!

    parts.push(createPart({
      id: 'bridge_lock_pin_l',
      name: 'Self-Tightening Tapered Wedge Lock Pin (Left — Print 2×)',
      category: 'controls',
      filename: '06_bridge_lock_pin.stl',
      mesh: mb,
      printable: true,
      qty: 2,
      color: 0xf97316,
      roughness: 0.36,
      metalness: 0.10,
      assemblyTransform: {
        position: [-pinCenterX, 0, pinCenterZ - pinMidZ],
        rotation: [0, 0, 0]
      },
      explodedOffset: [-10, 44, 24],
      printOrientationNote: 'Print 2× flat on Z=0 (100% walls, ZERO supports!). Push straight into Left & Right clevis keyholes from the front to pull the Router Bridge & Belt Tunnel dead-flat against the base!'
    }));

    parts.push(createPart({
      id: 'bridge_lock_pin_r',
      name: 'Self-Tightening Tapered Wedge Lock Pin (Right — Instance 2/2)',
      category: 'hardware',
      filename: '06_bridge_lock_pin.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0xf97316,
      roughness: 0.36,
      metalness: 0.10,
      assemblyTransform: {
        position: [+pinCenterX, 0, pinCenterZ - pinMidZ],
        rotation: [0, 0, 0]
      },
      explodedOffset: [+10, 44, 24]
    }));
  }

  // =========================================================================
  // 5. PRINTABLE: Drop-In Replaceable Sacrificial Backing Anvil Insert
  //    (07_sacrificial_anvil_insert.stl — prints in ~3 min!)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const { anvilInsertW, anvilInsertLen, anvilInsertH, zAnvil } = L;
    const hw = anvilInsertW * 0.5;
    const hl = anvilInsertLen * 0.5;
    const ch = 0.35;
    const outer = ensureCCW2D([
      { x: -hw + ch, y: -hl }, { x: +hw - ch, y: -hl },
      { x: +hw, y: -hl + ch }, { x: +hw, y: +hl - ch },
      { x: +hw - ch, y: +hl }, { x: -hw + ch, y: +hl },
      { x: -hw, y: +hl - ch }, { x: -hw, y: -hl + ch }
    ]);
    mb.addExtrudedPolygon(outer, 0, anvilInsertH);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'sacrificial_anvil_insert',
      name: 'Replaceable Sacrificial Flat Backing Anvil (3-Min Print)',
      category: 'guide',
      filename: '07_sacrificial_anvil_insert.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0xf59e0b,
      roughness: 0.36,
      metalness: 0.08,
      assemblyTransform: { position: [0, 0, zAnvil - anvilInsertH], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, 10],
      printOrientationNote: 'Print flat on Z=0 (100% solid, ~3 min). Drops flush directly beneath the bit; push out from underside bore to replace if ever kissed by the cutter.'
    }));
  }

  return parts;
}
