/**
 * Mechanical Watertight CAD Primitives built directly on ManifoldMeshBuilder (Z-up mm).
 * Project-agnostic — zero domain-specific imports.
 *
 * All primitives construct single-shell watertight meshes with exact edge matching so
 * slicers (Bambu Studio, OrcaSlicer, PrusaSlicer, Cura) receive 0 non-manifold edges.
 */

import {
  ensureCCW2D,
  signedArea2D,
  makeCircle2D,
  makeDFlatCircle2D,
  makeRect2D,
  makeRoundedRect2D,
  makeHex2D,
  makeToothedRing2D,
  makeGt2PulleyRing2D,
  cleanPoly2D
} from './geom2d.js';

/**
 * Computes exact support-free 45° FDM snap-fit bearing retention lip dimensions
 * (underside 45° locking ramp + short crest + 45° top lead-in assembly funnel).
 *
 * @param {number} snapLip       - Radial undercut of the snap lip (mm, 0 = disabled)
 * @param {number} bearingPocketR - Nominal radial pocket seat radius (mm)
 * @param {number} maxOuterR     - Available outer radius at the pocket mouth (mm)
 * @param {number} [maxLipH]     - Optional axial height cap (mm)
 * @param {number} [minInnerR=0] - Optional minimum inner bore radius to stay above (mm)
 */
export function computeSnapLipMetrics(snapLip, bearingPocketR, maxOuterR, maxLipH = 2.2, minInnerR = 0) {
  const rawLip = Number(snapLip) || 0;
  if (rawLip <= 0.01 || bearingPocketR <= minInnerR + 0.35) {
    return {
      active: false,
      lip: 0,
      lipR: bearingPocketR,
      entryR: bearingPocketR,
      entryFlare: 0,
      rampH: 0,
      crestH: 0,
      entryH: 0,
      totalH: 0
    };
  }
  const maxSafeLip = Math.max(0, bearingPocketR - minInnerR - 0.25);
  const lip = Math.min(rawLip, 0.70, maxSafeLip);
  if (lip <= 0.01) {
    return {
      active: false,
      lip: 0,
      lipR: bearingPocketR,
      entryR: bearingPocketR,
      entryFlare: 0,
      rampH: 0,
      crestH: 0,
      entryH: 0,
      totalH: 0
    };
  }

  const availOut = Math.max(0, maxOuterR - bearingPocketR);
  const entryFlare = Math.min(0.35, Math.max(0.0, availOut * 0.45));
  let rampH = Math.max(0.28, lip * 1.15);
  let crestH = 0.24;
  let entryH = Math.max(0.30, (lip + entryFlare) * 0.85);
  let totalH = rampH + crestH + entryH;

  if (maxLipH > 0.35 && totalH > maxLipH) {
    const sc = maxLipH / totalH;
    rampH *= sc;
    crestH *= sc;
    entryH *= sc;
    totalH = rampH + crestH + entryH;
  }

  return {
    active: true,
    lip,
    lipR: bearingPocketR - lip,
    entryR: bearingPocketR + entryFlare,
    entryFlare,
    rampH,
    crestH,
    entryH,
    totalH
  };
}

/**
 * Watertight vertex-for-vertex quad loft between two matching-count CCW 2D polygons
 * at zBot and zTop. `invert = false` for outer walls; `invert = true` for inner holes.
 */
export function addLoftRingWall(mb, polyBot, polyTop, zBot, zTop, invert = false) {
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
 * Watertight lathe / surface of revolution around a Z-axis at (cx, cy).
 *
 * @param {import('./mesh-builder.js').ManifoldMeshBuilder} mb
 * @param {Array<{r: number, z: number}>} profileRZ
 *   Ordered list of (r >= 0, z) vertices.
 *   - For closed loops (torus, flanged pulley with bore, tube, bearing race): pass closedLoop = true.
 *   - For solid axis-capped shapes (cylinder, dome, pin): start with r = 0 at bottom and end with r = 0 at top, closedLoop = false.
 * @param {object} [opts]
 * @param {number} [opts.segments=48]
 * @param {number} [opts.cx=0]
 * @param {number} [opts.cy=0]
 * @param {number} [opts.zOffset=0]
 * @param {boolean} [opts.closedLoop=true]
 */
export function addRevolveProfile(mb, profileRZ, opts = {}) {
  const {
    segments = 48,
    cx = 0,
    cy = 0,
    zOffset = 0,
    closedLoop = true
  } = opts;

  if (!profileRZ || profileRZ.length < 3) return;
  const nSeg = Math.max(8, Math.round(segments));

  // Deduplicate adjacent identical (r, z) points
  const prof = [];
  for (let i = 0; i < profileRZ.length; i++) {
    const pt = { r: Math.max(0, profileRZ[i].r), z: profileRZ[i].z + zOffset };
    const prev = prof[prof.length - 1];
    if (!prev || Math.hypot(pt.r - prev.r, pt.z - prev.z) > 1e-5) {
      prof.push(pt);
    }
  }
  if (
    closedLoop &&
    prof.length >= 2 &&
    Math.hypot(prof[0].r - prof[prof.length - 1].r, prof[0].z - prof[prof.length - 1].z) <= 1e-5
  ) {
    prof.pop();
  }
  if (prof.length < 3) return;

  // Ensure CCW orientation in (r, z) plane so outward normals point away from the solid
  let pts = prof;
  if (closedLoop) {
    let area2 = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      area2 += a.r * b.z - b.r * a.z;
    }
    if (area2 < 0) pts = pts.slice().reverse();
  } else {
    // Open profile from bottom axis (r=0) up to top axis (r=0) should have positive signed area
    let area2 = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      area2 += pts[i].r * pts[i + 1].z - pts[i + 1].r * pts[i].z;
    }
    if (area2 < 0) pts = pts.slice().reverse();
  }

  // Create vertex rings (or single axis pole when r < 1e-5)
  const rings = pts.map(p => {
    if (p.r < 1e-5) {
      return { pole: mb.addVertex(cx, cy, p.z) };
    }
    const idxs = new Array(nSeg);
    for (let s = 0; s < nSeg; s++) {
      const a = (s / nSeg) * Math.PI * 2;
      idxs[s] = mb.addVertex(cx + Math.cos(a) * p.r, cy + Math.sin(a) * p.r, p.z);
    }
    return { idxs };
  });

  const edgeCount = closedLoop ? rings.length : rings.length - 1;
  for (let i = 0; i < edgeCount; i++) {
    const r0 = rings[i];
    const r1 = rings[(i + 1) % rings.length];
    if (r0.pole !== undefined && r1.pole !== undefined) continue;

    if (r0.pole !== undefined) {
      // Bottom fan from pole outward to r1
      for (let s = 0; s < nSeg; s++) {
        const sNext = (s + 1) % nSeg;
        mb.addTriIdx(r0.pole, r1.idxs[sNext], r1.idxs[s]);
      }
    } else if (r1.pole !== undefined) {
      // Top fan from r0 inward to pole
      for (let s = 0; s < nSeg; s++) {
        const sNext = (s + 1) % nSeg;
        mb.addTriIdx(r0.idxs[s], r0.idxs[sNext], r1.pole);
      }
    } else {
      for (let s = 0; s < nSeg; s++) {
        const sNext = (s + 1) % nSeg;
        mb.addQuadIdx(r0.idxs[s], r0.idxs[sNext], r1.idxs[sNext], r1.idxs[s]);
      }
    }
  }
}

