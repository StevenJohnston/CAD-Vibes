/**
 * Quick-Print Tolerance Calibration Gauge for the Stained Glass Copper Foil Applicator.
 * Lets you test your glass thickness slot, copper foil trough clearance, and bearing/axle fit
 * in a ~10-minute test print before printing the full dispenser!
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import { ensureCCW2D, makeCircle2D, makeRoundedRect2D } from '../../../cad/geom2d.js';
import { addStackedZLayers } from '../../../cad/primitives.js';
import { buildStencilTextLoops } from '../../../cad/stencil-text.js';
import { createPart } from '../../../cad/part-contract.js';

export function buildFoilToleranceGauge(params) {
  const mb = new ManifoldMeshBuilder();

  const steps = [-0.04, 0.0, 0.06]; // Clearance offsets in mm
  const glassW = params.glassThickness;
  const foilW = params.foilWidth;
  const hasBearing = params.rollerMode === 'bearing' && params.bearingOD > 0;
  const baseHoleR = hasBearing
    ? (params.bearingOD * 0.5 + params.bearingFitClearance)
    : (params.rollerBolt * 0.5 + params.fitClearance);

  const blockW = 104.0;
  const blockD = 38.0;
  const blockH = hasBearing ? Math.max(7.2, params.bearingWidth + 2.2) : 7.0;
  const zPocket = hasBearing ? (blockH - Math.min(params.bearingWidth + 0.2, blockH - 1.8)) : 0;

  const outerPoly = makeRoundedRect2D(0, 0, blockW, blockD, 4.0, 6);

  // 3 stepped glass-edge test slots on the left half + 3 bearing/axle fit holes on the right half
  const slotPolys = [];
  const slotCentersX = [-38, -24, -10];
  const slotExtras = [0.25, 0.50, 0.80];
  for (let i = 0; i < 3; i++) {
    const w = glassW + slotExtras[i];
    slotPolys.push(makeRoundedRect2D(slotCentersX[i], 3.5, w, 19.0, Math.min(1.0, w * 0.3), 4));
  }

  // Bearing/axle test bores on the right half
  const boreCentersX = [10, 26, 42];
  const throughBores = [];
  const pocketBores = [];
  for (let i = 0; i < 3; i++) {
    const r = Math.max(2.0, baseHoleR + steps[i]);
    if (hasBearing) {
      throughBores.push(makeCircle2D(boreCentersX[i], 3.5, Math.max(1.8, params.bearingID * 0.5 + 0.6), 28));
      pocketBores.push(makeCircle2D(boreCentersX[i], 3.5, r, 36));
    } else {
      throughBores.push(makeCircle2D(boreCentersX[i], 3.5, r, 32));
    }
  }

  // Stenciled calibration label along bottom strip (y = -11.5)
  const labelText = `FOIL ${foilW.toFixed(1)}  GLASS ${glassW.toFixed(1)}`;
  const textLoops = buildStencilTextLoops(labelText, 0, -11.8, 4.6, 0.75) || [];

  const layers = [];
  if (hasBearing && zPocket > 1.2 && zPocket < blockH - 1.2) {
    layers.push({
      zLow: 0,
      zHigh: zPocket,
      outer: outerPoly,
      holes: [...slotPolys, ...throughBores]
    });
    layers.push({
      zLow: zPocket,
      zHigh: blockH - 1.2,
      outer: outerPoly,
      holes: [...slotPolys, ...pocketBores]
    });
    layers.push({
      zLow: blockH - 1.2,
      zHigh: blockH,
      outer: outerPoly,
      holes: [...slotPolys, ...pocketBores, ...textLoops]
    });
  } else {
    layers.push({
      zLow: 0,
      zHigh: blockH - 1.2,
      outer: outerPoly,
      holes: [...slotPolys, ...throughBores]
    });
    layers.push({
      zLow: blockH - 1.2,
      zHigh: blockH,
      outer: outerPoly,
      holes: [...slotPolys, ...throughBores, ...textLoops]
    });
  }

  addStackedZLayers(mb, layers);

  const primaryPart = createPart({
    id: 'foiler_tolerance_gauge',
    name: `Foil & Glass Fit Gauge (${params.foilLabel} / ${params.bearingName})`,
    category: 'calibration',
    filename: `calibration_gauge_foil_${params.foilPreset}.stl`,
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0xf59e0b,
    roughness: 0.4,
    metalness: 0.1,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    printOrientationNote: 'Print flat on Z=0 (~10 min). Test your stained glass edge in the 3 left slots (+0.25/+0.50/+0.80 mm) and roller bearing/pin in the 3 right holes.'
  });

  return {
    parts: [primaryPart],
    primaryPart,
    steps,
    summary: `Glass slots: ${(glassW + 0.25).toFixed(1)} / ${(glassW + 0.50).toFixed(1)} / ${(glassW + 0.80).toFixed(1)} mm • ${hasBearing ? params.bearingName : 'Pin'} fit: ${(baseHoleR * 2 - 0.08).toFixed(2)} / ${(baseHoleR * 2).toFixed(2)} / ${(baseHoleR * 2 + 0.12).toFixed(2)} mm`
  };
}
