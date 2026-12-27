/**
 * Wall Light Fixture — layout solver, README and assembly composer.
 */

import { validateParams } from './params.js';
import {
  buildThreadedBodyAndPole,
  buildThreadedWallTube,
  buildThreadedBulb,
  buildSinglePieceFixture,
  buildWallPlate,
  buildScrews
} from './parts/fixture-parts.js';
import { createPart, validateAssemblyManifold, getPrintableParts } from '../../cad/part-contract.js';
import { packMultiBedLayout } from '../../cad/bed-packer.js';

const COLORS = {
  body: 0x9ca3af,
  tube: 0x6b7280,
  bulb: 0xfff1c1,
  screws: 0x27272a,
  wall: 0xe7e5e4
};

const BODY_SEGMENTS = 96;
const TUBE_COL = BODY_SEGMENTS / 2; // 180 deg (-X wall side)

export function computeFixtureLayout(params) {
  const isSingle = params.buildMode === 'single-stl';
  const bodyR = params.bodyDiameter * 0.5;
  const bodyH = params.bodyHeight;
  const dTh = (Math.PI * 2) / BODY_SEGMENTS;
  const clearance = params.threadClearance;

  const screwR = params.screwHoleDiameter * 0.5;
  const screwZ = params.screwHeight;
  const screwHalfAng = Math.asin(Math.min(0.92, screwR / bodyR));
  const screwPatchHalfCols = Math.max(2, Math.ceil((screwHalfAng + dTh * 1.15) / dTh));
  const screwPatchHalfH = Math.min(screwR + 1.2, screwZ - 0.25, bodyH - screwZ - 0.25);

  const tubeR = params.tubeDiameter * 0.5;
  const tubeZ = params.tubeHeight;
  const tubePilotClear = 0.20;
  const tubePilotR = Math.min(bodyR - 1.0, tubeR + tubePilotClear);
  const tubeOpenR = isSingle ? tubeR : tubePilotR;
  const tubeHalfAng = Math.asin(Math.min(0.92, tubeOpenR / bodyR));
  const tubePatchHalfCols = Math.max(3, Math.ceil((tubeHalfAng + dTh * 1.15) / dTh));
  const tubePatchHalfH = Math.min(tubeOpenR + 1.4, tubeZ - 0.25, bodyH - tubeZ - 0.25);

  // Bottom bulb socket & thread sizing
  const bulbR = params.bulbDiameter * 0.5;
  const bulbSeatR = Math.min(bulbR, bodyR - 1.8);
  const bulbSocketEntryR = Math.min(bodyR - 1.4, bulbSeatR + 0.25);
  const bulbThreadMajorR = Math.max(
    1.5,
    Math.min(bulbSeatR - 1.3, bulbSeatR * 0.78, bodyR - params.screwDepth - 2.0, 6.5)
  );
  const bulbPitch = Math.min(params.threadPitch, bulbThreadMajorR * 0.55);
  const bulbThreadDepth = bulbPitch * 0.35;
  const bulbThreadMinorR = Math.max(0.9, bulbThreadMajorR - bulbThreadDepth);
  const bulbNutMajorR = bulbThreadMajorR + clearance;
  const bulbNutMinorR = Math.max(1.0, bulbThreadMinorR + clearance);
  const bulbSeatChamferH = Math.max(0.35, bulbSocketEntryR - bulbNutMajorR);
  const bulbFlareH = Math.max(0.4, bulbSeatR - bulbThreadMinorR);
  const bulbSocketThreadTopZ = Math.min(
    bodyH - bulbNutMajorR - 1.8,
    Math.max(bulbSeatChamferH + 5.0, 12.5)
  );
  const bulbSocketRoofApexZ = bulbSocketThreadTopZ + bulbNutMajorR;
  const bulbStudLen = Math.max(4.0, bulbSocketThreadTopZ - bulbFlareH - 0.8);

  // Side wall tube counterbore & thread sizing
  const sRimMin = Math.sqrt(Math.max(1.0, bodyR * bodyR - tubePilotR * tubePilotR));
  const tubePilotDepth = Math.min(1.2, Math.max(0.5, sRimMin * 0.15));
  const tubeCbFloorS = sRimMin - tubePilotDepth;
  const tubeThreadMajorR = Math.max(
    1.8,
    Math.min(tubeR - clearance - 0.9, tubeR * 0.77, 5.5)
  );
  const tubePitch = Math.min(params.threadPitch, tubeThreadMajorR * 0.55);
  const tubeThreadDepth = tubePitch * 0.35;
  const tubeThreadMinorR = Math.max(1.0, tubeThreadMajorR - tubeThreadDepth);
  const tubeNutMajorR = tubeThreadMajorR + clearance;
  const tubeNutMinorR = Math.max(1.1, tubeThreadMinorR + clearance);
  const tubeEntryChamfer = Math.min(0.55, Math.max(0.25, (tubePilotR - tubeNutMajorR) * 0.45));
  const tubeThreadEntryR = Math.min(tubePilotR - 0.35, tubeNutMajorR + tubeEntryChamfer);

  let maxTubeDepth = tubeCbFloorS + bodyR - 3.0;
  if (!isSingle && tubeZ - tubeNutMajorR < bulbSocketRoofApexZ + 1.0) {
    maxTubeDepth = Math.min(maxTubeDepth, Math.max(4.5, tubeCbFloorS - (bulbNutMajorR + 1.2)));
  }
  const tubeSocketDepth = Math.max(4.5, Math.min(12.0, maxTubeDepth));
  const tubeStudLen = Math.max(3.6, tubeSocketDepth - 1.2);
  const tubeShaftLen = (bodyR + params.tubeLength) - tubeCbFloorS;

  // Tube points toward the wall at 180°; screws start at 0° and are evenly spaced
  const screwCols = [];
  const activeScrewCols = [];
  const screwAnglesDeg = [];
  const warnings = [];

  for (let i = 0; i < params.screwCount; i++) {
    const col = Math.round((i * BODY_SEGMENTS) / params.screwCount) % BODY_SEGMENTS;
    screwCols.push(col);
    screwAnglesDeg.push((col * 360) / BODY_SEGMENTS);

    const colDist = Math.min(
      Math.abs(col - TUBE_COL),
      BODY_SEGMENTS - Math.abs(col - TUBE_COL)
    );
    const colsOverlap = colDist <= screwPatchHalfCols + tubePatchHalfCols;
    const zOverlap =
      (screwZ - screwPatchHalfH) < (tubeZ + tubePatchHalfH) + 0.1 &&
      (screwZ + screwPatchHalfH) > (tubeZ - tubePatchHalfH) - 0.1;

    if (colsOverlap && zOverlap) {
      warnings.push(`Screw hole at ${(col * 360 / BODY_SEGMENTS).toFixed(0)}° overlaps the wall tube — skipped. Change screw count or heights.`);
    } else {
      activeScrewCols.push(col);
    }
  }

  const wallX = -(bodyR + params.tubeLength);
  const poleR = params.poleDiameter * 0.5;
  const poleH = params.poleHeight;
  const poleTopZ = bodyH + poleH;
  const bulbTipZ = -params.bulbLength;

  if (!isSingle) {
    if (bodyR - params.screwDepth < bulbNutMajorR + 1.0 && screwZ - screwR < bulbSocketRoofApexZ) {
      warnings.push('M3 screw holes are very close to the internal bulb thread — reduce Hole Depth slightly.');
    }
    if (tubeSocketDepth < tubePitch * 2.0) {
      warnings.push('Wall tube thread engagement is shallow — raise Tube Height or Body Ø.');
    }
  }
  if (bulbR > bodyR) {
    warnings.push('Bulb is wider than the body.');
  }

  return {
    isSingle,
    bodySegments: BODY_SEGMENTS,
    bodyR, bodyH,
    screwR, screwZ, screwDepth: params.screwDepth, screwProtrusion: params.screwProtrusion,
    screwPatchHalfCols, screwPatchHalfH, screwCols, activeScrewCols, screwAnglesDeg,
    tubeCol: TUBE_COL, tubeR, tubeZ, tubeLength: params.tubeLength, wallX,
    tubePilotR, tubeOpenR, tubePatchHalfCols, tubePatchHalfH,
    tubeCbFloorS, tubeThreadMajorR, tubeThreadMinorR, tubePitch,
    tubeNutMajorR, tubeNutMinorR, tubeEntryChamfer, tubeThreadEntryR,
    tubeSocketDepth, tubeStudLen, tubeShaftLen,
    poleR, poleH, poleTopZ,
    bulbR, bulbLength: params.bulbLength, bulbTipZ,
    bulbSeatR, bulbSocketEntryR, bulbThreadMajorR, bulbThreadMinorR, bulbPitch,
    bulbNutMajorR, bulbNutMinorR, bulbSeatChamferH, bulbFlareH,
    bulbSocketThreadTopZ, bulbSocketRoofApexZ, bulbStudLen,
    singlePrintMaxR: Math.max(bodyR, bulbR),
    wallPlateSize: Math.max(120, (poleTopZ - bulbTipZ) * 1.3),
    warnings
  };
}