/**
 * Watertight solid cylinder with optional bottom/top 45-deg chamfers.
 */
export function addCylinder(mb, cx, cy, zLow, zHigh, radius, segments = 48, bevelBottom = 0, bevelTop = 0) {
  const h = zHigh - zLow;
  if (h <= 1e-5 || radius <= 1e-5) return;
  const bb = Math.max(0, Math.min(bevelBottom, radius * 0.45, h * 0.45));
  const bt = Math.max(0, Math.min(bevelTop, radius * 0.45, h * 0.45));
  const prof = [{ r: 0, z: zLow }];
  if (bb > 1e-4) {
    prof.push({ r: radius - bb, z: zLow });
    prof.push({ r: radius, z: zLow + bb });
  } else {
    prof.push({ r: radius, z: zLow });
  }
  if (bt > 1e-4) {
    prof.push({ r: radius, z: zHigh - bt });
    prof.push({ r: radius - bt, z: zHigh });
  } else {
    prof.push({ r: radius, z: zHigh });
  }
  prof.push({ r: 0, z: zHigh });
  addRevolveProfile(mb, prof, { segments, cx, cy, closedLoop: false });
}

/**
 * Watertight hollow cylinder / tube / bearing sleeve with optional chamfers.
 */
export function addTube(mb, cx, cy, zLow, zHigh, outerR, innerR, segments = 48, chamferOuter = 0, chamferInner = 0) {
  const h = zHigh - zLow;
  const wall = outerR - innerR;
  if (h <= 1e-5 || wall <= 1e-5 || innerR <= 1e-5) return;
  const co = Math.max(0, Math.min(chamferOuter, wall * 0.35, h * 0.35));
  const ci = Math.max(0, Math.min(chamferInner, wall * 0.35, h * 0.35));
  const prof = [];
  // Bottom inner -> bottom outer
  if (ci > 1e-4) prof.push({ r: innerR + ci, z: zLow });
  else prof.push({ r: innerR, z: zLow });
  if (co > 1e-4) {
    prof.push({ r: outerR - co, z: zLow });
    prof.push({ r: outerR, z: zLow + co });
    prof.push({ r: outerR, z: zHigh - co });
    prof.push({ r: outerR - co, z: zHigh });
  } else {
    prof.push({ r: outerR, z: zLow });
    prof.push({ r: outerR, z: zHigh });
  }
  if (ci > 1e-4) {
    prof.push({ r: innerR + ci, z: zHigh });
    prof.push({ r: innerR, z: zHigh - ci });
    prof.push({ r: innerR, z: zLow + ci });
  } else {
    prof.push({ r: innerR, z: zHigh });
    prof.push({ r: innerR, z: zLow });
  }
  addRevolveProfile(mb, prof, { segments, cx, cy, closedLoop: true });
}

/**
 * Watertight torus / ring (e.g., rubber O-ring, grommet, circular band).
 * Centered at (cx, cy, cz) lying in the XY plane (axis along Z).
 */
export function addTorus(mb, cx, cy, cz, majorRadius, minorRadiusX, minorRadiusZ = minorRadiusX, radialSegs = 72, crossSegs = 20) {
  const nC = Math.max(8, Math.round(crossSegs));
  const prof = [];
  for (let i = 0; i < nC; i++) {
    const a = (i / nC) * Math.PI * 2;
    prof.push({
      r: majorRadius + Math.cos(a) * minorRadiusX,
      z: cz + Math.sin(a) * minorRadiusZ
    });
  }
  addRevolveProfile(mb, prof, { segments: radialSegs, cx, cy, closedLoop: true });
}

/**
 * Watertight grooved roller / pulley with optional stepped bearing pocket(s).
 * Built purely as a single revolved manifold solid around Z (sits flat on z = 0).
 *
 * @param {import('./mesh-builder.js').ManifoldMeshBuilder} mb
 * @param {object} opts
 *   - outerR: flange outer radius
 *   - grooveR: groove root radius
 *   - width: total axial height along Z
 *   - flangeThick: flange lip thickness at bottom & top
 *   - grooveType: 'V' | 'U' | 'flat'
 *   - grooveFlatWidth: width at groove root (for 'U' or 'flat')
 *   - boreR: central through-bore radius (shaft clearance)
 *   - bearingPocketR: optional stepped bearing pocket radius (> boreR)
 *   - bearingPocketDepth: depth of bearing pocket from top (or both sides if doubleBearingPocket)
 *   - doubleBearingPocket: boolean (pockets on both z=0 and z=width)
 *   - lipChamfer: chamfer on outer rims
 *   - segments: radial segments
 */
