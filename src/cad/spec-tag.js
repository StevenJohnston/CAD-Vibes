/**
 * 3D Engraved Version + Active Settings Spec Tag Slab Generator (Z-up mm).
 *
 * Produces a compact, 100% watertight, flat-printing slab (Z = 0, zero supports)
 * engraved with the project ID, semantic version, and EVERY active parametric setting
 * (with modified-from-default settings marked with `*`), plus a corner keyring/zip-tie hole.
 *
 * Uses a tiled top-face grid with exact shared boundary vertices so triangulation stays
 * blazing fast (< 10 ms) and strictly manifold even for projects with 25+ parameters.
 */

import { ManifoldMeshBuilder } from './mesh-builder.js';
import { ensureCCW2D, makeCircle2D } from './geom2d.js';
import {
  measureStencilTextBox,
  buildStencilTextLoops,
  addEngravedStencilPockets
} from './stencil-text.js';
import { createPart } from './part-contract.js';
import { getExportSettingsReport, decorateFilename } from './export-meta.js';

/**
 * Builds a standalone PrintablePart for the 3D Engraved Version & Settings Spec Tag Slab.
 */
export function buildSpecTagPart(project, params, opts = {}) {
  const report = getExportSettingsReport(project, params);
  const {
    slabThickness = 3.2,
    engraveDepth = 0.75,
    includeKeyringHole = true
  } = opts;

  const entries = report.entries;
  const modCount = report.modified.length;

  // Format each entry as `[*]<TAGKEY>:<VAL>`
  const cellStrings = entries.map(e => `${e.changed ? '*' : ''}${e.tagKey}:${e.tagVal}`);
  if (cellStrings.length === 0) {
    cellStrings.push('DEFAULTS');
  }

  // Choose clean column count so slab aspect ratio stays compact and workbench-friendly
  const numCols = cellStrings.length <= 6 ? 2 : (cellStrings.length <= 16 ? 2 : 3);
  const numRows = Math.ceil(cellStrings.length / numCols);

  // Typography (crisp and readable on a standard 0.4 mm nozzle)
  const bodyCharW = 2.0;
  const bodyCharH = 3.2;
  const bodyStroke = 0.48;
  const bodyGap = 0.44;

  const hdrCharW = 2.4;
  const hdrCharH = 3.8;
  const hdrStroke = 0.56;
  const hdrGap = 0.50;

  const projTag = String(report.projectId || 'CAD').toUpperCase().replace(/[^A-Z0-9\-]+/g, '-');
  const headerText = modCount > 0
    ? `${projTag} V${report.version} *${modCount}`
    : `${projTag} V${report.version} DEF`;

  // Measure every cell to size columns cleanly with zero text overflow
  const colWidths = new Array(numCols).fill(20.0);
  for (let i = 0; i < cellStrings.length; i++) {
    const col = i % numCols;
    const box = measureStencilTextBox(cellStrings[i], bodyCharW, bodyCharH, bodyStroke, bodyGap);
    const needed = box.width + 4.4;
    if (needed > colWidths[col]) colWidths[col] = needed;
  }

  const hdrBox = measureStencilTextBox(headerText, hdrCharW, hdrCharH, hdrStroke, hdrGap);
  const holeMarginL = includeKeyringHole ? 9.5 : 3.2;
  const minWidthForHdr = holeMarginL + hdrBox.width + 6.5;

  let bodyInnerW = colWidths.reduce((a, b) => a + b, 0);
  if (bodyInnerW < minWidthForHdr - 6.0) {
    const extraPerCol = (minWidthForHdr - 6.0 - bodyInnerW) / numCols;
    for (let c = 0; c < numCols; c++) colWidths[c] += extraPerCol;
    bodyInnerW = colWidths.reduce((a, b) => a + b, 0);
  }

  const sidePad = 3.0;
  const chamfer = 2.4;
  const totalW = Math.ceil((bodyInnerW + sidePad * 2) * 2) / 2;
  const x0 = -totalW * 0.5;
  const x1 = +totalW * 0.5;

  // Build exact X column partition coordinates spanning [x0 .. x1]
  const xCols = [x0];
  let xCur = x0 + sidePad;
  for (let c = 0; c < numCols - 1; c++) {
    xCur += colWidths[c];
    xCols.push(xCur);
  }
  xCols.push(x1);

  const rowH = bodyCharH + 2.4; // 5.6 mm per parameter row
  const hdrH = hdrCharH + 3.4;  // 7.2 mm header band
  const botMargin = chamfer + 1.4;
  const topMargin = chamfer + 1.4;

  // Build strictly ascending Y band boundaries:
  //   [y0 .. yBands[0]]: bottom chamfered strip (no text)
  //   [yBands[r] .. yBands[r+1]] for r = 0..numRows-1: body rows (bottom-to-top)
  //   [yBands[numRows] .. yBands[numRows+1]]: header band (top)
  //   [yBands[numRows+1] .. y1]: top chamfered strip (no text)
  const totalH = Math.ceil((botMargin + numRows * rowH + hdrH + topMargin) * 2) / 2;
  const y0 = -totalH * 0.5;
  const y1 = +totalH * 0.5;

  const yBands = [];
  let yCur = y0 + botMargin;
  for (let r = 0; r <= numRows; r++) {
    yBands.push(yCur);
    yCur += rowH;
  }
  const yHdrBot = yBands[numRows];
  const yHdrTop = yHdrBot + hdrH;
  yBands.push(yHdrTop);

  // Outer chamfered slab polygon with exact split vertices at every yBands[k] along left & right walls!
  const outerPts = [
    { x: x0 + chamfer, y: y0 },
    { x: x1 - chamfer, y: y0 },
    { x: x1, y: y0 + chamfer }
  ];
  for (let k = 0; k < yBands.length; k++) {
    outerPts.push({ x: x1, y: yBands[k] });
  }
  outerPts.push(
    { x: x1, y: y1 - chamfer },
    { x: x1 - chamfer, y: y1 },
    { x: x0 + chamfer, y: y1 },
    { x: x0, y: y1 - chamfer }
  );
  for (let k = yBands.length - 1; k >= 0; k--) {
    outerPts.push({ x: x0, y: yBands[k] });
  }
  outerPts.push({ x: x0, y: y0 + chamfer });
  const outerPoly = ensureCCW2D(outerPts);

  // Corner keyring / zip-tie hole inside the header band (left side)
  const holeR = 1.8;
  const holeX = x0 + 4.8;
  const holeY = 0.5 * (yHdrBot + yHdrTop);
  const ringHole = includeKeyringHole ? makeCircle2D(holeX, holeY, holeR, 24) : null;

  const mb = new ManifoldMeshBuilder();

  // 1. Bottom face (z = 0), outer vertical walls, and optional keyring bore wall
  mb.addTriangulatedZ(outerPoly, ringHole ? [ringHole] : [], 0, false);
  mb.addWallLoop(outerPoly, 0, slabThickness, false);
  if (ringHole) {
    mb.addWallLoop(ringHole, 0, slabThickness, true);
  }

  // 2. Top face: Bottom chamfered margin strip [y0 .. yBands[0]] (top edge split at xCols)
  {
    const stripPts = [
      { x: x0 + chamfer, y: y0 },
      { x: x1 - chamfer, y: y0 },
      { x: x1, y: y0 + chamfer },
      { x: x1, y: yBands[0] }
    ];
    for (let c = xCols.length - 2; c >= 1; c--) {
      stripPts.push({ x: xCols[c], y: yBands[0] });
    }
    stripPts.push(
      { x: x0, y: yBands[0] },
      { x: x0, y: y0 + chamfer }
    );
    mb.addTriangulatedZ(ensureCCW2D(stripPts), [], slabThickness, true);
  }

  // 3. Top face: Body rows (top row = row index 0 visually, bottom row = numRows - 1)
  for (let r = 0; r < numRows; r++) {
    const yLo = yBands[r];
    const yHi = yBands[r + 1];
    const visualRow = (numRows - 1) - r; // Reading order top-to-bottom!
    const textCY = 0.5 * (yLo + yHi);

    for (let c = 0; c < numCols; c++) {
      const cx0 = xCols[c];
      const cx1 = xCols[c + 1];
      const cellPoly = ensureCCW2D([
        { x: cx0, y: yLo },
        { x: cx1, y: yLo },
        { x: cx1, y: yHi },
        { x: cx0, y: yHi }
      ]);

      const idx = visualRow * numCols + c;
      const str = idx < cellStrings.length ? cellStrings[idx] : '';
      let loops = [];
      if (str) {
        const usableW = (cx1 - cx0) - 2.2;
        const measured = measureStencilTextBox(str, bodyCharW, bodyCharH, bodyStroke, bodyGap);
        const scale = measured.width > usableW ? (usableW / measured.width) : 1.0;
        const textCX = 0.5 * (cx0 + cx1);
        loops = buildStencilTextLoops(
          str,
          textCX,
          textCY,
          bodyCharW * scale,
          bodyCharH * Math.max(0.78, scale),
          Math.max(0.38, bodyStroke * scale),
          bodyGap * scale
        );
      }

      mb.addTriangulatedZ(cellPoly, loops, slabThickness, true);
      if (loops.length > 0) {
        addEngravedStencilPockets(mb, loops, slabThickness, engraveDepth, true);
      }
    }
  }

  // 4. Top face: Header band [yHdrBot .. yHdrTop] (bottom edge has exact xCols split vertices!)
  {
    const hdrPts = [];
    for (let c = 0; c < xCols.length; c++) {
      hdrPts.push({ x: xCols[c], y: yHdrBot });
    }
    hdrPts.push(
      { x: x1, y: yHdrTop },
      { x: x0, y: yHdrTop }
    );
    const hdrPoly = ensureCCW2D(hdrPts);

    const textLeft = includeKeyringHole ? (holeX + holeR + 3.0) : (x0 + 3.2);
    const textRight = x1 - 3.2;
    const usableHdrW = Math.max(10.0, textRight - textLeft);
    const hdrScale = hdrBox.width > usableHdrW ? (usableHdrW / hdrBox.width) : 1.0;
    const hdrCX = 0.5 * (textLeft + textRight);
    const hdrCY = 0.5 * (yHdrBot + yHdrTop);

    const hdrLoops = buildStencilTextLoops(
      headerText,
      hdrCX,
      hdrCY,
      hdrCharW * hdrScale,
      hdrCharH * Math.max(0.8, hdrScale),
      Math.max(0.42, hdrStroke * hdrScale),
      hdrGap * hdrScale
    );

    const hdrHoles = ringHole ? [ringHole, ...hdrLoops] : hdrLoops;
    mb.addTriangulatedZ(hdrPoly, hdrHoles, slabThickness, true);
    addEngravedStencilPockets(mb, hdrLoops, slabThickness, engraveDepth, true);
  }

  // 5. Top face: Top chamfered margin strip [yHdrTop .. y1]
  {
    const topStrip = ensureCCW2D([
      { x: x0, y: yHdrTop },
      { x: x1, y: yHdrTop },
      { x: x1, y: y1 - chamfer },
      { x: x1 - chamfer, y: y1 },
      { x: x0 + chamfer, y: y1 },
      { x: x0, y: y1 - chamfer }
    ]);
    mb.addTriangulatedZ(topStrip, [], slabThickness, true);
  }

  mb.ensureOutwardWinding();
  mb.shiftToBedOrigin(true);

  const filename = decorateFilename(`00_${report.projectId}_spec_tag.stl`, project, params);
  return createPart({
    id: 'spec_tag_slab',
    name: `3D Engraved Spec Tag Slab (${report.shortName} v${report.version})`,
    category: 'metadata',
    filename,
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0x94a3b8,
    roughness: 0.42,
    metalness: 0.12,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: `Print flat on Z=0 (${slabThickness.toFixed(1)} mm thick, 0.20 mm layers, ZERO supports). Engraved with ${report.shortName} v${report.version} and all ${entries.length} active settings (* marks settings changed from default).`
  });
}

