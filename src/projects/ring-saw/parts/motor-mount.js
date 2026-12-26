/**
 * High-and-Dry Rear Motor Support Cradle (seated on Z = tableBottomZ dry rear chassis deck,
 * well ABOVE the waterline!), Dry Upper-Right Secondary GT2 Belt Safety Cover,
 * and Non-Printed Reference Hardware (775 DC Motor, 20T Aluminum GT2 Pulley, Secondary GT2 Belt).
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  cleanPoly2D,
  filletPolygon2D,
  makeCircle2D,
  makeRoundedRect2D,
  makeHex2D,
  makeSlot2D,
  makeGt2PulleyRing2D
} from '../../../cad/geom2d.js';
import {
  addStackedZLayers,
  addCylinder,
  addTube,
  addToothedPulley,
  addGroovedPulley,
  addRevolveProfile,
  addKnurledKnob
} from '../../../cad/primitives.js';
import { createPart } from '../../../cad/part-contract.js';
import { partFilamentSpec } from '../materials.js';

// Proper Three.js Euler XYZ (Rx * Ry * Rz) rotations mapping local side-profile coords:
//   SIDE_PROFILE_POS = [PI/2,  PI/2, 0]: (u, v, w) -> (+w, +u, +v)
//   SIDE_PROFILE_NEG = [PI/2, -PI/2, 0]: (u, v, w) -> (-w, -u, +v)
const SIDE_PROFILE_POS = [Math.PI * 0.5, Math.PI * 0.5, 0];
const SIDE_PROFILE_NEG = [Math.PI * 0.5, -Math.PI * 0.5, 0];

/**
 * Watertight vertex-for-vertex quad loft between two matching CCW polygons at zBot -> zTop.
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

export function buildMotorMount(params, kin) {
  const parts = [];

  // =========================================================================
  // 1. PRINTABLE: Bolted Slotted Rear Motor Support Cradle (11_motor_rear_cradle.stl)
  //    + Bolted Top Motor Clamp Strap (11b_motor_clamp_strap.stl)
  //    Bolts squarely onto the 100% solid dry rear chassis deck (Z = tableBottomZ) via 2x M4
  //    bolts in ±3.5 mm Y-adjustment slots (sliding cleanly with the motor during coarse GT2
  //    belt adjustment!), and clamps the heavy 775 motor tail in 360 deg via 2x M4 clamp bolts!
  // =========================================================================
  {
    const mc = kin.motorCradle;
    const mt = mc.track;
    const tol = params.slidingClearance;
    const zDeck = kin.tableBottomZ;
    const zCenter = kin.motorZ;
    const motorR = params.motorOD * 0.5 + 0.25; // Tight clamping saddle fit around 775 motor OD (-0.20 mm Ø tighter!)
    const zTop = zCenter + 1.5;
    const boltDY = mc.boltOffsetY;
    const chHW = Math.max(2.3, kin.boltHoleR + 0.1); // 4.6 mm M4 clamp bolt channel width
    const nutHW = kin.boltHexAF * 0.5 + 0.15;        // Traps M4 hex nut anti-rotation!
    const yHalf = Math.max(boltDY + nutHW + 0.5, boltDY + chHW + 1.5);
    const strapHalfY = yHalf + 1.3;                  // Extra outer ear meat for 45-deg X-centering interlock notch!
    const keyDepthY = 1.4;                           // Inward 45-deg trapezoidal X-centering tooth depth
    const lipInY = strapHalfY + tol;                 // Inner face of raised Y-bracketing stops (exact sliding clearance!)
    const cradleLipOutY = lipInY + 2.4;              // 2.4 mm thick raised Y-bracketing outer stop walls
    const zLipTop = zTop + 4.0;                      // Brackets 11b_motor_clamp_strap cleanly in Y & X while keeping 0.4 mm Z gap!
    const earH = 5.8;                                // Base mounting flange thickness
    const earHalfY = kin.gt2Tensioner.motorSlotTravel + 7.2; // ±10.2 mm ear Y-span around ±3.0 mm M4 slot!
    const halfX = mc.widthX * 0.5;
    const earHalfX = mc.earHalfX;
    const earOffsetX = mc.earOffsetX;
    const slotW = Math.max(4.6, kin.boltHoleR * 2 + 0.2);
    const xKeyInner = Math.max(chHW + 0.35, 3.0);
    const xKeyOuter = Math.min(halfX - 0.8, xKeyInner + 2.2);
    const segs = 20;

    // Local Z coordinates (z = 0 sits flat on build plate AND on Z = tableBottomZ dry rear chassis deck!)
    const zC = zCenter - zDeck;
    const zTopL = zTop - zDeck;
    const zLipTopL = zLipTop - zDeck;
    const gDepth = mt.grooveDepth;
    const gBotX = mt.grooveBotHalfW;
    const gTopX = mt.grooveTopHalfW;

    // 4× 45-deg ear-to-saddle stiffening gussets at front & rear ear margins (strictly clear of ±3.0 mm M4 bolt head travel
    // AND clamped strictly below zSaddleStart so the compact lowered cradle prints 100% support-free!)
    const y0 = 0.85; // Crisp 1.7 mm flat tangent pad at bottom of semicircular U-saddle (strictly manifold split!)
    const ySideBase = yHalf - 2.4; // Tracks linearly to lipInY = cradleLipOutY - 2.4 at z = zTopL (ZERO T-junctions!)
    const zSaddleStart = zC - Math.sqrt(Math.max(1, motorR * motorR - y0 * y0));

    const earGusEndX = halfX + 0.6;
    const maxGusH = Math.max(2.0, zSaddleStart - earH - 1.0);
    const earGusX = Math.min(Math.max(halfX + 1.5, earHalfX - 1.5), earGusEndX + maxGusH);
    const earGusY0 = Math.max(kin.gt2Tensioner.motorSlotTravel + kin.boltHexAF / Math.sqrt(3) + 0.4, earHalfY - 2.6);
    const zGussetTop = earH + (earGusX - earGusEndX); // Exact 45.0° upward-inward taper!

    // Integrated rear (+Y) motor-cable strain-relief zip-tie bridge loop (activates automatically if tall enough;
    // on compact lowered cradles, cable strain relief moves cleanly to 21_rear_motor_splash_baffle.stl!)
    const zipHalfX = Math.max(4.4, Math.min(halfX - 2.0, nutHW + 0.65));
    const zipBaseX = Math.min(halfX - 0.5, zipHalfX + 1.4);
    const zipMidX = 0.5 * (zipHalfX + zipBaseX);
    const zipOutY = 5.2;
    const zipGapY = 2.6;

    const zNutBotL = Math.max(zSaddleStart + 4.5, zTopL - 12.0);
    const zNutTopL = zNutBotL + 4.2;                   // Captive M4 hex nut pocket (outer-±Y entry, anti-rotation flats along X!)
    const zBridgeStep = zNutTopL + 0.35;               // 1-layer sequential bridge step (7.5 mm -> 4.6 mm, ZERO droop!)
    const zTipBotL = Math.max(zSaddleStart + 1.2, zNutBotL - 4.2); // Blind vertical bolt-tip relief (unified M4×20 NEVER bottoms out!)
    const nutDepthIn = Math.max(chHW + 0.5, kin.boltHexAF / Math.sqrt(3) + 0.45);
    const zFlareStart = Math.max(zBridgeStep + 0.8, zTopL - (cradleLipOutY - yHalf + 0.4)); // <= 43° self-supporting flare!

    const zLowerSplit = Math.min(zSaddleStart, zTipBotL);
    const zZipEnd = Math.min(22.6, zLowerSplit - 1.5);
    const zZipWinTop = zZipEnd - 3.2;
    const zZipWinBot = Math.max(zGussetTop + 0.6, zZipWinTop - 6.0);
    const zZipCorbelTop = Math.min(zZipWinBot - 0.5, earH + zipOutY);
    const hasZipAnchor =
      (zipBaseX > zipMidX + 0.2) &&
      (zipMidX > zipHalfX + 0.2) &&
      (zipHalfX > Math.max(gTopX, nutHW) + 0.2) &&
      (zZipWinTop - zZipWinBot) >= 4.2 &&
      zZipCorbelTop >= earH + 3.0;
    const actualZipOutY = hasZipAnchor ? Math.min(zipOutY, zZipCorbelTop - earH) : 0;

    // Unified strictly-ascending interior X split arrays so EVERY vertical wall shares exact 1-to-1 vertices (ZERO T-junctions!)
    const dedupSorted = (arr) => {
      const s = arr.filter(v => Math.abs(v) < halfX - 0.08).sort((a, b) => a - b);
      const out = [];
      for (const v of s) {
        if (!out.length || v - out[out.length - 1] > 0.06) out.push(v);
      }
      return out;
    };
    const negXSplits = dedupSorted([-gTopX, +gTopX, -nutHW, +nutHW]);
    const posXSplits = hasZipAnchor
      ? dedupSorted([-zipBaseX, -zipMidX, -zipHalfX, -gTopX, +gTopX, -nutHW, +nutHW, +zipHalfX, +zipMidX, +zipBaseX])
      : negXSplits;
    const innerZipSplits = dedupSorted([-gTopX, +gTopX, -nutHW, +nutHW]).filter(v => Math.abs(v) < zipHalfX - 0.06);

    const mapLeftX = (xTop, gx) => -halfX + ((xTop + halfX) / Math.max(1e-4, -gTopX + halfX)) * (-gx + halfX);
    const mapRightX = (xTop, gx) => +halfX - ((halfX - xTop) / Math.max(1e-4, halfX - gTopX)) * (halfX - gx);

    const negLeftSplits = negXSplits.filter(v => v < -gTopX - 0.05);
    const negMidSplits = negXSplits.filter(v => v > -gTopX + 0.05 && v < +gTopX - 0.05);
    const negRightSplits = negXSplits.filter(v => v > +gTopX + 0.05);
    const posLeftSplits = posXSplits.filter(v => v < -gTopX - 0.05);
    const posMidSplits = posXSplits.filter(v => v > -gTopX + 0.05 && v < +gTopX - 0.05);
    const posRightSplits = posXSplits.filter(v => v > +gTopX + 0.05);

    const makeLeftFootPoly = (gx) => ensureCCW2D([
      { x: -halfX, y: -yHalf },
      ...negLeftSplits.map(v => ({ x: mapLeftX(v, gx), y: -yHalf })),
      { x: -gx, y: -yHalf },
      { x: -gx, y: +yHalf },
      ...[...posLeftSplits].reverse().map(v => ({ x: mapLeftX(v, gx), y: +yHalf })),
      { x: -halfX, y: +yHalf },
      { x: -halfX, y: +ySideBase },
      { x: -halfX, y: +earHalfY },
      { x: -earGusX, y: +earHalfY },
      { x: -earHalfX, y: +earHalfY },
      { x: -earHalfX, y: -earHalfY },
      { x: -earGusX, y: -earHalfY },
      { x: -halfX, y: -earHalfY },
      { x: -halfX, y: -ySideBase }
    ]);
    const makeRightFootPoly = (gx) => ensureCCW2D([
      { x: +gx, y: -yHalf },
      ...negRightSplits.map(v => ({ x: mapRightX(v, gx), y: -yHalf })),
      { x: +halfX, y: -yHalf },
      { x: +halfX, y: -ySideBase },
      { x: +halfX, y: -earHalfY },
      { x: +earGusX, y: -earHalfY },
      { x: +earHalfX, y: -earHalfY },
      { x: +earHalfX, y: +earHalfY },
      { x: +earGusX, y: +earHalfY },
      { x: +halfX, y: +earHalfY },
      { x: +halfX, y: +ySideBase },
      { x: +halfX, y: +yHalf },
      ...[...posRightSplits].reverse().map(v => ({ x: mapRightX(v, gx), y: +yHalf })),
      { x: +gx, y: +yHalf }
    ]);
    const leftEarSlot = makeSlot2D(
      -earOffsetX, -kin.gt2Tensioner.motorSlotTravel,
      -earOffsetX, +kin.gt2Tensioner.motorSlotTravel,
      slotW, 10
    );
    const rightEarSlot = makeSlot2D(
      +earOffsetX, -kin.gt2Tensioner.motorSlotTravel,
      +earOffsetX, +kin.gt2Tensioner.motorSlotTravel,
      slotW, 10
    );

    const makePosEdgeTabPts = (tabY) => {
      if (!hasZipAnchor) {
        return [...posXSplits].reverse().map(v => ({ x: v, y: +yHalf }));
      }
      const midY = +yHalf + tabY * (zipGapY / Math.max(1e-4, actualZipOutY));
      return [
        { x: +zipBaseX, y: +yHalf },
        { x: +zipMidX, y: midY },
        { x: +zipHalfX, y: +yHalf + tabY },
        ...[...innerZipSplits].reverse().map(v => ({ x: v, y: +yHalf + tabY })),
        { x: -zipHalfX, y: +yHalf + tabY },
        { x: -zipMidX, y: midY },
        { x: -zipBaseX, y: +yHalf }
      ];
    };

    // Unified body + ears polygon (z = gDepth .. earH)
    const bodyWithEarsPoly = ensureCCW2D([
      { x: -halfX, y: -yHalf },
      ...negXSplits.map(v => ({ x: v, y: -yHalf })),
      { x: +halfX, y: -yHalf },
      { x: +halfX, y: -ySideBase },
      { x: +halfX, y: -earHalfY },
      { x: +earGusX, y: -earHalfY },
      { x: +earHalfX, y: -earHalfY },
      { x: +earHalfX, y: +earHalfY },
      { x: +earGusX, y: +earHalfY },
      { x: +halfX, y: +earHalfY },
      { x: +halfX, y: +ySideBase },
      { x: +halfX, y: +yHalf },
      ...makePosEdgeTabPts(0),
      { x: -halfX, y: +yHalf },
      { x: -halfX, y: +ySideBase },
      { x: -halfX, y: +earHalfY },
      { x: -earGusX, y: +earHalfY },
      { x: -earHalfX, y: +earHalfY },
      { x: -earHalfX, y: -earHalfY },
      { x: -earGusX, y: -earHalfY },
      { x: -halfX, y: -earHalfY },
      { x: -halfX, y: -ySideBase }
    ]);

    // Flat top ear caps at z = earH (exclude 4× 45° gusset bases & vertical M4 bolt slots; include ±y0 splits on x = ±halfX!)
    const leftEarTopCap = ensureCCW2D([
      { x: -earHalfX, y: -earHalfY },
      { x: -earGusX, y: -earHalfY },
      { x: -earGusX, y: -earGusY0 },
      { x: -halfX, y: -earGusY0 },
      { x: -halfX, y: -y0 },
      { x: -halfX, y: +y0 },
      { x: -halfX, y: +earGusY0 },
      { x: -earGusX, y: +earGusY0 },
      { x: -earGusX, y: +earHalfY },
      { x: -earHalfX, y: +earHalfY }
    ]);
    const rightEarTopCap = ensureCCW2D([
      { x: +earGusX, y: -earHalfY },
      { x: +earHalfX, y: -earHalfY },
      { x: +earHalfX, y: +earHalfY },
      { x: +earGusX, y: +earHalfY },
      { x: +earGusX, y: +earGusY0 },
      { x: +halfX, y: +earGusY0 },
      { x: +halfX, y: +y0 },
      { x: +halfX, y: -y0 },
      { x: +halfX, y: -earGusY0 },
      { x: +earGusX, y: -earGusY0 }
    ]);

    // Body + 4× tapering 45° ear gussets + growing 45° +Y zip-tie corbel (z = earH .. zGussetTop)
    const makeGussetLoftPoly = (gx, tabY) => ensureCCW2D([
      { x: -halfX, y: -yHalf },
      ...negXSplits.map(v => ({ x: v, y: -yHalf })),
      { x: +halfX, y: -yHalf },
      { x: +halfX, y: -ySideBase },
      { x: +halfX, y: -earHalfY },
      { x: +gx, y: -earHalfY },
      { x: +gx, y: -earGusY0 },
      { x: +halfX, y: -earGusY0 },
      { x: +halfX, y: -y0 },
      { x: +halfX, y: +y0 },
      { x: +halfX, y: +earGusY0 },
      { x: +gx, y: +earGusY0 },
      { x: +gx, y: +earHalfY },
      { x: +halfX, y: +earHalfY },
      { x: +halfX, y: +ySideBase },
      { x: +halfX, y: +yHalf },
      ...makePosEdgeTabPts(tabY),
      { x: -halfX, y: +yHalf },
      { x: -halfX, y: +ySideBase },
      { x: -halfX, y: +earHalfY },
      { x: -gx, y: +earHalfY },
      { x: -gx, y: +earGusY0 },
      { x: -halfX, y: +earGusY0 },
      { x: -halfX, y: +y0 },
      { x: -halfX, y: -y0 },
      { x: -halfX, y: -earGusY0 },
      { x: -gx, y: -earGusY0 },
      { x: -gx, y: -earHalfY },
      { x: -halfX, y: -earHalfY },
      { x: -halfX, y: -ySideBase }
    ]);

    const sideYSplits = [-ySideBase, -earHalfY, -earGusY0, -y0, +y0, +earGusY0, +earHalfY, +ySideBase];
    const makeLowerBodyPoly = (tabY) => ensureCCW2D([
      { x: -halfX, y: -yHalf },
      ...negXSplits.map(v => ({ x: v, y: -yHalf })),
      { x: +halfX, y: -yHalf },
      ...sideYSplits.map(y => ({ x: +halfX, y })),
      { x: +halfX, y: +yHalf },
      ...makePosEdgeTabPts(tabY),
      { x: -halfX, y: +yHalf },
      ...[...sideYSplits].reverse().map(y => ({ x: -halfX, y }))
    ]);

    const makeSquareHole = (cy) => ensureCCW2D([
      { x: -chHW, y: cy - chHW },
      { x: +chHW, y: cy - chHW },
      { x: +chHW, y: cy + chHW },
      { x: -chHW, y: cy + chHW }
    ]);
    const makeBridgeSlot = (cy) => ensureCCW2D([
      { x: -nutHW, y: cy - chHW },
      { x: -chHW, y: cy - chHW },
      { x: +chHW, y: cy - chHW },
      { x: +nutHW, y: cy - chHW },
      { x: +nutHW, y: cy + chHW },
      { x: +chHW, y: cy + chHW },
      { x: -chHW, y: cy + chHW },
      { x: -nutHW, y: cy + chHW }
    ]);

    const boltSqPos = makeSquareHole(+boltDY);
    const boltSqNeg = makeSquareHole(-boltDY);
    const bridgeSlotPos = makeBridgeSlot(+boltDY);
    const bridgeSlotNeg = makeBridgeSlot(-boltDY);

    const mb = new ManifoldMeshBuilder();

    // -----------------------------------------------------------------------
    // Layer 0 [0 .. gDepth]: Left & right feet + mounting ears flanking 45° V-groove
    // -----------------------------------------------------------------------
    const leftFootBot = makeLeftFootPoly(gBotX);
    const leftFootTop = makeLeftFootPoly(gTopX);
    const rightFootBot = makeRightFootPoly(gBotX);
    const rightFootTop = makeRightFootPoly(gTopX);
    mb.addTriangulatedZ(leftFootBot, [leftEarSlot], 0, false);
    mb.addTriangulatedZ(rightFootBot, [rightEarSlot], 0, false);
    addLoftWallLoop(mb, leftFootBot, leftFootTop, 0, gDepth, false);
    addLoftWallLoop(mb, rightFootBot, rightFootTop, 0, gDepth, false);
    mb.addWallLoop(leftEarSlot, 0, gDepth, true);
    mb.addWallLoop(rightEarSlot, 0, gDepth, true);

    // Bridge flat V-groove roof cleanly at z = gDepth (<= 5.3 mm straight bridge!)
    const grooveRoof = ensureCCW2D([
      { x: -gTopX, y: -yHalf },
      ...negMidSplits.map(v => ({ x: v, y: -yHalf })),
      { x: +gTopX, y: -yHalf },
      { x: +gTopX, y: +yHalf },
      ...[...posMidSplits].reverse().map(v => ({ x: v, y: +yHalf })),
      { x: -gTopX, y: +yHalf }
    ]);
    mb.addTriangulatedZ(grooveRoof, [], gDepth, false);

    // -----------------------------------------------------------------------
    // Layer 1 [gDepth .. earH]: Unified base + left/right mounting ears
    // -----------------------------------------------------------------------
    mb.addWallLoop(bodyWithEarsPoly, gDepth, earH, false);
    mb.addWallLoop(leftEarSlot, gDepth, earH, true);
    mb.addWallLoop(rightEarSlot, gDepth, earH, true);
    mb.addTriangulatedZ(leftEarTopCap, [leftEarSlot], earH, true);
    mb.addTriangulatedZ(rightEarTopCap, [rightEarSlot], earH, true);

    // -----------------------------------------------------------------------
    // Layer 2 [earH .. zGussetTop]: 4× 45° ear gussets + 45° rear zip-tie corbel
    // -----------------------------------------------------------------------
    const gusAtZ = (z) => earGusX - (earGusX - earGusEndX) * ((z - earH) / Math.max(1e-4, zGussetTop - earH));
    const tabAtZ = (z) => !hasZipAnchor ? 0
      : (z >= zZipCorbelTop ? actualZipOutY : actualZipOutY * ((z - earH) / Math.max(1e-4, zZipCorbelTop - earH)));

    if (hasZipAnchor && zZipCorbelTop > earH + 0.1 && zZipCorbelTop < zGussetTop - 0.1) {
      addLoftWallLoop(mb, makeGussetLoftPoly(earGusX, 0), makeGussetLoftPoly(gusAtZ(zZipCorbelTop), actualZipOutY), earH, zZipCorbelTop, false);
      addLoftWallLoop(mb, makeGussetLoftPoly(gusAtZ(zZipCorbelTop), actualZipOutY), makeGussetLoftPoly(earGusEndX, actualZipOutY), zZipCorbelTop, zGussetTop, false);
    } else {
      addLoftWallLoop(
        mb,
        makeGussetLoftPoly(earGusX, 0),
        makeGussetLoftPoly(earGusEndX, tabAtZ(zGussetTop)),
        earH,
        zGussetTop,
        false
      );
    }

    // Cap the 4× crisp 0.6 mm horizontal gusset top lands at z = zGussetTop
    [
      [-earGusEndX, -halfX, -earHalfY, -earGusY0],
      [-earGusEndX, -halfX, +earGusY0, +earHalfY],
      [+halfX, +earGusEndX, -earHalfY, -earGusY0],
      [+halfX, +earGusEndX, +earGusY0, +earHalfY]
    ].forEach(([x0, x1, yA, yB]) => {
      mb.addTriangulatedZ(ensureCCW2D([
        { x: x0, y: yA }, { x: x1, y: yA }, { x: x1, y: yB }, { x: x0, y: yB }
      ]), [], zGussetTop, true);
    });

    // -----------------------------------------------------------------------
    // Layer 3 [zGussetTop .. zLowerSplit]: Lower body + integrated rear zip-tie loop
    // -----------------------------------------------------------------------
    let zCur = zGussetTop;
    const bodyLowerSolid = makeLowerBodyPoly(0);
    if (hasZipAnchor) {
      if (zZipCorbelTop > zGussetTop + 0.05) {
        addLoftWallLoop(mb, makeLowerBodyPoly(tabAtZ(zCur)), makeLowerBodyPoly(actualZipOutY), zCur, zZipCorbelTop, false);
        zCur = zZipCorbelTop;
      }
      const tabFull = makeLowerBodyPoly(actualZipOutY);
      if (zZipWinBot > zCur + 0.05) {
        mb.addWallLoop(tabFull, zCur, zZipWinBot, false);
        zCur = zZipWinBot;
      }
      // Open horizontal 2.6 × 6.0 mm zip-tie tunnel (exact trapezoidal split at y = yHalf + zipGapY!)
      const zipWinGap = ensureCCW2D([
        { x: -zipBaseX, y: yHalf },
        { x: -zipMidX, y: yHalf },
        { x: -zipHalfX, y: yHalf },
        ...innerZipSplits.map(v => ({ x: v, y: yHalf })),
        { x: +zipHalfX, y: yHalf },
        { x: +zipMidX, y: yHalf },
        { x: +zipBaseX, y: yHalf },
        { x: +zipMidX, y: yHalf + zipGapY },
        { x: -zipMidX, y: yHalf + zipGapY }
      ]);
      const zipOuterPost = ensureCCW2D([
        { x: -zipMidX, y: yHalf + zipGapY },
        { x: +zipMidX, y: yHalf + zipGapY },
        { x: +zipHalfX, y: yHalf + actualZipOutY },
        ...[...innerZipSplits].reverse().map(v => ({ x: v, y: yHalf + actualZipOutY })),
        { x: -zipHalfX, y: yHalf + actualZipOutY }
      ]);
      mb.addTriangulatedZ(zipWinGap, [], zCur, true);
      mb.addWallLoop(bodyLowerSolid, zCur, zZipWinTop, false);
      mb.addWallLoop(zipOuterPost, zCur, zZipWinTop, false);
      // Close 2.6 mm bridged roof of zip-tie tunnel
      mb.addTriangulatedZ(zipWinGap, [], zZipWinTop, false);
      mb.addWallLoop(tabFull, zZipWinTop, zZipEnd, false);
      const zipTopCap = ensureCCW2D([
        { x: -zipBaseX, y: yHalf },
        { x: -zipMidX, y: yHalf },
        { x: -zipHalfX, y: yHalf },
        ...innerZipSplits.map(v => ({ x: v, y: yHalf })),
        { x: +zipHalfX, y: yHalf },
        { x: +zipMidX, y: yHalf },
        { x: +zipBaseX, y: yHalf },
        { x: +zipMidX, y: yHalf + zipGapY },
        { x: +zipHalfX, y: yHalf + actualZipOutY },
        ...[...innerZipSplits].reverse().map(v => ({ x: v, y: yHalf + actualZipOutY })),
        { x: -zipHalfX, y: yHalf + actualZipOutY },
        { x: -zipMidX, y: yHalf + zipGapY }
      ]);
      mb.addTriangulatedZ(zipTopCap, [], zZipEnd, true);
      zCur = zZipEnd;
    }

    if (zLowerSplit > zCur + 1e-4) {
      mb.addWallLoop(bodyLowerSolid, zCur, zLowerSplit, false);
      zCur = zLowerSplit;
    }

    // If bolt tip relief starts BELOW zSaddleStart (e.g. 550-DC / BLDC-3536), open both blind bores cleanly here!
    if (zTipBotL < zSaddleStart - 1e-4) {
      mb.addTriangulatedZ(boltSqPos, [], zTipBotL, true);
      mb.addTriangulatedZ(boltSqNeg, [], zTipBotL, true);
      mb.addWallLoop(bodyLowerSolid, zTipBotL, zSaddleStart, false);
      mb.addWallLoop(boltSqPos, zTipBotL, zSaddleStart, true);
      mb.addWallLoop(boltSqNeg, zTipBotL, zSaddleStart, true);
      zCur = zSaddleStart;
    }

    // Split single lower block cleanly into +Y & -Y pillars across the 1.7 mm flat U-saddle bottom pad!
    const saddleFloorPad = ensureCCW2D([
      { x: -halfX, y: -y0 }, { x: +halfX, y: -y0 },
      { x: +halfX, y: +y0 }, { x: -halfX, y: +y0 }
    ]);
    mb.addTriangulatedZ(saddleFloorPad, [], zSaddleStart, true);

    // -----------------------------------------------------------------------
    // Layer 4 [zSaddleStart .. zTopL]: Independent +Y & -Y Curved U-Saddle Pillars
    //   with blind tip relief, outer-±Y captive M4 hex-nut slots, 2-step bridge, & 42° top flare!
    // -----------------------------------------------------------------------
    const ySaddleAt = (z) => (z >= zC
      ? motorR
      : Math.sqrt(Math.max(y0 * y0, motorR * motorR - (zC - z) * (zC - z))));
    const yOuterAt = (z) => {
      if (z <= zFlareStart) return yHalf;
      if (z >= zTopL) return cradleLipOutY;
      return yHalf + ((z - zFlareStart) / Math.max(1e-4, zTopL - zFlareStart)) * (cradleLipOutY - yHalf);
    };

    const mandatoryZs = [zSaddleStart, zNutBotL, zNutTopL, zBridgeStep, zFlareStart, zC, zTopL];
    if (zTipBotL > zSaddleStart + 1e-4) mandatoryZs.push(zTipBotL);
    const arcZs = [];
    const aStart = -Math.PI * 0.5 + Math.asin(Math.min(0.95, y0 / motorR));
    for (let i = 1; i < segs; i++) {
      const a = aStart + (i / segs) * (0 - aStart);
      const za = zC + Math.sin(a) * motorR;
      if (mandatoryZs.every(mz => Math.abs(za - mz) > 0.18)) arcZs.push(za);
    }
    const pillarZs = [...mandatoryZs, ...arcZs].sort((a, b) => a - b);
    const cleanZs = [pillarZs[0]];
    for (let i = 1; i < pillarZs.length; i++) {
      if (pillarZs[i] - cleanZs[cleanZs.length - 1] > 1e-3) cleanZs.push(pillarZs[i]);
    }

    const posOutSplitsAbove = hasZipAnchor ? posXSplits : negXSplits;
    const posOutLeft = posOutSplitsAbove.filter(v => v < -nutHW - 0.05);
    const posOutRight = posOutSplitsAbove.filter(v => v > +nutHW + 0.05);
    const negOutLeft = negXSplits.filter(v => v < -nutHW - 0.05);
    const negOutRight = negXSplits.filter(v => v > +nutHW + 0.05);
    const tGus0 = (earGusY0 - y0) / Math.max(1e-4, ySideBase - y0);
    const tGus1 = (earHalfY - y0) / Math.max(1e-4, ySideBase - y0);

    const pillarSideYs = (yIn, yOut) => {
      const ySide = yOut - 2.4;
      const yG0 = yIn + tGus0 * (ySide - yIn);
      const yG1 = yIn + tGus1 * (ySide - yIn);
      return [yG0, yG1, ySide];
    };

    const makePillarRect = (sign, yIn, yOut) => {
      const [yG0, yG1, ySide] = pillarSideYs(yIn, yOut);
      const outSplits = sign > 0 ? posOutSplitsAbove : negXSplits;
      if (sign > 0) {
        return ensureCCW2D([
          { x: -halfX, y: yIn },
          { x: +halfX, y: yIn },
          { x: +halfX, y: yG0 },
          { x: +halfX, y: yG1 },
          { x: +halfX, y: ySide },
          { x: +halfX, y: yOut },
          ...[...outSplits].reverse().map(v => ({ x: v, y: yOut })),
          { x: -halfX, y: yOut },
          { x: -halfX, y: ySide },
          { x: -halfX, y: yG1 },
          { x: -halfX, y: yG0 }
        ]);
      }
      return ensureCCW2D([
        { x: -halfX, y: -yOut },
        ...outSplits.map(v => ({ x: v, y: -yOut })),
        { x: +halfX, y: -yOut },
        { x: +halfX, y: -ySide },
        { x: +halfX, y: -yG1 },
        { x: +halfX, y: -yG0 },
        { x: +halfX, y: -yIn },
        { x: -halfX, y: -yIn },
        { x: -halfX, y: -yG0 },
        { x: -halfX, y: -yG1 },
        { x: -halfX, y: -ySide }
      ]);
    };

    const makePillarNotched = (sign, yIn, yOut) => {
      const [yG0, yG1, ySide] = pillarSideYs(yIn, yOut);
      const yNutIn = boltDY - nutDepthIn;
      const leftS = sign > 0 ? posOutLeft : negOutLeft;
      const rightS = sign > 0 ? posOutRight : negOutRight;
      if (sign > 0) {
        return ensureCCW2D([
          { x: -halfX, y: yIn },
          { x: +halfX, y: yIn },
          { x: +halfX, y: yG0 },
          { x: +halfX, y: yG1 },
          { x: +halfX, y: ySide },
          { x: +halfX, y: yOut },
          ...[...rightS].reverse().map(v => ({ x: v, y: yOut })),
          { x: +nutHW, y: yOut },
          { x: +nutHW, y: boltDY + chHW },
          { x: +nutHW, y: boltDY - chHW },
          { x: +nutHW, y: yNutIn },
          { x: -nutHW, y: yNutIn },
          { x: -nutHW, y: boltDY - chHW },
          { x: -nutHW, y: boltDY + chHW },
          { x: -nutHW, y: yOut },
          ...[...leftS].reverse().map(v => ({ x: v, y: yOut })),
          { x: -halfX, y: yOut },
          { x: -halfX, y: ySide },
          { x: -halfX, y: yG1 },
          { x: -halfX, y: yG0 }
        ]);
      }
      return ensureCCW2D([
        { x: -halfX, y: -yOut },
        ...leftS.map(v => ({ x: v, y: -yOut })),
        { x: -nutHW, y: -yOut },
        { x: -nutHW, y: -(boltDY + chHW) },
        { x: -nutHW, y: -(boltDY - chHW) },
        { x: -nutHW, y: -yNutIn },
        { x: +nutHW, y: -yNutIn },
        { x: +nutHW, y: -(boltDY - chHW) },
        { x: +nutHW, y: -(boltDY + chHW) },
        { x: +nutHW, y: -yOut },
        ...rightS.map(v => ({ x: v, y: -yOut })),
        { x: +halfX, y: -yOut },
        { x: +halfX, y: -ySide },
        { x: +halfX, y: -yG1 },
        { x: +halfX, y: -yG0 },
        { x: +halfX, y: -yIn },
        { x: -halfX, y: -yIn },
        { x: -halfX, y: -yG0 },
        { x: -halfX, y: -yG1 },
        { x: -halfX, y: -ySide }
      ]);
    };

    const buildPillarHalf = (sign) => {
      const boltSq = sign > 0 ? boltSqPos : boltSqNeg;
      const bridgeSlot = sign > 0 ? bridgeSlotPos : bridgeSlotNeg;
      const yNutIn = boltDY - nutDepthIn;
      const outSplits = sign > 0 ? posOutSplitsAbove : negXSplits;
      const nutInnerXSplits = outSplits.filter(v => v > -nutHW + 0.05 && v < +nutHW - 0.05);

      for (let i = 0; i < cleanZs.length - 1; i++) {
        const za = cleanZs[i];
        const zb = cleanZs[i + 1];
        const zMid = 0.5 * (za + zb);
        const yInA = ySaddleAt(za), yInB = ySaddleAt(zb);
        const yOutA = yOuterAt(za), yOutB = yOuterAt(zb);

        if (Math.abs(za - zTipBotL) < 1e-3 && zTipBotL > zSaddleStart + 1e-4) {
          mb.addTriangulatedZ(boltSq, [], za, true);
        }
        if (Math.abs(za - zNutBotL) < 1e-3) {
          const nutFloor = ensureCCW2D(sign > 0
            ? [
                { x: -nutHW, y: yNutIn },
                { x: +nutHW, y: yNutIn },
                { x: +nutHW, y: boltDY - chHW },
                { x: +nutHW, y: boltDY + chHW },
                { x: +nutHW, y: yHalf },
                ...[...nutInnerXSplits].reverse().map(v => ({ x: v, y: yHalf })),
                { x: -nutHW, y: yHalf },
                { x: -nutHW, y: boltDY + chHW },
                { x: -nutHW, y: boltDY - chHW }
              ]
            : [
                { x: -nutHW, y: -yHalf },
                ...nutInnerXSplits.map(v => ({ x: v, y: -yHalf })),
                { x: +nutHW, y: -yHalf },
                { x: +nutHW, y: -(boltDY + chHW) },
                { x: +nutHW, y: -(boltDY - chHW) },
                { x: +nutHW, y: -yNutIn },
                { x: -nutHW, y: -yNutIn },
                { x: -nutHW, y: -(boltDY - chHW) },
                { x: -nutHW, y: -(boltDY + chHW) }
              ]);
          mb.addTriangulatedZ(nutFloor, [boltSq], za, true);
        }
        if (Math.abs(za - zNutTopL) < 1e-3) {
          const outStrip = ensureCCW2D(sign > 0
            ? [
                { x: -nutHW, y: boltDY + chHW },
                { x: -chHW, y: boltDY + chHW },
                { x: +chHW, y: boltDY + chHW },
                { x: +nutHW, y: boltDY + chHW },
                { x: +nutHW, y: yHalf },
                ...[...nutInnerXSplits].reverse().map(v => ({ x: v, y: yHalf })),
                { x: -nutHW, y: yHalf }
              ]
            : [
                { x: -nutHW, y: -yHalf },
                ...nutInnerXSplits.map(v => ({ x: v, y: -yHalf })),
                { x: +nutHW, y: -yHalf },
                { x: +nutHW, y: -(boltDY + chHW) },
                { x: +chHW, y: -(boltDY + chHW) },
                { x: -chHW, y: -(boltDY + chHW) },
                { x: -nutHW, y: -(boltDY + chHW) }
              ]);
          const inStrip = ensureCCW2D(sign > 0
            ? [
                { x: -nutHW, y: yNutIn },
                { x: +nutHW, y: yNutIn },
                { x: +nutHW, y: boltDY - chHW },
                { x: +chHW, y: boltDY - chHW },
                { x: -chHW, y: boltDY - chHW },
                { x: -nutHW, y: boltDY - chHW }
              ]
            : [
                { x: -nutHW, y: -(boltDY - chHW) },
                { x: -chHW, y: -(boltDY - chHW) },
                { x: +chHW, y: -(boltDY - chHW) },
                { x: +nutHW, y: -(boltDY - chHW) },
                { x: +nutHW, y: -yNutIn },
                { x: -nutHW, y: -yNutIn }
              ]);
          mb.addTriangulatedZ(outStrip, [], za, false);
          mb.addTriangulatedZ(inStrip, [], za, false);
        }
        if (Math.abs(za - zBridgeStep) < 1e-3) {
          const cy = sign * boltDY;
          const leftStrip = ensureCCW2D([
            { x: -nutHW, y: cy - chHW }, { x: -chHW, y: cy - chHW },
            { x: -chHW, y: cy + chHW }, { x: -nutHW, y: cy + chHW }
          ]);
          const rightStrip = ensureCCW2D([
            { x: +chHW, y: cy - chHW }, { x: +nutHW, y: cy - chHW },
            { x: +nutHW, y: cy + chHW }, { x: +chHW, y: cy + chHW }
          ]);
          mb.addTriangulatedZ(leftStrip, [], za, false);
          mb.addTriangulatedZ(rightStrip, [], za, false);
        }

        if (zMid < zTipBotL) {
          addLoftWallLoop(mb, makePillarRect(sign, yInA, yOutA), makePillarRect(sign, yInB, yOutB), za, zb, false);
        } else if (zMid < zNutBotL) {
          addLoftWallLoop(mb, makePillarRect(sign, yInA, yOutA), makePillarRect(sign, yInB, yOutB), za, zb, false);
          mb.addWallLoop(boltSq, za, zb, true);
        } else if (zMid < zNutTopL) {
          addLoftWallLoop(mb, makePillarNotched(sign, yInA, yOutA), makePillarNotched(sign, yInB, yOutB), za, zb, false);
        } else if (zMid < zBridgeStep) {
          addLoftWallLoop(mb, makePillarRect(sign, yInA, yOutA), makePillarRect(sign, yInB, yOutB), za, zb, false);
          mb.addWallLoop(bridgeSlot, za, zb, true);
        } else {
          const isLast = (i === cleanZs.length - 2);
          addLoftWallLoop(mb, makePillarRect(sign, yInA, yOutA), makePillarRect(sign, yInB, yOutB), za, zb, false);
          mb.addWallLoop(boltSq, za, zb, true);
          if (isLast) {
            const [yG0Top, yG1Top] = pillarSideYs(motorR, cradleLipOutY);
            const lipPoly = ensureCCW2D(sign > 0
              ? [
                  { x: -halfX, y: lipInY },
                  { x: -xKeyOuter, y: lipInY },
                  { x: -xKeyInner, y: lipInY - keyDepthY },
                  { x: +xKeyInner, y: lipInY - keyDepthY },
                  { x: +xKeyOuter, y: lipInY },
                  { x: +halfX, y: lipInY },
                  { x: +halfX, y: cradleLipOutY },
                  ...[...outSplits].reverse().map(v => ({ x: v, y: cradleLipOutY })),
                  { x: -halfX, y: cradleLipOutY }
                ]
              : [
                  { x: -halfX, y: -cradleLipOutY },
                  ...outSplits.map(v => ({ x: v, y: -cradleLipOutY })),
                  { x: +halfX, y: -cradleLipOutY },
                  { x: +halfX, y: -lipInY },
                  { x: +xKeyOuter, y: -lipInY },
                  { x: +xKeyInner, y: -(lipInY - keyDepthY) },
                  { x: -xKeyInner, y: -(lipInY - keyDepthY) },
                  { x: -xKeyOuter, y: -lipInY },
                  { x: -halfX, y: -lipInY }
                ]);
            const deckSeat = ensureCCW2D(sign > 0
              ? [
                  { x: -halfX, y: motorR },
                  { x: +halfX, y: motorR },
                  { x: +halfX, y: yG0Top },
                  { x: +halfX, y: yG1Top },
                  { x: +halfX, y: lipInY },
                  { x: +xKeyOuter, y: lipInY },
                  { x: +xKeyInner, y: lipInY - keyDepthY },
                  { x: -xKeyInner, y: lipInY - keyDepthY },
                  { x: -xKeyOuter, y: lipInY },
                  { x: -halfX, y: lipInY },
                  { x: -halfX, y: yG1Top },
                  { x: -halfX, y: yG0Top }
                ]
              : [
                  { x: -halfX, y: -lipInY },
                  { x: -xKeyOuter, y: -lipInY },
                  { x: -xKeyInner, y: -(lipInY - keyDepthY) },
                  { x: +xKeyInner, y: -(lipInY - keyDepthY) },
                  { x: +xKeyOuter, y: -lipInY },
                  { x: +halfX, y: -lipInY },
                  { x: +halfX, y: -yG1Top },
                  { x: +halfX, y: -yG0Top },
                  { x: +halfX, y: -motorR },
                  { x: -halfX, y: -motorR },
                  { x: -halfX, y: -yG0Top },
                  { x: -halfX, y: -yG1Top }
                ]);
            mb.addTriangulatedZ(deckSeat, [boltSq], zTopL, true);
            mb.addWallLoop(lipPoly, zTopL, zLipTopL, false);
            mb.addTriangulatedZ(lipPoly, [], zLipTopL, true);
          }
        }
      }
    };

    buildPillarHalf(+1);
    buildPillarHalf(-1);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'motor_rear_cradle',
      name: `${params.motorName} Self-Aligning V-Track Rear Support Cradle`,
      category: 'motor',
      filename: '11_motor_rear_cradle.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_GF_RED', 'Directly cradles the hot 775 DC motor can (65–80°C under load) — 95–100°C HDT & high stiffness prevent motor sag or softening.'),
      assemblyTransform: {
        position: [mc.centerX, kin.motorY, zDeck],
        rotation: [0, 0, 0]
      },
      explodedOffset: [-28, 38, 18],
      printOrientationNote: 'ABS-GF — Red (41200). Print UPRIGHT flat on its bottom base at Z=0 (4 walls, 35% gyroid, ZERO supports!). Underside 45° female V-groove glides over the base deck\'s raised V-rail, 4× 45° ear gussets stiffen the mounting tabs, outer-Y captive M4 nut pockets load effortlessly, and the rear zip-tie bridge anchors the motor power leads.'
    }));

    // 1b. PRINTABLE: Bolted Top Motor Clamp Strap (11b_motor_clamp_strap.stl)
    //     Slots directly between 11_motor_rear_cradle's raised Y-stops and engages its 45-deg
    //     X-centering teeth via matching notched outer ear ends (zero X/Y drift during assembly!)
    {
      const mbCap = new ManifoldMeshBuilder();
      const capW = mc.widthX;
      const capMid0 = capW * 0.5 - chHW;
      const capMid1 = capW * 0.5 + chHW;
      const cKeyL0 = capW * 0.5 - xKeyOuter;
      const cKeyL1 = capW * 0.5 - xKeyInner;
      const cKeyR1 = capW * 0.5 + xKeyInner;
      const cKeyR0 = capW * 0.5 + xKeyOuter;
      const zCapBot = zTop + 0.4; // 0.4 mm clamping compression gap!
      const zEarTop = zCapBot + 6.0;
      const outerR = motorR + 3.8;
      // Keep outer arch STRICTLY clear of the M4 hex bolt head corners (4.04 mm + 0.65 mm wrench margin!) on every motor preset!
      const boltHeadClear = Math.max(chHW + 0.8, kin.boltHexAF / Math.sqrt(3) + 0.65);
      const aEarMin = Math.asin(Math.max(-0.9, Math.min(0.9, (zEarTop - zCenter) / outerR)));
      const aEarLim = Math.acos(Math.max(-0.95, Math.min(0.95, (boltDY - boltHeadClear) / outerR)));
      const aEar = Math.max(aEarMin, aEarLim);

      const innerArcPts = [];
      for (let i = 0; i <= segs; i++) {
        const a = Math.PI - (i / segs) * Math.PI;
        const px = Math.cos(a) * motorR;
        const pz = zCenter + Math.sin(a) * motorR;
        if (pz > zCapBot + 0.05) innerArcPts.push({ x: px, y: pz });
      }
      const xInnerStart = Math.sqrt(Math.max(1, motorR * motorR - (zCapBot - zCenter) ** 2));
      const innerArch = [{ x: -xInnerStart, y: zCapBot }, ...innerArcPts, { x: xInnerStart, y: zCapBot }];

      const outerArch = Array.from({ length: segs + 1 }, (_, i) => {
        const a = aEar + (i / segs) * (Math.PI - 2 * aEar);
        return { x: Math.cos(a) * outerR, y: zCenter + Math.sin(a) * outerR };
      });
      // Flat horizontal M4 hex bolt-head landing extends strictly past the bolt head before stepping vertically to outerArch!
      const landX = Math.min(boltDY - chHW - 0.15, outerArch[0].x);
      const needsStep = outerArch[0].y > zEarTop + 0.05;
      const outerArchWithLandings = needsStep
        ? [{ x: +landX, y: zEarTop }, ...outerArch, { x: -landX, y: zEarTop }]
        : outerArch;

      const strapNotchedY = strapHalfY - keyDepthY; // Exact uniform `tol` clearance against cradle's centering teeth!
      const earCh = 1.6; // Crisp chamfered outer bolt-ear top corners for refined industrial finish!
      const makeStrapSolid = (endY) => ensureCCW2D([
        { x: -endY, y: zCapBot },
        { x: -boltDY - chHW, y: zCapBot },
        { x: -boltDY + chHW, y: zCapBot },
        ...innerArch,
        { x: boltDY - chHW, y: zCapBot },
        { x: boltDY + chHW, y: zCapBot },
        { x: endY, y: zCapBot },
        { x: endY, y: zEarTop - earCh },
        { x: endY - earCh, y: zEarTop },
        { x: boltDY + chHW, y: zEarTop },
        { x: boltDY - chHW, y: zEarTop },
        ...outerArchWithLandings,
        { x: -boltDY + chHW, y: zEarTop },
        { x: -boltDY - chHW, y: zEarTop },
        { x: -endY + earCh, y: zEarTop },
        { x: -endY, y: zEarTop - earCh }
      ]);

      const strapOuter = makeStrapSolid(strapHalfY);
      const strapNotched = makeStrapSolid(strapNotchedY);

      const strapMidCenter = ensureCCW2D([
        { x: -boltDY + chHW, y: zCapBot },
        ...innerArch,
        { x: boltDY - chHW, y: zCapBot },
        { x: boltDY - chHW, y: zEarTop },
        ...outerArchWithLandings,
        { x: -boltDY + chHW, y: zEarTop }
      ]);
      const strapMidLeft = ensureCCW2D([
        { x: -strapNotchedY, y: zCapBot }, { x: -boltDY - chHW, y: zCapBot },
        { x: -boltDY - chHW, y: zEarTop }, { x: -strapNotchedY + earCh, y: zEarTop },
        { x: -strapNotchedY, y: zEarTop - earCh }
      ]);
      const strapMidRight = ensureCCW2D([
        { x: boltDY + chHW, y: zCapBot }, { x: strapNotchedY, y: zCapBot },
        { x: strapNotchedY, y: zEarTop - earCh }, { x: strapNotchedY - earCh, y: zEarTop },
        { x: boltDY + chHW, y: zEarTop }
      ]);
      const strapSlotL = ensureCCW2D([
        { x: -boltDY - chHW, y: zCapBot }, { x: -boltDY + chHW, y: zCapBot },
        { x: -boltDY + chHW, y: zEarTop }, { x: -boltDY - chHW, y: zEarTop }
      ]);
      const strapSlotR = ensureCCW2D([
        { x: boltDY - chHW, y: zCapBot }, { x: boltDY + chHW, y: zCapBot },
        { x: boltDY + chHW, y: zEarTop }, { x: boltDY - chHW, y: zEarTop }
      ]);

      mbCap.addTriangulatedZ(strapOuter, [], 0, false);
      mbCap.addWallLoop(strapOuter, 0, cKeyL0, false);
      addLoftWallLoop(mbCap, strapOuter, strapNotched, cKeyL0, cKeyL1, false);
      mbCap.addWallLoop(strapNotched, cKeyL1, capMid0, false);
      mbCap.addTriangulatedZ(strapSlotL, [], capMid0, true);
      mbCap.addTriangulatedZ(strapSlotR, [], capMid0, true);
      mbCap.addWallLoop(strapMidLeft, capMid0, capMid1, false);
      mbCap.addWallLoop(strapMidCenter, capMid0, capMid1, false);
      mbCap.addWallLoop(strapMidRight, capMid0, capMid1, false);
      mbCap.addTriangulatedZ(strapSlotL, [], capMid1, false);
      mbCap.addTriangulatedZ(strapSlotR, [], capMid1, false);
      mbCap.addWallLoop(strapNotched, capMid1, cKeyR1, false);
      addLoftWallLoop(mbCap, strapNotched, strapOuter, cKeyR1, cKeyR0, false);
      mbCap.addWallLoop(strapOuter, cKeyR0, capW, false);
      mbCap.addTriangulatedZ(strapOuter, [], capW, true);
      mbCap.ensureOutwardWinding();

      parts.push(createPart({
        id: 'motor_clamp_strap',
        name: `${params.motorName} Self-Centering Top Retention Clamp Strap`,
        category: 'motor',
        filename: '11b_motor_clamp_strap.stl',
        mesh: mbCap,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_GF_RED', 'Direct contact with the warm 775 motor housing — high HDT and zero bolt-clamping creep.', { alt: true }),
        assemblyTransform: {
          position: [mc.centerX - capW * 0.5, kin.motorY, 0],
          rotation: SIDE_PROFILE_POS
        },
        explodedOffset: [-28, 38, 56],
        printOrientationNote: 'ABS-GF — Red (41200). Print flat on its side at Z=0 (4 walls, ZERO supports!). Notched ear ends drop straight into 11_motor_rear_cradle\'s raised Y-stops and 45° X-centering teeth to self-align on both axes before bolting.'
      }));
    }

    // 1c. PRINTABLE: 2× 2.0 mm Motor Mount SHCS Standoff Washers (11c_motor_mount_washer_top/bot.stl)
    //     Allows on-hand M4×12 SHCS bolts to achieve exact 6.0 mm safe front thread engagement into the 775 motor
    //     through the 4.0 mm spine flange while clearing the GT2 belt by +3.9 mm and Ø16 pulley flange by +3.0 mm!
    if ((kin.motorMountSpacerT || 0) >= 0.4) {
      const spT = kin.motorMountSpacerT;
      const pitchHalf = params.motorMountPitch * 0.5;
      const wMb = new ManifoldMeshBuilder();
      addTube(wMb, 0, 0, 0, spT, 4.5, kin.m4HoleR, 32, 0.25, 0.15);
      wMb.ensureOutwardWinding();
      wMb.shiftToBedOrigin(true);

      [
        { tag: 'top', label: 'Upper', zSign: +1 },
        { tag: 'bot', label: 'Lower', zSign: -1 }
      ].forEach(({ tag, label, zSign }) => {
        parts.push(createPart({
          id: `motor_mount_washer_${tag}`,
          name: `${label} Motor Mount M4×12 Standoff Washer (${spT.toFixed(1)} mm)`,
          category: 'motor',
          filename: `11c_motor_mount_washer_${tag}.stl`,
          mesh: wMb,
          printable: true,
          qty: 1,
          ...partFilamentSpec('ABS_BLACK', 'Zero-creep heat-resistant ABS standoff washer gives on-hand M4×12 SHCS exact 6.0 mm safe thread engagement into the 775 motor face.', { alt: true }),
          assemblyTransform: {
            position: [kin.spineOuterX, kin.motorY, kin.motorZ + zSign * pitchHalf],
            rotation: [0, Math.PI * 0.5, 0]
          },
          explodedOffset: [42, 12, zSign * 6],
          printOrientationNote: `ABS — Black (40101). Print flat on Z=0 (100% walls, ZERO supports). Place under each M4×12 SHCS head on the +X motor flange for exact ${(params.motorSafeThreadDepth || 6.0).toFixed(0)} mm thread depth.`
        }));
      });
    }
  }

  // =========================================================================
  // 2. PRINTABLE (Optional): Bolted 3-Point Dry Upper-Right Secondary GT2 Belt Safety Cover
  //    Encloses the 60T driven pulley, ±3.5 mm slotted 20T motor pulley, drive shaft end,
  //    AND GT2 backside idler tensioner with >= 2.8 mm internal clearance, and bolts solidly
  //    onto cframe_drive_spine via 3 full-depth corner mounting bosses (ZERO floating!).
  // =========================================================================
  if (params.includeBeltCover) {
    const mb = new ManifoldMeshBuilder();
    const wallT = 3.2;
    const coverDepth = kin.beltCoverOuterX - kin.spineOuterX;
    const gt = kin.gt2Tensioner;
    const [bRearTop, bRearBot, bFrontTop] = kin.beltCoverBolts;

    const rDrvClear = kin.drivenPulleyFlangeR + 5.0;
    const rMotClear = Math.max(kin.motorPulleyFlangeR + 6.5, 19.0);
    const y0 = Math.min(kin.pDrive.y - rDrvClear, bFrontTop.y - 6.0);
    const y1 = Math.max(kin.motorY + gt.motorSlotTravel + rMotClear + 2.0, bRearTop.y + 6.0);
    // Keep bottom cleanly clear of the flush rear base top deck (Z = tableBottomZ) while enclosing BOTH
    // the high 60T driven pulley AND the lowered motor 20T pinion cleanly with a tapered low-profile roof!
    const z0 = Math.max(
      kin.tableBottomZ + 2.0,
      Math.min(
        kin.pDrive.z - rDrvClear - 1.5,
        kin.motorZ - rMotClear - 1.5,
        bRearBot.z - 5.5
      )
    );
    const z1Front = Math.max(
      kin.pDrive.z + rDrvClear + 1.5,
      bFrontTop.z + 5.8
    );
    const z1Rear = Math.min(
      kin.zMotorPodTop - 0.6,
      Math.max(
        kin.motorZ + rMotClear + 1.5,
        bRearTop.z + 5.8
      )
    );
    const z1Mid = Math.min(
      kin.zMotorTop - 0.8,
      Math.max(
        z1Rear,
        gt.zMax + gt.idlerFlangeR + wallT + 1.8
      )
    );
    const z1 = Math.max(z1Front, z1Mid, z1Rear);

    // Notched inner cavity leaves 3 solid full-depth perimeter mounting boss pads around
    // bRearTop, bRearBot, and bFrontTop while clearing the 20T & 60T pulleys & GT2 idler,
    // plus a sleek 45° elevated front-bottom relief clearing 02_removable_worktable on ALL presets!
    const inY0 = y0 + wallT;
    const inY1 = y1 - wallT;
    const inZ0 = z0 + wallT;
    const inZ1Front = z1Front - wallT;
    const inZ1Mid = z1Mid - wallT;
    const inZ1Rear = z1Rear - wallT;
    const bossPad = 5.2; // >= 3.0 mm solid wall around M4 through-bore!
    const notchRearY = Math.min(inY1 - 4.0, bRearTop.y - bossPad);
    const notchRearTopZ = Math.min(inZ1Rear - 3.5, bRearTop.z - bossPad);
    const notchRearBotZ = Math.max(inZ0 + 4.0, bRearBot.z + bossPad);
    const notchFrontY = Math.max(inY0 + 4.0, bFrontTop.y + bossPad);
    const notchFrontTopZ = Math.min(inZ1Front - 3.5, bFrontTop.z - bossPad);

    const zFrontBot = Math.min(kin.pDrive.z - rDrvClear - 1.5, Math.max(z0, kin.tableTopZ + 3.5));
    const yStepStart = Math.max(y0 + 14.0, kin.tableMaxY + 4.5, kin.sumpRearWallOuterY + 2.0);
    const yStepEnd = yStepStart + Math.max(8.0, zFrontBot - z0);
    const needFrontRelief = (zFrontBot > z0 + 1.0) && (yStepEnd < notchRearY - 12.0) && (zFrontBot + wallT < notchFrontTopZ - 10.0);

    // Sleek tapered upper roof following the 60T -> GT2 idler -> lowered 20T motor pod slope!
    const useTaperedRoof = (z1Front > z1Rear + 5.0) && (notchRearY - notchFrontY > 45.0);
    const yRoofFrontEnd = Math.max(notchFrontY + 8.0, Math.min(gt.y - gt.idlerFlangeR - 4.0, kin.pDrive.y + rDrvClear * 0.72));
    const yRoofGt2Knee = Math.max(yRoofFrontEnd + 10.0, Math.min(notchRearY - 14.0, gt.y + gt.idlerFlangeR + 3.5));
    const yRoofRearStart = Math.min(notchRearY - 4.0, Math.max(yRoofGt2Knee + 8.0, yRoofGt2Knee + (z1Mid - z1Rear) * 1.15));

    const outerRoofPts = useTaperedRoof
      ? [
          { x: y1,             y: z1Rear,  r: 8.5 },
          { x: yRoofRearStart, y: z1Rear,  r: 10.0 },
          ...(z1Mid > z1Rear + 2.5 ? [{ x: yRoofGt2Knee, y: z1Mid, r: 10.0 }] : []),
          ...(z1Front > z1Mid + 2.5 ? [{ x: yRoofFrontEnd, y: z1Front, r: 10.0 }] : []),
          { x: y0,             y: z1Front, r: 8.5 }
        ]
      : [
          { x: y1, y: z1, r: 8.5 },
          { x: y0, y: z1, r: 8.5 }
        ];

    const outerCover = ensureCCW2D(filletPolygon2D([
      ...(needFrontRelief
        ? [
            { x: y0,         y: zFrontBot, r: 7.0 },
            { x: yStepStart, y: zFrontBot, r: 6.5 },
            { x: yStepEnd,   y: z0,        r: 7.0 }
          ]
        : [{ x: y0, y: z0, r: 8.5 }]),
      { x: y1, y: z0, r: 8.5 },
      ...outerRoofPts
    ], 6));

    const inZFrontBot = zFrontBot + wallT;
    const inStepStart = yStepStart + 1.4;
    const inStepEnd = yStepEnd + 1.4;

    const innerRoofPts = useTaperedRoof
      ? [
          { x: notchRearY,              y: inZ1Rear },
          { x: yRoofRearStart - 1.5,    y: inZ1Rear },
          ...(z1Mid > z1Rear + 2.5 ? [{ x: yRoofGt2Knee - 1.5, y: inZ1Mid }] : []),
          ...(z1Front > z1Mid + 2.5 ? [{ x: yRoofFrontEnd - 1.5, y: inZ1Front }] : []),
          { x: notchFrontY,             y: inZ1Front }
        ]
      : [
          { x: notchRearY,  y: z1 - wallT },
          { x: notchFrontY, y: z1 - wallT }
        ];

    const innerCavity = ensureCCW2D([
      ...(needFrontRelief
        ? [
            { x: inY0,        y: inZFrontBot },
            { x: inStepStart, y: inZFrontBot },
            { x: inStepEnd,   y: inZ0 }
          ]
        : [{ x: inY0, y: inZ0 }]),
      { x: notchRearY,  y: inZ0 },
      { x: notchRearY,  y: notchRearBotZ },
      { x: inY1,        y: notchRearBotZ },
      { x: inY1,        y: notchRearTopZ },
      { x: notchRearY,  y: notchRearTopZ },
      ...innerRoofPts,
      { x: notchFrontY, y: notchFrontTopZ },
      { x: inY0,        y: notchFrontTopZ }
    ]);

    const coverBoltHoles = kin.beltCoverBolts.map(b => makeCircle2D(b.y, b.z, kin.boltHoleR, 22));

    // Align the 3 cooling vent slots along the tilted secondary GT2 belt axis (clipped cleanly inside tapered innerCavity!)
    const dyBelt = kin.motorY - kin.pDrive.y;
    const dzBelt = kin.motorZ - kin.pDrive.z;
    const lenBelt = Math.max(1.0, Math.hypot(dyBelt, dzBelt));
    const uBeltY = dyBelt / lenBelt;
    const uBeltZ = dzBelt / lenBelt;
    const nBeltY = -uBeltZ;
    const nBeltZ = uBeltY;
    const safeY0 = Math.max(inY0 + 5.0, notchFrontY + 3.0, needFrontRelief ? (inStepEnd + 4.0) : inY0);
    const safeY1 = notchRearY - 4.5;
    const safeZ0 = inZ0 + 5.0;
    const safeZ1 = Math.min(inZ1Front, inZ1Rear) - 5.0;
    const clipSegToBox = (ax, ay, bx, by, xMin, xMax, yMin, yMax) => {
      let t0 = 0, t1 = 1;
      const dx = bx - ax, dy = by - ay;
      const checks = [
        [-dx, ax - xMin],
        [dx, xMax - ax],
        [-dy, ay - yMin],
        [dy, yMax - ay]
      ];
      for (const [p, q] of checks) {
        if (Math.abs(p) < 1e-8) {
          if (q < 0) return null;
        } else {
          const r = q / p;
          if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
          else { if (r < t0) return null; if (r < t1) t1 = r; }
        }
      }
      if (t1 <= t0) return null;
      return { ax: ax + t0 * dx, ay: ay + t0 * dy, bx: ax + t1 * dx, by: ay + t1 * dy };
    };
    const sStart = kin.drivenPulleyFlangeR + 5.5;
    const sEnd = Math.max(sStart + 14.0, lenBelt - (kin.motorPulleyFlangeR + 9.0));
    const ventSlots = [];
    for (const off of [-8.5, 0, +8.5]) {
      const ax = kin.pDrive.y + sStart * uBeltY + off * nBeltY;
      const ay = kin.pDrive.z + sStart * uBeltZ + off * nBeltZ;
      const bx = kin.pDrive.y + sEnd * uBeltY + off * nBeltY;
      const by = kin.pDrive.z + sEnd * uBeltZ + off * nBeltZ;
      const cl = clipSegToBox(ax, ay, bx, by, safeY0, safeY1, safeZ0, safeZ1);
      if (cl && Math.hypot(cl.bx - cl.ax, cl.by - cl.ay) >= 10.0) {
        ventSlots.push(makeSlot2D(cl.ax, cl.ay, cl.bx, cl.by, 3.6, 8));
      }
    }

    const ci = kin.beltCoverInterlock;
    const spigotBaseRings = kin.beltCoverBolts.map(b => makeCircle2D(b.y, b.z, ci.spigotR, 28));
    const spigotTipRings = kin.beltCoverBolts.map(b => makeCircle2D(b.y, b.z, ci.spigotR - ci.spigotChamf, 28));

    // Layer 0 [0 .. wallT]: Closed outer face with cooling vents + 3 bolt bores
    mb.addTriangulatedZ(outerCover, [...ventSlots, ...coverBoltHoles], 0, false);
    mb.addWallLoop(outerCover, 0, wallT, false);
    ventSlots.forEach(v => mb.addWallLoop(v, 0, wallT, true));
    coverBoltHoles.forEach(h => mb.addWallLoop(h, 0, wallT, true));

    // Step at wallT: interior belt cavity opens (+z) while cooling vents remain through-slots inside innerCavity!
    mb.addTriangulatedZ(innerCavity, ventSlots, wallT, true);

    // Layer 1 [wallT .. coverDepth]: Perimeter walls & 3 solid corner mounting boss pads
    mb.addWallLoop(outerCover, wallT, coverDepth, false);
    mb.addWallLoop(innerCavity, wallT, coverDepth, true);
    coverBoltHoles.forEach(h => mb.addWallLoop(h, wallT, coverDepth, true));

    // Step at coverDepth: mating rim seats flush on spineOuterX while 3 concentric self-centering spigots rise UP (+z)!
    mb.addTriangulatedZ(outerCover, [innerCavity, ...spigotBaseRings], coverDepth, true);
    const zSpigotChamf = coverDepth + ci.spigotH - ci.spigotChamf;
    const zSpigotTop = coverDepth + ci.spigotH;
    kin.beltCoverBolts.forEach((_, i) => {
      mb.addWallLoop(spigotBaseRings[i], coverDepth, zSpigotChamf, false);
      addLoftWallLoop(mb, spigotBaseRings[i], spigotTipRings[i], zSpigotChamf, zSpigotTop, false);
      mb.addWallLoop(coverBoltHoles[i], coverDepth, zSpigotTop, true);
      mb.addTriangulatedZ(spigotTipRings[i], [coverBoltHoles[i]], zSpigotTop, true);
    });
    mb.ensureOutwardWinding();
    mb.transformInPlace((x, y, z) => [-x, y, z]);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'belt_safety_cover',
      name: 'Self-Locating 3-Point Secondary GT2 Motor Belt Safety Cover',
      category: 'motor',
      filename: '12_upper_belt_cover.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_BLACK', 'Heat-resistant enclosure right beside the 775 motor shaft & GT2 belt bay; tough satin black shroud.', { alt: true }),
      opacity: 0.92,
      cutawayGroup: true,
      assemblyTransform: {
        position: [kin.beltCoverOuterX, 0, 0],
        rotation: SIDE_PROFILE_NEG
      },
      explodedOffset: [98, 0, 0],
      printOrientationNote: 'ABS — Black (40101). Print flat on its closed outer face (Z=0, 3–4 walls, ZERO supports!). 3 raised chamfered alignment spigots around the corner bolt bosses drop straight into matching 45° sockets on 03_cframe_drive_spine.stl so the cover self-centers while you thread the 3 M4 bolts.'
    }));
  }

  // =========================================================================
  // 2b. PRINTABLE: Secondary GT2 Belt Tensioner System (12a Block, 12b Knob,
  //     12c Flanged Backside Idler over On-Hand 624ZZ, 12d Stepped Retainer Spacer)
  // =========================================================================
  {
    const gt = kin.gt2Tensioner;
    const tol = params.slidingClearance;
    const gt2IdlerSpinRatio = kin.drivenPulleyPitchR / (gt.idlerR + 0.7);
    const gt2BoltLen = gt.leadBoltLenMm || 30;

    // 2b-i. Flush-Recessed Sliding Carriage Block (12a_gt2_tensioner_block.stl)
    //       2.0 mm -X retention flange nests 100% sub-flush inside 03_cframe_drive_spine's 2.3 mm recessed pocket
    //       so 06_full_splash_shroud seals flush (0.15 mm) right behind P7/P_drive/P8 with ZERO motor spray gap!
    const gt2LeadDimpleDepth = 0.8;
    {
      const mb = new ManifoldMeshBuilder();
      const flangeT = gt.flangeT;
      const hexD = 3.5; // Recessed cleanly into body so verified 3.0 mm M4 hex head stays 100% inside X >= spineInnerX!
      const blockW = gt.slotW - 2 * tol;
      const blockH = gt.blockBotH + gt.blockTopH;
      const totalW = (kin.spineOuterX + 0.35) - gt.blockStartX; // 0.35 mm proud on +X side so M4 axle clamps spacer without binding spine!

      const flangeRect = makeRoundedRect2D(0, 0, blockW + gt.flangePadY * 2, blockH + gt.flangePadZ * 2, 1.8, 4);
      const m4Bore = makeCircle2D(0, 0, kin.m4HoleR, 28);
      const m4Hex = makeHex2D(0, 0, kin.m4BoltHexAF || kin.m4HexAF);

      const wLeadLocal = kin.leadCenterX - gt.blockStartX;
      const wSeat0 = Math.max(hexD + 0.8, wLeadLocal - 3.0);
      const wSeat1 = Math.min(totalW - 0.8, wLeadLocal + 3.0);
      const hw = blockW * 0.5;
      const hh = blockH * 0.5;
      const seatTopHW = Math.min(hw - 1.8, 3.2);
      const seatBotHW = Math.max(1.8, seatTopHW - gt2LeadDimpleDepth);
      // Exact vertex-matched top-edge splits at ±seatTopHW so dimple notch transitions with ZERO T-junctions!
      const bodyRect = ensureCCW2D([
        { x: -hw + 1.5, y: -hh },
        { x: +hw - 1.5, y: -hh },
        { x: +hw, y: -hh + 1.5 },
        { x: +hw, y: +hh - 1.5 },
        { x: +hw - 1.5, y: +hh },
        { x: +seatTopHW, y: +hh },
        { x: -seatTopHW, y: +hh },
        { x: -hw + 1.5, y: +hh },
        { x: -hw, y: +hh - 1.5 },
        { x: -hw, y: -hh + 1.5 }
      ]);
      const bodyDimpled = ensureCCW2D([
        { x: -hw + 1.5, y: -hh },
        { x: +hw - 1.5, y: -hh },
        { x: +hw, y: -hh + 1.5 },
        { x: +hw, y: +hh - 1.5 },
        { x: +hw - 1.5, y: +hh },
        { x: +seatTopHW, y: +hh },
        { x: +seatBotHW, y: +hh - gt2LeadDimpleDepth },
        { x: -seatBotHW, y: +hh - gt2LeadDimpleDepth },
        { x: -seatTopHW, y: +hh },
        { x: -hw + 1.5, y: +hh },
        { x: -hw, y: +hh - 1.5 },
        { x: -hw, y: -hh + 1.5 }
      ]);
      const dimpleCap = ensureCCW2D([
        { x: -seatBotHW, y: +hh - gt2LeadDimpleDepth },
        { x: +seatBotHW, y: +hh - gt2LeadDimpleDepth },
        { x: +seatTopHW, y: +hh },
        { x: -seatTopHW, y: +hh }
      ]);

      mb.addTriangulatedZ(flangeRect, [m4Hex], 0, false);
      mb.addWallLoop(flangeRect, 0, flangeT, false);
      mb.addWallLoop(m4Hex, 0, flangeT, true);
      mb.addTriangulatedZ(flangeRect, [bodyRect], flangeT, true);
      mb.addWallLoop(bodyRect, flangeT, hexD, false);
      mb.addWallLoop(m4Hex, flangeT, hexD, true);
      mb.addTriangulatedZ(m4Hex, [m4Bore], hexD, false);
      mb.addWallLoop(bodyRect, hexD, wSeat0, false);
      mb.addWallLoop(m4Bore, hexD, wSeat0, true);
      mb.addTriangulatedZ(dimpleCap, [], wSeat0, true);
      mb.addWallLoop(bodyDimpled, wSeat0, wSeat1, false);
      mb.addWallLoop(m4Bore, wSeat0, wSeat1, true);
      mb.addTriangulatedZ(dimpleCap, [], wSeat1, false);
      mb.addWallLoop(bodyRect, wSeat1, totalW, false);
      mb.addWallLoop(m4Bore, wSeat1, totalW, true);
      mb.addTriangulatedZ(bodyRect, [m4Bore], totalW, true);
      mb.ensureOutwardWinding();

      parts.push(createPart({
        id: 'gt2_tensioner_block',
        name: 'Secondary GT2 Belt Tensioner Sliding Block',
        category: 'motor',
        filename: '12a_gt2_tensioner_block.stl',
        mesh: mb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Smooth unfilled ABS slides cleanly in the ABS-GF rear spine track right next to the warm motor with zero creep.'),
        assemblyTransform: {
          position: [gt.blockStartX, gt.y, gt.zActive],
          rotation: SIDE_PROFILE_POS
        },
        explodedOffset: [-26, 4, 24],
        printOrientationNote: 'ABS — Black (40101). Print flat on Z=0 (4 walls, recessed -X flange & M4 hex socket down, ZERO supports). Nests flush inside 03_cframe_drive_spine\'s 2.3 mm pocket so 06_full_splash_shroud seals tight behind the pulleys!'
      }));
    }

    // 2b-ii. Compact Knurled M5×30 Top GT2 Belt Tensioner Knob (12b_gt2_tensioner_knob.stl)
    //        Slim Ø13.5 mm × 8.2 mm fluted grip stays strictly right of spineInnerX AND clears zMotorTop
    //        by +1.7 mm across the full 0..12 mm tensioner drop with on-hand M5×30 Hex!
    {
      const mb = new ManifoldMeshBuilder();
      const knobH = 8.2;
      const stemH = 0.0;
      const hexD = 4.2;
      addKnurledKnob(mb, {
        outerR: kin.fullSplashShroud.gt2KnobOuterR,
        fluteDepth: 0.85,
        flutes: 12,
        height: knobH,
        stemR: Math.min(5.5, kin.fullSplashShroud.gt2KnobOuterR - 1.1),
        stemHeight: stemH,
        boreR: 2.75,
        hexAF: kin.m5HexAF || 8.35,
        hexDepth: hexD
      });
      mb.ensureOutwardWinding();
      mb.shiftToBedOrigin(true);

      const zTip = gt.zActive + gt.blockTopH - gt2LeadDimpleDepth;
      const zKnobTop = zTip + gt2BoltLen + hexD;

      parts.push(createPart({
        id: 'gt2_tensioner_knob',
        name: 'Knurled Secondary GT2 Belt Tensioner Knob (M5)',
        category: 'motor',
        filename: '12b_gt2_tensioner_knob.stl',
        mesh: mb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('PLA_TOUGH_YELLOW', 'High-visibility safety-yellow adjustment knob on the cool top exterior above the belt bay.'),
        assemblyTransform: {
          position: [kin.leadCenterX, gt.y, zKnobTop],
          rotation: [Math.PI, 0, 0]
        },
        explodedOffset: [0, 4, 64],
        printOrientationNote: `PLA Tough+ — Yellow (12401). Print flat on Z=0 (5 walls). Press an M5×${gt2BoltLen} hex bolt head into the top socket and thread down through the spine's captive M5 nut (turn CW to tighten GT2 belt!).`
      }));
    }

    // 2b-iii. Flanged Smooth GT2 Backside Idler Pulley (12c_gt2_tensioner_idler.stl, houses 1× 624ZZ w/ Snap-Fit Lip
    //         + widened 45° self-supporting backside 7 mm socket tool well for tightening the recessed M4 Nyloc nut!)
    {
      const mb = new ManifoldMeshBuilder();
      const pocketDepth = gt.pocketDepth;
      const snapLip = kin.miniBearingSnapLip;
      const absShrinkNote = params.absBearingShrinkagePct > 0.01
        ? ` Includes +${params.absBearingShrinkagePct.toFixed(1)}% ABS cooling shrinkage comp (Ø${(gt.bearingPocketR * 2).toFixed(2)} mm CAD pocket).`
        : '';
      addGroovedPulley(mb, {
        outerR: gt.idlerFlangeR,
        grooveR: gt.idlerR,
        width: gt.idlerW,
        bottomFlangeThick: gt.idlerFlangeBot,
        topFlangeBevel: gt.idlerTopBevel,
        topFlangeRim: gt.idlerTopRim,
        flatChamfer: 0.15,
        grooveType: 'flat',
        boreR: gt.boreR, // Ø11.70 mm bearing-stop bore (clears Ø11.0 mm 7 mm socket while retaining 624ZZ outer race!)
        bearingPocketR: gt.bearingPocketR,
        bearingPocketDepth: pocketDepth,
        bearingSnapLip: snapLip,
        doubleBearingPocket: false,
        backCounterboreR: gt.backCounterboreR, // Ø13.00 mm backside tool well tapering at 45° to Ø11.70 mm stop bore!
        backShelfThick: gt.backShelfThick,
        backMouthChamfer: gt.backMouthChamfer,
        lipChamfer: 0.35,
        segments: 48
      });
      mb.ensureOutwardWinding();
      mb.shiftToBedOrigin(true);

      parts.push(createPart({
        id: 'gt2_tensioner_idler',
        name: `Secondary GT2 Backside Tensioner Idler (624ZZ${snapLip > 0.01 ? ', Snap-Fit' : ''})`,
        category: 'motor',
        filename: '12c_gt2_tensioner_idler.stl',
        mesh: mb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Smooth non-abrasive belt contact (no fibers to wear GT2 backing), heat-resistant inside belt bay, and ductile enough to snap-fit the 624ZZ bearing cleanly.'),
        assemblyTransform: {
          position: [kin.beltPlaneX + gt.idlerBeltCenterZ, gt.y, gt.zActive],
          rotation: [0, -Math.PI * 0.5, 0]
        },
        explodedOffset: [64, 4, 24],
        animation: {
          axis: 'z',
          pivot: [0, 0, gt.idlerBeltCenterZ],
          speedMultiplier: +gt2IdlerSpinRatio // Local +z points -X, so + spins CW in (Y,Z) (opposite to CCW driven/motor!)
        },
        printOrientationNote: snapLip > 0.01
          ? `ABS — Black (40101). Print flat on Z=0 (0.16 mm layers, 4 walls, 624ZZ snap-fit pocket UP — ZERO supports!). Widened Ø${(gt.backCounterboreR * 2).toFixed(1)}→Ø${(gt.boreR * 2).toFixed(1)} mm 45° backside tool well admits a 7 mm socket wrench right onto the recessed M4 Nyloc nut. Press one 624ZZ (4×13×5 mm) bearing past the ${snapLip.toFixed(2)} mm snap lip until it clicks home.${absShrinkNote}`
          : `ABS — Black (40101). Print flat on Z=0 (0.16 mm layers, 624ZZ bearing pocket UP — ZERO supports!). Widened Ø${(gt.backCounterboreR * 2).toFixed(1)}→Ø${(gt.boreR * 2).toFixed(1)} mm 45° backside tool well admits a 7 mm socket wrench right onto the recessed M4 Nyloc nut.${absShrinkNote}`
      }));
    }

    // 2b-iv. Stepped Spine-Capturing Spacer Sleeve (12d_gt2_idler_spacer.stl)
    //        Ø18 mm base flange overlaps the 14 mm spine slot with 0.35 mm free-sliding clearance
    //        while the Ø7 mm top hub passes cleanly past the snap lip to press strictly against the 624ZZ inner race!
    {
      const mb = new ManifoldMeshBuilder();
      const xStart = kin.spineOuterX + 0.35;
      const xEnd = gt.bearingStartX - 0.02;
      const spacerLen = Math.max(1.6, xEnd - xStart);
      const flangeH = Math.min(1.6, spacerLen * 0.52, Math.max(0.8, gt.idlerLeftFaceX - xStart - 0.25));
      const rFlange = gt.slotW * 0.5 + 2.0; // Ø18 mm captures +X face of spine slot!
      const rHub = kin.miniBearingSafeLandR; // Verified Ø5.86 mm <= Ø6.10 mm 624ZZ inner race land (zero shield drag!)
      const rBore = kin.m4HoleR;

      addRevolveProfile(mb, [
        { r: rBore, z: 0 },
        { r: rFlange - 0.25, z: 0 },
        { r: rFlange, z: 0.25 },
        { r: rFlange, z: flangeH - 0.2 },
        { r: rFlange - 0.2, z: flangeH },
        { r: rHub, z: flangeH },
        { r: rHub, z: spacerLen - 0.2 },
        { r: rHub - 0.2, z: spacerLen },
        { r: rBore, z: spacerLen }
      ], { segments: 36, closedLoop: true });
      mb.ensureOutwardWinding();
      mb.shiftToBedOrigin(true);

      parts.push(createPart({
        id: 'gt2_idler_spacer',
        name: 'GT2 Tensioner Retainer Flange & 624ZZ Spacer',
        category: 'motor',
        filename: '12d_gt2_idler_spacer.stl',
        mesh: mb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Zero compressive creep under M4 axle clamping right inside the warm GT2 motor bay.', { alt: true }),
        assemblyTransform: {
          position: [xStart, gt.y, gt.zActive],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [46, 4, 24],
        printOrientationNote: 'ABS — Black (40101). Print flat on Z=0 (wide Ø18 mm retaining flange down, Ø7 mm bearing hub UP — ZERO supports!). Captures 12a on the +X side and reaches past the snap lip onto the 624ZZ inner race.'
      }));
    }

    // 2b-v. NON-PRINTED REFERENCE: 624ZZ Bearing for GT2 Tensioner (bolts & nuts built in fasteners.js)
    {
      const bmb = new ManifoldMeshBuilder();
      addTube(bmb, 0, 0, 0, gt.bearingW, gt.bearingOD * 0.5, gt.bearingID * 0.5, 28, 0.3, 0.2);
      bmb.ensureOutwardWinding();
      parts.push(createPart({
        id: 'ref_gt2_tensioner_bearing',
        name: 'Secondary GT2 Tensioner Bearing (624ZZ)',
        category: 'hardware',
        filename: 'ref_gt2_tensioner_bearing.stl',
        mesh: bmb,
        printable: false,
        qty: 1,
        color: 0x94a3b8,
        roughness: 0.22,
        metalness: 0.88,
        assemblyTransform: {
          position: [gt.bearingStartX, gt.y, gt.zActive],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [56, 4, 24],
        animation: {
          axis: 'z',
          pivot: [0, 0, gt.bearingW * 0.5],
          speedMultiplier: -gt2IdlerSpinRatio
        }
      }));
    }
  }

  // =========================================================================
  // 3. NON-PRINTED REFERENCE: 775 DC Motor (Ø42 × 70 mm + verified Ø44.5 × 34 mm magnetic flux ring
  //    starting 6 mm from front face + 10 mm rear leads/shaft protrusion + 5 mm Ø17.5 boss + 16 mm Ø5 shaft!)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const motorR = params.motorOD * 0.5;
    const fluxR = Math.max(motorR, (params.motorFluxRingOD || params.motorOD) * 0.5);
    const fluxLen = params.motorFluxRingLength || 0;
    const fluxFromFront = params.motorFluxRingFromFront || 6.0;
    const hasFluxRing = fluxR > motorR + 0.1 && fluxLen > 2.0 && (fluxFromFront + fluxLen) < (params.motorLength - 2.0);
    const rearProt = params.motorRearProtrusion || 0;
    const L = params.motorLength;
    const bossL = params.motorBossLength;
    const ventFromRear = params.motorVentFromRear || 0;
    const ventW = params.motorVentWidth || 0;
    const hasVents = ventW > 1.0 && ventFromRear > 2.5 && (ventFromRear + ventW) < (L - 2.5);
    const zFlux1 = -fluxFromFront;
    const zFlux0 = -(fluxFromFront + fluxLen);

    if (hasVents) {
      const segs = 48;
      const zBack = -L;
      const zRearBev = -L + 1.5;
      const zV0 = -L + ventFromRear;
      const zV1 = zV0 + ventW;
      const zFrontBev = -1.0;
      const rRear = makeCircle2D(0, 0, motorR - 1.5, segs);
      const rOuter = makeCircle2D(0, 0, motorR, segs);
      const rFlux = makeCircle2D(0, 0, fluxR, segs);
      const rFront = makeCircle2D(0, 0, motorR - 1.0, segs);
      const ventDepth = Math.min(2.6, motorR * 0.14);
      const rVented = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const m = i % 12; // 4 symmetric side cooling vent slots at 0°, 90°, 180°, 270°
        const inVent = m <= 2 || m >= 10;
        const r = inVent ? (motorR - ventDepth) : motorR;
        rVented.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
      }
      mb.addTriangulatedZ(rRear, [], zBack, false);
      addLoftWallLoop(mb, rRear, rOuter, zBack, zRearBev, false);
      mb.addWallLoop(rOuter, zRearBev, zV0, false);
      addLoftWallLoop(mb, rOuter, rVented, zV0, zV0 + 0.3, false);
      mb.addWallLoop(rVented, zV0 + 0.3, zV1 - 0.3, false);
      addLoftWallLoop(mb, rVented, rOuter, zV1 - 0.3, zV1, false);
      if (hasFluxRing && zFlux0 > zV1 + 0.5 && zFlux1 < zFrontBev - 0.5) {
        mb.addWallLoop(rOuter, zV1, zFlux0, false);
        addLoftWallLoop(mb, rOuter, rFlux, zFlux0, zFlux0 + 0.3, false);
        mb.addWallLoop(rFlux, zFlux0 + 0.3, zFlux1 - 0.3, false);
        addLoftWallLoop(mb, rFlux, rOuter, zFlux1 - 0.3, zFlux1, false);
        mb.addWallLoop(rOuter, zFlux1, zFrontBev, false);
      } else {
        mb.addWallLoop(rOuter, zV1, zFrontBev, false);
      }
      addLoftWallLoop(mb, rOuter, rFront, zFrontBev, 0, false);
      mb.addTriangulatedZ(rFront, [], 0, true);
    } else {
      addCylinder(mb, 0, 0, -L, 0, motorR, 40, 1.5, 1.0);
    }
    if (rearProt > 0.5) {
      // Rear bearing boss + rear shaft + twin power terminal spade envelope (-L - rearProt .. -L)
      addCylinder(mb, 0, 0, -L - Math.min(3.5, rearProt * 0.4), -L, 8.0, 24, 0.3, 0);
      addCylinder(mb, 0, 0, -L - rearProt, -L, 2.5, 16, 0.25, 0);
      addCylinder(mb, 0, +12.5, -L - rearProt, -L, 2.2, 12, 0.2, 0);
      addCylinder(mb, 0, -12.5, -L - rearProt, -L, 2.2, 12, 0.2, 0);
    }
    addCylinder(mb, 0, 0, 0, bossL, params.motorBossOD * 0.5, 28, 0, 0.4);
    addCylinder(mb, 0, 0, bossL, bossL + params.motorShaftLength, params.motorShaftOD * 0.5, 20, 0, 0.3);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_motor_775',
      name: `${params.motorName} Motor (Ø${params.motorOD}×${L} mm${hasFluxRing ? `, Ø${(fluxR * 2).toFixed(1)}×${fluxLen.toFixed(0)} flux ring` : ''}${rearProt > 0 ? `, +${rearProt.toFixed(0)} rear leads` : ''})`,
      category: 'hardware',
      filename: 'ref_motor.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0x94a3b8,
      roughness: 0.3,
      metalness: 0.82,
      assemblyTransform: {
        position: [kin.motorMountFaceX, kin.motorY, kin.motorZ],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: [-52, 26, 12]
    }));
  }

  // =========================================================================
  // 4. NON-PRINTED REFERENCE: Caliper-Verified 20T Metal GT2 Motor Pulley
  //    Exact 15.8 mm total = 1.3 mm outer flange (Ø16.0) + 7.0 mm teeth (6.9 mm groove) + 7.5 mm hub (Ø16.0)!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const mp = kin.motorPulleySpec;
    const flangePoly = makeCircle2D(0, 0, mp.flangeR, 40);
    const hubPoly = makeCircle2D(0, 0, mp.hubR, 40);
    const borePoly = makeCircle2D(0, 0, params.motorShaftOD * 0.5, 24);
    const teethPoly = makeGt2PulleyRing2D(0, 0, params.motorPulleyTeeth, 2.0, {
      toothDepth: 0.72,
      toothClearance: 0
    });
    const z1 = mp.flangeT;
    const z2 = z1 + mp.beltSlotW;
    const z3 = z2 + mp.hubW;
    addStackedZLayers(mb, [
      { zLow: 0,  zHigh: z1, outer: flangePoly, holes: [borePoly] },
      { zLow: z1, zHigh: z2, outer: teethPoly,  holes: [borePoly] },
      { zLow: z2, zHigh: z3, outer: hubPoly,    holes: [borePoly] }
    ]);
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    const localBeltCenterZ = mp.beltCenterLocal;
    const flipInboard = Boolean(mp.hubInboard);
    parts.push(createPart({
      id: 'ref_motor_gt2_pulley',
      name: `Metal GT2 Motor Pulley (${params.motorPulleyTeeth}T, Ø${params.motorShaftOD} mm bore, ${mp.totalW.toFixed(1)} mm W / ${mp.hubW.toFixed(1)} mm hub — ${flipInboard ? 'Teeth Far / Hub Inboard' : 'Teeth Near / Hub Outboard'})`,
      category: 'hardware',
      filename: 'ref_motor_gt2_pulley.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0xe2e8f0,
      roughness: 0.24,
      metalness: 0.9,
      assemblyTransform: flipInboard
        ? { position: [kin.beltPlaneX + localBeltCenterZ, kin.motorY, kin.motorZ], rotation: [0, -Math.PI * 0.5, 0] }
        : { position: [kin.beltPlaneX - localBeltCenterZ, kin.motorY, kin.motorZ], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [66, 14, 0],
      animation: {
        axis: 'z',
        pivot: [0, 0, localBeltCenterZ],
        speedMultiplier: flipInboard ? -kin.gearRatio : +kin.gearRatio
      }
    }));
  }

  // =========================================================================
  // 5. NON-PRINTED REFERENCE: Secondary Closed-Loop GT2 Motor Timing Belt
  //    Dynamically tracks the exact deflected path under 12c_gt2_tensioner_idler!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const outerBelt = ensureCCW2D(cleanPoly2D(kin.secondaryBelt.outerLoop, 1e-3));
    const innerBelt = ensureCCW2D(cleanPoly2D(kin.secondaryBelt.innerLoop, 1e-3));
    mb.addExtrudedPolygonWithHoles(outerBelt, [innerBelt], 0, params.beltWidth);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_gt2_belt',
      name: `Secondary GT2-${kin.motorBeltLengthMm}mm Motor Belt (${Math.round(kin.secondaryBelt.lengthMm)} mm active, ${kin.secondaryBelt.motorWrapDeg.toFixed(0)}° pinion wrap)`,
      category: 'hardware',
      filename: 'ref_gt2_belt.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0x1e293b,
      roughness: 0.78,
      metalness: 0.04,
      assemblyTransform: {
        position: [kin.beltPlaneX - params.beltWidth * 0.5, 0, 0],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [76, 8, 0]
    }));
  }

  return parts;
}