export function addGroovedPulley(mb, opts) {
  const {
    cx = 0,
    cy = 0,
    zBase = 0,
    outerR = 16,
    grooveR = 13.5,
    width = 12,
    flangeThick = 2.0,
    bottomFlangeThick = null,
    topFlangeBevel = 0,
    topFlangeRim = 0.5,
    grooveType = 'U',
    grooveFlatWidth = 2.4,
    boreR = 4.5,
    bearingPocketR = 0,
    bearingPocketDepth = 0,
    bearingSnapLip = 0,
    snapLipProfile = null,
    snapCollarH = 0,
    snapCollarR = 0,
    minPocketFloor = null,
    doubleBearingPocket = false,
    backCounterboreR = 0,
    backShelfThick = 0.55,
    backMouthChamfer = 0.25,
    lipChamfer = 0.5,
    flatChamfer = null,
    segments = 64
  } = opts;

  const fl = Math.max(0.8, Math.min(flangeThick, width * 0.35));
  const flBot = bottomFlangeThick !== null
    ? Math.max(0.8, Math.min(bottomFlangeThick, width * 0.35))
    : fl;
  const useTopBevel = grooveType === 'flat' && topFlangeBevel > 0.25 && outerR > grooveR + 0.2;
  const tRim = useTopBevel ? Math.max(0.35, Math.min(topFlangeRim, width * 0.2)) : fl;
  const tBevel = useTopBevel
    ? Math.max(0.3, Math.min(topFlangeBevel, width - flBot - tRim - 1.5))
    : 0;
  const ch = Math.max(0, Math.min(lipChamfer, flBot * 0.45, (outerR - grooveR) * 0.4));
  const chTop = useTopBevel
    ? Math.max(0, Math.min(lipChamfer, tRim * 0.45, (outerR - grooveR) * 0.35))
    : ch;
  const z0 = zBase;
  const z1 = zBase + width;
  const zMid = zBase + width * 0.5;
  const hasCollar =
    snapCollarH > 0.05 &&
    snapCollarR > bearingPocketR + 0.5 &&
    snapCollarR < outerR - chTop - 0.1;
  const zTop = hasCollar ? (z1 + snapCollarH) : z1;
  const collarCh = hasCollar
    ? Math.max(0, Math.min(0.25, snapCollarH * 0.35, (snapCollarR - bearingPocketR) * 0.25))
    : 0;

  const floorGuard = minPocketFloor !== null ? Math.max(0.2, minPocketFloor) : (snapLipProfile ? 0.30 : 0.8);
  const hasTopPocket = bearingPocketR > boreR + 0.2 && bearingPocketDepth > 0.2 && bearingPocketDepth < (zTop - z0) - floorGuard;
  const hasBotPocket = doubleBearingPocket && hasTopPocket && bearingPocketDepth * 2 < width - floorGuard;
  const zPocketFloor = zTop - bearingPocketDepth;

  // Optional 45° self-supporting stepped backside tool-access counterbore (widens z = z0 mouth for socket wrench!)
  const maxSafeWellR = Math.min(grooveR - 1.0, outerR - ch - 0.8);
  const wellR = Math.min(Number(backCounterboreR) || 0, maxSafeWellR);
  const shelfT = Math.max(0.35, Number(backShelfThick) || 0.55);
  const rawConeH = Math.max(0, wellR - boreR);
  const hasBackCounterbore =
    hasTopPocket &&
    !hasBotPocket &&
    wellR > boreR + 0.12 &&
    (zPocketFloor - z0) > (shelfT + rawConeH + 0.35);
  const mouthCh = hasBackCounterbore
    ? Math.max(0, Math.min(Number(backMouthChamfer) || 0, outerR - ch - wellR - 0.8, (zPocketFloor - z0 - shelfT - rawConeH) * 0.45))
    : 0;

  const prof = [];

  // 1. Bottom outer edge -> groove -> top outer edge
  const botInnerStartR = hasBotPocket
    ? bearingPocketR
    : (hasBackCounterbore ? (wellR + mouthCh) : boreR);

  prof.push({ r: botInnerStartR, z: z0 });
  if (ch > 1e-4) {
    prof.push({ r: outerR - ch, z: z0 });
    prof.push({ r: outerR, z: z0 + ch });
  } else {
    prof.push({ r: outerR, z: z0 });
  }
  prof.push({ r: outerR, z: z0 + flBot });

  // Groove contour
  if (grooveType === 'V') {
    prof.push({ r: grooveR, z: zMid });
    prof.push({ r: outerR, z: z1 - fl });
  } else if (grooveType === 'V-angular') {
    const halfFlat = Math.max(0.25, Math.min(grooveFlatWidth * 0.5, (width - flBot - fl) * 0.42));
    const zG0 = zMid - halfFlat;
    const zG1 = zMid + halfFlat;
    prof.push({ r: grooveR, z: zG0 });
    prof.push({ r: grooveR, z: zG1 });
    prof.push({ r: outerR, z: z1 - fl });
  } else if (grooveType === 'U') {
    const halfFlat = Math.max(0.3, Math.min(grooveFlatWidth * 0.5, (width - flBot - fl) * 0.42));
    const zG0 = zMid - halfFlat;
    const zG1 = zMid + halfFlat;
    const zLead0 = z0 + flBot + (zG0 - (z0 + flBot)) * 0.48;
    const zLead1 = z1 - fl - ((z1 - fl) - zG1) * 0.48;
    const rMid = grooveR + (outerR - grooveR) * 0.44;
    prof.push({ r: rMid, z: zLead0 });
    prof.push({ r: grooveR, z: zG0 });
    prof.push({ r: grooveR, z: zG1 });
    prof.push({ r: rMid, z: zLead1 });
    prof.push({ r: outerR, z: z1 - fl });
  } else {
    // 'flat' belt groove (supports 45° self-supporting top flange flare when topFlangeBevel > 0!)
    const slope = flatChamfer !== null
      ? Math.max(0, Math.min(flatChamfer, (width - flBot - tRim) * 0.2))
      : Math.min(0.8, (width - flBot - tRim) * 0.12);
    prof.push({ r: grooveR, z: z0 + flBot + slope });
    if (useTopBevel) {
      prof.push({ r: grooveR, z: z1 - tRim - tBevel });
      prof.push({ r: outerR, z: z1 - tRim });
    } else {
      prof.push({ r: grooveR, z: z1 - fl - slope });
      prof.push({ r: outerR, z: z1 - fl });
    }
  }

  if (chTop > 1e-4) {
    prof.push({ r: outerR, z: z1 - chTop });
    prof.push({ r: outerR - chTop, z: z1 });
  } else {
    prof.push({ r: outerR, z: z1 });
  }

  // Optional 0°-overhang raised central bearing snap-fit retention collar (lets narrow rollers keep a full-height TPU snap lip!)
  if (hasCollar) {
    prof.push({ r: snapCollarR, z: z1 });
    if (collarCh > 1e-4) {
      prof.push({ r: snapCollarR, z: zTop - collarCh });
      prof.push({ r: snapCollarR - collarCh, z: zTop });
    } else {
      prof.push({ r: snapCollarR, z: zTop });
    }
  }

  // 2. Top inner bore / bearing pocket back down to z0
  if (hasTopPocket) {
    const lipM = snapLipProfile || computeSnapLipMetrics(
      bearingSnapLip,
      bearingPocketR,
      (hasCollar ? snapCollarR - collarCh : outerR - ch) - 0.35,
      Math.max(0.45, bearingPocketDepth - 1.2),
      boreR
    );
    if (lipM.active) {
      prof.push({ r: lipM.entryR, z: zTop });
      prof.push({ r: lipM.lipR, z: zTop - lipM.entryH });
      prof.push({ r: lipM.lipR, z: zTop - lipM.entryH - lipM.crestH });
      prof.push({ r: bearingPocketR, z: zTop - lipM.totalH });
    } else {
      prof.push({ r: bearingPocketR, z: zTop });
    }
    prof.push({ r: bearingPocketR, z: zPocketFloor });
    prof.push({ r: boreR, z: zPocketFloor });
  } else {
    prof.push({ r: boreR, z: zTop });
  }

  if (hasBotPocket) {
    prof.push({ r: boreR, z: z0 + bearingPocketDepth });
    prof.push({ r: bearingPocketR, z: z0 + bearingPocketDepth });
  } else if (hasBackCounterbore) {
    const zConeTop = zPocketFloor - shelfT;
    const zConeBot = zConeTop - rawConeH; // Exact 45.0° self-supporting internal cone!
    prof.push({ r: boreR, z: zConeTop });
    prof.push({ r: wellR, z: zConeBot });
    if (mouthCh > 1e-4) {
      prof.push({ r: wellR, z: z0 + mouthCh });
    }
  } else {
    prof.push({ r: boreR, z: z0 });
  }

  addRevolveProfile(mb, prof, { segments, cx, cy, closedLoop: true });
}

