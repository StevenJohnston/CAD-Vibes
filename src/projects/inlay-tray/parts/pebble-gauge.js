/**
 * Fast ~15-Minute Pebble Texture Sample Swatch Gauge (3×3 Matrix).
 *
 * Lets you test and feel 9 combinations of pebble size × depth on one compact card
 * before printing the full inlay tray:
 *   - Columns (Pebble Size):  3.0 mm | 4.5 mm | 6.0 mm
 *   - Rows    (Pebble Depth): 0.30 mm | 0.45 mm | 0.60 mm
 *
 * Crisp zero-island stencil labels are engraved directly into the top surface,
 * and every swatch pad is stitched 100% watertight into the flat base card.
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import { makeRoundedRect2D } from '../../../cad/geom2d.js';
import {
  buildStencilTextLoops,
  addEngravedStencilPockets
} from '../../../cad/stencil-text.js';
import { createPart } from '../../../cad/part-contract.js';
import { evaluatePebbleHeight } from './inlay-tray.js';

const PEBBLE_SIZES = [3.0, 4.5, 6.0];
const PEBBLE_DEPTHS = [0.30, 0.45, 0.60];

/**
 * Builds a single rectangular pebble swatch pad on top of `zBase` and returns
 * its exact CCW boundary loop (with all perimeter grid vertices) to pass as a
 * hole to `addTriangulatedZ` for a 100% watertight, zero-T-junction stitch.
 */
function addRectangularPebbleSwatch(mb, cx, cy, padW, padD, zBase, pebbleSize, pebbleDepth) {
  const step = 0.72;
  const nx = Math.max(8, Math.round(padW / step));
  const ny = Math.max(8, Math.round(padD / step));
  const dx = padW / nx;
  const dy = padD / ny;
  const x0 = cx - padW * 0.5;
  const y0 = cy - padD * 0.5;
  const fadeMargin = 1.4;

  const vxCount = nx + 1;
  const vertIdx = new Int32Array((nx + 1) * (ny + 1));

  for (let iy = 0; iy <= ny; iy++) {
    const y = y0 + iy * dy;
    const distY = Math.min(y - y0, y0 + padD - y);
    for (let ix = 0; ix <= nx; ix++) {
      const x = x0 + ix * dx;
      const distX = Math.min(x - x0, x0 + padW - x);
      const isBorder = (ix === 0 || ix === nx || iy === 0 || iy === ny);

      let z = zBase;
      if (!isBorder) {
        const edgeDist = Math.min(distX, distY);
        let ft = edgeDist / fadeMargin;
        if (ft > 1) ft = 1;
        const fade = ft * ft * (3 - 2 * ft);
        z = zBase + evaluatePebbleHeight(x, y, pebbleSize, pebbleDepth) * fade;
      }
      vertIdx[iy * vxCount + ix] = mb.addVertex(x, y, z);
    }
  }

  for (let iy = 0; iy < ny; iy++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = vertIdx[iy * vxCount + ix];
      const b = vertIdx[iy * vxCount + (ix + 1)];
      const c = vertIdx[(iy + 1) * vxCount + (ix + 1)];
      const d = vertIdx[(iy + 1) * vxCount + ix];
      if (((ix + iy) & 1) === 0) {
        mb.addTriIdx(a, b, c);
        mb.addTriIdx(a, c, d);
      } else {
        mb.addTriIdx(a, b, d);
        mb.addTriIdx(b, c, d);
      }
    }
  }

  // Exact CCW boundary loop sharing every perimeter vertex with the grid triangles
  const boundaryCCW = [];
  for (let ix = 0; ix <= nx; ix++) {
    boundaryCCW.push({ x: x0 + ix * dx, y: y0 });
  }
  for (let iy = 1; iy <= ny; iy++) {
    boundaryCCW.push({ x: x0 + padW, y: y0 + iy * dy });
  }
  for (let ix = nx - 1; ix >= 0; ix--) {
    boundaryCCW.push({ x: x0 + ix * dx, y: y0 + padD });
  }
  for (let iy = ny - 1; iy >= 1; iy--) {
    boundaryCCW.push({ x: x0, y: y0 + iy * dy });
  }

  return boundaryCCW;
}

