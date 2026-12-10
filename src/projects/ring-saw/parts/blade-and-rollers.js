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
import { ensureCCW2D, cleanPoly2D, makeDFlatCircle2D, makeCircle2D } from '../../../cad/geom2d.js';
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
import { partFilamentSpec } from '../materials.js';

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
      toothDepth: params.gt2ToothDepth,
      toothClearance: params.gt2ToothClearance,
      beltWidth: beltSlotW,
      flangeThick: fl,
      flangeMargin,
      boreR,
      boreFlatDepth: kin.shaftFlatDepth,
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
      ...partFilamentSpec('ABS_BLACK', 'Smooth non-abrasive GT2 teeth preserve primary C-belt life, high heat tolerance on motor-coupled shaft, and zero creep on the D-flat torque lock.'),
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
      printOrientationNote: `ABS — Black (40101). Print flat on Z=0 (0.16 mm layers, 5 walls, 40% infill, ZERO supports). ${kin.driveBeltTeeth}T GT2 toothed drive gear engages ~${kin.primaryDriveEngagedTeeth} belt teeth; integral +X hub centers it against the right spine bearing while 07b_drive_pulley_left_spacer bridges to the left outboard bearing.`
    }));

    // 3b. Printable Left Inner-Race Spacer for P_drive (bridges -X face of drive gear through left bridge lip to outboard bearing inner race!)
    {
      const xOutboardBearFace = kin.leftBridgeInnerX - kin.leftBridgeWall;
      const xPulleyLeftFace = -pulleyBodyW * 0.5;
      const spacerLen = Math.max(1.8, xPulleyLeftFace - xOutboardBearFace - 0.1);
      const spMb = new ManifoldMeshBuilder();
      addTube(spMb, 0, 0, 0, spacerLen, hubR, kin.shaftSnugR, 32, 0.25, 0.15);
      spMb.ensureOutwardWinding();
      spMb.shiftToBedOrigin(true);

      parts.push(createPart({
        id: 'drive_pulley_left_spacer',
        name: `Main Drive Gear Left Outboard Bearing Spacer (${spacerLen.toFixed(1)} mm)`,
        category: 'drive',
        filename: '07b_drive_pulley_left_spacer.stl',
        mesh: spMb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'High compressive creep resistance and smooth low-friction bore against the main drive shaft.', { alt: true }),
        assemblyTransform: {
          position: [xOutboardBearFace + 0.05, kin.pDrive.y, kin.pDrive.z],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [-48, 16, 0],
        printOrientationNote: 'ABS — Black (40101). Print flat on Z=0 (100% walls, zero supports). Passes cleanly through the left bridge retaining lip to press strictly against the outboard 608-2RS inner race.'
      }));
    }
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
      toothDepth: params.gt2ToothDepth,
      toothClearance: params.gt2ToothClearance,
      beltWidth: beltSlotW,
      flangeThick: flangeT,
      flangeMargin: 2.2,
      boreR: kin.shaftSnugR,
      boreFlatDepth: kin.shaftFlatDepth,
      hubR,
      hubHeight: hubH,
      flangeSegs: 64,
      boreSegs: 36
    });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    const localBeltCenterZ = flangeT + beltSlotW * 0.5;
    const drivenPulleyStartX = kin.beltPlaneX - localBeltCenterZ;
    const drivenPulleyEndX = drivenPulleyStartX + (flangeT * 2 + beltSlotW + hubH);

    parts.push(createPart({
      id: 'driven_gt2_pulley',
      name: `Secondary GT2 Driven Pulley (${params.drivenPulleyTeeth}T D-Bore, ${kin.gearRatio.toFixed(1)}:1)`,
      category: 'drive',
      filename: `08_driven_gt2_${params.drivenPulleyTeeth}t_pulley.stl`,
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_BLACK', 'Smooth fiber-free GT2 teeth prevent rubber belt wear, heat-resistant inside the enclosed motor bay, and zero creep on the D-flat torque bore.'),
      assemblyTransform: {
        position: [drivenPulleyStartX, kin.pDrive.y, kin.pDrive.z],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: [62, 0, 0],
      animation: {
        axis: 'z',
        pivot: [0, 0, localBeltCenterZ],
        speedMultiplier: -1.0
      },
      printOrientationNote: 'ABS — Black (40101). Print flat on Z=0 at 0.16 mm layers (5 walls, 40% infill) for crisp GT2 teeth. Integrated D-flat bore locks positive motor torque directly onto the filed D-flat of the Ø8 mm steel drive shaft.'
    }));

    // 4b. Printable Outer Bearing Inner-Race Spacer (08b_driven_pulley_spacer.stl)
    //     Eliminates the axial gap between outer drive bearing (spineOuterX) and 08_driven_gt2_pulley!
    {
      const xBearFace = kin.spineOuterX - 0.15;
      const spacerLen = Math.max(1.8, drivenPulleyStartX - xBearFace - 0.05);
      const spOuterR = Math.max(
        kin.shaftSnugR + 1.35,
        Math.min(params.bearingID * 0.5 + 2.2, params.bearingOD * 0.5 - 1.6)
      );
      const spMb = new ManifoldMeshBuilder();
      addTube(spMb, 0, 0, 0, spacerLen, spOuterR, kin.shaftSnugR, 32, 0.25, 0.15);
      spMb.ensureOutwardWinding();
      spMb.shiftToBedOrigin(true);

      parts.push(createPart({
        id: 'driven_pulley_spacer',
        name: `Driven GT2 Pulley Inner-Race Axial Spacer (${spacerLen.toFixed(1)} mm)`,
        category: 'drive',
        filename: '08b_driven_pulley_spacer.stl',
        mesh: spMb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Heat-safe, zero-creep axial spacer inside the enclosed secondary belt bay.', { alt: true }),
        assemblyTransform: {
          position: [xBearFace, kin.pDrive.y, kin.pDrive.z],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [48, 0, 0],
        printOrientationNote: 'ABS — Black (40101). Print flat on Z=0 (100% walls, ZERO supports). Bridges the axial gap cleanly from the outer 608 bearing inner race to the -X face of the 60T driven pulley.'
      }));
    }

    // 4c. Printable D-Bore Axial Shaft Retaining Collar (08c_drive_shaft_collar.stl)
    //     Sits flush outboard of the 60T pulley hub inside the belt cover to prevent axial shaft walk!
    {
      const collarW = 2.4;
      const collarOutR = Math.min(hubR, kin.shaftSnugR + 3.4);
      const colOuter = makeCircle2D(0, 0, collarOutR, 36);
      const colBore = makeDFlatCircle2D(0, 0, kin.shaftSnugR, kin.shaftFlatDepth, 36);
      const colMb = new ManifoldMeshBuilder();
      colMb.addExtrudedPolygonWithHoles(colOuter, [colBore], 0, collarW);
      colMb.ensureOutwardWinding();
      colMb.shiftToBedOrigin(true);

      parts.push(createPart({
        id: 'drive_shaft_collar',
        name: 'Main Drive Shaft D-Bore Retaining End Collar',
        category: 'drive',
        filename: '08c_drive_shaft_collar.stl',
        mesh: colMb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Heat-safe ductile ABS snaps snugly onto the D-flat shaft end inside the motor belt bay.', { alt: true }),
        assemblyTransform: {
          position: [drivenPulleyEndX + 0.05, kin.pDrive.y, kin.pDrive.z],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [74, 0, 0],
        animation: {
          axis: 'z',
          pivot: [0, 0, collarW * 0.5],
          speedMultiplier: -1.0
        },
        printOrientationNote: 'ABS — Black (40101). Print flat on Z=0 (100% walls, ZERO supports). Snaps onto the +X end of the D-flat drive shaft outboard of the 60T pulley (add a drop of CA glue or retaining clip to lock axial play).'
      }));
    }
  }

  // =========================================================================
  // 5. PRINTABLE: 6x Primary C-Belt Idler Pulleys (P1, P2, P3, P5, P6 = Toothed GT2;
  //    P4 = Smooth Flanged Rear Blade-Support Roller).
  //    Every pulley contacts the belt ONCE (zero double-riding!) and houses one snap-fit sealed bearing!
  // =========================================================================
  const buildBeltIdlerMesh = (st) => {
    const mb = new ManifoldMeshBuilder();
    const w = kin.beltPulleyWidth;
    const fl = 1.9;
    const pocketDepth = kin.idlerPocketDepth;
    const snapLip = kin.mainBearingSnapLip;
    if (st.toothed) {
      const beltSlotW = Math.max(kin.primaryBeltW + 0.4, w - fl * 2);
      const outerToothR = st.r - 0.254;
      const flangeMargin = Math.max(1.8, st.rFlange - outerToothR);
      addToothedPulley(mb, {
        cx: 0,
        cy: 0,
        zBase: 0,
        teeth: st.teeth,
        pitch: st.pitch || kin.primaryBeltPitch,
        toothDepth: params.gt2ToothDepth,
        toothClearance: params.gt2ToothClearance,
        beltWidth: beltSlotW,
        flangeThick: fl,
        flangeMargin,
        boreR: kin.idlerPulleyBoreR,
        bearingPocketR: kin.bearingPocketR,
        bearingPocketDepth: pocketDepth,
        bearingSnapLip: snapLip,
        flangeSegs: 60,
        boreSegs: 36
      });
    } else {
      addGroovedPulley(mb, {
        outerR: st.rFlange,
        grooveR: st.r,
        width: w,
        flangeThick: fl,
        grooveType: 'flat',
        boreR: kin.idlerPulleyBoreR,
        bearingPocketR: kin.bearingPocketR,
        bearingPocketDepth: pocketDepth,
        bearingSnapLip: snapLip,
        doubleBearingPocket: false,
        lipChamfer: 0.45,
        flatChamfer: 0.15,
        segments: 56
      });
    }
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);
    return mb;
  };

  const idlerStations = [
    { st: kin.p1, code: '09a', pNum: 1, exp: [-30, -18, -8],  alt: false },
    { st: kin.p2, code: '09b', pNum: 2, exp: [-30, 0, -24],   alt: false },
    { st: kin.p3, code: '09c', pNum: 3, exp: [-30, 14, -12],  alt: false },
    { st: kin.p4, code: '09d', pNum: 4, exp: [-30, 16, 4],    alt: true  },
    { st: kin.p5, code: '09e', pNum: 5, exp: [-30, 8, 36],    alt: false },
    { st: kin.p6, code: '09f', pNum: 6, exp: [-30, -22, 26],  alt: false }
  ];

  const idlerMeshCache = new Map();
  idlerStations.forEach(({ st, code, exp, alt }) => {
    const cacheKey = `${st.toothed ? 'T' : 'S'}|${st.teeth || 0}|${st.r.toFixed(4)}|${st.rFlange.toFixed(4)}|${kin.mainBearingSnapLip.toFixed(3)}`;
    let mesh = idlerMeshCache.get(cacheKey);
    if (!mesh) {
      mesh = buildBeltIdlerMesh(st);
      idlerMeshCache.set(cacheKey, mesh);
    }
    const hasSnap = kin.mainBearingSnapLip > 0.01;
    parts.push(createPart({
      id: st.id,
      name: `${st.name} (${params.bearingName}${hasSnap ? ', Snap-Fit' : ''})`,
      category: 'drive',
      filename: `${code}_${st.id}.stl`,
      mesh,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_BLACK', 'Smooth fiber-free belt surface (zero C-belt abrasion), waterproof in wet sump, and ideal ~10–15% ductility for snap-fitting bearings without cracking the retention lip.', { alt }),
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
      printOrientationNote: st.toothed
        ? `ABS — Black (40101). Print flat on Z=0 at 0.16 mm layers, 4 walls (bearing snap-fit pocket faces UP — ZERO supports). ${hasSnap ? `Press one ${params.bearingName} past the ${kin.mainBearingSnapLip.toFixed(2)} mm 45° snap-fit lip until it clicks home so the pulley cannot slide off!` : `Press one sealed ${params.bearingName} bearing in from the +X side.`}`
        : `ABS — Black (40101). Print flat on Z=0 at 0.16 mm layers, 4 walls (bearing snap-fit pocket UP — ZERO supports). Smooth rear blade-backing roller rolls silently across the reverse-bent belt. ${hasSnap ? `Snap-fit ${params.bearingName} past the ${kin.mainBearingSnapLip.toFixed(2)} mm retention lip until it clicks!` : ''}`
    }));
  });

  // =========================================================================
  // 6. PRINTABLE: Idler Bearing Inner-Race Standoffs OR Stepped Bearing->M4 Axle Bushings + Cap Washers
  //    P_drive integrates its inner-race standoff boss directly into 07_primary_belt_drive_pulley.stl.
  //    Bearing seated position accounts automatically for the snap-fit retention lip inset (`kin.idlerBearingRightOffset`)!
  // =========================================================================
  if (kin.useIdlerBushing) {
    const bearingRightX = kin.beltPulleyWidth * 0.5 - kin.idlerBearingRightOffset;
    const bearingLeftX = bearingRightX - params.bearingWidth;
    const xBridgeFace = kin.leftBridgeInnerX + 0.05;
    const capThick = Math.max(1.8, bearingLeftX - xBridgeFace);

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

      // 6a. Stepped Bearing->M4 Axle Bushing (base flange passes cleanly past snap lip onto bearing inner race!)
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
        ...partFilamentSpec('ABS_BLACK', 'Zero compressive creep under M4 double-shear clamping torque and smooth bearing-bore fit.', { alt: true }),
        assemblyTransform: {
          position: [wallFaceX, st.y, st.z],
          rotation: [0, -Math.PI * 0.5, 0]
        },
        explodedOffset: [exp[0] * 0.4, exp[1], exp[2]],
        printOrientationNote: st.role === 'tensioner'
          ? `ABS — Black (40101). Print flat on Z=0 (100% walls, wide inner-race flange down, Ø${(rBarrel * 2).toFixed(1)} mm barrel UP — ZERO supports!). Centers ${params.bearingName} on a double-shear M${Math.round(kin.idlerBoltDia)}×30 bolt while keeping P5 free-sliding.`
          : `ABS — Black (40101). Print flat on Z=0 (100% walls, wide inner-race flange down, Ø${(rBarrel * 2).toFixed(1)} mm barrel UP — ZERO supports!). Adapts ${params.bearingName} to a double-shear M${Math.round(kin.idlerBoltDia)}×30 bolt.`
      }));

      // 6b. Double-Shear Left Inner-Race Standoff Spacer (spans -X bearing inner race cleanly to Left Axle Bridge!)
      const cmb = new ManifoldMeshBuilder();
      addTube(cmb, 0, 0, 0, capThick, rCapOut, rBore, 32, 0.25, 0.2);
      cmb.ensureOutwardWinding();
      cmb.shiftToBedOrigin(true);

      parts.push(createPart({
        id: `idler_cap_washer_${idx + 1}`,
        name: `Idler M${Math.round(kin.idlerBoltDia)} Left Bridge Inner-Race Spacer (P${pNum}, ${capThick.toFixed(1)} mm)`,
        category: 'drive',
        filename: `10b_idler_cap_washer_p${pNum}.stl`,
        mesh: cmb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Zero compressive creep under bolted double-shear inner-race clamping.', { alt: true }),
        assemblyTransform: {
          position: [xBridgeFace, st.y, st.z],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [exp[0] - 18, exp[1], exp[2]],
        printOrientationNote: `ABS — Black (40101). Print flat on Z=0 (100% walls, zero supports). Passes cleanly inside the pulley front bore to clamp the bearing inner race against 03b_cframe_left_bridge.stl in double shear.`
      }));
    });
  } else {
    const bearingRightX = kin.beltPulleyWidth * 0.5 - kin.idlerBearingRightOffset;
    const bearingLeftX = bearingRightX - params.bearingWidth;
    const xBridgeFace = kin.leftBridgeInnerX + 0.05;
    const leftSpacerLen = Math.max(1.8, bearingLeftX - xBridgeFace);
    const innerR = kin.idlerAxleClearanceR;
    const outerR = Math.max(
      innerR + 1.25,
      Math.min(params.bearingID * 0.5 + 2.2, params.bearingOD * 0.5 - 1.5)
    );
    const leftOuterR = Math.max(innerR + 1.2, Math.min(outerR, kin.idlerPulleyBoreR - 0.45));

    idlerStations.forEach(({ st, pNum, exp }, idx) => {
      const targetWallX = st.role === 'tensioner' ? (kin.spineInnerX - 0.35) : kin.spineInnerX;
      const spacerLen = Math.max(1.4, targetWallX - bearingRightX - 0.12);
      const mb = new ManifoldMeshBuilder();
      addTube(mb, 0, 0, 0, spacerLen, outerR, innerR, 32, 0.25, 0.15);
      mb.ensureOutwardWinding();
      mb.shiftToBedOrigin(true);
      parts.push(createPart({
        id: `idler_spacer_${idx + 1}`,
        name: `Belt Idler Right Inner-Race Standoff (P${pNum}, ${spacerLen.toFixed(1)} mm)`,
        category: 'drive',
        filename: `10_idler_spacer_p${pNum}.stl`,
        mesh: mb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Zero compressive creep under axle clamping torque.', { alt: true }),
        assemblyTransform: {
          position: [bearingRightX + 0.06, st.y, st.z],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [exp[0] * 0.5, exp[1], exp[2]],
        printOrientationNote: st.role === 'tensioner'
          ? 'ABS — Black (40101). Print flat on Z=0 (100% walls). Right-side inner-race standoff against 04_upper_tensioner_block (-0.35 mm relief keeps the tensioner free-sliding).'
          : 'ABS — Black (40101). Print flat on Z=0 (100% walls). Right-side inner-race standoff keeping the spinning pulley flange clear of the C-frame spine.'
      }));

      // Left-side inner-race standoff spanning to Left Axle Bridge
      const lmb = new ManifoldMeshBuilder();
      addTube(lmb, 0, 0, 0, leftSpacerLen, leftOuterR, innerR, 32, 0.25, 0.15);
      lmb.ensureOutwardWinding();
      lmb.shiftToBedOrigin(true);
      parts.push(createPart({
        id: `idler_left_spacer_${idx + 1}`,
        name: `Belt Idler Left Bridge Spacer (P${pNum}, ${leftSpacerLen.toFixed(1)} mm)`,
        category: 'drive',
        filename: `10b_idler_left_spacer_p${pNum}.stl`,
        mesh: lmb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Zero compressive creep under double-shear axle clamping.', { alt: true }),
        assemblyTransform: {
          position: [xBridgeFace, st.y, st.z],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [exp[0] - 18, exp[1], exp[2]],
        printOrientationNote: 'ABS — Black (40101). Print flat on Z=0 (100% walls). Left-side inner-race standoff bridging cleanly to 03b_cframe_left_bridge.stl in double shear.'
      }));
    });
  }

  // =========================================================================
  // 6b. PRINTABLE: Single Slack-Side Backside Wrap Roller (W_bot over 624ZZ w/ Snap-Fit Lip!)
  //     + Right & Left Double-Shear Inner-Race Standoff Spacers + Reference 624ZZ Bearing.
  // =========================================================================
  {
    const wrapSpinRatio = kin.driveBeltPulleyR / kin.wrapRollerR;
    const wrapW = kin.beltPulleyWidth;
    const pocketD = kin.wrapPocketDepth;
    const snapLip = kin.miniBearingSnapLip;
    const wrapStations = [
      { st: kin.wBot, code: '19b', spCodeR: '19c', spCodeL: '19d', tag: 'bot', exp: [-26, 20, -18] }
    ];

    wrapStations.forEach(({ st, code, spCodeR, spCodeL, tag, exp }) => {
      // Printable flanged smooth polymer roller over 624ZZ (4×13×5 mm)
      const rmb = new ManifoldMeshBuilder();
      addGroovedPulley(rmb, {
        outerR: kin.wrapRollerFlangeR,
        grooveR: kin.wrapRollerR,
        width: wrapW,
        flangeThick: 1.8,
        grooveType: 'flat',
        boreR: 4.1, // Clears left inner-race spacer while inner race clamps cleanly!
        bearingPocketR: kin.wrapBearingPocketR,
        bearingPocketDepth: pocketD,
        bearingSnapLip: snapLip,
        doubleBearingPocket: false,
        lipChamfer: 0.35,
        flatChamfer: 0.15,
        segments: 48
      });
      rmb.ensureOutwardWinding();
      rmb.shiftToBedOrigin(true);

      parts.push(createPart({
        id: st.id,
        name: `${st.name}${snapLip > 0.01 ? ' (Snap-Fit)' : ''}`,
        category: 'drive',
        filename: `${code}_${st.id}.stl`,
        mesh: rmb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Smooth fiber-free outer face protects primary C-belt cheeks, waterproof, and ductile enough to snap-fit the 624ZZ bearing cleanly.', { alt: true }),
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
        printOrientationNote: snapLip > 0.01
          ? `ABS — Black (40101). Print flat on Z=0 at 0.16 mm layers (bearing snap-fit pocket UP — ZERO supports). Press one 624ZZ (4×13×5 mm) past the ${snapLip.toFixed(2)} mm snap lip until it clicks so the roller cannot slide off.`
          : 'ABS — Black (40101). Print flat on Z=0 (bearing pocket faces UP — zero supports). Press one on-hand 624ZZ (4×13×5 mm) bearing in from the +X side.'
      }));

      // Right-side M4 inner-race standoff sleeve (+X spine side — reaches cleanly past snap lip onto 624ZZ inner race!)
      const bearingRightX = wrapW * 0.5 - kin.wrapBearingRightOffset;
      const bearingLeftX = bearingRightX - kin.wrapBearingW;
      const spacerLenR = Math.max(1.5, kin.spineInnerX - bearingRightX - 0.1);
      const smbR = new ManifoldMeshBuilder();
      addTube(smbR, 0, 0, 0, spacerLenR, 3.45, kin.m4HoleR, 28, 0.25, 0.15);
      smbR.ensureOutwardWinding();
      smbR.shiftToBedOrigin(true);

      parts.push(createPart({
        id: `omega_wrap_spacer_${tag}`,
        name: `Slack-Side Wrap Roller Right Standoff (${spacerLenR.toFixed(1)} mm)`,
        category: 'drive',
        filename: `${spCodeR}_omega_wrap_spacer_right.stl`,
        mesh: smbR,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Zero compressive creep under double-shear M4 axle bolt torque.', { alt: true }),
        assemblyTransform: {
          position: [bearingRightX + 0.05, st.y, st.z],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [exp[0] * 0.45, exp[1], exp[2]],
        printOrientationNote: 'ABS — Black (40101). Print flat on Z=0 (100% walls). Passes cleanly past the snap lip to press strictly against the +X face of the 624ZZ inner race.'
      }));

      // Left-side M4 inner-race standoff sleeve (-X Left Axle Bridge side, double shear!)
      const xBridgeFace = kin.leftBridgeInnerX + 0.05;
      const spacerLenL = Math.max(1.8, bearingLeftX - xBridgeFace);
      const smbL = new ManifoldMeshBuilder();
      addTube(smbL, 0, 0, 0, spacerLenL, 3.4, kin.m4HoleR, 28, 0.25, 0.15);
      smbL.ensureOutwardWinding();
      smbL.shiftToBedOrigin(true);

      parts.push(createPart({
        id: `omega_wrap_left_spacer_${tag}`,
        name: `Slack-Side Wrap Roller Left Bridge Standoff (${spacerLenL.toFixed(1)} mm)`,
        category: 'drive',
        filename: `${spCodeL}_omega_wrap_spacer_left.stl`,
        mesh: smbL,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Zero compressive creep under double-shear M4 axle bolt torque.', { alt: true }),
        assemblyTransform: {
          position: [xBridgeFace, st.y, st.z],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [exp[0] - 18, exp[1], exp[2]],
        printOrientationNote: 'ABS — Black (40101). Print flat on Z=0 (100% walls). Passes cleanly through the roller front bore to clamp the 624ZZ inner race against 03b_cframe_left_bridge.stl in double shear.'
      }));

      // Reference 624ZZ bearing
      const bmb = new ManifoldMeshBuilder();
      addTube(bmb, 0, 0, 0, kin.wrapBearingW, kin.wrapBearingOD * 0.5, kin.wrapBearingID * 0.5, 28, 0.25, 0.2);
      bmb.ensureOutwardWinding();
      parts.push(createPart({
        id: `ref_bearing_wrap_${tag}`,
        name: 'Slack-Side Wrap Roller Bearing (624ZZ)',
        category: 'hardware',
        filename: `ref_bearing_wrap_${tag}.stl`,
        mesh: bmb,
        printable: false,
        qty: 1,
        color: 0x94a3b8,
        roughness: 0.25,
        metalness: 0.85,
        assemblyTransform: {
          position: [bearingLeftX, st.y, st.z],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [exp[0] * 0.75, exp[1], exp[2]]
      }));
    });
  }

  // =========================================================================
  // 7. NON-PRINTED REFERENCE: 9x Sealed Bearings & Straddle-Mounted Stainless Drive Shaft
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

  // Straddle-mounted P_drive bearings: 2× inside right spine + 1× outboard inside Left Axle Bridge!
  parts.push(makeBearingRef(
    'ref_bearing_drive_left',
    `Drive Bearing Outboard Left (${params.bearingName})`,
    kin.leftBridgeInnerX - kin.leftBridgeWall - params.bearingWidth - 0.1, kin.pDrive.y, kin.pDrive.z, [-62, 0, 0]
  ));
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

  // 6x bearings inside belt idlers P1–P6 (seated behind snap-fit retention lip!)
  idlerStations.forEach(({ st, exp }, idx) => {
    parts.push(makeBearingRef(
      `ref_bearing_idler_${idx + 1}`,
      `Idler Bearing ${st.name} (${params.bearingName})`,
      kin.beltPulleyWidth * 0.5 - kin.idlerBearingRightOffset - params.bearingWidth, st.y, st.z,
      [exp[0] * 0.75, exp[1], exp[2]]
    ));
  });

  // Straddle-supported main stainless steel D-flat drive shaft (spans from Left Bridge outboard bearing to GT2 driven pulley + collar!)
  {
    const xStart = kin.leftBridgeDriveOuterX - 1.5;
    const xEnd = kin.beltPlaneX + params.beltWidth * 0.5 + 9.9;
    const shaftLen = xEnd - xStart;
    const mb = new ManifoldMeshBuilder();
    const shaftProf = makeDFlatCircle2D(0, 0, params.bearingID * 0.5, kin.shaftFlatDepth, 32);
    mb.addExtrudedPolygon(shaftProf, 0, shaftLen);
    mb.ensureOutwardWinding();
    parts.push(createPart({
      id: 'ref_drive_shaft',
      name: `Main Drive Shaft (Ø${params.bearingID} × ${Math.round(shaftLen)} mm SS w/ D-Flat)`,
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
