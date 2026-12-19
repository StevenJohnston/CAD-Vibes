/**
 * Parametric Inland Stained Glass Grinder Splash Shield — Watertight Manifold Parts.
 *
 * Supports two build modes:
 *   1. 'modular-interlock' (Default): 100% zero-support 3D-printable modular enclosure that
 *      fits standard desktop print beds (220×220, 256×256, 340×320 mm):
 *        - 4 interlocking floor quadrants with planar puzzle dovetails, integral raised U-channel
 *          wall tracks, low front spill lip, 1 grinder foot cutout + optional drip collar each,
 *          an optional material-saving center circular cutout with raised drip-dam lip, and
 *          reinforced corner buttress towers with positive alignment pegs.
 *        - 12 flat-printed interlocking wall panels (4 Back, 4 Left, 4 Right) with planar puzzle
 *          dovetails, exact rear power-cord pass-through cutout, and ergonomic 45° front-top cuts
 *          on the Left & Right side walls.
 *        - 4 staggered 90° L-channel rear corner post halves with 45° triangular inner corner spine
 *          and positive alignment peg/socket locks from floor to top corner cap.
 *        - 4 staggered front vertical U-channel bumper rail halves with positive peg/socket locks.
 *        - 2 gusseted 90° top rear corner cap brackets locking Back Wall, Side Wall & Corner Post.
 *        - Optional top perimeter & 45°-mitered front-bevel edge stiffener caps (top stays 100% OPEN!).
 *        - 2 optional snap-in cord splash grommet halves.
 *
 *   2. 'single-piece': Monolithic 1-piece watertight open-top, open-front U-enclosure with exact
 *      4 floor foot cutouts + optional drip collars, optional lipped center circular floor cutout,
 *      45° front-top side wall chamfers, self-supporting rear corner gussets/fillets, and rear
 *      power-cord hole (+ optional grommet).
 *
 * Every single mesh is built strictly single-shell watertight (0 boundary / 0 non-manifold edges).
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import { createPart } from '../../../cad/part-contract.js';
import {
  addInternalThreadWall,
  evalFdmThreadProfile
} from '../../../cad/threads.js';
import {
  ensureCCW2D,
  cleanPoly2D,
  makeCircle2D,
  makeRect2D
} from '../../../cad/geom2d.js';
import {
  buildFeaturedEdge2D,
  buildFeaturedRect2D,
  makeSeamDovetails,
  makeSeamDovetailsInSpan,
  makeArcPoints2D,
  makeCornerPostProfile2D,
  makeUChannelProfile2D
} from './dovetail-helpers.js';

/**
 * Computes all shared structural dimensions for the splash shield.
 */
export function computeShieldMetrics(params) {
  const W = params.enclosureWidth;
  const D = params.enclosureDepth;
  const H = params.enclosureHeight;
  const hw = W * 0.5;
  const hd = D * 0.5;

  const tw = params.wallThickness;
  const tf = params.floorThickness;
  const clr = params.fitClearance;
  const paneClr = params.bracePanelClearance;

  const lipOut = 3.0;
  const lipIn = 3.0;
  const panelSlotW = tw + 2.0 * paneClr;
  const slotEnd = lipOut + panelSlotW;
  const innerEnd = slotEnd + lipIn;

  const channelH = params.channelHeight;
  const frontLipH = params.frontDripLipHeight;
  const frontLipT = 3.5;

  // Grinder foot holes (4 corners on bottom floor)
  const footHoleDia = params.footDiameter + params.footClearance;
  const footHoleR = footHoleDia * 0.5;
  const footCollarWall = 2.6;
  const footCollarOuterR = footHoleR + footCollarWall;
  const footCenters = [
    { id: 'fl', label: 'Front-Left',  x: -params.footSpacingX * 0.5, y: params.footOffsetY - params.footSpacingY * 0.5 },
    { id: 'fr', label: 'Front-Right', x:  params.footSpacingX * 0.5, y: params.footOffsetY - params.footSpacingY * 0.5 },
    { id: 'bl', label: 'Back-Left',   x: -params.footSpacingX * 0.5, y: params.footOffsetY + params.footSpacingY * 0.5 },
    { id: 'br', label: 'Back-Right',  x:  params.footSpacingX * 0.5, y: params.footOffsetY + params.footSpacingY * 0.5 }
  ];

  // Center circular floor cutout + raised drip-dam lip (saves material under grinder body)
  const includeCenterCutout = Boolean(params.includeCenterCutout);
  const centerCutoutR = includeCenterCutout ? params.centerCutoutDia * 0.5 : 0.0;
  const centerCutoutLipWall = 3.0;
  const centerCutoutLipH = includeCenterCutout ? params.centerCutoutLipHeight : 0.0;
  const centerCutoutLipOuterR = includeCenterCutout ? (centerCutoutR + centerCutoutLipWall) : 0.0;

  // 45° Front-Top Side Wall Chamfer & Structural Corner Bracing
  const frontTopChamfer = params.frontTopChamfer > 0.5 ? params.frontTopChamfer : 0.0;
  const includeCornerBraces = Boolean(params.includeCornerBraces);
  const cornerGussetSize = includeCornerBraces ? params.cornerGussetSize : 0.0;

  // Safe diagonal clearance from floor inner corners to nearest foot collars
  const dxCornerToFoot = (hw - innerEnd) - params.footSpacingX * 0.5;
  const dyBackCornerToFoot = (hd - innerEnd) - (params.footOffsetY + params.footSpacingY * 0.5);
  const dyFrontCornerToFoot = (hd - (frontLipH > 0.25 ? frontLipT : 0)) + (params.footOffsetY - params.footSpacingY * 0.5);
  const maxRearFloorGusset = Math.max(0.0, (dxCornerToFoot + dyBackCornerToFoot) - (footCollarOuterR + 6.0) * Math.SQRT2);
  const maxFrontFloorGusset = Math.max(0.0, (dxCornerToFoot + dyFrontCornerToFoot) - (footCollarOuterR + 6.0) * Math.SQRT2);

  const postArm = includeCornerBraces
    ? Math.max(innerEnd + 14.0, params.cornerPostArm)
    : Math.max(innerEnd + 11.6, 22.0);
  const postInnerChamfer = includeCornerBraces
    ? Math.max(0.0, Math.min(28.0, postArm - innerEnd - 3.0, Math.max(14.0, cornerGussetSize * 0.36), maxRearFloorGusset))
    : 0.0;

  // Corner receiver buttress tower height on floor tiles (always >= channelH and >= frontLipH when braced)
  const cornerTowerH = includeCornerBraces
    ? Math.max(params.cornerTowerHeight, channelH + 14.0, frontLipH, 24.0)
    : channelH;

  // Front vertical edge rail geometry (beefed up spine + deeper wall capture scaling with cornerPostArm)
  const frontRailSpine = includeCornerBraces ? 6.0 : frontLipT;
  const frontRailDepth = includeCornerBraces
    ? Math.max(24.0, Math.min(44.0, Math.round(postArm * 0.68 * 10) / 10))
    : 15.0;
  const frontFloorGusset = includeCornerBraces
    ? Math.max(0.0, Math.min(28.0, frontRailDepth - frontLipT, Math.max(14.0, cornerGussetSize * 0.38), maxFrontFloorGusset))
    : 0.0;

  // Centerlines & inner/outer faces of vertical walls inside perimeter channels
  const xLeftCenter = -hw + lipOut + panelSlotW * 0.5;
  const xLeftInner = xLeftCenter + tw * 0.5;
  const xLeftOuter = xLeftCenter - tw * 0.5;
  const xRightCenter = hw - lipOut - panelSlotW * 0.5;
  const xRightInner = xRightCenter - tw * 0.5;
  const xRightOuter = xRightCenter + tw * 0.5;
  const yBackCenter = hd - lipOut - panelSlotW * 0.5;
  const yBackInner = yBackCenter - tw * 0.5;
  const yBackOuter = yBackCenter + tw * 0.5;

  // Separate Slide-In 45° Dovetail Watershed Drip Lip Rails & Open-Ended Lower-Wall Grooves!
  // Keeps all 12 wall panels 100% flat (inner face on Z_bed = 0 for smooth Engineering Plate finish!).
  // Both groove flanks flare at 45° upward from Z_bed = 0 (zero overhangs!), and on the Drip Lip Rail
  // the top 45° dovetail flank is collinear with the 45° watershed ramp (printing flat on Z_bed = 0)
  // while the bottom 45° dovetail flank prints strictly vertical (90°, zero overhangs, zero supports!).
  const zTrackTop = tf + channelH;
  const dripGrooveDepth = Math.min(1.8, Math.max(1.1, Math.round(tw * 0.42 * 100) / 100));
  const dripTongueDepth = Math.max(0.80, dripGrooveDepth - 0.30);
  const dripFlankClrZ = clr * Math.SQRT2;
  const dripGrooveNeckH = Math.max(3.2, 2.2 + 2.0 * dripFlankClrZ);
  const dripRoofClearZ = zTrackTop + 0.50;
  const dripSkirtInD = paneClr + lipIn + Math.max(0.35, paneClr + 0.15);
  const dripTipD = dripSkirtInD + 3.4;
  const dripMinTongueNeckTopZ = Math.max(
    dripRoofClearZ + dripSkirtInD + 3.15,
    zTrackTop + 1.8 + dripGrooveDepth + dripGrooveNeckH - dripFlankClrZ
  );
  const dripGrooveNeckTop = dripMinTongueNeckTopZ + dripFlankClrZ;
  const dripGrooveNeckBot = dripGrooveNeckTop - dripGrooveNeckH;
  const dripGrooveHeadTop = dripGrooveNeckTop + dripGrooveDepth;
  const dripGrooveHeadBot = dripGrooveNeckBot - dripGrooveDepth;
  const dripTongueNeckTop = dripGrooveNeckTop - dripFlankClrZ;
  const dripTongueNeckBot = dripGrooveNeckBot + dripFlankClrZ;
  const dripTongueHeadTop = dripTongueNeckTop + dripTongueDepth;
  const dripTongueHeadBot = dripTongueNeckBot - dripTongueDepth;
  const dripNoseTopZ = dripTongueNeckTop - dripTipD;
  const dripSkirtBotZ = Math.max(tf + 2.0, zTrackTop - 3.6);
  const dripBeakBotZ = Math.max(tf + 1.5, dripSkirtBotZ - 0.45);

  // Top edge caps & long gusseted top rear corner brackets (top stays 100% OPEN!)
  const hasTopCornerCap = includeCornerBraces;
  const hasAnyTopCap = Boolean(params.includeTopRimRails) || hasTopCornerCap;
  const topCapSpine = hasAnyTopCap ? (includeCornerBraces ? 4.4 : 3.0) : 0.0;
  const topCapH = hasAnyTopCap ? (includeCornerBraces ? 14.4 : 11.0) : 0.0;

  // Shared top-down sliding dovetail dimensions for connecting Wrap-Around Braces, Top Rim Bridges,
  // and Top Rear Corner Caps positively (invariant across all wallThickness & bracePanelClearance!)
  const topDovetailDepth = 7.5;
  const topDovetailHeadW = panelSlotW + 1.8;
  const topDovetailNeckW = Math.max(2.4, panelSlotW - 0.35);
  const topMaleNeckW = Math.max(2.0, topDovetailNeckW - 0.6 * clr);
  const topMaleHeadW = Math.max(topMaleNeckW + 1.4, topDovetailHeadW - 0.6 * clr);
  const topMaleDepth = topDovetailDepth - 0.5 * clr;
  const topFemNeckW = topDovetailNeckW + 0.6 * clr;
  const topFemHeadW = Math.min(innerEnd - 3.2, topDovetailHeadW + 0.6 * clr);
  const topFemDepth = topDovetailDepth + 0.5 * clr;

  const bedCapLim = Math.min(params.bedWidth, params.bedDepth) - 14.0;
  const rawCapArm = hasTopCornerCap
    ? Math.max(postArm + 14.0, params.cornerBraceArmLength)
    : postArm;

  // Back arm runs along Back Wall from outer corner toward X = 0 (snaps flush to X = 0 if gap < 22 mm)
  const maxBackCapArm = Math.min(bedCapLim, hw - clr * 0.5);
  let topCapBackArm = hasTopCornerCap ? Math.min(rawCapArm, maxBackCapArm) : postArm;
  if (hasTopCornerCap && (hw - topCapBackArm) < 22.0 && (hw - clr * 0.5) <= bedCapLim) {
    topCapBackArm = hw - clr * 0.5;
  }

  // Side arm runs along Side Wall from outer rear corner forward toward 45° bevel (or front rail)
  const sideTopTotalSpan = frontTopChamfer > 0.5
    ? (D - frontTopChamfer - clr)
    : (D - frontRailDepth - clr);
  const maxSideCapArm = Math.min(bedCapLim, sideTopTotalSpan);
  let topCapSideArm = hasTopCornerCap ? Math.min(rawCapArm, maxSideCapArm) : postArm;
  if (hasTopCornerCap && (sideTopTotalSpan - topCapSideArm) < 22.0 && sideTopTotalSpan <= bedCapLim) {
    topCapSideArm = sideTopTotalSpan;
  }

  const topCapArm = Math.min(topCapBackArm, topCapSideArm);
  const topCapGussetLeg = hasTopCornerCap
    ? Math.max(0.0, Math.min(cornerGussetSize, topCapArm - innerEnd - 6.0))
    : 0.0;

  // Alignment peg/socket dimensions shared across floor towers, vertical posts/rails, & top corner caps
  const postPegSize = Math.max(3.6, innerEnd * 0.42);
  const postPegH = 6.0;
  const frontPegW = Math.max(3.6, innerEnd * 0.42);
  const frontPegD = Math.max(2.6, Math.min(4.0, frontRailSpine - 2.2));
  const frontPegH = 6.0;

  // Wall panel vertical & horizontal extents (modular mode)
  const wallZBot = tf;
  const wallZTop = H - topCapSpine - (hasAnyTopCap ? paneClr * 0.5 : 0);
  const wallH = wallZTop - wallZBot;
  const wallZMid = wallZBot + wallH * 0.5;

  // Back wall spans between rear corner post slot stops
  const backX0 = -hw + innerEnd + paneClr;
  const backX1 = hw - innerEnd - paneClr;
  const backW = backX1 - backX0;

  // Side walls span from front bumper rail inner spine to rear corner post slot stop
  const sideY0 = -hd + frontRailSpine + paneClr;
  const sideY1 = hd - innerEnd - paneClr;
  const sideD = sideY1 - sideY0;

  // Clear interior cavity (between inner faces of walls / perimeter tracks)
  const innerClearWidth = W - 2 * innerEnd;
  const innerClearDepth = D - innerEnd - (frontLipH > 0.25 ? frontLipT : 0);

  // Sealed foot pockets + Angle-izer M12 T14 center threads & separate custom thread-in feet
  const sealFootPockets = Boolean(params.sealFootPockets);
  const footThreadDia = params.footThreadDia;
  const footThreadMajorR = footThreadDia * 0.5;
  const footThreadPitch = params.footThreadPitch;
  const footThreadDepth = footThreadPitch * 0.35;
  const footThreadClearance = params.footThreadClearance;
  const footThreadBossH = sealFootPockets ? params.footThreadBossHeight : 0.0;
  const includeThreadedFeet = sealFootPockets && Boolean(params.includeThreadedFeet);
  const footPadDia = params.footPadDia;
  const footPadHeight = params.footPadHeight;
  const footPadPattern = params.footPadPattern || 'smooth';

  return {
    W, D, H, hw, hd,
    tw, tf, clr, paneClr,
    lipOut, lipIn, panelSlotW, slotEnd, innerEnd, postArm,
    postInnerChamfer, cornerTowerH, frontFloorGusset,
    includeCornerBraces, cornerGussetSize,
    frontTopChamfer,
    includeCenterCutout, centerCutoutR, centerCutoutLipWall, centerCutoutLipH, centerCutoutLipOuterR,
    channelH, frontLipH, frontLipT,
    xLeftCenter, xLeftInner, xLeftOuter, xRightCenter, xRightInner, xRightOuter,
    yBackCenter, yBackInner, yBackOuter,
    dripGrooveDepth, dripTongueDepth, dripGrooveNeckH,
    dripGrooveNeckBot, dripGrooveNeckTop, dripGrooveHeadBot, dripGrooveHeadTop,
    dripTongueNeckBot, dripTongueNeckTop, dripTongueHeadBot, dripTongueHeadTop,
    dripRoofClearZ, dripSkirtInD, dripTipD,
    dripNoseTopZ, dripSkirtBotZ, dripBeakBotZ,
    hasTopCornerCap, hasAnyTopCap, topCapSpine, topCapH, topCapArm, topCapBackArm, topCapSideArm, topCapGussetLeg,
    topMaleNeckW, topMaleHeadW, topMaleDepth, topFemNeckW, topFemHeadW, topFemDepth,
    postPegSize, postPegH, frontPegW, frontPegD, frontPegH,
    wallZBot, wallZTop, wallH, wallZMid,
    backX0, backX1, backW,
    frontRailSpine, frontRailDepth,
    sideY0, sideY1, sideD,
    footHoleDia, footHoleR, footCollarWall, footCollarOuterR, footCenters,
    sealFootPockets, footThreadDia, footThreadMajorR, footThreadPitch, footThreadDepth,
    footThreadClearance, footThreadBossH, includeThreadedFeet, footPadDia, footPadHeight, footPadPattern,
    innerClearWidth, innerClearDepth
  };
}

/**
 * Helper to inject exact split points along a polygon's edges so adjacent raised regions
 * share vertex-for-vertex coincident edges (guaranteeing 0 T-junctions and 100% manifold topology).
 */
function insertSplitPointsOnPoly(poly, splitPts) {
  if (!splitPts || splitPts.length === 0) return poly;
  const out = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const A = poly[i];
    const B = poly[(i + 1) % n];
    out.push(A);

    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const lenSq = dx * dx + dy * dy;
    const len = Math.sqrt(lenSq);
    if (len < 1e-5) continue;

    const hits = [];
    for (let k = 0; k < splitPts.length; k++) {
      const P = splitPts[k];
      const px = P.x - A.x;
      const py = P.y - A.y;
      const perp = Math.abs(dx * py - dy * px) / len;
      if (perp > 1e-3) continue;
      const t = (px * dx + py * dy) / lenSq;
      if (t > 1e-4 && t < 1 - 1e-4) {
        hits.push({ t, pt: P });
      }
    }
    if (hits.length > 0) {
      hits.sort((a, b) => a.t - b.t);
      for (let h = 0; h < hits.length; h++) {
        out.push({ x: hits[h].pt.x, y: hits[h].pt.y });
      }
    }
  }
  return cleanPoly2D(out);
}

/**
 * Mirrors a 2D polygon across X = 0 and restores CCW winding.
 */
function mirrorPolyX(poly) {
  return ensureCCW2D(poly.map(p => ({ x: -p.x, y: p.y })));
}

/**
 * Builds a quarter-ring 2D polygon (CCW) centered at (0, 0) for the raised circular drip-dam
 * lip around the center floor cutout in one quadrant.
 */
function makeQuarterRingPoly2D(quadId, rInner, rOuter, segs = 22) {
  let a0, a1;
  if (quadId === 'bl') { a0 = Math.PI * 0.5; a1 = Math.PI; }
  else if (quadId === 'br') { a0 = 0; a1 = Math.PI * 0.5; }
  else if (quadId === 'fl') { a0 = Math.PI; a1 = Math.PI * 1.5; }
  else { a0 = Math.PI * 1.5; a1 = Math.PI * 2.0; }

  const outerArc = makeArcPoints2D(0, 0, rOuter, a0, a1, segs);
  const innerArc = makeArcPoints2D(0, 0, rInner, a1, a0, segs);
  return ensureCCW2D(cleanPoly2D([...outerArc, ...innerArc]));
}

/**
 * Builds a featured quadrant polygon in world XY coordinates with optional quarter-circle
 * cutout around (0, 0) and optional outer-corner chamfer or smooth concave quarter-circle cove.
 *
 * All seam dovetail specs are passed directly in exact directed-edge coordinates.
 */
function buildQuadrantPoly2D({
  quadId,
  xOuter,
  yOuter,
  rCut,
  xSeamFeats,
  ySeamFeats,
  outerCornerChamfer = 0,
  outerCornerCoveR = 0,
  coveSegs = 10,
  arcSegs = 22
}) {
  const c = outerCornerChamfer > 0.5 ? outerCornerChamfer : 0;
  const rCove = outerCornerCoveR > 0.5 ? outerCornerCoveR : 0;
  const pts = [];

  if (quadId === 'bl') {
    // X in [xOuter (<0), 0], Y in [0, yOuter (>0)]
    const xEnd = rCut > 0.5 ? -rCut : 0;
    const yStart = rCut > 0.5 ? rCut : 0;
    pts.push(...buildFeaturedEdge2D({ x: xOuter, y: 0 }, { x: xEnd, y: 0 }, ySeamFeats));
    if (rCut > 0.5) {
      const arc = makeArcPoints2D(0, 0, rCut, Math.PI, Math.PI * 0.5, arcSegs);
      for (let i = 0; i < arc.length - 1; i++) pts.push(arc[i]);
    }
    pts.push(...buildFeaturedEdge2D({ x: 0, y: yStart }, { x: 0, y: yOuter }, xSeamFeats));
    pts.push({ x: 0, y: yOuter });
    if (c > 0.5) {
      pts.push({ x: xOuter + c, y: yOuter });
      pts.push({ x: xOuter, y: yOuter - c });
    } else {
      pts.push({ x: xOuter, y: yOuter });
    }
  } else if (quadId === 'br') {
    // X in [0, xOuter (>0)], Y in [0, yOuter (>0)]
    const xStart = rCut > 0.5 ? rCut : 0;
    const yEnd = rCut > 0.5 ? rCut : 0;
    pts.push(...buildFeaturedEdge2D({ x: xStart, y: 0 }, { x: xOuter, y: 0 }, ySeamFeats));
    pts.push({ x: xOuter, y: 0 });
    if (c > 0.5) {
      pts.push({ x: xOuter, y: yOuter - c });
      pts.push({ x: xOuter - c, y: yOuter });
    } else {
      pts.push({ x: xOuter, y: yOuter });
    }
    pts.push(...buildFeaturedEdge2D({ x: 0, y: yOuter }, { x: 0, y: yEnd }, xSeamFeats));
    if (rCut > 0.5) {
      const arc = makeArcPoints2D(0, 0, rCut, Math.PI * 0.5, 0, arcSegs);
      for (let i = 0; i < arc.length - 1; i++) pts.push(arc[i]);
    }
  } else if (quadId === 'fl') {
    // X in [xOuter (<0), 0], Y in [yOuter (<0), 0]
    const yEnd = rCut > 0.5 ? -rCut : 0;
    const xStart = rCut > 0.5 ? -rCut : 0;
    if (rCove > 0.5) {
      // Smooth concave quarter-circle cove curving from (xOuter, yOuter+rCove) -> (xOuter+rCove, yOuter)
      const cove = makeArcPoints2D(xOuter + rCove, yOuter + rCove, rCove, Math.PI, Math.PI * 1.5, coveSegs);
      pts.push(...cove);
    } else if (c > 0.5) {
      pts.push({ x: xOuter + c, y: yOuter });
    } else {
      pts.push({ x: xOuter, y: yOuter });
    }
    pts.push(...buildFeaturedEdge2D({ x: 0, y: yOuter }, { x: 0, y: yEnd }, xSeamFeats));
    if (rCut > 0.5) {
      const arc = makeArcPoints2D(0, 0, rCut, Math.PI * 1.5, Math.PI, arcSegs);
      for (let i = 0; i < arc.length - 1; i++) pts.push(arc[i]);
    }
    pts.push(...buildFeaturedEdge2D({ x: xStart, y: 0 }, { x: xOuter, y: 0 }, ySeamFeats));
    pts.push({ x: xOuter, y: 0 });
    if (rCove <= 0.5 && c > 0.5) {
      pts.push({ x: xOuter, y: yOuter + c });
    }
  } else {
    // 'fr': X in [0, xOuter (>0)], Y in [yOuter (<0), 0]
    const xEnd = rCut > 0.5 ? rCut : 0;
    const yStart = rCut > 0.5 ? -rCut : 0;
    pts.push({ x: 0, y: yOuter });
    if (rCove > 0.5) {
      // Smooth concave quarter-circle cove curving from (xOuter-rCove, yOuter) -> (xOuter, yOuter+rCove)
      const cove = makeArcPoints2D(xOuter - rCove, yOuter + rCove, rCove, Math.PI * 1.5, Math.PI * 2.0, coveSegs);
      pts.push(...cove);
    } else if (c > 0.5) {
      pts.push({ x: xOuter - c, y: yOuter });
      pts.push({ x: xOuter, y: yOuter + c });
    } else {
      pts.push({ x: xOuter, y: yOuter });
    }
    pts.push(...buildFeaturedEdge2D({ x: xOuter, y: 0 }, { x: xEnd, y: 0 }, ySeamFeats));
    if (rCut > 0.5) {
      const arc = makeArcPoints2D(0, 0, rCut, 0, -Math.PI * 0.5, arcSegs);
      for (let i = 0; i < arc.length - 1; i++) pts.push(arc[i]);
    }
    pts.push(...buildFeaturedEdge2D({ x: 0, y: yStart }, { x: 0, y: yOuter }, xSeamFeats));
  }

  return ensureCCW2D(cleanPoly2D(pts));
}

