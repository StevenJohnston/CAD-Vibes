/**
 * Project-Agnostic 2D Convex-Hull Print-Bed Auto-Packer.
 * Operates strictly on the PrintablePart contract (printable, qty, bounds, bedFootprintPoly).
 * Generalized from peaceful-pascal/index.html (L9107-L9450).
 */

import {
  signedArea2D,
  boundsToRectPoly2D,
  transformPoly2D,
  polysClearByGap2D,
  polysClearByGap2DOffset
} from './geom2d.js';
import { getPrintableParts } from './part-contract.js';

/**
 * Computes the maximum length of a flat rounded-end elongated part of width `partWidth`
 * that fits diagonally inside `bedWidth × bedDepth` (flat on XY, never tilting on Z).
 */
export function computeMaxFlatDiagonalLength(bedWidth, bedDepth, partWidth, edgeMargin = 8) {
  const usableW = Math.max(40, bedWidth - edgeMargin);
  const usableD = Math.max(40, bedDepth - edgeMargin);
  const w = Math.max(1, partWidth);
  const spanX = Math.max(0, usableW - w);
  const spanY = Math.max(0, usableD - w);
  return Math.hypot(spanX, spanY) + w;
}

/**
 * Expands printable parts according to their `qty` property.
 * Non-printable reference hardware (`printable: false`) is automatically excluded.
 *
 * @param {Array<import('./part-contract.js').PrintablePart>} parts
 * @param {object} [opts]
 * @param {boolean} [opts.uniqueOnly=false] - If true, ignore qty and include 1 copy of each printable part.
 * @returns {Array<import('./part-contract.js').PrintablePart>}
 */
export function expandPartsForBed(parts, opts = {}) {
  const { uniqueOnly = false } = opts;
  const printable = getPrintableParts(parts);
  const expanded = [];
  for (let i = 0; i < printable.length; i++) {
    const p = printable[i];
    const count = uniqueOnly ? 1 : Math.max(1, Math.round(p.qty || 1));
    for (let c = 0; c < count; c++) {
      expanded.push(p);
    }
  }
  return expanded;
}

const CARDINAL_ROTS = [0, Math.PI * 0.5, Math.PI, -Math.PI * 0.5];
const SINGLE_ROT = [0];

function getPartBasePoly(part, cache) {
  let poly = cache.get(part);
  if (!poly) {
    poly = (part.bedFootprintPoly && part.bedFootprintPoly.length >= 3)
      ? part.bedFootprintPoly
      : boundsToRectPoly2D(part.bounds);
    cache.set(part, poly);
  }
  return poly;
}

function getPartRotData(part, rotZ, basePolyCache, rotCache) {
  let mapForPart = rotCache.get(part);
  if (!mapForPart) {
    mapForPart = new Map();
    rotCache.set(part, mapForPart);
  }
  const key = Math.round(rotZ * 10000);
  let entry = mapForPart.get(key);
  if (!entry) {
    entry = transformPoly2D(getPartBasePoly(part, basePolyCache), rotZ, 0, 0);
    entry.rotZ = rotZ;
    mapForPart.set(key, entry);
  }
  return entry;
}

function isPartCircular(part, bp, circCache) {
  let cached = circCache.get(part);
  if (cached !== undefined) return cached;
  let isCircular = false;
  if (Math.abs(part.bounds.sizeX - part.bounds.sizeY) < 1.5 && bp.length >= 16) {
    const cx = 0.5 * (part.bounds.minX + part.bounds.maxX);
    const cy = 0.5 * (part.bounds.minY + part.bounds.maxY);
    const targetR = 0.25 * (part.bounds.sizeX + part.bounds.sizeY);
    isCircular = bp.every(pt => Math.abs(Math.hypot(pt.x - cx, pt.y - cy) - targetR) <= targetR * 0.14);
  }
  circCache.set(part, isCircular);
  return isCircular;
}

/**
 * Finds the best strip-pack placement for a single `part` given already-placed items in `placed`.
 * Zero-allocation inner collision loop via `polysClearByGap2DOffset`.
 * If `maxAllowedY` is finite, immediately prunes candidates that exceed `maxAllowedY` (used by multi-plate bin packing).
 */
