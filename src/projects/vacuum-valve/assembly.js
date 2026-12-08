/**
 * Vacuum Valve Tag — layout solver, bag-film overlay, BOM/README and assembly composer.
 */

import * as THREE from 'three';
import { validateParams } from './params.js';
import {
  buildBase,
  buildNut,
  buildGasket,
  buildSlipWasher,
  buildValve,
  buildPumpSealGasket,
  buildPumpAdapter,
  buildHoleTemplate,
  buildFilmPreview
} from './parts/valve-parts.js';
import { buildThreadFitGauge } from './parts/fit-gauge.js';
import { createPart, validateAssemblyManifold, getPrintableParts } from '../../cad/part-contract.js';
import { packMultiBedLayout } from '../../cad/bed-packer.js';

const COLORS = {
  petgBase: 0x60a5fa,
  petgWasher: 0x93c5fd,
  petgNut: 0x2563eb,
  petgAdapter: 0x38bdf8,
  tpuGasket: 0xf97316,
  tpuGasketOuter: 0xea580c,
  tpuValve: 0xfb923c,
  tpuPumpGasket: 0xf59e0b,
  template: 0x94a3b8
};

/** Solves every dependent dimension + stack-up checks. */
export function computeValveLayout(params) {
  const majorR = params.stemDiameter * 0.5;
  const pitch = params.threadPitch;
  const threadDepth = pitch * 0.35;
  const minorR = majorR - threadDepth;
  const clearance = params.threadClearance;

  const flangeR = params.flangeDiameter * 0.5;
  const flangeT = params.flangeThickness;
  const stemTopZ = flangeT + params.stemHeight;

  // Base top annular gasket groove (for direct Base-to-Pump sealing, bypassing nut threads)
  const includeBaseGroove = true;
  const seatTopR = minorR - 0.40; // matches topChamfer = 0.50 in buildBase
  const grooveOuterWall = 0.95;
  const grooveOR = seatTopR - grooveOuterWall;
  const grooveW = Math.min(1.8, Math.max(1.3, (seatTopR - 5.2) * 0.34));
  const grooveIR = grooveOR - grooveW;
  const grooveDepth = 1.8;
  const zGrooveFloor = stemTopZ - grooveDepth;

  // TPU pump seal gasket (drops into Base groove) + PETG pump adapter tongue
  const pumpGasketIR = grooveIR + 0.10;
  const pumpGasketOR = grooveOR - 0.10;
  const pumpGasketH = 1.4; // sits 0.4 mm below rim so groove walls guide the PETG adapter tongue
  const adapterTongueIR = grooveIR + 0.15;
  const adapterTongueOR = grooveOR - 0.15;
  const adapterTongueH = 0.75; // 0.4 mm guide entry + 0.35 mm TPU compression

  // Valve seat, recessed pocket + 45° retaining lip, and air path
  const includeValveRetainingLip = params.includeValveRetainingLip;
  const seatPlateT = 2.0;
  const grooveInnerWall = 0.95;
  const lipIR = grooveIR - grooveInnerWall;
  const lipOverlap = Math.min(1.05, Math.max(0.75, lipIR * 0.16));
  const valveR = includeValveRetainingLip
    ? (lipIR + lipOverlap)
    : (grooveIR - 0.35);
  const valvePocketR = valveR + 0.40;
  const valveT = params.valveDiscThickness;

  // 45° self-supporting inward lip captures the outer rim of the TPU disc below the groove floor
  const lipLiftClear = 0.8;
  const pocketStraightH = valveT + lipLiftClear;
  const lipSlopeH = Math.max(0.6, valvePocketR - lipIR); // 45° overhang
  const lipTopLandH = grooveDepth + 0.8; // solid floor below groove before 45° slope begins
  const lipTotalH = includeValveRetainingLip ? (pocketStraightH + lipSlopeH + lipTopLandH) : 0;
  const zSeat = stemTopZ - lipTotalH;

  const airHoleR = Math.min(1.1, Math.max(0.85, (valveR - 3.4) * 0.24));
  const airHolePcdR = Math.min(5.2, valveR - airHoleR - 1.65);
  const nAirHoles = 6;
  const barbCavityR = Math.min(3.2, airHolePcdR - airHoleR - 0.80);
  const pinHoleR = Math.min(1.6, barbCavityR - 0.90);
  const neckR = pinHoleR - 0.1;
  const barbR = Math.min(barbCavityR - 0.55, pinHoleR + 0.70);
  const barbLen = 2.6;
  const channelDepth = Math.min(1.2, flangeT - 1.0);
  const channelHubR = Math.max(3.4, barbCavityR + 0.7);
  const channelHalfW = 1.5;
  const channelEndR = flangeR - 3.0;

  // Nut + rim (rim sits just outside the thread entry chamfer)
  const nutEntryR = majorR + clearance + 0.68;
  const rimIR = nutEntryR + 0.6;
  const rimOR = rimIR + 2.0;
  const nutR = params.nutDiameter * 0.5;
  const gripDepth = Math.min(1.4, Math.max(0.4, nutR - rimOR - 1.2));
  const nutBodyH = params.nutHeight;
  const rimH = params.rimHeight;

  // Gasket, slip washer & bag film stack (bottom -> top):
  //   base flange -> inner TPU gasket -> bag film -> [outer TPU gasket] -> [PETG slip washer] -> nut
  const gasketT = params.gasketThickness;
  const gasketIR = majorR + 0.3;
  const gasketOR = Math.min(flangeR - 1.5, nutR + 1.0);
  const gasketCount = params.gasketCount;
  const includeSlipWasher = params.includeSlipWasher;
  const washerT = params.washerThickness;
  const washerIR = majorR + 0.45;
  const washerOR = gasketOR;
  const filmT = params.filmThickness;
  const holeR = majorR - 0.75;

  const zInnerGasket = flangeT;
  const zFilm = zInnerGasket + gasketT;
  const zOuterGasket = zFilm + filmT;
  const zWasher = zOuterGasket + (gasketCount > 1 ? gasketT : 0);
  const stackZ = zWasher + (includeSlipWasher ? washerT : 0); // nut seat height
  const nutBodyTopZ = stackZ + nutBodyH;
  const rimTopZ = nutBodyTopZ + rimH;
  const threadTopZ = stemTopZ - 0.5;
  const engagement = Math.max(0, Math.min(threadTopZ, nutBodyTopZ) - stackZ - 0.8);
  const valveTopZ = zSeat + valveT;
  const valveTopEnvelopeZ = includeValveRetainingLip ? stemTopZ : valveTopZ;
  const nutMinorR = minorR + clearance;
  const adapterNeckOR = Math.min(nutMinorR - 0.35, grooveOR + 1.3);
  const zPumpAdapter = zGrooveFloor + pumpGasketH;
  // Ensure the adapter's wider finger-grip flares cleanly above the nut rim
  const adapterClearH = Math.max(3.0, (rimTopZ - zPumpAdapter) + 1.0);

  const warnings = [];
  if (engagement < pitch * 1.5) {
    warnings.push(
      `Only ${engagement.toFixed(1)} mm of thread engagement (${(engagement / pitch).toFixed(1)} turns) — raise Stem Height or Nut Height so the nut grips at least 1.5 turns.`
    );
  }
  if (valveTopEnvelopeZ > rimTopZ - 0.3) {
    warnings.push(
      `The ${includeValveRetainingLip ? 'valve retaining lip' : 'valve disc'} (top Z ${valveTopEnvelopeZ.toFixed(1)}) sticks up above the nut rim (Z ${rimTopZ.toFixed(1)}) — a pump cup could interfere. Lower Stem Height or raise the Rim Height.`
    );
  }
  if (zSeat - seatPlateT - channelDepth < barbLen + 0.6) {
    warnings.push(
      `Barb cavity under the recessed valve seat is shallow (${(zSeat - seatPlateT - channelDepth).toFixed(1)} mm) — raise Stem Height to ≥9 mm for full barb clearance.`
    );
  }
  if (stemTopZ < nutBodyTopZ - nutBodyH * 0.5) {
    warnings.push('Stem is shorter than half the nut — the nut may bottom out before clamping the bag.');
  }
  if (gasketOR - gasketIR < 3.0) {
    warnings.push('Gasket ring is very narrow — enlarge the Flange Ø for a wider sealing land.');
  }

  return {
    majorR, minorR, pitch, threadDepth, clearance,
    flangeR, flangeT, stemTopZ, includeAirChannels: params.includeAirChannels,
    seatPlateT, pinHoleR, barbCavityR, airHoleR, airHolePcdR, nAirHoles,
    channelDepth, channelHubR, channelHalfW, channelEndR,
    includeValveRetainingLip, valvePocketR, lipOverlap, lipIR,
    pocketStraightH, lipSlopeH, lipTopLandH, lipTotalH, zSeat,
    includeBaseGroove, grooveOR, grooveIR, grooveDepth, zGrooveFloor,
    pumpGasketIR, pumpGasketOR, pumpGasketH,
    adapterTongueIR, adapterTongueOR, adapterTongueH,
    adapterNeckOR, adapterClearH, zPumpAdapter,
    seatTopR, valveR, valveT, neckR, barbR, barbLen,
    nutEntryR, rimIR, rimOR, nutR, gripDepth, nutBodyH, rimH,
    gasketT, gasketIR, gasketOR, gasketCount,
    includeSlipWasher, washerT, washerIR, washerOR,
    filmT, holeR,
    zInnerGasket, zFilm, zOuterGasket, zWasher,
    hoseBarbOD: params.hoseBarbOD, hoseLen: 14.0,
    stackZ, nutBodyTopZ, rimTopZ, threadTopZ, engagement, valveTopZ, valveTopEnvelopeZ,
    warnings
  };
}

