/**
 * Belt-Driven Ring Saw Core Drivetrain:
 *   - Non-printed Reference Diamond Ring Blade (100% open interior — zero inside rollers!)
 *   - Non-printed Reference Closed C-Loop Primary Drive Belt (runs under worktable -> bottom sump
 *     -> around back -> over top -> into curved front splash guard -> outer return loop!)
 *   - Printable Rear High-and-Dry Primary Drive Pulley (P_drive) + 60T Secondary GT2 Driven Pulley
 *   - Printable 5x Flanged Belt Idler Pulleys (P1, P2, P3, P5, P6) with sealed bearing pockets
 *   - Printable Precision Standoff Spacers + Non-printed Bearings & Stainless Shafts
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import { ensureCCW2D, cleanPoly2D } from '../../../cad/geom2d.js';
import {
  addCylinder,
  addTube,
  addTorus,
  addGroovedPulley,
  addToothedPulley,
  addRevolveProfile,
  addStackedZLayers
} from '../../../cad/primitives.js';
import { createPart } from '../../../cad/part-contract.js';

// Proper Three.js Euler XYZ rotation mapping local (u = Y_saw, v = Z_saw, w = X_saw - xOrigin)
// directly to machine (X_saw = xOrigin + w, Y_saw = u, Z_saw = v)
const SIDE_PROFILE_POS = [Math.PI * 0.5, Math.PI * 0.5, 0];

export function buildBladeAndRollers(params, kin) {
  const parts = [];

  // Kinematic spin speeds relative to P_drive shaft (1.0 rad/s):
  // Front cutting span cuts DOWNWARD (-Z) into the worktable (+X right-hand CCW = +spin on blade).
  // Because the C-belt hugs the OUTSIDE of the blade while pulleys sit INSIDE the C-belt loop,
  // all belt pulleys spin OPPOSITE (-) to the blade!
  const bladeSpinRatio = kin.driveBeltPulleyR / kin.bladeR;
  const idlerSpinRatio = kin.driveBeltPulleyR / kin.idlerBeltPulleyR;

  // =========================================================================
  // 1. NON-PRINTED REFERENCE: Diamond Ring Blade (100% open center, X = 0)
  //    Supports Taurus 3 "Magnificent 7" cross-sections: round, oval, flat,
  //    teardrop (Mega #1045), and inverted-teardrop (Speed #1052).
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const rOut = kin.bladeR;
    const rIn = Math.max(10, kin.bladeInnerR);
    const halfW = kin.bladeThickness * 0.5;
    const profType = params.bladeProfile || 'round';

    if (profType === 'flat') {
      const ch = Math.min(0.12, halfW * 0.25, kin.bladeRadialHeight * 0.15);
      addRevolveProfile(mb, [
        { r: rIn + ch, z: -halfW },
        { r: rOut - ch, z: -halfW },
        { r: rOut, z: -halfW + ch },
        { r: rOut, z: halfW - ch },
        { r: rOut - ch, z: halfW },
        { r: rIn + ch, z: halfW },
        { r: rIn, z: halfW - ch },
        { r: rIn, z: -halfW + ch }
      ], { segments: 112, closedLoop: true });
    } else if (profType === 'teardrop' || profType === 'inv-teardrop') {
      // Teardrop (Mega #1045): round bulb OUT, pointed IN
      // Inverted Teardrop (Speed #1052): round bulb IN, pointed OUT
      const bulbR = halfW;
      const tipHalfW = Math.max(0.14, halfW * 0.22);
      const isInv = profType === 'inv-teardrop';
      const rBulbCenter = isInv ? (rIn + bulbR) : (rOut - bulbR);
      const rTip = isInv ? rOut : rIn;
      const prof = [];
      // 9-point semicircle on the bulb side
      for (let i = 0; i <= 8; i++) {
        const a = isInv
          ? (Math.PI * 0.5 + (i / 8) * Math.PI)
          : (-Math.PI * 0.5 + (i / 8) * Math.PI);
        prof.push({
          r: rBulbCenter + Math.cos(a) * bulbR,
          z: Math.sin(a) * halfW
        });
      }
      // Smooth taper to narrow tip
      if (isInv) {
        prof.push({ r: rTip, z: -tipHalfW });
        prof.push({ r: rTip, z: tipHalfW });
      } else {
        prof.push({ r: rTip, z: tipHalfW });
        prof.push({ r: rTip, z: -tipHalfW });
      }
      addRevolveProfile(mb, prof, { segments: 112, closedLoop: true });
    } else {
      addTorus(
        mb,
        0, 0, 0,
        kin.bladePitchR,
        kin.bladeRadialHeight * 0.5,
        halfW,
        112,
        16
      );
    }
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_diamond_blade',
      name: `Diamond Ring Blade (Ø${params.bladeOD.toFixed(1)} × ${params.bladeThickness.toFixed(2)}×${params.bladeRadialHeight.toFixed(2)} mm ${profType})`,
      category: 'hardware',
      filename: 'ref_diamond_blade.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0xe2e8f0,
      roughness: 0.2,
      metalness: 0.9,
      assemblyTransform: {
        position: [0, 0, kin.bladeCenterZ],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: [-68, 0, 0],
      animation: {
        axis: 'z',
        pivot: [0, 0, 0],
        speedMultiplier: +bladeSpinRatio // Cuts downward into the worktable!
      }
    }));
  }

  // =========================================================================
  // 2. NON-PRINTED REFERENCE: Toothed Primary C-Loop U-Grooved Drive Belt (X = 0)
  //    Inner face carries GT2 timing teeth meshing with P_drive (~186° omega-wrap!),
  //    while outer face carries the 3-layer U-groove cradling the diamond ring blade OD!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const outerGrooved = ensureCCW2D(cleanPoly2D(kin.primaryBelt.outerGroovedLoop, 1e-3));
    const outerFlat = ensureCCW2D(cleanPoly2D(kin.primaryBelt.outerLoop, 1e-3));
    const innerToothed = ensureCCW2D(cleanPoly2D(kin.primaryBelt.toothedInnerLoop || kin.primaryBelt.innerLoop, 1e-3));
    const grooveW = Math.min(kin.primaryBeltW - 2.2, kin.bladeThickness + 0.35);
    const cheekW = Math.max(1.0, (kin.primaryBeltW - grooveW) * 0.5);

    addStackedZLayers(mb, [
      { zLow: 0, zHigh: cheekW, outer: outerGrooved, holes: [innerToothed] },
      { zLow: cheekW, zHigh: kin.primaryBeltW - cheekW, outer: outerFlat, holes: [innerToothed] },
      { zLow: kin.primaryBeltW - cheekW, zHigh: kin.primaryBeltW, outer: outerGrooved, holes: [innerToothed] }
    ]);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_primary_c_belt',
      name: `Toothed Primary C-Loop Drive Belt (~${Math.round(kin.primaryBelt.perimeterMm)} mm, ${kin.primaryBelt.driveWrapDeg.toFixed(0)}° drive wrap)`,
      category: 'hardware',
      filename: 'ref_primary_c_belt.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0xf97316, // Classic Taurus orange drive belt — unmistakable visual clarity!
      roughness: 0.62,
      metalness: 0.05,
      assemblyTransform: {
        position: [-kin.primaryBeltW * 0.5, 0, 0],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [-42, 0, 0]
    }));
  }

  // =========================================================================
  // 3. PRINTABLE: High-and-Dry Rear TOOTHED Main Drive Gear (P_drive at X = 0)
  //    Meshes directly with the toothed inner face of the Primary C-Belt across
  //    ~185-200 deg of omega-wrap (~26 teeth engaged simultaneously for maximum torque!).
  //    Integrated inner-race standoff hub reaches straight to spineInnerX!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const w = kin.beltPulleyWidth;
    const fl = 2.0;
    const beltSlotW = Math.max(kin.primaryBeltW + 0.6, w - fl * 2);
    const pulleyBodyW = beltSlotW + fl * 2;
    const hubExtend = Math.max(1.8, (kin.spineInnerX + 0.15) - pulleyBodyW * 0.5);
    const boreR = kin.shaftSnugR;
    const outerToothR = kin.driveBeltPulleyR - 0.254;
    const flangeMargin = Math.max(1.8, kin.driveBeltFlangeR - outerToothR);
    const hubR = Math.max(
      boreR + 1.35,
      Math.min(params.bearingID * 0.5 + 2.2, params.bearingOD * 0.5 - 1.6, outerToothR - 2.2)
    );

    addToothedPulley(mb, {
      cx: 0,
      cy: 0,
      zBase: 0,
      teeth: kin.driveBeltTeeth,
      pitch: kin.primaryBeltPitch,
      toothDepth: 0.75,
      beltWidth: beltSlotW,
      flangeThick: fl,
      flangeMargin,
      boreR,
      hubR,
      hubHeight: hubExtend,
      flangeSegs: 64,
      boreSegs: 36
    });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    parts.push(createPart({
      id: 'primary_belt_drive_pulley',
      name: `Toothed Primary C-Belt Drive Gear (${kin.driveBeltTeeth}T GT2, Ø${(kin.driveBeltPulleyR * 2).toFixed(1)} mm)`,
      category: 'drive',
      filename: '07_primary_belt_drive_pulley.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x0ea5e9,
      roughness: 0.36,
      metalness: 0.14,
      assemblyTransform: {
        position: [-pulleyBodyW * 0.5, kin.pDrive.y, kin.pDrive.z],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: [-24, 16, 0],
      animation: {
        axis: 'z',
        pivot: [0, 0, pulleyBodyW * 0.5],
        speedMultiplier: -1.0
      },
      printOrientationNote: `Print flat on Z=0 (PETG/ASA, 0.16 mm layers, 5 walls, 40% infill, ZERO supports). ${kin.driveBeltTeeth}T GT2 toothed drive gear engages ~${kin.primaryDriveEngagedTeeth} belt teeth via the rear omega-wrap loop; integral +X hub centers it against the inner drive bearing.`
    }));
  }

  // =========================================================================
  // 4. PRINTABLE: Secondary 60T Driven GT2 Timing Pulley (Dry right side, X = beltPlaneX)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const beltSlotW = params.beltWidth + 1.0;
    const flangeT = 1.8;
    const hubH = 5.0;
    const hubR = Math.min(kin.drivenPulleyPitchR - 3.5, Math.max(kin.shaftSnugR + 6.0, 11.0));
    addToothedPulley(mb, {
      teeth: params.drivenPulleyTeeth,
      pitch: 2.0,
      toothDepth: 0.75,
      beltWidth: beltSlotW,
      flangeThick: flangeT,
      flangeMargin: 2.2,
      boreR: kin.shaftSnugR,
      hubR,
      hubHeight: hubH,
      flangeSegs: 64,
      boreSegs: 36
    });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    const localBeltCenterZ = flangeT + beltSlotW * 0.5;
    parts.push(createPart({
      id: 'driven_gt2_pulley',
      name: `Secondary GT2 Driven Pulley (${params.drivenPulleyTeeth}T, ${kin.gearRatio.toFixed(1)}:1)`,
      category: 'drive',
      filename: `08_driven_gt2_${params.drivenPulleyTeeth}t_pulley.stl`,
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x6366f1,
      roughness: 0.35,
      metalness: 0.16,
      assemblyTransform: {
        position: [kin.beltPlaneX - localBeltCenterZ, kin.pDrive.y, kin.pDrive.z],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: [62, 0, 0],
      animation: {
        axis: 'z',
        pivot: [0, 0, localBeltCenterZ],
        speedMultiplier: -1.0
      },
      printOrientationNote: 'Print flat on Z=0 at 0.16 mm layers for crisp GT2 teeth. Sits completely dry above the worktable on the right side of the C-frame spine.'
    }));
  }

  // =========================================================================
  // 5. PRINTABLE: 5x Flanged Belt Return & Tensioner Idler Pulleys (P1, P2, P3, P5, P6)
  //    Each houses one sealed 608-2RS bearing and tracks the primary C-drive belt!
  // =========================================================================
  const buildBeltIdlerMesh = () => {
    const mb = new ManifoldMeshBuilder();
    const w = kin.beltPulleyWidth;
    const pocketDepth = Math.min(params.bearingWidth + 0.4, w - 1.8);
    addGroovedPulley(mb, {
      outerR: kin.idlerBeltFlangeR,
      grooveR: kin.idlerBeltPulleyR,
      width: w,
      flangeThick: 1.9,
      grooveType: 'flat',
      boreR: kin.idlerPulleyBoreR,
      bearingPocketR: kin.bearingPocketR,
      bearingPocketDepth: pocketDepth,
      doubleBearingPocket: false,
      lipChamfer: 0.45,
      segments: 56
    });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);
    return mb;
  };

  const idlerStations = [
    { st: kin.p1, code: '09a', pNum: 1, exp: [-30, -18, -8],  color: 0x14b8a6 },
    { st: kin.p2, code: '09b', pNum: 2, exp: [-30, 0, -24],   color: 0x14b8a6 },
    { st: kin.p3, code: '09c', pNum: 3, exp: [-30, 14, -12],  color: 0x14b8a6 },
    { st: kin.p4, code: '09d', pNum: 4, exp: [-30, 16, 4],    color: 0x14b8a6 },
    { st: kin.p5, code: '09e', pNum: 5, exp: [-30, 8, 36],    color: 0x06b6d4 },
    { st: kin.p6, code: '09f', pNum: 6, exp: [-30, -22, 26],  color: 0x06b6d4 }
  ];

  idlerStations.forEach(({ st, code, exp, color }) => {
    const mesh = buildBeltIdlerMesh();
    parts.push(createPart({
      id: st.id,
      name: `${st.name} (${params.bearingName})`,
      category: 'drive',
      filename: `${code}_${st.id}.stl`,
      mesh,
      printable: true,
      qty: 1,
      color,
      roughness: 0.36,
      metalness: 0.14,
      assemblyTransform: {
        position: [-kin.beltPulleyWidth * 0.5, st.y, st.z],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: exp,
      animation: {
        axis: 'z',
        pivot: [0, 0, kin.beltPulleyWidth * 0.5],
        speedMultiplier: -idlerSpinRatio
      },
      printOrientationNote: 'Print flat on Z=0 (bearing pocket faces UP — zero supports). Press one sealed stainless bearing in from the +X side.'
    }));
  });

  // =========================================================================
  // 6. PRINTABLE: Idler Bearing Inner-Race Standoffs OR Stepped Bearing->M4 Axle Bushings + Cap Washers
  //    P_drive integrates its inner-race standoff boss directly into 07_primary_belt_drive_pulley.stl.
  //    Notice P5 (idx === 3) sits on 04_upper_tensioner_block whose -X face extends 0.35 mm proud of spineInnerX
  //    so tightening P5's axle bolt clamps the bearing inner race without binding the sliding block against the spine!
  // =========================================================================
  if (kin.useIdlerBushing) {
    const bearingRightX = kin.beltPulleyWidth * 0.5 - 0.1;
    const bearingLeftX = bearingRightX - params.bearingWidth;
    const xCapLeft = -kin.beltPulleyWidth * 0.5 + 1.0;
    const capThick = Math.max(2.2, bearingLeftX - xCapLeft);

    const rBore = kin.idlerAxleClearanceR;
    const rBarrel = Math.max(
      rBore + 0.9,
      params.bearingID * 0.5 - Math.min(0.10, params.bearingFitClearance * 0.65)
    );
    const rFlange = Math.max(
      rBarrel + 0.85,
      Math.min(params.bearingID * 0.5 + 2.0, params.bearingOD * 0.5 - 1.5)
    );
    const rCapOut = Math.max(rBore + 1.3, Math.min(rFlange, kin.idlerPulleyBoreR - 0.45));
    const barrelLen = Math.max(2.0, params.bearingWidth - 0.25);

    idlerStations.forEach(({ st, pNum, exp }, idx) => {
      const targetWallX = st.role === 'tensioner' ? (kin.spineInnerX - 0.35) : kin.spineInnerX;
      const wallFaceX = targetWallX - 0.05;
      const flangeH = Math.max(1.4, wallFaceX - bearingRightX);
      const totalLen = flangeH + barrelLen;

      // 6a. Stepped Bearing->M4 Axle Bushing (base flange presses inner race + barrel centers bearing bore!)
      const bmb = new ManifoldMeshBuilder();
      addRevolveProfile(bmb, [
        { r: rBore, z: 0 },
        { r: rFlange - 0.25, z: 0 },
        { r: rFlange, z: 0.25 },
        { r: rFlange, z: flangeH - 0.2 },
        { r: rFlange - 0.2, z: flangeH },
        { r: rBarrel, z: flangeH },
        { r: rBarrel, z: totalLen - 0.3 },
        { r: rBarrel - 0.3, z: totalLen },
        { r: rBore, z: totalLen }
      ], { segments: 36, closedLoop: true });
      bmb.ensureOutwardWinding();
      bmb.shiftToBedOrigin(true);

      parts.push(createPart({
        id: `idler_bushing_${idx + 1}`,
        name: `Stepped Ø${params.bearingID}→M${Math.round(kin.idlerBoltDia)} Idler Bushing (P${pNum})`,
        category: 'drive',
        filename: `10a_idler_bushing_p${pNum}.stl`,
        mesh: bmb,
        printable: true,
        qty: 1,
        color: 0x38bdf8,
        roughness: 0.38,
        metalness: 0.12,
        assemblyTransform: {
          position: [wallFaceX, st.y, st.z],
          rotation: [0, -Math.PI * 0.5, 0]
        },
        explodedOffset: [exp[0] * 0.4, exp[1], exp[2]],
        printOrientationNote: st.role === 'tensioner'
          ? `Print flat on Z=0 (wide inner-race flange down, Ø${(rBarrel * 2).toFixed(1)} mm barrel UP — ZERO supports!). Centers ${params.bearingName} on a cheap M${Math.round(kin.idlerBoltDia)} bolt while keeping P5 free-sliding.`
          : `Print flat on Z=0 (wide inner-race flange down, Ø${(rBarrel * 2).toFixed(1)} mm barrel UP — ZERO supports!). Eliminates expensive M${Math.round(params.bearingID)} bolts by adapting ${params.bearingName} to a standard M${Math.round(kin.idlerBoltDia)}×30 bolt.`
      }));

      // 6b. Inner-Race Cap Washer (clamps -X face of bearing inner race under the M4 Nyloc nut!)
      const cmb = new ManifoldMeshBuilder();
      addTube(cmb, 0, 0, 0, capThick, rCapOut, rBore, 32, 0.25, 0.2);
      cmb.ensureOutwardWinding();
      cmb.shiftToBedOrigin(true);

      parts.push(createPart({
        id: `idler_cap_washer_${idx + 1}`,
        name: `Idler M${Math.round(kin.idlerBoltDia)} Inner-Race Cap Washer (P${pNum})`,
        category: 'drive',
        filename: `10b_idler_cap_washer_p${pNum}.stl`,
        mesh: cmb,
        printable: true,
        qty: 1,
        color: 0x0ea5e9,
        roughness: 0.38,
        metalness: 0.12,
        assemblyTransform: {
          position: [bearingLeftX - capThick, st.y, st.z],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [exp[0] - 12, exp[1], exp[2]],
        printOrientationNote: `Print flat on Z=0 (zero supports). Sits inside the pulley front bore against the bearing inner race under the M${Math.round(kin.idlerBoltDia)} Nyloc nut.`
      }));
    });
  } else {
    const startX = kin.beltPulleyWidth * 0.5;
    const innerR = kin.idlerAxleClearanceR;
    const outerR = Math.max(
      innerR + 1.25,
      Math.min(params.bearingID * 0.5 + 2.2, params.bearingOD * 0.5 - 1.5)
    );

    idlerStations.forEach(({ st, pNum, exp }, idx) => {
      const targetWallX = st.role === 'tensioner' ? (kin.spineInnerX - 0.35) : kin.spineInnerX;
      const spacerLen = Math.max(1.4, targetWallX - startX - 0.15);
      const mb = new ManifoldMeshBuilder();
      addTube(mb, 0, 0, 0, spacerLen, outerR, innerR, 32, 0.25, 0.15);
      mb.ensureOutwardWinding();
      mb.shiftToBedOrigin(true);
      parts.push(createPart({
        id: `idler_spacer_${idx + 1}`,
        name: `Belt Idler Inner-Race Standoff (P${pNum}, ${spacerLen.toFixed(1)} mm)`,
        category: 'drive',
        filename: `10_idler_spacer_p${pNum}.stl`,
        mesh: mb,
        printable: true,
        qty: 1,
        color: 0x38bdf8,
        roughness: 0.4,
        metalness: 0.12,
        assemblyTransform: {
          position: [startX + 0.08, st.y, st.z],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [exp[0] * 0.5, exp[1], exp[2]],
        printOrientationNote: st.role === 'tensioner'
          ? 'Print flat on Z=0. Compact inner-race standoff against 04_upper_tensioner_block (-0.35 mm relief keeps the tensioner free-sliding).'
          : 'Print flat on Z=0. Compact inner-race standoff keeping the spinning pulley flange clear of the C-frame spine.'
      }));
    });
  }

  // =========================================================================
  // 6b. PRINTABLE: 2x Omega-Wrap Backside Pinch Rollers (W_top, W_bot over 624ZZ!)
  //     + 2x Inner-Race M4 Standoff Spacers + 2x Reference 624ZZ Bearings.
  //     Deflect the outer return of the primary C-belt inward behind P4 so the
  //     toothed belt wraps ~185-200 deg around P_drive for massive torque!
  // =========================================================================
  {
    const wrapSpinRatio = kin.driveBeltPulleyR / kin.wrapRollerR;
    const wrapW = kin.beltPulleyWidth;
    const pocketD = Math.min(kin.wrapBearingW + 0.3, wrapW - 1.8);
    const wrapStations = [
      { st: kin.wTop, code: '19a', spCode: '19c', tag: 'top', exp: [-26, 20, 22] },
      { st: kin.wBot, code: '19b', spCode: '19d', tag: 'bot', exp: [-26, 20, -18] }
    ];

    wrapStations.forEach(({ st, code, spCode, tag, exp }) => {
      // Printable flanged smooth polymer roller over 624ZZ (4×13×5 mm)
      const rmb = new ManifoldMeshBuilder();
      addGroovedPulley(rmb, {
        outerR: kin.wrapRollerFlangeR,
        grooveR: kin.wrapRollerR,
        width: wrapW,
        flangeThick: 1.8,
        grooveType: 'flat',
        boreR: 4.1, // Clears M4 Nyloc nut / socket head while inner race clamps cleanly!
        bearingPocketR: kin.wrapBearingPocketR,
        bearingPocketDepth: pocketD,
        doubleBearingPocket: false,
        lipChamfer: 0.35,
        segments: 48
      });
      rmb.ensureOutwardWinding();
      rmb.shiftToBedOrigin(true);

      parts.push(createPart({
        id: st.id,
        name: st.name,
        category: 'drive',
        filename: `${code}_${st.id}.stl`,
        mesh: rmb,
        printable: true,
        qty: 1,
        color: 0x38bdf8,
        roughness: 0.36,
        metalness: 0.14,
        assemblyTransform: {
          position: [-wrapW * 0.5, st.y, st.z],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: exp,
        animation: {
          axis: 'z',
          pivot: [0, 0, wrapW * 0.5],
          speedMultiplier: +wrapSpinRatio // Outside the belt -> spins opposite P_drive!
        },
        printOrientationNote: 'Print flat on Z=0 (bearing pocket faces UP — zero supports). Press one on-hand 624ZZ (4×13×5 mm) bearing in from the +X side.'
      }));

      // Printable M4 inner-race standoff sleeve centering roller on X = 0
      const bearingRightX = wrapW * 0.5 - 0.1;
      const spacerLen = Math.max(1.5, kin.spineInnerX - bearingRightX - 0.1);
      const smb = new ManifoldMeshBuilder();
      addTube(smb, 0, 0, 0, spacerLen, 3.45, kin.m4HoleR, 28, 0.25, 0.15);
      smb.ensureOutwardWinding();
      smb.shiftToBedOrigin(true);

      parts.push(createPart({
        id: `omega_wrap_spacer_${tag}`,
        name: `Omega-Wrap Roller 624ZZ Standoff (${tag === 'top' ? 'Upper' : 'Lower'})`,
        category: 'drive',
        filename: `${spCode}_omega_wrap_spacer_${tag}.stl`,
        mesh: smb,
        printable: true,
        qty: 1,
        color: 0x0ea5e9,
        roughness: 0.4,
        metalness: 0.12,
        assemblyTransform: {
          position: [bearingRightX + 0.05, st.y, st.z],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [exp[0] * 0.45, exp[1], exp[2]],
        printOrientationNote: 'Print flat on Z=0. Presses strictly against the 624ZZ inner race to keep the omega-wrap roller spinning friction-free.'
      }));

      // Reference 624ZZ bearing
      const bmb = new ManifoldMeshBuilder();
      addTube(bmb, 0, 0, 0, kin.wrapBearingW, kin.wrapBearingOD * 0.5, kin.wrapBearingID * 0.5, 28, 0.25, 0.2);
      bmb.ensureOutwardWinding();
      parts.push(createPart({
        id: `ref_bearing_wrap_${tag}`,
        name: `Omega-Wrap Bearing 624ZZ (${tag === 'top' ? 'Upper' : 'Lower'})`,
        category: 'hardware',
        filename: `ref_bearing_wrap_${tag}.stl`,
        mesh: bmb,
        printable: false,
        qty: 1,
        color: 0x94a3b8,
        roughness: 0.25,
        metalness: 0.85,
        assemblyTransform: {
          position: [wrapW * 0.5 - kin.wrapBearingW - 0.1, st.y, st.z],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [exp[0] * 0.75, exp[1], exp[2]]
      }));
    });
  }

  // =========================================================================
  // 7. NON-PRINTED REFERENCE: 8x Sealed Bearings & Stainless Drive Shaft / Axle Bolts
  // =========================================================================
  const makeBearingRef = (id, name, xPos, yPos, zPos, expOffset) => {
    const mb = new ManifoldMeshBuilder();
    addTube(mb, 0, 0, 0, params.bearingWidth, params.bearingOD * 0.5, params.bearingID * 0.5, 32, 0.35, 0.25);
    mb.ensureOutwardWinding();
    return createPart({
      id,
      name,
      category: 'hardware',
      filename: `${id}.stl`,
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0x94a3b8,
      roughness: 0.25,
      metalness: 0.85,
      assemblyTransform: {
        position: [xPos, yPos, zPos],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: expOffset
    });
  };

  // Dual bearings inside high-and-dry P_drive spine housing
  parts.push(makeBearingRef(
    'ref_bearing_drive_inner',
    `Drive Bearing Inner (${params.bearingName})`,
    kin.spineInnerX + 0.2, kin.pDrive.y, kin.pDrive.z, [24, 0, 0]
  ));
  parts.push(makeBearingRef(
    'ref_bearing_drive_outer',
    `Drive Bearing Outer (${params.bearingName})`,
    kin.spineOuterX - params.bearingWidth - 0.2, kin.pDrive.y, kin.pDrive.z, [36, 0, 0]
  ));

  // 5x bearings inside belt idlers P1, P2, P3, P5, P6 (axle bolts & Nyloc nuts built in fasteners.js)
  idlerStations.forEach(({ st, exp }, idx) => {
    parts.push(makeBearingRef(
      `ref_bearing_idler_${idx + 1}`,
      `Idler Bearing ${st.name} (${params.bearingName})`,
      kin.beltPulleyWidth * 0.5 - params.bearingWidth - 0.1, st.y, st.z,
      [exp[0] * 0.75, exp[1], exp[2]]
    ));
  });

  // High-and-dry main 8 mm stainless steel drive shaft
  {
    const xStart = -kin.beltPulleyWidth * 0.5 - 2.0;
    const xEnd = kin.beltPlaneX + params.beltWidth * 0.5 + 8.5;
    const shaftLen = xEnd - xStart;
    const mb = new ManifoldMeshBuilder();
    addCylinder(mb, 0, 0, 0, shaftLen, params.bearingID * 0.5, 24, 0.45, 0.45);
    mb.ensureOutwardWinding();
    parts.push(createPart({
      id: 'ref_drive_shaft',
      name: `Main Drive Shaft (Ø${params.bearingID} × ${Math.round(shaftLen)} mm SS)`,
      category: 'hardware',
      filename: 'ref_drive_shaft.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0xcbd5e1,
      roughness: 0.2,
      metalness: 0.92,
      assemblyTransform: {
        position: [xStart, kin.pDrive.y, kin.pDrive.z],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: [74, 0, 0]
    }));
  }

  return parts;
}
