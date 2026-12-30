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
import { ensureCCW2D, cleanPoly2D, makeDFlatCircle2D, makeCircle2D, makeHex2D } from '../../../cad/geom2d.js';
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

/**
 * Watertight vertex-for-vertex quad loft between two matching CCW polygons at zBot -> zTop.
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

/**
 * Builds a 100% support-free, horizontally-printed Main Drive Shaft lying flat on its full-length D-flat (Z = 0).
 *   - Longitudinal continuous fibers along X give 5–8× higher bending & torsional strength than a vertical print!
 *   - 45.0° micro-chamfers along the bottom D-flat edges eliminate elephant's foot & keep overhangs at 0.0 mm² > 45°!
 *   - 45.0° lead-in chamfers on both ends glide cleanly through 3× steel bearings, spacers, pulleys & locking collars!
 *   - Molded Ø3.3 mm × 0.55 mm M3 set-screw axial lock dimples on Z=0 positively index both locking collars!
 *
 * Local frame: x in [0 .. length], y in [-r .. +r], z in [0 .. flatDist + r - topFlat] with shaft centerline at z = flatDist.
 */
export function buildPrintableDriveShaftMesh(rShaft, flatDepth, length, dimpleXs = []) {
  const r = Math.max(1.2, rShaft);
  const flatDist = Math.max(r * 0.55, r - flatDepth);
  const topFlat = Math.min(0.10, r * 0.03);
  const zTop = flatDist + r - topFlat;
  const endCh = Math.min(0.45, r * 0.14);

  // 45.0° tangent transition on bottom D-flat edges (eliminates elephant's foot & keeps all overhangs <= 45.0°!)
  const z45 = Math.max(0, flatDist - r * Math.SQRT1_2);
  const w45 = r * Math.SQRT1_2;
  const w0 = z45 > 1e-4
    ? Math.max(0.35, w45 - z45)
    : Math.sqrt(Math.max(0.1, r * r - flatDist * flatDist));

  const halfWAtZ = (z) => {
    if (z <= z45 + 1e-6) return w0 + z;
    const dz = z - flatDist;
    return Math.sqrt(Math.max(0.08, r * r - dz * dz));
  };
  const endInsetAtZ = (z) => {
    if (z < endCh) return 0.40 * (endCh - z); // Keeps bottom diagonal corner bevel strictly <= 45.0° (0.0 mm² > 45°)!
    if (z > zTop - endCh) return z - (zTop - endCh);
    return 0;
  };
  const makeSlicePoly = (z) => {
    const w = halfWAtZ(z);
    const ix = endInsetAtZ(z);
    const x0 = ix;
    const x1 = length - ix;
    const ch = Math.min(endCh, w * 0.35, (x1 - x0) * 0.15);
    return ensureCCW2D([
      { x: x0 + ch, y: -w },
      { x: x1 - ch, y: -w },
      { x: x1,      y: -w + ch },
      { x: x1,      y: +w - ch },
      { x: x1 - ch, y: +w },
      { x: x0 + ch, y: +w },
      { x: x0,      y: +w - ch },
      { x: x0,      y: -w + ch }
    ]);
  };

  // Optional molded M3 set-screw axial lock dimples on the Z=0 flat face (skipped automatically on ultra-tiny Ø3–4 shafts)
  const dimpleD = Math.min(0.55, flatDist * 0.22);
  const dimpleR = Math.min(1.65, w0 - 0.55);
  const dimplePolys = [];
  if (dimpleR >= 1.05 && dimpleD >= 0.30) {
    for (const xd of dimpleXs) {
      if (xd - dimpleR >= endCh + 0.6 && xd + dimpleR <= length - endCh - 0.6) {
        dimplePolys.push(makeCircle2D(xd, 0, dimpleR, 24));
      }
    }
  }

  // Strictly ascending Z levels combining mandatory chamfer/dimple heights + smooth 24-step circular arc!
  const mandatory = [0, endCh, zTop - endCh, zTop];
  if (z45 > 0.04) mandatory.push(z45);
  if (dimplePolys.length > 0) mandatory.push(dimpleD);

  const aStart = z45 > 1e-4 ? -Math.PI * 0.25 : -Math.acos(Math.min(0.99, flatDist / r));
  const aEnd = Math.asin(Math.min(0.995, (r - topFlat) / r));
  const arcSegs = 24;
  const rawZs = [...mandatory];
  for (let i = 1; i < arcSegs; i++) {
    const a = aStart + (i / arcSegs) * (aEnd - aStart);
    const za = flatDist + Math.sin(a) * r;
    if (za > 0.04 && za < zTop - 0.04 && mandatory.every(mz => Math.abs(za - mz) > 0.06)) {
      rawZs.push(za);
    }
  }
  rawZs.sort((a, b) => a - b);
  const zLevels = [rawZs[0]];
  for (let i = 1; i < rawZs.length; i++) {
    if (rawZs[i] - zLevels[zLevels.length - 1] > 0.02) zLevels.push(rawZs[i]);
  }
  if (Math.abs(zLevels[zLevels.length - 1] - zTop) > 1e-4) zLevels[zLevels.length - 1] = zTop;

  const mb = new ManifoldMeshBuilder();
  mb.addTriangulatedZ(makeSlicePoly(0), dimplePolys, 0, false);
  for (const dp of dimplePolys) {
    mb.addWallLoop(dp, 0, dimpleD, true);
    mb.addTriangulatedZ(dp, [], dimpleD, false);
  }
  for (let i = 0; i < zLevels.length - 1; i++) {
    addLoftWallLoop(mb, makeSlicePoly(zLevels[i]), makeSlicePoly(zLevels[i + 1]), zLevels[i], zLevels[i + 1], false);
  }
  mb.addTriangulatedZ(makeSlicePoly(zTop), [], zTop, true);
  mb.ensureOutwardWinding();
  return { mesh: mb, flatDist, zTop, dimpleCount: dimplePolys.length };
}

/**
 * Builds a 100% support-free, watertight M3 Set-Screw D-Bore Axial Locking Collar with an integrated
 * stepped inner-race thrust nose (<= mainBearingSafeLandR) so the collar presses EXCLUSIVELY against
 * a bearing's rotating inner race with ZERO contact on the stationary outer race, seal, or housing rim!
 *
 * Local frame:
 *   - z = 0 .. bodyW (7.0 mm): main collar body w/ captive top-drop M3 hex-nut slot & bridged radial M3×8 passage
 *   - z = bodyW .. bodyW + noseH: stepped circular inner-race thrust nose (prints straight UP, 0° overhang!)
 *   - D-flat & radial M3 set-screw boss lie on +x.
 */
