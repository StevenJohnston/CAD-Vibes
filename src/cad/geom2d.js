/**
 * Reusable 2D Polygon, Convex Hull, Clipping, SAT Collision & Profile Helpers (mm).
 * Project-agnostic CAD geometry layer — zero domain-specific imports.
 * Ported & extended from peaceful-pascal/index.html (L4723-L5042).
 */

export function signedArea2D(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a * 0.5;
}

export function ensureCCW2D(pts) {
  if (!pts || pts.length < 3) return pts;
  return signedArea2D(pts) < 0
    ? pts.slice().reverse().map(p => ({ x: p.x, y: p.y }))
    : pts.map(p => ({ x: p.x, y: p.y }));
}

export function ensureCW2D(pts) {
  if (!pts || pts.length < 3) return pts;
  return signedArea2D(pts) > 0
    ? pts.slice().reverse().map(p => ({ x: p.x, y: p.y }))
    : pts.map(p => ({ x: p.x, y: p.y }));
}

/**
 * Exact convex half-plane polygon inset via Sutherland-Hodgman clipping.
 * Guaranteed strictly convex and non-self-intersecting even at sharp corners.
 */
export function clipConvexInset(polyCCW, inset) {
  if (!polyCCW || polyCCW.length < 3) return null;
  const ccw = ensureCCW2D(polyCCW);
  if (inset <= 1e-6) return ccw;

  let poly = [
    { x: -1e5, y: -1e5 },
    { x:  1e5, y: -1e5 },
    { x:  1e5, y:  1e5 },
    { x: -1e5, y:  1e5 }
  ];

  for (let i = 0; i < ccw.length; i++) {
    const A = ccw[i];
    const B = ccw[(i + 1) % ccw.length];
    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-7) continue;
    const nx = -dy / len;
    const ny = dx / len;
    const c = nx * A.x + ny * A.y + inset;

    const out = [];
    for (let j = 0; j < poly.length; j++) {
      const P = poly[j];
      const Q = poly[(j + 1) % poly.length];
      const dP = nx * P.x + ny * P.y - c;
      const dQ = nx * Q.x + ny * Q.y - c;
      if (dP >= -1e-9) {
        out.push(P);
        if (dQ < -1e-9) {
          const t = dP / (dP - dQ);
          out.push({ x: P.x + t * (Q.x - P.x), y: P.y + t * (Q.y - P.y) });
        }
      } else if (dQ >= -1e-9) {
        const t = dP / (dP - dQ);
        out.push({ x: P.x + t * (Q.x - P.x), y: P.y + t * (Q.y - P.y) });
      }
    }
    poly = out;
    if (poly.length < 3) return null;
  }

  // Deduplicate tiny near-coincident vertices
  const cleaned = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i];
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(cur.x - prev.x, cur.y - prev.y) > 1e-4) {
      cleaned.push(cur);
    }
  }
  if (
    cleaned.length >= 2 &&
    Math.hypot(cleaned[0].x - cleaned[cleaned.length - 1].x, cleaned[0].y - cleaned[cleaned.length - 1].y) <= 1e-4
  ) {
    cleaned.pop();
  }
  if (cleaned.length < 3 || signedArea2D(cleaned) < 0.05) return null;
  return cleaned;
}

