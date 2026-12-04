/**
 * Master Parametric Window Exhaust Duct Layout Solver, Airflow Analyzer,
 * Reference Context Overlays (Window Sill, Jamb, Sash, 2x2 Filler & Airflow Streamlines),
 * and Assembly Composer.
 */

import * as THREE from 'three';
import { validateParams } from './params.js';
import {
  buildWindowDuctAdapter,
  evaluateLoftCrossSection,
  roundedRectArea
} from './parts/duct-adapter.js';
import {
  buildExteriorLouverInsert,
  build2x2LumberCoupler,
  buildWindowDuctToleranceGauge
} from './parts/accessories.js';
import { validateAssemblyManifold, getPrintableParts } from '../../cad/part-contract.js';
import { packMultiBedLayout } from '../../cad/bed-packer.js';

/**
 * Solves all parametric dimensions, area-matched outlet slot geometry, corner & sill offsets,
 * and aerodynamic metrics.
 */
export function computeWindowDuctLayout(params) {
  const wall = params.wallThickness;
  const ductOuterR = params.ductOD * 0.5;
  const ductBoreR = Math.max(12.0, ductOuterR - wall);
  const ductBoreD = ductBoreR * 2;
  const inletAreaMm2 = Math.PI * ductBoreR * ductBoreR;

  // Outlet slot height & effective window seal height
  const slotHeight = params.slotHeight;
  const minSealHeight = slotHeight + 2 * wall;
  const sealHeight = params.autoFitSealToSlot
    ? Number((slotHeight + 2 * wall + 1.6).toFixed(2))
    : Math.max(params.sealHeight, minSealHeight);
  const sealDepth = params.sealDepth;

  // Area-matched ideal slot width for constant/efficient airflow
  const targetOutletAreaMm2 = inletAreaMm2 * (params.targetAreaPct / 100);
  const initialCornerR = Math.min(slotHeight * 0.46, ductBoreR);
  let idealSlotWidth = (targetOutletAreaMm2 + (4 - Math.PI) * initialCornerR * initialCornerR) / Math.max(1, slotHeight);
  if (idealSlotWidth < slotHeight) {
    // When opening height exceeds circular diameter, keep a compact oval/rounded-rect
    idealSlotWidth = Math.max(20, targetOutletAreaMm2 / Math.max(1, slotHeight));
  }

  // Side margins inside the rectangular window seal block
  const cornerWall = Math.max(wall + 2.0, Math.min(params.cornerMargin, 14.0));
  const farWall = Math.max(wall + 2.5, 6.5);
  const minSealWForFlow = idealSlotWidth + cornerWall + farWall;
  const minSealWForDuct = params.cornerMargin + params.ductOD + 6.0;

  const sealWidth = params.autoFitSealToSlot
    ? Math.min(340, Math.max(minSealWForFlow, minSealWForDuct))
    : params.sealWidth;

  // Fit actual slot width cleanly inside sealWidth
  const maxAvailableSlotW = Math.max(18, sealWidth - cornerWall - farWall);
  const slotWidth = Math.min(idealSlotWidth, maxAvailableSlotW);
  const slotCornerR = Math.min(slotHeight * 0.46, slotWidth * 0.46);
  const slotAreaMm2 = roundedRectArea(slotWidth, slotHeight, slotCornerR);
  const actualAreaRatioPct = (slotAreaMm2 / inletAreaMm2) * 100;

  // Wetted perimeter & hydraulic diameter Dh = 4A / P for airflow efficiency telemetry
  const slotPerimMm =
    2 * (slotWidth - 2 * slotCornerR) +
    2 * (slotHeight - 2 * slotCornerR) +
    2 * Math.PI * slotCornerR;
  const slotHydraulicDiaMm = (4 * slotAreaMm2) / Math.max(1, slotPerimMm);

  // Corner X positioning (in window coordinates: seal spans [-sealWidth/2, +sealWidth/2])
  const cornerSide = params.cornerSide;
  let slotCX = 0;
  let ductCX = 0;
  let xCorner = -sealWidth * 0.5;

  if (cornerSide === 'left') {
    xCorner = -sealWidth * 0.5;
    slotCX = xCorner + cornerWall + slotWidth * 0.5;
    ductCX = xCorner + params.cornerMargin + ductOuterR;
  } else if (cornerSide === 'right') {
    xCorner = sealWidth * 0.5;
    slotCX = xCorner - cornerWall - slotWidth * 0.5;
    ductCX = xCorner - params.cornerMargin - ductOuterR;
  } else {
    xCorner = -sealWidth * 0.5;
    slotCX = 0;
    ductCX = 0;
  }

  // Vertical Z positioning (Z = 0 sits flat on window sill/track base)
  const slotCZ = sealHeight * 0.5;
  const ductBottomZ = params.sillClearance;
  const ductCZ = ductBottomZ + ductOuterR;

  // Longitudinal loft & total envelope
  const lipOffset = params.sealLipWidth >= 0.8 ? (params.sealLipWidth + 3.0) : 0;
  const loftStartBevel = 2.6;
  const loftLength = params.transitionLength;
  const totalDepthY = sealDepth + lipOffset + loftStartBevel + loftLength + params.collarLength;
  const barbExtra = params.includeHoseBarbs ? 2.4 : 0;
  const zMinEnvelope = Math.min(0, ductBottomZ - barbExtra);
  const zMaxEnvelope = Math.max(sealHeight + params.sealLipWidth, ductCZ + ductOuterR + barbExtra);
  const overallHeightZ = zMaxEnvelope - zMinEnvelope;

  const xMinEnvelope = Math.min(-sealWidth * 0.5 - params.sealLipWidth, ductCX - ductOuterR - 2.4);
  const xMaxEnvelope = Math.max(sealWidth * 0.5 + params.sealLipWidth, ductCX + ductOuterR + 2.4);
  const overallWidthX = xMaxEnvelope - xMinEnvelope;

  const warnings = [];
  if (!params.autoFitSealToSlot && params.sealHeight < minSealHeight - 0.1) {
    warnings.push(
      `Window Seal Height (${params.sealHeight.toFixed(1)} mm) was auto-expanded to ${sealHeight.toFixed(1)} mm to maintain ${wall.toFixed(1)} mm walls around the ${slotHeight.toFixed(1)} mm slot.`
    );
  }
  if (actualAreaRatioPct < 94) {
    const neededSealW = Math.ceil(minSealWForFlow);
    warnings.push(
      `Outlet flow area is ${actualAreaRatioPct.toFixed(0)}% of the Ø${ductBoreD.toFixed(0)} mm bore — widen Window Seal to ≥${neededSealW} mm, raise Opening Height, or enable "Auto-Fit Seal to Slot" for full flow.`
    );
  }
  if (ductBottomZ < 0) {
    warnings.push(
      `Sill Vertical Offset is ${ductBottomZ.toFixed(0)} mm (drops below window sill base) — ensure your window has no protruding interior sill ledge in front of the track.`
    );
  } else if (ductBottomZ < 8) {
    warnings.push(
      `Sill Vertical Offset is only ${ductBottomZ.toFixed(0)} mm — increase Sill Offset to ≥15–28 mm if your window has an interior sill ledge or hose clamp underneath.`
    );
  }

  return {
    wall,
    ductOuterR,
    ductBoreR,
    ductBoreD,
    inletAreaMm2,
    slotHeight,
    slotWidth,
    idealSlotWidth,
    slotCornerR,
    slotAreaMm2,
    actualAreaRatioPct,
    slotHydraulicDiaMm,
    sealWidth,
    sealHeight,
    sealDepth,
    cornerWall,
    farWall,
    cornerSide,
    xCorner,
    slotCX,
    slotCZ,
    ductCX,
    ductCZ,
    ductBottomZ,
    lipOffset,
    loftStartBevel,
    loftLength,
    totalDepthY,
    warnings,
    metrics: {
      overallWidthX,
      totalDepthY,
      overallHeightZ,
      inletAreaCm2: inletAreaMm2 / 100,
      outletAreaCm2: slotAreaMm2 / 100,
      actualAreaRatioPct,
      slotHydraulicDiaMm,
      maxLoftOverhangDeg: 0 // populated after duct mesh build
    }
  };
}

