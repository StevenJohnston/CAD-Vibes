/**
 * Master Parametric Stained Glass Ring Saw Kinematics Solver & Assembly Composer.
 *
 * True Belt-Driven Ring Saw Kinematics (Taurus-3 style):
 *   - The diamond ring blade has a 100% OPEN interior (zero internal rollers!).
 *   - A closed C-shaped Primary Drive Belt cradles the OUTSIDE rim of the ring blade for ~290 deg:
 *       P1 (Lower-Front, just under the worktable where the blade enters)
 *       -> P2 (Bottom Sump, dipping the ring blade into the water bath)
 *       -> P3 (Lower-Rear guide)
 *       -> P_drive (Rear High-and-Dry Motor Drive Pulley, well ABOVE the waterline & worktable!)
 *       -> P5 (Upper-Rear Sliding Tensioner Pulley inside the throat arch)
 *       -> P6 (Upper-Front Return Pulley tucked inside the curved front splash guard)
 *       -> smooth outer return path looping back around P5 -> P_drive -> P3 -> P2 -> P1!
 *   - Power is supplied high and dry at the back (+75+ mm above waterline!) from a 775 DC motor
 *     via a 20T->60T GT2 secondary belt reduction on the dry right side of the unified C-Frame spine.
 */

import * as THREE from 'three';
import { validateParams } from './params.js';
import { buildHousingBase } from './parts/housing-base.js';
import { buildMotorMount } from './parts/motor-mount.js';
import { buildThroatArm } from './parts/throat-arm.js';
import { buildBladeAndRollers } from './parts/blade-and-rollers.js';
import { buildBladeGuides } from './parts/blade-guides.js';
import { buildToleranceGauge } from './parts/tolerance-gauge.js';
import { validateAssemblyManifold, getPrintableParts } from '../cad/part-contract.js';
import { packMultiBedLayout } from '../cad/bed-packer.js';

const STANDARD_GT2_BELTS_MM = [200, 210, 220, 224, 240, 250, 260, 280, 300, 320, 340, 360, 400];

function solveBeltCenterDistance(L, D1, D2) {
  const b = 2 * L - Math.PI * (D1 + D2);
  const diff = D2 - D1;
  const disc = b * b - 8 * diff * diff;
  if (disc <= 0) return 0;
  return (b + Math.sqrt(disc)) / 8;
}

/**
 * Computes exact CW-traversing external tangent angle from circle A to circle B
 * on the outward side (left-hand normal of A -> B).
 */
function outerTangentNormal(A, B) {
  const dx = B.y - A.y;
  const dz = B.z - A.z;
  const d = Math.hypot(dx, dz) || 1;
  const phi = Math.atan2(dz, dx);
  const cosVal = Math.max(-0.99, Math.min(0.99, (A.r - B.r) / d));
  return phi + Math.acos(cosVal);
}

/**
 * Computes shortest CW sweep angle from aStart to aEnd (returns negative value in (-2*PI, 0]).
 */
function cwSweep(aStart, aEnd) {
  let diff = (aEnd - aStart) % (Math.PI * 2);
  if (diff > 0) diff -= Math.PI * 2;
  if (diff < -Math.PI * 1.98) diff += Math.PI * 2;
  return diff;
}

/**
 * Generates exact closed C-shaped Primary Drive Belt 2D inner & outer contours (in Y-Z blade plane)
 * plus exact total belt pitch-line perimeter in mm.
 */
