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
import { validateParams } from './params.js';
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

  // Belt-efficient C-Frame Throat & Tucked-Drive Geometry (3 selectable throat/belt profiles!):
  //   - 'low-stabilized' (DEFAULT, 1220 mm GT2): Drops P6 to 152° (~24 mm throat, -54% opening!) while preserving
  //       15b upper 624ZZ stabilizer clearance up to 7.7 mm glass, and tucks P_drive 22 mm forward for ~226° (~31T!) wrap!
  //   - 'ultra-closed' (1220 mm GT2): Drops P6 all the way to 158° (~15.8 mm throat, -70% opening!) right above 4–7 mm glass
  //       (no upper stabilizer needed), tucking P_drive forward for ~218° (~30T!) wrap!
  //   - 'tall-1140' (Legacy 1140 mm GT2): Classic 128° P6 (~52.6 mm tall throat for thick fused glass & 1140 mm belts).
  const isLegacy1140 = p.throatPreset === 'tall-1140';
  const isUltraClosed = p.throatPreset === 'ultra-closed';
  const thetaP5 = ((isLegacy1140 ? 74 : (isUltraClosed ? 88 : 84)) * Math.PI) / 180;
  const thetaP6 = ((isLegacy1140 ? 128 : (isUltraClosed ? 158 : 152)) * Math.PI) / 180;

  // Pre-compute curved belt guide rail outer radius so tucked P_drive scales cleanly across ALL blade sizes!
  const railBeltGap = 0.30; // Low-friction radial clearance to smooth fiberglass belt back
  const railSideGap = 0.30; // Per-side lateral clearance to primary C-belt cheeks
  const railSlotHalfX = primaryBeltW * 0.5 + railSideGap; // ±3.30 mm (6.60 mm seamless channel)
  const railSeatR = rBeltIn + railBeltGap;                // Inner radial backing surface
  const railBackT = 2.6;                                  // Rigid smooth curved backing wall (clears P2/P3/P5Min by >= 1.6 mm!)
  const railOuterR = railSeatR + railBackT;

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
  const p5Base = makePulleyStation('belt_idler_p5', 'Upper Tensioner Smooth Idler (P5)', thetaP5, rOrbitReturn, idlerBeltPulleyR, idlerBeltPitchR, idlerBeltFlangeR, 'tensioner');
  const p6 = makePulleyStation('belt_idler_p6', 'Splash-Guard Return Smooth Idler (P6)', thetaP6, rOrbitIdler, idlerBeltPulleyR, idlerBeltPitchR, idlerBeltFlangeR, 'idler');

  // High-and-Dry Rear EXTERIOR Toothed Main Drive Gear (P_drive, CCW wrap) framed by
  // Twin Smooth Interior Omega-Wrap Idlers (P7 upper-rear, P8 lower-rear)!
  // On low-throat 1220 mm presets, tucking P_drive forward onto the 43° upper-rear shoulder right outside railOuterR:
  //   1. Pulls P_drive ~22 mm forward & P7/P8 ~16.5 mm tighter (more compact C-frame & shorter motor overhang!)
  //   2. INCREASES toothed P_drive engagement from ~198° (~28T) -> ~218–226° (~30–31T!)
  //   3. Centers a standard 1220 mm GT2 belt dead-center inside P5's 36 mm tensioner stroke!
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
    pDriveTheta = ((isUltraClosed ? 42.0 : 43.0) * Math.PI) / 180;
    const rDrivePad = isUltraClosed ? 3.5 : 5.5;
    const rDriveTucked = Math.max(railOuterR + driveBeltFlangeR + rDrivePad, rOrbitBacker + (isUltraClosed ? 10.2 : 12.2));
    pDriveY = Math.cos(pDriveTheta) * rDriveTucked;
    pDriveZ = bladeCenterZ + Math.sin(pDriveTheta) * rDriveTucked;
    p7Ang = ((isUltraClosed ? 36.0 : 32.0) * Math.PI) / 180;
    p8Ang = ((isUltraClosed ? -36.0 : -26.0) * Math.PI) / 180;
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

  // 4a. Fastener & bearing fit radii (needed upfront for both tensioner carriages!)
  const bearingPocketR = p.bearingOD * 0.5 + p.bearingFitClearance;
  const driveShaftUndersize = -p.shaftPinOffset;
  const printedDriveShaftR = Math.max(1.2, p.bearingID * 0.5 + p.shaftPinOffset); // Calibrated via Board 4 pins (+0.01 mm radial = +0.02 mm Ø press-fit -> Ø8.02 mm for 608-2RS!)
  const shaftClearanceR = Math.max(p.bearingID * 0.5, printedDriveShaftR) + p.boltClearance;
  const shaftSnugR = Math.max(p.bearingID * 0.5 + p.bearingFitClearance * 0.85, printedDriveShaftR + 0.12); // Preserves verified +0.12 mm radial (+0.24 mm Ø) snug D-bore gear/pulley/collar/spacer fit over the larger press-fit shaft!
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
  // Real-world 6-point metric socket clearance diameters (+2.0-3.0 mm over typical 1/4"-drive socket ODs)
  // so every Nyloc nut recessed on 03b_cframe_left_bridge.stl accepts a standard socket wrench cleanly!
  const socketDiaMap = { 3: 11.5, 4: 14.0, 5: 15.0, 6: 17.0, 7: 18.5, 8: 21.0 };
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

  // 4a-ii. Primary C-Belt Long-Travel Pull-Type Leadscrew Tensioner (at P5)
  //        Moves P5 vertically UPWARD from minimum (0 mm) to +36 mm outward using a captive M5×65
  //        hex-head stud inside the sliding block + top knurled M5 nut-knob (1140 mm GT2 belt sits dead-center!).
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

  const beltPulleys = [p1, p2, p3, p4, p5, p6, p7, p8];
  const makeOuterSeq = (p5St) => [p6, p5St, p7, pDrive, p8, p3, p2, p1];
  const primaryBelt = solvePrimaryCBeltLoop(makeOuterSeq(p5), p1, p6, bladeCenterZ, rpBlade, beltOffSmooth, beltOffToothRoot, primaryBeltToothDepth, primaryBeltPitch);
  const primaryBeltMin = solvePrimaryCBeltLoop(makeOuterSeq(p5Min), p1, p6, bladeCenterZ, rpBlade, beltOffSmooth, beltOffToothRoot, primaryBeltToothDepth, primaryBeltPitch);
  const primaryBeltMax = solvePrimaryCBeltLoop(makeOuterSeq(p5Max), p1, p6, bladeCenterZ, rpBlade, beltOffSmooth, beltOffToothRoot, primaryBeltToothDepth, primaryBeltPitch);
  const primaryDriveEngagedTeeth = Math.round((primaryBelt.driveWrapDeg / 360) * driveBeltTeeth);
  const stdPrimaryBelts = [900, 960, 1000, 1040, 1060, 1100, 1120, 1140, 1160, 1180, 1200, 1220, 1250, 1260, 1300, 1360, 1400, 1500];
  const preferredPrimaryBelt = isLegacy1140 ? 1140 : 1220;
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

  // 4b. Four Inner-Rim Support-Free Plastic V-Groove Blade Guard Rollers over standard 624ZZ (4x13x5 mm)!
  //     Because the continuous curved U-channel belt guide rails now contain the primary C-belt cheeks
  //     across the entire C-arc, these inner TPU 95A rollers stay compact, smooth, and 100% support-free!
  const vGuideBearingOD = 13.0; // Standard 624ZZ (4 x 13 x 5 mm) from builder's bearing kit!
  const vGuideBearingID = 4.0;
  const vGuideBearingW = 5.0;
  const vGuideBearingPocketR = vGuideBearingOD * 0.5 + p.bearingFitClearance;
  const vGuideBore = vGuideBearingID;
  const vGuideRootR = vGuideBearingOD * 0.5 + 2.0; // 8.5 mm (solid 1.9 mm TPU shell wall over 624ZZ!)
  const vGuideRadialGap = p.vGuideRadialGap;       // 0.35 mm default guard-rail standoff from bladeInnerR
  const vGuideRimOverlap = Math.min(1.15, Math.max(0.55, bladeRadialHeight - beltGrooveLipDepth - 0.25));
  const vGuideGrooveDepth = vGuideRadialGap + vGuideRimOverlap;
  const vGuideOutR = vGuideRootR + vGuideGrooveDepth; // ~9.68 mm inner blade-groove rim (strictly clears belt & guide rails!)
  const vGuideContactR = vGuideRootR + vGuideRadialGap; // Distance from roller center to bladeInnerR
  const vOrbitR = bladeInnerR - vGuideContactR;
  const vGuideOD = vGuideOutR * 2;
  const vGuideSnapMetrics = computeSnapLipMetrics(
    vGuideSnapLip,
    vGuideBearingPocketR,
    vGuideOutR - 0.45,
    1.45,
    4.1
  );
  const vGuideBearingRightOffset = vGuideSnapMetrics.active ? vGuideSnapMetrics.totalH : 0.1;
  // Center the 624ZZ bearing EXACTLY on X = 0.00 mm (zero eccentric load!) so all 8 V-guide spacers are 100% identical & interchangeable!
  const vGuideWidth = Math.max(
    7.8,
    bladeThickness + 4.4,
    Number((vGuideBearingW + 2 * vGuideBearingRightOffset).toFixed(2))
  );
  const vGuidePocketDepth = Math.min(
    vGuideWidth - 1.35,
    vGuideBearingW + (vGuideSnapMetrics.active ? (0.15 + vGuideSnapMetrics.totalH) : 0.25)
  );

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

  // Position G1 (-134°) and G4 (-46°) safely +7.7 mm ABOVE the static waterline so all 4 metal-shielded 624ZZ
  // bearings stay out of standing glass slurry while cleanly clearing P1 & P3 flanges!
  const g1 = makeVGuideStation('vguide_g1', 'Lower-Front Sump V-Guide Roller (G1, 624ZZ)', -134);
  const g2 = makeVGuideStation('vguide_g2', 'Upper-Rear Arch V-Guide Roller (G2, 624ZZ)', 54);
  const g3 = makeVGuideStation('vguide_g3', 'Upper-Front Arch V-Guide Roller (G3, 624ZZ)', 106);
  const g4 = makeVGuideStation('vguide_g4', 'Lower-Rear Sump V-Guide Roller (G4, 624ZZ)', -46);
  const vGuideStations = [g1, g2, g3, g4];

  // 4b-ii. Continuous Low-Friction Curved U-Channel Belt Guide Rails (Lower Sump P1->P4 & Upper Arch P4->P6)!
  //        2-piece support-free ABS Black sandwich (Seamless L-Channel + Left Cheek Cap) clamped on M4×30
  //        double-shear bolts between Right Spine and Left Bridge. Boxes the primary C-belt cheeks in continuously
  //        along ~215–245 deg of the blade arc with ~0.30 mm low-friction running clearance (zero blade-grit contact!).
  const railInnerR = Math.min(
    bladeR - 0.15,
    Math.max(bladeR - primaryBeltToothDepth * 0.70, bladeInnerR + vGuideRimOverlap + 0.55)
  );
  const railBoltR = railOuterR + 4.3; // M4 double-shear mounting lug center radius (strictly clear of outer belt & idlers!)
  const railLugOuterR = 4.5;          // 2.3 mm radial wall around M4 bolt bore in rail lugs

  // Parametric angular end clearance past P1, P4, and P6 flanges (+2.5 mm margin)
  const pulleyClearHalfAng = (st) => Math.asin(Math.min(0.85, (st.rFlange + 2.5) / Math.max(10, st.rOrbit)));
  const lowerRailStart = p1.theta + pulleyClearHalfAng(p1);
  const lowerRailEnd = p4.theta - pulleyClearHalfAng(p4);
  const upperRailStart = p4.theta + pulleyClearHalfAng(p4);
  const upperRailEnd = p6.theta - pulleyClearHalfAng(p6);

  const makeRailBolt = (id, name, deg) => {
    const theta = (deg * Math.PI) / 180;
    return {
      id,
      name,
      theta,
      r: railBoltR,
      y: Math.cos(theta) * railBoltR,
      z: bladeCenterZ + Math.sin(theta) * railBoltR
    };
  };

  // Place lower & upper rail bolts safely inside rail span, strictly clear of G1–G4, P3/P4/P5/P6, AND tucked P_drive bearing collar!
  const l1Deg = Math.max((lowerRailStart * 180) / Math.PI + 6.0, -122);
  const l2Deg = -74;
  const l3Deg = Math.min((lowerRailEnd * 180) / Math.PI - 6.0, -20);
  const upperRailStartDeg = (upperRailStart * 180) / Math.PI;
  const upperRailEndDeg = (upperRailEnd * 180) / Math.PI;
  const u1Deg = isLegacy1140
    ? Math.max(upperRailStartDeg + 8.0, 36)
    : Math.max(upperRailStartDeg + 7.5, Math.min(29.0, upperRailStartDeg + 9.0));
  const u2Deg = isLegacy1140
    ? Math.min(upperRailEndDeg - 8.0, 92)
    : Math.min(upperRailEndDeg - 8.5, 124);

  // Periodic radial slurry-escape flush windows in the submerged lower backing wall (strictly clear of bolt lugs & spine keys!)
  const lowerFlushWindows = [
    { a0: (-108 * Math.PI) / 180, a1: (-99 * Math.PI) / 180 },
    { a0: (-90 * Math.PI) / 180,  a1: (-82 * Math.PI) / 180 },
    { a0: (-56 * Math.PI) / 180,  a1: (-46 * Math.PI) / 180 }
  ].filter(w => w.a0 > lowerRailStart + 0.08 && w.a1 < lowerRailEnd - 0.08);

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
    lower: {
      id: 'lower',
      label: 'Lower Sump',
      aStart: lowerRailStart,
      aEnd: lowerRailEnd,
      spanDeg: ((lowerRailEnd - lowerRailStart) * 180) / Math.PI,
      flushWindows: lowerFlushWindows,
      bolts: [
        makeRailBolt('rail_bolt_l1', 'Lower Rail Front Bolt (L1)', l1Deg),
        makeRailBolt('rail_bolt_l2', 'Lower Rail Bottom Bolt (L2)', l2Deg),
        makeRailBolt('rail_bolt_l3', 'Lower Rail Rear Bolt (L3)', l3Deg)
      ]
    },
    upper: {
      id: 'upper',
      label: 'Upper Arch',
      aStart: upperRailStart,
      aEnd: upperRailEnd,
      spanDeg: ((upperRailEnd - upperRailStart) * 180) / Math.PI,
      flushWindows: [],
      bolts: [
        makeRailBolt('rail_bolt_u1', 'Upper Rail Rear Bolt (U1)', u1Deg),
        makeRailBolt('rail_bolt_u2', 'Upper Rail Front Bolt (U2)', u2Deg)
      ]
    }
  };
  const beltGuideRailBolts = [...beltGuideRails.lower.bolts, ...beltGuideRails.upper.bolts];

  // 4c. Height-Adjustable Upper Blade Stabilizer Foot (2x 624ZZ pinch bearings right above glass,
  //     radially aligned to the ring center & sliding along the blade tangent so bearings roll
  //     pure-tangent with zero scrubbing friction AND track the blade curve across the full stroke!)
  //     On low-throat 152° preset, leaves crisp +1.7 mm clearance below 06_full_splash_shroud skirt while clearing 7.7+ mm glass!
  const p6BottomClearZ = p6.z - p6.rFlange - Math.max(primaryBeltT, 2.0) - 1.7;
  const stabMinZ = tableTopZ + 8.0;
  const stabMaxRawZ = p6BottomClearZ - 7.3; // 7.3 mm = upper stabilizer fork top half-height (clears 6.5 mm 624ZZ bearing!)
  const hasUpperStabilizer = Boolean(p.includeUpperStabilizer) && !isUltraClosed && (stabMaxRawZ >= tableTopZ + 12.5);
  const stabMaxZ = Math.max(stabMinZ + 2.0, Math.min(tableTopZ + 32.0, stabMaxRawZ));
  // Center tangent alignment at exact stroke midpoint so max radial drift stays near zero across full stroke!
  const stabNomZ = Math.min(stabMaxZ, 0.5 * (stabMinZ + stabMaxZ));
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
  // Dedicated outer drive-bearing seat depth so compact 4–5 mm bearings (623ZZ/624ZZ/685ZZ) never sit in an oversized 7.3–8.0 mm pocket!
  const wDriveOuterPocket = Math.max(wCore1, Math.min(zFlangeStart - 0.35, spineThick - bPocketD));
  const leadCenterW = 0.5 * (wCore0 + wCore1);
  const leadCenterX = spineInnerX + leadCenterW;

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

  // 6. Secondary Dry GT2 Timing Belt Drive + Dedicated Push-Down Backside Idler Tensioner (P_gt2)
  const beltPitch = 2.0;
  const motorPulleyPitchR = (p.motorPulleyTeeth * beltPitch) / (Math.PI * 2);
  const motorPulleyFlangeR = motorPulleyPitchR + 2.0;
  const drivenPulleyPitchR = (p.drivenPulleyTeeth * beltPitch) / (Math.PI * 2);
  const drivenPulleyFlangeR = drivenPulleyPitchR - 0.254 + 2.2;
  const gearRatio = p.drivenPulleyTeeth / p.motorPulleyTeeth;

  // Exact metal GT2 motor pulley geometry (e.g. 16.0 mm total width = 7.5 mm mounting hub + 8.5 mm toothed section!)
  // Supports BOTH orientations cleanly by auto-aligning beltPlaneX, 60T driven pulley, spacers, shaft & belt cover:
  //   - 'teeth-near': Toothed section inboard toward motor, 7.5 mm hub outboard (compact belt plane, lowest bearing load!)
  //   - 'teeth-far' : 7.5 mm hub inboard toward motor, toothed section outboard (deep root shaft grip, zero chamfer risk!)
  const drivenFlangeBot = 1.6;
  const drivenBeltSlotW = p.beltWidth + 1.0;
  const drivenTopBevel = 2.2;
  const drivenTopRim = 0.6;
  const drivenPulleyBodyW = drivenFlangeBot + drivenBeltSlotW + drivenTopBevel + drivenTopRim;
  const drivenBeltCenterZ = drivenFlangeBot + drivenBeltSlotW * 0.5;
  const drivenPulleyHubH = 2.6;
  const driveShaftCollarW = 7.0; // Positive M3 set-screw D-bore axial locking collar (zero CA glue!)

  const motorBossEndX = motorMountFaceX + p.motorBossLength;
  const motorShaftEndX = motorBossEndX + p.motorShaftLength;
  const motorPulleyHubW = p.motorPulleyHubWidth;
  const motorPulleyToothedW = Math.max(p.beltWidth + 1.2, p.motorPulleyTotalWidth - motorPulleyHubW);
  const motorPulleyFlangeT = Number(Math.max(0.8, Math.min(1.4, (motorPulleyToothedW - (p.beltWidth + 0.5)) * 0.5)).toFixed(2));
  const motorPulleyBeltSlotW = Number((motorPulleyToothedW - 2 * motorPulleyFlangeT).toFixed(2));
  const motorPulleyBeltCenterLocal = Number((motorPulleyFlangeT + motorPulleyBeltSlotW * 0.5).toFixed(3));
  const motorPulleyHubInboard = p.motorPulleyOrientation === 'teeth-far';
  const minBeltPlaneForDriven = spineOuterX + drivenBeltCenterZ + 1.80; // Guarantees >= 1.9 mm 08b spacer & >= 1.1 mm 12d flange!
  const beltPlaneX = Number((motorPulleyHubInboard
    ? Math.max(minBeltPlaneForDriven, motorBossEndX + 0.75 + motorPulleyHubW + motorPulleyBeltCenterLocal)
    : Math.max(minBeltPlaneForDriven, motorBossEndX + 0.75 + motorPulleyBeltCenterLocal)
  ).toFixed(2));
  const motorPulleyMinX = motorPulleyHubInboard
    ? (beltPlaneX - (motorPulleyToothedW - motorPulleyBeltCenterLocal) - motorPulleyHubW)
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
    beltPlaneX + (drivenPulleyBodyW - drivenBeltCenterZ) + drivenPulleyHubH + 0.05 + driveShaftCollarW + 4.8,
    motorPulleyMaxX + 4.8
  ); // Clears driven 60T pulley + M3 locking collar AND metal motor pulley hub by >= 1.6 mm inside 3.2 mm cover wall!
  const shaftFlatDepth = Math.min(1.0, Math.max(0.55, p.bearingID * 0.11)); // Positive D-flat torque lock on drive shaft & both pulleys!

  // Dedicated GT2 Backside Idler Tensioner (uses 1× on-hand 624ZZ 4×13×5 mm bearing inside support-free 45° flanged roller!)
  const gt2IdlerBearingOD = 13.0;
  const gt2IdlerBearingID = 4.0;
  const gt2IdlerBearingW = 5.0;
  const gt2IdlerBearingPocketR = gt2IdlerBearingOD * 0.5 + p.bearingFitClearance;
  const gt2IdlerR = 7.9;                                        // Ø15.8 mm smooth belt-contact roller (1.4 mm wall over 624ZZ)
  const gt2IdlerFlangeR = 9.5;                                  // Ø19.0 mm retention flanges
  const gt2IdlerW = Math.max(p.beltWidth + 4.0, 10.0);          // Houses 6 mm GT2 belt + 45° top flange + 5 mm 624ZZ
  const gt2IdlerFlangeBot = 1.5;
  const gt2IdlerTopBevel = gt2IdlerFlangeR - gt2IdlerR;         // Exact 45.0° self-supporting conical upper flange (1.6 mm)!
  const gt2IdlerTopRim = 0.5;
  const gt2IdlerBeltCenterZ = gt2IdlerFlangeBot + 0.15 + 0.5 * (gt2IdlerW - gt2IdlerFlangeBot - 0.15 - gt2IdlerTopBevel - gt2IdlerTopRim);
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
  // solid cradle base above Z = tableBottomZ, still +60+ mm above waterline!) to cut cradle height ~43%,
  // drop center of gravity, stiffen the motor mount, and keep the secondary GT2 belt compact (~-18° angle)!
  const motorZ = Math.min(pDrive.z, Number((tableBottomZ + p.motorOD * 0.5 + 11.5).toFixed(2)));
  const dzMot = motorZ - pDrive.z;
  const motorRecessR = p.motorOD * 0.5 + 1.2;

  // Pre-compute rear sump & cradle-overlap geometry so exact 2D belt selection also guarantees
  // ample left-bridge tenon length AND rear wet-belt splash baffle clearance across ALL motor presets!
  const wallT = p.wallThickness;
  const nutHMap = { 3: 2.4, 4: 3.2, 5: 4.0, 6: 5.0 };
  const boltNutH = nutHMap[Math.round(p.boltSize)] || 3.2;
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

  // Re-evaluate final GT2 vertical envelope and check if gt2TensY can stay centered comfortably clear of both pulleys
  const gt2TopLineZ = gt2Env.topLineZ;
  const gt2BotLineZ = gt2Env.botLineZ;
  const gt2ZMax = gt2Env.zMax;
  const gt2ZMin = gt2Env.zMin;
  const gt2MaxTravel = Math.max(8.0, gt2ZMax - gt2ZMin);
  const gt2TravelPos = Math.max(0.0, Math.min(gt2MaxTravel, p.gt2TensionerPosMm));
  const gt2IdlerZ = gt2ZMax - gt2TravelPos;
  const gt2SlotZMin = gt2ZMin - gt2BlockBotH - 0.5;
  const gt2SlotZMax = gt2ZMax + gt2BlockTopH + 0.5;
  const gt2RecessZMin = gt2ZMin - gt2BlockBotH - gt2FlangePadZ - p.slidingClearance;
  const gt2RecessZMax = gt2ZMax + gt2BlockTopH + gt2FlangePadZ + p.slidingClearance;
  const gt2NutZBot = Math.max(gt2SlotZMax + 3.4, gt2RecessZMax + 2.2);
  const gt2NutZTop = gt2NutZBot + 4.6; // Captive M5 hex nut pocket in spine top bridge above GT2 slot!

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
    bearingOD: gt2IdlerBearingOD,
    bearingID: gt2IdlerBearingID,
    bearingW: gt2IdlerBearingW,
    bearingPocketR: gt2IdlerBearingPocketR,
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
    motorMountFaceX - p.motorLength - 5.5,
    minDeckBoltX - rearDeckOuterMarginX
  ) * 2) / 2;

  // Front-extended water bath depth (all added depth extends FORWARD ahead of the cutting blade to catch splash!)
  const splitTenonDepthPre = 7.0;
  const maxBaseBedSpanPre = Math.max(p.bedWidth, p.bedDepth) - 6.0;
  const maxReachFrontYPre = Math.ceil((sumpRearWallOuterY + splitTenonDepthPre) - maxBaseBedSpanPre + 0.9);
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
  const splitSeamY = sumpRearWallOuterY;
  const splitGlueGapY = 0.12;
  const splitRearStartY = splitSeamY + splitGlueGapY;
  const splitTenonDepth = 7.0;
  const splitSlotDepth = splitTenonDepth + p.slidingClearance;
  const splitNeckHalfX = 5.5;
  const splitUndercut = 3.5; // Exact 0.50 X/Y cheek flare slope over 7.0 mm depth
  const splitHeadHalfX = splitNeckHalfX + splitUndercut;
  const splitCheekSlope = splitUndercut / splitTenonDepth;
  const splitSlotNeckHalfX = Number((splitNeckHalfX + splitCheekSlope * splitGlueGapY + p.slidingClearance).toFixed(3));
  const splitSlotHeadHalfX = Number((splitSlotNeckHalfX + splitCheekSlope * splitSlotDepth).toFixed(3));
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
  const maxBaseBedSpan = maxBaseBedSpanPre; // 334 mm usable length on 340 mm H2S bed!
  const maxReachFrontY = maxReachFrontYPre;
  const targetFrontBaseY = Math.max(tableMinY + 9.0, maxReachFrontY);
  const hasFrontBaseExt = (sumpOuterMinY - targetFrontBaseY) >= 24.0;
  const frontBaseMinY = hasFrontBaseExt ? targetFrontBaseY : sumpOuterMinY;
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
    frontExtMm: Math.max(0, sumpOuterMinY - frontBaseMinY)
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
  // Guarantee >= 6.0 mm clear above P5 belt at max 36 mm stroke so 06_full_splash_shroud's enclosed roof clears BOTH P5 and 05_tensioner_knob!
  const cframeTopZ = Math.ceil(Math.max(
    primarySlotZMax + 8.0,
    p5Max.z + idlerBeltFlangeR + primaryBeltT + 6.0
  ));
  // GT2 tensioner tower height (decoupled from forward 60T pulley — only what GT2 nut bridge & idler stroke require!)
  const zMotorTop = Math.ceil(Math.max(
    gt2NutZTop + 4.2,
    gt2ZMax + gt2IdlerFlangeR + 4.8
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

  const spineSlotX0 = spineInnerX - tol;
  const spineSlotX1 = spineOuterX + tol;
  const leftSlotX0 = leftBridgeOuterX - tol;
  const leftSlotX1 = leftBridgeInnerX + tol;

  const leftNutX1 = leftSlotX0 - nutWallT;
  const leftNutX0 = leftNutX1 - nutSlotThickX;
  const leftCrossBoltLen = Math.ceil(((sumpRightOuterX - (leftNutX1 - boltNutH)) + 2.5) / 5) * 5;
  const leftTipX0 = Math.max(rearChassisLeftX + 5.0, Math.min(leftNutX0 - tipClearD, sumpRightOuterX - leftCrossBoltLen - 1.2));

  const spineNutX1 = spineSlotX0 - nutWallT;
  const spineNutX0 = spineNutX1 - nutSlotThickX;
  const spineCrossBoltLen = Math.ceil(((sumpRightOuterX - (spineNutX1 - boltNutH)) + 2.5) / 5) * 5;
  const spineTipX0 = Math.max(leftSlotX1 + 2.5, Math.min(spineNutX0 - tipClearD, sumpRightOuterX - spineCrossBoltLen - 1.2));

  // Support-free 48° corbelled bottom lightening cavity under separate 01b_rear_chassis_base (strictly behind twin female dovetail slots!)
  const rearLeftStepEndY = splitRearStartY + Math.max(8.0, (sumpLeftOuterX - rearChassisLeftX) * 0.72);
  const fullBayMinX = rearChassisLeftX + fullBayWallT;
  const fullBayMaxX = sumpRightOuterX - fullBayWallT;
  const fullBayMinY = Math.max(splitRearStartY + splitSlotDepth + 4.2, rearLeftStepEndY + 2.0);
  const rightBayMinY = splitRearStartY + splitSlotDepth + 4.2;
  const fullBayMaxY = rearChassisOuterY - fullBayWallT;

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
  const shroudSideWallT = 2.6;
  const shroudWallT = 2.6;
  const shroudInnerLeftX = Math.min(leftBridgeOuterX - 3.6, xBoltTipMin - 1.2);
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
  const shroudP5InZ = Math.min(cframeTopZ - shroudWallT - 0.6, p5Max.z + idlerBeltFlangeR + primaryBeltT + 2.4);
  const shroudP5OutZ = shroudP5InZ + shroudWallT;
  const shroudDropZ = 6.0; // Crisp 6.0 mm slide-down bayonet lock stroke!
  const bayonetNeckR = 3.0;
  const bayonetHeadR = 4.3; // Exact 45° 1.3 mm mushroom hook flare (ZERO supports!)
  const bayonetNeckH = 2.2;
  const bayonetFlareH = bayonetHeadR - bayonetNeckR; // 1.3 mm -> exact 45.0°!
  const bayonetHeadH = 1.5;
  const bayonetTipChamf = 0.4;
  const bayonetTotalH = bayonetNeckH + bayonetFlareH + bayonetHeadH; // 5.0 mm protrusion from spineInnerX!
  const rearCurbYMin = shroudBootOutY + 0.45;
  const rearCurbYMax = rearCurbYMin + 3.0;
  const rearCurbX0 = leftBridgeInnerX + 1.0;
  const rearCurbX1 = Math.min(shroudRearRightX, spineSlotX0 - 0.55); // Strictly clear of spine mortise slot!
  const rearCurbH = 3.6; // Locks shroud rear boot in Y while clearing by +2.9 mm at +6.0 mm lift!
  rearSumpDams.rearCurb = {
    enabled: (rearCurbX1 - rearCurbX0) >= 6.0 && (rearCurbYMax < motorFrontAtMinSlideY - 2.5),
    x0: rearCurbX0,
    x1: rearCurbX1,
    y0: rearCurbYMin,
    y1: rearCurbYMax,
    height: rearCurbH,
    bevel: 0.5
  };
  const fullSplashShroud = {
    sideWallT: shroudSideWallT,
    wallT: shroudWallT,
    outerLeftX: shroudOuterLeftX,
    innerLeftX: shroudInnerLeftX,
    roofRightX: shroudRoofRightX,
    rearRightX: shroudRearRightX,
    splitRearY: shroudSplitRearY,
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
      neckR: bayonetNeckR,
      headR: bayonetHeadR,
      neckH: bayonetNeckH,
      flareH: bayonetFlareH,
      headH: bayonetHeadH,
      tipChamf: bayonetTipChamf,
      totalH: bayonetTotalH,
      slotNeckR: bayonetNeckR + tol,
      slotEntryR: bayonetHeadR + tol
    }
  };

  // 3x Horizontal M4 Mortise Cross-Bolts (entering from exterior right wall X = sumpRightOuterX into top-drop captive nuts!)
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

  // Reinforced Upper Stabilizer stem dimensions (shared between blade-guides.js, fasteners.js, and BOM)
  const stabStemWidth = 9.2;
  const stabShoulderDepth = 3.65; // +0.40 mm clearance over 3.25 mm T-head shoulder!
  const stabClampOuterX = spineOuterX + 4.0 + stabShoulderDepth + (stabStemWidth + 0.5);

  // Integral 45° mushroom bayonet pins on C-frame spine — 4 widely-spaced full-perimeter locks
  // (Front-Low, Front-High, Rear-Upper between P5 & P7, and Rear-Lower behind P8!) pulling the entire 270° shroud dead-flush!
  const alphaP6P5Max = beltTangentNormal(p6, p5Max).n;
  const alphaP5P7Max = beltTangentNormal(p5Max, p7).n;
  const rBeltOuterMax = idlerBeltPulleyR + primaryBeltT;
  const zBeltTopMaxAtY = (y) =>
    p6.z + (rBeltOuterMax - (y - p6.y) * Math.cos(alphaP6P5Max)) / Math.max(0.25, Math.sin(alphaP6P5Max));
  const zBeltP5P7MaxAtY = (y) =>
    p5Max.z + (rBeltOuterMax - (y - p5Max.y) * Math.cos(alphaP5P7Max)) / Math.max(0.25, Math.sin(alphaP5P7Max));
  // Tighter, blade-concentric front visor hugging P6 without jutting needlessly forward past the blade!
  const rVisorInner = rOrbitIdler + idlerBeltFlangeR + primaryBeltT + 2.8;
  const visorStartAngle = p6.theta - (6 * Math.PI) / 180;
  // Track dropped P6 cleanly (never cap below p6.theta on low-throat / ultra-closed presets!)
  const visorEndAngle = Math.min((172 * Math.PI) / 180, p6.theta + (isLegacy1140 ? 16 : 12) * Math.PI / 180);
  const visorStartZ = bladeCenterZ + Math.sin(visorStartAngle) * rVisorInner;
  const sgY0 = p6.y + 8.0;
  const sgY1 = p6.y + 28.0;
  const sgPinAboveBelt = Math.ceil((shroudDropZ + bayonetHeadR + tol + 2.5) / 0.78) + 2.0; // Guarantees keyhole entry + ear wall stay >= 2.5 mm clear of belt!
  const sgZ0 = Math.max(zBeltTopMaxAtY(sgY0) + sgPinAboveBelt, visorStartZ + 8.0);
  const sgZ1 = Math.max(zBeltTopMaxAtY(sgY1) + sgPinAboveBelt, sgZ0 + 10.0);
  // Pin #3 (Rear-Upper): sits cleanly on the upper-rear spine slope between P5 and P7 strictly above max-tension belt!
  const sgY2 = Math.round(0.42 * p5.y + 0.58 * p7.y);
  const sgZ2 = Math.min(
    cframeTopZ - 14.0,
    Math.ceil(Math.max(
      zBeltP5P7MaxAtY(sgY2) + sgPinAboveBelt,
      p7.z + idlerBeltFlangeR + primaryBeltT + 12.0,
      coverFrontTopZ + 18.0
    ))
  );
  // Pin #4 (Rear-Lower Boot): locks the bottom-rear vertical wall directly against the spine below GT2 pocket & strictly ahead of motor cradle!
  // Kept strictly inside (cradleMinYRef - 0.9 mm) so 06_full_splash_shroud lifts +6 mm (clearing P8!) & pulls straight -X off all 4 pins!
  const sgRearEarMaxY = Number(Math.min(cradleMinYRef - 0.9, Math.max(shroudBootOutY, shroudRearOutY + 5.2)).toFixed(2));
  const sgY3 = Number((sgRearEarMaxY - (bayonetHeadR + tol) - 1.9).toFixed(2));
  const sgZ3Min = Math.max(
    tableBottomZ + shroudDropZ + (bayonetHeadR + tol) + 5.2,
    shroudBootStepZ + shroudDropZ + (bayonetHeadR + tol) + 1.4
  );
  const sgZ3Max = gt2RecessZMin - (bayonetHeadR + tol) - 3.6;
  const sgZ3 = Number(Math.min(sgZ3Max, Math.max(sgZ3Min, sgZ3Min + 0.4)).toFixed(2));
  const sgPin3ClearMotor = Math.hypot((motorY - motorSlotTravel) - sgY3, motorZ - sgZ3) >= (motorRecessR + bayonetHeadR + 3.2);
  const sgPin3ClearP8 = Math.hypot(sgY3 - p8.y, sgZ3 - p8.z) >= (p8.rFlange + bayonetHeadR + 1.2);
  const hasRearLowerPin = (sgZ3Max >= sgZ3Min) && sgPin3ClearMotor && sgPin3ClearP8 && (sgY3 > p8.y + 12.0);
  const hasRearUpperPin = (sgZ2 < cframeTopZ - 10.0) && (sgY2 > p5.y + primaryTensSlotW * 0.5 + 14.0);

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
    { y: sgY0, z: sgZ0, role: 'front_low' },
    { y: sgY1, z: sgZ1, role: 'front_high' },
    ...(hasRearUpperPin ? [{ y: sgY2, z: sgZ2, role: 'rear_upper' }] : []),
    ...(hasRearLowerPin ? [{ y: sgY3, z: sgZ3, role: 'rear_lower' }] : [])
  ];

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
  const railMainCheekT = Math.max(1.8, (spineInnerX - 0.10) - railSlotHalfX);
  const railKeyTol = Math.min(0.25, tol);
  const railKeyMidR = 0.5 * (railInnerR + railOuterR) + 0.10;
  const railKeyRadialW = Math.min(1.45, Math.max(1.0, (railOuterR - railInnerR) - 2.2 - 2 * railKeyTol));
  const railKeyInR = railKeyMidR - railKeyRadialW * 0.5;
  const railKeyOutR = railKeyMidR + railKeyRadialW * 0.5;
  const railPocketInR = Math.max(railInnerR + 0.85, railKeyInR - railKeyTol);
  const railPocketOutR = Math.min(railOuterR - 0.85, railKeyOutR + railKeyTol);
  const railKeyH = Math.min(1.6, Math.max(0.9, railMainCheekT - 2.15));
  const railKeyPocketD = Math.min(railMainCheekT - 1.5, railKeyH + 0.25);
  const railKeyChamf = Math.min(0.35, railKeyH * 0.3, railKeyRadialW * 0.25);
  const [lb0, lb1, lb2] = beltGuideRails.lower.bolts;
  const [ub0, ub1] = beltGuideRails.upper.bolts;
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
    // Place lower keys strictly on solid-backed spans (outside all 3 slurry flush windows & bolt lugs!)
    lower: [
      makeArcKey('rail_key_l1', (-64.5 * Math.PI) / 180, 4.2),
      makeArcKey('rail_key_l2', (-34.5 * Math.PI) / 180, 5.0)
    ],
    upper: [
      makeArcKey('rail_key_u1', ub0.theta + 0.28 * (ub1.theta - ub0.theta), 5.5),
      makeArcKey('rail_key_u2', ub1.theta - 0.28 * (ub1.theta - ub0.theta), 5.5)
    ]
  };

  // 10b. Integrated Dry Power Supply & PWM Speed-Control Bay
  //      - Rear Vertical Chimney Backpack (Henxlco B083QLZXPX 24V 10A 240W PSU: 200 × 110 × 50 mm):
  //          * Solid metal backplate faces front (-Y) as double firewall; perforated mesh faces rear (+Y) behind
  //            a vented finger-proof cover with 5.5 mm convection plenum & sloped overhanging top rain roof.
  //          * Terminals face DOWN (-Z) into an elevated +10.5 mm (+3 mm TPU feet = 13.5 mm above bench!)
  //            enclosed dry wiring chamber with a solid internal AC/DC isolation barrier separating 110V AC (left)
  //            from 24V DC (right), and a left-side 110V/220V selector inspection window.
  //          * Locks onto 01_water_sump_base's 2 EXISTING rear foot M4 holes via flat-printed ABS-GF tie bracket
  //            22d (ZERO changes required to 01_water_sump_base.stl — PETG White stays < 1 kg!).
  //      - Right-Side Ergonomic Dry PWM Control Pod (RioRand B071NQ5G71 7-70V 30A PWM: 86.4 × 58.4 × 35.6 mm):
  //          * Tucks strictly inside the 188 mm worktable width (X = +49.5 .. +92.7 mm), cleanly behind the
  //            worktable (Y >= 78 mm) and strictly below tableBottomZ & 12_upper_belt_cover!
  //          * Houses the RioRand vertically (perforated heatsink face outward +X behind vented cover, 58.4 mm
  //            terminal + Run/Stop/Brake face forward -Y with top-front fingertip switch notch), snap-in 30A
  //            inline blade fuse caddy inside the lower dry chase, and a 45° front-angled safety-yellow Speed
  //            Dial Faceplate mounting the detachable 15 cm B100K rotary potentiometer right at operator reach!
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
  const psuCoverT = 3.4;
  const psuFrontRibH = 4.2; // 4.2 mm dual-sided front convection plenum + sub-flush clearance for upper 22d M4 nuts!
  const psuRearPlenumY = 5.5;
  const psuCavW = p.psuWidth + 1.2;    // 111.2 mm (along X)
  const psuCavD = p.psuHeight + 1.0;   // 51.0 mm  (along Y)
  const psuCavH = p.psuLength + 1.5;   // 201.5 mm (along Z)

  // Mate PSU Backpack right outer wall face-to-face against PWM Control Pod inner wall at X = footRRef + 1.0 (+49.5 mm)
  const psuOuterMaxX = footRRef + 1.0;
  const psuCavMaxX = psuOuterMaxX - psuWallT;
  const psuCavMinX = psuCavMaxX - psuCavW;
  const psuOuterMinX = psuCavMinX - psuWallT;

  const cradleRearMaxY = motorY + gt2Tensioner.motorSlotTravel + motorCradle.lipOutY;

  // Pre-compute Right-Side PWM Pod Y layout first so psuFrontOuterY ALWAYS guarantees >= 12.5 mm solid rear bulkhead!
  const pwmWallT = 3.2;
  const pwmCoverT = 3.2;
  const pwmInnerWallX = psuOuterMaxX;        // +49.5 mm — flush mate with 22a right wall & 1.0 mm clear of sump footR!
  const pwmCavMinX = pwmInnerWallX + pwmWallT;
  const pwmCavW_X = p.pwmHeight + 1.2;       // 36.8 mm for RioRand 35.6 mm thickness
  const pwmCavMaxX = pwmCavMinX + pwmCavW_X;
  const pwmOuterMaxX = pwmCavMaxX + pwmCoverT; // +92.7 mm — strictly INSIDE tableHalfW (+94.0 mm)!
  const pwmMidX = 0.5 * (pwmCavMinX + pwmCavMaxX);

  const pwmCavLenY = p.pwmLength + 1.4;      // 87.8 mm along Y
  const pwmCavH_Z = p.pwmWidth + 1.4;        // 59.8 mm along Z
  const pwmWireFloorZ = baseFloorZ;          // 10.5 mm — coplanar dry DC wire floor with 22a!
  // Seated cleanly so lifting 23a straight UP off its 20 mm rear-right dovetail clears 12_upper_belt_cover overhead by >= 2.9 mm
  // while keeping rear lap joiner bolts cleanly centered above 22a's lower cover-bolt boss!
  const pwmSeatZ = Math.min(33.5, Math.max(24.0, tableBottomZ - pwmCavH_Z - 17.5));
  const pwmCavTopZ = pwmSeatZ + pwmCavH_Z;
  const pwmRoofTopZ = pwmCavTopZ + 4.7;

  const pwmFrontNoseY = Math.max(tableMaxY + 12.0, 67.0); // 12 mm behind worktable rear edge on ALL blade presets!
  const pwmSlopeSpan = 46.5;                 // 45.0° front control slope -> 65.8 mm diagonal speed-dial faceplate!
  const pwmSlopeBotZ = pwmRoofTopZ - pwmSlopeSpan;
  const pwmSlopeTopY = pwmFrontNoseY + pwmSlopeSpan;
  const pwmCavMinY = pwmSlopeTopY + 4.0;
  const pwmCavMaxY = pwmCavMinY + pwmCavLenY;

  const psuFrontOuterY = Math.ceil(Math.max(
    footY1Ref + 2.0,
    cradleRearMaxY + 2.5,
    pwmCavMaxY + 12.5,
    rearAccessoryRail.enabled ? (rearAccessoryRail.wallY + rearAccessoryRail.depth + 3.5) : 0
  ));
  const psuFrontInnerY = psuFrontOuterY + psuWallT;
  const psuFrontFaceY = psuFrontInnerY + psuFrontRibH;
  const psuRearFaceY = psuFrontFaceY + psuCavD;
  const psuHousingRearRimY = psuRearFaceY + psuRearPlenumY;
  const psuCoverOuterY = psuHousingRearRimY + psuCoverT;

  const psuChamberFloorZ = baseFloorZ; // 10.5 mm (+ 3.0 mm TPU feet = 13.5 mm above bench puddles!)
  const psuChamberH = isIecEntry ? 66.0 : 34.0; // Auto-expands to fit vertical 27.5×47.5 mm switched IEC C14 strictly above bottom corner bolts!
  const psuSeatZ = psuChamberFloorZ + psuChamberH;
  const psuCavTopZ = psuSeatZ + psuCavH;
  const psuRoofOuterZ = psuCavTopZ + 9.5; // Houses top cover bolt bosses cleanly above PSU cavity + drip-shedding overhang!

  // Internal solid AC / DC isolation wall (separates L/N/GND 110V AC on -X left from -V/+V 24V DC on +X right!)
  const acDcBarrierT = 3.2;
  const acDcBarrierX = psuCavMinX + 35.5;
  const acChamberCenterX = 0.5 * (psuCavMinX + (acDcBarrierX - acDcBarrierT * 0.5));
  const dcChamberCenterX = 0.5 * ((acDcBarrierX + acDcBarrierT * 0.5) + psuCavMaxX);

  // 110V / 220V recessed selector switch verification window on left (-X) wall (verified L/N/GND side!)
  const psuSwitchWinZMin = psuSeatZ + p.psuLength * 0.42;
  const psuSwitchWinZMax = psuSwitchWinZMin + 24.0;
  const psuSwitchWinYMin = psuFrontFaceY + 12.0;
  const psuSwitchWinYMax = psuRearFaceY - 12.0;

  // 6× Perimeter M4 Rear-Cover Bolts (2× bottom chamber corners, 2× mid-height side ears, 2× top roof corners — 100% clear of PSU!)
  const psuEarOutX = 9.0;
  const psuMidEarZ = psuSeatZ + psuCavH * 0.52;
  const psuCoverBolts = [
    { x: psuCavMinX + 5.5,       z: psuChamberFloorZ + 7.5,  role: 'bot-left' },
    { x: psuCavMaxX - 5.5,       z: psuChamberFloorZ + 7.5,  role: 'bot-right' },
    { x: psuOuterMinX - 4.8,     z: psuMidEarZ,              role: 'mid-left' },
    { x: psuOuterMaxX + 4.8,     z: psuMidEarZ,              role: 'mid-right' },
    { x: psuCavMinX + 6.0,       z: psuCavTopZ + 4.8,        role: 'top-left' },
    { x: psuCavMaxX - 6.0,       z: psuCavTopZ + 4.8,        role: 'top-right' }
  ];

  // AC Cord Entry / Strain Relief (left AC chamber rear cover — strictly ABOVE bot-left cover bolt boss!)
  const acCordCenterX = acChamberCenterX;
  const acCordCenterZ = isIecEntry ? (psuChamberFloorZ + 38.5) : (psuChamberFloorZ + 22.0);
  const acClampBoltOffsetX = 10.5;
  const acClampBolts = [
    { x: acCordCenterX - acClampBoltOffsetX, z: acCordCenterZ },
    { x: acCordCenterX + acClampBoltOffsetX, z: acCordCenterZ }
  ];
  const iecCutoutW = 27.5;
  const iecCutoutH = 47.5;

  // Flat-printed ABS-GF Base Tie Bracket (22d) sitting dead-flat on Z = 10.5 mm (ZERO changes to 01_water_sump_base!)
  const tieThickZ = 6.0;
  const tieFrontY = baseRearFootBolts[0].y - 7.5;
  const tieRearY = psuFrontInnerY + 18.0;
  const tieDockBolts = [
    { x: Math.max(psuCavMinX + 12.0, baseRearFootBolts[0].x + 6.0), y: psuFrontInnerY + 10.5 },
    { x: Math.min(psuCavMaxX - 14.0, baseRearFootBolts[1].x - 6.0), y: psuFrontInnerY + 10.5 }
  ];

  // Lower rear lap-joint arm hugs 22a's right DC chamber wall [psuFrontOuterY .. pwmLapMaxY] for 2-bolt + dry wire tunnel lock!
  const pwmLapMaxY = Math.min(psuHousingRearRimY - 4.0, Math.max(psuFrontInnerY + 44.0, pwmCavMaxY + 48.0));
  const pwmLapTopZ = Math.min(psuSeatZ, pwmSeatZ);

  // Enclosed 24V DC Pass-Through Wire Tunnel & 3-Point Triangulated Joiner Bolts between 22a & 23a
  const dcTunnelMinY = psuFrontInnerY + 14.5;
  const dcTunnelMaxY = Math.min(pwmLapMaxY - 14.5, dcTunnelMinY + 14.0);
  const dcTunnelMinZ = psuChamberFloorZ + 12.5;
  const dcTunnelMaxZ = Math.min(pwmLapTopZ - 4.5, dcTunnelMinZ + 12.0);
  const joinLowerBoltsX = [
    { y: psuFrontInnerY + 5.5, z: Math.min(pwmLapTopZ - 7.5, psuChamberFloorZ + 16.0) },
    { y: pwmLapMaxY - 8.5,     z: Math.min(pwmLapTopZ - 7.5, psuChamberFloorZ + 16.0) }
  ];
  const joinUpperBoltY = {
    x: pwmInnerWallX + 8.0,
    z: Math.min(pwmRoofTopZ - 14.0, pwmSeatZ + pwmCavH_Z * 0.72)
  };

  // 45° Front-Angled Speed-Dial Faceplate (23c) & B100K Remote Potentiometer Bore (Ø7.5 mm)
  const dialCenterY = pwmFrontNoseY + pwmSlopeSpan * 0.5;
  const dialCenterZ = pwmSlopeBotZ + pwmSlopeSpan * 0.5;
  const potHoleR = 3.75; // Ø7.5 mm clean fit for M7×0.75 B100K rotary pot threaded bushing
  const faceplateBoltOffsetS = 24.0; // ±24 mm along 45° diagonal from center pot bore (strictly clears Ø20 mm knob!)
  const invSqrt2 = Math.SQRT1_2;
  const faceplateBolts = [
    {
      y: dialCenterY - faceplateBoltOffsetS * invSqrt2,
      z: dialCenterZ - faceplateBoltOffsetS * invSqrt2,
      s: -faceplateBoltOffsetS
    },
    {
      y: dialCenterY + faceplateBoltOffsetS * invSqrt2,
      z: dialCenterZ + faceplateBoltOffsetS * invSqrt2,
      s: +faceplateBoltOffsetS
    }
  ];

  // 4× Perimeter M4 Side-Cover Bolts on 23a/23b (100% inside solid corners, strictly clear of RioRand cavity & lower faceplate nut!)
  const pwmCoverBolts = [
    { y: pwmFrontNoseY + 7.5, z: pwmWireFloorZ + 7.5 },
    { y: pwmFrontNoseY + 7.5, z: Math.max(pwmWireFloorZ + 21.0, pwmSlopeBotZ - 11.5) },
    { y: psuFrontOuterY - 6.0, z: pwmWireFloorZ + 7.5 },
    { y: psuFrontOuterY - 6.0, z: pwmRoofTopZ - 6.0 }
  ];

  // Snap-in 30A Inline Blade Fuse Caddy inside 23a's lower dry bay (strictly behind 23d dovetail bolts for wrench access & 36 mm fuse length!)
  const fuseCaddy = {
    yCenter: Math.max(pwmCavMinY + 26.0, 0.5 * (pwmCavMinY + pwmCavMaxY) - 18.0),
    zCenter: pwmWireFloorZ + 10.5,
    bodyLen: 36.0,
    bodyW: 16.5,
    bodyH: 13.0
  };

  // 4× Slide-In 45° Dovetail TPU Anti-Slip Foot Pads (coplanar at Z = -3.0 mm with front sump TPU feet!)
  const dockFootPadH = 3.0;
  const dockFeet = [
    // 2× under 22a Rear PSU Backpack (dovetail runs along Y, slides straight in from rear!)
    { id: 'dock_foot_psu_l', label: 'PSU Rear-Left',  axis: 'y', x: psuOuterMinX + 16.0, y: 0.5 * (psuFrontOuterY + psuHousingRearRimY), len: 24.0, w: 14.0 },
    { id: 'dock_foot_psu_r', label: 'PSU Rear-Right', axis: 'y', x: psuOuterMaxX - 16.0, y: 0.5 * (psuFrontOuterY + psuHousingRearRimY), len: 24.0, w: 14.0 },
    // 2× under 23a Right PWM Control Pod (dovetail runs along X, slides straight in from right!)
    { id: 'dock_foot_pwm_f', label: 'PWM Front-Right', axis: 'x', x: pwmMidX, y: pwmFrontNoseY + 22.0, len: 24.0, w: 14.0 },
    { id: 'dock_foot_pwm_r', label: 'PWM Mid-Right',   axis: 'x', x: pwmMidX, y: pwmCavMaxY - 12.0,   len: 24.0, w: 14.0 }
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
      cavW: psuCavW,
      cavD: psuCavD,
      cavH: psuCavH,
      outerMinX: psuOuterMinX,
      outerMaxX: psuOuterMaxX,
      cavMinX: psuCavMinX,
      cavMaxX: psuCavMaxX,
      frontOuterY: psuFrontOuterY,
      frontInnerY: psuFrontInnerY,
      frontFaceY: psuFrontFaceY,
      rearFaceY: psuRearFaceY,
      housingRearRimY: psuHousingRearRimY,
      coverOuterY: psuCoverOuterY,
      chamberFloorZ: psuChamberFloorZ,
      chamberH: psuChamberH,
      seatZ: psuSeatZ,
      cavTopZ: psuCavTopZ,
      roofOuterZ: psuRoofOuterZ,
      acDcBarrierT,
      acDcBarrierX,
      acChamberCenterX,
      dcChamberCenterX,
      switchWinZMin: psuSwitchWinZMin,
      switchWinZMax: psuSwitchWinZMax,
      switchWinYMin: psuSwitchWinYMin,
      switchWinYMax: psuSwitchWinYMax,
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
      wallT: pwmWallT,
      coverT: pwmCoverT,
      innerWallX: pwmInnerWallX,
      cavMinX: pwmCavMinX,
      cavMaxX: pwmCavMaxX,
      cavW_X: pwmCavW_X,
      outerMaxX: pwmOuterMaxX,
      midX: pwmMidX,
      frontNoseY: pwmFrontNoseY,
      slopeSpan: pwmSlopeSpan,
      slopeBotZ: pwmSlopeBotZ,
      slopeTopY: pwmSlopeTopY,
      cavMinY: pwmCavMinY,
      cavMaxY: pwmCavMaxY,
      cavLenY: pwmCavLenY,
      lapMaxY: pwmLapMaxY,
      lapTopZ: pwmLapTopZ,
      wireFloorZ: pwmWireFloorZ,
      seatZ: pwmSeatZ,
      cavH_Z: pwmCavH_Z,
      cavTopZ: pwmCavTopZ,
      roofTopZ: pwmRoofTopZ,
      dialCenterY,
      dialCenterZ,
      potHoleR,
      faceplateBoltOffsetS,
      faceplateBolts,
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
  const shroudSkirtClearH = Math.max(0, (p6.z - p6.rFlange - 2.0) - tableTopZ);
  const usableThroatHeightMm = p.includeSplashHood ? Math.min(p6ClearH, shroudSkirtClearH) : p6ClearH;
  const usableThroatDepthMm = Math.max(0, rearCutY - frontCutY - 6.0); // FULL open ring interior!
  const motorAboveWaterMm = motorZ - p.motorOD * 0.5 - waterLevelZ;
  const unsupportedBladeSpanMm = hasUpperStabilizer
    ? Math.max(0, (pinchHigh.z - pinchBearingR) - (pinchLow.z + pinchBearingR))
    : Math.max(0, (bladeCenterZ + Math.sin(p6.theta) * bladeR) - (pinchLow.z + pinchBearingR));

  const warnings = [];
  if (p1.z + p1.rFlange > pinchLowBottomZ - 1.2) {
    warnings.push('Lower-front belt idler (P1) is very close to the under-table pinch bridge.');
  }
  const minExpectedThroat = isUltraClosed ? 10 : (isLegacy1140 ? 28 : 16);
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

  return {
    bladeR, bladeRadialHeight, bladeThickness, bladeInnerR, bladePitchR,
    primaryBeltW, primaryBeltT, primaryBeltPitch, primaryBeltToothDepth, beltBackingT, beltPitchFromBack, beltGrooveLipDepth, rBeltIn, rpBlade,
    driveBeltTeeth, driveBeltPulleyR, driveBeltFlangeR, idlerBeltTeeth, idlerBeltPulleyR, idlerBeltPitchR, idlerBeltFlangeR, p4FlangeR, beltPulleyWidth,
    idlerFlangeBot, idlerTopRim, idlerTopBevel, idlerBeltCenterZ,
    driveFlangeBot, driveBeltSlotW, driveTopBevel, driveTopRim, drivePulleyBodyW, driveBeltCenterZ,
    rOrbitIdler, rOrbitBacker, rOrbitReturn, rOrbitDrive,
    baseFloorZ, bladeCenterZ, bladeBottomZ, bladeTopZ, waterLevelZ,
    tableThickness, tableTopZ, tableBottomZ, tableHalfW, tableMinY, tableMaxY, tableDepthMm, tableFrontReachMm, minTableDepthMm, tableSlotHalfW,
    frontCutY, rearCutY,
    p1, p2, p3, p4, pDrive, p5, p5Base, p6, p7, p8, beltPulleys, primaryBelt, primaryTensioner,
    primaryDriveEngagedTeeth, nominalPrimaryBeltMm, hasUpperStabilizer, visorStartAngle, visorEndAngle,
    pinchBearingOD, pinchBearingR, pinchBearingID, pinchBearingW, pinchAxisX, m4HoleR, m4HexAF, m4SocketDia, m4SocketR,
    pinchLow, pinchHigh, throatInsert,
    vGuideBearingOD, vGuideBearingID, vGuideBearingW, vGuideBearingPocketR, vGuideRadialGap,
    vGuideOD, vGuideOutR,
    vGuideWidth, vGuideBore, vGuideGrooveDepth, vGuideRootR, vGuideContactR, vOrbitR,
    g1, g2, g3, g4, vGuideStations,
    beltGuideRails, beltGuideRailBolts, railSpineKeys,
    spineInnerX, spineThick, spineOuterX, motorFlangeT, motorMountFaceX, zFlangeStart, bPocketD, driveCenterBoreR,
    wCore0, wCore1, wDriveOuterPocket, leadCenterW, leadCenterX,
    leftBridgeInnerX, leftBridgeWall, leftBridgeThick, leftBridgeOuterX, leftBridgeDriveOuterX, leftBridgeDrivePocketD, leftBridgeDriveSnapMetrics,
    axleHeadSeatX, axleNutSeatX,
    motorPulleyPitchR, motorPulleyFlangeR, drivenPulleyPitchR, drivenPulleyFlangeR, gearRatio,
    motorPulleyHubInboard, motorPulleySpec, motorVentSpec, beltPlaneX, drivenFlangeBot, drivenBeltSlotW, drivenTopBevel, drivenTopRim, drivenPulleyBodyW, drivenBeltCenterZ, drivenPulleyHubH, driveShaftCollarW, beltCoverOuterX, shaftFlatDepth, motorBeltLengthMm, motorBeltCenterDist, motorY, motorZ,
    secondaryBelt, gt2Tensioner,
    wallT, sumpInnerMinX, sumpInnerMaxX, sumpLeftOuterX, rearChassisLeftX, sumpRightOuterX,
    sumpInnerMinY, sumpOuterMinY, sumpInnerMaxY, sumpRearWallOuterY, rearChassisOuterY,
    drainPort, sumpCradle, sumpFloorSlope, baseSplit, frontSideAccessoryRail, sideAccessoryRail, rearSideAccessoryRail, rearAccessoryRail, worktableRearSlots, tableWings, rearAccessBay, rearSumpDams, fullSplashShroud,
    cframeTopZ, zMotorTop, zMotorPodTop, cframeRearY, rearDeckMinY, yBridgeRear,
    cframeMortise, motorCradle, stabStemWidth, stabShoulderDepth, stabClampOuterX,
    bearingPocketR, shaftClearanceR, shaftSnugR, driveShaftUndersize, printedDriveShaftR, boltHoleR, boltHexAF,
    mainBearingSnapLip, miniBearingSnapLip, vGuideSnapLip,
    idlerPocketDepth, idlerBearingRightOffset,
    vGuidePocketDepth, vGuideBearingRightOffset,
    useIdlerBushing, idlerBoltDia, idlerAxleClearanceR, idlerHexAF, idlerHexCircumR, idlerSocketDia, idlerSocketR, idlerPulleyBoreR,
    motorCradleBolts, splashGuardBolts, splashGuardWallT, splashGuardInterlock, beltCoverBolts, beltCoverInterlock,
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
      overallDepthMm: (p.includeElectronicsBay ? psuCoverOuterY : rearChassisOuterY) - Math.min(tableMinY, frontBaseMinY - 0.9),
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
  const shaftStartX = kin.leftBridgeDriveOuterX - kin.driveShaftCollarW - 0.6; // Twin M3 D-flat locking collars capture BOTH ends of shaft!
  const drivenEndX = kin.beltPlaneX + (kin.drivenPulleyBodyW - kin.drivenBeltCenterZ) + kin.drivenPulleyHubH;
  const shaftEndX = drivenEndX + 0.05 + kin.driveShaftCollarW + 0.5;
  const shaftLenMm = Math.round(shaftEndX - shaftStartX);
  const idlerDia = kin.idlerBoltDia;
  const idlerNylocH = idlerDia >= 7.5 ? 8.0 : (idlerDia >= 6.5 ? 7.0 : (idlerDia >= 5.5 ? 6.0 : (idlerDia >= 3.5 ? 5.0 : 4.0)));
  const doubleShearGripMm = kin.axleHeadSeatX - kin.axleNutSeatX;
  const idlerBoltExactMm = doubleShearGripMm + idlerNylocH + 1.5;
  const idlerBoltLenMm = Math.ceil(idlerBoltExactMm / 5) * 5;
  const m4DoubleShearLenMm = Math.ceil((doubleShearGripMm + 5.0 + 1.5) / 5) * 5;
  const pinchBoltExactMm = (kin.pinchLow.axisToFront + kin.pinchBearingW * 0.5 + 5.0 + 1.5) - 3.4;
  const pinchBoltLenMm = Math.ceil(pinchBoltExactMm / 5) * 5;
  const stabKnobTotalH = 14.0; // Tall 11.0 mm knob + 3.0 mm stem seats M4×45 flush inside spineInnerX!
  const stabLockBoltExactMm = (kin.stabClampOuterX + stabKnobTotalH - 4.0) - Math.max(kin.spineInnerX + 0.15, kin.spineInnerX + kin.wCore0 - 3.2 - 0.8);
  const stabLockBoltLenMm = Math.ceil(stabLockBoltExactMm / 5) * 5;
  const gt2TensAxleLenMm = Math.round((kin.gt2Tensioner.bearingStartX + kin.gt2Tensioner.bearingW + 6.5) - (kin.gt2Tensioner.blockStartX + 3.2));
  const gt2LeadBoltLenMm = Math.max(40, Math.ceil((kin.zMotorTop - (kin.gt2Tensioner.zMin + kin.gt2Tensioner.blockTopH) + 9.0) / 5) * 5);
  const beltCoverBoltLenMm = Math.ceil(((kin.beltCoverOuterX - (kin.spineInnerX + kin.wCore0 - 3.2)) + 0.5) / 5) * 5;
  const nutH = params.boltSize >= 5.5 ? 5.0 : (params.boltSize >= 4.5 ? 4.0 : 3.2);
  const crossFrontLenMm = Math.ceil(((kin.sumpRightOuterX - (kin.cframeMortise.leftNutX1 - nutH)) + 2.5) / 5) * 5;
  const crossRearLenMm = Math.ceil(((kin.sumpRightOuterX - (kin.cframeMortise.spineNutX1 - nutH)) + 2.5) / 5) * 5;
  const cradleDeckLenMm = Math.ceil(((kin.tableBottomZ + 5.8 - (kin.rearAccessBay.zDeckNutTop - nutH)) + 2.0) / 5) * 5;
  const strapBoltLenMm = Math.ceil((((kin.motorZ + 1.5 + 0.4 + 6.0) - Math.max(kin.tableBottomZ + 15.6, (kin.motorZ + 1.5) - 12.0)) + 1.5) / 5) * 5;
  const pinchQty = kin.hasUpperStabilizer ? 4 : 2;
  const total624Qty = pinchQty + kin.vGuideStations.length + 1; // +4× Flanged V-Guides G1–G4 + 1× Secondary GT2 Tensioner Idler (9× total — fits inside 10× on-hand stock!)
  const m = kin.metrics;

  const hardwareBom = [
    { qty: 1, item: `Diamond Ring Blade — Ø${params.bladeOD.toFixed(1)} × ${params.bladeThickness.toFixed(2)}×${params.bladeRadialHeight.toFixed(2)} mm (${params.bladeProfile || 'round'}, 100% open center!)` },
    { qty: 1, item: `Flipped GT2-${kin.nominalPrimaryBeltMm}mm Primary C-Loop Drive Belt (${kin.nominalPrimaryBeltMm}mm GT-2, ${params.primaryBeltWidth} mm wide, ${kin.primaryBeltPitch} mm pitch, blade slit on TOOTHED side!) — fits ${Math.round(m.primaryBeltMinMm)}–${Math.round(m.primaryBeltMaxMm)} mm loop; exterior ${m.primaryDriveTeeth}T P_drive engages ${m.primaryDriveWrapDeg.toFixed(0)}° / ~${m.primaryDriveEngagedTeeth} teeth via twin smooth omega-wrap idlers P7 & P8!` },
    { qty: 1, item: `${params.motorName} Motor (Ø${params.motorOD} × ${params.motorLength} mm body, M${Math.round(params.motorMountBolt)}×${params.motorMountPitch} mm mount, +${params.motorBossLength} mm Ø${params.motorBossOD} boss, +${params.motorShaftLength} mm Ø${params.motorShaftOD} shaft; mounted high & dry +${m.motorAboveWaterMm.toFixed(0)} mm above waterline w/ rear side vents 100% unobstructed!)` },
    ...(params.includeElectronicsBay
      ? [
          { qty: 1, item: `Henxlco AC 100–240V to DC 24V 10A 240W Switching Power Supply (Amazon B083QLZXPX, ${params.psuLength.toFixed(0)} × ${params.psuWidth.toFixed(0)} × ${params.psuHeight.toFixed(0)} mm — VERIFY side switch is set to 110V before powering on!)` },
          { qty: 1, item: `RioRand 7–70V 30A PWM DC Motor Speed Controller (Amazon B071NQ5G71, ${params.pwmLength.toFixed(1)} × ${params.pwmWidth.toFixed(1)} × ${params.pwmHeight.toFixed(1)} mm — includes detachable 15 cm B100K rotary potentiometer, Run/Stop/Brake switch & inline 30A blade fuse!)` },
          ...(params.acEntryStyle === 'iec-c14-switched'
            ? [{ qty: 1, item: `Switched & Fused IEC320 C14 Panel-Mount AC Inlet (27.5 × 47.5 mm snap-in cutout, 10A rocker switch + 5×20 mm fuse) + Standard 3-Prong PC Power Cord + 16AWG Insulated Spade Terminals` }]
            : [{ qty: 1, item: `Grounded 3-Prong 16AWG/18AWG AC Power Cord (110V L/N/GND — retained by printed 22c_ac_cord_strain_clamp.stl; an inline cord switch or switched GFCI power strip is recommended for full wet-bench shutoff!)` }]),
          { qty: 1, item: `16AWG Silicone Stranded Hookup Wire (Red/Black, ~1.5 m — PSU +V/-V through 30A inline fuse to PWM P+/P-, and PWM M+/M- up rear corridor to 775 motor; always plug into a GFCI-protected outlet!)` }
        ]
      : [{ qty: 1, item: `12V–24V DC PWM Speed Controller & Power Supply (5A–10A)` }]),
    { qty: 1, item: `GT2 ${params.motorPulleyTeeth}T Metal Motor Pulley (Ø${params.motorShaftOD} mm bore, ${params.motorPulleyTotalWidth.toFixed(1)} mm total width / ${params.motorPulleyHubWidth.toFixed(1)} mm hub — mounted ${kin.motorPulleyHubInboard ? 'HUB INBOARD (teeth far from motor, deep root shaft grip)' : 'TEETH NEAR MOTOR (hub outboard, compact belt plane)'}, teeth aligned dead-center on X=${kin.beltPlaneX.toFixed(1)} mm!)` },
    { qty: 1, item: `GT2-${kin.motorBeltLengthMm}mm Closed-Loop Secondary Timing Belt (${params.beltWidth} mm wide; fits ${Math.round(m.gt2BeltTotalMinMm)}–${Math.round(m.gt2BeltTotalMaxMm)} mm via GT2 top knob + ±${kin.gt2Tensioner.motorSlotTravel} mm motor slots!)` },
    { qty: 11, item: `${params.bearingName} Bearings (2× right spine + 1× left bridge outboard P_drive + 6× dry idlers P1/P4–P8 + 2× submerged sump idlers P2/P3 — use Stainless 440C / Hybrid Ceramic 2RS or marine-grease packed for P2 & P3!)` },
    { qty: total624Qty, item: `624ZZ Bearings (4 × 13 × 5 mm, On-Hand Kit — ${pinchQty}× front pinch guides + ${kin.vGuideStations.length}× inside V-guides G1–G4 [all raised +7.7 mm above static waterline!] + 1× Secondary GT2 Tensioner Idler)` },
    { qty: 2, item: `M3 × 8 mm Socket Set Screws (or Hex Bolts) + 2× M3 Hex Nuts (Positive radial D-flat locks in twin 08c/08d locking collars indexing straight into molded dimples on printed 08e_main_drive_shaft.stl)` },
    {
      qty: 8,
      item: kin.useIdlerBushing
        ? `M${Math.round(idlerDia)} × ${idlerBoltLenMm} mm Stainless Hex Bolts + M${Math.round(idlerDia)} Nyloc Nuts (All 8× Double-Shear Smooth Belt Idlers P1–P8 via Printed Ø${params.bearingID}→M${Math.round(idlerDia)} Bushings & Slurry-Shielded P2/P3 Spacers)`
        : `M${Math.round(idlerDia)} × ${idlerBoltLenMm} mm Stainless Hex Bolts + Nyloc Nuts (All 8× Double-Shear Smooth Belt Idlers P1–P8 spanning right spine to left bridge!)`
    },
    { qty: kin.vGuideStations.length + kin.beltGuideRailBolts.length, item: `M4 × ${m4DoubleShearLenMm} mm Stainless Hex Bolts + M4 Nyloc Nuts (Double-Shear: ${kin.vGuideStations.length}× Inner V-Guide Rollers G1–G4 + ${kin.beltGuideRailBolts.length}× Slurry-Flushing Curved U-Channel Belt Guide Rail Mounts)` },
    { qty: pinchQty, item: `M4 × ${pinchBoltLenMm} mm Stainless Hex Bolts + ${pinchQty}× M4 Nyloc Nuts (${pinchQty}× Front Pinch-Bearing Axles; 06_full_splash_shroud uses ZERO bolts — 100% tool-free 45° slot-in/slide-down bayonet mount!)` },
    { qty: 1, item: `M4 × ${Math.max(35, Math.ceil(gt2TensAxleLenMm / 5) * 5)} mm Stainless Hex Bolt + M4 Nyloc Nut (Secondary GT2 Tensioner Idler 624ZZ Axle)` },
    { qty: 1, item: `M5 × 60 mm Hex Bolt + M5 Hex Nut + M5 Washer (Primary C-Belt 36 mm Pull Tensioner at P5 — head trapped in 04_upper_tensioner_block, nut recessed deep inside tall enclosed ABS 05_tensioner_knob)` },
    { qty: 1, item: `M5 × ${gt2LeadBoltLenMm} mm Hex Bolt + M5 Hex Nut (Secondary GT2 Belt Push-Down Tensioner — bolt head in 12b_gt2_tensioner_knob, captive nut in rear spine top bridge)` },
    ...(kin.hasUpperStabilizer ? [{ qty: 1, item: `M4 × ${stabLockBoltLenMm} mm Hex Bolt + M4 Washer + M4 Hex Nut (Adjustable Upper Stabilizer Clamp Thumbscrew — seats flush inside spine slot)` }] : []),
    { qty: 2, item: `M${params.motorMountBolt} × 10 mm Low-Profile Button Head Screws (ISO 7380, 2.2 mm head height — maximizes 775 motor shaft reach into 20T pulley!)` },
    { qty: 3, item: `M${params.boltSize} Base-Integrated Mortise Cross-Bolts + 3× M${params.boltSize} Hex Nuts (1× M${params.boltSize}×${crossFrontLenMm} front portal tying base + spine + left bridge; 2× M${params.boltSize}×${crossRearLenMm} rear locking spine tenon into top-drop captive base nuts!)` },
    { qty: 2, item: `M${params.boltSize} × ${cradleDeckLenMm} mm Stainless Hex Bolts + 2× M${params.boltSize} Hex Nuts (Slotted Motor Cradle Deck Anchors into support-free 48° vaulted underside anti-rotation nut bay)` },
    { qty: 2, item: `M${params.boltSize} × ${strapBoltLenMm} mm Stainless Hex Bolts + 2× M${params.boltSize} Hex Nuts (Motor Top Clamp Strap Bolts into centered side-load cradle nut pockets)` },
    ...(params.includeBeltCover ? [{ qty: 3, item: `M${params.boltSize} × ${beltCoverBoltLenMm} mm Stainless Hex Bolts + 3× M${params.boltSize} Hex Nuts (3-Point Bolted Belt Safety Cover into flush spine captive-nut pockets)` }] : []),
    ...(params.includeElectronicsBay
      ? [
          ...(kin.rearAccessoryRail?.enabled
            ? [
                { qty: 4, item: `M4 × 12 mm Stainless Hex Bolts + 4× M4 Hex Nuts (4-Point Moment Lock for 22d_psu_dovetail_mount.stl onto 22a_psu_backpack_housing.stl front firewall — rock-solid 50 mm vertical PSU grip!)` },
                { qty: 2, item: `M4 × 12 mm Stainless Hex Bolts + 2× M4 Hex Nuts (23d_pwm_dovetail_mount.stl onto 23a_pwm_control_pod.stl inner wall for independent Station 2 slide-off)` },
                { qty: 2, item: `M4 × 14 mm Stainless Hex Bolts + 2× M4 Hex Nuts (Optional lower DC-bay joiner bolts tying 23a & 22a if desired)` }
              ]
            : [
                { qty: 2, item: `M4 × 20 mm Stainless Hex Bolts + 2× M4 Hex Nuts (22d_dock_base_tie_bracket.stl clamping onto 01_water_sump_base's 2 EXISTING rear foot bores — zero sump re-print!)` },
                { qty: 2, item: `M4 × 16 mm Stainless Hex Bolts + 2× M4 Hex Nuts (22d_dock_base_tie_bracket.stl floor lock inside 22a_psu_backpack_housing.stl)` },
                { qty: 3, item: `M4 × 14 mm Stainless Hex Bolts + 3× M4 Hex Nuts (3-Point Triangulated Interlock joining 23a_pwm_control_pod.stl onto 22a_psu_backpack_housing.stl: 2× lower DC-bay X-bolts + 1× upper firewall ear Y-bolt)` }
              ]),
          { qty: 6, item: `M4 × 14 mm Stainless Hex Bolts + 6× M4 Hex Nuts (22b_psu_rear_service_cover.stl ventilated rear cover into 22a captive nut bosses)` },
          ...(params.acEntryStyle === 'cord-clamp' ? [{ qty: 2, item: `M4 × 14 mm Stainless Hex Bolts + 2× M4 Hex Nuts (22c_ac_cord_strain_clamp.stl AC mains cord strain-relief saddle inside 22b)` }] : []),
          { qty: 4, item: `M4 × 12 mm Stainless Hex Bolts + 4× M4 Hex Nuts (23b_pwm_side_cover.stl ventilated right side cover into 23a)` },
          { qty: 2, item: `M4 × 12 mm Stainless Hex Bolts + 2× M4 Hex Nuts (23c_speed_dial_faceplate.stl 45° safety-yellow speed control bezel into 23a — unified with M4×12 fastener pool!)` }
        ]
      : []),
    { qty: 0, item: `Zero O-Ring Needed — 13_sump_drain_plug.stl printed in TPU 95A HF features dual Ø10.44 mm interference sealing ribs + a tall dry-hand pull stem rising +16 mm ABOVE the waterline, draining out the anti-wick front-left pour spout! Plus 4× snap-in 20_anti_slip_foot.stl TPU feet on the same plate.` }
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
    `  Lateral Blade Centering:  4-Layer Lock — ${pinchQty}× radially aligned 624ZZ pinch bearings (${kin.pinchLow.tiltDeg.toFixed(1)}° lower / ${Math.abs(kin.pinchHigh.tiltDeg).toFixed(1)}° upper tangent-tracking, ${m.unsupportedBladeSpanMm.toFixed(0)} mm free span) + ${kin.vGuideStations.length}× support-free TPU V-groove guard rollers (${params.vGuideRadialGap.toFixed(2)} mm gap) + dual curved low-friction U-channel belt guide rails (${Math.round(kin.beltGuideRails.lower.spanDeg + kin.beltGuideRails.upper.spanDeg)}° continuous containment) + zero-clearance insert`,
    `  Primary C-Drive Belt:     Flipped GT2-${kin.nominalPrimaryBeltMm}mm (${kin.primaryBeltPitch} mm pitch, blade slit on TOOTHED exterior!) — fits ${Math.round(m.primaryBeltMinMm)}–${Math.round(m.primaryBeltMaxMm)} mm (now ${Math.round(m.primaryBeltLengthMm)} mm); ${m.primaryDriveWrapDeg.toFixed(0)}° CCW wrap (~${m.primaryDriveEngagedTeeth}/${m.primaryDriveTeeth}T engaged on exterior P_drive!) + 8× smooth flanged interior idlers (P1–P8)`,
    `  Secondary Motor GT2:      ${params.motorPulleyTeeth}T -> ${params.drivenPulleyTeeth}T (${kin.gearRatio.toFixed(2)}:1, ${kin.secondaryBelt.beltAngleDeg.toFixed(1)}° lowered drive), GT2-${kin.motorBeltLengthMm}mm nominal — fits ${Math.round(m.gt2BeltTotalMinMm)}–${Math.round(m.gt2BeltTotalMaxMm)} mm (${Math.round(m.gt2BeltKnobMinMm)}–${Math.round(m.gt2BeltKnobMaxMm)} mm tool-free knob + ±${kin.gt2Tensioner.motorSlotTravel} mm motor slots; ${m.gt2MotorWrapDeg.toFixed(0)}° pinion wrap)`,
    `  Motor Dry Elevation:      +${m.motorAboveWaterMm.toFixed(1)} mm motor-bottom ABOVE water level + full 360° wet-zone splash containment (zero-bolt slot-in/slide-down Full-Inside-C shroud 06 + sloped rear sump-return ramp + full-width 4 mm sump curbs + anti-scratch waffle-grid worktable!)`,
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
    '  * Supports:               ZERO SUPPORTS ON ANY PART IN THE ENTIRE RING SAW (100% support-free, including both halves of the split anti-tip base: 01_water_sump_base.stl with its extended front piers & twin 45° rear dovetails, and 01b_rear_chassis_base.stl with its 2-stage <=44° self-closing female glue slots & 43° vaulted underside motor-bolt access bay!).',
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
    '  0. BOND TWO-PIECE ANTI-TIP BASE: Dry-fit 01b_rear_chassis_base.stl straight DOWN (-Z) onto the twin 45° vertical dovetail glue tenons on the rear of monolithic waterproof 01_water_sump_base.stl until both halves sit dead-flush on a flat surface (Z=0). Apply PETG-safe 2-part epoxy, SCIGRIP 16, or medium CA glue across the twin dovetail cheeks and flat bulkhead seam, slide 01b straight down until fully seated, wipe squeeze-out along the rear sump-return ramp, and let cure (water bath stays 100% seamless & unbroken with ZERO glue touching water!).',
    '  1. Press 2× bearings into 03_cframe_drive_spine.stl and 1× outboard bearing into 03b_cframe_left_bridge.stl (P_drive), 1× bearing into each of the 8 smooth flanged belt idler pulleys (09a..09h: P1–P8), 1× 624ZZ into each of the 4 support-free TPU V-groove guard rollers (17a..17d), and 1× 624ZZ into 12c_gt2_tensioner_idler.stl.',
    '  2. Assemble BOTH adjustable tensioners into 03_cframe_drive_spine.stl:',
    '       a) Primary C-Belt Tensioner (P5): Drop an M5×60 hex bolt head into the side T-pocket of 04_upper_tensioner_block.stl (stud pointing UP), slide the block into the upper arch slot from the +X side guiding the stud through the top bridge, add an M5 washer, press an M5 hex nut into the tall enclosed ABS 05_tensioner_knob.stl, and spin the knob onto the stud (turn CW to pull P5 UP — stud stays 100% hidden inside the grip across normal tension!).',
    `       b) Secondary GT2 Belt Tensioner: Drop an M5 hex nut into the deep nut pocket above the rear GT2 slot from the -X side, press an M5×${gt2LeadBoltLenMm} hex bolt head into slim 12b_gt2_tensioner_knob.stl and thread it down from the top, slide 12a_gt2_tensioner_block.stl flush into the spine's 2.3 mm -X recessed pocket, and mount 12d_gt2_idler_spacer.stl + 12c_gt2_tensioner_idler.stl (with 624ZZ) on the +X belt side with an M4 hex bolt + Nyloc nut (turn top knob CW to press idler DOWN into the GT2 belt!).`,
    '  3. Mount the 775 DC motor + 20T aluminum GT2 pulley onto the high-and-dry rear flange of 03_cframe_drive_spine.stl using 2× low-profile M4×10 button-head screws in the ±3 mm coarse adjustment slots. (Wire DC polarity so the front diamond blade span cuts DOWNWARD into the worktable!)',
    '  4. Slide the horizontally-printed ABS-GF 08e_main_drive_shaft.stl (flat D-face downward, zero filing needed!) through the 3 bearings (2× spine + 1× snap-fit outboard on 03b), stacking 07_primary_belt_drive_pulley.stl + 07b_drive_pulley_left_spacer.stl on the blade side and 08b_driven_pulley_spacer.stl + 08_driven_gt2_pulley.stl on the dry right side. Lock BOTH ends with the twin 08c/08d locking collars (M3 hex nut + M3×8 set screw indexing directly into the molded D-flat lock dimples — zero axial walk, zero CA glue!). Slip the GT2 secondary belt over 20T -> 60T -> under 12c idler, slide the motor coarsely if needed, then turn 12b_gt2_tensioner_knob.stl clockwise until taut.',
    kin.useIdlerBushing
      ? `  5. Insert M${Math.round(idlerDia)}×${idlerBoltLenMm} hex bolts from the +X captive hex pockets of 03_cframe_drive_spine.stl and stack all 8 smooth belt idlers (P1–P4, P5 on 04_upper_tensioner_block.stl, P6, and rear omega-wrap idlers P7 & P8) with stepped Ø${params.bearingID}→M${Math.round(idlerDia)} bushings (10a_*) + left spacers (10b_*), drive left spacer (07b), 4× support-free V-guide rollers (17a..d + 18a..h spacers), and the two main L-channel belt guide rails (19a, 19c) from the open -X side.`
      : `  5. Insert M${Math.round(idlerDia)}×${idlerBoltLenMm} hex bolts from the +X captive hex pockets of 03_cframe_drive_spine.stl and stack all 8 smooth belt idlers (P1–P8) with right/left inner-race spacers, drive left spacer (07b), 4× support-free V-guide rollers (17a..d + 18a..h), and the two main L-channel belt guide rails (19a, 19c) from the open -X side.`,
    '  6. Back off 05_tensioner_knob.stl so P5 drops down, press 19a and 19c onto 03_cframe_drive_spine\'s 4 curved arc registration keys so they stay locked in place, slip the FLIPPED 1140 mm GT2 primary belt (toothed+slitted face OUTWARD toward blade & P_drive; smooth back INWARD on all 8 smooth idlers!) onto its single-pass path inside the curved L-channel belt guide rails (inner blade arc P1 -> 19a rail -> P4 -> 19c rail -> P6; outer return P6 -> P5 -> P7 -> around exterior toothed P_drive ~205° CCW omega wrap -> P8 -> P3 -> P2 -> P1), nest the diamond ring blade into the center slit, and snap the two left cheek caps (19b, 19d) onto the continuous curved step-lap tongues of 19a and 19c.',
    '  7. Slide 03b_cframe_left_bridge.stl onto the protruding M4×30 bolts and drive shaft from -X, zip all Nyloc nuts tight using a standard 7 mm socket in the Ø14 mm socket pockets (all +X bolt heads are held captive automatically!), and tension the C-belt via 05_tensioner_knob.stl. Drop 3× standard M4 hex nuts straight DOWN from the top deck into the 3 captive anti-rotation nut drop slots in 01b_rear_chassis_base.stl, then drop the entire assembled C-frame straight DOWN into the 34 mm deep rear mortise slots (with its bottom belly simultaneously seating into 01_water_sump_base\'s 7.5 mm sump floor cradle rails under P2!). Insert the 3× horizontal M4 cross-bolts from the right exterior wall of 01b_rear_chassis_base straight through the mortise walls and C-frame tenons into the captive nuts and tighten. Drop 11_motor_rear_cradle.stl straight down onto the raised 45° rear-deck V-rail (low-CG upright print, zero supports!), drop 2× M4×20 bolts down from the top, start 2× M4 hex/Nyloc nuts onto the protruding shanks from the open 43° vaulted underside bay (the 7.65 mm vaulted ceiling automatically locks the nuts anti-rotation as you tighten from above!), slide 2× M4 hex nuts into the cradle\'s outer-Y pockets, and clamp 11b_motor_clamp_strap.stl with 2× M4×20 bolts!',
    '  8. Mount 2× 624ZZ pinch bearings onto 14_under_table_pinch_bridge.stl, drop the bridge flush into the sump top-rim saddle notches, and slide the right slotted bearing to ~0.1 mm clearance from the blade face before tightening.',
    `  9. Attach 06_full_splash_shroud.stl with ZERO tools and ZERO bolts: hold it 6 mm high, push straight RIGHT (+X) over all ${kin.splashGuardBolts.length} integral 45° mushroom bayonet pins on 03_cframe_drive_spine.stl, and slide straight DOWN (-Z) 6 mm until it wedge-seals flush (0.15 mm) along the entire 270° perimeter & rear motor shield and its rear boot seats inside the catch curb! Snap tapered 12_upper_belt_cover.stl onto the spine's 3 matching 45° locating sockets and bolt via its 3 corner bosses; and install the adjustable upper stabilizer (15a + 15b + 15c).`,
    ` 10. Push the 4× snap-in TPU 20_anti_slip_foot.stl feet into the underside base sockets (2× forward anti-tip feet on 01_water_sump_base + 2× rear feet on 01b_rear_chassis_base!) and push the tall dry-hand TPU 13_sump_drain_plug.stl into the front-left Ø10.0 mm drain port (sump floor slopes gently toward the drain!). To install the ${kin.tableDepthMm.toFixed(0)} mm deep (${(kin.tableFrontReachMm / 10).toFixed(1)} cm forward-reach) 02_removable_worktable.stl, tilt the front slightly up, slide its twin 45° underside rear locking tongues back into the twin 45° undercut catch slots in the left & right sump wings until seated, then push the front straight down so it seats solidly onto the front sump rim and twin front anti-tip support piers. Drop 16_worktable_throat_insert.stl into the 45° seat, slide 24_side_control_pod.stl straight DOWN onto Station 1 (front-right vertical 45° dovetail rail) if desired, fill to the molded interior sump fill ledge, spin by hand, and test at low RPM!`,
    ...(params.includeElectronicsBay
      ? [
          ' 11. INDEPENDENT SLIDE-ON DRY POWER & PWM SPEED BAY (3-Station Universal 45° Vertical Dovetail System!):',
          '       a) Slide the 4× TPU 20b_dock_tpu_foot_*.stl dovetail pads into the underside tracks of 22a_psu_backpack_housing.stl and 23a_pwm_control_pod.stl. Keep all 4 round sump TPU feet installed on 01_water_sump_base & 01b_rear_chassis_base (every foot sits dead-level at Z=-3.0 mm!).',
          '       b) Bolt 22d_psu_dovetail_mount.stl onto the front wall of 22a_psu_backpack_housing.stl (4× M4×12) and slide the PSU backpack independently straight DOWN onto Station 3 (the elongated rear back-wall 45° dovetail rail on 01b_rear_chassis_base!). Bolt 23d_pwm_dovetail_mount.stl onto the inner left wall of 23a_pwm_control_pod.stl (2× M4×12) and slide the PWM speed bay independently straight DOWN onto Station 2 (the rear-right 45° dovetail rail on 01_water_sump_base!)—either module can be installed or lifted off separately in 1 second!',
          '       c) CRITICAL — BEFORE POWERING ON: Verify the Henxlco 24V 10A PSU\'s recessed side selector switch is pushed to 110V (visible through 22a\'s left 110V window!). Seat the PSU vertically in 22a (solid metal backplate toward saw, perforated mesh toward rear, screw terminals DOWN at Z=42 mm so L/N/GND sit inside the isolated LEFT AC chamber and -V/+V sit in the RIGHT DC chamber!).',
          params.acEntryStyle === 'iec-c14-switched'
            ? '       d) Snap the switched & fused IEC C14 inlet into 22b_psu_rear_service_cover.stl\'s left AC panel cutout, crimp insulated spade terminals to 16AWG L/N/GND leads, and land them securely on the PSU\'s L, N, and GND (earth) terminals behind the AC/DC isolation barrier.'
            : '       d) Feed a grounded 3-prong 16AWG/18AWG AC power cord through 22b_psu_rear_service_cover.stl\'s left-rear cord port, clamp its outer jacket tightly under 22c_ac_cord_strain_clamp.stl (2× M4×14), and wire Live (Black) -> L, Neutral (White) -> N, Earth Ground (Green) -> GND behind the AC/DC isolation barrier.',
          '       e) Route 16AWG Red (+24V) & Black (-24V) leads from PSU +V / -V through the enclosed right bulkhead tunnel into 23a_pwm_control_pod.stl. Splice the RioRand\'s included inline 30A blade fuse holder onto the +24V wire and snap it into the lower front fuse caddy. Slide the RioRand PWM module vertically into 23a (perforated green cover facing right +X, terminals facing front -Y, Run/Stop/Brake slide switch at TOP-FRONT), wire P+ (fused +24V), P- (-24V), and route M+/M- out the rear-top grommet notch along 22a\'s front zip-tie clips up to the 775 DC motor (swap M+/M- if blade spins upward instead of downward at the front cut!).',
          '       f) Detach the RioRand\'s 15 cm B100K rotary potentiometer, mount its threaded bushing through the Ø7.5 mm bore of yellow 23c_speed_dial_faceplate.stl with its washer/nut/knob, plug its 3-pin cable into the RioRand PCB, bolt on 23c (2× M4×12), 23b_pwm_side_cover.stl (4× M4×12), and 22b_psu_rear_service_cover.stl (6× M4×14). ALWAYS plug into a GFCI-protected bench outlet and set the RioRand Run/Stop/Brake switch to STOP (or switch off main AC power) when not cutting!'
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