/**
 * Computes exact floor seam dovetail specs in directed-edge coordinates for both `basePoly`
 * and `mainFloorExact`, guaranteeing 0.000 mm mirror-exact mating across X = 0 and Y = 0
 * even when a center circular floor cutout shortens the interior seams!
 */
function buildFloorSeamDovetails(m, quadId, hasFrontLip) {
  const isLeft = quadId === 'fl' || quadId === 'bl';
  const isBack = quadId === 'bl' || quadId === 'br';
  const hasCenter = m.includeCenterCutout && m.centerCutoutR > 5.0;
  const R = hasCenter ? m.centerCutoutR : 0;
  const hasCenterLip = hasCenter && m.centerCutoutLipH > 0.25;
  const Ro = hasCenterLip ? m.centerCutoutLipOuterR : R;

  // Canonical absolute |x| centers along Y = 0 seam (within flat interior [Ro, hw - innerEnd])
  const yAbsSpecs = makeSeamDovetailsInSpan(Ro, m.hw - m.innerEnd, 1, m.clr, {
    count: 2,
    neckW: 15.0,
    headW: 23.0,
    depth: 9.0,
    marginStart: hasCenter ? 9.0 : 22.0,
    marginEnd: 14.0
  });

  // Canonical absolute |y| centers along X = 0 seam
  const xOuterInset = isBack ? m.innerEnd : (hasFrontLip ? m.frontLipT : 0);
  const xAbsSpecs = makeSeamDovetailsInSpan(Ro, m.hd - xOuterInset, 1, m.clr, {
    count: 2,
    neckW: 15.0,
    headW: 23.0,
    depth: 9.0,
    marginStart: hasCenter ? 9.0 : 22.0,
    marginEnd: 14.0
  });

  const yDir = isBack ? -1 : 1; // Front = MALE (+1), Back = FEMALE (-1)
  const xDir = isLeft ? 1 : -1; // Left  = MALE (+1), Right = FEMALE (-1)

  const mapYSpecs = (xLimAbs, rStart) => yAbsSpecs.map(sp => {
    const absX = sp.sCenter;
    let sCenter;
    if (quadId === 'bl') sCenter = xLimAbs - absX;      // (-xLimAbs,0) -> (-rStart,0)
    else if (quadId === 'br') sCenter = absX - rStart;  // (rStart,0)   -> (xLimAbs,0)
    else if (quadId === 'fl') sCenter = absX - rStart;  // (-rStart,0)  -> (-xLimAbs,0)
    else sCenter = xLimAbs - absX;                      // (xLimAbs,0)  -> (rStart,0)
    return { ...sp, dir: yDir, sCenter };
  });

  const mapXSpecs = (yLimAbs, rStart) => xAbsSpecs.map(sp => {
    const absY = sp.sCenter;
    let sCenter;
    if (quadId === 'bl') sCenter = absY - rStart;       // (0,rStart)   -> (0,yLimAbs)
    else if (quadId === 'br') sCenter = yLimAbs - absY; // (0,yLimAbs)  -> (0,rStart)
    else if (quadId === 'fl') sCenter = yLimAbs - absY; // (0,-yLimAbs) -> (0,-rStart)
    else sCenter = absY - rStart;                       // (0,-rStart)  -> (0,-yLimAbs)
    return { ...sp, dir: xDir, sCenter };
  });

  return {
    baseY: mapYSpecs(m.hw, R),
    baseX: mapXSpecs(m.hd, R),
    mainY: mapYSpecs(m.hw - m.innerEnd, Ro),
    mainX: mapXSpecs(m.hd - xOuterInset, Ro)
  };
}

/**
 * Builds one Floor Quadrant Tile ('fl' | 'fr' | 'bl' | 'br') in CAD Z-up mm space,
 * then shifts to bed origin (Z = 0) and returns { mesh, sx, sy, sz }.
 *
 * Single-shell watertight architecture:
 *   - Base slab (Z = 0 .. tf) has 1 circular foot cutout, optional quarter-circle center cutout,
 *     and planar puzzle dovetails on X=0 & Y=0 seams
 *   - Optional raised quarter-ring drip-dam lip around the center circular cutout
 *   - Raised perimeter U-channel wall track + reinforced corner buttress tower + 45° corner gusset
 *     + positive vertical alignment peg locking into the Rear Corner Post or Front Bumper Rail!
 *   - Optional raised drip-dam collar around the grinder foot cutout
 */
/**
 * Helper: builds either a SEALED foot locator pocket with an Angle-izer M12 (T14) internal
 * helical thread bore + optional beveled center boss, OR a legacy open through-hole foot cutout.
 *
 * Returns `{ botHole, topMainHole, emitFeatures }` so both modular floor tiles and single-piece
 * enclosures stay 100% single-shell watertight with zero duplicated logic!
 */
function prepareFootPocket(mb, params, m, foot) {
  const footHole = makeCircle2D(foot.x, foot.y, m.footHoleR, 48);
  const hasCollar = params.footDripRimHeight > 0.25;
  const collarH = hasCollar ? params.footDripRimHeight : 0;
  const zCollar = m.tf + collarH;
  const collarOuter = hasCollar ? makeCircle2D(foot.x, foot.y, m.footCollarOuterR, 48) : null;

  if (!m.sealFootPockets) {
    return {
      botHole: footHole,
      topMainHole: hasCollar ? collarOuter : footHole,
      emitFeatures: () => {
        mb.addWallLoop(footHole, 0, zCollar, true);
        if (hasCollar) {
          mb.addWallLoop(collarOuter, m.tf, zCollar, false);
          mb.addTriangulatedZ(collarOuter, [footHole], zCollar, true);
        }
      }
    };
  }

  // Sealed floor under the foot + center internal FDM helical thread bore (Angle-izer M12 T14!)
  const hasBoss = m.footThreadBossH > 0.25;
  const zBossTop = m.tf + (hasBoss ? m.footThreadBossH : 0);
  const th = addInternalThreadWall(mb, {
    cx: foot.x,
    cy: foot.y,
    zLow: 0,
    zHigh: zBossTop,
    majorR: m.footThreadMajorR,
    pitch: m.footThreadPitch,
    threadDepth: m.footThreadDepth,
    clearance: m.footThreadClearance,
    chamferZ: Math.min(0.7, zBossTop * 0.15),
    segments: 36
  });

  const bossOuterR = Math.min(m.footHoleR - 2.0, th.entryR + 3.4);
  const bossChamf = hasBoss
    ? Math.min(1.0, m.footThreadBossH * 0.35, Math.max(0.0, bossOuterR - th.entryR - 1.2))
    : 0.0;
  const bossOuterPoly = hasBoss ? makeCircle2D(foot.x, foot.y, bossOuterR, 36) : null;
  const bossTopPoly = hasBoss && bossChamf > 0.15
    ? makeCircle2D(foot.x, foot.y, bossOuterR - bossChamf, 36)
    : bossOuterPoly;

  const centerTopHole = hasBoss ? bossOuterPoly : th.topLoop;

  return {
    botHole: th.botLoop,
    topMainHole: hasCollar ? collarOuter : centerTopHole,
    emitFeatures: () => {
      // 1. Retained circular grinder foot locator / drip ring rising from Z = tf to zCollar
      if (hasCollar) {
        mb.addWallLoop(collarOuter, m.tf, zCollar, false);
        mb.addTriangulatedZ(collarOuter, [footHole], zCollar, true);
        mb.addWallLoop(footHole, m.tf, zCollar, true);
        // Sealed pocket floor inside the locator ring (Z = tf)
        mb.addTriangulatedZ(footHole, [centerTopHole], m.tf, true);
      }

      // 2. Optional beveled center thread boss rising inside the hollow grinder foot cone
      if (hasBoss) {
        if (bossChamf > 0.15) {
          const zCh = zBossTop - bossChamf;
          mb.addWallLoop(bossOuterPoly, m.tf, zCh, false);
          const n = bossOuterPoly.length;
          for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            const bA = bossOuterPoly[i], bB = bossOuterPoly[j];
            const tA = bossTopPoly[i], tB = bossTopPoly[j];
            const v0 = mb.addVertex(bA.x, bA.y, zCh);
            const v1 = mb.addVertex(bB.x, bB.y, zCh);
            const v2 = mb.addVertex(tB.x, tB.y, zBossTop);
            const v3 = mb.addVertex(tA.x, tA.y, zBossTop);
            mb.addQuadIdx(v0, v1, v2, v3);
          }
          mb.addTriangulatedZ(bossTopPoly, [th.topLoop], zBossTop, true);
        } else {
          mb.addWallLoop(bossOuterPoly, m.tf, zBossTop, false);
          mb.addTriangulatedZ(bossOuterPoly, [th.topLoop], zBossTop, true);
        }
      }
    }
  };
}

/**
 * Builds one Floor Quadrant Tile ('fl' | 'fr' | 'bl' | 'br') in CAD Z-up mm space,
 * then shifts to bed origin (Z = 0) and returns { mesh, sx, sy, sz }.
 */
