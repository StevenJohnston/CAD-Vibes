/**
 * Master Parametric Stained Glass Corner Stand Assembly Composer & Physics Overlay.
 */

import * as THREE from 'three';
import { validateParams } from './params.js';
import {
  computeStandProfileData,
  buildCornerStandParts
} from './parts/corner-stand.js';
import { buildSlotFitGauge } from './parts/slot-gauge.js';
import { validateAssemblyManifold, getPrintableParts } from '../../cad/part-contract.js';
import { packMultiBedLayout } from '../../cad/bed-packer.js';

/**
 * Computes derived layout metrics and practical engineering warnings.
 */
export function computeStandLayout(params) {
  const profile = computeStandProfileData(params);
  const warnings = [];

  if (params.connectionMode === 'connected-1pc' && profile.totalSpanWidth > Math.max(params.bedWidth, params.bedDepth) - 6) {
    warnings.push(
      `Connected 1-piece span (${profile.totalSpanWidth.toFixed(0)} mm) exceeds your print bed (${params.bedWidth}×${params.bedDepth} mm) — switch Connection Mode to "3-Piece Modular" or "2-Piece Independent".`
    );
  }
  if (params.bezelOverlap > params.standWidth - params.sideWallThickness - 6) {
    warnings.push(
      `Bezel overlap (${params.bezelOverlap.toFixed(1)} mm) is close to stand width (${params.standWidth.toFixed(1)} mm) — consider widening the corner stand.`
    );
  }
  if (params.glassHeight > 320 && params.standHeight < params.glassHeight * 0.18) {
    warnings.push(
      `Tall glass panel (${params.glassHeight.toFixed(0)} mm) with a short corner height (${params.standHeight.toFixed(0)} mm) — raising Corner Stand Height to ~${Math.round(params.glassHeight * 0.22)} mm improves side-grip leverage.`
    );
  }
  if (profile.actualBackTipAngleDeg < 8.0) {
    warnings.push(
      `Rear tip-over safety angle is only ${profile.actualBackTipAngleDeg.toFixed(1)}° — increase Stability Margin or Extra Back Depth to prevent accidental tip-back.`
    );
  }
  if (params.slotClearance < 0.25) {
    warnings.push(
      `Slot clearance is ${params.slotClearance.toFixed(2)} mm — 0.40–0.60 mm is recommended for smooth slide-in fit over uneven solder beads.`
    );
  }

  return {
    ...profile,
    warnings
  };
}

/**
 * Creates a translucent stained-glass preview panel + Center of Mass (CoM) plumb-line
 * in CAD Z-up mm space so the user can visually verify light transmission, bezel overlap,
 * and tipping stability margin in real time.
 */
function createStainedGlassOverlay(params, layout) {
  const objs = [];
  const W = params.glassWidth;
  const H = params.glassHeight;
  const T = params.glassThickness;
  const theta = layout.theta;

  // Group positioned at the bottom-center of the glass panel, tilted backward by theta around X
  // Note: In CAD Z-up, Rx(-theta) rotates +Z (0, 0, 1) -> (0, +sin(theta), +cos(theta)) (leaning toward +Y!)
  const glassGroup = new THREE.Group();
  glassGroup.position.set(0, 0, layout.glassBottomZ);
  glassGroup.rotation.x = -theta;

  // 1. Subtle 3×3 stained glass mosaic panes (translucent so light-path visibility is obvious)
  const paneColors = [
    0x38bdf8, 0x34d399, 0xfbbf24,
    0xa78bfa, 0xf472b6, 0x2dd4bf,
    0x60a5fa, 0xfb923c, 0x4ade80
  ];
  const cols = 3;
  const rows = 3;
  const leadW = Math.min(3.5, Math.max(1.5, W * 0.012));
  const cellW = (W - leadW * (cols + 1)) / cols;
  const cellH = (H - leadW * (rows + 1)) / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const geo = new THREE.BoxGeometry(cellW, Math.max(1.0, T * 0.88), cellH);
      const mat = new THREE.MeshStandardMaterial({
        color: paneColors[(r * cols + c) % paneColors.length],
        transparent: true,
        opacity: 0.28,
        roughness: 0.15,
        metalness: 0.08,
        depthWrite: false
      });
      const pane = new THREE.Mesh(geo, mat);
      const cx = -W * 0.5 + leadW + cellW * 0.5 + c * (cellW + leadW);
      const cz = leadW + cellH * 0.5 + r * (cellH + leadW);
      pane.position.set(cx, 0, cz);
      glassGroup.add(pane);
    }
  }

  // 2. Crisp wireframe border showing the exact outer perimeter of the glass panel
  const frameGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(W, T, H));
  const frameMat = new THREE.LineBasicMaterial({
    color: 0xe2e8f0,
    transparent: true,
    opacity: 0.65
  });
  const frameLines = new THREE.LineSegments(frameGeo, frameMat);
  frameLines.position.set(0, 0, H * 0.5);
  glassGroup.add(frameLines);

  objs.push(glassGroup);

  // 3. Center of Mass (CoM) marker & vertical plumb-line to the table (Z = 0)
  const comColor = layout.actualBackTipAngleDeg >= 8.0 ? 0x34d399 : 0xfb7185;
  const comDotGeo = new THREE.SphereGeometry(3.2, 16, 12);
  const comDotMat = new THREE.MeshBasicMaterial({ color: comColor });
  const comDot = new THREE.Mesh(comDotGeo, comDotMat);
  comDot.position.set(0, layout.comY, layout.comZ);
  objs.push(comDot);

  // Vertical plumb-line from CoM straight down to table (0, comY, 0)
  const plumbGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, layout.comY, layout.comZ),
    new THREE.Vector3(0, layout.comY, 0.2)
  ]);
  const plumbMat = new THREE.LineBasicMaterial({
    color: comColor,
    transparent: true,
    opacity: 0.85
  });
  objs.push(new THREE.Line(plumbGeo, plumbMat));

  // Table-level stability footprint bar from front foot tip (-frontFootDepth) to back foot tip (+backFootDepth)
  const footSpanGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, -layout.frontFootDepth, 0.3),
    new THREE.Vector3(0, layout.backFootDepth, 0.3)
  ]);
  const footSpanMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.75
  });
  objs.push(new THREE.Line(footSpanGeo, footSpanMat));

  // Small disc at the table CoM projection point
  const projDotGeo = new THREE.CylinderGeometry(2.8, 2.8, 0.6, 20);
  projDotGeo.rotateX(Math.PI * 0.5); // align cylinder axis along CAD Z
  const projDot = new THREE.Mesh(projDotGeo, comDotMat);
  projDot.position.set(0, layout.comY, 0.3);
  objs.push(projDot);

  return objs;
}

