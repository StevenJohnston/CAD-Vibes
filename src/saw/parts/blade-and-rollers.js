/**
 * Diamond Ring Blade (non-printed reference), Sealed Bearings & Axles (non-printed),
 * Printable Grooved Drive Wheel, 60T Driven GT2 Pulley, Upper/Lower Guide Rollers, & Axle Spacers.
 */

import { ManifoldMeshBuilder } from '../../cad/mesh-builder.js';
import { addCylinder, addTube, addTorus, addGroovedPulley, addToothedPulley } from '../../cad/primitives.js';
import { createPart } from '../../cad/part-contract.js';

/**
 * Builds all blade, pulley, roller, bearing, and shaft parts.
 * Every printable part is generated in its optimal flat Z=0 print-bed orientation (zero supports),
 * then placed into machine coordinates via `assemblyTransform`.
 *
 * @param {object} params
 * @param {object} kin - Output of computeSawKinematics(params)
 * @returns {Array<import('../../cad/part-contract.js').PrintablePart>}
 */
export function buildBladeAndRollers(params, kin) {
  const parts = [];

  // Kinematic spin multipliers relative to drive shaft (1.0 rad/s):
  // Drive shaft spins clockwise/CCW around CAD +X axis; blade & rollers spin at exact pitch-radius ratios!
  const bladeSpinRatio = kin.driveGrooveR / kin.bladeInnerR;
  const idlerSpinRatio = kin.driveGrooveR / kin.idlerGrooveR;

  // =========================================================================
  // 1. NON-PRINTED REFERENCE: Diamond Ring Blade (spins in X=0 Y-Z plane)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    // Build centered in XY plane (axis along Z), then assemblyTransform rotates Ry(+90 deg) so axis is X
    addTorus(
      mb,
      0, 0, 0,
      kin.bladePitchR,
      kin.bladeRadialHeight * 0.5,
      kin.bladeThickness * 0.5,
      96,
      16
    );
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_diamond_blade',
      name: `Diamond Ring Blade (Ø${params.bladeOD.toFixed(0)} × ${params.bladeThickness.toFixed(1)} mm)`,
      category: 'hardware',
      filename: 'ref_diamond_blade.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0xe2e8f0,
      roughness: 0.22,
      metalness: 0.88,
      assemblyTransform: {
        position: [0, 0, kin.bladeCenterZ],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: [-55, 0, 0], // Slides straight off the open -X (left) side for blade swaps!
      animation: {
        axis: 'z', // Local Z axis becomes CAD +X after Ry(+90 deg)!
        pivot: [0, 0, 0],
        speedMultiplier: bladeSpinRatio
      }
    }));
  }

  // =========================================================================
  // 2. PRINTABLE: Main Grooved Friction / Grommet Drive Wheel (Lower Rear, X=0)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const hubExtend = 4.0;
    const totalW = kin.driveWidth + hubExtend;
    // Built flat on Z=0: grooved rim centered at Z = driveWidth/2, integral clamping hub extending to Z = totalW
    addGroovedPulley(mb, {
      outerR: kin.driveFlangeR,
      grooveR: kin.driveGrooveR,
      width: kin.driveWidth,
      flangeThick: 2.2,
      grooveType: 'U',
      grooveFlatWidth: Math.max(2.6, kin.bladeThickness + 1.2), // Seats rubber O-ring / grommet + blade
      boreR: kin.shaftSnugR,
      lipChamfer: 0.6,
      segments: 64
    });
    // Extended hub collar on the +X (bulkhead-facing) side for M4 set-screw / shaft engagement
    // Merged cleanly by adding a separate stepped tube? No — build as ONE single revolve profile so 0 internal faces!
    const mbClean = new ManifoldMeshBuilder();
    const fl = 2.2;
    const ch = 0.6;
    const z0 = 0;
    const z1 = kin.driveWidth;
    const zMid = kin.driveWidth * 0.5;
    const halfFlat = Math.max(1.2, (kin.bladeThickness + 1.2) * 0.5);
    const zG0 = zMid - halfFlat;
    const zG1 = zMid + halfFlat;
    const rLead = kin.driveGrooveR + (kin.driveFlangeR - kin.driveGrooveR) * 0.3;
    const hubR = Math.min(kin.driveGrooveR - 1.5, Math.max(kin.shaftSnugR + 5.5, 10.5));
    const boreR = kin.shaftSnugR;

    const prof = [
      { r: boreR, z: z0 },
      { r: kin.driveFlangeR - ch, z: z0 },
      { r: kin.driveFlangeR, z: z0 + ch },
      { r: kin.driveFlangeR, z: z0 + fl },
      { r: rLead, z: z0 + fl + (zG0 - (z0 + fl)) * 0.55 },
      { r: kin.driveGrooveR, z: zG0 },
      { r: kin.driveGrooveR, z: zG1 },
      { r: rLead, z: z1 - fl - ((z1 - fl) - zG1) * 0.55 },
      { r: kin.driveFlangeR, z: z1 - fl },
      { r: kin.driveFlangeR, z: z1 - ch },
      { r: kin.driveFlangeR - ch, z: z1 },
      { r: hubR, z: z1 },
      { r: hubR, z: totalW - 0.5 },
      { r: hubR - 0.5, z: totalW },
      { r: boreR, z: totalW }
    ];
    // Use addRevolveProfile via primitives
    const { addRevolveProfile } = awaitOrSyncRevolve();
    addRevolveProfile(mbClean, prof, { segments: 64, closedLoop: true });
    mbClean.ensureOutwardWinding();
    mbClean.shiftToBedOrigin(true);

    // Local groove center is at local Z = driveWidth / 2.
    // Rotate Ry(+90 deg): local +Z maps to CAD +X!
    // So placing origin at X = -driveWidth/2 puts groove dead-center at X = 0 and hub extending toward +X!
    parts.push(createPart({
      id: 'drive_wheel_grooved',
      name: `Main Grooved Drive Wheel (Ø${params.driveWheelOD.toFixed(0)} mm)`,
      category: 'drive',
      filename: '07_drive_wheel_grooved.stl',
      mesh: mbClean,
      printable: true,
      qty: 1,
      color: 0x0ea5e9,
      roughness: 0.36,
      metalness: 0.14,
      assemblyTransform: {
        position: [-kin.driveWidth * 0.5, kin.driveY, kin.driveZ],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: [-26, 0, 0],
      animation: {
        axis: 'z',
        pivot: [0, 0, kin.driveWidth * 0.5],
        speedMultiplier: 1.0
      },
      printOrientationNote: 'Print flat on Z=0 (PETG/ASA, 5 walls, 40% gyroid infill). Stretch a silicone/nitrile O-ring into the U-groove for high wet-blade traction.'
    }));
  }

  // =========================================================================
  // 3. PRINTABLE: Driven GT2 Timing Pulley (Dry right belt bay, X = beltPlaneX)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const beltSlotW = params.beltWidth + 1.0;
    const flangeT = 1.8;
    const hubH = 5.0;
    const hubR = Math.min(kin.drivenPulleyPitchR - 3.5, Math.max(kin.shaftSnugR + 6.0, 11.0));
    addToothedPulley(mb, {
      teeth: params.drivenPulleyTeeth,
      pitch: 2.0,
      toothDepth: 0.75,
      beltWidth: beltSlotW,
      flangeThick: flangeT,
      flangeMargin: 2.2,
      boreR: kin.shaftSnugR,
      hubR,
      hubHeight: hubH,
      flangeSegs: 64,
      boreSegs: 36
    });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    // Belt groove center is at local Z = flangeT + beltSlotW/2
    const localBeltCenterZ = flangeT + beltSlotW * 0.5;
    parts.push(createPart({
      id: 'driven_gt2_pulley',
      name: `Driven GT2 Pulley (${params.drivenPulleyTeeth}T, ${kin.gearRatio.toFixed(1)}:1)`,
      category: 'drive',
      filename: `08_driven_gt2_${params.drivenPulleyTeeth}t_pulley.stl`,
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x6366f1,
      roughness: 0.35,
      metalness: 0.16,
      assemblyTransform: {
        position: [kin.beltPlaneX - localBeltCenterZ, kin.driveY, kin.driveZ],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: [58, 0, 0],
      animation: {
        axis: 'z',
        pivot: [0, 0, localBeltCenterZ],
        speedMultiplier: 1.0
      },
      printOrientationNote: 'Print flat on Z=0 at 0.16 mm layer height for crisp GT2 tooth engagement. Press onto 8 mm drive shaft (or add M4 cross-pin/key).'
    }));
  }

  // =========================================================================
  // 4 & 5. PRINTABLE: Lower-Front & Upper-Tensioner Grooved Guide Rollers (2x)
  // =========================================================================
  const buildIdlerRollerMesh = () => {
    const mb = new ManifoldMeshBuilder();
    const pocketDepth = Math.min(params.bearingWidth + 0.4, kin.idlerWidth - 1.8);
    addGroovedPulley(mb, {
      outerR: kin.idlerFlangeR,
      grooveR: kin.idlerGrooveR,
      width: kin.idlerWidth,
      flangeThick: 2.0,
      grooveType: 'U',
      grooveFlatWidth: Math.max(2.2, kin.bladeThickness + 0.8),
      boreR: Math.max(kin.shaftClearanceR + 0.8, params.bearingOD * 0.5 - 2.6), // Clears bearing inner race!
      bearingPocketR: kin.bearingPocketR,
      bearingPocketDepth: pocketDepth,
      doubleBearingPocket: false,
      lipChamfer: 0.5,
      segments: 56
    });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);
    return mb;
  };

  const lowerIdlerMesh = buildIdlerRollerMesh();
  parts.push(createPart({
    id: 'guide_roller_lower',
    name: `Lower-Front Guide Roller (${params.bearingName})`,
    category: 'drive',
    filename: '09a_lower_guide_roller.stl',
    mesh: lowerIdlerMesh,
    printable: true,
    qty: 1,
    color: 0x14b8a6,
    roughness: 0.36,
    metalness: 0.14,
    assemblyTransform: {
      position: [-kin.idlerWidth * 0.5, kin.frontY, kin.frontZ],
      rotation: [0, Math.PI * 0.5, 0]
    },
    explodedOffset: [-34, -18, 0],
    animation: {
      axis: 'z',
      pivot: [0, 0, kin.idlerWidth * 0.5],
      speedMultiplier: idlerSpinRatio
    },
    printOrientationNote: 'Print flat on Z=0 (bearing pocket faces UP — zero supports). Press one sealed bearing into the pocket from the +X side.'
  }));

  const upperIdlerMesh = buildIdlerRollerMesh();
  parts.push(createPart({
    id: 'guide_roller_upper',
    name: `Upper Tensioner Guide Roller (${params.bearingName})`,
    category: 'drive',
    filename: '09b_upper_guide_roller.stl',
    mesh: upperIdlerMesh,
    printable: true,
    qty: 1,
    color: 0x14b8a6,
    roughness: 0.36,
    metalness: 0.14,
    assemblyTransform: {
      position: [-kin.idlerWidth * 0.5, kin.upperY, kin.upperZ],
      rotation: [0, Math.PI * 0.5, 0]
    },
    explodedOffset: [-34, 0, 32],
    animation: {
      axis: 'z',
      pivot: [0, 0, kin.idlerWidth * 0.5],
      speedMultiplier: idlerSpinRatio
    },
    printOrientationNote: 'Identical to lower guide roller. Print flat on Z=0, press sealed bearing in from +X side.'
  }));

  // =========================================================================
  // 6. PRINTABLE: Precision Axle Spacers & Wet-Side Splash Slinger
  // =========================================================================
  // 6a. Drive shaft spacer + splash slinger disk (spans from drive wheel hub to bulkhead inner bearing!)
  {
    const hubEndX = kin.driveWidth * 0.5 + 4.0;
    const spacerLen = Math.max(4.0, kin.bulkheadInnerX - hubEndX - 0.3);
    const mb = new ManifoldMeshBuilder();
    const { addRevolveProfile } = awaitOrSyncRevolve();
    const innerR = kin.shaftClearanceR;
    const bodyR = Math.min(params.bearingID * 0.5 + 3.2, params.bearingOD * 0.5 - 2.0);
    const slingerR = Math.min(kin.driveGrooveR - 1.0, params.bearingOD * 0.5 + 3.5);
    const slingerZ0 = Math.max(1.0, spacerLen - 4.0);
    const slingerZ1 = Math.max(slingerZ0 + 1.8, spacerLen - 1.8);
    // Single revolved sleeve with integral splash-slinger umbrella flange right in front of the bulkhead bearing!
    addRevolveProfile(mb, [
      { r: innerR, z: 0 },
      { r: bodyR, z: 0 },
      { r: bodyR, z: slingerZ0 },
      { r: slingerR, z: slingerZ0 + 0.8 },
      { r: slingerR, z: slingerZ1 },
      { r: bodyR, z: slingerZ1 + 0.6 },
      { r: bodyR, z: spacerLen },
      { r: innerR, z: spacerLen }
    ], { segments: 44, closedLoop: true });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    parts.push(createPart({
      id: 'drive_splash_spacer',
      name: 'Drive Shaft Spacer & Splash Slinger',
      category: 'drive',
      filename: '10a_drive_splash_spacer.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x38bdf8,
      roughness: 0.4,
      metalness: 0.12,
      assemblyTransform: {
        position: [hubEndX + 0.15, kin.driveY, kin.driveZ],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: [16, 0, 0],
      animation: {
        axis: 'z',
        pivot: [0, 0, spacerLen * 0.5],
        speedMultiplier: 1.0
      },
      printOrientationNote: 'Print flat on Z=0. Flings water droplets radially away from the bulkhead bearing seat.'
    }));
  }

  // 6b. Lower-front idler standoff sleeve (spans from idler right face to bulkhead inner X=+26)
  {
    const startX = kin.idlerWidth * 0.5;
    const spacerLen = Math.max(4.0, kin.bulkheadInnerX - startX - 0.3);
    const innerR = kin.shaftClearanceR;
    const outerR = Math.max(innerR + 2.6, params.bearingID * 0.5 + 3.0);
    const mb = new ManifoldMeshBuilder();
    addTube(mb, 0, 0, 0, spacerLen, outerR, innerR, 40, 0.5, 0.25);
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    parts.push(createPart({
      id: 'lower_idler_spacer',
      name: 'Lower-Front Idler Standoff Sleeve',
      category: 'drive',
      filename: '10b_lower_idler_spacer.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x38bdf8,
      roughness: 0.4,
      metalness: 0.12,
      assemblyTransform: {
        position: [startX + 0.15, kin.frontY, kin.frontZ],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: [-12, -16, 0],
      printOrientationNote: 'Print flat on Z=0. Presses strictly against the bearing inner race to center the roller at X=0.'
    }));
  }

  // 6c. Upper idler standoff sleeve (spans from upper idler right face to throat cheek inner X=+12)
  {
    const startX = kin.idlerWidth * 0.5;
    const spacerLen = Math.max(3.5, kin.throatCheekInnerX - startX - 0.2);
    const innerR = kin.shaftClearanceR;
    const outerR = Math.max(innerR + 2.6, params.bearingID * 0.5 + 3.0);
    const mb = new ManifoldMeshBuilder();
    addTube(mb, 0, 0, 0, spacerLen, outerR, innerR, 40, 0.4, 0.2);
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    parts.push(createPart({
      id: 'upper_idler_spacer',
      name: 'Upper Tensioner Roller Standoff Sleeve',
      category: 'drive',
      filename: '10c_upper_idler_spacer.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x38bdf8,
      roughness: 0.4,
      metalness: 0.12,
      assemblyTransform: {
        position: [startX + 0.1, kin.upperY, kin.upperZ],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: [-14, 0, 32],
      printOrientationNote: 'Print flat on Z=0. Centers the upper guide roller on the X=0 blade plane.'
    }));
  }

  // =========================================================================
  // 7. NON-PRINTED REFERENCE: 4x Sealed Bearings & Stainless Steel Shafts
  // =========================================================================
  const makeBearingRef = (id, name, xPos, yPos, zPos, expOffset) => {
    const mb = new ManifoldMeshBuilder();
    addTube(mb, 0, 0, 0, params.bearingWidth, params.bearingOD * 0.5, params.bearingID * 0.5, 36, 0.4, 0.3);
    mb.ensureOutwardWinding();
    return createPart({
      id,
      name,
      category: 'hardware',
      filename: `${id}.stl`,
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0x94a3b8,
      roughness: 0.25,
      metalness: 0.85,
      assemblyTransform: {
        position: [xPos, yPos, zPos],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: expOffset
    });
  };

  // Dual bearings inside right drive bulkhead (X = +26..+44)
  parts.push(makeBearingRef(
    'ref_bearing_drive_wet',
    `Drive Bearing Inner (${params.bearingName})`,
    kin.bulkheadInnerX + 0.2, kin.driveY, kin.driveZ, [26, 0, 0]
  ));
  parts.push(makeBearingRef(
    'ref_bearing_drive_dry',
    `Drive Bearing Outer (${params.bearingName})`,
    kin.bulkheadOuterX - params.bearingWidth - 0.2, kin.driveY, kin.driveZ, [38, 0, 0]
  ));
  // Lower-front idler bearing (seated inside lower roller from +X)
  parts.push(makeBearingRef(
    'ref_bearing_idler_lower',
    `Lower Idler Bearing (${params.bearingName})`,
    kin.idlerWidth * 0.5 - params.bearingWidth - 0.1, kin.frontY, kin.frontZ, [-22, -18, 0]
  ));
  // Upper tensioner idler bearing (seated inside upper roller from +X)
  parts.push(makeBearingRef(
    'ref_bearing_idler_upper',
    `Upper Idler Bearing (${params.bearingName})`,
    kin.idlerWidth * 0.5 - params.bearingWidth - 0.1, kin.upperY, kin.upperZ, [-22, 0, 32]
  ));

  // Main 8 mm stainless steel drive shaft (spans from left face of drive wheel to right hub of 60T pulley)
  {
    const xStart = -kin.driveWidth * 0.5 - 2.0;
    const xEnd = kin.beltPlaneX + params.beltWidth * 0.5 + 8.5;
    const shaftLen = xEnd - xStart;
    const mb = new ManifoldMeshBuilder();
    addCylinder(mb, 0, 0, 0, shaftLen, params.bearingID * 0.5, 28, 0.5, 0.5);
    mb.ensureOutwardWinding();
    parts.push(createPart({
      id: 'ref_drive_shaft',
      name: `Main Drive Shaft (Ø${params.bearingID} × ${Math.round(shaftLen)} mm SS)`,
      category: 'hardware',
      filename: 'ref_drive_shaft.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0xcbd5e1,
      roughness: 0.2,
      metalness: 0.92,
      assemblyTransform: {
        position: [xStart, kin.driveY, kin.driveZ],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: [74, 0, 0]
    }));
  }

  // Lower-front M8 axle bolt & Upper tensioner M8 axle bolt (reference)
  const makeAxleBoltRef = (id, name, xStart, xEnd, yPos, zPos, expOffset) => {
    const len = xEnd - xStart;
    const mb = new ManifoldMeshBuilder();
    addCylinder(mb, 0, 0, 0, len, params.bearingID * 0.5, 24, 0.4, 0.4);
    mb.ensureOutwardWinding();
    return createPart({
      id,
      name,
      category: 'hardware',
      filename: `${id}.stl`,
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0xcbd5e1,
      roughness: 0.22,
      metalness: 0.9,
      assemblyTransform: {
        position: [xStart, yPos, zPos],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: expOffset
    });
  };

  parts.push(makeAxleBoltRef(
    'ref_lower_idler_bolt',
    `Lower Idler Axle Bolt (M${params.bearingID} × ${Math.round(kin.bulkheadOuterX + kin.idlerWidth * 0.5 + 4)} mm)`,
    -kin.idlerWidth * 0.5 - 3.0, kin.bulkheadOuterX - 1.5, kin.frontY, kin.frontZ, [42, -18, 0]
  ));

  parts.push(makeAxleBoltRef(
    'ref_upper_idler_bolt',
    `Upper Tensioner Axle Bolt (M${params.bearingID} × ${Math.round(kin.throatCheekOuterX + kin.idlerWidth * 0.5 + 5)} mm)`,
    -kin.idlerWidth * 0.5 - 3.0, kin.throatCheekOuterX + 2.0, kin.upperY, kin.upperZ, [32, 0, 32]
  ));

  return parts;
}

// Helper import reference so revolve stays synchronous cleanly
import { addRevolveProfile as _revolve } from '../../cad/primitives.js';
function awaitOrSyncRevolve() {
  return { addRevolveProfile: _revolve };
}
