/**
 * Housing Base: 100% Seamless Monolithic Waterproof Water Sump (zero side wall holes!),
 * Dry Rear Pedestal Chassis Deck (supporting C-Frame Spine & high-and-dry 775 Motor Cradle),
 * 1-Piece Removable Pull-Out Slotted Worktable, and Sump Drain Plug.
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

/**
 * Helper: Builds a CCW rounded rectangle [x0, x1] x [y0, y1] with exact collinear split vertices
 * inserted along the vertical left (x0) and right (x1) walls at each y in `splitYs` (sorted asc).
 * Also returns the corner arc arrays so upper notched rim sections match vertex-for-vertex!
 */
function buildSplitRoundedRect(x0, x1, y0, y1, radius, cornerSegs, splitYs = []) {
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

  const ysAsc = splitYs.filter(y => y > y0 + r + 0.05 && y < y1 - r - 0.05).sort((a, b) => a - b);
  const rightSplits = ysAsc.map(y => ({ x: x1, y }));
  const leftSplits = ysAsc.slice().reverse().map(y => ({ x: x0, y }));

  const poly = ensureCCW2D([
    ...br,
    ...rightSplits,
    ...tr,
    ...tl,
    ...leftSplits,
    ...bl
  ]);

  return { poly, br, tr, tl, bl };
}

