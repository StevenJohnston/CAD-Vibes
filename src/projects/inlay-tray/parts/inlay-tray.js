/**
 * Parametric Hollow Inlay Tray Geometry Kernel (Z-up mm).
 *
 * Builds a single-piece, 100% watertight manifold hollow tray with:
 * - Outward-slanted walls (default 5° draft, i.e. 95° from floor)
 * - Centered (or offset) inward protrusion along the back (+Y) wall
 * - Independently adjustable radii for:
 *     * outer wall corners (default 6 mm)
 *     * wall-to-floor fillet (default 4 mm)
 *     * protrusion-to-back-wall corners (default 4 mm)
 *     * protrusion tip corners (default 8 mm)
 * - Exact perpendicular fit clearance and wall thickness across drafted surfaces
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import { createPart } from '../../../cad/part-contract.js';
import { signedArea2D } from '../../../cad/geom2d.js';

const DEG2RAD = Math.PI / 180;

/**
 * Samples a single CCW 2D rounded contour for the notched tray at height `z`
 * with an additional uniform horizontal inward offset `extraOffset` (mm).
 *
 * Always returns exactly `8 * (arcSegs + 1)` strictly distinct points in CCW order
 * so any two slices can be lofted 1-to-1 with zero T-junctions or degenerate edges.
 */