function solvePrimaryCBeltLoop(pulleys, bladeR, bladeCenterZ, beltThick, grooveLipDepth = 0.65) {
  // pulleys ordered CCW along the inner blade wrap: [P1, P2, P3, P_drive, P5, P6]
  const n = pulleys.length;
  const rBladeOut = bladeR;
  const rBeltIn = bladeR + beltThick;

  const sampleArc = (arr, cy, cz, rad, a0, a1, steps) => {
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (i / steps) * (a1 - a0);
      arr.push({ x: cy + Math.cos(a) * rad, y: cz + Math.sin(a) * rad });
    }
  };

  // Precompute outer bitangent normals along CW return path: P6(5) -> P5(4) -> P_drive(3) -> P3(2) -> P2(1) -> P1(0)
  // For each segment k from pulley[k] to pulley[k-1], alpha[k] is the outward normal angle at BOTH endpoints!
  const segNormals = new Array(n);
  for (let k = n - 1; k >= 1; k--) {
    segNormals[k] = outerTangentNormal(pulleys[k], pulleys[k - 1]);
  }

  const buildFace = (isOuter, lipExtra = 0) => {
    const pts = [];
    const rOffset = isOuter ? (beltThick + lipExtra) : 0;

    // 1. Inner C-arc hugging the diamond ring blade CCW from P1.theta -> P6.theta
    //    Notice: on the blade-contact side, the belt's OUTER (grooved) face touches `bladeR`,
    //    its raised left/right groove cheeks reach `bladeR - lipExtra`,
    //    while its INNER (toothed/pulley) face sits at `bladeR + beltThick`!
    const rArc = isOuter ? (rBladeOut - lipExtra) : rBeltIn;
    const thetaStart = pulleys[0].theta;
    const thetaEnd = pulleys[n - 1].theta;
    const arcSteps = 72;
    for (let i = 0; i <= arcSteps; i++) {
      const a = thetaStart + (i / arcSteps) * (thetaEnd - thetaStart);
      pts.push({ x: Math.cos(a) * rArc, y: bladeCenterZ + Math.sin(a) * rArc });
    }

    // 2. Wrap CW around upper-front nose pulley P6 (index n-1) from inward radial tangent (thetaEnd + PI)
    //    to outgoing outer bitangent segNormals[n-1]!
    const pTop = pulleys[n - 1];
    const rTop = pTop.r + rOffset;
    const aTopIn = pTop.theta + Math.PI;
    const aTopOut = segNormals[n - 1];
    sampleArc(pts, pTop.y, pTop.z, rTop, aTopIn, aTopIn + cwSweep(aTopIn, aTopOut), 16);

    // 3. Intermediate outer return pulleys: P5(4), P_drive(3), P3(2), P2(1)
    for (let k = n - 2; k >= 1; k--) {
      const pk = pulleys[k];
      const rk = pk.r + rOffset;
      const aIn = segNormals[k + 1];
      const aOut = segNormals[k];
      sampleArc(pts, pk.y, pk.z, rk, aIn, aIn + cwSweep(aIn, aOut), 10);
    }

    // 4. Wrap CW around lower-front entry pulley P1 (index 0) from incoming bitangent segNormals[1]
    //    back to inward radial tangent (thetaStart + PI) meeting the blade under the worktable!
    const pBot = pulleys[0];
    const rBot = pBot.r + rOffset;
    const aBotIn = segNormals[1];
    const aBotOut = pBot.theta + Math.PI;
    sampleArc(pts, pBot.y, pBot.z, rBot, aBotIn, aBotIn + cwSweep(aBotIn, aBotOut), 16);

    return pts;
  };

  // Topology: outerGroovedLoop strictly encloses outerLoop, which strictly encloses innerLoop everywhere!
  const outerGroovedLoop = buildFace(true, grooveLipDepth);
  const outerLoop = buildFace(true, 0);
  const innerLoop = buildFace(false, 0);

  // Compute exact pitch-line belt perimeter (midline of belt thickness)
  const midLoop = [];
  for (let i = 0; i < outerLoop.length; i++) {
    midLoop.push({
      x: 0.5 * (outerLoop[i].x + innerLoop[i].x),
      y: 0.5 * (outerLoop[i].y + innerLoop[i].y)
    });
  }
  let perimeterMm = 0;
  for (let i = 0; i < midLoop.length; i++) {
    const a = midLoop[i];
    const b = midLoop[(i + 1) % midLoop.length];
    perimeterMm += Math.hypot(b.x - a.x, b.y - a.y);
  }

  return {
    outerGroovedLoop,
    outerLoop,
    innerLoop,
    grooveLipDepth,
    perimeterMm,
    wrapDeg: ((pulleys[n - 1].theta - pulleys[0].theta) * 180) / Math.PI
  };
}

/**
 * Pure mechanical kinematics solver (CAD Z-up mm).
 */
