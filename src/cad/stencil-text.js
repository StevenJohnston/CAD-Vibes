/**
 * Zero-Island Stencil Text Polygon Generator & Engraved Recess Helpers (mm).
 * Project-agnostic CAD engine — zero domain-specific imports.
 * Ported & extended from peaceful-pascal/index.html (L7699-L7892).
 */

import { ensureCCW2D, minSignedEdgeDist2D, distSqPointToSeg2D, rectsClear2D } from './geom2d.js';

function getCharWidth(ch, charW, stroke) {
  const t = stroke;
  if (ch === '.' || ch === ':') return t;
  if (ch === '-' || ch === '=') return Math.max(t * 1.9, charW * 0.55);
  if (ch === '1' || ch === 'I') return Math.max(t * 1.8, charW * 0.55);
  if (ch === '/') return Math.max(t * 2.1, charW * 0.65);
  if (ch === '*') return Math.max(t * 2.1, charW * 0.70);
  if (ch === '_') return Math.max(t * 2.0, charW * 0.75);
  if (ch === ' ') return charW * 0.45;
  return charW;
}

/**
 * Measures exact [width, height] of a stencil text string before generating loops.
 */
export function measureStencilTextBox(text, charW, charH, stroke, charGap) {
  const str = String(text).toUpperCase();
  let totalW = 0;
  for (let i = 0; i < str.length; i++) {
    const w = getCharWidth(str[i], charW, stroke);
    totalW += w + (i > 0 ? charGap : 0);
  }
  return { width: totalW, height: charH };
}

/**
 * Generates single-loop stencil polygon arrays (zero inner islands) centered around (cx, cy).
 * Supports digits 0-9, uppercase A-Z (mechanical label set), '-', '.', '+', ' ',
 * with optional rotation and X-mirroring (for bed Z=0 faces).
 */
