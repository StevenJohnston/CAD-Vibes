/**
 * Capsule Filler Ergonomic Tools, Bambu TPU Springs, Feet, Fastener Caps & Reference Models:
 *   05. Anti-Spill Powder Guard with Sculpted Front Pour-Back Spout
 *   06. 10×10 Funnel Alignment Loader Tray (self-orienting 45° funnels + corner pour spout)
 *   07. 10×10 Monolithic Easy-Clean Powder Tamper (single-shell stitched pins, zero supports)
 *   08. Ergonomic Powder Spreader / Scraper Card
 *   09. Bambu TPU 95A Hollow Accordion Bellows Compression Spring (qty 4)
 *   10. Bambu TPU 95A Snap-In Non-Slip Corner Foot Pad (qty 4)
 *   11a. Tool-Free M4 Bolt Head Press-Fit Thumb Cap (qty 4, m4-bolts mode)
 *   11b. Flat-Printed Quarter-Turn Bayonet Lock Pin (qty 4, zero-hardware mode)
 *   Ref: M4 Machine/Hex Screw & Hex Nut visual hardware + Sample Capsules preview geometry
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeCircle2D,
  makeRect2D,
  makeRoundedRect2D,
  makeHex2D,
  makeToothedRing2D
} from '../../../cad/geom2d.js';
import {
  addLoftRingWall,
  addRevolveProfile,
  addCylinder
} from '../../../cad/primitives.js';
import {
  buildNormalTextShapes,
  measureNormalTextBox,
  addEngravedNormalText
} from '../../../cad/normal-text.js';
import {
  makeSquarePlatePoly,
  makeEdgeTabbedRect2D,
  handleTabHalfW
} from './press-plates.js';

const HOLE_SEGS = 24;

/**
 * Generates paired 1-to-1 inner & outer rounded-rectangle loops with identical vertex count
 * and angular correspondence so a sculpted variable-height spill/shaker wall stitches cleanly
 * for both square (2×2, 10×10) and rectangular (2×4, 4×6) grids.
 */
function makePairedRoundedRectLoops(innerHalfX, innerHalfY, outerHalfX, outerHalfY, innerR, outerR, edgeSegs = 8, cornerSegs = 6) {
  const sampleRounded = (halfX, halfY, r) => {
    const cr = Math.max(0.5, Math.min(r, halfX - 0.5, halfY - 0.5));
    const sx = halfX - cr;
    const sy = halfY - cr;
    const pts = [];
    // Walk CCW starting from front-right corner start (+sx, -halfY)
    const corners = [
      { cx:  sx, cy: -sy, a0: -Math.PI * 0.5, a1: 0 },
      { cx:  sx, cy:  sy, a0: 0,              a1: Math.PI * 0.5 },
      { cx: -sx, cy:  sy, a0: Math.PI * 0.5,  a1: Math.PI },
      { cx: -sx, cy: -sy, a0: Math.PI,        a1: Math.PI * 1.5 }
    ];
    for (let c = 0; c < 4; c++) {
      const cor = corners[c];
      const nxt = corners[(c + 1) % 4];
      // Corner arc (0 .. cornerSegs inclusive -> skip last so edge starts cleanly)
      for (let i = 0; i < cornerSegs; i++) {
        const a = cor.a0 + (i / cornerSegs) * (cor.a1 - cor.a0);
        pts.push({ x: cor.cx + Math.cos(a) * cr, y: cor.cy + Math.sin(a) * cr });
      }
      // Straight edge to start of next corner
      const p0 = { x: cor.cx + Math.cos(cor.a1) * cr, y: cor.cy + Math.sin(cor.a1) * cr };
      const p1 = { x: nxt.cx + Math.cos(nxt.a0) * cr, y: nxt.cy + Math.sin(nxt.a0) * cr };
      for (let i = 0; i < edgeSegs; i++) {
        const t = i / edgeSegs;
        pts.push({ x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t });
      }
    }
    return pts;
  };

  return {
    inner: sampleRounded(innerHalfX, innerHalfY, innerR),
    outer: sampleRounded(outerHalfX, outerHalfY, outerR)
  };
}

/**
 * Emits a watertight variable-height perimeter wall ring rising from `zBase` with a smooth
 * cosine-eased front-center pouring spout dip (at X = 0, Y < 0).
 */