export function evaluateTrayContour2D(params, z, extraOffset = 0, arcSegs = 8) {
  const alpha = params.wallDraftDeg * DEG2RAD;
  const tanA = Math.tan(alpha);

  // Draft offset relative to the host rim at z = hostHeight
  const sDraft = (params.hostHeight - z) * tanA;
  const sTotal = sDraft + extraOffset;

  // Outer rectangle bounds at this slice
  const width = Math.max(16, params.hostRimWidth - 2 * sTotal);
  const depth = Math.max(16, params.hostRimDepth - 2 * sTotal);
  const xL = -width * 0.5;
  const xR = width * 0.5;
  const yF = -depth * 0.5;
  const yB = depth * 0.5;

  // Protrusion geometry along back (+Y) wall.
  // Compute the base (s=0) S-curve crossover angle phi0 first so that parallel
  // inward offsets move the tangent crossover point along its true normal (s * sin(phi0)),
  // keeping arc centers fixed and preserving exact requested radii!
  const sProt = params.protrusionMatchesDraft ? sTotal : extraOffset;
  const rPWall0 = Math.max(0.15, params.protrusionWallRadius);
  const rPTip0 = Math.max(0.15, params.protrusionTipRadius);
  const basePDepth = Math.max(1.2, params.protrusionDepth);
  const S0 = rPWall0 + rPTip0;
  const sinPhi0 = basePDepth < S0
    ? Math.sqrt(Math.max(1e-6, basePDepth * (2 * S0 - basePDepth))) / S0
    : 1.0;

  // Offset the crossover X-width by 2 * sProt * sin(phi0) for exact parallel offset
  let pWidth = params.protrusionWidth + 2 * sProt * sinPhi0;
  let yP = params.protrusionMatchesDraft
    ? (yB - params.protrusionDepth)
    : (params.hostRimDepth * 0.5 - params.protrusionDepth - extraOffset);

  // Ensure protrusion stays strictly inside outer walls with safe margin
  const maxPWidth = Math.max(2.0, width - 6.0);
  pWidth = Math.min(Math.max(2.0, pWidth), maxPWidth);

  const halfPW = pWidth * 0.5;
  const maxOff = Math.max(0, (width - pWidth) * 0.5 - 3.0);
  const pCX = Math.max(-maxOff, Math.min(maxOff, params.protrusionOffsetX));
  const pL = pCX - halfPW;
  const pR = pCX + halfPW;

  // Ensure protrusion front stays cleanly between back wall and front wall
  const maxYBack = yB - 1.2;
  const minYFront = yF + 4.0;
  yP = Math.max(minYFront, Math.min(maxYBack, yP));
  const pDepth = yB - yP;

  // Keep vertical corner radii constant from top to bottom (draft first, fillet second).
  // Only apply `extraOffset` (fit clearance, floor fillet, wall thickness) so walls remain
  // strictly parallel to the host cavity with uniform wall thickness at every height z.
  let rFL = Math.max(0.15, params.wallCornerRadius - extraOffset);
  let rFR = Math.max(0.15, params.wallCornerRadius - extraOffset);
  let rBR = Math.max(0.15, params.wallCornerRadius - extraOffset);
  let rBL = Math.max(0.15, params.wallCornerRadius - extraOffset);

  let rPWallR = Math.max(0.15, params.protrusionWallRadius - extraOffset);
  let rPWallL = Math.max(0.15, params.protrusionWallRadius - extraOffset);
  let rPTipR = Math.max(0.15, params.protrusionTipRadius + extraOffset);
  let rPTipL = Math.max(0.15, params.protrusionTipRadius + extraOffset);

  // Compute exact tangent bi-arc sweep angle phi for each side of the protrusion.
  // When rPWall + rPTip > pDepth, the two arcs meet tangently at an inflection angle
  // phi < 90° (smooth G1 S-curve crossover) WITHOUT shrinking the requested radii!
  const computeBiArcPhi = (rW, rT, d) => {
    const sum = rW + rT;
    if (d >= sum - 1e-6) return { phi: 0.5 * Math.PI, sinPhi: 1.0 };
    const cosPhi = Math.max(-0.999, Math.min(0.999, (sum - d) / sum));
    const phi = Math.acos(cosPhi);
    return { phi, sinPhi: Math.sin(phi) };
  };

  // Clamp outer/horizontal radius pairs so no two arcs collide on any straight edge
  const minStraight = 0.08;
  const clampPair = (ra, rb, edgeLen) => {
    const avail = Math.max(0.20, edgeLen - minStraight);
    if (ra + rb > avail) {
      const scale = avail / (ra + rb);
      return [Math.max(0.08, ra * scale), Math.max(0.08, rb * scale)];
    }
    return [ra, rb];
  };

  let biR = computeBiArcPhi(rPWallR, rPTipR, pDepth);
  let biL = computeBiArcPhi(rPWallL, rPTipL, pDepth);

  // Run 2 passes to satisfy all horizontal/outer edge constraints simultaneously
  for (let pass = 0; pass < 2; pass++) {
    [rFL, rFR] = clampPair(rFL, rFR, width);
    [rFR, rBR] = clampPair(rFR, rBR, depth);
    [rFL, rBL] = clampPair(rFL, rBL, depth);

    // Back-Right shoulder: straight span from (xR - rBR) to (pR + rPWallR * sinPhi)
    const availBR = Math.max(0.20, (xR - pR) - minStraight);
    const needBR = rBR + rPWallR * biR.sinPhi;
    if (needBR > availBR) {
      const s = availBR / needBR;
      rBR = Math.max(0.08, rBR * s);
      rPWallR = Math.max(0.08, rPWallR * s);
    }

    // Back-Left shoulder: straight span from (pL - rPWallL * sinPhi) to (xL + rBL)
    const availBL = Math.max(0.20, (pL - xL) - minStraight);
    const needBL = rBL + rPWallL * biL.sinPhi;
    if (needBL > availBL) {
      const s = availBL / needBL;
      rBL = Math.max(0.08, rBL * s);
      rPWallL = Math.max(0.08, rPWallL * s);
    }

    // Protrusion front: straight span from (pR - rPTipR * sinPhi) to (pL + rPTipL * sinPhi)
    const availFront = Math.max(0.20, pWidth - minStraight);
    const needFront = rPTipR * biR.sinPhi + rPTipL * biL.sinPhi;
    if (needFront > availFront) {
      const s = availFront / needFront;
      rPTipR = Math.max(0.08, rPTipR * s);
      rPTipL = Math.max(0.08, rPTipL * s);
    }

    biR = computeBiArcPhi(rPWallR, rPTipR, pDepth);
    biL = computeBiArcPhi(rPWallL, rPTipL, pDepth);
  }

  // Define the 8 corners in exact CCW order around the notched rectangle.
  // Corners 4→5 and 6→7 transition smoothly via a tangent bi-arc when rPWall + rPTip > pDepth.
  const corners = [
    // 1. Front-Left (convex)
    { cx: xL + rFL, cy: yF + rFL, r: rFL, a0: Math.PI, a1: 1.5 * Math.PI },
    // 2. Front-Right (convex)
    { cx: xR - rFR, cy: yF + rFR, r: rFR, a0: -0.5 * Math.PI, a1: 0 },
    // 3. Back-Right (convex)
    { cx: xR - rBR, cy: yB - rBR, r: rBR, a0: 0, a1: 0.5 * Math.PI },
    // 4. Back-Right Protrusion Base — "off the wall" (convex)
    { cx: pR + rPWallR * biR.sinPhi, cy: yB - rPWallR, r: rPWallR, a0: 0.5 * Math.PI, a1: 0.5 * Math.PI + biR.phi },
    // 5. Back-Right Protrusion Tip — "to the protrusion" (concave / CW arc)
    { cx: pR - rPTipR * biR.sinPhi, cy: yP + rPTipR, r: rPTipR, a0: biR.phi - 0.5 * Math.PI, a1: -0.5 * Math.PI },
    // 6. Back-Left Protrusion Tip — "to the protrusion" (concave / CW arc)
    { cx: pL + rPTipL * biL.sinPhi, cy: yP + rPTipL, r: rPTipL, a0: -0.5 * Math.PI, a1: -0.5 * Math.PI - biL.phi },
    // 7. Back-Left Protrusion Base — "off the wall" (convex)
    { cx: pL - rPWallL * biL.sinPhi, cy: yB - rPWallL, r: rPWallL, a0: 0.5 * Math.PI - biL.phi, a1: 0.5 * Math.PI },
    // 8. Back-Left (convex)
    { cx: xL + rBL, cy: yB - rBL, r: rBL, a0: 0.5 * Math.PI, a1: Math.PI }
  ];

  const pts = [];
  for (let c = 0; c < corners.length; c++) {
    const { cx, cy, r, a0, a1 } = corners[c];
    for (let k = 0; k <= arcSegs; k++) {
      const t = k / arcSegs;
      const a = a0 + (a1 - a0) * t;
      pts.push({
        x: cx + r * Math.cos(a),
        y: cy + r * Math.sin(a)
      });
    }
  }

  return pts;
}

