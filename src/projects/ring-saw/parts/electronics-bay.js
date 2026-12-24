/**
 * Integrated Dry Drip-Proof Power Supply & Side-Facing PWM Speed-Control Bay:
 *   - Henxlco AC 100–240V -> DC 24V 10A 240W Switching PSU (B083QLZXPX, caliper-verified 200 × 110 × 50 mm)
 *       * 4× real M3 rear mounting holes (85 × 126 mm: 15 mm from -X left, 10 mm from +X right, 61 mm from bottom)
 *       * 15.5 mm bottom terminal recess, 27 mm clear shroud, +X AC (L/N/GND, 41 mm to GND/COM barrier!),
 *         -X DC (COM×3, +V×3, +V ADJ + Green LED 6 mm from -X & 20 mm from bottom)
 *       * 110V/220V selector switch permanently sealed inaccessible behind solid drip-proof outer wall
 *       * True 45.0° downward-sloping rain-shedding louvers (0° vertical drip ingress!) + overhanging top rain eave
 *   - RioRand 7–70V 30A PWM DC Motor Speed Controller (B071NQ5G71, caliper-verified 85 × 59 × 32 mm metal case
 *     + 5 mm front PCB overhang + attached speed knob Ø23×15 mm on 14.5 mm shaft + upward Brake/Stop/Run switch
 *     + 38 × 13 × 26 mm inline 30A blade fuse holder):
 *       * Side-facing horizontal PCB bottom-down on zero-nut printed alignment pegs (Slot 1 & Slot 3 on 23a, Slot 2 on 23b)
 *       * True 45.0° downward-sloping rain-shedding louvers + overhanging top drip brow
 *       * Oversized Safety-Yellow external slide switch actuator (23c) + press-on thumb paddle (23e) coupling cleanly
 *         to the internal Brake/Stop/Run switch tab using its 3 mm side clearance (zero interference with 1 mm top gap!)
 *   - 100% Support-Free & Watertight Manifold across all printable parts + caliper-exact reference hardware models!
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeCircle2D,
  makeRoundedRect2D,
  makeHex2D
} from '../../../cad/geom2d.js';
import { addCylinder } from '../../../cad/primitives.js';
import {
  buildStencilTextLoops,
  addEngravedStencilPockets,
  textLoopsFitSafely
} from '../../../cad/stencil-text.js';
import { createPart } from '../../../cad/part-contract.js';
import { partFilamentSpec } from '../materials.js';

// Verified Three.js Euler XYZ (Rx * Ry * Rz) coordinate mappings:
//   SIDE_PROFILE_POS  = [PI/2,  PI/2, 0]: (u, v, w) -> (+w, +u, +v)
//   SIDE_PROFILE_NEG  = [PI/2, -PI/2, 0]: (u, v, w) -> (-w, -u, +v)
//   FRONT_PROFILE_POS = [PI/2,  PI,   0]: (-u, v, w) -> (+u, +w, +v)
//   FRONT_PROFILE_NEG = [PI/2,  0,    0]: (u, v, w) -> (+u, -w, +v)
const SIDE_PROFILE_POS = [Math.PI * 0.5, Math.PI * 0.5, 0];
const SIDE_PROFILE_NEG = [Math.PI * 0.5, -Math.PI * 0.5, 0];
const FRONT_PROFILE_POS = [Math.PI * 0.5, Math.PI, 0];
const FRONT_PROFILE_NEG = [Math.PI * 0.5, 0, 0];

/**
 * Watertight vertex-for-vertex quad loft between two matching CCW polygons at zBot -> zTop.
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
 * Helper: crisp CCW axis-aligned rectangle [x0, x1] x [y0, y1].
 */
function makeRect(x0, x1, y0, y1) {
  return ensureCCW2D([
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 }
  ]);
}

/**
 * Helper: adds a standalone solid box [x0,x1] x [y0,y1] x [z0,z1] (watertight 6-face prism).
 */
function addBox(mb, x0, x1, y0, y1, z0, z1) {
  const rect = makeRect(x0, x1, y0, y1);
  mb.addTriangulatedZ(rect, [], z0, false);
  mb.addWallLoop(rect, z0, z1, false);
  mb.addTriangulatedZ(rect, [], z1, true);
}

/**
 * Helper: inserts sorted collinear split vertices along a horizontal or vertical span
 * so adjacent Z-stack bands share exact 1-to-1 vertices (ZERO T-junctions!).
 */
function filterSorted(vals, lo, hi, desc = false) {
  const arr = vals
    .filter(v => v > lo + 1e-3 && v < hi - 1e-3)
    .sort((a, b) => (desc ? b - a : a - b));
  const out = [];
  for (const v of arr) {
    if (!out.length || Math.abs(v - out[out.length - 1]) > 1e-3) out.push(v);
  }
  return out;
}

/**
 * Helper: builds bottom edge along y = y0 from x0 to x1 with optional 45° dovetail grooves
 * AND optional extra collinear split X coordinates (guaranteed strictly ascending, zero T-junctions!).
 */
function makeBottomDovetailEdge(x0, x1, y0, grooves = [], splitXs = []) {
  const sortedG = [...grooves]
    .filter(g => g.cx - g.topHW > x0 + 0.5 && g.cx + g.topHW < x1 - 0.5)
    .sort((a, b) => a.cx - b.cx);

  const emitFlatSeg = (pts, a, b) => {
    for (const sx of filterSorted(splitXs, a, b, false)) {
      pts.push({ x: sx, y: y0 });
    }
  };

  const pts = [{ x: x0, y: y0 }];
  let cursor = x0;
  for (const g of sortedG) {
    const gStart = g.cx - g.mouthHW;
    emitFlatSeg(pts, cursor, gStart);
    pts.push(
      { x: g.cx - g.mouthHW, y: y0 },
      { x: g.cx - g.topHW,   y: y0 + g.depth },
      { x: g.cx + g.topHW,   y: y0 + g.depth },
      { x: g.cx + g.mouthHW, y: y0 }
    );
    cursor = g.cx + g.mouthHW;
  }
  emitFlatSeg(pts, cursor, x1);
  pts.push({ x: x1, y: y0 });
  return pts;
}