function createBagOverlay(L) {
  const objs = [];
  const film = buildFilmPreview(L);
  const geo = film.toThreeBufferGeometry(false);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.28,
    roughness: 0.2,
    metalness: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 0, L.zFilm);
  objs.push(mesh);

  // Airflow arrows: up through the stem holes (bag → pump)
  for (let i = 0; i < L.nAirHoles; i += 2) {
    const a = (i / L.nAirHoles) * Math.PI * 2;
    const x = Math.cos(a) * L.airHolePcdR;
    const y = Math.sin(a) * L.airHolePcdR;
    const arrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(x, y, -6),
      L.rimTopZ + 14,
      0x22d3ee,
      3.0,
      1.6
    );
    objs.push(arrow);
  }
  return objs;
}

function buildBomAndReadme(params, L, parts, packedPlates, validation) {
  const printable = getPrintableParts(parts);
  const estFilamentGrams = Math.max(4, Math.round(validation.totalVolumeCm3 * 1.25));

  const hardwareBom = [
    { qty: 1, item: 'Zip bag — double-zipper freezer bags hold vacuum far longer than single-zip sandwich bags' },
    {
      qty: 1,
      item: params.includePumpAdapter
        ? `Hand / electric vacuum pump with ${params.pumpLabel} (push onto the Ø${params.hoseBarbOD.toFixed(1)} mm barb)`
        : `Hand vacuum pump with a cup nozzle ≥ Ø${(L.rimOR * 2 + 2).toFixed(0)} mm (presses on the nut rim)`
    },
    { qty: 1, item: 'Optional: food-safe silicone grease (tiny dab on the valve seat improves the seal)' }
  ];

  const lines = [
    '========================================================================',
    '  VACUUM VALVE TAG FOR ZIP BAGS — 3D PRINTABLE CAD',
    '========================================================================',
    '',
    'HOW IT WORKS:',
    '  The TPU disc lies over 6 air holes in the stem. Pump suction lifts the',
    '  disc edge and air leaves the bag. When you stop pumping, outside air',
    '  pressure presses the disc flat onto the seat and holds the vacuum.',
    '',
    'CONFIGURATION:',
    `  Thread:            M${params.stemDiameter.toFixed(0)} x ${params.threadPitch.toFixed(1)} FDM trapezoid, ${params.threadClearance.toFixed(2)} mm clearance`,
    `  Flange:            Ø${params.flangeDiameter.toFixed(0)} mm x ${params.flangeThickness.toFixed(1)} mm${params.includeAirChannels ? ' with radial air channels' : ''}`,
    `  Bag hole:          Ø${(L.holeR * 2).toFixed(1)} mm (trace the hole template)`,
    `  Thread engagement: ${L.engagement.toFixed(1)} mm (${(L.engagement / params.threadPitch).toFixed(1)} turns)`,
    `  Valve disc:        Ø${(L.valveR * 2).toFixed(1)} x ${params.valveDiscThickness.toFixed(2)} mm TPU`,
    `  Pump interface:    ${params.includePumpAdapter ? `PETG adapter (couples to Base TPU groove seal), Ø${params.hoseBarbOD.toFixed(1)} mm barb for ${params.pumpLabel}` : `Base TPU groove seal / Ø${(L.rimOR * 2).toFixed(1)} mm nut rim`}`,
    `  Watertight check:  ${validation.allWatertight ? 'ALL PARTS WATERTIGHT' : 'CHECK MANIFOLD'} (~${estFilamentGrams} g solid)`,
    '',
    'PRINT SETTINGS (separate PETG and TPU plates):',
    '  Plate 1 — PETG / PLA Tough+ parts (base, nut, slip washer, pump adapter, template):',
    '    * 0.16-0.20 mm layers, 4 walls, 40%+ infill (airtight)',
    '    * Base: flange down, NO supports. ENABLE IRONING on top surfaces —',
    '      the recessed valve seat is where the TPU disc seals.',
    '    * Pump adapter: tongue-down, barb up, NO supports (45° tapers).',
    '    * Slip washer: flat on bed; lets the nut spin smoothly without gripping',
    '      the outer TPU gasket or twisting the bag film.',
    '  Plate 2 — TPU 95A HT parts (clamp gasket(s), pump groove gasket, umbrella valve):',
    '    * Slow (20-30 mm/s), 100% infill or 5+ walls, slightly hot for layer fusion',
    '    * Valve: DISC DOWN, 0.10-0.12 mm layers, smooth PEI/glass bed if available',
    '    * Pump groove gasket: drops into the annular groove on top of the Base stem',
    '',
    '3D-PRINTED PARTS:',
    ...printable.map((p, idx) =>
      `  ${String(idx + 1).padStart(2, '0')}. [${p.qty}x] ${p.filename.padEnd(32)} (${p.bounds.sizeX.toFixed(1)} x ${p.bounds.sizeY.toFixed(1)} x ${p.bounds.sizeZ.toFixed(1)} mm) — ${p.name}`
    ),
    '',
    'HARDWARE:',
    ...hardwareBom.map(h => `  - [${h.qty}x] ${h.item}`),
    '',
    'ASSEMBLY:',
    '  1. (Optional) Print the Thread Fit Gauge and pick the ring that spins on',
    '     smoothly without wobble; set Thread Clearance to match.',
    '  2. Trace the hole template on the bag (away from the zipper) and cut.',
    '  3. Snap the valve barb down through the centre hole of the stem top.',
    '  4. Stack from inside the bag outward:',
    `     base -> inner TPU gasket -> bag film${params.gasketCount > 1 ? ' -> outer TPU gasket' : ''}${params.includeSlipWasher ? ' -> PETG slip washer' : ''} -> nut.`,
    '     Keep the film flat and wrinkle-free.',
    '  5. Hand-tighten the nut firmly. Seal the zipper and pump from the nut rim.',
    '  6. To release the vacuum, lift the edge of the TPU disc with a fingernail.',
    ''
  ];

  return { hardwareBom, estFilamentGrams, readmeText: lines.join('\n') };
}

