/**
 * Parametric 10×10 Medical Capsule Filler — Capsule Standards, Presets & Parameters.
 *
 * All standard two-piece hard gelatin / HPMC (vegetarian) capsule dimensions are sourced
 * from Capsugel Coni-Snap® / Torpac industry technical reference tables (mm).
 *
 * Minimal-hardware architecture:
 *   - 4× Bambu TPU 95A accordion bellows springs (zero metal coil springs!)
 *   - Default mode: only 4× M4 screws (25/30/35 mm) + 4× M4 hex nuts + snap-on hand-turn caps
 *   - Zero-Hardware mode: 4× flat-printed PETG quarter-turn bayonet pins (0 metal parts!)
 *   - Configurable multi-size Capsule Tolerance Gauge (choose exact capsule sizes & sweep!)
 */

export const CAPSULE_SIZE_ORDER = ['000', '00el', '00', '0el', '0', '1', '2', '3', '4', '5'];

export const CAPSULE_SIZES = {
  '000': {
    code: '000',
    stencil: '000',
    label: 'Size 000 — 1.37 mL (Ø9.91 × 26.1 mm · Largest)',
    shortLabel: '000 (1.37 mL)',
    volMl: 1.37,
    bodyOD: 9.55,
    capOD: 9.91,
    bodyLen: 22.20,
    capLen: 12.95,
    lockedLen: 26.10,
    approxMg: '800–1600 mg'
  },
  '00el': {
    code: '00el',
    stencil: '00EL',
    label: 'Size 00el — 1.02 mL (Ø8.53 × 25.3 mm · Elongated 00)',
    shortLabel: '00el (1.02 mL)',
    volMl: 1.02,
    bodyOD: 8.18,
    capOD: 8.53,
    bodyLen: 22.20,
    capLen: 12.95,
    lockedLen: 25.30,
    approxMg: '600–1200 mg'
  },
  '00': {
    code: '00',
    stencil: '00',
    label: 'Size 00 — 0.91 mL (Ø8.53 × 23.3 mm · Most Popular)',
    shortLabel: '00 (0.91 mL)',
    volMl: 0.91,
    bodyOD: 8.18,
    capOD: 8.53,
    bodyLen: 20.22,
    capLen: 11.74,
    lockedLen: 23.30,
    approxMg: '550–1100 mg'
  },
  '0el': {
    code: '0el',
    stencil: '0EL',
    label: 'Size 0el — 0.78 mL (Ø7.65 × 23.5 mm · Elongated 0)',
    shortLabel: '0el (0.78 mL)',
    volMl: 0.78,
    bodyOD: 7.34,
    capOD: 7.65,
    bodyLen: 20.19,
    capLen: 11.68,
    lockedLen: 23.50,
    approxMg: '470–940 mg'
  },
  '0': {
    code: '0',
    stencil: '0',
    label: 'Size 0 — 0.68 mL (Ø7.64 × 21.7 mm · Standard)',
    shortLabel: '0 (0.68 mL)',
    volMl: 0.68,
    bodyOD: 7.34,
    capOD: 7.64,
    bodyLen: 18.44,
    capLen: 10.72,
    lockedLen: 21.70,
    approxMg: '400–800 mg'
  },
  '1': {
    code: '1',
    stencil: '1',
    label: 'Size 1 — 0.50 mL (Ø6.91 × 19.4 mm · Medium)',
    shortLabel: '1 (0.50 mL)',
    volMl: 0.50,
    bodyOD: 6.63,
    capOD: 6.91,
    bodyLen: 16.61,
    capLen: 9.78,
    lockedLen: 19.40,
    approxMg: '300–600 mg'
  },
  '2': {
    code: '2',
    stencil: '2',
    label: 'Size 2 — 0.37 mL (Ø6.35 × 18.0 mm · Small-Med)',
    shortLabel: '2 (0.37 mL)',
    volMl: 0.37,
    bodyOD: 6.07,
    capOD: 6.35,
    bodyLen: 15.27,
    capLen: 8.94,
    lockedLen: 18.00,
    approxMg: '220–440 mg'
  },
  '3': {
    code: '3',
    stencil: '3',
    label: 'Size 3 — 0.30 mL (Ø5.82 × 15.9 mm · Small)',
    shortLabel: '3 (0.30 mL)',
    volMl: 0.30,
    bodyOD: 5.57,
    capOD: 5.82,
    bodyLen: 13.59,
    capLen: 8.08,
    lockedLen: 15.90,
    approxMg: '180–360 mg'
  },
  '4': {
    code: '4',
    stencil: '4',
    label: 'Size 4 — 0.21 mL (Ø5.32 × 14.3 mm · Compact)',
    shortLabel: '4 (0.21 mL)',
    volMl: 0.21,
    bodyOD: 5.05,
    capOD: 5.32,
    bodyLen: 12.19,
    capLen: 7.21,
    lockedLen: 14.30,
    approxMg: '125–250 mg'
  },
  '5': {
    code: '5',
    stencil: '5',
    label: 'Size 5 — 0.13 mL (Ø4.91 × 11.1 mm · Micro)',
    shortLabel: '5 (0.13 mL)',
    volMl: 0.13,
    bodyOD: 4.68,
    capOD: 4.91,
    bodyLen: 9.30,
    capLen: 6.20,
    lockedLen: 11.10,
    approxMg: '80–150 mg'
  }
};

