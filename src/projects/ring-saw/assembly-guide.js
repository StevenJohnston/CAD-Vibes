/**
 * Interactive Granular Part-by-Part 3D Assembly Guide for the Stained Glass Ring Saw.
 *
 * Breaks every printable STL part, bearing, motor, belt, blade, electronics module, and
 * fastener group into its own ordered physical build step with:
 *   - Curated 3D camera framing (`cameraDir`, `cameraFocus`) so the camera rotates smoothly
 *     and pauses 0.5 seconds before each part animation begins
 *   - Choreographed per-part animation clips (`clips`: sequential staggered cascades,
 *     multi-waypoint real kinematic paths like the 06 bayonet push+drop and 02 rear-tongue
 *     hook+seat, threaded screw-in spin rotations, and full sub-assembly drop-in marriages)
 *   - 100% live parametric BOM & fastener sizing synced with `buildRingSawAssembly(params)`
 */

function makePartLookup(assembly) {
  const byId = new Map();
  for (const p of (assembly?.parts || [])) {
    byId.set(p.id, p);
  }
  return byId;
}

function existing(byId, ids) {
  return ids.filter(id => byId.has(id));
}

function idRange(prefix, count) {
  const out = [];
  for (let i = 1; i <= count; i++) out.push(`${prefix}${i}`);
  return out;
}

function computeFastenerLengths(params, kin) {
  const fM4 = kin.fasteners?.M4 || { nutH: 3.0, nylocH: 4.9, washerH: 0.8 };
  const fM5 = kin.fasteners?.M5 || { nutH: 3.9, nylocH: 4.9, washerH: 1.0 };

  const idlerDia = Math.round(kin.idlerBoltDia || 4);
  const idlerNylocH = idlerDia >= 7.5 ? 8.0 : (idlerDia >= 6.5 ? 7.0 : (idlerDia >= 5.5 ? 6.0 : (idlerDia >= 4.5 ? fM5.nylocH : fM4.nylocH)));
  const doubleShearGripMm = kin.axleHeadSeatX - kin.axleNutSeatX;
  const idlerBoltLenMm = Math.ceil((doubleShearGripMm + idlerNylocH + 1.5) / 5) * 5;
  const m4DoubleShearLenMm = Math.ceil((doubleShearGripMm + fM4.nylocH + 1.5) / 5) * 5;
  const pinchBoltLenMm = Math.ceil(((kin.pinchLow.axisToFront + kin.pinchBearingW * 0.5 + fM4.nylocH + 1.5) - 3.6) / 5) * 5;
  const gt2TensAxleLenMm = Math.ceil(((kin.gt2Tensioner.bearingStartX + kin.gt2Tensioner.bearingW + fM4.nylocH + 1.2) - (kin.gt2Tensioner.blockStartX + 3.5)) / 5) * 5;
  const gt2TensAxleIsShcs = gt2TensAxleLenMm > 30;
  const gt2LeadBoltLenMm = kin.gt2Tensioner.leadBoltLenMm || 30;
  const primaryLeadBoltLenMm = kin.primaryTensioner.leadBoltLenMm || 30;
  const beltCoverNutSeatX = kin.spineInnerX + (kin.wCoverNut || 10.0);
  const beltCoverBoltLenMm = Math.ceil(((kin.beltCoverOuterX - (beltCoverNutSeatX - fM4.nutH)) + 0.5) / 5) * 5;
  const crossLeftLenMm = kin.cframeMortise.leftCrossBoltLen || 35;
  const crossRightLenMm = kin.cframeMortise.spineCrossBoltLen || 40;
  const boltSize = Math.round(params.boltSize || 4);
  const nutH = boltSize >= 5 ? fM5.nutH : fM4.nutH;
  const cradleDeckLenMm = Math.ceil(((kin.tableBottomZ + 5.8 - (kin.rearAccessBay.zDeckNutTop - nutH)) + 1.5) / 5) * 5;
  const strapBoltLenMm = Math.ceil((((kin.motorZ + 1.5 + 0.4 + 6.0) - Math.max(kin.tableBottomZ + 15.6, (kin.motorZ + 1.5) - 12.0)) + 1.0) / 5) * 5;
  const stabLockBoltLenMm = Math.round(kin.stabLockBoltLen || 40);

  return {
    boltSize,
    idlerDia,
    idlerBoltLenMm,
    m4DoubleShearLenMm,
    pinchBoltLenMm,
    gt2TensAxleLenMm,
    gt2TensAxleIsShcs,
    gt2LeadBoltLenMm,
    primaryLeadBoltLenMm,
    beltCoverBoltLenMm,
    crossLeftLenMm,
    crossRightLenMm,
    cradleDeckLenMm,
    strapBoltLenMm,
    stabLockBoltLenMm
  };
}

/**
 * Compiles high-level sequential / staggered / parallel stage specs into normalized per-part
 * animation clips over [0, 1] with exact waypoint paths, spin twists, and smart total duration.
 *
 * Supported stage spec shapes:
 *   - Single part:    { id, from?, waypoints?, spin?, weight?, label?, showTrail? }
 *   - Staggered list: { ids, from?, waypoints?, spin?, stagger?, weight?, label?, showTrail? }
 *   - Parallel unit:  { parallelIds, from?, waypoints?, spin?, weight?, label?, trailIds? }
 */
function buildSequencedClips(stageSpecs, byId, fallbackActiveIds) {
  const rawUnits = [];
  let totalTime = 0;

  for (const spec of (stageSpecs || [])) {
    if (spec.parallelIds) {
      const valid = existing(byId, spec.parallelIds);
      if (valid.length === 0) continue;
      const dur = spec.weight || 1.25;
      const start = totalTime;
      const end = start + dur;
      const trailSet = spec.trailIds ? new Set(spec.trailIds) : null;
      valid.forEach((pid, idx) => {
        const wps = resolveWaypoints(spec, pid, idx);
        const p = byId.get(pid);
        rawUnits.push({
          partId: pid,
          label: spec.label || p?.name || pid,
          tStart: start,
          tEnd: end,
          waypoints: wps,
          spin: spec.spin || null,
          showTrail: trailSet ? trailSet.has(pid) : (idx === 0 || valid.length <= 6)
        });
      });
      totalTime = end + (spec.gap ?? 0.14);
    } else if (spec.ids) {
      const valid = existing(byId, spec.ids);
      if (valid.length === 0) continue;
      const itemDur = spec.itemWeight || (valid.length > 6 ? 0.52 : 0.72);
      const stepLag = spec.stagger ?? (valid.length > 6 ? 0.20 : 0.34);
      const baseStart = totalTime;
      let maxEnd = baseStart;
      valid.forEach((pid, idx) => {
        const s = baseStart + idx * stepLag;
        const e = s + itemDur;
        if (e > maxEnd) maxEnd = e;
        const wps = resolveWaypoints(spec, pid, idx);
        const p = byId.get(pid);
        rawUnits.push({
          partId: pid,
          label: typeof spec.label === 'function' ? spec.label(pid, idx, p) : (p?.name || pid),
          tStart: s,
          tEnd: e,
          waypoints: wps,
          spin: spec.spin || null,
          showTrail: spec.showTrail !== false
        });
      });
      totalTime = maxEnd + (spec.gap ?? 0.12);
    } else if (spec.id && byId.has(spec.id)) {
      const dur = spec.weight || 1.0;
      const start = totalTime;
      const end = start + dur;
      const p = byId.get(spec.id);
      rawUnits.push({
        partId: spec.id,
        label: spec.label || p?.name || spec.id,
        tStart: start,
        tEnd: end,
        waypoints: resolveWaypoints(spec, spec.id, 0),
        spin: spec.spin || null,
        showTrail: spec.showTrail !== false
      });
      totalTime = end + (spec.gap ?? 0.12);
    }
  }

  // Ensure every active part has an explicit animation clip!
  const covered = new Set(rawUnits.map(u => u.partId));
  for (const pid of fallbackActiveIds) {
    if (!covered.has(pid) && byId.has(pid)) {
      const start = totalTime;
      const end = start + 0.9;
      const p = byId.get(pid);
      rawUnits.push({
        partId: pid,
        label: p?.name || pid,
        tStart: start,
        tEnd: end,
        waypoints: [[0, 0, 46], [0, 0, 0]],
        spin: null,
        showTrail: true
      });
      totalTime = end + 0.1;
    }
  }

  const span = Math.max(0.001, rawUnits.reduce((m, u) => Math.max(m, u.tEnd), 0));
  const clips = rawUnits.map(u => ({
    partId: u.partId,
    label: u.label,
    t0: u.tStart / span,
    t1: u.tEnd / span,
    waypoints: u.waypoints,
    spin: u.spin,
    showTrail: u.showTrail
  }));

  // Convert normalized units into a comfortable real-world duration (1.15s min, ~4.2s max)
  const animDuration = Number(Math.max(1.15, Math.min(4.4, span * 0.88)).toFixed(2));
  return { clips, animDuration };
}

function resolveWaypoints(spec, partId, idx) {
  if (typeof spec.waypoints === 'function') {
    return ensureSeatedEnd(spec.waypoints(partId, idx));
  }
  if (Array.isArray(spec.waypoints) && spec.waypoints.length >= 2) {
    return ensureSeatedEnd(spec.waypoints);
  }
  const startVec = typeof spec.from === 'function'
    ? spec.from(partId, idx)
    : (Array.isArray(spec.from) ? spec.from : [0, 0, 48]);
  return [startVec, [0, 0, 0]];
}

function ensureSeatedEnd(wps) {
  const last = wps[wps.length - 1];
  if (!last || Math.hypot(last[0], last[1], last[2]) > 1e-4) {
    return [...wps, [0, 0, 0]];
  }
  return wps;
}

/**
 * Builds the complete granular, part-by-part interactive assembly guide for the Ring Saw.
 * @param {object} assembly - Result of `buildRingSawAssembly(params)`
 */