/**
 * Packs PETG/rigid parts and TPU parts onto separate print beds so each plate
 * uses a single filament type.
 */
function packMaterialSeparatedPlates(parts, bedOpts) {
  const groups = [
    {
      label: 'PETG',
      slug: 'PETG',
      parts: parts.filter(p => p.printable !== false && p.meta?.material !== 'TPU')
    },
    {
      label: 'TPU',
      slug: 'TPU',
      parts: parts.filter(p => p.printable !== false && p.meta?.material === 'TPU')
    }
  ];

  const plates = [];
  for (const g of groups) {
    if (g.parts.length === 0) continue;
    const packed = packMultiBedLayout(g.parts, bedOpts);
    packed.plates.forEach((pl, i) => {
      const suffix = packed.plates.length > 1 ? ` ${i + 1}/${packed.plates.length}` : '';
      plates.push({
        ...pl,
        plateIndex: plates.length,
        plateLabel: `${g.label}${suffix}`,
        plateSlug: packed.plates.length > 1 ? `${g.slug}_${i + 1}` : g.slug
      });
    });
  }

  return {
    plates,
    plateCount: plates.length,
    allFit: plates.every(p => p.fitsBed),
    bedWidth: bedOpts.bedWidth,
    bedDepth: bedOpts.bedDepth,
    bedHeight: bedOpts.bedHeight
  };
}

