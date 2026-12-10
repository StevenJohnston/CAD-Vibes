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
import { computeSnapLipMetrics } from '../../cad/primitives.js';
import { RING_SAW_FILAMENTS, FILAMENT_PLATE_ORDER } from './materials.js';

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
 * Computes exact crossed (internal) tangent normal for belt passing from an INSIDE pulley (CW wrap)
 * to an OUTSIDE backside pinch roller (CCW wrap), or vice versa!
 * `sign = +1` for CW -> CCW (outward normal points toward the CCW roller);
 * `sign = -1` for CCW -> CW (outward normal points away from the CW pulley).
 */
function crossedTangentNormal(A, B, rSum, sign) {
  const dx = B.y - A.y;
  const dz = B.z - A.z;
  const d = Math.hypot(dx, dz) || 1;
  const phi = Math.atan2(dz, dx);
  const cosVal = Math.max(-0.985, Math.min(0.985, (sign * rSum) / d));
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
 * Computes shortest CCW sweep angle from aStart to aEnd (returns positive value in [0, 2*PI)).
 */
function ccwSweep(aStart, aEnd) {
  let diff = (aEnd - aStart) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  if (diff > Math.PI * 1.98) diff -= Math.PI * 2;
  return diff;
}

/**
 * Adds crisp trapezoidal timing-belt teeth along the closed inner contour of the primary C-belt.
 * Input `rawLoop` is oriented to CCW so its left normal (-ty, tx) points strictly INTO the pulley side.
 */
function buildToothedInnerBeltLoop(rawLoop, pitch = 2.0, toothDepth = 0.62) {
  if (!rawLoop || rawLoop.length < 6) return rawLoop;
  // Ensure CCW orientation (positive signed area) so left-hand normal points inward toward pulleys
  let area2 = 0;
  for (let i = 0; i < rawLoop.length; i++) {
    const a = rawLoop[i];
    const b = rawLoop[(i + 1) % rawLoop.length];
    area2 += a.x * b.y - b.x * a.y;
  }
  const pts = area2 < 0 ? rawLoop.slice().reverse() : rawLoop;
  const n = pts.length;
  const cumS = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    cumS[i + 1] = cumS[i] + Math.hypot(b.x - a.x, b.y - a.y);
  }
  const totalLen = cumS[n];
  if (totalLen < pitch * 6) return pts;

  const numTeeth = Math.max(12, Math.round(totalLen / pitch));
  const actualPitch = totalLen / numTeeth;

  const sampleAt = (sRaw) => {
    let s = sRaw % totalLen;
    if (s < 0) s += totalLen;
    // Binary search segment containing s
    let lo = 0, hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (cumS[mid] <= s) lo = mid;
      else hi = mid - 1;
    }
    const segStart = cumS[lo];
    const segLen = Math.max(1e-7, cumS[lo + 1] - segStart);
    const t = (s - segStart) / segLen;
    const a = pts[lo];
    const b = pts[(lo + 1) % n];
    const tx = (b.x - a.x) / segLen;
    const ty = (b.y - a.y) / segLen;
    return {
      x: a.x + t * (b.x - a.x),
      y: a.y + t * (b.y - a.y),
      nx: -ty,
      ny: tx
    };
  };

  // Emit 4 points per tooth: valley -> rising flank -> tooth crest -> falling flank
  const out = [];
  for (let i = 0; i < numTeeth; i++) {
    const s0 = i * actualPitch;
    const p0 = sampleAt(s0 + actualPitch * 0.14);
    const p1 = sampleAt(s0 + actualPitch * 0.30);
    const p2 = sampleAt(s0 + actualPitch * 0.64);
    const p3 = sampleAt(s0 + actualPitch * 0.80);
    out.push({ x: p0.x, y: p0.y });
    out.push({ x: p1.x + p1.nx * toothDepth, y: p1.y + p1.ny * toothDepth });
    out.push({ x: p2.x + p2.nx * toothDepth, y: p2.y + p2.ny * toothDepth });
    out.push({ x: p3.x, y: p3.y });
  }
  return out;
}

/**
 * Generates exact closed C-shaped Toothed Primary Drive Belt 2D contours (in Y-Z blade plane)
 * with a Long Tight-Side Run + Slack-Side Single Wrap Roller:
 *   - Inner C-arc hugs the diamond ring blade CCW (front cuts DOWNWARD!) from P1 -> P4 (smooth backer) -> P6
 *   - Outer return runs CW:
 *       P6 -> P5 (upper tensioner, low wrap!)
 *       -> LONG STRAIGHT high-tension tight-side run directly into toothed P_drive (ZERO backside pinch on tight side!)
 *       -> ~165-175 deg CW wrap around P_drive
 *       -> over single slack-side backside roller W_bot (CCW, AFTER P_drive where belt is fed at lower tension!)
 *       -> P3 -> P2 -> P1!
 */
