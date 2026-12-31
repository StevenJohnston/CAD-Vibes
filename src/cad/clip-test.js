/**
 * Clip / interpenetration test framework (project-agnostic, headless).
 *
 * What it measures, for a pair of parts in a given pose:
 *   - surfacePctA / surfacePctB: % of area-weighted surface samples on A
 *     (resp. B) that lie *inside* the other solid, beyond a small contact
 *     tolerance. A designed sliding fit (pin in a bore with clearance)
 *     scores 0; a part slicing through another scores high.
 *   - overlapMm3 / overlapPctSmaller: Monte-Carlo estimate of the actual
 *     intersection *volume*, as a % of the smaller part's exact volume.
 *     This is the headline "% clip" number.
 *   - maxDepthMm: deepest estimated penetration of a surface sample into
 *     the other solid (ray cast along -normal).
 *
 * Material-aware tolerances: parts carry `meta.material` (e.g. 'TPU',
 * 'PETG'). Flexible materials (TPU / silicone / rubber — matched by
 * pattern, never by part id) get a wider allowance because they compress
 * by design; rigid plastics and hardware get near-zero allowances. The
 * pair's tolerance is the more permissive of its two parts, so a spring
 * pressing on a plate is judged by the spring's flexibility, while two
 * hard plates must not clip at all. All thresholds are configurable.
 *
 * Sampling covers the *full animation*: every tour step is sampled on a
 * uniform progress grid plus every clip t0/t1 boundary (and the midpoint
 * of each clip window), so a brief mid-flight slice cannot hide between
 * grid points. Poses are cached by (part, position, spin angle), so
 * static context parts are indexed once.
 *
 * Poses replicate CADViewport's guide-mode transform exactly: holder
 * position = assemblyTransform.position + evalWaypointPath(clip), holder
 * rotation = assemblyTransform.rotation, and clip spin is a rotation
 * about the mesh-bounds centre (or the part pivot when the clip has no
 * spin), with 'return' / 'hold' / 'pre' / default easing as in viewport.js.
 * Euler order is XYZ, matching THREE.Euler order 'XYZ'.
 */

import { evalWaypointPath } from './viewport.js';

// ---------------------------------------------------------------------------
// Small math helpers
// ---------------------------------------------------------------------------

const clamp01 = (v) => Math.max(0, Math.min(1, v));

function rotX(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [1, 0, 0, 0, c, -s, 0, s, c];
}
function rotY(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, 0, s, 0, 1, 0, -s, 0, c];
}
function rotZ(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, -s, 0, s, c, 0, 0, 0, 1];
}
function matMul(a, b) { // a * b, row-major 3x3
  const out = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  }
  return out;
}
function matVec(m, v) {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2]
  ];
}
const eulerXYZ = (rot) => matMul(rotX(rot[0] || 0), matMul(rotY(rot[1] || 0), rotZ(rot[2] || 0)));
const axisMat = (axis, angle) => (axis === 'x' ? rotX(angle) : axis === 'z' ? rotZ(angle) : rotY(angle));

function easeInOutCubic(t) {
  const u = clamp01(t);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) * 0.5;
}

/** Halton radical inverse — deterministic low-discrepancy sampling. */
function halton(index, base) {
  let f = 1, r = 0, i = index + 1;
  while (i > 0) { f /= base; r += f * (i % base); i = Math.floor(i / base); }
  return r;
}

// ---------------------------------------------------------------------------
// Pose resolution (mirrors CADViewport guide-mode rendering)
// ---------------------------------------------------------------------------

export function clipSpinAngle(clip, localU) {
  if (!clip?.spin) return 0;
  const turns = Number(clip.spin.turns) || 0;
  const u = clamp01(localU);
  switch (clip.spin.mode) {
    case 'return': return Math.sin(u * Math.PI) * turns * Math.PI * 2;
    case 'hold': return easeInOutCubic(u) * turns * Math.PI * 2;
    case 'pre': return turns * Math.PI * 2;
    default: return (1 - easeInOutCubic(u)) * turns * Math.PI * 2;
  }
}

