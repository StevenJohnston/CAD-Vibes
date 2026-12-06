/**
 * Fast ~5-Minute Glass Slot-Fit Calibration Gauge.
 *
 * Lets you test-fit your actual stained glass edge (copper foil, solder bead, lead came,
 * or zinc frame) across 5 precision slot widths centered around your target slot width:
 *   [-0.4, -0.2, 0.0 (target), +0.2, +0.4 mm]
 *
 * Prints flat on Z = 0 with crisp engraved width labels and ZERO supports.
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  buildStencilTextLoops,
  addEngravedStencilPockets
} from '../../../cad/stencil-text.js';
import { createPart } from '../../../cad/part-contract.js';

const OFFSETS = [-0.4, -0.2, 0.0, 0.2, 0.4];

export function buildSlotFitGauge(params) {
  const mb = new ManifoldMeshBuilder();

  const targetSlot = params.glassThickness + params.slotClearance;
  const slotWidths = OFFSETS.map(d => Math.max(1.5, Number((targetSlot + d).toFixed(2))));

  const slotDepth = Math.max(12.0, Math.min(20.0, params.bezelOverlap + 4.0));
  const spineDepth = 14.0;
  const wallBetween = 5.5;
  const endWall = 6.5;
  const cardThickness = 6.0;

  // Compute total width along X
  const totalSlotsW = slotWidths.reduce((s, w) => s + w, 0);
  const totalW = endWall * 2 + totalSlotsW + wallBetween * (slotWidths.length - 1);
  const totalD = spineDepth + slotDepth;

  // Build single-contour comb outline in XY (slots open along the +Y edge)
  const x0 = -totalW * 0.5;
  const y0 = -totalD * 0.5;
  const yTop = y0 + totalD;
  const ySlotBot = yTop - slotDepth;

  const outline = [
    { x: x0, y: y0 },
    { x: x0 + totalW, y: y0 },
    { x: x0 + totalW, y: yTop }
  ];

  // Walk right-to-left along the top edge, cutting each precision test slot
  const slotCentersX = [];
  let cursorX = x0 + totalW - endWall;
  for (let i = slotWidths.length - 1; i >= 0; i--) {
    const w = slotWidths[i];
    const xRight = cursorX;
    const xLeft = cursorX - w;
    slotCentersX[i] = (xLeft + xRight) * 0.5;

    outline.push({ x: xRight, y: yTop });
    outline.push({ x: xRight, y: ySlotBot });
    outline.push({ x: xLeft, y: ySlotBot });
    outline.push({ x: xLeft, y: yTop });

    cursorX = xLeft - wallBetween;
  }
  outline.push({ x: x0, y: yTop });

  // Engraved millimeter labels along the spine below each slot
  const engraveLoops = [];
  const labelY = y0 + spineDepth * 0.5;
  for (let i = 0; i < slotWidths.length; i++) {
    const tag = slotWidths[i].toFixed(1);
    const loops = buildStencilTextLoops(tag, slotCentersX[i], labelY, 2.8, 4.4, 0.55, 0.55, 0, false);
    for (let k = 0; k < loops.length; k++) engraveLoops.push(loops[k]);
  }

  mb.addTriangulatedZ(outline, [], 0, false);
  mb.addWallLoop(outline, 0, cardThickness, false);
  mb.addTriangulatedZ(outline, engraveLoops, cardThickness, true);
  if (engraveLoops.length > 0) {
    addEngravedStencilPockets(mb, engraveLoops, cardThickness, 0.4, true);
  }

  mb.shiftToBedOrigin(true);

  const primaryPart = createPart({
    id: 'stained_glass_slot_gauge',
    name: '5-Step Glass Slot-Fit Test Gauge',
    category: 'calibration',
    filename: 'stained_glass_slot_fit_gauge.stl',
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0xf59e0b,
    roughness: 0.38,
    metalness: 0.10,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    printOrientationNote: `Print flat on Z = 0 (~5 min, ZERO supports). Test your glass edge in the 5 slots (${slotWidths.map(w => w.toFixed(1)).join(' / ')} mm) before printing the stands.`
  });

  return {
    parts: [primaryPart],
    primaryPart,
    steps: slotWidths,
    summary: `5-Step Slot-Fit Gauge — Target ${targetSlot.toFixed(2)} mm (${slotWidths.map(w => `${w.toFixed(1)} mm`).join(' | ')})`
  };
}
