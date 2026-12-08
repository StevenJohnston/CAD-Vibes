/**
 * Master Parametric 100% 3D-Printable Angle-izer Layout Solver & Assembly Composer.
 *
 * Solves exact 4-arm (quadrilateral) or 6-arm (extended hexagon/polygon) kinematics
 * with alternating bottom/top arm layers, flush 45°-beveled underside T-bolts,
 * ergonomic 6-lobe star-knob thumb nuts, and flat XY diagonal multi-plate packing!
 */

import { validateParams } from './params.js';
import {
  buildRulerArmMesh,
  buildDroppedRulerArmMesh,
  computeArmSlotProfile,
  computeDroppedFootSpec
} from './parts/ruler-arms.js';
import { buildFixedLSquareMesh } from './parts/l-square.js';
import {
  buildAngleizerBoltMesh,
  buildAngleizerKnobMesh,
  buildFrictionWasherMesh,
  computeFastenerSpec
} from './parts/fasteners.js';
import { buildAngleizerToleranceGauge } from './parts/tolerance-gauge.js';
import { createPart, validateAssemblyManifold, getPrintableParts } from '../../cad/part-contract.js';
import { packMultiBedLayout, computeMaxFlatDiagonalLength } from '../../cad/bed-packer.js';

/**
 * Solves exact 2D joint coordinates and arm poses for 4-arm or 6-arm Angle-izer linkages.
 * Every joint connects exactly ONE bottom-layer arm (z = 0..H) and ONE top-layer arm (z = H..2H).
 */