export function resolveGuidePose(part, clip, progress) {
  const at = part.assemblyTransform || {};
  const basePos = at.position || [0, 0, 0];
  const baseRot = at.rotation || [0, 0, 0];
  const basePivot = at.pivot || [0, 0, 0];
  if (!clip) return { position: [...basePos], rotation: [...baseRot], pivot: [...basePivot], spinAngle: 0, localU: 1 };
  const t0 = clip.t0 ?? 0, t1 = clip.t1 ?? 1;
  const span = Math.max(0.001, t1 - t0);
  const localU = progress <= t0 ? 0 : progress >= t1 ? 1 : (progress - t0) / span;
  const [dx, dy, dz] = evalWaypointPath(clip.waypoints, localU, clip.segFractions);
  let pivot = basePivot;
  if (clip.spin && part.bounds) {
    pivot = [
      0.5 * (part.bounds.minX + part.bounds.maxX),
      0.5 * (part.bounds.minY + part.bounds.maxY),
      0.5 * (part.bounds.minZ + part.bounds.maxZ)
    ];
  }
  return {
    position: [basePos[0] + dx, basePos[1] + dy, basePos[2] + dz],
    rotation: [...baseRot],
    pivot: [...pivot],
    spinAngle: clipSpinAngle(clip, localU),
    localU
  };
}

/** World-space triangles for a part at a resolved pose. */
export function transformMesh(part, pose) {
  const p = part.mesh.positions, idx = part.mesh.indices;
  const R = eulerXYZ(pose.rotation);
  const spinMat = pose.spinAngle ? axisMat(pose.spinAxis || 'y', pose.spinAngle) : null;
  const n = p.length / 3;
  const pos = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    let v = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
    if (spinMat) {
      const r = matVec(spinMat, [v[0] - pose.pivot[0], v[1] - pose.pivot[1], v[2] - pose.pivot[2]]);
      v = [pose.pivot[0] + r[0], pose.pivot[1] + r[1], pose.pivot[2] + r[2]];
    }
    const w = matVec(R, v);
    pos[i * 3] = pose.position[0] + w[0];
    pos[i * 3 + 1] = pose.position[1] + w[1];
    pos[i * 3 + 2] = pose.position[2] + w[2];
  }
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    if (pos[i] < minX) minX = pos[i]; if (pos[i] > maxX) maxX = pos[i];
    if (pos[i + 1] < minY) minY = pos[i + 1]; if (pos[i + 1] > maxY) maxY = pos[i + 1];
    if (pos[i + 2] < minZ) minZ = pos[i + 2]; if (pos[i + 2] > maxZ) maxZ = pos[i + 2];
  }
  return {
    positions: pos,
    indices: idx,
    bounds: { minX, maxX, minY, maxY, minZ, maxZ, sizeX: maxX - minX, sizeY: maxY - minY, sizeZ: maxZ - minZ },
    volumeMm3: Math.abs(part.mesh.getSignedVolumeMm3 ? part.mesh.getSignedVolumeMm3() : signedVolume(pos, idx))
  };
}

function signedVolume(pos, idx) {
  let vol6 = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    vol6 += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1])
      - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c])
      + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  return vol6 / 6;
}

// ---------------------------------------------------------------------------
// BVH over world triangles (ray casting for inside tests + depth probes)
// ---------------------------------------------------------------------------

const LEAF_SIZE = 8;

export class MeshIndex {
  constructor(worldMesh) {
    this.pos = worldMesh.positions;
    this.idx = worldMesh.indices;
    this.bounds = worldMesh.bounds;
    this.volumeMm3 = worldMesh.volumeMm3;
    const n = this.idx.length / 3;
    this.triCount = n;
    this.cumArea = new Float64Array(n + 1);
    let areaSum = 0;
    for (let t = 0; t < n; t++) {
      areaSum += triArea(this.pos, this.idx[t * 3], this.idx[t * 3 + 1], this.idx[t * 3 + 2]);
      this.cumArea[t + 1] = areaSum;
    }
    this.totalArea = areaSum || 1;
    this.order = new Uint32Array(n);
    for (let t = 0; t < n; t++) this.order[t] = t;
    // Precompute per-triangle bounds once (the BVH build consults them at
    // every level — recomputing + allocating arrays there was the hotspot).
    this.triBounds = new Float64Array(n * 6);
    for (let t = 0; t < n; t++) {
      const p = this.pos, i0 = this.idx[t * 3] * 3, i1 = this.idx[t * 3 + 1] * 3, i2 = this.idx[t * 3 + 2] * 3, o = t * 6;
      this.triBounds[o] = Math.min(p[i0], p[i1], p[i2]);
      this.triBounds[o + 1] = Math.min(p[i0 + 1], p[i1 + 1], p[i2 + 1]);
      this.triBounds[o + 2] = Math.min(p[i0 + 2], p[i1 + 2], p[i2 + 2]);
      this.triBounds[o + 3] = Math.max(p[i0], p[i1], p[i2]);
      this.triBounds[o + 4] = Math.max(p[i0 + 1], p[i1 + 1], p[i2 + 1]);
      this.triBounds[o + 5] = Math.max(p[i0 + 2], p[i1 + 2], p[i2 + 2]);
    }
    this._nodes = []; // {minX..maxZ, left, right, start, count}  count>0 => leaf
    this._build(0, n, 0);
  }

