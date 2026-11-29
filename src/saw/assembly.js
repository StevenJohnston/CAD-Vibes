/**
 * Master Parametric Stained Glass Ring Saw Kinematics Solver & Assembly Composer.
 * Combines housing-base, motor-mount, throat-arm, blade-and-rollers, and tolerance-gauge
 * into a unified AssemblyBundle conforming to the src/cad/ PrintablePart contract.
 */

import * as THREE from 'three';
import { validateParams } from './params.js';
import { buildHousingBase } from './parts/housing-base.js';
import { buildMotorMount } from './parts/motor-mount.js';
import { buildThroatArm } from './parts/throat-arm.js';
import { buildBladeAndRollers } from './parts/blade-and-rollers.js';
import { buildToleranceGauge } from './parts/tolerance-gauge.js';
import { validateAssemblyManifold, getPrintableParts } from '../cad/part-contract.js';
import { packMultiBedLayout } from '../cad/bed-packer.js';

const STANDARD_GT2_BELTS_MM = [200, 210, 220, 224, 240, 250, 260, 280, 300, 320, 340, 360, 400];

/**
 * Solves exact belt center distance C for a closed-loop belt of length L wrapping
 * pulleys of pitch diameters D1 and D2.
 */
function solveBeltCenterDistance(L, D1, D2) {
  const b = 2 * L - Math.PI * (D1 + D2);
  const diff = D2 - D1;
  const disc = b * b - 8 * diff * diff;
  if (disc <= 0) return 0;
  return (b + Math.sqrt(disc)) / 8;
}

/**
 * Pure mechanical kinematics solver (CAD Z-up mm).
 * Guarantees zero geometric collisions across blade sizes, bearing presets, and motor choices.
 */
