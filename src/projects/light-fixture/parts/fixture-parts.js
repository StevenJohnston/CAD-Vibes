/**
 * Wall Light Fixture — watertight mesh builders (Z-up mm).
 *
 * Supports:
 *   1. Screw-together mode (support-free):
 *      - buildThreadedBodyAndPole(L): Body + integral Top Pole + 3x M3 holes
 *        + radial counterbored FDM thread socket (wall tube)
 *        + bottom chamfered FDM thread socket with 45° roof (bulb)
 *      - buildThreadedWallTube(L): Ø13 shaft + precision pilot + external FDM thread
 *      - buildThreadedBulb(L): external FDM thread + 45° self-centering flare + rounded bulb
 *   2. Single-piece STL mode:
 *      - buildSinglePieceFixture(L): Body + Top Pole + Wall Tube + Bulb + M3 holes
 *        fused into a single watertight manifold shell, laid flat on Z = 0 for printing.
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import { addCylinder, addBox } from '../../../cad/primitives.js';
import { evalFdmThreadProfile } from '../../../cad/threads.js';

const TAU = Math.PI * 2;

function smoothLeadEnvelope(x, xStart, xEnd, fadeLen) {
  const f = Math.max(1e-4, Math.min(fadeLen, (xEnd - xStart) * 0.35));
  let env = 1.0;
  if (x - xStart < f) {
    const t = Math.max(0, Math.min(1, (x - xStart) / f));
    env = Math.min(env, t * t * (3 - 2 * t));
  }
  if (xEnd - x < f) {
    const t = Math.max(0, Math.min(1, (xEnd - x) / f));
    env = Math.min(env, t * t * (3 - 2 * t));
  }
  return env;
}

/** Adds a triangle, flipping its winding if needed so its normal faces (nx, ny, nz). */
function addOrientedTri(mb, a, b, c, nx, ny, nz) {
  const p = mb.positions;
  const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
  const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
  const cx = uy * vz - uz * vy;
  const cy = uz * vx - ux * vz;
  const cz = ux * vy - uy * vx;
  if (cx * nx + cy * ny + cz * nz >= 0) mb.addTriIdx(a, b, c);
  else mb.addTriIdx(a, c, b);
}

function addOrientedQuad(mb, a, b, c, d, nx, ny, nz) {
  addOrientedTri(mb, a, b, c, nx, ny, nz);
  addOrientedTri(mb, a, c, d, nx, ny, nz);
}

/**
 * Emits a watertight outer cylinder wall (z = 0..H, radius R, N segments) with
 * arbitrary rectangular (col, z) patches zipped seamlessly to circular rims on
 * the curved cylinder surface. Intermediate z-levels crossing any patch are
 * automatically included on the patch perimeter so there are zero T-junctions.
 */
