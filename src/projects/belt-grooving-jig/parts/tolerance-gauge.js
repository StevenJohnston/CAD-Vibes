/**
 * Quick-Print 2-Board Calibration Kit for the Mastercraft GT2 Belt Grooving Jig (~12 min total!):
 *   - Board 1 (`gauge_mastercraft_thread_finder.stl`):
 *       4-in-1 Mastercraft / Dremel Nose-Shroud Thread Finder! Unscrew the little nose shroud
 *       from your 10-year-old Mastercraft AC rotary tool and test-thread it straight into all 4
 *       labeled rings (`M17.5×1.5`, `M18×1.5`, `M19×2.0`, `3/4"-12`) to lock in a glove-tight fit!
 *   - Board 2 (`gauge_belt_and_clevis.stl`):
 *       3 tight GT2 belt glide slots (`+0.12 / +0.22 / +0.35 mm`) + 2 stepped clevis post sockets
 *       to dial zero-bow belt gliding & snug bridge fit before printing the full jig!
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeRoundedRect2D,
  makeRect2D
} from '../../../cad/geom2d.js';
import { addStackedZLayers } from '../../../cad/primitives.js';
import { addInternalThreadWall } from '../../../cad/threads.js';
import { buildStencilTextLoops } from '../../../cad/stencil-text.js';
import { createPart } from '../../../cad/part-contract.js';

export function buildBeltGroovingToleranceGauge(params, L) {
  const beltW = params.beltWidth;
  const noseClr = params.noseThreadClearance;

  // =========================================================================
  // BOARD 1: 4-in-1 Mastercraft / Dremel Nose-Shroud Thread Finder (~10 min!)
  //   4 full internally-threaded test collars on one flat block:
  //     1. M17.5 × 1.5  (Older Compact Mastercraft)
  //     2. M18.0 × 1.5  (Most Common Corded Mastercraft)
  //     3. M19.0 × 2.0  (Metric Clone Mastercraft)
  //     4. 3/4"-12      (19.05 × 2.12 — Dremel Standard)
  // =========================================================================
  const b1Mb = new ManifoldMeshBuilder();
  const b1W = 114.0;
  const b1D = 38.0;
  const b1H = 9.5;
  const b1Outer = makeRoundedRect2D(0, 0, b1W, b1D, 4.0, 6);

  const threadSpecs = [
    { label: 'M17.5', cx: -41.0, dia: 17.5, pitch: 1.50 },
    { label: 'M18',   cx: -14.0, dia: 18.0, pitch: 1.50 },
    { label: 'M19',   cx: +14.0, dia: 19.0, pitch: 2.00 },
    { label: '3/4',   cx: +41.0, dia: 19.05, pitch: 2.12 }
  ];

  const botThreadLoops = [];
  const topThreadLoops = [];
  const labelLoops = [];

  for (const ts of threadSpecs) {
    const ti = addInternalThreadWall(b1Mb, {
      cx: ts.cx,
      cy: 4.0,
      zLow: 0,
      zHigh: b1H,
      majorR: ts.dia * 0.5,
      pitch: ts.pitch,
      threadDepth: Math.min(0.56, ts.pitch * 0.33),
      clearance: noseClr,
      chamferZ: 0.55,
      segments: 40
    });
    botThreadLoops.push(ti.botLoop);
    topThreadLoops.push(ti.topLoop);
    const loops = buildStencilTextLoops(ts.label, ts.cx, -12.2, 2.2, 4.0, 0.50, 0.42) || [];
    labelLoops.push(...loops);
  }

  // Emit solid block around the 4 internal thread walls + engraved labels on top face!
  b1Mb.addTriangulatedZ(b1Outer, botThreadLoops, 0, false);
  b1Mb.addWallLoop(b1Outer, 0, b1H, false);
  b1Mb.addTriangulatedZ(b1Outer, [...topThreadLoops, ...labelLoops], b1H, true);
  // Close engraved text pockets cleanly (0.65 mm deep)
  const zTxtFloor = b1H - 0.65;
  for (const lp of labelLoops) {
    b1Mb.addWallLoop(lp, zTxtFloor, b1H, true);
    b1Mb.addTriangulatedZ(lp, [], zTxtFloor, true);
  }
  b1Mb.ensureOutwardWinding();

  const board1 = createPart({
    id: 'gauge_mastercraft_thread_finder',
    name: 'Board 1: 4-in-1 Mastercraft / Dremel Nose Thread Finder (M17.5 / M18 / M19 / 3/4"-12)',
    category: 'calibration',
    filename: 'calibration_board1_mastercraft_thread_finder.stl',
    mesh: b1Mb,
    printable: true,
    qty: 1,
    color: 0x10b981,
    roughness: 0.38,
    metalness: 0.10,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    printOrientationNote: 'Print flat on Z=0 at 0.16 mm layers (~10 min, ZERO supports!). Unscrew your Mastercraft nose shroud and test-thread it into all 4 labeled rings to pick your exact Nose Thread Preset!'
  });

  // =========================================================================
  // BOARD 2: Tight GT2 Belt Channel Glide & Clevis Fit Gauge (~8 min!)
  // =========================================================================
  const b2Mb = new ManifoldMeshBuilder();
  const b2W = 94.0;
  const b2D = 36.0;
  const b2H = 6.0;
  const b2Outer = makeRoundedRect2D(0, 0, b2W, b2D, 3.5, 6);

  const beltExtras = [0.12, 0.22, 0.36];
  const beltSlotXs = [-32.0, -18.0, -4.0];
  const beltSlots = beltExtras.map((ex, i) =>
    makeRoundedRect2D(beltSlotXs[i], 3.5, beltW + ex, 18.0, 0.6, 4)
  );

  // Two stepped clevis slip-fit test sockets on right half (matches 12 × 19 mm base post!)
  const clrSteps = [Math.max(0.08, params.dovetailClearance - 0.04), params.dovetailClearance + 0.04];
  const postSockA = makeRect2D(16.0, 3.5, 12.0 + clrSteps[0] * 2, 19.0 + clrSteps[0] * 2);
  const postSockB = makeRect2D(34.0, 3.5, 12.0 + clrSteps[1] * 2, 19.0 + clrSteps[1] * 2);

  const b2Label = `GT2 ${beltW.toFixed(0)}  CLR ${params.beltTrackClearance.toFixed(2)}`;
  const b2Text = buildStencilTextLoops(b2Label, 0, -11.5, 2.2, 3.8, 0.50, 0.44) || [];

  addStackedZLayers(b2Mb, [
    { zLow: 0, zHigh: b2H - 0.65, outer: b2Outer, holes: [...beltSlots, postSockA, postSockB] },
    { zLow: b2H - 0.65, zHigh: b2H, outer: b2Outer, holes: [...beltSlots, postSockA, postSockB, ...b2Text] }
  ]);
  b2Mb.ensureOutwardWinding();

  const board2 = createPart({
    id: 'gauge_belt_and_clevis',
    name: `Board 2: Tight GT2 Belt Glide (${(beltW + 0.12).toFixed(2)}/${(beltW + 0.22).toFixed(2)}/${(beltW + 0.36).toFixed(2)} mm) & Clevis Fit`,
    category: 'calibration',
    filename: `calibration_board2_belt_glide_${beltW.toFixed(0)}mm.stl`,
    mesh: b2Mb,
    printable: true,
    qty: 1,
    color: 0xf59e0b,
    roughness: 0.40,
    metalness: 0.10,
    assemblyTransform: { position: [0, 48.0, 0], rotation: [0, 0, 0] },
    printOrientationNote: 'Print flat on Z=0 (~8 min, ZERO supports). Pull your GT2 belt through the 3 left slots (+0.12 / +0.22 / +0.36 mm) to pick a tight, zero-slop glide fit!'
  });

  return {
    parts: [board1, board2],
    primaryPart: board1,
    steps: beltExtras,
    summary: `Board 1: M17.5 / M18 / M19 / 3/4"-12 Nose Thread Finder • Board 2: GT2 slots ${(beltW + 0.12).toFixed(2)} / ${(beltW + 0.22).toFixed(2)} / ${(beltW + 0.36).toFixed(2)} mm`
  };
}