export function buildPebbleSampleGauge(params) {
  const mb = new ManifoldMeshBuilder();

  const padW = 24.0;
  const padD = 20.0;
  const gapX = 4.5;
  const gapY = 4.5;
  const leftLabelW = 18.0;
  const topLabelH = 11.5;
  const outerPad = 5.0;
  const baseH = 0.6;

  const gridW = PEBBLE_SIZES.length * padW + (PEBBLE_SIZES.length - 1) * gapX;
  const gridD = PEBBLE_DEPTHS.length * padD + (PEBBLE_DEPTHS.length - 1) * gapY;

  const cardW = leftLabelW + gridW + outerPad * 2;
  const cardD = topLabelH + gridD + outerPad * 2;

  const cardLeft = -cardW * 0.5;
  const cardTop = cardD * 0.5;
  const gridLeft = cardLeft + outerPad + leftLabelW;
  const gridTop = cardTop - outerPad - topLabelH;

  const outerPoly = makeRoundedRect2D(0, 0, cardW, cardD, 4.0, 8);
  const swatchHoles = [];
  const engraveLoops = [];

  // 1. Add the 3×3 matrix of pebble texture swatch pads
  for (let row = 0; row < PEBBLE_DEPTHS.length; row++) {
    const depth = PEBBLE_DEPTHS[row];
    const padCY = gridTop - row * (padD + gapY) - padD * 0.5;

    // Row header (Pebble Depth in mm) on the left
    const rowLabelX = cardLeft + outerPad + leftLabelW * 0.5 - 1.0;
    const rowTag = depth.toFixed(2).replace(/^0/, ''); // ".30", ".45", ".60"
    const rowLoops = buildStencilTextLoops(rowTag, rowLabelX, padCY, 3.2, 4.8, 0.68, 0.6, 0, false);
    for (let k = 0; k < rowLoops.length; k++) engraveLoops.push(rowLoops[k]);

    for (let col = 0; col < PEBBLE_SIZES.length; col++) {
      const size = PEBBLE_SIZES[col];
      const padCX = gridLeft + col * (padW + gapX) + padW * 0.5;

      if (row === 0) {
        // Column header (Pebble Size in mm) along the top
        const colLabelY = cardTop - outerPad - topLabelH * 0.5 + 0.5;
        const colTag = `${size.toFixed(1)}`; // "3.0", "4.5", "6.0"
        const colLoops = buildStencilTextLoops(colTag, padCX, colLabelY, 3.4, 5.0, 0.70, 0.65, 0, false);
        for (let k = 0; k < colLoops.length; k++) engraveLoops.push(colLoops[k]);
      }

      const holeCCW = addRectangularPebbleSwatch(mb, padCX, padCY, padW, padD, baseH, size, depth);
      swatchHoles.push(holeCCW);
    }
  }

  // 2. Cap bottom, outer walls, and top face bridging all 9 swatch pads + engraved labels
  mb.addTriangulatedZ(outerPoly, [], 0, false);
  mb.addWallLoop(outerPoly, 0, baseH, false);
  mb.addTriangulatedZ(outerPoly, [...swatchHoles, ...engraveLoops], baseH, true);
  if (engraveLoops.length > 0) {
    addEngravedStencilPockets(mb, engraveLoops, baseH, 0.25, true);
  }

  mb.shiftToBedOrigin(true);

  const primaryPart = createPart({
    id: 'inlay_tray_pebble_gauge',
    name: '3×3 Pebble Texture Sample Swatch Card',
    category: 'calibration',
    filename: 'pebble_texture_sample_swatch_3x3.stl',
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0xf59e0b,
    roughness: 0.38,
    metalness: 0.08,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    printOrientationNote: 'Print flat on Z=0 (~15 min in PLA/PETG, 0.16–0.20 mm layers, ZERO supports). Columns = Pebble Size (3.0 / 4.5 / 6.0 mm), Rows = Pebble Depth (.30 / .45 / .60 mm).'
  });

  return {
    parts: [primaryPart],
    primaryPart,
    steps: PEBBLE_SIZES,
    summary: '3×3 Pebble Texture Swatch Card — Columns: 3.0 / 4.5 / 6.0 mm pebble size × Rows: 0.30 / 0.45 / 0.60 mm relief depth'
  };
}
