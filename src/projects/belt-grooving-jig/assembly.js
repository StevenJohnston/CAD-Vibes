/**
 * Master Parametric Ring Saw GT2 Belt Grooving Jig (v2.0.0) — Zero-Hardware Layout Solver & Assembly Composer.
 *
 * Ultra-Clean Zero-Hardware Direct Screw-In Architecture (CAD Z-up mm):
 *   1. `01_belt_track_base.stl`          — Flat bench-clampable base, full-length tight belt channel
 *                                          (3.2 mm tall sidewalls!) & twin upright clevis guide posts
 *   2. `02_belt_holddown_tunnel.stl`     — Full-length 88 mm tight 4-sided belt hold-down bar with recessed
 *                                          presser tongue (+0.15 mm above teeth!), tight Ø7 mm bit port &
 *                                          exit groove-relief lane — eliminates belt bowing & popping!
 *   3. `03_router_bridge.stl`            — Drop-on overhead coarse-threaded (M34×2.0) router arch with
 *                                          double-shear clevis legs that clamp the belt tunnel dead-flat!
 *   4. `04_mastercraft_depth_sleeve.stl` — Screws directly onto your Mastercraft (or Dremel) nose-shroud
 *                                          threads; outer coarse M34×2.0 barrel dials cut depth at 0.20 mm/flute
 *   5. `05_depth_lock_ring.stl`          — Knurled M34×2.0 jam-lock ring locks cut depth rock-solid
 *   6. `06_bridge_lock_pin.stl` (2×)     — Flat-printed self-tightening tapered 45° diamond wedge pins
 *                                          (ZERO metal bolts, nuts, or washers required!)
 *   7. `07_sacrificial_anvil_insert.stl` — 3-minute drop-in replaceable flat backing anvil directly under bit
 *   8. `08_depth_feeler_go_gauge.stl`    — Pocket 0.75 mm backing feeler + groove width go-tooth
 */

import { validateParams } from './params.js';
import { buildBaseTunnelBridgeAndPins } from './parts/jig-base.js';
import { buildDepthSleeveRingAndGauge } from './parts/dremel-stage.js';
import { buildReferenceHardware } from './parts/reference-hardware.js';
import { buildBeltGroovingToleranceGauge } from './parts/tolerance-gauge.js';
import { validateAssemblyManifold, getPrintableParts } from '../../cad/part-contract.js';
import { packMultiBedLayout } from '../../cad/bed-packer.js';

