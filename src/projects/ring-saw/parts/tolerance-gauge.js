/**
 * Modular Multi-Step 3D-Printer Tolerance Calibration Board Suite.
 *
 * Seven independent, standalone, support-free calibration boards (each exported as its own
 * watertight STL flat on Z=0). Every board provides multi-step tolerance sweeps (never single-size
 * test pieces) and is designed to be reusable across general mechanical 3D prints while mapping
 * directly to the Ring Saw parts it calibrates:
 *
 *   Board 1: Main Bearing & Shaft Bore Gauge (5-step outer-race pockets + 5-step shaft bores)
 *   Board 2: Metric Bolt & Hex-Nut Tolerance Matrix (M3–M6 × 5 stepped bore & hex-nut clearances)
 *   Board 3: Sliding Fit Channels & Peg-in-Hole Gauge (5 channels + 5 Ø8 bores + Dual Test Key)
 *   Board 4: Small Bearing (624ZZ) & Male Axle Bushing Pin Gauge (5 female pockets + 5 male posts)
 *   Board 5: Thin Walls & Precision Slot / Kerf Gauge (6 standing ribs + 6 through-slots)
 *   Board 6: Bridges, Overhangs & Horiz. Bore Droop Gauge (5 horiz. M4 bores + 3 bridges + 4 overhangs)
 *   Board 7: Belt (GT2), Thin-Wall V-Tire & Motor Shaft Gauge (5 shaft bores + 3 GT2 pulleys + 3 V-tires)
 *   Board 8: Printable Mock Diamond Ring Blade (dry-fit check before mounting real blade)
 *   Board 9: Bearing Snap-Fit Retention Lip Gauge (5× main bearing + 5× 624ZZ thin-rim snap cups)
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeCircle2D,
  makeHex2D,
  makeRect2D,
  makeGt2PulleyRing2D
} from '../../../cad/geom2d.js';
import {
  addStackedZLayers,
  addGroovedPulley,
  addRevolveProfile,
  addLoftRingWall,
  computeSnapLipMetrics
} from '../../../cad/primitives.js';
import {
  buildStencilTextLoops,
  addEngravedStencilPockets
} from '../../../cad/stencil-text.js';
import { createPart } from '../../../cad/part-contract.js';
import { buildRingSawTestSections } from './test-sections.js';

/**
 * Helper: Chamfered-nose calibration board outer contour.
 * Larger chamfer on the -X nose visually marks the tightest / smallest end.
 */
function makeChamferedBoardPoly(xMin, xMax, yMin, yMax, noseChamfer = 4.5, tailChamfer = 2.0) {
  return ensureCCW2D([
    { x: xMin + noseChamfer, y: yMin },
    { x: xMax - tailChamfer, y: yMin },
    { x: xMax, y: yMin + tailChamfer },
    { x: xMax, y: yMax - tailChamfer },
    { x: xMax - tailChamfer, y: yMax },
    { x: xMin + noseChamfer, y: yMax },
    { x: xMin, y: yMax - noseChamfer },
    { x: xMin, y: yMin + noseChamfer }
  ]);
}

/**
 * BOARD 1: Main Bearing Press-Fit & Shaft Bore Calibration Gauge.
 * Top row: 5 stepped female bearing outer-race sockets (+0.04 → +0.22 mm radial).
 * Bottom row: 5 stepped shaft bores (+0.04 → +0.26 mm radial off active bearingID).
 */
function buildBoard1MainBearing(params) {
  const bearingOD = params.bearingOD;
  const bearingID = params.bearingID;
  const bearingW = params.bearingWidth;
  const bearingSteps = [0.04, 0.08, 0.12, 0.16, 0.22];
  const shaftSteps = [0.04, 0.08, 0.12, 0.18, 0.26];

  const blockH = Math.max(8.5, bearingW + 2.2);
  const pocketDepth = Math.min(bearingW + 0.3, blockH - 1.8);
  const zPocketFloor = blockH - pocketDepth;
  const engraveDepth = 0.8;
  const zEngraveFloor = blockH - engraveDepth;

  const pitchX = Math.max(28.0, bearingOD + 7.5);
  const halfSpanX = pitchX * 2 + bearingOD * 0.5 + 8.5;
  const xMin = -halfSpanX;
  const xMax = halfSpanX;

  const bearingRowY = 12.0;
  const bearingTextY = bearingRowY - bearingOD * 0.5 - 4.4;
  const shaftRowY = bearingTextY - (bearingID * 0.5 + 7.2);
  const shaftTextY = shaftRowY - (bearingID * 0.5 + 4.4);
  const yMax = bearingRowY + bearingOD * 0.5 + 6.0;
  const yMin = shaftTextY - 4.8;

  const outerPoly = makeChamferedBoardPoly(xMin, xMax, yMin, yMax, 4.5, 2.0);
  const xs = bearingSteps.map((_, i) => (i - 2) * pitchX);

  const pushOutR = Math.max(3.2, bearingOD * 0.5 - 2.8);
  const layer0Holes = [];
  const layer1Holes = [];
  const layer2Holes = [];

  for (let i = 0; i < 5; i++) {
    const cx = xs[i];

    // Top row: stepped bearing outer-race pocket + bottom push-out relief bore
    const bTol = bearingSteps[i];
    const seatR = bearingOD * 0.5 + bTol;
    const reliefPoly = makeCircle2D(cx, bearingRowY, pushOutR, 32);
    const seatPoly = makeCircle2D(cx, bearingRowY, seatR, 48);

    layer0Holes.push(reliefPoly);
    layer1Holes.push(seatPoly);
    layer2Holes.push(seatPoly);

    const bLabel = bTol.toFixed(2).slice(1);
    const bLoops = buildStencilTextLoops(bLabel, cx, bearingTextY, 2.8, 4.2, 0.68, 0.60);
    for (let k = 0; k < bLoops.length; k++) layer2Holes.push(bLoops[k]);

    // Bottom row: 5 stepped shaft through-bores for active bearingID
    const sTol = shaftSteps[i];
    const shaftPoly = makeCircle2D(cx, shaftRowY, bearingID * 0.5 + sTol, 36);
    layer0Holes.push(shaftPoly);
    layer1Holes.push(shaftPoly);
    layer2Holes.push(shaftPoly);

    const sLabel = sTol.toFixed(2).slice(1);
    const sLoops = buildStencilTextLoops(sLabel, cx, shaftTextY, 2.4, 3.5, 0.58, 0.52);
    for (let k = 0; k < sLoops.length; k++) layer2Holes.push(sLoops[k]);
  }

  const mb = new ManifoldMeshBuilder();
  addStackedZLayers(mb, [
    { zLow: 0, zHigh: zPocketFloor, outer: outerPoly, holes: layer0Holes },
    { zLow: zPocketFloor, zHigh: zEngraveFloor, outer: outerPoly, holes: layer1Holes },
    { zLow: zEngraveFloor, zHigh: blockH, outer: outerPoly, holes: layer2Holes }
  ]);
  mb.ensureOutwardWinding();
  mb.shiftToBedOrigin(true);

  return createPart({
    id: 'gauge_board_bearing',
    name: `Board 1: Main Bearing & Shaft Bore Gauge (${params.bearingName})`,
    category: 'calibration',
    filename: `calibration_01_bearing_fit_${params.bearingName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.stl`,
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0xf59e0b,
    roughness: 0.38,
    metalness: 0.12,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: `Print flat on Z=0 (0.20 mm layers, 4 walls, zero supports). Top row sweeps ${params.bearingName} (Ø${bearingOD} mm) press-fit pockets from +0.04 to +0.22 mm radial; bottom row sweeps Ø${bearingID} mm shaft through-bores from +0.04 to +0.26 mm radial to dial in Bearing Press-Fit Clearance.`,
    meta: {
      boardNumber: 1,
      boardLabel: '1 · Bearings',
      boardSummary: `${params.bearingName} (Ø${bearingOD} mm) sockets (+0.04 → +0.22 mm) + Ø${bearingID} mm shaft bores (+0.04 → +0.26 mm)`,
      calibratesDesc: `Dials in Bearing Press-Fit Clearance for large main bearings (${params.bearingName}) and Ø${bearingID} mm drive shaft bores.`,
      relatedParts: [
        { id: 'cframe_drive_spine', label: '03 · C-Frame Drive Spine', why: 'Dual rear drive bearing housing pockets' },
        { id: 'belt_idler_p1', label: '09a–e · Belt Idler Pulleys', why: '5× main bearing press-fit pockets (P1–P6)' },
        { id: 'primary_belt_drive_pulley', label: '07 · Primary Drive Pulley', why: `Ø${bearingID} mm main drive-shaft bore fit` },
        { id: 'driven_gt2_pulley', label: '08 · 60T Driven GT2 Pulley', why: `Ø${bearingID} mm driven pulley shaft bore fit` }
      ]
    }
  });
}

