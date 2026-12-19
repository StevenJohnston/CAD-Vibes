/**
 * Reusable 2D Interlocking Dovetail Edge, Channel Profile & Circle-Seam Clipping Helpers
 * for the Parametric Inland Grinder Splash Shield.
 *
 * Every generator returns clean, non-self-intersecting CCW 2D point arrays (mm)
 * suitable for direct watertight extrusion via ManifoldMeshBuilder.
 */

import { ensureCCW2D, cleanPoly2D } from '../../../cad/geom2d.js';

/**
 * Generates an ordered list of points along a directed edge from A(x0, y0) to B(x1, y1),
 * inserting 0, 1, or more planar puzzle-dovetail tabs (male = outward to the right of A->B,
 * female = inward to the left of A->B) and optional circular-notch cutouts along the edge.
 *
 * Note: For a CCW outer polygon, the outward normal of edge A->B is (dy/L, -dx/L).
 *
 * @param {{x:number, y:number}} A - Start point (included in output)
 * @param {{x:number, y:number}} B - End point (NOT included, so edges chain cleanly)
 * @param {Array<object>} features - Sorted or unsorted edge features along distance s in (0, L):
 *   - Dovetail: { type: 'dovetail', sCenter, neckW, headW, depth, dir: +1 (male/outward) | -1 (female/inward), clearance?: number }
 *   - Semicircle/Arc Notch (inward): { type: 'arcNotch', cx, cy, r, segs?: number }
 */
export function buildFeaturedEdge2D(A, B, features = []) {
  const dx = B.x - A.x;
  const dy = B.y - A.y;
  const L = Math.hypot(dx, dy);
  if (L < 1e-5) return [{ x: A.x, y: A.y }];

  const tx = dx / L;
  const ty = dy / L;
  // Outward unit normal for CCW contour (right-hand side of A->B)
  const nx = ty;
  const ny = -tx;

  const ptAt = (s, nOff) => ({
    x: A.x + tx * s + nx * nOff,
    y: A.y + ty * s + ny * nOff
  });

  // Resolve each feature into an interval [s0, s1] along [0, L] + point list
  const resolved = [];

  for (let i = 0; i < features.length; i++) {
    const f = features[i];
    if (!f) continue;

    if (f.type === 'dovetail') {
      const dir = f.dir >= 0 ? 1 : -1;
      const clr = Math.max(0, f.clearance || 0);
      // Apply clearance symmetrically: male shrinks slightly, female expands slightly
      // Half-clearance on each mating side => total fitClearance across the joint!
      const signShrink = dir > 0 ? -1 : 1;
      const neckW = Math.max(4.0, f.neckW + signShrink * clr);
      const headW = Math.max(neckW + 2.0, f.headW + signShrink * clr);
      const depth = Math.max(3.0, f.depth + signShrink * (clr * 0.55));

      const sCenter = f.sCenter;
      const halfNeck = neckW * 0.5;
      const halfHead = headW * 0.5;
      const s0 = sCenter - halfNeck;
      const s1 = sCenter + halfNeck;
      const sHead0 = sCenter - halfHead;
      const sHead1 = sCenter + halfHead;

      if (Math.min(s0, sHead0) <= 1.5 || Math.max(s1, sHead1) >= L - 1.5) continue;

      // Tiny 0.5 mm chamfer on the protruding head corners for snag-free assembly
      const ch = Math.min(0.6, depth * 0.12, (halfHead - halfNeck) * 0.4);
      const pts = [
        ptAt(s0, 0),
        ptAt(sHead0, dir * (depth - ch)),
        ptAt(sHead0 + ch, dir * depth),
        ptAt(sHead1 - ch, dir * depth),
        ptAt(sHead1, dir * (depth - ch)),
        ptAt(s1, 0)
      ];
      resolved.push({
        sMin: Math.min(s0, sHead0),
        sMax: Math.max(s1, sHead1),
        pts
      });
    } else if (f.type === 'arcNotch') {
      // Exact intersection of circle (cx, cy, r) with edge line A->B.
      // Carves inward (-n) so the hole removes material from the panel interior.
      const rx = f.cx - A.x;
      const ry = f.cy - A.y;
      const sC = rx * tx + ry * ty;
      const nC = rx * nx + ry * ny; // signed distance along outward normal
      const r = f.r;
      if (Math.abs(nC) >= r - 0.15) continue;

      const halfChord = Math.sqrt(Math.max(0, r * r - nC * nC));
      const s0 = sC - halfChord;
      const s1 = sC + halfChord;
      if (s0 <= 1.0 || s1 >= L - 1.0) continue;

      const pStart = ptAt(s0, 0);
      const pEnd = ptAt(s1, 0);
      const a0 = Math.atan2(pStart.y - f.cy, pStart.x - f.cx);
      const a1 = Math.atan2(pEnd.y - f.cy, pEnd.x - f.cx);

      // Walk along the circle arc that goes INWARD (-n direction, i.e., CW around the circle
      // for a CCW outer contour so the circular bite carves into the panel interior).
      let delta = a1 - a0;
      while (delta > 0) delta -= Math.PI * 2;
      while (delta <= -Math.PI * 2) delta += Math.PI * 2;

      const segs = Math.max(12, Math.round(f.segs || 28));
      const pts = [];
      for (let k = 0; k <= segs; k++) {
        const a = a0 + (k / segs) * delta;
        pts.push({
          x: f.cx + Math.cos(a) * r,
          y: f.cy + Math.sin(a) * r
        });
      }
      resolved.push({
        sMin: s0,
        sMax: s1,
        pts
      });
    }
  }

  // Sort features monotonically along A->B and skip any overlapping ones (arcNotch takes priority)
  resolved.sort((a, b) => a.sMin - b.sMin);

  const out = [{ x: A.x, y: A.y }];
  let cursorMax = 0;
  for (let i = 0; i < resolved.length; i++) {
    const feat = resolved[i];
    if (feat.sMin < cursorMax + 0.8) continue;
    for (let k = 0; k < feat.pts.length; k++) {
      out.push(feat.pts[k]);
    }
    cursorMax = feat.sMax;
  }

  return out;
}

