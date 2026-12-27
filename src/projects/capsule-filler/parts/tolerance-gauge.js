/**
 * Configurable Multi-Size Capsule & Hardware Tolerance Gauge Suite.
 *
 * Board 1 — Configurable Capsule Size & Clearance Matrix (PETG / PLA Tough+):
 *   User selects ANY combination of the 10 standard capsule sizes (000, 00el, 00, 0el, 0, 1, 2, 3, 4, 5)
 *   plus start clearance, step increment, step count (3–7), and optional Middle-Plate retention row!
 *   Each selected capsule size prints:
 *     - Row B: Body through-holes (bodyOD + tol) with 45° entry chamfer
 *     - Row C: Blind Cap pockets (capOD + tol, 5.5 mm deep) with Ø2.8 mm bottom push-out relief bore
 *     - Row M (optional): Stepped Middle-Plate funnel (narrow body-pass throat flaring 45° to cap bore)
 *
 * Board 2 — Linear Slide, M4 Hardware & Thumb-Cap Fit Gauge (PETG / PLA Tough+):
 *   4 stepped linear guide bores + companion printed Ø9.4 mm test peg + 4 stepped M4 bolt/hex-nut
 *   pockets + dual M4 SHCS / Hex head press-fit test sockets.
 *
 * Board 3 — Single Bambu TPU Bellows Spring Test Sample (TPU):
 *   Prints 1 single spring (~10 min) so you can test squeeze feel & rebound with your exact TPU spool
 *   and tune Spring Wall Thickness before printing the full set of 4.
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeCircle2D,
  makeHex2D,
  makeToothedRing2D
} from '../../../cad/geom2d.js';
import { addLoftRingWall, addRevolveProfile } from '../../../cad/primitives.js';
import {
  buildStencilTextLoops,
  addEngravedStencilPockets
} from '../../../cad/stencil-text.js';
import { createPart } from '../../../cad/part-contract.js';
import { CAPSULE_SIZES, getSelectedGaugeSizes } from '../params.js';
import { buildTpuSpring } from './tools-and-springs.js';

const GAUGE_SEGS = 28;

/**
 * Chamfered-nose gauge board contour: larger 45° bevel on the -X (tightest) nose
 * so orientation is unmistakable visually and by touch.
 */
function makeGaugeBoardPoly(xMin, xMax, yMin, yMax, noseChamf = 5.0, tailChamf = 2.2) {
  return ensureCCW2D([
    { x: xMin + noseChamf, y: yMin },
    { x: xMax - tailChamf, y: yMin },
    { x: xMax,             y: yMin + tailChamf },
    { x: xMax,             y: yMax - tailChamf },
    { x: xMax - tailChamf, y: yMax },
    { x: xMin + noseChamf, y: yMax },
    { x: xMin,             y: yMax - noseChamf },
    { x: xMin,             y: yMin + noseChamf }
  ]);
}

function formatTolLabel(tolMm) {
  // Compact zero-island stencil label, e.g. ".10", ".16", ".22" (fits neatly above narrow columns!)
  const str = tolMm.toFixed(2);
  return str.startsWith('0.') ? str.slice(1) : str;
}