/**
 * Watertight 1-piece stepped inner V-guide + outer belt-capture flanged roller:
 *   - Outer tall flanges (`beltFlangeR`, thickness `beltFlangeThick`) capture the primary C-belt cheeks
 *   - Inner shoulder (`innerRimR`) clears the belt underside while flanking the centered blade U/V-groove (`grooveR`)
 *   - Top (+Z) bearing pocket with optional 45° snap-fit retention lip (`bearingSnapLip`)
 */
export function addSteppedVGuideRoller(mb, opts) {
  const {
    cx = 0,
    cy = 0,
    zBase = 0,
    beltFlangeR = 13.2,
    innerRimR = 9.8,
    grooveR = 8.5,
    width = 10.6,
    beltFlangeThick = 1.7,
    grooveFlatWidth = 2.2,
    boreR = 4.1,
    bearingPocketR = 0,
    bearingPocketDepth = 0,
    bearingSnapLip = 0,
    lipChamfer = 0.35,
    segments = 48
  } = opts;

  const fl = Math.max(0.9, Math.min(beltFlangeThick, width * 0.30));
  const ch = Math.max(0, Math.min(lipChamfer, fl * 0.42, (beltFlangeR - innerRimR) * 0.35));
  const lead = Math.min(0.18, (width - 2 * fl) * 0.04);
  const z0 = zBase;
  const z1 = zBase + width;
  const zMid = zBase + width * 0.5;
  const zSlot0 = z0 + fl;
  const zSlot1 = z1 - fl;

  // Inner blade U-groove strictly inside [zSlot0 + lead .. zSlot1 - lead]
  const slotSpan = Math.max(2.0, (zSlot1 - lead) - (zSlot0 + lead));
  const halfFlat = Math.max(0.35, Math.min(grooveFlatWidth * 0.5, slotSpan * 0.36));
  const flareW = Math.min(Math.max(0.65, (innerRimR - grooveR) * 0.95), (slotSpan * 0.5 - halfFlat) * 0.82);
  const zG0 = zMid - halfFlat;
  const zG1 = zMid + halfFlat;
  const zV0 = zG0 - flareW;
  const zV1 = zG1 + flareW;
  const zLead0 = zV0 + (zG0 - zV0) * 0.55;
  const zLead1 = zV1 - (zV1 - zG1) * 0.55;
  const rMid = grooveR + (innerRimR - grooveR) * 0.28;

  const prof = [];

  // 1. Bottom outer belt flange -> inner shoulder -> blade U-groove -> inner shoulder -> top outer belt flange
  prof.push({ r: boreR, z: z0 });
  if (ch > 1e-4) {
    prof.push({ r: beltFlangeR - ch, z: z0 });
    prof.push({ r: beltFlangeR, z: z0 + ch });
  } else {
    prof.push({ r: beltFlangeR, z: z0 });
  }
  prof.push({ r: beltFlangeR, z: zSlot0 });
  prof.push({ r: innerRimR, z: zSlot0 + lead });
  if (zV0 > zSlot0 + lead + 0.08) {
    prof.push({ r: innerRimR, z: zV0 });
  }
  prof.push({ r: rMid, z: zLead0 });
  prof.push({ r: grooveR, z: zG0 });
  prof.push({ r: grooveR, z: zG1 });
  prof.push({ r: rMid, z: zLead1 });
  if (zV1 < zSlot1 - lead - 0.08) {
    prof.push({ r: innerRimR, z: zV1 });
  }
  prof.push({ r: innerRimR, z: zSlot1 - lead });
  prof.push({ r: beltFlangeR, z: zSlot1 });
  if (ch > 1e-4) {
    prof.push({ r: beltFlangeR, z: z1 - ch });
    prof.push({ r: beltFlangeR - ch, z: z1 });
  } else {
    prof.push({ r: beltFlangeR, z: z1 });
  }

  // 2. Top (+Z) bearing pocket & optional snap-fit retention lip back down to z0
  const hasTopPocket = bearingPocketR > boreR + 0.2 && bearingPocketDepth > 0.2 && bearingPocketDepth < width - 0.8;
  if (hasTopPocket) {
    const lipM = computeSnapLipMetrics(
      bearingSnapLip,
      bearingPocketR,
      beltFlangeR - ch - 0.35,
      Math.max(0.45, bearingPocketDepth - 1.2),
      boreR
    );
    if (lipM.active) {
      prof.push({ r: lipM.entryR, z: z1 });
      prof.push({ r: lipM.lipR, z: z1 - lipM.entryH });
      prof.push({ r: lipM.lipR, z: z1 - lipM.entryH - lipM.crestH });
      prof.push({ r: bearingPocketR, z: z1 - lipM.totalH });
    } else {
      prof.push({ r: bearingPocketR, z: z1 });
    }
    prof.push({ r: bearingPocketR, z: z1 - bearingPocketDepth });
    prof.push({ r: boreR, z: z1 - bearingPocketDepth });
  } else {
    prof.push({ r: boreR, z: z1 });
  }
  prof.push({ r: boreR, z: z0 });

  addRevolveProfile(mb, prof, { segments, cx, cy, closedLoop: true });
}

