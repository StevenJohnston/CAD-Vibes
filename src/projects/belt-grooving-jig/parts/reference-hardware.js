/**
 * Ring Saw GT2 Belt Grooving Jig (v2.0.0) — Non-Printed Reference Visualization Models (`printable: false`):
 *   1. `ref_gt2_belt_straight`  — Realistic 2 mm pitch GT2 belt running through the tight 4-sided tunnel
 *                                 (uncut rear teeth entering -Y -> cleanly grooved front teeth exiting +Y!)
 *   2. `ref_gt2_belt_loop_arc`  — Sweeping closed-loop return ribbon draping freely off the open left (-X) side
 *   3. `ref_mastercraft_tool`   — Translucent corded Mastercraft rotary tool screwed directly into the
 *                                 threaded depth sleeve (moves live with `depthOffsetMm`!)
 *   4. `ref_diamond_burr`       — Animated spinning Ø2.0 mm diamond cylinder bit plunging through the tight Ø7 mm port
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import { ensureCCW2D } from '../../../cad/geom2d.js';
import { addCylinder, addRevolveProfile } from '../../../cad/primitives.js';
import { createPart } from '../../../cad/part-contract.js';

const SIDE_PROFILE_POS = [Math.PI * 0.5, Math.PI * 0.5, 0];

function buildStraightBeltProfileYZ(yStart, yEnd, backingT, beltT) {
  const pts = [
    { x: yStart, y: 0 },
    { x: yEnd, y: 0 },
    { x: yEnd, y: backingT }
  ];
  const pitch = 2.0;
  const nTeeth = Math.max(4, Math.floor((yEnd - yStart) / pitch));
  for (let i = nTeeth - 1; i >= 0; i--) {
    const y0 = yStart + i * pitch;
    const yA = y0 + pitch * 0.16;
    const yB = y0 + pitch * 0.30;
    const yC = y0 + pitch * 0.68;
    const yD = y0 + pitch * 0.82;
    if (yD < yEnd - 0.05) pts.push({ x: yD, y: backingT });
    if (yC < yEnd - 0.05) pts.push({ x: yC, y: beltT });
    if (yB > yStart + 0.05) pts.push({ x: yB, y: beltT });
    if (yA > yStart + 0.05) pts.push({ x: yA, y: backingT });
  }
  pts.push({ x: yStart, y: backingT });
  return ensureCCW2D(pts);
}

export function buildReferenceHardware(params, L) {
  const parts = [];
  const dzLive = L.liveDepthOffset;

  // =========================================================================
  // 1. NON-PRINTED REFERENCE: Closed-Loop GT2 Timing Belt (Uncut Rear -> Grooved Front!)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const { beltW, beltT, remainingBackingT, cheekW, baseChannelHalfY, zAnvil } = L;

    const y0 = -(baseChannelHalfY + 24.0);
    const y1 = +(baseChannelHalfY + 24.0);
    const backingT = Math.max(0.35, remainingBackingT);

    const fullCheekProf = buildStraightBeltProfileYZ(y0, y1, backingT, beltT);
    const halfCutProf = (() => {
      const pts = [
        { x: y0, y: 0 },
        { x: y1, y: 0 },
        { x: y1, y: backingT },
        { x: 0.5, y: backingT }
      ];
      const pitch = 2.0;
      const nTeeth = Math.max(2, Math.floor((0.0 - y0) / pitch));
      for (let i = nTeeth - 1; i >= 0; i--) {
        const ya = y0 + i * pitch;
        pts.push(
          { x: ya + pitch * 0.82, y: backingT },
          { x: ya + pitch * 0.68, y: beltT },
          { x: ya + pitch * 0.30, y: beltT },
          { x: ya + pitch * 0.16, y: backingT }
        );
      }
      pts.push({ x: y0, y: backingT });
      return ensureCCW2D(pts);
    })();

    mb.addExtrudedPolygon(fullCheekProf, 0, cheekW - 0.01);
    mb.addExtrudedPolygon(halfCutProf, cheekW + 0.01, beltW - cheekW - 0.01);
    mb.addExtrudedPolygon(fullCheekProf, beltW - cheekW + 0.01, beltW);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_gt2_belt_straight',
      name: `GT2-${beltW.toFixed(0)}mm Timing Belt (Uncut Rear → ${L.targetGrooveW.toFixed(2)}×${L.grooveDepth.toFixed(2)} mm Grooved Front)`,
      category: 'hardware',
      filename: 'ref_gt2_belt_straight.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0x1e293b,
      roughness: 0.78,
      metalness: 0.04,
      assemblyTransform: {
        position: [-beltW * 0.5, 0, zAnvil + 0.02],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [0, 0, 18]
    }));

    // Sweeping closed-loop return ribbon draping freely off the open left (-X) side
    const loopMb = new ManifoldMeshBuilder();
    const loopRX = 74.0;
    const ySpan = baseChannelHalfY + 24.0;
    const segs = 40;
    const outerArc = [];
    const innerArc = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const ang = Math.PI * 0.5 + t * Math.PI;
      const cx = Math.cos(ang) * loopRX;
      const cy = Math.sin(ang) * ySpan;
      const tx = -Math.sin(ang) * loopRX;
      const ty = Math.cos(ang) * ySpan;
      const tLen = Math.hypot(tx, ty) || 1;
      const nx = ty / tLen;
      const ny = -tx / tLen;
      outerArc.push({ x: cx + nx * (beltW * 0.5), y: cy + ny * (beltW * 0.5) });
      innerArc.push({ x: cx - nx * (beltW * 0.5), y: cy - ny * (beltW * 0.5) });
    }
    const ribbonPoly = ensureCCW2D([...outerArc, ...innerArc.reverse()]);
    loopMb.addExtrudedPolygon(ribbonPoly, 0, beltT);
    loopMb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_gt2_belt_loop_arc',
      name: 'Closed GT2 Belt Loop Return (Drapes Freely Off Open Left Side)',
      category: 'hardware',
      filename: 'ref_gt2_belt_loop_arc.stl',
      mesh: loopMb,
      printable: false,
      qty: 1,
      color: 0x334155,
      roughness: 0.78,
      metalness: 0.04,
      opacity: 0.62,
      assemblyTransform: {
        position: [0, 0, zAnvil + 0.02],
        rotation: [0, 0, 0]
      },
      explodedOffset: [-22, 0, 18]
    }));
  }

  // =========================================================================
  // 2. NON-PRINTED REFERENCE: Corded AC Mastercraft Rotary Tool (Shroud Removed!)
  //    Screwed directly onto `04_mastercraft_depth_sleeve.stl` via its exposed nose threads!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const { zCutNom, zNoseBotNom, zNoseTopNom } = L;
    const noseR = params.noseThreadDia * 0.5;
    const colletR = 5.6;
    const shaftR = 1.6;
    const bodyR = 25.0; // Typical Ø50 mm corded AC Mastercraft rotary tool grip barrel
    const zColletTip = Math.max(zCutNom + 10.0, zNoseBotNom - 13.0);
    const zBody0 = zNoseTopNom + 18.0;
    const zBody1 = zBody0 + 108.0;

    addRevolveProfile(mb, [
      { r: 0, z: zColletTip },
      { r: shaftR, z: zColletTip },
      { r: colletR, z: zColletTip + 1.5 },
      { r: colletR, z: zNoseBotNom },
      { r: noseR, z: zNoseBotNom + 0.4 },
      { r: noseR, z: zNoseTopNom },
      { r: noseR + 5.5, z: zNoseTopNom + 0.8 }, // Rear housing shoulder seating flush on Depth Sleeve!
      { r: bodyR * 0.84, z: zNoseTopNom + 9.0 },
      { r: bodyR, z: zBody0 },
      { r: bodyR, z: zBody1 - 7.0 },
      { r: bodyR * 0.76, z: zBody1 },
      { r: 0, z: zBody1 }
    ], { segments: 44, closedLoop: false });
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_mastercraft_tool',
      name: `${params.toolName} AC Rotary Tool (Shroud Removed — Threaded Into Depth Sleeve)`,
      category: 'hardware',
      filename: 'ref_mastercraft_tool.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0x0284c7, // Classic Mastercraft blue-teal translucent ghost!
      roughness: 0.42,
      metalness: 0.25,
      opacity: 0.44,
      assemblyTransform: {
        position: [0, 0, dzLive],
        rotation: [0, 0, 0]
      },
      explodedOffset: [0, 0, 118]
    }));
  }

  // =========================================================================
  // 3. NON-PRINTED REFERENCE: Animated Spinning Diamond Cylinder Bit
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const tipH = 8.0;
    const shankTop = Math.max(tipH + 6.0, params.burrStickout - 11.0);
    addCylinder(mb, 0, 0, 0, tipH, L.burrR, 28, 0.20, 0.15);
    addCylinder(mb, 0, 0, tipH - 0.1, shankTop, 1.58, 20, 0, 0);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_diamond_burr',
      name: `Cylindrical Diamond Burr / Grinding Bit (Ø${params.burrOD.toFixed(2)} mm)`,
      category: 'hardware',
      filename: 'ref_diamond_burr.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0xe2e8f0,
      roughness: 0.24,
      metalness: 0.85,
      assemblyTransform: {
        position: [0, 0, L.zCutNom + dzLive],
        rotation: [0, 0, 0]
      },
      explodedOffset: [0, 0, 102],
      animation: {
        axis: 'z',
        pivot: [0, 0, 0],
        speedMultiplier: 8.0
      }
    }));
  }

  return parts;
}
