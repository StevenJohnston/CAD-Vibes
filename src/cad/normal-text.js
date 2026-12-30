/**
 * Normal (Non-Split) Geometric Sans-Serif Typography Engine for 3D CAD Engraving (mm).
 *
 * Unlike stencil fonts (which split O/A/B/D/P/R/0/4/6/8/9 into disconnected chunks),
 * each glyph here is represented as true solid typography:
 *   { outer: Point2D[], holes: Point2D[][] }
 * When engraved into a solid plate face, interior counters (islands) remain standing
 * flush with the plate surface, yielding crisp, effortless-to-read normal text with
 * 100% watertight manifold geometry.
 */

import { ensureCCW2D } from './geom2d.js';

function dedupPoly(pts, eps = 1e-4) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const prev = out.length > 0 ? out[out.length - 1] : null;
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > eps) {
      out.push({ x: p.x, y: p.y });
    }
  }
  while (out.length > 1 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) <= eps) {
    out.pop();
  }
  return out;
}

function pushArc(pts, cx, cy, r, a0, a1, segs = 3) {
  if (r <= 1e-4) {
    pts.push({ x: cx, y: cy });
    return;
  }
  for (let i = 0; i <= segs; i++) {
    const a = a0 + (i / segs) * (a1 - a0);
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
}

function roundedRectCCW(x0, y0, x1, y1, rTL, rTR, rBR, rBL, segs = 3) {
  const maxR = Math.max(0, Math.min((x1 - x0) * 0.48, (y1 - y0) * 0.48));
  const tl = Math.min(Math.max(0, rTL), maxR);
  const tr = Math.min(Math.max(0, rTR), maxR);
  const br = Math.min(Math.max(0, rBR), maxR);
  const bl = Math.min(Math.max(0, rBL), maxR);
  const pts = [];
  // Bottom-right arc
  if (br > 1e-4) pushArc(pts, x1 - br, y0 + br, br, -Math.PI * 0.5, 0, segs);
  else pts.push({ x: x1, y: y0 });
  // Top-right arc
  if (tr > 1e-4) pushArc(pts, x1 - tr, y1 - tr, tr, 0, Math.PI * 0.5, segs);
  else pts.push({ x: x1, y: y1 });
  // Top-left arc
  if (tl > 1e-4) pushArc(pts, x0 + tl, y1 - tl, tl, Math.PI * 0.5, Math.PI, segs);
  else pts.push({ x: x0, y: y1 });
  // Bottom-left arc
  if (bl > 1e-4) pushArc(pts, x0 + bl, y0 + bl, bl, Math.PI, Math.PI * 1.5, segs);
  else pts.push({ x: x0, y: y0 });
  return dedupPoly(pts);
}

function getNormalCharWidth(ch, charW, stroke) {
  const t = stroke;
  if (ch === '.' || ch === ':' || ch === ',' || ch === '!') return Math.max(t * 1.05, charW * 0.28);
  if (ch === 'I') return Math.max(t * 1.25, charW * 0.36);
  if (ch === '1') return Math.max(t * 1.85, charW * 0.62);
  if (ch === '-') return Math.max(t * 1.80, charW * 0.55);
  if (ch === '=' || ch === '+') return Math.max(t * 2.30, charW * 0.78);
  if (ch === '/') return Math.max(t * 1.90, charW * 0.62);
  if (ch === 'L' || ch === 'J' || ch === 'F' || ch === 'E') return charW * 0.88;
  if (ch === 'M' || ch === 'W') return charW * 1.14;
  if (ch === ' ') return charW * 0.46;
  return charW;
}

/**
 * Measures exact [width, height] of a normal-text string before generating shapes.
 */
export function measureNormalTextBox(text, charW, charH, stroke, charGap) {
  const str = String(text).toUpperCase();
  let totalW = 0;
  for (let i = 0; i < str.length; i++) {
    const w = getNormalCharWidth(str[i], charW, stroke);
    totalW += w + (i > 0 ? charGap : 0);
  }
  return { width: totalW, height: charH };
}

function buildDigit6Raw(w, h, t) {
  const yBowlTop = h * 0.56;
  const rOut = Math.min(w * 0.42, yBowlTop * 0.46);
  const rTopL = Math.min(w * 0.44, (h - yBowlTop) * 0.85);
  const xHookR = w * 0.94;
  const outer = [];

  // Bottom-right arc -> bowl top-right arc
  pushArc(outer, w - rOut, rOut, rOut, -Math.PI * 0.5, 0, 3);
  pushArc(outer, w - rOut, yBowlTop - rOut, rOut, 0, Math.PI * 0.5, 3);
  // Step onto inner stem above bowl
  outer.push({ x: t, y: yBowlTop });
  // Inner curve up to underside of top hook
  const rTopIn = Math.max(0.12, rTopL - t * 0.85);
  pushArc(outer, t + rTopIn, h - t - rTopIn, rTopIn, Math.PI, Math.PI * 0.5, 3);
  outer.push({ x: xHookR, y: h - t });
  outer.push({ x: xHookR, y: h });
  // Outer top-left curve down to bottom-left arc
  pushArc(outer, rTopL, h - rTopL, rTopL, Math.PI * 0.5, Math.PI, 3);
  pushArc(outer, rOut, rOut, rOut, Math.PI, Math.PI * 1.5, 3);

  const rIn = Math.max(0.12, rOut - t * 0.85);
  const hole = roundedRectCCW(t, t, w - t, yBowlTop - t, rIn, rIn, rIn, rIn, 3);
  return { outer: dedupPoly(outer), holes: [hole] };
}

function rotateGlyph180(glyph, w, h) {
  const rotPts = (pts) => pts.map(p => ({ x: w - p.x, y: h - p.y }));
  return {
    outer: rotPts(glyph.outer),
    holes: glyph.holes.map(rotPts)
  };
}

/**
 * Builds local [0..w] × [0..h] glyph shape(s) `{ outer, holes }` for a single character.
 */
function buildGlyphRaw(ch, w, h, t) {
  const yB1 = t;
  const yT0 = h - t;
  const yM0 = 0.5 * (h - t);
  const yM1 = 0.5 * (h + t);
  const xMidL = 0.5 * (w - t);
  const xMidR = 0.5 * (w + t);
  const pts = (arr) => arr.map(([x, y]) => ({ x, y }));

  if (ch === 'O' || ch === '0') {
    const rOut = Math.min(w * 0.44, h * 0.34);
    const rIn = Math.max(0.12, rOut - t * 0.85);
    return [{
      outer: roundedRectCCW(0, 0, w, h, rOut, rOut, rOut, rOut, 4),
      holes: [roundedRectCCW(t, t, w - t, h - t, rIn, rIn, rIn, rIn, 4)]
    }];
  }

  if (ch === 'Q') {
    const rOut = Math.min(w * 0.44, h * 0.34);
    const rIn = Math.max(0.12, rOut - t * 0.85);
    const yTail = Math.max(t * 0.35, rOut * 0.35);
    const outer = [];
    // Bottom edge up to tail start, external crisp Q tail at bottom-right
    outer.push({ x: rOut, y: 0 });
    outer.push({ x: w - rOut * 0.85, y: 0 });
    outer.push({ x: w, y: -t * 0.25 });
    outer.push({ x: w + t * 0.22, y: t * 0.35 });
    outer.push({ x: w - rOut * 0.15, y: yTail + t * 0.55 });
    pushArc(outer, w - rOut, h - rOut, rOut, 0, Math.PI * 0.5, 4);
    pushArc(outer, rOut, h - rOut, rOut, Math.PI * 0.5, Math.PI, 4);
    pushArc(outer, rOut, rOut, rOut, Math.PI, Math.PI * 1.5, 4);
    return [{
      outer: dedupPoly(outer),
      holes: [roundedRectCCW(t, t, w - t, h - t, rIn, rIn, rIn, rIn, 4)]
    }];
  }

  if (ch === 'D') {
    const rOut = Math.min(w * 0.54, h * 0.44);
    const rIn = Math.max(0.12, rOut - t * 0.85);
    return [{
      outer: roundedRectCCW(0, 0, w, h, 0, rOut, rOut, 0, 4),
      holes: [roundedRectCCW(t, t, w - t, h - t, 0, rIn, rIn, 0, 4)]
    }];
  }

  if (ch === 'P') {
    const yBowlBot = h * 0.42;
    const rOut = Math.min(w * 0.44, (h - yBowlBot) * 0.46);
    const rIn = Math.max(0.12, rOut - t * 0.85);
    const outer = [
      { x: 0, y: 0 },
      { x: t, y: 0 },
      { x: t, y: yBowlBot }
    ];
    pushArc(outer, w - rOut, yBowlBot + rOut, rOut, -Math.PI * 0.5, 0, 3);
    pushArc(outer, w - rOut, h - rOut, rOut, 0, Math.PI * 0.5, 3);
    outer.push({ x: 0, y: h });
    const hole = roundedRectCCW(t, yBowlBot + t, w - t, h - t, 0, rIn, rIn, 0, 3);
    return [{ outer: dedupPoly(outer), holes: [hole] }];
  }

  if (ch === 'R') {
    const yBowlBot = h * 0.42;
    const rOut = Math.min(w * 0.44, (h - yBowlBot) * 0.46);
    const rIn = Math.max(0.12, rOut - t * 0.85);
    const xLegInTop = Math.max(t + 0.12, w - rOut - t * 0.85);
    const xLegOutTop = Math.max(xLegInTop + t * 0.85, w - rOut * 0.72);
    const outer = [
      { x: 0, y: 0 },
      { x: t, y: 0 },
      { x: t, y: yBowlBot },
      { x: xLegInTop, y: yBowlBot },
      { x: w - t * 1.08, y: 0 },
      { x: w, y: 0 },
      { x: xLegOutTop, y: yBowlBot + rOut * 0.14 }
    ];
    pushArc(outer, w - rOut, yBowlBot + rOut, rOut, -Math.PI * 0.30, 0, 3);
    pushArc(outer, w - rOut, h - rOut, rOut, 0, Math.PI * 0.5, 3);
    outer.push({ x: 0, y: h });
    const hole = roundedRectCCW(t, yBowlBot + t, w - t, h - t, 0, rIn, rIn, 0, 3);
    return [{ outer: dedupPoly(outer), holes: [hole] }];
  }

  if (ch === 'B') {
    const yMid = h * 0.52;
    const yMidBot = yMid - t * 0.48;
    const yMidTop = yMid + t * 0.48;
    const wTop = w * 0.94;
    const wBot = w;
    const rB = Math.min(wBot * 0.40, yMid * 0.45);
    const rT = Math.min(wTop * 0.40, (h - yMid) * 0.45);
    const xPinch = Math.max(wTop - t * 0.38, wTop - rT * 0.55);

    const outer = [{ x: 0, y: 0 }];
    pushArc(outer, wBot - rB, rB, rB, -Math.PI * 0.5, 0, 3);
    pushArc(outer, wBot - rB, yMid - rB, rB, 0, Math.PI * 0.32, 2);
    outer.push({ x: xPinch, y: yMid });
    pushArc(outer, wTop - rT, yMid + rT, rT, -Math.PI * 0.32, 0, 2);
    pushArc(outer, wTop - rT, h - rT, rT, 0, Math.PI * 0.5, 3);
    outer.push({ x: 0, y: h });

    const rBin = Math.max(0.10, Math.min(rB - t * 0.8, (yMidBot - t) * 0.44, (wBot - 2 * t) * 0.45));
    const rTin = Math.max(0.10, Math.min(rT - t * 0.8, (h - t - yMidTop) * 0.44, (wTop - 2 * t) * 0.45));
    const holeBot = roundedRectCCW(t, t, wBot - t, yMidBot, 0, rBin, rBin, 0, 3);
    const holeTop = roundedRectCCW(t, yMidTop, wTop - t, h - t, 0, rTin, rTin, 0, 3);
    return [{ outer: dedupPoly(outer), holes: [holeBot, holeTop] }];
  }

  if (ch === '8') {
    const yMid = h * 0.52;
    const yMidBot = yMid - t * 0.46;
    const yMidTop = yMid + t * 0.46;
    const topInset = w * 0.04;
    const wTop = w - 2 * topInset;
    const rB = Math.min(w * 0.42, yMid * 0.46);
    const rT = Math.min(wTop * 0.42, (h - yMid) * 0.46);
    const pinchInset = Math.min(t * 0.42, rT * 0.48);

    const outer = [];
    // Bottom-right -> right waist -> top-right -> top-left -> left waist -> bottom-left
    pushArc(outer, w - rB, rB, rB, -Math.PI * 0.5, 0, 3);
    pushArc(outer, w - rB, yMid - rB, rB, 0, Math.PI * 0.30, 2);
    outer.push({ x: w - topInset - pinchInset, y: yMid });
    pushArc(outer, w - topInset - rT, yMid + rT, rT, -Math.PI * 0.30, 0, 2);
    pushArc(outer, w - topInset - rT, h - rT, rT, 0, Math.PI * 0.5, 3);
    pushArc(outer, topInset + rT, h - rT, rT, Math.PI * 0.5, Math.PI, 3);
    pushArc(outer, topInset + rT, yMid + rT, rT, Math.PI, Math.PI * 1.30, 2);
    outer.push({ x: topInset + pinchInset, y: yMid });
    pushArc(outer, rB, yMid - rB, rB, Math.PI * 0.70, Math.PI, 2);
    pushArc(outer, rB, rB, rB, Math.PI, Math.PI * 1.5, 3);

    const rBin = Math.max(0.10, Math.min(rB - t * 0.8, (yMidBot - t) * 0.44, (w - 2 * t) * 0.44));
    const rTin = Math.max(0.10, Math.min(rT - t * 0.8, (h - t - yMidTop) * 0.44, (wTop - 2 * t) * 0.44));
    const holeBot = roundedRectCCW(t, t, w - t, yMidBot, rBin, rBin, rBin, rBin, 3);
    const holeTop = roundedRectCCW(topInset + t, yMidTop, w - topInset - t, h - t, rTin, rTin, rTin, rTin, 3);
    return [{ outer: dedupPoly(outer), holes: [holeBot, holeTop] }];
  }

  if (ch === 'A') {
    const th = Math.min(w * 0.22, t * 0.62);
    const dx = Math.max(0.1, 0.5 * w - th);
    const slope = dx / h;
    const tLeg = Math.min(w * 0.34, t * Math.hypot(1, slope));
    const yBarBot = h * 0.26;
    const yBarTop = yBarBot + t * 0.90;
    const xInL = (y) => tLeg + y * slope;
    const xInR = (y) => w - xInL(y);
    const yApex = (0.5 * w - tLeg) / slope;

    const outer = pts([
      [0, 0],
      [tLeg, 0],
      [xInL(yBarBot), yBarBot],
      [xInR(yBarBot), yBarBot],
      [w - tLeg, 0],
      [w, 0],
      [0.5 * w + th, h],
      [0.5 * w - th, h]
    ]);

    const holes = [];
    if (yApex > yBarTop + t * 0.35 && xInR(yBarTop) > xInL(yBarTop) + 0.25) {
      holes.push(pts([
        [xInL(yBarTop), yBarTop],
        [xInR(yBarTop), yBarTop],
        [0.5 * w, Math.min(h - t * 0.85, yApex)]
      ]));
    }
    return [{ outer, holes }];
  }

  if (ch === '4') {
    const xSR = w * 0.84;
    const xSL = xSR - t;
    const yBarBot = h * 0.24;
    const yBarTop = yBarBot + t * 0.95;
    const outer = pts([
      [xSL, 0],
      [xSR, 0],
      [xSR, yBarBot],
      [w, yBarBot],
      [w, yBarTop],
      [xSR, yBarTop],
      [xSR, h],
      [xSL - t * 0.25, h],
      [0, yBarTop],
      [0, yBarBot],
      [xSL, yBarBot]
    ]);
    // Interior triangle strictly inside the upper-left diagonal & stem
    const xTopDiag = xSL - t * 0.25;
    const ddx = xTopDiag;
    const ddy = h - yBarTop;
    const dLen = Math.hypot(ddx, ddy);
    const xH0 = (t * dLen) / Math.max(0.1, ddy);
    const yH1 = h - (t * dLen) / Math.max(0.1, ddx) + (xSL - xTopDiag) * (ddy / Math.max(0.1, ddx));
    const yH1Clamped = Math.min(h - t * 0.9, yH1);
    const holes = [];
    if (xSL - xH0 > 0.28 && yH1Clamped - yBarTop > 0.28) {
      holes.push(pts([
        [xH0, yBarTop],
        [xSL, yBarTop],
        [xSL, yH1Clamped]
      ]));
    }
    return [{ outer, holes }];
  }

  if (ch === '6') {
    return [buildDigit6Raw(w, h, t)];
  }

  if (ch === '9') {
    return [rotateGlyph180(buildDigit6Raw(w, h, t), w, h)];
  }

  if (ch === '1') {
    const xStemR = Math.min(w, w * 0.68 + t * 0.45);
    const xStemL = xStemR - t;
    const yFlag = h - t * 1.45;
    return [{
      outer: pts([
        [0, 0], [w, 0], [w, yB1], [xStemR, yB1], [xStemR, h], [xStemL, h],
        [0, yFlag + t * 0.65], [0, yFlag - t * 0.25], [xStemL, h - t * 1.05],
        [xStemL, yB1], [0, yB1]
      ]),
      holes: []
    }];
  }

  if (ch === '2') {
    const rOut = Math.min(w * 0.42, h * 0.26);
    const rIn = Math.max(0.12, rOut - t * 0.85);
    const yArchBot = h * 0.56;
    const outer = [];
    outer.push({ x: 0, y: 0 });
    outer.push({ x: w, y: 0 });
    outer.push({ x: w, y: yB1 });
    outer.push({ x: t * 1.35, y: yB1 });
    // Diagonal up to right side of upper arch
    pushArc(outer, w - rOut, yArchBot + rOut * 0.5, rOut, -Math.PI * 0.22, 0, 2);
    pushArc(outer, w - rOut, h - rOut, rOut, 0, Math.PI * 0.5, 3);
    pushArc(outer, rOut, h - rOut, rOut, Math.PI * 0.5, Math.PI, 3);
    outer.push({ x: 0, y: h - rOut - t * 0.35 });
    outer.push({ x: t, y: h - rOut - t * 0.35 });
    pushArc(outer, t + rIn, h - t - rIn, rIn, Math.PI, Math.PI * 0.5, 3);
    pushArc(outer, w - t - rIn, h - t - rIn, rIn, Math.PI * 0.5, 0, 3);
    pushArc(outer, w - t - rIn, yArchBot + rOut * 0.5, rIn, 0, -Math.PI * 0.22, 2);
    outer.push({ x: 0, y: yB1 * 1.05 });
    return [{ outer: dedupPoly(outer), holes: [] }];
  }

  if (ch === '3') {
    const yMid = h * 0.52;
    const yMB = yMid - t * 0.46;
    const yMT = yMid + t * 0.46;
    const rB = Math.min(w * 0.40, yMid * 0.45);
    const rT = Math.min(w * 0.40, (h - yMid) * 0.45);
    const rBi = Math.max(0.10, rB - t * 0.82);
    const rTi = Math.max(0.10, rT - t * 0.82);
    const xBarL = Math.max(t * 1.1, w * 0.34);
    const xPinch = w - Math.min(t * 0.42, rT * 0.50);

    const outer = [];
    outer.push({ x: 0, y: 0 });
    pushArc(outer, w - rB, rB, rB, -Math.PI * 0.5, 0, 3);
    pushArc(outer, w - rB, yMid - rB, rB, 0, Math.PI * 0.30, 2);
    outer.push({ x: xPinch, y: yMid });
    pushArc(outer, w - rT, yMid + rT, rT, -Math.PI * 0.30, 0, 2);
    pushArc(outer, w - rT, h - rT, rT, 0, Math.PI * 0.5, 3);
    outer.push({ x: 0, y: h });
    outer.push({ x: 0, y: yT0 });
    pushArc(outer, w - t - rTi, h - t - rTi, rTi, Math.PI * 0.5, 0, 2);
    pushArc(outer, w - t - rTi, yMT + rTi, rTi, 0, -Math.PI * 0.5, 2);
    outer.push({ x: xBarL, y: yMT });
    outer.push({ x: xBarL, y: yMB });
    pushArc(outer, w - t - rBi, yMB - rBi, rBi, Math.PI * 0.5, 0, 2);
    pushArc(outer, w - t - rBi, t + rBi, rBi, 0, -Math.PI * 0.5, 2);
    outer.push({ x: 0, y: yB1 });
    return [{ outer: dedupPoly(outer), holes: [] }];
  }

  if (ch === '5') {
    const yMidTop = h * 0.60;
    const rB = Math.min(w * 0.42, yMidTop * 0.45);
    const rBi = Math.max(0.10, rB - t * 0.82);
    const outer = [];
    outer.push({ x: 0, y: 0 });
    pushArc(outer, w - rB, rB, rB, -Math.PI * 0.5, 0, 3);
    pushArc(outer, w - rB, yMidTop - rB, rB, 0, Math.PI * 0.5, 3);
    outer.push({ x: t, y: yMidTop });
    outer.push({ x: t, y: yT0 });
    outer.push({ x: w * 0.94, y: yT0 });
    outer.push({ x: w * 0.94, y: h });
    outer.push({ x: 0, y: h });
    outer.push({ x: 0, y: yMidTop - t });
    pushArc(outer, w - t - rBi, yMidTop - t - rBi, rBi, Math.PI * 0.5, 0, 3);
    pushArc(outer, w - t - rBi, t + rBi, rBi, 0, -Math.PI * 0.5, 3);
    outer.push({ x: 0, y: yB1 });
    return [{ outer: dedupPoly(outer), holes: [] }];
  }

  if (ch === '7') {
    const xBotL = Math.max(t * 0.25, w * 0.20);
    const xBotR = Math.min(w - t * 0.2, xBotL + t * 1.08);
    return [{
      outer: pts([
        [xBotL, 0], [xBotR, 0], [w, yT0], [w, h], [0, h], [0, yT0], [w - t * 1.05, yT0]
      ]),
      holes: []
    }];
  }

  if (ch === 'C') {
    const rOut = Math.min(w * 0.46, h * 0.34);
    const rIn = Math.max(0.12, rOut - t * 0.85);
    const outer = [];
    outer.push({ x: w, y: 0 });
    outer.push({ x: w, y: yB1 });
    pushArc(outer, t + rIn, t + rIn, rIn, -Math.PI * 0.5, -Math.PI, 3);
    pushArc(outer, t + rIn, h - t - rIn, rIn, Math.PI, Math.PI * 0.5, 3);
    outer.push({ x: w, y: yT0 });
    outer.push({ x: w, y: h });
    pushArc(outer, rOut, h - rOut, rOut, Math.PI * 0.5, Math.PI, 3);
    pushArc(outer, rOut, rOut, rOut, Math.PI, Math.PI * 1.5, 3);
    return [{ outer: dedupPoly(outer), holes: [] }];
  }

  if (ch === 'G') {
    const rOut = Math.min(w * 0.44, h * 0.34);
    const rIn = Math.max(0.12, rOut - t * 0.85);
    const xShelfL = Math.max(t + 0.15, w * 0.48);
    const outer = [];
    pushArc(outer, w - rOut * 0.5, rOut * 0.5, rOut * 0.5, -Math.PI * 0.5, 0, 2);
    outer.push({ x: w, y: yM1 });
    outer.push({ x: xShelfL, y: yM1 });
    outer.push({ x: xShelfL, y: yM0 });
    outer.push({ x: w - t, y: yM0 });
    outer.push({ x: w - t, y: yB1 });
    pushArc(outer, t + rIn, t + rIn, rIn, -Math.PI * 0.5, -Math.PI, 3);
    pushArc(outer, t + rIn, h - t - rIn, rIn, Math.PI, Math.PI * 0.5, 3);
    outer.push({ x: w, y: yT0 });
    outer.push({ x: w, y: h });
    pushArc(outer, rOut, h - rOut, rOut, Math.PI * 0.5, Math.PI, 3);
    pushArc(outer, rOut, rOut, rOut, Math.PI, Math.PI * 1.5, 3);
    return [{ outer: dedupPoly(outer), holes: [] }];
  }

  if (ch === 'E') {
    const xMidBar = w * 0.88;
    return [{
      outer: pts([
        [0, 0], [w, 0], [w, yB1], [t, yB1], [t, yM0], [xMidBar, yM0], [xMidBar, yM1],
        [t, yM1], [t, yT0], [w, yT0], [w, h], [0, h]
      ]),
      holes: []
    }];
  }

  if (ch === 'F') {
    const xMidBar = w * 0.88;
    return [{
      outer: pts([
        [0, 0], [t, 0], [t, yM0], [xMidBar, yM0], [xMidBar, yM1],
        [t, yM1], [t, yT0], [w, yT0], [w, h], [0, h]
      ]),
      holes: []
    }];
  }

  if (ch === 'H') {
    return [{
      outer: pts([
        [0, 0], [t, 0], [t, yM0], [w - t, yM0], [w - t, 0], [w, 0],
        [w, h], [w - t, h], [w - t, yM1], [t, yM1], [t, h], [0, h]
      ]),
      holes: []
    }];
  }

  if (ch === 'I') {
    return [{
      outer: pts([[xMidL, 0], [xMidR, 0], [xMidR, h], [xMidL, h]]),
      holes: []
    }];
  }

  if (ch === 'J') {
    const rOut = Math.min(w * 0.45, h * 0.30);
    const rIn = Math.max(0.12, rOut - t * 0.85);
    const outer = [];
    pushArc(outer, w - rOut, rOut, rOut, -Math.PI * 0.5, 0, 3);
    outer.push({ x: w, y: h });
    outer.push({ x: w - t, y: h });
    pushArc(outer, w - t - rIn, t + rIn, rIn, 0, -Math.PI * 0.5, 3);
    pushArc(outer, t + rIn, t + rIn, rIn, -Math.PI * 0.5, -Math.PI, 2);
    outer.push({ x: t, y: h * 0.32 });
    outer.push({ x: 0, y: h * 0.32 });
    pushArc(outer, rOut, rOut, rOut, Math.PI, Math.PI * 1.5, 3);
    return [{ outer: dedupPoly(outer), holes: [] }];
  }

  if (ch === 'K') {
    const xJoin = Math.min(w - t * 0.6, t * 1.25);
    return [{
      outer: pts([
        [0, 0], [t, 0], [t, yM0], [w - t * 1.05, 0], [w, 0], [w, t * 0.45],
        [xJoin + t * 0.25, 0.52 * h], [w, h - t * 0.45], [w, h], [w - t * 1.05, h],
        [t, yM1], [t, h], [0, h]
      ]),
      holes: []
    }];
  }

  if (ch === 'L') {
    return [{
      outer: pts([[0, 0], [w, 0], [w, yB1], [t, yB1], [t, h], [0, h]]),
      holes: []
    }];
  }

  if (ch === 'M') {
    const tSide = Math.min(t, w * 0.24);
    const yMidBot = h * 0.22;
    const yMidTop = Math.min(h - t * 0.5, yMidBot + t * 1.15);
    return [{
      outer: pts([
        [0, 0], [tSide, 0], [tSide, h - t * 1.35],
        [0.5 * w - tSide * 0.32, yMidBot], [0.5 * w + tSide * 0.32, yMidBot],
        [w - tSide, h - t * 1.35], [w - tSide, 0], [w, 0],
        [w, h], [w - tSide * 1.1, h], [0.5 * w, yMidTop], [tSide * 1.1, h], [0, h]
      ]),
      holes: []
    }];
  }

  if (ch === 'N') {
    const tDiag = Math.min(t * 1.05, w * 0.32);
    return [{
      outer: pts([
        [0, 0], [t, 0], [t, h - t * 1.55], [w - tDiag, 0], [w, 0],
        [w, h], [w - t, h], [w - t, t * 1.55], [tDiag, h], [0, h]
      ]),
      holes: []
    }];
  }

  if (ch === 'S') {
    const yMid = h * 0.50;
    const yMB = yMid - t * 0.46;
    const yMT = yMid + t * 0.46;
    const rB = Math.min(w * 0.42, yMT * 0.45);
    const rT = Math.min(w * 0.42, (h - yMB) * 0.45);
    const rBi = Math.max(0.10, rB - t * 0.82);
    const rTi = Math.max(0.10, rT - t * 0.82);

    const outer = [];
    outer.push({ x: 0, y: 0 });
    pushArc(outer, w - rB, rB, rB, -Math.PI * 0.5, 0, 3);
    pushArc(outer, w - rB, yMT - rB, rB, 0, Math.PI * 0.5, 3);
    pushArc(outer, t + rTi, yMT + rTi, rTi, -Math.PI * 0.5, -Math.PI, 2);
    pushArc(outer, t + rTi, h - t - rTi, rTi, Math.PI, Math.PI * 0.5, 2);
    outer.push({ x: w, y: yT0 });
    outer.push({ x: w, y: h });
    pushArc(outer, rT, h - rT, rT, Math.PI * 0.5, Math.PI, 3);
    pushArc(outer, rT, yMB + rT, rT, Math.PI, Math.PI * 1.5, 3);
    pushArc(outer, w - t - rBi, yMB - rBi, rBi, Math.PI * 0.5, 0, 2);
    pushArc(outer, w - t - rBi, t + rBi, rBi, 0, -Math.PI * 0.5, 2);
    outer.push({ x: 0, y: yB1 });
    return [{ outer: dedupPoly(outer), holes: [] }];
  }

  if (ch === 'T') {
    return [{
      outer: pts([[xMidL, 0], [xMidR, 0], [xMidR, yT0], [w, yT0], [w, h], [0, h], [0, yT0], [xMidL, yT0]]),
      holes: []
    }];
  }

  if (ch === 'U') {
    const rOut = Math.min(w * 0.44, h * 0.36);
    const rIn = Math.max(0.12, rOut - t * 0.85);
    const outer = [];
    pushArc(outer, w - rOut, rOut, rOut, -Math.PI * 0.5, 0, 3);
    outer.push({ x: w, y: h });
    outer.push({ x: w - t, y: h });
    pushArc(outer, w - t - rIn, t + rIn, rIn, 0, -Math.PI * 0.5, 3);
    pushArc(outer, t + rIn, t + rIn, rIn, -Math.PI * 0.5, -Math.PI, 3);
    outer.push({ x: t, y: h });
    outer.push({ x: 0, y: h });
    pushArc(outer, rOut, rOut, rOut, Math.PI, Math.PI * 1.5, 3);
    return [{ outer: dedupPoly(outer), holes: [] }];
  }

  if (ch === 'V') {
    const bh = Math.min(w * 0.24, t * 0.62);
    const tLeg = Math.min(w * 0.34, t * 1.06);
    return [{
      outer: pts([
        [0.5 * w - bh, 0], [0.5 * w + bh, 0], [w, h], [w - tLeg, h],
        [0.5 * w, t * 1.25], [tLeg, h], [0, h]
      ]),
      holes: []
    }];
  }

  if (ch === 'W') {
    const tSide = Math.min(t, w * 0.24);
    const yCenterTop = h * 0.78;
    const yCenterBot = Math.max(t * 1.1, yCenterTop - t * 1.15);
    return [{
      outer: pts([
        [w * 0.14, 0], [w * 0.14 + tSide * 1.05, 0], [0.5 * w, yCenterBot],
        [w * 0.86 - tSide * 1.05, 0], [w * 0.86, 0], [w, h], [w - tSide, h],
        [w * 0.78, t * 1.45], [0.5 * w + tSide * 0.32, yCenterTop],
        [0.5 * w - tSide * 0.32, yCenterTop], [w * 0.22, t * 1.45], [tSide, h], [0, h]
      ]),
      holes: []
    }];
  }

  if (ch === 'X') {
    const tArm = Math.min(t * 1.08, w * 0.34);
    const yCrossLo = 0.5 * h - t * 0.58;
    const yCrossHi = 0.5 * h + t * 0.58;
    return [{
      outer: pts([
        [0, 0], [tArm, 0], [0.5 * w, yCrossLo], [w - tArm, 0], [w, 0],
        [0.5 * w + tArm * 0.52, 0.5 * h], [w, h], [w - tArm, h],
        [0.5 * w, yCrossHi], [tArm, h], [0, h], [0.5 * w - tArm * 0.52, 0.5 * h]
      ]),
      holes: []
    }];
  }

  if (ch === 'Y') {
    const tArm = Math.min(t * 1.05, w * 0.34);
    return [{
      outer: pts([
        [xMidL, 0], [xMidR, 0], [xMidR, 0.44 * h], [w, h], [w - tArm, h],
        [0.5 * w, 0.52 * h], [tArm, h], [0, h], [xMidL, 0.44 * h]
      ]),
      holes: []
    }];
  }

  if (ch === 'Z') {
    const xDiagIn = Math.min(w * 0.45, t * 1.15);
    return [{
      outer: pts([
        [0, 0], [w, 0], [w, yB1], [xDiagIn, yB1], [w, yT0], [w, h],
        [0, h], [0, yT0], [w - xDiagIn, yT0], [0, yB1]
      ]),
      holes: []
    }];
  }

  if (ch === '-') {
    return [{ outer: pts([[0, yM0], [w, yM0], [w, yM1], [0, yM1]]), holes: [] }];
  }

  if (ch === '+') {
    const sHalf = Math.min(h * 0.38, w * 0.50);
    const yc = 0.5 * h;
    return [{
      outer: pts([
        [xMidL, yc - sHalf], [xMidR, yc - sHalf], [xMidR, yM0], [w, yM0],
        [w, yM1], [xMidR, yM1], [xMidR, yc + sHalf], [xMidL, yc + sHalf],
        [xMidL, yM1], [0, yM1], [0, yM0], [xMidL, yM0]
      ]),
      holes: []
    }];
  }

  if (ch === '.') {
    return [{ outer: pts([[0, 0], [w, 0], [w, t], [0, t]]), holes: [] }];
  }

  if (ch === ':') {
    const y1 = Math.max(0.1, h * 0.16);
    const y2 = Math.min(h - t - 0.1, h * 0.84 - t);
    return [
      { outer: pts([[0, y1], [w, y1], [w, y1 + t], [0, y1 + t]]), holes: [] },
      { outer: pts([[0, y2], [w, y2], [w, y2 + t], [0, y2 + t]]), holes: [] }
    ];
  }

  if (ch === '=') {
    const barT = Math.min(t * 0.85, h * 0.20);
    const y1 = Math.max(barT * 0.5, yM0 - barT * 0.85);
    const y2 = Math.min(h - barT * 1.5, yM1 - barT * 0.15);
    return [
      { outer: pts([[0, y1], [w, y1], [w, y1 + barT], [0, y1 + barT]]), holes: [] },
      { outer: pts([[0, y2], [w, y2], [w, y2 + barT], [0, y2 + barT]]), holes: [] }
    ];
  }

  if (ch === '/') {
    const slW = Math.min(t, w * 0.48);
    return [{ outer: pts([[0, 0], [slW, 0], [w, h], [w - slW, h]]), holes: [] }];
  }

  if (ch === '_') {
    return [{ outer: pts([[0, 0], [w, 0], [w, t], [0, t]]), holes: [] }];
  }

  if (ch === '!') {
    const dotH = t;
    const stemBot = Math.min(h * 0.36, dotH * 1.85);
    return [
      { outer: pts([[0, 0], [w, 0], [w, dotH], [0, dotH]]), holes: [] },
      { outer: pts([[0, stemBot], [w, stemBot], [w, h], [0, h]]), holes: [] }
    ];
  }

  return [];
}

/**
 * Generates an array of normal (non-split) glyph shapes `{ outer, holes }` centered
 * around `(cx, cy)`, with optional rotation and X-mirroring (for Z=0 faces that flip).
 */
export function buildNormalTextShapes(text, cx, cy, charW, charH, stroke, charGap, rotRad = 0, mirrorX = false) {
  const str = String(text).toUpperCase();
  const widths = [];
  for (let i = 0; i < str.length; i++) {
    widths.push(getNormalCharWidth(str[i], charW, stroke));
  }
  const totalW = widths.reduce((a, b) => a + b, 0) + charGap * Math.max(0, str.length - 1);
  let xCursor = -totalW * 0.5;
  const y0 = -charH * 0.5;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);

  const transformLoop = (rawPts) => {
    const mapped = rawPts.map(p => {
      let lx = xCursor + p.x;
      const ly = y0 + p.y;
      if (mirrorX) lx = -lx;
      return {
        x: cx + lx * cosR - ly * sinR,
        y: cy + lx * sinR + ly * cosR
      };
    });
    return ensureCCW2D(mapped);
  };

  const shapes = [];
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    const w = widths[i];
    if (ch !== ' ') {
      const rawGlyphs = buildGlyphRaw(ch, w, charH, stroke);
      for (const g of rawGlyphs) {
        const outer = transformLoop(g.outer);
        if (!outer || outer.length < 3) continue;
        const holes = (g.holes || [])
          .map(transformLoop)
          .filter(h => h && h.length >= 3);
        shapes.push({ outer, holes });
      }
    }
    xCursor += w + charGap;
  }
  return shapes;
}

