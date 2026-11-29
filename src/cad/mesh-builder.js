/**
 * Watertight Manifold Triangle Mesh Kernel (Z-up mm convention).
 * Project-agnostic CAD engine — single source of truth for Three.js preview and Binary STL.
 * Ported & extended from peaceful-pascal/index.html (L5043-L5407).
 */

import * as THREE from 'three';
import { ensureCCW2D, ensureCW2D } from './geom2d.js';

export class ManifoldMeshBuilder {
  constructor() {
    this.positions = [];
    this.indices = [];
    this.vMap = new Map();
  }

  addVertex(x, y, z) {
    const kx = Math.round(x * 10000);
    const ky = Math.round(y * 10000);
    const kz = Math.round(z * 10000);
    const key = `${kx}|${ky}|${kz}`;
    const existing = this.vMap.get(key);
    if (existing !== undefined) return existing;
    const idx = this.positions.length / 3;
    this.positions.push(x, y, z);
    this.vMap.set(key, idx);
    return idx;
  }

  addTriIdx(ia, ib, ic) {
    if (ia === ib || ib === ic || ia === ic) return;
    const p = this.positions;
    const ax = p[ia * 3], ay = p[ia * 3 + 1], az = p[ia * 3 + 2];
    const bx = p[ib * 3], by = p[ib * 3 + 1], bz = p[ib * 3 + 2];
    const cx = p[ic * 3], cy = p[ic * 3 + 1], cz = p[ic * 3 + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-12) return;
    this.indices.push(ia, ib, ic);
  }

  addTri(ax, ay, az, bx, by, bz, cx, cy, cz) {
    const ia = this.addVertex(ax, ay, az);
    const ib = this.addVertex(bx, by, bz);
    const ic = this.addVertex(cx, cy, cz);
    this.addTriIdx(ia, ib, ic);
  }

  addQuadIdx(ia, ib, ic, id) {
    this.addTriIdx(ia, ib, ic);
    this.addTriIdx(ia, ic, id);
  }

  /**
   * Triangulates a flat XY contour with optional holes at height z, repairing collinear
   * T-junctions left by earcut across aligned holes or contours.
   */
  addTriangulatedZ(contourCCW, holesCCW, z, faceUp) {
    const cPts = ensureCCW2D(contourCCW);
    if (!cPts || cPts.length < 3) return;
    const cVec = cPts.map(p => new THREE.Vector2(p.x, p.y));
    const hVecs = [];
    const allPts = cPts.slice();
    const holes = holesCCW || [];
    for (let h = 0; h < holes.length; h++) {
      const hw = ensureCW2D(holes[h]);
      if (!hw || hw.length < 3) continue;
      hVecs.push(hw.map(p => new THREE.Vector2(p.x, p.y)));
      for (let k = 0; k < hw.length; k++) allPts.push(hw[k]);
    }
    const faces = THREE.ShapeUtils.triangulateShape(cVec, hVecs);

    const queue = [];
    for (let i = 0; i < faces.length; i++) {
      const [a, b, c] = faces[i];
      const pA = allPts[a], pB = allPts[b], pC = allPts[c];
      const cross2 = (pB.x - pA.x) * (pC.y - pA.y) - (pB.y - pA.y) * (pC.x - pA.x);
      if (Math.abs(cross2) < 1e-6) continue;
      if (faceUp) {
        queue.push(cross2 > 0 ? [a, b, c] : [a, c, b]);
      } else {
        queue.push(cross2 < 0 ? [a, b, c] : [a, c, b]);
      }
    }

    // Repair any collinear T-junctions left by earcut across aligned holes/contours
    const finalTris = [];
    const epsPerp = 2e-6;
    const edgeOpps = new Map();
    const addTriOpps = (t) => {
      const pairs = [[t[0], t[1], t[2]], [t[1], t[2], t[0]], [t[2], t[0], t[1]]];
      for (let i = 0; i < 3; i++) {
        const k = `${pairs[i][0]}|${pairs[i][1]}`;
        let arr = edgeOpps.get(k);
        if (!arr) { arr = []; edgeOpps.set(k, arr); }
        arr.push(pairs[i][2]);
      }
    };
    const remTriOpps = (t) => {
      const pairs = [[t[0], t[1], t[2]], [t[1], t[2], t[0]], [t[2], t[0], t[1]]];
      for (let i = 0; i < 3; i++) {
        const arr = edgeOpps.get(`${pairs[i][0]}|${pairs[i][1]}`);
        if (arr) {
          const idx = arr.indexOf(pairs[i][2]);
          if (idx >= 0) arr.splice(idx, 1);
        }
      }
    };
    for (let i = 0; i < queue.length; i++) addTriOpps(queue[i]);

    let guard = 0;
    while (queue.length > 0 && guard < 16000) {
      guard++;
      const tri = queue.pop();
      let splitFound = false;
      for (let e = 0; e < 3; e++) {
        const u = tri[e], v = tri[(e + 1) % 3], opp = tri[(e + 2) % 3];
        const A = allPts[u], B = allPts[v];
        const dx = B.x - A.x, dy = B.y - A.y;
        const lenSq = dx * dx + dy * dy;
        const len = Math.sqrt(lenSq);
        if (len < 1e-5) continue;
        const minX = Math.min(A.x, B.x) - 1e-4, maxX = Math.max(A.x, B.x) + 1e-4;
        const minY = Math.min(A.y, B.y) - 1e-4, maxY = Math.max(A.y, B.y) + 1e-4;
        const revOpps = edgeOpps.get(`${v}|${u}`);
        const hits = [];
        for (let vi = 0; vi < allPts.length; vi++) {
          if (vi === u || vi === v || vi === opp) continue;
          if (revOpps && revOpps.includes(vi)) continue;
          const P = allPts[vi];
          if (P.x < minX || P.x > maxX || P.y < minY || P.y > maxY) continue;
          const px = P.x - A.x, py = P.y - A.y;
          if (Math.abs(dx * py - dy * px) / len > epsPerp) continue;
          const t = (px * dx + py * dy) / lenSq;
          if (t > 1e-5 && t < 1 - 1e-5) hits.push({ vi, t });
        }
        if (hits.length > 0) {
          hits.sort((h1, h2) => h1.t - h2.t);
          const chain = [u];
          for (let hi = 0; hi < hits.length; hi++) {
            const last = allPts[chain[chain.length - 1]];
            const cur = allPts[hits[hi].vi];
            if (Math.hypot(cur.x - last.x, cur.y - last.y) > 1e-4 && Math.hypot(B.x - cur.x, B.y - cur.y) > 1e-4) {
              chain.push(hits[hi].vi);
            }
          }
          chain.push(v);
          if (chain.length > 2) {
            remTriOpps(tri);
            for (let k = 0; k < chain.length - 1; k++) {
              const nt = [chain[k], chain[k + 1], opp];
              addTriOpps(nt);
              queue.push(nt);
            }
            splitFound = true;
            break;
          }
        }
      }
      if (!splitFound) finalTris.push(tri);
    }

    const idxMap = allPts.map(p => this.addVertex(p.x, p.y, z));
    for (let i = 0; i < finalTris.length; i++) {
      const [a, b, c] = finalTris[i];
      this.addTriIdx(idxMap[a], idxMap[b], idxMap[c]);
    }
  }

