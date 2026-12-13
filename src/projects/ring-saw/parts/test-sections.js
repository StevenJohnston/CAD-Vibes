/**
 * Ring Saw Structural Test Sections (Boards T1–T6) — with Full Interactive Mini-Assemblies!
 *
 * Each kit provides:
 *   - `mesh`: Flat Z=0, support-free, 100% watertight print-ready STL plate (~20–45 min print)
 *   - `meta.miniAssembly`: Complete 3D PrintablePart[] sub-assembly (every printed piece +
 *     reference bearings, bolts, nuts, shaft & motor) with exact assembly transforms,
 *     exploded offsets, X-Ray cutaway flags, and spin animations for interactive inspection!
 *
 *   T1 · Double-Shear Axle & Idler Sandwich Kit
 *   T2 · Primary P5 Pull-Tensioner Tower Kit
 *   T3 · Main Drive Shaft & D-Flat Torque-Lock Kit
 *   T4 · Rear 775 Motor Flange & GT2 Tensioner Kit
 *   T5 · Blade Guidance, Pinch Bridge & 45° Kerf Kit
 *   T6 · Portal Base Saddle & Flush Drain Seal Kit
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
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

// Standard Three.js Euler XYZ transforms matching the main Ring Saw assembly
const SIDE_PROFILE_POS = [Math.PI * 0.5, Math.PI * 0.5, 0];  // local (u, v, w) -> world (+w, +u, +v)
const SIDE_PROFILE_NEG = [Math.PI * 0.5, -Math.PI * 0.5, 0]; // local (u, v, w) -> world (-w, -u, +v)

/**
 * Arranges an array of ManifoldMeshBuilder items cleanly on Z=0 in a compact
 * non-overlapping grid and merges them into one watertight ManifoldMeshBuilder.
 */
function packTestKitPlate(items, gap = 6.0, maxRowWidth = 145.0) {
  const normalized = items.map(m => {
    const copy = new ManifoldMeshBuilder();
    const b = m.getBounds();
    copy.appendTransformed(m, -0.5 * (b.minX + b.maxX), -0.5 * (b.minY + b.maxY), -b.minZ);
    const nb = copy.getBounds();
    return { mesh: copy, w: nb.sizeX, d: nb.sizeY };
  });

  normalized.sort((a, b) => b.d - a.d);
  const rows = [];
  for (let i = 0; i < normalized.length; i++) {
    const it = normalized[i];
    let placed = false;
    for (let r = 0; r < rows.length; r++) {
      if (rows[r].width + gap + it.w <= maxRowWidth) {
        rows[r].items.push(it);
        rows[r].width += gap + it.w;
        rows[r].depth = Math.max(rows[r].depth, it.d);
        placed = true;
        break;
      }
    }
    if (!placed) {
      rows.push({ items: [it], width: it.w, depth: it.d });
    }
  }

  const totalDepth = rows.reduce((acc, r, idx) => acc + r.depth + (idx > 0 ? gap : 0), 0);
  const combined = new ManifoldMeshBuilder();
  let yCursor = totalDepth * 0.5;

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const rowCY = yCursor - row.depth * 0.5;
    let xCursor = -row.width * 0.5;
    for (let i = 0; i < row.items.length; i++) {
      const it = row.items[i];
      const cx = xCursor + it.w * 0.5;
      combined.appendTransformed(it.mesh, cx, rowCY, 0);
      xCursor += it.w + gap;
    }
    yCursor -= row.depth + gap;
  }

  combined.ensureOutwardWinding();
  combined.shiftToBedOrigin(true);
  return combined;
}

/**
 * Watertight quad loft between two matching-vertex CCW polygons.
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

// =========================================================================
// Reference Hardware Visual Mesh Helpers (for Kit Assembled / Exploded Views)
// =========================================================================
function makeRefBearingMesh(od, id, width) {
  const mb = new ManifoldMeshBuilder();
  addTube(mb, 0, 0, 0, width, od * 0.5, id * 0.5, 28, 0.35, 0.2);
  mb.ensureOutwardWinding();
  return mb;
}

function makeRefHexBoltMesh(dia, shankLen, headAF, headH) {
  const mb = new ManifoldMeshBuilder();
  const hexPoly = makeHex2D(0, 0, headAF);
  mb.addExtrudedPolygonWithHoles(hexPoly, [], -headH, 0);
  addCylinder(mb, 0, 0, 0, shankLen, dia * 0.5, 20, 0, 0.35);
  mb.ensureOutwardWinding();
  return mb;
}

function makeRefHexNutMesh(dia, af, height) {
  const mb = new ManifoldMeshBuilder();
  const hexPoly = makeHex2D(0, 0, af);
  const bore = makeCircle2D(0, 0, dia * 0.45, 18);
  mb.addExtrudedPolygonWithHoles(hexPoly, [bore], 0, height);
  mb.ensureOutwardWinding();
  return mb;
}

function makeRefDFlatShaftMesh(dia, length, flatDepth) {
  const mb = new ManifoldMeshBuilder();
  const r = dia * 0.5;
  const flatX = r - flatDepth;
  const aFlat = Math.acos(Math.max(-0.98, Math.min(0.98, flatX / r)));
  const pts = [];
  for (let i = 0; i <= 28; i++) {
    const a = aFlat + (i / 28) * (Math.PI * 2 - 2 * aFlat);
    pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  mb.addExtrudedPolygonWithHoles(ensureCCW2D(pts), [], 0, length);
  mb.ensureOutwardWinding();
  return mb;
}

/**
 * Helper to create a concise sub-part inside a kit's `miniAssembly`.
 */
function makeKitSubPart(spec) {
  return createPart({
    category: spec.printable === false ? 'hardware' : 'test-sections',
    filename: `${spec.id}.stl`,
    printable: spec.printable !== undefined ? spec.printable : true,
    qty: 1,
    roughness: spec.printable === false ? 0.24 : 0.38,
    metalness: spec.printable === false ? 0.85 : 0.14,
    ...spec
  });
}