/**
 * BOARD 2: Universal Metric Bolt & Captive Hex-Nut Tolerance Matrix (M3, M4, M5, M6 × 5 Steps).
 * True 20-position tolerance gauge: every hole pairs a stepped bolt through-bore on the bottom
 * (+0.08 → +0.36 mm radial) with a stepped captive hex-nut trap on top (AF +0.15 → +0.55 mm).
 */
function buildBoard2MetricHardware() {
  const rows = [
    { tag: 'M3', d: 3.0, hexAF: 5.5, y: 23.5 },
    { tag: 'M4', d: 4.0, hexAF: 7.0, y: 9.5 },
    { tag: 'M5', d: 5.0, hexAF: 8.0, y: -6.0 },
    { tag: 'M6', d: 6.0, hexAF: 10.0, y: -23.0 }
  ];

  const boreSteps = [0.08, 0.14, 0.20, 0.28, 0.36]; // radial bolt bore clearance (mm)
  const hexSteps = [0.15, 0.25, 0.35, 0.45, 0.55];  // across-flats nut trap clearance (mm)
  const colXs = [-40, -20, 0, 20, 40];
  const labelColX = -56.5;

  const topHeaderY = 33.0;
  const botFooterY = -34.0;

  const blockH = 8.0;
  const zHexStep = 3.8;
  const zEngrave = blockH - 0.8;

  const outerPoly = makeChamferedBoardPoly(-65.0, 52.0, -39.5, 38.5, 4.5, 2.0);
  const layer0Holes = [];
  const layer1Holes = [];
  const layer2Holes = [];

  // Top & bottom column headers showing bolt bore tolerance (top) & hex-nut AF tolerance (bottom)
  for (let c = 0; c < 5; c++) {
    const cx = colXs[c];
    const bTag = boreSteps[c].toFixed(2).slice(1);
    const bLoops = buildStencilTextLoops(bTag, cx, topHeaderY, 2.4, 3.5, 0.58, 0.50);
    for (let k = 0; k < bLoops.length; k++) layer2Holes.push(bLoops[k]);

    const hTag = hexSteps[c].toFixed(2).slice(1);
    const hLoops = buildStencilTextLoops(hTag, cx, botFooterY, 2.4, 3.5, 0.58, 0.50);
    for (let k = 0; k < hLoops.length; k++) layer2Holes.push(hLoops[k]);
  }

  // Row markers (M3, M4, M5, M6) + 4×5 matrix of stepped bolt bores & captive hex-nut traps
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const rLoops = buildStencilTextLoops(row.tag, labelColX, row.y, 2.6, 3.8, 0.62, 0.55);
    for (let k = 0; k < rLoops.length; k++) layer2Holes.push(rLoops[k]);

    for (let c = 0; c < 5; c++) {
      const cx = colXs[c];
      const borePoly = makeCircle2D(cx, row.y, row.d * 0.5 + boreSteps[c], 32);
      const hexPoly = makeHex2D(cx, row.y, row.hexAF + hexSteps[c]);
      layer0Holes.push(borePoly);
      layer1Holes.push(hexPoly);
      layer2Holes.push(hexPoly);
    }
  }

  const mb = new ManifoldMeshBuilder();
  addStackedZLayers(mb, [
    { zLow: 0, zHigh: zHexStep, outer: outerPoly, holes: layer0Holes },
    { zLow: zHexStep, zHigh: zEngrave, outer: outerPoly, holes: layer1Holes },
    { zLow: zEngrave, zHigh: blockH, outer: outerPoly, holes: layer2Holes }
  ]);
  mb.ensureOutwardWinding();
  mb.shiftToBedOrigin(true);

  return createPart({
    id: 'gauge_board_metric_hardware',
    name: 'Board 2: Metric Bolt & Hex-Nut Tolerance Matrix (M3–M6 × 5 Steps)',
    category: 'calibration',
    filename: 'calibration_02_metric_bolt_hex_matrix.stl',
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0x38bdf8,
    roughness: 0.38,
    metalness: 0.12,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: 'Universal 20-hole M3–M6 tolerance matrix (flat on Z=0, zero supports). Top numbers = bolt through-bore radial clearance (+0.08 → +0.36 mm); bottom numbers = captive hex-nut across-flats clearance (+0.15 → +0.55 mm) from chamfered nose (tightest) to right (loosest).',
    meta: {
      boardNumber: 2,
      boardLabel: '2 · Bolt/Hex',
      boardSummary: '4×5 matrix (M3–M6): bolt bores (+0.08 → +0.36 mm radial) & captive hex-nut traps (AF +0.15 → +0.55 mm)',
      calibratesDesc: 'Dials in Bolt Clearance and captive M4/M5 hex-nut press-fit across all chassis joints, knobs, and guide brackets.',
      relatedParts: [
        { id: 'cframe_drive_spine', label: '03 · C-Frame Drive Spine', why: 'Captive hex-nut pockets, idler mounts & motor slots' },
        { id: 'tensioner_knob', label: '05 · Primary Tensioner Knob', why: 'Captive M5 hex-nut pocket inside knob' },
        { id: 'gt2_tensioner_knob', label: '12b · GT2 Tensioner Knob', why: 'Captive M5 hex bolt-head socket inside knob' },
        { id: 'under_table_pinch_bridge', label: '14 · Under-Table Pinch Bridge', why: 'M4 pinch-bearing bores & anti-spin hex traps' },
        { id: 'stabilizer_lock_knob', label: '15c · Stabilizer Lock Knob', why: 'M4 lock-knob captive hex pocket' },
        { id: 'upper_splash_hood', label: '06 · Front Splash Guard', why: 'M4 through-bolt mounting holes' }
      ]
    }
  });
}

/**
 * BOARD 3: Sliding Fit Channels & Peg-in-Hole Gauge (with Companion Dual-End Test Key).
 * 5 stepped open-front rectangular channels (+0.10 → +0.35 mm/side) + 5 stepped Ø8 bores
 * (+0.05 → +0.30 mm radial) tested with a precision 12.0 mm bar / Ø8.0 mm peg key.
 */