/**
 * Combines a primary printable mesh with a 3D Spec Tag Slab placed cleanly flat on Z=0
 * beside the primary mesh (zero overlap, compact overall bed footprint).
 */
export function appendSpecTagToMesh(primaryMesh, specTagMesh, gap = 6.0) {
  const combined = new ManifoldMeshBuilder();
  const pb = primaryMesh.getBounds();
  const sb = specTagMesh.getBounds();

  // Add primary mesh shifted so its bottom rests at Z = 0
  combined.appendTransformed(primaryMesh, 0, 0, -pb.minZ);

  // Pick whichever side (-Y below or +X right) keeps the combined bounding box more square/compact
  const candBelowW = Math.max(pb.sizeX, sb.sizeX);
  const candBelowD = pb.sizeY + gap + sb.sizeY;
  const candRightW = pb.sizeX + gap + sb.sizeX;
  const candRightD = Math.max(pb.sizeY, sb.sizeY);

  const belowMaxDim = Math.max(candBelowW, candBelowD);
  const rightMaxDim = Math.max(candRightW, candRightD);

  if (belowMaxDim <= rightMaxDim) {
    // Place centered in X directly in front (-Y) of the primary mesh
    const dx = 0.5 * (pb.minX + pb.maxX) - 0.5 * (sb.minX + sb.maxX);
    const dy = (pb.minY - gap) - sb.maxY;
    combined.appendTransformed(specTagMesh, dx, dy, -sb.minZ);
  } else {
    // Place centered in Y directly to the right (+X) of the primary mesh
    const dx = (pb.maxX + gap) - sb.minX;
    const dy = 0.5 * (pb.minY + pb.maxY) - 0.5 * (sb.minY + sb.maxY);
    combined.appendTransformed(specTagMesh, dx, dy, -sb.minZ);
  }

  combined.shiftToBedOrigin(true);
  return combined;
}