function buildCylinderWallWithPatches(mb, L, features) {
  const N = L.bodySegments;
  const R = L.bodyR;
  const H = L.bodyH;
  const dTh = TAU / N;
  const wrap = (j) => ((j % N) + N) % N;
  const V = (j, z) => {
    const t = wrap(j) * dTh;
    return mb.addVertex(R * Math.cos(t), R * Math.sin(t), z);
  };

  // Collect all unique sorted Z-levels across [0, H] and every patch
  const rawZ = [0, H];
  for (const f of features) {
    rawZ.push(f.zLow, f.zHigh);
  }
  rawZ.sort((a, b) => a - b);
  const zLevels = [];
  for (const z of rawZ) {
    if (zLevels.length === 0 || z - zLevels[zLevels.length - 1] > 1e-4) {
      zLevels.push(z);
    }
  }
  const snapZ = (z) => {
    let best = zLevels[0];
    let bestD = Math.abs(z - best);
    for (let i = 1; i < zLevels.length; i++) {
      const d = Math.abs(z - zLevels[i]);
      if (d < bestD) { bestD = d; best = zLevels[i]; }
    }
    return best;
  };

  // Mark grid cells (col, row) owned by patches
  const owned = new Set();
  for (const f of features) {
    f._zLow = snapZ(f.zLow);
    f._zHigh = snapZ(f.zHigh);
    for (let ri = 0; ri < zLevels.length - 1; ri++) {
      if (zLevels[ri] >= f._zLow - 1e-4 && zLevels[ri + 1] <= f._zHigh + 1e-4) {
        for (let j = f.jc - f.halfCols; j < f.jc + f.halfCols; j++) {
          owned.add(`${wrap(j)},${ri}`);
        }
      }
    }
  }

  // Emit all non-owned outer wall quads
  for (let ri = 0; ri < zLevels.length - 1; ri++) {
    const za = zLevels[ri];
    const zb = zLevels[ri + 1];
    for (let j = 0; j < N; j++) {
      if (owned.has(`${j},${ri}`)) continue;
      const tm = (j + 0.5) * dTh;
      addOrientedQuad(mb, V(j, za), V(j + 1, za), V(j + 1, zb), V(j, zb), Math.cos(tm), Math.sin(tm), 0);
    }
  }

  // Zip each patch perimeter to its circular rim on the cylinder surface
  for (const f of features) {
    const th = f.jc * dTh;
    const nx = Math.cos(th), ny = Math.sin(th);
    const tx = -Math.sin(th), ty = Math.cos(th);
    const k = f.halfCols;
    const z1 = f._zLow;
    const z2 = f._zHigh;

    const innerZs = zLevels.filter(z => z > z1 + 1e-4 && z < z2 - 1e-4);

    // Ordered CCW perimeter in the tangent plane (t, Z)
    const rawPerim = [];
    for (let j = f.jc - k; j <= f.jc + k; j++) rawPerim.push([j, z1]);
    for (let i = 0; i < innerZs.length; i++) rawPerim.push([f.jc + k, innerZs[i]]);
    for (let j = f.jc + k; j >= f.jc - k; j--) rawPerim.push([j, z2]);
    for (let i = innerZs.length - 1; i >= 0; i--) rawPerim.push([f.jc - k, innerZs[i]]);

    const boundary = [];
    for (let i = 0; i < rawPerim.length; i++) {
      const [j, z] = rawPerim[i];
      const u = R * Math.sin((j - f.jc) * dTh);
      const v = z - f.zc;
      let ang = Math.atan2(v, u);
      if (boundary.length > 0) {
        const prev = boundary[boundary.length - 1].ang;
        while (ang < prev - 1e-9) ang += TAU;
      }
      boundary.push({ idx: V(j, z), ang });
    }

    const M = f.segments;
    const phi0 = boundary[0].ang;
    const rim = [];
    for (let m = 0; m < M; m++) {
      const phi = phi0 + (m / M) * TAU;
      const cu = f.rOpen * Math.cos(phi);
      const cv = f.rOpen * Math.sin(phi);
      const s = Math.sqrt(Math.max(1e-6, R * R - cu * cu));
      rim.push({
        idx: mb.addVertex(s * nx + cu * tx, s * ny + cu * ty, f.zc + cv),
        ang: phi
      });
    }

    // Zip outer perimeter (boundary) to inner circle (rim), both starting at phi0
    const nB = boundary.length;
    const nC = rim.length;
    const angAt = (arr, i) => arr[i % arr.length].ang + (i >= arr.length ? TAU : 0);
    let i = 0, j = 0;
    while (i < nB || j < nC) {
      const advanceB = j >= nC || (i < nB && angAt(boundary, i + 1) <= angAt(rim, j + 1));
      let aIdx, bIdx, cIdx;
      if (advanceB) {
        aIdx = boundary[i % nB].idx;
        bIdx = boundary[(i + 1) % nB].idx;
        cIdx = rim[j % nC].idx;
        i++;
      } else {
        aIdx = boundary[i % nB].idx;
        bIdx = rim[(j + 1) % nC].idx;
        cIdx = rim[j % nC].idx;
        j++;
      }
      // (t, Z, n) is right-handed -> CCW in (u, v) faces outward (+n)
      mb.addTriIdx(aIdx, bIdx, cIdx);
    }

    f.buildInterior(rim, phi0, nx, ny, tx, ty);
  }

  return V;
}

