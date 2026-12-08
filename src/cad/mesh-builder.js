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
    this._vCap = 256;
    this._vMask = 255;
    this._vCount = 0;
    this._vKx = new Int32Array(256);
    this._vKy = new Int32Array(256);
    this._vKz = new Int32Array(256);
    this._vIdx = new Int32Array(256).fill(-1);
  }

  _growVertexTable(minCap) {
    let nextCap = this._vCap;
    while (nextCap < minCap) nextCap <<= 1;
    const nextMask = nextCap - 1;
    const nKx = new Int32Array(nextCap);
    const nKy = new Int32Array(nextCap);
    const nKz = new Int32Array(nextCap);
    const nIdx = new Int32Array(nextCap).fill(-1);

    const oldCap = this._vCap;
    const oKx = this._vKx;
    const oKy = this._vKy;
    const oKz = this._vKz;
    const oIdx = this._vIdx;

    for (let i = 0; i < oldCap; i++) {
      const idx = oIdx[i];
      if (idx === -1) continue;
      const kx = oKx[i], ky = oKy[i], kz = oKz[i];
      let slot = (Math.imul(kx, 73856093) ^ Math.imul(ky, 19349663) ^ Math.imul(kz, 83492791)) & nextMask;
      while (nIdx[slot] !== -1) {
        slot = (slot + 1) & nextMask;
      }
      nKx[slot] = kx;
      nKy[slot] = ky;
      nKz[slot] = kz;
      nIdx[slot] = idx;
    }

    this._vCap = nextCap;
    this._vMask = nextMask;
    this._vKx = nKx;
    this._vKy = nKy;
    this._vKz = nKz;
    this._vIdx = nIdx;
  }

  addVertex(x, y, z) {
    const kx = Math.round(x * 10000) | 0;
    const ky = Math.round(y * 10000) | 0;
    const kz = Math.round(z * 10000) | 0;
    if ((this._vCount + 1) * 10 >= this._vCap * 6) {
      this._growVertexTable(this._vCap << 1);
    }
    const mask = this._vMask;
    const vKx = this._vKx;
    const vKy = this._vKy;
    const vKz = this._vKz;
    const vIdx = this._vIdx;
    let slot = (Math.imul(kx, 73856093) ^ Math.imul(ky, 19349663) ^ Math.imul(kz, 83492791)) & mask;
    while (true) {
      const existing = vIdx[slot];
      if (existing === -1) break;
      if (vKx[slot] === kx && vKy[slot] === ky && vKz[slot] === kz) return existing;
      slot = (slot + 1) & mask;
    }
    const idx = this.positions.length / 3;
    this.positions.push(x, y, z);
    vKx[slot] = kx;
    vKy[slot] = ky;
    vKz[slot] = kz;
    vIdx[slot] = idx;
    this._vCount++;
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
    const loopSpans = [[0, cPts.length]];
    const holes = holesCCW || [];
    for (let h = 0; h < holes.length; h++) {
      const hw = ensureCW2D(holes[h]);
      if (!hw || hw.length < 3) continue;
      const startOff = allPts.length;
      hVecs.push(hw.map(p => new THREE.Vector2(p.x, p.y)));
      for (let k = 0; k < hw.length; k++) allPts.push(hw[k]);
      loopSpans.push([startOff, hw.length]);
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

    if (queue.length === 0) return;

    // Fast exact manifold check: if every directed triangle edge in `queue` is either
    // paired with its twin (v->u) in `queue` or matches an exact input contour/hole boundary edge
    // (paired by the wall loop), then NO T-junctions exist and we can emit `queue` directly!
    const nPts = allPts.length;
    let needsRepair = false;
    {
      let cap = 64;
      const minCap = (queue.length * 3 + nPts) * 2;
      while (cap < minCap) cap <<= 1;
      const mask = cap - 1;
      const kLo = new Int32Array(cap).fill(-1);
      const kHi = new Int32Array(cap);
      const fwd = new Uint16Array(cap);
      const rev = new Uint16Array(cap);

      const addDir = (u, v) => {
        let lo, hi, isFwd;
        if (u < v) { lo = u; hi = v; isFwd = true; }
        else { lo = v; hi = u; isFwd = false; }
        let slot = (Math.imul(lo, 73856093) ^ Math.imul(hi, 19349663)) & mask;
        while (true) {
          const k = kLo[slot];
          if (k === -1) {
            kLo[slot] = lo;
            kHi[slot] = hi;
            if (isFwd) fwd[slot] = 1;
            else rev[slot] = 1;
            return;
          }
          if (k === lo && kHi[slot] === hi) {
            if (isFwd) fwd[slot]++;
            else rev[slot]++;
            return;
          }
          slot = (slot + 1) & mask;
        }
      };

      // Add reverse of every expected input boundary edge (representing adjacent wall edges)
      for (let li = 0; li < loopSpans.length; li++) {
        const off = loopSpans[li][0];
        const len = loopSpans[li][1];
        for (let k = 0; k < len; k++) {
          const u = off + k;
          const v = off + ((k + 1) % len);
          if (faceUp) addDir(v, u);
          else addDir(u, v);
        }
      }
      // Add all triangle half-edges
      for (let i = 0; i < queue.length; i++) {
        const t = queue[i];
        addDir(t[0], t[1]);
        addDir(t[1], t[2]);
        addDir(t[2], t[0]);
      }
      for (let s = 0; s < cap; s++) {
        if (kLo[s] !== -1 && (fwd[s] !== 1 || rev[s] !== 1)) {
          needsRepair = true;
          break;
        }
      }
    }

    if (!needsRepair) {
      const idxMap = new Int32Array(nPts);
      for (let i = 0; i < nPts; i++) {
        idxMap[i] = this.addVertex(allPts[i].x, allPts[i].y, z);
      }
      for (let i = 0; i < queue.length; i++) {
        const t = queue[i];
        this.addTriIdx(idxMap[t[0]], idxMap[t[1]], idxMap[t[2]]);
      }
      return;
    }

    // Repair any collinear T-junctions left by earcut across aligned holes/contours
    // Uses integer edge keys + 2D uniform spatial grid with conservative strip traversal for O(N) performance.
    const finalTris = [];
    const xs = new Float64Array(nPts);
    const ys = new Float64Array(nPts);
    let gMinX = Infinity, gMaxX = -Infinity, gMinY = Infinity, gMaxY = -Infinity;
    for (let i = 0; i < nPts; i++) {
      const x = allPts[i].x;
      const y = allPts[i].y;
      xs[i] = x;
      ys[i] = y;
      if (x < gMinX) gMinX = x;
      if (x > gMaxX) gMaxX = x;
      if (y < gMinY) gMinY = y;
      if (y > gMaxY) gMaxY = y;
    }

    const useGrid = nPts > 24 && (gMaxX - gMinX > 1e-4 || gMaxY - gMinY > 1e-4);
    let G = 1, invCellX = 0, invCellY = 0, cellW = 1, cellH = 1;
    let gridHead = null, gridNext = null;
    if (useGrid) {
      G = Math.min(64, Math.max(8, Math.ceil(Math.sqrt(nPts))));
      const spanX = Math.max(1e-3, gMaxX - gMinX);
      const spanY = Math.max(1e-3, gMaxY - gMinY);
      cellW = spanX / G;
      cellH = spanY / G;
      invCellX = G / spanX;
      invCellY = G / spanY;
      gridHead = new Int32Array(G * G).fill(-1);
      gridNext = new Int32Array(nPts);
      for (let i = 0; i < nPts; i++) {
        let cx = Math.floor((xs[i] - gMinX) * invCellX);
        let cy = Math.floor((ys[i] - gMinY) * invCellY);
        if (cx < 0) cx = 0; else if (cx >= G) cx = G - 1;
        if (cy < 0) cy = 0; else if (cy >= G) cy = G - 1;
        const cell = cy * G + cx;
        gridNext[i] = gridHead[cell];
        gridHead[cell] = i;
      }
    }

    const epsPerp = 2e-6;
    const edgeOpps = new Map();
    const addEdgeOpp = (u, v, opp) => {
      const k = u * nPts + v;
      const cur = edgeOpps.get(k);
      if (cur === undefined) {
        edgeOpps.set(k, opp);
      } else if (typeof cur === 'number') {
        edgeOpps.set(k, [cur, opp]);
      } else {
        cur.push(opp);
      }
    };
    const remEdgeOpp = (u, v, opp) => {
      const k = u * nPts + v;
      const cur = edgeOpps.get(k);
      if (cur === undefined) return;
      if (typeof cur === 'number') {
        if (cur === opp) edgeOpps.delete(k);
      } else {
        const idx = cur.indexOf(opp);
        if (idx >= 0) {
          cur.splice(idx, 1);
          if (cur.length === 0) edgeOpps.delete(k);
          else if (cur.length === 1) edgeOpps.set(k, cur[0]);
        }
      }
    };
    const addTriOpps = (t) => {
      addEdgeOpp(t[0], t[1], t[2]);
      addEdgeOpp(t[1], t[2], t[0]);
      addEdgeOpp(t[2], t[0], t[1]);
    };
    const remTriOpps = (t) => {
      remEdgeOpp(t[0], t[1], t[2]);
      remEdgeOpp(t[1], t[2], t[0]);
      remEdgeOpp(t[2], t[0], t[1]);
    };
    for (let i = 0; i < queue.length; i++) addTriOpps(queue[i]);

    const hits = [];
    let guard = 0;
    while (queue.length > 0 && guard < 16000) {
      guard++;
      const tri = queue.pop();
      let splitFound = false;
      for (let e = 0; e < 3; e++) {
        const u = tri[e], v = tri[(e + 1) % 3], opp = tri[(e + 2) % 3];
        const ax = xs[u], ay = ys[u];
        const bx = xs[v], by = ys[v];
        const dx = bx - ax, dy = by - ay;
        const lenSq = dx * dx + dy * dy;
        const len = Math.sqrt(lenSq);
        if (len < 1e-5) continue;
        const perpTol = epsPerp * len;
        const minX = (ax < bx ? ax : bx) - 1e-4;
        const maxX = (ax > bx ? ax : bx) + 1e-4;
        const minY = (ay < by ? ay : by) - 1e-4;
        const maxY = (ay > by ? ay : by) + 1e-4;
        const revOpps = edgeOpps.get(v * nPts + u);
        const revIsNum = typeof revOpps === 'number';
        hits.length = 0;

        const testVertex = (vi) => {
          if (vi === u || vi === v || vi === opp) return;
          if (revOpps !== undefined) {
            if (revIsNum) { if (revOpps === vi) return; }
            else if (revOpps.includes(vi)) return;
          }
          const x = xs[vi];
          if (x < minX || x > maxX) return;
          const y = ys[vi];
          if (y < minY || y > maxY) return;
          const px = x - ax, py = y - ay;
          if (Math.abs(dx * py - dy * px) > perpTol) return;
          const t = (px * dx + py * dy) / lenSq;
          if (t > 1e-5 && t < 1 - 1e-5) hits.push({ vi, t });
        };

        if (!useGrid) {
          for (let vi = 0; vi < nPts; vi++) testVertex(vi);
        } else {
          let cMinX = Math.floor((minX - gMinX) * invCellX);
          let cMaxX = Math.floor((maxX - gMinX) * invCellX);
          let cMinY = Math.floor((minY - gMinY) * invCellY);
          let cMaxY = Math.floor((maxY - gMinY) * invCellY);
          if (cMinX < 0) cMinX = 0; else if (cMinX >= G) cMinX = G - 1;
          if (cMaxX < 0) cMaxX = 0; else if (cMaxX >= G) cMaxX = G - 1;
          if (cMinY < 0) cMinY = 0; else if (cMinY >= G) cMinY = G - 1;
          if (cMaxY < 0) cMaxY = 0; else if (cMaxY >= G) cMaxY = G - 1;

          const boxCells = (cMaxX - cMinX + 1) * (cMaxY - cMinY + 1);
          if (boxCells <= 12) {
            for (let cy = cMinY; cy <= cMaxY; cy++) {
              const rowOff = cy * G;
              for (let cx = cMinX; cx <= cMaxX; cx++) {
                let vi = gridHead[rowOff + cx];
                while (vi !== -1) {
                  testVertex(vi);
                  vi = gridNext[vi];
                }
              }
            }
          } else if (Math.abs(dx) >= Math.abs(dy)) {
            const slope = dy / dx;
            for (let cx = cMinX; cx <= cMaxX; cx++) {
              const x0 = gMinX + cx * cellW - 1e-4;
              const x1 = x0 + cellW + 2e-4;
              const ya = ay + (x0 - ax) * slope;
              const yb = ay + (x1 - ax) * slope;
              const yLo = Math.max(minY, Math.min(ya, yb) - 1e-4);
              const yHi = Math.min(maxY, Math.max(ya, yb) + 1e-4);
              if (yLo > yHi) continue;
              let cy0 = Math.floor((yLo - gMinY) * invCellY);
              let cy1 = Math.floor((yHi - gMinY) * invCellY);
              if (cy0 < cMinY) cy0 = cMinY;
              if (cy1 > cMaxY) cy1 = cMaxY;
              for (let cy = cy0; cy <= cy1; cy++) {
                let vi = gridHead[cy * G + cx];
                while (vi !== -1) {
                  testVertex(vi);
                  vi = gridNext[vi];
                }
              }
            }
          } else {
            const invSlope = dx / dy;
            for (let cy = cMinY; cy <= cMaxY; cy++) {
              const y0 = gMinY + cy * cellH - 1e-4;
              const y1 = y0 + cellH + 2e-4;
              const xa = ax + (y0 - ay) * invSlope;
              const xb = ax + (y1 - ay) * invSlope;
              const xLo = Math.max(minX, Math.min(xa, xb) - 1e-4);
              const xHi = Math.min(maxX, Math.max(xa, xb) + 1e-4);
              if (xLo > xHi) continue;
              let cx0 = Math.floor((xLo - gMinX) * invCellX);
              let cx1 = Math.floor((xHi - gMinX) * invCellX);
              if (cx0 < cMinX) cx0 = cMinX;
              if (cx1 > cMaxX) cx1 = cMaxX;
              const rowOff = cy * G;
              for (let cx = cx0; cx <= cx1; cx++) {
                let vi = gridHead[rowOff + cx];
                while (vi !== -1) {
                  testVertex(vi);
                  vi = gridNext[vi];
                }
              }
            }
          }
        }

        if (hits.length > 0) {
          if (hits.length > 1) hits.sort((h1, h2) => h1.t - h2.t);
          const chain = [u];
          for (let hi = 0; hi < hits.length; hi++) {
            const lastIdx = chain[chain.length - 1];
            const curIdx = hits[hi].vi;
            if (Math.hypot(xs[curIdx] - xs[lastIdx], ys[curIdx] - ys[lastIdx]) > 1e-4 &&
                Math.hypot(bx - xs[curIdx], by - ys[curIdx]) > 1e-4) {
              chain.push(curIdx);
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
    const vCount = Math.floor(p.length / 3);
    if (vCount === 0 || idx.length === 0) return;
    const remap = new Int32Array(vCount);
    for (let v = 0; v < vCount; v++) {
      const o = v * 3;
      remap[v] = this.addVertex(p[o] + dx, p[o + 1] + dy, p[o + 2] + dz);
    }
    for (let i = 0; i < idx.length; i += 3) {
      this.addTriIdx(remap[idx[i]], remap[idx[i + 1]], remap[idx[i + 2]]);
    }
  }

  appendRotatedTransformed(other, rotZRad, dx = 0, dy = 0, dz = 0) {
    if (Math.abs(rotZRad) < 1e-9) {
      this.appendTransformed(other, dx, dy, dz);
      return;
    }
    const p = other.positions;
    const idx = other.indices;
    const vCount = Math.floor(p.length / 3);
    if (vCount === 0 || idx.length === 0) return;
    const c = Math.cos(rotZRad);
    const s = Math.sin(rotZRad);
    const remap = new Int32Array(vCount);
    for (let v = 0; v < vCount; v++) {
      const o = v * 3;
      const x = p[o], y = p[o + 1];
      remap[v] = this.addVertex(x * c - y * s + dx, x * s + y * c + dy, p[o + 2] + dz);
    }
    for (let i = 0; i < idx.length; i += 3) {
      this.addTriIdx(remap[idx[i]], remap[idx[i + 1]], remap[idx[i + 2]]);
    }
  }

  /**
   * Appends another mesh after mapping each vertex through transformFn(x, y, z) => [nx, ny, nz].
   * Pass flipWinding = true if transformFn is a reflection (negative determinant).
   */
  appendMapped(other, transformFn, flipWinding = false) {
    const p = other.positions;
    const idx = other.indices;
    const vCount = Math.floor(p.length / 3);
    if (vCount === 0 || idx.length === 0) return;
    const remap = new Int32Array(vCount);
    for (let v = 0; v < vCount; v++) {
      const o = v * 3;
      const mapped = transformFn(p[o], p[o + 1], p[o + 2]);
      remap[v] = this.addVertex(mapped[0], mapped[1], mapped[2]);
    }
    if (flipWinding) {
      for (let i = 0; i < idx.length; i += 3) {
        this.addTriIdx(remap[idx[i]], remap[idx[i + 2]], remap[idx[i + 1]]);
      }
    } else {
      for (let i = 0; i < idx.length; i += 3) {
        this.addTriIdx(remap[idx[i]], remap[idx[i + 1]], remap[idx[i + 2]]);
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
    copy._vCap = this._vCap;
    copy._vMask = this._vMask;
    copy._vCount = this._vCount;
    copy._vKx = this._vKx.slice();
    copy._vKy = this._vKy.slice();
    copy._vKz = this._vKz.slice();
    copy._vIdx = this._vIdx.slice();
    return copy;
  }

  _rebuildVertexMap() {
    const p = this.positions;
    const vCount = Math.floor(p.length / 3);
    let cap = 256;
    while (cap * 6 < (vCount + 1) * 10) cap <<= 1;
    const mask = cap - 1;
    const vKx = new Int32Array(cap);
    const vKy = new Int32Array(cap);
    const vKz = new Int32Array(cap);
    const vIdx = new Int32Array(cap).fill(-1);
    let count = 0;
    for (let v = 0; v < vCount; v++) {
      const o = v * 3;
      const kx = Math.round(p[o] * 10000) | 0;
      const ky = Math.round(p[o + 1] * 10000) | 0;
      const kz = Math.round(p[o + 2] * 10000) | 0;
      let slot = (Math.imul(kx, 73856093) ^ Math.imul(ky, 19349663) ^ Math.imul(kz, 83492791)) & mask;
      while (vIdx[slot] !== -1) {
        if (vKx[slot] === kx && vKy[slot] === ky && vKz[slot] === kz) break;
        slot = (slot + 1) & mask;
      }
      if (vIdx[slot] === -1) count++;
      vKx[slot] = kx;
      vKy[slot] = ky;
      vKz[slot] = kz;
      vIdx[slot] = v;
    }
    this._vCap = cap;
    this._vMask = mask;
    this._vCount = count;
    this._vKx = vKx;
    this._vKy = vKy;
    this._vKz = vKz;
    this._vIdx = vIdx;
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
   * Zero-allocation flat typed-array open-addressed hash table over undirected edges.
   */
  validateManifold() {
    const idx = this.indices;
    const triCount = Math.floor(idx.length / 3);
    const vertexCount = Math.floor(this.positions.length / 3);
    if (triCount === 0) {
      return {
        watertight: false,
        boundaryEdges: 0,
        nonManifoldEdges: 0,
        triangleCount: 0,
        vertexCount,
        signedVolumeMm3: 0
      };
    }

    // A closed manifold mesh has 1.5 * triCount undirected edges; cap >= 3 * triCount keeps load <= 50%
    let cap = 64;
    const minCap = triCount * 4;
    while (cap < minCap) cap <<= 1;
    const mask = cap - 1;
    const keyLo = new Int32Array(cap).fill(-1);
    const keyHi = new Int32Array(cap);
    const fwd = new Uint16Array(cap);
    const rev = new Uint16Array(cap);

    const addEdge = (u, v) => {
      let lo, hi, isFwd;
      if (u < v) { lo = u; hi = v; isFwd = true; }
      else { lo = v; hi = u; isFwd = false; }
      let slot = (Math.imul(lo, 73856093) ^ Math.imul(hi, 19349663)) & mask;
      while (true) {
        const k = keyLo[slot];
        if (k === -1) {
          keyLo[slot] = lo;
          keyHi[slot] = hi;
          if (isFwd) fwd[slot] = 1;
          else rev[slot] = 1;
          return;
        }
        if (k === lo && keyHi[slot] === hi) {
          if (isFwd) fwd[slot]++;
          else rev[slot]++;
          return;
        }
        slot = (slot + 1) & mask;
      }
    };

    for (let t = 0; t < triCount; t++) {
      const o = t * 3;
      const a = idx[o], b = idx[o + 1], c = idx[o + 2];
      addEdge(a, b);
      addEdge(b, c);
      addEdge(c, a);
    }

    let boundaryEdges = 0;
    let nonManifoldEdges = 0;
    for (let s = 0; s < cap; s++) {
      if (keyLo[s] === -1) continue;
      const f = fwd[s];
      const r = rev[s];
      if (f === 1 && r === 1) continue;
      if (f > 0) {
        if (f > 1) nonManifoldEdges += f - 1;
        if (r === 0) boundaryEdges++;
        else if (r !== f) nonManifoldEdges++;
      }
      if (r > 0) {
        if (r > 1) nonManifoldEdges += r - 1;
        if (f === 0) boundaryEdges++;
        else if (f !== r) nonManifoldEdges++;
      }
    }

    const signedVolumeMm3 = this.getSignedVolumeMm3();
    return {
      watertight: triCount > 0 && boundaryEdges === 0 && nonManifoldEdges === 0 && signedVolumeMm3 > 0,
      boundaryEdges,
      nonManifoldEdges,
      triangleCount: triCount,
      vertexCount,
      signedVolumeMm3
    };
  }

  /**
   * Converts Z-up mm mesh into Three.js Y-up preview BufferGeometry (x, z, -y)
   * or keeps raw Z-up coordinates if mapToYup = false.
   * Computes flat face normals inline in one pass (avoids extra Three.js computeVertexNormals pass).
   */
  toThreeBufferGeometry(mapToYup = true) {
    const triCount = Math.floor(this.indices.length / 3);
    const posArr = new Float32Array(triCount * 9);
    const normArr = new Float32Array(triCount * 9);
    const p = this.positions;
    const idx = this.indices;

    for (let t = 0; t < triCount; t++) {
      const o = t * 3;
      const ia = idx[o] * 3, ib = idx[o + 1] * 3, ic = idx[o + 2] * 3;
      let ax, ay, az, bx, by, bz, cx, cy, cz;
      if (mapToYup) {
        ax = p[ia]; ay = p[ia + 2]; az = -p[ia + 1];
        bx = p[ib]; by = p[ib + 2]; bz = -p[ib + 1];
        cx = p[ic]; cy = p[ic + 2]; cz = -p[ic + 1];
      } else {
        ax = p[ia]; ay = p[ia + 1]; az = p[ia + 2];
        bx = p[ib]; by = p[ib + 1]; bz = p[ib + 2];
        cx = p[ic]; cy = p[ic + 1]; cz = p[ic + 2];
      }

      const po = t * 9;
      posArr[po] = ax; posArr[po + 1] = ay; posArr[po + 2] = az;
      posArr[po + 3] = bx; posArr[po + 4] = by; posArr[po + 5] = bz;
      posArr[po + 6] = cx; posArr[po + 7] = cy; posArr[po + 8] = cz;

      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const lenSq = nx * nx + ny * ny + nz * nz;
      if (lenSq > 0) {
        const inv = 1 / Math.sqrt(lenSq);
        nx *= inv; ny *= inv; nz *= inv;
      }
      normArr[po] = nx; normArr[po + 1] = ny; normArr[po + 2] = nz;
      normArr[po + 3] = nx; normArr[po + 4] = ny; normArr[po + 5] = nz;
      normArr[po + 6] = nx; normArr[po + 7] = ny; normArr[po + 8] = nz;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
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