/**
 * Computes the vertical profile rings (z, extraOffset) for a wall-to-floor fillet
 * tangent to horizontal plane z = zFloor and a wall slanted at `alpha` from vertical
 * whose sharp extraOffset at z = zFloor is `baseExtraOffset`.
 *
 * Returns an array of `{ z, extraOffset }` ordered from `zFloor` UP to the wall tangent point.
 */
function buildFloorFilletProfile(zFloor, baseExtraOffset, radius, alpha, segs = 8) {
  if (radius <= 0.15) {
    return [{ z: zFloor, extraOffset: baseExtraOffset }];
  }
  const cosA = Math.cos(alpha);
  const sinA = Math.sin(alpha);
  const tanA = Math.tan(alpha);

  // Relative to the sharp wall line s_wall(z) = s_draft(z) + baseExtraOffset,
  // a circle of radius R tangent to z = zFloor and to the wall has:
  //   z_c = zFloor + R
  //   deltaS_c = R * (1 - sinA) / cosA   (measured horizontally inward from sharp wall at zFloor)
  // At angle theta from 3*PI/2 (floor touchpoint) down to PI + alpha (wall tangent point):
  //   z(theta) = zFloor + R + R * sin(theta)
  //   s_total(theta) = s_wall(zFloor) + deltaS_c + R * cos(theta)
  // Since evaluateTrayContour2D adds s_draft(z) = (H - z) * tanA automatically,
  // extraOffset(theta) = s_total(theta) - s_draft(z)
  //                    = baseExtraOffset + (z - zFloor) * tanA + deltaS_c + R * cos(theta)
  const deltaSC = (radius * (1 - sinA)) / cosA;
  const thetaStart = 1.5 * Math.PI;
  const thetaEnd = Math.PI + alpha;

  const rings = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const theta = thetaStart + (thetaEnd - thetaStart) * t;
    const dz = radius * (1 + Math.sin(theta));
    const z = zFloor + dz;
    const extraOffset = baseExtraOffset + dz * tanA + deltaSC + radius * Math.cos(theta);
    rings.push({ z, extraOffset });
  }
  return rings;
}

