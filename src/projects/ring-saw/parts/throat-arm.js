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
  // 1. PRINTABLE: Unified C-Frame Belt-Drive Spine & High-and-Dry Motor Bulkhead
  //    *** FROZEN / ALREADY PRINTED (2026-12-21, ALL DEFAULT_PARAMS) ***
  //    DO NOT MODIFY THIS PART (03_cframe_drive_spine.stl) OR ANY SHARED
  //    KINEMATICS/TOLERANCES THAT ALTER ITS GEOMETRY! Any fit, clearance, or
  //    alignment adjustments discovered during assembly MUST be absorbed
  //    exclusively in the unprinted mating parts. See AGENTS.md & HARDWARE_INVENTORY.md.
  //
  //    Holds ALL 6 primary C-belt pulleys (P1, P2, P3, P_drive, P5, P6) AND the
  //    high-and-dry rear 775 DC motor mount in ONE flat-printed XY plane!
  //    C-mouth strictly clears the flat worktable (below tableBottomZ, behind tableMaxY,
  //    and above the open front cutting zone!).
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
    const g1 = kin.g1;
    const g2 = kin.g2;
    const g3 = kin.g3;
    const g4 = kin.g4;
    const ph = kin.pinchHigh;
    const pt = kin.primaryTensioner;
    const gt = kin.gt2Tensioner;

    const rBossIdler = Math.max(15.5, kin.idlerBeltPulleyR + 2.5, kin.idlerSocketR + 4.8);
    const rVBoss = 13.0;                               // Generous wall around Ø14 mm socket-accessible 624ZZ V-guide slots!
    const zMouthBot = kin.tableBottomZ - 3.0;          // Strictly below worktable underside!
    const yMouthRear = kin.tableMaxY + 4.0;            // Strictly behind worktable rear edge!
    const zMouthTop = p6.z - rBossIdler;               // High above worktable cutting space!
    const zTop = kin.cframeTopZ;
    const yRear = kin.cframeRearY;
    const zMotorDeck = kin.tableBottomZ;               // Seated on dry rear chassis pedestal!
    const zMotorTop = kin.zMotorTop;                   // GT2 tensioner tower roof height
    const zMotorPodTop = kin.zMotorPodTop;             // Lowered structural roof over motor recess!

    // Primary C-Belt tensioner guideway (P5, 36 mm long-travel vertical pull-screw slot!)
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
    // Bottom belly under P2 matches kin.sumpCradle.zSeat so it rests directly on the sump floor cradle pedestal!
    const zP2Bot = kin.sumpCradle.zSeat;
    const yP1Front = p1.y - rBossIdler;
    const zP1Top = Math.min(kin.pinchLow.bottomZ - 2.0, p1.z + rBossIdler);
    // Extend anti-rotation stabilizer guide track cleanly by 6.0 mm past slot ends (clears 16 mm clamp key at 8..30 mm stroke!)
    const stabTrackExt = 6.0;
    const stabGuideMinY = ph.slotMinY - ph.tanY * stabTrackExt;
    const stabGuideMinZ = ph.slotMinZ - ph.tanZ * stabTrackExt;
    const stabGuideMaxY = ph.slotMaxY + ph.tanY * stabTrackExt;
    const stabGuideMaxZ = ph.slotMaxZ + ph.tanZ * stabTrackExt;

    const yP6Front = kin.hasUpperStabilizer
      ? Math.min(p6.y - rBossIdler, Math.min(stabGuideMinY, stabGuideMaxY) - 4.0 - 6.5)
      : (p6.y - rBossIdler);
    const zP6Top = kin.hasUpperStabilizer
      ? Math.max(p6.z + rBossIdler + 14.0, Math.max(stabGuideMinZ, stabGuideMaxZ) + 4.0 + 7.5)
      : (p6.z + rBossIdler + 14.0);
    const zP6Bot = kin.hasUpperStabilizer
      ? Math.min(zMouthTop, Math.max(ph.maxZ + 7.3 + 2.2, Math.min(stabGuideMinZ, stabGuideMaxZ) - 4.0 - 4.0))
      : (p6.z - 10.0);

    // Sleek raised crown plateau around P5 tensioner + clean rear step enclosing P7/P8 & rear-upper bayonet pin!
    const ySpineRearUpper = Math.min(gt.y - 14.5, Math.max(pDrv.y + 18.0, p7.y + rBossIdler));
    const p5CrownHalfW = tensSlotW * 0.5 + 15.0;
    const yCrownRight = Math.min(ySpineRearUpper - 6.0, pt.y + p5CrownHalfW);
    const yCrownLeft = Math.max(kin.splashGuardBolts[1].y + 10.0, pt.y - p5CrownHalfW);
    const rearUpperPin = kin.splashGuardBolts.find(b => b.role === 'rear_upper') || null;
    const zArchRearShoulder = Math.min(
      zTop - 10.0,
      Math.max(zMotorTop + 18.0, p5Base.z + 18.0, rearUpperPin ? (rearUpperPin.z + 11.5) : 0)
    );
    const zP6Crown = Math.min(zTop - 2.0, Math.max(zP6Top + 6.0, kin.splashGuardBolts[1].z + 11.5));
    const ySplashFrontTop = Math.max(yP6Front + 12.0, kin.splashGuardBolts[0].y - 5.0);
    const zSplashFrontTop = Math.min(zP6Crown - 3.0, Math.max(zP6Top + 2.0, kin.splashGuardBolts[0].z + 10.5));

    // Clean rounded inner-mouth & beefy outer C-arch control dimensions (sweeping fillets eliminate sharp stress risers!)
    const yInnerSpine = Math.max(yMouthRear, p3.y - rBossIdler);
    const zArchCeil = Math.min(tensSlotZMin - 10.0, p5Base.z - 19.0);
    const zG3Ceil = Math.min(zArchCeil, g3.z - rVBoss);
    const zG2Ceil = Math.min(zArchCeil, g2.z - rVBoss);
    const zUpperThroatCorner = Math.max(kin.tableTopZ + 14.0, Math.min(zG2Ceil - 10.0, g2.z - rVBoss - 12.0));
    const zLowerThroatRoot = Math.min(zMouthBot - 10.0, kin.tableBottomZ - 11.0, g4.z + rVBoss + 14.0);
    const zG4Top = g4.z + rVBoss;
    const zG1Top = g1.z + rVBoss;
    const ySumpBridgeMid = 0.5 * (g1.y + g4.y);
    const zSumpBridgeCeil = Math.min(zG1Top, zG4Top) - 2.0;
    const yGt2RightFlat = Math.min(yRear - 15.0, gt.y + Math.max(12.5, gt2SlotW * 0.5 + 4.0));
    const yGt2LeftFlat = Math.max(
      kin.fullSplashShroud.rearOutY + 1.8,
      Math.min(gt.y - gt2SlotW * 0.5 - 0.8, gt.y - kin.fullSplashShroud.gt2KnobOuterR - 0.8)
    );
    const rSpineP7 = kin.fullSplashShroud.p7InR + kin.fullSplashShroud.wallT + 1.6;
    const yP7SpineBack = Math.min(yGt2LeftFlat - 0.4, p7.y + rSpineP7);
    const p7SpineArcPts = [];
    for (const deg of [18, 36, 54, 72]) {
      const a = (deg * Math.PI) / 180;
      const py = Math.min(yP7SpineBack, p7.y + Math.cos(a) * rSpineP7);
      const pz = p7.z + Math.sin(a) * rSpineP7;
      if (pz > zMotorTop + 2.0) p7SpineArcPts.push({ x: py, y: pz, r: 0 });
    }
    const yP5RightFlat = Math.min(yCrownRight - 2.0, pt.y + Math.max(13.5, tensSlotW * 0.5 + 4.0));
    const yP5LeftFlat = Math.max(yCrownLeft + 2.0, pt.y - Math.max(13.5, tensSlotW * 0.5 + 4.0));

    const cm = kin.cframeMortise;
    const mTol = cm.tol;
    const spTenonMinY = cm.spineSlotMinY + mTol;
    const spTenonMaxY = cm.spineSlotMaxY - mTol;
    const zTenonBot = cm.tenonBotZ;
    const tCh = 2.5; // 45-deg bottom lead-in chamfer for effortless drop-in alignment into base mortise!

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
      // Integral 31.5 mm deep structural mortise tenon dropping straight into 01_water_sump_base.stl!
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
      // Unbroken P7 splash-shroud backing shoulder (100% seals upper-rear omega-wrap smoother idler P7 with ZERO gap!)
      { x: yP7SpineBack, y: zMotorTop, r: 2 },
      ...p7SpineArcPts,
      ...(rearUpperPin
        ? [
            { x: rearUpperPin.y + 12.5, y: Math.min(zTop - 1.5, rearUpperPin.z + 12.0), r: 16 }
          ]
        : [
            { x: ySpineRearUpper - 8.0, y: zArchRearShoulder + 6.0, r: 24 }
          ]
      ),
      { x: yCrownRight + 4.0, y: zTop, r: 20 },
      // Flat top land for Primary P5 Tensioner Knob (r:0 exact anchors!)
      { x: yP5RightFlat, y: zTop, r: 0 },
      { x: pt.y + leadHW, y: zTop, r: 0 },
      { x: pt.y - leadHW, y: zTop, r: 0 },
      { x: yP5LeftFlat, y: zTop, r: 0 },
      // Flowing curved upper C-arch sweeping forward over splash-guard mount bolts to rounded P6 nose!
      { x: yCrownLeft, y: zTop, r: 24 },
      { x: kin.splashGuardBolts[1].y - 1.5, y: zP6Crown + 3.0, r: 24 },
      { x: ySplashFrontTop - 2.0, y: zSplashFrontTop + 2.0, r: 18 },
      { x: yP6Front, y: zP6Top, r: 14 },
      { x: yP6Front, y: zP6Bot, r: 10 },
      { x: p6.y + 10.0, y: zMouthTop, r: 12 },
      // Strengthened rounded inner C-mouth wrapping G3 (+106°), G2 (+54°), rear throat, G4 (-52°), and G1 (-118°)!
      { x: g3.y - rVBoss, y: zG3Ceil, r: 12 },
      { x: g3.y + rVBoss, y: zG3Ceil, r: 14 },
      { x: g2.y - rVBoss, y: zG2Ceil, r: 12 },
      { x: g2.y + rVBoss, y: zG2Ceil, r: 14 },
      { x: yInnerSpine, y: zUpperThroatCorner, r: 22 },
      { x: yInnerSpine, y: kin.tableTopZ + 2.0, r: 0 },
      { x: yInnerSpine, y: kin.tableBottomZ - 7.0, r: 0 },
      { x: yInnerSpine, y: zLowerThroatRoot, r: 20 },
      // Sweeping lower-inner C-throat curve from spine root across sump jaw past G4 (-52°) & G1 (-118°) to rounded P1 nose
      { x: g4.y + rVBoss, y: zG4Top, r: 12 },
      { x: g4.y - rVBoss, y: zG4Top, r: 12 },
      { x: ySumpBridgeMid, y: zSumpBridgeCeil, r: 22 },
      { x: g1.y + rVBoss, y: zG1Top, r: 12 },
      { x: g1.y - rVBoss, y: zG1Top, r: 12 },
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

    // 2. Seven fixed smooth belt idler axle bores + recessed captive hex bolt-head seats at wCore0 (P1–P4, P6, P7, P8)!
    const fixedIdlers = [p1, p2, p3, p4, p6, p7, p8];
    const idlerHexAF = kin.idlerHexAF;
    const idlerBores = fixedIdlers.map(s => makeCircle2D(s.y, s.z, kin.idlerAxleClearanceR, 28));
    const idlerHexes = fixedIdlers.map(s => makeHex2D(s.y, s.z, idlerHexAF));

    // 2a. Five M4 double-shear curved belt guide rail bores + captive hex bolt-head seats at wCore0 (L1–L3, U1–U2)!
    const railBores = kin.beltGuideRailBolts.map(b => makeCircle2D(b.y, b.z, kin.m4HoleR, 24));
    const railHexes = kin.beltGuideRailBolts.map(b => makeHex2D(b.y, b.z, kin.m4HexAF));

    // 2b. Four radial M4 adjustment slots + captive anti-rotation hex-head channels (7.45 mm wide) for V-Guide Rollers (G1–G4)
    const vSlotHalf = 2.0;
    const vGuideBores = kin.vGuideStations.map(st =>
      makeSlot2D(
        st.y - st.ux * vSlotHalf, st.z - st.uz * vSlotHalf,
        st.y + st.ux * vSlotHalf, st.z + st.uz * vSlotHalf,
        kin.m4HoleR * 2,
        8
      )
    );
    const vGuideCaptiveSlots = kin.vGuideStations.map(st =>
      makeSlot2D(
        st.y - st.ux * vSlotHalf, st.z - st.uz * vSlotHalf,
        st.y + st.ux * vSlotHalf, st.z + st.uz * vSlotHalf,
        kin.m4HexAF + 0.10, // 7.45 mm slides M4 hex head (7.0 AF) smoothly without spinning (8.08 corners)!
        10
      )
    );

    // 2c. Blade-tangent M4 through-slot + outer 8.0 mm anti-rotation guide channel (+X)
    //     + inner flush anti-rotation M4 hex-nut channel (-X, w = 0..wCore0, zero visor interference!)
    const stabBoltSlot = kin.hasUpperStabilizer
      ? makeSlot2D(ph.slotMinY, ph.slotMinZ, ph.slotMaxY, ph.slotMaxZ, kin.m4HoleR * 2, 8)
      : null;
    const stabNutTrack = kin.hasUpperStabilizer
      ? makeSlot2D(
          ph.slotMinY - ph.tanY * 2.0, ph.slotMinZ - ph.tanZ * 2.0,
          ph.slotMaxY + ph.tanY * 2.0, ph.slotMaxZ + ph.tanZ * 2.0,
          kin.m4HexAF, 10
        )
      : null;
    const stabGuideTrack = kin.hasUpperStabilizer
      ? makeSlot2D(
          stabGuideMinY, stabGuideMinZ,
          stabGuideMaxY, stabGuideMaxZ,
          8.0, 10
        )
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
    const innerGuideHolesL0 = [...vGuideBores, ...railBores, ...(stabNutTrack ? [stabNutTrack] : [])];
    const midGuideHoles = [...vGuideCaptiveSlots, ...railHexes, ...(stabBoltSlot ? [stabBoltSlot] : [])];
    const outerGuideHoles = [...vGuideCaptiveSlots, ...railHexes, ...(stabGuideTrack ? [stabGuideTrack] : [])];

    // Note: P_drive bore is emitted independently below, so h0..h4 contain all OTHER through/stepped holes!
    const h0Rec = [...idlerBores, ...innerGuideHolesL0, motorBodyRecess, tensSlotRect, gt2FlangeRecessRect, gt2NutWindow, ...coverHexes, ...mortiseHoles];
    const h0 = [...idlerBores, ...innerGuideHolesL0, motorBodyRecess, tensSlotRect, gt2SlotRect, gt2NutWindow, ...coverHexes, ...mortiseHoles];
    const h1a = [...idlerHexes, ...midGuideHoles, motorBodyRecess, ...coverHexes, ...mortiseHoles];
    const h1b = [...idlerHexes, ...midGuideHoles, motorBodyRecess, ...coverHoles, ...mortiseHoles];
    const h3 = [...idlerHexes, ...outerGuideHoles, motorBodyRecess, tensSlotRect, gt2SlotRect, gt2NutWindow, ...coverHoles, ...mortiseHoles];
    const h4NoCover = [...idlerHexes, ...outerGuideHoles, pilotSlot, motorSlotTop, motorSlotBot, tensSlotRect, gt2SlotRect, ...mortiseHoles];
    const h4 = [...h4NoCover, ...coverHoles];

    // Self-aligning interlocks on w = 0 (-X spine mating face -> faces UP when flat-printed, ZERO supports!):
    //   a) 2× integral 45° flared mushroom bayonet pins at splashGuardBolts (tool-free slot-in & slide-down lock for 06_full_splash_shroud!)
    //   b) 4× curved arc registration keys (2 lower + 2 upper, mating into 19a & 19c curved belt guide rails!)
    const bn = kin.fullSplashShroud.bayonet;
    const bayonetNeckRings = params.includeSplashHood
      ? kin.splashGuardBolts.map(b => makeCircle2D(b.y, b.z, bn.neckR, 28))
      : [];
    const bayonetHeadRings = params.includeSplashHood
      ? kin.splashGuardBolts.map(b => makeCircle2D(b.y, b.z, bn.headR, 28))
      : [];
    const bayonetTipRings = params.includeSplashHood
      ? kin.splashGuardBolts.map(b => makeCircle2D(b.y, b.z, bn.headR - bn.tipChamf, 28))
      : [];

    const rk = kin.railSpineKeys;
    const allRailKeys = [...rk.lower, ...rk.upper];
    const rkMidR = 0.5 * (rk.rKeyIn + rk.rKeyOut);
    const rkAngChamf = rk.keyChamf / Math.max(20, rkMidR);
    const railKeyBases = allRailKeys.map(k => makeArcKeyPoly(kin.bladeCenterZ, k.theta, k.halfAng, rk.rKeyIn, rk.rKeyOut, 8));
    const railKeyTips = allRailKeys.map(k => makeArcKeyPoly(
      kin.bladeCenterZ, k.theta, Math.max(0.01, k.halfAng - rkAngChamf),
      rk.rKeyIn + rk.keyChamf, rk.rKeyOut - rk.keyChamf, 8
    ));

    // Bottom cap at w = 0 (prints at TOP Z_print = thick; includes driveBearingHole, flush GT2 flange pocket, 4× bayonet pins & rail keys!)
    const h0Cap = [
      driveBearingHole, ...idlerBores, ...innerGuideHolesL0, motorBodyRecess, tensSlotRect, gt2FlangeRecessRect, gt2NutWindow,
      ...(params.includeSplashHood ? bayonetNeckRings : []),
      ...coverHexes, ...mortiseHoles, ...railKeyBases
    ];
    mb.addTriangulatedZ(spineOuterPoly, h0Cap, 0, false);

    // Emit P_drive decoupled bearing bore wall stack [0 .. thick] with 45° support-free conical outer bearing stop!
    mb.addWallLoop(driveBearingHole, 0, bPocketD, true);
    mb.addTriangulatedZ(driveBearingHole, [driveCenterBore], bPocketD, false);
    mb.addWallLoop(driveCenterBore, bPocketD, wDriveConeStart, true);
    addLoftRingWall(mb, driveCenterBore, driveBearingHole, wDriveConeStart, wDriveOut, true);
    mb.addWallLoop(driveBearingHole, wDriveOut, thick, true);

    // Emit 2× solid 45° flared mushroom bayonet pins extending into -w (print straight UP at Z_print = thick..thick+5.0, ZERO supports!)
    if (params.includeSplashHood) {
      const wBn1 = -bn.neckH;
      const wBn2 = -(bn.neckH + bn.flareH);
      const wBn3 = -(bn.totalH - bn.tipChamf);
      const wBn4 = -bn.totalH;
      bayonetNeckRings.forEach((neck, i) => {
        const head = bayonetHeadRings[i];
        const tip = bayonetTipRings[i];
        mb.addWallLoop(neck, wBn1, 0, false);
        addLoftWallLoop(mb, head, neck, wBn2, wBn1, false);
        mb.addWallLoop(head, wBn3, wBn2, false);
        addLoftWallLoop(mb, tip, head, wBn4, wBn3, false);
        mb.addTriangulatedZ(tip, [], wBn4, false);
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
    //   - Inner stabilizer M4 nut track steps to through-slot (-w)
    //   - All double-shear axle bores (P1–P4, P6–P8, G1–G4) widen to hex/washer head seats (+w) for M4×30 bolts!
    mb.addTriangulatedZ(leadChannelRect, [], wCore0, true);
    mb.addTriangulatedZ(gt2LeadUpperRect, [], wCore0, true);
    mb.addTriangulatedZ(gt2LeadLowerRect, [], wCore0, true);
    if (stabNutTrack && stabBoltSlot) {
      mb.addTriangulatedZ(stabNutTrack, [stabBoltSlot], wCore0, false);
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
    //   - stabilizer M4 slot widens to 8.0 mm guide channel (+w!)
    mb.addTriangulatedZ(leadChannelRect, [], wCore1, false);
    mb.addTriangulatedZ(gt2LeadUpperRect, [], wCore1, false);
    mb.addTriangulatedZ(gt2LeadLowerRect, [], wCore1, false);
    if (stabGuideTrack && stabBoltSlot) {
      mb.addTriangulatedZ(stabGuideTrack, [stabBoltSlot], wCore1, true);
    }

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
      printOrientationNote: 'ABS-GF — Red (41200). Pre-oriented FLAT on its outer right flange (Z=0, 4–5 walls, 35–40% gyroid, hardened nozzle, ZERO supports!). Prints all 8 smooth belt idler axles, exterior P_drive bearing seat, 36 mm P5 tensioner tower, GT2 tensioner slot, motor mount flange, V-guide slots, stabilizer track, 3× 45° belt-cover locating sockets, 2× raised splash-guard alignment spigots, 4× curved belt-guide-rail registration keys, AND the 31.5 mm deep integral base-mortise tenon in ONE rigid heat-proof XY plane.'
    }));

    // =========================================================================
    // 1b. PRINTABLE: Removable Double-Shear Left Axle Support Bridge (03b_cframe_left_bridge.stl)
    //     Mirrors the C-frame pulley plane on the -X side (X = leftBridgeInnerX .. leftBridgeOuterX)
    //     so ALL 6 belt idlers (P1–P6), slack-side wrap roller (W_bot), 3× V-guides (G1–G3),
    //     AND the main drive shaft (P_drive via 3rd outboard bearing!) are supported on BOTH sides!
    //     Slides cleanly off to -X for effortless pulley, belt, and diamond blade installation!
    //     Prints FLAT on its inner face (Z=0, all nut pockets & P_drive bearing collar UP — ZERO supports!).
    // =========================================================================
    {
      const mbLeft = new ManifoldMeshBuilder();
      const wWall = kin.leftBridgeWall;                 // 3.0 mm solid wall under M4 Nyloc nut seats
      const wPlate = kin.leftBridgeThick;               // 7.0 mm plate thickness
      const wDriveTop = wWall + kin.leftBridgeDrivePocketD; // Full-depth snap-fit outboard bearing collar (always clears full bearing width!)
      const driveBossR = kin.bearingPocketR + 5.0;      // 5.0 mm radial wall around outboard drive bearing

      const yBridgeRear = kin.yBridgeRear;
      const lbTenonMinY = cm.leftSlotMinY + mTol;
      const lbTenonMaxY = cm.leftSlotMaxY - mTol;
      const yLeftFootRear = cm.yLeftFootRear;
      const zDriveTop = Math.max(pDrv.z + driveBossR + 2.5, p7.z + rBossIdler);
      const p5BridgeHalfW = Math.max(12.5, kin.idlerSocketR + 5.2);
      const zP5TowerTop = pt.zMax + Math.max(12.5, kin.idlerSocketR + 5.2);
      const yP6Left = p6.y - rBossIdler;
      const zP6BridgeTop = p6.z + rBossIdler;
      const ubFront = kin.beltGuideRails.upper.bolts[1];
      const needsUbArch = ubFront && (ubFront.y < pt.y - p5BridgeHalfW - 14.0) && (ubFront.y > p6.y + 14.0);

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
        // Integral 31.5 mm deep structural mortise tenon dropping straight into 01_water_sump_base.stl!
        { x: lbTenonMinY, y: zMotorDeck, r: 0 },
        { x: lbTenonMinY, y: zTenonBot + tCh, r: 0 },
        { x: lbTenonMinY + tCh, y: zTenonBot, r: 0 },
        { x: lbTenonMaxY - tCh, y: zTenonBot, r: 0 },
        { x: lbTenonMaxY, y: zTenonBot + tCh, r: 0 },
        { x: lbTenonMaxY, y: zMotorDeck, r: 0 },
        // Extended lower rear deck shoulder & smooth contoured waist clearing Pin #4 & 06_full_splash_shroud boot cleanly!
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
        // Concentric rounded upper-rear corner hugging P7 omega-wrap smoother idler cleanly inside splash shroud!
        { x: yBridgeRear, y: zDriveTop, r: Math.min(16, Math.max(10, Math.floor(rBossIdler))) },
        { x: pt.y + p5BridgeHalfW + 14.0, y: pt.zMin + 12.0, r: 22 },
        { x: pt.y + p5BridgeHalfW, y: zP5TowerTop, r: 11 },
        { x: pt.y - p5BridgeHalfW, y: zP5TowerTop, r: 11 },
        { x: pt.y - p5BridgeHalfW - 10.0, y: pt.zMin + 8.0, r: 20 },
        // Generous upper-front arch rib wrapping U2 rail bolt socket pocket cleanly when P6 drops low!
        ...(needsUbArch ? [{ x: ubFront.y - 4.0, y: Math.max(zP6BridgeTop + 6.0, ubFront.z + kin.m4SocketR + 6.5), r: 18 }] : []),
        // Smooth curved upper arch over P6 (strictly inside splash guard rVisorInner!)
        { x: p6.y + 10.0, y: zP6BridgeTop, r: 18 },
        { x: yP6Left, y: zP6BridgeTop, r: 12 },
        { x: yP6Left, y: zMouthTop, r: 10 },
        { x: p6.y + 10.0, y: zMouthTop, r: 12 },
        // Matching strengthened rounded inner C-mouth (G3, G2, rear throat, G4, G1, P1!)
        { x: g3.y - rVBoss, y: zG3Ceil, r: 12 },
        { x: g3.y + rVBoss, y: zG3Ceil, r: 14 },
        { x: g2.y - rVBoss, y: zG2Ceil, r: 12 },
        { x: g2.y + rVBoss, y: zG2Ceil, r: 14 },
        { x: yInnerSpine, y: zUpperThroatCorner, r: 22 },
        { x: yInnerSpine, y: kin.tableTopZ + 2.0, r: 0 },
        { x: yInnerSpine, y: kin.tableBottomZ - 7.0, r: 0 },
        { x: yInnerSpine, y: zLowerThroatRoot, r: 20 },
        { x: g4.y + rVBoss, y: zG4Top, r: 12 },
        { x: g4.y - rVBoss, y: zG4Top, r: 12 },
        { x: ySumpBridgeMid, y: zSumpBridgeCeil, r: 22 },
        { x: g1.y + rVBoss, y: zG1Top, r: 12 },
        { x: g1.y - rVBoss, y: zG1Top, r: 12 },
        { x: p1.y + 16.0, y: zP1Top, r: 14 },
        { x: yP1Front, y: zP1Top, r: 11 }
      ], 6));

      // Socket-accessible circular counterbores & tracks on -X Left Bridge (Ø14.0 mm for M4 / 7 mm socket!)
      // so every Nyloc nut spins freely with a standard socket wrench while +X spine pockets hold bolt heads captive!
      const idlerSockets = fixedIdlers.map(s => makeCircle2D(s.y, s.z, kin.idlerSocketR, 36));
      const railSockets = kin.beltGuideRailBolts.map(b => makeCircle2D(b.y, b.z, kin.m4SocketR, 36));
      const vGuideSockets = kin.vGuideStations.map(st =>
        makeSlot2D(
          st.y - st.ux * vSlotHalf, st.z - st.uz * vSlotHalf,
          st.y + st.ux * vSlotHalf, st.z + st.uz * vSlotHalf,
          kin.m4SocketDia,
          16
        )
      );

      // Vertical sliding axle slot + full socket-width Nyloc nut track at P5 (full 36 mm tensioner stroke!)
      const p5SlotBore = makeSlot2D(pt.y, pt.zMin, pt.y, pt.zMax, kin.idlerAxleClearanceR * 2, 10);
      const p5SlotSocketTrack = makeSlot2D(pt.y, pt.zMin - 1.0, pt.y, pt.zMax + 1.0, kin.idlerSocketDia, 16);

      // Horizontal M4 base-mortise cross-bolt bore pinning Left Axle Bridge tenon directly inside 01_water_sump_base!
      const lbCross = cm.crossBolts[0];
      const lbMortiseBore = makeCircle2D(lbCross.y, lbCross.z, kin.boltHoleR, 22);

      // Raised circular outboard bearing boss around P_drive (strictly inside bridgePoly!)
      const driveBossPoly = makeCircle2D(pDrv.y, pDrv.z, driveBossR, 48);

      const leftH0 = [driveCenterBore, ...idlerBores, p5SlotBore, ...vGuideBores, ...railBores, lbMortiseBore];
      const leftH1 = [driveBearingHole, ...idlerSockets, p5SlotSocketTrack, ...vGuideSockets, ...railSockets, lbMortiseBore];

      // Layer 0 [0 .. wWall]: Solid inner support wall with precision axle through-bores & slots
      mbLeft.addTriangulatedZ(bridgePoly, leftH0, 0, false);
      mbLeft.addWallLoop(bridgePoly, 0, wWall, false);
      leftH0.forEach(h => mbLeft.addWallLoop(h, 0, wWall, true));

      // Step at wWall (all holes widen cleanly UPWARD in +w to full socket-clearance pockets -> ZERO overhangs!):
      mbLeft.addTriangulatedZ(driveBearingHole, [driveCenterBore], wWall, true);
      idlerSockets.forEach((sock, i) => mbLeft.addTriangulatedZ(sock, [idlerBores[i]], wWall, true));
      mbLeft.addTriangulatedZ(p5SlotSocketTrack, [p5SlotBore], wWall, true);
      vGuideSockets.forEach((sock, i) => mbLeft.addTriangulatedZ(sock, [vGuideBores[i]], wWall, true));
      railSockets.forEach((sock, i) => mbLeft.addTriangulatedZ(sock, [railBores[i]], wWall, true));

      // Layer 1 [wWall .. wPlate]: Recessed socket-accessible Nyloc nut pockets + P_drive bearing pocket lower section
      mbLeft.addWallLoop(bridgePoly, wWall, wPlate, false);
      leftH1.forEach(h => mbLeft.addWallLoop(h, wWall, wPlate, true));

      // Top of main bridge plate at wPlate (excluding raised P_drive boss island & all socket pockets!)
      const leftTopHoles = [driveBossPoly, ...idlerSockets, p5SlotSocketTrack, ...vGuideSockets, ...railSockets, lbMortiseBore];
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
  // 4. PRINTABLE (Optional): 100% Tool-Free 4-Pin Full-Perimeter Rounded 270° Wet-Belt Splash Shroud
  //    (06_full_splash_shroud.stl — ZERO bolts, ZERO knobs, ZERO rear motor spray gap!)
  //    - Smooth round P6/blade-concentric front visor (pulls back ~23 mm of angular forward jut!)
  //    - Continuous flowing curved upper arch over P6 -> P5 -> P7 (eliminates boxy sharp corners!)
  //    - Full-depth FLUSH 0.15 mm rear wall seal ALL THE WAY DOWN behind P7, P_drive, and P8
  //      (enabled by recessing 12a_gt2_tensioner_block flush inside the spine & slimming 12b knob!)
  //    - 4 widely-spaced 45° self-tightening mushroom bayonet locks (Front-Low, Front-High,
  //      Rear-Upper, & Rear-Lower) clamping the ENTIRE 270° perimeter dead-flat against the spine!
  //    Prints FLAT on its smooth -X sidewall at Z=0 (ZERO supports, <= 45.0° max overhang!).
  // =========================================================================
  if (params.includeSplashHood) {
    const mb = new ManifoldMeshBuilder();
    const sh = kin.fullSplashShroud;
    const bn = sh.bayonet;
    const p6 = kin.p6;
    const p7 = kin.p7;
    const pDrv = kin.pDrive;
    const pt = kin.primaryTensioner;
    const allPins = kin.splashGuardBolts;
    const b0 = allPins[0];
    const b1 = allPins[1];
    const bRearUp = allPins.find(b => b.role === 'rear_upper') || null;
    const bRearLow = allPins.find(b => b.role === 'rear_lower') || null;
    const wallT = sh.wallT;
    const dropZ = sh.dropZ;

    // Local print Z (= world X - sh.outerLeftX) — UNBROKEN full depth wSide..wSpineRight around entire 270° perimeter!
    const wSide = sh.sideWallT;
    const wSpineRight = sh.roofRightX - sh.outerLeftX;

    // Decoupled 45° self-tightening bayonet keyhole pocket depths (all 4 pins share exact vertical dropZ stroke!)
    const wKeyFlareTop = wSpineRight - bn.neckH;                        // 2.2 mm locking neck flange
    const wKeyFlareBot = wKeyFlareTop - (bn.slotEntryR - bn.slotNeckR); // Exact 45.0° dovetail cone!
    const wKeyFloor = Math.max(wSide + 1.5, wSpineRight - (bn.totalH + 0.65)); // +0.65 mm blind pin-tip clearance!

    // Helper: 1-to-1 vertex-matched keyhole pair (full stadium -> locked keyhole) with EVERY loft facet <= 45.0°!
    const makeKeyholePair = (cy, cz, drop, rEntry, rNeck, halfSegs = 16, transSegs = 4) => {
      const fullPts = [];
      const neckPts = [];
      const cosM = Math.max(0, Math.min(0.9999, rNeck / Math.max(1e-4, rEntry)));
      const aM = Math.acos(cosM);
      for (let i = 0; i <= halfSegs; i++) {
        const a = (i / halfSegs) * Math.PI;
        fullPts.push({ x: cy + Math.cos(a) * rEntry, y: cz + Math.sin(a) * rEntry });
        neckPts.push({ x: cy + Math.cos(a) * rNeck,  y: cz + Math.sin(a) * rNeck });
      }
      for (let i = 0; i < transSegs; i++) {
        const a = (Math.PI - aM) + (i / transSegs) * aM;
        const y = (cz - drop) + Math.sin(a) * rEntry;
        fullPts.push({ x: cy - rEntry, y });
        neckPts.push({ x: cy + Math.cos(a) * rEntry, y });
      }
      for (let i = 0; i <= halfSegs; i++) {
        const a = Math.PI + (i / halfSegs) * Math.PI;
        const p = { x: cy + Math.cos(a) * rEntry, y: (cz - drop) + Math.sin(a) * rEntry };
        fullPts.push(p);
        neckPts.push({ x: p.x, y: p.y });
      }
      for (let i = 1; i <= transSegs; i++) {
        const a = (i / transSegs) * aM;
        const y = (cz - drop) + Math.sin(a) * rEntry;
        fullPts.push({ x: cy + rEntry, y });
        neckPts.push({ x: cy + Math.cos(a) * rEntry, y });
      }
      return { full: ensureCCW2D(fullPts), neck: ensureCCW2D(neckPts) };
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

    // 1. Sleek Round P6 / Blade-Concentric Front Visor Arc (wraps P6 cleanly — cuts ~23 mm of angular forward jut!)
    const rP6In = Math.max(kin.idlerBeltFlangeR + kin.primaryBeltT + 2.8, 20.6);
    const rP6Out = rP6In + wallT;
    const aP6Bot = (196 * Math.PI) / 180; // Curving smoothly back toward the blade while strictly clearing P6 at +6 mm lift!
    const aP6Top = (128 * Math.PI) / 180;
    const visorSegs = 12;

    const tipLipPt = {
      x: p6.y + Math.cos(aP6Bot) * (rP6In - 2.0),
      y: p6.z + Math.sin(aP6Bot) * (rP6In - 2.0)
    };
    const visorOutArc = [];
    const visorInArc = [];
    for (let i = 0; i <= visorSegs; i++) {
      const a = aP6Bot + (i / visorSegs) * (aP6Top - aP6Bot);
      visorOutArc.push({ x: p6.y + Math.cos(a) * rP6Out, y: p6.z + Math.sin(a) * rP6Out });
      visorInArc.push({ x: p6.y + Math.cos(a) * rP6In, y: p6.z + Math.sin(a) * rP6In });
    }

    // Upper-front bayonet pad bounds enclosing BOTH b0 and b1 locked + -dropZ entry keyholes with >= 2.6 mm wall!
    const bdx = b1.y - b0.y;
    const bdz = b1.z - b0.z;
    const bLen = Math.hypot(bdx, bdz) || 1;
    const bux = bdx / bLen;
    const buz = bdz / bLen;
    const bnx = -buz;
    const bnz = bux;
    const padOut = bn.slotNeckR + 4.0;
    const padIn = dropZ * bnz + bn.slotEntryR + 2.6;
    const padBack = dropZ * buz + bn.slotEntryR + 3.2;
    const padFwd = bn.slotEntryR + 3.6;
    const ptEar = (b, du, dn) => ({ x: b.y + du * bux + dn * bnx, y: b.z + du * buz + dn * bnz });

    const earOut0 = ptEar(b0, -padBack, +padOut);
    const earOut1 = ptEar(b1, +padFwd, +padOut);
    const earIn0 = ptEar(b0, -padBack, -padIn);
    const earIn1 = ptEar(b1, +padFwd, -padIn);

    // Full-stroke P5 roof crown (rounded top clearing P5 across full stroke & 05_tensioner_knob flare!)
    const p5CrownFlangeR = kin.p5BeltFlangeR || kin.idlerBeltFlangeR;
    const yP5L = pt.y - (p5CrownFlangeR + 4.0);
    const yP5R = pt.y + (p5CrownFlangeR + 4.0);
    const zP5In = sh.p5InZ;
    const zP5Out = sh.p5OutZ;

    // Upper-rear bayonet pad bounds around Pin #3 (bRearUp, between P5 & P7!)
    const rearUpPadTop = bn.slotNeckR + 4.0;
    const rearUpPadBot = dropZ + bn.slotEntryR + 2.8;
    const rearUpPadY = bn.slotEntryR + 4.5;

    // Smooth round P7 upper-rear shoulder sweeping down into the FULL-DEPTH flush rear wall!
    const rP7In = sh.p7InR;
    const rP7Out = rP7In + wallT;
    const yRearIn = p7.y + rP7In;
    const yRearOut = p7.y + rP7Out;
    const aP7Start = (68 * Math.PI) / 180;
    const p7OutArc = [];
    const p7InArc = [];
    for (let i = 0; i <= 8; i++) {
      const a = aP7Start + (i / 8) * (0 - aP7Start);
      p7OutArc.push({ x: p7.y + Math.cos(a) * rP7Out, y: p7.z + Math.sin(a) * rP7Out });
      p7InArc.push({ x: p7.y + Math.cos(a) * rP7In, y: p7.z + Math.sin(a) * rP7In });
    }

    // Rear lower overlap boot + optional integral lower-rear bayonet lock boss (Pin #4, bRearLow!)
    const yBootIn = Math.max(yRearIn, sh.bootInY);
    const yBootOut = yBootIn + wallT;
    const zBootStep = sh.bootStepZ;
    const zBootBot = sh.bootBotZ;
    const hasBootStep = (yBootIn > yRearIn + 0.5);

    const rearLowerOutPts = [];
    const yPin4InBot = bRearLow ? Math.min(yRearIn, bRearLow.y - bn.slotEntryR - 1.5) : yRearIn;
    const yPin4InMid = bRearLow ? Math.min(yRearIn, bRearLow.y - bn.slotNeckR - 1.35) : yRearIn;
    if (bRearLow) {
      const yEarOut = Math.max(yBootOut, bRearLow.y + bn.slotEntryR + 2.2);
      const zEarTop = Math.min(kin.gt2Tensioner.recessZMin - 2.2, bRearLow.z + bn.slotNeckR + 3.2);
      const zEarBot = Math.max(zBootBot + 2.5, bRearLow.z - dropZ - bn.slotEntryR - 2.4);
      rearLowerOutPts.push(
        { x: yRearOut, y: Math.min(kin.gt2Tensioner.recessZMin - 0.6, zEarTop + 2.8), r: 3.0 },
        { x: yEarOut,  y: zEarTop,       r: 3.5 },
        { x: yEarOut,  y: zEarBot,       r: 4.0 },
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

    const rearPinInRelief = bRearLow && (yPin4InBot < yRearIn - 0.35);
    const rearTailIn = rearPinInRelief
      ? [
          { x: yRearIn,    y: Math.min(kin.gt2Tensioner.recessZMin - 1.5, bRearLow.z + bn.slotNeckR + 3.2) },
          { x: yPin4InMid, y: bRearLow.z + 0.2 },
          { x: yPin4InBot, y: bRearLow.z - dropZ + 0.4 },
          { x: yPin4InBot, y: zBootStep },
          { x: yBootIn,    y: zBootStep },
          { x: yBootIn,    y: zBootBot }
        ]
      : (hasBootStep
          ? [
              { x: yRearIn, y: zBootStep },
              { x: yBootIn, y: zBootStep },
              { x: yBootIn, y: zBootBot }
            ]
          : [{ x: yRearIn, y: zBootBot }]);

    // Smoothly filleted continuous upper arch flowing from P6 nose -> b0 -> b1 -> P5 crown -> bRearUp -> P7!
    const upperArchOutCtrl = [
      { x: visorOutArc[visorOutArc.length - 1].x, y: visorOutArc[visorOutArc.length - 1].y, r: 0 },
      { x: earOut0.x, y: earOut0.y, r: 14 },
      { x: earOut1.x, y: earOut1.y, r: 18 },
      { x: yP5L - 6.0, y: zP5Out, r: 16 },
      { x: yP5R + 6.0, y: zP5Out, r: 16 },
      ...(bRearUp
        ? [
            { x: bRearUp.y + rearUpPadY, y: Math.min(zP5Out - 1.0, bRearUp.z + rearUpPadTop + 3.0), r: 18 }
          ]
        : []),
      { x: p7OutArc[0].x, y: p7OutArc[0].y, r: 0 }
    ];
    const upperArchInCtrl = [
      { x: visorInArc[visorInArc.length - 1].x, y: visorInArc[visorInArc.length - 1].y, r: 0 },
      { x: earIn0.x, y: earIn0.y, r: 10 },
      { x: earIn1.x, y: earIn1.y, r: 12 },
      { x: yP5L, y: zP5In, r: 10 },
      { x: yP5R, y: zP5In, r: 10 },
      ...(bRearUp
        ? [
            { x: bRearUp.y - rearUpPadY * 0.5, y: bRearUp.z - rearUpPadBot, r: 10 },
            { x: bRearUp.y + rearUpPadY * 0.7, y: bRearUp.z - rearUpPadBot, r: 10 }
          ]
        : []),
      { x: p7InArc[0].x, y: p7InArc[0].y, r: 0 }
    ];

    const smoothUpperOut = filletOpenChain(upperArchOutCtrl, 6);
    const smoothUpperIn = filletOpenChain(upperArchInCtrl, 5);
    const smoothRearTailOut = filletOpenChain([
      { x: p7OutArc[p7OutArc.length - 1].x, y: p7OutArc[p7OutArc.length - 1].y, r: 0 },
      ...rearLowerOutPts
    ], 4);

    // Complete unbroken 270° outer & inner chains (100% flush to spineInnerX from visor tip all the way to rear deck curb!)
    const fullOuterChain = [
      ...visorOutArc,
      ...smoothUpperOut.slice(1),
      ...p7OutArc.slice(1),
      ...smoothRearTailOut.slice(1)
    ];
    const fullInnerChain = [
      tipLipPt,
      ...visorInArc.slice(1),
      ...smoothUpperIn.slice(1),
      ...p7InArc.slice(1),
      ...rearTailIn
    ];

    const wallBandSolid = ensureCCW2D([
      ...fullOuterChain,
      ...[...fullInnerChain].reverse()
    ]);

    // FULL INSIDE-C SPLASH LINER (spans w = wSide .. wSpineRight right along G3 -> G2 -> rising rear blade,
    // strictly clearing K3, K4, and the P4 blade-keeper bridge even at full +6.0 mm bayonet lift!)
    const rVBoss = 13.0;
    const rBossIdler = Math.max(15.5, kin.idlerBeltPulleyR + 2.5, kin.idlerSocketR + 4.8);
    const yInnerSpine = Math.max(kin.tableMaxY + 4.0, kin.p3.y - rBossIdler);
    const bk = kin.bladeKeepers;
    const k3St = bk && bk.enabled ? bk.stations.find(s => s.id === 'k3') : null;
    const k4St = bk && bk.enabled ? bk.stations.find(s => s.id === 'k4') : null;
    const kLugMinZ = (st) => st
      ? Math.min(st.z - bk.outR, (kin.bladeCenterZ + (st.rOrbit - bk.slotHalfTravel) * st.uz) - bk.lugR)
      : 1e9;
    const zG3Ceil = Math.min(kin.g3.z - rVBoss, kin.g3.rollerZ - kin.g3.rOut - 0.8, kLugMinZ(k4St) - 1.2);
    const zG2Ceil = Math.min(kin.g2.z - rVBoss, kin.g2.rollerZ - kin.g2.rOut - 0.8);
    const dropClr = dropZ + 1.4;
    const linerT = 2.2;

    const p4BridgeClearY = bk && bk.enabled
      ? Math.sqrt(Math.max(100, bk.pBridgeInnerR * bk.pBridgeInnerR - Math.pow((kin.p4.z - kin.bladeCenterZ), 2))) - 1.4
      : 1e9;
    const yLinerRearOut = Math.min(yInnerSpine - 0.8, kin.bladeInnerR - 1.6, p4BridgeClearY);
    const yLinerRearIn = Math.max(kin.tableMaxY - 1.8, yLinerRearOut - linerT);
    const zLinerBot = kin.tableTopZ + 1.5;
    const zLinerG2Out = zG2Ceil - dropClr;
    const zLinerG2In = zLinerG2Out - linerT;
    const zLinerG3Out = zG3Ceil - dropClr;
    const zLinerG3In = zLinerG3Out - linerT;
    const zK3ClearOut = k3St ? (kLugMinZ(k3St) - dropClr - 0.8) : zLinerG2Out;
    const zLinerCorner = Math.max(zLinerBot + 6.0, Math.min(zLinerG2Out - 12.0, zK3ClearOut - 3.0, kin.tableTopZ + 9.0));
    const yLinerG2R = k3St
      ? Math.min(kin.g2.y + rVBoss - 4.0, (k3St.rOrbit - bk.slotHalfTravel) * k3St.ux - bk.lugR - 1.6)
      : (kin.g2.y + rVBoss - 4.0);
    const yLinerG2L = kin.g2.y - rVBoss;
    const yLinerG3R = kin.g3.y + rVBoss;
    const yLinerG3L = kin.g3.y - rVBoss;

    const innerCOutChain = [
      { x: yLinerG3L,     y: zLinerG3Out },
      { x: yLinerG3R,     y: zLinerG3Out },
      { x: yLinerG2L,     y: zLinerG2Out },
      { x: yLinerG2R,     y: Math.min(zLinerG2Out, zK3ClearOut) },
      { x: yLinerRearOut, y: zLinerCorner },
      { x: yLinerRearOut, y: zLinerBot }
    ];
    const innerCInChain = [
      { x: yLinerG3L,       y: zLinerG3In },
      { x: yLinerG3R - 0.6, y: zLinerG3In },
      { x: yLinerG2L - 0.6, y: zLinerG2In },
      { x: yLinerG2R - 1.4, y: Math.min(zLinerG2In, zK3ClearOut - linerT) },
      { x: yLinerRearIn,    y: zLinerCorner - 1.0 },
      { x: yLinerRearIn,    y: zLinerBot }
    ];
    const innerCLinerPoly = ensureCCW2D([
      ...innerCOutChain,
      ...[...innerCInChain].reverse()
    ]);

    // Full-C -X Left Sidewall (covers ENTIRE C-frame from rounded P6 visor -> P5 -> P7 -> P8 -> rear boot -> full inside C!)
    const zP6SkirtBot = Math.min(tipLipPt.y - 2.0, p6.z - kin.idlerBeltFlangeR - 2.0);
    const ySkirtBootFront = Math.min(yPin4InBot - 2.4, yBootIn - 3.2, yRearIn - 2.5);
    const p6UnderPt = { x: p6.y - 8.0, y: zP6SkirtBot };
    const deckStepPt = { x: ySkirtBootFront, y: zLinerBot };
    const bootFrontBotPt = { x: ySkirtBootFront, y: zBootBot };

    const fullInnerCChain = [
      tipLipPt,
      p6UnderPt,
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
      innerCInChain[0],
      p6UnderPt
    ]);

    // Vertical stadium pass-through slot around P_drive outboard collar/shaft (clears BOTH seated & +6.0 mm lifted!)
    const driveBossR = kin.bearingPocketR + 5.0;
    const pDriveCollarSlot = makeSlot2D(
      pDrv.y, pDrv.z - dropZ - 1.0,
      pDrv.y, pDrv.z,
      (driveBossR + 1.6) * 2,
      16
    );

    // All 4 decoupled 45° self-tightening bayonet keyhole slots (Front-Low, Front-High, Rear-Upper, Rear-Lower — 0.0 mm² > 45°!)
    const keyPairs = allPins.map(b => makeKeyholePair(b.y, b.z, dropZ, bn.slotEntryR, bn.slotNeckR, 16, 4));
    const keyFullPolys = keyPairs.map(kp => kp.full);
    const keyNeckPolys = keyPairs.map(kp => kp.neck);

    // Crisp engraved downward cut-direction marker ("DN") on smooth outer -X face (w = 0, flat on bed!)
    const earMidY = 0.5 * (b0.y + b1.y);
    const earMidZ = 0.5 * (b0.z + b1.z);
    const earAngle = Math.atan2(bdz, bdx);
    const rawDnLoops = buildStencilTextLoops('DN', earMidY, earMidZ, 2.4, 3.8, 0.55, 0.50, earAngle, false);
    const dnLoops = textLoopsFitSafely(rawDnLoops, sideWallPoly, 1.2, [pDriveCollarSlot], 1.2, [], 0, true, earAngle)
      ? rawDnLoops
      : [];

    // Custom Through-Cut Open Heart + Connected Center Banner with "NATSUKO" (all the way through 0..wSide!)
    // - Top heart lobes & bottom heart V are wide open all the way through the 2.6 mm shield sidewall.
    // - A solid 16.4 mm horizontal banner spans seamlessly across the heart waist (ZERO floating pieces!).
    // - True-letterform "NATSUKO" (zero-island stencil bridges on A & O, mirrored in u so viewing the
    //   outer -X shield face reads "NATSUKO" cleanly left-to-right!) is cut all the way through the banner.
    const buildNatsukoHeartCutouts = () => {
      const heartCY = 10.0;
      const heartCZ = 211.0;
      const heartScale = 2.35; // 75.2 mm wide x 68.0 mm tall
      const banMidZ = heartCZ + 1.0;
      const banHalfH = 8.2;    // 16.4 mm solid horizontal banner (2.9 mm solid border above & below letters)
      const zBanTop = banMidZ + banHalfH;
      const zBanBot = banMidZ - banHalfH;

      // Parametric heart curve sampled CCW
      const rawHeart = [];
      const hSegs = 120;
      for (let i = 0; i < hSegs; i++) {
        const a = (i / hSegs) * Math.PI * 2;
        const hx = 16 * Math.pow(Math.sin(a), 3);
        const hy = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
        rawHeart.push({ x: heartCY + hx * heartScale, y: heartCZ + (hy + 2.5) * heartScale });
      }
      const heartCCW = ensureCCW2D(rawHeart);

      const clipHalfPlane = (poly, keepFn, intersectFn) => {
        const out = [];
        for (let i = 0; i < poly.length; i++) {
          const cur = poly[i];
          const next = poly[(i + 1) % poly.length];
          const cIn = keepFn(cur);
          const nIn = keepFn(next);
          if (cIn) out.push(cur);
          if (cIn !== nIn) out.push(intersectFn(cur, next));
        }
        return ensureCCW2D(out);
      };

      const heartTopHole = clipHalfPlane(
        heartCCW,
        p => p.y >= zBanTop,
        (a, b) => ({ x: a.x + ((zBanTop - a.y) / (b.y - a.y)) * (b.x - a.x), y: zBanTop })
      );
      const heartBotHole = clipHalfPlane(
        heartCCW,
        p => p.y <= zBanBot,
        (a, b) => ({ x: a.x + ((zBanBot - a.y) / (b.y - a.y)) * (b.x - a.x), y: zBanBot })
      );

      // Zero-island true-letterform "NATSUKO" cut all the way through the solid center banner
      // (mirrorX = true so looking at the outer -X face reads left-to-right!)
      const str = 'NATSUKO';
      const w = 6.6;
      const h = 10.6;
      const t = 1.75;
      const charGap = 1.60;
      const bridgeW = 1.35;
      const chf = Math.min(t * 0.85, w * 0.22);
      const yB1 = t;
      const yM0 = 0.5 * (h - t);
      const yM1 = 0.5 * (h + t);
      const yT0 = h - t;
      const xMidL = 0.5 * (w - t);
      const xMidR = 0.5 * (w + t);
      const xGapL = 0.5 * (w - bridgeW);
      const xGapR = 0.5 * (w + bridgeW);
      const totalW = str.length * w + (str.length - 1) * charGap;
      let xCursor = -totalW * 0.5;
      const y0 = -h * 0.5;
      const textLoops = [];

      const pushGlyph = (rawPts) => {
        const pts = rawPts.map(([px, py]) => ({
          x: heartCY - (xCursor + px), // mirrorX = true for -X viewer perspective (+Y = left, -Y = right)
          y: banMidZ + (y0 + py)
        }));
        const ccw = ensureCCW2D(pts);
        if (ccw && ccw.length >= 3) textLoops.push(ccw);
      };

      for (let i = 0; i < str.length; i++) {
        const ch = str[i];
        if (ch === 'N') {
          const dx = Math.max(0.5, w - 2 * t);
          const dOff = Math.min(h * 0.42, t * Math.hypot(1, h / dx) * 0.88);
          pushGlyph([
            [0, 0], [t, 0], [t, h - dOff], [w - t, 0], [w, 0],
            [w, h], [w - t, h], [w - t, dOff], [t, h], [0, h]
          ]);
        } else if (ch === 'A') {
          const aChf = Math.min(chf * 1.15, xGapL - t - 0.1);
          const yBar0 = h * 0.30;
          const yBar1 = yBar0 + t;
          pushGlyph([
            [0, 0], [t, 0], [t, yBar0], [xGapL, yBar0], [xGapL, yBar1],
            [t, yBar1], [t, yT0 - aChf * 0.35], [t + aChf * 0.35, yT0],
            [xGapL, yT0], [xGapL, h], [aChf, h], [0, h - aChf]
          ]);
          pushGlyph([
            [w - t, 0], [w, 0], [w, h - aChf], [w - aChf, h], [xGapR, h],
            [xGapR, yT0], [w - t - aChf * 0.35, yT0], [w - t, yT0 - aChf * 0.35],
            [w - t, yBar1], [xGapR, yBar1], [xGapR, yBar0], [w - t, yBar0]
          ]);
        } else if (ch === 'T') {
          pushGlyph([
            [xMidL, 0], [xMidR, 0], [xMidR, yT0], [w, yT0],
            [w, h], [0, h], [0, yT0], [xMidL, yT0]
          ]);
        } else if (ch === 'S') {
          pushGlyph([
            [chf, 0], [w - chf, 0], [w, chf], [w, yM1 - chf * 0.6], [w - chf * 0.6, yM1],
            [t, yM1], [t, yT0], [w, yT0], [w, h],
            [chf, h], [0, h - chf], [0, yM0 + chf * 0.6], [chf * 0.6, yM0],
            [w - t, yM0], [w - t, yB1], [0, yB1], [0, 0]
          ]);
        } else if (ch === 'U') {
          pushGlyph([
            [chf, 0], [w - chf, 0], [w, chf], [w, h],
            [w - t, h], [w - t, yB1 + chf * 0.4], [w - t - chf * 0.4, yB1],
            [t + chf * 0.4, yB1], [t, yB1 + chf * 0.4], [t, h], [0, h], [0, chf]
          ]);
        } else if (ch === 'K') {
          const yMid = 0.5 * h;
          const xK = t + t * 0.35;
          pushGlyph([
            [0, 0], [t, 0], [t, yMid - t * 0.35],
            [w - t * 1.15, 0], [w, 0], [w, t * 0.75],
            [xK + t * 0.45, yMid],
            [w, h - t * 0.75], [w, h], [w - t * 1.15, h],
            [t, yMid + t * 0.35], [t, h], [0, h]
          ]);
        } else if (ch === 'O') {
          pushGlyph([
            [chf, 0], [xGapL, 0], [xGapL, yB1], [t + chf * 0.4, yB1], [t, yB1 + chf * 0.4],
            [t, yT0 - chf * 0.4], [t + chf * 0.4, yT0], [xGapL, yT0], [xGapL, h],
            [chf, h], [0, h - chf], [0, chf]
          ]);
          pushGlyph([
            [xGapR, 0], [w - chf, 0], [w, chf], [w, h - chf], [w - chf, h],
            [xGapR, h], [xGapR, yT0], [w - t - chf * 0.4, yT0], [w - t, yT0 - chf * 0.4],
            [w - t, yB1 + chf * 0.4], [w - t - chf * 0.4, yB1], [xGapR, yB1]
          ]);
        }
        xCursor += w + charGap;
      }

      const candidateHoles = [heartTopHole, heartBotHole, ...textLoops].filter(lp => lp && lp.length >= 3);
      return textLoopsFitSafely(candidateHoles, midCavityPoly, 3.0, [pDriveCollarSlot], 3.0, [], 0, true, 0)
        ? candidateHoles
        : [];
    };
    const heartThroughHoles = buildNatsukoHeartCutouts();

    // ---- 100% SUPPORT-FREE WATERTIGHT Z-STACK (w = 0 on -X outer face -> wSpineRight flush at spineInnerX!) ----

    // Layer 0 [0 .. wSide]: Solid Full-C -X left sidewall w/ P_drive pass-through slot & Heart + NATSUKO cutouts!
    mb.addTriangulatedZ(sideWallPoly, [pDriveCollarSlot, ...heartThroughHoles, ...dnLoops], 0, false);
    if (dnLoops.length > 0) {
      addEngravedStencilPockets(mb, dnLoops, 0, 0.55, false);
    }
    mb.addWallLoop(sideWallPoly, 0, wSide, false);
    mb.addWallLoop(pDriveCollarSlot, 0, wSide, true);
    for (let i = 0; i < heartThroughHoles.length; i++) {
      mb.addWallLoop(heartThroughHoles[i], 0, wSide, true);
    }
    mb.addTriangulatedZ(midCavityPoly, [pDriveCollarSlot, ...heartThroughHoles], wSide, true);

    // Full Inside-C Splash Liner (independent rib running uninterrupted from wSide -> wSpineRight!)
    mb.addWallLoop(innerCLinerPoly, wSide, wSpineRight, false);
    mb.addTriangulatedZ(innerCLinerPoly, [], wSpineRight, true);

    // Unbroken Full-Depth 270° Perimeter Wall [wSide .. wSpineRight] (ZERO rear gap — seals flush behind P7/P_drive/P8!)
    mb.addWallLoop(wallBandSolid, wSide, wSpineRight, false);
    mb.addTriangulatedZ(wallBandSolid, keyNeckPolys, wSpineRight, true);

    // 4× Decoupled 45° Self-Tightening Bayonet Keyhole Pockets [wKeyFloor .. wSpineRight] (ZERO supports!)
    keyFullPolys.forEach((fullP, i) => {
      const neckP = keyNeckPolys[i];
      mb.addTriangulatedZ(fullP, [], wKeyFloor, true);
      mb.addWallLoop(fullP, wKeyFloor, wKeyFlareBot, true);
      addLoftWallLoop(mb, fullP, neckP, wKeyFlareBot, wKeyFlareTop, true);
      mb.addWallLoop(neckP, wKeyFlareTop, wSpineRight, true);
    });

    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'upper_splash_hood',
      name: `Tool-Free ${allPins.length}-Point Rounded Full-Inside-C 270° Wet-Belt Splash Shroud`,
      category: 'throat',
      filename: '06_full_splash_shroud.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_BLACK', 'Tough waterproof heat-resistant ABS Full-C enclosure sealing BOTH the 270° outer wet C-belt (flush 0.15 mm rear seal shielding the 775 motor!) AND the full inside C-arch via 4 self-tightening 45° bayonet locks!'),
      opacity: 0.90,
      cutawayGroup: true,
      assemblyTransform: {
        position: [sh.outerLeftX, 0, 0],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [-58, 0, 12],
      printOrientationNote: `ABS — Black (40101). Print FLAT on its smooth -X outer left sidewall at Z=0 (3–4 walls, 20% gyroid, ZERO supports!). Hold 6 mm high, push straight RIGHT (+X) onto all ${allPins.length} mushroom bayonet pins on the spine, and slide DOWN 6 mm to wedge-seal flush along the entire 270° perimeter & rear motor bulkhead!`
    }));
  }

  return parts;
}