export const FASTENER_MODE_PRESETS = {
  'm4-bolts': {
    label: '4× M4 Screws + Hex Nuts + TPU Springs (Recommended · Micro-Adjustable)',
    fastenerMode: 'm4-bolts'
  },
  'zero-hardware': {
    label: 'Zero Metal Hardware — Printed Quarter-Turn Lock Pins + TPU Springs',
    fastenerMode: 'zero-hardware'
  }
};

export const BOLT_HEAD_PRESETS = {
  'shcs': {
    label: 'M4 Socket Head Machine Screw (Ø7.0 × 4.2 mm)',
    boltHeadType: 'shcs'
  },
  'hex': {
    label: 'M4 Hex Head Screw (6.9 mm AF × 3.0 mm)',
    boltHeadType: 'hex'
  }
};

export const GAUGE_SELECTION_PRESETS = {
  'common-three': {
    label: 'Popular Trio (00, 0, 1) — Fast ~20 min Board',
    sizes: ['00', '0', '1']
  },
  'active-only': {
    label: 'Active Capsule Size Only — Ultra-Fast ~8 min Strip',
    sizes: null // dynamically resolves to [params.capsuleSize]
  },
  'large-four': {
    label: 'Large Capsules (000, 00el, 00, 0el)',
    sizes: ['000', '00el', '00', '0el']
  },
  'small-five': {
    label: 'Small Capsules (1, 2, 3, 4, 5)',
    sizes: ['1', '2', '3', '4', '5']
  },
  'standard-eight': {
    label: 'All 8 Standard Sizes (000, 00, 0, 1, 2, 3, 4, 5)',
    sizes: ['000', '00', '0', '1', '2', '3', '4', '5']
  },
  'all-ten': {
    label: 'All 10 Sizes incl. Elongated (000 → 5)',
    sizes: CAPSULE_SIZE_ORDER.slice()
  }
};

export const PRINTER_PRESETS = {
  'bambu-h2s': {
    label: 'Bambu Lab H2S (340 × 320 × 340 mm)',
    bedWidth: 340,
    bedDepth: 320,
    bedHeight: 340
  },
  'bambu-p1x1': {
    label: 'Bambu P1 / X1 / A1 (256 × 256 × 256 mm)',
    bedWidth: 256,
    bedDepth: 256,
    bedHeight: 256
  },
  'standard-220': {
    label: 'Ender 3 / Prusa MK4 (220 × 220 × 250 mm)',
    bedWidth: 220,
    bedDepth: 220,
    bedHeight: 250
  },
  'mini-180': {
    label: 'Prusa MINI / A1 Mini (180 × 180 × 180 mm)',
    bedWidth: 180,
    bedDepth: 180,
    bedHeight: 180
  }
};

export function gaugeSizeKey(code) {
  return `gaugeSize_${code}`;
}