export function buildRingSawAssemblyGuide(assembly) {
  const { params, kin } = assembly;
  const byId = makePartLookup(assembly);
  const L = computeFastenerLengths(params, kin);

  const phases = [
    { id: 'base',         short: '1. Base',        title: 'Phase 1 · Base Chassis & Waterproof Sump' },
    { id: 'spine-prep',   short: '2. Spine Prep',  title: 'Phase 2 · C-Frame Spine, Bearings & Tensioners' },
    { id: 'drive-shaft',  short: '3. Drive Shaft', title: 'Phase 3 · Main Drive Shaft & Pulley Stack' },
    { id: 'c-loop',       short: '4. C-Loop',      title: 'Phase 4 · C-Belt, Idlers, Rails & Blade Sandwich' },
    { id: 'marriage',     short: '5. Frame & Motor', title: 'Phase 5 · Frame Marriage & 775 Motor Drive' },
    { id: 'guides',       short: '6. Guards & Table', title: 'Phase 6 · Pinch Guides, Shroud & Worktable' },
    ...(params.includeElectronicsBay
      ? [{ id: 'electronics', short: '7. Power & PWM', title: 'Phase 7 · Drip-Proof 24V PSU & 30A PWM Bay' }]
      : [])
  ];

  // Track independent bench sub-assemblies so each sub-assembly stays clear until it marries the machine!
  const scopes = {
    base: new Set(),
    cframe: new Set(),
    psu: new Set(),
    pwm: new Set(),
    psuCover: new Set()
  };
  const fullInstalled = new Set();

  const rawSteps = [];

  const pushStep = ({
    id,
    phaseId,
    title,
    summary,
    subassemblyLabel,
    scope, // 'base' | 'cframe' | 'psu' | 'pwm' | 'psuCover' | 'full'
    activeIds,
    highlightIds = null,
    allowMarriageOnly = false,
    stages = [],
    cameraDir = [0.92, 0.72, 1.15],
    cameraFocus = 'active',
    showWater = false,
    spinDemo = false,
    callout = null,
    hardware = [],
    instructions = [],
    verify = ''
  }) => {
    const validActive = existing(byId, activeIds);
    const { clips, animDuration } = buildSequencedClips(stages, byId, validActive);
    if (validActive.length === 0 && !(allowMarriageOnly && clips.length > 0)) return;

    let contextSet;
    if (scope !== 'full' && scopes[scope]) {
      contextSet = new Set(scopes[scope]);
      validActive.forEach(pid => {
        scopes[scope].add(pid);
        fullInstalled.add(pid);
      });
    } else {
      contextSet = new Set(fullInstalled);
      validActive.forEach(pid => { fullInstalled.add(pid); });
    }

    validActive.forEach(pid => contextSet.delete(pid));

    const allPriorAcrossMachine = new Set(fullInstalled);
    validActive.forEach(pid => allPriorAcrossMachine.delete(pid));

    const resolvedHighlights = highlightIds
      ? existing(byId, highlightIds)
      : (validActive.length > 0 ? validActive : clips.map(c => c.partId));
    const phase = phases.find(p => p.id === phaseId) || phases[0];

    rawSteps.push({
      id,
      phaseId: phase.id,
      phaseTitle: phase.title,
      phaseShort: phase.short,
      title,
      summary,
      subassemblyLabel,
      scope,
      hasIsolatedContext: scope !== 'full' && allPriorAcrossMachine.size > contextSet.size,
      activeIds: validActive,
      highlightIds: resolvedHighlights,
      contextIds: Array.from(contextSet),
      fullContextIds: Array.from(allPriorAcrossMachine),
      clips,
      animDuration,
      cameraDir,
      cameraFocus,
      showWater,
      spinDemo,
      callout,
      hardware,
      instructions,
      verify
    });
  };

  // =========================================================================
  // PHASE 1 · BASE CHASSIS & WATERPROOF SUMP (Steps 1–7)
  // =========================================================================
  pushStep({
    id: 'stage-sump-base',
    phaseId: 'base',
    title: 'Stage Waterproof Sump Base (01)',
    summary: 'Place monolithic PETG 01_water_sump_base flat on a dead-level workbench with its rear twin 45° dovetails accessible.',
    subassemblyLabel: 'Base Sub-Assembly',
    scope: 'base',
    activeIds: ['housing_sump_base'],
    stages: [
      { id: 'housing_sump_base', from: [0, 0, 52], weight: 1.2 }
    ],
    cameraDir: [0.95, 0.72, 1.05],
    cameraFocus: 'all',
    callout: {
      tone: 'tip',
      title: '100% Seamless Waterproof Tub',
      text: 'Inspect the inside floor and front-left Ø10.0 mm vertical drain bore of 01_water_sump_base for any loose print strings before assembly.'
    },
    hardware: [
      { qty: 1, label: 'Flat, level workbench & clean cloth', tool: true }
    ],
    instructions: [
      { text: 'Set 01_water_sump_base flat on your bench and verify the bottom sits dead-flat with zero warping.', partIds: ['housing_sump_base'] },
      { text: 'Check the twin 45° rear dovetail glue tenons and the front-left Ø10 mm drain bore for clean print edges.', partIds: ['housing_sump_base'] }
    ],
    verify: '01_water_sump_base sits flat on Z = 0 with clean rear dovetails and unobstructed drain spout.'
  });

  pushStep({
    id: 'bond-rear-chassis-base',
    phaseId: 'base',
    title: 'Bond Rear Mortise Chassis (01b) onto Sump (01)',
    summary: 'Dry-fit and bond 01b_rear_chassis_base straight DOWN (-Z) onto the twin 45° rear dovetails of 01.',
    subassemblyLabel: 'Base Sub-Assembly',
    scope: 'base',
    activeIds: ['rear_chassis_base'],
    stages: [
      { id: 'rear_chassis_base', from: [0, 0, 68], weight: 1.35 }
    ],
    cameraDir: [1.10, 0.75, -0.82],
    cameraFocus: 'all',
    callout: {
      tone: 'tip',
      title: 'Zero Glue Touches the Water Bath',
      text: 'The twin 45° dovetails sit completely behind the waterproof rear sump wall. Dry-fit 01b straight down first so both halves sit dead-coplanar on Z = 0 before applying adhesive.'
    },
    hardware: [
      { qty: 1, label: 'PETG-safe 2-part epoxy, SCIGRIP 16, or medium CA glue', tool: true },
      { qty: 1, label: 'Isopropyl alcohol & paper towels for wipe-down', tool: true }
    ],
    instructions: [
      { text: 'Dry-fit 01b_rear_chassis_base straight DOWN (-Z) onto the twin 45° dovetail tenons on the rear of 01 until both bases sit flush on the bench.', partIds: ['rear_chassis_base'] },
      { text: 'Lightly scuff and wipe both mating faces, apply PETG adhesive across both dovetail cheeks and the flat bulkhead seam, slide 01b straight down flush, and let cure fully.', partIds: ['rear_chassis_base'] }
    ],
    verify: '01 and 01b sit dead-coplanar on Z = 0 with a tight, solid rear seam and zero rocking.'
  });

  pushStep({
    id: 'snap-base-tpu-feet',
    phaseId: 'base',
    title: 'Snap In 4× Base TPU Anti-Slip Feet (20)',
    summary: 'Flip the bonded base over and press 4× Shore 95A TPU feet firmly into the underside sockets.',
    subassemblyLabel: 'Base Sub-Assembly',
    scope: 'base',
    activeIds: ['anti_slip_foot_1', 'anti_slip_foot_2', 'anti_slip_foot_3', 'anti_slip_foot_4'],
    stages: [
      { ids: ['anti_slip_foot_1', 'anti_slip_foot_2', 'anti_slip_foot_3', 'anti_slip_foot_4'], from: [0, 0, -34], stagger: 0.42 }
    ],
    cameraDir: [0.95, -0.78, 0.85],
    cameraFocus: 'all',
    hardware: [
      { qty: 0, label: 'Hand press-fit — no tools required', tool: true }
    ],
    instructions: [
      { text: 'Flip the bonded base upside-down so all four underside TPU foot sockets face upward.' },
      { text: 'Thumb-press 2× TPU 20_anti_slip_foot pads straight into the front sump sockets (#1 & #2) and 2× into the rear chassis sockets (#3 & #4) until each flange seats flush.', partIds: ['anti_slip_foot_1', 'anti_slip_foot_2', 'anti_slip_foot_3', 'anti_slip_foot_4'] }
    ],
    verify: 'Flip upright — the base grips the bench evenly on all 4 TPU feet with zero wobble.'
  });

  pushStep({
    id: 'seat-tpu-drain-plug',
    phaseId: 'base',
    title: 'Press In Oversized TPU Drain Plug (13)',
    summary: 'Push the squat dual-rib TPU 95A sealing plug straight down into the front-left Ø10.0 mm sump floor drain bore.',
    subassemblyLabel: 'Base Sub-Assembly',
    scope: 'base',
    activeIds: ['sump_drain_plug'],
    stages: [
      { id: 'sump_drain_plug', from: [0, 0, 54], weight: 1.25 }
    ],
    cameraDir: [-0.95, 0.80, 1.00],
    cameraFocus: 'active',
    callout: {
      tone: 'tip',
      title: 'Zero O-Ring Required',
      text: 'Dual oversized Ø10.70 mm TPU 95A interference ribs form a watertight compression seal straight inside the Ø10.0 mm sump bore.'
    },
    hardware: [
      { qty: 0, label: 'Hand press-fit — no O-ring or sealant needed', tool: true }
    ],
    instructions: [
      { text: 'Orient squat red TPU 13_sump_drain_plug with its dual sealing ribs pointing DOWN and its internal female M7.7×2.0 thread facing UP.', partIds: ['sump_drain_plug'] },
      { text: 'Press 13 straight DOWN into the front-left Ø10 mm drain bore until its collar seats squarely on the sump floor.', partIds: ['sump_drain_plug'] }
    ],
    verify: 'Both TPU sealing ribs compress snugly inside the bore and the top threaded collar sits level.'
  });

  pushStep({
    id: 'thread-drain-handle',
    phaseId: 'base',
    title: 'Screw In Dry-Hand Drain Pull Handle (13b)',
    summary: 'Thread the rigid yellow drain pull handle clockwise into TPU plug 13 until its shoulder seats flush.',
    subassemblyLabel: 'Base Sub-Assembly',
    scope: 'base',
    activeIds: ['sump_drain_handle'],
    stages: [
      { id: 'sump_drain_handle', from: [0, 0, 62], spin: { axis: 'z', turns: 2.5 }, weight: 1.35 }
    ],
    cameraDir: [-0.80, 0.65, 1.10],
    cameraFocus: 'active',
    hardware: [
      { qty: 0, label: 'Finger-tight clockwise threading', tool: true }
    ],
    instructions: [
      { text: 'Align the male helical thread of yellow 13b_sump_drain_handle over the female thread in 13_sump_drain_plug.', partIds: ['sump_drain_handle'] },
      { text: 'Spin 13b clockwise finger-tight until the Ø12 mm seating shoulder locks flush against the TPU collar — the 8-flute grip cap now rises +16 mm above the waterline for dry-hand draining!', partIds: ['sump_drain_handle'] }
    ],
    verify: 'Pulling up gently on 13b lifts the plug cleanly without unthreading; push back down firmly to reseal.'
  });

  pushStep({
    id: 'preload-mortise-nuts',
    phaseId: 'base',
    title: 'Drop 3× Captive Mortise Hex Nuts into Rear Base (01b)',
    summary: 'Pre-load all 3× M4 hex nuts straight down into 01b’s top-drop captive nut slots before mounting the motor cradle and C-frame.',
    subassemblyLabel: 'Base Sub-Assembly',
    scope: 'base',
    activeIds: ['ref_mortise_cross_nut_1', 'ref_mortise_cross_nut_2', 'ref_mortise_cross_nut_3'],
    stages: [
      { ids: ['ref_mortise_cross_nut_1', 'ref_mortise_cross_nut_2', 'ref_mortise_cross_nut_3'], from: [0, 0, 48], stagger: 0.45 }
    ],
    cameraDir: [0.65, 1.05, -0.75],
    cameraFocus: 'active',
    hardware: [
      { qty: 3, label: `M${L.boltSize} Standard Hex Nuts (top-drop mortise lock pockets)` }
    ],
    instructions: [
      { text: `Drop M${L.boltSize} nut #1 into the front-left captive slot beside the left-bridge mortise socket.`, partIds: ['ref_mortise_cross_nut_1'] },
      { text: `Drop M${L.boltSize} nuts #2 & #3 into the two captive slots beside the right spine mortise socket — verify each nut bottoms out cleanly inline with the horizontal cross-bolt holes!`, partIds: ['ref_mortise_cross_nut_2', 'ref_mortise_cross_nut_3'] }
    ],
    verify: 'Looking through all 3 horizontal cross-bolt tunnels from the outer walls shows each M4 nut thread centered cleanly.'
  });

  pushStep({
    id: 'mount-motor-rear-cradle',
    phaseId: 'base',
    title: 'Bolt Motor Rear Cradle (11) onto V-Rail Deck',
    summary: 'Seat 11_motor_rear_cradle over 01b’s raised 45° V-rail and bolt down with 2× M4×20 Hex bolts into underside captive nuts.',
    subassemblyLabel: 'Base Sub-Assembly',
    scope: 'base',
    activeIds: [
      'motor_rear_cradle',
      'ref_motor_cradle_deck_nut_1', 'ref_motor_cradle_deck_nut_2',
      'ref_motor_cradle_deck_bolt_1', 'ref_motor_cradle_deck_bolt_2'
    ],
    stages: [
      { id: 'motor_rear_cradle', from: [0, 0, 56], weight: 1.1 },
      { ids: ['ref_motor_cradle_deck_nut_1', 'ref_motor_cradle_deck_nut_2'], from: [0, 0, -34], stagger: 0.35 },
      { ids: ['ref_motor_cradle_deck_bolt_1', 'ref_motor_cradle_deck_bolt_2'], from: [0, 0, 54], spin: { axis: 'z', turns: 2 }, stagger: 0.38 }
    ],
    cameraDir: [-0.95, 0.72, -0.95],
    cameraFocus: 'active',
    callout: {
      tone: 'warning',
      title: 'Why Bolt the Cradle Now?',
      text: 'Once the 775 motor sits in the cradle, its housing hangs directly over the inner deck bolt. Bolting 11 down now gives wide-open top wrench access — you’ll slide the motor straight into this open U-saddle in Phase 5.'
    },
    hardware: [
      { qty: 2, label: `M${L.boltSize} × ${L.cradleDeckLenMm} mm Hex Head Bolts` },
      { qty: 2, label: `M${L.boltSize} Standard Hex Nuts (vaulted underside anti-rotation channel)` },
      { qty: 1, label: '7 mm socket / wrench', tool: true }
    ],
    instructions: [
      { text: 'Drop 11_motor_rear_cradle straight DOWN onto the raised 45° linear V-rail on 01b’s dry rear-left deck, centered mid-slot along Y.', partIds: ['motor_rear_cradle'] },
      { text: `Seat 2× M${L.boltSize} hex nuts up inside 01b’s vaulted underside anti-rotation channel directly beneath the cradle bolt slots.`, partIds: ['ref_motor_cradle_deck_nut_1', 'ref_motor_cradle_deck_nut_2'] },
      { text: `Drop 2× M${L.boltSize}×${L.cradleDeckLenMm} Hex bolts down through both cradle ears and tighten snug into the underside nuts. Set the completed Base assembly aside for Phase 5!`, partIds: ['ref_motor_cradle_deck_bolt_1', 'ref_motor_cradle_deck_bolt_2'] }
    ],
    verify: '11_motor_rear_cradle sits dead-flat on Z = 119.4 mm over the V-rail with zero play.'
  });

  // =========================================================================
  // PHASE 2 · C-FRAME SPINE, BEARINGS & TENSIONERS (Steps 8–16)
  // =========================================================================
  pushStep({
    id: 'stage-cframe-spine',
    phaseId: 'spine-prep',
    title: 'Stage C-Frame Drive Spine (03)',
    summary: 'Bring frozen ABS-GF 03_cframe_drive_spine onto the bench to build the complete C-frame drivetrain before mating to the base.',
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: ['cframe_drive_spine'],
    stages: [
      { id: 'cframe_drive_spine', from: [48, 0, 24], weight: 1.15 }
    ],
    cameraDir: [-1.05, 0.35, 0.65],
    cameraFocus: 'all',
    hardware: [
      { qty: 1, label: 'Clean workbench space for flat spine layup', tool: true }
    ],
    instructions: [
      { text: 'Place 03_cframe_drive_spine on the bench and confirm all bearing bores, tensioner slots, and captive hex pockets are clear of debris.', partIds: ['cframe_drive_spine'] }
    ],
    verify: '03_cframe_drive_spine sits ready with both -X (pulley) and +X (drive) faces accessible.'
  });

  pushStep({
    id: 'press-spine-drive-bearings',
    phaseId: 'spine-prep',
    title: `Press Dual ${params.bearingName} Drive Bearings into Spine (03)`,
    summary: `Seat one ${params.bearingName} into the -X inner pocket and one into the +X outer pocket of 03’s P_drive bore.`,
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: ['ref_bearing_drive_inner', 'ref_bearing_drive_outer'],
    stages: [
      { id: 'ref_bearing_drive_inner', from: [-42, 0, 0], weight: 1.0 },
      { id: 'ref_bearing_drive_outer', from: [42, 0, 0], weight: 1.0 }
    ],
    cameraDir: [0.85, 0.45, 0.95],
    cameraFocus: 'active',
    hardware: [
      { qty: 2, label: `${params.bearingName} Sealed Bearings (8×22×7 mm, P_drive dual seat)` }
    ],
    instructions: [
      { text: `Press the inner ${params.bearingName} bearing squarely into P_drive from the -X (pulley) face until it seats firmly against the internal conical stop.`, partIds: ['ref_bearing_drive_inner'] },
      { text: `Flip and press the outer ${params.bearingName} bearing squarely into P_drive from the +X (dry motor) face until fully seated.`, partIds: ['ref_bearing_drive_outer'] }
    ],
    verify: 'Both bearings sit dead-square and flush in P_drive with crisp, smooth rotation.'
  });

  pushStep({
    id: 'preload-spine-captive-nuts',
    phaseId: 'spine-prep',
    title: 'Pre-Load All -X Captive Hex Nuts into Spine (03)',
    summary: 'Load the GT2 M5 bridge nut, belt-cover M4 nuts, and upper-stabilizer M4 track nut from the -X face while completely unobstructed.',
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: [
      'ref_gt2_tensioner_nut',
      'ref_belt_cover_nut_1', 'ref_belt_cover_nut_2', 'ref_belt_cover_nut_3',
      'ref_stabilizer_lock_nut'
    ],
    stages: [
      { id: 'ref_gt2_tensioner_nut', from: [-34, 0, 0], weight: 0.85 },
      { ids: ['ref_belt_cover_nut_1', 'ref_belt_cover_nut_2', 'ref_belt_cover_nut_3'], from: [-34, 0, 0], stagger: 0.35 },
      { id: 'ref_stabilizer_lock_nut', from: [-34, 0, 0], weight: 0.85 }
    ],
    cameraDir: [-1.15, 0.35, 0.45],
    cameraFocus: 'all',
    callout: {
      tone: 'warning',
      title: 'Tape Loose Captive Nuts Temporarily',
      text: 'All of these nuts enter from the -X face. Seating them now prevents chasing hidden pockets later — stick a tiny piece of painter’s tape over any loose nut until its bolt threads in.'
    },
    hardware: [
      { qty: 1, label: 'M5 Standard Hex Nut (secondary GT2 top bridge pocket)' },
      ...(params.includeBeltCover ? [{ qty: 3, label: `M${L.boltSize} Standard Hex Nuts (belt safety cover pockets)` }] : []),
      ...(kin.hasUpperStabilizer ? [{ qty: 1, label: 'M4 Standard Hex Nut (upper stabilizer -X nut track)' }] : []),
      { qty: 1, label: 'Masking / painter’s tape (optional)', tool: true }
    ],
    instructions: [
      { text: 'Press 1× M5 standard hex nut from -X into the open captive nut pocket right above the rear secondary GT2 tensioner slot.', partIds: ['ref_gt2_tensioner_nut'] },
      ...(params.includeBeltCover
        ? [{ text: `Press 3× M${L.boltSize} hex nuts from -X into the three deep belt-cover captive hex pockets (two along rear edge, one in upper C-arch).`, partIds: ['ref_belt_cover_nut_1', 'ref_belt_cover_nut_2', 'ref_belt_cover_nut_3'] }]
        : []),
      ...(kin.hasUpperStabilizer
        ? [{ text: 'Slide 1× M4 hex nut into the front-upper angled -X captive nut track for the adjustable upper stabilizer.', partIds: ['ref_stabilizer_lock_nut'] }]
        : [])
    ],
    verify: 'Every captive nut sits fully recessed inside its hex pocket on the -X face of 03.'
  });

  pushStep({
    id: 'install-p5-tensioner-block',
    phaseId: 'spine-prep',
    title: 'Install Primary Tensioner Block (04) & M5×30 Pull Bolt',
    summary: 'Drop the M5×30 hex bolt into 04_upper_tensioner_block and slide the block into 03’s upper P5 tower slot.',
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: ['ref_primary_tensioner_bolt', 'upper_tensioner_block'],
    stages: [
      { id: 'ref_primary_tensioner_bolt', from: [44, 0, -24], weight: 0.9 },
      { id: 'upper_tensioner_block', from: [44, 0, 0], weight: 1.0 }
    ],
    cameraDir: [1.05, 0.55, 0.78],
    cameraFocus: 'active',
    hardware: [
      { qty: 1, label: `M5 × ${L.primaryLeadBoltLenMm} mm Hex Head Bolt` }
    ],
    instructions: [
      { text: `Drop the M5×${L.primaryLeadBoltLenMm} hex bolt head sideways into the T-pocket of ABS 04_upper_tensioner_block with the threaded stud pointing straight UP (+Z).`, partIds: ['ref_primary_tensioner_bolt', 'upper_tensioner_block'] },
      { text: 'Slide 04 (with bolt captured) straight into 03_cframe_drive_spine’s upper P5 slot from +X, guiding the M5 stud up through the top bridge bore.', partIds: ['upper_tensioner_block'] }
    ],
    verify: '04 glides freely up and down in the P5 slot and the M5 stud protrudes cleanly above the spine roof.'
  });

  pushStep({
    id: 'install-p5-tensioner-knob',
    phaseId: 'spine-prep',
    title: 'Install Primary Tensioner Washer, Nut & Knob (05)',
    summary: 'Seat the M5 steel thrust washer on the spine roof, press an M5 nut into ABS knob 05, and thread onto the M5×30 stud.',
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: ['ref_primary_tensioner_washer', 'ref_primary_tensioner_nut', 'tensioner_knob'],
    stages: [
      { id: 'ref_primary_tensioner_washer', from: [0, 0, 32], weight: 0.75 },
      { id: 'ref_primary_tensioner_nut', from: [0, 0, 48], weight: 0.75 },
      { id: 'tensioner_knob', from: [0, 0, 62], spin: { axis: 'z', turns: 2.0 }, weight: 1.05 }
    ],
    cameraDir: [0.75, 0.72, 0.95],
    cameraFocus: 'active',
    callout: {
      tone: 'tip',
      title: 'Back Off Near Bottom for Easy Belt Routing',
      text: 'The steel M5 nut spins metal-on-metal on top of the M5 flat steel washer for smooth zero-galling tensioning. Leave 04 lowered near the bottom of its 15 mm slot until the primary C-belt is installed!'
    },
    hardware: [
      { qty: 1, label: 'M5 Flat Steel Washer (9.8×5.3×1.0 mm)' },
      { qty: 1, label: 'M5 Standard Hex Nut' }
    ],
    instructions: [
      { text: 'Place the M5 flat steel washer directly onto the top of 03_cframe_drive_spine around the M5 stud.', partIds: ['ref_primary_tensioner_washer'] },
      { text: 'Press the M5 hex nut snugly into the bottom hex socket of ABS 05_tensioner_knob.', partIds: ['ref_primary_tensioner_nut', 'tensioner_knob'] },
      { text: 'Thread 05_tensioner_knob CW onto the M5 stud, test full 15 mm travel, then back it down so P5 sits at minimum height.', partIds: ['tensioner_knob'] }
    ],
    verify: 'Knob turns smoothly steel-on-steel on the M5 washer and pulls 04 smoothly up and down.'
  });

  pushStep({
    id: 'install-gt2-tensioner-knob',
    phaseId: 'spine-prep',
    title: 'Thread Secondary GT2 Tensioner Knob (12b) & M5×30 Bolt',
    summary: 'Press the M5×30 hex head into yellow knob 12b and thread straight down into the pre-loaded captive M5 bridge nut.',
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: ['ref_gt2_tensioner_screw', 'gt2_tensioner_knob'],
    stages: [
      { id: 'ref_gt2_tensioner_screw', from: [0, 0, 44], spin: { axis: 'z', turns: 2.0 }, weight: 0.95 },
      { id: 'gt2_tensioner_knob', from: [0, 0, 60], spin: { axis: 'z', turns: 2.0 }, weight: 1.0 }
    ],
    cameraDir: [0.95, 0.65, -0.82],
    cameraFocus: 'active',
    hardware: [
      { qty: 1, label: `M5 × ${L.gt2LeadBoltLenMm} mm Hex Head Bolt` }
    ],
    instructions: [
      { text: `Press the M5×${L.gt2LeadBoltLenMm} hex bolt head firmly into the top socket of safety-yellow 12b_gt2_tensioner_knob.`, partIds: ['ref_gt2_tensioner_screw', 'gt2_tensioner_knob'] },
      { text: 'Thread the assembly straight DOWN (+Z → -Z) into the captive M5 nut pre-loaded inside 03’s rear top bridge — leave backed UP high so the GT2 slot stays wide open below.', partIds: ['gt2_tensioner_knob'] }
    ],
    verify: 'Turning 12b CW smoothly lowers the M5 bolt tip down into the top of the GT2 tensioner slot.'
  });

  pushStep({
    id: 'seat-gt2-tensioner-block',
    phaseId: 'spine-prep',
    title: 'Seat Flush GT2 Tensioner Block (12a) & M4 Axle Bolt',
    summary: 'Drop the M4 axle bolt into 12a and push 12a flush inside 03’s -X 2.3 mm recessed pocket.',
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: ['ref_gt2_tensioner_axle', 'gt2_tensioner_block'],
    stages: [
      { id: 'ref_gt2_tensioner_axle', from: [-54, 0, 0], weight: 0.9 },
      { id: 'gt2_tensioner_block', from: [-34, 0, 0], weight: 1.0 }
    ],
    cameraDir: [-1.10, 0.38, -0.68],
    cameraFocus: 'active',
    callout: {
      tone: 'tip',
      title: '100% Flush Wet-Zone Seal',
      text: '12a’s -X flange nests 0.3 mm sub-flush inside 03’s 2.3 mm pocket so the splash shroud seals dead-flat across the rear bulkhead.'
    },
    hardware: [
      { qty: 1, label: `M4 × ${L.gt2TensAxleLenMm} mm ${L.gt2TensAxleIsShcs ? 'SHCS' : 'Hex Bolt'}` }
    ],
    instructions: [
      { text: `Drop the M4×${L.gt2TensAxleLenMm} axle bolt into the recessed -X pocket of 12a_gt2_tensioner_block (threads pointing +X).`, partIds: ['ref_gt2_tensioner_axle', 'gt2_tensioner_block'] },
      { text: 'Press 12a flush into 03_cframe_drive_spine’s -X recessed GT2 pocket with its top dimple directly under the M5 leadscrew tip.', partIds: ['gt2_tensioner_block'] }
    ],
    verify: '12a sits sub-flush on the -X face and slides vertically without snagging.'
  });

  pushStep({
    id: 'mount-gt2-idler-spacer',
    phaseId: 'spine-prep',
    title: 'Slide On GT2 Flange Spacer (12d)',
    summary: 'Slip the wide Ø18 mm stepped flange spacer onto the protruding M4 stud on the +X face of 03.',
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: ['gt2_idler_spacer'],
    stages: [
      { id: 'gt2_idler_spacer', from: [44, 0, 0], weight: 1.1 }
    ],
    cameraDir: [1.15, 0.38, -0.65],
    cameraFocus: 'active',
    hardware: [
      { qty: 0, label: 'Slides directly onto M4 axle stud', tool: true }
    ],
    instructions: [
      { text: 'Slide 12d_gt2_idler_spacer onto the +X M4 stud with its wide Ø18 mm retaining flange facing INWARD (-X) against 03 and its stepped Ø5.86 mm inner-race nose facing OUTWARD (+X).', partIds: ['gt2_idler_spacer'] }
    ],
    verify: 'The Ø18 mm flange captures 12a cleanly across the spine slot with 0.35 mm free-sliding clearance.'
  });

  pushStep({
    id: 'mount-gt2-tensioner-idler',
    phaseId: 'spine-prep',
    title: 'Snap 624ZZ into GT2 Idler (12c) & Lock Nyloc Nut',
    summary: 'Snap a 624ZZ bearing into smooth flanged idler 12c, slide onto 12d, and secure with an M4 Nyloc nut.',
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: ['ref_gt2_tensioner_bearing', 'gt2_tensioner_idler', 'ref_gt2_tensioner_axle_nut'],
    stages: [
      { id: 'ref_gt2_tensioner_bearing', from: [44, 0, 0], weight: 0.9 },
      { id: 'gt2_tensioner_idler', from: [58, 0, 0], weight: 1.0 },
      { id: 'ref_gt2_tensioner_axle_nut', from: [74, 0, 0], spin: { axis: 'z', turns: 2.0 }, weight: 0.9 }
    ],
    cameraDir: [1.18, 0.45, -0.52],
    cameraFocus: 'active',
    hardware: [
      { qty: 1, label: '624ZZ Bearing (4×13×5 mm)' },
      { qty: 1, label: 'M4 Nyloc Lock Nut' },
      { qty: 1, label: '7 mm wrench / socket', tool: true }
    ],
    instructions: [
      { text: 'Press 1× 624ZZ bearing into 12c_gt2_tensioner_idler past the snap-fit retention lip until it clicks home.', partIds: ['ref_gt2_tensioner_bearing', 'gt2_tensioner_idler'] },
      { text: 'Slide 12c onto the M4 stud against 12d’s Ø5.86 mm inner-race hub (zero shield rub!) and tighten the M4 Nyloc nut with a 7 mm socket through 12c’s widened Ø13.0/Ø11.7 mm backside tool well until snug while keeping 12a free-sliding vertically!', partIds: ['gt2_tensioner_idler', 'ref_gt2_tensioner_axle_nut'] }
    ],
    verify: '12c spins effortlessly with zero drag and glides vertically when you turn yellow knob 12b (back 12b UP for belt installation).'
  });

  // =========================================================================
  // PHASE 3 · MAIN DRIVE SHAFT & PULLEY STACK (Steps 17–22)
  // =========================================================================
  pushStep({
    id: 'insert-main-drive-shaft',
    phaseId: 'drive-shaft',
    title: 'Slide In Horizontal ABS-GF Main Drive Shaft (08e)',
    summary: 'Push horizontally-printed D-flat shaft 08e smoothly through both P_drive 608-2RS bearings in 03.',
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: ['main_drive_shaft'],
    stages: [
      { id: 'main_drive_shaft', from: [62, 0, 0], weight: 1.25 }
    ],
    cameraDir: [1.05, 0.45, 0.78],
    cameraFocus: 'active',
    callout: {
      tone: 'tip',
      title: 'Check the Molded D-Flat Lock Dimples!',
      text: 'Orient 08e_main_drive_shaft with its full-length D-flat (and two recessed M3 set-screw lock dimples near both ends) facing straight DOWN (-Z) so your collar set screws seat straight into the dimples!'
    },
    hardware: [
      { qty: 0, label: 'Hand slide-fit through both 608-2RS bearings', tool: true }
    ],
    instructions: [
      { text: 'Slide 08e_main_drive_shaft through both seated 608-2RS bearings in 03_cframe_drive_spine until the shaft protrudes symmetrically for the 60T pulley (+X) and primary drive gear (-X).', partIds: ['main_drive_shaft'] }
    ],
    verify: '08e rotates smoothly in both 608-2RS bearings with zero binding.'
  });

  pushStep({
    id: 'install-driven-pulley-spacer',
    phaseId: 'drive-shaft',
    title: 'Install Right Driven Pulley Spacer (08b)',
    summary: 'Slide 08b_driven_pulley_spacer onto the +X end of shaft 08e against the outer 608-2RS inner race.',
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: ['driven_pulley_spacer'],
    stages: [
      { id: 'driven_pulley_spacer', from: [46, 0, 0], weight: 1.1 }
    ],
    cameraDir: [1.15, 0.38, 0.55],
    cameraFocus: 'active',
    hardware: [
      { qty: 0, label: 'Slip-fit onto +X shaft end', tool: true }
    ],
    instructions: [
      { text: 'Slide 08b_driven_pulley_spacer onto the +X side of 08e_main_drive_shaft until it rests cleanly against the outer 608-2RS bearing inner race.', partIds: ['driven_pulley_spacer'] }
    ],
    verify: 'Spacer OD stays strictly inside the Ø11.75 mm 608-2RS inner-race land (zero seal rub).'
  });

  pushStep({
    id: 'install-driven-gt2-pulley',
    phaseId: 'drive-shaft',
    title: `Slide On ${params.drivenPulleyTeeth}T Driven GT2 Pulley (08)`,
    summary: `Align the D-flat bore of ${params.drivenPulleyTeeth}T pulley 08 and slide it onto the +X shaft end against spacer 08b.`,
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: ['driven_gt2_pulley'],
    stages: [
      { id: 'driven_gt2_pulley', from: [58, 0, 0], weight: 1.2 }
    ],
    cameraDir: [1.12, 0.42, 0.68],
    cameraFocus: 'active',
    hardware: [
      { qty: 0, label: 'Snug D-flat slip fit onto 08e', tool: true }
    ],
    instructions: [
      { text: `Align the D-flat bore of 08_driven_gt2_${params.drivenPulleyTeeth}t_pulley with 08e’s flat and slide it firmly against 08b_driven_pulley_spacer (flat bottom flange toward spine, small hub facing +X outward).`, partIds: ['driven_gt2_pulley'] }
    ],
    verify: '60T pulley locks positively in torsion on the D-flat with zero radial wobble.'
  });

  pushStep({
    id: 'lock-right-shaft-collar',
    phaseId: 'drive-shaft',
    title: 'Lock Right Stepped Shaft Collar (08c) with M3×8 SHCS',
    summary: 'Drop an M3 nut into right collar 08c, slide stepped nose inward against 08, and snug the M3×8 SHCS into the right shaft dimple.',
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: ['drive_shaft_collar', 'ref_shaft_collar_nut_right', 'ref_shaft_collar_screw_right'],
    stages: [
      { id: 'drive_shaft_collar', from: [64, 0, 0], weight: 1.0 },
      { id: 'ref_shaft_collar_nut_right', from: [0, 0, -28], weight: 0.8 },
      { id: 'ref_shaft_collar_screw_right', from: [0, 0, -44], spin: { axis: 'z', turns: 2.5 }, weight: 0.95 }
    ],
    cameraDir: [1.05, -0.25, 0.85],
    cameraFocus: 'active',
    callout: {
      tone: 'warning',
      title: 'Hold Off on Left Collar (08d) Until Step 33!',
      text: 'Only install the RIGHT collar (08c) now. The left collar (08d) locks OUTSIDE 03b_cframe_left_bridge after the C-loop sandwich is closed.'
    },
    hardware: [
      { qty: 1, label: 'M3 × 8 mm Socket Head Cap Screw (SHCS)' },
      { qty: 1, label: 'M3 Standard Hex Nut' },
      { qty: 1, label: '2.5 mm hex / Allen key', tool: true }
    ],
    instructions: [
      { text: 'Orient 08c_drive_shaft_collar_right with its stepped Ø11.3 mm nose facing INWARD (-X) against the 60T pulley hub and slide onto the +X shaft tip.', partIds: ['drive_shaft_collar'] },
      { text: 'Drop 1× M3 standard hex nut into 08c’s top-drop captive nut slot.', partIds: ['ref_shaft_collar_nut_right'] },
      { text: 'Thread the M3×8 SHCS straight into the molded right D-flat lock dimple on 08e_main_drive_shaft and tighten snug — zero CA glue needed!', partIds: ['ref_shaft_collar_screw_right'] }
    ],
    verify: 'Right stack (outer bearing → 08b → 08 → 08c) has zero axial play and spins smoothly.'
  });

  pushStep({
    id: 'install-primary-drive-gear',
    phaseId: 'drive-shaft',
    title: `Slide On ${kin.driveBeltTeeth}T Toothed Primary Drive Gear (07)`,
    summary: `Align the D-flat bore of exterior toothed gear 07 and slide it onto the -X shaft end with its integral hub toward the spine.`,
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: ['primary_belt_drive_pulley'],
    stages: [
      { id: 'primary_belt_drive_pulley', from: [-54, 0, 0], weight: 1.2 }
    ],
    cameraDir: [-1.12, 0.42, 0.65],
    cameraFocus: 'active',
    hardware: [
      { qty: 0, label: 'Snug D-flat slip fit onto -X shaft end', tool: true }
    ],
    instructions: [
      { text: `Slide 07_primary_belt_drive_pulley onto the -X end of 08e_main_drive_shaft with its integral +X standoff hub facing INWARD toward the spine’s inner 608-2RS bearing!`, partIds: ['primary_belt_drive_pulley'] }
    ],
    verify: 'Spinning 08 on the +X side solidly turns toothed gear 07 on the -X side with zero play.'
  });

  pushStep({
    id: 'install-drive-pulley-left-spacer',
    phaseId: 'drive-shaft',
    title: 'Install Drive Gear Left Outboard Spacer (07b)',
    summary: 'Slide 07b_drive_pulley_left_spacer onto the -X shaft tip to bridge between 07 and 03b’s outboard 608-2RS bearing.',
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: ['drive_pulley_left_spacer'],
    stages: [
      { id: 'drive_pulley_left_spacer', from: [-52, 0, 0], weight: 1.1 }
    ],
    cameraDir: [-1.18, 0.32, 0.55],
    cameraFocus: 'active',
    hardware: [
      { qty: 0, label: 'Slip-fit onto -X shaft end', tool: true }
    ],
    instructions: [
      { text: 'Slide 07b_drive_pulley_left_spacer onto the -X end of 08e_main_drive_shaft seated cleanly against the left face of 07_primary_belt_drive_pulley.', partIds: ['drive_pulley_left_spacer'] }
    ],
    verify: 'Shaft tip extends cleanly past 07b ready to engage 03b’s outboard bearing in Phase 4.'
  });

  // =========================================================================
  // PHASE 4 · PRIMARY C-BELT, IDLERS, RAILS & BLADE SANDWICH (Steps 23–33)
  // =========================================================================
  const rightIdlerSpacerIds = kin.useIdlerBushing
    ? idRange('idler_bushing_', 8)
    : idRange('idler_spacer_', 8);
  const leftIdlerSpacerIds = kin.useIdlerBushing
    ? idRange('idler_cap_washer_', 8)
    : idRange('idler_left_spacer_', 8);

  pushStep({
    id: 'insert-idler-and-vguide-bolts',
    phaseId: 'c-loop',
    title: 'Insert All 12× Idler & V-Guide Axle Bolts from +X',
    summary: 'Seat all 8× P1–P8 idler bolts and 4× G1–G4 V-guide bolts into 03’s +X captive hex pockets (tape across back, then lay 03 flat!).',
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: [...idRange('ref_idler_bolt_', 8), ...idRange('ref_vguide_bolt_', 4)],
    stages: [
      { ids: idRange('ref_idler_bolt_', 8), from: [46, 0, 0], stagger: 0.18 },
      { ids: idRange('ref_vguide_bolt_', 4), from: [46, 0, 0], stagger: 0.22 }
    ],
    cameraDir: [1.15, 0.30, 0.55],
    cameraFocus: 'all',
    callout: {
      tone: 'tip',
      title: 'Pro Builder Trick: Painter’s Tape + Gravity Layup!',
      text: 'After dropping all 12 hex heads into 03’s +X anti-rotation pockets, press a couple strips of masking tape over the +X face and lay 03 flat (+X down, -X UP) on the bench so gravity holds every bushing, roller, belt, and rail in place!'
    },
    hardware: [
      { qty: 8, label: `M${L.idlerDia} × ${L.idlerBoltLenMm} mm Hex Head Bolts (P1–P8 smooth idlers, incl. through 04 at P5)` },
      { qty: 4, label: `M4 × ${L.m4DoubleShearLenMm} mm Hex Head Bolts (G1–G4 radial V-guide slots)` },
      { qty: 1, label: 'Masking / painter’s tape strips', tool: true }
    ],
    instructions: [
      { text: `Insert 8× M${L.idlerDia}×${L.idlerBoltLenMm} Hex bolts from the +X captive hex pockets at stations P1–P8 (inserting P5’s bolt through 04_upper_tensioner_block).`, partIds: idRange('ref_idler_bolt_', 8) },
      { text: `Insert 4× M4×${L.m4DoubleShearLenMm} Hex bolts from the +X radial hex slots at V-guide stations G1–G4, tape across the +X heads, and lay 03 flat with all 12 studs pointing straight UP!`, partIds: idRange('ref_vguide_bolt_', 4) }
    ],
    verify: 'All 12 hex bolt heads sit fully seated anti-rotation in 03’s +X pockets with studs pointing evenly toward -X.'
  });

  pushStep({
    id: 'stack-right-idler-bushings',
    phaseId: 'c-loop',
    title: kin.useIdlerBushing
      ? 'Stack All 8× Right Stepped Idler Bushings (10a · P1–P8)'
      : 'Stack All 8× Right Idler Inner-Race Standoffs (10 · P1–P8)',
    summary: 'Drop each right idler bushing onto its matching P1–P8 bolt — placing slurry shields on P2/P3 and the HEX flange on P5!',
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: rightIdlerSpacerIds,
    stages: [
      { ids: rightIdlerSpacerIds, from: [-42, 0, 0], stagger: 0.24 }
    ],
    cameraDir: [-1.18, 0.25, 0.45],
    cameraFocus: 'all',
    callout: {
      tone: 'warning',
      title: 'Match the 3 Special Stations Before Stacking!',
      text: kin.useIdlerBushing
        ? '10a_p2 & 10a_p3 have wide labyrinth slurry shields for the submerged bottom sump (P2, P3); 10a_p5 has an unmistakable 6-sided HEX flange (0.35 mm shorter so P5 tensioner 04 glides freely!).'
        : '10_p5 has a 6-sided HEX base (0.35 mm shorter) so 04_upper_tensioner_block slides cleanly without binding.'
    },
    hardware: [
      { qty: 0, label: 'Slip-fit onto P1–P8 axle studs', tool: true }
    ],
    instructions: [
      { text: 'Drop the 5 standard round-flange bushings (P1, P4, P6, P7, P8) onto their bolts with the wide flange seated against 03’s -X face.', partIds: [rightIdlerSpacerIds[0], rightIdlerSpacerIds[3], rightIdlerSpacerIds[5], rightIdlerSpacerIds[6], rightIdlerSpacerIds[7]] },
      { text: 'Drop the 2 wide slurry-shield bushings onto bottom wet-sump stations P2 & P3 (shield flange against 03).', partIds: [rightIdlerSpacerIds[1], rightIdlerSpacerIds[2]] },
      { text: 'Drop the distinctive 6-sided HEX-flange bushing onto top tensioner station P5 (against 04_upper_tensioner_block).', partIds: [rightIdlerSpacerIds[4]] }
    ],
    verify: 'Every bushing sits flat against 03 (or 04 at P5) with slurry shields on P2/P3 and HEX flange on P5.'
  });

  const useSymIdler = Boolean(kin.symIdler && kin.symIdler.enabled);
  const rightFlangeIds = useSymIdler ? idRange('idler_right_flange_p', 8) : [];
  const idlerBearingAndWheelStages = [];
  for (let i = 1; i <= 8; i++) {
    const pids = useSymIdler
      ? [`ref_bearing_idler_${i}`, `idler_right_flange_p${i}`, `belt_idler_p${i}`]
      : [`ref_bearing_idler_${i}`, `belt_idler_p${i}`];
    idlerBearingAndWheelStages.push({
      parallelIds: pids,
      from: (pid) => pid.startsWith('ref_bearing') ? [-36, 0, 0] : (pid.startsWith('idler_right_flange') ? [-46, 0, 0] : [-56, 0, 0]),
      label: `Symmetric 90° Idler P${i} + ${params.bearingName}`,
      weight: 0.48,
      gap: 0.05,
      trailIds: [`belt_idler_p${i}`]
    });
  }

  pushStep({
    id: 'mount-smooth-idlers-p1-p8',
    phaseId: 'c-loop',
    title: useSymIdler
      ? 'Assemble Symmetric 90° Idlers (09a–h + 09i Flanges) & Mount'
      : 'Snap Bearings & Mount All 8× Smooth Idlers (09a–09h)',
    summary: useSymIdler
      ? `Snap one ${params.bearingName} into each smooth idler (09a–09h), click on the flat 09i +X right flange ring (exact 6.30 mm vertical belt track!), and mount P1–P8.`
      : `Snap one ${params.bearingName} past the retention lip of each flanged idler (P1–P8) and drop them sequentially onto the 8 bushings.`,
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: [...idRange('ref_bearing_idler_', 8), ...rightFlangeIds, ...idRange('belt_idler_p', 8)],
    stages: idlerBearingAndWheelStages,
    cameraDir: [-1.15, 0.35, 0.62],
    cameraFocus: 'all',
    ...(useSymIdler
      ? {
          callout: {
            tone: 'tip',
            title: 'Zero Belt Wander: Dead-Vertical 90° Flanges on BOTH Sides!',
            text: 'Snapping flat ring 09i onto the +X spigot after seating the 608-2RS eliminates the 45° belt-climb ramp, locks the 6.0 mm belt within ±0.15 mm of centerline, AND hoop-locks the bearing retention lip!'
          }
        }
      : {}),
    hardware: [
      { qty: 8, label: `${params.bearingName} Sealed Bearings (8×22×7 mm, dead-centered snap-fit into 09a–09h)` }
    ],
    instructions: [
      { text: `Press 1× ${params.bearingName} squarely into each of the 8 ABS Black smooth idlers (09a–09h) past the 45° snap-fit retention lip until each clicks home!`, partIds: idRange('ref_bearing_idler_', 8) },
      ...(useSymIdler
        ? [{ text: 'Press each flat snap-on right flange ring (09i_p1–p8) straight down onto the +X spigot until it clicks flush against the belt shoulder, creating symmetric 90° vertical flanges on BOTH sides!', partIds: rightFlangeIds }]
        : []),
      { text: 'Drop all 8 pre-assembled idlers (09a–09h) onto stations P1 through P8 with the snap-on 09i right flange facing INWARD (+X toward the spine bushings)!', partIds: idRange('belt_idler_p', 8) }
    ],
    verify: 'Every single idler (P1–P8) spins freely with symmetric dead-vertical 90° flanges and zero rub against the spine wall.'
  });

  const vGuideStages = [
    { ids: idRange('vguide_spacer_', 4), from: [-34, 0, 0], stagger: 0.25 }
  ];
  for (let i = 1; i <= 4; i++) {
    vGuideStages.push({
      parallelIds: [`ref_vguide_bearing_${i}`, `vguide_roller_${i}`],
      from: (pid) => pid.startsWith('ref_vguide') ? [-40, 0, 0] : [-58, 0, 0],
      label: `TPU V-Guide G${i} + 624ZZ`,
      weight: 0.56,
      gap: 0.06,
      trailIds: [`vguide_roller_${i}`]
    });
  }

  pushStep({
    id: 'mount-tpu-vguides-g1-g4',
    phaseId: 'c-loop',
    title: 'Mount Right V-Guide Sleeves (18a–d) & TPU Rollers (17a–d)',
    summary: 'Drop 4× identical wide-flange sleeves onto G1–G4, snap 624ZZ bearings into the 4 red TPU V-tires, and stack them on.',
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: [
      ...idRange('vguide_spacer_', 4),
      ...idRange('ref_vguide_bearing_', 4),
      ...idRange('vguide_roller_', 4)
    ],
    stages: vGuideStages,
    cameraDir: [-1.10, 0.20, 0.72],
    cameraFocus: 'active',
    callout: {
      tone: 'tip',
      title: 'All 8 V-Guide Sleeves (18a–18h) Are 100% Identical!',
      text: 'Each 624ZZ sits dead-centered on X = 0 inside its TPU tire, so any 4 sleeves go on the right now (wide flange against spine spanning the radial slot!) and the other 4 go on the left in Step 30.'
    },
    hardware: [
      { qty: 4, label: '624ZZ Bearings (4×13×5 mm, thumb-snap into TPU 17a–17d)' }
    ],
    instructions: [
      { text: `Drop 4× wide-flange sleeves (18a–18d) onto bolts G1–G4 with the wide Ø${(kin.vGuideSleeve?.flangeDia || 16.5).toFixed(1)} mm flange seated flat against 03 spanning each radial slot.`, partIds: idRange('vguide_spacer_', 4) },
      { text: 'Thumb-snap 1× 624ZZ bearing into each red TPU V-guide tire (17a–17d) past the deep elastomeric retention lip until clicked home, then drop G1–G4 onto the sleeves.', partIds: [...idRange('ref_vguide_bearing_', 4), ...idRange('vguide_roller_', 4)] }
    ],
    verify: 'All 4 red TPU V-guides spin freely on their 624ZZ bearings with zero shield rub.'
  });

  const railBoltLenMm = kin.beltGuideRails?.m4Recess?.boltLen || 20;
  const kCount = kin.bladeKeepers?.stations?.length || 0;
  const kBoltLenMm = kin.bladeKeepers?.m3BoltLen || 12;
  const keeperBoltIds = kCount > 0 ? idRange('ref_keeper_bolt_', kCount) : [];
  const keeperBearingIds = kCount > 0 ? idRange('ref_keeper_bearing_', kCount) : [];
  const keeperRollerIds = kCount > 0 ? idRange('keeper_roller_', kCount) : [];
  const keeperRightSleeveIds = kCount > 0 ? idRange('keeper_spacer_right_', kCount) : [];
  const keeperLeftSleeveIds = kCount > 0 ? idRange('keeper_spacer_left_', kCount) : [];
  const keeperNutIds = kCount > 0 ? idRange('ref_keeper_nut_', kCount) : [];

  pushStep({
    id: 'mount-main-belt-guide-rails',
    phaseId: 'c-loop',
    title: `Pre-Load M3 Bolts & Key Stepped Arches (19a, 19c) on 5× M4×${railBoltLenMm}`,
    summary: `Pre-load ${kCount}× M3×${kBoltLenMm} Hex bolts into 19a/19c’s sub-flush +X slots, seat 5× M4×${railBoltLenMm} bolts in 03, and press stepped arches 19a & 19c onto 03’s curved arc keys.`,
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: [
      ...idRange('ref_rail_bolt_', 5),
      ...keeperBoltIds,
      'belt_guide_rail_lower_main',
      'belt_guide_rail_upper_main'
    ],
    stages: [
      { ids: idRange('ref_rail_bolt_', 5), from: [40, 0, 0], stagger: 0.18 },
      ...(kCount > 0 ? [{ ids: keeperBoltIds, from: [-34, 0, 0], stagger: 0.18 }] : []),
      { id: 'belt_guide_rail_lower_main', from: [-46, 0, 0], weight: 0.95 },
      { id: 'belt_guide_rail_upper_main', from: [-46, 0, 0], weight: 0.95 }
    ],
    cameraDir: [-1.15, 0.15, 0.55],
    cameraFocus: 'active',
    callout: {
      tone: 'tip',
      title: 'Pre-Load K1–K4 M3×12 Bolts BEFORE Pressing Arches onto 03!',
      text: `Drop ${kCount}× M3×${kBoltLenMm} Hex bolts into the recessed +X anti-rotation slots on the back of 19a & 19c first (a tiny strip of tape keeps them seated). All heads sit 0.60 mm sub-flush against frozen 03!`
    },
    hardware: [
      { qty: 5, label: `M4 × ${railBoltLenMm} mm Hex Head Bolts (L1–L3 lower, U1–U2 upper; M4×${L.m4DoubleShearLenMm} also fits)` },
      ...(kCount > 0 ? [{ qty: kCount, label: `M3 × ${kBoltLenMm} mm Hex Head Bolts (pre-loaded sub-flush into 19a/19c K1–K${kCount} radial slots!)` }] : [])
    ],
    instructions: [
      { text: `Insert 5× M4×${railBoltLenMm} Hex bolts from the +X captive hex pockets at L1–L3 (lower sump) and U1–U2 (upper arch).`, partIds: idRange('ref_rail_bolt_', 5) },
      ...(kCount > 0 ? [{ text: `Drop ${kCount}× M3×${kBoltLenMm} Hex bolts into the recessed +X anti-rotation slots on the back of 19a (K1, K2) and 19c (K3${kCount > 3 ? ', K4' : ''}) with shanks pointing -X, pushed to the inner end of each slot.`, partIds: keeperBoltIds }] : []),
      { text: 'Press 19a_lower_belt_guide_rail (stepped blade-keeper lips + P1/P4 bridges UP!) over L1–L3 straight onto 03’s two lower curved arc keys.', partIds: ['belt_guide_rail_lower_main'] },
      { text: 'Press 19c_upper_belt_guide_rail (stepped blade-keeper lips + P4/P6 bridges UP!) over U1–U2 straight onto 03’s two upper curved arc keys.', partIds: ['belt_guide_rail_upper_main'] }
    ],
    verify: 'Both stepped arches sit dead-flush against 03 with all 5 M4 studs and all M3 K-roller studs protruding cleanly.'
  });

  if (kCount > 0) {
    const kStages = [
      { ids: keeperRightSleeveIds, from: [-34, 0, 0], stagger: 0.18 }
    ];
    for (let i = 1; i <= kCount; i++) {
      kStages.push({
        parallelIds: [`ref_keeper_bearing_${i}`, `keeper_roller_${i}`, `keeper_spacer_left_${i}`],
        from: (pid) => pid.startsWith('ref_keeper_bearing') ? [-40, 0, 0] : (pid.startsWith('keeper_spacer_left') ? [-64, 0, 0] : [-52, 0, 0]),
        label: `623ZZ Keeper K${i} + Sleeves`,
        weight: 0.56,
        gap: 0.06,
        trailIds: [`keeper_roller_${i}`]
      });
    }
    pushStep({
      id: 'mount-arch-keeper-rollers',
      phaseId: 'c-loop',
      title: `Mount ${kCount}× 623ZZ Arch Keeper Rollers (17e–17${String.fromCharCode(100 + kCount)}) & Stepped Sleeves (18i–18${String.fromCharCode(104 + kCount * 2)})`,
      summary: `Drop 4× wide-flange M3 sleeves onto 19a/19c’s studs, snap ${kCount}× on-hand 623ZZ bearings into TPU tires 17e–17${String.fromCharCode(100 + kCount)}, and top with 4× left sleeves.`,
      subassemblyLabel: 'C-Frame Bench Sub-Assembly',
      scope: 'cframe',
      activeIds: [...keeperRightSleeveIds, ...keeperBearingIds, ...keeperRollerIds, ...keeperLeftSleeveIds],
      stages: kStages,
      cameraDir: [-1.12, 0.22, 0.65],
      cameraFocus: 'active',
      callout: {
        tone: 'tip',
        title: 'All 8 M3 Sleeves (18i–18p) Are 100% Identical & Slide Smoothly!',
        text: 'Each stepped sleeve spans squarely across the 3.4 mm M3 slot with its wide Ø6.7 mm base while clamping ONLY the Ø5.0 mm 623ZZ inner race across the full ±1.5 mm adjustment stroke!'
      },
      hardware: [
        { qty: kCount, label: '623ZZ Bearings (3×10×4 mm, from on-hand kit — thumb-snap into TPU 17e–17h)' }
      ],
      instructions: [
        { text: `Drop ${kCount}× stepped M3 sleeves (wide flange against 19a/19c!) onto the M3×${kBoltLenMm} studs at K1–K${kCount}.`, partIds: keeperRightSleeveIds },
        { text: `Thumb-snap 1× 623ZZ (3×10×4 mm) bearing into each compact red TPU V-guide tire (17e–17${String.fromCharCode(100 + kCount)}), drop onto the M3 studs, and stack the remaining ${kCount}× M3 sleeves (stepped nose INWARD against the 623ZZ inner race!), slid inward so the blade drops in easily!`, partIds: [...keeperBearingIds, ...keeperRollerIds, ...keeperLeftSleeveIds] }
      ],
      verify: 'All 4 compact TPU keeper rollers spin freely on their 623ZZ bearings with zero drag against the arch walls.'
    });
  }

  pushStep({
    id: 'route-flipped-primary-c-belt',
    phaseId: 'c-loop',
    title: `Route Flipped GT2-${kin.nominalPrimaryBeltMm}mm Primary C-Belt`,
    summary: 'Lay the flipped primary belt inside guide rails 19a & 19c, wrapping smooth-side-in on all 8 smooth idlers and toothed-side-in on exterior 07 P_drive.',
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: ['ref_primary_c_belt'],
    stages: [
      { id: 'ref_primary_c_belt', from: [-64, 0, 0], weight: 1.4 }
    ],
    cameraDir: [-1.18, 0.25, 0.48],
    cameraFocus: 'all',
    callout: {
      tone: 'danger',
      title: 'CRITICAL: Primary C-Belt Runs FLIPPED Inside-Out!',
      text: 'TOOTHED + BLADE-SLITTED face points OUTWARD (cradling the blade along the inner C-arc and meshing ~226° into exterior toothed 07 P_drive!). SMOOTH fiberglass back faces INWARD rolling silently across all 8 smooth idlers (P1–P8)!'
    },
    hardware: [
      { qty: 1, label: `Flipped GT2-${kin.nominalPrimaryBeltMm}mm Primary C-Loop Drive Belt (6 mm wide, center blade slit on toothed face)` }
    ],
    instructions: [
      { text: 'Confirm P5 tensioner (05) is backed all the way down so P5 gives maximum slack.' },
      { text: 'Route the flipped C-belt cleanly inside 19a & 19c around the single-pass loop: P1 → through 19a → P4 → through 19c → P6 → over P5 → over P7 → CCW around exterior toothed 07 P_drive → under P8 → P3 → P2 → back to P1!', partIds: ['ref_primary_c_belt'] }
    ],
    verify: 'Every GT2 tooth meshes cleanly into 07_primary_belt_drive_pulley and the belt sits squarely inside 19a & 19c.'
  });

  pushStep({
    id: 'nest-diamond-ring-blade',
    phaseId: 'c-loop',
    title: `Nest Ø${params.bladeOD.toFixed(1)} mm Diamond Ring Blade`,
    summary: 'Seat the open-center diamond ring blade straight into the primary C-belt’s center slit inside the 4 red TPU V-guides.',
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: ['ref_diamond_blade'],
    stages: [
      { id: 'ref_diamond_blade', from: [-74, 0, 0], weight: 1.35 }
    ],
    cameraDir: [-1.05, 0.28, 0.85],
    cameraFocus: 'active',
    hardware: [
      { qty: 1, label: `Ø${params.bladeOD.toFixed(1)} × ${params.bladeThickness.toFixed(2)} mm Diamond Ring Blade` }
    ],
    instructions: [
      { text: 'Carefully lower the diamond ring blade straight into the belt’s center slit along the ~277° inner C-arc (P1 → P4 → P6).', partIds: ['ref_diamond_blade'] },
      { text: 'Confirm all 4 red TPU V-guide rollers (G1–G4) sit cleanly inside the blade’s inner rim with small clearance.', partIds: ['ref_diamond_blade'] }
    ],
    verify: 'Blade sits concentrically in the C-belt slit with its front vertical cutting chord clear inside the open C-throat.'
  });

  pushStep({
    id: 'stack-left-spacers-and-sleeves',
    phaseId: 'c-loop',
    title: 'Stack Left Idler Spacers (10b ×8) & Left V-Guide Sleeves (18e–h)',
    summary: 'Drop all 8 left idler spacers (slurry shields on P2 & P3!) and 4 left V-guide sleeves onto the protruding M4 studs.',
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: [...leftIdlerSpacerIds, ...idRange('vguide_left_spacer_', 4)],
    stages: [
      { ids: leftIdlerSpacerIds, from: [-42, 0, 0], stagger: 0.18 },
      { ids: idRange('vguide_left_spacer_', 4), from: [-42, 0, 0], stagger: 0.22 }
    ],
    cameraDir: [-1.18, 0.30, 0.55],
    cameraFocus: 'all',
    callout: {
      tone: 'warning',
      title: 'Slurry Shields on Bottom P2 & P3!',
      text: 'Make sure the 2 wide-flange slurry-shield left spacers (10b_p2 & 10b_p3) go on bottom submerged idlers P2 & P3 with the wide shield facing outward toward 03b!'
    },
    hardware: [
      { qty: 0, label: 'Slip-fit onto P1–P8 & G1–G4 studs', tool: true }
    ],
    instructions: [
      { text: 'Drop all 8 left idler spacers (10b — wide slurry-shield spacers on P2 & P3!) onto the P1–P8 studs so each passes cleanly inside the idler bore onto the 608-2RS inner race.', partIds: leftIdlerSpacerIds },
      { text: 'Drop the remaining 4 identical wide-flange sleeves (18e–18h) onto G1–G4 with the stepped Ø5.86 mm nose INWARD against the 624ZZ inner race and wide flange OUTWARD toward 03b!', partIds: idRange('vguide_left_spacer_', 4) }
    ],
    verify: 'Every left spacer seats strictly against its bearing inner race with zero rub against seals or TPU tires.'
  });

  pushStep({
    id: 'snap-belt-guide-rail-caps',
    phaseId: 'c-loop',
    title: `Bolt Stepped Arch Caps Shut (19b, 19d + 5× M4 & ${kCount}× M3 Sub-Flush Nuts)`,
    summary: `Drop 19b & 19d onto 19a & 19c, lock the 5× recessed M4 nuts, then slide K1–K${kCount} gently against the real blade and lock their ${kCount}× sub-flush M3 nuts BEFORE adding 03b!`,
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: [
      'belt_guide_rail_lower_cap',
      'belt_guide_rail_upper_cap',
      ...idRange('ref_rail_nut_', 5),
      ...keeperNutIds
    ],
    stages: [
      { id: 'belt_guide_rail_lower_cap', from: [-48, 0, 0], weight: 0.9 },
      { id: 'belt_guide_rail_upper_cap', from: [-48, 0, 0], weight: 0.9 },
      { ids: idRange('ref_rail_nut_', 5), from: [-72, 0, 0], spin: { axis: 'z', turns: 2.0 }, stagger: 0.20 },
      ...(kCount > 0 ? [{ ids: keeperNutIds, from: [-70, 0, 0], spin: { axis: 'z', turns: 2.0 }, stagger: 0.20 }] : [])
    ],
    cameraDir: [-1.12, 0.20, 0.68],
    cameraFocus: 'active',
    callout: {
      tone: 'tip',
      title: '316° Stepped Corridor + 8× Rollers Locked BEFORE Installing 03b!',
      text: `All 5× M4 hex nuts (0.60 mm sub-flush) and ${kCount}× M3 hex nuts (1.10 mm sub-flush) sit completely inside 19b/19d’s recessed pockets! Slide K1–K${kCount} radially outward until each TPU V-roller lightly kisses the real blade snug into the belt groove, then tighten all M3 nuts before lowering frozen 03b.`
    },
    hardware: [
      { qty: 5, label: 'M4 Standard Hex Nuts (3.0 mm thick, recessed sub-flush in 19b & 19d)' },
      ...(kCount > 0 ? [{ qty: kCount, label: `M3 Standard Hex Nuts (2.3 mm thick, recessed sub-flush in 19b/19d K1–K${kCount} slots)` }] : []),
      { qty: 1, label: '7 mm 6-point socket & 5.5 mm nut driver / socket', tool: true }
    ],
    instructions: [
      { text: 'Drop 19b_lower_belt_guide_cap over bolts L1–L3 & K1–K2 so its recessed rabbet locks onto 19a’s step-lap tongues and its stepped ±1.255 mm blade-keeper lip closes cleanly across P1 & P4.', partIds: ['belt_guide_rail_lower_cap'] },
      { text: 'Drop 19d_upper_belt_guide_cap over bolts U1–U2 & K3–K4 locking onto 19c, sealing the continuous 316° stepped blade corridor across P4 & P6!', partIds: ['belt_guide_rail_upper_cap'] },
      { text: 'Zip 5× M4 standard hex nuts onto L1–L3 & U1–U2 inside 19b/19d’s Ø12.0 mm socket pockets with your 7 mm socket until snug (0.60 mm sub-flush).', partIds: idRange('ref_rail_nut_', 5) },
      ...(kCount > 0 ? [{ text: `Slide each K1–K${kCount} 623ZZ keeper roller radially outward in its ±1.5 mm slot until its TPU V-groove lightly kisses the diamond blade snug into the belt groove, then tighten the ${kCount}× M3 hex nuts sub-flush (5.5 mm socket)!`, partIds: keeperNutIds }] : [])
    ],
    verify: 'Both arches are bolted shut with all 5 M4 and 4 M3 nuts sub-flush; the blade rotates freely by hand while staying 100% locked in the belt groove.'
  });

  pushStep({
    id: 'close-left-axle-bridge',
    phaseId: 'c-loop',
    title: 'Close Left Axle Bridge (03b) & Torque 12× M4 Nyloc Nuts',
    summary: `Snap the outboard ${params.bearingName} into 03b, lower 03b over the 12 double-shear bolts & drive shaft, and zip all 12 M4 Nyloc nuts snug.`,
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: [
      'ref_bearing_drive_left',
      'cframe_left_bridge',
      ...idRange('ref_idler_nut_', 8),
      ...idRange('ref_vguide_nut_', 4)
    ],
    stages: [
      { id: 'ref_bearing_drive_left', from: [-72, 0, 0], weight: 0.75 },
      { id: 'cframe_left_bridge', from: [-62, 0, 0], weight: 1.15 },
      { ids: [...idRange('ref_idler_nut_', 8), ...idRange('ref_vguide_nut_', 4)], from: [-84, 0, 0], spin: { axis: 'z', turns: 1.5 }, stagger: 0.08, itemWeight: 0.36 }
    ],
    cameraDir: [-1.18, 0.38, 0.65],
    cameraFocus: 'all',
    callout: {
      tone: 'tip',
      title: 'Seat G1–G4 Against Inner Slot Stops & Wait to Lock P5',
      text: `Your Ø11 mm 7 mm socket fits cleanly inside all Ø14 mm recessed pockets. With both arches already bolted shut, only 12 studs pass through 03b! At the default Ø${(kin.vGuideRootR * 2).toFixed(1)} mm groove V-guides, seat G1–G4 against the inner end of their ±2 mm radial slots, and leave P5’s Nyloc slightly loose until Step 33’s tensioning!`
    },
    hardware: [
      { qty: 1, label: `${params.bearingName} Sealed Bearing (snaps into 03b outboard P_drive pocket)` },
      { qty: 12, label: `M${L.idlerDia}/M4 Nyloc Lock Nuts (8× idlers + 4× V-guides)` },
      { qty: 1, label: '7 mm 6-point socket (Ø11 mm OD)', tool: true }
    ],
    instructions: [
      { text: `Press 1× ${params.bearingName} bearing into 03b_cframe_left_bridge’s outboard P_drive pocket past the snap-fit retention lip until it clicks home.`, partIds: ['ref_bearing_drive_left', 'cframe_left_bridge'] },
      { text: 'Lower 03b_cframe_left_bridge straight down over the 12 protruding double-shear studs (P1–P8 & G1–G4) and the left end of 08e_main_drive_shaft.', partIds: ['cframe_left_bridge'] },
      { text: 'Zip all 12× M4 Nyloc nuts into the Ø14 mm pockets with a 7 mm socket (tightening P1–P4, P6–P8 & inner-seated G1–G4 firmly; leaving P5 finger-snug for Step 33).', partIds: [...idRange('ref_idler_nut_', 8), ...idRange('ref_vguide_nut_', 4)] }
    ],
    verify: 'Double-shear sandwich feels rock-solid and the left tip of 08e_main_drive_shaft protrudes cleanly from 03b’s outboard bearing.'
  });

  pushStep({
    id: 'lock-left-shaft-collar',
    phaseId: 'c-loop',
    title: 'Lock Left Shaft Collar (08d) & Tension Primary C-Belt',
    summary: 'Slide stepped collar 08d onto the left shaft tip, lock the M3×8 SHCS into the left D-flat dimple, and tension the C-belt via 05.',
    subassemblyLabel: 'C-Frame Bench Sub-Assembly',
    scope: 'cframe',
    activeIds: ['drive_shaft_left_collar', 'ref_shaft_collar_nut_left', 'ref_shaft_collar_screw_left'],
    stages: [
      { id: 'drive_shaft_left_collar', from: [-54, 0, 0], weight: 0.95 },
      { id: 'ref_shaft_collar_nut_left', from: [0, 0, -28], weight: 0.75 },
      { id: 'ref_shaft_collar_screw_left', from: [0, 0, -44], spin: { axis: 'z', turns: 2.5 }, weight: 0.95 }
    ],
    cameraDir: [-1.08, -0.20, 0.85],
    cameraFocus: 'active',
    spinDemo: true,
    callout: {
      tone: 'tip',
      title: 'Step-Nose Presses ONLY the Rotating Inner Race!',
      text: 'Orient 08d with its stepped Ø11.3 mm nose facing INWARD (+X) so it reaches inside 03b’s snap-fit collar to contact ONLY the 608-2RS inner race (zero outer-race or housing friction!).'
    },
    hardware: [
      { qty: 1, label: 'M3 × 8 mm Socket Head Cap Screw (SHCS)' },
      { qty: 1, label: 'M3 Standard Hex Nut' },
      { qty: 1, label: '2.5 mm Allen key & 7 mm socket', tool: true }
    ],
    instructions: [
      { text: 'Slide 08d_drive_shaft_collar_left (stepped nose INWARD +X!) onto the left shaft tip, drop in the M3 hex nut, and tighten the M3×8 SHCS squarely into the left molded D-flat lock dimple!', partIds: ['drive_shaft_left_collar', 'ref_shaft_collar_nut_left', 'ref_shaft_collar_screw_left'] },
      { text: 'Turn 05_tensioner_knob CW until the primary C-belt is taut and tracks straight, then snug P5’s M4 Nyloc nut in 03b.' },
      { text: 'Spin the 60T pulley by hand — verify the entire C-loop, all 8 smooth idlers, and the diamond ring blade spin smoothly and silently! (Click "Spin Test" above to preview!)' }
    ],
    verify: 'Zero axial shaft play, zero bearing drag, and smooth hand-spun blade tracking across all 8 idlers.'
  });

  // =========================================================================
  // PHASE 5 · FRAME MARRIAGE & 775 MOTOR DRIVE (Steps 34–39)
  // =========================================================================
  const cframeSubassemblyList = Array.from(scopes.cframe);

  pushStep({
    id: 'marry-cframe-to-base',
    phaseId: 'marriage',
    title: 'Drop C-Frame into Base Mortises & Lock Cross-Bolts',
    summary: 'Lower the entire completed C-Frame straight down into 01b’s 34 mm mortise sockets and lock all 3 split-entry horizontal cross-bolts.',
    subassemblyLabel: 'Main Machine Assembly',
    scope: 'full',
    activeIds: [
      'ref_mortise_cross_bolt_1',
      'ref_mortise_cross_bolt_2',
      'ref_mortise_cross_bolt_3'
    ],
    highlightIds: [
      ...cframeSubassemblyList,
      'ref_mortise_cross_bolt_1',
      'ref_mortise_cross_bolt_2',
      'ref_mortise_cross_bolt_3'
    ],
    stages: [
      {
        parallelIds: cframeSubassemblyList,
        from: [0, 0, 56],
        label: 'Completed C-Frame Sub-Assembly',
        weight: 1.45,
        trailIds: ['cframe_drive_spine', 'cframe_left_bridge']
      },
      { id: 'ref_mortise_cross_bolt_1', from: [-54, 0, 0], spin: { axis: 'z', turns: 2.0 }, weight: 0.85 },
      { ids: ['ref_mortise_cross_bolt_2', 'ref_mortise_cross_bolt_3'], from: [54, 0, 0], spin: { axis: 'z', turns: 2.0 }, stagger: 0.35 }
    ],
    cameraDir: [1.08, 0.58, -0.92],
    cameraFocus: 'all',
    callout: {
      tone: 'tip',
      title: 'Split-Entry Cross-Bolt Lengths (Verified 0.10 mm Fit!)',
      text: `Left flat wall takes 1× M${L.boltSize}×${L.crossLeftLenMm} SHCS into 03b’s left tenon; Right flat wall takes 2× M${L.boltSize}×${L.crossRightLenMm} SHCS into 03’s spine tenon.`
    },
    hardware: [
      { qty: 1, label: `M${L.boltSize} × ${L.crossLeftLenMm} mm SHCS (enters from LEFT flat wall into 03b)` },
      { qty: 2, label: `M${L.boltSize} × ${L.crossRightLenMm} mm SHCS (enter from RIGHT flat wall into 03)` },
      { qty: 1, label: '3 mm hex / Allen key', tool: true }
    ],
    instructions: [
      { text: 'Peel off any temporary painter’s tape from 03’s +X face and verify the 3 pre-loaded mortise nuts in 01b are seated at the bottom of their slots.' },
      { text: 'Lower the entire C-Frame assembly straight DOWN (-Z) into 01b’s dual 34 mm mortise sockets while guiding the bottom of 03/03b (under P2) smoothly into 01’s integral sump-floor cradle!' },
      { text: `Thread 1× M${L.boltSize}×${L.crossLeftLenMm} SHCS from the LEFT wall into captive nut #1, and 2× M${L.boltSize}×${L.crossRightLenMm} SHCS from the RIGHT wall into captive nuts #2 & #3, torquing solidly once the C-frame sits dead-flush on Z = 119.4 mm!`, partIds: ['ref_mortise_cross_bolt_1', 'ref_mortise_cross_bolt_2', 'ref_mortise_cross_bolt_3'] }
    ],
    verify: 'Zero gap under both C-frame deck shoulders and rock-solid portal rigidity.'
  });

  pushStep({
    id: 'mount-775-motor',
    phaseId: 'marriage',
    title: `Seat ${params.motorName} Motor & Bolt with 11c Standoff Washers`,
    summary: 'Slide the 775 motor into cradle 11 & spine recess, place printed 2.0 mm standoff washers (11c), and fasten 2× M4×12 SHCS.',
    subassemblyLabel: 'Main Machine Assembly',
    scope: 'full',
    activeIds: [
      'ref_motor_775',
      'motor_mount_washer_top', 'motor_mount_washer_bot',
      'ref_motor_mount_bolt_top', 'ref_motor_mount_bolt_bot'
    ],
    stages: [
      { id: 'ref_motor_775', waypoints: [[-66, 0, 26], [-56, 0, 0], [0, 0, 0]], weight: 1.4 },
      { ids: ['motor_mount_washer_top', 'motor_mount_washer_bot'], from: [32, 0, 0], stagger: 0.25 },
      { ids: ['ref_motor_mount_bolt_top', 'ref_motor_mount_bolt_bot'], from: [54, 0, 0], spin: { axis: 'z', turns: 2.0 }, stagger: 0.3 }
    ],
    cameraDir: [0.95, 0.45, -1.05],
    cameraFocus: 'active',
    callout: {
      tone: 'danger',
      title: `NEVER Omit the ${(kin.motorMountSpacerT || 2.0).toFixed(1)} mm Standoff Washers (11c)!`,
      text: `The 775 motor permits ${(params.motorSafeThreadDepth || 6.0).toFixed(0)} mm max front thread depth. Driving M${Math.round(params.motorMountBolt)}×12 SHCS without 11c washers will push bolts 2 mm too deep and jam/short the motor windings!`
    },
    hardware: [
      { qty: 1, label: `${params.motorName} DC Motor (Ø${params.motorOD}×${params.motorLength} mm w/ flux ring)` },
      { qty: 2, label: `M${Math.round(params.motorMountBolt)} × 12 mm SHCS` },
      { qty: 1, label: '3 mm hex / Allen key', tool: true }
    ],
    instructions: [
      { text: 'Drop the 775 motor straight into 11_motor_rear_cradle’s open U-saddle (shifted ~22 mm left), then slide it straight RIGHT (+X) until its Ø44.5 mm magnetic flux ring nests inside 03’s Ø46 mm recess and the Ø17.5 mm pilot boss seats into the slot.', partIds: ['ref_motor_775'] },
      { text: `From the +X side of 03, place 11c_motor_mount_washer_top & _bot under 2× M${Math.round(params.motorMountBolt)}×12 SHCS and tighten firmly at mid-slot.`, partIds: ['motor_mount_washer_top', 'motor_mount_washer_bot', 'ref_motor_mount_bolt_top', 'ref_motor_mount_bolt_bot'] }
    ],
    verify: 'Spin the Ø5 mm motor shaft by hand — must turn freely (proving bolts cleared the windings!), and side cooling vents stay 100% open ahead of 11.'
  });

  pushStep({
    id: 'clamp-motor-top-strap',
    phaseId: 'marriage',
    title: 'Bolt Top Motor Retention Clamp Strap (11b)',
    summary: 'Load 2× M4 nuts into cradle 11, drop self-centering strap 11b over the motor tail, and snug 2× M4×20 Hex bolts.',
    subassemblyLabel: 'Main Machine Assembly',
    scope: 'full',
    activeIds: [
      'ref_motor_clamp_nut_1', 'ref_motor_clamp_nut_2',
      'motor_clamp_strap',
      'ref_motor_clamp_bolt_1', 'ref_motor_clamp_bolt_2'
    ],
    stages: [
      { id: 'ref_motor_clamp_nut_1', from: [0, -28, 0], weight: 0.7 },
      { id: 'ref_motor_clamp_nut_2', from: [0, 28, 0], weight: 0.7 },
      { id: 'motor_clamp_strap', from: [0, 0, 52], weight: 1.0 },
      { ids: ['ref_motor_clamp_bolt_1', 'ref_motor_clamp_bolt_2'], from: [0, 0, 68], spin: { axis: 'z', turns: 2.0 }, stagger: 0.35 }
    ],
    cameraDir: [-0.95, 0.58, -0.95],
    cameraFocus: 'active',
    hardware: [
      { qty: 2, label: `M${L.boltSize} × ${L.strapBoltLenMm} mm Hex Head Bolts` },
      { qty: 2, label: `M${L.boltSize} Standard Hex Nuts` },
      { qty: 1, label: '7 mm wrench / socket', tool: true }
    ],
    instructions: [
      { text: `Slide 2× M${L.boltSize} standard hex nuts into the outer-±Y side captive nut pockets of 11_motor_rear_cradle.`, partIds: ['ref_motor_clamp_nut_1', 'ref_motor_clamp_nut_2'] },
      { text: 'Drop 11b_motor_clamp_strap straight DOWN between 11’s raised Y-stops and 45° X-centering teeth so it self-aligns over the motor body.', partIds: ['motor_clamp_strap'] },
      { text: `Thread 2× M${L.boltSize}×${L.strapBoltLenMm} Hex bolts evenly from above into both captive nuts until the strap clamps the motor tail solidly.`, partIds: ['ref_motor_clamp_bolt_1', 'ref_motor_clamp_bolt_2'] }
    ],
    verify: 'Motor tail is clamped in 360° with zero vibration play.'
  });

  pushStep({
    id: 'mount-metal-motor-pinion',
    phaseId: 'marriage',
    title: `Fit ${params.motorPulleyTeeth}T Metal GT2 Motor Pinion`,
    summary: `Slide the ${params.motorPulleyTeeth}T metal pulley onto the Ø${params.motorShaftOD} mm motor shaft dead-inline with 60T pulley 08.`,
    subassemblyLabel: 'Main Machine Assembly',
    scope: 'full',
    activeIds: ['ref_motor_gt2_pulley'],
    stages: [
      { id: 'ref_motor_gt2_pulley', from: [46, 0, 0], weight: 1.15 }
    ],
    cameraDir: [1.18, 0.28, -0.62],
    cameraFocus: 'active',
    callout: {
      tone: 'tip',
      title: `Orientation: ${kin.motorPulleyHubInboard ? 'Hub Inboard (Teeth Far)' : 'Teeth Near Motor (Hub Outboard)'}`,
      text: `Belt centerline sits at X = ${kin.beltPlaneX.toFixed(1)} mm. Sight straight across 08’s belt groove and the 20T groove before tightening both set screws!`
    },
    hardware: [
      { qty: 1, label: `GT2 ${params.motorPulleyTeeth}T Metal Motor Pulley (Ø${params.motorShaftOD} mm bore, 15.8 mm total W)` },
      { qty: 1, label: '1.5 mm / 2.0 mm hex key for grub screws', tool: true }
    ],
    instructions: [
      { text: `Slip the ${params.motorPulleyTeeth}T metal GT2 pulley onto the motor shaft (${kin.motorPulleyHubInboard ? '7.5 mm hub INWARD toward motor' : 'toothed end INWARD toward motor, 7.5 mm hub OUTWARD'}), align its groove dead-inline with 08, and lock both grub screws tight.`, partIds: ['ref_motor_gt2_pulley'] }
    ],
    verify: '20T pinion, 60T pulley, and 12c tensioner idler all sit dead-coplanar along X.'
  });

  pushStep({
    id: 'install-secondary-gt2-belt',
    phaseId: 'marriage',
    title: `Install Secondary GT2-${kin.motorBeltLengthMm}mm Belt & Tension (12b)`,
    summary: 'Loop the secondary GT2 belt over 20T → 60T → under 12c idler, and turn yellow knob 12b CW to set crisp tension.',
    subassemblyLabel: 'Main Machine Assembly',
    scope: 'full',
    activeIds: ['ref_gt2_belt'],
    stages: [
      { id: 'ref_gt2_belt', from: [58, 0, 0], weight: 1.25 }
    ],
    cameraDir: [1.20, 0.35, -0.35],
    cameraFocus: 'active',
    spinDemo: true,
    hardware: [
      { qty: 1, label: `GT2-${kin.motorBeltLengthMm}mm Closed-Loop Secondary Timing Belt (${params.beltWidth} mm wide)` }
    ],
    instructions: [
      { text: `Loop the GT2-${kin.motorBeltLengthMm}mm belt over the ${params.motorPulleyTeeth}T metal motor pulley, around the ${params.drivenPulleyTeeth}T driven pulley, and cleanly UNDERNEATH 12c_gt2_tensioner_idler.`, partIds: ['ref_gt2_belt'] },
      { text: 'Turn yellow 12b_gt2_tensioner_knob CW to push 12c down onto the smooth belt back until snug (~2–3 mm mid-span deflection).' },
      { text: 'Hand-spin the 60T pulley — confirm the motor, secondary belt, primary C-belt, and diamond ring blade all drive together smoothly! (Click "Spin Test" above!)' }
    ],
    verify: 'Both GT2 belts track dead-center on every pulley with zero slipping or flange climbing.'
  });

  if (params.includeBeltCover) {
    pushStep({
      id: 'bolt-belt-safety-cover',
      phaseId: 'marriage',
      title: 'Bolt On Dry Secondary Belt Safety Cover (12)',
      summary: 'Seat 12_upper_belt_cover onto 03’s 3 conical locating sockets and fasten with 3× M4×40 SHCS before installing the splash shroud.',
      subassemblyLabel: 'Main Machine Assembly',
      scope: 'full',
      activeIds: [
        'belt_safety_cover',
        'ref_belt_cover_bolt_1', 'ref_belt_cover_bolt_2', 'ref_belt_cover_bolt_3'
      ],
      stages: [
        { id: 'belt_safety_cover', from: [56, 0, 0], weight: 1.1 },
        { ids: ['ref_belt_cover_bolt_1', 'ref_belt_cover_bolt_2', 'ref_belt_cover_bolt_3'], from: [78, 0, 0], spin: { axis: 'z', turns: 2.0 }, stagger: 0.32 }
      ],
      cameraDir: [1.15, 0.35, -0.58],
      cameraFocus: 'active',
      callout: {
        tone: 'tip',
        title: 'Why Bolt Before the Splash Shroud?',
        text: 'Keeping the upper -X face open lets you hold a finger behind pre-loaded captive nut #3 inside the upper C-arch while starting the top-front M4×40 bolt.'
      },
      hardware: [
        { qty: 3, label: `M${L.boltSize} × ${L.beltCoverBoltLenMm} mm SHCS (into pre-loaded spine captive nuts)` },
        { qty: 1, label: '3 mm hex / Allen key', tool: true }
      ],
      instructions: [
        { text: 'Align the 3 raised chamfered spigots of 12_upper_belt_cover with 03’s 3 matching 45° conical locating sockets and seat flush.', partIds: ['belt_safety_cover'] },
        { text: `Thread all 3× M${L.boltSize}×${L.beltCoverBoltLenMm} SHCS into the pre-loaded captive nuts inside 03 and tighten evenly.`, partIds: ['ref_belt_cover_bolt_1', 'ref_belt_cover_bolt_2', 'ref_belt_cover_bolt_3'] }
      ],
      verify: 'Cover sits dead-flush with zero internal contact when rotating the blade by hand.'
    });
  }

  // =========================================================================
  // PHASE 6 · PINCH GUIDES, SPLASH SHROUD & WORKTABLE (Steps 40–46)
  // =========================================================================
  pushStep({
    id: 'under-table-pinch-bridge',
    phaseId: 'guides',
    title: kin.pinchTire?.enabled
      ? 'Assemble & Drop In Under-Table Pinch Bridge (14 + TPU Tires)'
      : 'Assemble & Drop In Under-Table Pinch Bridge (14)',
    summary: kin.pinchTire?.enabled
      ? 'Snap 2× thin TPU 95A tire cases (14b/14c) onto 2× 624ZZ bearings, mount onto 14, seat in 01’s front notches, and dial ~0.10 mm blade clearance.'
      : 'Mount 2× 624ZZ bearings onto 14, seat it straight into 01’s angled front saddle notches, and dial in ~0.10 mm blade clearance.',
    subassemblyLabel: 'Main Machine Assembly',
    scope: 'full',
    activeIds: [
      'under_table_pinch_bridge',
      'ref_pinch_bolt_low_l', 'ref_pinch_bolt_low_r',
      'ref_pinch_bearing_low_l', 'ref_pinch_bearing_low_r',
      ...(kin.pinchTire?.enabled ? ['pinch_tpu_tire_low_l', 'pinch_tpu_tire_low_r'] : []),
      'ref_pinch_nut_low_l', 'ref_pinch_nut_low_r'
    ],
    stages: [
      { id: 'under_table_pinch_bridge', from: [0, -22, 44], weight: 1.0 },
      { ids: ['ref_pinch_bolt_low_l', 'ref_pinch_bolt_low_r'], from: [0, -44, 16], stagger: 0.25 },
      { ids: ['ref_pinch_bearing_low_l', 'ref_pinch_bearing_low_r'], from: [0, 20, 0], stagger: 0.25 },
      ...(kin.pinchTire?.enabled ? [{ ids: ['pinch_tpu_tire_low_l', 'pinch_tpu_tire_low_r'], from: [0, 32, 0], stagger: 0.25 }] : []),
      { ids: ['ref_pinch_nut_low_l', 'ref_pinch_nut_low_r'], from: [0, 44, 0], spin: { axis: 'z', turns: 1.8 }, stagger: 0.25 }
    ],
    cameraDir: [-0.68, 0.48, 1.15],
    cameraFocus: 'active',
    hardware: [
      { qty: 2, label: `624ZZ Bearings (4×13×5 mm${kin.pinchTire?.enabled ? ' inside 14b/14c thin TPU 95A tire cases' : ', lateral front blade pinch'})` },
      { qty: 2, label: `M4 × ${L.pinchBoltLenMm} mm Hex Head Bolts + 2× M4 Nyloc Nuts` },
      { qty: 1, label: '7 mm wrench / socket', tool: true }
    ],
    instructions: [
      ...(kin.pinchTire?.enabled
        ? [{ text: 'Thumb-snap 2× 624ZZ bearings into the thin TPU 95A tire cases (14b/14c) until seated past the snap lip so ZERO bare metal contacts the diamond blade.', partIds: ['pinch_tpu_tire_low_l', 'pinch_tpu_tire_low_r', 'ref_pinch_bearing_low_l', 'ref_pinch_bearing_low_r'] }]
        : []),
      { text: `Drop 2× M4×${L.pinchBoltLenMm} Hex bolts into 14’s front anti-rotation slot channels, slip the 2× ${kin.pinchTire?.enabled ? 'TPU-cased 624ZZ rollers (open snap-lip mouth facing 14’s Ø5.86 mm raised bosses!)' : '624ZZ bearings onto the rear Ø5.86 mm raised bosses'}, and start 2× M4 Nyloc nuts finger-tight.`, partIds: ['under_table_pinch_bridge', 'ref_pinch_bolt_low_l', 'ref_pinch_bolt_low_r', 'ref_pinch_bearing_low_l', 'ref_pinch_bearing_low_r', ...(kin.pinchTire?.enabled ? ['pinch_tpu_tire_low_l', 'pinch_tpu_tire_low_r'] : []), 'ref_pinch_nut_low_l', 'ref_pinch_nut_low_r'] },
      { text: 'Drop 14_under_table_pinch_bridge straight DOWN into 01’s angled front top-rim saddle notches so both rollers straddle the diamond blade.', partIds: ['under_table_pinch_bridge'] },
      { text: 'Slide both rollers inward in their ±1.5 mm slots until ~0.10 mm (one sheet of paper) from each blade face, then tighten both M4 Nyloc nuts firmly.' }
    ],
    verify: 'Blade passes cleanly between the two lower TPU-cased 624ZZ rollers with zero side flutter or metal-on-diamond contact.'
  });

  if (kin.hasUpperStabilizer) {
    pushStep({
      id: 'assemble-upper-stabilizer-foot',
      phaseId: 'guides',
      title: kin.pinchTire?.enabled
        ? 'Assemble Upper Stabilizer Foot (15b) & 2× TPU-Cased 624ZZ'
        : 'Assemble Upper Stabilizer Foot (15b) & 2× 624ZZ',
      summary: kin.pinchTire?.enabled
        ? 'Snap 2× thin TPU 95A tire cases (15d/15e) onto 2× 624ZZ bearings, mount onto 15b_upper_stabilizer_foot, and align against the front blade.'
        : 'Mount 2× 624ZZ pinch bearings onto 15b_upper_stabilizer_foot and align its L-arm against the front blade.',
      subassemblyLabel: 'Main Machine Assembly',
      scope: 'full',
      activeIds: [
        'upper_stabilizer_foot',
        'ref_pinch_bolt_high_l', 'ref_pinch_bolt_high_r',
        'ref_pinch_bearing_high_l', 'ref_pinch_bearing_high_r',
        ...(kin.pinchTire?.enabled ? ['pinch_tpu_tire_high_l', 'pinch_tpu_tire_high_r'] : []),
        'ref_pinch_nut_high_l', 'ref_pinch_nut_high_r'
      ],
      stages: [
        { id: 'upper_stabilizer_foot', from: [0, -52, 0], weight: 1.0 },
        { ids: ['ref_pinch_bolt_high_l', 'ref_pinch_bolt_high_r'], from: [0, -68, 0], stagger: 0.25 },
        { ids: ['ref_pinch_bearing_high_l', 'ref_pinch_bearing_high_r'], from: [0, -32, 0], stagger: 0.25 },
        ...(kin.pinchTire?.enabled ? [{ ids: ['pinch_tpu_tire_high_l', 'pinch_tpu_tire_high_r'], from: [0, -22, 0], stagger: 0.25 }] : []),
        { ids: ['ref_pinch_nut_high_l', 'ref_pinch_nut_high_r'], from: [0, -12, 0], spin: { axis: 'z', turns: 1.8 }, stagger: 0.25 }
      ],
      cameraDir: [-0.55, 0.38, 1.18],
      cameraFocus: 'active',
      hardware: [
        { qty: 2, label: `624ZZ Bearings (4×13×5 mm${kin.pinchTire?.enabled ? ' inside 15d/15e thin TPU 95A tire cases' : ', upper blade pinch'})` },
        { qty: 2, label: `M4 × ${L.pinchBoltLenMm} mm Hex Head Bolts + 2× M4 Nyloc Nuts` },
        { qty: 1, label: '7 mm wrench / socket', tool: true }
      ],
      instructions: [
        ...(kin.pinchTire?.enabled
          ? [{ text: 'Thumb-snap 2× 624ZZ bearings into the thin TPU 95A tire cases (15d/15e) until seated past the snap lip so soft Shore 95A TPU cushions the upper blade cut zone.', partIds: ['pinch_tpu_tire_high_l', 'pinch_tpu_tire_high_r', 'ref_pinch_bearing_high_l', 'ref_pinch_bearing_high_r'] }]
          : []),
        { text: `Insert 2× M4×${L.pinchBoltLenMm} Hex bolts into 15b’s front slot channels, mount the 2× ${kin.pinchTire?.enabled ? 'TPU-cased 624ZZ rollers (open snap-lip mouth facing 15b’s Ø5.86 mm bosses!)' : '624ZZ bearings onto the rear Ø5.86 mm bosses'}, and snug 2× M4 Nyloc nuts for ~0.10 mm gap on each side of the diamond blade.`, partIds: ['upper_stabilizer_foot', 'ref_pinch_bolt_high_l', 'ref_pinch_bolt_high_r', 'ref_pinch_bearing_high_l', 'ref_pinch_bearing_high_r', ...(kin.pinchTire?.enabled ? ['pinch_tpu_tire_high_l', 'pinch_tpu_tire_high_r'] : []), 'ref_pinch_nut_high_l', 'ref_pinch_nut_high_r'] },
        { text: 'Hold 15b’s top T-head against the +X side of 03’s front upper nose ready for clamp 15a in the next step.', partIds: ['upper_stabilizer_foot'] }
      ],
      verify: 'Upper TPU-cased 624ZZ pair straddles the diamond blade cleanly with pure-tangent alignment and zero bare-metal contact.'
    });

    pushStep({
      id: 'mount-upper-stabilizer-clamp-knob',
      phaseId: 'guides',
      title: 'Lock Upper Stabilizer Clamp (15a) & Yellow Knob (15c)',
      summary: 'Capture 15b’s T-head inside clamp 15a and thread yellow knob 15c (M4×40 SHCS + M4 washer) into the pre-loaded spine nut.',
      subassemblyLabel: 'Main Machine Assembly',
      scope: 'full',
      activeIds: [
        'upper_stabilizer_clamp',
        'ref_stabilizer_lock_washer',
        'stabilizer_lock_knob',
        'ref_stabilizer_lock_bolt'
      ],
      stages: [
        { id: 'upper_stabilizer_clamp', from: [44, 0, 0], weight: 0.95 },
        { id: 'ref_stabilizer_lock_washer', from: [56, 0, 0], weight: 0.7 },
        { id: 'stabilizer_lock_knob', from: [70, 0, 0], weight: 0.85 },
        { id: 'ref_stabilizer_lock_bolt', from: [86, 0, 0], spin: { axis: 'z', turns: 2.5 }, weight: 0.95 }
      ],
      cameraDir: [1.05, 0.35, 0.95],
      cameraFocus: 'active',
      callout: {
        tone: 'tip',
        title: 'Slide Low Before Snapping On Splash Shroud (06)',
        text: 'Hold a finger behind the pre-loaded captive M4 nut in 03’s -X track while starting the M4×40 SHCS, then lock 15b down low so 06_full_splash_shroud drops cleanly over P6 next!'
      },
      hardware: [
        { qty: 1, label: `M4 × ${L.stabLockBoltLenMm} mm SHCS (presses into yellow 15c scalloped socket)` },
        { qty: 1, label: 'M4 Flat Steel Washer (8.8×4.5×0.8 mm)' },
        { qty: 1, label: '3 mm hex / Allen key (optional snug)', tool: true }
      ],
      instructions: [
        { text: 'Nest 15b’s T-head inside 15a_upper_stabilizer_clamp and engage 15a’s guide key into 03’s tilted +X tangent track.', partIds: ['upper_stabilizer_clamp'] },
        { text: `Press the M4×${L.stabLockBoltLenMm} SHCS head into yellow 15c_stabilizer_lock_knob, place the M4 flat washer under the stem, and thread into the pre-loaded captive M4 nut in 03’s -X track!`, partIds: ['ref_stabilizer_lock_washer', 'stabilizer_lock_knob', 'ref_stabilizer_lock_bolt'] }
      ],
      verify: 'Loosening yellow knob 15c lets 15b glide smoothly along the blade tangent; lock low for Step 43.'
    });
  }

  if (params.includeSplashHood) {
    pushStep({
      id: 'snap-splash-shroud',
      phaseId: 'guides',
      title: 'Snap On Tool-Free Full Splash Shroud (06)',
      summary: 'Two-step bayonet lock: push 06 straight RIGHT (+X) onto all 4 mushroom bayonet pins at +6 mm height, then slide straight DOWN 6 mm!',
      subassemblyLabel: 'Main Machine Assembly',
      scope: 'full',
      activeIds: ['upper_splash_hood'],
      stages: [
        {
          id: 'upper_splash_hood',
          waypoints: [[-62, 0, 12], [0, 0, 12], [0, 0, 0]],
          weight: 1.55
        }
      ],
      cameraDir: [-1.15, 0.35, 0.80],
      cameraFocus: 'active',
      callout: {
        tone: 'tip',
        title: `2-Stage Tool-Free ${kin.splashGuardBolts.length}-Pin Bayonet Lock`,
        text: 'Watch the 2-stage L-path animation: (1) hold 6 mm HIGH and push straight +X flush against 03’s spine, then (2) slide straight DOWN 6 mm until all 4 keyholes wedge tight and the rear boot drops in front of 01b’s curb!'
      },
      hardware: [
        { qty: 0, label: '100% tool-free bayonet mount — zero bolts', tool: true }
      ],
      instructions: [
        { text: `Stage 1: Hold 06_full_splash_shroud 6 mm above seated height on the -X side, align all ${kin.splashGuardBolts.length} keyholes over 03’s 45° mushroom pins, and push straight RIGHT (+X) flush against the spine.`, partIds: ['upper_splash_hood'] },
        { text: 'Stage 2: Slide 06 straight DOWN (-Z) 6 mm until it locks solid with zero rattle!', partIds: ['upper_splash_hood'] }
      ],
      verify: 'Shroud seals flush along the entire 270° wet-belt perimeter and lifts off in 2 seconds whenever you inspect the belt.'
    });
  }

  if (kin.frontLegSupport?.enabled) {
    pushStep({
      id: 'install-front-support-legs',
      phaseId: 'guides',
      title: 'Equip & Slide On Worktable Front Support Legs (02b, 20c)',
      summary: 'Press 2× TPU feet under 02b, slip 2× TPU vibration caps (20c) onto the pier tops, and slide 02b straight down onto 01’s front dovetail.',
      subassemblyLabel: 'Main Machine Assembly',
      scope: 'full',
      activeIds: [
        'worktable_front_legs',
        'anti_slip_foot_5', 'anti_slip_foot_6',
        'front_leg_tpu_cap_1', 'front_leg_tpu_cap_2'
      ],
      stages: [
        { id: 'worktable_front_legs', from: [0, 0, 56], weight: 1.15 },
        { ids: ['anti_slip_foot_5', 'anti_slip_foot_6'], from: [0, 0, -28], stagger: 0.3 },
        { ids: ['front_leg_tpu_cap_1', 'front_leg_tpu_cap_2'], from: [0, 0, 42], stagger: 0.3 }
      ],
      cameraDir: [-0.82, 0.55, 1.22],
      cameraFocus: 'active',
      hardware: [
        { qty: 0, label: '100% tool-free slip-fit & vertical dovetail', tool: true }
      ],
      instructions: [
        { text: 'Press 2× TPU 20_anti_slip_foot pads (#5 & #6) straight into the underside sockets of 02b_worktable_front_legs.', partIds: ['anti_slip_foot_5', 'anti_slip_foot_6', 'worktable_front_legs'] },
        { text: 'Slip 2× red TPU 20c_leg_tpu_cap vibration-damping cushion caps snugly over the tops of both vertical piers.', partIds: ['front_leg_tpu_cap_1', 'front_leg_tpu_cap_2'] },
        { text: 'Slide 02b_worktable_front_legs straight DOWN (-Z) onto the front 45° vertical dovetail of 01_water_sump_base until all 6 TPU feet sit dead-level on the bench!', partIds: ['worktable_front_legs'] }
      ],
      verify: 'Front legs sit dead-coplanar with the sump feet and form a wide, rock-solid front support stance.'
    });
  }

  pushStep({
    id: 'seat-removable-worktable',
    phaseId: 'guides',
    title: 'Hook & Seat Removable Worktable (02)',
    summary: 'Two-step seating: slide 02’s twin 45° rear locking tongues back into 01’s wing pockets, then lower the front straight down flat!',
    subassemblyLabel: 'Main Machine Assembly',
    scope: 'full',
    activeIds: ['removable_worktable'],
    stages: [
      {
        id: 'removable_worktable',
        waypoints: [[0, -54, 28], [0, -14, 18], [0, 0, 10], [0, 0, 0]],
        weight: 1.5
      }
    ],
    cameraDir: [0.88, 0.72, 1.20],
    cameraFocus: 'active',
    callout: {
      tone: 'tip',
      title: 'Rear Tongues First, Front Straight Down!',
      text: 'The twin 45° rear undercut tongues prevent the table from ever pulling forward when you drag glass toward yourself, while letting you lift the table straight out in 1 second for cleaning.'
    },
    hardware: [
      { qty: 0, label: 'Tool-free rear-slot & drop-in fit', tool: true }
    ],
    instructions: [
      { text: 'Stage 1: Tilt the front edge of 02_removable_worktable slightly up, guide the diamond blade into the center slot, and slide the twin underside 45° rear tongues straight BACK (+Y) into 01’s wing catch pockets.', partIds: ['removable_worktable'] },
      { text: `Stage 2: Push the front of 02 straight DOWN (-Z) flat onto the sump rim${kin.frontLegSupport?.enabled ? ' and twin TPU leg cushion caps' : ''} until fully seated.`, partIds: ['removable_worktable'] }
    ],
    verify: 'Worktable sits dead-flat with zero wobble or forward slip.'
  });

  pushStep({
    id: 'drop-worktable-throat-insert',
    phaseId: 'guides',
    title: 'Drop In Yellow Zero-Clearance Throat Insert (16)',
    summary: 'Drop safety-yellow 16_worktable_throat_insert straight down from above into 02’s 45° beveled seat around the blade.',
    subassemblyLabel: 'Main Machine Assembly',
    scope: 'full',
    activeIds: ['worktable_throat_insert'],
    stages: [
      { id: 'worktable_throat_insert', from: [0, 0, 62], weight: 1.25 }
    ],
    cameraDir: [0.55, 0.92, 1.05],
    cameraFocus: 'active',
    showWater: !params.includeElectronicsBay,
    spinDemo: !params.includeElectronicsBay,
    hardware: [
      { qty: 0, label: 'Drop-in 45° self-wedging fit', tool: true }
    ],
    instructions: [
      { text: 'Align the narrow 2.7 mm kerf slot of yellow 16_worktable_throat_insert with the front diamond blade and drop straight DOWN (-Z) flush into 02’s 45° beveled seat!', partIds: ['worktable_throat_insert'] },
      ...(!params.includeElectronicsBay
        ? [{ text: 'Fill the sump to the interior fill ledge, confirm zero drain leaks, verify blade rotation moves DOWNWARD into the worktable at low RPM, and set upper stabilizer 15b ~2–3 mm above your glass — build complete!' }]
        : [])
    ],
    verify: 'Insert sits dead-flush with the white worktable grill and the blade tracks dead-center inside the yellow kerf.'
  });

  // =========================================================================
  // PHASE 7 · DRIP-PROOF 24V PSU & 30A PWM CONTROL BAY (Steps 47–57)
  // =========================================================================
  if (params.includeElectronicsBay) {
    const el = kin.electronics;
    const useRearDovetail = Boolean(kin.rearAccessoryRail?.enabled && byId.has('psu_rear_dovetail_mount'));
    const usePwmDovetail = Boolean(byId.has('pwm_side_dovetail_mount'));
    const isIec = Boolean(el?.isIecEntry);

    pushStep({
      id: 'prep-psu-housing-feet-cleat',
      phaseId: 'electronics',
      title: useRearDovetail
        ? 'Prep PSU Housing (22a) with TPU Feet & Rear Cleat (22d)'
        : 'Prep PSU Chimney Backpack Housing (22a) & TPU Dock Feet',
      summary: useRearDovetail
        ? 'Slide 2× TPU feet under 22a and bolt 22d_psu_dovetail_mount onto 22a’s front firewall BEFORE installing the PSU!'
        : 'Stage 22a_psu_backpack_housing and slide 2× TPU dovetail feet into its underside tracks.',
      subassemblyLabel: 'PSU Bench Sub-Assembly',
      scope: 'psu',
      activeIds: [
        'psu_backpack_housing',
        'dock_foot_psu_l', 'dock_foot_psu_r',
        ...(useRearDovetail
          ? ['psu_rear_dovetail_mount', ...idRange('ref_psu_dovetail_bolt_', 4), ...idRange('ref_psu_dovetail_nut_', 4)]
          : [])
      ],
      stages: [
        { id: 'psu_backpack_housing', from: [0, 0, 46], weight: 0.95 },
        { ids: ['dock_foot_psu_l', 'dock_foot_psu_r'], from: [0, 38, 0], stagger: 0.3 },
        ...(useRearDovetail
          ? [
              { id: 'psu_rear_dovetail_mount', from: [0, -38, 0], weight: 0.9 },
              { ids: idRange('ref_psu_dovetail_bolt_', 4), from: [0, -54, 0], spin: { axis: 'z', turns: 1.8 }, stagger: 0.18 },
              { ids: idRange('ref_psu_dovetail_nut_', 4), from: [0, 30, 0], stagger: 0.18 }
            ]
          : [])
      ],
      cameraDir: [-0.88, 0.45, 0.95],
      cameraFocus: 'all',
      callout: {
        tone: 'warning',
        title: 'Bolt 22d BEFORE Putting In the PSU!',
        text: 'The 4× M4 nuts for 22d_psu_dovetail_mount sit inside 22a’s front firewall — once the 24V PSU is bolted inside, it blocks access to those nuts!'
      },
      hardware: [
        ...(useRearDovetail
          ? [
              { qty: 4, label: 'M4 × 12 mm Hex Head Bolts + 4× M4 Standard Hex Nuts (22d cleat)' },
              { qty: 1, label: '7 mm wrench / socket', tool: true }
            ]
          : [{ qty: 0, label: 'Hand slide-in dovetail feet', tool: true }])
      ],
      instructions: [
        { text: 'Slide 2× TPU dovetail dock feet (20b_dock_tpu_foot_1 & _2) snugly into the underside tracks of 22a_psu_backpack_housing from the rear.', partIds: ['psu_backpack_housing', 'dock_foot_psu_l', 'dock_foot_psu_r'] },
        ...(useRearDovetail
          ? [{ text: 'Drop 4× M4×12 Hex bolts into the recessed front pockets of 22d_psu_dovetail_mount, align flat on 22a’s front firewall, and tighten 4× M4 hex nuts from inside the empty PSU bay.', partIds: ['psu_rear_dovetail_mount', ...idRange('ref_psu_dovetail_bolt_', 4), ...idRange('ref_psu_dovetail_nut_', 4)] }]
          : [])
      ],
      verify: '22d sits dead-flush against 22a’s firewall and both underside TPU feet are coplanar at Z = -3.0 mm.'
    });

    pushStep({
      id: 'bolt-psu-into-backpack',
      phaseId: 'electronics',
      title: 'Verify 110V Switch & Bolt 24V 10A PSU into 22a',
      summary: 'Confirm 110V selector switch, seat the Henxlco 24V 10A PSU vertically inside 22a, and fasten 4× M3×12 SHCS from the front firewall.',
      subassemblyLabel: 'PSU Bench Sub-Assembly',
      scope: 'psu',
      activeIds: [
        'ref_psu_24v_10a',
        'ref_psu_terminal_cover',
        'ref_psu_rear_mount_bolt_1', 'ref_psu_rear_mount_bolt_2',
        'ref_psu_rear_mount_bolt_3', 'ref_psu_rear_mount_bolt_4'
      ],
      stages: [
        {
          parallelIds: ['ref_psu_24v_10a', 'ref_psu_terminal_cover'],
          from: [0, 72, 0],
          label: 'Henxlco 24V 10A Switching PSU',
          weight: 1.25,
          trailIds: ['ref_psu_24v_10a']
        },
        {
          ids: ['ref_psu_rear_mount_bolt_1', 'ref_psu_rear_mount_bolt_2', 'ref_psu_rear_mount_bolt_3', 'ref_psu_rear_mount_bolt_4'],
          from: [0, -44, 0],
          spin: { axis: 'z', turns: 2.0 },
          stagger: 0.22
        }
      ],
      cameraDir: [0.85, 0.35, -1.05],
      cameraFocus: 'all',
      callout: {
        tone: 'danger',
        title: 'CRITICAL: VERIFY 110V SELECTOR SWITCH RIGHT NOW!',
        text: '22a has 100% solid drip-proof side walls with NO external voltage switch cutout. Visually confirm the recessed red switch on the Henxlco PSU reads 110V before bolting it inside!'
      },
      hardware: [
        { qty: 1, label: 'Henxlco 24V 10A 240W Switching PSU (B083QLZXPX, 200×110×50 mm)' },
        { qty: 4, label: 'M3 × 12 mm SHCS (fits the PSU’s 4 real 85×126 mm rear M3 holes)' },
        { qty: 1, label: '2.5 mm hex / Allen key', tool: true }
      ],
      instructions: [
        { text: 'Check the recessed side switch on the Henxlco 24V 10A PSU — confirm it is firmly set to 110V!' },
        { text: 'Slide the PSU vertically into 22a (solid metal backplate forward against the 4 standoff bosses, perforated mesh facing rear, screw terminals at the BOTTOM!).', partIds: ['ref_psu_24v_10a', 'ref_psu_terminal_cover'] },
        { text: 'Thread 4× M3×12 SHCS straight through 22a’s front firewall into the PSU’s 4 rear M3 holes and tighten snug (doing this BEFORE sliding 22a onto 01b keeps all 4 holes wide open!).', partIds: ['ref_psu_rear_mount_bolt_1', 'ref_psu_rear_mount_bolt_2', 'ref_psu_rear_mount_bolt_3', 'ref_psu_rear_mount_bolt_4'] }
      ],
      verify: 'PSU sits solidly mounted with terminals clearly split across the 41 mm AC/DC barrier wall (+X AC bay / -X DC bay).'
    });

    const psuSubassemblyList = Array.from(scopes.psu);
    const legacyTieIds = useRearDovetail
      ? []
      : ['dock_base_tie_bracket', 'ref_dock_base_bolt_1', 'ref_dock_base_bolt_2', 'ref_dock_base_nut_1', 'ref_dock_base_nut_2', 'ref_dock_floor_bolt_1', 'ref_dock_floor_bolt_2', 'ref_dock_floor_nut_1', 'ref_dock_floor_nut_2'];

    pushStep({
      id: 'slide-psu-onto-station-3',
      phaseId: 'electronics',
      title: useRearDovetail
        ? 'Slide Loaded PSU Backpack (22a) onto Rear Station 3'
        : 'Bolt PSU Backpack (22a) to Rear Base via Tie Bracket (22d)',
      summary: useRearDovetail
        ? 'Slide the loaded 22a PSU chimney straight DOWN (-Z) onto 01b’s elongated rear 45° dovetail rail.'
        : 'Connect 22a to 01b’s rear foot bores using 22d_dock_base_tie_bracket.',
      subassemblyLabel: 'Main Machine Assembly',
      scope: 'full',
      activeIds: legacyTieIds,
      highlightIds: useRearDovetail ? psuSubassemblyList : [...legacyTieIds, ...psuSubassemblyList],
      allowMarriageOnly: true,
      stages: [
        ...(useRearDovetail
          ? [{
              parallelIds: psuSubassemblyList,
              from: [0, 0, 64],
              label: 'Loaded 22a PSU Chimney Backpack',
              weight: 1.45,
              trailIds: ['psu_backpack_housing', 'psu_rear_dovetail_mount']
            }]
          : [
              { id: 'dock_base_tie_bracket', from: [0, 32, -26], weight: 1.0 },
              { parallelIds: psuSubassemblyList, from: [0, 48, 0], label: 'Loaded 22a PSU Chimney Backpack', weight: 1.2, trailIds: ['psu_backpack_housing'] },
              { ids: ['ref_dock_base_bolt_1', 'ref_dock_base_bolt_2', 'ref_dock_floor_bolt_1', 'ref_dock_floor_bolt_2'], from: [0, 0, 34], stagger: 0.2 },
              { ids: ['ref_dock_base_nut_1', 'ref_dock_base_nut_2', 'ref_dock_floor_nut_1', 'ref_dock_floor_nut_2'], from: [0, 0, -28], stagger: 0.2 }
            ])
      ],
      cameraDir: [-0.72, 0.55, -1.18],
      cameraFocus: 'all',
      hardware: useRearDovetail
        ? [{ qty: 0, label: 'Tool-free vertical 45° dovetail slide', tool: true }]
        : [{ qty: 4, label: '2× M4×20 + 2× M4×16 Hex Bolts + 4× M4 Hex Nuts' }],
      instructions: useRearDovetail
        ? [
            { text: 'Align 22d_psu_dovetail_mount directly above Station 3 (the elongated 45° vertical dovetail rail on the back wall of 01b_rear_chassis_base).', partIds: ['psu_backpack_housing', 'psu_rear_dovetail_mount'] },
            { text: 'Slide the entire loaded PSU chimney straight DOWN (-Z) until both underside TPU dock feet rest dead-flat on the bench!', partIds: ['psu_backpack_housing'] }
          ]
        : [
            { text: 'Bolt 22d_dock_base_tie_bracket to 01b’s rear foot bores (2× M4×20) and 22a’s floor (2× M4×16).', partIds: legacyTieIds }
          ],
      verify: 'PSU backpack locks solidly onto the rear of the saw with zero lean and coplanar bench contact.'
    });

    pushStep({
      id: 'prep-pwm-pod-feet-cleat',
      phaseId: 'electronics',
      title: usePwmDovetail
        ? 'Prep PWM Pod (23a) with TPU Feet & Side Cleat (23d)'
        : 'Prep PWM Control Pod (23a) & TPU Dock Feet',
      summary: usePwmDovetail
        ? 'Slide 2× TPU dock feet under 23a and bolt 23d_pwm_dovetail_mount onto 23a’s inner front bay before wiring.'
        : 'Stage 23a_pwm_control_pod and slide 2× TPU dovetail feet into its underside tracks.',
      subassemblyLabel: 'PWM Pod Bench Sub-Assembly',
      scope: 'pwm',
      activeIds: [
        'pwm_control_pod',
        'dock_foot_pwm_f', 'dock_foot_pwm_r',
        ...(usePwmDovetail ? ['pwm_side_dovetail_mount', 'ref_pwm_dovetail_bolt_1', 'ref_pwm_dovetail_bolt_2', 'ref_pwm_dovetail_nut_1', 'ref_pwm_dovetail_nut_2'] : [])
      ],
      stages: [
        { id: 'pwm_control_pod', from: [0, 0, 44], weight: 0.95 },
        { ids: ['dock_foot_pwm_f', 'dock_foot_pwm_r'], from: [36, 0, 0], stagger: 0.3 },
        ...(usePwmDovetail
          ? [
              { id: 'pwm_side_dovetail_mount', from: [-34, 0, 0], weight: 0.9 },
              { ids: ['ref_pwm_dovetail_bolt_1', 'ref_pwm_dovetail_bolt_2'], from: [-50, 0, 0], spin: { axis: 'z', turns: 1.8 }, stagger: 0.25 },
              { ids: ['ref_pwm_dovetail_nut_1', 'ref_pwm_dovetail_nut_2'], from: [26, 0, 0], stagger: 0.25 }
            ]
          : [])
      ],
      cameraDir: [-0.95, 0.45, 0.85],
      cameraFocus: 'all',
      hardware: usePwmDovetail
        ? [
            { qty: 2, label: 'M4 × 12 mm Hex Head Bolts + 2× M4 Standard Hex Nuts (23d cleat)' },
            { qty: 1, label: '7 mm wrench / socket', tool: true }
          ]
        : [{ qty: 0, label: 'Hand slide-in dovetail feet', tool: true }],
      instructions: [
        { text: 'Slide 2× TPU dock feet (20b_dock_tpu_foot_3 & _4) snugly into the underside dovetail tracks of 23a_pwm_control_pod from the right.', partIds: ['pwm_control_pod', 'dock_foot_pwm_f', 'dock_foot_pwm_r'] },
        ...(usePwmDovetail
          ? [{ text: 'Drop 2× M4×12 Hex bolts into 23d_pwm_dovetail_mount’s recessed pockets, hold flat on 23a’s inner front wall, and tighten 2× M4 hex nuts from inside 23a’s open front wire bay.', partIds: ['pwm_side_dovetail_mount', 'ref_pwm_dovetail_bolt_1', 'ref_pwm_dovetail_bolt_2', 'ref_pwm_dovetail_nut_1', 'ref_pwm_dovetail_nut_2'] }]
          : [])
      ],
      verify: '23d cleat is tightened flush against 23a and both underside TPU feet are fully seated.'
    });

    pushStep({
      id: 'mount-pwm-and-fuse',
      phaseId: 'electronics',
      title: 'Bolt RioRand 30A PWM & Seat 30A Inline Fuse in 23a',
      summary: 'Pull off the black speed knob cap, bolt the RioRand 30A PWM upward through 23a’s floor shelf (2× M3×8 SHCS), and place the 30A fuse below.',
      subassemblyLabel: 'PWM Pod Bench Sub-Assembly',
      scope: 'pwm',
      activeIds: [
        'ref_pwm_riorand_30a',
        'ref_pwm_bottom_mount_bolt_1', 'ref_pwm_bottom_mount_bolt_2',
        'ref_inline_fuse_30a'
      ],
      stages: [
        { id: 'ref_pwm_riorand_30a', from: [56, 0, 0], weight: 1.15 },
        { ids: ['ref_pwm_bottom_mount_bolt_1', 'ref_pwm_bottom_mount_bolt_2'], from: [0, 0, -26], spin: { axis: 'z', turns: 2.0 }, stagger: 0.35 },
        { id: 'ref_inline_fuse_30a', from: [52, 0, 0], weight: 0.95 }
      ],
      cameraDir: [1.15, 0.32, 0.72],
      cameraFocus: 'all',
      callout: {
        tone: 'warning',
        title: 'Bolt M3×8 Screws BEFORE Seating the 30A Fuse!',
        text: 'Pull the removable Ø23 mm black knob cap off the RioRand potentiometer shaft first. Thread the 2× M3×8 SHCS upward through 23a’s 3.6 mm shelf while the lower fuse bay is empty, then nest the 30A fuse holder flat underneath!'
      },
      hardware: [
        { qty: 1, label: 'RioRand 7–70V 30A PWM Speed Controller (B071NQ5G71) + 30A Inline Blade Fuse' },
        { qty: 2, label: 'M3 × 8 mm SHCS (threads UP through 23a’s horizontal shelf)' },
        { qty: 1, label: '2.5 mm hex / Allen key', tool: true }
      ],
      instructions: [
        { text: 'Pull the removable Ø23 mm black speed knob cap straight off the RioRand shaft (keep it aside for Step 55).' },
        { text: 'Seat the RioRand PWM flat horizontal bottom-down onto 23a’s printed 45° shelf alignment pegs (5 mm PCB overhang & screw terminals facing FRONT -Y, shaft facing RIGHT +X).', partIds: ['ref_pwm_riorand_30a'] },
        { text: 'Reach inside 23a’s open lower bay and fasten 2× M3×8 SHCS upward through the 3.6 mm floor shelf into the PWM’s two M3 bottom mounting holes.', partIds: ['ref_pwm_bottom_mount_bolt_1', 'ref_pwm_bottom_mount_bolt_2'] },
        { text: 'Place the verified 38×26×13 mm inline 30A blade fuse holder flat into 23a’s lower retaining cradle (wired in series on the +24V red input wire).', partIds: ['ref_inline_fuse_30a'] }
      ],
      verify: 'PWM case sits rock-solid on 23a’s shelf, its upward Brake/Stop/Run switch tab is clear above, and the 30A fuse sits snugly below.'
    });

    const pwmSubassemblyList = Array.from(scopes.pwm);
    pushStep({
      id: 'slide-pwm-onto-station-2-and-wire',
      phaseId: 'electronics',
      title: 'Slide PWM Pod (23a) onto Station 2 & Wire 24V DC + Motor',
      summary: 'Slide the loaded PWM pod straight DOWN onto 01’s rear-right dovetail, tie to 22a with 2× M4×12 bolts, and route isolated 24V DC & motor leads.',
      subassemblyLabel: 'Main Machine Assembly',
      scope: 'full',
      activeIds: [
        'ref_dock_join_x_bolt_1', 'ref_dock_join_x_bolt_2',
        'ref_dock_join_x_nut_1', 'ref_dock_join_x_nut_2',
        'ref_dock_join_upper_bolt', 'ref_dock_join_upper_nut'
      ],
      highlightIds: [
        ...pwmSubassemblyList,
        'ref_dock_join_x_bolt_1', 'ref_dock_join_x_bolt_2',
        'ref_dock_join_x_nut_1', 'ref_dock_join_x_nut_2',
        'ref_dock_join_upper_bolt', 'ref_dock_join_upper_nut'
      ],
      stages: [
        {
          parallelIds: pwmSubassemblyList,
          from: [0, 0, 62],
          label: 'Loaded 23a PWM Control Pod',
          weight: 1.4,
          trailIds: ['pwm_control_pod', ...(usePwmDovetail ? ['pwm_side_dovetail_mount'] : [])]
        },
        { ids: ['ref_dock_join_x_bolt_1', 'ref_dock_join_x_bolt_2'], from: [36, 0, 0], spin: { axis: 'z', turns: 1.8 }, stagger: 0.3 },
        { ids: ['ref_dock_join_x_nut_1', 'ref_dock_join_x_nut_2'], from: [-24, 0, 0], stagger: 0.3 },
        { id: 'ref_dock_join_upper_bolt', from: [0, 36, 0], spin: { axis: 'z', turns: 1.8 }, weight: 0.7 },
        { id: 'ref_dock_join_upper_nut', from: [0, -24, 0], weight: 0.7 }
      ],
      cameraDir: [1.18, 0.45, 0.58],
      cameraFocus: 'all',
      hardware: [
        { qty: 2, label: 'M4 × 12 mm Hex Head Bolts + 2× M4 Standard Hex Nuts (lower DC-conduit joiners)' },
        { qty: 1, label: '16AWG Silicone Red/Black hookup wire (~1.5 m), strippers & screwdriver', tool: true }
      ],
      instructions: [
        { text: 'Slide the loaded 23a PWM pod straight DOWN (-Z) onto Station 2 (rear-right dovetail rail on 01_water_sump_base) until its rear lower lap arm aligns flush with 22a’s DC pass-through conduit.', partIds: ['pwm_control_pod'] },
        { text: 'Bolt the lower DC-conduit joiner tabs between 23a and 22a using 2× M4×12 Hex bolts + M4 hex nuts.', partIds: ['ref_dock_join_x_bolt_1', 'ref_dock_join_x_bolt_2', 'ref_dock_join_x_nut_1', 'ref_dock_join_x_nut_2'] },
        { text: 'Route 16AWG Red (+24V via the 30A inline blade fuse) & Black (-24V) from PSU’s -X DC terminals (+V / COM), UNDERNEATH 22a’s solid horizontal AC floor shelf through the enclosed 12 mm lower DC conduit into PWM P+ / P-.' },
        { text: 'Wire 16AWG M+ / M- out the front terminal bay, neatly back along the side, and out 23a’s rear wire port up to the 775 motor spade terminals!' }
      ],
      verify: 'All 24V DC wires stay strictly below 22a’s AC floor shelf (100% isolated from 110V AC!) and clear of the upward switch tab.'
    });

    pushStep({
      id: 'install-pwm-switch-carriage',
      phaseId: 'electronics',
      title: 'Slide On Dual-Rail Switch Carriage (23c)',
      summary: 'Engage yellow 23c_pwm_switch_slider onto 23a’s integral left 45° V-rail so its 4-sided capture yoke drops cleanly over the switch tab.',
      subassemblyLabel: 'Main Machine Assembly',
      scope: 'full',
      activeIds: ['pwm_switch_slider'],
      stages: [
        { id: 'pwm_switch_slider', from: [54, 0, 0], weight: 1.25 }
      ],
      cameraDir: [1.18, 0.35, 0.85],
      cameraFocus: 'active',
      callout: {
        tone: 'tip',
        title: 'Check All 3 Switch Positions Right Now!',
        text: 'Once 23c’s 4-sided capture yoke drops around the RioRand Brake/Stop/Run tab, gently slide 23c back and forth to verify crisp switching before bolting on 23b.'
      },
      hardware: [
        { qty: 0, label: 'Glides onto integral 45° V-rail — no tools', tool: true }
      ],
      instructions: [
        { text: 'Align the left 45° V-groove of safety-yellow 23c_pwm_switch_slider onto 23a’s upper-left guide V-rail while guiding its downward 4-sided capture box straight around the upward Brake/Stop/Run switch tab!', partIds: ['pwm_switch_slider'] },
        { text: 'Slide 23c smoothly through Brake / Stop / Run and leave centered on STOP.', partIds: ['pwm_switch_slider'] }
      ],
      verify: '23c glides with zero binding and its chunky 10×6.4 mm drive post points straight right (+X).'
    });

    pushStep({
      id: 'bolt-pwm-side-cover',
      phaseId: 'electronics',
      title: 'Bolt On Louvered PWM Side Cover (23b)',
      summary: 'Drop 4× M4 captive nuts into 23a, tuck drip-proof louvered cover 23b under the drip brow engaging 23c’s right V-rail, and tighten 4× M4×12 Hex.',
      subassemblyLabel: 'Main Machine Assembly',
      scope: 'full',
      activeIds: [
        'ref_pwm_cover_nut_1', 'ref_pwm_cover_nut_2', 'ref_pwm_cover_nut_3', 'ref_pwm_cover_nut_4',
        'pwm_side_cover',
        'ref_pwm_cover_bolt_1', 'ref_pwm_cover_bolt_2', 'ref_pwm_cover_bolt_3', 'ref_pwm_cover_bolt_4'
      ],
      stages: [
        { ids: ['ref_pwm_cover_nut_1', 'ref_pwm_cover_nut_2', 'ref_pwm_cover_nut_3', 'ref_pwm_cover_nut_4'], from: [26, 0, 0], stagger: 0.2 },
        { id: 'pwm_side_cover', from: [58, 0, 0], weight: 1.1 },
        { ids: ['ref_pwm_cover_bolt_1', 'ref_pwm_cover_bolt_2', 'ref_pwm_cover_bolt_3', 'ref_pwm_cover_bolt_4'], from: [78, 0, 0], spin: { axis: 'z', turns: 2.0 }, stagger: 0.22 }
      ],
      cameraDir: [1.20, 0.28, 0.62],
      cameraFocus: 'active',
      hardware: [
        { qty: 4, label: 'M4 × 12 mm Hex Head Bolts + 4× M4 Standard Hex Nuts' },
        { qty: 1, label: '7 mm wrench / socket', tool: true }
      ],
      instructions: [
        { text: 'Drop 4× M4 standard hex nuts into the top & bottom perimeter captive nut pockets of 23a_pwm_control_pod.', partIds: ['ref_pwm_cover_nut_1', 'ref_pwm_cover_nut_2', 'ref_pwm_cover_nut_3', 'ref_pwm_cover_nut_4'] },
        { text: 'Tuck louvered 23b_pwm_side_cover under 23a’s overhanging drip brow — engaging 23b’s inner right 45° V-rail onto 23c, its Slot 2 peg into the PWM case, the speed pot shaft through the Ø12 mm bore, and 23c’s drive post through the guided slot!', partIds: ['pwm_side_cover'] },
        { text: 'Tighten all 4× M4×12 Hex bolts evenly around the cover perimeter.', partIds: ['ref_pwm_cover_bolt_1', 'ref_pwm_cover_bolt_2', 'ref_pwm_cover_bolt_3', 'ref_pwm_cover_bolt_4'] }
      ],
      verify: 'Cover seats flush beneath the drip brow and 23c’s drive post slides crisply through the guided slot.'
    });

    pushStep({
      id: 'press-pwm-knobs',
      phaseId: 'electronics',
      title: 'Press On Yellow Switch Thumb Slider (23e) & Speed Knob',
      summary: 'Press safety-yellow thumb paddle 23e onto 23c’s drive post and push the black Ø23 mm speed knob back onto the shaft.',
      subassemblyLabel: 'Main Machine Assembly',
      scope: 'full',
      activeIds: ['pwm_switch_knob', 'ref_pwm_speed_knob'],
      stages: [
        { id: 'pwm_switch_knob', from: [46, 0, 0], weight: 1.0 },
        { id: 'ref_pwm_speed_knob', from: [54, 0, 0], weight: 1.0 }
      ],
      cameraDir: [1.18, 0.22, 0.78],
      cameraFocus: 'active',
      hardware: [
        { qty: 1, label: 'Removable Ø23×15 mm RioRand black speed knob cap' }
      ],
      instructions: [
        { text: 'Press chunky safety-yellow 23e_pwm_switch_knob straight onto 23c’s protruding 10×6.4 mm drive post and verify it clicks cleanly across Brake / Stop / Run (leave on STOP!).', partIds: ['pwm_switch_knob'] },
        { text: 'Push the Ø23 mm black speed knob cap firmly back onto the RioRand potentiometer shaft and turn fully CCW to MIN speed.', partIds: ['ref_pwm_speed_knob'] }
      ],
      verify: 'Both controls sit neatly shielded beneath 23a’s drip brow with smooth, tactile operation.'
    });

    pushStep({
      id: 'prep-psu-cover-ac-entry',
      phaseId: 'electronics',
      title: isIec
        ? 'Snap Switched IEC C14 Inlet into PSU Rear Cover (22b)'
        : 'Mount AC Cord Strain Clamp (22c) inside PSU Rear Cover (22b)',
      summary: isIec
        ? 'Snap the switched & fused IEC320 C14 AC mains inlet into 22b’s isolated +X AC cutout on the bench.'
        : 'Feed the grounded 3-prong AC cord through 22b’s isolated +X port and clamp tightly inside with 22c (2× M4×16 Hex + nuts).',
      subassemblyLabel: 'PSU Rear Cover Sub-Assembly',
      scope: 'psuCover',
      activeIds: [
        'psu_rear_service_cover',
        ...(isIec
          ? ['ref_iec_c14_inlet']
          : ['ac_cord_strain_clamp', 'ref_ac_clamp_bolt_1', 'ref_ac_clamp_bolt_2', 'ref_ac_clamp_nut_1', 'ref_ac_clamp_nut_2'])
      ],
      stages: [
        { id: 'psu_rear_service_cover', from: [0, 44, 0], weight: 0.9 },
        ...(isIec
          ? [{ id: 'ref_iec_c14_inlet', from: [0, 62, 0], weight: 1.15 }]
          : [
              { id: 'ac_cord_strain_clamp', from: [0, -34, 0], weight: 0.95 },
              { ids: ['ref_ac_clamp_bolt_1', 'ref_ac_clamp_bolt_2'], from: [0, 52, 0], spin: { axis: 'z', turns: 2.0 }, stagger: 0.3 },
              { ids: ['ref_ac_clamp_nut_1', 'ref_ac_clamp_nut_2'], from: [0, -52, 0], stagger: 0.3 }
            ])
      ],
      cameraDir: [0.85, 0.35, -1.15],
      cameraFocus: 'all',
      hardware: isIec
        ? [{ qty: 1, label: 'Switched & Fused IEC320 C14 AC Inlet + 16AWG Insulated Spade Terminals' }]
        : [
            { qty: 1, label: 'Grounded 3-Prong 16AWG/18AWG AC Power Cord (110V L / N / GND)' },
            { qty: 2, label: 'M4 × 16 mm Hex Head Bolts + 2× M4 Standard Hex Nuts' },
            { qty: 1, label: '7 mm wrench / socket', tool: true }
          ],
      instructions: isIec
        ? [
            { text: 'Snap the switched & fused IEC320 C14 AC inlet firmly into 22b_psu_rear_service_cover’s right-hand (+X) cutout and crimp insulated 16AWG L / N / GND spade leads.', partIds: ['psu_rear_service_cover', 'ref_iec_c14_inlet'] }
          ]
        : [
            { text: 'Feed the grounded 3-prong AC cord through 22b_psu_rear_service_cover’s isolated +X circular cord port with ~80 mm of jacketed tail inside.', partIds: ['psu_rear_service_cover'] },
            { text: 'Clamp the outer cord jacket solidly against 22b’s inner face using ABS-GF 22c_ac_cord_strain_clamp, 2× M4×16 Hex bolts, and 2× M4 hex nuts so pulling the cord never stresses the screw terminals!', partIds: ['ac_cord_strain_clamp', 'ref_ac_clamp_bolt_1', 'ref_ac_clamp_bolt_2', 'ref_ac_clamp_nut_1', 'ref_ac_clamp_nut_2'] }
          ],
      verify: 'Tug firmly on the AC cord — zero movement passes through strain clamp 22c.'
    });

    const psuCoverUnitIds = Array.from(scopes.psuCover);
    pushStep({
      id: 'seal-psu-cover-and-wet-test',
      phaseId: 'electronics',
      title: 'Wire 110V AC, Seal PSU Cover (22b) & Run GFCI Wet Test!',
      summary: 'Connect L/N/GND inside the isolated +X AC bay, close louvered cover 22b (6× M4×12 Hex), fill water bath, and verify downward cutting!',
      subassemblyLabel: 'Completed Ring Saw',
      scope: 'full',
      activeIds: [
        'ref_psu_cover_nut_1', 'ref_psu_cover_nut_2', 'ref_psu_cover_nut_3',
        'ref_psu_cover_nut_4', 'ref_psu_cover_nut_5', 'ref_psu_cover_nut_6',
        'ref_psu_cover_bolt_1', 'ref_psu_cover_bolt_2', 'ref_psu_cover_bolt_3',
        'ref_psu_cover_bolt_4', 'ref_psu_cover_bolt_5', 'ref_psu_cover_bolt_6'
      ],
      highlightIds: [
        ...psuCoverUnitIds,
        'ref_psu_cover_nut_1', 'ref_psu_cover_nut_2', 'ref_psu_cover_nut_3',
        'ref_psu_cover_nut_4', 'ref_psu_cover_nut_5', 'ref_psu_cover_nut_6',
        'ref_psu_cover_bolt_1', 'ref_psu_cover_bolt_2', 'ref_psu_cover_bolt_3',
        'ref_psu_cover_bolt_4', 'ref_psu_cover_bolt_5', 'ref_psu_cover_bolt_6'
      ],
      stages: [
        { ids: idRange('ref_psu_cover_nut_', 6), from: [0, 26, 0], stagger: 0.14 },
        {
          parallelIds: psuCoverUnitIds,
          from: [0, 68, 0],
          label: 'Prepped 22b Louvered PSU Rear Cover',
          weight: 1.25,
          trailIds: ['psu_rear_service_cover']
        },
        { ids: idRange('ref_psu_cover_bolt_', 6), from: [0, 86, 0], spin: { axis: 'z', turns: 2.0 }, stagger: 0.16 }
      ],
      cameraDir: [0.68, 0.45, -1.25],
      cameraFocus: 'all',
      showWater: true,
      spinDemo: true,
      callout: {
        tone: 'danger',
        title: 'GFCI Outlet Only + Verify Blade Cuts DOWNWARD!',
        text: 'ALWAYS plug into a GFCI-protected outlet! On first bump test, confirm the front diamond blade travels DOWNWARD into the worktable — if it runs upward, unplug immediately and swap M+ / M- at the PWM!'
      },
      hardware: [
        { qty: 6, label: 'M4 × 12 mm Hex Head Bolts + 6× M4 Standard Hex Nuts (22b rear cover)' },
        { qty: 1, label: '7 mm wrench, clean water & GFCI-protected 110V outlet', tool: true }
      ],
      instructions: [
        { text: 'Connect L (Black), N (White), and GND (Green) strictly inside 22a’s 41 mm +X AC chamber ABOVE the solid horizontal AC floor shelf, snap the translucent PSU terminal cover shut, and double-check the PSU voltage switch is set to 110V!' },
        { text: 'Drop 6× M4 standard hex nuts into 22a’s rear perimeter captive nut pockets, tuck prepped 22b_psu_rear_service_cover cleanly under 22a’s overhanging top rain eave, and tighten all 6× M4×12 Hex bolts.', partIds: [...idRange('ref_psu_cover_nut_', 6), 'psu_rear_service_cover', ...idRange('ref_psu_cover_bolt_', 6)] },
        { text: 'Fill the water sump to the interior fill ledge, confirm zero drain leaks, plug ONLY into a GFCI-protected outlet, confirm the green PSU LED glows through 22b’s pinhole, slide yellow switch 23e from STOP to RUN, and slowly dial SPEED up!' },
        { text: 'Verify the front diamond blade moves DOWNWARD into the worktable and set upper stabilizer 15b ~2–3 mm above your glass thickness — your Stained Glass Ring Saw is complete!' }
      ],
      verify: 'Green PSU LED lit, zero leaks, smooth variable speed, verified downward blade travel, and crisp Brake / Stop / Run switch action!'
    });
  }

  const steps = rawSteps.map((st, idx) => ({
    ...st,
    index: idx,
    number: idx + 1,
    total: rawSteps.length
  }));

  const phaseSummary = phases
    .map(ph => {
      const matching = steps.filter(s => s.phaseId === ph.id);
      return matching.length > 0
        ? { ...ph, firstStepIndex: matching[0].index, count: matching.length }
        : null;
    })
    .filter(Boolean);

  return {
    title: 'Interactive Ring Saw Assembly Guide',
    subtitle: `${steps.length} part-by-part steps • Camera rotate + 0.5s pause + animated install`,
    phases: phaseSummary,
    steps
  };
}
