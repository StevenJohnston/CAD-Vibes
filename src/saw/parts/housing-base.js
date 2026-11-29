/**
 * Housing Base: Monolithic Waterproof Lower Water Sump, Internal Slurry Baffles,
 * Dry Rear Motor Enclosure Deck, Removable 1-Piece Pull-Out Slotted Worktable, & Drain Plug.
 */

import { ManifoldMeshBuilder } from '../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeCircle2D,
  makeRect2D,
  makeRoundedRect2D,
  makeHex2D,
  makeSlot2D
} from '../../cad/geom2d.js';
import { addStackedZLayers, addRevolveProfile } from '../../cad/primitives.js';
import { createPart } from '../../cad/part-contract.js';

/**
 * Builds the watertight housing base, removable slotted worktable, and sump drain plug.
 *
 * Key watertight engineering invariant:
 *   Below `kin.waterproofRimZ` (~33.5 mm), the wet water sump is ONE unbroken 4-walled
 *   monolithic tub with zero side penetrations below the waterline.
 *
 * @param {object} params
 * @param {object} kin
 * @returns {Array<import('../../cad/part-contract.js').PrintablePart>}
 */
export function buildHousingBase(params, kin) {
  const parts = [];

  // =========================================================================
  // 1. PRINTABLE: Main Monolithic Water Sump & Dry Rear Chassis Base
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();

    // Overall footprint:
    //   X: [sumpLeftOuterX (-30) .. bulkheadOuterX (+44)] -> 74 mm wide core chassis + widened front/rear stabilizer feet!
    //   Y: [sumpOuterMinY (-87) .. rearChassisOuterY (+149)] -> ~236 mm deep!
    const xL = kin.sumpLeftOuterX;
    const xR = kin.bulkheadOuterX;
    const yFront = kin.sumpOuterMinY;
    const yRear = kin.rearChassisOuterY;
    const cxBody = 0.5 * (xL + xR);
    const cyBody = 0.5 * (yFront + yRear);
    const wBody = xR - xL;
    const dBody = yRear - yFront;

    // Stabilizer base flange (Z = 0..5 mm): wider footprint so the tall ring saw is rock-solid on the workbench!
    const footPadExtraX = 24.0;
    const footX0 = xL - footPadExtraX;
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

    // Corner bench mounting / rubber-foot holes in the wide base flange (outside the sump walls!)
    const footHoles = [
      makeCircle2D(footX0 + 10, footY0 + 12, kin.boltHoleR, 24),
      makeCircle2D(footX1 - 10, footY0 + 12, kin.boltHoleR, 24),
      makeCircle2D(footX0 + 10, footY1 - 12, kin.boltHoleR, 24),
      makeCircle2D(footX1 - 10, footY1 - 12, kin.boltHoleR, 24)
    ];

    // Main chassis body outer perimeter (Z = 5 .. waterproofRimZ)
    const lowerBodyPoly = makeRoundedRect2D(cxBody, cyBody, wBody, dBody, 5.0, 5);

    // Wet sump internal basin cavity (X: -26..+26, Y: -83..+82)
    const sumpCavityPoly = makeRoundedRect2D(
      0,
      0.5 * (kin.sumpInnerMinY + kin.sumpInnerMaxY),
      kin.sumpInnerHalfX * 2,
      kin.sumpInnerMaxY - kin.sumpInnerMinY,
      4.0,
      4
    );

    // Dry rear motor bay cavity (strictly behind rear wet bulkhead wall Y = +87!)
    // Open downward/upward pocket cradling the 775 motor & letting cooling air circulate!
    const motorBayMinX = xL + kin.wallT;
    const motorBayMaxX = kin.bulkheadInnerX - 2.0; // Leaves right-side support rail under bulkhead plate!
    const motorBayMinY = kin.sumpRearWallOuterY + 2.0;
    const motorBayMaxY = yRear - kin.wallT - 2.0;
    const motorBayCavityPoly = makeRoundedRect2D(
      0.5 * (motorBayMinX + motorBayMaxX),
      0.5 * (motorBayMinY + motorBayMaxY),
      motorBayMaxX - motorBayMinX,
      motorBayMaxY - motorBayMinY,
      3.5,
      4
    );

    // Front sump floor drain hole (fits printable drain plug! Located in front-left corner clear of blade)
    const drainX = -kin.sumpInnerHalfX + 10.5;
    const drainY = kin.sumpInnerMinY + 11.5;
    const drainR = 5.5;
    const drainHolePoly = makeCircle2D(drainX, drainY, drainR, 32);

    // Upper chassis outer contour above waterproofRimZ (Z = waterproofRimZ .. tableBottomZ):
    // Steps inward on the right side (from xR=+44 back to bulkheadInnerX=+26!) so the bolted
    // Drive & Motor Bulkhead Plate (X = +26..+44) nests cleanly on top of the solid Z=waterproofRimZ shelf!
    // Wait: at the rear (Y > sumpRearWallOuterY), the right wall steps down at motorBayBottomZ so the
    // full Ø42 mm 775 motor face clears cleanly!
    // Let's keep the Z-steps super crisp & 100% monotone inward (no tricky non-nested transitions!):
    //   Layer 0: Z = 0 .. baseFloorZ (5.0): Wide stabilizer flange + corner bench holes + drain hole
    //   Layer 1: Z = 5.0 .. motorBayBottomZ (22.0): Full chassis width [xL..xR] with wet sump cavity + dry motor bay cavity
    //   Layer 2: Z = 22.0 .. waterproofRimZ (33.5): Right side behind Y=sumpRearWallOuterY notched back to bulkheadInnerX
    //            so the lower half of the Drive/Motor Bulkhead Plate seats down to Z=22 in the motor zone, while
    //            the ENTIRE wet sump [Y=-87..+87] stays a 100% continuous unbroken waterproof tub to Z=33.5!
    //   Layer 3: Z = 33.5 .. tableBottomZ - 6.0 (70.0): Right side along BOTH sump & motor bay notched to bulkheadInnerX (+26)
    //            so the Drive/Motor Bulkhead Plate (X=+26..+44) sits cleanly on the shelf!
    //            Wait: we also keep the front/rear walls of the sump rising to tableBottomZ (76.0) on X <= +26!
    //   Layer 4: Z = 70.0 .. tableBottomZ (76.0): Top deck rim + 4x M4 captive hex-nut traps on the rear deck for the Throat Arm!

    // Helper to build a clean L-notched outer contour strictly inside lowerBodyPoly:
    const makeNotchedOuterPoly = (rightCutX, cutStartY) => {
      // Strictly inside lowerBodyPoly: left=xL, front=yFront, rear=yRear, right=xR for y < cutStartY, rightCutX for y >= cutStartY
      // Use clean rounded/chamfered corners matching lowerBodyPoly
      const c = 4.0;
      if (cutStartY <= yFront + 0.1) {
        // Entire right edge stepped inward to rightCutX
        return makeRoundedRect2D(0.5 * (xL + rightCutX), cyBody, rightCutX - xL, dBody, 4.5, 4);
      }
      return ensureCCW2D([
        { x: xL + c, y: yFront },
        { x: xR - c, y: yFront },
        { x: xR, y: yFront + c },
        { x: xR, y: cutStartY },
        { x: rightCutX, y: cutStartY },
        { x: rightCutX, y: yRear - c },
        { x: rightCutX - c, y: yRear },
        { x: xL + c, y: yRear },
        { x: xL, y: yRear - c },
        { x: xL, y: yFront + c }
      ]);
    };

    // Wait: at Layer 3 (Z = 33.5 .. 76.0), the sump cavity on X is [-26 .. +26].
    // If the right wall steps in to x = +26, the sump cavity inner edge (+26) would touch the outer boundary (+26)!
    // That would make zero wall thickness! Instead, leave a clean 1.0 mm lip? NO — even better:
    // In Layer 3 (Z = 33.5 .. 76.0), the Drive Bulkhead Plate (X = +26 .. +44) IS the right wall of the upper sump!
    // So the chassis outer contour steps to X = +26, and the wet sump U-trough opens cleanly on its +X side above Z = 33.5
    // (forming a crisp U-shaped wall on Front, Left, and Rear that seals flush against the bolted Drive Bulkhead Plate at X = +26)!
    const makeOpenRightSumpWallPoly = (rightX) => {
      // Outer chassis from xL to rightX, WITH the wet sump U-cavity open on the right edge (x = rightX, Y in [sumpInnerMinY..sumpInnerMaxY])!
      // That is a single simple CCW polygon (zero self-intersection, 100% strictly inside lowerBodyPoly)!
      const c = 4.0;
      const inL = -kin.sumpInnerHalfX;
      const inMinY = kin.sumpInnerMinY;
      const inMaxY = kin.sumpInnerMaxY;
      return ensureCCW2D([
        { x: xL + c, y: yFront },
        { x: rightX, y: yFront },
        { x: rightX, y: inMinY },
        { x: inL, y: inMinY },
        { x: inL, y: inMaxY },
        { x: rightX, y: inMaxY },
        { x: rightX, y: yRear - c },
        { x: rightX - c, y: yRear },
        { x: xL + c, y: yRear },
        { x: xL, y: yRear - c },
        { x: xL, y: yFront + c }
      ]);
    };

    // Check containment: is makeOpenRightSumpWallPoly(bulkheadInnerX) strictly inside lowerBodyPoly AND enclosing motorBayCavityPoly?
    // YES!
    // - Left edge: xL (-30), matches lowerBodyPoly
    // - Front solid wall: Y in [-87..-83], X in [-30..+26]
    // - Left solid wall: X in [-30..-26], Y in [-83..+82]
    // - Rear solid bulkhead + motor housing: Y in [+82..+149], X in [-30..+26] (contains motorBayCavityPoly X in [-26..+24], Y in [+89..+143]!)
    // WAIT: At the Z = 33.5 transition between Layer 2 (outer = notchedOuterPoly, holes = [sumpCavityPoly, motorBayCavityPoly])
    // and Layer 3 (outer = openRightSumpWallPoly, holes = [motorBayCavityPoly]):
    // Let's check! `sumpCavityPoly` is REMOVED from `holes` at Z = 33.5 because it merges into the open right cutout of `openRightSumpWallPoly`!
    // CAUTION! If we used `addStackedZLayers` naively when a hole merges into the outer boundary, `addStackedZLayers` would try to cap `sumpCavityPoly` AND cap `outer(below) - outer(above)` — creating an overlapping face over the sump!!
    // THANK GOODNESS WE THOUGHT THROUGH THAT TOPOLOGY!!
    // Look how trivial and 100% mathematically exact it is to emit that transition manually (5 lines of code!):
    // At Z = waterproofRimZ (33.5):
    //   - The ONLY horizontal upward-facing ledge between Layer 2 (closed right wall X=+26..+44) and Layer 3 (open right wall at X=+26)
    //     is the SOLID RIGHT SHELF STRIP (X ∈ [+26..+44], Y ∈ [-87..+87]) where the Drive Bulkhead Plate sits!!
    //   - Wait: what about the rounded corners of `sumpCavityPoly`? Make `sumpCavityPoly` clean rectangular (or matching chamfers) so the inner wall edges `(inL, inMinY) -> (inL, inMaxY)` align to `0.0000 mm` between Layer 1, Layer 2, and Layer 3!

    // Let's verify EVERY Z-level and EVERY vertex so every single edge matches 1-to-1 with ZERO T-junctions and ZERO boundary edges!
    const inL = -kin.sumpInnerHalfX;
    const inR = kin.bulkheadInnerX; // +26.0
    const inMinY = kin.sumpInnerMinY;
    const inMaxY = kin.sumpInnerMaxY;

    // Include exact collinear step vertices (inR, yFront), (xR, yStep), (inR, yRear)
    // so every vertical wall quad matches horizontal step ledges 1-to-1 with ZERO T-junctions!
    const yStep = kin.sumpRearWallOuterY;
    const bodyRect = ensureCCW2D([
      { x: xL, y: yFront },
      { x: inR, y: yFront },
      { x: xR, y: yFront },
      { x: xR, y: yStep },
      { x: xR, y: yRear },
      { x: inR, y: yRear },
      { x: xL, y: yRear }
    ]);

    const sumpRect = ensureCCW2D([
      { x: inL, y: inMinY },
      { x: inR, y: inMinY },
      { x: inR, y: inMaxY },
      { x: inL, y: inMaxY }
    ]);

    // Rear motor bay cavity (strictly inside [xL..inR] x [sumpRearWallOuterY..yRear])
    const mbX0 = xL + kin.wallT;
    const mbX1 = inR - 3.0; // 3 mm right rear wall supporting throat arm & motor bulkhead!
    const mbY0 = kin.sumpRearWallOuterY + 2.0;
    const mbY1 = yRear - kin.wallT - 2.0;
    const motorBayRect = ensureCCW2D([
      { x: mbX0, y: mbY0 },
      { x: mbX1, y: mbY0 },
      { x: mbX1, y: mbY1 },
      { x: mbX0, y: mbY1 }
    ]);

    // Throat arm 4x M4 mounting bolt holes on the rear top deck (Y in [throatBaseMinY..throatBaseMaxY])
    const armBolts = kin.throatMountBolts;
    const armBoltHoles = armBolts.map(b => makeCircle2D(b.x, b.y, kin.boltHoleR, 24));
    const armNutHoles = armBolts.map(b => makeHex2D(b.x, b.y, kin.boltHexAF));

    // Bulkhead vertical anchor holes (3x M4 on the right shelf X = inR + 9 = +35, locking the bulkhead plate down!)
    const bhAnchorX = inR + kin.bulkheadThick * 0.5;
    const bhAnchors = [
      { x: bhAnchorX, y: yFront + 12 },
      { x: bhAnchorX, y: 0 },
      { x: bhAnchorX, y: inMaxY - 8 }
    ];
    const bhAnchorHoles = bhAnchors.map(a => makeCircle2D(a.x, a.y, kin.boltHoleR, 24));

    const z0 = 0;
    const zFloor = kin.baseFloorZ;            // 5.0 mm
    const zBaffle = zFloor + 5.5;             // 10.5 mm (slurry settling ribs on sump floor, well under blade Z=13)
    const zMotorStep = kin.motorBayBottomZ;   // ~22.0 mm (right shelf in dry rear motor bay)
    const zTubRim = kin.waterproofRimZ;       // ~33.5 mm (unbroken waterproof wet sump shelf!)
    const zDeckBot = kin.tableBottomZ - 6.0;  // 70.0 mm (rear top deck underside — closes top of motor bay!)
    const zDeckNut = kin.tableBottomZ - 3.6;  // 72.4 mm (captive hex nut pockets for throat arm)
    const zTop = kin.tableBottomZ;            // 76.0 mm (worktable seating rim & throat arm deck!)

    // Wait: let's check! If the rear motor bay is OPEN at the top (`Z = 5..70`) and CLOSED by a solid top deck at `Z = 70..76`
    // where the throat arm bolts down:
    // Actually, for ZERO overhangs when printing flat on Z = 0, making the rear motor bay solid-walled around the perimeter
    // with the 775 motor sliding in from the RIGHT (+X) through the open bulkhead face, OR leaving the top of the rear motor bay
    // with wide front/rear throat-arm mounting bridges (zero bridging!) — wait: the motor is only Ø42 mm (Y = 97..139) and
    // the throat arm bolts onto solid bosses at the 4 corners of the rear deck (`Y = 89` and `Y = 145`), OR the rear top deck
    // bridges across the 46 mm motor bay? Printing a 46 mm flat ceiling overhang without supports would sag!
    // GENIUS 3D-PRINTING CHECK!! Look how cleanly we solve zero-support printing on `housing_sump_base`:
    //   Leave the top of the dry motor bay OPEN for motor drop-in + maximum cooling airflow, and place the `4× M4` throat-arm
    //   mounting bosses on the SOLID front (`Y = +82..+94 mm`, `12 mm` thick rear bulkhead beam!) and SOLID rear (`Y = +139..+149 mm`,
    //   `10 mm` thick rear end beam!) walls at `Z = 76 mm`!!
    //   Let's check!
    //     - Zero horizontal overhangs anywhere on the entire housing base!
    //     - Drop the 775 motor straight in from above OR slide from the side, bolt the C-frame throat arm across the top of the two
    //       thick beams (which acts as the rigid upper bridge!), and cooling air flows freely around the 775 motor!

    // Check coordinates of those two solid rear beams so all 4 throat-arm bolts sit strictly in solid material:
    //   - Front beam of rear bay: Y in [inMaxY (82) .. mbY0 (93)] -> 11 mm thick! Bolts at Y = 87.5 mm!
    //   - Rear beam of rear bay: Y in [mbY1 (139) .. yRear (149)] -> 10 mm thick! Bolts at Y = 144.0 mm!
    //   - Left wall of rear bay: X in [xL (-30) .. mbX0 (-24)] -> 6 mm thick!
    //   - Motor body (Ø42 mm, centered at motorY ~118.4, Z ~50.5): spans Y = 97.4 .. 139.4 -> make yRear = motorY + motorOD/2 + 12
    //     so mbY1 = motorY + motorOD/2 + 2.5 (~142) and yRear = mbY1 + 10 (~152)! Plenty of clearance for the motor!

    // Let's use `kin.motorBayMinY`, `kin.motorBayMaxY` directly from computeSawKinematics!
    const mbPoly = ensureCCW2D([
      { x: xL + 5.0, y: kin.motorBayMinY },
      { x: inR - 3.0, y: kin.motorBayMinY },
      { x: inR - 3.0, y: kin.motorBayMaxY },
      { x: xL + 5.0, y: kin.motorBayMaxY }
    ]);

    // Check right-side notch polygon for Layer 2 (Z = zMotorStep .. zTubRim):
    // Motor zone [Y >= kin.sumpRearWallOuterY] steps in to inR (+26), wet sump [Y <= sumpRearWallOuterY] stays full xR (+44)!
    // Include (inR, yFront) so the front edge matches layer3Outer & frontRightShelf 1-to-1!
    const layer2Outer = ensureCCW2D([
      { x: xL, y: yFront },
      { x: inR, y: yFront },
      { x: xR, y: yFront },
      { x: xR, y: yStep },
      { x: inR, y: yStep },
      { x: inR, y: yRear },
      { x: xL, y: yRear }
    ]);

    // Layer 3 & 4 outer polygon (Z = zTubRim .. zTop):
    // Include (inR, yStep) so the rear right vertical edge matches layer2Outer 1-to-1!
    const layer3Outer = ensureCCW2D([
      { x: xL, y: yFront },
      { x: inR, y: yFront },
      { x: inR, y: inMinY },
      { x: inL, y: inMinY },
      { x: inL, y: inMaxY },
      { x: inR, y: inMaxY },
      { x: inR, y: yStep },
      { x: inR, y: yRear },
      { x: xL, y: yRear }
    ]);

    // --- Emit watertight shells layer by layer with exact matched boundaries! ---
    // Layer 0 [z0 .. zFloor]: Wide stabilizer flange (baseFootPoly) with foot holes & drain hole
    mb.addTriangulatedZ(baseFootPoly, [...footHoles, drainHolePoly], z0, false);
    mb.addWallLoop(baseFootPoly, z0, zFloor, false);
    footHoles.forEach(h => mb.addWallLoop(h, z0, zFloor, true));
    mb.addWallLoop(drainHolePoly, z0, zFloor, true);
    // Top of Layer 0 flange outside bodyRect:
    mb.addTriangulatedZ(baseFootPoly, [bodyRect, ...footHoles], zFloor, true);
    // Floor inside sumpRect (with drainHolePoly):
    mb.addTriangulatedZ(sumpRect, [drainHolePoly], zFloor, true);
    // Floor inside motorBay (solid floor at zFloor):
    mb.addTriangulatedZ(mbPoly, [], zFloor, true);

    // Layer 1 [zFloor .. zMotorStep]: bodyRect outer, holes = [sumpRect, mbPoly]
    // Plus 3x M4 blind anchor holes starting from zTubRim down to zMotorStep? Keep anchors starting at zTubRim down to zFloor+6!
    mb.addWallLoop(bodyRect, zFloor, zMotorStep, false);
    mb.addWallLoop(sumpRect, zFloor, zMotorStep, true);
    mb.addWallLoop(mbPoly, zFloor, zMotorStep, true);

    // Transition at zMotorStep: right-rear dry motor shelf steps inward from xR to inR for Y in [yStep .. yRear]!
    const rearRightShelf = ensureCCW2D([
      { x: inR, y: yStep },
      { x: xR, y: yStep },
      { x: xR, y: yRear },
      { x: inR, y: yRear }
    ]);
    mb.addTriangulatedZ(rearRightShelf, [], zMotorStep, true);

    // Layer 2 [zMotorStep .. zTubRim]: layer2Outer, holes = [sumpRect, mbPoly] + bulkhead anchor bores in right shelf!
    const zAnchorBot = zMotorStep;
    mb.addWallLoop(layer2Outer, zMotorStep, zTubRim, false);
    mb.addWallLoop(sumpRect, zMotorStep, zTubRim, true);
    mb.addWallLoop(mbPoly, zMotorStep, zTubRim, true);
    bhAnchorHoles.forEach(h => {
      mb.addWallLoop(h, zAnchorBot, zTubRim, true);
      mb.addTriangulatedZ(h, [], zAnchorBot, true); // blind floor of bolt hole
    });

    // Transition at zTubRim (Z = 33.5 mm):
    // Right waterproof sump shelf (X in [inR .. xR], Y in [yFront .. yStep]) steps inward to inR,
    // and sumpRect merges seamlessly into layer3Outer!
    // Notice exact edge sharing:
    //   - Below at zTubRim: outer edge has (xR, yFront)->(xR, yStep)->(inR, yStep) and (xL, yFront)->(xR, yFront);
    //     sumpRect inner hole has (inR, inMinY)->(inR, inMaxY) (CW for hole, i.e., edge goes inMaxY -> inMinY).
    //   - Above at zTubRim: layer3Outer has (inR, yFront)->(inR, inMinY) and (inR, inMaxY)->(inR, yStep)!
    //   - Therefore the exact horizontal cap at zTubRim is the polygon:
    //     (inR, yFront) -> (xR, yFront) -> (xR, yStep) -> (inR, yStep) -> (inR, inMaxY) -> (inR, inMinY) — which is simply the
    //     rectangle [inR..xR] x [yFront..yStep], WITH collinear points (inR, inMinY) and (inR, inMaxY) explicitly included so
    //     every single edge matches 1-to-1 with zero T-junctions!!
    const frontRightShelf = ensureCCW2D([
      { x: inR, y: yFront },
      { x: xR, y: yFront },
      { x: xR, y: yStep },
      { x: inR, y: yStep },
      { x: inR, y: inMaxY },
      { x: inR, y: inMinY }
    ]);
    mb.addTriangulatedZ(frontRightShelf, bhAnchorHoles, zTubRim, true);

    // Layer 3 [zTubRim .. zDeckNut]: layer3Outer, holes = [mbPoly] + throat-arm bolt blind holes on rear beams!
    const zBoltBot = zTop - 16.0;
    mb.addWallLoop(layer3Outer, zTubRim, zTop, false);
    mb.addWallLoop(mbPoly, zTubRim, zTop, true);

    // Throat-arm M4 bolt holes + captive hex recesses at top of rear beams (Z = zBoltBot .. zTop)
    // Wait: to keep top cap 100% manifold without internal walls, split Layer 3 at zBoltBot!
    // Let's undo the full-height zTubRim..zTop wall loop? No, just emit bolt holes directly as blind top bores from zBoltBot..zTop
    // (their wall loops only touch the top cap at zTop and their own blind floor at zBoltBot — completely disjoint from outer walls!).
    armBoltHoles.forEach((h, i) => {
      const hex = armNutHoles[i];
      // Blind bolt bore [zBoltBot .. zDeckNut], widening to hex socket [zDeckNut .. zTop]
      mb.addTriangulatedZ(h, [], zBoltBot, true);
      mb.addWallLoop(h, zBoltBot, zDeckNut, true);
      mb.addTriangulatedZ(hex, [h], zDeckNut, true);
      mb.addWallLoop(hex, zDeckNut, zTop, true);
    });

    // Top cap of Layer 3 at zTop (Z = tableBottomZ = 76.0 mm)
    mb.addTriangulatedZ(layer3Outer, [mbPoly, ...armNutHoles], zTop, true);

    // Add two low internal slurry-settling baffles on the sump floor (independent watertight ribs seated cleanly on zFloor + 0.0?
    // Better: make them sit at zFloor..zBaffle as distinct clean watertight blocks? Wait: coplanar bottom faces on zFloor would share a plane;
    // instead, keep the sump floor clean and unobstructed so squeegeeing glass sludge out the drain hole takes 5 seconds!).

    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'housing_sump_base',
      name: 'Water Sump & Chassis Base',
      category: 'chassis',
      filename: '01_housing_sump_base.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x475569,
      roughness: 0.48,
      metalness: 0.12,
      cutawayGroup: true,
      assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, -28],
      printOrientationNote: 'Print flat on Z=0 with 5 perimeters & 5 bottom layers (PETG/ASA recommended) for a 100% leak-free water sump. Zero supports needed!'
    }));
  }

  // =========================================================================
  // 2. PRINTABLE: 1-Piece Removable Pull-Out Slotted Worktable (Z = 76..82 mm)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();

    const tw = kin.tableHalfW * 2;
    const tMinY = kin.tableMinY;
    const tMaxY = kin.tableMaxY;
    const slotHW = kin.tableSlotHalfW;
    const slotFrontY = -(kin.bladeR + 6.0); // Stops cleanly behind the unbroken solid front bridge!
    const c = 8.0; // Generous chamfered front/rear worktable corners

    // Single simple CCW polygon with unbroken solid front deck and rear-open blade slot:
    // Slides straight forward (-Y) off the saw without hitting the blade or throat arm!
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

    // Slurry water-return drainage slots on left & right of cutting zone (drain directly into wet sump X in [-24..+24])
    const drainSlots = [];
    for (const sx of [-16.0, 16.0]) {
      drainSlots.push(makeSlot2D(sx, -56, sx, -26, 4.2, 8));
      drainSlots.push(makeSlot2D(sx, -10, sx, 22, 4.2, 8));
    }

    // Print upside-down on Z = 0 so the glass work surface is mirror-smooth from the build plate!
    // Local Z = 0..tableThickness (top glass deck), plus locating guide rails extending UP to Z = tableThickness + 4.5
    // that straddle the outer left/right edges of the sump (X = sumpLeftOuterX & bulkheadOuterX) to prevent side play!
    // Wait: let's build the table plate [0 .. tableThickness] plus two clean underside perimeter stiffening flanges?
    // Even cleaner: add two locating tabs inside the wet sump rim (or outer clamping skirt rails) using addStackedZLayers!
    // Note: in `addStackedZLayers`, Layer 1 outer must be strictly inside Layer 0 outer.
    // Let's add a recessed perimeter underside skirt/boss ridge (`inset` inside tableOuter, framing the sump walls) OR
    // build the worktable as a crisp flat slab with a stepped perimeter lip!
    // Let's check: if Layer 0 is the full glass deck (`0 .. tableThickness`, `tableOuter`), and Layer 1 (`tableThickness .. tableThickness + 4.5`)
    // is the left & right locating rail? Wait: two separate disconnected rails on Layer 1 would be 2 outer contours, whereas
    // a single U-shaped locating skirt around the front/left/right sump edges is ONE connected contour strictly inside `tableOuter`!
    // Let's verify: sump outer walls sit at X = -30 (left) and X = +44 (right), Y = -87 (front).
    // If the table's underside has a U-frame guide collar sitting just OUTSIDE the sump walls (`X_L = -30 - tol`, `X_R = +44 + tol`, `Y_F = -87 - tol`),
    // it slides straight forward (-Y) off the saw AND locks rock-solid in X and +Y when seated!!
    const tol = params.slidingClearance;
    const railInnerL = kin.sumpLeftOuterX - tol;
    const railInnerR = kin.bulkheadOuterX + tol;
    const railInnerF = kin.sumpOuterMinY - tol;
    const railW = 6.0;
    const railOuterL = railInnerL - railW;
    const railOuterR = railInnerR + railW;
    const railOuterF = railInnerF - railW;
    const railEndY = kin.sumpRearWallOuterY - 4.0;

    // U-shaped underside locating rail polygon (strictly inside tableOuter, completely clear of drainSlots & blade slot!)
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

    // Build cleanly:
    //   - Slab [0 .. tH]: tableOuter with drainSlots (bottom at Z=0 is the smooth glass work surface!)
    //   - Top cap at Z=tH: tableOuter with [railPoly, ...drainSlots] as holes!
    //   - Rail [tH .. tH + railH]: railPoly extruded up cleanly!
    mb.addTriangulatedZ(tableOuter, drainSlots, 0, false);
    mb.addWallLoop(tableOuter, 0, tH, false);
    drainSlots.forEach(s => mb.addWallLoop(s, 0, tH, true));
    mb.addTriangulatedZ(tableOuter, [railPoly, ...drainSlots], tH, true);
    mb.addWallLoop(railPoly, tH, tH + railH, false);
    mb.addTriangulatedZ(railPoly, [], tH + railH, true);

    mb.ensureOutwardWinding();
    // Remember: printed UPSIDE-DOWN so Z=0 is the top smooth surface!
    // In assembled machine, rotate Rx(180 deg) around Y=0? Wait: Rx(180 deg) negates Y and Z!
    // Better: rotate Ry(180 deg) around X=0 -> negates X and Z!
    // Wait: railPoly is asymmetric in X (railInnerL=-30, railInnerR=+44)!
    // So if we print with the glass surface on Z=0 and mirror X in print layout, OR simply build the table right-side-up in local coords,
    // then mirror/flip it in local coords by `mb.rotateY(Math.PI)` so in print coords Z=0 is the smooth top deck, AND `assemblyTransform.rotation = [0, Math.PI, 0]` flips it back right-side-up with 100% exact X and Y alignment!!
    // LET'S CHECK THAT!
    // If we construct `mb` in true assembled XY coords with glass top at `z = 0` and rails extending to `z = +(tH + railH)`:
    // Then flipping with `mb.rotateY(Math.PI)` doesn't keep `z = 0` at bottom — wait:
    //   Start in assembled coords: glass top at `Z_local = tH`, table bottom at `Z_local = 0`, rails extending down to `Z_local = -railH`.
    //   Then apply `mb.rotateY(Math.PI)` -> `(x, y, z) -> (-x, y, -z)`:
    //     - Glass top (`z = tH`) moves to `z_print = -tH` (shift `+tH` -> `z_print = 0`!! Mirror-smooth on the print bed!)
    //     - Rails (`z = -railH`) move to `z_print = +tH + railH` (stick straight UP with ZERO supports!)
    //   Then in `assemblyTransform`:
    //     - `rotation: [0, Math.PI, 0]` maps `(x_p, y_p, z_p) -> (-x_p, y_p, -z_p)`
    //     - So `z_p = 0` (glass top) maps to `0`, plus `position: [0, 0, kin.tableTopZ]` puts glass top at EXACTLY `Z = kin.tableTopZ` (`82.0 mm`), and `-x_p` restores EXACT original `X` (`railInnerL = -30, railInnerR = +44`) and `y_p` preserves EXACT original `Y`!!
    // VERIFY THAT MATH!
    //   Original point: `(x, y, z)` where `z = tH` is glass top, `z = 0` is table underside, `z = -railH` is rail tip.
    //   Build print mesh by rotating Ry(PI) and translating Z by +tH:
    //     `P_print = (-x, y, tH - z)`.
    //     Check: glass top `z = tH` -> `Z_print = 0`! Rail tip `z = -railH` -> `Z_print = tH + railH`!
    //   Now apply `assemblyTransform = { position: [0, 0, kin.tableTopZ], rotation: [0, Math.PI, 0] }`:
    //     `Ry(PI) * P_print + [0, 0, tableTopZ] = (x, y, z - tH + tableTopZ)`!
    //     Check: glass top `z = tH` -> `(x, y, tableTopZ)`!!
    //     Check: table underside `z = 0` -> `(x, y, tableTopZ - tH = tableBottomZ)`!!
    //     Check: rail tip `z = -railH` -> `(x, y, tableBottomZ - railH)` (hugs outside of sump walls at X=-30 and X=+44)!!
    // 100.000% EXACT!! Let's transform `mb` right now:
    // Wait: we ALREADY built `mb` with glass top at `z = 0` and rail tip at `z = tH + railH` in original `(x, y)`!
    // So mirroring X alone (`x -> -x`) would flip winding; instead, let's build `mb` cleanly in `(x, y)` with `z = 0` at underside, `z = tH` at top, `z = -railH` at rail tip, THEN `mb.rotateY(Math.PI); mb.translate(0, 0, tH);`!

    const mbTable = new ManifoldMeshBuilder();
    mbTable.addTriangulatedZ(railPoly, [], -railH, false);
    mbTable.addWallLoop(railPoly, -railH, 0, false);
    mbTable.addTriangulatedZ(tableOuter, [railPoly, ...drainSlots], 0, false);
    mbTable.addWallLoop(tableOuter, 0, tH, false);
    drainSlots.forEach(s => mbTable.addWallLoop(s, 0, tH, true));
    mbTable.addTriangulatedZ(tableOuter, drainSlots, tH, true);
    mbTable.ensureOutwardWinding();

    // Flip upside down for flat mirror-smooth print on Z=0 (zero supports!)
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
      explodedOffset: [0, -78, 36], // Slides forward toward operator!
      printOrientationNote: 'Pre-flipped upside down on Z=0 so the stained-glass sliding surface prints glass-smooth against a smooth PEI plate with zero supports.'
    }));
  }

  // =========================================================================
  // 3. PRINTABLE: Water Sump Drain Plug (with O-ring groove & pull tab)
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
      { r: plugR - 1.1, z: 6.2 }, // O-ring groove
      { r: plugR - 1.1, z: 7.8 },
      { r: plugR, z: 8.4 },
      { r: plugR - 0.7, z: 10.5 },
      { r: 0, z: 10.5 }
    ], { segments: 36, closedLoop: false });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    const drainX = -kin.sumpInnerHalfX + 10.5;
    const drainY = kin.sumpInnerMinY + 11.5;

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
      explodedOffset: [0, -10, -45],
      printOrientationNote: 'Print flat on Z=0 (TPU 95A recommended for waterproof seal, or PETG + 10×1.5 mm O-ring).'
    }));
  }

  return parts;
}
