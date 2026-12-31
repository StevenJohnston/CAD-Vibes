/**
 * Core 10×10 Medical Capsule Filler Plates (100% single-shell watertight, zero supports):
 *   01. Base Plate (flat press anvil + 4 TPU spring wells + self-bridged bolt travel pockets + 2 keyed guide columns)
 *   02. Floating Body Plate (100 chamfered body holes + 2 diagonal pins + 2 sockets + side wing spring/nut bosses)
 *   03. Stepped Middle Plate (100 45°-flared cap-retention stepped holes + 4 keyed alignment bores + engraved orientation)
 *   04. Cap Plate (100 flat-bottom cap pockets + 2 complementary diagonal pins + 2 drain-through alignment sockets)
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeCircle2D,
  makeRect2D,
  makeRoundedRect2D,
  makeHex2D
} from '../../../cad/geom2d.js';
import { addLoftRingWall, addStackedZLayers } from '../../../cad/primitives.js';
import {
  buildNormalTextShapes,
  measureNormalTextBox,
  addEngravedNormalText
} from '../../../cad/normal-text.js';

const HOLE_SEGS = 24;
const PIN_SEGS = 24;

/**
 * Stitches a watertight tapered cylindrical alignment pin or linear guide column directly
 * onto a matching CCW circular hole already cut into a flat top surface at `zBase`.
 */
export function addStitchedTopPin(mb, cx, cy, zBase, rBase, height, opts = {}) {
  const {
    filletR = 0.65,
    tipChamf = 1.1,
    segs = PIN_SEGS
  } = opts;

  const f = Math.max(0, Math.min(filletR, height * 0.25));
  const tc = Math.max(0.2, Math.min(tipChamf, rBase * 0.48, (height - f) * 0.45));
  const rBottom = rBase + f;
  const rTip = Math.max(0.4, rBase - tc);

  const z0 = zBase;
  const zFil = zBase + f;
  const zTip0 = zBase + height - tc;
  const zTop = zBase + height;

  const rings = [];
  const pushRing = (r, z) => {
    const poly = makeCircle2D(cx, cy, r, segs);
    rings.push({ poly, z });
    return poly;
  };

  const basePoly = pushRing(rBottom, z0);
  if (f > 1e-4) pushRing(rBase, zFil);
  if (zTip0 > zFil + 1e-4) pushRing(rBase, zTip0);
  const tipPoly = pushRing(rTip, zTop);

  for (let i = 0; i < rings.length - 1; i++) {
    addLoftRingWall(mb, rings[i].poly, rings[i + 1].poly, rings[i].z, rings[i + 1].z, false);
  }

  // Watertight top pole fan (+Z normal)
  const pole = mb.addVertex(cx, cy, zTop);
  const tipIdxs = tipPoly.map(p => mb.addVertex(p.x, p.y, zTop));
  for (let i = 0; i < segs; i++) {
    mb.addTriIdx(pole, tipIdxs[i], tipIdxs[(i + 1) % segs]);
  }

  return basePoly;
}

/**
 * Emits a watertight layered Z-slab (like addStackedZLayers) where the caller can also pass
 * extra top-face holes (for stitched rising pins/columns or engraved stencil text!) without
 * creating internal coplanar faces.
 */
