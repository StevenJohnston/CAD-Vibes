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
import { buildFasteners } from './parts/fasteners.js';
import { buildToleranceGauge } from './parts/tolerance-gauge.js';
import { validateAssemblyManifold, getPrintableParts } from '../../cad/part-contract.js';
import { packMultiBedLayout } from '../../cad/bed-packer.js';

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
 * Generates exact closed 2D outer & inner contours (in Y-Z blade plane) and pitch-line length
 * for the Secondary GT2 Motor Timing Belt with a top-mounted backside idler tensioner (P_gt2).
 * Driven pulley (r1) sits at (y1, zC); motor pulley (r2) sits at (y2, zC); backside idler (rI) sits at (yI, zI).
 */
function solveSecondaryGT2BeltLoop(y1, y2, zC, r1, r2, yI, zI, rI, beltT = 1.4) {
  const C = Math.max(1.0, y2 - y1);
  const sinA = Math.max(-0.95, Math.min(0.95, (r1 - r2) / C));
  const cosA = Math.sqrt(Math.max(1e-6, 1 - sinA * sinA));
  const alpha = Math.asin(sinA);
  const rIeff = rI + beltT * 0.5;

  const dxI = yI - y1;
  const dzI = zI - zC;
  const distToTopLine = (dxI * sinA + dzI * cosA) - r1;
  const penetrationMm = rIeff - distToTopLine;

  const lenBot = Math.sqrt(Math.max(1e-4, C * C - (r1 - r2) * (r1 - r2)));
  const normPos = (a) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

  const sampleArcCCW = (pts, cy, cz, rad, aStart, aEnd, segs) => {
    const sweep = normPos(aEnd - aStart);
    for (let i = 0; i <= segs; i++) {
      const a = aStart + (i / segs) * sweep;
      pts.push({ x: cy + Math.cos(a) * rad, y: cz + Math.sin(a) * rad });
    }
  };

  const sampleArcCW = (pts, cy, cz, rad, aStart, aEnd, segs) => {
    const sweep = -normPos(aStart - aEnd);
    for (let i = 0; i <= segs; i++) {
      const a = aStart + (i / segs) * sweep;
      pts.push({ x: cy + Math.cos(a) * rad, y: cz + Math.sin(a) * rad });
    }
  };

  // Unengaged / straight top tangent fallback
  const d1 = Math.hypot(dxI, dzI);
  const d2 = Math.hypot(y2 - yI, zC - zI);
  const canEngage =
    penetrationMm > 0.08 &&
    d1 > r1 + rIeff + 0.15 &&
    d2 > r2 + rIeff + 0.15;

  if (!canEngage) {
    const a1Top = Math.PI * 0.5 - alpha;
    const a1Bot = -Math.PI * 0.5 + alpha;
    const a2Bot = -Math.PI * 0.5 + alpha;
    const a2Top = Math.PI * 0.5 - alpha;

    const buildStraight = (offset) => {
      const pts = [];
      sampleArcCCW(pts, y1, zC, r1 + offset, a1Top, a1Bot, 24);
      sampleArcCCW(pts, y2, zC, r2 + offset, a2Bot, a2Top, 24);
      return pts;
    };

    const outerLoop = buildStraight(+beltT * 0.5);
    const innerLoop = buildStraight(-beltT * 0.5);
    const lengthMm = 2 * lenBot + Math.PI * (r1 + r2) + 2 * alpha * (r1 - r2);
    const motorWrapDeg = (normPos(a2Top - a2Bot) * 180) / Math.PI;
    return {
      outerLoop,
      innerLoop,
      lengthMm,
      engaged: false,
      penetrationMm: Math.max(0, penetrationMm),
      motorWrapDeg
    };
  }

  // Engaged: exact crossed tangents P_drive -> P_gt2 (above P_drive, below P_gt2) and P_gt2 -> Motor (below P_gt2, above Motor)
  const a1Bot = -Math.PI * 0.5 + alpha;
  const a2Bot = -Math.PI * 0.5 + alpha;

  const phi1 = Math.atan2(dzI, dxI);
  const beta1 = Math.acos(Math.max(-0.999, Math.min(0.999, (r1 + rIeff) / d1)));
  const a1Top = phi1 + beta1;
  const aI_left = a1Top + Math.PI;
  const seg1I = Math.sqrt(Math.max(1e-4, d1 * d1 - (r1 + rIeff) * (r1 + rIeff)));

  const phi2 = Math.atan2(zC - zI, y2 - yI);
  const beta2 = Math.acos(Math.max(-0.999, Math.min(0.999, (r2 + rIeff) / d2)));
  const aI_right = phi2 - beta2;
  const a2Top = aI_right + Math.PI;
  const segI2 = Math.sqrt(Math.max(1e-4, d2 * d2 - (r2 + rIeff) * (r2 + rIeff)));

  // Parallel offset property: (r1 + off) + (rIeff - off) === r1 + rIeff (constant tangent angles for outer & inner!)
  // Walk CCW around the enclosed belt loop:
  //   1. Driven pulley (y1, zC): CCW from a1Top around left to a1Bot
  //   2. Bottom straight tangent -> Motor pulley (y2, zC): CCW from a2Bot around right to a2Top
  //   3. Upper-right tangent -> Backside idler (yI, zI): CW under idler from aI_right back to aI_left!
  const buildDeflected = (offset) => {
    const pts = [];
    sampleArcCCW(pts, y1, zC, r1 + offset, a1Top, a1Bot, 24);
    sampleArcCCW(pts, y2, zC, r2 + offset, a2Bot, a2Top, 22);
    sampleArcCW(pts, yI, zI, rIeff - offset, aI_right, aI_left, 14);
    return pts;
  };

  const outerLoop = buildDeflected(+beltT * 0.5);
  const innerLoop = buildDeflected(-beltT * 0.5);

  const wrap1 = normPos(a1Bot - a1Top);
  const wrap2 = normPos(a2Top - a2Bot);
  const wrapI = normPos(aI_right - aI_left);
  const lengthMm = lenBot + seg1I + segI2 + wrap1 * r1 + wrap2 * r2 + wrapI * rIeff;

  return {
    outerLoop,
    innerLoop,
    lengthMm,
    engaged: true,
    penetrationMm,
    motorWrapDeg: (wrap2 * 180) / Math.PI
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
  const p5Base = makePulleyStation('belt_idler_p5', 'Upper Tensioner Belt Idler (P5)', thetaP5, rOrbitIdler, idlerBeltPulleyR, idlerBeltFlangeR, 'tensioner');
  const p6 = makePulleyStation('belt_idler_p6', 'Splash-Guard Return Belt Idler (P6)', thetaP6, rOrbitIdler, idlerBeltPulleyR, idlerBeltFlangeR, 'idler');

  // 4a. Fastener & bearing fit radii (needed upfront for both tensioner carriages!)
  const bearingPocketR = p.bearingOD * 0.5 + p.bearingFitClearance;
  const shaftClearanceR = p.bearingID * 0.5 + p.boltClearance;
  const shaftSnugR = p.bearingID * 0.5 + p.bearingFitClearance * 0.85;
  const boltHoleR = p.boltSize * 0.5 + p.boltClearance;
  const hexMap = { 3: 5.5, 4: 7.0, 5: 8.0, 6: 10.0 };
  const boltHexAF = (hexMap[Math.round(p.boltSize)] || 7.0) + 0.35;
  // Optional 3D-printed stepped Bearing->M4 idler bushings (replaces expensive M8/M7 bolts whenever bearingID >= boltSize + 2.5!)
  const useIdlerBushing = Boolean(p.useM4IdlerBushings) && (p.bearingID >= p.boltSize + 2.5);
  const idlerBoltDia = useIdlerBushing ? p.boltSize : p.bearingID;
  const idlerAxleClearanceR = idlerBoltDia * 0.5 + p.boltClearance;
  const idlerHexAF = idlerBoltDia >= 7.5 ? 13.4
    : (idlerBoltDia >= 6.5 ? 11.5
      : (idlerBoltDia >= 5.5 ? 10.4
        : (idlerBoltDia >= 4.5 ? 8.4 : 7.35)));
  const idlerHexCircumR = idlerHexAF / Math.sqrt(3);
  const idlerPulleyBoreR = Math.max(shaftClearanceR + 0.8, p.bearingID * 0.5 + 1.4, p.bearingOD * 0.5 - 2.6);

  // 4a-ii. Primary C-Belt Long-Travel Pull-Type Leadscrew Tensioner (at P5)
  //        Moves P5 vertically UPWARD from blade-kissing minimum (0 mm) to +36 mm outward
  //        using a captive M5×65 hex-head stud inside the sliding block + top knurled M5 nut-knob!
  //        Block also houses a recessed outer hex pocket matching wCore1 so ALL 5 idler bolts share one short length!
  const primaryTensStroke = 36.0;
  const primaryTensPos = Math.max(0.0, Math.min(primaryTensStroke, p.primaryTensionerPosMm));
  const primaryTensSlotW = Math.max(
    18.0,
    Math.ceil((idlerAxleClearanceR + 4.5) * 2),
    Math.ceil((idlerHexCircumR + 2.5 + p.slidingClearance) * 2)
  );
  const primaryBlockBotH = Math.max(8.5, idlerAxleClearanceR + 4.0, idlerHexAF * 0.5 + 2.4);
  const primaryHeadPocketBot = Math.max(idlerAxleClearanceR + 3.3, idlerHexAF * 0.5 + 2.5);
  const primaryHeadPocketTop = primaryHeadPocketBot + 4.0; // Captures standard M5 hex bolt head (3.5 mm tall, 8.0 mm AF)
  const primaryBlockTopH = primaryHeadPocketTop + 4.0;     // 4.0 mm solid top roof above M5 hex head!
  const primarySlotZMin = p5Base.z - primaryBlockBotH - 0.5;
  const primarySlotZMax = p5Base.z + primaryTensStroke + primaryBlockTopH + 0.5;

  const p5Min = { ...p5Base, z: p5Base.z };
  const p5Max = { ...p5Base, z: p5Base.z + primaryTensStroke };
  const p5 = { ...p5Base, z: p5Base.z + primaryTensPos };

  const beltPulleys = [p1, p2, p3, pDrive, p5, p6];
  const primaryBelt = solvePrimaryCBeltLoop(beltPulleys, bladeR, bladeCenterZ, primaryBeltT, beltGrooveLipDepth);
  const primaryBeltMin = solvePrimaryCBeltLoop([p1, p2, p3, pDrive, p5Min, p6], bladeR, bladeCenterZ, primaryBeltT, beltGrooveLipDepth);
  const primaryBeltMax = solvePrimaryCBeltLoop([p1, p2, p3, pDrive, p5Max, p6], bladeR, bladeCenterZ, primaryBeltT, beltGrooveLipDepth);

  const primaryTensioner = {
    y: p5Base.y,
    zMin: p5Min.z,
    zMax: p5Max.z,
    zActive: p5.z,
    strokeMm: primaryTensStroke,
    posMm: primaryTensPos,
    slotW: primaryTensSlotW,
    slotZMin: primarySlotZMin,
    slotZMax: primarySlotZMax,
    blockBotH: primaryBlockBotH,
    blockTopH: primaryBlockTopH,
    headPocketBot: primaryHeadPocketBot,
    headPocketTop: primaryHeadPocketTop,
    beltMinMm: primaryBeltMin.perimeterMm,
    beltMaxMm: primaryBeltMax.perimeterMm,
    beltActiveMm: primaryBelt.perimeterMm
  };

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

  // 5. Unified C-Frame Drive Spine & Motor Bulkhead X-coordinates (single source of truth for leadscrew planes!)
  //    All 6 belt pulleys + 3 inner V-guides + both M5 tensioners mount from this ONE precision flat-printed spine!
  //    Because the front splash shield now mounts cleanly ABOVE the primary C-belt path, spineInnerX sits right
  //    beside the pulleys with a compact ~2.15 mm inner-race standoff (keeping flanges clear + 0.35 mm P5 slide relief!)
  //    instead of a wide 6.5+ mm gap — shortening all pulley axle bolts, V-guide bolts, and the main drive shaft!
  const pulleySpineClearance = 2.15;
  const spineInnerX = Math.max(6.8, beltPulleyWidth * 0.5 + pulleySpineClearance);
  const spineThick = Math.max(18.0, p.bearingWidth * 2 + 4.0); // 18 mm -> houses dual 608-2RS for P_drive!
  const spineOuterX = spineInnerX + spineThick;                 // ~25.5 mm (was 30 mm)
  const motorFlangeT = 4.5;
  const motorMountFaceX = spineOuterX - motorFlangeT;           // 4.5 mm solid motor mounting flange
  const zFlangeStart = spineThick - motorFlangeT;
  const bPocketD = Math.min(p.bearingWidth + 0.3, spineThick * 0.40);
  // Strictly ascending layer Z-breaks in spine print frame (0 < wCore0 < bPocketD < wCore1 < zFlangeStart < spineThick)
  const wCore0 = Math.min(4.2, Math.max(2.6, bPocketD - 0.8));
  const wCore1 = Math.max(bPocketD + 2.2, Math.min(zFlangeStart - 1.5, spineThick - bPocketD, wCore0 + 6.5));
  const leadCenterW = 0.5 * (wCore0 + wCore1);
  const leadCenterX = spineInnerX + leadCenterW;

  // 6. Secondary Dry GT2 Timing Belt Drive + Dedicated Push-Down Backside Idler Tensioner (P_gt2)
  const beltPitch = 2.0;
  const motorPulleyPitchR = (p.motorPulleyTeeth * beltPitch) / (Math.PI * 2);
  const motorPulleyFlangeR = motorPulleyPitchR + 2.0;
  const drivenPulleyPitchR = (p.drivenPulleyTeeth * beltPitch) / (Math.PI * 2);
  const drivenPulleyFlangeR = drivenPulleyPitchR - 0.254 + 2.2;
  const gearRatio = p.drivenPulleyTeeth / p.motorPulleyTeeth;

  const beltPlaneX = spineOuterX + 9.0;                         // +39 mm (dry right-hand GT2 belt bay)
  const beltCoverOuterX = beltPlaneX + p.beltWidth * 0.5 + 10.5;

  // Dedicated GT2 Backside Idler Tensioner (uses 1× on-hand 624ZZ 4×13×5 mm bearing inside printed flanged roller!)
  const gt2IdlerBearingOD = 13.0;
  const gt2IdlerBearingID = 4.0;
  const gt2IdlerBearingW = 5.0;
  const gt2IdlerBearingPocketR = gt2IdlerBearingOD * 0.5 + p.bearingFitClearance;
  const gt2IdlerR = 8.5;                                        // Ø17.0 mm smooth belt-contact roller (2.0 mm wall over 624ZZ)
  const gt2IdlerFlangeR = 10.5;                                 // Ø21.0 mm retention flanges
  const gt2IdlerW = Math.max(p.beltWidth + 3.6, 8.6);           // Houses 6 mm GT2 belt + flanges + 5 mm 624ZZ
  const gt2SlotW = 14.0;
  const gt2BlockBotH = 7.5;
  const gt2BlockTopH = 7.5;
  const motorSlotTravel = 6.0;                                  // ±6.0 mm coarse motor slide (24 mm coarse GT2 range!)

  // Place GT2 vertical tensioner slot cleanly clear of P_drive bearing pocket (incl. top knob shoulder!) AND 60T driven pulley flange!
  const gt2TensY = Math.ceil(Math.max(
    pDrive.y + bearingPocketR + 20.0,
    pDrive.y + bearingPocketR + gt2SlotW * 0.5 + 4.5,
    pDrive.y + drivenPulleyFlangeR + gt2IdlerFlangeR + 3.0
  ));
  const gt2TensRelY = gt2TensY - pDrive.y;

  // Place 775 DC motor cleanly behind P_drive's outer belt return span, rear wet sump wall, AND GT2 tensioner slot/idler!
  const minMotorClearDist = Math.max(
    drivenPulleyFlangeR + motorPulleyPitchR + 22.0,
    driveBeltPulleyR + primaryBeltT + p.motorOD * 0.5 + 18.0,
    gt2TensRelY + gt2SlotW * 0.5 + 4.5 + motorSlotTravel + p.motorOD * 0.5 + 1.2,
    gt2TensRelY + gt2IdlerFlangeR + 3.0 + motorSlotTravel + motorPulleyFlangeR
  );

  // Choose nominal standard GT2 belt seated ~3.0 mm snugger than straight center distance so the backside idler
  // engages near mid-stroke (boosting 20T pinion wrap to ~195 deg + giving wide +/- belt tolerance!)
  let motorBeltLengthMm = STANDARD_GT2_BELTS_MM[STANDARD_GT2_BELTS_MM.length - 1];
  let motorBeltCenterDist = minMotorClearDist + 1.5;
  for (let i = 0; i < STANDARD_GT2_BELTS_MM.length; i++) {
    const L = STANDARD_GT2_BELTS_MM[i];
    const Cstraight = solveBeltCenterDistance(L, motorPulleyPitchR * 2, drivenPulleyPitchR * 2);
    if (Cstraight - 3.0 >= minMotorClearDist) {
      motorBeltLengthMm = L;
      motorBeltCenterDist = Math.max(minMotorClearDist + 0.8, Cstraight - 3.0);
      break;
    }
  }

  const motorY = pDrive.y + motorBeltCenterDist;
  const motorZ = pDrive.z; // High & dry at the back (~136 mm, well above waterline & worktable!)

  // Exact vertical travel envelope for GT2 backside idler (clears bottom straight belt by >= 3.0 mm!)
  const gt2SinA = Math.max(-0.95, Math.min(0.95, (drivenPulleyPitchR - motorPulleyPitchR) / motorBeltCenterDist));
  const gt2CosA = Math.sqrt(Math.max(1e-6, 1 - gt2SinA * gt2SinA));
  const gt2TopLineZ = motorZ + (drivenPulleyPitchR - gt2TensRelY * gt2SinA) / gt2CosA;
  const gt2BotLineZ = motorZ + (gt2TensRelY * gt2SinA - drivenPulleyPitchR) / gt2CosA;
  const gt2ZMax = Math.ceil(gt2TopLineZ + 0.7 + gt2IdlerR + 1.5);
  const gt2ZMin = Math.max(
    tableBottomZ + gt2BlockBotH + 6.5,
    Math.ceil(gt2BotLineZ + 0.7 + 3.0 + gt2IdlerFlangeR)
  );
  const gt2MaxTravel = Math.max(8.0, gt2ZMax - gt2ZMin);
  const gt2TravelPos = Math.max(0.0, Math.min(gt2MaxTravel, p.gt2TensionerPosMm));
  const gt2IdlerZ = gt2ZMax - gt2TravelPos;
  const gt2SlotZMin = gt2ZMin - gt2BlockBotH - 0.5;
  const gt2SlotZMax = gt2ZMax + gt2BlockTopH + 0.5;
  const gt2NutZBot = gt2SlotZMax + 2.8;
  const gt2NutZTop = gt2NutZBot + 4.6; // Captive M5 hex nut pocket in spine top bridge above GT2 slot!

  // Solve active, knob-only min/max, and combined (motor-slot + knob) min/max GT2 belt lengths!
  const secondaryBelt = solveSecondaryGT2BeltLoop(
    pDrive.y, motorY, motorZ, drivenPulleyPitchR, motorPulleyPitchR, gt2TensY, gt2IdlerZ, gt2IdlerR, 1.4
  );
  const gt2KnobMinSol = solveSecondaryGT2BeltLoop(
    pDrive.y, motorY, motorZ, drivenPulleyPitchR, motorPulleyPitchR, gt2TensY, gt2ZMax, gt2IdlerR, 1.4
  );
  const gt2KnobMaxSol = solveSecondaryGT2BeltLoop(
    pDrive.y, motorY, motorZ, drivenPulleyPitchR, motorPulleyPitchR, gt2TensY, gt2ZMin, gt2IdlerR, 1.4
  );
  const gt2TotalMinSol = solveSecondaryGT2BeltLoop(
    pDrive.y, motorY - motorSlotTravel, motorZ, drivenPulleyPitchR, motorPulleyPitchR, gt2TensY, gt2ZMax, gt2IdlerR, 1.4
  );
  const gt2TotalMaxSol = solveSecondaryGT2BeltLoop(
    pDrive.y, motorY + motorSlotTravel, motorZ, drivenPulleyPitchR, motorPulleyPitchR, gt2TensY, gt2ZMin, gt2IdlerR, 1.4
  );

  const gt2Tensioner = {
    y: gt2TensY,
    zMin: gt2ZMin,
    zMax: gt2ZMax,
    zActive: gt2IdlerZ,
    maxTravelMm: gt2MaxTravel,
    posMm: gt2TravelPos,
    slotW: gt2SlotW,
    slotZMin: gt2SlotZMin,
    slotZMax: gt2SlotZMax,
    blockBotH: gt2BlockBotH,
    blockTopH: gt2BlockTopH,
    nutZBot: gt2NutZBot,
    nutZTop: gt2NutZTop,
    bearingOD: gt2IdlerBearingOD,
    bearingID: gt2IdlerBearingID,
    bearingW: gt2IdlerBearingW,
    bearingPocketR: gt2IdlerBearingPocketR,
    idlerR: gt2IdlerR,
    idlerFlangeR: gt2IdlerFlangeR,
    idlerW: gt2IdlerW,
    motorSlotTravel,
    knobMinMm: gt2KnobMinSol.lengthMm,
    knobMaxMm: gt2KnobMaxSol.lengthMm,
    totalMinMm: gt2TotalMinSol.lengthMm,
    totalMaxMm: gt2TotalMaxSol.lengthMm,
    beltActiveMm: secondaryBelt.lengthMm,
    motorWrapDeg: secondaryBelt.motorWrapDeg,
    engaged: secondaryBelt.engaged
  };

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

  const motorRecessMaxY = motorY + motorSlotTravel + (p.motorOD * 0.5 + 1.2);
  const rearChassisOuterY = Math.ceil(Math.max(motorY + p.motorOD * 0.5 + 18.0, motorRecessMaxY + 11.5));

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

  // 10. C-Frame Spine Upper Arch, Motor Pod Roof & Bolt Anchors on Dry Rear Deck (Z = tableBottomZ)
  const cframeTopZ = Math.ceil(primarySlotZMax + 8.0);
  const zMotorTop = Math.ceil(Math.max(
    gt2NutZTop + 4.2,
    gt2ZMax + gt2IdlerFlangeR + 5.8,
    motorZ + p.motorOD * 0.5 + 14.0
  ));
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

  // Splash guard mounting bolts on upper-front C-frame arch — placed STRICTLY ABOVE the P6->P5 max-tension
  // primary C-belt span (even at full 36 mm tensioner lift!) so the splash guard never enters the belt/pulley plane!
  const alphaP6P5Max = outerTangentNormal(p6, p5Max);
  const rBeltOuterMax = idlerBeltPulleyR + primaryBeltT + beltGrooveLipDepth;
  const zBeltTopMaxAtY = (y) =>
    p6.z + (rBeltOuterMax - (y - p6.y) * Math.cos(alphaP6P5Max)) / Math.max(0.25, Math.sin(alphaP6P5Max));
  const rVisorInner = rOrbitIdler + idlerBeltFlangeR + primaryBeltT + 3.5;
  const visorStartZ = bladeCenterZ + Math.sin((128 * Math.PI) / 180) * rVisorInner;
  const sgY0 = p6.y + 8.0;
  const sgY1 = p6.y + 24.0;
  const sgZ0 = Math.max(zBeltTopMaxAtY(sgY0) + 12.5, visorStartZ + 8.5);
  const sgZ1 = Math.max(zBeltTopMaxAtY(sgY1) + 12.5, sgZ0 + 8.5);
  const splashGuardBolts = [
    { y: sgY0, z: sgZ0 },
    { y: sgY1, z: sgZ1 }
  ];

  // Belt cover mounting bolts on dry upper-rear right face (strictly clear of motor recess & outer edge!)
  const coverRearBoltY = Math.min(cframeRearY - 4.8, motorRecessMaxY + 4.8);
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
    p1, p2, p3, pDrive, p5, p5Base, p6, beltPulleys, primaryBelt, primaryTensioner,
    pinchBearingOD, pinchBearingR, pinchBearingID, pinchBearingW, pinchAxisX, m4HoleR, m4HexAF,
    pinchLow, pinchHigh, throatInsert,
    vGuideBearingOD, vGuideBearingID, vGuideBearingW, vGuideBearingPocketR, vGuideRadialGap,
    vGuideOD, vGuideOutR, vGuideWidth, vGuideBore, vGuideGrooveDepth, vGuideRootR, vGuideContactR, vOrbitR,
    g1, g2, g3, vGuideStations,
    spineInnerX, spineThick, spineOuterX, motorFlangeT, motorMountFaceX, zFlangeStart, bPocketD,
    wCore0, wCore1, leadCenterW, leadCenterX,
    motorPulleyPitchR, motorPulleyFlangeR, drivenPulleyPitchR, drivenPulleyFlangeR, gearRatio,
    beltPlaneX, beltCoverOuterX, motorBeltLengthMm, motorBeltCenterDist, motorY, motorZ,
    secondaryBelt, gt2Tensioner,
    wallT, sumpInnerMinX, sumpInnerMaxX, sumpLeftOuterX, sumpRightOuterX,
    sumpInnerMinY, sumpOuterMinY, sumpInnerMaxY, sumpRearWallOuterY, rearChassisOuterY,
    cframeTopZ, zMotorTop, cframeRearY, rearDeckMinY,
    bearingPocketR, shaftClearanceR, shaftSnugR, boltHoleR, boltHexAF,
    useIdlerBushing, idlerBoltDia, idlerAxleClearanceR, idlerHexAF, idlerPulleyBoreR,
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
      primaryBeltMinMm: primaryTensioner.beltMinMm,
      primaryBeltMaxMm: primaryTensioner.beltMaxMm,
      primaryBeltWrapDeg: primaryBelt.wrapDeg,
      gt2BeltActiveMm: secondaryBelt.lengthMm,
      gt2BeltKnobMinMm: gt2Tensioner.knobMinMm,
      gt2BeltKnobMaxMm: gt2Tensioner.knobMaxMm,
      gt2BeltTotalMinMm: gt2Tensioner.totalMinMm,
      gt2BeltTotalMaxMm: gt2Tensioner.totalMaxMm,
      gt2MotorWrapDeg: secondaryBelt.motorWrapDeg,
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
  const idlerDia = kin.idlerBoltDia;
  const idlerNylocH = idlerDia >= 7.5 ? 8.0 : (idlerDia >= 6.5 ? 7.0 : (idlerDia >= 5.5 ? 6.0 : (idlerDia >= 3.5 ? 5.0 : 4.0)));
  const bearingLeftX = kin.beltPulleyWidth * 0.5 - params.bearingWidth - 0.1;
  const capThick = Math.max(2.2, bearingLeftX - (-kin.beltPulleyWidth * 0.5 + 1.0));
  const idlerXNutSeat = kin.useIdlerBushing ? (bearingLeftX - capThick) : (-kin.beltPulleyWidth * 0.5);
  const idlerBoltExactMm = (kin.spineInnerX + kin.wCore1) - (idlerXNutSeat - idlerNylocH - 1.2);
  const idlerBoltLenMm = Math.ceil(idlerBoltExactMm / 5) * 5;
  const vGuideBoltExactMm = (kin.spineInnerX + kin.wCore1 + 5.0 + 1.2) - (kin.vGuideWidth * 0.5 - kin.vGuideBearingW - 0.1);
  const vGuideBoltLenMm = Math.ceil(vGuideBoltExactMm / 5) * 5;
  const splashBoltExactMm = (kin.spineInnerX + kin.wCore1 + 3.2 + 1.2) - (kin.spineInnerX - 3.2);
  const splashBoltLenMm = Math.ceil(splashBoltExactMm / 5) * 5;
  const stabLockBoltExactMm = (kin.spineOuterX + 14.5 + 11.5 - 3.6) - (kin.spineInnerX + kin.wCore0 - 3.2 - 0.8);
  const stabLockBoltLenMm = Math.ceil(stabLockBoltExactMm / 5) * 5;
  const gt2TensAxleLenMm = Math.round((kin.beltPlaneX + kin.gt2Tensioner.idlerW * 0.5 + 5.0) - (kin.spineInnerX - 3.0));
  const gt2LeadBoltLenMm = Math.max(40, Math.ceil((kin.zMotorTop - (kin.gt2Tensioner.zMin + kin.gt2Tensioner.blockTopH) + 9.0) / 5) * 5);
  const pinchQty = params.includeUpperStabilizer ? 4 : 2;
  const total624Qty = pinchQty + 3 + 1; // +1 for Secondary GT2 Backside Idler Tensioner!
  const m = kin.metrics;

  const hardwareBom = [
    { qty: 1, item: `Diamond Ring Blade — Ø${params.bladeOD.toFixed(0)} × ${params.bladeThickness.toFixed(1)} mm (100% open center!)` },
    { qty: 1, item: `Primary C-Loop Ring Drive Belt — fits ${Math.round(m.primaryBeltMinMm)}–${Math.round(m.primaryBeltMaxMm)} mm closed loop (${params.primaryBeltWidth} mm wide, nominal ~${Math.round(0.5 * (m.primaryBeltMinMm + m.primaryBeltMaxMm))} mm; ${kin.primaryTensioner.strokeMm.toFixed(0)} mm top screw tensioner absorbs ±${Math.round(0.5 * (m.primaryBeltMaxMm - m.primaryBeltMinMm))} mm sizing error!)` },
    { qty: 1, item: `${params.motorName} Motor (Ø${params.motorOD} × ${params.motorLength} mm, mounted high & dry +${m.motorAboveWaterMm.toFixed(0)} mm above waterline!)` },
    { qty: 1, item: `12V–24V DC PWM Speed Controller & Power Supply (5A–10A)` },
    { qty: 1, item: `GT2 ${params.motorPulleyTeeth}T Aluminum Motor Pulley (Ø${params.motorShaftOD} mm bore, ${params.beltWidth} mm belt — B07JKT5BZQ compatible)` },
    { qty: 1, item: `GT2-${kin.motorBeltLengthMm}mm Closed-Loop Secondary Timing Belt (${params.beltWidth} mm wide; fits ${Math.round(m.gt2BeltTotalMinMm)}–${Math.round(m.gt2BeltTotalMaxMm)} mm via GT2 top knob + ±${kin.gt2Tensioner.motorSlotTravel} mm motor slots!)` },
    { qty: 7, item: `${params.bearingName} Bearings (2× in high-and-dry P_drive housing + 5× in belt idlers P1, P2, P3, P5, P6)` },
    { qty: total624Qty, item: `624ZZ Bearings (4 × 13 × 5 mm, On-Hand Kit — ${pinchQty}× front pinch guides + 3× inside printed plastic V-guides G1–G3 + 1× inside Secondary GT2 Tensioner Idler)` },
    { qty: 1, item: `Ø${params.bearingID} × ${shaftLenMm} mm Stainless Steel Main Drive Shaft (high & dry at rear${params.bearingID >= 7.8 && params.bearingID <= 8.2 ? '; or cut 5/16" rod/bolt' : ''})` },
    {
      qty: 5,
      item: kin.useIdlerBushing
        ? `M${Math.round(idlerDia)} × ${idlerBoltLenMm} mm Stainless Hex Bolts + M${Math.round(idlerDia)} Nyloc Nuts (All 5× Belt Idlers P1–P3, P5, P6 via Printed Ø${params.bearingID}→M${Math.round(idlerDia)} Stepped Bushings & Cap Washers — zero M${Math.round(params.bearingID)} bolts!)`
        : `M${Math.round(idlerDia)} × ${idlerBoltLenMm} mm Stainless Hex Bolts + Nyloc Nuts + Washers (All 5× Belt Idlers P1, P2, P3, P5, P6 — unified compact length!)`
    },
    { qty: 3, item: `M4 × ${vGuideBoltLenMm} mm Stainless Socket Head Bolts + Washers + Nyloc Nuts (3× Printed Plastic V-Guide Rollers G1–G3)` },
    { qty: pinchQty + (params.includeSplashHood ? 2 : 0), item: `M4 × ${splashBoltLenMm} mm Stainless Hex Bolts + ${pinchQty}× M4 Nyloc Nuts${params.includeSplashHood ? ' + 2× M4 Hex Nuts' : ''} (${pinchQty}× Pinch-Bearing Axles${params.includeSplashHood ? ' + 2× Front Splash Guard Captive-Nut Mounts' : ''})` },
    { qty: 1, item: `M4 × ${Math.max(35, Math.ceil(gt2TensAxleLenMm / 5) * 5)} mm Stainless Hex Bolt + M4 Nyloc Nut (Secondary GT2 Tensioner Idler 624ZZ Axle)` },
    { qty: 1, item: `M5 × 65 mm Hex Bolt + M5 Hex Nut + M5 Washer (Primary C-Belt Long-Travel Pull Tensioner at P5 — head trapped in 04_upper_tensioner_block, nut pressed into 05_tensioner_knob)` },
    { qty: 1, item: `M5 × ${gt2LeadBoltLenMm} mm Hex Bolt + M5 Hex Nut (Secondary GT2 Belt Push-Down Tensioner — bolt head in 12b_gt2_tensioner_knob, captive nut in rear spine top bridge)` },
    ...(params.includeUpperStabilizer ? [{ qty: 1, item: `M4 × ${stabLockBoltLenMm} mm Hex Bolt + M4 Washer + M4 Hex Nut (Adjustable Upper Stabilizer Clamp Thumbscrew — nut sits flush in spine slot)` }] : []),
    { qty: 2, item: `M${params.motorMountBolt} × 10 mm Socket Head Cap Screws (775 Motor Bulkhead Mount)` },
    { qty: 6, item: `M${params.boltSize} × 16–25 mm Stainless Bolts + M${params.boltSize} Nuts (4× C-Frame Rear Deck Mount M${params.boltSize}×16 + 2× Rear Belt Cover M${params.boltSize}×25)` },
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
    `  Primary C-Drive Belt:     Fits ${Math.round(m.primaryBeltMinMm)}–${Math.round(m.primaryBeltMaxMm)} mm loop (now ${Math.round(m.primaryBeltLengthMm)} mm, ${m.primaryBeltWrapDeg.toFixed(0)} deg wrap) via ${kin.primaryTensioner.strokeMm.toFixed(0)} mm top M5 pull-screw at P5`,
    `  Secondary Motor GT2:      ${params.motorPulleyTeeth}T -> ${params.drivenPulleyTeeth}T (${kin.gearRatio.toFixed(2)}:1), GT2-${kin.motorBeltLengthMm}mm nominal — fits ${Math.round(m.gt2BeltTotalMinMm)}–${Math.round(m.gt2BeltTotalMaxMm)} mm (${Math.round(m.gt2BeltKnobMinMm)}–${Math.round(m.gt2BeltKnobMaxMm)} mm tool-free knob + ±${kin.gt2Tensioner.motorSlotTravel} mm motor slots; ${m.gt2MotorWrapDeg.toFixed(0)}° pinion wrap)`,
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
    '  * Layer Height:           0.20 mm (0.16 mm for pulleys, plastic V-tires & tensioner blocks)',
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
    '  1. Press 2× bearings into the upper-rear P_drive housing of 03_cframe_drive_spine.stl, 1× bearing into each of the 5 belt idler pulleys (09a..09e), 1× 624ZZ bearing into each of the 3 printed plastic V-groove inner rollers (17a..17c), and 1× 624ZZ bearing into 12c_gt2_tensioner_idler.stl.',
    '  2. Assemble BOTH adjustable tensioners into 03_cframe_drive_spine.stl:',
    '       a) Primary C-Belt Tensioner (P5): Drop an M5×65 hex bolt head into the side T-pocket of 04_upper_tensioner_block.stl (stud pointing UP), slide the block into the upper arch slot from the +X side guiding the stud through the top bridge, add an M5 washer, press an M5 hex nut into 05_tensioner_knob.stl, and spin the knob onto the stud (turn CW to pull P5 UP and tighten!).',
    `       b) Secondary GT2 Belt Tensioner: Drop an M5 hex nut into the nut pocket above the rear GT2 slot from the -X side, press an M5×${gt2LeadBoltLenMm} hex bolt head into 12b_gt2_tensioner_knob.stl and thread it down from the top, slide 12a_gt2_tensioner_block.stl in from the -X side, and mount 12d_gt2_idler_spacer.stl + 12c_gt2_tensioner_idler.stl (with 624ZZ) on the +X belt side with an M4 hex bolt + Nyloc nut (turn top knob CW to press idler DOWN into the GT2 belt!).`,
    '  3. Mount the 775 DC motor + 20T aluminum GT2 pulley onto the high-and-dry rear flange of 03_cframe_drive_spine.stl using the ±6 mm M4 coarse adjustment slots.',
    '  4. Install the main drive shaft through the dual bearings, mounting 07_primary_belt_drive_pulley.stl (its integral inner-race boss centers it on X=0 directly against the inner bearing!) on the blade side and 08_driven_gt2_pulley.stl on the dry right side. Slip the GT2 secondary belt over 20T -> 60T -> under 12c idler, slide the motor coarsely if needed, then turn 12b_gt2_tensioner_knob.stl clockwise until the GT2 belt is crisp and taut.',
    kin.useIdlerBushing
      ? `  5. Install the 5 belt idler pulleys (P1..P3, P5 on 04_upper_tensioner_block.stl, P6) using the printed stepped Ø${params.bearingID}→M${Math.round(idlerDia)} bushings (10a_idler_bushing_p*) on the spine side + inner-race cap washers (10b_idler_cap_washer_p*) under M${Math.round(idlerDia)}×${idlerBoltLenMm} bolts & Nyloc nuts, PLUS the 3× printed plastic V-groove inner guide rollers (17a..17c with 624ZZ bearings & spacers 18a..18c) loosely in their radial M4 slots at G1, G2, G3.`
      : '  5. Install the 5 belt idler pulleys (P1..P3, P5 on 04_upper_tensioner_block.stl, P6) with their compact inner-race standoffs (10_idler_spacer_p*), PLUS the 3× printed plastic V-groove inner guide rollers (17a..17c with 624ZZ bearings & spacers 18a..18c) loosely in their radial M4 slots at G1, G2, G3.',
    '  6. Drop the lower jaw of 03_cframe_drive_spine.stl cleanly down into 01_water_sump_base.stl (zero holes in the water basin!) and bolt the spine foot & 11_motor_rear_cradle.stl onto the dry rear deck.',
    '  7. Back off 05_tensioner_knob.stl so P5 drops down, slip the primary C-drive belt over P1->P2->P3->P_drive->P5->P6 from the open left (-X) side, nest the diamond ring blade into the belt groove, turn 05_tensioner_knob.stl clockwise until the belt is snug and tracked, then slide all 3× plastic V-groove rollers radially outward leaving a ~0.35 mm guard-rail gap off the blade inner rim and tighten their M4 bolts.',
    '  8. Mount 2× 624ZZ pinch bearings onto 14_under_table_pinch_bridge.stl, drop the bridge flush into the sump top-rim saddle notches, and slide the right slotted bearing to ~0.1 mm clearance from the blade face before tightening.',
    '  9. Attach 06_front_splash_guard.stl above the belt path using two M4×20 bolts into the spine\'s captive +X hex-nut pockets, attach 12_upper_belt_cover.stl (both amber tensioner knobs remain 100% accessible from outside!), and install the adjustable upper stabilizer (15a_upper_stabilizer_clamp.stl + 15b_upper_stabilizer_foot.stl with 2× 624ZZ pinch bearings + 15c_stabilizer_lock_knob.stl with flush captive M4 nut in the spine\'s -X slot).',
    ' 10. Snap 16_worktable_throat_insert.stl up into the underside pocket of 02_removable_worktable.stl, slide the worktable onto the sump rails, insert 13_sump_drain_plug.stl, fill with water, spin by hand to verify smooth zero-drag tracking, and test at low RPM!',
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
    ...buildBladeGuides(params, kin),
    ...buildFasteners(params, kin)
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