function buildBoard3SlidingFit() {
  const slideSteps = [0.10, 0.15, 0.20, 0.25, 0.35];
  const pegSteps = [0.05, 0.10, 0.15, 0.22, 0.30];
  const nomBarW = 12.0;
  const nomPegD = 8.0;
  const pitchX = 23.0;
  const xs = slideSteps.map((_, i) => (i - 2) * pitchX);

  const xMin = -62.0;
  const xMax = 62.0;
  const yMin = -22.5;
  const yMax = 27.0;
  const slotFloorY = 10.0;
  const boardH = 7.5;
  const zEngrave = boardH - 0.8;

  const outerPts = [
    { x: xMin + 4.5, y: yMin },
    { x: xMax - 2.0, y: yMin },
    { x: xMax, y: yMin + 2.0 },
    { x: xMax, y: yMax - 2.0 },
    { x: xMax - 2.0, y: yMax }
  ];
  for (let i = slideSteps.length - 1; i >= 0; i--) {
    const cx = xs[i];
    const halfW = nomBarW * 0.5 + slideSteps[i];
    outerPts.push({ x: cx + halfW, y: yMax });
    outerPts.push({ x: cx + halfW, y: slotFloorY });
    outerPts.push({ x: cx - halfW, y: slotFloorY });
    outerPts.push({ x: cx - halfW, y: yMax });
  }
  outerPts.push({ x: xMin + 4.5, y: yMax });
  outerPts.push({ x: xMin, y: yMax - 4.5 });
  outerPts.push({ x: xMin, y: yMin + 4.5 });

  const outerPoly = ensureCCW2D(outerPts);
  const pegRowY = -9.5;
  const boreHoles = [];
  const engraveLoops = [];

  for (let i = 0; i < slideSteps.length; i++) {
    const cx = xs[i];
    const sLabel = slideSteps[i].toFixed(2).slice(1);
    const sLoops = buildStencilTextLoops(sLabel, cx, 4.0, 2.7, 4.0, 0.65, 0.55);
    for (let k = 0; k < sLoops.length; k++) engraveLoops.push(sLoops[k]);

    const boreR = nomPegD * 0.5 + pegSteps[i];
    boreHoles.push(makeCircle2D(cx, pegRowY, boreR, 36));

    const pLabel = pegSteps[i].toFixed(2).slice(1);
    const pLoops = buildStencilTextLoops(pLabel, cx, -18.0, 2.4, 3.4, 0.58, 0.50);
    for (let k = 0; k < pLoops.length; k++) engraveLoops.push(pLoops[k]);
  }

  const mb = new ManifoldMeshBuilder();
  addStackedZLayers(mb, [
    { zLow: 0, zHigh: zEngrave, outer: outerPoly, holes: boreHoles },
    { zLow: zEngrave, zHigh: boardH, outer: outerPoly, holes: [...boreHoles, ...engraveLoops] }
  ]);

  // Companion Dual-End Test Key (exact 12.00 mm sliding tongue + standing Ø8.00 mm peg)
  const keyCY = -38.5;
  const keyH = 6.5;
  const pegTopZ = 15.5;
  const halfT = nomBarW * 0.5;
  const halfG = 9.0;
  const keyOuter = ensureCCW2D([
    { x: -29.0, y: keyCY - halfT + 0.8 },
    { x: -28.2, y: keyCY - halfT },
    { x: 2.0, y: keyCY - halfT },
    { x: 4.0, y: keyCY - halfG },
    { x: 24.0, y: keyCY - halfG },
    { x: 26.0, y: keyCY - halfG + 2.0 },
    { x: 26.0, y: keyCY + halfG - 2.0 },
    { x: 24.0, y: keyCY + halfG },
    { x: 4.0, y: keyCY + halfG },
    { x: 2.0, y: keyCY + halfT },
    { x: -28.2, y: keyCY + halfT },
    { x: -29.0, y: keyCY + halfT - 0.8 }
  ]);

  const pegCX = 15.0;
  const pegOuter = makeCircle2D(pegCX, keyCY, nomPegD * 0.5, 40);
  const keyLabelLoops = buildStencilTextLoops('12', -13.0, keyCY, 2.8, 4.2, 0.65, 0.55);

  const keyMb = new ManifoldMeshBuilder();
  keyMb.addTriangulatedZ(keyOuter, [], 0, false);
  keyMb.addWallLoop(keyOuter, 0, keyH, false);
  keyMb.addTriangulatedZ(keyOuter, [pegOuter, ...keyLabelLoops], keyH, true);
  addEngravedStencilPockets(keyMb, keyLabelLoops, keyH, 0.65, true);
  keyMb.addWallLoop(pegOuter, keyH, pegTopZ, false);
  keyMb.addTriangulatedZ(pegOuter, [], pegTopZ, true);

  mb.appendTransformed(keyMb, 0, 0, 0);
  mb.ensureOutwardWinding();
  mb.shiftToBedOrigin(true);

  return createPart({
    id: 'gauge_board_sliding_fit',
    name: 'Board 3: Sliding Fit Channels & Peg-in-Hole Gauge (w/ Test Key)',
    category: 'calibration',
    filename: 'calibration_03_sliding_fit_and_peg.stl',
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0x10b981,
    roughness: 0.38,
    metalness: 0.12,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: 'Print flat on Z=0 (~15 min, zero supports). Slide the companion 12.0 mm key tongue into the 5 channels (+0.10 → +0.35 mm/side) to dial in Sliding Fit Clearance, and test the Ø8.0 mm peg in the 5 bottom bores (+0.05 → +0.30 mm radial).',
    meta: {
      boardNumber: 3,
      boardLabel: '3 · Sliding Fit',
      boardSummary: '5 sliding channels (+0.10 → +0.35 mm/side) + 5 Ø8 peg bores (+0.05 → +0.30 mm) + companion dual-end test key',
      calibratesDesc: 'Dials in Sliding Fit Clearance for linear tensioner tracks, pull-out worktable rails, snap-in throat insert, and press-fit plugs.',
      relatedParts: [
        { id: 'upper_tensioner_block', label: '04 · Primary Tensioner Block', why: '36 mm linear sliding fit inside C-frame tower' },
        { id: 'gt2_tensioner_block', label: '12a · GT2 Tensioner Block', why: 'Rear GT2 tensioner sliding channel clearance' },
        { id: 'removable_worktable', label: '02 · Removable Worktable', why: 'Pull-out worktable rail clearance over sump rim' },
        { id: 'worktable_throat_insert', label: '16 · Worktable Throat Insert', why: 'Snap-in underside pocket clearance' },
        { id: 'upper_stabilizer_clamp', label: '15a · Upper Stabilizer Clamp', why: 'Vertical anti-rotation slide track on spine' },
        { id: 'sump_drain_plug', label: '13 · Sump Drain Plug', why: 'Circular press-fit plug-in-bore clearance' }
      ]
    }
  });
}

/**
 * BOARD 4: Small Bearing (624ZZ) Press-Fit & Male Printed Axle Bushing Pin Gauge.
 * Top row: 5 stepped female press-fit sockets for 624ZZ (Ø13 × 5 mm: +0.04 → +0.22 mm radial).
 * Bottom row: 5 stepped standing male hollow axle-bushing pins (-0.04 → -0.22 mm radial off bearingID).
 */
function buildBoard4MiniBearingsAndPins(params) {
  const seat624OD = 13.0;
  const seatSteps = [0.04, 0.08, 0.12, 0.16, 0.22];
  const pinNomDia = params.bearingID >= 6.0 ? params.bearingID : 8.0;
  const pinUndersizes = [0.04, 0.08, 0.12, 0.16, 0.22];
  const xs = [-44, -22, 0, 22, 44];

  const bearingRowY = 12.5;
  const pinRowY = -11.5;
  const baseH = 6.8;
  const pocketDepth = 5.0;
  const zPocket = baseH - pocketDepth;
  const pinH = 8.0;
  const pinTopZ = baseH + pinH;

  const outerPoly = makeChamferedBoardPoly(-58.0, 58.0, -28.5, 29.0, 4.5, 2.0);
  const reliefPolys = [];
  const seatPolys = [];
  const pinOuterPolys = [];
  const pinBorePolys = [];
  const engraveLoops = [];

  const pinBoltBoreR = Math.min(pinNomDia * 0.5 - 1.35, 2.0 + params.boltClearance);

  for (let i = 0; i < 5; i++) {
    const cx = xs[i];

    // Top row: 5 stepped 624ZZ (Ø13 mm) female bearing sockets
    const sTol = seatSteps[i];
    const seatR = seat624OD * 0.5 + sTol;
    const reliefR = 4.4;
    reliefPolys.push(makeCircle2D(cx, bearingRowY, reliefR, 28));
    seatPolys.push(makeCircle2D(cx, bearingRowY, seatR, 40));

    const sTag = sTol.toFixed(2).slice(1);
    const sLoops = buildStencilTextLoops(sTag, cx, 23.6, 2.4, 3.5, 0.60, 0.52);
    for (let k = 0; k < sLoops.length; k++) engraveLoops.push(sLoops[k]);

    // Bottom row: 5 stepped standing male bushing pins (OD = pinNomDia - 2*undersize) with central M4 bore
    const pinR = pinNomDia * 0.5 - pinUndersizes[i];
    pinOuterPolys.push(makeCircle2D(cx, pinRowY, pinR, 40));
    pinBorePolys.push(makeCircle2D(cx, pinRowY, pinBoltBoreR, 28));

    const pTag = `-${String(Math.round(pinUndersizes[i] * 100)).padStart(2, '0')}`;
    const pLoops = buildStencilTextLoops(pTag, cx, -23.0, 2.4, 3.5, 0.60, 0.52);
    for (let k = 0; k < pLoops.length; k++) engraveLoops.push(pLoops[k]);
  }

  // Center spine divider title (clearly separates female 624ZZ row and male pin row)
  const titleLoops = buildStencilTextLoops('624ZZ  PINS', 0, 0.5, 2.4, 3.2, 0.58, 0.60);
  for (let k = 0; k < titleLoops.length; k++) engraveLoops.push(titleLoops[k]);

  const mb = new ManifoldMeshBuilder();

  mb.addTriangulatedZ(outerPoly, [...reliefPolys, ...pinBorePolys], 0, false);
  mb.addWallLoop(outerPoly, 0, baseH, false);

  for (let i = 0; i < 5; i++) {
    mb.addWallLoop(reliefPolys[i], 0, zPocket, true);
    mb.addTriangulatedZ(seatPolys[i], [reliefPolys[i]], zPocket, true);
    mb.addWallLoop(seatPolys[i], zPocket, baseH, true);
  }

  mb.addTriangulatedZ(outerPoly, [...seatPolys, ...pinOuterPolys, ...engraveLoops], baseH, true);
  addEngravedStencilPockets(mb, engraveLoops, baseH, 0.75, true);

  for (let i = 0; i < 5; i++) {
    mb.addWallLoop(pinOuterPolys[i], baseH, pinTopZ, false);
    mb.addWallLoop(pinBorePolys[i], 0, pinTopZ, true);
    mb.addTriangulatedZ(pinOuterPolys[i], [pinBorePolys[i]], pinTopZ, true);
  }

  mb.ensureOutwardWinding();
  mb.shiftToBedOrigin(true);

  return createPart({
    id: 'gauge_board_mini_bearings_pins',
    name: `Board 4: 624ZZ Mini Bearing & Ø${pinNomDia} mm Male Bushing Pin Gauge`,
    category: 'calibration',
    filename: `calibration_04_624zz_and_bushing_pins_${pinNomDia}mm.stl`,
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0xa855f7,
    roughness: 0.38,
    metalness: 0.12,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: `Print flat on Z=0 (zero supports). Top row sweeps 5 stepped 624ZZ (Ø13 mm) female bearing sockets (+0.04 → +0.22 mm radial). Bottom row sweeps 5 standing Ø${pinNomDia} mm hollow male axle-bushing pins (-0.04 → -0.22 mm radial) — drop a steel bearing onto each post to dial in printed plastic axle bushings.`,
    meta: {
      boardNumber: 4,
      boardLabel: '4 · 624 & Pins',
      boardSummary: `5-step 624ZZ (Ø13 mm) sockets (+0.04 → +0.22 mm) + 5-step Ø${pinNomDia} mm standing male bushing pins (-0.04 → -0.22 mm)`,
      calibratesDesc: `Compares small-bore female bearing shrinkage (624ZZ) against outer-perimeter male expansion for printed Ø${pinNomDia}→M4 idler bushings.`,
      relatedParts: [
        { id: 'idler_bushing_1', label: '10a · Printed Idler Bushings', why: `Stepped Ø${pinNomDia}→M4 plastic barrels pressed into steel bearing inner races` },
        { id: 'vguide_roller_1', label: '17a–c · Plastic V-Groove Guides', why: '3× 624ZZ inner blade-guide bearing pockets' },
        { id: 'gt2_tensioner_idler', label: '12c · GT2 Tensioner Idler', why: '624ZZ backside tensioner bearing pocket' },
        { id: 'gt2_idler_spacer', label: '12d · GT2 Idler Spacer', why: 'Inner-race standoff concentricity' }
      ]
    }
  });
}