function addLayeredPlateWithTopExtras(mb, layers, extraTopHoles = []) {
  if (!layers || layers.length === 0) return;
  const normLayers = layers.map(L => ({
    zLow: L.zLow,
    zHigh: L.zHigh,
    outer: ensureCCW2D(L.outer),
    holes: (L.holes || []).map(h => ensureCCW2D(h)).filter(h => h && h.length >= 3)
  }));

  const polyKey = (pts) => pts.map(p => `${Math.round(p.x * 1000)}:${Math.round(p.y * 1000)}`).join(',');
  const centroid = (pts) => {
    let sx = 0, sy = 0;
    for (let k = 0; k < pts.length; k++) { sx += pts[k].x; sy += pts[k].y; }
    return { x: sx / pts.length, y: sy / pts.length };
  };
  const ptInPoly = (pt, poly) => {
    let inside = false;
    for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
      const xi = poly[a].x, yi = poly[a].y;
      const xj = poly[b].x, yj = poly[b].y;
      if (((yi > pt.y) !== (yj > pt.y)) && (pt.x < (xj - xi) * (pt.y - yi) / (yj - yi) + xi)) {
        inside = !inside;
      }
    }
    return inside;
  };
  const absArea = (pts) => {
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      a += p.x * q.y - q.x * p.y;
    }
    return Math.abs(a * 0.5);
  };

  // Bottom cap
  const first = normLayers[0];
  mb.addTriangulatedZ(first.outer, first.holes, first.zLow, false);

  // Vertical walls for every layer
  for (let i = 0; i < normLayers.length; i++) {
    const L = normLayers[i];
    mb.addWallLoop(L.outer, L.zLow, L.zHigh, false);
    for (let h = 0; h < L.holes.length; h++) {
      mb.addWallLoop(L.holes[h], L.zLow, L.zHigh, true);
    }
  }

  // Horizontal transitions between adjacent layers
  for (let i = 0; i < normLayers.length - 1; i++) {
    const below = normLayers[i];
    const above = normLayers[i + 1];
    const z = below.zHigh;

    const bKey = polyKey(below.outer);
    const aKey = polyKey(above.outer);
    if (bKey !== aKey) {
      if (absArea(below.outer) > absArea(above.outer)) {
        mb.addTriangulatedZ(below.outer, [above.outer], z, true);
      } else {
        mb.addTriangulatedZ(above.outer, [below.outer], z, false);
      }
    }

    const matchedBelow = new Set();
    const matchedAbove = new Set();
    const bKeys = below.holes.map(polyKey);
    const aKeys = above.holes.map(polyKey);

    for (let bi = 0; bi < below.holes.length; bi++) {
      for (let ai = 0; ai < above.holes.length; ai++) {
        if (!matchedAbove.has(ai) && bKeys[bi] === aKeys[ai]) {
          matchedBelow.add(bi);
          matchedAbove.add(ai);
          break;
        }
      }
    }

    const remBelow = [];
    for (let bi = 0; bi < below.holes.length; bi++) {
      if (!matchedBelow.has(bi)) {
        remBelow.push({ poly: below.holes[bi], c: centroid(below.holes[bi]), area: absArea(below.holes[bi]) });
      }
    }
    const remAbove = [];
    for (let ai = 0; ai < above.holes.length; ai++) {
      if (!matchedAbove.has(ai)) {
        remAbove.push({ poly: above.holes[ai], c: centroid(above.holes[ai]), area: absArea(above.holes[ai]) });
      }
    }

    const usedB = new Set();
    const usedA = new Set();
    for (let ai = 0; ai < remAbove.length; ai++) {
      const A = remAbove[ai];
      const inner = [];
      for (let bi = 0; bi < remBelow.length; bi++) {
        if (usedB.has(bi)) continue;
        const B = remBelow[bi];
        if (B.area < A.area && ptInPoly(B.c, A.poly)) {
          inner.push(B);
          usedB.add(bi);
        }
      }
      if (inner.length > 0) {
        mb.addTriangulatedZ(A.poly, inner.map(x => x.poly), z, true);
        usedA.add(ai);
      }
    }
    for (let bi = 0; bi < remBelow.length; bi++) {
      if (usedB.has(bi)) continue;
      const B = remBelow[bi];
      const inner = [];
      for (let ai = 0; ai < remAbove.length; ai++) {
        if (usedA.has(ai)) continue;
        const A = remAbove[ai];
        if (A.area < B.area && ptInPoly(A.c, B.poly)) {
          inner.push(A);
          usedA.add(ai);
        }
      }
      if (inner.length > 0) {
        mb.addTriangulatedZ(B.poly, inner.map(x => x.poly), z, false);
        usedB.add(bi);
      }
    }
    for (let ai = 0; ai < remAbove.length; ai++) {
      if (!usedA.has(ai)) mb.addTriangulatedZ(remAbove[ai].poly, [], z, true);
    }
    for (let bi = 0; bi < remBelow.length; bi++) {
      if (!usedB.has(bi)) mb.addTriangulatedZ(remBelow[bi].poly, [], z, false);
    }
  }

  // Top cap with optional extra holes (stitched rising bosses / engraved text)
  const last = normLayers[normLayers.length - 1];
  const allTopHoles = [...last.holes, ...extraTopHoles.map(h => ensureCCW2D(h))];
  mb.addTriangulatedZ(last.outer, allTopHoles, last.zHigh, true);
}

/**
 * Generates normal (non-split) sans-serif text shapes auto-scaled to fit cleanly within
 * `maxWidth` (prevents overlap with front Poka-Yoke alignment pins on compact 1×1 / 2×2 grids).
 */
function buildFittedLabelShapes(text, cx, cy, maxWidth, charW, charH, stroke, gap) {
  const box = measureNormalTextBox(text, charW, charH, stroke, gap);
  let s = 1.0;
  if (box.width > maxWidth && box.width > 1e-3) {
    s = maxWidth / box.width;
  }
  return buildNormalTextShapes(
    text,
    cx,
    cy,
    charW * s,
    charH * s,
    Math.max(0.36, stroke * s),
    gap * s
  );
}

/**
 * Generates the smooth ergonomic winged perimeter polygon shared by Base Plate & Body Plate.
 */
export function makeWingedPlatePoly(L) {
  return makeRoundedRect2D(0, 0, L.wingOuterX * 2, L.plateHalfY * 2, L.wingCornerR, 8);
}

/**
 * Generates the central rectangular plate perimeter shared by Middle Plate, Cap Plate,
 * Powder Guard, and Alignment Tray.
 */
export function makeSquarePlatePoly(L) {
  return makeRoundedRect2D(0, 0, L.plateHalfX * 2, L.plateHalfY * 2, L.squareCornerR, 8);
}

/**
 * Rounded-rectangle outline with finger / pour tabs protruding from the
 * N (+Y) and/or S (−Y) edges, traced CCW starting on the front edge.
 * A tab is a straight-sided protrusion with chamfered end corners, so
 * the single-shell outline triangulates cleanly and the tab is part of
 * the plate — no overlapping solids, no fasteners. Tab half-width is
 * clamped inside the corner arcs.
 *   tabs: [{ edge: 'N' | 'S', len, width, endChamfer? }]
 */
