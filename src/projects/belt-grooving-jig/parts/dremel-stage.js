/**
 * Ring Saw GT2 Belt Grooving Jig (v2.0.0) — Direct Screw-On Mastercraft Nose-Thread Depth Sleeve,
 * Coarse-Thread Jam-Lock Ring & Pocket Depth-Zero Feeler / Groove Go-Gauge:
 *   1. `04_mastercraft_depth_sleeve.stl` — Internal parametric Mastercraft nose-shroud thread +
 *                                          external coarse M34×2.0 depth barrel + 10-flute indexed
 *                                          collar (0.20 mm/flute!). Prints upside-down flat on Z=0!
 *   2. `05_depth_lock_ring.stl`          — Knurled M34×2.0 jam-lock ring locks cut depth rock-solid
 *   3. `08_depth_feeler_go_gauge.stl`    — Pocket 0.75 mm backing feeler + target groove width go-tooth
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import { ensureCCW2D, makeCircle2D } from '../../../cad/geom2d.js';
import { addStackedZLayers } from '../../../cad/primitives.js';
import {
  evalFdmThreadProfile,
  addInternalThreadWall,
  buildThreadedStarKnob
} from '../../../cad/threads.js';
import { buildStencilTextLoops } from '../../../cad/stencil-text.js';
import { createPart } from '../../../cad/part-contract.js';

function smoothLeadEnvelope(z, zStart, zEnd, fadeLen) {
  const f = Math.max(1e-4, Math.min(fadeLen, (zEnd - zStart) * 0.35));
  let env = 1.0;
  if (z - zStart < f) {
    const t = Math.max(0, Math.min(1, (z - zStart) / f));
    env = Math.min(env, t * t * (3 - 2 * t));
  }
  if (zEnd - z < f) {
    const t = Math.max(0, Math.min(1, (zEnd - z) / f));
    env = Math.min(env, t * t * (3 - 2 * t));
  }
  return env;
}

export function buildDepthSleeveRingAndGauge(params, L) {
  const parts = [];
  const dzLive = L.liveDepthOffset;

  // =========================================================================
  // 1. PRINTABLE: Direct Screw-On Mastercraft Nose-Thread Depth Sleeve
  //    (04_mastercraft_depth_sleeve.stl)
  //    Prints UPSIDE-DOWN flat on Z = 0 (ZERO supports, 0.0 mm² overhangs!):
  //      - Top face of 10-flute indexed collar sits flat on Z_print = 0
  //        (flush against Mastercraft housing shoulder behind the removed shroud!)
  //      - Inner bore [0 .. noseThreadLen]: exact Mastercraft internal nose thread!
  //      - Inner lower bore [noseThreadLen .. totalH]: smooth Ø15.5+ mm collet clearance!
  //      - Outer wall [0 .. flangeH]: 10-flute indexed collar (0.20 mm/flute!)
  //      - Outer wall [flangeH .. totalH]: coarse M34×2.0 external helical depth thread!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const {
      depthMajorR, depthThreadPitch, sleeveFlangeH, sleeveFlangeR,
      zNoseTopNom, zSleeveBotNom
    } = L;

    const totalH = Math.max(18.0, zNoseTopNom - zSleeveBotNom);
    const nSeg = 50; // Clean multiple of 10 flutes -> crisp symmetric 0.20 mm/flute indexing!
    const lobeCount = 10;
    const lobeDepth = 1.65;

    // 1A. Inner Mastercraft Nose-Shroud Thread Bore [0 .. noseThreadLen]
    const noseThreadH = Math.min(totalH - 3.5, params.noseThreadLen);
    const noseMajorR = params.noseThreadDia * 0.5;
    const nosePitch = params.noseThreadPitch;
    const noseThreadDepth = Math.min(0.56, nosePitch * 0.33);

    const innerInfo = addInternalThreadWall(mb, {
      cx: 0,
      cy: 0,
      zLow: 0,
      zHigh: noseThreadH,
      majorR: noseMajorR,
      pitch: nosePitch,
      threadDepth: noseThreadDepth,
      clearance: params.noseThreadClearance,
      chamferZ: 0.55,
      segments: nSeg
    });

    // Continue inner bore cleanly from noseThreadH -> totalH (45° inward transition to smooth collet clearance!)
    const entryR = innerInfo.entryR;
    const colletClearR = Math.min(entryR, Math.max(7.6, noseMajorR - 1.2));
    const taperH = Math.max(0.4, (entryR - colletClearR) * 1.10);
    const zInnerTaperEnd = Math.min(totalH - 1.0, noseThreadH + taperH);
    const botChamfIn = 0.55;
    const innerBotTipR = Math.min(depthMajorR - 2.0, colletClearR + botChamfIn);

    const makeCircleRing = (r, z) => {
      const idxs = new Array(nSeg);
      for (let s = 0; s < nSeg; s++) {
        const a = (s / nSeg) * Math.PI * 2;
        idxs[s] = mb.addVertex(Math.cos(a) * r, Math.sin(a) * r, z);
      }
      return idxs;
    };

    const innerRings = [
      makeCircleRing(entryR, noseThreadH),
      makeCircleRing(colletClearR, zInnerTaperEnd),
      makeCircleRing(colletClearR, totalH - botChamfIn),
      makeCircleRing(innerBotTipR, totalH)
    ];
    for (let k = 0; k < innerRings.length - 1; k++) {
      const r0 = innerRings[k];
      const r1 = innerRings[k + 1];
      for (let s = 0; s < nSeg; s++) {
        const sNext = (s + 1) % nSeg;
        // Inward-facing bore quads
        mb.addQuadIdx(r0[s], r1[s], r1[sNext], r0[sNext]);
      }
    }

    // 1B. Outer Wall: 10-Flute Grip Collar [0 .. sleeveFlangeH] -> Coarse M34×2.0 External Helical Thread [sleeveFlangeH .. totalH]
    const extPitch = depthThreadPitch;
    const extThreadDepth = extPitch * 0.33;
    const extMinorR = depthMajorR - extThreadDepth;
    const botChamf = 0.55;
    const evalLobeR = (ang) => {
      const wave = 0.5 * (1.0 + Math.cos(ang * lobeCount));
      return sleeveFlangeR - lobeDepth + lobeDepth * Math.pow(wave, 1.35);
    };

    const outerRings = [];
    const pushOuterFn = (z, fn) => {
      const idxs = new Array(nSeg);
      for (let s = 0; s < nSeg; s++) {
        const a = (s / nSeg) * Math.PI * 2;
        const r = fn(a);
        idxs[s] = mb.addVertex(Math.cos(a) * r, Math.sin(a) * r, z);
      }
      outerRings.push(idxs);
    };

    // 10-flute grip collar sitting flat on Z = 0, stepping smoothly inward at 45° to external thread root!
    pushOuterFn(0, (a) => evalLobeR(a) - botChamf);
    pushOuterFn(botChamf, evalLobeR);
    pushOuterFn(sleeveFlangeH, evalLobeR);
    // Crisp 45° inward bevel from grip collar down to external thread minor radius (0.0 mm² overhang!)
    const collarBevelH = Math.max(0.8, Math.min(2.2, (sleeveFlangeR - extMinorR) * 0.35));
    const zExtThread0 = sleeveFlangeH + collarBevelH;
    const tipChamf = 0.85;
    const zExtThread1 = totalH - tipChamf;
    const extSpan = Math.max(extPitch * 3.0, zExtThread1 - zExtThread0);
    const stepZ = extPitch / nSeg;
    const nSteps = Math.max(12, Math.round(extSpan / stepZ));
    const fadeLen = Math.min(extPitch * 0.55, extSpan * 0.22);

    // Helical external thread rings (note: printed upside-down! Right-hand thread in world space is STILL right-hand when flipped 180°!)
    for (let k = 0; k <= nSteps; k++) {
      const z = zExtThread0 + (k / nSteps) * extSpan;
      const env = smoothLeadEnvelope(z, zExtThread0, zExtThread1, fadeLen);
      const idxs = new Array(nSeg);
      for (let s = 0; s < nSeg; s++) {
        const a = (s / nSeg) * Math.PI * 2;
        const phase = (z - zExtThread0) / extPitch - s / nSeg;
        const prof = evalFdmThreadProfile(phase);
        const r = extMinorR + (depthMajorR - extMinorR) * prof * env;
        idxs[s] = mb.addVertex(Math.cos(a) * r, Math.sin(a) * r, z);
      }
      outerRings.push(idxs);
    }

    // 45° lead-in chamfer at bottom tip of threaded barrel for effortless starting into bridge & lock ring
    const tipOuterR = Math.max(innerBotTipR + 1.4, extMinorR - tipChamf * 0.85);
    pushOuterFn(totalH, () => tipOuterR);

    for (let k = 0; k < outerRings.length - 1; k++) {
      const r0 = outerRings[k];
      const r1 = outerRings[k + 1];
      for (let s = 0; s < nSeg; s++) {
        const sNext = (s + 1) % nSeg;
        mb.addQuadIdx(r0[s], r0[sNext], r1[sNext], r1[s]);
      }
    }

    // Exact 1-to-1 bottom (z = 0) & top (z = totalH) annular end caps!
    const inBot = makeCircleRing(entryR, 0);
    const outBot = outerRings[0];
    const inTop = innerRings[innerRings.length - 1];
    const outTop = outerRings[outerRings.length - 1];
    for (let s = 0; s < nSeg; s++) {
      const sNext = (s + 1) % nSeg;
      mb.addQuadIdx(outBot[s], inBot[s], inBot[sNext], outBot[sNext]); // -Z normal
      mb.addQuadIdx(outTop[s], outTop[sNext], inTop[sNext], inTop[s]); // +Z normal
    }

    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'mastercraft_depth_sleeve',
      name: `Screw-On ${params.toolName} Depth Sleeve (10-Flute = ${(L.depthThreadPitch / 10).toFixed(2)} mm/flute)`,
      category: 'stage',
      filename: '04_mastercraft_depth_sleeve.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x10b981,
      roughness: 0.36,
      metalness: 0.12,
      assemblyTransform: {
        position: [0, 0, zNoseTopNom + dzLive],
        rotation: [Math.PI, 0, 0]
      },
      explodedOffset: [0, 0, 86],
      printOrientationNote: `Prints UPSIDE-DOWN flat on Z=0 (0.16 mm layers, 4 walls, ZERO supports!). Inner bore threads directly onto your ${params.toolName} nose (Ø${params.noseThreadDia.toFixed(1)}×${params.noseThreadPitch.toFixed(2)} mm); outer M${L.depthMajorDia.toFixed(0)}×${L.depthThreadPitch.toFixed(1)} barrel adjusts cut depth at ${(L.depthThreadPitch / 10).toFixed(2)} mm per flute!`
    }));
  }

  // =========================================================================
  // 2. PRINTABLE: Knurled Coarse-Thread Depth Jam-Lock Ring (05_depth_lock_ring.stl)
  //    Spins snugly down onto the top face of 03_router_bridge to lock cut depth!
  // =========================================================================
  {
    const mb = buildThreadedStarKnob({
      outerR: L.lockRingOuterR,
      lobeCount: 10,
      lobeDepth: 1.8,
      flangeR: L.lockRingOuterR - 1.2,
      flangeH: 1.8,
      totalH: L.lockRingH,
      majorR: L.depthMajorR,
      pitch: L.depthThreadPitch,
      threadDepth: L.depthThreadPitch * 0.33,
      clearance: params.depthThreadClearance,
      segments: 50
    });
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'depth_lock_ring',
      name: `Knurled Depth Jam-Lock Ring (M${L.depthMajorDia.toFixed(0)}×${L.depthThreadPitch.toFixed(1)})`,
      category: 'controls',
      filename: '05_depth_lock_ring.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0xeab308,
      roughness: 0.36,
      metalness: 0.08,
      assemblyTransform: {
        position: [0, 0, L.zHubTop],
        rotation: [0, 0, 0]
      },
      explodedOffset: [0, 0, 68],
      printOrientationNote: 'Print flat on Z=0 (0.16 mm layers, 4 walls, ZERO supports). Thread onto the Mastercraft Depth Sleeve before installing in the bridge, then snug down to lock your exact 0.75 mm groove depth.'
    }));
  }

  // =========================================================================
  // 3. PRINTABLE: Pocket 0.75 mm Backing Feeler & Groove Width Go-Gauge
  //    (08_depth_feeler_go_gauge.stl — zero-math cord-safe depth calibration!)
  // =========================================================================
  if (params.includeDepthGauge) {
    const mb = new ManifoldMeshBuilder();
    const feelerT = Math.max(0.45, L.remainingBackingT);
    const bodyT = 4.6;
    const goToothW = Math.max(0.85, L.targetGrooveW - 0.10);
    const goToothH = Math.max(0.45, L.grooveDepth);

    const feelerOuter = ensureCCW2D([
      { x: -20.0, y: -5.8 },
      { x: 0.0, y: -5.8 },
      { x: 2.5, y: -10.5 },
      { x: 42.0, y: -10.5 },
      { x: 44.0, y: -8.5 },
      { x: 44.0, y: -goToothW * 0.5 },
      { x: 44.0 + goToothH, y: -goToothW * 0.5 },
      { x: 44.0 + goToothH, y: +goToothW * 0.5 },
      { x: 44.0, y: +goToothW * 0.5 },
      { x: 44.0, y: +8.5 },
      { x: 42.0, y: +10.5 },
      { x: 2.5, y: +10.5 },
      { x: 0.0, y: +5.8 },
      { x: -20.0, y: +5.8 }
    ]);

    const handleOuter = ensureCCW2D([
      { x: 2.5, y: -9.9 },
      { x: 41.4, y: -9.9 },
      { x: 43.2, y: -8.1 },
      { x: 43.2, y: +8.1 },
      { x: 41.4, y: +9.9 },
      { x: 2.5, y: +9.9 },
      { x: 0.5, y: +5.4 },
      { x: 0.5, y: -5.4 }
    ]);

    const keyHole = makeCircle2D(6.8, 0, 2.2, 24);
    const labelStr = `B${feelerT.toFixed(2)} G${L.targetGrooveW.toFixed(1)}`;
    const textLoops = buildStencilTextLoops(labelStr, 25.5, 0, 2.2, 3.8, 0.50, 0.44) || [];

    addStackedZLayers(mb, [
      { zLow: 0, zHigh: feelerT, outer: feelerOuter, holes: [keyHole] },
      { zLow: feelerT, zHigh: bodyT - 0.65, outer: handleOuter, holes: [keyHole] },
      { zLow: bodyT - 0.65, zHigh: bodyT, outer: handleOuter, holes: [keyHole, ...textLoops] }
    ]);
    mb.ensureOutwardWinding();
    const b = mb.getBounds();
    mb.translate(-0.5 * (b.minX + b.maxX), -0.5 * (b.minY + b.maxY), -b.minZ);

    parts.push(createPart({
      id: 'depth_feeler_go_gauge',
      name: `Pocket Depth-Zero Feeler (${feelerT.toFixed(2)} mm) & Groove Go-Gauge (${L.targetGrooveW.toFixed(2)} mm)`,
      category: 'calibration',
      filename: '08_depth_feeler_go_gauge.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x14b8a6,
      roughness: 0.38,
      metalness: 0.10,
      assemblyTransform: {
        position: [0, L.baseChannelHalfY + 20.0, 0],
        rotation: [0, 0, 0]
      },
      explodedOffset: [0, 26, 0],
      printOrientationNote: `Print flat on Z=0 at 0.15 mm layers (ZERO supports). Slide the ${feelerT.toFixed(2)} mm feeler blade onto the anvil to zero your bit depth safely above fiberglass cords; verify the finished belt groove with the ${goToothW.toFixed(2)} mm Go-Tooth!`
    }));
  }

  return parts;
}