/** Adds radial blind screw hole interior walls + flat floor. */
function makeScrewHoleFeature(mb, L, jc) {
  const sBot = L.bodyR - L.screwDepth;
  const zc = L.screwZ;
  const r = L.screwR;
  const M = 24;
  return {
    jc,
    halfCols: L.screwPatchHalfCols,
    zLow: zc - L.screwPatchHalfH,
    zHigh: zc + L.screwPatchHalfH,
    zc,
    rOpen: r,
    segments: M,
    buildInterior(rim, phi0, nx, ny, tx, ty) {
      const floor = new Array(M);
      for (let m = 0; m < M; m++) {
        const phi = phi0 + (m / M) * TAU;
        const cu = r * Math.cos(phi);
        const cv = r * Math.sin(phi);
        floor[m] = mb.addVertex(sBot * nx + cu * tx, sBot * ny + cu * ty, zc + cv);
      }
      const cFloor = mb.addVertex(sBot * nx, sBot * ny, zc);
      for (let m = 0; m < M; m++) {
        const m1 = (m + 1) % M;
        const phi = phi0 + ((m + 0.5) / M) * TAU;
        const ox = Math.cos(phi) * tx, oy = Math.cos(phi) * ty, oz = Math.sin(phi);
        addOrientedQuad(mb, rim[m].idx, rim[m1].idx, floor[m1], floor[m], -ox, -oy, -oz);
        addOrientedTri(mb, floor[m], floor[m1], cFloor, nx, ny, 0);
      }
    }
  };
}

/**
 * Adds a radial counterbore pilot + right-hand internal FDM helical thread bore
 * on the -X side of the body for the screw-in wall arm tube.
 */
function makeRadialTubeSocketFeature(mb, L) {
  const M = 48;
  const zc = L.tubeZ;
  const rCb = L.tubePilotR;
  const sCb = L.tubeCbFloorS;
  const entryR = L.tubeThreadEntryR;
  const chD = L.tubeEntryChamfer;
  const nutMajorR = L.tubeNutMajorR;
  const nutMinorR = L.tubeNutMinorR;
  const pitch = L.tubePitch;
  const depth = L.tubeSocketDepth;

  return {
    jc: L.tubeCol,
    halfCols: L.tubePatchHalfCols,
    zLow: zc - L.tubePatchHalfH,
    zHigh: zc + L.tubePatchHalfH,
    zc,
    rOpen: rCb,
    segments: M,
    buildInterior(rim, phi0, nx, ny, tx, ty) {
      const ringAt = (sVal, radFn) => {
        const idxs = new Array(M);
        for (let m = 0; m < M; m++) {
          const phi = phi0 + (m / M) * TAU;
          const rad = typeof radFn === 'function' ? radFn(phi, m) : radFn;
          const cu = rad * Math.cos(phi);
          const cv = rad * Math.sin(phi);
          idxs[m] = mb.addVertex(sVal * nx + cu * tx, sVal * ny + cu * ty, zc + cv);
        }
        return idxs;
      };

      // Emit inward-facing helical quads between r0 (outer/larger s) and r1 (deeper/smaller s)
      // with diagonal (r0[m] -> r1[mPrev]) aligned to the right-hand helix!
      const connectInward = (r0, r1) => {
        for (let m = 0; m < M; m++) {
          const mPrev = (m - 1 + M) % M;
          mb.addTriIdx(r0[m], r1[m], r1[mPrev]);
          mb.addTriIdx(r0[m], r1[mPrev], r0[mPrev]);
        }
      };

      // 1. Counterbore cylindrical pilot wall (from curved rim to flat floor at sCb)
      const rimIdxs = rim.map(v => v.idx);
      const cbFloor = ringAt(sCb, rCb);
      connectInward(rimIdxs, cbFloor);

      // 2. Flat counterbore shoulder annulus at s = sCb (cbFloor -> thread mouth)
      const thMouth = ringAt(sCb, entryR);
      for (let m = 0; m < M; m++) {
        const m1 = (m + 1) % M;
        addOrientedQuad(mb, cbFloor[m], cbFloor[m1], thMouth[m1], thMouth[m], nx, ny, 0);
      }

      // 3. Entry chamfer + internal helical FDM thread bore going along -n (into the body)
      const dStart = chD;
      const dEnd = depth;
      const span = Math.max(0.5, dEnd - dStart);
      const stepD = pitch / M;
      const nSteps = Math.max(8, Math.round(span / stepD));
      const fadeLen = Math.min(pitch * 0.55, span * 0.28);

      let prevRing = thMouth;
      for (let k = 0; k <= nSteps; k++) {
        const d = dStart + (k / nSteps) * span;
        const env = smoothLeadEnvelope(d, dStart, dEnd, fadeLen);
        const sVal = sCb - d;
        const curRing = ringAt(sVal, (phi) => {
          // Right-hand thread going inward along -n: phase = d / pitch + phi / TAU
          const phase = (d - dStart) / pitch + phi / TAU;
          const prof = evalFdmThreadProfile(phase);
          return nutMajorR - (1.0 - prof) * (nutMajorR - nutMinorR) * env;
        });
        connectInward(prevRing, curRing);
        prevRing = curRing;
      }

      // 4. Flat back floor of blind thread bore at s = sCb - depth
      const sEnd = sCb - depth;
      const cEnd = mb.addVertex(sEnd * nx, sEnd * ny, zc);
      for (let m = 0; m < M; m++) {
        const m1 = (m + 1) % M;
        addOrientedTri(mb, prevRing[m], prevRing[m1], cEnd, nx, ny, 0);
      }
    }
  };
}

