/**
 * Parametric 100% 3D-Printable Angle-izer Multi-Angle Template Tool
 * Configuration, Presets & Serialization.
 *
 * Tuned for Bambu Lab H2S (340 x 320 x 340 mm) flat-diagonal printing in PLA Tough+
 * with zero metal hardware and zero supports!
 */

export const LAYOUT_PRESETS = {
  'h2s-max-classic': {
    label: 'H2S Max Diagonal 4-Arm (2× 430 mm + 2× 260 mm) — 2 Flat Plates',
    armCount: 4,
    longArmLength: 430,
    shortArmLength: 260,
    armWidth: 34,
    armThickness: 6.0
  },
  'h2s-max-equal-4': {
    label: 'H2S Max Diagonal 4-Arm Equal (4× 430 mm) — 4 Flat Plates',
    armCount: 4,
    longArmLength: 430,
    shortArmLength: 430,
    armWidth: 34,
    armThickness: 6.0
  },
  'h2s-max-equal-6': {
    label: 'H2S Max Diagonal 6-Arm Polygon (2× 430 mm + 4× 260 mm)',
    armCount: 6,
    longArmLength: 430,
    shortArmLength: 260,
    armWidth: 34,
    armThickness: 6.0
  },
  'h2s-dual-390': {
    label: 'H2S Dual-Diagonal 4-Arm Equal (4× 390 mm) — 2 Flat Plates',
    armCount: 4,
    longArmLength: 390,
    shortArmLength: 390,
    armWidth: 34,
    armThickness: 6.0
  },
  'p1x1-max-classic': {
    label: 'Compact Diagonal 4-Arm (2× 310 mm + 2× 200 mm) — 256×256 Beds',
    armCount: 4,
    longArmLength: 310,
    shortArmLength: 200,
    armWidth: 32,
    armThickness: 5.5,
    lSquareLength: 245
  }
};

export const FASTENER_PRESETS = {
  'lay-flat-m12': {
    label: '100% Printable Lay-Flat Bi-Flat M12×2.8 (Max Strength PLA Tough+)',
    boltOrientation: 'lay-flat',
    threadDia: 12.0,
    threadPitch: 2.8,
    knobDia: 32.0,
    knobHeight: 13.0
  },
  'vertical-m12': {
    label: '100% Printable Vertical Smooth M12×2.8 (Full 360° Threads)',
    boltOrientation: 'vertical',
    threadDia: 12.0,
    threadPitch: 2.8,
    knobDia: 32.0,
    knobHeight: 13.0
  },
  'lay-flat-m10': {
    label: '100% Printable Slim Lay-Flat M10×2.4 (Compact Joints)',
    boltOrientation: 'lay-flat',
    threadDia: 10.0,
    threadPitch: 2.4,
    knobDia: 29.0,
    knobHeight: 12.0
  }
};

export const TSLOT_PRESETS = {
  'reverse-chamfer': {
    label: 'Reverse-Chamfer Inward-Lock T-Slot (Pulls Rails Together — Zero Bow)',
    tSlotStyle: 'reverse-chamfer'
  },
  'flat-90': {
    label: 'Flat 90° Zero-Wedge T-Slot (Prints Upside-Down — Neutral Clamp)',
    tSlotStyle: 'flat-90'
  },
  'bevel-45': {
    label: 'Legacy 45° Bevel T-Slot (Drop-In Prolonged Bolts for Existing Arms)',
    tSlotStyle: 'bevel-45'
  }
};

