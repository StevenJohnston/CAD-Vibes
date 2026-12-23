/**
 * Housing Base: Modular Waterproof Wet Sump + Glued Twin-Dovetail Rear Chassis + Slide-In Variable Worktable Front Legs:
 *   - 01_water_sump_base.stl: 100% unbroken, seamless waterproof water bath at the default bath depth (100% invariant to
 *     worktable width & depth!), with a full-height front 45° vertical male dovetail (accepting variable-size slide-in front
 *     worktable leg supports!), bridged front-left side-exit drain chute w/ anti-wick pour spout, deep 7.5 mm floor cradle
 *     rails, molded interior water-level fill gauge ledge, symmetric 43° corbelled worktable wings w/ twin 45° rear catch
 *     slots, Station 1 & Station 2 universal 45° dovetail rails, and twin 71 mm-tall 45° rear male vertical glue tenons!
 *   - 01b_rear_chassis_base.stl: Dry rear motor & C-frame mortise chassis slotting straight DOWN (-Z) onto the twin 45°
 *     dovetail glue tenons of 01_water_sump_base (~120 cm² bond area, 100% support-free 2-stage <= 44° self-closing
 *     female dovetail slots!), housing the 34 mm deep C-frame mortise sockets, 3× horizontal M4 cross-bolts & captive
 *     top-drop nuts, dual-chamber 43° vaulted underside bay, raised 45° motor-cradle V-rail, and Station 3 rear PSU rail!
 *   - 02b_worktable_front_legs.stl: Separate printable slide-in front worktable support legs + anti-tip sled sliding
 *     straight DOWN (-Z) onto 01_water_sump_base's front 45° dovetail (2-stage <= 43° support-free self-closing female
 *     slot!), paired with 2× slip-on TPU 95A vibration-damping top caps (20c_leg_tpu_cap_1..2.stl) so ANY flat-underside
 *     worktable rests cleanly on the cushioned leg tops without table-specific slots!
 *   - 02_removable_worktable.stl: 1-Piece removable slotted worktable with R14 corners, 43° perimeter anti-drip moat,
 *     44° zero-bridge pyramidal waffle grill, sleek underside stiffening ribs, and twin 45° rear locking tongues!
 *   - 13_sump_drain_plug.stl + 4–6× 20_anti_slip_foot_1..6.stl + 2× 20c_leg_tpu_cap_1..2.stl (TPU 95A HF Red).
 */

import * as THREE from 'three';
import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  ensureCW2D,
  makeCircle2D,
  makeRoundedRect2D,
  makeSlot2D
} from '../../../cad/geom2d.js';
import { addRevolveProfile } from '../../../cad/primitives.js';
import { createPart } from '../../../cad/part-contract.js';
import { partFilamentSpec } from '../materials.js';

/**
 * Triangulates a planar sloped XY contour with optional holes using zFn(x, y).
 */
function addSlopedTriangulatedZ(mb, contourCCW, holesCCW, zFn, faceUp = true) {
  const cPts = ensureCCW2D(contourCCW);
  if (!cPts || cPts.length < 3) return;
  const cVec = cPts.map(p => new THREE.Vector2(p.x, p.y));
  const hVecs = [];
  const allPts = cPts.slice();
  for (const h of (holesCCW || [])) {
    const hw = ensureCW2D(h);
    if (!hw || hw.length < 3) continue;
    hVecs.push(hw.map(p => new THREE.Vector2(p.x, p.y)));
    for (const p of hw) allPts.push(p);
  }
  const faces = THREE.ShapeUtils.triangulateShape(cVec, hVecs);
  const idxMap = allPts.map(p => mb.addVertex(p.x, p.y, zFn(p.x, p.y)));
  for (let i = 0; i < faces.length; i++) {
    const [a, b, c] = faces[i];
    const pA = allPts[a], pB = allPts[b], pC = allPts[c];
    const cross2 = (pB.x - pA.x) * (pC.y - pA.y) - (pB.y - pA.y) * (pC.x - pA.x);
    if (Math.abs(cross2) < 1e-6) continue;
    if (faceUp) {
      if (cross2 > 0) mb.addTriIdx(idxMap[a], idxMap[b], idxMap[c]);
      else mb.addTriIdx(idxMap[a], idxMap[c], idxMap[b]);
    } else {
      if (cross2 < 0) mb.addTriIdx(idxMap[a], idxMap[b], idxMap[c]);
      else mb.addTriIdx(idxMap[a], idxMap[c], idxMap[b]);
    }
  }
}

/**
 * Emits a watertight vertical wall loop whose bottom & top edges follow zLowFn(x, y) -> zHighFn(x, y).
 */
function addVariableWallLoop(mb, ptsCCW, zLowFn, zHighFn, isHole = false) {
  const pts = ensureCCW2D(ptsCCW);
  if (!pts || pts.length < 3) return;
  const n = pts.length;
  const botIdx = pts.map(p => mb.addVertex(p.x, p.y, zLowFn(p.x, p.y)));
  const topIdx = pts.map(p => mb.addVertex(p.x, p.y, zHighFn(p.x, p.y)));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (!isHole) mb.addQuadIdx(botIdx[i], botIdx[j], topIdx[j], topIdx[i]);
    else mb.addQuadIdx(botIdx[i], topIdx[i], topIdx[j], botIdx[j]);
  }
}

/**
 * Emits a watertight quad strip lofting vertex-for-vertex from `polyBot` at `zBot`
 * to `polyTop` at `zTop`. Both polygons must be CCW with identical vertex counts.
 * `invert = false` for outer wall; `invert = true` for inner hole wall.
 */
function addLoftWallLoop(mb, polyBot, polyTop, zBot, zTop, invert = false) {
  const n = polyBot.length;
  if (n !== polyTop.length || n < 3) return;
  for (let i = 0; i < n; i++) {
    const nxt = (i + 1) % n;
    const v00 = mb.addVertex(polyBot[i].x, polyBot[i].y, zBot);
    const v01 = mb.addVertex(polyBot[nxt].x, polyBot[nxt].y, zBot);
    const v11 = mb.addVertex(polyTop[nxt].x, polyTop[nxt].y, zTop);
    const v10 = mb.addVertex(polyTop[i].x, polyTop[i].y, zTop);
    if (!invert) mb.addQuadIdx(v00, v01, v11, v10);
    else mb.addQuadIdx(v01, v00, v10, v11);
  }
}

/**
 * Helper: Builds the rear glue-seam edge of 01_water_sump_base.stl along y = ySeam going CCW (descending X: xR -> xL),
 * emitting twin vertical 45° male dovetail glue tenons ('dovetail'), intermediate rectangular stubs ('rect'), or exact
 * collinear split vertices ('anchor') so EVERY vertical transition matches 1-to-1 with ZERO T-junctions!
 */
function makeRearEdgeMaleTenons(xL, xR, ySeam, tenonXs, neckHW, headHW, depth, mode = 'dovetail') {
  const sortedDesc = [...tenonXs].sort((a, b) => b - a);
  const pts = [{ x: xR, y: ySeam }];
  for (const tx of sortedDesc) {
    const xN1 = tx + neckHW;
    const xN0 = tx - neckHW;
    const xH1 = tx + headHW;
    const xH0 = tx - headHW;
    if (mode === 'anchor') {
      pts.push({ x: xN1, y: ySeam }, { x: xN0, y: ySeam });
    } else if (mode === 'rect') {
      pts.push(
        { x: xN1, y: ySeam },
        { x: xN1, y: ySeam + depth },
        { x: xN0, y: ySeam + depth },
        { x: xN0, y: ySeam }
      );
    } else {
      pts.push(
        { x: xN1, y: ySeam },
        { x: xH1, y: ySeam + depth },
        { x: xH0, y: ySeam + depth },
        { x: xN0, y: ySeam }
      );
    }
  }
  pts.push({ x: xL, y: ySeam });
  return pts;
}

/**
 * Helper: Builds the front glue-seam edge of 01b_rear_chassis_base.stl along y = yStart going CCW (ascending X: xL -> xR),
 * emitting twin vertical 45° female dovetail glue slots ('dovetail'), Stage-1 rectangular slots ('rect'), or exact
 * collinear split vertices ('anchor') so EVERY vertical transition matches 1-to-1 with ZERO T-junctions!
 */
function makeFrontEdgeFemaleSlots(xL, xR, yStart, tenonXs, neckHW, headHW, depth, mode = 'dovetail') {
  const sortedAsc = [...tenonXs].sort((a, b) => a - b);
  const pts = [{ x: xL, y: yStart }];
  for (const tx of sortedAsc) {
    const xN0 = tx - neckHW;
    const xN1 = tx + neckHW;
    const xH0 = tx - headHW;
    const xH1 = tx + headHW;
    if (mode === 'anchor') {
      pts.push({ x: xN0, y: yStart }, { x: xN1, y: yStart });
    } else if (mode === 'rect') {
      pts.push(
        { x: xN0, y: yStart },
        { x: xN0, y: yStart + depth },
        { x: xN1, y: yStart + depth },
        { x: xN1, y: yStart }
      );
    } else {
      pts.push(
        { x: xN0, y: yStart },
        { x: xH0, y: yStart + depth },
        { x: xH1, y: yStart + depth },
        { x: xN1, y: yStart }
      );
    }
  }
  pts.push({ x: xR, y: yStart });
  return pts;
}

/**
 * Helper: Builds the front 45° male vertical dovetail on 01_water_sump_base.stl along y = y0 going CCW
 * (ascending X: left -> right, outward = -Y), emitting full dovetail ('dovetail'), intermediate rectangular stub
 * ('rect'), or exact collinear split vertices ('anchor') so EVERY vertical transition matches 1-to-1!
 */
function makeFrontEdgeMaleDovetail(y0, cx, neckHW, headHW, depth, mode = 'dovetail') {
  const xN0 = cx - neckHW;
  const xN1 = cx + neckHW;
  const xH0 = cx - headHW;
  const xH1 = cx + headHW;
  if (mode === 'anchor') {
    return [{ x: xN0, y: y0 }, { x: xN1, y: y0 }];
  }
  if (mode === 'rect') {
    return [
      { x: xN0, y: y0 },
      { x: xN0, y: y0 - depth },
      { x: xN1, y: y0 - depth },
      { x: xN1, y: y0 }
    ];
  }
  return [
    { x: xN0, y: y0 },
    { x: xH0, y: y0 - depth },
    { x: xH1, y: y0 - depth },
    { x: xN1, y: y0 }
  ];
}

/**
 * Helper: Builds the front wet-sump body polygon of 01_water_sump_base.stl ([xSumpL..xR] × [y0..ySeam])
 * with rounded front corners, optional front 45° vertical male dovetail along y = y0, flat flush rear glue seam
 * along y = ySeam (with twin male tenons or anchor splits), optional corbelled worktable wings, and optional
 * Station 1 & Station 2 vertical 45° right dovetail rails!
 */
function buildFrontSumpBody(xL, xR, y0, ySeam, radius, cornerSegs, splitYs = [], wingOpts = null, rightRailsInput = null, tenonOpts = null, frontDoveOpts = null) {
  const r = Math.max(0, Math.min(radius, (xR - xL) * 0.5 - 0.1, (ySeam - y0) * 0.5 - 0.1));
  const segs = Math.max(2, Math.round(cornerSegs));
  const arc = (cx, cy, a0, a1) => {
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const a = a0 + (i / segs) * (a1 - a0);
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    return pts;
  };
  const br = arc(xR - r, y0 + r, -Math.PI * 0.5, 0);
  const bl = arc(xL + r, y0 + r, Math.PI, Math.PI * 1.5);

  let wY0 = 0, wY1 = 0, wCh = 4.0;
  const rightAllYs = [...splitYs];
  const leftAllYs = [...splitYs];
  if (wingOpts) {
    wY0 = wingOpts.minY;
    wY1 = wingOpts.maxY;
    wCh = wingOpts.chamfer || 4.0;
    rightAllYs.push(wY0, wY0 + wCh, wY1 - wCh, wY1);
    leftAllYs.push(wY0, wY0 + wCh, wY1 - wCh, wY1);
  }
  const rightRails = (Array.isArray(rightRailsInput) ? rightRailsInput : [])
    .filter(rr => rr && rr.mode)
    .sort((a, b) => a.yNeck0 - b.yNeck0);
  const isExcludedByRightRails = (y) => rightRails.some(rr =>
    rr.mode === 'anchor-keep-splits'
      ? (Math.abs(y - rr.yNeck0) < 0.05 || Math.abs(y - rr.yNeck1) < 0.05)
      : (y > rr.yNeck0 - 0.05 && y < rr.yNeck1 + 0.05)
  );
  const rightYsAsc = rightAllYs
    .filter(y => y > y0 + r + 0.05 && y < ySeam - 0.05)
    .filter(y => !isExcludedByRightRails(y))
    .sort((a, b) => a - b)
    .filter((y, idx, arr) => idx === 0 || y - arr[idx - 1] > 0.05);
  const isWingInner = (y) => wingOpts && y > wY0 + 0.1 && y < wY1 - 0.1;

  const rightSplits = [];
  let rrIdx = 0;
  const pushRightRail = (rr) => {
    if (rr.mode === 'anchor' || rr.mode === 'anchor-keep-splits') {
      const rx0 = isWingInner(rr.yNeck0) ? wingOpts.rightX : xR;
      const rx1 = isWingInner(rr.yNeck1) ? wingOpts.rightX : xR;
      rightSplits.push({ x: rx0, y: rr.yNeck0 });
      if (rr.mode === 'anchor-keep-splits') {
        const innerYs = rightYsAsc.filter(y => y > rr.yNeck0 + 0.05 && y < rr.yNeck1 - 0.05);
        for (const iy of innerYs) {
          rightSplits.push({ x: isWingInner(iy) ? wingOpts.rightX : xR, y: iy });
        }
      }
      rightSplits.push({ x: rx1, y: rr.yNeck1 });
    } else if (rr.mode === 'block') {
      rightSplits.push(
        { x: xR, y: rr.yNeck0 },
        { x: rr.xOut, y: rr.yNeck0 },
        { x: rr.xOut, y: rr.yNeck1 },
        { x: xR, y: rr.yNeck1 }
      );
    } else if (rr.mode === 'dovetail') {
      rightSplits.push(
        { x: xR, y: rr.yNeck0 },
        { x: rr.xOut, y: rr.yHead0 },
        { x: rr.xOut, y: rr.yHead1 },
        { x: xR, y: rr.yNeck1 }
      );
    }
  };
  const isInsideKeepSplitsRail = (y) => rightRails.some(rr => rr.mode === 'anchor-keep-splits' && y > rr.yNeck0 + 0.05 && y < rr.yNeck1 - 0.05);
  for (const y of rightYsAsc) {
    if (isInsideKeepSplitsRail(y)) continue;
    while (rrIdx < rightRails.length && y > rightRails[rrIdx].yNeck1) {
      pushRightRail(rightRails[rrIdx++]);
    }
    rightSplits.push({ x: isWingInner(y) ? wingOpts.rightX : xR, y });
  }
  while (rrIdx < rightRails.length) pushRightRail(rightRails[rrIdx++]);

  const topEdge = tenonOpts
    ? makeRearEdgeMaleTenons(xL, xR, ySeam, tenonOpts.xs, tenonOpts.neckHW, tenonOpts.headHW, tenonOpts.depth, tenonOpts.mode)
    : [{ x: xR, y: ySeam }, { x: xL, y: ySeam }];

  const leftYsDesc = leftAllYs
    .filter(y => y > y0 + r + 0.05 && y < ySeam - 0.05)
    .sort((a, b) => b - a)
    .filter((y, idx, arr) => idx === 0 || arr[idx - 1] - y > 0.05);
  const leftSplits = leftYsDesc.map(y => ({ x: isWingInner(y) ? wingOpts.leftX : xL, y }));

  const frontEdge = frontDoveOpts
    ? makeFrontEdgeMaleDovetail(y0, frontDoveOpts.cx, frontDoveOpts.neckHW, frontDoveOpts.headHW, frontDoveOpts.depth, frontDoveOpts.mode)
    : [];

  const poly = ensureCCW2D([...br, ...rightSplits, ...topEdge, ...leftSplits, ...bl, ...frontEdge]);
  return { poly, br, bl, rightSplits, topEdge, leftSplits, frontEdge };
}

/**
 * Helper: Builds the front wet-sump stabilizer foot flange (Z = 0 .. baseFloorZ)
 * with flat rear glue-seam edge along y = ySeam (matching twin male dovetail tenons 1-to-1!),
 * optional front 45° vertical male dovetail along y = y0 (matching sump body 1-to-1!),
 * optional bridged front-left drain chute & anti-wick pour spout, and rounded front corners at y = y0!
 */
function buildFrontSumpFoot(xL, xR, y0, ySeam, radius, cornerSegs, chuteOpts = null, tenonOpts = null, waistOpts = null, frontDoveOpts = null) {
  const r = Math.max(0, Math.min(radius, (xR - xL) * 0.5 - 0.1, (ySeam - y0) * 0.5 - 0.1));
  const segs = Math.max(2, Math.round(cornerSegs));
  const arc = (cx, cy, a0, a1) => {
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const a = a0 + (i / segs) * (a1 - a0);
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    return pts;
  };
  const br = arc(xR - r, y0 + r, -Math.PI * 0.5, 0);
  const bl = arc(xL + r, y0 + r, Math.PI, Math.PI * 1.5);

  const hasWaist = Boolean(
    waistOpts &&
    waistOpts.yTaper0 > y0 + r + 1.0 &&
    waistOpts.yTaper1 > waistOpts.yTaper0 + 1.0 &&
    waistOpts.yTaper1 < ySeam - 6.0
  );
  const xSeamL = hasWaist ? waistOpts.xMidL : xL;
  const xSeamR = hasWaist ? waistOpts.xMidR : xR;
  const rightPts = hasWaist
    ? [{ x: xR, y: waistOpts.yTaper0 }, { x: xSeamR, y: waistOpts.yTaper1 }]
    : [];

  const rearEdge = tenonOpts
    ? [
        { x: xSeamR, y: ySeam },
        ...makeRearEdgeMaleTenons(tenonOpts.bodyL, tenonOpts.bodyR, ySeam, tenonOpts.xs, tenonOpts.neckHW, tenonOpts.headHW, tenonOpts.depth, tenonOpts.mode),
        { x: xSeamL, y: ySeam }
      ]
    : [{ x: xSeamR, y: ySeam }, { x: xSeamL, y: ySeam }];

  const leftPts = [];
  if (chuteOpts) {
    const { yTop, yBot, ySpoutTop, ySpoutBot, xSpoutTip, rightSemiCW, mode } = chuteOpts;
    if (mode === 'spout-solid') {
      leftPts.push(
        { x: xSeamL, y: ySpoutTop },
        { x: xSpoutTip, y: ySpoutTop },
        { x: xSpoutTip, y: yTop },
        { x: xSpoutTip, y: yBot },
        { x: xSpoutTip, y: ySpoutBot },
        { x: xSeamL, y: ySpoutBot }
      );
    } else if (mode === 'spout-open') {
      leftPts.push(
        { x: xSeamL, y: ySpoutTop },
        { x: xSpoutTip, y: ySpoutTop },
        { x: xSpoutTip, y: yTop },
        { x: xSeamL, y: yTop },
        ...rightSemiCW,
        { x: xSeamL, y: yBot },
        { x: xSpoutTip, y: yBot },
        { x: xSpoutTip, y: ySpoutBot },
        { x: xSeamL, y: ySpoutBot }
      );
    } else {
      leftPts.push(
        { x: xSeamL, y: ySpoutTop },
        { x: xSeamL, y: yTop },
        { x: xSeamL, y: yBot },
        { x: xSeamL, y: ySpoutBot }
      );
    }
  }
  if (hasWaist) {
    leftPts.push(
      { x: xSeamL, y: waistOpts.yTaper1 },
      { x: xL, y: waistOpts.yTaper0 }
    );
  }
  const frontEdge = frontDoveOpts
    ? [
        ...(frontDoveOpts.bodyBL !== undefined ? [{ x: frontDoveOpts.bodyBL, y: y0 }] : []),
        ...makeFrontEdgeMaleDovetail(y0, frontDoveOpts.cx, frontDoveOpts.neckHW, frontDoveOpts.headHW, frontDoveOpts.depth, frontDoveOpts.mode),
        ...(frontDoveOpts.bodyBR !== undefined ? [{ x: frontDoveOpts.bodyBR, y: y0 }] : [])
      ]
    : [];
  const poly = ensureCCW2D([...br, ...rightPts, ...rearEdge, ...leftPts, ...bl, ...frontEdge]);
  return { poly, br, rightPts, bl, rearEdge, leftPts, frontEdge };
}

/**
 * Helper: Builds the separate rear chassis body polygon (01b_rear_chassis_base.stl) across [yStart .. y1]
 * with flat front glue seam (carrying twin vertical 45° female dovetail slots / anchor splits),
 * 45° left-wall widening flare from xFrontL -> xRearL, cross-bolt right splits, and optional Station 3 rear PSU rail!
 */