/**
 * BOARD 5: Precision Slot / Kerf Gauge — Horizontal (XY) vs. Vertical (Z) Orientation.
 * Slots ONLY (zero attached walls!): tests the exact same 6 slot widths (0.8, 1.0, 1.2, 1.6, 2.0, 2.8 mm —
 * spanning every Taurus 3 blade from 0.94 mm Slicer to 1.83 mm Standard/Mega plus 2.7 mm throat kerf)
 * in TWO side-by-side strips so you can compare XY-perimeter shrinkage directly against Z-axis bridge sag:
 *   - Back Strip (XY): 6 flat XY-plane through-slots
 *   - Front Strip (Z): 6 upright Z-axis horizontal bridged slots (rotated +90° around X, flat on Z=0)
 */
function buildBoard5SlotsXYandZ() {
  const slotWidths = [0.8, 1.0, 1.2, 1.6, 2.0, 2.8];
  const xs = [-42, -25, -8, 9, 26, 43];
  const mb = new ManifoldMeshBuilder();

  // 1. Back Strip (+Y): Flat XY-Plane Through-Slots (printed horizontally in XY)
  {
    const xyH = 5.0;
    const xyOuter = makeChamferedBoardPoly(-58.0, 56.0, 4.0, 34.0, 4.5, 2.0);
    const xySlots = [];
    const xyLabels = [];

    for (let i = 0; i < slotWidths.length; i++) {
      const cx = xs[i];
      const sw = slotWidths[i];
      xySlots.push(makeRect2D(cx, 22.0, sw, 15.0));
      const tag = sw < 1.0 ? `.${Math.round(sw * 10)}` : sw.toFixed(1);
      const loops = buildStencilTextLoops(tag, cx, 9.4, 2.4, 3.4, 0.56, 0.48);
      for (let k = 0; k < loops.length; k++) xyLabels.push(loops[k]);
    }
    const xyTagLoops = buildStencilTextLoops('XY', -51.5, 22.0, 2.2, 3.4, 0.54, 0.48);
    for (let k = 0; k < xyTagLoops.length; k++) xyLabels.push(xyTagLoops[k]);

    const xyMb = new ManifoldMeshBuilder();
    addStackedZLayers(xyMb, [
      { zLow: 0, zHigh: xyH - 0.75, outer: xyOuter, holes: xySlots },
      { zLow: xyH - 0.75, zHigh: xyH, outer: xyOuter, holes: [...xySlots, ...xyLabels] }
    ]);
    xyMb.ensureOutwardWinding();
    mb.appendTransformed(xyMb, 0, 0, 0);
  }

  // 2. Front Strip (-Y): Standing Z-Axis Horizontal Slots (tests layer-height + bridge-sag slot accuracy!)
  {
    const depthY = 14.0;
    const wallH = 20.0;
    const engraveD = 0.75;
    // 2D elevation (u = X along bed, v = Z print height): base v=0..wallH
    const zSideOuter = ensureCCW2D([
      { x: -58.0, y: 0.0 },
      { x: 56.0, y: 0.0 },
      { x: 56.0, y: wallH },
      { x: -58.0, y: wallH }
    ]);

    const zSlots = [];
    const zLabels = [];
    for (let i = 0; i < slotWidths.length; i++) {
      const cx = xs[i];
      const sh = slotWidths[i];
      // Horizontal slot: 10.5 mm wide along X, exact `sh` mm tall along Z, centered at Z = 7.0 mm
      zSlots.push(makeRect2D(cx, 7.0, 10.5, sh));
      const tag = sh < 1.0 ? `.${Math.round(sh * 10)}` : sh.toFixed(1);
      const loops = buildStencilTextLoops(tag, cx, 14.8, 2.4, 3.4, 0.56, 0.48);
      for (let k = 0; k < loops.length; k++) zLabels.push(loops[k]);
    }
    const zTagLoops = buildStencilTextLoops('Z', -52.5, 7.0, 2.4, 3.6, 0.58, 0.48);
    for (let k = 0; k < zTagLoops.length; k++) zLabels.push(zTagLoops[k]);

    const zMb = new ManifoldMeshBuilder();
    addStackedZLayers(zMb, [
      { zLow: 0, zHigh: depthY - engraveD, outer: zSideOuter, holes: zSlots },
      { zLow: depthY - engraveD, zHigh: depthY, outer: zSideOuter, holes: [...zSlots, ...zLabels] }
    ]);
    // Rotate +90° around X: v -> +Z (height), z=depthY -> Y=-depthY (front face upright!)
    zMb.rotateX(Math.PI * 0.5);
    zMb.ensureOutwardWinding();
    // Place front strip cleanly at y = -18..-4 (8 mm clear gap in front of XY strip's y = +4)
    const zb = zMb.getBounds();
    mb.appendTransformed(zMb, 0, -4.0 - zb.maxY, -zb.minZ);
  }

  mb.shiftToBedOrigin(true);

  return createPart({
    id: 'gauge_board_walls_slots',
    name: 'Board 5: Precision Slot / Kerf Gauge (XY Horizontal vs. Z Vertical)',
    category: 'calibration',
    filename: 'calibration_05_slots_xy_and_z.stl',
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0xf43f5e,
    roughness: 0.38,
    metalness: 0.12,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: 'Print both strips flat on Z=0 (~12 min, zero supports). Slip your blade, glass, or feeler gauge into the exact same 6 slot widths (0.8 / 1.0 / 1.2 / 1.6 / 2.0 / 2.8 mm) on both the flat XY strip (back) and upright Z-bridged strip (front) to compare horizontal vs. vertical print shrinkage directly!',
    meta: {
      boardNumber: 5,
      boardLabel: '5 · Slots XY/Z',
      boardSummary: '6 slot sizes (0.8 → 2.8 mm) printed in BOTH flat XY orientation (back) & upright Z orientation (front)',
      calibratesDesc: 'Compares XY-plane vs. Z-axis slot shrinkage across every Taurus 3 blade width (0.94–1.83 mm) & worktable kerf (2.7 mm).',
      relatedParts: [
        { id: 'worktable_throat_insert', label: '16 · Worktable Throat Insert', why: 'Narrow zero-clearance diamond blade kerf slot (XY)' },
        { id: 'removable_worktable', label: '02 · Removable Worktable', why: 'Worktable blade entry slot width (XY)' },
        { id: 'upper_stabilizer_foot', label: '15b · Upper Stabilizer Foot', why: 'Blade pinch-bearing slot clearance (XY/Z)' },
        { id: 'cframe_drive_spine', label: '03 · C-Frame Drive Spine', why: 'Tensioner & guide adjustment slots (XY/Z)' },
        { id: 'housing_sump_base', label: '01 · Waterproof Sump Base', why: 'Worktable rail & pinch-bridge saddle notches' }
      ]
    }
  });
}