export function makeEdgeTabbedRect2D(cx, cy, width, height, cornerR, tabs = []) {
  const hw = width * 0.5, hh = height * 0.5;
  const r = Math.max(0, Math.min(cornerR, hw - 0.05, hh - 0.05));
  // Must match makeRoundedRect2D(..., 8) used by the plain plate
  // outlines — different corner sampling leaves the two layers' wall
  // edges unshared at zFloor.
  const segs = 8;
  const tabFor = (edge) => {
    const t = (tabs || []).find(t => t && t.edge === edge);
    if (!t || !(t.len > 0) || !(t.width > 0)) return null;
    const halfW = Math.min(t.width * 0.5, Math.max(1.0, hw - r - 1.5));
    return { len: t.len, halfW, chamfer: Math.min(t.endChamfer ?? 3.0, halfW - 0.5, t.len * 0.4) };
  };
  const pts = [];
  const push = (x, y) => pts.push({ x: cx + x, y: cy + y });
  const arc = (ccx, ccy, a0, a1) => {
    for (let i = 1; i <= segs; i++) {
      const a = a0 + (i / segs) * (a1 - a0);
      push(ccx + Math.cos(a) * r, ccy + Math.sin(a) * r);
    }
  };
  // Front edge, west -> east (interior on the left: CCW).
  push(-hw + r, -hh);
  const sTab = tabFor('S');
  if (sTab) {
    const { len, halfW, chamfer } = sTab;
    push(-halfW, -hh);
    push(-halfW, -hh - len + chamfer);
    push(-halfW + chamfer, -hh - len);
    push(halfW - chamfer, -hh - len);
    push(halfW, -hh - len + chamfer);
    push(halfW, -hh);
  }
  push(hw - r, -hh);
  arc(hw - r, -hh + r, -Math.PI * 0.5, 0);          // front-right corner
  push(hw, hh - r);
  arc(hw - r, hh - r, 0, Math.PI * 0.5);             // rear-right corner
  // Back edge, east -> west.
  const nTab = tabFor('N');
  if (nTab) {
    const { len, halfW, chamfer } = nTab;
    push(halfW, hh);
    push(halfW, hh + len - chamfer);
    push(halfW - chamfer, hh + len);
    push(-halfW + chamfer, hh + len);
    push(-halfW, hh + len - chamfer);
    push(-halfW, hh);
  }
  push(-hw + r, hh);
  arc(-hw + r, hh - r, Math.PI * 0.5, Math.PI);      // rear-left corner
  push(-hw, -hh + r);
  arc(-hw + r, -hh + r, Math.PI, Math.PI * 1.5);     // front-left corner
  // The final arc lands back on the start point — drop the duplicate
  // or earcut / the wall loop see a zero-length closing edge.
  if (pts.length > 1 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 1e-9) {
    pts.pop();
  }
  return ensureCCW2D(pts);
}

/** Finger-hole circles for the N/S handle tabs of a plate whose tab
 *  roots sit at ±halfY (Ø L.handleHoleR, centred L.handleHoleOffset out). */
export function handleFingerHoles(L, halfY) {
  return [-1, 1].map(s => makeCircle2D(0, s * (halfY + L.handleHoleOffset), L.handleHoleR, 24));
}

/**
 * The two tab-top faces (at the back-layer top) for a two-layer plate
 * whose tabbed bottom outline differs from its plain top outline only
 * in the N/S protrusions. Emitted as separate simple polygons instead
 * of one hole-in-polygon transition — the shared front/back edges are
 * collinear, which breaks earcut's T-junction repair.
 */
export function handleTabHalfW(halfX, cornerR, tabW) {
  return Math.min(tabW * 0.5, Math.max(1.0, halfX - cornerR - 1.5));
}

export function makeHandleTabTopPolys(halfX, halfY, cornerR, tabLen, tabW) {
  const halfW = handleTabHalfW(halfX, cornerR, tabW);
  const chamfer = Math.min(3.0, halfW - 0.5, tabLen * 0.4);
  const south = [
    { x: -halfW, y: -halfY },
    { x: halfW, y: -halfY },
    { x: halfW, y: -halfY - tabLen + chamfer },
    { x: halfW - chamfer, y: -halfY - tabLen },
    { x: -halfW + chamfer, y: -halfY - tabLen },
    { x: -halfW, y: -halfY - tabLen + chamfer }
  ];
  const north = [
    { x: -halfW, y: halfY },
    { x: -halfW, y: halfY + tabLen - chamfer },
    { x: -halfW + chamfer, y: halfY + tabLen },
    { x: halfW - chamfer, y: halfY + tabLen },
    { x: halfW, y: halfY + tabLen - chamfer },
    { x: halfW, y: halfY }
  ];
  return [ensureCCW2D(south), ensureCCW2D(north)];
}

/**
 * Inserts the tab-root points (±halfW, ±hh) into a rounded-rect outline's
 * front/back straight edges, so a wall loop and a cap triangulation built
 * from the same split outline share vertices with the tab-top faces.
 */
export function splitPlateEdgesForTabs(poly, halfW) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    out.push(a);
    if (Math.abs(a.y - b.y) < 1e-9 && Math.abs(Math.abs(a.y) - Math.abs(b.y)) < 1e-9) {
      const isFront = a.y < 0;
      const pts = isFront
        ? [{ x: -halfW, y: a.y }, { x: halfW, y: a.y }]
        : [{ x: halfW, y: a.y }, { x: -halfW, y: a.y }];
      for (const p of pts) {
        const between = isFront ? (p.x > a.x && p.x < b.x) : (p.x < a.x && p.x > b.x);
        if (between && !out.some(q => Math.hypot(q.x - p.x, q.y - p.y) < 1e-9)) out.push(p);
      }
    }
  }
  return ensureCCW2D(out);
}