export function buildVacuumValveAssembly(rawParams = {}) {
  const params = validateParams(rawParams);
  const L = computeValveLayout(params);

  const parts = [];
  let expZ = 0;

  const base = buildBase(L);
  parts.push(createPart({
    id: 'vac_base',
    name: 'Valve Base (inside bag) — PETG',
    category: 'petg',
    filename: 'vacuum_valve_base_PETG.stl',
    mesh: base.mesh,
    qty: 1,
    color: COLORS.petgBase,
    roughness: 0.38,
    metalness: 0.08,
    cutawayGroup: true,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, expZ],
    printOrientationNote: 'PETG / PLA Tough+. Flange down, no supports (the valve retaining lip uses a 45° overhang). Turn ON ironing on top surfaces so the recessed valve seat is glass-smooth. 4 walls, 40%+ infill.',
    meta: { material: 'PETG' }
  }));

  const gasketMesh = buildGasket(L);
  expZ += 10;
  parts.push(createPart({
    id: 'vac_gasket_inner',
    name: params.gasketCount > 1 ? 'Inner Clamp Gasket (under film) — TPU' : 'Clamp Gasket (under film) — TPU',
    category: 'tpu',
    filename: 'vacuum_valve_gasket_inner_TPU.stl',
    mesh: gasketMesh,
    qty: 1,
    color: COLORS.tpuGasket,
    roughness: 0.7,
    metalness: 0.0,
    assemblyTransform: { position: [0, 0, L.zInnerGasket], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, expZ],
    printOrientationNote: 'TPU 95A HT. Print flat, 100% infill. Sits on the base flange INSIDE the bag, under the bag film.',
    meta: { material: 'TPU' }
  }));

  if (params.gasketCount > 1) {
    expZ += 12;
    parts.push(createPart({
      id: 'vac_gasket_outer',
      name: 'Outer Clamp Gasket (over film) — TPU',
      category: 'tpu',
      filename: 'vacuum_valve_gasket_outer_TPU.stl',
      mesh: gasketMesh,
      qty: 1,
      color: COLORS.tpuGasketOuter,
      roughness: 0.7,
      metalness: 0.0,
      assemblyTransform: { position: [0, 0, L.zOuterGasket], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, expZ],
      printOrientationNote: 'TPU 95A HT. Print flat, 100% infill. Sits OUTSIDE the bag directly on top of the bag film (sandwiches the film with the inner gasket).',
      meta: { material: 'TPU' }
    }));
  }

  if (params.includeSlipWasher) {
    expZ += 10;
    parts.push(createPart({
      id: 'vac_washer',
      name: 'Anti-Friction Slip Washer — PETG',
      category: 'petg',
      filename: 'vacuum_valve_slip_washer_PETG.stl',
      mesh: buildSlipWasher(L),
      qty: 1,
      color: COLORS.petgWasher,
      roughness: 0.32,
      metalness: 0.08,
      assemblyTransform: { position: [0, 0, L.zWasher], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, expZ],
      printOrientationNote: 'PETG / PLA Tough+. Print flat on Z=0. Sits under the clamp nut so the nut spins freely without gripping the TPU gasket or twisting the bag film.',
      meta: { material: 'PETG' }
    }));
  }

  const nut = buildNut(L);
  expZ += 12;
  parts.push(createPart({
    id: 'vac_nut',
    name: 'Clamp Nut + Pump Rim — PETG',
    category: 'petg',
    filename: 'vacuum_valve_nut_PETG.stl',
    mesh: nut.mesh,
    qty: 1,
    color: COLORS.petgNut,
    roughness: 0.38,
    metalness: 0.08,
    cutawayGroup: true,
    assemblyTransform: { position: [0, 0, L.stackZ], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, expZ],
    printOrientationNote: 'PETG / PLA Tough+. Flat side down (rim up), no supports. Screws down onto the bag from outside.',
    meta: { material: 'PETG' }
  }));

  const valve = buildValve(L);
  expZ += 14;
  parts.push(createPart({
    id: 'vac_valve',
    name: 'Umbrella Check Valve — TPU',
    category: 'tpu',
    filename: 'vacuum_valve_disc_TPU.stl',
    mesh: valve.mesh,
    qty: 1,
    color: COLORS.tpuValve,
    roughness: 0.6,
    metalness: 0.0,
    assemblyTransform: { position: [0, 0, L.zSeat + L.valveT], rotation: [Math.PI, 0, 0] },
    explodedOffset: [0, 0, expZ],
    printOrientationNote: L.includeValveRetainingLip
      ? 'TPU 95A HT. Print DISC DOWN (0.10–0.12 mm layers, slow). To install: flex the TPU disc slightly to tuck it under the stem\'s retaining lip, then press the barb down through the centre hole until it snaps.'
      : 'TPU 95A HT. Print DISC DOWN (0.10–0.12 mm layers, slow). Press the barb down through the stem centre hole until it snaps.',
    meta: { material: 'TPU' }
  }));

  expZ += 12;
  parts.push(createPart({
    id: 'vac_pump_gasket',
    name: 'Base Groove Pump Seal — TPU',
    category: 'tpu',
    filename: 'vacuum_valve_pump_seal_TPU.stl',
    mesh: buildPumpSealGasket(L),
    qty: 1,
    color: COLORS.tpuPumpGasket,
    roughness: 0.7,
    metalness: 0.0,
    assemblyTransform: { position: [0, 0, L.zGrooveFloor], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, expZ],
    printOrientationNote: 'TPU 95A HT. Print flat, 100% infill. Press into the circular groove on top of the Valve Base so the PETG pump adapter seals directly against the Base.',
    meta: { material: 'TPU' }
  }));

  if (params.includePumpAdapter) {
    const adapter = buildPumpAdapter(L);
    expZ += 16;
    parts.push(createPart({
      id: 'vac_pump_adapter',
      name: `Pump Hose Adapter Ø${params.hoseBarbOD.toFixed(1)} — PETG`,
      category: 'petg',
      filename: `vacuum_valve_pump_adapter_${params.hoseBarbOD.toFixed(1)}mm_PETG.stl`,
      mesh: adapter.mesh,
      qty: 1,
      color: COLORS.petgAdapter,
      roughness: 0.36,
      metalness: 0.08,
      opacity: 0.94,
      cutawayGroup: true,
      assemblyTransform: { position: [0, 0, L.zPumpAdapter], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, expZ],
      printOrientationNote: 'PETG / PLA Tough+. Print tongue-down, barb up, no supports (45° internal & external tapers). Its bottom ring drops into the Base groove and seals onto the TPU pump gasket.',
      meta: { material: 'PETG' }
    }));
  }

  if (params.includeHoleTemplate) {
    parts.push(createPart({
      id: 'vac_hole_template',
      name: `Bag Hole Template Ø${(L.holeR * 2).toFixed(1)} — PETG`,
      category: 'petg',
      filename: 'vacuum_valve_hole_template_PETG.stl',
      mesh: buildHoleTemplate(L),
      qty: 1,
      color: COLORS.template,
      roughness: 0.5,
      metalness: 0.05,
      assemblyTransform: { position: [L.flangeR + L.holeR + 22, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, 0],
      printOrientationNote: 'PETG / PLA Tough+ (packed on the PETG plate). Lay on the bag, trace the inside circle with a marker, cut along the line.',
      meta: { material: 'PETG' }
    }));
  }

  const printableParts = getPrintableParts(parts);
  const validation = validateAssemblyManifold(parts);
  const estFilamentGrams = Math.max(4, Math.round(validation.totalVolumeCm3 * 1.25));
  const hardwareBom = [
    { qty: 1, item: 'Zip bag — double-zipper freezer bags hold vacuum far longer than single-zip sandwich bags' },
    {
      qty: 1,
      item: params.includePumpAdapter
        ? `Hand / electric vacuum pump with ${params.pumpLabel} (push onto the Ø${params.hoseBarbOD.toFixed(1)} mm barb)`
        : `Hand vacuum pump with a cup nozzle ≥ Ø${(L.rimOR * 2 + 2).toFixed(0)} mm (presses on the nut rim)`
    },
    { qty: 1, item: 'Optional: food-safe silicone grease (tiny dab on the valve seat improves the seal)' }
  ];

  let _gauge = null;
  let _packedPlates = null;
  let _readmeText = null;

  const getGauge = () => {
    if (!_gauge) _gauge = buildThreadFitGauge(params, L);
    return _gauge;
  };
  const getPackedPlates = () => {
    if (!_packedPlates) {
      _packedPlates = packMaterialSeparatedPlates(parts, {
        bedWidth: params.bedWidth,
        bedDepth: params.bedDepth,
        bedHeight: params.bedHeight,
        gap: 6.0
      });
    }
    return _packedPlates;
  };
  const getReadmeText = () => {
    if (_readmeText === null) {
      _readmeText = buildBomAndReadme(params, L, parts, getPackedPlates(), validation).readmeText;
    }
    return _readmeText;
  };

  return {
    params,
    layout: L,
    parts,
    printableParts,
    validation,
    hardwareBom,
    estFilamentGrams,
    gaugeMeta: { count: 1, hasTests: false, summary: '' },
    get gauge() { return getGauge(); },
    get packedPlates() { return getPackedPlates(); },
    get packedBed() { return getPackedPlates().plates[0] || null; },
    get readmeText() { return getReadmeText(); },
    warnings: L.warnings,
    createExtraOverlays: () => createBagOverlay(L)
  };
}
