/**
 * Master Parametric Inland Grinder Splash Shield Assembly Composer,
 * Layout Validator & Translucent Inland Grinder 3D Reference Overlay.
 */

import * as THREE from 'three';
import { validateParams } from './params.js';
import {
  computeShieldMetrics,
  buildGrinderSplashShieldParts
} from './parts/enclosure-parts.js';
import { buildShieldFitGauge } from './parts/fit-gauge.js';
import { validateAssemblyManifold, getPrintableParts } from '../../cad/part-contract.js';
import { packMultiBedLayout } from '../../cad/bed-packer.js';

const INCH = 25.4;

/**
 * Computes derived layout metrics and practical fit / printability warnings.
 */
export function computeShieldLayout(params) {
  const m = computeShieldMetrics(params);
  const warnings = [];

  // Check clearances around the 4 grinder foot cutouts
  const halfSpanX = params.footSpacingX * 0.5;
  const halfSpanY = params.footSpacingY * 0.5;
  const footOuterMaxX = halfSpanX + m.footCollarOuterR;
  const footOuterMaxY = params.footOffsetY + halfSpanY + m.footCollarOuterR;
  const footOuterMinY = params.footOffsetY - halfSpanY - m.footCollarOuterR;

  const sideMargin = (m.hw - m.innerEnd) - footOuterMaxX;
  const backMargin = (m.hd - m.innerEnd) - footOuterMaxY;
  const frontMargin = (m.hd - (m.frontLipH > 0.25 ? m.frontLipT : 0)) + footOuterMinY;

  if (sideMargin < 10.0) {
    warnings.push(
      `Left/right foot cutouts sit within ${sideMargin.toFixed(1)} mm of the inner wall channel — widen Enclosure Width or narrow Foot Spacing.`
    );
  }
  if (backMargin < 10.0 || frontMargin < 10.0) {
    warnings.push(
      `Front/back foot cutouts are close to the floor edge (Front: ${frontMargin.toFixed(1)} mm, Back: ${backMargin.toFixed(1)} mm) — adjust Foot Pattern Offset or Depth.`
    );
  }
  if (!params.sealFootPockets && params.floorThickness + params.footDripRimHeight > 12.0) {
    warnings.push(
      `Floor (${params.floorThickness.toFixed(1)} mm) + Foot Drip Rim (${params.footDripRimHeight.toFixed(1)} mm) = ${(params.floorThickness + params.footDripRimHeight).toFixed(1)} mm — verify your Inland grinder rubber feet are taller than this so they still seat firmly on the tabletop.`
    );
  }
  if (params.sealFootPockets && params.footThreadBossHeight > 7.5) {
    warnings.push(
      `Center foot thread boss is ${params.footThreadBossHeight.toFixed(1)} mm above floor — verify your cone-shaped grinder feet have enough interior cavity height to clear it.`
    );
  }
  if (params.includeCenterCutout) {
    const minFootDist = Math.min(...m.footCenters.map(f => Math.hypot(f.x, f.y)));
    const centerToFootClearance = minFootDist - m.footCollarOuterR - m.centerCutoutLipOuterR;
    if (centerToFootClearance < 8.0) {
      warnings.push(
        `Center floor cutout lip sits within ${centerToFootClearance.toFixed(1)} mm of the grinder foot collars — reduce Center Cutout Ø slightly for a stronger floor web.`
      );
    }
    if (params.floorThickness + params.centerCutoutLipHeight > 12.0) {
      warnings.push(
        `Floor (${params.floorThickness.toFixed(1)} mm) + Center Cutout Lip (${params.centerCutoutLipHeight.toFixed(1)} mm) = ${(params.floorThickness + params.centerCutoutLipHeight).toFixed(1)} mm — verify your Inland grinder underside clears this raised center splash lip.`
      );
    }
  }
  if (params.cordHoleDia < 36.0) {
    warnings.push(
      `Power cord hole is Ø${params.cordHoleDia.toFixed(0)} mm — a standard 3-prong NEMA 5-15 plug typically needs Ø38–42 mm to pass through.`
    );
  }
  if (params.buildMode === 'single-piece' && (m.W > params.bedWidth || m.D > params.bedDepth || m.H > params.bedHeight)) {
    warnings.push(
      `Single-piece enclosure (${m.W.toFixed(0)}×${m.D.toFixed(0)}×${m.H.toFixed(0)} mm) exceeds your ${params.bedWidth}×${params.bedDepth}×${params.bedHeight} mm print bed — switch Build Mode to "Modular Interlocking Kit" or slice with OrcaSlicer's Cut tool.`
    );
  }

  return {
    ...m,
    sideMargin,
    backMargin,
    frontMargin,
    widthIn: m.W / INCH,
    depthIn: m.D / INCH,
    heightIn: m.H / INCH,
    footSpacingXIn: params.footSpacingX / INCH,
    footSpacingYIn: params.footSpacingY / INCH,
    footDiaIn: params.footDiameter / INCH,
    warnings
  };
}