  _build(start, end, depth) {
    const node = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity, left: -1, right: -1, start, count: 0 };
    const nodeId = this._nodes.length;
    this._nodes.push(node);
    for (let k = start; k < end; k++) {
      const o = this.order[k] * 6, tb = this.triBounds;
      if (tb[o] < node.minX) node.minX = tb[o]; if (tb[o + 1] < node.minY) node.minY = tb[o + 1]; if (tb[o + 2] < node.minZ) node.minZ = tb[o + 2];
      if (tb[o + 3] > node.maxX) node.maxX = tb[o + 3]; if (tb[o + 4] > node.maxY) node.maxY = tb[o + 4]; if (tb[o + 5] > node.maxZ) node.maxZ = tb[o + 5];
    }
    const count = end - start;
    if (count <= LEAF_SIZE || depth > 24) { node.count = count; return nodeId; }
    const axis = (node.maxX - node.minX >= node.maxY - node.minY && node.maxX - node.minX >= node.maxZ - node.minZ) ? 0
      : (node.maxY - node.minY >= node.maxZ - node.minZ ? 1 : 2);
    const mid = start + Math.floor(count / 2);
    // Median split on the centroid of the tri bounds along the longest axis.
    const tb = this.triBounds;
    const slice = Array.from(this.order.subarray(start, end))
      .sort((a, b2) => (tb[a * 6 + axis] + tb[a * 6 + axis + 3]) - (tb[b2 * 6 + axis] + tb[b2 * 6 + axis + 3]));
    this.order.set(slice, start);
    node.left = this._build(start, mid, depth + 1);
    node.right = this._build(mid, end, depth + 1);
    return nodeId;
  }

  _rayAabbHit(node, o, d, invD, tMax) {
    let tmin = 0, tmax = tMax;
    const axes = [[node.minX, node.maxX, 0], [node.minY, node.maxY, 1], [node.minZ, node.maxZ, 2]];
    for (const [lo, hi, ai] of axes) {
      const id = invD[ai];
      if (id === Infinity) { if (o[ai] < lo || o[ai] > hi) return false; }
      else {
        let t0 = (lo - o[ai]) * id, t1 = (hi - o[ai]) * id;
        if (t0 > t1) { const tmp = t0; t0 = t1; t1 = tmp; }
        if (t0 > tmin) tmin = t0;
        if (t1 < tmax) tmax = t1;
        if (tmax < tmin) return false;
      }
    }
    return true;
  }

  _rayTri(o, d, t) {
    const p = this.pos;
    const a = this.idx[t * 3] * 3, b = this.idx[t * 3 + 1] * 3, c = this.idx[t * 3 + 2] * 3;
    const e1 = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
    const e2 = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
    const px = d[1] * e2[2] - d[2] * e2[1], py = d[2] * e2[0] - d[0] * e2[2], pz = d[0] * e2[1] - d[1] * e2[0];
    const det = e1[0] * px + e1[1] * py + e1[2] * pz;
    if (Math.abs(det) < 1e-12) return -1;
    const inv = 1 / det;
    const tv = [o[0] - p[a], o[1] - p[a + 1], o[2] - p[a + 2]];
    const u = (tv[0] * px + tv[1] * py + tv[2] * pz) * inv;
    const qx = tv[1] * e1[2] - tv[2] * e1[1], qy = tv[2] * e1[0] - tv[0] * e1[2], qz = tv[0] * e1[1] - tv[1] * e1[0];
    const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
    // Half-open barycentric rule: accept u,v >= 0 and u+v < 1. A ray
    // through a shared edge/diagonal then counts exactly once, so parity
    // stays correct on tessellated flat faces (the previous symmetric
    // tolerance double-counted diagonals and flipped inside/outside).
    if (u < -1e-9 || v < -1e-9 || u + v >= 1 - 1e-9) return -1;
    const tt = (e2[0] * qx + e2[1] * qy + e2[2] * qz) * inv;
    return tt > 1e-7 ? tt : -1;
  }

  _traverse(o, d, tMax, visit) {
    const invD = [1 / d[0], 1 / d[1], 1 / d[2]];
    const stack = [0];
    while (stack.length) {
      const node = this._nodes[stack.pop()];
      if (!this._rayAabbHit(node, o, d, invD, tMax)) continue;
      if (node.count > 0) {
        for (let k = node.start; k < node.start + node.count; k++) {
          const hit = this._rayTri(o, d, this.order[k]);
          if (hit > 0 && visit(hit, this.order[k]) === false) return;
        }
      } else {
        stack.push(node.left, node.right);
      }
    }
  }

  /** Parity point-in-solid test. Ray is deliberately skewed off the axes
   *  so it does not thread triangle diagonals / shared edges (which would
   *  double-count a crossing and flip the parity). */
  pointInside(point) {
    let crossings = 0;
    this._traverse(point, [1, 0.37, 0.53], Infinity, () => { crossings++; });
    return (crossings & 1) === 1;
  }

  /** Nearest hit distance along dir (Infinity if none). */
  nearestHit(origin, dir) {
    let best = Infinity;
    this._traverse(origin, dir, best, (t) => { if (t < best) best = t; return true; });
    return best;
  }

  /** Deterministic area-weighted surface sample (index i). Returns {point, normal}. */
  surfaceSample(i) {
    const target = halton(i, 2) * this.totalArea;
    let lo = 0, hi = this.triCount - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (this.cumArea[mid + 1] < target) lo = mid + 1; else hi = mid; }
    const t = lo;
    const p = this.pos;
    const a = this.idx[t * 3] * 3, b = this.idx[t * 3 + 1] * 3, c = this.idx[t * 3 + 2] * 3;
    const u = halton(i, 3), v = halton(i, 5);
    const s = u + v > 1 ? [1 - u, 1 - v] : [u, v];
    const point = [
      p[a] + (p[b] - p[a]) * s[0] + (p[c] - p[a]) * s[1],
      p[a + 1] + (p[b + 1] - p[a + 1]) * s[0] + (p[c + 1] - p[a + 1]) * s[1],
      p[a + 2] + (p[b + 2] - p[a + 2]) * s[0] + (p[c + 2] - p[a + 2]) * s[1]
    ];
    const e1 = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
    const e2 = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
    let nrm = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const len = Math.hypot(...nrm) || 1;
    nrm = nrm.map((x) => x / len);
    return { point, normal: nrm };
  }
}