function buildRearChassisBody(xFrontL, xRearL, xR, yStart, y1, yStepStart, yStepEnd, radius, cornerSegs, rightSplitYs = [], rearRail = null, slotOpts = null, leftSplitYs = []) {
  const r = Math.max(0, Math.min(radius, (xR - xRearL) * 0.5 - 0.1, (y1 - yStart) * 0.5 - 0.1));
  const segs = Math.max(2, Math.round(cornerSegs));
  const arc = (cx, cy, a0, a1) => {
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const a = a0 + (i / segs) * (a1 - a0);
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    return pts;
  };
  const tr = arc(xR - r, y1 - r, 0, Math.PI * 0.5);
  const tl = arc(xRearL + r, y1 - r, Math.PI * 0.5, Math.PI);

  const frontEdge = slotOpts
    ? makeFrontEdgeFemaleSlots(xFrontL, xR, yStart, slotOpts.xs, slotOpts.neckHW, slotOpts.headHW, slotOpts.depth, slotOpts.mode)
    : [{ x: xFrontL, y: yStart }, { x: xR, y: yStart }];

  const rightYsAsc = [...rightSplitYs]
    .filter(y => y > yStart + 0.05 && y < y1 - r - 0.05)
    .sort((a, b) => a - b)
    .filter((y, idx, arr) => idx === 0 || y - arr[idx - 1] > 0.05);
  const rightSplits = rightYsAsc.map(y => ({ x: xR, y }));

  const topSplits = [];
  if (rearRail && rearRail.mode) {
    if (rearRail.mode === 'anchor') {
      topSplits.push({ x: rearRail.xNeck1, y: y1 }, { x: rearRail.xNeck0, y: y1 });
    } else if (rearRail.mode === 'block') {
      topSplits.push(
        { x: rearRail.xNeck1, y: y1 },
        { x: rearRail.xNeck1, y: rearRail.yOut },
        { x: rearRail.xNeck0, y: rearRail.yOut },
        { x: rearRail.xNeck0, y: y1 }
      );
    } else if (rearRail.mode === 'dovetail') {
      topSplits.push(
        { x: rearRail.xNeck1, y: y1 },
        { x: rearRail.xHead1, y: rearRail.yOut },
        { x: rearRail.xHead0, y: rearRail.yOut },
        { x: rearRail.xNeck0, y: y1 }
      );
    }
  }

  const hasStep = xRearL < xFrontL - 0.5 && yStepEnd > yStart + 0.5 && yStepEnd < y1 - r - 0.5;
  const stepS = Math.max(yStart, Math.min(yStepEnd - 0.5, yStepStart));
  const leftSplits = [];
  if (hasStep) {
    leftSplits.push({ x: xRearL, y: yStepEnd });
    if (stepS > yStart + 0.05) leftSplits.push({ x: xFrontL, y: stepS });
  }
  const leftFlatMaxY = hasStep ? stepS : (y1 - r);
  const leftYsDesc = [...leftSplitYs]
    .filter(y => y > yStart + 0.05 && y < leftFlatMaxY - 0.05)
    .sort((a, b) => b - a)
    .filter((y, idx, arr) => idx === 0 || arr[idx - 1] - y > 0.05);
  for (const y of leftYsDesc) leftSplits.push({ x: xFrontL, y });

  const poly = ensureCCW2D([...frontEdge, ...rightSplits, ...tr, ...topSplits, ...tl, ...leftSplits]);
  return { poly, frontEdge, rightSplits, tr, topSplits, tl, leftSplits };
}

/**
 * Helper: Builds the rear chassis stabilizer foot flange (Z = 0 .. baseFloorZ) with flat front glue seam
 * matching the twin 45° female dovetail slots 1-to-1!
 */
function buildRearChassisFoot(xFrontL, xRearL, xFrontR, xRearR, yStart, y1, yStepEndL, yStepEndR, radius, cornerSegs, slotOpts = null) {
  const r = Math.max(0, Math.min(radius, (xRearR - xRearL) * 0.5 - 0.1, (y1 - yStart) * 0.5 - 0.1));
  const segs = Math.max(2, Math.round(cornerSegs));
  const arc = (cx, cy, a0, a1) => {
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const a = a0 + (i / segs) * (a1 - a0);
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    return pts;
  };
  const tr = arc(xRearR - r, y1 - r, 0, Math.PI * 0.5);
  const tl = arc(xRearL + r, y1 - r, Math.PI * 0.5, Math.PI);

  const frontEdge = slotOpts
    ? [
        { x: xFrontL, y: yStart },
        ...makeFrontEdgeFemaleSlots(slotOpts.bodyL, slotOpts.bodyR, yStart, slotOpts.xs, slotOpts.neckHW, slotOpts.headHW, slotOpts.depth, slotOpts.mode),
        { x: xFrontR, y: yStart }
      ]
    : [{ x: xFrontL, y: yStart }, { x: xFrontR, y: yStart }];

  const hasStepR = xRearR > xFrontR + 0.5 && yStepEndR > yStart + 0.5 && yStepEndR < y1 - r - 0.5;
  const rightPts = hasStepR ? [{ x: xRearR, y: yStepEndR }] : [];
  const hasStepL = xRearL < xFrontL - 0.5 && yStepEndL > yStart + 0.5 && yStepEndL < y1 - r - 0.5;
  const leftPts = hasStepL ? [{ x: xRearL, y: yStepEndL }] : [];

  const poly = ensureCCW2D([...frontEdge, ...rightPts, ...tr, ...tl, ...leftPts]);
  return { poly, frontEdge, rightPts, tr, tl, leftPts };
}

/**
 * Helper: Builds a CCW sump interior cavity polygon with optional inward C-frame floor cradle
 * shoulders on the left (`xLStep`) and right (`xRStep`) walls across `y in [cy0, cy1]`,
 * plus optional molded interior water-level fill-line ledge along the front-left wall (`markOpts`).
 */
function buildCradleSumpCavity(xMin, xMax, yMin, yMax, radius, cornerSegs, yNotchMin, yNotchMax, cy0, cy1, xLStep, xRStep, xLLip = null, xRLip = null, markOpts = null) {
  const r = Math.max(0, Math.min(radius, (xMax - xMin) * 0.5 - 0.1, (yMax - yMin) * 0.5 - 0.1));
  const segs = Math.max(2, Math.round(cornerSegs));
  const arc = (cx, cy, a0, a1) => {
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const a = a0 + (i / segs) * (a1 - a0);
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    return pts;
  };

  const br = arc(xMax - r, yMin + r, -Math.PI * 0.5, 0);
  const tr = arc(xMax - r, yMax - r, 0, Math.PI * 0.5);
  const tl = arc(xMin + r, yMax - r, Math.PI * 0.5, Math.PI);
  const bl = arc(xMin + r, yMin + r, Math.PI, Math.PI * 1.5);

  const hasR = xRStep < xMax - 0.05;
  const hasL = xLStep > xMin + 0.05;
  const hasRLipSplit = hasR && xRLip !== null && xRLip > xRStep + 0.05 && xRLip < xMax - 0.05;
  const hasLLipSplit = hasL && xLLip !== null && xLLip < xLStep - 0.05 && xLLip > xMin + 0.05;

  const rightPts = [
    { x: xMax, y: yNotchMin },
    { x: xMax, y: yNotchMax },
    { x: xMax, y: cy0 },
    ...(hasRLipSplit ? [{ x: xRLip, y: cy0 }] : []),
    ...(hasR ? [{ x: xRStep, y: cy0 }, { x: xRStep, y: cy1 }] : []),
    ...(hasRLipSplit ? [{ x: xRLip, y: cy1 }] : []),
    { x: xMax, y: cy1 }
  ];

  // Optional molded interior water-level fill-line indicator ledge along front-left wall (y in [y0..y1] between yNotchMax and cy0!)
  const markPts = [];
  if (markOpts) {
    const xM = xMin + markOpts.inset;
    markPts.push(
      { x: xMin, y: markOpts.y1 + markOpts.endCh },
      { x: xM,   y: markOpts.y1 },
      { x: xM,   y: markOpts.y0 },
      { x: xMin, y: markOpts.y0 - markOpts.endCh }
    );
  }

  const leftPts = [
    { x: xMin, y: cy1 },
    ...(hasLLipSplit ? [{ x: xLLip, y: cy1 }] : []),
    ...(hasL ? [{ x: xLStep, y: cy1 }, { x: xLStep, y: cy0 }] : []),
    ...(hasLLipSplit ? [{ x: xLLip, y: cy0 }] : []),
    { x: xMin, y: cy0 },
    ...markPts,
    { x: xMin, y: yNotchMax },
    { x: xMin, y: yNotchMin }
  ];

  const poly = ensureCCW2D([...br, ...rightPts, ...tr, ...tl, ...leftPts, ...bl]);
  return { poly, br, tr, tl, bl };
}

