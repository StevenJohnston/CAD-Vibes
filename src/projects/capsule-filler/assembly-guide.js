/**
 * Interactive Step-by-Step 3D Assembly & Capsule-Filling Workflow Guide
 * for the 10×10 Medical Capsule Filler.
 */

function makePartLookup(assembly) {
  const byId = new Map();
  for (const p of (assembly?.parts || [])) byId.set(p.id, p);
  return byId;
}

function existing(byId, ids) {
  return ids.filter(id => byId.has(id));
}

function buildClips(stageSpecs, byId, fallbackActiveIds) {
  const rawUnits = [];
  let totalTime = 0;

  for (const spec of (stageSpecs || [])) {
    if (spec.ids) {
      const valid = existing(byId, spec.ids);
      if (valid.length === 0) continue;
      const itemDur = spec.itemWeight || 0.65;
      const lag = spec.stagger ?? 0.25;
      const baseStart = totalTime;
      let maxEnd = baseStart;
      valid.forEach((pid, idx) => {
        const s = baseStart + idx * lag;
        const e = s + itemDur;
        if (e > maxEnd) maxEnd = e;
        const p = byId.get(pid);
        const startVec = typeof spec.from === 'function' ? spec.from(pid, idx) : (spec.from || [0, 0, 48]);
        rawUnits.push({
          partId: pid,
          label: p?.name || pid,
          tStart: s,
          tEnd: e,
          waypoints: Array.isArray(spec.fromPath) ? spec.fromPath : [startVec, [0, 0, 0]],
          spin: spec.spin || null,
          showTrail: true
        });
      });
      totalTime = maxEnd + 0.12;
    } else if (spec.id && byId.has(spec.id)) {
      const dur = spec.weight || 1.0;
      const start = totalTime;
      const end = start + dur;
      const p = byId.get(spec.id);
      rawUnits.push({
        partId: spec.id,
        label: p?.name || spec.id,
        tStart: start,
        tEnd: end,
        waypoints: [spec.from || [0, 0, 52], [0, 0, 0]],
        spin: spec.spin || null,
        showTrail: true
      });
      totalTime = end + 0.12;
    }
  }

  const covered = new Set(rawUnits.map(u => u.partId));
  for (const pid of fallbackActiveIds) {
    if (!covered.has(pid) && byId.has(pid)) {
      const p = byId.get(pid);
      rawUnits.push({
        partId: pid,
        label: p?.name || pid,
        tStart: totalTime,
        tEnd: totalTime + 0.9,
        waypoints: [[0, 0, 46], [0, 0, 0]],
        spin: null,
        showTrail: true
      });
      totalTime += 1.0;
    }
  }

  const span = Math.max(0.001, rawUnits.reduce((m, u) => Math.max(m, u.tEnd), 0));
  return {
    clips: rawUnits.map(u => ({
      partId: u.partId,
      label: u.label,
      t0: u.tStart / span,
      t1: u.tEnd / span,
      waypoints: u.waypoints,
      spin: u.spin,
      showTrail: u.showTrail
    })),
    animDuration: Math.max(1.4, Math.min(4.2, span * 1.15))
  };
}