/**
 * Adds an outward-extruded horizontal wall tube directly from the curved body rim
 * to the wall face (Single-Piece STL mode).
 */
function makeSinglePieceTubeFeature(mb, L) {
  const M = 48;
  const zc = L.tubeZ;
  const r = L.tubeR;
  const sEnd = L.bodyR + L.tubeLength;
  const bev = Math.min(0.4, r * 0.15, L.tubeLength * 0.2);

  return {
    jc: L.tubeCol,
    halfCols: L.tubePatchHalfCols,
    zLow: zc - L.tubePatchHalfH,
    zHigh: zc + L.tubePatchHalfH,
    zc,
    rOpen: r,
    segments: M,
    buildInterior(rim, phi0, nx, ny, tx, ty) {
      const ringAt = (sVal, rad) => {
        const idxs = new Array(M);
        for (let m = 0; m < M; m++) {
          const phi = phi0 + (m / M) * TAU;
          const cu = rad * Math.cos(phi);
          const cv = rad * Math.sin(phi);
          idxs[m] = mb.addVertex(sVal * nx + cu * tx, sVal * ny + cu * ty, zc + cv);
        }
        return idxs;
      };

      const rEnd0 = ringAt(sEnd - bev, r);
      const rEnd1 = ringAt(sEnd, r - bev);
      const cEnd = mb.addVertex(sEnd * nx, sEnd * ny, zc);

      for (let m = 0; m < M; m++) {
        const m1 = (m + 1) % M;
        const phi = phi0 + ((m + 0.5) / M) * TAU;
        const ox = Math.cos(phi) * tx, oy = Math.cos(phi) * ty, oz = Math.sin(phi);
        addOrientedQuad(mb, rim[m].idx, rim[m1].idx, rEnd0[m1], rEnd0[m], ox, oy, oz);
        addOrientedQuad(mb, rEnd0[m], rEnd0[m1], rEnd1[m1], rEnd1[m], ox + nx, oy + ny, oz);
        addOrientedTri(mb, rEnd1[m], rEnd1[m1], cEnd, nx, ny, 0);
      }
    }
  };
}