function findBestStripPlacement(part, placed, plateMaxX, plateMaxY, plateW, gap, opts) {
  const {
    prevCount = 0,
    lbMaxY,
    maxAllowedX = Infinity,
    maxAllowedY = Infinity,
    basePolyCache,
    rotCache,
    circCache
  } = opts;

  const bp = getPartBasePoly(part, basePolyCache);
  const isCircular = isPartCircular(part, bp, circCache);
  const rots = isCircular ? SINGLE_ROT : CARDINAL_ROTS;
  const prefRot = (prevCount % 2 === 1 && !isCircular) ? Math.PI : 0;

  let best = null;
  let bestScore = Infinity;
  let bestInsideMaxY = Infinity;
  let minInStripMaxYSeen = Infinity;

  for (let rIdx = 0; rIdx < rots.length; rIdx++) {
    const rotZ = rots[rIdx];
    const rotData = getPartRotData(part, rotZ, basePolyCache, rotCache);
    if (rotData.sizeX > maxAllowedX + 0.1 || rotData.sizeY > maxAllowedY + 0.1) continue;

    const candSet = new Map();
    const pushCandY = (cy) => {
      const minValidDy = -rotData.minY;
      const yUse = cy < minValidDy - 1e-6 ? minValidDy : cy;
      if (yUse + rotData.maxY > maxAllowedY + 0.1) return;
      const bucket = Math.round(yUse);
      if (!candSet.has(bucket) || yUse < candSet.get(bucket)) {
        candSet.set(bucket, yUse);
      }
    };
    pushCandY(-rotData.minY);
    for (let qIdx = 0; qIdx < placed.length; qIdx++) {
      const q = placed[qIdx];
      pushCandY(q.maxY + gap - rotData.minY);
      pushCandY(q.minY - rotData.minY);
      pushCandY(0.5 * (q.minY + q.maxY) - 0.5 * (rotData.minY + rotData.maxY));
    }

    const topClearDy = Math.max(-rotData.minY, plateMaxY + gap + 0.05 - rotData.minY);
    if (topClearDy + rotData.maxY <= maxAllowedY + 0.1) {
      candSet.set(Math.round(topClearDy) + 1e9, topClearDy);
    }

    const candYs = Array.from(candSet.values());
    candYs.sort((a, b) => a - b);

    for (let yIdx = 0; yIdx < candYs.length; yIdx++) {
      const dy = candYs[yIdx];
      const pMinY = dy + rotData.minY;
      const pMaxY = dy + rotData.maxY;

      if (pMaxY > maxAllowedY + 0.1) break;
      if (lbMaxY !== undefined && dy < topClearDy - 1e-4 && pMaxY < lbMaxY - 0.1) continue;
      if (bestInsideMaxY < Infinity && pMaxY > bestInsideMaxY + 0.45) break;

      const yNeighbors = [];
      for (let qIdx = 0; qIdx < placed.length; qIdx++) {
        const q = placed[qIdx];
        if (q.maxY + gap > pMinY && pMaxY + gap > q.minY) {
          yNeighbors.push(q);
        }
      }
      if (yNeighbors.length > 1) {
        yNeighbors.sort((a, b) => a.minX - b.minX);
      }

      let curX = -rotData.minX;
      let guard = 0;
      const maxPass = yNeighbors.length * 2 + 10;
      let resolved = false;
      const xLimit = bestInsideMaxY < Infinity ? Math.min(plateW + 0.01, maxAllowedX + 0.1) : maxAllowedX + 0.1;

      while (guard < maxPass) {
        guard++;
        let hit = null;
        for (let ni = 0; ni < yNeighbors.length; ni++) {
          if (!polysClearByGap2DOffset(rotData, curX, dy, yNeighbors[ni], gap)) {
            hit = yNeighbors[ni];
            break;
          }
        }
        if (!hit) {
          resolved = true;
          break;
        }
        if (curX + rotData.maxX > xLimit) {
          break;
        }

        let lo = curX;
        let hi = Math.max(curX + 0.06, hit.maxX - rotData.minX + gap + 0.06);
        for (let it = 0; it < 10; it++) {
          const mid = 0.5 * (lo + hi);
          if (polysClearByGap2DOffset(rotData, mid, dy, hit, gap)) {
            hi = mid;
          } else {
            lo = mid;
          }
        }
        curX = hi + 0.02;
        if (curX + rotData.maxX > xLimit) {
          break;
        }
      }

      if (!resolved) continue;

      const pMinX = curX + rotData.minX;
      const pMaxX = curX + rotData.maxX;
      if (pMaxX > maxAllowedX + 0.1) continue;

      const newMaxX = Math.max(plateMaxX, pMaxX);
      const newMaxY = Math.max(plateMaxY, pMaxY);
      const overflow = pMaxX > plateW + 0.01 ? (pMaxX - plateW) : 0;
      if (overflow === 0) {
        if (pMaxY < bestInsideMaxY) bestInsideMaxY = pMaxY;
        if (pMaxY < minInStripMaxYSeen) minInStripMaxYSeen = pMaxY;
      }

      const rotTie = Math.abs(rotZ - prefRot) > 0.05 ? 0.12 : 0;
      const score = (overflow > 0 ? 100000 + overflow * 50 : 0) + pMaxY * 1.0 + pMinX * 0.06 + rotTie;

      if (score < bestScore) {
        bestScore = score;
        best = {
          part,
          rotZ,
          dx: curX,
          dy,
          dz: -part.bounds.minZ,
          newMaxX,
          newMaxY
        };
      }
    }
  }

  return { best, minInStripMaxYSeen };
}

