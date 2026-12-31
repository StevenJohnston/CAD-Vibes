/**
 * Unified Precision C-Frame Belt-Drive Spine & High-and-Dry Rear Motor Bulkhead,
 * Upper Belt-Tensioner Sliding Block (P5), Knurled M5 Tensioner Knob,
 * and Curved Front Splash Guard / Upper Belt Return Shroud (enclosing P6!).
 *
 * All parts print flat on Z=0 with ZERO supports and laser-round XY bearing & axle holes!
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  filletPolygon2D,
  makeCircle2D,
  makeRoundedRect2D,
  makeHex2D,
  makeSlot2D
} from '../../../cad/geom2d.js';
import { addStackedZLayers, addKnurledKnob, addLoftRingWall } from '../../../cad/primitives.js';
import { buildStencilTextLoops, addEngravedStencilPockets, textLoopsFitSafely } from '../../../cad/stencil-text.js';
import { createPart } from '../../../cad/part-contract.js';
import { partFilamentSpec } from '../materials.js';

// Proper Three.js Euler XYZ (Rx * Ry * Rz) rotations mapping flat-print side profiles:
//   SIDE_PROFILE_POS = [PI/2,  PI/2, 0]: (u, v, w) -> (+w, +u, +v)
//   SIDE_PROFILE_NEG = [PI/2, -PI/2, 0]: (u, v, w) -> (-w, -u, +v)
const SIDE_PROFILE_POS = [Math.PI * 0.5, Math.PI * 0.5, 0];
const SIDE_PROFILE_NEG = [Math.PI * 0.5, -Math.PI * 0.5, 0];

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
 * Builds a CCW curved annular-sector registration key polygon centered on (0, cz).
 */
function makeArcKeyPoly(cz, theta, halfAng, rIn, rOut, segs = 10) {
  const pts = [];
  const a0 = theta - halfAng;
  const a1 = theta + halfAng;
  for (let i = 0; i <= segs; i++) {
    const a = a0 + (i / segs) * (a1 - a0);
    pts.push({ x: Math.cos(a) * rOut, y: cz + Math.sin(a) * rOut });
  }
  for (let i = segs; i >= 0; i--) {
    const a = a0 + (i / segs) * (a1 - a0);
    pts.push({ x: Math.cos(a) * rIn, y: cz + Math.sin(a) * rIn });
  }
  return ensureCCW2D(pts);
}