/** Stitches the integral Top Pole (or flat top cap if poleH == 0) onto V(j, H). */
function addTopPoleOrCap(mb, V, L) {
  const N = L.bodySegments;
  const dTh = TAU / N;
  const R = L.bodyR;
  const H = L.bodyH;
  const pR = L.poleR;
  const pH = L.poleH;

  const makeRing = (rad, z) => {
    const idxs = new Array(N);
    for (let j = 0; j < N; j++) {
      const t = j * dTh;
      idxs[j] = mb.addVertex(rad * Math.cos(t), rad * Math.sin(t), z);
    }
    return idxs;
  };

  if (pH <= 0.1) {
    const cTop = mb.addVertex(0, 0, H);
    for (let j = 0; j < N; j++) {
      addOrientedTri(mb, V(j, H), V(j + 1, H), cTop, 0, 0, 1);
    }
    return;
  }

  const bev = Math.min(0.35, pR * 0.18, pH * 0.25);
  let pBot;
  if (pR < R - 0.05) {
    pBot = makeRing(pR, H);
    for (let j = 0; j < N; j++) {
      const j1 = (j + 1) % N;
      addOrientedQuad(mb, V(j, H), V(j1, H), pBot[j1], pBot[j], 0, 0, 1);
    }
  } else {
    pBot = new Array(N);
    for (let j = 0; j < N; j++) pBot[j] = V(j, H);
  }

  const pTop0 = makeRing(pR, H + pH - bev);
  const pTop1 = makeRing(pR - bev, H + pH);
  const cTop = mb.addVertex(0, 0, H + pH);
  for (let j = 0; j < N; j++) {
    const j1 = (j + 1) % N;
    const tm = (j + 0.5) * dTh;
    const cx = Math.cos(tm), cy = Math.sin(tm);
    addOrientedQuad(mb, pBot[j], pBot[j1], pTop0[j1], pTop0[j], cx, cy, 0);
    addOrientedQuad(mb, pTop0[j], pTop0[j1], pTop1[j1], pTop1[j], cx, cy, 1);
    addOrientedTri(mb, pTop1[j], pTop1[j1], cTop, 0, 0, 1);
  }
}

/**
 * Stitches a chamfered bottom internal FDM thread socket with a 45° support-free
 * conical roof onto the body bottom ring V(j, 0) (Screw-Together mode).
 */
function addBottomBulbSocket(mb, V, L) {
  const N = L.bodySegments; // 96
  const M = N / 2;          // 48
  const entryR = L.bulbSocketEntryR;
  const chZ = L.bulbSeatChamferH;
  const nutMajorR = L.bulbNutMajorR;
  const nutMinorR = L.bulbNutMinorR;
  const pitch = L.bulbPitch;
  const zTop = L.bulbSocketThreadTopZ;
  const zApex = L.bulbSocketRoofApexZ;

  const makeRing = (z, radFn) => {
    const idxs = new Array(M);
    for (let m = 0; m < M; m++) {
      const a = (m / M) * TAU;
      const rad = typeof radFn === 'function' ? radFn(m) : radFn;
      idxs[m] = mb.addVertex(rad * Math.cos(a), rad * Math.sin(a), z);
    }
    return idxs;
  };

  // 1. Mouth ring at z = 0 stitched 2-to-1 to outer bottom ring V(j, 0)
  const mouth = makeRing(0, entryR);
  for (let m = 0; m < M; m++) {
    const m1 = (m + 1) % M;
    const o0 = V(2 * m, 0);
    const o1 = V(2 * m + 1, 0);
    const o2 = V(2 * m + 2, 0);
    const i0 = mouth[m];
    const i1 = mouth[m1];
    mb.addTriIdx(o0, i0, o1);
    mb.addTriIdx(o1, i0, i1);
    mb.addTriIdx(o1, i1, o2);
  }

  // 2. 45° self-centering entry chamfer + helical internal thread rings
  const span = Math.max(0.5, zTop - chZ);
  const stepZ = pitch / M;
  const nSteps = Math.max(8, Math.round(span / stepZ));
  const fadeLen = Math.min(pitch * 0.55, span * 0.28);

  const rings = [mouth];
  for (let k = 0; k <= nSteps; k++) {
    const z = chZ + (k / nSteps) * span;
    const env = smoothLeadEnvelope(z, chZ, zTop, fadeLen);
    rings.push(makeRing(z, (m) => {
      const phase = (z - chZ) / pitch - m / M;
      const prof = evalFdmThreadProfile(phase);
      return nutMajorR - (1.0 - prof) * (nutMajorR - nutMinorR) * env;
    }));
  }

  for (let k = 0; k < rings.length - 1; k++) {
    const r0 = rings[k];
    const r1 = rings[k + 1];
    for (let m = 0; m < M; m++) {
      const m1 = (m + 1) % M;
      mb.addQuadIdx(r0[m], r1[m], r1[m1], r0[m1]);
    }
  }

  // 3. 45° support-free conical roof to apex
  const topRing = rings[rings.length - 1];
  const apex = mb.addVertex(0, 0, zApex);
  for (let m = 0; m < M; m++) {
    const m1 = (m + 1) % M;
    mb.addTriIdx(topRing[m], apex, topRing[m1]);
  }
}