function buildReadme(params, L, parts) {
  const printable = getPrintableParts(parts);
  const lines = [
    '========================================================================',
    '  WALL LIGHT FIXTURE (BARE, NO GLASS) — SHADE TEST-FIT MODEL',
    '========================================================================',
    '',
    `BUILD MODE: ${L.isSingle ? 'Single-Piece STL (All-in-One, Lay-Flat)' : 'Screw-Together (3 Parts, Support-Free FDM Threads)'}`,
    'COORDINATES: Z-up mm, origin = centre of the body bottom face, wall on -X.',
    '',
    'DIMENSIONS:',
    `  Body:         Ø${params.bodyDiameter.toFixed(1)} x ${params.bodyHeight.toFixed(1)} mm (vertical)`,
    `  Wall tube:    Ø${params.tubeDiameter.toFixed(1)} mm, centre ${params.tubeHeight.toFixed(1)} mm above body bottom, ${params.tubeLength.toFixed(0)} mm exposed`,
    `  Top pole:     Ø${params.poleDiameter.toFixed(1)} x ${params.poleHeight.toFixed(1)} mm (top at Z ${L.poleTopZ.toFixed(1)})`,
    `  Screw holes:  ${params.screwCount} x Ø${params.screwHoleDiameter.toFixed(1)} mm, ${params.screwHeight.toFixed(1)} mm above body bottom, ${params.screwDepth.toFixed(1)} mm deep, at ${L.screwAnglesDeg.map(a => a.toFixed(0) + '°').join(' / ')} (tube at 180°)`,
    `  Bulb:         Ø${params.bulbDiameter.toFixed(1)} x ${params.bulbLength.toFixed(1)} mm (tip at Z ${L.bulbTipZ.toFixed(1)})`,
    ...(L.isSingle ? [] : [
      `  Tube thread:  M${(L.tubeThreadMajorR * 2).toFixed(1)} x ${L.tubePitch.toFixed(2)} (+${params.threadClearance.toFixed(2)} mm clearance) + Ø${(L.tubePilotR * 2).toFixed(1)} mm alignment counterbore`,
      `  Bulb thread:  M${(L.bulbThreadMajorR * 2).toFixed(1)} x ${L.bulbPitch.toFixed(2)} (+${params.threadClearance.toFixed(2)} mm clearance) + 45° self-centering seat`
    ]),
    '',
    'PRINTING:',
    ...(L.isSingle
      ? [
          '  * Single-piece STL lies flat on its side so layer lines run lengthwise down',
          '    the wall tube, top pole, and bulb for strength.',
          '  * Enable tree supports touching the build plate under the tube, pole, and bulb.'
        ]
      : [
          '  * 100% SUPPORT-FREE! All 3 parts print upright as oriented on the Print Bed.',
          '  * Recommended: 0.16–0.20 mm layers, 3–4 walls, 15–20% infill (PLA or PETG).',
          '  * Screw the Wall Arm Tube into the side counterbored socket until flush,',
          '    and screw the Bulb into the bottom chamfered socket until flush.'
        ]),
    '',
    'PARTS:',
    ...printable.map((p, idx) =>
      `  ${String(idx + 1).padStart(2, '0')}. ${p.filename.padEnd(36)} (${p.bounds.sizeX.toFixed(1)} x ${p.bounds.sizeY.toFixed(1)} x ${p.bounds.sizeZ.toFixed(1)} mm) — ${p.name}`
    ),
    ''
  ];
  return lines.join('\n');
}