  addWallLoop(ptsCCW, zLow, zHigh, isHole = false) {
    const pts = ensureCCW2D(ptsCCW);
    if (!pts || pts.length < 3) return;
    const n = pts.length;
    const botIdx = pts.map(p => this.addVertex(p.x, p.y, zLow));
    const topIdx = pts.map(p => this.addVertex(p.x, p.y, zHigh));
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (!isHole) {
        this.addQuadIdx(botIdx[i], botIdx[j], topIdx[j], topIdx[i]);
      } else {
        this.addQuadIdx(botIdx[i], topIdx[i], topIdx[j], botIdx[j]);
      }
    }
  }

  addExtrudedPolygon(polyCCW, zLow, zHigh) {
    const pts = ensureCCW2D(polyCCW);
    if (!pts || pts.length < 3) return;
    this.addTriangulatedZ(pts, [], zLow, false);
    this.addTriangulatedZ(pts, [], zHigh, true);
    this.addWallLoop(pts, zLow, zHigh, false);
  }

  addExtrudedPolygonWithHoles(contourCCW, holesCCW, zLow, zHigh) {
    const pts = ensureCCW2D(contourCCW);
    if (!pts || pts.length < 3) return;
    const holes = (holesCCW || []).map(h => ensureCCW2D(h)).filter(h => h && h.length >= 3);
    this.addTriangulatedZ(pts, holes, zLow, false);
    this.addTriangulatedZ(pts, holes, zHigh, true);
    this.addWallLoop(pts, zLow, zHigh, false);
    for (let i = 0; i < holes.length; i++) {
      this.addWallLoop(holes[i], zLow, zHigh, true);
    }
  }

  appendTransformed(other, dx = 0, dy = 0, dz = 0) {
    const p = other.positions;
    const idx = other.indices;
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
      this.addTri(
        p[a] + dx, p[a + 1] + dy, p[a + 2] + dz,
        p[b] + dx, p[b + 1] + dy, p[b + 2] + dz,
        p[c] + dx, p[c + 1] + dy, p[c + 2] + dz
      );
    }
  }

  appendRotatedTransformed(other, rotZRad, dx = 0, dy = 0, dz = 0) {
    if (Math.abs(rotZRad) < 1e-9) {
      this.appendTransformed(other, dx, dy, dz);
      return;
    }
    const p = other.positions;
    const idx = other.indices;
    const c = Math.cos(rotZRad);
    const s = Math.sin(rotZRad);
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, cIdx = idx[i + 2] * 3;
      this.addTri(
        p[a] * c - p[a + 1] * s + dx, p[a] * s + p[a + 1] * c + dy, p[a + 2] + dz,
        p[b] * c - p[b + 1] * s + dx, p[b] * s + p[b + 1] * c + dy, p[b + 2] + dz,
        p[cIdx] * c - p[cIdx + 1] * s + dx, p[cIdx] * s + p[cIdx + 1] * c + dy, p[cIdx + 2] + dz
      );
    }
  }

  /**
   * Appends another mesh after mapping each vertex through transformFn(x, y, z) => [nx, ny, nz].
   * Pass flipWinding = true if transformFn is a reflection (negative determinant).
   */
  appendMapped(other, transformFn, flipWinding = false) {
    const p = other.positions;
    const idx = other.indices;
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
      const A = transformFn(p[a], p[a + 1], p[a + 2]);
      const B = transformFn(p[b], p[b + 1], p[b + 2]);
      const C = transformFn(p[c], p[c + 1], p[c + 2]);
      if (flipWinding) {
        this.addTri(A[0], A[1], A[2], C[0], C[1], C[2], B[0], B[1], B[2]);
      } else {
        this.addTri(A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2]);
      }
    }
  }

  transformInPlace(transformFn) {
    const p = this.positions;
    for (let i = 0; i < p.length; i += 3) {
      const [nx, ny, nz] = transformFn(p[i], p[i + 1], p[i + 2]);
      p[i] = nx;
      p[i + 1] = ny;
      p[i + 2] = nz;
    }
    this._rebuildVertexMap();
    return this;
  }

  translate(dx, dy, dz) {
    return this.transformInPlace((x, y, z) => [x + dx, y + dy, z + dz]);
  }

  rotateX(rad) {
    const c = Math.cos(rad), s = Math.sin(rad);
    return this.transformInPlace((x, y, z) => [x, y * c - z * s, y * s + z * c]);
  }

  rotateY(rad) {
    const c = Math.cos(rad), s = Math.sin(rad);
    return this.transformInPlace((x, y, z) => [x * c + z * s, y, -x * s + z * c]);
  }

  rotateZ(rad) {
    const c = Math.cos(rad), s = Math.sin(rad);
    return this.transformInPlace((x, y, z) => [x * c - y * s, x * s + y * c, z]);
  }

  clone() {
    const copy = new ManifoldMeshBuilder();
    copy.positions = this.positions.slice();
    copy.indices = this.indices.slice();
    copy._rebuildVertexMap();
    return copy;
  }

  _rebuildVertexMap() {
    const p = this.positions;
    this.vMap.clear();
    for (let i = 0; i < p.length; i += 3) {
      const key = `${Math.round(p[i] * 10000)}|${Math.round(p[i + 1] * 10000)}|${Math.round(p[i + 2] * 10000)}`;
      this.vMap.set(key, i / 3);
    }
  }

  getBounds() {
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    const p = this.positions;
    for (let i = 0; i < p.length; i += 3) {
      if (p[i] < minX) minX = p[i];
      if (p[i] > maxX) maxX = p[i];
      if (p[i + 1] < minY) minY = p[i + 1];
      if (p[i + 1] > maxY) maxY = p[i + 1];
      if (p[i + 2] < minZ) minZ = p[i + 2];
      if (p[i + 2] > maxZ) maxZ = p[i + 2];
    }
    if (p.length === 0) {
      return { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0, sizeX: 0, sizeY: 0, sizeZ: 0 };
    }
    return {
      minX, maxX, minY, maxY, minZ, maxZ,
      sizeX: maxX - minX,
      sizeY: maxY - minY,
      sizeZ: maxZ - minZ
    };
  }

  shiftToBedOrigin(centerXY = true) {
    const b = this.getBounds();
    const sx = centerXY ? -0.5 * (b.minX + b.maxX) : 0;
    const sy = centerXY ? -0.5 * (b.minY + b.maxY) : 0;
    const sz = -b.minZ;
    const p = this.positions;
    for (let i = 0; i < p.length; i += 3) {
      p[i] += sx;
      p[i + 1] += sy;
      p[i + 2] += sz;
    }
    if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9 || Math.abs(sz) > 1e-9) {
      this._rebuildVertexMap();
    }
    return { sx, sy, sz };
  }

  /**
   * Computes exact signed volume in mm^3. Positive = outward normals.
   */
  getSignedVolumeMm3() {
    let vol6 = 0;
    const p = this.positions;
    const idx = this.indices;
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
      const ax = p[a], ay = p[a + 1], az = p[a + 2];
      const bx = p[b], by = p[b + 1], bz = p[b + 2];
      const cx = p[c], cy = p[c + 1], cz = p[c + 2];
      vol6 += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
    }
    return vol6 / 6.0;
  }

  /**
   * Checks signed volume; flips all triangles if inverted.
   */
  ensureOutwardWinding() {
    if (this.getSignedVolumeMm3() < 0) {
      const idx = this.indices;
      for (let i = 0; i < idx.length; i += 3) {
        const tmp = idx[i + 1];
        idx[i + 1] = idx[i + 2];
        idx[i + 2] = tmp;
      }
    }
    return this;
  }

  /**
   * Topological watertightness verifier: checks that every directed half-edge (u -> v)
   * appears exactly once and is paired with exactly one reverse half-edge (v -> u).
   */
  validateManifold() {
    const dirCounts = new Map();
    const idx = this.indices;
    const triCount = Math.floor(idx.length / 3);
    for (let t = 0; t < triCount; t++) {
      const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
      const edges = [[a, b], [b, c], [c, a]];
      for (let e = 0; e < 3; e++) {
        const key = `${edges[e][0]}|${edges[e][1]}`;
        dirCounts.set(key, (dirCounts.get(key) || 0) + 1);
      }
    }

    let boundaryEdges = 0;
    let nonManifoldEdges = 0;
    for (const [key, count] of dirCounts.entries()) {
      const [u, v] = key.split('|');
      const revCount = dirCounts.get(`${v}|${u}`) || 0;
      if (count > 1) {
        nonManifoldEdges += count - 1;
      }
      if (revCount === 0) {
        boundaryEdges++;
      } else if (revCount !== count) {
        nonManifoldEdges++;
      }
    }

    const signedVolumeMm3 = this.getSignedVolumeMm3();
    return {
      watertight: triCount > 0 && boundaryEdges === 0 && nonManifoldEdges === 0 && signedVolumeMm3 > 0,
      boundaryEdges,
      nonManifoldEdges,
      triangleCount: triCount,
      vertexCount: Math.floor(this.positions.length / 3),
      signedVolumeMm3
    };
  }

  /**
   * Converts Z-up mm mesh into Three.js Y-up preview BufferGeometry (x, z, -y)
   * or keeps raw Z-up coordinates if mapToYup = false.
   */
  toThreeBufferGeometry(mapToYup = true) {
    const triCount = Math.floor(this.indices.length / 3);
    const posArr = new Float32Array(triCount * 9);
    const p = this.positions;
    const idx = this.indices;
    for (let i = 0; i < idx.length; i++) {
      const vi = idx[i] * 3;
      const x = p[vi], y = p[vi + 1], z = p[vi + 2];
      if (mapToYup) {
        posArr[i * 3] = x;
        posArr[i * 3 + 1] = z;
        posArr[i * 3 + 2] = -y;
      } else {
        posArr[i * 3] = x;
        posArr[i * 3 + 1] = y;
        posArr[i * 3 + 2] = z;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * Generates standard Binary STL Uint8Array (1 unit = 1 mm, Z-up).
   */
  toBinarySTL(headerLabel = 'Parametric CAD Mesh (mm)') {
    const triCount = Math.floor(this.indices.length / 3);
    const buffer = new ArrayBuffer(84 + triCount * 50);
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);

    const hdr = String(headerLabel).slice(0, 79);
    for (let i = 0; i < hdr.length; i++) {
      bytes[i] = hdr.charCodeAt(i) & 0x7f;
    }
    view.setUint32(80, triCount, true);

    const p = this.positions;
    const idx = this.indices;
    let offset = 84;
    for (let t = 0; t < triCount; t++) {
      const ia = idx[t * 3] * 3;
      const ib = idx[t * 3 + 1] * 3;
      const ic = idx[t * 3 + 2] * 3;

      const ax = p[ia], ay = p[ia + 1], az = p[ia + 2];
      const bx = p[ib], by = p[ib + 1], bz = p[ib + 2];
      const cx = p[ic], cy = p[ic + 1], cz = p[ic + 2];

      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;

      view.setFloat32(offset, nx, true);
      view.setFloat32(offset + 4, ny, true);
      view.setFloat32(offset + 8, nz, true);

      view.setFloat32(offset + 12, ax, true);
      view.setFloat32(offset + 16, ay, true);
      view.setFloat32(offset + 20, az, true);

      view.setFloat32(offset + 24, bx, true);
      view.setFloat32(offset + 28, by, true);
      view.setFloat32(offset + 32, bz, true);

      view.setFloat32(offset + 36, cx, true);
      view.setFloat32(offset + 40, cy, true);
      view.setFloat32(offset + 44, cz, true);

      view.setUint16(offset + 48, 0, true);
      offset += 50;
    }
    return bytes;
  }
}