/**
 * Stitches the integral rounded bulb hanging downward from V(j, 0) to z = -bulbLength
 * (Single-Piece STL mode).
 */
function addIntegralBottomBulb(mb, V, L) {
  const N = L.bodySegments;
  const dTh = TAU / N;
  const R = L.bodyR;
  const br = L.bulbR;
  const straight = Math.max(0.2, L.bulbLength - br);

  const makeRing = (rad, z) => {
    const idxs = new Array(N);
    for (let j = 0; j < N; j++) {
      const t = j * dTh;
      idxs[j] = mb.addVertex(rad * Math.cos(t), rad * Math.sin(t), z);
    }
    return idxs;
  };

  let bTop;
  if (Math.abs(br - R) > 0.05) {
    bTop = makeRing(br, 0);
    const nz = br < R ? -1 : 1;
    for (let j = 0; j < N; j++) {
      const j1 = (j + 1) % N;
      addOrientedQuad(mb, V(j, 0), V(j1, 0), bTop[j1], bTop[j], 0, 0, nz);
    }
  } else {
    bTop = new Array(N);
    for (let j = 0; j < N; j++) bTop[j] = V(j, 0);
  }

  const rings = [bTop, makeRing(br, -straight)];
  const domeSteps = 12;
  for (let i = 1; i < domeSteps; i++) {
    const beta = (i / domeSteps) * (Math.PI * 0.5);
    rings.push(makeRing(br * Math.cos(beta), -straight - br * Math.sin(beta)));
  }

  for (let k = 0; k < rings.length - 1; k++) {
    const r0 = rings[k];
    const r1 = rings[k + 1];
    for (let j = 0; j < N; j++) {
      const j1 = (j + 1) % N;
      // Moving downward along -Z: (r0[j], r1[j], r1[j1], r0[j1]) faces outward!
      mb.addQuadIdx(r0[j], r1[j], r1[j1], r0[j1]);
    }
  }

  const lastRing = rings[rings.length - 1];
  const tip = mb.addVertex(0, 0, -L.bulbLength);
  for (let j = 0; j < N; j++) {
    const j1 = (j + 1) % N;
    mb.addTriIdx(lastRing[j], tip, lastRing[j1]);
  }
}

/**
 * Helper to append an external right-hand FDM helical thread stack of rings
 * onto `rings[]` from zStart to zEnd (strictly increasing Z).
 */
function pushExternalThreadRings(mb, rings, opts) {
  const { zStart, zEnd, majorR, minorR, pitch, segments } = opts;
  const span = Math.max(0.5, zEnd - zStart);
  const stepZ = pitch / segments;
  const nSteps = Math.max(8, Math.round(span / stepZ));
  const fadeLen = Math.min(pitch * 0.55, span * 0.28);

  for (let k = 0; k <= nSteps; k++) {
    const z = zStart + (k / nSteps) * span;
    const env = smoothLeadEnvelope(z, zStart, zEnd, fadeLen);
    const idxs = new Array(segments);
    for (let s = 0; s < segments; s++) {
      const a = (s / segments) * TAU;
      const phase = (z - zStart) / pitch - s / segments;
      const prof = evalFdmThreadProfile(phase);
      const r = minorR + prof * (majorR - minorR) * env;
      idxs[s] = mb.addVertex(r * Math.cos(a), r * Math.sin(a), z);
    }
    rings.push(idxs);
  }
}