export function computeAngleizerLayout(params) {
  const slotProf = computeArmSlotProfile(params);
  const fastenerSpec = computeFastenerSpec(params);
  const H = params.armThickness;
  const W = params.armWidth;

  const longEndHalfC = Math.max(12.0, (params.longArmLength - W) * 0.5);
  const shortEndHalfC = Math.max(12.0, (params.shortArmLength - W) * 0.5);

  const shortDropSpec = params.flushShortArms ? computeDroppedFootSpec(params.shortArmLength, params) : null;
  const longDropSpec = (params.flushShortArms && params.armCount === 6)
    ? computeDroppedFootSpec(params.longArmLength, params)
    : null;

  // When flush-ground dropped top arms are active, place pivots at their ear design joint centers
  // so the central flush foot clears crossing bottom arms cleanly all the way down to 45°!
  const longSpan = (longDropSpec && longDropSpec.canDrop)
    ? longDropSpec.designJointX * 2.0
    : Math.max(40.0, longEndHalfC * 2.0 * 0.78);
  const shortSpan = (shortDropSpec && shortDropSpec.canDrop)
    ? shortDropSpec.designJointX * 2.0
    : Math.max(36.0, shortEndHalfC * 2.0 * 0.78);

  const angleRad = (params.previewAngle * Math.PI) / 180.0;
  const arms = [];   // { id, isLong, layer: 0|1, cx, cy, angle, length }
  const joints = []; // { idx, x, y, bottomArmAngle }

  if (params.armCount === 6) {
    // Closed 6-arm alternating polygon: 2 Long horizontal rails + 4 Short angled chevron arms
    const halfBeta = Math.max(0.35, Math.min(1.28, angleRad * 0.55));
    const a = longSpan;
    const b = shortSpan;
    const yH = b * Math.sin(halfBeta);
    const xExt = a * 0.5 + b * Math.cos(halfBeta);

    const pts = [
      { x: -a * 0.5, y: -yH }, // J0: bottom-left
      { x:  a * 0.5, y: -yH }, // J1: bottom-right
      { x:  xExt,    y:  0  }, // J2: mid-right
      { x:  a * 0.5, y:  yH }, // J3: top-right
      { x: -a * 0.5, y:  yH }, // J4: top-left
      { x: -xExt,    y:  0  }  // J5: mid-left
    ];

    // Alternating layers: 0(Bot,Long), 1(Top,Short), 2(Bot,Short), 3(Top,Long), 4(Bot,Short), 5(Top,Short)
    const armSpecs = [
      { p0: 0, p1: 1, isLong: true,  layer: 0 },
      { p0: 1, p1: 2, isLong: false, layer: 1 },
      { p0: 2, p1: 3, isLong: false, layer: 0 },
      { p0: 3, p1: 4, isLong: true,  layer: 1 },
      { p0: 4, p1: 5, isLong: false, layer: 0 },
      { p0: 5, p1: 0, isLong: false, layer: 1 }
    ];

    armSpecs.forEach((s, idx) => {
      const A = pts[s.p0];
      const B = pts[s.p1];
      const ang = Math.atan2(B.y - A.y, B.x - A.x);
      arms.push({
        idx,
        isLong: s.isLong,
        layer: s.layer,
        cx: 0.5 * (A.x + B.x),
        cy: 0.5 * (A.y + B.y),
        angle: ang,
        length: s.isLong ? params.longArmLength : params.shortArmLength
      });
    });

    // At each joint j, find which incident arm is on Bottom layer (layer === 0)
    // and point the prolonged bolt tail INWARD toward the center of that bottom arm!
    for (let j = 0; j < 6; j++) {
      const prevArm = arms[(j + 5) % 6];
      const nextArm = arms[j];
      const botArm = prevArm.layer === 0 ? prevArm : nextArm;
      const dx = pts[j].x - botArm.cx;
      const dy = pts[j].y - botArm.cy;
      const alongDot = dx * Math.cos(botArm.angle) + dy * Math.sin(botArm.angle);
      joints.push({
        idx: j,
        x: pts[j].x,
        y: pts[j].y,
        bottomArmAngle: botArm.angle,
        tailSign: alongDot > 0 ? -1 : 1
      });
    }
  } else {
    // Classic 4-Arm adjustable parallelogram template: 2 Bottom Long Arms + 2 Top Short Arms
    const a = longSpan;
    const b = shortSpan;
    const bx = b * Math.cos(angleRad);
    const by = b * Math.sin(angleRad);

    const pts = [
      { x: -a * 0.5 - bx * 0.5, y: -by * 0.5 }, // J0: bottom-left
      { x:  a * 0.5 - bx * 0.5, y: -by * 0.5 }, // J1: bottom-right
      { x:  a * 0.5 + bx * 0.5, y:  by * 0.5 }, // J2: top-right
      { x: -a * 0.5 + bx * 0.5, y:  by * 0.5 }  // J3: top-left
    ];

    const armSpecs = [
      { p0: 0, p1: 1, isLong: true,  layer: 0 }, // Bottom Long Arm #1
      { p0: 3, p1: 2, isLong: true,  layer: 0 }, // Bottom Long Arm #2
      { p0: 0, p1: 3, isLong: false, layer: 1 }, // Top Short Arm #1
      { p0: 1, p1: 2, isLong: false, layer: 1 }  // Top Short Arm #2
    ];

    armSpecs.forEach((s, idx) => {
      const A = pts[s.p0];
      const B = pts[s.p1];
      const ang = Math.atan2(B.y - A.y, B.x - A.x);
      arms.push({
        idx,
        isLong: s.isLong,
        layer: s.layer,
        cx: 0.5 * (A.x + B.x),
        cy: 0.5 * (A.y + B.y),
        angle: ang,
        length: s.isLong ? params.longArmLength : params.shortArmLength
      });
    });

    // Both bottom-layer arms lie at angle 0 (horizontal); point prolonged bolt tails inward!
    const botArmForJoint = [arms[0], arms[0], arms[1], arms[1]];
    for (let j = 0; j < 4; j++) {
      const botArm = botArmForJoint[j];
      const dx = pts[j].x - botArm.cx;
      joints.push({
        idx: j,
        x: pts[j].x,
        y: pts[j].y,
        bottomArmAngle: 0,
        tailSign: dx > 0 ? -1 : 1
      });
    }
  }

  // Compute flat diagonal bed limit & proactive engineering warnings
  const maxDiagMm = computeMaxFlatDiagonalLength(params.bedWidth, params.bedDepth, params.armWidth, 8);
  const longestArm = Math.max(params.longArmLength, params.shortArmLength);
  const warnings = [];

  if (longestArm > maxDiagMm + 0.5) {
    warnings.push(
      `Longest arm (${longestArm.toFixed(0)} mm) exceeds flat XY diagonal limit (${maxDiagMm.toFixed(0)} mm) for ${params.bedWidth}×${params.bedDepth} mm bed — shorten arm or select larger printer.`
    );
  }
  if (params.knobDia > params.armWidth + 0.5) {
    warnings.push(
      `Star-knob Ø${params.knobDia.toFixed(0)} mm is slightly wider than arm width (${params.armWidth.toFixed(0)} mm) and will slightly overhang the straight tracing edge.`
    );
  }
  if (slotProf.sideWallBot < 6.5) {
    warnings.push(
      `Underside bottom rails are slim (${slotProf.sideWallBot.toFixed(1)} mm/side) — widen arm or switch to slim M10 bolts for stiffer rails.`
    );
  }
  if (params.flushShortArms && shortDropSpec && !shortDropSpec.canDrop) {
    warnings.push(
      `Short arm (${params.shortArmLength.toFixed(0)} mm) is too short for a 45°-clearance flush drop foot at ${W.toFixed(0)} mm width — lengthen short arm (>= 165 mm) or disable Flush-Ground Short Arms.`
    );
  }
  const maxLSquareMm = Math.min(params.bedWidth, params.bedDepth) - 8;
  if (params.includeLSquare && params.lSquareLength > maxLSquareMm + 0.5) {
    warnings.push(
      `90° L-Square (${params.lSquareLength.toFixed(0)} mm) exceeds flat bed limit (${maxLSquareMm} mm) for ${params.bedWidth}×${params.bedDepth} mm bed — shorten L-Square leg length.`
    );
  }

  const maxJointX = Math.max(...joints.map(j => j.x));
  const minJointY = Math.min(...joints.map(j => j.y));
  const maxSpanX = Math.max(...joints.map(j => Math.abs(j.x))) * 2 + params.armWidth;
  const maxSpanY = Math.max(...joints.map(j => Math.abs(j.y))) * 2 + params.armWidth;

  // Companion position for optional Fixed 90° L-Square resting flat on z=0 beside the posed tool
  const lSquarePos = params.includeLSquare
    ? [maxJointX + params.armWidth + 44.0, minJointY - params.armWidth * 0.5, 0]
    : null;

  return {
    slotProf,
    fastenerSpec,
    shortDropSpec,
    longDropSpec,
    arms,
    joints,
    lSquarePos,
    maxDiagMm,
    longestArm,
    warnings,
    metrics: {
      maxDiagMm,
      longestArm,
      assembledWidthMm: maxSpanX,
      assembledDepthMm: maxSpanY,
      assembledHeightMm: fastenerSpec.zNutTop,
      jointCount: joints.length,
      engagedTurns: Number((params.knobHeight / params.threadPitch).toFixed(1)),
      flushFootLengthMm: (shortDropSpec && shortDropSpec.canDrop) ? shortDropSpec.footLength : 0
    }
  };
}