export function buildStencilTextLoops(text, cx, cy, charW, charH, stroke, charGap, rotRad = 0, mirrorX = false) {
  const str = String(text).toUpperCase();
  const t = stroke;
  const h = charH;
  const yB1 = t;
  const yM0 = 0.5 * (h - t);
  const yM1 = 0.5 * (h + t);
  const yT0 = h - t;

  const widths = [];
  for (let i = 0; i < str.length; i++) {
    widths.push(getCharWidth(str[i], charW, t));
  }
  const totalW = widths.reduce((a, b) => a + b, 0) + charGap * Math.max(0, str.length - 1);
  let xCursor = -totalW * 0.5;
  const y0 = -h * 0.5;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);
  const loops = [];

  const pushPoly = (rawPts) => {
    const transformed = rawPts.map(([px, py]) => {
      let lx = xCursor + px;
      const ly = y0 + py;
      if (mirrorX) lx = -lx;
      return {
        x: cx + lx * cosR - ly * sinR,
        y: cy + lx * sinR + ly * cosR
      };
    });
    const ccw = ensureCCW2D(transformed);
    if (ccw && ccw.length >= 3) loops.push(ccw);
  };

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    const w = widths[i];
    const slit = Math.min(
      Math.max(0.45, t * 0.85),
      Math.max(0.06, Math.min(w - 2 * t - 0.06, Math.max(0.18, w - 2 * t - 0.14)))
    );
    const xGapL = 0.5 * (w - slit);
    const xGapR = 0.5 * (w + slit);
    const xMidL = 0.5 * (w - t);
    const xMidR = 0.5 * (w + t);

    if (ch === '0' || ch === 'O') {
      pushPoly([[0, 0], [xGapL, 0], [xGapL, yB1], [t, yB1], [t, yT0], [xGapL, yT0], [xGapL, h], [0, h]]);
      pushPoly([[xGapR, 0], [w, 0], [w, h], [xGapR, h], [xGapR, yT0], [w - t, yT0], [w - t, yB1], [xGapR, yB1]]);
    } else if (ch === '1') {
      const x1 = Math.min(w, w * 0.68 + t * 0.5);
      const x0 = x1 - t;
      pushPoly([[x0, 0], [x1, 0], [x1, h], [0, h], [0, yT0], [x0, yT0]]);
    } else if (ch === '2') {
      pushPoly([[0, 0], [w, 0], [w, yB1], [t, yB1], [t, yM0], [w, yM0], [w, h], [0, h], [0, yT0], [w - t, yT0], [w - t, yM1], [0, yM1]]);
    } else if (ch === '3') {
      pushPoly([[0, 0], [w, 0], [w, h], [0, h], [0, yT0], [w - t, yT0], [w - t, yM1], [0, yM1], [0, yM0], [w - t, yM0], [w - t, yB1], [0, yB1]]);
    } else if (ch === '4') {
      pushPoly([[w - t, 0], [w, 0], [w, h], [w - t, h], [w - t, yM1], [t, yM1], [t, h], [0, h], [0, yM0], [w - t, yM0]]);
    } else if (ch === '5' || ch === 'S') {
      pushPoly([[0, 0], [w, 0], [w, yM1], [t, yM1], [t, yT0], [w, yT0], [w, h], [0, h], [0, yM0], [w - t, yM0], [w - t, yB1], [0, yB1]]);
    } else if (ch === '6') {
      const xSlit = t + slit;
      pushPoly([[0, 0], [w, 0], [w, yM1], [xSlit, yM1], [xSlit, yM0], [w - t, yM0], [w - t, yB1], [t, yB1], [t, yT0], [w, yT0], [w, h], [0, h]]);
    } else if (ch === '7') {
      pushPoly([[w - t, 0], [w, 0], [w, h], [0, h], [0, yT0], [w - t, yT0]]);
    } else if (ch === '8' || ch === 'B') {
      pushPoly([[0, 0], [xGapL, 0], [xGapL, yB1], [t, yB1], [t, yM0], [xGapL, yM0], [xGapL, yM1], [t, yM1], [t, yT0], [xGapL, yT0], [xGapL, h], [0, h]]);
      pushPoly([[xGapR, 0], [w, 0], [w, h], [xGapR, h], [xGapR, yT0], [w - t, yT0], [w - t, yM1], [xGapR, yM1], [xGapR, yM0], [w - t, yM0], [w - t, yB1], [xGapR, yB1]]);
    } else if (ch === '9') {
      const xSlitR = w - t - slit;
      pushPoly([[0, 0], [w, 0], [w, h], [0, h], [0, yM0], [xSlitR, yM0], [xSlitR, yM1], [t, yM1], [t, yT0], [w - t, yT0], [w - t, yB1], [0, yB1]]);
    } else if (ch === 'A') {
      pushPoly([[0, 0], [t, 0], [t, yM0], [xGapL, yM0], [xGapL, yM1], [t, yM1], [t, yT0], [xGapL, yT0], [xGapL, h], [0, h]]);
      pushPoly([[w - t, 0], [w, 0], [w, h], [xGapR, h], [xGapR, yT0], [w - t, yT0], [w - t, yM1], [xGapR, yM1], [xGapR, yM0], [w - t, yM0]]);
    } else if (ch === 'C') {
      pushPoly([[0, 0], [w, 0], [w, yB1], [t, yB1], [t, yT0], [w, yT0], [w, h], [0, h]]);
    } else if (ch === 'D') {
      pushPoly([[0, 0], [xGapL, 0], [xGapL, yB1], [t, yB1], [t, yT0], [xGapL, yT0], [xGapL, h], [0, h]]);
      pushPoly([[xGapR, 0], [w - t * 0.5, 0], [w, t], [w, h - t], [w - t * 0.5, h], [xGapR, h], [xGapR, yT0], [w - t, yT0], [w - t, yB1], [xGapR, yB1]]);
    } else if (ch === 'E') {
      pushPoly([[0, 0], [w, 0], [w, yB1], [t, yB1], [t, yM0], [w - t * 0.3, yM0], [w - t * 0.3, yM1], [t, yM1], [t, yT0], [w, yT0], [w, h], [0, h]]);
    } else if (ch === 'F') {
      pushPoly([[0, 0], [t, 0], [t, yM0], [w - t * 0.3, yM0], [w - t * 0.3, yM1], [t, yM1], [t, yT0], [w, yT0], [w, h], [0, h]]);
    } else if (ch === 'G') {
      const gInnerL = Math.max(t + 0.08, xMidL);
      if (gInnerL < w - t - 0.04) {
        pushPoly([[0, 0], [w, 0], [w, yM1], [gInnerL, yM1], [gInnerL, yM0], [w - t, yM0], [w - t, yB1], [t, yB1], [t, yT0], [w, yT0], [w, h], [0, h]]);
      } else {
        pushPoly([[0, 0], [w, 0], [w, yM1], [w - t, yM1], [w - t, yB1], [t, yB1], [t, yT0], [w, yT0], [w, h], [0, h]]);
      }
    } else if (ch === 'H') {
      pushPoly([[0, 0], [t, 0], [t, yM0], [w - t, yM0], [w - t, 0], [w, 0], [w, h], [w - t, h], [w - t, yM1], [t, yM1], [t, h], [0, h]]);
    } else if (ch === 'I') {
      pushPoly([[xMidL, 0], [xMidR, 0], [xMidR, h], [xMidL, h]]);
    } else if (ch === 'J') {
      pushPoly([[0, 0], [w, 0], [w, h], [w - t, h], [w - t, yB1], [t, yB1], [t, yM0], [0, yM0]]);
    } else if (ch === 'K') {
      const xJoin = Math.min(w - t * 0.65, t * 1.3);
      pushPoly([[0, 0], [t, 0], [t, yM0], [w - t, 0], [w, 0], [w, t], [xJoin, 0.5 * h], [w, h - t], [w, h], [w - t, h], [t, yM1], [t, h], [0, h]]);
    } else if (ch === 'L') {
      pushPoly([[0, 0], [w, 0], [w, yB1], [t, yB1], [t, h], [0, h]]);
    } else if (ch === 'M') {
      const mMidHalf = Math.min(t * 0.5, (0.5 * w - t) * 0.55);
      if (mMidHalf >= 0.05) {
        const mL = 0.5 * w - mMidHalf;
        const mR = 0.5 * w + mMidHalf;
        pushPoly([[0, 0], [t, 0], [t, yT0], [mL, yT0], [mL, yM0], [mR, yM0], [mR, yT0], [w - t, yT0], [w - t, 0], [w, 0], [w, h], [0, h]]);
      } else {
        pushPoly([[0, 0], [t, 0], [t, yT0], [w - t, yT0], [w - t, 0], [w, 0], [w, h], [0, h]]);
      }
    } else if (ch === 'N') {
      pushPoly([[0, 0], [t, 0], [t, yT0], [w - t, yT0], [w - t, 0], [w, 0], [w, h], [0, h]]);
    } else if (ch === 'P') {
      // Zero-island P: vertical slit separates upper loop without floating interior
      pushPoly([[0, 0], [t, 0], [t, yT0], [xGapL, yT0], [xGapL, h], [0, h]]);
      pushPoly([[xGapR, yM0], [w, yM0], [w, h], [xGapR, h], [xGapR, yT0], [w - t, yT0], [w - t, yM1], [xGapR, yM1]]);
    } else if (ch === 'Q') {
      const yQBot = Math.min(t * 0.65, yM0 * 0.45);
      const yQIn = Math.min(yQBot + t, yM0);
      const xTailL = Math.max(xGapR + 0.08, w - t);
      pushPoly([[0, yQBot], [xGapL, yQBot], [xGapL, yQIn], [t, yQIn], [t, yT0], [xGapL, yT0], [xGapL, h], [0, h]]);
      if (xTailL < w - 0.05) {
        pushPoly([[xGapR, yQBot], [xTailL, yQBot], [xTailL, 0], [w, 0], [w, h], [xGapR, h], [xGapR, yT0], [w - t, yT0], [w - t, yQIn], [xGapR, yQIn]]);
      } else {
        pushPoly([[xGapR, 0], [w, 0], [w, h], [xGapR, h], [xGapR, yT0], [w - t, yT0], [w - t, yQIn], [xGapR, yQIn]]);
      }
    } else if (ch === 'R') {
      const yRBowl = yM1 + Math.min(slit * 0.5, Math.max(0.08, (yT0 - yM1) * 0.45));
      pushPoly([[0, 0], [t, 0], [t, yT0], [xGapL, yT0], [xGapL, h], [0, h]]);
      pushPoly([[w - t, 0], [w, 0], [w, yM1], [xGapR, yM1], [xGapR, yM0], [w - t, yM0]]);
      if (yRBowl < yT0 - 0.05) {
        pushPoly([[w - t, yRBowl], [w, yRBowl], [w, h], [xGapR, h], [xGapR, yT0], [w - t, yT0]]);
      } else {
        pushPoly([[xGapR, yT0], [w, yT0], [w, h], [xGapR, h]]);
      }
    } else if (ch === 'T') {
      pushPoly([[xMidL, 0], [xMidR, 0], [xMidR, yT0], [w, yT0], [w, h], [0, h], [0, yT0], [xMidL, yT0]]);
    } else if (ch === 'U') {
      pushPoly([[0, 0], [w, 0], [w, h], [w - t, h], [w - t, yB1], [t, yB1], [t, h], [0, h]]);
    } else if (ch === 'V') {
      pushPoly([[xMidL, 0], [xMidR, 0], [w, h], [w - t, h], [0.5 * w, yB1], [t, h], [0, h]]);
    } else if (ch === 'W') {
      const wMidHalf = Math.min(t * 0.5, (0.5 * w - t) * 0.55);
      if (wMidHalf >= 0.05) {
        const wL = 0.5 * w - wMidHalf;
        const wR = 0.5 * w + wMidHalf;
        pushPoly([[0, 0], [w, 0], [w, h], [w - t, h], [w - t, yB1], [wR, yB1], [wR, yM1], [wL, yM1], [wL, yB1], [t, yB1], [t, h], [0, h]]);
      } else {
        pushPoly([[0, 0], [w, 0], [w, h], [w - t, h], [w - t, yB1], [t, yB1], [t, h], [0, h]]);
      }
    } else if (ch === 'X') {
      pushPoly([[0, 0], [t, 0], [xMidL, yM0], [xMidR, yM0], [w - t, 0], [w, 0], [w, t], [xMidR + t * 0.25, 0.5 * h], [w, h - t], [w, h], [w - t, h], [xMidR, yM1], [xMidL, yM1], [t, h], [0, h], [0, h - t], [xMidL - t * 0.25, 0.5 * h], [0, t]]);
    } else if (ch === 'Y') {
      pushPoly([[xMidL, 0], [xMidR, 0], [xMidR, yM0], [w, yM0], [w, h], [w - t, h], [w - t, yM1], [t, yM1], [t, h], [0, h], [0, yM0], [xMidL, yM0]]);
    } else if (ch === 'Z') {
      const zOff = Math.min(t * 1.25, w * 0.42);
      pushPoly([[0, 0], [w, 0], [w, yB1], [zOff, yB1], [w, yT0], [w, h], [0, h], [0, yT0], [w - zOff, yT0], [0, yB1]]);
    } else if (ch === '-') {
      pushPoly([[0, yM0], [w, yM0], [w, yM1], [0, yM1]]);
    } else if (ch === '+') {
      pushPoly([[xMidL, 0], [xMidR, 0], [xMidR, yM0], [w, yM0], [w, yM1], [xMidR, yM1], [xMidR, h], [xMidL, h], [xMidL, yM1], [0, yM1], [0, yM0], [xMidL, yM0]]);
    } else if (ch === '.') {
      pushPoly([[0, 0], [w, 0], [w, t], [0, t]]);
    } else if (ch === ':') {
      const yDot1 = Math.min(yM0 - t, Math.max(0.1, h * 0.16));
      const yDot2 = Math.max(yM1, Math.min(h - t - 0.1, h * 0.84 - t));
      pushPoly([[0, yDot1], [w, yDot1], [w, yDot1 + t], [0, yDot1 + t]]);
      pushPoly([[0, yDot2], [w, yDot2], [w, yDot2 + t], [0, yDot2 + t]]);
    } else if (ch === '=') {
      const barT = Math.min(t * 0.9, h * 0.22);
      const y1 = Math.max(barT * 0.5, yM0 - barT * 0.9);
      const y2 = Math.min(h - barT * 1.5, yM1 - barT * 0.1);
      pushPoly([[0, y1], [w, y1], [w, y1 + barT], [0, y1 + barT]]);
      pushPoly([[0, y2], [w, y2], [w, y2 + barT], [0, y2 + barT]]);
    } else if (ch === '/') {
      const slW = Math.min(t, w * 0.48);
      pushPoly([[0, 0], [slW, 0], [w, h], [w - slW, h]]);
    } else if (ch === '_') {
      pushPoly([[0, 0], [w, 0], [w, t], [0, t]]);
    } else if (ch === '*') {
      const arm = Math.min(w * 0.48, h * 0.28);
      const hb = Math.min(t * 0.45, arm * 0.55);
      const mx = w * 0.5;
      const my = Math.min(h - arm - 0.05, Math.max(arm + 0.05, h * 0.66));
      pushPoly([
        [mx - hb, my - arm], [mx + hb, my - arm], [mx + hb, my - hb],
        [mx + arm, my - hb], [mx + arm, my + hb], [mx + hb, my + hb],
        [mx + hb, my + arm], [mx - hb, my + arm], [mx - hb, my + hb],
        [mx - arm, my + hb], [mx - arm, my - hb], [mx - hb, my - hb]
      ]);
    }
    xCursor += w + charGap;
  }
  return loops;
}

