/**
 * Companion Printable Parts & Fit Calibration Gauge for the Window Exhaust Duct Adapter:
 *   1. Snap-In Exterior Grille & Sash-Load Support Insert (reinforces wide slot against sash weight + keeps debris/bugs out)
 *   2. Flush-Height 2x2 Lumber End-Joiner Channel (clamps indoor/outdoor faces of nominal 2x2 with zero sash lift)
 *   3. Quick-Print 100mm Hose Spigot & Fit Tolerance Gauge
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import { createPart } from '../../../cad/part-contract.js';
import { addStackedZLayers, addRevolveProfile } from '../../../cad/primitives.js';
import { makeRoundedRect2D, makeCircle2D, ensureCCW2D } from '../../../cad/geom2d.js';

/**
 * 1. Snap-In Exterior Airflow Grille & Window-Sash Support Insert.
 * Prints flat on its exterior bezel face (Z=0) with ZERO supports and 100% single-shell manifold topology.
 */
export function buildExteriorLouverInsert(params, layout) {
  const mb = new ManifoldMeshBuilder();

  const clear = params.fitClearance;
  const slotW = layout.slotWidth;
  const slotH = layout.slotHeight;
  const slotR = layout.slotCornerR;

  // Inner plug sleeve fits snugly inside the slot opening
  const plugW = Math.max(12, slotW - 2 * clear);
  const plugH = Math.max(10, slotH - 2 * clear);
  const plugR = Math.max(1.5, Math.min(slotR - clear, plugW * 0.45, plugH * 0.45));

  // Exterior stop flange overlaps the slot rim while staying cleanly inside the window seal face
  const maxFlangeW = layout.sealWidth - 1.5;
  const maxFlangeH = layout.sealHeight - 1.5;
  const flangeMargin = 2.4;
  const flangeW = Math.min(maxFlangeW, slotW + 2 * flangeMargin);
  const flangeH = Math.min(maxFlangeH, slotH + 2 * flangeMargin);
  const flangeR = Math.min(plugR + flangeMargin, flangeW * 0.45, flangeH * 0.45);

  const flangeThick = 2.2;
  const plugDepth = Math.min(14.0, Math.max(8.0, layout.sealDepth * 0.36));

  // Compute vertical structural sash-support pillars strictly inside the exact inset rounded-rect boundary
  const rimWall = 2.6;
  const innerHW = Math.max(3.0, plugW * 0.5 - rimWall);
  const innerHH = Math.max(3.0, plugH * 0.5 - rimWall);
  const innerR = Math.max(0.8, Math.min(plugR - rimWall, innerHW - 0.1, innerHH - 0.1));

  // Exact vertical half-height inside the inset rounded-rect at horizontal coordinate |x|
  const safeHalfYAtX = (absX) => {
    if (absX >= innerHW - 0.2) return 0;
    const ax = Math.max(0, innerHW - innerR);
    const ay = Math.max(0, innerHH - innerR);
    if (absX <= ax) return innerHH;
    const dx = absX - ax;
    return ay + Math.sqrt(Math.max(0, innerR * innerR - dx * dx));
  };

  const openW = innerHW * 2;
  const openH = innerHH * 2;
  const ribThick = 2.4;

  // Space vertical ribs every ~42-55 mm so heavy sash loads transfer straight to the window sill
  const bayCount = Math.max(2, Math.min(8, Math.round(openW / 46)));
  const totalRibW = (bayCount - 1) * ribThick;
  const bayW = (openW - totalRibW) / bayCount;

  // For taller slots (> 52 mm), split into 2 rows for bug-screen stiffness
  const rowCount = openH > 52 ? 2 : 1;
  const rowRibH = 2.6;

  const holes = [];
  const xStart = -innerHW;

  if (bayW >= 5.0 && openH >= 6.0) {
    for (let cIdx = 0; cIdx < bayCount; cIdx++) {
      let x0 = xStart + cIdx * (bayW + ribThick);
      let x1 = x0 + bayW;

      // Trim outermost bays slightly away from the extreme tip of the rounded end so bay height stays generous
      if (cIdx === 0) {
        const trim = Math.min(bayW * 0.28, innerR * 0.35);
        x0 += trim;
      }
      if (cIdx === bayCount - 1) {
        const trim = Math.min(bayW * 0.28, innerR * 0.35);
        x1 -= trim;
      }

      const bw = x1 - x0;
      if (bw < 4.0) continue;
      const bx = 0.5 * (x0 + x1);

      // Exact maximum Y allowed at the outermost X edge of this bay (with 0.8 mm wall safety margin!)
      const xFurthest = Math.max(Math.abs(x0), Math.abs(x1));
      const maxBayHalfH = safeHalfYAtX(xFurthest) - 0.8;
      if (maxBayHalfH < 3.0) continue;

      if (rowCount === 1 || maxBayHalfH * 2 < rowRibH + 9.0) {
        const bh = maxBayHalfH * 2;
        const cornerR = Math.min(3.2, bw * 0.32, bh * 0.32);
        holes.push(makeRoundedRect2D(bx, 0, bw, bh, cornerR, 4));
      } else {
        const bh = (maxBayHalfH * 2 - rowRibH) * 0.5;
        const cyOff = 0.5 * (rowRibH + bh);
        const cornerR = Math.min(3.2, bw * 0.32, bh * 0.32);
        holes.push(makeRoundedRect2D(bx, -cyOff, bw, bh, cornerR, 4));
        holes.push(makeRoundedRect2D(bx, +cyOff, bw, bh, cornerR, 4));
      }
    }
  }

  if (holes.length === 0) {
    // Fallback single rounded window cutout strictly inside plugOuter
    holes.push(makeRoundedRect2D(0, 0, Math.max(4, openW - 1.2), Math.max(4, openH - 1.2), Math.max(0.8, innerR - 0.4), 8));
  }

  const flangeOuter = makeRoundedRect2D(0, 0, flangeW, flangeH, flangeR, 8);
  const plugOuter = makeRoundedRect2D(0, 0, plugW, plugH, plugR, 8);

  addStackedZLayers(mb, [
    { zLow: 0, zHigh: flangeThick, outer: flangeOuter, holes },
    { zLow: flangeThick, zHigh: flangeThick + plugDepth, outer: plugOuter, holes }
  ]);

  mb.ensureOutwardWinding();
  mb.shiftToBedOrigin(true);

  // In assembled window coordinates, exterior face is at Y = +sealDepth, plug inserts toward -Y.
  // With Rx(+90°), local (mx, my, mz) -> (mx, -mz, my).
  // So local z = 0 (exterior bezel front) sits at Y = sealDepth + flangeThick,
  // local z = flangeThick (bezel back) sits flush against Y = sealDepth,
  // local z = flangeThick + plugDepth sits inside slot at Y = sealDepth - plugDepth!
  return createPart({
    id: 'exterior_louver_insert',
    name: 'Exterior Grille & Sash-Support Insert',
    category: 'accessories',
    filename: '02_exterior_grille_sash_support.stl',
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0x0ea5e9,
    roughness: 0.42,
    metalness: 0.12,
    assemblyTransform: {
      position: [layout.slotCX, layout.sealDepth + flangeThick, layout.slotCZ],
      rotation: [Math.PI * 0.5, 0, 0]
    },
    explodedOffset: [0, 58, 0],
    printOrientationNote: 'Prints flat on exterior bezel face (Z=0) — ZERO supports. Friction-fits into the exterior slot mouth and reinforces the wide slot under heavy window sash weight.'
  });
}

