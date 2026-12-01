/**
 * 100% 3D-Printable Angle-izer Fasteners (Z-up mm, Zero Metal Hardware):
 *   1. Flush 45° Tapered Carriage T-Bolt (Lay-Flat Bi-Flat max-strength OR Vertical 360° smooth)
 *   2. Ergonomic 6-Lobe Star-Knob Thumb Nut with integrated wide clamping flange & internal FDM threads
 *   3. Optional Flat-Printed Textured Friction Clamping Washers
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import { addTube } from '../../../cad/primitives.js';
import { buildCarriageTBolt, buildThreadedStarKnob } from '../../../cad/threads.js';
import { computeArmSlotProfile } from './ruler-arms.js';

/**
 * Computes exact fastener geometry and Z-stackup metrics so the T-bolt head recesses
 * cleanly flush inside the Bottom Arm's underside T-channel and the Star-Knob clamps
 * cleanly across two stacked arms (+ optional washer).
 */
export function computeFastenerSpec(params) {
  const slotProf = computeArmSlotProfile(params);
  const { H, channelW, zBevelBot, zBevelTop } = slotProf;

  const majorR = params.threadDia * 0.5;
  const pitch = params.threadPitch;
  const threadDepth = pitch * 0.35; // Exact ~45° support-free FDM flanks
  const minorR = Math.max(1.5, majorR - threadDepth);
  const layFlat = params.boltOrientation !== 'vertical';

  // Flush underside recess margin so bolt head never scratches glass/wood/tile
  const zSeat = 0.25;
  const headW = Math.max(params.threadDia + 2.2, channelW - Math.max(0.45, params.slotClearance * 1.6));
  const headFlatH = Math.max(0.85, zBevelBot - zSeat);
  const headTotalH = Math.max(headFlatH + 0.8, zBevelTop - zSeat);

  // Smooth unthreaded pivot neck extends through the upper wall of the bottom arm
  const neckLen = Math.max(1.2, H - zBevelTop + 0.4);
  const washerH = params.includeFrictionWashers ? 1.4 : 0.0;

  const zNutBase = H * 2.0 + washerH;
  const zNutTop = zNutBase + params.knobHeight;
  const tipChamfH = Math.min(1.1, threadDepth + 0.2);

  // Bolt tip finishes neatly ~0.5 mm recessed inside the chamfered top of the star-knob
  const targetTipZ = zNutTop - 0.5;
  const threadStartLocalZ = headTotalH + neckLen;
  const threadLen = Math.max(pitch * 2.5, (targetTipZ - zSeat) - threadStartLocalZ - tipChamfH);

  // For lay-flat bi-flat bolts, flatHalfY leaves ~46-48° printable overhangs and ~255° engaged thread arc
  const flatHalfY = Math.max(3.2, Number((minorR - 0.55).toFixed(2)));
  const headL = layFlat ? flatHalfY * 2.0 : Math.max(params.threadDia + 3.0, headW * 0.92);

  const knobOuterR = params.knobDia * 0.5;
  const knobFlangeR = Math.min(knobOuterR - 0.6, Math.max(majorR + 6.5, slotProf.slotW * 0.5 + 6.2));

  return {
    slotProf,
    majorR,
    minorR,
    pitch,
    threadDepth,
    layFlat,
    flatHalfY,
    zSeat,
    headW,
    headL,
    headFlatH,
    headTotalH,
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
    headFlatH: spec.headFlatH,
    headTotalH: spec.headTotalH,
    neckLen: spec.neckLen,
    threadLen: spec.threadLen,
    layFlat: spec.layFlat,
    flatHalfY: spec.flatHalfY,
    segments: 36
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