export function buildElectronicsBay(params, kin) {
  const el = kin.electronics;
  if (!el || !el.enabled) return [];

  const parts = [];
  const psu = el.psu;
  const pwm = el.pwm;
  const tie = el.tieBracket;
  const dct = el.dcTunnel;
  const tol = params.slidingClearance;
  const dtTol = params.dovetailClearance; // Snug perpendicular cheek clearance for rigid 45° dovetail cleats (default 0.10 mm/side)
  const dtHoriz = dtTol * Math.SQRT2;     // Exact horizontal X/Y offset for 45° dovetail cheeks
  const dtFaceGap = Math.max(0.10, Number((dtTol + 0.04).toFixed(2)));
  const dtTipGap = Math.max(0.15, dtTol + 0.05);
  const m3R = 1.5 + params.boltClearance; // Ø3.4 mm clearance bore for M3 SHCS PSU & PWM mount bolts!
  const m4R = kin.m4HoleR;
  const m4Hex = kin.m4HexAF;

  // Shared 45° slide-in dovetail groove dimensions (zero supports on vertical side walls!)
  const dtDepth = 2.4;
  const dtMouthHW = 5.2;
  const dtTopHW = dtMouthHW + dtDepth; // 7.6 mm -> exact 45.0° dovetail walls!

  // Shared top rain-eave datum coordinates (synced between 22a/22b and 23a/23b!)
  const psuEaveBotZ = psu.cavTopZ + 9.3;        // 3.2 mm solid overhanging top rain eave (clears M4 bolt head corners by +0.5 mm!)
  const psuCoverTopZ = psuEaveBotZ - 0.30;      // 22b tucks cleanly under 22a's overhanging top drip roof!
  const pwmEaveBotZ = pwm.roofTopZ - 3.6;       // 3.6 mm solid overhanging top drip brow over 23b + switch + knob!
  const pwmCoverTopZ = pwmEaveBotZ - 0.35;      // 23b tucks cleanly under 23a's overhanging drip brow!

  // =========================================================================
  // 1. PRINTABLE: Rear Vertical Drip-Proof PSU Chimney Backpack Housing
  //    (22a_psu_backpack_housing.stl — ABS Black, prints FLAT on front firewall!)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const x0 = psu.outerMinX;
    const x1 = psu.outerMaxX;
    const cx0 = psu.cavMinX;
    const cx1 = psu.cavMaxX;
    const zBot = 0.0;
    const zFloor = psu.chamberFloorZ;   // 10.5 mm
    const zDcTop = psu.dcConduitTopZ;   // 22.5 mm (12.0 mm enclosed 24V DC conduit along bottom!)
    const zAcFloor = psu.acShelfTopZ;   // 25.7 mm (3.2 mm solid horizontal ABS shelf under +X AC bay!)
    const zSeat = psu.seatZ;
    const zCavTop = psu.cavTopZ;
    const zRoof = psu.roofOuterZ;
    const zEaveBot = psuEaveBotZ;
    const wallT = psu.wallT;            // 3.6 mm
    const depth = psu.housingRearRimY - psu.frontOuterY; // 65.0 mm
    const eaveLen = psu.coverT + 5.5;   // 9.5 mm overhanging rain hood shrouding 22b's top seam & upper louvers!

    const earW = Math.max(psu.earOutX, 10.6);
    const earHalfZ = 7.5;
    const midZ0 = psu.midEarZ - earHalfZ;
    const midZ1 = psu.midEarZ + earHalfZ;
    const earBaseZ0 = midZ0 - 4.0;
    const earTipZ0 = midZ0 + 1.5;
    const earTipZ1 = midZ1 - 1.5;
    const earBaseZ1 = midZ1 + 4.0;
    const cTop = 2.8; // Crisp 45° top corner chamfers strictly above zEaveBot!

    const upEarZ0 = el.joinUpperBoltY.z - 8.5;
    const upEarZ1 = el.joinUpperBoltY.z + 8.5;
    const upEarX1 = x1 + 14.5;

    const shelfW = 11.5;
    const bX0 = psu.acDcBarrierX - psu.acDcBarrierT * 0.5;
    const bX1 = psu.acDcBarrierX + psu.acDcBarrierT * 0.5;

    // Right DC pass-through window & lower X-joiner bolt Z bounds — strictly inside enclosed 12 mm bottom DC conduit [zFloor .. zDcTop]!
    const joinZ0 = Math.max(zFloor + 1.8, Math.min(zDcTop - 6.4, el.joinLowerBoltsX[0].z - 2.3));
    const joinZ1 = joinZ0 + 4.6;
    const dcWinZ0 = Math.max(zFloor + 1.5, dct.minZ);
    const dcWinZ1 = Math.min(zDcTop - 1.2, Math.max(dcWinZ0 + 8.5, dct.maxZ));

    // 2× underside 45° dovetail TPU foot grooves on Z = 0
    const psuFeetGrooves = el.dockFeet
      .filter(f => f.axis === 'y')
      .map(f => ({ cx: f.x, mouthHW: dtMouthHW, topHW: dtTopHW, depth: dtDepth }));

    // Strictly non-overlapping `w` band schedule (ZERO intersecting wall breaches!):
    // Cover bolt stackup: 4.0 (22b cover) + 4.0 (22a rim) + 3.0 (M4 nut) = 11.0 mm -> exact on-hand M4×12 Hex!
    const dockBoltHW = Math.max(2.3, m4R + 0.1);
    const wCoverBoltStart = depth - 10.0;
    const wCoverNutEnd = depth - 4.0;

    const wB1_0 = Math.max(wallT + 1.2, (el.joinLowerBoltsX[0].y - psu.frontOuterY) - 2.3);
    const wB1_1 = wB1_0 + 4.6;
    const wDk_0 = Math.max(wB1_1 + 1.0, (tie.dockBolts[0].y - psu.frontOuterY) - 2.3);
    const wDk_1 = wDk_0 + 4.6;
    const wDc0 = Math.max(wDk_1 + 1.0, dct.minY - psu.frontOuterY);
    const wDc1 = Math.max(wDc0 + 10.0, Math.min(depth - 19.0, dct.maxY - psu.frontOuterY));
    const wB2_0 = Math.max(wDc1 + 1.0, (el.joinLowerBoltsX[1].y - psu.frontOuterY) - 2.3);
    const wB2_1 = Math.min(wCoverBoltStart - 2.5, wB2_0 + 4.6);

    // Safe floor dock-bolt X coordinates (legacy fallback only when rear rail disabled!)
    const safeD0x = Math.min(
      bX0 - dockBoltHW - 3.0,
      Math.max(cx0 + dockBoltHW + 4.0, (psuFeetGrooves[0]?.cx ?? (x0 + 16)) + dtTopHW + dockBoltHW + 4.0)
    );
    const safeD1x = Math.max(
      bX1 + dockBoltHW + 3.0,
      Math.min(cx1 - dockBoltHW - 4.0, (psuFeetGrooves[1]?.cx ?? (x1 - 16)) - dtTopHW - dockBoltHW - 4.0)
    );

    // Sync exact coordinates back into kin.electronics so 22d, 23a, and fasteners.js match to 0.0001 mm!
    tie.dockBolts[0].x = safeD0x;
    tie.dockBolts[0].y = psu.frontOuterY + 0.5 * (wDk_0 + wDk_1);
    tie.dockBolts[1].x = safeD1x;
    tie.dockBolts[1].y = psu.frontOuterY + 0.5 * (wDk_0 + wDk_1);
    el.joinLowerBoltsX[0].y = psu.frontOuterY + 0.5 * (wB1_0 + wB1_1);
    el.joinLowerBoltsX[0].z = 0.5 * (joinZ0 + joinZ1);
    el.joinLowerBoltsX[1].y = psu.frontOuterY + 0.5 * (wB2_0 + wB2_1);
    el.joinLowerBoltsX[1].z = 0.5 * (joinZ0 + joinZ1);
    dct.minY = psu.frontOuterY + wDc0;
    dct.maxY = psu.frontOuterY + wDc1;
    dct.minZ = dcWinZ0;
    dct.maxZ = dcWinZ1;

    const br = kin.rearAccessoryRail;
    const useRearDovetail = Boolean(br && br.enabled);

    // Independent Rear 45° Dovetail Mount Bolts (4-bolt moment lock strictly clear of 41 mm AC/DC barrier,
    // horizontal AC floor shelf, side support shelves, AND 4× real M3 PSU rear mounting bosses!)
    const dtHead0X = useRearDovetail ? (br.centerX - (br.neckHalfX + br.depth + dtTipGap + dtHoriz)) : 0;
    const dtHead1X = useRearDovetail ? (br.centerX + (br.neckHalfX + br.depth + dtTipGap + dtHoriz)) : 0;
    const clearMarginX = shelfW + 5.5;
    const psuDoveBoltL_X = useRearDovetail
      ? Math.min(bX0 - 5.8, Math.max(cx0 + clearMarginX, dtHead0X - 8.5))
      : safeD0x;
    const psuDoveBoltR_X = useRearDovetail
      ? Math.max(bX1 + 5.8, Math.min(cx1 - clearMarginX, dtHead1X + 8.5))
      : safeD1x;
    const psuDoveBoltZLow = useRearDovetail
      ? Math.min(zSeat - 7.5, Math.max(zAcFloor + 6.5, br.zRailBot + 8.0))
      : (zAcFloor + 8.0);
    const psuDoveBoltZHigh = useRearDovetail ? (br.zRailTop - 8.0) : 0;
    const hasUpperPsuBolts = useRearDovetail && (psuDoveBoltZHigh - psuDoveBoltZLow >= 16.0);
    el.psuDovetailBolts = useRearDovetail
      ? [
          { x: psuDoveBoltL_X, z: psuDoveBoltZLow },
          { x: psuDoveBoltR_X, z: psuDoveBoltZLow },
          ...(hasUpperPsuBolts
            ? [
                { x: psuDoveBoltL_X, z: psuDoveBoltZHigh },
                { x: psuDoveBoltR_X, z: psuDoveBoltZHigh }
              ]
            : [])
        ]
      : [];

    // Legacy tie-bracket mortise slots (only if rear rail disabled!)
    const slotL_x0 = Math.max(cx0 + 4.0, safeD0x - 6.8);
    const slotL_x1 = Math.min(bX0 - 1.5, safeD0x + 6.8);
    const slotR_x0 = Math.max(bX1 + 1.5, safeD1x - 6.8);
    const slotR_x1 = Math.min(cx1 - 4.0, safeD1x + 6.8);
    tie.slotL = { x0: slotL_x0, x1: slotL_x1 };
    tie.slotR = { x0: slotR_x0, x1: slotR_x1 };

    const tieSlotZ0 = zFloor + 0.05;
    const tieSlotZ1 = Math.min(zDcTop - 0.5, zFloor + tie.thickZ + 0.45);
    const tieSlotL = makeRect(slotL_x0, slotL_x1, tieSlotZ0, tieSlotZ1);
    const tieSlotR = makeRect(slotR_x0, slotR_x1, tieSlotZ0, tieSlotZ1);
    const psuDoveHoles = el.psuDovetailBolts.map(b => makeCircle2D(b.x, b.z, m4R, 24));
    const upperEarHole = makeCircle2D(el.joinUpperBoltY.x, el.joinUpperBoltY.z, m4R, 24);

    // 4× Real M3 Rear PSU Mounting Bores + Raised 4.2 mm Standoff Bosses (85 × 126 mm verified pattern!)
    const psuMountBores = psu.mountBolts.map(b => makeCircle2D(b.x, b.z, m3R, 20));
    const psuMountBosses = psu.mountBolts.map(b => makeCircle2D(b.x, b.z, 4.5, 24));

    // Master split coordinates shared across EVERY layer polygon -> ZERO T-junctions!
    const botSplitXs = useRearDovetail
      ? []
      : [safeD0x - dockBoltHW, safeD0x + dockBoltHW, safeD1x - dockBoltHW, safeD1x + dockBoltHW];
    const rightOutSplits = filterSorted([joinZ0, joinZ1, dcWinZ0, dcWinZ1, upEarZ0, upEarZ1], zBot, earBaseZ0, false);
    const cavRightDcSplits = filterSorted([joinZ0, joinZ1, dcWinZ0, dcWinZ1], zFloor, zDcTop, false);
    const cavFloorSplits = useRearDovetail
      ? []
      : filterSorted([safeD0x - dockBoltHW, safeD0x + dockBoltHW, safeD1x - dockBoltHW, safeD1x + dockBoltHW], cx0, cx1, false);

    // Sculpted upper perimeter with exact split vertices at zEaveBot for seamless overhanging top rain eave!
    const upperBelowEaveRight = [
      { x: x1, y: earBaseZ0 }, { x: x1 + earW, y: earTipZ0 }, { x: x1 + earW, y: earTipZ1 }, { x: x1, y: earBaseZ1 },
      { x: x1, y: zEaveBot }
    ];
    const upperEaveCrown = [
      { x: x1, y: zRoof - cTop }, { x: x1 - cTop, y: zRoof },
      { x: x0 + cTop, y: zRoof }, { x: x0, y: zRoof - cTop }
    ];
    const upperBelowEaveLeft = [
      { x: x0, y: zEaveBot },
      { x: x0, y: earBaseZ1 }, { x: x0 - earW, y: earTipZ1 }, { x: x0 - earW, y: earTipZ0 }, { x: x0, y: earBaseZ0 }
    ];

    const makeOuterClosed = (withFrontEar = false) => {
      const botEdge = makeBottomDovetailEdge(x0, x1, zBot, psuFeetGrooves, botSplitXs);
      const rightPts = [];
      for (const rz of rightOutSplits) {
        if (withFrontEar && Math.abs(rz - upEarZ0) < 1e-3) {
          rightPts.push({ x: x1, y: upEarZ0 }, { x: upEarX1, y: upEarZ0 });
        } else if (withFrontEar && Math.abs(rz - upEarZ1) < 1e-3) {
          rightPts.push({ x: upEarX1, y: upEarZ1 }, { x: x1, y: upEarZ1 });
        } else {
          rightPts.push({ x: x1, y: rz });
        }
      }
      return ensureCCW2D([...botEdge, ...rightPts, ...upperBelowEaveRight, ...upperEaveCrown, ...upperBelowEaveLeft]);
    };

    // Exact partition of outerClosed at z = zEaveBot -> ZERO T-junctions!
    const rimBelowEave = ensureCCW2D([
      ...makeBottomDovetailEdge(x0, x1, zBot, psuFeetGrooves, botSplitXs),
      ...rightOutSplits.map(rz => ({ x: x1, y: rz })),
      ...upperBelowEaveRight,
      ...upperBelowEaveLeft
    ]);
    const eavePoly = ensureCCW2D([
      { x: x0, y: zEaveBot },
      { x: x1, y: zEaveBot },
      ...upperEaveCrown
    ]);
    const eaveTipDrop = 1.5;
    const cTip = 1.3;
    const eaveTipPoly = ensureCCW2D([
      { x: x0, y: zEaveBot },
      { x: x1, y: zEaveBot },
      { x: x1, y: zRoof - eaveTipDrop - cTip },
      { x: x1 - cTip, y: zRoof - eaveTipDrop },
      { x: x0 + cTip, y: zRoof - eaveTipDrop },
      { x: x0, y: zRoof - eaveTipDrop - cTip }
    ]);

    // Single simple CCW unified interior cavity with Inverted-L 3.2 mm solid AC/DC barrier:
    //   - Lower 12.0 mm enclosed 24V DC conduit [zFloor .. zDcTop] runs uninterrupted to right DC tunnel!
    //   - Horizontal 3.2 mm AC floor shelf [zDcTop .. zAcFloor] seals +X AC bay from lower DC conduit!
    //   - Vertical 3.2 mm barrier [bX0 .. bX1] rises from zDcTop to zSeat at exact 41 mm from AC edge!
    //   - 100% solid outer left wall (NO 110V/220V switch opening!)
    const cavClosed = ensureCCW2D([
      { x: cx0,          y: zFloor },
      ...cavFloorSplits.map(vx => ({ x: vx, y: zFloor })),
      { x: cx1,          y: zFloor },
      ...cavRightDcSplits.map(vz => ({ x: cx1, y: vz })),
      { x: cx1,          y: zDcTop },
      { x: bX0,          y: zDcTop },
      { x: bX0,          y: zSeat },
      { x: bX1,          y: zSeat },
      { x: bX1,          y: zAcFloor },
      { x: cx1,          y: zAcFloor },
      { x: cx1,          y: zSeat - 3.6 },
      { x: cx1 - shelfW, y: zSeat - 3.6 },
      { x: cx1 - shelfW, y: zSeat },
      { x: cx1,          y: zSeat },
      { x: cx1,          y: zCavTop },
      { x: cx0,          y: zCavTop },
      { x: cx0,          y: zSeat },
      { x: cx0 + shelfW, y: zSeat },
      { x: cx0 + shelfW, y: zSeat - 3.6 },
      { x: cx0,          y: zSeat - 3.6 }
    ]);

    // Single-loop outer polygon when right DC conduit wall [zFloor .. zDcTop] is breached across [rz0 .. rz1]
    const makeRightBreached = (rz0, rz1) => {
      const botEdge = makeBottomDovetailEdge(x0, x1, zBot, psuFeetGrooves, botSplitXs);
      const rightBelow = rightOutSplits.filter(z => z < rz0 - 1e-3).map(z => ({ x: x1, y: z }));
      const rightAbove = rightOutSplits.filter(z => z > rz1 + 1e-3).map(z => ({ x: x1, y: z }));
      const cavRightBelowDesc = cavRightDcSplits.filter(z => z < rz0 - 1e-3).reverse().map(z => ({ x: cx1, y: z }));
      const cavRightAboveDesc = cavRightDcSplits.filter(z => z > rz1 + 1e-3).reverse().map(z => ({ x: cx1, y: z }));

      const cavCW = [
        { x: cx1,          y: rz0 },
        ...cavRightBelowDesc,
        { x: cx1,          y: zFloor },
        ...[...cavFloorSplits].reverse().map(vx => ({ x: vx, y: zFloor })),
        { x: cx0,          y: zFloor },
        { x: cx0,          y: zSeat - 3.6 },
        { x: cx0 + shelfW, y: zSeat - 3.6 },
        { x: cx0 + shelfW, y: zSeat },
        { x: cx0,          y: zSeat },
        { x: cx0,          y: zCavTop },
        { x: cx1,          y: zCavTop },
        { x: cx1,          y: zSeat },
        { x: cx1 - shelfW, y: zSeat },
        { x: cx1 - shelfW, y: zSeat - 3.6 },
        { x: cx1,          y: zSeat - 3.6 },
        { x: cx1,          y: zAcFloor },
        { x: bX1,          y: zAcFloor },
        { x: bX1,          y: zSeat },
        { x: bX0,          y: zSeat },
        { x: bX0,          y: zDcTop },
        { x: cx1,          y: zDcTop },
        ...cavRightAboveDesc,
        { x: cx1,          y: rz1 }
      ];

      return ensureCCW2D([
        ...botEdge,
        ...rightBelow,
        { x: x1, y: rz0 },
        ...cavCW,
        { x: x1, y: rz1 },
        ...rightAbove,
        ...upperBelowEaveRight,
        ...upperEaveCrown,
        ...upperBelowEaveLeft
      ]);
    };

    // Legacy 2-piece bottom floor bolt-slot breach [wDk_0 .. wDk_1] (only if rear rail disabled!)
    const leftGroovesOnly = psuFeetGrooves.filter(g => g.cx + g.topHW < safeD0x - dockBoltHW);
    const rightGroovesOnly = psuFeetGrooves.filter(g => g.cx - g.topHW > safeD1x + dockBoltHW);
    const cavRightDcDesc = [...cavRightDcSplits].reverse().map(z => ({ x: cx1, y: z }));

    const floorMainBreached = ensureCCW2D([
      ...makeBottomDovetailEdge(x0, safeD0x - dockBoltHW, zBot, leftGroovesOnly, []),
      { x: safeD0x - dockBoltHW, y: zFloor },
      { x: cx0,                  y: zFloor },
      { x: cx0,                  y: zSeat - 3.6 },
      { x: cx0 + shelfW,         y: zSeat - 3.6 },
      { x: cx0 + shelfW,         y: zSeat },
      { x: cx0,                  y: zSeat },
      { x: cx0,                  y: zCavTop },
      { x: cx1,                  y: zCavTop },
      { x: cx1,                  y: zSeat },
      { x: cx1 - shelfW,         y: zSeat },
      { x: cx1 - shelfW,         y: zSeat - 3.6 },
      { x: cx1,                  y: zSeat - 3.6 },
      { x: cx1,                  y: zAcFloor },
      { x: bX1,                  y: zAcFloor },
      { x: bX1,                  y: zSeat },
      { x: bX0,                  y: zSeat },
      { x: bX0,                  y: zDcTop },
      { x: cx1,                  y: zDcTop },
      ...cavRightDcDesc,
      { x: cx1,                  y: zFloor },
      { x: safeD1x + dockBoltHW, y: zFloor },
      ...makeBottomDovetailEdge(safeD1x + dockBoltHW, x1, zBot, rightGroovesOnly, []),
      ...rightOutSplits.map(rz => ({ x: x1, y: rz })),
      ...upperBelowEaveRight,
      ...upperEaveCrown,
      ...upperBelowEaveLeft
    ]);
    const floorCenterIsland = makeRect(safeD0x + dockBoltHW, safeD1x - dockBoltHW, zBot, zFloor);

    const outerWithFrontEar = makeOuterClosed(true);
    const outerClosed = makeOuterClosed(false);
    const polyRightBolt = makeRightBreached(joinZ0, joinZ1);
    const polyRightDc = makeRightBreached(dcWinZ0, dcWinZ1);

    // Exact transition cap rectangles (100% vertex-matched on every boundary edge!)
    const rightBoltCap = ensureCCW2D([
      { x: cx1, y: joinZ0 }, { x: x1, y: joinZ0 },
      ...filterSorted(rightOutSplits, joinZ0, joinZ1, false).map(z => ({ x: x1, y: z })),
      { x: x1, y: joinZ1 }, { x: cx1, y: joinZ1 },
      ...filterSorted(cavRightDcSplits, joinZ0, joinZ1, true).map(z => ({ x: cx1, y: z }))
    ]);
    const rightDcCap = ensureCCW2D([
      { x: cx1, y: dcWinZ0 }, { x: x1, y: dcWinZ0 },
      ...filterSorted(rightOutSplits, dcWinZ0, dcWinZ1, false).map(z => ({ x: x1, y: z })),
      { x: x1, y: dcWinZ1 }, { x: cx1, y: dcWinZ1 },
      ...filterSorted(cavRightDcSplits, dcWinZ0, dcWinZ1, true).map(z => ({ x: cx1, y: z }))
    ]);
    const floorSlotL = makeRect(safeD0x - dockBoltHW, safeD0x + dockBoltHW, zBot, zFloor);
    const floorSlotR = makeRect(safeD1x - dockBoltHW, safeD1x + dockBoltHW, zBot, zFloor);
    const frontEarCap = makeRect(x1, upEarX1, upEarZ0, upEarZ1);

    const coverBoltCircles = psu.coverBolts.map(b => makeCircle2D(b.x, b.z, m4R, 22));
    // Horizontal flats (rot = 0) on top/bottom rail hexes (±3.675 mm Z); vertical flats (rot = PI/6) on side ears (±3.675 mm X)!
    const coverNutHexes = psu.coverBolts.map(b =>
      makeHex2D(b.x, b.z, m4Hex, b.role.startsWith('mid') ? Math.PI / 6 : 0)
    );

    // ---- EMIT 100% WATERTIGHT MANIFOLD Z-STACK FOR 22a_psu_backpack_housing.stl ----
    // Layer 0 [0 .. wallT]: Front firewall with 4× M4 dovetail cleat bores + 4× real M3 PSU rear mounting bores!
    if (useRearDovetail) {
      const frontHoles = [...psuDoveHoles, ...psuMountBores];
      mb.addTriangulatedZ(outerClosed, frontHoles, 0, false);
      mb.addWallLoop(outerClosed, 0, wallT, false);
      frontHoles.forEach(h => mb.addWallLoop(h, 0, wallT, true));
      mb.addTriangulatedZ(cavClosed, [...psuDoveHoles, ...psuMountBosses], wallT, true);
    } else {
      const frontHoles = [tieSlotL, tieSlotR, upperEarHole, ...psuMountBores];
      mb.addTriangulatedZ(outerWithFrontEar, frontHoles, 0, false);
      mb.addWallLoop(outerWithFrontEar, 0, wallT, false);
      frontHoles.forEach(h => mb.addWallLoop(h, 0, wallT, true));
      mb.addTriangulatedZ(frontEarCap, [upperEarHole], wallT, true);
      mb.addTriangulatedZ(cavClosed, [tieSlotL, tieSlotR, ...psuMountBosses], wallT, true);
    }

    // 4× Raised 4.2 mm M3 PSU Standoff Bosses inside open cavity (wallT .. wallT + frontRibH -> exact 4.2 mm thread engagement w/ M3×12 SHCS!)
    const wBossTop = wallT + psu.frontRibH;
    psuMountBosses.forEach((boss, i) => {
      mb.addWallLoop(boss, wallT, wBossTop, false);
      mb.addWallLoop(psuMountBores[i], wallT, wBossTop, true);
      mb.addTriangulatedZ(boss, [psuMountBores[i]], wBossTop, true);
    });

    // Band 1 [wallT .. wB1_0]: Closed walls + unified cavity
    mb.addWallLoop(outerClosed, wallT, wB1_0, false);
    mb.addWallLoop(cavClosed, wallT, wB1_0, true);

    // Band 2 [wB1_0 .. wB1_1]: Right lower join bolt #1 breach (inside lower DC conduit!)
    mb.addTriangulatedZ(rightBoltCap, [], wB1_0, true);
    mb.addWallLoop(polyRightBolt, wB1_0, wB1_1, false);
    mb.addTriangulatedZ(rightBoltCap, [], wB1_1, false);

    // Band 3–5 [wB1_1 .. wDc0]: 100% solid waterproof floor in dovetail mode
    if (useRearDovetail) {
      mb.addWallLoop(outerClosed, wB1_1, wDc0, false);
      mb.addWallLoop(cavClosed, wB1_1, wDc0, true);
    } else {
      mb.addWallLoop(outerClosed, wB1_1, wDk_0, false);
      mb.addWallLoop(cavClosed, wB1_1, wDk_0, true);

      mb.addTriangulatedZ(floorSlotL, [], wDk_0, true);
      mb.addTriangulatedZ(floorSlotR, [], wDk_0, true);
      mb.addWallLoop(floorMainBreached, wDk_0, wDk_1, false);
      mb.addWallLoop(floorCenterIsland, wDk_0, wDk_1, false);
      mb.addTriangulatedZ(floorSlotL, [], wDk_1, false);
      mb.addTriangulatedZ(floorSlotR, [], wDk_1, false);

      mb.addWallLoop(outerClosed, wDk_1, wDc0, false);
      mb.addWallLoop(cavClosed, wDk_1, wDc0, true);
    }

    // Band 6 [wDc0 .. wDc1]: Enclosed 24V DC pass-through wire tunnel into 23a PWM Pod!
    mb.addTriangulatedZ(rightDcCap, [], wDc0, true);
    mb.addWallLoop(polyRightDc, wDc0, wDc1, false);
    mb.addTriangulatedZ(rightDcCap, [], wDc1, false);

    // Band 7 [wDc1 .. wB2_0]: Closed walls
    mb.addWallLoop(outerClosed, wDc1, wB2_0, false);
    mb.addWallLoop(cavClosed, wDc1, wB2_0, true);

    // Band 8 [wB2_0 .. wB2_1]: Right lower join bolt #2 breach
    mb.addTriangulatedZ(rightBoltCap, [], wB2_0, true);
    mb.addWallLoop(polyRightBolt, wB2_0, wB2_1, false);
    mb.addTriangulatedZ(rightBoltCap, [], wB2_1, false);

    // Band 9 [wB2_1 .. wCoverBoltStart]: 100% solid drip-proof walls (NO 110V/220V side cutout!)
    mb.addWallLoop(outerClosed, wB2_1, wCoverBoltStart, false);
    mb.addWallLoop(cavClosed, wB2_1, wCoverBoltStart, true);

    // Band 10 [wCoverBoltStart .. wCoverNutEnd]: 6× Captive M4 hex-nut pockets for rear service cover!
    coverNutHexes.forEach(hx => mb.addTriangulatedZ(hx, [], wCoverBoltStart, true));
    mb.addWallLoop(outerClosed, wCoverBoltStart, wCoverNutEnd, false);
    mb.addWallLoop(cavClosed, wCoverBoltStart, wCoverNutEnd, true);
    coverNutHexes.forEach(hx => mb.addWallLoop(hx, wCoverBoltStart, wCoverNutEnd, true));

    // Step at wCoverNutEnd: Captive hex pockets step down to laser-round M4 clearance bores!
    coverNutHexes.forEach((hx, i) => mb.addTriangulatedZ(hx, [coverBoltCircles[i]], wCoverNutEnd, false));

    // Band 11 [wCoverNutEnd .. depth]: Rear cover mating rim + 6× M4 bores
    mb.addWallLoop(outerClosed, wCoverNutEnd, depth, false);
    mb.addWallLoop(cavClosed, wCoverNutEnd, depth, true);
    coverBoltCircles.forEach(c => mb.addWallLoop(c, wCoverNutEnd, depth, true));

    // Step at depth: Cap rimBelowEave (excluding cavClosed & 6 M4 bores), while overhanging top rain eave grows straight UP!
    mb.addTriangulatedZ(rimBelowEave, [cavClosed, ...coverBoltCircles], depth, true);

    // Band 12 [depth .. depth + eaveLen]: Overhanging Top Rain Eave + 45° downward outer drip bevel (0.0° print overhang!)
    const wEaveBevel = depth + eaveLen - eaveTipDrop;
    mb.addWallLoop(eavePoly, depth, wEaveBevel, false);
    addLoftWallLoop(mb, eavePoly, eaveTipPoly, wEaveBevel, depth + eaveLen, false);
    mb.addTriangulatedZ(eaveTipPoly, [], depth + eaveLen, true);

    mb.ensureOutwardWinding();
    // Mirror X locally so FRONT_PROFILE_POS = [PI/2, PI, 0] maps (-X, Z, w) -> (+X, frontOuterY + w, +Z) cleanly!
    mb.transformInPlace((x, y, z) => [-x, y, z]);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'psu_backpack_housing',
      name: 'Rear Vertical Drip-Proof PSU Chimney Backpack (Henxlco 24V 10A)',
      category: 'electronics',
      filename: '22a_psu_backpack_housing.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_BLACK', 'Heat-resistant drip-proof ABS enclosure with overhanging top rain eave, 4× real M3 rear PSU mounting bosses (85×126 mm), sealed 110V/220V walls, and Inverted-L 41 mm AC/DC barrier over an isolated lower 24V DC conduit.'),
      cutawayGroup: true,
      assemblyTransform: {
        position: [0, psu.frontOuterY, 0],
        rotation: FRONT_PROFILE_POS
      },
      explodedOffset: [0, 56, 0],
      printOrientationNote: 'ABS — Black (40101). Print flat on its front firewall at Z=0 (4 walls, 25% gyroid, ZERO SUPPORTS!). Bolt the Henxlco 24V 10A PSU from the front using 4× M3×12 SHCS into its 85×126 mm rear M3 holes (verify 110V switch first — side wall is permanently sealed drip-proof!).'
    }));
  }

  // =========================================================================
  // 2. PRINTABLE: Drip-Proof 45° Louvered PSU Rear Service Cover
  //    (22b_psu_rear_service_cover.stl — ABS Black, prints FLAT on outer rear face!)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const x0 = psu.outerMinX;
    const x1 = psu.outerMaxX;
    const cx0 = psu.cavMinX;
    const cx1 = psu.cavMaxX;
    const zBot = 0.0;
    const zFloor = psu.chamberFloorZ;
    const zSeat = psu.seatZ;
    const zCavTop = psu.cavTopZ;
    const zCoverTop = psuCoverTopZ;
    const coverT = psu.coverT; // 4.0 mm -> supports 45.0° downward-sloping rain louvers w/ +0.8 mm drip overlap!
    const lipH = 2.6;
    const earW = Math.max(psu.earOutX, 10.6);
    const earHalfZ = 7.5;
    const midZ0 = psu.midEarZ - earHalfZ;
    const midZ1 = psu.midEarZ + earHalfZ;
    const earBaseZ0 = midZ0 - 4.0;
    const earTipZ0 = midZ0 + 1.5;
    const earTipZ1 = midZ1 - 1.5;
    const earBaseZ1 = midZ1 + 4.0;

    // Flat top edge tucks cleanly underneath 22a's overhanging top rain eave!
    const outerCover = ensureCCW2D([
      { x: x0, y: zBot },
      { x: x1, y: zBot },
      { x: x1, y: earBaseZ0 }, { x: x1 + earW, y: earTipZ0 }, { x: x1 + earW, y: earTipZ1 }, { x: x1, y: earBaseZ1 },
      { x: x1, y: zCoverTop },
      { x: x0, y: zCoverTop },
      { x: x0, y: earBaseZ1 }, { x: x0 - earW, y: earTipZ1 }, { x: x0 - earW, y: earTipZ0 }, { x: x0, y: earBaseZ0 }
    ]);

    const boltHoles = psu.coverBolts.map(b => makeCircle2D(b.x, b.z, m4R, 22));

    // Raised perimeter self-centering lip framing the PSU's perforated face
    const lipPad = tol + 0.35;
    const lipWall = 2.4;
    const lipOut = makeRect(cx0 + lipPad, cx1 - lipPad, zSeat + 2.0, zCavTop - lipPad);
    const lipIn = makeRect(cx0 + lipPad + lipWall, cx1 - lipPad - lipWall, zSeat + 2.0 + lipWall, zCavTop - lipPad - lipWall);

    // True 45.0° Downward-Sloping Rain-Shedding Louvers (2 columns × ~18 rows = ~50 cm² passive airflow, ZERO drip ingress!)
    // At w = 0 (exterior): z in [rz, rz + 3.2]; at w = 4.0 (interior): z in [rz + 4.0, rz + 7.2] -> +0.8 mm vertical baffle overlap!
    const louverSlotH = 3.2;
    const louverPitch = 9.6;
    const midX = psu.centerX;
    const louverCols = [
      [Math.max(cx0 + 11.5, psu.led.x + 4.9), midX - 3.5], // Strictly right of Green Power LED pinhole on far -X side!
      [midX + 3.5, cx1 - 8.5]
    ];
    const louvers = [];
    for (let rz = zSeat + 8.0; rz + coverT + louverSlotH <= zCavTop - 7.5; rz += louverPitch) {
      for (const [lx0, lx1] of louverCols) {
        louvers.push({
          front: makeRect(lx0, lx1, rz, rz + louverSlotH),
          back: makeRect(lx0, lx1, rz + coverT, rz + coverT + louverSlotH)
        });
      }
    }
    const louverFronts = louvers.map(l => l.front);
    const louverBacks = louvers.map(l => l.back);

    // Green Power LED sight pinhole at caliper-verified position (6 mm from -X edge, 20 mm up from PSU bottom — inside lipIn!)
    const ledHole = makeCircle2D(psu.led.x, psu.led.z, 2.2, 18);

    // Isolated +X AC Power Entry (strictly above horizontal AC floor shelf, flush inner mount for 22c w/ M4×16 Hex!)
    let acCordHole = null;
    const clampBossHoles = [];
    if (el.isIecEntry) {
      acCordHole = makeRoundedRect2D(
        psu.acCordCenterX,
        psu.acCordCenterZ,
        psu.iecCutoutW,
        psu.iecCutoutH,
        1.5,
        3
      );
    } else {
      acCordHole = makeCircle2D(psu.acCordCenterX, psu.acCordCenterZ, 4.75, 28);
      psu.acClampBolts.forEach(cb => {
        clampBossHoles.push(makeCircle2D(cb.x, cb.z, m4R, 22));
      });
    }

    const straightThroughHoles = [...boltHoles, ledHole, acCordHole, ...clampBossHoles];
    const outerFaceHoles = [...straightThroughHoles, ...louverFronts];

    // Guarded engraved exterior safety labels on the solid lower rear panel (w = 0, mirrorX = true!)
    const engraveDepth = 0.65;
    const labelLoops = [];
    const dcLblCand = buildStencilTextLoops('24V DC', psu.dcChamberCenterX, zFloor + 20.0, 4.2, 6.2, 1.0, 1.4, 0, true);
    if (textLoopsFitSafely(dcLblCand, outerCover, outerFaceHoles, 2.0, 2.0)) {
      labelLoops.push(...dcLblCand);
    }
    const acLblZ = el.isIecEntry ? (zFloor + 7.5) : (zFloor + 8.5);
    const acLblCand = buildStencilTextLoops('110V AC', psu.acChamberCenterX, acLblZ, 3.2, 4.6, 0.8, 1.0, 0, true);
    if (textLoopsFitSafely(acLblCand, outerCover, outerFaceHoles, 1.8, 1.8)) {
      labelLoops.push(...acLblCand);
    }

    // Layer 0 [0 .. coverT]: Exterior face at w = 0 -> straight holes + 45° rain-shedding louver fronts + engraved labels
    mb.addTriangulatedZ(outerCover, [...outerFaceHoles, ...labelLoops], 0, false);
    addEngravedStencilPockets(mb, labelLoops, 0, engraveDepth, false);
    mb.addWallLoop(outerCover, 0, coverT, false);
    straightThroughHoles.forEach(h => mb.addWallLoop(h, 0, coverT, true));
    louvers.forEach(l => addLoftWallLoop(mb, l.front, l.back, 0, coverT, true));

    // Step at coverT: STRICTLY DISJOINT hole sets (ZERO nested holes!):
    //   - outerCover excludes: boltHoles, acCordHole, clampBossHoles, and lipOut (which encloses louverBacks + ledHole!)
    //   - lipIn excludes ONLY louverBacks + ledHole!
    mb.addTriangulatedZ(outerCover, [...boltHoles, acCordHole, ...clampBossHoles, lipOut], coverT, true);
    mb.addTriangulatedZ(lipIn, [...louverBacks, ledHole], coverT, true);

    // Layer 1 [coverT .. coverT + lipH]: Raised perimeter self-centering lip
    mb.addWallLoop(lipOut, coverT, coverT + lipH, false);
    mb.addWallLoop(lipIn, coverT, coverT + lipH, true);
    mb.addTriangulatedZ(lipOut, [lipIn], coverT + lipH, true);

    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'psu_rear_service_cover',
      name: el.isIecEntry
        ? 'PSU Drip-Proof 45° Louvered Rear Cover (Switched IEC C14 AC Inlet)'
        : 'PSU Drip-Proof 45° Louvered Rear Cover (3-Prong AC Cord Port)',
      category: 'electronics',
      filename: '22b_psu_rear_service_cover.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_BLACK', 'Heat-safe drip-proof rear panel with 45.0° downward-sloping rain-shedding louvers (+0.8 mm vertical overlap blocks drips while maximizing passive chimney convection!), LED sight pinhole, and flush +X AC entry.', { alt: true }),
      opacity: 0.94,
      cutawayGroup: true,
      assemblyTransform: {
        position: [0, psu.coverOuterY, 0],
        rotation: FRONT_PROFILE_NEG
      },
      explodedOffset: [0, 108, 0],
      printOrientationNote: 'ABS — Black (40101). Print flat on its exterior face at Z=0 (4 walls, ZERO SUPPORTS — every louver slopes at exact 45.0°!). Tucks underneath 22a\'s overhanging top rain eave and fastens with 6× M4×12 Hex bolts.'
    }));
  }

  // =========================================================================
  // 3. PRINTABLE (cord-clamp mode): Bolt-Down 3-Prong AC Cord Strain-Relief Clamp
  //    (22c_ac_cord_strain_clamp.stl — ABS-GF Red, prints FLAT on Z=0!)
  // =========================================================================
  if (!el.isIecEntry) {
    const mb = new ManifoldMeshBuilder();
    const halfW = psu.acClampBoltOffsetX + 5.0;
    const halfH = 6.0;
    const baseT = 3.4;
    const archH = 5.2;
    const cordR = 4.2;
    const totalH = baseT + archH; // 8.6 mm -> + 4.0 mm (22b) + 3.0 mm (M4 nut) = 15.6 mm -> exact M4×16 Hex!
    psu.acClampTotalH = totalH;

    const bL = makeCircle2D(-psu.acClampBoltOffsetX, 0, m4R, 22);
    const bR = makeCircle2D(+psu.acClampBoltOffsetX, 0, m4R, 22);
    const saddleFull = ensureCCW2D([
      { x: -halfW, y: -halfH }, { x: -cordR, y: -halfH }, { x: +cordR, y: -halfH }, { x: +halfW, y: -halfH },
      { x: +halfW, y: +halfH }, { x: +cordR, y: +halfH }, { x: -cordR, y: +halfH }, { x: -halfW, y: +halfH }
    ]);
    const cordArchGap = makeRect(-cordR, +cordR, -halfH, +halfH);
    const legLeft = makeRect(-halfW, -cordR, -halfH, +halfH);
    const legRight = makeRect(+cordR, +halfW, -halfH, +halfH);

    mb.addTriangulatedZ(saddleFull, [bL, bR], 0, false);
    mb.addWallLoop(saddleFull, 0, baseT, false);
    mb.addWallLoop(bL, 0, baseT, true);
    mb.addWallLoop(bR, 0, baseT, true);
    mb.addTriangulatedZ(cordArchGap, [], baseT, true);

    mb.addWallLoop(legLeft, baseT, totalH, false);
    mb.addWallLoop(bL, baseT, totalH, true);
    mb.addTriangulatedZ(legLeft, [bL], totalH, true);

    mb.addWallLoop(legRight, baseT, totalH, false);
    mb.addWallLoop(bR, baseT, totalH, true);
    mb.addTriangulatedZ(legRight, [bR], totalH, true);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ac_cord_strain_clamp',
      name: 'AC Power Cord Strain-Relief Clamp Saddle (110V Bay)',
      category: 'electronics',
      filename: '22c_ac_cord_strain_clamp.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_GF_RED', 'Zero-creep glass-filled ABS clamps the 3-prong AC cord jacket flush against 22b\'s inner face so pulling the cord never loads the L/N/GND screw terminals.'),
      assemblyTransform: {
        position: [psu.acCordCenterX, psu.housingRearRimY - totalH, psu.acCordCenterZ],
        rotation: FRONT_PROFILE_POS
      },
      explodedOffset: [0, 88, -14],
      printOrientationNote: 'ABS-GF — Red (41200). Print flat on its solid bridge at Z=0 (5 walls, 100% infill, ZERO SUPPORTS!). Bolts flush onto the inside of 22b_psu_rear_service_cover.stl with 2× M4×16 Hex bolts + M4 hex nuts.'
    }));
  }

  // =========================================================================
  // 4. PRINTABLE: Independent Rear 45° Female Dovetail PSU Mount Cleat (22d_psu_dovetail_mount.stl)
  //    (Falls back to legacy 22d_dock_base_tie_bracket.stl only if rear dovetail rail is disabled!)
  // =========================================================================
  if (kin.rearAccessoryRail && kin.rearAccessoryRail.enabled && el.psuDovetailBolts?.length >= 2) {
    const br = kin.rearAccessoryRail;
    const mb = new ManifoldMeshBuilder();
    const xNeckHalf = br.neckHalfX + dtFaceGap + dtHoriz;
    const xHeadHalf = br.neckHalfX + br.depth + dtTipGap + dtHoriz;
    const xHead0 = br.centerX - xHeadHalf;
    const xHead1 = br.centerX + xHeadHalf;
    const xNeck0 = br.centerX - xNeckHalf;
    const xNeck1 = br.centerX + xNeckHalf;
    const minBoltX = Math.min(...el.psuDovetailBolts.map(b => b.x));
    const maxBoltX = Math.max(...el.psuDovetailBolts.map(b => b.x));
    const xBody0 = Math.min(xHead0 - 4.8, minBoltX - 6.8);
    const xBody1 = Math.max(xHead1 + 4.8, maxBoltX + 6.8);
    const zBot = br.zRailBot;
    const zSlotTop = br.zRailTop + Math.max(0.15, dtTol + 0.05);
    const zTop = br.zRailTop + 4.0;
    const cTopD = 3.5;

    const wSlotFloor = Math.max(3.0, psu.frontOuterY - (br.wallY + br.depth + dtTipGap));
    const wTotal = psu.frontOuterY - (br.wallY + dtFaceGap);
    let wHexStart = Math.max(3.6, Math.min(wTotal - 3.4, 4.6));
    if (Math.abs(wHexStart - wSlotFloor) < 0.35) {
      wHexStart = (wSlotFloor + 0.4 <= Math.min(wTotal - 3.4, 5.0)) ? (wSlotFloor + 0.4) : (wSlotFloor - 0.4);
    }
    el.psuDovetailHexW = wHexStart;

    const backPlate = ensureCCW2D([
      { x: xBody0,         y: zBot },
      { x: xHead0,         y: zBot },
      { x: xHead1,         y: zBot },
      { x: xBody1,         y: zBot },
      { x: xBody1,         y: zTop - cTopD },
      { x: xBody1 - cTopD, y: zTop },
      { x: xBody0 + cTopD, y: zTop },
      { x: xBody0,         y: zTop - cTopD }
    ]);
    const slotFloorRect = makeRect(xHead0, xHead1, zBot, zSlotTop);
    const makeRearDoveU = (s0, s1) => ensureCCW2D([
      { x: xBody0,         y: zBot },
      { x: s0,             y: zBot },
      { x: s0,             y: zSlotTop },
      { x: s1,             y: zSlotTop },
      { x: s1,             y: zBot },
      { x: xBody1,         y: zBot },
      { x: xBody1,         y: zTop - cTopD },
      { x: xBody1 - cTopD, y: zTop },
      { x: xBody0 + cTopD, y: zTop },
      { x: xBody0,         y: zTop - cTopD }
    ]);
    const uWide = makeRearDoveU(xHead0, xHead1);
    const uNarrow = makeRearDoveU(xNeck0, xNeck1);

    const boltHoles = el.psuDovetailBolts.map(b => makeCircle2D(b.x, b.z, m4R, 24));
    const boltHexes = el.psuDovetailBolts.map(b => makeHex2D(b.x, b.z, m4Hex, 0));

    if (wHexStart < wSlotFloor) {
      mb.addTriangulatedZ(backPlate, boltHoles, 0, false);
      mb.addWallLoop(backPlate, 0, wHexStart, false);
      boltHoles.forEach(h => mb.addWallLoop(h, 0, wHexStart, true));
      boltHexes.forEach((hx, i) => mb.addTriangulatedZ(hx, [boltHoles[i]], wHexStart, true));

      mb.addWallLoop(backPlate, wHexStart, wSlotFloor, false);
      boltHexes.forEach(hx => mb.addWallLoop(hx, wHexStart, wSlotFloor, true));
      mb.addTriangulatedZ(slotFloorRect, [], wSlotFloor, true);

      addLoftWallLoop(mb, uWide, uNarrow, wSlotFloor, wTotal, false);
      boltHexes.forEach(hx => mb.addWallLoop(hx, wSlotFloor, wTotal, true));
      mb.addTriangulatedZ(uNarrow, boltHexes, wTotal, true);
    } else {
      const uHex = makeRearDoveU(
        xHead0 + ((wHexStart - wSlotFloor) / (wTotal - wSlotFloor)) * (xNeck0 - xHead0),
        xHead1 + ((wHexStart - wSlotFloor) / (wTotal - wSlotFloor)) * (xNeck1 - xHead1)
      );
      mb.addTriangulatedZ(backPlate, boltHoles, 0, false);
      mb.addWallLoop(backPlate, 0, wSlotFloor, false);
      boltHoles.forEach(h => mb.addWallLoop(h, 0, wSlotFloor, true));
      mb.addTriangulatedZ(slotFloorRect, [], wSlotFloor, true);

      addLoftWallLoop(mb, uWide, uHex, wSlotFloor, wHexStart, false);
      boltHoles.forEach(h => mb.addWallLoop(h, wSlotFloor, wHexStart, true));
      boltHexes.forEach((hx, i) => mb.addTriangulatedZ(hx, [boltHoles[i]], wHexStart, true));

      addLoftWallLoop(mb, uHex, uNarrow, wHexStart, wTotal, false);
      boltHexes.forEach(hx => mb.addWallLoop(hx, wHexStart, wTotal, true));
      mb.addTriangulatedZ(uNarrow, boltHexes, wTotal, true);
    }
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'psu_rear_dovetail_mount',
      name: `Independent Rear 45° Dovetail PSU Mount Cleat (${br.railH.toFixed(0)} mm Grip, ${el.psuDovetailBolts.length}-Bolt)`,
      category: 'electronics',
      filename: '22d_psu_dovetail_mount.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_GF_RED', 'Ultra-stiff glass-filled ABS universal female 45° dovetail cleat bolting onto 22a (4× M4×12 Hex) and sliding tool-free straight DOWN onto Station 3 on 01b_rear_chassis_base.stl!'),
      assemblyTransform: {
        position: [0, psu.frontOuterY, 0],
        rotation: FRONT_PROFILE_NEG
      },
      explodedOffset: [0, 32, 18],
      printOrientationNote: `ABS-GF — Red (41200). Print dead-flat on its back plate at Z=0 (5 walls, 40% gyroid, ZERO supports!). Drop ${el.psuDovetailBolts.length}× M4×12 Hex bolts into the recessed hex pockets, bolt flat to 22a, and slide straight DOWN onto Station 3.`
    }));
  } else {
    const mb = new ManifoldMeshBuilder();
    const tZ = tie.thickZ;
    const bL = tie.baseBolts[0];
    const bR = tie.baseBolts[1];
    const dL = tie.dockBolts[0];
    const dR = tie.dockBolts[1];

    const armL_x0 = Math.min(bL.x - 4.8, Math.max(psu.outerMinX + 0.4, el.footRearLRef - 2.2));
    const armL_x1 = kin.rearChassisLeftX - 0.5;
    const armR_x0 = kin.sumpRightOuterX + 0.5;
    const armR_x1 = Math.max(bR.x + 4.8, Math.min(psu.outerMaxX - 1.2, el.footRRef - 0.3));
    const tL0 = tie.slotL.x0 + tol;
    const tL1 = tie.slotL.x1 - tol;
    const tR0 = tie.slotR.x0 + tol;
    const tR1 = tie.slotR.x1 - tol;
    const yFront = tie.frontY;
    const yNotch = kin.rearChassisOuterY + 0.8;
    const yBeamRear = psu.frontOuterY - 0.4;
    const yRear = Math.max(tie.rearY, dL.y + 6.5);

    const tiePoly = ensureCCW2D([
      { x: armL_x0, y: yFront }, { x: armL_x1, y: yFront },
      { x: armL_x1, y: yNotch }, { x: armR_x0, y: yNotch },
      { x: armR_x0, y: yFront }, { x: armR_x1, y: yFront },
      { x: armR_x1, y: yBeamRear },
      { x: tR1, y: yBeamRear }, { x: tR1, y: yRear }, { x: tR0, y: yRear }, { x: tR0, y: yBeamRear },
      { x: tL1, y: yBeamRear }, { x: tL1, y: yRear }, { x: tL0, y: yRear }, { x: tL0, y: yBeamRear },
      { x: armL_x0, y: yBeamRear }
    ]);
    const holes = [
      makeCircle2D(bL.x, bL.y, m4R, 24),
      makeCircle2D(bR.x, bR.y, m4R, 24),
      makeCircle2D(dL.x, dL.y, m4R, 24),
      makeCircle2D(dR.x, dR.y, m4R, 24)
    ];

    mb.addTriangulatedZ(tiePoly, holes, 0, false);
    mb.addWallLoop(tiePoly, 0, tZ, false);
    holes.forEach(h => mb.addWallLoop(h, 0, tZ, true));
    mb.addTriangulatedZ(tiePoly, holes, tZ, true);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'dock_base_tie_bracket',
      name: 'Rigid Twin-Tongue Sump-to-Electronics Dock Tie Bracket',
      category: 'electronics',
      filename: '22d_dock_base_tie_bracket.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_GF_RED', 'Ultra-stiff glass-filled ABS structural tie-bar clamping the electronics dock onto the rear foot bores.'),
      assemblyTransform: { position: [0, 0, psu.chamberFloorZ], rotation: [0, 0, 0] },
      explodedOffset: [0, 26, -24],
      printOrientationNote: 'ABS-GF — Red (41200). Print dead-flat on Z=0 (5 walls, 40% gyroid, ZERO SUPPORTS!).'
    }));
  }

  // =========================================================================
  // 5. PRINTABLE: Side-Facing Drip-Proof PWM Control Pod & 30A Fuse Bay
  //    (23a_pwm_control_pod.stl — ABS Black, prints FLAT on inner left wall X = pwm.innerWallX!)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const wT = pwm.wallT;                   // 3.2 mm
    const depth = pwm.cavMaxX - pwm.innerWallX; // 63.8 mm
    const y0 = pwm.frontNoseY;
    const yCav0 = pwm.cavMinY;
    const yCase0 = pwm.caseMinY;
    const yCase1 = pwm.caseMaxY;
    const yCav1 = pwm.cavMaxY;
    const yStep = psu.frontOuterY;
    const yLap1 = pwm.lapMaxY;
    const zFloor = pwm.wireFloorZ;          // 10.5 mm
    const zLapTop = pwm.lapTopZ;            // 26.5 mm
    const zSeat = pwm.seatZ;                // 34.0 mm
    const zCavTop = pwm.cavTopZ;            // 71.0 mm
    const zRoof = pwm.roofTopZ;             // 84.4 mm
    const zEaveBot = pwmEaveBotZ;           // 80.8 mm
    const eaveLen = pwm.dripBrowX - pwm.cavMaxX; // 11.1 mm (covers 3.6 mm 23b + 7.5 mm drip overhang!)
    const cTop = 2.4;                       // 45° roof corner chamfers strictly above zEaveBot!
    const cLapTop = 3.0;
    const shelfT = 3.6;

    const pwmFeetGrooves = el.dockFeet
      .filter(f => f.axis === 'x')
      .map(f => ({ cx: f.y, mouthHW: dtMouthHW, topHW: dtTopHW, depth: dtDepth }));

    // Lower dry 38 × 26 × 13 mm inline 30A blade fuse holder retaining cradle (laid flat on zFloor!)
    const fc = pwm.fuseCaddy;
    const fHalfSpan = fc.bodyLen * 0.5 + 0.5; // 19.5 mm -> 39.0 mm clear cradle width for verified 38.0 mm fuse body!
    const safeFuseCenter = Math.max(yCase0 + fHalfSpan + 4.0, Math.min(yCav1 - fHalfSpan - 4.0, fc.yCenter));
    fc.yCenter = safeFuseCenter;
    const fY0 = safeFuseCenter - fHalfSpan;
    const fY1 = safeFuseCenter + fHalfSpan;
    const fH = 9.5; // Cradles 13 mm tall flat fuse cleanly with +6.9 mm clearance under zSeat - shelfT (30.4 mm)!

    // Rear motor-wire exit gallery strictly ahead of rear cover bolts (y = 207.0 -> hex left edge 202.76)
    const rearWallX = yCav1;
    const rearGalleryY = Math.min(yStep - 13.0, rearWallX + 12.0);
    const motWireHoleY = 0.5 * (rearWallX + rearGalleryY);
    const motWireHoleZ = zSeat + 18.0;
    const motWireR = Math.min(3.8, Math.max(2.6, 0.5 * (rearGalleryY - rearWallX) - 1.2));
    const mgZ0 = motWireHoleZ - (motWireR + 1.5);
    const mgZ1 = motWireHoleZ + (motWireR + 1.5);

    const rearLapInY = yLap1 - 4.0;
    const rearLapTopInZ = zLapTop - 4.0; // 22.5 mm matches 22a's DC conduit top!

    // Lower DC wire tunnel & 2× M4×12 lower joiner bores strictly inside open rear lap chamber
    const safeDcMinY = Math.max(rearWallX + 1.0, dct.minY);
    const safeDcMaxY = Math.min(rearLapInY - 1.0, dct.maxY);
    const safeDcMinZ = Math.max(zFloor + 1.0, dct.minZ);
    const safeDcMaxZ = Math.min(rearLapTopInZ - 1.0, dct.maxZ);
    const dcTunnelHole = makeRect(safeDcMinY, safeDcMaxY, safeDcMinZ, safeDcMaxZ);

    const joinBoltHoles = el.joinLowerBoltsX.map(b => {
      const clampedY = Math.max(rearWallX + m4R + 0.8, Math.min(rearLapInY - m4R - 0.8, b.y));
      const clampedZ = Math.max(zFloor + m4R + 0.8, Math.min(rearLapTopInZ - m4R - 0.8, b.z));
      b.y = clampedY;
      b.z = clampedZ;
      return makeCircle2D(clampedY, clampedZ, m4R, 22);
    });
    const motWireHole = makeCircle2D(motWireHoleY, motWireHoleZ, motWireR, 24);

    // Independent Rear-Right 45° Dovetail Mount Bores on 23a's inner wall:
    // Stacked vertically inside the open front wire bay (strictly ahead of 5 mm PCB overhang & PWM metal case!)
    const rsr = kin.rearSideAccessoryRail;
    const usePwmDovetail = Boolean(rsr && rsr.enabled);
    const rsrHeadHalf = usePwmDovetail ? (rsr.neckHalfY + rsr.depth + dtTipGap + dtHoriz) : 0;
    const rsrHead0 = usePwmDovetail ? (rsr.centerY - rsrHeadHalf) : 0;
    const rsrHead1 = usePwmDovetail ? (rsr.centerY + rsrHeadHalf) : 0;
    const frontBayMaxY = yCase0 - pwm.pcbOverhangY - 5.5; // Strictly ahead of 5 mm PCB overhang!
    const pwmDoveY = usePwmDovetail
      ? Math.max(yCav0 + 6.5, rsrHead0 + 6.0, Math.min(frontBayMaxY, rsrHead1 - 6.0, 0.5 * (yCav0 + (yCase0 - pwm.pcbOverhangY))))
      : 0;
    const pwmDoveZ0 = usePwmDovetail ? (rsr.zRailBot + 4.4) : 0;
    const pwmDoveZ1 = usePwmDovetail ? (rsr.zRailTop - 4.4) : 0;
    const pwmDoveValid = usePwmDovetail
      && (pwmDoveY <= frontBayMaxY + 0.5)
      && (pwmDoveY >= rsrHead0 + 4.6)
      && (pwmDoveY <= rsrHead1 - 4.6)
      && (pwmDoveZ1 - pwmDoveZ0 >= 9.0);
    el.pwmDovetailBolts = pwmDoveValid
      ? [{ y: pwmDoveY, z: pwmDoveZ0 }, { y: pwmDoveY, z: pwmDoveZ1 }]
      : [];
    const pwmDoveHoles = el.pwmDovetailBolts.map(b => makeCircle2D(b.y, b.z, m4R, 24));
    const innerWallHoles = [dcTunnelHole, ...joinBoltHoles, motWireHole, ...pwmDoveHoles];

    // Outer side perimeter with exact split vertices at (y0, zEaveBot) & (yStep, zEaveBot) for overhanging drip brow!
    const botEdge = makeBottomDovetailEdge(y0, yLap1, 0.0, pwmFeetGrooves);
    const rearLapPts = [
      { x: yLap1,           y: zLapTop - cLapTop },
      { x: yLap1 - cLapTop, y: zLapTop },
      { x: yStep,           y: zLapTop },
      { x: yStep,           y: zEaveBot }
    ];
    const topEaveCrown = [
      { x: yStep,        y: zRoof - cTop },
      { x: yStep - cTop, y: zRoof },
      { x: y0 + cTop,    y: zRoof },
      { x: y0,           y: zRoof - cTop }
    ];
    const outerSideClosed = ensureCCW2D([
      ...botEdge,
      ...rearLapPts,
      ...topEaveCrown,
      { x: y0, y: zEaveBot }
    ]);
    const rimBelowEave = ensureCCW2D([
      ...botEdge,
      ...rearLapPts,
      { x: y0, y: zEaveBot }
    ]);
    const eavePoly = ensureCCW2D([
      { x: y0,    y: zEaveBot },
      { x: yStep, y: zEaveBot },
      ...topEaveCrown
    ]);
    const eaveTipDrop = 1.5;
    const cTip = 1.2;
    const eaveTipPoly = ensureCCW2D([
      { x: y0,           y: zEaveBot },
      { x: yStep,        y: zEaveBot },
      { x: yStep,        y: zRoof - eaveTipDrop - cTip },
      { x: yStep - cTip, y: zRoof - eaveTipDrop },
      { x: y0 + cTip,    y: zRoof - eaveTipDrop },
      { x: y0,           y: zRoof - eaveTipDrop - cTip }
    ]);

    // Zero-nut 45° in-slot alignment pegs on PWM support shelf (engaging verified 1 mm sheet metal slots!):
    //   - Slot 1 (back-right base): 4.5 mm from back (X=56.5 -> w=8.5, 3 mm wide -> w in [7.2, 9.6]), 5 mm deep from right (u in [180.6, 185.6])
    //   - Slot 3 (front-left base): 3.5 mm from front (X=107.5 -> w=59.5, 3 mm wide -> w in [58.2, 60.6]), 5.5 mm deep from left (u in [100.0, 104.2])
    const peg1U0 = yCase1 - 4.0;
    const peg1U1 = Math.min(yCav1 - 0.4, yCase1 + 1.0);
    const peg3U0 = yCase0 + 0.4;
    const peg3U1 = yCase0 + 4.6;
    const pegBaseH = 0.20; // Non-degenerate 0.20 mm starter lip (< 0.5 nozzle width)
    const pegFullH = 1.20; // 1.20 mm shear pin cleanly engaging 1.0 mm metal slot via exact 45.0° ramp!

    const wPeg1_0 = (pwm.switchSpec.caseBackX + 4.5 - pwm.innerWallX) - 1.3; // 7.2 mm
    const wPeg1_1 = wPeg1_0 + (pegFullH - pegBaseH);                         // 8.2 mm (45.0° ramp!)
    const wPeg1_2 = wPeg1_0 + 2.4;                                           // 9.6 mm

    // Verified 2× vertical Ø3.4 mm (3.4×3.4 mm bridged pass-through) M3 mounting holes through horizontal PWM shelf [zSeat - shelfT .. zSeat]:
    // Centered 5.0 mm from back edge (caseBackX + 5.0 -> w = 9.0 mm), #1 @ 13.0 mm from right (y = 171.6) & #2 @ 67.0 mm left (y = 104.6)!
    const pwmBoltsSorted = [...(pwm.mountBolts || [])].sort((a, b) => a.y - b.y);
    const hasPwmM3Holes = pwmBoltsSorted.length === 2;
    const hL = hasPwmM3Holes ? { y0: pwmBoltsSorted[0].y - m3R, y1: pwmBoltsSorted[0].y + m3R } : null;
    const hR = hasPwmM3Holes ? { y0: pwmBoltsSorted[1].y - m3R, y1: pwmBoltsSorted[1].y + m3R } : null;
    const wM3Center = hasPwmM3Holes ? (pwmBoltsSorted[0].x - pwm.innerWallX) : 9.0; // 9.0 mm (57.0 - 48.0)
    const wM3_0 = Number((wM3Center - m3R).toFixed(3)); // 7.30 mm
    const wM3_1 = Number((wM3Center + m3R).toFixed(3)); // 10.70 mm

    const wCovStart = depth - 10.0;                                          // 53.8 mm
    const wCovNutEnd = depth - 4.0;                                          // 59.8 mm
    const wPeg3_0 = (pwm.switchSpec.caseFrontX - 3.5 - pwm.innerWallX) - 1.3; // 58.2 mm
    const wPeg3_1 = wPeg3_0 + (pegFullH - pegBaseH);                          // 59.2 mm (45.0° ramp!)
    const wPeg3_2 = wPeg3_0 + 2.4;                                            // 60.6 mm

    // Exact shared collinear split coordinates on PWM shelf top (zSeat) & underside (zSeat - shelfT) -> ZERO T-junctions!
    const shelfBotSplitsDesc = hasPwmM3Holes
      ? filterSorted([hL.y0, hL.y1, hR.y0, hR.y1], yCase0, rearWallX, true)
      : [];
    const shelfTopSplitsAsc = filterSorted(
      [peg3U0, peg3U1, peg1U0, peg1U1, ...(hasPwmM3Holes ? [hL.y0, hL.y1, hR.y0, hR.y1] : [])],
      yCase0,
      rearWallX,
      false
    );

    const buildShelfTopAsc = (yStart, yEnd, hPeg1 = 0, hPeg3 = 0) => {
      const pts = [];
      const xs = shelfTopSplitsAsc.filter(x => x > yStart + 1e-4 && x < yEnd - 1e-4);
      for (const x of xs) {
        if (hPeg3 > 1e-4 && Math.abs(x - peg3U0) < 1e-4) {
          pts.push({ x: peg3U0, y: zSeat }, { x: peg3U0, y: zSeat + hPeg3 });
        } else if (hPeg3 > 1e-4 && Math.abs(x - peg3U1) < 1e-4) {
          pts.push({ x: peg3U1, y: zSeat + hPeg3 }, { x: peg3U1, y: zSeat });
        } else if (hPeg3 > 1e-4 && x > peg3U0 + 1e-4 && x < peg3U1 - 1e-4) {
          pts.push({ x, y: zSeat + hPeg3 });
        } else if (hPeg1 > 1e-4 && Math.abs(x - peg1U0) < 1e-4) {
          pts.push({ x: peg1U0, y: zSeat }, { x: peg1U0, y: zSeat + hPeg1 });
        } else if (hPeg1 > 1e-4 && Math.abs(x - peg1U1) < 1e-4) {
          pts.push({ x: peg1U1, y: zSeat + hPeg1 }, { x: peg1U1, y: zSeat });
        } else if (hPeg1 > 1e-4 && x > peg1U0 + 1e-4 && x < peg1U1 - 1e-4) {
          pts.push({ x, y: zSeat + hPeg1 });
        } else {
          pts.push({ x, y: zSeat });
        }
      }
      return pts;
    };

    const makeSplitShelfRect = (x0, x1, z0, z1) => {
      const botSplits = filterSorted(shelfBotSplitsDesc, x0, x1, false);
      const topSplits = filterSorted(shelfTopSplitsAsc, x0, x1, true);
      return ensureCCW2D([
        { x: x0, y: z0 },
        ...botSplits.map(x => ({ x, y: z0 })),
        { x: x1, y: z0 },
        { x: x1, y: z1 },
        ...topSplits.map(x => ({ x, y: z1 })),
        { x: x0, y: z1 }
      ]);
    };

    // Unified single-polygon cavity builder parameterized by (hPeg1, hPeg3, m3Open) -> exact vertex match across all bands!
    const makeCavPoly = (hPeg1 = 0, hPeg3 = 0, m3Open = false) => {
      const shelfMinY = (m3Open && hasPwmM3Holes) ? hR.y1 : yCase0;
      const botSplits = shelfBotSplitsDesc.filter(x => x > shelfMinY + 1e-4 && x < rearWallX - 1e-4);
      const topPtsAsc = buildShelfTopAsc(shelfMinY, rearWallX, hPeg1, m3Open ? 0 : hPeg3);
      return ensureCCW2D([
        { x: yCav0,        y: zFloor },
        { x: fY0 - 2.6,    y: zFloor },
        { x: fY0 - 2.6,    y: zFloor + fH },
        { x: fY0,          y: zFloor + fH },
        { x: fY0,          y: zFloor + 1.2 },
        { x: fY1,          y: zFloor + 1.2 },
        { x: fY1,          y: zFloor + fH },
        { x: fY1 + 2.6,    y: zFloor + fH },
        { x: fY1 + 2.6,    y: zFloor },
        { x: rearLapInY,   y: zFloor },
        { x: rearLapInY,   y: rearLapTopInZ },
        { x: rearWallX,    y: rearLapTopInZ },
        { x: rearWallX,    y: zSeat - shelfT },
        ...botSplits.map(x => ({ x, y: zSeat - shelfT })),
        { x: shelfMinY,    y: zSeat - shelfT },
        { x: shelfMinY,    y: zSeat },
        ...topPtsAsc,
        { x: rearWallX,    y: zSeat },
        { x: rearWallX,    y: mgZ0 },
        { x: rearGalleryY, y: mgZ0 },
        { x: rearGalleryY, y: mgZ1 },
        { x: rearWallX,    y: mgZ1 },
        { x: rearWallX,    y: zCavTop },
        { x: yCav0,        y: zCavTop }
      ]);
    };

    const cavFlat = makeCavPoly(0, 0, false);
    const cavPeg3Base = makeCavPoly(0, pegBaseH, false);
    const cavPeg3Full = makeCavPoly(0, pegFullH, false);

    const makePegCap = (u0, u1, h) => {
      const innerXs = filterSorted(shelfTopSplitsAsc, u0, u1, false);
      return ensureCCW2D([
        { x: u0, y: zSeat },
        ...innerXs.map(x => ({ x, y: zSeat })),
        { x: u1, y: zSeat },
        { x: u1, y: zSeat + h },
        ...[...innerXs].reverse().map(x => ({ x, y: zSeat + h })),
        { x: u0, y: zSeat + h }
      ]);
    };
    const peg1BaseCap = makePegCap(peg1U0, peg1U1, pegBaseH);
    const peg1FullCap = makePegCap(peg1U0, peg1U1, pegFullH);
    const peg3BaseCap = makePegCap(peg3U0, peg3U1, pegBaseH);
    const peg3FullCap = makePegCap(peg3U0, peg3U1, pegFullH);

    // Detached shelf islands & M3 vertical pass-through bore caps for w in [wM3_0 .. wM3_1]
    const shelfIslandL = hasPwmM3Holes ? makeSplitShelfRect(yCase0, hL.y0, zSeat - shelfT, zSeat) : null;
    const shelfIslandMid = hasPwmM3Holes ? makeSplitShelfRect(hL.y1, hR.y0, zSeat - shelfT, zSeat) : null;
    const m3HoleCapL = hasPwmM3Holes ? makeSplitShelfRect(hL.y0, hL.y1, zSeat - shelfT, zSeat) : null;
    const m3HoleCapR = hasPwmM3Holes ? makeSplitShelfRect(hR.y0, hR.y1, zSeat - shelfT, zSeat) : null;

    const pwmBoltCircles = pwm.coverBolts.map(b => makeCircle2D(b.y, b.z, m4R, 22));
    // Horizontal flats (rot = 0) keep captive M4 hex pockets strictly inside top & bottom solid rails (±3.675 mm Z)!
    const pwmNutHexes = pwm.coverBolts.map(b => makeHex2D(b.y, b.z, m4Hex, 0));

    // Integral Left 45.0° Horizontal V-Rail for Dual-Rail Linear Switch Carriage (23c) on inner left wall [wT .. wT + 3.0]!
    // Prints straight UP in +w (0.0° overhang!) and spans 96 mm along Y for zero-twist, zero-binding 76 mm carriage wheelbase!
    const sw = pwm.switchSpec;
    const railD = sw.railDepth || 3.0;
    const leftRailBase = makeRect(yCav0 + 0.5, yCase1 - 8.5, sw.railZBot, sw.railZTop);
    const leftRailTip = makeRect(yCav0 + 1.5, yCase1 - 9.5, sw.railZBot + railD, sw.railZTop - railD);

    // ---- EMIT 100% WATERTIGHT MANIFOLD Z-STACK FOR 23a_pwm_control_pod.stl ----
    // Layer 0 [0 .. wT]: Flat inner left wall with DC tunnel, joiner bores, motor-wire port, and 2× 23d dovetail bores!
    mb.addTriangulatedZ(outerSideClosed, innerWallHoles, 0, false);
    mb.addWallLoop(outerSideClosed, 0, wT, false);
    innerWallHoles.forEach(h => mb.addWallLoop(h, 0, wT, true));
    mb.addTriangulatedZ(cavFlat, [...innerWallHoles, leftRailBase], wT, true);

    // Integral Left 45.0° Linear Guide V-Rail [wT .. wT + railD] (strictly below wPeg1_0 = 7.2 mm, 0.0° print overhang!)
    addLoftWallLoop(mb, leftRailBase, leftRailTip, wT, wT + railD, false);
    mb.addTriangulatedZ(leftRailTip, [], wT + railD, true);

    // Bands 1–3 [wT .. wCovStart]: Open cavity + Slot 1 zero-nut 45° peg + 2× vertical Ø3.4 mm M3 PWM shelf bores!
    // Uses sorted unique w breakpoints so Slot 1 peg [wPeg1_0..wPeg1_2] and M3 bores [wM3_0..wM3_1] compose watertightly for all params!
    {
      const rawBreaks = [wT, wPeg1_0, wPeg1_1, wPeg1_2, ...(hasPwmM3Holes ? [wM3_0, wM3_1] : []), wCovStart]
        .filter(w => w >= wT - 1e-4 && w <= wCovStart + 1e-4)
        .sort((a, b) => a - b);
      const wBreaks = [];
      for (const w of rawBreaks) {
        if (!wBreaks.length || Math.abs(w - wBreaks[wBreaks.length - 1]) > 1e-4) wBreaks.push(w);
      }
      const hPeg1At = (w) => {
        if (w <= wPeg1_0 + 1e-4) return pegBaseH;
        if (w >= wPeg1_1 - 1e-4) return pegFullH;
        const t = (w - wPeg1_0) / Math.max(1e-4, wPeg1_1 - wPeg1_0);
        return pegBaseH + t * (pegFullH - pegBaseH);
      };

      for (let i = 0; i < wBreaks.length - 1; i++) {
        const wA = wBreaks[i];
        const wB = wBreaks[i + 1];
        const wMid = 0.5 * (wA + wB);
        const peg1On = wMid > wPeg1_0 && wMid < wPeg1_2;
        const m3Open = hasPwmM3Holes && wMid > wM3_0 && wMid < wM3_1;

        if (Math.abs(wA - wPeg1_0) < 1e-4) mb.addTriangulatedZ(peg1BaseCap, [], wA, false);
        if (hasPwmM3Holes && Math.abs(wA - wM3_0) < 1e-4) {
          mb.addTriangulatedZ(m3HoleCapL, [], wA, true);
          mb.addTriangulatedZ(m3HoleCapR, [], wA, true);
        }

        mb.addWallLoop(outerSideClosed, wA, wB, false);
        if (peg1On) {
          const hA = hPeg1At(wA);
          const hB = hPeg1At(wB);
          if (Math.abs(hB - hA) > 1e-4) {
            addLoftWallLoop(mb, makeCavPoly(hA, 0, m3Open), makeCavPoly(hB, 0, m3Open), wA, wB, true);
          } else {
            mb.addWallLoop(makeCavPoly(hA, 0, m3Open), wA, wB, true);
          }
        } else {
          mb.addWallLoop(makeCavPoly(0, 0, m3Open), wA, wB, true);
        }
        if (m3Open) {
          mb.addWallLoop(shelfIslandL, wA, wB, false);
          mb.addWallLoop(shelfIslandMid, wA, wB, false);
        }

        if (Math.abs(wB - wPeg1_2) < 1e-4) mb.addTriangulatedZ(peg1FullCap, [], wB, true);
        if (hasPwmM3Holes && Math.abs(wB - wM3_1) < 1e-4) {
          mb.addTriangulatedZ(m3HoleCapL, [], wB, false);
          mb.addTriangulatedZ(m3HoleCapR, [], wB, false);
        }
      }
    }

    // Band 4 [wCovStart .. wPeg3_0]: Captive M4 cover hex pockets open in top & bottom solid rails
    pwmNutHexes.forEach(hx => mb.addTriangulatedZ(hx, [], wCovStart, true));
    mb.addWallLoop(outerSideClosed, wCovStart, wPeg3_0, false);
    mb.addWallLoop(cavFlat, wCovStart, wPeg3_0, true);
    pwmNutHexes.forEach(hx => mb.addWallLoop(hx, wCovStart, wPeg3_0, true));

    // Band 5 [wPeg3_0 .. wCovNutEnd]: Slot 3 zero-nut 45.0° alignment peg (front-left base of PWM!) + captive hex pockets
    mb.addTriangulatedZ(peg3BaseCap, [], wPeg3_0, false);
    mb.addWallLoop(outerSideClosed, wPeg3_0, wPeg3_1, false);
    addLoftWallLoop(mb, cavPeg3Base, cavPeg3Full, wPeg3_0, wPeg3_1, true);
    pwmNutHexes.forEach(hx => mb.addWallLoop(hx, wPeg3_0, wPeg3_1, true));
    mb.addWallLoop(outerSideClosed, wPeg3_1, wCovNutEnd, false);
    mb.addWallLoop(cavPeg3Full, wPeg3_1, wCovNutEnd, true);
    pwmNutHexes.forEach(hx => mb.addWallLoop(hx, wPeg3_1, wCovNutEnd, true));

    // Step at wCovNutEnd: Captive hex pockets step down to laser-round M4 clearance bores!
    pwmNutHexes.forEach((hx, i) => mb.addTriangulatedZ(hx, [pwmBoltCircles[i]], wCovNutEnd, false));

    // Band 6 [wCovNutEnd .. wPeg3_2]: Finish Slot 3 peg flat hold + M4 bores
    mb.addWallLoop(outerSideClosed, wCovNutEnd, wPeg3_2, false);
    mb.addWallLoop(cavPeg3Full, wCovNutEnd, wPeg3_2, true);
    pwmBoltCircles.forEach(c => mb.addWallLoop(c, wCovNutEnd, wPeg3_2, true));
    mb.addTriangulatedZ(peg3FullCap, [], wPeg3_2, true);

    // Band 7 [wPeg3_2 .. depth]: Final cover mating rim + M4 bores
    mb.addWallLoop(outerSideClosed, wPeg3_2, depth, false);
    mb.addWallLoop(cavFlat, wPeg3_2, depth, true);
    pwmBoltCircles.forEach(c => mb.addWallLoop(c, wPeg3_2, depth, true));

    // Step at depth: Cap rimBelowEave (excluding cavFlat & 4 M4 bores), while overhanging top drip brow continues straight UP!
    mb.addTriangulatedZ(rimBelowEave, [cavFlat, ...pwmBoltCircles], depth, true);

    // Band 8 [depth .. depth + eaveLen]: Overhanging Top Drip Brow + 45° outer downward drip bevel (0.0° print overhang!)
    const wEaveBevel = depth + eaveLen - eaveTipDrop;
    mb.addWallLoop(eavePoly, depth, wEaveBevel, false);
    addLoftWallLoop(mb, eavePoly, eaveTipPoly, wEaveBevel, depth + eaveLen, false);
    mb.addTriangulatedZ(eaveTipPoly, [], depth + eaveLen, true);

    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'pwm_control_pod',
      name: 'Right-Side Drip-Proof PWM Control Pod & 30A Fuse Bay (RioRand 30A)',
      category: 'electronics',
      filename: '23a_pwm_control_pod.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_BLACK', 'Heat-resistant drip-proof side-facing enclosure with overhanging top drip brow, 2× vertical M3 PWM floor-shelf mounting holes (5 mm from back, 13 mm from right, 67 mm pitch), zero-nut 45° alignment pegs for the RioRand 30A PWM sheet slots, and dry lower cradle for the verified 38×26×13 mm inline 30A blade fuse.'),
      cutawayGroup: true,
      assemblyTransform: {
        position: [pwm.innerWallX, 0, 0],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [64, 16, 0],
      printOrientationNote: 'ABS — Black (40101). Print flat on its inner left wall at Z=0 (4 walls, 25% gyroid, ZERO SUPPORTS!). Seat the RioRand 30A PWM onto the shelf, secure firmly from underneath with 2× M3×8 SHCS through the floor-shelf bores, place the 38×26×13 mm fuse flat in the lower bay, and slide straight DOWN onto Station 2 via 23d.'
    }));

    // =========================================================================
    // 5b. PRINTABLE: Independent Rear-Right 45° Female Dovetail PWM Mount Cleat
    //     (23d_pwm_dovetail_mount.stl — ABS-GF Red, prints FLAT on its mounting face Z=0!)
    // =========================================================================
    if (pwmDoveValid) {
      const mbC = new ManifoldMeshBuilder();
      const yNeckHalf = rsr.neckHalfY + dtFaceGap + dtHoriz;
      const yHeadHalf = rsr.neckHalfY + rsr.depth + dtTipGap + dtHoriz;
      const yHead0 = rsr.centerY - yHeadHalf;
      const yHead1 = rsr.centerY + yHeadHalf;
      const yNeck0 = rsr.centerY - yNeckHalf;
      const yNeck1 = rsr.centerY + yNeckHalf;
      const yBody0 = yHead0 - 4.8;
      const yBody1 = yHead1 + 4.8;
      const zBotC = rsr.zRailBot;
      const zSlotTopC = rsr.zRailTop + Math.max(0.15, dtTol + 0.05);
      const zTopC = rsr.zRailTop + 4.0;

      const wSlotFloor = pwm.innerWallX - (rsr.wallX + rsr.depth + dtTipGap);
      const wTotal = pwm.innerWallX - (rsr.wallX + dtFaceGap);
      const wHexStart = Math.max(3.6, wSlotFloor - 4.2);
      el.pwmDovetailHexW = wHexStart;

      const backRect = ensureCCW2D([
        { x: yBody0, y: zBotC },
        { x: yHead0, y: zBotC },
        { x: yHead1, y: zBotC },
        { x: yBody1, y: zBotC },
        { x: yBody1, y: zTopC },
        { x: yBody0, y: zTopC }
      ]);
      const slotFloor = makeRect(yHead0, yHead1, zBotC, zSlotTopC);
      const makeSideDoveU = (s0, s1) => ensureCCW2D([
        { x: yBody0, y: zBotC },
        { x: s0,     y: zBotC },
        { x: s0,     y: zSlotTopC },
        { x: s1,     y: zSlotTopC },
        { x: s1,     y: zBotC },
        { x: yBody1, y: zBotC },
        { x: yBody1, y: zTopC },
        { x: yBody0, y: zTopC }
      ]);
      const uWide = makeSideDoveU(yHead0, yHead1);
      const uNarrow = makeSideDoveU(yNeck0, yNeck1);

      const bCircles = el.pwmDovetailBolts.map(b => makeCircle2D(b.y, b.z, m4R, 24));
      const bHexes = el.pwmDovetailBolts.map(b => makeHex2D(b.y, b.z, m4Hex, 0));

      mbC.addTriangulatedZ(backRect, bCircles, 0, false);
      mbC.addWallLoop(backRect, 0, wHexStart, false);
      bCircles.forEach(h => mbC.addWallLoop(h, 0, wHexStart, true));
      bHexes.forEach((hx, i) => mbC.addTriangulatedZ(hx, [bCircles[i]], wHexStart, true));

      mbC.addWallLoop(backRect, wHexStart, wSlotFloor, false);
      bHexes.forEach(hx => mbC.addWallLoop(hx, wHexStart, wSlotFloor, true));
      mbC.addTriangulatedZ(slotFloor, bHexes, wSlotFloor, true);

      addLoftWallLoop(mbC, uWide, uNarrow, wSlotFloor, wTotal, false);
      mbC.addTriangulatedZ(uNarrow, [], wTotal, true);
      mbC.ensureOutwardWinding();
      mbC.transformInPlace((x, y, z) => [-x, y, z]);
      mbC.ensureOutwardWinding();

      parts.push(createPart({
        id: 'pwm_side_dovetail_mount',
        name: 'Independent Rear-Right 45° Dovetail PWM Mount Cleat',
        category: 'electronics',
        filename: '23d_pwm_dovetail_mount.stl',
        mesh: mbC,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_GF_RED', 'Ultra-stiff glass-filled ABS universal female 45° dovetail cleat bolting onto 23a\'s open front bay (2× M4×12 Hex) so the PWM pod slides tool-free straight DOWN onto Station 2!'),
        assemblyTransform: {
          position: [pwm.innerWallX, 0, 0],
          rotation: SIDE_PROFILE_NEG
        },
        explodedOffset: [42, 16, 18],
        printOrientationNote: 'ABS-GF — Red (41200). Print dead-flat on its back plate at Z=0 (5 walls, 40% gyroid, ZERO supports!).'
      }));
    }
  }

  // =========================================================================
  // 6. PRINTABLE: Drip-Proof 45° Louvered PWM Right Side Faceplate Cover
  //    (23b_pwm_side_cover.stl — ABS Black, prints FLAT on outer +X face!)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const coverT = pwm.coverT; // 3.6 mm -> supports 45.0° downward-sloping rain louvers w/ +0.8 mm overlap!
    const y0 = pwm.frontNoseY;
    const yCase0 = pwm.caseMinY;
    const yCase1 = pwm.caseMaxY;
    const yStep = psu.frontOuterY;
    const yLap1 = pwm.lapMaxY;
    const zFloor = pwm.wireFloorZ;
    const zLapTop = pwm.lapTopZ;
    const zSeat = pwm.seatZ;
    const zCavTop = pwm.cavTopZ;
    const zCoverTop = pwmCoverTopZ;
    const cLapTop = 3.0;
    const sw = pwm.switchSpec;

    const outerCover = ensureCCW2D([
      { x: y0,              y: 0.0 },
      { x: yLap1,           y: 0.0 },
      { x: yLap1,           y: zLapTop - cLapTop },
      { x: yLap1 - cLapTop, y: zLapTop },
      { x: yStep,           y: zLapTop },
      { x: yStep,           y: zCoverTop },
      { x: y0,              y: zCoverTop }
    ]);

    const boltHoles = pwm.coverBolts.map(b => makeCircle2D(b.y, b.z, m4R, 22));
    // Caliper-verified Ø12.0 mm clearance bore for attached RioRand speed potentiometer shaft & nut!
    const knobHole = makeCircle2D(pwm.knob.y, pwm.knob.z, pwm.knob.holeR, 32);
    // Guided 14.6 × 7.0 mm horizontal slot for beefy 10.0 × 6.4 mm drive post + 4.0 mm travel + 0.6 mm glide!
    const switchSlot = makeRoundedRect2D(sw.extSlotYCenter, sw.extSlotZCenter, 14.6, 7.0, 1.2, 3);

    // True 45.0° Downward-Sloping Rain-Shedding Louvers (wide louvers across 32 mm PWM heatsink, strictly below right V-rail!)
    const louverSlotH = 2.8;
    const louverPitch = 7.8;
    const louverCols = [
      [Math.max(yCase0 + 6.5, sw.extSlotYCenter + 10.5), pwm.knob.y - pwm.knob.capR - 3.0], // Strictly between switch paddle/label and Ø23 mm speed knob cap!
      [pwm.knob.y + pwm.knob.capR + 3.0, yCase1 - 7.0]                                      // Strictly between speed knob cap and Slot 2 alignment peg!
    ];
    const maxLouverBackZ = sw.railZBot - 2.0; // Keeps +2.0 mm solid wall cleanly below right V-rail!
    const louvers = [];
    for (let rz = zSeat + 2.0; rz + coverT + louverSlotH <= maxLouverBackZ; rz += louverPitch) {
      for (const [ly0, ly1] of louverCols) {
        if (ly1 - ly0 >= 10.0) {
          louvers.push({
            front: makeRect(ly0, ly1, rz, rz + louverSlotH),
            back: makeRect(ly0, ly1, rz + coverT, rz + coverT + louverSlotH)
          });
        }
      }
    }
    const louverFronts = louvers.map(l => l.front);
    const louverBacks = louvers.map(l => l.back);

    // Integral Zero-Nut Slot 2 Alignment Peg on inner cover face (front top-right of PWM: 6 mm from top, 3 mm wide, 5 mm deep!)
    const slot2PegH = 2.4;
    const slot2Peg = makeRect(yCase1 - 4.0, yCase1 + 0.4, zSeat + pwm.height - 6.0 - 1.1, zSeat + pwm.height - 6.0 + 1.1);

    // Integral Right 45.0° Horizontal V-Rail on inner cover face [coverT .. coverT + 3.0] mating with 23c's 76 mm linear sled!
    const railD = sw.railDepth || 3.0;
    const rightRailBase = makeRect(sw.extSlotYCenter + 10.5, yCase1 - 8.5, sw.railZBot, sw.railZTop);
    const rightRailTip = makeRect(sw.extSlotYCenter + 11.5, yCase1 - 9.5, sw.railZBot + railD, sw.railZTop - railD);

    const straightHoles = [...boltHoles, knobHole, switchSlot];
    const outerFaceHoles = [...straightHoles, ...louverFronts];

    // Guarded engraved exterior labels on w = 0 (mirrorX = true because local X gets mirrored before SIDE_PROFILE_NEG!)
    const engraveDepth = 0.65;
    const labelLoops = [];
    for (const cand of [
      buildStencilTextLoops('SPEED', pwm.knob.y, pwm.knob.z + pwm.knob.capR + 4.8, 3.0, 4.2, 0.78, 0.9, 0, true),
      buildStencilTextLoops('B 0 R', sw.extSlotYCenter, sw.extSlotZCenter - 10.5, 2.6, 3.8, 0.72, 0.85, 0, true),
      buildStencilTextLoops('30A PWM', 0.5 * (yCase0 + yCase1), zFloor + 9.5, 3.6, 5.2, 0.90, 1.15, 0, true)
    ]) {
      if (textLoopsFitSafely(cand, outerCover, outerFaceHoles, 1.5, 1.5)) {
        labelLoops.push(...cand);
      }
    }

    // Layer 0 [0 .. coverT]: Exterior +X control face -> bolt holes, Ø12 knob bore, switch slot, 45° louvers, labels!
    mb.addTriangulatedZ(outerCover, [...outerFaceHoles, ...labelLoops], 0, false);
    addEngravedStencilPockets(mb, labelLoops, 0, engraveDepth, false);
    mb.addWallLoop(outerCover, 0, coverT, false);
    straightHoles.forEach(h => mb.addWallLoop(h, 0, coverT, true));
    louvers.forEach(l => addLoftWallLoop(mb, l.front, l.back, 0, coverT, true));

    // Step at coverT: Inner face excludes straightHoles, louverBacks, slot2Peg, and rightRailBase (100% disjoint!)
    mb.addTriangulatedZ(outerCover, [...straightHoles, ...louverBacks, slot2Peg, rightRailBase], coverT, true);

    // Layer 1a [coverT .. coverT + slot2PegH]: Integral Slot 2 Alignment Peg (0.0° print overhang!)
    mb.addWallLoop(slot2Peg, coverT, coverT + slot2PegH, false);
    mb.addTriangulatedZ(slot2Peg, [], coverT + slot2PegH, true);

    // Layer 1b [coverT .. coverT + railD]: Integral Right 45.0° Linear Guide V-Rail (0.0° print overhang!)
    addLoftWallLoop(mb, rightRailBase, rightRailTip, coverT, coverT + railD, false);
    mb.addTriangulatedZ(rightRailTip, [], coverT + railD, true);

    mb.ensureOutwardWinding();
    // Mirror X locally so SIDE_PROFILE_NEG maps (-u, v, w) -> (pwm.outerMaxX - w, +u, +v) cleanly!
    mb.transformInPlace((x, y, z) => [-x, y, z]);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'pwm_side_cover',
      name: 'PWM Drip-Proof 45° Louvered Side Cover (Ø12 Knob Bore + Guided Switch Slot)',
      category: 'electronics',
      filename: '23b_pwm_side_cover.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_BLACK', 'Heat-safe drip-proof side panel with 45.0° rain-shedding cooling louvers, Ø12 mm speed knob bore, guided external switch slot, and integral zero-nut Slot 2 alignment peg.', { alt: true }),
      opacity: 0.94,
      cutawayGroup: true,
      assemblyTransform: {
        position: [pwm.outerMaxX, 0, 0],
        rotation: SIDE_PROFILE_NEG
      },
      explodedOffset: [108, 16, 0],
      printOrientationNote: 'ABS — Black (40101). Print flat on its exterior +X face at Z=0 (4 walls, ZERO SUPPORTS — 45° rain louvers and inner Slot 2 peg print cleanly!). Tucks under 23a\'s drip brow and bolts with 4× M4×12 Hex.'
    }));
  }

  // =========================================================================
  // 7. PRINTABLE: Heavy-Duty Dual-Rail Linear Switch Carriage & Press-On Thumb Slider
  //    (23c_pwm_switch_slider.stl + 23e_pwm_switch_knob.stl — PLA Tough+ Yellow)
  //    76.0 mm linear wheelbase riding on TWIN OPPOSED 45.0° V-RAILS molded into 23a & 23b
  //    (55× stiffer than a cantilever beam, 0.31 drawer-binding ratio -> ZERO twist or jam!),
  //    8.4 mm thick overhead carriage w/ 45° heatsink airflow arch, 4-sided closed capture yoke
  //    around the upward switch tab (strictly inside its 3 mm side clearance!), and a chunky
  //    10.0 × 6.4 mm drive post accepting the oversized 20 × 11 mm Safety-Yellow thumb slider!
  // =========================================================================
  {
    const sw = pwm.switchSpec;
    const yCar0 = sw.extSlotYCenter - 5.0; // 85.0 mm (front flat print-bed face Z_print = 0!)
    const railD = sw.railDepth || 3.0;

    // Cross-section coordinates in pre-mirror local (x = X_saw, y = Z_saw, w = Y_saw - yCar0):
    const xL = pwm.cavMinX + 0.4;          // 51.6 mm (+0.40 mm wall gap to 23a inner wall 51.2)
    const xR = pwm.cavMaxX - 0.4;          // 111.4 mm (+0.40 mm wall gap to 23b inner cover 111.8)
    const xLG = xL + railD - 0.05;         // 54.55 mm (+0.35 mm apex gap, +0.21 mm perp flank gap on 45° V-rail!)
    const xRG = xR - railD + 0.05;         // 108.45 mm
    const zCar0 = sw.railZBot - 0.4;       // 67.0 mm (+1.0 mm clear above 66.0 mm metal PWM case!)
    const zCar1 = sw.railZTop + 0.4;       // 75.4 mm (-0.6 mm clear below 76.0 mm cavity ceiling!)
    const zG0 = sw.railZBot + 0.1;         // 67.5 mm
    const zG1 = sw.railZBot + railD + 0.05;// 70.45 mm
    const zG2 = sw.railZTop - railD - 0.05;// 71.95 mm
    const zG3 = sw.railZTop - 0.1;         // 74.9 mm

    // Chunky 10.0 × 6.4 mm external rectangular drive post (sits DEAD-FLAT on Z_print = 0!)
    const xPostEnd = pwm.outerMaxX + 5.2;  // 120.6 mm (+5.2 mm proud outside 23b for press-on 23e thumb slider!)
    const zPost0 = sw.extSlotZCenter - 3.2;// 68.0 mm
    const zPost1 = sw.extSlotZCenter + 3.2;// 74.4 mm

    // Closed 4-sided switch capture yoke (strictly inside verified ±3.0 mm side clearance [61.0 .. 70.0]!)
    const xFL = sw.actuatorX - 3.9;        // 61.6 mm
    const xFR = sw.actuatorX + 3.9;        // 69.4 mm (7.8 mm wide!)
    const xWinL = sw.actuatorX - 1.7;      // 63.8 mm (3.4 mm window around 3.0 mm switch tab -> +0.2 mm/side!)
    const xWinR = sw.actuatorX + 1.7;      // 67.2 mm (twin 2.2 mm rigid side cheeks!)
    const zFork0 = sw.baseTopZ + 0.6;      // 49.6 mm (+0.6 mm clear above switch base top 49.0)
    const zFork1 = sw.baseTopZ + 5.2;      // 54.2 mm (+0.8 mm clear below 55.0 overhead case lip!)

    // Central 45° self-closing heatsink airflow arch (X = 71.5 .. 91.5 -> 20 mm wide solid rail runners!)
    const xMid = 0.5 * (xL + xR);          // 81.5 mm
    const xArchL0 = xMid - 10.0;           // 71.5 mm (strictly right of xFR = 69.4!)
    const xArchR0 = xMid + 10.0;           // 91.5 mm
    const archHalfApex = 0.4;              // Tiny 0.8 mm apex bridge at top of 45.0° arch!

    // Strictly ascending w = (Y_saw - yCar0) stack schedule (0.0 -> 76.0 mm wheelbase!):
    const wRiserEnd = 7.2;                 // Y = 92.2 mm (+0.4 mm clear in front of 94.6 PCB overhang even at +2.0 mm stroke!)
    const wPostEnd = 10.0;                 // Y = 95.0 mm (10.0 mm wide chunky drive post!)
    const wSlot0 = (sw.yCenter - 1.45) - yCar0; // 10.65 mm (Y = 95.65 mm: 2.90 mm capture window opens!)
    const wSlot1 = (sw.yCenter + 1.45) - yCar0; // 13.55 mm (Y = 98.55 mm: tiny 3.4 mm rear yoke bridge closes!)
    const wYokeEnd = wSlot1 + 1.5;         // 15.05 mm (Y = 100.05 mm: 1.5 mm rear switch capture bar!)
    const wArchBot = 23.0;                 // Y = 108.0 mm (23.0 × 8.4 mm massive solid front cross-beam!)
    const wArchTaper = 59.0;               // Y = 144.0 mm (36 mm open heatsink vent!)
    const wArchTop = wArchTaper + ((xArchR0 - xMid) - archHalfApex); // 68.6 mm (exact 45.0° self-closing arch!)
    const wCarEnd = 76.0;                  // Y = 161.0 mm (76.0 mm full dual-rail wheelbase!)

    // Shared exact vertex-matched left/right carriage edges (ZERO T-junctions across EVERY band!)
    const leftEdgeV = [
      { x: xL,  y: zCar1 },
      { x: xL,  y: zG3 },
      { x: xLG, y: zG2 },
      { x: xLG, y: zG1 },
      { x: xL,  y: zG0 },
      { x: xL,  y: zCar0 }
    ];
    const rightEdgeV = [
      { x: xR,  y: zCar0 },
      { x: xR,  y: zG0 },
      { x: xRG, y: zG1 },
      { x: xRG, y: zG2 },
      { x: xR,  y: zG3 },
      { x: xR,  y: zCar1 }
    ];
    const rightEdgePost = [
      { x: xR,       y: zCar0 },
      { x: xR,       y: zG0 },
      { x: xR,       y: zPost0 },
      { x: xPostEnd, y: zPost0 },
      { x: xPostEnd, y: zPost1 },
      { x: xR,       y: zPost1 },
      { x: xR,       y: zG3 },
      { x: xR,       y: zCar1 }
    ];
    const botSplits = [
      { x: xFL, y: zCar0 }, { x: xFR, y: zCar0 },
      { x: xArchL0, y: zCar0 }, { x: xMid - archHalfApex, y: zCar0 },
      { x: xMid + archHalfApex, y: zCar0 }, { x: xArchR0, y: zCar0 }
    ];
    const topSplitsDesc = [...botSplits].reverse().map(p => ({ x: p.x, y: zCar1 }));

    // Layer 0 [0 .. wRiserEnd]: Monolithic front beam + left V-groove + downward fork column + chunky drive post!
    const frontFullPoly = ensureCCW2D([
      { x: xL, y: zCar0 },
      { x: xFL, y: zCar0 },
      { x: xFL, y: zFork1 },
      { x: xFL, y: zFork0 },
      { x: xWinL, y: zFork0 },
      { x: xWinR, y: zFork0 },
      { x: xFR, y: zFork0 },
      { x: xFR, y: zFork1 },
      { x: xFR, y: zCar0 },
      { x: xArchL0, y: zCar0 },
      { x: xMid - archHalfApex, y: zCar0 },
      { x: xMid + archHalfApex, y: zCar0 },
      { x: xArchR0, y: zCar0 },
      ...rightEdgePost,
      ...topSplitsDesc,
      ...leftEdgeV.slice(0, -1)
    ]);
    const riserStepCap = ensureCCW2D([
      { x: xFL,   y: zFork1 },
      { x: xWinL, y: zFork1 },
      { x: xWinR, y: zFork1 },
      { x: xFR,   y: zFork1 },
      { x: xFR,   y: zCar0 },
      { x: xFL,   y: zCar0 }
    ]); // Caps middle column at w = wRiserEnd matching yokeSolid top splits (0° overhang, ZERO T-junctions!)

    // Upper carriage polygons (with post [wRiserEnd .. wPostEnd] and with right V-groove [wPostEnd .. wArchBot])
    const upperWithPost = ensureCCW2D([
      { x: xL, y: zCar0 }, ...botSplits, ...rightEdgePost, ...topSplitsDesc, ...leftEdgeV.slice(0, -1)
    ]);
    const upperDualV = ensureCCW2D([
      { x: xL, y: zCar0 }, ...botSplits, ...rightEdgeV, ...topSplitsDesc, ...leftEdgeV.slice(0, -1)
    ]);
    // Exact cap at w = wPostEnd stepping inward from external drive post to right 45° V-groove (0° overhang!)
    const postToVGrooveCap = ensureCCW2D([
      { x: xR,       y: zG0 },
      { x: xR,       y: zPost0 },
      { x: xPostEnd, y: zPost0 },
      { x: xPostEnd, y: zPost1 },
      { x: xR,       y: zPost1 },
      { x: xR,       y: zG3 },
      { x: xRG,      y: zG2 },
      { x: xRG,      y: zG1 }
    ]);

    // Lower switch capture yoke polygons (exact split vertices at xWinL & xWinR -> ZERO T-junctions!)
    const yokeSolid = ensureCCW2D([
      { x: xFL, y: zFork0 }, { x: xWinL, y: zFork0 }, { x: xWinR, y: zFork0 }, { x: xFR, y: zFork0 },
      { x: xFR, y: zFork1 }, { x: xWinR, y: zFork1 }, { x: xWinL, y: zFork1 }, { x: xFL, y: zFork1 }
    ]);
    const yokeCheekL = makeRect(xFL, xWinL, zFork0, zFork1);
    const yokeCheekR = makeRect(xWinR, xFR, zFork0, zFork1);
    const yokeWindowCap = makeRect(xWinL, xWinR, zFork0, zFork1);

    // Split left & right 20 mm V-groove runners for central 45° heatsink airflow arch [wArchBot .. wArchTop]
    const makeLeftRunner = (xIn) => ensureCCW2D([
      { x: xL, y: zCar0 }, { x: xFL, y: zCar0 }, { x: xFR, y: zCar0 }, { x: xIn, y: zCar0 },
      { x: xIn, y: zCar1 }, { x: xFR, y: zCar1 }, { x: xFL, y: zCar1 }, ...leftEdgeV.slice(0, -1)
    ]);
    const makeRightRunner = (xIn) => ensureCCW2D([
      { x: xIn, y: zCar0 }, ...rightEdgeV, { x: xIn, y: zCar1 }
    ]);
    const leftRunWide = makeLeftRunner(xArchL0);
    const leftRunApex = makeLeftRunner(xMid - archHalfApex);
    const rightRunWide = makeRightRunner(xArchR0);
    const rightRunApex = makeRightRunner(xMid + archHalfApex);
    const archStartCap = ensureCCW2D([
      { x: xArchL0, y: zCar0 }, { x: xMid - archHalfApex, y: zCar0 },
      { x: xMid + archHalfApex, y: zCar0 }, { x: xArchR0, y: zCar0 },
      { x: xArchR0, y: zCar1 }, { x: xMid + archHalfApex, y: zCar1 },
      { x: xMid - archHalfApex, y: zCar1 }, { x: xArchL0, y: zCar1 }
    ]);
    const archApexCap = makeRect(xMid - archHalfApex, xMid + archHalfApex, zCar0, zCar1);

    // Final rear tie-bar polygon [wArchTop .. wCarEnd] matching apex splits cleanly!
    const rearTiePoly = ensureCCW2D([
      { x: xL, y: zCar0 }, { x: xFL, y: zCar0 }, { x: xFR, y: zCar0 },
      { x: xMid - archHalfApex, y: zCar0 }, { x: xMid + archHalfApex, y: zCar0 },
      ...rightEdgeV,
      { x: xMid + archHalfApex, y: zCar1 }, { x: xMid - archHalfApex, y: zCar1 },
      { x: xFR, y: zCar1 }, { x: xFL, y: zCar1 },
      ...leftEdgeV.slice(0, -1)
    ]);

    const mb = new ManifoldMeshBuilder();
    // Band 0 [0 .. wRiserEnd]: Monolithic front beam + vertical fork column + external drive post (all flat on Z_print = 0!)
    mb.addTriangulatedZ(frontFullPoly, [], 0, false);
    mb.addWallLoop(frontFullPoly, 0, wRiserEnd, false);
    mb.addTriangulatedZ(riserStepCap, [], wRiserEnd, true);

    // Band 1 [wRiserEnd .. wPostEnd]: Upper carriage + drive post, and lower switch yoke neck
    mb.addWallLoop(upperWithPost, wRiserEnd, wPostEnd, false);
    mb.addWallLoop(yokeSolid, wRiserEnd, wPostEnd, false);
    mb.addTriangulatedZ(postToVGrooveCap, [], wPostEnd, true);

    // Band 2 [wPostEnd .. wSlot0]: Upper dual-V-groove carriage + lower yoke neck
    mb.addWallLoop(upperDualV, wPostEnd, wSlot0, false);
    mb.addWallLoop(yokeSolid, wPostEnd, wSlot0, false);
    mb.addTriangulatedZ(yokeWindowCap, [], wSlot0, true);

    // Band 3 [wSlot0 .. wSlot1]: Switch capture window open (twin 2.2 mm side cheeks!)
    mb.addWallLoop(upperDualV, wSlot0, wSlot1, false);
    mb.addWallLoop(yokeCheekL, wSlot0, wSlot1, false);
    mb.addWallLoop(yokeCheekR, wSlot0, wSlot1, false);
    mb.addTriangulatedZ(yokeWindowCap, [], wSlot1, false); // Tiny 3.4 mm horizontal bridge supported on BOTH ends!

    // Band 4 [wSlot1 .. wYokeEnd]: Closed 1.5 mm rear switch capture bar
    mb.addWallLoop(upperDualV, wSlot1, wYokeEnd, false);
    mb.addWallLoop(yokeSolid, wSlot1, wYokeEnd, false);
    mb.addTriangulatedZ(yokeSolid, [], wYokeEnd, true);

    // Band 5 [wYokeEnd .. wArchBot]: Solid 23 mm front cross-beam
    mb.addWallLoop(upperDualV, wYokeEnd, wArchBot, false);
    mb.addTriangulatedZ(archStartCap, [], wArchBot, true);

    // Band 6 [wArchBot .. wArchTaper]: Twin 20 mm wide dual-V-groove runners flanking open heatsink vent
    mb.addWallLoop(leftRunWide, wArchBot, wArchTaper, false);
    mb.addWallLoop(rightRunWide, wArchBot, wArchTaper, false);

    // Band 7 [wArchTaper .. wArchTop]: Exact 45.0° self-closing arch rejoining left & right rail runners!
    addLoftWallLoop(mb, leftRunWide, leftRunApex, wArchTaper, wArchTop, false);
    addLoftWallLoop(mb, rightRunWide, rightRunApex, wArchTaper, wArchTop, false);
    mb.addTriangulatedZ(archApexCap, [], wArchTop, false);

    // Band 8 [wArchTop .. wCarEnd]: Rigid 7.4 mm rear tie-bar closing the 76 × 60 mm portal carriage!
    mb.addWallLoop(rearTiePoly, wArchTop, wCarEnd, false);
    mb.addTriangulatedZ(rearTiePoly, [], wCarEnd, true);

    mb.ensureOutwardWinding();
    // Mirror X locally so FRONT_PROFILE_POS = [PI/2, PI, 0] maps (-X, Z, w) -> (+X, yCar0 + w, +Z) cleanly!
    mb.transformInPlace((x, y, z) => [-x, y, z]);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'pwm_switch_slider',
      name: 'Dual-Rail Linear Switch Carriage (76 mm V-Rail Sled + 4-Sided Switch Yoke)',
      category: 'electronics',
      filename: '23c_pwm_switch_slider.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('PLA_TOUGH_YELLOW', 'Heavy-duty 8.4 mm thick linear carriage with 76 mm dual opposed 45° V-rail wheelbase (zero twist or drawer-binding!), 4-sided closed switch capture yoke, 45° heatsink airflow arch, and chunky 10 × 6.4 mm drive post!'),
      assemblyTransform: {
        position: [0, yCar0, 0],
        rotation: FRONT_PROFILE_POS
      },
      explodedOffset: [94, -12, 10],
      printOrientationNote: 'PLA Tough+ — Yellow (12401). Prints standing upright on its wide flat front face at Z=0 (4 walls, 35% gyroid, ZERO SUPPORTS — both 45° V-grooves print vertically laser-smooth!). Slides straight onto 23a\'s left V-rail before closing 23b.'
    }));

    // 7b. PRINTABLE: Oversized External Safety-Yellow Press-On Switch Thumb Slider (23e_pwm_switch_knob.stl)
    //     20.0 × 11.0 × 7.0 mm beveled paddle overlapping 23b's slot at every stroke position & strictly under drip brow!
    {
      const kmb = new ManifoldMeshBuilder();
      const padW = 20.0; // Along Y (completely shields 14.6 mm slot across full ±2.0 mm stroke!)
      const padH = 11.0; // Along Z (chunky ergonomic grip clearing front-top cover bolt head!)
      const padT = 7.0;  // X = 115.6 .. 122.6 (strictly tucked under pwm.dripBrowX = 123.4!)
      const ch = 1.0;
      const sockHalfY = 5.12; // 10.24 × 6.64 mm snug press socket over chunky 10.0 × 6.4 mm drive post!
      const sockHalfZ = 3.32;
      const frontWallT = 1.6;

      const frontFace = makeRoundedRect2D(0, 0, padW - 2 * ch, padH - 2 * ch, 1.0, 3);
      const bodyFace = makeRoundedRect2D(0, 0, padW, padH, 2.0, 3);
      const sockHole = makeRect(-sockHalfY, +sockHalfY, -sockHalfZ, +sockHalfZ);

      kmb.addTriangulatedZ(frontFace, [], 0, false);
      addLoftWallLoop(kmb, frontFace, bodyFace, 0, ch, false);
      kmb.addWallLoop(bodyFace, ch, frontWallT, false);
      kmb.addTriangulatedZ(sockHole, [], frontWallT, true);
      kmb.addWallLoop(bodyFace, frontWallT, padT, false);
      kmb.addWallLoop(sockHole, frontWallT, padT, true);
      kmb.addTriangulatedZ(bodyFace, [sockHole], padT, true);
      kmb.ensureOutwardWinding();

      parts.push(createPart({
        id: 'pwm_switch_knob',
        name: 'Oversized External Brake/Stop/Run Switch Thumb Slider (20×11 mm Press-On)',
        category: 'electronics',
        filename: '23e_pwm_switch_knob.stl',
        mesh: kmb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('PLA_TOUGH_YELLOW', 'Chunky 20 × 11 mm Safety-Yellow external thumb slider pressing onto 23c\'s 10 × 6.4 mm drive post after 23b closes — completely shields 23b\'s slot across full travel while staying strictly beneath 23a\'s overhanging drip brow!'),
        assemblyTransform: {
          position: [pwm.outerMaxX + 0.2 + padT, sw.extSlotYCenter, sw.extSlotZCenter],
          rotation: SIDE_PROFILE_NEG
        },
        explodedOffset: [128, -12, 10],
        printOrientationNote: 'PLA Tough+ — Yellow (12401). Print dead-flat on its outer thumb face at Z=0 with rectangular socket facing UP (4 walls, 100% infill, ZERO SUPPORTS!). Press straight onto 23c\'s 10 × 6.4 mm drive post after closing 23b.'
      }));
    }
  }

  // =========================================================================
  // 8. PRINTABLE: 4× Slide-In 45° Dovetail TPU 95A Anti-Slip Dock Foot Pads
  //    (20b_dock_tpu_foot_1..4.stl — TPU 95A Red, coplanar at Z = -3.0 mm!)
  // =========================================================================
  {
    const padH = el.dockFootPadH; // 3.0 mm
    const mouthHW = dtMouthHW - 0.05;
    const topHW = dtTopHW - 0.16;
    const tongueH = dtDepth - 0.08;

    el.dockFeet.forEach((ft, idx) => {
      const fmb = new ManifoldMeshBuilder();
      const padHW = ft.w * 0.5;
      const padHL = ft.len * 0.5;
      const padBot = makeRoundedRect2D(0, 0, padHW * 2, padHL * 2, 1.8, 3);
      const neckRect = makeRect(-mouthHW, +mouthHW, -padHL + 0.6, +padHL - 0.6);
      const topRect = makeRect(-topHW, +topHW, -padHL + 0.6, +padHL - 0.6);

      fmb.addTriangulatedZ(padBot, [], 0, false);
      fmb.addWallLoop(padBot, 0, padH, false);
      fmb.addTriangulatedZ(padBot, [neckRect], padH, true);
      addLoftWallLoop(fmb, neckRect, topRect, padH, padH + tongueH, false);
      fmb.addTriangulatedZ(topRect, [], padH + tongueH, true);
      fmb.ensureOutwardWinding();
      fmb.shiftToBedOrigin(true);

      const rotZ = ft.axis === 'x' ? Math.PI * 0.5 : 0;
      parts.push(createPart({
        id: ft.id,
        name: `Slide-In Dovetail TPU Anti-Slip Dock Foot #${idx + 1} (${ft.label})`,
        category: 'electronics',
        filename: `20b_dock_tpu_foot_${idx + 1}.stl`,
        mesh: fmb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('TPU_95A_RED', 'Elastomeric Shore 95A slide-in dovetail pad keeps the Rear PSU Backpack & PWM Pod dead-level at Z = -3.0 mm with the front sump TPU feet while isolating bench vibration.'),
        assemblyTransform: {
          position: [ft.x, ft.y, -padH],
          rotation: [0, 0, rotZ]
        },
        explodedOffset: [ft.axis === 'x' ? 64 : 0, ft.axis === 'y' ? 56 : 16, -42],
        printOrientationNote: 'TPU 95A HF — Red (51200). Print flat on its wide bottom pad at Z=0 (100% walls, ZERO SUPPORTS — exact 45° dovetail flare!). Slide snugly into the underside tracks of 22a and 23a.'
      }));
    });
  }

  // =========================================================================
  // 9. NON-PRINTED REFERENCE HARDWARE: Henxlco 24V 10A 240W Switching PSU
  //    (Caliper-verified 200 × 110 × 50 mm, 15.5 mm terminal recess, 27 mm clear shroud,
  //     +X AC L/N/GND 41 mm wide, -X DC COM/+V/+V ADJ + Green LED!)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const w = psu.width;              // 110.0 mm
    const d = psu.height;             // 50.0 mm
    const h = psu.length;             // 200.0 mm
    const xC = psu.centerX;
    const xL = xC - w * 0.5;          // -X DC side!
    const xR = xC + w * 0.5;          // +X AC side!
    const y0 = psu.frontFaceY + 0.5;  // Solid backplate resting against 4× raised M3 bosses
    const z0 = psu.bottomZ;           // Positioned +2.0 mm above inner ledges & AC/DC barrier top, centered on 4× M3 holes!
    const termH = psu.termRecessH;    // 15.5 mm verified terminal recess height!
    const shroudD = psu.shroudDepth;  // 27.0 mm verified clear shroud depth from perforated rear (+Y) face!
    const backD = Math.max(12.0, d - shroudD); // 23.0 mm solid rear backplate behind terminals

    // Main 200 × 110 × 50 mm chassis above 15.5 mm terminal recess
    addBox(mb, xL, xR, y0, y0 + d, z0 + termH, z0 + h);
    // Solid back chassis behind terminal strip
    addBox(mb, xL, xR, y0, y0 + backD, z0, z0 + termH);
    // Outer metal side cheeks flanking terminal strip (12 mm margin on +X AC edge!)
    addBox(mb, xR - 11.5, xR, y0 + backD, y0 + d, z0, z0 + termH);
    addBox(mb, xL, xL + 11.5, y0 + backD, y0 + d, z0, z0 + termH);
    // 9-screw terminal barrier strip (L, N, GND on +X; COM×3, +V×3 on -X!)
    addBox(mb, xL + 12.0, xR - 12.0, y0 + backD, y0 + d - 5.0, z0 + 1.5, z0 + termH);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_psu_24v_10a',
      name: `Henxlco 24V 10A 240W Switching PSU — B083QLZXPX (${psu.length.toFixed(0)}×${psu.width.toFixed(0)}×${psu.height.toFixed(0)} mm)`,
      category: 'hardware',
      filename: 'ref_psu_24v_10a.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0xcbd5e1,
      roughness: 0.34,
      metalness: 0.78,
      assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [0, 82, 22]
    }));

    // Translucent 27 mm deep terminal shroud + -X +V ADJ trimpot & Green Power LED!
    const tmb = new ManifoldMeshBuilder();
    addBox(tmb, xL + 12.0, xR - 12.0, y0 + d - 5.0, y0 + d, z0 + 1.5, z0 + termH);
    addCylinder(tmb, xL + 6.0, y0 + d - 8.0, z0 + 5.0, z0 + termH, 2.8, 16, 0.2, 0.2);
    addCylinder(tmb, psu.led.x, y0 + d, psu.led.z - 2.0, psu.led.z + 2.0, 2.0, 14, 0.2, 0.2);
    tmb.ensureOutwardWinding();
    parts.push(createPart({
      id: 'ref_psu_terminal_cover',
      name: 'PSU Translucent 27 mm Terminal Shroud, +V ADJ & Green LED (-X DC Side)',
      category: 'hardware',
      filename: 'ref_psu_terminal_cover.stl',
      mesh: tmb,
      printable: false,
      qty: 1,
      color: 0xf59e0b,
      roughness: 0.25,
      metalness: 0.10,
      opacity: 0.72,
      assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [0, 82, 22]
    }));
  }

  // =========================================================================
  // 10. NON-PRINTED REFERENCE HARDWARE: RioRand 7-70V 30A PWM Speed Controller
  //     (Caliper-verified 85 × 59 × 32 mm metal case + 5 mm front PCB overhang
  //      + 22 mm terminal housing + upward 2.6×3.0×5.0 mm Brake/Stop/Run switch tab
  //      + attached 14.5 mm shaft & Ø23×15 mm knob + 38×26×13 mm inline 30A blade fuse!)
  // =========================================================================
  {
    const sw = pwm.switchSpec;
    const mb = new ManifoldMeshBuilder();
    const xBack = sw.caseBackX;   // 52.0 mm
    const xFront = sw.caseFrontX; // 111.0 mm (59.0 mm along X!)
    const y0 = pwm.caseMinY;      // 99.6 mm
    const y1 = pwm.caseMaxY;      // 184.6 mm (85.0 mm along Y!)
    const z0 = pwm.seatZ;         // 34.0 mm
    const z1 = z0 + pwm.height;   // 66.0 mm (32.0 mm along Z!)

    // Metal case 85 × 59 × 32 mm
    addBox(mb, xBack, xFront, y0, y1, z0, z1);
    // 5 mm PCB overhang sticking straight out -Y (terminal & switch side!)
    addBox(mb, xBack + 1.0, xFront - 1.0, y0 - pwm.pcbOverhangY, y0, z0 + 1.0, z0 + 2.6);
    // Terminal housing (P+, P-, M+, M-) sitting 10 mm down from top of 32 mm case (Z = 36.6 .. 56.0!)
    addBox(mb, xBack + 20.0, xFront - 3.0, y0 - pwm.pcbOverhangY, y0, z0 + 2.6, sw.termTopZ);
    // Brake/Stop/Run switch housing (base top 15 mm from bottom = Z 49.0, 11 mm from back edge)
    addBox(mb, sw.housingX - 3.5, sw.housingX + 5.5, y0 - pwm.pcbOverhangY, y0, z0 + 2.6, sw.baseTopZ);
    // Physical upward-pointing Brake/Stop/Run switch actuator tab (2.6 × 3.0 × 5.0 mm!)
    addBox(
      mb,
      sw.actuatorX - sw.tabL * 0.5,
      sw.actuatorX + sw.tabL * 0.5,
      sw.yCenter - sw.tabW * 0.5,
      sw.yCenter + sw.tabW * 0.5,
      sw.baseTopZ,
      sw.baseTopZ + sw.tabH
    );
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_pwm_riorand_30a',
      name: `RioRand 7–70V 30A PWM Controller — B071NQ5G71 (${pwm.length.toFixed(0)}×${pwm.width.toFixed(0)}×${pwm.height.toFixed(0)} mm + 5 mm PCB)`,
      category: 'hardware',
      filename: 'ref_pwm_riorand_30a.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0x16a34a,
      roughness: 0.36,
      metalness: 0.45,
      assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [86, 16, 12]
    }));

    // Caliper-verified Attached Speed Potentiometer Shaft (14.5 mm) & Removable Ø23 × 15 mm Knob Cap facing +X!
    const knobMb = new ManifoldMeshBuilder();
    const k = pwm.knob;
    // Potentiometer threaded bushing + shaft protruding 14.5 mm along +X from xFront (111.0 .. 125.5)
    addCylinder(knobMb, 0, 0, 0.0, 5.5, 4.5, 22, 0.2, 0.3);
    addCylinder(knobMb, 0, 0, 5.5, k.shaftProtrude, 3.0, 20, 0.2, 0.3);
    // Removable Ø23.0 × 15.0 mm plastic speed knob cap (starts +1.1 mm proud of 23b's outer face!)
    const capStart = (pwm.outerMaxX - xFront) + 1.1; // 5.5 mm from metal face -> X = 116.5 .. 131.5 mm
    addCylinder(knobMb, 0, 0, capStart, capStart + k.capH, k.capR, 32, 0.6, 0.8);
    knobMb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_pwm_speed_knob',
      name: 'RioRand Attached Speed Knob (14.5 mm Shaft + Ø23×15 mm Removable Cap)',
      category: 'hardware',
      filename: 'ref_pwm_speed_knob.stl',
      mesh: knobMb,
      printable: false,
      qty: 1,
      color: 0x1e293b,
      roughness: 0.42,
      metalness: 0.28,
      assemblyTransform: {
        position: [xFront, k.y, k.z],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: [130, 16, 12]
    }));

    // Caliper-verified 38 × 26 × 13 mm Inline 30A Blade Fuse Holder laid flat in 23a's lower dry cradle!
    const fmb = new ManifoldMeshBuilder();
    const fc = pwm.fuseCaddy;
    addBox(
      fmb,
      pwm.midX - fc.bodyW * 0.5,
      pwm.midX + fc.bodyW * 0.5,
      fc.yCenter - fc.bodyLen * 0.5,
      fc.yCenter + fc.bodyLen * 0.5,
      pwm.wireFloorZ + 1.4,
      pwm.wireFloorZ + 1.4 + fc.bodyH
    );
    fmb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_inline_fuse_30a',
      name: `RioRand Inline 30A Blade Fuse Holder (${fc.bodyLen}×${fc.bodyW}×${fc.bodyH} mm)`,
      category: 'hardware',
      filename: 'ref_inline_fuse_30a.stl',
      mesh: fmb,
      printable: false,
      qty: 1,
      color: 0x22c55e,
      roughness: 0.40,
      metalness: 0.12,
      assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [78, 4, -8]
    }));
  }

  // =========================================================================
  // 11. NON-PRINTED REFERENCE HARDWARE (iec-c14-switched mode)
  // =========================================================================
  if (el.isIecEntry) {
    const imb = new ManifoldMeshBuilder();
    const cx = psu.acCordCenterX;
    const cz = psu.acCordCenterZ;
    addBox(imb, cx - 15.5, cx + 15.5, psu.coverOuterY, psu.coverOuterY + 3.0, cz - 25.0, cz + 25.0);
    addBox(imb, cx - 13.5, cx + 13.5, psu.coverOuterY - 22.0, psu.coverOuterY, cz - 23.2, cz + 23.2);
    imb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_iec_c14_inlet',
      name: 'Switched & Fused IEC320 C14 AC Mains Inlet (110V Rocker + Fuse)',
      category: 'hardware',
      filename: 'ref_iec_c14_inlet.stl',
      mesh: imb,
      printable: false,
      qty: 1,
      color: 0xdc2626,
      roughness: 0.38,
      metalness: 0.15,
      assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [0, 126, 0]
    }));
  }

  return parts;
}