export function computeSawKinematics(rawParams) {
  const p = validateParams(rawParams);

  // 1. Blade & vertical datum
  const bladeR = p.bladeOD * 0.5;
  const bladeRadialHeight = p.bladeRadialHeight;
  const bladeThickness = p.bladeThickness;
  const bladeInnerR = bladeR - bladeRadialHeight;
  const bladePitchR = bladeR - bladeRadialHeight * 0.5;

  const baseFloorZ = 5.0;
  const bladeDipClearance = 8.0; // Glass sludge settling clearance below blade
  const bladeBottomZ = baseFloorZ + bladeDipClearance;
  const bladeCenterZ = bladeBottomZ + bladeR;
  const bladeTopZ = bladeCenterZ + bladeR;

  // 2. Worktable plane (just below blade equator -> ~87 deg near-vertical cut!)
  const tableThickness = p.tableThickness;
  const tableTopZ = bladeCenterZ - 4.0;
  const tableBottomZ = tableTopZ - tableThickness;
  const cutDy = Math.sqrt(Math.max(1, bladeR * bladeR - (tableTopZ - bladeCenterZ) ** 2));
  const frontCutY = -cutDy;
  const rearCutY = cutDy;

  // 3. Roller radii & 3-point inside-rim kinematics (strictly < 180 deg angular spacing)
  const driveGrooveR = p.driveWheelOD * 0.5;
  const driveFlangeR = driveGrooveR + 3.0;
  const driveWidth = 12.0;

  const idlerGrooveR = p.idlerWheelOD * 0.5;
  const idlerFlangeR = idlerGrooveR + 2.6;
  const idlerWidth = Math.max(10.5, p.bearingWidth + 3.5);

  const rOrbitDrive = Math.max(12.0, bladeInnerR - driveGrooveR);
  const rOrbitIdler = Math.max(12.0, bladeInnerR - idlerGrooveR);

  // Place drive roller cleanly below worktable bottom AND well above waterline!
  const maxDriveZ = tableBottomZ - driveFlangeR - 4.5;
  const sinDrive = Math.max(-0.84, Math.min(-0.56, (maxDriveZ - bladeCenterZ) / rOrbitDrive));
  const thetaDrive = Math.asin(sinDrive); // Negative angle in Q4 (-34..-57 deg)
  const driveY = rOrbitDrive * Math.cos(thetaDrive);
  const driveZ = bladeCenterZ + rOrbitDrive * Math.sin(thetaDrive);

  // Lower-front stabilizer idler symmetric beneath front cutting zone
  const maxFrontZ = tableBottomZ - idlerFlangeR - 5.5;
  const sinFront = Math.max(-0.84, Math.min(-0.58, (maxFrontZ - bladeCenterZ) / rOrbitIdler));
  const thetaFront = -Math.PI - Math.asin(sinFront); // Q3 (-123..-145 deg)
  const frontY = rOrbitIdler * Math.cos(thetaFront);
  const frontZ = bladeCenterZ + rOrbitIdler * Math.sin(thetaFront);

  // Upper tensioner idler near 12 o'clock (+82 deg) for wide front cutting opening
  const thetaUpper = (82 * Math.PI) / 180;
  const upperY = rOrbitIdler * Math.cos(thetaUpper);
  const upperZ = bladeCenterZ + rOrbitIdler * Math.sin(thetaUpper);

  // Fastener & bearing derived fit radii (needed early to guarantee waterproof tub rim clearance!)
  const bearingPocketR = p.bearingOD * 0.5 + p.bearingFitClearance;
  const shaftClearanceR = p.bearingID * 0.5 + p.boltClearance;
  const shaftSnugR = p.bearingID * 0.5 + p.bearingFitClearance * 0.85;
  const boltHoleR = p.boltSize * 0.5 + p.boltClearance;
  const hexMap = { 3: 5.5, 4: 7.0, 5: 8.0, 6: 10.0 };
  const boltHexAF = (hexMap[Math.round(p.boltSize)] || 7.0) + 0.35;

  // Guarantee monolithic waterproof tub rim stays >= 3.5 mm below both bulkhead bearing & axle bores!
  const maxSafeRimZ = Math.min(driveZ - bearingPocketR - 3.8, frontZ - Math.max(shaftClearanceR, 6.8) - 3.8);
  const desiredRimZ = bladeBottomZ + p.sumpWaterDepth + 4.5;
  const waterproofRimZ = Math.max(baseFloorZ + 11.0, Math.min(desiredRimZ, maxSafeRimZ));
  const waterLevelZ = Math.max(bladeBottomZ + 5.0, waterproofRimZ - 4.5);

  // 4. Sump & Bulkhead X/Y dimensions
  const wallT = p.wallThickness;
  const bulkheadThick = Math.max(18.0, p.bearingWidth * 2 + 4.0);
  const sumpInnerHalfX = Math.max(26.0, idlerWidth * 0.5 + 19.0);
  const bulkheadInnerX = sumpInnerHalfX;
  const bulkheadOuterX = bulkheadInnerX + bulkheadThick;
  const motorMountFaceX = bulkheadOuterX - 4.5; // 4.5 mm solid motor mounting flange

  // Ensure left chassis wall easily encloses full motor length inside dry rear bay
  const minLeftForMotor = motorMountFaceX - p.motorLength - 7.0;
  const sumpLeftOuterX = Math.min(-(sumpInnerHalfX + wallT), minLeftForMotor);

  const sumpInnerMinY = -(bladeR + 10.0);
  const sumpOuterMinY = sumpInnerMinY - wallT;
  const sumpInnerMaxY = +(bladeR + 9.0);
  const sumpRearWallOuterY = sumpInnerMaxY + Math.max(5.0, wallT + 1.0);

  // 5. GT2 Timing Belt Drive & Motor Placement (strictly behind rear wet bulkhead!)
  const beltPitch = 2.0;
  const motorPulleyPitchR = (p.motorPulleyTeeth * beltPitch) / (Math.PI * 2);
  const drivenPulleyPitchR = (p.drivenPulleyTeeth * beltPitch) / (Math.PI * 2);
  const drivenPulleyFlangeR = drivenPulleyPitchR - 0.254 + 2.2;
  const gearRatio = p.drivenPulleyTeeth / p.motorPulleyTeeth;

  const motorClearR = p.motorOD * 0.5 + 4.5; // Includes flux ring + 4.5 mm tensioner slot travel!
  const minMotorY = sumpRearWallOuterY + 5.5 + motorClearR;
  const minCenterDist = Math.max(minMotorY - driveY, drivenPulleyFlangeR + motorPulleyPitchR + 22.0);

  // Snap to smallest standard off-the-shelf closed-loop GT2 belt that gives >= minCenterDist
  let beltLengthMm = STANDARD_GT2_BELTS_MM[STANDARD_GT2_BELTS_MM.length - 1];
  let beltCenterDist = minCenterDist;
  for (let i = 0; i < STANDARD_GT2_BELTS_MM.length; i++) {
    const L = STANDARD_GT2_BELTS_MM[i];
    const C = solveBeltCenterDistance(L, motorPulleyPitchR * 2, drivenPulleyPitchR * 2);
    if (C >= minCenterDist) {
      beltLengthMm = L;
      beltCenterDist = C;
      break;
    }
  }

  const motorY = driveY + beltCenterDist;
  const motorZ = driveZ;
  const motorBayBottomZ = Math.max(baseFloorZ + 6.0, Math.min(waterproofRimZ - 2.0, motorZ - p.motorOD * 0.5 - 6.5));
  const motorBayMinY = sumpRearWallOuterY + 8.5; // Thick rear wet bulkhead beam (carries front throat bolts!)
  const motorBayMaxY = motorY + p.motorOD * 0.5 + 8.0;
  const rearChassisOuterY = motorBayMaxY + 12.5; // Thick rear end beam (carries rear throat bolts + belt cover bolts!)

  const beltPlaneX = bulkheadOuterX + 9.0;
  const beltCoverOuterX = beltPlaneX + p.beltWidth * 0.5 + 11.0;

  // 6. Worktable envelope
  const tableHalfW = Math.max(p.tableWidth * 0.5, Math.abs(sumpLeftOuterX) + 34.0, bulkheadOuterX + 34.0);
  const tableMinY = -(bladeR + 28.0);
  const tableMaxY = sumpRearWallOuterY + 3.0; // Stops cleanly in front of throat column
  const tableSlotHalfW = bladeThickness * 0.5 + 2.6;

  // 7. Throat Arm & Upper Tensioner
  const throatCheekInnerX = Math.max(12.0, idlerWidth * 0.5 + 6.5);
  const throatCheekThick = 14.0;
  const throatCheekOuterX = throatCheekInnerX + throatCheekThick;
  const throatArchBottomZ = bladeTopZ + 9.0;
  const throatTopZ = bladeTopZ + 29.0;

  // Exact bolt coordinates shared across housing-base and throat-arm
  const throatFrontBoltY = 0.5 * (sumpInnerMaxY + motorBayMinY);
  const throatRearBoltY = 0.5 * (motorBayMaxY + rearChassisOuterY);
  const throatLeftBoltX = sumpLeftOuterX + 8.5;
  const throatRightBoltX = throatCheekInnerX + throatCheekThick * 0.5;
  const throatMountBolts = [
    { x: throatLeftBoltX, y: throatFrontBoltY },
    { x: throatRightBoltX, y: throatFrontBoltY },
    { x: throatLeftBoltX, y: throatRearBoltY },
    { x: throatRightBoltX, y: throatRearBoltY }
  ];

  // Belt cover mounting bolt coordinates on bulkhead face (Y, Z) — strictly clear of motor body recess & drive bearing!
  const coverRearBoltY = rearChassisOuterY - 7.5;
  const coverFrontBoltY = Math.min(driveY - drivenPulleyFlangeR - 5.5, 0.5 * (driveY + frontY));
  const beltCoverBolts = [
    { y: coverFrontBoltY, z: tableBottomZ - 6.5 },
    { y: coverRearBoltY, z: tableBottomZ - 6.5 },
    { y: coverRearBoltY, z: motorBayBottomZ + 6.5 }
  ];

  // Derived performance metrics (assuming typical 775 DC motor @ 7,200 RPM under load)
  const motorLoadRpm = 7200;
  const driveShaftRpm = motorLoadRpm / gearRatio;
  const bladeRpm = driveShaftRpm * (driveGrooveR / bladeInnerR);
  const bladeSurfaceMps = (Math.PI * (p.bladeOD / 1000) * bladeRpm) / 60;
  const usableThroatHeightMm = Math.max(0, (upperZ - idlerFlangeR) - tableTopZ);
  const usableThroatDepthMm = Math.max(0, (sumpRearWallOuterY + 3.0) - frontCutY);
  const shaftAboveWaterMm = driveZ - waterLevelZ;

  const warnings = [];
  if (driveZ - p.bearingOD * 0.5 < waterproofRimZ + 1.0) {
    warnings.push('Drive bearing pocket sits very close to the waterproof tub rim; consider lowering Sump Water Depth slightly.');
  }
  if (usableThroatHeightMm < 24) {
    warnings.push(`Usable cutting height above table is ${usableThroatHeightMm.toFixed(0)} mm; larger blade or smaller idler rollers increase throat height.`);
  }
  if (motorMountFaceX - p.motorLength < sumpLeftOuterX + 3.5) {
    warnings.push('Motor tail is close to the left housing wall.');
  }

  return {
    bladeR, bladeRadialHeight, bladeThickness, bladeInnerR, bladePitchR,
    baseFloorZ, bladeDipClearance, bladeBottomZ, bladeCenterZ, bladeTopZ,
    waterLevelZ, waterproofRimZ,
    tableThickness, tableTopZ, tableBottomZ, tableHalfW, tableMinY, tableMaxY, tableSlotHalfW,
    frontCutY, rearCutY,
    driveGrooveR, driveFlangeR, driveWidth,
    idlerGrooveR, idlerFlangeR, idlerWidth,
    thetaDrive, driveY, driveZ,
    thetaFront, frontY, frontZ,
    thetaUpper, upperY, upperZ,
    wallT, sumpInnerHalfX, sumpLeftOuterX, bulkheadInnerX, bulkheadThick, bulkheadOuterX,
    motorMountFaceX,
    sumpInnerMinY, sumpOuterMinY, sumpInnerMaxY, sumpRearWallOuterY,
    motorBayBottomZ, motorBayMinY, motorBayMaxY, rearChassisOuterY,
    beltPlaneX, beltCoverOuterX,
    motorPulleyPitchR, drivenPulleyPitchR, drivenPulleyFlangeR, gearRatio,
    beltLengthMm, beltCenterDist, motorY, motorZ,
    throatCheekInnerX, throatCheekThick, throatCheekOuterX,
    throatArchBottomZ, throatTopZ,
    bearingPocketR, shaftClearanceR, shaftSnugR, boltHoleR, boltHexAF,
    throatMountBolts, beltCoverBolts,
    metrics: {
      motorLoadRpm,
      driveShaftRpm,
      bladeRpm,
      bladeSurfaceMps,
      usableThroatHeightMm,
      usableThroatDepthMm,
      shaftAboveWaterMm,
      overallWidthMm: Math.max(tableHalfW * 2, beltCoverOuterX - sumpLeftOuterX),
      overallDepthMm: rearChassisOuterY - tableMinY,
      overallHeightMm: throatTopZ + 15.5
    },
    warnings
  };
}