// =========================================================================
// BOARD 1: CONFIGURABLE MULTI-SIZE CAPSULE TOLERANCE MATRIX
// =========================================================================
function buildBoard1CapsuleMatrix(params, L) {
  let selectedCodes = getSelectedGaugeSizes(params);
  let fellBackToActive = false;
  if (selectedCodes.length === 0) {
    selectedCodes = [params.capsuleSize];
    fellBackToActive = true;
  }

  const steps = [];
  for (let i = 0; i < params.gaugeStepCount; i++) {
    steps.push(Math.round((params.gaugeTolMin + i * params.gaugeTolStep) * 1000) / 1000);
  }
  const nCols = steps.length;
  const maxTol = steps[steps.length - 1];
  const includeMid = Boolean(params.gaugeIncludeMiddleTest);

  const sizeEntries = selectedCodes.map(code => CAPSULE_SIZES[code]).filter(Boolean);
  const maxCapOD = Math.max(...sizeEntries.map(s => s.capOD));

  const boardH = 7.4;
  const capPocketDepth = 5.2;
  const zCapFloor = boardH - capPocketDepth;
  const pushOutR = 1.4; // Ø2.8 mm push-out relief hole under every cap pocket!
  const chamf = 0.45;
  const zChamf0 = boardH - chamf;
  const engraveD = 0.65;

  // Column spacing (generous wall & clean header spacing across all sizes)
  const colPitch = Math.max(13.2, Math.ceil((maxCapOD + maxTol + 3.4) * 2) / 2);
  const leftLabelW = 19.0;  // Room for "00EL" / "000" size badge on -X side
  const rightTagW = 8.5;    // Room for "B", "C", "M" sub-row markers on +X side

  const gridW = (nCols - 1) * colPitch;
  const firstColX = -gridW * 0.5 + (leftLabelW - rightTagW) * 0.5;
  const colXs = steps.map((_, idx) => firstColX + idx * colPitch);

  const xMin = colXs[0] - (maxCapOD * 0.5 + maxTol * 0.5) - leftLabelW;
  const xMax = colXs[nCols - 1] + (maxCapOD * 0.5 + maxTol * 0.5) + rightTagW;

  // Compute Y positions per capsule size band (top -> bottom, largest -> smallest)
  const headerBandH = 10.5;
  const bandGap = 4.6;
  const bands = [];
  let yCursor = 0;

  for (let b = 0; b < sizeEntries.length; b++) {
    const cap = sizeEntries[b];
    const maxHoleDia = cap.capOD + maxTol + (includeMid ? 0.12 : 0) + chamf * 2;
    const subPitch = Math.max(9.6, Math.ceil((maxHoleDia + 2.2) * 2) / 2);
    const subCount = includeMid ? 3 : 2;
    const halfBand = ((subCount - 1) * subPitch) * 0.5 + maxHoleDia * 0.5 + 1.2;

    if (b > 0) yCursor -= bandGap;
    const yTop = yCursor;
    const yCenter = yTop - halfBand;
    const yBot = yTop - halfBand * 2;
    yCursor = yBot;

    const subYs = [];
    for (let s = 0; s < subCount; s++) {
      subYs.push(yCenter + ((subCount - 1) * 0.5 - s) * subPitch);
    }
    bands.push({ cap, subPitch, subYs, yCenter, yTop, yBot });
  }

  const yMax = headerBandH;
  const yMin = yCursor - 4.2;
  const outerPoly = makeGaugeBoardPoly(xMin, xMax, yMin, yMax, 5.2, 2.2);

  const mb = new ManifoldMeshBuilder();
  const botHoles = [];
  const topHoles = [];
  const textLoops = [];

  // Top column tolerance headers (".10", ".16", ".22", ...)
  const headerY = headerBandH - 5.0;
  for (let c = 0; c < nCols; c++) {
    const lbl = formatTolLabel(steps[c]);
    const loops = buildStencilTextLoops(lbl, colXs[c], headerY, 2.1, 3.4, 0.50, 0.40);
    for (let k = 0; k < loops.length; k++) textLoops.push(loops[k]);
  }
  // Left corner header "+MM"
  {
    const loops = buildStencilTextLoops('+MM', xMin + 10.2, headerY, 2.0, 3.2, 0.48, 0.38);
    for (let k = 0; k < loops.length; k++) textLoops.push(loops[k]);
  }

  // Emit all hole rows for every selected capsule size
  for (let b = 0; b < bands.length; b++) {
    const { cap, subYs, yCenter } = bands[b];
    const yBody = subYs[0];
    const yCap = subYs[1];
    const yMid = includeMid ? subYs[2] : null;

    // Left size code stencil ("000", "00EL", "00", "0", "1"...)
    const isLongCode = cap.stencil.length >= 4;
    const sizeCharW = isLongCode ? 2.1 : 2.6;
    const sizeLoops = buildStencilTextLoops(cap.stencil, xMin + 9.8, yCenter, sizeCharW, 4.2, 0.54, 0.42);
    for (let k = 0; k < sizeLoops.length; k++) textLoops.push(sizeLoops[k]);

    // Right sub-row markers ("B", "C", optional "M")
    const tagX = xMax - 4.4;
    const tagB = buildStencilTextLoops('B', tagX, yBody, 1.9, 3.0, 0.46, 0.30);
    const tagC = buildStencilTextLoops('C', tagX, yCap, 1.9, 3.0, 0.46, 0.30);
    for (let k = 0; k < tagB.length; k++) textLoops.push(tagB[k]);
    for (let k = 0; k < tagC.length; k++) textLoops.push(tagC[k]);
    if (includeMid) {
      const tagM = buildStencilTextLoops('M', tagX, yMid, 1.9, 3.0, 0.46, 0.30);
      for (let k = 0; k < tagM.length; k++) textLoops.push(tagM[k]);
    }

    for (let c = 0; c < nCols; c++) {
      const cx = colXs[c];
      const tol = steps[c];

      // 1) Row B: Body through-hole (bodyOD + tol) with 45° top entry chamfer
      const rBody = (cap.bodyOD + tol) * 0.5;
      const bodyBot = makeCircle2D(cx, yBody, rBody, GAUGE_SEGS);
      const bodyTop = makeCircle2D(cx, yBody, rBody + chamf, GAUGE_SEGS);
      botHoles.push(bodyBot);
      topHoles.push(bodyTop);
      mb.addWallLoop(bodyBot, 0, zChamf0, true);
      addLoftRingWall(mb, bodyBot, bodyTop, zChamf0, boardH, true);

      // 2) Row C: Blind Cap pocket (capOD + tol, 5.2 mm deep) + Ø2.8 mm push-out relief bore!
      const rCap = (cap.capOD + tol) * 0.5;
      const reliefPoly = makeCircle2D(cx, yCap, pushOutR, 20);
      const capBore = makeCircle2D(cx, yCap, rCap, GAUGE_SEGS);
      const capMouth = makeCircle2D(cx, yCap, rCap + chamf, GAUGE_SEGS);
      botHoles.push(reliefPoly);
      topHoles.push(capMouth);

      mb.addWallLoop(reliefPoly, 0, zCapFloor, true);
      mb.addTriangulatedZ(capBore, [reliefPoly], zCapFloor, true);
      mb.addWallLoop(capBore, zCapFloor, zChamf0, true);
      addLoftRingWall(mb, capBore, capMouth, zChamf0, boardH, true);

      // 3) Row M (optional): Stepped Middle-Plate funnel (narrow body-pass throat at Z=0 -> 45° flare -> wide cap bore!)
      if (includeMid) {
        const throatDia = Math.max(cap.bodyOD + Math.min(tol, 0.22), cap.capOD - 0.10);
        const rThroat = throatDia * 0.5;
        const rMidCap = Math.max((cap.capOD + tol + 0.08) * 0.5, rThroat + 0.14);
        const zFlare0 = 0.40;
        const zFlare1 = Math.min(zChamf0 - 0.5, zFlare0 + Math.max(0.24, rMidCap - rThroat));

        const throatPoly = makeCircle2D(cx, yMid, rThroat, GAUGE_SEGS);
        const midCapPoly = makeCircle2D(cx, yMid, rMidCap, GAUGE_SEGS);
        const midMouthPoly = makeCircle2D(cx, yMid, rMidCap + chamf, GAUGE_SEGS);
        botHoles.push(throatPoly);
        topHoles.push(midMouthPoly);

        mb.addWallLoop(throatPoly, 0, zFlare0, true);
        addLoftRingWall(mb, throatPoly, midCapPoly, zFlare0, zFlare1, true);
        mb.addWallLoop(midCapPoly, zFlare1, zChamf0, true);
        addLoftRingWall(mb, midCapPoly, midMouthPoly, zChamf0, boardH, true);
      }
    }
  }

  // Emit outer walls, bottom cap, top cap, and engraved stencil pockets
  mb.addWallLoop(outerPoly, 0, boardH, false);
  mb.addTriangulatedZ(outerPoly, botHoles, 0, false);
  mb.addTriangulatedZ(outerPoly, [...topHoles, ...textLoops], boardH, true);
  addEngravedStencilPockets(mb, textLoops, boardH, engraveD, true);

  mb.ensureOutwardWinding();
  mb.shiftToBedOrigin(true);

  const codesList = selectedCodes.join(', ');
  const codesSlug = selectedCodes.join('_').toLowerCase();
  const stepStr = steps.map(s => `+${s.toFixed(2)}`).join(' / ');

  return createPart({
    id: 'gauge_capsule_matrix',
    name: `Board 1: Capsule Tolerance Matrix (${codesList})`,
    category: 'calibration',
    filename: `capsule_gauge_matrix_${codesSlug}.stl`,
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0xf59e0b,
    roughness: 0.38,
    metalness: 0.10,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: `Print flat on Z=0 in the SAME PETG or PLA Tough+ you will use for the plates (0.16–0.20 mm layers, 3 walls, zero supports). Rows: B = Body through-hole, C = Cap pocket (with bottom push-out hole)${includeMid ? ', M = Stepped Middle-Plate test (body passes up from bottom; cap catches from top)' : ''}. Columns sweep diametral clearances ${stepStr} mm. Pick the snuggest smooth drop-fit for Body & Cap and enter those values into Body Clearance & Cap Clearance!`,
    meta: {
      material: 'PETG',
      boardGroup: 'calibration',
      boardNumber: 1,
      boardLabel: `1 · Capsules (${selectedCodes.length})`,
      boardSummary: `${selectedCodes.length} size${selectedCodes.length === 1 ? '' : 's'} (${codesList}) × ${nCols} clearances (${stepStr} mm)${includeMid ? ' · B/C/M rows' : ' · B/C rows'}${fellBackToActive ? ' [auto-fallback to active size]' : ''}`
    }
  });
}