// =========================================================================
// T1 · Double-Shear Axle, Toothed Idler & V-Guide Kit
// =========================================================================
function buildTestSection1DoubleShear(params, kin) {
  const items = [];
  const subParts = [];
  const plateW = 68.0;
  const plateH = 36.0;
  const idlerY = -16.0;
  const vGuideY = +19.0;
  const tieY = 0.0;
  const tieZRel = -10.5;
  const axleZRel = 3.5;
  const zMid = plateH * 0.5 + 3.0;

  // 1. Right Spine Stub (exact spineThick, wCore0 hex bolt-head seats + radial V-guide slot!)
  {
    const mb = new ManifoldMeshBuilder();
    const outer = makeRoundedRect2D(0, 0, plateW, plateH, 4.0, 5);
    const w0 = kin.wCore0;
    const thick = kin.spineThick;

    const idlerBore = makeCircle2D(idlerY, axleZRel, kin.idlerAxleClearanceR, 28);
    const idlerHex = makeHex2D(idlerY, axleZRel, kin.idlerHexAF);
    const vSlotBore = makeSlot2D(vGuideY - 2.0, axleZRel, vGuideY + 2.0, axleZRel, kin.m4HoleR * 2, 8);
    const vSlotRec = makeSlot2D(vGuideY - 2.0, axleZRel, vGuideY + 2.0, axleZRel, kin.m4HexAF + 0.10, 10);
    const tieBore = makeCircle2D(tieY, tieZRel, kin.boltHoleR, 24);
    const tieHex = makeHex2D(tieY, tieZRel, kin.boltHexAF);

    addStackedZLayers(mb, [
      { zLow: 0, zHigh: w0, outer, holes: [idlerBore, vSlotBore, tieBore] },
      { zLow: w0, zHigh: thick, outer, holes: [idlerHex, vSlotRec, tieHex] }
    ]);
    mb.rotateY(Math.PI);
    mb.translate(0, 0, thick);
    mb.ensureOutwardWinding();
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't1_right_spine_stub',
      name: 'Right Spine Stub (18 mm w/ Hex Seats & V-Slot)',
      mesh: mb,
      color: 0x1e3a5f,
      cutawayGroup: true,
      assemblyTransform: { position: [kin.spineOuterX, 0, zMid], rotation: SIDE_PROFILE_NEG },
      explodedOffset: [26, 0, 0],
      printOrientationNote: 'Mirrors 03_cframe_drive_spine thickness, wCore0 bolt-head seats, and ±2 mm radial V-guide slot.'
    }));
  }

  // 2. Left Axle Bridge Stub (exact leftBridgeWall + leftBridgeThick + Ø14 mm socket-accessible Nyloc pockets!)
  {
    const mb = new ManifoldMeshBuilder();
    const outer = makeRoundedRect2D(0, 0, plateW, plateH, 4.0, 5);
    const wWall = kin.leftBridgeWall;
    const wPlate = kin.leftBridgeThick;

    const idlerBore = makeCircle2D(idlerY, axleZRel, kin.idlerAxleClearanceR, 28);
    const idlerSock = makeCircle2D(idlerY, axleZRel, kin.idlerSocketR, 36);
    const vSlotBore = makeSlot2D(vGuideY - 2.0, axleZRel, vGuideY + 2.0, axleZRel, kin.m4HoleR * 2, 8);
    const vSlotSock = makeSlot2D(vGuideY - 2.0, axleZRel, vGuideY + 2.0, axleZRel, kin.m4SocketDia, 16);
    const tieBore = makeCircle2D(tieY, tieZRel, kin.boltHoleR, 24);
    const tieSock = makeCircle2D(tieY, tieZRel, kin.m4SocketR, 32);

    addStackedZLayers(mb, [
      { zLow: 0, zHigh: wWall, outer, holes: [idlerBore, vSlotBore, tieBore] },
      { zLow: wWall, zHigh: wPlate, outer, holes: [idlerSock, vSlotSock, tieSock] }
    ]);
    mb.transformInPlace((x, y, z) => [-x, y, z]);
    mb.ensureOutwardWinding();
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't1_left_bridge_stub',
      name: 'Left Axle Bridge Stub (7 mm w/ Ø14 mm Socket Pockets)',
      mesh: mb,
      color: 0x2563eb,
      cutawayGroup: true,
      assemblyTransform: { position: [kin.leftBridgeInnerX, 0, zMid], rotation: SIDE_PROFILE_NEG },
      explodedOffset: [-34, 0, 0],
      printOrientationNote: 'Mirrors 03b_cframe_left_bridge (3 mm inner wall + 4 mm deep Ø14 mm socket-accessible Nyloc pockets) for double-shear support.'
    }));
  }

  // 3. Real Smooth Flanged Belt Idler Pulley + Ref Bearing (matches P1–P8, 45° self-supporting top flange!)
  const pulleyRightX = kin.beltPulleyWidth - kin.idlerBeltCenterZ;
  {
    const mb = new ManifoldMeshBuilder();
    const w = kin.beltPulleyWidth;
    const pocketDepth = kin.idlerPocketDepth;
    addGroovedPulley(mb, {
      outerR: kin.idlerBeltFlangeR,
      grooveR: kin.idlerBeltPulleyR,
      width: w,
      bottomFlangeThick: kin.idlerFlangeBot,
      topFlangeBevel: kin.idlerTopBevel,
      topFlangeRim: kin.idlerTopRim,
      grooveType: 'flat',
      boreR: kin.idlerPulleyBoreR,
      bearingPocketR: kin.bearingPocketR,
      bearingPocketDepth: pocketDepth,
      bearingSnapLip: kin.mainBearingSnapLip,
      doubleBearingPocket: false,
      lipChamfer: 0.45,
      flatChamfer: 0.15,
      segments: 56
    });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't1_smooth_idler',
      name: `Smooth Flanged C-Belt Idler Pulley (Ø${(kin.idlerBeltPulleyR * 2).toFixed(0)} mm${kin.mainBearingSnapLip > 0.01 ? ', Snap-Fit' : ''})`,
      mesh: mb,
      color: 0x06b6d4,
      assemblyTransform: { position: [-kin.idlerBeltCenterZ, idlerY, zMid + axleZRel], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [0, -14, 0],
      animation: { axis: 'z', pivot: [0, 0, kin.idlerBeltCenterZ], speedMultiplier: -1.4 },
      printOrientationNote: `45° self-supporting top flange (ZERO supports!). Press 1× ${params.bearingName} bearing into the +X pocket${kin.mainBearingSnapLip > 0.01 ? ` past the ${kin.mainBearingSnapLip.toFixed(2)} mm snap lip` : ''}.`
    }));

    subParts.push(makeKitSubPart({
      id: 't1_ref_main_bearing',
      name: `Ref Bearing (${params.bearingName})`,
      mesh: makeRefBearingMesh(params.bearingOD, params.bearingID, params.bearingWidth),
      printable: false,
      color: 0xcbd5e1,
      assemblyTransform: { position: [pulleyRightX - kin.idlerBearingRightOffset - params.bearingWidth, idlerY, zMid + axleZRel], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [8, -14, 0]
    }));
  }

  // 4. Real Idler Bushing + Left Spacer (or Right + Left Spacers)
  {
    const bearingRightX = pulleyRightX - kin.idlerBearingRightOffset;
    const bearingLeftX = bearingRightX - params.bearingWidth;
    const xBridgeFace = kin.leftBridgeInnerX + 0.05;
    const capThick = Math.max(1.8, bearingLeftX - xBridgeFace);
    const rBore = kin.idlerAxleClearanceR;

    if (kin.useIdlerBushing) {
      const rBarrel = Math.max(rBore + 0.9, params.bearingID * 0.5 - Math.min(0.10, params.bearingFitClearance * 0.65));
      const rFlange = Math.max(rBarrel + 0.85, Math.min(params.bearingID * 0.5 + 2.0, params.bearingOD * 0.5 - 1.5));
      const rCapOut = Math.max(rBore + 1.3, Math.min(rFlange, kin.idlerPulleyBoreR - 0.45));
      const flangeH = Math.max(1.4, (kin.spineInnerX - 0.05) - bearingRightX);
      const totalLen = flangeH + Math.max(2.0, params.bearingWidth - 0.25);

      const bmb = new ManifoldMeshBuilder();
      addRevolveProfile(bmb, [
        { r: rBore, z: 0 }, { r: rFlange - 0.25, z: 0 }, { r: rFlange, z: 0.25 },
        { r: rFlange, z: flangeH - 0.2 }, { r: rFlange - 0.2, z: flangeH },
        { r: rBarrel, z: flangeH }, { r: rBarrel, z: totalLen - 0.3 },
        { r: rBarrel - 0.3, z: totalLen }, { r: rBore, z: totalLen }
      ], { segments: 32, closedLoop: true });
      bmb.ensureOutwardWinding();
      bmb.shiftToBedOrigin(true);
      items.push(bmb);

      subParts.push(makeKitSubPart({
        id: 't1_idler_bushing',
        name: `Stepped Ø${params.bearingID}→M${Math.round(kin.idlerBoltDia)} Idler Bushing`,
        mesh: bmb,
        color: 0x38bdf8,
        assemblyTransform: { position: [kin.spineInnerX - 0.05, idlerY, zMid + axleZRel], rotation: [0, -Math.PI * 0.5, 0] },
        explodedOffset: [16, -14, 0],
        printOrientationNote: 'Adapts the steel bearing inner race to an M4 bolt while spacing the pulley cleanly off the spine.'
      }));

      const cmb = new ManifoldMeshBuilder();
      addTube(cmb, 0, 0, 0, capThick, rCapOut, rBore, 28, 0.25, 0.2);
      cmb.ensureOutwardWinding();
      cmb.shiftToBedOrigin(true);
      items.push(cmb);

      subParts.push(makeKitSubPart({
        id: 't1_idler_left_spacer',
        name: `Idler Left Bridge Spacer (${capThick.toFixed(1)} mm)`,
        mesh: cmb,
        color: 0x0ea5e9,
        assemblyTransform: { position: [xBridgeFace, idlerY, zMid + axleZRel], rotation: [0, Math.PI * 0.5, 0] },
        explodedOffset: [-16, -14, 0],
        printOrientationNote: 'Passes inside pulley front bore to clamp bearing inner race against Left Bridge.'
      }));
    } else {
      const rOut = Math.max(rBore + 1.25, Math.min(params.bearingID * 0.5 + 2.2, params.bearingOD * 0.5 - 1.5));
      const rLeftOut = Math.max(rBore + 1.2, Math.min(rOut, kin.idlerPulleyBoreR - 0.45));
      const spR = Math.max(1.4, kin.spineInnerX - bearingRightX - 0.12);

      const mbR = new ManifoldMeshBuilder();
      addTube(mbR, 0, 0, 0, spR, rOut, rBore, 28, 0.25, 0.15);
      mbR.ensureOutwardWinding();
      mbR.shiftToBedOrigin(true);
      items.push(mbR);

      subParts.push(makeKitSubPart({
        id: 't1_idler_right_spacer',
        name: `Idler Right Spacer (${spR.toFixed(1)} mm)`,
        mesh: mbR,
        color: 0x38bdf8,
        assemblyTransform: { position: [bearingRightX + 0.06, idlerY, zMid + axleZRel], rotation: [0, Math.PI * 0.5, 0] },
        explodedOffset: [16, -14, 0]
      }));

      const mbL = new ManifoldMeshBuilder();
      addTube(mbL, 0, 0, 0, capThick, rLeftOut, rBore, 28, 0.25, 0.15);
      mbL.ensureOutwardWinding();
      mbL.shiftToBedOrigin(true);
      items.push(mbL);

      subParts.push(makeKitSubPart({
        id: 't1_idler_left_spacer',
        name: `Idler Left Spacer (${capThick.toFixed(1)} mm)`,
        mesh: mbL,
        color: 0x0ea5e9,
        assemblyTransform: { position: [xBridgeFace, idlerY, zMid + axleZRel], rotation: [0, Math.PI * 0.5, 0] },
        explodedOffset: [-16, -14, 0]
      }));
    }
  }

  // 5. Support-Free Plastic V-Guide Roller (624ZZ) + Right & Left Spacers + Span Tie-Tube + Ref Bolts/Nuts!
  {
    const st = kin.g1;
    const pocketDepth = kin.vGuidePocketDepth;
    const grooveFlatW = Math.min(kin.vGuideWidth - 3.2, kin.bladeThickness + 0.35);
    const rmb = new ManifoldMeshBuilder();
    addGroovedPulley(rmb, {
      outerR: st.rOut,
      grooveR: st.rRoot,
      width: st.width,
      flangeThick: 1.5,
      grooveType: 'U',
      grooveFlatWidth: grooveFlatW,
      boreR: 4.1,
      bearingPocketR: kin.vGuideBearingPocketR,
      bearingPocketDepth: pocketDepth,
      bearingSnapLip: kin.vGuideSnapLip,
      doubleBearingPocket: false,
      lipChamfer: 0.35,
      segments: 44
    });
    rmb.ensureOutwardWinding();
    rmb.shiftToBedOrigin(true);
    items.push(rmb);

    subParts.push(makeKitSubPart({
      id: 't1_vguide_roller',
      name: `Support-Free Plastic V-Groove Guide Roller (624ZZ${kin.vGuideSnapLip > 0.01 ? ', Snap-Fit' : ''})`,
      mesh: rmb,
      color: 0x34d399,
      assemblyTransform: { position: [-st.width * 0.5, vGuideY, zMid + axleZRel], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [0, 14, 0],
      animation: { axis: 'z', pivot: [0, 0, st.width * 0.5], speedMultiplier: 2.0 },
      printOrientationNote: 'Support-free 624ZZ TPU V-guide roller; slides ±2 mm in the spine anti-rotation hex slot & Left Bridge Ø14 mm socket slot.'
    }));

    const bRightX = st.width * 0.5 - kin.vGuideBearingRightOffset;
    const bLeftX = bRightX - kin.vGuideBearingW;
    const vSpR = Math.max(1.8, kin.spineInnerX - bRightX - 0.10);
    const vSpL = Math.max(1.8, bLeftX - (kin.leftBridgeInnerX + 0.05) - 0.05);
    const vSpLen = Math.min(vSpR, vSpL);
    const rBarrel = 3.40;
    const clearToRoller = Math.max(0.8, (kin.spineInnerX - 0.05) - st.width * 0.5 - 0.35);
    const flangeH = Math.min(1.4, clearToRoller * 0.52);
    const bevelH = Math.min(1.5, Math.max(0.4, clearToRoller - flangeH));
    const rFlange = Math.min(5.4, rBarrel + bevelH);
    const buildVGuideSleeve = () => {
      const m = new ManifoldMeshBuilder();
      if (rFlange > rBarrel + 0.35 && flangeH + bevelH < vSpLen - 0.5) {
        addRevolveProfile(m, [
          { r: kin.m4HoleR, z: 0 }, { r: rFlange - 0.25, z: 0 }, { r: rFlange, z: 0.25 },
          { r: rFlange, z: flangeH }, { r: rBarrel, z: flangeH + bevelH },
          { r: rBarrel, z: vSpLen - 0.2 }, { r: rBarrel - 0.2, z: vSpLen }, { r: kin.m4HoleR, z: vSpLen }
        ], { segments: 28, closedLoop: true });
      } else {
        addTube(m, 0, 0, 0, vSpLen, rBarrel, kin.m4HoleR, 24, 0.2, 0.15);
      }
      m.ensureOutwardWinding();
      m.shiftToBedOrigin(true);
      return m;
    };

    subParts.push(makeKitSubPart({
      id: 't1_ref_624_bearing',
      name: 'Ref 624ZZ Bearing (4×13×5 mm)',
      mesh: makeRefBearingMesh(13.0, 4.0, 5.0),
      printable: false,
      color: 0xcbd5e1,
      assemblyTransform: { position: [bLeftX, vGuideY, zMid + axleZRel], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [7, 14, 0]
    }));

    const smbR = buildVGuideSleeve();
    items.push(smbR);

    subParts.push(makeKitSubPart({
      id: 't1_vguide_spacer_r',
      name: `Symmetric Wide-Flange V-Guide Sleeve R (${vSpLen.toFixed(1)} mm)`,
      mesh: smbR,
      color: 0x10b981,
      assemblyTransform: { position: [kin.spineInnerX - 0.05, vGuideY, zMid + axleZRel], rotation: [0, -Math.PI * 0.5, 0] },
      explodedOffset: [16, 14, 0]
    }));

    const smbL = buildVGuideSleeve();
    items.push(smbL);

    subParts.push(makeKitSubPart({
      id: 't1_vguide_spacer_l',
      name: `Symmetric Wide-Flange V-Guide Sleeve L (${vSpLen.toFixed(1)} mm)`,
      mesh: smbL,
      color: 0x059669,
      assemblyTransform: { position: [kin.leftBridgeInnerX + 0.05, vGuideY, zMid + axleZRel], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [-16, 14, 0]
    }));

    const spanGap = kin.spineInnerX - kin.leftBridgeInnerX;
    const tmb = new ManifoldMeshBuilder();
    addTube(tmb, 0, 0, 0, spanGap, 5.0, kin.boltHoleR, 24, 0.3, 0.2);
    tmb.ensureOutwardWinding();
    tmb.shiftToBedOrigin(true);
    items.push(tmb);

    subParts.push(makeKitSubPart({
      id: 't1_span_tie_tube',
      name: `Double-Shear Span Tie-Tube (${spanGap.toFixed(1)} mm)`,
      mesh: tmb,
      color: 0xf59e0b,
      assemblyTransform: { position: [kin.leftBridgeInnerX, tieY, zMid + tieZRel], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [0, 0, -14],
      printOrientationNote: 'Maintains exact machine gap between Right Spine and Left Bridge when bolted.'
    }));

    // Reference double-shear M4×30 bolts + Nyloc nuts across all 3 stations!
    const boltStations = [
      { id: 'idler', y: idlerY, z: zMid + axleZRel, dia: kin.idlerBoltDia, af: kin.idlerHexAF - 0.3, expY: -14 },
      { id: 'vguide', y: vGuideY, z: zMid + axleZRel, dia: 4.0, af: 7.0, expY: 14 },
      { id: 'tie', y: tieY, z: zMid + tieZRel, dia: params.boltSize, af: kin.boltHexAF - 0.3, expY: 0 }
    ];
    const boltLen = Math.ceil(((kin.axleHeadSeatX - kin.axleNutSeatX) + 6.5) / 5) * 5;
    boltStations.forEach(bs => {
      subParts.push(makeKitSubPart({
        id: `t1_ref_bolt_${bs.id}`,
        name: `Ref M${Math.round(bs.dia)}×${boltLen} Hex Bolt (${bs.id})`,
        mesh: makeRefHexBoltMesh(bs.dia, boltLen, bs.af, bs.dia * 0.72),
        printable: false,
        color: 0x94a3b8,
        assemblyTransform: { position: [kin.axleHeadSeatX, bs.y, bs.z], rotation: [0, -Math.PI * 0.5, 0] },
        explodedOffset: [42, bs.expY, 0]
      }));
      subParts.push(makeKitSubPart({
        id: `t1_ref_nut_${bs.id}`,
        name: `Ref M${Math.round(bs.dia)} Nyloc Nut (${bs.id})`,
        mesh: makeRefHexNutMesh(bs.dia, bs.af, bs.dia * 1.15),
        printable: false,
        color: 0x64748b,
        assemblyTransform: { position: [kin.axleNutSeatX, bs.y, bs.z], rotation: [0, -Math.PI * 0.5, 0] },
        explodedOffset: [-52, bs.expY, 0]
      }));
    });
  }

  const plateMb = packTestKitPlate(items, 6.0, 140.0);

  return createPart({
    id: 'test_section_double_shear_idler',
    name: `Test T1: Double-Shear Axle, Smooth Idler & V-Guide Kit (${params.bearingName})`,
    category: 'test-sections',
    filename: `test_01_double_shear_idler_kit.stl`,
    mesh: plateMb,
    printable: true,
    qty: 1,
    color: 0x38bdf8,
    roughness: 0.38,
    metalness: 0.14,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: `Structural test kit (flat on Z=0, zero supports, ~30 min). Bolt the Right Spine Stub & Left Bridge Stub together using the span tie-tube + 1× ${params.bearingName} + 1× 624ZZ + 3× M4×30 bolts to verify double-shear rigidity, printed Ø${params.bearingID}→M4 bushing concentricity, zero-bind pulley spin, and ±2 mm V-guide slot travel.`,
    meta: {
      boardGroup: 'structural',
      boardNumber: 9,
      boardLabel: 'T1 · Double-Shear',
      boardSummary: `Spine & Left Bridge stubs + smooth Ø${(kin.idlerBeltPulleyR * 2).toFixed(0)} mm idler + bushing/spacers + 624ZZ V-guide + span tie-post`,
      calibratesDesc: 'Physically proves double-shear M4×30 clamping stiffness, zero-bind bearing spin, and V-guide radial adjustment.',
      miniAssembly: subParts,
      relatedParts: [
        { id: 'cframe_drive_spine', label: '03 · C-Frame Drive Spine', why: '18 mm spine wall + wCore0 hex bolt-head seat' },
        { id: 'cframe_left_bridge', label: '03b · Left Axle Bridge', why: '7 mm double-shear plate + Ø14 mm socket-accessible Nyloc pockets' },
        { id: 'belt_idler_p1', label: '09a–h · Smooth Belt Idler Pulleys', why: 'Smooth flanged idler pulley & bearing pocket fit' },
        { id: 'vguide_roller_1', label: '17a–d · Support-Free V-Groove Guides', why: '624ZZ support-free V-guide & ±2 mm anti-rotation radial slot' }
      ]
    }
  });
}

// =========================================================================
// T2 · Primary C-Belt P5 Pull-Tensioner Tower Section Kit
// =========================================================================
function buildTestSection2PrimaryTensioner(params, kin) {
  const items = [];
  const subParts = [];
  const pt = kin.primaryTensioner;
  const tol = params.slidingClearance;
  const testStroke = 20.0;
  const slotW = pt.slotW;
  const leadHW = 2.85;
  const w0 = kin.wCore0;
  const w1 = kin.wCore1;
  const thick = kin.spineThick;

  const zSlotBot = -pt.blockBotH - 0.5;
  const zSlotTop = testStroke + pt.blockTopH + 0.5;
  const zBot = zSlotBot - 9.0;
  const zTop = zSlotTop + 8.0;
  const zMid = -zBot + 2.0; // Seats tower bottom cleanly at Z = +2 mm!
  const zBlockPos = zMid + testStroke * 0.45;

  // 1. Truncated P5 Spine Tower (exact 5-layer bridged leadscrew sandwich!)
  {
    const halfOuterW = slotW * 0.5 + 11.5;
    const makeTowerPoly = (withLead) => {
      const pts = [
        { x: -halfOuterW + 3.0, y: zBot }, { x:  halfOuterW - 3.0, y: zBot },
        { x:  halfOuterW, y: zBot + 3.0 }, { x:  halfOuterW, y: zTop - 3.0 },
        { x:  halfOuterW - 3.0, y: zTop }
      ];
      if (withLead) {
        pts.push(
          { x:  leadHW, y: zTop }, { x:  leadHW, y: zSlotTop },
          { x:  slotW * 0.5, y: zSlotTop }, { x:  slotW * 0.5, y: zSlotBot },
          { x: -slotW * 0.5, y: zSlotBot }, { x: -slotW * 0.5, y: zSlotTop },
          { x: -leadHW, y: zSlotTop }, { x: -leadHW, y: zTop }
        );
      } else {
        pts.push({ x: leadHW, y: zTop }, { x: -leadHW, y: zTop });
      }
      pts.push(
        { x: -halfOuterW + 3.0, y: zTop },
        { x: -halfOuterW, y: zTop - 3.0 },
        { x: -halfOuterW, y: zBot + 3.0 }
      );
      return ensureCCW2D(pts);
    };

    const outerPoly = makeTowerPoly(false);
    const midPoly = makeTowerPoly(true);
    const slotRect = ensureCCW2D([
      { x: -slotW * 0.5, y: zSlotBot }, { x: slotW * 0.5, y: zSlotBot },
      { x: slotW * 0.5, y: zSlotTop }, { x: leadHW, y: zSlotTop },
      { x: -leadHW, y: zSlotTop }, { x: -slotW * 0.5, y: zSlotTop }
    ]);
    const leadRect = ensureCCW2D([
      { x: -leadHW, y: zSlotTop }, { x: leadHW, y: zSlotTop },
      { x: leadHW, y: zTop }, { x: -leadHW, y: zTop }
    ]);

    const mb = new ManifoldMeshBuilder();
    mb.addTriangulatedZ(outerPoly, [slotRect], 0, false);
    mb.addWallLoop(outerPoly, 0, w0, false);
    mb.addWallLoop(slotRect, 0, w0, true);
    mb.addTriangulatedZ(leadRect, [], w0, true);
    mb.addWallLoop(midPoly, w0, w1, false);
    mb.addTriangulatedZ(leadRect, [], w1, false);
    mb.addWallLoop(outerPoly, w1, thick, false);
    mb.addWallLoop(slotRect, w1, thick, true);
    mb.addTriangulatedZ(outerPoly, [slotRect], thick, true);
    mb.rotateY(Math.PI);
    mb.translate(0, 0, thick);
    mb.ensureOutwardWinding();
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't2_p5_spine_tower',
      name: 'Truncated P5 Spine Tower (Bridged M5 Channel)',
      mesh: mb,
      color: 0x1e3a5f,
      cutawayGroup: true,
      assemblyTransform: { position: [kin.spineOuterX, 0, zMid], rotation: SIDE_PROFILE_NEG },
      explodedOffset: [0, 0, 0],
      printOrientationNote: 'Toggle X-Ray to inspect the sandwiched wCore0..wCore1 M5 leadscrew passage inside the 18 mm tower.'
    }));
  }

  // 2. Exact Primary C-Belt Sliding Tensioner Block (04_upper_tensioner_block)
  {
    const mb = new ManifoldMeshBuilder();
    const hw = (pt.slotW - 2 * tol) * 0.5;
    const vBot = -pt.blockBotH;
    const vTop = +pt.blockTopH;
    const vHeadBot = pt.headPocketBot;
    const vHeadTop = pt.headPocketTop;
    const neckHW = 2.85;
    const headHW = 4.25;
    const flangeT = 3.0;
    const blockThick = kin.spineThick + 0.35;
    const totalW = flangeT + blockThick;
    const wLeadCenter = (kin.spineOuterX + flangeT) - kin.leadCenterX;
    const wHexFloor = (kin.spineOuterX + flangeT) - kin.axleHeadSeatX;
    const wPocketFloor = Math.max(flangeT + 2.0, Math.min(wHexFloor - 0.6, totalW - 6.0, wLeadCenter - 5.0));

    const fhw = hw + 3.2;
    const fvBot = vBot - 2.2;
    const fvTop = vTop + 2.2;
    const ch = 1.6;
    const flangePoly = ensureCCW2D([
      { x: -fhw + ch, y: fvBot }, { x: fhw - ch, y: fvBot },
      { x: fhw, y: fvBot + ch }, { x: fhw, y: fvTop - ch },
      { x: fhw - ch, y: fvTop }, { x: -fhw + ch, y: fvTop },
      { x: -fhw, y: fvTop - ch }, { x: -fhw, y: fvBot + ch }
    ]);
    const bodySolid = ensureCCW2D([
      { x: -hw, y: vBot }, { x: hw, y: vBot }, { x: hw, y: vTop },
      { x: neckHW, y: vTop }, { x: -neckHW, y: vTop }, { x: -hw, y: vTop }
    ]);
    const bodyNotched = ensureCCW2D([
      { x: -hw, y: vBot }, { x: hw, y: vBot }, { x: hw, y: vTop },
      { x: neckHW, y: vTop }, { x: neckHW, y: vHeadTop }, { x: headHW, y: vHeadTop },
      { x: headHW, y: vHeadBot }, { x: -headHW, y: vHeadBot }, { x: -headHW, y: vHeadTop },
      { x: -neckHW, y: vHeadTop }, { x: -neckHW, y: vTop }, { x: -hw, y: vTop }
    ]);
    const headTNotch = ensureCCW2D([
      { x: -neckHW, y: vTop }, { x: neckHW, y: vTop }, { x: neckHW, y: vHeadTop },
      { x: headHW, y: vHeadTop }, { x: headHW, y: vHeadBot }, { x: -headHW, y: vHeadBot },
      { x: -headHW, y: vHeadTop }, { x: -neckHW, y: vHeadTop }
    ]);
    const axleBore = makeCircle2D(0, 0, kin.idlerAxleClearanceR, 28);
    const axleHex = makeHex2D(0, 0, kin.idlerHexAF);

    mb.addTriangulatedZ(flangePoly, [axleHex], 0, false);
    mb.addWallLoop(flangePoly, 0, flangeT, false);
    mb.addWallLoop(axleHex, 0, flangeT, true);
    mb.addTriangulatedZ(flangePoly, [bodySolid], flangeT, true);
    mb.addWallLoop(bodySolid, flangeT, wPocketFloor, false);
    mb.addWallLoop(axleHex, flangeT, wPocketFloor, true);
    mb.addTriangulatedZ(headTNotch, [], wPocketFloor, true);
    mb.addWallLoop(bodyNotched, wPocketFloor, wHexFloor, false);
    mb.addWallLoop(axleHex, wPocketFloor, wHexFloor, true);
    mb.addTriangulatedZ(axleHex, [axleBore], wHexFloor, false);
    mb.addWallLoop(bodyNotched, wHexFloor, totalW, false);
    mb.addWallLoop(axleBore, wHexFloor, totalW, true);
    mb.addTriangulatedZ(bodyNotched, [axleBore], totalW, true);
    mb.ensureOutwardWinding();
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't2_tensioner_block',
      name: 'P5 Sliding Tensioner Block (Captive M5 T-Pocket)',
      mesh: mb,
      color: 0x0ea5e9,
      assemblyTransform: { position: [kin.spineOuterX + flangeT, 0, zBlockPos], rotation: SIDE_PROFILE_NEG },
      explodedOffset: [34, 0, 0],
      printOrientationNote: 'Slides inside the tower from +X; side T-pocket traps the M5 pull-bolt head anti-rotation.'
    }));
  }

  // 3. Tall Enclosed ABS Knurled M5 Top Tensioner Nut-Knob (05_tensioner_knob, zero supports!)
  {
    const stemH = 3.5;
    const bevelH = 6.7;
    const gripH = 18.8;
    const totalH = stemH + bevelH + gripH; // 29.0 mm
    const stemR = 6.8;
    const outerR = 13.5;
    const fluteDepth = 1.4;
    const flutes = 16;
    const boreR = 2.85;
    const hexAF = 8.35;
    const wellR = hexAF / Math.sqrt(3) + 0.25;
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
    const loftLoop = (m, p0, p1, z0, z1) => {
      for (let i = 0; i < p0.length; i++) {
        const nxt = (i + 1) % p0.length;
        const v00 = m.addVertex(p0[i].x, p0[i].y, z0);
        const v01 = m.addVertex(p0[nxt].x, p0[nxt].y, z0);
        const v11 = m.addVertex(p1[nxt].x, p1[nxt].y, z1);
        const v10 = m.addVertex(p1[i].x, p1[i].y, z1);
        m.addQuadIdx(v00, v01, v11, v10);
      }
    };
    const mb = new ManifoldMeshBuilder();
    const stemRing = makeFlutedRing(stemR, 0);
    const gripRing = makeFlutedRing(outerR, fluteDepth);
    const topChamfRing = makeFlutedRing(outerR - 1.0, fluteDepth * 0.6);
    const borePoly = makeCircle2D(0, 0, boreR, 28);
    const hexPoly = makeHex2D(0, 0, hexAF);
    const wellPoly = makeCircle2D(0, 0, wellR, 32);
    const zNutFloor = stemH;
    const zNutTop = zNutFloor + 4.4;
    const zBevelTop = stemH + bevelH;
    const zChamfBot = totalH - 1.0;
    const tNut = (zNutTop - zNutFloor) / bevelH;
    const midBevelRing = makeFlutedRing(stemR + tNut * (outerR - stemR), tNut * fluteDepth);

    mb.addTriangulatedZ(stemRing, [borePoly], 0, false);
    mb.addWallLoop(stemRing, 0, zNutFloor, false);
    mb.addWallLoop(borePoly, 0, zNutFloor, true);
    mb.addTriangulatedZ(hexPoly, [borePoly], zNutFloor, true);
    loftLoop(mb, stemRing, midBevelRing, zNutFloor, zNutTop);
    mb.addWallLoop(hexPoly, zNutFloor, zNutTop, true);
    mb.addTriangulatedZ(wellPoly, [hexPoly], zNutTop, true);
    loftLoop(mb, midBevelRing, gripRing, zNutTop, zBevelTop);
    mb.addWallLoop(wellPoly, zNutTop, zBevelTop, true);
    mb.addWallLoop(gripRing, zBevelTop, zChamfBot, false);
    mb.addWallLoop(wellPoly, zBevelTop, zChamfBot, true);
    loftLoop(mb, gripRing, topChamfRing, zChamfBot, totalH);
    mb.addWallLoop(wellPoly, zChamfBot, totalH, true);
    mb.addTriangulatedZ(topChamfRing, [wellPoly], totalH, true);
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't2_tensioner_knob',
      name: 'Tall Enclosed ABS Knurled M5 Pull-Tensioner Nut-Knob',
      mesh: mb,
      color: 0xf59e0b,
      assemblyTransform: { position: [kin.leadCenterX, 0, zMid + zTop], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, 34],
      animation: { axis: 'z', pivot: [0, 0, 0], speedMultiplier: 1.2 },
      printOrientationNote: 'Prints right-side UP (45° base flare, zero supports!). Drop an M5 hex nut down the recessed sleeve onto the 3.5 mm thrust floor; M5 stud stays enclosed inside the knob.'
    }));
  }

  // 4. Left Axle Bridge P5 Vertical Socket-Accessible Slot Strip
  {
    const mb = new ManifoldMeshBuilder();
    const stripW = Math.max(25.0, kin.idlerSocketDia + 10.4);
    const stripH = testStroke + 26.0;
    const outer = makeRoundedRect2D(0, 0, stripW, stripH, 3.5, 4);
    const boreSlot = makeSlot2D(0, -testStroke * 0.5, 0, testStroke * 0.5, kin.idlerAxleClearanceR * 2, 10);
    const nutTrack = makeSlot2D(0, -testStroke * 0.5 - 1.0, 0, testStroke * 0.5 + 1.0, kin.idlerSocketDia, 16);
    addStackedZLayers(mb, [
      { zLow: 0, zHigh: kin.leftBridgeWall, outer, holes: [boreSlot] },
      { zLow: kin.leftBridgeWall, zHigh: kin.leftBridgeThick, outer, holes: [nutTrack] }
    ]);
    mb.transformInPlace((x, y, z) => [-x, y, z]);
    mb.ensureOutwardWinding();
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't2_left_slot_strip',
      name: 'Left Bridge P5 Socket-Accessible Slot Strip',
      mesh: mb,
      color: 0x2563eb,
      cutawayGroup: true,
      assemblyTransform: { position: [kin.leftBridgeInnerX, 0, zMid + testStroke * 0.5], rotation: SIDE_PROFILE_NEG },
      explodedOffset: [-34, 0, 0],
      printOrientationNote: 'Guides the -X end of P5 axle bolt with a full 14 mm socket-accessible Nyloc nut slide track.'
    }));
  }

  // 5. Reference Hardware: Vertical M5 Pull-Bolt + M5 Nut + Horizontal M4 Axle Bolt & Nyloc Nut!
  {
    const zBoltHeadBot = zBlockPos + pt.headPocketBot;
    const m5Len = Math.max(45, Math.ceil(((zMid + zTop + 12.0) - (zBoltHeadBot + 3.5)) / 5) * 5);
    subParts.push(makeKitSubPart({
      id: 't2_ref_m5_stud',
      name: `Ref M5×${m5Len} Hex Pull-Bolt`,
      mesh: makeRefHexBoltMesh(5.0, m5Len, 8.0, 3.5),
      printable: false,
      color: 0xcbd5e1,
      assemblyTransform: { position: [kin.leadCenterX, 0, zBoltHeadBot + 3.5], rotation: [0, 0, 0] },
      explodedOffset: [34, 0, 14]
    }));
    subParts.push(makeKitSubPart({
      id: 't2_ref_m5_nut',
      name: 'Ref Captive M5 Hex Nut (inside Enclosed Knob)',
      mesh: makeRefHexNutMesh(5.0, 8.0, 4.0),
      printable: false,
      color: 0x64748b,
      assemblyTransform: { position: [kin.leadCenterX, 0, zMid + zTop + 3.5], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, 52]
    }));

    const axLen = Math.ceil(((kin.axleHeadSeatX - kin.axleNutSeatX) + 6.5) / 5) * 5;
    subParts.push(makeKitSubPart({
      id: 't2_ref_axle_bolt',
      name: `Ref M${Math.round(kin.idlerBoltDia)}×${axLen} P5 Axle Bolt`,
      mesh: makeRefHexBoltMesh(kin.idlerBoltDia, axLen, kin.idlerHexAF - 0.3, kin.idlerBoltDia * 0.72),
      printable: false,
      color: 0x94a3b8,
      assemblyTransform: { position: [kin.axleHeadSeatX, 0, zBlockPos], rotation: [0, -Math.PI * 0.5, 0] },
      explodedOffset: [58, 0, 0]
    }));
    subParts.push(makeKitSubPart({
      id: 't2_ref_axle_nut',
      name: `Ref M${Math.round(kin.idlerBoltDia)} P5 Nyloc Nut`,
      mesh: makeRefHexNutMesh(kin.idlerBoltDia, kin.idlerHexAF - 0.3, kin.idlerBoltDia * 1.15),
      printable: false,
      color: 0x64748b,
      assemblyTransform: { position: [kin.axleNutSeatX, 0, zBlockPos], rotation: [0, -Math.PI * 0.5, 0] },
      explodedOffset: [-52, 0, 0]
    }));
  }

  const plateMb = packTestKitPlate(items, 6.0, 145.0);

  return createPart({
    id: 'test_section_p5_tensioner',
    name: 'Test T2: Primary P5 Pull-Tensioner Tower & Slide Kit (M5)',
    category: 'test-sections',
    filename: 'test_02_p5_tensioner_tower_kit.stl',
    mesh: plateMb,
    printable: true,
    qty: 1,
    color: 0x0ea5e9,
    roughness: 0.38,
    metalness: 0.14,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: 'Structural test kit (flat on Z=0, zero supports, ~35 min). Drop an M5×50/65 hex bolt head into the sliding block T-pocket, press an M5 hex nut into the knurled knob, slide the block into the sandwiched tower, and crank tension to verify zero-bind linear slide & bridged leadscrew strength!',
    meta: {
      boardGroup: 'structural',
      boardNumber: 10,
      boardLabel: 'T2 · P5 Tensioner',
      boardSummary: 'Truncated P5 spine tower + sliding tensioner block + knurled M5 knob + Left Bridge P5 slot strip',
      calibratesDesc: 'Tests the full Primary C-Belt pull-screw tensioner assembly, captive M5 bolt-head trap, and sliding clearance under load.',
      miniAssembly: subParts,
      relatedParts: [
        { id: 'cframe_drive_spine', label: '03 · C-Frame Drive Spine', why: 'Sandwiched M5 leadscrew passage & P5 guideway' },
        { id: 'upper_tensioner_block', label: '04 · Primary Tensioner Block', why: 'Sliding carriage & side M5 hex-head T-pocket' },
        { id: 'tensioner_knob', label: '05 · Primary Tensioner Knob', why: 'Knurled top M5 nut-knob pull action' },
        { id: 'cframe_left_bridge', label: '03b · Left Axle Bridge', why: 'P5 vertical M4 slot & Nyloc nut slide track' }
      ]
    }
  });
}