function triArea(p, ia, ib, ic) {
  const ax = p[ia * 3], ay = p[ia * 3 + 1], az = p[ia * 3 + 2];
  const e1x = p[ib * 3] - ax, e1y = p[ib * 3 + 1] - ay, e1z = p[ib * 3 + 2] - az;
  const e2x = p[ic * 3] - ax, e2y = p[ic * 3 + 1] - ay, e2z = p[ic * 3 + 2] - az;
  return 0.5 * Math.hypot(e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x);
}

// ---------------------------------------------------------------------------
// Pair metrics
// ---------------------------------------------------------------------------

function surfacePenetration(src, dst, samples, contactTolMm, depthStride = 8) {
  let inside = 0, maxDepth = 0, probed = 0;
  for (let i = 0; i < samples; i++) {
    const { point, normal } = src.surfaceSample(i);
    // Test a point nudged 0.02 mm into the source solid: samples landing
    // exactly on a destination face plane (e.g. the thumb-cap socket
    // floor) miscount parity, and contact faces should not count anyway.
    if (!dst.pointInside([point[0] + normal[0] * 0.02, point[1] + normal[1] * 0.02, point[2] + normal[2] * 0.02])) continue;
    // A sample exactly on a shared contact face also passes parity, so
    // require the other solid to surround the sample on BOTH sides:
    // exits along +normal and -normal must both be real distances
    // (> contactTol). A coincident contact face has solid on only one
    // side (the other direction exits through the void); a genuinely
    // buried surface exits the other solid in every direction.
    // Probe origins are nudged along the ray *and* off face planes with a
    // *tiny* fixed diagonal: a ray travelling exactly in a face plane
    // (e.g. x = 0) misses the top/bottom faces it should hit. The nudge
    // must stay well under thin interference widths (~0.06 mm press
    // fits), or the origin lands outside the other solid and depths
    // inflate to the far wall.
    const probeOrigin = (d) => [point[0] + d[0] * 0.004 + 0.002, point[1] + d[1] * 0.004 + 0.003, point[2] + d[2] * 0.004 + 0.001];
    // Guard: if the nudge lands the origin past a thin destination wall
    // (sample sitting on a press-fit flank), nearestHit would report the
    // far outer boundary instead of the wall and inflate the depth.
    // A genuinely buried sample keeps both probe origins inside.
    const originPlus = probeOrigin(normal);
    const originMinus = probeOrigin([-normal[0], -normal[1], -normal[2]]);
    if (!dst.pointInside(originPlus) || !dst.pointInside(originMinus)) continue;
    const exitPlus = dst.nearestHit(originPlus, normal);
    const exitMinus = dst.nearestHit(originMinus, [-normal[0], -normal[1], -normal[2]]);
    if (exitPlus === Infinity || exitMinus === Infinity
      || exitPlus <= contactTolMm || exitMinus <= contactTolMm) continue;
    inside++;
    // Penetration depth = nearest exit over 14 directions (axes + face
    // and body diagonals) on a subsample. Normal-only measures the chord
    // through the other solid for lateral faces; axis-only misses a
    // boundary that lies diagonally off every axis (e.g. the socket
    // hole surface beside a press-fit bolt head).
    if (probed++ % depthStride === 0) {
      let depth = Math.min(exitPlus, exitMinus);
      for (const d2 of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1],
        [1,1,0],[1,-1,0],[-1,1,0],[-1,-1,0],[1,0,1],[1,0,-1],[-1,0,1],[-1,0,-1],
        [0,1,1],[0,1,-1],[0,-1,1],[0,-1,-1],[1,1,1],[1,1,-1],[1,-1,1],[1,-1,-1],
        [-1,1,1],[-1,1,-1],[-1,-1,1],[-1,-1,-1]]) {
        const len = Math.hypot(...d2);
        const dir = d2.map((v) => v / len);
        const hit = dst.nearestHit(probeOrigin(dir), dir);
        if (hit !== Infinity && hit < depth) depth = hit;
      }
      if (depth > maxDepth) maxDepth = depth;
    }
  }
  return { pct: (100 * inside) / Math.max(1, samples), maxDepth };
}