function buildFloorQuadrantMesh(params, m, quadId, opts = {}) {
  const { frontTowerOverrideZ = null, omitFrontPeg = false } = opts;
  const isLeft = quadId === 'fl' || quadId === 'bl';
  const isBack = quadId === 'bl' || quadId === 'br';
  const foot = m.footCenters.find(f => f.id === quadId);

  const hasCenter = m.includeCenterCutout && m.centerCutoutR > 5.0;
  const R = hasCenter ? m.centerCutoutR : 0;
  const hasCenterLip = hasCenter && m.centerCutoutLipH > 0.25;
  const Ro = hasCenterLip ? m.centerCutoutLipOuterR : R;
  const zCenterLip = m.tf + (hasCenterLip ? m.centerCutoutLipH : 0);
  const arcSegs = 22;

  const hasFrontLip = !isBack && m.frontLipH > 0.25;
  const seamFeats = buildFloorSeamDovetails(m, quadId, hasFrontLip);

  let basePoly = buildQuadrantPoly2D({
    quadId,
    xOuter: isLeft ? -m.hw : m.hw,
    yOuter: isBack ? m.hd : -m.hd,
    rCut: R,
    xSeamFeats: seamFeats.baseX,
    ySeamFeats: seamFeats.baseY,
    outerCornerChamfer: 0,
    arcSegs
  });

  const centerLipSplitPts = hasCenterLip
    ? [
        { x: isLeft ? -Ro : Ro, y: 0 },
        { x: 0, y: isBack ? Ro : -Ro }
      ]
    : [];

  const mb = new ManifoldMeshBuilder();
  const footPocket = prepareFootPocket(mb, params, m, foot);

  if (isBack) {
    // -----------------------------------------------------------------------
    // REAR FLOOR QUADRANTS (BL / BR): Integral L-Channel + Reinforced Corner Tower + Peg
    // -----------------------------------------------------------------------
    const xL = -m.hw;
    const xM = 0;
    const yM = 0;
    const yB = m.hd;
    const g = m.postInnerChamfer;
    const hasTower = m.cornerTowerH > m.channelH + 0.1;
    const arm = m.postArm;

    const trackRawL = ensureCCW2D([
      { x: xL, y: yM },
      { x: xL + m.lipOut, y: yM },
      { x: xL + m.lipOut, y: yB - m.innerEnd },
      { x: xL + m.slotEnd, y: yB - m.innerEnd },
      { x: xL + m.slotEnd, y: yM },
      { x: xL + m.innerEnd, y: yM },
      ...(g > 0.5
        ? [
            { x: xL + m.innerEnd, y: yB - m.innerEnd - g },
            { x: xL + m.innerEnd + g, y: yB - m.innerEnd }
          ]
        : [{ x: xL + m.innerEnd, y: yB - m.innerEnd }]),
      { x: xM, y: yB - m.innerEnd },
      { x: xM, y: yB - m.slotEnd },
      { x: xL + m.innerEnd, y: yB - m.slotEnd },
      { x: xL + m.innerEnd, y: yB - m.lipOut },
      { x: xM, y: yB - m.lipOut },
      { x: xM, y: yB },
      { x: xL, y: yB }
    ]);

    const towerSplitPtsL = hasTower
      ? [
          { x: xL, y: yB - arm },
          { x: xL + m.lipOut, y: yB - arm },
          { x: xL + m.slotEnd, y: yB - arm },
          { x: xL + m.innerEnd, y: yB - arm },
          { x: xL + arm, y: yB },
          { x: xL + arm, y: yB - m.lipOut },
          { x: xL + arm, y: yB - m.slotEnd },
          { x: xL + arm, y: yB - m.innerEnd }
        ]
      : [];

    const trackSplitL = hasTower ? insertSplitPointsOnPoly(trackRawL, towerSplitPtsL) : trackRawL;
    const trackPoly = isLeft ? trackSplitL : mirrorPolyX(trackSplitL);

    const baseSplitPtsL = [
      { x: xL + m.lipOut, y: yM },
      { x: xL + m.slotEnd, y: yM },
      { x: xL + m.innerEnd, y: yM },
      { x: xM, y: yB - m.innerEnd },
      { x: xM, y: yB - m.slotEnd },
      { x: xM, y: yB - m.lipOut },
      ...(hasTower ? [{ x: xL, y: yB - arm }, { x: xL + arm, y: yB }] : [])
    ];
    const baseSplitPts = [
      ...(isLeft ? baseSplitPtsL : baseSplitPtsL.map(p => ({ x: -p.x, y: p.y }))),
      ...centerLipSplitPts
    ];
    basePoly = insertSplitPointsOnPoly(basePoly, baseSplitPts);

    const slotSideFloorL = ensureCCW2D([
      { x: xL + m.lipOut, y: yM },
      { x: xL + m.slotEnd, y: yM },
      { x: xL + m.slotEnd, y: yB - m.innerEnd },
      { x: xL + m.lipOut, y: yB - m.innerEnd }
    ]);
    const slotBackFloorL = ensureCCW2D([
      { x: xL + m.innerEnd, y: yB - m.slotEnd },
      { x: xM, y: yB - m.slotEnd },
      { x: xM, y: yB - m.lipOut },
      { x: xL + m.innerEnd, y: yB - m.lipOut }
    ]);
    const slotSideFloor = insertSplitPointsOnPoly(
      isLeft ? slotSideFloorL : mirrorPolyX(slotSideFloorL),
      hasTower
        ? [
            { x: isLeft ? (xL + m.lipOut) : -(xL + m.lipOut), y: yB - arm },
            { x: isLeft ? (xL + m.slotEnd) : -(xL + m.slotEnd), y: yB - arm }
          ]
        : []
    );
    const slotBackFloor = insertSplitPointsOnPoly(
      isLeft ? slotBackFloorL : mirrorPolyX(slotBackFloorL),
      hasTower
        ? [
            { x: isLeft ? (xL + arm) : -(xL + arm), y: yB - m.lipOut },
            { x: isLeft ? (xL + arm) : -(xL + arm), y: yB - m.slotEnd }
          ]
        : []
    );

    let mainFloorExact = buildQuadrantPoly2D({
      quadId,
      xOuter: isLeft ? (xL + m.innerEnd) : (m.hw - m.innerEnd),
      yOuter: yB - m.innerEnd,
      rCut: Ro,
      xSeamFeats: seamFeats.mainX,
      ySeamFeats: seamFeats.mainY,
      outerCornerChamfer: g,
      arcSegs
    });
    if (hasTower) {
      mainFloorExact = insertSplitPointsOnPoly(mainFloorExact, [
        { x: isLeft ? (xL + m.innerEnd) : (m.hw - m.innerEnd), y: yB - arm },
        { x: isLeft ? (xL + arm) : (m.hw - arm), y: yB - m.innerEnd }
      ]);
    }

    const zTrack = m.tf + m.channelH;
    const zTower = m.tf + m.cornerTowerH;

    // 1. Base bottom cap (Z = 0) & outer side walls (Z = 0 .. tf)
    mb.addTriangulatedZ(basePoly, [footPocket.botHole], 0, false);
    mb.addWallLoop(basePoly, 0, m.tf, false);

    // 2. Exposed top floor surfaces at Z = tf
    mb.addTriangulatedZ(mainFloorExact, [footPocket.topMainHole], m.tf, true);
    mb.addTriangulatedZ(slotSideFloor, [], m.tf, true);
    mb.addTriangulatedZ(slotBackFloor, [], m.tf, true);

    // 3. Raised perimeter L-channel track + optional raised rear corner buttress tower + alignment peg
    mb.addWallLoop(trackPoly, m.tf, zTrack, false);

    if (!hasTower) {
      if (m.includeCornerBraces) {
        const pegCX = isLeft ? (xL + m.innerEnd * 0.5) : (m.hw - m.innerEnd * 0.5);
        const pegCY = yB - m.innerEnd * 0.5;
        const pegPoly = makeRect2D(pegCX, pegCY, m.postPegSize, m.postPegSize);
        mb.addTriangulatedZ(trackPoly, [pegPoly], zTrack, true);
        mb.addWallLoop(pegPoly, zTrack, zTrack + m.postPegH, false);
        mb.addTriangulatedZ(pegPoly, [], zTrack + m.postPegH, true);
      } else {
        mb.addTriangulatedZ(trackPoly, [], zTrack, true);
      }
    } else {
      // Four straight track tail lips cap flat at Z = zTrack
      const tailSideOutL = ensureCCW2D([
        { x: xL, y: yM }, { x: xL + m.lipOut, y: yM },
        { x: xL + m.lipOut, y: yB - arm }, { x: xL, y: yB - arm }
      ]);
      const tailSideInL = ensureCCW2D([
        { x: xL + m.slotEnd, y: yM }, { x: xL + m.innerEnd, y: yM },
        { x: xL + m.innerEnd, y: yB - arm }, { x: xL + m.slotEnd, y: yB - arm }
      ]);
      const tailBackOutL = ensureCCW2D([
        { x: xL + arm, y: yB - m.lipOut }, { x: xM, y: yB - m.lipOut },
        { x: xM, y: yB }, { x: xL + arm, y: yB }
      ]);
      const tailBackInL = ensureCCW2D([
        { x: xL + arm, y: yB - m.innerEnd }, { x: xM, y: yB - m.innerEnd },
        { x: xM, y: yB - m.slotEnd }, { x: xL + arm, y: yB - m.slotEnd }
      ]);
      for (const tailL of [tailSideOutL, tailSideInL, tailBackOutL, tailBackInL]) {
        mb.addTriangulatedZ(isLeft ? tailL : mirrorPolyX(tailL), [], zTrack, true);
      }

      // Corner buttress tower (matches corner post cross-section!) rises from zTrack to zTower
      const towerRawL = ensureCCW2D([
        { x: xL, y: yB - arm },
        { x: xL + m.lipOut, y: yB - arm },
        { x: xL + m.lipOut, y: yB - m.innerEnd },
        { x: xL + m.slotEnd, y: yB - m.innerEnd },
        { x: xL + m.slotEnd, y: yB - arm },
        { x: xL + m.innerEnd, y: yB - arm },
        ...(g > 0.5
          ? [
              { x: xL + m.innerEnd, y: yB - m.innerEnd - g },
              { x: xL + m.innerEnd + g, y: yB - m.innerEnd }
            ]
          : [{ x: xL + m.innerEnd, y: yB - m.innerEnd }]),
        { x: xL + arm, y: yB - m.innerEnd },
        { x: xL + arm, y: yB - m.slotEnd },
        { x: xL + m.innerEnd, y: yB - m.slotEnd },
        { x: xL + m.innerEnd, y: yB - m.lipOut },
        { x: xL + arm, y: yB - m.lipOut },
        { x: xL + arm, y: yB },
        { x: xL, y: yB }
      ]);
      const towerPoly = isLeft ? towerRawL : mirrorPolyX(towerRawL);
      const pegCX = isLeft ? (xL + m.innerEnd * 0.5) : (m.hw - m.innerEnd * 0.5);
      const pegCY = yB - m.innerEnd * 0.5;
      const pegPoly = makeRect2D(pegCX, pegCY, m.postPegSize, m.postPegSize);

      mb.addWallLoop(towerPoly, zTrack, zTower, false);
      mb.addTriangulatedZ(towerPoly, [pegPoly], zTower, true);
      mb.addWallLoop(pegPoly, zTower, zTower + m.postPegH, false);
      mb.addTriangulatedZ(pegPoly, [], zTower + m.postPegH, true);
    }

    // 4. Optional raised quarter-ring drip lip around center floor cutout
    if (hasCenterLip) {
      const lipPoly = makeQuarterRingPoly2D(quadId, R, Ro, arcSegs);
      mb.addWallLoop(lipPoly, m.tf, zCenterLip, false);
      mb.addTriangulatedZ(lipPoly, [], zCenterLip, true);
    }

    // 5. Foot pocket ring, sealed floor & center M12 T14 internal threads (or open cutout)
    footPocket.emitFeatures();
  } else {
    // -----------------------------------------------------------------------
    // FRONT FLOOR QUADRANTS (FL / FR): Side U-Channel + Monolithic Front Corner Tower
    // + Smooth Concave Quarter-Circle Floor Cove + Curved Swept Front-Lip Buttress Ramp!
    // (When merged with lower front rail, rises seamlessly right up to the 45° wrap brace!)
    // -----------------------------------------------------------------------
    const xL = -m.hw;
    const xM = 0;
    const yF = -m.hd;
    const yM = 0;
    const yLipIn = hasFrontLip ? (yF + m.frontLipT) : yF;
    const ySpineEnd = yF + m.frontRailSpine;
    const yTowerEnd = yF + m.frontRailDepth;
    const hasTower = m.includeCornerBraces;

    const zTrack = m.tf + m.channelH;
    const zFrontLip = m.tf + m.frontLipH;
    const zTower = frontTowerOverrideZ !== null ? frontTowerOverrideZ : (m.tf + m.cornerTowerH);

    // Smooth concave quarter-circle cove tucked flush into the interior front corner (when front lip is present)
    const coveSegs = 10;
    const rCove = (hasTower && hasFrontLip && m.frontFloorGusset > 2.0)
      ? Math.max(0.0, Math.min(14.0, m.frontFloorGusset * 0.65, yTowerEnd - yLipIn - 1.5))
      : 0.0;
    const hasCove = rCove > 1.5;

    // Smooth concave quarter-ellipse buttress ramp rising along the front lip (Y in [yF, yRampIn])
    // tangent horizontally to the front lip (or floor) and curving smoothly up into the corner tower!
    const zRampBase = hasFrontLip ? zFrontLip : m.tf;
    const availRampH = zTower - zRampBase;
    const hasRamp = hasTower && m.frontFloorGusset > 2.0 && availRampH >= 8.0;
    const zRampTop = hasRamp ? Math.min(zTower - 2.0, zRampBase + Math.min(40.0, availRampH * 0.84)) : zRampBase;
    const rampH = hasRamp ? (zRampTop - zRampBase) : 0.0;
    const rampW = hasRamp
      ? Math.max(
          hasCove ? (rCove + 3.0) : 8.0,
          Math.min(26.0, m.frontFloorGusset, rampH * 0.85, (m.hw - m.innerEnd) - 12.0)
        )
      : 0.0;
    const yRampIn = yF + m.frontLipT; // clean 3.5 mm wide curved buttress rib flush with front edge!

    // Helper: points along the smooth concave cove from (xL+innerEnd+rCove, yLipIn) -> (xL+innerEnd, yLipIn+rCove)
    const coveArcL = hasCove
      ? makeArcPoints2D(xL + m.innerEnd + rCove, yLipIn + rCove, rCove, Math.PI * 1.5, Math.PI, coveSegs)
      : [{ x: xL + m.innerEnd, y: yLipIn }];

    // Region A: Clean Rectangular U-Channel Front Corner Tower (matches front_rail_left 100% flush!)
    const frontTowerRawL = ensureCCW2D([
      { x: xL, y: yF },
      { x: xL + m.innerEnd, y: yF },
      ...(hasRamp || hasFrontLip ? [{ x: xL + m.innerEnd, y: yRampIn }] : []),
      ...(hasCove ? [{ x: xL + m.innerEnd, y: yLipIn + rCove }] : []),
      { x: xL + m.innerEnd, y: yTowerEnd },
      { x: xL + m.slotEnd, y: yTowerEnd },
      { x: xL + m.slotEnd, y: ySpineEnd },
      { x: xL + m.lipOut, y: ySpineEnd },
      { x: xL + m.lipOut, y: yTowerEnd },
      { x: xL, y: yTowerEnd }
    ]);

    // Region B: Remaining straight Side Track Lips behind yTowerEnd (Y in [yTowerEnd, 0])
    const tailSideOutL = ensureCCW2D([
      { x: xL, y: yTowerEnd }, { x: xL + m.lipOut, y: yTowerEnd },
      { x: xL + m.lipOut, y: yM }, { x: xL, y: yM }
    ]);
    const tailSideInL = ensureCCW2D([
      { x: xL + m.slotEnd, y: yTowerEnd }, { x: xL + m.innerEnd, y: yTowerEnd },
      { x: xL + m.innerEnd, y: yM }, { x: xL + m.slotEnd, y: yM }
    ]);

    // Union of A + B (Full side U-channel track)
    const trackABRawL = ensureCCW2D([
      { x: xL, y: yF },
      { x: xL + m.innerEnd, y: yF },
      ...(hasRamp || hasFrontLip ? [{ x: xL + m.innerEnd, y: yRampIn }] : []),
      ...(hasCove ? [{ x: xL + m.innerEnd, y: yLipIn + rCove }] : []),
      { x: xL + m.innerEnd, y: yM },
      { x: xL + m.slotEnd, y: yM },
      { x: xL + m.slotEnd, y: ySpineEnd },
      { x: xL + m.lipOut, y: ySpineEnd },
      { x: xL + m.lipOut, y: yM },
      { x: xL, y: yM }
    ]);

    // Region C: Front Spill Lip (+ smooth concave floor cove at the corner!)
    const frontLipRawL = hasFrontLip
      ? ensureCCW2D([
          { x: xL + m.innerEnd, y: yF },
          ...(hasRamp ? [{ x: xL + m.innerEnd + rampW, y: yF }] : []),
          { x: xM, y: yF },
          { x: xM, y: yLipIn },
          ...(hasRamp ? [{ x: xL + m.innerEnd + rampW, y: yLipIn }] : []),
          ...coveArcL,
          ...(hasCove ? [{ x: xL + m.innerEnd, y: yLipIn }] : [])
        ])
      : null;

    // Region C exposed cap at Z = zFrontLip (excludes the ramp footprint [x0..x0+rampW] × [yF..yLipIn]!)
    const frontLipCapRawL = hasFrontLip
      ? (hasRamp
          ? ensureCCW2D([
              { x: xL + m.innerEnd + rampW, y: yF },
              { x: xM, y: yF },
              { x: xM, y: yLipIn },
              { x: xL + m.innerEnd + rampW, y: yLipIn }
            ])
          : frontLipRawL)
      : null;

    // Smooth concave floor cove cap at Z = zFrontLip (when hasRamp && hasCove, sits cleanly behind yLipIn!)
    const coveOnlyCapRawL = (hasFrontLip && hasRamp && hasCove)
      ? ensureCCW2D([
          { x: xL + m.innerEnd, y: yLipIn },
          ...coveArcL
        ])
      : null;

    // Union of A + B + C (used from Z = tf .. zLo when hasFrontLip)
    const unionABCRawL = hasFrontLip
      ? ensureCCW2D([
          { x: xL, y: yF },
          ...(hasRamp ? [{ x: xL + m.innerEnd + rampW, y: yF }] : []),
          { x: xM, y: yF },
          { x: xM, y: yLipIn },
          ...(hasRamp ? [{ x: xL + m.innerEnd + rampW, y: yLipIn }] : []),
          ...coveArcL,
          { x: xL + m.innerEnd, y: yM },
          { x: xL + m.slotEnd, y: yM },
          { x: xL + m.slotEnd, y: ySpineEnd },
          { x: xL + m.lipOut, y: ySpineEnd },
          { x: xL + m.lipOut, y: yM },
          { x: xL, y: yM }
        ])
      : null;

    // Union of A + C (used when hasTower && hasFrontLip && zFrontLip > zTrack)
    const unionACRawL = hasFrontLip
      ? ensureCCW2D([
          { x: xL, y: yF },
          ...(hasRamp ? [{ x: xL + m.innerEnd + rampW, y: yF }] : []),
          { x: xM, y: yF },
          { x: xM, y: yLipIn },
          ...(hasRamp ? [{ x: xL + m.innerEnd + rampW, y: yLipIn }] : []),
          ...coveArcL,
          { x: xL + m.innerEnd, y: yTowerEnd },
          { x: xL + m.slotEnd, y: yTowerEnd },
          { x: xL + m.slotEnd, y: ySpineEnd },
          { x: xL + m.lipOut, y: ySpineEnd },
          { x: xL + m.lipOut, y: yTowerEnd },
          { x: xL, y: yTowerEnd }
        ])
      : null;

    const slotSideFloorRawL = ensureCCW2D([
      { x: xL + m.lipOut, y: ySpineEnd },
      { x: xL + m.slotEnd, y: ySpineEnd },
      { x: xL + m.slotEnd, y: yM },
      { x: xL + m.lipOut, y: yM }
    ]);

    const towerEdgeSplitsL = hasTower
      ? [
          { x: xL, y: yTowerEnd },
          { x: xL + m.lipOut, y: yTowerEnd },
          { x: xL + m.slotEnd, y: yTowerEnd },
          { x: xL + m.innerEnd, y: yTowerEnd }
        ]
      : [];

    const baseSplitPtsL = [
      { x: xL + m.lipOut, y: yM },
      { x: xL + m.slotEnd, y: yM },
      { x: xL + m.innerEnd, y: yM },
      { x: xL + m.innerEnd, y: yF },
      ...(hasRamp ? [{ x: xL + m.innerEnd + rampW, y: yF }] : []),
      ...(hasFrontLip ? [{ x: xM, y: yLipIn }] : []),
      ...(hasTower ? [{ x: xL, y: yTowerEnd }] : [])
    ];
    const baseSplitPts = [
      ...(isLeft ? baseSplitPtsL : baseSplitPtsL.map(p => ({ x: -p.x, y: p.y }))),
      ...centerLipSplitPts
    ];
    basePoly = insertSplitPointsOnPoly(basePoly, baseSplitPts);

    const slotSideFloor = insertSplitPointsOnPoly(
      isLeft ? slotSideFloorRawL : mirrorPolyX(slotSideFloorRawL),
      hasTower
        ? [
            { x: isLeft ? (xL + m.lipOut) : -(xL + m.lipOut), y: yTowerEnd },
            { x: isLeft ? (xL + m.slotEnd) : -(xL + m.slotEnd), y: yTowerEnd }
          ]
        : []
    );

    let mainFloorExact = buildQuadrantPoly2D({
      quadId,
      xOuter: isLeft ? (xL + m.innerEnd) : (m.hw - m.innerEnd),
      yOuter: yLipIn,
      rCut: Ro,
      xSeamFeats: seamFeats.mainX,
      ySeamFeats: seamFeats.mainY,
      outerCornerCoveR: rCove,
      coveSegs,
      arcSegs
    });
    // When !hasFrontLip && hasRamp, notch out the 3.5 mm × rampW ramp footprint from mainFloorExact!
    if (!hasFrontLip && hasRamp) {
      const x0W = isLeft ? (xL + m.innerEnd) : (m.hw - m.innerEnd);
      const x1W = isLeft ? (x0W + rampW) : (x0W - rampW);
      // Replace corner vertex (x0W, yF) with 3-vertex step around [x0W..x1W] × [yF..yRampIn]
      const notched = [];
      for (let i = 0; i < mainFloorExact.length; i++) {
        const pt = mainFloorExact[i];
        if (Math.abs(pt.x - x0W) < 1e-3 && Math.abs(pt.y - yF) < 1e-3) {
          if (isLeft) {
            notched.push({ x: x0W, y: yRampIn }, { x: x1W, y: yRampIn }, { x: x1W, y: yF });
          } else {
            notched.push({ x: x1W, y: yF }, { x: x1W, y: yRampIn }, { x: x0W, y: yRampIn });
          }
        } else {
          notched.push(pt);
        }
      }
      mainFloorExact = ensureCCW2D(cleanPoly2D(notched));
    }
    const floorMainSplits = [];
    if (hasTower) {
      floorMainSplits.push({ x: isLeft ? (xL + m.innerEnd) : (m.hw - m.innerEnd), y: yTowerEnd });
    }
    if (hasFrontLip && hasRamp) {
      floorMainSplits.push({ x: isLeft ? (xL + m.innerEnd + rampW) : -(xL + m.innerEnd + rampW), y: yLipIn });
    }
    if (floorMainSplits.length > 0) {
      mainFloorExact = insertSplitPointsOnPoly(mainFloorExact, floorMainSplits);
    }

    // 1. Base bottom cap (Z = 0) & perimeter walls (Z = 0 .. tf)
    mb.addTriangulatedZ(basePoly, [footPocket.botHole], 0, false);
    mb.addWallLoop(basePoly, 0, m.tf, false);

    // 2. Exposed flat floor surfaces at Z = tf
    mb.addTriangulatedZ(slotSideFloor, [], m.tf, true);
    mb.addTriangulatedZ(mainFloorExact, [footPocket.topMainHole], m.tf, true);

    const sideMap = (polyL) => (isLeft ? polyL : mirrorPolyX(polyL));
    const frontPegPoly = (hasTower && !omitFrontPeg)
      ? makeRect2D(
          isLeft ? (xL + m.innerEnd * 0.5) : (m.hw - m.innerEnd * 0.5),
          yF + m.frontRailSpine * 0.5,
          m.frontPegW,
          m.frontPegD
        )
      : null;

    const emitTowerCapWithPeg = (polyL, zTop) => {
      const poly = sideMap(polyL);
      if (frontPegPoly) {
        mb.addTriangulatedZ(poly, [frontPegPoly], zTop, true);
        mb.addWallLoop(frontPegPoly, zTop, zTop + m.frontPegH, false);
        mb.addTriangulatedZ(frontPegPoly, [], zTop + m.frontPegH, true);
      } else {
        mb.addTriangulatedZ(poly, [], zTop, true);
      }
    };

    // Helper: emits a wall loop for a CCW polygon while omitting a single shared segment
    // (between Tower & Ramp on X = ±(xL + innerEnd), Y in [yF, yRampIn]) so they merge 100% manifold!
    const emitWallLoopSkipRampSeam = (polyCCW, z0, z1) => {
      const xSeam = isLeft ? (xL + m.innerEnd) : -(xL + m.innerEnd);
      const n = polyCCW.length;
      for (let i = 0; i < n; i++) {
        const A = polyCCW[i];
        const B = polyCCW[(i + 1) % n];
        const onSeamX = Math.abs(A.x - xSeam) < 1e-3 && Math.abs(B.x - xSeam) < 1e-3;
        const onSeamY =
          (Math.abs(A.y - yF) < 1e-3 && Math.abs(B.y - yRampIn) < 1e-3) ||
          (Math.abs(A.y - yRampIn) < 1e-3 && Math.abs(B.y - yF) < 1e-3);
        if (onSeamX && onSeamY) continue;
        const v0 = mb.addVertex(A.x, A.y, z0);
        const v1 = mb.addVertex(B.x, B.y, z0);
        const v2 = mb.addVertex(B.x, B.y, z1);
        const v3 = mb.addVertex(A.x, A.y, z1);
        mb.addQuadIdx(v0, v1, v2, v3);
      }
    };

    // Helper: emits the Sculpted Concave Quarter-Ellipse Front-Lip Buttress Ramp (Z = zRampBase .. zRampTop)!
    // Smoothly sweeps tangent from horizontal at the front lip (or floor) up to vertical against the corner tower!
    const emitCurvedFrontRamp = () => {
      const rampSegs = 12;
      const x0 = isLeft ? (xL + m.innerEnd) : -(xL + m.innerEnd);
      const sgn = isLeft ? 1 : -1;
      const xEnd = x0 + sgn * rampW;

      // Profile points along the smooth concave quarter-ellipse from (xEnd, zRampBase) up to (x0, zRampTop)
      const curvePts = [];
      for (let k = 0; k <= rampSegs; k++) {
        const th = (k / rampSegs) * (Math.PI * 0.5);
        const x = x0 + sgn * (rampW * (1.0 - Math.sin(th)));
        const z = zRampBase + rampH * (1.0 - Math.cos(th));
        curvePts.push({ x, z });
      }

      // 2D XZ side polygon (CCW in XZ): base (x0, zRampBase) -> (xEnd, zRampBase) -> curvePts -> (x0, zRampTop)
      // Include split vertex at (x0 + sgn*rCove, zRampBase) on the inner face and at (x0, zTrack) on the
      // tower seam whenever zTrack falls strictly inside (zRampBase, zRampTop)!
      const buildSideXZ = (includeCoveSplit) => {
        const pts = [{ x: x0, y: zRampBase }];
        if (includeCoveSplit && hasCove) {
          pts.push({ x: x0 + sgn * rCove, y: zRampBase });
        }
        for (let k = 0; k < curvePts.length; k++) {
          pts.push({ x: curvePts[k].x, y: curvePts[k].z });
        }
        if (zTrack > zRampBase + 1e-3 && zTrack < zRampTop - 1e-3) {
          pts.push({ x: x0, y: zTrack });
        }
        return ensureCCW2D(cleanPoly2D(pts));
      };

      const addRampXZ = (polyXZ, yVal, facePlusY) => {
        const tmp = new ManifoldMeshBuilder();
        tmp.addTriangulatedZ(polyXZ, [], 0, !facePlusY);
        mb.appendMapped(tmp, (tx, tz) => [tx, yVal, tz], false);
      };

      // Front face (Y = yF, normal -Y) & Inner face (Y = yRampIn, normal +Y)
      addRampXZ(buildSideXZ(false), yF, false);
      addRampXZ(buildSideXZ(true), yRampIn, true);

      // Curved concave top surface (N quads spanning Y in [yF, yRampIn], outward normal +Z / +sgn*X)
      for (let k = 0; k < curvePts.length - 1; k++) {
        const pA = curvePts[k];
        const pB = curvePts[k + 1];
        const v0 = mb.addVertex(pA.x, yF, pA.z);
        const v1 = mb.addVertex(pA.x, yRampIn, pA.z);
        const v2 = mb.addVertex(pB.x, yRampIn, pB.z);
        const v3 = mb.addVertex(pB.x, yF, pB.z);
        if (isLeft) mb.addQuadIdx(v0, v1, v2, v3);
        else mb.addQuadIdx(v0, v3, v2, v1);
      }
    };

    // Helper: extrudes a wall loop from zFrom to zTo while seamlessly merging the Curved Front Ramp
    // whenever [zFrom, zTo] overlaps [zRampBase, zRampTop]!
    const emitTowerWallRange = (polyCCW, zFrom, zTo) => {
      if (zTo <= zFrom + 1e-4) return;
      if (!hasRamp || zTo <= zRampBase + 1e-4 || zFrom >= zRampTop - 1e-4) {
        mb.addWallLoop(polyCCW, zFrom, zTo, false);
        return;
      }
      const zA = Math.max(zFrom, zRampBase);
      const zB = Math.min(zTo, zRampTop);
      if (zA > zFrom + 1e-4) mb.addWallLoop(polyCCW, zFrom, zA, false);
      if (zB > zA + 1e-4) emitWallLoopSkipRampSeam(polyCCW, zA, zB);
      if (zTo > zB + 1e-4) mb.addWallLoop(polyCCW, zB, zTo, false);
    };

    // 3. Exact height-sorted raised walls (Side Track + Front Lip/Cove + Corner Tower + Curved Ramp)
    if (!hasTower) {
      if (!hasFrontLip) {
        const trackPoly = sideMap(trackABRawL);
        mb.addWallLoop(trackPoly, m.tf, zTrack, false);
        mb.addTriangulatedZ(trackPoly, [], zTrack, true);
      } else {
        const unionSplitL = insertSplitPointsOnPoly(unionABCRawL, [{ x: xL + m.innerEnd, y: yF }]);
        const trackSplitL = insertSplitPointsOnPoly(trackABRawL, [{ x: xL + m.innerEnd, y: yLipIn }]);
        const zLo = Math.min(zTrack, zFrontLip);
        const zHi = Math.max(zTrack, zFrontLip);

        mb.addWallLoop(sideMap(unionSplitL), m.tf, zLo, false);
        if (Math.abs(zHi - zLo) <= 0.1) {
          mb.addTriangulatedZ(sideMap(unionSplitL), [], zLo, true);
        } else if (zTrack > zFrontLip) {
          mb.addTriangulatedZ(sideMap(frontLipRawL), [], zLo, true);
          mb.addWallLoop(sideMap(trackSplitL), zLo, zHi, false);
          mb.addTriangulatedZ(sideMap(trackSplitL), [], zHi, true);
        } else {
          mb.addTriangulatedZ(sideMap(trackSplitL), [], zLo, true);
          mb.addWallLoop(sideMap(frontLipRawL), zLo, zHi, false);
          mb.addTriangulatedZ(sideMap(frontLipRawL), [], zHi, true);
        }
      }
    } else if (!hasFrontLip) {
      // Braced mode, flush front (no front lip): zTower > zTrack, curved ramp starts at Z = tf
      const abSplitL = insertSplitPointsOnPoly(trackABRawL, towerEdgeSplitsL);
      emitTowerWallRange(sideMap(abSplitL), m.tf, zTrack);
      mb.addTriangulatedZ(sideMap(tailSideOutL), [], zTrack, true);
      mb.addTriangulatedZ(sideMap(tailSideInL), [], zTrack, true);
      emitTowerWallRange(sideMap(frontTowerRawL), zTrack, zTower);
      emitTowerCapWithPeg(frontTowerRawL, zTower);
      if (hasRamp) emitCurvedFrontRamp();
    } else {
      // Braced mode with front spill lip + smooth concave cove + curved buttress ramp
      const abcSplitL = insertSplitPointsOnPoly(unionABCRawL, [
        { x: xL + m.innerEnd, y: yF },
        ...towerEdgeSplitsL
      ]);
      const abSplitL = insertSplitPointsOnPoly(trackABRawL, towerEdgeSplitsL);
      const acSplitL = insertSplitPointsOnPoly(unionACRawL, [
        { x: xL + m.innerEnd, y: yF }
      ]);

      const zLo = Math.min(zTrack, zFrontLip);
      const zMid = Math.max(zTrack, zFrontLip);

      const emitFrontLipAndCoveCaps = (zCap) => {
        mb.addTriangulatedZ(sideMap(frontLipCapRawL), [], zCap, true);
        if (coveOnlyCapRawL) {
          mb.addTriangulatedZ(sideMap(coveOnlyCapRawL), [], zCap, true);
        }
      };

      mb.addWallLoop(sideMap(abcSplitL), m.tf, zLo, false);

      if (Math.abs(zMid - zLo) <= 0.1) {
        emitFrontLipAndCoveCaps(zLo);
        mb.addTriangulatedZ(sideMap(tailSideOutL), [], zLo, true);
        mb.addTriangulatedZ(sideMap(tailSideInL), [], zLo, true);
        if (zTower > zLo + 0.1) {
          emitTowerWallRange(sideMap(frontTowerRawL), zLo, zTower);
          emitTowerCapWithPeg(frontTowerRawL, zTower);
        } else {
          emitTowerCapWithPeg(frontTowerRawL, zLo);
        }
      } else if (zTrack > zFrontLip) {
        // Common default: zFrontLip (10) < zTrack (14) < zTower (52)
        emitFrontLipAndCoveCaps(zFrontLip);
        emitTowerWallRange(sideMap(abSplitL), zFrontLip, zTrack);
        mb.addTriangulatedZ(sideMap(tailSideOutL), [], zTrack, true);
        mb.addTriangulatedZ(sideMap(tailSideInL), [], zTrack, true);
        if (zTower > zTrack + 0.1) {
          emitTowerWallRange(sideMap(frontTowerRawL), zTrack, zTower);
          emitTowerCapWithPeg(frontTowerRawL, zTower);
        } else {
          emitTowerCapWithPeg(frontTowerRawL, zTrack);
        }
      } else {
        // Tall front lip: zTrack < zFrontLip <= zTower
        mb.addTriangulatedZ(sideMap(tailSideOutL), [], zTrack, true);
        mb.addTriangulatedZ(sideMap(tailSideInL), [], zTrack, true);
        mb.addWallLoop(sideMap(acSplitL), zTrack, zFrontLip, false);
        emitFrontLipAndCoveCaps(zFrontLip);
        if (zTower > zFrontLip + 0.1) {
          emitTowerWallRange(sideMap(frontTowerRawL), zFrontLip, zTower);
          emitTowerCapWithPeg(frontTowerRawL, zTower);
        } else {
          emitTowerCapWithPeg(frontTowerRawL, zFrontLip);
        }
      }

      if (hasRamp) emitCurvedFrontRamp();
    }

    // 4. Optional raised quarter-ring drip lip around center floor cutout
    if (hasCenterLip) {
      const lipPoly = makeQuarterRingPoly2D(quadId, R, Ro, arcSegs);
      mb.addWallLoop(lipPoly, m.tf, zCenterLip, false);
      mb.addTriangulatedZ(lipPoly, [], zCenterLip, true);
    }

    // 5. Foot pocket ring, sealed floor & center M12 T14 internal threads (or open cutout)
    footPocket.emitFeatures();
  }

  mb.ensureOutwardWinding();
  const { sx, sy, sz } = mb.shiftToBedOrigin(true);
  return { mesh: mb, sx, sy, sz };
}

/**
 * Builds one flat-printed vertical wall panel (Back, Left, or Right; 2x2 grid).
 * Supports optional rear cord pass-through hole, optional 45° front-top corner chamfer,
 * and optional blind horizontal watershed drip-lip groove on the inner face (Z_bed = 0).
 *
 * ALWAYS oriented with the INNER splash face at Z_bed = 0 (100% flat, zero protrusions!)
 * so printing on a smooth Engineering Plate yields a glass-smooth, easy-to-wipe interior!
 * Returns { mesh, sx, sy, sz } in optimal flat print-bed orientation (Z = 0 .. tw).
 */