export function computeExactInradius(polyCCW) {
  if (!polyCCW || polyCCW.length < 3) return 0;
  let maxD = 0;
  for (let i = 0; i < polyCCW.length; i++) {
    for (let j = i + 1; j < polyCCW.length; j++) {
      const d = Math.hypot(polyCCW[i].x - polyCCW[j].x, polyCCW[i].y - polyCCW[j].y);
      if (d > maxD) maxD = d;
    }
  }
  let lo = 0;
  let hi = maxD * 0.5;
  for (let it = 0; it < 18; it++) {
    const mid = 0.5 * (lo + hi);
    if (clipConvexInset(polyCCW, mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

export function minSignedEdgeDist2D(pt, polyCCW) {
  let minD = Infinity;
  for (let i = 0; i < polyCCW.length; i++) {
    const A = polyCCW[i];
    const B = polyCCW[(i + 1) % polyCCW.length];
    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const len = Math.hypot(dx, dy) || 1;
    const d = (-dy * (pt.x - A.x) + dx * (pt.y - A.y)) / len;
    if (d < minD) minD = d;
  }
  return minD;
}

export function buildRectCorners2D(cx, cy, lx, ly, wx, wy, len, wid) {
  const hl = len * 0.5;
  const hw = wid * 0.5;
  const pts = [
    { x: cx - lx * hl - wx * hw, y: cy - ly * hl - wy * hw },
    { x: cx + lx * hl - wx * hw, y: cy + ly * hl - wy * hw },
    { x: cx + lx * hl + wx * hw, y: cy + ly * hl + wy * hw },
    { x: cx - lx * hl + wx * hw, y: cy - ly * hl + wy * hw }
  ];
  return ensureCCW2D(pts);
}

export function rectsClear2D(r1, r2, minGap) {
  const axes = [
    { x: r1.lx, y: r1.ly },
    { x: r1.wx, y: r1.wy },
    { x: r2.lx, y: r2.ly },
    { x: r2.wx, y: r2.wy }
  ];
  for (let i = 0; i < axes.length; i++) {
    const ax = axes[i];
    const dc = (r2.cx - r1.cx) * ax.x + (r2.cy - r1.cy) * ax.y;
    const p1 =
      (r1.cavLen * 0.5) * Math.abs(r1.lx * ax.x + r1.ly * ax.y) +
      (r1.cavW * 0.5) * Math.abs(r1.wx * ax.x + r1.wy * ax.y);
    const p2 =
      (r2.cavLen * 0.5) * Math.abs(r2.lx * ax.x + r2.ly * ax.y) +
      (r2.cavW * 0.5) * Math.abs(r2.wx * ax.x + r2.wy * ax.y);
    if (Math.abs(dc) - (p1 + p2) >= minGap) return true;
  }
  return false;
}

export function rectFitsSafely2D(cx, cy, lx, ly, wx, wy, cavLen, cavW, outerRimPoly, minWall, existingRects, minGap) {
  const corners = buildRectCorners2D(cx, cy, lx, ly, wx, wy, cavLen, cavW);
  for (let i = 0; i < corners.length; i++) {
    if (minSignedEdgeDist2D(corners[i], outerRimPoly) < minWall) return false;
  }
  const cand = { cx, cy, lx, ly, wx, wy, cavLen, cavW };
  for (let i = 0; i < existingRects.length; i++) {
    if (!rectsClear2D(cand, existingRects[i], minGap)) return false;
  }
  return true;
}

export function computeConvexHull2D(rawPts) {
  if (!rawPts || rawPts.length < 3) return null;
  const pts = [];
  const seen = new Set();
  for (let i = 0; i < rawPts.length; i++) {
    const x = rawPts[i].x;
    const y = rawPts[i].y;
    const k = `${Math.round(x * 1000)}|${Math.round(y * 1000)}`;
    if (!seen.has(k)) {
      seen.add(k);
      pts.push({ x, y });
    }
  }
  if (pts.length < 3) return null;
  pts.sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower = [];
  for (let i = 0; i < pts.length; i++) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pts[i]) <= 1e-6) {
      lower.pop();
    }
    lower.push(pts[i]);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pts[i]) <= 1e-6) {
      upper.pop();
    }
    upper.push(pts[i]);
  }
  lower.pop();
  upper.pop();
  let hull = lower.concat(upper);

  // Prune nearly collinear vertices (< 0.008 mm chord height) so earcut never hits sliver triangles
  let changed = true;
  while (changed && hull.length > 3) {
    changed = false;
    const nextHull = [];
    for (let i = 0; i < hull.length; i++) {
      const prev = hull[(i - 1 + hull.length) % hull.length];
      const cur = hull[i];
      const nxt = hull[(i + 1) % hull.length];
      const chordLen = Math.hypot(nxt.x - prev.x, nxt.y - prev.y);
      if (chordLen < 1e-6) {
        changed = true;
        continue;
      }
      const h = Math.abs(cross(prev, cur, nxt)) / chordLen;
      if (h < 0.008) {
        changed = true;
        continue;
      }
      nextHull.push(cur);
    }
    hull = nextHull;
  }
  return hull.length >= 3 ? ensureCCW2D(hull) : null;
}