/**
 * 2. Flush-Height 2x2 Lumber End-Joiner Channel.
 * Keeps top & bottom faces DEAD FLUSH with sealHeight (zero sash lift!) while clamping
 * the indoor & outdoor faces of the nominal 2x2 (38.1 x 38.1 mm) filler bar with a 3 mm
 * airtight bulkhead against the side of the window seal.
 */
export function build2x2LumberCoupler(params, layout) {
  const mb = new ManifoldMeshBuilder();

  const clear = params.fitClearance;
  const lumberDepth = 38.1; // Nominal 2x2 actual dressed width/thickness
  const innerGapY = Math.max(layout.sealDepth, lumberDepth) + 2 * clear;
  const cheekWall = 2.6;
  const outerDepthY = innerGapY + 2 * cheekWall;

  const bulkheadX = 3.2;
  const sleeveLenX = 38.0;
  const totalLenX = bulkheadX + sleeveLenX;
  const heightZ = layout.sealHeight;

  // Build C-channel 2D footprint in XY (extruded vertically from z = 0 to z = heightZ)
  // Bulkhead sits on X = 0 .. bulkheadX; open pocket faces +X from X = bulkheadX .. totalLenX
  const hw = outerDepthY * 0.5;
  const iw = innerGapY * 0.5;

  const cChannelPoly = ensureCCW2D([
    { x: 0, y: -hw },
    { x: totalLenX, y: -hw },
    { x: totalLenX, y: -iw },
    { x: bulkheadX, y: -iw },
    { x: bulkheadX, y: iw },
    { x: totalLenX, y: iw },
    { x: totalLenX, y: hw },
    { x: 0, y: hw }
  ]);

  // Add a subtle 45-deg exterior/interior sealing ear on the bulkhead side?
  // Keeping it flush on X=0 lets it butt dead-tight against the adapter's side wall!
  mb.addExtrudedPolygon(cChannelPoly, 0, heightZ);
  mb.ensureOutwardWinding();

  const { sx, sy } = mb.shiftToBedOrigin(true);

  // Place on the non-corner side of the window seal (where the 2x2 filler bar butts against the adapter)
  const attachRight = layout.cornerSide !== 'right';
  const sealHalfW = layout.sealWidth * 0.5;
  const sealCenterY = layout.sealDepth * 0.5;

  // Local origin before shift had bulkhead X = 0 and Y = 0 centered on channel depth.
  // After shiftToBedOrigin, bulkhead X=0 is at mx = sx, channel center Y=0 is at my = sy.
  let posX, rotZ, expX;
  if (attachRight) {
    // Bulkhead at x = +sealHalfW, sleeve opens toward +X
    posX = sealHalfW - sx;
    rotZ = 0;
    expX = 52;
  } else {
    // Rotate 180° around Z so bulkhead sits at x = -sealHalfW, sleeve opens toward -X
    posX = -sealHalfW + sx;
    rotZ = Math.PI;
    expX = -52;
  }

  return createPart({
    id: 'lumber_2x2_coupler',
    name: '2×2 Lumber Flush Joiner Sleeve',
    category: 'accessories',
    filename: '03_lumber_2x2_end_coupler.stl',
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0xf59e0b,
    roughness: 0.46,
    metalness: 0.08,
    assemblyTransform: {
      position: [posX, sealCenterY - (attachRight ? sy : -sy), 0],
      rotation: [0, 0, rotZ]
    },
    explodedOffset: [expX, 0, 0],
    printOrientationNote: 'Prints upright on Z=0 — ZERO supports. Flush top/bottom height matches the window seal so the sash closes airtight over both adapter and 2×2 filler bar.'
  });
}