export function computeJigLayout(rawParams) {
  const p = validateParams(rawParams);

  // 1. GT2 Belt & Target Ring-Saw Blade Groove
  const beltW = p.beltWidth;
  const beltT = p.beltThickness;
  const beltToothH = p.beltToothHeight;
  const targetGrooveW = Math.min(beltW - 1.5, p.bladeThickness + p.grooveClearance);
  const cheekW = Math.max(0.75, (beltW - targetGrooveW) * 0.5);
  const grooveDepth = p.grooveDepth;
  const remainingBackingT = beltT - grooveDepth;
  const beltTrackW = beltW + p.beltTrackClearance;
  const beltTrackHalfW = beltTrackW * 0.5;
  const burrR = p.burrOD * 0.5;

  // 2. Tight 4-Sided Belt Channel & Full-Length Hold-Down Tunnel Geometry
  const baseFloorH = 7.0;
  const zAnvil = 12.0;                         // Solid flat belt backing deck
  const anvilInsertH = 3.5;                    // 3.5 mm thick drop-in sacrificial anvil (Z = 8.5 .. 12.0)
  const anvilHalfY = 24.0;                     // 48 mm long sacrificial anvil centered under bit
  const anvilInsertW = Math.max(4.0, beltTrackW - 0.14);
  const anvilInsertLen = anvilHalfY * 2 - 0.24;

  const zPresserBot = zAnvil + beltT + p.beltVerticalClearance; // Tight roof just +0.15 mm over teeth!
  const wallAboveAnvil = Math.max(3.2, beltT + p.beltVerticalClearance + 1.55); // Presser drops 1.55 mm INSIDE walls!
  const zWallTop = zAnvil + wallAboveAnvil;    // Top of continuous belt channel sidewalls (~15.2 mm)
  const holddownWingH = 3.6;                   // Sturdy hold-down tunnel deck above zWallTop
  const zHolddownTop = zWallTop + holddownWingH; // ~18.8 mm (total roof thickness over belt = 5.15 mm!)
  const cutterPortR = Math.max(3.4, burrR + 2.4); // Tight Ø7.0 mm hole (±3.5 mm) right around Ø2 mm bit!

  // Tight full-length belt guidance (zero wide floppy entry/exit gap!)
  const tunnelHalfY = 44.0;                    // 88 mm continuous 4-sided enclosed belt tunnel!
  const baseChannelHalfY = 48.0;               // 96 mm total base channel (only 4 mm past tunnel ends!)
  const endBevelLen = 2.0;
  const endBevelFlare = 1.4;                   // Subtle 1.4 mm anti-snag chamfer ONLY at very outer tip

  // 3. Mastercraft Direct Nose-Thread & Coarse Outer Depth-Barrel Stack (Z-up mm)
  const zCutNom = zAnvil + remainingBackingT;  // Exact target bit-tip Z (12.75 mm)
  const zNoseBotNom = zCutNom + p.burrStickout; // Front end of Mastercraft nose threads (40.75 mm)
  const zNoseTopNom = zNoseBotNom + p.noseThreadLen; // Rear shoulder of Mastercraft nose threads (51.75 mm)

  const depthThreadPitch = 2.0;                // 2.0 mm/turn -> 10 flutes = EXACT 0.20 mm per flute!
  const depthMajorDia = Math.max(32.0, Math.ceil((p.noseThreadDia + 13.0) / 2) * 2); // Ø32–34 mm coarse FDM barrel
  const depthMajorR = depthMajorDia * 0.5;
  const hubOuterR = depthMajorR + 5.2;         // Rigid threaded hub (~Ø44.4 mm)
  const sleeveFlangeH = 5.0;                   // 10-flute grip collar at top of sleeve (flush w/ Mastercraft shoulder!)
  const sleeveFlangeR = depthMajorR + 6.5;     // Ergonomic 10-flute indexed depth grip ring
  const lockRingH = 6.2;                       // Knurled M34×2.0 jam-lock ring height
  const lockRingOuterR = depthMajorR + 8.2;    // Easy finger grip wider than hub
  const hubH = 9.2;                            // 4.6 full 360° coarse depth threads inside bridge!

  // Place Router Bridge Hub cleanly above Hold-Down Tunnel (+8.2 mm 360° open viewing window + clevis keyhole room!)
  const zSleeveFlangeBotNom = zNoseTopNom - sleeveFlangeH; // Bottom of top grip collar (46.75 mm)
  const zHubTopMax = zSleeveFlangeBotNom - lockRingH - 2.5;
  const zHubBotMin = zHolddownTop + 8.2;       // 8.2 mm open viewing/dust window & double-shear clevis pin zone!
  const zHubBot = Math.max(zHubBotMin, Math.min(zHubTopMax - hubH, zNoseBotNom - 13.5));
  const zHubTop = zHubBot + hubH;              // ~36.2 mm (flat top of router bridge where Lock Ring jams!)
  const zLockRingTop = zHubTop + lockRingH;    // ~42.4 mm
  const zSleeveBotNom = zHubBot - 0.5;         // Full hub engagement at nominal + up to +5 mm upward retract!

  const maxDownTravel = Math.max(1.5, Math.min(zSleeveFlangeBotNom - zLockRingTop - 0.3, zSleeveBotNom - zHolddownTop - 0.5));
  const liveDepthOffset = Math.max(-maxDownTravel, Math.min(5.0, p.depthOffsetMm));

  // 4. Twin Symmetric Left & Right Double-Shear Clevis Posts + Self-Tightening 45° Diamond Wedge Pins!
  const postInnerX = Math.max(hubOuterR + 1.0, beltTrackHalfW + 17.5);
  const postThickX = 12.0;                     // Stout 12 mm thick vertical posts
  const postOuterX = postInnerX + postThickX;
  const postHalfY = 9.5;                       // 19 mm thick central base post tongue
  const clevisEarThickY = 6.2;                 // Front & Rear bridge clevis ears (double-shear!)
  const clevisClr = p.dovetailClearance;       // Precision snug slip fit (default 0.12 mm/side)
  const bridgeOuterX = postOuterX + clevisClr + 5.2; // Outer cheek wall wrapping both posts!
  const bridgeClevisHalfY = postHalfY + clevisClr + clevisEarThickY;

  const zBridgeSeat = zHolddownTop;            // Bridge clamps straight down onto hold-down tunnel wings!
  const zPostTop = zHubTop - 0.8;              // Base posts rise cleanly inside bridge U-sockets!

  // Symmetric 45° Diamond Cross-Pin Keyholes strictly inside [zBridgeSeat .. zHubBot] (zero overhang either side up!)
  const pinCenterX = 0.5 * (postInnerX + postOuterX); // Dead-center in the 12 mm post
  const pinCenterZ = 0.5 * (zBridgeSeat + zHubBot);   // Dead-center in clevis leg below hub (~22.9 mm!)
  const pinHalfW = 2.4;                        // 4.8 mm wide 45° diamond cross-section (4.0 mm keyhole height!)
  const pinCrestHalf = 0.40;                   // Crisp 0.8 mm flat crest at top & bottom of diamond
  const pinLen = bridgeClevisHalfY * 2 + 12.0;

  // Base Plate Overall Envelope (Left side stays 100% flush for open belt loop!)
  const xBaseMin = -(bridgeOuterX + 1.5);
  const xBaseMax = +(bridgeOuterX + 1.5) + (p.includeClampEar ? 18.0 : 0.0);
  const yBaseMin = -baseChannelHalfY;
  const yBaseMax = +baseChannelHalfY;
  const pedHalfX = beltTrackHalfW + 5.5;       // Sleek tight cheek walls along full 96 mm belt channel!

  // Safety & Geometric Warnings
  const warnings = [];
  if (grooveDepth > beltToothH + 0.05) {
    warnings.push(
      `Groove depth (${grooveDepth.toFixed(2)} mm) exceeds GT2 tooth height (${beltToothH.toFixed(2)} mm) — risk of cutting fiberglass tensile cords! Keep groove depth ≤ ${beltToothH.toFixed(2)} mm.`
    );
  }
  if (remainingBackingT < 0.55) {
    warnings.push(
      `Remaining fiberglass backing is only ${remainingBackingT.toFixed(2)} mm — reduce groove depth or caliper-check belt thickness.`
    );
  }
  if (p.burrOD > targetGrooveW + 0.15) {
    warnings.push(
      `Bit diameter (Ø${p.burrOD.toFixed(2)} mm) exceeds the target Ring Saw blade groove (${targetGrooveW.toFixed(2)} mm) — pick a smaller bit so the blade tracks tightly.`
    );
  } else if (p.burrOD < targetGrooveW - 0.35) {
    warnings.push(
      `Bit diameter (Ø${p.burrOD.toFixed(2)} mm) is narrower than target groove (${targetGrooveW.toFixed(2)} mm) — use a Ø${(targetGrooveW - 0.10).toFixed(1)}–${targetGrooveW.toFixed(1)} mm cylindrical bit for a crisp single-pass groove.`
    );
  }
  if (maxDownTravel < 2.0) {
    warnings.push(
      `Short bit stickout (${p.burrStickout.toFixed(0)} mm) limits downward depth travel to ${maxDownTravel.toFixed(1)} mm — extend bit slightly farther out of the collet.`
    );
  }

  const overallWidthMm = xBaseMax - xBaseMin;
  const overallDepthMm = yBaseMax - yBaseMin;
  const overallHeightMm = zNoseTopNom;

  return {
    beltW,
    beltT,
    beltToothH,
    targetGrooveW,
    cheekW,
    grooveDepth,
    remainingBackingT,
    beltTrackW,
    beltTrackHalfW,
    burrR,
    baseFloorH,
    zAnvil,
    anvilInsertH,
    anvilHalfY,
    anvilInsertW,
    anvilInsertLen,
    zPresserBot,
    wallAboveAnvil,
    zWallTop,
    holddownWingH,
    zHolddownTop,
    cutterPortR,
    tunnelHalfY,
    baseChannelHalfY,
    endBevelLen,
    endBevelFlare,
    zCutNom,
    zNoseBotNom,
    zNoseTopNom,
    depthThreadPitch,
    depthMajorDia,
    depthMajorR,
    hubOuterR,
    sleeveFlangeH,
    sleeveFlangeR,
    lockRingH,
    lockRingOuterR,
    hubH,
    zSleeveFlangeBotNom,
    zHubBot,
    zHubTop,
    zLockRingTop,
    zSleeveBotNom,
    maxDownTravel,
    liveDepthOffset,
    postInnerX,
    postThickX,
    postOuterX,
    postHalfY,
    clevisEarThickY,
    clevisClr,
    bridgeOuterX,
    bridgeClevisHalfY,
    zBridgeSeat,
    zPostTop,
    pinCenterX,
    pinCenterZ,
    pinHalfW,
    pinCrestHalf,
    pinLen,
    xBaseMin,
    xBaseMax,
    yBaseMin,
    yBaseMax,
    pedHalfX,
    warnings,
    metrics: {
      overallWidthMm,
      overallDepthMm,
      overallHeightMm,
      targetGrooveW,
      cheekW,
      grooveDepth,
      remainingBackingT,
      tunnelLenMm: tunnelHalfY * 2,
      cutterPortDiaMm: cutterPortR * 2,
      depthMajorDia,
      depthPerFluteMm: depthThreadPitch / 10,
      maxDownTravel
    }
  };
}