export function computeConvexHullXY(positionsArr) {
  const pts = [];
  for (let i = 0; i < positionsArr.length; i += 3) {
    pts.push({ x: positionsArr[i], y: positionsArr[i + 1] });
  }
  return computeConvexHull2D(pts);
}

export function boundsToRectPoly2D(b) {
  return [
    { x: b.minX, y: b.minY },
    { x: b.maxX, y: b.minY },
    { x: b.maxX, y: b.maxY },
    { x: b.minX, y: b.maxY }
  ];
}

export function transformPoly2D(poly, rotZRad, dx, dy) {
  const c = Math.cos(rotZRad);
  const s = Math.sin(rotZRad);
  const pts = new Array(poly.length);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const px = poly[i].x;
    const py = poly[i].y;
    const x = px * c - py * s + dx;
    const y = px * s + py * c + dy;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    pts[i] = { x, y };
  }
  return { pts, minX, maxX, minY, maxY, sizeX: maxX - minX, sizeY: maxY - minY };
}

export function distSqPointToSeg2D(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 1e-12 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const ex = px - (ax + t * dx);
  const ey = py - (ay + t * dy);
  return ex * ex + ey * ey;
}

export function convexPolysOverlapSAT(ptsA, ptsB) {
  const nA = ptsA.length;
  const nB = ptsB.length;
  for (let side = 0; side < 2; side++) {
    const poly = side === 0 ? ptsA : ptsB;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const p0 = poly[i];
      const p1 = poly[(i + 1) % n];
      const ax = -(p1.y - p0.y);
      const ay = p1.x - p0.x;
      if (ax * ax + ay * ay < 1e-12) continue;

      let minA = Infinity, maxA = -Infinity;
      for (let k = 0; k < nA; k++) {
        const pr = ptsA[k].x * ax + ptsA[k].y * ay;
        if (pr < minA) minA = pr;
        if (pr > maxA) maxA = pr;
      }
      let minB = Infinity, maxB = -Infinity;
      for (let k = 0; k < nB; k++) {
        const pr = ptsB[k].x * ax + ptsB[k].y * ay;
        if (pr < minB) minB = pr;
        if (pr > maxB) maxB = pr;
      }
      if (maxA < minB - 1e-7 || maxB < minA - 1e-7) return false;
    }
  }
  return true;
}

export function polysClearByGap2D(pA, pB, gap) {
  if (
    pA.maxX + gap <= pB.minX ||
    pB.maxX + gap <= pA.minX ||
    pA.maxY + gap <= pB.minY ||
    pB.maxY + gap <= pA.minY
  ) {
    return true;
  }
  const ptsA = pA.pts;
  const ptsB = pB.pts;
  if (convexPolysOverlapSAT(ptsA, ptsB)) return false;

  const gapSq = gap * gap - 1e-6;
  const nA = ptsA.length;
  const nB = ptsB.length;
  for (let i = 0; i < nA; i++) {
    const px = ptsA[i].x;
    const py = ptsA[i].y;
    for (let j = 0; j < nB; j++) {
      const a = ptsB[j];
      const b = ptsB[(j + 1) % nB];
      if (distSqPointToSeg2D(px, py, a.x, a.y, b.x, b.y) < gapSq) return false;
    }
  }
  for (let i = 0; i < nB; i++) {
    const px = ptsB[i].x;
    const py = ptsB[i].y;
    for (let j = 0; j < nA; j++) {
      const a = ptsA[j];
      const b = ptsA[(j + 1) % nA];
      if (distSqPointToSeg2D(px, py, a.x, a.y, b.x, b.y) < gapSq) return false;
    }
  }
  return true;
}