function addSculptedWallRing(mb, innerPoly, outerPoly, zBase, wallH, spoutDipZ, spoutHalfW = 16.0, frontEdgeThreshY = -2.0) {
  const n = innerPoly.length;
  const zTopArr = new Array(n);

  for (let i = 0; i < n; i++) {
    const p = innerPoly[i];
    let zT = zBase + wallH;
    // Smooth cosine pour-spout valley centered on front edge (-Y)
    if (p.y <= frontEdgeThreshY && Math.abs(p.x) < spoutHalfW) {
      const u = Math.abs(p.x) / spoutHalfW; // 0 at center -> 1 at spout edge
      const blend = 0.5 * (1 + Math.cos(Math.PI * u)); // 1 at center -> 0 at edge
      zT = zBase + wallH - (wallH - spoutDipZ) * blend;
    }
    zTopArr[i] = zT;
  }

  const iBot = innerPoly.map(p => mb.addVertex(p.x, p.y, zBase));
  const oBot = outerPoly.map(p => mb.addVertex(p.x, p.y, zBase));
  const iTop = innerPoly.map((p, k) => mb.addVertex(p.x, p.y, zTopArr[k]));
  const oTop = outerPoly.map((p, k) => mb.addVertex(p.x, p.y, zTopArr[k]));

  for (let k = 0; k < n; k++) {
    const nxt = (k + 1) % n;
    // Outer wall (+outward normal)
    mb.addQuadIdx(oBot[k], oBot[nxt], oTop[nxt], oTop[k]);
    // Inner wall (+inward normal)
    mb.addQuadIdx(iBot[k], iTop[k], iTop[nxt], iBot[nxt]);
    // Top rim ribbon (+Z normal)
    mb.addQuadIdx(oTop[k], oTop[nxt], iTop[nxt], iTop[k]);
  }
}

// =========================================================================
// 05. ANTI-SPILL POWDER GUARD WITH FRONT POUR-BACK SPOUT
// =========================================================================
export function buildPowderGuard(params, L) {
  const mb = new ManifoldMeshBuilder();
  const innerR = Math.max(1.2, Math.min(5.0, Math.min(L.guardInnerHalfX, L.guardInnerHalfY) - 1.5));
  const outerR = innerR + 2.8;
  // Front pour chute: a flange tab extending past the front edge, under
  // the deepened spout dip. Powder scraped over the dip lands on the
  // chute instead of the bench, then pours back into the bottle when
  // the guard is tipped forward.
  const spoutHalfW = Math.min(16.5, Math.max(4.0, L.guardInnerHalfX - innerR + 0.5));
  const chuteW = Math.min(2 * spoutHalfW, 2 * handleTabHalfW(L.plateHalfX, L.squareCornerR, 2 * spoutHalfW) + 0.01);
  const outerPoly = makeEdgeTabbedRect2D(0, 0, L.plateHalfX * 2, L.plateHalfY * 2, L.squareCornerR, [
    { edge: 'S', len: 12.0, width: chuteW }
  ]);
  const { inner: wallIn, outer: wallOut } = makePairedRoundedRectLoops(
    L.guardInnerHalfX,
    L.guardInnerHalfY,
    L.guardWallOuterHalfX,
    L.guardWallOuterHalfY,
    innerR,
    outerR,
    10,
    6
  );

  const zF = L.guardFlangeT;

  // 2 Body-owner alignment pin bores (FL & RR) lock Powder Guard onto Body Plate so it never slides!
  const pinHoles = L.alignPins
    .filter(p => p.owner === 'body')
    .map(p => {
      const poly = makeCircle2D(p.x, p.y, p.r + params.slideClearance, 24);
      mb.addWallLoop(poly, 0, zF, true);
      return poly;
    });

  // Base flange slab: outerPoly minus wallIn (open powder chamber) & 2 pin holes
  mb.addWallLoop(outerPoly, 0, zF, false);
  mb.addWallLoop(wallIn, 0, zF, true);
  mb.addTriangulatedZ(outerPoly, [wallIn, ...pinHoles], 0, false);

  // Top of outer flange outside the raised wall: outerPoly minus wallOut & 2 pin holes
  mb.addTriangulatedZ(outerPoly, [wallOut, ...pinHoles], zF, true);

  // Sculpted perimeter spill wall rising straight up from wallIn..wallOut with smooth front pour chute!
  // Dip deepened to 0.8 mm above the flange (was 2.2) so scraped powder
  // spills over the lip onto the front chute instead of piling against it.
  const frontThreshY = -(L.guardInnerHalfY - Math.min(1.5, innerR * 0.5));
  addSculptedWallRing(mb, wallIn, wallOut, zF, L.guardWallH, 0.8, spoutHalfW, frontThreshY);

  mb.ensureOutwardWinding();
  return mb;
}