/**
 * Watertight flanged toothed timing pulley (e.g., GT2 60T or 20T) with optional
 * hub boss and set-screw / shaft bore. Built as a single manifold Z-stack.
 */
export function addToothedPulley(mb, opts) {
  const {
    cx = 0,
    cy = 0,
    zBase = 0,
    teeth = 60,
    pitch = 2.0,
    toothDepth = 0.75,
    toothClearance = 0,
    beltWidth = 6.5,
    flangeThick = 1.6,
    flangeMargin = 2.2,
    topFlangeBevel = false,
    topFlangeRim = 0.6,
    boreR = 4.05,
    boreFlatDepth = 0,
    bearingPocketR = 0,
    bearingPocketDepth = 0,
    bearingSnapLip = 0,
    hubR = 0,
    hubHeight = 0,
    flangeSegs = 64,
    boreSegs = 36
  } = opts;

  const pitchR = (teeth * pitch) / (Math.PI * 2);
  const scale = pitch / 2.0;
  const nominalOuterR = pitchR - 0.254 * scale; // GT2 pitch line offset
  const tipTrim = Math.max(-0.04 * scale, toothClearance * 0.35);
  const outerToothR = nominalOuterR - tipTrim;
  const rootR = outerToothR - toothDepth * scale;
  const flangeR = nominalOuterR + flangeMargin;

  const flangePoly = makeCircle2D(cx, cy, flangeR, flangeSegs);
  const teethPoly = makeGt2PulleyRing2D(cx, cy, teeth, pitch, {
    toothDepth,
    toothClearance
  });
  const borePoly = boreFlatDepth > 0.05
    ? makeDFlatCircle2D(cx, cy, boreR, boreFlatDepth, boreSegs)
    : makeCircle2D(cx, cy, boreR, boreSegs);

  const useTopBevel = Boolean(topFlangeBevel) && flangeR > outerToothR + 0.25;
  const bevelH = useTopBevel
    ? (typeof topFlangeBevel === 'number' ? Math.max(0.6, topFlangeBevel) : Math.max(0.8, flangeR - outerToothR))
    : 0;
  const rimH = useTopBevel ? Math.max(0.4, topFlangeRim) : flangeThick;

  const z0 = zBase;
  const z1 = z0 + flangeThick;
  const z2 = z1 + beltWidth;
  const zBevelTop = z2 + bevelH;
  const z3 = useTopBevel ? (zBevelTop + rimH) : (z2 + flangeThick);
  const totalBodyH = z3 - z0;
  const hasHub = hubR > boreR + 1.5 && hubHeight > 0.5 && hubR < flangeR - 0.5;
  const z4 = hasHub ? z3 + hubHeight : z3;
  const hubPoly = hasHub ? makeCircle2D(cx, cy, hubR, Math.min(48, flangeSegs)) : null;

  const hasPocket =
    !hasHub &&
    bearingPocketR > boreR + 0.2 &&
    bearingPocketR < rootR - 0.45 &&
    bearingPocketDepth > 0.2 &&
    bearingPocketDepth < totalBodyH - 0.8;
  const zPocket = hasPocket ? (z3 - bearingPocketDepth) : z3;
  const pocketSegs = Math.max(40, boreSegs);
  const pocketPoly = hasPocket ? makeCircle2D(cx, cy, bearingPocketR, pocketSegs) : null;

  const lipM = hasPocket
    ? computeSnapLipMetrics(
        bearingSnapLip,
        bearingPocketR,
        flangeR - 0.5,
        Math.min(flangeThick - 0.12, Math.max(0.45, bearingPocketDepth - 1.2)),
        boreR
      )
    : { active: false };

  // Support-free 45° conical upper flange path (used for solid/hubbed toothed pulleys without drooping overhangs!)
  if (useTopBevel && !hasPocket) {
    // Tip circle sits +0.02 mm outside outerToothR so teethPoly sits strictly inside it for clean earcut triangulation!
    const tipCircle = makeCircle2D(cx, cy, outerToothR + 0.04, flangeSegs);
    mb.addTriangulatedZ(flangePoly, [borePoly], z0, false);
    mb.addWallLoop(flangePoly, z0, z1, false);
    mb.addTriangulatedZ(flangePoly, [teethPoly], z1, true);
    mb.addWallLoop(teethPoly, z1, z2, false);
    // Micro-bridge only the tiny 1.0 mm tooth valleys up to tipCircle, then loft smoothly at 45° to flangePoly!
    mb.addTriangulatedZ(tipCircle, [teethPoly], z2, false);
    addLoftRingWall(mb, tipCircle, flangePoly, z2, zBevelTop, false);
    mb.addWallLoop(flangePoly, zBevelTop, z3, false);
    if (hasHub) {
      mb.addTriangulatedZ(flangePoly, [hubPoly], z3, true);
      mb.addWallLoop(hubPoly, z3, z4, false);
      mb.addTriangulatedZ(hubPoly, [borePoly], z4, true);
      mb.addWallLoop(borePoly, z0, z4, true);
    } else {
      mb.addTriangulatedZ(flangePoly, [borePoly], z3, true);
      mb.addWallLoop(borePoly, z0, z3, true);
    }
    return;
  }

  if (hasPocket && lipM.active) {
    // Dedicated watertight build with smooth 45° lofted snap-fit retention lip + entry funnel at top mouth (z3)
    const zLipBot = z3 - lipM.totalH;
    const zLipCrestBot = zLipBot + lipM.rampH;
    const zLipCrestTop = z3 - lipM.entryH;
    const lipPoly = makeCircle2D(cx, cy, lipM.lipR, pocketSegs);
    const entryPoly = makeCircle2D(cx, cy, lipM.entryR, pocketSegs);

    // Bottom cap & outer perimeter walls (flange -> GT2 teeth -> flange)
    mb.addTriangulatedZ(flangePoly, [borePoly], z0, false);
    mb.addWallLoop(flangePoly, z0, z1, false);
    mb.addTriangulatedZ(flangePoly, [teethPoly], z1, true);
    mb.addWallLoop(teethPoly, z1, z2, false);
    if (useTopBevel) {
      const tipCircle = makeCircle2D(cx, cy, outerToothR + 0.04, flangeSegs);
      mb.addTriangulatedZ(tipCircle, [teethPoly], z2, false);
      addLoftRingWall(mb, tipCircle, flangePoly, z2, zBevelTop, false);
      mb.addWallLoop(flangePoly, zBevelTop, z3, false);
    } else {
      mb.addTriangulatedZ(flangePoly, [teethPoly], z2, false);
      mb.addWallLoop(flangePoly, z2, z3, false);
    }

    // Inner bore -> bearing pocket floor -> bearing seat -> 45° snap-fit lip -> entry funnel -> top cap
    mb.addWallLoop(borePoly, z0, zPocket, true);
    mb.addTriangulatedZ(pocketPoly, [borePoly], zPocket, true);
    mb.addWallLoop(pocketPoly, zPocket, zLipBot, true);
    addLoftRingWall(mb, pocketPoly, lipPoly, zLipBot, zLipCrestBot, true);
    mb.addWallLoop(lipPoly, zLipCrestBot, zLipCrestTop, true);
    addLoftRingWall(mb, lipPoly, entryPoly, zLipCrestTop, z3, true);
    mb.addTriangulatedZ(flangePoly, [entryPoly], z3, true);
    return;
  }

  const zBreaks = [z0, z1, z2, z3];
  if (hasPocket && Math.abs(zPocket - z1) > 1e-3 && Math.abs(zPocket - z2) > 1e-3) {
    zBreaks.push(zPocket);
  }
  zBreaks.sort((a, b) => a - b);

  const layers = [];
  for (let i = 0; i < zBreaks.length - 1; i++) {
    const za = zBreaks[i];
    const zb = zBreaks[i + 1];
    if (zb - za <= 1e-4) continue;
    const zMid = 0.5 * (za + zb);
    const outer = (zMid > z1 && zMid < z2) ? teethPoly : flangePoly;
    const hole = (hasPocket && zMid > zPocket) ? pocketPoly : borePoly;
    layers.push({ zLow: za, zHigh: zb, outer, holes: [hole] });
  }
  if (hasHub) {
    layers.push({ zLow: z3, zHigh: z4, outer: hubPoly, holes: [borePoly] });
  }
  addStackedZLayers(mb, layers);
}

