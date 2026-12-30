#!/usr/bin/env node
/**
 * Clip-check CLI: runs the headless clip-testing framework over a
 * Capsule Filler assembly + its full Demo and/or Build Guide animations.
 *
 *   npm run clip:check                    # demo + guide, defaults (10x10, Size 00, M4)
 *   npm run clip:check -- --tour demo --config bayonet
 *   npm run clip:check -- --json report.json --top 30
 *   npm run clip:check -- --progress 41 --surface 3000 --volume all
 *
 * Exit code: 0 = no violations, 1 = at least one violation (or an error).
 * See src/cad/clip-test.js for the metrics and tolerance model.
 */
import { buildCapsuleFillerAssembly } from '../src/projects/capsule-filler/assembly.js';
import { buildCapsuleFillerUsageDemo } from '../src/projects/capsule-filler/usage-demo.js';
import { buildCapsuleFillerAssemblyGuide } from '../src/projects/capsule-filler/assembly-guide.js';
import { checkTour, checkStaticPose } from '../src/cad/clip-test.js';

const CONFIGS = {
  defaults: {},
  bayonet: { fastenerMode: 'zero-hardware' },
  'no-accessories': {
    includeAlignmentTray: false, includePowderGuard: false,
    includePowderSpreader: false, includeTamper: false
  },
  small: { gridRows: 2, gridCols: 3, capsuleSize: '5' },
  large: { gridRows: 12, gridCols: 12, capsuleSize: '000', pressStrokePct: 100 },
  'no-feet': { includeTpuFeet: false },
  'press-50': { pressStrokePct: 50 },
  hex: { boltHeadType: 'hex' },
  tall: { gridRows: 3, gridCols: 12, capsuleSize: '000', pressStrokePct: 100 },
  wide: { gridRows: 12, gridCols: 3, capsuleSize: '3' },
  tiny: { gridRows: 1, gridCols: 1, capsuleSize: '5' },
  el00: { capsuleSize: '00el' },
  instructions: { includeTopInstructions: true }
};