// =========================================================================
// 01. SPRING-PRESS BASE PLATE
// =========================================================================
export function buildBasePlate(params, L) {
  const mb = new ManifoldMeshBuilder();
  const outerPoly = makeWingedPlatePoly(L);
  const isZeroHw = params.fastenerMode === 'zero-hardware';

  const zFoot = L.footPocketDepth;
  // Pocket ceiling: the thumb cap's top sits at
  // undersideTravelH - headH - 1.4 + thumbCapH, so clearance to the
  // ceiling is headH + 1.4 - thumbCapH (SHCS 4.2 mm head: 0.4 mm;
  // hex 3.0 mm head: -0.8 mm — the cap buried in the ceiling).
  // Raise only the ceiling for hex heads; the bolt seat (and every
  // other stack height) follows undersideTravelH, so SHCS geometry
  // is unchanged.
  const zSeat = L.undersideTravelH + (!isZeroHw && params.boltHeadType === 'hex' ? 1.2 : 0);
  const zBridge1 = zSeat + 0.30;
  const zBridge2 = zSeat + 0.60;
  const zWell = L.zWellFloor;
  const zTop = L.baseTopZ;

  // Foot pockets (bottom only: Z = 0 .. zFoot)
  const footPolys = params.includeTpuFeet
    ? L.footCorners.map(fc => makeRoundedRect2D(fc.x, fc.y, L.footPlugSize, L.footPlugSize, 2.0, 4))
    : [];

  // 4 corner underside bolt-travel pockets + strict-nested 2-layer zero-support bridge steps
  const travelPocketR = 9.2; // Ø18.4 mm clears Ø14.4 mm thumb cap + fingers
  const boltBoreR = 2.0 + params.boltClearance; // nominal Ø4.44 mm

  const pocketCircles = L.springCorners.map(c => makeCircle2D(c.x, c.y, travelPocketR, 32));
  const bridge1Slots = L.springCorners.map(c => {
    if (isZeroHw) return makeRect2D(c.x, c.y, 8.8, 15.6); // strictly inside Ø18.4 (r=8.96<9.2)
    return makeRect2D(c.x, c.y, 15.6, 5.6); // max corner r = 8.29 < 9.2; clears max boltClearance!
  });
  const bridge2Squares = L.springCorners.map(c => {
    if (isZeroHw) return makeRect2D(c.x, c.y, 8.4, 4.0); // bayonet slot strictly inside 8.8×15.6
    const sq = Math.max(4.8, boltBoreR * 2 + 0.35);
    return makeRect2D(c.x, c.y, sq, sq); // strictly inside 15.6×5.2
  });
  const floorBores = L.springCorners.map(c => {
    if (isZeroHw) return makeRect2D(c.x, c.y, 8.4, 4.0); // clean vertical bayonet keyhole slot
    return makeCircle2D(c.x, c.y, boltBoreR, 24); // strictly inside bridge2 square!
  });
  const springWells = L.springCorners.map(c => makeCircle2D(c.x, c.y, L.springWellR, 36));

  const layers = [];
  if (footPolys.length > 0) {
    layers.push({ zLow: 0, zHigh: zFoot, outer: outerPoly, holes: [...pocketCircles, ...footPolys] });
    layers.push({ zLow: zFoot, zHigh: zSeat, outer: outerPoly, holes: pocketCircles });
  } else {
    layers.push({ zLow: 0, zHigh: zSeat, outer: outerPoly, holes: pocketCircles });
  }
  layers.push({ zLow: zSeat, zHigh: zBridge1, outer: outerPoly, holes: bridge1Slots });
  if (!isZeroHw) {
    layers.push({ zLow: zBridge1, zHigh: zBridge2, outer: outerPoly, holes: bridge2Squares });
    layers.push({ zLow: zBridge2, zHigh: zWell, outer: outerPoly, holes: floorBores });
  } else {
    layers.push({ zLow: zBridge1, zHigh: zWell, outer: outerPoly, holes: floorBores });
  }
  layers.push({ zLow: zWell, zHigh: zTop, outer: outerPoly, holes: springWells });

  // Stitched twin keyed side linear guide columns rising from Z = zTop
  const guideFillet = 0.85;
  const colBaseHoles = L.guideCols.map(gc => makeCircle2D(gc.x, gc.y, gc.r + guideFillet, PIN_SEGS));

  // Crisp engraved size + "BASE" label on front center apron (outside capsule zone!)
  const labelText = `BASE ${L.cap.stencil}`;
  const labelY = -L.plateHalfY + 4.4;
  const maxLabelW = Math.max(12.0, 2 * (L.alignX - L.alignPinLargeR - 2.2));
  const textShapes = buildFittedLabelShapes(labelText, 0, labelY, maxLabelW, 2.3, 3.6, 0.56, 0.45);
  const textOuters = textShapes.map(s => s.outer);

  addLayeredPlateWithTopExtras(mb, layers, [...colBaseHoles, ...textOuters]);
  addEngravedNormalText(mb, textShapes, zTop, 0.65, true);

  for (const gc of L.guideCols) {
    addStitchedTopPin(mb, gc.x, gc.y, zTop, gc.r, L.guideColH, {
      filletR: guideFillet,
      tipChamf: 1.5,
      segs: PIN_SEGS
    });
  }

  mb.ensureOutwardWinding();
  return mb;
}