// =========================================================================
// 06. FUNNEL ALIGNMENT LOADER TRAY (N×M)
// =========================================================================
export function buildAlignmentTray(params, L) {
  const mb = new ManifoldMeshBuilder();
  const innerR = Math.max(1.2, Math.min(5.0, Math.min(L.guardInnerHalfX, L.guardInnerHalfY) - 1.5));
  const outerR = innerR + 2.8;
  // Front pour chute (flange tab) under the deepened rim dip, so excess
  // caps roll off the flange instead of scattering onto the bench.
  const spoutHalfW = Math.min(18.0, Math.max(4.0, L.guardInnerHalfX - innerR + 0.5));
  const chuteW = Math.min(2 * spoutHalfW, 2 * handleTabHalfW(L.plateHalfX, L.squareCornerR, 2 * spoutHalfW) + 0.01);
  const outerPoly = makeEdgeTabbedRect2D(0, 0, L.plateHalfX * 2, L.plateHalfY * 2, L.squareCornerR, [
    { edge: 'S', len: 12.0, width: chuteW }
  ]);
  const { inner: wallIn, outer: wallOut } = makePairedRoundedRectLoops(
    L.guardInnerHalfX,
    L.guardInnerHalfY,
    L.guardWallOuterHalfX,
    L.guardWallOuterHalfY,
    innerR,
    outerR,
    10,
    6
  );

  const zF = L.trayFloorT;
  const zFunnelStart = 0.65; // short straight exit collar -> wide 45° self-orienting funnel!

  // N×M wide 45° self-orienting capsule funnels
  const botHoles = [];
  const topHoles = [];
  for (let i = 0; i < L.gridCenters.length; i++) {
    const g = L.gridCenters[i];
    const bLoop = makeCircle2D(g.x, g.y, L.trayBotR, HOLE_SEGS);
    const tLoop = makeCircle2D(g.x, g.y, L.trayTopR, HOLE_SEGS);
    botHoles.push(bLoop);
    topHoles.push(tLoop);
    mb.addWallLoop(bLoop, 0, zFunnelStart, true);
    addLoftRingWall(mb, bLoop, tLoop, zFunnelStart, zF, true);
  }

  // All 4 alignment through-holes (locks concentrically onto BOTH Cap Plate & Body Plate!)
  const alignHoles = L.alignPins.map(p => {
    const poly = makeCircle2D(p.x, p.y, p.r + params.slideClearance, 24);
    mb.addWallLoop(poly, 0, zF, true);
    return poly;
  });

  // Outer perimeter & bottom face
  mb.addWallLoop(outerPoly, 0, zF, false);
  mb.addTriangulatedZ(outerPoly, [...botHoles, ...alignHoles], 0, false);

  // Top face split cleanly along wallIn / wallOut (zero coplanar overlaps!)
  //   1. Inner funnel floor: wallIn minus funnel mouths
  mb.addTriangulatedZ(wallIn, topHoles, zF, true);
  //   2. Outer alignment flange: outerPoly minus wallOut & 4 alignment holes
  mb.addTriangulatedZ(outerPoly, [wallOut, ...alignHoles], zF, true);

  // Sculpted shaker rim wall with smooth front-center excess-capsule pour chute!
  const frontThreshY = -(L.guardInnerHalfY - Math.min(1.5, innerR * 0.5));
  addSculptedWallRing(mb, wallIn, wallOut, zF, L.trayWallH, 0.8, spoutHalfW, frontThreshY);

  mb.ensureOutwardWinding();
  return mb;
}

