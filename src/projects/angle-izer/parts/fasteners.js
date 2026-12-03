/**
 * 100% 3D-Printable Angle-izer Fasteners (Z-up mm, Zero Metal Hardware):
 *   1. Flush Prolonged Carriage T-Bolt with integrated upper through-slot anti-rotation key lug
 *      (Flat 90° zero-wedge shelf OR Legacy 45° bevel; Lay-Flat Bi-Flat OR Vertical 360°)
 *   2. Ergonomic 6-Lobe Star-Knob Thumb Nut with integrated wide clamping flange & internal FDM threads
 *   3. Optional Flat-Printed Textured Friction Clamping Washers
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import { addTube } from '../../../cad/primitives.js';
import { buildCarriageTBolt, buildThreadedStarKnob } from '../../../cad/threads.js';
import { computeArmSlotProfile } from './ruler-arms.js';

/**
 * Computes exact fastener geometry and Z-stackup metrics so the prolonged T-bolt head recesses
 * cleanly flush inside the Bottom Arm's underside T-channel, the upper key lug locks inside
 * the Bottom Arm's vertical through-slot (staying clear of the crossing Top Arm), and the
 * Star-Knob clamps cleanly across two stacked arms (+ optional washer).
 */
export function computeFastenerSpec(params) {
  const slotProf = computeArmSlotProfile(params);
  const {
    style,
    isReverseChamfer,
    isFlat90,
    H,
    lipW,
    channelW,
    rampRun,
    chamferDrop,
    zInner,
    zBevelBot,
    zBevelTop
  } = slotProf;

  const majorR = params.threadDia * 0.5;
  const pitch = params.threadPitch;
  const threadDepth = pitch * 0.35; // Exact ~45° support-free FDM flanks
  const minorR = Math.max(1.5, majorR - threadDepth);
  const layFlat = params.boltOrientation !== 'vertical';

  // Flush underside recess margin so bolt head never scratches glass/wood/tile
  const zSeat = 0.25;
  const headW = Math.max(params.threadDia + 2.2, channelW - Math.max(0.45, params.slotClearance * 1.6));
  const headHalfX = headW * 0.5;

  let headFlatH;
  let headTotalH;
  let troughZ = 1.35;
  let troughHalfX = Math.max(majorR + 0.25, lipW * 0.5 - 0.15);
  const wingTipFlat = 0.30;
  let keyBaseLocalZ;

  if (isReverseChamfer) {
    // Exact slope-matched reverse-chamfer claw wings: parallel ~0.07 mm sliding clearance
    // that pulls both ruler rails INWARD toward each other as soon as the nut tightens!
    const slope = chamferDrop / Math.max(0.5, rampRun);
    const xWingPeak = Math.max(troughHalfX + 0.30, headHalfX - wingTipFlat);
    troughZ = Math.max(0.95, Number((zInner - zSeat - 0.15).toFixed(2)));
    const wingTopLocalZ = Number((troughZ + slope * (xWingPeak - troughHalfX)).toFixed(2));
    headFlatH = troughZ;
    headTotalH = Math.max(troughZ + 0.45, wingTopLocalZ);
    keyBaseLocalZ = troughZ;
  } else if (isFlat90) {
    headFlatH = Math.max(1.2, zBevelBot - zSeat - 0.08);
    headTotalH = Math.max(headFlatH + 0.08, zBevelTop - zSeat);
    keyBaseLocalZ = headTotalH;
  } else {
    headFlatH = Math.max(0.85, zBevelBot - zSeat);
    headTotalH = Math.max(headFlatH + 0.8, zBevelTop - zSeat);
    keyBaseLocalZ = headTotalH;
  }

  // Upper vertical through-slot anti-rotation key lug stops 0.50 mm below the crossing Top Arm (z = H)
  const keyTopLocalZ = Math.max(keyBaseLocalZ, (H - 0.50) - zSeat);
  const keyLugLen = Math.max(0.0, keyTopLocalZ - keyBaseLocalZ);
  const keyTransitionH = keyLugLen > 0.25 ? 0.20 : 0.0;

  // Smooth round unthreaded pivot neck clears the Bottom/Top arm interface (z = H) for 360° pivoting
  const neckEndLocalZ = (H + 0.40) - zSeat;
  const neckLen = Math.max(0.55, neckEndLocalZ - (keyBaseLocalZ + keyLugLen + keyTransitionH));
  const washerH = params.includeFrictionWashers ? 1.4 : 0.0;

  const zNutBase = H * 2.0 + washerH;
  const zNutTop = zNutBase + params.knobHeight;
  const tipChamfH = Math.min(1.1, threadDepth + 0.2);

  // Bolt tip finishes neatly ~0.5 mm recessed inside the chamfered top of the star-knob
  const targetTipZ = zNutTop - 0.5;
  const threadStartLocalZ = keyBaseLocalZ + keyLugLen + keyTransitionH + neckLen;
  const threadLen = Math.max(pitch * 2.5, (targetTipZ - zSeat) - threadStartLocalZ - tipChamfH);

  // Adjustable prolonged rectangular anti-spin head length (prints straight up in +Z_print when layFlat!)
  const flatHalfY = Math.max(3.2, Number((minorR - 0.55).toFixed(2)));
  const minHeadL = layFlat ? Number((flatHalfY * 2.0 + 1.0).toFixed(2)) : Math.max(10.0, params.threadDia + 0.8);
  const headL = Math.max(minHeadL, Number(params.boltHeadLength || 22.0));
  const headTailExt = layFlat ? Math.max(1.0, Number((headL - flatHalfY * 2.0).toFixed(2))) : 0;

  const knobOuterR = params.knobDia * 0.5;
  const knobFlangeR = Math.min(knobOuterR - 0.6, Math.max(majorR + 6.5, slotProf.slotW * 0.5 + 6.2));

  return {
    slotProf,
    headShoulderStyle: style,
    isReverseChamfer,
    isFlat90,
    majorR,
    minorR,
    pitch,
    threadDepth,
    layFlat,
    flatHalfY,
    headTailExt,
    zSeat,
    headW,
    headL,
    headFlatH,
    headTotalH,
    troughZ,
    troughHalfX,
    wingTipFlat,
    keyLugLen,
    neckLen,
    threadLen,
    washerH,
    zNutBase,
    zNutTop,
    knobOuterR,
    knobFlangeR
  };
}