function buildWallPanelMesh(params, m, opts) {
  const {
    u0, u1,                // Horizontal span along wall (X for Back; Y for Side)
    z0, z1,                // Vertical span along wall (Z)
    isFirstCol,            // true = Left (Back) or Front (Side)
    isLowerRow,            // true = Lower tier, false = Upper tier
    cordHole = null,       // Optional { cx, cz, r } in wall (u, z) coordinates
    topLeftChamfer = null, // Optional { xCut, yCut } for 45° front-top corner cut
    dripSlideGroove = null,// Optional { openEnd: 'left'|'right', uStop: number } for open-ended 45° sliding dovetail groove
    mirrorBedX = false     // True for Back & Left walls so Z_bed = 0 maps cleanly to the INNER face!
  } = opts;

  const panelW = u1 - u0;
  const panelH = z1 - z0;
  const uSeam = isFirstCol ? u1 : u0;

  let interiorHoles = [];
  let seamArcFeature = null;
  let seamAvoidIntervals = [];

  if (cordHole) {
    const { cx, cz, r } = cordHole;
    const distToSeam = Math.abs(cx - uSeam);
    const inHorizBounds = isFirstCol ? (cx + r <= u1 - 1.5 && cx - r >= u0 + 1.5) : (cx - r >= u0 + 1.5 && cx + r <= u1 - 1.5);
    const inVertBounds = cz - r >= z0 + 1.5 && cz + r <= z1 - 1.5;

    if (inHorizBounds && inVertBounds) {
      interiorHoles.push(makeCircle2D(cx, cz, r, 48));
    } else if (distToSeam < r - 0.25 && inVertBounds) {
      seamArcFeature = { type: 'arcNotch', cx, cy: cz, r, segs: 28 };
    }
    // Skip vertical mid-seam dovetails whenever the cord hole comes within dovetail-socket depth
    // of uSeam (checked identically on both Left & Right halves so male/female tabs stay paired!)
    if (distToSeam < r + 12.0 && inVertBounds) {
      if (isFirstCol) {
        seamAvoidIntervals.push([cz - r - 6.0 - z0, cz + r + 6.0 - z0]);
      } else {
        seamAvoidIntervals.push([z1 - (cz + r + 6.0), z1 - (cz - r - 6.0)]);
      }
    }
  }

  const vertSeamFeats = makeSeamDovetails(panelH, isFirstCol ? 1 : -1, m.clr, {
    count: 2,
    neckW: 13.0,
    headW: 20.0,
    depth: 8.0,
    endMargin: 22.0,
    avoidIntervals: seamAvoidIntervals
  });
  if (seamArcFeature) {
    vertSeamFeats.push(seamArcFeature);
  }

  const horizSeamFeats = makeSeamDovetails(panelW, isLowerRow ? 1 : -1, m.clr, {
    count: 2,
    neckW: 14.0,
    headW: 21.0,
    depth: 8.0,
    endMargin: 24.0
  });

  const outerPoly = buildFeaturedRect2D(
    u0, u1, z0, z1,
    {
      bottom: isLowerRow ? [] : horizSeamFeats,
      top: isLowerRow ? horizSeamFeats : [],
      right: isFirstCol ? vertSeamFeats : [],
      left: isFirstCol ? [] : vertSeamFeats
    },
    { topLeftChamfer }
  );

  // Resolve open-ended 45° sliding dovetail groove on the smooth inner face (Z_bed = 0 .. dripGrooveDepth).
  // Opens cleanly at the straight outer edge (u0 for first-col, u1 for second-col) and terminates at a built-in
  // closed end-stop at uStop. Both 45° dovetail flanks face upward (zero overhangs!), leaving >= 58% unbroken
  // solid waterproof outer wall behind the groove!
  const gD = m.dripGrooveDepth;
  const zNB = m.dripGrooveNeckBot;
  const zNT = m.dripGrooveNeckTop;
  const zHB = m.dripGrooveHeadBot;
  const zHT = m.dripGrooveHeadTop;

  let activeGroove = null;
  if (dripSlideGroove && isLowerRow && zHB > z0 + 1.0 && zHT < z1 - 2.0) {
    if (dripSlideGroove.openEnd === 'left') {
      const uStop = Math.min(u1 - 0.9, dripSlideGroove.uStop);
      if (uStop > u0 + 6.0) activeGroove = { openEnd: 'left', uA: u0, uB: uStop, uOpen: u0, uStop };
    } else if (dripSlideGroove.openEnd === 'right') {
      const uStop = Math.max(u0 + 0.9, dripSlideGroove.uStop);
      if (u1 > uStop + 6.0) activeGroove = { openEnd: 'right', uA: uStop, uB: u1, uOpen: u1, uStop };
    }
  }

  const raw = new ManifoldMeshBuilder();

  if (!activeGroove) {
    raw.addExtrudedPolygonWithHoles(outerPoly, interiorHoles, 0, m.tw);
  } else {
    const { openEnd, uA, uB, uOpen, uStop } = activeGroove;
    const isLeftOpen = openEnd === 'left';

    // Build notched inner-face polygon (Z_bed = 0) carving the mouth [zNB .. zNT] open at uOpen
    const innerPts = [];
    const nOut = outerPoly.length;
    for (let i = 0; i < nOut; i++) {
      const A = outerPoly[i];
      const B = outerPoly[(i + 1) % nOut];
      innerPts.push(A);
      const onOpenEdge = Math.abs(A.x - uOpen) < 1e-3 && Math.abs(B.x - uOpen) < 1e-3;
      if (onOpenEdge) {
        if (isLeftOpen) {
          // Left edge descends: (u0, z1) -> (u0, z0)
          innerPts.push(
            { x: uOpen, y: zNT },
            { x: uStop, y: zNT },
            { x: uStop, y: zNB },
            { x: uOpen, y: zNB }
          );
        } else {
          // Right edge ascends: (u1, z0) -> (u1, z1)
          innerPts.push(
            { x: uOpen, y: zNB },
            { x: uStop, y: zNB },
            { x: uStop, y: zNT },
            { x: uOpen, y: zNT }
          );
        }
      }
    }
    const innerPoly = ensureCCW2D(cleanPoly2D(innerPts));

    // 1. Smooth inner wall face (Z_bed = 0, Engineering Plate side!) with open-ended groove mouth
    raw.addTriangulatedZ(innerPoly, interiorHoles, 0, false);

    // 2. Solid unbroken waterproof outer wall face (Z_bed = tw) & through-hole barrels
    raw.addTriangulatedZ(outerPoly, interiorHoles, m.tw, true);
    for (let i = 0; i < interiorHoles.length; i++) {
      raw.addWallLoop(interiorHoles[i], 0, m.tw, true);
    }

    // 3. Outer perimeter walls (0 .. tw), skipping ONLY the open straight outer edge u = uOpen
    for (let i = 0; i < nOut; i++) {
      const A = outerPoly[i];
      const B = outerPoly[(i + 1) % nOut];
      if (Math.abs(A.x - uOpen) < 1e-3 && Math.abs(B.x - uOpen) < 1e-3) continue;
      const v0 = raw.addVertex(A.x, A.y, 0);
      const v1 = raw.addVertex(B.x, B.y, 0);
      const v2 = raw.addVertex(B.x, B.y, m.tw);
      const v3 = raw.addVertex(A.x, A.y, m.tw);
      raw.addQuadIdx(v0, v1, v2, v3);
    }

    // 4. Open straight outer end face at u = uOpen with exact 45° trapezoidal dovetail cutout
    const endPolyZT = ensureCCW2D([
      { x: z0,  y: 0 },
      { x: zNB, y: 0 },
      { x: zHB, y: gD },
      { x: zHT, y: gD },
      { x: zNT, y: 0 },
      { x: z1,  y: 0 },
      { x: z1,  y: m.tw },
      { x: z0,  y: m.tw }
    ]);
    const endTmp = new ManifoldMeshBuilder();
    endTmp.addTriangulatedZ(endPolyZT, [], 0, !isLeftOpen);
    raw.appendMapped(endTmp, (tz, tt) => [uOpen, tz, tt], false);

    // 5. Built-in closed end-stop trapezoid at u = uStop
    const stopPolyZT = ensureCCW2D([
      { x: zNB, y: 0 },
      { x: zNT, y: 0 },
      { x: zHT, y: gD },
      { x: zHB, y: gD }
    ]);
    const stopTmp = new ManifoldMeshBuilder();
    stopTmp.addTriangulatedZ(stopPolyZT, [], 0, !isLeftOpen);
    raw.appendMapped(stopTmp, (tz, tt) => [uStop, tz, tt], false);

    // 6. Three interior faces of the 45° sliding dovetail groove (bottom 45° flank, bridged floor, top 45° flank)
    const gProf = [
      { z: zNB, t: 0 },
      { z: zHB, t: gD },
      { z: zHT, t: gD },
      { z: zNT, t: 0 }
    ];
    for (let k = 0; k < 3; k++) {
      const GA = gProf[k];
      const GB = gProf[k + 1];
      const v0 = raw.addVertex(uA, GA.z, GA.t);
      const v1 = raw.addVertex(uA, GB.z, GB.t);
      const v2 = raw.addVertex(uB, GB.z, GB.t);
      const v3 = raw.addVertex(uB, GA.z, GA.t);
      raw.addQuadIdx(v0, v1, v2, v3);
    }
  }

  raw.ensureOutwardWinding();

  if (mirrorBedX) {
    // Mirror X_bed -> -X_bed (preserving Z_bed = 0 inner face on the build plate!) for Back & Left walls
    const mirrored = new ManifoldMeshBuilder();
    mirrored.appendMapped(raw, (x, y, z) => [-x, y, z], true);
    mirrored.ensureOutwardWinding();
    const { sx, sy, sz } = mirrored.shiftToBedOrigin(true);
    return { mesh: mirrored, sx, sy, sz };
  }

  const { sx, sy, sz } = raw.shiftToBedOrigin(true);
  return { mesh: raw, sx, sy, sz };
}

/**
 * Builds one Separate Slide-In 45° Dovetail Watershed Drip Lip Rail
 * (printed FLAT on its collinear 45° watershed slope + top dovetail flank, Z_bed = 0, ZERO supports!).
 *
 * Mechanical lock in all 3 axes (zero glue, zero friction reliance):
 *   - 45° male dovetail tongue slides lengthwise into the lower wall panel's open-ended 45° groove
 *     (positively locked against inward pull-out AND vertical motion even before floor assembly!)
 *   - Downward front skirt hooks 3.6 mm down over the floor U-channel inner wall
 *   - Closed groove end-stop at center + Rear Corner Post / Front Tower at outer edge lock slide axis!
 *
 * Local coordinates before bed rotation:
 *   u in [uStart, uEnd] along wall, d = inward distance from wall inner face, z = world height.
 * Returns { mesh, sx, sy, sz } with the 45° watershed face resting dead-flat on Z_bed = 0.
 */
function buildDripLipRailMesh(m, uStart, uEnd, tongueSegments = []) {
  const zNTop = m.dripTongueNeckTop;
  const zNBot = m.dripTongueNeckBot;
  const zHTop = m.dripTongueHeadTop;
  const zHBot = m.dripTongueHeadBot;
  const zRoof = m.dripRoofClearZ;
  const dSkirt = m.dripSkirtInD;
  const dTip = m.dripTipD;
  const zNoseTop = m.dripNoseTopZ;
  const zSkirtBot = m.dripSkirtBotZ;
  const zBeakBot = m.dripBeakBotZ;
  const dTongue = -m.dripTongueDepth;

  // Body-only cross-section (d >= 0) includes split vertex (0, zNBot) to match tongue transition cleanly
  const bodyPoly = ensureCCW2D([
    { x: 0,      y: zRoof },
    { x: dSkirt, y: zRoof },
    { x: dSkirt, y: zSkirtBot },
    { x: dTip,   y: zBeakBot },
    { x: dTip,   y: zNoseTop },
    { x: 0,      y: zNTop },
    { x: 0,      y: zNBot }
  ]);

  // Full cross-section including the 45° sliding dovetail tongue (d in [-dripTongueDepth, 0]).
  // Note: P6(dTip, zNoseTop) -> P7(0, zNTop) -> P8(dTongue, zHTop) are strictly collinear at 45°
  // so the ENTIRE watershed ramp + top dovetail flank print DEAD FLAT on Z_bed = 0!
  const fullPoly = ensureCCW2D([
    { x: 0,       y: zRoof },
    { x: dSkirt,  y: zRoof },
    { x: dSkirt,  y: zSkirtBot },
    { x: dTip,    y: zBeakBot },
    { x: dTip,    y: zNoseTop },
    { x: 0,       y: zNTop },
    { x: dTongue, y: zHTop },
    { x: dTongue, y: zHBot },
    { x: 0,       y: zNBot }
  ]);

  // Exact trapezoidal 45° dovetail tongue transition cap (d in [dTongue, 0])
  const tonguePoly = ensureCCW2D([
    { x: dTongue, y: zHBot },
    { x: 0,       y: zNBot },
    { x: 0,       y: zNTop },
    { x: dTongue, y: zHTop }
  ]);

  // Clean & clamp tongue sub-intervals inside [uStart, uEnd] (may reach uStart or uEnd flush!)
  const cleanTongues = [];
  for (const [ta, tb] of tongueSegments) {
    let a = Math.max(uStart, ta);
    let b = Math.min(uEnd, tb);
    if (a - uStart < 0.2) a = uStart;
    if (uEnd - b < 0.2) b = uEnd;
    if (b - a >= 4.0) cleanTongues.push([a, b]);
  }
  cleanTongues.sort((a, b) => a[0] - b[0]);

  // Build ordered u-spans alternating non-tongue & tongue regions
  const spans = [];
  let cursor = uStart;
  for (const [ta, tb] of cleanTongues) {
    if (ta > cursor + 1e-4) spans.push({ u0: cursor, u1: ta, hasTongue: false });
    spans.push({ u0: ta, u1: tb, hasTongue: true });
    cursor = tb;
  }
  if (uEnd > cursor + 1e-4) spans.push({ u0: cursor, u1: uEnd, hasTongue: false });

  const raw = new ManifoldMeshBuilder();

  const emitPolyCapAtU = (poly, uVal, facePlusU) => {
    const tmp = new ManifoldMeshBuilder();
    tmp.addTriangulatedZ(poly, [], 0, facePlusU);
    raw.appendMapped(tmp, (d, z) => [uVal, d, z], false);
  };

  const emitExtrudedLoop = (poly, u0, u1) => {
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const A = poly[i];
      const B = poly[(i + 1) % n];
      const v0 = raw.addVertex(u0, A.x, A.y);
      const v1 = raw.addVertex(u0, B.x, B.y);
      const v2 = raw.addVertex(u1, B.x, B.y);
      const v3 = raw.addVertex(u1, A.x, A.y);
      raw.addQuadIdx(v0, v1, v2, v3);
    }
  };

  // Start cap (-u)
  emitPolyCapAtU(spans[0].hasTongue ? fullPoly : bodyPoly, uStart, false);

  // Side walls & tongue step transition caps
  for (let i = 0; i < spans.length; i++) {
    const sp = spans[i];
    emitExtrudedLoop(sp.hasTongue ? fullPoly : bodyPoly, sp.u0, sp.u1);
    if (i < spans.length - 1) {
      const next = spans[i + 1];
      if (sp.hasTongue && !next.hasTongue) {
        emitPolyCapAtU(tonguePoly, sp.u1, true);
      } else if (!sp.hasTongue && next.hasTongue) {
        emitPolyCapAtU(tonguePoly, sp.u1, false);
      }
    }
  }

  // End cap (+u)
  emitPolyCapAtU(spans[spans.length - 1].hasTongue ? fullPoly : bodyPoly, uEnd, true);

  raw.ensureOutwardWinding();

  // Map local (u, d, z) -> print-bed (xb, yb, zb) with the 45° watershed face + top dovetail flank flat on Z_bed = 0!
  // Exact inverse of Rx(+3π/4) on (xb, yb, zb): det = +1 (preserves outward winding!)
  const INV_SQRT2 = Math.SQRT1_2;
  const bed = new ManifoldMeshBuilder();
  bed.appendMapped(
    raw,
    (u, d, z) => [u, (-d + (z - zNTop)) * INV_SQRT2, (-d - (z - zNTop)) * INV_SQRT2],
    false
  );
  bed.ensureOutwardWinding();
  const { sx, sy, sz } = bed.shiftToBedOrigin(true);
  return { mesh: bed, sx, sy, sz };
}

/**
 * Builds one Rear 90° L-Channel Corner Post Half (printed upright on Z = 0, ZERO supports!).
 * Features a 45° triangular inner corner reinforcing spine (when braced) and positive alignment
 * peg/socket locks connecting Floor Corner Tower -> Lower Post -> Upper Post -> Top Corner Cap!
 */
function buildCornerPostHalfMesh(m, height, side, tier) {
  const mirrorX = side === 'right';
  const prof = makeCornerPostProfile2D(
    m.lipOut, m.panelSlotW, m.lipIn, m.postArm, mirrorX, m.postInnerChamfer
  );

  const pegSize = m.postPegSize;
  const pegH = m.postPegH;
  const sockSize = pegSize + 2 * m.clr;
  const sockDepth = pegH + 0.6;
  const pegCX = (mirrorX ? -1 : 1) * (m.innerEnd * 0.5);
  const pegCY = m.innerEnd * 0.5;

  const hasBottomSocket = tier === 'upper' || tier === 'single' || m.includeCornerBraces;
  const hasTopPeg = tier === 'lower';
  const hasTopSocket = (tier === 'upper' || tier === 'single') && m.hasTopCornerCap;

  const mb = new ManifoldMeshBuilder();
  mb.addWallLoop(prof, 0, height, false);

  // Bottom cap (with optional blind alignment socket)
  if (hasBottomSocket) {
    const botSock = makeRect2D(pegCX, pegCY, sockSize, sockSize);
    mb.addTriangulatedZ(prof, [botSock], 0, false);
    mb.addWallLoop(botSock, 0, sockDepth, true);
    mb.addTriangulatedZ(botSock, [], sockDepth, false);
  } else {
    mb.addTriangulatedZ(prof, [], 0, false);
  }

  // Top cap (with either alignment peg or open-top alignment socket for Top Corner Cap)
  if (hasTopPeg) {
    const pegPoly = makeRect2D(pegCX, pegCY, pegSize, pegSize);
    mb.addTriangulatedZ(prof, [pegPoly], height, true);
    mb.addWallLoop(pegPoly, height, height + pegH, false);
    mb.addTriangulatedZ(pegPoly, [], height + pegH, true);
  } else if (hasTopSocket) {
    const topSock = makeRect2D(pegCX, pegCY, sockSize, sockSize);
    mb.addTriangulatedZ(prof, [topSock], height, true);
    mb.addWallLoop(topSock, height - sockDepth, height, true);
    mb.addTriangulatedZ(topSock, [], height - sockDepth, true);
  } else {
    mb.addTriangulatedZ(prof, [], height, true);
  }

  mb.ensureOutwardWinding();
  // Map local (u, v, z) -> (u, -v, z) with winding flip = true so +Y_world = Back
  const aligned = new ManifoldMeshBuilder();
  aligned.appendMapped(mb, (x, y, z) => [x, -y, z], true);
  aligned.ensureOutwardWinding();
  const { sx, sy, sz } = aligned.shiftToBedOrigin(true);
  return { mesh: aligned, sx, sy, sz };
}

/**
 * Builds one Front Vertical U-Channel Bumper Rail Half (printed upright on Z = 0, ZERO supports!).
 * When corner bracing is enabled, includes positive alignment pegs & sockets locking:
 *   Floor Front Buttress Tower -> Lower Front Rail -> Upper Front Rail!
 */
function buildFrontRailHalfMesh(m, height, tier, withTopPeg = false) {
  const prof = makeUChannelProfile2D(
    m.lipOut, m.panelSlotW, m.lipIn, m.frontRailDepth, m.frontRailSpine
  );
  const mb = new ManifoldMeshBuilder();

  if (!m.includeCornerBraces) {
    mb.addExtrudedPolygon(prof, 0, height);
    mb.ensureOutwardWinding();
    const { sx, sy, sz } = mb.shiftToBedOrigin(true);
    return { mesh: mb, sx, sy, sz };
  }

  const pegW = m.frontPegW;
  const pegD = m.frontPegD;
  const pegH = m.frontPegH;
  const sockW = pegW + 2 * m.clr;
  const sockD = pegD + 2 * m.clr;
  const sockDepth = pegH + 0.6;
  const pegCY = m.frontRailSpine * 0.5;

  mb.addWallLoop(prof, 0, height, false);

  // Bottom blind alignment socket (both lower & upper halves seat onto a peg!)
  const botSock = makeRect2D(0, pegCY, sockW, sockD);
  mb.addTriangulatedZ(prof, [botSock], 0, false);
  mb.addWallLoop(botSock, 0, sockDepth, true);
  mb.addTriangulatedZ(botSock, [], sockDepth, false);

  if (tier === 'lower' || withTopPeg) {
    const topPeg = makeRect2D(0, pegCY, pegW, pegD);
    mb.addTriangulatedZ(prof, [topPeg], height, true);
    mb.addWallLoop(topPeg, height, height + pegH, false);
    mb.addTriangulatedZ(topPeg, [], height + pegH, true);
  } else {
    mb.addTriangulatedZ(prof, [], height, true);
  }

  mb.ensureOutwardWinding();
  const { sx, sy, sz } = mb.shiftToBedOrigin(true);
  return { mesh: mb, sx, sy, sz };
}

/**
 * Builds one Gusseted 90° Top Rear Corner Cap Bracket (Left or Right).
 * Prints UPSIDE-DOWN flat on its top face (Z_bed = 0, ZERO supports!).
 * Features zero-overhang open-vertical FEMALE DOVETAIL SOCKETS on its Back and Side arms
 * so neighbouring Top Rim Bridges and Wrap-Around 45° Front-Top Braces drop straight
 * TOP-DOWN (-Z) into positive mechanical locks!
 */
function buildTopCornerCapMesh(m, side, opts = {}) {
  const { hasBackSocket = false, hasSideSocket = false } = opts;
  const mirrorX = side === 'right';
  const armB = m.topCapBackArm;
  const armS = m.topCapSideArm;
  const g = m.topCapGussetLeg;
  const spineT = m.topCapSpine;
  const capH = m.topCapH;
  const pegSize = m.postPegSize;
  const pegH = m.postPegH;

  const midTrack = m.lipOut + m.panelSlotW * 0.5;
  const fN = m.topFemNeckW * 0.5;
  const fH = m.topFemHeadW * 0.5;
  const fD = m.topFemDepth;
  const useBackSock = hasBackSocket && (armB - m.innerEnd > fD + 6.0);
  const useSideSock = hasSideSocket && (armS - m.innerEnd > fD + 6.0);

  // Layer 1 (Z_bed = 0 .. spineT): Solid L-shaped top deck + 45° gusset + optional female dovetail cutouts
  const outerRaw = [
    { x: 0, y: 0 },
    { x: armB, y: 0 },
    ...(useBackSock
      ? [
          { x: armB, y: midTrack - fN },
          { x: armB - fD, y: midTrack - fH },
          { x: armB - fD, y: m.lipOut },
          { x: armB - fD, y: m.slotEnd },
          { x: armB - fD, y: midTrack + fH },
          { x: armB, y: midTrack + fN }
        ]
      : [
          { x: armB, y: m.lipOut },
          { x: armB, y: m.slotEnd }
        ]),
    { x: armB, y: m.innerEnd },
    ...(g > 0.5
      ? [{ x: m.innerEnd + g, y: m.innerEnd }, { x: m.innerEnd, y: m.innerEnd + g }]
      : [{ x: m.innerEnd, y: m.innerEnd }]),
    { x: m.innerEnd, y: armS },
    ...(useSideSock
      ? [
          { x: midTrack + fN, y: armS },
          { x: midTrack + fH, y: armS - fD },
          { x: m.slotEnd, y: armS - fD },
          { x: m.lipOut, y: armS - fD },
          { x: midTrack - fH, y: armS - fD },
          { x: midTrack - fN, y: armS }
        ]
      : [
          { x: m.slotEnd, y: armS },
          { x: m.lipOut, y: armS }
        ]),
    { x: 0, y: armS }
  ];

  // Layer 2 (Z_bed = spineT .. capH): U-channel wall rims + corner block + gusset diagonal rib
  // Female dovetail socket runs vertically straight through (0° overhang!) while wall slots stop at arm - fD!
  const bSlotEnd = useBackSock ? (armB - fD) : armB;
  const sSlotEnd = useSideSock ? (armS - fD) : armS;

  const wallRaw = [
    { x: 0, y: 0 },
    { x: armB, y: 0 },
    ...(useBackSock
      ? [
          { x: armB, y: midTrack - fN },
          { x: armB - fD, y: midTrack - fH },
          { x: armB - fD, y: m.lipOut }
        ]
      : [{ x: armB, y: m.lipOut }]),
    { x: m.innerEnd, y: m.lipOut },
    { x: m.innerEnd, y: m.slotEnd },
    ...(useBackSock
      ? [
          { x: armB - fD, y: m.slotEnd },
          { x: armB - fD, y: midTrack + fH },
          { x: armB, y: midTrack + fN }
        ]
      : [{ x: armB, y: m.slotEnd }]),
    { x: armB, y: m.innerEnd },
    ...(g > 0.5
      ? [{ x: m.innerEnd + g, y: m.innerEnd }, { x: m.innerEnd, y: m.innerEnd + g }]
      : [{ x: m.innerEnd, y: m.innerEnd }]),
    { x: m.innerEnd, y: armS },
    ...(useSideSock
      ? [
          { x: midTrack + fN, y: armS },
          { x: midTrack + fH, y: armS - fD },
          { x: m.slotEnd, y: armS - fD }
        ]
      : [{ x: m.slotEnd, y: armS }]),
    { x: m.slotEnd, y: m.innerEnd },
    { x: m.lipOut, y: m.innerEnd },
    ...(useSideSock
      ? [
          { x: m.lipOut, y: armS - fD },
          { x: midTrack - fH, y: armS - fD },
          { x: midTrack - fN, y: armS }
        ]
      : [{ x: m.lipOut, y: armS }]),
    { x: 0, y: armS }
  ];

  const backSlotRaw = [
    { x: m.innerEnd, y: m.lipOut },
    { x: bSlotEnd, y: m.lipOut },
    { x: bSlotEnd, y: m.slotEnd },
    { x: m.innerEnd, y: m.slotEnd }
  ];
  const sideSlotRaw = [
    { x: m.lipOut, y: m.innerEnd },
    { x: m.slotEnd, y: m.innerEnd },
    { x: m.slotEnd, y: sSlotEnd },
    { x: m.lipOut, y: sSlotEnd }
  ];

  // Recessed triangular weight-saving pocket inside the gusset (leaves crisp ~4.2 mm diagonal rib!)
  const hasPocket = g >= 18.0;
  const pocketMargin = 2.0;
  const ribDiagOffset = 6.0;
  const pocketRaw = hasPocket
    ? [
        { x: m.innerEnd + pocketMargin, y: m.innerEnd + pocketMargin },
        { x: m.innerEnd + g - ribDiagOffset, y: m.innerEnd + pocketMargin },
        { x: m.innerEnd + pocketMargin, y: m.innerEnd + g - ribDiagOffset }
      ]
    : null;

  const mapPoly = (pts) => ensureCCW2D(cleanPoly2D(mirrorX ? pts.map(p => ({ x: -p.x, y: p.y })) : pts));
  const outerPoly = mapPoly(outerRaw);
  const wallPoly = mapPoly(wallRaw);
  const backSlot = mapPoly(backSlotRaw);
  const sideSlot = mapPoly(sideSlotRaw);
  const pocketPoly = hasPocket ? mapPoly(pocketRaw) : null;

  const pegCX = (mirrorX ? -1 : 1) * (m.innerEnd * 0.5);
  const pegCY = m.innerEnd * 0.5;
  const pegPoly = makeRect2D(pegCX, pegCY, pegSize, pegSize);

  const mb = new ManifoldMeshBuilder();

  // Bottom face (Z_bed = 0 = assembled top face!) & outer rim (0 .. spineT)
  mb.addTriangulatedZ(outerPoly, [], 0, false);
  mb.addWallLoop(outerPoly, 0, spineT, false);

  // Wall-slot bottom floors at Z_bed = spineT
  mb.addTriangulatedZ(backSlot, [], spineT, true);
  mb.addTriangulatedZ(sideSlot, [], spineT, true);

  // Raised U-channel & gusset walls (spineT .. capH)
  mb.addWallLoop(wallPoly, spineT, capH, false);

  // Top face at Z_bed = capH with peg hole (+ optional recessed gusset pocket)
  const topHoles = pocketPoly ? [pegPoly, pocketPoly] : [pegPoly];
  mb.addTriangulatedZ(wallPoly, topHoles, capH, true);

  if (pocketPoly) {
    mb.addWallLoop(pocketPoly, spineT, capH, true);
    mb.addTriangulatedZ(pocketPoly, [], spineT, true);
  }

  // Alignment peg rising straight up (+Z_bed = downward into corner_post_*_upper top socket!)
  mb.addWallLoop(pegPoly, capH, capH + pegH, false);
  mb.addTriangulatedZ(pegPoly, [], capH + pegH, true);

  mb.ensureOutwardWinding();
  const { sx, sy, sz } = mb.shiftToBedOrigin(true);
  return { mesh: mb, sx, sy, sz };
}