/**
 * Builds the watertight 3D hollow inlay tray part.
 */
export function buildInlayTrayPart(params, layout) {
  const mesh = new ManifoldMeshBuilder();
  const alpha = params.wallDraftDeg * DEG2RAD;
  const cosA = Math.cos(alpha);
  const sinA = Math.sin(alpha);

  const H = params.trayHeight;
  const wallT = params.wallThickness;
  const floorT = params.floorThickness;
  const bevel = Math.min(params.rimBevel, wallT * 0.36, (H - floorT) * 0.25);

  // Horizontal offsets giving exact perpendicular clearance & wall thickness
  const outerBaseOffset = params.fitClearance / cosA;
  const innerBaseOffset = outerBaseOffset + wallT / cosA;

  // Clamp outer and inner floor fillet radii safely within available height
  const maxOuterFilletR = Math.max(0, (H - bevel - 1.0) / Math.max(0.2, 1 - sinA));
  const rFloorOut = Math.min(params.floorRadius, maxOuterFilletR);

  const maxInnerFilletR = Math.max(0, (H - floorT - bevel - 1.0) / Math.max(0.2, 1 - sinA));
  const targetInnerFillet = params.floorRadius > 0.2
    ? Math.max(0.8, params.floorRadius - wallT * 0.55)
    : 0;
  const rFloorIn = Math.min(targetInnerFillet, maxInnerFilletR);

  // Build ordered sequence of { z, extraOffset } rings around the entire shell cross-section:
  //   Outer floor -> Outer fillet -> Outer wall -> Rim bevel -> Inner wall -> Inner fillet -> Inner floor
  const profile = [];

  // 1. Outer bottom fillet (z = 0 up to tangent point)
  const outerFillet = buildFloorFilletProfile(0, outerBaseOffset, rFloorOut, alpha, 8);
  for (const r of outerFillet) profile.push(r);

  // 2. Outer wall up to top rim (with optional top bevel)
  if (bevel >= 0.05) {
    profile.push({ z: H - bevel, extraOffset: outerBaseOffset });
    profile.push({ z: H, extraOffset: outerBaseOffset + bevel });
    profile.push({ z: H, extraOffset: innerBaseOffset - bevel });
    profile.push({ z: H - bevel, extraOffset: innerBaseOffset });
  } else {
    profile.push({ z: H, extraOffset: outerBaseOffset });
    profile.push({ z: H, extraOffset: innerBaseOffset });
  }

  // 3. Inner wall down to inner floor fillet (reversed: tangent point down to z = floorT)
  const innerFillet = buildFloorFilletProfile(floorT, innerBaseOffset, rFloorIn, alpha, 8);
  for (let i = innerFillet.length - 1; i >= 0; i--) {
    profile.push(innerFillet[i]);
  }

  // Sample 2D contours for every ring in the profile
  const arcSegs = 8;
  const rings = profile.map(step => ({
    z: step.z,
    pts: evaluateTrayContour2D(params, step.z, step.extraOffset, arcSegs)
  }));

  // Add vertices for each ring
  const ringIndices = rings.map(ring =>
    ring.pts.map(pt => mesh.addVertex(pt.x, pt.y, ring.z))
  );

  // Loft consecutive rings 1-to-1 around the entire closed shell
  const nVerts = rings[0].pts.length;
  for (let r = 0; r < rings.length - 1; r++) {
    const a = ringIndices[r];
    const b = ringIndices[r + 1];
    for (let i = 0; i < nVerts; i++) {
      const j = (i + 1) % nVerts;
      mesh.addQuadIdx(a[i], a[j], b[j], b[i]);
    }
  }

  // Deduplicate coincident tangent crossover points before 2D triangulation
  const dedupLoop = (pts) => {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const cur = pts[i];
      const prev = out[out.length - 1];
      if (!prev || Math.hypot(cur.x - prev.x, cur.y - prev.y) > 1e-4) {
        out.push(cur);
      }
    }
    if (out.length >= 2 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) <= 1e-4) {
      out.pop();
    }
    return out;
  };

  // Cap outer bottom (z = 0, facing -Z)
  mesh.addTriangulatedZ(dedupLoop(rings[0].pts), [], rings[0].z, false);

  // Cap inner floor (z = floorT, facing +Z) — either organic pebble texture or smooth flat
  const lastRing = rings[rings.length - 1];
  const innerFloorContour = dedupLoop(lastRing.pts);
  if (params.enablePebbleFloor) {
    addPebbleFloorCap(mesh, innerFloorContour, lastRing.z, params);
  } else {
    mesh.addTriangulatedZ(innerFloorContour, [], lastRing.z, true);
  }

  // Compute useful cavity area metrics for HUD
  const innerFloorAreaMm2 = Math.abs(signedArea2D(lastRing.pts));
  const innerRimPts = evaluateTrayContour2D(params, H, innerBaseOffset, arcSegs);
  const innerRimAreaMm2 = Math.abs(signedArea2D(innerRimPts));

  const part = createPart({
    id: 'inlay_tray_main',
    name: 'Tapered Inlay Tray',
    category: 'tray',
    filename: 'inlay_tray.stl',
    mesh,
    printable: true,
    qty: 1,
    color: 0x10b981,
    roughness: 0.38,
    metalness: 0.08,
    opacity: 1.0,
    cutawayGroup: false,
    assemblyTransform: {
      position: [0, 0, 0],
      rotation: [0, 0, 0]
    },
    explodedOffset: [0, 0, 18],
    printOrientationNote: 'Prints upright on flat bottom floor (Z = 0) with zero supports needed (5° outward wall draft).',
    meta: {
      material: 'PLA / PETG',
      infill: '15–20% Gyroid',
      wallLoops: 3,
      innerFloorAreaCm2: innerFloorAreaMm2 / 100,
      innerRimAreaCm2: innerRimAreaMm2 / 100
    }
  });

  return {
    part,
    innerFloorAreaMm2,
    innerRimAreaMm2
  };
}

