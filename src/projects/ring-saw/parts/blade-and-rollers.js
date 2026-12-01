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
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    addTorus(
      mb,
      0, 0, 0,
      kin.bladePitchR,
      kin.bladeRadialHeight * 0.5,
      kin.bladeThickness * 0.5,
      96,
      16
    );
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_diamond_blade',
      name: `Diamond Ring Blade (Ø${params.bladeOD.toFixed(0)} × ${params.bladeThickness.toFixed(1)} mm — Open Center)`,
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
  // 2. NON-PRINTED REFERENCE: Primary C-Loop U-Grooved Drive Belt (X = 0)
  //    Starts beneath under-table pinch bridge (P1) -> bottom sump (P2) -> rear (P3 -> P_drive)
  //    -> over top arch (P5) -> curved front splash guard (P6) -> outer return loop!
  //    Built as a true 3-layer U-grooved profile cradling the diamond ring blade OD!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const outerGrooved = ensureCCW2D(cleanPoly2D(kin.primaryBelt.outerGroovedLoop, 1e-3));
    const outerFlat = ensureCCW2D(cleanPoly2D(kin.primaryBelt.outerLoop, 1e-3));
    const inner = ensureCCW2D(cleanPoly2D(kin.primaryBelt.innerLoop, 1e-3));
    const grooveW = Math.min(kin.primaryBeltW - 2.2, kin.bladeThickness + 0.35);
    const cheekW = Math.max(1.0, (kin.primaryBeltW - grooveW) * 0.5);

    addStackedZLayers(mb, [
      { zLow: 0, zHigh: cheekW, outer: outerGrooved, holes: [inner] },
      { zLow: cheekW, zHigh: kin.primaryBeltW - cheekW, outer: outerFlat, holes: [inner] },
      { zLow: kin.primaryBeltW - cheekW, zHigh: kin.primaryBeltW, outer: outerGrooved, holes: [inner] }
    ]);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_primary_c_belt',
      name: `Primary C-Loop U-Grooved Drive Belt (~${Math.round(kin.primaryBelt.perimeterMm)} mm, ${kin.primaryBelt.wrapDeg.toFixed(0)}° wrap)`,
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
  // 3. PRINTABLE: Rear High-and-Dry Primary Belt Drive Pulley (P_drive at X = 0)
  //    Keyed to drive shaft, drives the inner toothed/ribbed face of the C-belt!
  //    Integrated inner-race standoff hub reaches straight to the inner drive bearing at spineInnerX,
  //    eliminating any separate drive-pulley spacer sleeve!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const w = kin.beltPulleyWidth;
    const hubExtend = Math.max(1.8, (kin.spineInnerX + 0.15) - w * 0.5);
    const totalW = w + hubExtend;
    const fl = 2.0;
    const ch = 0.5;
    const rFlange = kin.driveBeltFlangeR;
    const rPitch = kin.driveBeltPulleyR;
    const boreR = kin.shaftSnugR;
    const hubR = Math.max(
      boreR + 1.35,
      Math.min(params.bearingID * 0.5 + 2.0, params.bearingOD * 0.5 - 1.8, rPitch - 1.5)
    );

    addRevolveProfile(mb, [
      { r: boreR, z: 0 },
      { r: rFlange - ch, z: 0 },
      { r: rFlange, z: ch },
      { r: rFlange, z: fl },
      { r: rPitch, z: fl + 0.6 },
      { r: rPitch, z: w - fl - 0.6 },
      { r: rFlange, z: w - fl },
      { r: rFlange, z: w - ch },
      { r: rFlange - ch, z: w },
      { r: hubR, z: w },
      { r: hubR, z: totalW - 0.35 },
      { r: hubR - 0.35, z: totalW },
      { r: boreR, z: totalW }
    ], { segments: 64, closedLoop: true });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    parts.push(createPart({
      id: 'primary_belt_drive_pulley',
      name: `Primary C-Belt Drive Pulley (Ø${params.driveWheelOD.toFixed(0)} mm, Rear Dry Drive)`,
      category: 'drive',
      filename: '07_primary_belt_drive_pulley.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x0ea5e9,
      roughness: 0.36,
      metalness: 0.14,
      assemblyTransform: {
        position: [-w * 0.5, kin.pDrive.y, kin.pDrive.z],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: [-24, 8, 0],
      animation: {
        axis: 'z',
        pivot: [0, 0, w * 0.5],
        speedMultiplier: -1.0
      },
      printOrientationNote: 'Print flat on Z=0 (PETG/ASA, 5 walls, 40% infill). Integral +X inner-race boss centers P_drive on X=0 directly against the inner drive bearing — no separate drive spacer needed.'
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
    { st: kin.p1, code: '09a', exp: [-30, -18, -8],  color: 0x14b8a6 },
    { st: kin.p2, code: '09b', exp: [-30, 0, -24],   color: 0x14b8a6 },
    { st: kin.p3, code: '09c', exp: [-30, 14, -12],  color: 0x14b8a6 },
    { st: kin.p5, code: '09d', exp: [-30, 8, 36],    color: 0x06b6d4 },
    { st: kin.p6, code: '09e', exp: [-30, -22, 26],  color: 0x06b6d4 }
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

    idlerStations.forEach(({ st, exp }, idx) => {
      const pNum = idx < 3 ? idx + 1 : idx + 2;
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

    idlerStations.forEach(({ st, exp }, idx) => {
      const pNum = idx < 3 ? idx + 1 : idx + 2;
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
  // 7. NON-PRINTED REFERENCE: 7x Sealed Bearings & Stainless Drive Shaft / Axle Bolts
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