export const SCALE_PRESETS = {
  dual: {
    label: 'Dual Scale — Metric (cm / 5 mm) + Imperial (in / ¼")',
    scaleMode: 'dual'
  },
  'metric-dual': {
    label: 'Metric + Metric — Both Sides (cm / 5 mm)',
    scaleMode: 'metric-dual'
  },
  metric: {
    label: 'Metric Only (cm / 5 mm ticks)',
    scaleMode: 'metric'
  },
  imperial: {
    label: 'Imperial Only (inches / ¼" ticks)',
    scaleMode: 'imperial'
  },
  smooth: {
    label: 'Smooth Unmarked Arms (Fastest Slice & Print)',
    scaleMode: 'smooth'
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

export const DEFAULT_PARAMS = {
  layoutPreset: 'h2s-max-classic',
  fastenerPreset: 'lay-flat-m12',
  tSlotPreset: 'reverse-chamfer',
  scalePreset: 'dual',
  printerPreset: 'bambu-h2s',

  // Arm Geometry
  armCount: 4,                // 4 (classic quad) or 6 (extended polygon)
  longArmLength: 430.0,       // Maxed-out flat diagonal length on 340x320 bed (mm)
  shortArmLength: 260.0,      // Agile cross-arm length (mm)
  armWidth: 34.0,             // Wide enough for twin stiff beams + clear dual scale + flush knob
  armThickness: 6.0,          // Rigid 6 mm beam thickness for 430 mm span in PLA Tough+
  tSlotStyle: 'reverse-chamfer', // 'reverse-chamfer' (pulls rails together) | 'flat-90' | 'bevel-45'
  scaleMode: 'dual',          // 'dual' | 'metric-dual' | 'metric' | 'imperial' | 'smooth'
  flushShortArms: false,      // Optional stepped drop-center top arms (default OFF = classic full-slot travel)

  // Optional Fixed 90° Monolithic L-Square Piece
  includeLSquare: true,       // Optional fixed 90° slotted L-square compatible with all T-bolts & knobs
  lSquareLength: 310.0,       // Maxed-out flat leg length on 340×320 mm H2S bed (mm)

  // 100% Printable FDM Coarse Thread Fasteners
  boltOrientation: 'lay-flat', // 'lay-flat' (bi-flat horizontal) | 'vertical' (full 360°)
  threadDia: 12.0,            // Nominal outer major diameter (mm)
  threadPitch: 2.8,           // Coarse 45°-flank FDM pitch (mm)
  boltHeadLength: 22.0,       // Adjustable prolonged rectangular anti-spin T-head length (mm)
  knobDia: 32.0,              // Ergonomic 6-lobe star knob OD (<= armWidth so never overhangs edge!)
  knobHeight: 13.0,           // Thumb nut height (~4.6 turns engaged)

  // Print Fit Tolerances (tuned for Bambu PLA Tough+ at 0.16 mm layers)
  threadClearance: 0.24,      // Radial clearance added to internal nut thread (mm)
  slotClearance: 0.30,        // Radial clearance between bolt shank & arm slot (mm)

  // Extras & Live 3D Pose
  previewAngle: 105,          // Assembled 3D view pose angle (deg)
  includeSpareFastener: true, // Adds +1 spare printable T-bolt + star-knob on the print plates
  includeFrictionWashers: false, // Optional thin flat-printed washers for extra clamping grip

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

export function validateParams(raw = {}) {
  const p = { ...DEFAULT_PARAMS, ...raw };

  p.armCount = Number(p.armCount) >= 6 ? 6 : 4;
  p.threadDia = clamp(p.threadDia, 9.0, 14.0, DEFAULT_PARAMS.threadDia);
  p.threadPitch = clamp(p.threadPitch, 2.0, 3.2, DEFAULT_PARAMS.threadPitch);

  const minArmWidth = Math.ceil(p.threadDia + 16.0);
  p.armWidth = clamp(p.armWidth, Math.max(26.0, minArmWidth), 44.0, Math.max(minArmWidth, DEFAULT_PARAMS.armWidth));
  p.armThickness = clamp(p.armThickness, 4.5, 8.5, DEFAULT_PARAMS.armThickness);

  p.longArmLength = clamp(p.longArmLength, 140.0, 445.0, DEFAULT_PARAMS.longArmLength);
  p.shortArmLength = clamp(p.shortArmLength, 120.0, 445.0, DEFAULT_PARAMS.shortArmLength);

  p.knobDia = clamp(p.knobDia, Math.max(24.0, p.threadDia + 14.0), 42.0, DEFAULT_PARAMS.knobDia);
  p.knobHeight = clamp(p.knobHeight, 10.0, 18.0, DEFAULT_PARAMS.knobHeight);
  p.boltHeadLength = clamp(p.boltHeadLength, 10.0, 40.0, DEFAULT_PARAMS.boltHeadLength);

  p.boltOrientation = p.boltOrientation === 'vertical' ? 'vertical' : 'lay-flat';
  p.tSlotStyle = ['reverse-chamfer', 'flat-90', 'bevel-45'].includes(p.tSlotStyle)
    ? p.tSlotStyle
    : 'reverse-chamfer';
  p.tSlotPreset = p.tSlotStyle;
  p.scaleMode = ['dual', 'metric-dual', 'metric', 'imperial', 'smooth'].includes(p.scaleMode)
    ? p.scaleMode
    : 'dual';
  p.scalePreset = p.scaleMode;
  p.flushShortArms = Boolean(p.flushShortArms);
  p.includeLSquare = Boolean(p.includeLSquare);
  p.lSquareLength = clamp(p.lSquareLength, 120.0, 340.0, DEFAULT_PARAMS.lSquareLength);

  p.threadClearance = clamp(p.threadClearance, 0.12, 0.48, DEFAULT_PARAMS.threadClearance);
  p.slotClearance = clamp(p.slotClearance, 0.12, 0.60, DEFAULT_PARAMS.slotClearance);
  const minPoseDeg = p.flushShortArms ? 45 : 35;
  const maxPoseDeg = p.flushShortArms ? 135 : 145;
  p.previewAngle = clamp(p.previewAngle, minPoseDeg, maxPoseDeg, DEFAULT_PARAMS.previewAngle);

  p.includeSpareFastener = Boolean(p.includeSpareFastener);
  p.includeFrictionWashers = Boolean(p.includeFrictionWashers);

  p.bedWidth = Math.round(clamp(p.bedWidth, 150, 500, DEFAULT_PARAMS.bedWidth));
  p.bedDepth = Math.round(clamp(p.bedDepth, 150, 500, DEFAULT_PARAMS.bedDepth));
  p.bedHeight = Math.round(clamp(p.bedHeight, 150, 500, DEFAULT_PARAMS.bedHeight));

  return p;
}

export function applyPreset(currentParams, presetGroup, presetKey) {
  const maps = {
    layout: LAYOUT_PRESETS,
    fastener: FASTENER_PRESETS,
    tSlot: TSLOT_PRESETS,
    scale: SCALE_PRESETS,
    printer: PRINTER_PRESETS
  };
  const group = maps[presetGroup];
  if (!group || !group[presetKey]) return validateParams(currentParams);
  const next = { ...currentParams, ...group[presetKey] };
  if (presetGroup === 'layout') next.layoutPreset = presetKey;
  if (presetGroup === 'fastener') next.fastenerPreset = presetKey;
  if (presetGroup === 'tSlot') next.tSlotPreset = presetKey;
  if (presetGroup === 'scale') next.scalePreset = presetKey;
  if (presetGroup === 'printer') next.printerPreset = presetKey;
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