/**
 * BOARD 6: Bridges, Overhangs & 5-Step Horizontal M4 Bore Droop Gauge (Z-Axis Capability).
 * Built in 2D elevation then rotated +90° around X so it prints flat on Z=0 with ZERO supports:
 *   - Left: 5 stepped horizontal M4 through-bores (+0.08 → +0.36 mm radial) to calibrate Z-axis arch droop
 *   - Middle: 3 stepped unsupported bridges (8, 14, 22 mm spans)
 *   - Right: 4 stepped cantilevered overhangs (35°, 45°, 55°, 65° from vertical)
 */
function buildBoard6BridgesAndOverhangs() {
  const depthY = 16.0;
  const engraveD = 0.75;
  const totalH = 24.0;

  const deg = (d) => (d * Math.PI) / 180;
  const x0 = 121.0;
  const x1 = x0 + 5.0 * Math.tan(deg(35));
  const x2 = x1 + 5.0 * Math.tan(deg(45));
  const x3 = x2 + 5.0 * Math.tan(deg(55));
  const x4 = x3 + 4.0 * Math.tan(deg(65));

  const sideOuter = ensureCCW2D([
    { x: 0, y: 0 },
    { x: x0, y: 0 },
    { x: x0, y: 3.0 },
    { x: x1, y: 8.0 },
    { x: x2, y: 13.0 },
    { x: x3, y: 18.0 },
    { x: x4, y: 22.0 },
    { x: x4, y: totalH },
    { x: 0, y: totalH }
  ]);

  const throughHoles = [];
  const engraveLoops = [];

  // 1. Five Stepped Horizontal M4 Bores (+0.08, +0.14, +0.20, +0.28, +0.36 mm radial)
  const hSteps = [0.08, 0.14, 0.20, 0.28, 0.36];
  const hXs = [7.5, 19.0, 30.5, 42.0, 53.5];
  for (let i = 0; i < hSteps.length; i++) {
    const tol = hSteps[i];
    const bx = hXs[i];
    throughHoles.push(makeCircle2D(bx, 10.5, 2.0 + tol, 36));
    const tag = tol.toFixed(2).slice(1);
    const loops = buildStencilTextLoops(tag, bx, 19.5, 2.0, 3.1, 0.50, 0.42);
    for (let k = 0; k < loops.length; k++) engraveLoops.push(loops[k]);
  }

  // 2. Three Stepped Unsupported Bridge Windows (8, 14, 22 mm spans)
  const bridges = [
    { xStart: 61.0, span: 8.0, tag: '8' },
    { xStart: 74.0, span: 14.0, tag: '14' },
    { xStart: 93.0, span: 22.0, tag: '22' }
  ];
  for (let i = 0; i < bridges.length; i++) {
    const br = bridges[i];
    const cx = br.xStart + br.span * 0.5;
    throughHoles.push(makeRect2D(cx, 8.5, br.span, 11.0));
    const loops = buildStencilTextLoops(br.tag, cx, 19.5, 2.4, 3.4, 0.58, 0.48);
    for (let k = 0; k < loops.length; k++) engraveLoops.push(loops[k]);
  }

  // 3. Overhang angle marker on upper wing
  const ovLoops = buildStencilTextLoops('65', 128.5, 20.6, 2.3, 3.2, 0.55, 0.45);
  for (let k = 0; k < ovLoops.length; k++) engraveLoops.push(ovLoops[k]);

  const mb = new ManifoldMeshBuilder();
  addStackedZLayers(mb, [
    { zLow: 0, zHigh: depthY - engraveD, outer: sideOuter, holes: throughHoles },
    { zLow: depthY - engraveD, zHigh: depthY, outer: sideOuter, holes: [...throughHoles, ...engraveLoops] }
  ]);

  mb.rotateX(Math.PI * 0.5);
  mb.ensureOutwardWinding();
  mb.shiftToBedOrigin(true);

  return createPart({
    id: 'gauge_board_bridges_overhangs',
    name: 'Board 6: Bridges, Overhangs & Horiz. M4 Bore Droop Gauge',
    category: 'calibration',
    filename: 'calibration_06_bridges_overhangs_z_holes.stl',
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0x06b6d4,
    roughness: 0.38,
    metalness: 0.12,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: 'Print upright flat on Z=0 with ZERO supports! Left = 5-step horizontal M4 bores (+0.08 → +0.36 mm radial to dial in Z-axis top-arch droop), Middle = 8 / 14 / 22 mm unsupported bridges, Right = 35° / 45° / 55° / 65° stepped overhang wing.',
    meta: {
      boardNumber: 6,
      boardLabel: '6 · Bridges/Z',
      boardSummary: '5-step horiz. M4 bores (+0.08 → +0.36 mm) + 8 / 14 / 22 mm bridges + 35°–65° overhang wing',
      calibratesDesc: 'Verifies support-free horizontal bolt holes, internal bridged nut/leadscrew channels, and steep curved overhangs.',
      relatedParts: [
        { id: 'cframe_drive_spine', label: '03 · C-Frame Drive Spine', why: 'Bridged M5 leadscrew channels & captive nut windows' },
        { id: 'upper_tensioner_block', label: '04 · Primary Tensioner Block', why: 'Bridged side T-pocket roof for M5 bolt head' },
        { id: 'housing_sump_base', label: '01 · Waterproof Sump Base', why: 'Horizontal drain port & deck overhang geometry' },
        { id: 'upper_splash_hood', label: '06 · Front Splash Guard', why: 'Curved support-free overhang contour' },
        { id: 'motor_rear_cradle', label: '11 · Rear Motor Cradle', why: 'Overhanging motor cradle saddle ribs' }
      ]
    }
  });
}

/**
 * Helper: Watertight 24T Gates 2GT test pulley with configurable inward tooth clearance & 1/2/3 top-flange index dimples.
 */
function buildSteppedGt2TestPulley(boreR, toothClearanceMm, toothDepthMm, dotCount) {
  const teeth = 24;
  const pitch = 2.0;
  const toothDepth = toothDepthMm || 0.95;
  const beltWidth = 6.2;
  const flangeThick = 1.6;
  const pitchR = (teeth * pitch) / (Math.PI * 2);
  const nominalOuterR = pitchR - 0.254;
  const flangeR = nominalOuterR + 2.0;

  const flangePoly = makeCircle2D(0, 0, flangeR, 48);
  const teethPoly = makeGt2PulleyRing2D(0, 0, teeth, pitch, {
    toothDepth,
    toothClearance: toothClearanceMm
  });
  const borePoly = makeCircle2D(0, 0, boreR, 32);

  // Place 1, 2, or 3 tiny circular index dimples cleanly on the top flange ring
  const dimpleRingR = 0.5 * (boreR + flangeR);
  const dimplePolys = [];
  if (flangeR - boreR > 2.8) {
    const dotR = Math.min(0.68, (flangeR - boreR) * 0.19);
    const spread = 0.52; // radians between adjacent index dots
    for (let d = 0; d < dotCount; d++) {
      const a = Math.PI * 0.5 + (d - (dotCount - 1) * 0.5) * spread;
      dimplePolys.push(makeCircle2D(Math.cos(a) * dimpleRingR, Math.sin(a) * dimpleRingR, dotR, 14));
    }
  }

  const z0 = 0;
  const z1 = flangeThick;
  const z2 = z1 + beltWidth;
  const z3 = z2 + flangeThick - 0.65;
  const z4 = z2 + flangeThick;

  const mb = new ManifoldMeshBuilder();
  addStackedZLayers(mb, [
    { zLow: z0, zHigh: z1, outer: flangePoly, holes: [borePoly] },
    { zLow: z1, zHigh: z2, outer: teethPoly, holes: [borePoly] },
    { zLow: z2, zHigh: z3, outer: flangePoly, holes: [borePoly] },
    { zLow: z3, zHigh: z4, outer: flangePoly, holes: [borePoly, ...dimplePolys] }
  ]);
  mb.ensureOutwardWinding();
  return mb;
}

/**
 * BOARD 7: Belt (GT2), Thin-Wall V-Tire & Motor Shaft Tolerance Gauge.
 * Three genuine multi-step drivetrain gauges arranged neatly on one compact calibration plate:
 *   - Top Strip: 5 stepped motor-shaft press-fit bores (+0.02 → +0.22 mm radial off motorShaftOD)
 *   - Middle Row: 3 stepped 24T Gates 2GT tooth-clearance pulleys (0.04 / 0.08 / 0.14 mm inward tooth clearance,
 *     stepped shaft bore +0.04 / +0.10 / +0.18 mm, marked with 1 / 2 / 3 top-flange index dimples)
 *   - Bottom Row: 3 stepped thin-wall 624ZZ V-groove tires (+0.04 / +0.10 / +0.18 mm pocket clearance,
 *     stepped axial heights 5.8 / 6.6 / 7.4 mm so Tight / Nominal / Loose are unmistakable)
 */