/**
 * Builds translucent CAD Z-up context overlays showing how the adapter installs in a window:
 *   - Interior window sill ledge (at Z <= 0, proving vertical sill clearance!)
 *   - Corner window jamb frame (at x = xCorner)
 *   - Lowered window sash rail & glass pane resting at Z = sealHeight
 *   - Nominal 2x2 (38.1 x 38.1 mm) wooden filler bar sitting flush next to the adapter
 *   - 5 glowing aerodynamic airflow streamlines through the constant-area loft
 */
function createWindowContextOverlays(params, layout, ductMeta) {
  const objs = [];
  const sealW = layout.sealWidth;
  const sealH = layout.sealHeight;
  const sealD = layout.sealDepth;
  const sillDepth = params.sillPreviewDepth;
  const attachRight = layout.cornerSide !== 'right';

  const makeBox = (w, d, h, cx, cy, cz, color, opacity, edgeColor = null) => {
    const geo = new THREE.BoxGeometry(w, d, h);
    const mat = new THREE.MeshStandardMaterial({
      color,
      transparent: true,
      opacity,
      roughness: 0.65,
      metalness: 0.05,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, cy, cz);
    if (edgeColor !== null) {
      const edges = new THREE.EdgesGeometry(geo);
      const line = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color: edgeColor, transparent: true, opacity: Math.min(0.65, opacity + 0.25) })
      );
      mesh.add(line);
    }
    return mesh;
  };

  // 1. Nominal 2x2 Wooden Filler Bar (38.1 x 38.1 mm) sitting alongside the adapter
  const lumberLen = 210;
  const lumberH = 38.1;
  const lumberD = 38.1;
  const couplerBulkhead = params.include2x2Coupler ? 3.2 : 0;
  const lumberCX = attachRight
    ? (sealW * 0.5 + couplerBulkhead + lumberLen * 0.5)
    : (-sealW * 0.5 - couplerBulkhead - lumberLen * 0.5);
  const lumberCY = sealD * 0.5;
  objs.push(
    makeBox(lumberLen, lumberD, lumberH, lumberCX, lumberCY, lumberH * 0.5, 0xd97706, 0.24, 0xfbbf24)
  );

  // 2. Interior Window Sill Ledge (sits at Z = -16 .. 0, extending indoors to Y = -sillDepth)
  const sillSpanMinX = attachRight ? (-sealW * 0.5 - 32) : (-sealW * 0.5 - couplerBulkhead - lumberLen - 16);
  const sillSpanMaxX = attachRight ? (sealW * 0.5 + couplerBulkhead + lumberLen + 16) : (sealW * 0.5 + 32);
  const sillW = sillSpanMaxX - sillSpanMinX;
  const sillCX = 0.5 * (sillSpanMinX + sillSpanMaxX);
  const sillTotalD = sillDepth + sealD + 14;
  const sillCY = sealD + 14 - sillTotalD * 0.5;
  objs.push(
    makeBox(sillW, sillTotalD, 16, sillCX, sillCY, -8, 0x475569, 0.22, 0x94a3b8)
  );

  // 3. Corner Window Jamb (vertical side frame on the corner side)
  if (layout.cornerSide !== 'center') {
    const jambW = 24;
    const jambH = Math.max(175, layout.ductCZ + layout.ductOuterR + 40);
    const jambCX = layout.cornerSide === 'left'
      ? (-sealW * 0.5 - jambW * 0.5)
      : (sealW * 0.5 + jambW * 0.5);
    objs.push(
      makeBox(jambW, sealD + 22, jambH, jambCX, sealD * 0.5, jambH * 0.5 - 16, 0x334155, 0.20, 0x64748b)
    );
  }

  // 4. Lowered Window Sash Bottom Rail + Glass Pane resting on top of the adapter (Z = sealHeight)
  const sashW = sillW - 20;
  const sashRailH = 26;
  const sashRailD = Math.max(28, sealD * 0.85);
  objs.push(
    makeBox(sashW, sashRailD, sashRailH, sillCX, sealD * 0.5, sealH + sashRailH * 0.5, 0x64748b, 0.16, 0x94a3b8)
  );
  // Translucent window glass pane above the sash rail
  const glassH = 95;
  objs.push(
    makeBox(sashW - 24, 5, glassH, sillCX, sealD * 0.5, sealH + sashRailH + glassH * 0.5, 0x7dd3fc, 0.09, 0x38bdf8)
  );

  // 5. Aerodynamic Airflow Streamlines flowing from Ø100mm inlet -> loft -> window slot outlet
  const zLoftStart = ductMeta.zLoftStart;
  const zLoftEnd = ductMeta.zLoftEnd;
  const zCollarTop = ductMeta.zCollarTop;
  const fracOffsets = [-0.72, -0.36, 0, 0.36, 0.72];

  for (const fx of fracOffsets) {
    const pts = [];
    // Collar straight section -> loft -> window seal straight exit (in CAD Window coords: y = sealD - pz)
    const pzStart = zCollarTop + 18;
    const pzEnd = -18;
    const samples = 44;
    for (let i = 0; i <= samples; i++) {
      const pz = pzStart + (i / samples) * (pzEnd - pzStart);
      let x, z;
      if (pz >= zLoftEnd) {
        x = layout.ductCX + fx * layout.ductBoreR * 0.78;
        z = layout.ductCZ;
      } else if (pz <= zLoftStart) {
        x = layout.slotCX + fx * (layout.slotWidth * 0.44);
        z = layout.slotCZ;
      } else {
        const t = (pz - zLoftStart) / Math.max(1e-4, zLoftEnd - zLoftStart);
        const st = evaluateLoftCrossSection(layout, t);
        x = st.cx + fx * (st.w * 0.44);
        z = st.cy;
      }
      pts.push(new THREE.Vector3(x, sealD - pz, z));
    }
    const curveGeo = new THREE.BufferGeometry().setFromPoints(pts);
    const curveMat = new THREE.LineBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.72
    });
    objs.push(new THREE.Line(curveGeo, curveMat));
  }

  return objs;
}