// =========================================================================
// 02. FLOATING 10×10 CAPSULE BODY PLATE
// =========================================================================
export function buildBodyPlate(params, L) {
  const mb = new ManifoldMeshBuilder();
  // N/S finger tabs (full thickness) so the floating plate lifts off
  // its guide columns by hooking fingers through the Ø11.2 mm holes,
  // instead of pinching a 10 mm edge — they hang clear beyond the Base
  // Plate (same plateHalfY) at every press position.
  const outerPoly = makeEdgeTabbedRect2D(0, 0, L.wingOuterX * 2, L.plateHalfY * 2, L.wingCornerR, [
    { edge: 'S', len: L.handleTabLen, width: L.handleTabW },
    { edge: 'N', len: L.handleTabLen, width: L.handleTabW }
  ]);
  const fingerHoles = handleFingerHoles(L, L.plateHalfY);
  const isZeroHw = params.fastenerMode === 'zero-hardware';

  const T = L.bodyPlateThick;
  const zNutFloor = L.bodyNutFloorT;
  const chamf = Math.min(0.45, T * 0.14);
  const zChamf0 = T - chamf;

  // 100 capsule body through-holes (straight bore -> 45° top entry chamfer)
  const bodyBotLoops = [];
  const bodyTopLoops = [];
  for (let i = 0; i < L.gridCenters.length; i++) {
    const g = L.gridCenters[i];
    const bLoop = makeCircle2D(g.x, g.y, L.bodyHoleR, HOLE_SEGS);
    const tLoop = makeCircle2D(g.x, g.y, L.bodyHoleR + chamf, HOLE_SEGS);
    bodyBotLoops.push(bLoop);
    bodyTopLoops.push(tLoop);
    mb.addWallLoop(bLoop, 0, zChamf0, true);
    addLoftRingWall(mb, bLoop, tLoop, zChamf0, T, true);
  }

  // 2 side linear guide bores (keyed Left/Right). Underside entry
  // chamfer: the base columns flare to r+0.85 at the deck, wider than
  // the r+slideClearance bore — a straight bore bound on the flare
  // when the body bottomed (48.9 mm³ measured on 1×1/Size 5).
  const guideBorePolys = L.guideCols.map(gc => {
    const boreR = gc.r + params.slideClearance;
    const chamfBore = Math.min(0.9, T * 0.3);
    const poly = makeCircle2D(gc.x, gc.y, boreR, 28);
    const entryPoly = makeCircle2D(gc.x, gc.y, boreR + chamfBore, 28);
    addLoftRingWall(mb, entryPoly, poly, 0, chamfBore, true);
    mb.addWallLoop(poly, chamfBore, T, true);
    return poly;
  });

  // 2 Cap-owner diagonal alignment sockets (FR & RL through-bores so Cap Plate pins seat cleanly)
  const socketPolys = L.alignPins
    .filter(p => p.owner === 'cap')
    .map(p => {
      const poly = makeCircle2D(p.x, p.y, p.r + params.slideClearance, 24);
      mb.addWallLoop(poly, 0, T, true);
      return poly;
    });

  // 2 Body-owner diagonal alignment pins (FL & RR stitched onto top surface Z = T)
  const pinFillet = 0.55;
  const bodyPinSpecs = L.alignPins.filter(p => p.owner === 'body');
  const bodyPinBaseHoles = bodyPinSpecs.map(p => makeCircle2D(p.x, p.y, p.r + pinFillet, PIN_SEGS));

  // 4 corner spring/fastener pockets on the outer wings
  // If T < 7.0 mm (Size 4 & Size 5), raise a neat Ø14.8 mm boss collar on top of the 4 outer spring ears
  // so captive M4 hex nuts / bayonet chambers always have full >= 7.6 mm structural height!
  const needsWingBoss = L.bodyWingThick > T + 0.15;
  const wingBossR = 7.6;
  const boltBoreR = 2.0 + params.boltClearance;
  const nutHexAF = L.m4NutAF + params.boltClearance * 1.1; // ~7.24 mm AF crisp drop-in fit

  const wingBotHoles = [];
  const wingTopHoles = [];

  for (const c of L.springCorners) {
    const botHole = isZeroHw
      ? makeRect2D(c.x, c.y, 8.4, 4.0) // vertical bayonet slot (90° twist locks on zNutFloor!)
      : makeCircle2D(c.x, c.y, boltBoreR, 24);
    const upperHole = isZeroHw
      ? makeCircle2D(c.x, c.y, 5.15, 28) // Ø10.3 mm rotation chamber (strictly encloses 8.4×4.0!)
      : makeHex2D(c.x, c.y, nutHexAF, 0); // captive M4 hex nut pocket (strictly encloses Ø4.44!)

    wingBotHoles.push(botHole);
    mb.addWallLoop(botHole, 0, zNutFloor, true);

    if (needsWingBoss) {
      // Stitch an integral cylindrical collar rising from Z = T to Z = L.bodyWingThick
      const bossOuter = makeCircle2D(c.x, c.y, wingBossR, 28);
      wingTopHoles.push(bossOuter);
      mb.addTriangulatedZ(upperHole, [botHole], zNutFloor, true);
      mb.addWallLoop(upperHole, zNutFloor, L.bodyWingThick, true);
      mb.addWallLoop(bossOuter, T, L.bodyWingThick, false);
      mb.addTriangulatedZ(bossOuter, [upperHole], L.bodyWingThick, true);
    } else {
      wingTopHoles.push(upperHole);
      mb.addTriangulatedZ(upperHole, [botHole], zNutFloor, true);
      mb.addWallLoop(upperHole, zNutFloor, T, true);
    }
  }

  // Engraved size + "BODY" label on front center margin (strictly clear of holes & pins)
  const labelText = `BODY ${L.cap.stencil}`;
  const labelY = -L.plateHalfY + 4.4;
  const maxLabelW = Math.max(12.0, 2 * (L.alignX - L.alignPinLargeR - 2.2));
  const textShapes = buildFittedLabelShapes(labelText, 0, labelY, maxLabelW, 2.3, 3.6, 0.56, 0.45);
  const textOuters = textShapes.map(s => s.outer);

  // Outer perimeter wall + bottom & top caps
  mb.addWallLoop(outerPoly, 0, T, false);
  for (const fh of fingerHoles) mb.addWallLoop(fh, 0, T, true);
  mb.addTriangulatedZ(
    outerPoly,
    [...bodyBotLoops, ...guideBorePolys, ...socketPolys, ...wingBotHoles, ...fingerHoles],
    0,
    false
  );
  mb.addTriangulatedZ(
    outerPoly,
    [...bodyTopLoops, ...guideBorePolys, ...socketPolys, ...wingTopHoles, ...bodyPinBaseHoles, ...textOuters, ...fingerHoles],
    T,
    true
  );
  addEngravedNormalText(mb, textShapes, T, 0.55, true);

  for (const p of bodyPinSpecs) {
    addStitchedTopPin(mb, p.x, p.y, T, p.r, L.alignPinHeight, {
      filletR: pinFillet,
      tipChamf: 1.0,
      segs: PIN_SEGS
    });
  }

  mb.ensureOutwardWinding();
  return mb;
}