export function computeSawKinematics(rawParams) {
  const p = validateParams(rawParams);

  // 1. Blade & Primary Belt parameters
  const bladeR = p.bladeOD * 0.5;
  const bladeRadialHeight = p.bladeRadialHeight;
  const bladeThickness = p.bladeThickness;
  const bladeInnerR = bladeR - bladeRadialHeight;
  const bladePitchR = bladeR - bladeRadialHeight * 0.5;

  const primaryBeltW = p.primaryBeltWidth;
  const primaryBeltT = p.primaryBeltThick;
  const beltGrooveLipDepth = Math.min(0.65, bladeRadialHeight * 0.34);
  const rBeltIn = bladeR + primaryBeltT; // Pulley pitch tangent radius from blade center

  // Pulley radii (all centered on X = 0 blade plane!)
  // Flanges match full primaryBeltT so the belt is 100% laterally captured without touching the blade!
  const driveBeltPulleyR = p.driveWheelOD * 0.5;
  const driveBeltFlangeR = driveBeltPulleyR + primaryBeltT;
  const idlerBeltPulleyR = p.idlerWheelOD * 0.5;
  const idlerBeltFlangeR = idlerBeltPulleyR + primaryBeltT;
  const beltPulleyWidth = Math.max(primaryBeltW + 4.2, p.bearingWidth + 3.4);

  const rOrbitIdler = rBeltIn + idlerBeltPulleyR;
  const rOrbitDrive = rBeltIn + driveBeltPulleyR;

  // 2. Vertical datum: guarantee bottom outer belt return clears sump floor by >= 6 mm!
  const baseFloorZ = 5.0;
  const bottomBeltClearance = 6.0;
  const bladeCenterZ = baseFloorZ + bottomBeltClearance + (rOrbitIdler + idlerBeltPulleyR + primaryBeltT + beltGrooveLipDepth);
  const bladeBottomZ = bladeCenterZ - bladeR;
  const bladeTopZ = bladeCenterZ + bladeR;

  // Water bath: immerses bottom `sumpWaterDepth` mm of diamond ring blade (and bottom belt track!)
  const waterLevelZ = Math.min(bladeBottomZ + p.sumpWaterDepth, bladeCenterZ - 34.0);

  // 3. Worktable plane (just below blade equator -> ~86 deg near-vertical front cutting edge!)
  const tableThickness = p.tableThickness;
  const tableTopZ = bladeCenterZ - 6.0;
  const tableBottomZ = tableTopZ - tableThickness;
  const cutDy = Math.sqrt(Math.max(1, bladeR * bladeR - (tableTopZ - bladeCenterZ) ** 2));
  const frontCutY = -cutDy;
  const rearCutY = cutDy;

  // 3b. Lateral Blade-Centering Hardware Specs (4x 624-2RS Pinch Bearings + 3x V624ZZ V-Groove Guides)
  const pinchBearingOD = 13.0;
  const pinchBearingR = pinchBearingOD * 0.5; // 6.5 mm
  const pinchBearingID = 4.0;
  const pinchBearingW = 5.0;
  const pinchAxisX = bladeThickness * 0.5 + p.bladeGuideClearance + pinchBearingR;
  const m4HoleR = 2.0 + p.boltClearance;
  const m4HexAF = 7.0 + 0.35;

  // Under-table fixed pinch-bearing bridge (straddles blade +/-X right underneath worktable!)
  const pinchLowZ = tableBottomZ - 8.2;
  const pinchLowBottomZ = pinchLowZ - 7.3;
  const dzLow = pinchLowZ - bladeCenterZ;
  const yBladeOuterAtTable = -Math.sqrt(Math.max(1, bladeR * bladeR - (tableBottomZ - bladeCenterZ) ** 2));
  const yBladeLowOuter = -Math.sqrt(Math.max(1, bladeR * bladeR - dzLow * dzLow));
  const yBladeLowInner = -Math.sqrt(Math.max(1, bladeInnerR * bladeInnerR - dzLow * dzLow));
  const yPinchLowBlade = 0.5 * (yBladeLowOuter + yBladeLowInner);
  const pinchStandoffY = 1.4;
  const pinchLowBridgeBackY = Math.min(yBladeOuterAtTable - 1.8, yPinchLowBlade - pinchBearingW * 0.5 - pinchStandoffY);
  const pinchLowBridgeThickY = 8.4;
  const pinchLowBridgeFrontY = pinchLowBridgeBackY - pinchLowBridgeThickY;
  const pinchLowBearingCenterY = pinchLowBridgeBackY + pinchStandoffY + pinchBearingW * 0.5;
  const pinchLowSaddleDepth = 4.5;
  const pinchLowSaddleZ = tableBottomZ - pinchLowSaddleDepth;

  // 4. Six C-Belt Loop Pulleys ordered CCW around blade center (all on X = 0 plane!):
  //    P1: Lower-Front Entry Idler — lowered cleanly beneath Under-Table Pinch-Bearing Bridge!
  const maxP1Z = pinchLowBottomZ - idlerBeltFlangeR - 3.2;
  const sinP1 = Math.max(-0.68, Math.min(-0.38, (maxP1Z - bladeCenterZ) / rOrbitIdler));
  const thetaP1 = -Math.PI - Math.asin(sinP1); // ~ -148 deg (clears under-table pinch bridge!)

  const thetaP2 = (-96 * Math.PI) / 180;  // Bottom sump guide idler
  const thetaP3 = (-38 * Math.PI) / 180;  // Lower-rear belt guide
  const thetaDrive = (12 * Math.PI) / 180; // Rear HIGH-AND-DRY Motor Drive Pulley (+78 mm above water!)
  const thetaP5 = (72 * Math.PI) / 180;   // Upper-rear sliding belt tensioner pulley
  const thetaP6 = (134 * Math.PI) / 180;  // Upper-front return pulley inside curved front splash guard!

  const makePulleyStation = (id, name, theta, rOrbit, rPitch, rFlange, role) => ({
    id,
    name,
    role,
    theta,
    rOrbit,
    r: rPitch,
    rFlange,
    y: Math.cos(theta) * rOrbit,
    z: bladeCenterZ + Math.sin(theta) * rOrbit
  });

  const p1 = makePulleyStation('belt_idler_p1', 'Lower-Front Entry Belt Idler (P1)', thetaP1, rOrbitIdler, idlerBeltPulleyR, idlerBeltFlangeR, 'idler');
  const p2 = makePulleyStation('belt_idler_p2', 'Bottom Sump Belt Idler (P2)', thetaP2, rOrbitIdler, idlerBeltPulleyR, idlerBeltFlangeR, 'idler');
  const p3 = makePulleyStation('belt_idler_p3', 'Lower-Rear Belt Idler (P3)', thetaP3, rOrbitIdler, idlerBeltPulleyR, idlerBeltFlangeR, 'idler');
  const pDrive = makePulleyStation('primary_belt_drive_pulley', 'Rear Primary Belt Drive Pulley (P4)', thetaDrive, rOrbitDrive, driveBeltPulleyR, driveBeltFlangeR, 'drive');
  const p5 = makePulleyStation('belt_idler_p5', 'Upper Tensioner Belt Idler (P5)', thetaP5, rOrbitIdler, idlerBeltPulleyR, idlerBeltFlangeR, 'tensioner');
  const p6 = makePulleyStation('belt_idler_p6', 'Splash-Guard Return Belt Idler (P6)', thetaP6, rOrbitIdler, idlerBeltPulleyR, idlerBeltFlangeR, 'idler');

  const beltPulleys = [p1, p2, p3, pDrive, p5, p6];
  const primaryBelt = solvePrimaryCBeltLoop(beltPulleys, bladeR, bladeCenterZ, primaryBeltT, beltGrooveLipDepth);

  // 4b. Three Inner-Rim 3D-Printed Plastic V-Groove Guide Rollers over standard 624ZZ (4x13x5 mm) bearings!
  //     Act as low-wear non-contact / light-contact guard rails (~0.35 mm nominal radial gap, adjustable via ±2 mm slots)
  //     so the blade floats freely during normal cutting yet cannot fall out of line under lateral/pull forces!
  const vGuideBearingOD = 13.0; // Standard 624ZZ (4 x 13 x 5 mm) from builder's bearing kit!
  const vGuideBearingID = 4.0;
  const vGuideBearingW = 5.0;
  const vGuideBearingPocketR = vGuideBearingOD * 0.5 + p.bearingFitClearance;
  const vGuideWidth = 8.0; // Houses 5 mm 624ZZ + 2.8 mm retaining lip + 5 mm flared V/U guard groove!
  const vGuideBore = vGuideBearingID;
  const vGuideRootR = vGuideBearingOD * 0.5 + 2.0; // 8.5 mm (solid 1.9 mm PETG/TPU shell wall over 624ZZ!)
  const vGuideRadialGap = p.vGuideRadialGap;       // 0.35 mm default guard-rail standoff from bladeInnerR
  const vGuideRimOverlap = Math.min(1.15, Math.max(0.55, bladeRadialHeight - beltGrooveLipDepth - 0.25));
  const vGuideGrooveDepth = vGuideRadialGap + vGuideRimOverlap;
  const vGuideOutR = vGuideRootR + vGuideGrooveDepth; // ~9.95 mm (Ø19.9 mm compact plastic V-tire!)
  const vGuideOD = vGuideOutR * 2;
  const vGuideContactR = vGuideRootR + vGuideRadialGap; // Distance from roller center to bladeInnerR
  const vOrbitR = bladeInnerR - vGuideContactR;

  const makeVGuideStation = (id, name, thetaDeg) => {
    const theta = (thetaDeg * Math.PI) / 180;
    const ux = Math.cos(theta);
    const uz = Math.sin(theta);
    return {
      id,
      name,
      theta,
      rOrbit: vOrbitR,
      rOut: vGuideOutR,
      rRoot: vGuideRootR,
      rContact: vGuideContactR,
      width: vGuideWidth,
      ux,
      uz,
      y: ux * vOrbitR,
      z: bladeCenterZ + uz * vOrbitR
    };
  };

  const g1 = makeVGuideStation('vguide_g1', 'Lower Sump Plastic V-Guide Roller (G1, 624ZZ)', -118);
  const g2 = makeVGuideStation('vguide_g2', 'Rear Spine Plastic V-Guide Roller (G2, 624ZZ)', 30);
  const g3 = makeVGuideStation('vguide_g3', 'Upper Arch Plastic V-Guide Roller (G3, 624ZZ)', 106);
  const vGuideStations = [g1, g2, g3];

  // 4c. Height-Adjustable Upper Blade Stabilizer Foot (2x 624ZZ pinch bearings right above glass!)
  const p6BottomClearZ = p6.z - p6.rFlange - primaryBeltT - 2.5;
  const stabMinZ = tableTopZ + 8.0;
  const stabMaxZ = Math.max(tableTopZ + 14.0, Math.min(tableTopZ + 32.0, p6BottomClearZ - pinchBearingR - 3.5));
  const stabNomZ = Math.min(stabMaxZ, tableTopZ + 16.0);
  const stabZ = Math.max(stabMinZ, Math.min(stabMaxZ, tableTopZ + p.stabilizerHeightMm));
  const stabBackY = -bladeR - 1.6;
  const stabThickY = 8.4;
  const stabFrontY = stabBackY - stabThickY;
  const stabBearingCenterY = stabBackY + pinchStandoffY + pinchBearingW * 0.5;
  const stabSlotY = stabFrontY - 5.5;
  const stabSlotZMin = p6.z - 10.0;
  const stabSlotZMax = p6.z + 18.0;
  const stabClampZ = Math.max(stabSlotZMin + 2.0, Math.min(stabSlotZMax - 2.0, p6.z + (stabZ - stabNomZ)));

  const pinchLow = {
    z: pinchLowZ,
    bottomZ: pinchLowBottomZ,
    yBlade: yPinchLowBlade,
    xLeft: -pinchAxisX,
    xRight: pinchAxisX,
    bridgeFrontY: pinchLowBridgeFrontY,
    bridgeBackY: pinchLowBridgeBackY,
    bridgeThickY: pinchLowBridgeThickY,
    standoffY: pinchStandoffY,
    bearingCenterY: pinchLowBearingCenterY,
    saddleDepth: pinchLowSaddleDepth,
    saddleZ: pinchLowSaddleZ
  };

  const pinchHigh = {
    z: stabZ,
    minZ: stabMinZ,
    maxZ: stabMaxZ,
    nomZ: stabNomZ,
    xLeft: -pinchAxisX,
    xRight: pinchAxisX,
    frontY: stabFrontY,
    backY: stabBackY,
    thickY: stabThickY,
    standoffY: pinchStandoffY,
    bearingCenterY: stabBearingCenterY,
    slotY: stabSlotY,
    slotZMin: stabSlotZMin,
    slotZMax: stabSlotZMax,
    clampZ: stabClampZ
  };

  // 5. Fastener & bearing fit radii
  const bearingPocketR = p.bearingOD * 0.5 + p.bearingFitClearance;
  const shaftClearanceR = p.bearingID * 0.5 + p.boltClearance;
  const shaftSnugR = p.bearingID * 0.5 + p.bearingFitClearance * 0.85;
  const boltHoleR = p.boltSize * 0.5 + p.boltClearance;
  const hexMap = { 3: 5.5, 4: 7.0, 5: 8.0, 6: 10.0 };
  const boltHexAF = (hexMap[Math.round(p.boltSize)] || 7.0) + 0.35;

  // 6. Unified C-Frame Drive Spine & Motor Bulkhead X-coordinates
  //    All 6 belt pulleys + 3 inner V-guides mount from this ONE precision flat-printed spine!
  const spineInnerX = Math.max(12.0, beltPulleyWidth * 0.5 + 6.5);
  const spineThick = Math.max(18.0, p.bearingWidth * 2 + 4.0); // 18 mm -> houses dual 608-2RS for P_drive!
  const spineOuterX = spineInnerX + spineThick;                 // +30 mm
  const motorMountFaceX = spineOuterX - 4.5;                    // 4.5 mm solid motor mounting flange

  // 7. Secondary Dry GT2 Timing Belt Drive (High & Dry at the back, centered on Z = pDrive.z!)
  const beltPitch = 2.0;
  const motorPulleyPitchR = (p.motorPulleyTeeth * beltPitch) / (Math.PI * 2);
  const drivenPulleyPitchR = (p.drivenPulleyTeeth * beltPitch) / (Math.PI * 2);
  const drivenPulleyFlangeR = drivenPulleyPitchR - 0.254 + 2.2;
  const gearRatio = p.drivenPulleyTeeth / p.motorPulleyTeeth;

  const beltPlaneX = spineOuterX + 9.0;                         // +39 mm (dry right-hand GT2 belt bay)
  const beltCoverOuterX = beltPlaneX + p.beltWidth * 0.5 + 10.5;

  // Place 775 DC motor strictly behind P_drive's outer belt return span & behind the rear wet sump wall!
  const minMotorClearDist = Math.max(
    drivenPulleyFlangeR + motorPulleyPitchR + 22.0,
    driveBeltPulleyR + primaryBeltT + p.motorOD * 0.5 + 18.0
  );

  let motorBeltLengthMm = STANDARD_GT2_BELTS_MM[STANDARD_GT2_BELTS_MM.length - 1];
  let motorBeltCenterDist = minMotorClearDist;
  for (let i = 0; i < STANDARD_GT2_BELTS_MM.length; i++) {
    const L = STANDARD_GT2_BELTS_MM[i];
    const C = solveBeltCenterDistance(L, motorPulleyPitchR * 2, drivenPulleyPitchR * 2);
    if (C >= minMotorClearDist) {
      motorBeltLengthMm = L;
      motorBeltCenterDist = C;
      break;
    }
  }

  const motorY = pDrive.y + motorBeltCenterDist;
  const motorZ = pDrive.z; // High & dry at the back (~135 mm, well above waterline & worktable!)

  // 8. Monolithic Zero-Hole Lower Water Sump & Dry Rear Pedestal Envelope
  const wallT = p.wallThickness;
  // Wet sump left wall clears blade/belt + 775 motor tail cleanly; right inner wall encloses the C-Frame Lower Jaw (spineOuterX + 3)!
  const sumpInnerMinX = -Math.max(24.0, beltPulleyWidth * 0.5 + 17.0);
  const sumpInnerMaxX = spineOuterX + 3.5; // +33.5 mm -> lower jaw of C-Frame dips cleanly inside seamless wet tub!
  const sumpLeftOuterX = Math.min(sumpInnerMinX - wallT, motorMountFaceX - p.motorLength - 6.0);
  const sumpRightOuterX = sumpInnerMaxX + wallT; // +37.5 mm

  const sumpInnerMinY = Math.floor(Math.min(
    p1.y - idlerBeltPulleyR - primaryBeltT - 6.5,
    pinchLowBridgeFrontY - 7.5
  ));
  const sumpOuterMinY = sumpInnerMinY - wallT;

  // Rear inner wet sump wall clears the climbing outer belt between P3 and P_drive at Z = tableBottomZ!
  const tClimb = (tableBottomZ - p3.z) / Math.max(1, pDrive.z - p3.z);
  const beltRearAtDeckY = p3.y + tClimb * (pDrive.y - p3.y) + driveBeltPulleyR + primaryBeltT;
  const sumpInnerMaxY = Math.ceil(Math.max(p3.y + idlerBeltPulleyR + primaryBeltT + 7.0, beltRearAtDeckY + 7.5));
  const sumpRearWallOuterY = sumpInnerMaxY + Math.max(5.5, wallT + 1.5);

  const rearChassisOuterY = Math.ceil(motorY + p.motorOD * 0.5 + 22.0);

  // 9. Worktable Envelope & Zero-Clearance Throat Insert Pocket
  const tableHalfW = Math.max(p.tableWidth * 0.5, Math.abs(sumpLeftOuterX) + 32.0, sumpRightOuterX + 32.0);
  const tableMinY = sumpOuterMinY - 12.0;
  // Rear edge of worktable stops cleanly in front of the rear ring blade & belt spine!
  const tableMaxY = Math.floor(rearCutY - 6.5);
  const tableSlotHalfW = bladeThickness * 0.5 + 2.8;

  const throatInsert = {
    yMin: Math.max(tableMinY + 12.0, frontCutY - 11.5),
    yMax: frontCutY + 14.0,
    innerHW: Math.max(tableSlotHalfW + 2.8, 6.5),
    outerHW: Math.max(tableSlotHalfW + 2.8, 6.5) + 3.0,
    brimPadY: 3.0,
    stepZ: tableThickness * 0.5,
    kerfHW: bladeThickness * 0.5 + 0.45
  };

  // 10. C-Frame Spine Upper Arch & Bolt Anchors on Dry Rear Deck (Z = tableBottomZ)
  const cframeTopZ = Math.ceil(p5.z + idlerBeltPulleyR + primaryBeltT + 18.0);
  const cframeRearY = rearChassisOuterY - 2.0;

  // 4x M4 bolts anchoring the C-Frame base foot & motor cradle onto the dry rear deck (Y in [sumpRearWallOuterY .. rearChassisOuterY])
  const rearDeckMinY = sumpRearWallOuterY + 3.0;
  const rearDeckBoltFrontY = rearDeckMinY + 9.0;
  const rearDeckBoltRearY = rearChassisOuterY - 10.0;
  const cframeMountBolts = [
    { x: spineInnerX - 24.0, y: rearDeckBoltFrontY },
    { x: spineInnerX + spineThick * 0.5, y: rearDeckBoltFrontY },
    { x: spineInnerX - 24.0, y: rearDeckBoltRearY },
    { x: spineInnerX + spineThick * 0.5, y: rearDeckBoltRearY }
  ];

  // Splash guard mounting bolts on upper-front C-frame horn (near P6)
  const splashGuardBolts = [
    { y: p6.y + 18.0, z: p6.z + 17.5 },
    { y: p6.y + 32.0, z: p6.z + 25.0 }
  ];

  // Belt cover mounting bolts on dry upper-rear right face (strictly clear of motor recess & outer edge!)
  const motorRecessMaxY = motorY + 4.5 + (p.motorOD * 0.5 + 1.2); // Includes ±4.5 mm slot travel + recess radius
  const coverRearBoltY = Math.min(cframeRearY - 6.0, motorRecessMaxY + 6.0);
  const beltCoverBolts = [
    { y: coverRearBoltY, z: motorZ + 14.0 },
    { y: coverRearBoltY, z: motorZ - 14.0 }
  ];

  // 11. Performance & Clearance Telemetry
  const motorLoadRpm = 7200;
  const driveShaftRpm = motorLoadRpm / gearRatio;
  const beltLinearMps = (Math.PI * (p.driveWheelOD / 1000) * driveShaftRpm) / 60;
  const bladeRpm = (beltLinearMps * 60) / (Math.PI * (p.bladeOD / 1000));
  const usableThroatHeightMm = Math.max(0, (p6.z - p6.rFlange - primaryBeltT) - tableTopZ);
  const usableThroatDepthMm = Math.max(0, rearCutY - frontCutY - 6.0); // FULL open ring interior!
  const motorAboveWaterMm = motorZ - waterLevelZ;
  const unsupportedBladeSpanMm = p.includeUpperStabilizer
    ? Math.max(0, (pinchHigh.z - pinchBearingR) - (pinchLow.z + pinchBearingR))
    : Math.max(0, (p6.z - p6.rFlange) - (pinchLow.z + pinchBearingR));

  const warnings = [];
  if (p1.z + p1.rFlange > pinchLowBottomZ - 1.2) {
    warnings.push('Lower-front belt idler (P1) is very close to the under-table pinch bridge.');
  }
  if (usableThroatHeightMm < 28) {
    warnings.push(`Usable cutting height above table is ${usableThroatHeightMm.toFixed(0)} mm; larger blade or smaller idlers increase clearance.`);
  }
  if (motorZ - p.motorOD * 0.5 < tableBottomZ + 2.0) {
    warnings.push('Motor body sits close to the rear chassis deck height.');
  }

  return {
    bladeR, bladeRadialHeight, bladeThickness, bladeInnerR, bladePitchR,
    primaryBeltW, primaryBeltT, beltGrooveLipDepth, rBeltIn,
    driveBeltPulleyR, driveBeltFlangeR, idlerBeltPulleyR, idlerBeltFlangeR, beltPulleyWidth,
    rOrbitIdler, rOrbitDrive,
    baseFloorZ, bladeCenterZ, bladeBottomZ, bladeTopZ, waterLevelZ,
    tableThickness, tableTopZ, tableBottomZ, tableHalfW, tableMinY, tableMaxY, tableSlotHalfW,
    frontCutY, rearCutY,
    p1, p2, p3, pDrive, p5, p6, beltPulleys, primaryBelt,
    pinchBearingOD, pinchBearingR, pinchBearingID, pinchBearingW, pinchAxisX, m4HoleR, m4HexAF,
    pinchLow, pinchHigh, throatInsert,
    vGuideBearingOD, vGuideBearingID, vGuideBearingW, vGuideBearingPocketR, vGuideRadialGap,
    vGuideOD, vGuideOutR, vGuideWidth, vGuideBore, vGuideGrooveDepth, vGuideRootR, vGuideContactR, vOrbitR,
    g1, g2, g3, vGuideStations,
    spineInnerX, spineThick, spineOuterX, motorMountFaceX,
    motorPulleyPitchR, drivenPulleyPitchR, drivenPulleyFlangeR, gearRatio,
    beltPlaneX, beltCoverOuterX, motorBeltLengthMm, motorBeltCenterDist, motorY, motorZ,
    wallT, sumpInnerMinX, sumpInnerMaxX, sumpLeftOuterX, sumpRightOuterX,
    sumpInnerMinY, sumpOuterMinY, sumpInnerMaxY, sumpRearWallOuterY, rearChassisOuterY,
    cframeTopZ, cframeRearY, rearDeckMinY,
    bearingPocketR, shaftClearanceR, shaftSnugR, boltHoleR, boltHexAF,
    cframeMountBolts, splashGuardBolts, beltCoverBolts,
    metrics: {
      motorLoadRpm,
      driveShaftRpm,
      bladeRpm,
      bladeSurfaceMps: beltLinearMps,
      usableThroatHeightMm,
      usableThroatDepthMm,
      motorAboveWaterMm,
      unsupportedBladeSpanMm,
      primaryBeltLengthMm: primaryBelt.perimeterMm,
      primaryBeltWrapDeg: primaryBelt.wrapDeg,
      overallWidthMm: Math.max(tableHalfW * 2, beltCoverOuterX - sumpLeftOuterX),
      overallDepthMm: rearChassisOuterY - tableMinY,
      overallHeightMm: cframeTopZ + 18.0
    },
    warnings
  };
}