/**
 * Builds the printable Carriage T-Bolt mesh (pre-oriented flat on Z=0).
 */
export function buildAngleizerBoltMesh(params) {
  const spec = computeFastenerSpec(params);
  const res = buildCarriageTBolt({
    majorR: spec.majorR,
    pitch: spec.pitch,
    threadDepth: spec.threadDepth,
    headW: spec.headW,
    headL: spec.headL,
    headTailExt: spec.headTailExt,
    headFlatH: spec.headFlatH,
    headTotalH: spec.headTotalH,
    headShoulderStyle: spec.headShoulderStyle,
    troughZ: spec.troughZ,
    troughHalfX: spec.troughHalfX,
    wingTipFlat: spec.wingTipFlat,
    keyLugLen: spec.keyLugLen,
    neckLen: spec.neckLen,
    threadLen: spec.threadLen,
    layFlat: spec.layFlat,
    flatHalfY: spec.flatHalfY,
    segments: 48
  });
  return { ...res, spec };
}

/**
 * Builds the printable Ergonomic 6-Lobe Star-Knob Thumb Nut mesh (flange flat on Z=0).
 */
export function buildAngleizerKnobMesh(params) {
  const spec = computeFastenerSpec(params);
  const mesh = buildThreadedStarKnob({
    outerR: spec.knobOuterR,
    lobeCount: 6,
    lobeDepth: Math.min(2.1, Math.max(1.4, spec.knobOuterR * 0.12)),
    flangeR: spec.knobFlangeR,
    flangeH: 2.4,
    totalH: params.knobHeight,
    majorR: spec.majorR,
    pitch: spec.pitch,
    threadDepth: spec.threadDepth,
    clearance: params.threadClearance,
    segments: 36
  });
  return { mesh, spec };
}

/**
 * Builds an optional flat-printed Textured Friction Clamping Washer (flat on Z=0).
 */
export function buildFrictionWasherMesh(params) {
  const spec = computeFastenerSpec(params);
  const mb = new ManifoldMeshBuilder();
  const outerR = Math.min(params.armWidth * 0.44, spec.knobFlangeR + 0.5);
  const innerR = spec.majorR + params.slotClearance + 0.15;
  addTube(mb, 0, 0, 0, Math.max(1.2, spec.washerH || 1.4), outerR, innerR, 42, 0.25, 0.2);
  return { mesh: mb, spec, outerR, innerR };
}