function makePlacedItem(part, rotZ, dx, dy, finalPoly) {
  return {
    part,
    rotZ,
    dx,
    dy,
    dz: -part.bounds.minZ,
    pts: finalPoly.pts,
    coords: finalPoly.coords,
    normals: finalPoly.normals,
    selfProj: finalPoly.selfProj,
    normCount: finalPoly.normCount,
    cx: finalPoly.cx,
    cy: finalPoly.cy,
    boundR: finalPoly.boundR,
    isExactCircle: finalPoly.isExactCircle,
    minX: finalPoly.minX,
    maxX: finalPoly.maxX,
    minY: finalPoly.minY,
    maxY: finalPoly.maxY,
    sizeX: finalPoly.sizeX,
    sizeY: finalPoly.sizeY
  };
}

function finalizeCenteredPlate(placed, bedWidth, bedDepth, bedHeight, gap) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxZ = 0;
  for (let i = 0; i < placed.length; i++) {
    const pl = placed[i];
    if (pl.minX < minX) minX = pl.minX;
    if (pl.maxX > maxX) maxX = pl.maxX;
    if (pl.minY < minY) minY = pl.minY;
    if (pl.maxY > maxY) maxY = pl.maxY;
    if (pl.part.bounds.sizeZ > maxZ) maxZ = pl.part.bounds.sizeZ;
  }
  if (placed.length === 0) {
    minX = maxX = minY = maxY = 0;
  }

  const shiftX = -0.5 * (minX + maxX);
  const shiftY = -0.5 * (minY + maxY);
  for (let i = 0; i < placed.length; i++) {
    const pl = placed[i];
    pl.dx += shiftX;
    pl.dy += shiftY;
    for (let k = 0; k < pl.pts.length; k++) {
      pl.pts[k].x += shiftX;
      pl.pts[k].y += shiftY;
    }
    if (pl.coords) {
      for (let k = 0; k < pl.coords.length; k += 2) {
        pl.coords[k] += shiftX;
        pl.coords[k + 1] += shiftY;
      }
    }
    pl.minX += shiftX;
    pl.maxX += shiftX;
    pl.minY += shiftY;
    pl.maxY += shiftY;
    if (pl.cx !== undefined) pl.cx += shiftX;
    if (pl.cy !== undefined) pl.cy += shiftY;
  }

  const sizeX = maxX - minX;
  const sizeY = maxY - minY;
  const halfW = 0.5 * sizeX;
  const halfH = 0.5 * sizeY;
  const overflowX = Math.max(0, sizeX - bedWidth);
  const overflowY = Math.max(0, sizeY - bedDepth);
  const overflowZ = Math.max(0, maxZ - bedHeight);

  return {
    placements: placed,
    minGap: gap,
    bedWidth,
    bedDepth,
    bedHeight,
    fitsBed: overflowX <= 0.1 && overflowY <= 0.1 && overflowZ <= 0.1,
    overflowX,
    overflowY,
    overflowZ,
    partCount: placed.length,
    bounds: {
      minX: -halfW,
      maxX: halfW,
      minY: -halfH,
      maxY: halfH,
      minZ: 0,
      maxZ,
      sizeX,
      sizeY,
      sizeZ: maxZ
    }
  };
}

/**
 * Packs printable parts onto a 2D build plate using convex-hull SAT + point-to-segment
 * clearance testing, testing multiple strip widths to fit within `bedWidth x bedDepth`.
 *
 * @param {Array<import('./part-contract.js').PrintablePart>} rawParts
 * @param {object} [opts]
 * @param {number} [opts.gap]          - Minimum mm gap between parts (default: 5.5 or 3.5 for >16 parts).
 * @param {number} [opts.bedWidth=256] - Printer build plate width X in mm.
 * @param {number} [opts.bedDepth=256] - Printer build plate depth Y in mm.
 * @param {number} [opts.bedHeight=256]- Printer build height Z in mm.
 * @param {number} [opts.maxBedWidth]  - Optional strict strip width limit.
 * @param {boolean} [opts.expandQty=true] - Whether to automatically expand `part.qty` and filter `printable`.
 * @param {boolean} [opts.uniqueOnly=false] - If true, packs 1 of each printable part.
 */