/**
 * Builds one Top Rim Edge Stiffener Cap Rail (printed flat on spine at Z = 0, opening UP +Z,
 * ZERO supports!). Supports optional top-down sliding MALE dovetail tongues or FEMALE dovetail
 * sockets at start (-X_bed) and/or end (+X_bed) so the entire top perimeter locks together!
 */
function buildTopRimRailMesh(m, length, opts = {}) {
  const {
    maleStart = false,
    maleEnd = false,
    femaleStart = false,
    femaleEnd = false
  } = opts;

  const totalW = m.lipOut + m.panelSlotW + m.lipIn;
  const spineT = m.topCapSpine;
  const railH = m.topCapH;
  const hx = length * 0.5;
  const hw = totalW * 0.5;
  const sL = -hw + m.lipOut;
  const sR = sL + m.panelSlotW;

  const mN = m.topMaleNeckW * 0.5;
  const mH = m.topMaleHeadW * 0.5;
  const mD = m.topMaleDepth;
  const fN = m.topFemNeckW * 0.5;
  const fH = m.topFemHeadW * 0.5;
  const fD = m.topFemDepth;

  const useFemS = femaleStart && !maleStart && length > fD * 2 + 6.0;
  const useFemE = femaleEnd && !maleEnd && length > fD * 2 + 6.0;
  const useMaleS = maleStart && !useFemS;
  const useMaleE = maleEnd && !useFemE;

  // Build directly in flat bed space (X along rail [-hx..+hx], Y across width [-hw..+hw], Z = 0..railH)
  // Layer 1 (Z = 0 .. spineT): solid top spine with male dovetail tongues and/or female sockets
  const endPtsStart = useMaleS
    ? [
        { x: -hx, y: sR },
        { x: -hx, y: mN },
        { x: -hx - mD, y: mH },
        { x: -hx - mD, y: -mH },
        { x: -hx, y: -mN },
        { x: -hx, y: sL }
      ]
    : useFemS
      ? [
          { x: -hx, y: fN },
          { x: -hx + fD, y: fH },
          { x: -hx + fD, y: sR },
          { x: -hx + fD, y: sL },
          { x: -hx + fD, y: -fH },
          { x: -hx, y: -fN }
        ]
      : [
          { x: -hx, y: sR },
          { x: -hx, y: sL }
        ];

  const endPtsEnd = useMaleE
    ? [
        { x: hx, y: sL },
        { x: hx, y: -mN },
        { x: hx + mD, y: -mH },
        { x: hx + mD, y: mH },
        { x: hx, y: mN },
        { x: hx, y: sR }
      ]
    : useFemE
      ? [
          { x: hx, y: -fN },
          { x: hx - fD, y: -fH },
          { x: hx - fD, y: sL },
          { x: hx - fD, y: sR },
          { x: hx - fD, y: fH },
          { x: hx, y: fN }
        ]
      : [
          { x: hx, y: sL },
          { x: hx, y: sR }
        ];

  const spinePoly = ensureCCW2D(cleanPoly2D([
    { x: -hx, y: -hw },
    { x:  hx, y: -hw },
    ...endPtsEnd,
    { x:  hx, y:  hw },
    { x: -hx, y:  hw },
    ...endPtsStart
  ]));

  const slotX0 = useFemS ? (-hx + fD) : -hx;
  const slotX1 = useFemE ? (hx - fD) : hx;

  // Exposed flat top of spine at Z = spineT: center slot floor + any protruding male dovetail tongues
  const slotFloorPoly = ensureCCW2D(cleanPoly2D([
    { x: slotX0, y: sL },
    { x: slotX1, y: sL },
    ...(useMaleE
      ? [
          { x: hx, y: -mN },
          { x: hx + mD, y: -mH },
          { x: hx + mD, y: mH },
          { x: hx, y: mN }
        ]
      : []),
    { x: slotX1, y: sR },
    { x: slotX0, y: sR },
    ...(useMaleS
      ? [
          { x: -hx, y: mN },
          { x: -hx - mD, y: mH },
          { x: -hx - mD, y: -mH },
          { x: -hx, y: -mN }
        ]
      : [])
  ]));

  // Left & Right raised U-channel cheek walls (Z = spineT .. railH)
  const cheekBotPoly = ensureCCW2D(cleanPoly2D([
    { x: -hx, y: -hw },
    { x:  hx, y: -hw },
    ...(useFemE
      ? [{ x: hx, y: -fN }, { x: hx - fD, y: -fH }, { x: hx - fD, y: sL }]
      : [{ x: hx, y: sL }]),
    ...(useFemS
      ? [{ x: -hx + fD, y: sL }, { x: -hx + fD, y: -fH }, { x: -hx, y: -fN }]
      : [{ x: -hx, y: sL }])
  ]));

  const cheekTopPoly = ensureCCW2D(cleanPoly2D([
    ...(useFemS
      ? [{ x: -hx, y: fN }, { x: -hx + fD, y: fH }, { x: -hx + fD, y: sR }]
      : [{ x: -hx, y: sR }]),
    ...(useFemE
      ? [{ x: hx - fD, y: sR }, { x: hx - fD, y: fH }, { x: hx, y: fN }]
      : [{ x: hx, y: sR }]),
    { x:  hx, y: hw },
    { x: -hx, y: hw }
  ]));

  const mb = new ManifoldMeshBuilder();
  mb.addTriangulatedZ(spinePoly, [], 0, false);
  mb.addWallLoop(spinePoly, 0, spineT, false);
  mb.addTriangulatedZ(slotFloorPoly, [], spineT, true);
  mb.addWallLoop(cheekBotPoly, spineT, railH, false);
  mb.addTriangulatedZ(cheekBotPoly, [], railH, true);
  mb.addWallLoop(cheekTopPoly, spineT, railH, false);
  mb.addTriangulatedZ(cheekTopPoly, [], railH, true);
  mb.ensureOutwardWinding();
  return mb;
}

/**
 * Builds one Monolithic Wrap-Around 45° Front-Top Structural Corner Brace (Left or Right)
 * designed to SLIDE STRAIGHT TOP-DOWN (-Z) onto the assembled side wall and lock positively
 * to BOTH its neighbouring braces with ZERO reliance on friction:
 *   - Bottom-Front End: blind vertical alignment socket dropping straight onto the Front Floor
 *     Tower (or Front Rail) vertical alignment peg!
 *   - Back-Top End: integral vertical-axis MALE DOVETAIL TONGUE dropping straight top-down (-Z)
 *     into the Top Rear Corner Brace Cap (or Top Rim Bridge) female dovetail socket!
 *
 * Prints DEAD FLAT on its 45° bevel spine (Z_bed = 0), with both wings and the male dovetail
 * rising symmetrically at 45° => ZERO overhangs > 45° and ZERO supports!
 */
function buildFrontWrapBraceMesh(m, C, Lfront, Ltop, opts = {}) {
  const { hasBottomSocket = false, hasTopDovetail = false } = opts;

  const totalW = m.lipOut + m.panelSlotW + m.lipIn;
  const hw = totalW * 0.5;
  const sL = -hw + m.lipOut;
  const sR = sL + m.panelSlotW;

  const spT = m.topCapSpine;
  const spF = m.frontRailSpine;
  const dT = m.topCapH;
  const maxSafeDF = Math.max(dT, C + dT * (Math.SQRT2 - 1) - 4.0);
  const dF = Math.min(m.frontRailDepth, maxSafeDF);

  const hasFrontWing = Lfront >= 4.0;
  const hasTopWing = Ltop >= 4.0;
  const useBotSock = hasBottomSocket && hasFrontWing && m.includeCornerBraces && Lfront >= m.frontPegH + 4.0;
  const useTopDove = hasTopDovetail && hasTopWing && m.includeCornerBraces;

  const hC = C * 0.5;
  const O1 = { x: -hC, y: -hC };
  const O2 = { x:  hC, y:  hC };

  const outerPts = [];
  const slotPts = [];
  const innerPts = [];

  if (hasFrontWing) {
    const zBot = -hC - Lfront;
    outerPts.push({ x: -hC, y: zBot }, O1);
    slotPts.push(
      { x: -hC + spF, y: zBot },
      { x: -hC + spF, y: -hC + spF - spT * Math.SQRT2 }
    );
    innerPts.push(
      { x: -hC + dF, y: zBot },
      { x: -hC + dF, y: -hC + dF - dT * Math.SQRT2 }
    );
  } else {
    outerPts.push(O1);
    slotPts.push({ x: -hC + spT * Math.SQRT2, y: -hC });
    innerPts.push({ x: -hC + dT * Math.SQRT2, y: -hC });
  }

  if (hasTopWing) {
    const yBack = hC + Ltop;
    outerPts.push(O2, { x: yBack, y: hC });
    slotPts.push(
      { x: hC + spT * (Math.SQRT2 - 1), y: hC - spT },
      { x: yBack, y: hC - spT }
    );
    innerPts.push(
      { x: hC + dT * (Math.SQRT2 - 1), y: hC - dT },
      { x: yBack, y: hC - dT }
    );
  } else {
    outerPts.push(O2);
    slotPts.push({ x: hC, y: hC - spT * Math.SQRT2 });
    innerPts.push({ x: hC, y: hC - dT * Math.SQRT2 });
  }

  const n = outerPts.length;
  const Sstart = slotPts[0];
  const Send = slotPts[n - 1];
  const flangePoly = insertSplitPointsOnPoly(
    ensureCCW2D([...outerPts, ...innerPts.slice().reverse()]),
    [Sstart, Send]
  );
  const slotCheekPoly = ensureCCW2D([...slotPts, ...innerPts.slice().reverse()]);

  const raw = new ManifoldMeshBuilder();

  const addUFace = (polyVW, uVal, facePlusU) => {
    const tmp = new ManifoldMeshBuilder();
    tmp.addTriangulatedZ(polyVW, [], 0, facePlusU);
    raw.appendMapped(tmp, (tv, tw) => [uVal, tv, tw], false);
  };

  const addExtrudedStrip = (pts, uA, uB, flip) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const v0 = raw.addVertex(uA, a.x, a.y);
      const v1 = raw.addVertex(uB, a.x, a.y);
      const v2 = raw.addVertex(uB, b.x, b.y);
      const v3 = raw.addVertex(uA, b.x, b.y);
      if (flip) raw.addQuadIdx(v0, v3, v2, v1);
      else raw.addQuadIdx(v0, v1, v2, v3);
    }
  };

  // Exact u-bands across center slot [sL..sR] (split at ±uN when male dovetail is active)
  const uN = m.topMaleNeckW * 0.5;
  const uH = m.topMaleHeadW * 0.5;
  const mD = m.topMaleDepth;
  const centerBands = useTopDove
    ? [[sL, -uN], [-uN, uN], [uN, sR]]
    : [[sL, sR]];

  // 1. Outer cheek faces (u = -hw facing -u; u = +hw facing +u)
  addUFace(flangePoly, -hw, false);
  addUFace(flangePoly,  hw, true);

  // 2. Inner U-channel slot cheek faces (u = sL facing +u; u = sR facing -u)
  addUFace(slotCheekPoly, sL, true);
  addUFace(slotCheekPoly, sR, false);

  // 3. Outer spine walls along outerPts (outward normal = -Y / +Z => flip = false)
  addExtrudedStrip(outerPts, -hw, sL, false);
  for (const [uA, uB] of centerBands) addExtrudedStrip(outerPts, uA, uB, false);
  addExtrudedStrip(outerPts,  sR, hw, false);

  // 4. Inner U-channel slot floor along slotPts (outward into slot = +Y / -Z => flip = true)
  for (const [uA, uB] of centerBands) addExtrudedStrip(slotPts, uA, uB, true);

  // 5. Inner cheek rim tips along innerPts (outward = +Y / -Z => flip = true)
  addExtrudedStrip(innerPts, -hw, sL, true);
  addExtrudedStrip(innerPts,  sR, hw, true);

  // 6. Bottom-Front end cap (O_0 -> S_0 -> I_0, normal -Z) with optional blind alignment socket!
  const startOuterSeg = [outerPts[0], slotPts[0]];
  const startCheekSeg = [slotPts[0], innerPts[0]];
  addExtrudedStrip(startCheekSeg, -hw, sL, true);
  addExtrudedStrip(startCheekSeg,  sR, hw, true);

  if (useBotSock) {
    const zBot = outerPts[0].y;
    const v0 = outerPts[0].x;
    const v1 = slotPts[0].x;
    const uBreaks = useTopDove ? [-hw, sL, -uN, uN, sR, hw] : [-hw, sL, sR, hw];
    const botSpinePts = [];
    for (let i = 0; i < uBreaks.length; i++) botSpinePts.push({ x: uBreaks[i], y: v0 });
    for (let i = uBreaks.length - 1; i >= 0; i--) botSpinePts.push({ x: uBreaks[i], y: v1 });
    const botSpinePoly = ensureCCW2D(cleanPoly2D(botSpinePts));

    const sockW = m.frontPegW + 2 * m.clr;
    const sockD = m.frontPegD + 2 * m.clr;
    const sockDepth = m.frontPegH + 0.6;
    const botSockRect = makeRect2D(0, 0.5 * (v0 + v1), sockW, sockD);

    raw.addTriangulatedZ(botSpinePoly, [botSockRect], zBot, false);
    raw.addWallLoop(botSockRect, zBot, zBot + sockDepth, true);
    raw.addTriangulatedZ(botSockRect, [], zBot + sockDepth, false);
  } else {
    addExtrudedStrip(startOuterSeg, -hw, sL, true);
    for (const [uA, uB] of centerBands) addExtrudedStrip(startOuterSeg, uA, uB, true);
    addExtrudedStrip(startOuterSeg,  sR, hw, true);
  }

  // 7. Back-Top end cap (O_last -> S_last -> I_last, normal +Y) with optional top-down MALE DOVETAIL!
  const endOuterSeg = [outerPts[n - 1], slotPts[n - 1]];
  const endCheekSeg = [slotPts[n - 1], innerPts[n - 1]];
  addExtrudedStrip(endCheekSeg, -hw, sL, false);
  addExtrudedStrip(endCheekSeg,  sR, hw, false);
  addExtrudedStrip(endOuterSeg, -hw, sL, false);
  addExtrudedStrip(endOuterSeg,  sR, hw, false);

  if (useTopDove) {
    // Flanking shoulders around dovetail neck ([sL, -uN] and [+uN, sR])
    addExtrudedStrip(endOuterSeg, sL, -uN, false);
    addExtrudedStrip(endOuterSeg, uN,  sR, false);

    // 5-face vertical-axis Male Dovetail Prism protruding +v from vBack to vBack + mD!
    const vBack = outerPts[n - 1].x;
    const vTip = vBack + mD;
    const wB = slotPts[n - 1].y;
    const wT = outerPts[n - 1].y;

    const iNBL = raw.addVertex(-uN, vBack, wB);
    const iNBR = raw.addVertex( uN, vBack, wB);
    const iNTR = raw.addVertex( uN, vBack, wT);
    const iNTL = raw.addVertex(-uN, vBack, wT);
    const iHBL = raw.addVertex(-uH, vTip,  wB);
    const iHBR = raw.addVertex( uH, vTip,  wB);
    const iHTR = raw.addVertex( uH, vTip,  wT);
    const iHTL = raw.addVertex(-uH, vTip,  wT);

    raw.addQuadIdx(iNTL, iNTR, iHTR, iHTL); // Top (+w)
    raw.addQuadIdx(iNBL, iHBL, iHBR, iNBR); // Bottom (-w)
    raw.addQuadIdx(iHBL, iHTL, iHTR, iHBR); // Back head tip (+v)
    raw.addQuadIdx(iNBL, iNTL, iHTL, iHBL); // Left flared cheek (-u, -v)
    raw.addQuadIdx(iNBR, iHBR, iHTR, iNTR); // Right flared cheek (+u, -v)
  } else {
    for (const [uA, uB] of centerBands) addExtrudedStrip(endOuterSeg, uA, uB, false);
  }

  raw.ensureOutwardWinding();

  // Map local (u, v_rel, w_rel) -> print-bed (xb, yb, zb) with 45° bevel spine flat on Z_bed = 0!
  // Exact inverse of Euler XYZ rotation [-3π/4, 0, -π/2]:
  //   xb = (v_rel + w_rel) / √2,  yb = u,  zb = (v_rel - w_rel) / √2   (det = +1)
  const INV_SQRT2 = Math.SQRT1_2;
  const bed = new ManifoldMeshBuilder();
  bed.appendMapped(raw, (u, v, w) => [(v + w) * INV_SQRT2, u, (v - w) * INV_SQRT2], false);
  bed.ensureOutwardWinding();
  const { sx, sy, sz } = bed.shiftToBedOrigin(true);
  return { mesh: bed, sx, sy, sz };
}

/**
 * Builds the 2-Piece Snap-In Power Cord Splash Grommet (Lower + Upper semicircle halves).
 */
function buildCordGrommetParts(params, m) {
  const holeR = params.cordHoleDia * 0.5;
  const barrelR = Math.max(6.0, holeR - m.clr);
  const flangeR = holeR + 6.5;
  const cordR = Math.min(barrelR - 2.4, params.cordPassDia * 0.5);
  const flangeT = 2.4;
  const barrelLen = m.tw + 2.2;
  const seamGap = 0.15;

  const makeHalfRing = (outerR, innerR, isUpper, segs = 32) => {
    const aStart = isUpper ? 0 : Math.PI;
    const aEnd = isUpper ? Math.PI : Math.PI * 2;
    const yClip = isUpper ? seamGap : -seamGap;
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const a = aStart + (i / segs) * (aEnd - aStart);
      let y = Math.sin(a) * outerR;
      if (isUpper && y < yClip) y = yClip;
      if (!isUpper && y > yClip) y = yClip;
      pts.push({ x: Math.cos(a) * outerR, y });
    }
    for (let i = segs; i >= 0; i--) {
      const a = aStart + (i / segs) * (aEnd - aStart);
      let y = Math.sin(a) * innerR;
      if (isUpper && y < yClip) y = yClip;
      if (!isUpper && y > yClip) y = yClip;
      pts.push({ x: Math.cos(a) * innerR, y });
    }
    return ensureCCW2D(cleanPoly2D(pts));
  };

  const buildHalf = (isUpper) => {
    const mb = new ManifoldMeshBuilder();
    const flangePoly = makeHalfRing(flangeR, cordR, isUpper, 36);
    const barrelPoly = makeHalfRing(barrelR, cordR, isUpper, 36);
    const flangeCapRing = makeHalfRing(flangeR, barrelR, isUpper, 36);
    const splitPts = [
      { x: barrelR, y: isUpper ? seamGap : -seamGap },
      { x: -barrelR, y: isUpper ? seamGap : -seamGap }
    ];
    const flangeSplit = insertSplitPointsOnPoly(flangePoly, splitPts);

    mb.addTriangulatedZ(flangeSplit, [], 0, false);
    mb.addWallLoop(flangeSplit, 0, flangeT, false);
    mb.addTriangulatedZ(flangeCapRing, [], flangeT, true);
    mb.addWallLoop(barrelPoly, flangeT, flangeT + barrelLen, false);
    mb.addTriangulatedZ(barrelPoly, [], flangeT + barrelLen, true);

    mb.ensureOutwardWinding();
    const { sx, sy, sz } = mb.shiftToBedOrigin(true);
    return { mesh: mb, sx, sy, sz };
  };

  const lower = buildHalf(false);
  const upper = buildHalf(true);

  const yAsmBack = params.buildMode === 'single-piece' ? m.hd : m.yBackOuter;
  const cx = params.cordOffsetX;
  const cz = params.cordHeightZ;

  return [
    createPart({
      id: 'cord_grommet_lower',
      name: 'Cord Splash Grommet (Lower Half)',
      category: 'accessories',
      filename: '19_cord_grommet_lower.stl',
      mesh: lower.mesh,
      printable: true,
      qty: 1,
      color: 0xf59e0b,
      roughness: 0.40,
      metalness: 0.08,
      assemblyTransform: {
        position: [cx - lower.sx, yAsmBack + flangeT, cz - lower.sy],
        rotation: [Math.PI * 0.5, 0, 0]
      },
      explodedOffset: [0, 58, -14],
      printOrientationNote: 'Print flat on outer flange face (Z = 0, ZERO supports). Pass 3-prong plug through back-wall hole first, then snap Lower & Upper grommet halves around the cord.'
    }),
    createPart({
      id: 'cord_grommet_upper',
      name: 'Cord Splash Grommet (Upper Half)',
      category: 'accessories',
      filename: '20_cord_grommet_upper.stl',
      mesh: upper.mesh,
      printable: true,
      qty: 1,
      color: 0xfbbf24,
      roughness: 0.40,
      metalness: 0.08,
      assemblyTransform: {
        position: [cx - upper.sx, yAsmBack + flangeT, cz - upper.sy],
        rotation: [Math.PI * 0.5, 0, 0]
      },
      explodedOffset: [0, 58, 14],
      printOrientationNote: 'Print flat on outer flange face (Z = 0, ZERO supports). Mates with Lower Grommet Half inside the back-wall cord pass-through.'
    })
  ];
}

/**
 * Builds 4 Separate Thread-In Custom Leveling / Damping Feet (Angle-izer M12×2.8 external threads).
 *
 * Prints UPRIGHT on flat bottom pad (Z = 0, ZERO supports, full 360° smooth helical threads).
 * Designed to be printed separately in TPU 95A (try 2 walls + 10–15% gyroid for softer damping)
 * or PETG/PLA, screwing up from underneath the floor right into the hollow cone of the grinder feet!
 */