function buildBoard7DrivetrainGauge(params) {
  const mb = new ManifoldMeshBuilder();

  // 1. Top Strip: 5-step smooth motor-shaft press-fit gauge
  const shaftSteps = [0.02, 0.06, 0.10, 0.15, 0.22];
  const stripXs = [-34, -17, 0, 17, 34];
  const stripCenterY = 24.5;
  const boreRowY = 27.5;
  const labelRowY = 19.6;
  const stripH = 7.2;
  const stripOuter = makeChamferedBoardPoly(-46.0, 46.0, 15.5, 34.5, 4.0, 2.0);
  const stripBores = [];
  const stripLabels = [];

  for (let i = 0; i < 5; i++) {
    const cx = stripXs[i];
    const tol = shaftSteps[i];
    stripBores.push(makeCircle2D(cx, boreRowY, params.motorShaftOD * 0.5 + tol, 32));
    const tag = tol.toFixed(2).slice(1);
    const loops = buildStencilTextLoops(tag, cx, labelRowY, 2.2, 3.2, 0.54, 0.46);
    for (let k = 0; k < loops.length; k++) stripLabels.push(loops[k]);
  }

  const stripMb = new ManifoldMeshBuilder();
  addStackedZLayers(stripMb, [
    { zLow: 0, zHigh: stripH - 0.75, outer: stripOuter, holes: stripBores },
    { zLow: stripH - 0.75, zHigh: stripH, outer: stripOuter, holes: [...stripBores, ...stripLabels] }
  ]);
  stripMb.ensureOutwardWinding();
  mb.appendTransformed(stripMb, 0, 0, 0);

  // 2. Middle Row (y = -0.5): 3 stepped 24T Gates 2GT tooth-clearance pulleys (1/2/3 top-flange index dots)
  const gt2Configs = [
    { x: -28.0, toothClr: 0.04, boreTol: 0.04, dots: 1 },
    { x: 0.0,   toothClr: 0.08, boreTol: 0.10, dots: 2 },
    { x: 28.0,  toothClr: 0.12, boreTol: 0.18, dots: 3 }
  ];
  for (let i = 0; i < gt2Configs.length; i++) {
    const gc = gt2Configs[i];
    const boreR = Math.min(4.8, params.bearingID * 0.5 + gc.boreTol);
    const pMb = buildSteppedGt2TestPulley(boreR, gc.toothClr, params.gt2ToothDepth, gc.dots);
    mb.appendTransformed(pMb, gc.x, -0.5, 0);
  }

  // 3. Bottom Row (y = -25.0): 3 stepped thin-wall 624ZZ V-groove tires (height-stepped 5.8 / 6.6 / 7.4 mm)
  const tireConfigs = [
    { x: -28.0, tol: 0.04, width: 5.8 },
    { x: 0.0,   tol: 0.10, width: 6.6 },
    { x: 28.0,  tol: 0.18, width: 7.4 }
  ];
  for (let i = 0; i < tireConfigs.length; i++) {
    const tc = tireConfigs[i];
    const seatR = 6.5 + tc.tol;
    const tMb = new ManifoldMeshBuilder();
    addGroovedPulley(tMb, {
      cx: 0,
      cy: 0,
      zBase: 0,
      outerR: seatR + 3.2,
      grooveR: seatR + 1.4,
      width: tc.width,
      flangeThick: 1.1,
      grooveType: 'V',
      boreR: 4.5,
      bearingPocketR: seatR,
      bearingPocketDepth: Math.min(5.1, tc.width - 0.8),
      doubleBearingPocket: false,
      lipChamfer: 0.35,
      segments: 56
    });
    tMb.ensureOutwardWinding();
    mb.appendTransformed(tMb, tc.x, -25.0, 0);
  }

  mb.shiftToBedOrigin(true);

  return createPart({
    id: 'gauge_board_drivetrain_samples',
    name: `Board 7: GT2 Tooth, Thin-Wall V-Tire & Ø${params.motorShaftOD} mm Shaft Gauge`,
    category: 'calibration',
    filename: `calibration_07_gt2_vtire_shaft_gauge.stl`,
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0xeab308,
    roughness: 0.36,
    metalness: 0.14,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: `Print flat on Z=0 (0.16 mm layers, zero supports). Top strip = 5-step Ø${params.motorShaftOD} mm motor-shaft bores (+0.02 → +0.22 mm radial). Middle = 3 stepped 24T Gates 2GT pulleys @ ${params.gt2ToothDepth.toFixed(2)} mm tooth depth (1/2/3 top dots = 0.04 / 0.08 / 0.12 mm GT2 Tooth Clearance & +0.04 / .10 / .18 bore). Bottom = 3 thin-wall 624ZZ V-tires (height 5.8 / 6.6 / 7.4 mm = +0.04 / .10 / .18 mm pocket fit).`,
    meta: {
      boardNumber: 7,
      boardLabel: '7 · GT2/Tire',
      boardSummary: `5-step Ø${params.motorShaftOD} mm shaft strip + 3 stepped 2GT pulleys (${params.gt2ToothDepth.toFixed(2)} mm deep; 1/2/3 dots = 0.04/0.08/0.12 mm) + 3 stepped 624ZZ V-tires`,
      calibratesDesc: 'Dials in GT2 Pulley Tooth Clearance (belt wrap mesh), thin-wall plastic tire stretch over 624ZZ bearings, and smooth motor-shaft press-fits.',
      relatedParts: [
        { id: 'belt_idler_p1', label: '09a–f · Belt Idler Pulleys', why: 'Printed GT2 2 mm toothed C-belt idler groove mesh' },
        { id: 'driven_gt2_pulley', label: '08 · 60T Driven GT2 Pulley', why: 'Printed GT2 2 mm timing belt tooth mesh & backlash' },
        { id: 'vguide_roller_1', label: '17a–c · Plastic V-Groove Guides', why: 'Thin-wall plastic V-tire stretch over 624ZZ bearings' },
        { id: 'gt2_tensioner_idler', label: '12c · GT2 Tensioner Idler', why: 'Thin-wall 624ZZ plastic belt roller fit' },
        { id: 'primary_belt_drive_pulley', label: '07 · Primary Drive Pulley', why: 'Toothed GT2 primary drive gear & shaft press-fit' }
      ]
    }
  });
}

/**
 * BOARD 8: Printable Taurus 3 5.75" (146.05 mm) Mock Diamond Ring Blade.
 * Flat-bed printable dry-fit ring matching your selected blade preset's exact OD, lateral width,
 * radial depth, and cross-section shape (Standard Round, Slim/Dichroic Oval, Slicer Flat,
 * Mega Teardrop, or Speed Inverted-Teardrop). Print in ~10 min (~5 g) to test belt tracking,
 * pinch bearings, V-groove inner rollers, worktable kerf, and splash guard BEFORE installing a real blade!
 */