// =========================================================================
// 07. MONOLITHIC EASY-CLEAN POWDER TAMPER (N×M)
// =========================================================================
export function buildTamperTool(params, L) {
  const mb = new ManifoldMeshBuilder();

  // Ergonomic chamfered palm plate prints flat back-down on Z=0, pins rise straight UP!
  // Crisp corner radii stay strictly outside the corner tamper pin base collars across all sizes (000 -> 5).
  const halfX = L.tamperPlateHalfX;
  const halfY = L.tamperPlateHalfY;
  const h = L.tamperBaseH;
  const minHalf = Math.min(halfX, halfY);
  const gripBevel = Math.min(1.6, Math.max(0.6, minHalf * 0.25));
  const topInset = 0.55;

  const botCR = Math.max(0.6, Math.min(2.6, minHalf - gripBevel - 0.5));
  const midCR = Math.max(0.8, Math.min(3.6, minHalf - 0.5));
  const topCR = Math.max(0.7, Math.min(3.0, minHalf - topInset - 0.5));

  const botPoly = makeRoundedRect2D(0, 0, (halfX - gripBevel) * 2, (halfY - gripBevel) * 2, botCR, 6);
  const midPoly = makeRoundedRect2D(0, 0, halfX * 2, halfY * 2, midCR, 6);
  const topPoly = makeRoundedRect2D(0, 0, (halfX - topInset) * 2, (halfY - topInset) * 2, topCR, 6);

  // 100 single-shell stitched tamper pins with 45° strengthening base collars & domed tips
  const pinSegs = 20;
  const pinR = L.tamperPinR;
  const pinH = L.tamperPinH;
  const collarFillet = Math.min(0.65, (L.pitch * 0.5 - pinR) * 0.42);
  const tipBevel = Math.min(0.65, pinR * 0.34);

  const pinBaseHoles = [];
  for (let i = 0; i < L.gridCenters.length; i++) {
    const g = L.gridCenters[i];
    const r0 = pinR + collarFillet;
    const ring0 = makeCircle2D(g.x, g.y, r0, pinSegs);
    const ring1 = makeCircle2D(g.x, g.y, pinR, pinSegs);
    const ring2 = makeCircle2D(g.x, g.y, pinR * 0.96, pinSegs); // subtle 1° draft for effortless pull-out
    const ring3 = makeCircle2D(g.x, g.y, Math.max(0.5, pinR * 0.96 - tipBevel), pinSegs);
    pinBaseHoles.push(ring0);

    const z0 = h;
    const z1 = h + collarFillet;
    const z2 = h + pinH - tipBevel;
    const z3 = h + pinH;

    addLoftRingWall(mb, ring0, ring1, z0, z1, false);
    addLoftRingWall(mb, ring1, ring2, z1, z2, false);
    addLoftRingWall(mb, ring2, ring3, z2, z3, false);

    // Smooth flat/domed pin tip cap (+Z normal)
    const pole = mb.addVertex(g.x, g.y, z3 + 0.18);
    const tipIdxs = ring3.map(p => mb.addVertex(p.x, p.y, z3));
    for (let s = 0; s < pinSegs; s++) {
      mb.addTriIdx(pole, tipIdxs[s], tipIdxs[(s + 1) % pinSegs]);
    }
  }

  // Ergonomic chamfered palm plate perimeter (all 3 loops have identical vertex count!)
  mb.addTriangulatedZ(botPoly, [], 0, false);
  addLoftRingWall(mb, botPoly, midPoly, 0, gripBevel, false);
  mb.addWallLoop(midPoly, gripBevel, h - topInset, false);
  addLoftRingWall(mb, midPoly, topPoly, h - topInset, h, false);
  mb.addTriangulatedZ(topPoly, pinBaseHoles, h, true);

  mb.ensureOutwardWinding();
  return mb;
}

// =========================================================================
// 08. ERGONOMIC POWDER SPREADER / SCRAPER CARD
// =========================================================================
export function buildPowderSpreader(params, L) {
  const mb = new ManifoldMeshBuilder();
  const W = L.spreaderW;
  const H = L.spreaderH;
  const T = L.spreaderT;
  const bladeT = 1.0;
  const y1 = H * 0.5;

  // Build flat on Z=0 with rounded corners and tapered front scraping lip
  const outerCR = Math.max(1.2, Math.min(4.0, W * 0.25));
  const outerPoly = makeRoundedRect2D(0, 0, W, H, outerCR, 6);

  // Lower flat half (0 .. bladeT) + upper thickened ergonomic spine (bladeT .. T)
  // Floor at 3 mm so compact cards (H ≈ chamber depth) keep a real
  // spine instead of a degenerate sliver.
  const spineH = Math.max(3.0, H - 11.0);
  const spineCY = y1 - spineH * 0.5;
  const spineW = Math.max(W - 1.2, W * 0.85);
  const spineCR = Math.max(0.9, Math.min(3.2, spineW * 0.25));
  const spinePoly = makeRoundedRect2D(0, spineCY, spineW, spineH - 0.8, spineCR, 6);

  // Finger / hang hole — Ø9.2 mm on any spine that can take it (was
  // Ø6.4 mm, too small to hook with a big fingertip). The hole must stay
  // fully inside the card: on compact cards the fixed y1−8.5 centre let
  // the hole poke past the front edge, and the demo sweep then dragged
  // the notch into the guard's flange annulus (coplanar top faces read
  // as penetration). Cap the radius to fit H with 1 mm walls, and clamp
  // the centre inside the card.
  let hangHoleR = spineW >= 16.0 ? 4.6 : (spineW >= 10.5 ? 2.0 : 0);
  if (hangHoleR > 0) hangHoleR = Math.min(hangHoleR, Math.max(0, (H - 2.0) * 0.5));
  const hangHoleCY = hangHoleR > 0
    ? Math.max(-y1 + hangHoleR + 1.0, Math.min(y1 - 8.5, y1 - hangHoleR - 1.0))
    : 0;
  const hangHoles = hangHoleR > 0 ? [makeCircle2D(0, hangHoleCY, hangHoleR, 24)] : [];

  // Auto-fitted normal sans-serif label on the ergonomic spine (shortens to size code on compact 2×2 scrapers!)
  const availTextW = spineW - 4.0;
  let textShapes = [];
  if (availTextW >= 8.0) {
    const fullLabel = `SCRAPER ${L.cap.stencil}`;
    const fullBox = measureNormalTextBox(fullLabel, 2.6, 4.2, 0.60, 0.50);
    const shortLabel = `${L.cap.stencil}`;
    const useFull = fullBox.width <= availTextW * 1.25;
    const labelText = useFull ? fullLabel : shortLabel;
    const nomBox = measureNormalTextBox(labelText, 2.6, 4.2, 0.60, 0.50);
    const s = nomBox.width > availTextW ? (availTextW / nomBox.width) : 1.0;
    const textY = hangHoleR > 0 ? Math.min(2.0, spineCY - 2.5) : spineCY;
    textShapes = buildNormalTextShapes(
      labelText,
      0,
      textY,
      2.6 * s,
      4.2 * s,
      Math.max(0.38, 0.60 * s),
      0.50 * s
    );
  }
  const textOuters = textShapes.map(s => s.outer);

  // Bottom face (flat on Z=0)
  mb.addTriangulatedZ(outerPoly, hangHoles, 0, false);
  mb.addWallLoop(outerPoly, 0, bladeT, false);
  // Step ledge from outerPoly to slightly inset ergonomic grip spine
  mb.addTriangulatedZ(outerPoly, [spinePoly], bladeT, true);
  mb.addWallLoop(spinePoly, bladeT, T, false);
  for (const hh of hangHoles) mb.addWallLoop(hh, 0, T, true);
  mb.addTriangulatedZ(spinePoly, [...hangHoles, ...textOuters], T, true);
  if (textShapes.length > 0) addEngravedNormalText(mb, textShapes, T, 0.55, true);

  mb.ensureOutwardWinding();
  return mb;
}