/** Connects a stack of concentric M-vertex rings (increasing Z) with outward normals + pole caps. */
function stitchClosedRingStack(mb, rings, zBotPole, zTopPole) {
  const M = rings[0].length;
  const botPole = mb.addVertex(0, 0, zBotPole);
  const topPole = mb.addVertex(0, 0, zTopPole);

  const first = rings[0];
  for (let s = 0; s < M; s++) {
    const s1 = (s + 1) % M;
    mb.addTriIdx(botPole, first[s1], first[s]);
  }
  for (let k = 0; k < rings.length - 1; k++) {
    const r0 = rings[k];
    const r1 = rings[k + 1];
    for (let s = 0; s < M; s++) {
      const s1 = (s + 1) % M;
      // Diagonal (r0[s] -> r1[s1]) follows constant right-hand helix phase!
      mb.addQuadIdx(r0[s], r0[s1], r1[s1], r1[s]);
    }
  }
  const last = rings[rings.length - 1];
  for (let s = 0; s < M; s++) {
    const s1 = (s + 1) % M;
    mb.addTriIdx(last[s], last[s1], topPole);
  }
}

/**
 * Screw-Together Part 1: Fixture Body + integral Top Pole + 3x M3 holes
 * + radial counterbored wall-tube thread socket + bottom bulb thread socket.
 * Prints upright on Z = 0 with ZERO supports!
 */
export function buildThreadedBodyAndPole(L) {
  const mb = new ManifoldMeshBuilder();
  const features = [];

  for (const jc of L.activeScrewCols) {
    features.push(makeScrewHoleFeature(mb, L, jc));
  }
  features.push(makeRadialTubeSocketFeature(mb, L));

  const V = buildCylinderWallWithPatches(mb, L, features);
  addTopPoleOrCap(mb, V, L);
  addBottomBulbSocket(mb, V, L);

  mb.ensureOutwardWinding();
  return mb;
}

/**
 * Screw-Together Part 2: Wall Arm Tube with precision pilot shoulder & external FDM thread.
 * Prints upright on Z = 0 (wall end flat on bed, threaded stud pointing up) — ZERO supports!
 */
export function buildThreadedWallTube(L) {
  const mb = new ManifoldMeshBuilder();
  const M = 48;
  const r = L.tubeR;
  const shaftLen = L.tubeShaftLen;
  const studLen = L.tubeStudLen;
  const majorR = L.tubeThreadMajorR;
  const minorR = L.tubeThreadMinorR;
  const botBev = Math.min(0.35, r * 0.15);
  const tipBev = Math.min(0.6, (majorR - minorR) + 0.2, studLen * 0.2);

  const circleRing = (rad, z) => {
    const idxs = new Array(M);
    for (let s = 0; s < M; s++) {
      const a = (s / M) * TAU;
      idxs[s] = mb.addVertex(rad * Math.cos(a), rad * Math.sin(a), z);
    }
    return idxs;
  };

  const rings = [];
  rings.push(circleRing(r - botBev, 0));
  rings.push(circleRing(r, botBev));
  rings.push(circleRing(r, shaftLen));

  // Step inward cleanly onto the threaded stud shoulder (upward face = zero overhang!)
  const neckZ = Math.min(0.45, studLen * 0.12);
  rings.push(circleRing(minorR, shaftLen));

  const zThStart = shaftLen + neckZ;
  const zThEnd = shaftLen + studLen - tipBev;
  pushExternalThreadRings(mb, rings, {
    zStart: zThStart,
    zEnd: zThEnd,
    majorR,
    minorR,
    pitch: L.tubePitch,
    segments: M
  });

  rings.push(circleRing(Math.max(0.8, minorR - tipBev * 0.7), shaftLen + studLen));
  stitchClosedRingStack(mb, rings, 0, shaftLen + studLen);
  mb.ensureOutwardWinding();
  return mb;
}

/**
 * Screw-Together Part 3: Bulb with external FDM thread stud & 45° self-centering flare.
 * Prints upright on Z = 0 (stud tip down, rounded dome up) — ZERO supports!
 */