/**
 * Watertight multi-layer Z-stack builder.
 * Connects consecutive Z-slabs with matched boundary surfaces so there are ZERO internal
 * coplanar faces and ZERO non-manifold edges!
 *
 * Each layer: { zLow, zHigh, outer: poly2D, holes?: poly2D[] }
 * Constraints between adjacent layers i and i+1 (where layer[i].zHigh === layer[i+1].zLow):
 * - Either their outers are identical (no step), OR one strictly contains the other (annular step face emitted!).
 * - Similarly for each hole pair: matching holes continue cleanly; widened/narrowed holes emit exact annular step faces!
 *
 * For general step transitions where outer or holes change cleanly in containment, this emits:
 * - Bottom cap on layer 0
 * - Top cap on last layer
 * - All outer & inner vertical walls per layer
 * - Exact horizontal step rings between layer i and layer i+1
 */
export function addStackedZLayers(mb, layers) {
  if (!layers || layers.length === 0) return;

  const normLayers = layers.map(L => ({
    zLow: L.zLow,
    zHigh: L.zHigh,
    outer: ensureCCW2D(cleanPoly2D(L.outer)),
    holes: (L.holes || []).map(h => ensureCCW2D(cleanPoly2D(h))).filter(h => h && h.length >= 3)
  }));

  const polyKey = (pts) => {
    if (!pts || pts.length === 0) return '';
    return pts.map(p => `${Math.round(p.x * 1000)}:${Math.round(p.y * 1000)}`).join(',');
  };

  // Bottom cap of bottom-most layer
  const first = normLayers[0];
  mb.addTriangulatedZ(first.outer, first.holes, first.zLow, false);

  // Side walls for every layer
  for (let i = 0; i < normLayers.length; i++) {
    const L = normLayers[i];
    mb.addWallLoop(L.outer, L.zLow, L.zHigh, false);
    for (let h = 0; h < L.holes.length; h++) {
      mb.addWallLoop(L.holes[h], L.zLow, L.zHigh, true);
    }
  }

  // Horizontal transition caps between layer i (below) and layer i+1 (above) at z = L0.zHigh
  for (let i = 0; i < normLayers.length - 1; i++) {
    const below = normLayers[i];
    const above = normLayers[i + 1];
    const z = below.zHigh;

    // 1. Outer perimeter transition
    const bOutKey = polyKey(below.outer);
    const aOutKey = polyKey(above.outer);
    if (bOutKey !== aOutKey) {
      const bArea = Math.abs(signedArea2D(below.outer));
      const aArea = Math.abs(signedArea2D(above.outer));
      if (bArea > aArea) {
        // Step inward (upward-facing ledge: below.outer minus above.outer)
        mb.addTriangulatedZ(below.outer, [above.outer], z, true);
      } else {
        // Step outward (downward-facing overhang: above.outer minus below.outer)
        mb.addTriangulatedZ(above.outer, [below.outer], z, false);
      }
    }

    // 2. Hole transitions: match by key first, then pair concentric/overlapping holes or close/open blind pockets
    const matchedAbove = new Set();
    const matchedBelow = new Set();
    const aboveKeys = above.holes.map(polyKey);
    const belowKeys = below.holes.map(polyKey);

    for (let bi = 0; bi < below.holes.length; bi++) {
      for (let ai = 0; ai < above.holes.length; ai++) {
        if (!matchedAbove.has(ai) && belowKeys[bi] === aboveKeys[ai]) {
          matchedBelow.add(bi);
          matchedAbove.add(ai);
          break;
        }
      }
    }

    const centroid = (pts) => {
      let sx = 0, sy = 0;
      for (let k = 0; k < pts.length; k++) { sx += pts[k].x; sy += pts[k].y; }
      return { x: sx / pts.length, y: sy / pts.length };
    };

    const remBelow = [];
    for (let bi = 0; bi < below.holes.length; bi++) {
      if (!matchedBelow.has(bi)) {
        remBelow.push({ idx: bi, poly: below.holes[bi], c: centroid(below.holes[bi]), area: Math.abs(signedArea2D(below.holes[bi])) });
      }
    }
    const remAbove = [];
    for (let ai = 0; ai < above.holes.length; ai++) {
      if (!matchedAbove.has(ai)) {
        remAbove.push({ idx: ai, poly: above.holes[ai], c: centroid(above.holes[ai]), area: Math.abs(signedArea2D(above.holes[ai])) });
      }
    }

    // Check containment: each unmatched hole on one side may enclose 0, 1, or many unmatched holes on the other side
    const ptInPoly = (pt, poly) => {
      let inside = false;
      for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
        const xi = poly[a].x, yi = poly[a].y;
        const xj = poly[b].x, yj = poly[b].y;
        if (((yi > pt.y) !== (yj > pt.y)) && (pt.x < (xj - xi) * (pt.y - yi) / (yj - yi) + xi)) {
          inside = !inside;
        }
      }
      return inside;
    };

    const usedRemBelow = new Set();
    const usedRemAbove = new Set();

    // Case A: An above hole (wider pocket/sump/counterbore) encloses 1+ below holes -> upward-facing floor
    for (let ai = 0; ai < remAbove.length; ai++) {
      const A = remAbove[ai];
      const innerBelow = [];
      for (let bi = 0; bi < remBelow.length; bi++) {
        if (usedRemBelow.has(bi)) continue;
        const B = remBelow[bi];
        if (B.area < A.area && ptInPoly(B.c, A.poly)) {
          innerBelow.push(B);
          usedRemBelow.add(bi);
        }
      }
      if (innerBelow.length > 0) {
        mb.addTriangulatedZ(A.poly, innerBelow.map(x => x.poly), z, true);
        usedRemAbove.add(ai);
      }
    }

    // Case B: A below hole (wider bottom pocket/recess) encloses 1+ above holes -> downward-facing ceiling
    for (let bi = 0; bi < remBelow.length; bi++) {
      if (usedRemBelow.has(bi)) continue;
      const B = remBelow[bi];
      const innerAbove = [];
      for (let ai = 0; ai < remAbove.length; ai++) {
        if (usedRemAbove.has(ai)) continue;
        const A = remAbove[ai];
        if (A.area < B.area && ptInPoly(A.c, B.poly)) {
          innerAbove.push(A);
          usedRemAbove.add(ai);
        }
      }
      if (innerAbove.length > 0) {
        mb.addTriangulatedZ(B.poly, innerAbove.map(x => x.poly), z, false);
        usedRemBelow.add(bi);
      }
    }

    // Case C: Blind hole starting above (no below hole inside) -> solid upward-facing pocket floor
    for (let ai = 0; ai < remAbove.length; ai++) {
      if (!usedRemAbove.has(ai)) {
        mb.addTriangulatedZ(remAbove[ai].poly, [], z, true);
      }
    }

    // Case D: Blind recess ending from below (no above hole inside) -> solid downward-facing recess ceiling
    for (let bi = 0; bi < remBelow.length; bi++) {
      if (!usedRemBelow.has(bi)) {
        mb.addTriangulatedZ(remBelow[bi].poly, [], z, false);
      }
    }
  }

  // Top cap of top-most layer
  const last = normLayers[normLayers.length - 1];
  mb.addTriangulatedZ(last.outer, last.holes, last.zHigh, true);
}