export function minDistToSimplePoly2D(pt, polyCCW) {
  let inside = false;
  let minDistSq = Infinity;
  const n = polyCCW.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = polyCCW[i].x, yi = polyCCW[i].y;
    const xj = polyCCW[j].x, yj = polyCCW[j].y;
    if (((yi > pt.y) !== (yj > pt.y)) && (pt.x < (xj - xi) * (pt.y - yi) / (yj - yi) + xi)) {
      inside = !inside;
    }
    const d2 = distSqPointToSeg2D(pt.x, pt.y, xi, yi, xj, yj);
    if (d2 < minDistSq) minDistSq = d2;
  }
  const d = Math.sqrt(minDistSq);
  return inside ? d : -d;
}

/**
 * Checks whether a polygon loop set lies strictly inside outerPoly (by >= outerMargin)
 * and strictly outside all holePolys / avoidRects.
 */
export function textLoopsFitSafely(
  loops,
  outerPoly,
  outerMargin,
  holePolys = [],
  holeMargin = 0.45,
  avoidRects = [],
  rectGap = 0.50,
  isOuterNonConvex = false,
  rotRad = 0
) {
  if (!loops || loops.length === 0 || !outerPoly) return false;
  const outerMarginSq = outerMargin * outerMargin;
  const outerDist = isOuterNonConvex
    ? (p) => minDistToSimplePoly2D(p, outerPoly)
    : (p) => minSignedEdgeDist2D(p, outerPoly);
  const rLx = Math.cos(rotRad), rLy = Math.sin(rotRad);
  const rWx = -rLy, rWy = rLx;
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  let ptCnt = 0;

  for (let li = 0; li < loops.length; li++) {
    const lp = loops[li];
    const n = lp.length;
    for (let i = 0; i < n; i++) {
      const A = lp[i];
      const B = lp[(i + 1) % n];
      const u = A.x * rLx + A.y * rLy;
      const v = A.x * rWx + A.y * rWy;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
      ptCnt++;

      const segLen = Math.hypot(B.x - A.x, B.y - A.y);
      const steps = isOuterNonConvex ? Math.max(2, Math.ceil(segLen / 0.30)) : 2;
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const pt = s === 0 ? A : { x: A.x + t * (B.x - A.x), y: A.y + t * (B.y - A.y) };
        if (outerDist(pt) < outerMargin) return false;
        for (let hi = 0; hi < holePolys.length; hi++) {
          const hp = holePolys[hi];
          if (!hp) continue;
          if (minSignedEdgeDist2D(pt, hp) > -holeMargin) return false;
        }
      }
      if (isOuterNonConvex) {
        for (let oi = 0; oi < outerPoly.length; oi++) {
          const V = outerPoly[oi];
          if (distSqPointToSeg2D(V.x, V.y, A.x, A.y, B.x, B.y) < outerMarginSq) return false;
        }
      }
    }
  }
  if (avoidRects && avoidRects.length > 0 && ptCnt > 0) {
    const uMid = 0.5 * (minU + maxU);
    const vMid = 0.5 * (minV + maxV);
    const tRect = {
      cx: uMid * rLx + vMid * rWx,
      cy: uMid * rLy + vMid * rWy,
      lx: rLx, ly: rLy,
      wx: rWx, wy: rWy,
      cavLen: maxU - minU,
      cavW: maxV - minV
    };
    for (let si = 0; si < avoidRects.length; si++) {
      if (!rectsClear2D(tRect, avoidRects[si], rectGap)) return false;
    }
  }
  return true;
}

/**
 * Adds watertight engraved stencil pockets into a top or bottom flat face of a ManifoldMeshBuilder.
 * Caller must include `loops` as holes on the surface cap at `zSurface`, then invoke this
 * helper to emit the recess walls and inner pocket floor/ceiling.
 */
export function addEngravedStencilPockets(mb, loops, zSurface, depth, isTopFace = true) {
  if (!loops || loops.length === 0 || depth <= 1e-4) return;
  for (let i = 0; i < loops.length; i++) {
    const lp = ensureCCW2D(loops[i]);
    if (!lp || lp.length < 3) continue;
    if (isTopFace) {
      const zFloor = zSurface - depth;
      mb.addWallLoop(lp, zFloor, zSurface, true);
      mb.addTriangulatedZ(lp, [], zFloor, true);
    } else {
      const zCeil = zSurface + depth;
      mb.addWallLoop(lp, zSurface, zCeil, true);
      mb.addTriangulatedZ(lp, [], zCeil, false);
    }
  }
}
