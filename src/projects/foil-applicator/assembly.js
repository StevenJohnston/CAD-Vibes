/**
 * Master Parametric Stained Glass Copper Foil Applicator Layout Solver & Assembly Composer.
 */

import { validateParams } from './params.js';
import { buildDispenserBody } from './parts/dispenser-body.js';
import { buildFoilGuideAndRollers } from './parts/foil-guide-and-rollers.js';
import { buildFoilToleranceGauge } from './parts/tolerance-gauge.js';
import { validateAssemblyManifold, getPrintableParts } from '../../cad/part-contract.js';
import { packMultiBedLayout } from '../../cad/bed-packer.js';

export function computeFoilerLayout(params) {
  const foilW = params.foilWidth;
  const foilTrackW = foilW + params.foilChannelClearance;
  const glassSlotW = params.glassThickness + 0.50;

  const spoolR = params.spoolOD * 0.5;
  const spoolCoreR = params.spoolCoreID * 0.5;
  const rollerR = params.rollerOD * 0.5;
  const rollerGrooveR = Math.max(5.5, rollerR - 2.2);
  const rollerWidth = Math.max(
    foilTrackW + 4.2,
    params.rollerMode === 'bearing' ? (params.bearingWidth + 3.2) : 9.6
  );

  const spineThick = 7.2;
  const spineInnerX = -Math.max(foilTrackW * 0.5 + 3.4, rollerWidth * 0.5 + 1.2);
  const spineOuterX = spineInnerX - spineThick;

  const baseH = params.baseThickness;
  const baseSlotDepth = Math.min(3.8, baseH * 0.42);
  const spineBotZ = baseH - baseSlotDepth;

  // Rear spool center, intermediate liner-peel slot, front roller & centering channel
  const spoolY = -36.0;
  const spoolZ = baseH + spoolR + 5.5;

  const peelY = spoolY + spoolR + 4.5;
  const peelZ = baseH + 14.0;

  const rollerY = peelY + rollerR + 10.5;
  const rollerZ = baseH + rollerR + 14.0;
  const deckZ = rollerZ + rollerGrooveR;

  const guideYMin = rollerY + rollerR + 2.5;
  const guideYMax = guideYMin + params.guideChannelLength;
  const guideShelfZ = deckZ - 7.5;
  const guidePocketWallTopZ = deckZ + 4.5;
  const guidePocketFrontWall = 6.5;
  const guidePocketYMin = guideYMin - params.fitClearance;
  const guidePocketYMax = guideYMax + params.fitClearance;
  const spineFrontY = guidePocketYMax + guidePocketFrontWall;

  const spineFootYMin = spoolY - 26.0;
  const spineFootYMax = spineFrontY - 3.0;

  const baseMinY = Math.min(spineFootYMin - 10.0, spoolY - spoolR - 8.0);
  const baseMaxY = spineFrontY + 6.0;
  const baseCY = 0.5 * (baseMinY + baseMaxY);

  // Ensure base width clears both the -X upright spine and the +X burnisher fid dock
  const minHalfForSpine = Math.abs(spineOuterX) + 7.0;
  const baseWidth = Math.max(params.bodyWidth, minHalfForSpine * 2 + (params.includeBurnisherFid ? 8.0 : 0));
  const baseHalfX = baseWidth * 0.5;

  const fidDock = params.includeBurnisherFid
    ? {
        cx: baseHalfX - 6.8,
        cy: baseCY,
        width: 6.4,
        length: Math.min(126.0, (baseMaxY - baseMinY) - 24.0)
      }
    : null;

  // Computed foil overhang per side of glass face
  const sideWrapMm = (foilW - params.glassThickness) * 0.5;
  const warnings = [];
  if (sideWrapMm < 0.5) {
    warnings.push(
      `Copper foil (${foilW.toFixed(2)} mm) leaves only ${sideWrapMm.toFixed(2)} mm wrap per glass face — select wider foil or thinner glass.`
    );
  } else if (sideWrapMm > 3.2) {
    warnings.push(
      `Copper foil (${foilW.toFixed(2)} mm) has wide ${sideWrapMm.toFixed(2)} mm fold-over per face — double-check solder bead proportion.`
    );
  }

  const overallWidthMm = Math.max(baseWidth, Math.abs(spineOuterX) + (params.includeSpoolCover ? (foilW * 0.5 + 14.0) : (foilW * 0.5 + 4.0)));
  const overallDepthMm = baseMaxY - baseMinY;
  const overallHeightMm = spoolZ + spoolR;

  return {
    foilTrackW,
    glassSlotW,
    spoolR,
    spoolCoreR,
    rollerR,
    rollerGrooveR,
    rollerWidth,
    spineThick,
    spineInnerX,
    spineOuterX,
    baseH,
    baseSlotDepth,
    spineBotZ,
    spoolY,
    spoolZ,
    peelY,
    peelZ,
    rollerY,
    rollerZ,
    deckZ,
    guideYMin,
    guideYMax,
    guideShelfZ,
    guidePocketWallTopZ,
    guidePocketFrontWall,
    guidePocketYMin,
    guidePocketYMax,
    spineFrontY,
    spineFootYMin,
    spineFootYMax,
    baseMinY,
    baseMaxY,
    baseWidth,
    fidDock,
    warnings,
    metrics: {
      overallWidthMm,
      overallDepthMm,
      overallHeightMm,
      sideWrapMm,
      foilTrackW,
      glassSlotW,
      deckZ
    }
  };
}