// =========================================================================
// BOARD 2: LINEAR SLIDE, M4 HARDWARE & THUMB-CAP FIT GAUGE
// =========================================================================
function buildBoard2HardwareAndSlide(params, L) {
  const slideSteps = [0.12, 0.18, 0.24, 0.32];
  const boltSteps = [0.12, 0.18, 0.24, 0.32];
  const refColR = L.guideCols[0].r; // Ø9.4 mm Left linear guide column

  const boardH = 7.4;
  const nutFloorZ = 3.2;
  const engraveD = 0.65;
  const pitchX = 18.0;

  const colXs = [-1.5, -0.5, 0.5, 1.5].map(u => u * pitchX);
  const slideRowY = 10.5;
  const slideLblY = slideRowY - refColR - 4.0;
  const m4RowY = -9.5;
  const m4LblY = m4RowY - 5.2 - 3.6;

  // Extra +X column on the same board for the 2 M4 Thumb-Cap press-fit test sockets (SHCS & Hex)
  const capColX = colXs[3] + 19.5;
  const xMin = colXs[0] - 13.0;
  const xMax = capColX + 10.5;
  const yMax = slideRowY + refColR + 5.8;
  const yMin = m4LblY - 4.2;

  const outerPoly = makeGaugeBoardPoly(xMin, xMax, yMin, yMax, 4.5, 2.2);
  const mb = new ManifoldMeshBuilder();

  const botHoles = [];
  const topHoles = [];
  const textLoops = [];

  // Row 1: 4 stepped linear guide column bores around Ø9.4 mm
  for (let i = 0; i < slideSteps.length; i++) {
    const cx = colXs[i];
    const tol = slideSteps[i];
    const r = refColR + tol;
    const poly = makeCircle2D(cx, slideRowY, r, 32);
    botHoles.push(poly);
    topHoles.push(poly);
    mb.addWallLoop(poly, 0, boardH, true);

    const lbl = formatTolLabel(tol);
    const loops = buildStencilTextLoops(lbl, cx, slideLblY, 2.0, 3.2, 0.48, 0.38);
    for (let k = 0; k < loops.length; k++) textLoops.push(loops[k]);
  }

  // Row 2: 4 stepped M4 clearance bores + top-drop captive M4 hex nut pockets
  for (let i = 0; i < boltSteps.length; i++) {
    const cx = colXs[i];
    const tol = boltSteps[i];
    const borePoly = makeCircle2D(cx, m4RowY, 2.0 + tol, 24);
    const hexPoly = makeHex2D(cx, m4RowY, L.m4NutAF + tol * 1.1, 0);
    botHoles.push(borePoly);
    topHoles.push(hexPoly);

    mb.addWallLoop(borePoly, 0, nutFloorZ, true);
    mb.addTriangulatedZ(hexPoly, [borePoly], nutFloorZ, true);
    mb.addWallLoop(hexPoly, nutFloorZ, boardH, true);

    const lbl = formatTolLabel(tol);
    const loops = buildStencilTextLoops(lbl, cx, m4LblY, 2.0, 3.2, 0.48, 0.38);
    for (let k = 0; k < loops.length; k++) textLoops.push(loops[k]);
  }

  // Right column: M4 SHCS (top) & M4 Hex (bottom) thumb-cap press-fit test sockets
  const shcsSock = makeToothedRing2D(capColX, slideRowY, 6, 3.62, 3.44, 0.35);
  const hexSock = makeHex2D(capColX, m4RowY, 6.9 + Math.min(0.18, params.boltClearance * 0.75), 0);
  const sockFloorZ = boardH - 4.0;
  topHoles.push(shcsSock, hexSock);

  mb.addTriangulatedZ(shcsSock, [], sockFloorZ, true);
  mb.addWallLoop(shcsSock, sockFloorZ, boardH, true);
  mb.addTriangulatedZ(hexSock, [], sockFloorZ, true);
  mb.addWallLoop(hexSock, sockFloorZ, boardH, true);

  for (const [txt, ty] of [['SHCS', slideLblY], ['HEX', m4LblY]]) {
    const loops = buildStencilTextLoops(txt, capColX, ty, 1.8, 3.0, 0.45, 0.34);
    for (let k = 0; k < loops.length; k++) textLoops.push(loops[k]);
  }

  mb.addWallLoop(outerPoly, 0, boardH, false);
  mb.addTriangulatedZ(outerPoly, botHoles, 0, false);
  mb.addTriangulatedZ(outerPoly, [...topHoles, ...textLoops], boardH, true);
  addEngravedStencilPockets(mb, textLoops, boardH, engraveD, true);

  // Separate single-shell companion Ø9.4 mm Linear Guide Test Peg printed right beside the board (+X)!
  const pegX = xMax + 11.0;
  const pegY = 0;
  addRevolveProfile(
    mb,
    [
      { r: 0,           z: 0.0 },
      { r: 6.8,         z: 0.0 },
      { r: 7.2,         z: 0.4 },
      { r: 7.2,         z: 2.6 },
      { r: 6.8,         z: 3.0 },
      { r: refColR + 0.5, z: 3.0 },
      { r: refColR,     z: 3.5 },
      { r: refColR,     z: 17.0 },
      { r: refColR - 1.0, z: 18.0 },
      { r: 0,           z: 18.0 }
    ],
    { segments: 28, cx: pegX, cy: pegY, closedLoop: false }
  );

  mb.ensureOutwardWinding();
  mb.shiftToBedOrigin(true);

  return createPart({
    id: 'gauge_hardware_slide',
    name: 'Board 2: Linear Slide, M4 Nut & Thumb-Cap Fit Gauge',
    category: 'calibration',
    filename: 'capsule_gauge_hardware_slide.stl',
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0x38bdf8,
    roughness: 0.40,
    metalness: 0.12,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: 'Print flat on Z=0 in PETG or PLA Tough+ (0.20 mm layers, zero supports). Top row + detachable Ø9.4 mm test peg dials in Guide Slide Clearance (+0.12 → +0.32 mm); bottom row dials in M4 bolt & hex nut clearance (+0.12 → +0.32 mm); right sockets test M4 SHCS & Hex thumb-cap press-fit.',
    meta: {
      material: 'PETG',
      boardGroup: 'calibration',
      boardNumber: 2,
      boardLabel: '2 · M4 & Slide',
      boardSummary: 'Linear guide bores (+0.12..+0.32 mm) + Ø9.4 test peg + M4 bolt/hex nut pockets + SHCS/Hex thumb-cap sockets'
    }
  });
}