export function buildDriveShaftLockCollarMesh(kin) {
  const cs = kin.driveShaftCollarSpec;
  const collarW = cs.bodyW;
  const noseH = cs.noseH;
  const boreR = kin.shaftSnugR;
  const flatX = cs.flatX;
  const m3NutHY = kin.m3HexAF * 0.5;
  const m3ScrewHW = 1.75;
  const xNut0 = cs.xNut0;
  const xNut1 = cs.xNut1;
  const colOutR = cs.colOutR;
  const bossHalfY = cs.bossHalfY;
  const bossX = cs.bossX;
  const rNose = cs.rNose;
  const noseChamf = Math.min(0.25, Math.max(0.08, (rNose - boreR) * 0.30));
  const zNoseChamf = collarW + Math.max(0.25, noseH - noseChamf);
  const zNoseTop = collarW + noseH;

  const zNutFloor = 0.8;
  const zScrewBot = 1.9;
  const zScrewTop = zScrewBot + m3ScrewHW * 2; // 5.4 mm (center z = 3.65 mm)

  const aBoss = Math.atan2(bossHalfY, bossX);
  const colArcPts = [];
  const arcSegs = 32;
  for (let i = 0; i <= arcSegs; i++) {
    const a = aBoss + (i / arcSegs) * (Math.PI * 2 - 2 * aBoss);
    colArcPts.push({ x: Math.cos(a) * colOutR, y: Math.sin(a) * colOutR });
  }
  const colOuterSolid = ensureCCW2D([
    ...colArcPts,
    { x: bossX, y: -m3ScrewHW },
    { x: bossX, y: +m3ScrewHW }
  ]);

  const dAlpha = Math.acos(Math.max(-0.99, Math.min(0.99, flatX / boreR)));
  const dArcPts = [];
  const boreSegs = 32;
  for (let i = 0; i <= boreSegs; i++) {
    const a = dAlpha + (i / boreSegs) * (Math.PI * 2 - 2 * dAlpha);
    dArcPts.push({ x: Math.cos(a) * boreR, y: Math.sin(a) * boreR });
  }
  const dFlatY = Math.sin(dAlpha) * boreR;
  const useFlatSplits = dFlatY > m3ScrewHW + 0.15;
  const colBoreClosed = ensureCCW2D(useFlatSplits
    ? [...dArcPts, { x: flatX, y: -m3ScrewHW }, { x: flatX, y: +m3ScrewHW }]
    : dArcPts
  );

  const nutSlotPoly = ensureCCW2D([
    { x: xNut0, y: -m3NutHY },
    { x: xNut1, y: -m3NutHY },
    { x: xNut1, y: -m3ScrewHW },
    { x: xNut1, y: +m3ScrewHW },
    { x: xNut1, y: +m3NutHY },
    { x: xNut0, y: +m3NutHY },
    { x: xNut0, y: +m3ScrewHW },
    { x: xNut0, y: -m3ScrewHW }
  ]);

  const colScrewBandPoly = ensureCCW2D([
    ...colArcPts,
    { x: bossX, y: -m3ScrewHW },
    { x: xNut1, y: -m3ScrewHW },
    { x: xNut1, y: -m3NutHY },
    { x: xNut0, y: -m3NutHY },
    { x: xNut0, y: -m3ScrewHW },
    ...(useFlatSplits ? [{ x: flatX, y: -m3ScrewHW }] : []),
    ...dArcPts.slice().reverse(),
    ...(useFlatSplits ? [{ x: flatX, y: +m3ScrewHW }] : []),
    { x: xNut0, y: +m3ScrewHW },
    { x: xNut0, y: +m3NutHY },
    { x: xNut1, y: +m3NutHY },
    { x: xNut1, y: +m3ScrewHW },
    { x: bossX, y: +m3ScrewHW }
  ]);

  const screwOuterCap = ensureCCW2D([
    { x: xNut1, y: -m3ScrewHW }, { x: bossX, y: -m3ScrewHW },
    { x: bossX, y: +m3ScrewHW }, { x: xNut1, y: +m3ScrewHW }
  ]);
  const screwInnerCap = ensureCCW2D(useFlatSplits
    ? [
        { x: flatX, y: -m3ScrewHW }, { x: xNut0, y: -m3ScrewHW },
        { x: xNut0, y: +m3ScrewHW }, { x: flatX, y: +m3ScrewHW }
      ]
    : [
        dArcPts[boreSegs], { x: xNut0, y: -m3ScrewHW },
        { x: xNut0, y: +m3ScrewHW }, dArcPts[0]
      ]
  );

  const noseOuter = makeCircle2D(0, 0, rNose, 36);
  const noseTip = makeCircle2D(0, 0, Math.max(boreR + 0.30, rNose - noseChamf), 36);

  const colMb = new ManifoldMeshBuilder();
  // Layer 0 [0 .. zNutFloor]: Solid base with D-flat bore
  colMb.addTriangulatedZ(colOuterSolid, [colBoreClosed], 0, false);
  colMb.addWallLoop(colOuterSolid, 0, zNutFloor, false);
  colMb.addWallLoop(colBoreClosed, 0, zNutFloor, true);

  // Step at zNutFloor: Top-drop captive M3 hex-nut pocket opens UPWARD (+z)
  colMb.addTriangulatedZ(nutSlotPoly, [], zNutFloor, true);

  // Layer 1 [zNutFloor .. zScrewBot]: Nut pocket + D-flat bore below radial M3 set-screw channel
  colMb.addWallLoop(colOuterSolid, zNutFloor, zScrewBot, false);
  colMb.addWallLoop(colBoreClosed, zNutFloor, zScrewBot, true);
  colMb.addWallLoop(nutSlotPoly, zNutFloor, zScrewBot, true);

  // Step at zScrewBot: Radial M3 set-screw passage opens (+z)
  colMb.addTriangulatedZ(screwOuterCap, [], zScrewBot, true);
  colMb.addTriangulatedZ(screwInnerCap, [], zScrewBot, true);

  // Layer 2 [zScrewBot .. zScrewTop]: Continuous radial set-screw passage connecting outer boss -> nut -> D-flat!
  colMb.addWallLoop(colScrewBandPoly, zScrewBot, zScrewTop, false);

  // Step at zScrewTop: Tiny 3.5 mm radial set-screw ceilings bridge cleanly closed (-z, zero supports!)
  colMb.addTriangulatedZ(screwOuterCap, [], zScrewTop, false);
  colMb.addTriangulatedZ(screwInnerCap, [], zScrewTop, false);

  // Layer 3 [zScrewTop .. collarW]: Upper collar walls + open top-drop M3 nut pocket
  colMb.addWallLoop(colOuterSolid, zScrewTop, collarW, false);
  colMb.addWallLoop(nutSlotPoly, zScrewTop, collarW, true);
  colMb.addTriangulatedZ(colOuterSolid, [noseOuter, nutSlotPoly], collarW, true);

  // Layer 4 [collarW .. zNoseTop]: Raised stepped inner-race thrust nose (strictly <= mainBearingSafeLandR!)
  colMb.addWallLoop(noseOuter, collarW, zNoseChamf, false);
  addLoftWallLoop(colMb, noseOuter, noseTip, zNoseChamf, zNoseTop, false);
  colMb.addWallLoop(colBoreClosed, zScrewTop, zNoseTop, true);
  colMb.addTriangulatedZ(noseTip, [colBoreClosed], zNoseTop, true);

  colMb.ensureOutwardWinding();
  colMb.shiftToBedOrigin(false);
  return colMb;
}

/**
 * Builds the 100% support-free ONE-PIECE compact P6 smooth idler (624ZZ, Ø18.0 mm groove / Ø21.8 mm flange):
 *   - Mirror-symmetric 44.4° angled/chamfered flanges on BOTH sides (-X & +X) framing a dead-centered 6.30 mm belt track!
 *   - Dead-centered 624ZZ bearing pocket (X = -2.50..+2.50) w/ recessed 45° snap-fit retention lip (ZERO separate 09i ring!)
 */
