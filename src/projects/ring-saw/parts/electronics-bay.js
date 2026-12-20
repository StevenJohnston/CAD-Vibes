/**
 * Integrated Dry Power Supply & PWM Speed-Control Bay for the Stained Glass Ring Saw:
 *   - Henxlco AC 100–240V -> DC 24V 10A 240W Switching PSU (Amazon B083QLZXPX, 200 × 110 × 50 mm)
 *   - RioRand 7–70V 30A PWM DC Motor Speed Controller (Amazon B071NQ5G71, 86.4 × 58.4 × 35.6 mm)
 *     + Detachable 15 cm B100K Rotary Potentiometer + PCB Run/Stop/Brake Switch + Inline 30A Blade Fuse
 *
 * Architecture & Safety Principles:
 *   1. ZERO modifications to 01_water_sump_base.stl (PETG Basic White stays < 1 kg on 1 spool and
 *      existing prints upgrade directly via 22d_dock_base_tie_bracket.stl bolting into the 2 existing
 *      rear stabilizer foot M4 holes!).
 *   2. 100% Dry Elevation & Splash Isolation:
 *        - Rear PSU Backpack stands the 200×110×50 mm PSU vertically behind the rear dry firewall,
 *          solid metal backplate toward the saw, passive perforated mesh facing rearward behind a
 *          vented finger-proof cover + sloped top rain roof, and terminals facing DOWN (+44.5 mm above
 *          bench!) into an elevated +10.5 mm (+3 mm TPU feet = 13.5 mm above wet benchtop!) dry wiring
 *          chamber divided internally by a 100% unbroken solid ABS AC/DC isolation barrier wall!
 *        - Right-Side PWM Control Pod tucks strictly inside the 188 mm worktable width (X = +49.5..+92.7 mm),
 *          cleanly behind the removable worktable (Y >= 78 mm) and strictly below tableBottomZ & the GT2
 *          belt cover, placing the 45° safety-yellow Speed Dial Faceplate right at the operator's right hand!
 *   3. 100% Support-Free & Watertight Manifold across all printable parts + full reference hardware models!
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeCircle2D,
  makeRoundedRect2D,
  makeHex2D,
  makeSlot2D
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
  const m4R = kin.m4HoleR;
  const m4Hex = kin.m4HexAF;

  // Shared 45° slide-in dovetail groove dimensions (zero supports on vertical side walls!)
  const dtDepth = 2.4;
  const dtMouthHW = 5.2;
  const dtTopHW = dtMouthHW + dtDepth; // 7.6 mm -> exact 45.0° dovetail walls!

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
    const zFloor = psu.chamberFloorZ; // 10.5 mm
    const zSeat = psu.seatZ;
    const zCavTop = psu.cavTopZ;
    const zRoof = psu.roofOuterZ;
    const wallT = psu.wallT;          // 3.6 mm
    const depth = psu.housingRearRimY - psu.frontOuterY; // 61.5 mm

    const earW = Math.max(psu.earOutX, 10.6); // 10.6 mm guarantees >= 1.55 mm solid outer wall past mid-ear M4 hex pocket!
    const earHalfZ = 7.5;
    const midZ0 = psu.midEarZ - earHalfZ;
    const midZ1 = psu.midEarZ + earHalfZ;
    const earBaseZ0 = midZ0 - 4.0;
    const earTipZ0 = midZ0 + 1.5;
    const earTipZ1 = midZ1 - 1.5;
    const earBaseZ1 = midZ1 + 4.0;
    const cTop = 5.5; // Crisp 45° architectural top rain-crown chamfers (matching 22b!)

    const upEarZ0 = el.joinUpperBoltY.z - 8.5;
    const upEarZ1 = el.joinUpperBoltY.z + 8.5;
    const upEarX1 = x1 + 14.5;

    const shelfW = 11.5;
    const bX0 = psu.acDcBarrierX - psu.acDcBarrierT * 0.5;
    const bX1 = psu.acDcBarrierX + psu.acDcBarrierT * 0.5;
    const botBossW = 11.0;

    // Right DC pass-through window & lower X-joiner bolt Z bounds (strictly above bot-right cover boss & below shelf!)
    const safeBotBossH = 11.8; // Covers bot cover bolt at zFloor + 7.5 (r=2.2 -> +9.7) with 2.1 mm solid wall!
    const zBossTop = zFloor + safeBotBossH; // 22.3 mm
    const joinZ0 = Math.max(zBossTop + 0.8, Math.min(zSeat - 9.0, pwm.lapTopZ - 4.0 - 5.4, el.joinLowerBoltsX[0].z - 2.3));
    const joinZ1 = joinZ0 + 4.6;
    const dcWinZ0 = Math.max(zBossTop + 1.0, dct.minZ);
    const dcWinZ1 = Math.min(zSeat - 4.2, Math.max(dcWinZ0 + 10.5, dct.maxZ));

    // Left 110V selector switch window Z bounds (strictly above zSeat & below tapered mid-left ear!)
    const swZ0 = Math.max(zSeat + 4.0, psu.switchWinZMin);
    const swZ1 = Math.min(earBaseZ0 - 2.5, psu.switchWinZMax);

    // 2× underside 45° dovetail TPU foot grooves on Z = 0
    const psuFeetGrooves = el.dockFeet
      .filter(f => f.axis === 'y')
      .map(f => ({ cx: f.x, mouthHW: dtMouthHW, topHW: dtTopHW, depth: dtDepth }));

    // Strictly non-overlapping `w` band schedule (ZERO intersecting wall breaches!):
    const dockBoltHW = Math.max(2.3, m4R + 0.1);
    const wCoverBoltStart = depth - 12.0;
    const wCoverNutEnd = depth - 5.0;

    const wB1_0 = Math.max(wallT + 1.2, (el.joinLowerBoltsX[0].y - psu.frontOuterY) - 2.3);
    const wB1_1 = wB1_0 + 4.6;
    const wDk_0 = Math.max(wB1_1 + 1.0, (tie.dockBolts[0].y - psu.frontOuterY) - 2.3);
    const wDk_1 = wDk_0 + 4.6;
    const wDc0 = Math.max(wDk_1 + 1.0, dct.minY - psu.frontOuterY);
    const wDc1 = Math.max(wDc0 + 10.0, Math.min(depth - 19.0, dct.maxY - psu.frontOuterY));
    const wB2_0 = Math.max(wDc1 + 1.0, (el.joinLowerBoltsX[1].y - psu.frontOuterY) - 2.3);
    const wB2_1 = Math.min(depth - 13.0, wB2_0 + 4.6);
    const wSw0 = Math.max(wB2_1 + 1.2, Math.min(wCoverBoltStart - 3.0, 42.5));

    // Safe floor dock-bolt X coordinates strictly clear of dovetail foot grooves, corner bosses & AC/DC barrier!
    const safeD0x = Math.min(
      bX0 - dockBoltHW - 3.0,
      Math.max(cx0 + botBossW + dockBoltHW + 2.5, (psuFeetGrooves[0]?.cx ?? (x0 + 16)) + dtTopHW + dockBoltHW + 4.0)
    );
    const safeD1x = Math.max(
      bX1 + dockBoltHW + 3.0,
      Math.min(cx1 - botBossW - dockBoltHW - 2.5, (psuFeetGrooves[1]?.cx ?? (x1 - 16)) - dtTopHW - dockBoltHW - 4.0)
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

    // Independent Rear 45° Dovetail Mount Bolts (4-bolt moment lock: 2 lower + 2 upper behind 4.2 mm front plenum,
    // strictly clear of AC/DC barrier, side shelves, and corner bosses across both cord-clamp & IEC-C14 presets!)
    const dtHead0X = useRearDovetail ? (br.centerX - (br.headHalfX + tol)) : 0;
    const dtHead1X = useRearDovetail ? (br.centerX + (br.headHalfX + tol)) : 0;
    const clearMarginX = Math.max(botBossW, shelfW) + 4.0;
    const psuDoveBoltL_X = useRearDovetail
      ? Math.min(bX0 - 4.8, Math.max(cx0 + clearMarginX, dtHead0X - 9.0))
      : safeD0x;
    const psuDoveBoltR_X = useRearDovetail
      ? Math.max(bX1 + 4.8, Math.min(cx1 - clearMarginX, dtHead1X + 9.0))
      : safeD1x;
    const psuDoveBoltZLow = useRearDovetail
      ? Math.min(zSeat - 7.5, Math.max(zBossTop + 5.5, br.zRailBot + 8.0))
      : (zFloor + 12.0);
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

    // Two separate front pass-through mortise slots for legacy 22d tie bracket (used only if rear rail disabled!)
    const slotL_x0 = Math.max(cx0 + botBossW + 1.0, safeD0x - 6.8);
    const slotL_x1 = Math.min(bX0 - 1.0, safeD0x + 6.8);
    const slotR_x0 = Math.max(bX1 + 1.0, safeD1x - 6.8);
    const slotR_x1 = Math.min(cx1 - botBossW - 1.0, safeD1x + 6.8);
    tie.slotL = { x0: slotL_x0, x1: slotL_x1 };
    tie.slotR = { x0: slotR_x0, x1: slotR_x1 };

    const tieSlotZ0 = zFloor + 0.05; // Strictly INSIDE cavClosed (above zFloor) so zero collinear edge overlap!
    const tieSlotZ1 = zFloor + tie.thickZ + 0.45;
    const tieSlotL = makeRect(slotL_x0, slotL_x1, tieSlotZ0, tieSlotZ1);
    const tieSlotR = makeRect(slotR_x0, slotR_x1, tieSlotZ0, tieSlotZ1);
    const psuDoveHoles = el.psuDovetailBolts.map(b => makeCircle2D(b.x, b.z, m4R, 24));
    const upperEarHole = makeCircle2D(el.joinUpperBoltY.x, el.joinUpperBoltY.z, m4R, 24);

    // Master split coordinates shared across EVERY layer polygon -> ZERO T-junctions!
    const botSplitXs = useRearDovetail
      ? []
      : [safeD0x - dockBoltHW, safeD0x + dockBoltHW, safeD1x - dockBoltHW, safeD1x + dockBoltHW];
    const rightOutSplits = filterSorted([joinZ0, joinZ1, dcWinZ0, dcWinZ1, upEarZ0, upEarZ1], zBot, earBaseZ0, false);
    const leftOutSplitsDesc = filterSorted([swZ0, swZ1], zBot, earBaseZ0, true);
    const cavRightDcSplits = filterSorted([joinZ0, joinZ1, dcWinZ0, dcWinZ1], zBossTop, zSeat - 3.6, false);
    const cavLeftSwSplitsDesc = filterSorted([swZ0, swZ1], zSeat, zCavTop, true);
    const cavAcFloorSplits = useRearDovetail
      ? []
      : filterSorted([safeD0x - dockBoltHW, safeD0x + dockBoltHW], cx0 + botBossW, bX0, false);
    const cavDcFloorSplits = useRearDovetail
      ? []
      : filterSorted([safeD1x - dockBoltHW, safeD1x + dockBoltHW], bX1, cx1 - botBossW, false);

    // Sculpted 45° rain-crown + tapered side-ear upper perimeter (shared 100% identically across all 22a bands!)
    const upperCrownPts = [
      { x: x1, y: earBaseZ0 }, { x: x1 + earW, y: earTipZ0 }, { x: x1 + earW, y: earTipZ1 }, { x: x1, y: earBaseZ1 },
      { x: x1, y: zRoof - cTop }, { x: x1 - cTop, y: zRoof },
      { x: x0 + cTop, y: zRoof }, { x: x0, y: zRoof - cTop },
      { x: x0, y: earBaseZ1 }, { x: x0 - earW, y: earTipZ1 }, { x: x0 - earW, y: earTipZ0 }, { x: x0, y: earBaseZ0 }
    ];

    // Helper: Outer perimeter polygon with exact shared split vertices (and optional front-right firewall ear)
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
      const leftPts = leftOutSplitsDesc.map(lz => ({ x: x0, y: lz }));
      return ensureCCW2D([...botEdge, ...rightPts, ...upperCrownPts, ...leftPts]);
    };

    // Helper: Closed unified interior cavity polygon with exact shared split vertices on every inner wall!
    const cavClosed = ensureCCW2D([
      { x: cx0 + botBossW, y: zFloor },
      ...cavAcFloorSplits.map(vx => ({ x: vx, y: zFloor })),
      { x: bX0,            y: zFloor },
      { x: bX0,            y: zSeat },
      { x: bX1,            y: zSeat },
      { x: bX1,            y: zFloor },
      ...cavDcFloorSplits.map(vx => ({ x: vx, y: zFloor })),
      { x: cx1 - botBossW, y: zFloor },
      { x: cx1 - botBossW, y: zBossTop },
      { x: cx1,            y: zBossTop },
      ...cavRightDcSplits.map(vz => ({ x: cx1, y: vz })),
      { x: cx1,            y: zSeat - 3.6 },
      { x: cx1 - shelfW,   y: zSeat - 3.6 },
      { x: cx1 - shelfW,   y: zSeat },
      { x: cx1,            y: zSeat },
      { x: cx1,            y: zCavTop },
      { x: cx0,            y: zCavTop },
      ...cavLeftSwSplitsDesc.map(vz => ({ x: cx0, y: vz })),
      { x: cx0,            y: zSeat },
      { x: cx0 + shelfW,   y: zSeat },
      { x: cx0 + shelfW,   y: zSeat - 3.6 },
      { x: cx0,            y: zSeat - 3.6 },
      { x: cx0,            y: zBossTop },
      { x: cx0 + botBossW, y: zBossTop }
    ]);

    // Helper: Single-loop outer polygon when right wall is breached across [rz0 .. rz1] into unified cavity
    // (preserving EVERY exact split vertex everywhere else -> ZERO T-junctions!)
    const makeRightBreached = (rz0, rz1) => {
      const botEdge = makeBottomDovetailEdge(x0, x1, zBot, psuFeetGrooves, botSplitXs);
      const rightBelow = rightOutSplits.filter(z => z < rz0 - 1e-3).map(z => ({ x: x1, y: z }));
      const rightAbove = rightOutSplits.filter(z => z > rz1 + 1e-3).map(z => ({ x: x1, y: z }));
      const cavRightBelowDesc = cavRightDcSplits.filter(z => z < rz0 - 1e-3).reverse().map(z => ({ x: cx1, y: z }));
      const cavRightAboveDesc = cavRightDcSplits.filter(z => z > rz1 + 1e-3).reverse().map(z => ({ x: cx1, y: z }));
      const cavLeftSwAsc = [...cavLeftSwSplitsDesc].reverse().map(z => ({ x: cx0, y: z }));

      const cavCW = [
        { x: cx1, y: rz0 },
        ...cavRightBelowDesc,
        { x: cx1, y: zBossTop },
        { x: cx1 - botBossW, y: zBossTop },
        { x: cx1 - botBossW, y: zFloor },
        ...[...cavDcFloorSplits].reverse().map(vx => ({ x: vx, y: zFloor })),
        { x: bX1, y: zFloor },
        { x: bX1, y: zSeat },
        { x: bX0, y: zSeat },
        { x: bX0, y: zFloor },
        ...[...cavAcFloorSplits].reverse().map(vx => ({ x: vx, y: zFloor })),
        { x: cx0 + botBossW, y: zFloor },
        { x: cx0 + botBossW, y: zBossTop },
        { x: cx0, y: zBossTop },
        { x: cx0, y: zSeat - 3.6 },
        { x: cx0 + shelfW, y: zSeat - 3.6 },
        { x: cx0 + shelfW, y: zSeat },
        { x: cx0, y: zSeat },
        ...cavLeftSwAsc,
        { x: cx0, y: zCavTop },
        { x: cx1, y: zCavTop },
        { x: cx1, y: zSeat },
        { x: cx1 - shelfW, y: zSeat },
        { x: cx1 - shelfW, y: zSeat - 3.6 },
        { x: cx1, y: zSeat - 3.6 },
        ...cavRightAboveDesc,
        { x: cx1, y: rz1 }
      ];

      return ensureCCW2D([
        ...botEdge,
        ...rightBelow,
        { x: x1, y: rz0 },
        ...cavCW,
        { x: x1, y: rz1 },
        ...rightAbove,
        ...upperCrownPts,
        ...leftOutSplitsDesc.map(lz => ({ x: x0, y: lz }))
      ]);
    };

    // Helper: Single-loop outer polygon when left wall is breached across [swZ0 .. swZ1] into unified cavity
    const makeLeftBreached = () => {
      const botEdge = makeBottomDovetailEdge(x0, x1, zBot, psuFeetGrooves, botSplitXs);
      const cavRightDcDesc = [...cavRightDcSplits].reverse().map(z => ({ x: cx1, y: z }));
      const cavCW = [
        { x: cx0, y: swZ1 },
        { x: cx0, y: zCavTop },
        { x: cx1, y: zCavTop },
        { x: cx1, y: zSeat },
        { x: cx1 - shelfW, y: zSeat },
        { x: cx1 - shelfW, y: zSeat - 3.6 },
        { x: cx1, y: zSeat - 3.6 },
        ...cavRightDcDesc,
        { x: cx1, y: zBossTop },
        { x: cx1 - botBossW, y: zBossTop },
        { x: cx1 - botBossW, y: zFloor },
        ...[...cavDcFloorSplits].reverse().map(vx => ({ x: vx, y: zFloor })),
        { x: bX1, y: zFloor },
        { x: bX1, y: zSeat },
        { x: bX0, y: zSeat },
        { x: bX0, y: zFloor },
        ...[...cavAcFloorSplits].reverse().map(vx => ({ x: vx, y: zFloor })),
        { x: cx0 + botBossW, y: zFloor },
        { x: cx0 + botBossW, y: zBossTop },
        { x: cx0, y: zBossTop },
        { x: cx0, y: zSeat - 3.6 },
        { x: cx0 + shelfW, y: zSeat - 3.6 },
        { x: cx0 + shelfW, y: zSeat },
        { x: cx0, y: zSeat },
        { x: cx0, y: swZ0 }
      ];
      return ensureCCW2D([
        ...botEdge,
        ...rightOutSplits.map(rz => ({ x: x1, y: rz })),
        ...upperCrownPts,
        { x: x0, y: swZ1 },
        ...cavCW,
        { x: x0, y: swZ0 }
      ]);
    };

    // Helper: 2-piece bottom floor bolt-slot breach [wDk_0 .. wDk_1] (used only in legacy non-dovetail mode!)
    const leftGroovesOnly = psuFeetGrooves.filter(g => g.cx + g.topHW < safeD0x - dockBoltHW);
    const rightGroovesOnly = psuFeetGrooves.filter(g => g.cx - g.topHW > safeD1x + dockBoltHW);
    const cavLeftSwAsc = [...cavLeftSwSplitsDesc].reverse().map(z => ({ x: cx0, y: z }));
    const cavRightDcDesc = [...cavRightDcSplits].reverse().map(z => ({ x: cx1, y: z }));

    const floorMainBreached = ensureCCW2D([
      ...makeBottomDovetailEdge(x0, safeD0x - dockBoltHW, zBot, leftGroovesOnly, []),
      { x: safeD0x - dockBoltHW, y: zFloor },
      { x: cx0 + botBossW,       y: zFloor },
      { x: cx0 + botBossW,       y: zBossTop },
      { x: cx0,                  y: zBossTop },
      { x: cx0,                  y: zSeat - 3.6 },
      { x: cx0 + shelfW,         y: zSeat - 3.6 },
      { x: cx0 + shelfW,         y: zSeat },
      { x: cx0,                  y: zSeat },
      ...cavLeftSwAsc,
      { x: cx0,                  y: zCavTop },
      { x: cx1,                  y: zCavTop },
      { x: cx1,                  y: zSeat },
      { x: cx1 - shelfW,         y: zSeat },
      { x: cx1 - shelfW,         y: zSeat - 3.6 },
      { x: cx1,                  y: zSeat - 3.6 },
      ...cavRightDcDesc,
      { x: cx1,                  y: zBossTop },
      { x: cx1 - botBossW,       y: zBossTop },
      { x: cx1 - botBossW,       y: zFloor },
      { x: safeD1x + dockBoltHW, y: zFloor },
      ...makeBottomDovetailEdge(safeD1x + dockBoltHW, x1, zBot, rightGroovesOnly, []),
      ...rightOutSplits.map(rz => ({ x: x1, y: rz })),
      ...upperCrownPts,
      ...leftOutSplitsDesc.map(lz => ({ x: x0, y: lz }))
    ]);
    const floorCenterIsland = ensureCCW2D([
      { x: safeD0x + dockBoltHW, y: zBot },
      { x: safeD1x - dockBoltHW, y: zBot },
      { x: safeD1x - dockBoltHW, y: zFloor },
      { x: bX1,                  y: zFloor },
      { x: bX1,                  y: zSeat },
      { x: bX0,                  y: zSeat },
      { x: bX0,                  y: zFloor },
      { x: safeD0x + dockBoltHW, y: zFloor }
    ]);

    const outerWithFrontEar = makeOuterClosed(true);
    const outerClosed = makeOuterClosed(false);
    const polyRightBolt = makeRightBreached(joinZ0, joinZ1);
    const polyRightDc = makeRightBreached(dcWinZ0, dcWinZ1);
    const polyLeftSw = makeLeftBreached();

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
    const leftSwCap = makeRect(x0, cx0, swZ0, swZ1);
    const floorSlotL = makeRect(safeD0x - dockBoltHW, safeD0x + dockBoltHW, zBot, zFloor);
    const floorSlotR = makeRect(safeD1x - dockBoltHW, safeD1x + dockBoltHW, zBot, zFloor);
    const frontEarCap = makeRect(x1, upEarX1, upEarZ0, upEarZ1);

    const coverBoltCircles = psu.coverBolts.map(b => makeCircle2D(b.x, b.z, m4R, 22));
    const coverNutHexes = psu.coverBolts.map(b => makeHex2D(b.x, b.z, m4Hex));

    // ---- EMIT 100% WATERTIGHT MANIFOLD Z-STACK FOR 22a_psu_backpack_housing.stl ----
    // Layer 0 [0 .. wallT]: Front firewall (either independent 2× M4 rear dovetail cleat bores OR legacy tie-bracket slots!)
    if (useRearDovetail) {
      mb.addTriangulatedZ(outerClosed, psuDoveHoles, 0, false);
      mb.addWallLoop(outerClosed, 0, wallT, false);
      psuDoveHoles.forEach(h => mb.addWallLoop(h, 0, wallT, true));
      mb.addTriangulatedZ(cavClosed, psuDoveHoles, wallT, true);
    } else {
      mb.addTriangulatedZ(outerWithFrontEar, [tieSlotL, tieSlotR, upperEarHole], 0, false);
      mb.addWallLoop(outerWithFrontEar, 0, wallT, false);
      mb.addWallLoop(tieSlotL, 0, wallT, true);
      mb.addWallLoop(tieSlotR, 0, wallT, true);
      mb.addWallLoop(upperEarHole, 0, wallT, true);
      mb.addTriangulatedZ(frontEarCap, [upperEarHole], wallT, true);
      mb.addTriangulatedZ(cavClosed, [tieSlotL, tieSlotR], wallT, true);
    }

    // Band 1 [wallT .. wB1_0]: Closed walls + unified cavity
    mb.addWallLoop(outerClosed, wallT, wB1_0, false);
    mb.addWallLoop(cavClosed, wallT, wB1_0, true);

    // Band 2 [wB1_0 .. wB1_1]: Right lower join bolt #1 breach
    mb.addTriangulatedZ(rightBoltCap, [], wB1_0, true);
    mb.addWallLoop(polyRightBolt, wB1_0, wB1_1, false);
    mb.addTriangulatedZ(rightBoltCap, [], wB1_1, false);

    // Band 3–5 [wB1_1 .. wDc0]: 100% solid waterproof floor in dovetail mode (legacy floor slots only when rear rail disabled!)
    if (useRearDovetail) {
      mb.addWallLoop(outerClosed, wB1_1, wDc0, false);
      mb.addWallLoop(cavClosed, wB1_1, wDc0, true);
    } else {
      // Band 3 [wB1_1 .. wDk_0]: Closed walls
      mb.addWallLoop(outerClosed, wB1_1, wDk_0, false);
      mb.addWallLoop(cavClosed, wB1_1, wDk_0, true);

      // Band 4 [wDk_0 .. wDk_1]: 2× Floor tie-bracket M4 bolt slots
      mb.addTriangulatedZ(floorSlotL, [], wDk_0, true);
      mb.addTriangulatedZ(floorSlotR, [], wDk_0, true);
      mb.addWallLoop(floorMainBreached, wDk_0, wDk_1, false);
      mb.addWallLoop(floorCenterIsland, wDk_0, wDk_1, false);
      mb.addTriangulatedZ(floorSlotL, [], wDk_1, false);
      mb.addTriangulatedZ(floorSlotR, [], wDk_1, false);

      // Band 5 [wDk_1 .. wDc0]: Closed walls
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

    // Band 9 [wB2_1 .. wSw0]: Closed walls
    mb.addWallLoop(outerClosed, wB2_1, wSw0, false);
    mb.addWallLoop(cavClosed, wB2_1, wSw0, true);

    // Band 10 [wSw0 .. wCoverBoltStart]: Left 110V selector switch window opens (open to rear rim -> ZERO bridges!)
    mb.addTriangulatedZ(leftSwCap, [], wSw0, true);
    mb.addWallLoop(polyLeftSw, wSw0, wCoverBoltStart, false);

    // Band 11 [wCoverBoltStart .. wCoverNutEnd]: 6× Captive M4 hex-nut pockets for rear service cover!
    coverNutHexes.forEach(hx => mb.addTriangulatedZ(hx, [], wCoverBoltStart, true));
    mb.addWallLoop(polyLeftSw, wCoverBoltStart, wCoverNutEnd, false);
    coverNutHexes.forEach(hx => mb.addWallLoop(hx, wCoverBoltStart, wCoverNutEnd, true));

    // Step at wCoverNutEnd: Captive hex pockets step down to laser-round M4 clearance bores!
    coverNutHexes.forEach((hx, i) => mb.addTriangulatedZ(hx, [coverBoltCircles[i]], wCoverNutEnd, false));

    // Band 12 [wCoverNutEnd .. depth]: Final rear cover mating rim + 6× M4 bores
    mb.addWallLoop(polyLeftSw, wCoverNutEnd, depth, false);
    coverBoltCircles.forEach(c => mb.addWallLoop(c, wCoverNutEnd, depth, true));
    mb.addTriangulatedZ(polyLeftSw, coverBoltCircles, depth, true);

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
      ...partFilamentSpec('ABS_BLACK', 'Heat-resistant 95–100°C ABS enclosure housing the 240W switching power supply high & dry behind the ring saw, with unbroken internal AC/DC isolation barrier and zero supports.'),
      cutawayGroup: true,
      assemblyTransform: {
        position: [0, psu.frontOuterY, 0],
        rotation: FRONT_PROFILE_POS
      },
      explodedOffset: [0, 56, 0],
      printOrientationNote: 'ABS — Black (40101). Print flat on its front firewall at Z=0 (4 walls, 25% gyroid, ZERO SUPPORTS!). Houses the Henxlco 24V 10A PSU vertically with solid backplate forward, terminals DOWN over the isolated AC/DC wiring bay, and left-wall 110V selector switch window.'
    }));
  }

  // =========================================================================
  // 2. PRINTABLE: Ventilated Finger-Proof PSU Rear Service Cover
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
    const zRoof = psu.roofOuterZ;
    const coverT = psu.coverT; // 3.4 mm
    const lipH = 2.6;
    const earW = Math.max(psu.earOutX, 10.6);
    const earHalfZ = 7.5;
    const midZ0 = psu.midEarZ - earHalfZ;
    const midZ1 = psu.midEarZ + earHalfZ;
    const earBaseZ0 = midZ0 - 4.0;
    const earTipZ0 = midZ0 + 1.5;
    const earTipZ1 = midZ1 - 1.5;
    const earBaseZ1 = midZ1 + 4.0;
    const cTop = 5.5;

    const outerCover = ensureCCW2D([
      { x: x0, y: zBot },
      { x: x1, y: zBot },
      { x: x1, y: earBaseZ0 }, { x: x1 + earW, y: earTipZ0 }, { x: x1 + earW, y: earTipZ1 }, { x: x1, y: earBaseZ1 },
      { x: x1, y: zRoof - cTop }, { x: x1 - cTop, y: zRoof },
      { x: x0 + cTop, y: zRoof }, { x: x0, y: zRoof - cTop },
      { x: x0, y: earBaseZ1 }, { x: x0 - earW, y: earTipZ1 }, { x: x0 - earW, y: earTipZ0 }, { x: x0, y: earBaseZ0 }
    ]);

    const boltHoles = psu.coverBolts.map(b => makeCircle2D(b.x, b.z, m4R, 22));

    // Upper finger-proof convection vent slots (strictly inside lipIn!)
    const lipPad = tol + 0.35;
    const lipOut = makeRect(cx0 + lipPad, cx1 - lipPad, zSeat + 2.0, zCavTop - lipPad);
    const lipIn = makeRect(cx0 + lipPad + 3.0, cx1 - lipPad - 3.0, zSeat + 5.0, zCavTop - lipPad - 3.0);

    const ventSlots = [];
    const ventCols = 8;
    const vMarginX = 9.5;
    const vSpanX = (cx1 - cx0) - 2 * vMarginX;
    const vStepX = vSpanX / Math.max(1, ventCols - 1);
    const vZRows = [
      [zSeat + 12.0, zSeat + 62.0],
      [zSeat + 74.0, zSeat + 124.0],
      [zSeat + 136.0, zCavTop - 12.0]
    ];
    for (let c = 0; c < ventCols; c++) {
      const vx = cx0 + vMarginX + c * vStepX;
      for (const [vz0, vz1] of vZRows) {
        if (vz1 - vz0 >= 14.0) {
          ventSlots.push(makeSlot2D(vx, vz0, vx, vz1, 4.6, 8));
        }
      }
    }

    // Green Power LED sight pinhole right over the PSU's DC-side green LED indicator
    const ledHole = makeCircle2D(cx1 - 9.0, zSeat - 6.0, 2.2, 18);

    // AC Power Entry Cutout (left isolated 110V AC chamber ONLY — strictly clear of bot-left cover bolt!)
    let acCordHole = null;
    const clampBossHoles = [];
    const clampRings = [];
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
        clampRings.push(makeCircle2D(cb.x, cb.z, m4R + 2.4, 22));
      });
    }

    const allThroughHoles = [...boltHoles, ...ventSlots, ledHole, acCordHole, ...clampBossHoles];

    // Guarded engraved exterior safety labels on the solid lower rear panel (w = 0, mirrorX = true!)
    const engraveDepth = 0.65;
    const labelLoops = [];
    const dcLblCand = buildStencilTextLoops('24V DC', psu.dcChamberCenterX - 3.0, zFloor + 18.0, 4.2, 6.2, 1.0, 1.4, 0, true);
    if (textLoopsFitSafely(dcLblCand, outerCover, allThroughHoles, 2.2, 2.2)) {
      labelLoops.push(...dcLblCand);
    }
    if (!el.isIecEntry) {
      // Place '110V' cleanly in the lower-right open AC panel zone strictly clear of coverBolts[0] (-59.8, 18) & acCordHole (-48.35, 32.5)!
      const acLblCand = buildStencilTextLoops('110V', psu.acChamberCenterX + 4.8, zFloor + 8.0, 3.6, 5.2, 0.9, 1.1, 0, true);
      if (textLoopsFitSafely(acLblCand, outerCover, allThroughHoles, 2.2, 2.2)) {
        labelLoops.push(...acLblCand);
      }
    }

    // Layer 0 [0 .. coverT]: Outer face at w = 0 -> through holes + engraved labels
    mb.addTriangulatedZ(outerCover, [...allThroughHoles, ...labelLoops], 0, false);
    addEngravedStencilPockets(mb, labelLoops, 0, engraveDepth, false);
    mb.addWallLoop(outerCover, 0, coverT, false);
    allThroughHoles.forEach(h => mb.addWallLoop(h, 0, coverT, true));

    // Step at coverT: STRICTLY DISJOINT hole sets (ZERO nested holes!):
    //   - outerCover excludes: boltHoles, ledHole, acCordHole, lipOut (which encloses ventSlots!), and clampRings (which enclose clampBossHoles!)
    //   - lipIn excludes ONLY ventSlots!
    mb.addTriangulatedZ(outerCover, [...boltHoles, ledHole, acCordHole, lipOut, ...clampRings], coverT, true);
    mb.addTriangulatedZ(lipIn, ventSlots, coverT, true);

    // Layer 1 [coverT .. coverT + lipH]: Raised perimeter self-centering lip
    mb.addWallLoop(lipOut, coverT, coverT + lipH, false);
    mb.addWallLoop(lipIn, coverT, coverT + lipH, true);
    mb.addTriangulatedZ(lipOut, [lipIn], coverT + lipH, true);

    // Layer 1b [coverT .. coverT + 3.0]: Raised AC cord strain-clamp standoffs (cord-clamp mode only)
    clampRings.forEach((cr, i) => {
      mb.addWallLoop(cr, coverT, coverT + 3.0, false);
      mb.addWallLoop(clampBossHoles[i], coverT, coverT + 3.0, true);
      mb.addTriangulatedZ(cr, [clampBossHoles[i]], coverT + 3.0, true);
    });

    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'psu_rear_service_cover',
      name: el.isIecEntry
        ? 'PSU Ventilated Rear Cover (Switched IEC C14 AC Inlet)'
        : 'PSU Ventilated Rear Cover (3-Prong AC Cord Port & Finger-Proof Shield)',
      category: 'electronics',
      filename: '22b_psu_rear_service_cover.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_BLACK', 'Heat-safe ventilated service panel sealing the 110V AC terminals 100% finger-proof while maximizing passive convection cooling.', { alt: true }),
      opacity: 0.94,
      cutawayGroup: true,
      assemblyTransform: {
        position: [0, psu.coverOuterY, 0],
        rotation: FRONT_PROFILE_NEG
      },
      explodedOffset: [0, 108, 0],
      printOrientationNote: 'ABS — Black (40101). Print flat on its exterior face at Z=0 (4 walls, ZERO SUPPORTS!). Captures the Henxlco PSU securely with its raised locating lip and seals the bottom AC/DC wiring bay.'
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
    const baseT = 3.8;
    const archH = 5.4;
    const cordR = 4.2;
    const totalH = baseT + archH;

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
      ...partFilamentSpec('ABS_GF_RED', 'Zero-creep glass-filled ABS clamps the 3-prong AC cord jacket tightly so pulling the power cord never loads the L/N/GND screw terminals.'),
      assemblyTransform: {
        position: [psu.acCordCenterX, psu.housingRearRimY - 3.0 - totalH, psu.acCordCenterZ],
        rotation: FRONT_PROFILE_POS
      },
      explodedOffset: [0, 88, -14],
      printOrientationNote: 'ABS-GF — Red (41200). Print flat on its solid bridge at Z=0 (5 walls, 100% infill, ZERO SUPPORTS!). Bolts onto the inside of 22b_psu_rear_service_cover.stl with 2× M4×14 bolts.'
    }));
  }

  // =========================================================================
  // 4. PRINTABLE: Independent Rear 45° Female Dovetail PSU Mount Cleat (22d_psu_dovetail_mount.stl)
  //    (Falls back to legacy 22d_dock_base_tie_bracket.stl only if rear dovetail rail is disabled!)
  //    ABS-GF Red — Prints 100% FLAT on its back mounting plate Z=0 (ZERO supports, ZERO bridges!).
  //    Bolts onto 22a's front firewall (2× M4×12 w/ flush recessed hex pockets) and slides straight DOWN
  //    onto Station 3 (the elongated 50 mm rear back-wall 45° dovetail rail on 01_water_sump_base.stl)!
  // =========================================================================
  if (kin.rearAccessoryRail && kin.rearAccessoryRail.enabled && el.psuDovetailBolts?.length >= 2) {
    const br = kin.rearAccessoryRail;
    const mb = new ManifoldMeshBuilder();
    const xHead0 = br.centerX - (br.headHalfX + tol);
    const xHead1 = br.centerX + (br.headHalfX + tol);
    const xNeck0 = br.centerX - (br.neckHalfX + tol);
    const xNeck1 = br.centerX + (br.neckHalfX + tol);
    const minBoltX = Math.min(...el.psuDovetailBolts.map(b => b.x));
    const maxBoltX = Math.max(...el.psuDovetailBolts.map(b => b.x));
    const xBody0 = Math.min(xHead0 - 4.8, minBoltX - 6.8);
    const xBody1 = Math.max(xHead1 + 4.8, maxBoltX + 6.8);
    const zBot = br.zRailBot;
    const zSlotTop = br.zRailTop + tol;
    const zTop = br.zRailTop + 4.0; // Solid 4.0 mm top gravity stop roof!
    const cTopD = 3.5;              // Crisp 45° top corner chamfers matching 22a/22b!

    const wSlotFloor = Math.max(3.0, psu.frontOuterY - (br.wallY + br.depth + tol));
    const wTotal = psu.frontOuterY - (br.wallY + 0.25); // wTotal - wSlotFloor = exact 5.50 mm 45° rise!
    // Seat M4×12 bolt heads at exact wHexStart ≈ 4.6 mm so 4.6 + 3.6 (22a wall) + 3.2 (M4 nut) = 11.4 mm
    // (0.6 mm crisp nut thread engagement, >= 1.0 mm clear of PSU backplate, AND >= 2.0 mm sub-flush inside 22d!)
    let wHexStart = Math.max(3.6, Math.min(wTotal - 3.4, 4.6));
    if (Math.abs(wHexStart - wSlotFloor) < 0.35) {
      wHexStart = (wSlotFloor + 0.4 <= Math.min(wTotal - 3.4, 5.0)) ? (wSlotFloor + 0.4) : (wSlotFloor - 0.4);
    }
    el.psuDovetailHexW = wHexStart;

    // Exact matching outer vertices across backPlate & makeRearDoveU -> ZERO T-junctions!
    const backPlate = ensureCCW2D([
      { x: xBody0,        y: zBot },
      { x: xHead0,        y: zBot },
      { x: xHead1,        y: zBot },
      { x: xBody1,        y: zBot },
      { x: xBody1,        y: zTop - cTopD },
      { x: xBody1 - cTopD, y: zTop },
      { x: xBody0 + cTopD, y: zTop },
      { x: xBody0,        y: zTop - cTopD }
    ]);
    const slotFloorRect = makeRect(xHead0, xHead1, zBot, zSlotTop);
    const makeRearDoveU = (s0, s1) => ensureCCW2D([
      { x: xBody0,        y: zBot },
      { x: s0,            y: zBot },
      { x: s0,            y: zSlotTop },
      { x: s1,            y: zSlotTop },
      { x: s1,            y: zBot },
      { x: xBody1,        y: zBot },
      { x: xBody1,        y: zTop - cTopD },
      { x: xBody1 - cTopD, y: zTop },
      { x: xBody0 + cTopD, y: zTop },
      { x: xBody0,        y: zTop - cTopD }
    ]);
    const uWide = makeRearDoveU(xHead0, xHead1);
    const uNarrow = makeRearDoveU(xNeck0, xNeck1);

    const boltHoles = el.psuDovetailBolts.map(b => makeCircle2D(b.x, b.z, m4R, 24));
    const boltHexes = el.psuDovetailBolts.map(b => makeHex2D(b.x, b.z, m4Hex));

    if (wHexStart < wSlotFloor) {
      // Layer 0 [0 .. wHexStart]: Solid back mounting plate + laser-round M4 bores
      mb.addTriangulatedZ(backPlate, boltHoles, 0, false);
      mb.addWallLoop(backPlate, 0, wHexStart, false);
      boltHoles.forEach(h => mb.addWallLoop(h, 0, wHexStart, true));
      // Step at wHexStart: M4 bores widen UPWARD into sub-flush hex-head pockets (0° overhang!)
      boltHexes.forEach((hx, i) => mb.addTriangulatedZ(hx, [boltHoles[i]], wHexStart, true));

      // Layer 1 [wHexStart .. wSlotFloor]: Back plate + hex pockets
      mb.addWallLoop(backPlate, wHexStart, wSlotFloor, false);
      boltHexes.forEach(hx => mb.addWallLoop(hx, wHexStart, wSlotFloor, true));
      // Step at wSlotFloor: female dovetail floor opens UPWARD (+w -> 0° overhang!)
      mb.addTriangulatedZ(slotFloorRect, [], wSlotFloor, true);

      // Layer 2 [wSlotFloor .. wTotal]: Full 45° female dovetail loft + flush hex pockets + front face cap!
      addLoftWallLoop(mb, uWide, uNarrow, wSlotFloor, wTotal, false);
      boltHexes.forEach(hx => mb.addWallLoop(hx, wSlotFloor, wTotal, true));
      mb.addTriangulatedZ(uNarrow, boltHexes, wTotal, true);
    } else {
      const uHex = makeRearDoveU(
        xHead0 + ((wHexStart - wSlotFloor) / (wTotal - wSlotFloor)) * (xNeck0 - xHead0),
        xHead1 + ((wHexStart - wSlotFloor) / (wTotal - wSlotFloor)) * (xNeck1 - xHead1)
      );
      // Layer 0 [0 .. wSlotFloor]: Solid back mounting plate flat on Z_print = 0 with laser-round M4 bores!
      mb.addTriangulatedZ(backPlate, boltHoles, 0, false);
      mb.addWallLoop(backPlate, 0, wSlotFloor, false);
      boltHoles.forEach(h => mb.addWallLoop(h, 0, wSlotFloor, true));
      // Step at wSlotFloor: female dovetail floor opens UPWARD (+w -> 0° overhang!)
      mb.addTriangulatedZ(slotFloorRect, [], wSlotFloor, true);

      // Layer 1 [wSlotFloor .. wHexStart]: Lower 45° female dovetail loft + M4 shank bores
      addLoftWallLoop(mb, uWide, uHex, wSlotFloor, wHexStart, false);
      boltHoles.forEach(h => mb.addWallLoop(h, wSlotFloor, wHexStart, true));
      // Step at wHexStart: M4 bores widen UPWARD into sub-flush hex-head pockets (0° overhang!)
      boltHexes.forEach((hx, i) => mb.addTriangulatedZ(hx, [boltHoles[i]], wHexStart, true));

      // Layer 2 [wHexStart .. wTotal]: Upper 45° female dovetail loft + flush hex pockets + front face cap!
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
      ...partFilamentSpec('ABS_GF_RED', 'Ultra-stiff glass-filled ABS universal female 45° dovetail cleat bolting onto 22a (4-bolt moment lock!) and sliding tool-free straight DOWN onto the elongated rear dovetail rail on 01_water_sump_base.stl!'),
      assemblyTransform: {
        position: [0, psu.frontOuterY, 0],
        rotation: FRONT_PROFILE_NEG
      },
      explodedOffset: [0, 32, 18],
      printOrientationNote: `ABS-GF — Red (41200). Print dead-flat on its back plate at Z=0 (5 walls, 40% gyroid, ZERO supports & ZERO bridges!). Drop ${el.psuDovetailBolts.length}× M4×12 bolts into the recessed hex pockets, bolt flat to 22a's front firewall, and slide the PSU backpack straight DOWN onto the rear rail.`
    }));
  } else {
    const mb = new ManifoldMeshBuilder();
    const tZ = tie.thickZ; // 6.0 mm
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
      { x: armL_x0, y: yFront },
      { x: armL_x1, y: yFront },
      { x: armL_x1, y: yNotch },
      { x: armR_x0, y: yNotch },
      { x: armR_x0, y: yFront },
      { x: armR_x1, y: yFront },
      { x: armR_x1, y: yBeamRear },
      { x: tR1,     y: yBeamRear },
      { x: tR1,     y: yRear },
      { x: tR0,     y: yRear },
      { x: tR0,     y: yBeamRear },
      { x: tL1,     y: yBeamRear },
      { x: tL1,     y: yRear },
      { x: tL0,     y: yRear },
      { x: tL0,     y: yBeamRear },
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
      ...partFilamentSpec('ABS_GF_RED', 'Ultra-stiff glass-filled ABS structural tie-bar clamping the electronics dock onto 01_water_sump_base\'s 2 existing rear foot bores while preserving 22a\'s unbroken AC/DC barrier!'),
      assemblyTransform: {
        position: [0, 0, psu.chamberFloorZ],
        rotation: [0, 0, 0]
      },
      explodedOffset: [0, 26, -24],
      printOrientationNote: 'ABS-GF — Red (41200). Print dead-flat on Z=0 (5 walls, 40% gyroid, ZERO SUPPORTS!). Insert 2× M4×20 bolts UP from underneath the sump rear foot bores (nuts on top) and 2× M4×16 bolts DOWN through the twin rear tongues inside 22a.'
    }));
  }

  // =========================================================================
  // 5. PRINTABLE: Right-Side Ergonomic Dry PWM Control Pod
  //    (23a_pwm_control_pod.stl — ABS Black, prints FLAT on inner left wall X = +49.5!)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const wT = pwm.wallT; // 3.2 mm
    const depth = pwm.cavMaxX - pwm.innerWallX; // 40.0 mm
    const y0 = pwm.frontNoseY;
    const ySlopeTop = pwm.slopeTopY;
    const zSlopeBot = pwm.slopeBotZ;
    const zFloor = pwm.wireFloorZ; // 10.5 mm
    const zSeat = pwm.seatZ;
    const zCavTop = pwm.cavTopZ;
    const zRoof = pwm.roofTopZ;
    const yCav0 = pwm.cavMinY;
    const yCav1 = pwm.cavMaxY;
    const yStep = psu.frontOuterY;
    const yLap1 = pwm.lapMaxY;
    const zLapTop = pwm.lapTopZ;
    const visorOut = 5.4; // Crisp drip brow strictly clearing 23c faceplate & upper M4 bolt head!
    const cRearTop = 3.5; // Crisp 45° rear-top chamfer (matching 23b!)
    const cLapTop = 3.5;  // Crisp 45° rear-lap top chamfer (matching 23b!)
    const useRearDovetail = Boolean(kin.rearAccessoryRail && kin.rearAccessoryRail.enabled);

    const pwmFeetGrooves = el.dockFeet
      .filter(f => f.axis === 'x')
      .map(f => ({ cx: f.y, mouthHW: dtMouthHW, topHW: dtTopHW, depth: dtDepth }));

    const b0 = pwm.coverBolts[0];
    const b1 = pwm.coverBolts[1];
    const b2 = pwm.coverBolts[2];
    const bossR = 5.2;

    const invS2 = Math.SQRT1_2;
    const fpTabThick = 4.6; // Exact 4.6 mm angled mounting lip -> 3.8 mm faceplate + 4.6 mm lip + 3.2 mm nut = 11.6 mm (exact M4×12!)
    const fpPlateT = 3.8;
    pwm.faceplateThick = fpPlateT;
    pwm.faceplateTabThick = fpTabThick;

    const fc = pwm.fuseCaddy;
    const frontBossY1 = b0.y + bossR + 1.0;
    const frontBossZ1 = b0.z + bossR + 1.0;
    const frontUpperBossY1 = b1.y + bossR + 0.8;
    const frontUpperBossZ0 = b1.z - bossR - 0.8;
    const frontUpperBossZ1 = Math.min(zSlopeBot - 6.6, b1.z + bossR + 0.8);
    const rearBossY0 = b2.y - bossR - 1.0;
    const rearBossY1 = Math.min(yStep - 0.5, b2.y + bossR + 1.0);
    const rearBossZ1 = b2.z + bossR + 1.0;

    // Real 36 mm inline 30A blade fuse holder cradle (strictly clear of front/rear cover bosses & 23d dovetail bolts!)
    const fHalfSpan = fc.bodyLen * 0.5 + 0.5; // 18.5 mm -> 37.0 mm clear cradle width for real 36 mm fuse body!
    const safeFuseCenter = Math.max(frontBossY1 + fHalfSpan + 4.5, Math.min(rearBossY0 - fHalfSpan - 4.5, fc.yCenter));
    fc.yCenter = safeFuseCenter;
    const fY0 = safeFuseCenter - fHalfSpan;
    const fY1 = safeFuseCenter + fHalfSpan;
    const fH = 11.0;

    const shelfStartY = yCav0 + 44.0;
    const shelfT = 3.6;

    const rearWallX = yCav1 + 0.2;
    const rearGalleryY = yStep - 3.6;
    const motWireHoleY = Math.min(rearGalleryY - 4.6, Math.max(rearWallX + 4.8, 0.5 * (rearWallX + rearGalleryY)));
    const motWireHoleZ = Math.min(el.joinUpperBoltY.z - 14.0, zSeat + 24.0);
    const motWireR = Math.min(3.8, Math.max(2.6, 0.5 * (rearGalleryY - rearWallX) - 0.8));
    const mgZ0 = motWireHoleZ - (motWireR + 1.5);
    const mgZ1 = motWireHoleZ + (motWireR + 1.5);

    const rearLapInY = yLap1 - 4.0;
    const rearLapTopInZ = zLapTop - 4.0;

    // Guarantee joinLowerBoltsX & dcTunnelHole sit 100% strictly inside the open rear lap chamber [rearWallX .. rearLapInY] × [zFloor .. rearLapTopInZ]!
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

    // Exact shared split vertices along 45° slope (true through-slots into open cavity -> ZERO nut/visor collisions & ZERO T-junctions!)
    const fpBHW = 2.3;
    const ujZ0 = el.joinUpperBoltY.z - 2.3;
    const ujZ1 = el.joinUpperBoltY.z + 2.3;

    const slopePtAt = (s) => ({ x: y0 + s * invS2, y: zSlopeBot + s * invS2 });
    const innerPtAt = (s) => ({ x: y0 + (s + fpTabThick) * invS2, y: zSlopeBot + (s - fpTabThick) * invS2 });
    const sTotal = (ySlopeTop - 3.6 - y0) * invS2 + (zRoof - 3.6 - zSlopeBot) * invS2;

    // Bound faceplate top strictly below drip visor underside (zRoof - 4.4) AND strictly forward of visor tip!
    const sBotPlate = 0.6;
    const sTopPlate = Math.min(sTotal - 3.6, (pwm.slopeSpan - 4.5) * Math.SQRT2 - fpPlateT);
    const plateL = Math.max(46.0, sTopPlate - sBotPlate);
    const sMid = 0.5 * (sBotPlate + sTopPlate);
    const bS = Math.min(22.0, plateL * 0.5 - 5.2);
    const sFb0 = sMid - bS;
    const sFb1 = sMid + bS;
    const sOpen0 = sFb0 + 4.0;
    const sOpen1 = sFb1 - 4.0;
    const sBotInner = Math.max(0.8, sFb0 - 4.6);
    const sTopInner = Math.min(sTotal - 2.0, sFb1 + 4.6);

    const pFb0 = slopePtAt(sFb0);
    const pFb1 = slopePtAt(sFb1);
    pwm.faceplateBolts[0] = { y: pFb0.x, z: pFb0.y, s: -bS };
    pwm.faceplateBolts[1] = { y: pFb1.x, z: pFb1.y, s: +bS };
    const pMid = slopePtAt(sMid);
    pwm.dialCenterY = pMid.x;
    pwm.dialCenterZ = pMid.y;
    pwm.faceplateBoltOffsetS = bS;
    pwm.faceplateL = plateL;

    const fpOpenBotPt = slopePtAt(sOpen0);
    const fpOpenTopPt = slopePtAt(sOpen1);
    const inBotPt = innerPtAt(sOpen0);
    const inTopPt = innerPtAt(sOpen1);
    const inBotCornerPt = innerPtAt(sBotInner);
    const inTopCornerPt = innerPtAt(sTopInner);

    const sFb0Lo = Math.max(sBotInner + 0.6, sFb0 - fpBHW);
    const sFb0Hi = Math.min(sOpen0 - 0.6, sFb0 + fpBHW);
    const sFb1Lo = Math.max(sOpen1 + 0.6, sFb1 - fpBHW);
    const sFb1Hi = Math.min(sTopInner - 0.6, sFb1 + fpBHW);

    const p1Hi = slopePtAt(sFb1Hi);
    const p1Lo = slopePtAt(sFb1Lo);
    const p0Hi = slopePtAt(sFb0Hi);
    const p0Lo = slopePtAt(sFb0Lo);
    const in1Hi = innerPtAt(sFb1Hi);
    const in1Lo = innerPtAt(sFb1Lo);
    const in0Hi = innerPtAt(sFb0Hi);
    const in0Lo = innerPtAt(sFb0Lo);

    const rearOuterPts = (breachUpperJoin) => {
      const upper = useRearDovetail
        ? [{ x: yStep, y: zRoof - cRearTop }, { x: yStep - cRearTop, y: zRoof }]
        : (breachUpperJoin
            ? [
                { x: yStep,           y: ujZ0 },
                { x: rearWallX + 1.8, y: ujZ0 },
                { x: rearWallX + 1.8, y: ujZ1 },
                { x: yStep,           y: ujZ1 },
                { x: yStep,           y: zRoof - cRearTop },
                { x: yStep - cRearTop, y: zRoof }
              ]
            : [
                { x: yStep, y: ujZ0 },
                { x: yStep, y: ujZ1 },
                { x: yStep, y: zRoof - cRearTop },
                { x: yStep - cRearTop, y: zRoof }
              ]);
      return [
        { x: yLap1, y: zLapTop - cLapTop },
        { x: yLap1 - cLapTop, y: zLapTop },
        { x: yStep, y: zLapTop },
        ...upper
      ];
    };

    // Layer 0 outer profile (exact matching split vertices along 45° slope, rear lap & top corners!)
    const outerSideClosed = ensureCCW2D([
      ...makeBottomDovetailEdge(y0, yLap1, 0.0, pwmFeetGrooves),
      ...rearOuterPts(false),
      { x: ySlopeTop - visorOut, y: zRoof },
      { x: ySlopeTop - visorOut, y: zRoof - 3.6 },
      { x: ySlopeTop - 3.6, y: zRoof - 3.6 },
      p1Hi, p1Lo, fpOpenTopPt, fpOpenBotPt, p0Hi, p0Lo,
      { x: y0, y: zSlopeBot }
    ]);

    const sharedInnerCavPts = [
      inTopCornerPt,
      { x: yCav0,        y: zCavTop },
      { x: rearWallX,    y: zCavTop },
      { x: rearWallX,    y: mgZ1 },
      { x: rearGalleryY, y: mgZ1 },
      { x: rearGalleryY, y: mgZ0 },
      { x: rearWallX,    y: mgZ0 },
      { x: rearWallX,    y: zSeat },
      { x: shelfStartY,  y: zSeat },
      { x: shelfStartY,  y: zSeat - shelfT },
      { x: rearWallX,    y: zSeat - shelfT },
      { x: rearWallX,    y: rearLapTopInZ },
      { x: rearLapInY,   y: rearLapTopInZ },
      { x: rearLapInY,   y: zFloor },
      { x: rearBossY1,   y: zFloor },
      { x: rearBossY1,   y: rearBossZ1 },
      { x: rearBossY0,   y: rearBossZ1 },
      { x: rearBossY0,   y: zFloor },
      { x: fY1 + 2.6,    y: zFloor },
      { x: fY1 + 2.6,    y: zFloor + fH },
      { x: fY1,          y: zFloor + fH },
      { x: fY1,          y: zFloor + 2.4 },
      { x: fY0,          y: zFloor + 2.4 },
      { x: fY0,          y: zFloor + fH },
      { x: fY0 - 2.6,    y: zFloor + fH },
      { x: fY0 - 2.6,    y: zFloor },
      { x: frontBossY1,      y: zFloor },
      { x: frontBossY1,      y: frontBossZ1 },
      { x: y0 + 4.2,         y: frontBossZ1 },
      { x: y0 + 4.2,         y: frontUpperBossZ0 },
      { x: frontUpperBossY1, y: frontUpperBossZ0 },
      { x: frontUpperBossY1, y: frontUpperBossZ1 },
      { x: y0 + 4.2,         y: frontUpperBossZ1 },
      inBotCornerPt
    ];

    const makePodLayerPoly = ({ breachUpperJoin = false, breachFpBolts = false }) => {
      const botEdge = makeBottomDovetailEdge(y0, yLap1, 0.0, pwmFeetGrooves);
      if (breachFpBolts) {
        return ensureCCW2D([
          ...botEdge,
          ...rearOuterPts(breachUpperJoin),
          { x: ySlopeTop - visorOut, y: zRoof },
          { x: ySlopeTop - visorOut, y: zRoof - 3.6 },
          { x: ySlopeTop - 3.6, y: zRoof - 3.6 },
          p1Hi,
          in1Hi,
          ...sharedInnerCavPts,
          in0Lo,
          p0Lo,
          { x: y0, y: zSlopeBot }
        ]);
      }
      return ensureCCW2D([
        ...botEdge,
        ...rearOuterPts(breachUpperJoin),
        { x: ySlopeTop - visorOut, y: zRoof },
        { x: ySlopeTop - visorOut, y: zRoof - 3.6 },
        { x: ySlopeTop - 3.6, y: zRoof - 3.6 },
        p1Hi, p1Lo, fpOpenTopPt,
        inTopPt, in1Lo, in1Hi,
        ...sharedInnerCavPts,
        in0Lo, in0Hi, inBotPt,
        fpOpenBotPt, p0Hi, p0Lo,
        { x: y0, y: zSlopeBot }
      ]);
    };

    const podBase = makePodLayerPoly({});
    const podUpJoin = makePodLayerPoly({ breachUpperJoin: true });
    const podFpBoltsMain = makePodLayerPoly({ breachFpBolts: true });
    const topLipIsland = ensureCCW2D([p1Lo, fpOpenTopPt, inTopPt, in1Lo]);
    const botLipIsland = ensureCCW2D([fpOpenBotPt, p0Hi, in0Hi, inBotPt]);

    const podOpenAreaCCW = ensureCCW2D([
      fpOpenBotPt,
      inBotPt,
      in0Hi,
      in0Lo,
      ...[...sharedInnerCavPts].reverse(),
      in1Hi,
      in1Lo,
      inTopPt,
      fpOpenTopPt
    ]);

    const upJoinCap = makeRect(rearWallX + 1.8, yStep, ujZ0, ujZ1);
    const fpSlotCap0 = ensureCCW2D([p0Lo, p0Hi, in0Hi, in0Lo]);
    const fpSlotCap1 = ensureCCW2D([p1Lo, p1Hi, in1Hi, in1Lo]);

    const wUpJoin0 = (el.joinUpperBoltY.x - pwm.innerWallX) - 2.3;
    const wUpJoin1 = wUpJoin0 + 4.6;
    const wFpBolt0 = (pwm.midX - pwm.innerWallX) - 2.3;
    const wFpBolt1 = wFpBolt0 + 4.6;
    const wCovStart = depth - 10.0;
    const wCovNutEnd = depth - 4.0;
    const pwmBoltCircles = pwm.coverBolts.map(b => makeCircle2D(b.y, b.z, m4R, 22));
    const pwmNutHexes = pwm.coverBolts.map(b => makeHex2D(b.y, b.z, m4Hex));

    // Independent Rear-Right 45° Dovetail Mount Bores on 23a's flat inner left wall (strictly inside open front-lower dry bay & 23d slotFloor!)
    const rsr = kin.rearSideAccessoryRail;
    const usePwmDovetail = Boolean(rsr && rsr.enabled);
    const rsrHead0 = usePwmDovetail ? (rsr.centerY - (rsr.headHalfY + tol)) : 0;
    const rsrHead1 = usePwmDovetail ? (rsr.centerY + (rsr.headHalfY + tol)) : 0;
    const pwmDoveBoltZ = usePwmDovetail
      ? Math.min(rsr.zRailTop - 5.2, Math.max(rsr.zRailBot + 5.2, frontBossZ1 + 5.0, zFloor + fH + 5.5))
      : 34.0;
    const pwmDoveBoltY0 = usePwmDovetail
      ? Math.max(frontBossY1 + m4R + 2.2, rsrHead0 + 4.8, rsr.centerY - 12.0)
      : 0;
    const pwmDoveBoltY1 = usePwmDovetail
      ? Math.min(yCav0 - m4R - 2.2, fY0 - 2.6 - m4R - 2.0, rsrHead1 - 4.8, rsr.centerY + 12.5)
      : 0;
    const pwmDoveValid = usePwmDovetail && (pwmDoveBoltY1 - pwmDoveBoltY0 >= 10.0) && (pwmDoveBoltZ < inBotPt.y - 3.5);
    el.pwmDovetailBolts = pwmDoveValid
      ? [{ y: pwmDoveBoltY0, z: pwmDoveBoltZ }, { y: pwmDoveBoltY1, z: pwmDoveBoltZ }]
      : [];
    const pwmDoveHoles = el.pwmDovetailBolts.map(b => makeCircle2D(b.y, b.z, m4R, 24));
    const innerWallHoles = [dcTunnelHole, ...joinBoltHoles, motWireHole, ...pwmDoveHoles];

    // ---- EMIT 100% WATERTIGHT MANIFOLD Z-STACK FOR 23a_pwm_control_pod.stl ----
    mb.addTriangulatedZ(outerSideClosed, innerWallHoles, 0, false);
    mb.addWallLoop(outerSideClosed, 0, wT, false);
    innerWallHoles.forEach(h => mb.addWallLoop(h, 0, wT, true));
    mb.addTriangulatedZ(podOpenAreaCCW, innerWallHoles, wT, true);

    if (useRearDovetail) {
      // No legacy upper firewall joiner hole when independent 3-station dovetail rails are active!
      mb.addWallLoop(podBase, wT, wFpBolt0, false);
    } else {
      mb.addWallLoop(podBase, wT, wUpJoin0, false);
      mb.addTriangulatedZ(upJoinCap, [], wUpJoin0, true);
      mb.addWallLoop(podUpJoin, wUpJoin0, wUpJoin1, false);
      mb.addTriangulatedZ(upJoinCap, [], wUpJoin1, false);
      mb.addWallLoop(podBase, wUpJoin1, wFpBolt0, false);
    }

    mb.addTriangulatedZ(fpSlotCap0, [], wFpBolt0, true);
    mb.addTriangulatedZ(fpSlotCap1, [], wFpBolt0, true);
    mb.addWallLoop(podFpBoltsMain, wFpBolt0, wFpBolt1, false);
    mb.addWallLoop(topLipIsland, wFpBolt0, wFpBolt1, false);
    mb.addWallLoop(botLipIsland, wFpBolt0, wFpBolt1, false);
    mb.addTriangulatedZ(fpSlotCap0, [], wFpBolt1, false);
    mb.addTriangulatedZ(fpSlotCap1, [], wFpBolt1, false);

    mb.addWallLoop(podBase, wFpBolt1, wCovStart, false);

    pwmNutHexes.forEach(hx => mb.addTriangulatedZ(hx, [], wCovStart, true));
    mb.addWallLoop(podBase, wCovStart, wCovNutEnd, false);
    pwmNutHexes.forEach(hx => mb.addWallLoop(hx, wCovStart, wCovNutEnd, true));

    pwmNutHexes.forEach((hx, i) => mb.addTriangulatedZ(hx, [pwmBoltCircles[i]], wCovNutEnd, false));

    mb.addWallLoop(podBase, wCovNutEnd, depth, false);
    pwmBoltCircles.forEach(c => mb.addWallLoop(c, wCovNutEnd, depth, true));
    mb.addTriangulatedZ(podBase, pwmBoltCircles, depth, true);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'pwm_control_pod',
      name: 'Right-Side Dry PWM Speed-Control Pod & 30A Fuse Bay (RioRand 30A)',
      category: 'electronics',
      filename: '23a_pwm_control_pod.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_BLACK', 'Heat-resistant dry right-side enclosure tucked strictly inside the 188 mm worktable width, housing the RioRand 30A PWM, snap-in 30A inline fuse caddy, and 45° front speed-control nose.'),
      cutawayGroup: true,
      assemblyTransform: {
        position: [pwm.innerWallX, 0, 0],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [64, 16, 0],
      printOrientationNote: 'ABS — Black (40101). Print flat on its inner left wall at Z=0 (4 walls, 25% gyroid, ZERO SUPPORTS!). Bolts onto 23d_pwm_dovetail_mount.stl (2× M4×12) to slide independently straight DOWN onto Station 2 (the rear-right 45° dovetail rail)!'
    }));

    // =========================================================================
    // 5b. PRINTABLE: Independent Rear-Right 45° Female Dovetail PWM Mount Cleat
    //     (23d_pwm_dovetail_mount.stl — ABS-GF Red, prints FLAT on its mounting face Z=0, ZERO supports!)
    //     Bridges across footR above Z = 25.5 mm so 23a_pwm_control_pod slides independently straight DOWN
    //     onto Station 2 (rear-right universal 45° dovetail rail) with ZERO rear-foot bolts or PSU coupling!
    // =========================================================================
    if (pwmDoveValid) {
      const mbC = new ManifoldMeshBuilder();
      const yHead0 = rsr.centerY - (rsr.headHalfY + tol);
      const yHead1 = rsr.centerY + (rsr.headHalfY + tol);
      const yNeck0 = rsr.centerY - (rsr.neckHalfY + tol);
      const yNeck1 = rsr.centerY + (rsr.neckHalfY + tol);
      const yBody0 = yHead0 - 4.8;
      const yBody1 = yHead1 + 4.8;
      const zBotC = rsr.zRailBot;
      const zSlotTopC = rsr.zRailTop + tol;
      const zTopC = rsr.zRailTop + 4.0; // Solid 4.0 mm top gravity stop roof!

      const wSlotFloor = pwm.innerWallX - (rsr.wallX + rsr.depth + tol); // 8.25 mm solid spacer bridging past footR!
      const wTotal = pwm.innerWallX - (rsr.wallX + 0.25);                // wTotal - wSlotFloor = exact 5.50 mm 45° rise!
      const wHexStart = Math.max(3.6, wSlotFloor - 4.2);                 // Sub-flush hex pockets inside dovetail floor!
      el.pwmDovetailHexW = wHexStart;

      // Include collinear split vertices at (yHead0, zBotC) and (yHead1, zBotC) so layers 0-1 match uWide & slotFloor with ZERO T-junctions!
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
      const bHexes = el.pwmDovetailBolts.map(b => makeHex2D(b.y, b.z, m4Hex));

      // Layer 0 [0 .. wHexStart]: Solid mounting flange flat on Z_print = 0 with 2 laser-round M4 bores
      mbC.addTriangulatedZ(backRect, bCircles, 0, false);
      mbC.addWallLoop(backRect, 0, wHexStart, false);
      bCircles.forEach(h => mbC.addWallLoop(h, 0, wHexStart, true));
      // Step at wHexStart: M4 bores widen UPWARD into sub-flush hex-head pockets (0° overhang!)
      bHexes.forEach((hx, i) => mbC.addTriangulatedZ(hx, [bCircles[i]], wHexStart, true));

      // Layer 1 [wHexStart .. wSlotFloor]: Spacer block + flush hex pockets
      mbC.addWallLoop(backRect, wHexStart, wSlotFloor, false);
      bHexes.forEach(hx => mbC.addWallLoop(hx, wHexStart, wSlotFloor, true));
      // Step at wSlotFloor: female dovetail floor opens UPWARD around hex pockets (0° overhang!)
      mbC.addTriangulatedZ(slotFloor, bHexes, wSlotFloor, true);

      // Layer 2 [wSlotFloor .. wTotal]: Exact 45.0° Female Dovetail Cheeks + Solid 4.0 mm Top Gravity Stop!
      addLoftWallLoop(mbC, uWide, uNarrow, wSlotFloor, wTotal, false);
      mbC.addTriangulatedZ(uNarrow, [], wTotal, true);
      mbC.ensureOutwardWinding();
      // Mirror local X so SIDE_PROFILE_NEG maps (-Y, Z, w) -> (pwm.innerWallX - w, +Y, +Z)!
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
        ...partFilamentSpec('ABS_GF_RED', 'Ultra-stiff glass-filled ABS universal female 45° dovetail cleat bolting onto 23a_pwm_control_pod.stl so the PWM bay slides independently straight DOWN onto Station 2 (rear-right dovetail rail) with zero rear-foot bolts!'),
        assemblyTransform: {
          position: [pwm.innerWallX, 0, 0],
          rotation: SIDE_PROFILE_NEG
        },
        explodedOffset: [42, 16, 18],
        printOrientationNote: 'ABS-GF — Red (41200). Print dead-flat on its back plate at Z=0 (5 walls, 40% gyroid, ZERO supports & ZERO bridges!). Drop 2× M4×12 bolts into the recessed hex pockets, bolt flat to 23a\'s inner left wall, and slide 23a straight DOWN onto the rear-right rail.'
      }));
    }
  }

  // =========================================================================
  // 6. PRINTABLE: Right-Side Ventilated PWM Service Cover
  //    (23b_pwm_side_cover.stl — ABS Black, prints FLAT on outer right face!)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const coverT = pwm.coverT; // 3.2 mm
    const y0 = pwm.frontNoseY;
    const ySlopeTop = pwm.slopeTopY;
    const zSlopeBot = pwm.slopeBotZ;
    const zFloor = pwm.wireFloorZ;
    const zSeat = pwm.seatZ;
    const zCavTop = pwm.cavTopZ;
    const zRoof = pwm.roofTopZ;
    const yCav0 = pwm.cavMinY;
    const yCav1 = pwm.cavMaxY;
    const yStep = psu.frontOuterY;
    const yLap1 = pwm.lapMaxY;
    const zLapTop = pwm.lapTopZ;

    const cRearTop = 3.5;
    const cLapTop = 3.5;

    const outerCover = ensureCCW2D([
      { x: y0,               y: 0.0 },
      { x: yLap1,            y: 0.0 },
      { x: yLap1,            y: zLapTop - cLapTop },
      { x: yLap1 - cLapTop,  y: zLapTop },
      { x: yStep,            y: zLapTop },
      { x: yStep,            y: zRoof - cRearTop },
      { x: yStep - cRearTop, y: zRoof },
      { x: ySlopeTop,        y: zRoof },
      { x: y0,               y: zSlopeBot }
    ]);

    const boltHoles = pwm.coverBolts.map(b => makeCircle2D(b.y, b.z, m4R, 22));

    // 6 sleek angled cooling louvers matching 12_upper_belt_cover's ~16° tilt (masks bright green PCB while keeping rich airflow!)
    const ventSlots = [];
    const nVents = 6;
    const vBotY0 = yCav0 + 28.0;
    const vBotY1 = yCav1 - 5.0;
    const vTiltDy = -10.5;
    const vStep = (vBotY1 - vBotY0) / Math.max(1, nVents - 1);
    for (let i = 0; i < nVents; i++) {
      const vy = vBotY0 + i * vStep;
      ventSlots.push(makeSlot2D(vy, zSeat + 10.0, vy + vTiltDy, zCavTop - 10.0, 3.4, 8));
    }

    // Dedicated fingertip Run / Stop / Brake slide-switch access window right over RioRand's top-front switch corner!
    const switchAccessSlot = makeRoundedRect2D(yCav0 + 6.5, zCavTop - 10.5, 13.0, 17.0, 3.0, 4);
    const allHoles = [...boltHoles, ...ventSlots, switchAccessSlot];

    // Guarded engraved exterior labels (avoiding stencil-text 'R' collinear segment & validating clearance across all presets!)
    const engraveDepth = 0.65;
    const labelLoops = [];
    const topLbl = buildStencilTextLoops('ON/STOP', yCav0 + 44.0, zCavTop - 2.2, 3.2, 4.6, 0.80, 1.0, 0, true);
    if (textLoopsFitSafely(topLbl, outerCover, allHoles, 1.4, 1.4)) {
      labelLoops.push(...topLbl);
    }
    const botLbl = buildStencilTextLoops('30A PWM', 0.5 * (yCav0 + yCav1), zFloor + 12.0, 3.6, 5.4, 0.90, 1.2, 0, true);
    if (textLoopsFitSafely(botLbl, outerCover, allHoles, 1.6, 1.6)) {
      labelLoops.push(...botLbl);
    }

    mb.addTriangulatedZ(outerCover, [...allHoles, ...labelLoops], 0, false);
    addEngravedStencilPockets(mb, labelLoops, 0, engraveDepth, false);
    mb.addWallLoop(outerCover, 0, coverT, false);
    allHoles.forEach(h => mb.addWallLoop(h, 0, coverT, true));
    mb.addTriangulatedZ(outerCover, allHoles, coverT, true);
    mb.ensureOutwardWinding();

    // Mirror X locally so SIDE_PROFILE_NEG maps (-u, v, w) -> (pwm.outerMaxX - w, +u, +v) cleanly!
    mb.transformInPlace((x, y, z) => [-x, y, z]);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'pwm_side_cover',
      name: 'PWM Right Ventilated Side Cover (Run/Stop/Brake Finger Access)',
      category: 'electronics',
      filename: '23b_pwm_side_cover.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_BLACK', 'Heat-safe satin black ventilated side panel clamping the RioRand PWM module inside 23a while giving instant dry-hand access to the Run/Stop/Brake slide switch.', { alt: true }),
      opacity: 0.94,
      cutawayGroup: true,
      assemblyTransform: {
        position: [pwm.outerMaxX, 0, 0],
        rotation: SIDE_PROFILE_NEG
      },
      explodedOffset: [108, 16, 0],
      printOrientationNote: 'ABS — Black (40101). Print flat on its exterior right face at Z=0 (4 walls, ZERO SUPPORTS!). Bolts cleanly onto 23a_pwm_control_pod.stl with 4× M4×12 bolts.'
    }));
  }

  // =========================================================================
  // 7. PRINTABLE: 45° High-Visibility Safety-Yellow Speed Dial Faceplate
  //    (23c_speed_dial_faceplate.stl — PLA Tough+ Yellow, prints FLAT face-UP!)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const plateW = pwm.cavW_X + 3.2; // 40.0 mm wide along X
    const bS = pwm.faceplateBoltOffsetS;
    const plateL = pwm.faceplateL || (bS * 2 + 10.4);
    const plateT = pwm.faceplateThick || 3.8;
    const potHole = makeCircle2D(0, 0, pwm.potHoleR, 32); // Ø7.5 mm for M7×0.75 B100K pot bushing!
    const boltBot = makeCircle2D(0, -bS, m4R, 22);
    const boltTop = makeCircle2D(0, +bS, m4R, 22);

    const outerPlate = makeRoundedRect2D(0, 0, plateW, plateL, 3.0, 4);
    const plateHoles = [potHole, boltBot, boltTop];

    const engraveDepth = 0.65;
    const topLabels = [];
    for (const cand of [
      buildStencilTextLoops('SPEED', 0, +13.6, 3.4, 4.8, 0.85, 1.0, 0, false),
      buildStencilTextLoops('-', -13.5, -10.5, 3.6, 3.6, 1.0, 0.8, 0, false),
      buildStencilTextLoops('+', +13.5, -10.5, 3.8, 4.4, 1.0, 0.8, 0, false)
    ]) {
      if (textLoopsFitSafely(cand, outerPlate, plateHoles, 1.4, 1.4)) {
        topLabels.push(...cand);
      }
    }

    mb.addTriangulatedZ(outerPlate, plateHoles, 0, false);
    mb.addWallLoop(outerPlate, 0, plateT, false);
    plateHoles.forEach(h => mb.addWallLoop(h, 0, plateT, true));
    mb.addTriangulatedZ(outerPlate, [...plateHoles, ...topLabels], plateT, true);
    addEngravedStencilPockets(mb, topLabels, plateT, engraveDepth, true);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'speed_dial_faceplate',
      name: '45° High-Vis Speed Dial Faceplate (RioRand 15 cm Remote Potentiometer)',
      category: 'electronics',
      filename: '23c_speed_dial_faceplate.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('PLA_TOUGH_YELLOW', 'High-visibility safety-yellow angled operator faceplate matching the saw\'s throat insert and tensioner knobs; mounts the RioRand B100K speed dial ergonomically toward the user.'),
      assemblyTransform: {
        position: [pwm.midX, pwm.dialCenterY, pwm.dialCenterZ],
        rotation: [Math.PI * 0.25, 0, 0]
      },
      explodedOffset: [64, -24, 34],
      printOrientationNote: 'PLA Tough+ — Yellow (12401). Print dead-flat on Z=0 with engraved SPEED / - / + markings facing UP (4 walls, ZERO SUPPORTS!). Thread the RioRand B100K potentiometer bushing through the Ø7.5 mm center bore and secure faceplate with 2× M4×12 bolts.'
    }));
  }

  // =========================================================================
  // 8. PRINTABLE: 4× Slide-In 45° Dovetail TPU 95A Anti-Slip Dock Foot Pads
  //    (20b_dock_tpu_foot_1..4.stl — TPU 95A Red, coplanar at Z = -3.0 mm!)
  // =========================================================================
  {
    const padH = el.dockFootPadH; // 3.0 mm
    // Exact 44.6° dovetail flare (dx = 2.29 mm over dz = 2.32 mm -> 100% <= 45° support-free!)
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
  // 8b. PRINTABLE: Tool-Free Slide-Down Vertical 45° Dovetail Modular Control Pod
  //     (24_side_control_pod.stl — ABS Black, prints 100% FLAT on its outer +X faceplate Z=0, ZERO supports!)
  //     Slides straight DOWN onto EITHER of 01_water_sump_base.stl's universal front-right vertical 45° male
  //     dovetail rails (seated on the far-front rail 20.0 mm recessed from the water bath front face by default,
  //     or movable back to the mid-front rail beneath the right worktable wing in 1 second!).
  //     Holds BOTH a standard mini rocker/toggle power switch (13×19.2 mm) AND the RioRand B100K speed dial (Ø7.5 mm)!
  // =========================================================================
  const activeSideControlRail = (kin.frontSideAccessoryRail && kin.frontSideAccessoryRail.enabled)
    ? kin.frontSideAccessoryRail
    : kin.sideAccessoryRail;
  if (activeSideControlRail && activeSideControlRail.enabled) {
    const sr = activeSideControlRail;
    const mb = new ManifoldMeshBuilder();
    const xW = sr.wallX;
    const xSlotFace = xW + 0.25;                   // 0.25 mm clean clearance off sump sidewall
    const xSlotFloor = xW + sr.depth + tol;        // Clears 5.5 mm male dovetail outer face
    const dovetailRise = xSlotFloor - xSlotFace;   // Exact 5.50 mm matching 5.50 mm 45° cheek shift!
    const yMin = sr.centerY - sr.podLenY * 0.5;
    const yMax = sr.centerY + sr.podLenY * 0.5;
    const zBot = sr.zCorbelBot + 1.5;
    const zTop = sr.zRailTop + 3.5;                // 3.5 mm solid top gravity stop roof!
    const zSlotBot = sr.zRailBot;                  // Dovetail cheeks start here so +20 mm lift clears wing underside!
    const zSlotTop = sr.zRailTop + tol;
    const yHead0 = sr.centerY - (sr.headHalfY + tol);
    const yHead1 = sr.centerY + (sr.headHalfY + tol);
    const yNeck0 = sr.centerY - (sr.neckHalfY + tol);
    const yNeck1 = sr.centerY + (sr.neckHalfY + tol);

    const wallT = 3.2;
    const panelT = 3.2;
    const yCav0 = yMin + wallT;
    const yCav1 = yMax - wallT;
    const zCav0 = zBot + wallT;
    const zCav1 = zTop - wallT;
    const zCavMid = 0.5 * (zCav0 + zCav1);
    const cavHalfH = 0.5 * (zCav1 - zCav0);
    const wireHalfH = Math.min(6.5, cavHalfH - 3.0);
    const zWire0 = Math.max(zSlotBot + 0.6, zCavMid - wireHalfH);
    const zWire1 = Math.min(zCav1 - 1.5, zCavMid + wireHalfH);

    // W-stack along inward -X: w = 0 is outer +X control faceplate, w = wTotal is inner dovetail mouth at xSlotFace!
    const wWireStart = 10.0;
    const wTaperBot = 29.5;                         // 26.3 mm deep switch/pot bay bringing faceplate to X ≈ 88.2 mm (ergonomic reach under 94 mm table!)
    const wTaperTop = wTaperBot + Math.ceil(cavHalfH); // <=45° self-closing pitched back cavity (ZERO bridge!)
    const wSlotFloor = wTaperTop + 3.4;             // 3.4 mm solid bulkhead behind female dovetail slot
    const wTotal = wSlotFloor + dovetailRise;       // Exact 45.0° female dovetail cheeks!
    const xPodOut = xSlotFace + wTotal;
    const cBotP = 3.0;                              // Crisp 45° bottom bezel chamfers
    const cTopP = 3.2;                              // Crisp 45° top bezel chamfers (strictly above zSlotTop!)

    // Shared outer perimeter polygons in (u = Y_saw, v = Z_saw) with exact matching split vertices!
    const podOuter = ensureCCW2D([
      { x: yMin + cBotP, y: zBot },
      { x: yMax - cBotP, y: zBot },
      { x: yMax,         y: zBot + cBotP },
      { x: yMax,         y: zSlotBot },
      { x: yMax,         y: zWire0 },
      { x: yMax,         y: zWire1 },
      { x: yMax,         y: zTop - cTopP },
      { x: yMax - cTopP, y: zTop },
      { x: yMin + cTopP, y: zTop },
      { x: yMin,         y: zTop - cTopP },
      { x: yMin,         y: zSlotBot },
      { x: yMin,         y: zBot + cBotP }
    ]);
    const cavRect = ensureCCW2D([
      { x: yCav0, y: zCav0 },
      { x: yCav1, y: zCav0 },
      { x: yCav1, y: zWire0 },
      { x: yCav1, y: zWire1 },
      { x: yCav1, y: zCav1 },
      { x: yCav0, y: zCav1 }
    ]);
    const wirePortFloor = ensureCCW2D([
      { x: yCav1, y: zWire0 },
      { x: yMax,  y: zWire0 },
      { x: yMax,  y: zWire1 },
      { x: yCav1, y: zWire1 }
    ]);
    const makeOpenShell = (zC0, zC1, zW0, zW1) => ensureCCW2D([
      { x: yMin + cBotP, y: zBot },
      { x: yMax - cBotP, y: zBot },
      { x: yMax,         y: zBot + cBotP },
      { x: yMax,         y: zSlotBot },
      { x: yMax,         y: zW0 },
      { x: yCav1,        y: zW0 },
      { x: yCav1,        y: zC0 },
      { x: yCav0,        y: zC0 },
      { x: yCav0,        y: zC1 },
      { x: yCav1,        y: zC1 },
      { x: yCav1,        y: zW1 },
      { x: yMax,         y: zW1 },
      { x: yMax,         y: zTop - cTopP },
      { x: yMax - cTopP, y: zTop },
      { x: yMin + cTopP, y: zTop },
      { x: yMin,         y: zTop - cTopP },
      { x: yMin,         y: zSlotBot },
      { x: yMin,         y: zBot + cBotP }
    ]);
    const shellOpenFull = makeOpenShell(zCav0, zCav1, zWire0, zWire1);
    const apexEps = 0.25;
    const shellOpenApex = makeOpenShell(zCavMid - apexEps, zCavMid + apexEps, zCavMid - apexEps, zCavMid + apexEps);
    const apexCapStrip = ensureCCW2D([
      { x: yCav0, y: zCavMid - apexEps },
      { x: yCav1, y: zCavMid - apexEps },
      { x: yMax,  y: zCavMid - apexEps },
      { x: yMax,  y: zCavMid + apexEps },
      { x: yCav1, y: zCavMid + apexEps },
      { x: yCav0, y: zCavMid + apexEps }
    ]);
    const podSolidBulkhead = ensureCCW2D([
      { x: yMin + cBotP, y: zBot },
      { x: yMax - cBotP, y: zBot },
      { x: yMax,         y: zBot + cBotP },
      { x: yMax,         y: zSlotBot },
      { x: yMax,         y: zCavMid - apexEps },
      { x: yMax,         y: zCavMid + apexEps },
      { x: yMax,         y: zTop - cTopP },
      { x: yMax - cTopP, y: zTop },
      { x: yMin + cTopP, y: zTop },
      { x: yMin,         y: zTop - cTopP },
      { x: yMin,         y: zSlotBot },
      { x: yMin,         y: zBot + cBotP }
    ]);

    // Inverted-U female 45° dovetail bracket (exact 12-vertex 1-to-1 loft matching podSolidBulkhead's vertices -> ZERO T-junctions!)
    const makeDoveBracket = (s0, s1) => ensureCCW2D([
      { x: yMin,         y: zSlotBot },
      { x: s0,           y: zSlotBot },
      { x: s0,           y: zSlotTop },
      { x: s1,           y: zSlotTop },
      { x: s1,           y: zSlotBot },
      { x: yMax,         y: zSlotBot },
      { x: yMax,         y: zCavMid - apexEps },
      { x: yMax,         y: zCavMid + apexEps },
      { x: yMax,         y: zTop - cTopP },
      { x: yMax - cTopP, y: zTop },
      { x: yMin + cTopP, y: zTop },
      { x: yMin,         y: zTop - cTopP }
    ]);
    const bracketWide = makeDoveBracket(yHead0, yHead1);
    const bracketNarrow = makeDoveBracket(yNeck0, yNeck1);

    // Exact partition complement of bracketWide inside podSolidBulkhead at w = wSlotFloor (ZERO T-junctions!)
    const slotFloorStepPoly = ensureCCW2D([
      { x: yMin + cBotP, y: zBot },
      { x: yMax - cBotP, y: zBot },
      { x: yMax,         y: zBot + cBotP },
      { x: yMax,         y: zSlotBot },
      { x: yHead1,       y: zSlotBot },
      { x: yHead1,       y: zSlotTop },
      { x: yHead0,       y: zSlotTop },
      { x: yHead0,       y: zSlotBot },
      { x: yMin,         y: zSlotBot },
      { x: yMin,         y: zBot + cBotP }
    ]);

    // Right-hand operator faceplate cutouts (flat on Z_print = 0 -> laser-round & crisp!):
    //   1. Front (-Y side): Standard mini rectangular rocker power switch (13.0 × 19.2 mm snap-in cutout, KCD1-101)
    //   2. Rear (+Y side):  RioRand detachable B100K rotary speed dial bore (Ø7.5 mm)
    const switchY = yCav0 + (yCav1 - yCav0) * 0.28;
    const potY = yCav0 + (yCav1 - yCav0) * 0.72;
    const switchCutout = makeRoundedRect2D(switchY, zCavMid, 13.0, 19.2, 1.0, 3);
    const potCutout = makeCircle2D(potY, zCavMid, pwm.potHoleR, 28);
    const panelCutouts = [switchCutout, potCutout];

    // Guarded engraved PWR / SPD faceplate legends (mirrorX = true so exterior +X face reads naturally left-to-right!)
    const podEngraveDepth = 0.65;
    const podLabelLoops = [];
    for (const cand of [
      buildStencilTextLoops('PWR', switchY, zCavMid + 12.6, 2.5, 3.6, 0.75, 0.9, 0, true),
      buildStencilTextLoops('SPD', potY, zCavMid + 12.6, 2.5, 3.6, 0.75, 0.9, 0, true)
    ]) {
      if (textLoopsFitSafely(cand, podOuter, panelCutouts, 1.0, 1.0)) {
        podLabelLoops.push(...cand);
      }
    }

    // Layer 0 [0 .. panelT]: Flat outer right-hand control faceplate with power switch + speed dial cutouts & engraved legends
    mb.addTriangulatedZ(podOuter, [...panelCutouts, ...podLabelLoops], 0, false);
    addEngravedStencilPockets(mb, podLabelLoops, 0, podEngraveDepth, false);
    mb.addWallLoop(podOuter, 0, panelT, false);
    panelCutouts.forEach(h => mb.addWallLoop(h, 0, panelT, true));
    mb.addTriangulatedZ(cavRect, panelCutouts, panelT, true);

    // Layer 1 [panelT .. wWireStart]: Enclosed switch/pot bay walls
    mb.addWallLoop(podOuter, panelT, wWireStart, false);
    mb.addWallLoop(cavRect, panelT, wWireStart, true);
    // Open rear +Y wire exit channel UPWARD (+w -> 0° overhang!)
    mb.addTriangulatedZ(wirePortFloor, [], wWireStart, true);

    // Layer 2 [wWireStart .. wTaperBot]: Full-depth wiring bay with open rear wire pass-through toward PWM pod
    mb.addWallLoop(shellOpenFull, wWireStart, wTaperBot, false);

    // Layer 3 [wTaperBot .. wTaperTop]: <=45° self-closing pitched inner back cavity (ZERO bridge!)
    addLoftWallLoop(mb, shellOpenFull, shellOpenApex, wTaperBot, wTaperTop, false);
    mb.addTriangulatedZ(apexCapStrip, [], wTaperTop, false);

    // Layer 4 [wTaperTop .. wSlotFloor]: Solid 3.4 mm bulkhead backing the female dovetail slot!
    // (Collapse the 0.5 mm apex slit vertices cleanly to podBulkheadTop across the bulkhead wall)
    mb.addWallLoop(podSolidBulkhead, wTaperTop, wSlotFloor, false);
    // Step at wSlotFloor: lower clearance recess + female dovetail floor open UPWARD (+w -> 0° overhang!)
    // Cap exact complement polygon using podSolidBulkhead's rear split vertices if needed — simpler: use matching 6-vertex podBulkheadTop!
    mb.addTriangulatedZ(slotFloorStepPoly, [], wSlotFloor, true);

    // Layer 5 [wSlotFloor .. wTotal]: Exact 45.0° Female Vertical Dovetail Cheeks + Solid 3.5 mm Top Gravity Stop!
    addLoftWallLoop(mb, bracketWide, bracketNarrow, wSlotFloor, wTotal, false);
    mb.addTriangulatedZ(bracketNarrow, [], wTotal, true);

    mb.ensureOutwardWinding();
    // Mirror local X so SIDE_PROFILE_NEG = [PI/2, -PI/2, 0] maps (-Y, Z, w) -> (xPodOut - w, +Y, +Z)!
    mb.transformInPlace((x, y, z) => [-x, y, z]);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'side_control_pod',
      name: 'Slide-Down Vertical 45° Dovetail Side Control Pod (Power Switch + Speed Dial)',
      category: 'electronics',
      filename: '24_side_control_pod.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_BLACK', 'Modular tool-free control pod with a deep 5.5 mm 45° female dovetail channel sliding straight DOWN onto 01_water_sump_base\'s front-right vertical dovetail rail — rock-solid against switch/dial forces and lifts off in 1 second to swap or customize!'),
      cutawayGroup: true,
      assemblyTransform: {
        position: [xPodOut, 0, 0],
        rotation: SIDE_PROFILE_NEG
      },
      explodedOffset: [64, -14, 18],
      printOrientationNote: 'ABS — Black (40101). Print dead-flat on its right-hand control faceplate at Z=0 (4 walls, 20% gyroid, ZERO supports — 45° female dovetail cheeks print at the top!). Slides straight DOWN onto either the far-front right rail (20 mm recessed behind the water bath front face) or the mid-front right rail under the worktable wing.'
    }));
  }

  // =========================================================================
  // 9. NON-PRINTED REFERENCE HARDWARE: Henxlco 24V 10A 240W Switching PSU
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const w = psu.width;
    const d = psu.height;
    const h = psu.length;
    const xC = 0.5 * (psu.cavMinX + psu.cavMaxX);
    const y0 = psu.frontFaceY + 0.5;
    const z0 = psu.seatZ + 0.2;

    const termH = 14.0;
    addBox(mb, xC - w * 0.5, xC + w * 0.5, y0, y0 + d, z0 + termH, z0 + h);
    addBox(mb, xC - w * 0.5, xC + w * 0.5, y0, y0 + 22.0, z0, z0 + termH);
    addBox(mb, xC + w * 0.5 - 2.2, xC + w * 0.5, y0 + 22.0, y0 + d, z0, z0 + termH);
    addBox(mb, xC - w * 0.5 + 3.0, xC + w * 0.5 - 16.0, y0 + 22.0, y0 + 42.0, z0 + 1.5, z0 + termH);
    addBox(mb, xC - w * 0.5 - 1.2, xC - w * 0.5, y0 + 18.0, y0 + 32.0, z0 + h * 0.44, z0 + h * 0.44 + 14.0);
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

    const tmb = new ManifoldMeshBuilder();
    addBox(tmb, xC - w * 0.5 + 3.0, xC + w * 0.5 - 16.0, y0 + 42.0, y0 + 45.5, z0 + 1.5, z0 + termH);
    addCylinder(tmb, xC + w * 0.5 - 9.0, y0 + 32.0, z0 + 5.0, z0 + termH, 3.2, 16, 0.2, 0.2);
    tmb.ensureOutwardWinding();
    parts.push(createPart({
      id: 'ref_psu_terminal_cover',
      name: 'PSU Translucent Amber Terminal Flip Cover & +V ADJ Trimpot',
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
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const x0 = pwm.cavMinX + 0.5;
    const x1 = x0 + pwm.height;
    const y0 = pwm.cavMinY + 0.6;
    const y1 = y0 + pwm.length;
    const z0 = pwm.seatZ + 0.6;
    const z1 = z0 + pwm.width;

    addBox(mb, x0, x1, y0 + 10.0, y1, z0, z1);
    addBox(mb, x0 + 2.0, x0 + 18.0, y0, y0 + 10.0, z0 + 2.0, z1 - 15.0);
    addBox(mb, x0 + 3.0, x0 + 13.0, y0 + 2.0, y0 + 10.0, z1 - 12.0, z1 - 2.0);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_pwm_riorand_30a',
      name: `RioRand 7–70V 30A PWM Controller — B071NQ5G71 (${pwm.length.toFixed(1)}×${pwm.width.toFixed(1)}×${pwm.height.toFixed(1)} mm)`,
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

    const knobOnly = new ManifoldMeshBuilder();
    addCylinder(knobOnly, 0, 0, -11.0, 0.0, 8.2, 24, 0.4, 0.4);
    addCylinder(knobOnly, 0, 0, 0.0, 8.5, 3.5, 20, 0.2, 0.3);
    addCylinder(knobOnly, 0, 0, 8.2, 23.5, 9.0, 28, 0.6, 0.8);
    knobOnly.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_pwm_speed_knob',
      name: 'RioRand Detachable B100K Rotary Speed Potentiometer & Knob (15 cm Cable)',
      category: 'hardware',
      filename: 'ref_pwm_speed_knob.stl',
      mesh: knobOnly,
      printable: false,
      qty: 1,
      color: 0x1e293b,
      roughness: 0.42,
      metalness: 0.28,
      assemblyTransform: {
        position: [pwm.midX, pwm.dialCenterY, pwm.dialCenterZ],
        rotation: [Math.PI * 0.25, 0, 0]
      },
      explodedOffset: [64, -44, 54]
    }));

    const fmb = new ManifoldMeshBuilder();
    const fc = pwm.fuseCaddy;
    addBox(
      fmb,
      pwm.midX - fc.bodyW * 0.5,
      pwm.midX + fc.bodyW * 0.5,
      fc.yCenter - fc.bodyLen * 0.42,
      fc.yCenter + fc.bodyLen * 0.42,
      pwm.wireFloorZ + 2.6,
      pwm.wireFloorZ + 2.6 + fc.bodyH
    );
    fmb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_inline_fuse_30a',
      name: 'RioRand Inline 30A Blade Fuse Holder (+24V Overcurrent Protection)',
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