// =========================================================================
// 09. BAMBU TPU 95A HOLLOW ACCORDION BELLOWS COMPRESSION SPRING (QTY 4)
// =========================================================================
export function buildTpuSpring(params, L) {
  const mb = new ManifoldMeshBuilder();

  const H = L.springFreeH;
  const rIn = L.springInnerR;
  const rOut = L.springOuterR;
  const wall = L.springWallT;
  const endRingH = 1.4;
  const waves = L.springWaves;

  // Radial centerline oscillates between rMinC and rMaxC so outer peaks = rOut, inner valleys = rIn
  const rMinC = rIn + wall * 0.5;
  const rMaxC = Math.max(rMinC + 1.0, rOut - wall * 0.5);
  const rMidC = 0.5 * (rMinC + rMaxC);
  const waveSpan = Math.max(4.0, H - 2 * endRingH);
  const stepsPerWave = 14;
  const totalSteps = waves * stepsPerWave;

  // Build smooth closed (r, z) wall loop for addRevolveProfile:
  //   Outer wall going UP from z=0 to z=H, then inner wall coming DOWN from z=H to z=0!
  const outerPts = [];
  const innerPts = [];

  // Bottom seating ring (flat on Z=0, crisp 0.35 mm chamfer)
  outerPts.push({ r: rMaxC + wall * 0.5 - 0.35, z: 0 });
  outerPts.push({ r: rMaxC + wall * 0.5, z: 0.35 });
  outerPts.push({ r: rMaxC + wall * 0.5, z: endRingH });
  innerPts.push({ r: rMinC - wall * 0.5, z: 0 });
  innerPts.push({ r: rMinC - wall * 0.5, z: endRingH });

  // Sinusoidal bellows wave walls with constant radial wall thickness
  for (let i = 1; i < totalSteps; i++) {
    const t = i / totalSteps;
    const z = endRingH + t * waveSpan;
    // Start & end smoothly at rMidC, oscillating cleanly through `waves` full accordion folds
    const waveVal = Math.cos(t * waves * Math.PI * 2); // +1 at ends -> -1 at troughs -> +1 at peaks
    const rC = rMinC + (rMaxC - rMinC) * (0.5 + 0.5 * waveVal);
    outerPts.push({ r: rC + wall * 0.5, z });
    innerPts.push({ r: rC - wall * 0.5, z });
  }

  // Top seating ring
  outerPts.push({ r: rMaxC + wall * 0.5, z: H - endRingH });
  outerPts.push({ r: rMaxC + wall * 0.5, z: H - 0.35 });
  outerPts.push({ r: rMaxC + wall * 0.5 - 0.35, z: H });
  innerPts.push({ r: rMinC - wall * 0.5, z: H - endRingH });
  innerPts.push({ r: rMinC - wall * 0.5, z: H });

  const prof = [...outerPts, ...innerPts.reverse()];
  addRevolveProfile(mb, prof, { segments: 48, cx: 0, cy: 0, closedLoop: true });
  mb.ensureOutwardWinding();
  return mb;
}