// =========================================================================
// BOARD 3: SINGLE BAMBU TPU BELLOWS SPRING TEST SAMPLE
// =========================================================================
function buildBoard3TpuSpringSample(params, L) {
  const springMesh = buildTpuSpring(params, L);
  return createPart({
    id: 'gauge_tpu_spring_sample',
    name: `Board 3: Single TPU Bellows Spring Sample (Wall ${L.springWallT.toFixed(2)} mm · Size ${L.cap.code})`,
    category: 'calibration',
    filename: `capsule_gauge_tpu_spring_sample_${L.cap.code}_w${L.springWallT.toFixed(2)}.stl`,
    mesh: springMesh,
    printable: true,
    qty: 1,
    color: 0xf97316,
    roughness: 0.65,
    metalness: 0.0,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: `Print upright on Z=0 in Bambu TPU 95A / 95A HF / 90A (0.20 mm layers, 3 walls / 100% wall flow, slow 25–35 mm/s, ZERO supports). Squeeze between thumb & finger to check spring force across ${L.stroke.toFixed(1)} mm stroke (${L.springFreeH.toFixed(1)} → ${L.springCompH.toFixed(1)} mm) and adjust TPU Spring Wall Thickness before printing all 4.`,
    meta: {
      material: 'TPU',
      boardGroup: 'calibration',
      boardNumber: 3,
      boardLabel: '3 · TPU Spring',
      boardSummary: `1× Size ${L.cap.code} TPU bellows spring (H=${L.springFreeH.toFixed(1)} mm, wall=${L.springWallT.toFixed(2)} mm, ${L.springCompPct}% max compression)`
    }
  });
}

