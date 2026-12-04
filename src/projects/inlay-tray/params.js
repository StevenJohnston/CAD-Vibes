/**
 * Parametric Inlay Tray Configuration, Presets & Serialization.
 * Designs a custom-fitted hollow inlay tray that nests cleanly inside an existing
 * tapered host tray with an inward back-wall protrusion and fully adjustable radii.
 */

export const FIT_PRESETS = {
  standard: {
    label: 'Standard Drop-In Fit (0.50 mm clearance/side)',
    fitClearance: 0.50
  },
  snug: {
    label: 'Snug Precision Fit (0.30 mm clearance/side)',
    fitClearance: 0.30
  },
  loose: {
    label: 'Easy Lift-Out Fit (0.80 mm clearance/side)',
    fitClearance: 0.80
  },
  exact: {
    label: 'Exact Host Cavity (0.00 mm clearance)',
    fitClearance: 0.00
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
  fitPreset: 'standard',
  printerPreset: 'bambu-h2s',

  // Host Tray Inner Dimensions (measured inside the existing tray)
  hostRimWidth: 139.0,          // Inner width at the rim (X, mm)
  hostRimDepth: 105.0,          // Inner depth at the rim (Y, mm)
  hostHeight: 35.0,             // Inner height from floor to rim (Z, mm)
  wallDraftDeg: 5.0,            // Outward wall slope from vertical (deg; 5° = 95° from floor)

  // Back-Wall Inward Protrusion (centered along the 139 mm back edge)
  protrusionWidth: 40.0,        // Protrusion length along the back wall at rim (mm)
  protrusionDepth: 13.0,        // Protrusion inward depth from the back wall (mm)
  protrusionOffsetX: 0.0,       // Horizontal offset from center along back wall (mm)
  protrusionMatchesDraft: true, // When ON, protrusion tapers with the same wall draft angle

  // Adjustable Corner & Floor Radii (measured on host tray inner cavity)
  wallCornerRadius: 8.0,        // Vertical outer wall corner radius (mm)
  floorRadius: 6.0,             // Wall-to-floor fillet radius (mm)
  protrusionWallRadius: 8.0,    // Fillet radius where protrusion meets back wall (mm)
  protrusionTipRadius: 12.0,    // Fillet radius on the inward corners of the protrusion (mm)

  // Inlay Tray Shell & Fit Parameters
  fitClearance: 0.50,           // Per-side clearance between host cavity and inlay outer wall (mm)
  trayHeight: 35.0,             // Inlay tray height (mm; default matches full 35 mm host height)
  wallThickness: 2.4,           // Inlay tray wall thickness (mm)
  floorThickness: 2.4,          // Inlay tray bottom floor thickness (mm)
  rimBevel: 0.5,                // Top rim chamfer/bevel for comfortable handling (mm)

  // Inner Floor Pebble Texture
  enablePebbleFloor: true,      // Organic Voronoi pebble texture on inner bottom floor
  pebbleSize: 4.5,              // Average pebble diameter (mm; naturally varies ~3–6 mm)
  pebbleDepth: 0.45,            // Pebble relief height / groove depth (mm; 0.3–0.6 mm typical)
  pebbleMargin: 2.0,            // Smooth flat border inside inner floor fillet (mm)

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
  const p = { ...DEFAULT_PARAMS, ...(raw || {}) };

  if (!FIT_PRESETS[p.fitPreset]) p.fitPreset = DEFAULT_PARAMS.fitPreset;
  if (!PRINTER_PRESETS[p.printerPreset]) p.printerPreset = DEFAULT_PARAMS.printerPreset;

  p.hostRimWidth = clamp(p.hostRimWidth, 60, 320, DEFAULT_PARAMS.hostRimWidth);
  p.hostRimDepth = clamp(p.hostRimDepth, 50, 300, DEFAULT_PARAMS.hostRimDepth);
  p.hostHeight = clamp(p.hostHeight, 10, 150, DEFAULT_PARAMS.hostHeight);
  p.wallDraftDeg = clamp(p.wallDraftDeg, 0, 20, DEFAULT_PARAMS.wallDraftDeg);

  p.protrusionWidth = clamp(p.protrusionWidth, 8, p.hostRimWidth - 20, DEFAULT_PARAMS.protrusionWidth);
  p.protrusionDepth = clamp(p.protrusionDepth, 2, p.hostRimDepth * 0.55, DEFAULT_PARAMS.protrusionDepth);
  const maxOffset = Math.max(0, (p.hostRimWidth - p.protrusionWidth) * 0.5 - 12);
  p.protrusionOffsetX = clamp(p.protrusionOffsetX, -maxOffset, maxOffset, DEFAULT_PARAMS.protrusionOffsetX);
  p.protrusionMatchesDraft = Boolean(p.protrusionMatchesDraft);

  p.wallCornerRadius = clamp(p.wallCornerRadius, 0.5, 25, DEFAULT_PARAMS.wallCornerRadius);
  p.floorRadius = clamp(p.floorRadius, 0.0, 15, DEFAULT_PARAMS.floorRadius);
  p.protrusionWallRadius = clamp(p.protrusionWallRadius, 0.5, 18, DEFAULT_PARAMS.protrusionWallRadius);
  p.protrusionTipRadius = clamp(p.protrusionTipRadius, 0.5, 20, DEFAULT_PARAMS.protrusionTipRadius);

  p.fitClearance = clamp(p.fitClearance, 0.0, 3.0, DEFAULT_PARAMS.fitClearance);
  p.trayHeight = clamp(p.trayHeight, 8, Math.max(p.hostHeight + 25, 60), DEFAULT_PARAMS.trayHeight);
  p.wallThickness = clamp(p.wallThickness, 1.2, 6.0, DEFAULT_PARAMS.wallThickness);
  p.floorThickness = clamp(p.floorThickness, 1.2, 8.0, DEFAULT_PARAMS.floorThickness);
  p.rimBevel = clamp(p.rimBevel, 0.0, Math.min(1.5, p.wallThickness * 0.38), DEFAULT_PARAMS.rimBevel);

  p.enablePebbleFloor = Boolean(p.enablePebbleFloor);
  p.pebbleSize = clamp(p.pebbleSize, 2.5, 9.0, DEFAULT_PARAMS.pebbleSize);
  p.pebbleDepth = clamp(p.pebbleDepth, 0.20, 1.20, DEFAULT_PARAMS.pebbleDepth);
  p.pebbleMargin = clamp(p.pebbleMargin, 0.8, 6.0, DEFAULT_PARAMS.pebbleMargin);

  p.bedWidth = clamp(p.bedWidth, 120, 500, DEFAULT_PARAMS.bedWidth);
  p.bedDepth = clamp(p.bedDepth, 120, 500, DEFAULT_PARAMS.bedDepth);
  p.bedHeight = clamp(p.bedHeight, 120, 500, DEFAULT_PARAMS.bedHeight);

  return p;
}

export function applyPreset(params, presetType, presetKey) {
  const next = { ...params };
  if (presetType === 'fit' && FIT_PRESETS[presetKey]) {
    next.fitPreset = presetKey;
    Object.assign(next, FIT_PRESETS[presetKey]);
  } else if (presetType === 'printer' && PRINTER_PRESETS[presetKey]) {
    next.printerPreset = presetKey;
    const pr = PRINTER_PRESETS[presetKey];
    next.bedWidth = pr.bedWidth;
    next.bedDepth = pr.bedDepth;
    next.bedHeight = pr.bedHeight;
  }
  return validateParams(next);
}

export function encodeParamsToString(params) {
  return JSON.stringify(validateParams(params), null, 2);
}

export function decodeParamsFromString(str) {
  const parsed = JSON.parse(str);
  return validateParams(parsed);
}