export function buildThreadedBulb(L) {
  const mb = new ManifoldMeshBuilder();
  const M = 48;
  const br = L.bulbR;
  const majorR = L.bulbThreadMajorR;
  const minorR = L.bulbThreadMinorR;
  const studLen = L.bulbStudLen;
  const flareH = L.bulbFlareH;
  const tipBev = Math.min(0.5, (majorR - minorR) + 0.15, studLen * 0.2);

  const circleRing = (rad, z) => {
    const idxs = new Array(M);
    for (let s = 0; s < M; s++) {
      const a = (s / M) * TAU;
      idxs[s] = mb.addVertex(rad * Math.cos(a), rad * Math.sin(a), z);
    }
    return idxs;
  };

  const rings = [];
  rings.push(circleRing(Math.max(0.8, minorR - tipBev * 0.7), 0));

  pushExternalThreadRings(mb, rings, {
    zStart: tipBev,
    zEnd: studLen,
    majorR,
    minorR,
    pitch: L.bulbPitch,
    segments: M
  });

  // 45° support-free flare from stud up to bulb body (nests flush into body's bottom chamfer!)
  const zSeat = studLen + flareH;
  if (L.bulbSeatR < br - 0.05) {
    // Edge case: bulb wider than body socket entry — flare at 45° to seatR, then 45° to full bulbR
    const extraH = br - L.bulbSeatR;
    rings.push(circleRing(L.bulbSeatR, zSeat));
    rings.push(circleRing(br, zSeat + extraH));
  } else {
    rings.push(circleRing(br, zSeat));
  }

  // Cylindrical bulb body + hemispherical dome tip
  const zDomeStart = Math.max(zSeat + 0.2, zSeat + L.bulbLength - br);
  rings.push(circleRing(br, zDomeStart));

  const domeSteps = 12;
  for (let i = 1; i < domeSteps; i++) {
    const beta = (i / domeSteps) * (Math.PI * 0.5);
    rings.push(circleRing(br * Math.cos(beta), zDomeStart + br * Math.sin(beta)));
  }

  const zTip = zSeat + L.bulbLength;
  stitchClosedRingStack(mb, rings, 0, zTip);
  mb.ensureOutwardWinding();
  return mb;
}

/**
 * Single-Piece All-in-One Fixture: Body + Top Pole + Wall Arm Tube + Bulb + 3x M3 holes
 * fused into ONE watertight single-shell STL, laid flat on Z = 0 for maximum arm strength.
 */
export function buildSinglePieceFixture(L) {
  const mb = new ManifoldMeshBuilder();
  const features = [];

  for (const jc of L.activeScrewCols) {
    features.push(makeScrewHoleFeature(mb, L, jc));
  }
  features.push(makeSinglePieceTubeFeature(mb, L));

  const V = buildCylinderWallWithPatches(mb, L, features);
  addTopPoleOrCap(mb, V, L);
  addIntegralBottomBulb(mb, V, L);

  mb.ensureOutwardWinding();

  // Lay flat on its side for printing: (x, y, z) -> (x, z, maxR - y)
  mb.rotateX(-Math.PI / 2);
  mb.translate(0, 0, L.singlePrintMaxR);
  return mb;
}

/** Thin plate standing in for the wall surface (assembly coordinates). */
export function buildWallPlate(L) {
  const mb = new ManifoldMeshBuilder();
  const s = L.wallPlateSize / 2;
  addBox(mb, L.wallX - 3, L.wallX, -s, s, L.tubeZ - s, L.tubeZ + s);
  return mb;
}

/** M3 socket-cap screws sitting in the radial holes (assembly coordinates). */
export function buildScrews(L) {
  const mb = new ManifoldMeshBuilder();
  const single = new ManifoldMeshBuilder();
  const shankLen = L.screwDepth + L.screwProtrusion;
  addCylinder(single, 0, 0, 0, shankLen, Math.min(1.45, L.screwR - 0.05), 24);
  addCylinder(single, 0, 0, shankLen, shankLen + 3.0, 2.75, 32, 0, 0.3);
  const s0 = L.bodyR - L.screwDepth;
  const dTh = TAU / L.bodySegments;
  for (const jc of L.activeScrewCols) {
    const th = jc * dTh;
    const n = [Math.cos(th), Math.sin(th)];
    const t = [-Math.sin(th), Math.cos(th)];
    mb.appendMapped(single, (x, y, z) => [
      x * t[0] + (s0 + z) * n[0],
      x * t[1] + (s0 + z) * n[1],
      L.screwZ + y
    ]);
  }
  return mb;
}
