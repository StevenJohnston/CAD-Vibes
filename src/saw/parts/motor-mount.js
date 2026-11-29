/**
 * Precision Right-Side Drive & Motor Bulkhead Plate (prints flat on Z=0 for dead-round XY bearing seats!),
 * Rear 775 DC Motor Support Cradle, Dry Belt Safety Cover,
 * and Non-Printed Reference Hardware (775 Motor, 20T Aluminum GT2 Pulley, GT2 6mm Timing Belt).
 */

import { ManifoldMeshBuilder } from '../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeCircle2D,
  makeRoundedRect2D,
  makeHex2D,
  makeSlot2D
} from '../../cad/geom2d.js';
import {
  addStackedZLayers,
  addCylinder,
  addToothedPulley
} from '../../cad/primitives.js';
import { createPart } from '../../cad/part-contract.js';

// Proper Three.js Euler XYZ (Rx * Ry * Rz) rotations mapping local side-profile coords:
//   SIDE_PROFILE_POS = [PI/2,  PI/2, 0]: (u, v, w) -> (+w, +u, +v)
//   SIDE_PROFILE_NEG = [PI/2, -PI/2, 0]: (u, v, w) -> (-w, -u, +v)
const SIDE_PROFILE_POS = [Math.PI * 0.5, Math.PI * 0.5, 0];
const SIDE_PROFILE_NEG = [Math.PI * 0.5, -Math.PI * 0.5, 0];

/**
 * Builds the drive/motor bulkhead plate, rear motor cradle, belt safety cover,
 * and reference motor + 20T pulley + GT2 belt.
 *
 * @param {object} params
 * @param {object} kin
 * @returns {Array<import('../../cad/part-contract.js').PrintablePart>}
 */