// =========================================================================
// 10. BAMBU TPU 95A SNAP-IN NON-SLIP CORNER FOOT PAD (QTY 4)
// =========================================================================
export function buildTpuFootPad(params, L) {
  const mb = new ManifoldMeshBuilder();
  const padSize = L.footPlugSize + 2.4;
  const plugSize = L.footPlugSize - 0.25; // snug press-in fit in 12.4 mm Base pocket
  const padH = L.footPadThick;
  const plugH = L.footPocketDepth - 0.1;

  // Prints flat pad-down on Z=0, snap plug rises UP!
  const padBot = makeRoundedRect2D(0, 0, padSize - 0.7, padSize - 0.7, 2.2, 5);
  const padTop = makeRoundedRect2D(0, 0, padSize, padSize, 2.5, 5);
  const plugBot = makeRoundedRect2D(0, 0, plugSize, plugSize, 1.8, 5);
  const plugTop = makeRoundedRect2D(0, 0, plugSize - 0.5, plugSize - 0.5, 1.6, 5);

  mb.addTriangulatedZ(padBot, [], 0, false);
  addLoftRingWall(mb, padBot, padTop, 0, 0.55, false);
  mb.addWallLoop(padTop, 0.55, padH, false);
  mb.addTriangulatedZ(padTop, [plugBot], padH, true);
  mb.addWallLoop(plugBot, padH, padH + plugH - 0.35, false);
  addLoftRingWall(mb, plugBot, plugTop, padH + plugH - 0.35, padH + plugH, false);
  mb.addTriangulatedZ(plugTop, [], padH + plugH, true);

  mb.ensureOutwardWinding();
  return mb;
}

// =========================================================================
// 11a. TOOL-FREE M4 BOLT-HEAD PRESS-FIT THUMB CAP (QTY 4)
// =========================================================================
export function buildM4ThumbCap(params, L) {
  const mb = new ManifoldMeshBuilder();
  // Ø17.0 mm (was Ø14.4) for big-finger turning — still fits inside
  // the Base Ø18.4 mm underside pocket with 0.7 mm/side clearance.
  // Height unchanged: the pocket ceiling budget depends on thumbCapH.
  const outerR = 8.5;
  const H = L.thumbCapH;
  const floorT = 1.4;
  const isHex = params.boltHeadType === 'hex';

  // Fluted 6-lobe ergonomic finger grip outer contour
  const gripPoly = makeToothedRing2D(0, 0, 6, outerR, outerR - 0.95, 0.45);
  const socketPoly = isHex
    ? makeHex2D(0, 0, 6.9 + Math.min(0.18, params.boltClearance * 0.75), 0) // press-fit 6.9 AF M4 Hex head
    : makeToothedRing2D(0, 0, 6, 3.62, 3.44, 0.35); // gentle 6-rib press-fit on Ø7.0 mm M4 SHCS head!

  // Prints flat closed-bottom down on Z=0, socket opening UP!
  mb.addTriangulatedZ(gripPoly, [], 0, false);
  mb.addWallLoop(gripPoly, 0, H, false);
  mb.addTriangulatedZ(socketPoly, [], floorT, true);
  mb.addWallLoop(socketPoly, floorT, H, true);
  mb.addTriangulatedZ(gripPoly, [socketPoly], H, true);

  mb.ensureOutwardWinding();
  return mb;
}