export const DEFAULT_PARAMS = {
  capsuleSize: '00',
  gridRows: 10,               // Number of capsule rows (front-to-back, Y axis: 1..12)
  gridCols: 10,               // Number of capsule columns (left-to-right, X axis: 1..12)
  fastenerMode: 'm4-bolts',
  boltHeadType: 'shcs',
  printerPreset: 'bambu-h2s',

  // Capsule hole & fit tolerances (diametral clearances in mm — dial in with Tolerance Gauge!)
  bodyClearance: 0.22,        // Diametral clearance added to bodyOD in Body Plate
  capClearance: 0.20,         // Diametral clearance added to capOD in Cap Plate
  bodyHeightTrim: 0.00,       // ±0.8 mm trim for brand-to-brand capsule length variation
  slideClearance: 0.22,       // Radial sliding clearance on linear guide posts & alignment pins
  boltClearance: 0.22,        // Radial clearance for M4 bolt bores & hex nut pockets

  // TPU Bellows Spring tuning (Bambu Lab TPU 95A / 95A HF / 90A)
  springWallThick: 1.35,      // Accordion wall thickness (thicker = stiffer rebound)

  // Accessories & ergonomic extras
  includeTopInstructions: true, // Engraved step-by-step operating instructions on top of Cap Plate
  includeAlignmentTray: true, // Funnel shaker alignment loader tray
  includePowderGuard: true,   // Anti-spill powder guard with corner pour-back spout
  includeTamper: true,        // Monolithic easy-clean powder tamper
  includeSpreader: true,      // Matched powder scraper card
  includeTpuFeet: true,       // 4× snap-in TPU non-slip corner pads
  includeCapGripper: true,    // TPU interference-fit cap gripper for safe flipping
  includePowderScoop: true,   // Cup-and-handle scoop for returning loose powder

  // Interactive 3D press-stroke preview (0% = Fill/Rest, 100% = Locked/Compressed; never alters exported STLs)
  pressStrokePct: 0,

  // Configurable Capsule Tolerance Gauge selection & sweep
  gaugePreset: 'common-three',
  gaugeSize_000: false,
  gaugeSize_00el: false,
  gaugeSize_00: true,
  gaugeSize_0el: false,
  gaugeSize_0: true,
  gaugeSize_1: true,
  gaugeSize_2: false,
  gaugeSize_3: false,
  gaugeSize_4: false,
  gaugeSize_5: false,
  gaugeTolMin: 0.10,          // Tightest diametral clearance step on gauge (mm)
  gaugeTolStep: 0.06,         // Increment between adjacent tolerance columns (mm)
  gaugeStepCount: 5,          // Number of tolerance columns per capsule size (3..7)
  gaugeIncludeMiddleTest: true, // Include 3rd stepped Middle-Plate cap-catch / body-pass test hole

  // Printer Build Volume
  bedWidth: 340,
  bedDepth: 320,
  bedHeight: 340
};