export function estimateOverlapVolume(a, b, samples) {
  const lo = [Math.max(a.bounds.minX, b.bounds.minX), Math.max(a.bounds.minY, b.bounds.minY), Math.max(a.bounds.minZ, b.bounds.minZ)];
  const hi = [Math.min(a.bounds.maxX, b.bounds.maxX), Math.min(a.bounds.maxY, b.bounds.maxY), Math.min(a.bounds.maxZ, b.bounds.maxZ)];
  if (lo[0] >= hi[0] || lo[1] >= hi[1] || lo[2] >= hi[2]) return { overlapMm3: 0, samples, bboxVolumeMm3: 0 };
  const bboxVol = (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]);
  let both = 0;
  for (let i = 0; i < samples; i++) {
    const pt = [lo[0] + halton(i, 2) * (hi[0] - lo[0]), lo[1] + halton(i, 3) * (hi[1] - lo[1]), lo[2] + halton(i, 5) * (hi[2] - lo[2])];
    if (a.pointInside(pt) && b.pointInside(pt)) both++;
  }
  const frac = both / Math.max(1, samples);
  const stderr = bboxVol * Math.sqrt(Math.max(frac * (1 - frac), 0) / Math.max(1, samples));
  return { overlapMm3: frac * bboxVol, samples, bboxVolumeMm3: bboxVol, stderrMm3: stderr };
}

// ---------------------------------------------------------------------------
// Material-aware tolerances
// ---------------------------------------------------------------------------

export const DEFAULT_TOLERANCES = {
  // Hard plastics / metal: designed fits have clearance, so any real
  // interpenetration is a bug. Tiny allowance covers grazing contact.
  rigid: { maxSurfacePct: 0.25, maxVolumePctSmaller: 0.10, maxDepthMm: 0.30 },
  // Flexible elastomers (TPU etc.): compression is the point of the part,
  // so overlap is expected under load — but only within a bounded %. When
  // one partner is flexible, the volume limit is judged against the
  // *flexible* part's volume (the thing that actually compresses), not
  // against a thin rigid partner whose small volume would inflate the %.
  flexible: { maxSurfacePct: 25.0, maxVolumePctSmaller: 10.0, maxDepthMm: 4.0 }
};