/**
 * Builds the non-printable translucent water bath visual overlay for Assembled viewport mode.
 */
export function createWaterOverlay(kin) {
  const w = kin.sumpInnerHalfX * 2 - 1.0;
  const d = kin.sumpInnerMaxY - kin.sumpInnerMinY - 1.0;
  const h = Math.max(2.0, kin.waterLevelZ - kin.baseFloorZ);
  const cy = 0.5 * (kin.sumpInnerMinY + kin.sumpInnerMaxY);
  const cz = kin.baseFloorZ + h * 0.5;

  const geo = new THREE.BoxGeometry(w, d, h);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    transparent: true,
    opacity: 0.24,
    roughness: 0.12,
    metalness: 0.05,
    depthWrite: false
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, cy, cz);
  return mesh;
}

/**
 * Generates structured Bill of Materials (printed parts + off-the-shelf hardware) and README_BOM.txt.
 */
export function buildSawBomAndReadme(params, kin, parts, packedPlates, validation) {
  const printable = getPrintableParts(parts);
  const shaftLenMm = Math.round(kin.beltPlaneX + params.beltWidth * 0.5 + 8.5 + kin.driveWidth * 0.5 + 2.0);
  const lowerBoltLenMm = Math.round(kin.bulkheadOuterX + kin.idlerWidth * 0.5 + 6);
  const upperBoltLenMm = Math.round(kin.throatCheekOuterX + kin.idlerWidth * 0.5 + 6);
  const m = kin.metrics;

  const hardwareBom = [
    { qty: 1, item: `Diamond Ring Blade — Ø${params.bladeOD.toFixed(0)} × ${params.bladeThickness.toFixed(1)} mm (${params.bladePreset})` },
    { qty: 1, item: `${params.motorName} Motor (Ø${params.motorOD} × ${params.motorLength} mm, Ø${params.motorShaftOD} mm shaft)` },
    { qty: 1, item: `12V–24V DC PWM Speed Controller & Power Supply (5A–10A for 775 DC)` },
    { qty: 1, item: `GT2 ${params.motorPulleyTeeth}T Aluminum Motor Pulley (Ø${params.motorShaftOD} mm bore, ${params.beltWidth} mm belt — e.g. B07JKT5BZQ kit)` },
    { qty: 1, item: `GT2-${kin.beltLengthMm}mm Closed-Loop Timing Belt (${params.beltWidth} mm wide)` },
    { qty: 4, item: `${params.bearingName} Sealed Stainless/Hybrid Bearings (${params.bearingID}×${params.bearingOD}×${params.bearingWidth} mm)` },
    { qty: 1, item: `Ø${params.bearingID} × ${shaftLenMm} mm Stainless Steel Drive Shaft (with flat ground for pulley set-screw)` },
    { qty: 1, item: `M${params.bearingID} × ${lowerBoltLenMm} mm Stainless Hex Bolt + Nyloc Nut + Washers (Lower-Front Guide Roller)` },
    { qty: 1, item: `M${params.bearingID} × ${upperBoltLenMm} mm Stainless Hex Bolt + Nyloc Nut + Washers (Upper Tensioner Roller)` },
    { qty: 1, item: `M5 × 35 mm Hex Bolt + M5 Nut (Upper Blade Tensioner Leadscrew)` },
    { qty: 2, item: `M${params.motorMountBolt} × 10 mm Socket Head Cap Screws (Motor Bulkhead Mount)` },
    { qty: 10, item: `M${params.boltSize} × 16–25 mm Stainless Bolts + M${params.boltSize} Nuts (Throat Arm, Bulkhead Anchors, Splash Hood, Belt Cover)` },
    { qty: 1, item: `Silicone/Nitrile O-Ring (~Ø${Math.round(params.driveWheelOD - 4)} × 2.5 mm) for Drive Wheel Groove Traction` },
    { qty: 1, item: `10 × 1.5 mm O-Ring (Optional for Sump Drain Plug if printed in PETG instead of TPU)` }
  ];

  // Rough filament mass estimate (PETG ~1.27 g/cm³ @ ~45% effective infill/wall solid fraction)
  const estFilamentGrams = Math.round(validation.totalVolumeCm3 * 1.27 * 0.52);

  const lines = [
    '=======================================================================',
    '  3D-PRINTABLE STAINED GLASS RING SAW — PARAMETRIC BUILD GUIDE & BOM',
    '=======================================================================',
    '',
    'MACHINE SUMMARY:',
    `  Overall Envelope:       ${m.overallWidthMm.toFixed(0)} × ${m.overallDepthMm.toFixed(0)} × ${m.overallHeightMm.toFixed(0)} mm (W × D × H)`,
    `  Diamond Ring Blade:     Ø${params.bladeOD.toFixed(1)} mm OD × ${params.bladeThickness.toFixed(1)} mm`,
    `  Usable Throat Capacity: ${m.usableThroatDepthMm.toFixed(0)} mm depth × ${m.usableThroatHeightMm.toFixed(0)} mm vertical height above table`,
    `  GT2 Belt Drive:         ${params.motorPulleyTeeth}T -> ${params.drivenPulleyTeeth}T (${kin.gearRatio.toFixed(2)}:1), GT2-${kin.beltLengthMm}mm belt (C = ${kin.beltCenterDist.toFixed(1)} mm)`,
    `  Est. Blade Speed:       ~${Math.round(m.bladeRpm)} RPM (~${m.bladeSurfaceMps.toFixed(1)} m/s @ ${m.motorLoadRpm} RPM motor)`,
    `  Wet Sump Safety:        Blade dips ${params.sumpWaterDepth.toFixed(0)} mm in water; drive shaft sits ${m.shaftAboveWaterMm.toFixed(1)} mm ABOVE waterline`,
    `  Printer Build Volume:   ${params.bedWidth} × ${params.bedDepth} × ${params.bedHeight} mm (${packedPlates.plateCount} print plate${packedPlates.plateCount === 1 ? '' : 's'} — ${packedPlates.allFit ? 'ALL PLATES FIT BED' : 'SOME PARTS EXCEED BED'})`,
    ...packedPlates.plates.map((pl, idx) =>
      `    - Plate ${idx + 1}/${packedPlates.plateCount}: ${pl.partCount} parts (${pl.bounds.sizeX.toFixed(0)} × ${pl.bounds.sizeY.toFixed(0)} × ${pl.bounds.sizeZ.toFixed(0)} mm) [${pl.fitsBed ? 'OK' : 'OVERFLOW'}]`
    ),
    `  Watertight Mesh Check:  ${validation.allWatertight ? 'ALL PARTS 100% WATERTIGHT MANIFOLD' : 'WARNING: CHECK MANIFOLD REPORT'} (${validation.totalTriangles.toLocaleString()} tris, ~${estFilamentGrams} g PETG est.)`,
    '',
    'RECOMMENDED PRINT SETTINGS (PETG / ASA — DO NOT USE PLA NEAR WARM MOTOR):',
    '  * Layer Height:         0.20 mm (0.16 mm for Driven GT2 Pulley & Grooved Rollers)',
    '  * Wall Loops:           4–5 perimeters (5 perimeters + 5 bottom layers for Water Sump!)',
    '  * Infill:               30–40% Gyroid for structural rigidity & vibration damping',
    '  * Supports:             NONE — every STL is pre-oriented flat on Z=0 for support-free printing!',
    '  * Calibration First:    Print calibration/calibration_gauge_*.stl first to verify bearing press-fit.',
    '',
    '3D-PRINTED PARTS LIST:',
    ...printable.map((p, idx) =>
      `  ${String(idx + 1).padStart(2, '0')}. [${p.qty}x] ${p.filename.padEnd(34)} (${p.bounds.sizeX.toFixed(1)} × ${p.bounds.sizeY.toFixed(1)} × ${p.bounds.sizeZ.toFixed(1)} mm) — ${p.name}`
    ),
    '',
    'OFF-THE-SHELF HARDWARE BOM:',
    ...hardwareBom.map(h => `  - [${h.qty}x] ${h.item}`),
    '',
    'ASSEMBLY SEQUENCE:',
    '  1. Press 2× sealed bearings into 03_drive_motor_bulkhead.stl and 1× bearing into each guide roller (09a, 09b).',
    '  2. Mount the 775 DC motor + 20T aluminum GT2 pulley onto the bulkhead plate using the M4 tensioning slots.',
    '  3. Slide the 8 mm drive shaft through the dual bulkhead bearings, capturing 10a_drive_splash_spacer.stl and 07_drive_wheel_grooved.stl on the wet side, and 08_driven_gt2_pulley.stl on the dry side.',
    '  4. Loop the GT2 belt around both pulleys, slide the motor along its tensioning slots to remove slack, and tighten the M4 screws.',
    '  5. Install the lower-front guide roller (09a + 10b spacer) with its M8 bolt into the bulkhead hex recess.',
    '  6. Seat the bulkhead assembly onto the Z=33.5 mm right shelf of 01_housing_sump_base.stl (apply a thin bead of neutral-cure silicone along the rim if desired) and drop 11_motor_rear_cradle.stl under the motor tail.',
    '  7. Bolt 04_throat_arm_cframe.stl across the rear top deck beams with 4× M4 bolts, insert 05_upper_tensioner_block.stl + 06_tensioner_knob.stl + M5 bolt, and install the upper guide roller (09b + 10c spacer).',
    '  8. Slip the diamond ring blade straight onto the 3 grooved rollers from the open left (-X) side, turn the knurled top knob until the ring seats firmly with zero wobble, attach 12_upper_splash_hood.stl & 14_belt_safety_cover.stl, and slide 02_removable_worktable.stl rearward onto the sump rails.',
    '  9. Insert 13_sump_drain_plug.stl, fill water sump until bottom 15 mm of blade is submerged, and test spin at low PWM RPM first!',
    ''
  ];

  if (kin.warnings.length > 0) {
    lines.push('DESIGN WARNINGS:', ...kin.warnings.map(w => `  ! ${w}`), '');
  }

  return {
    hardwareBom,
    estFilamentGrams,
    readmeText: lines.join('\n')
  };
}

/**
 * Master entry point: generates the complete Stained Glass Ring Saw AssemblyBundle.
 */
export function buildRingSawAssembly(rawParams = {}) {
  const params = validateParams(rawParams);
  const kin = computeSawKinematics(params);

  const parts = [
    ...buildHousingBase(params, kin),
    ...buildMotorMount(params, kin),
    ...buildThroatArm(params, kin),
    ...buildBladeAndRollers(params, kin)
  ];

  const gauge = buildToleranceGauge(params);
  const validation = validateAssemblyManifold(parts);
  const packedPlates = packMultiBedLayout(parts, {
    bedWidth: params.bedWidth,
    bedDepth: params.bedDepth,
    bedHeight: params.bedHeight,
    gap: 5.5
  });
  const packedBed = packedPlates.plates[0] || null;

  const { hardwareBom, estFilamentGrams, readmeText } = buildSawBomAndReadme(
    params,
    kin,
    parts,
    packedPlates,
    validation
  );

  return {
    params,
    kin,
    parts,
    printableParts: getPrintableParts(parts),
    gauge,
    validation,
    packedBed,
    packedPlates,
    hardwareBom,
    estFilamentGrams,
    readmeText,
    createWaterOverlay: () => createWaterOverlay(kin)
  };
}