function buildFoilerBomAndReadme(params, layout, parts, packedPlates, validation) {
  const printable = getPrintableParts(parts);
  const estFilamentGrams = Math.max(15, Math.round(validation.totalVolumeCm3 * 0.50 * 1.24));
  const isPrintedPin = params.rollerMode === 'printed';

  const hardwareBom = [
    { qty: 1, item: `Copper foil tape roll — ${params.foilLabel} (${params.foilWidth.toFixed(2)} mm × 36 yd, Ø${params.spoolCoreID.toFixed(0)} mm core)` }
  ];

  if (!isPrintedPin) {
    const spoolBoltLen = Math.ceil((layout.spineThick + Math.abs(layout.spineInnerX) + params.foilWidth * 0.5 + 14.0) / 5) * 5;
    const rollerBoltLen = Math.ceil((layout.spineThick + Math.abs(layout.spineInnerX) + layout.rollerWidth * 0.5 + 4.0) / 5) * 5;
    hardwareBom.push(
      { qty: 1, item: `${params.bearingName} ball bearing (${params.bearingID}×${params.bearingOD}×${params.bearingWidth} mm) — press-fit into centering guide roller` },
      { qty: 1, item: `M5×${spoolBoltLen} mm hex bolt + 2× M5 nuts + washer (spool spindle axle)` },
      { qty: 1, item: `M${params.rollerBolt}×${rollerBoltLen} mm hex bolt + M${params.rollerBolt} hex nut (front roller axle)` }
    );
  } else {
    hardwareBom.push({ qty: 0, item: 'Zero metal hardware required — uses 100% 3D-printed spindle & roller pins!' });
  }

  if (params.includeWeightedCavities) {
    hardwareBom.push({ qty: 6, item: 'Optional ballast: US pennies or M10 fender washers (Ø20 mm) for underside weight pockets + silicone bump-ons' });
  }

  const m = layout.metrics;
  const lines = [
    '========================================================================',
    '  PARAMETRIC STAINED GLASS COPPER FOIL APPLICATOR — 3D PRINTABLE CAD',
    '========================================================================',
    '',
    'CONFIGURATION SUMMARY:',
    `  Copper Foil Tape:         ${params.foilLabel} (${params.foilWidth.toFixed(2)} mm wide, Ø${params.spoolOD.toFixed(0)} mm OD / Ø${params.spoolCoreID.toFixed(1)} mm core)`,
    `  Target Glass Thickness:   ${params.glassThickness.toFixed(1)} mm (${m.sideWrapMm.toFixed(2)} mm copper wrap per face)`,
    `  Guide Roller Hardware:    ${params.bearingName}`,
    `  Overall Envelope:         ${m.overallWidthMm.toFixed(0)} × ${m.overallDepthMm.toFixed(0)} × ${m.overallHeightMm.toFixed(0)} mm`,
    `  Print Bed Fit:            ${params.bedWidth} × ${params.bedDepth} × ${params.bedHeight} mm (${packedPlates.plateCount} plate${packedPlates.plateCount === 1 ? '' : 's'})`,
    `  Watertight Check:         ${validation.allWatertight ? 'ALL PARTS 100% WATERTIGHT MANIFOLD' : 'CHECK MANIFOLD'} (~${estFilamentGrams} g PLA/PETG)`,
    '',
    'RECOMMENDED PRINT SETTINGS (PLA+ / PETG):',
    '  * Layer Height:           0.20 mm (0.16 mm for centering guide insert & roller)',
    '  * Wall Loops:             3–4 perimeters, 20–30% Gyroid infill',
    '  * Supports:               NONE — every STL is pre-oriented flat on Z=0!',
    '',
    '3D-PRINTED PARTS LIST:',
    ...printable.map((p, idx) =>
      `  ${String(idx + 1).padStart(2, '0')}. [${p.qty}x] ${p.filename.padEnd(36)} (${p.bounds.sizeX.toFixed(1)} × ${p.bounds.sizeY.toFixed(1)} × ${p.bounds.sizeZ.toFixed(1)} mm) — ${p.name}`
    ),
    '',
    'OFF-THE-SHELF HARDWARE BOM:',
    ...hardwareBom.map(h => `  - [${h.qty}x] ${h.item}`),
    '',
    'ASSEMBLY & USAGE:',
    '  1. Press-fit (or tack with CA glue) 02_foiler_frame_spine.stl into the central keyway of 01_tabletop_weighted_base.stl.',
    '  2. Optional: drop stacked pennies or M10 washers into the 3 underside ballast pockets for extra bench heft.',
    '  3. Drop 03_foil_guide_*.stl straight down into the recessed front pocket of the upright spine — front and rear retaining walls lock it against sliding back and forth while allowing quick tool-free swaps for different foil widths!',
    '  4. Install the front centering guide roller and spool hub drum onto their axles.',
    '  5. Load your copper foil roll bottom-unwind (copper facing down, adhesive + paper liner facing up), thread the paper liner down through the angled peel slot, lay the sticky copper strip across the centering channel, and glide your glass edge through the V-slot!',
    ''
  ];

  return {
    hardwareBom,
    estFilamentGrams,
    readmeText: lines.join('\n')
  };
}

export function buildFoilApplicatorAssembly(rawParams = {}) {
  const params = validateParams(rawParams);
  const layout = computeFoilerLayout(params);

  const parts = [
    ...buildDispenserBody(params, layout),
    ...buildFoilGuideAndRollers(params, layout)
  ];

  const gauge = buildFoilToleranceGauge(params);
  const validation = validateAssemblyManifold(parts);
  const packedPlates = packMultiBedLayout(parts, {
    bedWidth: params.bedWidth,
    bedDepth: params.bedDepth,
    bedHeight: params.bedHeight,
    gap: 5.5
  });
  const packedBed = packedPlates.plates[0] || null;

  const { hardwareBom, estFilamentGrams, readmeText } = buildFoilerBomAndReadme(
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
    warnings: layout.warnings
  };
}