/**
 * Helper to build a rectangular 2D panel polygon [x0..x1] × [y0..y1] (CCW) with
 * arbitrary edge features on each of its 4 edges: bottom (y=y0), right (x=x1), top (y=y1), left (x=x0).
 * Optionally supports a diagonal top-left corner chamfer via `opts.topLeftChamfer = { xCut, yCut }`.
 */
export function buildFeaturedRect2D(x0, x1, y0, y1, edgeFeatures = {}, opts = {}) {
  const BL = { x: x0, y: y0 };
  const BR = { x: x1, y: y0 };
  const TR = { x: x1, y: y1 };
  const TL = { x: x0, y: y1 };

  const ch = opts && opts.topLeftChamfer;
  if (ch && ch.xCut > x0 + 1.0 && ch.xCut < x1 - 1.0 && ch.yCut > y0 + 1.0 && ch.yCut < y1 - 1.0) {
    const TC = { x: ch.xCut, y: y1 };
    const LC = { x: x0, y: ch.yCut };
    const pts = [
      ...buildFeaturedEdge2D(BL, BR, edgeFeatures.bottom || []),
      ...buildFeaturedEdge2D(BR, TR, edgeFeatures.right || []),
      ...buildFeaturedEdge2D(TR, TC, edgeFeatures.top || []),
      TC,
      ...buildFeaturedEdge2D(LC, BL, edgeFeatures.left || [])
    ];
    return ensureCCW2D(cleanPoly2D(pts));
  }

  const pts = [
    ...buildFeaturedEdge2D(BL, BR, edgeFeatures.bottom || []),
    ...buildFeaturedEdge2D(BR, TR, edgeFeatures.right || []),
    ...buildFeaturedEdge2D(TR, TL, edgeFeatures.top || []),
    ...buildFeaturedEdge2D(TL, BL, edgeFeatures.left || [])
  ];

  return ensureCCW2D(cleanPoly2D(pts));
}

/**
 * Creates evenly-spaced puzzle dovetail specs strictly within a sub-span [sStart, sEnd]
 * along a directed edge, automatically dropping from 2 tabs to 1 tab when the open seam
 * is shortened (e.g., around a center circular floor cutout).
 */
export function makeSeamDovetailsInSpan(sStart, sEnd, dir, clearance, opts = {}) {
  const {
    count = 2,
    neckW = 15.0,
    headW = 23.0,
    depth = 9.0,
    marginStart = 12.0,
    marginEnd = 12.0,
    avoidIntervals = []
  } = opts;

  const a = sStart + marginStart;
  const b = sEnd - marginEnd;
  const usable = b - a;
  if (usable < headW + 4.0) return [];

  const n = Math.max(1, Math.min(count, Math.floor(usable / (headW + 14.0)) || 1));
  const specs = [];
  for (let i = 0; i < n; i++) {
    const frac = (i + 0.5) / n;
    const sCenter = a + frac * usable;
    const tMin = sCenter - headW * 0.5 - 3.0;
    const tMax = sCenter + headW * 0.5 + 3.0;
    const blocked = avoidIntervals.some(([lo, hi]) => !(tMax < lo || tMin > hi));
    if (blocked) continue;
    specs.push({
      type: 'dovetail',
      sCenter,
      neckW,
      headW,
      depth,
      dir,
      clearance
    });
  }
  return specs;
}

/**
 * Creates standard evenly-spaced puzzle dovetail specs along a seam edge of length L,
 * automatically omitting any tab whose span comes within `avoidMargin` of an excluded interval.
 *
 * @param {number} edgeLen
 * @param {number} dir - +1 for male (protruding outward), -1 for female (recessed inward)
 * @param {number} clearance - Joint clearance in mm
 * @param {object} [opts]
 */