export function packBedLayout(rawParts, opts = {}) {
  const {
    bedWidth = 256,
    bedDepth = 256,
    bedHeight = 256,
    expandQty = true,
    uniqueOnly = false,
    maxBedWidth
  } = opts;

  const parts = expandQty ? expandPartsForBed(rawParts, { uniqueOnly }) : getPrintableParts(rawParts);

  if (!parts || parts.length === 0) {
    return {
      placements: [],
      bounds: { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0, sizeX: 0, sizeY: 0, sizeZ: 0 },
      minGap: 0,
      bedWidth,
      bedDepth,
      bedHeight,
      fitsBed: true,
      overflowX: 0,
      overflowY: 0,
      overflowZ: 0,
      partCount: 0
    };
  }

  const gap = opts.gap !== undefined ? opts.gap : (parts.length > 16 ? 4.0 : 6.0);

  // Sort largest footprint area descending, then taller parts first, then by id for deterministic packing
  const ordered = parts.slice().sort((a, b) => {
    const aArea = a.bedFootprintPoly ? Math.abs(signedArea2D(a.bedFootprintPoly)) : (a.bounds.sizeX * a.bounds.sizeY);
    const bArea = b.bedFootprintPoly ? Math.abs(signedArea2D(b.bedFootprintPoly)) : (b.bounds.sizeX * b.bounds.sizeY);
    if (Math.abs(bArea - aArea) > 1.0) return bArea - aArea;
    if (Math.abs(b.bounds.sizeZ - a.bounds.sizeZ) > 1.0) return b.bounds.sizeZ - a.bounds.sizeZ;
    return String(a.id).localeCompare(String(b.id));
  });

  const partBasePoly = new Map();
  const rotCache = new Map();
  const circCache = new Map();
  let totalExactArea = 0;
  let totalEstArea = 0;
  let maxSingleExtent = 0;

  const getBasePoly = (part) => getPartBasePoly(part, partBasePoly);
  const getRotData = (part, rotZ) => getPartRotData(part, rotZ, partBasePoly, rotCache);

  ordered.forEach(p => {
    const bp = getBasePoly(p);
    const pArea = Math.abs(signedArea2D(bp));
    let perim = 0;
    for (let i = 0; i < bp.length; i++) {
      const a = bp[i], b = bp[(i + 1) % bp.length];
      perim += Math.hypot(b.x - a.x, b.y - a.y);
    }
    totalExactArea += pArea;
    totalEstArea += pArea * 1.15 + perim * (gap * 0.52) + gap * gap;
    maxSingleExtent = Math.max(maxSingleExtent, Math.min(p.bounds.sizeX, p.bounds.sizeY));
  });

  const runStripPack = (plateW) => {
    const placed = [];
    const instanceCountById = new Map();
    const minValidMaxYByPart = new Map();
    let plateMaxX = 0;
    let plateMaxY = 0;

    for (let i = 0; i < ordered.length; i++) {
      const part = ordered[i];
      const prevCount = instanceCountById.get(part.id) || 0;
      instanceCountById.set(part.id, prevCount + 1);

      const { best, minInStripMaxYSeen } = findBestStripPlacement(
        part,
        placed,
        plateMaxX,
        plateMaxY,
        plateW,
        gap,
        {
          prevCount,
          lbMaxY: minValidMaxYByPart.get(part),
          basePolyCache: partBasePoly,
          rotCache,
          circCache
        }
      );

      if (minInStripMaxYSeen < Infinity) {
        minValidMaxYByPart.set(part, minInStripMaxYSeen);
      }

      if (best) {
        const finalPoly = transformPoly2D(getBasePoly(part), best.rotZ, best.dx, best.dy);
        placed.push(makePlacedItem(part, best.rotZ, best.dx, best.dy, finalPoly));
        plateMaxX = best.newMaxX;
        plateMaxY = best.newMaxY;
      }
    }

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxZ = 0;
    placed.forEach(pl => {
      minX = Math.min(minX, pl.minX);
      maxX = Math.max(maxX, pl.maxX);
      minY = Math.min(minY, pl.minY);
      maxY = Math.max(maxY, pl.maxY);
      maxZ = Math.max(maxZ, pl.part.bounds.sizeZ);
    });
    return { placed, minX, maxX, minY, maxY, maxZ, sizeX: maxX - minX, sizeY: maxY - minY };
  };

  /**
   * Flat XY diagonal packer (never tilts on Z).
   * Handles elongated parts that exceed cardinal bedWidth/bedDepth by laying them along
   * the flat bed diagonal (either straddling symmetrically or center-first parallel lanes)
   * and tucking compact hardware (bolts, knobs, washers) into the opposite empty corners.
   */
  const runDiagonalBedPack = (uW, uD) => {
    if (totalExactArea > uW * uD * 0.96) return null;

    const bedCX = uW * 0.5;
    const bedCY = uD * 0.5;
    const minDim = Math.min(uW, uD);
    const longBars = [];
    const compactParts = [];
    for (let i = 0; i < ordered.length; i++) {
      const p = ordered[i];
      const longE = Math.max(p.bounds.sizeX, p.bounds.sizeY);
      const shortE = Math.max(0.1, Math.min(p.bounds.sizeX, p.bounds.sizeY));
      if (longE >= minDim * 0.52 && longE / shortE >= 2.2) {
        longBars.push(p);
      } else {
        compactParts.push(p);
      }
    }
    // Only beneficial when elongated bar parts are present; compact-only sets cannot gain from diagonal packing
    if (longBars.length === 0) return null;

    // Sort long bars longest first so maxed-out diagonal arms claim the prime diagonal lane
    longBars.sort((a, b) => {
      const aL = Math.max(a.bounds.sizeX, a.bounds.sizeY);
      const bL = Math.max(b.bounds.sizeX, b.bounds.sizeY);
      return bL - aL;
    });

    const refBar = longBars[0];
    const firstBarW = Math.min(refBar.bounds.sizeX, refBar.bounds.sizeY);

    const rawAngles = [
      Math.atan2(Math.max(20, uD - firstBarW), Math.max(20, uW - firstBarW)),
      Math.atan2(uD, uW),
      Math.PI * 0.25
    ];
    const angles = [];
    rawAngles.forEach(a => {
      if (a > 0.05 && a < Math.PI * 0.5 - 0.05 && !angles.some(p => Math.abs(p - a) < 0.012)) {
        angles.push(a);
      }
    });

    const evalBarPlacement = (part, rotZ, theta, vOff) => {
      const ux = Math.cos(theta);
      const uy = Math.sin(theta);
      const vx = -uy;
      const vy = ux;
      const rotData = getRotData(part, rotZ);
      const cx0 = 0.5 * (rotData.minX + rotData.maxX);
      const cy0 = 0.5 * (rotData.minY + rotData.maxY);
      const halfX = rotData.sizeX * 0.5;
      const halfY = rotData.sizeY * 0.5;

      // Linear inequalities on along-diagonal offset u so bounding box stays in [0, uW] x [0, uD]
      const baseX = bedCX + vOff * vx;
      const baseY = bedCY + vOff * vy;
      const uMinX = (halfX - baseX) / ux;
      const uMaxX = (uW - halfX - baseX) / ux;
      const uMinY = (halfY - baseY) / uy;
      const uMaxY = (uD - halfY - baseY) / uy;
      const uMin = Math.max(uMinX, uMinY);
      const uMax = Math.min(uMaxX, uMaxY);
      if (uMin > uMax + 1e-4) return null;

      const uUse = 0.5 * (uMin + uMax);
      const dx = baseX + uUse * ux - cx0;
      const dy = baseY + uUse * uy - cy0;
      const finalPoly = transformPoly2D(getBasePoly(part), rotZ, dx, dy);
      if (finalPoly.minX < -0.05 || finalPoly.maxX > uW + 0.05 || finalPoly.minY < -0.05 || finalPoly.maxY > uD + 0.05) {
        return null;
      }
      return makePlacedItem(part, rotZ, dx, dy, finalPoly);
    };

    const clearsAll = (cand, placed) => {
      for (let i = 0; i < placed.length; i++) {
        if (!polysClearByGap2D(cand, placed[i], gap)) return false;
      }
      return true;
    };

    const clearsAllOffset = (rotData, dx, dy, placed) => {
      for (let i = 0; i < placed.length; i++) {
        if (!polysClearByGap2DOffset(rotData, dx, dy, placed[i], gap)) return false;
      }
      return true;
    };

    const packAttempt = (theta, symmetricFirst) => {
      const placed = [];
      let allFit = true;

      // 1. Place long diagonal bars
      if (symmetricFirst && longBars.length >= 2) {
        const widths = longBars.map(p => Math.min(p.bounds.sizeX, p.bounds.sizeY));
        const totalBandW = widths.reduce((a, b) => a + b, 0) + gap * (longBars.length - 1);
        let curV = -totalBandW * 0.5;
        for (let i = 0; i < longBars.length; i++) {
          const p = longBars[i];
          const w = widths[i];
          const vCenter = curV + w * 0.5;
          curV += w + gap;
          const rotZ = p.bounds.sizeX >= p.bounds.sizeY ? theta : (theta - Math.PI * 0.5);
          let cand = evalBarPlacement(p, rotZ, theta, vCenter);
          if (!cand || !clearsAll(cand, placed)) {
            allFit = false;
            break;
          }
          placed.push(cand);
        }
      }

      if (!symmetricFirst || !allFit || longBars.length < 2) {
        placed.length = 0;
        allFit = true;
        const maxV = Math.hypot(uW, uD) * 0.5;
        for (let i = 0; i < longBars.length; i++) {
          const p = longBars[i];
          const rotZ = p.bounds.sizeX >= p.bounds.sizeY ? theta : (theta - Math.PI * 0.5);
          let found = null;
          // Try v = 0 first, then expand outward alternating +v / -v
          const vCands = [0];
          for (let v = 1.5; v <= maxV; v += 1.5) {
            vCands.push(v, -v);
          }
          for (let vi = 0; vi < vCands.length; vi++) {
            const cand = evalBarPlacement(p, rotZ, theta, vCands[vi]);
            if (cand && clearsAll(cand, placed)) {
              found = cand;
              break;
            }
          }
          if (found) {
            placed.push(found);
          } else {
            allFit = false;
            break;
          }
        }
      }

      if (!allFit) return null;

      // 2. Tuck compact parts (knobs, bolts, washers, small plates) into open bed corners
      const corners = [
        { x: 0, y: uD },
        { x: uW, y: 0 },
        { x: 0, y: 0 },
        { x: uW, y: uD }
      ];
      for (let i = 0; i < compactParts.length; i++) {
        const part = compactParts[i];
        const bp = getBasePoly(part);
        const isCircular = isPartCircular(part, bp, circCache);
        const rots = isCircular
          ? SINGLE_ROT
          : [0, Math.PI * 0.5, Math.PI, -Math.PI * 0.5, theta, theta - Math.PI * 0.5];

        let bestSpec = null;
        let bestCornerScore = Infinity;

        for (let ri = 0; ri < rots.length; ri++) {
          const rotZ = rots[ri];
          const rotData = getRotData(part, rotZ);
          const spanX = uW - rotData.sizeX;
          const spanY = uD - rotData.sizeY;
          if (spanX < -0.05 || spanY < -0.05) continue;

          const step = Math.max(6, Math.min(12, Math.min(rotData.sizeX, rotData.sizeY) * 0.45));
          const stepsX = Math.max(1, Math.ceil(Math.max(0, spanX) / step));
          const stepsY = Math.max(1, Math.ceil(Math.max(0, spanY) / step));

          for (let ix = 0; ix <= stepsX; ix++) {
            const px = (ix / stepsX) * Math.max(0, spanX);
            const dx = px - rotData.minX;
            const cx = px + rotData.sizeX * 0.5;
            for (let iy = 0; iy <= stepsY; iy++) {
              const py = (iy / stepsY) * Math.max(0, spanY);
              const dy = py - rotData.minY;
              const cy = py + rotData.sizeY * 0.5;

              let minCornerD = Infinity;
              for (let ci = 0; ci < corners.length; ci++) {
                const d = Math.hypot(cx - corners[ci].x, cy - corners[ci].y) + (ci >= 2 ? 40 : 0);
                if (d < minCornerD) minCornerD = d;
              }
              if (minCornerD >= bestCornerScore) continue;

              if (clearsAllOffset(rotData, dx, dy, placed)) {
                bestCornerScore = minCornerD;
                bestSpec = { rotZ, dx, dy };
              }
            }
          }
        }

        if (!bestSpec) return null;
        const finalPoly = transformPoly2D(bp, bestSpec.rotZ, bestSpec.dx, bestSpec.dy);
        placed.push(makePlacedItem(part, bestSpec.rotZ, bestSpec.dx, bestSpec.dy, finalPoly));
      }

      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxZ = 0;
      placed.forEach(pl => {
        minX = Math.min(minX, pl.minX);
        maxX = Math.max(maxX, pl.maxX);
        minY = Math.min(minY, pl.minY);
        maxY = Math.max(maxY, pl.maxY);
        maxZ = Math.max(maxZ, pl.part.bounds.sizeZ);
      });
      return { placed, minX, maxX, minY, maxY, maxZ, sizeX: maxX - minX, sizeY: maxY - minY };
    };

    let bestDiag = null;
    let bestDiagScore = Infinity;
    for (let ai = 0; ai < angles.length; ai++) {
      const th = angles[ai];
      for (const sym of [true, false]) {
        const res = packAttempt(th, sym);
        if (res && res.sizeX <= uW + 0.1 && res.sizeY <= uD + 0.1) {
          const sc = Math.max(res.sizeX / uW, res.sizeY / uD) * 100 + (res.sizeX * res.sizeY) / 10000;
          if (sc < bestDiagScore) {
            bestDiagScore = sc;
            bestDiag = res;
          }
          // Optimal aspect-matched diagonal angle already succeeded cleanly
          if (ai === 0) return bestDiag;
        }
      }
    }
    return bestDiag;
  };

  const usableW = Math.max(60, bedWidth - 8);
  const usableD = Math.max(60, bedDepth - 8);

  const scoreLayout = (cand) => {
    const overX = Math.max(0, cand.sizeX - usableW);
    const overY = Math.max(0, cand.sizeY - usableD);
    const area = cand.sizeX * cand.sizeY;
    const aspectPenalty = 0.18 * Math.abs(cand.sizeX - cand.sizeY * (usableW / usableD));
    return (overX + overY) * 20 + Math.max(cand.sizeX, cand.sizeY) + aspectPenalty + (area / 10000) * 1.1;
  };

  // Fast path: if any part strictly exceeds both cardinal bed axes, try flat XY diagonal packing first
  const maxBedAxis = Math.max(bedWidth, bedDepth);
  const requiresDiagonal = ordered.some(p => Math.max(p.bounds.sizeX, p.bounds.sizeY) > maxBedAxis + 0.1);
  let bestRun = null;

  if (requiresDiagonal) {
    bestRun = runDiagonalBedPack(usableW, usableD);
  }

  if (!bestRun) {
    const minFloorW = maxSingleExtent + 0.5;
    const wEst = Math.max(minFloorW, Math.sqrt(totalEstArea * (usableW / usableD)));
    const candidates = [];

    if (maxBedWidth) {
      candidates.push(Math.max(minFloorW, maxBedWidth));
    } else {
      candidates.push(Math.min(usableW, Math.max(minFloorW, Math.round(wEst * 1.02))));
      if (usableW >= minFloorW) candidates.push(usableW);
      if (wEst > usableW) candidates.push(Math.round(wEst * 1.04));
    }

    const dedupCands = [];
    candidates.forEach(w => {
      if (!dedupCands.some(prev => Math.abs(prev - w) < 6)) dedupCands.push(w);
    });

    bestRun = runStripPack(dedupCands[0]);
    let bestCost = scoreLayout(bestRun);
    for (let i = 1; i < dedupCands.length; i++) {
      const cand = runStripPack(dedupCands[i]);
      const cost = scoreLayout(cand);
      if (cost < bestCost) {
        bestCost = cost;
        bestRun = cand;
      }
    }

    // If cardinal packing overflows the build plate, try flat XY diagonal packing (never tilts Z!)
    const cardinalFits = bestRun.sizeX <= bedWidth + 0.1 && bestRun.sizeY <= bedDepth + 0.1;
    if (!cardinalFits && !requiresDiagonal) {
      const diagRun = runDiagonalBedPack(usableW, usableD);
      if (diagRun) {
        bestRun = diagRun;
      }
    }
  }

  return finalizeCenteredPlate(bestRun.placed, bedWidth, bedDepth, bedHeight, gap);
}

