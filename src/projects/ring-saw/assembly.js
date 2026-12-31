/**
 * Master Parametric Stained Glass Ring Saw Kinematics Solver & Assembly Composer.
 *
 * True Belt-Driven Ring Saw Kinematics (Flipped GT2 C-Loop Architecture — 1140mm GT2 6mm×2mm):
 *   - The diamond ring blade has a 100% OPEN interior (zero internal drive rollers!).
 *   - The primary C-drive belt (1140mm GT2 6mm×2mm pitch) is FLIPPED inside-out so the
 *     blade rides in a center slit on the TOOTHED exterior face of the closed C-loop, while the
 *     SMOOTH fiberglass backing faces the inside of the C-loop!
 *   - Because the belt is flipped:
 *       * ALL 8 interior C-loop idlers (P1–P6 + rear omega wrap idlers P7 & P8) are SMOOTH flanged rollers!
 *       * The rear high-and-dry Primary Drive Gear (P_drive, 50T GT2) sits OUTSIDE the C-loop (CCW wrap)
 *         between smooth omega-wrap idlers P7 & P8, achieving ~205° (~28 teeth!) of positive GT2 engagement!
 *   - Belt path:
 *       Inner C-arc (toothed+slitted face cradling blade ~277°): P1 -> P4 (smooth backer) -> P6
 *       Outer return (smooth back on interior idlers, toothed face into exterior P_drive):
 *         P6 -> P5 (upper 36 mm vertical tensioner) -> P7 (upper-rear wrap) -> P_drive (CCW ~205° toothed!)
 *         -> P8 (lower-rear wrap) -> P3 -> P2 -> P1!
 *   - Power is supplied high and dry at the back (+115+ mm above waterline!) from a 775 DC motor
 *     via a 20T->60T GT2 secondary belt reduction on the dry right side of the unified C-Frame spine.
 */

import * as THREE from 'three';
import { validateParams, VERIFIED_FASTENERS } from './params.js';
import { buildHousingBase } from './parts/housing-base.js';
import { buildMotorMount } from './parts/motor-mount.js';
import { buildThroatArm } from './parts/throat-arm.js';
import { buildBladeAndRollers } from './parts/blade-and-rollers.js';
import { buildBladeGuides } from './parts/blade-guides.js';
import { buildElectronicsBay } from './parts/electronics-bay.js';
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
 * Unified exact tangent normal between ANY two pulleys A -> B along the outer return sequence.
 * Each pulley carries `rp` (pitch-line radius) and `dir` ('CW' for interior smooth idler, 'CCW' for exterior toothed gear).
 * Returns unit normal angle `n` pointing strictly from the SMOOTH interior side -> TOOTHED exterior side,
 * plus exact straight pitch-line tangent length `len`.
 */
function beltTangentNormal(A, B) {
  const sA = A.dir === 'CCW' ? -1 : 1;
  const sB = B.dir === 'CCW' ? -1 : 1;
  const dy = B.y - A.y;
  const dz = B.z - A.z;
  const d = Math.hypot(dy, dz) || 1;
  const phi = Math.atan2(dz, dy);
  const cosVal = Math.max(-0.99, Math.min(0.99, (sA * A.rp - sB * B.rp) / d));
  const radDiff = sA * A.rp - sB * B.rp;
  return {
    n: phi + Math.acos(cosVal),
    len: Math.sqrt(Math.max(1e-4, d * d - radDiff * radDiff))
  };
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
 * Adds crisp GT2 timing-belt teeth protruding OUTWARD along the closed EXTERIOR contour of the
 * flipped primary C-belt (the side carrying both the GT2 teeth and the center blade slit!).
 * Input `rawLoop` is oriented to CCW (positive signed area) so its right-hand normal (+ty, -tx)
 * points strictly OUTWARD toward the blade rim and exterior toothed drive gear (P_drive).
 */
function buildToothedOuterBeltLoop(rawLoop, pitch = 2.0, toothDepth = 0.72) {
  if (!rawLoop || rawLoop.length < 6) return rawLoop;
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
      // Right-hand normal of CCW outer boundary points strictly OUTWARD (toothed exterior side!)
      nx: ty,
      ny: -tx
    };
  };

  // Emit 4 points per GT2 tooth: valley -> rising flank -> tooth crest -> falling flank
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
 * Generates exact closed C-shaped FLIPPED GT2 Primary Drive Belt 2D contours (in Y-Z blade plane):
 *   - EXTERIOR face (outerLoop): TOOTHED (2 mm GT2 pitch) + center blade slit!
 *       * Hugs the diamond ring blade CCW from P1 -> P4 (smooth backer) -> P6
 *       * Meshes positively with EXTERIOR toothed P_drive (CCW wrap ~205° / ~29 teeth!)
 *   - INTERIOR face (innerLoop): 100% SMOOTH fiberglass backing!
 *       * Rolls silently across ALL 8 interior smooth flanged idlers:
 *         P6 -> P5 (tensioner) -> P7 (upper-rear omega wrap) -> [P_drive CCW] -> P8 (lower-rear omega wrap) -> P3 -> P2 -> P1!
 */
function solvePrimaryCBeltLoop(outerSeq, p1, p6, bladeCenterZ, rpBlade, offSmooth, offToothRoot, toothHeight = 0.72, beltPitch = 2.0) {
  const sampleArc = (arr, cy, cz, rad, a0, a1, steps) => {
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (i / steps) * (a1 - a0);
      arr.push({ x: cy + Math.cos(a) * rad, y: cz + Math.sin(a) * rad });
    }
  };

  // Precompute all exact pitch-line tangents along outerSeq = [P6, P5, P7, P_drive, P8, P3, P2, P1]
  const tangents = [];
  let straightLen = 0;
  for (let i = 0; i < outerSeq.length - 1; i++) {
    const t = beltTangentNormal(outerSeq[i], outerSeq[i + 1]);
    tangents.push(t);
    straightLen += t.len;
  }

  // Exact pitch-line perimeter & per-pulley wrap angles
  let perimeterMm = (p6.theta - p1.theta) * rpBlade + straightLen;
  const wrapsDeg = {};
  for (let i = 0; i < outerSeq.length; i++) {
    const P = outerSeq[i];
    const isCCW = P.dir === 'CCW';
    const nIn = i === 0 ? (p6.theta + Math.PI) : tangents[i - 1].n;
    const nOut = i === outerSeq.length - 1 ? (p1.theta + Math.PI) : tangents[i].n;
    const aIn = isCCW ? (nIn + Math.PI) : nIn;
    const aOut = isCCW ? (nOut + Math.PI) : nOut;
    const sweep = isCCW ? ccwSweep(aIn, aOut) : Math.abs(cwSweep(aIn, aOut));
    perimeterMm += sweep * P.rp;
    wrapsDeg[P.id] = (sweep * 180) / Math.PI;
  }

  // Parallel offset curve generator: `off` is signed distance from pitch line (+ toward exterior/toothed face, - toward smooth back)
  const buildOffsetLoop = (off) => {
    const pts = [];
    // 1. Inner C-arc hugging diamond ring blade CCW from P1.theta -> P6.theta (exterior/toothed face is INWARD toward blade!)
    const rArc = rpBlade - off;
    const arcSteps = 72;
    for (let i = 0; i <= arcSteps; i++) {
      const a = p1.theta + (i / arcSteps) * (p6.theta - p1.theta);
      pts.push({ x: Math.cos(a) * rArc, y: bladeCenterZ + Math.sin(a) * rArc });
    }

    // 2. Outer return sequence around every CW smooth idler and CCW exterior toothed P_drive!
    for (let i = 0; i < outerSeq.length; i++) {
      const P = outerSeq[i];
      const isCCW = P.dir === 'CCW';
      const s = isCCW ? -1 : 1;
      const rad = Math.max(1.0, P.rp + s * off);
      const nIn = i === 0 ? (p6.theta + Math.PI) : tangents[i - 1].n;
      const nOut = i === outerSeq.length - 1 ? (p1.theta + Math.PI) : tangents[i].n;
      const aIn = isCCW ? (nIn + Math.PI) : nIn;
      const aOut = isCCW ? (nOut + Math.PI) : nOut;
      const sweep = isCCW ? ccwSweep(aIn, aOut) : cwSweep(aIn, aOut);
      const segs = isCCW ? 28 : Math.max(10, Math.min(20, Math.ceil((Math.abs(sweep) * 180 / Math.PI) / 10)));
      sampleArc(pts, P.y, P.z, rad, aIn, aIn + sweep, segs);
    }

    return pts;
  };

  const innerLoop = buildOffsetLoop(offSmooth);          // Smooth interior belt back
  const outerLoop = buildOffsetLoop(offToothRoot);       // Tooth-root / blade-slit-root exterior contour
  const outerToothedLoop = buildToothedOuterBeltLoop(outerLoop, beltPitch, toothHeight);

  // Also expose exact exit tangent segment from P8 (botRear) -> P3 for sump wall clearance calculation!
  const p8Idx = outerSeq.findIndex(p => p.id === 'belt_idler_p8');
  const p3Idx = outerSeq.findIndex(p => p.id === 'belt_idler_p3');
  let botRearExitSeg = null;
  if (p8Idx >= 0 && p3Idx === p8Idx + 1) {
    const A = outerSeq[p8Idx];
    const B = outerSeq[p3Idx];
    const n = tangents[p8Idx].n;
    const rA = A.rp + offToothRoot + toothHeight;
    const rB = B.rp + offToothRoot + toothHeight;
    botRearExitSeg = {
      ay: A.y + rA * Math.cos(n),
      az: A.z + rA * Math.sin(n),
      by: B.y + rB * Math.cos(n),
      bz: B.z + rB * Math.sin(n)
    };
  }

  return {
    outerLoop,
    outerToothedLoop,
    innerLoop,
    toothHeight,
    perimeterMm,
    wrapDeg: ((p6.theta - p1.theta) * 180) / Math.PI,
    driveWrapDeg: wrapsDeg.primary_belt_drive_pulley || 0,
    p5WrapDeg: wrapsDeg.belt_idler_p5 || 0,
    wrapsDeg,
    botRearExitSeg
  };
}

/**
 * Generates exact closed 2D outer & inner contours (in Y-Z blade plane) and pitch-line length
 * for the Secondary GT2 Motor Timing Belt with a top-mounted backside idler tensioner (P_gt2).
 * Driven pulley (r1) sits at (y1, z1); motor pulley (r2) sits at (y2, z2) at arbitrary elevation;
 * backside idler (rI) sits at (yI, zI).
 */
