/**
 * Optional Fixed 90° Monolithic L-Square Piece for the 100% Printable Angle-izer (Z-up mm).
 *
 * Features:
 *   - Exact fixed 90.0° monolithic outer and inner corner with solid gusset (zero flex).
 *   - Sits dead-flush on Z = 0 at the exact same thickness & width as the Angle-izer arms.
 *   - Both legs feature matching 45° beveled underside T-channels + upper through-slots so
 *     any Flush T-Bolt & Star-Knob bolts directly onto either leg (zero supports!).
 *   - Engraved "90" corner stamp + dual-scale Metric/Imperial ticks measured from the 90° vertex.
 *   - Right-triangle convex hull nests naturally into the empty corner triangle opposite a
 *     430 mm diagonal arm on the Bambu H2S print bed!
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeSlot2D,
  makeRect2D
} from '../../../cad/geom2d.js';
import {
  buildStencilTextLoops,
  addEngravedStencilPockets
} from '../../../cad/stencil-text.js';
import { computeArmSlotProfile } from './ruler-arms.js';

/**
 * Generates engraved "90" corner mark + Metric (outer edges) and Imperial (inner edges)
 * ticks measured accurately from the crisp 90° outer vertex at (0, 0).
 */
function buildLSquareScaleLoops(legLen, slotStartC, slotEndC, slotProf, scaleMode) {
  if (scaleMode === 'smooth') return [];

  const { W, slotW } = slotProf;
  const r = W * 0.5;
  const railInner = slotW * 0.5 + 0.95; // Distance from leg centerline
  const railOuter = r - 0.85;
  const railSpan = railOuter - railInner;
  const loops = [];

  // 1. Bold "90" stamp inside the solid corner gusset [0, W] x [0, W]
  const cornerCharH = Math.min(8.5, W * 0.28);
  const cornerCharW = cornerCharH * 0.65;
  const cornerStroke = Math.max(0.95, cornerCharH * 0.19);
  const cornerGap = Math.max(0.8, cornerStroke * 0.85);
  const ninetyLoops = buildStencilTextLoops('90', r, r, cornerCharW, cornerCharH, cornerStroke, cornerGap, 0, false);
  for (let i = 0; i < ninetyLoops.length; i++) loops.push(ninetyLoops[i]);

  if (railSpan < 3.6) return loops;

  const showMetric = scaleMode === 'dual' || scaleMode === 'metric';
  const showImperial = scaleMode === 'dual' || scaleMode === 'imperial';

  // Straight rail safe span along each leg (from just past inner 90° corner W to tip center slotEndC)
  const dMinSafe = W + 4.0;
  const dMaxSafe = slotEndC - 2.0;
  if (dMaxSafe - dMinSafe < 18) return loops;

  const labelRoom = railSpan - 3.8;
  const canFitLabels = labelRoom >= 3.0;
  const charH = Math.min(3.8, Math.max(2.5, labelRoom - 0.65));
  const charW = charH * 0.64;
  const stroke = Math.max(0.55, Math.min(0.70, charH * 0.19));
  const charGap = Math.max(0.45, stroke * 0.78);

  // Helper to emit ticks on both the +X horizontal leg and +Y vertical leg
  // isOuterEdge = true -> y near 0 on +X leg, x near 0 on +Y leg (Metric)
  // isOuterEdge = false -> y near W on +X leg, x near W on +Y leg (Imperial)
  const pushLegTick = (dist, isOuterEdge, tickW, tickLen) => {
    const clampedLen = Math.min(tickLen, railSpan - 0.5);
    if (clampedLen < 1.2) return;

    // +X horizontal leg
    const cyX = isOuterEdge
      ? (0.85 + clampedLen * 0.5)
      : (W - 0.85 - clampedLen * 0.5);
    loops.push(ensureCCW2D(makeRect2D(dist, cyX, tickW, clampedLen)));

    // +Y vertical leg
    const cxY = isOuterEdge
      ? (0.85 + clampedLen * 0.5)
      : (W - 0.85 - clampedLen * 0.5);
    loops.push(ensureCCW2D(makeRect2D(cxY, dist, clampedLen, tickW)));
  };

  // Metric ticks on outer straight edges (y=0 on X-leg, x=0 on Y-leg), measured from (0, 0)
  if (showMetric) {
    const startMm = Math.ceil(dMinSafe / 5) * 5;
    const endMm = Math.floor(dMaxSafe / 5) * 5;
    for (let mm = startMm; mm <= endMm; mm += 5) {
      const isFiveCm = mm % 50 === 0;
      const isCm = mm % 10 === 0;
      const tickW = isFiveCm ? 0.95 : (isCm ? 0.80 : 0.65);
      const tickLen = isFiveCm
        ? Math.min(3.4, railSpan * 0.40)
        : (isCm ? Math.min(2.8, railSpan * 0.34) : Math.min(1.9, railSpan * 0.23));
      pushLegTick(mm, true, tickW, tickLen);

      if (isFiveCm && canFitLabels && mm >= 50) {
        const label = String(mm / 10);
        const estW = label.length * (charW + charGap);
        if (mm - estW * 0.55 > dMinSafe + 1.0 && mm + estW * 0.55 < dMaxSafe - 1.0) {
          const offsetFromOuter = r - railInner - charH * 0.5 - 0.25;
          if (offsetFromOuter - charH * 0.5 >= 0.85 + tickLen + 0.55) {
            // +X leg numeral
            const lx = buildStencilTextLoops(label, mm, offsetFromOuter, charW, charH, stroke, charGap, 0, false);
            for (let k = 0; k < lx.length; k++) loops.push(lx[k]);
            // +Y leg numeral (rotated 90° along vertical leg)
            const ly = buildStencilTextLoops(label, offsetFromOuter, mm, charW, charH, stroke, charGap, -Math.PI * 0.5, false);
            for (let k = 0; k < ly.length; k++) loops.push(ly[k]);
          }
        }
      }
    }
  }

  // Imperial ticks on inner straight edges (y=W on X-leg, x=W on Y-leg), measured from (0, 0)
  if (showImperial) {
    const qIn = 25.4 / 4.0;
    const startQ = Math.ceil(dMinSafe / qIn);
    const endQ = Math.floor(dMaxSafe / qIn);
    for (let q = startQ; q <= endQ; q++) {
      const dist = q * qIn;
      const isInch = q % 4 === 0;
      const isHalf = q % 2 === 0;
      const inches = q / 4;
      const isLabelInch = isInch && inches >= 2 && inches % 2 === 0;
      const tickW = isInch ? 0.90 : (isHalf ? 0.78 : 0.65);
      const tickLen = isInch
        ? Math.min(3.4, railSpan * 0.40)
        : (isHalf ? Math.min(2.6, railSpan * 0.31) : Math.min(1.8, railSpan * 0.22));
      pushLegTick(dist, false, tickW, tickLen);

      if (isLabelInch && canFitLabels) {
        const label = String(inches);
        const estW = label.length * (charW + charGap);
        if (dist - estW * 0.55 > dMinSafe + 1.0 && dist + estW * 0.55 < dMaxSafe - 1.0) {
          const offsetFromOuter = r + railInner + charH * 0.5 + 0.25;
          if (offsetFromOuter + charH * 0.5 <= W - 0.85 - tickLen - 0.55) {
            const lx = buildStencilTextLoops(label, dist, offsetFromOuter, charW, charH, stroke, charGap, 0, false);
            for (let k = 0; k < lx.length; k++) loops.push(lx[k]);
            const ly = buildStencilTextLoops(label, offsetFromOuter, dist, charW, charH, stroke, charGap, -Math.PI * 0.5, false);
            for (let k = 0; k < ly.length; k++) loops.push(ly[k]);
          }
        }
      }
    }
  }

  return loops;
}