// =========================================================================
// T3 · Main Drive Shaft, Dual-Bearing Spine Pocket & D-Flat Torque-Lock Kit
// =========================================================================
function buildTestSection3DriveShaft(params, kin) {
  const items = [];
  const subParts = [];
  const bossHalf = Math.max(24.0, kin.bearingPocketR + 12.0);
  const tieOff = bossHalf - 5.5;
  const zMid = bossHalf + 3.0;
  const driveBearingHole = makeCircle2D(0, 0, kin.bearingPocketR, 44);
  const driveCenterBore = makeCircle2D(0, 0, kin.driveCenterBoreR, 44);
  const tieHoles = [
    makeCircle2D(-tieOff, -tieOff, kin.boltHoleR, 20),
    makeCircle2D(+tieOff, +tieOff, kin.boltHoleR, 20)
  ];

  // 1. Right Spine Dual-Bearing Boss Coupon (with 45° self-supporting conical stop matching 03_cframe_drive_spine!)
  {
    const mb = new ManifoldMeshBuilder();
    const outer = makeRoundedRect2D(0, 0, bossHalf * 2, bossHalf * 2, 5.0, 5);
    const bD = kin.bPocketD;
    const thick = kin.spineThick;
    const wOut = kin.wDriveOuterPocket;
    const coneH = Math.min(Math.max(0, wOut - bD - 0.6), Math.max(0.8, kin.bearingPocketR - kin.driveCenterBoreR));
    const wConeStart = wOut - coneH;
    // Note: prints flipped (+X outer pocket UP on Z=0, matching 03_cframe_drive_spine!) so wConeStart -> wOut is 45° cone!
    mb.addTriangulatedZ(outer, [driveBearingHole, ...tieHoles], 0, false);
    mb.addWallLoop(outer, 0, thick, false);
    tieHoles.forEach(h => mb.addWallLoop(h, 0, thick, true));
    mb.addWallLoop(driveBearingHole, 0, bD, true);
    mb.addTriangulatedZ(driveBearingHole, [driveCenterBore], bD, false);
    mb.addWallLoop(driveCenterBore, bD, wConeStart, true);
    if (coneH > 0.15) addLoftWallLoop(mb, driveCenterBore, driveBearingHole, wConeStart, wOut, true);
    else mb.addTriangulatedZ(driveBearingHole, [driveCenterBore], wOut, true);
    mb.addWallLoop(driveBearingHole, wOut, thick, true);
    mb.addTriangulatedZ(outer, [driveBearingHole, ...tieHoles], thick, true);
    mb.rotateY(Math.PI);
    mb.translate(0, 0, thick);
    mb.ensureOutwardWinding();
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't3_spine_dual_boss',
      name: 'Right Spine Dual-Bearing Boss (18 mm, 45° Stop)',
      mesh: mb,
      color: 0x1e3a5f,
      cutawayGroup: true,
      assemblyTransform: { position: [kin.spineOuterX, 0, zMid], rotation: SIDE_PROFILE_NEG },
      explodedOffset: [22, 0, 0],
      printOrientationNote: 'Houses 2× opposing main bearings separated by a 45° self-supporting conical stop (ZERO overhangs!).'
    }));
  }

  // 2. Left Bridge Outboard Bearing Collar Coupon (full-depth snap-fit pocket matching 03b_cframe_left_bridge!)
  {
    const mb = new ManifoldMeshBuilder();
    const outer = makeRoundedRect2D(0, 0, bossHalf * 2, bossHalf * 2, 5.0, 5);
    const wWall = kin.leftBridgeWall;
    const wPlate = kin.leftBridgeThick;
    const wDriveTop = wWall + kin.leftBridgeDrivePocketD;
    const driveBossR = Math.min(bossHalf - 1.2, kin.bearingPocketR + 5.0);
    const driveBossPoly = makeCircle2D(0, 0, driveBossR, 44);
    const dsm = kin.leftBridgeDriveSnapMetrics;
    const wTopFace = Math.max(wPlate, wDriveTop);
    const wSnapStart = wTopFace - dsm.totalH;
    const drivePocketMouth = dsm.active ? makeCircle2D(0, 0, dsm.entryR, 44) : driveBearingHole;
    const driveSnapInner = dsm.active ? makeCircle2D(0, 0, dsm.lipR, 44) : driveBearingHole;

    mb.addTriangulatedZ(outer, [driveCenterBore, ...tieHoles], 0, false);
    mb.addWallLoop(outer, 0, wWall, false);
    mb.addWallLoop(driveCenterBore, 0, wWall, true);
    tieHoles.forEach(h => mb.addWallLoop(h, 0, wWall, true));
    mb.addTriangulatedZ(driveBearingHole, [driveCenterBore], wWall, true);

    mb.addWallLoop(outer, wWall, wPlate, false);
    tieHoles.forEach(h => mb.addWallLoop(h, wWall, wPlate, true));
    mb.addTriangulatedZ(outer, [driveBossPoly, ...tieHoles], wPlate, true);

    if (wDriveTop > wPlate + 0.2) {
      mb.addWallLoop(driveBossPoly, wPlate, wDriveTop, false);
    }
    if (dsm.active && wSnapStart > wWall + 0.4) {
      mb.addWallLoop(driveBearingHole, wWall, wSnapStart, true);
      addLoftWallLoop(mb, driveBearingHole, driveSnapInner, wSnapStart, wSnapStart + dsm.rampH, true);
      mb.addWallLoop(driveSnapInner, wSnapStart + dsm.rampH, wSnapStart + dsm.rampH + dsm.crestH, true);
      addLoftWallLoop(mb, driveSnapInner, drivePocketMouth, wSnapStart + dsm.rampH + dsm.crestH, wTopFace, true);
      mb.addTriangulatedZ(driveBossPoly, [drivePocketMouth], wTopFace, true);
    } else {
      mb.addWallLoop(driveBearingHole, wWall, wTopFace, true);
      mb.addTriangulatedZ(driveBossPoly, [driveBearingHole], wTopFace, true);
    }
    mb.transformInPlace((x, y, z) => [-x, y, z]);
    mb.ensureOutwardWinding();
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't3_left_bridge_collar',
      name: `Left Bridge Outboard Bearing Collar${dsm.active ? ' (Snap-Fit)' : ''}`,
      mesh: mb,
      color: 0x2563eb,
      cutawayGroup: true,
      assemblyTransform: { position: [kin.leftBridgeInnerX, 0, zMid], rotation: SIDE_PROFILE_NEG },
      explodedOffset: [-30, 0, 0],
      printOrientationNote: dsm.active
        ? `Full-depth outboard collar with ${kin.mainBearingSnapLip.toFixed(2)} mm snap-fit retention lip matching 03b_cframe_left_bridge!`
        : 'Supports the 3rd outboard bearing on the -X side of the drive gear (zero shaft cantilever).'
    }));
  }

  // 3. D-Flat Primary Drive Gear (45° top flange) + Clamped Left Spacer + Real M3 Set-Screw D-Bore Locking Collar + Tie-Tubes + Ref Hardware!
  {
    const mb = new ManifoldMeshBuilder();
    const fl = kin.driveFlangeBot;
    const beltSlotW = kin.driveBeltSlotW;
    const pulleyBodyW = kin.drivePulleyBodyW;
    const beltCenterZ = kin.driveBeltCenterZ;
    const hubExtend = Math.max(1.8, (kin.spineInnerX + 0.15) - (pulleyBodyW - beltCenterZ));
    const outerToothR = kin.driveBeltPulleyR - 0.254;
    const flangeMargin = Math.max(1.8, kin.driveBeltFlangeR - outerToothR);
    const hubR = Math.max(kin.shaftSnugR + 1.35, Math.min(params.bearingID * 0.5 + 2.2, params.bearingOD * 0.5 - 1.6, outerToothR - 2.2));
    addToothedPulley(mb, {
      teeth: kin.driveBeltTeeth,
      pitch: kin.primaryBeltPitch,
      toothDepth: params.gt2ToothDepth,
      toothClearance: params.gt2ToothClearance,
      beltWidth: beltSlotW,
      flangeThick: fl,
      topFlangeBevel: kin.driveTopBevel,
      topFlangeRim: kin.driveTopRim,
      flangeMargin,
      boreR: kin.shaftSnugR,
      boreFlatDepth: kin.shaftFlatDepth,
      hubR,
      hubHeight: hubExtend,
      flangeSegs: 60,
      boreSegs: 36
    });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't3_drive_gear',
      name: `D-Flat Primary Drive Gear (${kin.driveBeltTeeth}T GT2, 45° Top Flange)`,
      mesh: mb,
      color: 0x0ea5e9,
      assemblyTransform: { position: [-beltCenterZ, 0, zMid], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [-4, 0, 0],
      animation: { axis: 'z', pivot: [0, 0, beltCenterZ], speedMultiplier: -1.0 },
      printOrientationNote: 'D-flat bore locks motor torque positively onto the main shaft; 45° top flange prints 100% support-free!'
    }));

    const xOutboardBearFace = kin.leftBridgeInnerX - kin.leftBridgeWall;
    const spacerLen = Math.max(1.8, -beltCenterZ - xOutboardBearFace - 0.1);
    const spacerOutR = Math.max(kin.shaftSnugR + 1.05, Math.min(hubR, kin.driveCenterBoreR - 0.35));
    const spMb = new ManifoldMeshBuilder();
    addTube(spMb, 0, 0, 0, spacerLen, spacerOutR, kin.shaftSnugR, 28, 0.25, 0.15);
    spMb.ensureOutwardWinding();
    spMb.shiftToBedOrigin(true);
    items.push(spMb);

    subParts.push(makeKitSubPart({
      id: 't3_left_drive_spacer',
      name: `Left Outboard Bearing Spacer (${spacerLen.toFixed(1)} mm)`,
      mesh: spMb,
      color: 0x38bdf8,
      assemblyTransform: { position: [xOutboardBearFace + 0.05, 0, zMid], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [-18, 0, 0]
    }));

    // Real 7.0 mm M3 Set-Screw D-Bore Locking Collar (exact replica of 08c_drive_shaft_collar_right!)
    const collarW = kin.driveShaftCollarW;
    const boreR = kin.shaftSnugR;
    const flatX = boreR - kin.shaftFlatDepth;
    const m3NutT = 2.9;
    const m3NutHY = 2.95;
    const m3ScrewHW = 1.75;
    const xNut0 = flatX + 1.6;
    const xNut1 = xNut0 + m3NutT;
    const colOutR = Math.max(xNut1 + 2.4, boreR + 6.8, 10.8);
    const zNutFloor = 0.8;
    const zScrewBot = 1.9;
    const zScrewTop = zScrewBot + m3ScrewHW * 2;
    const bossHalfY = Math.max(m3NutHY + 0.8, 3.8);
    const bossX = Math.sqrt(Math.max(1, colOutR * colOutR - bossHalfY * bossHalfY));
    const aBoss = Math.atan2(bossHalfY, bossX);
    const colArcPts = [];
    for (let i = 0; i <= 28; i++) {
      const a = aBoss + (i / 28) * (Math.PI * 2 - 2 * aBoss);
      colArcPts.push({ x: Math.cos(a) * colOutR, y: Math.sin(a) * colOutR });
    }
    const colOuterSolid = ensureCCW2D([...colArcPts, { x: bossX, y: -m3ScrewHW }, { x: bossX, y: +m3ScrewHW }]);
    const dAlpha = Math.acos(Math.max(-0.99, Math.min(0.99, flatX / boreR)));
    const dArcPts = [];
    for (let i = 0; i <= 28; i++) {
      const a = dAlpha + (i / 28) * (Math.PI * 2 - 2 * dAlpha);
      dArcPts.push({ x: Math.cos(a) * boreR, y: Math.sin(a) * boreR });
    }
    const dFlatY = Math.sin(dAlpha) * boreR;
    const useFlatSplits = dFlatY > m3ScrewHW + 0.15;
    const colBoreClosed = ensureCCW2D(useFlatSplits
      ? [...dArcPts, { x: flatX, y: -m3ScrewHW }, { x: flatX, y: +m3ScrewHW }]
      : dArcPts);
    const nutSlotPoly = ensureCCW2D([
      { x: xNut0, y: -m3NutHY }, { x: xNut1, y: -m3NutHY },
      { x: xNut1, y: -m3ScrewHW }, { x: xNut1, y: +m3ScrewHW },
      { x: xNut1, y: +m3NutHY }, { x: xNut0, y: +m3NutHY },
      { x: xNut0, y: +m3ScrewHW }, { x: xNut0, y: -m3ScrewHW }
    ]);
    const colScrewBandPoly = ensureCCW2D([
      ...colArcPts, { x: bossX, y: -m3ScrewHW }, { x: xNut1, y: -m3ScrewHW },
      { x: xNut1, y: -m3NutHY }, { x: xNut0, y: -m3NutHY }, { x: xNut0, y: -m3ScrewHW },
      ...(useFlatSplits ? [{ x: flatX, y: -m3ScrewHW }] : []),
      ...dArcPts.slice().reverse(),
      ...(useFlatSplits ? [{ x: flatX, y: +m3ScrewHW }] : []),
      { x: xNut0, y: +m3ScrewHW }, { x: xNut0, y: +m3NutHY },
      { x: xNut1, y: +m3NutHY }, { x: xNut1, y: +m3ScrewHW }, { x: bossX, y: +m3ScrewHW }
    ]);
    const screwOuterCap = ensureCCW2D([
      { x: xNut1, y: -m3ScrewHW }, { x: bossX, y: -m3ScrewHW },
      { x: bossX, y: +m3ScrewHW }, { x: xNut1, y: +m3ScrewHW }
    ]);
    const screwInnerCap = ensureCCW2D(useFlatSplits
      ? [{ x: flatX, y: -m3ScrewHW }, { x: xNut0, y: -m3ScrewHW }, { x: xNut0, y: +m3ScrewHW }, { x: flatX, y: +m3ScrewHW }]
      : [dArcPts[28], { x: xNut0, y: -m3ScrewHW }, { x: xNut0, y: +m3ScrewHW }, dArcPts[0]]);
    const colMb = new ManifoldMeshBuilder();
    colMb.addTriangulatedZ(colOuterSolid, [colBoreClosed], 0, false);
    colMb.addWallLoop(colOuterSolid, 0, zNutFloor, false);
    colMb.addWallLoop(colBoreClosed, 0, zNutFloor, true);
    colMb.addTriangulatedZ(nutSlotPoly, [], zNutFloor, true);
    colMb.addWallLoop(colOuterSolid, zNutFloor, zScrewBot, false);
    colMb.addWallLoop(colBoreClosed, zNutFloor, zScrewBot, true);
    colMb.addWallLoop(nutSlotPoly, zNutFloor, zScrewBot, true);
    colMb.addTriangulatedZ(screwOuterCap, [], zScrewBot, true);
    colMb.addTriangulatedZ(screwInnerCap, [], zScrewBot, true);
    colMb.addWallLoop(colScrewBandPoly, zScrewBot, zScrewTop, false);
    colMb.addTriangulatedZ(screwOuterCap, [], zScrewTop, false);
    colMb.addTriangulatedZ(screwInnerCap, [], zScrewTop, false);
    colMb.addWallLoop(colOuterSolid, zScrewTop, collarW, false);
    colMb.addWallLoop(colBoreClosed, zScrewTop, collarW, true);
    colMb.addWallLoop(nutSlotPoly, zScrewTop, collarW, true);
    colMb.addTriangulatedZ(colOuterSolid, [colBoreClosed, nutSlotPoly], collarW, true);
    colMb.ensureOutwardWinding();
    colMb.shiftToBedOrigin(false);
    items.push(colMb);

    subParts.push(makeKitSubPart({
      id: 't3_dflat_collar',
      name: 'M3 Set-Screw D-Bore Locking Collar (7.0 mm)',
      mesh: colMb,
      color: 0xf59e0b,
      assemblyTransform: { position: [kin.spineOuterX + 1.0, 0, zMid], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [52, 0, 0],
      animation: { axis: 'z', pivot: [0, 0, collarW * 0.5], speedMultiplier: -1.0 },
      printOrientationNote: 'Exact replica of 08c_drive_shaft_collar_right: drop an M3 hex nut into the top slot and lock onto the D-flat with an M3×8 screw!'
    }));

    const spanGap = kin.spineInnerX - kin.leftBridgeInnerX;
    const tieCoords = [[-tieOff, -tieOff], [+tieOff, +tieOff]];
    tieCoords.forEach(([ty, tz], k) => {
      const tmb = new ManifoldMeshBuilder();
      addTube(tmb, 0, 0, 0, spanGap, 4.6, kin.boltHoleR, 22, 0.25, 0.2);
      tmb.ensureOutwardWinding();
      tmb.shiftToBedOrigin(true);
      items.push(tmb);

      subParts.push(makeKitSubPart({
        id: `t3_tie_tube_${k + 1}`,
        name: `Corner Span Tie-Tube #${k + 1}`,
        mesh: tmb,
        color: 0x06b6d4,
        assemblyTransform: { position: [kin.leftBridgeInnerX, ty, zMid + tz], rotation: [0, Math.PI * 0.5, 0] },
        explodedOffset: [0, ty * 0.4, tz * 0.4]
      }));
    });

    // Reference Hardware: 3× Main Bearings + D-Flat Main Drive Shaft!
    const brgMesh = makeRefBearingMesh(params.bearingOD, params.bearingID, params.bearingWidth);
    subParts.push(makeKitSubPart({
      id: 't3_ref_bearing_outboard',
      name: `Ref Outboard Bearing (${params.bearingName})`,
      mesh: brgMesh,
      printable: false,
      color: 0xcbd5e1,
      assemblyTransform: { position: [xOutboardBearFace - params.bearingWidth, 0, zMid], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [-46, 0, 0]
    }));
    subParts.push(makeKitSubPart({
      id: 't3_ref_bearing_spine_in',
      name: `Ref Spine Inner Bearing (${params.bearingName})`,
      mesh: brgMesh,
      printable: false,
      color: 0xcbd5e1,
      assemblyTransform: { position: [kin.spineInnerX + 0.1, 0, zMid], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [10, 0, 0]
    }));
    subParts.push(makeKitSubPart({
      id: 't3_ref_bearing_spine_out',
      name: `Ref Spine Outer Bearing (${params.bearingName})`,
      mesh: brgMesh,
      printable: false,
      color: 0xcbd5e1,
      assemblyTransform: { position: [kin.spineOuterX - params.bearingWidth - 0.1, 0, zMid], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [38, 0, 0]
    }));

    const shaftStartX = kin.leftBridgeDriveOuterX - 2.0;
    const shaftEndX = kin.spineOuterX + kin.driveShaftCollarW + 3.0;
    subParts.push(makeKitSubPart({
      id: 't3_ref_dflat_shaft',
      name: `Ref Ø${params.bearingID} mm D-Flat Stainless Drive Shaft`,
      mesh: makeRefDFlatShaftMesh(params.bearingID, shaftEndX - shaftStartX, kin.shaftFlatDepth),
      printable: false,
      color: 0xe2e8f0,
      assemblyTransform: { position: [shaftStartX, 0, zMid], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [64, 0, 0],
      animation: { axis: 'z', pivot: [0, 0, 0], speedMultiplier: -1.0 }
    }));
  }

  const plateMb = packTestKitPlate(items, 6.0, 145.0);

  return createPart({
    id: 'test_section_drive_shaft_dflat',
    name: `Test T3: 3-Bearing Drive Shaft & D-Flat Torque-Lock Kit (${params.bearingName})`,
    category: 'test-sections',
    filename: 'test_03_drive_shaft_dflat_kit.stl',
    mesh: plateMb,
    printable: true,
    qty: 1,
    color: 0x06b6d4,
    roughness: 0.38,
    metalness: 0.14,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: `Structural test kit (flat on Z=0, zero supports, ~35 min). Press 3× ${params.bearingName} bearings into the Spine & Bridge boss coupons, tie them with 2× M4×30 bolts + span tubes, slide your D-flat Ø${params.bearingID} mm shaft through the gear & collar, and torque-test the D-flat lock & axial stack!`,
    meta: {
      boardGroup: 'structural',
      boardNumber: 11,
      boardLabel: 'T3 · Drive/D-Flat',
      boardSummary: `Dual-bearing spine boss + outboard bridge collar + ${kin.driveBeltTeeth}T D-flat drive gear + spacer & collar`,
      calibratesDesc: 'Proves 3-bearing main drive shaft concentricity, bearing pocket seating, and high-torque D-flat hub engagement.',
      miniAssembly: subParts,
      relatedParts: [
        { id: 'cframe_drive_spine', label: '03 · C-Frame Drive Spine', why: 'Dual back-to-back main drive bearing pockets' },
        { id: 'cframe_left_bridge', label: '03b · Left Axle Bridge', why: 'Raised outboard drive bearing support collar' },
        { id: 'primary_belt_drive_pulley', label: '07 · Primary Drive Pulley', why: 'D-flat shaft torque lock & integral +X hub' },
        { id: 'drive_shaft_collar', label: '08c · Drive Shaft Collar', why: 'D-flat axial retention collar fit' }
      ]
    }
  });
}

// =========================================================================
// T4 · Rear 775 Motor Bulkhead & Secondary GT2 Push-Down Tensioner Test Kit
// =========================================================================
function buildTestSection4MotorAndGt2(params, kin) {
  const items = [];
  const subParts = [];
  const gt = kin.gt2Tensioner;
  const tol = params.slidingClearance;
  const thick = kin.spineThick;
  const w0 = kin.wCore0;
  const w1 = kin.wCore1;
  const zFlangeStart = kin.zFlangeStart;
  const leadHW = 2.85;
  const nutHW = 4.25;
  const tensionTravel = gt.motorSlotTravel;

  const gtRelY = gt.y - kin.motorY;
  const testGtTravel = Math.min(14.0, gt.maxTravelMm);
  const gtZMin = -gt.blockBotH - 0.5;
  const gtZMax = testGtTravel + gt.blockTopH + 0.5;
  const gtNutBot = gtZMax + 2.8;
  const gtNutTop = gtNutBot + 4.6;
  const zTop = Math.max(gtNutTop + 4.2, params.motorOD * 0.5 + 8.5);
  const zBot = Math.min(gtZMin - 6.5, -(params.motorOD * 0.5 + 8.5));
  const zMid = -zBot + 3.0;
  const zGtBlock = zMid + testGtTravel * 0.4;

  // 1. Compact Motor Bulkhead + GT2 Tensioner Spine Section
  {
    const xLeft = gtRelY - gt.slotW * 0.5 - 8.5;
    const xRight = tensionTravel + params.motorOD * 0.5 + 8.0;

    const makeBulkheadPoly = (withLead) => {
      const pts = [
        { x: xLeft + 3.0, y: zBot }, { x: xRight - 3.0, y: zBot },
        { x: xRight, y: zBot + 3.0 }, { x: xRight, y: zTop - 3.0 },
        { x: xRight - 3.0, y: zTop }
      ];
      if (withLead) {
        pts.push(
          { x: gtRelY + leadHW, y: zTop }, { x: gtRelY + leadHW, y: gtNutTop },
          { x: gtRelY + nutHW, y: gtNutTop }, { x: gtRelY + nutHW, y: gtNutBot },
          { x: gtRelY + leadHW, y: gtNutBot }, { x: gtRelY + leadHW, y: gtZMax },
          { x: gtRelY + gt.slotW * 0.5, y: gtZMax }, { x: gtRelY + gt.slotW * 0.5, y: gtZMin },
          { x: gtRelY - gt.slotW * 0.5, y: gtZMin }, { x: gtRelY - gt.slotW * 0.5, y: gtZMax },
          { x: gtRelY - leadHW, y: gtZMax }, { x: gtRelY - leadHW, y: gtNutBot },
          { x: gtRelY - nutHW, y: gtNutBot }, { x: gtRelY - nutHW, y: gtNutTop },
          { x: gtRelY - leadHW, y: gtNutTop }, { x: gtRelY - leadHW, y: zTop }
        );
      } else {
        pts.push({ x: gtRelY + leadHW, y: zTop }, { x: gtRelY - leadHW, y: zTop });
      }
      pts.push(
        { x: xLeft + 3.0, y: zTop }, { x: xLeft, y: zTop - 3.0 }, { x: xLeft, y: zBot + 3.0 }
      );
      return ensureCCW2D(pts);
    };

    const outerPoly = makeBulkheadPoly(false);
    const midPoly = makeBulkheadPoly(true);
    const gtSlotRect = ensureCCW2D([
      { x: gtRelY - gt.slotW * 0.5, y: gtZMin }, { x: gtRelY + gt.slotW * 0.5, y: gtZMin },
      { x: gtRelY + gt.slotW * 0.5, y: gtZMax }, { x: gtRelY + leadHW, y: gtZMax },
      { x: gtRelY - leadHW, y: gtZMax }, { x: gtRelY - gt.slotW * 0.5, y: gtZMax }
    ]);
    const gtNutWin = ensureCCW2D([
      { x: gtRelY - nutHW, y: gtNutBot }, { x: gtRelY - leadHW, y: gtNutBot },
      { x: gtRelY + leadHW, y: gtNutBot }, { x: gtRelY + nutHW, y: gtNutBot },
      { x: gtRelY + nutHW, y: gtNutTop }, { x: gtRelY + leadHW, y: gtNutTop },
      { x: gtRelY - leadHW, y: gtNutTop }, { x: gtRelY - nutHW, y: gtNutTop }
    ]);
    const leadUpper = ensureCCW2D([
      { x: gtRelY - leadHW, y: gtNutTop }, { x: gtRelY + leadHW, y: gtNutTop },
      { x: gtRelY + leadHW, y: zTop }, { x: gtRelY - leadHW, y: zTop }
    ]);
    const leadLower = ensureCCW2D([
      { x: gtRelY - leadHW, y: gtZMax }, { x: gtRelY + leadHW, y: gtZMax },
      { x: gtRelY + leadHW, y: gtNutBot }, { x: gtRelY - leadHW, y: gtNutBot }
    ]);
    const nutAndLead = ensureCCW2D([
      { x: gtRelY - leadHW, y: gtZMax }, { x: gtRelY + leadHW, y: gtZMax },
      { x: gtRelY + leadHW, y: gtNutBot }, { x: gtRelY + nutHW, y: gtNutBot },
      { x: gtRelY + nutHW, y: gtNutTop }, { x: gtRelY + leadHW, y: gtNutTop },
      { x: gtRelY + leadHW, y: zTop }, { x: gtRelY - leadHW, y: zTop },
      { x: gtRelY - leadHW, y: gtNutTop }, { x: gtRelY - nutHW, y: gtNutTop },
      { x: gtRelY - nutHW, y: gtNutBot }, { x: gtRelY - leadHW, y: gtNutBot }
    ]);

    const motorBodyRecess = makeSlot2D(-tensionTravel, 0, +tensionTravel, 0, params.motorOD + 2.4, 16);
    const pilotSlot = makeSlot2D(-tensionTravel, 0, +tensionTravel, 0, params.motorBossOD + 0.8, 12);
    const mBoltR = params.motorMountBolt * 0.5 + params.boltClearance;
    const pitchHalf = params.motorMountPitch * 0.5;
    const motorSlotTop = makeSlot2D(-tensionTravel, +pitchHalf, +tensionTravel, +pitchHalf, mBoltR * 2, 8);
    const motorSlotBot = makeSlot2D(-tensionTravel, -pitchHalf, +tensionTravel, -pitchHalf, mBoltR * 2, 8);

    const mb = new ManifoldMeshBuilder();
    mb.addTriangulatedZ(outerPoly, [motorBodyRecess, gtSlotRect, gtNutWin], 0, false);
    mb.addWallLoop(outerPoly, 0, w0, false);
    mb.addWallLoop(motorBodyRecess, 0, w0, true);
    mb.addWallLoop(gtSlotRect, 0, w0, true);
    mb.addWallLoop(gtNutWin, 0, w0, true);

    mb.addTriangulatedZ(leadUpper, [], w0, true);
    mb.addTriangulatedZ(leadLower, [], w0, true);
    mb.addWallLoop(midPoly, w0, w1, false);
    mb.addWallLoop(motorBodyRecess, w0, w1, true);

    // Keep gtNutWin open to zFlangeStart so an M5 hex nut centers cleanly on leadCenterW!
    mb.addTriangulatedZ(leadUpper, [], w1, false);
    mb.addTriangulatedZ(leadLower, [], w1, false);
    mb.addWallLoop(outerPoly, w1, zFlangeStart, false);
    mb.addWallLoop(motorBodyRecess, w1, zFlangeStart, true);
    mb.addWallLoop(gtSlotRect, w1, zFlangeStart, true);
    mb.addWallLoop(gtNutWin, w1, zFlangeStart, true);

    mb.addTriangulatedZ(motorBodyRecess, [pilotSlot, motorSlotTop, motorSlotBot], zFlangeStart, false);
    mb.addTriangulatedZ(gtNutWin, [], zFlangeStart, false);
    mb.addWallLoop(outerPoly, zFlangeStart, thick, false);
    mb.addWallLoop(pilotSlot, zFlangeStart, thick, true);
    mb.addWallLoop(motorSlotTop, zFlangeStart, thick, true);
    mb.addWallLoop(motorSlotBot, zFlangeStart, thick, true);
    mb.addWallLoop(gtSlotRect, zFlangeStart, thick, true);
    mb.addTriangulatedZ(outerPoly, [pilotSlot, motorSlotTop, motorSlotBot, gtSlotRect], thick, true);

    mb.rotateY(Math.PI);
    mb.translate(0, 0, thick);
    mb.ensureOutwardWinding();
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't4_motor_bulkhead',
      name: 'Rear Motor Bulkhead & GT2 Tensioner Spine Section',
      mesh: mb,
      color: 0x1e3a5f,
      cutawayGroup: true,
      assemblyTransform: { position: [kin.spineOuterX, 0, zMid], rotation: SIDE_PROFILE_NEG },
      explodedOffset: [0, 0, 0],
      printOrientationNote: 'Toggle X-Ray to inspect the 4.5 mm motor flange step, captive M5 nut pocket, and GT2 slide channel.'
    }));
  }

  // 2. GT2 Sliding Tensioner Block (12a — slim 2.0 mm -X flange, flush 3.2 mm M4 hex pocket, & top 0.8 mm M5 thrust dimple!)
  {
    const mb = new ManifoldMeshBuilder();
    const hw = (gt.slotW - 2 * tol) * 0.5;
    const hh = (gt.blockBotH + gt.blockTopH) * 0.5;
    const flangeT = gt.flangeT;
    const hexD = 3.2;
    const totalW = flangeT + kin.spineThick + 0.35;
    const flangePoly = makeRoundedRect2D(0, 0, (hw + gt.flangePadY) * 2, (gt.blockBotH + gt.blockTopH + 4.0), 1.8, 4);
    const wLeadLocal = kin.leadCenterX - (kin.spineInnerX - flangeT);
    const wSeat0 = Math.max(hexD + 0.8, wLeadLocal - 3.0);
    const wSeat1 = Math.min(totalW - 0.8, wLeadLocal + 3.0);
    const seatTopHW = Math.min(hw - 1.8, 3.2);
    const seatBotHW = Math.max(1.8, seatTopHW - 0.8);
    const bodyPoly = ensureCCW2D([
      { x: -hw + 1.0, y: -hh }, { x: +hw - 1.0, y: -hh }, { x: +hw, y: -hh + 1.0 },
      { x: +hw, y: +hh - 1.0 }, { x: +hw - 1.0, y: +hh },
      { x: +seatTopHW, y: +hh }, { x: -seatTopHW, y: +hh },
      { x: -hw + 1.0, y: +hh }, { x: -hw, y: +hh - 1.0 }, { x: -hw, y: -hh + 1.0 }
    ]);
    const bodyDimpled = ensureCCW2D([
      { x: -hw + 1.0, y: -hh }, { x: +hw - 1.0, y: -hh }, { x: +hw, y: -hh + 1.0 },
      { x: +hw, y: +hh - 1.0 }, { x: +hw - 1.0, y: +hh },
      { x: +seatTopHW, y: +hh }, { x: +seatBotHW, y: +hh - 0.8 },
      { x: -seatBotHW, y: +hh - 0.8 }, { x: -seatTopHW, y: +hh },
      { x: -hw + 1.0, y: +hh }, { x: -hw, y: +hh - 1.0 }, { x: -hw, y: -hh + 1.0 }
    ]);
    const dimpleCap = ensureCCW2D([
      { x: -seatBotHW, y: +hh - 0.8 }, { x: +seatBotHW, y: +hh - 0.8 },
      { x: +seatTopHW, y: +hh }, { x: -seatTopHW, y: +hh }
    ]);
    const hexH = makeHex2D(0, 0, kin.m4HexAF);
    const bore = makeCircle2D(0, 0, kin.m4HoleR, 24);
    mb.addTriangulatedZ(flangePoly, [hexH], 0, false);
    mb.addWallLoop(flangePoly, 0, flangeT, false);
    mb.addWallLoop(hexH, 0, flangeT, true);
    mb.addTriangulatedZ(flangePoly, [bodyPoly], flangeT, true);
    mb.addWallLoop(bodyPoly, flangeT, hexD, false);
    mb.addWallLoop(hexH, flangeT, hexD, true);
    mb.addTriangulatedZ(hexH, [bore], hexD, false);
    mb.addWallLoop(bodyPoly, hexD, wSeat0, false);
    mb.addWallLoop(bore, hexD, wSeat0, true);
    mb.addTriangulatedZ(dimpleCap, [], wSeat0, true);
    mb.addWallLoop(bodyDimpled, wSeat0, wSeat1, false);
    mb.addWallLoop(bore, wSeat0, wSeat1, true);
    mb.addTriangulatedZ(dimpleCap, [], wSeat1, false);
    mb.addWallLoop(bodyPoly, wSeat1, totalW, false);
    mb.addWallLoop(bore, wSeat1, totalW, true);
    mb.addTriangulatedZ(bodyPoly, [bore], totalW, true);
    mb.ensureOutwardWinding();
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't4_gt2_block',
      name: 'GT2 Sliding Tensioner Block (w/ M5 Thrust Dimple)',
      mesh: mb,
      color: 0x0ea5e9,
      assemblyTransform: { position: [kin.spineInnerX - flangeT, gtRelY, zGtBlock], rotation: SIDE_PROFILE_POS },
      explodedOffset: [-28, 0, 0]
    }));
  }

  // 3. GT2 Knurled M5 Tensioner Knob (12b)
  {
    const knobH = 9.0;
    const stemH = 3.0;
    const mb = new ManifoldMeshBuilder();
    addKnurledKnob(mb, {
      outerR: 11.5,
      fluteDepth: 1.3,
      flutes: 14,
      height: knobH,
      stemR: 5.8,
      stemHeight: stemH,
      boreR: 2.75,
      hexAF: 8.35,
      hexDepth: 4.2
    });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't4_gt2_knob',
      name: 'Knurled M5 GT2 Tensioner Knob',
      mesh: mb,
      color: 0xf59e0b,
      assemblyTransform: { position: [kin.leadCenterX, gtRelY, zMid + zTop + knobH + stemH + 4.0], rotation: [Math.PI, 0, 0] },
      explodedOffset: [0, 0, 28],
      animation: { axis: 'z', pivot: [0, 0, 0], speedMultiplier: 1.2 }
    }));
  }

  // 4. GT2 624ZZ Backside Idler Roller (12c, 45° top flange) + Stepped Retainer Spacer (12d) + Ref Hardware!
  {
    const imb = new ManifoldMeshBuilder();
    addGroovedPulley(imb, {
      outerR: gt.idlerFlangeR,
      grooveR: gt.idlerR,
      width: gt.idlerW,
      bottomFlangeThick: gt.idlerFlangeBot,
      topFlangeBevel: gt.idlerTopBevel,
      topFlangeRim: gt.idlerTopRim,
      flatChamfer: 0.15,
      grooveType: 'flat',
      boreR: 4.1,
      bearingPocketR: gt.bearingPocketR,
      bearingPocketDepth: gt.pocketDepth,
      bearingSnapLip: kin.miniBearingSnapLip,
      doubleBearingPocket: false,
      lipChamfer: 0.35,
      segments: 44
    });
    imb.ensureOutwardWinding();
    imb.shiftToBedOrigin(true);
    items.push(imb);

    subParts.push(makeKitSubPart({
      id: 't4_gt2_idler',
      name: `GT2 Backside Idler Roller (624ZZ${kin.miniBearingSnapLip > 0.01 ? ', Snap-Fit' : ''})`,
      mesh: imb,
      color: 0x06b6d4,
      assemblyTransform: { position: [kin.beltPlaneX + gt.idlerBeltCenterZ, gtRelY, zGtBlock], rotation: [0, -Math.PI * 0.5, 0] },
      explodedOffset: [42, 0, 0],
      animation: { axis: 'z', pivot: [0, 0, gt.idlerBeltCenterZ], speedMultiplier: -2.0 }
    }));

    const smb = new ManifoldMeshBuilder();
    const xStart = kin.spineOuterX + 0.35;
    const xEnd = gt.bearingStartX - 0.02;
    const spacerLen = Math.max(1.6, xEnd - xStart);
    const flangeH = Math.min(1.6, spacerLen * 0.52, Math.max(0.8, gt.idlerLeftFaceX - xStart - 0.25));
    const rFlange = gt.slotW * 0.5 + 2.0;
    const rHub = 3.5;
    const rBore = kin.m4HoleR;
    addRevolveProfile(smb, [
      { r: rBore, z: 0 }, { r: rFlange - 0.25, z: 0 }, { r: rFlange, z: 0.25 },
      { r: rFlange, z: flangeH - 0.2 }, { r: rFlange - 0.2, z: flangeH },
      { r: rHub, z: flangeH }, { r: rHub, z: spacerLen - 0.2 },
      { r: rHub - 0.2, z: spacerLen }, { r: rBore, z: spacerLen }
    ], { segments: 32, closedLoop: true });
    smb.ensureOutwardWinding();
    smb.shiftToBedOrigin(true);
    items.push(smb);

    subParts.push(makeKitSubPart({
      id: 't4_gt2_spacer',
      name: 'GT2 Retainer Flange & 624ZZ Spacer',
      mesh: smb,
      color: 0x38bdf8,
      assemblyTransform: { position: [xStart, gtRelY, zGtBlock], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [20, 0, 0]
    }));

    // Reference Hardware: 775 DC Motor + 20T Aluminum GT2 Pulley + 624ZZ Bearing + Captive M5 Nut & Bolt!
    const motorMb = new ManifoldMeshBuilder();
    addCylinder(motorMb, 0, 0, -params.motorLength, 0, params.motorOD * 0.5, 36, 1.5, 1.0);
    addCylinder(motorMb, 0, 0, 0, 4.5, params.motorBossOD * 0.5, 24, 0, 0.4);
    addCylinder(motorMb, 0, 0, 4.5, 4.5 + params.motorShaftLength, params.motorShaftOD * 0.5, 18, 0, 0.3);
    motorMb.ensureOutwardWinding();
    subParts.push(makeKitSubPart({
      id: 't4_ref_motor',
      name: `Ref ${params.motorName} Motor`,
      mesh: motorMb,
      printable: false,
      color: 0x94a3b8,
      assemblyTransform: { position: [kin.motorMountFaceX, 0, zMid], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [-34, 0, 0]
    }));

    const pinMb = new ManifoldMeshBuilder();
    const pinSlotW = params.beltWidth + 1.0;
    const pinFl = 1.4;
    addToothedPulley(pinMb, {
      teeth: params.motorPulleyTeeth,
      pitch: 2.0,
      toothDepth: 0.72,
      beltWidth: pinSlotW,
      flangeThick: pinFl,
      flangeMargin: 1.8,
      boreR: params.motorShaftOD * 0.5,
      hubR: Math.max(params.motorShaftOD * 0.5 + 3.0, 6.2),
      hubHeight: 4.5,
      flangeSegs: 36,
      boreSegs: 20
    });
    pinMb.ensureOutwardWinding();
    pinMb.shiftToBedOrigin(true);
    const pinCenterZ = pinFl + pinSlotW * 0.5;
    const flipInboard = Boolean(kin.motorPulleyHubInboard);
    subParts.push(makeKitSubPart({
      id: 't4_ref_motor_pulley',
      name: `Ref ${params.motorPulleyTeeth}T Aluminum GT2 Motor Pulley${flipInboard ? ' (Hub Inboard)' : ''}`,
      mesh: pinMb,
      printable: false,
      color: 0xe2e8f0,
      assemblyTransform: flipInboard
        ? { position: [kin.beltPlaneX + pinCenterZ, 0, zMid], rotation: [0, -Math.PI * 0.5, 0] }
        : { position: [kin.beltPlaneX - pinCenterZ, 0, zMid], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [32, 0, 0],
      animation: { axis: 'z', pivot: [0, 0, pinCenterZ], speedMultiplier: flipInboard ? +2.6 : -2.6 }
    }));

    subParts.push(makeKitSubPart({
      id: 't4_ref_624',
      name: 'Ref 624ZZ GT2 Idler Bearing',
      mesh: makeRefBearingMesh(13.0, 4.0, 5.0),
      printable: false,
      color: 0xcbd5e1,
      assemblyTransform: { position: [gt.bearingStartX, gtRelY, zGtBlock], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [32, 0, 0]
    }));

    subParts.push(makeKitSubPart({
      id: 't4_ref_m5_nut',
      name: 'Ref Captive M5 Hex Nut (in Spine Window)',
      mesh: makeRefHexNutMesh(5.0, 8.0, 4.0),
      printable: false,
      color: 0x64748b,
      assemblyTransform: { position: [kin.leadCenterX, gtRelY, zMid + gtNutBot + 0.3], rotation: [0, 0, 0] },
      explodedOffset: [-22, 0, 0]
    }));

    const gtLeadLen = Math.max(25, Math.ceil(((zMid + zTop + 12.0) - (zGtBlock + gt.blockTopH)) / 5) * 5);
    subParts.push(makeKitSubPart({
      id: 't4_ref_m5_push_bolt',
      name: `Ref M5×${gtLeadLen} Push-Down Tensioner Bolt`,
      mesh: makeRefHexBoltMesh(5.0, gtLeadLen, 8.0, 3.5),
      printable: false,
      color: 0xcbd5e1,
      assemblyTransform: { position: [kin.leadCenterX, gtRelY, zMid + zTop + 12.0], rotation: [Math.PI, 0, 0] },
      explodedOffset: [0, 0, 42]
    }));
  }

  const plateMb = packTestKitPlate(items, 6.0, 148.0);

  return createPart({
    id: 'test_section_motor_gt2',
    name: `Test T4: ${params.motorName} Bulkhead & GT2 Tensioner Kit`,
    category: 'test-sections',
    filename: 'test_04_motor_gt2_tensioner_kit.stl',
    mesh: plateMb,
    printable: true,
    qty: 1,
    color: 0x8b5cf6,
    roughness: 0.38,
    metalness: 0.14,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: `Structural test kit (flat on Z=0, zero supports, ~40 min). Bolt your ${params.motorName} motor + ${params.motorPulleyTeeth}T pulley into the 4.5 mm recessed flange, drop an M5 hex nut into the open GT2 window, assemble the sliding GT2 tensioner + 624ZZ roller, and confirm motor shaft alignment & belt tensioner clearance!`,
    meta: {
      boardGroup: 'structural',
      boardNumber: 12,
      boardLabel: 'T4 · Motor/GT2',
      boardSummary: `${params.motorName} bulkhead flange (±${tensionTravel} mm slots) + GT2 captive-nut slot + block, knob, 624ZZ roller & spacer`,
      calibratesDesc: 'Verifies motor recess clearance, shaft reach to beltPlaneX, and smooth top-knob GT2 backside tensioner action.',
      miniAssembly: subParts,
      relatedParts: [
        { id: 'cframe_drive_spine', label: '03 · C-Frame Drive Spine', why: 'Motor pocket, 4.5 mm flange & GT2 captive M5 nut bridge' },
        { id: 'gt2_tensioner_block', label: '12a · GT2 Tensioner Block', why: 'Sliding fit & M4 idler axle capture' },
        { id: 'gt2_tensioner_knob', label: '12b · GT2 Tensioner Knob', why: 'M5 push-down tensioning action' },
        { id: 'gt2_tensioner_idler', label: '12c · GT2 Tensioner Idler', why: '624ZZ belt roller & stepped spacer alignment' }
      ]
    }
  });
}

// =========================================================================
// T5 · Blade Guidance Stack: Radially Aligned Pinch Bridge, 45° Throat Insert & Blade Arc Kit
// =========================================================================
function buildTestSection5BladeGuides(params, kin) {
  const items = [];
  const subParts = [];
  const tol = params.slidingClearance;
  const pl = kin.pinchLow;
  const ti = kin.throatInsert;

  const innerSpanHalf = Math.max(24.0, kin.pinchAxisX + kin.pinchBearingR + 6.5);
  const wallW = Math.max(4.5, kin.wallT || params.wallThickness || 4.0);
  const outerSpanHalf = innerSpanHalf + wallW;
  const standH = Math.ceil((kin.tableBottomZ - pl.bottomZ) + 4.5);
  const dzShift = standH - kin.tableBottomZ;
  const dyShift = -0.5 * (pl.frontYAtTop + pl.backYAtSaddle);
  const tolY = tol / pl.cos;
  const yNMinBot = pl.frontYAtSaddle - tolY + dyShift;
  const yNMaxBot = pl.backYAtSaddle + tolY + dyShift;
  const yNMinTop = pl.frontYAtTop - tolY + dyShift;
  const yNMaxTop = pl.backYAtTop + tolY + dyShift;
  const yDeckCenter = kin.frontCutY + dyShift;

  // 1. Mini Worktable Deck Slice with EXACT 45° Beveled Top-Drop Throat Pocket!
  {
    const tH = kin.tableThickness;
    const zBevelBot = tH - ti.bevelH;
    const deckHW = Math.max(24.0, ti.outerHW + 10.0);
    const ySpan = (ti.yMax - ti.yMin);
    const inY0 = -ySpan * 0.5;
    const inY1 = +ySpan * 0.5;
    const outY0 = inY0 - ti.brimPadY;
    const outY1 = inY1 + ti.brimPadY;
    const deckY0 = outY0 - 8.0;
    const deckY1 = outY1 + 10.0;
    const slotHW = kin.tableSlotHalfW;
    const inHW = ti.innerHW;
    const outHW = ti.outerHW;
    const c = 3.0;

    const lowerOuter = ensureCCW2D([
      { x: -deckHW + c, y: deckY0 }, { x: deckHW - c, y: deckY0 },
      { x: deckHW, y: deckY0 + c }, { x: deckHW, y: deckY1 - c },
      { x: deckHW - c, y: deckY1 }, { x: slotHW + 1.5, y: deckY1 },
      { x: slotHW, y: deckY1 - 2.0 }, { x: slotHW, y: inY1 },
      { x: inHW, y: inY1 }, { x: inHW, y: inY0 },
      { x: -inHW, y: inY0 }, { x: -inHW, y: inY1 },
      { x: -slotHW, y: inY1 }, { x: -slotHW, y: deckY1 - 2.0 },
      { x: -slotHW - 1.5, y: deckY1 }, { x: -deckHW + c, y: deckY1 },
      { x: -deckHW, y: deckY1 - c }, { x: -deckHW, y: deckY0 + c }
    ]);
    const topOuter = ensureCCW2D([
      { x: -deckHW + c, y: deckY0 }, { x: deckHW - c, y: deckY0 },
      { x: deckHW, y: deckY0 + c }, { x: deckHW, y: deckY1 - c },
      { x: deckHW - c, y: deckY1 }, { x: slotHW + 1.5, y: deckY1 },
      { x: slotHW, y: deckY1 - 2.0 }, { x: slotHW, y: outY1 },
      { x: outHW, y: outY1 }, { x: outHW, y: outY0 },
      { x: -outHW, y: outY0 }, { x: -outHW, y: outY1 },
      { x: -slotHW, y: outY1 }, { x: -slotHW, y: deckY1 - 2.0 },
      { x: -slotHW - 1.5, y: deckY1 }, { x: -deckHW + c, y: deckY1 },
      { x: -deckHW, y: deckY1 - c }, { x: -deckHW, y: deckY0 + c }
    ]);

    const mb = new ManifoldMeshBuilder();
    mb.addTriangulatedZ(lowerOuter, [], 0, false);
    mb.addWallLoop(lowerOuter, 0, zBevelBot, false);
    addLoftWallLoop(mb, lowerOuter, topOuter, zBevelBot, tH, false);
    mb.addTriangulatedZ(topOuter, [], tH, true);
    mb.rotateY(Math.PI);
    mb.translate(0, 0, tH);
    mb.ensureOutwardWinding();
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't5_mini_worktable_deck',
      name: 'Mini Beveled Worktable Deck Slice',
      mesh: mb,
      color: 0x64748b,
      cutawayGroup: true,
      assemblyTransform: { position: [0, yDeckCenter, standH + tH], rotation: [0, Math.PI, 0] },
      explodedOffset: [0, 0, 38],
      printOrientationNote: 'Mirrors 02_removable_worktable 45° beveled throat pocket.'
    }));
  }

  // 2. Exact 45° Top-Drop Zero-Clearance Throat Insert
  {
    const mb = new ManifoldMeshBuilder();
    const kHW = ti.kerfHW;
    const zBevel = ti.bevelH;
    const zEnd = kin.tableThickness - 0.15;
    const ySpan = ti.yMax - ti.yMin;
    const y0Low = -ySpan * 0.5 + tol;
    const y1Low = +ySpan * 0.5 - tol;
    const y0Top = y0Low - ti.brimPadY;
    const y1Top = y1Low + ti.brimPadY;
    const xLow = ti.innerHW - tol;
    const xTop = ti.outerHW - tol;
    const ySlotEnd = -3.6;

    const topPoly = ensureCCW2D([
      { x: -xTop, y: y0Top }, { x: xTop, y: y0Top },
      { x: xTop, y: y1Top }, { x: kHW, y: y1Top },
      { x: kHW, y: ySlotEnd }, { x: -kHW, y: ySlotEnd },
      { x: -kHW, y: y1Top }, { x: -xTop, y: y1Top }
    ]);
    const lowerPoly = ensureCCW2D([
      { x: -xLow, y: y0Low }, { x: xLow, y: y0Low },
      { x: xLow, y: y1Low }, { x: kHW, y: y1Low },
      { x: kHW, y: ySlotEnd }, { x: -kHW, y: ySlotEnd },
      { x: -kHW, y: y1Low }, { x: -xLow, y: y1Low }
    ]);
    mb.addTriangulatedZ(topPoly, [], 0, false);
    addLoftWallLoop(mb, topPoly, lowerPoly, 0, zBevel, false);
    mb.addWallLoop(lowerPoly, zBevel, zEnd, false);
    mb.addTriangulatedZ(lowerPoly, [], zEnd, true);
    mb.ensureOutwardWinding();
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't5_throat_insert',
      name: `45° Top-Drop Throat Insert (${(kHW * 2).toFixed(1)} mm kerf)`,
      mesh: mb,
      color: 0xf59e0b,
      assemblyTransform: { position: [0, yDeckCenter, standH + kin.tableThickness], rotation: [0, Math.PI, 0] },
      explodedOffset: [0, 0, 66],
      printOrientationNote: 'Drops from ABOVE into the 45° bevel seat so glass cutting pressure locks it tightly.'
    }));
  }

  // 3. Compact Radially Aligned Under-Table Twin Pinch-Bearing Bridge (exact tiltRad!)
  {
    const mb = new ManifoldMeshBuilder();
    const xOuterL = -outerSpanHalf + 0.15;
    const xInnerL = -innerSpanHalf + tol;
    const xInnerR = +innerSpanHalf - tol;
    const xOuterR = +outerSpanHalf - 0.15;

    const yAtFront = (zWorld) => (zWorld - pl.originZ) / pl.cos;
    const yTop0 = yAtFront(kin.tableBottomZ - 0.15);
    const ySaddle0 = yAtFront(pl.saddleZ + 0.15);
    const yBot0 = yAtFront(pl.bottomZ);

    const bridgePoly0 = ensureCCW2D([
      { x: -xOuterR, y: yTop0 }, { x: -xOuterL, y: yTop0 },
      { x: -xOuterL, y: ySaddle0 }, { x: -xInnerL, y: ySaddle0 },
      { x: -xInnerL, y: yBot0 }, { x: -xInnerR, y: yBot0 },
      { x: -xInnerR, y: ySaddle0 }, { x: -xOuterR, y: ySaddle0 }
    ]);
    const shiftY = (poly, dy) => poly.map(p => ({ x: p.x, y: p.y + dy }));

    const hexD = 3.4;
    const thickY = pl.bridgeThickY;
    const zBossTop = thickY + pl.standoffY;
    const bridgePolyHex = shiftY(bridgePoly0, -hexD * pl.tan);
    const bridgePolyTop = shiftY(bridgePoly0, -thickY * pl.tan);

    const boreL = makeCircle2D(-pl.xLeft, 0, kin.m4HoleR, 24);
    const hexL = makeHex2D(-pl.xLeft, 0, kin.m4HexAF);
    const bossL = makeCircle2D(-pl.xLeft, 0, 3.8, 24);
    const slotR = makeSlot2D(-pl.xRight - 1.5, 0, -pl.xRight + 1.5, 0, kin.m4HoleR * 2, 8);
    const recR = makeSlot2D(-pl.xRight - 1.5, 0, -pl.xRight + 1.5, 0, kin.m4HexAF + 0.4, 8);
    const bossR = makeSlot2D(-pl.xRight - 1.5, 0, -pl.xRight + 1.5, 0, 7.6, 8);

    mb.addTriangulatedZ(bridgePoly0, [hexL, recR], 0, false);
    addLoftWallLoop(mb, bridgePoly0, bridgePolyHex, 0, hexD, false);
    mb.addWallLoop(hexL, 0, hexD, true);
    mb.addWallLoop(recR, 0, hexD, true);
    mb.addTriangulatedZ(hexL, [boreL], hexD, false);
    mb.addTriangulatedZ(recR, [slotR], hexD, false);
    addLoftWallLoop(mb, bridgePolyHex, bridgePolyTop, hexD, thickY, false);
    mb.addWallLoop(boreL, hexD, thickY, true);
    mb.addWallLoop(slotR, hexD, thickY, true);
    mb.addTriangulatedZ(bridgePolyTop, [bossL, bossR], thickY, true);
    mb.addWallLoop(bossL, thickY, zBossTop, false);
    mb.addWallLoop(boreL, thickY, zBossTop, true);
    mb.addTriangulatedZ(bossL, [boreL], zBossTop, true);
    mb.addWallLoop(bossR, thickY, zBossTop, false);
    mb.addWallLoop(slotR, thickY, zBossTop, true);
    mb.addTriangulatedZ(bossR, [slotR], zBossTop, true);
    mb.ensureOutwardWinding();
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't5_pinch_bridge',
      name: `Under-Table Radially Aligned Pinch Bridge (2× 624ZZ, ${pl.tiltDeg.toFixed(1)}°)`,
      mesh: mb,
      color: 0x10b981,
      assemblyTransform: {
        position: [0, pl.originY + dyShift, pl.originZ + dzShift],
        rotation: [-Math.PI * 0.5 + pl.tiltRad, 0, Math.PI]
      },
      explodedOffset: [0, -14, 18],
      printOrientationNote: `Tilted ${pl.tiltDeg.toFixed(1)}° to point 624ZZ axles straight at ring center; slides cleanly into the angled saddle stand notches.`
    }));
  }

  // 4. Mini Sump-Rim Angled Saddle Stand
  {
    const mb = new ManifoldMeshBuilder();
    const zNotchBot = standH - pl.saddleDepth;
    const floorH = 3.0;

    const xLOut = -outerSpanHalf;
    const xLIn = -innerSpanHalf;
    const xROut = +outerSpanHalf;
    const xRIn = +innerSpanHalf;
    const y0 = Math.min(yNMinBot, yNMinTop) - 6.0;
    const y1 = Math.max(yNMaxBot, yNMaxTop) + 6.0;

    const makePost = (xa, xb, ya, yb) => ensureCCW2D([
      { x: xa, y: ya }, { x: xb, y: ya }, { x: xb, y: yb }, { x: xa, y: yb }
    ]);
    const postLFBot = makePost(xLOut, xLIn, y0, yNMinBot);
    const postLFTop = makePost(xLOut, xLIn, y0, yNMinTop);
    const postLBBot = makePost(xLOut, xLIn, yNMaxBot, y1);
    const postLBTop = makePost(xLOut, xLIn, yNMaxTop, y1);
    const postRFBot = makePost(xRIn, xROut, y0, yNMinBot);
    const postRFTop = makePost(xRIn, xROut, y0, yNMinTop);
    const postRBBot = makePost(xRIn, xROut, yNMaxBot, y1);
    const postRBTop = makePost(xRIn, xROut, yNMaxTop, y1);
    const notchL = makePost(xLOut, xLIn, yNMinBot, yNMaxBot);
    const notchR = makePost(xRIn, xROut, yNMinBot, yNMaxBot);

    const baseSplit = ensureCCW2D([
      { x: xLOut, y: y0 }, { x: xLIn, y: y0 }, { x: xRIn, y: y0 }, { x: xROut, y: y0 },
      { x: xROut, y: yNMinBot }, { x: xROut, y: yNMaxBot }, { x: xROut, y: y1 },
      { x: xRIn, y: y1 }, { x: xLIn, y: y1 }, { x: xLOut, y: y1 },
      { x: xLOut, y: yNMaxBot }, { x: xLOut, y: yNMinBot }
    ]);
    const wallLSplit = ensureCCW2D([
      { x: xLOut, y: y0 }, { x: xLIn, y: y0 },
      { x: xLIn, y: yNMinBot }, { x: xLIn, y: yNMaxBot }, { x: xLIn, y: y1 },
      { x: xLOut, y: y1 }, { x: xLOut, y: yNMaxBot }, { x: xLOut, y: yNMinBot }
    ]);
    const wallRSplit = ensureCCW2D([
      { x: xRIn, y: y0 }, { x: xROut, y: y0 },
      { x: xROut, y: yNMinBot }, { x: xROut, y: yNMaxBot }, { x: xROut, y: y1 },
      { x: xRIn, y: y1 }, { x: xRIn, y: yNMaxBot }, { x: xRIn, y: yNMinBot }
    ]);
    const floorCenterSplit = ensureCCW2D([
      { x: xLIn, y: y0 }, { x: xRIn, y: y0 },
      { x: xRIn, y: yNMinBot }, { x: xRIn, y: yNMaxBot }, { x: xRIn, y: y1 },
      { x: xLIn, y: y1 }, { x: xLIn, y: yNMaxBot }, { x: xLIn, y: yNMinBot }
    ]);

    mb.addTriangulatedZ(baseSplit, [], 0, false);
    mb.addWallLoop(baseSplit, 0, floorH, false);
    mb.addTriangulatedZ(floorCenterSplit, [], floorH, true);
    mb.addWallLoop(wallLSplit, floorH, zNotchBot, false);
    mb.addWallLoop(wallRSplit, floorH, zNotchBot, false);
    mb.addTriangulatedZ(notchL, [], zNotchBot, true);
    mb.addTriangulatedZ(notchR, [], zNotchBot, true);
    [
      [postLFBot, postLFTop],
      [postLBBot, postLBTop],
      [postRFBot, postRFTop],
      [postRBBot, postRBTop]
    ].forEach(([pBot, pTop]) => {
      addLoftWallLoop(mb, pBot, pTop, zNotchBot, standH, false);
      mb.addTriangulatedZ(pTop, [], standH, true);
    });
    mb.ensureOutwardWinding();
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't5_saddle_stand',
      name: `Mini Sump-Rim Angled Saddle Stand (${pl.tiltDeg.toFixed(1)}°)`,
      mesh: mb,
      color: 0x334155,
      cutawayGroup: true,
      assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, -10],
      printOrientationNote: 'Mirrors the angled top-rim saddle notches of 01_water_sump_base.'
    }));
  }

  // 5. 55° Curved Mock Blade Test Arc + 2× Radially Aligned Ref 624ZZ Pinch Bearings + Bolts!
  {
    const mb = new ManifoldMeshBuilder();
    const rOut = kin.bladeR;
    const rIn = Math.max(12.0, kin.bladeInnerR);
    const arcDeg = 55;
    const aHalf = ((arcDeg * 0.5) * Math.PI) / 180;
    const segs = 28;
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const a = Math.PI - aHalf + (i / segs) * (2 * aHalf);
      pts.push({ x: Math.cos(a) * rOut, y: Math.sin(a) * rOut });
    }
    for (let i = segs; i >= 0; i--) {
      const a = Math.PI - aHalf + (i / segs) * (2 * aHalf);
      pts.push({ x: Math.cos(a) * rIn, y: Math.sin(a) * rIn });
    }
    mb.addExtrudedPolygonWithHoles(ensureCCW2D(pts), [], 0, kin.bladeThickness);
    mb.ensureOutwardWinding();
    items.push(mb);

    // Orient arc vertically on X=0 centered at exact shifted ring center (0, dyShift, bladeCenterZ + dzShift)!
    subParts.push(makeKitSubPart({
      id: 't5_mock_blade_arc',
      name: `55° Mock Blade Arc (Ø${params.bladeOD.toFixed(1)} × ${params.bladeThickness.toFixed(2)} mm)`,
      mesh: mb,
      color: 0xe2e8f0,
      assemblyTransform: {
        position: [-kin.bladeThickness * 0.5, dyShift, kin.bladeCenterZ + dzShift],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [0, -28, 12],
      printOrientationNote: 'Sweep this curved arc between the radially aligned 624ZZ bearings and through the throat insert kerf.'
    }));

    const brg624 = makeRefBearingMesh(13.0, 4.0, 5.0);
    const boltM4 = makeRefHexBoltMesh(4.0, 18.0, 7.0, 2.8);
    const nutM4 = makeRefHexNutMesh(4.0, 7.0, 4.5);
    const rot = [-Math.PI * 0.5 + pl.tiltRad, 0, 0];
    const startDist = pl.bridgeThickY + pl.standoffY;
    const headDist = 3.4;
    const nutDist = pl.axisToFront + kin.pinchBearingW * 0.5;
    const brgY = pl.originY + startDist * pl.cos + dyShift;
    const brgZ = pl.originZ + startDist * pl.sin + dzShift;
    const boltY = pl.originY + headDist * pl.cos + dyShift;
    const boltZ = pl.originZ + headDist * pl.sin + dzShift;
    const nutY = pl.originY + nutDist * pl.cos + dyShift;
    const nutZ = pl.originZ + nutDist * pl.sin + dzShift;

    [pl.xLeft, pl.xRight].forEach((bx, idx) => {
      const side = idx === 0 ? 'Left' : 'Right';
      subParts.push(makeKitSubPart({
        id: `t5_ref_pinch_624_${idx}`,
        name: `Ref ${side} 624ZZ Pinch Bearing (${pl.tiltDeg.toFixed(1)}° radial)`,
        mesh: brg624,
        printable: false,
        color: 0xcbd5e1,
        assemblyTransform: {
          position: [bx, brgY, brgZ],
          rotation: rot
        },
        explodedOffset: [idx === 0 ? -12 : 12, -8, 18],
        animation: { axis: 'z', pivot: [0, 0, 2.5], speedMultiplier: idx === 0 ? 2.2 : -2.2 }
      }));
      subParts.push(makeKitSubPart({
        id: `t5_ref_pinch_bolt_${idx}`,
        name: `Ref ${side} M4×20 Pinch Axle Bolt`,
        mesh: boltM4,
        printable: false,
        color: 0x94a3b8,
        assemblyTransform: {
          position: [bx, boltY, boltZ],
          rotation: rot
        },
        explodedOffset: [idx === 0 ? -12 : 12, -28, 18]
      }));
      subParts.push(makeKitSubPart({
        id: `t5_ref_pinch_nut_${idx}`,
        name: `Ref ${side} M4 Pinch Nyloc Nut`,
        mesh: nutM4,
        printable: false,
        color: 0x64748b,
        assemblyTransform: {
          position: [bx, nutY, nutZ],
          rotation: rot
        },
        explodedOffset: [idx === 0 ? -12 : 12, 16, 18]
      }));
    });
  }

  const plateMb = packTestKitPlate(items, 6.0, 148.0);

  return createPart({
    id: 'test_section_blade_guides',
    name: `Test T5: Pinch Bridge, 45° Throat Insert & Blade Arc Kit`,
    category: 'test-sections',
    filename: 'test_05_blade_guide_kerf_kit.stl',
    mesh: plateMb,
    printable: true,
    qty: 1,
    color: 0x10b981,
    roughness: 0.36,
    metalness: 0.14,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: `Structural test kit (flat on Z=0, zero supports, ~30 min). Drop the 45° throat insert into the mini beveled deck, mount 2× 624ZZ bearings on the pinch bridge, drop it into the mini saddle stand, and sweep the 55° mock blade arc through to verify zero-drag lateral pinch centering & flush kerf alignment!`,
    meta: {
      boardGroup: 'structural',
      boardNumber: 13,
      boardLabel: 'T5 · Blade Guides',
      boardSummary: `Mini beveled worktable deck + 45° throat insert + twin-624ZZ pinch bridge + saddle stand + 55° blade arc`,
      calibratesDesc: 'Proves the 45° top-drop throat insert lock, sump-rim pinch bridge seating, and blade-to-bearing pinch clearance.',
      miniAssembly: subParts,
      relatedParts: [
        { id: 'under_table_pinch_bridge', label: '14 · Under-Table Pinch Bridge', why: 'Fixed + slotted 624ZZ pinch bearing centering' },
        { id: 'worktable_throat_insert', label: '16 · Worktable Throat Insert', why: '45° top-drop bevel fit & narrow blade kerf' },
        { id: 'removable_worktable', label: '02 · Removable Worktable', why: 'Worktable 45° throat pocket geometry' },
        { id: 'housing_sump_base', label: '01 · Waterproof Sump Base', why: 'Top-rim pinch bridge saddle notch clearance' }
      ]
    }
  });
}