function solveSecondaryGT2BeltLoop(y1, z1, y2, z2, r1, r2, yI, zI, rI, beltT = 1.4) {
  const dy12 = y2 - y1;
  const dz12 = z2 - z1;
  const C = Math.max(1.0, Math.hypot(dy12, dz12));
  const phi = Math.atan2(dz12, dy12);
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const sinA = Math.max(-0.95, Math.min(0.95, (r1 - r2) / C));
  const cosA = Math.sqrt(Math.max(1e-6, 1 - sinA * sinA));
  const alpha = Math.asin(sinA);
  const rIeff = rI + beltT * 0.5;

  const dxWorld = yI - y1;
  const dzWorld = zI - z1;
  // Rotate idler center into belt-axis local frame (P1 at (0,0), P2 at (C,0))
  const uI = dxWorld * cosPhi + dzWorld * sinPhi;
  const vI = -dxWorld * sinPhi + dzWorld * cosPhi;
  const distToTopLine = (uI * sinA + vI * cosA) - r1;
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
  const d1 = Math.hypot(dxWorld, dzWorld);
  const d2 = Math.hypot(y2 - yI, z2 - zI);
  const canEngage =
    penetrationMm > 0.08 &&
    d1 > r1 + rIeff + 0.15 &&
    d2 > r2 + rIeff + 0.15;

  const beltAngleDeg = (phi * 180) / Math.PI;

  if (!canEngage) {
    const a1Top = phi + Math.PI * 0.5 - alpha;
    const a1Bot = phi - Math.PI * 0.5 + alpha;
    const a2Bot = a1Bot;
    const a2Top = a1Top;

    const buildStraight = (offset) => {
      const pts = [];
      sampleArcCCW(pts, y1, z1, r1 + offset, a1Top, a1Bot, 24);
      sampleArcCCW(pts, y2, z2, r2 + offset, a2Bot, a2Top, 24);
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
      motorWrapDeg,
      beltAngleDeg
    };
  }

  // Engaged: exact crossed tangents P_drive -> P_gt2 (above P_drive, below P_gt2) and P_gt2 -> Motor (below P_gt2, above Motor)
  const a1Bot = phi - Math.PI * 0.5 + alpha;
  const a2Bot = a1Bot;

  const phi1 = Math.atan2(dzWorld, dxWorld);
  const beta1 = Math.acos(Math.max(-0.999, Math.min(0.999, (r1 + rIeff) / d1)));
  const a1Top = phi1 + beta1;
  const aI_left = a1Top + Math.PI;
  const seg1I = Math.sqrt(Math.max(1e-4, d1 * d1 - (r1 + rIeff) * (r1 + rIeff)));

  const phi2 = Math.atan2(z2 - zI, y2 - yI);
  const beta2 = Math.acos(Math.max(-0.999, Math.min(0.999, (r2 + rIeff) / d2)));
  const aI_right = phi2 - beta2;
  const a2Top = aI_right + Math.PI;
  const segI2 = Math.sqrt(Math.max(1e-4, d2 * d2 - (r2 + rIeff) * (r2 + rIeff)));

  // Parallel offset property: (r1 + off) + (rIeff - off) === r1 + rIeff (constant tangent angles for outer & inner!)
  // Walk CCW around the enclosed belt loop:
  //   1. Driven pulley (y1, z1): CCW from a1Top around left to a1Bot
  //   2. Bottom straight tangent -> Motor pulley (y2, z2): CCW from a2Bot around right to a2Top
  //   3. Upper-right tangent -> Backside idler (yI, zI): CW under idler from aI_right back to aI_left!
  const buildDeflected = (offset) => {
    const pts = [];
    sampleArcCCW(pts, y1, z1, r1 + offset, a1Top, a1Bot, 24);
    sampleArcCCW(pts, y2, z2, r2 + offset, a2Bot, a2Top, 22);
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
    motorWrapDeg: (wrap2 * 180) / Math.PI,
    beltAngleDeg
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
  const primaryBeltPitch = 2.0; // Standard 2.0 mm GT2 pitch (MECCANIXITY 1220mm GT-2 6mm×2mm belt, flipped!)
  const primaryBeltToothDepth = Math.min(0.75, primaryBeltT * 0.50); // Standard GT2 0.75 mm tooth height (also forms blade slit cheeks!)
  const beltBackingT = Math.max(0.55, primaryBeltT - primaryBeltToothDepth); // Smooth fiberglass backing thickness (~0.75 mm)
  const beltPitchFromBack = Math.max(0.25, beltBackingT - 0.254); // Distance from smooth back to GT2 tensile cord pitch line (~0.50 mm)
  const beltOffSmooth = -beltPitchFromBack; // Signed offset from pitch line to smooth interior face
  const beltOffToothRoot = beltBackingT - beltPitchFromBack; // Signed offset from pitch line to tooth/slit root (+0.254 mm)
  const beltGrooveLipDepth = Math.min(primaryBeltToothDepth, bladeRadialHeight * 0.42);
  const rBeltIn = bladeR + beltBackingT; // Smooth back face radius along the inner blade-hugging C-arc
  const rpBlade = bladeR + beltOffToothRoot; // Pitch-line radius along the inner blade-hugging C-arc

  // Pulley radii (all centered on X = 0 blade plane!):
  //   - Because the belt is FLIPPED (toothed+slitted face on EXTERIOR, smooth back on INTERIOR):
  //     * P_drive sits OUTSIDE the C-loop (CCW wrap) and is TOOTHED GT2 (meshing with the belt's toothed outer face!)
  //     * ALL 8 interior C-loop idlers (P1–P6 + rear omega-wrap idlers P7 & P8) sit INSIDE the C-loop (CW wrap)
  //       and are 100% SMOOTH flanged rollers riding silently on the smooth fiberglass belt back!
  const driveBeltTeeth = Math.max(36, Math.round((p.driveWheelOD * Math.PI) / primaryBeltPitch));
  const driveBeltPulleyR = (driveBeltTeeth * primaryBeltPitch) / (Math.PI * 2); // Pitch radius of exterior toothed P_drive
  const driveBeltFlangeR = driveBeltPulleyR - 0.254 + 2.2;

  const idlerBeltTeeth = 0; // All interior C-belt idlers are now SMOOTH (rolling on smooth belt back!)
  const idlerBeltPulleyR = p.idlerWheelOD * 0.5; // Smooth groove radius contacting the smooth back of the GT2 belt
  const idlerBeltPitchR = idlerBeltPulleyR + beltPitchFromBack; // Pitch-line radius of belt wrapping CW on smooth idler
  const idlerBeltFlangeR = idlerBeltPulleyR + primaryBeltT + 1.1; // Retention flanges cleanly clear toothed tips
  const p5BeltPulleyR = p.p5IdlerOD * 0.5; // Independent P5 upper tensioner groove radius
  const p5BeltPitchR = p5BeltPulleyR + beltPitchFromBack;
  const p5BeltFlangeR = p5BeltPulleyR + primaryBeltT + 1.1;
  // Compact splash-guard return smooth idler (P6): uses on-hand caliper-verified 624ZZ (4×13×5 mm) bearing when
  // p6IdlerOD < main bearingOD + 3.8 mm -> shrinks P6 flange OD from Ø31.8 mm down to Ø21.8 mm (-10 mm!) for open sightline!
  const p6Uses624ZZ = (p.p6IdlerOD < p.bearingOD + 3.8);
  const p6BearingName = p6Uses624ZZ ? '624ZZ' : p.bearingName;
  const p6BearingOD = p6Uses624ZZ ? 13.0 : p.bearingOD;
  const p6BearingID = p6Uses624ZZ ? 4.0 : p.bearingID;
  const p6BearingW = p6Uses624ZZ ? 5.0 : p.bearingWidth;
  const p6BeltPulleyR = p.p6IdlerOD * 0.5;
  const p6BeltPitchR = p6BeltPulleyR + beltPitchFromBack;
  const p6BeltFlangeR = Number((p6BeltPulleyR + primaryBeltT + 0.40).toFixed(2)); // Exact symmetric 90° flange radius (10.90 mm @ Ø18.0 mm!)
  const rOrbitP6 = rBeltIn + p6BeltPulleyR; // 82.775 mm @ Ø18.0 mm P6 (5.0 mm closer to blade than Ø28 mm!)
  const p4FlangeR = idlerBeltFlangeR; // P4 also rolls on the smooth belt back!
  // Support-free 45° top-flange pulley geometry (zero drooping circular overhangs on all 11 printed pulleys!)
  const beltPulleyWidth = Math.max(primaryBeltW + 5.2, p.bearingWidth + 4.0);
  const idlerFlangeBot = 1.5;
  const idlerTopRim = 0.50;
  const idlerTopBevel = Math.max(1.2, Number((idlerBeltFlangeR - idlerBeltPulleyR + 0.04).toFixed(2)));
  const idlerFlatTrackW = Math.max(primaryBeltW + 0.30, beltPulleyWidth - idlerFlangeBot - 0.15 - idlerTopBevel - idlerTopRim);
  const idlerBeltCenterZ = idlerFlangeBot + 0.15 + idlerFlatTrackW * 0.5;
  const driveFlangeBot = 1.6;
  const driveBeltSlotW = Math.max(primaryBeltW + 0.6, 6.6);
  const driveTopBevel = Math.max(1.2, driveBeltFlangeR - (driveBeltPulleyR - 0.254));
  const driveTopRim = 0.60;
  const drivePulleyBodyW = driveFlangeBot + driveBeltSlotW + driveTopBevel + driveTopRim;
  const driveBeltCenterZ = driveFlangeBot + driveBeltSlotW * 0.5;

  // Orbit radii — guarantee ZERO double-riding on any pulley:
  //   - P1, P6 (turnarounds): rOrbitIdler (single ~200 deg U-turn from blade to outer return)
  //   - P4 (rear blade-backing): rOrbitBacker (rolls silently on the smooth back of the inner blade-hugging belt!)
  //   - P2, P3, P5Base (outer return): rOrbitReturn (flanges clear inner blade-arc belt & curved guide rail by >= 4.5 mm!)
  const rOrbitIdler = rBeltIn + idlerBeltPulleyR;
  const rOrbitBacker = rBeltIn + idlerBeltPulleyR;
  const rOrbitReturn = rBeltIn + idlerBeltFlangeR + 4.5;
  const rOrbitDrive = rBeltIn + driveBeltPulleyR;

  // 2. Vertical datum: 10.5 mm solid waterproof sump floor (houses 1.5 mm leak-proof chute floor +
  //    4.0 mm bridged side-exit drain chute + 5.0 mm laser-round Ø10.0 mm vertical TPU plug bore!)
  //    and guarantees bottom outer belt return around P2 clears sump floor by >= 6 mm!
  const baseFloorZ = 10.5;
  const bottomBeltClearance = 6.0;
  const bladeCenterZ = baseFloorZ + bottomBeltClearance + (rOrbitReturn + idlerBeltPulleyR + primaryBeltT);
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

  // 3b. Lateral Blade-Centering Hardware Specs (4x 624ZZ Pinch Bearings + 4x TPU V-Groove Guides)
  const fM3 = VERIFIED_FASTENERS[3];
  const fM4 = VERIFIED_FASTENERS[4];
  const fM5 = VERIFIED_FASTENERS[5];
  const mainBearingSafeLandR = Math.min(p.bearingInnerRaceOD * 0.5 - 0.22, p.bearingOD * 0.5 - 1.8); // <= Ø11.30 mm on Ø11.75 mm 608-2RS inner land!
  const miniBearingSafeLandR = Math.min(p.miniBearingInnerRaceOD * 0.5 - 0.12, 6.5 - 1.5);          // <= Ø5.86 mm on Ø6.10 mm 624ZZ inner land!
  const pinchBearingOD = 13.0;
  const pinchBearingR = pinchBearingOD * 0.5; // 6.5 mm
  const pinchBearingID = 4.0;
  const pinchBearingW = 5.0;
  // Thin snap-on TPU 95A bearing tire/case over all 624ZZ lateral pinch bearings (zero metal-on-diamond blade contact!)
  // Uses decoupled `tpuBearingFitClearance` & `tpuSnapLip`; leaves frozen 03/03b/01/01b & all ABS fits 100% untouched!
  const pinchTireWall = p.pinchTireWall >= 0.45 ? Number(p.pinchTireWall.toFixed(2)) : 0;
  const hasPinchTpuTire = pinchTireWall > 0;
  const pinchOuterR = Number((pinchBearingR + pinchTireWall).toFixed(3)); // 7.500 mm (Ø15.00 mm) @ 1.00 mm wall!
  const pinchAxisX = bladeThickness * 0.5 + p.bladeGuideClearance + pinchOuterR;
  const pinchTirePocketR = Number((pinchBearingOD * 0.5 + (p.tpuBearingFitClearance ?? 0.0)).toFixed(4));
  const pinchTireFloorH = 0.48; // 3 exact 0.16 mm layers on rear (Nyloc) side -> shields bearing & clears worktable underside!
  const pinchTireSeatClear = 0.04;
  const pinchTireSnapLip = (hasPinchTpuTire && p.tpuSnapLip > 0.01)
    ? Number(Math.min(p.tpuSnapLip, 0.42).toFixed(3))
    : 0;
  const pinchTireSnapRampH = pinchTireSnapLip > 0.01 ? Number(Math.max(0.46, pinchTireSnapLip * 1.12).toFixed(3)) : 0; // <= 41.8°!
  const pinchTireSnapCrestH = pinchTireSnapLip > 0.01 ? 0.20 : 0;
  const pinchTireSnapEntryH = pinchTireSnapLip > 0.01 ? Number(Math.max(0.36, pinchTireSnapLip * 0.90).toFixed(3)) : 0;
  const pinchTireSnapTotalH = Number((pinchTireSnapRampH + pinchTireSnapCrestH + pinchTireSnapEntryH).toFixed(3));
  const pinchTireWidth = Number((pinchTireFloorH + pinchBearingW + (pinchTireSnapLip > 0.01 ? (pinchTireSeatClear + pinchTireSnapTotalH) : 0.20)).toFixed(3)); // 6.55 mm @ 0.42 mm snap lip (+0.33 mm clear of 14/15b plate!)
  const pinchTirePocketDepth = Number((pinchTireWidth - pinchTireFloorH).toFixed(3));
  const pinchTireSnapMetrics = pinchTireSnapLip > 0.01
    ? {
        active: true,
        lip: pinchTireSnapLip,
        lipR: Number((pinchTirePocketR - pinchTireSnapLip).toFixed(4)),
        entryR: Number(Math.min(pinchOuterR - 0.35, pinchTirePocketR + 0.05).toFixed(4)),
        entryFlare: 0.05,
        rampH: pinchTireSnapRampH,
        crestH: pinchTireSnapCrestH,
        entryH: pinchTireSnapEntryH,
        totalH: pinchTireSnapTotalH
      }
    : { active: false, lip: 0, lipR: pinchTirePocketR, entryR: pinchTirePocketR, entryFlare: 0, rampH: 0, crestH: 0, entryH: 0, totalH: 0 };
  const pinchTire = {
    enabled: hasPinchTpuTire,
    wall: pinchTireWall,
    outerR: pinchOuterR,
    od: Number((pinchOuterR * 2).toFixed(2)),
    width: pinchTireWidth,
    floorH: pinchTireFloorH,
    boreR: 4.20, // Ø8.40 mm clears Ø5.86 mm front boss AND Ø7.86 mm rear M4 Nyloc nut corners!
    bearingPocketR: pinchTirePocketR,
    pocketDepth: pinchTirePocketDepth,
    chamfer: Number(Math.min(0.25, Math.max(0.12, pinchTireWall * 0.26)).toFixed(2)),
    snapMetrics: pinchTireSnapMetrics
  };
  const m4HoleR = 2.0 + p.boltClearance;
  const m3HoleR = 1.5 + p.boltClearance;
  const m4HexAF = Math.max(fM4.hexAF, fM4.nutAF) + 0.35; // 7.35 mm fits both 6.9 mm M4 hex heads & 7.0 mm M4 hex nuts anti-rotation!
  const m4BoltHexAF = fM4.hexAF + 0.35;                  // 7.25 mm crisp anti-rotation pocket for 6.9 mm M4 hex bolt heads!
  const m5HexAF = Math.max(fM5.hexAF, fM5.nutAF) + 0.35; // 8.35 mm fits 8.0 mm M5 hex heads & nuts!
  const m3HexAF = Math.max(fM3.hexAF, fM3.nutAF) + 0.35; // 5.85 mm fits 5.5 mm M3 hex nuts!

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

  // 4. Eight Smooth Flanged Interior C-Belt Idlers (P1–P6 + Rear Omega-Wrap Idlers P7 & P8 — ALL smooth,
  //    rolling on the smooth interior fiberglass backing of the flipped GT2 belt!)
  //    + High-and-Dry Rear EXTERIOR Toothed Main Drive Gear (P_drive, CCW ~205° wrap / ~29 teeth engaged!).
  //    P1: Lower-Front Entry Turnaround Smooth Idler — lowered cleanly beneath Under-Table Pinch-Bearing Bridge!
  const maxP1Z = pinchLowBottomZ - idlerBeltFlangeR - 3.2;
  const sinP1 = Math.max(-0.68, Math.min(-0.38, (maxP1Z - bladeCenterZ) / rOrbitIdler));
  const thetaP1 = -Math.PI - Math.asin(sinP1); // ~ -149 deg (clears under-table pinch bridge!)

  const thetaP2 = (-96 * Math.PI) / 180;   // Bottom sump outer-return smooth idler (clear of inner blade arc!)
  const thetaP3 = (-38 * Math.PI) / 180;   // Lower-rear outer-return smooth idler (clear of inner blade arc!)
  const thetaP4 = (8 * Math.PI) / 180;     // Rear blade-support smooth idler (directly opposes horizontal cutting load!)

  // High-Visibility Low-Profile C-Frame Throat & Primary Belt Layout (3 selectable profiles — ZERO P9 idler!):
  //   - 'open-visibility' (DEFAULT, GT2-1120mm): Compact 624ZZ P6 (Ø18 mm) pushed back to 124° with compact low-profile
  //       cframeTopZ = 274 mm (-45 mm shorter!), >95° unobstructed top-down sightline to blade, 8 clean smooth idlers (P1–P8,
  //       leaving 1× spare 608-2RS!), and 100% drop-in compatibility with frozen 01b & 01!
  //   - 'low-stabilized' (GT2-1140mm): Balanced mid-throat compact 624ZZ P6 @ 136°, low-profile cframeTopZ = 272 mm, 01b frozen!
  //   - 'tall-1140' (Legacy GT2-1140mm): Open-view 124° compact P6 with legacy P_drive offset.
  const isLegacy1140 = p.throatPreset === 'tall-1140';
  const isMidThroat = p.throatPreset === 'low-stabilized';
  const isOpenVis = !isLegacy1140 && !isMidThroat;
  const useP9Crown = false;
  const thetaP5 = ((isLegacy1140 ? 74 : 84) * Math.PI) / 180;
  const thetaP6 = ((isMidThroat ? 136 : (isLegacy1140 ? 124 : 132)) * Math.PI) / 180;

  // Pre-compute curved belt guide rail outer radius so tucked P_drive & frozen 03/03b arch bolt/key pattern NEVER move!
  // Only `railSeatR` (and backing wall thickness `railBackT = railOuterR - railSeatR`) responds to `archBeltBackClearance`.
  const railBaselineBeltGap = 0.30; // Frozen baseline radial gap anchoring railOuterR, bolt circle L1–L3/U1–U2 & arc keys on 03!
  const railBaselineBackT = 2.60;   // Frozen baseline backing wall thickness
  const railOuterR = Number((rBeltIn + railBaselineBeltGap + railBaselineBackT).toFixed(3)); // Fixed outer arch envelope (76.675 mm)
  const railBeltGap = Number(p.archBeltBackClearance.toFixed(3)); // Adjustable radial clearance to smooth belt back (default 0.30 mm)
  const railSideGap = 0.30; // Per-side lateral clearance to primary C-belt cheeks
  const railSlotHalfX = primaryBeltW * 0.5 + railSideGap; // ±3.30 mm (6.60 mm seamless channel)
  const railSeatR = Number((rBeltIn + railBeltGap).toFixed(3)); // Inner radial backing surface (tighter = thicker backing wall!)
  const railBackT = Number((railOuterR - railSeatR).toFixed(3)); // Effective curved backing wall thickness (default 2.60 mm)

  const makePulleyStation = (id, name, theta, rOrbit, rGroove, rPitch, rFlange, role) => ({
    id,
    name,
    role,
    toothed: false,
    dir: 'CW',
    teeth: 0,
    pitch: primaryBeltPitch,
    theta,
    rOrbit,
    r: rGroove,
    rp: rPitch,
    rFlange,
    y: Math.cos(theta) * rOrbit,
    z: bladeCenterZ + Math.sin(theta) * rOrbit
  });

  const p1 = makePulleyStation('belt_idler_p1', 'Lower-Front Entry Smooth Idler (P1)', thetaP1, rOrbitIdler, idlerBeltPulleyR, idlerBeltPitchR, idlerBeltFlangeR, 'idler');
  const p2 = makePulleyStation('belt_idler_p2', 'Bottom Sump Return Smooth Idler (P2)', thetaP2, rOrbitReturn, idlerBeltPulleyR, idlerBeltPitchR, idlerBeltFlangeR, 'idler');
  const p3 = makePulleyStation('belt_idler_p3', 'Lower-Rear Return Smooth Idler (P3)', thetaP3, rOrbitReturn, idlerBeltPulleyR, idlerBeltPitchR, idlerBeltFlangeR, 'idler');
  const p4 = makePulleyStation('belt_idler_p4', 'Rear Blade-Support Smooth Idler (P4)', thetaP4, rOrbitBacker, idlerBeltPulleyR, idlerBeltPitchR, p4FlangeR, 'idler');
  const p5BaseRaw = makePulleyStation('belt_idler_p5', 'Upper Tensioner Smooth Idler (P5)', thetaP5, rOrbitReturn, p5BeltPulleyR, p5BeltPitchR, p5BeltFlangeR, 'tensioner');
  const p5Base = isLegacy1140
    ? p5BaseRaw
    : {
        ...p5BaseRaw,
        y: Number(((isMidThroat ? 16.0 : 20.0) * (bladeR / 73.025)).toFixed(3))
      };
  const p6 = {
    ...makePulleyStation('belt_idler_p6', `Compact Splash-Guard Return Smooth Idler (P6, ${p6BearingName})`, thetaP6, rOrbitP6, p6BeltPulleyR, p6BeltPitchR, p6BeltFlangeR, 'idler'),
    uses624ZZ: p6Uses624ZZ,
    bearingName: p6BearingName,
    bearingOD: p6BearingOD,
    bearingID: p6BearingID,
    bearingW: p6BearingW
  };

  // High-and-Dry Rear EXTERIOR Toothed Main Drive Gear (P_drive, CCW wrap) framed by
  // Twin Smooth Interior Omega-Wrap Idlers (P7 upper-rear, P8 lower-rear)!
  // Keeps P_drive, P7, and P8 identical to the frozen 01b baseline on 1220 mm presets so 01b & 01 stay 100% unchanged!
  let pDriveY, pDriveZ, pDriveTheta, p7Ang, p8Ang;
  if (isLegacy1140) {
    const driveOffsetY = Math.max(7.5, (p4FlangeR + driveBeltFlangeR) * 0.24);
    const driveOffsetZ = Math.max(42.0, p4FlangeR + driveBeltFlangeR + 7.5);
    pDriveY = p4.y + driveOffsetY;
    pDriveZ = p4.z + driveOffsetZ;
    pDriveTheta = thetaP4;
    p7Ang = (45.5 * Math.PI) / 180;
    p8Ang = (-41.0 * Math.PI) / 180;
  } else {
    pDriveTheta = (43.0 * Math.PI) / 180;
    const rDrivePad = 5.5;
    const rDriveTucked = Math.max(railOuterR + driveBeltFlangeR + rDrivePad, rOrbitBacker + 12.2);
    pDriveY = Math.cos(pDriveTheta) * rDriveTucked;
    pDriveZ = bladeCenterZ + Math.sin(pDriveTheta) * rDriveTucked;
    p7Ang = (32.0 * Math.PI) / 180;
    p8Ang = (-26.0 * Math.PI) / 180;
  }
  const pDrive = {
    id: 'primary_belt_drive_pulley',
    name: `Rear Exterior Toothed Drive Gear (${driveBeltTeeth}T GT2)`,
    role: 'drive',
    toothed: true,
    dir: 'CCW',
    theta: pDriveTheta,
    rOrbit: Math.hypot(pDriveY, pDriveZ - bladeCenterZ),
    r: driveBeltPulleyR,
    rp: driveBeltPulleyR,
    rFlange: driveBeltFlangeR,
    teeth: driveBeltTeeth,
    pitch: primaryBeltPitch,
    y: pDriveY,
    z: pDriveZ
  };

  // Twin smooth interior omega-wrap idlers (P7 upper-rear, P8 lower-rear) at exact parametric clearance from P_drive!
  const omegaWrapCenterDist = driveBeltFlangeR + idlerBeltFlangeR + 4.0;
  const p7 = {
    id: 'belt_idler_p7',
    name: 'Upper-Rear Omega Wrap Smooth Idler (P7)',
    role: 'idler',
    toothed: false,
    dir: 'CW',
    teeth: 0,
    pitch: primaryBeltPitch,
    theta: p7Ang,
    rOrbit: omegaWrapCenterDist,
    r: idlerBeltPulleyR,
    rp: idlerBeltPitchR,
    rFlange: idlerBeltFlangeR,
    y: pDriveY + Math.cos(p7Ang) * omegaWrapCenterDist,
    z: pDriveZ + Math.sin(p7Ang) * omegaWrapCenterDist
  };
  const p8 = {
    id: 'belt_idler_p8',
    name: 'Lower-Rear Omega Wrap Smooth Idler (P8)',
    role: 'idler',
    toothed: false,
    dir: 'CW',
    teeth: 0,
    pitch: primaryBeltPitch,
    theta: p8Ang,
    rOrbit: omegaWrapCenterDist,
    r: idlerBeltPulleyR,
    rp: idlerBeltPitchR,
    rFlange: idlerBeltFlangeR,
    y: pDriveY + Math.cos(p8Ang) * omegaWrapCenterDist,
    z: Math.max(tableBottomZ + idlerBeltFlangeR + 6.0, pDriveZ + Math.sin(p8Ang) * omegaWrapCenterDist)
  };
  // Upper-Rear Crown Smooth Idler (P9 — reuses the freed 608-2RS + Ø28 mm idler from old large P6!)
  // Keeps the 1220 mm grooved primary GT2 belt dead-center while keeping C-frame height <= 305 mm on Bambu H2S!
  const p9 = useP9Crown
    ? {
        id: 'belt_idler_p9',
        name: 'Upper-Rear Crown Smooth Idler (P9 — Reuses 608-2RS)',
        role: 'idler',
        toothed: false,
        dir: 'CW',
        teeth: 0,
        pitch: primaryBeltPitch,
        theta: 0,
        rOrbit: 0,
        r: idlerBeltPulleyR,
        rp: idlerBeltPitchR,
        rFlange: idlerBeltFlangeR,
        y: Number(Math.min(p7.y - 1.78, 104.0 * (bladeR / 73.025)).toFixed(3)),
        z: Number(Math.max(p7.z + idlerBeltFlangeR * 2 + (isMidThroat ? 6.0 : 19.3), (isMidThroat ? 253.5 : 268.0) * (bladeR / 73.025)).toFixed(3))
      }
    : null;

  // 4a. Fastener & bearing fit radii (needed upfront for both tensioner carriages!)
  //     Keep `bearingPocketR` unchanged for frozen ABS-GF parts (`03` & `03b`); apply `absBearingShrinkagePct`
  //     exclusively to unfilled ABS Black bearing pockets (`09a`–`09h` & `12c`)!
  const bearingPocketR = p.bearingOD * 0.5 + p.bearingFitClearance;
  const absBearingShrinkageScale = 1 / (1 - (p.absBearingShrinkagePct || 0) / 100);
  const absBearingPocketR = Number((bearingPocketR * absBearingShrinkageScale).toFixed(4));
  const driveShaftUndersize = -p.shaftPinOffset;
  const printedDriveShaftR = Math.max(1.2, p.bearingID * 0.5 + p.shaftPinOffset); // Calibrated via Board 4 pins (+0.01 mm radial = +0.02 mm Ø press-fit -> Ø8.02 mm for 608-2RS!)
  const shaftClearanceR = Math.max(p.bearingID * 0.5, printedDriveShaftR) + p.boltClearance;
  const shaftSnugR = Math.max(p.bearingID * 0.5 + p.bearingFitClearance * 0.85, printedDriveShaftR + 0.12); // Preserves verified +0.12 mm radial (+0.24 mm Ø) snug D-bore gear/pulley/collar/spacer fit over the larger press-fit shaft!
  const boltHoleR = p.boltSize * 0.5 + p.boltClearance;
  const activeFastSpec = VERIFIED_FASTENERS[Math.round(p.boltSize)] || fM4;
  const boltHexAF = Math.max(activeFastSpec.hexAF, activeFastSpec.nutAF) + 0.35;
  // Optional 3D-printed stepped Bearing->M4 idler bushings (uses on-hand M4×30 hex bolts + M4 Nyloc nuts!)
  const useIdlerBushing = Boolean(p.useM4IdlerBushings) && (p.bearingID >= p.boltSize + 2.5);
  const idlerBoltDia = useIdlerBushing ? p.boltSize : p.bearingID;
  const idlerAxleClearanceR = idlerBoltDia * 0.5 + p.boltClearance;
  const idlerFastSpec = VERIFIED_FASTENERS[Math.round(idlerBoltDia)] || fM4;
  const idlerHexAF = idlerFastSpec.hexAF + 0.35; // 7.25 mm for verified 6.9 mm M4 hex bolt heads!
  const idlerHexCircumR = idlerHexAF / Math.sqrt(3);
  // Verified 7 mm socket OD = 11.0 mm -> Ø14.0 mm pockets give +3.0 mm clearance on 03b_cframe_left_bridge.stl!
  const socketDiaMap = { 3: 11.5, 4: Math.max(14.0, (fM4.socketWrenchOD || 11.0) + 3.0), 5: 15.0, 6: 17.0, 7: 18.5, 8: 21.0 };
  const m4SocketDia = socketDiaMap[4];
  const m4SocketR = m4SocketDia * 0.5;
  const idlerSocketDia = socketDiaMap[Math.round(idlerBoltDia)] || Math.max(14.0, idlerHexAF + 6.5);
  const idlerSocketR = idlerSocketDia * 0.5;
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
    absBearingPocketR,
    idlerBeltFlangeR - 0.5,
    1.75,
    idlerPulleyBoreR
  );
  const idlerPocketDepth = Math.min(
    beltPulleyWidth - 1.6,
    p.bearingWidth + (idlerSnapMetrics.active ? (0.15 + idlerSnapMetrics.totalH) : 0.4)
  );
  const idlerBearingRightOffset = idlerSnapMetrics.active ? idlerSnapMetrics.totalH : 0.1;

  // 4a-ii. Primary C-Belt Pull-Type Leadscrew Tensioner (at P5 — sized for on-hand M5×30 Hex Bolt + M5 Washer + M5 Nut!)
  //        Analytically centers the 15.0 mm pull stroke dead-on the target standard closed-loop belt
  //        (1120 mm open-visibility / 1160 mm low-stabilized / 1140 mm tall-1140) across any P6 diameter or blade size!
  const primaryTensStroke = 15.0;
  const primaryTensPos = Math.max(0.0, Math.min(primaryTensStroke, p.primaryTensionerPosMm));
  const primaryTensSlotW = Math.max(
    18.0,
    Math.ceil((idlerAxleClearanceR + 4.5) * 2),
    Math.ceil((idlerHexCircumR + 2.5 + p.slidingClearance) * 2)
  );
  const primaryBlockBotH = Math.max(8.5, idlerAxleClearanceR + 4.0, idlerHexAF * 0.5 + 2.4);
  const primaryHeadPocketH = fM5.hexHeadH + 0.7; // 4.4 mm cleanly captures verified 3.7 mm M5 hex head w/ 0.7 mm bridge margin!
  const primaryBlockRoofH = 3.5;                 // 3.5 mm reinforced solid ABS roof above M5 hex head
  const minHeadPocketBot = Math.max(idlerAxleClearanceR + 3.3, idlerHexAF * 0.5 + 2.5);
  const primaryBlockTopH = Math.max(
    minHeadPocketBot + primaryHeadPocketH + primaryBlockRoofH,
    idlerBeltFlangeR + primaryBeltT + 0.6 // Keeps spineTopBridge <= 5.0 mm so M5×30 ALWAYS engages M5 nut at pos=0!
  );
  const primaryHeadPocketTop = primaryBlockTopH - primaryBlockRoofH;
  const primaryHeadPocketBot = primaryHeadPocketTop - primaryHeadPocketH;

  const makeOuterSeq = (p5St) => useP9Crown
    ? [p6, p5St, p9, p7, pDrive, p8, p3, p2, p1]
    : [p6, p5St, p7, pDrive, p8, p3, p2, p1];
  const preferredPrimaryBelt = isMidThroat ? 1160 : 1140;
  const scaledTargetBeltMm = preferredPrimaryBelt * (bladeR / 73.025);
  // Solve exact mid-stroke P5 Z so the target closed-loop belt sits dead-center in P5's 15 mm stroke!
  const minSafeP5Z = Math.ceil(bladeCenterZ + Math.sqrt(Math.max(1, (railOuterR + p5BeltFlangeR + 10.0) ** 2 - p5Base.y * p5Base.y)));
  let p5SolveLo = minSafeP5Z + primaryTensStroke * 0.5;
  let p5SolveHi = bladeCenterZ + bladeR * 2.9;
  for (let it = 0; it < 28; it++) {
    const mid = 0.5 * (p5SolveLo + p5SolveHi);
    const cand = solvePrimaryCBeltLoop(
      makeOuterSeq({ ...p5Base, z: mid }), p1, p6, bladeCenterZ, rpBlade, beltOffSmooth, beltOffToothRoot, primaryBeltToothDepth, primaryBeltPitch
    );
    if (cand.perimeterMm < scaledTargetBeltMm) p5SolveLo = mid;
    else p5SolveHi = mid;
  }
  const p5ZMin = Number(Math.max(minSafeP5Z, 0.5 * (p5SolveLo + p5SolveHi) - primaryTensStroke * 0.5).toFixed(3));
  const primarySlotZMin = p5ZMin - primaryBlockBotH - 0.5;
  const primarySlotZMax = p5ZMin + primaryTensStroke + primaryBlockTopH + 0.5;

  const p5Min = { ...p5Base, z: p5ZMin };
  const p5Max = { ...p5Base, z: p5ZMin + primaryTensStroke };
  const p5 = { ...p5Base, z: p5ZMin + primaryTensPos };

  const beltPulleys = useP9Crown ? [p1, p2, p3, p4, p5, p6, p7, p8, p9] : [p1, p2, p3, p4, p5, p6, p7, p8];
  const primaryBelt = solvePrimaryCBeltLoop(makeOuterSeq(p5), p1, p6, bladeCenterZ, rpBlade, beltOffSmooth, beltOffToothRoot, primaryBeltToothDepth, primaryBeltPitch);
  const primaryBeltMin = solvePrimaryCBeltLoop(makeOuterSeq(p5Min), p1, p6, bladeCenterZ, rpBlade, beltOffSmooth, beltOffToothRoot, primaryBeltToothDepth, primaryBeltPitch);
  const primaryBeltMax = solvePrimaryCBeltLoop(makeOuterSeq(p5Max), p1, p6, bladeCenterZ, rpBlade, beltOffSmooth, beltOffToothRoot, primaryBeltToothDepth, primaryBeltPitch);
  const primaryDriveEngagedTeeth = Math.round((primaryBelt.driveWrapDeg / 360) * driveBeltTeeth);
  const stdPrimaryBelts = [900, 960, 1000, 1040, 1060, 1100, 1120, 1140, 1160, 1180, 1200, 1220, 1250, 1260, 1300, 1360, 1400, 1500];
  const nominalPrimaryBeltMm = (preferredPrimaryBelt >= primaryBeltMin.perimeterMm - 1.0 && preferredPrimaryBelt <= primaryBeltMax.perimeterMm + 1.0)
    ? preferredPrimaryBelt
    : stdPrimaryBelts.reduce((best, cand) =>
        Math.abs(cand - primaryBelt.perimeterMm) < Math.abs(best - primaryBelt.perimeterMm) ? cand : best
      , stdPrimaryBelts[0]);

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

  // 4b. TPU V-Guides (G1–G4) & Arch Keeper Rollers (K1–K4) REMOVED — grooved GT2 belt + deep flat-wall
  //     U-channel arches (19a–19d) + 4× radially aligned 624ZZ pinch bearings provide clean, low-drag containment!
  //     Keep legacy geometry fields populated cleanly so calibration gauges remain backwards-compatible.
  const vGuideBearingOD = 13.0;
  const vGuideBearingID = 4.0;
  const vGuideBearingW = 5.0;
  const vGuideBearingPocketR = Number((vGuideBearingOD * 0.5 + (p.tpuBearingFitClearance ?? 0.0)).toFixed(4));
  const vGuideBore = vGuideBearingID;
  const vGuideRadialGap = p.vGuideRadialGap;
  const vGuideSlotHalfTravel = 2.0;
  const frozenVGuideRootR = vGuideBearingOD * 0.5 + 2.0;
  const vOrbitR = bladeInnerR - (frozenVGuideRootR + vGuideRadialGap);
  const vGuideRootR = Number((p.vGuideGrooveOD * 0.5).toFixed(3));
  const vRollerOrbitR = vOrbitR;
  const vGuideSlotOffsetMm = 0;
  const vGuideActualGap = vGuideRadialGap;
  const vGuideContactR = Number((bladeInnerR - vRollerOrbitR).toFixed(3));
  const vGuideWidth = 5.80;
  const vGuideFloorH = 0.39;
  const vGuideBearingRightOffset = 0.40;
  const vGuideSnapCollarR = 8.35;
  const vGuideSnapCollarH = 0;
  const vGuideSnapMetrics = { active: false, lip: 0, lipR: vGuideBearingPocketR, entryR: vGuideBearingPocketR, entryFlare: 0, rampH: 0, crestH: 0, entryH: 0, totalH: 0 };
  const vGuidePocketDepth = Number((vGuideWidth - vGuideFloorH).toFixed(3));
  const vGuideRimOverlap = Math.min(1.15, Math.max(0.55, bladeRadialHeight - beltGrooveLipDepth - 0.25));
  const vGuideGrooveRootW = p.bladeProfile === 'flat'
    ? Number(Math.max(0.85, bladeThickness + 0.18).toFixed(2))
    : Number(Math.max(0.80, Math.min(bladeThickness, bladeThickness * 0.52)).toFixed(2));
  const vGuideGrooveDepth = 0.85;
  const vGuideOutR = Number((vGuideRootR + vGuideGrooveDepth).toFixed(3));
  const vGuideOD = Number((vGuideOutR * 2).toFixed(2));
  const vGuideFlangeThick = Number(((vGuideWidth - vGuideGrooveRootW) * 0.5 - vGuideGrooveDepth).toFixed(3));
  const g1 = null;
  const g2 = null;
  const g3 = null;
  const g4 = null;
  const vGuideStations = [];

  // 4b-ii. Continuous Low-Friction Curved U-Channel Belt & Blade Guide Arches (Lower Sump P1->P4 & Upper Arch P4->P6)!
  //        Clean flat-wall U-channel rendition (+2.00 mm past `bladeInnerR`, NO wrap-around lips, NO V-guides,
  //        NO keeper rollers!) with INDEPENDENT TWO-STAGE BOLTING on BOTH Lower & Upper arches:
  //          1) Pre-load 5× outward-facing (-X) M4×12 Hex cap studs (LC1–LC3, UC1–UC2) into captive hex pockets
  //             in the +X back of 19a & 19c;
  //          2) Bolt 19a & 19c solidly onto 03 FIRST using 5× M4×12 Hex bolts + M4 hex nuts (L1–L3, U1–U2) inside
  //             19a/19c's upward-printed Ø12.0 mm socket pockets (03 traps the 5 embedded cap studs flush behind 19a/19c!);
  //          3) Route belt & nest diamond ring blade effortlessly inside the bolted-down U-channel rails;
  //          4) Drop left caps 19b & 19d over the 5 embedded cap studs and zip 5× M4 hex nuts sub-flush BEFORE adding 03b!
  const frozenRailInnerR = Math.min(
    bladeR - 0.15,
    Math.max(bladeR - primaryBeltToothDepth * 0.70, bladeInnerR + vGuideRimOverlap + 0.55)
  );
  const railBladeCoverMm = 2.00;
  const railInnerR = Number((bladeInnerR - railBladeCoverMm).toFixed(3)); // 69.195 mm @ Taurus 3 -> deep 2.00 mm lateral blade containment wall!
  const railBoltR = Number((railOuterR + 4.65).toFixed(3)); // M4 lug center radius (81.325 mm -> >= 1.25 mm solid wall to rSeat!)
  const railLugOuterR = 7.40;         // Houses Ø12.0 mm recessed 7 mm socket pocket (Ø11.0 mm OD) with 1.40 mm solid rim!

  // Parametric angular end clearance past P1, P4, and compact P6 flanges (+2.5 mm margin)
  const pulleyClearHalfAng = (st) => Math.asin(Math.min(0.85, (st.rFlange + 2.5) / Math.max(10, st.rOrbit)));
  const lowerRailStart = p1.theta + pulleyClearHalfAng(p1);
  const lowerRailEnd = p4.theta - pulleyClearHalfAng(p4);
  const upperRailStart = p4.theta + pulleyClearHalfAng(p4);
  const upperRailEnd = p6.theta - pulleyClearHalfAng(p6);

  const makeRailBolt = (id, name, deg, kind = 'spine') => {
    const theta = (deg * Math.PI) / 180;
    return {
      id,
      name,
      kind,
      theta,
      r: railBoltR,
      y: Math.cos(theta) * railBoltR,
      z: bladeCenterZ + Math.sin(theta) * railBoltR
    };
  };

  // Lower Arch (-136.4° .. -4.6°): 3× Main-to-Spine bolts (L1–L3) interleaved cleanly with 3× Embedded Cap Studs (LC1–LC3)!
  const lowerRailStartDeg = (lowerRailStart * 180) / Math.PI;
  const lowerRailEndDeg = (lowerRailEnd * 180) / Math.PI;
  const l1Deg = Number(Math.max(lowerRailStartDeg + 6.5, -129.0).toFixed(1));
  const lc1Deg = -115.0;
  const l2Deg = -76.0;
  const lc2Deg = -57.0;
  const l3Deg = -23.0;
  const lc3Deg = Number(Math.min(lowerRailEndDeg - 6.2, -11.2).toFixed(1));

  // Upper Arch (20.6° .. 114.7°/126.7°): 2× Main-to-Spine bolts (U1–U2) interleaved with 2× Embedded Cap Studs (UC1–UC2)!
  const upperRailStartDeg = (upperRailStart * 180) / Math.PI;
  const upperRailEndDeg = (upperRailEnd * 180) / Math.PI;
  const u1Deg = isLegacy1140
    ? Math.max(upperRailStartDeg + 8.0, 34.0)
    : Math.max(upperRailStartDeg + 7.5, Math.min(29.0, upperRailStartDeg + 9.0));
  const uc1Deg = 63.0;
  const uc2Deg = Number(Math.min(upperRailEndDeg - 9.5, Math.max(uc1Deg + 40.0, upperRailEndDeg - 9.7)).toFixed(1));
  const u2Deg = Number(Math.min(uc2Deg - 18.0, Math.max(uc1Deg + 22.0, uc2Deg - 19.0)).toFixed(1));

  // Periodic radial slurry-escape flush windows in the submerged lower backing wall (strictly clear of all 6 lugs & 2 spine keys!)
  const lowerFlushWindows = [
    { a0: (-106.5 * Math.PI) / 180, a1: (-100.0 * Math.PI) / 180 },
    { a0: (-90.0 * Math.PI) / 180,  a1: (-84.0 * Math.PI) / 180 },
    { a0: (-49.5 * Math.PI) / 180,  a1: (-45.0 * Math.PI) / 180 }
  ].filter(w => w.a0 > lowerRailStart + 0.08 && w.a1 < lowerRailEnd - 0.08);

  const lowerSpineBolts = [
    makeRailBolt('rail_bolt_l1', 'Lower Rail Front Spine Bolt (L1)', l1Deg, 'spine'),
    makeRailBolt('rail_bolt_l2', 'Lower Rail Bottom Spine Bolt (L2)', l2Deg, 'spine'),
    makeRailBolt('rail_bolt_l3', 'Lower Rail Rear Spine Bolt (L3)', l3Deg, 'spine')
  ];
  const lowerCapBolts = [
    makeRailBolt('rail_cap_bolt_lc1', 'Lower Cap Front Embedded Stud (LC1)', lc1Deg, 'cap'),
    makeRailBolt('rail_cap_bolt_lc2', 'Lower Cap Bottom Embedded Stud (LC2)', lc2Deg, 'cap'),
    makeRailBolt('rail_cap_bolt_lc3', 'Lower Cap Rear Embedded Stud (LC3)', lc3Deg, 'cap')
  ];
  const upperSpineBolts = [
    makeRailBolt('rail_bolt_u1', 'Upper Rail Rear Spine Bolt (U1)', u1Deg, 'spine'),
    makeRailBolt('rail_bolt_u2', 'Upper Rail Top Spine Bolt (U2)', u2Deg, 'spine')
  ];
  const upperCapBolts = [
    makeRailBolt('rail_cap_bolt_uc1', 'Upper Cap Mid-Rear Embedded Stud (UC1)', uc1Deg, 'cap'),
    makeRailBolt('rail_cap_bolt_uc2', 'Upper Cap Front Embedded Stud (UC2)', uc2Deg, 'cap')
  ];

  // Separate-Bolting Axial Stack (100% On-Hand M4×12 Hex Bolts + M4 Standard Hex Nuts + 7 mm Socket!):
  //   - Spine Bolts (L1–L3, U1–U2): M4×12 enters +X captive hex in 03 -> M4 hex nut in 19a/19c upward Ø12 mm socket pocket (w=3.80 mm)
  //   - Cap Studs (LC1–LC3, UC1–UC2): M4×12 pre-loaded in 19a/19c back captive hex (w=0..3.25 mm, trapped by 03!) ->
  //                                   M4 hex nut in 19b/19d recessed Ø12 mm socket pocket (w_cap=3.95 mm, 0.34 mm sub-flush before 03b!)
  const beltGuideRails = {
    beltGap: railBeltGap,
    sideGap: railSideGap,
    slotHalfX: railSlotHalfX,
    innerR: railInnerR,
    seatR: railSeatR,
    outerR: railOuterR,
    backT: railBackT,
    boltR: railBoltR,
    lugOuterR: railLugOuterR,
    m4Recess: {
      socketR: 6.00,       // Ø12.0 mm pocket clears verified Ø11.0 mm 7 mm socket wrench by +1.0 mm!
      spineNutW: 3.80,     // 3.80 mm solid ABS flange in 19a/19c under Main-to-Spine M4 hex nut (grip=8.10 mm -> M4×12!)
      studHeadDepth: 3.25, // Captive M4 hex head pocket on +X back of 19a/19c (clears 3.00 mm verified head by 0.25 mm!)
      nutDepth: 3.95,      // Recessed cap nut floor inside 19b/19d (M4 hex nut sits 0.95 mm sub-flush, M4×12 tip 0.34 mm sub-flush!)
      bridgeLayerH: 0.20,  // 2-stage zero-support sequential bridge on BOTH 19a/19c hex pockets AND 19b/19d socket pockets!
      capTopW: 6.35,       // 2.40 mm solid ABS clamping flange under the cap M4 hex nut!
      bossR: 4.05,         // Ø8.10 mm raised clamping boss on 19b/19d
      mainTopW: 9.19,      // Updated dynamically once spineInnerX/leftBridgeInnerX are known
      partingGap: 0.05,
      spineBoltLen: 12,    // On-hand M4×12 Hex Bolt (Main 19a/19c -> Spine 03)
      capBoltLen: 12,      // On-hand M4×12 Hex Bolt (Embedded Cap Stud in 19a/19c -> Left Cap 19b/19d)
      boltLen: 12,
      spineNutSeatX: 3.995,
      capHeadSeatX: 4.545,
      nutSeatX: -3.845
    },
    lower: {
      id: 'lower',
      label: 'Lower Sump',
      aStart: lowerRailStart,
      aEnd: lowerRailEnd,
      spanDeg: ((lowerRailEnd - lowerRailStart) * 180) / Math.PI,
      flushWindows: lowerFlushWindows,
      bolts: lowerSpineBolts,
      capBolts: lowerCapBolts
    },
    upper: {
      id: 'upper',
      label: 'Upper Arch',
      aStart: upperRailStart,
      aEnd: upperRailEnd,
      spanDeg: ((upperRailEnd - upperRailStart) * 180) / Math.PI,
      flushWindows: [],
      bolts: upperSpineBolts,
      capBolts: upperCapBolts
    }
  };
  // 4b-iii. One-Piece Self-Supporting Smooth C-Belt Idlers (09a–09h):
  //         - Standard P1–P5, P7–P8 (608-2RS): proven one-piece 45°-top-flange smooth idlers (ZERO separate 09i rings!)
  //         - Compact P6 (624ZZ, Ø18.0 mm groove / Ø21.8 mm flange): one-piece SYMMETRIC double-chamfered 45° flanges
  //           on BOTH sides (-X & +X) with BOTH belt & 624ZZ bearing dead-centered on X = 0 (ZERO supports!)
  const symFlangeT = 1.50;
  const symBeltTrackW = Number((primaryBeltW + 0.30).toFixed(2)); // 6.30 mm exact belt flat track (±0.15 mm/side!)
  const symTotalW = Number(Math.max(symFlangeT * 2 + symBeltTrackW, p.bearingWidth + 2.30).toFixed(2));
  const symBeltCenterZ = Number((symTotalW * 0.5).toFixed(3));
  const symFloorH = Number(((symTotalW - p.bearingWidth) * 0.5).toFixed(3));
  const symBearingRightOffset = symFloorH;
  const symSnapMetrics = computeSnapLipMetrics(
    mainBearingSnapLip,
    absBearingPocketR,
    idlerBeltPulleyR - 0.85,
    Math.max(0.55, symFloorH - 0.05),
    idlerPulleyBoreR
  );
  const symPocketDepth = Number((symTotalW - symFloorH).toFixed(3));
  const symFlangeR = Number((idlerBeltPulleyR + primaryBeltT + 0.40).toFixed(2));
  const symP5FlangeR = Number((p5BeltPulleyR + primaryBeltT + 0.40).toFixed(2));
  const symSpigotR = Number((idlerBeltPulleyR - 0.75).toFixed(2));
  const symP5SpigotR = Number((p5BeltPulleyR - 0.75).toFixed(2));
  const symRingSnapLip = 0.10;
  // Reverted to single-piece pulleys across all stations (no 2-part 09i snap-on flange rings!)
  const symIdlerEnabled = false;

  // Compact P6 one-piece double-chamfered smooth idler over on-hand 624ZZ (4×13×5 mm):
  // Mirror-symmetric 44.4° angled flanges on BOTH -X & +X sides -> belt AND 624ZZ bearing dead-centered on X = 0!
  const p6AbsBearingPocketR = p6Uses624ZZ
    ? Number(((p6BearingOD * 0.5 + p.bearingFitClearance) * absBearingShrinkageScale).toFixed(4))
    : absBearingPocketR;
  const p6FlangeRim = 0.70;
  const p6FlangeBevel = Number((p6BeltFlangeR - p6BeltPulleyR + 0.04).toFixed(2)); // 1.94 mm for 1.90 mm step -> exact 44.4° (ZERO supports!)
  const p6BeltTrackW = symBeltTrackW; // 6.30 mm flat track centered between symmetric 44.4° chamfered flanges!
  const p6OnePieceTotalW = Number((p6FlangeRim * 2 + p6FlangeBevel * 2 + p6BeltTrackW).toFixed(2)); // 11.58 mm (X = [-5.79 .. +5.79])
  const p6OnePieceBeltCenterZ = Number((p6OnePieceTotalW * 0.5).toFixed(3)); // 5.790 mm -> belt DEAD-CENTERED on X = 0!
  const p6OnePieceFloorH = Number(((p6OnePieceTotalW - p6BearingW) * 0.5).toFixed(3)); // 3.290 mm -> 624ZZ DEAD-CENTERED on X = [-2.50 .. +2.50]!
  const p6SymFloorH = Number(((symTotalW - p6BearingW) * 0.5).toFixed(3));
  const p6SymSpigotR = Number((p6BeltPulleyR - 0.75).toFixed(2));
  const p6SymFlangeR = p6BeltFlangeR;                                     // 10.90 mm (Ø21.8 mm total OD!)
  const p6SymBoreR = p6Uses624ZZ ? 4.30 : idlerPulleyBoreR;               // Ø8.60 mm clears Ø5.86 mm M4 sleeve + leaves 2.27 mm outer-race shelf!
  const p6ActiveTotalW = symIdlerEnabled ? symTotalW : p6OnePieceTotalW;
  const p6ActiveBeltCenterZ = symIdlerEnabled ? symBeltCenterZ : p6OnePieceBeltCenterZ;
  const p6ActiveFloorH = symIdlerEnabled ? p6SymFloorH : p6OnePieceFloorH;
  const p6SymSnapMetrics = computeSnapLipMetrics(
    p6Uses624ZZ ? miniBearingSnapLip : mainBearingSnapLip,
    p6AbsBearingPocketR,
    (symIdlerEnabled ? p6SymSpigotR : p6BeltPulleyR) - 0.50,
    Math.max(0.55, p6ActiveFloorH - 0.05),
    p6SymBoreR
  );
  const p6SymEnabled = symIdlerEnabled && (p6SymSpigotR >= p6AbsBearingPocketR + 0.90) && (p6SymFloorH >= 0.90);
  const p6BossR = p6Uses624ZZ
    ? Number(Math.max(11.0, p6BeltPulleyR + 2.0, idlerSocketR + 4.0).toFixed(2))
    : Number(Math.max(15.5, idlerBeltPulleyR + 2.5, idlerSocketR + 4.8).toFixed(2));

  const symIdler = {
    enabled: symIdlerEnabled,
    flangeT: symFlangeT,
    beltTrackW: symBeltTrackW,
    totalW: symIdlerEnabled ? symTotalW : beltPulleyWidth,
    beltCenterZ: symIdlerEnabled ? symBeltCenterZ : idlerBeltCenterZ,
    floorH: symFloorH,
    pocketDepth: symIdlerEnabled ? symPocketDepth : idlerPocketDepth,
    bearingRightOffset: symIdlerEnabled ? symBearingRightOffset : idlerBearingRightOffset,
    snapMetrics: symIdlerEnabled ? symSnapMetrics : idlerSnapMetrics,
    flangeR: symIdlerEnabled ? symFlangeR : idlerBeltFlangeR,
    p5FlangeR: symIdlerEnabled ? symP5FlangeR : p5BeltFlangeR,
    spigotR: symSpigotR,
    p5SpigotR: symP5SpigotR,
    ringSnapLip: symRingSnapLip,
    ringFitTol: 0.04,
    pulleyLeftX: symIdlerEnabled ? -symBeltCenterZ : -idlerBeltCenterZ,
    pulleyRightX: symIdlerEnabled ? (symTotalW - symBeltCenterZ) : (beltPulleyWidth - idlerBeltCenterZ),
    bearingRightX: symIdlerEnabled ? (symTotalW - symBeltCenterZ - symBearingRightOffset) : ((beltPulleyWidth - idlerBeltCenterZ) - idlerBearingRightOffset),
    bearingLeftX: symIdlerEnabled ? (symTotalW - symBeltCenterZ - symBearingRightOffset - p.bearingWidth) : ((beltPulleyWidth - idlerBeltCenterZ) - idlerBearingRightOffset - p.bearingWidth),
    p6: {
      enabled: p6SymEnabled,
      onePiece: !symIdlerEnabled,
      uses624ZZ: p6Uses624ZZ,
      bearingName: p6BearingName,
      bearingOD: p6BearingOD,
      bearingID: p6BearingID,
      bearingW: p6BearingW,
      absBearingPocketR: p6AbsBearingPocketR,
      flangeRim: p6FlangeRim,
      flangeBevel: p6FlangeBevel,
      beltTrackW: p6BeltTrackW,
      totalW: p6ActiveTotalW,
      beltCenterZ: p6ActiveBeltCenterZ,
      pulleyLeftX: Number((-p6ActiveBeltCenterZ).toFixed(3)),
      pulleyRightX: Number((p6ActiveTotalW - p6ActiveBeltCenterZ).toFixed(3)),
      floorH: p6ActiveFloorH,
      pocketDepth: Number((p6ActiveTotalW - p6ActiveFloorH).toFixed(3)),
      bearingRightOffset: p6ActiveFloorH,
      bearingRightX: Number((p6ActiveTotalW - p6ActiveBeltCenterZ - p6ActiveFloorH).toFixed(3)),
      bearingLeftX: Number((p6ActiveTotalW - p6ActiveBeltCenterZ - p6ActiveFloorH - p6BearingW).toFixed(3)),
      spigotR: p6SymSpigotR,
      flangeR: p6SymFlangeR,
      boreR: p6SymBoreR,
      bossR: p6BossR,
      snapMetrics: p6SymSnapMetrics
    }
  };

  // Arch Keeper Rollers (K1–K4) & Stepped T-Slot Wrap-Around Lips REMOVED per builder feedback
  const bladeKeepers = {
    enabled: false,
    stations: [],
    totalCoveredDeg: 0,
    archBeltHalfX: railSlotHalfX,
    archBladeHalfX: railSlotHalfX,
    archLipInnerR: railInnerR
  };

  beltGuideRails.archSeatR = railSeatR;
  beltGuideRails.archBeltHalfX = railSlotHalfX;
  const beltGuideRailBolts = [...beltGuideRails.lower.bolts, ...beltGuideRails.upper.bolts];
  const beltGuideRailCapBolts = [...beltGuideRails.lower.capBolts, ...beltGuideRails.upper.capBolts];

  // 4c. Swappable Fixed-Height REAR-REACHING Radially Aligned Upper Blade Stabilizer (2× 624ZZ w/ thin TPU tires!)
  //     Sacrifices bulky vertical slide adjustability on 03 so 03's inner C-mouth stays WIDE OPEN (only ONE tiny
  //     high-tucked fixed M4 + 12×8 mm anti-rotation socket at r = 55.5 mm, Z ≈ 176 mm, 100% invariant to stabilizer
  //     height!). Print different fixed-height 15_upper_stabilizer.stl arms (e.g. 32 mm default, 20 mm, 10 mm, 5 mm
  //     wheel-bottom gap above table) and swap in 10 seconds with flush yellow knob 15c (M4×30 SHCS)!
  const p6ShroudOuterEst = Math.max(p6BossR + 0.75, p6.rFlange + 0.85) + 2.6; // Matches shroudP6OutR (14.35 mm)
  // Solve exact maximum wheel-bottom gap above worktable that keeps >= +1.8 mm clearance to 06's P6 visor!
  const stabMinGapMm = 4.0;
  let stabMaxGapMm = 40.0;
  for (let g = 40.0; g >= stabMinGapMm; g -= 0.5) {
    const zCand = tableTopZ + g + pinchOuterR;
    const dzCand = zCand - bladeCenterZ;
    if (dzCand >= bladePitchR - 2.0) continue;
    const yCand = -Math.sqrt(bladePitchR * bladePitchR - dzCand * dzCand);
    const tiltC = Math.atan2(bladeCenterZ - zCand, -yCand);
    const cC = Math.cos(tiltC), sC = Math.sin(tiltC);
    let minVisClr = 999;
    for (const sR of [-4.0, -2.5, 0, +2.5]) {
      const rLim = sR < -2.5 ? 4.0 : pinchOuterR;
      for (const sT of [-rLim, 0, +rLim]) {
        const wy = yCand + sR * cC - sT * sC;
        const wz = zCand + sR * sC + sT * cC;
        const d = Math.hypot(wy - p6.y, wz - p6.z) - p6ShroudOuterEst;
        if (d < minVisClr) minVisClr = d;
      }
    }
    if (minVisClr >= 1.8) { stabMaxGapMm = Number(g.toFixed(1)); break; }
  }
  const hasUpperStabilizer = Boolean(p.includeUpperStabilizer) && (stabMaxGapMm >= stabMinGapMm + 2.0);
  const stabWheelGapMm = Math.max(stabMinGapMm, Math.min(stabMaxGapMm, p.stabilizerHeightMm));
  const stabMinZ = tableTopZ + stabMinGapMm + pinchOuterR;
  const stabMaxZ = tableTopZ + stabMaxGapMm + pinchOuterR;
  const stabZ = tableTopZ + stabWheelGapMm + pinchOuterR;

  const dzHigh = stabZ - bladeCenterZ;
  const yBladeHigh = -Math.sqrt(Math.max(1, bladePitchR * bladePitchR - dzHigh * dzHigh));
  const pinchHighTiltRad = Math.atan2(bladeCenterZ - stabZ, -yBladeHigh); // Exact radial normal to ring blade at stabZ!
  const highCos = Math.cos(pinchHighTiltRad);
  const highSin = Math.sin(pinchHighTiltRad);
  const stabTanY = -highSin;
  const stabTanZ = highCos;

  const stabStandoffY = 1.5;      // Raised Ø5.86 mm inner-race standoffs pointing FORWARD (-radial) toward 624ZZ bearings!
  const stabThickY = 8.7;         // 3.5 mm solid ABS-GF clamping wall + 5.2 mm rear captive M4 Nyloc channel -> exact 15.9 mm grip on M4×16 Hex!
  const stabNylocRecessD = 5.2;   // Seats verified 4.9 mm M4 Nyloc nut 0.3 mm sub-flush behind yoke!
  const stabFrontWasherT = 1.0;   // Twin printed Ø5.86 × 1.0 mm front inner-race cap washers under low-profile 3.0 mm M4×16 Hex heads!
  const stabAxisToRear = stabThickY + stabStandoffY + pinchBearingW * 0.5; // 12.7 mm behind blade centerline!

  const stabBearingCenterY = yBladeHigh;
  const stabOriginY = yBladeHigh + stabAxisToRear * highCos;
  const stabOriginZ = stabZ + stabAxisToRear * highSin;

  // Compact FIXED mount on 03_cframe_drive_spine (100% INVARIANT to stabilizerHeightMm — tucked high near inner C-arch!):
  const stabMountDeg = ((p6.theta * 180) / Math.PI) - 14.0; // 118° @ P6=132°, 122° @ P6=136°, 110° @ P6=124°
  const stabMountRad = (stabMountDeg * Math.PI) / 180;
  const stabMountR = Number((55.5 * (bladeR / 73.025)).toFixed(2)); // +3.95 mm clear inside 06's 66.65 mm inner-C liner!
  const stabClampY = Number((Math.cos(stabMountRad) * stabMountR).toFixed(3));
  const stabClampZ = Number((bladeCenterZ + Math.sin(stabMountRad) * stabMountR).toFixed(3));
  const stabMountAxisAng = stabMountRad - Math.PI * 0.5; // 12×8 mm anti-rotation socket runs tangent to inner C-arch!

  // Project fixed mount (stabClampY, stabClampZ) into the yoke's local (T_hat, -R_hat) frame so ANY height arm connects cleanly!
  const stabDyM = stabClampY - stabOriginY;
  const stabDzM = stabClampZ - stabOriginZ;
  const stabArmSpanS = Number((stabDyM * stabTanY + stabDzM * stabTanZ).toFixed(3));
  const stabSlotRearOffset = Number((stabDyM * highCos + stabDzM * highSin).toFixed(3));
  // Local rotation of the 11.4×7.4 mm anti-rotation key & M4 hex pocket so it ALWAYS aligns to 0.000° with 03's fixed socket!
  const stabKeyAxisU = Math.cos(stabMountAxisAng) * stabTanY + Math.sin(stabMountAxisAng) * stabTanZ;
  const stabKeyAxisV = -(Math.cos(stabMountAxisAng) * highCos + Math.sin(stabMountAxisAng) * highSin);
  const stabKeyLocalRot = Math.atan2(stabKeyAxisV, stabKeyAxisU);

  const stabSlotMinY = stabClampY;
  const stabSlotMinZ = stabClampZ;
  const stabSlotMaxY = stabClampY;
  const stabSlotMaxZ = stabClampZ;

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
    rearReaching: true,
    fixedMount: true,
    z: stabZ,
    minZ: stabMinZ,
    maxZ: stabMaxZ,
    nomZ: stabZ,
    wheelGapMm: stabWheelGapMm,
    minGapMm: stabMinGapMm,
    maxGapMm: stabMaxGapMm,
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
    axisToRear: stabAxisToRear,
    axisToFront: stabAxisToRear,
    armSpanS: stabArmSpanS,
    slotRearOffset: stabSlotRearOffset,
    slotFrontOffset: stabSlotRearOffset,
    nylocRecessD: stabNylocRecessD,
    frontWasherT: stabFrontWasherT,
    frontY: stabOriginY - stabThickY * highCos,
    backY: stabOriginY,
    thickY: stabThickY,
    standoffY: stabStandoffY,
    bearingCenterY: stabBearingCenterY,
    mountDeg: stabMountDeg,
    mountRad: stabMountRad,
    mountR: stabMountR,
    mountAxisAng: stabMountAxisAng,
    keyLocalRot: stabKeyLocalRot,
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
  const spineInnerX = Math.max(6.8, Math.max(beltPulleyWidth - idlerBeltCenterZ, drivePulleyBodyW - driveBeltCenterZ) + 1.55, beltPulleyWidth * 0.5 + pulleySpineClearance);
  const spineThick = Math.max(18.0, p.bearingWidth * 2 + 4.0); // 18 mm -> houses dual 608-2RS for P_drive!
  const spineOuterX = spineInnerX + spineThick;                 // ~25.65 mm
  const motorFlangeT = 4.0;                                     // 4.0 mm solid ABS-GF motor flange (extra +0.5 mm shaft reach!)
  const motorMountFaceX = spineOuterX - motorFlangeT;
  const zFlangeStart = spineThick - motorFlangeT;
  const bPocketD = Math.min(p.bearingWidth + 0.3, spineThick * 0.40);
  // Strictly ascending layer Z-breaks in spine print frame (0 < wCore0 < bPocketD < wCore1 <= wDriveOuterPocket < zFlangeStart < spineThick)
  const wCore0 = Math.min(4.2, Math.max(3.6, bPocketD - 0.8));
  const wCore1 = Math.max(bPocketD + 2.2, Math.min(zFlangeStart - 1.5, spineThick - bPocketD, wCore0 + 7.2));
  // Belt-cover captive M4 hex nuts sit at wCoverNut = 10.0 mm (8.0 mm solid clamping depth -> fits on-hand M4×40 SHCS!)
  const wCoverNut = Math.min(zFlangeStart - 3.6, Math.max(wCore0 + 3.5, 10.0));
  // Dedicated outer drive-bearing seat depth so compact 4–5 mm bearings (623ZZ/624ZZ/685ZZ) never sit in an oversized 7.3–8.0 mm pocket!
  const wDriveOuterPocket = Math.max(wCore1, Math.min(zFlangeStart - 0.35, spineThick - bPocketD));
  const leadCenterW = 0.5 * (wCore0 + wCore1);
  const leadCenterX = spineInnerX + leadCenterW;
  // Printed standoff washer thickness so on-hand M4×12 SHCS gets exact 6.0 mm safe thread engagement into 775 motor!
  const motorMountSpacerT = Number(Math.max(0.0, 12.0 - motorFlangeT - (p.motorSafeThreadDepth || 6.0)).toFixed(2));

  // 5b. Double-Shear Removable Left Axle Support Bridge (-X side of all pulleys, V-guides & P_drive!)
  //     Outboard P_drive collar depth automatically accommodates the active snap-fit retention lip (`leftBridgeDrivePocketD`)
  //     so a full-width 608-2RS bearing ALWAYS clicks cleanly behind the retention lip across every filament preset!
  const driveCenterBoreR = Math.max(shaftClearanceR + 1.4, p.bearingOD * 0.5 - 2.8);
  const leftBridgeDriveSnapMetrics = computeSnapLipMetrics(
    mainBearingSnapLip,
    bearingPocketR,
    bearingPocketR + 4.5,
    1.5,
    driveCenterBoreR
  );
  const leftBridgeDrivePocketD = p.bearingWidth + (leftBridgeDriveSnapMetrics.active ? (0.15 + leftBridgeDriveSnapMetrics.totalH) : 0.30);
  const leftBridgeInnerX = -spineInnerX;
  const leftBridgeWall = 3.0;                                   // 3.0 mm solid wall under recessed M4 Nyloc nut seats
  const leftBridgeThick = 7.0;                                  // 7.0 mm plate (3.0 mm wall + 4.0 mm deep recessed hex nut pockets)
  const leftBridgeOuterX = leftBridgeInnerX - leftBridgeThick;
  const leftBridgeDriveOuterX = leftBridgeInnerX - (leftBridgeWall + leftBridgeDrivePocketD); // Full-depth snap-fit outboard pocket!
  const axleHeadSeatX = spineInnerX + wCore0;
  const axleNutSeatX = leftBridgeInnerX - leftBridgeWall;

  // Finalize exact axial X stacks for BOTH independent arch bolt sets (Main-to-Spine AND Embedded Cap-Studs!)
  {
    const xSpinePadRef = spineInnerX - 0.10;
    const xBridgePadRef = leftBridgeInnerX + 0.10;
    const availSpan = xSpinePadRef - xBridgePadRef;
    const mr = beltGuideRails.m4Recess;
    const onHandM4Hex = fM4.lengthsHex || [12, 16, 20, 30];
    const m4NutH = fM4.nutH || 3.0;
    // Joint 1: Main Rail (19a/19c) -> Spine (03) via M4×12 Hex Bolt from +X into 19a/19c upward Ø12 mm socket pocket!
    mr.spineNutSeatX = Number((xSpinePadRef - mr.spineNutW).toFixed(3));
    const minSpineBoltNeed = (axleHeadSeatX - mr.spineNutSeatX) + m4NutH + 0.3;
    mr.spineBoltLen = onHandM4Hex.find(L => L >= minSpineBoltNeed) || Math.ceil(minSpineBoltNeed / 5) * 5;
    // Joint 2: Embedded Outward Cap Studs (19a/19c -> 19b/19d) via M4×12 Hex Bolt pre-loaded in 19a/19c +X hex pocket!
    mr.capHeadSeatX = Number((xSpinePadRef - mr.studHeadDepth).toFixed(3));
    mr.capTopW = Number(Math.min(6.35, Math.max(5.20, availSpan * 0.408)).toFixed(3));
    mr.mainTopW = Number((availSpan - mr.capTopW - mr.partingGap).toFixed(3));
    mr.nutSeatX = Number((xBridgePadRef + mr.nutDepth).toFixed(3));
    const minCapBoltNeed = (mr.capHeadSeatX - mr.nutSeatX) + m4NutH + 0.3;
    mr.capBoltLen = onHandM4Hex.find(L => L >= minCapBoltNeed) || Math.ceil(minCapBoltNeed / 5) * 5;
    mr.boltLen = mr.spineBoltLen;
  }

  // Legacy V-guide sleeve metrics retained only for backwards-compatible structural tests
  const vGuideSleeve = {
    len: 5.34,
    rBarrel: miniBearingSafeLandR,
    rFlange: 6.50,
    flangeDia: 13.0,
    flangeH: 1.50,
    bevelH: 1.20,
    minArchDist: 10.0,
    minFrameEdgeDist: 10.0
  };

  // 6. Secondary Dry GT2 Timing Belt Drive + Dedicated Push-Down Backside Idler Tensioner (P_gt2)
  const beltPitch = 2.0;
  const motorPulleyPitchR = (p.motorPulleyTeeth * beltPitch) / (Math.PI * 2);
  const motorPulleyFlangeR = Math.max((p.motorPulleyFlangeOD || 16.0) * 0.5, motorPulleyPitchR + 1.6); // Verified Ø16.0 mm outer flange & hub!
  const drivenPulleyPitchR = (p.drivenPulleyTeeth * beltPitch) / (Math.PI * 2);
  const drivenPulleyFlangeR = drivenPulleyPitchR - 0.254 + 2.2;
  const gearRatio = p.drivenPulleyTeeth / p.motorPulleyTeeth;

  // Verified metal GT2 motor pulley geometry (15.8 mm total = 7.5 mm Ø16 hub acting as inner flange + 7.0 mm teeth/6.9 mm groove + 1.3 mm outer flange!)
  const drivenFlangeBot = 1.6;
  const drivenBeltSlotW = p.beltWidth + 1.0;
  const drivenTopBevel = 2.2;
  const drivenTopRim = 0.6;
  const drivenPulleyBodyW = drivenFlangeBot + drivenBeltSlotW + drivenTopBevel + drivenTopRim;
  const drivenBeltCenterZ = drivenFlangeBot + drivenBeltSlotW * 0.5;
  const drivenPulleyHubH = 0.8; // Compact +X hub paired with 1.8 mm stepped locking-collar thrust nose (keeps beltCoverOuterX compact for M4×40 SHCS!)
  const driveShaftCollarW = 7.0; // Positive M3×8 SHCS D-bore axial locking collar body (zero CA glue!)
  const leftDriveBearOuterX = leftBridgeInnerX - leftBridgeWall - p.bearingWidth - 0.1;
  const leftDriveBearInset = Math.max(0.2, leftDriveBearOuterX - leftBridgeDriveOuterX);
  const driveShaftCollarNoseH = Number(Math.max(1.8, leftDriveBearInset + 0.85).toFixed(2)); // Stepped inner-race thrust nose clears snap-fit rim, bearing seal & outer race!
  const driveShaftCollarTotalW = Number((driveShaftCollarW + driveShaftCollarNoseH).toFixed(2));

  const motorBossEndX = motorMountFaceX + p.motorBossLength;
  const motorShaftEndX = motorBossEndX + p.motorShaftLength;
  const motorPulleyHubW = p.motorPulleyHubWidth;                                            // Verified 7.5 mm
  const motorPulleyFlangeT = Number((p.motorPulleyFlangeThick || 1.3).toFixed(2));          // Verified 1.3 mm outer flange
  const motorPulleyBeltSlotW = Number(Math.max(p.beltWidth + 0.5, p.motorPulleyTotalWidth - motorPulleyHubW - motorPulleyFlangeT).toFixed(2)); // Verified 7.0 mm toothed / 6.9 mm groove!
  const motorPulleyToothedW = Number((motorPulleyFlangeT + motorPulleyBeltSlotW).toFixed(2)); // 8.3 mm (outer flange + toothed zone; hub face forms inner flange!)
  const motorPulleyBeltCenterLocal = Number((motorPulleyFlangeT + motorPulleyBeltSlotW * 0.5).toFixed(3)); // 4.80 mm from outer flange face!
  const motorPulleyHubInboard = p.motorPulleyOrientation === 'teeth-far';
  const minBeltPlaneForDriven = spineOuterX + drivenBeltCenterZ + 1.80; // Guarantees >= 1.9 mm 08b spacer & >= 1.1 mm 12d flange!
  const beltPlaneX = Number((motorPulleyHubInboard
    ? Math.max(minBeltPlaneForDriven, motorBossEndX + 0.75 + motorPulleyHubW + (motorPulleyBeltSlotW * 0.5))
    : Math.max(minBeltPlaneForDriven, motorBossEndX + 0.75 + motorPulleyBeltCenterLocal)
  ).toFixed(2));
  const motorPulleyMinX = motorPulleyHubInboard
    ? (beltPlaneX - motorPulleyBeltSlotW * 0.5 - motorPulleyHubW)
    : (beltPlaneX - motorPulleyBeltCenterLocal);
  const motorPulleyMaxX = motorPulleyMinX + p.motorPulleyTotalWidth;
  const motorPulleySetScrewX = motorPulleyHubInboard
    ? (motorPulleyMinX + motorPulleyHubW * 0.5)
    : (motorPulleyMaxX - motorPulleyHubW * 0.5);
  const motorPulleySpec = {
    totalW: p.motorPulleyTotalWidth,
    hubW: motorPulleyHubW,
    toothedW: motorPulleyToothedW,
    flangeT: motorPulleyFlangeT,
    flangeR: motorPulleyFlangeR,
    hubR: motorPulleyFlangeR, // Verified Ø16.0 mm hub OD == Ø16.0 mm flange OD!
    beltSlotW: motorPulleyBeltSlotW,
    beltCenterLocal: motorPulleyBeltCenterLocal,
    hubInboard: motorPulleyHubInboard,
    bossEndX: motorBossEndX,
    shaftEndX: motorShaftEndX,
    minX: Number(motorPulleyMinX.toFixed(2)),
    maxX: Number(motorPulleyMaxX.toFixed(2)),
    setScrewX: Number(motorPulleySetScrewX.toFixed(2)),
    bossClearanceMm: Number((motorPulleyMinX - motorBossEndX).toFixed(2)),
    shaftEngagementMm: Number((Math.min(motorShaftEndX, motorPulleyMaxX) - Math.max(motorBossEndX, motorPulleyMinX)).toFixed(2)),
    setScrewFromTipMm: Number((motorShaftEndX - motorPulleySetScrewX).toFixed(2))
  };
  const beltCoverOuterX = Math.max(
    beltPlaneX + (drivenPulleyBodyW - drivenBeltCenterZ) + drivenPulleyHubH + 0.05 + driveShaftCollarTotalW + 4.8,
    motorPulleyMaxX + 4.8
  ); // Clears driven 60T pulley + stepped M3 locking collar AND metal motor pulley hub by >= 1.6 mm inside 3.2 mm cover wall!
  const shaftFlatDepth = Math.min(1.0, Math.max(0.55, p.bearingID * 0.11)); // Positive D-flat torque lock on drive shaft & both pulleys!

  // Shared Stepped Inner-Race Drive-Shaft Locking Collar Spec (used by 08c, 08d, fasteners.js, 08e shaft & T3!)
  const collarRNose = Math.min(mainBearingSafeLandR, Math.max(shaftSnugR + 0.55, p.bearingInnerRaceOD * 0.5 - 0.22));
  const collarFlatX = shaftSnugR - shaftFlatDepth;
  const collarM3NutT = (fM3.nutH || 2.3) + 0.5; // 2.8 mm fits verified 2.3 mm M3 hex nut + 0.5 mm clearance
  const collarXNut0 = Math.max(collarFlatX + 1.6, collarRNose + 0.35); // Strictly outside thrust nose so top-drop M3 nut slot stays 100% unobstructed!
  const collarXNut1 = collarXNut0 + collarM3NutT;
  const collarOutR = Math.max(collarXNut1 + 2.4, shaftSnugR + 6.8, 11.2);
  const collarBossHalfY = Math.max(m3HexAF * 0.5 + 0.8, 3.8);
  const collarBossX = Math.sqrt(Math.max(1, collarOutR * collarOutR - collarBossHalfY * collarBossHalfY));
  const collarScrewCenterZ = 3.65; // Center of z = 1.9..5.4 mm bridged radial M3×8 passage from flat outer face (z = 0)
  const drivenPulleyEndXRef = beltPlaneX + (drivenPulleyBodyW - drivenBeltCenterZ) + drivenPulleyHubH;
  const leftCollarOuterX = Number((leftDriveBearOuterX - 0.05 - driveShaftCollarTotalW).toFixed(3));
  const rightCollarOuterX = Number((drivenPulleyEndXRef + 0.05 + driveShaftCollarTotalW).toFixed(3));
  const driveShaftCollarSpec = {
    bodyW: driveShaftCollarW,
    noseH: driveShaftCollarNoseH,
    totalW: driveShaftCollarTotalW,
    rNose: collarRNose,
    flatX: collarFlatX,
    m3NutT: collarM3NutT,
    xNut0: collarXNut0,
    xNut1: collarXNut1,
    colOutR: collarOutR,
    bossHalfY: collarBossHalfY,
    bossX: collarBossX,
    screwCenterZ: collarScrewCenterZ,
    leftBearOuterX: leftDriveBearOuterX,
    leftOuterX: leftCollarOuterX,
    leftScrewX: Number((leftCollarOuterX + collarScrewCenterZ).toFixed(3)),
    rightOuterX: rightCollarOuterX,
    rightScrewX: Number((rightCollarOuterX - collarScrewCenterZ).toFixed(3))
  };

  // Dedicated GT2 Backside Idler Tensioner (uses 1× on-hand 624ZZ 4×13×5 mm bearing inside support-free 45° flanged roller!)
  const gt2IdlerBearingOD = 13.0;
  const gt2IdlerBearingID = 4.0;
  const gt2IdlerBearingW = 5.0;
  const gt2IdlerBearingPocketR = Number(((gt2IdlerBearingOD * 0.5 + p.bearingFitClearance) * absBearingShrinkageScale).toFixed(4));
  const gt2IdlerR = 7.9;                                        // Ø15.8 mm smooth belt-contact roller (~1.33 mm wall over 624ZZ)
  const gt2IdlerFlangeR = 9.5;                                  // Ø19.0 mm retention flanges
  const gt2IdlerW = Math.max(p.beltWidth + 4.0, 10.0);          // Houses 6 mm GT2 belt + 45° top flange + 5 mm 624ZZ
  const gt2IdlerFlangeBot = 1.5;
  const gt2IdlerTopBevel = gt2IdlerFlangeR - gt2IdlerR;         // Exact 45.0° self-supporting conical upper flange (1.6 mm)!
  const gt2IdlerTopRim = 0.5;
  const gt2IdlerBeltCenterZ = gt2IdlerFlangeBot + 0.15 + 0.5 * (gt2IdlerW - gt2IdlerFlangeBot - 0.15 - gt2IdlerTopBevel - gt2IdlerTopRim);
  const gt2IdlerBoreR = Number(Math.min(5.85, gt2IdlerBearingPocketR - 0.65).toFixed(3)); // Ø11.70 mm stop bore (clears verified Ø11.0 mm 7 mm socket + 0.65 mm 624ZZ outer-race shelf!)
  const gt2IdlerBackWellR = Number(Math.min(6.50, gt2IdlerR - 1.40).toFixed(3));           // Ø13.00 mm backside tool well (1.40 mm radial wall, 45° self-supporting cone to stop bore!)
  const gt2IdlerBackMouthChamfer = 0.25;                                                   // Ø13.50 mm chamfered entry mouth (zero elephant's-foot pinch!)
  const gt2IdlerBackShelfThick = 0.50;                                                     // 0.50 mm bearing-stop ring backed by 0.65 mm 45° cone
  const gt2IdlerSnapMetrics = computeSnapLipMetrics(
    miniBearingSnapLip,
    gt2IdlerBearingPocketR,
    gt2IdlerFlangeR - 0.7,
    1.4,
    gt2IdlerBoreR
  );
  const gt2IdlerPocketDepth = Math.min(
    gt2IdlerW - 1.8,
    gt2IdlerBearingW + (gt2IdlerSnapMetrics.active ? (0.15 + gt2IdlerSnapMetrics.totalH) : 0.3)
  );
  const gt2IdlerBearingFaceOffset = gt2IdlerSnapMetrics.active ? gt2IdlerSnapMetrics.totalH : 0.1;
  const gt2SlotW = 11.4;
  const gt2FlangeT = 2.0;                                       // 2.0 mm -X retention flange recessed FLUSH inside spine pocket (ZERO protrusion into wet bay!)
  const gt2RecessD = 2.3;                                       // 2.3 mm face-up pocket on spine -X face (0.3 mm sub-flush so splash shroud seals flush!)
  const gt2BlockStartX = spineInnerX + (gt2RecessD - gt2FlangeT); // +0.30 mm recessed inside spineInnerX!
  const gt2FlangePadY = 1.25;                                   // +1.25 mm per-side Y retention lip inside recessed spine pocket
  const gt2FlangePadZ = 1.4;                                    // +1.4 mm per-side Z retention lip inside recessed spine pocket
  const gt2FlangeHalfW = (gt2SlotW - 2 * p.slidingClearance) * 0.5 + gt2FlangePadY;
  const gt2RecessHalfW = gt2FlangeHalfW + p.slidingClearance;
  const gt2BlockBotH = 7.5;
  const gt2BlockTopH = 7.5;
  const motorSlotTravel = 3.0;                                  // ±3.0 mm coarse motor slide (12 mm coarse + ~15 mm fine GT2 range!)

  // Lowered high-rigidity dry motor elevation: sits snugly on the dry rear chassis deck (+11.5 mm
  // solid cradle base above Z = tableBottomZ, still +60+ mm above waterline!)
  // Spine motor body recess widens to Ø46.0 mm to clear the verified Ø44.5 mm × 34 mm magnetic flux ring cleanly!
  const motorZ = Math.min(pDrive.z, Number((tableBottomZ + p.motorOD * 0.5 + 11.5).toFixed(2)));
  const dzMot = motorZ - pDrive.z;
  const motorRecessR = Math.max(p.motorOD * 0.5 + 1.2, (p.motorFluxRingOD || p.motorOD) * 0.5 + 0.75);

  // Pre-compute rear sump & cradle-overlap geometry so exact 2D belt selection also guarantees
  // ample left-bridge tenon length AND rear wet-belt splash baffle clearance across ALL motor presets!
  const wallT = p.wallThickness;
  const boltNutH = activeFastSpec.nutH || 3.0; // Verified 3.0 mm M4 hex nut, 3.9 mm M5 hex nut, 2.3 mm M3 hex nut!
  const boltHexCircumR = boltHexAF / Math.sqrt(3);
  const fullBayWallT = Math.max(4.0, wallT);
  const vaultNutHalfY = boltHexAF * 0.5 + 0.15;
  const vaultCornerPadX = boltHexCircumR + 1.0;
  const rearDeckOuterMarginX = Math.max(vaultCornerPadX + fullBayWallT + 0.2, 9.4);

  // Place 11_motor_rear_cradle & 11b_motor_clamp_strap cleanly BEHIND the motor's side cooling vents (e.g. 17..25 mm from rear
  // on the 70 mm 775 DC motor -> cradle sits at 1..15 mm from rear with +2.0 mm open air margin before the vents = 0% blockage!)
  const motorRearX = motorMountFaceX - p.motorLength;
  const hasMotorVents = p.motorVentWidth > 0.5 && p.motorVentFromRear >= 11.5;
  const motorVentMinX = motorRearX + p.motorVentFromRear;
  const motorVentMaxX = motorVentMinX + p.motorVentWidth;
  const motorCradleWidthX = hasMotorVents
    ? Number(Math.min(16.0, Math.max(11.0, p.motorVentFromRear - 3.0)).toFixed(1))
    : 16.0;
  const motorCradleEarOffsetX = motorCradleWidthX * 0.5 + 4.3;
  const rawMotorCradleCenterX = hasMotorVents
    ? (motorRearX + 1.0 + motorCradleWidthX * 0.5)
    : (motorRearX + 12.5);
  const maxMotorCradleCenterX = spineInnerX - p.slidingClearance - motorCradleEarOffsetX - vaultCornerPadX - 2.8;
  const clampedMotorCradleCenterX = Math.min(rawMotorCradleCenterX, maxMotorCradleCenterX);
  const motorVentSpec = {
    enabled: hasMotorVents,
    motorRearX: Number(motorRearX.toFixed(2)),
    ventMinX: Number(motorVentMinX.toFixed(2)),
    ventMaxX: Number(motorVentMaxX.toFixed(2)),
    cradleMinX: Number((clampedMotorCradleCenterX - motorCradleWidthX * 0.5).toFixed(2)),
    cradleMaxX: Number((clampedMotorCradleCenterX + motorCradleWidthX * 0.5).toFixed(2)),
    cradleVentClearanceMm: hasMotorVents
      ? Number((motorVentMinX - (clampedMotorCradleCenterX + motorCradleWidthX * 0.5)).toFixed(2))
      : null
  };
  const minDeckBoltX = clampedMotorCradleCenterX - motorCradleEarOffsetX;
  const motorCradleBoltOffsetY = p.motorOD * 0.5 + 6.8;
  const cradleLipOutYEst = motorCradleBoltOffsetY + (boltHexAF * 0.5 + 0.15) + 0.5 + 1.3 + p.slidingClearance + 2.4;
  const cradleEarHalfYEst = motorSlotTravel + 7.2;

  let beltRearAtDeckY = p3.y + idlerBeltFlangeR + 4.0;
  if (primaryBelt.botRearExitSeg) {
    const seg = primaryBelt.botRearExitSeg;
    const tDeck = Math.max(0, Math.min(1, (tableBottomZ - seg.bz) / Math.max(1e-4, seg.az - seg.bz)));
    beltRearAtDeckY = Math.max(beltRearAtDeckY, seg.by + tDeck * (seg.ay - seg.by));
  } else {
    const tClimb = (tableBottomZ - p3.z) / Math.max(1, p8.z - p3.z);
    beltRearAtDeckY = p3.y + tClimb * (p8.y - p3.y) + idlerBeltFlangeR;
  }
  const sumpInnerMaxY = Math.ceil(Math.max(p3.y + idlerBeltFlangeR + 4.5, beltRearAtDeckY + 4.5));
  const sumpRearWallOuterY = sumpInnerMaxY + Math.max(5.0, wallT + 1.0);
  const spineSlotMinY = sumpRearWallOuterY + 4.5; // >= 9.5 mm waterproof solid wall + rear glue seam ahead of C-frame mortises!
  const leftSlotMinY = spineSlotMinY;
  const cradleBodyOverlapsLeftBridgeX = (clampedMotorCradleCenterX + motorCradleWidthX * 0.5) > (leftBridgeOuterX - 1.5);
  const cradleEarOverlapsLeftBridgeX = (clampedMotorCradleCenterX + motorCradleEarOffsetX + 4.5) > (leftBridgeOuterX - 1.5);

  // Place GT2 vertical tensioner slot STRICTLY clear of P_drive bearing pocket, 60T driven pulley flange,
  // rear smooth omega-wrap idlers (P7 & P8), AND the full rear sealing wall of 06_full_splash_shroud.stl
  // so the shroud's entire 270° perimeter seals flush onto 100% solid unbroken ABS-GF spine face (ZERO GT2 slot/recess overlap!)
  const driveBossRPre = bearingPocketR + 5.0;
  const rBossIdlerPre = Math.max(15.5, idlerBeltPulleyR + 2.5, idlerSocketR + 4.8);
  const yBridgeRearPre = Math.max(
    pDrive.y + driveBossRPre + 2.5,
    Math.max(p7.y, p8.y) + Math.max(15.5, idlerBeltPulleyR + 2.0)
  );
  const zDriveTopPre = Math.max(pDrive.z + driveBossRPre + 2.5, p7.z + rBossIdlerPre);
  const rBridgeP7Pre = Math.min(16, Math.max(10, Math.floor(rBossIdlerPre)));
  const p7BridgeCornerRPre = Math.hypot((yBridgeRearPre - rBridgeP7Pre) - p7.y, (zDriveTopPre - rBridgeP7Pre) - p7.z) + rBridgeP7Pre + 1.6;
  const shroudP7InRPre = Math.max(idlerBeltFlangeR + primaryBeltT + 1.8, yBridgeRearPre - p7.y + 2.2, p7BridgeCornerRPre);
  const shroudRearOutYPre = p7.y + shroudP7InRPre + 2.6;
  const gt2KnobOuterRPre = Number(Math.min(6.75, Math.max(6.2, leadCenterW - 0.20)).toFixed(2));
  const minGt2TensY = Math.ceil(Math.max(
    pDrive.y + bearingPocketR + 17.0,
    pDrive.y + bearingPocketR + gt2SlotW * 0.5 + 3.5,
    pDrive.y + drivenPulleyFlangeR + gt2IdlerFlangeR + 1.4,
    Math.max(p7.y, p8.y) + idlerHexCircumR + 8.5 + gt2SlotW * 0.5,
    Math.max(p7.y, p8.y) + idlerBeltFlangeR + gt2FlangeHalfW + 2.0,
    shroudRearOutYPre + gt2RecessHalfW + 1.2,
    shroudRearOutYPre + gt2KnobOuterRPre + 1.4
  ));

  // Helper: computes exact angled-belt GT2 tangent heights & travel window for candidate (motorYCand, gt2TensYCand)
  const evalAngledGt2Envelope = (motorYCand, gt2TensYCand) => {
    const dyC = motorYCand - pDrive.y;
    const cDist = Math.hypot(dyC, dzMot);
    const phiC = Math.atan2(dzMot, dyC);
    const cosPhiC = Math.cos(phiC);
    const sinPhiC = Math.sin(phiC);
    const sinAC = Math.max(-0.95, Math.min(0.95, (drivenPulleyPitchR - motorPulleyPitchR) / Math.max(1, cDist)));
    const cosAC = Math.sqrt(Math.max(1e-6, 1 - sinAC * sinAC));
    const nyTop = sinAC * cosPhiC - cosAC * sinPhiC;
    const nzTop = cosAC * cosPhiC + sinAC * sinPhiC;
    const nyBot = sinAC * cosPhiC + cosAC * sinPhiC;
    const nzBot = sinAC * sinPhiC - cosAC * cosPhiC;
    const relY = gt2TensYCand - pDrive.y;
    const topLineZ = pDrive.z + (drivenPulleyPitchR - relY * nyTop) / Math.max(0.35, nzTop);
    const botLineZ = pDrive.z + (drivenPulleyPitchR - relY * nyBot) / Math.min(-0.35, nzBot);
    const zMaxC = Math.ceil(topLineZ + (0.7 + gt2IdlerR + 1.5) / Math.max(0.4, nzTop));
    const zMinC = Math.max(
      tableBottomZ + gt2BlockBotH + 6.5,
      Math.ceil(botLineZ + (0.7 + 3.0 + gt2IdlerFlangeR) / Math.max(0.4, Math.abs(nzBot)))
    );
    return {
      cDist,
      topLineZ,
      botLineZ,
      zMax: zMaxC,
      zMin: zMinC,
      slotZMin: zMinC - gt2BlockBotH - 0.5,
      slotZMax: zMaxC + gt2BlockTopH + 0.5
    };
  };

  // Choose the most compact standard GT2 belt whose exact 2D angled layout satisfies ALL clearances:
  //   1. Driven-to-motor pulley & primary-belt radial clearance
  //   2. >= 3.8 mm solid ABS-GF spine web between gt2Slot and lowered motorBodyRecess (exact 2D corner distance!)
  //   3. >= 2.5 mm radial clearance between 12c GT2 idler at lowest stroke and 20T motor pinion flange
  //   4. >= 14 mm clearance from P8 flange + room for the drop-in wet-belt rear splash baffle & left-bridge tenon!
  const minCenterRadial = Math.max(
    drivenPulleyFlangeR + motorPulleyPitchR + 18.0,
    driveBeltPulleyR + primaryBeltT + p.motorOD * 0.5 + 15.0,
    Math.abs(dzMot) + 28.0
  );
  let motorBeltLengthMm = STANDARD_GT2_BELTS_MM[STANDARD_GT2_BELTS_MM.length - 1];
  let motorBeltCenterDist = Math.max(minCenterRadial + 2.0, 96.0);
  let motorY = pDrive.y + Math.sqrt(Math.max(100, motorBeltCenterDist * motorBeltCenterDist - dzMot * dzMot));
  let gt2TensY = minGt2TensY;
  let gt2Env = evalAngledGt2Envelope(motorY, gt2TensY);

  let foundBelt = false;
  for (let i = 0; i < STANDARD_GT2_BELTS_MM.length && !foundBelt; i++) {
    const L = STANDARD_GT2_BELTS_MM[i];
    const Cstraight = solveBeltCenterDistance(L, motorPulleyPitchR * 2, drivenPulleyPitchR * 2);
    // Prefer ~2.8 mm snugger than straight center distance (ideal mid-stroke idler engagement!),
    // relaxing gently down to 1.4 mm if it keeps the compact GT2-280 belt with >= 3.0 mm solid ABS-GF spine web!
    for (const snug of [2.8, 2.3, 1.8, 1.4]) {
      const Ccand = Cstraight - snug;
      if (Ccand < minCenterRadial) continue;
      const dyCand = Math.sqrt(Math.max(0, Ccand * Ccand - dzMot * dzMot));
      const mYCand = pDrive.y + dyCand;
      const mYMin = mYCand - motorSlotTravel;

      // Exact P8-to-motor corridor check (space for drop-in rear splash baffle + cooling air gap)
      if (Math.hypot(mYMin - p8.y, motorZ - p8.z) < motorRecessR + idlerBeltFlangeR + 14.0) continue;
      if (mYMin - p.motorOD * 0.5 < leftSlotMinY + 24.0) continue;
      // Ensure left-bridge tenon stays >= 13.0 mm long even on compact BLDC-3536 motors where cradle overlaps -X
      if (cradleBodyOverlapsLeftBridgeX) {
        const leftMaxCand = Math.floor(mYCand - cradleLipOutYEst - motorSlotTravel - 4.5);
        if (leftMaxCand < leftSlotMinY + 13.0) continue;
      }

      const envCand = evalAngledGt2Envelope(mYCand, minGt2TensY);
      if (envCand.zMax - envCand.zMin < 10.0) continue;

      // Exact 2D distance from motorRecess center at -motorSlotTravel to gt2Slot & shallow -X flange recess
      const slotRightY = minGt2TensY + gt2SlotW * 0.5;
      const nearSlotZ = Math.max(envCand.slotZMin, Math.min(envCand.slotZMax, motorZ));
      const distToSlot = Math.hypot(Math.max(0, mYMin - slotRightY), motorZ - nearSlotZ);
      if (distToSlot < motorRecessR + 3.0) continue;
      const recRightY = minGt2TensY + gt2RecessHalfW;
      const nearRecZ = Math.max(envCand.zMin - gt2BlockBotH - gt2FlangePadZ - p.slidingClearance, Math.min(envCand.zMax + gt2BlockTopH + gt2FlangePadZ + p.slidingClearance, motorZ));
      const distToRecess = Math.hypot(Math.max(0, mYMin - recRightY), motorZ - nearRecZ);
      if (distToRecess < motorRecessR + 1.4) continue;

      // Exact 2D distance from motor pinion at -motorSlotTravel to 12c idler at lowest stroke (zMin)
      const distToIdler = Math.hypot(mYMin - minGt2TensY, motorZ - envCand.zMin);
      if (distToIdler < motorPulleyFlangeR + gt2IdlerFlangeR + 2.5) continue;

      motorBeltLengthMm = L;
      motorBeltCenterDist = Ccand;
      motorY = mYCand;
      gt2TensY = minGt2TensY;
      gt2Env = envCand;
      foundBelt = true;
      break;
    }
  }

  // Re-evaluate final GT2 vertical envelope (capped at 12.0 mm travel so on-hand M5×30 Hex + 12b knob clear zMotorTop!)
  const gt2TopLineZ = gt2Env.topLineZ;
  const gt2BotLineZ = gt2Env.botLineZ;
  const gt2ZMax = gt2Env.zMax;
  const gt2MaxTravel = Math.min(12.0, Math.max(8.0, gt2ZMax - gt2Env.zMin));
  const gt2ZMin = gt2ZMax - gt2MaxTravel;
  const gt2TravelPos = Math.max(0.0, Math.min(gt2MaxTravel, p.gt2TensionerPosMm));
  const gt2IdlerZ = gt2ZMax - gt2TravelPos;
  const gt2SlotZMin = gt2ZMin - gt2BlockBotH - 0.5;
  const gt2SlotZMax = gt2ZMax + gt2BlockTopH + 0.5;
  const gt2RecessZMin = gt2ZMin - gt2BlockBotH - gt2FlangePadZ - p.slidingClearance;
  const gt2RecessZMax = gt2ZMax + gt2BlockTopH + gt2FlangePadZ + p.slidingClearance;
  const gt2NutZBot = Math.max(gt2SlotZMax + 2.6, gt2RecessZMax + 1.8);
  const gt2NutZTop = gt2NutZBot + 4.4; // Captive M5 hex nut pocket (verified 3.9 mm M5 nut + 0.5 mm clearance!)
  const gt2LeadBoltLenMm = 30;         // Verified on-hand M5×30 Hex Bolt!

  // Solve active, knob-only min/max, and combined (motor-slot + knob) min/max GT2 belt lengths on angled axis!
  const secondaryBelt = solveSecondaryGT2BeltLoop(
    pDrive.y, pDrive.z, motorY, motorZ, drivenPulleyPitchR, motorPulleyPitchR, gt2TensY, gt2IdlerZ, gt2IdlerR, 1.4
  );
  const gt2KnobMinSol = solveSecondaryGT2BeltLoop(
    pDrive.y, pDrive.z, motorY, motorZ, drivenPulleyPitchR, motorPulleyPitchR, gt2TensY, gt2ZMax, gt2IdlerR, 1.4
  );
  const gt2KnobMaxSol = solveSecondaryGT2BeltLoop(
    pDrive.y, pDrive.z, motorY, motorZ, drivenPulleyPitchR, motorPulleyPitchR, gt2TensY, gt2ZMin, gt2IdlerR, 1.4
  );
  const gt2TotalMinSol = solveSecondaryGT2BeltLoop(
    pDrive.y, pDrive.z, motorY - motorSlotTravel, motorZ, drivenPulleyPitchR, motorPulleyPitchR, gt2TensY, gt2ZMax, gt2IdlerR, 1.4
  );
  const gt2TotalMaxSol = solveSecondaryGT2BeltLoop(
    pDrive.y, pDrive.z, motorY + motorSlotTravel, motorZ, drivenPulleyPitchR, motorPulleyPitchR, gt2TensY, gt2ZMin, gt2IdlerR, 1.4
  );

  const gt2IdlerLeftFaceX = beltPlaneX + gt2IdlerBeltCenterZ - gt2IdlerW;
  const gt2IdlerBearingStartX = gt2IdlerLeftFaceX + gt2IdlerBearingFaceOffset;
  const gt2Tensioner = {
    y: gt2TensY,
    zMin: gt2ZMin,
    zMax: gt2ZMax,
    zActive: gt2IdlerZ,
    maxTravelMm: gt2MaxTravel,
    posMm: gt2TravelPos,
    slotW: gt2SlotW,
    flangeT: gt2FlangeT,
    recessD: gt2RecessD,
    blockStartX: gt2BlockStartX,
    flangePadY: gt2FlangePadY,
    flangePadZ: gt2FlangePadZ,
    recessHalfW: gt2RecessHalfW,
    recessZMin: gt2RecessZMin,
    recessZMax: gt2RecessZMax,
    slotZMin: gt2SlotZMin,
    slotZMax: gt2SlotZMax,
    blockBotH: gt2BlockBotH,
    blockTopH: gt2BlockTopH,
    nutZBot: gt2NutZBot,
    nutZTop: gt2NutZTop,
    leadBoltLenMm: gt2LeadBoltLenMm,
    bearingOD: gt2IdlerBearingOD,
    bearingID: gt2IdlerBearingID,
    bearingW: gt2IdlerBearingW,
    bearingPocketR: gt2IdlerBearingPocketR,
    boreR: gt2IdlerBoreR,
    backCounterboreR: gt2IdlerBackWellR,
    backMouthChamfer: gt2IdlerBackMouthChamfer,
    backShelfThick: gt2IdlerBackShelfThick,
    idlerR: gt2IdlerR,
    idlerFlangeR: gt2IdlerFlangeR,
    idlerW: gt2IdlerW,
    idlerFlangeBot: gt2IdlerFlangeBot,
    idlerTopBevel: gt2IdlerTopBevel,
    idlerTopRim: gt2IdlerTopRim,
    idlerBeltCenterZ: gt2IdlerBeltCenterZ,
    idlerLeftFaceX: gt2IdlerLeftFaceX,
    bearingStartX: gt2IdlerBearingStartX,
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

  // 8. Monolithic 100% Support-Free Waterproof Water Sump (Parameterized Width & Front-Extended Depth!)
  //    & Integrated Rear Mortise Chassis (Dual-Chamber 43° Lightening Vault + Raised Sump Drip Dams + Baffle Slot!)
  const minSumpInnerMinX = -Math.max(29.0, Math.abs(leftBridgeOuterX) + 14.5);
  const minSumpInnerMaxX = spineOuterX + 4.7; // Lower jaw of C-Frame dips cleanly inside seamless wet tub!
  const minSumpLeftOuterX = Math.floor((minSumpInnerMinX - Math.max(4.5, wallT)) * 2) / 2;
  const minSumpRightOuterX = Math.ceil(Math.max(
    minSumpInnerMaxX + wallT,
    spineOuterX + p.slidingClearance + 9.25
  ) * 2) / 2;
  const minSumpOuterW = minSumpRightOuterX - minSumpLeftOuterX;
  const extraSumpW = Math.max(0, p.sumpWidth - minSumpOuterW);
  // Distribute extra user width symmetrically around blade plane (keeping crisp 0.5 mm rounding!)
  const extraLeftW = extraSumpW <= 0.55
    ? Number(extraSumpW.toFixed(2))
    : Number((Math.round(extraSumpW * 0.5 * 2) / 2).toFixed(2));
  const extraRightW = Number(Math.max(0, extraSumpW - extraLeftW).toFixed(2));
  const sumpLeftOuterX = Number((minSumpLeftOuterX - extraLeftW).toFixed(2));
  const sumpRightOuterX = Number((minSumpRightOuterX + extraRightW).toFixed(2));
  const sumpInnerMinX = Number((minSumpInnerMinX - extraLeftW).toFixed(2));
  const sumpInnerMaxX = Number((minSumpInnerMaxX + extraRightW).toFixed(2));
  const rearChassisLeftX = Math.floor(Math.min(
    sumpLeftOuterX,
    motorMountFaceX - p.motorLength - (p.motorRearProtrusion || 0) - 2.0,
    minDeckBoltX - rearDeckOuterMarginX
  ) * 2) / 2;

  // Front-extended water bath depth (all added depth extends FORWARD ahead of the cutting blade to catch splash!)
  const splitTenonDepthPre = 7.0;
  const frontDoveDepthPre = 5.5;
  const maxBaseBedSpanPre = Math.max(p.bedWidth, p.bedDepth) - 6.0;
  const maxReachFrontYPre = Math.ceil((sumpRearWallOuterY + splitTenonDepthPre + frontDoveDepthPre) - maxBaseBedSpanPre);
  const minSumpInnerMinY = Math.floor(Math.min(
    p1.y - idlerBeltPulleyR - primaryBeltT - 2.2,
    pinchLowBridgeFrontY - 5.5
  ));
  const minSumpOuterMinY = minSumpInnerMinY - wallT;
  const desiredSumpOuterMinY = Math.round(sumpRearWallOuterY - p.sumpDepth);
  const sumpOuterMinY = Math.max(maxReachFrontYPre, Math.min(minSumpOuterMinY, desiredSumpOuterMinY));
  const sumpInnerMinY = sumpOuterMinY + wallT;
  const sumpOuterWidthMm = Number((sumpRightOuterX - sumpLeftOuterX).toFixed(1));
  const sumpOuterDepthMm = Number((sumpRearWallOuterY - sumpOuterMinY).toFixed(1));
  const sumpInnerWidthMm = Number((sumpInnerMaxX - sumpInnerMinX).toFixed(1));
  const sumpInnerDepthMm = Number((sumpInnerMaxY - sumpInnerMinY).toFixed(1));
  const sumpFrontAheadBladeMm = Number((frontCutY - sumpInnerMinY).toFixed(1));

  // Ensure rear chassis extends far enough behind lowered motor to maintain >= 4.8 mm solid spine web
  // around the lower-rear belt-cover mounting bolt (which clamps at tableBottomZ + 7.5 mm)!
  const minClearCoverR = motorRecessR + boltHexCircumR + 4.8;
  const coverRearBotZMin = tableBottomZ + 7.5;
  const maxDzCovBot = Math.max(0, motorZ - coverRearBotZMin);
  const minDyCovBot = Math.sqrt(Math.max(0, minClearCoverR * minClearCoverR - maxDzCovBot * maxDzCovBot));
  const desiredCoverRearY = Math.max(motorY + motorSlotTravel + 18.5, motorY + motorSlotTravel + Math.ceil(minDyCovBot) + 0.5);

  const motorRecessMaxY = motorY + motorSlotTravel + motorRecessR;
  const cradleBaseMaxY = motorY + motorCradleBoltOffsetY + (boltHexAF * 0.5 + 0.15) + 0.5;
  const rearChassisOuterY = Math.ceil(Math.max(
    motorY + p.motorOD * 0.5 + 7.5,
    motorRecessMaxY + 3.0,
    motorY + boltHexCircumR + 13.0,
    desiredCoverRearY + 6.5,
    cradleBaseMaxY + 1.2 // Guarantees 100% flush rear-deck seating under lowered 11_motor_rear_cradle!
  ));

  // Top-seated laser-round Ø10.0 mm vertical drain port feeding a bridged horizontal side-exit chute + 6 mm anti-wick pour spout out -X!
  // Tall ergonomic dry-hand TPU pull-stem rises +16 mm ABOVE the static waterline (and clears P1's axle nut even on M6–M8 no-bushing presets!)
  const p1NutMinX = leftBridgeInnerX - leftBridgeWall - (idlerBoltDia * 1.25);
  const drainClearOfP1Nut = p1NutMinX >= (sumpInnerMinX + 6.8 + 5.8);
  const drainStemMaxZ = drainClearOfP1Nut
    ? (pinchLowBottomZ - 14.0)
    : Math.min(pinchLowBottomZ - 14.0, p1.z - idlerHexCircumR - 2.2);
  const drainStemTopZ = Math.min(drainStemMaxZ, Math.max(waterLevelZ + 16.0, baseFloorZ + 48.0));
  const drainPort = {
    x: sumpInnerMinX + 6.8,
    y: sumpInnerMinY + 8.5,
    boreR: 5.0,
    capR: 6.8,
    chuteZBot: 1.5,
    chuteZTop: 5.5,
    chuteHalfW: 5.0,
    spoutLen: 6.0,
    stemTopZ: drainStemTopZ
  };

  // Integral seamless sump-floor cradle pockets supporting BOTH cframe_drive_spine & cframe_left_bridge under P2!
  // Upgraded to 7.5 mm deep lateral anti-shift cheeks (strictly clear of P2's socket pocket above!).
  const rBossIdlerRef = Math.max(15.5, idlerBeltPulleyR + 2.5, idlerSocketR + 4.8);
  const zP2Bot = Math.max(baseFloorZ + 4.0, p2.z - rBossIdlerRef);
  const zP2LipTop = Math.min(p2.z - idlerSocketR - 1.5, zP2Bot + 7.5);
  const sumpCradle = {
    yMin: p2.y - 14.0,
    yMax: p2.y + 14.0,
    zSeat: zP2Bot,
    zLipTop: Math.max(zP2Bot + 4.0, zP2LipTop)
  };

  // 9. Parametric Worktable Envelope (User-Adjustable Front-to-Back Depth w/ Adaptive Tapered Cantilever Beams & Rear 45° Slot-In Mount!),
  //    Integral Corbelled Support Wings, Sloped Sump Interior Floor, 3-Station Universal 45° Vertical Dovetail Rails, & 45° Throat Insert
  // Guarantee >= 36 mm lateral worktable overhang past wider water baths so twin rear wing catch pockets always stay intact!
  const tableHalfW = Math.max(p.tableWidth * 0.5, Math.abs(sumpLeftOuterX) + 36.0, sumpRightOuterX + 36.0);
  // Rear edge of worktable stops cleanly in front of the rear ring blade & belt spine!
  const tableMaxY = Math.floor(rearCutY - 6.5);
  // Front edge extends per `p.tableDepth` (clamped only against the front water sump rim so the front locating skirt always fits!)
  const maxTableMinY = Math.floor(Math.min(sumpOuterMinY - 12.0, frontCutY - 32.0));
  const minTableDepthMm = tableMaxY - maxTableMinY;
  const desiredTableMinY = Math.round(tableMaxY - p.tableDepth);
  const tableMinY = Math.min(maxTableMinY, desiredTableMinY);
  const tableDepthMm = tableMaxY - tableMinY;
  const tableFrontReachMm = frontCutY - tableMinY;
  const tableSlotHalfW = bladeThickness * 0.5 + 2.8;

  // Gentle 100% support-free interior sump floor slant draining straight toward the front-left Ø10 mm drain port!
  // Anchored at (sumpInnerMinX, sumpInnerMinY) = zFloor (10.5 mm), rising cleanly (~2.4 mm) while staying strictly below
  // zSeat (C-frame cradle floor), >= 5 mm below P2's bottom belt, AND keeping the PETG White plate under 1 kg!
  const sumpMaxRiseZ = Math.max(1.2, Math.min(2.5, sumpCradle.zSeat - baseFloorZ - 0.9));
  const sumpSlopeX = Math.min(0.014, (sumpMaxRiseZ * 0.30) / Math.max(20.0, sumpInnerMaxX - sumpInnerMinX));
  const sumpSlopeY = Math.min(0.010, (sumpMaxRiseZ * 0.70) / Math.max(40.0, sumpInnerMaxY - sumpInnerMinY));
  const sumpFloorSlope = {
    enabled: sumpMaxRiseZ >= 1.2,
    originX: sumpInnerMinX,
    originY: sumpInnerMinY,
    gx: sumpSlopeX,
    gy: sumpSlopeY,
    maxRiseZ: sumpSlopeX * (sumpInnerMaxX - sumpInnerMinX) + sumpSlopeY * (sumpInnerMaxY - sumpInnerMinY)
  };

  // Symmetric support-free <=43-deg corbelled worktable wings on housing_sump_base cut BOTH left & right table cantilevers
  // and house twin 45° rear undercut catch slots so the thick worktable slots in at the back & pushes down at the front!
  const tableWings = {
    leftX: Math.min(sumpLeftOuterX, Math.max(-tableHalfW + 18.0, sumpLeftOuterX - 17.5)),
    rightX: Math.max(sumpRightOuterX, Math.min(tableHalfW - 18.0, sumpRightOuterX + 18.5)),
    minY: Math.max(pinchLowBackYAtSaddle + p.slidingClearance / lowCos + 2.5, Math.min(-36.0, tableMaxY - 102.0)),
    maxY: tableMaxY - 1.5
  };

  // Twin 100% Support-Free 45° Rear Undercut Wing Catch Slots on 01_water_sump_base.stl
  // + Matching 45° Underside Rear Locking Tongues on 02_removable_worktable.stl (NO front legs needed!)
  // Install: tilt front slightly up, slide twin rear tongues back into the 45° wing pockets, then push front straight down onto sump rim!
  const wtWingFullZ = tableBottomZ - 12.5;
  const wtPocketDepth = 10.0;
  const wtPocketLipH = 2.0;
  const wtPocketOverhangY = wtPocketDepth - wtPocketLipH; // 8.0 mm over 8.0 mm rise -> exact 45.0° support-free roof!
  const wtPocketYBack = tableWings.maxY - 3.6;
  const wtPocketYLip = wtPocketYBack - wtPocketOverhangY;
  const wtPocketYFront = wtPocketYLip - 15.5;
  const wtLeftPocketX0 = tableWings.leftX + 3.6;
  const wtLeftPocketX1 = sumpLeftOuterX - 2.6;
  const wtRightPocketX0 = sumpRightOuterX + 2.6;
  const wtRightPocketX1 = tableWings.rightX - 3.6;
  const worktableRearSlots = {
    enabled: (wtLeftPocketX1 - wtLeftPocketX0 >= 10.0) &&
             (wtRightPocketX1 - wtRightPocketX0 >= 10.0) &&
             (wtPocketYFront > tableWings.minY + 12.0),
    wingFullZ: wtWingFullZ,
    pocketDepth: wtPocketDepth,
    zFloor: tableBottomZ - wtPocketDepth,
    zLipBot: tableBottomZ - wtPocketLipH,
    lipH: wtPocketLipH,
    overhangY: wtPocketOverhangY,
    yFront: wtPocketYFront,
    yLip: wtPocketYLip,
    yBack: wtPocketYBack,
    leftX0: wtLeftPocketX0,
    leftX1: wtLeftPocketX1,
    rightX0: wtRightPocketX0,
    rightX1: wtRightPocketX1
  };

  // Modular 3-Station Universal 45° Vertical Male Dovetail Rail System on 01_water_sump_base.stl (100% support-free!):
  //   All 3 stations share the EXACT SAME universal 24 mm neck -> 35 mm outer head × 5.5 mm deep 45° dovetail profile:
  //   1. Front-Right Side Rail  (X = 35.5 -> 41.0, 20 mm tall): forward control pod (24_side_control_pod)
  //   2. Rear-Right Side Rail   (X = 35.5 -> 41.0, 20 mm tall): independent slide-on PWM speed control bay (23a + 23d)
  //   3. Rear Back-Wall Rail    (Y = rearWall -> +5.5, ELONGATED 40–50 mm tall for heavy PSU grip!): independent PSU backpack (22a + 22d)
  const railWingOutMax = Math.max(sumpLeftOuterX - tableWings.leftX, tableWings.rightX - sumpRightOuterX);
  const railWingBotEst = Math.min(tableBottomZ - 40.0, wtWingFullZ - Math.ceil(railWingOutMax * 1.08));
  const sideRailDepth = 5.5;
  const sideRailNeckHalfY = 12.0; // 24.0 mm universal dovetail root neck
  const sideRailHeadHalfY = sideRailNeckHalfY + sideRailDepth; // 35.0 mm universal outer dovetail face!
  const sideRailZCorbelBot = Math.max(baseFloorZ + 4.0, 14.5);
  const sideRailZCorbelMid = sideRailZCorbelBot + sideRailDepth; // 45.0° outward corbel stage
  const sideRailZRailBot = sideRailZCorbelMid + sideRailDepth;   // 45.0° dovetail cheek flare stage
  const sideRailH = Math.min(20.0, Math.max(12.0, Math.floor((railWingBotEst - sideRailZRailBot - 6.0) * 0.5)));
  const sideRailZRailTop = sideRailZRailBot + sideRailH;
  const sideRailCenterY = Math.round(Math.max(
    tableWings.minY + 4.0 + sideRailHeadHalfY + 3.0,
    Math.min(tableWings.maxY - 4.0 - sideRailHeadHalfY - 3.0, -4.0)
  ));
  const sideAccessoryRail = {
    enabled: (railWingBotEst - sideRailZRailTop) >= (sideRailH + 5.0),
    wallX: sumpRightOuterX,
    centerY: sideRailCenterY,
    neckHalfY: sideRailNeckHalfY,
    headHalfY: sideRailHeadHalfY,
    depth: sideRailDepth,
    zCorbelBot: sideRailZCorbelBot,
    zCorbelMid: sideRailZCorbelMid,
    zRailBot: sideRailZRailBot,
    zRailTop: sideRailZRailTop,
    railH: sideRailH,
    podLenY: 56.0
  };
  // Station 1a: Forward-Right Universal 45° Vertical Dovetail Rail on the front-extended water bath wall!
  // Positions 24_side_control_pod (podLenY = 56.0 mm) exactly 20.0 mm recessed behind the water bath front face (sumpOuterMinY)!
  const frontPodRecessMm = 20.0;
  const frontSideCenterY = Number((sumpOuterMinY + frontPodRecessMm + sideAccessoryRail.podLenY * 0.5).toFixed(2));
  const frontSideAccessoryRail = {
    enabled: sideAccessoryRail.enabled &&
             ((frontSideCenterY - sideRailHeadHalfY) > (sumpOuterMinY + 6.5)) &&
             ((frontSideCenterY + sideRailHeadHalfY) < (sideRailCenterY - sideRailHeadHalfY - 6.0)),
    wallX: sumpRightOuterX,
    centerY: frontSideCenterY,
    recessFromFrontMm: frontPodRecessMm,
    neckHalfY: sideRailNeckHalfY,
    headHalfY: sideRailHeadHalfY,
    depth: sideRailDepth,
    zCorbelBot: sideRailZCorbelBot,
    zCorbelMid: sideRailZCorbelMid,
    zRailBot: sideRailZRailBot,
    zRailTop: sideRailZRailTop,
    railH: sideRailH,
    podLenY: sideAccessoryRail.podLenY
  };
  // Station 2 (Rear-Right Side Rail on 01_water_sump_base) & Station 3 (Elongated Rear Back-Wall PSU Rail on 01b_rear_chassis_base)!
  // Two-Piece Split Anti-Tip Base Geometry (keeps 100% of wet water bath unbroken while slotting rear motor chassis via twin 45° dovetails
  // so 01_water_sump_base extends forward as far as the printer bed allows — virtually eliminating forward tipping!):
  const dtTol = p.dovetailClearance; // Snug perpendicular cheek clearance (default 0.10 mm/side — matches verified C-frame mortise fit!)
  const splitSeamY = sumpRearWallOuterY;
  const splitGlueGapY = 0.12;
  const splitRearStartY = splitSeamY + splitGlueGapY;
  const splitTenonDepth = 7.0;
  // FROZEN 01b_rear_chassis_base female slot baseline (printed at slidingClearance = 0.25):
  // Keep female slot geometry unchanged while growing 01_water_sump_base's male tenons outward for `dovetailClearance`!
  const splitSlotDepth = splitTenonDepth + p.slidingClearance;
  const splitBaseNeckHalfX = 5.5;
  const splitUndercut = 3.5; // Exact 0.50 X/Y cheek flare slope over 7.0 mm depth
  const splitCheekSlope = splitUndercut / splitTenonDepth;
  const splitSlotNeckHalfX = Number((splitBaseNeckHalfX + splitCheekSlope * splitGlueGapY + p.slidingClearance).toFixed(3));
  const splitSlotHeadHalfX = Number((splitSlotNeckHalfX + splitCheekSlope * splitSlotDepth).toFixed(3));
  const splitCheekHorizClr = dtTol * Math.hypot(1, splitCheekSlope); // Perpendicular cheek clearance -> horizontal X offset
  const splitNeckHalfX = Number((splitBaseNeckHalfX + p.slidingClearance - splitCheekHorizClr).toFixed(3));
  const splitHeadHalfX = Number((splitNeckHalfX + splitUndercut).toFixed(3));
  const splitSpanW = sumpRightOuterX - sumpLeftOuterX;
  const splitMidX = 0.5 * (sumpLeftOuterX + sumpRightOuterX);
  const splitOffsetX = Math.min(splitSpanW * 0.27, splitSpanW * 0.5 - splitSlotHeadHalfX - 5.2);
  const splitTenonXs = [
    Number((splitMidX - splitOffsetX).toFixed(2)),
    Number((splitMidX + splitOffsetX).toFixed(2))
  ];
  const zSlotFloorRef = tableBottomZ - 34.0;
  const splitStage1Rise = Math.ceil((splitSlotHeadHalfX - splitSlotNeckHalfX) * 1.06 * 10) / 10;
  const splitStage2Rise = Math.ceil(splitSlotDepth * 1.05 * 10) / 10;
  const splitSlotRoofTopZ = zSlotFloorRef - 1.2;
  const splitSlotRoofMidZ = splitSlotRoofTopZ - splitStage2Rise;
  const splitSlotRoofBotZ = splitSlotRoofMidZ - splitStage1Rise;
  // Finish entire 2-stage male tenon lead-in taper strictly BELOW splitSlotRoofBotZ (+0.8 mm glue overflow pocket & 0.00 mm3 collision!)
  const splitTenonTipTopZ = splitSlotRoofBotZ - 0.8;
  const splitTenonMidZ = splitTenonTipTopZ - 3.5;
  const splitTenonStraightTopZ = splitTenonMidZ - 3.5;

  const splitRearTipY = splitSeamY + splitTenonDepth;
  const hasFrontBaseExt = false;
  const frontBaseMinY = sumpOuterMinY;
  const baseSplit = {
    enabled: true,
    seamY: splitSeamY,
    glueGapY: splitGlueGapY,
    rearStartY: splitRearStartY,
    tenonDepth: splitTenonDepth,
    slotDepth: splitSlotDepth,
    neckHalfX: splitNeckHalfX,
    undercut: splitUndercut,
    headHalfX: splitHeadHalfX,
    slotNeckHalfX: splitSlotNeckHalfX,
    slotHeadHalfX: splitSlotHeadHalfX,
    tenonXs: splitTenonXs,
    slotRoofBotZ: splitSlotRoofBotZ,
    slotRoofMidZ: splitSlotRoofMidZ,
    slotRoofTopZ: splitSlotRoofTopZ,
    tenonStraightTopZ: splitTenonStraightTopZ,
    tenonMidZ: splitTenonMidZ,
    tenonTipTopZ: splitTenonTipTopZ,
    rearTipY: splitRearTipY,
    hasFrontBaseExt,
    frontBaseMinY,
    frontExtMm: 0
  };

  // Station 0: Full-Height Front 45° Vertical Male Dovetail on 01_water_sump_base.stl (at default water bath front!)
  // Keeps 01_water_sump_base.stl 100% invariant to worktable size so variable-size worktables & their separate
  // slide-in front leg supports (02b_worktable_front_legs.stl) can be swapped tool-free without reprinting the sump!
  const frontDoveDepth = frontDoveDepthPre; // 5.5 mm universal 45° vertical dovetail standard
  const frontDoveNeckHalfX = sideRailNeckHalfY; // 12.0 mm -> 24.0 mm neck
  const frontDoveHeadHalfX = sideRailHeadHalfY; // 17.5 mm -> 35.0 mm outer head (exact 45.0° locking cheeks!)
  const frontDoveCheekSlope = (frontDoveHeadHalfX - frontDoveNeckHalfX) / frontDoveDepth; // 1.000
  const frontDoveTipTopZ = Number(Math.min(splitTenonTipTopZ, wtWingFullZ - Math.ceil(railWingOutMax * 1.08) - 1.0).toFixed(3));
  const frontDoveMidZ = Number(Math.min(splitTenonMidZ, frontDoveTipTopZ - 3.5).toFixed(3));
  const frontDoveStraightTopZ = Number(Math.min(splitTenonStraightTopZ, frontDoveMidZ - 3.5).toFixed(3));
  const frontDovetail = {
    enabled: (sumpLeftOuterX + 5.0 < -frontDoveHeadHalfX - 1.5) && (sumpRightOuterX - 5.0 > frontDoveHeadHalfX + 1.5),
    centerX: 0.0,
    wallY: sumpOuterMinY,
    depth: frontDoveDepth,
    tipY: Number((sumpOuterMinY - frontDoveDepth).toFixed(3)),
    neckHalfX: frontDoveNeckHalfX,
    headHalfX: frontDoveHeadHalfX,
    cheekSlope: frontDoveCheekSlope,
    zStraightTop: frontDoveStraightTopZ,
    zMid: frontDoveMidZ,
    zTipTop: frontDoveTipTopZ
  };

  // Separate Printable Slide-In Worktable Front Leg Support (02b_worktable_front_legs.stl):
  // Slides straight DOWN (-Z) onto 01_water_sump_base's front 45° dovetail, automatically scaling its depth (Y)
  // and stance width (X) to support ANY worktable size with twin vertical piers, positive underside pier collars,
  // and coplanar snap-in TPU anti-slip feet!
  const frontLegOverhangMm = Math.max(0, sumpOuterMinY - tableMinY);
  const frontLegFitGapY = Math.max(0.10, Number((dtTol + 0.04).toFixed(2)));
  const frontLegRearY = Number((sumpOuterMinY - frontLegFitGapY).toFixed(3));
  const frontLegCheekPerpClr = dtTol;
  const frontLegCheekHorizClr = frontLegCheekPerpClr * Math.SQRT2;
  const frontLegSlotNeckHalfX = Number((frontDoveNeckHalfX + frontDoveCheekSlope * frontLegFitGapY + frontLegCheekHorizClr).toFixed(3));
  const frontLegSlotDepth = Number((frontDoveDepth + Math.max(0.15, dtTol + 0.05)).toFixed(3));
  const frontLegSlotHeadHalfX = Number((frontLegSlotNeckHalfX + frontDoveCheekSlope * frontLegSlotDepth).toFixed(3));
  const frontLegSlotRoofBotZ = Number((frontDoveTipTopZ + 0.8).toFixed(3));
  const frontLegStage1Rise = Math.ceil((frontLegSlotHeadHalfX - frontLegSlotNeckHalfX) * 1.07 * 10) / 10;
  const frontLegStage2Rise = Math.ceil(frontLegSlotDepth * 1.07 * 10) / 10;
  const frontLegSlotRoofMidZ = Number((frontLegSlotRoofBotZ + frontLegStage1Rise).toFixed(3));
  const frontLegSlotRoofTopZ = Number((frontLegSlotRoofMidZ + frontLegStage2Rise).toFixed(3));
  const frontLegHubTopZ = Number(Math.min(tableBottomZ - 22.0, frontLegSlotRoofTopZ + 3.6).toFixed(3));

  const frontLegHubBackWallT = 5.5;
  const frontLegHubFrontY = Number((frontLegRearY - frontLegSlotDepth - frontLegHubBackWallT).toFixed(3));

  const frontLegPierHalfX = 6.0;
  const frontLegCapPadH = 3.0;     // 3.0 mm compliant TPU 95A cushion pad between leg top and worktable underside!
  const frontLegCapSkirtH = 6.0;   // 6.0 mm snug slip-on TPU skirt gripping down around each 12×14 mm leg top!
  const frontLegCapWallT = 2.2;
  const frontLegCapFitTol = 0.05;  // Snug Shore 95A hand press-fit onto PETG leg top
  const frontLegCapOuterHalfX = frontLegPierHalfX + frontLegCapFitTol + frontLegCapWallT;
  const frontLegCapPadY = frontLegCapFitTol + frontLegCapWallT;

  // Match 02_removable_worktable's underside rib coordinates so twin TPU-capped leg tops sit strictly on the
  // flat worktable underside (ZERO table-specific slots or collars -> legs work across variable table sizes!)
  const wtRailInnerL = tableWings.leftX - p.slidingClearance;
  const wtRailInnerR = tableWings.rightX + p.slidingClearance;
  const wtRailW = 4.5;
  const wtRailOuterL = Math.max(-tableHalfW + 5.5, wtRailInnerL - wtRailW);
  const wtRailOuterR = Math.min(tableHalfW - 5.5, wtRailInnerR + wtRailW);
  const wtRailOuterF = (sumpOuterMinY - 0.22) - wtRailW;
  const wtKeelOutX = 18.0 + 4.5;
  const wtFrontBeamIn = tableMinY + 5.5 + 4.5;

  const maxRibOuterX = Math.max(Math.abs(wtRailOuterL), wtRailOuterR);
  const outerMinCenterX = maxRibOuterX + frontLegCapOuterHalfX + 2.5;
  const outerMaxCenterX = (tableHalfW - 4.0) - frontLegCapOuterHalfX - 1.5;
  const frontLegWideStance = outerMaxCenterX >= outerMinCenterX;
  let frontLegCenterX;
  if (frontLegWideStance) {
    frontLegCenterX = Number(Math.min(outerMaxCenterX, Math.max(outerMinCenterX, tableHalfW - 22.0)).toFixed(2));
  } else {
    const inMinCX = wtKeelOutX + frontLegCapOuterHalfX + 2.0;
    const inMaxCX = Math.min(Math.abs(wtRailInnerL), wtRailInnerR) - frontLegCapOuterHalfX - 2.0;
    frontLegCenterX = Number((0.5 * (inMinCX + Math.max(inMinCX, inMaxCX))).toFixed(2));
  }
  // Keep rear dovetail hub strictly clear of twin pier pedestals (even on compact narrow tables!) while preserving >= 8 mm solid cheeks!
  const frontLegMaxHubHalfX = Math.max(frontLegSlotHeadHalfX + 6.5, frontLegCenterX - frontLegPierHalfX - 3.5);
  const frontLegHubL = Number(Math.max(sumpLeftOuterX, -34.5, -frontLegMaxHubHalfX).toFixed(2));
  const frontLegHubR = Number(Math.min(sumpRightOuterX, +35.5, +frontLegMaxHubHalfX).toFixed(2));

  const frontLegPierMaxLimitY = frontLegWideStance
    ? (frontLegRearY - 5.5)
    : (wtRailOuterF - frontLegCapPadY - 1.8);
  const frontLegPierMinLimitY = frontLegWideStance
    ? (tableMinY + 14.5)
    : (wtFrontBeamIn + frontLegCapPadY + 1.8);
  const frontLegPierDepthY = Number(Math.min(14.0, Math.max(0, frontLegPierMaxLimitY - frontLegPierMinLimitY)).toFixed(2));
  const frontLegPierMinY = Number(frontLegPierMinLimitY.toFixed(2));
  const frontLegPierMaxY = Number((frontLegPierMinY + frontLegPierDepthY).toFixed(2));
  const frontLegPierCenterY = Number((0.5 * (frontLegPierMinY + frontLegPierMaxY)).toFixed(2));
  const frontLegSledFrontY = Number(Math.max(tableMinY + 5.0, frontLegPierMinY - 7.0).toFixed(2));
  const frontLegSledHalfX = Number((frontLegCenterX + frontLegPierHalfX + 4.5).toFixed(2));
  const frontLegSledL = Math.min(frontLegHubL, -frontLegSledHalfX);
  const frontLegSledR = Math.max(frontLegHubR, +frontLegSledHalfX);
  const frontLegCapTopZ = Number((tableBottomZ - 0.15).toFixed(3));
  const frontLegPierTopZ = Number((frontLegCapTopZ - frontLegCapPadH - 0.05).toFixed(3));
  const frontLegEnabled = Boolean(
    frontDovetail.enabled &&
    (frontLegOverhangMm >= 26.0) &&
    (frontLegPierDepthY >= 8.5) &&
    (frontLegRearY - frontLegSledFrontY >= 18.0) &&
    (frontLegHubTopZ > frontLegSlotRoofTopZ + 1.5)
  );
  const frontLegSupport = {
    enabled: frontLegEnabled,
    overhangMm: Number(frontLegOverhangMm.toFixed(1)),
    wideStance: frontLegWideStance,
    fitGapY: frontLegFitGapY,
    yRear: frontLegRearY,
    yHubFront: frontLegHubFrontY,
    xHubL: frontLegHubL,
    xHubR: frontLegHubR,
    slotNeckHalfX: frontLegSlotNeckHalfX,
    slotHeadHalfX: frontLegSlotHeadHalfX,
    slotDepth: frontLegSlotDepth,
    zSlotRoofBot: frontLegSlotRoofBotZ,
    zSlotRoofMid: frontLegSlotRoofMidZ,
    zSlotRoofTop: frontLegSlotRoofTopZ,
    zHubTop: frontLegHubTopZ,
    legCenterX: frontLegCenterX,
    stanceWidthMm: Number((frontLegCenterX * 2).toFixed(1)),
    pierHalfX: frontLegPierHalfX,
    pierDepthY: frontLegPierDepthY,
    yPierMin: frontLegPierMinY,
    yPierMax: frontLegPierMaxY,
    yPierCenter: frontLegPierCenterY,
    zPierTop: frontLegPierTopZ,
    zCapTop: frontLegCapTopZ,
    capPadH: frontLegCapPadH,
    capSkirtH: frontLegCapSkirtH,
    capWallT: frontLegCapWallT,
    capFitTol: frontLegCapFitTol,
    ySledFront: frontLegSledFrontY,
    xSledL: frontLegSledL,
    xSledR: frontLegSledR,
    footCenters: [
      { x: -frontLegCenterX, y: frontLegPierCenterY },
      { x: +frontLegCenterX, y: frontLegPierCenterY }
    ]
  };

  const rearDovetailMaxZ = Math.min(railWingBotEst - 2.0, splitSlotRoofBotZ - 0.5, sideRailZRailBot + 50.0);
  const rearDovetailFitsBed = ((rearChassisOuterY + sideRailDepth) - splitRearStartY) <= Math.max(p.bedWidth, p.bedDepth);
  const psuMinXEst = (Math.max(sumpRightOuterX + 11.5, tableWings.rightX - 11.0) + 1.0) - (p.psuWidth + 1.2 + 7.2);
  const rawRearBackCenterX = 0.5 * (rearChassisLeftX + sumpRightOuterX);
  const rearBackCenterX = Number(Math.min(
    sumpRightOuterX - sideRailHeadHalfY - 6.5,
    Math.max(
      rearChassisLeftX + sideRailHeadHalfY + 6.5,
      p.includeElectronicsBay ? (psuMinXEst + 38.5) : -1e9,
      rawRearBackCenterX
    )
  ).toFixed(2));
  const rearAccessoryRail = {
    enabled: rearDovetailFitsBed && (rearDovetailMaxZ - sideRailZRailBot >= 28.0) && ((sumpRightOuterX - rearChassisLeftX) >= (sideRailHeadHalfY * 2 + 16.0)),
    wallY: rearChassisOuterY,
    centerX: rearBackCenterX,
    neckHalfX: sideRailNeckHalfY, // Identical 24 mm neck -> 35 mm outer head universal standard!
    headHalfX: sideRailHeadHalfY,
    depth: sideRailDepth,
    zCorbelBot: sideRailZCorbelBot,
    zCorbelMid: sideRailZCorbelMid,
    zRailBot: sideRailZRailBot,
    zRailTop: rearDovetailMaxZ,
    railH: rearDovetailMaxZ - sideRailZRailBot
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

  // 10. C-Frame Spine Upper Arch, Lowered Motor Pod Roof, Deep Monolithic Base Mortise Integration & Motor Cradle Anchors
  // Keep spine top bridge at exact 5.0 mm above primarySlotZMax so on-hand M5×30 Hex bolt engages M5 nut at pos = 0
  // while primaryBlockTopH guarantees >= 5.5 mm clearance above P5 belt & flange for 06_full_splash_shroud!
  const cframeTopZ = Math.ceil(Math.max(
    primarySlotZMax + 5.0,
    p5Max.z + idlerBeltFlangeR + primaryBeltT + 5.5,
    p9 ? (p9.z + idlerBeltFlangeR + primaryBeltT + 10.0) : 0
  ));
  // GT2 tensioner tower height tuned for on-hand M5×30 Hex leadscrew!
  const zMotorTop = Math.ceil(Math.max(
    gt2NutZTop + 3.0,
    gt2ZMax + gt2IdlerFlangeR + 3.5
  ));
  const cframeRearY = rearChassisOuterY - 1.5;

  // 3-point Belt Safety Cover mounting bolts (Rear-Top lowered to track -17.5° belt slope, Rear-Bottom, + Front-Top inside upper C-arch!)
  const coverRearBoltY = Math.min(cframeRearY - 4.8, desiredCoverRearY);
  const dyCovMot = Math.max(0, coverRearBoltY - (motorY + motorSlotTravel));
  const minCovMotDz = Math.sqrt(Math.max(0, minClearCoverR * minClearCoverR - dyCovMot * dyCovMot));
  const coverRearTopZ = Math.min(
    zMotorTop - 10.0,
    Math.max(motorZ + minCovMotDz + 1.5, motorZ + p.motorOD * 0.5 + 6.5)
  );
  const coverRearBotZ = Math.max(coverRearBotZMin, Math.min(motorZ - minCovMotDz, motorZ - p.motorOD * 0.5 - 3.5));
  const coverFrontTopY = pDrive.y - 18.0;
  const coverFrontTopZ = Math.min(cframeTopZ - 24.0, pDrive.z + drivenPulleyFlangeR + 8.5);
  // Lowered structural rear motor pod roof behind GT2 tensioner (~11.5–13 mm solid ABS-GF arch over motor recess — trims ~30 g dead bulk!)
  const zMotorPodTop = Math.min(
    zMotorTop,
    Math.ceil(Math.max(
      motorZ + motorRecessR + 11.5,
      coverRearTopZ + 7.2
    ))
  );

  // Rear P_drive + omega-wrap (P7, P8) boss extent for cframe_left_bridge!
  const driveBossRRef = bearingPocketR + 5.0;
  const yBridgeRear = Math.max(
    pDrive.y + driveBossRRef + 2.5,
    Math.max(p7.y, p8.y) + Math.max(15.5, idlerBeltPulleyR + 2.0)
  );

  // Slotted Rear Motor Cradle + Bolted Top Clamp Strap anchored onto the dry rear-left deck!
  const motorCradleCenterX = Math.max(
    rearChassisLeftX + motorCradleEarOffsetX + rearDeckOuterMarginX,
    clampedMotorCradleCenterX
  );
  const motorCradleBolts = [
    { x: motorCradleCenterX - motorCradleEarOffsetX, y: motorY },
    { x: motorCradleCenterX + motorCradleEarOffsetX, y: motorY }
  ];
  // INVERTED Support-Free 45° Raised Linear V-Rail on 01_water_sump_base's rear deck mating into a recessed 45° V-groove
  // on the flat underside of upright-printed 11_motor_rear_cradle.stl! Thickens & stiffens the rear deck AND eliminates
  // any floating overhang on 11_motor_rear_cradle (100% support-free!).
  const cradleTrackHalfY = Math.max(motorSlotTravel + 7.2 + 1.8, Math.min(12.5, motorCradleBoltOffsetY - 6.0));
  const cradleRailH = 2.6;
  const cradleGrooveD = 2.9; // +0.3 mm vertical clearance so cradle sits dead-flat on Z = tableBottomZ!
  const cradleRailBotHalfW = Math.min(5.2, motorCradleWidthX * 0.5 - 1.5);
  const cradleRailTopHalfW = Math.max(2.0, cradleRailBotHalfW - cradleRailH);
  const cradleGrooveBotHalfW = Math.min(
    motorCradleEarOffsetX - boltHoleR - 1.8,
    cradleRailBotHalfW + p.slidingClearance
  );
  const cradleGrooveTopHalfW = Math.max(1.8, cradleGrooveBotHalfW - cradleGrooveD);
  const motorCradle = {
    centerX: motorCradleCenterX,
    widthX: motorCradleWidthX,
    earOffsetX: motorCradleEarOffsetX,
    earHalfX: motorCradleEarOffsetX + 4.5,
    boltOffsetY: motorCradleBoltOffsetY,
    lipOutY: cradleLipOutYEst,
    deckBolts: motorCradleBolts,
    track: {
      railHeight: cradleRailH,
      grooveDepth: cradleGrooveD,
      railBotHalfW: cradleRailBotHalfW,
      railTopHalfW: cradleRailTopHalfW,
      grooveBotHalfW: cradleGrooveBotHalfW,
      grooveTopHalfW: cradleGrooveTopHalfW,
      railMinY: motorY - cradleTrackHalfY,
      railMaxY: motorY + cradleTrackHalfY,
      grooveHalfY: cradleTrackHalfY + motorSlotTravel + 1.2
    }
  };

  // Support-Free 48° Vaulted Underside Motor-Bolt Access Bay + Monolithic 34 mm Deep C-Frame Mortise Socket Block
  // (Wide open underside hand/finger vault funneling cleanly up to a 7.65 mm bridged anti-rotation M4 hex-nut channel — ZERO supports!)
  const rearDeckSolidT = 6.2;
  const rearDeckNutPocketD = Math.max(3.8, boltNutH + 0.6);
  const rearDeckThick = rearDeckSolidT + rearDeckNutPocketD; // 10.0 mm for M4

  const tol = p.slidingClearance;
  const mortiseTol = p.mortiseClearance; // Snug structural mortise clearance (default 0.10 mm/side = 0.20 mm total)
  const mortiseSlotDepth = 34.0;
  const mortiseFloorT = 6.0;
  const zSlotFloor = tableBottomZ - mortiseSlotDepth;
  const zMortiseBayCeil = zSlotFloor - mortiseFloorT;
  const tenonBotZ = zSlotFloor + 0.5; // 0.5 mm bottom relief so deck shoulders always seat flush on Z = tableBottomZ!
  const crossBoltZ = tableBottomZ - 19.0; // Leaves >= 1.5 mm solid vertical layer between zBoltTop & rear deck bolt-tip reliefs!
  const chHW = Math.max(2.3, boltHoleR + 0.1); // 4.6 mm bridged horizontal M4 cross-bolt channel
  const nutSlotW = boltHexAF;                  // Anti-rotation flat-to-flat Y width for captive hex nut
  const nutSlotThickX = boltNutH + 0.6;        // Smooth top-drop X clearance for hex nut (3.8 mm for M4)
  const nutWallT = 4.25;                       // Solid PETG cheek wall clamped between captive nut & tenon face
  const tipClearD = 5.5;                       // Blind thread-tip clearance recess past nut back (zero bolt bottoming!)
  const zNutSlotBot = crossBoltZ - (boltHexCircumR + 0.15);
  const zBoltBot = crossBoltZ - chHW;
  const zBoltTop = crossBoltZ + chHW;

  const spineSlotX0 = spineInnerX - mortiseTol;
  const spineSlotX1 = spineOuterX + mortiseTol;
  const leftSlotX0 = leftBridgeOuterX - mortiseTol;
  const leftSlotX1 = leftBridgeInnerX + mortiseTol;

  const leftCrossBoltLen = 35; // Verified on-hand M4×35 SHCS entering from LEFT flat wall (X = sumpLeftOuterX)!
  const leftNutWallT = 3.6;
  const leftNutX0 = leftSlotX1 + leftNutWallT;
  const leftNutX1 = leftNutX0 + nutSlotThickX;
  const leftTipX1 = Math.min(spineSlotX0 - 2.0, Math.max(leftNutX1 + 3.5, sumpLeftOuterX + leftCrossBoltLen + 1.2));

  const spineNutX1 = spineSlotX0 - nutWallT;
  const spineNutX0 = spineNutX1 - nutSlotThickX;
  const spineCrossBoltLen = 40; // Verified on-hand M4×40 SHCS entering from RIGHT flat wall (X = sumpRightOuterX)!
  const spineTipX0 = Math.max(leftSlotX1 + 2.2, Math.min(spineNutX0 - tipClearD, sumpRightOuterX - spineCrossBoltLen - 1.2));

  const rearDeckMinY = sumpRearWallOuterY + 1.5;
  const spineSlotMaxY = cframeRearY - 5.5;        // >= 7.0 mm solid rear wall + 5.5 mm spine deck shoulder!
  // Left bridge tenon & rear foot stay compact (~13 mm tenon) strictly ahead of motor cradle, deck bolts,
  // AND the rear lower overlap skirt of 06_full_splash_shroud.stl so the shroud slides straight LEFT (-X) tool-free!
  const motorFrontAtMinSlideY = motorY - motorSlotTravel - p.motorOD * 0.5;
  const maxLeftFootForCradleY = cradleBodyOverlapsLeftBridgeX
    ? Math.floor(motorY - cradleLipOutYEst - motorSlotTravel - 2.5)
    : (cradleEarOverlapsLeftBridgeX
        ? Math.floor(motorY - cradleEarHalfYEst - motorSlotTravel - 2.5)
        : Math.floor(motorY - boltHexCircumR - 10.0));
  const cradleMinYRef = motorY - cradleLipOutYEst;
  const maxLeftFootForShroudY = Math.floor(Math.min(
    motorFrontAtMinSlideY - 8.0,
    cradleMinYRef - 6.5, // Guarantees 06_full_splash_shroud rear boot & Pin #4 ear clear 11_motor_rear_cradle during -X pull-off!
    leftSlotMinY + 12.5
  ));
  const leftSlotMaxY = Math.max(
    leftSlotMinY + 10.5,
    Math.min(
      Math.floor(motorY - boltHexCircumR - 14.0),
      maxLeftFootForCradleY - 2.0,
      maxLeftFootForShroudY - 1.0,
      Math.max(Math.ceil(yBridgeRear + 5.5), spineSlotMinY + 11.5)
    )
  );
  const yLeftFootRear = Math.min(maxLeftFootForCradleY, Math.max(leftSlotMaxY + 0.8, Math.min(maxLeftFootForShroudY, leftSlotMaxY + 1.0)));

  // Keep 01b's left exterior wall flat vertical at x = sumpLeftOuterX past leftSlotMaxY so b0's M4×35 SHCS seats dead-flat!
  const rearLeftStepStartY = Math.max(splitRearStartY + 1.0, leftSlotMaxY + 2.0);
  const rearLeftStepEndY = rearLeftStepStartY + Math.max(8.0, (sumpLeftOuterX - rearChassisLeftX) * 0.72);
  const fullBayMinX = rearChassisLeftX + fullBayWallT;
  const fullBayMaxX = sumpRightOuterX - fullBayWallT;
  const fullBayMinY = Math.max(splitRearStartY + splitSlotDepth + 4.2, rearLeftStepEndY + 2.0);
  const rightBayMinY = splitRearStartY + splitSlotDepth + 4.2;
  const fullBayMaxY = rearChassisOuterY - fullBayWallT;

  // Layer 1 Splash Defense: Full-Width 4.0 mm Raised Waterproof Sump-Rim Drip Dams (on 01_water_sump_base ahead of glue seam)
  // + Integral Forward-Sloping Rear Sump-Return Drain Ramp spanning cleanly across the glue seam back into the wet sump!
  const damYMin = sumpInnerMaxY + 0.9;
  const damYMax = splitSeamY - 0.5;
  const leftDamX0 = sumpLeftOuterX + 2.5;
  const leftDamX1 = leftBridgeOuterX - 0.8;
  const rightDamX0 = spineOuterX + 0.8;
  const rightDamX1 = sumpRightOuterX - 1.5;
  const rampX0 = leftBridgeInnerX + 0.8;
  const rampX1 = spineInnerX - 0.8;
  const rampYMin = sumpInnerMaxY + 0.9;
  const rampYMax = Math.max(damYMax + 2.0, yLeftFootRear - 0.5);
  const rampFrontH = 2.0; // Crisp sump-edge drip lip
  const rampRearH = Math.max(4.5, Math.min(9.0, (p8.z - idlerBeltFlangeR - 4.8) - tableBottomZ));
  const rearSumpDams = {
    height: 4.0,
    bevel: 0.6,
    yMin: damYMin,
    yMax: damYMax,
    leftX0: leftDamX0,
    leftX1: leftDamX1,
    hasLeftDam: (leftDamX1 - leftDamX0) >= 6.0 && (damYMax - damYMin) >= 2.2,
    rightX0: rightDamX0,
    rightX1: rightDamX1,
    hasRightDam: (rightDamX1 - rightDamX0) >= 4.0 && (damYMax - damYMin) >= 2.2,
    ramp: {
      enabled: (rampX1 - rampX0) >= 5.0 && (rampYMax - rampYMin) >= 6.0,
      x0: rampX0,
      x1: rampX1,
      y0: rampYMin,
      y1: rampYMax,
      frontH: rampFrontH,
      rearH: rampRearH,
      zTopRear: tableBottomZ + rampRearH
    }
  };

  // Layer 2 Splash Defense: 100% Tool-Free Slot-In & Slide-Down Full-Inside-C 270° Wet-Belt Splash Shroud
  // (06_full_splash_shroud.stl — ZERO bolts, ZERO knobs, ZERO tools!)
  // Because 12a_gt2_tensioner_block is recessed FLUSH inside the spine AND 12b_gt2_tensioner_knob stays strictly
  // right of spineInnerX, the ENTIRE 270° rear wall seals flush at 0.15 mm clearance right behind P7, P_drive, and P8
  // (ZERO rear spray gap toward the 775 motor!) and locks onto 4 widely-spaced 45° mushroom bayonet pins!
  const gt2KnobOuterR = Number(Math.min(6.75, Math.max(6.2, leadCenterW - 0.20)).toFixed(2)); // Stays strictly right of spineInnerX (+0.35 mm clear of shroud!)
  const idlerNylocHRef = idlerBoltDia >= 7.5 ? 8.0 : (idlerBoltDia >= 6.5 ? 7.0 : (idlerBoltDia >= 5.5 ? 6.0 : (idlerBoltDia >= 3.5 ? 5.0 : 4.0)));
  const doubleShearLenRef = Math.ceil(((axleHeadSeatX - axleNutSeatX) + idlerNylocHRef + 1.5) / 5) * 5;
  const xBoltTipMin = axleHeadSeatX - doubleShearLenRef;
  const shroudSideWallT = 2.0; // -X sidewall panel only (06 Layer 0); belt-chamber wallT stays 2.6
  const shroudWallT = 2.6;
  const shroudInnerLeftX = Math.min(leftBridgeOuterX - 3.5, xBoltTipMin - 0.65);
  const shroudOuterLeftX = shroudInnerLeftX - shroudSideWallT;
  const shroudRoofRightX = spineInnerX - 0.15;
  const shroudRearRightX = shroudRoofRightX; // 100% FLUSH 0.15 mm seal all the way down behind P7/P_drive/P8 — ZERO motor spray gap!
  const shroudSplitRearY = Math.min(gt2TensY - gt2KnobOuterR - 1.8, gt2TensY - gt2FlangeHalfW - 1.8);
  const rBossIdlerRef2 = Math.max(15.5, idlerBeltPulleyR + 2.5, idlerSocketR + 4.8);
  const zDriveTopRef = Math.max(pDrive.z + driveBossRRef + 2.5, p7.z + rBossIdlerRef2);
  const rBridgeP7Ref = Math.min(16, Math.max(10, Math.floor(rBossIdlerRef2)));
  const p7BridgeCornerR = Math.hypot((yBridgeRear - rBridgeP7Ref) - p7.y, (zDriveTopRef - rBridgeP7Ref) - p7.z) + rBridgeP7Ref + 1.6;
  const shroudP7InR = Math.max(idlerBeltFlangeR + primaryBeltT + 1.8, yBridgeRear - p7.y + 2.2, p7BridgeCornerR);
  const shroudRearInY = p7.y + shroudP7InR;
  const shroudRearOutY = shroudRearInY + shroudWallT;
  const shroudBootInY = Math.max(shroudRearInY, yLeftFootRear + 0.9);
  const shroudBootOutY = shroudBootInY + shroudWallT;
  const shroudBootStepZ = Math.max(tableBottomZ + rampRearH + 1.2, tableBottomZ + 10.4);
  const shroudBootBotZ = tableBottomZ + 0.5;
  const isP5Oversize = p5BeltFlangeR > idlerBeltFlangeR + 0.05;
  const shroudKnobSeatedSafeInZ = (cframeTopZ + 1.0 + 7.9) - shroudWallT; // Clears 05_tensioner_knob flare seated (+0.85 mm in X)
  const shroudP5InZ = isP5Oversize
    ? Math.min(shroudKnobSeatedSafeInZ, p5Max.z + p5BeltFlangeR + primaryBeltT + 1.8)
    : Math.min(cframeTopZ - shroudWallT - 0.6, p5Max.z + idlerBeltFlangeR + primaryBeltT + 2.4);
  const shroudP5OutZ = shroudP5InZ + shroudWallT;
  const shroudDropZ = 0.0; // ZERO downward slotting — pure straight-on +X click-on snap-latch mount lets front visor hug P6 skin-tight!
  // Straight-on +X rigid 45° ABS-GF snap-latch detent pins (on 03) engaging XY-plane compliant ABS Black twin-jaw clips (on 06)!
  const snapPinNeckR = 3.00;
  const snapPinHeadR = 3.70; // Gentle 0.70 mm radial retention ridge -> exact 45.0° flare & tip chamfer (ZERO supports!)
  const snapPinNeckH = 2.40;
  const snapPinFlareH = Number((snapPinHeadR - snapPinNeckR).toFixed(2)); // 0.70 mm -> exact 45.0°!
  const snapPinHeadH = 1.15;
  const snapPinTipChamf = 0.70;
  const snapPinTotalH = Number((snapPinNeckH + snapPinFlareH + snapPinHeadH + snapPinTipChamf).toFixed(2)); // 4.95 mm
  // Rear-lower compact tapered conical locating dowel pin (zero rattle in narrow rear boot behind P8!)
  const dowelBaseR = 3.00;
  const dowelTipR = 2.00;
  const dowelStraightH = 2.60;
  const dowelTaperH = 1.40;
  const dowelTotalH = Number((dowelStraightH + dowelTaperH).toFixed(2)); // 4.00 mm
  const rearCurbYMin = shroudBootOutY + 0.45;
  const rearCurbYMax = rearCurbYMin + 3.0;
  const rearCurbX0 = leftBridgeInnerX + 1.0;
  const rearCurbX1 = Math.min(shroudRearRightX, spineSlotX0 - 0.55); // Strictly clear of spine mortise slot!
  const rearCurbH = 3.6; // Unchanged frozen 01b rear curb — backs up 06 rear boot cleanly on straight-on +X install!
  rearSumpDams.rearCurb = {
    enabled: (rearCurbX1 - rearCurbX0) >= 6.0 && (rearCurbYMax < motorFrontAtMinSlideY - 2.5),
    x0: rearCurbX0,
    x1: rearCurbX1,
    y0: rearCurbYMin,
    y1: rearCurbYMax,
    height: rearCurbH,
    bevel: 0.5
  };
  const shroudP6InR = Number(Math.max(p6BossR + 0.75, p6.rFlange + 0.85).toFixed(2)); // 11.75 mm skin-tight over compact Ø18 mm 624ZZ P6!
  const shroudP6OutR = Number((shroudP6InR + shroudWallT).toFixed(2));                // 14.35 mm outer radius!
  const fullSplashShroud = {
    mountStyle: 'snap-straight-x',
    sideWallT: shroudSideWallT,
    wallT: shroudWallT,
    outerLeftX: shroudOuterLeftX,
    innerLeftX: shroudInnerLeftX,
    roofRightX: shroudRoofRightX,
    rearRightX: shroudRearRightX,
    splitRearY: shroudSplitRearY,
    p6InR: shroudP6InR,
    p6OutR: shroudP6OutR,
    p7InR: shroudP7InR,
    rearInY: shroudRearInY,
    rearOutY: shroudRearOutY,
    bootInY: shroudBootInY,
    bootOutY: shroudBootOutY,
    bootStepZ: shroudBootStepZ,
    bootBotZ: shroudBootBotZ,
    p5InZ: shroudP5InZ,
    p5OutZ: shroudP5OutZ,
    gt2KnobOuterR,
    dropZ: shroudDropZ,
    bayonet: {
      neckR: snapPinNeckR,
      headR: snapPinHeadR,
      neckH: snapPinNeckH,
      flareH: snapPinFlareH,
      headH: snapPinHeadH,
      tipChamf: snapPinTipChamf,
      totalH: snapPinTotalH,
      slotNeckR: Number((snapPinNeckR + 0.15).toFixed(2)),
      slotEntryR: Number((snapPinHeadR + 0.22).toFixed(2)),
      beamLen: 15.0,
      beamThick: 1.40,
      reliefGap: 1.25
    },
    dowel: {
      baseR: dowelBaseR,
      tipR: dowelTipR,
      straightH: dowelStraightH,
      taperH: dowelTaperH,
      totalH: dowelTotalH,
      socketR: Number((dowelBaseR + 0.18).toFixed(2))
    }
  };

  // 3x Horizontal M4 SHCS Mortise Cross-Bolts (1× M4×35 from LEFT wall locking Left Bridge + 2× M4×40 from RIGHT wall locking Spine!)
  const b0y = Math.round(0.5 * (leftSlotMinY + leftSlotMaxY));
  const b1MinY = Math.max(
    leftSlotMaxY + 10.0,
    Math.ceil(Math.max(rampYMax, rearSumpDams.rearCurb.enabled ? rearCurbYMax : rampYMax) + nutSlotW * 0.5 + 3.0)
  );
  const b2y = Math.round(Math.min(spineSlotMaxY - nutSlotW * 0.5 - 3.5, rearChassisOuterY - 13.0));
  const b1y = Math.round(Math.min(
    b2y - 16.0,
    Math.max(b1MinY, Math.min(motorY - 12.0, 0.5 * (leftSlotMaxY + spineSlotMaxY) - 10.0))
  ));

  const mortiseCrossBolts = [
    {
      y: b0y,
      z: crossBoltZ,
      fromLeft: true,
      throughLeftBridge: true,
      boltLen: leftCrossBoltLen,
      nutX0: leftNutX0,
      nutX1: leftNutX1,
      tipX1: leftTipX1
    },
    {
      y: b1y,
      z: crossBoltZ,
      fromLeft: false,
      throughLeftBridge: false,
      boltLen: spineCrossBoltLen,
      nutX0: spineNutX0,
      nutX1: spineNutX1,
      tipX0: spineTipX0
    },
    {
      y: b2y,
      z: crossBoltZ,
      fromLeft: false,
      throughLeftBridge: false,
      boltLen: spineCrossBoltLen,
      nutX0: spineNutX0,
      nutX1: spineNutX1,
      tipX0: spineTipX0
    }
  ];

  // Station 2: Rear-Right Side Universal 45° Vertical Dovetail Rail (100% on 01_water_sump_base ahead of glue seam!)
  const rearSideClearMinY = tableWings.maxY + 4.0 + sideRailHeadHalfY + 2.5;
  const rearSideClearMaxY = Math.min((b0y - chHW) - sideRailHeadHalfY - 2.5, splitSeamY - sideRailHeadHalfY - 3.2);
  const rearSideCenterY = Number(Math.min(rearSideClearMaxY, Math.max(rearSideClearMinY, 95.5, 0.5 * (rearSideClearMinY + rearSideClearMaxY))).toFixed(1));
  const rearSideAccessoryRail = {
    enabled: sideAccessoryRail.enabled && (rearSideClearMaxY >= rearSideClearMinY - 1.0),
    wallX: sumpRightOuterX,
    centerY: Math.max(tableWings.maxY + sideRailHeadHalfY + 3.0, Math.min(rearSideClearMaxY, rearSideCenterY)),
    neckHalfY: sideRailNeckHalfY,
    headHalfY: sideRailHeadHalfY,
    depth: sideRailDepth,
    zCorbelBot: sideRailZCorbelBot,
    zCorbelMid: sideRailZCorbelMid,
    zRailBot: sideRailZRailBot,
    zRailTop: sideRailZRailTop,
    railH: sideRailH
  };

  const cframeMortise = {
    tol: mortiseTol,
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
    leftTipX1,
    leftCrossBoltLen,
    spineNutX0,
    spineNutX1,
    spineTipX0,
    spineCrossBoltLen,
    rearLeftStepStartY,
    rearLeftStepEndY,
    crossBolts: mortiseCrossBolts
  };

  const sortedDeckBolts = [...motorCradleBolts].sort((a, b) => a.x - b.x);
  const vaultMinX = Math.max(fullBayMinX, sortedDeckBolts[0].x - vaultCornerPadX);
  const vaultMaxX = Math.min(spineSlotX0 - 2.5, sortedDeckBolts[1].x + vaultCornerPadX);
  const vaultClearsCrossBoltsX = vaultMaxX <= spineTipX0 - 2.5;
  const vaultMidMinY = vaultClearsCrossBoltsX
    ? Math.max(fullBayMinY, leftSlotMaxY + 4.0)
    : Math.max(fullBayMinY, leftSlotMaxY + 4.0, b1y + nutSlotW * 0.5 + 2.5);
  const vaultMidMaxY = vaultClearsCrossBoltsX
    ? fullBayMaxY
    : Math.min(fullBayMaxY, b2y - nutSlotW * 0.5 - 2.5);

  const rearAccessBay = {
    wallT: fullBayWallT,
    minX: fullBayMinX,
    maxX: fullBayMaxX,
    minY: fullBayMinY,
    rightMinY: rightBayMinY,
    maxY: fullBayMaxY,
    cornerR: 4.0,
    vaultMinX,
    vaultMaxX,
    vaultMidMinY: Math.min(vaultMidMinY, motorY - vaultNutHalfY),
    vaultMidMaxY: Math.max(vaultMidMaxY, motorY + vaultNutHalfY),
    vaultSlotMinY: motorY - vaultNutHalfY,
    vaultSlotMaxY: motorY + vaultNutHalfY,
    vaultNutHalfY,
    zMortiseBayCeil,
    deckSolidT: rearDeckSolidT,
    nutPocketD: rearDeckNutPocketD,
    deckThick: rearDeckThick,
    zDeckBot: tableBottomZ - rearDeckThick,
    zDeckNutTop: tableBottomZ - rearDeckSolidT
  };

  // Sleek One-Piece Inner-Face Upper Stabilizer X-Stack (shared between blade-guides.js, fasteners.js, and BOM):
  //   - Sculpted arm & carriage sit directly on 03's -X inner face (X = 0.00 .. spineInnerX - 0.15) with an integral
  //     3.60 mm anti-rotation guide key engaging 03's -X tangent track (ZERO +X clamp brick, can NEVER fall out!).
  //   - Yellow thumb-knob 15c + 0.8 mm M4 flat washer sit flush against 03's flat +X wall using on-hand M4×30 SHCS!
  const stabArmX0 = 0.0;
  const stabArmX1 = Number((spineInnerX - 0.15).toFixed(3));             // +7.745 mm (0.15 mm glide clearance to 03 -X face)
  const stabNutSeatX = Number((stabArmX1 - 3.60).toFixed(3));            // +4.145 mm (3.60 mm solid clamping flange + 3.60 mm key!)
  const stabKeyEndX = Number((stabArmX1 + 3.60).toFixed(3));             // +11.345 mm (+0.55 mm bottom clearance in 03's 4.2 mm track!)
  const stabStemWidth = Number((stabArmX1 - stabArmX0).toFixed(3));
  const stabShoulderDepth = 3.60;
  const stabClampOuterX = spineOuterX;                                   // Yellow knob 15c sits FLUSH on 03's flat +X wall!
  const stabLockBoltLen = 30.0;                                          // Verified on-hand M4×30 SHCS!
  const stabKnobFloorH = 3.50;                                           // Crisp solid stem above 0.8 mm M4 washer -> tip @ +0.20 mm (+0.95 mm past nut, sub-flush!)
  const stabBoltSeatX = Number((stabClampOuterX + (fM4.washerH || 0.8) + stabKnobFloorH).toFixed(3));

  // Straight-on +X Rigid 45° Snap-Latch Pins (Front-Low, Front-High, Rear-Upper) + Compact Tapered Alignment Dowel (Rear-Lower)!
  // Computed cleanly from the exact outer belt tangent lines (P6 -> P5Max and P5Max -> P9/P7) so every XY-plane twin-jaw
  // snap clip inside 06_full_splash_shroud clears the moving belt by >= 2.8 mm and keeps ZERO forward overhang past the blade!
  const p5MaxNominal = { ...p5Max, r: idlerBeltPulleyR, rp: idlerBeltPitchR, rFlange: idlerBeltFlangeR };
  const upperRearStation = p9 || p7;
  const alphaP6P5Max = beltTangentNormal(p6, p5MaxNominal).n;
  const alphaP5RearMax = beltTangentNormal(p5MaxNominal, upperRearStation).n;
  const nxF = Math.cos(alphaP6P5Max);
  const nzF = Math.sin(alphaP6P5Max);
  const txF = nzF;
  const tzF = -nxF;
  const nxR = Math.cos(alphaP5RearMax);
  const nzR = Math.sin(alphaP5RearMax);
  const txR = nzR;
  const tzR = -nxR;

  const rP6BeltOut = p6.r + primaryBeltT;
  const rP5BeltOut = idlerBeltPulleyR + primaryBeltT;
  const rRearBeltOut = upperRearStation.r + primaryBeltT;
  const clipBeltClear = 11.4; // Twin-jaw clip outer half-width (3.92 + 1.65 + 1.25 + 2.0 = 8.82) + 2.6 mm moving-belt clearance!

  const fStartY = p6.y + rP6BeltOut * nxF;
  const fStartZ = p6.z + rP6BeltOut * nzF;
  const fEndY = p5Max.y + rP5BeltOut * nxF;
  const fEndZ = p5Max.z + rP5BeltOut * nzF;
  const frontSpanLen = Math.hypot(fEndY - fStartY, fEndZ - fStartZ);
  const fT0 = frontSpanLen < 95 ? 0.25 : 0.34;
  const fT1 = 0.72;
  const sgY0 = Number((fStartY + fT0 * (fEndY - fStartY) + clipBeltClear * nxF).toFixed(2));
  const sgZ0 = Number((fStartZ + fT0 * (fEndZ - fStartZ) + clipBeltClear * nzF).toFixed(2));
  const sgY1 = Number((fStartY + fT1 * (fEndY - fStartY) + clipBeltClear * nxF).toFixed(2));
  const sgZ1 = Number((fStartZ + fT1 * (fEndZ - fStartZ) + clipBeltClear * nzF).toFixed(2));

  const rStartY = p5Max.y + rP5BeltOut * nxR;
  const rStartZ = p5Max.z + rP5BeltOut * nzR;
  const rEndY = upperRearStation.y + rRearBeltOut * nxR;
  const rEndZ = upperRearStation.z + rRearBeltOut * nzR;
  const rearPinT = isLegacy1140 ? 0.44 : 0.50;
  const clipBeltClearRear = isLegacy1140 ? (clipBeltClear + 3.0) : (clipBeltClear + 0.6);
  const sgY2 = Number((rStartY + rearPinT * (rEndY - rStartY) + clipBeltClearRear * nxR).toFixed(2));
  const sgZ2 = Number((rStartZ + rearPinT * (rEndZ - rStartZ) + clipBeltClearRear * nzR).toFixed(2));

  // Pin #4 (Rear-Lower 45° Snap-Latch Pin): identical to Pins #1–#3 (same 45° detent pin + twin-jaw snap clip)
  // positioned in the open pocket behind P8 and ahead of the 775 motor, well above 01b's rear curb & below GT2!
  const rearClipBossN = Number((3.70 + (fullSplashShroud.bayonet.beamThick || 1.40) + (fullSplashShroud.bayonet.reliefGap || 1.25) + 2.5).toFixed(2)); // 8.85 mm
  const rearClipBossBack = Number(((fullSplashShroud.bayonet.beamLen || 15.0) + 3.2).toFixed(2)); // 18.20 mm (+Z root)
  const rearClipBossFwd = 8.40; // 5.20 mm tip relief + 3.20 mm solid wall (-Z tip)
  const sgZ3Min = Math.max(tableBottomZ + 6.0 + rearClipBossFwd, shroudBootStepZ + 5.2 + rearClipBossFwd);
  const sgZ3Max = gt2RecessZMin - rearClipBossBack - 2.5;
  const sgZ3 = Number(Math.min(sgZ3Max, Math.max(sgZ3Min, 144.0)).toFixed(2));
  const p8OverlapsRearClipZ = (p8.z - p8.rFlange) < (sgZ3 + rearClipBossBack - 1.0);
  const sgY3Min = p8OverlapsRearClipZ
    ? (p8.y + p8.rFlange + 1.0 + rearClipBossN)
    : Math.max(shroudRearInY - 3.0, p8.y + 13.0) + rearClipBossN;
  const motorFrontAtMaxSlideY = (motorY - motorSlotTravel) - (p.motorFluxRingOD || p.motorOD) * 0.5;
  const sgY3Max = Math.min(
    motorFrontAtMaxSlideY - 2.0 - rearClipBossN,
    (motorY - motorSlotTravel) - motorRecessR - snapPinHeadR - 3.2
  );
  const sgY3 = Number((0.5 * (sgY3Min + sgY3Max)).toFixed(2));
  const sgPin3ClearMotor = Math.hypot((motorY - motorSlotTravel) - sgY3, motorZ - sgZ3) >= (motorRecessR + snapPinHeadR + 3.2);
  const sgPin3ClearP8 = !p8OverlapsRearClipZ
    ? (Math.hypot((sgY3 - rearClipBossN) - p8.y, (sgZ3 + rearClipBossBack) - p8.z) >= (p8.rFlange + 1.5))
    : ((sgY3 - rearClipBossN) >= (p8.y + p8.rFlange + 0.8));
  const hasRearLowerPin = (sgZ3Max >= sgZ3Min) && (sgY3Max >= sgY3Min - 0.5) && sgPin3ClearMotor && sgPin3ClearP8;
  const hasRearUpperPin = (sgZ2 < cframeTopZ - 7.5) && (sgY2 > p5.y + primaryTensSlotW * 0.5 + 14.0);

  const visorStartAngle = p6.theta - (6 * Math.PI) / 180;
  const visorEndAngle = Math.min((172 * Math.PI) / 180, p6.theta + (16 * Math.PI) / 180);

  const splashGuardWallT = 4.6;
  const sgSpigotWall = Math.min(1.5, Math.max(1.0, 4.6 - boltHoleR - tol));
  const sgSpigotR = boltHoleR + sgSpigotWall;
  const sgSocketR = sgSpigotR + tol;
  const sgConeD = sgSocketR - boltHoleR;
  const sgSocketStraightD = Math.min(1.5, Math.max(0.7, splashGuardWallT - 1.8 - sgConeD));
  const sgSpigotH = Math.min(1.9, sgSocketStraightD + 0.35);
  const sgSpigotChamf = Math.min(0.5, sgSpigotH * 0.35, sgSpigotWall * 0.4);
  const splashGuardInterlock = {
    wallT: splashGuardWallT,
    spigotR: sgSpigotR,
    socketR: sgSocketR,
    spigotH: sgSpigotH,
    spigotChamf: sgSpigotChamf,
    socketStraightD: sgSocketStraightD,
    socketConeD: sgConeD
  };
  const splashGuardBolts = [
    { y: sgY0, z: sgZ0, role: 'front_low',  type: 'snap',  tx: txF, ty: tzF, nx: nxF, ny: nzF },
    { y: sgY1, z: sgZ1, role: 'front_high', type: 'snap',  tx: txF, ty: tzF, nx: nxF, ny: nzF },
    ...(hasRearUpperPin ? [{ y: sgY2, z: sgZ2, role: 'rear_upper', type: 'snap',  tx: txR, ty: tzR, nx: nxR, ny: nzR }] : []),
    ...(hasRearLowerPin ? [{ y: sgY3, z: sgZ3, role: 'rear_lower', type: 'snap', tx: 0, ty: -1, nx: 1, ny: 0 }] : [])
  ];

  // Front-Side Universal Vertical M4 Accessory Slot on 03_cframe_drive_spine (right +X outside face!):
  // M4 Hex / SHCS bolts pass left-to-right (-X -> +X) with heads recessed 100% flush inside 03's anti-rotation
  // 7.35 × 4.2 mm -X channel (zero belt interference), exposing a clean 4.4 mm vertical slot on the +X outside!
  const accY = Number((0.5 * (sgY0 + sgY1) + 0.5).toFixed(2));
  const accTOnB0B1 = (accY - sgY0) / Math.max(1e-3, sgY1 - sgY0);
  const accZOnB0B1 = sgZ0 + accTOnB0B1 * (sgZ1 - sgZ0);
  const accSlotW = Number((m4HoleR * 2).toFixed(2));      // 4.40 mm M4 vertical through-slot on +X outside face
  const accTrackW = Number((m4HexAF + 0.10).toFixed(2));  // 7.35 mm flush anti-rotation M4 hex-head/SHCS/nut channel on -X
  const accZTopFull = Number((accZOnB0B1 - 2.0).toFixed(2));
  const accInnerArchR = Math.max(40.0, bladeInnerR - 7.0);
  const accInnerArchZ = bladeCenterZ + Math.sqrt(Math.max(0, accInnerArchR * accInnerArchR - accY * accY));
  const accClearStabZ = stabClampZ + Math.sqrt(Math.max(0, 17.5 * 17.5 - (accY - stabClampY) * (accY - stabClampY)));
  const accZBot = Number(Math.max(accInnerArchZ + 11.5, accClearStabZ, p6.z + 4.5).toFixed(2));
  // Trimmed 50% from the top (bottom end stays fixed)
  const accZTop = Number((accZBot + 0.5 * (accZTopFull - accZBot)).toFixed(2));
  const frontAccessorySlot = {
    enabled: (accZTopFull - accZBot) >= 20.0,
    y: accY,
    zBot: accZBot,
    zTop: accZTop,
    travelMm: Number((accZTop - accZBot).toFixed(1)),
    slotW: accSlotW,
    trackW: accTrackW,
    trackDepth: wCore0
  };

  const beltCoverBolts = [
    { y: coverRearBoltY, z: coverRearTopZ },
    { y: coverRearBoltY, z: coverRearBotZ },
    { y: coverFrontTopY, z: coverFrontTopZ }
  ];
  const covSpigotWall = Math.min(2.0, Math.max(1.2, 5.0 - boltHoleR - tol - 0.3));
  const covSpigotR = boltHoleR + covSpigotWall;
  const covSocketR = covSpigotR + tol;
  const covConeD = covSocketR - boltHoleR;
  const covSocketStraightD = Math.min(1.8, Math.max(0.8, motorFlangeT - 0.4 - covConeD));
  const covSpigotH = Math.min(2.2, covSocketStraightD + 0.35);
  const covSpigotChamf = Math.min(0.5, covSpigotH * 0.35, covSpigotWall * 0.4);
  const beltCoverInterlock = {
    spigotR: covSpigotR,
    socketR: covSocketR,
    spigotH: covSpigotH,
    spigotChamf: covSpigotChamf,
    socketStraightD: covSocketStraightD,
    socketConeD: covConeD
  };

  // Curved arc registration keys on 03_cframe_drive_spine (+X mating face) interlocking 19a & 19c belt guide rails!
  // Anchored strictly to `frozenRailInnerR` so frozen 03_cframe_drive_spine.stl's 4 printed arc keys remain bit-identical!
  const railMainCheekT = Math.max(1.8, (spineInnerX - 0.10) - railSlotHalfX);
  const railKeyTol = Math.min(0.25, tol);
  const railKeyMidR = 0.5 * (frozenRailInnerR + railOuterR) + 0.10;
  const railKeyRadialW = Math.min(1.45, Math.max(1.0, (railOuterR - frozenRailInnerR) - 2.2 - 2 * railKeyTol));
  const railKeyInR = railKeyMidR - railKeyRadialW * 0.5;
  const railKeyOutR = railKeyMidR + railKeyRadialW * 0.5;
  const railPocketInR = Math.max(frozenRailInnerR + 0.85, railKeyInR - railKeyTol);
  const railPocketOutR = Math.min(railOuterR - 0.85, railKeyOutR + railKeyTol);
  const railKeyH = Math.min(1.6, Math.max(0.9, railMainCheekT - 2.15));
  const railKeyPocketD = Math.min(railMainCheekT - 1.5, railKeyH + 0.25);
  const railKeyChamf = Math.min(0.35, railKeyH * 0.3, railKeyRadialW * 0.25);
  const [ub0, ub1] = beltGuideRails.upper.bolts;
  const [ucb0] = beltGuideRails.upper.capBolts;
  const railKeyAngTol = railKeyTol / Math.max(20, railKeyMidR);
  const makeArcKey = (id, theta, halfAngDeg) => {
    const halfAng = (halfAngDeg * Math.PI) / 180;
    return { id, theta, halfAng, pocketHalfAng: halfAng + railKeyAngTol };
  };
  const railSpineKeys = {
    rKeyIn: railKeyInR,
    rKeyOut: railKeyOutR,
    rPocketIn: railPocketInR,
    rPocketOut: railPocketOutR,
    keyH: railKeyH,
    pocketD: railKeyPocketD,
    keyChamf: railKeyChamf,
    // Place lower & upper keys strictly on solid-backed spans clear of ALL spine bolts, cap studs & flush windows!
    lower: [
      makeArcKey('rail_key_l1', (-95.0 * Math.PI) / 180, 3.8),
      makeArcKey('rail_key_l2', (-38.5 * Math.PI) / 180, 4.5)
    ],
    upper: [
      makeArcKey('rail_key_u1', 0.5 * (ub0.theta + ucb0.theta), 4.5),
      makeArcKey('rail_key_u2', 0.5 * (ucb0.theta + ub1.theta), 4.2)
    ]
  };

  // 10b. Integrated Dry Drip-Proof Power Supply & Side-Facing PWM Speed-Control Bay (Caliper-Verified!)
  //      - Rear Vertical Drip-Proof Chimney Backpack (Henxlco B083QLZXPX 24V 10A 240W PSU: 200 × 110 × 50 mm):
  //          * Bolted via its 4× real M3 rear mounting holes (85×126 mm: 15 mm from -X left, 10 mm from +X right, 61 mm from bottom).
  //          * Solid metal backplate faces front (-Y); perforated mesh faces rear (+Y) behind 45° downward-sloping rain-shedding louvers
  //            + overhanging sloped top drip roof + bottom cold-air intake vents (zero water drips inside, full chimney convection!).
  //          * 110V/220V selector switch completely sealed behind solid outer wall (verify 110V before closing cover!).
  //          * Terminals at bottom (15.5 mm recess, 27 mm clear shroud): L/N/GND occupy +X side (41 mm from AC edge to GND/COM gap!)
  //            isolated by a full solid 3.2 mm ABS barrier & horizontal AC floor shelf above an enclosed lower 24V DC wire conduit!
  //      - Right-Side Drip-Proof Side-Facing PWM Control Pod (RioRand 30A PWM: 85×59×32 mm case + 5 mm PCB + attached knob):
  //          * PCB sits flat horizontal bottom-down on printed zero-nut alignment pegs engaging the 1 mm metal case slots!
  //          * Attached Ø23×15 mm speed knob faces right (+X) through a Ø12 mm bore under a sloped overhanging drip brow;
  //            large Safety-Yellow 3D-printed external slide switch lever (23c) links directly to the internal Brake/Stop/Run tab
  //            right beside the speed knob, and the 38×13×26 mm inline 30A blade fuse sits inside the dry lower chamber!
  const footFrontLRef = Math.min(sumpLeftOuterX - 11.2, tableWings.leftX + 11.0);
  const footRearLRef = Math.min(rearChassisLeftX - 10.0, footFrontLRef);
  const footRRef = Math.max(sumpRightOuterX + 11.5, tableWings.rightX - 11.0);
  const footY1Ref = rearChassisOuterY + 0.9;
  const baseRearFootBolts = [
    { x: footRearLRef + 6.2, y: footY1Ref - 13.5 },
    { x: footRRef - 6.2,     y: footY1Ref - 13.5 }
  ];

  const isIecEntry = p.acEntryStyle === 'iec-c14-switched';
  const psuWallT = 3.6;
  const psuCoverT = 4.0;      // 4.0 mm cover supports true 45.0° downward-sloping rain-shedding louvers (0° overhang!)
  const psuFrontRibH = 4.2;   // 4.2 mm front clearance for recessed 22d M4 nuts + thermal air gap (standoffs unchanged!)
  const psuRearPlenumY = 3.0; // Reduced by 3.0 mm (was 6.0 mm) for tighter front spacing to 22b cover
  const psuSideGap = 2.6;     // 0.6 mm baseline + 2.0 mm added per-side clearance around PSU (-X & +X)
  const psuBottomGap = 2.0;   // +2.0 mm clearance between PSU bottom and inner support ledges / AC-DC barrier top
  const psuTopGap = 3.5;      // 1.5 mm baseline + 2.0 mm added top clearance above PSU (+Z)
  const psuCavW = p.psuWidth + psuSideGap * 2;           // 115.2 mm (along X; +2.0 mm per side around PSU)
  const psuCavD = p.psuHeight + 1.2;                     // 51.2 mm  (along Y)
  const psuCavH = psuBottomGap + p.psuLength + psuTopGap;// 205.5 mm (along Z; +2.0 mm bottom & +2.0 mm top around PSU)

  // Mate PSU Backpack right outer wall face-to-face against PWM Control Pod inner wall at X = footRRef + 1.0 (+48.0 mm)
  const psuOuterMaxX = footRRef + 1.0;
  const psuCavMaxX = psuOuterMaxX - psuWallT;
  const psuCavMinX = psuCavMaxX - psuCavW;
  const psuOuterMinX = psuCavMinX - psuWallT;
  const psuCenterX = 0.5 * (psuCavMinX + psuCavMaxX);

  const cradleRearMaxY = motorY + gt2Tensioner.motorSlotTravel + motorCradle.lipOutY;

  // Side-Facing Right PWM Control Pod (PCB flat horizontal bottom-down, knob facing +X, terminals & switch at front -Y!)
  const pwmWallT = 3.2;
  const pwmCoverT = 3.6;    // 3.6 mm outer right faceplate supports 45° rain-shedding louvers + clears 14.5 mm attached knob shaft!
  const pwmInnerWallX = psuOuterMaxX;
  const pwmCavMinX = pwmInnerWallX + pwmWallT;
  const pwmCavW_X = p.pwmWidth + 1.6;        // 60.6 mm along X for verified 59.0 mm PWM front-to-back depth!
  const pwmCavMaxX = pwmCavMinX + pwmCavW_X;
  const pwmOuterMaxX = pwmCavMaxX + pwmCoverT;
  const pwmMidX = 0.5 * (pwmCavMinX + pwmCavMaxX);

  const pwmPcbOverhangY = 5.0;               // Verified 5.0 mm PCB sticking out past metal case on terminal/switch side!
  const pwmFrontWireBayY = 20.0;             // 5 mm PCB + 15 mm clean bend radius for P+/P-/M+/M- wires & switch fork!
  const pwmFrontWallT = 3.6;
  const pwmFrontNoseY = Math.max(tableMaxY + 10.0, 74.0);
  const pwmCavMinY = pwmFrontNoseY + pwmFrontWallT;
  const pwmCaseMinY = pwmCavMinY + pwmFrontWireBayY; // u = 0 (left edge of 85 mm metal case)
  const pwmCaseMaxY = pwmCaseMinY + p.pwmLength;     // u = 85 (right edge of 85 mm metal case)
  const pwmCavMaxY = pwmCaseMaxY + 1.4;
  const pwmCavLenY = pwmCavMaxY - pwmCavMinY;

  const pwmWireFloorZ = baseFloorZ;          // 10.5 mm — coplanar dry floor with 22a!
  const pwmSeatZ = 34.0;                     // 23.5 mm dry lower bay for 38×26×13 mm inline 30A fuse holder laid flat + DC wires!
  const pwmCavH_Z = p.pwmHeight + 10.0;      // 42.0 mm cavity height (10 mm overhead dual-rail linear switch bay over 32 mm case!)
  const pwmCavTopZ = pwmSeatZ + pwmCavH_Z;   // 76.0 mm
  const pwmRoofTopZ = pwmCavTopZ + 14.0;     // 90.0 mm (10.4 mm top cover-bolt rail + 3.6 mm drip brow; still +31.9 mm below belt cover!)
  const pwmDripBrowX = pwmOuterMaxX + 8.0;   // Overhanging drip brow shielding knob, oversized 20×11 mm yellow switch paddle & louvers!

  // Verified RioRand Attached Speed Knob (centered 42.5 mm from u=85 right edge, 19 mm down from top of 32 mm case -> +13 mm above PCB!)
  const pwmKnobY = pwmCaseMaxY - 42.5;
  const pwmKnobZ = pwmSeatZ + (p.pwmHeight - 19.0);
  const pwmKnob = {
    y: pwmKnobY,
    z: pwmKnobZ,
    holeR: 6.0,          // Verified Ø12.0 mm clearance bore for shaft + nut
    capR: 11.5,          // Verified Ø23.0 mm removable plastic knob
    capH: 15.0,          // Verified 15.0 mm tall knob cap
    shaftProtrude: 14.5  // Verified 14.5 mm shaft protrusion from metal front face
  };

  // Verified RioRand Brake/Stop/Run Internal Switch & Dual-Rail Linear Slide Carriage (23c + 23e)
  // Switch points UP (+Z), slides 4 mm along Y (left-to-right facing knob), 11 mm housing / 13.5 mm actuator from 59 mm back edge!
  // Shifted +8.0 mm right (+Y, toward Ø12 speed knob) from physical fit test so 23b's slot & right V-rail align with 23c's drive post!
  const pwmCaseBackX = pwmCavMinX + 0.8;
  const pwmCaseFrontX = pwmCaseBackX + p.pwmWidth; // v = 0 metal knob face!
  const pwmRailZBot = pwmSeatZ + p.pwmHeight + 1.4; // 67.4 mm (+1.4 mm above 66.0 mm metal case top)
  const pwmRailZTop = pwmSeatZ + p.pwmHeight + 9.0; // 75.0 mm (-1.0 mm below 76.0 mm cavity ceiling)
  const pwmSwitch = {
    caseBackX: pwmCaseBackX,
    caseFrontX: pwmCaseFrontX,
    housingX: pwmCaseBackX + 11.0,
    actuatorX: pwmCaseBackX + 13.5,
    yCenter: pwmCaseMinY + 5.5,       // Shifted +8.0 mm right (+Y) matching physical switch alignment (keeps 23c STL geometry unchanged!)
    travelY: 4.0,
    baseTopZ: pwmSeatZ + 15.0,        // Top of switch housing base (15 mm from PCB bottom)
    tabW: 2.6,                        // Along slide axis (Y)
    tabL: 3.0,                        // Along X
    tabH: 5.0,                        // Pointing UP (+Z, 1 mm gap to metal case above, 3 mm side clearance)
    termTopZ: pwmSeatZ + (p.pwmHeight - 10.0), // Terminal housing sits 10 mm down from top of 32 mm case (Z = 56 mm)
    railZBot: pwmRailZBot,
    railZTop: pwmRailZTop,
    railDepth: 3.0,                   // 45.0° opposed V-rails (7.6 mm base -> 1.6 mm flat nose, 76 mm wheelbase!)
    extSlotYCenter: pwmCaseMinY - 1.6,         // Centered at Y ≈ 98.0 mm (+8.0 mm right / closer to Ø23 speed knob!)
    extSlotZCenter: 0.5 * (pwmRailZBot + pwmRailZTop) // 71.2 mm (dead-centered on dual opposed 45° V-rails!)
  };

  // Verified 2× M3 Bottom Mounting Holes on RioRand 30A PWM:
  // Centered 5.0 mm from back edge (caseBackX + 5.0 = 57.0 mm); #1 is 13.0 mm from right (caseMaxY - 13.0 = 171.6 mm),
  // #2 is 67.0 mm left of #1 (104.6 mm = 5.0 mm from left edge of 85 mm case)!
  const pwmMountBolts = [
    { x: Number((pwmCaseBackX + 5.0).toFixed(2)), y: Number((pwmCaseMaxY - 13.0).toFixed(2)), role: 'rear-right' },
    { x: Number((pwmCaseBackX + 5.0).toFixed(2)), y: Number(Math.max(pwmCaseMinY + 3.5, pwmCaseMaxY - 13.0 - 67.0).toFixed(2)), role: 'rear-left' }
  ];

  const psuFrontOuterY = Math.ceil(Math.max(
    footY1Ref + 2.0,
    cradleRearMaxY + 2.5,
    pwmCavMaxY + 12.0,
    rearAccessoryRail.enabled ? (rearAccessoryRail.wallY + rearAccessoryRail.depth + 3.5) : 0
  ));
  const psuFrontInnerY = psuFrontOuterY + psuWallT;
  const psuFrontFaceY = psuFrontInnerY + psuFrontRibH;
  const psuRearFaceY = psuFrontFaceY + psuCavD;
  const psuHousingRearRimY = psuRearFaceY + psuRearPlenumY;
  const psuCoverOuterY = psuHousingRearRimY + psuCoverT;

  const psuChamberFloorZ = baseFloorZ; // 10.5 mm (+ 3.0 mm TPU feet = 13.5 mm above bench puddles!)
  const psuDcConduitTopZ = psuChamberFloorZ + 12.0; // 22.5 mm: 12 mm tall enclosed isolated 24V DC conduit along bottom!
  const psuAcShelfTopZ = psuDcConduitTopZ + 3.2;    // 25.7 mm: solid 3.2 mm horizontal ABS floor under AC terminal bay!
  const psuChamberH = isIecEntry ? 72.0 : 42.0;     // 26.8 mm clear AC chamber above DC conduit (or 56.8 mm for switched IEC C14!)
  const psuSeatZ = psuChamberFloorZ + psuChamberH;  // Top of inner side ledges & AC/DC splitter wall (2.0 mm below PSU bottom!)
  const psuBottomZ = psuSeatZ + psuBottomGap;       // Nominal PSU bottom face (+2.0 mm clear above inner ledges & AC/DC splitter!)
  const psuCavTopZ = psuSeatZ + psuCavH;
  const psuRoofOuterZ = psuCavTopZ + 12.5; // Solid overhanging top rain-eave hood shielding 22a/22b seam + top cover bosses!

  // Verified PSU Orientation (solid backplate forward -Y, perforated mesh rear +Y, terminals bottom -Z):
  //   - Viewing from REAR (-Y, perforated front face): LEFT = +X (AC: L/N/GND, 41 mm wide!), RIGHT = -X (DC: COM/+V/+V ADJ/LED!)
  //   - Viewing from FRONT (+Y, solid backplate): LEFT = -X (M3 holes 15 mm from edge), RIGHT = +X (M3 holes 10 mm from edge)!
  // Because psuRightEdgeX sits psuSideGap (2.6 mm) inside psuCavMaxX (+2.0 mm vs original 0.6 mm), the horizontal AC floor shelf
  // [bX1 .. psuCavMaxX] extends by +2.0 mm (40.0 -> 42.0 mm) so the vertical AC/DC splitter wall stays at exact 41.0 mm relative to the PSU!
  const acDcBarrierT = 3.2;
  const psuRightEdgeX = psuCenterX + p.psuWidth * 0.5;
  const psuLeftEdgeX = psuCenterX - p.psuWidth * 0.5;
  const acDcBarrierX = Number((psuRightEdgeX - 41.0).toFixed(2)); // Verified exact 41 mm from AC-side edge to GND/COM gap!
  const acChamberCenterX = 0.5 * ((acDcBarrierX + acDcBarrierT * 0.5) + psuCavMaxX); // +X side = 110V AC chamber!
  const dcChamberCenterX = 0.5 * (psuCavMinX + (acDcBarrierX - acDcBarrierT * 0.5)); // -X side = 24V DC chamber!

  // Verified 4× M3 Rear Mounting Holes on PSU backplate (85 × 126 mm; back-view 15 mm from -X left, 10 mm from +X right, 61 mm from bottom!)
  const psuMountBolts = [
    { x: Number((psuLeftEdgeX + 15.0).toFixed(2)),  z: Number((psuBottomZ + 61.0).toFixed(2)),         role: 'bot-left' },
    { x: Number((psuRightEdgeX - 10.0).toFixed(2)), z: Number((psuBottomZ + 61.0).toFixed(2)),         role: 'bot-right' },
    { x: Number((psuLeftEdgeX + 15.0).toFixed(2)),  z: Number((psuBottomZ + 61.0 + 126.0).toFixed(2)), role: 'top-left' },
    { x: Number((psuRightEdgeX - 10.0).toFixed(2)), z: Number((psuBottomZ + 61.0 + 126.0).toFixed(2)), role: 'top-right' }
  ];
  const psuLed = {
    x: Number((psuLeftEdgeX + 6.0).toFixed(2)),  // Verified 6 mm from DC-side edge (-X)!
    z: Number((psuBottomZ + 20.0).toFixed(2))    // Verified 20 mm up from bottom!
  };
  const psuTermRecessH = 15.5;   // Verified 15.5 mm terminal recess height
  const psuShroudDepth = 27.0;   // Verified 27.0 mm clear terminal shroud depth from perforated front face

  // 110V / 220V selector switch intentionally SEALED INACCESSIBLE (zero side opening -> maximum drip resistance!)
  const psuSwitchWinEnabled = false;

  // 6× Perimeter M4×12 Rear-Cover Bolts (2× in solid bottom plinth clear of DC conduit & foot tracks, 2× mid side ears, 2× top!)
  const psuEarOutX = 10.6;
  const psuMidEarZ = psuSeatZ + psuCavH * 0.52;
  const psuCoverBolts = [
    { x: psuCavMinX + 30.0,      z: 5.3,                     role: 'bot-left' },
    { x: psuCavMaxX - 30.0,      z: 5.3,                     role: 'bot-right' },
    { x: psuOuterMinX - 4.8,     z: psuMidEarZ,              role: 'mid-left' },
    { x: psuOuterMaxX + 4.8,     z: psuMidEarZ,              role: 'mid-right' },
    { x: psuCavMinX + 6.0,       z: psuCavTopZ + 4.8,        role: 'top-left' },
    { x: psuCavMaxX - 6.0,       z: psuCavTopZ + 4.8,        role: 'top-right' }
  ];

  // AC Cord Entry / Strain Relief (inside isolated +X AC chamber ABOVE the 25.7 mm horizontal AC floor shelf!)
  const acCordCenterX = acChamberCenterX;
  const acCordCenterZ = isIecEntry ? (psuAcShelfTopZ + 28.5) : (psuAcShelfTopZ + 13.5);
  const acClampBoltOffsetX = 10.5;
  const acClampBolts = [
    { x: acCordCenterX - acClampBoltOffsetX, z: acCordCenterZ },
    { x: acCordCenterX + acClampBoltOffsetX, z: acCordCenterZ }
  ];
  const iecCutoutW = 27.5;
  const iecCutoutH = 47.5;

  // Flat-printed ABS-GF Base Tie Bracket (legacy fallback only if rear rail disabled)
  const tieThickZ = 6.0;
  const tieFrontY = baseRearFootBolts[0].y - 7.5;
  const tieRearY = psuFrontInnerY + 18.0;
  const tieDockBolts = [
    { x: Math.max(psuCavMinX + 12.0, baseRearFootBolts[0].x + 6.0), y: psuFrontInnerY + 10.5 },
    { x: Math.min(psuCavMaxX - 14.0, baseRearFootBolts[1].x - 6.0), y: psuFrontInnerY + 10.5 }
  ];

  // Lower rear lap-joint arm hugs 22a's right lower wall [psuFrontOuterY .. pwmLapMaxY] for enclosed 24V DC conduit + M4×12 joiner bolts!
  const pwmLapMaxY = Math.min(psuHousingRearRimY - 14.0, Math.max(psuFrontInnerY + 34.0, pwmCavMaxY + 36.0));
  const pwmLapTopZ = Math.min(psuDcConduitTopZ + 4.0, pwmSeatZ);

  // Enclosed 24V DC Pass-Through Wire Tunnel (strictly inside lower isolated DC conduit Z = 10.5..22.5 below AC floor shelf!)
  const dcTunnelMinY = psuFrontInnerY + 12.0;
  const dcTunnelMaxY = Math.min(pwmLapMaxY - 12.0, dcTunnelMinY + 12.0);
  const dcTunnelMinZ = psuChamberFloorZ + 1.5;
  const dcTunnelMaxZ = psuDcConduitTopZ - 1.0;
  const joinLowerBoltsX = [
    { y: psuFrontInnerY + 5.5, z: 0.5 * (dcTunnelMinZ + dcTunnelMaxZ) },
    { y: pwmLapMaxY - 6.5,     z: 0.5 * (dcTunnelMinZ + dcTunnelMaxZ) }
  ];
  const joinUpperBoltY = {
    x: pwmInnerWallX + 8.0,
    z: Math.min(pwmRoofTopZ - 12.0, pwmSeatZ + pwmCavH_Z * 0.65)
  };

  // 4× Perimeter M4×12 Right-Cover Bolts on 23a/23b (in solid top & bottom rails — strictly clear of 23e thumb paddle!)
  const pwmCoverBolts = [
    { y: pwmFrontNoseY + 6.0, z: 5.3 },
    { y: pwmFrontNoseY + 6.0, z: pwmCavTopZ + 5.4 },
    { y: psuFrontOuterY - 6.0, z: 5.3 },
    { y: psuFrontOuterY - 6.0, z: pwmCavTopZ + 5.4 }
  ];

  // Verified 38 × 13 × 26 mm Inline 30A Blade Fuse Holder Cradle (laid flat 38 along Y × 26 along X × 13 mm tall in lower dry bay!)
  const fuseCaddy = {
    yCenter: Number((0.5 * (pwmCaseMinY + pwmCaseMaxY)).toFixed(1)),
    zCenter: pwmWireFloorZ + 8.5,
    bodyLen: 38.0,
    bodyW: 26.0,
    bodyH: 13.0
  };

  // 4× Slide-In 45° Dovetail TPU Anti-Slip Foot Pads (coplanar at Z = -3.0 mm with front sump TPU feet!)
  const dockFootPadH = 3.0;
  const dockFeet = [
    // 2× under 22a Rear PSU Backpack (dovetail runs along Y, slides straight in from rear!)
    { id: 'dock_foot_psu_l', label: 'PSU Rear-Left',  axis: 'y', x: psuOuterMinX + 16.0, y: 0.5 * (psuFrontOuterY + psuHousingRearRimY), len: 24.0, w: 14.0 },
    { id: 'dock_foot_psu_r', label: 'PSU Rear-Right', axis: 'y', x: psuOuterMaxX - 16.0, y: 0.5 * (psuFrontOuterY + psuHousingRearRimY), len: 24.0, w: 14.0 },
    // 2× under 23a Right PWM Control Pod (dovetail runs along X, slides straight in from right!)
    { id: 'dock_foot_pwm_f', label: 'PWM Front-Right', axis: 'x', x: pwmMidX, y: pwmFrontNoseY + 22.0, len: 28.0, w: 14.0 },
    { id: 'dock_foot_pwm_r', label: 'PWM Mid-Right',   axis: 'x', x: pwmMidX, y: pwmCavMaxY - 12.0,   len: 28.0, w: 14.0 }
  ];

  const electronics = {
    enabled: Boolean(p.includeElectronicsBay),
    acEntryStyle: p.acEntryStyle,
    isIecEntry,
    baseRearFootBolts,
    footRearLRef,
    footRRef,
    footY1Ref,
    psu: {
      length: p.psuLength,
      width: p.psuWidth,
      height: p.psuHeight,
      wallT: psuWallT,
      coverT: psuCoverT,
      frontRibH: psuFrontRibH,
      rearPlenumY: psuRearPlenumY,
      sideGap: psuSideGap,
      bottomGap: psuBottomGap,
      topGap: psuTopGap,
      cavW: psuCavW,
      cavD: psuCavD,
      cavH: psuCavH,
      outerMinX: psuOuterMinX,
      outerMaxX: psuOuterMaxX,
      cavMinX: psuCavMinX,
      cavMaxX: psuCavMaxX,
      centerX: psuCenterX,
      frontOuterY: psuFrontOuterY,
      frontInnerY: psuFrontInnerY,
      frontFaceY: psuFrontFaceY,
      rearFaceY: psuRearFaceY,
      housingRearRimY: psuHousingRearRimY,
      coverOuterY: psuCoverOuterY,
      chamberFloorZ: psuChamberFloorZ,
      dcConduitTopZ: psuDcConduitTopZ,
      acShelfTopZ: psuAcShelfTopZ,
      chamberH: psuChamberH,
      seatZ: psuSeatZ,
      bottomZ: psuBottomZ,
      cavTopZ: psuCavTopZ,
      roofOuterZ: psuRoofOuterZ,
      acDcBarrierT,
      acDcBarrierX,
      acChamberCenterX,
      dcChamberCenterX,
      mountBolts: psuMountBolts,
      led: psuLed,
      termRecessH: psuTermRecessH,
      shroudDepth: psuShroudDepth,
      switchWinEnabled: psuSwitchWinEnabled,
      earOutX: psuEarOutX,
      midEarZ: psuMidEarZ,
      coverBolts: psuCoverBolts,
      acCordCenterX,
      acCordCenterZ,
      acClampBoltOffsetX,
      acClampBolts,
      iecCutoutW,
      iecCutoutH
    },
    tieBracket: {
      thickZ: tieThickZ,
      frontY: tieFrontY,
      rearY: tieRearY,
      baseBolts: baseRearFootBolts,
      dockBolts: tieDockBolts
    },
    pwm: {
      length: p.pwmLength,
      width: p.pwmWidth,
      height: p.pwmHeight,
      pcbOverhangY: pwmPcbOverhangY,
      frontWireBayY: pwmFrontWireBayY,
      frontWallT: pwmFrontWallT,
      wallT: pwmWallT,
      coverT: pwmCoverT,
      innerWallX: pwmInnerWallX,
      cavMinX: pwmCavMinX,
      cavMaxX: pwmCavMaxX,
      cavW_X: pwmCavW_X,
      outerMaxX: pwmOuterMaxX,
      dripBrowX: pwmDripBrowX,
      midX: pwmMidX,
      frontNoseY: pwmFrontNoseY,
      cavMinY: pwmCavMinY,
      caseMinY: pwmCaseMinY,
      caseMaxY: pwmCaseMaxY,
      cavMaxY: pwmCavMaxY,
      cavLenY: pwmCavLenY,
      lapMaxY: pwmLapMaxY,
      lapTopZ: pwmLapTopZ,
      wireFloorZ: pwmWireFloorZ,
      seatZ: pwmSeatZ,
      cavH_Z: pwmCavH_Z,
      cavTopZ: pwmCavTopZ,
      roofTopZ: pwmRoofTopZ,
      knob: pwmKnob,
      switchSpec: pwmSwitch,
      mountBolts: pwmMountBolts,
      coverBolts: pwmCoverBolts,
      fuseCaddy
    },
    dcTunnel: {
      minY: dcTunnelMinY,
      maxY: dcTunnelMaxY,
      minZ: dcTunnelMinZ,
      maxZ: dcTunnelMaxZ
    },
    joinLowerBoltsX,
    joinUpperBoltY,
    dockFootPadH,
    dockFeet
  };

  // 11. Performance & Clearance Telemetry
  const motorLoadRpm = 7200;
  const driveShaftRpm = motorLoadRpm / gearRatio;
  const beltLinearMps = (Math.PI * (driveBeltPulleyR * 2 / 1000) * driveShaftRpm) / 60;
  const bladeRpm = (beltLinearMps * 60) / (Math.PI * (p.bladeOD / 1000));
  const p6ClearH = Math.max(0, (p6.z - p6.rFlange - primaryBeltT) - tableTopZ);
  const shroudSkirtClearH = Math.max(0, (p6.z - fullSplashShroud.p6OutR) - tableTopZ);
  const usableThroatHeightMm = p.includeSplashHood ? Math.min(p6ClearH, shroudSkirtClearH) : p6ClearH;
  const usableThroatDepthMm = Math.max(0, rearCutY - frontCutY - 6.0); // FULL open ring interior!
  const motorAboveWaterMm = motorZ - p.motorOD * 0.5 - waterLevelZ;
  const unsupportedBladeSpanMm = hasUpperStabilizer
    ? Math.max(0, (pinchHigh.z - pinchOuterR) - (pinchLow.z + pinchOuterR))
    : Math.max(0, (bladeCenterZ + Math.sin(p6.theta) * bladeR) - (pinchLow.z + pinchOuterR));

  const warnings = [];
  if (p1.z + p1.rFlange > pinchLowBottomZ - 1.2) {
    warnings.push('Lower-front belt idler (P1) is very close to the under-table pinch bridge.');
  }
  const minExpectedThroat = isMidThroat ? 24 : 32;
  if (usableThroatHeightMm < minExpectedThroat) {
    warnings.push(`Usable cutting height above table is ${usableThroatHeightMm.toFixed(0)} mm; larger blade or smaller idlers increase clearance.`);
  }
  if (motorZ - p.motorOD * 0.5 < tableBottomZ + 2.0) {
    warnings.push('Motor body sits close to the rear chassis deck height.');
  }
  if (p.tableDepth < minTableDepthMm - 0.5) {
    warnings.push(`Worktable depth clamped to ${minTableDepthMm.toFixed(0)} mm (minimum required to clear the front water sump rim).`);
  }
  if (tableDepthMm > Math.max(p.bedWidth, p.bedDepth)) {
    warnings.push(`Worktable depth (${tableDepthMm.toFixed(0)} mm) exceeds selected printer bed (${p.bedWidth}×${p.bedDepth} mm); reduce Worktable Depth or select a larger printer preset.`);
  }
  const p5RailClr0 = Math.hypot(p5Min.y, p5Min.z - bladeCenterZ) - railOuterR - p5BeltFlangeR;
  if (p5RailClr0 < 0.8) {
    warnings.push(`Oversized P5 idler (Ø${p.p5IdlerOD.toFixed(1)} mm) has only ${p5RailClr0.toFixed(1)} mm clearance to the upper belt guide rail at 0% tensioner position.`);
  }

  return {
    bladeR, bladeRadialHeight, bladeThickness, bladeInnerR, bladePitchR,
    primaryBeltW, primaryBeltT, primaryBeltPitch, primaryBeltToothDepth, beltBackingT, beltPitchFromBack, beltGrooveLipDepth, rBeltIn, rpBlade,
    driveBeltTeeth, driveBeltPulleyR, driveBeltFlangeR, idlerBeltTeeth, idlerBeltPulleyR, idlerBeltPitchR, idlerBeltFlangeR, p5BeltPulleyR, p5BeltPitchR, p5BeltFlangeR, p6BeltPulleyR, p6BeltPitchR, p6BeltFlangeR, p6Uses624ZZ, p6BossR, p4FlangeR, beltPulleyWidth,
    idlerFlangeBot, idlerTopRim, idlerTopBevel, idlerBeltCenterZ,
    driveFlangeBot, driveBeltSlotW, driveTopBevel, driveTopRim, drivePulleyBodyW, driveBeltCenterZ,
    rOrbitIdler, rOrbitP6, rOrbitBacker, rOrbitReturn, rOrbitDrive,
    baseFloorZ, bladeCenterZ, bladeBottomZ, bladeTopZ, waterLevelZ,
    tableThickness, tableTopZ, tableBottomZ, tableHalfW, tableMinY, tableMaxY, tableDepthMm, tableFrontReachMm, minTableDepthMm, tableSlotHalfW,
    frontCutY, rearCutY,
    p1, p2, p3, p4, pDrive, p5, p5Base, p6, p7, p8, p9, useP9Crown, beltPulleys, primaryBelt, primaryTensioner,
    primaryDriveEngagedTeeth, nominalPrimaryBeltMm, hasUpperStabilizer, visorStartAngle, visorEndAngle,
    pinchBearingOD, pinchBearingR, pinchBearingID, pinchBearingW, pinchOuterR, pinchTire, pinchAxisX, m4HoleR, m3HoleR, m4HexAF, m4BoltHexAF, m5HexAF, m3HexAF, m4SocketDia, m4SocketR,
    mainBearingSafeLandR, miniBearingSafeLandR, fasteners: VERIFIED_FASTENERS,
    pinchLow, pinchHigh, throatInsert,
    vGuideBearingOD, vGuideBearingID, vGuideBearingW, vGuideBearingPocketR, vGuideRadialGap,
    vGuideOD, vGuideOutR, vGuideActualGap, vGuideSlotOffsetMm, vGuideSlotHalfTravel,
    vGuideWidth, vGuideBore, vGuideGrooveDepth, vGuideGrooveRootW, vGuideFlangeThick, vGuideRootR, vGuideContactR, vOrbitR, vRollerOrbitR, vGuideSnapMetrics, vGuideSnapCollarH, vGuideSnapCollarR, vGuideSleeve,
    g1, g2, g3, g4, vGuideStations,
    beltGuideRails, beltGuideRailBolts, beltGuideRailCapBolts, railSpineKeys, railBladeCoverMm,
    symIdler, bladeKeepers,
    spineInnerX, spineThick, spineOuterX, motorFlangeT, motorMountSpacerT, motorMountFaceX, zFlangeStart, bPocketD, driveCenterBoreR,
    wCore0, wCore1, wCoverNut, wDriveOuterPocket, leadCenterW, leadCenterX,
    leftBridgeInnerX, leftBridgeWall, leftBridgeThick, leftBridgeOuterX, leftBridgeDriveOuterX, leftBridgeDrivePocketD, leftBridgeDriveSnapMetrics,
    axleHeadSeatX, axleNutSeatX,
    motorPulleyPitchR, motorPulleyFlangeR, drivenPulleyPitchR, drivenPulleyFlangeR, gearRatio,
    motorPulleyHubInboard, motorPulleySpec, motorVentSpec, beltPlaneX, drivenFlangeBot, drivenBeltSlotW, drivenTopBevel, drivenTopRim, drivenPulleyBodyW, drivenBeltCenterZ, drivenPulleyHubH, driveShaftCollarW, driveShaftCollarNoseH, driveShaftCollarTotalW, driveShaftCollarSpec, beltCoverOuterX, shaftFlatDepth, motorBeltLengthMm, motorBeltCenterDist, motorY, motorZ, motorRecessR,
    secondaryBelt, gt2Tensioner,
    wallT, sumpInnerMinX, sumpInnerMaxX, sumpLeftOuterX, rearChassisLeftX, sumpRightOuterX,
    sumpInnerMinY, sumpOuterMinY, sumpInnerMaxY, sumpRearWallOuterY, rearChassisOuterY,
    drainPort, sumpCradle, sumpFloorSlope, baseSplit, frontDovetail, frontLegSupport, frontSideAccessoryRail, sideAccessoryRail, rearSideAccessoryRail, rearAccessoryRail, worktableRearSlots, tableWings, rearAccessBay, rearSumpDams, fullSplashShroud,
    cframeTopZ, zMotorTop, zMotorPodTop, cframeRearY, rearDeckMinY, yBridgeRear,
    cframeMortise, motorCradle, stabArmX0, stabArmX1, stabNutSeatX, stabKeyEndX, stabStemWidth, stabShoulderDepth, stabClampOuterX, stabLockBoltLen, stabBoltSeatX, stabKnobFloorH,
    bearingPocketR, absBearingShrinkageScale, absBearingPocketR, shaftClearanceR, shaftSnugR, driveShaftUndersize, printedDriveShaftR, boltHoleR, boltHexAF,
    mainBearingSnapLip, miniBearingSnapLip, vGuideSnapLip,
    idlerPocketDepth, idlerBearingRightOffset,
    vGuidePocketDepth, vGuideBearingRightOffset,
    useIdlerBushing, idlerBoltDia, idlerAxleClearanceR, idlerHexAF, idlerHexCircumR, idlerSocketDia, idlerSocketR, idlerPulleyBoreR,
    motorCradleBolts, splashGuardBolts, splashGuardWallT, splashGuardInterlock, frontAccessorySlot, beltCoverBolts, beltCoverInterlock,
    electronics,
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
      overallWidthMm: Math.max(
        tableHalfW * 2,
        beltCoverOuterX - rearChassisLeftX,
        p.includeElectronicsBay ? (pwmOuterMaxX - Math.min(-tableHalfW, psuOuterMinX)) : 0
      ),
      overallDepthMm: (p.includeElectronicsBay ? psuCoverOuterY : rearChassisOuterY) - Math.min(tableMinY, frontDovetail.tipY, frontLegSupport.enabled ? frontLegSupport.ySledFront : sumpOuterMinY),
      overallHeightMm: Math.max(cframeTopZ + 29.0, p.includeElectronicsBay ? psuRoofOuterZ + 4.0 : 0),
      tableWidthMm: tableHalfW * 2,
      tableDepthMm,
      tableFrontReachMm,
      sumpOuterWidthMm,
      sumpOuterDepthMm,
      sumpInnerWidthMm,
      sumpInnerDepthMm,
      sumpFrontAheadBladeMm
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
  const fM3 = kin.fasteners?.M3 || { hexHeadH: 2.0, shcsH: 3.0, nutH: 2.3, nylocH: 4.0 };
  const fM4 = kin.fasteners?.M4 || { hexHeadH: 3.0, shcsH: 4.2, nutH: 3.0, nylocH: 4.9, washerH: 0.8 };
  const fM5 = kin.fasteners?.M5 || { hexHeadH: 3.7, nutH: 3.9, nylocH: 4.9, washerH: 1.0 };

  const shaftStartX = kin.driveShaftCollarSpec.leftOuterX - 0.5;
  const shaftEndX = kin.driveShaftCollarSpec.rightOuterX + 0.5;
  const shaftLenMm = Math.round(shaftEndX - shaftStartX);

  const idlerDia = kin.idlerBoltDia;
  const idlerNylocH = idlerDia >= 7.5 ? 8.0 : (idlerDia >= 6.5 ? 7.0 : (idlerDia >= 5.5 ? 6.0 : (idlerDia >= 4.5 ? fM5.nylocH : (idlerDia >= 3.5 ? fM4.nylocH : fM3.nylocH))));
  const doubleShearGripMm = kin.axleHeadSeatX - kin.axleNutSeatX;
  const idlerBoltLenMm = Math.ceil((doubleShearGripMm + idlerNylocH + 1.5) / 5) * 5;
  const m4DoubleShearLenMm = Math.ceil((doubleShearGripMm + fM4.nylocH + 1.5) / 5) * 5;
  const pinchBoltExactMm = (kin.pinchLow.axisToFront + kin.pinchBearingW * 0.5 + fM4.nylocH + 1.5) - 3.6;
  const pinchBoltLenMm = Math.ceil(pinchBoltExactMm / 5) * 5;
  const stabLockBoltLenMm = Math.round(kin.stabLockBoltLen || 40);
  const gt2TensAxleExactMm = (kin.gt2Tensioner.bearingStartX + kin.gt2Tensioner.bearingW + fM4.nylocH + 1.2) - (kin.gt2Tensioner.blockStartX + 3.5);
  const gt2TensAxleLenMm = Math.ceil(gt2TensAxleExactMm / 5) * 5;
  const gt2TensAxleIsShcs = gt2TensAxleLenMm > 30;
  const gt2LeadBoltLenMm = kin.gt2Tensioner.leadBoltLenMm || 30;
  const primaryLeadBoltLenMm = kin.primaryTensioner.leadBoltLenMm || 30;
  const beltCoverNutSeatX = kin.spineInnerX + kin.wCoverNut;
  const beltCoverBoltLenMm = Math.ceil(((kin.beltCoverOuterX - (beltCoverNutSeatX - fM4.nutH)) + 0.5) / 5) * 5;
  const crossLeftLenMm = kin.cframeMortise.leftCrossBoltLen || 35;
  const crossRightLenMm = kin.cframeMortise.spineCrossBoltLen || 40;
  const nutH = params.boltSize >= 5.5 ? 5.0 : (params.boltSize >= 4.5 ? fM5.nutH : fM4.nutH);
  const cradleDeckLenMm = Math.ceil(((kin.tableBottomZ + 5.8 - (kin.rearAccessBay.zDeckNutTop - nutH)) + 1.5) / 5) * 5;
  const strapBoltLenMm = Math.ceil((((kin.motorZ + 1.5 + 0.4 + 6.0) - Math.max(kin.tableBottomZ + 15.6, (kin.motorZ + 1.5) - 12.0)) + 1.0) / 5) * 5;
  const pinchQty = kin.hasUpperStabilizer ? 4 : 2;
  const totalMainBearings = 3 + kin.beltPulleys.filter(st => !st.uses624ZZ).length;
  const total624Qty = pinchQty + (kin.p6Uses624ZZ ? 1 : 0) + 1; // 6× total (4× spares remaining from 10× stock!)
  const totalIdlerQty = kin.beltPulleys.length;
  const upperPinchBoltLenMm = 16; // On-hand M4×16 Hex Bolt (low-profile front head -> captive rear M4 Nyloc in 15b!)
  const m = kin.metrics;

  const hardwareBom = [
    { qty: 1, item: `Diamond Ring Blade — Ø${params.bladeOD.toFixed(1)} × ${params.bladeThickness.toFixed(2)}×${params.bladeRadialHeight.toFixed(2)} mm (${params.bladeProfile || 'round'}, NOMINAL / not yet caliper-measured — 100% open center!)` },
    { qty: 1, item: `Flipped GT2-${kin.nominalPrimaryBeltMm}mm Primary C-Loop Drive Belt (NOMINAL / not yet caliper-measured — ${params.primaryBeltWidth} mm wide, ${kin.primaryBeltPitch} mm pitch, blade slit on TOOTHED side; fits ${Math.round(m.primaryBeltMinMm)}–${Math.round(m.primaryBeltMaxMm)} mm via ${kin.primaryTensioner.strokeMm.toFixed(0)} mm P5 stroke; exterior ${m.primaryDriveTeeth}T P_drive engages ${m.primaryDriveWrapDeg.toFixed(0)}° / ~${m.primaryDriveEngagedTeeth} teeth via P7 & P8!)` },
    { qty: 1, item: `${params.motorName} Motor (Ø${params.motorOD} × ${params.motorLength} mm body + verified Ø${(params.motorFluxRingOD || 44.5).toFixed(1)} × ${(params.motorFluxRingLength || 34.0).toFixed(0)} mm magnetic flux ring @ ${(params.motorFluxRingFromFront || 6.0).toFixed(0)} mm from front + ${(params.motorRearProtrusion || 10.0).toFixed(0)} mm rear leads/shaft; M${Math.round(params.motorMountBolt)}×${params.motorMountPitch} mm mount, ${(params.motorSafeThreadDepth || 6.0).toFixed(0)} mm max safe front thread depth; mounted +${m.motorAboveWaterMm.toFixed(0)} mm above waterline!)` },
    ...(params.includeElectronicsBay
      ? [
          { qty: 1, item: `Henxlco AC 100–240V to DC 24V 10A 240W Switching Power Supply (Amazon B083QLZXPX, caliper-verified ${params.psuLength.toFixed(0)} × ${params.psuWidth.toFixed(0)} × ${params.psuHeight.toFixed(0)} mm, 4× M3 rear mount holes 85×126 mm, 41 mm AC-to-DC barrier — VERIFY 110V switch BEFORE sealing cover, switch stays inaccessible after assembly!)` },
          { qty: 1, item: `RioRand 7–70V 30A PWM DC Motor Speed Controller (Amazon B071NQ5G71, caliper-verified ${params.pwmLength.toFixed(0)} × ${params.pwmWidth.toFixed(0)} × ${params.pwmHeight.toFixed(0)} mm metal case + 5 mm PCB overhang, attached Ø23×15 mm speed knob, Brake/Stop/Run slide switch coupled to external yellow 23c lever & verified 38×13×26 mm inline 30A blade fuse holder!)` },
          ...(params.acEntryStyle === 'iec-c14-switched'
            ? [{ qty: 1, item: `Switched & Fused IEC320 C14 Panel-Mount AC Inlet (27.5 × 47.5 mm snap-in cutout, 10A rocker switch + 5×20 mm fuse) + Standard 3-Prong PC Power Cord + 16AWG Insulated Spade Terminals` }]
            : [{ qty: 1, item: `Grounded 3-Prong 16AWG/18AWG AC Power Cord (110V L/N/GND — retained by printed 22c_ac_cord_strain_clamp.stl; plug into a GFCI-protected outlet!)` }]),
          { qty: 1, item: `16AWG Silicone Stranded Hookup Wire (Red/Black, ~1.5 m — PSU +V/-V through lower isolated DC conduit & 38×13×26 mm 30A inline fuse to PWM P+/P-, and PWM M+/M- up rear corridor to 775 motor!)` }
        ]
      : [{ qty: 1, item: `12V–24V DC PWM Speed Controller & Power Supply (5A–10A)` }]),
    { qty: 1, item: `GT2 ${params.motorPulleyTeeth}T Metal Motor Pulley (Ø${params.motorShaftOD} mm bore, caliper-verified ${params.motorPulleyTotalWidth.toFixed(1)} mm total = ${params.motorPulleyHubWidth.toFixed(1)} mm Ø${(params.motorPulleyFlangeOD || 16).toFixed(0)} hub + ${(params.motorPulleyTotalWidth - params.motorPulleyHubWidth - (params.motorPulleyFlangeThick || 1.3)).toFixed(1)} mm teeth [${(params.motorPulleyGrooveWidth || 6.9).toFixed(1)} mm groove] + ${(params.motorPulleyFlangeThick || 1.3).toFixed(1)} mm outer flange — mounted ${kin.motorPulleyHubInboard ? 'HUB INBOARD' : 'TEETH NEAR MOTOR'}, dead-center on X=${kin.beltPlaneX.toFixed(1)} mm!)` },
    { qty: 1, item: `GT2-${kin.motorBeltLengthMm}mm Closed-Loop Secondary Timing Belt (NOMINAL / not yet caliper-measured — ${params.beltWidth} mm wide; fits ${Math.round(m.gt2BeltTotalMinMm)}–${Math.round(m.gt2BeltTotalMaxMm)} mm via 15 mm GT2 top knob + ±${kin.gt2Tensioner.motorSlotTravel} mm motor slots!)` },
    { qty: totalMainBearings, item: `${params.bearingName} Bearings (8 × 22 × 7 mm, verified Ø${(params.bearingInnerRaceOD || 11.75).toFixed(2)} mm inner-race land — all printed hubs/spacers capped <= Ø${(kin.mainBearingSafeLandR * 2).toFixed(2)} mm for zero seal drag! 2× right spine + 1× left bridge + ${totalMainBearings - 3}× smooth idlers${kin.useP9Crown ? ' including reused old-P6 bearing at P9!' : ''})` },
    { qty: total624Qty, item: `624ZZ Bearings (4 × 13 × 5 mm, verified Ø${(params.miniBearingInnerRaceOD || 6.10).toFixed(2)} mm inner-race land — all printed standoffs/sleeves capped <= Ø${(kin.miniBearingSafeLandR * 2).toFixed(2)} mm for zero shield rub! ${pinchQty}× front pinch${kin.p6Uses624ZZ ? ' + 1× compact P6 return idler' : ''} + 1× GT2 idler — 4× spares remaining from 10× stock!)` },
    { qty: 2, item: `M3 × 8 mm Socket Head Cap Screws (SHCS, on-hand) + 2× M3 Hex Nuts (Positive radial D-flat locks in twin 08c/08d locking collars indexing straight into molded dimples on printed 08e_main_drive_shaft.stl)` },
    {
      qty: totalIdlerQty,
      item: kin.useIdlerBushing
        ? `M${Math.round(idlerDia)} × ${idlerBoltLenMm} mm Hex Bolts (on-hand) + M${Math.round(idlerDia)} Nyloc Lock Nuts (All ${totalIdlerQty}× Double-Shear Smooth Belt Idlers P1–P${totalIdlerQty}${kin.p6Uses624ZZ ? ' — compact 624ZZ P6 uses twin M4 inner-race sleeves, others use stepped Ø8→M4 bushings' : ''})`
        : `M${Math.round(idlerDia)} × ${idlerBoltLenMm} mm Hex Bolts + Nyloc Lock Nuts (All ${totalIdlerQty}× Double-Shear Smooth Belt Idlers spanning right spine to left bridge!)`
    },
    { qty: kin.beltGuideRailBolts.length, item: `M4 × ${kin.beltGuideRails.m4Recess.spineBoltLen} mm Hex Bolts (on-hand) + ${kin.beltGuideRailBolts.length}× M4 Standard Hex Nuts (Stage 1 Main-to-Spine Arch Bolts L1–L3 & U1–U2: bolt 19a & 19c solidly onto 03 FIRST via upward Ø12 mm socket pockets!)` },
    { qty: kin.beltGuideRailCapBolts.length, item: `M4 × ${kin.beltGuideRails.m4Recess.capBoltLen} mm Hex Bolts (on-hand) + ${kin.beltGuideRailCapBolts.length}× M4 Standard Hex Nuts (Stage 2 Embedded Outward Cap Studs LC1–LC3 & UC1–UC2: pre-loaded in +X captive hex pockets behind 19a & 19c, trapped by 03, clamping 19b & 19d sub-flush BEFORE adding 03b!)` },
    { qty: 2, item: `M4 × ${pinchBoltLenMm} mm Hex Bolts (on-hand) + 2× M4 Nyloc Lock Nuts (Under-Table Pinch-Bearing Axles on 14_under_table_pinch_bridge.stl)` },
    ...(kin.hasUpperStabilizer ? [{ qty: 2, item: `M4 × ${upperPinchBoltLenMm} mm Hex Bolts (on-hand) + 2× M4 Nyloc Lock Nuts (One-Piece Rear-Reaching Upper Stabilizer Pinch Axles on 15_upper_stabilizer.stl — low-profile 3 mm hex head in front w/ printed 15f/15g Ø5.86 mm inner-race washers, captive Nyloc recessed behind yoke!)` }] : []),
    { qty: 1, item: `M4 × ${gt2TensAxleLenMm} mm ${gt2TensAxleIsShcs ? 'SHCS' : 'Hex Bolt'} (on-hand) + M4 Nyloc Lock Nut (Secondary GT2 Tensioner Idler 624ZZ Axle)` },
    { qty: 1, item: `M5 × ${primaryLeadBoltLenMm} mm Hex Bolt (on-hand) + M5 Flat Washer (9.8×5.3×1.0 mm) + M5 Hex Nut (Primary C-Belt ${kin.primaryTensioner.strokeMm.toFixed(0)} mm Pull Tensioner at P5 — metal-on-metal nut-on-washer inside bottom-pocket ABS 05_tensioner_knob!)` },
    { qty: 1, item: `M5 × ${gt2LeadBoltLenMm} mm Hex Bolt (on-hand) + M5 Hex Nut (Secondary GT2 Belt Push-Down Tensioner — bolt head in 12b_gt2_tensioner_knob, captive nut in rear spine top bridge)` },
    ...(kin.hasUpperStabilizer ? [{ qty: 1, item: `M4 × ${stabLockBoltLenMm} mm Socket Head Cap Screw (SHCS, on-hand) + M4 Flat Washer (8.8×4.5×0.8 mm) + M4 Hex Nut (One-Piece Upper Stabilizer Thumbscrew w/ flush yellow 15c grip on 03 +X face into captive nut inside 15_upper_stabilizer.stl!)` }] : []),
    { qty: 2, item: `M${params.motorMountBolt} × 12 mm Socket Head Cap Screws (SHCS, on-hand) + 2× Printed 11c_motor_mount_washer (${kin.motorMountSpacerT.toFixed(1)} mm ABS standoffs — yields exact ${(params.motorSafeThreadDepth || 6.0).toFixed(0)} mm safe thread engagement into 775 motor while clearing GT2 belt by +3.9 mm!)` },
    { qty: 3, item: `Base-Integrated Mortise Cross-Bolts (on-hand SHCS) + 3× M${params.boltSize} Hex Nuts: 1× M${params.boltSize}×${crossLeftLenMm} SHCS from LEFT flat wall locking Left Bridge tenon + 2× M${params.boltSize}×${crossRightLenMm} SHCS from RIGHT wall locking Spine tenon!` },
    { qty: 2, item: `M${params.boltSize} × ${cradleDeckLenMm} mm Hex Bolts (on-hand) + 2× M${params.boltSize} Hex Nuts (Slotted Motor Cradle Deck Anchors into support-free 48° vaulted underside anti-rotation nut bay)` },
    { qty: 2, item: `M${params.boltSize} × ${strapBoltLenMm} mm Hex Bolts (on-hand) + 2× M${params.boltSize} Hex Nuts (Motor Top Clamp Strap Bolts into centered side-load cradle nut pockets)` },
    ...(params.includeBeltCover ? [{ qty: 3, item: `M${params.boltSize} × ${beltCoverBoltLenMm} mm Socket Head Cap Screws (SHCS, on-hand) + 3× M${params.boltSize} Hex Nuts (3-Point Bolted Belt Safety Cover into spine captive-nut pockets @ w=${kin.wCoverNut.toFixed(1)} mm)` }] : []),
    ...(params.includeElectronicsBay
      ? [
          { qty: 4, item: `M3 × 12 mm Socket Head Cap Screws (SHCS, on-hand — mounts Henxlco PSU cleanly via its 4 real 85×126 mm rear M3 holes through 22a front firewall standoff bosses!)` },
          { qty: 2, item: `M3 × 8 mm Socket Head Cap Screws (SHCS, on-hand — secures RioRand 30A PWM firmly through 23a's 3.6 mm horizontal floor shelf @ 5 mm from back, 13 mm from right & 67 mm spacing!)` },
          ...(kin.rearAccessoryRail?.enabled
            ? [
                { qty: 4, item: `M4 × 12 mm Hex Bolts (on-hand) + 4× M4 Hex Nuts (4-Point Moment Lock for 22d_psu_dovetail_mount.stl onto 22a_psu_backpack_housing.stl front firewall)` },
                { qty: 2, item: `M4 × 12 mm Hex Bolts (on-hand) + 2× M4 Hex Nuts (23d_pwm_dovetail_mount.stl onto 23a_pwm_control_pod.stl inner wall for independent Station 2 slide-off)` },
                { qty: 2, item: `M4 × 12 mm Hex Bolts (on-hand) + 2× M4 Hex Nuts (Optional lower DC-conduit joiner bolts tying 23a & 22a)` }
              ]
            : [
                { qty: 2, item: `M4 × 20 mm Hex Bolts (on-hand) + 2× M4 Hex Nuts (22d_dock_base_tie_bracket.stl clamping onto 01_water_sump_base's 2 rear foot bores)` },
                { qty: 2, item: `M4 × 16 mm Hex Bolts (on-hand) + 2× M4 Hex Nuts (22d_dock_base_tie_bracket.stl floor lock inside 22a)` },
                { qty: 3, item: `M4 × 12 mm Hex Bolts (on-hand) + 3× M4 Hex Nuts (3-Point Interlock joining 23a onto 22a)` }
              ]),
          { qty: 6, item: `M4 × 12 mm Hex Bolts (on-hand) + 6× M4 Hex Nuts (22b_psu_rear_service_cover.stl drip-proof louvered rear cover into 22a captive nut bosses)` },
          ...(params.acEntryStyle === 'cord-clamp' ? [{ qty: 2, item: `M4 × 16 mm Hex Bolts (on-hand) + 2× M4 Hex Nuts (22c_ac_cord_strain_clamp.stl AC mains cord strain-relief saddle inside 22b)` }] : []),
          { qty: 4, item: `M4 × 12 mm Hex Bolts (on-hand) + 4× M4 Hex Nuts (23b_pwm_side_cover.stl drip-proof louvered side control cover into 23a)` }
        ]
      : []),
    { qty: 0, item: `Zero O-Ring Needed — Two-piece screw-together drain assembly: squat 13_sump_drain_plug.stl (TPU 95A HF, oversized dual Ø10.70 mm tight interference sealing ribs + blind M7.7×2.0 female thread) paired with rigid vertical 13b_sump_drain_handle.stl (PLA Tough+ Yellow, male M7.7×2.0 thread + 8-flute dry-hand pull cap rising +16 mm ABOVE the waterline, draining out the anti-wick front-left pour spout)! Plus ${kin.frontLegSupport?.enabled ? '6×' : '4×'} snap-in 20_anti_slip_foot.stl TPU feet${kin.frontLegSupport?.enabled ? ' and 2× slip-on 20c_leg_tpu_cap.stl vibration-damping leg caps' : ''} on the same TPU plate.` }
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

  return {
    hardwareBom, estFilamentGrams, filamentBreakdown, idlerDia, idlerBoltLenMm,
    gt2LeadBoltLenMm, primaryLeadBoltLenMm, pinchQty, crossLeftLenMm, crossRightLenMm, beltCoverBoltLenMm
  };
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
  const {
    hardwareBom, estFilamentGrams, filamentBreakdown, idlerDia, idlerBoltLenMm,
    gt2LeadBoltLenMm, primaryLeadBoltLenMm, pinchQty, crossLeftLenMm, crossRightLenMm, beltCoverBoltLenMm
  } = prebuiltBom || buildSawHardwareBom(params, kin, parts, validation);
  const m = kin.metrics;

  const lines = [
    '=========================================================================',
    '  3D-PRINTABLE BELT-DRIVEN STAINED GLASS RING SAW — BUILD GUIDE & BOM',
    '=========================================================================',
    '',
    'MACHINE SUMMARY:',
    `  Overall Envelope:         ${m.overallWidthMm.toFixed(0)} × ${m.overallDepthMm.toFixed(0)} × ${m.overallHeightMm.toFixed(0)} mm (W × D × H)`,
    `  Diamond Ring Blade:       Ø${params.bladeOD.toFixed(1)} × ${params.bladeThickness.toFixed(2)} mm (NOMINAL / unmeasured — 100% open interior!)`,
    `  Lateral Blade Centering:  Clean Open-View Retention — ${pinchQty}× radially aligned 624ZZ pinch bearings w/ thin TPU tires (rear-reaching upper stabilizer for zero front obstruction, ${m.unsupportedBladeSpanMm.toFixed(0)} mm free span) + grooved GT2 belt + deep flat-wall U-channel arches (19a–19d extending ${kin.railBladeCoverMm.toFixed(1)} mm past blade inner rim) + ${kin.beltPulleys.length}× one-piece smooth flanged C-belt idlers (compact double-chamfered 624ZZ P6 @ ${(kin.p6.theta * 180 / Math.PI).toFixed(0)}°)!`,
    `  Primary C-Drive Belt:     Flipped GT2-${kin.nominalPrimaryBeltMm}mm (NOMINAL / unmeasured, ${kin.primaryBeltPitch} mm pitch, blade slit on TOOTHED exterior!) — fits ${Math.round(m.primaryBeltMinMm)}–${Math.round(m.primaryBeltMaxMm)} mm (now ${Math.round(m.primaryBeltLengthMm)} mm via ${kin.primaryTensioner.strokeMm.toFixed(0)} mm M5×${primaryLeadBoltLenMm} stroke); ${m.primaryDriveWrapDeg.toFixed(0)}° CCW wrap (~${m.primaryDriveEngagedTeeth}/${m.primaryDriveTeeth}T engaged on exterior P_drive!)`,
    `  Secondary Motor GT2:      ${params.motorPulleyTeeth}T (15.8 mm verified metal pulley) -> ${params.drivenPulleyTeeth}T (${kin.gearRatio.toFixed(2)}:1, ${kin.secondaryBelt.beltAngleDeg.toFixed(1)}° lowered drive), GT2-${kin.motorBeltLengthMm}mm nominal — fits ${Math.round(m.gt2BeltTotalMinMm)}–${Math.round(m.gt2BeltTotalMaxMm)} mm (M5×${gt2LeadBoltLenMm} top knob + ±${kin.gt2Tensioner.motorSlotTravel} mm motor slots; ${m.gt2MotorWrapDeg.toFixed(0)}° pinion wrap)`,
    `  Motor Dry Elevation:      +${m.motorAboveWaterMm.toFixed(1)} mm motor-bottom ABOVE water level (recess Ø${(kin.motorRecessR * 2).toFixed(1)} mm clears Ø${(params.motorFluxRingOD || 44.5).toFixed(1)} mm flux ring!) + full 360° wet-zone splash containment`,
    `  Usable Cutting Throat:    ${m.usableThroatDepthMm.toFixed(0)} mm open ring depth × ${m.usableThroatHeightMm.toFixed(0)} mm vertical height above table`,
    `  Est. Blade Speed:         ~${Math.round(m.bladeRpm)} RPM (~${m.bladeSurfaceMps.toFixed(1)} m/s @ ${m.motorLoadRpm} RPM motor)`,
    `  Printer Build Volume:     ${params.bedWidth} × ${params.bedDepth} × ${params.bedHeight} mm (${packedPlates.plateCount} print plate${packedPlates.plateCount === 1 ? '' : 's'} — ${packedPlates.allFit ? 'ALL PLATES FIT BED' : 'CHECK OVERFLOW'})`,
    ...packedPlates.plates.map((pl, idx) =>
      `    - Plate ${idx + 1}/${packedPlates.plateCount} [${pl.plateLabel || 'Mixed'}]: ${pl.partCount} parts (${pl.bounds.sizeX.toFixed(0)} × ${pl.bounds.sizeY.toFixed(0)} × ${pl.bounds.sizeZ.toFixed(0)} mm) [${pl.fitsBed ? 'OK' : 'OVERFLOW'}]`
    ),
    `  Watertight Mesh Check:    ${validation.allWatertight ? 'ALL PARTS 100% WATERTIGHT MANIFOLD' : 'WARNING: CHECK MANIFOLD'} (${validation.totalTriangles.toLocaleString()} tris, ~${estFilamentGrams} g total across ${filamentBreakdown.length} Bambu spools)`,
    `  Bearing Land Protection:  608-2RS contact noses <= Ø${(kin.mainBearingSafeLandR * 2).toFixed(2)} mm (< 11.75 mm land) • 624ZZ contact noses <= Ø${(kin.miniBearingSafeLandR * 2).toFixed(2)} mm (< 6.10 mm land)`,
    `  Bearing Snap-Fit Profile: ${params.bearingSnapPreset} (Rigid Wheels: ${kin.mainBearingSnapLip.toFixed(2)} mm main / ${kin.miniBearingSnapLip.toFixed(2)} mm 624ZZ • TPU V-Tires: ${kin.vGuideSnapLip.toFixed(2)} mm)`,
    '',
    'ACTIVE BAMBU LAB FILAMENT SCHEDULE (MATERIAL-SEPARATED PLATES):',
    ...filamentBreakdown.map(f =>
      `  * ${f.spec.label.padEnd(32)} ~${String(f.grams).padStart(4)} g (${String(f.count).padStart(2)} parts) — ${f.spec.printTip}`
    ),
    '  * Layer Height:           0.20 mm structural / 0.16 mm for ABS gears, idlers, TPU V-tires & Board 9 Snap-Fit Gauge',
    '  * Supports:               ZERO SUPPORTS ON ANY PART IN THE ENTIRE RING SAW (100% support-free, including drip-proof 45° rain-shedding louvers on 22b & 23b and the external 23c PWM switch slider!).',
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
    'OFF-THE-SHELF HARDWARE BOM (100% ON-HAND VERIFIED FASTENER LENGTHS):',
    ...hardwareBom.map(h => `  - [${h.qty}x] ${h.item}`),
    '',
    'ASSEMBLY SEQUENCE:',
    '  0. BOND TWO-PIECE ANTI-TIP BASE: Dry-fit 01b_rear_chassis_base.stl straight DOWN (-Z) onto the twin 45° vertical dovetail glue tenons on the rear of monolithic waterproof 01_water_sump_base.stl until both halves sit dead-flush on Z=0. Apply PETG-safe 2-part epoxy, SCIGRIP 16, or medium CA glue across the twin dovetail cheeks and flat bulkhead seam, slide 01b straight down, and let cure (water bath stays 100% seamless & unbroken with ZERO glue touching water!).',
    `  1. Press 2× 608-2RS into 03_cframe_drive_spine.stl and 1× outboard 608-2RS into 03b_cframe_left_bridge.stl (P_drive), 1× 608-2RS into each one-piece smooth idler (P1–P5, P7–P8${kin.useP9Crown ? ' + P9' : ''}), 1× 624ZZ into one-piece double-chamfered compact 09f_belt_idler_p6.stl, and 1× 624ZZ into 12c_gt2_tensioner_idler.stl.`,
    '  2. Assemble BOTH M5×30 adjustable tensioners into 03_cframe_drive_spine.stl:',
    `       a) Primary C-Belt Tensioner (P5, ${kin.primaryTensioner.strokeMm.toFixed(0)} mm stroke): Drop an M5×${primaryLeadBoltLenMm} hex bolt head into the side T-pocket of 04_upper_tensioner_block.stl (stud UP), slide the block into the upper arch slot from +X, place an M5 flat washer (9.8×5.3×1.0 mm) flat on the spine top, press an M5 hex nut into the bottom hex pocket of ABS 05_tensioner_knob.stl, and spin CW directly steel-on-steel onto the washer!`,
    `       b) Secondary GT2 Belt Tensioner: Drop an M5 hex nut into the open nut pocket above the rear GT2 slot from -X, press an M5×${gt2LeadBoltLenMm} hex bolt head into yellow 12b_gt2_tensioner_knob.stl and thread it down from the top, slide 12a_gt2_tensioner_block.stl flush into the spine's 2.3 mm -X recessed pocket, and mount 12d_gt2_idler_spacer.stl + 12c_gt2_tensioner_idler.stl (624ZZ) on +X with an M4 hex bolt + Nyloc nut.`,
    `  3. Mount the 775 DC motor (with Ø${(params.motorFluxRingOD || 44.5).toFixed(1)} mm flux ring seated inside the Ø${(kin.motorRecessR * 2).toFixed(1)} mm spine recess!) + verified 15.8 mm 20T metal GT2 pulley onto 03_cframe_drive_spine.stl using 2× M4×12 SHCS through 2× printed ${kin.motorMountSpacerT.toFixed(1)} mm ABS standoff washers (11c_motor_mount_washer_top/bot.stl) for exact ${(params.motorSafeThreadDepth || 6.0).toFixed(0)} mm safe thread engagement! (Wire DC polarity so the front diamond blade cuts DOWNWARD into the worktable!)`,
    '  4. Slide horizontally-printed ABS-GF 08e_main_drive_shaft.stl through all 3 bearings, stacking 07_primary_belt_drive_pulley.stl + 07b_drive_pulley_left_spacer.stl on the blade side and 08b_driven_pulley_spacer.stl + 08_driven_gt2_pulley.stl on the dry right side. Lock BOTH ends with twin 08c/08d locking collars (M3 hex nut + M3×8 SHCS indexing directly into the molded D-flat lock dimples!). Slip the GT2 secondary belt over 20T -> 60T -> under 12c idler and tension with 12b.',
    `  5. Insert ${kin.beltPulleys.length}× M${Math.round(idlerDia)}×${idlerBoltLenMm} hex bolts from the +X captive hex pockets of 03_cframe_drive_spine.stl and stack all ${kin.beltPulleys.length} one-piece smooth idlers (P1–P${kin.beltPulleys.length}) with their bushings/spacers (10a/10b). Pre-load ${kin.beltGuideRailCapBolts.length}× M4×${kin.beltGuideRails.m4Recess.capBoltLen} Hex cap studs (LC1–LC3, UC1–UC2) into the +X back captive hex pockets of 19a & 19c facing outward (-X), press 19a & 19c onto 03's curved arc keys over ${kin.beltGuideRailBolts.length}× M4×${kin.beltGuideRails.m4Recess.spineBoltLen} Hex spine bolts (L1–L3, U1–U2), and zip ${kin.beltGuideRailBolts.length}× M4 hex nuts snug inside 19a/19c's Ø12 mm pockets — both main U-channel rails are now bolted rock-solid to 03 with 5 embedded outward cap studs trapped flush against 03!`,
    `  6. Back off 05_tensioner_knob.stl so P5 drops down, slip the FLIPPED GT2-${kin.nominalPrimaryBeltMm}mm primary belt (toothed+slitted face OUTWARD; smooth back INWARD on all ${kin.beltPulleys.length} one-piece idlers!) effortlessly into the bolted-down 19a & 19c channels, nest the diamond ring blade into the center slit, drop left caps 19b & 19d over the 5 protruding embedded cap studs (LC1–LC3, UC1–UC2), and tighten ${kin.beltGuideRailCapBolts.length}× M4 standard hex nuts sub-flush inside their Ø12.0 mm socket pockets BEFORE adding 03b!`,
    `  7. Slide 03b_cframe_left_bridge.stl onto the ${kin.beltPulleys.length} protruding M4×${idlerBoltLenMm} idler bolts and drive shaft from -X, zip those ${kin.beltPulleys.length}× M4 Nyloc nuts tight using your Ø11 mm 7 mm socket inside the Ø14 mm pockets, and tension the C-belt via 05_tensioner_knob.stl. Drop 3× M4 hex nuts into the top-drop nut slots in 01b_rear_chassis_base.stl, drop the C-frame straight DOWN into the 34 mm mortise slots, and lock with 1× M4×${crossLeftLenMm} SHCS from the LEFT flat wall (Left Bridge tenon) + 2× M4×${crossRightLenMm} SHCS from the RIGHT wall (Spine tenon)! Drop 11_motor_rear_cradle.stl onto the raised 45° V-rail, bolt with 2× M4×20 Hex + underside captive nuts, and clamp 11b_motor_clamp_strap.stl with 2× M4×20 Hex + side-load nuts.`,
    kin.pinchTire?.enabled
      ? `  8. Snap 2× thin TPU 95A pinch tire cases (14b/14c, Ø${kin.pinchTire.od.toFixed(1)} mm) onto 2× 624ZZ bearings, mount them onto 14_under_table_pinch_bridge.stl (snap-lip mouth toward 14's Ø5.86 mm bosses, closed 0.48 mm TPU shield toward rear M4 Nyloc nuts!), drop into the sump saddle notches, and adjust both slotted rollers to ~0.1 mm from the blade faces (zero metal-on-diamond contact!).`
      : '  8. Mount 2× 624ZZ pinch bearings onto 14_under_table_pinch_bridge.stl (Ø5.86 mm raised bosses clear 624ZZ shields!), drop into the sump saddle notches, and adjust the right slotted bearing to ~0.1 mm from the blade face.',
    `  9. Click 06_full_splash_shroud.stl straight RIGHT (+X) onto 03's ${kin.splashGuardBolts.length} identical rigid 45° snap-latch pins until all ${kin.splashGuardBolts.length} twin-jaw ABS clips audibly SNAP flush (ZERO downward slotting — skin-tight front visor & inner liner hug the blade within 1.15 mm!). Snap tapered 12_upper_belt_cover.stl onto the spine's 3 conical locating sockets and secure with 3× M4×${beltCoverBoltLenMm} SHCS into spine captive nuts at w=${kin.wCoverNut.toFixed(1)} mm; plug the swappable fixed-height one-piece upper stabilizer (15_upper_stabilizer_${Math.round(kin.pinchHigh.wheelGapMm)}mm.stl w/ ${kin.pinchTire?.enabled ? '2× TPU-cased 624ZZ pinch rollers 15d/15e' : '2× 624ZZ pinch bearings'} + 15f/15g front inner-race washers + captive M4 hex nut) into 03's compact fixed -X anti-rotation socket and lock flush from +X with press-on yellow 15c knob (M4×${Math.round(kin.stabLockBoltLen || 30)} SHCS + M4 flat washer).`,
    ` 10. Push ${kin.frontLegSupport?.enabled ? '6×' : '4×'} snap-in TPU 20_anti_slip_foot.stl feet into the base underside sockets${kin.frontLegSupport?.enabled ? ' (2× sump, 2× rear chassis, 2× under 02b_worktable_front_legs.stl)' : ''}. Screw rigid yellow 13b_sump_drain_handle.stl clockwise into squat oversized TPU 13_sump_drain_plug.stl until the Ø12.0 mm shoulder seats flush against the TPU collar, then push firmly into the front-left Ø10 mm drain port (dual Ø10.70 mm ribs lock tight!).${kin.frontLegSupport?.enabled ? ' Press 2× TPU 20c_leg_tpu_cap.stl vibration-damping caps onto the tops of 02b_worktable_front_legs.stl and slide 02b straight DOWN (-Z) onto the front 45° dovetail of 01_water_sump_base.stl until dead-flush on the bench (universal flat-resting leg tops — swap worktable sizes anytime!).' : ''} Install 02_removable_worktable.stl (rear 45° tongues first, then lower the front straight down flat onto the sump rim${kin.frontLegSupport?.enabled ? ' & TPU leg cushion caps' : ''}), drop 16_worktable_throat_insert.stl into the 45° seat, fill to the interior fill ledge, spin by hand, and test at low RPM!`,
    ...(params.includeElectronicsBay
      ? [
          ' 11. DRIP-PROOF OPEN-AIRFLOW POWER SUPPLY & SIDE-FACING PWM CONTROL BAY:',
          '       a) Slide 4× TPU 20b_dock_tpu_foot_*.stl pads into the underside tracks of 22a and 23a (coplanar at Z=-3.0 mm with sump feet).',
          '       b) Bolt 22d_psu_dovetail_mount.stl onto 22a\'s front wall (4× M4×12 Hex) and slide 22a straight DOWN onto Station 3 (rear dovetail rail on 01b). Bolt 23d_pwm_dovetail_mount.stl onto 23a\'s inner wall (2× M4×12 Hex) and slide 23a straight DOWN onto Station 2 (rear-right dovetail rail on 01)!',
          '       c) CRITICAL — BEFORE SEALING 22b: Verify the Henxlco 24V 10A PSU\'s recessed side voltage switch is set to 110V (the enclosure walls are 100% solid & drip-proof with NO external 110V/220V cutout!). Seat the PSU vertically in 22a (solid backplate forward against the 4× standoff bosses, perforated mesh facing rear 45° rain-shedding louvers, terminals DOWN) and fasten from the front through 22a\'s firewall using 4× M3×12 SHCS into the PSU\'s 4 real 85×126 mm rear M3 holes!',
          params.acEntryStyle === 'iec-c14-switched'
            ? '       d) Snap the switched & fused IEC C14 inlet into 22b\'s right-hand (+X) isolated AC bay cutout, crimp 16AWG spade leads, and wire L/N/GND inside the 41 mm wide AC chamber ABOVE the solid horizontal AC floor shelf (100% sealed from the lower 24V DC conduit!).'
            : '       d) Feed a grounded 3-prong 16AWG/18AWG AC power cord through 22b\'s isolated +X AC cord port, clamp tightly under 22c_ac_cord_strain_clamp.stl (2× M4×16 Hex), and land L (Black), N (White), GND (Green) inside the 41 mm AC bay ABOVE the horizontal AC floor shelf.',
          '       e) Route 16AWG Red (+24V) & Black (-24V) from the -X DC terminals (-V/+V) underneath the solid horizontal AC floor shelf through the enclosed 12 mm lower DC conduit directly into 23a_pwm_control_pod.stl. Place the verified 38×13×26 mm inline 30A blade fuse holder flat in 23a\'s lower dry bay on the +24V wire.',
          '       f) Pull the removable Ø23 mm black knob off the RioRand 30A PWM shaft, wire P+/P-/M+/M- straight out the front (-Y) terminal bay (routing M+/M- up the rear corridor to the 775 motor), and slide the RioRand PCB flat horizontal bottom-down onto 23a\'s printed zero-nut alignment pegs! Slide the yellow dual-rail linear carriage (23c_pwm_switch_slider.stl) straight onto 23a\'s integral left 45° V-rail so its 4-sided capture box drops cleanly around the upward Brake/Stop/Run switch tab, bolt drip-proof louvered 23b_pwm_side_cover.stl on (4× M4×12 Hex — 23b\'s integral right 45° V-rail engages 23c\'s right V-groove while the pot shaft pokes through the Ø12 mm bore and 23c\'s 10×6.4 mm drive post protrudes through the guided slot!), press the chunky 20×11 mm yellow 23e_pwm_switch_knob.stl thumb slider onto 23c\'s post, push the Ø23 mm speed knob back onto the potentiometer shaft, and close louvered 22b_psu_rear_service_cover.stl (6× M4×12 Hex). ALWAYS plug into a GFCI outlet and slide the yellow switch to STOP when not cutting!'
        ]
      : []),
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
    ...buildElectronicsBay(params, kin),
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
      count: 19,
      hasTests: true,
      summary: '11 standalone tolerance boards (incl. Snap-Fit, Bayonet & Drain Seal) + 8 structural test kits'
    },
    get gauge() { return getGauge(); },
    get packedPlates() { return getPackedPlates(); },
    get packedBed() { return getPackedPlates().plates[0] || null; },
    get readmeText() { return getReadmeText(); },
    createWaterOverlay: () => createWaterOverlay(kin)
  };
}