function buildBoard8MockBlade(params) {
  const outerR = params.bladeOD * 0.5;
  const radialH = params.bladeRadialHeight;
  const innerR = Math.max(20.0, outerR - radialH);
  const w = params.bladeThickness;
  const profType = params.bladeProfile || 'round';

  let profRZ;
  if (profType === 'flat') {
    const ch = Math.min(0.14, w * 0.22, radialH * 0.15);
    profRZ = [
      { r: innerR + ch, z: 0 },
      { r: outerR - ch, z: 0 },
      { r: outerR, z: ch },
      { r: outerR, z: w - ch },
      { r: outerR - ch, z: w },
      { r: innerR + ch, z: w },
      { r: innerR, z: w - ch },
      { r: innerR, z: ch }
    ];
  } else if (profType === 'teardrop' || profType === 'inv-teardrop') {
    // Print-friendly flat-bottomed teardrop (zero overhangs on Z=0):
    // Mega (#1045): thick rounded bulb OUT (outerR), tapered edge IN (innerR)
    // Speed (#1052): thick rounded bulb IN (innerR), tapered edge OUT (outerR)
    const ch = Math.min(0.28, w * 0.26, radialH * 0.16);
    const tipZ = Math.max(0.45, w * 0.38);
    if (profType === 'teardrop') {
      const rBulb = outerR - Math.min(radialH * 0.38, w * 0.65);
      profRZ = [
        { r: innerR + 0.15, z: 0 },
        { r: outerR - ch, z: 0 },
        { r: outerR, z: ch },
        { r: outerR, z: w - ch },
        { r: outerR - ch, z: w },
        { r: rBulb, z: w },
        { r: innerR, z: tipZ },
        { r: innerR, z: 0.15 }
      ];
    } else {
      const rBulb = innerR + Math.min(radialH * 0.38, w * 0.65);
      profRZ = [
        { r: innerR + ch, z: 0 },
        { r: outerR - 0.15, z: 0 },
        { r: outerR, z: 0.15 },
        { r: outerR, z: tipZ },
        { r: rBulb, z: w },
        { r: innerR + ch, z: w },
        { r: innerR, z: w - ch },
        { r: innerR, z: ch }
      ];
    }
  } else {
    // Standard / Separating Round (.072") or Slim/Dichroic Oval — octagonal flat-bottomed profile
    const chamR = Math.min(radialH * 0.28, w * 0.28);
    const chamZ = Math.min(w * 0.28, radialH * 0.28);
    profRZ = [
      { r: innerR + chamR, z: 0 },
      { r: outerR - chamR, z: 0 },
      { r: outerR, z: chamZ },
      { r: outerR, z: w - chamZ },
      { r: outerR - chamR, z: w },
      { r: innerR + chamR, z: w },
      { r: innerR, z: w - chamZ },
      { r: innerR, z: chamZ }
    ];
  }

  const mb = new ManifoldMeshBuilder();
  addRevolveProfile(mb, profRZ, { segments: 128, closedLoop: true });
  mb.ensureOutwardWinding();
  mb.shiftToBedOrigin(true);

  const presetTag = (params.bladePreset || 'taurus3').toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const inchStr = (params.bladeOD / 25.4).toFixed(2);

  return createPart({
    id: 'gauge_board_mock_blade',
    name: `Board 8: Printable ${inchStr}" (${params.bladeOD.toFixed(1)} mm) Mock Blade (${profType})`,
    category: 'calibration',
    filename: `calibration_08_mock_blade_${presetTag}_${Math.round(params.bladeOD)}mm.stl`,
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0xe2e8f0,
    roughness: 0.30,
    metalness: 0.45,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: `Print flat on Z=0 (~10 min, 0.16 mm layers, 100% walls, ZERO supports — fits 180+ mm beds). Exact ${inchStr}" (Ø${params.bladeOD.toFixed(2)} mm) × ${w.toFixed(2)} mm wide × ${radialH.toFixed(2)} mm deep ${profType} mock ring blade to dry-fit C-belt wrap, pinch bearings, V-guides, and worktable kerf safely before mounting a real diamond blade!`,
    meta: {
      boardNumber: 8,
      boardLabel: '8 · Mock Blade',
      boardSummary: `Printable ${inchStr}" (Ø${params.bladeOD.toFixed(1)} mm) × ${w.toFixed(2)}×${radialH.toFixed(2)} mm (${profType}) dry-fit ring blade`,
      calibratesDesc: `Dry-fits exact ${inchStr}" blade tracking, belt wrap, pinch-bearing spacing, V-guide depth, and kerf clearance without risking a real diamond blade.`,
      relatedParts: [
        { id: 'under_table_pinch_bridge', label: '14 · Under-Table Pinch Bridge', why: 'Lower 624ZZ pinch-bearing lateral gap & tracking' },
        { id: 'upper_stabilizer_foot', label: '15b · Upper Stabilizer Foot', why: 'Upper 624ZZ stabilizer clearance & blade alignment' },
        { id: 'worktable_throat_insert', label: '16 · Worktable Throat Insert', why: 'Zero-clearance blade passage kerf slot' },
        { id: 'vguide_roller_1', label: '17a–c · Plastic V-Groove Guides', why: `Inner-rim guard-rail gap (tracks ${radialH.toFixed(2)} mm radial blade depth)` },
        { id: 'upper_splash_hood', label: '06 · Front Splash Guard', why: 'Blade exit slot & upper shroud clearance' },
        { id: 'primary_belt_drive_pulley', label: '07 · Primary Drive Pulley', why: 'C-belt groove & blade concentric wrap check' }
      ]
    }
  });
}

/**
 * BOARD 9: Bearing Snap-Fit Retention Lip Gauge (Realistic Thin-Wall Wheel Cups).
 * Tests true wheel-rim snap-fit elasticity (NOT rigid infinite-wall blocks!) by rising 10 free-standing
 * thin-walled circular snap-fit cups from a slim 2.4 mm labeled carrier base with bottom push-out bores:
 *   - Top Row:    5× Main Bearing (608-2RS / active bearing) snap-fit cups (+0.10 / .16 / .22 / .28 / .36 mm radial lip)
 *   - Bottom Row: 5× 624ZZ (4×13×5 mm) snap-fit cups (+0.10 / .16 / .24 / .36 / .48 mm radial lip)
 * Print once in ABS Black (40101) to dial in Rigid Wheel Bearing Snap Lip (preset 0.22 / 0.16 mm),
 * and optionally once in TPU 95A HF Red (51200) to dial in TPU V-Tire Snap Lip (preset 0.38 mm)!
 */
