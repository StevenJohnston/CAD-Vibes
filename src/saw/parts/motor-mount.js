/**
 * High-and-Dry Rear Motor Support Cradle (seated on Z = tableBottomZ dry rear chassis deck,
 * well ABOVE the waterline!), Dry Upper-Right Secondary GT2 Belt Safety Cover,
 * and Non-Printed Reference Hardware (775 DC Motor, 20T Aluminum GT2 Pulley, Secondary GT2 Belt).
 */

import { ManifoldMeshBuilder } from '../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeRoundedRect2D,
  makeSlot2D
} from '../../cad/geom2d.js';
import {
  addStackedZLayers,
  addCylinder,
  addToothedPulley
} from '../../cad/primitives.js';
import { createPart } from '../../cad/part-contract.js';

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
  // =========================================================================
  if (params.includeBeltCover) {
    const mb = new ManifoldMeshBuilder();
    const wallT = 3.2;
    const coverDepth = kin.beltCoverOuterX - kin.spineOuterX;

    const rDrvClear = kin.drivenPulleyFlangeR + 5.5;
    const rMotClear = Math.max(kin.motorPulleyPitchR + 8.5, 19.0);
    const y0 = kin.pDrive.y - rDrvClear;
    const y1 = kin.motorY + rMotClear + 4.0;
    const z0 = kin.pDrive.z - Math.max(rDrvClear, rMotClear) - 2.0;
    const z1 = kin.pDrive.z + Math.max(rDrvClear, rMotClear) + 2.0;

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
      printOrientationNote: 'Print flat on its closed outer face (Z=0, zero supports). Encloses the dry high-mounted 20T->60T GT2 motor belt.'
    }));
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
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const r1 = kin.drivenPulleyPitchR;
    const r2 = kin.motorPulleyPitchR;
    const y1 = kin.pDrive.y;
    const y2 = kin.motorY;
    const zC = kin.pDrive.z;
    const C = y2 - y1;
    const beltT = 1.4;

    const sinAlpha = Math.max(-0.95, Math.min(0.95, (r1 - r2) / C));
    const alpha = Math.asin(sinAlpha);

    const buildBeltLoop = (offset) => {
      const R1 = r1 + offset;
      const R2 = r2 + offset;
      const pts = [];
      const segs = 24;
      const a1Start = Math.PI * 0.5 - alpha;
      const a1End = Math.PI * 1.5 + alpha;
      for (let i = 0; i <= segs; i++) {
        const a = a1Start + (i / segs) * (a1End - a1Start);
        pts.push({ x: y1 + Math.cos(a) * R1, y: zC + Math.sin(a) * R1 });
      }
      const a2Start = -Math.PI * 0.5 + alpha;
      const a2End = Math.PI * 0.5 - alpha;
      for (let i = 0; i <= segs; i++) {
        const a = a2Start + (i / segs) * (a2End - a2Start);
        pts.push({ x: y2 + Math.cos(a) * R2, y: zC + Math.sin(a) * R2 });
      }
      return ensureCCW2D(pts);
    };

    const outerBelt = buildBeltLoop(beltT * 0.5);
    const innerBelt = buildBeltLoop(-beltT * 0.5);
    mb.addExtrudedPolygonWithHoles(outerBelt, [innerBelt], 0, params.beltWidth);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_gt2_belt',
      name: `Secondary GT2-${kin.motorBeltLengthMm}mm Motor Belt (${params.beltWidth} mm wide)`,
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