function clamp(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function getSelectedGaugeSizes(params) {
  const selected = [];
  for (let i = 0; i < CAPSULE_SIZE_ORDER.length; i++) {
    const code = CAPSULE_SIZE_ORDER[i];
    if (params[gaugeSizeKey(code)]) selected.push(code);
  }
  return selected;
}

export function validateParams(raw = {}) {
  const p = { ...DEFAULT_PARAMS, ...raw };

  if (!CAPSULE_SIZES[p.capsuleSize]) p.capsuleSize = DEFAULT_PARAMS.capsuleSize;
  p.gridRows = Math.round(clamp(p.gridRows, 1, 12, DEFAULT_PARAMS.gridRows));
  p.gridCols = Math.round(clamp(p.gridCols, 1, 12, DEFAULT_PARAMS.gridCols));
  if (!FASTENER_MODE_PRESETS[p.fastenerMode]) p.fastenerMode = DEFAULT_PARAMS.fastenerMode;
  if (!BOLT_HEAD_PRESETS[p.boltHeadType]) p.boltHeadType = DEFAULT_PARAMS.boltHeadType;
  if (!GAUGE_SELECTION_PRESETS[p.gaugePreset]) p.gaugePreset = DEFAULT_PARAMS.gaugePreset;
  if (!PRINTER_PRESETS[p.printerPreset]) p.printerPreset = DEFAULT_PARAMS.printerPreset;

  p.bodyClearance = clamp(p.bodyClearance, 0.06, 0.55, DEFAULT_PARAMS.bodyClearance);
  p.capClearance = clamp(p.capClearance, 0.06, 0.55, DEFAULT_PARAMS.capClearance);
  p.bodyHeightTrim = clamp(p.bodyHeightTrim, -0.80, 0.80, DEFAULT_PARAMS.bodyHeightTrim);
  p.slideClearance = clamp(p.slideClearance, 0.10, 0.45, DEFAULT_PARAMS.slideClearance);
  p.boltClearance = clamp(p.boltClearance, 0.08, 0.40, DEFAULT_PARAMS.boltClearance);
  p.springWallThick = clamp(p.springWallThick, 0.90, 2.00, DEFAULT_PARAMS.springWallThick);

  p.includeTopInstructions = Boolean(p.includeTopInstructions);
  p.includeAlignmentTray = Boolean(p.includeAlignmentTray);
  p.includePowderGuard = Boolean(p.includePowderGuard);
  p.includeTamper = Boolean(p.includeTamper);
  p.includeSpreader = Boolean(p.includeSpreader);
  p.includeTpuFeet = Boolean(p.includeTpuFeet);
  p.includeCapGripper = Boolean(p.includeCapGripper);
  p.includePowderScoop = Boolean(p.includePowderScoop);

  p.pressStrokePct = Math.round(clamp(p.pressStrokePct, 0, 100, DEFAULT_PARAMS.pressStrokePct));

  for (let i = 0; i < CAPSULE_SIZE_ORDER.length; i++) {
    const k = gaugeSizeKey(CAPSULE_SIZE_ORDER[i]);
    p[k] = Boolean(p[k]);
  }
  p.gaugeTolMin = clamp(p.gaugeTolMin, 0.04, 0.30, DEFAULT_PARAMS.gaugeTolMin);
  p.gaugeTolStep = clamp(p.gaugeTolStep, 0.02, 0.14, DEFAULT_PARAMS.gaugeTolStep);
  p.gaugeStepCount = Math.round(clamp(p.gaugeStepCount, 3, 7, DEFAULT_PARAMS.gaugeStepCount));
  p.gaugeIncludeMiddleTest = Boolean(p.gaugeIncludeMiddleTest);

  p.bedWidth = Math.round(clamp(p.bedWidth, 160, 500, DEFAULT_PARAMS.bedWidth));
  p.bedDepth = Math.round(clamp(p.bedDepth, 160, 500, DEFAULT_PARAMS.bedDepth));
  p.bedHeight = Math.round(clamp(p.bedHeight, 150, 500, DEFAULT_PARAMS.bedHeight));

  return p;
}

export function applyPreset(currentParams, presetGroup, presetKey) {
  const next = { ...currentParams };

  if (presetGroup === 'capsule' && CAPSULE_SIZES[presetKey]) {
    next.capsuleSize = presetKey;
    if (next.gaugePreset === 'active-only') {
      for (const code of CAPSULE_SIZE_ORDER) {
        next[gaugeSizeKey(code)] = code === presetKey;
      }
    }
    return validateParams(next);
  }

  if (presetGroup === 'fastener' && FASTENER_MODE_PRESETS[presetKey]) {
    next.fastenerMode = presetKey;
    return validateParams(next);
  }

  if (presetGroup === 'boltHead' && BOLT_HEAD_PRESETS[presetKey]) {
    next.boltHeadType = presetKey;
    return validateParams(next);
  }

  if (presetGroup === 'gauge' && GAUGE_SELECTION_PRESETS[presetKey]) {
    next.gaugePreset = presetKey;
    const preset = GAUGE_SELECTION_PRESETS[presetKey];
    const activeCodes = new Set(preset.sizes || [next.capsuleSize || DEFAULT_PARAMS.capsuleSize]);
    for (const code of CAPSULE_SIZE_ORDER) {
      next[gaugeSizeKey(code)] = activeCodes.has(code);
    }
    return validateParams(next);
  }

  if (presetGroup === 'printer' && PRINTER_PRESETS[presetKey]) {
    const { label, ...dims } = PRINTER_PRESETS[presetKey];
    next.printerPreset = presetKey;
    Object.assign(next, dims);
    return validateParams(next);
  }

  return validateParams(next);
}

export function encodeParamsToString(params) {
  const clean = validateParams(params);
  const json = JSON.stringify(clean);
  if (typeof btoa === 'function') {
    return btoa(unescape(encodeURIComponent(json)));
  }
  return Buffer.from(json, 'utf8').toString('base64');
}

export function decodeParamsFromString(str) {
  const trimmed = String(str || '').trim();
  if (!trimmed) return validateParams(DEFAULT_PARAMS);
  if (trimmed.startsWith('{')) {
    return validateParams(JSON.parse(trimmed));
  }
  const json = typeof atob === 'function'
    ? decodeURIComponent(escape(atob(trimmed)))
    : Buffer.from(trimmed, 'base64').toString('utf8');
  return validateParams(JSON.parse(json));
}
