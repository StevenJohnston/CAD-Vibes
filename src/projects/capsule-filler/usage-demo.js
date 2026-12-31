/**
 * Interactive Usage Demonstration for the Medical Capsule Filler.
 *
 * A single continuous story, starting from the flat-pack:
 *   1. Build the press — every piece flies in from its exploded position
 *      and seats, one group at a time (base → feet → springs → body →
 *      retainers → fit check).
 *   2. Load & fill — funnel tray loads capsule bodies, powder guard,
 *      spreader scraping, tamper.
 *   3. Cap & lock — cap plate comes in face-up on the bench, tray loads
 *      caps, book-flip onto the filled bodies, one parallel press.
 *   4. Unload & clean — lift the cap stack, pour out, tool-free teardown.
 *
 * Reuses the Build Guide clip engine (viewport.setGuideProgress /
 * playGuideSequence). Clips are CAD offsets from a part's assemblyTransform,
 * so an entry clip starts at the part's exploded offset, rises to a hover
 * above its seat, then drops home. Context is progressive: a part is only
 * visible once its install step has run. Sample capsules appear in stages
 * via `sampleStage` (bodies → both → none) on the extra overlay; step 7
 * uses the progress-animated 'load-bodies' stage (pour → shake → flip).
 */

import { easeInOutCubic, evalWaypointPath } from '../../cad/viewport.js';

function makePartLookup(assembly) {
  const byId = new Map();
  for (const p of (assembly?.parts || [])) byId.set(p.id, p);
  return byId;
}

function existing(byId, ids) {
  return ids.filter(id => byId.has(id));
}

/**
 * Builds a normalized clip timeline from specs.
 * Single spec:  { partId, waypoints, spin?, weight?, showTrail? }
 * Parallel group: { group: [{partId, waypoints, spin?, weight?}, ...],
 *                   weight?, stagger? } — members share a start time and
 *                   cascade by `stagger` (e.g. 4 springs, or the press
 *                   stack moving as one rigid unit).
 * Duplicate consecutive waypoints dwell at a position.
 */
function buildDemoClips(specs, byId) {
  const rawUnits = [];
  let cursor = 0;
  const pushUnit = (spec, tStart) => {
    if (!byId.has(spec.partId)) return;
    const p = byId.get(spec.partId);
    rawUnits.push({
      partId: spec.partId,
      label: p?.name || spec.partId,
      tStart,
      tEnd: tStart + (spec.weight || 1.5),
      waypoints: spec.waypoints,
      segFractions: spec.segFractions || null,
      spin: spec.spin || null,
      showTrail: spec.showTrail !== false
    });
  };
  for (const spec of specs || []) {
    if (Array.isArray(spec.group)) {
      const stagger = spec.stagger ?? 0.24;
      // atStart groups run parallel from t=0 (e.g. nuts riding a body
      // lift with identical timing); otherwise groups run sequentially.
      const base = spec.atStart ? 0 : cursor;
      let maxEnd = cursor;
      spec.group.forEach((member, idx) => {
        const t0 = base + idx * stagger;
        pushUnit({ ...member, weight: member.weight ?? spec.weight ?? 1.5 }, t0);
        maxEnd = Math.max(maxEnd, t0 + (member.weight ?? spec.weight ?? 1.5));
      });
      cursor = maxEnd + 0.16;
    } else if (spec.atStart) {
      // Parallel hold clip (placed tools): runs alongside the main animation
      // instead of after it, so the tool never teleports away mid-step.
      pushUnit(spec, 0);
    } else {
      pushUnit(spec, cursor);
      cursor += (spec.weight || 1.5) + 0.16;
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
      segFractions: u.segFractions,
      spin: u.spin,
      showTrail: u.showTrail
    })),
    // Calmer than the build guide: let entries read as deliberate placements.
    animDuration: Math.max(2.0, Math.min(5.8, span * 1.15))
  };
}

// Entry arc: exploded start -> hover above the seat -> seated.
function entryWaypoints(start, hoverLift = 26) {
  return [
    start,
    [start[0] * 0.35, start[1] * 0.35, hoverLift],
    [0, 0, 0]
  ];
}

// Cumulative progress fraction at each waypoint, using the same segment
// weights as evalWaypointPath (viewport.js): dwells weigh 14, moves weigh
// max(length, 6). Used to align the sample-capsule overlay phases with
// the tray's actual seat/shake/flip windows.
function segmentFractions(waypoints) {
  const weights = [];
  let total = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i], b = waypoints[i + 1];
    const len = Math.hypot((b[0] - a[0]) || 0, (b[1] - a[1]) || 0, (b[2] - a[2]) || 0);
    const w = len === 0 ? 14 : Math.max(len, 6);
    weights.push(w);
    total += w;
  }
  const fractions = [0];
  let acc = 0;
  for (const w of weights) {
    acc += w / Math.max(1e-9, total);
    fractions.push(Math.min(1, acc));
  }
  return fractions;
}

// Tool arc: exploded start -> hover above work position -> work (dwell) -> back.
function toolWaypoints(start, work, hoverLift = 30) {
  return [
    start,
    [work[0], work[1], work[2] + hoverLift],
    work,
    work,
    [work[0], work[1], work[2] + hoverLift],
    start
  ];
}

