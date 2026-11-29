/**
 * Project-Agnostic 2D Convex-Hull Print-Bed Auto-Packer.
 * Operates strictly on the PrintablePart contract (printable, qty, bounds, bedFootprintPoly).
 * Generalized from peaceful-pascal/index.html (L9107-L9450).
 */

import {
  signedArea2D,
  boundsToRectPoly2D,
  transformPoly2D,
  polysClearByGap2D
} from './geom2d.js';
import { getPrintableParts } from './part-contract.js';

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
  let totalEstArea = 0;
  let maxSingleExtent = 0;

  const getBasePoly = (part) => {
    let poly = partBasePoly.get(part);
    if (!poly) {
      poly = (part.bedFootprintPoly && part.bedFootprintPoly.length >= 3)
        ? part.bedFootprintPoly
        : boundsToRectPoly2D(part.bounds);
      partBasePoly.set(part, poly);
    }
    return poly;
  };

  const getRotData = (part, rotZ) => {
    let mapForPart = rotCache.get(part);
    if (!mapForPart) {
      mapForPart = new Map();
      rotCache.set(part, mapForPart);
    }
    const key = Math.round(rotZ * 10000);
    let entry = mapForPart.get(key);
    if (!entry) {
      entry = transformPoly2D(getBasePoly(part), rotZ, 0, 0);
      entry.rotZ = rotZ;
      mapForPart.set(key, entry);
    }
    return entry;
  };

  ordered.forEach(p => {
    const bp = getBasePoly(p);
    const pArea = Math.abs(signedArea2D(bp));
    let perim = 0;
    for (let i = 0; i < bp.length; i++) {
      const a = bp[i], b = bp[(i + 1) % bp.length];
      perim += Math.hypot(b.x - a.x, b.y - a.y);
    }
    totalEstArea += pArea * 1.15 + perim * (gap * 0.52) + gap * gap;
    maxSingleExtent = Math.max(maxSingleExtent, Math.min(p.bounds.sizeX, p.bounds.sizeY));
  });

  const runStripPack = (plateW) => {
    const placed = [];
    const instanceCountById = new Map();
    const minValidMaxYByPart = new Map();
    let plateMaxX = 0;
    let plateMaxY = 0;

    ordered.forEach(part => {
      const prevCount = instanceCountById.get(part.id) || 0;
      instanceCountById.set(part.id, prevCount + 1);

      const isCircular = Math.abs(part.bounds.sizeX - part.bounds.sizeY) < 1.5 && getBasePoly(part).length >= 16;
      const rots = isCircular
        ? [0]
        : [0, Math.PI * 0.5, Math.PI, -Math.PI * 0.5];
      const prefRot = (prevCount % 2 === 1 && !isCircular) ? Math.PI : 0;

      const lbMaxY = minValidMaxYByPart.get(part);
      let best = null;
      let bestScore = Infinity;
      let bestInsideMaxY = Infinity;
      let minInStripMaxYSeen = Infinity;

      for (let rIdx = 0; rIdx < rots.length; rIdx++) {
        const rotZ = rots[rIdx];
        const rotData = getRotData(part, rotZ);

        const candSet = new Map();
        const pushCandY = (cy) => {
          const minValidDy = -rotData.minY;
          const yUse = cy < minValidDy - 1e-6 ? minValidDy : cy;
          const bucket = Math.round(yUse * 1.0);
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

        const candYs = Array.from(candSet.values());
        const topClearDy = Math.max(-rotData.minY, plateMaxY + gap + 0.05 - rotData.minY);
        candYs.push(topClearDy);
        candYs.sort((a, b) => a - b);

        for (let yIdx = 0; yIdx < candYs.length; yIdx++) {
          const dy = candYs[yIdx];
          const pMinY = dy + rotData.minY;
          const pMaxY = dy + rotData.maxY;

          if (lbMaxY !== undefined && dy < topClearDy - 1e-4 && pMaxY < lbMaxY - 0.1) continue;
          if (bestInsideMaxY < Infinity && pMaxY > bestInsideMaxY + 0.45) break;

          const yNeighbors = [];
          for (let qIdx = 0; qIdx < placed.length; qIdx++) {
            const q = placed[qIdx];
            if (q.maxY + gap > pMinY && pMaxY + gap > q.minY) {
              yNeighbors.push(q);
            }
          }
          yNeighbors.sort((a, b) => a.minX - b.minX);

          let curX = -rotData.minX;
          const makeShifted = (xShift) => {
            const pts = rotData.pts;
            const shiftedPts = new Array(pts.length);
            for (let k = 0; k < pts.length; k++) {
              shiftedPts[k] = { x: pts[k].x + xShift, y: pts[k].y + dy };
            }
            return {
              pts: shiftedPts,
              minX: rotData.minX + xShift,
              maxX: rotData.maxX + xShift,
              minY: pMinY,
              maxY: pMaxY
            };
          };

          let guard = 0;
          const maxPass = yNeighbors.length * 2 + 10;
          let resolved = false;
          while (guard < maxPass) {
            guard++;
            const testPoly = makeShifted(curX);
            let hit = null;
            for (let ni = 0; ni < yNeighbors.length; ni++) {
              if (!polysClearByGap2D(testPoly, yNeighbors[ni], gap)) {
                hit = yNeighbors[ni];
                break;
              }
            }
            if (!hit) {
              resolved = true;
              break;
            }
            if (bestInsideMaxY < Infinity && curX + rotData.maxX > plateW + 0.01) {
              break;
            }

            let lo = curX;
            let hi = Math.max(curX + 0.06, hit.maxX - rotData.minX + gap + 0.06);
            for (let it = 0; it < 10; it++) {
              const mid = 0.5 * (lo + hi);
              if (polysClearByGap2D(makeShifted(mid), hit, gap)) {
                hi = mid;
              } else {
                lo = mid;
              }
            }
            curX = hi + 0.02;
            if (bestInsideMaxY < Infinity && curX + rotData.maxX > plateW + 0.01) {
              break;
            }
          }

          if (!resolved) continue;

          const pMinX = curX + rotData.minX;
          const pMaxX = curX + rotData.maxX;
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

      if (minInStripMaxYSeen < Infinity) {
        minValidMaxYByPart.set(part, minInStripMaxYSeen);
      }

      if (best) {
        const finalPoly = transformPoly2D(getBasePoly(part), best.rotZ, best.dx, best.dy);
        placed.push({
          part,
          rotZ: best.rotZ,
          dx: best.dx,
          dy: best.dy,
          dz: best.dz,
          pts: finalPoly.pts,
          minX: finalPoly.minX,
          maxX: finalPoly.maxX,
          minY: finalPoly.minY,
          maxY: finalPoly.maxY,
          sizeX: finalPoly.sizeX,
          sizeY: finalPoly.sizeY
        });
        plateMaxX = best.newMaxX;
        plateMaxY = best.newMaxY;
      }
    });

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxZ = 0;
    placed.forEach(pl => {
      const mb = transformPoly2D(boundsToRectPoly2D(pl.part.bounds), pl.rotZ, pl.dx, pl.dy);
      minX = Math.min(minX, mb.minX);
      maxX = Math.max(maxX, mb.maxX);
      minY = Math.min(minY, mb.minY);
      maxY = Math.max(maxY, mb.maxY);
      maxZ = Math.max(maxZ, pl.part.bounds.sizeZ);
    });
    return { placed, minX, maxX, minY, maxY, maxZ, sizeX: maxX - minX, sizeY: maxY - minY };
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

  let bestRun = runStripPack(dedupCands[0]);
  let bestCost = scoreLayout(bestRun);
  for (let i = 1; i < dedupCands.length; i++) {
    const cand = runStripPack(dedupCands[i]);
    const cost = scoreLayout(cand);
    if (cost < bestCost) {
      bestCost = cost;
      bestRun = cand;
    }
  }

  // Center packed layout cleanly at (0, 0, Z>=0)
  const placed = bestRun.placed;
  const { minX, maxX, minY, maxY, maxZ } = bestRun;
  const shiftX = -0.5 * (minX + maxX);
  const shiftY = -0.5 * (minY + maxY);
  placed.forEach(pl => {
    pl.dx += shiftX;
    pl.dy += shiftY;
    for (let k = 0; k < pl.pts.length; k++) {
      pl.pts[k].x += shiftX;
      pl.pts[k].y += shiftY;
    }
    pl.minX += shiftX;
    pl.maxX += shiftX;
    pl.minY += shiftY;
    pl.maxY += shiftY;
  });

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

  // Fast path: try packing all parts onto a single plate first
  const single = packBedLayout(expanded, { bedWidth, bedDepth, bedHeight, gap, expandQty: false });
  if (single.fitsBed) {
    return {
      plates: [{ plateIndex: 0, ...single }],
      plateCount: 1,
      allFit: true,
      bedWidth,
      bedDepth,
      bedHeight
    };
  }

  // Sort descending by footprint area so large chassis parts anchor each plate cleanly
  const sorted = expanded.slice().sort((a, b) => {
    const aArea = a.bedFootprintPoly ? Math.abs(signedArea2D(a.bedFootprintPoly)) : (a.bounds.sizeX * a.bounds.sizeY);
    const bArea = b.bedFootprintPoly ? Math.abs(signedArea2D(b.bedFootprintPoly)) : (b.bounds.sizeX * b.bounds.sizeY);
    return bArea - aArea;
  });

  // Greedy first-fit-decreasing multi-plate bin packing verified by exact convex-hull packBedLayout!
  const bins = []; // Array<{ parts: PrintablePart[], packed: object }>
  for (let i = 0; i < sorted.length; i++) {
    const part = sorted[i];
    let placedInBin = false;
    for (let b = 0; b < bins.length; b++) {
      const trialParts = bins[b].parts.concat(part);
      const trialPacked = packBedLayout(trialParts, {
        bedWidth, bedDepth, bedHeight, gap, expandQty: false, maxBedWidth: Math.max(60, bedWidth - 6)
      });
      if (trialPacked.fitsBed) {
        bins[b].parts = trialParts;
        bins[b].packed = trialPacked;
        placedInBin = true;
        break;
      }
    }
    if (!placedInBin) {
      const soloPacked = packBedLayout([part], {
        bedWidth, bedDepth, bedHeight, gap, expandQty: false, maxBedWidth: Math.max(60, bedWidth - 6)
      });
      bins.push({ parts: [part], packed: soloPacked });
    }
  }

  const plates = bins.map((bin, idx) => ({
    plateIndex: idx,
    ...bin.packed
  }));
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