function buildThreadedFootParts(params, m) {
  const nSeg = 48; // clean multiple of 8 for ergonomic 8-lobe hand-twist grip
  const lobeCount = 8;
  const padR = m.footPadDia * 0.5;
  const padH = m.footPadHeight;
  const majorR = m.footThreadMajorR;
  const pitch = m.footThreadPitch;
  const threadDepth = m.footThreadDepth;
  const minorR = Math.max(1.5, majorR - threadDepth);

  // Thread stud length: spans full floor + center boss + ~3 mm breaching neatly into grinder foot cone
  const studLen = Math.max(m.tf + m.footThreadBossH + 3.0, 11.0);
  const marginR = Math.max(0.6, padR - majorR);
  // Smooth circular disc for thin TPU pads (<= 2.0 mm); smoothly ramps into 8-lobe hand-twist grip for taller feet
  const lobeFadeH = Math.max(0, Math.min(1, (padH - 2.0) / 2.0));
  const lobeDepth = lobeFadeH * Math.min(1.1, Math.max(0.0, (marginR - 1.5) * 0.18));
  const minOuterR = padR - lobeDepth;
  const botChamf = Math.min(0.8, padH * 0.18, Math.max(0.08, marginR * 0.35));
  const topBevel = Math.min(1.1, padH * 0.22, Math.max(0.08, marginR * 0.35));
  const shoulderR = Math.max(majorR + 0.6, Math.min(minOuterR - 0.12, minOuterR - topBevel * 0.65));

  const zNeck0 = padH + 0.15;
  const zThread0 = padH + 0.75;
  const tipChamf = Math.min(1.1, threadDepth + 0.2);
  const zThread1 = padH + studLen - tipChamf;
  const zTip = padH + studLen;

  const evalPadR = (ang) => {
    const wave = 0.5 * (1.0 + Math.cos(ang * lobeCount));
    const shaped = Math.pow(wave, 1.25);
    return padR - lobeDepth + lobeDepth * shaped;
  };

  const smoothFade = (z, z0, z1, fLen) => {
    const f = Math.max(1e-4, Math.min(fLen, (z1 - z0) * 0.32));
    let env = 1.0;
    if (z - z0 < f) {
      const t = Math.max(0, Math.min(1, (z - z0) / f));
      env = Math.min(env, t * t * (3 - 2 * t));
    }
    if (z1 - z < f) {
      const t = Math.max(0, Math.min(1, (z1 - z) / f));
      env = Math.min(env, t * t * (3 - 2 * t));
    }
    return env;
  };

  const mb = new ManifoldMeshBuilder();
  const rings = [];

  const pushFnRing = (z, rFn) => {
    const idxs = new Array(nSeg);
    for (let s = 0; s < nSeg; s++) {
      const a = (s / nSeg) * Math.PI * 2;
      const r = rFn(a);
      idxs[s] = mb.addVertex(Math.cos(a) * r, Math.sin(a) * r, z);
    }
    rings.push(idxs);
  };

  const pattern = m.footPadPattern || 'smooth';
  const useCellPattern = pattern === 'spikey' || pattern === 'grid';

  if (!useCellPattern) {
    // 1. Smooth circular tabletop pad (Z = 0 .. padH: clean round TPU disc when thin <= 2 mm, 8-lobe grip when thicker)
    const zBotChamf = Math.max(0.08, botChamf);
    const zTopStart = Math.max(zBotChamf + 0.08, padH - topBevel);
    pushFnRing(0, (a) => Math.max(majorR + 0.4, evalPadR(a) - botChamf));
    pushFnRing(zBotChamf, evalPadR);
    pushFnRing(zTopStart, evalPadR);
    pushFnRing(padH, () => shoulderR);
  } else {
    // 1. Whole-cell stepped-circle pad (ZERO flat rims, ZERO flat valleys/tips, ZERO dangling slivers!)
    //    - 'spikey': continuous edge-to-edge sharp 45° pyramids (apex at Z = 0, base at Z = treadDepth)
    //    - 'grid':   continuous edge-to-edge sharp 45° V-ridges (crests at Z = 0, valleys at Z = treadDepth)
    const treadDepth = Math.min(1.6, Math.max(0.45, padH * 0.56));
    const h = Math.max(treadDepth, 0.85); // half cell size; exact 45° for padH >= 1.5 mm
    const p = 2.0 * h;
    const studBaseR = Math.min(padR - 0.4, minorR + 0.8);
    const coreKeepR = studBaseR + 0.8;
    const maxIdx = Math.ceil((padR + p) / p);

    const keyOf = (ix, iy) => `${ix},${iy}`;
    const cellSet = new Set();

    // Populate whole square cells inside padR (plus any cell needed to keep studBaseCircle strictly interior)
    for (let ix = -maxIdx; ix <= maxIdx; ix++) {
      const cx = ix * p;
      for (let iy = -maxIdx; iy <= maxIdx; iy++) {
        const cy = iy * p;
        const distCenter = Math.hypot(cx, cy);
        const distNear = Math.hypot(Math.max(0, Math.abs(cx) - h), Math.max(0, Math.abs(cy) - h));
        if (distCenter <= padR - h * 0.25 || distNear <= coreKeepR) {
          cellSet.add(keyOf(ix, iy));
        }
      }
    }

    // Prune any dangling 1-neighbor protrusion cells outside the thread core
    const dirs4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    let changed = true;
    while (changed) {
      changed = false;
      for (const k of [...cellSet]) {
        const [ix, iy] = k.split(',').map(Number);
        const cx = ix * p, cy = iy * p;
        const distNear = Math.hypot(Math.max(0, Math.abs(cx) - h), Math.max(0, Math.abs(cy) - h));
        if (distNear <= coreKeepR) continue;
        let nbrs = 0;
        for (const [dx, dy] of dirs4) {
          if (cellSet.has(keyOf(ix + dx, iy + dy))) nbrs++;
        }
        if (nbrs < 2) {
          cellSet.delete(k);
          changed = true;
        }
      }
    }

    // Keep ONLY the single 4-connected component containing (0, 0) & resolve any diagonal pinch corners
    const connected = new Set([keyOf(0, 0)]);
    const queue = [[0, 0]];
    while (queue.length > 0) {
      const [ix, iy] = queue.shift();
      for (const [dx, dy] of dirs4) {
        const nk = keyOf(ix + dx, iy + dy);
        if (cellSet.has(nk) && !connected.has(nk)) {
          connected.add(nk);
          queue.push([ix + dx, iy + dy]);
        }
      }
    }

    // Eliminate any checkerboard pinch vertices (guarantees 1 simple closed boundary loop!)
    let pinchFixed = true;
    while (pinchFixed) {
      pinchFixed = false;
      for (const k of [...connected]) {
        const [ix, iy] = k.split(',').map(Number);
        if (connected.has(keyOf(ix + 1, iy + 1)) && !connected.has(keyOf(ix + 1, iy)) && !connected.has(keyOf(ix, iy + 1))) {
          connected.add(keyOf(ix + 1, iy));
          pinchFixed = true;
        }
        if (connected.has(keyOf(ix + 1, iy - 1)) && !connected.has(keyOf(ix + 1, iy)) && !connected.has(keyOf(ix, iy - 1))) {
          connected.add(keyOf(ix + 1, iy));
          pinchFixed = true;
        }
      }
    }

    // Extract the exact CCW boundary loop of the whole-cell union (preserving all grid corners!)
    const nextEdge = new Map();
    const vKey = (vx, vy) => `${vx},${vy}`;
    for (const k of connected) {
      const [ix, iy] = k.split(',').map(Number);
      if (!connected.has(keyOf(ix, iy - 1))) nextEdge.set(vKey(ix, iy), [ix + 1, iy]);
      if (!connected.has(keyOf(ix + 1, iy))) nextEdge.set(vKey(ix + 1, iy), [ix + 1, iy + 1]);
      if (!connected.has(keyOf(ix, iy + 1))) nextEdge.set(vKey(ix + 1, iy + 1), [ix, iy + 1]);
      if (!connected.has(keyOf(ix - 1, iy))) nextEdge.set(vKey(ix, iy + 1), [ix, iy]);
    }

    const startKey = nextEdge.keys().next().value;
    const outerLoop = [];
    let curKey = startKey;
    do {
      const [vx, vy] = curKey.split(',').map(Number);
      outerLoop.push({ x: (vx - 0.5) * p, y: (vy - 0.5) * p });
      const nxt = nextEdge.get(curKey);
      curKey = vKey(nxt[0], nxt[1]);
    } while (curKey !== startKey && outerLoop.length <= nextEdge.size + 1);

    // Emit the 100% zero-flat-spot bottom surface for every cell in the union
    for (const k of connected) {
      const [ix, iy] = k.split(',').map(Number);
      const x0 = (ix - 0.5) * p, x1 = (ix + 0.5) * p;
      const y0 = (iy - 0.5) * p, y1 = (iy + 0.5) * p;
      const cx = ix * p, cy = iy * p;

      if (pattern === 'spikey') {
        // Gently blunted pyramid: crisp small flat tip at Z = 0 (~0.4–0.64 mm wide for clean TPU printing),
        // zero flat valleys between spikes, 4 base corners touching edge-to-edge at Z = treadDepth
        const bh = Math.min(0.32, Math.max(0.18, h * 0.22));
        const p0 = mb.addVertex(x0, y0, treadDepth);
        const p1 = mb.addVertex(x1, y0, treadDepth);
        const p2 = mb.addVertex(x1, y1, treadDepth);
        const p3 = mb.addVertex(x0, y1, treadDepth);
        const t0 = mb.addVertex(cx - bh, cy - bh, 0);
        const t1 = mb.addVertex(cx + bh, cy - bh, 0);
        const t2 = mb.addVertex(cx + bh, cy + bh, 0);
        const t3 = mb.addVertex(cx - bh, cy + bh, 0);
        mb.addQuadIdx(t0, t1, p1, p0);
        mb.addQuadIdx(t1, t2, p2, p1);
        mb.addQuadIdx(t2, t3, p3, p2);
        mb.addQuadIdx(t3, t0, p0, p3);
        mb.addQuadIdx(t0, t3, t2, t1);
      } else {
        // Sharp 45° V-ridge crosshatch cell: 4 perimeter ridges at Z = 0, sharp valley center at Z = treadDepth
        const valley = mb.addVertex(cx, cy, treadDepth);
        const b0 = mb.addVertex(x0, y0, 0);
        const b1 = mb.addVertex(x1, y0, 0);
        const b2 = mb.addVertex(x1, y1, 0);
        const b3 = mb.addVertex(x0, y1, 0);
        mb.addTriIdx(b0, valley, b1);
        mb.addTriIdx(b1, valley, b2);
        mb.addTriIdx(b2, valley, b3);
        mb.addTriIdx(b3, valley, b0);
      }
    }

    // Outer stepped side wall rising cleanly from the cell perimeter up to Z = padH
    const zWallBot = pattern === 'spikey' ? treadDepth : 0;
    mb.addWallLoop(outerLoop, zWallBot, padH, false);

    // Top flat pad face at Z = padH with circular stud base opening matching first thread-neck ring
    const studBaseCircle = [];
    const baseRingIdxs = new Array(nSeg);
    for (let s = 0; s < nSeg; s++) {
      const a = (s / nSeg) * Math.PI * 2;
      const x = Math.cos(a) * studBaseR;
      const y = Math.sin(a) * studBaseR;
      studBaseCircle.push({ x, y });
      baseRingIdxs[s] = mb.addVertex(x, y, padH);
    }
    mb.addTriangulatedZ(outerLoop, [studBaseCircle], padH, true);
    rings.push(baseRingIdxs);
  }

  // 2. Smooth unthreaded lead-in neck right above pad shoulder so foot tightens dead flush against floor
  pushFnRing(zNeck0, () => minorR);

  // 3. Full 360° phase-matched external helical thread (exact match to addInternalThreadWall!)
  const threadSpan = Math.max(pitch * 1.5, zThread1 - zThread0);
  const stepZ = pitch / nSeg;
  const nSteps = Math.max(8, Math.round(threadSpan / stepZ));
  const fadeLen = Math.min(pitch * 0.55, threadSpan * 0.25);

  for (let k = 0; k <= nSteps; k++) {
    const z = zThread0 + (k / nSteps) * threadSpan;
    const env = smoothFade(z, zThread0, zThread0 + threadSpan, fadeLen);
    const idxs = new Array(nSeg);
    for (let s = 0; s < nSeg; s++) {
      const a = (s / nSeg) * Math.PI * 2;
      const phase = (z - zThread0) / pitch - s / nSeg;
      const prof = evalFdmThreadProfile(phase);
      const r = minorR + (majorR - minorR) * prof * env;
      idxs[s] = mb.addVertex(Math.cos(a) * r, Math.sin(a) * r, z);
    }
    rings.push(idxs);
  }

  // 4. Chamfered starter tip
  const tipR = Math.max(1.2, minorR - tipChamf * 0.85);
  pushFnRing(zTip, () => tipR);

  // Bottom pole cap (smooth circular mode only; spikey & grid already emitted their full bottom surface!)
  if (!useCellPattern) {
    const firstRing = rings[0];
    const botPole = mb.addVertex(0, 0, 0);
    for (let s = 0; s < nSeg; s++) {
      const sNext = (s + 1) % nSeg;
      mb.addTriIdx(botPole, firstRing[sNext], firstRing[s]);
    }
  }

  // Side wall quads following exact helical diagonal (r0[s] -> r1[sNext])
  for (let k = 0; k < rings.length - 1; k++) {
    const r0 = rings[k];
    const r1 = rings[k + 1];
    for (let s = 0; s < nSeg; s++) {
      const sNext = (s + 1) % nSeg;
      mb.addQuadIdx(r0[s], r0[sNext], r1[sNext], r1[s]);
    }
  }

  // Top pole cap (normal +Z)
  const topPole = mb.addVertex(0, 0, zTip);
  const lastRing = rings[rings.length - 1];
  for (let s = 0; s < nSeg; s++) {
    const sNext = (s + 1) % nSeg;
    mb.addTriIdx(lastRing[s], lastRing[sNext], topPole);
  }

  mb.ensureOutwardWinding();

  const expOffsets = {
    fl: [-26, -26, -48],
    fr: [ 26, -26, -48],
    bl: [-26,  26, -48],
    br: [ 26,  26, -48]
  };

  return m.footCenters.map((fc, idx) =>
    createPart({
      id: `threaded_foot_${fc.id}`,
      name: `Thread-In Custom Foot — ${fc.label} (M${m.footThreadDia.toFixed(0)})`,
      category: 'accessories',
      filename: `29${String.fromCharCode(97 + idx)}_threaded_foot_${fc.id}.stl`,
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0xf97316,
      roughness: 0.65,
      metalness: 0.04,
      assemblyTransform: {
        position: [fc.x, fc.y, -padH],
        rotation: [0, 0, 0]
      },
      explodedOffset: expOffsets[fc.id] || [0, 0, -48],
      printOrientationNote: `Print UPRIGHT on flat pad (Ø${m.footPadDia.toFixed(0)} mm / R${padR.toFixed(1)} mm × ${padH.toFixed(1)} mm thick, ${pattern} bottom tread, Z = 0, ZERO supports, full 360° M${m.footThreadDia.toFixed(0)}×${m.footThreadPitch.toFixed(1)} threads). Print separately in TPU 95A or PETG and thread up from below into the floor!`
    })
  );
}

/**
 * Builds the Single-Piece Monolithic Open-Top, Open-Front Splash Shield (100% single-shell watertight).
 * Includes:
 *   - 4 grinder foot cutouts + optional drip-dam collars
 *   - Optional center circular material-saving cutout + raised circular drip-dam lip
 *   - Optional 45° front-top chamfer on both Left & Right side walls
 *   - Optional integral rear vertical 45° corner fillets + self-supporting 54.7° corbel top-rear gussets
 *   - Rear circular power-cord pass-through hole (+ optional 2-piece grommet)
 */
function buildSinglePieceEnclosureParts(params, m) {
  const mb = new ManifoldMeshBuilder();

  const xL = -m.hw;
  const xR = m.hw;
  const xLi = xL + m.tw;
  const xRi = xR - m.tw;

  const yF = -m.hd;
  const yB = m.hd;
  const yBi = yB - m.tw;

  const tf = m.tf;
  const H = m.H;
  const hasFrontLip = m.frontLipH > 0.25;
  const zFrontLip = tf + m.frontLipH;
  const yFi = hasFrontLip ? (yF + m.tw) : yF;

  // 45° Front-Top Side Wall Chamfer (clamped to stay safely above front lip & ahead of rear gussets)
  const C = m.frontTopChamfer > 0.5
    ? Math.min(m.frontTopChamfer, H - zFrontLip - 8.0, (yBi - yFi) - 40.0)
    : 0.0;
  const hasChamfer = C > 0.5;
  const zChamferStart = H - C;
  const yChamferEnd = yF + C;

  // Rear inner corner vertical fillet (g) + self-supporting 54.7° top-rear corbel gusset (G)
  const maxG = Math.max(0, Math.min((xRi - xLi) * 0.36, (yBi - yChamferEnd) - 10.0, (H - zFrontLip) * 0.45));
  const g = m.includeCornerBraces ? Math.min(26.0, m.cornerGussetSize * 0.36, maxG) : 0.0;
  const G = m.includeCornerBraces ? Math.min(m.cornerGussetSize, maxG) : 0.0;
  const hasVerticalFillet = g > 0.5;
  const hasCorbel = m.includeCornerBraces && (G - g) > 2.0;
  const zCorbelBot = hasCorbel ? (H - (G - g)) : H;

  const hasCenter = m.includeCenterCutout && m.centerCutoutR > 5.0;
  const hasCenterLip = hasCenter && m.centerCutoutLipH > 0.25;
  const zCenterLip = tf + (hasCenterLip ? m.centerCutoutLipH : 0);

  const footPockets = m.footCenters.map(f => prepareFootPocket(mb, params, m, f));
  const centerHole = hasCenter ? makeCircle2D(0, 0, m.centerCutoutR, 64) : null;
  const centerLipOuter = hasCenterLip ? makeCircle2D(0, 0, m.centerCutoutLipOuterR, 64) : null;

  const addQuad = (a, b, c, d) => {
    const ia = mb.addVertex(a[0], a[1], a[2]);
    const ib = mb.addVertex(b[0], b[1], b[2]);
    const ic = mb.addVertex(c[0], c[1], c[2]);
    const id = mb.addVertex(d[0], d[1], d[2]);
    mb.addQuadIdx(ia, ib, ic, id);
  };

  // Vertical XZ face at fixed Y (maps 2D (x, z) -> 3D (x, yVal, z); det = -1 so !facePlusY)
  const addXZFace = (contourXZ, holesXZ, yVal, facePlusY) => {
    const tmp = new ManifoldMeshBuilder();
    tmp.addTriangulatedZ(ensureCCW2D(contourXZ), holesXZ, 0, !facePlusY);
    mb.appendMapped(tmp, (tx, ty) => [tx, yVal, ty], false);
  };

  // Vertical YZ face at fixed X (maps 2D (y, z) -> 3D (xVal, y, z); det = +1! Check:
  // (0,0,0)->(1,0,0)->(0,1,0) maps to (xVal,0,0)->(xVal,1,0)->(xVal,0,1), u=(0,1,0), v=(0,0,1), u x v = (+1,0,0) = +X!)
  const addYZFace = (contourYZ, xVal, facePlusX) => {
    const tmp = new ManifoldMeshBuilder();
    tmp.addTriangulatedZ(ensureCCW2D(contourYZ), [], 0, facePlusX);
    mb.appendMapped(tmp, (ty, tz) => [xVal, ty, tz], false);
  };

  // Exact shared breakpoints on all 3 axes (zero T-junctions!)
  const uniqSorted = (arr) => {
    const s = arr.slice().sort((a, b) => a - b);
    const out = [];
    for (let i = 0; i < s.length; i++) {
      if (out.length === 0 || s[i] - out[out.length - 1] > 1e-4) out.push(s[i]);
    }
    return out;
  };
  const xBreaks = uniqSorted([xL, xLi, xRi, xR]);
  const yBreaks = uniqSorted([yF, ...(hasFrontLip ? [yFi] : []), yBi, yB]);
  const zFrontBreaks = uniqSorted([0, tf, ...(hasFrontLip ? [zFrontLip] : []), zChamferStart]);
  const zBackBreaks = uniqSorted([0, tf, ...(hasFrontLip ? [zFrontLip] : []), H]);

  // =========================================================================
  // 1. BOTTOM FLOOR, 4 FOOT CUTOUTS & OPTIONAL LIPPED CENTER CUTOUT (Z = 0 .. tf)
  // =========================================================================
  const bottomPts = [];
  for (let i = 0; i < xBreaks.length - 1; i++) bottomPts.push({ x: xBreaks[i], y: yF });
  for (let j = 0; j < yBreaks.length - 1; j++) bottomPts.push({ x: xR, y: yBreaks[j] });
  for (let i = xBreaks.length - 1; i > 0; i--) bottomPts.push({ x: xBreaks[i], y: yB });
  for (let j = yBreaks.length - 1; j > 0; j--) bottomPts.push({ x: xL, y: yBreaks[j] });
  const bottomHoles = [
    ...footPockets.map(fp => fp.botHole),
    ...(centerHole ? [centerHole] : [])
  ];
  mb.addTriangulatedZ(ensureCCW2D(bottomPts), bottomHoles, 0, false);

  // Exposed interior top floor at Z = tf (chamfered rear corners when vertical corner fillets enabled)
  const innerFloorPoly = ensureCCW2D([
    { x: xLi, y: yFi },
    { x: xRi, y: yFi },
    ...(hasVerticalFillet
      ? [
          { x: xRi, y: yBi - g },
          { x: xRi - g, y: yBi },
          { x: xLi + g, y: yBi },
          { x: xLi, y: yBi - g }
        ]
      : [
          { x: xRi, y: yBi },
          { x: xLi, y: yBi }
        ])
  ]);
  const topFloorHoles = [
    ...footPockets.map(fp => fp.topMainHole),
    ...(hasCenter ? [hasCenterLip ? centerLipOuter : centerHole] : [])
  ];
  mb.addTriangulatedZ(innerFloorPoly, topFloorHoles, tf, true);

  // 4 Foot pockets (retained locator rings + sealed floor + M12 T14 threads, or legacy open holes)
  for (let i = 0; i < footPockets.length; i++) {
    footPockets[i].emitFeatures();
  }

  // Optional Center Circular Floor Cutout barrel + raised drip-dam lip
  if (hasCenter) {
    mb.addWallLoop(centerHole, 0, zCenterLip, true);
    if (hasCenterLip) {
      mb.addWallLoop(centerLipOuter, tf, zCenterLip, false);
      mb.addTriangulatedZ(centerLipOuter, [centerHole], zCenterLip, true);
    }
  }

  // =========================================================================
  // 2. OUTER LEFT / RIGHT SIDE WALLS (with optional 45° Front-Top Chamfer!)
  // =========================================================================
  const outerSideYZ = [];
  for (let j = 0; j < yBreaks.length - 1; j++) outerSideYZ.push({ x: yBreaks[j], y: 0 });
  for (let k = 0; k < zBackBreaks.length - 1; k++) outerSideYZ.push({ x: yB, y: zBackBreaks[k] });
  outerSideYZ.push({ x: yB, y: H });
  if (hasChamfer) {
    outerSideYZ.push({ x: yChamferEnd, y: H });
    outerSideYZ.push({ x: yF, y: zChamferStart });
  } else {
    outerSideYZ.push({ x: yF, y: H });
  }
  for (let k = zFrontBreaks.length - 2; k >= 1; k--) outerSideYZ.push({ x: yF, y: zFrontBreaks[k] });

  addYZFace(outerSideYZ, xL, false);
  addYZFace(outerSideYZ, xR, true);

  // =========================================================================
  // 3. INNER LEFT / RIGHT SIDE WALLS (with 45° Front-Top Chamfer & Rear Corbel!)
  // =========================================================================
  const ySideBackLimit = hasVerticalFillet ? (yBi - g) : yBi;
  const innerSideYZ = [];
  if (hasFrontLip) {
    innerSideYZ.push({ x: yFi, y: tf });
    innerSideYZ.push({ x: ySideBackLimit, y: tf });
    if (hasCorbel) {
      innerSideYZ.push({ x: ySideBackLimit, y: zCorbelBot });
      innerSideYZ.push({ x: yBi - G, y: H });
    } else {
      innerSideYZ.push({ x: ySideBackLimit, y: H });
    }
    if (hasChamfer) {
      innerSideYZ.push({ x: yChamferEnd, y: H });
      innerSideYZ.push({ x: yF, y: zChamferStart });
    } else {
      innerSideYZ.push({ x: yF, y: H });
    }
    innerSideYZ.push({ x: yF, y: zFrontLip });
    innerSideYZ.push({ x: yFi, y: zFrontLip });
  } else {
    innerSideYZ.push({ x: yF, y: tf });
    innerSideYZ.push({ x: ySideBackLimit, y: tf });
    if (hasCorbel) {
      innerSideYZ.push({ x: ySideBackLimit, y: zCorbelBot });
      innerSideYZ.push({ x: yBi - G, y: H });
    } else {
      innerSideYZ.push({ x: ySideBackLimit, y: H });
    }
    if (hasChamfer) {
      innerSideYZ.push({ x: yChamferEnd, y: H });
      innerSideYZ.push({ x: yF, y: zChamferStart });
    } else {
      innerSideYZ.push({ x: yF, y: H });
    }
  }

  addYZFace(innerSideYZ, xLi, true);
  addYZFace(innerSideYZ, xRi, false);

  // =========================================================================
  // 4. TOP U-SHAPED RIM AT Z = H (OPEN TOP!) & 45° BEVEL CAPS
  // =========================================================================
  const topCornerG = hasCorbel ? G : g;
  const topRimPoly = ensureCCW2D([
    { x: xL, y: yChamferEnd },
    { x: xLi, y: yChamferEnd },
    ...(topCornerG > 0.5
      ? [
          { x: xLi, y: yBi - topCornerG },
          { x: xLi + topCornerG, y: yBi },
          { x: xRi - topCornerG, y: yBi },
          { x: xRi, y: yBi - topCornerG }
        ]
      : [
          { x: xLi, y: yBi },
          { x: xRi, y: yBi }
        ]),
    { x: xRi, y: yChamferEnd },
    { x: xR, y: yChamferEnd },
    { x: xR, y: yB },
    { x: xL, y: yB }
  ]);
  // Ensure topRimPoly back edge shares exact xBreaks vertices with outer back face
  const topRimSplit = insertSplitPointsOnPoly(topRimPoly, [
    { x: xLi, y: yB },
    { x: xRi, y: yB }
  ]);
  mb.addTriangulatedZ(topRimSplit, [], H, true);

  if (hasChamfer) {
    // 45° Front-Top Bevel Cap faces (normal pointing -Y, +Z)
    addQuad([xL, yF, zChamferStart], [xLi, yF, zChamferStart], [xLi, yChamferEnd, H], [xL, yChamferEnd, H]);
    addQuad([xRi, yF, zChamferStart], [xR, yF, zChamferStart], [xR, yChamferEnd, H], [xRi, yChamferEnd, H]);
  }

  // =========================================================================
  // 5. REAR INNER CORNER VERTICAL FILLETS & 54.7° TOP-REAR CORBEL GUSSETS
  // =========================================================================
  if (hasVerticalFillet) {
    // Left vertical diagonal face: (xLi, yBi - g) -> (xLi + g, yBi), Z in [tf, zCorbelBot]
    addQuad(
      [xLi, yBi - g, tf],
      [xLi + g, yBi, tf],
      [xLi + g, yBi, zCorbelBot],
      [xLi, yBi - g, zCorbelBot]
    );
    // Right vertical diagonal face: (xRi - g, yBi) -> (xRi, yBi - g), Z in [tf, zCorbelBot]
    addQuad(
      [xRi - g, yBi, tf],
      [xRi, yBi - g, tf],
      [xRi, yBi - g, zCorbelBot],
      [xRi - g, yBi, zCorbelBot]
    );
  }
  if (hasCorbel) {
    // Coplanar 54.7° underside corbel trapezoid quads (zero overhangs, zero supports!)
    addQuad(
      [xLi, yBi - g, zCorbelBot],
      [xLi + g, yBi, zCorbelBot],
      [xLi + G, yBi, H],
      [xLi, yBi - G, H]
    );
    addQuad(
      [xRi - g, yBi, zCorbelBot],
      [xRi, yBi - g, zCorbelBot],
      [xRi, yBi - G, H],
      [xRi - G, yBi, H]
    );
  }

  // =========================================================================
  // 6. FRONT OUTER FACE (Y = yF, normal -Y) & OPTIONAL FRONT DRIP LIP
  // =========================================================================
  const zFrontSolidTop = hasFrontLip ? zFrontLip : tf;
  for (let i = 0; i < xBreaks.length - 1; i++) {
    const xa = xBreaks[i], xb = xBreaks[i + 1];
    const isMiddleBay = (i === 1);
    for (let k = 0; k < zFrontBreaks.length - 1; k++) {
      const za = zFrontBreaks[k], zb = zFrontBreaks[k + 1];
      if (isMiddleBay && zb > zFrontSolidTop + 1e-4) continue;
      addQuad([xa, yF, za], [xb, yF, za], [xb, yF, zb], [xa, yF, zb]);
    }
  }

  if (hasFrontLip) {
    addQuad([xLi, yF, zFrontLip], [xRi, yF, zFrontLip], [xRi, yFi, zFrontLip], [xLi, yFi, zFrontLip]);
    addQuad([xRi, yFi, tf], [xLi, yFi, tf], [xLi, yFi, zFrontLip], [xRi, yFi, zFrontLip]);
  }

  // =========================================================================
  // 7. BACK WALL (Y = yBi .. yB) WITH CIRCULAR POWER CORD PASS-THROUGH HOLE
  // =========================================================================
  const cordR = params.cordHoleDia * 0.5;
  const cordCircleXZ = makeCircle2D(params.cordOffsetX, params.cordHeightZ, cordR, 48);

  const backOuterPts = [];
  for (let i = 0; i < xBreaks.length - 1; i++) backOuterPts.push({ x: xBreaks[i], y: 0 });
  for (let k = 0; k < zBackBreaks.length - 1; k++) backOuterPts.push({ x: xR, y: zBackBreaks[k] });
  for (let i = xBreaks.length - 1; i > 0; i--) backOuterPts.push({ x: xBreaks[i], y: H });
  for (let k = zBackBreaks.length - 1; k > 0; k--) backOuterPts.push({ x: xL, y: zBackBreaks[k] });
  addXZFace(backOuterPts, [cordCircleXZ], yB, true);

  const xBackInnerL = hasVerticalFillet ? (xLi + g) : xLi;
  const xBackInnerR = hasVerticalFillet ? (xRi - g) : xRi;
  const backInnerPts = [
    { x: xBackInnerL, y: tf },
    { x: xBackInnerR, y: tf }
  ];
  if (hasCorbel) {
    backInnerPts.push({ x: xBackInnerR, y: zCorbelBot });
    backInnerPts.push({ x: xRi - G, y: H });
    backInnerPts.push({ x: xLi + G, y: H });
    backInnerPts.push({ x: xBackInnerL, y: zCorbelBot });
  } else {
    backInnerPts.push({ x: xBackInnerR, y: H });
    backInnerPts.push({ x: xBackInnerL, y: H });
  }
  addXZFace(backInnerPts, [cordCircleXZ], yBi, false);

  const nC = cordCircleXZ.length;
  for (let i = 0; i < nC; i++) {
    const j = (i + 1) % nC;
    const pA = cordCircleXZ[i];
    const pB = cordCircleXZ[j];
    addQuad([pA.x, yBi, pA.y], [pB.x, yBi, pB.y], [pB.x, yB, pB.y], [pA.x, yB, pA.y]);
  }

  mb.ensureOutwardWinding();

  const parts = [
    createPart({
      id: 'splash_shield_monolithic',
      name: 'Inland Grinder Splash Shield (1-Piece)',
      category: 'enclosure',
      filename: '01_inland_grinder_splash_shield_1pc.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x38bdf8,
      roughness: 0.36,
      metalness: 0.08,
      cutawayGroup: true,
      assemblyTransform: {
        position: [0, 0, 0],
        rotation: [0, 0, 0]
      },
      explodedOffset: [0, 0, 0],
      printOrientationNote: `Monolithic ${m.W.toFixed(0)}×${m.D.toFixed(0)}×${m.H.toFixed(0)} mm open-top splash shield (Z = 0 flat on floor, zero supports). Requires a ≥400 mm large-format printer or OrcaSlicer's Cut tool — switch to "Modular Interlocking Kit" for standard 220–340 mm print beds!`
    })
  ];

  if (params.includeCordGrommet) {
    parts.push(...buildCordGrommetParts(params, m));
  }
  if (m.includeThreadedFeet) {
    parts.push(...buildThreadedFootParts(params, m));
  }

  return parts;
}