export function buildCapsuleFillerAssemblyGuide(assembly) {
  const { params, layout: L } = assembly;
  const byId = makePartLookup(assembly);
  const isM4 = params.fastenerMode === 'm4-bolts';

  const phases = [
    { id: 'chassis', short: '1. Spring Press', title: 'Phase 1 · Build Spring-Loaded Press Base' },
    { id: 'plates',  short: '2. Upper Plates', title: 'Phase 2 · Mate Middle & Cap Plates' },
    { id: 'tools',   short: '3. Workflow & Wash', title: 'Phase 3 · Bench Tools, Filling & Cleaning' }
  ];

  const installed = new Set();
  const rawSteps = [];

  const pushStep = ({
    id,
    phaseId,
    title,
    summary,
    subassemblyLabel,
    activeIds,
    stages = [],
    cameraDir = [0.95, 0.72, 1.15],
    cameraFocus = 'active',
    callout = null,
    hardware = [],
    instructions = [],
    verify = ''
  }) => {
    const validActive = existing(byId, activeIds);
    if (validActive.length === 0) return;
    const { clips, animDuration } = buildClips(stages, byId, validActive);
    const contextIds = Array.from(installed);
    validActive.forEach(pid => installed.add(pid));
    const phase = phases.find(p => p.id === phaseId) || phases[0];

    rawSteps.push({
      id,
      phaseId: phase.id,
      phaseTitle: phase.title,
      phaseShort: phase.short,
      title,
      summary,
      subassemblyLabel,
      scope: 'full',
      hasIsolatedContext: false,
      activeIds: validActive,
      highlightIds: validActive,
      contextIds,
      fullContextIds: contextIds,
      clips,
      animDuration,
      cameraDir,
      cameraFocus,
      showWater: false,
      spinDemo: false,
      callout,
      hardware,
      instructions,
      verify
    });
  };

  // Step 1: Base Plate + TPU Non-Slip Feet
  pushStep({
    id: 'stage-base-feet',
    phaseId: 'chassis',
    title: 'Seat Base Plate & Snap In 4× TPU Non-Slip Feet',
    summary: 'Snap the 4 Bambu TPU foot pads into the underside Base Plate pockets so the press stays planted on the bench.',
    subassemblyLabel: 'Press Base Sub-Assembly',
    activeIds: ['base_plate', 'tpu_foot_1', 'tpu_foot_2', 'tpu_foot_3', 'tpu_foot_4'],
    stages: [
      { id: 'base_plate', from: [0, 0, 38] },
      { ids: ['tpu_foot_1', 'tpu_foot_2', 'tpu_foot_3', 'tpu_foot_4'], from: [0, 0, -28], stagger: 0.16 }
    ],
    cameraDir: [0.95, -0.85, 0.65],
    cameraFocus: 'all',
    callout: {
      tone: 'tip',
      title: 'Print Unfilled PETG for Powder Contact',
      text: 'Wash all printed plates in warm soapy water before first use (cool water for PLA Tough+). Keep PETG-CF off powder-contact surfaces.'
    },
    instructions: [
      { text: 'Inspect 01_base_plate’s flat top capsule press floor — verify there are no stray print wisps.', partIds: ['base_plate'] },
      { text: 'Press all 4× Bambu TPU Non-Slip Foot Pads firmly into the 4 square underside corner pockets.', partIds: ['tpu_foot_1', 'tpu_foot_2', 'tpu_foot_3', 'tpu_foot_4'] }
    ],
    verify: 'Base Plate sits dead flat and resists sliding on your smooth countertop.'
  });

  // Step 2: Drop in 4× Bambu TPU Bellows Springs
  pushStep({
    id: 'install-tpu-springs',
    phaseId: 'chassis',
    title: 'Drop In 4× Bambu TPU Bellows Springs',
    summary: `Drop all 4 hollow TPU accordion springs (H=${L.springFreeH.toFixed(1)} mm) into the Base Plate corner spring wells.`,
    subassemblyLabel: 'Spring Press Base',
    activeIds: ['tpu_spring_1', 'tpu_spring_2', 'tpu_spring_3', 'tpu_spring_4'],
    stages: [
      { ids: ['tpu_spring_1', 'tpu_spring_2', 'tpu_spring_3', 'tpu_spring_4'], from: [0, 0, 44], stagger: 0.18 }
    ],
    cameraDir: [1.05, 0.85, 0.95],
    instructions: [
      { text: 'Drop one 09_tpu_spring into each of the 4 circular corner wells on the Base Plate wings.', partIds: ['tpu_spring_1', 'tpu_spring_2', 'tpu_spring_3', 'tpu_spring_4'] },
      { text: 'Confirm each bellows spring slides freely without snagging (easy pull-out for sink washing!).' }
    ],
    verify: 'All 4 TPU springs sit centered upright inside the corner wells.'
  });

  // Step 3: Mount Floating Body Plate onto Keyed Linear Guide Columns
  pushStep({
    id: 'mount-body-plate',
    phaseId: 'chassis',
    title: 'Slide Floating Body Plate Onto Linear Guide Posts',
    summary: 'Lower 02_body_plate smoothly over the keyed Left (Ø9.4) and Right (Ø10.8) linear guide columns onto the 4 TPU springs.',
    subassemblyLabel: 'Floating Body Sub-Assembly',
    activeIds: ['body_plate'],
    stages: [
      { id: 'body_plate', from: [0, 0, 62] }
    ],
    cameraDir: [0.95, 0.80, 1.05],
    instructions: [
      { text: 'Align the "BODY" front label toward you and match the larger Right linear guide bore to the Right column.', partIds: ['body_plate'] },
      { text: 'Press lightly down by hand — confirm silky-smooth vertical glide with zero racking or tilt.' }
    ],
    verify: 'Body Plate slides cleanly down to bottom flat against the Base Plate deck and rebounds smoothly.'
  });

  // Step 4: Retain Spring Preload (4× M4 Bolts + Thumb Caps OR 4× Bayonet Lock Pins)
  if (isM4) {
    pushStep({
      id: 'install-m4-retainers',
      phaseId: 'chassis',
      title: `Install 4× M4×${L.m4BoltLen} Screws, Hex Nuts & Tool-Free Thumb Caps`,
      summary: 'Drop 4 M4 hex nuts into the wing pockets, press thumb caps onto the M4 screws, and dial flush body height!',
      subassemblyLabel: 'Completed Spring-Loaded Body Press',
      activeIds: [
        'ref_m4_nut_1', 'ref_m4_nut_2', 'ref_m4_nut_3', 'ref_m4_nut_4',
        'm4_thumb_cap_1', 'm4_thumb_cap_2', 'm4_thumb_cap_3', 'm4_thumb_cap_4',
        'ref_m4_bolt_1', 'ref_m4_bolt_2', 'ref_m4_bolt_3', 'ref_m4_bolt_4'
      ],
      stages: [
        { ids: ['ref_m4_nut_1', 'ref_m4_nut_2', 'ref_m4_nut_3', 'ref_m4_nut_4'], from: [0, 0, 34], stagger: 0.14 },
        { ids: ['ref_m4_bolt_1', 'ref_m4_bolt_2', 'ref_m4_bolt_3', 'ref_m4_bolt_4'], from: [0, 0, -34], spin: { axis: 'z', turns: 2.0 }, stagger: 0.14 },
        // 3-point rise like the demo: a single 2-point ease crawls
        // through press-fit tooth engagement and spikes the measured
        // depth past the pair-rule cap on small grids.
        { ids: ['m4_thumb_cap_1', 'm4_thumb_cap_2', 'm4_thumb_cap_3', 'm4_thumb_cap_4'], fromPath: [[0, 0, -40], [0, 0, -14], [0, 0, 0]], stagger: 0.14 }
      ],
      cameraDir: [1.15, -0.75, 0.55],
      hardware: [
        { qty: 4, label: `M4 × ${L.m4BoltLen} mm ${params.boltHeadType === 'hex' ? 'Hex Head' : 'SHCS Machine'} Screws` },
        { qty: 4, label: 'M4 Standard Hex Nuts (7.0 mm AF × 3.0 mm)' }
      ],
      callout: {
        tone: 'info',
        title: '5-Second Capsule Brand Height Calibration',
        text: `Drop 4 real Size ${L.cap.code} capsule bodies into the corner holes of the Body Plate, then turn the 4 underside M4 Thumb Caps by hand until the capsule rims sit dead flush (0.1 mm below) with the Body Plate top deck!`
      },
      instructions: [
        { text: 'Press each 11_m4_thumb_cap firmly onto your M4 screw head once for permanent tool-free hand turning.', partIds: ['m4_thumb_cap_1', 'm4_thumb_cap_2', 'm4_thumb_cap_3', 'm4_thumb_cap_4'] },
        { text: 'Drop 4× M4 hex nuts into the open wing pockets on the Body Plate.', partIds: ['ref_m4_nut_1', 'ref_m4_nut_2', 'ref_m4_nut_3', 'ref_m4_nut_4'] },
        { text: `Thread all 4× M4×${L.m4BoltLen} screws up through the Base Plate underside pockets & TPU springs into the nuts until test capsule bodies sit flush with the top deck.`, partIds: ['ref_m4_bolt_1', 'ref_m4_bolt_2', 'ref_m4_bolt_3', 'ref_m4_bolt_4'] }
      ],
      verify: 'Press Body Plate all the way down (bolts drop safely inside base pockets) and release — it snaps cleanly back to flush body height!'
    });
  } else {
    pushStep({
      id: 'install-bayonet-pins',
      phaseId: 'chassis',
      title: 'Lock 4× Zero-Hardware Quarter-Turn Bayonet Pins',
      summary: 'Push the 4 flat-printed bayonet pins up through the corner spring wells and twist 90° to capture the Body Plate!',
      subassemblyLabel: 'Completed Zero-Hardware Spring Press',
      activeIds: ['bayonet_pin_1', 'bayonet_pin_2', 'bayonet_pin_3', 'bayonet_pin_4'],
      stages: [
        // No spin: any twist while the head is in the 8.4×4.0 floor
        // slot sweeps its corners through the slot walls.
        { ids: ['bayonet_pin_1', 'bayonet_pin_2', 'bayonet_pin_3', 'bayonet_pin_4'], from: [0, 0, -40], stagger: 0.18 }
      ],
      cameraDir: [1.15, -0.75, 0.55],
      instructions: [
        { text: 'Compress the Body Plate slightly by hand and push each flat-printed 11_bayonet_lock_pin up through the Base Plate keyhole & TPU spring into the Body Plate wing slot.', partIds: ['bayonet_pin_1', 'bayonet_pin_2', 'bayonet_pin_3', 'bayonet_pin_4'] },
        { text: 'Twist each bottom wing grip 90° and release — the TPU spring preload locks all 4 pins securely in place!' }
      ],
      verify: 'Zero metal screws required; twist any pin back 90° to pull apart in 5 seconds for rinsing.'
    });
  }

  // Step 5: Mate Middle Plate & Flipped Cap Plate
  pushStep({
    id: 'mate-middle-cap',
    phaseId: 'plates',
    title: 'Fit Retainer on Cap Plate & Book-Flip Both Together',
    summary: 'Verify the retainer traps the caps on the Cap Plate, then the book-flip Poka-Yoke pins lock the pair concentrically onto Body Plate.',
    subassemblyLabel: `Full ${L.gridLabel} Locking Stack`,
    activeIds: ['middle_plate', 'cap_plate'],
    stages: [
      { id: 'middle_plate', from: [0, 0, 56] },
      { id: 'cap_plate', from: [0, 0, 96] }
    ],
    cameraDir: [0.92, 0.72, 1.12],
    callout: {
      tone: 'tip',
      title: 'How the Stepped Cap Retention Works',
      text: 'Load caps into face-up Cap Plate -> place Middle Plate ("CAP UP" facing down onto Cap Plate) -> flip BOTH together left-to-right like closing a book onto the filled Body Plate! The 45° internal throat catches every cap so zero fall out!'
    },
    instructions: [
      { text: `Place 03_middle_plate Cap-facing side DOWN onto the loaded Cap Plate — flares seat over the caps, throats Ø${L.midThroatDia.toFixed(2)} mm trap them (bodies Ø${L.bodyOD.toFixed(2)} mm slip through, caps Ø${L.capOD.toFixed(2)} mm cannot).`, partIds: ['middle_plate'] },
      { text: 'Book-flip 04_cap_plate + 03_middle_plate left-to-right as one unit onto the filled Body Plate — all 4 asymmetric pins (Front Ø7.2 / Rear Ø5.8) click cleanly into their mating sockets.', partIds: ['cap_plate', 'middle_plate'] },
      { text: `Press straight down evenly with both palms until the Body Plate bottoms solidly onto the Base Plate (${L.stroke.toFixed(1)} mm stroke) — all ${L.capsuleCount} capsules click locked simultaneously!` }
    ],
    verify: `Try dragging the "Press / Lock Preview" slider to 100% with Sample Capsules ON to watch all ${L.capsuleCount} capsules lock cleanly!`
  });

  // Step 6: Bench Tools, Filling Workflow & Rapid Cleaning
  const toolIds = existing(byId, ['alignment_tray', 'powder_guard', 'tamper_tool', 'powder_spreader', 'cap_gripper', 'powder_scoop']);
  if (toolIds.length > 0) {
    pushStep({
      id: 'bench-tools-workflow',
      phaseId: 'tools',
      title: 'Stage Bench Tools — Fill, Tamp, Lock & Quick-Clean',
      summary: `Alignment Loader Tray, Anti-Spill Powder Guard, ${L.gridLabel} Monolithic Tamper, Spreader Card, TPU Cap Gripper and Powder Scoop complete the kit.`,
      subassemblyLabel: `Complete ${L.gridLabel} Capsule Filling Station`,
      activeIds: toolIds,
      stages: [
        { ids: toolIds, from: [0, 0, 44], stagger: 0.20 }
      ],
      cameraDir: [0.65, -1.05, 1.15],
      cameraFocus: 'all',
      instructions: [
        { text: `CAPS & BODIES: Drop 06_alignment_tray onto Cap Plate (load ${L.capsuleCount} caps, pour excess out front chute), then move it straight onto Body Plate (identical diagonal pins!) to load ${L.capsuleCount} bodies.`, partIds: ['alignment_tray'] },
        { text: 'FILL & TAMP: Drop 05_powder_guard onto Body Plate’s pins, sweep powder with 08_powder_spreader, compress evenly with 07_tamper_tool, re-scrape, and return leftover powder via the front chute — tip the guard forward or scoop it with 13_powder_scoop!', partIds: ['powder_guard', 'powder_spreader', 'tamper_tool', 'powder_scoop'] },
        { text: `FLIP SAFELY: Drop 03_middle_plate Cap-facing side DOWN over the loaded Cap Plate — its Ø${L.midThroatDia.toFixed(2)} mm throats trap every cap (wider than bodies Ø${L.bodyOD.toFixed(2)} mm, narrower than caps Ø${L.capOD.toFixed(2)} mm) — then book-flip the pair together onto the Body Plate.`, partIds: ['middle_plate'] },
        { text: `EJECT & WASH: Lock caps with one firm downward press, lift Cap Plate & Middle Plate to pour out ${L.capsuleCount} finished capsules, then hand-unscrew the 4 corner caps/pins and rinse every open piece spotless!` }
      ],
      verify: `All ${L.capsuleCount} capsules locked evenly, zero spilled powder, and 10-second tool-free teardown for washing!`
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
    title: `${L.gridLabel} Capsule Filler Guide (Size ${L.cap.code})`,
    subtitle: `${steps.length} interactive steps • Minimal-hardware assembly, filling & easy cleaning`,
    phases: phaseSummary,
    steps
  };
}