/**
 * 3. Quick-Print 100mm Hose Spigot & Fit Tolerance Calibration Gauge.
 * Prints in ~15-20 minutes so you can test-fit your flexible duct hose and verify
 * louver/coupler clearance before printing the full lofted adapter.
 */
export function buildWindowDuctToleranceGauge(params, layout) {
  const mb = new ManifoldMeshBuilder();

  const outerR = layout.ductOuterR;
  const innerR = layout.ductBoreR;
  const wall = params.wallThickness;
  const ringH = 15.0;
  const barbR = params.includeHoseBarbs ? 1.15 : 0;

  // Build exact 15 mm barbed spigot test ring using addRevolveProfile (single-shell watertight!)
  const prof = [
    { r: innerR, z: 0 },
    { r: outerR + 2.0, z: 0 },
    { r: outerR + 2.0, z: 2.0 },
    { r: outerR, z: 4.0 }
  ];

  if (barbR > 0.2) {
    prof.push(
      { r: outerR, z: 6.5 },
      { r: outerR + barbR, z: 6.5 + barbR },
      { r: outerR + barbR, z: 7.7 + barbR },
      { r: outerR, z: 7.7 + 2 * barbR }
    );
  }

  const noseBevel = Math.min(2.2, wall * 0.7);
  prof.push(
    { r: outerR, z: ringH - noseBevel },
    { r: outerR - 1.0, z: ringH },
    { r: innerR + 0.6, z: ringH },
    { r: innerR, z: ringH - 1.0 }
  );

  addRevolveProfile(mb, prof, { segments: 96, cx: 0, cy: 0, closedLoop: true });
  mb.ensureOutwardWinding();
  mb.shiftToBedOrigin(true);

  const ringPart = createPart({
    id: 'duct_spigot_fit_gauge',
    name: `Ø${params.ductOD.toFixed(1)} mm Flex-Hose Fit Test Ring`,
    category: 'gauge',
    filename: `gauge_duct_spigot_${Math.round(params.ductOD)}mm.stl`,
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0x22d3ee,
    roughness: 0.4,
    metalness: 0.1,
    printOrientationNote: `Quick 15-min print: test-slip your ${params.ductLabel} flexible duct over this exact Ø${params.ductOD.toFixed(1)} mm barbed test ring before printing the full loft.`
  });

  return {
    primaryPart: ringPart,
    parts: [ringPart],
    summary: `Ø${params.ductOD.toFixed(1)} mm hose spigot test ring (${ringH} mm tall, ${wall.toFixed(1)} mm wall${params.includeHoseBarbs ? ' + retention bead' : ''})`
  };
}