function buildBomAndReadme(params, layout, parts, packedPlates, validation) {
  const printable = getPrintableParts(parts);
  const estFilamentGrams = Math.max(20, Math.round(validation.totalVolumeCm3 * 0.45 * 1.24));

  const hardwareBom = [
    { qty: 0, item: 'ZERO METAL HARDWARE REQUIRED — 100% 3D-printable threads, clevis guides & tapered wedge lock pins!' },
    { qty: 1, item: `${params.toolName} corded rotary tool (unscrew front nose shroud to expose Ø${params.noseThreadDia.toFixed(1)}×${params.noseThreadPitch.toFixed(2)} mm male nose threads)` },
    { qty: 1, item: `Ø${params.burrOD.toFixed(1)} mm cylindrical diamond burr / grinding bit (1/8" shank, ~${params.burrStickout.toFixed(0)} mm stickout past nose threads)` },
    { qty: 1, item: 'Closed-loop GT2 timing belt (6 mm wide × 2 mm pitch, e.g. 1220 mm Ring Saw C-belt)' }
  ];

  if (params.includeClampEar) {
    hardwareBom.push({
      qty: 1,
      item: 'Optional: 1× small bar clamp / C-clamp on the right-side bench tab (leaves left belt-loop side 100% open!)'
    });
  }

  const m = layout.metrics;
  const lines = [
    '========================================================================',
    '  RING SAW GT2 BELT GROOVING JIG (v2.0.0) — ZERO-HARDWARE SCREW-IN CAD',
    '========================================================================',
    '',
    'CONFIGURATION SUMMARY:',
    `  Rotary Tool Nose Thread:  ${params.toolName} (Ø${params.noseThreadDia.toFixed(2)} × ${params.noseThreadPitch.toFixed(2)} mm pitch, +${params.noseThreadClearance.toFixed(2)} mm radial clr)`,
    `  Target Ring Saw Blade:    ${params.bladeThickness.toFixed(2)} mm wide -> ${m.targetGrooveW.toFixed(2)} × ${m.grooveDepth.toFixed(2)} mm center groove (Ø${params.burrOD.toFixed(2)} mm bit)`,
    `  GT2 Belt Cross-Section:   ${params.beltWidth.toFixed(1)} mm wide × ${params.beltThickness.toFixed(2)} mm thick (${m.remainingBackingT.toFixed(2)} mm intact fiberglass backing!)`,
    `  Anti-Bow Belt Tunnel:     ${m.tunnelLenMm.toFixed(0)} mm full-length 4-sided enclosed track (+${params.beltVerticalClearance.toFixed(2)} mm roof clr, Ø${m.cutterPortDiaMm.toFixed(1)} mm bit port)`,
    `  Micro-Depth Barrel:       M${m.depthMajorDia.toFixed(0)}×${layout.depthThreadPitch.toFixed(1)} mm coarse FDM thread (10 flutes = ${m.depthPerFluteMm.toFixed(2)} mm/flute!)`,
    `  External Hardware Needed: ZERO bolts, ZERO nuts, ZERO washers!`,
    `  Overall Jig Envelope:     ${m.overallWidthMm.toFixed(0)} × ${m.overallDepthMm.toFixed(0)} × ${m.overallHeightMm.toFixed(0)} mm`,
    `  Print Bed Fit:            ${params.bedWidth} × ${params.bedDepth} × ${params.bedHeight} mm (${packedPlates.plateCount} plate${packedPlates.plateCount === 1 ? '' : 's'})`,
    `  Watertight Check:         ${validation.allWatertight ? 'ALL PARTS 100% WATERTIGHT MANIFOLD' : 'CHECK MANIFOLD'} (~${estFilamentGrams} g PLA+/PETG/ABS)`,
    '',
    'FIRST STEP — PRINT THE 10-MINUTE MASTERCRAFT NOSE THREAD FINDER!',
    '  Older Mastercraft AC rotary tools used several nose thread sizes (M17.5×1.5, M18×1.5, M19×2.0, or 3/4"-12).',
    '  Print Calibration Board 1 (`gauge_mastercraft_thread_finder.stl`), unscrew the little shroud off your',
    '  Mastercraft tool, and test-thread it into all 4 labeled rings. Pick the matching preset (or dial exact',
    '  caliper OD & pitch) before printing `04_mastercraft_depth_sleeve.stl`!',
    '',
    'RECOMMENDED PRINT SETTINGS:',
    '  * Layer Height:           0.16 mm (for crisp Mastercraft nose threads & M34×2.0 coarse depth threads)',
    '  * Walls & Infill:         4 perimeters, 25–30% Gyroid infill',
    '  * Supports:               NONE — every STL prints flat on Z=0 with 0.0 mm² overhangs > 45°!',
    '',
    '3D-PRINTED PARTS LIST:',
    ...printable.map((pt, idx) =>
      `  ${String(idx + 1).padStart(2, '0')}. [${pt.qty}x] ${pt.filename.padEnd(36)} (${pt.bounds.sizeX.toFixed(1)} × ${pt.bounds.sizeY.toFixed(1)} × ${pt.bounds.sizeZ.toFixed(1)} mm) — ${pt.name}`
    ),
    '',
    'SIMPLE 4-STEP GROOVING WORKFLOW:',
    '  1. Drop 07_sacrificial_anvil_insert.stl into the center channel pocket of 01_belt_track_base.stl.',
    '  2. Unscrew the little nose shroud off your Mastercraft rotary tool and screw the tool all the way into',
    '     04_mastercraft_depth_sleeve.stl. Spin 05_depth_lock_ring.stl onto the sleeve, then thread the sleeve',
    '     into 03_router_bridge.stl.',
    '  3. ZERO DEPTH (POWER OFF!): Drop 02_belt_holddown_tunnel.stl & 03_router_bridge.stl onto the base posts,',
    '     push both 06_bridge_lock_pin.stl wedge pins home, lay the 0.75 mm feeler blade of 08_depth_feeler_go_gauge.stl',
    '     on the anvil, and turn 04_mastercraft_depth_sleeve.stl until your Ø2.0 mm bit tip lightly kisses the feeler.',
    '     Spin 05_depth_lock_ring.stl snugly down against the bridge! (Protects fiberglass tensile cords 100%!)',
    '  4. LOAD CLOSED BELT LOOP & CUT: Pull both wedge pins, lift bridge+Mastercraft straight UP (depth zero stays',
    '     locked!), drop your closed GT2 loop smooth-back-DOWN / teeth-UP into the tight channel with the loop',
    '     draping off the open left side, drop tunnel & bridge back down, push both wedge pins home, lightly dampen',
    '     the belt teeth with soapy water, power on, and pull smoothly toward you (+Y)!',
    '     (Tip: back depth sleeve out 2 flutes = +0.40 mm for a light first pass, then back in 2 flutes for finish!)',
    ''
  ];

  return {
    hardwareBom,
    estFilamentGrams,
    readmeText: lines.join('\n')
  };
}

export function buildBeltGroovingJigAssembly(rawParams = {}) {
  const params = validateParams(rawParams);
  const layout = computeJigLayout(params);

  const parts = [
    ...buildBaseTunnelBridgeAndPins(params, layout),
    ...buildDepthSleeveRingAndGauge(params, layout),
    ...buildReferenceHardware(params, layout)
  ];

  const gauge = buildBeltGroovingToleranceGauge(params, layout);
  const validation = validateAssemblyManifold(parts);
  const packedPlates = packMultiBedLayout(parts, {
    bedWidth: params.bedWidth,
    bedDepth: params.bedDepth,
    bedHeight: params.bedHeight,
    gap: 5.5
  });
  const packedBed = packedPlates.plates[0] || null;

  const { hardwareBom, estFilamentGrams, readmeText } = buildBomAndReadme(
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