/**
 * Creates a translucent 3D ghost of an Inland Stained Glass Grinder sitting inside
 * the splash shield (in CAD Z-up mm space):
 *   - 4 Rubber Feet (Ø2" = 50.8 mm, 12 mm tall) poking cleanly through the bottom cutouts
 *     to rest directly on the tabletop (Z = 0)!
 *   - Grinder Housing (~12" W × 10" D × 6.5" H) with work grid, diamond grinding bit,
 *     and right-side power switch indicator
 *   - Rear Power Cord routing cleanly out through the back-wall power cord hole!
 */
function createInlandGrinderOverlay(params, layout) {
  const objs = [];
  const footR = params.footDiameter * 0.5;
  const footBaseZ = params.sealFootPockets ? params.floorThickness : 0.0;
  const maxFloorLipH = Math.max(
    params.footDripRimHeight,
    params.includeCenterCutout ? params.centerCutoutLipHeight : 0
  );
  const footH = params.sealFootPockets
    ? Math.max(12.0, Math.max(params.footThreadBossHeight, maxFloorLipH) + 5.5)
    : Math.max(12.0, params.floorThickness + maxFloorLipH + 5.5);

  // 1. Four Rubber Feet sitting inside the locator rings (on sealed floor Z = tf, or tabletop Z = 0)
  const footMat = new THREE.MeshStandardMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.52,
    roughness: 0.6,
    metalness: 0.05,
    depthWrite: false
  });
  const footEdgeMat = new THREE.LineBasicMaterial({
    color: 0x6ee7b7,
    transparent: true,
    opacity: 0.85
  });

  for (const fc of layout.footCenters) {
    const cylGeo = new THREE.CylinderGeometry(footR * 0.72, footR, footH, 32);
    cylGeo.rotateX(Math.PI * 0.5); // align cylinder axis along CAD +Z (tapered cone foot!)
    const footMesh = new THREE.Mesh(cylGeo, footMat);
    footMesh.position.set(fc.x, fc.y, footBaseZ + footH * 0.5);
    objs.push(footMesh);

    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(cylGeo, 28), footEdgeMat);
    edges.position.copy(footMesh.position);
    objs.push(edges);
  }

  // 2. Inland Grinder Housing Body (approx 12" W × 10" D × 6.2" H = 305 × 254 × 158 mm)
  const bodyW = Math.min(layout.innerClearWidth - 14.0, Math.max(params.footSpacingX + params.footDiameter + 8.0, 295.0));
  const bodyD = Math.min(layout.innerClearDepth - 14.0, Math.max(params.footSpacingY + params.footDiameter + 8.0, 244.0));
  const bodyH = 152.0;
  const bodyCenterY = params.footOffsetY;
  const bodyCenterZ = footBaseZ + footH + bodyH * 0.5;

  const bodyGeo = new THREE.BoxGeometry(bodyW, bodyD, bodyH);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x2dd4bf,
    transparent: true,
    opacity: 0.14,
    roughness: 0.3,
    metalness: 0.1,
    depthWrite: false
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.position.set(0, bodyCenterY, bodyCenterZ);
  objs.push(bodyMesh);

  const bodyWire = new THREE.LineSegments(
    new THREE.EdgesGeometry(bodyGeo),
    new THREE.LineBasicMaterial({ color: 0x5eead4, transparent: true, opacity: 0.55 })
  );
  bodyWire.position.copy(bodyMesh.position);
  objs.push(bodyWire);

  // 3. Work Deck Grid Plane & Centered Diamond Grinding Bit (sticking up above work deck)
  const deckZ = footBaseZ + footH + bodyH;
  const bitGeo = new THREE.CylinderGeometry(11.0, 11.0, 26.0, 24);
  bitGeo.rotateX(Math.PI * 0.5);
  const bitMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    transparent: true,
    opacity: 0.55,
    roughness: 0.25,
    metalness: 0.6,
    depthWrite: false
  });
  const bitMesh = new THREE.Mesh(bitGeo, bitMat);
  bitMesh.position.set(0, bodyCenterY - 8.0, deckZ + 13.0);
  objs.push(bitMesh);

  // 4. Right-Side Power Switch Indicator
  const swGeo = new THREE.BoxGeometry(8.0, 22.0, 14.0);
  const swMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    transparent: true,
    opacity: 0.45,
    depthWrite: false
  });
  const swMesh = new THREE.Mesh(swGeo, swMat);
  swMesh.position.set(bodyW * 0.5 + 4.0, bodyCenterY - 25.0, footH + 45.0);
  objs.push(swMesh);

  // 5. Rear Power Cord Tube routing from grinder back straight through the back-wall cord hole!
  const grinderBackY = bodyCenterY + bodyD * 0.5;
  const wallBackY = params.buildMode === 'single-piece' ? layout.hd : layout.yBackOuter;
  const cordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(params.cordOffsetX * 0.65, grinderBackY - 4.0, Math.max(footH + 16.0, params.cordHeightZ)),
    new THREE.Vector3(params.cordOffsetX, (grinderBackY + wallBackY) * 0.5, params.cordHeightZ),
    new THREE.Vector3(params.cordOffsetX, wallBackY + 18.0, params.cordHeightZ),
    new THREE.Vector3(params.cordOffsetX, wallBackY + 62.0, Math.max(6.0, params.cordHeightZ - 26.0))
  ]);
  const cordGeo = new THREE.TubeGeometry(cordCurve, 28, Math.min(4.2, params.cordPassDia * 0.44), 12, false);
  const cordMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.72,
    roughness: 0.45,
    metalness: 0.1,
    depthWrite: false
  });
  objs.push(new THREE.Mesh(cordGeo, cordMat));

  return objs;
}

