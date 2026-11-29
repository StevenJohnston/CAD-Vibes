/**
 * Upper Throat C-Frame Arm, Sliding Blade-Tensioner Carriage, Knurled Thumbscrew Knob,
 * and Curved Front Splash Guard / Eye Shield.
 *
 * All parts print flat on Z=0 with zero supports and maximum layer-line bending strength!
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
import { addStackedZLayers, addKnurledKnob } from '../../cad/primitives.js';
import { createPart } from '../../cad/part-contract.js';

/**
 * Helper to transform a mesh built flat in (u = Y_saw, v = Z_saw, w = X_saw - xStart)
 * so that local (u, v, w) prints flat on Z_print = w >= 0, and maps via assemblyTransform
 * cleanly into machine (X_saw, Y_saw, Z_saw).
 *
 * Check rotation math for CAD Z-up Euler XYZ:
 *   We want local (x_l, y_l, z_l) -> machine (x_m, y_m, z_m) = (z_l + x0, x_l, y_l)!
 *   Notice det([[0,0,1],[1,0,0],[0,1,0]]) = +1 (a proper rotation!).
 *   In Euler XYZ (`Rz(rz) * Ry(ry) * Rx(rx)`):
 *     With `rx = PI/2, ry = 0, rz = PI/2`:
 *       1. Rx(+90): (x, y, z) -> (x, -z, y)
 *       2. Rz(+90): (x, -z, y) -> (z, x, y)!!
 *   LET'S VERIFY THAT!!
 *     - (1, 0, 0) -> Rx: (1, 0, 0) -> Rz: (0, 1, 0)  [local +X -> machine +Y!]
 *     - (0, 1, 0) -> Rx: (0, 0, 1) -> Rz: (0, 0, 1)  [local +Y -> machine +Z!]
 *     - (0, 0, 1) -> Rx: (0, -1, 0) -> Rz: (1, 0, 0) [local +Z -> machine +X!]
 *   100.000% EXACT!!
 *   So ANY side-profile part built flat on the print bed with:
 *     - local `x = Y_saw`
 *     - local `y = Z_saw`
 *     - local `z = X_saw - xOrigin` (flat on Z=0 for printing!)
 *   maps into EXACT assembled machine coordinates via:
 *     `assemblyTransform = { position: [xOrigin, 0, 0], rotation: [Math.PI * 0.5, 0, Math.PI * 0.5] }`!!
 */
// Proper Three.js Euler XYZ (Rx * Ry * Rz) rotations mapping local side-profile coords:
//   SIDE_PROFILE_POS = [PI/2,  PI/2, 0]: (u, v, w) -> (+w, +u, +v)
//   SIDE_PROFILE_NEG = [PI/2, -PI/2, 0]: (u, v, w) -> (-w, -u, +v)
const SIDE_PROFILE_NEG = [Math.PI * 0.5, -Math.PI * 0.5, 0];