// =========================================================================
// 11b. ZERO-HARDWARE FLAT-PRINTED QUARTER-TURN BAYONET LOCK PIN (QTY 4)
// =========================================================================
export function buildBayonetLockPin(params, L) {
  const mb = new ManifoldMeshBuilder();

  // Prints FLAT on Z=0 (thickness = 3.4 mm -> continuous longitudinal fibers in tension, ZERO supports!)
  // Local coordinates in print plane:
  //   - Y = pin axis from 0 (bottom wing grip) to totalLen (top bayonet crosshead)
  //   - X = wing / crosshead width
  //   - Z = flat thickness (0 .. 3.4 mm)
  const flatT = 3.4;
  const gripH = 4.6;
  const gripHalfW = 8.0; // 16.0 mm grip sweep inside Base Ø18.4 mm pocket
  const shankHalfW = 1.95; // 3.9 mm wide × 3.4 mm thick passes smoothly through 8.4×4.0 slot
  const gripSpan = L.wellFloorThick + L.springWellDepth + L.stroke + L.bodyNutFloorT;
  const headH = 2.8;
  const headHalfW = 3.9; // 7.8 mm T-bar passes through 8.4 mm slot & locks on 90° twist!

  const y0 = 0;
  const y1 = gripH;
  const y2 = gripH + gripSpan;
  const y3 = y2 + headH;

  const profile2D = ensureCCW2D([
    { x: -gripHalfW + 1.0, y: y0 },
    { x:  gripHalfW - 1.0, y: y0 },
    { x:  gripHalfW,       y: y0 + 1.0 },
    { x:  gripHalfW,       y: y1 - 0.6 },
    { x:  gripHalfW - 0.6, y: y1 },
    { x:  shankHalfW + 0.8, y: y1 },
    { x:  shankHalfW,       y: y1 + 0.8 },
    { x:  shankHalfW,       y: y2 },
    { x:  headHalfW,        y: y2 },
    { x:  headHalfW,        y: y3 - 0.6 },
    { x:  headHalfW - 0.6,  y: y3 },
    { x: -headHalfW + 0.6,  y: y3 },
    { x: -headHalfW,        y: y3 - 0.6 },
    { x: -headHalfW,        y: y2 },
    { x: -shankHalfW,       y: y2 },
    { x: -shankHalfW,       y: y1 + 0.8 },
    { x: -shankHalfW - 0.8, y: y1 },
    { x: -gripHalfW + 0.6,  y: y1 },
    { x: -gripHalfW,        y: y1 - 0.6 },
    { x: -gripHalfW,        y: y0 + 1.0 }
  ]);

  mb.addExtrudedPolygon(profile2D, 0, flatT);
  mb.shiftToBedOrigin(true);
  // Centre the 3.4 mm thickness on Z=0: the assembly holder rotation
  // (Rx π/2) maps local Z onto world Y, so an uncentred extrusion
  // (z 0..3.4) sat the whole pin 1.7 mm off the corner centre and its
  // edges buried in the 8.4×4.0 keyhole slot walls.
  {
    const p = mb.positions;
    for (let i = 2; i < p.length; i += 3) p[i] -= flatT * 0.5;
    mb._rebuildVertexMap();
  }
  mb.ensureOutwardWinding();
  return { mesh: mb, gripH, totalLen: y3, flatT };
}

// =========================================================================
// 12. TPU CAP GRIPPER (INTERFERENCE-FIT FLIP RETAINER)
// =========================================================================
// Drops over the caps protruding from the face-up Cap Plate (pins pass
// through its alignment holes) and grips every cap with soft-TPU
// interference holes, so the loaded plate can be lifted and carried by
// its finger tabs without caps falling out. Remove it before the
// book-flip onto the Middle Plate — the stepped throat takes over
// retention from there.
export function buildCapGripper(params, L) {
  const mb = new ManifoldMeshBuilder();
  const T = L.gripperThick;
  const outerPoly = makeEdgeTabbedRect2D(0, 0, L.plateHalfX * 2, L.plateHalfY * 2, L.squareCornerR, [
    { edge: 'S', len: L.handleTabLen, width: L.handleTabW },
    { edge: 'N', len: L.handleTabLen, width: L.handleTabW }
  ]);
  const fingerHoles = [
    makeCircle2D(0, -(L.plateHalfY + L.handleHoleOffset), L.handleHoleR, 24),
    makeCircle2D(0, L.plateHalfY + L.handleHoleOffset, L.handleHoleR, 24)
  ];

  const boreHoles = [];
  const mouthHoles = [];
  const chamf = 0.45;
  const zChamf0 = T - chamf;
  for (let i = 0; i < L.gridCenters.length; i++) {
    const g = L.gridCenters[i];
    const bore = makeCircle2D(g.x, g.y, L.gripperHoleR, HOLE_SEGS);
    const mouth = makeCircle2D(g.x, g.y, L.gripperHoleR + chamf, HOLE_SEGS);
    boreHoles.push(bore);
    mouthHoles.push(mouth);
    mb.addWallLoop(bore, 0, zChamf0, true);
    addLoftRingWall(mb, bore, mouth, zChamf0, T, true);
  }

  const alignHoles = L.alignPins.map(p => {
    const poly = makeCircle2D(p.x, p.y, p.r + params.slideClearance, 24);
    mb.addWallLoop(poly, 0, T, true);
    return poly;
  });

  mb.addWallLoop(outerPoly, 0, T, false);
  for (const fh of fingerHoles) mb.addWallLoop(fh, 0, T, true);
  mb.addTriangulatedZ(outerPoly, [...boreHoles, ...alignHoles, ...fingerHoles], 0, false);
  mb.addTriangulatedZ(outerPoly, [...mouthHoles, ...alignHoles, ...fingerHoles], T, true);

  mb.ensureOutwardWinding();
  return mb;
}