export function buildThroatArm(params, kin) {
  const parts = [];

  // =========================================================================
  // 1. PRINTABLE: Open-Visibility Unified C-Frame Belt-Drive Spine & Motor Bulkhead
  //    (03_cframe_drive_spine.stl — redesigned for >90° top-down blade visibility!)
  //    - Compact Ø18 mm (624ZZ) P6 pushed back to 124° -> trims ~45 mm of forward overhang!
  //    - Optional upper-rear crown idler P9 (reuses freed 608-2RS) keeps 1220 mm belt centered!
  //    - Zero TPU V-guide bosses/slots (wide-open C-mouth floods light onto the cutting zone!)
  //    - Inner upper-arch track for rear-reaching upper stabilizer (15b + 15a)
  //    - 3× rigid 45° straight-on +X snap-latch pins + 1× rear tapered dowel for 06 shroud!
  //    - Preserves 100% drop-in compatibility with FROZEN 01b_rear_chassis_base.stl & 01!
  // =========================================================================
  {
    const thick = kin.spineThick;        // 18 mm (X = spineInnerX .. spineOuterX)
    const p1 = kin.p1;
    const p2 = kin.p2;
    const p3 = kin.p3;
    const p4 = kin.p4;
    const pDrv = kin.pDrive;
    const p5Base = kin.p5Base;
    const p6 = kin.p6;
    const p7 = kin.p7;
    const p8 = kin.p8;
    const p9 = kin.p9 || null;
    const ph = kin.pinchHigh;
    const pt = kin.primaryTensioner;
    const gt = kin.gt2Tensioner;

    const rBossIdler = Math.max(15.5, kin.idlerBeltPulleyR + 2.5, kin.idlerSocketR + 4.8);
    const rBossP6 = kin.p6BossR || rBossIdler;         // Compact 11.0 mm boss around Ø18 mm 624ZZ P6!
    const zMouthBot = kin.tableBottomZ - 3.0;          // Strictly below worktable underside!
    const yMouthRear = kin.tableMaxY + 4.0;            // Strictly behind worktable rear edge!
    const zP6Bot = p6.z - rBossP6;                     // High, tight underside directly below compact P6!
    const zTop = kin.cframeTopZ;
    const yRear = kin.cframeRearY;
    const zMotorDeck = kin.tableBottomZ;               // Seated on FROZEN 01b dry rear chassis pedestal!
    const zMotorTop = kin.zMotorTop;                   // GT2 tensioner tower roof height
    const zMotorPodTop = kin.zMotorPodTop;             // Lowered structural roof over motor recess!

    // Primary C-Belt tensioner guideway (P5, 15 mm pull-screw slot)
    const tensSlotW = pt.slotW;
    const tensSlotZMin = pt.slotZMin;
    const tensSlotZMax = pt.slotZMax;

    // Secondary GT2 belt tensioner guideway (P_gt2, top push-down backside idler + captive M5 nut bridge!)
    const gt2SlotW = gt.slotW;
    const gt2SlotZMin = gt.slotZMin;
    const gt2SlotZMax = gt.slotZMax;
    const gt2NutZBot = gt.nutZBot;
    const gt2NutZTop = gt.nutZTop;

    const leadHW = 2.85; // Clears M5 leadscrew cleanly inside middle sandwich core!
    const nutHW = kin.m5HexAF * 0.5; // Traps verified 8.0 mm M5 hex nut anti-rotation!

    // Outer C-Frame Spine silhouette in (u = Y_saw, v = Z_saw) — single clean CCW polygon!
    // Bottom belly under P2 matches kin.sumpCradle.zSeat so it rests directly on 01's sump floor cradle pedestal!
    const zP2Bot = kin.sumpCradle.zSeat;
    const yP1Front = p1.y - rBossIdler;
    const zP1Top = Math.min(kin.pinchLow.bottomZ - 2.0, p1.z + rBossIdler);
    // Fixed compact stabilizer anti-rotation socket on 03 (12×8 mm stadium tangent to inner C-arch — ZERO hanging slot!)
    const stabSockHalfSpan = 2.0; // ±2.0 mm center-to-center + Ø8.0 mm ends = 12.0 × 8.0 mm stadium!
    const stabSockCos = Math.cos(ph.mountAxisAng || 0);
    const stabSockSin = Math.sin(ph.mountAxisAng || 0);
    const stabGuideMinY = ph.clampY - stabSockCos * stabSockHalfSpan;
    const stabGuideMinZ = ph.clampZ - stabSockSin * stabSockHalfSpan;
    const stabGuideMaxY = ph.clampY + stabSockCos * stabSockHalfSpan;
    const stabGuideMaxZ = ph.clampZ + stabSockSin * stabSockHalfSpan;

    // Compact P6 nose — ZERO front stabilizer overhang! Pulls spine nose ~45 mm rearward behind cutting edge!
    const yP6Front = p6.y - rBossP6;
    const zP6Top = p6.z + rBossP6;

    // Sleek raised crown plateau around P5 tensioner + clean rear sweep enclosing P9 (if active), P7/P8, & snap pins!
    const b0 = kin.splashGuardBolts[0];
    const b1 = kin.splashGuardBolts[1];
    const rearUpperPin = kin.splashGuardBolts.find(b => b.role === 'rear_upper') || null;
    const p5CrownHalfW = tensSlotW * 0.5 + 13.0;
    const yGt2RightFlat = Math.min(yRear - 15.0, gt.y + Math.max(12.5, gt2SlotW * 0.5 + 4.0));
    const yGt2LeftFlat = Math.max(
      kin.fullSplashShroud.rearOutY + 1.8,
      Math.min(gt.y - gt2SlotW * 0.5 - 0.8, gt.y - kin.fullSplashShroud.gt2KnobOuterR - 0.8)
    );
    const rSpineP7 = kin.fullSplashShroud.p7InR + kin.fullSplashShroud.wallT + 1.6;
    const yP7SpineBack = Math.min(yGt2LeftFlat - 0.4, p7.y + rSpineP7);

    const upperRearBackPts = [];
    if (p9) {
      // Unbroken straight flush rear wall running from zMotorTop past P7 up to P9, then curving cleanly around P9!
      const rSpineP9 = Math.min(rSpineP7, yP7SpineBack - p9.y);
      upperRearBackPts.push({ x: yP7SpineBack, y: p9.z, r: 0 });
      for (const deg of [18, 36, 54, 72]) {
        const a = (deg * Math.PI) / 180;
        upperRearBackPts.push({
          x: Math.min(yP7SpineBack, p9.y + Math.cos(a) * rSpineP9),
          y: p9.z + Math.sin(a) * rSpineP9,
          r: 0
        });
      }
    } else {
      for (const deg of [18, 36, 54, 72]) {
        const a = (deg * Math.PI) / 180;
        const py = Math.min(yP7SpineBack, p7.y + Math.cos(a) * rSpineP7);
        const pz = p7.z + Math.sin(a) * rSpineP7;
        if (pz > zMotorTop + 2.0) upperRearBackPts.push({ x: py, y: pz, r: 0 });
      }
    }

    const ySpineRearUpper = Math.min(gt.y - 14.5, Math.max(pDrv.y + 18.0, p7.y + rBossIdler));
    const yCrownRight = Math.min(ySpineRearUpper - 6.0, pt.y + p5CrownHalfW);
    const yCrownLeft = Math.max(b1.y + 6.0, pt.y - p5CrownHalfW);
    const yP5RightFlat = Math.min(yCrownRight - 1.5, pt.y + Math.max(12.5, tensSlotW * 0.5 + 3.5));
    const yP5LeftFlat = Math.max(yCrownLeft + 1.5, pt.y - Math.max(12.5, tensSlotW * 0.5 + 3.5));

    // Snap-pin backing pads on 03 (strictly inside 06's smooth outer shell while giving >= 5.2 mm wall around Ø7.4 mm pins!)
    const pinPadOut = 9.2;
    const spB0Out = {
      x: b0.y + pinPadOut * b0.nx - 5.5 * b0.tx,
      y: b0.z + pinPadOut * b0.ny - 5.5 * b0.ty,
      r: 10
    };
    const spB1Out = {
      x: b1.y + pinPadOut * b1.nx + 5.5 * b1.tx,
      y: Math.min(zTop - 1.5, b1.z + pinPadOut * b1.ny + 5.5 * b1.ty),
      r: 14
    };
    const spB2Out = rearUpperPin
      ? {
          x: rearUpperPin.y + pinPadOut * rearUpperPin.nx + 8.0 * rearUpperPin.tx,
          y: Math.min(zTop - 1.0, rearUpperPin.z + pinPadOut * rearUpperPin.ny + 8.0 * rearUpperPin.ty),
          r: 14
        }
      : null;

    // Wide-open rounded inner C-mouth (NO G1–G4 bosses! Smooth inner arc backing 19c & 19a cleanly!)
    const yInnerSpine = Math.max(yMouthRear, p3.y - rBossIdler);
    const rInnerArchSpine = kin.beltGuideRails.innerR - 2.6; // ~66.6 mm (backs 19a/19c cleanly with zero protrusion!)
    const zUpperThroatCorner = Math.max(kin.tableTopZ + 18.0, kin.bladeCenterZ + Math.sin((22 * Math.PI) / 180) * rInnerArchSpine);
    const zLowerThroatRoot = Math.min(zMouthBot - 10.0, kin.tableBottomZ - 11.0);

    // Minimal high-tucked fixed stabilizer boss on 03's inner C-mouth (no long hanging slot — wide-open ring throat!)
    const stabInnerBossPts = [];
    if (kin.hasUpperStabilizer) {
      const mRadY = Math.cos(ph.mountRad);
      const mRadZ = Math.sin(ph.mountRad);
      const mTanY = Math.cos(ph.mountAxisAng);
      const mTanZ = Math.sin(ph.mountAxisAng);
      const padTan = 9.8; // 6.0 mm stadium half-length + 3.8 mm solid ABS-GF end walls
      const padRad = 7.8; // 4.0 mm stadium half-width + 3.8 mm solid ABS-GF inner rim -> bottom at Z ≈ 169 mm!
      const pFront = {
        x: ph.clampY - padTan * mTanY - padRad * mRadY,
        y: ph.clampZ - padTan * mTanZ - padRad * mRadZ,
        r: 6
      };
      const pRear = {
        x: ph.clampY + padTan * mTanY - padRad * mRadY,
        y: ph.clampZ + padTan * mTanZ - padRad * mRadZ,
        r: 6
      };
      const pJoin = {
        x: ph.clampY + (padTan + 4.5) * mTanY + 4.5 * mRadY,
        y: ph.clampZ + (padTan + 4.5) * mTanZ + 4.5 * mRadZ,
        r: 10
      };
      stabInnerBossPts.push(pFront, pRear, pJoin);
    }

    // Smooth upper inner-mouth arc from fixed stabilizer boss / P6 clockwise to rear throat (backing 19c cleanly!)
    const upperInnerArcPts = [];
    const upperArcDegs = kin.hasUpperStabilizer ? [92, 74, 56, 36] : [108, 84, 58, 36];
    for (const deg of upperArcDegs) {
      const a = (deg * Math.PI) / 180;
      const py = Math.cos(a) * rInnerArchSpine;
      const pz = kin.bladeCenterZ + Math.sin(a) * rInnerArchSpine;
      if (py < yInnerSpine - 4.0) {
        upperInnerArcPts.push({ x: py, y: pz, r: 16 });
      }
    }

    // Smooth lower inner-mouth arc from rear throat clockwise back to P1 nose (backing 19a cleanly — zero G4/G1 bumps!)
    // Restored flat-but-dipping structural sump bridge (the original G4 / mid-dip / G1 lower jaw shape, now WITHOUT any
    // V-roller slots!): solid shoulders at -46° / -134° on the 62.3 mm orbit joined by a gently dipping flat ceiling that
    // closes the bottom of the C-mouth so the frame reads as a stiff arch instead of a thin open "C".
    const lowerInnerArcPts = [];
    {
      const rBridgeOrbit = rInnerArchSpine - 4.25;   // 62.35 mm (same orbit the old G1/G4 stations used)
      const rBridgeBoss = 13.0;
      const gA = (-46 * Math.PI) / 180;
      const gB = (-134 * Math.PI) / 180;
      const g4y = Math.cos(gA) * rBridgeOrbit;
      const g4z = kin.bladeCenterZ + Math.sin(gA) * rBridgeOrbit;
      const g1y = Math.cos(gB) * rBridgeOrbit;
      const g1z = kin.bladeCenterZ + Math.sin(gB) * rBridgeOrbit;
      const zG4Top = g4z + rBridgeBoss;
      const zG1Top = g1z + rBridgeBoss;
      const yBridgeMid = 0.5 * (g1y + g4y);
      const zBridgeCeil = Math.min(zG1Top, zG4Top) - 2.0;
      if (g4y + rBridgeBoss < yInnerSpine - 2.0 && g1y - rBridgeBoss > p1.y + 10.0) {
        lowerInnerArcPts.push(
          { x: g4y + rBridgeBoss, y: zG4Top, r: 12 },
          { x: g4y - rBridgeBoss, y: zG4Top, r: 12 },
          { x: yBridgeMid, y: zBridgeCeil, r: 22 },
          { x: g1y + rBridgeBoss, y: zG1Top, r: 12 },
          { x: g1y - rBridgeBoss, y: zG1Top, r: 12 }
        );
      } else {
        for (const deg of [-32, -58, -88, -116]) {
          const a = (deg * Math.PI) / 180;
          const py = Math.cos(a) * rInnerArchSpine;
          const pz = kin.bladeCenterZ + Math.sin(a) * rInnerArchSpine;
          if (py < yInnerSpine - 4.0 && py > p1.y + 18.0) {
            lowerInnerArcPts.push({ x: py, y: pz, r: 16 });
          }
        }
      }
    }

    const cm = kin.cframeMortise;
    const mTol = cm.tol;
    const spTenonMinY = cm.spineSlotMinY + mTol;
    const spTenonMaxY = cm.spineSlotMaxY - mTol;
    const zTenonBot = cm.tenonBotZ;
    const tCh = 2.5; // 45-deg bottom lead-in chamfer for effortless drop-in alignment into FROZEN 01b mortise!

    // Build shared smoothly-rounded C-frame silhouette first (leaving exact r:0 anchor segments across both
    // leadscrew openings so spineOuterPoly and spineMidPoly match vertex-for-vertex outside the lead channels!)
    const spineControlPts = [
      // Lower-front P1 nose & sweeping bottom belly rolling into flat P2 sump cradle seat [p2.y - 14 .. p2.y + 14]
      { x: yP1Front, y: p1.z - rBossIdler * 0.72, r: 16 },
      { x: p2.y - 28.0, y: zP2Bot, r: 22 },
      { x: p2.y - 14.0, y: zP2Bot, r: 0 },
      { x: p2.y + 14.0, y: zP2Bot, r: 0 },
      { x: p2.y + 28.0, y: zP2Bot, r: 22 },
      // Smooth lower-rear belly sweeping around P3 up to flat front deck shoulder (Z = tableBottomZ)
      { x: p3.y + rBossIdler + 5.0, y: p3.z - 10.0, r: 24 },
      { x: kin.sumpInnerMaxY - 3.0, y: zMotorDeck, r: 0 },
      // Integral 31.5 mm deep structural mortise tenon dropping straight into FROZEN 01b_rear_chassis_base.stl!
      { x: spTenonMinY, y: zMotorDeck, r: 0 },
      { x: spTenonMinY, y: zTenonBot + tCh, r: 0 },
      { x: spTenonMinY + tCh, y: zTenonBot, r: 0 },
      { x: spTenonMaxY - tCh, y: zTenonBot, r: 0 },
      { x: spTenonMaxY, y: zTenonBot + tCh, r: 0 },
      { x: spTenonMaxY, y: zMotorDeck, r: 0 },
      // Flat rear deck shoulder resting flush on dry rear chassis deck (Z = tableBottomZ)
      { x: yRear, y: zMotorDeck, r: 0 },
      // Compact lowered motor-pod roof (trims dead upper-rear bulk above lowered 775 motor while keeping a >= 11.5 mm arch!)
      ...(zMotorPodTop < zMotorTop - 4.0 && yRear > yGt2RightFlat + 16.0
        ? [
            { x: yRear, y: zMotorPodTop, r: 11 },
            { x: Math.min(yRear - 12.0, yGt2RightFlat + Math.max(8.0, (zMotorTop - zMotorPodTop) * 0.80)), y: zMotorPodTop, r: 14 }
          ]
        : [
            { x: yRear, y: zMotorTop, r: 13 }
          ]
      ),
      // Flat top land for Secondary GT2 Tensioner Knob & captive M5 nut bridge (r:0 exact anchors!)
      { x: yGt2RightFlat, y: zMotorTop, r: 0 },
      { x: gt.y + leadHW, y: zMotorTop, r: 0 },
      { x: gt.y - leadHW, y: zMotorTop, r: 0 },
      { x: yGt2LeftFlat, y: zMotorTop, r: 0 },
      // Unbroken P7 / P9 splash-shroud backing shoulder (100% seals rear smooth idlers with ZERO gap!)
      { x: yP7SpineBack, y: zMotorTop, r: 2 },
      ...upperRearBackPts,
      ...(spB2Out
        ? [spB2Out]
        : [{ x: ySpineRearUpper - 8.0, y: Math.min(zTop - 6.0, p5Base.z + 24.0), r: 20 }]
      ),
      { x: yCrownRight + 4.0, y: zTop, r: 16 },
      // Flat top land for Primary P5 Tensioner Knob (r:0 exact anchors!)
      { x: yP5RightFlat, y: zTop, r: 0 },
      { x: pt.y + leadHW, y: zTop, r: 0 },
      { x: pt.y - leadHW, y: zTop, r: 0 },
      { x: yP5LeftFlat, y: zTop, r: 0 },
      // Flowing curved upper C-arch sweeping forward over b1 & b0 snap pins straight into compact P6 nose!
      { x: yCrownLeft, y: zTop, r: 18 },
      spB1Out,
      spB0Out,
      { x: yP6Front, y: zP6Top, r: 11 },
      { x: yP6Front, y: zP6Bot, r: 11 },
      { x: p6.y + 6.0, y: zP6Bot, r: 10 },
      // Compact inner stabilizer track boss (if enabled) + wide-open smooth inner C-mouth!
      ...stabInnerBossPts,
      ...upperInnerArcPts,
      { x: yInnerSpine, y: zUpperThroatCorner, r: 20 },
      { x: yInnerSpine, y: kin.tableTopZ + 2.0, r: 0 },
      { x: yInnerSpine, y: kin.tableBottomZ - 7.0, r: 0 },
      { x: yInnerSpine, y: zLowerThroatRoot, r: 20 },
      ...lowerInnerArcPts,
      { x: p1.y + 16.0, y: zP1Top, r: 14 },
      { x: yP1Front, y: zP1Top, r: 11 }
    ];

    const spineBaseRounded = ensureCCW2D(filletPolygon2D(spineControlPts, 6));

    const spliceLeadChannels = (basePts) => {
      const out = [];
      const near = (p, x, y) => Math.abs(p.x - x) < 1e-3 && Math.abs(p.y - y) < 1e-3;
      for (let i = 0; i < basePts.length; i++) {
        const cur = basePts[i];
        const nxt = basePts[(i + 1) % basePts.length];
        out.push(cur);
        if (near(cur, gt.y + leadHW, zMotorTop) && near(nxt, gt.y - leadHW, zMotorTop)) {
          out.push(
            { x: gt.y + leadHW, y: gt2NutZTop },
            { x: gt.y + nutHW,  y: gt2NutZTop },
            { x: gt.y + nutHW,  y: gt2NutZBot },
            { x: gt.y + leadHW, y: gt2NutZBot },
            { x: gt.y + leadHW, y: gt2SlotZMax },
            { x: gt.y + gt2SlotW * 0.5, y: gt2SlotZMax },
            { x: gt.y + gt2SlotW * 0.5, y: gt2SlotZMin },
            { x: gt.y - gt2SlotW * 0.5, y: gt2SlotZMin },
            { x: gt.y - gt2SlotW * 0.5, y: gt2SlotZMax },
            { x: gt.y - leadHW, y: gt2SlotZMax },
            { x: gt.y - leadHW, y: gt2NutZBot },
            { x: gt.y - nutHW,  y: gt2NutZBot },
            { x: gt.y - nutHW,  y: gt2NutZTop },
            { x: gt.y - leadHW, y: gt2NutZTop }
          );
        } else if (near(cur, pt.y + leadHW, zTop) && near(nxt, pt.y - leadHW, zTop)) {
          out.push(
            { x: pt.y + leadHW, y: tensSlotZMax },
            { x: pt.y + tensSlotW * 0.5, y: tensSlotZMax },
            { x: pt.y + tensSlotW * 0.5, y: tensSlotZMin },
            { x: pt.y - tensSlotW * 0.5, y: tensSlotZMin },
            { x: pt.y - tensSlotW * 0.5, y: tensSlotZMax },
            { x: pt.y - leadHW, y: tensSlotZMax }
          );
        }
      }
      return ensureCCW2D(out);
    };

    const spineOuterPoly = spineBaseRounded;
    const spineMidPoly = spliceLeadChannels(spineBaseRounded);

    // Primary C-Belt tensioner rectangular guide slot (matching leadscrew collinear points at top edge!)
    const tensSlotRect = ensureCCW2D([
      { x: pt.y - tensSlotW * 0.5, y: tensSlotZMin },
      { x: pt.y + tensSlotW * 0.5, y: tensSlotZMin },
      { x: pt.y + tensSlotW * 0.5, y: tensSlotZMax },
      { x: pt.y + leadHW, y: tensSlotZMax },
      { x: pt.y - leadHW, y: tensSlotZMax },
      { x: pt.y - tensSlotW * 0.5, y: tensSlotZMax }
    ]);

    const leadChannelRect = ensureCCW2D([
      { x: pt.y - leadHW, y: tensSlotZMax },
      { x: pt.y + leadHW, y: tensSlotZMax },
      { x: pt.y + leadHW, y: zTop },
      { x: pt.y - leadHW, y: zTop }
    ]);

    // Secondary GT2 tensioner vertical guide slot + face-up recessed flange pocket (recesses 12a 100% FLUSH inside spine!)
    const gt2SlotRect = ensureCCW2D([
      { x: gt.y - gt2SlotW * 0.5, y: gt2SlotZMin },
      { x: gt.y + gt2SlotW * 0.5, y: gt2SlotZMin },
      { x: gt.y + gt2SlotW * 0.5, y: gt2SlotZMax },
      { x: gt.y + leadHW, y: gt2SlotZMax },
      { x: gt.y - leadHW, y: gt2SlotZMax },
      { x: gt.y - gt2SlotW * 0.5, y: gt2SlotZMax }
    ]);
    const gt2FlangeRecessRect = ensureCCW2D([
      { x: gt.y - gt.recessHalfW, y: gt.recessZMin },
      { x: gt.y + gt.recessHalfW, y: gt.recessZMin },
      { x: gt.y + gt.recessHalfW, y: gt.recessZMax },
      { x: gt.y - gt.recessHalfW, y: gt.recessZMax }
    ]);
    const wGt2Rec = Math.min(kin.wCore0 - 0.6, gt.recessD);

    // Captive M5 hex-nut insertion window on Layer 0 (w = 0..wCore0, faces UP when flat-printed — zero overhangs!)
    const gt2NutWindow = ensureCCW2D([
      { x: gt.y - nutHW,  y: gt2NutZBot },
      { x: gt.y - leadHW, y: gt2NutZBot },
      { x: gt.y + leadHW, y: gt2NutZBot },
      { x: gt.y + nutHW,  y: gt2NutZBot },
      { x: gt.y + nutHW,  y: gt2NutZTop },
      { x: gt.y + leadHW, y: gt2NutZTop },
      { x: gt.y - leadHW, y: gt2NutZTop },
      { x: gt.y - nutHW,  y: gt2NutZTop }
    ]);

    // Exact transition strips at wCore0 & wCore1 (joining/closing leadscrew slots while gt2NutWindow
    // stays open deeper to zFlangeStart so an M5 hex nut [9.24 mm corners] seats 100% centered on leadCenterW!)
    const gt2LeadUpperRect = ensureCCW2D([
      { x: gt.y - leadHW, y: gt2NutZTop },
      { x: gt.y + leadHW, y: gt2NutZTop },
      { x: gt.y + leadHW, y: zMotorTop },
      { x: gt.y - leadHW, y: zMotorTop }
    ]);
    const gt2LeadLowerRect = ensureCCW2D([
      { x: gt.y - leadHW, y: gt2SlotZMax },
      { x: gt.y + leadHW, y: gt2SlotZMax },
      { x: gt.y + leadHW, y: gt2NutZBot },
      { x: gt.y - leadHW, y: gt2NutZBot }
    ]);

    // 1. Dual bearing pockets at high-and-dry P_drive (pDrv.y, pDrv.z) — matching 48-seg counts for support-free 45° inner stop cone!
    const bPocketD = kin.bPocketD;
    const driveBearingHole = makeCircle2D(pDrv.y, pDrv.z, kin.bearingPocketR, 48);
    const driveCenterBore = makeCircle2D(pDrv.y, pDrv.z, kin.driveCenterBoreR, 48);

    // 2. Fixed smooth belt idler axle bores + recessed captive hex bolt-head seats at wCore0 (P1–P4, P6, P7, P8, + P9 if active)!
    const fixedIdlers = [p1, p2, p3, p4, p6, p7, p8, ...(p9 ? [p9] : [])];
    const idlerHexAF = kin.idlerHexAF;
    const idlerBores = fixedIdlers.map(s => makeCircle2D(s.y, s.z, kin.idlerAxleClearanceR, 28));
    const idlerHexes = fixedIdlers.map(s => makeHex2D(s.y, s.z, idlerHexAF));

    // 2a. Five M4 double-shear curved belt guide rail bores + captive hex bolt-head seats at wCore0 (L1–L3, U1–U2)!
    const railBores = kin.beltGuideRailBolts.map(b => makeCircle2D(b.y, b.z, kin.m4HoleR, 24));
    const railHexes = kin.beltGuideRailBolts.map(b => makeHex2D(b.y, b.z, kin.m4HexAF));

    // 2b. (TPU V-Guides G1–G4 removed — zero radial V-guide slots!)
    const vGuideBores = [];
    const vGuideCaptiveSlots = [];

    // 2c. Fixed M4 through-bore (w = wCore0..thick, 100% flat +X clamping face for yellow 15c knob!)
    //     + compact fixed 12.0 × 8.0 mm anti-rotation stadium socket (-X, w = 0..wCore0, prints straight UP -> ZERO overhangs!)
    //       engaging ANY swappable fixed-height 15_upper_stabilizer_*.stl arm!
    const stabBoltSlot = kin.hasUpperStabilizer
      ? makeCircle2D(ph.clampY, ph.clampZ, kin.m4HoleR, 24)
      : null;
    const stabGuideTrack = kin.hasUpperStabilizer
      ? makeSlot2D(
          stabGuideMinY, stabGuideMinZ,
          stabGuideMaxY, stabGuideMaxZ,
          8.0, 10
        )
      : null;

    // 2d. Front-side universal vertical M4 accessory slot on +X outside face (w = wCore0..thick)
    //     + flush 7.35 × 4.2 mm anti-rotation M4 hex-head/SHCS/nut channel on -X (w = 0..wCore0, prints straight UP -> ZERO overhangs!)
    const fa = kin.frontAccessorySlot;
    const frontAccSlotPoly = (fa && fa.enabled)
      ? makeSlot2D(fa.y, fa.zBot, fa.y, fa.zTop, fa.slotW, 10)
      : null;
    const frontAccTrackPoly = (fa && fa.enabled)
      ? makeSlot2D(fa.y, fa.zBot - 1.2, fa.y, fa.zTop + 1.2, fa.trackW, 10)
      : null;

    // 3. High-and-dry 775 DC Motor Mount (recessed wide body pocket on inner -X side,
    //    leaving a solid 4.5 mm motor flange on the outer +X belt-bay side so the 16 mm
    //    motor shaft reaches dead-center onto beltPlaneX! ±6.0 mm coarse slots + top GT2 idler tensioner!)
    const tensionTravel = gt.motorSlotTravel;
    const zFlangeStart = kin.zFlangeStart;

    const motorBodyRecess = makeSlot2D(
      kin.motorY - tensionTravel, kin.motorZ,
      kin.motorY + tensionTravel, kin.motorZ,
      kin.motorRecessR * 2, // Clears verified Ø44.5 mm magnetic flux ring cleanly (Ø46.0 mm)!
      16
    );
    const pilotSlot = makeSlot2D(
      kin.motorY - tensionTravel, kin.motorZ,
      kin.motorY + tensionTravel, kin.motorZ,
      params.motorBossOD + 0.8,
      12
    );
    const mBoltR = params.motorMountBolt * 0.5 + params.boltClearance;
    const pitchHalf = params.motorMountPitch * 0.5;
    const motorSlotTop = makeSlot2D(
      kin.motorY - tensionTravel, kin.motorZ + pitchHalf,
      kin.motorY + tensionTravel, kin.motorZ + pitchHalf,
      mBoltR * 2,
      8
    );
    const motorSlotBot = makeSlot2D(
      kin.motorY - tensionTravel, kin.motorZ - pitchHalf,
      kin.motorY + tensionTravel, kin.motorZ - pitchHalf,
      mBoltR * 2,
      8
    );

    // 4. 3-point Belt Cover (captive hex nuts @ wCoverNut = 10.0 mm for on-hand M4×40 SHCS!) and 2× Horizontal Base-Mortise
    //    Cross-Bolt Through-Bores right through the solid 18 mm tenon (b1 & b2; b0 enters from the left wall into Left Bridge!)
    const coverHoles = kin.beltCoverBolts.map(b => makeCircle2D(b.y, b.z, kin.boltHoleR, 22));
    const coverHexes = kin.beltCoverBolts.map(b => makeHex2D(b.y, b.z, kin.boltHexAF));
    const mortiseHoles = cm.crossBolts.filter(b => !b.fromLeft).map(b => makeCircle2D(b.y, b.z, kin.boltHoleR, 22));

    // Assemble watertight multi-layer Z_print stack (w = 0 is inner wet-facing side X=spineInnerX, w = thick is outer flat bed face X=spineOuterX):
    // P_drive bearing bore runs as its own decoupled wall stack with a 45° support-free conical outer bearing stop
    // (eliminates the floating Ø22.08 -> Ø16.4 mm mid-air circular overhang when flat-printed!)
    const wCore0 = kin.wCore0;
    const wCore1 = kin.wCore1;
    const wCovStep = Math.max(wCore0 + 0.4, Math.min(wCore1 - 0.3, kin.wCoverNut));
    const wDriveOut = kin.wDriveOuterPocket;
    const wDriveConeLen = Math.max(0.5, Math.min(wDriveOut - bPocketD - 0.5, kin.bearingPocketR - kin.driveCenterBoreR));
    const wDriveConeStart = wDriveOut - wDriveConeLen;

    const mb = new ManifoldMeshBuilder();

    // All double-shear axle bolt heads (P1–P4, P6–P8, G1–G4, & belt guide rails L1–L3/U1–U2) seat captive anti-rotation
    // at wCore0 (4.2 mm wall) so unified M4×30 bolts reach cleanly through the Left Bridge into socket-accessible Nyloc nuts!
    const innerGuideHolesL0 = [...vGuideBores, ...railBores, ...(stabGuideTrack ? [stabGuideTrack] : []), ...(frontAccTrackPoly ? [frontAccTrackPoly] : [])];
    const midGuideHoles = [...vGuideCaptiveSlots, ...railHexes, ...(stabBoltSlot ? [stabBoltSlot] : []), ...(frontAccSlotPoly ? [frontAccSlotPoly] : [])];
    const outerGuideHoles = [...vGuideCaptiveSlots, ...railHexes, ...(stabBoltSlot ? [stabBoltSlot] : []), ...(frontAccSlotPoly ? [frontAccSlotPoly] : [])];

    // Note: P_drive bore is emitted independently below, so h0..h4 contain all OTHER through/stepped holes!
    const h0Rec = [...idlerBores, ...innerGuideHolesL0, motorBodyRecess, tensSlotRect, gt2FlangeRecessRect, gt2NutWindow, ...coverHexes, ...mortiseHoles];
    const h0 = [...idlerBores, ...innerGuideHolesL0, motorBodyRecess, tensSlotRect, gt2SlotRect, gt2NutWindow, ...coverHexes, ...mortiseHoles];
    const h1a = [...idlerHexes, ...midGuideHoles, motorBodyRecess, ...coverHexes, ...mortiseHoles];
    const h1b = [...idlerHexes, ...midGuideHoles, motorBodyRecess, ...coverHoles, ...mortiseHoles];
    const h3 = [...idlerHexes, ...outerGuideHoles, motorBodyRecess, tensSlotRect, gt2SlotRect, gt2NutWindow, ...coverHoles, ...mortiseHoles];
    const h4NoCover = [...idlerHexes, ...outerGuideHoles, pilotSlot, motorSlotTop, motorSlotBot, tensSlotRect, gt2SlotRect, ...mortiseHoles];
    const h4 = [...h4NoCover, ...coverHoles];

    // Self-aligning interlocks on w = 0 (-X spine mating face -> faces UP when flat-printed, ZERO supports!):
    //   a) 3× integral 45° rigid ABS-GF snap-latch detent pins (Front-Low, Front-High, Rear-Upper)
    //      + 1× compact tapered alignment dowel pin (Rear-Lower) for straight-on +X tool-free 06 shroud lock!
    //   b) 4× curved arc registration keys (2 lower + 2 upper, mating into 19a & 19c curved belt guide rails!)
    const bn = kin.fullSplashShroud.bayonet;
    const dw = kin.fullSplashShroud.dowel;
    const snapPinsList = params.includeSplashHood ? kin.splashGuardBolts.filter(b => b.type !== 'dowel') : [];
    const dowelPinsList = params.includeSplashHood ? kin.splashGuardBolts.filter(b => b.type === 'dowel') : [];
    const snapNeckRings = snapPinsList.map(b => makeCircle2D(b.y, b.z, bn.neckR, 28));
    const snapHeadRings = snapPinsList.map(b => makeCircle2D(b.y, b.z, bn.headR, 28));
    const snapTipRings = snapPinsList.map(b => makeCircle2D(b.y, b.z, bn.headR - bn.tipChamf, 28));
    const dowelBaseRings = dowelPinsList.map(b => makeCircle2D(b.y, b.z, dw.baseR, 28));
    const dowelTipRings = dowelPinsList.map(b => makeCircle2D(b.y, b.z, dw.tipR, 28));

    const rk = kin.railSpineKeys;
    const allRailKeys = [...rk.lower, ...rk.upper];
    const rkMidR = 0.5 * (rk.rKeyIn + rk.rKeyOut);
    const rkAngChamf = rk.keyChamf / Math.max(20, rkMidR);
    const railKeyBases = allRailKeys.map(k => makeArcKeyPoly(kin.bladeCenterZ, k.theta, k.halfAng, rk.rKeyIn, rk.rKeyOut, 8));
    const railKeyTips = allRailKeys.map(k => makeArcKeyPoly(
      kin.bladeCenterZ, k.theta, Math.max(0.01, k.halfAng - rkAngChamf),
      rk.rKeyIn + rk.keyChamf, rk.rKeyOut - rk.keyChamf, 8
    ));

    // Bottom cap at w = 0 (prints at TOP Z_print = thick; includes driveBearingHole, flush GT2 flange pocket, snap/dowel pins & rail keys!)
    const h0Cap = [
      driveBearingHole, ...idlerBores, ...innerGuideHolesL0, motorBodyRecess, tensSlotRect, gt2FlangeRecessRect, gt2NutWindow,
      ...snapNeckRings, ...dowelBaseRings,
      ...coverHexes, ...mortiseHoles, ...railKeyBases
    ];
    mb.addTriangulatedZ(spineOuterPoly, h0Cap, 0, false);

    // Emit P_drive decoupled bearing bore wall stack [0 .. thick] with 45° support-free conical outer bearing stop!
    mb.addWallLoop(driveBearingHole, 0, bPocketD, true);
    mb.addTriangulatedZ(driveBearingHole, [driveCenterBore], bPocketD, false);
    mb.addWallLoop(driveCenterBore, bPocketD, wDriveConeStart, true);
    addLoftRingWall(mb, driveCenterBore, driveBearingHole, wDriveConeStart, wDriveOut, true);
    mb.addWallLoop(driveBearingHole, wDriveOut, thick, true);

    // Emit 3× rigid 45° snap-latch detent pins + 1× tapered alignment dowel extending into -w (print straight UP, ZERO supports!)
    if (params.includeSplashHood) {
      const wBn1 = -bn.neckH;
      const wBn2 = -(bn.neckH + bn.flareH);
      const wBn3 = -(bn.totalH - bn.tipChamf);
      const wBn4 = -bn.totalH;
      snapNeckRings.forEach((neck, i) => {
        const head = snapHeadRings[i];
        const tip = snapTipRings[i];
        mb.addWallLoop(neck, wBn1, 0, false);
        addLoftWallLoop(mb, head, neck, wBn2, wBn1, false);
        mb.addWallLoop(head, wBn3, wBn2, false);
        addLoftWallLoop(mb, tip, head, wBn4, wBn3, false);
        mb.addTriangulatedZ(tip, [], wBn4, false);
      });
      const wDw1 = -dw.straightH;
      const wDw2 = -dw.totalH;
      dowelBaseRings.forEach((base, i) => {
        const tip = dowelTipRings[i];
        mb.addWallLoop(base, wDw1, 0, false);
        addLoftWallLoop(mb, tip, base, wDw2, wDw1, false);
        mb.addTriangulatedZ(tip, [], wDw2, false);
      });
    }

    // Emit 4× raised curved arc belt-guide-rail registration keys extending into -w (prints straight UP, ZERO supports!)
    {
      const wRkChamf = -(rk.keyH - rk.keyChamf);
      const wRkEnd = -rk.keyH;
      railKeyBases.forEach((base, i) => {
        const tip = railKeyTips[i];
        mb.addWallLoop(base, wRkChamf, 0, false);
        addLoftWallLoop(mb, tip, base, wRkEnd, wRkChamf, false);
        mb.addTriangulatedZ(tip, [], wRkEnd, false);
      });
    }

    // Layer 0a [0 .. wGt2Rec]: Flush recessed pocket for 12a_gt2_tensioner_block flange (prints face-UP — ZERO supports!)
    mb.addWallLoop(spineOuterPoly, 0, wGt2Rec, false);
    h0Rec.forEach(h => mb.addWallLoop(h, 0, wGt2Rec, true));
    // Step at wGt2Rec: recessed GT2 flange pocket steps cleanly down to gt2SlotRect (-w -> upward floor when flat-printed!)
    mb.addTriangulatedZ(gt2FlangeRecessRect, [gt2SlotRect], wGt2Rec, false);

    // Layer 0b [wGt2Rec .. wCore0]
    mb.addWallLoop(spineOuterPoly, wGt2Rec, wCore0, false);
    h0.forEach(h => mb.addWallLoop(h, wGt2Rec, wCore0, true));

    // Transition at wCore0:
    //   - Both M5 leadscrew channels open (+w)
    //   - Inner stabilizer 8.0 mm guide track steps down to Ø4.4 mm M4 through-slot (-w -> prints UPWARD floor!)
    //   - All double-shear axle bores (P1–P4, P6–P8, G1–G4) widen to hex/washer head seats (+w) for M4×30 bolts!
    mb.addTriangulatedZ(leadChannelRect, [], wCore0, true);
    mb.addTriangulatedZ(gt2LeadUpperRect, [], wCore0, true);
    mb.addTriangulatedZ(gt2LeadLowerRect, [], wCore0, true);
    if (stabGuideTrack && stabBoltSlot) {
      mb.addTriangulatedZ(stabGuideTrack, [stabBoltSlot], wCore0, false);
    }
    if (frontAccTrackPoly && frontAccSlotPoly) {
      mb.addTriangulatedZ(frontAccTrackPoly, [frontAccSlotPoly], wCore0, false);
    }
    idlerHexes.forEach((hex, i) => {
      mb.addTriangulatedZ(hex, [idlerBores[i]], wCore0, true);
    });
    vGuideCaptiveSlots.forEach((rec, i) => {
      mb.addTriangulatedZ(rec, [vGuideBores[i]], wCore0, true);
    });
    railHexes.forEach((hex, i) => {
      mb.addTriangulatedZ(hex, [railBores[i]], wCore0, true);
    });

    // Layer 1a [wCore0 .. wCovStep]: Deep open-top belt cover captive hex pockets (prints straight UP -> ZERO overhangs!)
    mb.addWallLoop(spineMidPoly, wCore0, wCovStep, false);
    h1a.forEach(h => mb.addWallLoop(h, wCore0, wCovStep, true));

    // Step at wCovStep: Belt cover captive M4 hex pockets step cleanly down to through-bores (-w = upward floor when printed!)
    coverHexes.forEach((hex, i) => {
      mb.addTriangulatedZ(hex, [coverHoles[i]], wCovStep, false);
    });

    // Layer 1b [wCovStep .. wCore1]
    mb.addWallLoop(spineMidPoly, wCovStep, wCore1, false);
    h1b.forEach(h => mb.addWallLoop(h, wCovStep, wCore1, true));

    // Transition at wCore1:
    //   - Primary & GT2 M5 leadscrew channels close (-w); gt2NutWindow stays open deeper to zFlangeStart!
    mb.addTriangulatedZ(leadChannelRect, [], wCore1, false);
    mb.addTriangulatedZ(gt2LeadUpperRect, [], wCore1, false);
    mb.addTriangulatedZ(gt2LeadLowerRect, [], wCore1, false);

    // Layer 3 [wCore1 .. zFlangeStart]
    mb.addWallLoop(spineOuterPoly, wCore1, zFlangeStart, false);
    h3.forEach(h => mb.addWallLoop(h, wCore1, zFlangeStart, true));

    // Transition at zFlangeStart:
    //   - wide motorBodyRecess steps down to pilotSlot + motorSlotTop + motorSlotBot (-w)
    //   - deep gt2NutWindow closes cleanly against the solid 4.0 mm motor flange (-w -> prints UPWARD floor!)
    mb.addTriangulatedZ(motorBodyRecess, [pilotSlot, motorSlotTop, motorSlotBot], zFlangeStart, false);
    mb.addTriangulatedZ(gt2NutWindow, [], zFlangeStart, false);

    // Layer 4 [zFlangeStart .. thick]: Motor flange + 3× self-centering 45-deg conical alignment sockets for 12_upper_belt_cover!
    if (params.includeBeltCover) {
      const ci = kin.beltCoverInterlock;
      const wCovCone = Math.max(zFlangeStart + 0.15, thick - (ci.socketStraightD + ci.socketConeD));
      const wCovStraight = thick - ci.socketStraightD;
      const coverSockets = kin.beltCoverBolts.map(b => makeCircle2D(b.y, b.z, ci.socketR, 22));

      mb.addWallLoop(spineOuterPoly, zFlangeStart, thick, false);
      h4NoCover.forEach(h => mb.addWallLoop(h, zFlangeStart, thick, true));
      coverHoles.forEach((hole, i) => {
        const sock = coverSockets[i];
        mb.addWallLoop(hole, zFlangeStart, wCovCone, true);
        addLoftWallLoop(mb, hole, sock, wCovCone, wCovStraight, true);
        mb.addWallLoop(sock, wCovStraight, thick, true);
      });
      mb.addTriangulatedZ(spineOuterPoly, [driveBearingHole, ...h4NoCover, ...coverSockets], thick, true);
    } else {
      mb.addWallLoop(spineOuterPoly, zFlangeStart, thick, false);
      h4.forEach(h => mb.addWallLoop(h, zFlangeStart, thick, true));
      mb.addTriangulatedZ(spineOuterPoly, [driveBearingHole, ...h4], thick, true);
    }

    mb.ensureOutwardWinding();

    // Flip so the flat outer belt-side flange (w = thick) rests flat on Z_print = 0,
    // and the wide motor pocket + GT2 M5 nut pocket open straight UP — ZERO supports!
    mb.rotateY(Math.PI);
    mb.translate(0, 0, thick);

    parts.push(createPart({
      id: 'cframe_drive_spine',
      name: `Unified C-Frame Belt-Drive Spine & Dual Tensioner Bulkhead (${params.bearingName})`,
      category: 'throat',
      filename: '03_cframe_drive_spine.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_GF_RED', '95–100°C HDT handles hot 775 motor flange directly, ultra-stiff glass-fiber reinforcement eliminates C-arch flex & belt-tension creep, low warp on H2S.'),
      assemblyTransform: {
        position: [kin.spineOuterX, 0, 0],
        rotation: SIDE_PROFILE_NEG
      },
      explodedOffset: [32, 0, 22],
      printOrientationNote: 'ABS-GF — Red (41200). Pre-oriented FLAT on its outer right flange (Z=0, 4–5 walls, 35–40% gyroid, hardened nozzle, ZERO supports!). Low-profile open-visibility unified spine (GT2-1140mm, compact 132° P6 nose, wide-open inner C-mouth, compact high-tucked fixed -X stabilizer socket, 4× identical 45° snap-latch pins, 4× curved arch keys, AND 100% drop-in compatibility with frozen 01b_rear_chassis_base.stl!)'
    }));

    // =========================================================================
    // 1b. PRINTABLE: Open-Visibility Double-Shear Left Axle Support Bridge (03b_cframe_left_bridge.stl)
    //     Compact 11.0 mm P6 nose + P9 upper-rear crown + wide-open inner C-mouth (no V-guide bosses!).
    //     Bottom mortise tenon drops 100% into FROZEN 01b_rear_chassis_base.stl!
    // =========================================================================
    {
      const mbLeft = new ManifoldMeshBuilder();
      const wWall = kin.leftBridgeWall;                 // 3.0 mm solid wall under M4 Nyloc nut seats
      const wPlate = kin.leftBridgeThick;               // 7.0 mm plate thickness
      const wDriveTop = wWall + kin.leftBridgeDrivePocketD; // Full-depth snap-fit outboard bearing collar
      const driveBossR = kin.bearingPocketR + 5.0;      // 5.0 mm radial wall around outboard drive bearing

      const yBridgeRear = kin.yBridgeRear;
      const lbTenonMinY = cm.leftSlotMinY + mTol;
      const lbTenonMaxY = cm.leftSlotMaxY - mTol;
      const yLeftFootRear = cm.yLeftFootRear;
      const zDriveTop = Math.max(pDrv.z + driveBossR + 2.5, p7.z + rBossIdler);
      const p5BridgeHalfW = Math.max(12.5, kin.idlerSocketR + 5.2);
      const zP5TowerTop = pt.zMax + Math.max(12.5, kin.idlerSocketR + 5.2);
      const yP6Left = p6.y - rBossP6;
      const zP6BridgeTop = p6.z + rBossP6;
      const zP6BridgeBot = p6.z - rBossP6;

      // Wide-open smooth inner C-mouth on -X (NO stabilizer boss, NO V-guide bosses -> floods cut zone with light,
      // and clears 06_full_splash_shroud's skin-tight 1.15 mm blade-hugging inner liner by >= +1.15 mm across ALL presets!)
      const rLeftInnerMouth = kin.bladeInnerR + 0.10; // ~71.3 mm (clears tucked 06 tip @ 70.05 mm & arch liner @ 68.65 mm cleanly!)
      const leftUpperArcMaxDeg = Math.round((p6.theta * 180) / Math.PI) - 5;
      const leftUpperInnerArcPts = [];
      for (let deg = leftUpperArcMaxDeg; deg >= 24; deg -= 10) {
        const a = (deg * Math.PI) / 180;
        const py = Math.cos(a) * rLeftInnerMouth;
        const pz = kin.bladeCenterZ + Math.sin(a) * rLeftInnerMouth;
        if (py < yInnerSpine - 4.0 && py > p6.y + 4.5) {
          leftUpperInnerArcPts.push({ x: py, y: pz, r: 10 });
        }
      }

      const bridgePoly = ensureCCW2D(filletPolygon2D([
        // Lower-front P1 nose & sweeping bottom belly rolling into flat P2 sump cradle seat [p2.y - 14 .. p2.y + 14]
        { x: yP1Front, y: p1.z - rBossIdler * 0.72, r: 16 },
        { x: p2.y - 28.0, y: zP2Bot, r: 22 },
        { x: p2.y - 14.0, y: zP2Bot, r: 0 },
        { x: p2.y + 14.0, y: zP2Bot, r: 0 },
        { x: p2.y + 28.0, y: zP2Bot, r: 22 },
        // Smooth lower-rear sweep past P3 clearing sump rear wall cleanly onto the dry rear deck (Z = tableBottomZ)
        { x: p3.y + rBossIdler + 5.0, y: p3.z - 10.0, r: 24 },
        { x: kin.sumpInnerMaxY - 3.0, y: zMotorDeck, r: 0 },
        // Integral 31.5 mm deep structural mortise tenon dropping straight into FROZEN 01b_rear_chassis_base.stl!
        { x: lbTenonMinY, y: zMotorDeck, r: 0 },
        { x: lbTenonMinY, y: zTenonBot + tCh, r: 0 },
        { x: lbTenonMinY + tCh, y: zTenonBot, r: 0 },
        { x: lbTenonMaxY - tCh, y: zTenonBot, r: 0 },
        { x: lbTenonMaxY, y: zTenonBot + tCh, r: 0 },
        { x: lbTenonMaxY, y: zMotorDeck, r: 0 },
        // Extended lower rear deck shoulder & smooth contoured waist clearing rear dowel & 06 shroud boot cleanly!
        ...(yLeftFootRear > yBridgeRear + 2.5
          ? [
              { x: yLeftFootRear, y: zMotorDeck, r: 0 },
              { x: yLeftFootRear, y: zMotorDeck + 7.2, r: 3.0 },
              { x: Math.min(yBridgeRear, p8.y + 11.8), y: zMotorDeck + 9.2, r: 5 },
              { x: Math.min(yBridgeRear, p8.y + 11.8), y: Math.max(zMotorDeck + 16.0, p8.z - 8.5), r: 8 },
              { x: yBridgeRear, y: p8.z, r: 8 }
            ]
          : [
              { x: Math.max(yBridgeRear, yLeftFootRear), y: zMotorDeck, r: 0 }
            ]
        ),
        // Upper-rear contour wrapping P7 & P9 (if active) cleanly inside 06_full_splash_shroud!
        ...(p9
          ? [
              { x: yBridgeRear, y: p7.z + 6.0, r: 10 },
              { x: Math.min(yBridgeRear, p9.y + rBossIdler), y: p9.z + rBossIdler, r: 15 }
            ]
          : [
              { x: yBridgeRear, y: zDriveTop, r: Math.min(16, Math.max(10, Math.floor(rBossIdler))) },
              { x: p7.y, y: zDriveTop, r: 14 }
            ]
        ),
        { x: pt.y + p5BridgeHalfW + (p9 ? 14.0 : 4.0), y: pt.zMin + (p9 ? 12.0 : -4.0), r: 22 },
        { x: pt.y + p5BridgeHalfW, y: zP5TowerTop, r: 11 },
        { x: pt.y - p5BridgeHalfW, y: zP5TowerTop, r: 11 },
        { x: pt.y - p5BridgeHalfW - 10.0, y: pt.zMin + 8.0, r: 20 },
        // Compact rounded P6 nose (true circular r=11 mm concentric boss inside tight-hugging 06 visor rP6In = 12.60 mm!)
        { x: p6.y + 6.0, y: zP6BridgeTop, r: 11 },
        { x: yP6Left, y: zP6BridgeTop, r: 11 },
        { x: yP6Left, y: zP6BridgeBot, r: 11 },
        { x: p6.y + 3.5, y: zP6BridgeBot, r: 9 },
        // Wide-open smooth inner C-mouth (ZERO V-guide bosses!)
        ...leftUpperInnerArcPts,
        { x: yInnerSpine, y: zUpperThroatCorner, r: 20 },
        { x: yInnerSpine, y: kin.tableTopZ + 2.0, r: 0 },
        { x: yInnerSpine, y: kin.tableBottomZ - 7.0, r: 0 },
        { x: yInnerSpine, y: zLowerThroatRoot, r: 20 },
        ...lowerInnerArcPts,
        { x: p1.y + 16.0, y: zP1Top, r: 14 },
        { x: yP1Front, y: zP1Top, r: 11 }
      ], 6));

      // Socket-accessible circular counterbores & tracks on -X Left Bridge (Ø14.0 mm for M4 / 7 mm socket!)
      // Both U-channel arches (19a/19b & 19c/19d) bolt independently sub-flush BEFORE lowering 03b -> zero rail holes in 03b!
      const idlerSockets = fixedIdlers.map(s => makeCircle2D(s.y, s.z, kin.idlerSocketR, 36));
      const vGuideSockets = [];

      // Vertical sliding axle slot + full socket-width Nyloc nut track at P5 (full 36 mm tensioner stroke!)
      const p5SlotBore = makeSlot2D(pt.y, pt.zMin, pt.y, pt.zMax, kin.idlerAxleClearanceR * 2, 10);
      const p5SlotSocketTrack = makeSlot2D(pt.y, pt.zMin - 1.0, pt.y, pt.zMax + 1.0, kin.idlerSocketDia, 16);

      // Horizontal M4 base-mortise cross-bolt bore pinning Left Axle Bridge tenon directly inside 01_water_sump_base!
      const lbCross = cm.crossBolts[0];
      const lbMortiseBore = makeCircle2D(lbCross.y, lbCross.z, kin.boltHoleR, 22);

      // Raised circular outboard bearing boss around P_drive (strictly inside bridgePoly!)
      const driveBossPoly = makeCircle2D(pDrv.y, pDrv.z, driveBossR, 48);

      const leftH0 = [driveCenterBore, ...idlerBores, p5SlotBore, ...vGuideBores, lbMortiseBore];
      const leftH1 = [driveBearingHole, ...idlerSockets, p5SlotSocketTrack, ...vGuideSockets, lbMortiseBore];

      // Layer 0 [0 .. wWall]: Solid inner support wall with precision axle through-bores & slots
      mbLeft.addTriangulatedZ(bridgePoly, leftH0, 0, false);
      mbLeft.addWallLoop(bridgePoly, 0, wWall, false);
      leftH0.forEach(h => mbLeft.addWallLoop(h, 0, wWall, true));

      // Step at wWall (all holes widen cleanly UPWARD in +w to full socket-clearance pockets -> ZERO overhangs!):
      mbLeft.addTriangulatedZ(driveBearingHole, [driveCenterBore], wWall, true);
      idlerSockets.forEach((sock, i) => mbLeft.addTriangulatedZ(sock, [idlerBores[i]], wWall, true));
      mbLeft.addTriangulatedZ(p5SlotSocketTrack, [p5SlotBore], wWall, true);
      vGuideSockets.forEach((sock, i) => mbLeft.addTriangulatedZ(sock, [vGuideBores[i]], wWall, true));

      // Layer 1 [wWall .. wPlate]: Recessed socket-accessible Nyloc nut pockets + P_drive bearing pocket lower section
      mbLeft.addWallLoop(bridgePoly, wWall, wPlate, false);
      leftH1.forEach(h => mbLeft.addWallLoop(h, wWall, wPlate, true));

      // Top of main bridge plate at wPlate (excluding raised P_drive boss island & all socket pockets!)
      const leftTopHoles = [driveBossPoly, ...idlerSockets, p5SlotSocketTrack, ...vGuideSockets, lbMortiseBore];
      mbLeft.addTriangulatedZ(bridgePoly, leftTopHoles, wPlate, true);

      // Layer 2 [wPlate .. wDriveTop]: Raised outboard bearing collar around P_drive w/ full-depth support-free 45° snap-fit lip!
      const outboardLipM = kin.leftBridgeDriveSnapMetrics;
      if (wDriveTop > wPlate + 0.2) {
        if (outboardLipM.active && (wDriveTop - wPlate) > outboardLipM.totalH + 0.4) {
          const wLipBot = wDriveTop - outboardLipM.totalH;
          const wCrestBot = wLipBot + outboardLipM.rampH;
          const wCrestTop = wDriveTop - outboardLipM.entryH;
          const driveLipPoly = makeCircle2D(pDrv.y, pDrv.z, outboardLipM.lipR, 48);
          const driveEntryPoly = makeCircle2D(pDrv.y, pDrv.z, outboardLipM.entryR, 48);
          mbLeft.addWallLoop(driveBossPoly, wPlate, wDriveTop, false);
          mbLeft.addWallLoop(driveBearingHole, wPlate, wLipBot, true);
          addLoftRingWall(mbLeft, driveBearingHole, driveLipPoly, wLipBot, wCrestBot, true);
          mbLeft.addWallLoop(driveLipPoly, wCrestBot, wCrestTop, true);
          addLoftRingWall(mbLeft, driveLipPoly, driveEntryPoly, wCrestTop, wDriveTop, true);
          mbLeft.addTriangulatedZ(driveBossPoly, [driveEntryPoly], wDriveTop, true);
        } else {
          mbLeft.addWallLoop(driveBossPoly, wPlate, wDriveTop, false);
          mbLeft.addWallLoop(driveBearingHole, wPlate, wDriveTop, true);
          mbLeft.addTriangulatedZ(driveBossPoly, [driveBearingHole], wDriveTop, true);
        }
      } else {
        mbLeft.addTriangulatedZ(driveBossPoly, [driveBearingHole], wPlate, true);
      }

      mbLeft.ensureOutwardWinding();
      // Mirror local X so SIDE_PROFILE_NEG maps local (-Y_saw, Z_saw, w) -> world (leftBridgeInnerX - w, +Y_saw, +Z_saw)
      mbLeft.transformInPlace((x, y, z) => [-x, y, z]);
      mbLeft.ensureOutwardWinding();

      parts.push(createPart({
        id: 'cframe_left_bridge',
        name: `Removable Double-Shear Left Axle Bridge (${params.bearingName})`,
        category: 'throat',
        filename: '03b_cframe_left_bridge.stl',
        mesh: mbLeft,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_GF_RED', 'Matched glass-fiber stiffness & thermal expansion with right C-frame spine for rigid zero-creep double-shear axle clamping.', { alt: true }),
        cutawayGroup: true,
        assemblyTransform: {
          position: [kin.leftBridgeInnerX, 0, 0],
          rotation: SIDE_PROFILE_NEG
        },
        explodedOffset: [-78, 0, 12],
        printOrientationNote: 'ABS-GF — Red (41200). Pre-oriented FLAT on its inner pulley-facing side (Z=0, 4–5 walls, 35% gyroid — ZERO supports!). All recessed Nyloc nut pockets & slots are sized for standard 6-point sockets (Ø14 mm for M4 / 7 mm socket) while the right spine holds every bolt head captive anti-rotation. Integral 31.5 mm rear tenon drops directly into 01_water_sump_base.stl.'
      }));
    }
  }

  // =========================================================================
  // 2. PRINTABLE: Long-Travel Primary C-Belt Tensioner Sliding Block (holds P5 + captive M5×65 stud head!)
  //    Prints flat on Z=0 (outer +X retaining flange down, captive M5 hex-head T-pocket facing UP — ZERO supports!).
  //    Block thickness = spineThick + 0.35 mm so tightening P5's axle bolt NEVER binds against the spine!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const tol = params.slidingClearance;
    const pt = kin.primaryTensioner;
    const hw = (pt.slotW - 2 * tol) * 0.5;
    const vBot = -pt.blockBotH;
    const vTop = +pt.blockTopH;
    const vHeadBot = pt.headPocketBot;
    const vHeadTop = pt.headPocketTop;
    const neckHW = 2.85;
    const headHW = 4.25;

    const flangeT = 3.0;
    const blockThick = kin.spineThick + 0.35; // 0.35 mm proud on -X side so P5 bolt clamps spacer without pinching spine!
    const totalW = flangeT + blockThick;
    const wLeadCenter = (kin.spineOuterX + flangeT) - kin.leadCenterX;
    // Recessed outer hex bolt-head floor aligned with the spine's fixed-idler hex seat (spineInnerX + wCore0)
    // so P5 uses the EXACT same double-shear M4×30 axle bolt as P1, P2, P3, P4, and P6!
    const wHexFloor = (kin.spineOuterX + flangeT) - kin.axleHeadSeatX;
    // Full >= 5.0 mm depth past wLeadCenter clears M5 hex bolt-head corners (4.62 mm + 0.38 mm FDM margin!)
    const wPocketFloor = Math.max(flangeT + 2.0, Math.min(wHexFloor - 0.6, totalW - 6.0, wLeadCenter - 5.0));

    const fhw = hw + 3.2;
    const fvBot = vBot - 2.2;
    const fvTop = vTop + 2.2;
    const ch = 1.6;

    const flangePoly = ensureCCW2D([
      { x: -fhw + ch, y: fvBot },
      { x:  fhw - ch, y: fvBot },
      { x:  fhw,      y: fvBot + ch },
      { x:  fhw,      y: fvTop - ch },
      { x:  fhw - ch, y: fvTop },
      { x: -fhw + ch, y: fvTop },
      { x: -fhw,      y: fvTop - ch },
      { x: -fhw,      y: fvBot + ch }
    ]);

    // Sliding body with exact collinear split vertices at (±neckHW, vTop) matching headTNotch & bodyNotched!
    const bodySolid = ensureCCW2D([
      { x: -hw,     y: vBot },
      { x:  hw,     y: vBot },
      { x:  hw,     y: vTop },
      { x:  neckHW, y: vTop },
      { x: -neckHW, y: vTop },
      { x: -hw,     y: vTop }
    ]);

    const bodyNotched = ensureCCW2D([
      { x: -hw,     y: vBot },
      { x:  hw,     y: vBot },
      { x:  hw,     y: vTop },
      { x:  neckHW, y: vTop },
      { x:  neckHW, y: vHeadTop },
      { x:  headHW, y: vHeadTop },
      { x:  headHW, y: vHeadBot },
      { x: -headHW, y: vHeadBot },
      { x: -headHW, y: vHeadTop },
      { x: -neckHW, y: vHeadTop },
      { x: -neckHW, y: vTop },
      { x: -hw,     y: vTop }
    ]);

    const headTNotch = ensureCCW2D([
      { x: -neckHW, y: vTop },
      { x:  neckHW, y: vTop },
      { x:  neckHW, y: vHeadTop },
      { x:  headHW, y: vHeadTop },
      { x:  headHW, y: vHeadBot },
      { x: -headHW, y: vHeadBot },
      { x: -headHW, y: vHeadTop },
      { x: -neckHW, y: vHeadTop }
    ]);

    const axleBore = makeCircle2D(0, 0, kin.idlerAxleClearanceR, 32);
    const axleHex = makeHex2D(0, 0, kin.idlerHexAF);

    // Layer 0 [0 .. flangeT]: Outer +X retaining flange with recessed hex bolt-head socket
    mb.addTriangulatedZ(flangePoly, [axleHex], 0, false);
    mb.addWallLoop(flangePoly, 0, flangeT, false);
    mb.addWallLoop(axleHex, 0, flangeT, true);

    // Step at flangeT: Flange steps inward to rectangular sliding body
    mb.addTriangulatedZ(flangePoly, [bodySolid], flangeT, true);

    // Layer 1 [flangeT .. wPocketFloor]: Solid lower sliding body below captive M5 hex-head pocket
    mb.addWallLoop(bodySolid, flangeT, wPocketFloor, false);
    mb.addWallLoop(axleHex, flangeT, wPocketFloor, true);

    // Step at wPocketFloor: Captive M5 hex-head T-pocket opens UP (+w — zero overhangs!)
    mb.addTriangulatedZ(headTNotch, [], wPocketFloor, true);

    // Layer 2 [wPocketFloor .. wHexFloor]: Open M5 T-pocket + recessed axle hex pocket
    mb.addWallLoop(bodyNotched, wPocketFloor, wHexFloor, false);
    mb.addWallLoop(axleHex, wPocketFloor, wHexFloor, true);

    // Step at wHexFloor: Hex bolt-head recess steps inward to axleBore (faces -w into hex socket!)
    mb.addTriangulatedZ(axleHex, [axleBore], wHexFloor, false);

    // Layer 3 [wHexFloor .. totalW]: Sliding body with axle bore + top cap
    mb.addWallLoop(bodyNotched, wHexFloor, totalW, false);
    mb.addWallLoop(axleBore, wHexFloor, totalW, true);
    mb.addTriangulatedZ(bodyNotched, [axleBore], totalW, true);

    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'upper_tensioner_block',
      name: `Primary C-Belt Tensioner Sliding Block (P5, ${pt.strokeMm.toFixed(0)} mm Stroke)`,
      category: 'throat',
      filename: '04_upper_tensioner_block.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_BLACK', 'Smooth unfilled ABS slides smoothly inside the ABS-GF spine track without fiber-on-fiber galling, and resists M5 belt-tension creep.'),
      assemblyTransform: {
        position: [kin.spineOuterX + flangeT, pt.y, pt.zActive],
        rotation: SIDE_PROFILE_NEG
      },
      explodedOffset: [42, 6, 48],
      printOrientationNote: 'ABS — Black (40101). Print flat on Z=0 (5 walls, 40% gyroid, outer flange down, captive M5 hex-head T-pocket UP — ZERO supports!). Smooth unfilled ABS slides cleanly in the ABS-GF spine slot.'
    }));
  }

  // =========================================================================
  // 3. PRINTABLE: Tall Enclosed ABS Knurled M5 Primary C-Belt Tensioner Nut-Knob
  //    Redesigned for on-hand M5×30 Hex + 1.0 mm Steel M5 Washer + 3.9 mm M5 Hex Nut!
  //    Bottom-entry snug M5 hex pocket seats the steel M5 nut directly metal-on-metal on top of
  //    the steel M5 washer (zero ABS thrust creep!) with a 42.7° conical internal roof lofting
  //    cleanly to the Ø6.2 mm stud sleeve — 100% support-free, zero bridges!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const washerT = kin.fasteners?.[5]?.washerH || 1.0;
    const zHexTop = 4.4;     // Seats verified 3.9 mm M5 hex nut flush on top of 1.0 mm steel M5 washer!
    const zConeTop = 6.2;    // 42.7° self-supporting internal hex-to-circle roof loft (ZERO bridge, ZERO supports!)
    const zStemTop = 7.9;    // Straight Ø13.6 mm stem clears 06_full_splash_shroud's +6.0 mm bayonet lift!
    const bevelH = 6.7;      // 45° self-supporting conical flare from stemR (6.8) -> outerR (13.5)!
    const zBevelTop = zStemTop + bevelH; // 14.6 mm
    const totalH = 24.0;     // Encloses the M5×30 stud cleanly across the full 0..15 mm tensioner stroke!
    const stemR = 6.8;
    const outerR = 13.5;
    const fluteDepth = 1.4;
    const flutes = 16;
    const hexAF = 8.25;      // Snug press-fit over verified 8.0 mm M5 hex nut!
    const wellR = 3.10;      // Ø6.2 mm stud sleeve clearing M5 stud cleanly
    const segs = flutes * 4;

    const makeFlutedRing = (rMax, depth) => {
      const pts = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const r = rMax - depth * 0.5 * (1 - Math.cos(flutes * a));
        pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
      }
      return ensureCCW2D(pts);
    };

    // Subdivide 6-sided hex into 24 CCW vertices matching 24-vertex wellPoly 1-to-1 for watertight 42.7° roof loft!
    const rawHex6 = makeHex2D(0, 0, hexAF);
    const hexPoly24 = [];
    for (let i = 0; i < 6; i++) {
      const p0 = rawHex6[i];
      const p1 = rawHex6[(i + 1) % 6];
      for (let k = 0; k < 4; k++) {
        const t = k / 4;
        hexPoly24.push({ x: p0.x + t * (p1.x - p0.x), y: p0.y + t * (p1.y - p0.y) });
      }
    }
    const wellPoly24 = [];
    for (let i = 0; i < 24; i++) {
      const a = Math.atan2(hexPoly24[i].y, hexPoly24[i].x);
      wellPoly24.push({ x: Math.cos(a) * wellR, y: Math.sin(a) * wellR });
    }

    const stemRing = makeFlutedRing(stemR, 0);
    const gripRing = makeFlutedRing(outerR, fluteDepth);
    const topChamfRing = makeFlutedRing(outerR - 1.0, fluteDepth * 0.6);
    const zChamfBot = totalH - 1.0;

    // Layer 0 [0 .. zHexTop]: Straight stem with bottom-entry snug M5 hex nut pocket
    mb.addTriangulatedZ(stemRing, [hexPoly24], 0, false);
    mb.addWallLoop(stemRing, 0, zHexTop, false);
    mb.addWallLoop(hexPoly24, 0, zHexTop, true);

    // Layer 1 [zHexTop .. zConeTop]: 42.7° internal conical loft from M5 hex socket to Ø6.2 mm stud sleeve!
    mb.addWallLoop(stemRing, zHexTop, zConeTop, false);
    addLoftWallLoop(mb, hexPoly24, wellPoly24, zHexTop, zConeTop, true);

    // Layer 2 [zConeTop .. zStemTop]: Straight stem clearing 06_full_splash_shroud's +6.0 mm bayonet lift!
    mb.addWallLoop(stemRing, zConeTop, zStemTop, false);
    mb.addWallLoop(wellPoly24, zConeTop, zStemTop, true);

    // Layer 3 [zStemTop .. zBevelTop]: 45° self-supporting outward flare to full knurled grip!
    addLoftWallLoop(mb, stemRing, gripRing, zStemTop, zBevelTop, false);
    mb.addWallLoop(wellPoly24, zStemTop, zBevelTop, true);

    // Layer 4 [zBevelTop .. zChamfBot]: Tall knurled ABS grip + enclosed stud sleeve
    mb.addWallLoop(gripRing, zBevelTop, zChamfBot, false);
    mb.addWallLoop(wellPoly24, zBevelTop, zChamfBot, true);

    // Layer 5 [zChamfBot .. totalH]: Top bevel + top cap
    addLoftWallLoop(mb, gripRing, topChamfRing, zChamfBot, totalH, false);
    mb.addWallLoop(wellPoly24, zChamfBot, totalH, true);
    mb.addTriangulatedZ(topChamfRing, [wellPoly24], totalH, true);

    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    parts.push(createPart({
      id: 'tensioner_knob',
      name: 'Tall Enclosed ABS Primary C-Belt Tensioner Nut-Knob (M5×30)',
      category: 'throat',
      filename: '05_tensioner_knob.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_BLACK', 'Zero creep under continuous primary C-belt tension; bottom hex pocket seats the steel M5 nut directly metal-on-metal on the 1.0 mm steel M5 washer so on-hand M5×30 Hex engages 100% across the full 15 mm stroke.'),
      assemblyTransform: {
        position: [kin.leadCenterX, kin.primaryTensioner.y, kin.cframeTopZ + washerT],
        rotation: [0, 0, 0]
      },
      explodedOffset: [0, 8, 86],
      printOrientationNote: 'ABS — Black (40101). Print right-side UP on Z=0 (5 walls, 40% infill, ZERO supports — 42.7° internal nut roof & 45° base flare print cleanly!). Press an M5 hex nut snugly into the bottom hex socket, place an M5 steel washer on the spine top, and spin CW onto the M5×30 stud.'
    }));
  }

  // =========================================================================
  // 4. PRINTABLE (Optional): Straight-On +X Click-On Tight-Hugging Wet-Belt Splash Shroud
  //    (06_full_splash_shroud.stl — ZERO downward slotting, ZERO bolts, ZERO tools!)
  //    - Skin-tight concentric P6 visor (rIn = 12.60 mm, rOut = 15.20 mm) wraps ~242° all the
  //      way underneath compact Ø18 mm P6 right up to the exiting blade (+3.8 mm clear!) while
  //      staying +11.5 mm BEHIND frontCutY -> >90° vertical top-down sightline to cutting surface!
  //    - 3× Through-Boss Symmetric Twin-Jaw XY-Plane Compliant Snap Clips (b0, b1, b2) clicking
  //      straight RIGHT (+X) onto 03's rigid 45° ABS-GF detent pins (0.6% strain, ~35 N hold,
  //      100% waterproof unbroken inner belt-chamber wall, 0.0 mm² > 45° overhang!)
  //    - 1× Rear-Lower Blind Conical Alignment Dowel Socket (b3) + flush 0.15 mm rear motor seal!
  //    - High-swept -X sidewall & sleek circular inner-C splash liner hugging 19c/19d cleanly!
  //    Prints FLAT on its smooth -X sidewall at Z=0 (ZERO supports, <= 45.0° max overhang!).
  // =========================================================================
  if (params.includeSplashHood) {
    const mb = new ManifoldMeshBuilder();
    const sh = kin.fullSplashShroud;
    const bn = sh.bayonet;
    const dw = sh.dowel;
    const p6 = kin.p6;
    const p7 = kin.p7;
    const p9 = kin.p9 || null;
    const pDrv = kin.pDrive;
    const pt = kin.primaryTensioner;
    const allPins = kin.splashGuardBolts;
    const b0 = allPins[0];
    const b1 = allPins[1];
    const bRearUp = allPins.find(b => b.role === 'rear_upper') || null;
    const bRearLow = allPins.find(b => b.role === 'rear_lower') || null;
    const snapPins = allPins.filter(b => b.type !== 'dowel');
    const dowelPins = allPins.filter(b => b.type === 'dowel');
    // 06-only wall thickness: 1.0 mm physical walls (rear/boot/P6/P5 outer surfaces move
    // inward from the 2.6 mm kinematics values; all inner clearances unchanged). Kinematics
    // keep sh.wallT = 2.6 so frozen 03/01b geometry is untouched.
    const wallT = 1.0;

    // Local print Z (= world X - sh.outerLeftX) — UNBROKEN full depth wSide..wSpineRight around entire perimeter!
    const wSide = sh.sideWallT;
    const wSpineRight = sh.roofRightX - sh.outerLeftX;

    // Twin-jaw XY-plane snap-clip Z-stack (ALL moving faces at exact 45.0° -> ZERO supports!)
    const clipRWide = bn.slotEntryR;   // 3.92 mm (clears 3.70 mm mushroom head by +0.22 mm!)
    const clipRLock = bn.slotNeckR;    // 3.15 mm (snugly locks 3.00 mm pin neck!)
    const clipREntry = Number(Math.min(clipRWide - 0.10, clipRLock + 0.45).toFixed(2)); // 3.60 mm 45° lead-in!
    const clipNIn = 3.70;
    const clipBeamT = bn.beamThick || 1.40;
    const clipNOut = Number((clipNIn + clipBeamT).toFixed(2)); // 5.10 mm
    const clipNRel = Number((clipNOut + (bn.reliefGap || 1.25)).toFixed(2)); // 6.35 mm
    const clipSRoot = -(bn.beamLen || 15.0); // -15.0 mm cantilever root
    const clipSTipIn = 4.2;
    const clipSTipOut = 5.2;

    const wBarbTop = wSpineRight - (bn.neckH - 0.20);                    // Stops cleanly at pin neck end (+0.20 mm axial/radial flare clearance!)
    const wBarbBot = wBarbTop - (clipRWide - clipRLock);                 // Exact 45.0° barb ramp (0.77 mm)!
    const wEntryBot = wSpineRight - (clipREntry - clipRLock);            // Exact 45.0° entry chamfer (0.45 mm)!

    // Rear-lower blind conical dowel socket Z-stack (ZERO supports!)
    const wDowelFloor = Math.max(wSide + 1.5, wSpineRight - (dw.totalH + 0.65));
    const dowelChamf = 0.40;
    const wDowelEntry = wSpineRight - dowelChamf;

    /**
     * Builds exact 1-to-1 vertex-matched CCW single-polygon cavities `{ wide, locked, entry }`
     * for a through-boss symmetric twin-jaw XY-plane compliant snap clip centered on `pin`.
     * Local (t, n) is right-handed (det = +1) so CCW local vertices map to CCW (Y_saw, Z_saw).
     * Pass `flip180 = true` to rotate 180° (root toward +t, short tip toward -t; det stays +1!).
     */
    const makeTwinJawSnapClipPolys = (pin, flip180 = false) => {
      const sgn = flip180 ? -1 : 1;
      const tx = sgn * pin.tx, ty = sgn * pin.ty;
      const nx = sgn * pin.nx, ny = sgn * pin.ny;
      const toWorld = (s, n) => ({
        x: pin.y + s * tx + n * nx,
        y: pin.z + s * ty + n * ny
      });
      const buildForR = (r) => {
        const pts = [];
        const arcSegs = 10;
        const sArmEnd = -4.2;
        // 1. -n straight arm inner face (left to right)
        pts.push(toWorld(clipSRoot, -clipNIn));
        pts.push(toWorld(sArmEnd, -clipNIn));
        // 2. -n 90° circular jaw cradle (-135° -> -45°)
        for (let k = 0; k <= arcSegs; k++) {
          const a = ((-135 + (90 * k) / arcSegs) * Math.PI) / 180;
          pts.push(toWorld(Math.cos(a) * r, Math.sin(a) * r));
        }
        // 3. Wrap cleanly around -n free jaw tip into -n outer relief slot
        pts.push(toWorld(clipSTipIn, -clipNIn));
        pts.push(toWorld(clipSTipIn, -clipNOut));
        pts.push(toWorld(clipSRoot, -clipNOut));
        pts.push(toWorld(clipSRoot, -clipNRel));
        pts.push(toWorld(clipSTipOut, -clipNRel));
        // 4. Front end clearance connecting -n relief slot to +n relief slot
        pts.push(toWorld(clipSTipOut, +clipNRel));
        // 5. +n outer relief slot back to root & around +n free jaw tip
        pts.push(toWorld(clipSRoot, +clipNRel));
        pts.push(toWorld(clipSRoot, +clipNOut));
        pts.push(toWorld(clipSTipIn, +clipNOut));
        pts.push(toWorld(clipSTipIn, +clipNIn));
        // 6. +n 90° circular jaw cradle (+45° -> +135°)
        for (let k = 0; k <= arcSegs; k++) {
          const a = ((45 + (90 * k) / arcSegs) * Math.PI) / 180;
          pts.push(toWorld(Math.cos(a) * r, Math.sin(a) * r));
        }
        // 7. +n straight arm inner face back to root
        pts.push(toWorld(sArmEnd, +clipNIn));
        pts.push(toWorld(clipSRoot, +clipNIn));
        return pts;
      };
      return {
        wide: buildForR(clipRWide),
        locked: buildForR(clipRLock),
        entry: buildForR(clipREntry)
      };
    };

    // Helper: fillets an OPEN chain of control points [{x, y, r}, ...] while keeping its first & last endpoints exact!
    const filletOpenChain = (ctrlPts, segs = 6) => {
      if (ctrlPts.length <= 2) return ctrlPts.map(p => ({ x: p.x, y: p.y }));
      const out = [{ x: ctrlPts[0].x, y: ctrlPts[0].y }];
      for (let i = 1; i < ctrlPts.length - 1; i++) {
        const prev = ctrlPts[i - 1];
        const cur = ctrlPts[i];
        const next = ctrlPts[i + 1];
        const rReq = cur.r || 0;
        const v1x = prev.x - cur.x, v1y = prev.y - cur.y;
        const v2x = next.x - cur.x, v2y = next.y - cur.y;
        const l1 = Math.hypot(v1x, v1y);
        const l2 = Math.hypot(v2x, v2y);
        if (rReq <= 0.1 || l1 < 1e-3 || l2 < 1e-3) {
          out.push({ x: cur.x, y: cur.y });
          continue;
        }
        const u1x = v1x / l1, u1y = v1y / l1;
        const u2x = v2x / l2, u2y = v2y / l2;
        const dot = Math.max(-0.9999, Math.min(0.9999, u1x * u2x + u1y * u2y));
        const ang = Math.acos(dot);
        if (ang > Math.PI - 0.03 || ang < 0.03) {
          out.push({ x: cur.x, y: cur.y });
          continue;
        }
        const halfTan = Math.tan(ang * 0.5);
        const maxTrim = Math.min(l1, l2) * 0.44;
        const trim = Math.min(maxTrim, rReq / halfTan);
        const rEff = trim * halfTan;
        if (rEff < 0.15) {
          out.push({ x: cur.x, y: cur.y });
          continue;
        }
        const t1x = cur.x + u1x * trim, t1y = cur.y + u1y * trim;
        const t2x = cur.x + u2x * trim, t2y = cur.y + u2y * trim;
        const cross = u1x * u2y - u1y * u2x;
        const n1x = cross > 0 ? -u1y : u1y;
        const n1y = cross > 0 ? u1x : -u1x;
        const cx = t1x + n1x * rEff;
        const cy = t1y + n1y * rEff;
        const a0 = Math.atan2(t1y - cy, t1x - cx);
        let a1 = Math.atan2(t2y - cy, t2x - cx);
        let da = a1 - a0;
        if (cross > 0) {
          while (da > 0) da -= Math.PI * 2;
          while (da < -Math.PI * 2) da += Math.PI * 2;
        } else {
          while (da < 0) da += Math.PI * 2;
          while (da > Math.PI * 2) da -= Math.PI * 2;
        }
        for (let k = 0; k <= segs; k++) {
          const a = a0 + (k / segs) * da;
          out.push({ x: cx + Math.cos(a) * rEff, y: cy + Math.sin(a) * rEff });
        }
      }
      const last = ctrlPts[ctrlPts.length - 1];
      out.push({ x: last.x, y: last.y });
      return out;
    };

    // 1. Skin-Tight Concentric P6 Front Visor Arc (wraps ~255° underneath compact P6 right up to 1.15 mm of exiting blade!)
    const rP6In = sh.p6InR;     // 11.75 mm (+0.75 mm over 03/03b P6 boss & +0.85 mm over compact P6 flange!)
    const rP6Out = sh.p6OutR - (sh.wallT - wallT);   // 12.75 mm at 1.0 mm wall -> front-most point Y = -60.6 mm (+12.4 mm BEHIND blade cut edge!)
    const dP6Center = Math.hypot(p6.y, p6.z - kin.bladeCenterZ);
    const aToBladeCenter = Math.atan2(kin.bladeCenterZ - p6.z, -p6.y); // ~ -56° = 304°
    const bladeSafeR = kin.bladeR + 1.15; // Skin-tight 1.15 mm radial clearance right against exiting diamond blade!
    const cosPhiBlade = Math.max(-0.95, Math.min(0.95,
      (dP6Center * dP6Center + rP6Out * rP6Out - bladeSafeR * bladeSafeR) / (2 * dP6Center * rP6Out)
    ));
    const phiBlade = Math.acos(cosPhiBlade);
    const aP6Bot = (aToBladeCenter + Math.PI * 2) - phiBlade; // ~ 255° (hugs right up to exiting blade!)
    const aP6FrontNorm = Math.atan2(b0.ny, b0.nx);
    const aP6Top = (aP6FrontNorm < 0 ? aP6FrontNorm + Math.PI * 2 : aP6FrontNorm) - (4 * Math.PI) / 180; // ~ 156°
    const visorSegs = 16;

    const tipLipPt = {
      x: p6.y + Math.cos(aP6Bot) * rP6In,
      y: p6.z + Math.sin(aP6Bot) * rP6In
    };
    const visorOutArc = [];
    const visorInArc = [];
    for (let i = 0; i <= visorSegs; i++) {
      const a = aP6Bot + (i / visorSegs) * (aP6Top - aP6Bot);
      visorOutArc.push({ x: p6.y + Math.cos(a) * rP6Out, y: p6.z + Math.sin(a) * rP6Out });
      visorInArc.push({ x: p6.y + Math.cos(a) * rP6In, y: p6.z + Math.sin(a) * rP6In });
    }

    // Front twin-jaw snap-clip boss bounds enclosing BOTH b0 (rotated 180°, root toward b1!) & b1 (root toward b0!)
    // Keeps BOTH outer ends sleek (+8.4 mm tip margin) for maximum sightline behind blade!
    const clipBossN = clipNRel + 2.5; // 8.85 mm per side (still +2.55 mm clear of moving primary C-belt!)
    const clipBossBack = Math.abs(clipSRoot) + 3.2; // 18.2 mm past root (for single-pin rear_upper)
    const clipBossFwd = clipSTipOut + 3.2;          // 8.4 mm past tip
    const ptPin = (pin, s, n) => ({
      x: pin.y + s * pin.tx + n * pin.nx,
      y: pin.z + s * pin.ty + n * pin.ny
    });

    const earOut0 = ptPin(b0, -clipBossFwd, +clipBossN);
    const earOut1 = ptPin(b1, +clipBossFwd, +clipBossN);
    const earIn0 = ptPin(b0, -clipBossFwd, -clipBossN);
    const earIn1 = ptPin(b1, +clipBossFwd, -clipBossN);

    // Full-stroke P5 roof crown (clears P5 across full 15 mm stroke & stays strictly below 05_tensioner_knob!)
    const p5CrownFlangeR = kin.p5BeltFlangeR || kin.idlerBeltFlangeR;
    const yP5L = pt.y - (p5CrownFlangeR + 4.0);
    const yP5R = pt.y + (p5CrownFlangeR + 4.0);
    const zP5In = sh.p5InZ;
    const zP5Out = sh.p5OutZ - (sh.wallT - wallT);   // 1.0 mm crown wall (inner clearance unchanged)

    // Upper-rear snap-clip boss bounds around Pin #3 (bRearUp, between P5 & P9/P7!)
    const rearUpOut0 = bRearUp ? ptPin(bRearUp, -clipBossBack, +clipBossN) : null;
    const rearUpOut1 = bRearUp ? ptPin(bRearUp, +clipBossFwd, +clipBossN) : null;
    const rearUpIn0 = bRearUp ? ptPin(bRearUp, -clipBossBack, -clipBossN) : null;
    const rearUpIn1 = bRearUp ? ptPin(bRearUp, +clipBossFwd, -clipBossN) : null;

    // Smooth upper-rear crown arc wrapping P9 (when active) or P7 cleanly down into the FULL-DEPTH flush rear wall!
    const rP7In = sh.p7InR;
    const yRearIn = p7.y + rP7In;
    const yRearOut = yRearIn + wallT;
    const rearCornerSt = p9 || p7;
    const rRearCornerIn = yRearIn - rearCornerSt.y;
    const rRearCornerOut = rRearCornerIn + wallT;
    const aRearStart = !p9
      ? (88 * Math.PI) / 180
      : (bRearUp
          ? Math.max((68 * Math.PI) / 180, Math.min((78 * Math.PI) / 180, Math.atan2(bRearUp.ny, bRearUp.nx)))
          : (68 * Math.PI) / 180);
    const rearCornerOutArc = [];
    const rearCornerInArc = [];
    for (let i = 0; i <= 8; i++) {
      const a = aRearStart + (i / 8) * (0 - aRearStart);
      rearCornerOutArc.push({ x: rearCornerSt.y + Math.cos(a) * rRearCornerOut, y: rearCornerSt.z + Math.sin(a) * rRearCornerOut });
      rearCornerInArc.push({ x: rearCornerSt.y + Math.cos(a) * rRearCornerIn, y: rearCornerSt.z + Math.sin(a) * rRearCornerIn });
    }

    // Rear lower overlap boot + matching 4th twin-jaw snap-clip boss (Pin #4, bRearLow — identical to Pins #1–#3!)
    const yBootIn = Math.max(yRearIn, sh.bootInY);
    const yBootOut = yBootIn + wallT;
    const zBootStep = sh.bootStepZ;
    const zBootBot = sh.bootBotZ;
    const hasBootStep = (yBootIn > yRearIn + 0.5);

    const rearLowerOutPts = [];
    const rearIsSnap = !!(bRearLow && bRearLow.type !== 'dowel');
    const dwPad = dw.socketR + 2.2;
    const yPin4In = bRearLow
      ? (rearIsSnap ? Math.min(yRearIn, bRearLow.y - clipBossN) : Math.min(yRearIn, bRearLow.y - dw.socketR - 1.8))
      : yRearIn;
    if (bRearLow && rearIsSnap) {
      const yEarOut = Math.max(yBootOut, bRearLow.y + clipBossN);
      const zEarTop = bRearLow.z + clipBossBack;
      const zEarBot = bRearLow.z - clipBossFwd;
      const zEarTopBlend = Math.min(rearCornerSt.z - 2.0, zEarTop + 5.5);
      const zEarBotBlend = Math.max(zBootBot + 6.5, zEarBot - 4.5);
      rearLowerOutPts.push(
        { x: yRearOut, y: zEarTopBlend, r: 4.0 },
        { x: yEarOut,  y: zEarTop,      r: 3.5 },
        { x: yEarOut,  y: zEarBot,      r: 3.5 },
        ...(yEarOut > yBootOut + 0.5 ? [{ x: yBootOut, y: zEarBotBlend, r: 3.5 }] : []),
        { x: yBootOut, y: zBootBot,     r: 0 }
      );
    } else if (bRearLow) {
      const yEarOut = Math.max(yBootOut, bRearLow.y + dwPad);
      const zEarTop = Math.min(kin.gt2Tensioner.recessZMin - 1.8, bRearLow.z + dwPad + 1.0);
      const zEarBot = Math.max(zBootBot + 2.5, bRearLow.z - dwPad - 1.0);
      rearLowerOutPts.push(
        { x: yRearOut, y: Math.min(kin.gt2Tensioner.recessZMin - 0.4, zEarTop + 2.8), r: 3.0 },
        { x: yEarOut,  y: zEarTop,       r: 3.5 },
        { x: yEarOut,  y: zEarBot,       r: 3.5 },
        ...(yEarOut > yBootOut + 0.6 ? [{ x: yBootOut, y: Math.max(zBootBot + 1.5, zEarBot - 3.5), r: 3.0 }] : []),
        { x: yBootOut, y: zBootBot,      r: 0 }
      );
    } else if (hasBootStep) {
      rearLowerOutPts.push(
        { x: yRearOut, y: zBootStep + wallT, r: 3.0 },
        { x: yBootOut, y: zBootStep + wallT, r: 3.0 },
        { x: yBootOut, y: zBootBot,          r: 0 }
      );
    } else {
      rearLowerOutPts.push({ x: yRearOut, y: zBootBot, r: 0 });
    }

    const rearPinInRelief = bRearLow && (yPin4In < yRearIn - 0.35);
    const rearTailIn = (rearPinInRelief && rearIsSnap)
      ? [
          { x: yRearIn, y: Math.min(rearCornerSt.z - 2.0, bRearLow.z + clipBossBack + 3.5) },
          { x: yPin4In, y: bRearLow.z + clipBossBack },
          { x: yPin4In, y: bRearLow.z - clipBossFwd },
          ...(hasBootStep
            ? [
                { x: yRearIn, y: Math.max(zBootStep + 0.8, bRearLow.z - clipBossFwd - 3.0) },
                { x: yRearIn, y: zBootStep },
                { x: yBootIn, y: zBootStep },
                { x: yBootIn, y: zBootBot }
              ]
            : [
                { x: yRearIn, y: Math.max(zBootBot + 2.0, bRearLow.z - clipBossFwd - 3.0) },
                { x: yRearIn, y: zBootBot }
              ])
        ]
      : (rearPinInRelief
          ? [
              { x: yRearIn, y: Math.min(kin.gt2Tensioner.recessZMin - 1.5, bRearLow.z + dwPad + 2.0) },
              { x: yPin4In, y: bRearLow.z + dwPad * 0.7 },
              { x: yPin4In, y: bRearLow.z - dwPad * 0.7 },
              { x: yPin4In, y: zBootStep },
              { x: yBootIn, y: zBootStep },
              { x: yBootIn, y: zBootBot }
            ]
          : (hasBootStep
              ? [
                  { x: yRearIn, y: zBootStep },
                  { x: yBootIn, y: zBootStep },
                  { x: yBootIn, y: zBootBot }
                ]
              : [{ x: yRearIn, y: zBootBot }]));

    // Smoothly filleted continuous upper arch flowing from compact P6 visor -> b0/b1 boss -> P5 crown -> b2 boss -> P9/P7!
    const upperArchOutCtrl = [
      { x: visorOutArc[visorOutArc.length - 1].x, y: visorOutArc[visorOutArc.length - 1].y, r: 0 },
      { x: earOut0.x, y: earOut0.y, r: 10 },
      { x: earOut1.x, y: earOut1.y, r: 8 },
      { x: yP5L - 5.0, y: zP5Out, r: 12 },
      { x: yP5R + 5.0, y: zP5Out, r: 12 },
      ...(bRearUp
        ? [
            { x: rearUpOut0.x, y: rearUpOut0.y, r: 6 },
            { x: rearUpOut1.x, y: rearUpOut1.y, r: 6 }
          ]
        : []),
      { x: rearCornerOutArc[0].x, y: rearCornerOutArc[0].y, r: 0 }
    ];
    const upperArchInCtrl = [
      { x: visorInArc[visorInArc.length - 1].x, y: visorInArc[visorInArc.length - 1].y, r: 0 },
      { x: earIn0.x, y: earIn0.y, r: 4 },
      { x: earIn1.x, y: earIn1.y, r: 5 },
      { x: yP5L, y: zP5In, r: 8 },
      { x: yP5R, y: zP5In, r: 8 },
      ...(bRearUp
        ? [
            { x: rearUpIn0.x, y: rearUpIn0.y, r: 4 },
            { x: rearUpIn1.x, y: rearUpIn1.y, r: 4 }
          ]
        : []),
      { x: rearCornerInArc[0].x, y: rearCornerInArc[0].y, r: 0 }
    ];

    const smoothUpperOut = filletOpenChain(upperArchOutCtrl, 5);
    const smoothUpperIn = filletOpenChain(upperArchInCtrl, 5);
    const smoothRearTailOut = filletOpenChain([
      { x: rearCornerOutArc[rearCornerOutArc.length - 1].x, y: rearCornerOutArc[rearCornerOutArc.length - 1].y, r: 0 },
      ...rearLowerOutPts
    ], 4);

    // Complete unbroken outer & inner perimeter chains (100% flush to spineInnerX from tight P6 visor to rear boot!)
    const fullOuterChain = [
      ...visorOutArc,
      ...smoothUpperOut.slice(1),
      ...rearCornerOutArc.slice(1),
      ...smoothRearTailOut.slice(1)
    ];
    const fullInnerChain = [
      tipLipPt,
      ...visorInArc.slice(1),
      ...smoothUpperIn.slice(1),
      ...rearCornerInArc.slice(1),
      ...rearTailIn
    ];

    const wallBandSolid = ensureCCW2D([
      ...fullOuterChain,
      ...[...fullInnerChain].reverse()
    ]);

    // SKIN-TIGHT INSIDE-C SPLASH LINER (hugs 19c/19d within 0.55 mm along the upper arch, then steps right out to
    // 1.15 mm of the INNER rim of the exiting blade past 19c/19d's front tip right opposite the 1.15 mm P6 visor tip!)
    const rBossIdler = Math.max(15.5, kin.idlerBeltPulleyR + 2.5, kin.idlerSocketR + 4.8);
    const yInnerSpine = Math.max(kin.tableMaxY + 4.0, kin.p3.y - rBossIdler);
    const linerT = 1.0;
    const rLinerOut = kin.beltGuideRails.innerR - 0.55;  // ~68.65 mm (+0.55 mm clear of 19c/19d, +1.35 mm clear of 03b!)
    const rLinerIn = rLinerOut - linerT;                 // ~66.65 mm (+3.65 mm clear outside one-piece stabilizer @ max stroke!)
    const rTipOut = kin.bladeInnerR - 1.15;              // ~70.05 mm (1.15 mm from INNER rim of exiting blade under P6!)
    const rTipIn = rTipOut - linerT;                     // ~68.05 mm
    const yLinerRearOut = Math.min(yInnerSpine - 0.6, kin.bladeInnerR - 1.15);
    const yLinerRearIn = Math.max(kin.tableMaxY - 1.8, yLinerRearOut - linerT);
    const zLinerBot = kin.tableTopZ + 1.5;

    const aLinerStart = p6.theta - (0.5 * Math.PI) / 180;                  // 123.5° (135.5° low-stabilized) — right under P6!
    const aLinerStepHi = kin.beltGuideRails.upper.aEnd + (1.4 * Math.PI) / 180;
    const aLinerStepLo = kin.beltGuideRails.upper.aEnd + (0.6 * Math.PI) / 180;
    const cosRear = Math.max(0.2, Math.min(0.99, yLinerRearOut / rLinerOut));
    const aLinerEnd = Math.max((14 * Math.PI) / 180, Math.acos(cosRear));
    const hasBladeTipStep = (aLinerStart > aLinerStepHi + 0.025) && (rTipOut > rLinerOut + 0.3);

    const innerCOutChain = [];
    const innerCInChain = [];
    if (hasBladeTipStep) {
      const tipSegs = 4;
      for (let i = 0; i <= tipSegs; i++) {
        const a = aLinerStart + (i / tipSegs) * (aLinerStepHi - aLinerStart);
        innerCOutChain.push({ x: Math.cos(a) * rTipOut, y: kin.bladeCenterZ + Math.sin(a) * rTipOut });
        innerCInChain.push({ x: Math.cos(a) * rTipIn, y: kin.bladeCenterZ + Math.sin(a) * rTipIn });
      }
    }
    const archStartA = hasBladeTipStep ? aLinerStepLo : Math.min(kin.beltGuideRails.upper.aEnd - 0.04, aLinerStart);
    const linerSegs = 14;
    for (let i = 0; i <= linerSegs; i++) {
      const a = archStartA + (i / linerSegs) * (aLinerEnd - archStartA);
      innerCOutChain.push({ x: Math.cos(a) * rLinerOut, y: kin.bladeCenterZ + Math.sin(a) * rLinerOut });
      innerCInChain.push({ x: Math.cos(a) * rLinerIn, y: kin.bladeCenterZ + Math.sin(a) * rLinerIn });
    }
    innerCOutChain.push({ x: yLinerRearOut, y: zLinerBot });
    innerCInChain.push({ x: yLinerRearIn, y: zLinerBot });

    const innerCLinerPoly = ensureCCW2D([
      ...innerCOutChain,
      ...[...innerCInChain].reverse()
    ]);

    // Razor-sleek Full-C -X Left Sidewall (connects directly from skin-tight P6 visor tip across to inner blade lip — ZERO droop!)
    const ySkirtBootFront = Math.min(yPin4In - 2.4, yBootIn - 3.2, yRearIn - 2.5);
    const deckStepPt = { x: ySkirtBootFront, y: zLinerBot };
    const bootFrontBotPt = { x: ySkirtBootFront, y: zBootBot };

    const fullInnerCChain = [
      tipLipPt,
      ...innerCInChain,
      { x: yLinerRearOut, y: zLinerBot },
      deckStepPt,
      bootFrontBotPt,
      { x: yBootIn, y: zBootBot }
    ];

    const sideWallPoly = ensureCCW2D([
      ...fullOuterChain,
      ...[...fullInnerCChain].reverse()
    ]);

    // Exact transition cavity cap at w = wSide (100% vertex-matched partition of sideWallPoly!)
    const midCavityPoly = ensureCCW2D([
      ...fullInnerChain,
      bootFrontBotPt,
      deckStepPt,
      ...[...innerCOutChain].reverse(),
      innerCInChain[0]
    ]);

    // Apple-shaped pass-through around P_drive outboard collar (dropZ = 0 -> zero vertical stadium gap!)
    // P_drive collar clearance hole shaped as the Apple-logo bitten apple with a leaf.
    // The Apple Inc. logo path by etn-ccis (MIT), from SVG Repo / blui-icons (viewBox 0 0 24 24).
    // Sampled directly, flipped horizontally (leaf on -x) with the BITE REMOVED (smooth edge),
    // and scaled to clear the drive boss. Returns [body, leaf] hole loops centred on the collar.
    const makeAppleLogoHole = (cx, cy, s) => {
      const BODY = [
        [[18.71, 19.5]],
        [[17.88, 20.74], [17, 21.95], [15.66, 21.97]],
        [[14.32, 22], [13.89, 21.18], [12.37, 21.18]],
        [[10.84, 21.18], [10.37, 21.95], [9.09997, 22]],
        [[7.78997, 22.05], [6.79997, 20.68], [5.95997, 19.47]],
        [[4.24997, 17], [2.93997, 12.45], [4.69997, 9.39]],
        [[5.56997, 7.87], [7.12997, 6.91], [8.81997, 6.88]],
        [[10.1, 6.86], [11.32, 7.75], [12.11, 7.75]],
        [[12.89, 7.75], [14.37, 6.68], [15.92, 6.84]],
        [[16.57, 6.87], [18.39, 7.1], [19.56, 8.82]],
        [[20.7, 12.0], [20.7, 16.0], [18.71, 19.5]] // BITE REMOVED: one smooth convex edge
      ];
      const LEAF = [
        [[13, 3.5]],
        [[13.73, 2.67], [14.94, 2.04], [15.94, 2]],
        [[16.07, 3.17], [15.6, 4.35], [14.9, 5.19]],
        [[14.21, 6.04], [13.07, 6.7], [11.95, 6.61]],
        [[11.8, 5.46], [12.36, 4.26], [13, 3.5]]
      ];
      const samplePath = (segs, n = 14) => {
        const pts = [];
        let cur = segs[0][0];
        pts.push({ x: cur[0], y: cur[1] });
        for (let i = 1; i < segs.length; i++) {
          const [p1, p2, p3] = segs[i];
          for (let k = 1; k <= n; k++) {
            const t = k / n, u = 1 - t;
            pts.push({
              x: u * u * u * cur[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
              y: u * u * u * cur[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]
            });
          }
          cur = p3;
        }
        return pts;
      };
      const CX = 11.515, CY = 14.42; // body bbox centre (x 2.94..20.09, y 6.84..22.0)
      // Horizontally FLIPPED (leaf now on the -x side) and bite-free.
      const toLocal = (p, lift = 0) => ({ x: cx + (CX - p.x) * s, y: cy + (CY - p.y + lift) * s });
      const cleanLoop = (raw) => {
        const clean = [];
        for (const p of raw) { const q = clean[clean.length - 1]; if (!q || Math.hypot(p.x - q.x, p.y - q.y) > 1e-9) clean.push(p); }
        if (clean.length > 1 && Math.hypot(clean[0].x - clean[clean.length - 1].x, clean[0].y - clean[clean.length - 1].y) < 1e-9) clean.pop();
        return ensureCCW2D(clean);
      };
      // Leaf lifted 0.3 SVG units so it stays a printable bridge clear of the body.
      return [cleanLoop(samplePath(BODY).map(p => toLocal(p))), cleanLoop(samplePath(LEAF).map(p => toLocal(p, 0.3)))];
    };
    const driveBossR = kin.bearingPocketR + 5.0;
    const pDriveCollarHoles = makeAppleLogoHole(pDrv.y, pDrv.z, 2.75);

    // 3× Through-boss symmetric twin-jaw XY-plane snap-clip cavities + 1× rear-lower blind conical dowel socket!
    // Orient front_low (b0) rotated 180° (root toward b1, short tip toward P6) for minimal forward silhouette!
    const snapClips = snapPins.map(pin => makeTwinJawSnapClipPolys(pin, pin.role === 'front_low'));
    const clipWidePolys = snapClips.map(c => c.wide);
    const clipLockedPolys = snapClips.map(c => c.locked);
    const clipEntryPolys = snapClips.map(c => c.entry);

    const dowelInnerPolys = dowelPins.map(pin => makeCircle2D(pin.y, pin.z, dw.socketR, 28));
    const dowelEntryPolys = dowelPins.map(pin => makeCircle2D(pin.y, pin.z, dw.socketR + dowelChamf, 28));

    // "Natsuko" 3D gift box cutout — through the 1.0 mm -X sidewall ONLY (Layer 0), into the
    // hollow mid-cavity. Front face + offset top/side parallelograms are void panes inset from
    // the silhouette; solid ribbons cross the faces (horizontal ribbon carries NATSUKO, cut
    // through it along the front), with a two-loop bow above the back edge. Text is mirrored
    // (mirrorX) so it reads correctly from the -X outside face, where local +x (saw Y) appears
    // to the viewer's left. Placement is searched against the real midCavityPoly / P_drive
    // hole; if nothing fits a preset, the logo is omitted rather than breaking the shroud.
    const natuskoCutouts = (() => {
      const loopSamples = (loop) => {
        const pts = [];
        for (let i = 0; i < loop.length; i++) {
          const a = loop[i], b = loop[(i + 1) % loop.length];
          const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2.0));
          for (let s = 0; s < steps; s++) pts.push({ x: a.x + ((b.x - a.x) * s) / steps, y: a.y + ((b.y - a.y) * s) / steps });
        }
        return pts;
      };
      // Fast margin checks: every sample must be >= margin from all edges and on the
      // required side (inside for cavity/sidewall, outside for holes). Early-exits on the
      // first near edge; far edges are skipped by bounding box.
      const makeEdges = (poly) => poly.map((a, i) => {
        const b = poly[(i + 1) % poly.length];
        return [a.x, a.y, b.x, b.y, Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)];
      });
      const pointInPoly = (px, py, poly) => {
        let inside = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          if (((poly[i].y > py) !== (poly[j].y > py)) && (px < (poly[j].x - poly[i].x) * (py - poly[i].y) / (poly[j].y - poly[i].y) + poly[i].x)) inside = !inside;
        }
        return inside;
      };
      const sampleClearOfEdges = (p, edges, margin) => {
        const m2 = margin * margin;
        for (const e of edges) {
          if (p.x < e[4] - margin || p.x > e[6] + margin || p.y < e[5] - margin || p.y > e[7] + margin) continue;
          const dx = e[2] - e[0], dy = e[3] - e[1];
          const l2 = dx * dx + dy * dy;
          const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - e[0]) * dx + (p.y - e[1]) * dy) / l2)) : 0;
          const qx = p.x - (e[0] + t * dx), qy = p.y - (e[1] + t * dy);
          if (qx * qx + qy * qy < m2) return false;
        }
        return true;
      };
      const cavityEdges = makeEdges(midCavityPoly), sideEdges = makeEdges(sideWallPoly);
      const driveEdges = pDriveCollarHoles.map(makeEdges), clipEdges = clipWidePolys.map(makeEdges);
      const loopInside = (loop, poly, edges, margin) => loopSamples(loop).every(p => sampleClearOfEdges(p, edges, margin) && pointInPoly(p.x, p.y, poly));
      const loopClearOf = (loop, poly, edges, margin) => loopSamples(loop).every(p => sampleClearOfEdges(p, edges, margin) && !pointInPoly(p.x, p.y, poly));
      const makeEllipse2D = (cx, cy, rx, ry, rotDeg, segs = 18) => {
        const r = (rotDeg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
        const pts = [];
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const ex = rx * Math.cos(a), ey = ry * Math.sin(a);
          pts.push({ x: cx + ex * c - ey * s, y: cy + ex * s + ey * c });
        }
        return ensureCCW2D(pts);
      };
      // 3D gift box in logo-local coords: front face (Fw x Fh) plus top/side parallelograms
      // offset by the slant (dx, dy). Face panes are void polygons inset b from the silhouette
      // and split by the ribbons (rv vertical, rh horizontal); a bow sits above the back edge.
      const makeGiftbox = (size, rh) => {
        const { Fw, Fh, dx, dy, b, rv } = size;
        const segOK = (e, scale) => (e[1] - e[0]) * scale >= 4 && (e[3] - e[2]) * scale >= 4;
        const voids = [];
        // Front face: 4 rounded-rect panes split by the vertical and horizontal ribbons.
        for (const ySeg of [[-Fh / 2 + b, -rh / 2], [rh / 2, Fh / 2 - b]]) {
          for (const xSeg of [[-Fw / 2 + b, -rv / 2], [rv / 2, Fw / 2 - b]]) {
            const w = xSeg[1] - xSeg[0], h = ySeg[1] - ySeg[0];
            if (w < 4 || h < 4) return null;
            const r = makeRoundedRect2D(0.5 * (xSeg[0] + xSeg[1]), 0.5 * (ySeg[0] + ySeg[1]), w, h, Math.min(1.5, w / 4, h / 4), 3);
            if (!r || r.length < 4) return null;
            voids.push(r);
          }
        }
        // Top face parallelogram: s along the front edge, t along the slant. One ribbon
        // (slant-parallel, rv) splits it into two panes; the front-to-back ribbon wraps here.
        const topP = (s, t) => ({ x: -Fw / 2 + s * Fw + t * dx, y: Fh / 2 + t * dy });
        const topSEdges = [b / Fw, 0.5 - rv / (2 * Fw), 0.5 + rv / (2 * Fw), 1 - b / Fw];
        const topTEdges = [b / dy, 1 - b / dy];
        if (!segOK(topSEdges, Fw) || dy - 2 * b < 4) return null;
        for (let i = 0; i < 2; i++) {
          const q = ensureCCW2D([
            topP(topSEdges[2 * i], topTEdges[0]), topP(topSEdges[2 * i + 1], topTEdges[0]),
            topP(topSEdges[2 * i + 1], topTEdges[1]), topP(topSEdges[2 * i], topTEdges[1])
          ]);
          if (!q || q.length < 4) return null;
          voids.push(q);
        }
        // Side face parallelogram: s up the front edge, t along the slant. One ribbon
        // (slant-parallel, rh) splits it into two panes.
        const sideP = (s, t) => ({ x: Fw / 2 + t * dx, y: -Fh / 2 + s * Fh + t * dy });
        const sideSEdges = [b / Fh, 0.5 - rh / (2 * Fh), 0.5 + rh / (2 * Fh), 1 - b / Fh];
        const sideTEdges = [b / dx, 1 - b / dx];
        if (!segOK(sideSEdges, Fh) || dx - 2 * b < 4) return null;
        for (let i = 0; i < 2; i++) {
          const q = ensureCCW2D([
            sideP(sideSEdges[2 * i], sideTEdges[0]), sideP(sideSEdges[2 * i + 1], sideTEdges[0]),
            sideP(sideSEdges[2 * i + 1], sideTEdges[1]), sideP(sideSEdges[2 * i], sideTEdges[1])
          ]);
          if (!q || q.length < 4) return null;
          voids.push(q);
        }
        // Bow: two tilted loop holes above the back-top edge (solid panel between them = knot).
        const bowY = Fh / 2 + dy + 5.5;
        const bowL = makeEllipse2D(dx / 2 - 8, bowY, 5.5, 3.8, -30);
        const bowR = makeEllipse2D(dx / 2 + 8, bowY, 5.5, 3.8, 30);
        if (!bowL || !bowR) return null;
        voids.push(bowL, bowR);
        return voids;
      };
      const xform = (pts, cx, cz, rot) => {
        const c = Math.cos(rot), s = Math.sin(rot);
        return pts.map(p => ({ x: cx + p.x * c - p.y * s, y: cz + p.x * s + p.y * c }));
      };
      const sizes = [
        { Fw: 46, Fh: 42, dx: 15, dy: 14, b: 3.0, rv: 7 },
        { Fw: 44, Fh: 40, dx: 14, dy: 13, b: 2.8, rv: 7 },
        { Fw: 42, Fh: 38, dx: 13, dy: 12, b: 2.8, rv: 6.5 },
        { Fw: 40, Fh: 36, dx: 12, dy: 11, b: 2.6, rv: 6.5 },
        { Fw: 38, Fh: 34, dx: 12, dy: 11, b: 2.6, rv: 6 }
      ];
      const textSpecs = [
        { charW: 5.4, charH: 9.5, stroke: 1.4, gap: 0.85 },
        { charW: 5.1, charH: 9, stroke: 1.35, gap: 0.8 },
        { charW: 4.8, charH: 8.5, stroke: 1.3, gap: 0.75 },
        { charW: 4.5, charH: 8, stroke: 1.25, gap: 0.7 },
        { charW: 4.2, charH: 7.5, stroke: 1.2, gap: 0.65 },
        { charW: 4.0, charH: 7, stroke: 1.15, gap: 0.6 }
      ];
      for (const size of sizes) {
        for (const ts of textSpecs) {
          // Horizontal ribbon width: 2.2 mm clearance above and below the text.
          const rh = ts.charH + 4.4;
          const voids = makeGiftbox(size, rh);
          if (!voids) continue;
          // NATSUKO along the horizontal ribbon across the front face (mirrored for -X view).
          const textLoops = buildStencilTextLoops('NATSUKO', 0, 0, ts.charW, ts.charH, ts.stroke, ts.gap, 0, true);
          if (!textLoops || !textLoops.length) continue;
          // Text must stay clear of every face pane (2.0 mm) — the ribbon strip is solid panel.
          const voidEdges = voids.map(makeEdges);
          if (!textLoops.every(l => voidEdges.every((ve, i) => loopClearOf(l, voids[i], ve, 2.0)))) continue;
          for (const rotDeg of [-8, -4, 0, 4, 8, 10, 11, 12, 13, 14, 16, 20, 24, 28]) {
            const rot = (rotDeg * Math.PI) / 180;
            const voidsR = voids.map(v => xform(v, 0, 0, rot));
            const textR = textLoops.map(l => xform(l, 0, 0, rot));
            const tryCenters = (cxList, czList) => {
              for (const cx of cxList) {
                for (const cz of czList) {
                  const shell = voidsR.map(l => xform(l, cx, cz, 0));
                  // Clear of the cavity edge, the P_drive hole, and every snap-clip slot (all Layer-0 holes).
                  const fits = (loops) => loops.every(l =>
                    loopInside(l, midCavityPoly, cavityEdges, 2.0)
                    && loopInside(l, sideWallPoly, sideEdges, 2.0)
                    && driveEdges.every((de, i) => loopClearOf(l, pDriveCollarHoles[i], de, 1.5))
                    && clipEdges.every((ce, i) => loopClearOf(l, clipWidePolys[i], ce, 1.5)));
                  if (fits(shell)) {
                    const placed = [...shell, ...textR.map(l => xform(l, cx, cz, 0))];
                    if (fits(placed)) return placed;
                  }
                }
              }
              return null;
            };
            const hit = tryCenters([...Array(21)].map((_, i) => i * 2), [...Array(16)].map((_, i) => 212 + i * 2));
            if (hit) return hit;
          }
        }
      }
      return [];
    })();

    // ---- 100% SUPPORT-FREE WATERTIGHT Z-STACK (w = 0 on -X outer face -> wSpineRight flush at spineInnerX!) ----

    // Layer 0 [0 .. wSide]: Solid Full-C -X left sidewall w/ circular P_drive cutout & through-boss snap-clip slots!
    // Natsuko gift box stencil cuts live ONLY in this 1.0 mm sidewall layer (both caps + wall loops).
    mb.addTriangulatedZ(sideWallPoly, [...pDriveCollarHoles, ...clipWidePolys, ...natuskoCutouts], 0, false);
    mb.addWallLoop(sideWallPoly, 0, wSide, false);
    pDriveCollarHoles.forEach(p => mb.addWallLoop(p, 0, wSide, true));
    clipWidePolys.forEach(p => mb.addWallLoop(p, 0, wSide, true));
    natuskoCutouts.forEach(p => mb.addWallLoop(p, 0, wSide, true));
    mb.addTriangulatedZ(midCavityPoly, [...pDriveCollarHoles, ...natuskoCutouts], wSide, true);

    // Sleek Inside-C Circular Splash Liner (independent rib running uninterrupted from wSide -> wSpineRight!)
    mb.addWallLoop(innerCLinerPoly, wSide, wSpineRight, false);
    mb.addTriangulatedZ(innerCLinerPoly, [], wSpineRight, true);

    // Unbroken Full-Depth Perimeter Wall [wSide .. wSpineRight] (100% waterproof inner belt wall!)
    mb.addWallLoop(wallBandSolid, wSide, wSpineRight, false);
    mb.addTriangulatedZ(wallBandSolid, [...clipEntryPolys, ...dowelEntryPolys], wSpineRight, true);

    // 3× Through-Boss Twin-Jaw Snap-Clip Walls [wSide .. wSpineRight] (exact 45.0° barb & lead-in lofts -> ZERO supports!)
    snapClips.forEach(({ wide, locked, entry }) => {
      mb.addWallLoop(wide, wSide, wBarbBot, true);
      addLoftWallLoop(mb, wide, locked, wBarbBot, wBarbTop, true);
      mb.addWallLoop(locked, wBarbTop, wEntryBot, true);
      addLoftWallLoop(mb, locked, entry, wEntryBot, wSpineRight, true);
    });

    // 1× Rear-Lower Blind Conical Alignment Dowel Socket [wDowelFloor .. wSpineRight] (ZERO supports!)
    dowelInnerPolys.forEach((innerP, i) => {
      const entryP = dowelEntryPolys[i];
      mb.addTriangulatedZ(innerP, [], wDowelFloor, true);
      mb.addWallLoop(innerP, wDowelFloor, wDowelEntry, true);
      addLoftWallLoop(mb, innerP, entryP, wDowelEntry, wSpineRight, true);
    });

    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'upper_splash_hood',
      name: `Tool-Free Straight-On +X Snap-Latch Tight-Visor Splash Shroud (${snapPins.length}× Twin-Jaw Clips) — Natsuko Gift Box Cutout`,
      category: 'throat',
      filename: '06_full_splash_shroud.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_BLACK', `Tough waterproof ABS Full-C shroud hugging compact P6 skin-tight (rIn = ${sh.p6InR} mm -> >90° top-down visibility!). Clicks straight RIGHT (+X) onto 03 via ${snapPins.length} identical XY-plane compliant twin-jaw snap clips with ZERO downward slotting!`),
      opacity: 0.90,
      cutawayGroup: true,
      assemblyTransform: {
        position: [sh.outerLeftX, 0, 0],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [-58, 0, 12],
      printOrientationNote: `ABS — Black (40101). Print FLAT on its smooth -X outer left sidewall at Z=0 (2 walls for the 1.0 mm sidewall, 20% gyroid, ZERO supports!). -X sidewall carries a large through-cut 3D Natsuko gift box with ribbons crossing its faces and NATSUKO stencil-cut along the horizontal ribbon (1.0 mm sidewall only — water can pass through the panes). Align straight on and press firmly RIGHT (+X) until all ${snapPins.length} twin-jaw snap clips click flush onto 03's 45° detent pins (zero downward slotting needed!). Pull straight LEFT (-X) to remove.`
    }));
  }

  return parts;
}