export function makeSeamDovetails(edgeLen, dir, clearance, opts = {}) {
  const {
    count = 2,
    neckW = 14.0,
    headW = 22.0,
    depth = 8.5,
    endMargin = 24.0,
    avoidIntervals = [] // Array of [sMin, sMax] intervals along the edge to skip
  } = opts;

  const usable = edgeLen - 2 * endMargin;
  if (usable < headW + 4.0) return [];

  const n = Math.max(1, Math.min(count, Math.floor(usable / (headW + 14.0)) || 1));
  const specs = [];
  for (let i = 0; i < n; i++) {
    const frac = (i + 0.5) / n;
    const sCenter = endMargin + frac * usable;
    const tMin = sCenter - headW * 0.5 - 3.5;
    const tMax = sCenter + headW * 0.5 + 3.5;
    const blocked = avoidIntervals.some(([a, b]) => !(tMax < a || tMin > b));
    if (blocked) continue;
    specs.push({
      type: 'dovetail',
      sCenter,
      neckW,
      headW,
      depth,
      dir,
      clearance
    });
  }
  return specs;
}

/**
 * Builds the 14-vertex watertight 90° L-Channel Corner Post 2D cross-section
 * in local coordinates where (0, 0) is the outer rear corner:
 *   - u >= 0 runs inward along the Back wall (to postArm)
 *   - v >= 0 runs inward along the Side wall (to postArm)
 *
 * Zero pinch points: the solid inner core [0..innerEnd] × [0..innerEnd] backs both
 * panel slots cleanly so water spraying into the corner can NEVER escape!
 */
/**
 * Generates an inclusive polyline along a circular arc from angle aStart to aEnd (radians).
 */
export function makeArcPoints2D(cx, cy, r, aStart, aEnd, segs = 24) {
  const n = Math.max(4, Math.round(segs));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = aStart + (i / n) * (aEnd - aStart);
    pts.push({
      x: cx + Math.cos(a) * r,
      y: cy + Math.sin(a) * r
    });
  }
  return pts;
}

/**
 * Builds the watertight 90° L-Channel Corner Post 2D cross-section
 * in local coordinates where (0, 0) is the outer rear corner:
 *   - u >= 0 runs inward along the Back wall (to postArm)
 *   - v >= 0 runs forward along the Side wall (to postArm)
 *
 * Optional `innerChamfer > 0` adds a solid 45° triangular inner corner reinforcing spine
 * along the entire height of the corner post for high torsional rigidity with zero overhangs.
 */
export function makeCornerPostProfile2D(lipOut, slotW, lipIn, postArm, mirrorX = false, innerChamfer = 0) {
  const slotEnd = lipOut + slotW;
  const innerEnd = slotEnd + lipIn;
  const arm = Math.max(innerEnd + 8.0, postArm);
  const c = innerChamfer > 0.5 ? Math.min(innerChamfer, arm - innerEnd - 1.5) : 0;

  const raw = [
    { x: 0, y: 0 },
    { x: arm, y: 0 },
    { x: arm, y: lipOut },
    { x: innerEnd, y: lipOut },
    { x: innerEnd, y: slotEnd },
    { x: arm, y: slotEnd },
    { x: arm, y: innerEnd },
    ...(c > 0.5
      ? [{ x: innerEnd + c, y: innerEnd }, { x: innerEnd, y: innerEnd + c }]
      : [{ x: innerEnd, y: innerEnd }]),
    { x: innerEnd, y: arm },
    { x: slotEnd, y: arm },
    { x: slotEnd, y: innerEnd },
    { x: lipOut, y: innerEnd },
    { x: lipOut, y: arm },
    { x: 0, y: arm }
  ];

  const mapped = mirrorX ? raw.map(p => ({ x: -p.x, y: p.y })) : raw;
  return ensureCCW2D(mapped);
}

/**
 * Builds a U-channel trim / edge-stiffener 2D cross-section centered on X = 0,
 * with closed spine at Y = 0..spineThick and two parallel walls opening toward +Y.
 */
export function makeUChannelProfile2D(lipOut, slotW, lipIn, totalDepth, spineThick = 3.0) {
  const totalW = lipOut + slotW + lipIn;
  const xL = -totalW * 0.5;
  const xR = totalW * 0.5;
  const xSlotL = xL + lipOut;
  const xSlotR = xSlotL + slotW;
  const depth = Math.max(spineThick + 4.0, totalDepth);

  return ensureCCW2D([
    { x: xL, y: 0 },
    { x: xR, y: 0 },
    { x: xR, y: depth },
    { x: xSlotR, y: depth },
    { x: xSlotR, y: spineThick },
    { x: xSlotL, y: spineThick },
    { x: xSlotL, y: depth },
    { x: xL, y: depth }
  ]);
}
