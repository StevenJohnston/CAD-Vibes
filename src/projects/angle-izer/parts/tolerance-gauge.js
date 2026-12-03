/**
 * Fast ~20-Minute Thread & T-Slot Calibration Gauge for the 100% Printable Angle-izer.
 *
 * Includes ALL 3 verification pieces in one ready-to-slice calibration plate STL:
 *   1. 3-Step Internal Thread Clearance Bar (Tight / Nominal / Loose: -0.08 / 0 / +0.08 mm)
 *      labeled with crisp zero-island stencil markers ('T', 'N', 'L' + nominal clearance).
 *   2. Exact-Thickness 45° Beveled T-Slot Rail Sample so you can test T-bolt slide,
 *      anti-rotation lock, and flush underside seating on a flat tabletop.
 *   3. 1x Full-Spec Companion Printable T-Bolt (matching your selected Lay-Flat or Vertical preset).
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  makeRoundedRect2D,
  makeSlot2D
} from '../../../cad/geom2d.js';
import {
  buildStencilTextLoops,
  addEngravedStencilPockets
} from '../../../cad/stencil-text.js';
import { addInternalThreadWall } from '../../../cad/threads.js';
import { createPart } from '../../../cad/part-contract.js';
import { computeArmSlotProfile, addTSlotChannelWalls } from './ruler-arms.js';
import { buildAngleizerBoltMesh, computeFastenerSpec } from './fasteners.js';

export function buildAngleizerToleranceGauge(params) {
  const spec = computeFastenerSpec(params);
  const slotProf = computeArmSlotProfile(params);

  const steps = [-0.08, 0.0, 0.08];
  const stepLabels = ['T', 'N', 'L'];
  const nominalClr = params.threadClearance;
  const testClearances = steps.map(d => Math.max(0.10, Number((nominalClr + d).toFixed(2))));

  const mb = new ManifoldMeshBuilder();

  // Compute exact non-overlapping parametric positions for all 3 calibration pieces
  const boreSpacing = Math.max(25.0, params.threadDia + 14.0);
  const blockW = boreSpacing * 2.0 + params.threadDia + 18.0;
  const blockD = Math.max(36.0, params.threadDia + 24.0);
  const blockH = Math.max(9.6, Math.min(11.5, params.knobHeight - 1.5));

  const sampleLen = Math.max(58.0, params.armWidth + params.boltHeadLength + 8.0);
  const boltRes = buildAngleizerBoltMesh(params);
  const boltBB = boltRes.mesh.getBounds();

  const partGap = 8.0;
  const blockCX = 0.0;
  const blockCY = 0.0;

  // Place T-slot rail sample cleanly to the right (+X) of the thread block
  const rightColW = Math.max(sampleLen, boltBB.sizeX);
  const rightColCX = blockW * 0.5 + partGap + rightColW * 0.5;
  const rightColTotalY = slotProf.W + partGap + boltBB.sizeY;
  const sampleCY = rightColTotalY * 0.5 - slotProf.W * 0.5;
  const boltCY = -rightColTotalY * 0.5 + boltBB.sizeY * 0.5;

  // =========================================================================
  // 1. 3-Step Internal Thread Clearance Test Block
  // =========================================================================
  {
    const boreY = blockCY + 4.0;

    const outerPoly = makeRoundedRect2D(blockCX, blockCY, blockW, blockD, 4.5, 6);
    const botHoles = [];
    const topHoles = [];
    const engraveLoops = [];

    for (let i = 0; i < 3; i++) {
      const bx = blockCX + (i - 1) * boreSpacing;
      const th = addInternalThreadWall(mb, {
        cx: bx,
        cy: boreY,
        zLow: 0,
        zHigh: blockH,
        majorR: spec.majorR,
        pitch: spec.pitch,
        threadDepth: spec.threadDepth,
        clearance: testClearances[i],
        chamferZ: 0.75,
        segments: 36
      });
      botHoles.push(th.botLoop);
      topHoles.push(th.topLoop);

      // Stencil label below each bore: e.g., "T16", "N24", "L32" (hundredths mm)
      const tag = `${stepLabels[i]}${Math.round(testClearances[i] * 100)}`;
      const labelY = blockCY - blockD * 0.5 + 6.5;
      const tLoops = buildStencilTextLoops(tag, bx, labelY, 3.6, 5.4, 0.72, 0.65, 0, false);
      for (let k = 0; k < tLoops.length; k++) engraveLoops.push(tLoops[k]);
    }

    mb.addTriangulatedZ(outerPoly, botHoles, 0, false);
    mb.addWallLoop(outerPoly, 0, blockH, false);
    mb.addTriangulatedZ(outerPoly, [...topHoles, ...engraveLoops], blockH, true);
    if (engraveLoops.length > 0) {
      addEngravedStencilPockets(mb, engraveLoops, blockH, 0.65, true);
    }
  }

  // =========================================================================
  // 2. Exact-Thickness T-Slot Rail Sample (Reverse-Chamfer / Flat-90° / Legacy 45°)
  // =========================================================================
  {
    const sampleCX = rightColCX;
    const { isUpsideDownPrint, H, W, slotW, lipW, channelW } = slotProf;
    const halfC = Math.max(10.0, (sampleLen - W) * 0.5);
    const arcSegs = 12;

    const outerPoly = makeSlot2D(sampleCX - halfC, sampleCY, sampleCX + halfC, sampleCY, W, 14);
    const channelLoop = makeSlot2D(sampleCX - halfC, sampleCY, sampleCX + halfC, sampleCY, channelW, arcSegs);
    const lipLoop = makeSlot2D(sampleCX - halfC, sampleCY, sampleCX + halfC, sampleCY, lipW, arcSegs);
    const slotLoop = makeSlot2D(sampleCX - halfC, sampleCY, sampleCX + halfC, sampleCY, slotW, arcSegs);

    if (isUpsideDownPrint) {
      mb.addTriangulatedZ(outerPoly, [slotLoop], 0, false);
      mb.addWallLoop(outerPoly, 0, H, false);
      addTSlotChannelWalls(mb, slotProf, slotLoop, lipLoop, channelLoop);
      mb.addTriangulatedZ(outerPoly, [channelLoop], H, true);
    } else {
      mb.addTriangulatedZ(outerPoly, [channelLoop], 0, false);
      mb.addWallLoop(outerPoly, 0, H, false);
      addTSlotChannelWalls(mb, slotProf, slotLoop, lipLoop, channelLoop);
      mb.addTriangulatedZ(outerPoly, [slotLoop], H, true);
    }
  }

  // =========================================================================
  // 3. Companion Full-Spec Printable T-Bolt (placed cleanly at +X, -Y)
  // =========================================================================
  {
    const boltCX = rightColCX;
    mb.appendTransformed(
      boltRes.mesh,
      boltCX - 0.5 * (boltBB.minX + boltBB.maxX),
      boltCY - 0.5 * (boltBB.minY + boltBB.maxY),
      -boltBB.minZ
    );
  }

  mb.shiftToBedOrigin(true);

  const orientTag = spec.layFlat ? 'Lay-Flat' : 'Vertical';
  const slotTag = slotProf.isReverseChamfer
    ? `Reverse-Chamfer ${slotProf.rampAngleDeg}°`
    : (slotProf.isFlat90 ? 'Flat 90°' : '45° Bevel');
  const primaryPart = createPart({
    id: 'angleizer_tolerance_gauge',
    name: `M${params.threadDia.toFixed(0)}×${params.threadPitch.toFixed(1)} Thread & ${slotTag} T-Slot Gauge (${orientTag})`,
    category: 'calibration',
    filename: `calibration_gauge_angleizer_m${params.threadDia.toFixed(0)}_${params.tSlotStyle}_${params.boltOrientation}.stl`,
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0xf59e0b,
    roughness: 0.4,
    metalness: 0.1,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    printOrientationNote: `Print flat on Z=0 (~20 min in PLA Tough+, 0.16 mm layers, 4 walls, ZERO supports). Spin the prolonged anti-spin bolt into T (${testClearances[0].toFixed(2)}), N (${testClearances[1].toFixed(2)}), and L (${testClearances[2].toFixed(2)} mm) bores and slide the prolonged T-head + key lug into the ${slotTag.toLowerCase()} rail sample to verify zero-spin flush seating!`
  });

  return {
    parts: [primaryPart],
    primaryPart,
    steps,
    summary: `M${params.threadDia.toFixed(0)}×${params.threadPitch.toFixed(1)} thread bores: T=${testClearances[0].toFixed(2)} / N=${testClearances[1].toFixed(2)} / L=${testClearances[2].toFixed(2)} mm + ${slotTag} T-slot sample + companion prolonged ${orientTag.toLowerCase()} bolt`
  };
}