export function buildCompactP6OnePieceIdlerMesh(st, kin) {
  const p6 = kin.symIdler.p6;
  const mb = new ManifoldMeshBuilder();
  const rGroove = st.r;
  const flR = p6.flangeR;
  const flRim = p6.flangeRim || 0.70;
  const flBevel = p6.flangeBevel || Number((flR - rGroove + 0.04).toFixed(2));
  const flatW = p6.beltTrackW || 6.30;
  const totalW = p6.totalW;
  const floorH = p6.floorH;
  const boreR = p6.boreR;
  const pocketR = p6.absBearingPocketR;
  const lipM = p6.snapMetrics;
  const ch = Math.min(0.25, flRim * 0.40);
  const zBotBevelEnd = Number((flRim + flBevel).toFixed(3));
  const zTopBevelStart = Number((zBotBevelEnd + flatW).toFixed(3));
  const zTopRimStart = Number((totalW - flRim).toFixed(3));
  const zBearingTop = Number((floorH + p6.bearingW).toFixed(3));

  const prof = [
    { r: boreR, z: 0 },
    { r: flR - ch, z: 0 },
    { r: flR, z: ch },
    { r: flR, z: flRim },
    { r: rGroove, z: zBotBevelEnd },
    { r: rGroove, z: zTopBevelStart },
    { r: flR, z: zTopRimStart },
    { r: flR, z: totalW - ch },
    { r: flR - ch, z: totalW }
  ];

  if (lipM && lipM.active) {
    const zLipTop = Number(Math.min(totalW - 0.30, zBearingTop + lipM.totalH).toFixed(3));
    const entryChamf = Math.min(0.25, Math.max(0.10, totalW - zLipTop - 0.10));
    const rMouth = Math.min(flR - ch - 0.40, lipM.entryR + entryChamf);
    if (totalW - zLipTop > 0.25) {
      prof.push(
        { r: rMouth, z: totalW },
        { r: lipM.entryR, z: Number((totalW - entryChamf).toFixed(3)) }
      );
    }
    prof.push(
      { r: lipM.entryR, z: zLipTop },
      { r: lipM.lipR, z: Number((zLipTop - lipM.entryH).toFixed(3)) },
      { r: lipM.lipR, z: Number((zLipTop - lipM.entryH - lipM.crestH).toFixed(3)) },
      { r: pocketR, z: zBearingTop }
    );
  } else {
    prof.push({ r: pocketR, z: totalW });
  }
  prof.push(
    { r: pocketR, z: floorH },
    { r: boreR, z: floorH }
  );

  addRevolveProfile(mb, prof, { segments: 56, closedLoop: true });
  mb.ensureOutwardWinding();
  mb.shiftToBedOrigin(true);
  return mb;
}

/**
 * Builds a 100% support-free, 2-piece symmetric dead-vertical 90° flanged smooth C-belt idler main body:
 *   - Bottom (-X) 90° vertical flange (z = 0..flangeT)
 *   - Tight 6.30 mm (±0.15 mm/side) flat belt track (z = flangeT..flangeT+beltTrackW) — ZERO 45° ramp for the belt to climb!
 *   - Top (+X) stepped centering spigot w/ 45° self-supporting snap retention bead accepting flat right flange ring (09i)!
 *   - Dead-centered 608-2RS bearing pocket (X = -3.50..+3.50) w/ 45° snap-fit retention lip hoop-locked by 09i!
 */
export function buildSymmetricBeltIdlerMesh(st, kin) {
  const si = kin.symIdler;
  const mb = new ManifoldMeshBuilder();
  const isP5 = st.role === 'tensioner';
  const isCompactP6 = Boolean(st.uses624ZZ && si.p6);
  const rGroove = st.r;
  const flR = isCompactP6 ? si.p6.flangeR : (isP5 ? si.p5FlangeR : si.flangeR);
  const rSpigot = isCompactP6 ? si.p6.spigotR : (isP5 ? si.p5SpigotR : si.spigotR);
  const flT = si.flangeT;
  const totalW = si.totalW;
  const zSpigotBase = flT + si.beltTrackW;
  const floorH = isCompactP6 ? si.p6.floorH : si.floorH;
  const boreR = isCompactP6 ? si.p6.boreR : kin.idlerPulleyBoreR;
  const pocketR = isCompactP6 ? si.p6.absBearingPocketR : kin.absBearingPocketR;
  const lipM = isCompactP6 ? si.p6.snapMetrics : si.snapMetrics;
  const ch = 0.35;
  const snapLip = si.ringSnapLip;
  const zBeadBot = Number((zSpigotBase + 0.55).toFixed(3));
  const zBeadTop = Number((zBeadBot + snapLip + 0.25).toFixed(3));
  const topCh = Math.min(0.25, Math.max(0.12, totalW - (zBeadTop + snapLip) - 0.08));

  const prof = [
    { r: boreR, z: 0 },
    { r: flR - ch, z: 0 },
    { r: flR, z: ch },
    { r: flR, z: flT },
    { r: rGroove + 0.12, z: flT },
    { r: rGroove, z: flT + 0.12 },
    { r: rGroove, z: zSpigotBase },
    { r: rSpigot, z: zSpigotBase },
    { r: rSpigot, z: zBeadBot },
    { r: rSpigot + snapLip, z: zBeadBot + snapLip },
    { r: rSpigot + snapLip, z: zBeadTop },
    { r: rSpigot, z: zBeadTop + snapLip },
    { r: rSpigot, z: totalW - topCh },
    { r: rSpigot - topCh, z: totalW }
  ];

  if (lipM && lipM.active) {
    prof.push(
      { r: lipM.entryR, z: totalW },
      { r: lipM.lipR, z: totalW - lipM.entryH },
      { r: lipM.lipR, z: totalW - lipM.entryH - lipM.crestH },
      { r: pocketR, z: totalW - lipM.totalH }
    );
  } else {
    prof.push({ r: pocketR, z: totalW });
  }
  prof.push(
    { r: pocketR, z: floorH },
    { r: boreR, z: floorH }
  );

  addRevolveProfile(mb, prof, { segments: 56, closedLoop: true });
  mb.ensureOutwardWinding();
  mb.shiftToBedOrigin(true);
  return mb;
}

/**
 * Builds the matching flat-printed snap-on +X right belt-retention flange ring (09i) for symmetric smooth idlers:
 *   - Prints dead-flat on Z=0 (1.50 mm thick, 0° overhangs > 45°, ZERO supports!)
 *   - Forms a dead-vertical 90° +X belt flange matching the -X flange (exact 6.30 mm belt track, ZERO lateral belt drift!)
 *   - Snaps positively onto 09a–09h's 45° spigot bead, hoop-locking both the flange and the 608-2RS bearing retention lip!
 */
export function buildSymmetricIdlerRightFlangeMesh(st, kin) {
  const si = kin.symIdler;
  const mb = new ManifoldMeshBuilder();
  const isP5 = st.role === 'tensioner';
  const isCompactP6 = Boolean(st.uses624ZZ && si.p6);
  const flR = isCompactP6 ? si.p6.flangeR : (isP5 ? si.p5FlangeR : si.flangeR);
  const rSpigot = isCompactP6 ? si.p6.spigotR : (isP5 ? si.p5SpigotR : si.spigotR);
  const flT = si.flangeT;
  const ch = 0.35;
  const rBore = rSpigot + si.ringFitTol;
  const snapLip = si.ringSnapLip;
  const rRecess = rBore + snapLip + 0.03;
  const zGrooveBot = 0.50;
  const zGrooveTop = 1.00;
  const rRamp = rRecess - rBore; // Exact 45.0° ramp height!

  const prof = [
    { r: rBore + 0.20, z: 0 },
    { r: flR - 0.12, z: 0 },
    { r: flR, z: 0.12 },
    { r: flR, z: flT - ch },
    { r: flR - ch, z: flT },
    { r: rBore + 0.18, z: flT },
    { r: rBore, z: flT - 0.18 },
    { r: rBore, z: Math.min(flT - 0.20, zGrooveTop + rRamp) },
    { r: rRecess, z: zGrooveTop },
    { r: rRecess, z: zGrooveBot },
    { r: rBore, z: Math.max(0.22, zGrooveBot - rRamp) },
    { r: rBore, z: 0.20 }
  ];

  addRevolveProfile(mb, prof, { segments: 56, closedLoop: true });
  mb.ensureOutwardWinding();
  mb.shiftToBedOrigin(true);
  return mb;
}