function buildAngleizerBomAndReadme(params, layout, parts, packedPlates, validation) {
  const printable = getPrintableParts(parts);
  const estFilamentGrams = Math.max(20, Math.round(validation.totalVolumeCm3 * 0.55 * 1.24));
  const orientLabel = params.boltOrientation === 'lay-flat'
    ? 'Lay-Flat Bi-Flat (horizontal continuous grain — max tensile strength)'
    : 'Vertical 360° Smooth (upright full-circle threads)';

  const hardwareBom = [
    {
      qty: 0,
      item: `100% 3D-Printable — ZERO metal screws, nuts, or inserts required! Designed for Bambu PLA Tough+ (M${params.threadDia.toFixed(0)}×${params.threadPitch.toFixed(1)} mm coarse 45° FDM threads).`
    }
  ];

  const { isReverseChamfer, isFlat90, isUpsideDownPrint, rampAngleDeg } = layout.slotProf;
  const slotStyleLabel = isReverseChamfer
    ? `Reverse-Chamfer ${rampAngleDeg}° Inward-Lock T-Slot (tightening PULLS rails together — prints upside-down, 0° overhangs!)`
    : (isFlat90
        ? 'Flat 90° Zero-Wedge Horizontal T-Slot (prints upside-down — zero rail bowing, zero supports!)'
        : 'Legacy 45° Bevel T-Slot (drop-in compatible with previously printed 45° arms)');
  const m = layout.metrics;
  const lines = [
    '========================================================================',
    '  PARAMETRIC 100% 3D-PRINTABLE ANGLE-IZER — MULTI-ANGLE TEMPLATE TOOL',
    '========================================================================',
    '',
    'CONFIGURATION SUMMARY:',
    `  Arm Setup:                ${params.armCount}-Arm (${params.longArmLength.toFixed(0)} mm Long / ${params.shortArmLength.toFixed(0)} mm Short × ${params.armWidth.toFixed(0)} × ${params.armThickness.toFixed(1)} mm)`,
    `  T-Slot Anti-Bow Profile:  ${slotStyleLabel}`,
    `  Short Arm Ground Contact: ${params.flushShortArms && m.flushFootLengthMm > 0 ? `FLUSH TO GROUND (${m.flushFootLengthMm.toFixed(0)} mm stepped drop foot, collision-free 45°–135°)` : 'Classic stacked over bottom arms'}`,
    `  Optional 90° L-Square:    ${params.includeLSquare ? `INCLUDED (${params.lSquareLength.toFixed(0)} × ${params.lSquareLength.toFixed(0)} mm fixed 90° monolithic square with dual ${isReverseChamfer ? `Reverse-Chamfer ${rampAngleDeg}°` : (isFlat90 ? 'Flat 90°' : '45°')} T-slots)` : 'Disabled'}`,
    `  Engraved Scale:           ${params.scaleMode.toUpperCase()}`,
    `  Printable Fasteners:      M${params.threadDia.toFixed(0)}×${params.threadPitch.toFixed(1)} mm (${layout.fastenerSpec.headL.toFixed(0)} mm prolonged anti-spin head + slot key lug) — ${orientLabel}`,
    `  Thread Radial Clearance:  ${params.threadClearance.toFixed(2)} mm (~${m.engagedTurns} engaged turns per star-knob)`,
    `  Flat Diagonal Bed Limit:  ${m.longestArm.toFixed(0)} / ${m.maxDiagMm.toFixed(0)} mm max flat diagonal on ${params.bedWidth}×${params.bedDepth} mm bed`,
    `  Print Plates:             ${packedPlates.plateCount} flat XY plate${packedPlates.plateCount === 1 ? '' : 's'} (ZERO vertical Z-tilting, ZERO supports)`,
    `  Watertight Check:         ${validation.allWatertight ? 'ALL PARTS 100% WATERTIGHT MANIFOLD' : 'CHECK MANIFOLD'} (~${estFilamentGrams} g PLA Tough+)`,
    '',
    'RECOMMENDED PRINT SETTINGS (BAMBU PLA TOUGH+):',
    '  * Print Calibration Gauge FIRST (~20 min) to verify T/N/L thread spin & flush T-slot fit!',
    '  * Layer Height:           0.16 mm (crisp 45° coarse threads & sharp engraved ruler ticks)',
    '  * Wall Loops:             4 perimeters on arms & L-square; 5 perimeters (or 100% infill) on T-bolts & star-knobs',
    '  * Infill:                 25–30% Gyroid on ruler arms for high torsional rigidity',
    '  * Build Plate:            Textured PEI (gives natural high-friction clamping grip on knob flanges & arm faces!)',
    `  * Supports:               NONE — ${isUpsideDownPrint ? `Ruler arms & L-square are pre-flipped UPSIDE-DOWN on Z=0 so the ${isReverseChamfer ? 'Reverse-Chamfer inward-lock' : 'Flat 90°'} T-channel faces straight UP with 0.0° overhangs!` : 'Underside 45° T-channel prints self-supported; prolonged T-bolt head prints straight UP in +Z!'}`,
    '  * Storage Tip:            Loosen the star-knobs when folding flat for storage so PLA never creeps under constant load.',
    '',
    '3D-PRINTED PARTS LIST:',
    ...printable.map((p, idx) =>
      `  ${String(idx + 1).padStart(2, '0')}. [${p.qty}x] ${p.filename.padEnd(36)} (${p.bounds.sizeX.toFixed(1)} × ${p.bounds.sizeY.toFixed(1)} × ${p.bounds.sizeZ.toFixed(1)} mm) — ${p.name}`
    ),
    '',
    'ASSEMBLY:',
    `  1. ${isUpsideDownPrint ? 'Flip each Ruler Arm right-side up (engraved scale facing UP, T-channel underneath) and drop' : 'Drop'} each Prolonged Anti-Spin T-Bolt straight up from underneath into a Bottom-layer arm\'s T-channel${isReverseChamfer ? ' (the reverse-chamfer claw pulls both ruler sides INWARD as you tighten!)' : ' (prolonged rectangular bar & upper slot key lug lock solid against spinning!)'}.`,
    params.flushShortArms
      ? '  2. Flip each Flush-Ground Short Arm right-side up (engraved scale facing UP, central drop foot touching the work surface) and seat its slotted outer ears over the projecting threaded shafts.'
      : '  2. Place the crossing Top-layer arm over the projecting threaded shafts.',
    params.includeFrictionWashers
      ? '  3. Slip a printed Friction Washer over each bolt, then spin the Ergonomic Star-Knob Thumb Nut down finger-tight!'
      : '  3. Spin the Ergonomic Star-Knob Thumb Nut directly onto each bolt — the wide integrated flange bridges the slot cleanly and clamps both arms rigid!',
    ...(params.includeLSquare
      ? ['  4. Optional 90° L-Square: use standalone for dead-accurate 90° corners, or drop Flush T-Bolts into either slotted leg to lock your Angle-izer arms onto a true 90° reference!']
      : []),
    ''
  ];

  return {
    hardwareBom,
    estFilamentGrams,
    readmeText: lines.join('\n')
  };
}