/**
 * Emits watertight engraved pockets for normal (non-split) text shapes into a top or bottom
 * flat surface of `ManifoldMeshBuilder`.
 *
 * Caller MUST include `shapes.map(s => s.outer)` as holes in the main flat surface cap at
 * `zSurface`, then invoke this function to emit:
 *   - groove outer walls & floor/ceiling (with interior counter holes!)
 *   - solid island walls & island top/bottom caps flush with `zSurface`!
 */
export function addEngravedNormalText(mb, shapes, zSurface, depth, isTopFace = true) {
  if (!shapes || shapes.length === 0 || depth <= 1e-4) return;
  for (let i = 0; i < shapes.length; i++) {
    const outer = ensureCCW2D(shapes[i].outer);
    if (!outer || outer.length < 3) continue;
    const holes = (shapes[i].holes || [])
      .map(h => ensureCCW2D(h))
      .filter(h => h && h.length >= 3);

    if (isTopFace) {
      const zFloor = zSurface - depth;
      mb.addWallLoop(outer, zFloor, zSurface, true);
      mb.addTriangulatedZ(outer, holes, zFloor, true);
      for (let h = 0; h < holes.length; h++) {
        mb.addWallLoop(holes[h], zFloor, zSurface, false);
        mb.addTriangulatedZ(holes[h], [], zSurface, true);
      }
    } else {
      const zCeil = zSurface + depth;
      mb.addWallLoop(outer, zSurface, zCeil, true);
      mb.addTriangulatedZ(outer, holes, zCeil, false);
      for (let h = 0; h < holes.length; h++) {
        mb.addWallLoop(holes[h], zSurface, zCeil, false);
        mb.addTriangulatedZ(holes[h], [], zSurface, false);
      }
    }
  }
}
