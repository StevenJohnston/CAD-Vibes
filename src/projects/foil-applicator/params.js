/**
 * Parametric Stained Glass Copper Foil Applicator Configuration, Presets & Serialization.
 * Supports standard stained glass copper foil widths (3/16", 7/32", 1/4", 5/16", 3/8"),
 * on-hand bearings (624ZZ / 608-2RS) or 100% 3D-printed pin axles, and printer build volumes.
 */

export const FOIL_PRESETS = {
  '7-32': {
    label: '7/32" (5.56 mm) — Standard Stained Glass',
    foilLabel: '7/32"',
    foilWidth: 5.56,
    glassThickness: 3.2
  },
  '3-16': {
    label: '3/16" (4.76 mm) — Fine Line / Thin Glass',
    foilLabel: '3/16"',
    foilWidth: 4.76,
    glassThickness: 2.8
  },
  '1-4': {
    label: '1/4" (6.35 mm) — Heavy / Textured Glass',
    foilLabel: '1/4"',
    foilWidth: 6.35,
    glassThickness: 3.6
  },
  '5-16': {
    label: '5/16" (7.94 mm) — Deep Wrap / Thick Glass',
    foilLabel: '5/16"',
    foilWidth: 7.94,
    glassThickness: 4.2
  },
  '3-8': {
    label: '3/8" (9.53 mm) — Extra Wide / Fused Glass',
    foilLabel: '3/8"',
    foilWidth: 9.53,
    glassThickness: 5.0
  }
};