function buildWindowDuctBomAndReadme(params, layout, parts, packedPlates, validation) {
  const printable = getPrintableParts(parts);
  const estFilamentGrams = Math.max(25, Math.round(validation.totalVolumeCm3 * 0.55 * 1.24));
  const m = layout.metrics;

  const hardwareBom = [
    { qty: 1, item: `${params.ductLabel} flexible exhaust duct hose (slips directly over Ø${params.ductOD.toFixed(1)} mm barbed spigot)` },
    { qty: 1, item: `${params.ductLabel} stainless worm-gear hose clamp (or heavy-duty zip tie) to lock flex duct` },
    { qty: 1, item: `Nominal 2×2 lumber filler bar (actual 38.1 × 38.1 mm), cut to remaining window width` },
    { qty: 1, item: `Self-adhesive closed-cell foam weatherstripping (3–6 mm) for airtight window track seal` }
  ];

  if (params.include2x2Coupler) {
    hardwareBom.push({
      qty: 2,
      item: 'Optional #6 × 3/4" wood screws or double-sided tape to lock the 2×2 into the flush joiner sleeve'
    });
  }

  const lines = [
    '========================================================================',
    '  PARAMETRIC WINDOW EXHAUST DUCT ADAPTER — 3D PRINTABLE CAD',
    '========================================================================',
    '',
    'CONFIGURATION SUMMARY:',
    `  Flex Duct Inlet:          ${params.ductLabel} (Ø${params.ductOD.toFixed(1)} mm spigot OD / Ø${layout.ductBoreD.toFixed(1)} mm bore, ${m.inletAreaCm2.toFixed(1)} cm²)`,
    `  Window Slot Outlet:       ${layout.slotWidth.toFixed(1)} × ${layout.slotHeight.toFixed(1)} mm (${(layout.slotHeight / 25.4).toFixed(2)}" tall, ${m.outletAreaCm2.toFixed(1)} cm², ${m.actualAreaRatioPct.toFixed(0)}% area ratio)`,
    `  Window Seal Block:        ${layout.sealWidth.toFixed(1)} W × ${layout.sealHeight.toFixed(1)} H × ${layout.sealDepth.toFixed(1)} D mm`,
    `  Corner Alignment:         ${params.cornerSide.toUpperCase()} corner (${params.cornerMargin.toFixed(0)} mm jamb clearance)`,
    `  Window Sill Offset:       ${params.sillClearance >= 0 ? '+' : ''}${params.sillClearance.toFixed(0)} mm vertical offset (duct centerline Z = ${layout.ductCZ.toFixed(1)} mm)`,
    `  Aerodynamic Loft:         ${layout.loftLength.toFixed(0)} mm smooth constant-area transition (max overhang ${m.maxLoftOverhangDeg.toFixed(1)}°)`,
    `  Print Bed Fit:            ${params.bedWidth} × ${params.bedDepth} × ${params.bedHeight} mm (${packedPlates.plateCount} plate${packedPlates.plateCount === 1 ? '' : 's'})`,
    `  Watertight Check:         ${validation.allWatertight ? 'ALL PARTS 100% WATERTIGHT MANIFOLD' : 'CHECK MANIFOLD'} (~${estFilamentGrams} g PETG/ASA/PLA+)`,
    '',
    'RECOMMENDED PRINT SETTINGS (PETG / ASA for UV & heat resistance):',
    '  * Layer Height:           0.20 mm (0.24 mm works great for fast printing)',
    '  * Wall Loops:             3–4 perimeters (makes the duct shell solid & airtight!)',
    '  * Infill:                 15–20% Gyroid (for the window seal block & stop flange)',
    '  * Supports:               NONE — prints upright on the flat exterior window-seal face (Z=0)!',
    '  * Brim:                   Optional 5 mm outer brim if printing in ASA/ABS.',
    '',
    '3D-PRINTED PARTS LIST:',
    ...printable.map((p, idx) =>
      `  ${String(idx + 1).padStart(2, '0')}. [${p.qty}x] ${p.filename.padEnd(38)} (${p.bounds.sizeX.toFixed(1)} × ${p.bounds.sizeY.toFixed(1)} × ${p.bounds.sizeZ.toFixed(1)} mm) — ${p.name}`
    ),
    '',
    'OFF-THE-SHELF HARDWARE BOM:',
    ...hardwareBom.map(h => `  - [${h.qty}x] ${h.item}`),
    '',
    'INSTALLATION STEPS:',
    '  1. (Optional) Print the 15-min Fit Gauge first to verify your 100 mm flex duct slides smoothly over the barbed spigot.',
    '  2. Press-fit the Exterior Grille & Sash-Support Insert into the outdoor mouth of the window slot.',
    '  3. Apply foam weatherstripping along the perimeter weatherstrip groove of the window seal block.',
    '  4. Seat the adapter into the corner of the window track (the 100 mm collar lifts cleanly above the window sill ledge!).',
    '  5. Slide the Flush 2×2 Joiner Sleeve onto your cut-to-length 2×2 filler bar, butt it tight against the adapter, and lower the window sash down flush onto both.',
    '  6. Slip the 100 mm flexible duct over the barbed spigot up to the depth stop and tighten a worm-gear hose clamp.',
    ''
  ];

  return {
    hardwareBom,
    estFilamentGrams,
    readmeText: lines.join('\n')
  };
}