export function buildHousingBase(params, kin) {
  const parts = [];

  // =========================================================================
  // 1 & 1b. PRINTABLE TWO-PIECE SPLIT ANTI-TIP BASE:
  //   1.  01_water_sump_base.stl    — 100% Monolithic Unbroken Waterproof Wet Bath + Max-Bed Front Anti-Tip Sled
  //                                   & Twin Front Worktable Support Piers + Twin 45° Rear Male Glue Dovetails!
  //   1b. 01b_rear_chassis_base.stl — Dry Rear Motor & C-Frame Mortise Chassis slotting straight DOWN (-Z) onto
  //                                   the twin 45° glue dovetails (2-stage <=44° support-free female slots!)
  // =========================================================================
  {
    const xSumpL = kin.sumpLeftOuterX;
    const xRearL = kin.rearChassisLeftX;
    const xR = kin.sumpRightOuterX;
    const yFront = kin.sumpOuterMinY;
    const yRear = kin.rearChassisOuterY;
    const tol = params.slidingClearance;
    const cm = kin.cframeMortise;
    const bay = kin.rearAccessBay;
    const sp = kin.baseSplit;
    const chHW = cm.chHW;
    const nutHY = cm.nutSlotW * 0.5;
    const [cb0, cb1, cb2] = cm.crossBolts;
    const tw = kin.tableWings;
    const wrs = kin.worktableRearSlots;
    const dp = kin.drainPort;
    const sc = kin.sumpCradle;
    const fd = kin.frontDovetail;
    const fls = kin.frontLegSupport;
    const fsr = kin.frontSideAccessoryRail;
    const sr = kin.sideAccessoryRail;
    const rsr = kin.rearSideAccessoryRail;
    const br = kin.rearAccessoryRail;
    const dams = kin.rearSumpDams;

    const hasFrontDove = Boolean(fd && fd.enabled);
    const ySeam = sp.seamY;
    const yRearStart = sp.rearStartY;
    const footFrontL = Math.min(xSumpL - 11.2, tw.leftX + 11.0);
    const footRearL = Math.min(xRearL - 10.0, footFrontL);
    const footR = Math.max(xR + 11.5, tw.rightX - 11.0);
    const footY0 = hasFrontDove ? yFront : (sp.frontBaseMinY - 0.9);
    const footY1 = yRear + 0.9;
    const footCornerR = 5.0;
    const bodyCornerR = 5.0;
    const footPlinthInset = 2.4;
    const footSeamL = footFrontL;
    const footSeamR = footR;

    // Shared Z breakpoints (100% support-free, strictly ascending!)
    const z0 = 0;
    const zChuteBot = dp.chuteZBot;
    const zChuteTop = dp.chuteZTop;
    const zFootBevelBot = Math.max(zChuteTop + 1.2, kin.baseFloorZ - 2.9);
    const zFloor = kin.baseFloorZ;
    const zSeat = Math.max(zFloor + 2.0, sc.zSeat - 0.1);
    const zLipTop = sc.zLipTop;
    const zMortiseBayCeil = cm.zMortiseBayCeil;
    const zSlotFloor = cm.zSlotFloor;
    const zNutSlotBot = cm.zNutSlotBot;
    const zBoltBot = cm.zBoltBot;
    const zBoltTop = cm.zBoltTop;
    const zDeckBot = bay.zDeckBot;
    const zDeckNutTop = bay.zDeckNutTop;
    const zSaddle = kin.pinchLow.saddleZ;
    const zTop = kin.tableBottomZ;

    // 4–6× TPU anti-slip foot sockets (2× front sump on 01 + 2× rear chassis on 01b + 2× slide-in front legs on 02b!)
    const footSocketR = 4.5;
    const zFootSockTop = 1.6;
    const zFootConeTop = zFootSockTop + Math.max(0.5, footSocketR - kin.boltHoleR);
    const frontFootCenters = [
      { x: footFrontL + 6.2, y: dp.y + dp.boreR + 2.0 + 13.0, role: 'Sump Front-Left' },
      { x: footR - 6.2,      y: footY0 + 13.5,                role: 'Sump Front-Right' }
    ];
    const rearFootCenters = [
      { x: footRearL + 6.2, y: footY1 - 13.5, role: 'Rear Chassis' },
      { x: footR - 6.2,     y: footY1 - 13.5, role: 'Rear Chassis' }
    ];
    const frontLegFootCenters = (fls && fls.enabled)
      ? fls.footCenters.map((fc, i) => ({ x: fc.x, y: fc.y, role: i === 0 ? 'Front Leg Left' : 'Front Leg Right', isFrontLeg: true }))
      : [];
    const allFootHoleCenters = [...frontFootCenters, ...rearFootCenters, ...frontLegFootCenters];

    // Helper: emits a single watertight 45°-chamfered deck drip dam and records its footprint in `holeList`
    const addDeckDripDam = (targetMb, holeList, x0, x1, y0, y1, h, bev) => {
      const bot = ensureCCW2D([
        { x: x0, y: y0 }, { x: x1, y: y0 },
        { x: x1, y: y1 }, { x: x0, y: y1 }
      ]);
      const bx = Math.min(bev, (x1 - x0) * 0.25);
      const by = Math.min(bev, (y1 - y0) * 0.25);
      const top = ensureCCW2D([
        { x: x0 + bx, y: y0 + by }, { x: x1 - bx, y: y0 + by },
        { x: x1 - bx, y: y1 - by }, { x: x0 + bx, y: y1 - by }
      ]);
      addLoftWallLoop(targetMb, bot, top, zTop, zTop + h, false);
      targetMb.addTriangulatedZ(top, [], zTop + h, true);
      holeList.push(bot);
    };

    const addDeckRampSegment = (targetMb, holeList, x0, x1, y0, y1, hFront, hRear) => {
      const rampBot = ensureCCW2D([
        { x: x0, y: y0 }, { x: x1, y: y0 },
        { x: x1, y: y1 }, { x: x0, y: y1 }
      ]);
      const bx = Math.min(0.5, (x1 - x0) * 0.15);
      const byRear = Math.min(0.5, (y1 - y0) * 0.15);
      const b0 = targetMb.addVertex(x0, y0, zTop);
      const b1 = targetMb.addVertex(x1, y0, zTop);
      const b2 = targetMb.addVertex(x1, y1, zTop);
      const b3 = targetMb.addVertex(x0, y1, zTop);
      const t0 = targetMb.addVertex(x0 + bx, y0, zTop + hFront);
      const t1 = targetMb.addVertex(x1 - bx, y0, zTop + hFront);
      const t2 = targetMb.addVertex(x1 - bx, y1 - byRear, zTop + hRear);
      const t3 = targetMb.addVertex(x0 + bx, y1 - byRear, zTop + hRear);
      targetMb.addQuadIdx(b0, b1, t1, t0);
      targetMb.addQuadIdx(b1, b2, t2, t1);
      targetMb.addQuadIdx(b2, b3, t3, t2);
      targetMb.addQuadIdx(b3, b0, t0, t3);
      targetMb.addQuadIdx(t0, t1, t2, t3);
      holeList.push(rampBot);
    };

    // =========================================================================
    // PART 1: 01_water_sump_base.stl (Monolithic Waterproof Wet Sump + Extended Front Anti-Tip Sled & Twin Front Piers!)
    // =========================================================================
    {
      const mb = new ManifoldMeshBuilder();

      const tolY = tol / kin.pinchLow.cos;
      const yNotchMinBot = kin.pinchLow.frontYAtSaddle - tolY;
      const yNotchMaxBot = kin.pinchLow.backYAtSaddle + tolY;
      const yNotchMinTop = kin.pinchLow.frontYAtTop - tolY;
      const yNotchMaxTop = kin.pinchLow.backYAtTop + tolY;
      const frontSplitYs = [yNotchMinBot, yNotchMaxBot];

      // Laser-round 32-segment vertical Ø10.0 mm drain bore + bridged side-exit chute + 6.0 mm anti-wick pour spout
      const drainHolePoly = makeCircle2D(dp.x, dp.y, dp.boreR, 32);
      const rightSemiCCW = [];
      for (let i = 24; i < 32; i++) rightSemiCCW.push(drainHolePoly[i]);
      for (let i = 0; i <= 8; i++) rightSemiCCW.push(drainHolePoly[i]);
      const rightSemiCW = rightSemiCCW.slice().reverse();
      const leftSemiCW = [];
      for (let i = 24; i >= 8; i--) leftSemiCW.push(drainHolePoly[i]);

      const chuteYBot = drainHolePoly[24].y;
      const chuteYTop = drainHolePoly[8].y;
      const spoutWallT = Math.min(2.0, Math.max(1.2, chuteYBot - (footY0 + footCornerR + 0.4)));
      const ySpoutBot = chuteYBot - spoutWallT;
      const ySpoutTop = chuteYTop + spoutWallT;

      const frontWaistTaper0 = frontFootCenters[0].y + 10.5;
      const frontWaistDx = Math.max(footSeamL - footFrontL, footR - footSeamR);
      const frontWaistTaper1 = frontWaistTaper0 + frontWaistDx + 2.0;
      const hasFrontWaist = Boolean(
        sp.hasFrontBaseExt &&
        frontWaistDx > 1.5 &&
        (frontWaistTaper1 < ySpoutBot - 6.0)
      );
      const xChuteWallL = hasFrontWaist ? footSeamL : footFrontL;
      const xSpoutFloor0 = xChuteWallL - Math.max(2.5, (dp.spoutLen || 6.0) - 1.5);
      const xSpoutTip = xChuteWallL - (dp.spoutLen || 6.0);
      const frontWaistBot = hasFrontWaist
        ? { yTaper0: frontWaistTaper0, yTaper1: frontWaistTaper1, xMidL: footSeamL, xMidR: footSeamR }
        : null;
      const frontWaistTop = hasFrontWaist
        ? {
            yTaper0: frontWaistTaper0,
            yTaper1: frontWaistTaper1,
            xMidL: footSeamL + footPlinthInset,
            xMidR: footSeamR - footPlinthInset
          }
        : null;

      const footTenonOpts = {
        bodyL: xSumpL,
        bodyR: xR,
        xs: sp.tenonXs,
        neckHW: sp.neckHalfX,
        headHW: sp.headHalfX,
        depth: sp.tenonDepth,
        mode: 'dovetail'
      };
      const footFrontDoveOpts = hasFrontDove
        ? {
            cx: fd.centerX,
            neckHW: fd.neckHalfX,
            headHW: fd.headHalfX,
            depth: fd.depth,
            mode: 'dovetail',
            bodyBL: xSumpL + bodyCornerR,
            bodyBR: xR - bodyCornerR
          }
        : null;
      const baseFootSpout0 = buildFrontSumpFoot(
        footFrontL, footR, footY0, ySeam, footCornerR, 5,
        { yTop: chuteYTop, yBot: chuteYBot, ySpoutTop, ySpoutBot, xSpoutTip: xSpoutFloor0, rightSemiCW, mode: 'spout-solid' },
        footTenonOpts,
        frontWaistBot,
        footFrontDoveOpts
      ).poly;
      const baseFootSpout1 = buildFrontSumpFoot(
        footFrontL, footR, footY0, ySeam, footCornerR, 5,
        { yTop: chuteYTop, yBot: chuteYBot, ySpoutTop, ySpoutBot, xSpoutTip, rightSemiCW, mode: 'spout-solid' },
        footTenonOpts,
        frontWaistBot,
        footFrontDoveOpts
      ).poly;
      const baseFootChutedPoly = buildFrontSumpFoot(
        footFrontL, footR, footY0, ySeam, footCornerR, 5,
        { yTop: chuteYTop, yBot: chuteYBot, ySpoutTop, ySpoutBot, xSpoutTip, rightSemiCW, mode: 'spout-open' },
        footTenonOpts,
        frontWaistBot,
        footFrontDoveOpts
      ).poly;
      const baseFootPoly = buildFrontSumpFoot(
        footFrontL, footR, footY0, ySeam, footCornerR, 5,
        { yTop: chuteYTop, yBot: chuteYBot, ySpoutTop, ySpoutBot, xSpoutTip, rightSemiCW, mode: 'flush' },
        footTenonOpts,
        frontWaistBot,
        footFrontDoveOpts
      ).poly;
      const baseFootTopBuilt = buildFrontSumpFoot(
        footFrontL + footPlinthInset, footR - footPlinthInset, footY0, ySeam, Math.max(2.6, footCornerR - footPlinthInset * 0.6), 5,
        { yTop: chuteYTop, yBot: chuteYBot, ySpoutTop, ySpoutBot, xSpoutTip, rightSemiCW, mode: 'flush' },
        footTenonOpts,
        frontWaistTop,
        footFrontDoveOpts
      );
      const baseFootTopPoly = baseFootTopBuilt.poly;

      const chuteFloorPoly = ensureCCW2D([
        { x: xSpoutTip, y: chuteYBot },
        { x: xChuteWallL, y: chuteYBot },
        ...rightSemiCCW,
        { x: xChuteWallL, y: chuteYTop },
        { x: xSpoutTip, y: chuteYTop }
      ]);
      const chuteCeilingPoly = ensureCCW2D([
        { x: xChuteWallL, y: chuteYBot },
        ...leftSemiCW,
        { x: xChuteWallL, y: chuteYTop }
      ]);
      const spoutTopWallBot = ensureCCW2D([
        { x: xSpoutTip, y: ySpoutBot }, { x: xChuteWallL, y: ySpoutBot },
        { x: xChuteWallL, y: chuteYBot }, { x: xSpoutTip, y: chuteYBot }
      ]);
      const spoutTopWallTop = ensureCCW2D([
        { x: xSpoutTip, y: chuteYTop }, { x: xChuteWallL, y: chuteYTop },
        { x: xChuteWallL, y: ySpoutTop }, { x: xSpoutTip, y: ySpoutTop }
      ]);

      const frontFootHoles = frontFootCenters.map(c => makeCircle2D(c.x, c.y, kin.boltHoleR, 24));
      const frontFootSockets = frontFootCenters.map(c => makeCircle2D(c.x, c.y, footSocketR, 24));

      // Extended Front Anti-Tip Sled Lightening Window + Twin Sculpted Front Worktable Support Piers + 45° Gusseted Rail Spines!
      // Piers align cleanly with the sump's outer walls (and strictly inside the open bays between 02_removable_worktable's underside ribs!)
      const xPierL0 = Math.max(xChuteWallL + footPlinthInset + 1.0, xSumpL);
      const xPierL1 = xPierL0 + 8.5;
      const xPierR1 = Math.min((hasFrontWaist ? footSeamR : footR) - footPlinthInset - 1.0, xR);
      const xPierR0 = xPierR1 - 8.5;
      const yPierMin = footY0 + 7.0;
      const yPierMax = Math.min(yFront - 9.5, yPierMin + 13.0); // Always >= 4.8 mm clear of worktable front skirt railOuterF!
      const hasFrontPiers = Boolean(
        sp.hasFrontBaseExt &&
        (yPierMin >= kin.tableMinY + 11.5) &&
        (yPierMax - yPierMin >= 10.0) &&
        (xPierL1 - xPierL0 >= 7.5) &&
        (xPierR1 - xPierR0 >= 7.5) &&
        (xPierR0 - xPierL1 >= 12.0)
      );
      const ySpineBack = yFront - 2.0;
      const hasSpineKeel = hasFrontPiers && (ySpineBack - yPierMax >= 14.0);
      const gussetLenY = hasSpineKeel ? Math.min(13.0, (ySpineBack - yPierMax) - 2.0) : 0;
      const yGussetEnd = yPierMax + gussetLenY;
      const zSpineTop = zFloor + 7.5;
      const zGussetTop = zSpineTop + gussetLenY; // Exact 45.0° inward architectural knee slope -> 0° overhang!
      const zPierTop = zTop - 0.15;              // Precision 0.15 mm seating clearance directly under 02_removable_worktable!

      const makePierBasePoly = (x0, x1) => {
        if (!hasSpineKeel) {
          return ensureCCW2D([
            { x: x0, y: yPierMin }, { x: x1, y: yPierMin },
            { x: x1, y: yPierMax }, { x: x0, y: yPierMax }
          ]);
        }
        return ensureCCW2D([
          { x: x0, y: yPierMin },
          { x: x1, y: yPierMin },
          { x: x1, y: yGussetEnd },
          { x: x1, y: ySpineBack },
          { x: x0, y: ySpineBack },
          { x: x0, y: yGussetEnd }
        ]);
      };
      const pierBaseL = hasFrontPiers ? makePierBasePoly(xPierL0, xPierL1) : null;
      const pierBaseR = hasFrontPiers ? makePierBasePoly(xPierR0, xPierR1) : null;

      // Generous open center twin-outrigger lightening window inside the extended front anti-tip sled!
      const winX0 = xPierL1 + 2.5;
      const winX1 = xPierR0 - 2.5;
      const winY0 = yPierMax + 3.0;
      const winY1 = yFront - 5.5;
      const hasSledWindow = Boolean(hasFrontPiers && (winX1 - winX0 >= 16.0) && (winY1 - winY0 >= 18.0));
      const frontSledWinPoly = hasSledWindow
        ? makeRoundedRect2D(0.5 * (winX0 + winX1), 0.5 * (winY0 + winY1), winX1 - winX0, winY1 - winY0, Math.min(6.0, (winX1 - winX0) * 0.25, (winY1 - winY0) * 0.25), 4)
        : null;

      // Worktable wing bounds & Station 1 + Station 2 vertical 45° right-side dovetail rails on 01_water_sump_base!
      const hasRearWingSlots = Boolean(wrs && wrs.enabled && (wrs.zFloor > wrs.wingFullZ + 1.0));
      const zWingFull = hasRearWingSlots ? wrs.wingFullZ : zSaddle;
      const wingOutMax = Math.max(xSumpL - tw.leftX, tw.rightX - xR);
      const zTenonTipTop = Math.min(sp.tenonTipTopZ, zWingFull - Math.ceil(wingOutMax * 1.08) - 1.0);
      const zTenonMid = Math.min(sp.tenonMidZ, zTenonTipTop - 3.5);
      const zTenonStraightTop = Math.min(sp.tenonStraightTopZ, zTenonMid - 3.5);
      const zWingBot = Math.max(zTenonTipTop + 0.5, zWingFull - Math.ceil(wingOutMax * 1.08));

      const dtFrontActive = Boolean(
        sr && sr.enabled &&
        (sr.zCorbelBot > zFloor + 2.0) &&
        (sr.zRailTop < zTenonStraightTop - 1.5) &&
        ((sr.centerY - sr.headHalfY) > tw.minY + 4.5) &&
        ((sr.centerY + sr.headHalfY) < tw.maxY - 4.5)
      );
      const dtFarFrontActive = Boolean(
        fsr && fsr.enabled &&
        (fsr.zCorbelBot > zFloor + 2.0) &&
        (fsr.zRailTop < zTenonStraightTop - 1.5) &&
        ((fsr.centerY - fsr.headHalfY) > yFront + 5.5) &&
        (!dtFrontActive || (fsr.centerY + fsr.headHalfY) < (sr.centerY - sr.headHalfY - 4.0))
      );
      const dtRearSideActive = Boolean(
        rsr && rsr.enabled &&
        (rsr.zCorbelBot > zFloor + 2.0) &&
        (rsr.zRailTop < zTenonStraightTop - 1.5) &&
        ((rsr.centerY - rsr.headHalfY) > tw.maxY + 2.0) &&
        ((rsr.centerY + rsr.headHalfY) < ySeam - 3.0)
      );
      const anyFrontSideRail = dtFarFrontActive || dtFrontActive || dtRearSideActive;

      const makeFrontRightRails = (sideMode = 'anchor') => {
        if (!anyFrontSideRail) return null;
        const arr = [];
        if (dtFarFrontActive) {
          arr.push({
            mode: sideMode,
            yNeck0: fsr.centerY - fsr.neckHalfY,
            yNeck1: fsr.centerY + fsr.neckHalfY,
            yHead0: fsr.centerY - fsr.headHalfY,
            yHead1: fsr.centerY + fsr.headHalfY,
            xOut: xR + fsr.depth
          });
        }
        if (dtFrontActive) {
          arr.push({
            mode: sideMode,
            yNeck0: sr.centerY - sr.neckHalfY,
            yNeck1: sr.centerY + sr.neckHalfY,
            yHead0: sr.centerY - sr.headHalfY,
            yHead1: sr.centerY + sr.headHalfY,
            xOut: xR + sr.depth
          });
        }
        if (dtRearSideActive) {
          arr.push({
            mode: sideMode,
            yNeck0: rsr.centerY - rsr.neckHalfY,
            yNeck1: rsr.centerY + rsr.neckHalfY,
            yHead0: rsr.centerY - rsr.headHalfY,
            yHead1: rsr.centerY + rsr.headHalfY,
            xOut: xR + rsr.depth
          });
        }
        return arr;
      };

      const tenonSpecDove = { xs: sp.tenonXs, neckHW: sp.neckHalfX, headHW: sp.headHalfX, depth: sp.tenonDepth, mode: 'dovetail' };
      const tenonSpecRect = { xs: sp.tenonXs, neckHW: sp.neckHalfX, headHW: sp.neckHalfX, depth: sp.tenonDepth * 0.5, mode: 'rect' };
      const tenonSpecFlat = { xs: sp.tenonXs, neckHW: sp.neckHalfX, headHW: sp.neckHalfX, depth: 0, mode: 'anchor' };
      const frontDoveSpecDove = hasFrontDove ? { cx: fd.centerX, neckHW: fd.neckHalfX, headHW: fd.headHalfX, depth: fd.depth, mode: 'dovetail' } : null;
      const frontDoveSpecRect = hasFrontDove ? { cx: fd.centerX, neckHW: fd.neckHalfX, headHW: fd.neckHalfX, depth: fd.depth * 0.5, mode: 'rect' } : null;
      const frontDoveSpecFlat = hasFrontDove ? { cx: fd.centerX, neckHW: fd.neckHalfX, headHW: fd.neckHalfX, depth: 0, mode: 'anchor' } : null;

      const frontBodyAt = (z, sideMode = 'anchor', tenonSpec = tenonSpecFlat, frontDoveSpec = frontDoveSpecFlat) => {
        const t = Math.max(0, Math.min(1, (z - zWingBot) / Math.max(1e-4, zWingFull - zWingBot)));
        return buildFrontSumpBody(
          xSumpL, xR, yFront, ySeam, bodyCornerR, 5, frontSplitYs,
          {
            minY: tw.minY,
            maxY: tw.maxY,
            leftX: xSumpL + t * (tw.leftX - xSumpL),
            rightX: xR + t * (tw.rightX - xR),
            chamfer: 4.0
          },
          makeFrontRightRails(sideMode),
          tenonSpec,
          frontDoveSpec
        );
      };

      const bodyDoveBuilt = frontBodyAt(zFloor, 'anchor', tenonSpecDove, frontDoveSpecDove);
      const bodyDovePoly = bodyDoveBuilt.poly;
      // Above zSideTop, keep any saddle-notch splitYs inside a forward rail's neck span (matched 1-to-1 on the rail top cap!)
      const bodyAboveDovePoly = anyFrontSideRail
        ? frontBodyAt(zFloor, 'anchor-keep-splits', tenonSpecDove, frontDoveSpecDove).poly
        : bodyDovePoly;
      const bodyRectBuilt = frontBodyAt(zTenonMid, 'anchor-keep-splits', tenonSpecRect, frontDoveSpecRect);
      const bodyRectPoly = bodyRectBuilt.poly;
      const bodyFlatBuilt = frontBodyAt(zWingBot, 'anchor-keep-splits', tenonSpecFlat, frontDoveSpecFlat);
      const bodyFlatPoly = bodyFlatBuilt.poly;
      const bodyWingFullBuilt = frontBodyAt(zWingFull, 'anchor-keep-splits', tenonSpecFlat, frontDoveSpecFlat);
      const bodyWingBuilt = frontBodyAt(zSaddle, 'anchor-keep-splits', tenonSpecFlat, frontDoveSpecFlat);

      // Horizontal top cap(s) for the chamfered stabilizer plinth at Z = zFloor
      // When the front dovetail sits flush at y = yFront, split cleanly into left & right plinth ledges
      // (100% 1-to-1 vertex-matched around both front & rear seams with ZERO T-junctions!)
      const leftPlinthCapPoly = hasFrontDove
        ? ensureCCW2D([
            ...[...bodyDoveBuilt.bl].reverse(),
            ...[...bodyDoveBuilt.leftSplits].reverse(),
            { x: xSumpL, y: ySeam },
            { x: xChuteWallL + footPlinthInset, y: ySeam },
            ...baseFootTopBuilt.leftPts,
            ...baseFootTopBuilt.bl
          ])
        : null;
      const rightPlinthCapPoly = hasFrontDove
        ? ensureCCW2D([
            ...baseFootTopBuilt.br,
            ...baseFootTopBuilt.rightPts,
            { x: (hasFrontWaist ? footSeamR : footR) - footPlinthInset, y: ySeam },
            { x: xR, y: ySeam },
            ...[...bodyDoveBuilt.rightSplits].reverse(),
            ...[...bodyDoveBuilt.br].reverse()
          ])
        : null;
      const frontPlinthCapPoly = hasFrontDove
        ? null
        : ensureCCW2D([
            ...baseFootTopBuilt.br,
            ...baseFootTopBuilt.rightPts,
            { x: (hasFrontWaist ? footSeamR : footR) - footPlinthInset, y: ySeam },
            { x: xR, y: ySeam },
            ...[...bodyDoveBuilt.rightSplits].reverse(),
            ...[...bodyDoveBuilt.br].reverse(),
            ...[...bodyDoveBuilt.bl].reverse(),
            ...[...bodyDoveBuilt.leftSplits].reverse(),
            { x: xSumpL, y: ySeam },
            { x: xChuteWallL + footPlinthInset, y: ySeam },
            ...baseFootTopBuilt.leftPts,
            ...baseFootTopBuilt.bl
          ]);

      // 3-tier unbroken waterproof sump interior cavity (identical to v2.1.0 — 100% monolithic & leakproof!)
      const cy0 = sc.yMin;
      const cy1 = sc.yMax;
      const xCradleL_In = kin.leftBridgeInnerX - 0.5;
      const xCradleL_Lip = kin.leftBridgeOuterX - cm.tol;
      const xCradleR_In = kin.spineInnerX + 0.5;
      const xCradleR_Lip = kin.spineOuterX + cm.tol;

      const markY0 = yNotchMaxBot + 6.0;
      const markY1 = Math.min(cy0 - 6.0, markY0 + 36.0);
      const hasWaterMark = (markY1 - markY0 >= 14.0) && (kin.waterLevelZ > zLipTop + 5.0) && (kin.waterLevelZ < zSaddle - 5.0);
      const waterMarkInset = 1.6;
      const waterMarkEndCh = 2.0;
      const zWaterMarkTop = kin.waterLevelZ;
      const zWaterMarkBot = zWaterMarkTop - 1.8;
      const markFlatOpts = hasWaterMark ? { y0: markY0, y1: markY1, endCh: waterMarkEndCh, inset: 0 } : null;
      const markOutOpts = hasWaterMark ? { y0: markY0, y1: markY1, endCh: waterMarkEndCh, inset: waterMarkInset } : null;

      const sumpBaseBuilt = buildCradleSumpCavity(
        kin.sumpInnerMinX, kin.sumpInnerMaxX, kin.sumpInnerMinY, kin.sumpInnerMaxY,
        4.0, 4, yNotchMinBot, yNotchMaxBot, cy0, cy1, xCradleL_In, xCradleR_In, xCradleL_Lip, xCradleR_Lip, markFlatOpts
      );
      const sumpLipBuilt = buildCradleSumpCavity(
        kin.sumpInnerMinX, kin.sumpInnerMaxX, kin.sumpInnerMinY, kin.sumpInnerMaxY,
        4.0, 4, yNotchMinBot, yNotchMaxBot, cy0, cy1, xCradleL_Lip, xCradleR_Lip, null, null, markFlatOpts
      );
      const sumpFullBuilt = buildCradleSumpCavity(
        kin.sumpInnerMinX, kin.sumpInnerMaxX, kin.sumpInnerMinY, kin.sumpInnerMaxY,
        4.0, 4, yNotchMinBot, yNotchMaxBot, cy0, cy1, kin.sumpInnerMinX, kin.sumpInnerMaxX, null, null, markFlatOpts
      );
      const sumpMarkBuilt = hasWaterMark
        ? buildCradleSumpCavity(
            kin.sumpInnerMinX, kin.sumpInnerMaxX, kin.sumpInnerMinY, kin.sumpInnerMaxY,
            4.0, 4, yNotchMinBot, yNotchMaxBot, cy0, cy1, kin.sumpInnerMinX, kin.sumpInnerMaxX, null, null, markOutOpts
          )
        : null;
      const waterMarkShelfPoly = hasWaterMark
        ? ensureCCW2D([
            { x: kin.sumpInnerMinX, y: markY0 - waterMarkEndCh },
            { x: kin.sumpInnerMinX + waterMarkInset, y: markY0 },
            { x: kin.sumpInnerMinX + waterMarkInset, y: markY1 },
            { x: kin.sumpInnerMinX, y: markY1 + waterMarkEndCh },
            { x: kin.sumpInnerMinX, y: markY1 },
            { x: kin.sumpInnerMinX, y: markY0 }
          ])
        : null;

      const leftSeatPoly = ensureCCW2D([
        { x: xCradleL_Lip, y: cy0 }, { x: xCradleL_In, y: cy0 },
        { x: xCradleL_In, y: cy1 },  { x: xCradleL_Lip, y: cy1 }
      ]);
      const rightSeatPoly = ensureCCW2D([
        { x: xCradleR_In, y: cy0 },  { x: xCradleR_Lip, y: cy0 },
        { x: xCradleR_Lip, y: cy1 }, { x: xCradleR_In, y: cy1 }
      ]);
      const leftLipTopPoly = ensureCCW2D([
        { x: kin.sumpInnerMinX, y: cy0 }, { x: xCradleL_Lip, y: cy0 },
        { x: xCradleL_Lip, y: cy1 },      { x: kin.sumpInnerMinX, y: cy1 }
      ]);
      const rightLipTopPoly = ensureCCW2D([
        { x: xCradleR_Lip, y: cy0 },      { x: kin.sumpInnerMaxX, y: cy0 },
        { x: kin.sumpInnerMaxX, y: cy1 }, { x: xCradleR_Lip, y: cy1 }
      ]);

      // Upper sump rim polygons [zSaddle .. zTop] (match ALL right-wall rail anchor splits 1-to-1 with bodyWingBuilt!)
      const rightFrontPtsBot = bodyWingBuilt.rightSplits.filter(p => p.y < yNotchMinBot - 1e-4);
      const yFrontCornerEnd = yFront + bodyCornerR;
      const rightFrontPtsTop = rightFrontPtsBot.map(p => ({
        x: p.x,
        y: (p.y < yNotchMinTop - 0.25)
          ? p.y
          : (yFrontCornerEnd + ((p.y - yFrontCornerEnd) / Math.max(1e-4, yNotchMinBot - yFrontCornerEnd)) * (yNotchMinTop - yFrontCornerEnd))
      }));
      const rightSaddleInnerPts = bodyWingBuilt.rightSplits.filter(p => p.y > yNotchMinBot + 1e-4 && p.y < yNotchMaxBot - 1e-4);

      const makeFrontRimPoly = (yNMin, rFrontPts) => ensureCCW2D([
        ...bodyWingBuilt.br,
        ...rFrontPts,
        { x: xR, y: yNMin },
        { x: kin.sumpInnerMaxX, y: yNMin },
        ...sumpFullBuilt.br.slice().reverse(),
        ...sumpFullBuilt.bl.slice().reverse(),
        { x: kin.sumpInnerMinX, y: yNMin },
        { x: xSumpL, y: yNMin },
        ...bodyWingBuilt.bl,
        ...bodyWingBuilt.frontEdge
      ]);
      const frontRimPolyBot = makeFrontRimPoly(yNotchMinBot, rightFrontPtsBot);
      const frontRimPolyTop = makeFrontRimPoly(yNotchMinTop, rightFrontPtsTop);

      const rightRearPtsBot = bodyWingBuilt.rightSplits.filter(p => p.y >= yNotchMaxBot - 1e-4);
      const leftRearPtsBot = bodyWingBuilt.leftSplits.filter(p => p.y >= yNotchMaxBot - 1e-4);
      const rightRearPtsTop = rightRearPtsBot.map((p, idx) => idx === 0 ? { x: p.x, y: yNotchMaxTop } : p);
      const leftRearPtsTop = leftRearPtsBot.map((p, idx) => idx === leftRearPtsBot.length - 1 ? { x: p.x, y: yNotchMaxTop } : p);

      const makeFrontRearRimPoly = (rPts, lPts, yNMax) => ensureCCW2D([
        ...rPts,
        ...bodyWingBuilt.topEdge,
        ...lPts,
        { x: kin.sumpInnerMinX, y: yNMax },
        ...(hasWaterMark
          ? [
              { x: kin.sumpInnerMinX, y: markY0 - waterMarkEndCh },
              { x: kin.sumpInnerMinX, y: markY0 },
              { x: kin.sumpInnerMinX, y: markY1 },
              { x: kin.sumpInnerMinX, y: markY1 + waterMarkEndCh }
            ]
          : []),
        { x: kin.sumpInnerMinX, y: cy0 },
        { x: kin.sumpInnerMinX, y: cy1 },
        ...sumpFullBuilt.tl.slice().reverse(),
        ...sumpFullBuilt.tr.slice().reverse(),
        { x: kin.sumpInnerMaxX, y: cy1 },
        { x: kin.sumpInnerMaxX, y: cy0 },
        { x: kin.sumpInnerMaxX, y: yNMax }
      ]);
      const frontRearRimBot = makeFrontRearRimPoly(rightRearPtsBot, leftRearPtsBot, yNotchMaxBot);
      const frontRearRimTop = makeFrontRearRimPoly(rightRearPtsTop, leftRearPtsTop, yNotchMaxTop);

      const leftSaddleFloor = ensureCCW2D([
        { x: xSumpL, y: yNotchMinBot },
        { x: kin.sumpInnerMinX, y: yNotchMinBot },
        { x: kin.sumpInnerMinX, y: yNotchMaxBot },
        { x: xSumpL, y: yNotchMaxBot }
      ]);
      const rightSaddleFloor = ensureCCW2D([
        { x: kin.sumpInnerMaxX, y: yNotchMinBot },
        { x: xR, y: yNotchMinBot },
        ...rightSaddleInnerPts,
        { x: xR, y: yNotchMaxBot },
        { x: kin.sumpInnerMaxX, y: yNotchMaxBot }
      ]);

      // ---- EMIT 100% WATERTIGHT MANIFOLD Z-STACK FOR 01_water_sump_base.stl ----
      const botFootHoles = [...frontFootSockets, ...(hasSledWindow ? [frontSledWinPoly] : [])];
      mb.addTriangulatedZ(baseFootSpout0, botFootHoles, z0, false);
      addLoftWallLoop(mb, baseFootSpout0, baseFootSpout1, z0, zChuteBot, false);

      // 2× Far-forward anti-slip TPU foot sockets + 45° cones + hold-down bores [z0 .. zFloor]
      frontFootHoles.forEach((hole, i) => {
        const sock = frontFootSockets[i];
        mb.addWallLoop(sock, z0, zFootSockTop, true);
        addLoftWallLoop(mb, sock, hole, zFootSockTop, zFootConeTop, true);
        mb.addWallLoop(hole, zFootConeTop, zFloor, true);
      });
      if (hasSledWindow) {
        mb.addWallLoop(frontSledWinPoly, z0, zFloor, true);
      }

      // Bridged drain chute & anti-wick pour spout [zChuteBot .. zChuteTop]
      mb.addTriangulatedZ(chuteFloorPoly, [], zChuteBot, true);
      mb.addWallLoop(baseFootChutedPoly, zChuteBot, zChuteTop, false);
      mb.addTriangulatedZ(spoutTopWallBot, [], zChuteTop, true);
      mb.addTriangulatedZ(spoutTopWallTop, [], zChuteTop, true);
      mb.addTriangulatedZ(chuteCeilingPoly, [], zChuteTop, false);

      // Stabilizer plinth & sloped waterproof sump floor [zChuteTop .. zFloor]
      const fs = kin.sumpFloorSlope;
      const useSlopedFloor = Boolean(fs && fs.enabled && (zFloor + fs.maxRiseZ < zSeat - 0.5));
      const zFloorAt = useSlopedFloor
        ? (x, y) => zFloor + fs.gx * Math.max(0, x - fs.originX) + fs.gy * Math.max(0, y - fs.originY)
        : () => zFloor;

      mb.addWallLoop(baseFootPoly, zChuteTop, zFootBevelBot, false);
      addLoftWallLoop(mb, baseFootPoly, baseFootTopPoly, zFootBevelBot, zFloor, false);
      if (useSlopedFloor) {
        addVariableWallLoop(mb, drainHolePoly, () => zChuteTop, zFloorAt, true);
      } else {
        mb.addWallLoop(drainHolePoly, zChuteTop, zFloor, true);
      }

      // Cap plinth top around wet sump body & foot holes (left/right ledges when front dovetail sits flush at yFront!)
      if (hasFrontDove) {
        mb.addTriangulatedZ(leftPlinthCapPoly, [frontFootHoles[0]], zFloor, true);
        mb.addTriangulatedZ(rightPlinthCapPoly, [frontFootHoles[1]], zFloor, true);
      } else {
        const plinthTopHoles = [
          ...frontFootHoles,
          ...(hasSledWindow ? [frontSledWinPoly] : []),
          ...(hasFrontPiers ? [pierBaseL, pierBaseR] : [])
        ];
        mb.addTriangulatedZ(frontPlinthCapPoly, plinthTopHoles, zFloor, true);
      }
      if (useSlopedFloor) {
        addSlopedTriangulatedZ(mb, sumpBaseBuilt.poly, [drainHolePoly], zFloorAt, true);
      } else {
        mb.addTriangulatedZ(sumpBaseBuilt.poly, [drainHolePoly], zFloor, true);
      }

      // Twin Sculpted Front Worktable Support Piers + 45° Gusseted Rail Spines (0.0° overhang, ZERO bridges!)
      if (hasFrontPiers) {
        for (const [x0, x1, baseP] of [
          [xPierL0, xPierL1, pierBaseL],
          [xPierR0, xPierR1, pierBaseR]
        ]) {
          const colPoly = ensureCCW2D([
            { x: x0, y: yPierMin }, { x: x1, y: yPierMin },
            { x: x1, y: yPierMax }, { x: x0, y: yPierMax }
          ]);
          if (hasSpineKeel) {
            const gussetBot = ensureCCW2D([
              { x: x0, y: yPierMin }, { x: x1, y: yPierMin },
              { x: x1, y: yGussetEnd }, { x: x0, y: yGussetEnd }
            ]);
            const spineRearCap = ensureCCW2D([
              { x: x0, y: yGussetEnd }, { x: x1, y: yGussetEnd },
              { x: x1, y: ySpineBack }, { x: x0, y: ySpineBack }
            ]);
            mb.addWallLoop(baseP, zFloor, zSpineTop, false);
            mb.addTriangulatedZ(spineRearCap, [], zSpineTop, true);
            addLoftWallLoop(mb, gussetBot, colPoly, zSpineTop, zGussetTop, false);
            mb.addWallLoop(colPoly, zGussetTop, zPierTop, false);
          } else {
            mb.addWallLoop(colPoly, zFloor, zPierTop, false);
          }
          mb.addTriangulatedZ(colPoly, [], zPierTop, true);
        }
      }

      // Outer Sump Wall Stack [zFloor .. zTenonStraightTop] w/ Far-Front (1a), Mid-Front (1b) & Rear-Side (2) Right Dovetail Rails + Twin Rear Glue Tenons!
      if (anyFrontSideRail) {
        const refRail = dtFarFrontActive ? fsr : (dtFrontActive ? sr : rsr);
        const zC0 = refRail.zCorbelBot;
        const zC1 = refRail.zCorbelMid;
        const zC2 = refRail.zRailBot;
        const zSideTop = refRail.zRailTop;
        const bodySideBlock = frontBodyAt(zFloor, 'block', tenonSpecDove, frontDoveSpecDove).poly;
        const bodySideDove = frontBodyAt(zFloor, 'dovetail', tenonSpecDove, frontDoveSpecDove).poly;
        const activeRightSpecs = [
          ...(dtFarFrontActive ? [{ yNeck0: fsr.centerY - fsr.neckHalfY, yNeck1: fsr.centerY + fsr.neckHalfY, yHead0: fsr.centerY - fsr.headHalfY, yHead1: fsr.centerY + fsr.headHalfY, depth: fsr.depth }] : []),
          ...(dtFrontActive ? [{ yNeck0: sr.centerY - sr.neckHalfY, yNeck1: sr.centerY + sr.neckHalfY, yHead0: sr.centerY - sr.headHalfY, yHead1: sr.centerY + sr.headHalfY, depth: sr.depth }] : []),
          ...(dtRearSideActive ? [{ yNeck0: rsr.centerY - rsr.neckHalfY, yNeck1: rsr.centerY + rsr.neckHalfY, yHead0: rsr.centerY - rsr.headHalfY, yHead1: rsr.centerY + rsr.headHalfY, depth: rsr.depth }] : [])
        ];

        mb.addWallLoop(bodyDovePoly, zFloor, zC0, false);
        const nB = bodyDovePoly.length;
        for (let i = 0; i < nB; i++) {
          const nxt = (i + 1) % nB;
          const p0 = bodyDovePoly[i];
          const p1 = bodyDovePoly[nxt];
          const rMatch = activeRightSpecs.find(rs =>
            Math.abs(p0.x - xR) < 1e-4 && Math.abs(p1.x - xR) < 1e-4 &&
            Math.abs(p0.y - rs.yNeck0) < 1e-4 && Math.abs(p1.y - rs.yNeck1) < 1e-4
          );
          if (rMatch) {
            const a0 = mb.addVertex(xR, rMatch.yNeck0, zC0);
            const d0 = mb.addVertex(xR, rMatch.yNeck1, zC0);
            const a1 = mb.addVertex(xR, rMatch.yNeck0, zC1);
            const b1 = mb.addVertex(xR + rMatch.depth, rMatch.yNeck0, zC1);
            const c1 = mb.addVertex(xR + rMatch.depth, rMatch.yNeck1, zC1);
            const d1 = mb.addVertex(xR, rMatch.yNeck1, zC1);
            mb.addTriIdx(a0, b1, a1);
            mb.addQuadIdx(a0, d0, c1, b1);
            mb.addTriIdx(d0, d1, c1);
          } else {
            const v00 = mb.addVertex(p0.x, p0.y, zC0);
            const v01 = mb.addVertex(p1.x, p1.y, zC0);
            const v11 = mb.addVertex(p1.x, p1.y, zC1);
            const v10 = mb.addVertex(p0.x, p0.y, zC1);
            mb.addQuadIdx(v00, v01, v11, v10);
          }
        }
        addLoftWallLoop(mb, bodySideBlock, bodySideDove, zC1, zC2, false);
        mb.addWallLoop(bodySideDove, zC2, zSideTop, false);
        for (const rs of activeRightSpecs) {
          const insideSplitsDesc = frontSplitYs
            .filter(y => y > rs.yNeck0 + 0.05 && y < rs.yNeck1 - 0.05)
            .sort((a, b) => b - a);
          const cap = ensureCCW2D([
            { x: xR, y: rs.yNeck0 },
            { x: xR + rs.depth, y: rs.yHead0 },
            { x: xR + rs.depth, y: rs.yHead1 },
            { x: xR, y: rs.yNeck1 },
            ...insideSplitsDesc.map(y => ({ x: xR, y }))
          ]);
          mb.addTriangulatedZ(cap, [], zSideTop, true);
        }
        mb.addWallLoop(bodyAboveDovePoly, zSideTop, zTenonStraightTop, false);
      } else {
        mb.addWallLoop(bodyAboveDovePoly, zFloor, zTenonStraightTop, false);
      }

      // Front & Twin Rear Male Dovetail 2-Stage Inward Lead-In Taper [zTenonStraightTop .. zTenonMid .. zTenonTipTop] (0.0° overhang!)
      addLoftWallLoop(mb, bodyAboveDovePoly, bodyRectPoly, zTenonStraightTop, zTenonMid, false);
      {
        const nR = bodyRectPoly.length;
        const dStub = sp.tenonDepth * 0.5;
        const dFrontStub = hasFrontDove ? (fd.depth * 0.5) : 0;
        let i = 0;
        while (i < nR) {
          const p0 = bodyRectPoly[i];
          const p1 = bodyRectPoly[(i + 1) % nR];
          const p2 = bodyRectPoly[(i + 2) % nR];
          const p3 = bodyRectPoly[(i + 3) % nR];
          const isRearTenonStub =
            Math.abs(p0.y - ySeam) < 1e-4 &&
            Math.abs(p1.y - (ySeam + dStub)) < 1e-4 &&
            Math.abs(p2.y - (ySeam + dStub)) < 1e-4 &&
            Math.abs(p3.y - ySeam) < 1e-4 &&
            Math.abs(p0.x - p1.x) < 1e-4 &&
            Math.abs(p2.x - p3.x) < 1e-4;
          const isFrontDoveStub =
            hasFrontDove &&
            Math.abs(p0.y - yFront) < 1e-4 &&
            Math.abs(p1.y - (yFront - dFrontStub)) < 1e-4 &&
            Math.abs(p2.y - (yFront - dFrontStub)) < 1e-4 &&
            Math.abs(p3.y - yFront) < 1e-4 &&
            Math.abs(p0.x - p1.x) < 1e-4 &&
            Math.abs(p2.x - p3.x) < 1e-4;
          if (isRearTenonStub || isFrontDoveStub) {
            const a0 = mb.addVertex(p0.x, p0.y, zTenonMid);
            const b0 = mb.addVertex(p1.x, p1.y, zTenonMid);
            const c0 = mb.addVertex(p2.x, p2.y, zTenonMid);
            const d0 = mb.addVertex(p3.x, p3.y, zTenonMid);
            const a1 = mb.addVertex(p0.x, p0.y, zTenonTipTop);
            const d1 = mb.addVertex(p3.x, p3.y, zTenonTipTop);
            mb.addTriIdx(a0, b0, a1);
            mb.addQuadIdx(b0, c0, d1, a1);
            mb.addTriIdx(c0, d0, d1);
            i += 3;
          } else {
            const v00 = mb.addVertex(p0.x, p0.y, zTenonMid);
            const v01 = mb.addVertex(p1.x, p1.y, zTenonMid);
            const v11 = mb.addVertex(p1.x, p1.y, zTenonTipTop);
            const v10 = mb.addVertex(p0.x, p0.y, zTenonTipTop);
            mb.addQuadIdx(v00, v01, v11, v10);
            i += 1;
          }
        }
      }

      // Upper Wet Sump Wall Stack + Symmetric 43° Corbelled Worktable Wings [zTenonTipTop .. zWingBot .. zWingFull .. zSaddle]
      mb.addWallLoop(bodyFlatPoly, zTenonTipTop, zWingBot, false);
      if (hasRearWingSlots) {
        addLoftWallLoop(mb, bodyFlatPoly, bodyWingFullBuilt.poly, zWingBot, zWingFull, false);
        mb.addWallLoop(bodyWingFullBuilt.poly, zWingFull, zSaddle, false);
      } else {
        addLoftWallLoop(mb, bodyFlatPoly, bodyWingBuilt.poly, zWingBot, zSaddle, false);
      }

      // Decoupled Sump Interior Cavity Wall Stack [zFloor .. zSaddle]
      if (useSlopedFloor) {
        addVariableWallLoop(mb, sumpBaseBuilt.poly, zFloorAt, () => zSeat, true);
      } else {
        mb.addWallLoop(sumpBaseBuilt.poly, zFloor, zSeat, true);
      }
      mb.addTriangulatedZ(leftSeatPoly, [], zSeat, true);
      mb.addTriangulatedZ(rightSeatPoly, [], zSeat, true);
      mb.addWallLoop(sumpLipBuilt.poly, zSeat, zLipTop, true);
      mb.addTriangulatedZ(leftLipTopPoly, [], zLipTop, true);
      mb.addTriangulatedZ(rightLipTopPoly, [], zLipTop, true);

      if (hasWaterMark) {
        mb.addWallLoop(sumpFullBuilt.poly, zLipTop, zWaterMarkBot, true);
        addLoftWallLoop(mb, sumpFullBuilt.poly, sumpMarkBuilt.poly, zWaterMarkBot, zWaterMarkTop, true);
        mb.addTriangulatedZ(waterMarkShelfPoly, [], zWaterMarkTop, true);
        mb.addWallLoop(sumpFullBuilt.poly, zWaterMarkTop, zSaddle, true);
      } else {
        mb.addWallLoop(sumpFullBuilt.poly, zLipTop, zSaddle, true);
      }

      // Horizontal saddle floors & angled front/rear top rim [zSaddle .. zTop]
      mb.addTriangulatedZ(leftSaddleFloor, [], zSaddle, true);
      mb.addTriangulatedZ(rightSaddleFloor, [], zSaddle, true);
      addLoftWallLoop(mb, frontRimPolyBot, frontRimPolyTop, zSaddle, zTop, false);
      addLoftWallLoop(mb, frontRearRimBot, frontRearRimTop, zSaddle, zTop, false);

      // Left & Right Sump Drip Dams + Front Half of Center Sump-Return Drain Ramp (100% on 01_water_sump_base!)
      const frontDeckHoles = [];
      if (dams && dams.hasLeftDam) {
        addDeckDripDam(mb, frontDeckHoles, dams.leftX0, dams.leftX1, dams.yMin, dams.yMax, dams.height, dams.bevel);
      }
      if (dams && dams.hasRightDam) {
        addDeckDripDam(mb, frontDeckHoles, dams.rightX0, dams.rightX1, dams.yMin, dams.yMax, dams.height, dams.bevel);
      }
      if (dams && dams.ramp && dams.ramp.enabled) {
        const r = dams.ramp;
        const yFrontEnd = Math.min(r.y1, ySeam - 0.15);
        if (yFrontEnd - r.y0 >= 1.5) {
          const frac = (yFrontEnd - r.y0) / Math.max(1e-4, r.y1 - r.y0);
          const hSeam = r.frontH + frac * (r.rearH - r.frontH);
          addDeckRampSegment(mb, frontDeckHoles, r.x0, r.x1, r.y0, yFrontEnd, r.frontH, hSeam);
        }
      }

      // Twin 45° Rear Undercut Wing Catch Slots [wrs.zFloor .. zTop]
      const rearWingSlotHoles = [];
      if (hasRearWingSlots) {
        for (const [sx0, sx1] of [[wrs.leftX0, wrs.leftX1], [wrs.rightX0, wrs.rightX1]]) {
          const botP = ensureCCW2D([
            { x: sx0, y: wrs.yFront }, { x: sx1, y: wrs.yFront },
            { x: sx1, y: wrs.yBack  }, { x: sx0, y: wrs.yBack  }
          ]);
          const topP = ensureCCW2D([
            { x: sx0, y: wrs.yFront }, { x: sx1, y: wrs.yFront },
            { x: sx1, y: wrs.yLip   }, { x: sx0, y: wrs.yLip   }
          ]);
          mb.addTriangulatedZ(botP, [], wrs.zFloor, true);
          addLoftWallLoop(mb, botP, topP, wrs.zFloor, wrs.zLipBot, true);
          mb.addWallLoop(topP, wrs.zLipBot, zTop, true);
          rearWingSlotHoles.push(topP);
        }
      }

      mb.addTriangulatedZ(frontRimPolyTop, [], zTop, true);
      mb.addTriangulatedZ(frontRearRimTop, [...frontDeckHoles, ...rearWingSlotHoles], zTop, true);
      mb.ensureOutwardWinding();

      const extNote = hasFrontDove
        ? `Front 45° Worktable-Leg Dovetail, ${Math.round(kin.sumpRearWallOuterY - yFront)} mm Bath Depth`
        : 'Compact front footprint';
      parts.push(createPart({
        id: 'housing_sump_base',
        name: `Monolithic Waterproof Water Sump Base (${extNote})`,
        category: 'chassis',
        filename: '01_water_sump_base.stl',
        mesh: mb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('PETG_BASIC_WHITE', '100% seamless unbroken wet water bath (ZERO glue touching water!) at the default bath depth with a full-height front 45° vertical male dovetail accepting separate variable-size slide-in worktable front legs (02b_worktable_front_legs.stl), plus twin 45° rear glue dovetails!'),
        cutawayGroup: true,
        assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
        explodedOffset: [0, -14, -34],
        printOrientationNote: 'PETG Basic — White (30106). Print flat on Z=0 (5 perimeters, 5 bottom layers, 25% gyroid, ZERO SUPPORTS — all overhangs <= 45°!). Print this water bath ONCE and swap variable worktable sizes + matching 02b_worktable_front_legs.stl anytime via the front 45° dovetail; glue 01b_rear_chassis_base.stl straight down onto the twin 45° rear dovetail tenons.'
      }));
    }

    // =========================================================================
    // PART 1b: 01b_rear_chassis_base.stl (Dry Rear Mortise & Motor Chassis — Slots Straight Down & Glues to 01!)
    // =========================================================================
    {
      const mbR = new ManifoldMeshBuilder();

      const rearBodyStepStartY = cm.rearLeftStepStartY || yRearStart;
      const rearBodyStepEndY = cm.rearLeftStepEndY || (rearBodyStepStartY + Math.max(8.0, (xSumpL - xRearL) * 0.72));
      const rearFootStepEndL = Math.min(rearBodyStepStartY, yRearStart + Math.max(8.0, (footSeamL - footRearL) * 0.72));
      const rearFootStepEndR = yRearStart + Math.max(8.0, footR - footSeamR);
      const rearRightSplitYs = [
        cb1.y - chHW, cb1.y + chHW,
        cb2.y - chHW, cb2.y + chHW
      ];
      const rearLeftSplitYs = [
        cb0.y - chHW, cb0.y + chHW
      ];

      const rearFootHoles = rearFootCenters.map(c => makeCircle2D(c.x, c.y, kin.boltHoleR, 24));
      const rearFootSockets = rearFootCenters.map(c => makeCircle2D(c.x, c.y, footSocketR, 24));

      // Dual-Chamber Support-Free <=43° Vaulted Underside Bay (strictly behind the twin female dovetail glue slots!)
      const vaultRibT = 3.8;
      const leftBayMinX = bay.minX;
      const leftBayMaxX = bay.vaultMaxX;
      const rightBayMinX = bay.vaultMaxX + vaultRibT;
      const rightBayMaxX = bay.maxX;
      const hasRightVault = (rightBayMaxX - rightBayMinX) >= 14.0;

      const leftVaultBaseMinX = hasRightVault ? leftBayMinX : bay.minX;
      const leftVaultBaseMaxX = hasRightVault ? leftBayMaxX : bay.maxX;
      const leftBayW = leftVaultBaseMaxX - leftVaultBaseMinX;
      const leftBayRectMinY = Math.min(bay.vaultMidMinY, bay.minY);
      const leftBayFrontY = Math.min(leftBayRectMinY, bay.rightMinY ?? leftBayRectMinY);
      const leftBayD = bay.maxY - leftBayFrontY;
      const vaultW = bay.vaultMaxX - bay.vaultMinX;
      const vaultMidD = bay.vaultMidMaxY - bay.vaultMidMinY;
      const vaultSlotD = bay.vaultSlotMaxY - bay.vaultSlotMinY;

      const maxNeckShift = Math.max(
        bay.vaultSlotMinY - bay.vaultMidMinY,
        bay.vaultMidMaxY - bay.vaultSlotMaxY
      );
      const neckRise = Math.min(zDeckBot - (zFloor + 20.0), Math.max(12.0, Math.ceil(maxNeckShift * 1.08)));
      const zVaultNeckBot = zDeckBot - neckRise;
      const zLeftVaultMid = Math.min(zMortiseBayCeil, zVaultNeckBot);

      const leftBasePolyRaw = makeRoundedRect2D(
        0.5 * (leftVaultBaseMinX + leftVaultBaseMaxX),
        0.5 * (leftBayFrontY + bay.maxY),
        leftBayW,
        leftBayD,
        Math.min(bay.cornerR, leftBayW * 0.25, leftBayD * 0.25),
        4
      );
      // Forward-extended chamfered front-left corner matching 01b's outer left step wall (>= 4.5 mm perpendicular wall!)
      const hasLeftBodyStep = (xSumpL - xRearL) > 1.5;
      const leftStepDyDx = hasLeftBodyStep
        ? ((rearBodyStepEndY - rearBodyStepStartY) / (xSumpL - xRearL))
        : 1.0;
      const leftWallShiftX = 4.6 * Math.hypot(1, 1 / Math.max(0.25, leftStepDyDx));
      const leftChamfY = Math.min(bay.maxY - 8.0, rearBodyStepStartY + Math.max(0, (xSumpL - leftVaultBaseMinX) * leftStepDyDx) + leftWallShiftX * leftStepDyDx);
      const leftChamfX = Math.min(
        leftVaultBaseMaxX - 6.0,
        Math.max(leftVaultBaseMinX + 4.5, xSumpL - Math.max(0, (leftBayFrontY - rearBodyStepStartY) / Math.max(0.25, leftStepDyDx)) + leftWallShiftX)
      );
      const useLeftFrontChamfer = hasLeftBodyStep && (leftChamfY > leftBayFrontY + 2.5) && (leftChamfX > leftVaultBaseMinX + 2.5) && (leftBasePolyRaw.length === 20);
      const fullBayPoly = useLeftFrontChamfer
        ? ensureCCW2D([
            ...leftBasePolyRaw.slice(0, 15),
            ...[0, 1, 2, 3, 4].map(k => ({
              x: leftVaultBaseMinX + (k / 4) * (leftChamfX - leftVaultBaseMinX),
              y: leftChamfY + (k / 4) * (leftBayFrontY - leftChamfY)
            }))
          ])
        : leftBasePolyRaw;

      const vaultMidPoly = makeRoundedRect2D(
        0.5 * (bay.vaultMinX + bay.vaultMaxX),
        0.5 * (bay.vaultMidMinY + bay.vaultMidMaxY),
        vaultW,
        vaultMidD,
        Math.max(0.4, Math.min(3.0, vaultW * 0.2, vaultMidD * 0.25)),
        4
      );
      const vaultSlotPoly = makeRoundedRect2D(
        0.5 * (bay.vaultMinX + bay.vaultMaxX),
        0.5 * (bay.vaultSlotMinY + bay.vaultSlotMaxY),
        vaultW,
        vaultSlotD,
        Math.max(0.4, Math.min(0.8, vaultW * 0.15, vaultSlotD * 0.15)),
        4
      );

      let maxLowerDiag = 0;
      for (let i = 0; i < Math.min(fullBayPoly.length, vaultMidPoly.length); i++) {
        maxLowerDiag = Math.max(maxLowerDiag, Math.hypot(vaultMidPoly[i].x - fullBayPoly[i].x, vaultMidPoly[i].y - fullBayPoly[i].y));
      }
      const lowerTaperRise = Math.min(zLeftVaultMid - (zFloor + 3.0), Math.max(10.0, Math.ceil(maxLowerDiag * 1.10)));
      const zBayTaperBot = zLeftVaultMid - lowerTaperRise;

      let rightVaultBasePoly = null;
      let rightVaultApexPoly = null;
      let zRightTaperBot = zMortiseBayCeil - 18.0;
      if (hasRightVault) {
        const rW = rightBayMaxX - rightBayMinX;
        const rMinY = bay.rightMinY ?? bay.minY;
        const rD = bay.maxY - rMinY;
        const rApexW = Math.min(7.6, rW - 4.0);
        const rShiftX = 0.5 * (rW - rApexW);
        const rRise = Math.min(zMortiseBayCeil - (zFloor + 4.0), Math.max(10.0, Math.ceil(rShiftX * 1.12)));
        zRightTaperBot = zMortiseBayCeil - rRise;
        const rCX = 0.5 * (rightBayMinX + rightBayMaxX);
        const rCY = 0.5 * (rMinY + bay.maxY);
        const rBaseR = Math.min(bay.cornerR, rW * 0.25, rD * 0.25);
        const rApexR = Math.min(1.0, rApexW * 0.2);
        rightVaultBasePoly = makeRoundedRect2D(rCX, rCY, rW, rD, rBaseR, 4);
        rightVaultApexPoly = makeRoundedRect2D(rCX, rCY, rApexW, rD, rApexR, 4);
      }

      // Twin Female 45° Vertical Glue Dovetail Slot specs (exact uniform parallel cheek clearance + support-free roof!)
      const slotNeckHW = sp.slotNeckHalfX;
      const slotHeadHW = sp.slotHeadHalfX;
      const slotDepth = sp.slotDepth;
      const zSlotRoofBot = sp.slotRoofBotZ;
      const zSlotRoofMid = sp.slotRoofMidZ;
      const zSlotRoofTop = sp.slotRoofTopZ;

      const footSlotOpts = {
        bodyL: xSumpL,
        bodyR: xR,
        xs: sp.tenonXs,
        neckHW: slotNeckHW,
        headHW: slotHeadHW,
        depth: slotDepth,
        mode: 'dovetail'
      };
      const slotSpecDove = { xs: sp.tenonXs, neckHW: slotNeckHW, headHW: slotHeadHW, depth: slotDepth, mode: 'dovetail' };
      const slotSpecRect = { xs: sp.tenonXs, neckHW: slotNeckHW, headHW: slotNeckHW, depth: slotDepth, mode: 'rect' };
      const slotSpecFlat = { xs: sp.tenonXs, neckHW: slotNeckHW, headHW: slotNeckHW, depth: 0, mode: 'anchor' };

      const rearFootBuilt = buildRearChassisFoot(
        footSeamL, footRearL, footSeamR, footR, yRearStart, footY1, rearFootStepEndL, rearFootStepEndR, footCornerR, 5, footSlotOpts
      );
      const rearFootTopBuilt = buildRearChassisFoot(
        footSeamL + footPlinthInset, footRearL + footPlinthInset, footSeamR - footPlinthInset, footR - footPlinthInset,
        yRearStart, footY1, rearFootStepEndL, rearFootStepEndR, Math.max(2.6, footCornerR - footPlinthInset * 0.6), 5, footSlotOpts
      );

      const dtBackActive = Boolean(
        br && br.enabled &&
        (br.zCorbelBot > zFloor + 2.0) &&
        (br.zRailTop < zSlotRoofBot - 0.2) &&
        ((br.centerX - br.headHalfX) > xRearL + 6.0) &&
        ((br.centerX + br.headHalfX) < xR - 6.0)
      );
      const makeBackRailSpec = (mode = 'anchor') => dtBackActive
        ? {
            mode,
            xNeck0: br.centerX - br.neckHalfX,
            xNeck1: br.centerX + br.neckHalfX,
            xHead0: br.centerX - br.headHalfX,
            xHead1: br.centerX + br.headHalfX,
            yOut: yRear + br.depth
          }
        : null;

      const rearBodyDoveBuilt = buildRearChassisBody(
        xSumpL, xRearL, xR, yRearStart, yRear, rearBodyStepStartY, rearBodyStepEndY, 5.0, 5, rearRightSplitYs, makeBackRailSpec('anchor'), slotSpecDove, rearLeftSplitYs
      );
      const rearBodyBlockBuilt = buildRearChassisBody(
        xSumpL, xRearL, xR, yRearStart, yRear, rearBodyStepStartY, rearBodyStepEndY, 5.0, 5, rearRightSplitYs, makeBackRailSpec('block'), slotSpecDove, rearLeftSplitYs
      );
      const rearBodyRailBuilt = buildRearChassisBody(
        xSumpL, xRearL, xR, yRearStart, yRear, rearBodyStepStartY, rearBodyStepEndY, 5.0, 5, rearRightSplitYs, makeBackRailSpec('dovetail'), slotSpecDove, rearLeftSplitYs
      );
      const rearBodyRectBuilt = buildRearChassisBody(
        xSumpL, xRearL, xR, yRearStart, yRear, rearBodyStepStartY, rearBodyStepEndY, 5.0, 5, rearRightSplitYs, makeBackRailSpec('anchor'), slotSpecRect, rearLeftSplitYs
      );
      const rearBodyFlatBuilt = buildRearChassisBody(
        xSumpL, xRearL, xR, yRearStart, yRear, rearBodyStepStartY, rearBodyStepEndY, 5.0, 5, rearRightSplitYs, makeBackRailSpec('anchor'), slotSpecFlat, rearLeftSplitYs
      );

      // Single U-shaped top cap for 01b's chamfered stabilizer plinth at Z = zFloor (ZERO coincident hole edges!)
      const rearPlinthCapPoly = ensureCCW2D([
        { x: xR, y: yRearStart },
        { x: footSeamR - footPlinthInset, y: yRearStart },
        ...rearFootTopBuilt.rightPts,
        ...rearFootTopBuilt.tr,
        ...rearFootTopBuilt.tl,
        ...rearFootTopBuilt.leftPts,
        { x: footSeamL + footPlinthInset, y: yRearStart },
        { x: xSumpL, y: yRearStart },
        ...[...rearBodyDoveBuilt.leftSplits].reverse(),
        ...[...rearBodyDoveBuilt.tl].reverse(),
        ...[...rearBodyDoveBuilt.topSplits].reverse(),
        ...[...rearBodyDoveBuilt.tr].reverse(),
        ...[...rearBodyDoveBuilt.rightSplits].reverse()
      ]);

      // Helper: CCW rectangle [x0, x1] × [y0, y1] with exact collinear split vertices on right/left edges
      const makeSplitRect = (rx0, rx1, ry0, ry1, rYs = [], lYs = []) => {
        const rSorted = rYs.filter(y => y > ry0 + 1e-4 && y < ry1 - 1e-4).sort((a, b) => a - b);
        const lSorted = lYs.filter(y => y > ry0 + 1e-4 && y < ry1 - 1e-4).sort((a, b) => b - a);
        return ensureCCW2D([
          { x: rx0, y: ry0 },
          { x: rx1, y: ry0 },
          ...rSorted.map(y => ({ x: rx1, y })),
          { x: rx1, y: ry1 },
          { x: rx0, y: ry1 },
          ...lSorted.map(y => ({ x: rx0, y }))
        ]);
      };

      const sX0 = cm.spineSlotX0;
      const sX1 = cm.spineSlotX1;
      const sY0 = cm.spineSlotMinY;
      const sY1 = cm.spineSlotMaxY;
      const lX0 = cm.leftSlotX0;
      const lX1 = cm.leftSlotX1;
      const lY0 = cm.leftSlotMinY;
      const lY1 = cm.leftSlotMaxY;
      const n0X0 = cm.leftNutX0;
      const n0X1 = cm.leftNutX1;
      const n0TipX = cm.leftTipX1;
      const n1X0 = cm.spineNutX0;
      const n1X1 = cm.spineNutX1;
      const n1TipX = cm.spineTipX0;

      const b0Ys = [cb0.y - chHW, cb0.y + chHW];
      const b1Ys = [cb1.y - chHW, cb1.y + chHW];
      const b2Ys = [cb2.y - chHW, cb2.y + chHW];
      const b12Ys = [cb1.y - chHW, cb1.y + chHW, cb2.y - chHW, cb2.y + chHW];

      const spineSlotPoly = makeSplitRect(sX0, sX1, sY0, sY1, b12Ys, b12Ys);
      const leftSlotPoly = makeSplitRect(lX0, lX1, lY0, lY1, b0Ys, b0Ys);
      const nut0Poly = makeSplitRect(n0X0, n0X1, cb0.y - nutHY, cb0.y + nutHY, b0Ys, b0Ys);
      const nut1Poly = makeSplitRect(n1X0, n1X1, cb1.y - nutHY, cb1.y + nutHY, b1Ys, b1Ys);
      const nut2Poly = makeSplitRect(n1X0, n1X1, cb2.y - nutHY, cb2.y + nutHY, b2Ys, b2Ys);
      const nutSlots = [nut0Poly, nut1Poly, nut2Poly];

      // Right-wall cross-bolt detour (b1 & b2: 2× M4×40 SHCS entering from RIGHT wall x = xR locking Spine tenon!)
      const rightBoltDetour = [
        { x: sX1, y: cb1.y - chHW }, { x: sX1, y: sY0 }, { x: sX0, y: sY0 }, { x: sX0, y: cb1.y - chHW },
        { x: n1X1, y: cb1.y - chHW }, { x: n1X1, y: cb1.y - nutHY }, { x: n1X0, y: cb1.y - nutHY }, { x: n1X0, y: cb1.y - chHW },
        { x: n1TipX, y: cb1.y - chHW }, { x: n1TipX, y: cb1.y + chHW }, { x: n1X0, y: cb1.y + chHW },
        { x: n1X0, y: cb1.y + nutHY }, { x: n1X1, y: cb1.y + nutHY }, { x: n1X1, y: cb1.y + chHW },
        { x: sX0, y: cb1.y + chHW },
        { x: sX0, y: cb2.y - chHW }, { x: n1X1, y: cb2.y - chHW }, { x: n1X1, y: cb2.y - nutHY },
        { x: n1X0, y: cb2.y - nutHY }, { x: n1X0, y: cb2.y - chHW }, { x: n1TipX, y: cb2.y - chHW },
        { x: n1TipX, y: cb2.y + chHW }, { x: n1X0, y: cb2.y + chHW }, { x: n1X0, y: cb2.y + nutHY },
        { x: n1X1, y: cb2.y + nutHY }, { x: n1X1, y: cb2.y + chHW }, { x: sX0, y: cb2.y + chHW },
        { x: sX0, y: sY1 }, { x: sX1, y: sY1 }, { x: sX1, y: cb2.y + chHW }
      ];
      // Left-wall cross-bolt detour (b0: 1× M4×35 SHCS entering from LEFT flat wall x = xSumpL locking Left Bridge tenon!)
      const leftBoltDetour = [
        { x: lX0, y: cb0.y + chHW }, { x: lX0, y: lY1 }, { x: lX1, y: lY1 }, { x: lX1, y: cb0.y + chHW },
        { x: n0X0, y: cb0.y + chHW }, { x: n0X0, y: cb0.y + nutHY }, { x: n0X1, y: cb0.y + nutHY }, { x: n0X1, y: cb0.y + chHW },
        { x: n0TipX, y: cb0.y + chHW }, { x: n0TipX, y: cb0.y - chHW }, { x: n0X1, y: cb0.y - chHW },
        { x: n0X1, y: cb0.y - nutHY }, { x: n0X0, y: cb0.y - nutHY }, { x: n0X0, y: cb0.y - chHW },
        { x: lX1, y: cb0.y - chHW }, { x: lX1, y: lY0 }, { x: lX0, y: lY0 }, { x: lX0, y: cb0.y - chHW }
      ];
      const rearBodyBolted = ensureCCW2D([
        ...rearBodyFlatBuilt.frontEdge,
        ...rearBodyFlatBuilt.rightSplits.filter(p => p.y <= cb1.y - chHW + 1e-4),
        ...rightBoltDetour,
        ...rearBodyFlatBuilt.rightSplits.filter(p => p.y >= cb2.y + chHW - 1e-4),
        ...rearBodyFlatBuilt.tr,
        ...rearBodyFlatBuilt.topSplits,
        ...rearBodyFlatBuilt.tl,
        ...rearBodyFlatBuilt.leftSplits.filter(p => p.y >= cb0.y + chHW - 1e-4),
        ...leftBoltDetour,
        ...rearBodyFlatBuilt.leftSplits.filter(p => p.y <= cb0.y - chHW + 1e-4)
      ]);
      const cheekIslandR = makeSplitRect(sX1, xR, cb1.y + chHW, cb2.y - chHW);
      const boltChannelCaps = [
        makeSplitRect(xSumpL, lX0, cb0.y - chHW, cb0.y + chHW),
        makeSplitRect(lX1, n0X0, cb0.y - chHW, cb0.y + chHW),
        makeSplitRect(n0X1, n0TipX, cb0.y - chHW, cb0.y + chHW),
        makeSplitRect(sX1, xR, cb1.y - chHW, cb1.y + chHW),
        makeSplitRect(n1X1, sX0, cb1.y - chHW, cb1.y + chHW),
        makeSplitRect(n1TipX, n1X0, cb1.y - chHW, cb1.y + chHW),
        makeSplitRect(sX1, xR, cb2.y - chHW, cb2.y + chHW),
        makeSplitRect(n1X1, sX0, cb2.y - chHW, cb2.y + chHW),
        makeSplitRect(n1TipX, n1X0, cb2.y - chHW, cb2.y + chHW)
      ];

      const sortedDeckBolts = [...kin.motorCradleBolts].sort((a, b) => a.x - b.x);
      const deckBoltHoles = sortedDeckBolts.map(b => makeCircle2D(b.x, b.y, kin.boltHoleR, 24));

      // ---- EMIT 100% WATERTIGHT MANIFOLD Z-STACK FOR 01b_rear_chassis_base.stl ----
      const bottomVaultHoles = hasRightVault ? [fullBayPoly, rightVaultBasePoly] : [fullBayPoly];
      mbR.addTriangulatedZ(rearFootBuilt.poly, [...rearFootSockets, ...bottomVaultHoles], z0, false);
      mbR.addWallLoop(rearFootBuilt.poly, z0, zFootBevelBot, false);
      addLoftWallLoop(mbR, rearFootBuilt.poly, rearFootTopBuilt.poly, zFootBevelBot, zFloor, false);

      // 2× Rear TPU anti-slip foot sockets + 45° cones + hold-down bores [z0 .. zFloor]
      rearFootHoles.forEach((hole, i) => {
        const sock = rearFootSockets[i];
        mbR.addWallLoop(sock, z0, zFootSockTop, true);
        addLoftWallLoop(mbR, sock, hole, zFootSockTop, zFootConeTop, true);
        mbR.addWallLoop(hole, zFootConeTop, zFloor, true);
      });

      // Cap plinth top at Z = zFloor
      mbR.addTriangulatedZ(rearPlinthCapPoly, rearFootHoles, zFloor, true);

      // Decoupled Dual-Chamber Support-Free <=43° Vaulted Underside Bays!
      mbR.addWallLoop(fullBayPoly, z0, zBayTaperBot, true);
      addLoftWallLoop(mbR, fullBayPoly, vaultMidPoly, zBayTaperBot, zLeftVaultMid, true);
      if (zVaultNeckBot > zLeftVaultMid + 0.1) {
        mbR.addWallLoop(vaultMidPoly, zLeftVaultMid, zVaultNeckBot, true);
      }
      addLoftWallLoop(mbR, vaultMidPoly, vaultSlotPoly, zVaultNeckBot, zDeckBot, true);
      mbR.addWallLoop(vaultSlotPoly, zDeckBot, zDeckNutTop, true);
      mbR.addTriangulatedZ(vaultSlotPoly, deckBoltHoles, zDeckNutTop, false);
      deckBoltHoles.forEach(h => mbR.addWallLoop(h, zDeckNutTop, zTop, true));

      if (hasRightVault) {
        mbR.addWallLoop(rightVaultBasePoly, z0, zRightTaperBot, true);
        addLoftWallLoop(mbR, rightVaultBasePoly, rightVaultApexPoly, zRightTaperBot, zMortiseBayCeil, true);
        mbR.addTriangulatedZ(rightVaultApexPoly, [], zMortiseBayCeil, false);
      }

      // Outer Rear Wall Stack [zFloor .. zSlotRoofBot] w/ Station 3 Elongated Rear Back-Wall PSU Dovetail Rail!
      if (dtBackActive) {
        const zC0 = br.zCorbelBot;
        const zC1 = br.zCorbelMid;
        const zC2 = br.zRailBot;
        const zBackTop = br.zRailTop;
        const backSpec = {
          xNeck0: br.centerX - br.neckHalfX,
          xNeck1: br.centerX + br.neckHalfX,
          xHead0: br.centerX - br.headHalfX,
          xHead1: br.centerX + br.headHalfX,
          depth: br.depth
        };

        mbR.addWallLoop(rearBodyDoveBuilt.poly, zFloor, zC0, false);
        const nB = rearBodyDoveBuilt.poly.length;
        for (let i = 0; i < nB; i++) {
          const nxt = (i + 1) % nB;
          const p0 = rearBodyDoveBuilt.poly[i];
          const p1 = rearBodyDoveBuilt.poly[nxt];
          const isBackMatch =
            Math.abs(p0.y - yRear) < 1e-4 && Math.abs(p1.y - yRear) < 1e-4 &&
            Math.abs(p0.x - backSpec.xNeck1) < 1e-4 && Math.abs(p1.x - backSpec.xNeck0) < 1e-4;
          if (isBackMatch) {
            const a0 = mbR.addVertex(backSpec.xNeck1, yRear, zC0);
            const d0 = mbR.addVertex(backSpec.xNeck0, yRear, zC0);
            const a1 = mbR.addVertex(backSpec.xNeck1, yRear, zC1);
            const b1 = mbR.addVertex(backSpec.xNeck1, yRear + backSpec.depth, zC1);
            const c1 = mbR.addVertex(backSpec.xNeck0, yRear + backSpec.depth, zC1);
            const d1 = mbR.addVertex(backSpec.xNeck0, yRear, zC1);
            mbR.addTriIdx(a0, b1, a1);
            mbR.addQuadIdx(a0, d0, c1, b1);
            mbR.addTriIdx(d0, d1, c1);
          } else {
            const v00 = mbR.addVertex(p0.x, p0.y, zC0);
            const v01 = mbR.addVertex(p1.x, p1.y, zC0);
            const v11 = mbR.addVertex(p1.x, p1.y, zC1);
            const v10 = mbR.addVertex(p0.x, p0.y, zC1);
            mbR.addQuadIdx(v00, v01, v11, v10);
          }
        }
        addLoftWallLoop(mbR, rearBodyBlockBuilt.poly, rearBodyRailBuilt.poly, zC1, zC2, false);
        mbR.addWallLoop(rearBodyRailBuilt.poly, zC2, zBackTop, false);
        const backCap = ensureCCW2D([
          { x: backSpec.xNeck1, y: yRear },
          { x: backSpec.xHead1, y: yRear + backSpec.depth },
          { x: backSpec.xHead0, y: yRear + backSpec.depth },
          { x: backSpec.xNeck0, y: yRear }
        ]);
        mbR.addTriangulatedZ(backCap, [], zBackTop, true);
        mbR.addWallLoop(rearBodyDoveBuilt.poly, zBackTop, zSlotRoofBot, false);
      } else {
        mbR.addWallLoop(rearBodyDoveBuilt.poly, zFloor, zSlotRoofBot, false);
      }

      // 2-Stage <= 44° Support-Free Self-Closing Roof over Twin Female Dovetail Glue Slots [zSlotRoofBot .. zSlotRoofMid .. zSlotRoofTop]!
      addLoftWallLoop(mbR, rearBodyDoveBuilt.poly, rearBodyRectBuilt.poly, zSlotRoofBot, zSlotRoofMid, false);
      {
        const polyR = rearBodyRectBuilt.poly;
        const nR = polyR.length;
        let i = 0;
        while (i < nR) {
          const p0 = polyR[i];
          const p1 = polyR[(i + 1) % nR];
          const p2 = polyR[(i + 2) % nR];
          const p3 = polyR[(i + 3) % nR];
          const isFrontSlot =
            Math.abs(p0.y - yRearStart) < 1e-4 &&
            Math.abs(p1.y - (yRearStart + slotDepth)) < 1e-4 &&
            Math.abs(p2.y - (yRearStart + slotDepth)) < 1e-4 &&
            Math.abs(p3.y - yRearStart) < 1e-4 &&
            Math.abs(p0.x - p1.x) < 1e-4 &&
            Math.abs(p2.x - p3.x) < 1e-4;
          if (isFrontSlot) {
            const a0 = mbR.addVertex(p0.x, p0.y, zSlotRoofMid);
            const b0 = mbR.addVertex(p1.x, p1.y, zSlotRoofMid);
            const c0 = mbR.addVertex(p2.x, p2.y, zSlotRoofMid);
            const d0 = mbR.addVertex(p3.x, p3.y, zSlotRoofMid);
            const a1 = mbR.addVertex(p0.x, p0.y, zSlotRoofTop);
            const d1 = mbR.addVertex(p3.x, p3.y, zSlotRoofTop);
            mbR.addTriIdx(a0, b0, a1);
            mbR.addQuadIdx(b0, c0, d1, a1);
            mbR.addTriIdx(c0, d0, d1);
            i += 3;
          } else {
            const v00 = mbR.addVertex(p0.x, p0.y, zSlotRoofMid);
            const v01 = mbR.addVertex(p1.x, p1.y, zSlotRoofMid);
            const v11 = mbR.addVertex(p1.x, p1.y, zSlotRoofTop);
            const v10 = mbR.addVertex(p0.x, p0.y, zSlotRoofTop);
            mbR.addQuadIdx(v00, v01, v11, v10);
            i += 1;
          }
        }
      }

      // Upper Rear Chassis Stack: 34 mm Deep C-Frame Mortise Sockets + 3× Bridged Cross-Bolts + Top-Drop Captive Nuts!
      mbR.addWallLoop(rearBodyFlatBuilt.poly, zSlotRoofTop, zSlotFloor, false);
      mbR.addTriangulatedZ(spineSlotPoly, [], zSlotFloor, true);
      mbR.addTriangulatedZ(leftSlotPoly, [], zSlotFloor, true);

      mbR.addWallLoop(rearBodyFlatBuilt.poly, zSlotFloor, zNutSlotBot, false);
      mbR.addWallLoop(spineSlotPoly, zSlotFloor, zNutSlotBot, true);
      mbR.addWallLoop(leftSlotPoly, zSlotFloor, zNutSlotBot, true);

      nutSlots.forEach(np => mbR.addTriangulatedZ(np, [], zNutSlotBot, true));
      mbR.addWallLoop(rearBodyFlatBuilt.poly, zNutSlotBot, zBoltBot, false);
      mbR.addWallLoop(spineSlotPoly, zNutSlotBot, zBoltBot, true);
      mbR.addWallLoop(leftSlotPoly, zNutSlotBot, zBoltBot, true);
      nutSlots.forEach(np => mbR.addWallLoop(np, zNutSlotBot, zBoltBot, true));

      boltChannelCaps.forEach(cap => mbR.addTriangulatedZ(cap, [], zBoltBot, true));
      mbR.addWallLoop(rearBodyBolted, zBoltBot, zBoltTop, false);
      mbR.addWallLoop(cheekIslandR, zBoltBot, zBoltTop, false);
      boltChannelCaps.forEach(cap => mbR.addTriangulatedZ(cap, [], zBoltTop, false));

      mbR.addWallLoop(rearBodyFlatBuilt.poly, zBoltTop, zTop, false);
      mbR.addWallLoop(spineSlotPoly, zBoltTop, zTop, true);
      mbR.addWallLoop(leftSlotPoly, zBoltTop, zTop, true);
      nutSlots.forEach(np => mbR.addWallLoop(np, zBoltTop, zTop, true));

      // Raised 45° beveled linear V-rail on dry rear deck for upright-printed 11_motor_rear_cradle.stl
      const mt = kin.motorCradle.track;
      const zRailTop = zTop + mt.railHeight;
      const railEndCh = mt.railHeight * 0.65;
      const railBotPoly = ensureCCW2D([
        { x: kin.motorCradle.centerX - mt.railBotHalfW, y: mt.railMinY },
        { x: kin.motorCradle.centerX + mt.railBotHalfW, y: mt.railMinY },
        { x: kin.motorCradle.centerX + mt.railBotHalfW, y: mt.railMaxY },
        { x: kin.motorCradle.centerX - mt.railBotHalfW, y: mt.railMaxY }
      ]);
      const railTopPoly = ensureCCW2D([
        { x: kin.motorCradle.centerX - mt.railTopHalfW, y: mt.railMinY + railEndCh },
        { x: kin.motorCradle.centerX + mt.railTopHalfW, y: mt.railMinY + railEndCh },
        { x: kin.motorCradle.centerX + mt.railTopHalfW, y: mt.railMaxY - railEndCh },
        { x: kin.motorCradle.centerX - mt.railTopHalfW, y: mt.railMaxY - railEndCh }
      ]);
      addLoftWallLoop(mbR, railBotPoly, railTopPoly, zTop, zRailTop, false);
      mbR.addTriangulatedZ(railTopPoly, [], zRailTop, true);

      // Rear splash catch curb + rear continuation of center sump-return ramp
      const rearDeckHoles = [];
      if (dams && dams.rearCurb && dams.rearCurb.enabled) {
        const c = dams.rearCurb;
        addDeckDripDam(mbR, rearDeckHoles, c.x0, c.x1, c.y0, c.y1, c.height, c.bevel);
      }
      if (dams && dams.ramp && dams.ramp.enabled) {
        const r = dams.ramp;
        const yRearBeg = Math.max(r.y0, yRearStart + 0.15);
        // Keep 01b's rear ramp strictly right of left-entry mortise nut pocket (nut0) so top-drop nut access stays 100% open!
        const rRearX0 = Math.max(r.x0, cm.leftNutX1 + 1.2);
        if (r.y1 - yRearBeg >= 2.0 && r.x1 - rRearX0 >= 3.5) {
          const frac = (yRearBeg - r.y0) / Math.max(1e-4, r.y1 - r.y0);
          const hSeam = r.frontH + frac * (r.rearH - r.frontH);
          addDeckRampSegment(mbR, rearDeckHoles, rRearX0, r.x1, yRearBeg, r.y1, hSeam, r.rearH);
        }
      }

      mbR.addTriangulatedZ(
        rearBodyFlatBuilt.poly,
        [spineSlotPoly, leftSlotPoly, ...nutSlots, ...deckBoltHoles, railBotPoly, ...rearDeckHoles],
        zTop,
        true
      );
      mbR.ensureOutwardWinding();

      parts.push(createPart({
        id: 'rear_chassis_base',
        name: 'Slot-In Glued Rear Motor & C-Frame Mortise Chassis (Twin 45° Dovetail Lock)',
        category: 'chassis',
        filename: '01b_rear_chassis_base.stl',
        mesh: mbR,
        printable: true,
        qty: 1,
        ...partFilamentSpec('PETG_BASIC_WHITE', 'Dry rear motor & 34 mm deep C-frame mortise block slotting straight DOWN onto 01_water_sump_base\'s twin 71 mm-tall 45° dovetail tenons for an ultra-rigid epoxy/CA bond, freeing the full printer bed to extend the front base anti-tip footprint!'),
        cutawayGroup: true,
        assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
        explodedOffset: [0, 38, 12],
        printOrientationNote: 'PETG Basic — White (30106). Print flat on Z=0 (5 perimeters, 25–30% gyroid, ZERO SUPPORTS — twin female 45° glue dovetail slots self-close cleanly at <= 44°!). Dry-fit straight DOWN onto the rear twin dovetails of 01_water_sump_base.stl, apply PETG epoxy / SCIGRIP 16 / CA glue across both dovetail slots & bulkhead seam, and seat flush at Z=0.'
      }));
    }

    // =========================================================================
    // PART 1c: 02b_worktable_front_legs.stl (Separate Printable Slide-In Front Worktable Support Legs!)
    //    Slides straight DOWN (-Z) onto 01_water_sump_base's front 45° vertical male dovetail so ANY
    //    worktable width & depth gets rock-solid wide-stance front leg support without reprinting the sump!
    // =========================================================================
    if (fls && fls.enabled) {
      const mbLeg = new ManifoldMeshBuilder();
      const xHubL = fls.xHubL;
      const xHubR = fls.xHubR;
      const yLegRear = fls.yRear;
      const yHubFront = fls.yHubFront;
      const xSledL = fls.xSledL;
      const xSledR = fls.xSledR;
      const ySledFront = fls.ySledFront;
      const sledBevel = 2.0;
      const sledCornerR = 5.0;
      const sledTopCornerR = Math.max(2.6, sledCornerR - sledBevel * 0.6);
      const yFlareStart = Math.min(
        yLegRear - 1.5,
        Math.max(ySledFront + sledCornerR + 1.0, fls.yPierMax + 4.0)
      );
      const xSledTopL = xSledL + sledBevel;
      const xSledTopR = xSledR - sledBevel;
      const ySledTopFront = ySledFront + sledBevel;
      const hasFlareL = (xSledTopL < xHubL - 0.5) && (yFlareStart > ySledTopFront + sledTopCornerR + 0.5) && (yFlareStart < yLegRear - 0.5);
      const hasFlareR = (xSledTopR > xHubR + 0.5) && (yFlareStart > ySledTopFront + sledTopCornerR + 0.5) && (yFlareStart < yLegRear - 0.5);

      const sNeck = fls.slotNeckHalfX;
      const sHead = fls.slotHeadHalfX;
      const sDepth = fls.slotDepth;

      const makeRearFemaleSlotEdge = (mode = 'dovetail') => {
        if (mode === 'anchor') {
          return [
            { x: xHubR, y: yLegRear },
            { x: +sNeck, y: yLegRear },
            { x: -sNeck, y: yLegRear },
            { x: xHubL, y: yLegRear }
          ];
        }
        if (mode === 'rect') {
          return [
            { x: xHubR, y: yLegRear },
            { x: +sNeck, y: yLegRear },
            { x: +sNeck, y: yLegRear - sDepth },
            { x: -sNeck, y: yLegRear - sDepth },
            { x: -sNeck, y: yLegRear },
            { x: xHubL, y: yLegRear }
          ];
        }
        return [
          { x: xHubR, y: yLegRear },
          { x: +sNeck, y: yLegRear },
          { x: +sHead, y: yLegRear - sDepth },
          { x: -sHead, y: yLegRear - sDepth },
          { x: -sNeck, y: yLegRear },
          { x: xHubL, y: yLegRear }
        ];
      };

      const buildLegSled = (sL, sR, yF, rIn) => {
        const r = Math.max(0, Math.min(rIn, (sR - sL) * 0.5 - 0.1, (yLegRear - yF) * 0.5 - 0.1));
        const segs = 5;
        const arc = (cx, cy, a0, a1) => {
          const pts = [];
          for (let i = 0; i <= segs; i++) {
            const a = a0 + (i / segs) * (a1 - a0);
            pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
          }
          return pts;
        };
        const br = arc(sR - r, yF + r, -Math.PI * 0.5, 0);
        const bl = arc(sL + r, yF + r, Math.PI, Math.PI * 1.5);
        const rightPts = hasFlareR ? [{ x: sR, y: yFlareStart }] : [];
        const leftPts = hasFlareL ? [{ x: sL, y: yFlareStart }] : [];
        const rearEdge = makeRearFemaleSlotEdge('dovetail');
        const poly = ensureCCW2D([...br, ...rightPts, ...rearEdge, ...leftPts, ...bl]);
        return { poly, br, bl, rightPts, leftPts, rearEdge };
      };

      const sledBotBuilt = buildLegSled(xSledL, xSledR, ySledFront, sledCornerR);
      const sledTopBuilt = buildLegSled(xSledTopL, xSledTopR, ySledTopFront, sledTopCornerR);

      // Rear female dovetail tower polygons [zFloor .. zSlotRoofBot .. zSlotRoofMid .. zSlotRoofTop .. zHubTop]
      const makeHubPoly = (mode) => ensureCCW2D([
        { x: xHubL, y: yHubFront },
        { x: xHubR, y: yHubFront },
        ...makeRearFemaleSlotEdge(mode)
      ]);
      const hubPolyDove = makeHubPoly('dovetail');
      const hubPolyRect = makeHubPoly('rect');
      const hubPolyFlat = makeHubPoly('anchor');

      // Sled top deck at Z = zFloor (detours cleanly around hubPolyDove along y = yHubFront -> ZERO T-junctions!)
      const sledTopDeckPoly = ensureCCW2D([
        ...sledTopBuilt.br,
        ...sledTopBuilt.rightPts,
        { x: xHubR, y: yLegRear },
        { x: xHubR, y: yHubFront },
        { x: xHubL, y: yHubFront },
        { x: xHubL, y: yLegRear },
        ...sledTopBuilt.leftPts,
        ...sledTopBuilt.bl
      ]);

      // Twin sculpted vertical front worktable legs with 45° flared pedestals & 45° top self-centering bevels!
      const pierHW = fls.pierHalfX;
      const yP0 = fls.yPierMin;
      const yP1 = fls.yPierMax;
      const zPierTop = fls.zPierTop;
      const pierBaseFlare = Math.min(2.0, Math.max(0.8, (yP0 - ySledTopFront) - 1.5));
      const zPierFlareTop = zFloor + pierBaseFlare; // Exact 45.0° pedestal flare!
      const pierTopBevel = 1.2;
      const zPierBevelBot = zPierTop - pierTopBevel;

      const makePierPolys = (cx) => {
        const base = ensureCCW2D([
          { x: cx - pierHW - pierBaseFlare, y: yP0 - pierBaseFlare },
          { x: cx + pierHW + pierBaseFlare, y: yP0 - pierBaseFlare },
          { x: cx + pierHW + pierBaseFlare, y: yP1 + pierBaseFlare },
          { x: cx - pierHW - pierBaseFlare, y: yP1 + pierBaseFlare }
        ]);
        const shaft = ensureCCW2D([
          { x: cx - pierHW, y: yP0 },
          { x: cx + pierHW, y: yP0 },
          { x: cx + pierHW, y: yP1 },
          { x: cx - pierHW, y: yP1 }
        ]);
        const tip = ensureCCW2D([
          { x: cx - pierHW + pierTopBevel, y: yP0 + pierTopBevel },
          { x: cx + pierHW - pierTopBevel, y: yP0 + pierTopBevel },
          { x: cx + pierHW - pierTopBevel, y: yP1 - pierTopBevel },
          { x: cx - pierHW + pierTopBevel, y: yP1 - pierTopBevel }
        ]);
        return { base, shaft, tip };
      };
      const pierL = makePierPolys(-fls.legCenterX);
      const pierR = makePierPolys(+fls.legCenterX);

      // Generous open center A-frame lightening window through sled base (saves dead PETG while keeping >= 12 mm rigid arms!)
      const winY0 = ySledFront + 12.0;
      const winY1 = yHubFront - 4.0;
      const xOuterTopAtY = (y) => {
        if (!hasFlareR || y <= yFlareStart) return xSledTopR;
        const frac = Math.max(0, Math.min(1, (y - yFlareStart) / Math.max(1e-4, yLegRear - yFlareStart)));
        return xSledTopR + frac * (xHubR - xSledTopR);
      };
      const winX0Half = Math.min(fls.legCenterX - pierHW - pierBaseFlare - 4.5, xOuterTopAtY(winY0) - 12.0);
      const winX1Half = Math.min(winX0Half, xOuterTopAtY(winY1) - 12.5);
      const hasLegWin = (winY1 - winY0 >= 14.0) && (winX0Half >= 10.0) && (winX1Half >= 8.0);
      const legWinPoly = hasLegWin
        ? (() => {
            const ch = Math.min(4.0, (winY1 - winY0) * 0.25, winX1Half * 0.35);
            return ensureCCW2D([
              { x: -winX0Half + ch, y: winY0 },
              { x: +winX0Half - ch, y: winY0 },
              { x: +winX0Half,      y: winY0 + ch },
              { x: +winX1Half,      y: winY1 - ch },
              { x: +winX1Half - ch, y: winY1 },
              { x: -winX1Half + ch, y: winY1 },
              { x: -winX1Half,      y: winY1 - ch },
              { x: -winX0Half,      y: winY0 + ch }
            ]);
          })()
        : null;

      // Twin blind 43.6° self-closing conical TPU anti-slip foot sockets centered dead-under each vertical leg pier (0.00 mm² overhang!)
      const zLegSockStraight = 2.0;
      const zLegSockApex = Math.min(zFloor - 2.0, zLegSockStraight + footSocketR * 1.05);
      const legFootSockets = fls.footCenters.map(fc => makeCircle2D(fc.x, fc.y, footSocketR, 24));

      // ---- EMIT 100% WATERTIGHT MANIFOLD Z-STACK FOR 02b_worktable_front_legs.stl ----
      mbLeg.addTriangulatedZ(sledBotBuilt.poly, [...legFootSockets, ...(hasLegWin ? [legWinPoly] : [])], z0, false);
      mbLeg.addWallLoop(sledBotBuilt.poly, z0, zFootBevelBot, false);
      addLoftWallLoop(mbLeg, sledBotBuilt.poly, sledTopBuilt.poly, zFootBevelBot, zFloor, false);

      // Blind 43.6° conical self-closing TPU foot sockets [z0 .. zLegSockApex] (zero supports, 0.00 mm² >45°, direct axial load path!)
      legFootSockets.forEach((sock, i) => {
        const fc = fls.footCenters[i];
        mbLeg.addWallLoop(sock, z0, zLegSockStraight, true);
        const vApex = mbLeg.addVertex(fc.x, fc.y, zLegSockApex);
        const vRim = sock.map(p => mbLeg.addVertex(p.x, p.y, zLegSockStraight));
        for (let k = 0; k < vRim.length; k++) {
          const nxt = (k + 1) % vRim.length;
          mbLeg.addTriIdx(vRim[nxt], vRim[k], vApex);
        }
      });
      if (hasLegWin) {
        mbLeg.addWallLoop(legWinPoly, z0, zFloor, true);
      }

      // Cap sled top deck around twin pier bases & optional center lightening window
      mbLeg.addTriangulatedZ(
        sledTopDeckPoly,
        [pierL.base, pierR.base, ...(hasLegWin ? [legWinPoly] : [])],
        zFloor,
        true
      );

      // Rear Female 45° Dovetail Tower [zFloor .. zSlotRoofBot .. zSlotRoofMid .. zSlotRoofTop .. zHubTop] (ZERO SUPPORTS!)
      mbLeg.addWallLoop(hubPolyDove, zFloor, fls.zSlotRoofBot, false);
      addLoftWallLoop(mbLeg, hubPolyDove, hubPolyRect, fls.zSlotRoofBot, fls.zSlotRoofMid, false);
      {
        const nH = hubPolyRect.length;
        let i = 0;
        while (i < nH) {
          const p0 = hubPolyRect[i];
          const p1 = hubPolyRect[(i + 1) % nH];
          const p2 = hubPolyRect[(i + 2) % nH];
          const p3 = hubPolyRect[(i + 3) % nH];
          const isSlot =
            Math.abs(p0.y - yLegRear) < 1e-4 &&
            Math.abs(p1.y - (yLegRear - sDepth)) < 1e-4 &&
            Math.abs(p2.y - (yLegRear - sDepth)) < 1e-4 &&
            Math.abs(p3.y - yLegRear) < 1e-4 &&
            Math.abs(p0.x - p1.x) < 1e-4 &&
            Math.abs(p2.x - p3.x) < 1e-4;
          if (isSlot) {
            const a0 = mbLeg.addVertex(p0.x, p0.y, fls.zSlotRoofMid);
            const b0 = mbLeg.addVertex(p1.x, p1.y, fls.zSlotRoofMid);
            const c0 = mbLeg.addVertex(p2.x, p2.y, fls.zSlotRoofMid);
            const d0 = mbLeg.addVertex(p3.x, p3.y, fls.zSlotRoofMid);
            const a1 = mbLeg.addVertex(p0.x, p0.y, fls.zSlotRoofTop);
            const d1 = mbLeg.addVertex(p3.x, p3.y, fls.zSlotRoofTop);
            mbLeg.addTriIdx(a0, b0, a1);
            mbLeg.addQuadIdx(b0, c0, d1, a1);
            mbLeg.addTriIdx(c0, d0, d1);
            i += 3;
          } else {
            const v00 = mbLeg.addVertex(p0.x, p0.y, fls.zSlotRoofMid);
            const v01 = mbLeg.addVertex(p1.x, p1.y, fls.zSlotRoofMid);
            const v11 = mbLeg.addVertex(p1.x, p1.y, fls.zSlotRoofTop);
            const v10 = mbLeg.addVertex(p0.x, p0.y, fls.zSlotRoofTop);
            mbLeg.addQuadIdx(v00, v01, v11, v10);
            i += 1;
          }
        }
      }
      mbLeg.addWallLoop(hubPolyFlat, fls.zSlotRoofTop, fls.zHubTop, false);
      mbLeg.addTriangulatedZ(hubPolyFlat, [], fls.zHubTop, true);

      // Twin Vertical Front Support Legs [zFloor .. zPierFlareTop .. zPierBevelBot .. zPierTop]
      for (const pier of [pierL, pierR]) {
        addLoftWallLoop(mbLeg, pier.base, pier.shaft, zFloor, zPierFlareTop, false);
        mbLeg.addWallLoop(pier.shaft, zPierFlareTop, zPierBevelBot, false);
        addLoftWallLoop(mbLeg, pier.shaft, pier.tip, zPierBevelBot, zPierTop, false);
        mbLeg.addTriangulatedZ(pier.tip, [], zPierTop, true);
      }

      mbLeg.ensureOutwardWinding();

      parts.push(createPart({
        id: 'worktable_front_legs',
        name: `Slide-In Worktable Front Support Legs (${fls.stanceWidthMm.toFixed(0)} mm Stance, +${fls.overhangMm.toFixed(0)} mm Reach)`,
        category: 'table',
        filename: '02b_worktable_front_legs.stl',
        mesh: mbLeg,
        printable: true,
        qty: 1,
        ...partFilamentSpec('PETG_BASIC_WHITE', `Separate printable anti-tip front worktable leg frame sliding tool-free straight DOWN (-Z) onto 01_water_sump_base's front 45° dovetail (${fls.stanceWidthMm.toFixed(0)} mm wide stance, twin 12×14 mm piers w/ 45° lead-in bevels for slip-on TPU vibration-damping caps & blind TPU foot sockets directly under the columns — universal flat-resting support across variable table sizes!).`, { alt: true }),
        cutawayGroup: true,
        assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
        explodedOffset: [0, -78, -22],
        printOrientationNote: 'PETG Basic — White (30106). Print upright flat on Z=0 (4–5 walls, 25% gyroid, ZERO SUPPORTS — female 45° dovetail slot & conical TPU foot sockets self-close cleanly at <= 43.6°!). Press 2× TPU 20_anti_slip_foot pads into the underside sockets, slip 2× TPU 20c_leg_tpu_cap vibration caps onto the pier tops, and slide straight DOWN onto the front 45° dovetail of 01_water_sump_base.stl.'
      }));

      // 2× Slip-On TPU 95A Vibration-Damping Top Leg Caps (20c_leg_tpu_cap_1..2.stl — cushion between leg tops & flat worktable underside!)
      const capPadH = fls.capPadH;     // 3.0 mm solid Shore 95A vibration-damping cushion layer
      const capSkirtH = fls.capSkirtH; // 6.0 mm snug slip-on grip skirt around each 12×14 mm leg top
      const capTotalH = capPadH + capSkirtH;
      const capWallT = fls.capWallT;
      const capInHW = pierHW + fls.capFitTol;
      const capInHD = fls.pierDepthY * 0.5 + fls.capFitTol;
      const capOutW = (capInHW + capWallT) * 2;
      const capOutD = (capInHD + capWallT) * 2;
      const capTopBevel = 0.6;
      const capMouthBevel = 0.8;

      const capOuterBevel = makeRoundedRect2D(0, 0, capOutW - 2 * capTopBevel, capOutD - 2 * capTopBevel, 1.4, 4);
      const capOuterBody = makeRoundedRect2D(0, 0, capOutW, capOutD, 2.0, 4);
      const capInnerRect = ensureCCW2D([
        { x: -capInHW, y: -capInHD }, { x: +capInHW, y: -capInHD },
        { x: +capInHW, y: +capInHD }, { x: -capInHW, y: +capInHD }
      ]);
      const capInnerMouth = ensureCCW2D([
        { x: -(capInHW + capMouthBevel), y: -(capInHD + capMouthBevel) },
        { x: +(capInHW + capMouthBevel), y: -(capInHD + capMouthBevel) },
        { x: +(capInHW + capMouthBevel), y: +(capInHD + capMouthBevel) },
        { x: -(capInHW + capMouthBevel), y: +(capInHD + capMouthBevel) }
      ]);

      // Built upside-down flat on its smooth vibration-damping cushion face at Z=0 (socket facing UP -> ZERO supports, 0° overhang!)
      const cmb = new ManifoldMeshBuilder();
      cmb.addTriangulatedZ(capOuterBevel, [], 0, false);
      addLoftWallLoop(cmb, capOuterBevel, capOuterBody, 0, capTopBevel, false);
      cmb.addWallLoop(capOuterBody, capTopBevel, capTotalH, false);
      cmb.addTriangulatedZ(capInnerRect, [], capPadH, true);
      cmb.addWallLoop(capInnerRect, capPadH, capTotalH - capMouthBevel, true);
      addLoftWallLoop(cmb, capInnerRect, capInnerMouth, capTotalH - capMouthBevel, capTotalH, true);
      cmb.addTriangulatedZ(capOuterBody, [capInnerMouth], capTotalH, true);
      cmb.ensureOutwardWinding();
      cmb.shiftToBedOrigin(true);

      fls.footCenters.forEach((fc, idx) => {
        const sideLabel = idx === 0 ? 'Left' : 'Right';
        parts.push(createPart({
          id: `front_leg_tpu_cap_${idx + 1}`,
          name: `TPU Vibration-Damping Front Leg Cap #${idx + 1} (${sideLabel}, ${capPadH.toFixed(0)} mm Cushion)`,
          category: 'table',
          filename: `20c_leg_tpu_cap_${idx + 1}.stl`,
          mesh: cmb,
          printable: true,
          qty: 1,
          ...partFilamentSpec('TPU_95A_RED', `Elastomeric Shore 95A ${capPadH.toFixed(0)} mm cushion cap slipping snugly over the ${sideLabel.toLowerCase()} front leg pier to isolate motor & blade vibration from the worktable — flat non-slotted contact supports ANY variable worktable size!`),
          assemblyTransform: {
            position: [fc.x, fc.y, fls.zCapTop],
            rotation: [0, Math.PI, 0]
          },
          explodedOffset: [fc.x < 0 ? -10 : 10, -78, 6],
          printOrientationNote: 'TPU 95A HF — Red (51200). Pre-oriented flat on its smooth cushion pad at Z=0 with socket facing UP (100% walls, ZERO SUPPORTS!). Press straight onto the top of each vertical pier of 02b_worktable_front_legs.stl.'
        }));
      });
    }

    // 4× Printable Snap-In TPU 95A Vibration-Damping Anti-Slip Feet (2× far-forward anti-tip on 01 + 2× rear on 01b!)
    {
      const fmb = new ManifoldMeshBuilder();
      const padR = 6.3;
      const padH = 3.0;
      const studR = footSocketR - 0.04;     // Ø8.92 mm TPU stud into printed Ø9.0 mm (~Ø8.84 mm real) PETG socket -> crisp snug press-fit!
      const studCoreR = footSocketR - 0.24;
      const studH = zFootSockTop + 1.0;
      const boreR = kin.boltHoleR + 0.1;
      addRevolveProfile(fmb, [
        { r: boreR, z: 0 },
        { r: padR - 0.4, z: 0 },
        { r: padR, z: 0.4 },
        { r: padR, z: padH - 0.35 },
        { r: padR - 0.35, z: padH },
        { r: studCoreR, z: padH },
        { r: studR, z: padH + 0.45 },
        { r: studR, z: padH + zFootSockTop - 0.15 },
        { r: Math.max(boreR + 0.7, footSocketR - 1.05), z: padH + studH },
        { r: boreR, z: padH + studH }
      ], { segments: 32, closedLoop: true });
      fmb.ensureOutwardWinding();
      fmb.shiftToBedOrigin(true);

      allFootHoleCenters.forEach((fc, idx) => {
        const isFrontLeg = Boolean(fc.isFrontLeg);
        const isRear = !isFrontLeg && idx >= 2;
        const footRole = fc.role || (isRear ? 'Rear Chassis' : 'Sump Base');
        parts.push(createPart({
          id: `anti_slip_foot_${idx + 1}`,
          name: `Snap-In TPU Anti-Slip Vibration Foot #${idx + 1} (${footRole})`,
          category: 'chassis',
          filename: `20_anti_slip_foot_${idx + 1}.stl`,
          mesh: fmb,
          printable: true,
          qty: 1,
          ...partFilamentSpec('TPU_95A_RED', 'Elastomeric Shore 95A dampens 775 motor buzz, prevents wet-bench sliding, and snaps cleanly into the base & slide-in front-leg underside sockets (coplanar at Z = -3.0 mm!).'),
          assemblyTransform: {
            position: [fc.x, fc.y, -padH],
            rotation: [0, 0, 0]
          },
          explodedOffset: [fc.x < 0 ? -10 : 10, isFrontLeg ? -78 : (isRear ? 38 : -18), isFrontLeg ? -42 : (isRear ? -18 : -52)],
          printOrientationNote: 'TPU 95A HF — Red (51200). Print flat on its wide rubber pad at Z=0 (100% walls, ZERO supports). Press straight into the underside sockets of 01_water_sump_base.stl, 01b_rear_chassis_base.stl, and 02b_worktable_front_legs.stl.'
        }));
      });
    }
  }

  // =========================================================================
  // 2. PRINTABLE: 1-Piece Removable Pull-Out Slotted Worktable
  //    Features:
  //      - 45° TOP-DROP-IN beveled throat insert seat (glass load locks it tighter!)
  //      - Recessed perimeter water-catchment gutters (1.6 mm deep, support-free 3.2 mm bridge)
  //        routing spilled cutting water directly through dedicated drop-drains into the wet sump!
  //      - 4-Way perimeter locating skirt with REAR WING RETENTION HOOKS (impossible to slide
  //        forward when pulling glass toward yourself; lifts straight UP in 1 second for cleaning!)
  // =========================================================================
  {
    const tMinY = kin.tableMinY;
    const tMaxY = kin.tableMaxY;
    const slotHW = kin.tableSlotHalfW;
    const ti = kin.throatInsert;
    const c = 14.0; // Smooth ergonomic R14 circular outer corners (replaces sharp octagonal bevels!)
    const cornerSegs = 5;

    const inHW = ti.innerHW;
    const outHW = ti.outerHW;
    const inY0 = ti.yMin;
    const inY1 = ti.yMax;
    const outY0 = ti.yMin - ti.brimPadY;
    const outY1 = ti.yMax + ti.brimPadY;
    const tH = kin.tableThickness;
    const zBevelBot = ti.stepZ;
    const zEdgeChamf = Math.min(2.0, Math.max(0.8, zBevelBot - 1.2)); // Sleek 45° underside perimeter edge chamfer (0° overhang!)
    const ditchD = Math.min(3.10, Math.max(1.2, tH - zBevelBot - 0.15)); // Deep anti-scratch slurry ditches over solid structural core!
    const zDitchFloor = tH - ditchD;

    const makeCornerArc = (cx, cy, rad, a0, a1) => {
      const pts = [];
      for (let i = 0; i <= cornerSegs; i++) {
        const a = a0 + (i / cornerSegs) * (a1 - a0);
        pts.push({ x: cx + Math.cos(a) * rad, y: cy + Math.sin(a) * rad });
      }
      return pts;
    };

    const makeTableOuterAtT = (u, edgeInset = 0) => {
      const hw = inHW + u * (outHW - inHW);
      const y0 = inY0 + u * (outY0 - inY0);
      const y1 = inY1 + u * (outY1 - inY1);
      const xW = kin.tableHalfW - edgeInset;
      const yF = tMinY + edgeInset;
      const rF = Math.max(3.0, c - edgeInset);
      const rR = Math.max(3.0, c - edgeInset * 0.5);
      return ensureCCW2D([
        ...makeCornerArc(-xW + rF, yF + rF, rF, Math.PI, Math.PI * 1.5),
        ...makeCornerArc(+xW - rF, yF + rF, rF, -Math.PI * 0.5, 0),
        ...makeCornerArc(+xW - rR, tMaxY - rR, rR, 0, Math.PI * 0.5),
        { x:  slotHW + 1.5, y: tMaxY },
        { x:  slotHW, y: tMaxY - 2.0 },
        { x:  slotHW, y: y1 },
        { x:  hw, y: y1 },
        { x:  hw, y: y0 },
        { x: -hw, y: y0 },
        { x: -hw, y: y1 },
        { x: -slotHW, y: y1 },
        { x: -slotHW, y: tMaxY - 2.0 },
        { x: -slotHW - 1.5, y: tMaxY },
        ...makeCornerArc(-xW + rR, tMaxY - rR, rR, Math.PI * 0.5, Math.PI)
      ]);
    };

    const tableBottomOuter = makeTableOuterAtT(0, zEdgeChamf);
    const tableLowerOuter = makeTableOuterAtT(0, 0);
    const tableTopOuter = makeTableOuterAtT(1, 0);

    // Adaptive High-Stiffness / Low-Mass Underside Cantilever Truss Frame (scales smoothly with parameterized `tableDepth`!):
    //   - Sleek 5.2 mm webs × up to 26.5 mm total fulcrum depth deliver matching/higher bh³ rigidity while keeping PETG White < 1 kg!
    //   - Twin 45° Support-Free Rear Locking Tongues + Beefed-Up 8.5 mm Inner Front Rim Lock Tabs (zero cam-out!)
    const tol = params.slidingClearance;
    const tw = kin.tableWings;
    const wrs = kin.worktableRearSlots;
    const railInnerL = tw.leftX - tol;
    const railInnerR = tw.rightX + tol;
    const railInnerF = kin.sumpOuterMinY - 0.22;
    const railW = 4.5;
    const railOuterL = Math.max(-kin.tableHalfW + 5.5, railInnerL - railW);
    const railOuterR = Math.min(kin.tableHalfW - 5.5, railInnerR + railW);
    const railEndY = Math.min(tMaxY - 2.0, tw.maxY - 1.5);
    const cantileverMm = Math.max(0, railInnerF - tMinY);
    const useCantileverTruss = cantileverMm >= 26.0;
    const flsWork = kin.frontLegSupport;
    const hasFrontLegSeats = Boolean(flsWork && flsWork.enabled);
    const frontPierSupportY = hasFrontLegSeats ? flsWork.yPierMin : railInnerF;
    const effectiveCantileverMm = Math.max(0, frontPierSupportY - tMinY);
    const railFrontW = useCantileverTruss ? railW : Math.min(railW, Math.max(4.5, cantileverMm - 4.5));
    const railOuterF = railInnerF - railFrontW;
    const yFrontBeamOut = tMinY + 5.5;
    const yFrontBeamIn = yFrontBeamOut + 4.5;
    const liftGapHalfX = 18.0; // Clean 36 mm center finger-lift opening along front sump wall
    const keelOutX = liftGapHalfX + 4.5;
    const railTipH = 9.0;      // 15.0 mm total beam height at front edge (seats solidly on twin front support piers!)
    const railRootH = useCantileverTruss && effectiveCantileverMm >= 32.0
      ? Number(Math.min(24.5, Math.max(railTipH, 10.0 + (effectiveCantileverMm - 32.0) * 0.115)).toFixed(2))
      : railTipH;
    const hasHaunch = useCantileverTruss && (railRootH > railTipH + 0.8) && ((railOuterF - yFrontBeamOut) >= 24.0);
    const haunchLen = hasHaunch
      ? Math.min(railOuterF - yFrontBeamOut - 10.0, Math.max(14.0, (railOuterF - yFrontBeamOut) * 0.48))
      : 0;
    const yHaunchOut = hasHaunch ? (railOuterF - haunchLen) : yFrontBeamOut;
    const yHaunchIn = hasHaunch ? Math.min(railInnerF - 2.0, yHaunchOut + 6.0) : yFrontBeamIn;

    // Lower rib skirt [z = 0 .. -railTipH]: either compact U-skirt or monolithic 4-beam cantilever torsion frame!
    const worktableRibFrame = useCantileverTruss
      ? ensureCCW2D([
          { x: railOuterL,    y: yFrontBeamOut },
          { x: railInnerL,    y: yFrontBeamOut },
          { x: railInnerL,    y: railOuterF    },
          { x: -keelOutX,     y: railOuterF    },
          { x: -keelOutX,     y: yFrontBeamOut },
          { x: -liftGapHalfX, y: yFrontBeamOut }, // Collinear split vertex matching frontTieCap & ribHaunchL!
          { x: +liftGapHalfX, y: yFrontBeamOut }, // Collinear split vertex matching frontTieCap & ribHaunchR!
          { x: +keelOutX,     y: yFrontBeamOut },
          { x: +keelOutX,     y: railOuterF    },
          { x: railInnerR,    y: railOuterF    },
          { x: railInnerR,    y: yFrontBeamOut },
          { x: railOuterR,    y: yFrontBeamOut },
          { x: railOuterR,    y: railEndY      },
          { x: railInnerR,    y: railEndY      },
          { x: railInnerR,    y: railInnerF    },
          { x: +liftGapHalfX, y: railInnerF    },
          { x: +liftGapHalfX, y: yFrontBeamIn  },
          { x: -liftGapHalfX, y: yFrontBeamIn  },
          { x: -liftGapHalfX, y: railInnerF    },
          { x: railInnerL,    y: railInnerF    },
          { x: railInnerL,    y: railEndY      },
          { x: railOuterL,    y: railEndY      }
        ])
      : ensureCCW2D([
          { x: railOuterL, y: railOuterF },
          { x: railOuterR, y: railOuterF },
          { x: railOuterR, y: railEndY   },
          { x: railInnerR, y: railEndY   },
          { x: railInnerR, y: railInnerF },
          { x: railInnerL, y: railInnerF },
          { x: railInnerL, y: railEndY   },
          { x: railOuterL, y: railEndY   }
        ]);
    const frontTieCap = hasHaunch
      ? ensureCCW2D([
          { x: -liftGapHalfX, y: yFrontBeamOut },
          { x: +liftGapHalfX, y: yFrontBeamOut },
          { x: +liftGapHalfX, y: yFrontBeamIn  },
          { x: -liftGapHalfX, y: yFrontBeamIn  }
        ])
      : null;
    const makeRibHalfL = (yOut, yIn) => ensureCCW2D([
      { x: railOuterL,    y: yOut       },
      { x: railInnerL,    y: yOut       },
      { x: railInnerL,    y: railOuterF },
      { x: -keelOutX,     y: railOuterF },
      { x: -keelOutX,     y: yOut       },
      { x: -liftGapHalfX, y: yOut       },
      { x: -liftGapHalfX, y: yIn        },
      { x: -liftGapHalfX, y: railInnerF },
      { x: railInnerL,    y: railInnerF },
      { x: railInnerL,    y: railEndY   },
      { x: railOuterL,    y: railEndY   }
    ]);
    const makeRibHalfR = (yOut, yIn) => ensureCCW2D([
      { x: +liftGapHalfX, y: yOut       },
      { x: +keelOutX,     y: yOut       },
      { x: +keelOutX,     y: railOuterF },
      { x: railInnerR,    y: railOuterF },
      { x: railInnerR,    y: yOut       },
      { x: railOuterR,    y: yOut       },
      { x: railOuterR,    y: railEndY   },
      { x: railInnerR,    y: railEndY   },
      { x: railInnerR,    y: railInnerF },
      { x: +liftGapHalfX, y: railInnerF },
      { x: +liftGapHalfX, y: yIn        }
    ]);
    const ribHalfL_bot = hasHaunch ? makeRibHalfL(yFrontBeamOut, yFrontBeamIn) : null;
    const ribHalfL_top = hasHaunch ? makeRibHalfL(yHaunchOut, yHaunchIn) : null;
    const ribHalfR_bot = hasHaunch ? makeRibHalfR(yFrontBeamOut, yFrontBeamIn) : null;
    const ribHalfR_top = hasHaunch ? makeRibHalfR(yHaunchOut, yHaunchIn) : null;

    // Beefed-Up Twin Inner Front Sump-Wall Lock Tabs (8.5 mm deep -> 6.0 mm straight vertical shear behind sump front wall!)
    const frontTabH = 8.5;
    const frontTabChamf = 2.5; // 45° bottom-front lead-in bevel for effortless push-down seating!
    const fTabY0 = kin.sumpInnerMinY + 0.22;
    const fTabY1 = Math.min(kin.pinchLow.frontYAtTop - 2.4, fTabY0 + 5.2);
    const fTabInX = Math.max(kin.pinchAxisX + kin.pinchBearingR + 1.4, 15.5);
    const fTabOutL = Math.max(kin.sumpInnerMinX + 4.2, -Math.min(34.0, Math.abs(kin.sumpInnerMinX) - 4.2));
    const fTabOutR = Math.min(kin.sumpInnerMaxX - 4.2, +Math.min(34.0, kin.sumpInnerMaxX - 4.2));
    const frontLockTabs = [];
    if (fTabY1 - fTabY0 >= 3.2) {
      const makeTabPair = (x0, x1) => ({
        base: ensureCCW2D([
          { x: x0, y: fTabY0 }, { x: x1, y: fTabY0 },
          { x: x1, y: fTabY1 }, { x: x0, y: fTabY1 }
        ]),
        tip: ensureCCW2D([
          { x: x0, y: fTabY0 + frontTabChamf }, { x: x1, y: fTabY0 + frontTabChamf },
          { x: x1, y: fTabY1 },                 { x: x0, y: fTabY1 }
        ])
      });
      if (-fTabInX - fTabOutL >= 8.0) frontLockTabs.push(makeTabPair(fTabOutL, -fTabInX));
      if (fTabOutR - fTabInX >= 8.0) frontLockTabs.push(makeTabPair(fTabInX, fTabOutR));
    }

    // Twin 45° Support-Free Underside Rear Locking Tongues (slide straight back into 01_water_sump_base's twin rear wing pockets!)
    const rearTongues = [];
    const rtNeckH = wrs ? wrs.lipH : 2.0; // 2.0 mm straight neck
    const rtSweepH = wrs ? Math.max(5.5, wrs.overhangY - 1.0) : 7.0; // 7.0 mm exact 45.0° rearward capture sweep!
    const rtTotalH = rtNeckH + rtSweepH; // 9.0 mm total depth (1.0 mm clear above 10.0 mm pocket floor!)
    if (wrs && wrs.enabled) {
      const tongueThickY = 6.6;
      const yTop1 = wrs.yLip - 0.35;
      const yTop0 = yTop1 - tongueThickY;
      const yTip0 = yTop0 + rtSweepH; // Exact 45.0° parallelogram tooth -> 0.0 mm² overhang > 45° when printed upside down!
      const yTip1 = yTop1 + rtSweepH;
      const makeTongue = (x0, x1) => ({
        neck: ensureCCW2D([
          { x: x0, y: yTop0 }, { x: x1, y: yTop0 },
          { x: x1, y: yTop1 }, { x: x0, y: yTop1 }
        ]),
        tip: ensureCCW2D([
          { x: x0, y: yTip0 }, { x: x1, y: yTip0 },
          { x: x1, y: yTip1 }, { x: x0, y: yTip1 }
        ])
      });
      rearTongues.push(
        makeTongue(wrs.leftX0 + 0.35, wrs.leftX1 - 0.35),
        makeTongue(wrs.rightX0 + 0.35, wrs.rightX1 - 0.35)
      );
    }

    // Inverted Tight-Mesh Anti-Scratch Waffle Grill (~33% glass contact / ~67% ditches!)
    //   - Continuous 1.4 mm smooth PEI top contact ribs beveling at 11° to 2.1 mm structural ribs (~7.6 mm tight pitch!)
    //   - Cells directly over the open wet sump (kept strictly clear of the lower 624ZZ pinch bearings & front lock tabs!)
    //     punch 100% ALL THE WAY THROUGH as an open drainage grate straight into the water bath!
    //   - Cells over the dry cantilevered wings & pinch bearings stay closed-bottom 2.9 mm deep slurry ditches
    //     (5.5 mm square bridges anchored on all 4 sides by continuous ribs -> ZERO sag, ZERO supports, ZERO drips!)
    // Continuous 43° Self-Supporting V-Bottom Perimeter Anti-Drip Catchment Moat (ZERO bridging, ZERO supports!)
    // Frames the left, front, and right perimeter just inside the outer lip to arrest forward glass runoff before
    // it can drip over the front edge onto the user's lap, framing the tight-mesh waffle grill inside `border = 7.8 mm`!
    const moatOutInset = 3.2;
    const moatW = 2.8;
    const moatInInset = moatOutInset + moatW; // 6.0 mm
    const moatMidInset = moatOutInset + moatW * 0.5; // 4.6 mm
    const moatRearY = tMaxY - Math.max(c + 2.0, 16.0);
    const buildMoatChain = (ins) => {
      const xW = kin.tableHalfW - ins;
      const yF = tMinY + ins;
      const rC = Math.max(2.0, c - ins);
      return [
        { x: -xW, y: moatRearY },
        ...makeCornerArc(-xW + rC, yF + rC, rC, Math.PI, Math.PI * 1.5),
        ...makeCornerArc(+xW - rC, yF + rC, rC, -Math.PI * 0.5, 0),
        { x: +xW, y: moatRearY }
      ];
    };
    const moatOutChain = buildMoatChain(moatOutInset);
    const moatMidChain = buildMoatChain(moatMidInset);
    const moatInChain = buildMoatChain(moatInInset);
    const perimeterMoatPoly = ensureCCW2D([...moatOutChain, ...moatInChain.slice().reverse()]);

    const border = 7.8; // Leaves solid 1.8 mm smooth rim between perimeter drip moat and waffle grill!
    const ribTopW = 1.4;
    const ribBev = 0.35;
    const targetPitch = 7.6;

    const xMaxGrid = kin.tableHalfW - border;
    const xStartHalf = ribTopW * 0.5;
    const spanXHalf = xMaxGrid - xStartHalf;
    const nColsHalf = Math.max(8, Math.round((spanXHalf + ribTopW) / targetPitch));
    const cellTopW = (spanXHalf - (nColsHalf - 1) * ribTopW) / nColsHalf;

    const yMinGrid = tMinY + border;
    const yMaxGrid = tMaxY - 4.8;
    const spanY = yMaxGrid - yMinGrid;
    const nRowsY = Math.max(14, Math.round((spanY + ribTopW) / targetPitch));
    const cellTopH = (spanY - (nRowsY - 1) * ribTopW) / nRowsY;

    const gridCornerR = Math.max(2.0, c - border);
    const gridCornerCX = kin.tableHalfW - c;
    const gridCornerFY = tMinY + c;
    const gridCornerRY = tMaxY - c;
    const sumpSafeMaxX = Math.min(kin.sumpInnerMaxX, Math.abs(kin.sumpInnerMinX)) - 4.0;
    const sumpSafeMinY = Math.max(kin.sumpInnerMinY + 6.5, fTabY1 + 1.5);
    const sumpSafeMaxY = kin.sumpInnerMaxY - 4.5;
    const pinchSafeX = kin.pinchAxisX + kin.pinchBearingR + 2.6;
    const pinchSafeY = kin.pinchLow.backYAtSaddle + 5.0;
    const pinchFrontSafeY = kin.pinchLow.frontYAtTop - 3.5; // Opens full-width forward splash grate directly ahead of blade & pinch bridge!

    const throughCells = [];
    const closedCells = [];

    const pushGrillCell = (x0, x1, y0, y1, isThrough) => {
      const topR = ensureCCW2D([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]);
      const botR = ensureCCW2D([
        { x: x0 + ribBev, y: y0 + ribBev }, { x: x1 - ribBev, y: y0 + ribBev },
        { x: x1 - ribBev, y: y1 - ribBev }, { x: x0 + ribBev, y: y1 - ribBev }
      ]);
      const topL = ensureCCW2D([{ x: -x1, y: y0 }, { x: -x0, y: y0 }, { x: -x0, y: y1 }, { x: -x1, y: y1 }]);
      const botL = ensureCCW2D([
        { x: -x1 + ribBev, y: y0 + ribBev }, { x: -x0 - ribBev, y: y0 + ribBev },
        { x: -x0 - ribBev, y: y1 - ribBev }, { x: -x1 + ribBev, y: y1 - ribBev }
      ]);
      const bucket = isThrough ? throughCells : closedCells;
      bucket.push({ top: topR, bot: botR }, { top: topL, bot: botL });
    };

    for (let col = 0; col < nColsHalf; col++) {
      const x0 = xStartHalf + col * (cellTopW + ribTopW);
      const x1 = x0 + cellTopW;
      for (let row = 0; row < nRowsY; row++) {
        const y0 = yMinGrid + row * (cellTopH + ribTopW);
        const y1 = y0 + cellTopH;

        // Exact circular R14 corner clearance check (front & rear corners!)
        if (x1 > gridCornerCX && y0 < gridCornerFY && Math.hypot(x1 - gridCornerCX, y0 - gridCornerFY) > gridCornerR) continue;
        if (x1 > gridCornerCX && y1 > gridCornerRY && Math.hypot(x1 - gridCornerCX, y1 - gridCornerRY) > Math.max(2.0, c - 4.8)) continue;
        if (x0 < outHW + 2.6 && y1 > outY0 - 2.6 && y0 < outY1 + 2.6) continue;
        if (x0 < slotHW + 2.8 && y1 > outY1) continue;

        const bx0 = x0 + ribBev, bx1 = x1 - ribBev;
        const by0 = y0 + ribBev, by1 = y1 - ribBev;
        const overOpenSump =
          bx1 <= sumpSafeMaxX &&
          by0 >= sumpSafeMinY &&
          by1 <= sumpSafeMaxY &&
          (bx0 >= pinchSafeX || by0 >= pinchSafeY || by1 <= pinchFrontSafeY);

        pushGrillCell(x0, x1, y0, y1, overOpenSump);
      }
    }

    const allCells = [...throughCells, ...closedCells];

    const mbTable = new ManifoldMeshBuilder();
    // 1. Adaptive Underside Locating Skirt / Tapered Cantilever Truss Rib Frame (0.0° overhang, 0.0 mm² bridges!)
    //    No leg-specific slots/collars underneath: table rests cleanly flat on the twin TPU leg caps so legs remain
    //    non-table-specific and interchangeable across variable worktable sizes!
    if (hasHaunch) {
      mbTable.addTriangulatedZ(ribHalfL_top, [], -railRootH, false);
      addLoftWallLoop(mbTable, ribHalfL_top, ribHalfL_bot, -railRootH, -railTipH, false);
      mbTable.addTriangulatedZ(ribHalfR_top, [], -railRootH, false);
      addLoftWallLoop(mbTable, ribHalfR_top, ribHalfR_bot, -railRootH, -railTipH, false);
      mbTable.addTriangulatedZ(frontTieCap, [], -railTipH, false);
      mbTable.addWallLoop(worktableRibFrame, -railTipH, 0, false);
    } else {
      mbTable.addTriangulatedZ(worktableRibFrame, [], -railTipH, false);
      mbTable.addWallLoop(worktableRibFrame, -railTipH, 0, false);
    }
    // 2. Twin inner front sump-wall lock tabs with 45° push-down lead-in chamfers
    for (const tab of frontLockTabs) {
      mbTable.addTriangulatedZ(tab.tip, [], -frontTabH, false);
      addLoftWallLoop(mbTable, tab.tip, tab.base, -frontTabH, -(frontTabH - frontTabChamf), false);
      mbTable.addWallLoop(tab.base, -(frontTabH - frontTabChamf), 0, false);
    }
    // 3. Twin 45° underside rear locking tongues (slot straight into 01_water_sump_base's twin rear wing catch pockets!)
    for (const rt of rearTongues) {
      mbTable.addTriangulatedZ(rt.tip, [], -rtTotalH, false);
      addLoftWallLoop(mbTable, rt.tip, rt.neck, -rtTotalH, -rtNeckH, false);
      mbTable.addWallLoop(rt.neck, -rtNeckH, 0, false);
    }
    mbTable.addTriangulatedZ(
      tableBottomOuter,
      [
        worktableRibFrame,
        ...frontLockTabs.map(t => t.base),
        ...rearTongues.map(rt => rt.neck),
        ...throughCells.map(cell => cell.bot)
      ],
      0,
      false
    );
    // Sleek 45° sculpted underside perimeter edge chamfer [0 .. zEdgeChamf] -> full outer wall [zEdgeChamf .. zBevelBot] -> throat bevel!
    addLoftWallLoop(mbTable, tableBottomOuter, tableLowerOuter, 0, zEdgeChamf, false);
    mbTable.addWallLoop(tableLowerOuter, zEdgeChamf, zBevelBot, false);
    addLoftWallLoop(mbTable, tableLowerOuter, tableTopOuter, zBevelBot, tH, false);

    // Open-through waffle-grate cells over open wet sump (zero bridging, direct slurry drainage!)
    for (const cell of throughCells) {
      mbTable.addWallLoop(cell.bot, 0, zDitchFloor, true);
      addLoftWallLoop(mbTable, cell.bot, cell.top, zDitchFloor, tH, true);
    }
    // Closed-bottom 45° pyramidal waffle ditches over dry wings & front apron (ZERO bridging, ZERO supports when printed face-down!)
    const pyrRimH = 0.35; // Crisp 0.35 mm vertical ditch edge on the smooth PEI glass face
    const zPyrRim = tH - pyrRimH;
    const pyrRise = Math.min(tH - pyrRimH - 1.4, Math.max(cellTopW, cellTopH) * 0.5 * 1.05); // <= 43.6° on all 4 pyramid faces!
    const zPyrApex = zPyrRim - pyrRise;
    for (const cell of closedCells) {
      mbTable.addWallLoop(cell.top, zPyrRim, tH, true);
      const pts = cell.top;
      const cx = 0.25 * (pts[0].x + pts[1].x + pts[2].x + pts[3].x);
      const cy = 0.25 * (pts[0].y + pts[1].y + pts[2].y + pts[3].y);
      const vApex = mbTable.addVertex(cx, cy, zPyrApex);
      const vRim = pts.map(p => mbTable.addVertex(p.x, p.y, zPyrRim));
      for (let i = 0; i < 4; i++) {
        const nxt = (i + 1) % 4;
        mbTable.addTriIdx(vRim[i], vRim[nxt], vApex);
      }
    }
    // Continuous 43° Self-Supporting V-Bottom Perimeter Anti-Drip Catchment Moat (0° bridge, 0° overhang > 43°!)
    {
      const moatVDepth = Math.min(1.55, moatW * 0.5 * 1.08);
      const zMoatApex = zPyrRim - moatVDepth;
      mbTable.addWallLoop(perimeterMoatPoly, zPyrRim, tH, true);
      const nM = moatOutChain.length;
      const outV = moatOutChain.map(p => mbTable.addVertex(p.x, p.y, zPyrRim));
      const inV = moatInChain.map(p => mbTable.addVertex(p.x, p.y, zPyrRim));
      const midV = moatMidChain.map(p => mbTable.addVertex(p.x, p.y, zMoatApex));
      for (let i = 0; i < nM - 1; i++) {
        // Outer moat wall sloping down-inward to centerline apex (inward-facing pocket normals point +Z / into channel!)
        mbTable.addQuadIdx(outV[i], outV[i + 1], midV[i + 1], midV[i]);
        // Inner moat wall sloping down-outward to centerline apex
        mbTable.addQuadIdx(midV[i], midV[i + 1], inV[i + 1], inV[i]);
      }
      // Crisp watertight triangular end-caps at both rear ends of the U-moat!
      mbTable.addTriIdx(inV[0], outV[0], midV[0]);
      mbTable.addTriIdx(outV[nM - 1], inV[nM - 1], midV[nM - 1]);
    }
    // Continuous flat top glass-contact grill ribs + outer perimeter lip at z = tH (printed upside-down on Z = 0 smooth PEI!)
    mbTable.addTriangulatedZ(tableTopOuter, [perimeterMoatPoly, ...allCells.map(cell => cell.top)], tH, true);
    mbTable.ensureOutwardWinding();

    // Flip upside down for flat mirror-smooth print on Z = 0 (continuous 1.4 mm grill mesh on PEI; 5.5 mm cells bridge with ZERO supports!)
    mbTable.rotateY(Math.PI);
    mbTable.translate(0, 0, tH);

    const tableDepthActual = Math.round(tMaxY - tMinY);
    const fwdReachCm = ((kin.frontCutY - tMinY) / 10).toFixed(1);
    const maxRibTotalH = (tH + (hasHaunch ? railRootH : railTipH)).toFixed(1);

    parts.push(createPart({
      id: 'removable_worktable',
      name: `Removable Rear-Slot Worktable (${tableDepthActual} mm Deep / ${fwdReachCm} cm Front Reach, ${maxRibTotalH} mm Ribs)`,
      category: 'table',
      filename: '02_removable_worktable.stl',
      mesh: mbTable,
      printable: true,
      qty: 1,
      ...partFilamentSpec('PETG_BASIC_WHITE', `Dead-flat ${tH.toFixed(1)} mm thick worktable (${tableDepthActual} mm deep, ${fwdReachCm} cm ahead of blade), 44° zero-bridge pyramidal waffle cutouts, ${maxRibTotalH} mm underside stiffening ribs (clean non-slotted flat underside resting directly on TPU leg vibration caps!), twin 45° rear locking tongues, and 8.5 mm front push-down lock tabs.`, { alt: true }),
      cutawayGroup: true,
      assemblyTransform: {
        position: [0, 0, kin.tableTopZ],
        rotation: [0, Math.PI, 0]
      },
      explodedOffset: [0, -86, 28],
      printOrientationNote: `PETG Basic — White (30106). Pre-flipped FACE-DOWN on Z=0 for a mirror-smooth Engineering/PEI glass-working surface with ZERO supports & ZERO bridging (every closed dry waffle cutout tapers to a 44° self-closing pyramid, center sump cells drain straight through, and the ${maxRibTotalH} mm stiffening ribs & 45° rear tongues grow straight upward!).`
    }));
  }

  // =========================================================================
  // 3. PRINTABLE: Tall Dry-Hand Dual-Rib Self-Sealing TPU 95A Sump Drain Plug (Ø10.44 mm ribs!)
  //    Seals 100% watertight inside the laser-round Ø10.0 mm vertical sump port with ZERO O-ring,
  //    while its rigid-feel 100%-wall ribbed TPU pull stem rises +16 mm ABOVE the static waterline
  //    (still clearing 14_under_table_pinch_bridge overhead!) so you drain completely DRY-HANDED!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const dp = kin.drainPort;
    const rRib = dp.boreR + 0.22;    // Ø10.44 mm compliant TPU interference ribs (+0.44 mm over Ø10.0 mm bore -> 100% watertight!)
    const rCore = dp.boreR - 0.35;   // Ø9.30 mm flex valley between dual sealing ribs
    const rNose = dp.boreR - 0.65;   // Tapered entry nose for easy finger insertion
    const capR = Math.min(dp.capR, 6.2); // Keeps sump-floor sealing shoulder strictly clear of inner left sump wall!
    const gripCapR = 5.6;                // Compact Ø11.2 mm flared dry-hand pull handle clears left wall & P1 axle cleanly!
    const stemR = 3.8;                   // Ø7.6 mm solid 100%-wall TPU pull rod (stiff enough to push/pull effortlessly!)
    const plugLen = Math.max(4.4, (kin.baseFloorZ - dp.chuteZTop) - 0.2); // 4.8 mm fits laser-round bore without blocking chute!
    const stemTotalAboveFloor = Math.max(12.0, (dp.stemTopZ || (kin.waterLevelZ + 16.0)) - kin.baseFloorZ);
    const gripH = 9.5;                   // Flared dry-hand pinch-grip handle at top (above waterline!)
    const baseSeatH = 3.0;               // Wide sump-floor seating flange above the sealing barrel
    const zBaseSeat = Math.max(gripH + 3.0, stemTotalAboveFloor - baseSeatH);
    const zSealStart = stemTotalAboveFloor;
    const totalH = zSealStart + plugLen;

    // Built upside-down flat on its dry-hand top grip cap at Z=0 (all flares <= 45°, ZERO supports!)
    addRevolveProfile(mb, [
      { r: 0, z: 0 },
      { r: gripCapR - 0.5, z: 0 },
      { r: gripCapR, z: 0.6 },            // Flared ergonomic dry-hand pull cap (Ø11.2 mm)
      { r: gripCapR, z: 2.6 },
      { r: stemR, z: 4.5 },               // 45° dry-hand finger pinch waist
      { r: stemR, z: zBaseSeat - 2.6 },
      { r: capR, z: zBaseSeat },          // <=45° outward flare to sump-floor sealing shoulder
      { r: capR, z: zSealStart - 0.2 },
      { r: rCore, z: zSealStart },
      { r: rCore, z: zSealStart + 0.45 },
      { r: rRib, z: zSealStart + 1.05 },  // Upper interference sealing rib #1 (Ø10.44 mm, <=44° lead-in!)
      { r: rRib, z: zSealStart + 1.65 },
      { r: rCore, z: zSealStart + 2.25 }, // Flex relief valley
      { r: rCore, z: zSealStart + 2.65 },
      { r: rRib, z: zSealStart + 3.25 },  // Lower interference sealing rib #2 (Ø10.44 mm, <=44° lead-in!)
      { r: rRib, z: zSealStart + 3.80 },
      { r: rNose, z: totalH },            // 45° self-centering lead-in nose
      { r: 0, z: totalH }
    ], { segments: 40, closedLoop: false });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    parts.push(createPart({
      id: 'sump_drain_plug',
      name: 'Dry-Hand Tall-Stem Dual-Rib TPU Drain Plug (Ø10.44 mm Interference Fit)',
      category: 'chassis',
      filename: '13_sump_drain_plug.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('TPU_95A_RED', 'Elastomeric Shore 95A dual Ø10.44 mm interference ribs seal 100% leak-proof with zero O-ring, while the tall ribbed pull stem keeps the bright red handle +16 mm ABOVE the glass-slurry waterline!'),
      assemblyTransform: {
        position: [dp.x, dp.y, kin.baseFloorZ + stemTotalAboveFloor],
        rotation: [Math.PI, 0, 0]
      },
      explodedOffset: [-12, -16, 68],
      printOrientationNote: 'TPU 95A HF — Red (51200). Print flat on its wide top grip cap at Z=0 (100% walls, ZERO supports — all transitions <= 45°!). Pull straight UP by the dry handle rising +16 mm above the water to drain cleanly out the front-left anti-wick pour spout without ever touching glass slurry.'
    }));
  }

  return parts;
}