// =========================================================================
// Mechanical 2D Profile Generators (all return CCW 2D point arrays in mm)
// =========================================================================

export function makeCircle2D(cx, cy, radius, segments = 48, startAngle = 0) {
  const pts = [];
  const n = Math.max(8, Math.round(segments));
  for (let i = 0; i < n; i++) {
    const a = startAngle + (i / n) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius });
  }
  return pts;
}

/**
 * Creates a CCW D-shaped shaft/bore profile (circle of radius `radius` with a planar flat
 * cut inward by `flatDepth` perpendicular to `flatAngle`, e.g., for positive torque lock on D-shafts).
 */
export function makeDFlatCircle2D(cx, cy, radius, flatDepth = 0, segments = 48, flatAngle = 0) {
  const fd = Math.max(0, Math.min(flatDepth, radius * 0.45));
  if (fd < 0.05) return makeCircle2D(cx, cy, radius, segments, flatAngle);
  const d = radius - fd;
  const alpha = Math.acos(Math.max(-0.99, Math.min(0.99, d / radius)));
  const aStart = flatAngle + alpha;
  const aEnd = flatAngle + Math.PI * 2 - alpha;
  const n = Math.max(12, Math.round(segments));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = aStart + (i / n) * (aEnd - aStart);
    pts.push({ x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius });
  }
  return ensureCCW2D(pts);
}

export function makeRect2D(cx, cy, width, height) {
  const hw = width * 0.5;
  const hh = height * 0.5;
  return [
    { x: cx - hw, y: cy - hh },
    { x: cx + hw, y: cy - hh },
    { x: cx + hw, y: cy + hh },
    { x: cx - hw, y: cy + hh }
  ];
}

export function makeRoundedRect2D(cx, cy, width, height, radius = 4, cornerSegs = 6) {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const r = Math.max(0, Math.min(radius, hw - 0.05, hh - 0.05));
  if (r < 0.05) return makeRect2D(cx, cy, width, height);

  const segs = Math.max(2, Math.round(cornerSegs));
  const corners = [
    { x: cx + hw - r, y: cy - hh + r, a0: -Math.PI * 0.5, a1: 0 },
    { x: cx + hw - r, y: cy + hh - r, a0: 0, a1: Math.PI * 0.5 },
    { x: cx - hw + r, y: cy + hh - r, a0: Math.PI * 0.5, a1: Math.PI },
    { x: cx - hw + r, y: cy - hh + r, a0: Math.PI, a1: Math.PI * 1.5 }
  ];
  const pts = [];
  for (let c = 0; c < 4; c++) {
    const corner = corners[c];
    for (let i = 0; i <= segs; i++) {
      const a = corner.a0 + (i / segs) * (corner.a1 - corner.a0);
      pts.push({
        x: corner.x + Math.cos(a) * r,
        y: corner.y + Math.sin(a) * r
      });
    }
  }
  return ensureCCW2D(pts);
}

/**
 * Creates a stadium / obround slot connecting (x1, y1) to (x2, y2) of given width.
 */
export function makeSlot2D(x1, y1, x2, y2, width, arcSegs = 12) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const r = width * 0.5;
  if (len < 1e-4) return makeCircle2D(x1, y1, r, arcSegs * 2);

  const ang = Math.atan2(dy, dx);
  const pts = [];
  const n = Math.max(4, Math.round(arcSegs));
  // Semicircle around end 2
  for (let i = 0; i <= n; i++) {
    const a = ang - Math.PI * 0.5 + (i / n) * Math.PI;
    pts.push({ x: x2 + Math.cos(a) * r, y: y2 + Math.sin(a) * r });
  }
  // Semicircle around end 1
  for (let i = 0; i <= n; i++) {
    const a = ang + Math.PI * 0.5 + (i / n) * Math.PI;
    pts.push({ x: x1 + Math.cos(a) * r, y: y1 + Math.sin(a) * r });
  }
  return ensureCCW2D(pts);
}