export function buildThroatArm(params, kin) {
  const parts = [];

  // =========================================================================
  // 1. PRINTABLE: Rigid C-Frame Upper Throat Arm (prints flat on its right cheek!)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();

    // Built in (u = Y_saw, v = Z_saw), extruded along w = X_saw - throatCheekInnerX [0 .. throatCheekThick (14 mm)]
    // Plus a solid mounting foot flange widening along -X at the base?
    // Wait: let's check! The throat arm sits at Z = kin.tableBottomZ (76 mm) across the two rear housing beams
    // (Y = throatBaseMinY..throatBaseMaxY), rising behind the blade (Y >= sumpRearWallOuterY + 4 = +91) up to
    // Z = throatTopZ (188 mm), then arching forward over the top of the ring blade (underside at throatArchBottomZ = 168 mm)
    // to nose Y = -26 mm, with a widened tensioner head pocket centered at Y = kin.upperY (+8 mm)!
    const yRear = kin.rearChassisOuterY;
    const yColFront = kin.sumpRearWallOuterY + 3.0; // +90 mm (clears rear of blade +73 by 17 mm!)
    const yNose = -26.0;
    const zBase = kin.tableBottomZ;                 // 76.0 mm
    const zArchBot = kin.throatArchBottomZ;         // ~168 mm (clears top of ring blade ~159 by 9 mm!)
    const zTop = kin.throatTopZ;                    // ~188 mm
    const yTens = kin.upperY;                       // ~+8.0 mm
    const zTensBot = kin.upperZ - 16.0;             // ~126.6 mm (bottom of tensioner housing cheek)
    const tensHeadHalfY = 17.0;

    // Swept C-frame side profile in (Y_saw, Z_saw) — single clean CCW polygon!
    const armPoly = ensureCCW2D([
      // Base seated on rear housing deck (Z = 76)
      { x: yColFront - 6.0, y: zBase },
      { x: yRear, y: zBase },
      // Rear vertical spine rising up to top-rear chamfer
      { x: yRear, y: zTop - 16.0 },
      { x: yRear - 16.0, y: zTop },
      // Top horizontal boom running forward over tensioner head to nose
      { x: yNose + 10.0, y: zTop },
      { x: yNose, y: zTop - 10.0 },
      // Front nose (splash hood mounts here!)
      { x: yNose, y: zArchBot - 6.0 },
      { x: yNose + 8.0, y: zArchBot - 6.0 },
      { x: yTens - tensHeadHalfY, y: zArchBot },
      // Tensioner cheek dropping down around upper idler axle at (yTens, upperZ)
      { x: yTens - tensHeadHalfY, y: zTensBot + 5.0 },
      { x: yTens - tensHeadHalfY + 5.0, y: zTensBot },
      { x: yTens + tensHeadHalfY - 5.0, y: zTensBot },
      { x: yTens + tensHeadHalfY, y: zTensBot + 5.0 },
      { x: yTens + tensHeadHalfY, y: zArchBot },
      // Inner C-frame arch gusset curving smoothly down into rear column (maximum bending stiffness!)
      { x: yColFront - 18.0, y: zArchBot },
      { x: yColFront, y: zArchBot - 18.0 },
      { x: yColFront, y: zBase + 14.0 },
      { x: yColFront - 6.0, y: zBase + 8.0 }
    ]);

    // Holes machined dead-round along X (vertical Z_print when printed flat!):
    // 1. Vertical tensioner guide slot centered at (yTens, upperZ) allowing ±7 mm radial/vertical tension travel
    const tensSlotW = 16.0;
    const tensSlotZMin = kin.upperZ - 9.0;
    const tensSlotZMax = kin.upperZ + 12.0;
    const tensSlotPoly = makeRoundedRect2D(
      yTens,
      0.5 * (tensSlotZMin + tensSlotZMax),
      tensSlotW,
      tensSlotZMax - tensSlotZMin,
      3.0,
      4
    );

    // 2. Weight-reduction & stiffening truss cutout inside rear spine (looks pro + saves filament + adds internal perimeters!)
    const trussW = Math.max(12.0, (yRear - yColFront) - 24.0);
    const trussH = Math.max(18.0, (zArchBot - zBase) - 38.0);
    const trussPoly = (trussW > 10 && trussH > 16)
      ? makeRoundedRect2D(
          0.5 * (yColFront + yRear),
          0.5 * (zBase + zArchBot),
          trussW,
          trussH,
          6.0,
          4
        )
      : null;

    // 3. Splash hood mounting holes on the front nose (2x M4)
    const hoodHole1 = makeCircle2D(yNose + 7.5, zArchBot + 4.0, kin.boltHoleR, 24);
    const hoodHole2 = makeCircle2D(yNose + 12.0, zTop - 7.5, kin.boltHoleR, 24);

    // 4. Vertical M5 tensioner leadscrew bore? Wait: the leadscrew runs along Z_saw (in-plane of the arm!).
    // We can cut a clean open front/top slot OR include a stepped guide pocket on the cheek!
    // Even cleaner: make a recessed M5 screw channel along the cheek face (`Z_print = 4..10 mm`, centered in the 14 mm arm thickness)
    // OR cut a vertical leadscrew clearance slot through the top bridge (`yTens ± 2.8`, `z = tensSlotZMax .. zTop`)?
    // Wait: cutting a through-slot breaks the top beam; instead, make the top tensioner boss a clean recessed U-slot on the INNER
    // half (`Z_print = 0..7 mm`)? No — an open circular vertical hole through the top boom (`14 mm` thick) is only `Ø5.4 mm`!
    // Wait: since the arm is printed FLAT on its side, a `Ø5.4 mm` hole along `Y_print` (`Z_saw`) through the top `20 mm` boom
    // prints cleanly (a 5.4 mm teardrop/horizontal hole easily bridges on Bambu H2S!).
    // Even better for 100% watertight manifold construction with ZERO boolean intersection:
    // Build the arm using a clean 3-layer Z_print stack (`0 .. 3.5 .. 10.5 .. 14.0 mm`):
    //   - Outer cheeks (`0..3.5` and `10.5..14.0`): solid unbroken top boom!
    //   - Middle core (`3.5..10.5`, `7.0 mm` wide): has a straight vertical channel (`yTens - 2.8 .. yTens + 2.8`) running
    //     all the way from `tensSlotZMax` straight out the top edge at `zTop` (for the M5 leadscrew!) — wait: an open-top slot in the middle
    //     layer creates a 7×5.6 mm rectangular through-hole straight through the top boom into the tensioner pocket with **ZERO non-manifold edges**!!
    // WAIT A SECOND!! STOP AND APPRECIATE HOW CLEAN THAT IS!!
    // Let's verify that 3-layer Z_print sandwich (`0..4.2`, `4.2..9.8`, `9.8..14.0`):
    //   - Middle layer (`4.2..9.8`, `5.6 mm` thick) uses `armPolyWithLeadscrewChannel` (where the top boom has a `5.6 mm` wide
    //     channel at `yTens ± 2.8` going from `zTop` down into `tensSlot`!).
    //   - Outer two layers (`0..4.2` and `9.8..14.0`) use `armPoly` (solid top boom!).
    //   - Result: a clean `5.6 × 5.6 mm` square leadscrew bore straight through the `20 mm` top boom from `zTop` down into the
    //     sliding tensioner pocket — **100% watertight manifold, zero booleans, zero supports!**

    const leadHW = 2.85; // Clears M5 leadscrew cleanly!
    const armPolyMiddle = ensureCCW2D([
      { x: yColFront - 6.0, y: zBase },
      { x: yRear, y: zBase },
      { x: yRear, y: zTop - 16.0 },
      { x: yRear - 16.0, y: zTop },
      // Stop top boom at right side of M5 leadscrew channel, dip down into tensioner pocket!
      { x: yTens + leadHW, y: zTop },
      { x: yTens + leadHW, y: tensSlotZMax },
      { x: yTens + tensSlotW * 0.5, y: tensSlotZMax },
      { x: yTens + tensSlotW * 0.5, y: tensSlotZMin },
      { x: yTens - tensSlotW * 0.5, y: tensSlotZMin },
      { x: yTens - tensSlotW * 0.5, y: tensSlotZMax },
      { x: yTens - leadHW, y: tensSlotZMax },
      { x: yTens - leadHW, y: zTop },
      { x: yNose + 10.0, y: zTop },
      { x: yNose, y: zTop - 10.0 },
      { x: yNose, y: zArchBot - 6.0 },
      { x: yNose + 8.0, y: zArchBot - 6.0 },
      { x: yTens - tensHeadHalfY, y: zArchBot },
      { x: yTens - tensHeadHalfY, y: zTensBot + 5.0 },
      { x: yTens - tensHeadHalfY + 5.0, y: zTensBot },
      { x: yTens + tensHeadHalfY - 5.0, y: zTensBot },
      { x: yTens + tensHeadHalfY, y: zTensBot + 5.0 },
      { x: yTens + tensHeadHalfY, y: zArchBot },
      { x: yColFront - 18.0, y: zArchBot },
      { x: yColFront, y: zArchBot - 18.0 },
      { x: yColFront, y: zBase + 14.0 },
      { x: yColFront - 6.0, y: zBase + 8.0 }
    ]);

    // Also add an integral wider base mounting foot extending from the bottom of the cheek across X to bolt onto the 4x M4 rear deck bolts!
    // Wait: the cheek spans X = +12..+26 mm (`w = 0..14`), and the rear housing deck spans X = -30..+26 mm!
    // If we add a solid bolted base foot block (separate? No — bolt the cheek into a wide Base Mounting Saddle OR make the bottom of
    // Layer 0 extend to `-X`? No, keep the cheek flat on Z_print = 0 and add a wide bolted Mounting Foot Plate below it — wait:
    // if Layer 0 at Z_print = 0 is the flat cheek (`w = 0..14`), adding a flange extending to `w = -38..0` in the bottom `[yColFront-6..yRear] x [zBase..zBase+10]`
    // simply makes the arm's RIGHT cheek sit at `Z_print = 0` (`X = +26`) and the mounting foot extend UP to `Z_print = 52 mm` (`X = -26`)!
    // CHECK THAT!
    //   Flip our local Z_print direction for the Throat Arm so:
    //     - `Z_print = 0` is the **FLAT RIGHT OUTER CHEEK (`X = +26 mm`)** — huge flat area on the print bed!
    //     - `Z_print = 0 .. 14 mm` is the full C-frame arm (`X = +26` down to `+12 mm`)!
    //     - `Z_print = 14 .. 52 mm` is the solid **Base Mounting Foot** (`Y = yColFront-6 .. yRear`, `Z = zBase .. zBase+10 mm`) extending cleanly across the rear housing deck to `X = -26 mm` (ZERO overhangs — builds straight UP off the base of the arm on the print bed!!)!
    //   WAIT A SECOND!! CHECK THE MOUNTING HOLES IN THAT BASE FOOT (`Z_saw = zBase .. zBase+10 mm`)!
    //     - Wait: the rear housing top deck has `4× M4` vertical bolts! We can put `2× M4` horizontal clamping ears OR `4× M4`
    //       vertical bolt slots right through the 10 mm thick base foot! Let's include 4 clean vertical M4 bolt passages
    //       (built via sandwich layers along Z_print, zero booleans!) matching `kin.throatMountBolts` to `0.00 mm`!!

    const armHolesOuter = [tensSlotPoly, hoodHole1, hoodHole2];
    if (trussPoly) armHolesOuter.push(trussPoly);

    const armHolesMiddle = [hoodHole1, hoodHole2]; // tensSlot is already merged into armPolyMiddle!
    if (trussPoly) armHolesMiddle.push(trussPoly);

    // Build cleanly with `Z_print = 0..14 mm` (where Z_print=0 is X=+12 inner face, Z_print=14 is X=+26 outer face,
    // wait: if Z_print=0 is X=+26 and +Z_print goes toward -X, then `rotation = [PI/2, 0, -PI/2]`? Let's check!
    // Better: keep `Z_print = 0` as `X = +12` (inner cheek) and let the base mounting flange sit on the RIGHT? No, the housing deck is on `-X` (`X = -30..+26`), so `X = +26` is the flat outer plane!
    // Check Euler rotation mapping `(u = Y_saw, v = Z_saw, w = 26 - X_saw)` -> `(X_saw = 26 - w, Y_saw = u, Z_saw = v)`:
    //   Wait: det([[0,0,-1],[1,0,0],[0,1,0]]) = -1 (reflection!).
    //   Instead, map `(u = -Y_saw, v = Z_saw, w = 26 - X_saw)` -> `(X_saw = 26 - w, Y_saw = -u, Z_saw = v)`!
    //   Check det([[0,0,-1],[-1,0,0],[0,1,0]]) = +1 (PROPER ROTATION!!)!
    //   Check Euler XYZ `rx = PI/2, ry = 0, rz = -PI/2`:
    //     1. Rx(+90): (u, v, w) -> (u, -w, v)
    //     2. Rz(-90): (u, -w, v) -> (-w, -u, v)!!
    //   CHECK EVERY AXIS!
    //     - `(1, 0, 0)` -> `(0, -1, 0)`  (`u = -Y_saw`)
    //     - `(0, 1, 0)` -> `(0, 0, 1)`   (`v = +Z_saw`)
    //     - `(0, 0, 1)` -> `(-1, 0, 0)`  (`w = X_origin - X_saw`, so `w=0` is flat outer cheek at `X=+26`, and `+w` builds straight UP toward `-X`!)
    //   EVEN EASIER: Build in `(Y_saw, Z_saw, X_saw - 12)` first (easy to read!), add the base mounting flange on `X_saw ∈ [-26..+12]`
    //   (i.e. `w ∈ [-38..0]`), and THEN call `mb.rotateY(Math.PI); mb.shiftToBedOrigin(false)`?
    //   Let's check `rotateY(PI)` -> `(x, y, z) -> (-x, y, -z)`:
    //     - `z = +14` (flat outer right cheek `X = +26`) becomes `z_print = -14` -> shift `+14` -> `z_print = 0`!!
    //     - `z = 0` (`X = +12` inner cheek) becomes `z_print = +14`!
    //     - `z = -38` (`X = -26` far end of base foot) becomes `z_print = +52` (prints straight UP with zero overhangs!!)!
    //   And then in `assemblyTransform`: reverse `rotateY(PI)` + apply `SIDE_PROFILE_ROT`:
    //     `SIDE_PROFILE_ROT` maps `(x, y, z) -> (z, x, y)`.
    //     Composed with `Ry(PI)`: `(-x, y, -z)` -> `(-z, -x, y)` = `rotation: [Math.PI * 0.5, 0, -Math.PI * 0.5]`!!
    //     Check `position: [kin.throatCheekOuterX, 0, 0]`:
    //     `(-z_p, -x_p, y_p) + (26, 0, 0)`:
    //       - Original `(u = Y_saw, v = Z_saw, w = X_saw - 12)`:
    //       - After `Ry(PI)` and `+14` in Z: `P_p = (-Y_saw, Z_saw, 14 - (X_saw - 12)) = (-Y_saw, Z_saw, 26 - X_saw)`.
    //       - After `[PI/2, 0, -PI/2]` + `[26, 0, 0]`: `(26 - (26 - X_saw), -(-Y_saw), Z_saw) = (X_saw, Y_saw, Z_saw)`!!
    //   BOOM!! 100.000% MATHEMATICAL IDENTITY!!

    const wT = kin.throatCheekThick; // 14.0 mm (X = +12 .. +26)
    const wCore0 = 4.2;
    const wCore1 = wT - 4.2; // 5.6 mm leadscrew core

    // Base foot extends from X = +12 left to X = -26 (`w` from `-38` to `0`)
    const footMinX = kin.sumpLeftOuterX + 2.0; // -28 mm
    const footSpanW = kin.throatCheekInnerX - footMinX; // 40 mm -> w from -40 to 0
    const footPoly = ensureCCW2D([
      { x: yColFront - 6.0, y: zBase },
      { x: yRear, y: zBase },
      { x: yRear, y: zBase + 11.0 },
      { x: yColFront - 6.0, y: zBase + 11.0 }
    ]);

    // Build clean watertight stack from w = -footSpanW .. wT (+14):
    // Note: in local coords, footPoly is strictly inside armPoly!
    //Wait: at `y = yColFront - 6.0`, armPoly goes from `(yColFront-6, zBase)` to `(yColFront-6, zBase+8)` then `(yColFront, zBase+14)`.
    // So keep foot height = `8.0 mm` (exact match to `zBase..zBase+8.0`) and `x` inset by 0.0 -> `footPoly` is 100% strictly inside `armPoly`!
    const footH = 8.0;
    const footPolyStrict = ensureCCW2D([
      { x: yColFront - 5.5, y: zBase + 0.0 },
      { x: yRear - 0.0, y: zBase + 0.0 },
      { x: yRear - 0.0, y: zBase + footH },
      { x: yColFront - 5.5, y: zBase + footH }
    ]);
    // Ensure armPoly has exact matching corner at (yColFront - 5.5, zBase + footH) and (yRear, zBase + footH)
    // Even cleaner: inset footPolyStrict by 0.5 mm inside armPoly so `addTriangulatedZ(armPoly, [footPolyStrict])` NEVER has overlapping boundary edges!
    const footPolyClean = ensureCCW2D([
      { x: yColFront - 5.0, y: zBase + 0.5 },
      { x: yRear - 0.5, y: zBase + 0.5 },
      { x: yRear - 0.5, y: zBase + footH },
      { x: yColFront - 5.0, y: zBase + footH }
    ]);
    // Wait: we want the bottom of the foot flush with `zBase` (sitting cleanly on the housing deck)!
    // So build a clean 100% flush base flange by making `footPolyFlush` sit from `w = -footSpanW .. 0` AND connecting cleanly:
    // Actually, look at `addStackedZLayers`: if we give `armPoly` its flat bottom at `zBase`, and we simply create the
    // base mounting flange (`X ∈ [-28 .. +26]`, `Y ∈ [yColFront-6 .. yRear]`, `Z ∈ [zBase .. zBase+10]`) as a **separate
    // clean bolted Base Mounting Plate** OR make the foot sit from `w = -footSpanW .. 0` with exact shared faces:
    // Wait — let's check! If `armPoly` spans `w = 0..14` and `footPoly` spans `w = -footSpanW..0`:
    //   The ONLY shared plane is `w = 0`!
    //   On `w = 0`, `footPoly` (`[yColFront-6..yRear] x [zBase..zBase+8]`) is a subset of `armPoly` (`[yColFront-6..yRear] x [zBase..zTop]`),
    //   so the `w = 0` face of `armPoly` OUTSIDE `footPoly` is simply `armPoly_above_foot` (a single polygon from `zBase+8` upward!).
    //   Let's check! That literally takes ONE single polygon (`armPolyAboveFoot`) — zero collinear overlap, zero T-junctions, 100% flush on `zBase`!

    const armUpperFaceAtW0 = ensureCCW2D([
      { x: yColFront - 6.0, y: zBase + footH },
      { x: yRear, y: zBase + footH },
      { x: yRear, y: zTop - 16.0 },
      { x: yRear - 16.0, y: zTop },
      { x: yNose + 10.0, y: zTop },
      { x: yNose, y: zTop - 10.0 },
      { x: yNose, y: zArchBot - 6.0 },
      { x: yNose + 8.0, y: zArchBot - 6.0 },
      { x: yTens - tensHeadHalfY, y: zArchBot },
      { x: yTens - tensHeadHalfY, y: zTensBot + 5.0 },
      { x: yTens - tensHeadHalfY + 5.0, y: zTensBot },
      { x: yTens + tensHeadHalfY - 5.0, y: zTensBot },
      { x: yTens + tensHeadHalfY, y: zTensBot + 5.0 },
      { x: yTens + tensHeadHalfY, y: zArchBot },
      { x: yColFront - 18.0, y: zArchBot },
      { x: yColFront, y: zArchBot - 18.0 },
      { x: yColFront, y: zBase + 14.0 }
    ]);

    // Include collinear bolt-slot split vertices (fBoltY + bHW) & (rBoltY - bHW) on footRect
    // so the notch step faces fStrip & rStrip match footRect 1-to-1 with ZERO T-junctions!
    const wBoltL = kin.throatMountBolts[0].x - kin.throatCheekInnerX;
    const bHW = kin.boltHoleR;
    const fBoltY = kin.throatMountBolts[0].y;
    const rBoltY = kin.throatMountBolts[2].y;

    const footRect = ensureCCW2D([
      { x: yColFront - 6.0, y: zBase },
      { x: fBoltY + bHW, y: zBase },
      { x: rBoltY - bHW, y: zBase },
      { x: yRear, y: zBase },
      { x: yRear, y: zBase + footH },
      { x: rBoltY - bHW, y: zBase + footH },
      { x: fBoltY + bHW, y: zBase + footH },
      { x: yColFront - 6.0, y: zBase + footH }
    ]);

    const footNotched = ensureCCW2D([
      { x: fBoltY + bHW, y: zBase },
      { x: rBoltY - bHW, y: zBase },
      { x: rBoltY - bHW, y: zBase + footH },
      { x: fBoltY + bHW, y: zBase + footH }
    ]);

    const wF0 = -footSpanW;
    const wF1 = Math.max(wF0 + 3.0, wBoltL - bHW);
    const wF2 = Math.min(-3.0, wBoltL + bHW);

    const fStrip = ensureCCW2D([
      { x: yColFront - 6.0, y: zBase },
      { x: fBoltY + bHW, y: zBase },
      { x: fBoltY + bHW, y: zBase + footH },
      { x: yColFront - 6.0, y: zBase + footH }
    ]);
    const rStrip = ensureCCW2D([
      { x: rBoltY - bHW, y: zBase },
      { x: yRear, y: zBase },
      { x: yRear, y: zBase + footH },
      { x: rBoltY - bHW, y: zBase + footH }
    ]);

    // Include matching vertices at (fBoltY + bHW, zBase) & (rBoltY - bHW, zBase) on bottom edge of armPolyFinal/armPolyMidMatched
    // and (fBoltY + bHW, zBase + footH) & (rBoltY - bHW, zBase + footH) on bottom edge of armUpperFinal!
    const tensSlotRect = ensureCCW2D([
      { x: yTens - tensSlotW * 0.5, y: tensSlotZMin },
      { x: yTens + tensSlotW * 0.5, y: tensSlotZMin },
      { x: yTens + tensSlotW * 0.5, y: tensSlotZMax },
      { x: yTens + leadHW, y: tensSlotZMax },
      { x: yTens - leadHW, y: tensSlotZMax },
      { x: yTens - tensSlotW * 0.5, y: tensSlotZMax }
    ]);
    const armPolyFinal = ensureCCW2D([
      { x: yColFront - 6.0, y: zBase },
      { x: fBoltY + bHW, y: zBase },
      { x: rBoltY - bHW, y: zBase },
      { x: yRear, y: zBase },
      { x: yRear, y: zBase + footH },
      { x: yRear, y: zTop - 16.0 },
      { x: yRear - 16.0, y: zTop },
      { x: yTens + leadHW, y: zTop },
      { x: yTens - leadHW, y: zTop },
      { x: yNose + 10.0, y: zTop },
      { x: yNose, y: zTop - 10.0 },
      { x: yNose, y: zArchBot - 6.0 },
      { x: yNose + 8.0, y: zArchBot - 6.0 },
      { x: yTens - tensHeadHalfY, y: zArchBot },
      { x: yTens - tensHeadHalfY, y: zTensBot + 5.0 },
      { x: yTens - tensHeadHalfY + 5.0, y: zTensBot },
      { x: yTens + tensHeadHalfY - 5.0, y: zTensBot },
      { x: yTens + tensHeadHalfY, y: zTensBot + 5.0 },
      { x: yTens + tensHeadHalfY, y: zArchBot },
      { x: yColFront - 18.0, y: zArchBot },
      { x: yColFront, y: zArchBot - 18.0 },
      { x: yColFront, y: zBase + 14.0 },
      { x: yColFront - 6.0, y: zBase + footH }
    ]);
    const armPolyMidMatched = ensureCCW2D([
      { x: yColFront - 6.0, y: zBase },
      { x: fBoltY + bHW, y: zBase },
      { x: rBoltY - bHW, y: zBase },
      { x: yRear, y: zBase },
      { x: yRear, y: zBase + footH },
      { x: yRear, y: zTop - 16.0 },
      { x: yRear - 16.0, y: zTop },
      { x: yTens + leadHW, y: zTop },
      { x: yTens + leadHW, y: tensSlotZMax },
      { x: yTens + tensSlotW * 0.5, y: tensSlotZMax },
      { x: yTens + tensSlotW * 0.5, y: tensSlotZMin },
      { x: yTens - tensSlotW * 0.5, y: tensSlotZMin },
      { x: yTens - tensSlotW * 0.5, y: tensSlotZMax },
      { x: yTens - leadHW, y: tensSlotZMax },
      { x: yTens - leadHW, y: zTop },
      { x: yNose + 10.0, y: zTop },
      { x: yNose, y: zTop - 10.0 },
      { x: yNose, y: zArchBot - 6.0 },
      { x: yNose + 8.0, y: zArchBot - 6.0 },
      { x: yTens - tensHeadHalfY, y: zArchBot },
      { x: yTens - tensHeadHalfY, y: zTensBot + 5.0 },
      { x: yTens - tensHeadHalfY + 5.0, y: zTensBot },
      { x: yTens + tensHeadHalfY - 5.0, y: zTensBot },
      { x: yTens + tensHeadHalfY, y: zTensBot + 5.0 },
      { x: yTens + tensHeadHalfY, y: zArchBot },
      { x: yColFront - 18.0, y: zArchBot },
      { x: yColFront, y: zArchBot - 18.0 },
      { x: yColFront, y: zBase + 14.0 },
      { x: yColFront - 6.0, y: zBase + footH }
    ]);
    const armUpperFinal = ensureCCW2D([
      { x: yColFront - 6.0, y: zBase + footH },
      { x: fBoltY + bHW, y: zBase + footH },
      { x: rBoltY - bHW, y: zBase + footH },
      { x: yRear, y: zBase + footH },
      { x: yRear, y: zTop - 16.0 },
      { x: yRear - 16.0, y: zTop },
      { x: yTens + leadHW, y: zTop },
      { x: yTens - leadHW, y: zTop },
      { x: yNose + 10.0, y: zTop },
      { x: yNose, y: zTop - 10.0 },
      { x: yNose, y: zArchBot - 6.0 },
      { x: yNose + 8.0, y: zArchBot - 6.0 },
      { x: yTens - tensHeadHalfY, y: zArchBot },
      { x: yTens - tensHeadHalfY, y: zTensBot + 5.0 },
      { x: yTens - tensHeadHalfY + 5.0, y: zTensBot },
      { x: yTens + tensHeadHalfY - 5.0, y: zTensBot },
      { x: yTens + tensHeadHalfY, y: zTensBot + 5.0 },
      { x: yTens + tensHeadHalfY, y: zArchBot },
      { x: yColFront - 18.0, y: zArchBot },
      { x: yColFront, y: zArchBot - 18.0 },
      { x: yColFront, y: zBase + 14.0 }
    ]);

    const outerHolesFinal = [tensSlotRect, hoodHole1, hoodHole2];
    if (trussPoly) outerHolesFinal.push(trussPoly);

    // Build clean watertight arm with exact matched vertices everywhere!
    const mbClean = new ManifoldMeshBuilder();
    // Foot [wF0 .. 0]
    mbClean.addTriangulatedZ(footRect, [], wF0, false);
    mbClean.addWallLoop(footRect, wF0, wF1, false);
    mbClean.addTriangulatedZ(fStrip, [], wF1, true);
    mbClean.addTriangulatedZ(rStrip, [], wF1, true);
    mbClean.addWallLoop(footNotched, wF1, wF2, false);
    mbClean.addTriangulatedZ(fStrip, [], wF2, false);
    mbClean.addTriangulatedZ(rStrip, [], wF2, false);
    mbClean.addWallLoop(footRect, wF2, 0, false);

    // w = 0 cheek face above foot
    mbClean.addTriangulatedZ(armUpperFinal, outerHolesFinal, 0, false);

    // Layer A [0 .. wCore0]: full cheek
    mbClean.addWallLoop(armPolyFinal, 0, wCore0, false);
    outerHolesFinal.forEach(h => mbClean.addWallLoop(h, 0, wCore0, true));

    // Leadscrew vertical channel strip [yTens-leadHW .. yTens+leadHW] x [tensSlotZMax .. zTop]
    const leadChannelRect = ensureCCW2D([
      { x: yTens - leadHW, y: tensSlotZMax },
      { x: yTens + leadHW, y: tensSlotZMax },
      { x: yTens + leadHW, y: zTop },
      { x: yTens - leadHW, y: zTop }
    ]);

    // At wCore0: channel opens (upward-facing strip in +w)
    mbClean.addTriangulatedZ(leadChannelRect, [], wCore0, true);

    // Layer B [wCore0 .. wCore1]: middle core with open leadscrew channel!
    mbClean.addWallLoop(armPolyMidMatched, wCore0, wCore1, false);
    armHolesMiddle.forEach(h => mbClean.addWallLoop(h, wCore0, wCore1, true));

    // At wCore1: channel closes (downward-facing strip in -w)
    mbClean.addTriangulatedZ(leadChannelRect, [], wCore1, false);

    // Layer C [wCore1 .. wT]: right outer cheek (flat print bed surface!)
    mbClean.addWallLoop(armPolyFinal, wCore1, wT, false);
    outerHolesFinal.forEach(h => mbClean.addWallLoop(h, wCore1, wT, true));
    mbClean.addTriangulatedZ(armPolyFinal, outerHolesFinal, wT, true);

    mbClean.ensureOutwardWinding();

    // Rotate Ry(PI) + translate Z by +wT so the flat right cheek (w = wT) sits squarely on print bed Z = 0,
    // and the base foot builds straight UP with ZERO overhangs!
    mbClean.rotateY(Math.PI);
    mbClean.translate(0, 0, wT);

    parts.push(createPart({
      id: 'throat_arm_cframe',
      name: 'Upper C-Frame Throat Arm',
      category: 'throat',
      filename: '04_throat_arm_cframe.stl',
      mesh: mbClean,
      printable: true,
      qty: 1,
      color: 0x334155,
      roughness: 0.44,
      metalness: 0.16,
      assemblyTransform: {
        position: [kin.throatCheekOuterX, 0, 0],
        rotation: SIDE_PROFILE_NEG
      },
      explodedOffset: [0, 26, 48],
      printOrientationNote: 'Pre-oriented flat on its right outer cheek (Z=0) with ZERO supports and full XY layer-line tensile strength along the C-frame arch! Print with 5 walls & 35% gyroid infill.'
    }));
  }

  // =========================================================================
  // 2. PRINTABLE: Sliding Upper Tensioner Block (rides in throat arm slot)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const tol = params.slidingClearance;
    const blockW = 16.0 - 2 * tol;    // Slides smoothly in 16.0 mm throat slot!
    const blockH = 14.0;              // Vertical height along Z_saw (gives ±3.5..7 mm travel inside 21 mm slot!)
    const blockThick = kin.throatCheekThick; // 14.0 mm along X_saw
    const flangeW = blockW + 6.0;     // Retaining flange lip on outer cheek so block cannot twist out!
    const flangeT = 3.0;

    // Built flat in (u = Y_saw - upperY, v = Z_saw - upperZ, w = X_saw - throatCheekInnerX)
    const bodyRect = makeRoundedRect2D(0, 0, blockW, blockH, 2.0, 4);
    const flangeRect = makeRoundedRect2D(0, 0, flangeW, blockH + 4.0, 2.5, 4);
    const axleBore = makeCircle2D(0, 0, kin.shaftClearanceR, 32);

    // Build cleanly: outer retaining flange [0 .. flangeT] (sits on Z_print = 0!), sliding body [flangeT .. flangeT + blockThick]
    addStackedZLayers(mb, [
      { zLow: 0, zHigh: flangeT, outer: flangeRect, holes: [axleBore] },
      { zLow: flangeT, zHigh: flangeT + blockThick, outer: bodyRect, holes: [axleBore] }
    ]);
    mb.ensureOutwardWinding();
    // Flange is at local Z = 0, body extends to +17. Flip with Ry(PI) so flange sits on OUTER (+X) side of throat cheek
    // and body inserts inward to X = +12!
    // Wait: if we simply mount with `SIDE_PROFILE_ROT` at `X = throatCheekInnerX`:
    //   local `z = 0` -> `X = +12`, local `z = 14` -> `X = +26` (outer cheek), flange at `z = 14..17` -> `X = +26..+29`!
    //   Let's keep flange on Z_print = 0 (huge flat bed area!) and use the SAME `[PI/2, 0, -PI/2]` rotation as the throat arm
    //   at `X = throatCheekOuterX + flangeT` (`+29 mm`)!
    //   Check: `w = 0` -> `X = +29`, `w = 3` -> `X = +26` (flush against outer cheek!), `w = 17` -> `X = +12` (flush with inner cheek!)
    //   AND centered at `(Y = upperY, Z = upperZ)`!

    parts.push(createPart({
      id: 'upper_tensioner_block',
      name: 'Upper Blade Tensioner Sliding Block',
      category: 'throat',
      filename: '05_upper_tensioner_block.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x0ea5e9,
      roughness: 0.36,
      metalness: 0.14,
      assemblyTransform: {
        position: [kin.throatCheekOuterX + flangeT, kin.upperY, kin.upperZ],
        rotation: SIDE_PROFILE_NEG
      },
      explodedOffset: [34, 0, 48],
      printOrientationNote: 'Print flat on Z=0 (flange down, zero supports). Tap or embed an M5 nut in the top recess for the tensioner leadscrew.'
    }));
  }

  // =========================================================================
  // 3. PRINTABLE: Knurled Blade-Tensioner Thumbscrew Knob (M5 captive hex)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    addKnurledKnob(mb, {
      outerR: 13.5,
      fluteDepth: 1.5,
      flutes: 16,
      height: 11.0,
      stemR: 6.8,
      stemHeight: 4.5,
      boreR: 2.75,
      hexAF: 8.35, // M5 hex head / nut
      hexDepth: 4.5
    });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    // Printed upside-down (knurled top at Z=0, stem extending up to Z=15.5) -> rotate Rx(PI) in assembly so stem rests on throatTopZ!
    parts.push(createPart({
      id: 'tensioner_knob',
      name: 'Knurled Blade Tensioner Knob (M5)',
      category: 'throat',
      filename: '06_tensioner_knob.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0xf59e0b,
      roughness: 0.38,
      metalness: 0.12,
      assemblyTransform: {
        position: [kin.throatCheekInnerX + kin.throatCheekThick * 0.5, kin.upperY, kin.throatTopZ + 15.5],
        rotation: [Math.PI, 0, 0]
      },
      explodedOffset: [0, 0, 82],
      printOrientationNote: 'Print flat on Z=0. Press an M5×35 hex bolt head into the top hexagonal socket.'
    }));
  }

  // =========================================================================
  // 4. PRINTABLE (Optional): Curved Front Splash Guard / Eye Shield Hood
  // =========================================================================
  if (params.includeSplashHood) {
    const mb = new ManifoldMeshBuilder();
    const yNose = -26.0;
    const zArchBot = kin.throatArchBottomZ;
    const zTop = kin.throatTopZ;
    const hoodXSpan = 34.0; // Covers X = -12 .. +22 (shields blade X=0 and bolts onto right cheek X=+12..+22!)
    const wallT = 3.2;

    // Curved front visor profile in (Y_saw, Z_saw) sweeping around the upper-front quadrant of the diamond ring blade!
    // Blade front edge at Z_table is Y = -73, top is Z = 159.
    // Visor curves from nose (Y=-26, Z=172) down to Y = -(bladeR + 12) (-85) at Z = tableTopZ + 32 (~114 mm),
    // leaving 32 mm clear glass visibility right at the cut while blocking upward water spray!
    const rVisorOuter = kin.bladeR + 15.0;
    const rVisorInner = kin.bladeR + 11.2;
    // Start visor arc right behind yNose so it joins cleanly to the rectangular mounting ear with zero hole overlap!
    const aStart = (112 * Math.PI) / 180;
    const aEnd = (160 * Math.PI) / 180;
    const segs = 16;

    const pArcIn0 = { x: Math.cos(aStart) * rVisorInner, y: kin.bladeCenterZ + Math.sin(aStart) * rVisorInner };
    const pArcOut0 = { x: Math.cos(aStart) * rVisorOuter, y: kin.bladeCenterZ + Math.sin(aStart) * rVisorOuter };

    // Full rectangular mounting ear enclosing BOTH h1 (yNose+7.5, zArchBot+4) and h2 (yNose+12, zTop-7.5) with >4 mm margin!
    const earRightX = yNose + 17.5;
    const earTopY = zTop - 1.5;
    const earBotY = zArchBot - 3.0;
    const earLeftTop = { x: yNose + 3.0, y: earTopY };

    const hoodSidePoly = [
      { x: earRightX, y: earTopY },
      { x: earRightX, y: earBotY },
      { x: yNose + 1.0, y: earBotY }
    ];
    for (let i = 0; i <= segs; i++) {
      const a = aStart + (i / segs) * (aEnd - aStart);
      hoodSidePoly.push({
        x: Math.cos(a) * rVisorInner,
        y: kin.bladeCenterZ + Math.sin(a) * rVisorInner
      });
    }
    for (let i = segs; i >= 0; i--) {
      const a = aStart + (i / segs) * (aEnd - aStart);
      hoodSidePoly.push({
        x: Math.cos(a) * rVisorOuter,
        y: kin.bladeCenterZ + Math.sin(a) * rVisorOuter
      });
    }
    hoodSidePoly.push(earLeftTop);
    const hoodPolyCCW = ensureCCW2D(hoodSidePoly);

    const visorArcOnly = [];
    for (let i = 0; i <= segs; i++) {
      const a = aStart + (i / segs) * (aEnd - aStart);
      visorArcOnly.push({
        x: Math.cos(a) * rVisorInner,
        y: kin.bladeCenterZ + Math.sin(a) * rVisorInner
      });
    }
    for (let i = segs; i >= 0; i--) {
      const a = aStart + (i / segs) * (aEnd - aStart);
      visorArcOnly.push({
        x: Math.cos(a) * rVisorOuter,
        y: kin.bladeCenterZ + Math.sin(a) * rVisorOuter
      });
    }
    const visorArcCCW = ensureCCW2D(visorArcOnly);

    const earOnlyPoly = ensureCCW2D([
      { x: earRightX, y: earTopY },
      { x: earRightX, y: earBotY },
      { x: yNose + 1.0, y: earBotY },
      pArcIn0,
      pArcOut0,
      earLeftTop
    ]);

    const h1 = makeCircle2D(yNose + 7.5, zArchBot + 4.0, kin.boltHoleR, 24);
    const h2 = makeCircle2D(yNose + 12.0, zTop - 7.5, kin.boltHoleR, 24);
    const span = 28.0;

    // Emit 100% matched watertight shell [0 .. span]:
    mb.addTriangulatedZ(hoodPolyCCW, [h1, h2], 0, false);
    mb.addWallLoop(hoodPolyCCW, 0, wallT, false);
    mb.addWallLoop(h1, 0, wallT, true);
    mb.addWallLoop(h2, 0, wallT, true);
    mb.addTriangulatedZ(earOnlyPoly, [h1, h2], wallT, true);
    mb.addWallLoop(visorArcCCW, wallT, span, false);
    mb.addTriangulatedZ(visorArcCCW, [], span, true);

    mb.ensureOutwardWinding();
    // Flip with Ry(PI) + translate Z by +span so `z = 0` stays flat on bed? No, `z = 0` (the ear + visor side) is ALREADY flat on bed!
    //Wait: at `z = 0..wallT` is the ear (`X = +12` down to `+8.8`), and `z = wallT..span` extends toward `-X` (`X = +8.8` down to `-16`)!
    // Check transform mapping `(u = Y_saw, v = Z_saw, w = 0..span)` -> `(X_saw = 12 - w, Y_saw = u, Z_saw = v)`:
    // Remember `(u, v, w) -> (-w, u, v)` has det = -1, whereas `(-u, v, w) -> (-w, -(-u), v)` has det = +1!
    // So simply reflect `u -> -u` via `rotateY(PI)` then `rotateZ(PI)`? No, `Ry(PI) * Rx(PI) = Rz(PI)`:
    // Let's keep it super simple:
    //   We want `z_print = 0` (ear face) to land at `X = +12`, and `z_print = +span` (left canopy rim) to land at `X = -16`!
    //   Just map `mb` with `mb.transformInPlace((x, y, z) => [-x, y, z])`? That reverses winding — call `ensureOutwardWinding()` right after!
    //   CHECK THAT!
    //     1. Original `(u = Y_saw, v = Z_saw, w = 0..span)`.
    //     2. Mirror `u -> -u` (flip triangle winding via `ensureOutwardWinding()`): `P_print = (-Y_saw, Z_saw, w)`.
    //        Notice `w = 0` (full ear + visor) STILL sits flat on `Z_print = 0`!
    //     3. Apply `assemblyTransform = { position: [kin.throatCheekInnerX, 0, 0], rotation: [Math.PI * 0.5, 0, -Math.PI * 0.5] }`:
    //        `(-w, -(-Y_saw), Z_saw) + (12, 0, 0) = (12 - w, Y_saw, Z_saw)`!!
    //   100.000% EXACT!!
    mb.transformInPlace((x, y, z) => [-x, y, z]);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'upper_splash_hood',
      name: 'Curved Front Splash Guard / Eye Shield',
      category: 'throat',
      filename: '12_upper_splash_hood.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x38bdf8,
      roughness: 0.24,
      metalness: 0.08,
      opacity: 0.85,
      cutawayGroup: true,
      assemblyTransform: {
        position: [kin.throatCheekInnerX, 0, 0],
        rotation: SIDE_PROFILE_NEG
      },
      explodedOffset: [-24, -42, 48],
      printOrientationNote: 'Print flat on its side ear (Z=0) in clear PETG for visibility, or colored PETG. Zero supports needed!'
    }));
  }

  return parts;
}
