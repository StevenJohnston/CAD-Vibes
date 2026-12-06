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
  makeCircle2D,
  makeRoundedRect2D,
  makeHex2D,
  makeSlot2D
} from '../../../cad/geom2d.js';
import { addStackedZLayers, addKnurledKnob } from '../../../cad/primitives.js';
import { createPart } from '../../../cad/part-contract.js';

// Proper Three.js Euler XYZ (Rx * Ry * Rz) rotation mapping flipped flat-print side profiles:
//   SIDE_PROFILE_NEG = [PI/2, -PI/2, 0]: (u, v, w) -> (-w, -u, +v)
const SIDE_PROFILE_NEG = [Math.PI * 0.5, -Math.PI * 0.5, 0];

export function buildThroatArm(params, kin) {
  const parts = [];

  // =========================================================================
  // 1. PRINTABLE: Unified C-Frame Belt-Drive Spine & High-and-Dry Motor Bulkhead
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
    const wBot = kin.wBot;
    const p5Base = kin.p5Base;
    const p6 = kin.p6;
    const g1 = kin.g1;
    const g2 = kin.g2;
    const g3 = kin.g3;
    const ph = kin.pinchHigh;
    const pt = kin.primaryTensioner;
    const gt = kin.gt2Tensioner;

    const rBossIdler = Math.max(15.5, kin.idlerBeltPulleyR + 2.5);
    const rVBoss = 11.2;                               // Generous wall around 624ZZ V-guide radial slots!
    const zMouthBot = kin.tableBottomZ - 3.0;          // Strictly below worktable underside!
    const yMouthRear = kin.tableMaxY + 4.0;            // Strictly behind worktable rear edge!
    const zMouthTop = p6.z - rBossIdler;               // High above worktable cutting space!
    const zTop = kin.cframeTopZ;
    const yRear = kin.cframeRearY;
    const zMotorDeck = kin.tableBottomZ;               // Seated on dry rear chassis pedestal!
    const zMotorTop = kin.zMotorTop;                   // Clears GT2 tensioner nut bridge & belt cover!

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
    const nutHW = 4.25;  // Traps standard M5 hex nut (8.0 mm AF + 0.5 mm clearance) anti-rotation!

    // Outer C-Frame Spine silhouette in (u = Y_saw, v = Z_saw) — single clean CCW polygon!
    // Bottom belly under P2 matches kin.sumpCradle.zSeat so it rests directly on the sump floor cradle pedestal!
    const zP2Bot = kin.sumpCradle.zSeat;
    const yP1Front = p1.y - rBossIdler;
    const zP1Top = Math.min(kin.pinchLow.bottomZ - 2.0, p1.z + rBossIdler);
    const stabGuideMinY = ph.slotMinY - ph.tanY * 4.0;
    const stabGuideMinZ = ph.slotMinZ - ph.tanZ * 4.0;
    const stabGuideMaxY = ph.slotMaxY + ph.tanY * 4.0;
    const stabGuideMaxZ = ph.slotMaxZ + ph.tanZ * 4.0;

    const yP6Front = params.includeUpperStabilizer
      ? Math.min(p6.y - rBossIdler, Math.min(stabGuideMinY, stabGuideMaxY) - 4.0 - 6.5)
      : (p6.y - rBossIdler);
    const zP6Top = params.includeUpperStabilizer
      ? Math.max(p6.z + rBossIdler + 14.0, Math.max(stabGuideMinZ, stabGuideMaxZ) + 4.0 + 7.5)
      : (p6.z + rBossIdler + 14.0);
    const zP6Bot = params.includeUpperStabilizer
      ? Math.min(zMouthTop, Math.min(stabGuideMinZ, stabGuideMaxZ) - 4.0 - 7.0)
      : (p6.z - 10.0);

    // Sleek raised crown plateau around P5 tensioner + clean rear step clearing the GT2 amber knob!
    const ySpineRearUpper = Math.min(gt.y - 14.5, pDrv.y + 18.0);
    const p5CrownHalfW = tensSlotW * 0.5 + 15.0;
    const yCrownRight = Math.min(ySpineRearUpper - 6.0, pt.y + p5CrownHalfW);
    const yCrownLeft = Math.max(kin.splashGuardBolts[1].y + 10.0, pt.y - p5CrownHalfW);
    const zArchRearShoulder = Math.min(zTop - 14.0, Math.max(zMotorTop + 22.0, p5Base.z + 18.0));
    const zP6Crown = Math.min(zTop - 2.0, Math.max(zP6Top + 6.0, kin.splashGuardBolts[1].z + 11.0));
    const ySplashFrontTop = Math.max(yP6Front + 12.0, kin.splashGuardBolts[0].y - 5.0);
    const zSplashFrontTop = Math.min(zP6Crown - 3.0, Math.max(zP6Top + 2.0, kin.splashGuardBolts[0].z + 10.5));

    // Clean inner-mouth corner near P3/P_drive so the spine stays beefy behind the worktable
    const yInnerSpine = Math.max(yMouthRear, p3.y - rBossIdler);
    const yG2Front = Math.min(yInnerSpine - 1.5, g2.y - rVBoss);
    const zG2Bot = Math.max(kin.tableTopZ + 6.0, g2.z - rVBoss);
    const zG2Top = g2.z + rVBoss;
    const zArchCeil = Math.min(tensSlotZMin - 10.0, p5Base.z - 19.0);
    const zG3Ceil = Math.min(zArchCeil, g3.z - rVBoss);
    const yArchRearCorner = Math.min(pt.y + 18.0, yG2Front - 2.0);

    const makeSpinePoly = (includeLeadChannel) => {
      const pts = [
        // Lower-front jaw around P1 (strictly under worktable & pinch bridge!)
        { x: yP1Front, y: p1.z - 12.0 },
        // Bottom belly around P2
        { x: p2.y - 22.0, y: zP2Bot },
        { x: p2.y + 24.0, y: zP2Bot },
        // Lower-rear sweep past P3
        { x: p3.y + rBossIdler + 4.0, y: p3.z - 12.0 },
        { x: kin.sumpInnerMaxY - 3.0, y: zMotorDeck },
        // Dry rear motor pod base resting squarely on the dry rear chassis deck (Z = tableBottomZ)
        { x: yRear, y: zMotorDeck },
        // Rear vertical edge of high-and-dry motor pod
        { x: yRear, y: zMotorTop - 10.0 },
        { x: yRear - 10.0, y: zMotorTop }
      ];

      // Secondary GT2 tensioner top entry along zMotorTop at gt.y!
      if (includeLeadChannel) {
        pts.push(
          { x: gt.y + leadHW, y: zMotorTop },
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
          { x: gt.y - leadHW, y: gt2NutZTop },
          { x: gt.y - leadHW, y: zMotorTop }
        );
      } else {
        pts.push(
          { x: gt.y + leadHW, y: zMotorTop },
          { x: gt.y - leadHW, y: zMotorTop }
        );
      }

      // Step up from dry rear motor pod (clearing GT2 knob!) to raised upper P5 tensioner crown
      pts.push(
        { x: ySpineRearUpper, y: zMotorTop },
        { x: ySpineRearUpper - 4.0, y: zArchRearShoulder },
        { x: yCrownRight, y: zTop }
      );

      if (includeLeadChannel) {
        // Middle core opens a clean vertical M5 stud passage from zTop down into P5's long-travel tensioner slot!
        pts.push(
          { x: pt.y + leadHW, y: zTop },
          { x: pt.y + leadHW, y: tensSlotZMax },
          { x: pt.y + tensSlotW * 0.5, y: tensSlotZMax },
          { x: pt.y + tensSlotW * 0.5, y: tensSlotZMin },
          { x: pt.y - tensSlotW * 0.5, y: tensSlotZMin },
          { x: pt.y - tensSlotW * 0.5, y: tensSlotZMax },
          { x: pt.y - leadHW, y: tensSlotZMax },
          { x: pt.y - leadHW, y: zTop }
        );
      } else {
        // Outer walls keep unbroken solid top boom with matching collinear vertices at (pt.y ± leadHW, zTop)!
        pts.push(
          { x: pt.y + leadHW, y: zTop },
          { x: pt.y - leadHW, y: zTop }
        );
      }

      pts.push(
        // Upper arch sweeping forward from P5 crown over the relocated splash-guard mount to the P6 horn!
        { x: yCrownLeft, y: zTop },
        { x: kin.splashGuardBolts[1].y + 2.0, y: zP6Crown },
        { x: ySplashFrontTop, y: zSplashFrontTop },
        { x: yP6Front + 8.0, y: zP6Top },
        { x: yP6Front, y: zP6Top - 8.0 },
        { x: yP6Front, y: zP6Bot + 4.0 },
        { x: yP6Front + 4.0, y: zP6Bot },
        { x: p6.y + 10.0, y: zMouthTop },
        // Inner upper arch ceiling wrapping G3 (+106 deg 624ZZ V-guide boss) while clearing full throat height!
        { x: g3.y - rVBoss, y: zG3Ceil },
        { x: g3.y + rVBoss, y: zG3Ceil },
        { x: yArchRearCorner, y: zArchCeil },
        // Inner rear spine face wrapping G2 (+30 deg 624ZZ V-guide boss above worktable, clear of belt cover!)
        { x: yG2Front, y: zG2Top },
        { x: yG2Front, y: zG2Bot },
        { x: yInnerSpine, y: zG2Bot - 4.0 },
        { x: yInnerSpine, y: zMouthBot - 14.0 },
        // Inner lower jaw sweeping forward underneath worktable past G1 (-118 deg 624ZZ boss) to P1!
        { x: p2.y + 18.0, y: p2.z + 18.0 },
        { x: g1.y + rVBoss, y: g1.z + rVBoss },
        { x: g1.y - rVBoss, y: g1.z + rVBoss },
        { x: p1.y + 16.0, y: zP1Top },
        { x: yP1Front + 8.0, y: zP1Top },
        { x: yP1Front, y: zP1Top - 8.0 }
      );

      return ensureCCW2D(pts);
    };

    const spineOuterPoly = makeSpinePoly(false);
    const spineMidPoly = makeSpinePoly(true);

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

    // Secondary GT2 tensioner vertical guide slot + open-top (-X) captive M5 nut insertion window!
    const gt2SlotRect = ensureCCW2D([
      { x: gt.y - gt2SlotW * 0.5, y: gt2SlotZMin },
      { x: gt.y + gt2SlotW * 0.5, y: gt2SlotZMin },
      { x: gt.y + gt2SlotW * 0.5, y: gt2SlotZMax },
      { x: gt.y + leadHW, y: gt2SlotZMax },
      { x: gt.y - leadHW, y: gt2SlotZMax },
      { x: gt.y - gt2SlotW * 0.5, y: gt2SlotZMax }
    ]);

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

    // Exact transition strips at wCore0 (joining gt2SlotRect + gt2NutWindow + zMotorTop into spineMidPoly!)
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

    // Exact full '+' closing polygon at wCore1 (closes both leadscrew channel AND nut pocket behind the +X belt face!)
    const gt2NutAndLeadPoly = ensureCCW2D([
      { x: gt.y - leadHW, y: gt2SlotZMax },
      { x: gt.y + leadHW, y: gt2SlotZMax },
      { x: gt.y + leadHW, y: gt2NutZBot },
      { x: gt.y + nutHW,  y: gt2NutZBot },
      { x: gt.y + nutHW,  y: gt2NutZTop },
      { x: gt.y + leadHW, y: gt2NutZTop },
      { x: gt.y + leadHW, y: zMotorTop },
      { x: gt.y - leadHW, y: zMotorTop },
      { x: gt.y - leadHW, y: gt2NutZTop },
      { x: gt.y - nutHW,  y: gt2NutZTop },
      { x: gt.y - nutHW,  y: gt2NutZBot },
      { x: gt.y - leadHW, y: gt2NutZBot }
    ]);

    // 1. Dual bearing pockets at high-and-dry P_drive (pDrv.y, pDrv.z)
    const bPocketD = kin.bPocketD;
    const driveBearingHole = makeCircle2D(pDrv.y, pDrv.z, kin.bearingPocketR, 48);
    const driveCenterBore = makeCircle2D(pDrv.y, pDrv.z, Math.max(kin.shaftClearanceR + 1.4, params.bearingOD * 0.5 - 2.8), 36);

    // 2. Five fixed belt idler axle bores + recessed hex bolt-head seats at wCore0 (P1, P2, P3, P4, P6)
    //    + single M4 axle bore & hex seat for the Slack-Side Backside Wrap Roller (W_bot)!
    const fixedIdlers = [p1, p2, p3, p4, p6];
    const idlerHexAF = kin.idlerHexAF;
    const idlerBores = fixedIdlers.map(s => makeCircle2D(s.y, s.z, kin.idlerAxleClearanceR, 28));
    const idlerHexes = fixedIdlers.map(s => makeHex2D(s.y, s.z, idlerHexAF));

    const wrapRollers = [wBot];
    const wrapBores = wrapRollers.map(s => makeCircle2D(s.y, s.z, kin.m4HoleR, 26));
    const wrapHexes = wrapRollers.map(s => makeHex2D(s.y, s.z, kin.m4HexAF));

    // 2b. Three radial M4 adjustment slots + outer washer/head recesses for Plastic V-Groove Guides (G1, G2, G3)
    const vSlotHalf = 2.0;
    const vGuideBores = kin.vGuideStations.map(st =>
      makeSlot2D(
        st.y - st.ux * vSlotHalf, st.z - st.uz * vSlotHalf,
        st.y + st.ux * vSlotHalf, st.z + st.uz * vSlotHalf,
        kin.m4HoleR * 2,
        8
      )
    );
    const vGuideRecesses = kin.vGuideStations.map(st =>
      makeSlot2D(
        st.y - st.ux * vSlotHalf, st.z - st.uz * vSlotHalf,
        st.y + st.ux * vSlotHalf, st.z + st.uz * vSlotHalf,
        9.2,
        10
      )
    );

    // 2c. Blade-tangent M4 through-slot + outer 8.0 mm anti-rotation guide channel (+X)
    //     + inner flush anti-rotation M4 hex-nut channel (-X, w = 0..wCore0, zero visor interference!)
    const stabBoltSlot = params.includeUpperStabilizer
      ? makeSlot2D(ph.slotMinY, ph.slotMinZ, ph.slotMaxY, ph.slotMaxZ, kin.m4HoleR * 2, 8)
      : null;
    const stabNutTrack = params.includeUpperStabilizer
      ? makeSlot2D(
          ph.slotMinY - ph.tanY * 2.0, ph.slotMinZ - ph.tanZ * 2.0,
          ph.slotMaxY + ph.tanY * 2.0, ph.slotMaxZ + ph.tanZ * 2.0,
          kin.m4HexAF, 10
        )
      : null;
    const stabGuideTrack = params.includeUpperStabilizer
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
      params.motorOD + 2.4,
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

    // 4. Splash guard (captive +X hex nuts at wCore1), 3-point Belt Cover (flush -X captive hex nuts at wCore0),
    //    and 3x Horizontal C-Frame Base Saddle cross-bolts (flush +X hex head recesses at zFlangeStart!)
    const guardHoles = kin.splashGuardBolts.map(b => makeCircle2D(b.y, b.z, kin.boltHoleR, 22));
    const guardHexes = kin.splashGuardBolts.map(b => makeHex2D(b.y, b.z, kin.boltHexAF));
    const coverHoles = kin.beltCoverBolts.map(b => makeCircle2D(b.y, b.z, kin.boltHoleR, 22));
    const coverHexes = kin.beltCoverBolts.map(b => makeHex2D(b.y, b.z, kin.boltHexAF));
    const saddleHoles = kin.cframeSaddle.crossBolts.map(b => makeCircle2D(b.y, b.z, kin.boltHoleR, 22));
    const saddleHexes = kin.cframeSaddle.crossBolts.map(b => makeHex2D(b.y, b.z, kin.boltHexAF));

    // Assemble watertight 5-layer Z_print stack (w = 0 is inner wet-facing side X=spineInnerX, w = thick is outer flat bed face X=spineOuterX):
    const wCore0 = kin.wCore0;
    const wCore1 = kin.wCore1;

    const mb = new ManifoldMeshBuilder();

    // All double-shear axle bolt heads (P1–P4, P6, W_bot, G1–G3) seat at wCore0 (4.2 mm wall) so unified M4×30 bolts reach
    // cleanly across the pulleys through the removable Left Axle Bridge and full M4 Nyloc nuts!
    const innerGuideHolesL0 = [...vGuideBores, ...(stabNutTrack ? [stabNutTrack] : [])];
    const midGuideHoles = [...vGuideRecesses, ...(stabBoltSlot ? [stabBoltSlot] : [])];
    const outerGuideHoles = [...vGuideRecesses, ...(stabGuideTrack ? [stabGuideTrack] : [])];

    const h0 = [driveBearingHole, ...idlerBores, ...wrapBores, ...innerGuideHolesL0, motorBodyRecess, tensSlotRect, gt2SlotRect, gt2NutWindow, ...guardHoles, ...coverHexes, ...saddleHoles];
    const h1 = [driveBearingHole, ...idlerHexes, ...wrapHexes, ...midGuideHoles, motorBodyRecess, ...guardHoles, ...coverHoles, ...saddleHoles]; // both tensioner slots & nut pocket merged into spineMidPoly!
    const h2 = [driveCenterBore, ...idlerHexes, ...wrapHexes, ...midGuideHoles, motorBodyRecess, ...guardHoles, ...coverHoles, ...saddleHoles];
    const h3 = [driveBearingHole, ...idlerHexes, ...wrapHexes, ...outerGuideHoles, motorBodyRecess, tensSlotRect, gt2SlotRect, ...guardHexes, ...coverHoles, ...saddleHoles];
    const h4 = [driveBearingHole, ...idlerHexes, ...wrapHexes, ...outerGuideHoles, pilotSlot, motorSlotTop, motorSlotBot, tensSlotRect, gt2SlotRect, ...guardHexes, ...coverHoles, ...saddleHexes];

    // Bottom cap at w = 0
    mb.addTriangulatedZ(spineOuterPoly, h0, 0, false);

    // Layer 0 [0 .. wCore0]
    mb.addWallLoop(spineOuterPoly, 0, wCore0, false);
    h0.forEach(h => mb.addWallLoop(h, 0, wCore0, true));

    // Transition at wCore0:
    //   - Both M5 leadscrew channels open (+w)
    //   - Inner stabilizer M4 nut track & belt cover hex pockets step to through-bores (-w)
    //   - All double-shear axle bores (P1–P4, P6, W_bot, G1–G3) widen to hex/washer head seats (+w) for M4×30 bolts!
    mb.addTriangulatedZ(leadChannelRect, [], wCore0, true);
    mb.addTriangulatedZ(gt2LeadUpperRect, [], wCore0, true);
    mb.addTriangulatedZ(gt2LeadLowerRect, [], wCore0, true);
    if (stabNutTrack && stabBoltSlot) {
      mb.addTriangulatedZ(stabNutTrack, [stabBoltSlot], wCore0, false);
    }
    coverHexes.forEach((hex, i) => {
      mb.addTriangulatedZ(hex, [coverHoles[i]], wCore0, false);
    });
    idlerHexes.forEach((hex, i) => {
      mb.addTriangulatedZ(hex, [idlerBores[i]], wCore0, true);
    });
    wrapHexes.forEach((hex, i) => {
      mb.addTriangulatedZ(hex, [wrapBores[i]], wCore0, true);
    });
    vGuideRecesses.forEach((rec, i) => {
      mb.addTriangulatedZ(rec, [vGuideBores[i]], wCore0, true);
    });

    // Layer 1 [wCore0 .. bPocketD]
    mb.addWallLoop(spineMidPoly, wCore0, bPocketD, false);
    h1.forEach(h => mb.addWallLoop(h, wCore0, bPocketD, true));

    // Transition at bPocketD: drive bearing pocket steps inward to central shaft bore lip (downward-facing ring in -w)
    mb.addTriangulatedZ(driveBearingHole, [driveCenterBore], bPocketD, false);

    // Layer 2 [bPocketD .. wCore1]
    mb.addWallLoop(spineMidPoly, bPocketD, wCore1, false);
    h2.forEach(h => mb.addWallLoop(h, bPocketD, wCore1, true));

    // Transition at wCore1:
    //   - Primary & GT2 M5 leadscrew channels + GT2 captive M5 nut pocket close (downward-facing in -w)
    //   - drive center bore widens back to dry-side bearing pocket (upward-facing ring in +w)
    //   - splash guard holes widen to captive hex-nut pockets, and stabilizer M4 slot widens to 8.0 mm guide channel (+w!)
    mb.addTriangulatedZ(leadChannelRect, [], wCore1, false);
    mb.addTriangulatedZ(gt2NutAndLeadPoly, [], wCore1, false);
    mb.addTriangulatedZ(driveBearingHole, [driveCenterBore], wCore1, true);
    guardHexes.forEach((hex, i) => {
      mb.addTriangulatedZ(hex, [guardHoles[i]], wCore1, true);
    });
    if (stabGuideTrack && stabBoltSlot) {
      mb.addTriangulatedZ(stabGuideTrack, [stabBoltSlot], wCore1, true);
    }

    // Layer 3 [wCore1 .. zFlangeStart]
    mb.addWallLoop(spineOuterPoly, wCore1, zFlangeStart, false);
    h3.forEach(h => mb.addWallLoop(h, wCore1, zFlangeStart, true));

    // Transition at zFlangeStart:
    //   - wide motorBodyRecess steps down to pilotSlot + motorSlotTop + motorSlotBot (-w)
    //   - 3x saddle cross-bolt bores widen to flush outer +X hex bolt-head recesses (+w!)
    mb.addTriangulatedZ(motorBodyRecess, [pilotSlot, motorSlotTop, motorSlotBot], zFlangeStart, false);
    saddleHexes.forEach((hex, i) => {
      mb.addTriangulatedZ(hex, [saddleHoles[i]], zFlangeStart, true);
    });

    // Layer 4 [zFlangeStart .. thick]
    mb.addWallLoop(spineOuterPoly, zFlangeStart, thick, false);
    h4.forEach(h => mb.addWallLoop(h, zFlangeStart, thick, true));

    // Top cap at w = thick (flat outer face!)
    mb.addTriangulatedZ(spineOuterPoly, h4, thick, true);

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
      color: 0x1e3a5f,
      roughness: 0.42,
      metalness: 0.16,
      assemblyTransform: {
        position: [kin.spineOuterX, 0, 0],
        rotation: SIDE_PROFILE_NEG
      },
      explodedOffset: [32, 0, 22],
      printOrientationNote: 'Pre-oriented FLAT on its outer right flange (Z=0) — ZERO supports! Prints all 6 belt pulley axles, 36 mm P5 C-belt tensioner tower, rear GT2 belt tensioner slot + captive M5 nut window, ±6 mm motor slots, 3× 624ZZ V-guide slots, and upper stabilizer track in ONE laser-accurate XY plane.'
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
      const wDriveTop = wWall + kin.bPocketD;           // ~10.3 mm raised outboard 608-2RS collar around P_drive!
      const driveBossR = kin.bearingPocketR + 5.0;      // 5.0 mm radial wall around outboard drive bearing

      const yBridgeRear = kin.yBridgeRear;
      const zDriveTop = pDrv.z + driveBossR + 2.5;
      const idlerHexCircumR = kin.idlerHexAF / Math.sqrt(3);
      const p5BridgeHalfW = Math.max(12.0, idlerHexCircumR + 7.0);
      const zP5TowerTop = pt.zMax + Math.max(11.5, idlerHexCircumR + 6.5);
      const yP6Left = p6.y - rBossIdler;
      const zP6BridgeTop = p6.z + rBossIdler;

      const bridgePoly = ensureCCW2D([
        // Lower-front P1 jaw (clears under-table pinch bridge!)
        { x: yP1Front, y: p1.z - 12.0 },
        // Bottom belly around P2 (seats directly onto sump floor cradle pedestal!)
        { x: p2.y - 22.0, y: zP2Bot },
        { x: p2.y + 24.0, y: zP2Bot },
        // Lower-rear sweep past P3 clearing sump rear wall cleanly onto the solid dry rear deck (Z = tableBottomZ)!
        { x: p3.y + rBossIdler + 4.0, y: p3.z - 12.0 },
        { x: kin.sumpInnerMaxY - 3.0, y: zMotorDeck },
        { x: yBridgeRear, y: zMotorDeck },
        { x: yBridgeRear, y: zDriveTop },
        // Upper-rear sweep up to P5 vertical tensioner slot tower (keeping generous wall around full 36 mm slot!)
        { x: pt.y + p5BridgeHalfW + 12.0, y: pt.zMin + 10.0 },
        { x: pt.y + p5BridgeHalfW, y: zP5TowerTop },
        { x: pt.y - p5BridgeHalfW, y: zP5TowerTop },
        { x: pt.y - p5BridgeHalfW - 8.0, y: pt.zMin + 6.0 },
        // Upper arch over P6 (strictly inside splash guard rVisorInner!)
        { x: p6.y + 8.0, y: zP6BridgeTop },
        { x: yP6Left + 6.0, y: zP6BridgeTop },
        { x: yP6Left, y: zP6BridgeTop - 6.0 },
        { x: yP6Left, y: zMouthTop + 4.0 },
        { x: p6.y + 10.0, y: zMouthTop },
        // Open C-mouth matching right spine clearances (G3, G2, worktable, G1, P1)
        { x: g3.y - rVBoss, y: zG3Ceil },
        { x: g3.y + rVBoss, y: zG3Ceil },
        { x: yArchRearCorner, y: zArchCeil },
        { x: yG2Front, y: zG2Top },
        { x: yG2Front, y: zG2Bot },
        { x: yInnerSpine, y: zG2Bot - 4.0 },
        { x: yInnerSpine, y: zMouthBot - 14.0 },
        { x: p2.y + 18.0, y: p2.z + 18.0 },
        { x: g1.y + rVBoss, y: g1.z + rVBoss },
        { x: g1.y - rVBoss, y: g1.z + rVBoss },
        { x: p1.y + 16.0, y: zP1Top },
        { x: yP1Front + 8.0, y: zP1Top },
        { x: yP1Front, y: zP1Top - 8.0 }
      ]);

      // Vertical sliding M4 slot + outer M4 hex/Nyloc nut track at P5 (full 36 mm tensioner stroke!)
      const p5SlotBore = makeSlot2D(pt.y, pt.zMin, pt.y, pt.zMax, kin.idlerAxleClearanceR * 2, 10);
      const p5SlotNutTrack = makeSlot2D(pt.y, pt.zMin - 1.5, pt.y, pt.zMax + 1.5, kin.idlerHexAF + 0.5, 10);

      // Horizontal M4 base-saddle cross-bolt bore anchoring Left Axle Bridge rear foot into 03c_cframe_portal_saddle!
      const lbCross = kin.cframeSaddle.crossBolts[0];
      const lbSaddleBore = makeCircle2D(lbCross.y, lbCross.z, kin.boltHoleR, 22);

      // Raised circular outboard bearing boss around P_drive (strictly inside bridgePoly!)
      const driveBossPoly = makeCircle2D(pDrv.y, pDrv.z, driveBossR, 48);

      const leftH0 = [driveCenterBore, ...idlerBores, ...wrapBores, p5SlotBore, ...vGuideBores, lbSaddleBore];
      const leftH1 = [driveBearingHole, ...idlerHexes, ...wrapHexes, p5SlotNutTrack, ...vGuideRecesses, lbSaddleBore];

      // Layer 0 [0 .. wWall]: Solid inner support wall with precision axle through-bores & slots
      mbLeft.addTriangulatedZ(bridgePoly, leftH0, 0, false);
      mbLeft.addWallLoop(bridgePoly, 0, wWall, false);
      leftH0.forEach(h => mbLeft.addWallLoop(h, 0, wWall, true));

      // Step at wWall (all holes widen cleanly UPWARD in +w -> ZERO overhangs!):
      mbLeft.addTriangulatedZ(driveBearingHole, [driveCenterBore], wWall, true);
      idlerHexes.forEach((hex, i) => mbLeft.addTriangulatedZ(hex, [idlerBores[i]], wWall, true));
      wrapHexes.forEach((hex, i) => mbLeft.addTriangulatedZ(hex, [wrapBores[i]], wWall, true));
      mbLeft.addTriangulatedZ(p5SlotNutTrack, [p5SlotBore], wWall, true);
      vGuideRecesses.forEach((rec, i) => mbLeft.addTriangulatedZ(rec, [vGuideBores[i]], wWall, true));

      // Layer 1 [wWall .. wPlate]: Recessed M4 Nyloc nut pockets + P_drive bearing pocket lower section
      mbLeft.addWallLoop(bridgePoly, wWall, wPlate, false);
      leftH1.forEach(h => mbLeft.addWallLoop(h, wWall, wPlate, true));

      // Top of main bridge plate at wPlate (excluding raised P_drive boss island & all other pockets!)
      const leftTopHoles = [driveBossPoly, ...idlerHexes, ...wrapHexes, p5SlotNutTrack, ...vGuideRecesses, lbSaddleBore];
      mbLeft.addTriangulatedZ(bridgePoly, leftTopHoles, wPlate, true);

      // Layer 2 [wPlate .. wDriveTop]: Raised outboard bearing collar around P_drive
      if (wDriveTop > wPlate + 0.2) {
        mbLeft.addWallLoop(driveBossPoly, wPlate, wDriveTop, false);
        mbLeft.addWallLoop(driveBearingHole, wPlate, wDriveTop, true);
        mbLeft.addTriangulatedZ(driveBossPoly, [driveBearingHole], wDriveTop, true);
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
        color: 0x2563eb,
        roughness: 0.4,
        metalness: 0.16,
        cutawayGroup: true,
        assemblyTransform: {
          position: [kin.leftBridgeInnerX, 0, 0],
          rotation: SIDE_PROFILE_NEG
        },
        explodedOffset: [-78, 0, 12],
        printOrientationNote: 'Pre-oriented FLAT on its inner pulley-facing side (Z=0) — ZERO supports! Clears the sump rear wall cleanly, seats onto the dry rear deck & sump floor cradle, and bolts into 03c_cframe_portal_saddle.stl.'
      }));
    }

    // =========================================================================
    // 1c. PRINTABLE: Bolted C-Frame Portal Base Saddle (03c_cframe_portal_saddle.stl)
    //     + Bolted Right Spine Clamp Rail (03d_cframe_right_clamp.stl)
    //     Anchors BOTH cframe_drive_spine AND cframe_left_bridge rigidly onto the solid
    //     dry rear deck of 01_water_sump_base.stl via 4x wide-stance vertical M4 deck bolts
    //     AND 3x horizontal M4 cross-bolts — creating a zero-wobble bolted portal frame!
    // =========================================================================
    {
      const cs = kin.cframeSaddle;
      const tol = params.slidingClearance;
      const y0 = cs.minY;
      const y1 = cs.maxY;
      const yB = cs.yBridgeRear + tol;
      const xRight = kin.spineInnerX - tol;
      const xBridgeIn = kin.leftBridgeInnerX + tol;
      const xBridgeOut = kin.leftBridgeOuterX - tol;
      const xLeftWing = cs.leftWingOuterX;
      const xRearLeft = cs.rearLeftOuterX;

      const chHW = Math.max(2.3, kin.boltHoleR + 0.1); // 4.6 mm bridged horizontal M4 cross-bolt channel
      const b0y = cs.crossBolts[0].y;
      const b1y = cs.crossBolts[1].y;
      const b2y = cs.crossBolts[2].y;
      const yJoinEnd = Math.min(b1y - chHW - 1.5, yB + 7.5);

      const z0 = 0;
      const zB0 = Math.max(2.5, (cs.crossBoltZ - kin.tableBottomZ) - chHW); // ~3.5 mm
      const zB1 = Math.min(cs.height - 2.4, (cs.crossBoltZ - kin.tableBottomZ) + chHW); // ~8.1 mm
      const zTop = cs.height; // 11.5 mm

      // Full saddle footprint with exact collinear split vertices at every cross-bolt channel edge!
      const saddlePoly = ensureCCW2D([
        // Front-left wing bottom edge -> inner-left channel around cframe_left_bridge -> center web front
        { x: xLeftWing,  y: y0 },
        { x: xBridgeOut, y: y0 },
        { x: xBridgeOut, y: b0y - chHW },
        { x: xBridgeOut, y: b0y + chHW },
        { x: xBridgeOut, y: yB },
        { x: xBridgeIn,  y: yB },
        { x: xBridgeIn,  y: b0y + chHW },
        { x: xBridgeIn,  y: b0y - chHW },
        { x: xBridgeIn,  y: y0 },
        { x: xRight,     y: y0 },
        // Right face flush against cframe_drive_spine (-X) with splits at all 3 cross-bolts
        { x: xRight,     y: b0y - chHW },
        { x: xRight,     y: b0y + chHW },
        { x: xRight,     y: b1y - chHW },
        { x: xRight,     y: b1y + chHW },
        { x: xRight,     y: b2y - chHW },
        { x: xRight,     y: b2y + chHW },
        { x: xRight,     y: y1 },
        // Rear edge -> left rear face (clear of motor cradle) with splits at b2, b1 -> tie-beam behind left bridge -> left wing
        { x: xRearLeft,  y: y1 },
        { x: xRearLeft,  y: b2y + chHW },
        { x: xRearLeft,  y: b2y - chHW },
        { x: xRearLeft,  y: b1y + chHW },
        { x: xRearLeft,  y: b1y - chHW },
        { x: xRearLeft,  y: yJoinEnd },
        { x: xLeftWing,  y: yJoinEnd },
        { x: xLeftWing,  y: b0y + chHW },
        { x: xLeftWing,  y: b0y - chHW }
      ]);

      // Layer 1 [zB0 .. zB1] splits saddlePoly into 5 clean solid pillar blocks leaving 3 open horizontal M4 channels!
      const blockFL = ensureCCW2D([
        { x: xLeftWing, y: y0 }, { x: xBridgeOut, y: y0 },
        { x: xBridgeOut, y: b0y - chHW }, { x: xLeftWing, y: b0y - chHW }
      ]);
      const blockFC = ensureCCW2D([
        { x: xBridgeIn, y: y0 }, { x: xRight, y: y0 },
        { x: xRight, y: b0y - chHW }, { x: xBridgeIn, y: b0y - chHW }
      ]);
      const blockMid = ensureCCW2D([
        { x: xLeftWing, y: b0y + chHW }, { x: xBridgeOut, y: b0y + chHW },
        { x: xBridgeOut, y: yB }, { x: xBridgeIn, y: yB },
        { x: xBridgeIn, y: b0y + chHW }, { x: xRight, y: b0y + chHW },
        { x: xRight, y: b1y - chHW }, { x: xRearLeft, y: b1y - chHW },
        { x: xRearLeft, y: yJoinEnd }, { x: xLeftWing, y: yJoinEnd }
      ]);
      const blockRearMid = ensureCCW2D([
        { x: xRearLeft, y: b1y + chHW }, { x: xRight, y: b1y + chHW },
        { x: xRight, y: b2y - chHW }, { x: xRearLeft, y: b2y - chHW }
      ]);
      const blockRearEnd = ensureCCW2D([
        { x: xRearLeft, y: b2y + chHW }, { x: xRight, y: b2y + chHW },
        { x: xRight, y: y1 }, { x: xRearLeft, y: y1 }
      ]);

      // Exact horizontal cross-bolt channel floor/ceiling strips
      const chanFL = ensureCCW2D([
        { x: xLeftWing, y: b0y - chHW }, { x: xBridgeOut, y: b0y - chHW },
        { x: xBridgeOut, y: b0y + chHW }, { x: xLeftWing, y: b0y + chHW }
      ]);
      const chanFC = ensureCCW2D([
        { x: xBridgeIn, y: b0y - chHW }, { x: xRight, y: b0y - chHW },
        { x: xRight, y: b0y + chHW }, { x: xBridgeIn, y: b0y + chHW }
      ]);
      const chanB1 = ensureCCW2D([
        { x: xRearLeft, y: b1y - chHW }, { x: xRight, y: b1y - chHW },
        { x: xRight, y: b1y + chHW }, { x: xRearLeft, y: b1y + chHW }
      ]);
      const chanB2 = ensureCCW2D([
        { x: xRearLeft, y: b2y - chHW }, { x: xRight, y: b2y - chHW },
        { x: xRight, y: b2y + chHW }, { x: xRearLeft, y: b2y + chHW }
      ]);
      const channels = [chanFL, chanFC, chanB1, chanB2];

      // 2x vertical M4 deck anchor bores + recessed counterbores (bolts #0 Front-Left & #2 Rear-Center!)
      const db0 = kin.cframeMountBolts[0];
      const db2 = kin.cframeMountBolts[2];
      const db0Bore = makeCircle2D(db0.x, db0.y, kin.boltHoleR, 24);
      const db2Bore = makeCircle2D(db2.x, db2.y, kin.boltHoleR, 24);
      const db0Head = makeCircle2D(db0.x, db0.y, 4.6, 28); // Flush recessed socket for M4 hex head + wrench!
      const db2Head = makeCircle2D(db2.x, db2.y, 4.6, 28);

      const mbSad = new ManifoldMeshBuilder();
      // Layer 0 [0 .. zB0]: Continuous solid base slab
      mbSad.addTriangulatedZ(saddlePoly, [db0Bore, db2Bore], z0, false);
      mbSad.addWallLoop(saddlePoly, z0, zB0, false);
      mbSad.addWallLoop(db0Bore, z0, zB0, true);
      mbSad.addWallLoop(db2Bore, z0, zB0, true);

      // Step at zB0: 4 cross-bolt channel floors face UP (+Z)
      channels.forEach(ch => mbSad.addTriangulatedZ(ch, [], zB0, true));

      // Layer 1 [zB0 .. zB1]: 5 solid pillar blocks leaving open 4.6x4.6 mm horizontal cross-bolt channels!
      mbSad.addWallLoop(blockFL, zB0, zB1, false);
      mbSad.addWallLoop(blockFC, zB0, zB1, false);
      mbSad.addWallLoop(blockMid, zB0, zB1, false);
      mbSad.addWallLoop(db0Bore, zB0, zB1, true);
      mbSad.addWallLoop(blockRearMid, zB0, zB1, false);
      mbSad.addWallLoop(db2Bore, zB0, zB1, true);
      mbSad.addWallLoop(blockRearEnd, zB0, zB1, false);

      // Step at zB1: 4 bridged channel ceilings face DOWN (-Z); deck bolt bores widen UPWARD (+Z) to flush head pockets!
      channels.forEach(ch => mbSad.addTriangulatedZ(ch, [], zB1, false));
      mbSad.addTriangulatedZ(db0Head, [db0Bore], zB1, true);
      mbSad.addTriangulatedZ(db2Head, [db2Bore], zB1, true);

      // Layer 2 [zB1 .. zTop]: Continuous bridged top cap with flush M4 head counterbores
      mbSad.addWallLoop(saddlePoly, zB1, zTop, false);
      mbSad.addWallLoop(db0Head, zB1, zTop, true);
      mbSad.addWallLoop(db2Head, zB1, zTop, true);
      mbSad.addTriangulatedZ(saddlePoly, [db0Head, db2Head], zTop, true);
      mbSad.ensureOutwardWinding();

      parts.push(createPart({
        id: 'cframe_portal_saddle',
        name: 'Bolted C-Frame Portal Base Saddle (Left & Center Clamp)',
        category: 'throat',
        filename: '03c_cframe_portal_saddle.stl',
        mesh: mbSad,
        printable: true,
        qty: 1,
        color: 0x0ea5e9,
        roughness: 0.4,
        metalness: 0.14,
        assemblyTransform: { position: [0, 0, kin.tableBottomZ], rotation: [0, 0, 0] },
        explodedOffset: [-18, 12, 36],
        printOrientationNote: 'Print flat on Z=0 (ZERO supports — 4.6 mm cross-bolt passages bridge cleanly!). Clamps BOTH cframe_left_bridge & cframe_drive_spine via 3x horizontal M4 cross-bolts and bolts down into the solid rear deck.'
      }));

      // 1d. PRINTABLE: Bolted Right Spine Clamp Rail (03d_cframe_right_clamp.stl)
      //     Abuts the +X face of cframe_drive_spine below the belt safety cover, sandwiching the spine
      //     rigidly between 03c & 03d with 2x flush counterbored vertical M4 deck bolts!
      const mbRC = new ManifoldMeshBuilder();
      const rcX0 = kin.spineOuterX + tol;
      const rcX1 = cs.rightWingOuterX;
      const rcH = cs.flangeH; // 5.2 mm tall (clears belt_safety_cover bottom cleanly!)
      const rcHeadFloor = Math.max(2.0, rcH - 3.0);
      const rcPoly = makeRoundedRect2D(0.5 * (rcX0 + rcX1), 0.5 * (y0 + y1), rcX1 - rcX0, y1 - y0, 2.2, 4);
      const db1 = kin.cframeMountBolts[1];
      const db3 = kin.cframeMountBolts[3];
      const rcBores = [
        makeCircle2D(db1.x, db1.y, kin.boltHoleR, 24),
        makeCircle2D(db3.x, db3.y, kin.boltHoleR, 24)
      ];
      const rcHeads = [
        makeCircle2D(db1.x, db1.y, 4.4, 28),
        makeCircle2D(db3.x, db3.y, 4.4, 28)
      ];

      addStackedZLayers(mbRC, [
        { zLow: 0, zHigh: rcHeadFloor, outer: rcPoly, holes: rcBores },
        { zLow: rcHeadFloor, zHigh: rcH, outer: rcPoly, holes: rcHeads }
      ]);
      mbRC.ensureOutwardWinding();

      parts.push(createPart({
        id: 'cframe_right_clamp',
        name: 'Bolted C-Frame Right Spine Clamp Rail',
        category: 'throat',
        filename: '03d_cframe_right_clamp.stl',
        mesh: mbRC,
        printable: true,
        qty: 1,
        color: 0x0ea5e9,
        roughness: 0.4,
        metalness: 0.14,
        assemblyTransform: { position: [0, 0, kin.tableBottomZ], rotation: [0, 0, 0] },
        explodedOffset: [58, 12, 18],
        printOrientationNote: 'Print flat on Z=0 (ZERO supports). Bolts down flush onto the solid rear deck alongside +X of cframe_drive_spine (underneath the belt cover) to sandwich the C-frame spine rigidly.'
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
    const wPocketFloor = Math.max(flangeT + 2.0, Math.min(wHexFloor - 0.6, totalW - 6.0, wLeadCenter - 4.4));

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
      name: 'Primary C-Belt Tensioner Sliding Block (P5, 36 mm Stroke)',
      category: 'throat',
      filename: '04_upper_tensioner_block.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x0ea5e9,
      roughness: 0.36,
      metalness: 0.14,
      assemblyTransform: {
        position: [kin.spineOuterX + flangeT, pt.y, pt.zActive],
        rotation: SIDE_PROFILE_NEG
      },
      explodedOffset: [42, 6, 48],
      printOrientationNote: 'Print flat on Z=0 (outer flange down, captive M5 hex-head T-pocket UP — ZERO supports!). Drop an M5×65 hex bolt head into the T-pocket (stud UP) before sliding into the spine.'
    }));
  }

  // =========================================================================
  // 3. PRINTABLE: Knurled M5 Top Primary C-Belt Tensioner Nut-Knob
  //    Press an M5 hex nut into the top socket; spins smoothly on top of cframeTopZ,
  //    pulling the M5×65 stud + P5 carriage UPWARD as you turn clockwise!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const knobH = 9.5;
    const stemH = 3.5;
    addKnurledKnob(mb, {
      outerR: 13.5,
      fluteDepth: 1.5,
      flutes: 16,
      height: knobH,
      stemR: 6.8,
      stemHeight: stemH,
      boreR: 2.75,
      hexAF: 8.35,
      hexDepth: 4.4
    });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    parts.push(createPart({
      id: 'tensioner_knob',
      name: 'Knurled Primary C-Belt Tensioner Nut-Knob (M5)',
      category: 'throat',
      filename: '05_tensioner_knob.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0xf59e0b,
      roughness: 0.38,
      metalness: 0.12,
      assemblyTransform: {
        position: [kin.leadCenterX, kin.primaryTensioner.y, kin.cframeTopZ + knobH + stemH],
        rotation: [Math.PI, 0, 0]
      },
      explodedOffset: [0, 8, 86],
      printOrientationNote: 'Print flat on Z=0. Press an M5 hex nut into the top socket; place an M5 washer under the stem on top of the spine and spin onto the M5×65 pull-stud (turn CW to tighten C-belt!).'
    }));
  }

  // =========================================================================
  // 4. PRINTABLE (Optional): Curved Front Splash Guard & P6 Belt Return Shroud
  //    Wraps cleanly around the upper-front return pulley (P6) and curves down over
  //    the top of the front diamond blade exit to block water spray!
  // =========================================================================
  if (params.includeSplashHood) {
    const mb = new ManifoldMeshBuilder();
    const p6 = kin.p6;
    const wallT = 4.2; // Reinforced 4.2 mm mounting cheek resists vibration & spray impact!
    const span = kin.spineInnerX + Math.abs(kin.leftBridgeOuterX) + 3.0; // Spans cleanly across X=0 and shrouds P6 + Left Axle Bridge!

    // Curved splash visor sweeping cleanly outside P6's outer belt return (`rOrbitIdler + idlerR + beltT + 5 mm`)
    const rVisorInner = kin.rOrbitIdler + kin.idlerBeltFlangeR + kin.primaryBeltT + 3.5;
    const rVisorOuter = rVisorInner + 4.0;
    const aStart = (128 * Math.PI) / 180; // Starts cleanly forward of the raised P6->P5 belt return even at full 36 mm tensioner lift!
    const aEnd = (164 * Math.PI) / 180;   // Curves down ~26 mm above the worktable front cutting zone!
    const segs = 18;

    const pArcIn0 = { x: Math.cos(aStart) * rVisorInner, y: kin.bladeCenterZ + Math.sin(aStart) * rVisorInner };
    const pArcOut0 = { x: Math.cos(aStart) * rVisorOuter, y: kin.bladeCenterZ + Math.sin(aStart) * rVisorOuter };

    // Sleek angled mounting ear sweeping UP from (pArcIn0, pArcOut0) around both relocated splashGuardBolts (b0, b1)
    // strictly ABOVE the max-tension P6->P5 primary C-belt path so zero splash-guard hardware intrudes into pulley space!
    const b0 = kin.splashGuardBolts[0];
    const b1 = kin.splashGuardBolts[1];
    const bdx = b1.y - b0.y;
    const bdz = b1.z - b0.z;
    const bLen = Math.hypot(bdx, bdz) || 1;
    const bux = bdx / bLen;
    const buz = bdz / bLen;
    const bnx = -buz; // Upward-left unit normal perpendicular to b0->b1
    const bnz = bux;
    const padEnd = 7.2;
    const padSide = 6.8;

    const earTopRight = { x: b1.y + bux * padEnd + bnx * padSide, y: b1.z + buz * padEnd + bnz * padSide };
    const earBotRight = { x: b1.y + bux * padEnd - bnx * padSide, y: b1.z + buz * padEnd - bnz * padSide };
    const earBotMid   = { x: b0.y - bux * 4.5    - bnx * padSide, y: b0.z - buz * 4.5    - bnz * padSide };
    const earTopMid   = { x: b0.y - bux * 4.5    + bnx * padSide, y: b0.z - buz * 4.5    + bnz * padSide };

    const hoodSidePoly = [
      earTopRight,
      earBotRight,
      earBotMid
    ];
    for (let i = 0; i <= segs; i++) {
      const a = aStart + (i / segs) * (aEnd - aStart);
      hoodSidePoly.push({
        x: Math.cos(a) * rVisorInner,
        y: kin.bladeCenterZ + Math.sin(a) * rVisorInner
      });
    }
    for (let i = segs; i >= 0; i--) {
      const a = aStart + (i / segs) * (aEnd - aStart);
      hoodSidePoly.push({
        x: Math.cos(a) * rVisorOuter,
        y: kin.bladeCenterZ + Math.sin(a) * rVisorOuter
      });
    }
    hoodSidePoly.push(earTopMid);
    const hoodPolyCCW = ensureCCW2D(hoodSidePoly);

    const visorArcOnly = [];
    for (let i = 0; i <= segs; i++) {
      const a = aStart + (i / segs) * (aEnd - aStart);
      visorArcOnly.push({
        x: Math.cos(a) * rVisorInner,
        y: kin.bladeCenterZ + Math.sin(a) * rVisorInner
      });
    }
    for (let i = segs; i >= 0; i--) {
      const a = aStart + (i / segs) * (aEnd - aStart);
      visorArcOnly.push({
        x: Math.cos(a) * rVisorOuter,
        y: kin.bladeCenterZ + Math.sin(a) * rVisorOuter
      });
    }
    const visorArcCCW = ensureCCW2D(visorArcOnly);

    const earOnlyPoly = ensureCCW2D([
      earTopRight,
      earBotRight,
      earBotMid,
      pArcIn0,
      pArcOut0,
      earTopMid
    ]);

    const h1 = makeCircle2D(b0.y, b0.z, kin.boltHoleR, 22);
    const h2 = makeCircle2D(b1.y, b1.z, kin.boltHoleR, 22);

    mb.addTriangulatedZ(hoodPolyCCW, [h1, h2], 0, false);
    mb.addWallLoop(hoodPolyCCW, 0, wallT, false);
    mb.addWallLoop(h1, 0, wallT, true);
    mb.addWallLoop(h2, 0, wallT, true);
    mb.addTriangulatedZ(earOnlyPoly, [h1, h2], wallT, true);
    mb.addWallLoop(visorArcCCW, wallT, span, false);
    mb.addTriangulatedZ(visorArcCCW, [], span, true);

    mb.ensureOutwardWinding();
    mb.transformInPlace((x, y, z) => [-x, y, z]);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'upper_splash_hood',
      name: 'Curved Front Splash Guard & P6 Belt Shroud',
      category: 'throat',
      filename: '06_front_splash_guard.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x38bdf8,
      roughness: 0.24,
      metalness: 0.08,
      opacity: 0.86,
      cutawayGroup: true,
      assemblyTransform: {
        position: [kin.spineInnerX, 0, 0],
        rotation: SIDE_PROFILE_NEG
      },
      explodedOffset: [-26, -46, 46],
      printOrientationNote: 'Print flat on its side mounting cheek (Z=0, clear or tinted PETG). Shrouds the upper-front belt return pulley (P6) and deflects spray downward.'
    }));
  }

  return parts;
}