// =========================================================================
// 03. CAP-RETAINER PLATE (stepped cap-catch / body-pass holes)
//     Drops onto the loaded Cap Plate (Cap-facing side down) BEFORE the
//     book-flip, trapping every cap in its 45° flare while the narrow
//     throat (Ø between body OD and cap OD) faces the Body Plate. The
//     Cap + Retainer pair flips over as one unit; on the press, bodies
//     slip through the throats and the caps engage them.
// =========================================================================
export function buildMiddlePlate(params, L) {
  const mb = new ManifoldMeshBuilder();
  // N/S finger tabs so the Retainer lifts off the Body Plate by
  // finger holes instead of an edge pinch (tabs hang clear beyond the
  // Body/Base plates, which share plateHalfY).
  const outerPoly = makeEdgeTabbedRect2D(0, 0, L.plateHalfX * 2, L.plateHalfY * 2, L.squareCornerR, [
    { edge: 'S', len: L.handleTabLen, width: L.handleTabW },
    { edge: 'N', len: L.handleTabLen, width: L.handleTabW }
  ]);
  const fingerHoles = handleFingerHoles(L, L.plateHalfY);

  const T = L.midPlateThick;
  const zFlare0 = L.midThroatLand;
  const zFlare1 = Math.min(T - 0.65, zFlare0 + L.midFlareH);
  const topChamf = Math.min(0.38, (T - zFlare1) * 0.35);
  const zChamf0 = T - topChamf;

  // 100 stepped holes: narrow body-pass throat at Z=0 -> 45° outward
  // flare -> wide cap bore -> top chamfer. Prints throat-side DOWN on
  // Z=0 with 100% zero supports; flip Cap-facing side DOWN onto the
  // loaded Cap Plate before the book-flip.
  const botHoles = [];
  const topHoles = [];
  for (let i = 0; i < L.gridCenters.length; i++) {
    const g = L.gridCenters[i];
    const throatPoly = makeCircle2D(g.x, g.y, L.midThroatR, HOLE_SEGS);
    const capPoly = makeCircle2D(g.x, g.y, L.midCapR, HOLE_SEGS);
    const mouthPoly = makeCircle2D(g.x, g.y, L.midCapR + topChamf, HOLE_SEGS);
    botHoles.push(throatPoly);
    topHoles.push(mouthPoly);

    mb.addWallLoop(throatPoly, 0, zFlare0, true);
    addLoftRingWall(mb, throatPoly, capPoly, zFlare0, zFlare1, true);
    mb.addWallLoop(capPoly, zFlare1, zChamf0, true);
    addLoftRingWall(mb, capPoly, mouthPoly, zChamf0, T, true);
  }

  // All 4 Poka-Yoke keyed alignment through-holes
  const alignHoles = L.alignPins.map(p => {
    const poly = makeCircle2D(p.x, p.y, p.r + params.slideClearance, 24);
    mb.addWallLoop(poly, 0, T, true);
    return poly;
  });

  // Engraved orientation label on the throat-side top face — visible
  // once the Retainer sits on the Cap Plate, so the user can confirm
  // the flare is down on the caps and the throats face the bodies.
  const labelText = `RETAINER ${L.cap.stencil}`;
  const labelY = -L.plateHalfY + 4.4;
  const maxLabelW = Math.max(12.0, 2 * (L.alignX - L.alignPinLargeR - 2.2));
  const textShapes = buildFittedLabelShapes(labelText, 0, labelY, maxLabelW, 2.2, 3.4, 0.54, 0.42);
  const textOuters = textShapes.map(s => s.outer);

  mb.addWallLoop(outerPoly, 0, T, false);
  for (const fh of fingerHoles) mb.addWallLoop(fh, 0, T, true);
  mb.addTriangulatedZ(outerPoly, [...botHoles, ...alignHoles, ...fingerHoles], 0, false);
  mb.addTriangulatedZ(outerPoly, [...topHoles, ...alignHoles, ...textOuters, ...fingerHoles], T, true);
  addEngravedNormalText(mb, textShapes, T, 0.55, true);

  mb.ensureOutwardWinding();
  return mb;
}