/**
 * Translucent blue water bath visual overlay for Assembled viewport mode.
 */
export function createWaterOverlay(kin) {
  const w = (kin.sumpInnerMaxX - kin.sumpInnerMinX) - 1.2;
  const d = (kin.sumpInnerMaxY - kin.sumpInnerMinY) - 1.2;
  const h = Math.max(2.0, kin.waterLevelZ - kin.baseFloorZ);
  const cx = 0.5 * (kin.sumpInnerMinX + kin.sumpInnerMaxX);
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
  mesh.position.set(cx, cy, cz);
  return mesh;
}

/**
 * Structured Bill of Materials & Assembly Guide README.
 */
export function buildSawBomAndReadme(params, kin, parts, packedPlates, validation) {
  const printable = getPrintableParts(parts);
  const shaftLenMm = Math.round(kin.beltPlaneX + params.beltWidth * 0.5 + 8.5 + kin.beltPulleyWidth * 0.5 + 2.0);
  const idlerBoltLenMm = Math.round(kin.spineOuterX + kin.beltPulleyWidth * 0.5 + 6.0);
  const vGuideBoltLenMm = Math.round(kin.spineOuterX + kin.vGuideWidth * 0.5 + 3.0);
  const pinchQty = params.includeUpperStabilizer ? 4 : 2;
  const total624Qty = pinchQty + 3;
  const m = kin.metrics;

  const hardwareBom = [
    { qty: 1, item: `Diamond Ring Blade — Ø${params.bladeOD.toFixed(0)} × ${params.bladeThickness.toFixed(1)} mm (100% open center!)` },
    { qty: 1, item: `Primary C-Loop Ring Drive Belt — ~${Math.round(m.primaryBeltLengthMm)} mm closed loop (${params.primaryBeltWidth} mm wide, grooved outer / GT2 inner, or Taurus-style urethane drive belt)` },
    { qty: 1, item: `${params.motorName} Motor (Ø${params.motorOD} × ${params.motorLength} mm, mounted high & dry +${m.motorAboveWaterMm.toFixed(0)} mm above waterline!)` },
    { qty: 1, item: `12V–24V DC PWM Speed Controller & Power Supply (5A–10A)` },
    { qty: 1, item: `GT2 ${params.motorPulleyTeeth}T Aluminum Motor Pulley (Ø${params.motorShaftOD} mm bore, ${params.beltWidth} mm belt — B07JKT5BZQ compatible)` },
    { qty: 1, item: `GT2-${kin.motorBeltLengthMm}mm Closed-Loop Secondary Timing Belt (${params.beltWidth} mm wide, motor -> P_drive)` },
    { qty: 7, item: `${params.bearingName} Bearings (2× in high-and-dry P_drive housing + 5× in belt idlers P1, P2, P3, P5, P6)` },
    { qty: total624Qty, item: `624ZZ Bearings (4 × 13 × 5 mm, On-Hand Kit — ${pinchQty}× front pinch guides + 3× inside 3D-printed plastic V-groove inner guard rollers G1–G3; zero V624ZZ needed!)` },
    { qty: 1, item: `Ø${params.bearingID} × ${shaftLenMm} mm Stainless Steel Main Drive Shaft (high & dry at rear)` },
    { qty: 5, item: `M${params.bearingID} × ${idlerBoltLenMm} mm Stainless Hex Bolts + Nyloc Nuts + Washers (Idlers P1, P2, P3, P5, P6)` },
    { qty: 3, item: `M4 × ${vGuideBoltLenMm} mm Stainless Socket Head Bolts + Washers + Nyloc Nuts (3× Printed Plastic V-Guide Rollers G1–G3)` },
    { qty: pinchQty, item: `M4 × 20 mm Stainless Hex Bolts + M4 Nyloc Nuts (624ZZ Pinch-Bearing Axles)` },
    { qty: 1, item: `M5 × 35 mm Hex Bolt + M5 Nut (Top C-Belt Tensioner Leadscrew at P5)` },
    ...(params.includeUpperStabilizer ? [{ qty: 1, item: `M4 × 35 mm Hex Bolt + M4 Washer + M4 Nut (Adjustable Upper Stabilizer Clamp Thumbscrew)` }] : []),
    { qty: 2, item: `M${params.motorMountBolt} × 10 mm Socket Head Cap Screws (775 Motor Bulkhead Mount)` },
    { qty: 10, item: `M${params.boltSize} × 16–25 mm Stainless Bolts + M${params.boltSize} Nuts (C-Frame Deck Mount, Motor Cradle, Splash Guard, Belt Cover)` },
    { qty: 1, item: `10 × 1.5 mm O-Ring (for Sump Drain Plug if printed in PETG instead of TPU)` }
  ];

  const estFilamentGrams = Math.round(validation.totalVolumeCm3 * 1.27 * 0.52);

  const lines = [
    '=========================================================================',
    '  3D-PRINTABLE BELT-DRIVEN STAINED GLASS RING SAW — BUILD GUIDE & BOM',
    '=========================================================================',
    '',
    'MACHINE SUMMARY:',
    `  Overall Envelope:         ${m.overallWidthMm.toFixed(0)} × ${m.overallDepthMm.toFixed(0)} × ${m.overallHeightMm.toFixed(0)} mm (W × D × H)`,
    `  Diamond Ring Blade:       Ø${params.bladeOD.toFixed(1)} × ${params.bladeThickness.toFixed(1)} mm (100% open interior — rides on C-drive belt!)`,
    `  Lateral Blade Centering:  4-Layer Lock — ${pinchQty}× 624ZZ pinch bearings (${m.unsupportedBladeSpanMm.toFixed(0)} mm free span) + 3× printed plastic V-groove tires over 624ZZ (${params.vGuideRadialGap.toFixed(2)} mm guard gap) + zero-clearance insert`,
    `  Primary C-Drive Belt:     ~${Math.round(m.primaryBeltLengthMm)} mm loop wrapping ${m.primaryBeltWrapDeg.toFixed(0)} deg of ring blade (under table -> sump -> rear -> front splash guard)`,
    `  Secondary Motor GT2:      ${params.motorPulleyTeeth}T -> ${params.drivenPulleyTeeth}T (${kin.gearRatio.toFixed(2)}:1), GT2-${kin.motorBeltLengthMm}mm belt (C = ${kin.motorBeltCenterDist.toFixed(1)} mm)`,
    `  Motor Dry Elevation:      +${m.motorAboveWaterMm.toFixed(1)} mm ABOVE water level (zero wet-wall shaft penetrations!)`,
    `  Usable Cutting Throat:    ${m.usableThroatDepthMm.toFixed(0)} mm open ring depth × ${m.usableThroatHeightMm.toFixed(0)} mm vertical height above table`,
    `  Est. Blade Speed:         ~${Math.round(m.bladeRpm)} RPM (~${m.bladeSurfaceMps.toFixed(1)} m/s @ ${m.motorLoadRpm} RPM motor)`,
    `  Printer Build Volume:     ${params.bedWidth} × ${params.bedDepth} × ${params.bedHeight} mm (${packedPlates.plateCount} print plate${packedPlates.plateCount === 1 ? '' : 's'} — ${packedPlates.allFit ? 'ALL PLATES FIT BED' : 'CHECK OVERFLOW'})`,
    ...packedPlates.plates.map((pl, idx) =>
      `    - Plate ${idx + 1}/${packedPlates.plateCount}: ${pl.partCount} parts (${pl.bounds.sizeX.toFixed(0)} × ${pl.bounds.sizeY.toFixed(0)} × ${pl.bounds.sizeZ.toFixed(0)} mm) [${pl.fitsBed ? 'OK' : 'OVERFLOW'}]`
    ),
    `  Watertight Mesh Check:    ${validation.allWatertight ? 'ALL PARTS 100% WATERTIGHT MANIFOLD' : 'WARNING: CHECK MANIFOLD'} (${validation.totalTriangles.toLocaleString()} tris, ~${estFilamentGrams} g PETG est.)`,
    '',
    'RECOMMENDED PRINT SETTINGS (PETG / ASA):',
    '  * Layer Height:           0.20 mm (0.16 mm for pulleys, plastic V-tires & tensioner block)',
    '  * Wall Loops:             4–5 perimeters (5 perimeters + 5 bottom layers for seamless Water Sump!)',
    '  * Infill:                 30–40% Gyroid for C-frame stiffness',
    '  * Supports:               NONE — every STL is pre-oriented flat on Z=0!',
    '  * Calibration First:      Print calibration/calibration_gauge_*.stl first to dial in bearing press-fit.',
    '',
    '3D-PRINTED PARTS LIST:',
    ...printable.map((p, idx) =>
      `  ${String(idx + 1).padStart(2, '0')}. [${p.qty}x] ${p.filename.padEnd(36)} (${p.bounds.sizeX.toFixed(1)} × ${p.bounds.sizeY.toFixed(1)} × ${p.bounds.sizeZ.toFixed(1)} mm) — ${p.name}`
    ),
    '',
    'OFF-THE-SHELF HARDWARE BOM:',
    ...hardwareBom.map(h => `  - [${h.qty}x] ${h.item}`),
    '',
    'ASSEMBLY SEQUENCE:',
    '  1. Press 2× bearings into the upper-rear P_drive housing of 03_cframe_drive_spine.stl, 1× bearing into each of the 5 belt idler pulleys (09a..09e), and 1× 624ZZ bearing into each of the 3 printed plastic V-groove inner rollers (17a..17c).',
    '  2. Mount the 775 DC motor + 20T aluminum GT2 pulley onto the high-and-dry rear flange of 03_cframe_drive_spine.stl using the M4 tensioning slots.',
    '  3. Install the main drive shaft through the dual bearings, mounting 07_primary_belt_drive_pulley.stl (and spacer) on the blade side (X=0) and 08_driven_gt2_pulley.stl on the dry right side, then tension the GT2 secondary belt.',
    '  4. Install the 5 belt idler pulleys (P1..P3, P5 in 04_upper_tensioner_block.stl, P6) with spacers, PLUS the 3× printed plastic V-groove inner guide rollers (17a..17c with 624ZZ bearings & spacers 18a..18c) loosely in their radial M4 slots at G1, G2, G3.',
    '  5. Drop the lower jaw of 03_cframe_drive_spine.stl cleanly down into 01_water_sump_base.stl (zero holes in the water basin!) and bolt the spine foot & 11_motor_rear_cradle.stl onto the dry rear deck.',
    '  6. Slip the primary C-drive belt over P1->P2->P3->P_drive->P5->P6 from the open left (-X) side, nest the diamond ring blade into the belt groove, tension 05_tensioner_knob.stl, then slide all 3× plastic V-groove rollers radially outward leaving a ~0.35 mm guard-rail gap off the blade inner rim (blade floats freely during normal cutting, caught cleanly if deflected!) and tighten their M4 bolts.',
    '  7. Mount 2× 624ZZ pinch bearings onto 14_under_table_pinch_bridge.stl, drop the bridge flush into the sump top-rim saddle notches, and slide the right slotted bearing to ~0.1 mm clearance from the blade face before tightening.',
    '  8. Attach 06_front_splash_guard.stl, 12_upper_belt_cover.stl, and the adjustable upper stabilizer (15a_upper_stabilizer_clamp.stl + 15b_upper_stabilizer_foot.stl with 2× 624ZZ pinch bearings + 15c_stabilizer_lock_knob.stl).',
    '  9. Snap 16_worktable_throat_insert.stl up into the underside pocket of 02_removable_worktable.stl, slide the worktable onto the sump rails, insert 13_sump_drain_plug.stl, fill with water, spin by hand to verify smooth zero-drag tracking, and test at low RPM!',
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

export function buildRingSawAssembly(rawParams = {}) {
  const params = validateParams(rawParams);
  const kin = computeSawKinematics(params);

  const parts = [
    ...buildHousingBase(params, kin),
    ...buildThroatArm(params, kin),
    ...buildMotorMount(params, kin),
    ...buildBladeAndRollers(params, kin),
    ...buildBladeGuides(params, kin)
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
