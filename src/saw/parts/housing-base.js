/**
 * Housing Base: 100% Seamless Monolithic Waterproof Water Sump (zero side wall holes!),
 * Dry Rear Pedestal Chassis Deck (supporting C-Frame Spine & high-and-dry 775 Motor Cradle),
 * 1-Piece Removable Pull-Out Slotted Worktable, and Sump Drain Plug.
 */

import { ManifoldMeshBuilder } from '../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeCircle2D,
  makeRoundedRect2D,
  makeHex2D,
  makeSlot2D
} from '../../cad/geom2d.js';
import { addRevolveProfile } from '../../cad/primitives.js';
import { createPart } from '../../cad/part-contract.js';

export function buildHousingBase(params, kin) {
  const parts = [];

  // =========================================================================
  // 1. PRINTABLE: Seamless Zero-Hole Monolithic Water Sump & Rear Chassis Pedestal
  //    Because ALL belt pulleys mount from ABOVE on the unified C-Frame Spine whose lower jaw
  //    dips inside the tub, this sump has ZERO side shaft penetrations — impossible to leak!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();

    const xL = kin.sumpLeftOuterX;
    const xR = kin.sumpRightOuterX;
    const yFront = kin.sumpOuterMinY;
    const yRear = kin.rearChassisOuterY;

    // Wide workbench stabilizer foot flange (Z = 0 .. baseFloorZ)
    const footX0 = xL - 20.0;
    const footX1 = xR + 14.0;
    const footY0 = yFront - 6.0;
    const footY1 = yRear + 4.0;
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

    // Main outer chassis body (Z = baseFloorZ .. tableBottomZ)
    const bodyPoly = makeRoundedRect2D(
      0.5 * (xL + xR),
      0.5 * (yFront + yRear),
      xR - xL,
      yRear - yFront,
      5.0,
      5
    );

    // Unbroken 4-wall wet sump interior cavity (encloses bottom of ring blade, C-belt return, P1, P2, P3, & lower C-frame jaw!)
    const sumpCavityPoly = makeRoundedRect2D(
      0.5 * (kin.sumpInnerMinX + kin.sumpInnerMaxX),
      0.5 * (kin.sumpInnerMinY + kin.sumpInnerMaxY),
      kin.sumpInnerMaxX - kin.sumpInnerMinX,
      kin.sumpInnerMaxY - kin.sumpInnerMinY,
      4.0,
      4
    );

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
    const zBoltBot = zTop - 16.0;
    const zDeckNut = zTop - 3.8;

    const topCavities = hasWireBay ? [sumpCavityPoly, wireBayPoly] : [sumpCavityPoly];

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

    // Layer 1 [zFloor .. zTop]: Unbroken outer walls + seamless wet sump walls + rear wiring bay walls!
    mb.addWallLoop(bodyPoly, zFloor, zTop, false);
    mb.addWallLoop(sumpCavityPoly, zFloor, zTop, true);
    if (wireBayPoly) {
      mb.addWallLoop(wireBayPoly, zFloor, zTop, true);
    }

    // Blind stepped M4 bolt + captive hex nut sockets on the solid rear deck beams
    deckBoltHoles.forEach((h, i) => {
      const hex = deckNutHoles[i];
      mb.addTriangulatedZ(h, [], zBoltBot, true);
      mb.addWallLoop(h, zBoltBot, zDeckNut, true);
      mb.addTriangulatedZ(hex, [h], zDeckNut, true);
      mb.addWallLoop(hex, zDeckNut, zTop, true);
    });

    // Top deck cap at Z = tableBottomZ
    mb.addTriangulatedZ(bodyPoly, [...topCavities, ...deckNutHoles], zTop, true);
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
      printOrientationNote: 'Print flat on Z=0 (5 perimeters, 5 bottom layers, PETG/ASA). Zero side-wall holes anywhere below the waterline — 100% leak-free basin!'
    }));
  }

  // =========================================================================
  // 2. PRINTABLE: 1-Piece Removable Pull-Out Slotted Worktable
  //    Sits cleanly in front of the rear belt/blade column, with unbroken solid front edge
  //    and rear-open center blade slot so it slides straight forward off the blade!
  // =========================================================================
  {
    const tMinY = kin.tableMinY;
    const tMaxY = kin.tableMaxY;
    const slotHW = kin.tableSlotHalfW;
    const slotFrontY = kin.frontCutY - 6.0;
    const c = 8.0;

    const tableOuter = ensureCCW2D([
      { x: -kin.tableHalfW + c, y: tMinY },
      { x:  kin.tableHalfW - c, y: tMinY },
      { x:  kin.tableHalfW, y: tMinY + c },
      { x:  kin.tableHalfW, y: tMaxY - c },
      { x:  kin.tableHalfW - c, y: tMaxY },
      { x:  slotHW + 1.5, y: tMaxY },
      { x:  slotHW, y: tMaxY - 2.0 },
      { x:  slotHW, y: slotFrontY + 2.0 },
      { x:  slotHW - 1.2, y: slotFrontY },
      { x: -slotHW + 1.2, y: slotFrontY },
      { x: -slotHW, y: slotFrontY + 2.0 },
      { x: -slotHW, y: tMaxY - 2.0 },
      { x: -slotHW - 1.5, y: tMaxY },
      { x: -kin.tableHalfW + c, y: tMaxY },
      { x: -kin.tableHalfW, y: tMaxY - c },
      { x: -kin.tableHalfW, y: tMinY + c }
    ]);

    // Slurry water-return slots draining directly into the wet sump below
    const drainSlots = [];
    for (const sx of [-15.0, 15.0]) {
      drainSlots.push(makeSlot2D(sx, slotFrontY + 14, sx, Math.min(tMaxY - 14, slotFrontY + 46), 4.2, 8));
      if (tMaxY - (slotFrontY + 60) > 26) {
        drainSlots.push(makeSlot2D(sx, slotFrontY + 58, sx, tMaxY - 14, 4.2, 8));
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

    const tH = kin.tableThickness;
    const railH = 4.5;

    const mbTable = new ManifoldMeshBuilder();
    mbTable.addTriangulatedZ(railPoly, [], -railH, false);
    mbTable.addWallLoop(railPoly, -railH, 0, false);
    mbTable.addTriangulatedZ(tableOuter, [railPoly, ...drainSlots], 0, false);
    mbTable.addWallLoop(tableOuter, 0, tH, false);
    drainSlots.forEach(s => mbTable.addWallLoop(s, 0, tH, true));
    mbTable.addTriangulatedZ(tableOuter, drainSlots, tH, true);
    mbTable.ensureOutwardWinding();

    // Flip upside down for flat mirror-smooth print on Z = 0 (zero supports!)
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
      printOrientationNote: 'Pre-flipped upside down on Z=0 so the glass work surface prints smooth against PEI with zero supports. Pull straight forward to clean the sump.'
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