export function buildWindowDuctAssembly(rawParams = {}) {
  const params = validateParams(rawParams);
  const layout = computeWindowDuctLayout(params);

  const ductRes = buildWindowDuctAdapter(params, layout);
  layout.metrics.maxLoftOverhangDeg = ductRes.maxLoftOverhangDeg;

  if (ductRes.maxLoftOverhangDeg > 50) {
    layout.warnings.push(
      `Max loft overhang is ${ductRes.maxLoftOverhangDeg.toFixed(1)}° — increase Aerodynamic Loft Length by ~20–30 mm for effortless support-free printing (≤48°).`
    );
  }

  const parts = [...ductRes.parts];

  if (params.includeLouverInsert) {
    parts.push(buildExteriorLouverInsert(params, layout));
  }
  if (params.include2x2Coupler) {
    parts.push(build2x2LumberCoupler(params, layout));
  }

  const gauge = buildWindowDuctToleranceGauge(params, layout);
  const validation = validateAssemblyManifold(parts);
  const packedPlates = packMultiBedLayout(parts, {
    bedWidth: params.bedWidth,
    bedDepth: params.bedDepth,
    bedHeight: params.bedHeight,
    gap: 6.0
  });
  const packedBed = packedPlates.plates[0] || null;

  const { hardwareBom, estFilamentGrams, readmeText } = buildWindowDuctBomAndReadme(
    params,
    layout,
    parts,
    packedPlates,
    validation
  );

  return {
    params,
    layout,
    parts,
    printableParts: getPrintableParts(parts),
    gauge,
    validation,
    packedBed,
    packedPlates,
    hardwareBom,
    estFilamentGrams,
    readmeText,
    warnings: layout.warnings,
    createExtraOverlays: () => createWindowContextOverlays(params, layout, ductRes)
  };
}
