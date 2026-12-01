/**
 * High-and-Dry Rear Motor Support Cradle (seated on Z = tableBottomZ dry rear chassis deck,
 * well ABOVE the waterline!), Dry Upper-Right Secondary GT2 Belt Safety Cover,
 * and Non-Printed Reference Hardware (775 DC Motor, 20T Aluminum GT2 Pulley, Secondary GT2 Belt).
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  cleanPoly2D,
  makeCircle2D,
  makeRoundedRect2D,
  makeHex2D,
  makeSlot2D
} from '../../../cad/geom2d.js';
import {
  addStackedZLayers,
  addCylinder,
  addTube,
  addToothedPulley,
  addGroovedPulley,
  addRevolveProfile,
  addKnurledKnob
} from '../../../cad/primitives.js';
import { createPart } from '../../../cad/part-contract.js';

// Proper Three.js Euler XYZ (Rx * Ry * Rz) rotations mapping local side-profile coords:
//   SIDE_PROFILE_POS = [PI/2,  PI/2, 0]: (u, v, w) -> (+w, +u, +v)
//   SIDE_PROFILE_NEG = [PI/2, -PI/2, 0]: (u, v, w) -> (-w, -u, +v)
const SIDE_PROFILE_POS = [Math.PI * 0.5, Math.PI * 0.5, 0];
const SIDE_PROFILE_NEG = [Math.PI * 0.5, -Math.PI * 0.5, 0];

export function buildMotorMount(params, kin) {
  const parts = [];

  // =========================================================================
  // 1. PRINTABLE: High-and-Dry Rear Motor Support Cradle
  //    Bolts onto the dry rear chassis deck (Z = tableBottomZ) supporting the tail of the
  //    775 DC motor cleanly +78 mm above the water level!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const cradleThick = 14.0;
    const motorR = params.motorOD * 0.5 + 1.0;
    const yHalf = motorR + 9.0;
    const zDeck = kin.tableBottomZ;
    const zCenter = kin.motorZ;
    const zTop = zCenter + 4.0;

    const segs = 20;
    const saddlePts = [
      { x: -yHalf, y: zDeck },
      { x:  yHalf, y: zDeck },
      { x:  yHalf, y: zTop },
      { x:  motorR, y: zTop }
    ];
    for (let i = 0; i <= segs; i++) {
      const a = 0 - (i / segs) * Math.PI;
      saddlePts.push({
        x: Math.cos(a) * motorR,
        y: zCenter + Math.sin(a) * motorR
      });
    }
    saddlePts.push({ x: -yHalf, y: zTop });

    const saddlePoly = ensureCCW2D(saddlePts);
    mb.addExtrudedPolygon(saddlePoly, 0, cradleThick);
    mb.ensureOutwardWinding();

    const cradleX = Math.max(kin.sumpLeftOuterX + 5.0, kin.motorMountFaceX - params.motorLength + 8.0);

    parts.push(createPart({
      id: 'motor_rear_cradle',
      name: `${params.motorName} High-Dry Rear Support Cradle`,
      category: 'motor',
      filename: '11_motor_rear_cradle.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x0ea5e9,
      roughness: 0.44,
      metalness: 0.14,
      assemblyTransform: {
        position: [cradleX, kin.motorY, 0],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [-28, 38, 18],
      printOrientationNote: 'Print flat on Z=0 (zero supports). Supports the rear end of the 775 motor high and dry on top of the rear chassis deck.'
    }));
  }

  // =========================================================================
  // 2. PRINTABLE (Optional): Dry Upper-Right Secondary GT2 Belt Safety Cover
  //    Encloses the 60T driven pulley, ±6 mm slotted 20T motor pulley, AND full
  //    vertical stroke of the GT2 backside idler tensioner while staying strictly
  //    below zMotorTop so the top amber GT2 tensioner knob stays 100% accessible!
  // =========================================================================
  if (params.includeBeltCover) {
    const mb = new ManifoldMeshBuilder();
    const wallT = 3.2;
    const coverDepth = kin.beltCoverOuterX - kin.spineOuterX;
    const gt = kin.gt2Tensioner;

    const rDrvClear = kin.drivenPulleyFlangeR + 5.5;
    const rMotClear = Math.max(kin.motorPulleyFlangeR + 6.5, 19.0);
    const y0 = kin.pDrive.y - rDrvClear;
    const y1 = kin.motorY + gt.motorSlotTravel + rMotClear + 2.0;
    const z0 = kin.pDrive.z - Math.max(rDrvClear, rMotClear) - 2.0;
    const z1 = Math.min(
      kin.zMotorTop - 1.2,
      Math.max(
        kin.pDrive.z + Math.max(rDrvClear, rMotClear) + 2.0,
        gt.zMax + gt.idlerFlangeR + wallT + 1.8
      )
    );

    const outerCover = makeRoundedRect2D(
      0.5 * (y0 + y1),
      0.5 * (z0 + z1),
      y1 - y0,
      z1 - z0,
      14.0,
      8
    );
    const innerCavity = makeRoundedRect2D(
      0.5 * (y0 + y1),
      0.5 * (z0 + z1),
      (y1 - y0) - wallT * 2,
      (z1 - z0) - wallT * 2,
      Math.max(4.0, 14.0 - wallT),
      8
    );

    const ventSlots = [
      makeSlot2D(kin.pDrive.y + 18, kin.pDrive.z - 9, kin.motorY - 16, kin.pDrive.z - 9, 4.0, 6),
      makeSlot2D(kin.pDrive.y + 18, kin.pDrive.z,     kin.motorY - 16, kin.pDrive.z,     4.0, 6),
      makeSlot2D(kin.pDrive.y + 18, kin.pDrive.z + 9, kin.motorY - 16, kin.pDrive.z + 9, 4.0, 6)
    ];

    addStackedZLayers(mb, [
      { zLow: 0, zHigh: wallT, outer: outerCover, holes: ventSlots },
      { zLow: wallT, zHigh: coverDepth, outer: outerCover, holes: [innerCavity] }
    ]);
    mb.ensureOutwardWinding();
    mb.transformInPlace((x, y, z) => [-x, y, z]);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'belt_safety_cover',
      name: 'Secondary GT2 Motor Belt Safety Cover',
      category: 'motor',
      filename: '12_upper_belt_cover.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x475569,
      roughness: 0.42,
      metalness: 0.16,
      opacity: 0.92,
      cutawayGroup: true,
      assemblyTransform: {
        position: [kin.beltCoverOuterX, 0, 0],
        rotation: SIDE_PROFILE_NEG
      },
      explodedOffset: [98, 0, 0],
      printOrientationNote: 'Print flat on its closed outer face (Z=0, zero supports). Encloses the 20T->60T GT2 motor belt and tensioner idler while leaving the top amber GT2 tensioner knob fully accessible!'
    }));
  }

  // =========================================================================
  // 2b. PRINTABLE: Secondary GT2 Belt Tensioner System (12a Block, 12b Knob,
  //     12c Flanged Backside Idler over On-Hand 624ZZ, 12d Stepped Retainer Spacer)
  // =========================================================================
  {
    const gt = kin.gt2Tensioner;
    const tol = params.slidingClearance;
    const gt2IdlerSpinRatio = kin.drivenPulleyPitchR / (gt.idlerR + 0.7);
    const gt2BoltLen = Math.max(40, Math.ceil((kin.zMotorTop - (gt.zMin + gt.blockTopH) + 9.0) / 5) * 5);

    // 2b-i. Sliding Carriage Block (12a_gt2_tensioner_block.stl)
    //       Prints flat on its -X retaining flange (Z=0, captive M4 hex socket at bottom,
    //       precision sliding body rising UP — ZERO supports!).
    {
      const mb = new ManifoldMeshBuilder();
      const flangeT = 3.0;
      const hexD = 2.6;
      const blockW = gt.slotW - 2 * tol;
      const blockH = gt.blockBotH + gt.blockTopH;
      const blockThick = kin.spineThick + 0.35; // 0.35 mm proud on +X side so M4 axle clamps spacer without binding spine!
      const totalW = flangeT + blockThick;

      const flangeRect = makeRoundedRect2D(0, 0, blockW + 6.0, blockH + 4.0, 2.2, 4);
      const bodyRect = makeRoundedRect2D(0, 0, blockW, blockH, 1.5, 4);
      const m4Bore = makeCircle2D(0, 0, kin.m4HoleR, 28);
      const m4Hex = makeHex2D(0, 0, kin.m4HexAF);

      addStackedZLayers(mb, [
        { zLow: 0, zHigh: hexD, outer: flangeRect, holes: [m4Hex] },
        { zLow: hexD, zHigh: flangeT, outer: flangeRect, holes: [m4Bore] },
        { zLow: flangeT, zHigh: totalW, outer: bodyRect, holes: [m4Bore] }
      ]);
      mb.ensureOutwardWinding();

      parts.push(createPart({
        id: 'gt2_tensioner_block',
        name: 'Secondary GT2 Belt Tensioner Sliding Block',
        category: 'motor',
        filename: '12a_gt2_tensioner_block.stl',
        mesh: mb,
        printable: true,
        qty: 1,
        color: 0x0ea5e9,
        roughness: 0.36,
        metalness: 0.14,
        assemblyTransform: {
          position: [kin.spineInnerX - flangeT, gt.y, gt.zActive],
          rotation: SIDE_PROFILE_POS
        },
        explodedOffset: [-26, 4, 24],
        printOrientationNote: 'Print flat on Z=0 (-X flange & M4 hex head socket down, ZERO supports). Slides in the rear GT2 tensioner slot; top M5 knob pushes it down to tension the GT2 belt.'
      }));
    }

    // 2b-ii. Knurled M5 Top GT2 Belt Tensioner Knob (12b_gt2_tensioner_knob.stl)
    //        Press an M5×45 hex bolt head into the top socket; threads down through the captive M5 nut
    //        in the rear spine top bridge, pushing 12a downward into the GT2 belt as you turn clockwise!
    {
      const mb = new ManifoldMeshBuilder();
      const knobH = 9.0;
      const stemH = 3.0;
      const hexD = 4.2;
      addKnurledKnob(mb, {
        outerR: 11.5,
        fluteDepth: 1.3,
        flutes: 14,
        height: knobH,
        stemR: 5.8,
        stemHeight: stemH,
        boreR: 2.75,
        hexAF: 8.35,
        hexDepth: hexD
      });
      mb.ensureOutwardWinding();
      mb.shiftToBedOrigin(true);

      const zTip = gt.zActive + gt.blockTopH;
      const zKnobTop = zTip + gt2BoltLen + hexD;

      parts.push(createPart({
        id: 'gt2_tensioner_knob',
        name: 'Knurled Secondary GT2 Belt Tensioner Knob (M5)',
        category: 'motor',
        filename: '12b_gt2_tensioner_knob.stl',
        mesh: mb,
        printable: true,
        qty: 1,
        color: 0xf59e0b,
        roughness: 0.38,
        metalness: 0.12,
        assemblyTransform: {
          position: [kin.leadCenterX, gt.y, zKnobTop],
          rotation: [Math.PI, 0, 0]
        },
        explodedOffset: [0, 4, 64],
        printOrientationNote: `Print flat on Z=0. Press an M5×${gt2BoltLen} hex bolt head into the top socket and thread down through the spine's captive M5 nut (turn CW to tighten GT2 belt!).`
      }));
    }

    // 2b-iii. Flanged Smooth GT2 Backside Idler Pulley (12c_gt2_tensioner_idler.stl, houses 1× 624ZZ!)
    {
      const mb = new ManifoldMeshBuilder();
      const pocketDepth = Math.min(gt.bearingW + 0.3, gt.idlerW - 2.0);
      addGroovedPulley(mb, {
        outerR: gt.idlerFlangeR,
        grooveR: gt.idlerR,
        width: gt.idlerW,
        flangeThick: 1.5,
        grooveType: 'flat',
        boreR: 4.1, // Clears M4 Nyloc/washer while retaining 624ZZ outer race!
        bearingPocketR: gt.bearingPocketR,
        bearingPocketDepth: pocketDepth,
        doubleBearingPocket: false,
        lipChamfer: 0.35,
        segments: 48
      });
      mb.ensureOutwardWinding();
      mb.shiftToBedOrigin(true);

      parts.push(createPart({
        id: 'gt2_tensioner_idler',
        name: 'Secondary GT2 Backside Tensioner Idler (624ZZ)',
        category: 'motor',
        filename: '12c_gt2_tensioner_idler.stl',
        mesh: mb,
        printable: true,
        qty: 1,
        color: 0x06b6d4,
        roughness: 0.35,
        metalness: 0.14,
        assemblyTransform: {
          position: [kin.beltPlaneX + gt.idlerW * 0.5, gt.y, gt.zActive],
          rotation: [0, -Math.PI * 0.5, 0]
        },
        explodedOffset: [64, 4, 24],
        animation: {
          axis: 'z',
          pivot: [0, 0, gt.idlerW * 0.5],
          speedMultiplier: -gt2IdlerSpinRatio // Local +z points -X, so - spins CCW in (Y,Z) (opposite to driven/motor!)
        },
        printOrientationNote: 'Print flat on Z=0 (0.16 mm layers, 624ZZ bearing pocket UP — ZERO supports!). Press one on-hand 624ZZ (4×13×5 mm) bearing into the pocket.'
      }));
    }

    // 2b-iv. Stepped Spine-Capturing Spacer Sleeve (12d_gt2_idler_spacer.stl)
    //        Ø18 mm base flange overlaps the 14 mm spine slot with 0.35 mm free-sliding clearance
    //        while the Ø7 mm top hub presses strictly against the 624ZZ inner race at beltPlaneX!
    {
      const mb = new ManifoldMeshBuilder();
      const xStart = kin.spineOuterX + 0.35;
      const xEnd = kin.beltPlaneX - gt.idlerW * 0.5 + 0.08;
      const spacerLen = Math.max(1.6, xEnd - xStart);
      const flangeH = Math.min(1.6, spacerLen * 0.52);
      const rFlange = gt.slotW * 0.5 + 2.0; // Ø18 mm captures +X face of 14 mm spine slot!
      const rHub = 3.5;                     // Ø7.0 mm presses strictly against 624ZZ inner race!
      const rBore = kin.m4HoleR;

      addRevolveProfile(mb, [
        { r: rBore, z: 0 },
        { r: rFlange - 0.25, z: 0 },
        { r: rFlange, z: 0.25 },
        { r: rFlange, z: flangeH - 0.2 },
        { r: rFlange - 0.2, z: flangeH },
        { r: rHub, z: flangeH },
        { r: rHub, z: spacerLen - 0.2 },
        { r: rHub - 0.2, z: spacerLen },
        { r: rBore, z: spacerLen }
      ], { segments: 36, closedLoop: true });
      mb.ensureOutwardWinding();
      mb.shiftToBedOrigin(true);

      parts.push(createPart({
        id: 'gt2_idler_spacer',
        name: 'GT2 Tensioner Retainer Flange & 624ZZ Spacer',
        category: 'motor',
        filename: '12d_gt2_idler_spacer.stl',
        mesh: mb,
        printable: true,
        qty: 1,
        color: 0x38bdf8,
        roughness: 0.38,
        metalness: 0.12,
        assemblyTransform: {
          position: [xStart, gt.y, gt.zActive],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [46, 4, 24],
        printOrientationNote: 'Print flat on Z=0 (wide Ø18 mm retaining flange down, Ø7 mm bearing hub UP — ZERO supports!). Captures 12a on the +X side while keeping it free-sliding.'
      }));
    }

    // 2b-v. NON-PRINTED REFERENCE: 624ZZ Bearing + M4 Axle Bolt + M5 Leadscrew for GT2 Tensioner
    {
      const bmb = new ManifoldMeshBuilder();
      addTube(bmb, 0, 0, 0, gt.bearingW, gt.bearingOD * 0.5, gt.bearingID * 0.5, 28, 0.3, 0.2);
      bmb.ensureOutwardWinding();
      parts.push(createPart({
        id: 'ref_gt2_tensioner_bearing',
        name: 'Secondary GT2 Tensioner Bearing (624ZZ)',
        category: 'hardware',
        filename: 'ref_gt2_tensioner_bearing.stl',
        mesh: bmb,
        printable: false,
        qty: 1,
        color: 0x94a3b8,
        roughness: 0.22,
        metalness: 0.88,
        assemblyTransform: {
          position: [kin.beltPlaneX - gt.idlerW * 0.5 + 0.1, gt.y, gt.zActive],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [56, 4, 24],
        animation: {
          axis: 'z',
          pivot: [0, 0, gt.bearingW * 0.5],
          speedMultiplier: +gt2IdlerSpinRatio
        }
      }));

      // M4 axle bolt spanning from -X flange of 12a through 12d + 624ZZ + Nyloc nut
      const xBolt0 = kin.spineInnerX - 3.0;
      const xBolt1 = kin.beltPlaneX + gt.idlerW * 0.5 + 3.5;
      const amb = new ManifoldMeshBuilder();
      addCylinder(amb, 0, 0, 0, xBolt1 - xBolt0, 2.0, 16, 0.3, 0.3);
      amb.ensureOutwardWinding();
      parts.push(createPart({
        id: 'ref_gt2_tensioner_axle',
        name: 'GT2 Tensioner Idler Axle Bolt (M4 SS)',
        category: 'hardware',
        filename: 'ref_gt2_tensioner_axle.stl',
        mesh: amb,
        printable: false,
        qty: 1,
        color: 0xcbd5e1,
        roughness: 0.22,
        metalness: 0.92,
        assemblyTransform: {
          position: [xBolt0, gt.y, gt.zActive],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [74, 4, 24]
      }));

      // M5 push-down tensioner screw from 12b knob down onto top thrust face of 12a
      const zTip = gt.zActive + gt.blockTopH;
      const smb = new ManifoldMeshBuilder();
      addCylinder(smb, 0, 0, 0, gt2BoltLen, 2.5, 18, 0.35, 0);
      addCylinder(smb, 0, 0, gt2BoltLen, gt2BoltLen + 3.5, 4.4, 6, 0.2, 0.2);
      smb.ensureOutwardWinding();
      parts.push(createPart({
        id: 'ref_gt2_tensioner_screw',
        name: `GT2 Tensioner Leadscrew (M5×${gt2BoltLen} SS)`,
        category: 'hardware',
        filename: 'ref_gt2_tensioner_screw.stl',
        mesh: smb,
        printable: false,
        qty: 1,
        color: 0xcbd5e1,
        roughness: 0.22,
        metalness: 0.92,
        assemblyTransform: {
          position: [kin.leadCenterX, gt.y, zTip],
          rotation: [0, 0, 0]
        },
        explodedOffset: [0, 4, 52]
      }));
    }
  }

  // =========================================================================
  // 3. NON-PRINTED REFERENCE: 775 DC Motor (High & Dry at the rear!)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    addCylinder(mb, 0, 0, -params.motorLength, 0, params.motorOD * 0.5, 40, 1.5, 1.0);
    addCylinder(mb, 0, 0, 0, 4.5, params.motorBossOD * 0.5, 28, 0, 0.4);
    addCylinder(mb, 0, 0, 4.5, 4.5 + params.motorShaftLength, params.motorShaftOD * 0.5, 20, 0, 0.3);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_motor_775',
      name: `${params.motorName} Motor (Ø${params.motorOD} × ${params.motorLength} mm — Above Waterline)`,
      category: 'hardware',
      filename: 'ref_motor.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0x94a3b8,
      roughness: 0.3,
      metalness: 0.82,
      assemblyTransform: {
        position: [kin.motorMountFaceX, kin.motorY, kin.motorZ],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: [-52, 26, 12]
    }));
  }

  // =========================================================================
  // 4. NON-PRINTED REFERENCE: 20T Aluminum GT2 Motor Pulley (B07JKT5BZQ!)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const beltSlotW = params.beltWidth + 1.0;
    const flangeT = 1.4;
    addToothedPulley(mb, {
      teeth: params.motorPulleyTeeth,
      pitch: 2.0,
      toothDepth: 0.72,
      beltWidth: beltSlotW,
      flangeThick: flangeT,
      flangeMargin: 1.8,
      boreR: params.motorShaftOD * 0.5,
      hubR: Math.max(params.motorShaftOD * 0.5 + 3.0, 6.2),
      hubHeight: 4.5,
      flangeSegs: 40,
      boreSegs: 24
    });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    const localBeltCenterZ = flangeT + beltSlotW * 0.5;
    parts.push(createPart({
      id: 'ref_motor_gt2_pulley',
      name: `Motor GT2 Pulley (${params.motorPulleyTeeth}T, Ø${params.motorShaftOD} mm bore)`,
      category: 'hardware',
      filename: 'ref_motor_gt2_pulley.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0xe2e8f0,
      roughness: 0.24,
      metalness: 0.9,
      assemblyTransform: {
        position: [kin.beltPlaneX - localBeltCenterZ, kin.motorY, kin.motorZ],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: [66, 14, 0],
      animation: {
        axis: 'z',
        pivot: [0, 0, localBeltCenterZ],
        speedMultiplier: -kin.gearRatio
      }
    }));
  }

  // =========================================================================
  // 5. NON-PRINTED REFERENCE: Secondary Closed-Loop GT2 Motor Timing Belt
  //    Dynamically tracks the exact deflected path under 12c_gt2_tensioner_idler!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const outerBelt = ensureCCW2D(cleanPoly2D(kin.secondaryBelt.outerLoop, 1e-3));
    const innerBelt = ensureCCW2D(cleanPoly2D(kin.secondaryBelt.innerLoop, 1e-3));
    mb.addExtrudedPolygonWithHoles(outerBelt, [innerBelt], 0, params.beltWidth);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_gt2_belt',
      name: `Secondary GT2-${kin.motorBeltLengthMm}mm Motor Belt (${Math.round(kin.secondaryBelt.lengthMm)} mm active, ${kin.secondaryBelt.motorWrapDeg.toFixed(0)}° pinion wrap)`,
      category: 'hardware',
      filename: 'ref_gt2_belt.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0x1e293b,
      roughness: 0.78,
      metalness: 0.04,
      assemblyTransform: {
        position: [kin.beltPlaneX - params.beltWidth * 0.5, 0, 0],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [76, 8, 0]
    }));
  }

  return parts;
}
