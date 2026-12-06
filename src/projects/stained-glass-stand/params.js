/**
 * Parametric Stained Glass Corner Stand Configuration, Presets & Serialization.
 *
 * Designs a 2-piece (Left + Right) minimal bottom-corner slotted stand for stained glass:
 *   - Grips only the bottom two corners so maximum light passes through the back.
 *   - Automatically computes rear & front stabilizing foot depth from glass height,
 *     tilt angle, and desired tip-over safety margin angle (center-of-mass physics).
 *   - Prints flat on each stand's outer side face with ZERO supports and maximum layer strength.
 */

export const CONNECTION_PRESETS = {
  'connected-1pc': {
    label: '1-Piece Connected (Rear Bridge, No Bottom Bezel)'
  },
  'connected-bar': {
    label: '3-Piece Modular (Slide-In Rear Tie-Bar)'
  },
  'separate-2pc': {
    label: '2-Piece Independent Corners (Any Width)'
  }
};

export const GLASS_PRESETS = {
  'copper-foil': {
    label: 'Copper Foil / Thin Glass (3.5 mm + 0.50 mm)',
    glassThickness: 3.5,
    slotClearance: 0.50
  },
  'standard-solder': {
    label: 'Foil + Heavy Solder Edge (4.5 mm + 0.50 mm)',
    glassThickness: 4.5,
    slotClearance: 0.50
  },
  'lead-came': {
    label: 'Standard Lead Came Border (6.5 mm + 0.50 mm)',
    glassThickness: 6.5,
    slotClearance: 0.50
  },
  'zinc-frame': {
    label: 'Rigid Zinc Came Frame (9.5 mm + 0.60 mm)',
    glassThickness: 9.5,
    slotClearance: 0.60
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
  connectionMode: 'connected-1pc',
  glassPreset: 'standard-solder',
  printerPreset: 'bambu-h2s',

  // Stained Glass Piece Dimensions
  glassHeight: 250.0,           // Total height of the stained glass art (mm) — drives foot depth!
  glassWidth: 200.0,            // Width of the stained glass art (mm; sets corner spacing when connected)
  glassThickness: 4.5,          // Measured thickness at the edge/came/solder (mm)
  slotClearance: 0.50,          // Slide-in clearance added to glass thickness (mm)

  // Corner Stand Geometry & Display Angle
  tiltAngleDeg: 10.0,           // Backward lean angle from vertical (0° = upright, 10–20° typical)
  standWidth: 45.0,             // How far inward along the bottom edge each corner stand reaches (mm)
  standHeight: 60.0,            // How far up the vertical side edge each corner stand reaches (mm)
  bezelOverlap: 10.0,           // Front & back lip overlap onto the stained glass face (mm)
  bridgeDepth: 12.0,            // Front-to-back depth of the rear connecting bar (mm; no bottom bezel!)

  // Physics-Based Stability (Auto-Depth)
  stabilityAngleDeg: 12.0,      // Minimum bump/tipping safety angle past the Center of Mass (deg)
  extraBackDepth: 0.0,          // Optional manual fine-tune added to auto-computed back foot depth (mm)

  // Shell & Printability Details
  wallThickness: 3.0,           // Front & back bezel wall thickness (mm)
  sideWallThickness: 3.2,       // Outer corner end-cap wall thickness (mm)
  baseThickness: 4.0,           // Solid floor thickness underneath the glass bottom edge (mm)
  footTipHeight: 4.0,           // Tapered tip height at the rear & front foot ends (mm)
  slotLeadIn: 1.0,              // Gentle chamfer at the top mouth of the slot for easy insertion (mm)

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

  if (!CONNECTION_PRESETS[p.connectionMode]) p.connectionMode = DEFAULT_PARAMS.connectionMode;
  if (!GLASS_PRESETS[p.glassPreset]) p.glassPreset = DEFAULT_PARAMS.glassPreset;
  if (!PRINTER_PRESETS[p.printerPreset]) p.printerPreset = DEFAULT_PARAMS.printerPreset;

  p.glassHeight = clamp(p.glassHeight, 60, 700, DEFAULT_PARAMS.glassHeight);
  p.glassWidth = clamp(p.glassWidth, 60, 700, DEFAULT_PARAMS.glassWidth);
  p.glassThickness = clamp(p.glassThickness, 1.5, 16.0, DEFAULT_PARAMS.glassThickness);
  p.slotClearance = clamp(p.slotClearance, 0.10, 2.50, DEFAULT_PARAMS.slotClearance);

  p.tiltAngleDeg = clamp(p.tiltAngleDeg, 0.0, 35.0, DEFAULT_PARAMS.tiltAngleDeg);
  p.wallThickness = clamp(p.wallThickness, 1.6, 8.0, DEFAULT_PARAMS.wallThickness);
  p.sideWallThickness = clamp(p.sideWallThickness, 2.0, 8.0, DEFAULT_PARAMS.sideWallThickness);
  p.baseThickness = clamp(p.baseThickness, 2.4, 12.0, DEFAULT_PARAMS.baseThickness);
  p.footTipHeight = clamp(p.footTipHeight, 2.0, 12.0, DEFAULT_PARAMS.footTipHeight);

  p.bezelOverlap = clamp(p.bezelOverlap, 4.0, 30.0, DEFAULT_PARAMS.bezelOverlap);
  p.bridgeDepth = clamp(p.bridgeDepth, 6.0, 30.0, DEFAULT_PARAMS.bridgeDepth);

  // Ensure standWidth and standHeight are always comfortably larger than sideWall + bezelOverlap
  const minStandWidth = p.sideWallThickness + p.bezelOverlap + 6.0;
  const maxStandWidth = Math.max(minStandWidth, Math.min(140.0, p.glassWidth * 0.45));
  const minStandHeight = p.bezelOverlap + 8.0;
  p.standWidth = clamp(p.standWidth, minStandWidth, maxStandWidth, Math.max(DEFAULT_PARAMS.standWidth, minStandWidth));
  p.standHeight = clamp(p.standHeight, minStandHeight, 200.0, Math.max(DEFAULT_PARAMS.standHeight, minStandHeight));

  p.stabilityAngleDeg = clamp(p.stabilityAngleDeg, 4.0, 28.0, DEFAULT_PARAMS.stabilityAngleDeg);
  p.extraBackDepth = clamp(p.extraBackDepth, -30.0, 60.0, DEFAULT_PARAMS.extraBackDepth);
  p.slotLeadIn = clamp(p.slotLeadIn, 0.0, Math.min(2.5, p.wallThickness * 0.6), DEFAULT_PARAMS.slotLeadIn);

  p.bedWidth = clamp(p.bedWidth, 120, 500, DEFAULT_PARAMS.bedWidth);
  p.bedDepth = clamp(p.bedDepth, 120, 500, DEFAULT_PARAMS.bedDepth);
  p.bedHeight = clamp(p.bedHeight, 120, 500, DEFAULT_PARAMS.bedHeight);

  return p;
}

export function applyPreset(params, presetType, presetKey) {
  const next = { ...params };
  if (presetType === 'connection' && CONNECTION_PRESETS[presetKey]) {
    next.connectionMode = presetKey;
  } else if (presetType === 'glass' && GLASS_PRESETS[presetKey]) {
    next.glassPreset = presetKey;
    const gp = GLASS_PRESETS[presetKey];
    next.glassThickness = gp.glassThickness;
    next.slotClearance = gp.slotClearance;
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