function buildStandBomAndReadme(params, layout, parts, packedPlates, validation) {
  const printable = getPrintableParts(parts);
  const estFilamentGrams = Math.max(1, Math.round(validation.totalVolumeCm3 * 1.24 * 0.45));

  const lines = [
    '====================================================================',
    '  STAINED GLASS 2-PIECE CORNER STAND — 3D PRINT PACKAGE (mm, Z-up)',
    '====================================================================',
    '',
    'STAINED GLASS & SLOT CONFIGURATION:',
    `  Glass Height (drives depth):  ${params.glassHeight.toFixed(1)} mm`,
    `  Glass Thickness + Clearance:  ${params.glassThickness.toFixed(2)} + ${params.slotClearance.toFixed(2)} = ${layout.slotWidth.toFixed(2)} mm slot`,
    `  Display Tilt Angle:           ${params.tiltAngleDeg.toFixed(1)}° backward lean`,
    `  Bezel / Face Overlap:         ${params.bezelOverlap.toFixed(1)} mm`,
    '',
    'CORNER STAND DIMENSIONS:',
    `  Connection Mode:              ${params.connectionMode} (Rear bridge depth: ${layout.effectiveBridgeDepth.toFixed(1)} mm, ZERO bottom bezel)`,
    `  Total Span / Open Middle:     ${layout.totalSpanWidth.toFixed(1)} mm span (${layout.innerOpenSpan.toFixed(1)} mm clear bottom opening)`,
    `  Corner Width × Height:        ${params.standWidth.toFixed(1)} × ${params.standHeight.toFixed(1)} mm`,
    `  Auto-Computed Foot Depth:     ${layout.totalDepth.toFixed(1)} mm total (${layout.frontFootDepth.toFixed(1)} mm front + ${layout.backFootDepth.toFixed(1)} mm back)`,
    `  Glass Center of Mass (CoM):   Y = +${layout.comY.toFixed(1)} mm back, Z = ${layout.comZ.toFixed(1)} mm high`,
    `  Tip-Over Safety Angles:       ${layout.actualBackTipAngleDeg.toFixed(1)}° back / ${layout.actualFrontTipAngleDeg.toFixed(1)}° front`,
    `  Watertight Check:             ${validation.allWatertight ? '100% WATERTIGHT MANIFOLD' : 'CHECK MANIFOLD'} (~${estFilamentGrams} g PLA/PETG for pair)`,
    `  Print Bed Fit:                ${params.bedWidth} × ${params.bedDepth} × ${params.bedHeight} mm (${packedPlates.plateCount} plate)`,
    '',
    'RECOMMENDED PRINT SETTINGS:',
    '  * Material:                   PLA, PLA+, or PETG (matte black or clear PETG looks great!)',
    '  * Orientation:                Flat on the outer side face (Z = 0) — ZERO SUPPORTS!',
    '  * Layer Height:               0.20 mm',
    '  * Wall Loops:                 3–4 perimeters (continuous loops wrap the slot & rear foot)',
    '  * Infill:                     20–25% Gyroid (higher infill adds helpful base weight)',
    '  * Tip:                        Print the 5-minute Slot-Fit Gauge first to verify your solder/came fit.',
    '',
    '3D-PRINTED PARTS LIST:',
    ...printable.map((p, idx) =>
      `  ${String(idx + 1).padStart(2, '0')}. [${p.qty}x] ${p.filename.padEnd(28)} (${p.bounds.sizeX.toFixed(1)} × ${p.bounds.sizeY.toFixed(1)} × ${p.bounds.sizeZ.toFixed(1)} mm) — ${p.name}`
    ),
    ''
  ];

  return {
    hardwareBom: [],
    estFilamentGrams,
    readmeText: lines.join('\n')
  };
}

export function buildStainedGlassStandAssembly(rawParams = {}) {
  const params = validateParams(rawParams);
  const layout = computeStandLayout(params);

  const parts = buildCornerStandParts(params, layout);
  const gauge = buildSlotFitGauge(params);
  const validation = validateAssemblyManifold(parts);
  const packedPlates = packMultiBedLayout(parts, {
    bedWidth: params.bedWidth,
    bedDepth: params.bedDepth,
    bedHeight: params.bedHeight,
    gap: 8.0
  });
  const packedBed = packedPlates.plates[0] || null;

  const { hardwareBom, estFilamentGrams, readmeText } = buildStandBomAndReadme(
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
    createExtraOverlays: () => createStainedGlassOverlay(params, layout)
  };
}
