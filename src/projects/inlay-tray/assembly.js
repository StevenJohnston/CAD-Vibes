/**
 * Master Parametric Inlay Tray Layout Solver, Host Cavity Overlay & Assembly Composer.
 */

import * as THREE from 'three';
import { validateParams } from './params.js';
import {
  buildInlayTrayPart,
  buildHostCavitySurfaceData
} from './parts/inlay-tray.js';
import { buildPebbleSampleGauge } from './parts/pebble-gauge.js';
import { validateAssemblyManifold, getPrintableParts } from '../../cad/part-contract.js';
import { packMultiBedLayout } from '../../cad/bed-packer.js';

const DEG2RAD = Math.PI / 180;

/**
 * Computes derived dimensions, clearances, and geometry warnings for the inlay tray.
 */
export function computeInlayTrayLayout(params) {
  const alpha = params.wallDraftDeg * DEG2RAD;
  const tanA = Math.tan(alpha);
  const cosA = Math.cos(alpha);

  const draftDeltaPerSide = params.hostHeight * tanA;
  const hostFloorWidth = params.hostRimWidth - 2 * draftDeltaPerSide;
  const hostFloorDepth = params.hostRimDepth - 2 * draftDeltaPerSide;

  const clearanceHoriz = params.fitClearance / cosA;
  const wallHoriz = params.wallThickness / cosA;

  // Inlay tray outer dimensions at its own rim (z = trayHeight) and floor (z = 0)
  const rimDraftShift = (params.hostHeight - params.trayHeight) * tanA;
  const inlayRimWidth = params.hostRimWidth - 2 * (rimDraftShift + clearanceHoriz);
  const inlayRimDepth = params.hostRimDepth - 2 * (rimDraftShift + clearanceHoriz);

  const inlayFloorWidth = hostFloorWidth - 2 * clearanceHoriz;
  const inlayFloorDepth = hostFloorDepth - 2 * clearanceHoriz;

  // Usable interior dimensions at rim and floor
  const innerRimWidth = inlayRimWidth - 2 * wallHoriz;
  const innerRimDepth = inlayRimDepth - 2 * wallHoriz;
  const innerUsableHeight = Math.max(0, params.trayHeight - params.floorThickness);

  // Check for geometry warnings
  const warnings = [];
  if (params.wallCornerRadius < clearanceHoriz + 0.5) {
    warnings.push(
      `Outer Wall Corner Radius (${params.wallCornerRadius.toFixed(1)} mm) is close to Fit Clearance (${params.fitClearance.toFixed(2)} mm) — corner radius was clamped cleanly.`
    );
  }
  if (params.fitClearance < 0.2) {
    warnings.push(
      `Fit Clearance is ${params.fitClearance.toFixed(2)} mm/side — 0.40–0.60 mm is recommended for an easy drop-in fit on most FDM printers.`
    );
  }

  return {
    draftDeltaPerSide,
    hostFloorWidth,
    hostFloorDepth,
    inlayRimWidth,
    inlayRimDepth,
    inlayFloorWidth,
    inlayFloorDepth,
    innerRimWidth,
    innerRimDepth,
    innerUsableHeight,
    warnings
  };
}

/**
 * Creates a translucent 3D ghost mesh + rim/floor edge loops representing the
 * exact inner cavity of the existing host tray (in CAD Z-up mm space).
 */