/**
 * Master builder: generates all printable parts for either 'modular-interlock' or 'single-piece' mode.
 */
export function buildGrinderSplashShieldParts(params, m) {
  if (params.buildMode === 'single-piece') {
    return buildSinglePieceEnclosureParts(params, m);
  }

  const parts = [];

  // =========================================================================
  // PRE-COMPUTE WRAP-AROUND FRONT-TOP BRACE SPAN & FRONT FLOOR TOWER MERGE!
  // When the lower front edge rail sits below Z <= 150 mm (e.g. Z = 90 mm on Bambu H2S),
  // fuse it monolithically straight into Floor Tile — Front-Left / Front-Right (fewer parts, zero seam)!
  // =========================================================================
  const hasBevel = m.frontTopChamfer > 0.5;
  const frontRailZ0 = m.tf + m.cornerTowerH;
  const cornerClearBack = m.hasTopCornerCap ? m.topCapBackArm : m.postArm;
  const cornerClearSide = m.hasTopCornerCap ? m.topCapSideArm : m.postArm;

  const useWrapBevelBrace = Boolean(params.includeTopRimRails) && hasBevel && (m.frontTopChamfer >= 18.0);
  let wrapFrontWing = 0.0;
  let wrapTopWing = 0.0;

  if (useWrapBevelBrace) {
    const C = m.frontTopChamfer;
    const dovetailBedReserve = m.includeCornerBraces ? (m.topMaleDepth * Math.SQRT1_2 + 1.0) : 0.0;
    const maxArchX = Math.max(params.bedWidth, params.bedDepth) - 18.0 - dovetailBedReserve;
    const maxArchZ = params.bedHeight - 12.0;
    const maxWingSum = Math.max(0.0, (maxArchX - C * Math.SQRT2) * Math.SQRT2);
    const maxSingleWing = Math.max(0.0, (maxArchZ - m.frontRailDepth) * Math.SQRT2);

    const availTopSpan = Math.max(0.0, (m.hd - cornerClearSide - m.clr) - (-m.hd + C));
    const minLowerFrontRailH = 38.0;
    const availFrontSpan = Math.max(0.0, (m.H - C) - (frontRailZ0 + minLowerFrontRailH + m.clr));

    wrapTopWing = Math.min(availTopSpan, maxSingleWing, maxWingSum * 0.52);
    if (availTopSpan - wrapTopWing < 24.0 && availTopSpan <= maxSingleWing && availTopSpan <= maxWingSum - 45.0) {
      wrapTopWing = availTopSpan;
    }
    wrapFrontWing = Math.min(availFrontSpan, maxSingleWing, Math.max(0.0, maxWingSum - wrapTopWing));
    if (availTopSpan > wrapTopWing + 0.5 && availTopSpan <= maxSingleWing && availTopSpan <= maxWingSum - wrapFrontWing) {
      wrapTopWing = availTopSpan;
    }
    if (wrapFrontWing > 20.0) {
      const jointZ = (m.H - C) - wrapFrontWing;
      if (Math.abs(jointZ - m.wallZMid) < 16.0) {
        const pushPast = (m.H - C) - (m.wallZMid - 20.0);
        if (pushPast <= availFrontSpan && pushPast <= maxSingleWing && pushPast + wrapTopWing <= maxWingSum) {
          wrapFrontWing = pushPast;
        } else {
          wrapFrontWing = Math.max(12.0, (m.H - C) - (m.wallZMid + 18.0));
        }
      }
    }
    wrapFrontWing = Math.round(wrapFrontWing * 10) / 10;
    wrapTopWing = Math.round(wrapTopWing * 10) / 10;
  }

  const frontRailZTop = hasBevel
    ? (m.H - m.frontTopChamfer - wrapFrontWing - m.clr)
    : m.H;
  const mergeFrontRailIntoFloor =
    m.includeCornerBraces &&
    useWrapBevelBrace &&
    frontRailZTop > frontRailZ0 + 1.0 &&
    frontRailZTop <= Math.min(params.bedHeight - 10.0, 150.0);

  // =========================================================================
  // 1. FOUR INTERLOCKING FLOOR QUADRANTS (Sealed Threaded Foot Pockets + Integral Front Tower + Peg!)
  // =========================================================================
  const floorSpecs = [
    { id: 'floor_fl', quad: 'fl', isFront: true,  file: '01_floor_front_left.stl',  name: 'Floor Tile — Front-Left',  color: 0x334155, exp: [-26, -26, -18] },
    { id: 'floor_fr', quad: 'fr', isFront: true,  file: '02_floor_front_right.stl', name: 'Floor Tile — Front-Right', color: 0x3f4e63, exp: [ 26, -26, -18] },
    { id: 'floor_bl', quad: 'bl', isFront: false, file: '03_floor_back_left.stl',   name: 'Floor Tile — Back-Left',   color: 0x3f4e63, exp: [-26,  26, -18] },
    { id: 'floor_br', quad: 'br', isFront: false, file: '04_floor_back_right.stl',  name: 'Floor Tile — Back-Right',  color: 0x334155, exp: [ 26,  26, -18] }
  ];

  for (const fs of floorSpecs) {
    const res = buildFloorQuadrantMesh(params, m, fs.quad, {
      frontTowerOverrideZ: (fs.isFront && mergeFrontRailIntoFloor) ? frontRailZTop : null,
      omitFrontPeg: false
    });
    parts.push(
      createPart({
        id: fs.id,
        name: fs.name,
        category: 'floor',
        filename: fs.file,
        mesh: res.mesh,
        printable: true,
        qty: 1,
        color: fs.color,
        roughness: 0.44,
        metalness: 0.10,
        assemblyTransform: {
          position: [-res.sx, -res.sy, -res.sz],
          rotation: [0, 0, 0]
        },
        explodedOffset: fs.exp,
        printOrientationNote: fs.isFront && mergeFrontRailIntoFloor
          ? `Print flat on bottom face (Z = 0, ZERO supports). Integrates the lower front edge rail up to Z = ${frontRailZTop.toFixed(0)} mm with a top vertical alignment peg that locks into the top-down Wrap-Around Front-Top Brace, curved front-lip buttress ramp, and sealed M${m.footThreadDia.toFixed(0)} (T${Math.round(m.footThreadClearance * 100)}) foot threads!`
          : `Print flat on bottom face (Z = 0, ZERO supports). Features sealed grinder foot locator ring with M${m.footThreadDia.toFixed(0)} (T${Math.round(m.footThreadClearance * 100)}) center threads, lipped center cutout, and reinforced corner buttress tower.`
      })
    );
  }

  // =========================================================================
  // 2. FOUR INTERLOCKING BACK WALL PANELS (Smooth Inner Face Down on Engineering Plate!)
  // =========================================================================
  const cordHoleSpec = {
    cx: params.cordOffsetX,
    cz: params.cordHeightZ,
    r: params.cordHoleDia * 0.5
  };

  const useWallDrip = Boolean(params.includeWallDripLip);
  const backDripMargin = m.postArm + m.clr + 0.8;
  const sideFrontDripMargin = m.frontRailDepth + m.clr + 0.8;
  const sideRearDripMargin = m.postArm + m.clr + 0.8;
  const maxDripRailLen = Math.max(params.bedWidth, params.bedDepth) - 18.0;

  // Helper: computes open-ended 45° sliding dovetail grooves on BOTH lower wall panels AND
  // TWO separate Slide-In Drip Lip Rails per wall (First = Left/Front, Second = Right/Back)!
  // Each rail slides smoothly lengthwise from the panel's straight outer edge until its 45° dovetail
  // tongue bottoms solidly against the built-in closed end-stop at the center (or cord-hole margin).
  const computeWallDripLayout = (spanStart, spanEnd, cordHole = null) => {
    if (!useWallDrip || spanEnd - spanStart < 14.0 || m.dripGrooveHeadBot <= m.wallZBot + 1.0 || m.dripGrooveHeadTop >= m.wallZMid - 2.0) {
      return { grooveFirst: null, grooveSecond: null, railFirst: null, railSecond: null };
    }

    let ex0 = null;
    let ex1 = null;
    if (cordHole) {
      const rSafe = cordHole.r + 2.6;
      const zClearTop = m.dripGrooveHeadTop + 1.0;
      if (cordHole.cz - rSafe < zClearTop) {
        const dy = Math.max(0, cordHole.cz - zClearTop);
        const dx = dy < rSafe ? Math.sqrt(Math.max(0, rSafe * rSafe - dy * dy)) : 0;
        ex0 = cordHole.cx - dx;
        ex1 = cordHole.cx + dx;
      }
    }

    const seamWebHalf = 0.9;
    const seamBodyHalf = 0.20;

    // First-column panel (u <= 0): groove opens at outer left edge u0, closes at uStopFirst
    let stopFirst = -seamWebHalf;
    let bodyEndFirst = -seamBodyHalf;
    if (ex0 !== null && ex0 < stopFirst) {
      stopFirst = ex0;
      bodyEndFirst = ex0;
    }
    let grooveFirst = null;
    let railFirst = null;
    if (stopFirst - spanStart >= 10.0) {
      grooveFirst = { openEnd: 'left', uStop: stopFirst };
      const tEnd = stopFirst - 0.25;
      if (tEnd - spanStart >= 6.0) {
        railFirst = { u0: spanStart, u1: bodyEndFirst, tongues: [[spanStart, tEnd]] };
      }
    }

    // Second-column panel (u >= 0): groove opens at outer right edge u1, closes at uStopSecond
    let stopSecond = seamWebHalf;
    let bodyStartSecond = seamBodyHalf;
    if (ex1 !== null && ex1 > stopSecond) {
      stopSecond = ex1;
      bodyStartSecond = ex1;
    }
    let grooveSecond = null;
    let railSecond = null;
    if (spanEnd - stopSecond >= 10.0) {
      grooveSecond = { openEnd: 'right', uStop: stopSecond };
      const tStart = stopSecond + 0.25;
      if (spanEnd - tStart >= 6.0) {
        railSecond = { u0: bodyStartSecond, u1: spanEnd, tongues: [[tStart, spanEnd]] };
      }
    }

    return { grooveFirst, grooveSecond, railFirst, railSecond };
  };

  const backDripLayout = computeWallDripLayout(-m.hw + backDripMargin, m.hw - backDripMargin, cordHoleSpec);
  const sideDripLayout = computeWallDripLayout(-m.hd + sideFrontDripMargin, m.hd - sideRearDripMargin, null);

  const backSpecs = [
    { id: 'back_ll', file: '05_back_wall_lower_left.stl',  name: 'Back Wall — Lower-Left (Cord Cutout)',  u0: m.backX0, u1: 0,        z0: m.wallZBot, z1: m.wallZMid, first: true,  lower: true,  color: 0x0ea5e9, exp: [-20, 48, 0],  groove: backDripLayout.grooveFirst },
    { id: 'back_lr', file: '06_back_wall_lower_right.stl', name: 'Back Wall — Lower-Right (Cord Cutout)', u0: 0,        u1: m.backX1, z0: m.wallZBot, z1: m.wallZMid, first: false, lower: true,  color: 0x38bdf8, exp: [ 20, 48, 0],  groove: backDripLayout.grooveSecond },
    { id: 'back_ul', file: '07_back_wall_upper_left.stl',  name: 'Back Wall — Upper-Left',                u0: m.backX0, u1: 0,        z0: m.wallZMid, z1: m.wallZTop, first: true,  lower: false, color: 0x38bdf8, exp: [-20, 48, 36], groove: null },
    { id: 'back_ur', file: '08_back_wall_upper_right.stl', name: 'Back Wall — Upper-Right',               u0: 0,        u1: m.backX1, z0: m.wallZMid, z1: m.wallZTop, first: false, lower: false, color: 0x0ea5e9, exp: [ 20, 48, 36], groove: null }
  ];

  for (const bs of backSpecs) {
    const res = buildWallPanelMesh(params, m, {
      u0: bs.u0, u1: bs.u1, z0: bs.z0, z1: bs.z1,
      isFirstCol: bs.first, isLowerRow: bs.lower,
      cordHole: bs.lower ? cordHoleSpec : null,
      dripSlideGroove: bs.groove,
      mirrorBedX: true
    });
    parts.push(
      createPart({
        id: bs.id,
        name: bs.name,
        category: 'back_wall',
        filename: bs.file,
        mesh: res.mesh,
        printable: true,
        qty: 1,
        color: bs.color,
        roughness: 0.36,
        metalness: 0.08,
        cutawayGroup: true,
        assemblyTransform: {
          position: [res.sx, m.yBackInner, -res.sy],
          rotation: [-Math.PI * 0.5, 0, Math.PI]
        },
        explodedOffset: bs.exp,
        printOrientationNote: bs.groove
          ? 'Print DEAD FLAT with smooth INNER wall face down on the Engineering Plate (Z = 0, ZERO protrusions, ZERO supports)! Open-ended 45° sliding dovetail groove lets the separate Drip Lip Rail slide cleanly in from the outer edge right up to its built-in center stop.'
          : 'Print DEAD FLAT with smooth INNER wall face down on the Engineering Plate (Z = 0, ZERO supports). Snap dovetails together and drop into rear floor channel.'
      })
    );
  }

  // =========================================================================
  // 3. LEFT & RIGHT SIDE WALL PANELS (Smooth Inner Face Down on Engineering Plate!)
  // =========================================================================
  let frontUpperChamfer = null;
  if (hasBevel) {
    const bevelInset = m.hasAnyTopCap ? (m.topCapSpine + m.paneClr * 0.5) * Math.SQRT2 : 0;
    const Kpanel = (m.H + m.hd - m.frontTopChamfer) - bevelInset;
    const xCut = m.wallZTop - Kpanel;
    const yCut = Kpanel + m.sideY0;
    if (xCut > m.sideY0 + 6.0 && xCut < -6.0 && yCut > m.wallZMid + 6.0 && yCut < m.wallZTop - 6.0) {
      frontUpperChamfer = { xCut, yCut };
    }
  }

  const sidePanelDefs = [
    { prefix: 'left',  label: 'Left Wall',  isRight: false, xInner: m.xLeftInner,  expX: -52, idxBase: 9,  cA: 0x0284c7, cB: 0x38bdf8 },
    { prefix: 'right', label: 'Right Wall', isRight: true,  xInner: m.xRightInner, expX:  52, idxBase: 13, cA: 0x0284c7, cB: 0x38bdf8 }
  ];

  for (const sd of sidePanelDefs) {
    const tiles = [
      { suf: 'fl', title: 'Front-Lower', u0: m.sideY0, u1: 0,        z0: m.wallZBot, z1: m.wallZMid, first: true,  lower: true,  color: sd.cA, exp: [sd.expX, -20, 0],  ch: null,              groove: sideDripLayout.grooveFirst },
      { suf: 'bl', title: 'Back-Lower',  u0: 0,        u1: m.sideY1, z0: m.wallZBot, z1: m.wallZMid, first: false, lower: true,  color: sd.cB, exp: [sd.expX,  20, 0],  ch: null,              groove: sideDripLayout.grooveSecond },
      { suf: 'fu', title: hasBevel ? 'Front-Upper (45° Cut)' : 'Front-Upper', u0: m.sideY0, u1: 0, z0: m.wallZMid, z1: m.wallZTop, first: true, lower: false, color: sd.cB, exp: [sd.expX, -20, 36], ch: frontUpperChamfer, groove: null },
      { suf: 'bu', title: 'Back-Upper',  u0: 0,        u1: m.sideY1, z0: m.wallZMid, z1: m.wallZTop, first: false, lower: false, color: sd.cA, exp: [sd.expX,  20, 36], ch: null,              groove: null }
    ];

    tiles.forEach((t, k) => {
      const res = buildWallPanelMesh(params, m, {
        u0: t.u0, u1: t.u1, z0: t.z0, z1: t.z1,
        isFirstCol: t.first, isLowerRow: t.lower,
        cordHole: null,
        topLeftChamfer: t.ch,
        dripSlideGroove: t.groove,
        mirrorBedX: !sd.isRight
      });
      parts.push(
        createPart({
          id: `${sd.prefix}_wall_${t.suf}`,
          name: `${sd.label} — ${t.title}`,
          category: `${sd.prefix}_wall`,
          filename: `${String(sd.idxBase + k).padStart(2, '0')}_${sd.prefix}_wall_${t.suf}.stl`,
          mesh: res.mesh,
          printable: true,
          qty: 1,
          color: t.color,
          roughness: 0.36,
          metalness: 0.08,
          cutawayGroup: true,
          assemblyTransform: sd.isRight
            ? {
                position: [sd.xInner, -res.sx, -res.sy],
                rotation: [Math.PI * 0.5, Math.PI * 0.5, 0]
              }
            : {
                position: [sd.xInner, res.sx, -res.sy],
                rotation: [Math.PI * 0.5, -Math.PI * 0.5, 0]
              },
          explodedOffset: t.exp,
          printOrientationNote: t.groove
            ? 'Print DEAD FLAT with smooth INNER wall face down on the Engineering Plate (Z = 0, ZERO protrusions, ZERO supports)! Open-ended 45° sliding dovetail groove lets the separate Drip Lip Rail slide cleanly in from the outer edge right up to its built-in center stop.'
            : 'Print DEAD FLAT with smooth INNER wall face down on the Engineering Plate (Z = 0, ZERO supports). Locks into floor buttress channel, rear corner post, front bumper rail, and wrap-around front-top brace.'
        })
      );
    });
  }

  // =========================================================================
  // 4. REINFORCED 90° REAR CORNER POSTS (1-Piece Full-Height on Tall Beds, Auto-Split on Short Beds!)
  // =========================================================================
  const postZ0 = m.tf + m.cornerTowerH;
  const postZTop = m.hasTopCornerCap ? (m.H - m.topCapH) : m.H;
  const postTotalH = Math.max(40.0, postZTop - postZ0);
  const maxSingleVertH = params.bedHeight - 8.0;
  const singlePiecePost = postTotalH <= maxSingleVertH;

  const cornerDefs = [
    { side: 'left',  label: 'Back-Left',  xCorner: -m.hw, expX: -48 },
    { side: 'right', label: 'Back-Right', xCorner:  m.hw, expX:  48 }
  ];

  for (const cd of cornerDefs) {
    if (singlePiecePost) {
      const full = buildCornerPostHalfMesh(m, postTotalH, cd.side, 'single');
      parts.push(
        createPart({
          id: `corner_post_${cd.side}`,
          name: `${cd.label} Corner Post (Full-Height 1-Pc)`,
          category: 'frame',
          filename: `17_corner_post_${cd.side}_full.stl`,
          mesh: full.mesh,
          printable: true,
          qty: 1,
          color: 0x475569,
          roughness: 0.42,
          metalness: 0.14,
          assemblyTransform: {
            position: [cd.xCorner - full.sx, m.hd - full.sy, postZ0 - full.sz],
            rotation: [0, 0, 0]
          },
          explodedOffset: [cd.expX, 46, 18],
          printOrientationNote: `Print upright on Z = 0 (${postTotalH.toFixed(0)} mm tall, ZERO supports). Single solid full-height column bridges across the horizontal wall seam with zero mid-joint!`
        })
      );
    } else {
      const postLowerH = Math.round(postTotalH * 0.42 * 10) / 10;
      const postUpperH = postTotalH - postLowerH;
      const low = buildCornerPostHalfMesh(m, postLowerH, cd.side, 'lower');
      const up = buildCornerPostHalfMesh(m, postUpperH, cd.side, 'upper');

      parts.push(
        createPart({
          id: `corner_post_${cd.side}_lower`,
          name: `${cd.label} Corner Post (Lower)`,
          category: 'frame',
          filename: `17a_corner_post_${cd.side}_lower.stl`,
          mesh: low.mesh,
          printable: true,
          qty: 1,
          color: 0x475569,
          roughness: 0.42,
          metalness: 0.14,
          assemblyTransform: {
            position: [cd.xCorner - low.sx, m.hd - low.sy, postZ0 - low.sz],
            rotation: [0, 0, 0]
          },
          explodedOffset: [cd.expX, 46, 0],
          printOrientationNote: 'Print upright on Z = 0 (ZERO supports). Drops onto the rear floor buttress peg with a 45° triangular inner corner spine locking Back & Side walls at 90°.'
        }),
        createPart({
          id: `corner_post_${cd.side}_upper`,
          name: `${cd.label} Corner Post (Upper)`,
          category: 'frame',
          filename: `17b_corner_post_${cd.side}_upper.stl`,
          mesh: up.mesh,
          printable: true,
          qty: 1,
          color: 0x64748b,
          roughness: 0.42,
          metalness: 0.14,
          assemblyTransform: {
            position: [cd.xCorner - up.sx, m.hd - up.sy, postZ0 + postLowerH - up.sz],
            rotation: [0, 0, 0]
          },
          explodedOffset: [cd.expX, 46, 38],
          printOrientationNote: 'Print upright on Z = 0 (ZERO supports). Peg-locked staggered split bridges across the horizontal mid-seam and keys into the gusseted Top Rear Corner Cap.'
        })
      );
    }
  }

  // =========================================================================
  // 5. FRONT VERTICAL BUMPER RAILS (Only emitted when NOT already merged into Front Floor Tiles!)
  // =========================================================================
  const frontRailTotalH = Math.max(30.0, frontRailZTop - frontRailZ0);
  const singlePieceFrontRail = frontRailTotalH <= maxSingleVertH;

  const frontRailSides = [
    { side: 'left',  label: 'Front-Left',  xCenter: m.xLeftCenter,  expX: -54 },
    { side: 'right', label: 'Front-Right', xCenter: m.xRightCenter, expX:  54 }
  ];

  const frontRailNeedsTopPeg = useWrapBevelBrace && m.includeCornerBraces && (wrapFrontWing >= m.frontPegH + 4.0);

  if (!mergeFrontRailIntoFloor) {
    if (singlePieceFrontRail) {
      const frontFullMesh = buildFrontRailHalfMesh(m, frontRailTotalH, 'single', frontRailNeedsTopPeg);
      for (const fs of frontRailSides) {
        parts.push(
          createPart({
            id: `front_rail_${fs.side}`,
            name: `${fs.label} Edge Rail (${wrapFrontWing > 4 ? 'Lower Peg-Locked' : 'Full-Height 1-Pc'})`,
            category: 'frame',
            filename: `18_front_rail_${fs.side}.stl`,
            mesh: frontFullMesh.mesh,
            printable: true,
            qty: 1,
            color: 0x475569,
            roughness: 0.42,
            metalness: 0.14,
            assemblyTransform: {
              position: [fs.xCenter - frontFullMesh.sx, -m.hd - frontFullMesh.sy, frontRailZ0 - frontFullMesh.sz],
              rotation: [0, 0, 0]
            },
            explodedOffset: [fs.expX, -42, 10],
            printOrientationNote: `Print upright on Z = 0 (${frontRailTotalH.toFixed(0)} mm tall, ZERO supports). Locks vertically onto the floor front buttress peg and mates into the top-down Wrap-Around Front-Top Brace!`
          })
        );
      }
    } else {
      let frontLowerH = Math.round(frontRailTotalH * 0.43 * 10) / 10;
      const splitZ = frontRailZ0 + frontLowerH;
      if (Math.abs(splitZ - m.wallZMid) < 22.0 && frontRailTotalH > 90.0) {
        frontLowerH = Math.max(30.0, Math.round((m.wallZMid - 28.0 - frontRailZ0) * 10) / 10);
      }
      const frontUpperH = Math.max(24.0, frontRailTotalH - frontLowerH);
      const frontLowerMesh = buildFrontRailHalfMesh(m, frontLowerH, 'lower', false);
      const frontUpperMesh = buildFrontRailHalfMesh(m, frontUpperH, 'upper', frontRailNeedsTopPeg);

      for (const fs of frontRailSides) {
        parts.push(
          createPart({
            id: `front_rail_${fs.side}_lower`,
            name: `${fs.label} Edge Rail (Lower)`,
            category: 'frame',
            filename: `18a_front_rail_${fs.side}_lower.stl`,
            mesh: frontLowerMesh.mesh,
            printable: true,
            qty: 1,
            color: 0x475569,
            roughness: 0.42,
            metalness: 0.14,
            assemblyTransform: {
              position: [fs.xCenter - frontLowerMesh.sx, -m.hd - frontLowerMesh.sy, frontRailZ0 - frontLowerMesh.sz],
              rotation: [0, 0, 0]
            },
            explodedOffset: [fs.expX, -42, 0],
            printOrientationNote: 'Print upright on Z = 0 (ZERO supports). Locks onto the front floor corner buttress peg and stiffens the open front wall edge.'
          }),
          createPart({
            id: `front_rail_${fs.side}_upper`,
            name: `${fs.label} Edge Rail (Upper)`,
            category: 'frame',
            filename: `18b_front_rail_${fs.side}_upper.stl`,
            mesh: frontUpperMesh.mesh,
            printable: true,
            qty: 1,
            color: 0x64748b,
            roughness: 0.42,
            metalness: 0.14,
            assemblyTransform: {
              position: [fs.xCenter - frontUpperMesh.sx, -m.hd - frontUpperMesh.sy, frontRailZ0 + frontLowerH - frontUpperMesh.sz],
              rotation: [0, 0, 0]
            },
            explodedOffset: [fs.expX, -42, 38],
            printOrientationNote: 'Print upright on Z = 0 (ZERO supports). Peg-locked staggered split bridges across the horizontal side-wall seam and pegs into the top-down Wrap-Around Brace.'
          })
        );
      }
    }
  }

  // Pre-compute top rim spans so Top Rear Corner Caps know which arms receive top-down dovetails!
  const backSpanStart = -m.hw + cornerClearBack + m.clr;
  const backSpanEnd = m.hw - cornerClearBack - m.clr;
  const backSpanLen = backSpanEnd - backSpanStart;

  const sideSpanStart = hasBevel
    ? (-m.hd + m.frontTopChamfer + wrapTopWing + m.clr)
    : (-m.hd + m.frontRailDepth + m.clr);
  const sideSpanEnd = m.hd - cornerClearSide - m.clr;
  const sideSpanLen = sideSpanEnd - sideSpanStart;

  const capHasBackSocket = Boolean(params.includeTopRimRails) && m.includeCornerBraces && (backSpanLen > 18);
  const capHasSideSocket =
    Boolean(params.includeTopRimRails) &&
    m.includeCornerBraces &&
    (sideSpanLen > 18 || (useWrapBevelBrace && wrapTopWing >= 4.0));

  // =========================================================================
  // 6. LONG GUSSETED 90° TOP REAR CORNER CAP BRACKETS (With Top-Down Dovetail Sockets!)
  // =========================================================================
  if (m.hasTopCornerCap) {
    for (const cd of cornerDefs) {
      const cap = buildTopCornerCapMesh(m, cd.side, {
        hasBackSocket: capHasBackSocket,
        hasSideSocket: capHasSideSocket
      });
      parts.push(
        createPart({
          id: `top_corner_cap_${cd.side}`,
          name: `Top Rear Corner Brace Cap (${cd.label})`,
          category: 'frame',
          filename: `21_${cd.side}_top_corner_gusset_cap.stl`,
          mesh: cap.mesh,
          printable: true,
          qty: 1,
          color: 0x0f766e,
          roughness: 0.38,
          metalness: 0.14,
          assemblyTransform: {
            position: [cd.xCorner - cap.sx, m.hd + cap.sy, m.H + cap.sz],
            rotation: [Math.PI, 0, 0]
          },
          explodedOffset: [cd.expX, 48, 72],
          printOrientationNote: `Print UPSIDE-DOWN flat on top face (${m.topCapBackArm.toFixed(0)}×${m.topCapSideArm.toFixed(0)} mm, ZERO supports). Peg locks into Rear Corner Post while vertical dovetail sockets lock the Back Top Rim & Wrap-Around Front-Top Brace top-down!`
        })
      );
    }
  }

  // =========================================================================
  // 7. OPTIONAL TOP RIM BRIDGES & TOP-DOWN INTERLOCKING WRAP-AROUND 45° BRACES (100% OPEN TOP!)
  // =========================================================================
  if (params.includeTopRimRails) {
    const maxSingleRailLen = Math.max(params.bedWidth, params.bedDepth) - 18.0;

    // Back top rim spans cleanly between the two top corner caps / posts (dovetail-locked top-down!)
    if (backSpanLen > 18) {
      const backMaleLock = m.hasTopCornerCap && capHasBackSocket;
      if (backSpanLen + (backMaleLock ? 2 * m.topMaleDepth : 0) <= maxSingleRailLen) {
        const meshFull = buildTopRimRailMesh(m, backSpanLen, {
          maleStart: backMaleLock,
          maleEnd: backMaleLock
        });
        parts.push(
          createPart({
            id: 'top_rim_back',
            name: 'Top Rim Bridge — Back (1-Piece Dovetail)',
            category: 'trim',
            filename: '22_top_rim_back_bridge.stl',
            mesh: meshFull,
            printable: true,
            qty: 1,
            color: 0x64748b,
            roughness: 0.40,
            metalness: 0.16,
            assemblyTransform: {
              position: [0.5 * (backSpanStart + backSpanEnd), m.yBackCenter, m.H],
              rotation: [Math.PI, 0, 0]
            },
            explodedOffset: [0, 48, 86],
            printOrientationNote: `Print flat on spine (${backSpanLen.toFixed(0)} mm long, U-channel opening UP, ZERO supports). Drops straight top-down (-Z) into the Left & Right Top Corner Cap dovetail sockets!`
          })
        );
      } else {
        const lenA = Math.round(backSpanLen * 0.44 * 10) / 10;
        const lenB = backSpanLen - lenA - 0.3;
        const meshA = buildTopRimRailMesh(m, lenA, { maleStart: backMaleLock });
        const meshB = buildTopRimRailMesh(m, lenB, { maleEnd: backMaleLock });

        parts.push(
          createPart({
            id: 'top_rim_back_left',
            name: 'Top Rim Edge Cap — Back Left',
            category: 'trim',
            filename: '22a_top_rim_back_left.stl',
            mesh: meshA,
            printable: true,
            qty: 1,
            color: 0x64748b,
            roughness: 0.40,
            metalness: 0.16,
            assemblyTransform: {
              position: [backSpanStart + lenA * 0.5, m.yBackCenter, m.H],
              rotation: [Math.PI, 0, 0]
            },
            explodedOffset: [-14, 48, 86],
            printOrientationNote: 'Print flat on spine (U-channel opening UP, ZERO supports). Drops top-down into the Left Top Corner Cap dovetail socket.'
          }),
          createPart({
            id: 'top_rim_back_right',
            name: 'Top Rim Edge Cap — Back Right (Seam Bridge)',
            category: 'trim',
            filename: '22b_top_rim_back_right.stl',
            mesh: meshB,
            printable: true,
            qty: 1,
            color: 0x475569,
            roughness: 0.40,
            metalness: 0.16,
            assemblyTransform: {
              position: [backSpanEnd - lenB * 0.5, m.yBackCenter, m.H],
              rotation: [Math.PI, 0, 0]
            },
            explodedOffset: [14, 48, 86],
            printOrientationNote: 'Print flat on spine (U-channel opening UP, ZERO supports). Bridges the center back seam and locks top-down into the Right Top Corner Cap.'
          })
        );
      }
    }

    const sideRimDefs = [
      { side: 'left',  label: 'Left',  xCenter: m.xLeftCenter,  expX: -52, idx: '23' },
      { side: 'right', label: 'Right', xCenter: m.xRightCenter, expX:  52, idx: '24' }
    ];

    // Left & Right side top rims fill ONLY any gap left behind the Wrap-Around Front-Top Brace!
    // Note: under rotation [Math.PI, 0, Math.PI*0.5], X_bed = -hx (Start) maps to +Y_world (Back -> Corner Cap),
    // and X_bed = +hx (End) maps to -Y_world (Front -> receives Wrap-Around Brace male dovetail!).
    const sideRimMaleBack = m.hasTopCornerCap && capHasSideSocket;
    const sideRimFemFront = useWrapBevelBrace && wrapTopWing >= 4.0 && m.includeCornerBraces;

    if (sideSpanLen > 18) {
      if (sideSpanLen + (sideRimMaleBack ? m.topMaleDepth : 0) <= maxSingleRailLen) {
        const meshFull = buildTopRimRailMesh(m, sideSpanLen, {
          maleStart: sideRimMaleBack,
          femaleEnd: sideRimFemFront
        });
        for (const sr of sideRimDefs) {
          parts.push(
            createPart({
              id: `top_rim_${sr.side}`,
              name: `Top Rim Bridge — ${sr.label} (1-Piece Dovetail)`,
              category: 'trim',
              filename: `${sr.idx}_top_rim_${sr.side}_bridge.stl`,
              mesh: meshFull,
              printable: true,
              qty: 1,
              color: 0x64748b,
              roughness: 0.40,
              metalness: 0.16,
              assemblyTransform: {
                position: [sr.xCenter, 0.5 * (sideSpanStart + sideSpanEnd), m.H],
                rotation: [Math.PI, 0, Math.PI * 0.5]
              },
              explodedOffset: [sr.expX, 0, 82],
              printOrientationNote: `Print flat on spine (${sideSpanLen.toFixed(0)} mm long, U-channel opening UP, ZERO supports). Dovetail-locks into both the Top Rear Corner Cap and the Wrap-Around Front-Top Brace!`
            })
          );
        }
      } else {
        const lenA = Math.round(sideSpanLen * 0.44 * 10) / 10;
        const lenB = sideSpanLen - lenA - 0.3;
        const meshA = buildTopRimRailMesh(m, lenA, { femaleEnd: sideRimFemFront });
        const meshB = buildTopRimRailMesh(m, lenB, { maleStart: sideRimMaleBack });

        for (const sr of sideRimDefs) {
          parts.push(
            createPart({
              id: `top_rim_${sr.side}_front`,
              name: `Top Rim Edge Cap — ${sr.label} Front`,
              category: 'trim',
              filename: `${sr.idx}a_top_rim_${sr.side}_front.stl`,
              mesh: meshA,
              printable: true,
              qty: 1,
              color: 0x64748b,
              roughness: 0.40,
              metalness: 0.16,
              assemblyTransform: {
                position: [sr.xCenter, sideSpanStart + lenA * 0.5, m.H],
                rotation: [Math.PI, 0, Math.PI * 0.5]
              },
              explodedOffset: [sr.expX, -14, 82],
              printOrientationNote: 'Print flat on spine (U-channel opening UP, ZERO supports). Receives the top-down dovetail from the Wrap-Around Front-Top Brace.'
            }),
            createPart({
              id: `top_rim_${sr.side}_back`,
              name: `Top Rim Edge Cap — ${sr.label} Back (Seam Bridge)`,
              category: 'trim',
              filename: `${sr.idx}b_top_rim_${sr.side}_back.stl`,
              mesh: meshB,
              printable: true,
              qty: 1,
              color: 0x475569,
              roughness: 0.40,
              metalness: 0.16,
              assemblyTransform: {
                position: [sr.xCenter, sideSpanEnd - lenB * 0.5, m.H],
                rotation: [Math.PI, 0, Math.PI * 0.5]
              },
              explodedOffset: [sr.expX, 14, 82],
              printOrientationNote: 'Print flat on spine (U-channel opening UP, ZERO supports). Bridges the vertical side seam and dovetail-locks into the Top Rear Corner Cap.'
            })
          );
        }
      }
    }

    // Monolithic Top-Down Interlocking Wrap-Around 45° Front-Top Structural Corner Braces (Left & Right)
    if (useWrapBevelBrace) {
      const C = m.frontTopChamfer;
      const wrapHasTopDovetail = m.includeCornerBraces && wrapTopWing >= 4.0 && (sideSpanLen > 18 || capHasSideSocket);
      const wrapHasBottomSocket = m.includeCornerBraces && wrapFrontWing >= m.frontPegH + 4.0;
      const wrapRes = buildFrontWrapBraceMesh(m, C, wrapFrontWing, wrapTopWing, {
        hasBottomSocket: wrapHasBottomSocket,
        hasTopDovetail: wrapHasTopDovetail
      });
      const yMid = -m.hd + C * 0.5;
      const zMid = m.H - C * 0.5;
      const INV_SQRT2 = Math.SQRT1_2;
      const shiftX = wrapRes.sy;
      const shiftY = (wrapRes.sx + wrapRes.sz) * INV_SQRT2;
      const shiftZ = (wrapRes.sx - wrapRes.sz) * INV_SQRT2;

      for (const sr of sideRimDefs) {
        parts.push(
          createPart({
            id: `front_bevel_rail_${sr.side}`,
            name: `Wrap-Around 45° Front-Top Brace — ${sr.label}`,
            category: 'frame',
            filename: `25_${sr.side}_front_wrap_brace.stl`,
            mesh: wrapRes.mesh,
            printable: true,
            qty: 1,
            color: 0x0f766e,
            roughness: 0.38,
            metalness: 0.14,
            assemblyTransform: {
              position: [sr.xCenter - shiftX, yMid - shiftY, zMid - shiftZ],
              rotation: [-3 * Math.PI / 4, 0, -Math.PI / 2]
            },
            explodedOffset: [sr.expX, 0, 88],
            printOrientationNote: `Print FLAT on 45° bevel spine (Z = 0, ZERO supports). Slides straight TOP-DOWN (-Z) onto the side wall: bottom socket locks onto the Front Floor Tower peg while back-top dovetail locks positively into the Top Rear Corner Cap — zero reliance on friction!`
          })
        );
      }
    }
  }

  // =========================================================================
  // 8. SEPARATE SLIDE-IN 45° DOVETAIL WATERSHED DRIP LIP RAILS (6× Split Pieces, 1 per Lower Wall!)
  // =========================================================================
  if (useWallDrip) {
    const INV_SQRT2 = Math.SQRT1_2;

    // Back Wall Slide-In Drip Lip Rails (Left & Right)
    const backRails = [
      { rail: backDripLayout.railFirst,  suf: 'left',  letter: 'a', title: 'Left',  expX: -62 },
      { rail: backDripLayout.railSecond, suf: 'right', letter: 'b', title: 'Right', expX:  62 }
    ];
    for (const br of backRails) {
      if (!br.rail) continue;
      const r = br.rail;
      const mirroredTongues = r.tongues.map(([a, b]) => [-b, -a]);
      const res = buildDripLipRailMesh(m, -r.u1, -r.u0, mirroredTongues);
      parts.push(
        createPart({
          id: `drip_lip_back_${br.suf}`,
          name: `Slide-In Drip Lip Rail — Back (${br.title})`,
          category: 'trim',
          filename: `26${br.letter}_drip_lip_back_${br.suf}.stl`,
          mesh: res.mesh,
          printable: true,
          qty: 1,
          color: 0x06b6d4,
          roughness: 0.34,
          metalness: 0.08,
          cutawayGroup: true,
          assemblyTransform: {
            position: [
              res.sx,
              m.yBackInner - (res.sy + res.sz) * INV_SQRT2,
              m.dripTongueNeckTop - (res.sy - res.sz) * INV_SQRT2
            ],
            rotation: [-3 * Math.PI / 4, 0, Math.PI]
          },
          explodedOffset: [br.expX, 48, 0],
          printOrientationNote: `Print FLAT on its collinear 45° watershed slope (${(r.u1 - r.u0).toFixed(0)} mm long, Z = 0, ZERO supports!). Slide lengthwise into Back Wall — Lower-${br.title} from the outer edge until it clicks against the built-in center stop!`
        })
      );
    }

    // Left & Right Side Wall Slide-In Drip Lip Rails (Front & Back per side!)
    const sideDripConfigs = [
      { side: 'left',  label: 'Left',  isRight: false, xInner: m.xLeftInner,  expX: -52, idxPrefix: '27' },
      { side: 'right', label: 'Right', isRight: true,  xInner: m.xRightInner, expX:  52, idxPrefix: '28' }
    ];
    const sideHalves = [
      { rail: sideDripLayout.railFirst,  suf: 'front', letter: 'a', title: 'Front', expY: -62 },
      { rail: sideDripLayout.railSecond, suf: 'back',  letter: 'b', title: 'Back',  expY:  62 }
    ];

    for (const sc of sideDripConfigs) {
      for (const sh of sideHalves) {
        if (!sh.rail) continue;
        const r = sh.rail;
        const res = sc.isRight
          ? buildDripLipRailMesh(m, r.u0, r.u1, r.tongues)
          : buildDripLipRailMesh(m, -r.u1, -r.u0, r.tongues.map(([a, b]) => [-b, -a]));

        parts.push(
          createPart({
            id: `drip_lip_${sc.side}_${sh.suf}`,
            name: `Slide-In Drip Lip Rail — ${sc.label} (${sh.title})`,
            category: 'trim',
            filename: `${sc.idxPrefix}${sh.letter}_drip_lip_${sc.side}_${sh.suf}.stl`,
            mesh: res.mesh,
            printable: true,
            qty: 1,
            color: sh.suf === 'front' ? 0x06b6d4 : 0x0891b2,
            roughness: 0.34,
            metalness: 0.08,
            cutawayGroup: true,
            assemblyTransform: sc.isRight
              ? {
                  position: [
                    sc.xInner - (res.sy + res.sz) * INV_SQRT2,
                    -res.sx,
                    m.dripTongueNeckTop - (res.sy - res.sz) * INV_SQRT2
                  ],
                  rotation: [0, 3 * Math.PI / 4, Math.PI / 2]
                }
              : {
                  position: [
                    sc.xInner + (res.sy + res.sz) * INV_SQRT2,
                    res.sx,
                    m.dripTongueNeckTop - (res.sy - res.sz) * INV_SQRT2
                  ],
                  rotation: [0, -3 * Math.PI / 4, -Math.PI / 2]
                },
            explodedOffset: [sc.expX, sh.expY, 0],
            printOrientationNote: `Print FLAT on its collinear 45° watershed slope (${(r.u1 - r.u0).toFixed(0)} mm long, Z = 0, ZERO supports!). Slide lengthwise into ${sc.label} Wall — ${sh.title}-Lower from the outer edge right up to the built-in center stop; the Rear Corner Post / Front Tower caps the outer entrance!`
          })
        );
      }
    }
  }

  // =========================================================================
  // 9. OPTIONAL 2-PIECE SNAP-IN CORD SPLASH GROMMET & 4× SEPARATE THREAD-IN FEET
  // =========================================================================
  if (params.includeCordGrommet) {
    parts.push(...buildCordGrommetParts(params, m));
  }
  if (m.includeThreadedFeet) {
    parts.push(...buildThreadedFootParts(params, m));
  }

  return parts;
}