/**
 * Arranges all 3 gauge boards cleanly in gallery view (non-overlapping XY grid on Z=0).
 */
export function buildCapsuleToleranceGauge(params, L) {
  const board1 = buildBoard1CapsuleMatrix(params, L);
  const board2 = buildBoard2HardwareAndSlide(params, L);
  const board3 = buildBoard3TpuSpringSample(params, L);

  // Place Board 1 prominently at top, Board 2 & Board 3 neatly side-by-side below it
  const gapY = 18.0;
  const gapX = 18.0;
  const b1D = board1.bounds.sizeY;
  const botRowD = Math.max(board2.bounds.sizeY, board3.bounds.sizeY);
  const totalD = b1D + gapY + botRowD;

  const y1 = totalD * 0.5 - b1D * 0.5;
  const yBot = -totalD * 0.5 + botRowD * 0.5;

  const botRowW = board2.bounds.sizeX + gapX + board3.bounds.sizeX;
  const x2 = -botRowW * 0.5 + board2.bounds.sizeX * 0.5;
  const x3 = botRowW * 0.5 - board3.bounds.sizeX * 0.5;

  board1.assemblyTransform = { position: [0, y1, 0], rotation: [0, 0, 0], pivot: [0, 0, 0] };
  board2.assemblyTransform = { position: [x2, yBot, 0], rotation: [0, 0, 0], pivot: [0, 0, 0] };
  board3.assemblyTransform = { position: [x3, yBot, 0], rotation: [0, 0, 0], pivot: [0, 0, 0] };

  const parts = [board1, board2, board3];
  const selectedCodes = getSelectedGaugeSizes(params);
  const shownCodes = selectedCodes.length > 0 ? selectedCodes : [params.capsuleSize];

  const steps = [];
  for (let i = 0; i < params.gaugeStepCount; i++) {
    steps.push(Math.round((params.gaugeTolMin + i * params.gaugeTolStep) * 1000) / 1000);
  }

  return {
    parts,
    primaryPart: board1,
    steps,
    summary: `Board 1: Capsule Matrix (${shownCodes.join(', ')}) × ${params.gaugeStepCount} clearances • Board 2: M4 & Slide • Board 3: 1× TPU Spring`
  };
}