/**
 * Watertight axis-aligned box.
 */
export function addBox(mb, minX, maxX, minY, maxY, minZ, maxZ) {
  if (maxX <= minX || maxY <= minY || maxZ <= minZ) return;
  const poly = [
    { x: minX, y: minY },
    { x: maxX, y: minY },
    { x: maxX, y: maxY },
    { x: minX, y: maxY }
  ];
  mb.addExtrudedPolygon(poly, minZ, maxZ);
}

/**
 * Watertight rounded-corner box with optional through holes.
 */
export function addRoundedBox(mb, cx, cy, width, depth, zLow, zHigh, cornerR = 4, cornerSegs = 6, holes = []) {
  const outer = makeRoundedRect2D(cx, cy, width, depth, cornerR, cornerSegs);
  mb.addExtrudedPolygonWithHoles(outer, holes, zLow, zHigh);
}

/**
 * Watertight hollow tray / sump / enclosure box with solid floor (and optional floor drain/mounting holes).
 */
export function addHollowTray(mb, outerPoly, innerPoly, zBottom, zFloor, zTop, floorHoles = []) {
  const layers = [
    { zLow: zBottom, zHigh: zFloor, outer: outerPoly, holes: floorHoles },
    { zLow: zFloor, zHigh: zTop, outer: outerPoly, holes: [innerPoly] }
  ];
  addStackedZLayers(mb, layers);
}

/**
 * Watertight structural triangular gusset / rib extruded in thickness along its normal.
 * Base runs from (x0, y0) to (x1, y1) at zLow; vertical leg rises at (x0, y0) to zHigh.
 */
export function addTriangularRib(mb, x0, y0, x1, y1, zLow, zHigh, thickness) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4 || zHigh <= zLow || thickness <= 1e-4) return;
  const nx = (-dy / len) * (thickness * 0.5);
  const ny = (dx / len) * (thickness * 0.5);

  // 6 vertices of triangular prism: side A (-n), side B (+n)
  const a0 = mb.addVertex(x0 - nx, y0 - ny, zLow);
  const a1 = mb.addVertex(x1 - nx, y1 - ny, zLow);
  const a2 = mb.addVertex(x0 - nx, y0 - ny, zHigh);

  const b0 = mb.addVertex(x0 + nx, y0 + ny, zLow);
  const b1 = mb.addVertex(x1 + nx, y1 + ny, zLow);
  const b2 = mb.addVertex(x0 + nx, y0 + ny, zHigh);

  // Two triangular side faces
  mb.addTriIdx(a0, a1, a2);
  mb.addTriIdx(b0, b2, b1);
  // Three rectangular perimeter faces
  mb.addQuadIdx(a0, b0, b1, a1); // bottom
  mb.addQuadIdx(a1, b1, b2, a2); // hypotenuse slope
  mb.addQuadIdx(a2, b2, b0, a0); // vertical back
}