// =========================================================================
// 04. 10×10 CAPSULE CAP PLATE
// =========================================================================
export function buildCapPlate(params, L) {
  const mb = new ManifoldMeshBuilder();
  // Finger tabs live ONLY on the solid back layer (Z 0..zFloor): when
  // the plate is book-flipped they become the topmost handles, and when
  // face-up on the bench they lie flat and stabilise the plate. The
  // pocket layer keeps the plain square outline so pins / sockets /
  // pockets are untouched.
  const outerPoly = makeSquarePlatePoly(L);
  const outerBot = makeEdgeTabbedRect2D(0, 0, L.plateHalfX * 2, L.plateHalfY * 2, L.squareCornerR, [
    { edge: 'S', len: L.handleTabLen, width: L.handleTabW },
    { edge: 'N', len: L.handleTabLen, width: L.handleTabW }
  ]);
  const fingerHoles = handleFingerHoles(L, L.plateHalfY);

  const T = L.capPlateThick;
  const zFloor = L.capBackThick;
  const chamf = Math.min(0.48, L.capPocketDepth * 0.14);
  const zChamf0 = T - chamf;

  // 100 blind cap pockets (flat easy-clean floor at zFloor -> straight bore -> 45° entry chamfer)
  const pocketMouthHoles = [];
  for (let i = 0; i < L.gridCenters.length; i++) {
    const g = L.gridCenters[i];
    const borePoly = makeCircle2D(g.x, g.y, L.capHoleR, HOLE_SEGS);
    const mouthPoly = makeCircle2D(g.x, g.y, L.capHoleR + chamf, HOLE_SEGS);
    pocketMouthHoles.push(mouthPoly);

    // Direct flat pocket floor pole fan (+Z normal, CCW rim matches bore wall!)
    const pole = mb.addVertex(g.x, g.y, zFloor);
    const fIdxs = borePoly.map(p => mb.addVertex(p.x, p.y, zFloor));
    for (let s = 0; s < HOLE_SEGS; s++) {
      mb.addTriIdx(pole, fIdxs[s], fIdxs[(s + 1) % HOLE_SEGS]);
    }
    mb.addWallLoop(borePoly, zFloor, zChamf0, true);
    addLoftRingWall(mb, borePoly, mouthPoly, zChamf0, T, true);
  }

  // Cap Plate flips left-to-right (rotY = PI: local x -> -world x, local y -> world y) onto Body Plate!
  // So in Cap Plate's own face-up print frame, every world feature (wx, wy) sits at (-wx, wy):
  //   - Cap Plate PINS (world FR & RL) sit at local (-alignXY,-alignXY) Ø7.2 & (+alignXY,+alignXY) Ø5.8
  //     (exact same face-up diagonal pin layout as Body Plate, so ONE Alignment Tray locks onto BOTH!)
  //   - Cap Plate SOCKETS (receive world FL & RR) sit at local (+alignXY,-alignXY) Ø7.2 & (-alignXY,+alignXY) Ø5.8
  const socketHoles = L.alignPins
    .filter(p => p.owner === 'body')
    .map(p => {
      const poly = makeCircle2D(-p.x, p.y, p.r + params.slideClearance, 24);
      mb.addWallLoop(poly, 0, T, true);
      return poly;
    });

  // 2 Cap-owner diagonal alignment pins (stitched onto Z = T at local (-p.x, p.y))
  const pinFillet = 0.55;
  const capPinSpecs = L.alignPins
    .filter(p => p.owner === 'cap')
    .map(p => ({ ...p, lx: -p.x, ly: p.y }));
  const capPinBaseHoles = capPinSpecs.map(p => makeCircle2D(p.lx, p.ly, p.r + pinFillet, PIN_SEGS));

  // Engraved size + "CAP" label on front center lip (inner pocket side, Z = T)
  const labelText = `CAP ${L.cap.stencil}`;
  const labelY = -L.plateHalfY + 4.4;
  const maxLabelW = Math.max(12.0, 2 * (L.alignX - L.alignPinLargeR - 2.2));
  const textShapes = buildFittedLabelShapes(labelText, 0, labelY, maxLabelW, 2.3, 3.6, 0.56, 0.45);
  const textOuters = textShapes.map(s => s.outer);

  // Engraved step-by-step operating instructions on the solid outer back (Z = 0 in print frame),
  // which becomes the TOP exterior face when Cap Plate is book-flipped (rotY = PI) onto the stack!
  // Uses mirrorX = true so left-to-right text un-mirrors cleanly when flipped onto the assembled press.
  const backInstructionShapes = params.includeTopInstructions
    ? buildTopPlateInstructionShapes(L)
    : [];
  const backInstructionOuters = backInstructionShapes.map(s => s.outer);

  // Two-layer back: tabbed back layer (0..zFloor) + plain pocket layer
  // (zFloor..T), joined by the two tab-top faces at zFloor. The pocket
  // layer uses a tab-root-split outline so its wall/cap share vertices
  // with those faces (no T-junctions on the shared front/back edges).
  const outerTopSplit = splitPlateEdgesForTabs(outerPoly, handleTabHalfW(L.plateHalfX, L.squareCornerR, L.handleTabW));
  mb.addWallLoop(outerBot, 0, zFloor, false);
  mb.addWallLoop(outerTopSplit, zFloor, T, false);
  for (const fh of fingerHoles) mb.addWallLoop(fh, 0, zFloor, true);
  const tabTops = makeHandleTabTopPolys(L.plateHalfX, L.plateHalfY, L.squareCornerR, L.handleTabLen, L.handleTabW);
  // fingerHoles order is [south, north] — same as tabTops.
  tabTops.forEach((tabTop, ti) => mb.addTriangulatedZ(tabTop, [fingerHoles[ti]], zFloor, true));
  mb.addTriangulatedZ(outerBot, [...socketHoles, ...backInstructionOuters, ...fingerHoles], 0, false);
  if (backInstructionShapes.length > 0) {
    addEngravedNormalText(mb, backInstructionShapes, 0, 0.50, false);
  }
  mb.addTriangulatedZ(
    outerTopSplit,
    [...pocketMouthHoles, ...socketHoles, ...capPinBaseHoles, ...textOuters],
    T,
    true
  );
  addEngravedNormalText(mb, textShapes, T, 0.55, true);

  for (const p of capPinSpecs) {
    addStitchedTopPin(mb, p.lx, p.ly, T, p.r, L.alignPinHeight, {
      filletR: pinFillet,
      tipChamf: 1.0,
      segs: PIN_SEGS
    });
  }

  mb.ensureOutwardWinding();
  return mb;
}