export function buildMotorMount(params, kin) {
  const parts = [];

  // =========================================================================
  // 1. PRINTABLE: Precision Drive & Motor Bulkhead Plate (X = +26 .. +44 mm)
  //    Prints FLAT on Z=0 so dual 608-2RS bearing seats, lower-front idler axle bore,
  //    and 775 DC motor tensioning slots print as pure XY circles/slots!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();

    const yMin = kin.sumpOuterMinY + 2.0;        // -85 mm
    const yStep = kin.sumpRearWallOuterY;        // +87 mm (transition from wet sump rim down to dry motor bay!)
    const yMax = kin.rearChassisOuterY - 2.0;    // +149 mm
    const zSumpBot = kin.waterproofRimZ;         // ~33.5 mm (sits directly on unbroken waterproof tub rim!)
    const zMotorBot = kin.motorBayBottomZ;       // ~22.0 mm (drops cleanly into dry rear motor shelf!)
    const zTop = kin.tableBottomZ;               // 76.0 mm (flush with worktable bottom!)
    const thick = kin.bulkheadThick;             // 18.0 mm (X = +26..+44)

    // Stepped bulkhead silhouette in (u = Y_saw, v = Z_saw)
    const platePoly = ensureCCW2D([
      { x: yMin + 3.0, y: zSumpBot },
      { x: yStep, y: zSumpBot },
      { x: yStep, y: zMotorBot + 3.0 },
      { x: yStep + 3.0, y: zMotorBot },
      { x: yMax - 4.0, y: zMotorBot },
      { x: yMax, y: zMotorBot + 4.0 },
      { x: yMax, y: zTop - 3.0 },
      { x: yMax - 3.0, y: zTop },
      { x: yMin + 3.0, y: zTop },
      { x: yMin, y: zTop - 3.0 },
      { x: yMin, y: zSumpBot + 3.0 }
    ]);

    // 1. Dual 608-2RS bearing pockets at (driveY, driveZ)
    const bPocketD = Math.min(params.bearingWidth + 0.3, thick * 0.42); // ~7.3 mm from each face!
    const driveBearingHole = makeCircle2D(kin.driveY, kin.driveZ, kin.bearingPocketR, 48);
    const driveCenterBore = makeCircle2D(kin.driveY, kin.driveZ, Math.max(kin.shaftClearanceR + 1.4, params.bearingOD * 0.5 - 2.8), 36);

    // 2. Lower-front idler M8 axle bore + dry-side hex recess at (frontY, frontZ)
    const frontAxleBore = makeCircle2D(kin.frontY, kin.frontZ, kin.shaftClearanceR, 32);
    const frontHexAF = (params.bearingID >= 7.5 ? 13.4 : (params.bearingID >= 5.5 ? 10.4 : 8.4));
    const frontHexRecess = makeHex2D(kin.frontY, kin.frontZ, frontHexAF);

    // 3. 775 DC Motor adjustable belt-tensioning mount centered at (motorY, motorZ)
    //    Reaches through a 4.5 mm solid mounting flange on the outer (belt-bay) side of the 18 mm bulkhead,
    //    with a wide motor-body pocket recessed on the inner (-X) side so the 16 mm motor shaft reaches
    //    dead-center onto beltPlaneX (+53 mm)!
    const tensionTravel = 4.5;
    const motorFlangeT = 4.5;
    const zFlangeStart = thick - motorFlangeT; // 13.5 mm -> X = +39.5..+44.0 mm!

    const motorBodyRecess = makeSlot2D(
      kin.motorY - tensionTravel, kin.motorZ,
      kin.motorY + tensionTravel, kin.motorZ,
      params.motorOD + 2.4,
      16
    );
    const pilotSlot = makeSlot2D(
      kin.motorY - tensionTravel, kin.motorZ,
      kin.motorY + tensionTravel, kin.motorZ,
      params.motorBossOD + 0.8,
      12
    );
    const mBoltR = params.motorMountBolt * 0.5 + params.boltClearance;
    const pitchHalf = params.motorMountPitch * 0.5;

    const motorSlotTop = makeSlot2D(
      kin.motorY - tensionTravel, kin.motorZ + pitchHalf,
      kin.motorY + tensionTravel, kin.motorZ + pitchHalf,
      mBoltR * 2,
      8
    );
    const motorSlotBot = makeSlot2D(
      kin.motorY - tensionTravel, kin.motorZ - pitchHalf,
      kin.motorY + tensionTravel, kin.motorZ - pitchHalf,
      mBoltR * 2,
      8
    );

    // 4. Belt safety cover mounting holes (3x M4 around dry belt perimeter)
    const coverBolts = kin.beltCoverBolts.map(b => makeCircle2D(b.y, b.z, kin.boltHoleR, 24));

    // Clean 4-layer watertight Z_print stack (before flipping flange-down for printing):
    //   Layer 0 [0 .. bPocketD]:                wet-side 608 pocket | front axle bore | wide motor body recess | cover bolts
    //   Layer 1 [bPocketD .. thick - bPocketD]: central shaft bore  | front axle bore | wide motor body recess | cover bolts
    //   Layer 2 [thick - bPocketD .. zFlange]:  dry-side 608 pocket | front hex recess| wide motor body recess | cover bolts
    //   Layer 3 [zFlange .. thick]:             dry-side 608 pocket | front hex recess| pilot + 2x M4 slots    | cover bolts
    const zMid1 = Math.min(thick - bPocketD, zFlangeStart - 0.5);
    addStackedZLayers(mb, [
      {
        zLow: 0,
        zHigh: bPocketD,
        outer: platePoly,
        holes: [driveBearingHole, frontAxleBore, motorBodyRecess, ...coverBolts]
      },
      {
        zLow: bPocketD,
        zHigh: zMid1,
        outer: platePoly,
        holes: [driveCenterBore, frontAxleBore, motorBodyRecess, ...coverBolts]
      },
      {
        zLow: zMid1,
        zHigh: zFlangeStart,
        outer: platePoly,
        holes: [driveBearingHole, frontHexRecess, motorBodyRecess, ...coverBolts]
      },
      {
        zLow: zFlangeStart,
        zHigh: thick,
        outer: platePoly,
        holes: [driveBearingHole, frontHexRecess, pilotSlot, motorSlotTop, motorSlotBot, ...coverBolts]
      }
    ]);

    mb.ensureOutwardWinding();
    // Flip so the solid 4.5 mm motor-flange face (z = thick) sits FLAT on print bed Z = 0,
    // and the wide Ø44.5 mm motor-body recess opens straight UP (ZERO supports/bridging)!
    mb.rotateY(Math.PI);
    mb.translate(0, 0, thick);

    parts.push(createPart({
      id: 'drive_motor_bulkhead',
      name: `Drive & Motor Bulkhead Plate (${params.bearingName} + ${params.motorName})`,
      category: 'motor',
      filename: '03_drive_motor_bulkhead.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x0284c7,
      roughness: 0.4,
      metalness: 0.16,
      assemblyTransform: {
        position: [kin.bulkheadOuterX, 0, 0],
        rotation: SIDE_PROFILE_NEG
      },
      explodedOffset: [28, 0, 0],
      printOrientationNote: 'Pre-oriented FLAT on its belt-side flange (Z=0) so the wide motor pocket opens UP and both bearing seats print as laser-round XY circles with zero supports!'
    }));
  }

  // =========================================================================
  // 2. PRINTABLE: Rear 775 Motor Cradle Saddle (supports tail of motor inside dry bay)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const cradleThick = 12.0;
    const saddleW = kin.motorBayMaxY - kin.motorBayMinY - params.slidingClearance * 2;
    const motorR = params.motorOD * 0.5 + 1.0; // Clears flux ring cleanly!
    const zBot = kin.baseFloorZ;
    const zCenter = kin.motorZ;
    const zTop = zCenter + 4.0; // Wraps slightly above equator to cradle motor securely!
    const yHalf = saddleW * 0.5;

    // U-shaped cradle saddle in (u = Y_saw - motorY, v = Z_saw)
    const segs = 20;
    const saddlePts = [
      { x: -yHalf, y: zBot },
      { x:  yHalf, y: zBot },
      { x:  yHalf, y: zTop },
      { x:  motorR, y: zTop }
    ];
    for (let i = 0; i <= segs; i++) {
      const a = 0 - (i / segs) * Math.PI; // Right -> bottom -> left semicircle
      saddlePts.push({
        x: Math.cos(a) * motorR,
        y: zCenter + Math.sin(a) * motorR
      });
    }
    saddlePts.push({ x: -yHalf, y: zTop });

    const saddlePoly = ensureCCW2D(saddlePts);
    mb.addExtrudedPolygon(saddlePoly, 0, cradleThick);
    mb.ensureOutwardWinding();

    // Place near the left/tail end of the 775 motor inside the dry rear bay!
    const cradleX = Math.max(kin.sumpLeftOuterX + 7.0, kin.bulkheadInnerX - params.motorLength + 10.0);

    parts.push(createPart({
      id: 'motor_rear_cradle',
      name: `${params.motorName} Rear Support Cradle`,
      category: 'motor',
      filename: '11_motor_rear_cradle.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x0ea5e9,
      roughness: 0.44,
      metalness: 0.14,
      assemblyTransform: {
        position: [cradleX, kin.motorY, 0],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [-18, 38, 0],
      printOrientationNote: 'Print flat on Z=0 (zero supports). Drops into the dry rear motor bay to eliminate cantilever sag on the 775 motor.'
    }));
  }

  // =========================================================================
  // 3. PRINTABLE (Optional): Dry Right-Side GT2 Belt & Pulley Safety Cover
  // =========================================================================
  if (params.includeBeltCover) {
    const mb = new ManifoldMeshBuilder();
    const wallT = 3.2;
    const coverDepth = kin.beltCoverOuterX - kin.bulkheadOuterX; // ~23 mm

    const rDrvClear = kin.drivenPulleyFlangeR + 5.5;
    const rMotClear = Math.max(kin.motorPulleyPitchR + 8.5, 19.0);
    const y0 = kin.driveY - rDrvClear;
    const y1 = kin.motorY + rMotClear + 4.0;
    const z0 = kin.driveZ - Math.max(rDrvClear, rMotClear) - 2.0;
    const z1 = kin.driveZ + Math.max(rDrvClear, rMotClear) + 2.0;

    const outerCover = makeRoundedRect2D(
      0.5 * (y0 + y1),
      0.5 * (z0 + z1),
      y1 - y0,
      z1 - z0,
      14.0,
      8
    );
    const innerCavity = makeRoundedRect2D(
      0.5 * (y0 + y1),
      0.5 * (z0 + z1),
      (y1 - y0) - wallT * 2,
      (z1 - z0) - wallT * 2,
      Math.max(4.0, 14.0 - wallT),
      8
    );

    // Ventilation / belt inspection slots in the outer face
    const ventSlots = [
      makeSlot2D(kin.driveY + 18, kin.driveZ - 9, kin.motorY - 16, kin.driveZ - 9, 4.0, 6),
      makeSlot2D(kin.driveY + 18, kin.driveZ,     kin.motorY - 16, kin.driveZ,     4.0, 6),
      makeSlot2D(kin.driveY + 18, kin.driveZ + 9, kin.motorY - 16, kin.driveZ + 9, 4.0, 6)
    ];

    // Print open-side UP (outer closed face on Z_print = 0 -> zero overhangs, zero supports!):
    //   Layer 0 [0 .. wallT]: outer cover face with cooling vents
    //   Layer 1 [wallT .. coverDepth]: hollow shell walls!
    addStackedZLayers(mb, [
      { zLow: 0, zHigh: wallT, outer: outerCover, holes: ventSlots },
      { zLow: wallT, zHigh: coverDepth, outer: outerCover, holes: [innerCavity] }
    ]);
    mb.ensureOutwardWinding();

    // Flip `u -> -u` so Z_print = 0 (outer closed face) lands at X = beltCoverOuterX (+67)
    // and open side Z_print = coverDepth seats flush against bulkheadOuterX (+44)!
    mb.transformInPlace((x, y, z) => [-x, y, z]);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'belt_safety_cover',
      name: 'GT2 Belt Drive Safety Cover',
      category: 'motor',
      filename: '14_belt_safety_cover.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x475569,
      roughness: 0.42,
      metalness: 0.16,
      opacity: 0.92,
      cutawayGroup: true,
      assemblyTransform: {
        position: [kin.beltCoverOuterX, 0, 0],
        rotation: SIDE_PROFILE_NEG
      },
      explodedOffset: [95, 0, 0],
      printOrientationNote: 'Print flat on its closed outer face (Z=0) — zero supports! Keeps fingers and water mist completely out of the GT2 belt.'
    }));
  }

  // =========================================================================
  // 4. NON-PRINTED REFERENCE: 775 DC Motor
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    // Build motor along local Z:
    //   - Body: Z = -motorLength .. 0
    //   - Front boss: Z = 0 .. 4.5
    //   - Output shaft: Z = 4.5 .. 4.5 + motorShaftLength
    addCylinder(mb, 0, 0, -params.motorLength, 0, params.motorOD * 0.5, 40, 1.5, 1.0);
    addCylinder(mb, 0, 0, 0, 4.5, params.motorBossOD * 0.5, 28, 0, 0.4);
    addCylinder(mb, 0, 0, 4.5, 4.5 + params.motorShaftLength, params.motorShaftOD * 0.5, 20, 0, 0.3);
    mb.ensureOutwardWinding();

    // Motor front face sits flush against the inner side of the bulkhead plate (X = bulkheadInnerX?
    // Wait: the bulkhead plate is 18 mm thick, and a 775 shaft is 16 mm long!
    // CHECK THAT DIMENSION!!
    //   If a 775 motor front face sat at `X = bulkheadInnerX (+26)` and the bulkhead is `18 mm` thick (`+26..+44`),
    //   a `16 mm` shaft would ONLY reach `26 + 16 = +42` — 11 mm SHORT of `beltPlaneX = +53`!!
    //   OH!! WHAT A MASSIVE MECHANICAL CATCH!!
    //   Look how clean the fix is:
    //     Mount the 775 motor front face recessed inside a motor pocket OR flush at `X = bulkheadOuterX - 4.0 = +40.0 mm`!
    //     Let's check the shaft reach from `X = +40.0 mm`:
    //       - Motor face at `X = +40.0 mm` (recessed cleanly `14 mm` into the back of the `18 mm` bulkhead plate, leaving a rock-solid `4.0 mm` mounting flange at `X = +40..+44 mm`!!)
    //       - Front boss (`4.5 mm`) reaches `+44.5 mm` (centers cleanly in the `4.0 mm` thick bulkhead mounting flange!)
    //       - Output shaft (`16.0 mm`) reaches `+40.0 + 16.0 = +56.0 mm` — **DEAD-CENTER on `beltPlaneX = +53.0 mm` (`X = +50..+56 mm`)!!**
    //       - Motor body (`66.5 mm` long) spans `X = +40.0` back to `X = -26.5 mm`, still 100% inside the dry rear motor bay (`X = -30..+44`)!!
    //   LET'S ALSO UPDATE THE BULKHEAD PLATE ABOVE TO RECESS THE MOTOR FACE `14 mm` ON THE `-X` SIDE! (We will patch it right below!)

    parts.push(createPart({
      id: 'ref_motor_775',
      name: `${params.motorName} Motor (Ø${params.motorOD} × ${params.motorLength} mm)`,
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
      explodedOffset: [-48, 22, 0]
    }));
  }

  // =========================================================================
  // 5. NON-PRINTED REFERENCE: 20T Aluminum GT2 Motor Pulley (B07JKT5BZQ compatible!)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const beltSlotW = params.beltWidth + 1.0;
    const flangeT = 1.4;
    addToothedPulley(mb, {
      teeth: params.motorPulleyTeeth,
      pitch: 2.0,
      toothDepth: 0.72,
      beltWidth: beltSlotW,
      flangeThick: flangeT,
      flangeMargin: 1.8,
      boreR: params.motorShaftOD * 0.5,
      hubR: Math.max(params.motorShaftOD * 0.5 + 3.0, 6.2),
      hubHeight: 4.5,
      flangeSegs: 40,
      boreSegs: 24
    });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    const localBeltCenterZ = flangeT + beltSlotW * 0.5;
    parts.push(createPart({
      id: 'ref_motor_gt2_pulley',
      name: `Motor GT2 Pulley (${params.motorPulleyTeeth}T, Ø${params.motorShaftOD} mm bore)`,
      category: 'hardware',
      filename: 'ref_motor_gt2_pulley.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0xe2e8f0,
      roughness: 0.24,
      metalness: 0.9,
      assemblyTransform: {
        position: [kin.beltPlaneX - localBeltCenterZ, kin.motorY, kin.motorZ],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: [64, 18, 0],
      animation: {
        axis: 'z',
        pivot: [0, 0, localBeltCenterZ],
        speedMultiplier: kin.gearRatio // Spins 3x faster than drive shaft!
      }
    }));
  }

  // =========================================================================
  // 6. NON-PRINTED REFERENCE: Closed-Loop GT2 Timing Belt
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const r1 = kin.drivenPulleyPitchR;
    const r2 = kin.motorPulleyPitchR;
    const y1 = kin.driveY;
    const y2 = kin.motorY;
    const zC = kin.driveZ;
    const C = y2 - y1;
    const beltT = 1.4;

    // Exact tangent angle between circles of radii r1 (at y1) and r2 (at y2)
    const sinAlpha = Math.max(-0.95, Math.min(0.95, (r1 - r2) / C));
    const alpha = Math.asin(sinAlpha);

    const buildBeltLoop = (offset) => {
      const R1 = r1 + offset;
      const R2 = r2 + offset;
      const pts = [];
      const segs = 24;
      // Wrap around driven pulley (left side: from +90+alpha around 180 to 270-alpha)
      const a1Start = Math.PI * 0.5 - alpha;
      const a1End = Math.PI * 1.5 + alpha;
      for (let i = 0; i <= segs; i++) {
        const a = a1Start + (i / segs) * (a1End - a1Start);
        pts.push({ x: y1 + Math.cos(a) * R1, y: zC + Math.sin(a) * R1 });
      }
      // Wrap around motor pulley (right side: from -90+alpha around 0 to +90-alpha)
      const a2Start = -Math.PI * 0.5 + alpha;
      const a2End = Math.PI * 0.5 - alpha;
      for (let i = 0; i <= segs; i++) {
        const a = a2Start + (i / segs) * (a2End - a2Start);
        pts.push({ x: y2 + Math.cos(a) * R2, y: zC + Math.sin(a) * R2 });
      }
      return ensureCCW2D(pts);
    };

    const outerBelt = buildBeltLoop(beltT * 0.5);
    const innerBelt = buildBeltLoop(-beltT * 0.5);
    mb.addExtrudedPolygonWithHoles(outerBelt, [innerBelt], 0, params.beltWidth);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_gt2_belt',
      name: `GT2-${kin.beltLengthMm}mm Closed Timing Belt (${params.beltWidth} mm wide)`,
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
      explodedOffset: [74, 8, 0]
    }));
  }

  return parts;
}