export function buildLightFixtureAssembly(rawParams = {}) {
  const params = validateParams(rawParams);
  const L = computeFixtureLayout(params);
  const parts = [];

  if (L.isSingle) {
    parts.push(createPart({
      id: 'lf_body',
      name: `Complete Fixture (Single-Piece STL)`,
      category: 'fixture',
      filename: 'light_fixture_single_piece.stl',
      mesh: buildSinglePieceFixture(L),
      color: COLORS.body,
      roughness: 0.35,
      metalness: 0.55,
      cutawayGroup: true,
      assemblyTransform: {
        position: [0, L.singlePrintMaxR, 0],
        rotation: [Math.PI / 2, 0, 0]
      },
      explodedOffset: [0, 0, 0],
      printOrientationNote: 'Single watertight all-in-one STL, laid flat on the bed so layer lines run along the wall arm and pole. Enable tree supports (build plate only).'
    }));
  } else {
    parts.push(createPart({
      id: 'lf_body',
      name: `Body + Top Pole (Threaded Sockets)`,
      category: 'fixture',
      filename: 'light_fixture_body_and_pole.stl',
      mesh: buildThreadedBodyAndPole(L),
      color: COLORS.body,
      roughness: 0.35,
      metalness: 0.6,
      cutawayGroup: true,
      assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, 0],
      printOrientationNote: '100% support-free! Prints upright on Z=0 with integral top pole, 45° self-supporting bulb socket roof, and counterbored wall-tube thread socket.'
    }));

    parts.push(createPart({
      id: 'lf_tube',
      name: `Wall Arm Tube Ø${params.tubeDiameter.toFixed(0)} (M${(L.tubeThreadMajorR * 2).toFixed(1)} Thread)`,
      category: 'fixture',
      filename: 'light_fixture_wall_tube_threaded.stl',
      mesh: buildThreadedWallTube(L),
      color: COLORS.tube,
      roughness: 0.35,
      metalness: 0.6,
      assemblyTransform: { position: [L.wallX, 0, L.tubeZ], rotation: [0, Math.PI / 2, 0] },
      explodedOffset: [-28, 0, 0],
      printOrientationNote: '100% support-free! Prints upright wall-end down, threaded stud up. Screws flush into the side counterbore of the body.'
    }));

    parts.push(createPart({
      id: 'lf_bulb',
      name: `Bulb Ø${params.bulbDiameter.toFixed(0)}×${params.bulbLength.toFixed(0)} (M${(L.bulbThreadMajorR * 2).toFixed(1)} Thread)`,
      category: 'fixture',
      filename: 'light_fixture_bulb_threaded.stl',
      mesh: buildThreadedBulb(L),
      color: COLORS.bulb,
      roughness: 0.15,
      metalness: 0.0,
      opacity: 0.92,
      assemblyTransform: { position: [0, 0, L.bulbStudLen + L.bulbFlareH], rotation: [Math.PI, 0, 0] },
      explodedOffset: [0, 0, -24],
      printOrientationNote: '100% support-free! Prints upright stud-down with a 45° self-centering flare that nests flush inside the body bottom chamfer.'
    }));
  }

  if (params.showScrews && L.activeScrewCols.length > 0) {
    parts.push(createPart({
      id: 'lf_screws',
      name: `${L.activeScrewCols.length}× M3 Shade Screws (hardware)`,
      category: 'hardware',
      filename: 'light_fixture_m3_screws.stl',
      mesh: buildScrews(L),
      printable: false,
      color: COLORS.screws,
      roughness: 0.4,
      metalness: 0.8,
      assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, -8],
      printOrientationNote: 'Hardware preview only.'
    }));
  }

  if (params.showWall) {
    parts.push(createPart({
      id: 'lf_wall',
      name: 'Wall Surface (reference)',
      category: 'reference',
      filename: 'light_fixture_wall.stl',
      mesh: buildWallPlate(L),
      printable: false,
      color: COLORS.wall,
      roughness: 0.9,
      metalness: 0.0,
      opacity: 0.55,
      assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [-40, 0, 0],
      printOrientationNote: 'Reference only.'
    }));
  }

  const printableParts = getPrintableParts(parts);
  const validation = validateAssemblyManifold(parts);
  const estFilamentGrams = Math.max(1, Math.round(validation.totalVolumeCm3 * 1.24));

  let _packed = null;
  let _readme = null;
  const getPacked = () => {
    if (!_packed) {
      _packed = packMultiBedLayout(parts, {
        bedWidth: params.bedWidth,
        bedDepth: params.bedDepth,
        bedHeight: params.bedHeight,
        gap: 6.0
      });
    }
    return _packed;
  };

  return {
    params,
    layout: L,
    parts,
    printableParts,
    validation,
    hardwareBom: [
      { qty: params.screwCount, item: 'M3 screws (hold the shade fitter against the body)' }
    ],
    estFilamentGrams,
    gaugeMeta: { count: 0, hasTests: false, summary: '' },
    gauge: { parts: [] },
    get packedPlates() { return getPacked(); },
    get packedBed() { return getPacked().plates[0] || null; },
    get readmeText() {
      if (_readme === null) _readme = buildReadme(params, L, parts);
      return _readme;
    },
    warnings: L.warnings
  };
}
