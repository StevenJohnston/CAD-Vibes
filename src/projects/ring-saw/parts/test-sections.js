/**
 * Ring Saw Structural Test Sections (Boards T1–T8) — with Full Interactive Mini-Assemblies!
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
 *   T5 · Blade Guidance, Pinch Bridge, Anti-Scratch Grid & 45° Kerf Kit
 *   T6 · Portal Mortise Socket, Cross-Bolt & Dry-Hand Drain Seal Kit
 *   T7 · Tool-Free 45° Bayonet Splash Shroud & Rear Catch-Curb Kit
 *   T8 · Lowered Motor Cradle, 45° Interlocking Clamp Strap & Deck Track Kit
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeCircle2D,
  makeRoundedRect2D,
  makeHex2D,
  makeSlot2D,
  makeGt2PulleyRing2D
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
import {
  buildStencilTextLoops,
  addEngravedStencilPockets
} from '../../../cad/stencil-text.js';
import {
  buildOversizedThreadedDrainPlugMesh,
  buildThreadedDrainHandleMesh
} from './housing-base.js';
import { createPart } from '../../../cad/part-contract.js';
import { buildMotorMount } from './motor-mount.js';
import {
  buildPrintableDriveShaftMesh,
  buildDriveShaftLockCollarMesh,
  buildSymmetricBeltIdlerMesh,
  buildSymmetricIdlerRightFlangeMesh
} from './blade-and-rollers.js';
import { buildPinchTpuTireMesh } from './blade-guides.js';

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

  // 3. Real Smooth Flanged Belt Idler Pulley + Snap-On Right Flange + Ref Bearing (matches P1–P8!)
  const si = kin.symIdler;
  const useSym = Boolean(si && si.enabled);
  const pulleyRightX = useSym ? si.pulleyRightX : (kin.beltPulleyWidth - kin.idlerBeltCenterZ);
  const activeBeltCenterZ = useSym ? si.beltCenterZ : kin.idlerBeltCenterZ;
  const activeBearRightOff = useSym ? si.bearingRightOffset : kin.idlerBearingRightOffset;
  {
    let mb;
    if (useSym) {
      mb = buildSymmetricBeltIdlerMesh(kin.p1, kin);
    } else {
      mb = new ManifoldMeshBuilder();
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
        bearingPocketR: kin.absBearingPocketR,
        bearingPocketDepth: pocketDepth,
        bearingSnapLip: kin.mainBearingSnapLip,
        doubleBearingPocket: false,
        lipChamfer: 0.45,
        flatChamfer: 0.15,
        segments: 56
      });
      mb.ensureOutwardWinding();
      mb.shiftToBedOrigin(true);
    }
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't1_smooth_idler',
      name: `Smooth Flanged C-Belt Idler Pulley (Ø${(kin.idlerBeltPulleyR * 2).toFixed(0)} mm${useSym ? ', 90° Sym. Flange' : ''}${kin.mainBearingSnapLip > 0.01 ? ', Snap-Fit' : ''})`,
      mesh: mb,
      color: 0x06b6d4,
      assemblyTransform: { position: [-activeBeltCenterZ, idlerY, zMid + axleZRel], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [0, -14, 0],
      animation: { axis: 'z', pivot: [0, 0, activeBeltCenterZ], speedMultiplier: -1.4 },
      printOrientationNote: useSym
        ? `Symmetric 90° vertical-flange smooth idler (ZERO supports!). Press 1× ${params.bearingName} into the dead-centered pocket, then snap on the flat +X flange ring.`
        : `45° self-supporting top flange (ZERO supports!). Press 1× ${params.bearingName} bearing into the +X pocket.`
    }));

    if (useSym) {
      const flMb = buildSymmetricIdlerRightFlangeMesh(kin.p1, kin);
      items.push(flMb);
      subParts.push(makeKitSubPart({
        id: 't1_smooth_idler_right_flange',
        name: 'Snap-On 90° Right Belt Flange Ring (09i)',
        mesh: flMb,
        color: 0x22d3ee,
        assemblyTransform: { position: [si.beltTrackW * 0.5, idlerY, zMid + axleZRel], rotation: [0, Math.PI * 0.5, 0] },
        explodedOffset: [6, -14, 0],
        animation: { axis: 'z', pivot: [0, 0, si.flangeT * 0.5], speedMultiplier: -1.4 },
        printOrientationNote: 'Prints dead-flat on Z=0 (ZERO supports!). Snaps onto the +X spigot to create an exact 6.30 mm vertical belt track & hoop-lock the bearing.'
      }));
    }

    subParts.push(makeKitSubPart({
      id: 't1_ref_main_bearing',
      name: `Ref Bearing (${params.bearingName})`,
      mesh: makeRefBearingMesh(params.bearingOD, params.bearingID, params.bearingWidth),
      printable: false,
      color: 0xcbd5e1,
      assemblyTransform: { position: [pulleyRightX - activeBearRightOff - params.bearingWidth, idlerY, zMid + axleZRel], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [8, -14, 0]
    }));
  }

  // 4. Real Idler Bushing + Left Spacer (or Right + Left Spacers)
  {
    const bearingRightX = pulleyRightX - activeBearRightOff;
    const bearingLeftX = bearingRightX - params.bearingWidth;
    const xBridgeFace = kin.leftBridgeInnerX + 0.05;
    const capThick = Math.max(1.8, bearingLeftX - xBridgeFace);
    const rBore = kin.idlerAxleClearanceR;

    if (kin.useIdlerBushing) {
      const rBarrel = Math.max(rBore + 0.9, params.bearingID * 0.5 + params.shaftPinOffset);
      const rFlange = Math.min(kin.mainBearingSafeLandR, Math.max(rBarrel + 0.85, Math.min(params.bearingID * 0.5 + 2.0, params.bearingOD * 0.5 - 1.5)));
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
      const rOut = Math.min(kin.mainBearingSafeLandR, Math.max(rBore + 1.25, Math.min(params.bearingID * 0.5 + 2.2, params.bearingOD * 0.5 - 1.5)));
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

  // 5. Support-Free Narrow Angular V-Guide Roller (624ZZ) + Right & Left Spacers + Span Tie-Tube + Ref Bolts/Nuts!
  {
    const st = kin.g1;
    const pocketDepth = kin.vGuidePocketDepth;
    const snapMetrics = kin.vGuideSnapMetrics;
    const rmb = new ManifoldMeshBuilder();
    addGroovedPulley(rmb, {
      outerR: st.rOut,
      grooveR: st.rRoot,
      width: st.width,
      flangeThick: kin.vGuideFlangeThick,
      grooveType: 'V-angular',
      grooveFlatWidth: kin.vGuideGrooveRootW,
      boreR: 4.1,
      bearingPocketR: kin.vGuideBearingPocketR,
      bearingPocketDepth: pocketDepth,
      bearingSnapLip: kin.vGuideSnapLip,
      snapLipProfile: snapMetrics,
      snapCollarH: kin.vGuideSnapCollarH,
      snapCollarR: kin.vGuideSnapCollarR,
      doubleBearingPocket: false,
      lipChamfer: 0.25,
      segments: 44
    });
    rmb.ensureOutwardWinding();
    rmb.shiftToBedOrigin(true);
    items.push(rmb);

    subParts.push(makeKitSubPart({
      id: 't1_vguide_roller',
      name: `Narrow ${st.width.toFixed(1)} mm 45° Angular V-Guide Roller (Ø${(st.rRoot * 2).toFixed(1)} mm Groove, 624ZZ${snapMetrics?.active ? ', Snap-Fit' : ''})`,
      mesh: rmb,
      color: 0x34d399,
      assemblyTransform: { position: [-st.width * 0.5, vGuideY, zMid + axleZRel], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [0, 14, 0],
      animation: { axis: 'z', pivot: [0, 0, st.width * 0.5], speedMultiplier: 2.0 },
      printOrientationNote: 'Support-free narrow 5.8 mm 624ZZ TPU 45° angular V-guide roller; fits cleanly inside the extended arch U-channel.'
    }));

    const vs = kin.vGuideSleeve;
    const bRightX = st.width * 0.5 - kin.vGuideBearingRightOffset;
    const bLeftX = bRightX - kin.vGuideBearingW;
    const vSpR = Math.max(1.8, kin.spineInnerX - bRightX - 0.10);
    const vSpL = Math.max(1.8, bLeftX - (kin.leftBridgeInnerX + 0.05) - 0.05);
    const vSpLen = vs ? vs.len : Math.min(vSpR, vSpL);
    const rBarrel = vs ? vs.rBarrel : kin.miniBearingSafeLandR;
    const flangeH = vs ? vs.flangeH : 1.80;
    const bevelH = vs ? vs.bevelH : 1.40;
    const rFlange = vs ? vs.rFlange : 8.25;
    const buildVGuideSleeve = () => {
      const m = new ManifoldMeshBuilder();
      const rGussetBase = Math.min(rFlange - 0.25, rBarrel + bevelH);
      if (rFlange > rBarrel + 0.35 && flangeH + bevelH < vSpLen - 0.5) {
        const prof = [
          { r: kin.m4HoleR, z: 0 }, { r: rFlange - 0.25, z: 0 }, { r: rFlange, z: 0.25 }
        ];
        if (rGussetBase < rFlange - 0.30) {
          prof.push(
            { r: rFlange, z: Math.max(0.45, flangeH - 0.25) }, { r: rFlange - 0.25, z: flangeH },
            { r: rGussetBase, z: flangeH }, { r: rBarrel, z: flangeH + bevelH }
          );
        } else {
          prof.push(
            { r: rFlange, z: flangeH }, { r: rBarrel, z: flangeH + Math.min(bevelH, rFlange - rBarrel) }
          );
        }
        prof.push(
          { r: rBarrel, z: vSpLen - 0.2 }, { r: rBarrel - 0.2, z: vSpLen }, { r: kin.m4HoleR, z: vSpLen }
        );
        addRevolveProfile(m, prof, { segments: 44, closedLoop: true });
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
      boardNumber: 12,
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
  const testStroke = Math.min(15.0, pt.strokeMm);
  const slotW = pt.slotW;
  const leadHW = 2.85;
  const w0 = kin.wCore0;
  const w1 = kin.wCore1;
  const thick = kin.spineThick;

  const zSlotBot = -pt.blockBotH - 0.5;
  const zSlotTop = testStroke + pt.blockTopH + 0.5;
  const zBot = zSlotBot - 9.0;
  const zTop = zSlotTop + 5.0;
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

  // 3. Tall Enclosed ABS Knurled M5 Top Tensioner Nut-Knob (bottom-entry hex pocket for M5×30 Hex + 1.0 mm M5 steel washer!)
  {
    const washerT = kin.fasteners?.[5]?.washerH || 1.0;
    const zHexTop = 4.4;
    const zConeTop = 6.2;
    const zStemTop = 7.9;
    const bevelH = 6.7;
    const zBevelTop = zStemTop + bevelH;
    const totalH = 24.0;
    const stemR = 6.8;
    const outerR = 13.5;
    const fluteDepth = 1.4;
    const flutes = 16;
    const hexAF = 8.25;
    const wellR = 3.10;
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
    const mb = new ManifoldMeshBuilder();
    const stemRing = makeFlutedRing(stemR, 0);
    const gripRing = makeFlutedRing(outerR, fluteDepth);
    const topChamfRing = makeFlutedRing(outerR - 1.0, fluteDepth * 0.6);
    const zChamfBot = totalH - 1.0;

    mb.addTriangulatedZ(stemRing, [hexPoly24], 0, false);
    mb.addWallLoop(stemRing, 0, zHexTop, false);
    mb.addWallLoop(hexPoly24, 0, zHexTop, true);
    mb.addWallLoop(stemRing, zHexTop, zConeTop, false);
    addLoftWallLoop(mb, hexPoly24, wellPoly24, zHexTop, zConeTop, true);
    mb.addWallLoop(stemRing, zConeTop, zStemTop, false);
    mb.addWallLoop(wellPoly24, zConeTop, zStemTop, true);
    addLoftWallLoop(mb, stemRing, gripRing, zStemTop, zBevelTop, false);
    mb.addWallLoop(wellPoly24, zStemTop, zBevelTop, true);
    mb.addWallLoop(gripRing, zBevelTop, zChamfBot, false);
    mb.addWallLoop(wellPoly24, zBevelTop, zChamfBot, true);
    addLoftWallLoop(mb, gripRing, topChamfRing, zChamfBot, totalH, false);
    mb.addWallLoop(wellPoly24, zChamfBot, totalH, true);
    mb.addTriangulatedZ(topChamfRing, [wellPoly24], totalH, true);
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't2_tensioner_knob',
      name: 'Tall Enclosed ABS Knurled M5 Pull-Tensioner Nut-Knob (M5×30)',
      mesh: mb,
      color: 0xf59e0b,
      assemblyTransform: { position: [kin.leadCenterX, 0, zMid + zTop + washerT], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, 34],
      animation: { axis: 'z', pivot: [0, 0, 0], speedMultiplier: 1.2 },
      printOrientationNote: 'Exact 05_tensioner_knob: bottom-entry M5 hex nut socket rides metal-on-metal on a 1.0 mm M5 steel washer with 42.7° internal roof loft & 45° flare (zero supports!).'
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

  // 5. Reference Hardware: Vertical M5×30 Pull-Bolt + M5 Nut + Horizontal M4×30 Axle Bolt & Nyloc Nut!
  {
    const zBoltHeadBot = zBlockPos + pt.headPocketBot;
    const m5Len = 30;
    subParts.push(makeKitSubPart({
      id: 't2_ref_m5_stud',
      name: `Ref M5×${m5Len} Hex Pull-Bolt`,
      mesh: makeRefHexBoltMesh(5.0, m5Len, 8.0, 3.7),
      printable: false,
      color: 0xcbd5e1,
      assemblyTransform: { position: [kin.leadCenterX, 0, zBoltHeadBot + 3.9], rotation: [0, 0, 0] },
      explodedOffset: [34, 0, 14]
    }));
    subParts.push(makeKitSubPart({
      id: 't2_ref_m5_nut',
      name: 'Ref Captive M5 Hex Nut (atop 1.0 mm M5 Washer)',
      mesh: makeRefHexNutMesh(5.0, 8.0, 3.9),
      printable: false,
      color: 0x64748b,
      assemblyTransform: { position: [kin.leadCenterX, 0, zMid + zTop + 1.0], rotation: [0, 0, 0] },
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
      boardNumber: 13,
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
    const hubR = Math.min(kin.mainBearingSafeLandR, Math.max(kin.shaftSnugR + 1.35, Math.min(params.bearingID * 0.5 + 2.2, params.bearingOD * 0.5 - 1.6, outerToothR - 2.2)));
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

    // Real Stepped-Nose M3 Set-Screw D-Bore Locking Collar (exact 1:1 replica of 08c/08d — zero outer-race rub!)
    const cs = kin.driveShaftCollarSpec;
    const colMb = buildDriveShaftLockCollarMesh(kin);
    items.push(colMb);

    const t3RightBearOuterX = kin.spineOuterX - 0.1;
    const t3CollarOuterX = t3RightBearOuterX + 0.05 + cs.totalW;
    subParts.push(makeKitSubPart({
      id: 't3_dflat_collar',
      name: `Stepped-Nose M3 Set-Screw D-Bore Locking Collar (Ø${(cs.rNose * 2).toFixed(1)} mm Nose)`,
      mesh: colMb,
      color: 0xf59e0b,
      assemblyTransform: { position: [t3CollarOuterX, 0, zMid], rotation: [Math.PI, -Math.PI * 0.5, 0] },
      explodedOffset: [52, 0, 0],
      animation: { axis: 'z', pivot: [0, 0, cs.totalW * 0.5], speedMultiplier: +1.0 },
      printOrientationNote: `Exact 1:1 replica of 08c/08d: stepped Ø${(cs.rNose * 2).toFixed(1)} mm × ${cs.noseH.toFixed(1)} mm inner-race thrust nose faces inward (-X) so it contacts ONLY the ${params.bearingName} inner race with zero outer-race or spine rub! Drop an M3 hex nut into the top slot and lock onto the D-flat dimple with an M3×8 SHCS.`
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

    // 3D-Printable Horizontal ABS-GF Red D-Flat Main Drive Shaft (exact 1:1 profile of 08e_main_drive_shaft.stl, printed flat on Z=0!)
    const shaftStartX = kin.leftBridgeDriveOuterX - 2.0;
    const shaftEndX = t3CollarOuterX + 2.0;
    const xRightColCenter = t3CollarOuterX - cs.screwCenterZ;
    const builtShaft = buildPrintableDriveShaftMesh(
      kin.printedDriveShaftR,
      kin.shaftFlatDepth,
      shaftEndX - shaftStartX,
      [xRightColCenter - shaftStartX]
    );
    items.push(builtShaft.mesh);

    subParts.push(makeKitSubPart({
      id: 't3_printed_drive_shaft',
      name: `Printed Horizontal D-Flat Drive Shaft (Ø${(kin.printedDriveShaftR * 2).toFixed(2)} mm, 1:1)`,
      mesh: builtShaft.mesh,
      printable: true,
      color: 0xdc2626,
      assemblyTransform: { position: [shaftStartX, 0, zMid - builtShaft.flatDist], rotation: [0, 0, 0] },
      explodedOffset: [64, 0, 0],
      animation: { axis: 'x', pivot: [0, 0, builtShaft.flatDist], speedMultiplier: -1.0 },
      printOrientationNote: 'Exact 1:1 horizontal profile of 08e_main_drive_shaft.stl (prints flat on its D-flat at Z=0 with 45° chamfers & molded M3 lock dimple — Split to Objects to test-print in ABS-GF Red @ 100% walls in ~6 min!).'
    }));
  }

  const plateMb = packTestKitPlate(items, 6.0, 145.0);

  return createPart({
    id: 'test_section_drive_shaft_dflat',
    name: `Test T3: 3-Bearing Printed Drive Shaft & D-Flat Torque-Lock Kit (${params.bearingName})`,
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
    printOrientationNote: `Structural test kit (flat on Z=0, ZERO supports, ~35 min — includes the 1:1 horizontally-printed D-flat drive shaft!). Press 3× ${params.bearingName} bearings into the Spine & Bridge boss coupons, tie them with 2× M4×30 bolts + span tubes, slide the printed horizontal Ø${(kin.printedDriveShaftR * 2).toFixed(2)} mm D-flat shaft through all 3 bearings, gear & M3 locking collar, snug the M3×8 screw into the molded D-flat dimple, and torque-test the full drive stack! (Tip: Split to Objects to print the shaft in ABS-GF Red @ 100% walls!)`,
    meta: {
      boardGroup: 'structural',
      boardNumber: 14,
      boardLabel: 'T3 · Drive/D-Flat',
      boardSummary: `Dual-bearing spine boss + outboard bridge collar + 1:1 horizontal printed D-flat shaft + ${kin.driveBeltTeeth}T gear + spacer & collar`,
      calibratesDesc: 'Proves printed horizontal D-flat drive shaft sliding fit through 3 steel bearings, D-flat hub torque lock, and M3 dimple retention.',
      miniAssembly: subParts,
      relatedParts: [
        { id: 'main_drive_shaft', label: '08e · Printed Main Drive Shaft', why: 'Horizontal ABS-GF D-flat shaft OD, 45° bed chamfers & M3 lock dimples' },
        { id: 'cframe_drive_spine', label: '03 · C-Frame Drive Spine', why: 'Dual back-to-back main drive bearing pockets' },
        { id: 'cframe_left_bridge', label: '03b · Left Axle Bridge', why: 'Raised outboard drive bearing support collar' },
        { id: 'primary_belt_drive_pulley', label: '07 · Primary Drive Pulley', why: 'D-flat shaft torque lock & integral +X hub' },
        { id: 'drive_shaft_collar', label: '08c · Drive Shaft Collar', why: 'M3 set-screw lock indexing into shaft D-flat dimple' }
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
  const gtRelZ = Math.max(0, Math.round(gt.zMin - kin.motorZ));
  const testGtTravel = Math.min(12.0, gt.maxTravelMm);
  const gtZMin = gtRelZ - gt.blockBotH - 0.5;
  const gtZMax = gtRelZ + testGtTravel + gt.blockTopH + 0.5;
  const gtRecessZMin = gtRelZ - gt.blockBotH - gt.flangePadZ - tol;
  const gtRecessZMax = gtRelZ + testGtTravel + gt.blockTopH + gt.flangePadZ + tol;
  const gtNutBot = Math.max(gtZMax + 2.6, gtRecessZMax + 1.8);
  const gtNutTop = gtNutBot + 4.4;
  const zTop = Math.max(gtNutTop + 3.0, kin.motorRecessR + 6.0);
  const zBot = Math.min(gtRecessZMin - 6.0, gtZMin - 6.5, -(kin.motorRecessR + 6.0));
  const zMid = -zBot + 3.0;
  const zGtBlock = zMid + gtRelZ + testGtTravel * 0.4;

  // 1. Compact Motor Bulkhead + GT2 Tensioner Spine Section
  {
    const xLeft = gtRelY - gt.slotW * 0.5 - 8.5;
    const xRight = tensionTravel + kin.motorRecessR + 6.5;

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
    const gtFlangeRecessRect = ensureCCW2D([
      { x: gtRelY - gt.recessHalfW, y: gtRecessZMin }, { x: gtRelY + gt.recessHalfW, y: gtRecessZMin },
      { x: gtRelY + gt.recessHalfW, y: gtRecessZMax }, { x: gtRelY - gt.recessHalfW, y: gtRecessZMax }
    ]);
    const wGt2Rec = Math.min(w0 - 0.6, gt.recessD);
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

    const motorBodyRecess = makeSlot2D(-tensionTravel, 0, +tensionTravel, 0, kin.motorRecessR * 2, 16);
    const pilotSlot = makeSlot2D(-tensionTravel, 0, +tensionTravel, 0, params.motorBossOD + 0.8, 12);
    const mBoltR = params.motorMountBolt * 0.5 + params.boltClearance;
    const pitchHalf = params.motorMountPitch * 0.5;
    const motorSlotTop = makeSlot2D(-tensionTravel, +pitchHalf, +tensionTravel, +pitchHalf, mBoltR * 2, 8);
    const motorSlotBot = makeSlot2D(-tensionTravel, -pitchHalf, +tensionTravel, -pitchHalf, mBoltR * 2, 8);

    const mb = new ManifoldMeshBuilder();
    // Layer 0a [0 .. wGt2Rec]: Flush recessed pocket for GT2 block -X lip (prints face-UP — ZERO supports, matches 03_cframe_drive_spine!)
    mb.addTriangulatedZ(outerPoly, [motorBodyRecess, gtFlangeRecessRect, gtNutWin], 0, false);
    mb.addWallLoop(outerPoly, 0, wGt2Rec, false);
    mb.addWallLoop(motorBodyRecess, 0, wGt2Rec, true);
    mb.addWallLoop(gtFlangeRecessRect, 0, wGt2Rec, true);
    mb.addWallLoop(gtNutWin, 0, wGt2Rec, true);
    // Step at wGt2Rec: recessed GT2 flange pocket steps cleanly down to gtSlotRect (-w -> upward floor when flat-printed!)
    mb.addTriangulatedZ(gtFlangeRecessRect, [gtSlotRect], wGt2Rec, false);

    // Layer 0b [wGt2Rec .. w0]
    mb.addWallLoop(outerPoly, wGt2Rec, w0, false);
    mb.addWallLoop(motorBodyRecess, wGt2Rec, w0, true);
    mb.addWallLoop(gtSlotRect, wGt2Rec, w0, true);
    mb.addWallLoop(gtNutWin, wGt2Rec, w0, true);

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
      printOrientationNote: `Toggle X-Ray to inspect the ${kin.motorFlangeT.toFixed(1)} mm motor flange step, ${gt.recessD.toFixed(1)} mm recessed GT2 flange lip pocket, captive M5 nut pocket, and GT2 slide channel.`
    }));
  }

  // 2. GT2 Sliding Tensioner Block (12a — slim 2.0 mm -X flange, flush 3.2 mm M4 hex pocket, & top 0.8 mm M5 thrust dimple!)
  {
    const mb = new ManifoldMeshBuilder();
    const hw = (gt.slotW - 2 * tol) * 0.5;
    const hh = (gt.blockBotH + gt.blockTopH) * 0.5;
    const flangeT = gt.flangeT;
    const hexD = 3.5;
    const totalW = (kin.spineOuterX + 0.35) - gt.blockStartX;
    const flangePoly = makeRoundedRect2D(0, 0, (hw + gt.flangePadY) * 2, (gt.blockBotH + gt.blockTopH + gt.flangePadZ * 2), 1.8, 4);
    const wLeadLocal = kin.leadCenterX - gt.blockStartX;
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
    const hexH = makeHex2D(0, 0, kin.m4BoltHexAF || kin.m4HexAF);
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
      assemblyTransform: { position: [gt.blockStartX, gtRelY, zGtBlock], rotation: SIDE_PROFILE_POS },
      explodedOffset: [-28, 0, 0]
    }));
  }

  // 3. Compact GT2 Knurled M5×30 Tensioner Knob (12b)
  {
    const knobH = 8.2;
    const stemH = 0.0;
    const mb = new ManifoldMeshBuilder();
    addKnurledKnob(mb, {
      outerR: kin.fullSplashShroud.gt2KnobOuterR,
      fluteDepth: 0.85,
      flutes: 12,
      height: knobH,
      stemR: Math.min(5.5, kin.fullSplashShroud.gt2KnobOuterR - 1.1),
      stemHeight: stemH,
      boreR: 2.75,
      hexAF: kin.m5HexAF || 8.35,
      hexDepth: 4.2
    });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't4_gt2_knob',
      name: 'Compact Knurled M5×30 GT2 Tensioner Knob',
      mesh: mb,
      color: 0xf59e0b,
      assemblyTransform: { position: [kin.leadCenterX, gtRelY, zMid + zTop + knobH + 4.0], rotation: [Math.PI, 0, 0] },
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
      boreR: gt.boreR,
      bearingPocketR: gt.bearingPocketR,
      bearingPocketDepth: gt.pocketDepth,
      bearingSnapLip: kin.miniBearingSnapLip,
      doubleBearingPocket: false,
      backCounterboreR: gt.backCounterboreR,
      backShelfThick: gt.backShelfThick,
      backMouthChamfer: gt.backMouthChamfer,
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
    const rHub = kin.miniBearingSafeLandR;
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

    // Reference Hardware: 775 DC Motor (w/ Ø44.5 flux ring + 10 mm rear protrusion) + 15.8 mm 20T Metal GT2 Pulley + 624ZZ + M5×30!
    const motorMb = new ManifoldMeshBuilder();
    const t4BossL = params.motorBossLength;
    const t4MotorR = params.motorOD * 0.5;
    const t4FluxR = Math.max(t4MotorR, (params.motorFluxRingOD || params.motorOD) * 0.5);
    const t4FluxLen = params.motorFluxRingLength || 0;
    const t4FluxFrom = params.motorFluxRingFromFront || 6.0;
    addCylinder(motorMb, 0, 0, -params.motorLength, 0, t4MotorR, 36, 1.5, 1.0);
    if (t4FluxR > t4MotorR + 0.1 && t4FluxLen > 2.0) {
      addCylinder(motorMb, 0, 0, -(t4FluxFrom + t4FluxLen), -t4FluxFrom, t4FluxR, 36, 0.3, 0.3);
    }
    if ((params.motorRearProtrusion || 0) > 0.5) {
      addCylinder(motorMb, 0, 0, -params.motorLength - params.motorRearProtrusion, -params.motorLength, 2.5, 16, 0.25, 0);
    }
    addCylinder(motorMb, 0, 0, 0, t4BossL, params.motorBossOD * 0.5, 24, 0, 0.4);
    addCylinder(motorMb, 0, 0, t4BossL, t4BossL + params.motorShaftLength, params.motorShaftOD * 0.5, 18, 0, 0.3);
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
    const mp = kin.motorPulleySpec;
    const pinFlangePoly = makeCircle2D(0, 0, mp.flangeR, 36);
    const pinHubPoly = makeCircle2D(0, 0, mp.hubR, 36);
    const pinBorePoly = makeCircle2D(0, 0, params.motorShaftOD * 0.5, 20);
    const pinTeethPoly = makeGt2PulleyRing2D(0, 0, params.motorPulleyTeeth, 2.0, { toothDepth: 0.72, toothClearance: 0 });
    addStackedZLayers(pinMb, [
      { zLow: 0, zHigh: mp.flangeT, outer: pinFlangePoly, holes: [pinBorePoly] },
      { zLow: mp.flangeT, zHigh: mp.flangeT + mp.beltSlotW, outer: pinTeethPoly, holes: [pinBorePoly] },
      { zLow: mp.flangeT + mp.beltSlotW, zHigh: mp.totalW, outer: pinHubPoly, holes: [pinBorePoly] }
    ]);
    pinMb.ensureOutwardWinding();
    pinMb.shiftToBedOrigin(true);
    const pinCenterZ = mp.beltCenterLocal;
    const flipInboard = Boolean(mp.hubInboard);
    subParts.push(makeKitSubPart({
      id: 't4_ref_motor_pulley',
      name: `Ref ${params.motorPulleyTeeth}T Metal GT2 Pulley (${mp.totalW.toFixed(1)} mm${flipInboard ? ', Teeth Far' : ', Teeth Near'})`,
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
      mesh: makeRefHexNutMesh(5.0, 8.0, 3.9),
      printable: false,
      color: 0x64748b,
      assemblyTransform: { position: [kin.leadCenterX, gtRelY, zMid + gtNutBot + 0.25], rotation: [0, 0, 0] },
      explodedOffset: [-22, 0, 0]
    }));

    const gtLeadLen = gt.leadBoltLenMm || 30;
    subParts.push(makeKitSubPart({
      id: 't4_ref_m5_push_bolt',
      name: `Ref M5×${gtLeadLen} Push-Down Tensioner Bolt`,
      mesh: makeRefHexBoltMesh(5.0, gtLeadLen, 8.0, 3.7),
      printable: false,
      color: 0xcbd5e1,
      assemblyTransform: { position: [kin.leadCenterX, gtRelY, zGtBlock + gt.blockTopH - 0.8 + gtLeadLen], rotation: [Math.PI, 0, 0] },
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
    printOrientationNote: `Structural test kit (flat on Z=0, zero supports, ~40 min). Bolt your ${params.motorName} motor + ${params.motorPulleyTeeth}T pulley into the ${kin.motorFlangeT.toFixed(1)} mm recessed flange, drop an M5 hex nut into the open GT2 window, assemble the sliding GT2 tensioner + 624ZZ roller, and confirm motor shaft alignment & belt tensioner clearance!`,
    meta: {
      boardGroup: 'structural',
      boardNumber: 15,
      boardLabel: 'T4 · Motor/GT2',
      boardSummary: `${params.motorName} bulkhead flange (±${tensionTravel} mm slots) + GT2 captive-nut slot + block, knob, 624ZZ roller & spacer`,
      calibratesDesc: 'Verifies motor recess clearance, shaft reach to beltPlaneX, and smooth top-knob GT2 backside tensioner action.',
      miniAssembly: subParts,
      relatedParts: [
        { id: 'cframe_drive_spine', label: '03 · C-Frame Drive Spine', why: `Motor pocket, ${kin.motorFlangeT.toFixed(1)} mm flange & GT2 captive M5 nut bridge` },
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

  const innerSpanHalf = Math.max(24.0, kin.pinchAxisX + (kin.pinchOuterR || kin.pinchBearingR) + 6.5);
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

  // 1. Mini Worktable Deck Slice with EXACT 45° Beveled Top-Drop Throat Pocket + Inverted Tight-Mesh Waffle Grill!
  {
    const tH = kin.tableThickness;
    const zBevelBot = tH - ti.bevelH;
    const ditchD = Math.min(1.8, Math.max(1.2, tH - zBevelBot - 0.35));
    const zDitchFloor = tH - ditchD;
    const deckHW = Math.max(36.0, ti.outerHW + 21.5);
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

    const makeDeckOuter = (u) => {
      const hw = inHW + u * (outHW - inHW);
      const y0 = inY0 + u * (outY0 - inY0);
      const y1 = inY1 + u * (outY1 - inY1);
      return ensureCCW2D([
        { x: -deckHW + c, y: deckY0 }, { x: deckHW - c, y: deckY0 },
        { x: deckHW, y: deckY0 + c }, { x: deckHW, y: deckY1 - c },
        { x: deckHW - c, y: deckY1 }, { x: slotHW + 1.5, y: deckY1 },
        { x: slotHW, y: deckY1 - 2.0 }, { x: slotHW, y: y1 },
        { x: hw, y: y1 }, { x: hw, y: y0 },
        { x: -hw, y: y0 }, { x: -hw, y: y1 },
        { x: -slotHW, y: y1 }, { x: -slotHW, y: deckY1 - 2.0 },
        { x: -slotHW - 1.5, y: deckY1 }, { x: -deckHW + c, y: deckY1 },
        { x: -deckHW, y: deckY1 - c }, { x: -deckHW, y: deckY0 + c }
      ]);
    };
    const lowerOuter = makeDeckOuter(0);
    const topOuter = makeDeckOuter(1);

    // Inverted tight-mesh 7.6 mm waffle grill (1.4 mm smooth PEI top ribs, 1.8 mm ditches, open grate behind throat!)
    const border = 3.6;
    const ribTopW = 1.4;
    const ribBev = 0.35;
    const targetPitch = 7.6;
    const xStartHalf = ribTopW * 0.5;
    const xMaxGrid = deckHW - border;
    const nColsHalf = Math.max(4, Math.round((xMaxGrid - xStartHalf + ribTopW) / targetPitch));
    const cellW = (xMaxGrid - xStartHalf - (nColsHalf - 1) * ribTopW) / nColsHalf;
    const yMinGrid = deckY0 + border;
    const yMaxGrid = deckY1 - border;
    const nRowsY = Math.max(5, Math.round((yMaxGrid - yMinGrid + ribTopW) / targetPitch));
    const cellH = (yMaxGrid - yMinGrid - (nRowsY - 1) * ribTopW) / nRowsY;

    const throughCells = [];
    const closedCells = [];
    for (let col = 0; col < nColsHalf; col++) {
      const x0 = xStartHalf + col * (cellW + ribTopW);
      const x1 = x0 + cellW;
      for (let row = 0; row < nRowsY; row++) {
        const y0 = yMinGrid + row * (cellH + ribTopW);
        const y1 = y0 + cellH;
        if (x0 < outHW + 2.4 && y1 > outY0 - 2.4 && y0 < outY1 + 2.4) continue;
        if (x0 < slotHW + 2.6 && y1 > outY1) continue;
        const bx1 = x1 - ribBev, by0 = y0 + ribBev;
        const isThrough = bx1 <= innerSpanHalf - 3.5 && by0 >= outY1 + 1.5;
        const topR = ensureCCW2D([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]);
        const botR = ensureCCW2D([
          { x: x0 + ribBev, y: y0 + ribBev }, { x: x1 - ribBev, y: y0 + ribBev },
          { x: x1 - ribBev, y: y1 - ribBev }, { x: x0 + ribBev, y: y1 - ribBev }
        ]);
        const topL = ensureCCW2D([{ x: -x1, y: y0 }, { x: -x0, y: y0 }, { x: -x0, y: y1 }, { x: -x1, y: y1 }]);
        const botL = ensureCCW2D([
          { x: -x1 + ribBev, y: y0 + ribBev }, { x: -x0 - ribBev, y: y0 + ribBev },
          { x: -x0 - ribBev, y: y1 - ribBev }, { x: -x1 + ribBev, y: y1 - ribBev }
        ]);
        (isThrough ? throughCells : closedCells).push({ top: topR, bot: botR }, { top: topL, bot: botL });
      }
    }
    const allCells = [...throughCells, ...closedCells];

    const mb = new ManifoldMeshBuilder();
    mb.addTriangulatedZ(lowerOuter, throughCells.map(cell => cell.bot), 0, false);
    mb.addWallLoop(lowerOuter, 0, zBevelBot, false);
    addLoftWallLoop(mb, lowerOuter, topOuter, zBevelBot, tH, false);
    for (const cell of throughCells) {
      mb.addWallLoop(cell.bot, 0, zDitchFloor, true);
      addLoftWallLoop(mb, cell.bot, cell.top, zDitchFloor, tH, true);
    }
    for (const cell of closedCells) {
      mb.addTriangulatedZ(cell.bot, [], zDitchFloor, true);
      addLoftWallLoop(mb, cell.bot, cell.top, zDitchFloor, tH, true);
    }
    mb.addTriangulatedZ(topOuter, allCells.map(cell => cell.top), tH, true);
    mb.rotateY(Math.PI);
    mb.translate(0, 0, tH);
    mb.ensureOutwardWinding();
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't5_mini_worktable_deck',
      name: 'Mini Tight-Mesh Waffle-Grill Worktable Slice (45° Pocket)',
      mesh: mb,
      color: 0x64748b,
      cutawayGroup: true,
      assemblyTransform: { position: [0, yDeckCenter, standH + tH], rotation: [0, Math.PI, 0] },
      explodedOffset: [0, 0, 38],
      printOrientationNote: 'Mirrors v1.7.0 02_removable_worktable: inverted tight 7.6 mm waffle grill (1.4 mm smooth PEI top ribs, 1.8 mm ditches, open grate behind throat) & 45° beveled throat pocket!'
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

    const hexD = 3.6;
    const thickY = pl.bridgeThickY;
    const zBossTop = thickY + pl.standoffY;
    const bridgePolyHex = shiftY(bridgePoly0, -hexD * pl.tan);
    const bridgePolyTop = shiftY(bridgePoly0, -thickY * pl.tan);

    const hexChannelW = (kin.m4BoltHexAF || kin.m4HexAF) + 0.20; // 7.45 mm anti-rotation M4 hex slot matching 14_under_table_pinch_bridge!
    const slotL = makeSlot2D(-pl.xLeft - 1.5, 0, -pl.xLeft + 1.5, 0, kin.m4HoleR * 2, 10);
    const recL = makeSlot2D(-pl.xLeft - 1.5, 0, -pl.xLeft + 1.5, 0, hexChannelW, 10);
    const bossL = makeSlot2D(-pl.xLeft - 1.5, 0, -pl.xLeft + 1.5, 0, kin.miniBearingSafeLandR * 2, 10);
    const slotR = makeSlot2D(-pl.xRight - 1.5, 0, -pl.xRight + 1.5, 0, kin.m4HoleR * 2, 10);
    const recR = makeSlot2D(-pl.xRight - 1.5, 0, -pl.xRight + 1.5, 0, hexChannelW, 10);
    const bossR = makeSlot2D(-pl.xRight - 1.5, 0, -pl.xRight + 1.5, 0, kin.miniBearingSafeLandR * 2, 10);

    mb.addTriangulatedZ(bridgePoly0, [recL, recR], 0, false);
    addLoftWallLoop(mb, bridgePoly0, bridgePolyHex, 0, hexD, false);
    mb.addWallLoop(recL, 0, hexD, true);
    mb.addWallLoop(recR, 0, hexD, true);
    mb.addTriangulatedZ(recL, [slotL], hexD, false);
    mb.addTriangulatedZ(recR, [slotR], hexD, false);
    addLoftWallLoop(mb, bridgePolyHex, bridgePolyTop, hexD, thickY, false);
    mb.addWallLoop(slotL, hexD, thickY, true);
    mb.addWallLoop(slotR, hexD, thickY, true);
    mb.addTriangulatedZ(bridgePolyTop, [bossL, bossR], thickY, true);
    mb.addWallLoop(bossL, thickY, zBossTop, false);
    mb.addWallLoop(slotL, thickY, zBossTop, true);
    mb.addTriangulatedZ(bossL, [slotL], zBossTop, true);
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
    const boltM4 = makeRefHexBoltMesh(4.0, 20.0, 6.9, 3.0);
    const nutM4 = makeRefHexNutMesh(4.0, 6.8, 4.9);
    const rot = [-Math.PI * 0.5 + pl.tiltRad, 0, 0];
    const startDist = pl.bridgeThickY + pl.standoffY;
    const headDist = 3.6;
    const nutDist = pl.axisToFront + kin.pinchBearingW * 0.5;
    const brgY = pl.originY + startDist * pl.cos + dyShift;
    const brgZ = pl.originZ + startDist * pl.sin + dzShift;
    const boltY = pl.originY + headDist * pl.cos + dyShift;
    const boltZ = pl.originZ + headDist * pl.sin + dzShift;
    const nutY = pl.originY + nutDist * pl.cos + dyShift;
    const nutZ = pl.originZ + nutDist * pl.sin + dzShift;
    const hasTpuTire = Boolean(kin.pinchTire?.enabled);
    const tpuTireMesh = hasTpuTire ? buildPinchTpuTireMesh(kin) : null;
    const tireRearDist = hasTpuTire ? (startDist + kin.pinchBearingW + kin.pinchTire.floorH) : 0;
    const tireY = pl.originY + tireRearDist * pl.cos + dyShift;
    const tireZ = pl.originZ + tireRearDist * pl.sin + dzShift;
    const rotTire = [Math.PI * 0.5 + pl.tiltRad, 0, 0];

    [pl.xLeft, pl.xRight].forEach((bx, idx) => {
      const side = idx === 0 ? 'Left' : 'Right';
      if (hasTpuTire) {
        items.push(tpuTireMesh);
        subParts.push(makeKitSubPart({
          id: `t5_pinch_tpu_tire_${idx}`,
          name: `${side} Thin TPU Pinch Tire (Ø${kin.pinchTire.od.toFixed(1)} mm over 624ZZ)`,
          mesh: tpuTireMesh,
          color: 0xe11d48,
          assemblyTransform: {
            position: [bx, tireY, tireZ],
            rotation: rotTire
          },
          explodedOffset: [idx === 0 ? -12 : 12, 4, 18],
          animation: { axis: 'z', pivot: [0, 0, kin.pinchTire.floorH + 2.5], speedMultiplier: idx === 0 ? -2.2 : 2.2 }
        }));
      }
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
      boardNumber: 16,
      boardLabel: 'T5 · Blade Guides',
      boardSummary: `Mini anti-scratch grid deck + 45° throat insert + twin-624ZZ pinch bridge + saddle stand + 55° blade arc`,
      calibratesDesc: 'Proves the upside-down waffle-grid worktable surface, 45° top-drop throat insert lock, sump-rim pinch bridge seating, and blade pinch clearance.',
      miniAssembly: subParts,
      relatedParts: [
        { id: 'under_table_pinch_bridge', label: '14 · Under-Table Pinch Bridge', why: 'Dual ±1.5 mm slotted 624ZZ pinch bearing centering' },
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
  const mTol = cm.tol; // Snug structural mortise clearance (default 0.10 mm/side = 0.20 mm total, matching 01b/03/03b!)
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
  // Mirror 01b_rear_chassis_base's right-entry Spine Mortise (M4×40 SHCS -> spineSlot -> spineNut -> spineTipX0)
  // while keeping leftSlot alongside on the same test coupon (strictly clear of spineTipX0!)
  const n0X0 = cm.spineNutX0;
  const n0X1 = cm.spineNutX1;
  const n0TipX = cm.spineTipX0;
  const baseX0 = lX0 - 4.5;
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
  //    Exact twin mortise slots, top-drop captive M4 hex-nut pocket, bridged 4.6 mm horizontal M4×40 cross-bolt channel,
  //    and Ø10 mm flush sump drain port!
  {
    const mb = new ManifoldMeshBuilder();
    const bYs = [crossY - chHW, crossY + chHW];

    const baseSolidOuter = makeSplitRect(baseX0, baseX1, baseY0, baseY1, bYs, []);
    const spineSlot = makeSplitRect(sX0, sX1, slotY0, slotY1, bYs, bYs);
    const leftSlot = makeSplitRect(lX0, lX1, slotY0, slotY1, [], []);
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
      makeSplitRect(n0X1, sX0, crossY - chHW, crossY + chHW),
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

    // Layer 3 [zBoltBot .. zBoltTop]: Bridged 4.6 mm horizontal cross-bolt channel (leftSlot remains clean separate cavity!)
    mb.addWallLoop(baseBoltedOuter, zBoltBot, zBoltTop, false);
    mb.addWallLoop(leftSlot, zBoltBot, zBoltTop, true);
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
    const tMinY = slotY0 + mTol;
    const tMaxY = slotY1 - mTol;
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

  // 3. Real 2-Piece Threaded Oversized Dual-Rib TPU Drain Plug (Ø10.70 mm tight fit!) + Rigid Handle Stub + Ref Cross-Bolt & Nut!
  {
    const dp = kin.drainPort;
    const plugGeom = buildOversizedThreadedDrainPlugMesh(dp, kin.baseFloorZ, { plugLen: 5.4 });
    const handleGeom = buildThreadedDrainHandleMesh(dp, kin.baseFloorZ, kin.waterLevelZ, plugGeom.collarH, { stemH: 14.0 });
    items.push(plugGeom.mesh);
    items.push(handleGeom.mesh);

    subParts.push(makeKitSubPart({
      id: 't6_drain_plug',
      name: `Oversized Dual-Rib TPU Drain Plug (Ø${(plugGeom.rRib * 2).toFixed(2)} mm Tight Fit, Threaded)`,
      mesh: plugGeom.mesh,
      color: 0xef4444,
      assemblyTransform: { position: [0, drainY, totalH + plugGeom.collarH], rotation: [Math.PI, 0, 0] },
      explodedOffset: [0, -10, 22],
      printOrientationNote: `Production 2-piece squat TPU drain plug (<= 43.3° flanks & 42° blind thread roof, ZERO supports!): oversized dual Ø${(plugGeom.rRib * 2).toFixed(2)} mm ribs seal tight inside Ø10.0 mm bore!`
    }));

    subParts.push(makeKitSubPart({
      id: 't6_drain_handle',
      name: `Screw-In Rigid Drain Plug Handle Test Stub (M${(handleGeom.thread.majorR * 2).toFixed(1)}×${handleGeom.thread.pitch.toFixed(1)})`,
      mesh: handleGeom.mesh,
      color: 0xeab308,
      assemblyTransform: { position: [0, drainY, totalH + plugGeom.collarH + handleGeom.stemH], rotation: [Math.PI, 0, 0] },
      explodedOffset: [0, -10, 44],
      printOrientationNote: 'Rigid vertical-print test stub matching production 13b_sump_drain_handle.stl — verify crisp right-hand threading & flush shoulder seating into t6_drain_plug!'
    }));

    const nutH = params.boltSize >= 5.5 ? 5.0 : (params.boltSize >= 4.5 ? 3.9 : 3.0);
    const crossLen = cm.spineCrossBoltLen || 40;
    subParts.push(makeKitSubPart({
      id: 't6_ref_cross_bolt',
      name: `Ref M${Math.round(params.boltSize)}×${crossLen} Horizontal Spine Mortise Cross-Bolt`,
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
    name: 'Test T6: Slotted C-Frame Mortise Socket, Cross-Bolt & 2-Piece Drain Seal Kit',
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
    printOrientationNote: `Structural test kit (flat on Z=0, zero supports, ~30 min — snug ${cm.tol.toFixed(2)} mm/side mortise clearance!). Drop an M4 hex nut from above into the captive nut slot, slide both C-frame tenon stubs straight down into the twin mortise sockets, lock with 1× M${Math.round(params.boltSize)}×${cm.spineCrossBoltLen || 40} horizontal cross-bolt from the right wall, and hand-flex to verify rock-solid zero-wobble integration — plus test the 2-piece screw-together Ø10.70 mm drain plug & handle seal!`,
    meta: {
      boardGroup: 'structural',
      boardNumber: 17,
      boardLabel: 'T6 · Mortise/Drain',
      boardSummary: 'Monolithic slotted mortise base coupon + Spine & Bridge tenon stubs + 2-piece threaded Ø10.70 mm drain plug & handle stub',
      calibratesDesc: 'Verifies the integral C-frame mortise-and-tenon fit, top-drop captive M4 hex-nut slot, bridged 4.6 mm horizontal cross-bolt channel, and 2-piece screw-together drain plug seal.',
      miniAssembly: subParts,
      relatedParts: [
        { id: 'housing_sump_base', label: '01 · Integrated Mortise Sump Base', why: 'Monolithic twin mortise sockets, top-drop nut pockets & flush drain port' },
        { id: 'cframe_drive_spine', label: '03 · C-Frame Drive Spine', why: '18 mm integral downward mortise tenon & cross-bolt bores' },
        { id: 'cframe_left_bridge', label: '03b · Left Axle Bridge', why: '7 mm integral downward mortise tenon & front cross-bolt bore' },
        { id: 'sump_drain_plug', label: '13 · Oversized TPU Drain Plug', why: 'Squat Ø10.70 mm tight-fit dual-rib TPU plug with internal M7.7×2.0 thread' },
        { id: 'sump_drain_handle', label: '13b · Screw-In Drain Handle', why: 'Rigid vertical-print dry-hand handle screwing straight into 13_sump_drain_plug' }
      ]
    }
  });
}

// =========================================================================
// T7 · Tool-Free 45° Bayonet Splash Shroud & Rear Catch-Curb Snap-Lock Kit
// =========================================================================
function buildTestSection7BayonetShroud(params, kin) {
  const items = [];
  const subParts = [];
  const sh = kin.fullSplashShroud;
  const bn = sh.bayonet;
  const dropZ = sh.dropZ;
  const [b0, b1] = kin.splashGuardBolts;
  const thick = kin.spineThick;

  const bMidY = 0.5 * (b0.y + b1.y);
  const bMidZ = 0.5 * (b0.z + b1.z);
  const p0 = { y: b0.y - bMidY, z: b0.z - bMidZ };
  const p1 = { y: b1.y - bMidY, z: b1.z - bMidZ };

  const uMin = Math.min(p0.y, p1.y) - 10.5;
  const uMax = Math.max(p0.y, p1.y) + 10.5;
  const vMin = Math.min(p0.z, p1.z) - dropZ - 8.5;
  const vMax = Math.max(p0.z, p1.z) + 9.5;
  const zMid = -vMin + 6.0;
  const stubW = uMax - uMin;
  const stubH = vMax - vMin;
  const stubCY = 0.5 * (uMin + uMax);
  const stubCZ = 0.5 * (vMin + vMax);

  // 1. Upper-Front Spine Dual-Bayonet Stub (exact 03_cframe_drive_spine thickness & 2× 45.0° mushroom pins!)
  {
    const mb = new ManifoldMeshBuilder();
    // Built in SIDE_PROFILE_NEG local coords: u = -yRel, v = zRel, w = 0 (+X bed face) -> thick (-X spine face)
    const outer = makeRoundedRect2D(-stubCY, stubCZ, stubW, stubH, 4.0, 5);
    const pinDisks = [p0, p1].map(pt => makeCircle2D(-pt.y, pt.z, bn.neckR, 36));
    mb.addTriangulatedZ(outer, [], 0, false);
    mb.addWallLoop(outer, 0, thick, false);
    mb.addTriangulatedZ(outer, pinDisks, thick, true);
    for (const pt of [p0, p1]) {
      addRevolveProfile(mb, [
        { r: bn.neckR, z: thick },
        { r: bn.neckR, z: thick + bn.neckH },
        { r: bn.headR, z: thick + bn.neckH + bn.flareH },
        { r: bn.headR, z: thick + bn.totalH - bn.tipChamf },
        { r: bn.headR - bn.tipChamf, z: thick + bn.totalH },
        { r: 0, z: thick + bn.totalH }
      ], { segments: 36, cx: -pt.y, cy: pt.z, closedLoop: false });
    }
    mb.ensureOutwardWinding();
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't7_spine_bayonet_stub',
      name: 'Spine Dual-Bayonet Pin Stub (18 mm, 2× 45° Pins)',
      mesh: mb,
      color: 0xb91c1c,
      cutawayGroup: true,
      assemblyTransform: { position: [kin.spineOuterX, 0, zMid], rotation: SIDE_PROFILE_NEG },
      explodedOffset: [16, 0, 0],
      printOrientationNote: 'Exact 1:1 03_cframe_drive_spine pin pitch, angle, and 45.0° mushroom bayonet profile (ZERO supports!).'
    }));
  }

  // 2. Mating Splash Shroud Dual-Keyhole Ear Coupon (exact 06_full_splash_shroud 45.0° dovetail keyholes + engraved "DN"!)
  {
    const wEar = Math.max(10.5, sh.sideWallT + bn.totalH + 2.8);
    const wKeyFlareTop = wEar - bn.neckH;
    const wKeyFlareBot = wKeyFlareTop - (bn.slotEntryR - bn.slotNeckR);
    const wKeyFloor = Math.max(sh.sideWallT + 1.4, wEar - (bn.totalH + 0.65));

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
        const pt = { x: cy + Math.cos(a) * rEntry, y: (cz - drop) + Math.sin(a) * rEntry };
        fullPts.push(pt);
        neckPts.push({ x: pt.x, y: pt.y });
      }
      for (let i = 1; i <= transSegs; i++) {
        const a = (i / transSegs) * aM;
        const y = (cz - drop) + Math.sin(a) * rEntry;
        fullPts.push({ x: cy + rEntry, y });
        neckPts.push({ x: cy + Math.cos(a) * rEntry, y });
      }
      return { full: ensureCCW2D(fullPts), neck: ensureCCW2D(neckPts) };
    };

    const earOuter = makeRoundedRect2D(stubCY, stubCZ, stubW, stubH, 4.0, 5);
    const keyPairs = [p0, p1].map(pt => makeKeyholePair(pt.y, pt.z, dropZ, bn.slotEntryR, bn.slotNeckR, 16, 4));
    const dnLoops = buildStencilTextLoops('DN', stubCY, stubCZ, 2.6, 3.8, 0.58, 0.50, 0, false);

    const mb = new ManifoldMeshBuilder();
    mb.addTriangulatedZ(earOuter, dnLoops, 0, false);
    if (dnLoops.length > 0) addEngravedStencilPockets(mb, dnLoops, 0, 0.55, false);
    mb.addWallLoop(earOuter, 0, wEar, false);
    mb.addTriangulatedZ(earOuter, keyPairs.map(kp => kp.neck), wEar, true);
    for (const kp of keyPairs) {
      mb.addTriangulatedZ(kp.full, [], wKeyFloor, true);
      mb.addWallLoop(kp.full, wKeyFloor, wKeyFlareBot, true);
      addLoftWallLoop(mb, kp.full, kp.neck, wKeyFlareBot, wKeyFlareTop, true);
      mb.addWallLoop(kp.neck, wKeyFlareTop, wEar, true);
    }
    mb.ensureOutwardWinding();
    items.push(mb);

    subParts.push(makeKitSubPart({
      id: 't7_shroud_ear_coupon',
      name: 'Shroud Dual-Keyhole Ear Coupon (45° Dovetail Lock)',
      mesh: mb,
      color: 0x334155,
      assemblyTransform: { position: [kin.spineInnerX - 0.15 - wEar, 0, zMid], rotation: SIDE_PROFILE_POS },
      explodedOffset: [-28, 0, 14],
      printOrientationNote: 'Hold +6.0 mm high, push straight RIGHT (+X) onto both pins, and slide DOWN 6.0 mm to feel the 45° wedge-lock!'
    }));
  }

  // 3. Rear-Deck 3.6 mm Catch Curb + Sloped Drain Ramp Coupon & Mating Shroud Rear Boot Lip!
  {
    const curb = kin.rearSumpDams.rearCurb;
    const curbH = curb.height || 3.6;
    const curbBev = curb.bevel || 0.5;
    const deckH = 5.0;
    const deckYOffset = 46.0;

    // 3a. Sump Rear-Deck Curb & Drain Ramp Slice
    const deckOuter = makeRoundedRect2D(0, 0, 32.0, 28.0, 2.5, 4);
    const curbBot = ensureCCW2D([
      { x: -12.0, y: 4.45 }, { x: 12.0, y: 4.45 },
      { x: 12.0, y: 7.45 }, { x: -12.0, y: 7.45 }
    ]);
    const curbTop = ensureCCW2D([
      { x: -12.0 + curbBev, y: 4.45 + curbBev }, { x: 12.0 - curbBev, y: 4.45 + curbBev },
      { x: 12.0 - curbBev, y: 7.45 - curbBev }, { x: -12.0 + curbBev, y: 7.45 - curbBev }
    ]);
    const rampBot = ensureCCW2D([
      { x: -7.5, y: -11.5 }, { x: 7.5, y: -11.5 },
      { x: 7.5, y: 0.2 }, { x: -7.5, y: 0.2 }
    ]);
    const dMb = new ManifoldMeshBuilder();
    dMb.addTriangulatedZ(deckOuter, [], 0, false);
    dMb.addWallLoop(deckOuter, 0, deckH, false);
    addLoftWallLoop(dMb, curbBot, curbTop, deckH, deckH + curbH, false);
    dMb.addTriangulatedZ(curbTop, [], deckH + curbH, true);
    // Sloped sump-return ramp (0.8 mm front -> 5.5 mm rear, strictly inside shroud -X side cheek!)
    const r0 = dMb.addVertex(-7.5, -11.5, deckH);
    const r1 = dMb.addVertex(7.5, -11.5, deckH);
    const r2 = dMb.addVertex(7.5, 0.2, deckH);
    const r3 = dMb.addVertex(-7.5, 0.2, deckH);
    const rt0 = dMb.addVertex(-7.0, -11.5, deckH + 0.8);
    const rt1 = dMb.addVertex(7.0, -11.5, deckH + 0.8);
    const rt2 = dMb.addVertex(7.0, -0.3, deckH + 5.5);
    const rt3 = dMb.addVertex(-7.0, -0.3, deckH + 5.5);
    dMb.addQuadIdx(r0, r1, rt1, rt0);
    dMb.addQuadIdx(r1, r2, rt2, rt1);
    dMb.addQuadIdx(r2, r3, rt3, rt2);
    dMb.addQuadIdx(r3, r0, rt0, rt3);
    dMb.addQuadIdx(rt0, rt1, rt2, rt3);
    dMb.addTriangulatedZ(deckOuter, [curbBot, rampBot], deckH, true);
    dMb.ensureOutwardWinding();
    items.push(dMb);

    subParts.push(makeKitSubPart({
      id: 't7_rear_curb_deck_coupon',
      name: `Rear-Deck ${curbH.toFixed(1)} mm Catch Curb & Drain Ramp Coupon`,
      mesh: dMb,
      color: 0xe2e8f0,
      assemblyTransform: { position: [0, deckYOffset, 0], rotation: [0, 0, 0] },
      explodedOffset: [0, 8, -10],
      printOrientationNote: 'Mirrors 01_water_sump_base rear catch curb (3.6 mm) & forward-sloping sump-return drain ramp.'
    }));

    // 3b. Matching Shroud Rear Boot L-Lip Coupon (prints flat on -X side cheek, exact 0.45 mm curb gap & 0.5 mm deck gap!)
    const bootW = 22.0;
    const bootWallT = sh.wallT;
    const bootSideT = sh.sideWallT;
    const bootH = 14.0;
    const bootSplitX = 4.0 - bootWallT;
    // Include exact split vertices at bootSplitX on y=0 & y=bootH so bootFrontFace & bootRearWall share 100% manifold edges!
    const bootSidePoly = ensureCCW2D([
      { x: -5.0, y: 0 }, { x: bootSplitX, y: 0 }, { x: 4.0, y: 0 },
      { x: 4.0, y: bootH }, { x: bootSplitX, y: bootH }, { x: -5.0, y: bootH }
    ]);
    const bootRearWall = ensureCCW2D([
      { x: bootSplitX, y: 0 }, { x: 4.0, y: 0 }, { x: 4.0, y: bootH }, { x: bootSplitX, y: bootH }
    ]);
    const bootFrontFace = ensureCCW2D([
      { x: -5.0, y: 0 }, { x: bootSplitX, y: 0 }, { x: bootSplitX, y: bootH }, { x: -5.0, y: bootH }
    ]);
    const bMb = new ManifoldMeshBuilder();
    bMb.addTriangulatedZ(bootSidePoly, [], 0, false);
    bMb.addWallLoop(bootSidePoly, 0, bootSideT, false);
    bMb.addTriangulatedZ(bootFrontFace, [], bootSideT, true);
    bMb.addWallLoop(bootRearWall, bootSideT, bootW, false);
    bMb.addTriangulatedZ(bootRearWall, [], bootW, true);
    bMb.ensureOutwardWinding();
    items.push(bMb);

    subParts.push(makeKitSubPart({
      id: 't7_shroud_boot_coupon',
      name: 'Shroud Rear Lower Boot Lip Coupon (0.45 mm Curb Fit)',
      mesh: bMb,
      color: 0x475569,
      assemblyTransform: { position: [-bootW * 0.5, deckYOffset, deckH + 0.5], rotation: SIDE_PROFILE_POS },
      explodedOffset: [-22, 8, 14],
      printOrientationNote: 'Drops into the 3.6 mm rear catch curb with 0.45 mm gap and clears cleanly over it at +6.0 mm lift!'
    }));
  }

  const plateMb = packTestKitPlate(items, 6.0, 148.0);

  return createPart({
    id: 'test_section_bayonet_shroud',
    name: 'Test T7: Tool-Free 45° Bayonet Shroud & Rear Catch-Curb Kit',
    category: 'test-sections',
    filename: 'test_07_bayonet_shroud_lock_kit.stl',
    mesh: plateMb,
    printable: true,
    qty: 1,
    color: 0xf97316,
    roughness: 0.36,
    metalness: 0.14,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: `Structural test kit (flat on Z=0, ZERO supports — 0.0 mm² > 45°, ~25 min). Hold the dual-keyhole ear +${dropZ.toFixed(0)} mm high, push straight RIGHT onto the spine stub's 2 mushroom bayonet pins, and slide DOWN ${dropZ.toFixed(0)} mm to verify 1-hand wedge-lock engagement with zero tools — plus check the rear boot's 0.45 mm registration inside the 3.6 mm deck catch curb!`,
    meta: {
      boardGroup: 'structural',
      boardNumber: 18,
      boardLabel: 'T7 · Bayonet Lock',
      boardSummary: `Dual 45° spine bayonet stub + mating dual-keyhole shroud ear (${dropZ.toFixed(0)} mm drop) + 3.6 mm rear curb & boot coupon`,
      calibratesDesc: 'Physically verifies dual-pin bayonet alignment, 45° dovetail self-tightening feel, and rear catch-curb lift clearance before printing the full spine & shroud.',
      miniAssembly: subParts,
      relatedParts: [
        { id: 'cframe_drive_spine', label: '03 · C-Frame Drive Spine', why: '2× integral 45° mushroom bayonet pins' },
        { id: 'upper_splash_hood', label: '06 · Full Inside-C Splash Shroud', why: '2× decoupled 45° keyhole pockets & rear boot lip' },
        { id: 'housing_sump_base', label: '01 · Waterproof Sump Base', why: '3.6 mm rear-deck catch curb & sloped sump-return drain ramp' }
      ]
    }
  });
}

// =========================================================================
// T8 · Lowered Motor Rear Cradle, 45° Interlocking Clamp Strap & Deck Track Kit
// =========================================================================
function buildTestSection8MotorCradle(params, kin) {
  const items = [];
  const subParts = [];
  const mc = kin.motorCradle;
  const mt = mc.track;
  const deckH = 10.0;
  const zMotorRel = kin.motorZ - kin.tableBottomZ;
  const boltDY = mc.boltOffsetY;
  const capW = mc.widthX;

  // 1. Reuse exact 1:1 11_motor_rear_cradle & 11b_motor_clamp_strap meshes from buildMotorMount (zero drift!)
  const motorParts = buildMotorMount(params, kin);
  const realCradle = motorParts.find(p => p.id === 'motor_rear_cradle');
  const realStrap = motorParts.find(p => p.id === 'motor_clamp_strap');

  const cradleMb = new ManifoldMeshBuilder();
  cradleMb.appendTransformed(realCradle.mesh, 0, 0, 0);
  cradleMb.ensureOutwardWinding();
  items.push(cradleMb);

  subParts.push(makeKitSubPart({
    id: 't8_motor_cradle',
    name: `${params.motorName} Lowered Rear Support Cradle (1:1)`,
    mesh: cradleMb,
    color: 0xb91c1c,
    assemblyTransform: { position: [0, 0, deckH], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 18],
    printOrientationNote: 'Exact 1:1 11_motor_rear_cradle.stl — prints upright flat on Z=0 with underside 45° V-track groove & captive M4 nut pockets.'
  }));

  const strapMb = new ManifoldMeshBuilder();
  strapMb.appendTransformed(realStrap.mesh, 0, 0, 0);
  strapMb.ensureOutwardWinding();
  items.push(strapMb);

  subParts.push(makeKitSubPart({
    id: 't8_motor_clamp_strap',
    name: `${params.motorName} 45° Interlocking Top Clamp Strap (1:1)`,
    mesh: strapMb,
    color: 0xdc2626,
    assemblyTransform: { position: [-capW * 0.5, 0, deckH - kin.tableBottomZ], rotation: SIDE_PROFILE_POS },
    explodedOffset: [0, 0, 52],
    printOrientationNote: 'Exact 1:1 11b_motor_clamp_strap.stl — notched ear ends drop into cradle 45° X-centering teeth with zero drift.'
  }));

  // 2. Mini Dry Rear-Deck Slide-Track Coupon (exact 45° raised V-rail + 2× underside captive M4 deck-nut pockets!)
  {
    const halfW = mc.earHalfX + 4.5;
    const deckHalfLen = Math.max(boltDY + 10.0, 36.0);
    const deckOuter = makeRoundedRect2D(0, 0, halfW * 2, deckHalfLen * 2, 3.0, 4);
    // Exact 1:1 raised 45° V-rail length matching 01_water_sump_base (clears cradle groove ends across ±3 mm travel!)
    const railHalfLen = Math.min(deckHalfLen - 3.0, 0.5 * (mt.railMaxY - mt.railMinY));
    const railMinY = -railHalfLen;
    const railMaxY = +railHalfLen;
    const railEndCh = mt.railHeight * 0.65;

    const railBotPoly = ensureCCW2D([
      { x: -mt.railBotHalfW, y: railMinY }, { x: +mt.railBotHalfW, y: railMinY },
      { x: +mt.railBotHalfW, y: railMaxY }, { x: -mt.railBotHalfW, y: railMaxY }
    ]);
    const railTopPoly = ensureCCW2D([
      { x: -mt.railTopHalfW, y: railMinY + railEndCh }, { x: +mt.railTopHalfW, y: railMinY + railEndCh },
      { x: +mt.railTopHalfW, y: railMaxY - railEndCh }, { x: -mt.railTopHalfW, y: railMaxY - railEndCh }
    ]);

    const boltHoles = [
      makeCircle2D(-mc.earOffsetX, 0, kin.boltHoleR, 24),
      makeCircle2D(+mc.earOffsetX, 0, kin.boltHoleR, 24)
    ];
    const nutPockets = [
      makeHex2D(-mc.earOffsetX, 0, kin.boltHexAF),
      makeHex2D(+mc.earOffsetX, 0, kin.boltHexAF)
    ];
    const nutDepth = 4.0;

    const dMb = new ManifoldMeshBuilder();
    dMb.addTriangulatedZ(deckOuter, nutPockets, 0, false);
    dMb.addWallLoop(deckOuter, 0, deckH, false);
    nutPockets.forEach((np, i) => {
      dMb.addWallLoop(np, 0, nutDepth, true);
      dMb.addTriangulatedZ(np, [boltHoles[i]], nutDepth, false);
      dMb.addWallLoop(boltHoles[i], nutDepth, deckH, true);
    });
    addLoftWallLoop(dMb, railBotPoly, railTopPoly, deckH, deckH + mt.railHeight, false);
    dMb.addTriangulatedZ(railTopPoly, [], deckH + mt.railHeight, true);
    dMb.addTriangulatedZ(deckOuter, [...boltHoles, railBotPoly], deckH, true);
    dMb.ensureOutwardWinding();
    items.push(dMb);

    subParts.push(makeKitSubPart({
      id: 't8_deck_track_coupon',
      name: 'Rear-Deck 45° Anti-Skew V-Track Coupon (2× M4 Nut Pockets)',
      mesh: dMb,
      color: 0xe2e8f0,
      cutawayGroup: true,
      assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, -14],
      printOrientationNote: 'Mirrors 01_water_sump_base raised 45° V-rail & underside M4 deck-nut pockets; slide the cradle ±3 mm along Y to test zero-skew travel!'
    }));
  }

  // 3. Reference Hardware: Active Motor Tail + 2× Unified M4×20 Clamp Bolts/Nuts + 2× M4×20 Deck Bolts/Nuts!
  {
    const motorLen = 40.0;
    const mMb = new ManifoldMeshBuilder();
    addCylinder(mMb, 0, 0, -motorLen * 0.5, motorLen * 0.5, params.motorOD * 0.5, 36, 1.2, 1.2);
    mMb.ensureOutwardWinding();
    subParts.push(makeKitSubPart({
      id: 't8_ref_motor_tail',
      name: `Ref ${params.motorName} Tail Section (Ø${params.motorOD} mm)`,
      mesh: mMb,
      printable: false,
      color: 0x94a3b8,
      assemblyTransform: { position: [0, 0, deckH + zMotorRel], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [0, 0, 34]
    }));

    const clampBoltZTop = deckH + zMotorRel + 1.5 + 0.4 + 6.0 + 0.1;
    const clampNutZ = deckH + Math.max(zMotorRel - params.motorOD * 0.5 + 4.5, zMotorRel + 1.5 - 12.0) + 0.15;
    const boltM4 = makeRefHexBoltMesh(params.boltSize, 20.0, kin.boltHexAF - 0.3, params.boltSize * 0.72);
    const nutM4 = makeRefHexNutMesh(params.boltSize, kin.boltHexAF - 0.3, params.boltSize * 0.8);

    [-boltDY, +boltDY].forEach((by, idx) => {
      const side = idx === 0 ? 'Front' : 'Rear';
      subParts.push(makeKitSubPart({
        id: `t8_ref_clamp_bolt_${idx}`,
        name: `Ref ${side} M${Math.round(params.boltSize)}×20 Motor Clamp Bolt`,
        mesh: boltM4,
        printable: false,
        color: 0xcbd5e1,
        assemblyTransform: { position: [0, by, clampBoltZTop], rotation: [Math.PI, 0, 0] },
        explodedOffset: [0, by * 0.25, 76]
      }));
      subParts.push(makeKitSubPart({
        id: `t8_ref_clamp_nut_${idx}`,
        name: `Ref ${side} Captive M${Math.round(params.boltSize)} Clamp Nut`,
        mesh: nutM4,
        printable: false,
        color: 0x64748b,
        // Rotated 30° around Z so hex flats align parallel to ±X anti-rotation pocket walls!
        assemblyTransform: { position: [0, by, clampNutZ], rotation: [0, 0, Math.PI / 6] },
        explodedOffset: [0, idx === 0 ? -24 : 24, 18]
      }));
    });

    [-mc.earOffsetX, +mc.earOffsetX].forEach((bx, idx) => {
      const side = idx === 0 ? 'Left' : 'Right';
      subParts.push(makeKitSubPart({
        id: `t8_ref_deck_bolt_${idx}`,
        name: `Ref ${side} M${Math.round(params.boltSize)}×20 Deck Track Bolt`,
        mesh: boltM4,
        printable: false,
        color: 0xa6cef2,
        assemblyTransform: { position: [bx, 0, deckH + 5.8 + 0.1], rotation: [Math.PI, 0, 0] },
        explodedOffset: [bx * 0.3, 0, 38]
      }));
      subParts.push(makeKitSubPart({
        id: `t8_ref_deck_nut_${idx}`,
        name: `Ref ${side} Underside M${Math.round(params.boltSize)} Deck Nut`,
        mesh: nutM4,
        printable: false,
        color: 0x607b96,
        assemblyTransform: { position: [bx, 0, 0.5], rotation: [0, 0, 0] },
        explodedOffset: [bx * 0.3, 0, -32]
      }));
    });
  }

  const plateMb = packTestKitPlate(items, 6.0, 155.0);

  return createPart({
    id: 'test_section_motor_cradle_track',
    name: `Test T8: Lowered ${params.motorName} Cradle, 45° Clamp Strap & Deck Track Kit`,
    category: 'test-sections',
    filename: 'test_08_motor_cradle_track_kit.stl',
    mesh: plateMb,
    printable: true,
    qty: 1,
    color: 0xef4444,
    roughness: 0.36,
    metalness: 0.14,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 0],
    printOrientationNote: `Structural test kit (flat on Z=0, ZERO supports, ~45 min — uses 1:1 reusable production 11_motor_rear_cradle & 11b_motor_clamp_strap!). Slide the cradle onto the 45° deck V-track coupon, load 2× M4 nuts into the cradle side pockets, drop your ${params.motorName} motor & top clamp strap into the 45° X-centering teeth, and tighten 4× unified M4×20 bolts to verify zero-skew sliding & rock-solid motor clamping!`,
    meta: {
      boardGroup: 'structural',
      boardNumber: 19,
      boardLabel: 'T8 · Motor Cradle',
      boardSummary: `Reusable 1:1 ${params.motorName} rear cradle + 45° interlocking clamp strap + rear-deck V-track coupon (4× M4×20)`,
      calibratesDesc: 'Proves the 45° deck V-track slide clearance, side-entry captive M4 nut bridge steps, 45° clamp-strap X-centering teeth, and motor OD compression fit.',
      miniAssembly: subParts,
      relatedParts: [
        { id: 'motor_rear_cradle', label: '11 · Lowered Motor Rear Cradle', why: '1:1 V-groove track slide, ear gussets & side-entry M4 nut pockets' },
        { id: 'motor_clamp_strap', label: '11b · Interlocking Top Clamp Strap', why: '1:1 45° trapezoidal X-centering interlock teeth & 0.4 mm clamp gap' },
        { id: 'housing_sump_base', label: '01 · Waterproof Sump Base', why: 'Dry rear-deck raised 45° anti-skew V-track rail & deck nut pockets' }
      ]
    }
  });
}

/**
 * Builds all 8 Ring Saw Structural Test Sections (each with flat print plate + interactive 3D mini-assembly).
 */
export function buildRingSawTestSections(params, kin) {
  return [
    buildTestSection1DoubleShear(params, kin),
    buildTestSection2PrimaryTensioner(params, kin),
    buildTestSection3DriveShaft(params, kin),
    buildTestSection4MotorAndGt2(params, kin),
    buildTestSection5BladeGuides(params, kin),
    buildTestSection6PortalSaddle(params, kin),
    buildTestSection7BayonetShroud(params, kin),
    buildTestSection8MotorCradle(params, kin)
  ];
}