function buildShieldBomAndReadme(params, layout, parts, packedPlates, validation) {
  const printable = getPrintableParts(parts);
  // Estimate PETG mass (~1.27 g/cm³ at ~45% effective solidity with 3–4 walls + 20% gyroid infill)
  const estFilamentGrams = Math.max(1, Math.round(validation.totalVolumeCm3 * 1.27 * 0.52));

  const lines = [
    '====================================================================',
    '  INLAND STAINED GLASS GRINDER SPLASH SHIELD — 3D PRINT PACKAGE',
    '====================================================================',
    '',
    'ENCLOSURE DIMENSIONS (OPEN TOP — NO TOP COVER, OPEN FRONT):',
    `  Outer Width (X):           ${layout.W.toFixed(1)} mm  (${layout.widthIn.toFixed(2)}")`,
    `  Outer Depth (Y):           ${layout.D.toFixed(1)} mm  (${layout.depthIn.toFixed(2)}")`,
    `  Outer Height (Z):          ${layout.H.toFixed(1)} mm  (${layout.heightIn.toFixed(2)}")`,
    `  Build Mode:                ${params.buildMode}`,
    `  Wall / Floor Thickness:    ${params.wallThickness.toFixed(2)} mm / ${params.floorThickness.toFixed(1)} mm`,
    `  Pane / Dovetail Fit Clr:   ${params.bracePanelClearance.toFixed(2)} mm/side pane slot • ${params.fitClearance.toFixed(2)} mm dovetail/peg`,
    `  Front Spill Lip Height:    ${params.frontDripLipHeight.toFixed(1)} mm`,
    `  Front-Top 45° Side Cut:    ${params.frontTopChamfer > 0.5 ? `${params.frontTopChamfer.toFixed(0)} mm 45° ergonomic chamfer` : 'Square 90° corners'}`,
    `  Corner Rigidity Bracing:   ${params.includeCornerBraces ? `Enabled (${params.cornerBraceArmLength.toFixed(0)} mm top arms, ${params.cornerGussetSize.toFixed(0)} mm gussets, ${params.cornerPostArm.toFixed(0)} mm corner posts, ${params.cornerTowerHeight.toFixed(0)} mm base towers)` : 'Standard channels'}`,
    `  Lower-Wall Drip Flashing:  ${params.includeWallDripLip ? 'Enabled (6× separate slide-in 45° dovetail drip rails slide into open-ended lower-wall grooves & hook over floor track — all 12 walls print flat inner-face-down on smooth Engineering Plate!)' : 'Disabled'}`,
    '',
    'BOTTOM FLOOR FOOT POCKETS & MATERIAL-SAVING CENTER CUTOUT:',
    `  Foot Pattern Spacing:      ${params.footSpacingX.toFixed(1)} mm (${layout.footSpacingXIn.toFixed(2)}") × ${params.footSpacingY.toFixed(1)} mm (${layout.footSpacingYIn.toFixed(2)}")`,
    `  Foot Locator Rings:        4× Ø${layout.footHoleDia.toFixed(1)} mm ID, ${params.footDripRimHeight.toFixed(1)} mm tall`,
    `  Floor Under Feet:          ${params.sealFootPockets ? `SEALED + 4× M${params.footThreadDia.toFixed(0)}×${params.footThreadPitch.toFixed(1)} internal threads (T${Math.round(params.footThreadClearance * 100)} = ${params.footThreadClearance.toFixed(2)} mm clr, +${params.footThreadBossHeight.toFixed(1)} mm boss)` : 'Open through-holes'}`,
    `  Separate Thread-In Feet:   ${params.sealFootPockets && params.includeThreadedFeet ? `4× Ø${params.footPadDia.toFixed(0)} mm (R${(params.footPadDia * 0.5).toFixed(1)} mm) × ${params.footPadHeight.toFixed(1)} mm thick (${params.footPadPattern} tread — print separately in TPU 95A or PETG!)` : 'Disabled'}`,
    `  Center Material Cutout:    ${params.includeCenterCutout ? `Ø${params.centerCutoutDia.toFixed(0)} mm with ${params.centerCutoutLipHeight.toFixed(1)} mm raised splash lip` : 'Disabled (solid center floor)'}`,
    '',
    'REAR POWER CORD PASS-THROUGH:',
    `  Back Wall Hole Diameter:   Ø${params.cordHoleDia.toFixed(1)} mm (fits 3-prong NEMA 5-15 plug)`,
    `  Hole Position (X / Z):     X = ${params.cordOffsetX.toFixed(1)} mm, Z = ${params.cordHeightZ.toFixed(1)} mm above tabletop`,
    `  2-Piece Splash Grommet:    ${params.includeCordGrommet ? `Included (closes around Ø${params.cordPassDia.toFixed(1)} mm cord)` : 'Disabled'}`,
    '',
    'PRINTING & WATERPROOFING RECOMMENDATIONS:',
    '  * Material:                PETG or ASA recommended (waterproof, resists glass-grit slurry & wiping)',
    '  * Supports:                NONE — all modular panels, floor tiles, posts & rails print flat with ZERO supports!',
    '  * Layer Height:            0.20 mm (or 0.24 mm for faster wall panel prints)',
    '  * Wall Loops:              3–4 perimeters (ensures watertight vertical walls & sturdy dovetails)',
    '  * Infill:                  15–20% Gyroid',
    '  * Calibration:             Print the ~8-min Fit Gauge first to verify your printer dovetail & channel clearance.',
    '  * Seam Sealing Tip:        Run a thin bead of clear 100% silicone caulk in the floor channels and panel seams',
    '                             if you want a permanently watertight basin, or leave dry-fit to disassemble & rinse flat!',
    `  * Watertight Check:        ${validation.allWatertight ? '100% WATERTIGHT MANIFOLD' : 'CHECK MANIFOLD'} (~${estFilamentGrams} g PETG total)`,
    `  * Print Bed Layout:        ${params.bedWidth} × ${params.bedDepth} × ${params.bedHeight} mm (${packedPlates.plateCount} plate${packedPlates.plateCount === 1 ? '' : 's'})`,
    '',
    '3D-PRINTED PARTS LIST:',
    ...printable.map((p, idx) =>
      `  ${String(idx + 1).padStart(2, '0')}. [${p.qty}x] ${p.filename.padEnd(32)} (${p.bounds.sizeX.toFixed(1)} × ${p.bounds.sizeY.toFixed(1)} × ${p.bounds.sizeZ.toFixed(1)} mm) — ${p.name}`
    ),
    ''
  ];

  return {
    hardwareBom: [
      {
        item: 'Clear 100% Silicone Caulk (Optional)',
        qty: '1 tube',
        spec: 'Optional bead inside floor U-channels & wall seams for permanent waterproofing'
      }
    ],
    estFilamentGrams,
    readmeText: lines.join('\n')
  };
}

export function buildGrinderSplashShieldAssembly(rawParams = {}) {
  const params = validateParams(rawParams);
  const layout = computeShieldLayout(params);

  const parts = buildGrinderSplashShieldParts(params, layout);
  const gauge = buildShieldFitGauge(params);
  const validation = validateAssemblyManifold(parts);
  const packedPlates = packMultiBedLayout(parts, {
    bedWidth: params.bedWidth,
    bedDepth: params.bedDepth,
    bedHeight: params.bedHeight,
    gap: 6.0
  });
  const packedBed = packedPlates.plates[0] || null;

  const { hardwareBom, estFilamentGrams, readmeText } = buildShieldBomAndReadme(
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
    createExtraOverlays: () => createInlandGrinderOverlay(params, layout)
  };
}