export function buildBladeAndRollers(params, kin) {
  const parts = [];

  // Kinematic spin speeds relative to P_drive shaft (1.0 rad/s):
  // Front cutting span cuts DOWNWARD (-Z) into the worktable (+X right-hand CCW = +spin on blade).
  // Because the flipped C-belt meshes on its TOOTHED EXTERIOR with exterior P_drive (CCW = +1.0),
  // P_drive spins the SAME (+) direction as the blade, while all 8 interior smooth idlers spin OPPOSITE (-)!
  const bladeSpinRatio = kin.driveBeltPulleyR / kin.bladeR;
  const idlerSpinRatio = kin.driveBeltPulleyR / kin.idlerBeltPitchR;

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
  // 2. NON-PRINTED REFERENCE: Flipped GT2-1220mm Primary C-Loop Drive Belt (X = 0)
  //    EXTERIOR face carries BOTH the 2 mm GT2 timing teeth (meshing with exterior P_drive
  //    across ~205°!) AND the center blade slit cradling the diamond ring blade OD!
  //    INTERIOR face is 100% smooth fiberglass backing rolling silently on all 8 smooth idlers!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const outerToothed = ensureCCW2D(cleanPoly2D(kin.primaryBelt.outerToothedLoop || kin.primaryBelt.outerLoop, 1e-3));
    const outerSlitRoot = ensureCCW2D(cleanPoly2D(kin.primaryBelt.outerLoop, 1e-3));
    const innerSmooth = ensureCCW2D(cleanPoly2D(kin.primaryBelt.innerLoop, 1e-3));
    const grooveW = Math.min(kin.primaryBeltW - 2.0, kin.bladeThickness + 0.30);
    const cheekW = Math.max(0.95, (kin.primaryBeltW - grooveW) * 0.5);

    addStackedZLayers(mb, [
      { zLow: 0, zHigh: cheekW, outer: outerToothed, holes: [innerSmooth] },
      { zLow: cheekW, zHigh: kin.primaryBeltW - cheekW, outer: outerSlitRoot, holes: [innerSmooth] },
      { zLow: kin.primaryBeltW - cheekW, zHigh: kin.primaryBeltW, outer: outerToothed, holes: [innerSmooth] }
    ]);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_primary_c_belt',
      name: `Flipped GT2-${kin.nominalPrimaryBeltMm}mm Primary C-Loop Belt (~${Math.round(kin.primaryBelt.perimeterMm)} mm, ${kin.primaryBelt.driveWrapDeg.toFixed(0)}° drive wrap)`,
      category: 'hardware',
      filename: 'ref_primary_c_belt.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0x334155, // Matte dark charcoal rubber (MECCANIXITY Black GT-2, readable against ABS-Black pulleys!)
      roughness: 0.72,
      metalness: 0.05,
      assemblyTransform: {
        position: [-kin.primaryBeltW * 0.5, 0, 0],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [-42, 0, 0]
    }));
  }

  // =========================================================================
  // 3. PRINTABLE: High-and-Dry Rear EXTERIOR TOOTHED Main Drive Gear (P_drive at X = 0)
  //    Sits OUTSIDE the C-loop (CCW omega-wrap between smooth idlers P7 & P8) and meshes
  //    directly with the belt's toothed exterior face across ~205° (~28-29 teeth engaged!).
  //    Integrated inner-race standoff hub reaches straight to spineInnerX!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const fl = kin.driveFlangeBot;
    const beltSlotW = kin.driveBeltSlotW;
    const pulleyBodyW = kin.drivePulleyBodyW;
    const beltCenterZ = kin.driveBeltCenterZ;
    const hubExtend = Math.max(1.8, (kin.spineInnerX + 0.15) - (pulleyBodyW - beltCenterZ));
    const boreR = kin.shaftSnugR;
    const outerToothR = kin.driveBeltPulleyR - 0.254;
    const flangeMargin = Math.max(1.8, kin.driveBeltFlangeR - outerToothR);
    const hubR = Math.max(
      boreR + 1.20,
      Math.min(kin.mainBearingSafeLandR, params.bearingID * 0.5 + 2.2, params.bearingOD * 0.5 - 1.6, outerToothR - 2.2)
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
      topFlangeBevel: kin.driveTopBevel,
      topFlangeRim: kin.driveTopRim,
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
        position: [-beltCenterZ, kin.pDrive.y, kin.pDrive.z],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: [-24, 16, 0],
      animation: {
        axis: 'z',
        pivot: [0, 0, beltCenterZ],
        speedMultiplier: +1.0
      },
      printOrientationNote: `ABS — Black (40101). Print flat on Z=0 (0.16 mm layers, 5 walls, 40% infill, ZERO supports — 45° self-supporting top flange!). Exterior ${kin.driveBeltTeeth}T GT2 toothed drive gear engages ~${kin.primaryDriveEngagedTeeth} belt teeth via twin smooth omega-wrap idlers P7 & P8; integral +X hub centers it against the right spine bearing while 07b_drive_pulley_left_spacer bridges to the left outboard bearing.`
    }));

    // 3b. Printable Left Inner-Race Spacer for P_drive (bridges -X face of drive gear through left bridge lip to outboard bearing inner race!)
    {
      const xOutboardBearFace = kin.leftBridgeInnerX - kin.leftBridgeWall;
      const xPulleyLeftFace = -beltCenterZ;
      const spacerLen = Math.max(1.8, xPulleyLeftFace - xOutboardBearFace - 0.1);
      const spacerOutR = Math.max(kin.shaftSnugR + 1.05, Math.min(hubR, kin.driveCenterBoreR - 0.35));
      const spMb = new ManifoldMeshBuilder();
      addTube(spMb, 0, 0, 0, spacerLen, spacerOutR, kin.shaftSnugR, 32, 0.25, 0.15);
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
    const beltSlotW = kin.drivenBeltSlotW;
    const flangeT = kin.drivenFlangeBot;
    const hubH = kin.drivenPulleyHubH;
    const hubR = Math.min(kin.drivenPulleyPitchR - 3.5, Math.max(kin.shaftSnugR + 6.0, 11.0));
    addToothedPulley(mb, {
      teeth: params.drivenPulleyTeeth,
      pitch: 2.0,
      toothDepth: params.gt2ToothDepth,
      toothClearance: params.gt2ToothClearance,
      beltWidth: beltSlotW,
      flangeThick: flangeT,
      topFlangeBevel: kin.drivenTopBevel,
      topFlangeRim: kin.drivenTopRim,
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

    const localBeltCenterZ = kin.drivenBeltCenterZ;
    const drivenPulleyStartX = kin.beltPlaneX - localBeltCenterZ;
    const drivenPulleyEndX = drivenPulleyStartX + (kin.drivenPulleyBodyW + hubH);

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
        speedMultiplier: +1.0
      },
      printOrientationNote: 'ABS — Black (40101). Print flat on Z=0 at 0.16 mm layers (5 walls, 40% infill) for crisp GT2 teeth. Integrated D-flat bore locks positive motor torque directly onto the horizontally-printed ABS-GF 08e_main_drive_shaft.stl.'
    }));

    // 4b. Printable Outer Bearing Inner-Race Spacer (08b_driven_pulley_spacer.stl)
    //     Eliminates the axial gap between outer drive bearing (spineOuterX) and 08_driven_gt2_pulley!
    {
      const xBearFace = kin.spineOuterX - 0.15;
      const spacerLen = Math.max(1.8, drivenPulleyStartX - xBearFace - 0.05);
      const spOuterR = Math.max(
        kin.shaftSnugR + 1.20,
        Math.min(kin.mainBearingSafeLandR, params.bearingID * 0.5 + 2.2, params.bearingOD * 0.5 - 1.6)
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

    // 4c. Printable Twin Stepped-Nose M3 Set-Screw D-Bore Axial Shaft Locking Collars (08c right + 08d left!)
    //     Integrated Ø11.3 mm stepped inner-race thrust nose presses EXCLUSIVELY against the bearing inner race
    //     (zero outer-race, rubber-seal, or snap-lip housing rub!) while captive M3 nut + radial M3×8 SHCS
    //     lock positively onto the shaft D-flat dimples — ZERO axial walk, ZERO CA glue!
    {
      const cs = kin.driveShaftCollarSpec;
      const colMbRight = buildDriveShaftLockCollarMesh(kin);
      const colMbLeft = buildDriveShaftLockCollarMesh(kin);

      parts.push(createPart({
        id: 'drive_shaft_collar',
        name: `Main Drive Shaft Right M3 Set-Screw Locking Collar (Stepped Ø${(cs.rNose * 2).toFixed(1)} mm Nose)`,
        category: 'drive',
        filename: '08c_drive_shaft_collar_right.stl',
        mesh: colMbRight,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Heat-safe zero-creep ABS locking collar with stepped inner-race thrust nose, captive M3 nut & radial set-screw pressing directly onto the shaft D-flat (zero CA glue!).', { alt: true }),
        assemblyTransform: {
          position: [cs.rightOuterX, kin.pDrive.y, kin.pDrive.z],
          rotation: [Math.PI, -Math.PI * 0.5, 0]
        },
        explodedOffset: [74, 0, 0],
        animation: {
          axis: 'z',
          pivot: [0, 0, cs.totalW * 0.5],
          speedMultiplier: -1.0
        },
        printOrientationNote: `ABS — Black (40101). Print flat on Z=0 (100% walls, stepped Ø${(cs.rNose * 2).toFixed(1)} mm thrust nose UP, ZERO supports!). Identical to 08d: orient nose-inward (-X) against the 60T pulley hub, drop an M3 hex nut into the top slot, and snug an M3×8 SHCS straight into the molded D-flat lock dimple on 08e_main_drive_shaft.stl.`
      }));

      parts.push(createPart({
        id: 'drive_shaft_left_collar',
        name: `Main Drive Shaft Left M3 Set-Screw Locking Collar (Stepped Ø${(cs.rNose * 2).toFixed(1)} mm Nose)`,
        category: 'drive',
        filename: '08d_drive_shaft_collar_left.stl',
        mesh: colMbLeft,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Twin outboard stepped-nose M3 locking collar reaches cleanly inside the left-bridge snap-fit pocket to press ONLY on the rotating bearing inner race (zero outer-race or housing rub!).', { alt: true }),
        assemblyTransform: {
          position: [cs.leftOuterX, kin.pDrive.y, kin.pDrive.z],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [-86, 0, 0],
        animation: {
          axis: 'z',
          pivot: [0, 0, cs.totalW * 0.5],
          speedMultiplier: +1.0
        },
        printOrientationNote: `ABS — Black (40101). Print flat on Z=0 (100% walls, stepped Ø${(cs.rNose * 2).toFixed(1)} mm × ${cs.noseH.toFixed(1)} mm thrust nose UP, ZERO supports!). Identical to 08c: orient nose-inward (+X) so it contacts ONLY the ${params.bearingName} inner race while holding the wide collar clear of the outer race & bridge rim.`
      }));
    }
  }

  // =========================================================================
  // 5. PRINTABLE: 8x Symmetric Dead-Vertical 90° Flanged Primary C-Belt Idler Pulleys (P1–P8)
  //    + 8x Snap-On Flat Right Retention Flange Rings (09i_p1..p8)
  //    Because the 1220 mm GT2 belt is flipped (toothed+slitted side OUTWARD), ALL 8 interior C-loop
  //    idlers roll silently on the smooth fiberglass back inside an EXACT 6.30 mm (±0.15 mm/side!)
  //    symmetric 90° vertical-flange groove with ZERO 45° ramp for the belt to climb off-center!
  //    Every 608-2RS bearing sits dead-centered on X=0 and is hoop-locked by the snap-on 09i ring!
  // =========================================================================
  const si = kin.symIdler;
  const useSymIdler = Boolean(si && si.enabled);
  const buildBeltIdlerMesh = (st) => {
    if (st.uses624ZZ && si && si.p6 && !useSymIdler) {
      return buildCompactP6OnePieceIdlerMesh(st, kin);
    }
    if (useSymIdler && !st.toothed) {
      return buildSymmetricBeltIdlerMesh(st, kin);
    }
    const mb = new ManifoldMeshBuilder();
    const w = kin.beltPulleyWidth;
    const pocketDepth = kin.idlerPocketDepth;
    const snapLip = kin.mainBearingSnapLip;
    if (st.toothed) {
      const beltSlotW = Math.max(kin.primaryBeltW + 0.6, w - kin.idlerFlangeBot - kin.idlerTopBevel - kin.idlerTopRim);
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
        flangeThick: kin.idlerFlangeBot,
        topFlangeBevel: kin.idlerTopBevel,
        topFlangeRim: kin.idlerTopRim,
        flangeMargin,
        boreR: kin.idlerPulleyBoreR,
        bearingPocketR: kin.absBearingPocketR,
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
        bottomFlangeThick: kin.idlerFlangeBot,
        topFlangeBevel: kin.idlerTopBevel,
        topFlangeRim: kin.idlerTopRim,
        grooveType: 'flat',
        boreR: kin.idlerPulleyBoreR,
        bearingPocketR: kin.absBearingPocketR,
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
    { st: kin.p6, code: '09f', pNum: 6, exp: [-30, -22, 26],  alt: false },
    { st: kin.p7, code: '09g', pNum: 7, exp: [-30, 24, 24],   alt: true  },
    { st: kin.p8, code: '09h', pNum: 8, exp: [-30, 24, -6],   alt: true  },
    ...(kin.p9 ? [{ st: kin.p9, code: '09j', pNum: 9, exp: [-30, 22, 34], alt: false }] : [])
  ];

  const idlerMeshCache = new Map();
  const flangeMeshCache = new Map();
  const absShrinkTag = params.absBearingShrinkagePct > 0.01
    ? ` Bearing pocket includes +${params.absBearingShrinkagePct.toFixed(1)}% ABS cooling shrinkage comp.`
    : '';
  const activeBeltCenterZ = useSymIdler ? si.beltCenterZ : kin.idlerBeltCenterZ;
  idlerStations.forEach(({ st, code, pNum, exp, alt }) => {
    const isP5 = st.role === 'tensioner';
    const isCompactP6 = Boolean(st.uses624ZZ && si.p6);
    const stBearingName = isCompactP6 ? si.p6.bearingName : params.bearingName;
    const stPocketR = isCompactP6 ? si.p6.absBearingPocketR : kin.absBearingPocketR;
    const stBeltCenterZ = isCompactP6 ? si.p6.beltCenterZ : activeBeltCenterZ;
    const effFlangeR = useSymIdler ? (isCompactP6 ? si.p6.flangeR : (isP5 ? si.p5FlangeR : si.flangeR)) : st.rFlange;
    const cacheKey = `${useSymIdler ? 'SYM' : 'BEV'}|${isCompactP6 ? '624' : 'MAIN'}|${st.toothed ? 'T' : 'S'}|${st.teeth || 0}|${st.r.toFixed(4)}|${effFlangeR.toFixed(4)}|${stPocketR.toFixed(4)}|${kin.mainBearingSnapLip.toFixed(3)}`;
    let mesh = idlerMeshCache.get(cacheKey);
    if (!mesh) {
      mesh = buildBeltIdlerMesh(st);
      idlerMeshCache.set(cacheKey, mesh);
    }
    const hasSnap = (isCompactP6 ? kin.miniBearingSnapLip : kin.mainBearingSnapLip) > 0.01;
    const isCustomSize = isCompactP6 || (isP5 && Math.abs(st.r - kin.idlerBeltPulleyR) > 0.05);
    const diaTag = isCustomSize ? `Ø${(st.r * 2).toFixed(1)} mm, ` : '';
    const stSpinRatio = kin.driveBeltPulleyR / (st.rp || kin.idlerBeltPitchR);
    parts.push(createPart({
      id: st.id,
      name: `${st.name} (${diaTag}${useSymIdler ? '90° Sym. Flange, ' : (isCompactP6 ? 'One-Piece Sym. Chamfer, ' : '')}${stBearingName}${hasSnap ? ', Snap-Fit' : ''})`,
      category: 'drive',
      filename: `${code}_${st.id}.stl`,
      mesh,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_BLACK', isCompactP6
        ? 'Ultra-compact one-piece Ø18 mm smooth return idler over on-hand 624ZZ (4×13×5 mm) with mirror-symmetric 44.4° chamfered flanges on BOTH sides and dead-centered belt & bearing on X=0 (ZERO supports, ZERO separate flange ring!).'
        : 'Smooth fiber-free one-piece flanged idler (zero C-belt abrasion) with 45° self-supporting top flange & snap-fit bearing pocket (ZERO supports, ZERO separate flange ring!).', { alt }),
      assemblyTransform: {
        position: [-stBeltCenterZ, st.y, st.z],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: exp,
      animation: {
        axis: 'z',
        pivot: [0, 0, stBeltCenterZ],
        speedMultiplier: -stSpinRatio
      },
      printOrientationNote: useSymIdler
        ? `ABS — Black (40101). Print flat on Z=0 at 0.16 mm layers, 4 walls (ZERO supports!). Snap one ${stBearingName} bearing into the dead-centered Ø${(stPocketR * 2).toFixed(2)} mm pocket, then press matching 09i_idler_right_flange_p${pNum}.stl flat onto the +X 45° snap spigot to form an exact ${si.beltTrackW.toFixed(1)} mm dead-vertical 90° belt track and hoop-lock the bearing!${pNum === 9 ? ' (Identical to standard P1–P4/P7–P8 idlers — reuse your existing old P6 608-2RS idler directly here!)' : ''}${absShrinkTag}`
        : (isCompactP6
            ? `ABS — Black (40101). Print ONE-PIECE flat on Z=0 at 0.16 mm layers, 4 walls (symmetric 44.4° chamfered flanges on BOTH sides & dead-centered 624ZZ snap-fit pocket — ZERO supports!). Snap one 624ZZ bearing into the Ø${(stPocketR * 2).toFixed(2)} mm pocket from the +X mouth until it clicks past the retention lip.${absShrinkTag}`
            : `ABS — Black (40101). Print ONE-PIECE flat on Z=0 at 0.16 mm layers, 4 walls (45° self-supporting top flange & snap-fit pocket UP — ZERO supports!). Smooth flanged idler rolls silently on the smooth fiberglass backing of the flipped GT2 belt.${absShrinkTag}`)
    }));

    // 5b. Matching Snap-On Flat +X Right Retention Flange Ring (09i_p1..p9)
    if (useSymIdler && !st.toothed) {
      const flKey = `FL|${isCompactP6 ? '624' : 'MAIN'}|${st.r.toFixed(4)}|${effFlangeR.toFixed(4)}`;
      let flMesh = flangeMeshCache.get(flKey);
      if (!flMesh) {
        flMesh = buildSymmetricIdlerRightFlangeMesh(st, kin);
        flangeMeshCache.set(flKey, flMesh);
      }
      parts.push(createPart({
        id: `idler_right_flange_p${pNum}`,
        name: `Snap-On 90° Right Belt Flange Ring (P${pNum}${isCustomSize ? `, Ø${(st.r * 2).toFixed(1)} mm` : ''})`,
        category: 'drive',
        filename: `09i_idler_right_flange_p${pNum}.stl`,
        mesh: flMesh,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Dead-vertical 90° +X flange eliminates the 45° belt-climb ramp on smooth idlers so the 6.0 mm GT2 belt stays locked within ±0.15 mm of centerline, while hoop-locking the bearing snap lip.', { alt: !alt }),
        assemblyTransform: {
          position: [si.beltTrackW * 0.5, st.y, st.z],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [exp[0] * 0.65, exp[1], exp[2]],
        animation: {
          axis: 'z',
          pivot: [0, 0, si.flangeT * 0.5],
          speedMultiplier: -stSpinRatio
        },
        printOrientationNote: `ABS — Black (40101). Print DEAD-FLAT on Z=0 (0.16 mm layers, 100% walls, ZERO supports!). After snapping the ${stBearingName} bearing into ${code}_${st.id}.stl, press this ring straight down onto the +X spigot until it clicks flush against the belt shoulder.${isCustomSize ? '' : ' All standard 608-2RS right flange rings are 100% identical & interchangeable.'}`
      }));
    }
  });

  // =========================================================================
  // 6. PRINTABLE: Idler Bearing Inner-Race Standoffs OR Stepped Bearing->M4 Axle Bushings + Cap Washers
  //    P_drive integrates its inner-race standoff boss directly into 07_primary_belt_drive_pulley.stl.
  //    Bearing seated position accounts automatically for the symmetric dead-centered bearing pocket (`si.bearingRightX`)!
  // =========================================================================
  const pulleyRightX = useSymIdler ? si.pulleyRightX : (kin.beltPulleyWidth - kin.idlerBeltCenterZ);
  const pulleyLeftX = useSymIdler ? si.pulleyLeftX : (-kin.idlerBeltCenterZ);
  const activeBearingRightOffset = useSymIdler ? si.bearingRightOffset : kin.idlerBearingRightOffset;
  if (kin.useIdlerBushing) {
    const bearingRightX = pulleyRightX - activeBearingRightOffset;
    const bearingLeftX = bearingRightX - params.bearingWidth;
    const xBridgeFace = kin.leftBridgeInnerX + 0.05;
    const capThick = Math.max(1.8, bearingLeftX - xBridgeFace);

    const rBore = kin.idlerAxleClearanceR;
    const rBarrel = Math.max(
      rBore + 0.9,
      params.bearingID * 0.5 + params.shaftPinOffset
    );
    const rFlange = Math.max(
      rBarrel + 0.85,
      Math.min(kin.mainBearingSafeLandR, params.bearingID * 0.5 + 2.0, params.bearingOD * 0.5 - 1.5)
    );
    const rCapOut = Math.max(rBore + 1.3, Math.min(rFlange, kin.idlerPulleyBoreR - 0.45));
    const barrelLen = Math.max(2.0, params.bearingWidth - 0.25);

    idlerStations.forEach(({ st, pNum, exp }, idx) => {
      const targetWallX = st.role === 'tensioner' ? (kin.spineInnerX - 0.35) : kin.spineInnerX;
      const wallFaceX = targetWallX - 0.05;
      // Compact 624ZZ P6 (4 mm bore direct on M4×30!) uses twin identical stepped M4 inner-race sleeves (Ø5.86 mm nose <= Ø6.10 mm 624ZZ land)!
      if (st.uses624ZZ && si.p6) {
        const p6RightBearX = si.p6.bearingRightX;
        const p6LeftBearX = si.p6.bearingLeftX;
        const p6SleeveLen = Number(Math.min(wallFaceX - p6RightBearX, p6LeftBearX - xBridgeFace).toFixed(3));
        const p6OuterGap = Math.min(wallFaceX - si.p6.pulleyRightX, si.p6.pulleyLeftX - xBridgeFace);
        const rP6Nose = kin.miniBearingSafeLandR; // Verified Ø5.86 mm <= Ø6.10 mm 624ZZ inner-race land!
        const rP6Base = p6OuterGap < 2.6 ? 3.78 : 4.60;
        const baseH = p6OuterGap < 2.6 ? 0.90 : 1.40;
        const bevH = p6OuterGap < 2.6 ? 0.85 : 1.20;
        const buildP6Sleeve = () => {
          const sm = new ManifoldMeshBuilder();
          addRevolveProfile(sm, [
            { r: rBore, z: 0 },
            { r: rP6Base - 0.20, z: 0 },
            { r: rP6Base, z: 0.20 },
            { r: rP6Base, z: baseH },
            { r: rP6Nose, z: baseH + bevH },
            { r: rP6Nose, z: p6SleeveLen - 0.15 },
            { r: rP6Nose - 0.15, z: p6SleeveLen },
            { r: rBore, z: p6SleeveLen }
          ], { segments: 36, closedLoop: true });
          sm.ensureOutwardWinding();
          sm.shiftToBedOrigin(true);
          return sm;
        };
        const p6RightSleeve = buildP6Sleeve();
        const p6LeftSleeve = buildP6Sleeve();

        parts.push(createPart({
          id: `idler_bushing_${idx + 1}`,
          name: `Compact P6 624ZZ Right Inner-Race Sleeve (${p6SleeveLen.toFixed(1)} mm)`,
          category: 'drive',
          filename: `10a_idler_bushing_p${pNum}.stl`,
          mesh: p6RightSleeve,
          printable: true,
          qty: 1,
          ...partFilamentSpec('ABS_BLACK', 'Zero-creep stepped ABS sleeve clamps the compact 624ZZ P6 bearing inner race cleanly on M4×30 (Ø5.86 mm nose clears 624ZZ shields!).', { alt: true }),
          assemblyTransform: {
            position: [wallFaceX, st.y, st.z],
            rotation: [0, -Math.PI * 0.5, 0]
          },
          explodedOffset: [exp[0] * 0.4, exp[1], exp[2]],
          printOrientationNote: `ABS — Black (40101). Print flat on Z=0 (100% walls, wide Ø${(rP6Base * 2).toFixed(1)} mm flange down — ZERO supports!). Identical & interchangeable with 10b_idler_cap_washer_p6.stl.`
        }));

        parts.push(createPart({
          id: `idler_cap_washer_${idx + 1}`,
          name: `Compact P6 624ZZ Left Bridge Sleeve (${p6SleeveLen.toFixed(1)} mm)`,
          category: 'drive',
          filename: `10b_idler_cap_washer_p${pNum}.stl`,
          mesh: p6LeftSleeve,
          printable: true,
          qty: 1,
          ...partFilamentSpec('ABS_BLACK', 'Zero-creep stepped ABS sleeve clamps the compact 624ZZ P6 bearing inner race cleanly in double shear.', { alt: true }),
          assemblyTransform: {
            position: [xBridgeFace, st.y, st.z],
            rotation: [0, Math.PI * 0.5, 0]
          },
          explodedOffset: [exp[0] - 18, exp[1], exp[2]],
          printOrientationNote: `ABS — Black (40101). Print flat on Z=0 (100% walls, wide Ø${(rP6Base * 2).toFixed(1)} mm flange down — ZERO supports!). Identical & interchangeable with 10a_idler_bushing_p6.stl.`
        }));
        return;
      }

      const flangeH = Math.max(1.4, wallFaceX - bearingRightX);
      const totalLen = flangeH + barrelLen;
      const isWetSump = pNum === 2 || pNum === 3; // Submerged sump idlers P2 & P3 get wide labyrinth slurry shields!
      const isP5Tensioner = st.role === 'tensioner';
      const rShield = Math.max(rFlange, Math.min(kin.idlerBeltPulleyR - 0.8, kin.bearingPocketR - 0.4));
      const shieldH = Math.min(1.0, Math.max(0.7, (wallFaceX - pulleyRightX) - 0.45));

      // 6a. Stepped Bearing->M4 Axle Bushing:
      //     - P2/P3: wide labyrinth slurry shield
      //     - P5 (0.35 mm shorter tensioner bushing): unmistakable 6-sided HEXAGONAL base flange (zero caliper mix-ups!)
      const bmb = new ManifoldMeshBuilder();
      if (isWetSump && rShield > rFlange + 0.8 && shieldH >= 0.7) {
        addRevolveProfile(bmb, [
          { r: rBore, z: 0 },
          { r: rShield - 0.25, z: 0 },
          { r: rShield, z: 0.25 },
          { r: rShield, z: shieldH - 0.2 },
          { r: rShield - 0.2, z: shieldH },
          { r: rFlange, z: shieldH },
          { r: rFlange, z: flangeH - 0.2 },
          { r: rFlange - 0.2, z: flangeH },
          { r: rBarrel, z: flangeH },
          { r: rBarrel, z: totalLen - 0.3 },
          { r: rBarrel - 0.3, z: totalLen },
          { r: rBore, z: totalLen }
        ], { segments: 36, closedLoop: true });
      } else if (isP5Tensioner) {
        const hexAF = Math.max((rBarrel + 0.55) * 2, rFlange * Math.sqrt(3));
        const hexFlange = makeHex2D(0, 0, hexAF, 0);
        const barrelPoly = makeCircle2D(0, 0, rBarrel, 36);
        const barrelTopPoly = makeCircle2D(0, 0, Math.max(rBore + 0.4, rBarrel - 0.3), 36);
        const borePoly = makeCircle2D(0, 0, rBore, 28);
        const zChamf = totalLen - 0.3;
        bmb.addTriangulatedZ(hexFlange, [borePoly], 0, false);
        bmb.addWallLoop(hexFlange, 0, flangeH, false);
        bmb.addTriangulatedZ(hexFlange, [barrelPoly], flangeH, true);
        bmb.addWallLoop(barrelPoly, flangeH, zChamf, false);
        addLoftWallLoop(bmb, barrelPoly, barrelTopPoly, zChamf, totalLen, false);
        bmb.addWallLoop(borePoly, 0, totalLen, true);
        bmb.addTriangulatedZ(barrelTopPoly, [borePoly], totalLen, true);
      } else {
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
      }
      bmb.ensureOutwardWinding();
      bmb.shiftToBedOrigin(true);

      parts.push(createPart({
        id: `idler_bushing_${idx + 1}`,
        name: `Stepped Ø${params.bearingID}→M${Math.round(kin.idlerBoltDia)} Idler Bushing (P${pNum}${isWetSump ? ', Slurry Shield' : (isP5Tensioner ? ', Hex-Flange ID' : '')})`,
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
        printOrientationNote: isWetSump
          ? `ABS — Black (40101). Print flat on Z=0 (100% walls, wide Ø${(rShield * 2).toFixed(1)} mm slurry-shield base down, barrel UP — ZERO supports!). Deflects submerged glass grit away from the ${params.bearingName} seal.`
          : (isP5Tensioner
              ? `ABS — Black (40101). Print flat on Z=0 (100% walls, distinctive 6-sided HEX flange down, Ø${(rBarrel * 2).toFixed(2)} mm press-fit barrel UP — ZERO supports!). Hex flange identifies this 0.35 mm shorter P5 tensioner bushing at a glance.`
              : `ABS — Black (40101). Print flat on Z=0 (100% walls, wide inner-race flange down, Ø${(rBarrel * 2).toFixed(2)} mm press-fit barrel UP — ZERO supports!). Adapts ${params.bearingName} to a double-shear M${Math.round(kin.idlerBoltDia)}×30 bolt.`)
      }));

      // 6b. Double-Shear Left Inner-Race Standoff Spacer (with labyrinth slurry shield on submerged P2 & P3!)
      const cmb = new ManifoldMeshBuilder();
      const leftShieldH = Math.min(1.0, Math.max(0.7, (pulleyLeftX - xBridgeFace) - 0.55));
      if (isWetSump && rShield > rCapOut + 0.8 && leftShieldH >= 0.7) {
        addRevolveProfile(cmb, [
          { r: rBore, z: 0 },
          { r: rShield - 0.25, z: 0 },
          { r: rShield, z: 0.25 },
          { r: rShield, z: leftShieldH - 0.2 },
          { r: rShield - 0.2, z: leftShieldH },
          { r: rCapOut, z: leftShieldH },
          { r: rCapOut, z: capThick - 0.2 },
          { r: rCapOut - 0.2, z: capThick },
          { r: rBore, z: capThick }
        ], { segments: 36, closedLoop: true });
      } else {
        addTube(cmb, 0, 0, 0, capThick, rCapOut, rBore, 32, 0.25, 0.2);
      }
      cmb.ensureOutwardWinding();
      cmb.shiftToBedOrigin(true);

      parts.push(createPart({
        id: `idler_cap_washer_${idx + 1}`,
        name: `Idler M${Math.round(kin.idlerBoltDia)} Left Bridge Spacer (P${pNum}, ${capThick.toFixed(1)} mm${isWetSump ? ', Slurry Shield' : ''})`,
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
        printOrientationNote: isWetSump
          ? `ABS — Black (40101). Print flat on Z=0 (100% walls, wide slurry-shield base down, zero supports!). Shields the submerged ${params.bearingName} bearing seal from abrasive glass grit while clamping the inner race in double shear.`
          : `ABS — Black (40101). Print flat on Z=0 (100% walls, zero supports). Passes cleanly inside the pulley front bore to clamp the bearing inner race against 03b_cframe_left_bridge.stl in double shear.`
      }));
    });
  } else {
    const bearingRightX = pulleyRightX - activeBearingRightOffset;
    const bearingLeftX = bearingRightX - params.bearingWidth;
    const xBridgeFace = kin.leftBridgeInnerX + 0.05;
    const leftSpacerLen = Math.max(1.8, bearingLeftX - xBridgeFace);
    const innerR = kin.idlerAxleClearanceR;
    const outerR = Math.max(
      innerR + 1.25,
      Math.min(kin.mainBearingSafeLandR, params.bearingID * 0.5 + 2.2, params.bearingOD * 0.5 - 1.5)
    );
    const leftOuterR = Math.max(innerR + 1.2, Math.min(outerR, kin.idlerPulleyBoreR - 0.45));

    idlerStations.forEach(({ st, pNum, exp }, idx) => {
      const targetWallX = st.role === 'tensioner' ? (kin.spineInnerX - 0.35) : kin.spineInnerX;
      const spacerLen = Math.max(1.4, targetWallX - bearingRightX - 0.12);
      const mb = new ManifoldMeshBuilder();
      if (st.role === 'tensioner') {
        const hexAF = Math.max((innerR + 0.9) * 2, outerR * Math.sqrt(3));
        mb.addExtrudedPolygonWithHoles(makeHex2D(0, 0, hexAF, 0), [makeCircle2D(0, 0, innerR, 28)], 0, spacerLen);
      } else {
        addTube(mb, 0, 0, 0, spacerLen, outerR, innerR, 32, 0.25, 0.15);
      }
      mb.ensureOutwardWinding();
      mb.shiftToBedOrigin(true);
      parts.push(createPart({
        id: `idler_spacer_${idx + 1}`,
        name: `Belt Idler Right Inner-Race Standoff (P${pNum}, ${spacerLen.toFixed(1)} mm${st.role === 'tensioner' ? ', Hex ID' : ''})`,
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
  // 7. NON-PRINTED REFERENCE: 11x Sealed Bearings & Straddle-Mounted Stainless Drive Shaft
  // =========================================================================
  const makeBearingRef = (id, name, xPos, yPos, zPos, expOffset, bOD = params.bearingOD, bID = params.bearingID, bW = params.bearingWidth) => {
    const mb = new ManifoldMeshBuilder();
    addTube(mb, 0, 0, 0, bW, bOD * 0.5, bID * 0.5, 32, 0.35, 0.25);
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

  // All smooth belt idler bearings (608-2RS for standard idlers + P9, 624ZZ for compact P6!)
  idlerStations.forEach(({ st, exp }, idx) => {
    if (st.uses624ZZ && si.p6) {
      parts.push(makeBearingRef(
        `ref_bearing_idler_${idx + 1}`,
        `Idler Bearing ${st.name} (${si.p6.bearingName})`,
        si.p6.bearingLeftX, st.y, st.z,
        [exp[0] * 0.75, exp[1], exp[2]],
        si.p6.bearingOD, si.p6.bearingID, si.p6.bearingW
      ));
    } else {
      parts.push(makeBearingRef(
        `ref_bearing_idler_${idx + 1}`,
        `Idler Bearing ${st.name} (${params.bearingName})`,
        pulleyRightX - activeBearingRightOffset - params.bearingWidth, st.y, st.z,
        [exp[0] * 0.75, exp[1], exp[2]]
      ));
    }
  });

  // 3D-PRINTABLE: Horizontal ABS-GF Red Straddle-Supported Main D-Flat Drive Shaft (08e_main_drive_shaft.stl)
  // Prints flat on its D-flat at Z=0 so continuous glass-fiber perimeters run end-to-end along the shaft axis
  // (5–8× stronger in torsion & bending than vertical printing!), with 45° bed-side anti-elephant-foot chamfers,
  // 45° end lead-in chamfers, bearing-tuned OD, and 2× molded M3 set-screw axial lock dimples for 08c & 08d!
  {
    const cs = kin.driveShaftCollarSpec;
    const xStart = cs.leftOuterX - 0.5;
    const xEnd = cs.rightOuterX + 0.5;
    const shaftLen = xEnd - xStart;
    const xLeftColCenter = cs.leftScrewX;
    const xRightColCenter = cs.rightScrewX;
    const built = buildPrintableDriveShaftMesh(
      kin.printedDriveShaftR,
      kin.shaftFlatDepth,
      shaftLen,
      [xLeftColCenter - xStart, xRightColCenter - xStart]
    );
    parts.push(createPart({
      id: 'main_drive_shaft',
      name: `Printed Horizontal D-Flat Main Drive Shaft (Ø${(kin.printedDriveShaftR * 2).toFixed(2)} × ${Math.round(shaftLen)} mm)`,
      category: 'drive',
      filename: '08e_main_drive_shaft.stl',
      mesh: built.mesh,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_GF_RED', 'Glass-fiber-reinforced ABS printed HORIZONTALLY along its D-flat (100% walls) aligns continuous fibers along the shaft axis for maximum torsional/bending rigidity, 99°C motor-bay heat resistance, and zero fiber-on-fiber galling against unfilled ABS Black pulleys.', { alt: true }),
      assemblyTransform: {
        position: [xStart, kin.pDrive.y, kin.pDrive.z - built.flatDist],
        rotation: [0, 0, 0]
      },
      explodedOffset: [74, 0, 0],
      animation: {
        axis: 'x',
        pivot: [0, 0, built.flatDist],
        speedMultiplier: +1.0
      },
      printOrientationNote: `ABS-GF — Red (41200). Pre-oriented HORIZONTALLY flat on its full-length D-flat at Z=0 (0.12–0.16 mm layers, 100% walls / 6–8 perimeters, ZERO supports — 45° bottom edge chamfers eliminate elephant's foot!). Continuous end-to-end fibers handle full 775 motor torque; snug the two 08c/08d M3×8 set screws straight into the ${built.dimpleCount}× molded bottom D-flat lock dimples.`
    }));
  }

  return parts;
}