export function buildAngleizerAssembly(rawParams = {}) {
  const params = validateParams(rawParams);
  const layout = computeAngleizerLayout(params);
  const { fastenerSpec, arms, joints, lSquarePos } = layout;

  // Build unique watertight meshes once and reuse across matching instances (super fast!)
  const equalArms = Math.abs(params.longArmLength - params.shortArmLength) < 0.5;
  const bottomLongBuild = buildRulerArmMesh(params.longArmLength, params);
  const bottomShortBuild = equalArms ? bottomLongBuild : buildRulerArmMesh(params.shortArmLength, params);

  // Top-layer arms use the Flush-Ground Stepped Drop Arm when flushShortArms is enabled
  const topShortBuild = params.flushShortArms
    ? buildDroppedRulerArmMesh(params.shortArmLength, params)
    : bottomShortBuild;
  const topLongBuild = params.flushShortArms
    ? (equalArms ? topShortBuild : buildDroppedRulerArmMesh(params.longArmLength, params))
    : bottomLongBuild;

  const boltBuild = buildAngleizerBoltMesh(params);
  const knobBuild = buildAngleizerKnobMesh(params);
  const washerBuild = params.includeFrictionWashers ? buildFrictionWasherMesh(params) : null;
  const lSquareBuild = params.includeLSquare ? buildFixedLSquareMesh(params) : null;

  const parts = [];
  const H = params.armThickness;

  // 1. Slotted Ruler Arms (alternating Bottom & Top layers)
  let longCounter = 0;
  let shortCounter = 0;
  arms.forEach((arm, idx) => {
    const isLong = equalArms ? (arm.layer === 0) : arm.isLong;
    if (isLong) longCounter++;
    else shortCounter++;

    const build = arm.layer === 0
      ? (arm.isLong ? bottomLongBuild : bottomShortBuild)
      : (arm.isLong ? topLongBuild : topShortBuild);

    const isDropped = Boolean(build.isDroppedFlush);
    const isFlipped = Boolean(build.isFlippedPrint);
    const prefix = arm.layer === 0 ? '01' : '02';
    const letter = String.fromCharCode(97 + idx);
    const roleName = isDropped
      ? `Cross Ruler Arm #${idx + 1} (${arm.length.toFixed(0)} mm — Flush Ground)`
      : (equalArms
          ? `Ruler Arm #${idx + 1} (${arm.length.toFixed(0)} mm)`
          : (arm.isLong
              ? `Long Ruler Arm #${longCounter} (${arm.length.toFixed(0)} mm)`
              : `Short Ruler Arm #${shortCounter} (${arm.length.toFixed(0)} mm)`));

    // Upside-down printed arms (Dropped Flush OR Flat-90° T-Slot) flip right-side up via [PI, 0, -angle]!
    const asmPos = isDropped
      ? [arm.cx, arm.cy, H * 2.0]
      : (isFlipped
          ? [arm.cx, arm.cy, arm.layer === 0 ? H : H * 2.0]
          : [arm.cx, arm.cy, arm.layer === 0 ? 0 : H]);
    const asmRot = (isDropped || isFlipped) ? [Math.PI, 0, -arm.angle] : [0, 0, arm.angle];
    const expZ = arm.layer === 0 ? -18 : +24;
    const radialScale = 0.14;

    const slotFileTag = layout.slotProf.isReverseChamfer ? '_revchamf' : (isFlipped ? '_flat90' : '');
    parts.push(createPart({
      id: `angleizer_arm_${idx + 1}`,
      name: roleName,
      category: 'arms',
      filename: `${prefix}${letter}_angleizer_arm_${Math.round(arm.length)}mm${isDropped ? '_flush' : slotFileTag}.stl`,
      mesh: build.mesh,
      printable: true,
      qty: 1,
      color: arm.layer === 0 ? 0x0ea5e9 : (isDropped ? 0x22d3ee : 0x38bdf8),
      roughness: 0.40,
      metalness: 0.10,
      assemblyTransform: {
        position: asmPos,
        rotation: asmRot
      },
      explodedOffset: [arm.cx * radialScale, arm.cy * radialScale, expZ],
      printOrientationNote: isDropped
        ? `Pre-flipped UPSIDE-DOWN flat on Z=0 (ZERO supports!). Engraved scale prints face-down on PEI; central ${build.dropSpec.footLength.toFixed(0)} mm flush foot rises straight up +${H.toFixed(1)} mm. Flip over on assembly so foot sits dead-flush on the ground (45°–135° clearance)!`
        : (isFlipped
            ? `Pre-flipped UPSIDE-DOWN flat on Z=0 (0.0° overhangs, ZERO supports!). Engraved scale prints crisp face-down on PEI while the ${layout.slotProf.isReverseChamfer ? `Reverse-Chamfer ${layout.slotProf.rampAngleDeg}° inward-locking` : 'Flat 90° zero-wedge'} T-channel faces straight UP — flip over on assembly!`
            : `Print flat on Z=0 (auto-rotated diagonally on bed when >${params.bedWidth - 8} mm — ZERO vertical tilting, ZERO supports). Underside 45° T-channel prints self-supported; engraved scale faces UP.`)
    }));
  });

  // 2. 100% Printable Prolonged Anti-Spin Flush Carriage T-Bolts & Ergonomic 6-Lobe Star-Knob Thumb Nuts
  const boltOrientDesc = fastenerSpec.layFlat
    ? `Prints horizontally flat on Z=0 with ${fastenerSpec.headL.toFixed(0)} mm prolonged rectangular head & upper slot key lug rising straight up in +Z (5-10× stronger lengthwise grain, ZERO overhangs, ZERO supports!).`
    : `Prints upright on Z=0 with ${fastenerSpec.headL.toFixed(0)} mm symmetric rectangular head & upper slot key lug (full 360° smooth coarse threads, ZERO supports).`;

  joints.forEach((jt, idx) => {
    const isSpareHost = idx === 0 && params.includeSpareFastener;
    const tailSign = jt.tailSign || 1;
    const wingAngle = jt.bottomArmAngle + tailSign * Math.PI * 0.5;
    const radialScale = 0.16;

    // Exact assembled transform placing T-head bottom center at (jt.x, jt.y, zSeat)
    // with T-head wings perpendicular to the Bottom-layer arm's slot and prolonged tail pointing inward!
    let boltPos;
    let boltRot;
    if (boltBuild.layFlat) {
      const f = boltBuild.flatHalfY;
      boltPos = [
        jt.x - f * Math.sin(wingAngle),
        jt.y + f * Math.cos(wingAngle),
        fastenerSpec.zSeat + boltBuild.zMid
      ];
      boltRot = [Math.PI * 0.5, wingAngle, 0];
    } else {
      boltPos = [jt.x, jt.y, fastenerSpec.zSeat];
      boltRot = [0, 0, wingAngle];
    }

    parts.push(createPart({
      id: `angleizer_bolt_${idx + 1}`,
      name: `Flush Anti-Spin T-Bolt M${params.threadDia.toFixed(0)} (Joint ${idx + 1}${isSpareHost ? ' + Spare' : ''})`,
      category: 'fasteners',
      filename: `03${String.fromCharCode(97 + idx)}_flush_t_bolt_m${params.threadDia.toFixed(0)}_${params.tSlotStyle}_${params.boltOrientation}.stl`,
      mesh: boltBuild.mesh,
      printable: true,
      qty: isSpareHost ? 2 : 1,
      color: 0xf59e0b, // Warm amber contrast for printed threaded bolts
      roughness: 0.38,
      metalness: 0.12,
      assemblyTransform: {
        position: boltPos,
        rotation: boltRot
      },
      explodedOffset: [jt.x * radialScale, jt.y * radialScale, -46],
      printOrientationNote: boltOrientDesc
    }));

    // Optional Flat-Printed Friction Washer
    if (washerBuild) {
      parts.push(createPart({
        id: `angleizer_washer_${idx + 1}`,
        name: `Friction Clamping Washer (Joint ${idx + 1}${isSpareHost ? ' + Spare' : ''})`,
        category: 'fasteners',
        filename: `04${String.fromCharCode(97 + idx)}_friction_washer.stl`,
        mesh: washerBuild.mesh,
        printable: true,
        qty: isSpareHost ? 2 : 1,
        color: 0x94a3b8,
        roughness: 0.55,
        metalness: 0.05,
        assemblyTransform: {
          position: [jt.x, jt.y, H * 2.0],
          rotation: [0, 0, 0]
        },
        explodedOffset: [jt.x * radialScale, jt.y * radialScale, +44],
        printOrientationNote: 'Print flat on Z=0 on a textured PEI sheet for maximum clamping friction.'
      }));
    }

    // Ergonomic 6-Lobe Star-Knob Thumb Nut (animated smooth spin!)
    parts.push(createPart({
      id: `angleizer_knob_${idx + 1}`,
      name: `Star-Knob Thumb Nut M${params.threadDia.toFixed(0)} (Joint ${idx + 1}${isSpareHost ? ' + Spare' : ''})`,
      category: 'fasteners',
      filename: `05${String.fromCharCode(97 + idx)}_star_knob_nut_m${params.threadDia.toFixed(0)}.stl`,
      mesh: knobBuild.mesh,
      printable: true,
      qty: isSpareHost ? 2 : 1,
      color: 0x10b981, // Vibrant emerald ergonomic knobs
      roughness: 0.36,
      metalness: 0.10,
      assemblyTransform: {
        position: [jt.x, jt.y, fastenerSpec.zNutBase],
        rotation: [0, 0, (idx * Math.PI) / 6]
      },
      explodedOffset: [jt.x * radialScale, jt.y * radialScale, +66],
      animation: {
        axis: 'z',
        pivot: [0, 0, 0],
        speedMultiplier: idx % 2 === 0 ? 1.15 : -1.15
      },
      printOrientationNote: 'Print wide clamping flange down on Z=0 (0.16 mm layers, 4–5 walls, ZERO supports). Wide flange bridges the slot cleanly!'
    }));
  });

  // 3. Optional Fixed 90° Monolithic L-Square Piece (flush on z=0 with dual T-channels!)
  if (lSquareBuild && lSquarePos) {
    const lsFlipped = Boolean(lSquareBuild.isFlippedPrint);
    const lsTag = layout.slotProf.isReverseChamfer ? '_revchamf' : (lsFlipped ? '_flat90' : '');
    parts.push(createPart({
      id: 'angleizer_l_square_90',
      name: `Fixed 90° L-Square (${params.lSquareLength.toFixed(0)} × ${params.lSquareLength.toFixed(0)} mm)`,
      category: 'accessories',
      filename: `06_fixed_90deg_l_square_${Math.round(params.lSquareLength)}mm${lsTag}.stl`,
      mesh: lSquareBuild.mesh,
      printable: true,
      qty: 1,
      color: 0x818cf8, // Distinct indigo-violet accent for the fixed 90° companion square
      roughness: 0.38,
      metalness: 0.10,
      assemblyTransform: {
        position: lsFlipped ? [lSquarePos[0], lSquarePos[1], H] : lSquarePos,
        rotation: lsFlipped ? [Math.PI, 0, -Math.PI * 0.5] : [0, 0, 0]
      },
      explodedOffset: [54, -18, -10],
      printOrientationNote: lsFlipped
        ? `Pre-flipped UPSIDE-DOWN flat on Z=0 (0.0° overhangs, ZERO supports — nests into the empty corner triangle beside a 430 mm diagonal arm!). Dual ${layout.slotProf.isReverseChamfer ? `Reverse-Chamfer ${layout.slotProf.rampAngleDeg}° inward-lock` : 'Flat 90°'} T-channels face UP; flip over on assembly.`
        : `Print flat on Z=0 (ZERO supports — nests right into the empty corner triangle beside a 430 mm diagonal arm!). Dual underside 45° T-channels accept all Angle-izer Flush T-Bolts & Star-Knobs.`
    }));
  }

  const printableParts = getPrintableParts(parts);
  const validation = validateAssemblyManifold(parts);
  const estFilamentGrams = Math.max(20, Math.round(validation.totalVolumeCm3 * 0.55 * 1.24));
  const hardwareBom = [
    {
      qty: 0,
      item: `100% 3D-Printable — ZERO metal screws, nuts, or inserts required! Designed for Bambu PLA Tough+ (M${params.threadDia.toFixed(0)}×${params.threadPitch.toFixed(1)} mm coarse 45° FDM threads).`
    }
  ];

  let _gauge = null;
  let _packedPlates = null;
  let _readmeText = null;

  const getGauge = () => {
    if (!_gauge) _gauge = buildAngleizerToleranceGauge(params);
    return _gauge;
  };
  const getPackedPlates = () => {
    if (!_packedPlates) {
      _packedPlates = packMultiBedLayout(parts, {
        bedWidth: params.bedWidth,
        bedDepth: params.bedDepth,
        bedHeight: params.bedHeight,
        gap: 5.5
      });
    }
    return _packedPlates;
  };
  const getReadmeText = () => {
    if (_readmeText === null) {
      _readmeText = buildAngleizerBomAndReadme(params, layout, parts, getPackedPlates(), validation).readmeText;
    }
    return _readmeText;
  };

  return {
    params,
    layout,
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
    warnings: layout.warnings
  };
}