/**
 * Watertight plate with mixed through-holes, top/bottom counterbores, bearing seats,
 * or hex nut traps. Automatically slices Z at every unique step elevation.
 *
 * @param {import('./mesh-builder.js').ManifoldMeshBuilder} mb
 * @param {Array<{x:number,y:number}>} outerPoly
 * @param {number} zLow
 * @param {number} zHigh
 * @param {Array<object>} features
 *   Each feature: { x, y, boreR, segs?, topPocketR?, topPocketDepth?, topHexAF?, topHexDepth?, botPocketR?, botPocketDepth?, botHexAF?, botHexDepth?, blindTopDepth?, blindBotDepth? }
 */
export function addMachinedPlate(mb, outerPoly, zLow, zHigh, features = []) {
  const zBreaks = new Set([zLow, zHigh]);
  const eps = 1e-3;

  const normFeats = features.map(f => {
    const segs = f.segs || 32;
    const item = { ...f, segs };
    if (f.topPocketDepth > eps && f.topPocketDepth < (zHigh - zLow) - eps) {
      zBreaks.add(Number((zHigh - f.topPocketDepth).toFixed(4)));
    }
    if (f.topHexDepth > eps && f.topHexDepth < (zHigh - zLow) - eps) {
      zBreaks.add(Number((zHigh - f.topHexDepth).toFixed(4)));
    }
    if (f.botPocketDepth > eps && f.botPocketDepth < (zHigh - zLow) - eps) {
      zBreaks.add(Number((zLow + f.botPocketDepth).toFixed(4)));
    }
    if (f.botHexDepth > eps && f.botHexDepth < (zHigh - zLow) - eps) {
      zBreaks.add(Number((zLow + f.botHexDepth).toFixed(4)));
    }
    if (f.blindTopDepth > eps && f.blindTopDepth < (zHigh - zLow) - eps) {
      zBreaks.add(Number((zHigh - f.blindTopDepth).toFixed(4)));
    }
    if (f.blindBotDepth > eps && f.blindBotDepth < (zHigh - zLow) - eps) {
      zBreaks.add(Number((zLow + f.blindBotDepth).toFixed(4)));
    }
    return item;
  });

  const zs = Array.from(zBreaks).sort((a, b) => a - b);
  const layers = [];

  for (let i = 0; i < zs.length - 1; i++) {
    const za = zs[i];
    const zb = zs[i + 1];
    if (zb - za < 1e-4) continue;
    const zMid = 0.5 * (za + zb);
    const holes = [];

    for (let k = 0; k < normFeats.length; k++) {
      const f = normFeats[k];
      let poly = null;

      if (f.topHexAF > 0 && f.topHexDepth > 0 && zMid > zHigh - f.topHexDepth) {
        poly = makeHex2D(f.x, f.y, f.topHexAF, f.hexRot || 0);
      } else if (f.topPocketR > 0 && f.topPocketDepth > 0 && zMid > zHigh - f.topPocketDepth) {
        poly = makeCircle2D(f.x, f.y, f.topPocketR, f.segs);
      } else if (f.botHexAF > 0 && f.botHexDepth > 0 && zMid < zLow + f.botHexDepth) {
        poly = makeHex2D(f.x, f.y, f.botHexAF, f.hexRot || 0);
      } else if (f.botPocketR > 0 && f.botPocketDepth > 0 && zMid < zLow + f.botPocketDepth) {
        poly = makeCircle2D(f.x, f.y, f.botPocketR, f.segs);
      } else if (f.blindTopDepth > 0) {
        if (zMid > zHigh - f.blindTopDepth && f.boreR > 0) {
          poly = makeCircle2D(f.x, f.y, f.boreR, f.segs);
        }
      } else if (f.blindBotDepth > 0) {
        if (zMid < zLow + f.blindBotDepth && f.boreR > 0) {
          poly = makeCircle2D(f.x, f.y, f.boreR, f.segs);
        }
      } else if (f.poly) {
        poly = f.poly;
      } else if (f.boreR > 0) {
        poly = makeCircle2D(f.x, f.y, f.boreR, f.segs);
      }

      if (poly) holes.push(poly);
    }

    layers.push({ zLow: za, zHigh: zb, outer: outerPoly, holes });
  }

  addStackedZLayers(mb, layers);
}

/**
 * Watertight knurled thumbscrew knob with optional captive hex nut pocket.
 */
export function addKnurledKnob(mb, opts = {}) {
  const {
    cx = 0,
    cy = 0,
    zBase = 0,
    outerR = 13,
    fluteDepth = 1.4,
    flutes = 16,
    height = 12,
    stemR = 6.5,
    stemHeight = 4,
    boreR = 2.75,
    hexAF = 8.3,
    hexDepth = 4.5
  } = opts;

  const knobPoly = makeToothedRing2D(cx, cy, flutes, outerR, outerR - fluteDepth, 0.5);
  const stemPoly = makeCircle2D(cx, cy, stemR, 36);
  const borePoly = makeCircle2D(cx, cy, boreR, 28);
  const hexPoly = hexAF > 0 ? makeHex2D(cx, cy, hexAF) : null;

  const layers = [];
  if (hexPoly && hexDepth > 0.5 && hexDepth < height - 1.0) {
    layers.push({ zLow: zBase, zHigh: zBase + hexDepth, outer: knobPoly, holes: [hexPoly] });
    layers.push({ zLow: zBase + hexDepth, zHigh: zBase + height, outer: knobPoly, holes: [borePoly] });
  } else {
    layers.push({ zLow: zBase, zHigh: zBase + height, outer: knobPoly, holes: [borePoly] });
  }
  if (stemHeight > 0.5 && stemR > boreR + 1.0) {
    layers.push({ zLow: zBase + height, zHigh: zBase + height + stemHeight, outer: stemPoly, holes: [borePoly] });
  }
  addStackedZLayers(mb, layers);
}