/**
 * Splits a PrintablePart[] catalog into the minimum number of print plates that each fit
 * inside `bedWidth × bedDepth × bedHeight`, packing every plate cleanly with `packBedLayout`.
 * If everything fits on a single plate, returns `{ plates: [singlePlate], plateCount: 1, allFit: true }`.
 */
export function packMultiBedLayout(rawParts, opts = {}) {
  const {
    bedWidth = 256,
    bedDepth = 256,
    bedHeight = 256,
    gap = 5.5,
    uniqueOnly = false
  } = opts;

  const expanded = expandPartsForBed(rawParts, { uniqueOnly });
  if (expanded.length === 0) {
    return { plates: [], plateCount: 0, allFit: true, bedWidth, bedDepth, bedHeight };
  }

  const partBasePoly = new Map();
  const rotCache = new Map();
  const circCache = new Map();
  const partAreaMap = new Map();
  let totalExactArea = 0;

  for (let i = 0; i < expanded.length; i++) {
    const p = expanded[i];
    let area = partAreaMap.get(p);
    if (area === undefined) {
      area = Math.abs(signedArea2D(getPartBasePoly(p, partBasePoly)));
      partAreaMap.set(p, area);
    }
    totalExactArea += area;
  }

  const bedArea = bedWidth * bedDepth;

  // Fast path: try packing all parts onto a single plate first (skip if exact area already exceeds bed)
  if (expanded.length === 1 || totalExactArea <= bedArea * 0.94) {
    const single = packBedLayout(expanded, { bedWidth, bedDepth, bedHeight, gap, expandQty: false });
    if (single.fitsBed || expanded.length === 1) {
      return {
        plates: [{ plateIndex: 0, ...single }],
        plateCount: 1,
        allFit: single.fitsBed,
        bedWidth,
        bedDepth,
        bedHeight
      };
    }
  }

  // Sort diagonal-requiring long parts first, then descending by footprint area, height, id
  const maxCardinalAxis = Math.max(bedWidth, bedDepth);
  const sorted = expanded.slice().sort((a, b) => {
    const aDiag = Math.max(a.bounds.sizeX, a.bounds.sizeY) > maxCardinalAxis + 0.1 ? 1 : 0;
    const bDiag = Math.max(b.bounds.sizeX, b.bounds.sizeY) > maxCardinalAxis + 0.1 ? 1 : 0;
    if (bDiag !== aDiag) return bDiag - aDiag;
    const aArea = partAreaMap.get(a) || (a.bounds.sizeX * a.bounds.sizeY);
    const bArea = partAreaMap.get(b) || (b.bounds.sizeX * b.bounds.sizeY);
    if (Math.abs(bArea - aArea) > 1.0) return bArea - aArea;
    if (Math.abs(b.bounds.sizeZ - a.bounds.sizeZ) > 1.0) return b.bounds.sizeZ - a.bounds.sizeZ;
    return String(a.id).localeCompare(String(b.id));
  });

  const stripPlateW = Math.max(60, bedWidth - 6);

  // Incremental O(N) first-fit-decreasing multi-plate bin packing:
  // Because `sorted` is already in descending area order, placing each subsequent part incrementally
  // into a strip bin's existing `placed` list is identical to greedy strip-packing without O(N^2) repacks!
  const bins = [];
  for (let i = 0; i < sorted.length; i++) {
    const part = sorted[i];
    const pArea = partAreaMap.get(part) || 0;
    const partRequiresDiag = Math.max(part.bounds.sizeX, part.bounds.sizeY) > maxCardinalAxis + 0.1;
    let placedInBin = false;

    for (let b = 0; b < bins.length; b++) {
      const bin = bins[b];
      if (bin.usedArea + pArea > bedArea * 0.96) continue;
      if (part.bounds.sizeZ > bedHeight + 0.1) continue;

      if (!bin.isDiagonal && !partRequiresDiag) {
        const prevCount = bin.instanceCountById.get(part.id) || 0;
        const { best, minInStripMaxYSeen } = findBestStripPlacement(
          part,
          bin.placed,
          bin.plateMaxX,
          bin.plateMaxY,
          stripPlateW,
          gap,
          {
            prevCount,
            lbMaxY: bin.minValidMaxYByPart.get(part),
            maxAllowedX: bedWidth,
            maxAllowedY: bedDepth,
            basePolyCache: partBasePoly,
            rotCache,
            circCache
          }
        );

        if (best && best.newMaxX <= bedWidth + 0.1 && best.newMaxY <= bedDepth + 0.1) {
          const finalPoly = transformPoly2D(getPartBasePoly(part, partBasePoly), best.rotZ, best.dx, best.dy);
          bin.placed.push(makePlacedItem(part, best.rotZ, best.dx, best.dy, finalPoly));
          bin.parts.push(part);
          bin.plateMaxX = best.newMaxX;
          bin.plateMaxY = best.newMaxY;
          bin.usedArea += pArea;
          bin.instanceCountById.set(part.id, prevCount + 1);
          if (minInStripMaxYSeen < Infinity) {
            bin.minValidMaxYByPart.set(part, minInStripMaxYSeen);
          }
          placedInBin = true;
          break;
        }
      } else {
        // Diagonal bin (elongated bars exceeding cardinal bed axes): verify via full packBedLayout
        const trialParts = bin.parts.concat(part);
        const trialPacked = packBedLayout(trialParts, {
          bedWidth, bedDepth, bedHeight, gap, expandQty: false, maxBedWidth: stripPlateW
        });
        if (trialPacked.fitsBed) {
          bin.parts = trialParts;
          bin.packed = trialPacked;
          bin.usedArea += pArea;
          placedInBin = true;
          break;
        }
      }
    }

    if (!placedInBin) {
      if (partRequiresDiag) {
        const soloPacked = packBedLayout([part], {
          bedWidth, bedDepth, bedHeight, gap, expandQty: false, maxBedWidth: stripPlateW
        });
        bins.push({
          isDiagonal: true,
          parts: [part],
          packed: soloPacked,
          usedArea: pArea
        });
      } else {
        const bin = {
          isDiagonal: false,
          parts: [],
          placed: [],
          plateMaxX: 0,
          plateMaxY: 0,
          usedArea: 0,
          instanceCountById: new Map(),
          minValidMaxYByPart: new Map()
        };
        const { best, minInStripMaxYSeen } = findBestStripPlacement(
          part,
          bin.placed,
          0,
          0,
          stripPlateW,
          gap,
          {
            prevCount: 0,
            basePolyCache: partBasePoly,
            rotCache,
            circCache
          }
        );
        if (best) {
          const finalPoly = transformPoly2D(getPartBasePoly(part, partBasePoly), best.rotZ, best.dx, best.dy);
          bin.placed.push(makePlacedItem(part, best.rotZ, best.dx, best.dy, finalPoly));
          bin.parts.push(part);
          bin.plateMaxX = best.newMaxX;
          bin.plateMaxY = best.newMaxY;
          bin.usedArea = pArea;
          bin.instanceCountById.set(part.id, 1);
          if (minInStripMaxYSeen < Infinity) {
            bin.minValidMaxYByPart.set(part, minInStripMaxYSeen);
          }
          // If a single non-diagonal part still overflows cardinal axes, try diagonal fallback
          if (best.newMaxX > bedWidth + 0.1 || best.newMaxY > bedDepth + 0.1) {
            const soloPacked = packBedLayout([part], {
              bedWidth, bedDepth, bedHeight, gap, expandQty: false, maxBedWidth: stripPlateW
            });
            bins.push({
              isDiagonal: true,
              parts: [part],
              packed: soloPacked,
              usedArea: pArea
            });
          } else {
            bins.push(bin);
          }
        } else {
          const soloPacked = packBedLayout([part], {
            bedWidth, bedDepth, bedHeight, gap, expandQty: false, maxBedWidth: stripPlateW
          });
          bins.push({
            isDiagonal: true,
            parts: [part],
            packed: soloPacked,
            usedArea: pArea
          });
        }
      }
    }
  }

  const plates = bins.map((bin, idx) => {
    const packed = bin.isDiagonal
      ? bin.packed
      : finalizeCenteredPlate(bin.placed, bedWidth, bedDepth, bedHeight, gap);
    return {
      plateIndex: idx,
      ...packed
    };
  });
  const allFit = plates.every(pl => pl.fitsBed);

  return {
    plates,
    plateCount: plates.length,
    allFit,
    bedWidth,
    bedDepth,
    bedHeight
  };
}
