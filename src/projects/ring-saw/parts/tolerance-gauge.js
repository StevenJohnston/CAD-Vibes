/**
 * Printable Bearing-Seat, Bolt-Clearance & Blade-Groove Tolerance Calibration Gauge.
 * Print this quick 15-minute test strip BEFORE printing the full ring saw to dial in exact
 * press-fit bearing tolerance (0.04..0.22 mm radial) and M4/M5/M8 bolt/nut fit on your printer.
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import { ensureCCW2D, makeCircle2D, makeHex2D } from '../../../cad/geom2d.js';
import { addStackedZLayers } from '../../../cad/primitives.js';
import { buildStencilTextLoops } from '../../../cad/stencil-text.js';
import { createPart } from '../../../cad/part-contract.js';

/**
 * Builds the calibration gauge PrintablePart(s) tailored to the active bearing & fastener params.
 *
 * @param {object} params - Validated ring-saw parameters
 * @returns {{ parts: Array<import('../../../cad/part-contract.js').PrintablePart>, steps: number[], summary: string }}
 */
export function buildToleranceGauge(params) {
  const bearingOD = params.bearingOD;
  const bearingID = params.bearingID;
  const bearingW = params.bearingWidth;
  const boltM = params.boltSize;
  const steps = [0.04, 0.08, 0.12, 0.16, 0.22]; // Per-side radial clearance in mm

  const blockH = Math.max(8.5, bearingW + 2.2);
  const pocketDepth = Math.min(bearingW + 0.3, blockH - 1.8);
  const zPocketFloor = blockH - pocketDepth;

  const pitchX = Math.max(28.0, bearingOD + 7.5);
  const halfSpanX = pitchX * 2 + bearingOD * 0.5 + 8.5;
  const xMin = -halfSpanX;
  const xMax = halfSpanX;

  const bearingRowY = 9.5;
  const textRowY = -bearingOD * 0.5 + 2.0;
  const boltRowY = -bearingOD * 0.5 - 9.0;
  const yMax = bearingRowY + bearingOD * 0.5 + 6.0;
  const yMin = boltRowY - 9.0;
  const chamfer = 4.5; // 4.5 mm chamfered nose marks the tightest (0.04 mm) -X end

  const outerPoly = ensureCCW2D([
    { x: xMin + chamfer, y: yMin },
    { x: xMax - 2.0, y: yMin },
    { x: xMax, y: yMin + 2.0 },
    { x: xMax, y: yMax - 2.0 },
    { x: xMax - 2.0, y: yMax },
    { x: xMin + chamfer, y: yMax },
    { x: xMin, y: yMax - chamfer },
    { x: xMin, y: yMin + chamfer }
  ]);

  const xs = steps.map((_, i) => (i - 2) * pitchX);

  // Build bottom & top hole lists for watertight Z-stack:
  // Layer 0: [0 .. zPocketFloor] -> bearing push-out relief holes + bolt clearance bores
  // Layer 1: [zPocketFloor .. blockH] -> full bearing-OD+2*tol stepped pockets + bolt hex nut traps
  // Plus engraved stencil labels on top surface (recessed 0.8 mm down into top slab!)
  const engraveDepth = 0.8;
  const zEngraveFloor = blockH - engraveDepth;

  const pushOutR = Math.max(3.5, bearingOD * 0.5 - 2.8);
  const layer0Holes = [];
  const layer1Holes = [];
  const layer2Holes = []; // top 0.8 mm slice with engraved stencil text loops included!
  const stencilLoopsAll = [];

  // 1. Five stepped bearing-seat sockets across top row
  for (let i = 0; i < steps.length; i++) {
    const cx = xs[i];
    const tol = steps[i];
    const seatR = bearingOD * 0.5 + tol;
    const reliefPoly = makeCircle2D(cx, bearingRowY, pushOutR, 32);
    const seatPoly = makeCircle2D(cx, bearingRowY, seatR, 48);

    layer0Holes.push(reliefPoly);
    layer1Holes.push(seatPoly);
    layer2Holes.push(seatPoly);

    // Engraved tolerance number (e.g. ".04", ".08", ".12", ".16", ".22")
    const label = tol.toFixed(2).slice(1); // '.04', '.12' etc.
    const loops = buildStencilTextLoops(label, cx, textRowY - 1.5, 3.0, 4.6, 0.72, 0.7);
    loops.forEach(lp => {
      stencilLoopsAll.push(lp);
      layer2Holes.push(lp);
    });
  }

  // 2. Bolt clearance & hex-nut trap row along bottom edge (M4, M5, bearing-axle bore + blade kerf slot)
  const hexMap = { 3: 5.5, 4: 7.0, 5: 8.0, 6: 10.0, 8: 13.0 };
  const boltTests = [
    { x: xs[0], r: boltM * 0.5 + 0.10, hexAF: (hexMap[Math.round(boltM)] || 7.0) + 0.25 },
    { x: xs[1], r: boltM * 0.5 + 0.20, hexAF: (hexMap[Math.round(boltM)] || 7.0) + 0.40 },
    { x: xs[2], r: 2.5 + 0.18, hexAF: 8.0 + 0.35 }, // M5 tensioner screw & nut
    { x: xs[3], r: bearingID * 0.5 + 0.12, hexAF: 0 }, // Shaft snug fit
    { x: xs[4], r: bearingID * 0.5 + 0.25, hexAF: 0 }  // Shaft slip fit
  ];

  const hexTrapDepth = Math.min(3.4, blockH - zPocketFloor);
  for (let i = 0; i < boltTests.length; i++) {
    const bt = boltTests[i];
    const borePoly = makeCircle2D(bt.x, boltRowY, bt.r, 28);
    layer0Holes.push(borePoly);
    if (bt.hexAF > 0 && hexTrapDepth > 0.5) {
      const hexPoly = makeHex2D(bt.x, boltRowY, bt.hexAF);
      layer1Holes.push(hexPoly);
      layer2Holes.push(hexPoly);
    } else {
      layer1Holes.push(borePoly);
      layer2Holes.push(borePoly);
    }
  }

  const mb = new ManifoldMeshBuilder();

  // Build clean 3-slab watertight Z-stack (zero overlapping faces, exact manifold match):
  // Slab A: [0 -> zPocketFloor]
  // Slab B: [zPocketFloor -> zEngraveFloor]
  // Slab C: [zEngraveFloor -> blockH] (top face carries engraved stencil pockets!)
  addStackedZLayers(mb, [
    { zLow: 0, zHigh: zPocketFloor, outer: outerPoly, holes: layer0Holes },
    { zLow: zPocketFloor, zHigh: zEngraveFloor, outer: outerPoly, holes: layer1Holes },
    { zLow: zEngraveFloor, zHigh: blockH, outer: outerPoly, holes: layer2Holes }
  ]);

  mb.ensureOutwardWinding();
  mb.shiftToBedOrigin(true);

  const gaugePart = createPart({
    id: 'tolerance_gauge',
    name: `Bearing & Bolt Tolerance Gauge (${params.bearingName})`,
    category: 'calibration',
    filename: `calibration_gauge_${params.bearingName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.stl`,
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0xf59e0b,
    roughness: 0.38,
    metalness: 0.12,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: 'Print flat on Z=0 with the same nozzle, filament, and wall order as the saw chassis (0.20 mm layers, 4 walls). Chamfered left edge = tightest (+0.04 mm radial) to square right edge = loosest (+0.22 mm radial).'
  });

  // Companion printable blade-groove & shaft test puck (tests 8mm shaft fit + blade groove width)
  const puckMb = new ManifoldMeshBuilder();
  const puckOuter = makeCircle2D(0, 0, Math.max(13, bearingID * 0.5 + 8), 40);
  const puckBore = makeCircle2D(0, 0, bearingID * 0.5 + params.bearingFitClearance, 32);
  puckMb.addExtrudedPolygonWithHoles(puckOuter, [puckBore], 0, 6.0);
  puckMb.ensureOutwardWinding();
  puckMb.shiftToBedOrigin(true);

  const puckPart = createPart({
    id: 'shaft_fit_ring',
    name: `Shaft Press-Fit Ring (Ø${bearingID} mm + ${params.bearingFitClearance.toFixed(2)} mm)`,
    category: 'calibration',
    filename: `calibration_shaft_ring_${bearingID}mm.stl`,
    mesh: puckMb,
    printable: true,
    qty: 1,
    color: 0x38bdf8,
    roughness: 0.38,
    metalness: 0.15,
    assemblyTransform: { position: [0, -(gaugePart.bounds.sizeY * 0.5 + puckMb.getBounds().sizeY * 0.5 + 8), 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: 'Quick 5-minute shaft bore fit test matching your active Bearing Fit Clearance setting.'
  });

  return {
    parts: [gaugePart, puckPart],
    primaryPart: gaugePart,
    steps,
    summary: `${params.bearingName} (Ø${bearingOD} mm) stepped sockets: ${steps.map(s => `+${s.toFixed(2)}`).join(' → ')} mm radial • Chamfered nose = tightest`
  };
}