export function buildHousingBase(params, kin) {
  const parts = [];

  // =========================================================================
  // 1. PRINTABLE: Seamless Zero-Hole Monolithic Water Sump & Rear Chassis Pedestal
  //    Because ALL belt pulleys mount from ABOVE on the unified C-Frame Spine whose lower jaw
  //    dips inside the tub, this sump has ZERO side shaft penetrations — impossible to leak!
  //    Includes flush 4.5 mm deep top-rim saddle notches (+60 mm above water!) locking the
  //    Under-Table Pinch-Bearing Bridge rigidly against both monolithic side walls!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();

    const xL = kin.sumpLeftOuterX;
    const xR = kin.sumpRightOuterX;
    const yFront = kin.sumpOuterMinY;
    const yRear = kin.rearChassisOuterY;
    const tol = params.slidingClearance;

    // Flush top-rim saddle notch bounds for Under-Table Pinch-Bearing Bridge
    const yNotchMin = kin.pinchLow.bridgeFrontY - tol;
    const yNotchMax = kin.pinchLow.bridgeBackY + tol;
    const splitYs = [yNotchMin, yNotchMax];

    // Wide workbench stabilizer foot flange (Z = 0 .. baseFloorZ)
    const footX0 = xL - 20.0;
    const footX1 = xR + 14.0;
    const footY0 = yFront - 4.5;
    const footY1 = yRear + 2.5;
    const baseFootPoly = makeRoundedRect2D(
      0.5 * (footX0 + footX1),
      0.5 * (footY0 + footY1),
      footX1 - footX0,
      footY1 - footY0,
      8.0,
      6
    );

    const footHoles = [
      makeCircle2D(footX0 + 10, footY0 + 12, kin.boltHoleR, 24),
      makeCircle2D(footX1 - 10, footY0 + 12, kin.boltHoleR, 24),
      makeCircle2D(footX0 + 10, footY1 - 12, kin.boltHoleR, 24),
      makeCircle2D(footX1 - 10, footY1 - 12, kin.boltHoleR, 24)
    ];

    // Main outer chassis body (Z = baseFloorZ .. zSaddle) with exact split vertices at yNotchMin/yNotchMax
    const bodyBuilt = buildSplitRoundedRect(xL, xR, yFront, yRear, 5.0, 5, splitYs);
    const bodyPoly = bodyBuilt.poly;

    // Unbroken 4-wall wet sump interior cavity with matching split vertices at yNotchMin/yNotchMax
    const sumpBuilt = buildSplitRoundedRect(
      kin.sumpInnerMinX, kin.sumpInnerMaxX,
      kin.sumpInnerMinY, kin.sumpInnerMaxY,
      4.0, 4, splitYs
    );
    const sumpCavityPoly = sumpBuilt.poly;

    // Upper rim polygons above zSaddle (Z = zSaddle .. zTop):
    //   1) Front U-wall (yFront .. yNotchMin)
    //   2) Rear U-wall + dry rear motor pedestal deck (yNotchMax .. yRear)
    const frontRimPoly = ensureCCW2D([
      ...bodyBuilt.br,
      { x: xR, y: yNotchMin },
      { x: kin.sumpInnerMaxX, y: yNotchMin },
      ...sumpBuilt.br.slice().reverse(),
      ...sumpBuilt.bl.slice().reverse(),
      { x: kin.sumpInnerMinX, y: yNotchMin },
      { x: xL, y: yNotchMin },
      ...bodyBuilt.bl
    ]);

    const rearDeckPoly = ensureCCW2D([
      { x: xR, y: yNotchMax },
      ...bodyBuilt.tr,
      ...bodyBuilt.tl,
      { x: xL, y: yNotchMax },
      { x: kin.sumpInnerMinX, y: yNotchMax },
      ...sumpBuilt.tl.slice().reverse(),
      ...sumpBuilt.tr.slice().reverse(),
      { x: kin.sumpInnerMaxX, y: yNotchMax }
    ]);

    // Exact upward-facing saddle floors at Z = zSaddle (matching split vertices 1-to-1!)
    const leftSaddleFloor = ensureCCW2D([
      { x: xL, y: yNotchMin },
      { x: kin.sumpInnerMinX, y: yNotchMin },
      { x: kin.sumpInnerMinX, y: yNotchMax },
      { x: xL, y: yNotchMax }
    ]);
    const rightSaddleFloor = ensureCCW2D([
      { x: kin.sumpInnerMaxX, y: yNotchMin },
      { x: xR, y: yNotchMin },
      { x: xR, y: yNotchMax },
      { x: kin.sumpInnerMaxX, y: yNotchMax }
    ]);

    // Dry rear hollow weight-saving / wiring cavity under the rear motor deck (strictly behind sumpRearWallOuterY!)
    // Leaves generous 14 mm solid front & rear bolt beams for the 4x M4 C-Frame Spine deck anchors!
    const wireMinX = xL + 10.0;
    const wireMaxX = xR - 10.0;
    const wireMinY = kin.cframeMountBolts[0].y + 9.0;
    const wireMaxY = kin.cframeMountBolts[2].y - 9.0;
    const hasWireBay = (wireMaxX - wireMinX) > 16.0 && (wireMaxY - wireMinY) > 16.0;
    const wireBayPoly = hasWireBay
      ? makeRoundedRect2D(
          0.5 * (wireMinX + wireMaxX),
          0.5 * (wireMinY + wireMaxY),
          wireMaxX - wireMinX,
          wireMaxY - wireMinY,
          4.0,
          4
        )
      : null;

    // Front-left sump floor drain port (clear of P1/P2 belt path)
    const drainX = kin.sumpInnerMinX + 10.5;
    const drainY = kin.sumpInnerMinY + 12.0;
    const drainHolePoly = makeCircle2D(drainX, drainY, 5.5, 32);

    // 4x M4 captive hex-nut deck sockets anchoring C-Frame Spine & Motor Cradle at Z = tableBottomZ
    const deckBoltHoles = kin.cframeMountBolts.map(b => makeCircle2D(b.x, b.y, kin.boltHoleR, 24));
    const deckNutHoles = kin.cframeMountBolts.map(b => makeHex2D(b.x, b.y, kin.boltHexAF));

    const z0 = 0;
    const zFloor = kin.baseFloorZ;
    const zTop = kin.tableBottomZ;
    const zSaddle = kin.pinchLow.saddleZ;
    const zBoltBot = zTop - 16.0;
    const zDeckNut = zTop - 3.8; // Strictly above zSaddle (zTop - 4.5)!

    // Layer 0 [0 .. zFloor]: Stabilizer foot flange + bench holes + sump drain hole
    mb.addTriangulatedZ(baseFootPoly, [...footHoles, drainHolePoly], z0, false);
    mb.addWallLoop(baseFootPoly, z0, zFloor, false);
    footHoles.forEach(h => mb.addWallLoop(h, z0, zFloor, true));
    mb.addWallLoop(drainHolePoly, z0, zFloor, true);

    // Top of Layer 0 outside bodyPoly + floors inside cavities
    mb.addTriangulatedZ(baseFootPoly, [bodyPoly, ...footHoles], zFloor, true);
    mb.addTriangulatedZ(sumpCavityPoly, [drainHolePoly], zFloor, true);
    if (wireBayPoly) {
      mb.addTriangulatedZ(wireBayPoly, [], zFloor, true);
    }

    // Layer 1a [zFloor .. zSaddle]: Unbroken 4-wall seamless waterproof sump + rear pedestal
    mb.addWallLoop(bodyPoly, zFloor, zSaddle, false);
    mb.addWallLoop(sumpCavityPoly, zFloor, zSaddle, true);
    if (wireBayPoly) {
      mb.addWallLoop(wireBayPoly, zFloor, zSaddle, true);
    }

    // Horizontal saddle floors at Z = zSaddle (left & right notches for under-table pinch bridge!)
    mb.addTriangulatedZ(leftSaddleFloor, [], zSaddle, true);
    mb.addTriangulatedZ(rightSaddleFloor, [], zSaddle, true);

    // Layer 1b [zSaddle .. zTop]: Notched front rim + rear deck rim
    mb.addWallLoop(frontRimPoly, zSaddle, zTop, false);
    mb.addWallLoop(rearDeckPoly, zSaddle, zTop, false);
    if (wireBayPoly) {
      mb.addWallLoop(wireBayPoly, zSaddle, zTop, true);
    }

    // Blind stepped M4 bolt + captive hex nut sockets on the solid rear deck beams
    deckBoltHoles.forEach((h, i) => {
      const hex = deckNutHoles[i];
      mb.addTriangulatedZ(h, [], zBoltBot, true);
      mb.addWallLoop(h, zBoltBot, zDeckNut, true);
      mb.addTriangulatedZ(hex, [h], zDeckNut, true);
      mb.addWallLoop(hex, zDeckNut, zTop, true);
    });

    // Top deck caps at Z = tableBottomZ
    mb.addTriangulatedZ(frontRimPoly, [], zTop, true);
    const rearDeckHoles = wireBayPoly ? [wireBayPoly, ...deckNutHoles] : [...deckNutHoles];
    mb.addTriangulatedZ(rearDeckPoly, rearDeckHoles, zTop, true);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'housing_sump_base',
      name: 'Seamless Waterproof Sump & Chassis Base',
      category: 'chassis',
      filename: '01_water_sump_base.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x475569,
      roughness: 0.48,
      metalness: 0.12,
      cutawayGroup: true,
      assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, -34],
      printOrientationNote: 'Print flat on Z=0 (5 perimeters, 5 bottom layers, PETG/ASA). Zero holes below the waterline + flush top-rim saddle notches locking the Under-Table Pinch-Bearing Bridge!'
    }));
  }

  // =========================================================================
  // 2. PRINTABLE: 1-Piece Removable Pull-Out Slotted Worktable
  //    Sits cleanly in front of the rear belt/blade column, with unbroken solid front edge,
  //    rear-open center blade slot, AND zero-overhang stepped underside pocket for the
  //    snap-in Zero-Clearance Throat Insert (16_worktable_throat_insert.stl)!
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
    const zStep = ti.stepZ;
    const tH = kin.tableThickness;

    // Lower layer (z = 0..zStep, table underside -> faces UP when flipped to print!):
    // Wide stepped brim pocket around frontCutY
    const tableBotOuter = ensureCCW2D([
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

    // Upper layer (z = zStep..tH, top glass work surface -> prints flat on PEI at Z=0!):
    // Narrower insert opening with exact collinear split vertices at (±slotHW, outY1)!
    const tableTopOuter = ensureCCW2D([
      { x: -kin.tableHalfW + c, y: tMinY },
      { x:  kin.tableHalfW - c, y: tMinY },
      { x:  kin.tableHalfW, y: tMinY + c },
      { x:  kin.tableHalfW, y: tMaxY - c },
      { x:  kin.tableHalfW - c, y: tMaxY },
      { x:  slotHW + 1.5, y: tMaxY },
      { x:  slotHW, y: tMaxY - 2.0 },
      { x:  slotHW, y: outY1 },
      { x:  slotHW, y: inY1 },
      { x:  inHW, y: inY1 },
      { x:  inHW, y: inY0 },
      { x: -inHW, y: inY0 },
      { x: -inHW, y: inY1 },
      { x: -slotHW, y: inY1 },
      { x: -slotHW, y: outY1 },
      { x: -slotHW, y: tMaxY - 2.0 },
      { x: -slotHW - 1.5, y: tMaxY },
      { x: -kin.tableHalfW + c, y: tMaxY },
      { x: -kin.tableHalfW, y: tMaxY - c },
      { x: -kin.tableHalfW, y: tMinY + c }
    ]);

    // Exact horizontal step ledge at z = zStep (downward in assembled space = UP when flipped to print -> ZERO overhangs!)
    const pocketLedgePoly = ensureCCW2D([
      { x:  slotHW, y: outY1 },
      { x:  outHW, y: outY1 },
      { x:  outHW, y: outY0 },
      { x: -outHW, y: outY0 },
      { x: -outHW, y: outY1 },
      { x: -slotHW, y: outY1 },
      { x: -slotHW, y: inY1 },
      { x: -inHW, y: inY1 },
      { x: -inHW, y: inY0 },
      { x:  inHW, y: inY0 },
      { x:  inHW, y: inY1 },
      { x:  slotHW, y: inY1 }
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

    // Underside U-shaped locating skirt hugging the outside of the sump left/front/right walls
    const tol = params.slidingClearance;
    const railInnerL = kin.sumpLeftOuterX - tol;
    const railInnerR = kin.sumpRightOuterX + tol;
    const railInnerF = kin.sumpOuterMinY - tol;
    const railW = 6.0;
    const railOuterL = Math.max(-kin.tableHalfW + 6.0, railInnerL - railW);
    const railOuterR = Math.min(kin.tableHalfW - 6.0, railInnerR + railW);
    const railOuterF = Math.max(tMinY + 3.0, railInnerF - railW);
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

    const railH = 4.5;

    const mbTable = new ManifoldMeshBuilder();
    mbTable.addTriangulatedZ(railPoly, [], -railH, false);
    mbTable.addWallLoop(railPoly, -railH, 0, false);
    mbTable.addTriangulatedZ(tableBotOuter, [railPoly, ...drainSlots], 0, false);
    mbTable.addWallLoop(tableBotOuter, 0, zStep, false);
    mbTable.addTriangulatedZ(pocketLedgePoly, [], zStep, false);
    mbTable.addWallLoop(tableTopOuter, zStep, tH, false);
    drainSlots.forEach(s => mbTable.addWallLoop(s, 0, tH, true));
    mbTable.addTriangulatedZ(tableTopOuter, drainSlots, tH, true);
    mbTable.ensureOutwardWinding();

    // Flip upside down for flat mirror-smooth print on Z = 0 (zero overhangs, zero supports!)
    mbTable.rotateY(Math.PI);
    mbTable.translate(0, 0, tH);

    parts.push(createPart({
      id: 'removable_worktable',
      name: 'Removable Pull-Out Slotted Worktable',
      category: 'table',
      filename: '02_removable_worktable.stl',
      mesh: mbTable,
      printable: true,
      qty: 1,
      color: 0x64748b,
      roughness: 0.34,
      metalness: 0.16,
      cutawayGroup: true,
      assemblyTransform: {
        position: [0, 0, kin.tableTopZ],
        rotation: [0, Math.PI, 0]
      },
      explodedOffset: [0, -86, 28],
      printOrientationNote: 'Pre-flipped upside down on Z=0 so the glass work surface prints mirror-smooth against PEI with ZERO supports. Includes stepped pocket for 16_worktable_throat_insert.stl!'
    }));
  }

  // =========================================================================
  // 3. PRINTABLE: Water Sump Drain Plug (Ø11 mm with O-ring groove)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const plugR = 5.42;
    const capR = 9.0;
    addRevolveProfile(mb, [
      { r: 0, z: 0 },
      { r: capR - 0.8, z: 0 },
      { r: capR, z: 0.8 },
      { r: capR, z: 3.0 },
      { r: plugR, z: 3.4 },
      { r: plugR, z: 5.5 },
      { r: plugR - 1.1, z: 6.2 },
      { r: plugR - 1.1, z: 7.8 },
      { r: plugR, z: 8.4 },
      { r: plugR - 0.7, z: 10.5 },
      { r: 0, z: 10.5 }
    ], { segments: 36, closedLoop: false });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    const drainX = kin.sumpInnerMinX + 10.5;
    const drainY = kin.sumpInnerMinY + 12.0;

    parts.push(createPart({
      id: 'sump_drain_plug',
      name: 'Water Sump Drain Plug (Ø11 mm)',
      category: 'chassis',
      filename: '13_sump_drain_plug.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0xf59e0b,
      roughness: 0.42,
      metalness: 0.1,
      assemblyTransform: {
        position: [drainX, drainY, -3.0],
        rotation: [0, 0, 0]
      },
      explodedOffset: [0, -10, -52],
      printOrientationNote: 'Print flat on Z=0 (TPU 95A recommended, or PETG + 10×1.5 mm O-ring).'
    }));
  }

  return parts;
}