/**
 * Regular hexagon for metric hex nut traps (specified by across-flats distance).
 */
export function makeHex2D(cx, cy, acrossFlats, rotRad = 0) {
  const circumR = acrossFlats / Math.sqrt(3);
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const a = rotRad + (i / 6) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(a) * circumR, y: cy + Math.sin(a) * circumR });
  }
  return ensureCCW2D(pts);
}

/**
 * Generates a closed 2D toothed pulley / knurled profile (used for knurled knobs & generic gears).
 */
export function makeToothedRing2D(cx, cy, teeth, outerRadius, rootRadius, toothFillRatio = 0.52) {
  const pts = [];
  const n = Math.max(6, Math.round(teeth));
  const step = (Math.PI * 2) / n;
  const halfTooth = step * toothFillRatio * 0.5;
  const flank = step * 0.11;

  for (let i = 0; i < n; i++) {
    const aMid = i * step;
    const a0 = aMid - halfTooth - flank;
    const a1 = aMid - halfTooth + flank * 0.4;
    const a2 = aMid + halfTooth - flank * 0.4;
    const a3 = aMid + halfTooth + flank;
    pts.push({ x: cx + Math.cos(a0) * rootRadius, y: cy + Math.sin(a0) * rootRadius });
    pts.push({ x: cx + Math.cos(a1) * outerRadius, y: cy + Math.sin(a1) * outerRadius });
    pts.push({ x: cx + Math.cos(a2) * outerRadius, y: cy + Math.sin(a2) * outerRadius });
    pts.push({ x: cx + Math.cos(a3) * rootRadius, y: cy + Math.sin(a3) * rootRadius });
  }
  return ensureCCW2D(pts);
}

/**
 * Generates a closed 2D Gates PowerGrip 2GT (GT2) curvilinear timing-pulley contour (CCW).
 *
 * Uses the standard 3-arc GT2 2mm pulley groove geometry (scaled by pitch/2):
 *   - Pitch Line Differential (PLD) = 0.254 mm  ->  nominal OD = (N * p / pi) - 2 * 0.254
 *   - Groove bottom arc R3 = 0.555 mm, flank arc R2 = 1.000 mm (offset 0.400 mm),
 *     outer entry fillet R1 = 0.150 mm, nominal depth = 0.750 mm.
 *
 * Positive `toothClearance` offsets the entire pulley tooth/groove surface inward along its
 * local normal (widening & deepening grooves and trimming tip OD by `toothClearance`) to
 * compensate for FDM 3D-printer outer-wall expansion so standard GT2 belts seat fully at
 * their true pitch circle with light tension and zero tooth climbing.
 */