export const ROLLER_PRESETS = {
  '624ZZ': {
    label: '624ZZ Bearing (4 × 13 × 5 mm, M4) — On-Hand Kit',
    rollerMode: 'bearing',
    bearingName: '624ZZ',
    bearingOD: 13.0,
    bearingID: 4.0,
    bearingWidth: 5.0,
    rollerBolt: 4.0,
    rollerOD: 20.0
  },
  '608-2RS': {
    label: '608-2RS Bearing (8 × 22 × 7 mm, M8)',
    rollerMode: 'bearing',
    bearingName: '608-2RS',
    bearingOD: 22.0,
    bearingID: 8.0,
    bearingWidth: 7.0,
    rollerBolt: 8.0,
    rollerOD: 28.0
  },
  'printed-pin': {
    label: '100% 3D-Printed Pin Axle (No Hardware Required)',
    rollerMode: 'printed',
    bearingName: 'Printed Pin',
    bearingOD: 0,
    bearingID: 6.0,
    bearingWidth: 0,
    rollerBolt: 6.0,
    rollerOD: 20.0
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
  foilPreset: '7-32',
  rollerPreset: '624ZZ',
  printerPreset: 'bambu-h2s',

  // Copper Foil & Stained Glass Specs
  foilLabel: '7/32"',
  foilWidth: 5.56,            // Standard 7/32" copper foil tape width (mm)
  glassThickness: 3.2,        // Standard ~1/8" (3.0-3.3 mm) stained glass thickness
  spoolOD: 106.0,             // Full 36-yard copper foil roll outer diameter
  spoolCoreID: 76.2,          // Standard 3-inch cardboard/plastic core ID

  // Guide Roller / Bearing Specs
  rollerMode: 'bearing',
  bearingName: '624ZZ',
  bearingOD: 13.0,
  bearingID: 4.0,
  bearingWidth: 5.0,
  rollerBolt: 4.0,
  rollerOD: 20.0,

  // Dispenser Ergonomics & Optional Parts
  bodyWidth: 48.0,            // Wide weighted benchtop base width
  baseThickness: 9.0,         // Base thickness (fits underside penny/washer ballast pockets)
  guideChannelLength: 48.0,   // Front self-centering foiling channel length
  includeBurnisherFid: true,  // Companion 3D-printable copper foil burnishing fid
  includeSpoolCover: true,    // Knurled quick-swap spool retaining cap
  includeWeightedCavities: true, // Underside Ø20.5 mm ballast pockets (US pennies / M10 washers)

  // 3D Print Fit Tolerances
  fitClearance: 0.18,         // Snap-in & keyway sliding fit clearance (per side)
  bearingFitClearance: 0.12,  // Bearing press-fit radial clearance
  foilChannelClearance: 0.35, // Total width clearance on copper foil trough for zero-snag glide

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

  p.foilWidth = clamp(p.foilWidth, 4.0, 12.0, DEFAULT_PARAMS.foilWidth);
  p.glassThickness = clamp(p.glassThickness, 1.8, 6.0, DEFAULT_PARAMS.glassThickness);
  p.spoolCoreID = clamp(p.spoolCoreID, 50.0, 82.0, DEFAULT_PARAMS.spoolCoreID);
  p.spoolOD = clamp(p.spoolOD, Math.max(82.0, p.spoolCoreID + 14.0), 130.0, DEFAULT_PARAMS.spoolOD);

  p.bearingOD = clamp(p.bearingOD, 0, 26, DEFAULT_PARAMS.bearingOD);
  p.bearingID = clamp(p.bearingID, 3, 10, DEFAULT_PARAMS.bearingID);
  p.bearingWidth = clamp(p.bearingWidth, 0, 9, DEFAULT_PARAMS.bearingWidth);
  p.rollerBolt = clamp(p.rollerBolt, 3, 8, DEFAULT_PARAMS.rollerBolt);

  const minRollerOD = p.rollerMode === 'bearing'
    ? Math.max(17.0, p.bearingOD + 5.0)
    : 16.0;
  p.rollerOD = clamp(p.rollerOD, minRollerOD, 32.0, Math.max(minRollerOD, DEFAULT_PARAMS.rollerOD));

  p.bodyWidth = clamp(p.bodyWidth, 38.0, 72.0, DEFAULT_PARAMS.bodyWidth);
  p.baseThickness = clamp(p.baseThickness, 7.0, 14.0, DEFAULT_PARAMS.baseThickness);
  p.guideChannelLength = clamp(p.guideChannelLength, 34.0, 68.0, DEFAULT_PARAMS.guideChannelLength);

  p.includeBurnisherFid = Boolean(p.includeBurnisherFid);
  p.includeSpoolCover = Boolean(p.includeSpoolCover);
  p.includeWeightedCavities = Boolean(p.includeWeightedCavities);

  p.fitClearance = clamp(p.fitClearance, 0.06, 0.40, DEFAULT_PARAMS.fitClearance);
  p.bearingFitClearance = clamp(p.bearingFitClearance, 0.02, 0.35, DEFAULT_PARAMS.bearingFitClearance);
  p.foilChannelClearance = clamp(p.foilChannelClearance, 0.15, 0.80, DEFAULT_PARAMS.foilChannelClearance);

  p.bedWidth = Math.round(clamp(p.bedWidth, 150, 500, DEFAULT_PARAMS.bedWidth));
  p.bedDepth = Math.round(clamp(p.bedDepth, 150, 500, DEFAULT_PARAMS.bedDepth));
  p.bedHeight = Math.round(clamp(p.bedHeight, 150, 500, DEFAULT_PARAMS.bedHeight));

  return p;
}

export function applyPreset(currentParams, presetGroup, presetKey) {
  const maps = {
    foil: FOIL_PRESETS,
    roller: ROLLER_PRESETS,
    printer: PRINTER_PRESETS
  };
  const group = maps[presetGroup];
  if (!group || !group[presetKey]) return validateParams(currentParams);
  const next = { ...currentParams, ...group[presetKey] };
  if (presetGroup === 'foil') next.foilPreset = presetKey;
  if (presetGroup === 'roller') next.rollerPreset = presetKey;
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
    : Buffer.from(trimmed, 'utf8').toString('base64');
  return validateParams(JSON.parse(json));
}