/**
 * Builds the reference host tray inner cavity surface (open-top ghost mesh)
 * for the viewport's "Host Tray Cavity" overlay toggle.
 */
export function buildHostCavitySurfaceData(params) {
  const alpha = params.wallDraftDeg * DEG2RAD;
  const sinA = Math.sin(alpha);
  const H = params.hostHeight;
  const maxR = Math.max(0, (H - 1.0) / Math.max(0.2, 1 - sinA));
  const rFloor = Math.min(params.floorRadius, maxR);

  const profile = [
    ...buildFloorFilletProfile(0, 0, rFloor, alpha, 6),
    { z: H, extraOffset: 0 }
  ];

  const arcSegs = 8;
  const rings = profile.map(step => ({
    z: step.z,
    pts: evaluateTrayContour2D(params, step.z, step.extraOffset, arcSegs)
  }));

  return rings;
}

// ---------------------------------------------------------------------------
// Watertight Organic Voronoi Pebble Floor Generator
// ---------------------------------------------------------------------------

function pointInPoly2D(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = ((yi > y) !== (yj > y)) &&
      (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToPolyBoundary2D(x, y, poly) {
  let minSq = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq > 1e-10 ? ((x - a.x) * dx + (y - a.y) * dy) / lenSq : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const px = a.x + t * dx - x;
    const py = a.y + t * dy - y;
    const dSq = px * px + py * py;
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq);
}

function voronoiHash2(ix, iy, salt) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(salt, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967296;
}

/**
 * Evaluates an organic domed Voronoi pebble height at (x, y).
 * Natural cell jitter produces pebbles ranging ~3–6 mm around `pebbleSize`,
 * with smooth rounded tops and tactile grooves of depth `pebbleDepth`.
 */
export function evaluatePebbleHeight(x, y, pebbleSize, pebbleDepth) {
  const gx = Math.floor(x / pebbleSize);
  const gy = Math.floor(y / pebbleSize);

  let d1 = Infinity;
  let d2 = Infinity;
  let hScale1 = 1.0;

  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = gx + ox;
      const cy = gy + oy;
      const px = (cx + 0.16 + 0.68 * voronoiHash2(cx, cy, 1)) * pebbleSize;
      const py = (cy + 0.16 + 0.68 * voronoiHash2(cx, cy, 2)) * pebbleSize;
      const d = Math.hypot(x - px, y - py);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        hScale1 = 0.78 + 0.22 * voronoiHash2(cx, cy, 3);
      } else if (d < d2) {
        d2 = d;
      }
    }
  }

  // Exact distance to Voronoi crevice between the two nearest pebbles
  const seamDist = (d2 - d1) * 0.5;
  const grooveHalfW = pebbleSize * 0.03;
  const domeSpan = pebbleSize * 0.34;
  let u = (seamDist - grooveHalfW) / domeSpan;
  if (u <= 0) return 0;
  if (u >= 1) u = 1;

  // Quarter-ellipse dome: crisp pebble edges with softly rounded tops
  const dome = Math.sqrt(1 - (1 - u) * (1 - u));
  return pebbleDepth * hScale1 * dome;
}