// =========================================================================
// 13. POWDER SCOOP (CUP + HANDLE) FOR RETURNING LOOSE POWDER
// =========================================================================
export function buildPowderScoop(params, L) {
  const mb = new ManifoldMeshBuilder();
  const cupW = L.scoopCupW, cupD = L.scoopCupD;
  const cupCY = 4.0; // cup centre; handle tab extends south from the cup edge
  const wall = 3.0;
  const outerPoly = makeEdgeTabbedRect2D(0, cupCY, cupW, cupD, 6.0, [
    { edge: 'S', len: L.scoopHandleLen, width: L.scoopHandleW }
  ]);
  const innerPoly = makeRoundedRect2D(0, cupCY, cupW - wall * 2, cupD - wall * 2, 4.0, 6);
  const fingerHole = makeCircle2D(
    0,
    cupCY - cupD * 0.5 - L.scoopHandleLen * 0.78,
    L.handleHoleR,
    24
  );

  mb.addWallLoop(outerPoly, 0, L.scoopDepth, false);
  mb.addWallLoop(innerPoly, L.scoopFloorT, L.scoopDepth, true);
  mb.addWallLoop(fingerHole, 0, L.scoopDepth, true);
  mb.addTriangulatedZ(outerPoly, [fingerHole], 0, false);
  // Cup floor: just the innerPoly disk at floor level (the wall-thickness
  // region above the bottom slab is internal solid, no face).
  mb.addTriangulatedZ(innerPoly, [], L.scoopFloorT, true);
  mb.addTriangulatedZ(outerPoly, [innerPoly, fingerHole], L.scoopDepth, true);

  mb.ensureOutwardWinding();
  return mb;
}

// =========================================================================
// NON-PRINTABLE HARDWARE REFERENCE MODELS (M4 Screw, M4 Hex Nut, Capsules)
// =========================================================================
export function buildRefM4Bolt(params, L) {
  const mb = new ManifoldMeshBuilder();
  const isHex = params.boltHeadType === 'hex';
  const headH = isHex ? 3.0 : 4.2;
  const shankLen = L.m4BoltLen;

  if (isHex) {
    const hexPoly = makeHex2D(0, 0, 6.9, 0);
    mb.addExtrudedPolygon(hexPoly, 0, headH);
  } else {
    addCylinder(mb, 0, 0, 0, headH, 3.5, 24, 0.3, 0.3);
  }
  addCylinder(mb, 0, 0, headH, headH + shankLen, 1.98, 20, 0, 0.35);
  mb.ensureOutwardWinding();
  return { mesh: mb, headH, shankLen };
}

export function buildRefM4Nut(L) {
  const mb = new ManifoldMeshBuilder();
  const hexPoly = makeHex2D(0, 0, L.m4NutAF, 0);
  const borePoly = makeCircle2D(0, 0, 1.9, 16);
  mb.addExtrudedPolygonWithHoles(hexPoly, [borePoly], 0, L.m4NutH);
  mb.ensureOutwardWinding();
  return mb;
}

/**
 * Builds a realistic revolved medical capsule half (either body or cap) with hemispherical dome.
 * Oriented dome-down (z=0) to open rim (z=len).
 */
export function buildCapsuleHalfMesh(outerOD, length, wallThick = 0.14) {
  const mb = new ManifoldMeshBuilder();
  const rOut = outerOD * 0.5;
  const rIn = Math.max(0.4, rOut - wallThick);
  const domeR = rOut;
  const domeSegs = 8;

  const prof = [{ r: 0, z: 0 }];
  // Outer hemispherical dome (0 -> π/2)
  for (let i = 1; i <= domeSegs; i++) {
    const a = (i / domeSegs) * Math.PI * 0.5;
    prof.push({ r: Math.sin(a) * domeR, z: domeR * (1 - Math.cos(a)) });
  }
  // Outer cylindrical wall up to open mouth
  prof.push({ r: rOut, z: length });
  prof.push({ r: rIn, z: length });
  // Inner cylindrical wall down into dome
  for (let i = domeSegs; i >= 1; i--) {
    const a = (i / domeSegs) * Math.PI * 0.5;
    prof.push({ r: Math.sin(a) * rIn, z: wallThick + (domeR - wallThick) * (1 - Math.cos(a)) });
  }
  prof.push({ r: 0, z: wallThick });

  addRevolveProfile(mb, prof, { segments: 18, cx: 0, cy: 0, closedLoop: false });
  mb.ensureOutwardWinding();
  return mb;
}