function parseArgs(argv) {
  const args = {
    tour: 'all', config: 'defaults', progress: 21, surface: 1200,
    volumeSamples: 1500, volume: 'flagged', json: null, top: 15, failOn: 'any',
    stepNumbers: null, verbose: false
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], next = () => argv[++i];
    switch (a) {
      case '--tour': args.tour = next(); break;
      case '--config': args.config = next(); break;
      case '--progress': args.progress = Number(next()); break;
      case '--surface': args.surface = Number(next()); break;
      case '--volume-samples': args.volumeSamples = Number(next()); break;
      case '--volume': args.volume = next(); break;
      case '--json': args.json = next(); break;
      case '--top': args.top = Number(next()); break;
      case '--fail-on': args.failOn = next(); break;
      case '--steps': args.stepNumbers = next().split(',').map(Number).filter(Boolean); break;
      case '--verbose': args.verbose = true; break;
      case '--help': case '-h':
        console.log('clip-check.mjs [--tour demo|guide|all] [--config defaults|bayonet|no-accessories|small|large|no-feet|press-50] [--progress N] [--surface N] [--volume-samples N] [--volume flagged|all|never] [--json file] [--top N] [--fail-on any|endpoint|never] [--steps 1,3,5] [--verbose]');
        process.exit(0);
      default: console.error(`unknown argument: ${a}`); process.exit(2);
    }
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
if (!(args.config in CONFIGS)) {
  console.error(`unknown --config '${args.config}' (available: ${Object.keys(CONFIGS).join(', ')})`);
  process.exit(2);
}
if (!['demo', 'guide', 'all'].includes(args.tour)) {
  console.error(`unknown --tour '${args.tour}' (available: demo, guide, all)`);
  process.exit(2);
}

const assembly = buildCapsuleFillerAssembly(CONFIGS[args.config]);
const checkOpts = {
  progressSamples: args.progress,
  surfaceSamples: args.surface,
  volumeSamples: args.volumeSamples,
  volumeMode: args.volume,
  stepNumbers: args.stepNumbers,
  verbose: args.verbose,
  // Non-printable reference hardware only: modelled M4 threads (ridges)
  // inherently interpenetrate the smooth nut bore by ~0.1 mm. Override is
  // recorded in every affected finding (ruleReason), not silent.
  pairRules: [
    {
      a: 'ref_m4_bolt_', b: 'ref_m4_nut_',
      tolerance: { maxSurfacePct: 30, maxVolumePctSmaller: 5, maxDepthMm: 0.25 },
      reason: 'modelled thread engagement (non-printable reference hardware)'
    },
    // Designed radial press-fit: socket teeth (min Ø6.88) on the Ø7.0 mm
    // SHCS head. Depth capped at 0.2 mm — an axial seating error (e.g.
    // the 0.4 mm socket-floor burial this fixed) still flags.
    {
      a: 'm4_thumb_cap_', b: 'ref_m4_bolt_',
      tolerance: { maxSurfacePct: 8, maxVolumePctSmaller: 1.0, maxDepthMm: 0.2 },
      reason: 'designed radial press-fit of socket teeth on bolt head'
    },
    // 45° throat/pocket flare grazing contact at rest: the cap-plate
    // pocket cones sit ~0.2 mm into the middle-plate throat flares
    // (vol 0.00% measured; the flares are designed to catch caps during
    // the flip). Depth capped at 0.25 mm — a real seating error flags.
    {
      a: 'middle_plate', b: 'cap_plate',
      tolerance: { maxSurfacePct: 0.5, maxVolumePctSmaller: 0.1, maxDepthMm: 0.25 },
      reason: '45° throat/pocket flare grazing contact at rest'
    },
    // Press bottoming: body-plate bottom face is coplanar with the base
    // deck and its guide-bore chamfers graze the column bases (vol
    // 0.00% measured). On small/narrow grids the same absolute contact
    // area is a larger % of the smaller plate, and the chamfer graze
    // reads up to 0.36 mm deep (tall 3x12, press 100). Depth capped
    // at 0.4 mm — a real seating overshoot still flags.
    {
      a: 'base_plate', b: 'body_plate',
      tolerance: { maxSurfacePct: 0.75, maxVolumePctSmaller: 0.1, maxDepthMm: 0.4 },
      reason: 'press bottoming deck contact + guide-bore chamfer graze'
    },
    // Seated flange contact: guard/tray bottom faces sit coplanar on
    // the body top by design (holder z = bodyTopZ); chamfer corners
    // read up to 0.11 mm deep with vol 0.00% measured. On tiny 1x1
    // plates the same absolute graze is a larger % of the plate.
    {
      a: 'body_plate', b: 'powder_guard',
      tolerance: { maxSurfacePct: 0.5, maxVolumePctSmaller: 0.1, maxDepthMm: 0.3 },
      reason: 'seated flange contact on body top (vol 0.00%)'
    },
    {
      a: 'body_plate', b: 'alignment_tray',
      tolerance: { maxSurfacePct: 0.5, maxVolumePctSmaller: 0.1, maxDepthMm: 0.3 },
      reason: 'seated flange contact on body top (vol 0.00%)'
    },
    // The bellows is modelled at free height; the body plate compresses
    // it by design (preload + press stroke). Surface/volume are not
    // meaningful for a rigid model of a compressing spring, so only the
    // depth is capped — at the designed maximum compression.
    {
      a: 'tpu_spring_', b: 'body_plate',
      tolerance: {
        maxSurfacePct: 100, maxVolumePctSmaller: 100,
        maxDepthMm: assembly.layout.springFreeH - assembly.layout.springCompH
      },
      reason: 'rigid free-height model of a compressing bellows; depth capped at designed max compression'
    }
  ]
};

const reports = [];
const t0 = Date.now();
reports.push(checkStaticPose(assembly, 'assembled', checkOpts));
reports.push(checkStaticPose(assembly, 'exploded', checkOpts));
if (args.tour === 'demo' || args.tour === 'all') {
  reports.push(checkTour(assembly, buildCapsuleFillerUsageDemo(assembly).steps, { ...checkOpts, tourName: 'demo' }));
}
if (args.tour === 'guide' || args.tour === 'all') {
  reports.push(checkTour(assembly, buildCapsuleFillerAssemblyGuide(assembly).steps, { ...checkOpts, tourName: 'guide' }));
}
const elapsedMs = Date.now() - t0;

const totalFindings = reports.reduce((s, r) => s + r.findings.length, 0);
const totalViolations = reports.reduce((s, r) => s + r.violations, 0);
const failFindings = reports.flatMap((r) => r.findings).filter((f) =>
  args.failOn === 'any' ? f.violated : args.failOn === 'endpoint' ? (f.violated && f.phase === 'endpoint') : false);

for (const r of reports) {
  console.log(`\n== ${r.tour}: ${r.stepsChecked} step(s), ${r.posesChecked} pose(s), ${r.pairsChecked} AABB-overlapping pair(s), ${r.violations} violation(s) ==`);
}
if (totalViolations === 0) {
  console.log(`\n✓ No clip violations (${totalFindings} flagged contact(s) within tolerance). ${elapsedMs} ms.`);
} else {
  // Dedupe by pair: a seated clip repeats at every later pose, so show the
  // worst occurrence per pair (findings are already sorted worst-first).
  const seenPairs = new Set();
  const worst = [];
  for (const f of reports.flatMap((r) => r.findings)) {
    const key = [f.a, f.b].sort().join(' <-> ');
    if (seenPairs.has(key)) continue;
    seenPairs.add(key);
    worst.push(f);
    if (worst.length >= args.top) break;
  }
  const distinctPairs = seenPairs.size;
  console.log(`\n✗ ${totalViolations} violation(s) across ${totalFindings} flagged pose(s), ${distinctPairs} distinct pair(s). Worst ${worst.length} distinct pair(s):`);
  for (const f of worst) {
    const vol = f.overlapPctSmaller !== null ? ` vol ${f.overlapPctSmaller.toFixed(2)}% of smaller (${f.overlapMm3.toFixed(1)} mm³)` : ' vol n/a';
    console.log(`  [${f.tour} ${f.stepNumber} @${Math.round(f.progress * 100)}% ${f.phase}] ${f.a} (${f.materialA || '?'}) ↔ ${f.b} (${f.materialB || '?'}) ${f.tier}: surface ${f.surfacePct.toFixed(2)}%${vol}, depth ${f.maxDepthMm.toFixed(2)} mm — ${f.reasons.join('; ')}`);
  }
}

if (args.json) {
  const { writeFileSync } = await import('node:fs');
  writeFileSync(args.json, JSON.stringify({
    config: args.config, tour: args.tour, checkOpts,
    elapsedMs, totalFindings, totalViolations, reports
  }, null, 2));
  console.log(`\nReport written to ${args.json}`);
}

process.exit(failFindings.length ? 1 : 0);