/**
 * Replaces the flat inner floor cap with a 100% watertight manifold pebble heightfield
 * stitched seamlessly to `contourCCW` at `zBase`.
 */
function addPebbleFloorCap(mesh, contourCCW, zBase, params) {
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < contourCCW.length; i++) {
    const p = contourCCW[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const pebbleSize = params.pebbleSize;
  const pebbleDepth = params.pebbleDepth;
  const step = Math.max(0.68, Math.min(0.95, pebbleSize / 5.2));
  const borderClearance = Math.max(0.65, step * 0.85);

  const nx = Math.max(4, Math.floor((maxX - minX) / step));
  const ny = Math.max(4, Math.floor((maxY - minY) / step));
  const vxCount = nx + 1;
  const vyCount = ny + 1;
  const originX = 0.5 * (minX + maxX) - 0.5 * nx * step;
  const originY = 0.5 * (minY + maxY) - 0.5 * ny * step;

  const vKey = (ix, iy) => iy * vxCount + ix;
  const validVert = new Uint8Array(vxCount * vyCount);
  const edgeDists = new Float32Array(vxCount * vyCount);

  for (let iy = 0; iy < vyCount; iy++) {
    const y = originY + iy * step;
    for (let ix = 0; ix < vxCount; ix++) {
      const x = originX + ix * step;
      if (pointInPoly2D(x, y, contourCCW)) {
        const d = distToPolyBoundary2D(x, y, contourCCW);
        if (d >= borderClearance) {
          const idx = vKey(ix, iy);
          validVert[idx] = 1;
          edgeDists[idx] = d;
        }
      }
    }
  }

  // Mark active grid cells whose 4 corners are all safely inside contourCCW
  const activeCell = new Uint8Array(nx * ny);
  let activeCount = 0;
  for (let cy = 0; cy < ny; cy++) {
    for (let cx = 0; cx < nx; cx++) {
      if (
        validVert[vKey(cx, cy)] &&
        validVert[vKey(cx + 1, cy)] &&
        validVert[vKey(cx + 1, cy + 1)] &&
        validVert[vKey(cx, cy + 1)]
      ) {
        activeCell[cy * nx + cx] = 1;
        activeCount++;
      }
    }
  }

  // Fallback to flat floor if tray is too tiny to fit any pebble grid cells
  if (activeCount < 4) {
    mesh.addTriangulatedZ(contourCCW, [], zBase, true);
    return;
  }

  // Remove any diagonal pinch vertices so every boundary loop is strictly simple (degree-2)
  const isCellActive = (cx, cy) =>
    cx >= 0 && cx < nx && cy >= 0 && cy < ny && activeCell[cy * nx + cx] === 1;

  for (let pass = 0; pass < 8; pass++) {
    let changed = false;
    for (let iy = 1; iy < vyCount - 1; iy++) {
      for (let ix = 1; ix < vxCount - 1; ix++) {
        const c00 = isCellActive(ix - 1, iy - 1);
        const c10 = isCellActive(ix, iy - 1);
        const c11 = isCellActive(ix, iy);
        const c01 = isCellActive(ix - 1, iy);
        if (c00 && c11 && !c10 && !c01) {
          activeCell[(iy - 1) * nx + (ix - 1)] = 0;
          changed = true;
        } else if (!c00 && !c11 && c10 && c01) {
          activeCell[(iy - 1) * nx + ix] = 0;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  // Collect directed CCW boundary half-edges of the active cell union
  const nextEdge = new Map();
  const isBoundaryVert = new Uint8Array(vxCount * vyCount);

  for (let cy = 0; cy < ny; cy++) {
    for (let cx = 0; cx < nx; cx++) {
      if (!isCellActive(cx, cy)) continue;
      const v00 = vKey(cx, cy);
      const v10 = vKey(cx + 1, cy);
      const v11 = vKey(cx + 1, cy + 1);
      const v01 = vKey(cx, cy + 1);

      if (!isCellActive(cx, cy - 1)) {
        nextEdge.set(v00, v10);
        isBoundaryVert[v00] = 1;
        isBoundaryVert[v10] = 1;
      }
      if (!isCellActive(cx + 1, cy)) {
        nextEdge.set(v10, v11);
        isBoundaryVert[v10] = 1;
        isBoundaryVert[v11] = 1;
      }
      if (!isCellActive(cx, cy + 1)) {
        nextEdge.set(v11, v01);
        isBoundaryVert[v11] = 1;
        isBoundaryVert[v01] = 1;
      }
      if (!isCellActive(cx - 1, cy)) {
        nextEdge.set(v01, v00);
        isBoundaryVert[v01] = 1;
        isBoundaryVert[v00] = 1;
      }
    }
  }

  // Trace closed boundary loops
  const visited = new Set();
  const holeLoopsCCW = [];
  for (const startV of nextEdge.keys()) {
    if (visited.has(startV)) continue;
    const loop = [];
    let cur = startV;
    let guard = 0;
    while (cur !== undefined && !visited.has(cur) && guard < 20000) {
      visited.add(cur);
      const ix = cur % vxCount;
      const iy = (cur - ix) / vxCount;
      loop.push({ x: originX + ix * step, y: originY + iy * step });
      cur = nextEdge.get(cur);
      guard++;
    }
    if (loop.length >= 3 && signedArea2D(loop) > 0) {
      holeLoopsCCW.push(loop);
    }
  }

  if (holeLoopsCCW.length === 0) {
    mesh.addTriangulatedZ(contourCCW, [], zBase, true);
    return;
  }

  // 1. Bridge the smooth flat perimeter ring between contourCCW and the pebble grid boundary
  mesh.addTriangulatedZ(contourCCW, holeLoopsCCW, zBase, true);

  // 2. Create mesh vertices for all active grid vertices with smooth border fade
  const vertMeshIdx = new Int32Array(vxCount * vyCount);
  vertMeshIdx.fill(-1);
  const fadeStart = borderClearance;
  const fadeSpan = Math.max(1.0, params.pebbleMargin - borderClearance + 1.4);

  const getGridVertIdx = (ix, iy) => {
    const k = vKey(ix, iy);
    if (vertMeshIdx[k] !== -1) return vertMeshIdx[k];
    const x = originX + ix * step;
    const y = originY + iy * step;
    let z = zBase;
    if (!isBoundaryVert[k]) {
      let ft = (edgeDists[k] - fadeStart) / fadeSpan;
      if (ft > 0) {
        if (ft > 1) ft = 1;
        const fade = ft * ft * (3 - 2 * ft);
        z = zBase + evaluatePebbleHeight(x, y, pebbleSize, pebbleDepth) * fade;
      }
    }
    const idx = mesh.addVertex(x, y, z);
    vertMeshIdx[k] = idx;
    return idx;
  };

  // 3. Emit upward-facing triangles for every active grid cell (alternating diagonal for isotropic shading)
  for (let cy = 0; cy < ny; cy++) {
    for (let cx = 0; cx < nx; cx++) {
      if (!isCellActive(cx, cy)) continue;
      const a = getGridVertIdx(cx, cy);
      const b = getGridVertIdx(cx + 1, cy);
      const c = getGridVertIdx(cx + 1, cy + 1);
      const d = getGridVertIdx(cx, cy + 1);
      if (((cx + cy) & 1) === 0) {
        mesh.addTriIdx(a, b, c);
        mesh.addTriIdx(a, c, d);
      } else {
        mesh.addTriIdx(a, b, d);
        mesh.addTriIdx(b, c, d);
      }
    }
  }
}