/**
 * Generates watertight normal (non-split) sans-serif instruction shapes (plus title divider bar)
 * for the outer top face of the Cap Plate (printed at Z = 0 with mirrorX = true so rotY = PI
 * renders upright left-to-right text on top of the assembled press). Automatically picks full,
 * medium, or compact wording so every glyph stays crisp on a 0.4 mm nozzle from 1×1 to 12×12.
 */
function buildTopPlateInstructionShapes(L) {
  // Unobstructed central canvas strictly inside straight outer edges & clear of corner sockets
  const sideMargin = Math.max(4.5, L.plateHalfX * 0.085);
  const availW = Math.max(24.0, 2 * (L.plateHalfX - sideMargin));
  const availH = Math.max(24.0, 2 * (L.alignY - L.alignPinLargeR - 2.6));
  const gridTag = `${L.gridRows}X${L.gridCols}`;

  let title;
  let steps;
  if (availW >= 84.0) {
    title = `CAPSULE FILLER  ${L.cap.stencil}  ${gridTag}`;
    steps = [
      '1. TRAY ON CAP - LOAD CAPS',
      '2. TRAY ON BODY - LOAD BODIES',
      '3. GUARD ON BODY - FILL + TAMP',
      '4. RETAINER FACE DOWN ON CAP PLATE',
      '5. BOOK-FLIP BOTH TOGETHER ON BODY',
      '6. PRESS DOWN FLAT TO LOCK',
      '7. LIFT TOP PLATES TO EJECT'
    ];
  } else if (availW >= 58.0) {
    title = `GUIDE  ${L.cap.stencil}  ${gridTag}`;
    steps = [
      '1. LOAD CAPS IN CAP',
      '2. LOAD BODIES IN BODY',
      '3. FILL + TAMP BODIES',
      '4. RETAINER ON CAP PLATE',
      '5. FLIP BOTH TOGETHER',
      '6. PRESS FLAT + LIFT'
    ];
  } else {
    title = `GUIDE  ${L.cap.stencil} ${gridTag}`;
    steps = [
      '1. LOAD CAPS',
      '2. LOAD BODIES',
      '3. FILL + TAMP',
      '4. RETAINER ON CAP',
      '5. FLIP BOTH TO BODY',
      '6. PRESS + LIFT'
    ];
  }

  // Base proportional sans-serif typography
  const nomCharW = 3.2;
  const nomCharH = 5.0;
  const nomStroke = 0.72;
  const nomGap = 0.68;
  const titleScale = 1.08;

  const titleBoxNom = measureNormalTextBox(
    title,
    nomCharW * titleScale,
    nomCharH * titleScale,
    nomStroke * titleScale,
    nomGap * titleScale
  );
  let maxStepWNom = 0;
  for (const line of steps) {
    const b = measureNormalTextBox(line, nomCharW, nomCharH, nomStroke, nomGap);
    if (b.width > maxStepWNom) maxStepWNom = b.width;
  }
  const maxBlockWNom = Math.max(titleBoxNom.width, maxStepWNom);

  // Vertical layout in nominal units: title + divider gap + N step rows
  const titleHNom = nomCharH * titleScale;
  const dividerGapNom = nomCharH * 0.85;
  const stepPitchNom = nomCharH * 1.48;
  const totalHNom = titleHNom + dividerGapNom + (steps.length - 1) * stepPitchNom + nomCharH;

  // Uniform scale to fit comfortably within availW × availH (capped so huge 12×12 plates stay refined)
  const sW = availW / Math.max(1e-3, maxBlockWNom);
  const sH = availH / Math.max(1e-3, totalHNom);
  const s = Math.min(1.45, sW, sH);

  const cW = nomCharW * s;
  const cH = nomCharH * s;
  const st = Math.max(0.44, nomStroke * s);
  const gp = nomGap * s;

  const tW = cW * titleScale;
  const tH = cH * titleScale;
  const tSt = Math.max(0.48, st * titleScale);
  const tGp = gp * titleScale;

  const divGap = dividerGapNom * s;
  const stepPitch = stepPitchNom * s;
  const totalH = tH + divGap + (steps.length - 1) * stepPitch + cH;

  // Measure actual scaled step block width for crisp left-alignment in world (+X mirrored) space
  let blockW = measureNormalTextBox(title, tW, tH, tSt, tGp).width;
  const stepWidths = steps.map(line => {
    const w = measureNormalTextBox(line, cW, cH, st, gp).width;
    if (w > blockW) blockW = w;
    return w;
  });
  const blockHalfW = blockW * 0.5;

  const shapes = [];

  // Title centered at top (+Y)
  const yTop = totalH * 0.5;
  const yTitle = yTop - tH * 0.5;
  for (const sh of buildNormalTextShapes(title, 0, yTitle, tW, tH, tSt, tGp, 0, true)) {
    shapes.push(sh);
  }

  // Thin horizontal divider rule beneath title
  const yDivider = yTop - tH - divGap * 0.48;
  const divThick = Math.max(0.48, st * 0.82);
  shapes.push({ outer: makeRect2D(0, yDivider, blockW, divThick), holes: [] });

  // Numbered steps left-aligned along world X = -blockHalfW (local cx = blockHalfW - lineW / 2)
  const yFirstStep = yTop - tH - divGap - cH * 0.5;
  for (let i = 0; i < steps.length; i++) {
    const yLine = yFirstStep - i * stepPitch;
    const cxLocal = blockHalfW - stepWidths[i] * 0.5;
    for (const sh of buildNormalTextShapes(steps[i], cxLocal, yLine, cW, cH, st, gp, 0, true)) {
      shapes.push(sh);
    }
  }

  return shapes;
}