const FLEXIBLE_PATTERN = /tpu|silicone|rubber|elastomer|flex/i;

export function materialTier(material, tolerances = DEFAULT_TOLERANCES) {
  if (material && tolerances[material]) return material;
  if (material && FLEXIBLE_PATTERN.test(String(material))) return 'flexible';
  return 'rigid';
}

export function pairTolerance(partA, partB, opts = {}) {
  const tolerances = { ...DEFAULT_TOLERANCES, ...(opts.materialTolerances || {}) };
  const tierA = materialTier(partA.meta?.material, tolerances);
  const tierB = materialTier(partB.meta?.material, tolerances);
  // More permissive tier governs the pair (a spring on a plate).
  const pick = (key) => Math.max(tolerances[tierA][key], tolerances[tierB][key]);
  return {
    tier: tierA === tierB ? tierA : `${tierA}/${tierB}`,
    maxSurfacePct: pick('maxSurfacePct'),
    maxVolumePctSmaller: pick('maxVolumePctSmaller'),
    maxDepthMm: pick('maxDepthMm')
  };
}

// ---------------------------------------------------------------------------
// Pair / scene / tour checking
// ---------------------------------------------------------------------------

function aabbOverlap(a, b, shrink = 0) {
  return a.minX < b.maxX - shrink && a.maxX > b.minX + shrink
    && a.minY < b.maxY - shrink && a.maxY > b.minY + shrink
    && a.minZ < b.maxZ - shrink && a.maxZ > b.minZ + shrink;
}

