/**
 * 10×10 Medical Capsule Filler — Assembly Composer, Sample Capsule Overlay,
 * Multi-Material Print Bed Packing (PETG/PLA+ vs Bambu TPU) & BOM/README Generator.
 */

import * as THREE from 'three';
import { validateParams, CAPSULE_SIZES, getSelectedGaugeSizes } from './params.js';
import { computeFillerLayout } from './layout.js';
import {
  buildBasePlate,
  buildBodyPlate,
  buildMiddlePlate,
  buildCapPlate
} from './parts/press-plates.js';
import {
  buildPowderGuard,
  buildAlignmentTray,
  buildTamperTool,
  buildPowderSpreader,
  buildTpuSpring,
  buildTpuFootPad,
  buildM4ThumbCap,
  buildBayonetLockPin,
  buildRefM4Bolt,
  buildRefM4Nut,
  buildCapsuleHalfMesh
} from './parts/tools-and-springs.js';
import { buildCapsuleToleranceGauge } from './parts/tolerance-gauge.js';
import { createPart, validateAssemblyManifold, getPrintableParts } from '../../cad/part-contract.js';
import { packMultiBedLayout } from '../../cad/bed-packer.js';

const COLORS = {
  basePlate: 0x334155,      // Slate PETG / PETG-CF
  bodyPlate: 0x38bdf8,      // Medical Sky Blue PETG
  middlePlate: 0x10b981,    // Emerald Mint PETG (high contrast so orientation is unmistakable!)
  capPlate: 0x2563eb,       // Clinical Royal Blue PETG
  powderGuard: 0x06b6d4,    // Cyan PETG
  alignmentTray: 0x6366f1,  // Indigo PETG
  tamperTool: 0xe2e8f0,     // Clean White / Silver PETG
  spreader: 0x94a3b8,       // Cool Gray PETG
  tpuSpring: 0xf97316,      // Bambu Orange TPU 95A
  tpuFoot: 0xea580c,        // Dark Orange TPU 95A
  thumbCap: 0xf59e0b,       // Amber PETG
  bayonetPin: 0xf59e0b,     // Amber PETG
  steelHardware: 0xcbd5e1
};

/**
 * Renders realistic two-tone medical capsules inside the 10×10 grid so the user can inspect
 * exact flush seating, cap pocket depth, Middle-Plate step catch, and Press-Stroke locking!
 */
function createSampleCapsulesOverlay(params, L, zLift) {
  const objs = [];
  const bodyGeo = buildCapsuleHalfMesh(L.bodyOD, L.bodyLen, 0.14).toThreeBufferGeometry(false);
  const capGeo = buildCapsuleHalfMesh(L.capOD, L.capLen, 0.14).toThreeBufferGeometry(false);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.22,
    metalness: 0.02,
    transparent: true,
    opacity: 0.92
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: 0x14b8a6,
    roughness: 0.18,
    metalness: 0.05,
    transparent: true,
    opacity: 0.86
  });

  const count = L.gridCenters.length;
  const bodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
  const capInst = new THREE.InstancedMesh(capGeo, capMat, count);

  const dummy = new THREE.Object3D();
  // Capsule bodies rest dome-down on the stationary Base Plate top deck (zLift + L.baseTopZ)
  const zBodySeat = zLift + L.baseTopZ;
  // Capsule caps sit dome-up against the Cap Plate pocket floor (zLift + L.zCapPocketFloor), opening DOWN!
  const zCapDome = zLift + L.zCapPocketFloor;

  for (let i = 0; i < count; i++) {
    const g = L.gridCenters[i];

    // Body standing upright (dome at zBodySeat -> open mouth at zBodySeat + bodyLen)
    dummy.position.set(g.x, g.y, zBodySeat);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    bodyInst.setMatrixAt(i, dummy.matrix);

    // Cap inverted (dome at zCapDome -> open mouth pointing DOWN to zCapDome - capLen)
    dummy.position.set(g.x, g.y, zCapDome);
    dummy.rotation.set(Math.PI, 0, 0);
    dummy.updateMatrix();
    capInst.setMatrixAt(i, dummy.matrix);
  }

  bodyInst.instanceMatrix.needsUpdate = true;
  capInst.instanceMatrix.needsUpdate = true;
  objs.push(bodyInst, capInst);
  return objs;
}