function createHostTrayOverlay(params) {
  const objs = [];
  const rings = buildHostCavitySurfaceData(params);
  if (!rings || rings.length < 2) return objs;

  const nVerts = rings[0].pts.length;
  const positions = [];
  const indices = [];

  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    for (let i = 0; i < nVerts; i++) {
      positions.push(ring.pts[i].x, ring.pts[i].y, ring.z);
    }
  }

  for (let r = 0; r < rings.length - 1; r++) {
    const rowA = r * nVerts;
    const rowB = (r + 1) * nVerts;
    for (let i = 0; i < nVerts; i++) {
      const j = (i + 1) % nVerts;
      indices.push(rowA + i, rowA + j, rowB + j);
      indices.push(rowA + i, rowB + j, rowB + i);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.16,
    roughness: 0.5,
    metalness: 0.1,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  objs.push(new THREE.Mesh(geo, mat));

  // Add crisp wireframe outlines at the host rim and floor for easy clearance inspection
  const makeLoopLine = (ring, color, opacity) => {
    const pts = ring.pts.map(p => new THREE.Vector3(p.x, p.y, ring.z));
    pts.push(pts[0].clone());
    const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
    const lineMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
    return new THREE.Line(lineGeo, lineMat);
  };

  objs.push(makeLoopLine(rings[rings.length - 1], 0x38bdf8, 0.85));
  objs.push(makeLoopLine(rings[0], 0x7dd3fc, 0.55));

  return objs;
}

function buildInlayTrayBomAndReadme(params, layout, parts, packedPlates, validation) {
  const printable = getPrintableParts(parts);
  const estFilamentGrams = Math.max(1, Math.round(validation.totalVolumeCm3 * 1.24 * 0.42));

  const lines = [
    '====================================================================',
    '  PARAMETRIC TAPERED INLAY TRAY — 3D PRINT PACKAGE (mm, Z-up)',
    '====================================================================',
    '',
    'HOST TRAY INNER DIMENSIONS (MEASURED):',
    `  Rim Width × Depth:        ${params.hostRimWidth.toFixed(1)} × ${params.hostRimDepth.toFixed(1)} mm`,
    `  Floor Width × Depth:      ${layout.hostFloorWidth.toFixed(1)} × ${layout.hostFloorDepth.toFixed(1)} mm`,
    `  Inner Height & Draft:     ${params.hostHeight.toFixed(1)} mm @ ${params.wallDraftDeg.toFixed(1)}° outward (${(90 + params.wallDraftDeg).toFixed(1)}° from floor)`,
    `  Back Protrusion:          ${params.protrusionWidth.toFixed(1)} mm wide × ${params.protrusionDepth.toFixed(1)} mm deep (${params.protrusionMatchesDraft ? 'tapered' : 'vertical'})`,
    `  Radii (Wall/Floor/P-W/P): ${params.wallCornerRadius.toFixed(1)} / ${params.floorRadius.toFixed(1)} / ${params.protrusionWallRadius.toFixed(1)} / ${params.protrusionTipRadius.toFixed(1)} mm`,
    '',
    'INLAY TRAY DIMENSIONS:',
    `  Outer Rim Width × Depth:  ${layout.inlayRimWidth.toFixed(1)} × ${layout.inlayRimDepth.toFixed(1)} mm`,
    `  Outer Height:             ${params.trayHeight.toFixed(1)} mm (Usable depth: ${layout.innerUsableHeight.toFixed(1)} mm)`,
    `  Fit Clearance:            ${params.fitClearance.toFixed(2)} mm per side`,
    `  Wall / Floor Thickness:   ${params.wallThickness.toFixed(1)} / ${params.floorThickness.toFixed(1)} mm`,
    `  Inner Floor Texture:      ${params.enablePebbleFloor ? `Organic Pebbles (~${params.pebbleSize.toFixed(1)} mm dia, ${params.pebbleDepth.toFixed(2)} mm depth)` : 'Smooth Flat'}`,
    `  Watertight Check:         ${validation.allWatertight ? '100% WATERTIGHT MANIFOLD' : 'CHECK MANIFOLD'} (~${estFilamentGrams} g PLA/PETG)`,
    `  Print Bed Fit:            ${params.bedWidth} × ${params.bedDepth} × ${params.bedHeight} mm (${packedPlates.plateCount} plate)`,
    '',
    'RECOMMENDED PRINT SETTINGS:',
    '  * Material:               PLA, PLA+, or PETG',
    '  * Layer Height:           0.20 mm (0.16 mm for extra-smooth bottom floor fillets)',
    '  * Wall Loops:             3 perimeters',
    '  * Infill:                 15–20% Gyroid',
    '  * Supports:               NONE — prints flat on the bottom floor (Z = 0)!',
    '',
    '3D-PRINTED PARTS LIST:',
    ...printable.map((p, idx) =>
      `  ${String(idx + 1).padStart(2, '0')}. [${p.qty}x] ${p.filename.padEnd(24)} (${p.bounds.sizeX.toFixed(1)} × ${p.bounds.sizeY.toFixed(1)} × ${p.bounds.sizeZ.toFixed(1)} mm) — ${p.name}`
    ),
    ''
  ];

  return {
    hardwareBom: [],
    estFilamentGrams,
    readmeText: lines.join('\n')
  };
}

export function buildInlayTrayAssembly(rawParams = {}) {
  const params = validateParams(rawParams);
  const layout = computeInlayTrayLayout(params);

  const trayRes = buildInlayTrayPart(params, layout);
  layout.innerFloorAreaCm2 = trayRes.innerFloorAreaMm2 / 100;
  layout.innerRimAreaCm2 = trayRes.innerRimAreaMm2 / 100;

  const parts = [trayRes.part];
  const gauge = buildPebbleSampleGauge(params);
  const validation = validateAssemblyManifold(parts);
  const packedPlates = packMultiBedLayout(parts, {
    bedWidth: params.bedWidth,
    bedDepth: params.bedDepth,
    bedHeight: params.bedHeight,
    gap: 6.0
  });
  const packedBed = packedPlates.plates[0] || null;

  const { hardwareBom, estFilamentGrams, readmeText } = buildInlayTrayBomAndReadme(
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
    createExtraOverlays: () => createHostTrayOverlay(params)
  };
}