export function checkPair(partA, indexA, partB, indexB, opts = {}) {
  if (!aabbOverlap(indexA.bounds, indexB.bounds)) return null;
  const surfaceSamples = opts.surfaceSamples ?? 1200;
  const contactTol = opts.contactTolMm ?? 0.05;
  // Coarse-to-fine: most AABB-overlapping poses are hovering parts that
  // never touch. A cheap 200-sample pass clears them; only pairs with
  // any penetration get the full sample set + depth probing.
  const coarse = opts.coarseSurfaceSamples ?? 200;
  if (coarse > 0 && coarse < surfaceSamples && (opts.volumeMode ?? 'flagged') !== 'all') {
    const cA = surfacePenetration(indexA, indexB, coarse, contactTol, 4);
    const cB = surfacePenetration(indexB, indexA, coarse, contactTol, 4);
    if (cA.pct === 0 && cB.pct === 0) return null;
  }
  const fromA = surfacePenetration(indexA, indexB, surfaceSamples, contactTol);
  const fromB = surfacePenetration(indexB, indexA, surfaceSamples, contactTol);
  const surfacePct = Math.max(fromA.pct, fromB.pct);
  const maxDepth = Math.max(fromA.maxDepth, fromB.maxDepth);
  const volumeMode = opts.volumeMode ?? 'flagged';
  const doVolume = volumeMode === 'all' || (volumeMode === 'flagged' && surfacePct > (opts.volumeTriggerPct ?? 0.02));
  const volume = doVolume ? estimateOverlapVolume(indexA, indexB, opts.volumeSamples ?? 1500) : null;
  const overlapPctSmaller = volume && Math.min(indexA.volumeMm3, indexB.volumeMm3) > 0
    ? (100 * volume.overlapMm3) / Math.min(indexA.volumeMm3, indexB.volumeMm3) : null;
  let limits = pairTolerance(partA, partB, opts);
  let ruleReason = null;
  // Explicit pair overrides (e.g. modelled thread engagement, where thread
  // ridges inherently interpenetrate a smooth nut bore). Always recorded
  // in the result so an override can never silently hide a clip.
  for (const rule of opts.pairRules || []) {
    const matches = (pat, id) => (pat instanceof RegExp ? pat.test(id) : String(id).includes(pat));
    if ((matches(rule.a, partA.id) && matches(rule.b, partB.id))
      || (matches(rule.a, partB.id) && matches(rule.b, partA.id))) {
      limits = { ...limits, ...(rule.tolerance || {}) };
      ruleReason = rule.reason || 'pair rule override';
      break;
    }
  }
  // Governing volume %: against the flexible partner when one is flexible
  // (it compresses), otherwise against the smaller part.
  const tolerances = { ...DEFAULT_TOLERANCES, ...(opts.materialTolerances || {}) };
  const flexVolumes = [];
  if (materialTier(partA.meta?.material, tolerances) === 'flexible') flexVolumes.push(indexA.volumeMm3);
  if (materialTier(partB.meta?.material, tolerances) === 'flexible') flexVolumes.push(indexB.volumeMm3);
  const governingVolume = flexVolumes.length ? Math.min(...flexVolumes) : Math.min(indexA.volumeMm3, indexB.volumeMm3);
  const overlapPctGoverning = volume && governingVolume > 0
    ? (100 * volume.overlapMm3) / governingVolume : null;
  // Governing surface %: on the flexible partner when one is flexible
  // (its surface burial is the physical compression), else the worse of both.
  const flexSurfaces = [];
  if (materialTier(partA.meta?.material, tolerances) === 'flexible') flexSurfaces.push(fromA.pct);
  if (materialTier(partB.meta?.material, tolerances) === 'flexible') flexSurfaces.push(fromB.pct);
  const governingSurfacePct = flexSurfaces.length ? Math.max(...flexSurfaces) : surfacePct;
  const overSurface = governingSurfacePct > limits.maxSurfacePct;
  const overDepth = maxDepth > limits.maxDepthMm;
  const overVolume = overlapPctGoverning !== null && overlapPctGoverning > limits.maxVolumePctSmaller;
  return {
    a: partA.id, b: partB.id,
    materialA: partA.meta?.material || null, materialB: partB.meta?.material || null,
    tier: limits.tier, limits, ruleReason,
    surfacePctA: fromA.pct, surfacePctB: fromB.pct, surfacePct,
    governingSurfacePct,
    maxDepthMm: maxDepth,
    overlapMm3: volume ? volume.overlapMm3 : null,
    overlapPctSmaller,
    overlapPctGoverning,
    overlapPctA: volume && indexA.volumeMm3 > 0 ? (100 * volume.overlapMm3) / indexA.volumeMm3 : null,
    overlapPctB: volume && indexB.volumeMm3 > 0 ? (100 * volume.overlapMm3) / indexB.volumeMm3 : null,
    volumeSamples: volume ? volume.samples : null,
    violated: overSurface || overDepth || overVolume,
    reasons: [
      ...(overSurface ? [`surface ${governingSurfacePct.toFixed(2)}% (governing) > ${limits.maxSurfacePct}%`] : []),
      ...(overVolume ? [`volume ${overlapPctGoverning.toFixed(2)}% (governing) > ${limits.maxVolumePctSmaller}%`] : []),
      ...(overDepth ? [`depth ${maxDepth.toFixed(2)} mm > ${limits.maxDepthMm} mm`] : [])
    ]
  };
}

export class PoseIndexCache {
  constructor() { this.map = new Map(); }
  get(part, pose) {
    const key = `${part.id}|${pose.position.map((v) => v.toFixed(3)).join(',')}|${pose.spinAngle.toFixed(3)}|${pose.pivot.map((v) => v.toFixed(3)).join(',')}`;
    let entry = this.map.get(key);
    if (!entry) { entry = new MeshIndex(transformMesh(part, pose)); this.map.set(key, entry); }
    return entry;
  }
}

function clipByPart(step) {
  const map = new Map();
  for (const c of step.clips || []) if (c?.partId) map.set(c.partId, c);
  return map;
}

export function checkScene(assembly, visibleIds, clips, progress, opts = {}) {
  const byId = new Map(assembly.parts.map((p) => [p.id, p]));
  const cache = opts.indexCache || new PoseIndexCache();
  const clipMap = clipByPart(clips || {});
  const posed = [];
  for (const id of visibleIds) {
    const part = byId.get(id);
    if (!part || !part.mesh || part.mesh.indices.length === 0) continue;
    const pose = resolveGuidePose(part, clipMap.get(id) || null, progress);
    // spin axis is needed by transformMesh when a clip spin is present
    pose.spinAxis = clipMap.get(id)?.spin?.axis || 'y';
    posed.push({ part, index: cache.get(part, pose) });
  }
  const results = [];
  for (let i = 0; i < posed.length; i++) {
    for (let j = i + 1; j < posed.length; j++) {
      const r = checkPair(posed[i].part, posed[i].index, posed[j].part, posed[j].index, opts);
      if (r) results.push(r);
    }
  }
  return results;
}