/**
 * Builds a single-shell 100% watertight Fixed 90° L-Square lying flat on Z = 0..armThickness
 * with its crisp 90° outer corner at (0, 0), +X leg to (legLen, 0), +Y leg to (0, legLen).
 */
export function buildFixedLSquareMesh(params) {
  const slotProf = computeArmSlotProfile(params);
  const { H, W, slotW, channelW, zBevelBot, zBevelTop } = slotProf;
  const r = W * 0.5;
  const legLen = Math.max(W + channelW + 32.0, params.lSquareLength);

  // Build crisp 90° L outer contour (CCW) with semicircular rounded free leg tips
  const tipArcN = 14;
  const outerPts = [{ x: 0, y: 0 }];
  // Right leg semicircular endcap around (legLen - r, r)
  for (let i = 0; i <= tipArcN; i++) {
    const a = -Math.PI * 0.5 + (i / tipArcN) * Math.PI;
    outerPts.push({ x: (legLen - r) + Math.cos(a) * r, y: r + Math.sin(a) * r });
  }
  // Crisp 90° interior corner at (W, W)
  outerPts.push({ x: W, y: W });
  // Top leg semicircular endcap around (r, legLen - r)
  for (let i = 0; i <= tipArcN; i++) {
    const a = 0 + (i / tipArcN) * Math.PI;
    outerPts.push({ x: r + Math.cos(a) * r, y: (legLen - r) + Math.sin(a) * r });
  }
  const outerPoly = ensureCCW2D(outerPts);

  // Dual independent 45° beveled T-slots leaving solid W x W + 4.5 mm corner gusset
  const slotStartC = W + 4.5 + channelW * 0.5;
  const slotEndC = legLen - r;
  const arcSegs = 12;

  const chanX = makeSlot2D(slotStartC, r, slotEndC, r, channelW, arcSegs);
  const slotX = makeSlot2D(slotStartC, r, slotEndC, r, slotW, arcSegs);
  const chanY = makeSlot2D(r, slotStartC, r, slotEndC, channelW, arcSegs);
  const slotY = makeSlot2D(r, slotStartC, r, slotEndC, slotW, arcSegs);

  const engraveLoops = buildLSquareScaleLoops(legLen, slotStartC, slotEndC, slotProf, params.scaleMode);
  const engraveDepth = Math.min(0.65, Math.max(0.4, (H - zBevelTop) * 0.26));

  const mb = new ManifoldMeshBuilder();

  // 1. Bottom face (z = 0, normal -Z) with both wider underside T-channel openings
  mb.addTriangulatedZ(outerPoly, [chanX, chanY], 0, false);

  // 2. Crisp 90° outer perimeter vertical wall (z = 0..H)
  mb.addWallLoop(outerPoly, 0, H, false);

  // 3. Emit both 3-zone 45° beveled T-channels (X leg & Y leg)
  const addBevelChannel = (chanLoop, slotLoop) => {
    mb.addWallLoop(chanLoop, 0, zBevelBot, true);
    const n = chanLoop.length;
    const botIdx = chanLoop.map(p => mb.addVertex(p.x, p.y, zBevelBot));
    const topIdx = slotLoop.map(p => mb.addVertex(p.x, p.y, zBevelTop));
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      mb.addQuadIdx(botIdx[i], topIdx[i], topIdx[j], botIdx[j]);
    }
    mb.addWallLoop(slotLoop, zBevelTop, H, true);
  };
  addBevelChannel(chanX, slotX);
  addBevelChannel(chanY, slotY);

  // 4. Top face (z = H, normal +Z) with slots + "90" mark + dual ruler scales
  mb.addTriangulatedZ(outerPoly, [slotX, slotY, ...engraveLoops], H, true);
  if (engraveLoops.length > 0) {
    addEngravedStencilPockets(mb, engraveLoops, H, engraveDepth, true);
  }

  return {
    mesh: mb,
    slotProf,
    legLen,
    slotStartC,
    slotEndC
  };
}
