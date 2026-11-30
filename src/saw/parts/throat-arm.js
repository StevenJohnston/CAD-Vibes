/**
 * Unified Precision C-Frame Belt-Drive Spine & High-and-Dry Rear Motor Bulkhead,
 * Upper Belt-Tensioner Sliding Block (P5), Knurled M5 Tensioner Knob,
 * and Curved Front Splash Guard / Upper Belt Return Shroud (enclosing P6!).
 *
 * All parts print flat on Z=0 with ZERO supports and laser-round XY bearing & axle holes!
 */

import { ManifoldMeshBuilder } from '../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeCircle2D,
  makeRoundedRect2D,
  makeHex2D,
  makeSlot2D
} from '../../cad/geom2d.js';
import { addStackedZLayers, addKnurledKnob } from '../../cad/primitives.js';
import { createPart } from '../../cad/part-contract.js';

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
    const pDrv = kin.pDrive;
    const p5 = kin.p5;
    const p6 = kin.p6;
    const g1 = kin.g1;
    const g2 = kin.g2;
    const g3 = kin.g3;
    const ph = kin.pinchHigh;

    const rBossIdler = Math.max(15.5, kin.idlerBeltPulleyR + 2.5);
    const rVBoss = 11.2;                               // Generous wall around V624ZZ radial slots!
    const zMouthBot = kin.tableBottomZ - 3.0;          // Strictly below worktable underside!
    const yMouthRear = kin.tableMaxY + 4.0;            // Strictly behind worktable rear edge!
    const zMouthTop = p6.z - rBossIdler;               // High above worktable cutting space!
    const zTop = kin.cframeTopZ;
    const yRear = kin.cframeRearY;
    const zMotorDeck = kin.tableBottomZ;               // Seated on dry rear chassis pedestal!
    const zMotorTop = Math.min(zTop - 10.0, kin.motorZ + params.motorOD * 0.5 + 14.0);

    // Tensioner guideway centered on P5 (vertical/near-radial travel along Z_saw!)
    const tensSlotW = 16.0;
    const tensSlotZMin = p5.z - 8.5;
    const tensSlotZMax = p5.z + 11.5;
    const leadHW = 2.85; // Clears M5 leadscrew cleanly inside middle sandwich core!

    // Outer C-Frame Spine silhouette in (u = Y_saw, v = Z_saw) — single clean CCW polygon!
    // Includes inner-rim bosses for 3x V624ZZ V-groove guides (G1, G2, G3) AND extended front P6 horn
    // for the adjustable upper stabilizer vertical track!
    const zP2Bot = Math.max(kin.baseFloorZ + 3.5, p2.z - rBossIdler);
    const yP1Front = p1.y - rBossIdler;
    const zP1Top = Math.min(kin.pinchLow.bottomZ - 2.0, p1.z + rBossIdler);
    const yP6Front = params.includeUpperStabilizer
      ? Math.min(p6.y - rBossIdler, ph.slotY - 9.0)
      : (p6.y - rBossIdler);
    const zP6Top = params.includeUpperStabilizer
      ? Math.max(p6.z + rBossIdler + 14.0, ph.slotZMax + 12.5)
      : (p6.z + rBossIdler + 14.0);
    const zP6Bot = params.includeUpperStabilizer
      ? Math.min(zMouthTop, ph.slotZMin - 12.5)
      : (p6.z - 10.0);

    // Clean inner-mouth corner near P3/P_drive so the spine stays beefy behind the worktable
    const yInnerSpine = Math.max(yMouthRear, p3.y - rBossIdler);
    const yG2Front = Math.min(yInnerSpine - 1.5, g2.y - rVBoss);
    const zG2Bot = Math.max(kin.tableTopZ + 6.0, g2.z - rVBoss);
    const zG2Top = g2.z + rVBoss;
    const zArchCeil = Math.min(p5.z - 17.0, zTop - 44.0);
    const zG3Ceil = Math.min(zArchCeil, g3.z - rVBoss);
    const yArchRearCorner = Math.min(p5.y + 18.0, yG2Front - 2.0);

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
        { x: yRear - 10.0, y: zMotorTop },
        // Step back to upper rear spine rising over P_drive to top arch
        { x: pDrv.y + 30.0, y: zMotorTop },
        { x: pDrv.y + 24.0, y: zTop - 14.0 },
        { x: pDrv.y + 10.0, y: zTop }
      ];

      if (includeLeadChannel) {
        // Middle core opens a clean vertical M5 leadscrew passage from zTop down into P5's tensioner slot!
        pts.push(
          { x: p5.y + leadHW, y: zTop },
          { x: p5.y + leadHW, y: tensSlotZMax },
          { x: p5.y + tensSlotW * 0.5, y: tensSlotZMax },
          { x: p5.y + tensSlotW * 0.5, y: tensSlotZMin },
          { x: p5.y - tensSlotW * 0.5, y: tensSlotZMin },
          { x: p5.y - tensSlotW * 0.5, y: tensSlotZMax },
          { x: p5.y - leadHW, y: tensSlotZMax },
          { x: p5.y - leadHW, y: zTop }
        );
      } else {
        // Outer walls keep unbroken solid top boom with matching collinear vertices at (p5.y ± leadHW, zTop)!
        pts.push(
          { x: p5.y + leadHW, y: zTop },
          { x: p5.y - leadHW, y: zTop }
        );
      }

      pts.push(
        // Upper arch sweeping forward to splash-guard & upper-stabilizer horn around P6!
        { x: p6.y + 22.0, y: zTop },
        { x: yP6Front + 8.0, y: zP6Top },
        { x: yP6Front, y: zP6Top - 8.0 },
        { x: yP6Front, y: zP6Bot + 4.0 },
        { x: yP6Front + 4.0, y: zP6Bot },
        { x: p6.y + 10.0, y: zMouthTop },
        // Inner upper arch ceiling wrapping G3 (+106 deg V624ZZ boss) while clearing full throat height!
        { x: g3.y - rVBoss, y: zG3Ceil },
        { x: g3.y + rVBoss, y: zG3Ceil },
        { x: yArchRearCorner, y: zArchCeil },
        // Inner rear spine face wrapping G2 (+30 deg V624ZZ boss above worktable, clear of belt cover!)
        { x: yG2Front, y: zG2Top },
        { x: yG2Front, y: zG2Bot },
        { x: yInnerSpine, y: zG2Bot - 4.0 },
        { x: yInnerSpine, y: zMouthBot - 14.0 },
        // Inner lower jaw sweeping forward underneath worktable past G1 (-118 deg V624ZZ boss) to P1!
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

    // Tensioner rectangular guide slot (matching leadscrew collinear points at top edge!)
    const tensSlotRect = ensureCCW2D([
      { x: p5.y - tensSlotW * 0.5, y: tensSlotZMin },
      { x: p5.y + tensSlotW * 0.5, y: tensSlotZMin },
      { x: p5.y + tensSlotW * 0.5, y: tensSlotZMax },
      { x: p5.y + leadHW, y: tensSlotZMax },
      { x: p5.y - leadHW, y: tensSlotZMax },
      { x: p5.y - tensSlotW * 0.5, y: tensSlotZMax }
    ]);

    const leadChannelRect = ensureCCW2D([
      { x: p5.y - leadHW, y: tensSlotZMax },
      { x: p5.y + leadHW, y: tensSlotZMax },
      { x: p5.y + leadHW, y: zTop },
      { x: p5.y - leadHW, y: zTop }
    ]);

    // 1. Dual 608-2RS bearing pockets at high-and-dry P_drive (pDrv.y, pDrv.z)
    const bPocketD = Math.min(params.bearingWidth + 0.3, thick * 0.40);
    const driveBearingHole = makeCircle2D(pDrv.y, pDrv.z, kin.bearingPocketR, 48);
    const driveCenterBore = makeCircle2D(pDrv.y, pDrv.z, Math.max(kin.shaftClearanceR + 1.4, params.bearingOD * 0.5 - 2.8), 36);

    // 2. Four fixed belt idler axle bores + outer hex bolt-head recesses (P1, P2, P3, P6)
    const fixedIdlers = [p1, p2, p3, p6];
    const idlerHexAF = params.bearingID >= 7.5 ? 13.4 : (params.bearingID >= 6.5 ? 11.5 : (params.bearingID >= 5.5 ? 10.4 : 8.4));
    const idlerBores = fixedIdlers.map(s => makeCircle2D(s.y, s.z, kin.shaftClearanceR, 28));
    const idlerHexes = fixedIdlers.map(s => makeHex2D(s.y, s.z, idlerHexAF));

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

    // 2c. Vertical M4 through-slot + outer 8.0 mm anti-rotation guide channel for Adjustable Upper Stabilizer
    const stabBoltSlot = params.includeUpperStabilizer
      ? makeSlot2D(ph.slotY, ph.slotZMin, ph.slotY, ph.slotZMax, kin.m4HoleR * 2, 8)
      : null;
    const stabGuideTrack = params.includeUpperStabilizer
      ? makeSlot2D(ph.slotY, ph.slotZMin - 4.0, ph.slotY, ph.slotZMax + 4.0, 8.0, 10)
      : null;

    // 3. High-and-dry 775 DC Motor Mount (recessed wide body pocket on inner -X side,
    //    leaving a solid 4.5 mm motor flange on the outer +X belt-bay side so the 16 mm
    //    motor shaft reaches dead-center onto beltPlaneX!)
    const tensionTravel = 4.5;
    const motorFlangeT = 4.5;
    const zFlangeStart = thick - motorFlangeT; // 13.5 mm -> X = +25.5 .. +30.0 mm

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

    // 4. Splash guard & belt cover M4 mounting holes
    const guardHoles = kin.splashGuardBolts.map(b => makeCircle2D(b.y, b.z, kin.boltHoleR, 22));
    const coverHoles = kin.beltCoverBolts.map(b => makeCircle2D(b.y, b.z, kin.boltHoleR, 22));

    // Assemble watertight 5-layer Z_print stack (w = 0 is inner wet-facing side X=spineInnerX, w = thick is outer flat bed face X=spineOuterX):
    const wCore0 = 4.5;
    const wCore1 = Math.min(zFlangeStart - 1.5, thick - bPocketD); // ~10.7 mm (6.2 mm wide M5 core channel!)

    const mb = new ManifoldMeshBuilder();

    const commonThrough = [...guardHoles, ...coverHoles];
    const innerGuideHoles = [...vGuideBores, ...(stabBoltSlot ? [stabBoltSlot] : [])];
    const outerGuideHoles = [...vGuideRecesses, ...(stabGuideTrack ? [stabGuideTrack] : [])];

    const h0 = [driveBearingHole, ...idlerBores, ...innerGuideHoles, motorBodyRecess, tensSlotRect, ...commonThrough];
    const h1 = [driveBearingHole, ...idlerBores, ...innerGuideHoles, motorBodyRecess, ...commonThrough]; // tensSlot merged into spineMidPoly!
    const h2 = [driveCenterBore, ...idlerBores, ...innerGuideHoles, motorBodyRecess, ...commonThrough];
    const h3 = [driveBearingHole, ...idlerHexes, ...outerGuideHoles, motorBodyRecess, tensSlotRect, ...commonThrough];
    const h4 = [driveBearingHole, ...idlerHexes, ...outerGuideHoles, pilotSlot, motorSlotTop, motorSlotBot, tensSlotRect, ...commonThrough];

    // Bottom cap at w = 0
    mb.addTriangulatedZ(spineOuterPoly, h0, 0, false);

    // Layer 0 [0 .. wCore0]
    mb.addWallLoop(spineOuterPoly, 0, wCore0, false);
    h0.forEach(h => mb.addWallLoop(h, 0, wCore0, true));

    // Transition at wCore0: M5 leadscrew channel opens (upward-facing strip in +w)
    mb.addTriangulatedZ(leadChannelRect, [], wCore0, true);

    // Layer 1 [wCore0 .. bPocketD]
    mb.addWallLoop(spineMidPoly, wCore0, bPocketD, false);
    h1.forEach(h => mb.addWallLoop(h, wCore0, bPocketD, true));

    // Transition at bPocketD: drive bearing pocket steps inward to central shaft bore lip (downward-facing ring in -w)
    mb.addTriangulatedZ(driveBearingHole, [driveCenterBore], bPocketD, false);

    // Layer 2 [bPocketD .. wCore1]
    mb.addWallLoop(spineMidPoly, bPocketD, wCore1, false);
    h2.forEach(h => mb.addWallLoop(h, bPocketD, wCore1, true));

    // Transition at wCore1:
    //   - M5 leadscrew channel closes (downward-facing strip in -w)
    //   - drive center bore widens back to dry-side 608 pocket (upward-facing ring in +w)
    //   - idler bores widen to outer hex recesses, V-guide slots widen to washer recesses,
    //     and stabilizer M4 slot widens to 8.0 mm anti-rotation guide channel (all upward-facing in +w!)
    mb.addTriangulatedZ(leadChannelRect, [], wCore1, false);
    mb.addTriangulatedZ(driveBearingHole, [driveCenterBore], wCore1, true);
    idlerHexes.forEach((hex, i) => {
      mb.addTriangulatedZ(hex, [idlerBores[i]], wCore1, true);
    });
    vGuideRecesses.forEach((rec, i) => {
      mb.addTriangulatedZ(rec, [vGuideBores[i]], wCore1, true);
    });
    if (stabGuideTrack && stabBoltSlot) {
      mb.addTriangulatedZ(stabGuideTrack, [stabBoltSlot], wCore1, true);
    }

    // Layer 3 [wCore1 .. zFlangeStart]
    mb.addWallLoop(spineOuterPoly, wCore1, zFlangeStart, false);
    h3.forEach(h => mb.addWallLoop(h, wCore1, zFlangeStart, true));

    // Transition at zFlangeStart: wide motorBodyRecess steps down to pilotSlot + motorSlotTop + motorSlotBot (downward-facing ceiling in -w!)
    mb.addTriangulatedZ(motorBodyRecess, [pilotSlot, motorSlotTop, motorSlotBot], zFlangeStart, false);

    // Layer 4 [zFlangeStart .. thick]
    mb.addWallLoop(spineOuterPoly, zFlangeStart, thick, false);
    h4.forEach(h => mb.addWallLoop(h, zFlangeStart, thick, true));

    // Top cap at w = thick (flat outer face!)
    mb.addTriangulatedZ(spineOuterPoly, h4, thick, true);

    mb.ensureOutwardWinding();

    // Flip so the flat outer belt-side flange (w = thick) rests flat on Z_print = 0,
    // and the wide Ø44.4 mm motor pocket opens straight UP — ZERO supports!
    mb.rotateY(Math.PI);
    mb.translate(0, 0, thick);

    parts.push(createPart({
      id: 'cframe_drive_spine',
      name: `Unified C-Frame Belt-Drive Spine & Motor Bulkhead (${params.bearingName})`,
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
      printOrientationNote: 'Pre-oriented FLAT on its outer right flange (Z=0) — ZERO supports! Prints all 6 belt pulley axles, 3× V624ZZ radial V-guide slots, upper stabilizer vertical track, dual drive bearing seats, and 775 motor slots in ONE laser-accurate XY plane.'
    }));
  }

  // =========================================================================
  // 2. PRINTABLE: Sliding Upper Belt-Tensioner Carriage (holds P5 inside top arch)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const tol = params.slidingClearance;
    const blockW = 16.0 - 2 * tol;
    const blockH = 14.0;
    const blockThick = kin.spineThick; // Matches spineThick (18 mm)
    const flangeW = blockW + 6.0;
    const flangeT = 3.0;

    const bodyRect = makeRoundedRect2D(0, 0, blockW, blockH, 2.0, 4);
    const flangeRect = makeRoundedRect2D(0, 0, flangeW, blockH + 4.0, 2.5, 4);
    const axleBore = makeCircle2D(0, 0, kin.shaftClearanceR, 32);

    addStackedZLayers(mb, [
      { zLow: 0, zHigh: flangeT, outer: flangeRect, holes: [axleBore] },
      { zLow: flangeT, zHigh: flangeT + blockThick, outer: bodyRect, holes: [axleBore] }
    ]);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'upper_tensioner_block',
      name: 'Upper C-Belt Tensioner Sliding Block (P5)',
      category: 'throat',
      filename: '04_upper_tensioner_block.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x0ea5e9,
      roughness: 0.36,
      metalness: 0.14,
      assemblyTransform: {
        position: [kin.spineOuterX + flangeT, kin.p5.y, kin.p5.z],
        rotation: SIDE_PROFILE_NEG
      },
      explodedOffset: [42, 6, 48],
      printOrientationNote: 'Print flat on Z=0 (flange down, zero supports). Turning the top knob shifts P5 radially outward to tension the entire C-drive belt loop.'
    }));
  }

  // =========================================================================
  // 3. PRINTABLE: Knurled M5 Top C-Belt Tensioner Thumbscrew Knob
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    addKnurledKnob(mb, {
      outerR: 13.5,
      fluteDepth: 1.5,
      flutes: 16,
      height: 11.0,
      stemR: 6.8,
      stemHeight: 4.5,
      boreR: 2.75,
      hexAF: 8.35,
      hexDepth: 4.5
    });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    parts.push(createPart({
      id: 'tensioner_knob',
      name: 'Knurled C-Belt Tensioner Knob (M5)',
      category: 'throat',
      filename: '05_tensioner_knob.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0xf59e0b,
      roughness: 0.38,
      metalness: 0.12,
      assemblyTransform: {
        position: [kin.spineInnerX + kin.spineThick * 0.5, kin.p5.y, kin.cframeTopZ + 15.5],
        rotation: [Math.PI, 0, 0]
      },
      explodedOffset: [0, 8, 86],
      printOrientationNote: 'Print flat on Z=0. Press an M5×35 hex bolt head into the top hexagonal socket.'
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
    const wallT = 3.2;
    const span = kin.spineInnerX + 16.0; // Spans from spineInnerX (+12) across X=0 to X=-16 (completely shields P6 & blade!)

    // Curved splash visor sweeping cleanly outside P6's outer belt return (`rOrbitIdler + idlerR + beltT + 5 mm`)
    const rVisorInner = kin.rOrbitIdler + kin.idlerBeltFlangeR + kin.primaryBeltT + 3.5;
    const rVisorOuter = rVisorInner + 4.0;
    const aStart = (124 * Math.PI) / 180; // Starts cleanly to the front (-Y) of the mounting bolts!
    const aEnd = (164 * Math.PI) / 180;   // Curves down ~26 mm above the worktable front cutting zone!
    const segs = 18;

    const pArcIn0 = { x: Math.cos(aStart) * rVisorInner, y: kin.bladeCenterZ + Math.sin(aStart) * rVisorInner };
    const pArcOut0 = { x: Math.cos(aStart) * rVisorOuter, y: kin.bladeCenterZ + Math.sin(aStart) * rVisorOuter };

    // Mounting ear strictly enclosing both splashGuardBolts (b0, b1) to the right (+Y) of pArcIn0!
    const b0 = kin.splashGuardBolts[0];
    const b1 = kin.splashGuardBolts[1];
    const earRightX = Math.max(b0.y, b1.y) + 8.5;
    const earTopY = Math.max(b0.z + 7.5, b1.z + 7.5, pArcOut0.y);
    const earBotY = Math.min(b0.z - 7.5, b1.z - 7.5, pArcIn0.y - 2.0);
    const earLeftBot = { x: Math.min(b0.y - 7.5, pArcIn0.x + 6.0), y: earBotY };
    const earLeftTop = { x: Math.min(b0.y - 7.5, pArcOut0.x + 6.0), y: earTopY };

    const hoodSidePoly = [
      { x: earRightX, y: earTopY },
      { x: earRightX, y: earBotY },
      earLeftBot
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
    hoodSidePoly.push(earLeftTop);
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
      { x: earRightX, y: earTopY },
      { x: earRightX, y: earBotY },
      earLeftBot,
      pArcIn0,
      pArcOut0,
      earLeftTop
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