export function makeGt2PulleyRing2D(cx, cy, teeth, pitch = 2.0, opts = {}) {
  const n = Math.max(8, Math.round(teeth));
  const scale = pitch / 2.0;
  const pld = (opts.pld !== undefined ? opts.pld : 0.254) * scale;
  const toothDepth = (opts.toothDepth !== undefined ? opts.toothDepth : 0.75) * scale;
  const c = Math.max(-0.06 * scale, Math.min(0.22 * scale, opts.toothClearance || 0));

  const pitchR = (n * pitch) / (Math.PI * 2);
  const outerR = Math.max(2.0, pitchR - pld - c);

  // Exact Gates 2GT groove arcs in local (x = tangent from groove center, y = radial from nominal OD)
  const rBottomNom = 0.555 * scale;
  const rFlankNom = 1.000 * scale;
  const rFilletNom = 0.150 * scale;
  const flankOffX = 0.400 * scale;

  const r3 = rBottomNom + c;
  const r2 = rFlankNom + c;
  const r1 = Math.max(0.04 * scale, rFilletNom - c);

  const yTop = -c;
  const yC3 = -toothDepth + rBottomNom;
  const dy23 = Math.sqrt(Math.max(0, (r2 - r3) * (r2 - r3) - flankOffX * flankOffX));
  const yC2 = yC3 + dy23;
  const yC1 = yTop - r1;
  const dist12 = r2 + r1;
  const dy12 = yC1 - yC2;
  const dx12 = Math.sqrt(Math.max(1e-6, dist12 * dist12 - dy12 * dy12));

  // Clamp entry half-width safely below adjacent tooth groove on very small pulleys
  const maxHalfW = outerR * Math.sin(Math.PI / n) - 0.10 * scale;
  const xC1 = Math.min(-flankOffX + dx12, maxHalfW);

  // Build right half of one groove (x >= 0, from bottom x=0 out to top entry x=xC1)
  const ang32 = Math.atan2(-dy23, flankOffX);
  const ang21 = Math.atan2(yC1 - yC2, xC1 - (-flankOffX));
  const halfProfile = [];

  // 1. Bottom arc (from -PI/2 to ang32, 3 samples including bottom)
  for (let k = 0; k <= 2; k++) {
    const a = -Math.PI * 0.5 + (k / 2) * (ang32 - (-Math.PI * 0.5));
    halfProfile.push({ x: Math.cos(a) * r3, y: yC3 + Math.sin(a) * r3 });
  }
  // 2. Flank arc (from ang32 to ang21, 2 additional samples)
  for (let k = 1; k <= 2; k++) {
    const a = ang32 + (k / 2) * (ang21 - ang32);
    halfProfile.push({ x: -flankOffX + Math.cos(a) * r2, y: yC2 + Math.sin(a) * r2 });
  }
  // 3. Top entry fillet arc (from ang21 + PI CW to PI/2, 2 additional samples)
  const aFilStart = ang21 + Math.PI;
  const aFilEnd = Math.PI * 0.5;
  for (let k = 1; k <= 2; k++) {
    const a = aFilStart + (k / 2) * (aFilEnd - aFilStart);
    halfProfile.push({ x: xC1 + Math.cos(a) * r1, y: yC1 + Math.sin(a) * r1 });
  }

  // Full symmetric groove profile from -xC1 (left entry) -> bottom -> +xC1 (right entry)
  const fullGroove = [];
  for (let k = halfProfile.length - 1; k >= 1; k--) {
    fullGroove.push({ x: -halfProfile[k].x, dy: halfProfile[k].y - yTop });
  }
  for (let k = 0; k < halfProfile.length; k++) {
    fullGroove.push({ x: halfProfile[k].x, dy: halfProfile[k].y - yTop });
  }

  // Anchor groove chord onto exact outerR circle so tooth tips form a clean outer cylinder
  const rChord = Math.sqrt(Math.max(1e-4, outerR * outerR - xC1 * xC1));
  const step = (Math.PI * 2) / n;
  const pts = [];

  for (let i = 0; i < n; i++) {
    const aG = i * step;
    const ca = Math.cos(aG);
    const sa = Math.sin(aG);
    // Radial unit vector (ca, sa), CCW tangent unit vector (-sa, ca)
    for (let k = 0; k < fullGroove.length; k++) {
      const gp = fullGroove[k];
      const rad = rChord + gp.dy;
      const px = rad * ca - gp.x * sa;
      const py = rad * sa + gp.x * ca;
      pts.push({ x: cx + px, y: cy + py });
    }
  }

  return ensureCCW2D(cleanPoly2D(pts, 1e-4));
}

/**
 * Translates and optionally rotates a 2D polygon around the origin.
 */
export function offsetPoly2D(poly, dx = 0, dy = 0, rotRad = 0) {
  const c = Math.cos(rotRad);
  const s = Math.sin(rotRad);
  return poly.map(p => ({
    x: p.x * c - p.y * s + dx,
    y: p.x * s + p.y * c + dy
  }));
}

/**
 * Deduplicates consecutive near-coincident points in a closed 2D polygon.
 */
export function cleanPoly2D(poly, eps = 1e-4) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i];
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(cur.x - prev.x, cur.y - prev.y) > eps) {
      out.push({ x: cur.x, y: cur.y });
    }
  }
  if (
    out.length >= 2 &&
    Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) <= eps
  ) {
    out.pop();
  }
  return out;
}