// =========================================================================
// T6 · Monolithic Slotted C-Frame Mortise Socket, Cross-Bolt & Drain Seal Kit
// =========================================================================
function buildTestSection6PortalSaddle(params, kin) {
  const items = [];
  const subParts = [];
  const cm = kin.cframeMortise;
  const tol = params.slidingClearance;
  const chHW = cm.chHW;
  const nutHY = cm.nutSlotW * 0.5;
  const slotDepth = Math.min(26.0, cm.slotDepth); // Compact 26 mm test depth (~30 min print!) with exact clearances & cross-bolt!
  const floorH = 6.0;
  const totalH = floorH + slotDepth;
  const crossZ = floorH + slotDepth * 0.5;
  const zNutBot = crossZ - (kin.boltHexAF / Math.sqrt(3) + 0.15);
  const zBoltBot = crossZ - chHW;
  const zBoltTop = crossZ + chHW;

  const sliceLenY = 26.0;
  const y0 = -sliceLenY * 0.5;
  const y1 = +sliceLenY * 0.5;
  const slotY0 = y0 + 5.0;
  const slotY1 = y1 - 5.0;
  const crossY = 0;

  const sX0 = cm.spineSlotX0;
  const sX1 = cm.spineSlotX1;
  const lX0 = cm.leftSlotX0;
  const lX1 = cm.leftSlotX1;
  const n0X0 = cm.leftNutX0;
  const n0X1 = cm.leftNutX1;
  const n0TipX = cm.leftTipX0;
  const baseX0 = n0TipX - 4.5;
  const baseX1 = kin.sumpRightOuterX;
  const baseY0 = y0 - 15.0; // Front extension for Ø10 mm flush drain port test!
  const baseY1 = y1;
  const drainY = baseY0 + 8.0;

  const makeSplitRect = (rx0, rx1, ry0, ry1, rYs = [], lYs = []) => {
    const rSorted = rYs.filter(y => y > ry0 + 1e-4 && y < ry1 - 1e-4).sort((a, b) => a - b);
    const lSorted = lYs.filter(y => y > ry0 + 1e-4 && y < ry1 - 1e-4).sort((a, b) => b - a);
    return ensureCCW2D([
      { x: rx0, y: ry0 },
      { x: rx1, y: ry0 },
      ...rSorted.map(y => ({ x: rx1, y })),
      { x: rx1, y: ry1 },
      { x: rx0, y: ry1 },
      ...lSorted.map(y => ({ x: rx0, y }))
    ]);
  };

  // 1. Mini Monolithic Slotted Mortise Base & Sump Drain Coupon
  //    Exact twin mortise slots, top-drop captive M4 hex-nut pocket, bridged 4.6 mm horizontal cross-bolt channel,
  //    and Ø10 mm flush sump drain port!
  {
    const mb = new ManifoldMeshBuilder();
    const bYs = [crossY - chHW, crossY + chHW];

    const baseSolidOuter = makeSplitRect(baseX0, baseX1, baseY0, baseY1, bYs, []);
    const spineSlot = makeSplitRect(sX0, sX1, slotY0, slotY1, bYs, bYs);
    const leftSlot = makeSplitRect(lX0, lX1, slotY0, slotY1, bYs, bYs);
    const nutSlot = makeSplitRect(n0X0, n0X1, crossY - nutHY, crossY + nutHY, bYs, bYs);
    const drainHole = makeCircle2D(0, drainY, kin.drainPort.boreR, 32);

    const baseBoltedOuter = ensureCCW2D([
      { x: baseX0, y: baseY0 },
      { x: baseX1, y: baseY0 },
      { x: baseX1, y: crossY - chHW },
      { x: sX1, y: crossY - chHW },
      { x: sX1, y: slotY0 },
      { x: sX0, y: slotY0 },
      { x: sX0, y: crossY - chHW },
      { x: lX1, y: crossY - chHW },
      { x: lX1, y: slotY0 },
      { x: lX0, y: slotY0 },
      { x: lX0, y: crossY - chHW },
      { x: n0X1, y: crossY - chHW },
      { x: n0X1, y: crossY - nutHY },
      { x: n0X0, y: crossY - nutHY },
      { x: n0X0, y: crossY - chHW },
      { x: n0TipX, y: crossY - chHW },
      { x: n0TipX, y: crossY + chHW },
      { x: n0X0, y: crossY + chHW },
      { x: n0X0, y: crossY + nutHY },
      { x: n0X1, y: crossY + nutHY },
      { x: n0X1, y: crossY + chHW },
      { x: lX0, y: crossY + chHW },
      { x: lX0, y: slotY1 },
      { x: lX1, y: slotY1 },
      { x: lX1, y: crossY + chHW },
      { x: sX0, y: crossY + chHW },
      { x: sX0, y: slotY1 },
      { x: sX1, y: slotY1 },
      { x: sX1, y: crossY + chHW },
      { x: baseX1, y: crossY + chHW },
      { x: baseX1, y: baseY1 },
      { x: baseX0, y: baseY1 }
    ]);

    const boltCaps = [
      makeSplitRect(sX1, baseX1, crossY - chHW, crossY + chHW),
      makeSplitRect(lX1, sX0, crossY - chHW, crossY + chHW),
      makeSplitRect(n0X1, lX0, crossY - chHW, crossY + chHW),
      makeSplitRect(n0TipX, n0X0, crossY - chHW, crossY + chHW)
    ];

    // Layer 0 [0 .. floorH]: Solid base floor with drain port
    mb.addTriangulatedZ(baseSolidOuter, [drainHole], 0, false);
    mb.addWallLoop(baseSolidOuter, 0, floorH, false);
    mb.addWallLoop(drainHole, 0, floorH, true);

    // Step at floorH: BOTH mortise slots open UPWARD (+Z)!
    mb.addTriangulatedZ(spineSlot, [], floorH, true);
    mb.addTriangulatedZ(leftSlot, [], floorH, true);

    // Layer 1 [floorH .. zNutBot]: Twin mortise slots below top-drop nut pocket
    mb.addWallLoop(baseSolidOuter, floorH, zNutBot, false);
    mb.addWallLoop(drainHole, floorH, zNutBot, true);
    mb.addWallLoop(spineSlot, floorH, zNutBot, true);
    mb.addWallLoop(leftSlot, floorH, zNutBot, true);

    // Step at zNutBot: Top-drop captive M4 hex-nut pocket opens UPWARD (+Z)!
    mb.addTriangulatedZ(nutSlot, [], zNutBot, true);

    // Layer 2 [zNutBot .. zBoltBot]: Twin mortise slots + nut pocket below horizontal bolt passage
    mb.addWallLoop(baseSolidOuter, zNutBot, zBoltBot, false);
    mb.addWallLoop(drainHole, zNutBot, zBoltBot, true);
    mb.addWallLoop(spineSlot, zNutBot, zBoltBot, true);
    mb.addWallLoop(leftSlot, zNutBot, zBoltBot, true);
    mb.addWallLoop(nutSlot, zNutBot, zBoltBot, true);

    // Step at zBoltBot: Horizontal cross-bolt channel + blind tip relief open UPWARD (+Z)!
    boltCaps.forEach(c => mb.addTriangulatedZ(c, [], zBoltBot, true));

    // Layer 3 [zBoltBot .. zBoltTop]: Bridged 4.6 mm horizontal cross-bolt channel
    mb.addWallLoop(baseBoltedOuter, zBoltBot, zBoltTop, false);
    mb.addWallLoop(drainHole, zBoltBot, zBoltTop, true);

    // Step at zBoltTop: Horizontal cross-bolt ceilings bridge cleanly closed (-Z)!
    boltCaps.forEach(c => mb.addTriangulatedZ(c, [], zBoltTop, false));

    // Layer 4 [zBoltTop .. totalH]: Upper monolithic mortise walls & top cap
    mb.addWallLoop(baseSolidOuter, zBoltTop, totalH, false);
    mb.addWallLoop(drainHole, zBoltTop, totalH, true);
    mb.addWallLoop(spineSlot, zBoltTop, totalH, true);
    mb.addWallLoop(leftSlot, zBoltTop, totalH, true);
    mb.addWallLoop(nutSlot, zBoltTop, totalH, true);
    mb.addTriangulatedZ(baseSolidOuter, [drainHole, spineSlot, leftSlot, nutSlot], totalH, true);
    mb.ensureOutwardWinding();
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't6_mortise_base_coupon',
      name: 'Mini Slotted Mortise Base & Sump Drain Coupon',
      mesh: mb,
      color: 0x334155,
      cutawayGroup: true,
      assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, -14],
      printOrientationNote: 'Houses twin mortise sockets, top-drop captive M4 hex-nut pocket, bridged 4.6 mm horizontal cross-bolt channel, and Ø10 mm flush drain port!'
    }));
  }

  // 2. Right Spine Tenon Stub (18 mm) & Left Bridge Tenon Stub (7 mm) with 45° lead-in chamfers & deck shoulders!
  {
    const tMinY = slotY0 + tol;
    const tMaxY = slotY1 - tol;
    const tBot = floorH + 0.5;
    const tCh = 2.2;
    const stubTopZ = totalH + 16.0;
    const tenonProfile = ensureCCW2D([
      { x: y0, y: totalH },
      { x: tMinY, y: totalH },
      { x: tMinY, y: tBot + tCh },
      { x: tMinY + tCh, y: tBot },
      { x: tMaxY - tCh, y: tBot },
      { x: tMaxY, y: tBot + tCh },
      { x: tMaxY, y: totalH },
      { x: y1, y: totalH },
      { x: y1, y: stubTopZ },
      { x: y0, y: stubTopZ }
    ]);
    const boreHole = makeCircle2D(crossY, crossZ, kin.boltHoleR, 24);

    const mbSp = new ManifoldMeshBuilder();
    mbSp.addExtrudedPolygonWithHoles(tenonProfile, [boreHole], 0, kin.spineThick);
    mbSp.ensureOutwardWinding();
    items.push(mbSp);

    subParts.push(makeKitSubPart({
      id: 't6_spine_tenon_stub',
      name: 'Right Spine Mortise Tenon Stub (18 mm)',
      mesh: mbSp,
      color: 0xb91c1c,
      assemblyTransform: { position: [kin.spineInnerX, 0, 0], rotation: SIDE_PROFILE_POS },
      explodedOffset: [10, 0, 36]
    }));

    const mbLb = new ManifoldMeshBuilder();
    mbLb.addExtrudedPolygonWithHoles(tenonProfile, [boreHole], 0, kin.leftBridgeThick);
    mbLb.ensureOutwardWinding();
    items.push(mbLb);

    subParts.push(makeKitSubPart({
      id: 't6_left_bridge_tenon_stub',
      name: 'Left Axle Bridge Mortise Tenon Stub (7 mm)',
      mesh: mbLb,
      color: 0xdc2626,
      assemblyTransform: { position: [kin.leftBridgeOuterX, 0, 0], rotation: SIDE_PROFILE_POS },
      explodedOffset: [-12, 0, 36]
    }));
  }

  // 3. Real Dual-Rib Self-Sealing TPU Drain Plug (Ø10.44 mm interference ribs!) + Ref Cross-Bolt & Top-Drop Captive Nut!
  {
    const mb = new ManifoldMeshBuilder();
    const dp = kin.drainPort;
    const rRib = dp.boreR + 0.22;
    const rCore = dp.boreR - 0.35;
    const rNose = dp.boreR - 0.65;
    const capR = dp.capR;
    const plugLen = Math.max(4.4, (kin.baseFloorZ - dp.chuteZTop) - 0.2);
    const capH = 5.6;
    const totalPlugH = capH + plugLen;
    addRevolveProfile(mb, [
      { r: 0, z: 0 }, { r: capR - 0.6, z: 0 }, { r: capR + 0.5, z: 1.0 },
      { r: capR + 0.5, z: 2.2 }, { r: capR - 0.9, z: 3.1 }, { r: capR - 0.9, z: 4.1 },
      { r: capR, z: 4.8 }, { r: capR, z: capH - 0.2 }, { r: rCore, z: capH },
      { r: rCore, z: capH + 0.5 }, { r: rRib, z: capH + 1.0 }, { r: rRib, z: capH + 1.65 },
      { r: rCore, z: capH + 2.15 }, { r: rCore, z: capH + 2.65 }, { r: rRib, z: capH + 3.15 },
      { r: rRib, z: capH + 3.75 }, { r: rNose, z: totalPlugH }, { r: 0, z: totalPlugH }
    ], { segments: 36, closedLoop: false });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't6_drain_plug',
      name: 'Dual-Rib Self-Sealing TPU Drain Plug (Ø10.44 mm)',
      mesh: mb,
      color: 0xf59e0b,
      assemblyTransform: { position: [0, drainY, totalH + capH], rotation: [Math.PI, 0, 0] },
      explodedOffset: [0, -10, 28],
      printOrientationNote: 'Dual Ø10.44 mm interference ribs seal 100% watertight inside the Ø10.0 mm port with zero O-ring!'
    }));

    const nutH = params.boltSize >= 5.5 ? 5.0 : (params.boltSize >= 4.5 ? 4.0 : 3.2);
    const crossLen = Math.ceil(((baseX1 - (n0X1 - nutH)) + 2.5) / 5) * 5;
    subParts.push(makeKitSubPart({
      id: 't6_ref_cross_bolt',
      name: `Ref M${Math.round(params.boltSize)}×${crossLen} Horizontal Mortise Cross-Bolt`,
      mesh: makeRefHexBoltMesh(params.boltSize, crossLen, kin.boltHexAF - 0.3, params.boltSize * 0.72),
      printable: false,
      color: 0xa6cef2,
      assemblyTransform: { position: [baseX1, crossY, crossZ], rotation: [0, -Math.PI * 0.5, 0] },
      explodedOffset: [42, 0, 0]
    }));
    subParts.push(makeKitSubPart({
      id: 't6_ref_cross_nut',
      name: `Ref Top-Drop Captive M${Math.round(params.boltSize)} Hex Nut`,
      mesh: makeRefHexNutMesh(params.boltSize, kin.boltHexAF - 0.3, nutH),
      printable: false,
      color: 0x607b96,
      assemblyTransform: { position: [n0X1, crossY, crossZ], rotation: [0, -Math.PI * 0.5, 0] },
      explodedOffset: [0, 0, 42]
    }));
  }

  const plateMb = packTestKitPlate(items, 6.0, 148.0);

  return createPart({
    id: 'test_section_portal_saddle',
    name: 'Test T6: Slotted C-Frame Mortise Socket, Cross-Bolt & Drain Seal Kit',
    category: 'test-sections',
    filename: 'test_06_mortise_socket_drain_kit.stl',
    mesh: plateMb,
    printable: true,
    qty: 1,
    color: 0xf97316,
    roughness: 0.38,
    metalness: 0.14,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: 'Structural test kit (flat on Z=0, zero supports, ~30 min). Drop an M4 hex nut from above into the captive nut slot, slide both C-frame tenon stubs straight down into the twin mortise sockets, lock with 1× M4×60 horizontal cross-bolt from the right wall, and hand-flex to verify rock-solid zero-wobble integration — plus test the Ø10 mm flush drain plug seal!',
    meta: {
      boardGroup: 'structural',
      boardNumber: 14,
      boardLabel: 'T6 · Mortise/Drain',
      boardSummary: 'Monolithic slotted mortise base coupon + Spine & Bridge tenon stubs + Ø10 mm drain plug',
      calibratesDesc: 'Verifies the integral C-frame mortise-and-tenon fit, top-drop captive M4 hex-nut slot, bridged 4.6 mm horizontal cross-bolt channel, and flush drain plug seal.',
      miniAssembly: subParts,
      relatedParts: [
        { id: 'housing_sump_base', label: '01 · Integrated Mortise Sump Base', why: 'Monolithic twin mortise sockets, top-drop nut pockets & flush drain port' },
        { id: 'cframe_drive_spine', label: '03 · C-Frame Drive Spine', why: '18 mm integral downward mortise tenon & cross-bolt bores' },
        { id: 'cframe_left_bridge', label: '03b · Left Axle Bridge', why: '7 mm integral downward mortise tenon & front cross-bolt bore' },
        { id: 'sump_drain_plug', label: '13 · Sump Drain Plug', why: 'Dual-rib self-sealing TPU drain plug fit & dry-hand pull handle (zero O-ring)' }
      ]
    }
  });
}

/**
 * Builds all 6 Ring Saw Structural Test Sections (each with flat print plate + interactive 3D mini-assembly).
 */
export function buildRingSawTestSections(params, kin) {
  return [
    buildTestSection1DoubleShear(params, kin),
    buildTestSection2PrimaryTensioner(params, kin),
    buildTestSection3DriveShaft(params, kin),
    buildTestSection4MotorAndGt2(params, kin),
    buildTestSection5BladeGuides(params, kin),
    buildTestSection6PortalSaddle(params, kin)
  ];
}