/**
 * Packs rigid parts (PETG / PLA Tough+) and flexible parts (Bambu TPU) onto separate print beds.
 */
function packMaterialSeparatedPlates(parts, bedOpts) {
  const groups = [
    {
      label: 'PETG / PLA+',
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

function buildBomAndReadme(params, L, parts, validation) {
  const printable = getPrintableParts(parts);
  // Realistic 3-wall + 15–20% gyroid infill filament estimate (~42% effective density of solid CAD volume)
  const estFilamentGrams = Math.max(30, Math.round(validation.totalVolumeCm3 * 1.25 * 0.42));
  const isM4 = params.fastenerMode === 'm4-bolts';
  const headDesc = params.boltHeadType === 'hex'
    ? 'M4 Hex Head Screw (6.9 mm AF)'
    : 'M4 Socket Head Machine Screw (Ø7.0 mm)';

  const hardwareBom = isM4
    ? [
        { qty: 4, item: `${headDesc} × ${L.m4BoltLen} mm (from on-hand M4 8–35 mm stock)` },
        { qty: 4, item: 'M4 Standard Hex Nut (7.0 mm AF × 3.0 mm H — drops into Body Plate wing pockets)' },
        { qty: 100, item: `Empty Size ${L.cap.code} gelatin or HPMC vegetarian capsules (${L.cap.volMl.toFixed(2)} mL · ${L.cap.approxMg})` }
      ]
    : [
        { qty: 0, item: 'ZERO external screws, nuts, or metal springs required (100% 3D-printed + Bambu TPU springs!)' },
        { qty: 100, item: `Empty Size ${L.cap.code} gelatin or HPMC vegetarian capsules (${L.cap.volMl.toFixed(2)} mL · ${L.cap.approxMg})` }
      ];

  const selectedGauge = getSelectedGaugeSizes(params);
  const gaugeStr = selectedGauge.length > 0 ? selectedGauge.join(', ') : params.capsuleSize;

  const lines = [
    '========================================================================',
    `  10×10 MEDICAL CAPSULE FILLER (SIZE ${L.cap.code}) — 3D PRINTABLE CAD`,
    '========================================================================',
    '',
    'CAPSULE SPECIFICATION:',
    `  Active Size:       Size ${L.cap.code} (${L.cap.volMl.toFixed(2)} mL, approx. ${L.cap.approxMg})`,
    `  Body / Cap OD:     Ø${L.bodyOD.toFixed(2)} mm / Ø${L.capOD.toFixed(2)} mm`,
    `  Body / Cap Length: ${L.bodyLen.toFixed(2)} mm / ${L.capLen.toFixed(2)} mm (Locked: ${L.lockedLen.toFixed(2)} mm)`,
    `  Hole Diameters:    Body Ø${L.bodyHoleDia.toFixed(2)} mm (+${params.bodyClearance.toFixed(2)}) · Cap Ø${L.capHoleDia.toFixed(2)} mm (+${params.capClearance.toFixed(2)})`,
    `  Middle Throat:     Ø${L.midThroatDia.toFixed(2)} mm → 45° flare → Ø${L.midCapDia.toFixed(2)} mm`,
    `  Press Stroke:      ${L.stroke.toFixed(2)} mm (Fill deck ${L.fillDeckHeight.toFixed(2)} mm → Locked chamber ${(L.lockedLen - L.lockOverpress).toFixed(2)} mm)`,
    `  Hardware Mode:     ${isM4 ? `4× M4×${L.m4BoltLen} mm + 4× M4 Hex Nuts + 4× TPU Bellows Springs` : 'Zero Metal Hardware (4× Printed Bayonet Pins + 4× TPU Bellows Springs)'}`,
    `  Tolerance Gauge:   Selected sizes [${gaugeStr}], ${params.gaugeStepCount} steps from +${params.gaugeTolMin.toFixed(2)} mm (+${params.gaugeTolStep.toFixed(2)} step)`,
    `  Watertight Check:  ${validation.allWatertight ? 'ALL PARTS 100% WATERTIGHT' : 'CHECK MANIFOLD'} (~${estFilamentGrams} g est. @ 15–20% gyroid infill)`,
    '',
    'BAMBU LAB FILAMENT & HYGIENE RECOMMENDATIONS:',
    '  * POWDER-CONTACT PLATES (Body, Middle, Cap, Guard, Alignment Tray, Tamper, Spreader):',
    '      Print in UNFILLED Bambu PETG (best for warm-water + mild dish soap / 70% IPA cleaning)',
    '      or Bambu PLA Tough+ (crisp tolerances, rinse in cool/lukewarm water only).',
    '      IMPORTANT: Do NOT use PETG-CF on powder-contact plates — carbon fiber strands can shed',
    '      into supplements and the matte CF texture traps powder.',
    '      Recommended settings: 0.16–0.20 mm layers, 3 walls, 15–20% gyroid infill, ZERO supports.',
    '      Enable TOP SURFACE IRONING on the Base Plate, Body Plate, and Spreader for glass-smooth',
    '      powder scraping and effortless wipe-downs!',
    '  * STRUCTURAL BASE PLATE (01_base_plate.stl):',
    '      PETG recommended for full washability (PETG-CF optional only if desired for extra weight/stiffness).',
    '  * COMPRESSION SPRINGS & NON-SLIP FEET (09_tpu_spring.stl, 10_tpu_foot_pad.stl):',
    '      Print in Bambu TPU 95A / 95A HF / 90A: 0.20 mm layers, 3 walls, slow 25–35 mm/s, ZERO supports.',
    '      Print Board 3 (1× single TPU spring sample, ~10 min) first to test squeeze feel!',
    '',
    '3D-PRINTED PARTS:',
    ...printable.map((p, idx) =>
      `  ${String(idx + 1).padStart(2, '0')}. [${p.qty}x] ${p.filename.padEnd(36)} (${p.bounds.sizeX.toFixed(1)}×${p.bounds.sizeY.toFixed(1)}×${p.bounds.sizeZ.toFixed(1)} mm) — ${p.name}`
    ),
    '',
    'EXTERNAL HARDWARE:',
    ...hardwareBom.map(h => `  - [${h.qty}x] ${h.item}`),
    '',
    'CALIBRATION FIRST (RECOMMENDED):',
    '  1. Open the Tolerance Gauge tab, select only the capsule sizes you own, and print Board 1.',
    '  2. Drop a real capsule body into Row B (smooth drop, zero wobble) and cap into Row C (snug drop).',
    '  3. Enter those exact clearances into Body Clearance & Cap Clearance before printing the full plates.',
    '',
    'RAPID TOOL-FREE CLEANING WORKFLOW:',
    '  1. Unscrew the 4 corner M4 Thumb Caps by hand (or twist the 4 Bayonet Pins 90°).',
    '  2. Lift the Body Plate straight up off the 2 linear guide posts and pull out the 4 TPU springs.',
    '  3. Rinse all open, crevice-free plates and TPU springs in warm soapy water (cool water for PLA Tough+).',
    '  4. Shake dry & air-dry completely before reassembling (zero trapped springs or blind powder cavities!).',
    ''
  ];

  return { hardwareBom, estFilamentGrams, readmeText: lines.join('\n') };
}

export function buildCapsuleFillerAssembly(rawParams = {}) {
  const params = validateParams(rawParams);
  const L = computeFillerLayout(params);
  const isM4 = params.fastenerMode === 'm4-bolts';
  const zLift = params.includeTpuFeet ? L.footPadThick : 0;

  const parts = [];

  // 1. Base Plate (01)
  const baseMesh = buildBasePlate(params, L);
  parts.push(createPart({
    id: 'base_plate',
    name: `01 · Spring Press Base Plate (Size ${L.cap.code})`,
    category: 'plates',
    filename: `01_base_plate_size_${L.cap.code}.stl`,
    mesh: baseMesh,
    qty: 1,
    color: COLORS.basePlate,
    roughness: 0.42,
    metalness: 0.10,
    cutawayGroup: true,
    assemblyTransform: { position: [0, 0, zLift], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, -18],
    printOrientationNote: 'PETG / PLA Tough+ (unfilled PETG recommended for warm-water washing). Print flat bottom-down on Z=0, ZERO supports (underside bolt pockets use 2-layer self-bridging seats). Enable Top Surface Ironing so the capsule press deck is mirror-smooth. 3 walls, 15% gyroid infill.',
    meta: { material: 'PETG', filament: 'Bambu PETG' }
  }));

  // 2. 4× TPU Non-Slip Corner Foot Pads (10)
  if (params.includeTpuFeet) {
    const footMesh = buildTpuFootPad(params, L);
    L.footCorners.forEach((fc, idx) => {
      parts.push(createPart({
        id: `tpu_foot_${idx + 1}`,
        name: `10 · Non-Slip Foot Pad ${fc.id} (TPU)`,
        category: 'tpu',
        filename: '10_tpu_foot_pad.stl',
        mesh: footMesh,
        qty: 1,
        color: COLORS.tpuFoot,
        roughness: 0.72,
        metalness: 0.0,
        assemblyTransform: { position: [fc.x, fc.y, 0], rotation: [0, 0, 0] },
        explodedOffset: [fc.x * 0.12, fc.y * 0.12, -36],
        printOrientationNote: 'Bambu TPU 95A / 95A HF. Print flat pad-down on Z=0, ZERO supports, 100% infill. Presses snugly into the 4 underside Base Plate pockets so the machine never slips while scraping or pressing.',
        meta: { material: 'TPU', filament: 'Bambu TPU 95A' }
      }));
    });
  }

  // 3. 4× Bambu TPU Accordion Bellows Compression Springs (09)
  const springMesh = buildTpuSpring(params, L);
  L.springCorners.forEach((sc, idx) => {
    parts.push(createPart({
      id: `tpu_spring_${idx + 1}`,
      name: `09 · Accordion Bellows Spring ${sc.id} (TPU)`,
      category: 'tpu',
      filename: `09_tpu_spring_size_${L.cap.code}.stl`,
      mesh: springMesh,
      qty: 1,
      color: COLORS.tpuSpring,
      roughness: 0.64,
      metalness: 0.0,
      assemblyTransform: { position: [sc.x, sc.y, zLift + L.zWellFloor], rotation: [0, 0, 0] },
      explodedOffset: [sc.x * 0.16, sc.y * 0.16, 16],
      printOrientationNote: `Bambu TPU 95A / 95A HF / 90A. Print upright on Z=0, ZERO supports, 0.20 mm layers, 3 walls, slow 25–35 mm/s. Free height ${L.springFreeH.toFixed(1)} mm (${L.springPreload.toFixed(0)} mm preload → compresses cleanly to ${L.springCompH.toFixed(1)} mm). Slips right out of the corner wells for washing!`,
      meta: { material: 'TPU', filament: 'Bambu TPU 95A' }
    }));
  });

  // 4. Floating 10×10 Capsule Body Plate (02)
  const bodyMesh = buildBodyPlate(params, L);
  parts.push(createPart({
    id: 'body_plate',
    name: `02 · Floating Body Plate 10×10 (Size ${L.cap.code})`,
    category: 'plates',
    filename: `02_body_plate_size_${L.cap.code}.stl`,
    mesh: bodyMesh,
    qty: 1,
    color: COLORS.bodyPlate,
    roughness: 0.34,
    metalness: 0.08,
    cutawayGroup: true,
    assemblyTransform: { position: [0, 0, zLift + L.zBodyBot], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 42],
    printOrientationNote: 'UNFILLED Bambu PETG (or PLA Tough+). Print flat bottom-down on Z=0, ZERO supports, 0.16–0.20 mm layers, 3 walls, 20% gyroid infill. ENABLE TOP SURFACE IRONING so powder sweeps effortlessly across the 100 body holes!',
    meta: { material: 'PETG', filament: 'Bambu PETG' }
  }));

  // 5. Stepped Cap-Retention Middle Plate (03)
  const midMesh = buildMiddlePlate(params, L);
  parts.push(createPart({
    id: 'middle_plate',
    name: `03 · Stepped Middle Plate (Size ${L.cap.code})`,
    category: 'plates',
    filename: `03_middle_plate_size_${L.cap.code}.stl`,
    mesh: midMesh,
    qty: 1,
    color: COLORS.middlePlate,
    roughness: 0.36,
    metalness: 0.08,
    cutawayGroup: true,
    assemblyTransform: { position: [0, 0, zLift + L.zMidBot], rotation: [0, 0, 0] },
    explodedOffset: [0, 0, 88],
    printOrientationNote: 'UNFILLED Bambu PETG (or PLA Tough+). Print Body-side DOWN on Z=0 ("CAP UP" text facing up!), ZERO supports (45° internal cap-catch funnel flares cleanly upward!). 0.16 mm layers recommended for razor-sharp stepped throats.',
    meta: { material: 'PETG', filament: 'Bambu PETG' }
  }));

  // 6. 10×10 Capsule Cap Plate (04) — flips left-to-right (rotY = PI) onto Middle Plate!
  const capMesh = buildCapPlate(params, L);
  parts.push(createPart({
    id: 'cap_plate',
    name: `04 · Cap Plate 10×10 (Size ${L.cap.code})`,
    category: 'plates',
    filename: `04_cap_plate_size_${L.cap.code}.stl`,
    mesh: capMesh,
    qty: 1,
    color: COLORS.capPlate,
    roughness: 0.36,
    metalness: 0.08,
    cutawayGroup: true,
    assemblyTransform: { position: [0, 0, zLift + L.zCapOuterTop], rotation: [0, Math.PI, 0] },
    explodedOffset: [0, 0, 134],
    printOrientationNote: 'UNFILLED Bambu PETG (or PLA Tough+). Print flat solid-back DOWN on Z=0 with the 100 cap pockets and 2 keyed alignment pins rising straight up, ZERO supports. 0.16–0.20 mm layers, 3 walls.',
    meta: { material: 'PETG', filament: 'Bambu PETG' }
  }));

  // 7. Fasteners: either 4× Tool-Free M4 Thumb Caps + Reference M4 Hardware, OR 4× Printed Bayonet Pins
  const downDelta = L.stroke - L.currentGap;
  if (isM4) {
    const capKnobMesh = buildM4ThumbCap(params, L);
    const boltRef = buildRefM4Bolt(params, L);
    const nutRefMesh = buildRefM4Nut(L);
    const zSeatNow = zLift + L.undersideTravelH - downDelta;

    L.springCorners.forEach((sc, idx) => {
      parts.push(createPart({
        id: `m4_thumb_cap_${idx + 1}`,
        name: `11 · Tool-Free M4 Thumb Cap ${sc.id} (${params.boltHeadType.toUpperCase()})`,
        category: 'fasteners',
        filename: `11_m4_thumb_cap_${params.boltHeadType}.stl`,
        mesh: capKnobMesh,
        qty: 1,
        color: COLORS.thumbCap,
        roughness: 0.40,
        metalness: 0.10,
        assemblyTransform: { position: [sc.x, sc.y, zSeatNow - L.thumbCapH], rotation: [0, 0, 0] },
        explodedOffset: [sc.x * 0.16, sc.y * 0.16, -42],
        printOrientationNote: `PETG / PLA Tough+. Print closed-bottom DOWN on Z=0, ZERO supports, 4 walls. Press firmly onto your M4×${L.m4BoltLen} ${params.boltHeadType === 'hex' ? 'Hex' : 'SHCS'} screw head once for permanent tool-free hand disassembly during cleaning!`,
        meta: { material: 'PETG', filament: 'Bambu PETG' }
      }));

      // Visual reference M4 screw (non-printable)
      parts.push(createPart({
        id: `ref_m4_bolt_${idx + 1}`,
        name: `M4×${L.m4BoltLen} ${params.boltHeadType === 'hex' ? 'Hex Screw' : 'SHCS Machine Screw'} ${sc.id} (On-Hand)`,
        category: 'hardware',
        filename: `ref_m4_bolt_${idx + 1}.stl`,
        mesh: boltRef.mesh,
        printable: false,
        qty: 1,
        color: COLORS.steelHardware,
        roughness: 0.28,
        metalness: 0.82,
        assemblyTransform: { position: [sc.x, sc.y, zSeatNow - boltRef.headH], rotation: [0, 0, 0] },
        explodedOffset: [sc.x * 0.16, sc.y * 0.16, -26],
        printOrientationNote: 'Standard on-hand M4 steel hardware — excluded from STL export.'
      }));

      // Visual reference M4 hex nut (non-printable)
      parts.push(createPart({
        id: `ref_m4_nut_${idx + 1}`,
        name: `M4 Hex Nut ${sc.id} (On-Hand)`,
        category: 'hardware',
        filename: `ref_m4_nut_${idx + 1}.stl`,
        mesh: nutRefMesh,
        printable: false,
        qty: 1,
        color: COLORS.steelHardware,
        roughness: 0.30,
        metalness: 0.80,
        assemblyTransform: { position: [sc.x, sc.y, zLift + L.zBodyBot + L.bodyNutFloorT], rotation: [0, 0, 0] },
        explodedOffset: [sc.x * 0.16, sc.y * 0.16, 62],
        printOrientationNote: 'Standard on-hand M4 hex nut (7.0 mm AF × 3.0 mm) — drops straight into Body Plate wing pocket.'
      }));
    });
  } else {
    const bay = buildBayonetLockPin(params, L);
    const zShoulderNow = zLift + L.undersideTravelH - downDelta;
    const pinPosZ = zShoulderNow + bay.totalLen * 0.5 - bay.gripH;

    L.springCorners.forEach((sc, idx) => {
      parts.push(createPart({
        id: `bayonet_pin_${idx + 1}`,
        name: `11 · Quarter-Turn Bayonet Lock Pin ${sc.id} (Zero-Hardware)`,
        category: 'fasteners',
        filename: `11_bayonet_lock_pin_size_${L.cap.code}.stl`,
        mesh: bay.mesh,
        qty: 1,
        color: COLORS.bayonetPin,
        roughness: 0.38,
        metalness: 0.08,
        assemblyTransform: {
          position: [sc.x, sc.y, pinPosZ],
          rotation: [Math.PI * 0.5, 0, Math.PI * 0.5],
          pivot: [0, 0, bay.flatT * 0.5]
        },
        explodedOffset: [sc.x * 0.16, sc.y * 0.16, -34],
        printOrientationNote: 'PETG or PLA Tough+. Prints FLAT on Z=0 so continuous filament strands carry tension (ZERO supports, 100% infill / 5 walls). Push up through Base Plate & TPU spring into Body Plate slot and twist 90° to lock!',
        meta: { material: 'PETG', filament: 'Bambu PETG' }
      }));
    });
  }

  // 8. Bench-staged workflow accessories (zero overlap in Assembled view; clean hover in Exploded view!)
  const benchGap = 24.0;
  const sideToolX = L.wingOuterX + L.squareHalf + benchGap;

  if (params.includePowderGuard) {
    const guardMesh = buildPowderGuard(params, L);
    parts.push(createPart({
      id: 'powder_guard',
      name: `05 · Anti-Spill Powder Guard + Pour Spout (Size ${L.cap.code})`,
      category: 'tools',
      filename: `05_powder_guard_size_${L.cap.code}.stl`,
      mesh: guardMesh,
      qty: 1,
      color: COLORS.powderGuard,
      roughness: 0.36,
      metalness: 0.06,
      assemblyTransform: { position: [sideToolX, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [26, 0, 34],
      printOrientationNote: 'UNFILLED Bambu PETG (or PLA Tough+). Print flat bottom-down on Z=0, ZERO supports. Locks onto the Body Plate’s 2 diagonal pins so it never slides during scraping; tilt forward to pour leftover powder cleanly through the front spout!',
      meta: { material: 'PETG', filament: 'Bambu PETG' }
    }));
  }

  if (params.includeAlignmentTray) {
    const trayMesh = buildAlignmentTray(params, L);
    parts.push(createPart({
      id: 'alignment_tray',
      name: `06 · 10×10 Funnel Alignment Loader Tray (Size ${L.cap.code})`,
      category: 'tools',
      filename: `06_alignment_tray_size_${L.cap.code}.stl`,
      mesh: trayMesh,
      qty: 1,
      color: COLORS.alignmentTray,
      roughness: 0.36,
      metalness: 0.06,
      assemblyTransform: { position: [-sideToolX, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [-26, 0, 34],
      printOrientationNote: 'UNFILLED Bambu PETG (or PLA Tough+). Print flat funnel-bottom DOWN on Z=0, ZERO supports (all 100 funnels flare cleanly upward at 45°!). Drops concentrically onto BOTH Cap Plate and Body Plate; shake gently so capsules fall dome-first, then pour excess out the front chute.',
      meta: { material: 'PETG', filament: 'Bambu PETG' }
    }));
  }

  if (params.includeTamper) {
    const tamperMesh = buildTamperTool(params, L);
    const tamperY = L.squareHalf + L.tamperPlateHalf + benchGap;
    parts.push(createPart({
      id: 'tamper_tool',
      name: `07 · 10×10 Monolithic Powder Tamper (Size ${L.cap.code})`,
      category: 'tools',
      filename: `07_tamper_tool_size_${L.cap.code}.stl`,
      mesh: tamperMesh,
      qty: 1,
      color: COLORS.tamperTool,
      roughness: 0.32,
      metalness: 0.06,
      assemblyTransform: { position: [0, tamperY, 0], rotation: [0, 0, 0] },
      explodedOffset: [0, 26, 28],
      printOrientationNote: 'UNFILLED Bambu PETG (or PLA Tough+). Print flat palm-back DOWN on Z=0 with all 100 pins rising straight up, ZERO supports, 3 walls, 20% infill. 1-piece seamless design with 45° pin base collars — zero screws or crevices, rinses clean in seconds!',
      meta: { material: 'PETG', filament: 'Bambu PETG' }
    }));
  }

  if (params.includeSpreader) {
    const spreaderMesh = buildPowderSpreader(params, L);
    const spreaderY = -(L.squareHalf + L.spreaderH * 0.5 + benchGap);
    parts.push(createPart({
      id: 'powder_spreader',
      name: `08 · Ergonomic Powder Spreader Card (Size ${L.cap.code})`,
      category: 'tools',
      filename: `08_powder_spreader_size_${L.cap.code}.stl`,
      mesh: spreaderMesh,
      qty: 1,
      color: COLORS.spreader,
      roughness: 0.30,
      metalness: 0.08,
      assemblyTransform: { position: [0, spreaderY, 0], rotation: [0, 0, 0] },
      explodedOffset: [0, -24, 18],
      printOrientationNote: 'UNFILLED Bambu PETG (or PLA Tough+). Print flat on Z=0, ZERO supports, 100% infill or 4 walls. Sized to sweep the entire 10×10 Powder Guard chamber cleanly in 1–2 passes.',
      meta: { material: 'PETG', filament: 'Bambu PETG' }
    }));
  }

  const printableParts = getPrintableParts(parts);
  const validation = validateAssemblyManifold(parts);
  const bomData = buildBomAndReadme(params, L, parts, validation);

  // Lazy-evaluated calibration gauges & multi-material packed plates (keeps slider drags ultra-snappy!)
  let _gauge = null;
  let _packedPlates = null;

  const getGauge = () => {
    if (!_gauge) _gauge = buildCapsuleToleranceGauge(params, L);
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

  const selectedGauge = getSelectedGaugeSizes(params);
  const gaugeShown = selectedGauge.length > 0 ? selectedGauge : [params.capsuleSize];

  return {
    params,
    layout: L,
    parts,
    printableParts,
    validation,
    hardwareBom: bomData.hardwareBom,
    estFilamentGrams: bomData.estFilamentGrams,
    gaugeMeta: {
      count: 3,
      hasTests: false,
      summary: `Board 1: Capsule Matrix (${gaugeShown.join(', ')}) × ${params.gaugeStepCount} clearances • Board 2: M4 & Slide • Board 3: 1× TPU Spring`
    },
    get gauge() { return getGauge(); },
    get packedPlates() { return getPackedPlates(); },
    get packedBed() { return getPackedPlates().plates[0] || null; },
    readmeText: bomData.readmeText,
    warnings: L.warnings,
    createExtraOverlays: () => createSampleCapsulesOverlay(params, L, zLift)
  };
}