function buildBoard9BearingSnapFit(params) {
  const mainOD = params.bearingOD;
  const mainW = params.bearingWidth;
  const mainPocketR = mainOD * 0.5 + params.bearingFitClearance;
  const mainCupOutR = mainPocketR + 3.0; // Matches real belt-idler rim thickness (~3 mm wall)
  const mainPushR = Math.max(3.2, mainOD * 0.5 - 2.8);

  const miniOD = 13.0; // 624ZZ
  const miniW = 5.0;
  const miniPocketR = miniOD * 0.5 + params.bearingFitClearance;
  const miniCupOutR = miniPocketR + 2.1; // Matches real 19b/12c/17a–c roller rim thickness (~2.1 mm wall)
  const miniPushR = 4.1;

  const mainSteps = [0.10, 0.16, 0.22, 0.28, 0.36];
  const miniSteps = [0.10, 0.16, 0.24, 0.36, 0.48];

  const baseH = 2.4;
  const pitchX = Math.max(31.5, Math.ceil((mainCupOutR * 2 + 4.0) * 2) / 2);
  const xs = mainSteps.map((_, i) => (i - 2) * pitchX);
  const halfSpanX = pitchX * 2 + mainCupOutR + 5.0;
  const xMin = -halfSpanX;
  const xMax = halfSpanX;

  const mainRowY = mainCupOutR + 6.8;
  const mainTextY = 2.6;
  const miniRowY = -(miniCupOutR + 2.8);
  const miniTextY = miniRowY - miniCupOutR - 4.0;
  const yMax = mainRowY + mainCupOutR + 4.5;
  const yMin = miniTextY - 4.2;

  const outerPoly = makeChamferedBoardPoly(xMin, xMax, yMin, yMax, 4.5, 2.0);
  const segs = 48;

  const pushOutPolys = [];
  const cupOuterPolys = [];
  const engraveLoops = [];
  const cupSpecs = [];

  for (let i = 0; i < 5; i++) {
    const cx = xs[i];

    // Top row: Main bearing realistic-rim snap-fit cup
    const mLip = mainSteps[i];
    const mLipM = computeSnapLipMetrics(mLip, mainPocketR, mainCupOutR - 0.35, 1.8, mainPushR);
    const mOuter = makeCircle2D(cx, mainRowY, mainCupOutR, segs);
    const mPush = makeCircle2D(cx, mainRowY, mainPushR, 36);
    pushOutPolys.push(mPush);
    cupOuterPolys.push(mOuter);
    cupSpecs.push({
      cx,
      cy: mainRowY,
      cupOuter: mOuter,
      pushPoly: mPush,
      pocketR: mainPocketR,
      bearingW: mainW,
      lipM: mLipM
    });

    const mLabel = mLip.toFixed(2).slice(1);
    const mLoops = buildStencilTextLoops(mLabel, cx, mainTextY, 2.5, 3.6, 0.62, 0.54);
    for (let k = 0; k < mLoops.length; k++) engraveLoops.push(mLoops[k]);

    // Bottom row: 624ZZ realistic-rim snap-fit cup
    const sLip = miniSteps[i];
    const sLipM = computeSnapLipMetrics(sLip, miniPocketR, miniCupOutR - 0.3, 1.6, miniPushR);
    const sOuter = makeCircle2D(cx, miniRowY, miniCupOutR, segs);
    const sPush = makeCircle2D(cx, miniRowY, miniPushR, 32);
    pushOutPolys.push(sPush);
    cupOuterPolys.push(sOuter);
    cupSpecs.push({
      cx,
      cy: miniRowY,
      cupOuter: sOuter,
      pushPoly: sPush,
      pocketR: miniPocketR,
      bearingW: miniW,
      lipM: sLipM
    });

    const sLabel = sLip.toFixed(2).slice(1);
    const sLoops = buildStencilTextLoops(sLabel, cx, miniTextY, 2.4, 3.4, 0.60, 0.52);
    for (let k = 0; k < sLoops.length; k++) engraveLoops.push(sLoops[k]);
  }

  const mb = new ManifoldMeshBuilder();

  // Slim 2.4 mm carrier base plate (bottom cap + outer walls + push-out bore walls + top cap w/ cup islands & engravings)
  mb.addTriangulatedZ(outerPoly, pushOutPolys, 0, false);
  mb.addWallLoop(outerPoly, 0, baseH, false);
  for (let i = 0; i < pushOutPolys.length; i++) {
    mb.addWallLoop(pushOutPolys[i], 0, baseH, true);
  }
  mb.addTriangulatedZ(outerPoly, [...cupOuterPolys, ...engraveLoops], baseH, true);
  addEngravedStencilPockets(mb, engraveLoops, baseH, 0.65, true);

  // 10 free-standing thin-walled snap-fit cups rising cleanly from z = baseH (zero wall stiffening!)
  for (let i = 0; i < cupSpecs.length; i++) {
    const c = cupSpecs[i];
    const lm = c.lipM;
    const zSeatBot = baseH;
    const zLipBot = zSeatBot + c.bearingW + 0.15;
    const zLipCrestBot = zLipBot + lm.rampH;
    const zLipCrestTop = zLipCrestBot + lm.crestH;
    const zCupTop = zLipBot + lm.totalH;

    const pocketPoly = makeCircle2D(c.cx, c.cy, c.pocketR, segs);
    const lipPoly = makeCircle2D(c.cx, c.cy, lm.lipR, segs);
    const entryPoly = makeCircle2D(c.cx, c.cy, lm.entryR, segs);

    // Outer thin-wall cylinder
    mb.addWallLoop(c.cupOuter, zSeatBot, zCupTop, false);
    // Bearing floor shelf at z = baseH
    mb.addTriangulatedZ(pocketPoly, [c.pushPoly], zSeatBot, true);
    // Straight bearing seat wall -> 45° snap-fit retention ramp -> crest -> 45° entry lead-in chamfer
    mb.addWallLoop(pocketPoly, zSeatBot, zLipBot, true);
    addLoftRingWall(mb, pocketPoly, lipPoly, zLipBot, zLipCrestBot, true);
    mb.addWallLoop(lipPoly, zLipCrestBot, zLipCrestTop, true);
    addLoftRingWall(mb, lipPoly, entryPoly, zLipCrestTop, zCupTop, true);
    // Top annular rim
    mb.addTriangulatedZ(c.cupOuter, [entryPoly], zCupTop, true);
  }

  mb.ensureOutwardWinding();
  mb.shiftToBedOrigin(true);

  const presetTag = params.bearingName.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  return createPart({
    id: 'gauge_board_bearing_snap_fit',
    name: `Board 9: Bearing Snap-Fit Retention Lip Gauge (${params.bearingName} & 624ZZ)`,
    category: 'calibration',
    filename: `calibration_09_bearing_snap_fit_${presetTag}.stl`,
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0xec4899,
    roughness: 0.36,
    metalness: 0.12,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: `Print flat on Z=0 (0.16 mm layers, 4 walls, ZERO supports) in the SAME filament as your wheels! Top row = 5 realistic thin-rim ${params.bearingName} snap cups (+0.10 / .16 / .22 / .28 / .36 mm lip; ABS Black preset = 0.22 mm). Bottom row = 5 thin-rim 624ZZ snap cups (+0.10 / .16 / .24 / .36 / .48 mm lip; ABS preset = 0.16 mm, TPU 95A HF preset = 0.38 mm). Push bearings back out through the bottom relief holes to reuse.`,
    meta: {
      boardNumber: 9,
      boardLabel: '9 · Snap-Fit',
      boardSummary: `Thin-rim snap cups: 5× ${params.bearingName} (.10→.36 mm lip) + 5× 624ZZ (.10→.48 mm lip) w/ bottom push-out bores`,
      calibratesDesc: `Dials in material-specific Bearing Snap-Fit Lip retention so pulleys/wheels click onto bearings and cannot slide off (print in ABS Black 40101 for idlers & TPU 95A HF 51200 for V-tires).`,
      relatedParts: [
        { id: 'belt_idler_p1', label: '09a–f · Belt Idler Pulleys', why: `${params.bearingName} snap-fit lip (ABS Black preset: 0.22 mm)` },
        { id: 'omega_wrap_roller_bot', label: '19b · Slack-Side Wrap Roller', why: '624ZZ snap-fit lip (ABS Black preset: 0.16 mm)' },
        { id: 'gt2_tensioner_idler', label: '12c · GT2 Tensioner Idler', why: '624ZZ snap-fit lip (ABS Black preset: 0.16 mm)' },
        { id: 'vguide_roller_1', label: '17a–c · TPU V-Groove Guides', why: '624ZZ deep TPU snap-fit lip (TPU 95A preset: 0.38 mm)' }
      ]
    }
  });
}

/**
 * Arranges calibration boards and structural test sections in a clean, non-overlapping
 * multi-row workbench gallery (4 calibration boards per row + 3 structural test kits per row)
 * using each board's exact bounding box.
 */
function layoutGaugeGallery(calibrationBoards, testSections = []) {
  const rows = [];
  if (calibrationBoards.length > 0) {
    const splitCal = Math.ceil(calibrationBoards.length / 2);
    rows.push(calibrationBoards.slice(0, splitCal));
    if (splitCal < calibrationBoards.length) {
      rows.push(calibrationBoards.slice(splitCal));
    }
  }
  if (testSections.length > 0) {
    const splitTest = Math.ceil(testSections.length / 2);
    rows.push(testSections.slice(0, splitTest));
    if (splitTest < testSections.length) {
      rows.push(testSections.slice(splitTest));
    }
  }

  const colGap = 18.0;
  const rowGap = 22.0;
  const groupGap = 36.0; // Extra visual divider between Calibration Gauges and Structural Test Kits
  const calRowCount = calibrationBoards.length > 0 ? Math.min(2, rows.length) : 0;

  const rowMetrics = rows.map(row => {
    let totalW = 0;
    let maxD = 0;
    for (let i = 0; i < row.length; i++) {
      totalW += row[i].bounds.sizeX + (i > 0 ? colGap : 0);
      if (row[i].bounds.sizeY > maxD) maxD = row[i].bounds.sizeY;
    }
    return { row, totalW, maxD };
  });

  let totalDepth = 0;
  for (let r = 0; r < rowMetrics.length; r++) {
    totalDepth += rowMetrics[r].maxD;
    if (r > 0) {
      totalDepth += (r === calRowCount && testSections.length > 0) ? groupGap : rowGap;
    }
  }

  let yCursor = totalDepth * 0.5;
  for (let r = 0; r < rowMetrics.length; r++) {
    const { row, totalW, maxD } = rowMetrics[r];
    const rowY = yCursor - maxD * 0.5;
    let xCursor = -totalW * 0.5;
    for (let i = 0; i < row.length; i++) {
      const b = row[i];
      const cx = xCursor + b.bounds.sizeX * 0.5;
      b.assemblyTransform = {
        position: [cx, rowY, 0],
        rotation: [0, 0, 0],
        pivot: [0, 0, 0]
      };
      xCursor += b.bounds.sizeX + colGap;
    }
    const nextGap = (r + 1 === calRowCount && testSections.length > 0) ? groupGap : rowGap;
    yCursor -= maxD + nextGap;
  }
}

/**
 * Builds the complete modular Multi-Step Calibration Gauge Board Suite, Printable Mock Blade,
 * and 6 Ring Saw Structural Test Sections (when `kin` is provided).
 *
 * @param {object} params - Validated ring-saw parameters
 * @param {object} [kin]  - Computed saw kinematics for structural test kits
 * @returns {{ parts: Array<import('../../../cad/part-contract.js').PrintablePart>, primaryPart: object, steps: number[], summary: string }}
 */
export function buildToleranceGauge(params, kin = null) {
  const steps = [0.04, 0.08, 0.12, 0.16, 0.22];

  const calibrationBoards = [
    buildBoard1MainBearing(params),
    buildBoard2MetricHardware(),
    buildBoard3SlidingFit(),
    buildBoard4MiniBearingsAndPins(params),
    buildBoard5SlotsXYandZ(),
    buildBoard6BridgesAndOverhangs(),
    buildBoard7DrivetrainGauge(params),
    buildBoard8MockBlade(params),
    buildBoard9BearingSnapFit(params)
  ];
  calibrationBoards.forEach(b => {
    b.meta = { ...b.meta, boardGroup: 'calibration' };
  });

  const testSections = kin ? buildRingSawTestSections(params, kin) : [];
  layoutGaugeGallery(calibrationBoards, testSections);

  const allBoards = [...calibrationBoards, ...testSections];

  return {
    parts: allBoards,
    primaryPart: allBoards[0],
    steps,
    summary: testSections.length > 0
      ? `${calibrationBoards.length} calibration gauges (incl. Snap-Fit Board 9) + ${testSections.length} structural test kits — pick any board or test section to inspect & download STL`
      : `${calibrationBoards.length} calibration boards (incl. Bearing Snap-Fit Board 9 & 5.75" mock blade) — pick a board to inspect linked parts & download STL`
  };
}
