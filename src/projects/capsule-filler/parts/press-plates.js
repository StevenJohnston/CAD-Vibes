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
  buildStencilTextLoops,
  addEngravedStencilPockets
} from '../../../cad/stencil-text.js';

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
 * Generates the smooth ergonomic winged perimeter polygon shared by Base Plate & Body Plate.
 */
export function makeWingedPlatePoly(L) {
  return makeRoundedRect2D(0, 0, L.wingOuterX * 2, L.squareHalf * 2, L.wingCornerR, 8);
}

/**
 * Generates the central square plate perimeter shared by Middle Plate, Cap Plate,
 * Powder Guard, and Alignment Tray.
 */
export function makeSquarePlatePoly(L) {
  return makeRoundedRect2D(0, 0, L.squareHalf * 2, L.squareHalf * 2, L.squareCornerR, 8);
}

// =========================================================================
// 01. SPRING-PRESS BASE PLATE
// =========================================================================
export function buildBasePlate(params, L) {
  const mb = new ManifoldMeshBuilder();
  const outerPoly = makeWingedPlatePoly(L);
  const isZeroHw = params.fastenerMode === 'zero-hardware';

  const zFoot = L.footPocketDepth;
  const zSeat = L.undersideTravelH;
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
  const labelY = -L.squareHalf + 4.4;
  const textLoops = buildStencilTextLoops(labelText, 0, labelY, 2.3, 3.6, 0.52, 0.45);

  addLayeredPlateWithTopExtras(mb, layers, [...colBaseHoles, ...textLoops]);
  addEngravedStencilPockets(mb, textLoops, zTop, 0.65, true);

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
  const outerPoly = makeWingedPlatePoly(L);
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

  // 2 side linear guide bores (keyed Left/Right)
  const guideBorePolys = L.guideCols.map(gc => {
    const poly = makeCircle2D(gc.x, gc.y, gc.r + params.slideClearance, 28);
    mb.addWallLoop(poly, 0, T, true);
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
  const labelY = -L.squareHalf + 4.4;
  const textLoops = buildStencilTextLoops(labelText, 0, labelY, 2.3, 3.6, 0.52, 0.45);

  // Outer perimeter wall + bottom & top caps
  mb.addWallLoop(outerPoly, 0, T, false);
  mb.addTriangulatedZ(
    outerPoly,
    [...bodyBotLoops, ...guideBorePolys, ...socketPolys, ...wingBotHoles],
    0,
    false
  );
  mb.addTriangulatedZ(
    outerPoly,
    [...bodyTopLoops, ...guideBorePolys, ...socketPolys, ...wingTopHoles, ...bodyPinBaseHoles, ...textLoops],
    T,
    true
  );
  addEngravedStencilPockets(mb, textLoops, T, 0.55, true);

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
// 03. STEPPED CAP-RETENTION MIDDLE PLATE
// =========================================================================
export function buildMiddlePlate(params, L) {
  const mb = new ManifoldMeshBuilder();
  const outerPoly = makeSquarePlatePoly(L);

  const T = L.midPlateThick;
  const zFlare0 = L.midThroatLand;
  const zFlare1 = Math.min(T - 0.65, zFlare0 + L.midFlareH);
  const topChamf = Math.min(0.38, (T - zFlare1) * 0.35);
  const zChamf0 = T - topChamf;

  // 100 stepped holes: narrow throat at Z=0 -> 45° outward flare -> wide cap bore -> top chamfer
  // Prints Body-side DOWN on Z=0 with 100% zero supports!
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

  // Engraved orientation label on Cap-facing top face so user NEVER flips it upside down!
  const labelText = `CAP UP ${L.cap.stencil}`;
  const labelY = -L.squareHalf + 4.4;
  const textLoops = buildStencilTextLoops(labelText, 0, labelY, 2.2, 3.4, 0.50, 0.42);

  mb.addWallLoop(outerPoly, 0, T, false);
  mb.addTriangulatedZ(outerPoly, [...botHoles, ...alignHoles], 0, false);
  mb.addTriangulatedZ(outerPoly, [...topHoles, ...alignHoles, ...textLoops], T, true);
  addEngravedStencilPockets(mb, textLoops, T, 0.55, true);

  mb.ensureOutwardWinding();
  return mb;
}

// =========================================================================
// 04. 10×10 CAPSULE CAP PLATE
// =========================================================================
export function buildCapPlate(params, L) {
  const mb = new ManifoldMeshBuilder();
  const outerPoly = makeSquarePlatePoly(L);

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

  // Engraved size + "CAP" label on front center lip
  const labelText = `CAP ${L.cap.stencil}`;
  const labelY = -L.squareHalf + 4.4;
  const textLoops = buildStencilTextLoops(labelText, 0, labelY, 2.3, 3.6, 0.52, 0.45);

  mb.addWallLoop(outerPoly, 0, T, false);
  mb.addTriangulatedZ(outerPoly, socketHoles, 0, false);
  mb.addTriangulatedZ(
    outerPoly,
    [...pocketMouthHoles, ...socketHoles, ...capPinBaseHoles, ...textLoops],
    T,
    true
  );
  addEngravedStencilPockets(mb, textLoops, T, 0.55, true);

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