function solvePrimaryCBeltLoop(bladeIdlers, pDrive, wBot, bladeR, bladeCenterZ, beltThick, grooveLipDepth = 0.65, beltPitch = 2.0) {
  // bladeIdlers: [P1, P2, P3, P4, P5, P6] ordered CCW around the blade arc!
  const [p1, p2, p3, , p5, p6] = bladeIdlers;
  const rBladeOut = bladeR;
  const rBeltIn = bladeR + beltThick;

  const sampleArc = (arr, cy, cz, rad, a0, a1, steps) => {
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (i / steps) * (a1 - a0);
      arr.push({ x: cy + Math.cos(a) * rad, y: cz + Math.sin(a) * rad });
    }
  };

  // Precompute all outer return tangent normals (each points from inner-toothed side toward outer-grooved side!)
  const nP6P5 = outerTangentNormal(p6, p5);
  const nP5Drv = outerTangentNormal(p5, pDrive);
  const nDrvWb = crossedTangentNormal(pDrive, wBot, pDrive.r + wBot.r + beltThick, +1);
  const nWbP3 = crossedTangentNormal(wBot, p3, wBot.r + p3.r + beltThick, -1);
  const nP3P2 = outerTangentNormal(p3, p2);
  const nP2P1 = outerTangentNormal(p2, p1);

  const driveSweepRad = Math.abs(cwSweep(nP5Drv, nDrvWb));
  const driveWrapDeg = (driveSweepRad * 180) / Math.PI;
  const p5WrapDeg = (Math.abs(cwSweep(nP6P5, nP5Drv)) * 180) / Math.PI;

  const buildFace = (isOuter, lipExtra = 0) => {
    const pts = [];
    // On INSIDE pulleys (CW): inner face sits at r, outer face sits at r + beltThick + lipExtra.
    // On OUTSIDE backside wrap roller W_bot (CCW): outer face sits at r - lipExtra (cheeks kiss roller), inner face sits at r + beltThick!
    const rInsideOff = isOuter ? (beltThick + lipExtra) : 0;
    const rOutsideOff = isOuter ? (-lipExtra) : beltThick;

    // 1. Inner C-arc hugging the diamond ring blade CCW from P1.theta -> P6.theta (backed at rear by smooth P4!)
    const rArc = isOuter ? (rBladeOut - lipExtra) : rBeltIn;
    const thetaStart = p1.theta;
    const thetaEnd = p6.theta;
    const arcSteps = 72;
    for (let i = 0; i <= arcSteps; i++) {
      const a = thetaStart + (i / arcSteps) * (thetaEnd - thetaStart);
      pts.push({ x: Math.cos(a) * rArc, y: bladeCenterZ + Math.sin(a) * rArc });
    }

    // 2. Wrap CW around P6 (upper-front nose)
    const aP6In = p6.theta + Math.PI;
    sampleArc(pts, p6.y, p6.z, p6.r + rInsideOff, aP6In, aP6In + cwSweep(aP6In, nP6P5), 16);

    // 3. Gentle CW wrap around P5 (upper tensioner) -> LONG straight tight-side run directly into P_drive!
    sampleArc(pts, p5.y, p5.z, p5.r + rInsideOff, nP6P5, nP6P5 + cwSweep(nP6P5, nP5Drv), 12);

    // 4. High-torque CW wrap around Rear Toothed Main Drive Gear (P_drive, ~165-175 deg!)
    sampleArc(pts, pDrive.y, pDrive.z, pDrive.r + rInsideOff, nP5Drv, nP5Drv + cwSweep(nP5Drv, nDrvWb), 28);

    // 5. Pass OVER single slack-side backside roller W_bot (CCW wrap, AFTER P_drive where belt is fed at lower tension!)
    const aWbIn = nDrvWb + Math.PI;
    const aWbOut = nWbP3 + Math.PI;
    sampleArc(pts, wBot.y, wBot.z, Math.max(1.0, wBot.r + rOutsideOff), aWbIn, aWbIn + ccwSweep(aWbIn, aWbOut), 12);

    // 6. Wrap CW around P3 -> P2 -> P1 back to blade entry
    sampleArc(pts, p3.y, p3.z, p3.r + rInsideOff, nWbP3, nWbP3 + cwSweep(nWbP3, nP3P2), 12);
    sampleArc(pts, p2.y, p2.z, p2.r + rInsideOff, nP3P2, nP3P2 + cwSweep(nP3P2, nP2P1), 10);

    const aP1Out = p1.theta + Math.PI;
    sampleArc(pts, p1.y, p1.z, p1.r + rInsideOff, nP2P1, nP2P1 + cwSweep(nP2P1, aP1Out), 16);

    return pts;
  };

  const outerGroovedLoop = buildFace(true, grooveLipDepth);
  const outerLoop = buildFace(true, 0);
  const innerLoop = buildFace(false, 0);
  const toothedInnerLoop = buildToothedInnerBeltLoop(innerLoop, beltPitch, 0.62);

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
    toothedInnerLoop,
    grooveLipDepth,
    perimeterMm,
    wrapDeg: ((p6.theta - p1.theta) * 180) / Math.PI,
    driveWrapDeg,
    p5WrapDeg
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
  const primaryBeltPitch = 2.0; // Standard 2.0 mm GT2 tooth pitch on primary C-drive belt, P_drive & toothed idlers!
  const primaryBeltToothDepth = 0.62;
  const beltGrooveLipDepth = Math.min(0.65, bladeRadialHeight * 0.34);
  const rBeltIn = bladeR + primaryBeltT; // Pulley pitch tangent radius from blade center

  // Pulley radii (all centered on X = 0 blade plane!)
  // P_drive and the 5 teeth-side turnaround/outer-return idlers (P1, P2, P3, P5, P6) snap to exact
  // integer GT2 tooth counts matching primaryBeltPitch; P4 (rear reverse-bend blade backer) stays smooth!
  const driveBeltTeeth = Math.max(36, Math.round((p.driveWheelOD * Math.PI) / primaryBeltPitch));
  const driveBeltPulleyR = (driveBeltTeeth * primaryBeltPitch) / (Math.PI * 2);
  const driveBeltFlangeR = driveBeltPulleyR + primaryBeltT;

  const idlerBeltTeeth = Math.max(32, Math.round((p.idlerWheelOD * Math.PI) / primaryBeltPitch));
  const idlerBeltPulleyR = (idlerBeltTeeth * primaryBeltPitch) / (Math.PI * 2);
  const idlerBeltFlangeR = idlerBeltPulleyR + primaryBeltT;
  const p4FlangeR = idlerBeltPulleyR + primaryBeltToothDepth + primaryBeltT; // Full-depth flanges reach bladeR to capture full belt height cleanly!
  const beltPulleyWidth = Math.max(primaryBeltW + 4.2, p.bearingWidth + 3.4);

  // Orbit radii — guarantee ZERO double-riding on any pulley:
  //   - P1, P6 (turnarounds): rOrbitIdler (single ~175 deg U-turn from blade to outer return)
  //   - P4 (rear blade-backing): rOrbitBacker (rolls on outward-facing belt tooth crests; outer return passes behind via W_top -> P_drive -> W_bot)
  //   - P2, P3, P5Base (outer return): rOrbitReturn (flanges clear inner blade-arc tooth tips by >= 3.2 mm even at tensioner pos=0!)
  const rOrbitIdler = rBeltIn + idlerBeltPulleyR;
  const rOrbitBacker = rBeltIn + primaryBeltToothDepth + idlerBeltPulleyR;
  const rOrbitReturn = rBeltIn + primaryBeltToothDepth + idlerBeltFlangeR + 3.2;
  const rOrbitDrive = rBeltIn + driveBeltPulleyR;

  // 2. Vertical datum: 6.5 mm solid waterproof sump floor (houses flush top-seated drain plug with Z >= 0.4 mm!)
  //    and guarantees bottom outer belt return around P2 clears sump floor by >= 6 mm!
  const baseFloorZ = 6.5;
  const bottomBeltClearance = 6.0;
  const bladeCenterZ = baseFloorZ + bottomBeltClearance + (rOrbitReturn + idlerBeltPulleyR + primaryBeltT + beltGrooveLipDepth);
  const bladeBottomZ = bladeCenterZ - bladeR;
  const bladeTopZ = bladeCenterZ + bladeR;

  // Water bath: immerses bottom `sumpWaterDepth` mm of diamond ring blade (and bottom belt track!)
  const waterLevelZ = Math.min(bladeBottomZ + p.sumpWaterDepth, bladeCenterZ - 34.0);

  // 3. Worktable plane (1.5 mm below blade equator = 1/2 average ~3 mm stained glass thickness
  //    -> blade passes dead-vertical at glass mid-height without shifting the pulley drivetrain!)
  const tableThickness = p.tableThickness;
  const tableTopZ = bladeCenterZ - 1.5;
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

  // Under-table fixed pinch-bearing bridge (straddles blade +/-X right underneath worktable,
  // radially aligned toward the ring center so the 624ZZ outer races roll pure-tangent with zero skew!)
  const pinchLowZ = tableBottomZ - 8.2;
  const dzLow = pinchLowZ - bladeCenterZ;
  const yPinchLowBlade = -Math.sqrt(Math.max(1, bladePitchR * bladePitchR - dzLow * dzLow));
  const pinchLowTiltRad = Math.atan2(bladeCenterZ - pinchLowZ, -yPinchLowBlade); // ~+12.6 deg -> axle points straight to ring center
  const lowCos = Math.cos(pinchLowTiltRad);
  const lowSin = Math.sin(pinchLowTiltRad);
  const lowTan = lowSin / lowCos;
  const pinchStandoffY = 1.4;
  const pinchLowBridgeThickY = 8.4;
  const pinchLowAxisToFront = pinchLowBridgeThickY + pinchStandoffY + pinchBearingW * 0.5;
  const pinchLowOriginY = yPinchLowBlade - pinchLowAxisToFront * lowCos;
  const pinchLowOriginZ = pinchLowZ - pinchLowAxisToFront * lowSin;
  const pinchLowBottomZ = pinchLowOriginZ - 7.3 * lowCos;
  const pinchLowSaddleDepth = 4.5;
  const pinchLowSaddleZ = tableBottomZ - pinchLowSaddleDepth;
  const pinchLowFrontYAtTop = pinchLowOriginY - (tableBottomZ - pinchLowOriginZ) * lowTan;
  const pinchLowBackYAtTop = pinchLowFrontYAtTop + pinchLowBridgeThickY / lowCos;
  const pinchLowFrontYAtSaddle = pinchLowOriginY - (pinchLowSaddleZ - pinchLowOriginZ) * lowTan;
  const pinchLowBackYAtSaddle = pinchLowFrontYAtSaddle + pinchLowBridgeThickY / lowCos;
  const pinchLowBridgeFrontY = pinchLowFrontYAtTop;
  const pinchLowBridgeBackY = pinchLowBackYAtSaddle;
  const pinchLowBearingCenterY = yPinchLowBlade;

  // 4. Six Primary C-Belt Idlers (P1–P6, zero double-riding: 5× Toothed GT2 turnaround/outer-return
  //    + 1× Smooth Rear Blade-Backing Roller P4) + Rear High-Torque Toothed Drive Gear (P_drive)
  //    + Twin 624ZZ Omega-Wrap Backside Pinch Rollers (W_top, W_bot) for ~185-200 deg toothed wrap!
  //    P1: Lower-Front Entry Turnaround Idler — lowered cleanly beneath Under-Table Pinch-Bearing Bridge!
  const maxP1Z = pinchLowBottomZ - idlerBeltFlangeR - 3.2;
  const sinP1 = Math.max(-0.68, Math.min(-0.38, (maxP1Z - bladeCenterZ) / rOrbitIdler));
  const thetaP1 = -Math.PI - Math.asin(sinP1); // ~ -151 deg (clears under-table pinch bridge!)

  const thetaP2 = (-96 * Math.PI) / 180;  // Bottom sump outer-return toothed idler (clear of inner blade arc!)
  const thetaP3 = (-38 * Math.PI) / 180;  // Lower-rear outer-return toothed idler (clear of inner blade arc!)
  const thetaP4 = (16 * Math.PI) / 180;   // Rear smooth blade-backing idler (resists rearward/upward cutting load!)
  const thetaP5 = (72 * Math.PI) / 180;   // Upper-rear outer-return sliding belt tensioner (clear of inner blade arc!)
  const thetaP6 = (134 * Math.PI) / 180;  // Upper-front turnaround toothed idler inside curved front splash guard!

  const makePulleyStation = (id, name, theta, rOrbit, rPitch, rFlange, role, toothed = true) => ({
    id,
    name,
    role,
    toothed,
    teeth: toothed ? idlerBeltTeeth : 0,
    pitch: primaryBeltPitch,
    theta,
    rOrbit,
    r: rPitch,
    rFlange,
    y: Math.cos(theta) * rOrbit,
    z: bladeCenterZ + Math.sin(theta) * rOrbit
  });

  const p1 = makePulleyStation('belt_idler_p1', `Lower-Front Entry Toothed Idler (P1, ${idlerBeltTeeth}T)`, thetaP1, rOrbitIdler, idlerBeltPulleyR, idlerBeltFlangeR, 'idler', true);
  const p2 = makePulleyStation('belt_idler_p2', `Bottom Sump Return Toothed Idler (P2, ${idlerBeltTeeth}T)`, thetaP2, rOrbitReturn, idlerBeltPulleyR, idlerBeltFlangeR, 'idler', true);
  const p3 = makePulleyStation('belt_idler_p3', `Lower-Rear Return Toothed Idler (P3, ${idlerBeltTeeth}T)`, thetaP3, rOrbitReturn, idlerBeltPulleyR, idlerBeltFlangeR, 'idler', true);
  const p4 = makePulleyStation('belt_idler_p4', 'Rear Blade-Support Smooth Idler (P4)', thetaP4, rOrbitBacker, idlerBeltPulleyR, p4FlangeR, 'idler', false);
  const p5Base = makePulleyStation('belt_idler_p5', `Upper Tensioner Toothed Idler (P5, ${idlerBeltTeeth}T)`, thetaP5, rOrbitReturn, idlerBeltPulleyR, idlerBeltFlangeR, 'tensioner', true);
  const p6 = makePulleyStation('belt_idler_p6', `Splash-Guard Return Toothed Idler (P6, ${idlerBeltTeeth}T)`, thetaP6, rOrbitIdler, idlerBeltPulleyR, idlerBeltFlangeR, 'idler', true);

  // High-and-dry Rear Toothed Main Drive Gear (P_drive) + SINGLE Slack-Side Backside Wrap Roller (W_bot)!
  // Tight incoming span runs LONG & STRAIGHT from P5 -> P_drive (zero backside reverse-bend on high-tension side!),
  // while W_bot sits strictly AFTER P_drive on the lower-tension fed side to maintain ~165-170 deg toothed wrap!
  const wrapBearingOD = 13.0; // On-hand 624ZZ (4 × 13 × 5 mm)
  const wrapBearingID = 4.0;
  const wrapBearingW = 5.0;
  const wrapBearingPocketR = wrapBearingOD * 0.5 + p.bearingFitClearance;
  const wrapRollerR = 8.2;        // Ø16.4 mm smooth polymer roller kissing belt's outer cheeks
  const wrapRollerFlangeR = 10.2; // Ø20.4 mm retention flanges

  const driveOffsetY = p4FlangeR + driveBeltFlangeR + 8.5; // Opens clean space behind P4 for long tight span + Bambu H2S bed fit!
  const pDriveY = p4.y + driveOffsetY;
  const pDriveZ = p4.z + 1.5;
  const pDrive = {
    id: 'primary_belt_drive_pulley',
    name: `Rear Toothed Main Drive Gear (${driveBeltTeeth}T GT2)`,
    role: 'drive',
    theta: thetaP4,
    rOrbit: rOrbitDrive,
    r: driveBeltPulleyR,
    rFlange: driveBeltFlangeR,
    teeth: driveBeltTeeth,
    pitch: primaryBeltPitch,
    y: pDriveY,
    z: pDriveZ
  };

  // Place single slack-side backside roller W_bot beneath/forward of P_drive (~ -142 deg)
  // clamped cleanly away from P4's flange (>= 3.8 mm clearance) for maximum toothed engagement on P_drive!
  const dMinWrapDrive = Math.max(
    driveBeltPulleyR + wrapRollerR + primaryBeltT + 4.4,
    driveBeltFlangeR + wrapRollerFlangeR + 2.4
  );
  let wrapAngDeg = -142;
  let wBotY = pDriveY + Math.cos((wrapAngDeg * Math.PI) / 180) * dMinWrapDrive;
  let wBotZ = pDriveZ + Math.sin((wrapAngDeg * Math.PI) / 180) * dMinWrapDrive;
  const minClrP4WBot = p4FlangeR + wrapRollerFlangeR + 3.8;
  while (wrapAngDeg < -118 && Math.hypot(wBotY - p4.y, wBotZ - p4.z) < minClrP4WBot) {
    wrapAngDeg += 1;
    wBotY = pDriveY + Math.cos((wrapAngDeg * Math.PI) / 180) * dMinWrapDrive;
    wBotZ = pDriveZ + Math.sin((wrapAngDeg * Math.PI) / 180) * dMinWrapDrive;
  }

  const wBot = {
    id: 'omega_wrap_roller_bot',
    name: 'Slack-Side Wrap Backside Roller (624ZZ)',
    role: 'wrap',
    r: wrapRollerR,
    rFlange: wrapRollerFlangeR,
    y: wBotY,
    z: wBotZ
  };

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

  // 4a-i. Material-Specific Bearing Snap-Fit Retention Lips (Wheels & Rollers)
  //       Scaled smoothly by bearing diameter so hoop strain stays ~2.0–2.5% in ABS Black (40101)
  //       while TPU 95A HF (51200) V-tires use a deeper elastomeric retention undercut!
  const mainBearingSnapLip = p.bearingSnapLip;
  const miniBearingSnapLip = p.bearingSnapLip <= 0.01
    ? 0
    : Math.min(p.bearingSnapLip, Number((p.bearingSnapLip * (13.0 / Math.max(13.0, p.bearingOD)) * 1.25).toFixed(2)));
  const vGuideSnapLip = p.tpuSnapLip;

  const idlerSnapMetrics = computeSnapLipMetrics(
    mainBearingSnapLip,
    bearingPocketR,
    idlerBeltFlangeR - 0.5,
    1.75,
    idlerPulleyBoreR
  );
  const idlerPocketDepth = Math.min(
    beltPulleyWidth - 1.6,
    p.bearingWidth + (idlerSnapMetrics.active ? (0.15 + idlerSnapMetrics.totalH) : 0.4)
  );
  const idlerBearingRightOffset = idlerSnapMetrics.active ? idlerSnapMetrics.totalH : 0.1;

  const wrapSnapMetrics = computeSnapLipMetrics(
    miniBearingSnapLip,
    wrapBearingPocketR,
    wrapRollerFlangeR - 0.7,
    1.5,
    4.1
  );
  const wrapPocketDepth = Math.min(
    beltPulleyWidth - 1.8,
    wrapBearingW + (wrapSnapMetrics.active ? (0.15 + wrapSnapMetrics.totalH) : 0.3)
  );
  const wrapBearingRightOffset = wrapSnapMetrics.active ? wrapSnapMetrics.totalH : 0.1;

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
  const primaryBlockTopH = primaryHeadPocketTop + 5.2;     // 5.2 mm reinforced solid top roof above M5 hex head for high belt tension!
  const primarySlotZMin = p5Base.z - primaryBlockBotH - 0.5;
  const primarySlotZMax = p5Base.z + primaryTensStroke + primaryBlockTopH + 0.5;

  const p5Min = { ...p5Base, z: p5Base.z };
  const p5Max = { ...p5Base, z: p5Base.z + primaryTensStroke };
  const p5 = { ...p5Base, z: p5Base.z + primaryTensPos };

  const beltPulleys = [p1, p2, p3, p4, p5, p6];
  const primaryBelt = solvePrimaryCBeltLoop(beltPulleys, pDrive, wBot, bladeR, bladeCenterZ, primaryBeltT, beltGrooveLipDepth, primaryBeltPitch);
  const primaryBeltMin = solvePrimaryCBeltLoop([p1, p2, p3, p4, p5Min, p6], pDrive, wBot, bladeR, bladeCenterZ, primaryBeltT, beltGrooveLipDepth, primaryBeltPitch);
  const primaryBeltMax = solvePrimaryCBeltLoop([p1, p2, p3, p4, p5Max, p6], pDrive, wBot, bladeR, bladeCenterZ, primaryBeltT, beltGrooveLipDepth, primaryBeltPitch);
  const primaryDriveEngagedTeeth = Math.round((primaryBelt.driveWrapDeg / 360) * driveBeltTeeth);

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

  // 4b. Four Inner-Rim 1-Piece Stepped Belt-Flanged Plastic V-Groove Guide Rollers over standard 624ZZ (4x13x5 mm)!
  //     Inner U/V-groove floats at ~0.35 mm guard-rail gap around the diamond blade while tall outer flanges
  //     step outside the belt width (X = ±(beltW/2 + 0.35)) and reach ~2.5 mm up the belt cheeks so the belt
  //     cannot walk laterally off the ring! (Print with supports under the top outer belt flange.)
  const vGuideBearingOD = 13.0; // Standard 624ZZ (4 x 13 x 5 mm) from builder's bearing kit!
  const vGuideBearingID = 4.0;
  const vGuideBearingW = 5.0;
  const vGuideBearingPocketR = vGuideBearingOD * 0.5 + p.bearingFitClearance;
  const vGuideBeltSlotW = primaryBeltW + 0.7; // 0.35 mm per-side clearance to primary C-belt cheeks
  const vGuideBeltFlangeT = 1.7;              // Sturdy 1.7 mm outer belt-capture flanges on both sides
  const vGuideWidth = Math.max(vGuideBeltSlotW + vGuideBeltFlangeT * 2, vGuideBearingW + 3.0);
  const vGuideBore = vGuideBearingID;
  const vGuideRootR = vGuideBearingOD * 0.5 + 2.0; // 8.5 mm (solid 1.9 mm TPU shell wall over 624ZZ!)
  const vGuideRadialGap = p.vGuideRadialGap;       // 0.35 mm default guard-rail standoff from bladeInnerR
  const vGuideRimOverlap = Math.min(1.15, Math.max(0.55, bladeRadialHeight - beltGrooveLipDepth - 0.25));
  const vGuideGrooveDepth = vGuideRadialGap + vGuideRimOverlap;
  const vGuideOutR = vGuideRootR + vGuideGrooveDepth; // ~9.81 mm inner blade-groove cheek (strictly clears belt!)
  const vGuideContactR = vGuideRootR + vGuideRadialGap; // Distance from roller center to bladeInnerR
  const vOrbitR = bladeInnerR - vGuideContactR;
  const vGuideBeltOverlap = Math.min(primaryBeltT - 0.5, 2.5); // Outer flanges climb ~2.5 mm up the 3.2 mm belt!
  const vGuideBeltFlangeR = (bladeR + vGuideBeltOverlap) - vOrbitR; // ~13.18 mm (Ø26.4 mm stepped belt-capture rim!)
  const vGuideOD = vGuideBeltFlangeR * 2;
  const vGuideSnapMetrics = computeSnapLipMetrics(
    vGuideSnapLip,
    vGuideBearingPocketR,
    vGuideBeltFlangeR - 0.7,
    1.45,
    4.1
  );
  const vGuidePocketDepth = Math.min(
    vGuideWidth - 1.6,
    vGuideBearingW + (vGuideSnapMetrics.active ? (0.15 + vGuideSnapMetrics.totalH) : 0.25)
  );
  const vGuideBearingRightOffset = vGuideSnapMetrics.active ? vGuideSnapMetrics.totalH : 0.1;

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
      rBeltFlange: vGuideBeltFlangeR,
      rRoot: vGuideRootR,
      rContact: vGuideContactR,
      width: vGuideWidth,
      ux,
      uz,
      y: ux * vOrbitR,
      z: bladeCenterZ + uz * vOrbitR
    };
  };

  const g1 = makeVGuideStation('vguide_g1', 'Lower-Front Sump Flanged V-Guide Roller (G1, 624ZZ)', -118);
  const g2 = makeVGuideStation('vguide_g2', 'Upper-Rear Arch Flanged V-Guide Roller (G2, 624ZZ)', 54);
  const g3 = makeVGuideStation('vguide_g3', 'Upper-Front Arch Flanged V-Guide Roller (G3, 624ZZ)', 106);
  const g4 = makeVGuideStation('vguide_g4', 'Lower-Rear Sump Flanged V-Guide Roller (G4, 624ZZ)', -52);
  const vGuideStations = [g1, g2, g3, g4];

  // 4c. Height-Adjustable Upper Blade Stabilizer Foot (2x 624ZZ pinch bearings right above glass,
  //     radially aligned to the ring center & sliding along the blade tangent so bearings roll
  //     pure-tangent with zero scrubbing friction AND track the blade curve across the full stroke!)
  const p6BottomClearZ = p6.z - p6.rFlange - primaryBeltT - 2.5;
  const stabMinZ = tableTopZ + 8.0;
  const stabMaxZ = Math.max(tableTopZ + 14.0, Math.min(tableTopZ + 32.0, p6BottomClearZ - pinchBearingR - 3.5));
  const stabNomZ = Math.min(stabMaxZ, tableTopZ + 16.0);
  const stabZ = Math.max(stabMinZ, Math.min(stabMaxZ, tableTopZ + p.stabilizerHeightMm));

  const dzHighNom = stabNomZ - bladeCenterZ;
  const yBladeHighNom = -Math.sqrt(Math.max(1, bladePitchR * bladePitchR - dzHighNom * dzHighNom));
  const pinchHighTiltRad = Math.atan2(bladeCenterZ - stabNomZ, -yBladeHighNom); // ~-11.6 deg -> axle points straight to ring center
  const highCos = Math.cos(pinchHighTiltRad);
  const highSin = Math.sin(pinchHighTiltRad);
  const stabTanY = -highSin; // Tangent unit vector pointing UP-AND-REARWARD along the circular blade
  const stabTanZ = highCos;

  const stabThickY = 8.4;
  const stabAxisToFront = stabThickY + pinchStandoffY + pinchBearingW * 0.5;
  const stabSlideMinS = (stabMinZ - stabNomZ) / highCos;
  const stabSlideMaxS = (stabMaxZ - stabNomZ) / highCos;
  const stabSlideS = (stabZ - stabNomZ) / highCos;

  const stabOriginNomY = yBladeHighNom - stabAxisToFront * highCos;
  const stabOriginNomZ = stabNomZ - stabAxisToFront * highSin;

  const stabBearingCenterY = yBladeHighNom + stabSlideS * stabTanY;
  const stabOriginY = stabOriginNomY + stabSlideS * stabTanY;
  const stabOriginZ = stabOriginNomZ + stabSlideS * stabTanZ;

  // Fixed printed arm span along the tilted tangent from bearing centerline up to P6 clamp height
  const stabArmSpanS = Math.max(28.0, (p6.z - stabOriginNomZ) / highCos);
  const stabHeadNomFrontY = stabOriginNomY + stabArmSpanS * stabTanY;
  const stabHeadNomFrontZ = stabOriginNomZ + stabArmSpanS * stabTanZ;

  // Place clamp lock bolt strictly clear of P6's hex pocket on every blade/bearing preset (>= 4.5 mm solid wall!)
  const distP6BehindFront = (p6.y - stabOriginNomY) * highCos + (p6.z - stabOriginNomZ) * highSin;
  const minP6SlotDist = idlerHexCircumR + 4.0 + 4.5;
  const stabSlotFrontOffset = Math.max(5.5, minP6SlotDist - distP6BehindFront);
  const stabSlotNomY = stabHeadNomFrontY - stabSlotFrontOffset * highCos;
  const stabSlotNomZ = stabHeadNomFrontZ - stabSlotFrontOffset * highSin;

  const stabSlotMinS = stabSlideMinS - 2.0;
  const stabSlotMaxS = stabSlideMaxS + 2.0;
  const stabSlotMinY = stabSlotNomY + stabSlotMinS * stabTanY;
  const stabSlotMinZ = stabSlotNomZ + stabSlotMinS * stabTanZ;
  const stabSlotMaxY = stabSlotNomY + stabSlotMaxS * stabTanY;
  const stabSlotMaxZ = stabSlotNomZ + stabSlotMaxS * stabTanZ;

  const stabClampY = stabSlotNomY + stabSlideS * stabTanY;
  const stabClampZ = stabSlotNomZ + stabSlideS * stabTanZ;

  const pinchLow = {
    z: pinchLowZ,
    bottomZ: pinchLowBottomZ,
    yBlade: yPinchLowBlade,
    xLeft: -pinchAxisX,
    xRight: pinchAxisX,
    tiltRad: pinchLowTiltRad,
    tiltDeg: (pinchLowTiltRad * 180) / Math.PI,
    cos: lowCos,
    sin: lowSin,
    tan: lowTan,
    originY: pinchLowOriginY,
    originZ: pinchLowOriginZ,
    axisToFront: pinchLowAxisToFront,
    frontYAtTop: pinchLowFrontYAtTop,
    backYAtTop: pinchLowBackYAtTop,
    frontYAtSaddle: pinchLowFrontYAtSaddle,
    backYAtSaddle: pinchLowBackYAtSaddle,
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
    tiltRad: pinchHighTiltRad,
    tiltDeg: (pinchHighTiltRad * 180) / Math.PI,
    cos: highCos,
    sin: highSin,
    tanY: stabTanY,
    tanZ: stabTanZ,
    originY: stabOriginY,
    originZ: stabOriginZ,
    axisToFront: stabAxisToFront,
    armSpanS: stabArmSpanS,
    slotFrontOffset: stabSlotFrontOffset,
    frontY: stabOriginY,
    backY: stabOriginY + stabThickY * highCos,
    thickY: stabThickY,
    standoffY: pinchStandoffY,
    bearingCenterY: stabBearingCenterY,
    slotY: stabClampY,
    slotMinY: stabSlotMinY,
    slotMinZ: stabSlotMinZ,
    slotMaxY: stabSlotMaxY,
    slotMaxZ: stabSlotMaxZ,
    clampY: stabClampY,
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

  // 5b. Double-Shear Removable Left Axle Support Bridge (-X side of all pulleys, W_bot, V-guides & P_drive!)
  //     Mirrors spineInnerX on -X so every axle is supported in DOUBLE SHEAR (zero cantilever flex)
  //     while keeping grip length at 22.2 mm (+ 5 mm M4 Nyloc + 2.8 mm thread engagement = exact M4×30 bolts!)
  const leftBridgeInnerX = -spineInnerX;                        // -7.5 mm (2.15 mm clear of pulley -X flanges!)
  const leftBridgeWall = 3.0;                                   // 3.0 mm solid wall under recessed M4 Nyloc nut seats
  const leftBridgeThick = 7.0;                                  // 7.0 mm plate (3.0 mm wall + 4.0 mm deep recessed hex nut pockets)
  const leftBridgeOuterX = leftBridgeInnerX - leftBridgeThick;  // -14.5 mm (clears sumpInnerMinX = -24 mm!)
  const leftBridgeDriveOuterX = leftBridgeInnerX - (leftBridgeWall + bPocketD); // Raised outboard 608-2RS collar around P_drive!
  const axleHeadSeatX = spineInnerX + wCore0;                   // +11.7 mm (4.2 mm solid wall on right spine!)
  const axleNutSeatX = leftBridgeInnerX - leftBridgeWall;       // -10.5 mm (3.0 mm solid wall on left bridge -> 22.2 mm grip = M4×30!)

  // 6. Secondary Dry GT2 Timing Belt Drive + Dedicated Push-Down Backside Idler Tensioner (P_gt2)
  const beltPitch = 2.0;
  const motorPulleyPitchR = (p.motorPulleyTeeth * beltPitch) / (Math.PI * 2);
  const motorPulleyFlangeR = motorPulleyPitchR + 2.0;
  const drivenPulleyPitchR = (p.drivenPulleyTeeth * beltPitch) / (Math.PI * 2);
  const drivenPulleyFlangeR = drivenPulleyPitchR - 0.254 + 2.2;
  const gearRatio = p.drivenPulleyTeeth / p.motorPulleyTeeth;

  const beltPlaneX = spineOuterX + 9.0;                         // +34.5 mm (dry right-hand GT2 belt bay)
  const beltCoverOuterX = beltPlaneX + p.beltWidth * 0.5 + 16.0; // Clears drive shaft end & end collar by >= 2.9 mm!
  const shaftFlatDepth = Math.min(1.0, Math.max(0.55, p.bearingID * 0.11)); // Positive D-flat torque lock on drive shaft & both pulleys!

  // Dedicated GT2 Backside Idler Tensioner (uses 1× on-hand 624ZZ 4×13×5 mm bearing inside printed flanged roller!)
  const gt2IdlerBearingOD = 13.0;
  const gt2IdlerBearingID = 4.0;
  const gt2IdlerBearingW = 5.0;
  const gt2IdlerBearingPocketR = gt2IdlerBearingOD * 0.5 + p.bearingFitClearance;
  const gt2IdlerR = 7.9;                                        // Ø15.8 mm smooth belt-contact roller (1.4 mm wall over 624ZZ)
  const gt2IdlerFlangeR = 9.5;                                  // Ø19.0 mm retention flanges
  const gt2IdlerW = Math.max(p.beltWidth + 3.6, 8.6);           // Houses 6 mm GT2 belt + flanges + 5 mm 624ZZ
  const gt2IdlerSnapMetrics = computeSnapLipMetrics(
    miniBearingSnapLip,
    gt2IdlerBearingPocketR,
    gt2IdlerFlangeR - 0.7,
    1.4,
    4.1
  );
  const gt2IdlerPocketDepth = Math.min(
    gt2IdlerW - 1.8,
    gt2IdlerBearingW + (gt2IdlerSnapMetrics.active ? (0.15 + gt2IdlerSnapMetrics.totalH) : 0.3)
  );
  const gt2IdlerBearingFaceOffset = gt2IdlerSnapMetrics.active ? gt2IdlerSnapMetrics.totalH : 0.1;
  const gt2SlotW = 13.0;
  const gt2BlockBotH = 7.5;
  const gt2BlockTopH = 7.5;
  const motorSlotTravel = 3.0;                                  // ±3.0 mm coarse motor slide (12 mm coarse + ~15 mm fine GT2 range!)

  // Place GT2 vertical tensioner slot cleanly clear of P_drive bearing pocket AND 60T driven pulley flange!
  const gt2TensY = Math.ceil(Math.max(
    pDrive.y + bearingPocketR + 17.0,
    pDrive.y + bearingPocketR + gt2SlotW * 0.5 + 3.5,
    pDrive.y + drivenPulleyFlangeR + gt2IdlerFlangeR + 1.4
  ));
  const gt2TensRelY = gt2TensY - pDrive.y;

  // Place 775 DC motor cleanly behind P_drive's outer belt return span, rear wet sump wall, AND GT2 tensioner slot/idler!
  const minMotorClearDist = Math.max(
    drivenPulleyFlangeR + motorPulleyPitchR + 18.0,
    driveBeltPulleyR + primaryBeltT + p.motorOD * 0.5 + 15.0,
    gt2TensRelY + gt2SlotW * 0.5 + 3.0 + motorSlotTravel + p.motorOD * 0.5 + 1.0,
    gt2TensRelY + gt2IdlerFlangeR + 2.0 + motorSlotTravel + motorPulleyFlangeR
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
    pocketDepth: gt2IdlerPocketDepth,
    bearingFaceOffset: gt2IdlerBearingFaceOffset,
    motorSlotTravel,
    knobMinMm: gt2KnobMinSol.lengthMm,
    knobMaxMm: gt2KnobMaxSol.lengthMm,
    totalMinMm: gt2TotalMinSol.lengthMm,
    totalMaxMm: gt2TotalMaxSol.lengthMm,
    beltActiveMm: secondaryBelt.lengthMm,
    motorWrapDeg: secondaryBelt.motorWrapDeg,
    engaged: secondaryBelt.engaged
  };

  // 8. Monolithic Zero-Hole Lower Water Sump, Corbelled Worktable Wings & Integrated Slotted Dry Rear Chassis
  const wallT = p.wallThickness;
  const nutHMap = { 3: 2.4, 4: 3.2, 5: 4.0, 6: 5.0 };
  const boltNutH = nutHMap[Math.round(p.boltSize)] || 3.2;
  const boltHexCircumR = boltHexAF / Math.sqrt(3);
  const fullBayWallT = Math.max(5.5, wallT + 1.5);   // Sturdy 4-wall hollow structural lower rear box
  const rearBayWallT = fullBayWallT + 1.5;           // +1.5 mm strict interior inset for stepped motor-cradle access bay
  const rearBayNutInnerClear = boltHexCircumR + 2.8;
  const rearBayNutOuterMargin = rearBayWallT + rearBayNutInnerClear;

  const motorCradleWidthX = 14.0;
  const motorCradleEarOffsetX = motorCradleWidthX * 0.5 + 4.5; // ±11.5 mm from cradle center
  const rawMotorCradleCenterX = motorMountFaceX - p.motorLength + 12.5;
  const maxMotorCradleCenterX = spineInnerX - p.slidingClearance - motorCradleEarOffsetX - rearBayNutInnerClear - 3.5;
  const clampedMotorCradleCenterX = Math.min(rawMotorCradleCenterX, maxMotorCradleCenterX);
  const minDeckBoltX = clampedMotorCradleCenterX - motorCradleEarOffsetX;

  // Wet sump left wall clears Left Axle Bridge + front-left top-seated drain plug; right wall forms a 9.25 mm
  // solid monolithic clamping cheek directly beside the integrated C-Frame Spine Mortise Slot!
  const sumpInnerMinX = -Math.max(29.0, Math.abs(leftBridgeOuterX) + 14.5);
  const sumpInnerMaxX = spineOuterX + 3.5; // Lower jaw of C-Frame dips cleanly inside seamless wet tub!
  const sumpLeftOuterX = Math.floor(Math.min(
    sumpInnerMinX - wallT,
    motorMountFaceX - p.motorLength - 6.0,
    minDeckBoltX - rearBayNutOuterMargin
  ) * 2) / 2;
  const sumpRightOuterX = Math.ceil(Math.max(
    sumpInnerMaxX + wallT,
    spineOuterX + p.slidingClearance + 9.25
  ) * 2) / 2;

  const sumpInnerMinY = Math.floor(Math.min(
    p1.y - idlerBeltPulleyR - primaryBeltT - 2.2,
    pinchLowBridgeFrontY - 5.5
  ));
  const sumpOuterMinY = sumpInnerMinY - wallT;

  // Rear inner wet sump wall clears the climbing outer belt between P3 and W_bot at Z = tableBottomZ!
  const tClimb = (tableBottomZ - p3.z) / Math.max(1, wBot.z - p3.z);
  const beltRearAtDeckY = p3.y + tClimb * (wBot.y - p3.y) + Math.max(idlerBeltPulleyR, wrapRollerFlangeR) + primaryBeltT;
  const sumpInnerMaxY = Math.ceil(Math.max(p3.y + idlerBeltPulleyR + primaryBeltT + 6.0, beltRearAtDeckY + 4.5));
  const sumpRearWallOuterY = sumpInnerMaxY + Math.max(5.5, wallT + 1.5);

  const motorRecessMaxY = motorY + motorSlotTravel + (p.motorOD * 0.5 + 1.2);
  const rearChassisOuterY = Math.ceil(Math.max(
    motorY + p.motorOD * 0.5 + 8.2,
    motorRecessMaxY + 3.0,
    motorY + rearBayNutInnerClear + 2.0 + boltHexAF + 13.0,
    motorY + 10.0 + rearBayNutOuterMargin
  ));

  // Top-seated flush drain port in open front-left sump corner (strictly clear of Left Axle Bridge & P1; Z >= 0.4 mm!)
  const drainPort = {
    x: sumpInnerMinX + 6.8,
    y: sumpInnerMinY + 9.0,
    boreR: 5.0,
    capR: 6.5
  };

  // Integral seamless sump-floor cradle pockets supporting BOTH cframe_drive_spine & cframe_left_bridge under P2!
  // Upgraded to 7.5 mm deep lateral anti-shift cheeks (strictly clear of P2's hex head/nut above!).
  const rBossIdlerRef = Math.max(15.5, idlerBeltPulleyR + 2.5);
  const zP2Bot = Math.max(baseFloorZ + 4.0, p2.z - rBossIdlerRef);
  const zP2LipTop = Math.min(p2.z - idlerHexCircumR - 2.5, zP2Bot + 7.5);
  const sumpCradle = {
    yMin: p2.y - 14.0,
    yMax: p2.y + 14.0,
    zSeat: zP2Bot,
    zLipTop: Math.max(zP2Bot + 4.0, zP2LipTop)
  };

  // 9. Worktable Envelope, Integral Corbelled Support Wings & 45-deg Top-Drop-In Zero-Clearance Throat Insert
  const tableHalfW = Math.max(p.tableWidth * 0.5, Math.abs(sumpLeftOuterX) + 32.0, sumpRightOuterX + 32.0);
  const tableMinY = sumpOuterMinY - 12.0;
  // Rear edge of worktable stops cleanly in front of the rear ring blade & belt spine!
  const tableMaxY = Math.floor(rearCutY - 6.5);
  const tableSlotHalfW = bladeThickness * 0.5 + 2.8;

  // Support-free 48-deg corbelled worktable wings on housing_sump_base cut right-side table cantilever in half!
  const tableWings = {
    leftX: Math.min(sumpLeftOuterX, Math.max(-tableHalfW + 18.0, sumpLeftOuterX - 20.0)),
    rightX: Math.max(sumpRightOuterX, Math.min(tableHalfW - 18.0, sumpRightOuterX + 30.0)),
    minY: pinchLowBackYAtSaddle + p.slidingClearance / lowCos + 2.5,
    maxY: tableMaxY - 4.0
  };

  const bevelH = Math.min(2.6, tableThickness * 0.46);
  const throatInsert = {
    yMin: Math.max(tableMinY + 14.0, frontCutY - 11.5),
    yMax: frontCutY + 14.0,
    innerHW: Math.max(tableSlotHalfW + 2.8, 6.5),
    outerHW: Math.max(tableSlotHalfW + 2.8, 6.5) + bevelH,
    brimPadY: bevelH,
    bevelH,
    stepZ: tableThickness - bevelH,
    kerfHW: bladeThickness * 0.5 + 0.45
  };

  // 10. C-Frame Spine Upper Arch, Motor Pod Roof, Deep Monolithic Base Mortise Integration & Motor Cradle Anchors
  const cframeTopZ = Math.ceil(primarySlotZMax + 8.0);
  const zMotorTop = Math.ceil(Math.max(
    gt2NutZTop + 4.2,
    gt2ZMax + gt2IdlerFlangeR + 5.8,
    motorZ + p.motorOD * 0.5 + 14.0
  ));
  const cframeRearY = rearChassisOuterY - 1.5;

  // Rear P_drive boss extent for cframe_left_bridge (lower foot extends smoothly back for a deep mortise tenon!)
  const driveBossRRef = bearingPocketR + 5.0;
  const yBridgeRear = Math.max(pDrive.y + driveBossRRef + 2.5, wBot.y + 14.0);

  // Slotted Rear 775 Motor Cradle + Bolted Top Clamp Strap anchored onto the stepped rear-left deck!
  const motorCradleCenterX = Math.max(
    sumpLeftOuterX + motorCradleEarOffsetX + rearBayNutOuterMargin,
    clampedMotorCradleCenterX
  );
  const motorCradleBolts = [
    { x: motorCradleCenterX - motorCradleEarOffsetX, y: motorY },
    { x: motorCradleCenterX + motorCradleEarOffsetX, y: motorY }
  ];
  const motorCradle = {
    centerX: motorCradleCenterX,
    widthX: motorCradleWidthX,
    earOffsetX: motorCradleEarOffsetX,
    earHalfX: motorCradleEarOffsetX + 4.5,
    boltOffsetY: p.motorOD * 0.5 + 3.8, // Strictly clear of motor OD (motorR + chHW + 1.1 mm) on every motor preset!
    deckBolts: motorCradleBolts
  };

  // Stepped Hollow Dry Rear Fastener Access Bay + Monolithic 32 mm Deep C-Frame Mortise Socket Block!
  //   - Lower bay [Z = 0 .. zMortiseBayCeil]: full-width enclosed 4-wall hollow box (saves filament + open hand access!)
  //   - Upper motor bay [Z = zMortiseBayCeil .. zDeckBot]: rear-left chamber directly under 11_motor_rear_cradle's 2× underside nuts!
  //   - Upper mortise block [Z = zMortiseBayCeil .. tableBottomZ]: solid monolithic PETG socket block housing BOTH
  //     32 mm deep C-frame mortise slots, 3× top-drop captive M4 hex-nut pockets, and 3× bridged horizontal cross-bolt channels!
  const rearDeckSolidT = 6.2;
  const rearDeckNutPocketD = Math.max(3.8, boltNutH + 0.6);
  const rearDeckThick = rearDeckSolidT + rearDeckNutPocketD; // 10.0 mm for M4

  const tol = p.slidingClearance;
  const mortiseSlotDepth = 32.0;
  const mortiseFloorT = 6.0;
  const zSlotFloor = tableBottomZ - mortiseSlotDepth;
  const zMortiseBayCeil = zSlotFloor - mortiseFloorT;
  const tenonBotZ = zSlotFloor + 0.5; // 0.5 mm bottom relief so deck shoulders always seat flush on Z = tableBottomZ!
  const crossBoltZ = tableBottomZ - mortiseSlotDepth * 0.5;
  const chHW = Math.max(2.3, boltHoleR + 0.1); // 4.6 mm bridged horizontal M4 cross-bolt channel
  const nutSlotW = boltHexAF;                  // Anti-rotation flat-to-flat Y width for captive hex nut
  const nutSlotThickX = boltNutH + 0.6;        // Smooth top-drop X clearance for hex nut (3.8 mm for M4)
  const nutWallT = 4.25;                       // Solid PETG cheek wall clamped between captive nut & tenon face
  const tipClearD = 5.5;                       // Blind thread-tip clearance recess past nut back (zero bolt bottoming!)
  const zNutSlotBot = crossBoltZ - (boltHexCircumR + 0.15);
  const zBoltBot = crossBoltZ - chHW;
  const zBoltTop = crossBoltZ + chHW;

  const spineSlotX0 = spineInnerX - tol;
  const spineSlotX1 = spineOuterX + tol;
  const leftSlotX0 = leftBridgeOuterX - tol;
  const leftSlotX1 = leftBridgeInnerX + tol;

  const leftNutX1 = leftSlotX0 - nutWallT;
  const leftNutX0 = leftNutX1 - nutSlotThickX;
  const leftTipX0 = leftNutX0 - tipClearD;

  const spineNutX1 = spineSlotX0 - nutWallT;
  const spineNutX0 = spineNutX1 - nutSlotThickX;
  const spineTipX0 = spineNutX0 - tipClearD;

  const rearDeckMinY = sumpRearWallOuterY + 1.5;
  const spineSlotMinY = sumpRearWallOuterY + 5.0; // >= 10.5 mm waterproof solid wall from wet sump!
  const spineSlotMaxY = cframeRearY - 5.5;        // >= 7.0 mm solid rear wall + 5.5 mm spine deck shoulder!
  const motorFrontLimitY = motorY - motorSlotTravel - p.motorOD * 0.5 - 5.5;
  const leftSlotMinY = spineSlotMinY;
  const leftSlotMaxY = Math.min(
    Math.floor(motorFrontLimitY - 4.0),
    Math.max(Math.ceil(yBridgeRear + 12.0), spineSlotMinY + 28.0)
  );
  const yLeftFootRear = Math.min(motorFrontLimitY, leftSlotMaxY + 4.0);

  // Motor-cradle upper bay bounds (strictly inset inside lower full bay AND strictly between b1 and b2 in Y!)
  const fullBayMinX = sumpLeftOuterX + fullBayWallT;
  const fullBayMaxX = sumpRightOuterX - fullBayWallT;
  const fullBayMinY = sumpRearWallOuterY;
  const fullBayMaxY = rearChassisOuterY - fullBayWallT;

  const motorBayMinX = Math.max(fullBayMinX + 1.5, motorCradleBolts[0].x - rearBayNutInnerClear);
  const motorBayMaxX = Math.min(spineSlotX0 - 3.0, Math.max(motorCradleBolts[1].x + rearBayNutInnerClear, motorBayMinX + 24.0));
  const motorBayMinY = Math.max(fullBayMinY + 1.5, Math.floor(motorY - rearBayNutInnerClear - 2.0));
  const motorBayMaxY = Math.min(fullBayMaxY - 1.5, Math.ceil(motorY + rearBayNutInnerClear + 2.0));

  // 3x Horizontal M4 Mortise Cross-Bolts (entering from exterior right wall X = sumpRightOuterX into top-drop captive nuts!)
  //   - #0 Front Portal: locks Right Cheek + Spine Tenon + Center Web + Left Bridge Tenon + Left Cheek!
  //   - #1 Mid Spine:    locks Right Cheek + Spine Tenon + Inner Cheek (strictly ahead of motorBayMinY!)
  //   - #2 Rear Spine:   locks Right Cheek + Spine Tenon + Inner Cheek (strictly behind motorBayMaxY!)
  const b0y = Math.round(0.5 * (leftSlotMinY + leftSlotMaxY));
  const b1y = Math.round(Math.min(
    motorBayMinY - nutSlotW * 0.5 - 3.5,
    Math.max(leftSlotMaxY + 8.0, 0.5 * (leftSlotMaxY + motorBayMinY))
  ));
  const b2y = Math.round(Math.max(
    motorBayMaxY + nutSlotW * 0.5 + 3.5,
    Math.min(spineSlotMaxY - nutSlotW * 0.5 - 3.5, motorBayMaxY + 7.5)
  ));

  const mortiseCrossBolts = [
    {
      y: b0y,
      z: crossBoltZ,
      throughLeftBridge: true,
      nutX0: leftNutX0,
      nutX1: leftNutX1,
      tipX0: leftTipX0
    },
    {
      y: b1y,
      z: crossBoltZ,
      throughLeftBridge: false,
      nutX0: spineNutX0,
      nutX1: spineNutX1,
      tipX0: spineTipX0
    },
    {
      y: b2y,
      z: crossBoltZ,
      throughLeftBridge: false,
      nutX0: spineNutX0,
      nutX1: spineNutX1,
      tipX0: spineTipX0
    }
  ];

  const cframeMortise = {
    slotDepth: mortiseSlotDepth,
    floorT: mortiseFloorT,
    zSlotFloor,
    zMortiseBayCeil,
    tenonBotZ,
    crossBoltZ,
    chHW,
    zBoltBot,
    zBoltTop,
    zNutSlotBot,
    nutSlotW,
    nutSlotThickX,
    nutWallT,
    tipClearD,
    spineSlotX0,
    spineSlotX1,
    spineSlotMinY,
    spineSlotMaxY,
    leftSlotX0,
    leftSlotX1,
    leftSlotMinY,
    leftSlotMaxY,
    yLeftFootRear,
    leftNutX0,
    leftNutX1,
    leftTipX0,
    spineNutX0,
    spineNutX1,
    spineTipX0,
    crossBolts: mortiseCrossBolts
  };

  const rearAccessBay = {
    wallT: fullBayWallT,
    minX: fullBayMinX,
    maxX: fullBayMaxX,
    minY: fullBayMinY,
    maxY: fullBayMaxY,
    cornerR: 4.0,
    motorMinX: motorBayMinX,
    motorMaxX: motorBayMaxX,
    motorMinY: motorBayMinY,
    motorMaxY: motorBayMaxY,
    motorCornerR: 3.0,
    zMortiseBayCeil,
    deckSolidT: rearDeckSolidT,
    nutPocketD: rearDeckNutPocketD,
    deckThick: rearDeckThick,
    zDeckBot: tableBottomZ - rearDeckThick,
    zDeckNutTop: tableBottomZ - rearDeckSolidT
  };

  // Reinforced Upper Stabilizer stem dimensions (shared between blade-guides.js, fasteners.js, and BOM)
  const stabStemWidth = 9.2;
  const stabClampOuterX = spineOuterX + 4.0 + 3.2 + (stabStemWidth + 0.5); // +16.9 mm from spineOuterX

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

  // 3-point Belt Safety Cover mounting bolts (Rear-Top, Rear-Bottom above/below motor recess, + Front-Top ahead of 60T pulley!)
  // Every boss sits solidly inside cframe_drive_spine AND strictly clear of pulleys, GT2 belt, base deck, and motor recess!
  const motorRecessR = p.motorOD * 0.5 + 1.2;
  const minClearCoverR = motorRecessR + boltHexCircumR + 1.5;
  const coverRearBoltY = Math.min(cframeRearY - 4.8, motorY + motorSlotTravel + 17.0);
  const coverRearTopZ = Math.min(zMotorTop - 6.0, motorZ + p.motorOD * 0.5 + 6.5);
  const dyCovMot = Math.max(0, coverRearBoltY - (motorY + motorSlotTravel));
  const minCovMotDz = Math.sqrt(Math.max(0, minClearCoverR * minClearCoverR - dyCovMot * dyCovMot));
  const coverRearBotZ = Math.max(tableBottomZ + 7.5, Math.min(motorZ - minCovMotDz, motorZ - p.motorOD * 0.5 - 2.5));
  const coverFrontTopY = pDrive.y - 14.0;
  const coverFrontTopZ = Math.min(zMotorTop - 6.0, pDrive.z + drivenPulleyFlangeR + 8.5);
  const beltCoverBolts = [
    { y: coverRearBoltY, z: coverRearTopZ },
    { y: coverRearBoltY, z: coverRearBotZ },
    { y: coverFrontTopY, z: coverFrontTopZ }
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
    primaryBeltW, primaryBeltT, primaryBeltPitch, beltGrooveLipDepth, rBeltIn,
    driveBeltTeeth, driveBeltPulleyR, driveBeltFlangeR, idlerBeltTeeth, idlerBeltPulleyR, idlerBeltFlangeR, p4FlangeR, beltPulleyWidth,
    wrapBearingOD, wrapBearingID, wrapBearingW, wrapBearingPocketR, wrapRollerR, wrapRollerFlangeR,
    rOrbitIdler, rOrbitBacker, rOrbitReturn, rOrbitDrive,
    baseFloorZ, bladeCenterZ, bladeBottomZ, bladeTopZ, waterLevelZ,
    tableThickness, tableTopZ, tableBottomZ, tableHalfW, tableMinY, tableMaxY, tableSlotHalfW,
    frontCutY, rearCutY,
    p1, p2, p3, p4, pDrive, p5, p5Base, p6, wBot, beltPulleys, primaryBelt, primaryTensioner,
    primaryDriveEngagedTeeth,
    pinchBearingOD, pinchBearingR, pinchBearingID, pinchBearingW, pinchAxisX, m4HoleR, m4HexAF,
    pinchLow, pinchHigh, throatInsert,
    vGuideBearingOD, vGuideBearingID, vGuideBearingW, vGuideBearingPocketR, vGuideRadialGap,
    vGuideOD, vGuideOutR, vGuideBeltFlangeR, vGuideBeltFlangeT, vGuideBeltSlotW, vGuideBeltOverlap,
    vGuideWidth, vGuideBore, vGuideGrooveDepth, vGuideRootR, vGuideContactR, vOrbitR,
    g1, g2, g3, g4, vGuideStations,
    spineInnerX, spineThick, spineOuterX, motorFlangeT, motorMountFaceX, zFlangeStart, bPocketD,
    wCore0, wCore1, leadCenterW, leadCenterX,
    leftBridgeInnerX, leftBridgeWall, leftBridgeThick, leftBridgeOuterX, leftBridgeDriveOuterX,
    axleHeadSeatX, axleNutSeatX,
    motorPulleyPitchR, motorPulleyFlangeR, drivenPulleyPitchR, drivenPulleyFlangeR, gearRatio,
    beltPlaneX, beltCoverOuterX, shaftFlatDepth, motorBeltLengthMm, motorBeltCenterDist, motorY, motorZ,
    secondaryBelt, gt2Tensioner,
    wallT, sumpInnerMinX, sumpInnerMaxX, sumpLeftOuterX, sumpRightOuterX,
    sumpInnerMinY, sumpOuterMinY, sumpInnerMaxY, sumpRearWallOuterY, rearChassisOuterY,
    drainPort, sumpCradle, tableWings, rearAccessBay,
    cframeTopZ, zMotorTop, cframeRearY, rearDeckMinY, yBridgeRear,
    cframeMortise, motorCradle, stabStemWidth, stabClampOuterX,
    bearingPocketR, shaftClearanceR, shaftSnugR, boltHoleR, boltHexAF,
    mainBearingSnapLip, miniBearingSnapLip, vGuideSnapLip,
    idlerPocketDepth, idlerBearingRightOffset,
    wrapPocketDepth, wrapBearingRightOffset,
    vGuidePocketDepth, vGuideBearingRightOffset,
    useIdlerBushing, idlerBoltDia, idlerAxleClearanceR, idlerHexAF, idlerHexCircumR, idlerPulleyBoreR,
    motorCradleBolts, splashGuardBolts, beltCoverBolts,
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
      primaryDriveWrapDeg: primaryBelt.driveWrapDeg,
      primaryDriveTeeth: driveBeltTeeth,
      primaryDriveEngagedTeeth,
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
function buildSawHardwareBom(params, kin, parts, validation) {
  const shaftStartX = kin.leftBridgeDriveOuterX - 1.5;
  const shaftEndX = kin.beltPlaneX + params.beltWidth * 0.5 + 9.9;
  const shaftLenMm = Math.round(shaftEndX - shaftStartX);
  const idlerDia = kin.idlerBoltDia;
  const idlerNylocH = idlerDia >= 7.5 ? 8.0 : (idlerDia >= 6.5 ? 7.0 : (idlerDia >= 5.5 ? 6.0 : (idlerDia >= 3.5 ? 5.0 : 4.0)));
  const doubleShearGripMm = kin.axleHeadSeatX - kin.axleNutSeatX;
  const idlerBoltExactMm = doubleShearGripMm + idlerNylocH + 1.5;
  const idlerBoltLenMm = Math.ceil(idlerBoltExactMm / 5) * 5;
  const m4DoubleShearLenMm = Math.ceil((doubleShearGripMm + 5.0 + 1.5) / 5) * 5;
  const splashBoltExactMm = (kin.spineInnerX + kin.wCore1 + 3.2 + 1.2) - (kin.spineInnerX - 4.2);
  const splashBoltLenMm = Math.ceil(splashBoltExactMm / 5) * 5;
  const stabLockBoltExactMm = (kin.stabClampOuterX + 11.5 - 3.6) - (kin.spineInnerX + kin.wCore0 - 3.2 - 0.8);
  const stabLockBoltLenMm = Math.ceil(stabLockBoltExactMm / 5) * 5;
  const gt2TensAxleLenMm = Math.round((kin.beltPlaneX + kin.gt2Tensioner.idlerW * 0.5 + 5.0) - (kin.spineInnerX - 3.0));
  const gt2LeadBoltLenMm = Math.max(40, Math.ceil((kin.zMotorTop - (kin.gt2Tensioner.zMin + kin.gt2Tensioner.blockTopH) + 9.0) / 5) * 5);
  const beltCoverBoltLenMm = Math.ceil(((kin.beltCoverOuterX - (kin.spineInnerX + kin.wCore0 - 3.2)) + 1.0) / 5) * 5;
  const nutH = params.boltSize >= 5.5 ? 5.0 : (params.boltSize >= 4.5 ? 4.0 : 3.2);
  const crossFrontLenMm = Math.ceil(((kin.sumpRightOuterX - (kin.cframeMortise.leftNutX1 - nutH)) + 2.5) / 5) * 5;
  const crossRearLenMm = Math.ceil(((kin.sumpRightOuterX - (kin.cframeMortise.spineNutX1 - nutH)) + 2.5) / 5) * 5;
  const pinchQty = params.includeUpperStabilizer ? 4 : 2;
  const total624Qty = pinchQty + kin.vGuideStations.length + 1 + 1; // +4× Flanged V-Guides G1–G4 + 1× Secondary GT2 Tensioner Idler + 1× Slack-Side Backside Wrap Roller (W_bot)!
  const m = kin.metrics;

  const hardwareBom = [
    { qty: 1, item: `Diamond Ring Blade — Ø${params.bladeOD.toFixed(1)} × ${params.bladeThickness.toFixed(2)}×${params.bladeRadialHeight.toFixed(2)} mm (${params.bladeProfile || 'round'}, 100% open center!)` },
    { qty: 1, item: `Toothed Primary C-Loop Drive Belt (${kin.primaryBeltPitch} mm GT2 pitch, outer blade groove) — fits ${Math.round(m.primaryBeltMinMm)}–${Math.round(m.primaryBeltMaxMm)} mm loop (${params.primaryBeltWidth} mm wide; long straight tight run P5→P_drive, wraps ${m.primaryDriveWrapDeg.toFixed(0)}° / ~${m.primaryDriveEngagedTeeth} teeth on ${m.primaryDriveTeeth}T P_drive!)` },
    { qty: 1, item: `${params.motorName} Motor (Ø${params.motorOD} × ${params.motorLength} mm, mounted high & dry +${m.motorAboveWaterMm.toFixed(0)} mm above waterline!)` },
    { qty: 1, item: `12V–24V DC PWM Speed Controller & Power Supply (5A–10A)` },
    { qty: 1, item: `GT2 ${params.motorPulleyTeeth}T Aluminum Motor Pulley (Ø${params.motorShaftOD} mm bore, ${params.beltWidth} mm belt — B07JKT5BZQ compatible)` },
    { qty: 1, item: `GT2-${kin.motorBeltLengthMm}mm Closed-Loop Secondary Timing Belt (${params.beltWidth} mm wide; fits ${Math.round(m.gt2BeltTotalMinMm)}–${Math.round(m.gt2BeltTotalMaxMm)} mm via GT2 top knob + ±${kin.gt2Tensioner.motorSlotTravel} mm motor slots!)` },
    { qty: 9, item: `${params.bearingName} Bearings (2× right spine + 1× left bridge outboard P_drive support + 5× toothed GT2 idlers P1–P3, P5, P6 + 1× smooth rear blade-support idler P4)` },
    { qty: total624Qty, item: `624ZZ Bearings (4 × 13 × 5 mm, On-Hand Kit — ${pinchQty}× front pinch guides + ${kin.vGuideStations.length}× inside flanged V-guides G1–G4 + 1× slack-side wrap roller W_bot + 1× Secondary GT2 Tensioner Idler)` },
    { qty: 1, item: `Ø${params.bearingID} × ${shaftLenMm} mm Stainless Steel Main Drive Shaft w/ ${kin.shaftFlatDepth.toFixed(1)} mm filed D-Flat (straddle-supported across right spine & left bridge; positive D-bore torque lock into 07 & 08 pulleys!)` },
    {
      qty: 6,
      item: kin.useIdlerBushing
        ? `M${Math.round(idlerDia)} × ${idlerBoltLenMm} mm Stainless Hex Bolts + M${Math.round(idlerDia)} Nyloc Nuts (All 6× Double-Shear Belt Idlers P1–P6 via Printed Ø${params.bearingID}→M${Math.round(idlerDia)} Bushings & Left Bridge Spacers)`
        : `M${Math.round(idlerDia)} × ${idlerBoltLenMm} mm Stainless Hex Bolts + Nyloc Nuts (All 6× Double-Shear Belt Idlers P1–P6 spanning right spine to left bridge!)`
    },
    { qty: 1 + kin.vGuideStations.length, item: `M4 × ${m4DoubleShearLenMm} mm Stainless Hex Bolts + M4 Nyloc Nuts (Double-Shear: 1× Slack-Side Wrap Roller W_bot + ${kin.vGuideStations.length}× Flanged Plastic V-Guide Rollers G1–G4)` },
    { qty: pinchQty + (params.includeSplashHood ? 2 : 0), item: `M4 × ${splashBoltLenMm} mm Stainless Hex Bolts + ${pinchQty}× M4 Nyloc Nuts${params.includeSplashHood ? ' + 2× M4 Hex Nuts' : ''} (${pinchQty}× Pinch-Bearing Axles${params.includeSplashHood ? ' + 2× Front Splash Guard Captive-Nut Mounts' : ''})` },
    { qty: 1, item: `M4 × ${Math.max(35, Math.ceil(gt2TensAxleLenMm / 5) * 5)} mm Stainless Hex Bolt + M4 Nyloc Nut (Secondary GT2 Tensioner Idler 624ZZ Axle)` },
    { qty: 1, item: `M5 × 65 mm Hex Bolt + M5 Hex Nut + M5 Washer (Primary C-Belt Long-Travel Pull Tensioner at P5 — head trapped in 04_upper_tensioner_block, nut pressed into 05_tensioner_knob)` },
    { qty: 1, item: `M5 × ${gt2LeadBoltLenMm} mm Hex Bolt + M5 Hex Nut (Secondary GT2 Belt Push-Down Tensioner — bolt head in 12b_gt2_tensioner_knob, captive nut in rear spine top bridge)` },
    ...(params.includeUpperStabilizer ? [{ qty: 1, item: `M4 × ${stabLockBoltLenMm} mm Hex Bolt + M4 Washer + M4 Hex Nut (Adjustable Upper Stabilizer Clamp Thumbscrew — nut sits flush in spine slot)` }] : []),
    { qty: 2, item: `M${params.motorMountBolt} × 10 mm Socket Head Cap Screws (775 Motor Bulkhead Mount)` },
    { qty: 3, item: `M${params.boltSize} Base-Integrated Mortise Cross-Bolts + 3× M${params.boltSize} Hex Nuts (1× M${params.boltSize}×${crossFrontLenMm} front portal tying base + spine + left bridge; 2× M${params.boltSize}×${crossRearLenMm} rear locking spine tenon into top-drop captive base nuts!)` },
    { qty: 4, item: `M${params.boltSize} × 16–20 mm Stainless Hex Bolts + M${params.boltSize} Hex Nuts (2× Slotted Motor Cradle Deck Anchors + 2× Motor Top Clamp Strap Bolts)` },
    ...(params.includeBeltCover ? [{ qty: 3, item: `M${params.boltSize} × ${beltCoverBoltLenMm} mm Stainless Hex Bolts + 3× M${params.boltSize} Hex Nuts (3-Point Bolted Belt Safety Cover into flush spine captive-nut pockets)` }] : []),
    { qty: 1, item: `9 × 1.5 mm O-Ring (optional — NOT needed when printing 13_sump_drain_plug in TPU 95A HF Red 51200!)` }
  ];

  // Compute accurate per-filament weight breakdown using each Bambu spool's real density
  const volByPartId = new Map((validation.parts || []).map(v => [v.id, (v.signedVolumeMm3 / 1000) * (v.qty || 1)]));
  const filamentTotals = new Map();
  let estFilamentGrams = 0;
  for (const part of getPrintableParts(parts)) {
    const key = part.meta?.materialGroup || 'ABS_BLACK';
    const f = RING_SAW_FILAMENTS[key] || RING_SAW_FILAMENTS.ABS_BLACK;
    const cm3 = volByPartId.get(part.id) || 0;
    const fillFactor = key === 'TPU_95A_RED' ? 0.85 : (key === 'PETG_BASIC_WHITE' ? 0.56 : 0.52);
    const grams = cm3 * f.density * fillFactor;
    estFilamentGrams += grams;
    const cur = filamentTotals.get(key) || { spec: f, grams: 0, count: 0 };
    cur.grams += grams;
    cur.count += part.qty || 1;
    filamentTotals.set(key, cur);
  }
  estFilamentGrams = Math.round(estFilamentGrams);
  const filamentBreakdown = FILAMENT_PLATE_ORDER
    .map(k => filamentTotals.get(k))
    .filter(Boolean)
    .map(entry => ({ ...entry, grams: Math.max(1, Math.round(entry.grams)) }));

  return { hardwareBom, estFilamentGrams, filamentBreakdown, idlerDia, idlerBoltLenMm, gt2LeadBoltLenMm, pinchQty };
}

/**
 * Packs printable parts onto material-separated print plates so each plate uses ONE single Bambu filament spool!
 */
function packMaterialSeparatedPlates(parts, bedOpts) {
  const printable = getPrintableParts(parts);
  const plates = [];
  const usedIds = new Set();

  for (const matKey of FILAMENT_PLATE_ORDER) {
    const spec = RING_SAW_FILAMENTS[matKey];
    const groupParts = printable.filter(p => p.meta?.materialGroup === matKey);
    if (groupParts.length === 0) continue;
    groupParts.forEach(p => usedIds.add(p.id));
    const packed = packMultiBedLayout(groupParts, bedOpts);
    packed.plates.forEach((pl, i) => {
      const suffix = packed.plates.length > 1 ? ` ${i + 1}/${packed.plates.length}` : '';
      plates.push({
        ...pl,
        plateIndex: plates.length,
        plateLabel: `${spec.plateLabel}${suffix}`,
        plateSlug: packed.plates.length > 1 ? `${spec.plateSlug}_${i + 1}` : spec.plateSlug,
        materialGroup: matKey
      });
    });
  }

  // Fallback for any unassigned parts
  const remaining = printable.filter(p => !usedIds.has(p.id));
  if (remaining.length > 0) {
    const packed = packMultiBedLayout(remaining, bedOpts);
    packed.plates.forEach((pl, i) => {
      plates.push({
        ...pl,
        plateIndex: plates.length,
        plateLabel: `Other${packed.plates.length > 1 ? ` ${i + 1}` : ''}`,
        plateSlug: `Other_${i + 1}`
      });
    });
  }

  return {
    plates,
    plateCount: plates.length,
    allFit: plates.every(pl => pl.fitsBed),
    bedWidth: bedOpts.bedWidth,
    bedDepth: bedOpts.bedDepth,
    bedHeight: bedOpts.bedHeight
  };
}

export function buildSawBomAndReadme(params, kin, parts, packedPlates, validation, gauge, prebuiltBom = null) {
  const printable = getPrintableParts(parts);
  const { hardwareBom, estFilamentGrams, filamentBreakdown, idlerDia, idlerBoltLenMm, gt2LeadBoltLenMm, pinchQty } =
    prebuiltBom || buildSawHardwareBom(params, kin, parts, validation);
  const m = kin.metrics;

  const lines = [
    '=========================================================================',
    '  3D-PRINTABLE BELT-DRIVEN STAINED GLASS RING SAW — BUILD GUIDE & BOM',
    '=========================================================================',
    '',
    'MACHINE SUMMARY:',
    `  Overall Envelope:         ${m.overallWidthMm.toFixed(0)} × ${m.overallDepthMm.toFixed(0)} × ${m.overallHeightMm.toFixed(0)} mm (W × D × H)`,
    `  Diamond Ring Blade:       Ø${params.bladeOD.toFixed(1)} × ${params.bladeThickness.toFixed(1)} mm (100% open interior — rides on C-drive belt!)`,
    `  Lateral Blade Centering:  4-Layer Lock — ${pinchQty}× radially aligned 624ZZ pinch bearings (${kin.pinchLow.tiltDeg.toFixed(1)}° lower / ${Math.abs(kin.pinchHigh.tiltDeg).toFixed(1)}° upper tangent-tracking, ${m.unsupportedBladeSpanMm.toFixed(0)} mm free span) + ${kin.vGuideStations.length}× stepped belt-flanged plastic V-groove tires over 624ZZ (${params.vGuideRadialGap.toFixed(2)} mm guard gap, +${kin.vGuideBeltOverlap.toFixed(1)} mm belt flanges) + zero-clearance insert`,
    `  Primary C-Drive Belt:     Toothed GT2 (${kin.primaryBeltPitch} mm pitch) — fits ${Math.round(m.primaryBeltMinMm)}–${Math.round(m.primaryBeltMaxMm)} mm (now ${Math.round(m.primaryBeltLengthMm)} mm); ${m.primaryDriveWrapDeg.toFixed(0)}° wrap (~${m.primaryDriveEngagedTeeth}/${m.primaryDriveTeeth}T engaged on P_drive!), 5× ${kin.idlerBeltTeeth}T toothed idlers (single-pass, zero double-riding) + smooth P4 blade backer`,
    `  Secondary Motor GT2:      ${params.motorPulleyTeeth}T -> ${params.drivenPulleyTeeth}T (${kin.gearRatio.toFixed(2)}:1), GT2-${kin.motorBeltLengthMm}mm nominal — fits ${Math.round(m.gt2BeltTotalMinMm)}–${Math.round(m.gt2BeltTotalMaxMm)} mm (${Math.round(m.gt2BeltKnobMinMm)}–${Math.round(m.gt2BeltKnobMaxMm)} mm tool-free knob + ±${kin.gt2Tensioner.motorSlotTravel} mm motor slots; ${m.gt2MotorWrapDeg.toFixed(0)}° pinion wrap)`,
    `  Motor Dry Elevation:      +${m.motorAboveWaterMm.toFixed(1)} mm ABOVE water level (zero wet-wall shaft penetrations!)`,
    `  Usable Cutting Throat:    ${m.usableThroatDepthMm.toFixed(0)} mm open ring depth × ${m.usableThroatHeightMm.toFixed(0)} mm vertical height above table`,
    `  Est. Blade Speed:         ~${Math.round(m.bladeRpm)} RPM (~${m.bladeSurfaceMps.toFixed(1)} m/s @ ${m.motorLoadRpm} RPM motor)`,
    `  Printer Build Volume:     ${params.bedWidth} × ${params.bedDepth} × ${params.bedHeight} mm (${packedPlates.plateCount} print plate${packedPlates.plateCount === 1 ? '' : 's'} — ${packedPlates.allFit ? 'ALL PLATES FIT BED' : 'CHECK OVERFLOW'})`,
    ...packedPlates.plates.map((pl, idx) =>
      `    - Plate ${idx + 1}/${packedPlates.plateCount} [${pl.plateLabel || 'Mixed'}]: ${pl.partCount} parts (${pl.bounds.sizeX.toFixed(0)} × ${pl.bounds.sizeY.toFixed(0)} × ${pl.bounds.sizeZ.toFixed(0)} mm) [${pl.fitsBed ? 'OK' : 'OVERFLOW'}]`
    ),
    `  Watertight Mesh Check:    ${validation.allWatertight ? 'ALL PARTS 100% WATERTIGHT MANIFOLD' : 'WARNING: CHECK MANIFOLD'} (${validation.totalTriangles.toLocaleString()} tris, ~${estFilamentGrams} g total across ${filamentBreakdown.length} Bambu spools)`,
    `  Bearing Snap-Fit Profile: ${params.bearingSnapPreset} (Rigid Wheels: ${kin.mainBearingSnapLip.toFixed(2)} mm main / ${kin.miniBearingSnapLip.toFixed(2)} mm 624ZZ • TPU V-Tires: ${kin.vGuideSnapLip.toFixed(2)} mm)`,
    '',
    'ACTIVE BAMBU LAB FILAMENT SCHEDULE (MATERIAL-SEPARATED PLATES):',
    ...filamentBreakdown.map(f =>
      `  * ${f.spec.label.padEnd(32)} ~${String(f.grams).padStart(4)} g (${String(f.count).padStart(2)} parts) — ${f.spec.printTip}`
    ),
    '  * Layer Height:           0.20 mm structural / 0.16 mm for ABS gears, idlers, TPU V-tires & Board 9 Snap-Fit Gauge',
    '  * Supports:               NONE on structural/frame parts EXCEPT 01_water_sump_base.stl (Tree Supports on build plate under rear access bay ceiling) and 17a–17d flanged V-guide rollers (enable supports under the top outer belt-capture flange).',
    `  * Calibration First:      Print Board 9 (Bearing Snap-Fit Gauge) in ABS Black (40101) & TPU 95A HF (51200) plus Boards 1–8 in calibration/ before printing full plates.`,
    '',
    'MODULAR CALIBRATION BOARDS & STRUCTURAL TEST KITS (calibration/):',
    ...(gauge?.parts || []).flatMap((gp, idx) => {
      const tag = gp.meta?.boardGroup === 'structural'
        ? `T${idx + 1 - (gauge.parts.filter(x => x.meta?.boardGroup !== 'structural').length)}`
        : `B${idx + 1}`;
      const head = `  ${tag}. ${gp.filename.padEnd(44)} (${gp.bounds.sizeX.toFixed(1)} × ${gp.bounds.sizeY.toFixed(1)} × ${gp.bounds.sizeZ.toFixed(1)} mm) — ${gp.name}`;
      const rel = (gp.meta?.relatedParts || []).map(rp => `        ↳ ${rp.label}: ${rp.why}`);
      return [head, ...rel];
    }),
    '',
    '3D-PRINTED PARTS LIST (WITH ASSIGNED FILAMENT):',
    ...printable.map((p, idx) =>
      `  ${String(idx + 1).padStart(2, '0')}. [${p.qty}x] [${(p.meta?.filament || 'ABS').padEnd(28)}] ${p.filename.padEnd(36)} (${p.bounds.sizeX.toFixed(1)} × ${p.bounds.sizeY.toFixed(1)} × ${p.bounds.sizeZ.toFixed(1)} mm) — ${p.name}`
    ),
    '',
    'OFF-THE-SHELF HARDWARE BOM:',
    ...hardwareBom.map(h => `  - [${h.qty}x] ${h.item}`),
    '',
    'ASSEMBLY SEQUENCE:',
    '  1. Press 2× bearings into 03_cframe_drive_spine.stl and 1× outboard bearing into 03b_cframe_left_bridge.stl (P_drive), 1× bearing into each of the 6 belt idler pulleys (09a..09f: 5× toothed GT2 + deep-flanged smooth P4), 1× 624ZZ into each of the 4 stepped belt-flanged plastic V-groove rollers (17a..17d), 1× 624ZZ into slack-side wrap roller (19b), and 1× 624ZZ into 12c_gt2_tensioner_idler.stl.',
    '  2. Assemble BOTH adjustable tensioners into 03_cframe_drive_spine.stl:',
    '       a) Primary C-Belt Tensioner (P5): Drop an M5×65 hex bolt head into the side T-pocket of 04_upper_tensioner_block.stl (stud pointing UP), slide the block into the upper arch slot from the +X side guiding the stud through the top bridge, add an M5 washer, press an M5 hex nut into 05_tensioner_knob.stl, and spin the knob onto the stud (turn CW to pull P5 UP and tighten!).',
    `       b) Secondary GT2 Belt Tensioner: Drop an M5 hex nut into the nut pocket above the rear GT2 slot from the -X side, press an M5×${gt2LeadBoltLenMm} hex bolt head into 12b_gt2_tensioner_knob.stl and thread it down from the top, slide 12a_gt2_tensioner_block.stl in from the -X side, and mount 12d_gt2_idler_spacer.stl + 12c_gt2_tensioner_idler.stl (with 624ZZ) on the +X belt side with an M4 hex bolt + Nyloc nut (turn top knob CW to press idler DOWN into the GT2 belt!).`,
    '  3. Mount the 775 DC motor + 20T aluminum GT2 pulley onto the high-and-dry rear flange of 03_cframe_drive_spine.stl using the ±6 mm M4 coarse adjustment slots.',
    '  4. File a shallow 0.8–0.9 mm D-flat along the main drive shaft, install it through the dual bearings, and mount 07_primary_belt_drive_pulley.stl on the blade side plus 08b_driven_pulley_spacer.stl + 08_driven_gt2_pulley.stl + 08c_drive_shaft_collar.stl on the dry right side (D-flat positively locks motor torque!). Slip the GT2 secondary belt over 20T -> 60T -> under 12c idler, slide the motor coarsely if needed, then turn 12b_gt2_tensioner_knob.stl clockwise until taut.',
    kin.useIdlerBushing
      ? `  5. Insert M${Math.round(idlerDia)}×${idlerBoltLenMm} hex bolts from the +X side of 03_cframe_drive_spine.stl and stack the 6 belt idlers (P1–P4, P5 on 04_upper_tensioner_block.stl, P6) with stepped Ø${params.bearingID}→M${Math.round(idlerDia)} bushings (10a_*) + left spacers (10b_*), slack-side wrap roller W_bot (19b + 19c/19d spacers), drive left spacer (07b), and 4× flanged V-guide rollers (17a..d + 18a..h spacers) from the open -X side.`
      : `  5. Insert M${Math.round(idlerDia)}×${idlerBoltLenMm} hex bolts from the +X side of 03_cframe_drive_spine.stl and stack all 6 belt idlers (P1–P6) with right/left inner-race spacers, slack-side wrap roller W_bot (19b + 19c/19d), drive left spacer (07b), and 4× flanged V-guide rollers (17a..d + 18a..h) from the open -X side.`,
    '  6. Back off 05_tensioner_knob.stl so P5 drops down, slip the primary C-drive belt onto its single-pass path (inner blade arc across P1 -> P4 -> P6; outer return P6 -> P5 -> long straight tight run -> P_drive -> over slack roller W_bot -> P3 -> P2 -> P1) and nest the diamond ring blade into the belt groove.',
    '  7. Slide 03b_cframe_left_bridge.stl onto the protruding M4×30 bolts and drive shaft from -X, tighten Nyloc nuts, and tension the C-belt via 05_tensioner_knob.stl. Drop 3× standard M4 hex nuts straight DOWN from the top deck into the 3 captive anti-rotation nut drop slots in 01_water_sump_base.stl, then drop the entire assembled C-frame straight DOWN into the 32 mm deep rear mortise slots (with its bottom belly simultaneously seating into the 7.5 mm sump floor cradle rails under P2!). Insert the 3× horizontal M4 cross-bolts from the right exterior wall of the base straight through the monolithic base walls and C-frame tenons into the captive nuts and tighten — zero underside access needed to mount or remove the C-frame! Reach into the bottom-open rear-left access bay to seat 2× M4 hex nuts for 11_motor_rear_cradle.stl and clamp the motor tail with 11b_motor_clamp_strap.stl!',
    '  8. Mount 2× 624ZZ pinch bearings onto 14_under_table_pinch_bridge.stl, drop the bridge flush into the sump top-rim saddle notches, and slide the right slotted bearing to ~0.1 mm clearance from the blade face before tightening.',
    '  9. Attach 06_front_splash_guard.stl above the belt path using two M4×20 bolts into the spine\'s captive +X hex-nut pockets, bolt 12_upper_belt_cover.stl cleanly onto the spine via its 3 full-depth corner bosses (both amber tensioner knobs remain 100% accessible!), and install the reinforced adjustable upper stabilizer (15a + 15b + 15c).',
    ' 10. Push 13_sump_drain_plug.stl down from ABOVE into the open front-left sump drain port (flush above Z=0!), slide 02_removable_worktable.stl onto the corbelled support wings, drop 16_worktable_throat_insert.stl into the 45° beveled seat from ABOVE, fill with water, spin by hand to verify smooth zero-drag tracking, and test at low RPM!',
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

  const printableParts = getPrintableParts(parts);
  const validation = validateAssemblyManifold(parts);
  const bomData = buildSawHardwareBom(params, kin, parts, validation);

  // Lazy memoized builders for calibration gauges/tests, multi-plate packing, and README text
  // so parameter tweaks in Assembled/Exploded/Part modes stay near-instant!
  let _gauge = null;
  let _packedPlates = null;
  let _readmeText = null;

  const getGauge = () => {
    if (!_gauge) {
      _gauge = buildToleranceGauge(params, kin);
      const gaugeValidation = validateAssemblyManifold(_gauge.parts);
      if (!gaugeValidation.allWatertight) {
        validation.allWatertight = false;
        const bad = gaugeValidation.parts.filter(p => !p.watertight).map(p => p.id).join(', ');
        kin.warnings.push(`Calibration gauge manifold check failed: ${bad}`);
      }
    }
    return _gauge;
  };

  const getPackedPlates = () => {
    if (!_packedPlates) {
      _packedPlates = packMaterialSeparatedPlates(parts, {
        bedWidth: params.bedWidth,
        bedDepth: params.bedDepth,
        bedHeight: params.bedHeight,
        gap: 5.5
      });
    }
    return _packedPlates;
  };

  const getReadmeText = () => {
    if (_readmeText === null) {
      _readmeText = buildSawBomAndReadme(
        params,
        kin,
        parts,
        getPackedPlates(),
        validation,
        getGauge(),
        bomData
      ).readmeText;
    }
    return _readmeText;
  };

  return {
    params,
    kin,
    parts,
    printableParts,
    validation,
    hardwareBom: bomData.hardwareBom,
    estFilamentGrams: bomData.estFilamentGrams,
    filamentBreakdown: bomData.filamentBreakdown,
    gaugeMeta: {
      count: 15,
      hasTests: true,
      summary: '9 standalone tolerance boards (incl. Bearing Snap-Fit) + 6 structural test kits'
    },
    get gauge() { return getGauge(); },
    get packedPlates() { return getPackedPlates(); },
    get packedBed() { return getPackedPlates().plates[0] || null; },
    get readmeText() { return getReadmeText(); },
    createWaterOverlay: () => createWaterOverlay(kin)
  };
}