/** Progress samples for a full-animation check: uniform grid + clip boundaries. */
export function progressSamplesForStep(step, uniformCount = 21) {
  const set = new Set();
  for (let i = 0; i < uniformCount; i++) set.add(Number((i / (uniformCount - 1)).toFixed(4)));
  for (const c of step.clips || []) {
    if (c?.t0 !== undefined) set.add(Number(clamp01(c.t0).toFixed(4)));
    if (c?.t1 !== undefined) set.add(Number(clamp01(c.t1).toFixed(4)));
    if (c?.t0 !== undefined && c?.t1 !== undefined) set.add(Number(clamp01((c.t0 + c.t1) / 2).toFixed(4)));
  }
  return [...set].sort((a, b) => a - b);
}

export function checkTour(assembly, steps, opts = {}) {
  const cache = new PoseIndexCache();
  const findings = [];
  let posesChecked = 0, pairsChecked = 0;
  const only = opts.stepNumbers ? new Set(opts.stepNumbers) : null;
  steps.forEach((step, si) => {
    if (only && !only.has(si + 1)) return;
    if (opts.verbose) console.error(`  [${opts.tourName || 'tour'}] step ${si + 1}/${steps.length}: ${step.title}`);
    const visibleIds = [...new Set([...(step.contextIds || []), ...(step.activeIds || [])])];
    for (const progress of progressSamplesForStep(step, opts.progressSamples ?? 21)) {
      posesChecked++;
      const results = checkScene(assembly, visibleIds, step, progress, { ...opts, indexCache: cache });
      pairsChecked += results.length;
      for (const r of results) {
        if (!r.violated && !(opts.reportAll && r.surfacePct > 0)) continue;
        findings.push({
          tour: opts.tourName || 'tour',
          stepNumber: si + 1,
          stepId: step.id,
          stepTitle: step.title,
          progress,
          phase: progress === 0 || progress === 1 ? 'endpoint' : 'transit',
          ...r
        });
      }
    }
  });
  findings.sort((a, b) => (b.surfacePct - a.surfacePct) || ((b.overlapPctSmaller || 0) - (a.overlapPctSmaller || 0)));
  return {
    tour: opts.tourName || 'tour',
    stepsChecked: steps.length,
    posesChecked,
    pairsChecked,
    findings,
    violations: findings.filter((f) => f.violated).length
  };
}

export function checkStaticPose(assembly, mode, opts = {}) {
  const cache = new PoseIndexCache();
  const visibleIds = assembly.parts.filter((p) => p.mesh && p.mesh.indices.length > 0).map((p) => p.id);
  const pseudoStep = { clips: [] };
  const results = mode === 'exploded'
    ? (() => {
        // Exploded: offset every part by its explodedOffset (no spin).
        const byId = new Map(assembly.parts.map((p) => [p.id, p]));
        const posed = [];
        for (const id of visibleIds) {
          const part = byId.get(id);
          const at = part.assemblyTransform;
          const pose = {
            position: [at.position[0] + part.explodedOffset[0], at.position[1] + part.explodedOffset[1], at.position[2] + part.explodedOffset[2]],
            rotation: [...at.rotation], pivot: [...(at.pivot || [0, 0, 0])], spinAngle: 0, localU: 1, spinAxis: 'y'
          };
          posed.push({ part, index: cache.get(part, pose) });
        }
        const out = [];
        for (let i = 0; i < posed.length; i++) for (let j = i + 1; j < posed.length; j++) {
          const r = checkPair(posed[i].part, posed[i].index, posed[j].part, posed[j].index, opts);
          if (r) out.push(r);
        }
        return out;
      })()
    : checkScene(assembly, visibleIds, pseudoStep, 1, { ...opts, indexCache: cache });
  return {
    tour: mode,
    stepsChecked: 1,
    posesChecked: 1,
    pairsChecked: results.length,
    findings: results.filter((r) => r.violated).map((r) => ({ tour: mode, stepNumber: 1, stepId: mode, stepTitle: mode, progress: 1, phase: 'endpoint', ...r })),
    violations: results.filter((r) => r.violated).length,
    allPairs: results
  };
}