export function buildCapsuleFillerUsageDemo(assembly) {
  const { params, layout: L } = assembly;
  const byId = makePartLookup(assembly);
  const isM4 = params.fastenerMode === 'm4-bolts';
  const zLift = params.includeTpuFeet ? L.footPadThick : 0;
  // World top of the Body Plate deck at the current Press / Lock
  // Preview position: zBodyBot already includes currentGap, so this
  // follows the plate whether Fill Ready or locked down.
  const bodyTopZ = L.zBodyTop + zLift;

  const phases = [
    { id: 'build',   short: '1. Build Press',    title: 'Phase 1 · Build the Press (Exploded → Assembled)' },
    { id: 'fill',    short: '2. Load & Fill',    title: 'Phase 2 · Load Bodies & Fill Powder' },
    { id: 'caplock', short: '3. Cap & Lock',     title: 'Phase 3 · Load Caps & Lock the Press' },
    { id: 'unload',  short: '4. Unload & Clean', title: 'Phase 4 · Unload & Quick Clean' }
  ];

  const springIds = existing(byId, ['tpu_spring_1', 'tpu_spring_2', 'tpu_spring_3', 'tpu_spring_4']);
  const footIds = existing(byId, ['tpu_foot_1', 'tpu_foot_2', 'tpu_foot_3', 'tpu_foot_4']);
  const retainerIds = isM4
    ? existing(byId, [
        'm4_thumb_cap_1', 'm4_thumb_cap_2', 'm4_thumb_cap_3', 'm4_thumb_cap_4',
        'ref_m4_bolt_1', 'ref_m4_bolt_2', 'ref_m4_bolt_3', 'ref_m4_bolt_4'
      ])
    : existing(byId, ['bayonet_pin_1', 'bayonet_pin_2', 'bayonet_pin_3', 'bayonet_pin_4']);
  const thumbCapIds = existing(byId, ['m4_thumb_cap_1', 'm4_thumb_cap_2', 'm4_thumb_cap_3', 'm4_thumb_cap_4']);
  const boltIds = existing(byId, ['ref_m4_bolt_1', 'ref_m4_bolt_2', 'ref_m4_bolt_3', 'ref_m4_bolt_4']);
  const nutIds = existing(byId, ['ref_m4_nut_1', 'ref_m4_nut_2', 'ref_m4_nut_3', 'ref_m4_nut_4']);

  // Bench staging positions (assembly.js) for the working tools.
  const sideToolX = L.wingOuterX + L.plateHalfX + 24.0;
  const tamperY = L.plateHalfY + L.tamperPlateHalfY + 24.0;
  const spreaderY = L.plateHalfY + L.spreaderH * 0.5 + 24.0;

  // Cap plate on the bench, face-up: holder z -> zLift + full local extent
  // (Ry(π) flips local Z, so the extent sits below the holder when seated).
  const capExtent = L.capPlateThick + L.alignPinHeight;
  // Bench centre: the Cap Plate's N/S finger tabs reach handleTabLen
  // past plateHalfY, so the bench centre shifts by tabLen to keep the
  // tabbed south edge at the same clearance from the Body Plate as the
  // un-tabbed plate had (el00's guide columns otherwise catch the tab
  // mid-flip).
  const benchDy = L.plateHalfY * 2 + 28 + L.handleTabLen;
  const benchHolderDz = -L.zCapOuterTop + capExtent; // clip offset from seated holder
  const benchHolderZ = zLift + capExtent;            // absolute holder z on bench

  const installed = []; // parts seated by earlier steps (the visible context)
  const placed = new Map(); // partId -> { offset, spin? } held across steps (guard, bench cap plate)

  const rawSteps = [];

  const pushStep = ({
    id, phaseId, title, summary, subassemblyLabel, activeIds, clipsSpecs = [],
    installs = [], place = null, unplace = null,
    cameraDir = [0.95, 0.72, 1.15], cameraFocus = 'active', focusIds = null, callout = null,
    hardware = [], instructions = [], verify = '', sampleStage = 'none', sampleOptions = null
  }) => {
    const validActive = existing(byId, activeIds);
    if (validActive.length === 0) return;
    const specs = [...clipsSpecs];
    // Hold clips keep placed parts at their working position (and spin state)
    // while other steps run — parallel with the main animation, so nothing
    // teleports away mid-step.
    for (const [pid, w] of placed) {
      if (!validActive.includes(pid) && byId.has(pid)) {
        specs.push({
          partId: pid,
          waypoints: [w.offset, w.offset],
          spin: w.spin || null,
          weight: 1.0,
          showTrail: false,
          atStart: true
        });
      }
    }
    if (place && byId.has(place.partId)) placed.set(place.partId, place);
    for (const pid of [].concat(unplace || [])) if (placed.has(pid)) placed.delete(pid);
    const { clips, animDuration } = buildDemoClips(specs, byId);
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
      // Placed parts (guard on the deck, cap plate on the bench) must stay
      // visible — the hold clip only positions a part that is rendered.
      contextIds: [
        ...installed.filter(pid => !validActive.includes(pid)),
        ...[...placed.keys()].filter(pid => byId.has(pid) && !validActive.includes(pid))
      ],
      fullContextIds: [
        ...installed.filter(pid => !validActive.includes(pid)),
        ...[...placed.keys()].filter(pid => byId.has(pid) && !validActive.includes(pid))
      ],
      clips,
      animDuration,
      cameraDir,
      cameraFocus,
      focusIds: focusIds ? existing(byId, focusIds) : null,
      showWater: false,
      showExtraOverlay: sampleStage !== 'none',
      sampleStage,
      sampleOptions,
      ghostPrior: false, // installed context stays solid; only the active piece highlights
      spinDemo: false,
      callout,
      hardware,
      instructions,
      verify
    });
    for (const pid of installs) {
      if (byId.has(pid) && !installed.includes(pid)) installed.push(pid);
    }
  };

  const explodedStart = (pid, lift = 14, scale = 1.1) => {
    const eo = byId.get(pid)?.explodedOffset || [0, 0, 40];
    return [eo[0] * scale, eo[1] * scale, eo[2] * scale + lift];
  };

  // Phase 1 — Build the press from exploded -------------------------------
  pushStep({
    id: 'demo-base',
    phaseId: 'build',
    title: 'Start Exploded — Drop in the Base Plate',
    summary: 'Everything starts flat and exploded. The Base Plate lands first; every later piece flies in from its exploded position and seats.',
    subassemblyLabel: 'Build · 1 of 6',
    activeIds: ['base_plate'],
    clipsSpecs: [
      { partId: 'base_plate', waypoints: [[0, 0, 58], [0, 0, 28], [0, 0, 0]], weight: 1.5 }
    ],
    cameraDir: [0.92, 0.72, 1.15],
    cameraFocus: 'all',
    installs: ['base_plate'],
    instructions: [
      { text: 'Set 01_base_plate down flat on the bench — it is the foundation everything else seats into.', partIds: ['base_plate'] }
    ],
    verify: 'Base Plate sitting level, guide columns upright.'
  });

  if (footIds.length > 0) {
    pushStep({
      id: 'demo-feet',
      phaseId: 'build',
      title: 'Snap In the 4× TPU Non-Slip Feet',
      summary: 'Each foot slides in from outside and snaps into its underside pocket — the press will not skate while you scrape or press.',
      subassemblyLabel: 'Build · 2 of 6',
      activeIds: footIds,
      clipsSpecs: [{
        group: footIds.map(pid => {
          const pos = byId.get(pid).assemblyTransform.position;
          // Underside pockets: approach from BELOW, never drop through
          // the base top. Slide in under the base (foot top still below
          // z=0 while XY travels), then rise straight up at the exact
          // pocket centre so the plug enters the 12.4 mm hole squarely.
          const sx = Math.sign(pos[0]) || 1, sy = Math.sign(pos[1]) || 1;
          return {
            partId: pid,
            waypoints: [
              [pos[0] * 0.35 + sx * 28, pos[1] * 0.35 + sy * 28, -16],
              [pos[0] * 0.15, pos[1] * 0.15, -12],
              [0, 0, -4],
              [0, 0, 0]
            ],
            weight: 1.4
          };
        }),
        stagger: 0.22
      }],
      cameraDir: [0.95, -0.85, 0.7],
      cameraFocus: 'all',
      installs: footIds,
      instructions: [
        { text: 'Press all 4× Bambu TPU Foot Pads firmly into the square underside pockets.', partIds: footIds }
      ],
      verify: 'Base Plate resists sliding on a smooth countertop.'
    });
  }

  if (springIds.length > 0) {
    pushStep({
      id: 'demo-springs',
      phaseId: 'build',
      title: 'Drop In the 4× TPU Bellows Springs',
      summary: `One spring per corner well, cascading in — free height ${L.springFreeH.toFixed(1)} mm, compressing cleanly to ${L.springCompH.toFixed(1)} mm.`,
      subassemblyLabel: 'Build · 3 of 6',
      activeIds: springIds,
      clipsSpecs: [{
        group: springIds.map(pid => ({
          partId: pid,
          waypoints: entryWaypoints(explodedStart(pid, 14), 26),
          weight: 1.3
        })),
        stagger: 0.24
      }],
      cameraDir: [1.05, 0.85, 0.95],
      installs: springIds,
      instructions: [
        { text: 'Drop one 09_tpu_spring into each of the 4 circular corner wells.', partIds: springIds },
        { text: 'Confirm each bellows slides freely — easy pull-out for sink washing later.' }
      ],
      verify: 'All 4 springs centred and upright in their wells.'
    });
  }

  pushStep({
    id: 'demo-body-plate',
    phaseId: 'build',
    title: 'Slide the Floating Body Plate Onto the Guide Columns',
    summary: 'The Body Plate rides the keyed Left (Ø9.4) and Right (Ø10.8) columns — anti-tilt, silky-smooth.',
    subassemblyLabel: 'Build · 4 of 6',
    activeIds: ['body_plate'],
    clipsSpecs: [
      { partId: 'body_plate', waypoints: entryWaypoints(explodedStart('body_plate', 12), 26), weight: 1.6 }
    ],
    cameraDir: [0.95, 0.8, 1.05],
    installs: ['body_plate'],
    instructions: [
      { text: 'Align the "BODY" front label toward you and match the larger Right bore to the Right column.', partIds: ['body_plate'] },
      { text: 'Press lightly down by hand — confirm smooth vertical glide with zero racking or tilt.' }
    ],
    verify: 'Body Plate slides cleanly to the Base Plate deck and rebounds on the springs.'
  });

  if (isM4) {
    pushStep({
      id: 'demo-retainers-m4',
      phaseId: 'build',
      title: `Retain the Spring Preload — 4× M4×${L.m4BoltLen} + Thumb Caps`,
      summary: 'Bolts thread up through the underside pockets and springs into the hex nuts first, then thumb caps press onto the screw heads. Hand-turn only.',
      subassemblyLabel: 'Build · 5 of 6',
      activeIds: [...nutIds, ...boltIds, ...thumbCapIds],
      clipsSpecs: [
        {
          // Nuts drop straight into the Body Plate wing pockets first —
        // the bolts thread up into them next.
        group: nutIds.map(pid => ({
          partId: pid,
          waypoints: [[0, 0, 34], [0, 0, 0]],
          weight: 1.0
        })),
        stagger: 0.14
      },
      {
        // Vertical rise at the exact seat XY: the Ø18.4 mm underside
          // pocket clears the head and shank; a diagonal entry buries
          // the bolt in the solid base/body plates.
          group: boltIds.map(pid => ({
            partId: pid,
            waypoints: [[0, 0, -34], [0, 0, -16], [0, 0, 0]],
            spin: { axis: 'z', turns: 2.0 },
            weight: 1.2
          })),
          stagger: 0.2
        },
        {
          // Caps start with their top below the bolt head's lowest
          // point (-34 rise start) and rise vertically over the
          // seated heads; the socket opening (up) receives each head
          // as the cap rises past it.
          group: thumbCapIds.map(pid => ({
            partId: pid,
            waypoints: [[0, 0, -40], [0, 0, -14], [0, 0, 0]],
            weight: 1.1
          })),
          stagger: 0.2
        }
      ],
      cameraDir: [1.15, -0.75, 0.6],
      cameraFocus: 'all',
      installs: [...nutIds, ...retainerIds],
      hardware: [
        { qty: 4, label: `M4 × ${L.m4BoltLen} mm ${params.boltHeadType === 'hex' ? 'Hex Head' : 'SHCS Machine'} Screws` },
        { qty: 4, label: 'M4 Standard Hex Nuts (7.0 mm AF × 3.0 mm)' }
      ],
      callout: {
        tone: 'info',
        title: '5-Second Capsule Brand Height Calibration',
        text: `Drop 4 real Size ${L.cap.code} capsule bodies into the corner holes, then turn the 4 underside thumb caps by hand until the rims sit dead flush with the Body Plate top deck!`
      },
      instructions: [
        { text: 'Drop the 4× M4 hex nuts into the open wing pockets on the Body Plate.', partIds: nutIds },
        { text: `Thread all 4× M4×${L.m4BoltLen} screws up through the Base Plate underside pockets and TPU springs into the nuts — stop when test bodies sit flush.`, partIds: boltIds },
        { text: 'Press each 11_m4_thumb_cap firmly onto its M4 screw head once for permanent tool-free turning.', partIds: thumbCapIds }
      ],
      verify: 'Press the Body Plate all the way down (bolts drop safely inside the pockets) and release — it snaps back to flush body height.'
    });
  } else {
    pushStep({
      id: 'demo-retainers-bayonet',
      phaseId: 'build',
      title: 'Lock the 4× Quarter-Turn Bayonet Pins',
      summary: 'Zero metal hardware: push each pin up through the spring well, twist 90°, and the spring preload locks it.',
      subassemblyLabel: 'Build · 5 of 6',
      activeIds: retainerIds,
      clipsSpecs: [{
        group: retainerIds.map(pid => {
          const eo = byId.get(pid).explodedOffset || [0, 0, -34];
          return {
            partId: pid,
            // Translate below the table, then rise straight up the
            // corner: grip through the underside pocket, shank through
            // the keyhole slot and spring, head into the wing chamber.
            // A diagonal entry drags the head through the Body Plate.
            // No entry spin: any twist while the head is in the
            // 8.4×4.0 floor slot sweeps its corners through the slot
            // walls. The pin rises un-twisted (perfect slot fit) and
            // the quarter-turn lock is a hand action at the seat.
            waypoints: [[eo[0], eo[1], -80], [0, 0, -80], [0, 0, 0]],
            weight: 1.3
          };
        }),
        stagger: 0.22
      }],
      cameraDir: [1.15, -0.75, 0.6],
      cameraFocus: 'all',
      installs: retainerIds,
      instructions: [
        { text: 'Compress the Body Plate slightly and push each 11_bayonet_lock_pin up through the keyhole and TPU spring into the wing slot.', partIds: retainerIds },
        { text: 'Twist each bottom grip 90° and release — the spring preload locks all 4 pins.' }
      ],
      verify: 'Zero metal screws required; twist any pin back 90° to pull apart in 5 seconds for rinsing.'
    });
  }

  pushStep({
    id: 'demo-fit-check',
    phaseId: 'build',
    title: 'Fit Check — Bodies Flush, Springs Rebound',
    summary: 'The press is built. Confirm the Body Plate floats on its springs and bodies sit dead flush before the first batch.',
    subassemblyLabel: 'Build · 6 of 6',
    activeIds: ['body_plate', ...nutIds],
    clipsSpecs: [
      { partId: 'body_plate', waypoints: [[0, 0, 0], [0, 0, 12], [0, 0, 12], [0, 0, 0]], weight: 1.8 },
      // Nuts sit in the Body Plate wing pockets — ride the lift
      // in parallel (atStart) with identical timing.
      ...(isM4 && nutIds.length ? [{
        group: nutIds.map(pid => ({
          partId: pid,
          waypoints: [[0, 0, 0], [0, 0, 12], [0, 0, 12], [0, 0, 0]],
          weight: 1.8
        })),
        stagger: 0,
        atStart: true
      }] : [])
    ],
    cameraDir: [0.95, 0.85, 1.05],
    callout: {
      tone: 'tip',
      title: 'Tolerance Gauge First',
      text: 'Still unsure of fit? Print Gauge Board 1 and test Row B (bodies: smooth drop, zero wobble) and Row C (caps: snug drop), then set Body / Cap Clearance to those values and re-print the plates.'
    },
    instructions: [
      { text: `Drop one Size ${L.cap.code} body into a corner hole — rim dead flush with the top deck, no wobble.`, partIds: ['body_plate'] },
      { text: 'Set Press / Lock Preview to 0% (Fill Ready) — this demo animates from the fill position.' }
    ],
    verify: 'Body Plate glides and rebounds; test bodies sit flush.'
  });

  // Phase 2 — Load bodies & fill -------------------------------------------
  const trayStart = explodedStart('alignment_tray', 8, 1.15);
  const trayWork = [sideToolX, 0, bodyTopZ];
  if (byId.has('alignment_tray')) {
    // Phases: seat -> POUR (dwell, bodies drop one by one into the
    // funnels) -> lift +10 (clear of the alignment pins) -> SHAKE
    // (±6 mm, bodies ride in the funnels) -> re-seat + settle dwell
    // (bodies drop through the funnels into the holes) -> lift off and
    // carry the tray to staging -> FLIP dwell at height (tray away,
    // deck exposed: failed dome-up bodies lift clear of their
    // neighbours, turn in the air, and drop back dome-down) -> park.
    // The overlay's phase fractions are computed from these waypoints.
    const loadBodiesWaypoints = [
      trayStart,
      // Rise vertically at the staging XY first, then translate at
      // hover: a diagonal rise sweeps the leading edge below the
      // deck while crossing a body alignment pin (elongated sizes
      // raise the deck above the diagonal's early heights).
      [trayStart[0], trayStart[1], trayWork[2] + 32],
      [trayWork[0], trayWork[1], trayWork[2] + 32], // hover above deck
      trayWork, trayWork, trayWork, trayWork, trayWork,
      trayWork, trayWork, trayWork, trayWork, // seat + pour dwell (8 dwells)
      [trayWork[0], trayWork[1], trayWork[2] + 10], // lift clear of pins
      [trayWork[0] + 6, trayWork[1], trayWork[2] + 10],
      [trayWork[0] - 6, trayWork[1], trayWork[2] + 10],
      [trayWork[0] + 6, trayWork[1], trayWork[2] + 10],
      [trayWork[0] - 6, trayWork[1], trayWork[2] + 10],
      trayWork, trayWork, trayWork, trayWork, // re-seat + settle dwell (3 dwells)
      [trayWork[0], trayWork[1], trayWork[2] + 32], // lift off
      [0, 0, trayWork[2] + 32], // staging hover (tray away from deck)
      [0, 0, trayWork[2] + 32],
      [0, 0, trayWork[2] + 32],
      [0, 0, trayWork[2] + 32],
      [0, 0, trayWork[2] + 32],
      [0, 0, trayWork[2] + 32],
      [0, 0, trayWork[2] + 32],
      [0, 0, trayWork[2] + 32],
      [0, 0, trayWork[2] + 32], // flip dwell at height (8 dwells)
      [0, 0, 0] // park at bench staging, not the exploded offset
    ];
    const lf = segmentFractions(loadBodiesWaypoints);
    pushStep({
      id: 'demo-load-bodies',
      phaseId: 'fill',
      title: 'Load Capsule Bodies with the Funnel Tray',
      summary: `The tray drops onto the Body Plate, bodies pour in one by one, a shake seats them dome-first — then any that landed dome-up get flipped by hand.`,
      subassemblyLabel: 'Load Bodies',
      activeIds: ['alignment_tray'],
      clipsSpecs: [{
        partId: 'alignment_tray',
        waypoints: loadBodiesWaypoints,
        weight: 3.4
      }],
      cameraDir: [0.78, 0.92, 1.32], // from +y: looks over the deck, not into the guard's front wall
      focusIds: ['base_plate', 'body_plate'],
      sampleStage: 'load-bodies',
      sampleOptions: {
        loadBodies: {
          pourStart: lf[3], // first seat
          pourEnd: lf[11], // lift-off for the shake
          shakeStart: lf[12], // at +10, first shake pass
          shakeEnd: lf[16], // last shake pass
          settleEnd: lf[20], // settle dwell ends (bodies in the holes)
          flipStart: lf[22], // tray at staging hover, deck exposed
          flipEnd: lf[30] // flip dwell ends / tray parks
        }
      },
      instructions: [
        { text: `Drop 06_alignment_tray straight onto 02_body_plate — all 4 alignment pins click into the Body Plate.`, partIds: ['alignment_tray'] },
        { text: `Pour in plenty of empty Size ${L.cap.code} bodies — watch each one drop into its funnel, one by one.`, partIds: ['alignment_tray'] },
        { text: 'Lift the tray clear of the pins and shake gently — the funnels self-orient most bodies dome-first.', partIds: ['alignment_tray'] },
        { text: 'Lift the tray off and check for any bodies still dome-up — flip them by hand, lifting each one clear of its neighbours. The animation flips the failures one or two at a time.', partIds: ['alignment_tray'] },
        { text: 'Lift the tray and tip it forward to pour the excess bodies back out the front-center chute into your storage jar.' }
      ],
      verify: `All ${L.capsuleCount} body holes are filled, domes down, rims flush with the Body Plate top.`
    });
  } else {
    pushStep({
      id: 'demo-load-bodies-manual',
      phaseId: 'fill',
      title: 'Load Capsule Bodies by Hand',
      summary: 'No Alignment Tray fitted — place each body dome-down into a Body Plate hole.',
      subassemblyLabel: 'Load Bodies',
      activeIds: ['body_plate'],
      clipsSpecs: [
        { partId: 'body_plate', waypoints: [[0, 0, 0], [0, 0, 8], [0, 0, 8], [0, 0, 0]], weight: 1.5 }
      ],
      sampleStage: 'bodies',
      instructions: [
        { text: `Place ${L.capsuleCount} empty Size ${L.cap.code} bodies dome-down into the Body Plate holes, one at a time.`, partIds: ['body_plate'] },
        { text: 'Check every rim sits flush with the top deck before adding powder.' }
      ],
      verify: `All ${L.capsuleCount} body holes are filled, domes down.`
    });
  }

  const guardWork = [-sideToolX, 0, bodyTopZ];
  if (byId.has('powder_guard')) {
    pushStep({
      id: 'demo-fit-guard',
      phaseId: 'fill',
      title: 'Fit the Powder Guard & Add Powder',
      summary: 'The guard locks onto the Body Plate pins and stays put for the scraping and tamping that follow.',
      subassemblyLabel: 'Fill Powder',
      activeIds: ['powder_guard'],
      clipsSpecs: [{
        partId: 'powder_guard',
        waypoints: (() => {
          // Rise vertically at the staging XY first, then translate
          // at hover, then descend vertically at the work XY. A
          // diagonal from the low staging pose sweeps the guard's
          // wall below the guide-column tops (tall grids).
          const start = explodedStart('powder_guard', 8, 1.15);
          const hoverZ = guardWork[2] + 34;
          return [start, [start[0], start[1], hoverZ], [guardWork[0], guardWork[1], hoverZ], guardWork, guardWork];
        })(),
        weight: 2.2
      }],
      place: { partId: 'powder_guard', offset: guardWork },
      cameraDir: [0.78, 0.92, 1.32],
      focusIds: ['base_plate', 'body_plate'],
      sampleStage: 'powder',
      sampleOptions: { powder: { mode: 'heap' } },
      instructions: [
        { text: `Drop 05_powder_guard onto the Body Plate — its two pin bores lock it so it cannot slide while you scrape.`, partIds: ['powder_guard'] },
        { text: `Spoon powder generously over all ${L.capsuleCount} bodies — over-fill slightly; the tamper and spreader level it next.` }
      ],
      verify: 'Guard seated on the pins, powder heaped evenly over the full grid.'
    });
  }

  if (byId.has('powder_spreader')) {
    const spreadWork = [0, spreaderY, bodyTopZ];
    // Sweep must keep the card inside the guard chamber: on small
    // grids the card nearly fills the chamber depth, so ±0.35H would
    // bury its ends in the guard walls. The 2 mm margin also clears
    // the guard's rounded inner corners, which curve inboard of the
    // straight wall faces.
    const sweepAmp = Math.max(0, Math.min(L.spreaderH * 0.35, L.guardInnerHalfY - L.spreaderH * 0.5 - 2.0));
    pushStep({
      id: 'demo-spread-powder',
      phaseId: 'fill',
      title: 'Scrape Powder Evenly with the Spreader Card',
      summary: 'The card flies in, lands on the deck, and sweeps back and forth — ironed-flat Body Plate means it glides cleanly.',
      subassemblyLabel: 'Fill Powder',
      activeIds: ['powder_spreader'],
      clipsSpecs: [{
        partId: 'powder_spreader',
        waypoints: [
          explodedStart('powder_spreader', 6, 1.15),
          // Rise at the exploded XY first, translate at height, then
          // descend — a diagonal approach drags the card through the
          // Body Plate deck.
          [0, -24 * 1.15, spreadWork[2] + 30],
          [spreadWork[0], spreadWork[1], spreadWork[2] + 30],
          spreadWork,
          // Four firm passes with a dwell at each end (scrape, pause,
          // scrape back), then a short half-amplitude finishing pass
          // through the centre — reads as deliberate levelling rather
          // than a continuous oscillation.
          [spreadWork[0], spreadWork[1] - sweepAmp, spreadWork[2]],
          [spreadWork[0], spreadWork[1] - sweepAmp, spreadWork[2]],
          [spreadWork[0], spreadWork[1] + sweepAmp, spreadWork[2]],
          [spreadWork[0], spreadWork[1] + sweepAmp, spreadWork[2]],
          [spreadWork[0], spreadWork[1] - sweepAmp, spreadWork[2]],
          [spreadWork[0], spreadWork[1] - sweepAmp, spreadWork[2]],
          [spreadWork[0], spreadWork[1] + sweepAmp, spreadWork[2]],
          [spreadWork[0], spreadWork[1] + sweepAmp, spreadWork[2]],
          [spreadWork[0], spreadWork[1] - sweepAmp * 0.5, spreadWork[2]],
          [spreadWork[0], spreadWork[1] + sweepAmp * 0.5, spreadWork[2]],
          spreadWork,
          [spreadWork[0], spreadWork[1], spreadWork[2] + 30],
          // Translate to staging XY at height, then descend — a
          // direct diagonal home drags the card through the deck.
          [0, 0, spreadWork[2] + 30],
          [0, 0, 0] // park at bench staging
        ],
        weight: 2.6
      }],
      cameraDir: [0.35, 1.05, 1.35],
      focusIds: ['base_plate', 'body_plate'],
      sampleStage: 'powder',
      sampleOptions: { powder: { mode: 'flatten' } },
      instructions: [
        { text: `Sweep 08_powder_spreader back and forth across the guard chamber — four firm passes, then a short finishing pass, level the powder.`, partIds: ['powder_spreader'] },
        { text: 'Re-scrape after tamping (next step) so every capsule gets the same fill.' }
      ],
      verify: 'Powder level with the Body Plate deck, no bare bodies and no mounds.'
    });
  }

  if (byId.has('tamper_tool')) {
    // Pin tips land at the holder z when flipped (spin pivot at the
    // bounds centre). Keep them 1 mm above the base top: at low
    // currentGap the Body Plate is already bottomed and the old
    // 0.85×pinH press drove the tips ~2 mm into the base.
    const pressDz = Math.max(bodyTopZ - L.tamperPinH * 0.85, zLift + L.baseTopZ + 1.0);
    const tampWork = [0, -tamperY, pressDz];
    // Flip in place at height, translate at height, then descend —
    // the 'return' spin peaks (pins down) mid-clip, so the descent
    // must sit at the clip's middle. A diagonal entry with the plate
    // still flipping sweeps it through the guard and Body Plate.
    const tampHigh = 120;
    pushStep({
      id: 'demo-tamp-powder',
      phaseId: 'fill',
      title: 'Tamp the Powder Down, Then Re-Scrape',
      summary: 'The tamper flips palm-up as it rises, crosses over at height, then drops pins-down into the bodies — no twisting.',
      subassemblyLabel: 'Fill Powder',
      activeIds: ['tamper_tool'],
      clipsSpecs: [{
        partId: 'tamper_tool',
        waypoints: [
          explodedStart('tamper_tool', 6, 1.15),
          [0, 26 * 1.15, tampHigh],
          [tampWork[0], tampWork[1], tampHigh],
          tampWork,
          tampWork,
          [tampWork[0], tampWork[1], tampHigh],
          [0, 26 * 1.15, tampHigh],
          [0, 0, 0] // park at bench staging
        ],
        spin: { axis: 'x', turns: 0.5, mode: 'return' },
        weight: 2.5
      }],
      cameraDir: [0.7, 0.95, 1.3],
      focusIds: ['base_plate', 'body_plate'],
      sampleStage: 'powder',
      sampleOptions: { powder: { mode: 'level' } },
      callout: {
        tone: 'warning',
        title: 'Flip the Tamper First',
        text: 'The tamper prints palm-back down with pins up — flip it palm-up so the pins point DOWN into the bodies before pressing. The animation flips it as it rises, then carries it over at height.'
      },
      instructions: [
        { text: `Lower 07_tamper_tool straight down — all ${L.capsuleCount} pins enter the bodies together.`, partIds: ['tamper_tool'] },
        { text: 'Lift, top up any low spots, and re-scrape with the spreader card before loading caps.' }
      ],
      verify: 'Powder compacted level, pins coming out clean with no powder stuck to the tips.'
    });
  }

  if (byId.has('powder_guard')) {
    pushStep({
      id: 'demo-remove-guard',
      phaseId: 'fill',
      title: 'Lift the Powder Guard Off',
      summary: 'The guard lifts cleanly off its pins — powder stays in the bodies, and the deck is clear for the cap flip.',
      subassemblyLabel: 'Fill Powder',
      activeIds: ['powder_guard'],
      clipsSpecs: [{
        partId: 'powder_guard',
        waypoints: [
          guardWork,
          [guardWork[0], guardWork[1], guardWork[2] + 34],
          // Translate to staging XY at height, then descend — a direct
          // diagonal from hover sinks the guard through the Body Plate
          // and springs.
          [0, 0, guardWork[2] + 34],
          [0, 0, 0] // park at bench staging
        ],
        weight: 1.8
      }],
      unplace: 'powder_guard',
      cameraDir: [0.78, 0.92, 1.32],
      focusIds: ['base_plate', 'body_plate'],
      sampleStage: 'powder',
      sampleOptions: { powder: { mode: 'level' } },
      instructions: [
        { text: 'Lift 05_powder_guard straight up off the Body Plate pins.', partIds: ['powder_guard'] },
        { text: 'Scrape any loose powder over the front dip onto the chute, then tip the guard forward to pour it back into the bottle — or scoop it off with 13_powder_scoop.' }
      ],
      verify: 'Guard off, filled bodies exposed and level.'
    });
  }

  // Phase 3 — Load caps & lock ---------------------------------------------
  if (byId.has('cap_plate')) {
    pushStep({
      id: 'demo-load-caps',
      phaseId: 'caplock',
      title: 'Bring the Cap Plate in Face-Up on the Bench',
      summary: 'The Cap Plate flies in from its exploded position and flips face-up on the bench — pockets up, pins rising, ready for caps.',
      subassemblyLabel: 'Load Caps',
      activeIds: ['cap_plate'],
      clipsSpecs: [{
        partId: 'cap_plate',
        waypoints: [
          explodedStart('cap_plate', 10, 1.05),
          // Rise at the exploded XY, translate at height, then descend
          // face-up. The diagonal arc through z = benchHolderDz + 38
          // dips the flipping plate through the Base Plate.
          [0, 0, 90],
          [0, benchDy, 90],
          [0, benchDy, benchHolderDz],
          [0, benchDy, benchHolderDz]
        ],
        spin: { axis: 'y', turns: 0.5, mode: 'hold' },
        weight: 2.4
      }],
      cameraDir: [0.85, 0.95, 1.2], // bench (+y) near camera: work surface in the foreground
      cameraFocus: 'all',
      sampleStage: 'bodies',
      callout: {
        tone: 'tip',
        title: 'Same Tray, Same Pins',
        text: 'Face-up, the Cap Plate pin layout matches the Body Plate exactly — one Alignment Tray locks onto both.'
      },
      place: {
        partId: 'cap_plate',
        offset: [0, benchDy, benchHolderDz],
        spin: { axis: 'y', turns: 0.5, mode: 'pre' } // stays face-up while the tray loads caps
      },
      instructions: [
        { text: 'Set 04_cap_plate face-up on the bench (pockets up, instructions facing you).', partIds: ['cap_plate'] }
      ],
      verify: 'Cap Plate face-up on the bench, pockets empty and pins rising.'
    });

    if (byId.has('alignment_tray')) {
      // Tray bottom rests ON the plate top (benchHolderZ); the plate's
      // alignment pins pass through the tray's open floor holes. Offsets
      // are relative to the tray's staging holder (x = -sideToolX), so
      // world x=0 needs offset +sideToolX. Starts/ends at bench staging.
      const trayBenchWork = [sideToolX, benchDy, benchHolderZ];
      const trayBenchHover = [sideToolX, benchDy, benchHolderZ + 30];
      // Arc height must clear the Body Plate deck: elongated sizes
      // raise the deck above the fixed 62 mm arc, and the arc→hover
      // diagonal then swept the tray corner through the deck.
      const trayArcZ = Math.max(62, bodyTopZ + 6);
      const trayBenchArc = [sideToolX * 0.5, benchDy * 0.5, trayArcZ];
      const trayBenchArcXY = [sideToolX, benchDy, trayArcZ];
      // Phases mirror step 7: seat -> POUR (dwell, caps drop one by one
      // into the funnels) -> lift +10 (clear of the alignment pins) ->
      // SHAKE (±6 mm, caps ride in the funnels) -> re-seat + settle
      // dwell (caps drop into the pockets) -> lift off, carry the tray
      // to staging -> FLIP dwell at height (bench plate exposed:
      // failed dome-up caps lift clear, turn in the air, drop back
      // dome-down) -> park. Overlay fractions computed from these
      // exact waypoints.
      const loadCapsWaypoints = [
        [0, 0, 0], // bench staging
        // Rise vertically at staging, then translate at height
        // (bottom above the Body Plate deck), then descend —
        // the old diagonal arc dipped the tray through the
        // corner thumb caps and the Body Plate.
        [0, 0, 62],
        trayBenchArc,
        trayBenchArcXY, // translate at arc height, then descend vertically
        trayBenchHover, // hover above the bench plate
        trayBenchWork, trayBenchWork, trayBenchWork, trayBenchWork, trayBenchWork,
        trayBenchWork, trayBenchWork, trayBenchWork, trayBenchWork, // seat + pour dwell (8 dwells)
        [trayBenchWork[0], trayBenchWork[1], trayBenchWork[2] + 10], // lift clear of pins
        [trayBenchWork[0] + 6, trayBenchWork[1], trayBenchWork[2] + 10],
        [trayBenchWork[0] - 6, trayBenchWork[1], trayBenchWork[2] + 10],
        [trayBenchWork[0] + 6, trayBenchWork[1], trayBenchWork[2] + 10],
        [trayBenchWork[0] - 6, trayBenchWork[1], trayBenchWork[2] + 10],
        trayBenchWork, trayBenchWork, trayBenchWork, trayBenchWork, // re-seat + settle dwell (3 dwells)
        trayBenchHover, // lift off
        trayBenchArcXY, // rise vertically, then translate at arc height
        trayBenchArc,
        [0, 0, 62],
        [0, 0, 62], [0, 0, 62], [0, 0, 62], [0, 0, 62], [0, 0, 62],
        [0, 0, 62], [0, 0, 62], [0, 0, 62], // flip dwell at height (8 dwells)
        [0, 0, 0] // back to bench staging
      ];
      const cf = segmentFractions(loadCapsWaypoints);
      pushStep({
        id: 'demo-tray-load-caps',
        phaseId: 'caplock',
        title: 'Load Caps with the Funnel Tray',
        summary: `The tray drops onto the face-up Cap Plate, caps pour in one by one, a shake seats them dome-down — then any that landed dome-up get flipped by hand.`,
        subassemblyLabel: 'Load Caps',
        activeIds: ['alignment_tray'],
        clipsSpecs: [{
          partId: 'alignment_tray',
          waypoints: loadCapsWaypoints,
          weight: 3.4
        }],
        cameraDir: [-0.85, 0.85, 1.2],
        cameraFocus: 'all',
        sampleStage: 'load-caps',
        sampleOptions: {
          loadCaps: {
            pourStart: cf[5], // first seat
            pourEnd: cf[13], // lift-off for the shake
            shakeStart: cf[14], // at +10, first shake pass
            shakeEnd: cf[18], // last shake pass
            settleEnd: cf[22], // settle dwell ends (caps in the pockets)
            flipStart: cf[25], // tray at staging hover, bench plate exposed
            flipEnd: cf[33] // flip dwell ends (last staging-hover waypoint)
          }
        },
        instructions: [
          { text: `Drop 06_alignment_tray onto the face-up Cap Plate and pour in Size ${L.cap.code} caps — watch each one drop into its funnel, one by one.`, partIds: ['alignment_tray'] },
          { text: 'Lift the tray clear of the pins and shake gently — the funnels self-orient most caps dome-down into their pockets.', partIds: ['alignment_tray'] },
          { text: 'Lift the tray off and check for any caps still dome-up — flip them by hand, lifting each one clear of its neighbours. The animation flips the failures one or two at a time.', partIds: ['alignment_tray'] },
          { text: `Pour excess caps out the front chute back into storage.` }
        ],
        verify: `All ${L.capsuleCount} caps seated dome-down in the Cap Plate pockets.`
      });
    } else {
      pushStep({
        id: 'demo-load-caps-manual',
        phaseId: 'caplock',
        title: 'Load Caps by Hand',
        summary: 'No Alignment Tray fitted — place each cap dome-up into a Cap Plate pocket.',
        subassemblyLabel: 'Load Caps',
        activeIds: ['cap_plate'],
        clipsSpecs: [
          { partId: 'cap_plate', waypoints: [[0, benchDy, benchHolderDz], [0, benchDy, benchHolderDz + 10], [0, benchDy, benchHolderDz + 10], [0, benchDy, benchHolderDz]], weight: 1.5 }
        ],
        cameraDir: [-0.85, 0.85, 1.2],
        cameraFocus: 'all',
        sampleStage: 'bodies',
        place: {
          partId: 'cap_plate',
          offset: [0, benchDy, benchHolderDz],
          spin: { axis: 'y', turns: 0.5, mode: 'pre' }
        },
        instructions: [
          { text: `Place ${L.capsuleCount} caps dome-up into the face-up Cap Plate pockets, one at a time.`, partIds: ['cap_plate'] }
        ],
        verify: `All ${L.capsuleCount} caps seated dome-up.`
      });
    }
  }

  // Fit the Cap Retainer Plate onto the loaded bench Cap Plate, BEFORE
  // the flip: the retainer's Cap-facing side (45° flares) seats down
  // over the pocket mouths and its narrow throats (Ø between body OD
  // and cap OD) trap every cap, so the pair can be carried and flipped
  // as a single unit with zero caps falling out. The Cap Plate pins
  // pass through the retainer holes and protrude 3 mm above its
  // throat face, keying the two plates together.
  // Bench offset (verified against the clip pose math): the retainer
  // flies in spun π (Cap-facing side down); its local-T face then
  // lands exactly on the Cap Plate mouth plane.
  if (byId.has('middle_plate') && byId.has('cap_plate')) {
    const retainerBenchOffset = [0, benchDy, L.capPlateThick - L.zMidBot];
    pushStep({
      id: 'demo-fit-retainer',
      phaseId: 'caplock',
      title: 'Trap the Caps — Fit the Cap Retainer Plate',
      summary: `The Retainer drops Cap-facing side DOWN over the loaded Cap Plate: its 45° flares seat over the caps and its Ø${L.midThroatDia.toFixed(2)} mm throats trap them, so the pair flips as one unit.`,
      subassemblyLabel: 'Load Caps',
      activeIds: ['middle_plate'],
      clipsSpecs: [{
        partId: 'middle_plate',
        waypoints: [
          explodedStart('middle_plate', 10, 1.05),
          // Rise at exploded XY first, translate at +60 (clears the Body
          // Plate pin tips), then descend straight onto the mouths.
          [0, 0, retainerBenchOffset[2] + 60],
          [0, benchDy, retainerBenchOffset[2] + 60],
          retainerBenchOffset,
          retainerBenchOffset
        ],
        spin: { axis: 'y', turns: 0.5, mode: 'pre' },
        weight: 2.0
      }],
      cameraDir: [-0.85, 0.85, 1.2],
      cameraFocus: 'all',
      sampleStage: 'bench-caps',
      place: { partId: 'middle_plate', offset: retainerBenchOffset, spin: { axis: 'y', turns: 0.5, mode: 'pre' } },
      callout: {
        tone: 'tip',
        title: 'Caps Are Trapped Before the Flip',
        text: `Retainer throats are Ø${L.midThroatDia.toFixed(2)} mm — wider than bodies (Ø${L.bodyOD.toFixed(2)} mm, which slip through on the press) and narrower than caps (Ø${L.capOD.toFixed(2)} mm, which cannot pass). Flip the pair together; nothing can fall out.`
      },
      instructions: [
        { text: `Drop 03_middle_plate Cap-facing side DOWN over the loaded Cap Plate — flares seat over the caps, pins pass through its holes.`, partIds: ['middle_plate'] },
        { text: 'Lift the pair by the finger tabs — the retainer holds every cap, not pocket friction.' }
      ],
      verify: 'Retainer seated on the mouths, pins protruding 3 mm above its throat face.'
    });
  }

  if (byId.has('cap_plate') && byId.has('middle_plate')) {
    // Flip lift must clear the plate's half-width when vertical: a
    // fixed 75 dipped the corners of large plates (half-width ~97)
    // into the stack. The spin pivot is the mesh-bounds centre (align
    // pins push it above the plate's own mid-thickness), so lift =
    // middle top + margin + half-width + pivot z − holder z.
    const capBounds = byId.get('cap_plate')?.bounds;
    const capPivotZ = capBounds ? 0.5 * (capBounds.minZ + capBounds.maxZ) : L.capPlateThick * 0.5;
    const middleTopWorld = (byId.get('middle_plate')?.assemblyTransform?.position?.[2] ?? 0) + L.midPlateThick;
    const flipLift = Math.max(75, middleTopWorld + 3 + Math.max(L.plateHalfX, L.plateHalfY) + capPivotZ - (byId.get('cap_plate')?.assemblyTransform?.position?.[2] ?? 0));
    // The Retainer and Cap Plate flip as ONE unit: one group with
    // stagger 0 and equal weights, so both clips share t0/t1 and the
    // same spin angle θ(u) = (1 − ease(u))·π at every progress.
    // The plates spin about DIFFERENT pivots (the Cap Plate's bounds
    // centre is pushed up by its align pins) and the Cap Plate also
    // carries a permanent π Euler rotation, so identical holder
    // motion would let the Retainer float ~8–16 mm off the mouths
    // mid-flip. Instead the Retainer's path is sampled densely from
    // the Cap Plate's path plus a spin-dependent correction
    //   δ(u) = (−c·sin θ, 0, c·(1 − cos θ)),
    //   c = (capPlateThick + midPlateThick − alignPinHeight) / 2
    // The Z term keeps the face points level; the X term cancels the
    // pivot-offset shift along the (tilted) face normal — without it
    // the planes coincide only at θ=0/π and penetrate c·sin²θ mm
    // (up to ~4 mm) at 90°. At the bench θ=π: δ=(0,0,2c); seated: 0.
    // Dense sampling (not just the 4 corners) is what keeps the
    // correction tracking between segment eases — with only 4
    // waypoints the Retainer floated ~2.5 mm mid-translate.
    const capWaypoints = [
      [0, benchDy, benchHolderDz],
      [0, benchDy, flipLift],
      [0, 0, flipLift],
      [0, 0, 0]
    ];
    const flipC = (L.capPlateThick + L.midPlateThick - L.alignPinHeight) * 0.5;
    // Sample densely (200 slices): each slice is re-eased by
    // evalWaypointPath, and coarse slices deviate from the Cap
    // Plate's single global ease by up to ~5 mm. At 0.5% slices the
    // deviation is sub-0.05 mm and the pair reads as one rigid unit.
    const retainerWaypoints = Array.from({ length: 201 }, (_, k) => {
      const u = k / 200;
      const [x, y, z] = evalWaypointPath(capWaypoints, u);
      const theta = (1 - easeInOutCubic(u)) * Math.PI;
      return [x - flipC * Math.sin(theta), y, z + flipC * (1 - Math.cos(theta))];
    });
    pushStep({
      id: 'demo-flip-seat',
      phaseId: 'caplock',
      title: 'Book-Flip the Cap + Retainer Unit onto the Filled Bodies',
      summary: 'The trapped pair flips over together as one unit — retainer throats face the bodies, Cap pins drop into the Body Plate sockets and Body pins into the Cap Plate sockets.',
      subassemblyLabel: 'Cap & Lock',
      activeIds: ['middle_plate', 'cap_plate'],
      clipsSpecs: [{
        group: [
          {
            // Already seated on the bench Cap Plate (placed by
            // demo-fit-retainer); first waypoint is its bench offset.
            // Uniform segment fractions keep its sampled path locked
            // to the same u as the Cap Plate's length-weighted path.
            partId: 'middle_plate',
            waypoints: retainerWaypoints,
            segFractions: Array.from({ length: 200 }, () => 0.005),
            spin: { axis: 'y', turns: 0.5 },
            weight: 2.2
          },
          {
            // Flip in place at the bench, then translate at height
            // (plate bottom stays above the stack at every flip angle),
            // then drop straight down — pins slide into their sockets.
            // segFractions pinned to the length-derived values so the
            // shared-fraction path is identical to before.
            partId: 'cap_plate',
            waypoints: capWaypoints,
            segFractions: (() => {
              const f = segmentFractions(capWaypoints);
              return f.slice(1).map((v, i) => v - (i === 0 ? 0 : f[i]));
            })(),
            spin: { axis: 'y', turns: 0.5 },
            weight: 2.2
          }
        ],
        stagger: 0
      }],
      cameraDir: [0.92, 0.72, 1.12],
      cameraFocus: 'all',
      sampleStage: 'bodies', // caps stay hidden until seated — overlay caps would float mid-flip
      unplace: ['cap_plate', 'middle_plate'],
      installs: ['cap_plate', 'middle_plate'],
      instructions: [
        { text: 'Book-flip 04_cap_plate + 03_middle_plate left-to-right as one unit onto the filled Body Plate — the retainer stays seated on the caps the whole way.', partIds: ['cap_plate', 'middle_plate'] },
        { text: 'Drop straight down — Cap pins click into the Body Plate sockets and Body pins into the Cap Plate sockets; retainer throats face the bodies.', partIds: ['cap_plate', 'middle_plate'] }
      ],
      verify: 'Pins seated, retainer on the caps, plates flat on the Body Plate.'
    });
  }

  const pressTravel = L.currentGap >= 1.5 ? -L.currentGap : L.stroke;
  pushStep({
    id: 'demo-press-lock',
    phaseId: 'caplock',
    title: 'Press Straight Down — Lock Every Capsule at Once',
    summary: pressTravel < 0
      ? `Body, Retainer and Cap Plates drive down together ${L.currentGap.toFixed(1)} mm — bodies slip through the retainer throats and enter the caps until the Body Plate bottoms on the Base Plate.`
      : `Release and re-press to feel the ${L.stroke.toFixed(1)} mm stroke — the stack rebounds on the TPU springs when you let go.`,
    subassemblyLabel: 'Cap & Lock',
    activeIds: ['body_plate', 'middle_plate', 'cap_plate'],
    clipsSpecs: [{
      // One group so the nuts ride in the Body Plate wing pockets
      // through the press with identical timing.
      group: [...['body_plate', 'middle_plate', 'cap_plate'], ...(isM4 ? nutIds : [])].map(pid => ({
        partId: pid,
        waypoints: [[0, 0, 0], [0, 0, pressTravel], [0, 0, pressTravel], [0, 0, 0]],
        weight: 1.9
      })),
      stagger: 0
    }],
    cameraDir: [0.95, 0.8, 1.05],
    cameraFocus: 'all',
    sampleStage: 'bodies', // bodies sit on the stationary base deck; static caps would clip through the descending plate
    callout: {
      tone: 'warning',
      title: 'Press Evenly — and Stop at the Bottom',
      text: `Use both palms and press straight down. The Body Plate bottoming on the Base Plate deck is the stop — never force past it. ${pressTravel < 0 ? 'Tip: drag Press / Lock Preview to 100% in Assembled view to preview this stroke.' : 'Tip: set Press / Lock Preview to 0% first, then replay this step to watch the full stroke.'}`
    },
    instructions: [
      { text: `Press straight down evenly until the stack bottoms solidly (${L.stroke.toFixed(1)} mm stroke) — hook fingers through the Cap Plate's N/S finger tabs and push, or press with both palms. Bodies slip through the retainer throats and all ${L.capsuleCount} capsules click locked simultaneously.`, partIds: ['body_plate', 'middle_plate', 'cap_plate'] },
      { text: 'Let go — the TPU springs rebound the Body Plate to fill height automatically.' }
    ],
    verify: `All ${L.capsuleCount} capsules locked evenly, chamber at locked length ${L.lockedLen.toFixed(1)} mm.`
  });

  // Phase 4 — Unload & clean -------------------------------------------------
  if (byId.has('middle_plate') && byId.has('cap_plate')) {
    pushStep({
      id: 'demo-unload',
      phaseId: 'unload',
      title: 'Lift the Cap Stack & Pour Out the Finished Capsules',
      summary: `Middle + Cap Plates rise together as one unit — tip them over a clean tray and your ${L.capsuleCount} finished capsules pour out.`,
      subassemblyLabel: 'Unload Batch',
      activeIds: ['middle_plate', 'cap_plate'],
      clipsSpecs: [{
        // Park at +38 (no return): the stack stays lifted so the
        // teardown's Body Plate rise has clear headroom.
        group: ['middle_plate', 'cap_plate'].map(pid => ({
          partId: pid,
          waypoints: [[0, 0, 0], [0, 0, 38], [0, 0, 38]],
          weight: 1.7
        })),
        stagger: 0
      }],
      cameraDir: [0.85, 0.85, 1.25],
      cameraFocus: 'all',
      sampleStage: 'none',
      instructions: [
        { text: 'Lift 03_middle_plate and 04_cap_plate together, clear of the Body Plate.', partIds: ['middle_plate', 'cap_plate'] },
        { text: `Tip the stack over a clean tray and pour out all ${L.capsuleCount} locked capsules — no prying, no picking.` },
        { text: 'Wipe any loose powder from the Body Plate deck and you are ready for the next batch.' }
      ],
      verify: `${L.capsuleCount} finished capsules in the tray, plates empty and clean.`
    });
  }

  const teardownSpecs = [];
  // Keep the cap stack parked at +38 (step 16) while the Body Plate
  // rises — without these holds it would snap back to the seat and
  // the rising Body Plate would pass through it.
  if (byId.has('middle_plate')) teardownSpecs.push({ partId: 'middle_plate', waypoints: [[0, 0, 38], [0, 0, 38]], weight: 1.0, showTrail: false, atStart: true });
  if (byId.has('cap_plate')) teardownSpecs.push({ partId: 'cap_plate', waypoints: [[0, 0, 38], [0, 0, 38]], weight: 1.0, showTrail: false, atStart: true });
  if (isM4) {
    // Caps and bolts move as ONE unit (cap pressed on head): dropping
    // caps or bolts separately drives the shank/head through the
    // socket floor.
    teardownSpecs.push({
      group: retainerIds.map(pid => ({
        partId: pid,
        waypoints: [[0, 0, 0], [0, 0, -12], [0, 0, -12], [0, 0, 0]],
        weight: 1.1
      })),
      stagger: 0
    });
  } else {
    teardownSpecs.push({
      group: retainerIds.map(pid => ({
        partId: pid,
        waypoints: [[0, 0, 0], [0, 0, -14], [0, 0, -14], [0, 0, 0]],
        weight: 1.1
      })),
      stagger: 0.18
    });
  }
  teardownSpecs.push(
    // Body (with its captive nuts) and springs stay lifted at the end
    // (pulled out for rinsing) instead of returning through each other.
    {
      group: ['body_plate', ...(isM4 ? nutIds : [])].map(pid => ({
        partId: pid,
        waypoints: [[0, 0, 0], [0, 0, 34], [0, 0, 34]],
        weight: 1.6
      })),
      stagger: 0
    },
    {
      group: springIds.map(pid => ({
        partId: pid,
        waypoints: [[0, 0, 0], [0, 0, 18], [0, 0, 18]],
        weight: 1.1
      })),
      stagger: 0.18
    }
  );

  pushStep({
    id: 'demo-teardown-clean',
    phaseId: 'unload',
    title: 'Tool-Free Teardown & 10-Second Rinse',
    summary: isM4
      ? 'Hand-unscrew the 4 thumb caps, lift the Body Plate off, and pull the TPU springs out — every piece rinses open.'
      : 'Twist the 4 bayonet pins 90°, lift the Body Plate off, and pull the TPU springs out — every piece rinses open.',
    subassemblyLabel: 'Clean & Reassemble',
    activeIds: [...retainerIds, ...nutIds, 'body_plate', ...springIds],
    clipsSpecs: teardownSpecs,
    cameraDir: [1.05, -0.85, 0.95],
    cameraFocus: 'all',
    hardware: isM4
      ? [{ qty: 4, label: `M4 × ${L.m4BoltLen} mm screws + thumb caps` }, { qty: 4, label: 'M4 hex nuts' }]
      : [],
    instructions: isM4
      ? [
          { text: 'Hand-unscrew all 4× M4 Thumb Caps (no tools) and drop the bolts safely into their Base Plate pockets.', partIds: retainerIds },
          { text: 'Lift 02_body_plate straight up off the two guide columns and pull all 4 TPU springs out of their wells.', partIds: ['body_plate', ...springIds] },
          { text: 'Rinse every open, crevice-free piece in warm soapy water (cool water for PLA Tough+), shake dry and air-dry completely.' },
          { text: 'Reassemble in reverse: springs → Body Plate → retainers, then re-check body flush height before the next batch.' }
        ]
      : [
          { text: 'Twist each 11_bayonet_lock_pin 90° and pull it out — the Body Plate lifts straight off the guide columns.', partIds: retainerIds },
          { text: 'Pull all 4 TPU springs out of their wells.', partIds: springIds },
          { text: 'Rinse every open piece in warm soapy water, shake dry and air-dry completely, then re-lock the pins.' }
        ],
    verify: 'All parts dry, no powder trapped, press reassembled and body height re-checked.'
  });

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
    kind: 'demo',
    title: `${L.gridLabel} Capsule Filler — Usage Demo (Size ${L.cap.code})`,
    subtitle: `${steps.length} interactive steps • Exploded build-up, then one full batch: bodies, powder, scrape, caps, lock, unload & clean`,
    completionToast: `Demo complete — one batch of ${L.capsuleCount} Size ${L.cap.code} capsules ready!`,
    phases: phaseSummary,
    steps
  };
}
